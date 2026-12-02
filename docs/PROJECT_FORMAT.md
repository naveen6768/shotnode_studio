# ShotNode Project Format v1

The complete contract for a ShotNode project — a directory whose `project.json` is the single
source of truth, validated by [the check gate](reference/validation.md) and compiled by
[the render engine](reference/render-engine.md).

A ShotNode project is a directory:

```
<project>/
├── project.json     # the timeline document (the only source of truth)
├── assets/          # media copied in via add-asset
├── renders/         # MP4 outputs (never hand-managed)
└── frames/          # preview PNGs, preview/ filmstrips, .text-cache/
```

## Document

```json
{
  "format": "shotnode-project",
  "formatVersion": 1,
  "name": "launch_teaser",
  "createdAt": "2026-01-01T00:00:00.000Z",
  "modifiedAt": "2026-01-01T00:00:00.000Z",
  "resolution": { "width": 1920, "height": 1080 },
  "fps": 30,
  "background": "#000000",
  "tracks": []
}
```

| Field | Type | Rules |
|---|---|---|
| `format` | string | must be `"shotnode-project"` |
| `formatVersion` | int | `1` — the only version this build understands |
| `name` | string | project name; letters/digits/dash/underscore only |
| `createdAt`, `modifiedAt` | ISO string | bookkeeping set by the engine; **never rendered** |
| `resolution` | `{width, height}` | integers in [16, 7680] (1920×1080 landscape, 1080×1920 vertical) |
| `fps` | int | [1, 120]; use 24/30/60 |
| `background` | string | `#RRGGBB`, `#RRGGBBAA`, `black`, `white` |
| `tracks` | array | kind `visual` (max 1), `overlay`, `audio` |

Each track is `{ "id": "t_visual", "kind": "visual", "clips": [] }` — non-empty string id,
valid kind, array clips.

## Track kinds

- **visual** (max one): the base chain. Clips are video/image, must be contiguous — with
  `transitionOut` of duration D on clip A, the next clip starts at `A.start + A.duration − D`
  (the transition consumes overlap); without one, exactly at `A.start + A.duration` (hard cut).
  The visual chain defines the timeline length; a leading gap (first clip after 0) renders as
  black.
- **overlay**: text/image clips composited in `start` order over the base, each active in
  `[start, start+duration)` (alpha fades inside that window). If overlays/audio run past the
  visual chain end, the last frame is freeze-padded so the windows still render.
- **audio**: audio clips trimmed, volume-ed, faded, delayed and mixed (`amix`, no
  normalization). Video clips on the visual track contribute their own audio unless
  `"useAudio": false`; `volume` multiplies (0..2).

## Clips

Common fields: `id` (stable, **unique across the whole project** — patches and humans reference
ids, never positions), `type`, `start` (number ≥ 0), `duration` (number > 0 — every duration is
explicit; no "until the end" magic).

### visual clips

| Field | Applies to | Meaning |
|---|---|---|
| `src` | video, image | path relative to the project dir (`assets/...`); must exist |
| `start`, `duration` | all | timeline seconds; `duration` is the clip's own length |
| `transitionOut` | all | `{type, duration}` from the [catalog](reference/transitions.md); shorthand `"fade"` allowed; `"cut"` = none |
| `sourceOffset` | video | seconds into the source to start at (rendered as `-ss`) |
| `useAudio` | video | `false` excludes the source audio stream (default: included) |
| `volume` | video | 0..2 multiplier on the source audio |

### overlay clips

```json
{"id":"c_title","type":"text","text":"ShotNode","start":0.3,"duration":2,"style":{...}}
{"id":"c_badge","type":"image","src":"assets/logo.png","start":0,"duration":6,"style":{...}}
```

Full style surface:

| Property | Values | Meaning |
|---|---|---|
| `position` | `center`, `top`, `bottom`, `top-left`, `top-right`, `bottom-left`, `bottom-right`, `custom` | preset anchors (top/bottom leave an 80px margin) |
| `offsetX`, `offsetY` | pixels | shift from the anchor |
| `x`, `y` | raw FFmpeg overlay expressions | only with `position: "custom"` |
| `scale` | 0.01..10 | overlay image scale |
| `fontSize` | 4..1000 | text size, canvas pixels |
| `fontColor` / `color` | `#RRGGBB[AA]` | text color |
| `font` | absolute `.ttf/.otf/.ttc` path or known family name | unresolvable → `font_fallback` warning + default font |
| `lineSpacing` | pixels | wrapped-line leading |
| `align` | `left`/`center`/`right` | wrapped-text alignment |
| `maxWidth` | pixels; default canvas width − 160 | wrap width |
| `box`, `boxColor`, `boxPad` | boolean, `#RRGGBB[AA]`, px | background plate behind text |
| `fadeIn`, `fadeOut` | seconds | alpha fades inside the clip window |

Text is rasterized to a transparent PNG at canvas resolution (via Pillow — no freetype-dependent
ffmpeg needed) and composited like any image, so WYSIWYG is exact:
[Text tool](reference/text-tool.md).

### audio clips

| Field | Meaning |
|---|---|
| `src`, `start`, `duration` | as usual; `src` must exist |
| `volume` | 0..2 (1 = source loudness) |
| `fadeIn`, `fadeOut` | seconds, applied inside the clip window |

## Transitions

The fixed catalog — the validator refuses anything outside it:

`fade`, `fadeblack`, `fadewhite`, `wipeleft`, `wiperight`, `wipeup`, `wipedown`,
`slideleft`, `slideright`, `slideup`, `slidedown`, `circleopen`, `circleclose`, `radial`,
`smoothleft`, `smoothright`, `smoothup`, `smoothdown`, `pixelize`, `diagtl`, `diagtr`,
`diagbl`, `diagbr`, `hblur`, `zoomin`, `squeezev`, `squeezeh`.

Aliases: `dissolve`/`crossfade` → `fade`; `cut` → hard cut. Duration must be in (0, 5] s.
Full rules and choice guidance: [Transitions catalog](reference/transitions.md).

## Validation and normalization

`validate(doc, { projectDir })` returns `{ ok, errors, warnings, stats, normalized }`:

- **stats** — `{ durationSeconds, clipCount, trackCount, assets, resolution, fps }`;
  `durationSeconds` is the timeline length (max visual end, but overlay/audio windows can
  extend it via freeze-pad).
- **normalized** — the timing-resolved document the renderer consumes: starts as written,
  `transitionOut` normalized (`null` for hard cuts), defaults filled. Inspect it with
  `shotnode inspect --json` before positional patches.

Every error carries `path` (JSON pointer), `message`, `fix`. The complete rule list:
[The check gate](reference/validation.md).

## Patch protocol (the agent edit path)

RFC 6901 JSON Patch subset: `add`, `remove`, `replace`, `move`, `copy`, `test`.
Pointers: `/tracks/0/clips/-` appends a clip, `/tracks/-` appends a track.
Application order: **clone → patch → validate → save**; an invalid patch is refused and the
file is untouched. Full reference: [Patch protocol](reference/patch-protocol.md). This mirrors
the ShotNode mobile editor's timeline patch applier.

## Determinism contract (enforced + conventional)

1. No wall-clock, randomness or network inputs anywhere in the graph (validator forbids
   nothing here because the format simply has no such fields — do not add any).
2. Every input is seeked/trimmed explicitly; encoder params are fixed per quality preset.
3. Same project + same assets + same FFmpeg build ⇒ same output.
4. `check` must pass before render; render refuses otherwise.

Details and failure modes: [Deterministic rendering](guides/determinism.md).

## Related pages

- Working with the document: [The work loop](guides/work-loop.md) · [Patch protocol](reference/patch-protocol.md)
- Everything a style can say: [Text and captions](guides/text-and-captions.md)
