---
name: shotnode-registry
description: ShotNode Studio's built-in catalog — 27 FFmpeg transitions with aliases, text style presets, overlay recipes and audio patterns. Start from a named pattern instead of inventing effects.
---

# ShotNode registry

Everything below is built into the renderer — no installation, no network. Compose clips with
these named patterns before inventing anything custom; the validator refuses anything outside
this catalog.

## Transitions (visual `transitionOut`)

| Family | Names |
|---|---|
| Dissolves | `fade`, `fadeblack`, `fadewhite` |
| Wipes | `wipeleft`, `wiperight`, `wipeup`, `wipedown`, `diagtl`, `diagtr`, `diagbl`, `diagbr` |
| Slides | `slideleft`, `slideright`, `slideup`, `slidedown`, `smoothleft`, `smoothright`, `smoothup`, `smoothdown` |
| Shapes / effects | `circleopen`, `circleclose`, `radial`, `pixelize`, `hblur`, `zoomin`, `squeezev`, `squeezeh` |
| Aliases | `dissolve` → `fade`, `crossfade` → `fade`, `cut` → hard cut (no filter) |

Defaults that read well: hard cuts on the beat, `fade` 0.4s between scenes,
`fadeblack` 0.6s into a chapter, `slideleft` 0.5s for UI/product beats.

## Text presets (overlay `style`)

| Preset | Style |
|---|---|
| Title card | `{"position":"center","fontSize":140,"fadeIn":0.4,"fadeOut":0.5}` |
| Caption / subtitle | `{"position":"bottom","fontSize":56,"box":true,"boxColor":"#000000B3","fadeIn":0.25,"fadeOut":0.25}` |
| Kicker (top label) | `{"position":"top","fontSize":48,"fontColor":"#E2E8F0","box":true,"boxPad":16}` |
| Corner badge | `{"position":"bottom-right","fontSize":40,"offsetX":-24,"offsetY":-24}` |
| Emphasis word | `{"position":"center","fontSize":220,"fontColor":"#22D3EE"}` |

Rules: sizes are canvas pixels; `fontColor` is `#RRGGBB[AA]`; text wraps at `maxWidth`
(default canvas width − 160 px); `font` accepts an absolute `.ttf/.otf/.ttc` path.

## Overlay image recipes

- Watermark: `scale: 0.12`, `position:"bottom-right"`, `offsetX:-40`, `offsetY:-40`,
  `fadeIn:0`, `fadeOut:0`, window `[0, timelineEnd]`.
- Logo sting: `scale: 0.35`, `position:"center"`, fades 0.3, 1.5 s window.
- Lower-third plate: full-width PNG, `position:"bottom"`, `offsetY:-120`.

## Audio patterns

| Pattern | Clip |
|---|---|
| Bed under everything | `{"start":0,"duration":<timeline>,"volume":0.3,"fadeOut":1.5}` |
| Whoosh on a transition | audio clip starting 0.2 s before the cut, `volume:0.8` |
| Mute source video | `"useAudio": false` on the visual clip (or `volume: 0`) |

Mixing uses `amix` **without** normalization: keep total loudness sane by keeping per-clip
volumes ≤ 0.5 when more than two sources overlap.

## Canonical timeline skeletons

- **Launch teaser (30 s vertical)**: hook text 0–2.5s → 3 product beats (5–6 s each, `slideleft`)
  → logo sting → CTA card. Music bed with 1.5 s fadeOut.
- **Explainer (60–90 s)**: title → 4–6 chapters with `fadeblack` 0.6 s between → summary card;
  captions via the subtitle preset, one per beat.
- **Social loop (8–15 s)**: `zoomin` opener, 3 cuts, CTA card, no fadeOut on the last clip
  (loop-friendly).
