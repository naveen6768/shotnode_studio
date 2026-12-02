# Transitions in practice

Transitions join consecutive visual clips. ShotNode ships a fixed catalog of 27 FFmpeg
`xfade` transitions plus three aliases — the validator refuses anything outside the catalog, so
compose from named patterns.

## The catalog at a glance

| Family | Names |
|---|---|
| Dissolves | `fade`, `fadeblack`, `fadewhite` |
| Wipes | `wipeleft`, `wiperight`, `wipeup`, `wipedown`, `diagtl`, `diagtr`, `diagbl`, `diagbr` |
| Slides | `slideleft`, `slideright`, `slideup`, `slidedown`, `smoothleft`, `smoothright`, `smoothup`, `smoothdown` |
| Shapes / effects | `circleopen`, `circleclose`, `radial`, `pixelize`, `hblur`, `zoomin`, `squeezev`, `squeezeh` |
| Aliases | `dissolve` → `fade`, `crossfade` → `fade`, `cut` → hard cut (no filter) |

Full reference with rules: [Transitions catalog](../reference/transitions.md).

## Defaults that read well

- **Hard cuts on the beat** — the default is no `transitionOut` at all; next clip starts exactly
  at `prev.start + prev.duration`.
- **`fade` 0.4s between scenes** — the workhorse dissolve.
- **`fadeblack` 0.6s into a chapter** — reads as a section change.
- **`slideleft` 0.5s for UI/product beats** — directional motion matches product demos.

## Setting a transition

Either shorthand string or object:

```json
{"id":"c_a","type":"video","src":"assets/a.mp4","start":0,"duration":4,
 "transitionOut":{"type":"fadeblack","duration":0.5}}
```

`"transitionOut":"fade"` normalizes to `{type:"fade", duration:0.5}`; `"transitionOut":"cut"`
explicitly means hard cut. Durations must be in (0, 5] seconds.

## The overlap math — the rule agents get wrong most

A transition **consumes overlap**: during the transition, both clips are on screen. With a
0.5s `transitionOut` on clip A, clip B starts 0.5s before A ends:

```
A: start 0, duration 4, transitionOut fadeblack 0.5
B: start = 0 + 4 − 0.5 = 3.5     ← not 4
```

The validator computes the expected start and prints both sides when it disagrees:

```
✗ /tracks/0/clips/1/start: visual clip starts at 4 but must start at 3.5 to stay contiguous
  Fix: with a 0.5s "fadeblack" transitionOut on clip "c_a", the next clip overlaps by the
  transition length: start = 0 + 4 - 0.5
```

The 1e-6 tolerance is deliberate — "close enough" timing is a refused build, not a warning.
[The check gate](../reference/validation.md).

**You rarely need to compute this by hand:** `shotnode_add_clip` without `start` auto-places at
the chain position, respecting the previous clip's transition. Prefer it.

## How it renders

Consecutive clips join with `xfade=transition=<type>:duration=<D>:offset=<running − D>`; hard
cuts join with `concat`. The engine chains the whole visual track into one graph in a single
pass — no intermediate files. [Render engine](../reference/render-engine.md).

## Changing a transition later

```json
{"op":"replace","path":"/tracks/0/clips/0/transitionOut","value":{"type":"slideleft","duration":0.5}},
{"op":"replace","path":"/tracks/0/clips/1/start","value":3.5}
```

Both operations in one patch — the whole patch validates atomically, so the intermediate state
(B not yet moved) never hits disk. [Patch protocol](../reference/patch-protocol.md).

## Related pages

- Contiguity in the schema: [Project format v1](../PROJECT_FORMAT.md)
- Choreographed skeletons: [Recipes](recipes.md)
