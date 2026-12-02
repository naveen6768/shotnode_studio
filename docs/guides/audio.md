# Audio

Audio in ShotNode comes from two places: the audio streams inside visual-track video clips, and
dedicated audio-track clips. Both are trimmed, volume-ed, faded, delayed, then mixed **without
normalization** — the mix you describe is the mix you get.

## Two sources of audio

**Inside video clips.** Every visual-track video clip contributes its own audio unless you mute
it:

```json
{"id":"c_intro","type":"video","src":"assets/intro.mp4","start":0,"duration":4,"useAudio":false}
```

`useAudio: false` drops the source stream entirely; `volume` scales it (0–2, 1 = source
loudness). Silent sources (no audio stream at all) are detected via ffprobe and skipped
cleanly — they contribute nothing instead of breaking the graph.

**On audio tracks.** Any number of audio tracks; each holds audio clips:

```json
{"id":"c_music","type":"audio","src":"assets/music.m4a","start":0,"duration":6.5,"volume":0.35,"fadeOut":1.2}
```

## Per-clip controls

| Field | Applies to | Meaning |
|---|---|---|
| `volume` | audio clips, video clips | 0–2 multiplier; 1 = source loudness. Validated in [0, 2] |
| `fadeIn`, `fadeOut` | audio clips | Seconds; `afade` inside the clip window (`t=out` starts at `duration − fadeOut`) |
| `useAudio` | video clips | `false` excludes the source audio stream |
| `start` | all | The clip is delayed to start here (`adelay`, millisecond precision) |

## Named patterns that read well

| Pattern | Clip |
|---|---|
| Bed under everything | `{"start":0,"duration":<timeline>,"volume":0.3,"fadeOut":1.5}` |
| Whoosh on a transition | audio clip starting 0.2s before the cut, `volume:0.8` |
| Mute source video | `"useAudio": false` on the visual clip (or `volume: 0`) |

## The mixing rule that matters

Mixing uses `amix` with **`normalize=0`** — no automatic loudness compensation. That is what
makes the mix deterministic and describable, and it puts loudness management on the author:

- With **two or fewer overlapping sources**, per-clip `volume: 1` is fine.
- With **more than two overlapping sources**, keep per-clip volumes ≤ 0.5 so peaks don't clip.
- Endings fade out (`fadeOut` on the bed) rather than stopping dead.

The final mix is hard-trimmed to the timeline duration computed from the project.

## Check and preview

The validator checks volumes are within [0, 2] and that audio assets exist; there is no
waveform preview — verify a mix by rendering a `draft` and listening. Audio runs through the
same check gate as everything else: [The check gate](../reference/validation.md).

The audio graph behind all this (atrim → asetpts → volume → afade → adelay → amix, silence
generated for projects with no audio): [Render engine](../reference/render-engine.md).

## Related pages

- Muting and sources: [Media and assets](media.md)
- Mixing into the loop: [The work loop](work-loop.md)
