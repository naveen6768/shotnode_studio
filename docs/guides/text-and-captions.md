# Text and captions

Put text on the frame with text overlay clips — rasterized exactly as it will render, so what
you preview is what you ship. Text never gets baked into images; it stays editable in the
project.

## The five presets

Start from a named preset instead of inventing styles:

| Preset | Style |
|---|---|
| Title card | `{"position":"center","fontSize":140,"fadeIn":0.4,"fadeOut":0.5}` |
| Caption / subtitle | `{"position":"bottom","fontSize":56,"box":true,"boxColor":"#000000B3","fadeIn":0.25,"fadeOut":0.25}` |
| Kicker (top label) | `{"position":"top","fontSize":48,"fontColor":"#E2E8F0","box":true,"boxPad":16}` |
| Corner badge | `{"position":"bottom-right","fontSize":40,"offsetX":-24,"offsetY":-24}` |
| Emphasis word | `{"position":"center","fontSize":220,"fontColor":"#22D3EE"}` |

## Add text

Fast path (MCP):

```
shotnode_add_text { project: "launch_teaser_v1", text: "Ship it", start: 0.3, duration: 2 }
```

Defaults: centered, fontSize 120, white, 0.4s alpha fade in and out. Same result over the CLI
with a patch:

```json
{"op":"add","path":"/tracks/1/clips/-","value":{"id":"c_title","type":"text","text":"Ship it","start":0.3,"duration":2,
 "style":{"position":"center","fontSize":120,"fontColor":"#FFFFFF","fadeIn":0.4,"fadeOut":0.4}}}
```

## The style surface

| Property | Values | Meaning |
|---|---|---|
| `position` | `center`, `top`, `bottom`, `top-left`, `top-right`, `bottom-left`, `bottom-right`, `custom` | Preset anchors; `top`/`bottom` leave an 80px margin |
| `offsetX`, `offsetY` | pixels | Shift from the anchor (negative moves in/up on right/bottom anchors) |
| `x`, `y` | raw FFmpeg overlay expressions | Only with `position: "custom"` — last resort; presets cover almost everything |
| `fontSize` | 4–1000, canvas pixels | 140 at 1080p ≈ large title; 220+ is emphasis-scale |
| `fontColor` / `color` | `#RRGGBB[AA]` | Alpha in the color is honored |
| `font` | family name or absolute `.ttf/.otf/.ttc` path | Unresolvable fonts fall back with a `font_fallback` warning; see [Text tool](../reference/text-tool.md) |
| `maxWidth` | pixels; default canvas width − 160 | Text wraps at this width |
| `lineSpacing` | pixels | Extra leading between wrapped lines |
| `align` | `left`, `center`, `right` | Wrapped-text alignment |
| `scale` | 0.01–10 | Overlay image scale (applies to image overlays; text size is `fontSize`) |
| `box`, `boxColor`, `boxPad` | boolean, `#RRGGBB[AA]`, px | Background plate behind the text — captions must have one |
| `fadeIn`, `fadeOut` | seconds | Alpha fades inside the clip window |

Full field table: [Project format v1](../PROJECT_FORMAT.md).

## Captions that survive platform UI

On 9:16 vertical video, platform chrome covers roughly the top 15% and bottom 20% of the frame.
Keep captions in the middle band: `position: "bottom"` with a negative `offsetY` (e.g. −250 at
1920px height) or explicit custom placement — and always with a `box` so text stays legible
over any footage. See [Vertical video](vertical-video.md).

## How text renders (and why it is exact)

Text clips are rasterized to tightly-cropped transparent RGBA PNGs by the Pillow-based text
tool, cached under `frames/.text-cache/`, and composited by FFmpeg exactly like image overlays.
This removes any dependency on an FFmpeg build with freetype/drawtext and eliminates
filter-escaping issues — WYSIWYG is exact. Details and caching behavior:
[Text tool](../reference/text-tool.md).

## Editing text after the fact

```json
{"op":"replace","path":"/tracks/1/clips/0/text","value":"Ship it now"}
```

Re-check, re-preview the text windows, then re-render. If a change does not appear, the cache
is stale — delete `frames/.text-cache/` in the project and re-render.

## Related pages

- The loop: [The work loop](work-loop.md)
- Recipes with text beats: [Recipes](recipes.md)
