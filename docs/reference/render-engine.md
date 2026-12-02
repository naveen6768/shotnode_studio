# Render engine

The render engine compiles a validated project into **one deterministic FFmpeg filter graph**
— no intermediate files, one encode. This page is the map of that graph; the guarantees it
provides are in [Deterministic rendering](../guides/determinism.md).

## Quality presets

| Preset | CRF | x264 preset | Use for |
|---|---|---|---|
| `draft` | 30 | `ultrafast` | iterating — fast looks |
| `good` | 20 | `medium` | review copies (default) |
| `delivery` | 16 | `slow` | the final file |

Fixed encoder parameters: `libx264`, `-pix_fmt yuv420p`, `-r <fps>`, AAC audio at 192 kbit/s,
`+faststart`, explicit `-t <total>`, `-bitexact`, `-nostdin`.

## The visual base chain

1. **Leading black** — if the first visual clip starts after 0, a `color` lavfi source of the
   exact gap is prepended.
2. **Per-clip normalization** — every visual input gets
   `scale=W:H:force_original_aspect_ratio=decrease → pad=W:H:centred:color=<background> →
   setsar=1 → fps=<fps> → format=yuv420p`. Mismatched media pillarboxes; nothing crops.
3. **Joining** — consecutive clips join with `xfade=transition=<type>:duration=<D>:offset=<running−D>`
   when the previous clip has a catalog transition, or `concat` on hard cuts. The chain's
   `running` time is the timeline math you know.
4. **Freeze-pad** — if overlay/audio windows run past the visual chain end, `tpad
   stop_mode=clone` extends the last frame so those windows still render.

## Overlays (text and images, one uniform path)

Text clips are rasterized to transparent PNGs first ([Text tool](text-tool.md)); then every
overlay — text and image — composites identically:

- Inputs are time-shifted to their window start (`-itsoffset S -loop 1 -framerate <fps> -t dur`).
- `format=rgba`, `scale=iw*<scale>:ih*<scale>`, alpha fades
  (`fade=t=in:st=S:d=fi:alpha=1`, `fade=t=out:st=E−fo:d=fo:alpha=1`).
- `overlay=x=<expr>:y=<expr>:enable='between(t,S,E)':eof_action=pass`, applied in `start` order.

Position expressions come from the [style presets](../guides/text-and-captions.md); `custom`
takes raw `x`/`y` FFmpeg expressions.

## The audio graph

Per source: `atrim=0:<dur> → asetpts=PTS-STARTPTS → volume → afade (in/out) → adelay(ms)`.
Video clips on the visual track contribute their audio the same way (skipped entirely when the
source has no audio stream — detected by ffprobe — or `useAudio: false`).

Mixing:

- **0 sources** → `anullsrc` silence, trimmed to the timeline.
- **1 source** → passed through.
- **N sources** → `amix=inputs=N:duration=longest:normalize=0` — **no normalization**; loudness
  management belongs to the author ([Audio](../guides/audio.md)).

The final mix is hard-trimmed to the timeline duration.

## Previews

| Mode | What runs | Output |
|---|---|---|
| `shotnode_preview_frame` / `shotnode preview --at` | The full graph, output-seek to the time, one frame per call | `frames/frame-<t>.png` |
| Desktop filmstrip (`previewSequence`) | One pass with an injected `fps=<n/duration>` filter — evenly sampled strip | `frames/preview/f_###.png` (≤ 48 frames, ≥ 6) |

Previews skip the audio graph entirely (`forPreview`) — they are visual gates, not mixes.

## Failure contract

Render failures carry the FFmpeg stderr tail in the `Fix:` line — usually a bad src or an
unsupported pixel path. `ffmpeg reported success but the output file is missing` means disk
space or permissions. Everything else is a check-gate problem: [The check gate](validation.md).

## Related pages

- The guarantees: [Deterministic rendering](../guides/determinism.md)
- What compiles into this: [Project format v1](../PROJECT_FORMAT.md)
