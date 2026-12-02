# Recipes

Canonical timeline skeletons built from the built-in catalog. Start from a recipe, swap the
content, and keep the choreography — they encode pacing that reads well.

## Launch teaser (30s vertical)

Hook → beats → sting → CTA, with a music bed that fades out:

| Beat | Window | Pattern |
|---|---|---|
| Hook text | 0–2.5s | Title card: `center`, fontSize 140, fades 0.4/0.5 |
| Product beats ×3 | 2.5–17.5s, 5s each | `slideleft` 0.5s between beats |
| Logo sting | 17.5–19s | Overlay image: `scale 0.35`, `center`, fades 0.3 |
| CTA card | 19–22s | Text or image card, hard cut in |
| Music bed | 0–22s | `volume 0.3`, `fadeOut 1.5` |

Build order: create the project vertical → add assets → append visual clips with
`shotnode_add_clip` (auto-placement respects the `slideleft` overlaps) → add the text beats →
patch in the audio track → check → preview the midpoint of every beat → render `good`.

## Explainer (60–90s)

Title → chapters → summary, with captions:

| Beat | Pattern |
|---|---|
| Title card | 0–3s, `center` fontSize 140 |
| Chapters ×4–6 | 8–12s each, `fadeblack` 0.6s between (reads as a section change) |
| Summary card | last 6s |
| Captions | one per chapter beat: subtitle preset, `box: true`, middle band on vertical |

## Social loop (8–15s)

Loop-friendly: no fadeOut on the last visual clip, so the end cuts straight back to the start:

| Beat | Pattern |
|---|---|
| Opener | `zoomin` 0.4s into the first beat |
| Middle | 3 hard cuts on the beat |
| CTA card | last clip, **no `fadeOut`** — loop-clean |

## Composing rules all recipes obey

- One visual track; everything else rides on overlay/audio tracks.
- Every clip has a stable unique `id` and explicit `duration` > 0.
- Transitions only from the [catalog](../reference/transitions.md); durations in (0, 5]s.
- Text stays text (editable), never baked into images.
- `check` passes with zero errors before any render; a human approves the frames first.

These are the project's [ten rules](../introduction.md) restated as habits — the skills package
the same contract for agents: [Agent skills](../agents/skills.md).

## Related pages

- Choose transitions deliberately: [Transitions in practice](transitions.md)
- Vertical placement: [Vertical video](vertical-video.md)
