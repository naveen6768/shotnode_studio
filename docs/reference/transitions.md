# Transitions catalog

The complete transition catalog — 27 FFmpeg `xfade` transitions plus 3 aliases. The validator
refuses anything outside this list; compose from named patterns.

## The catalog

| Family | Names |
|---|---|
| Dissolves | `fade` · `fadeblack` · `fadewhite` |
| Wipes (directional) | `wipeleft` · `wiperight` · `wipeup` · `wipedown` |
| Wipes (diagonal) | `diagtl` · `diagtr` · `diagbl` · `diagbr` |
| Slides (push) | `slideleft` · `slideright` · `slideup` · `slidedown` |
| Slides (smooth) | `smoothleft` · `smoothright` · `smoothup` · `smoothdown` |
| Shapes / effects | `circleopen` · `circleclose` · `radial` · `pixelize` · `hblur` · `zoomin` · `squeezev` · `squeezeh` |

## Aliases and shorthand

| Written | Becomes |
|---|---|
| `"dissolve"` | `fade` |
| `"crossfade"` | `fade` |
| `"cut"` | hard cut — no filter; stored as `null` |
| `"fade"` (bare string) | `{ "type": "fade", "duration": 0.5 }` |

## Rules

- Transitions are declared on the **outgoing** clip: `"transitionOut": {"type": "...", "duration": ...}`.
- `duration` must be in **(0, 5]** seconds; default 0.5 when omitted via shorthand.
- A transition **consumes overlap**: the next visual clip starts at
  `prev.start + prev.duration − transitionDuration`. The validator enforces this to 1e-6.
  [The math, explained](../guides/transitions.md).
- Absent `transitionOut` = hard cut (exact `prev.start + prev.duration`).

## Choosing

Defaults that read well: hard cuts on the beat; `fade` 0.4s between scenes; `fadeblack` 0.6s
into a chapter; `slideleft` 0.5s for UI/product beats. How they're compiled:
[Render engine](render-engine.md).

## Related pages

- Choreography per recipe: [Recipes](../guides/recipes.md)
- Field rules: [The check gate](validation.md)
