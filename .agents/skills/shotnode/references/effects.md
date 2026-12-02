# Effects reference

## Transitions

Applied on a visual clip as `transitionOut: {type, duration}` (string shorthand `"fade"` works;
`"cut"` removes the transition). The transition consumes overlap — see contiguity math in
`format.md`. Duration range (0, 5] s; 0.3–0.6 s reads best at 30 fps.

Full list: `fade` `fadeblack` `fadewhite` `wipeleft` `wiperight` `wipeup` `wipedown`
`slideleft` `slideright` `slideup` `slidedown` `circleopen` `circleclose` `radial` `smoothleft`
`smoothright` `smoothup` `smoothdown` `pixelize` `diagtl` `diagtr` `diagbl` `diagbr` `hblur`
`zoomin` `squeezev` `squeezeh`. Aliases: `dissolve`→`fade`, `crossfade`→`fade`, `cut`→none.

## Text styles

| Key | Values |
|---|---|
| `position` | `center` `top` `bottom` `top-left` `top-right` `bottom-left` `bottom-right` `custom` |
| `offsetX/offsetY` | pixels added to the preset position |
| `x` / `y` | raw ffmpeg expressions (only with `custom`) |
| `fontSize` | canvas px, 4–1000 |
| `fontColor` | `#RRGGBB[AA]` (default `#FFFFFF`) |
| `font` | absolute `.ttf/.otf/.ttc` path or known family (`Arial`, `SF`, `Helvetica`) |
| `lineSpacing` / `align` | px / `left` `center` `right` |
| `maxWidth` | wrap width in px (default canvas − 160) |
| `box`, `boxColor`, `boxPad` | caption plate behind the text |
| `fadeIn` / `fadeOut` | alpha fade seconds inside the clip window |
| `scale` | extra scale on the rendered text PNG (default 1) |

Text renders at canvas resolution (WYSIWYG), then composites like an image — text PNGs are
cached under `frames/.text-cache/` keyed by content+style.

## Image overlays

`style`: same `position/offset/scale/fadeIn/fadeOut` keys as text. Overlay inputs are
time-shifted to their window, so a clip that starts late appears late — verify with a preview
frame inside the window.

## Audio

| Key | Meaning |
|---|---|
| `volume` | 0–2, 1 = source loudness; ≤ 0.5 when >2 sources overlap |
| `fadeIn` / `fadeOut` | seconds inside the clip window |
| `useAudio` (video clips) | `false` mutes the visual clip's own audio |

Determinism: audio mixing uses fixed `amix` parameters (no normalization, no dynamic gain).
