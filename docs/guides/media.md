# Media and assets

Get any footage, image or audio into a ShotNode project the one supported way: through
`add-asset` (CLI) or `shotnode_add_asset` (MCP) — never by hand-copying files into `assets/`.

## Add and probe

```bash
shotnode add-asset launch_teaser_v1 ~/Movies/intro.mp4
```

```
✓ assets/intro.mp4
  duration: 4.0s  video: 1280x720 h264  audio: aac
```

What happens on add:

1. The file is **copied** into `<project>/assets/` (basename preserved; same-name files
   overwrite, so rename before adding when needed).
2. ffprobe summarizes duration, codecs, resolution — the JSON output carries the full probe.
3. The response returns the **project-relative `src`** (`assets/intro.mp4`). Use exactly that
   string in clips; the validator resolves relative paths against the project dir and refuses
   clips whose asset file does not exist.

Over MCP, `shotnode_add_asset` returns the same probe plus the `src`:

```json
{ "asset": "assets/intro.mp4", "absolutePath": "/Users/you/ShotNodeProjects/launch_teaser_v1/assets/intro.mp4",
  "probe": { "durationSeconds": 4.0, "video": { "codec": "h264", "width": 1280, "height": 720 } } }
```

## Probe without adding

`shotnode_probe_media` ffprobes any file on disk without touching a project — use it to check
media before committing to it. The CLI equivalent is just `ffprobe`; the MCP tool exists so a
pure-agent session never needs shell access.

## Supported types

| Kind | Accepts | Notes |
|---|---|---|
| `video` (visual track) | Anything FFmpeg decodes | Scaled to fit and padded to the canvas; audio used unless `useAudio: false` |
| `image` (visual track) | PNG/JPEG/anything FFmpeg reads | Looped at project fps for the clip's duration |
| `image` (overlay track) | **Transparent PNG recommended** | Composites with alpha; scaled by `style.scale` |
| `audio` (audio track) | Anything FFmpeg decodes | Trimmed, volume-ed, faded, delayed, mixed |

## Paths and rules

- Clip `src` values are **project-relative** (`assets/intro.mp4`). Absolute paths are tolerated
  by the resolver but defeat the project's portability — don't.
- The check gate verifies every referenced asset exists:
  `asset file not found: assets/outro.mp4 → add it first: shotnode add-asset …`
  [The check gate](../reference/validation.md).
- `~/` in tool arguments expands to the home directory at the tool boundary only; inside the
  project document, paths stay relative.
- Assets are never modified in place — rendering reads them; color/effects work belongs in your
  media pipeline before `add-asset`.

## Long sources and trims

A clip's `duration` is its timeline length, not the source's. For video, use `sourceOffset`
(seconds into the source) to pick the in-point:

```json
{"id":"c_hook","type":"video","src":"assets/interview.mp4","start":0,"duration":2.5,"sourceOffset":14.0}
```

The engine renders `-ss 14.0 -t 2.5` for that input — deterministic and frame-accurate.

## Related pages

- Placing clips: [The work loop](work-loop.md) · [Patch protocol](../reference/patch-protocol.md)
- Audio-specific behavior: [Audio](audio.md)
