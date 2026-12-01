# Quick Palette

A [Foundry Virtual Tabletop](https://foundryvtt.com) module that adds a quick color palette to the **Drawing Tools**.

Changing the drawing color in core Foundry means opening the configuration window, clicking the color box and dragging a point around a color wheel. Quick Palette replaces that with one click: a small floating window of preset color swatches.

<!-- Add a screenshot or GIF here, e.g. ![Quick Palette](docs/screenshot.png) -->

## Features

- **Quick Palette** button (palette icon) in the Drawing Tools toolbar opens and closes a floating, draggable window.
- **Left-click** a swatch: line color.
- **Right-click** a swatch: fill color (turns on a solid fill if the drawing had none).
- **Shift + left-click**: line and fill at once.
- The **Fill** button at the bottom toggles fill on and off.
- Colors apply to the defaults for **new drawings** and to the **selected drawings** (locked drawings are skipped).
- Works together with other drawing modules such as *Precise Drawing Tools*, because it uses Foundry's own default drawing settings.
- **Edit mode** (cog button): change, add, remove and drag-to-reorder colors. The edit mode also shows built-in help.
- The palette hides itself while another control layer is active and returns when you go back to the Drawing Tools (optional).
- Settings: number of columns, swatch size, whether selected drawings are recolored, and hiding outside the Drawing Tools.
- English and Finnish translations.

## Installation

In Foundry, go to **Add-on Modules → Install Module** and search for *Quick Palette*, or paste this manifest URL:

```
https://github.com/Rohirm/quick-palette/releases/latest/download/module.json
```

Then enable the module in your world under **Manage Modules**.

## Compatibility

Foundry VTT v12 – v14 (verified on v14).

## Macro API

```js
game.modules.get("quick-palette").api.toggle();                              // open / close the palette
game.modules.get("quick-palette").api.applyColor({ stroke: "#ff0000" });     // set line color
game.modules.get("quick-palette").api.applyColor({ fill: "#0000ff" });       // set fill color
game.modules.get("quick-palette").api.applyColor({ fill: null });            // turn fill off
```

## Suomeksi

Quick Palette lisää Foundryn piirtotyökaluihin pikapaletin. Vasen klikkaus vaihtaa viivan värin, oikea klikkaus täyttövärin ja Shift+klikkaus molemmat. Rattaasta pääset muokkaamaan värejä, ja muokkaustilassa näkyvät myös käyttöohjeet. Moduulissa on suomenkielinen käännös.

## License

[MIT](LICENSE)
