/**
 * Quick Palette for Foundry VTT (v12 - v14)
 * A floating palette of preset colors for the Drawing Tools.
 *   Left-click   -> line (stroke) color
 *   Right-click  -> fill color
 *   Shift-click  -> both
 * Colors are applied to the default for new drawings and, optionally,
 * to the currently selected (unlocked) drawings.
 *
 * Where the defaults for new drawings are stored:
 *   v12-v13: client setting "core.defaultDrawingConfig" (DrawingsLayer.DEFAULT_CONFIG_SETTING)
 *   v14+:    client setting "core.drawingPalette"       (DrawingPalette.SETTING_KEY)
 */

const MODULE_ID = "quick-palette";
const TOOL_NAME = "quick-palette";

const DEFAULT_COLORS = [
  "#000000", "#ffffff", "#7f7f7f", "#e02020", "#ff8c00", "#ffd700",
  "#2eaa3a", "#20c0c0", "#1e6fff", "#7b2fd6", "#e040c0", "#8b5a2b"
];

const HEX_RE = /^#[0-9a-f]{6}$/i;
const t = (key) => game.i18n.localize(`QUICKPALETTE.${key}`);

/* -------------------------------------------- */
/*  Core drawing default helpers                */
/* -------------------------------------------- */

/** v13+: namespaced class; v12: global class */
function drawingsLayerClass() {
  return foundry.canvas?.layers?.DrawingsLayer ?? globalThis.DrawingsLayer;
}

/** v14+: drawing defaults live in the DrawingPalette's setting */
function drawingPaletteClass() {
  return foundry.applications?.sheets?.palette?.DrawingPalette ?? null;
}

function defaultConfigKey() {
  const palette = drawingPaletteClass();
  if (palette?.SETTING_KEY) return palette.SETTING_KEY; // "drawingPalette" (v14+)
  return drawingsLayerClass()?.DEFAULT_CONFIG_SETTING ?? "defaultDrawingConfig"; // v12-v13
}

/** v14+: refresh the core Drawing Palette window if it is open in "defaults" mode */
function refreshCorePalette() {
  const open = ui.placeablesPalette;
  const cls = drawingPaletteClass();
  if (!open || !cls || !(open instanceof cls) || open.isSelect) return;
  open.render();
}

/** Read the current defaults for new drawings (a copy, safe to modify). */
function getDrawingDefaults() {
  try {
    const data = game.settings.get("core", defaultConfigKey());
    return foundry.utils.deepClone(data ?? {});
  } catch (err) {
    console.warn(`${MODULE_ID} | Could not read drawing defaults`, err);
    return {};
  }
}

/**
 * Normalize a color value to "#rrggbb".
 * v14 returns foundry.utils.Color objects from the setting, older versions return strings.
 */
function toHex(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "object" && typeof value.css === "string") value = value.css; // Color instance
  else if (typeof value === "number") value = "#" + value.toString(16).padStart(6, "0");
  const s = String(value);
  return HEX_RE.test(s) ? s.toLowerCase() : fallback;
}

/** Fill type constants (CONST.DRAWING_FILL_TYPES: NONE 0, SOLID 1, PATTERN 2) */
const FILL = () => CONST.DRAWING_FILL_TYPES ?? { NONE: 0, SOLID: 1 };

/**
 * Apply a color.
 * @param {{stroke?: string, fill?: string|null}} change  fill === null turns fill off
 */
async function applyColor(change) {
  const { NONE, SOLID } = FILL();

  /**
   * Build the update for one target (the defaults or a drawing).
   * Picking a fill color on something with no fill switches it to a solid fill,
   * an existing fill type (solid or pattern) is kept.
   */
  const buildUpdate = (currentFillType) => {
    const update = {};
    if (change.stroke) update.strokeColor = change.stroke;
    if (change.fill) {
      update.fillColor = change.fill;
      if (!currentFillType || currentFillType === NONE) update.fillType = SOLID;
    } else if (change.fill === null) {
      update.fillType = NONE;
    }
    return update;
  };

  // 1) Default for new drawings (core client setting, so other drawing modules pick it up too)
  const defaults = getDrawingDefaults();
  const defaultsUpdate = buildUpdate(defaults.fillType);
  await game.settings.set("core", defaultConfigKey(), foundry.utils.mergeObject(defaults, defaultsUpdate, { inplace: false }));
  refreshCorePalette();

  // 2) Selected drawings (skips locked ones, like the core palette does)
  if (game.settings.get(MODULE_ID, "applyToSelected")) {
    const controlled = canvas?.drawings?.controlled ?? [];
    const updates = [];
    for (const d of controlled) {
      if (d.document?.locked) continue;
      if (!d.document?.canUserModify?.(game.user, "update")) continue;
      updates.push({ _id: d.document.id, ...buildUpdate(d.document.fillType) });
    }
    if (updates.length) {
      try {
        await canvas.scene.updateEmbeddedDocuments("Drawing", updates);
      } catch (err) {
        console.error(`${MODULE_ID} | Failed to recolor selected drawings`, err);
      }
    }
  }

  QuickPalette.instance?.render();
}

/* -------------------------------------------- */
/*  Palette window                              */
/* -------------------------------------------- */

class QuickPalette {
  static instance = null;

  /** Whether the user wants the palette open (it may still be hidden outside Drawing Tools) */
  open = false;
  editing = false;
  element = null;
  dragIndex = null;

  static get() {
    if (!this.instance) this.instance = new QuickPalette();
    return this.instance;
  }

  static toggle() {
    const p = this.get();
    if (p.open) p.close();
    else p.show();
  }

  get colors() {
    const c = game.settings.get(MODULE_ID, "colors");
    return Array.isArray(c) ? c.filter((x) => HEX_RE.test(x)) : [...DEFAULT_COLORS];
  }

  async saveColors(colors) {
    await game.settings.set(MODULE_ID, "colors", colors);
    this.render();
  }

  show() {
    this.open = true;
    if (!this.element) this.createElement();
    this.render();
    this.updateVisibility();
    this.keepOnScreen();
  }

  /** Pull the window back into view, e.g. after the browser window was made smaller. */
  keepOnScreen() {
    const el = this.element;
    if (!el || el.style.display === "none") return;
    const maxLeft = Math.max(0, window.innerWidth - el.offsetWidth);
    const maxTop = Math.max(0, window.innerHeight - el.offsetHeight);
    el.style.left = `${Math.min(Math.max(0, el.offsetLeft), maxLeft)}px`;
    el.style.top = `${Math.min(Math.max(0, el.offsetTop), maxTop)}px`;
  }

  close() {
    this.open = false;
    this.editing = false;
    this.element?.remove();
    this.element = null;
  }

  createElement() {
    const el = document.createElement("div");
    el.id = "quick-palette";
    const pos = game.settings.get(MODULE_ID, "position") ?? {};
    el.style.left = `${pos.left ?? 120}px`;
    el.style.top = `${pos.top ?? 120}px`;
    document.body.appendChild(el);
    this.element = el;

    // Prevent the browser context menu (right-click is used for fill)
    el.addEventListener("contextmenu", (ev) => ev.preventDefault());
  }

  updateVisibility() {
    if (!this.element) return;
    const hideOutside = game.settings.get(MODULE_ID, "hideOutside");
    // SceneControls#control exists in v12-v14 (activeControl is deprecated since v13)
    const active = ui.controls?.control?.name;
    const visible = !hideOutside || active === "drawings";
    this.element.style.display = visible ? "" : "none";
    if (visible) this.keepOnScreen();
  }

  render() {
    const el = this.element;
    if (!el) return;

    const cols = game.settings.get(MODULE_ID, "columns");
    const size = game.settings.get(MODULE_ID, "swatchSize");
    el.style.setProperty("--qp-cols", cols);
    el.style.setProperty("--qp-size", `${size}px`);
    el.classList.toggle("editing", this.editing);

    const defaults = getDrawingDefaults();
    const stroke = toHex(defaults.strokeColor, game.user?.color?.css ?? "#ffffff");
    const fill = toHex(defaults.fillColor, game.user?.color?.css ?? "#ffffff");
    const hasFill = !!defaults.fillType && defaults.fillType !== FILL().NONE;

    const swatches = this.colors.map((c, i) => {
      const isStroke = c.toLowerCase() === stroke;
      const isFill = hasFill && c.toLowerCase() === fill;
      if (this.editing) {
        return `<label class="qp-swatch" draggable="true" data-index="${i}" style="--c:${c}" title="${c}">
            <input type="color" value="${c}" data-index="${i}">
            <a class="qp-remove" data-index="${i}" title="${t("Remove")}"><i class="fa-solid fa-times"></i></a>
          </label>`;
      }
      return `<div class="qp-swatch ${isStroke ? "is-stroke" : ""} ${isFill ? "is-fill" : ""}"
          data-color="${c}" style="--c:${c}" title="${c}"></div>`;
    }).join("");

    const addBtn = this.editing
      ? `<a class="qp-swatch qp-add" title="${t("Add")}"><i class="fa-solid fa-plus"></i></a>` : "";

    el.innerHTML = `
      <header class="qp-header">
        <i class="fa-solid fa-palette"></i>
        <span class="qp-title">${t("Title")}</span>
        <a class="qp-btn qp-edit" title="${this.editing ? t("Done") : t("Edit")}">
          <i class="fa-solid ${this.editing ? "fa-check" : "fa-cog"}"></i></a>
        <a class="qp-btn qp-close" title="${t("Close")}"><i class="fa-solid fa-times"></i></a>
      </header>
      <div class="qp-grid">${swatches}${addBtn}</div>
      <footer class="qp-footer">
        ${this.editing
          ? this.renderHelp()
          : `<span class="qp-current" title="${t("SwatchHint")}">
               <span class="qp-chip" style="--c:${stroke}"></span>${t("Stroke")}
             </span>
             <a class="qp-current qp-fill-toggle" title="${hasFill ? t("NoFill") : t("Fill")}">
               <span class="qp-chip ${hasFill ? "" : "none"}" style="--c:${fill}"></span>${t("Fill")}
             </a>`}
      </footer>`;

    this.activateListeners(el);
  }

  /** Instructions shown at the bottom of the window in edit mode (opened with the cog). */
  renderHelp() {
    const row = (key, text) => `<div class="qp-help-row"><kbd>${key}</kbd><span>${text}</span></div>`;
    const icon = (name) => `<i class="fa-solid ${name}"></i>`;
    return `
      <div class="qp-help">
        <div class="qp-help-title">${t("Help.Usage")}</div>
        ${row(t("Help.LeftClick"), t("Help.LeftClickText"))}
        ${row(t("Help.RightClick"), t("Help.RightClickText"))}
        ${row(t("Help.ShiftClick"), t("Help.ShiftClickText"))}
        ${row(t("Fill"), t("Help.FillToggleText"))}
        <div class="qp-help-title">${t("Help.Editing")}</div>
        ${row(t("Help.Click"), t("Help.ClickSwatchText"))}
        ${row(t("Help.Drag"), t("Help.DragText"))}
        ${row(icon("fa-times"), t("Help.RemoveText"))}
        ${row(icon("fa-plus"), t("Help.AddText"))}
        ${row(icon("fa-check"), t("Help.DoneText"))}
        <div class="qp-help-note">${t("Help.Note")}</div>
        <a class="qp-reset"><i class="fa-solid fa-undo"></i> ${t("Reset")}</a>
      </div>`;
  }

  activateListeners(el) {
    el.querySelector(".qp-close").addEventListener("click", () => this.close());
    el.querySelector(".qp-edit").addEventListener("click", () => {
      this.editing = !this.editing;
      this.render();
    });
    this.makeDraggable(el.querySelector(".qp-header"));

    if (!this.editing) {
      for (const sw of el.querySelectorAll(".qp-swatch[data-color]")) {
        // mousedown (not click) so that right-click works as well
        sw.addEventListener("mousedown", (ev) => {
          const c = sw.dataset.color;
          if (ev.button === 0 && ev.shiftKey) applyColor({ stroke: c, fill: c });
          else if (ev.button === 0) applyColor({ stroke: c });
          else if (ev.button === 2) applyColor({ fill: c });
        });
      }
      el.querySelector(".qp-fill-toggle")?.addEventListener("click", () => {
        const d = getDrawingDefaults();
        const hasFill = !!d.fillType && d.fillType !== FILL().NONE;
        applyColor({ fill: hasFill ? null : toHex(d.fillColor, "#ffffff") });
      });
      return;
    }

    // ---- Edit mode ----
    for (const input of el.querySelectorAll(".qp-swatch input[type=color]")) {
      input.addEventListener("input", (ev) => {
        ev.target.closest(".qp-swatch").style.setProperty("--c", ev.target.value);
      });
      input.addEventListener("change", (ev) => {
        const colors = this.colors;
        colors[Number(ev.target.dataset.index)] = ev.target.value;
        this.saveColors(colors);
      });
    }
    for (const rm of el.querySelectorAll(".qp-remove")) {
      rm.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const colors = this.colors;
        colors.splice(Number(rm.dataset.index), 1);
        this.saveColors(colors);
      });
    }
    el.querySelector(".qp-add")?.addEventListener("click", () => {
      const colors = this.colors;
      colors.push(colors.at(-1) ?? "#ffffff");
      this.saveColors(colors);
    });
    el.querySelector(".qp-reset")?.addEventListener("click", () => this.saveColors([...DEFAULT_COLORS]));

    // Drag & drop reorder
    for (const sw of el.querySelectorAll(".qp-swatch[draggable]")) {
      sw.addEventListener("dragstart", (ev) => {
        this.dragIndex = Number(sw.dataset.index);
        ev.dataTransfer.effectAllowed = "move";
        ev.dataTransfer.setData("text/plain", "qp");
      });
      sw.addEventListener("dragover", (ev) => {
        ev.preventDefault();
        sw.classList.add("drop-target");
      });
      sw.addEventListener("dragleave", () => sw.classList.remove("drop-target"));
      sw.addEventListener("dragend", () => { this.dragIndex = null; });
      sw.addEventListener("drop", (ev) => {
        ev.preventDefault();
        const from = this.dragIndex;
        const to = Number(sw.dataset.index);
        this.dragIndex = null;
        if (from === null || from === to) return this.render();
        const colors = this.colors;
        const [moved] = colors.splice(from, 1);
        colors.splice(to, 0, moved);
        this.saveColors(colors);
      });
    }
  }

  makeDraggable(handle) {
    handle.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0 || ev.target.closest(".qp-btn")) return;
      const el = this.element;
      const startX = ev.clientX, startY = ev.clientY;
      const startLeft = el.offsetLeft, startTop = el.offsetTop;
      handle.setPointerCapture(ev.pointerId);

      const move = (e) => {
        const maxLeft = window.innerWidth - el.offsetWidth;
        const maxTop = window.innerHeight - el.offsetHeight;
        const clamp = (v, max) => Math.max(0, Math.min(max, v));
        el.style.left = `${clamp(startLeft + e.clientX - startX, maxLeft)}px`;
        el.style.top = `${clamp(startTop + e.clientY - startY, maxTop)}px`;
      };
      // lostpointercapture fires after pointerup and also when the drag is cancelled
      const end = () => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("lostpointercapture", end);
        game.settings.set(MODULE_ID, "position", { left: el.offsetLeft, top: el.offsetTop });
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("lostpointercapture", end);
    });
  }
}

/* -------------------------------------------- */
/*  Hooks                                       */
/* -------------------------------------------- */

Hooks.once("init", () => {
  const rerender = () => QuickPalette.instance?.render();

  game.settings.register(MODULE_ID, "colors", {
    scope: "client", config: false, type: Array, default: [...DEFAULT_COLORS]
  });
  game.settings.register(MODULE_ID, "position", {
    scope: "client", config: false, type: Object, default: { left: 120, top: 120 }
  });
  game.settings.register(MODULE_ID, "columns", {
    name: "QUICKPALETTE.Settings.Columns.Name",
    hint: "QUICKPALETTE.Settings.Columns.Hint",
    scope: "client", config: true, type: Number, default: 6,
    range: { min: 1, max: 16, step: 1 },
    onChange: rerender
  });
  game.settings.register(MODULE_ID, "swatchSize", {
    name: "QUICKPALETTE.Settings.SwatchSize.Name",
    hint: "QUICKPALETTE.Settings.SwatchSize.Hint",
    scope: "client", config: true, type: Number, default: 28,
    range: { min: 16, max: 64, step: 2 },
    onChange: rerender
  });
  game.settings.register(MODULE_ID, "applyToSelected", {
    name: "QUICKPALETTE.Settings.ApplyToSelected.Name",
    hint: "QUICKPALETTE.Settings.ApplyToSelected.Hint",
    scope: "client", config: true, type: Boolean, default: true
  });
  game.settings.register(MODULE_ID, "hideOutside", {
    name: "QUICKPALETTE.Settings.HideOutside.Name",
    hint: "QUICKPALETTE.Settings.HideOutside.Hint",
    scope: "client", config: true, type: Boolean, default: true,
    onChange: () => QuickPalette.instance?.updateVisibility()
  });
});

Hooks.on("getSceneControlButtons", (controls) => {
  const tool = {
    name: TOOL_NAME,
    title: "QUICKPALETTE.ToolTitle",
    icon: "fa-solid fa-palette",
    button: true,
    visible: true
  };

  if (Array.isArray(controls)) {
    // Foundry v12: array of controls, tools is an array, button uses onClick
    const drawings = controls.find((c) => c.name === "drawings");
    if (!drawings) return;
    tool.title = game.i18n.localize(tool.title);
    tool.onClick = () => QuickPalette.toggle();
    drawings.tools.push(tool);
  } else {
    // Foundry v13-v14: record of controls, tools is a record, button uses onChange; title is localized by core
    const drawings = controls.drawings;
    if (!drawings) return;
    tool.order = Object.keys(drawings.tools).length;
    tool.onChange = () => QuickPalette.toggle();
    drawings.tools[TOOL_NAME] = tool;
  }
});

// Show/hide when switching between control layers
Hooks.on("renderSceneControls", () => QuickPalette.instance?.updateVisibility());
// Keep the "current color" indicator in sync when the defaults change elsewhere (e.g. the core Drawing Palette)
Hooks.on("clientSettingChanged", (key) => {
  if (key === `core.${defaultConfigKey()}`) QuickPalette.instance?.render();
});

// Small API for macros: game.modules.get("quick-palette").api.toggle()
Hooks.once("ready", () => {
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = { toggle: () => QuickPalette.toggle(), applyColor };
});
