# The check gate

`check` (or `shotnode_check_project`) is the validation gate every mutation and render passes
through: schema, types, ranges, asset existence, transition catalog, and visual-track
contiguity. Render **refuses** on any error; warnings do not block but must be read and
reported to the human.

```bash
shotnode check my_project --json
```

```json
{ "ok": false, "errors": [ { "code": "invalid", "path": "/tracks/0/clips/1/start",
    "message": "visual clip starts at 4 but must start at 3.5 to stay contiguous",
    "fix": "with a 0.5s \"fadeblack\" transitionOut on clip \"c_a\", the next clip overlaps by the transition length: start = 0 + 4 - 0.5" } ],
  "warnings": [], "stats": { "durationSeconds": 6.5, "clipCount": 2, "trackCount": 2,
    "assets": ["assets/a.mp4", "assets/b.mp4"], "resolution": "1920x1080", "fps": 30 },
  "normalized": { "tracks": [ /* computed starts, transitionOut normalization */ ] } }
```

Every error object carries `path` (a JSON pointer into the document), `message`, and `fix`.

## Document-level rules

| Rule | Error message begins | Fix |
|---|---|---|
| `resolution.width` / `.height` | `width … is not an integer in [16, 7680]` | 1920×1080 landscape, 1080×1920 vertical |
| `fps` | `fps … is not an integer in [1, 120]` | 24, 30 or 60 |
| `background` | `background … is not #RRGGBB, #RRGGBBAA, black or white` | e.g. `"#101014"` |
| `tracks` | `tracks must be an array` | start from `[{ "id": "t_visual", "kind": "visual", "clips": [] }]` |
| Visual tracks | `found N visual tracks` | exactly one; put everything else on overlay tracks |
| Track `kind` | `unknown track kind` | `visual`, `overlay` or `audio` |
| Track/clip `id` | `must be a non-empty string` / `duplicate clip id …` | stable, unique ids across the whole project |

## Clip-level rules

| Rule | Range / values |
|---|---|
| `start` | number ≥ 0 |
| `duration` | number > 0 — no "until the end" magic |
| Visual `type` | `video` or `image` (text belongs on overlay tracks) |
| Overlay `type` | `text` or `image` (video belongs on the visual track) |
| Audio `type` | `audio` |
| `src` | required and must exist for video/image/audio — `add-asset` first |
| text `text` | non-empty string |
| `volume` | [0, 2] (1 = source loudness) |
| `fontSize` | [4, 1000] canvas pixels |
| `transitionOut.duration` | (0, 5] seconds |

## Transitions

`transitionOut.type` must be in the [27-transition catalog](transitions.md); aliases normalize
(`dissolve`/`crossfade` → `fade`; `cut` → hard cut, stored as `null`); string shorthand
`"fade"` becomes `{type:"fade", duration:0.5}`. Unknown types are refused with the full list.

## Contiguity (the one that bites)

For consecutive visual clips A → B, with `D` = A's `transitionOut.duration` (0 for hard cut):

```
B.start must equal A.start + A.duration − D     (tolerance 1e-6)
```

The error prints both sides and the exact formula. Avoid computing this by hand:
`shotnode_add_clip` without `start` auto-places at the chain position.

## Warnings (non-blocking, but report them)

| Code | Meaning | Fix |
|---|---|---|
| `font_fallback` | `style.font` not resolvable on this machine; default font used | absolute `.ttf/.otf/.ttc` path, or drop `style.font` |
| `empty_visual_track` | visual track has no clips; nothing will render | add a video/image clip or remove the track |
| `no_visual_track` | render will produce black video for the computed duration | add a visual track with clips |

## Design intent

The gate is intentionally strict — a 0.3s-slack "close enough" project would render once and
silently change behavior later; refusing is cheaper. The check runs **after every patch** (a
patch that would produce an invalid project is not saved) and **before every preview and
render**. [Patch protocol](patch-protocol.md).

## Related pages

- Where the gate sits in the loop: [The work loop](../guides/work-loop.md)
- The document being validated: [Project format v1](../PROJECT_FORMAT.md)
