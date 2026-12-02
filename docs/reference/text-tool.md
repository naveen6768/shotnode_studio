# Text tool

Text overlays render through a deterministic Pillow-based rasterizer instead of FFmpeg
`drawtext` — so any FFmpeg build works (including Homebrew 9.x, which lacks freetype) and
filter-escaping issues vanish. Text becomes a tightly-cropped transparent RGBA PNG composited
exactly like any image overlay: WYSIWYG is exact.

## One-time setup

```bash
bash tools/setup_text_tool.sh
```

Installs the Pillow wheel into `~/.shotnode/pylibs` (wheel-only, **no pip, no venv** — pip is
deliberately not used because it is broken on some current macOS installs via truststore).
Arch-aware platform tags select the wheel; `SHOTNODE_PYLIBS` and `SHOTNODE_PYTHON_BIN` can
redirect the target. Verify with `shotnode doctor` (the `textTool` line) — text overlays
cannot render without it and the error carries this fix.

## How rendering works

1. The text spec (text, font, size, color, max-width, line-spacing, align, box) is hashed
   (SHA-1) into a cache key.
2. `tools/text_to_png.py` rasterizes the PNG into `frames/.text-cache/text-<key>.png`.
3. The cache is keyed by the full spec — same spec, same PNG, no re-rasterization.

## Caching behavior

- **Stale text after a change?** The cache key includes every spec field, so edited text
  re-rasterizes automatically; only environment-level changes (a different font installed at
  the same path) can make an old cache entry stale. Delete the project's
  `frames/.text-cache/` directory and re-render.
- Cached PNGs are part of the project's `frames/` workspace, not the source of truth — the
  document is.

## Fonts

Resolution order for a text clip's `style.font`:

1. An absolute path to a `.ttf`/`.otf`/`.ttc` (used directly).
2. A known family name — `sf`, `sf pro`, `system`, `arial`, `helvetica`, `dejavu`,
   `dejavu sans`, `segoe`, `segoe ui` — mapped to a platform file.
3. Fallback: the first existing platform default — macOS `SFNS.ttf` → `Arial.ttf` →
   `Helvetica.ttc`; Linux `DejaVuSans.ttf`; Windows `arial.ttf`/`segoeui.ttf`.

An unresolvable family is a **warning** (`font_fallback`), not an error: the render proceeds
with the platform default. Deterministic per machine — keep fonts stable per project.
[The check gate](validation.md).

## The rasterizer interface

`tools/text_to_png.py` (invoked by the engine; useful for debugging):

```bash
python3 tools/text_to_png.py \
  --text-file caption.txt --font /System/Library/Fonts/SFNS.ttf --size 56 \
  --color '#FFFFFF' --max-width 760 --line-spacing 0 --align left \
  --box '#000000B3' --box-pad 24 --out caption.png
```

| Flag | Meaning |
|---|---|
| `--text-file` | Text source file (the engine writes the clip's text there, avoiding argv escaping) |
| `--font`, `--size`, `--color` | Font file path, canvas-pixel size, `#RRGGBB[AA]` |
| `--max-width` | Wrap width in px; 0 = no wrap |
| `--line-spacing`, `--align` | Leading (px) and `left`/`center`/`right` |
| `--box`, `--box-pad` | Background plate color + padding |
| `--out` | Output PNG path |

Requires `PYTHONPATH` to point at the Pillow install (`SHOTNODE_PYLIBS`); `SHOTNODE_PYTHON`
overrides the interpreter (default `python3`).

## Related pages

- The style surface on clips: [Text and captions](../guides/text-and-captions.md)
- Where PNGs composite: [Render engine](render-engine.md)
- Environment variables: [Environment & filesystem](environment.md)
