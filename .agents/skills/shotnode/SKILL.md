---
name: shotnode
description: Read first to make, edit, or render any video with ShotNode Studio (declarative JSON projects rendered deterministically to MP4). Covers the project contract, the check→preview→approve→render work loop, and routing to the CLI, registry and MCP references.
---

# ShotNode Studio

ShotNode Studio turns a described video into a **declarative JSON project** and renders it to a
**deterministic MP4** with FFmpeg — locally, with no cloud and no account. Projects stay editable
by agents and humans, and every render can be reproduced bit-for-bit.

## Running the CLI

Any of these work — pick the first that applies:

```bash
shotnode <command>                                 # after npm link / npm install -g
node <studio-checkout>/bin/shotnode.js <command>   # from a checkout (absolute path, any cwd)
shotnode <command>                                # after installing from the public repository
```

Do not call project scripts or internal modules directly. Run `doctor --json` first in a new
session; gate on `.ok`.

## Contract — 10 rules every project must obey

1. One **visual** track; it defines the timeline. Overlay/audio tracks add on top.
2. Visual clips are contiguous: with a `transitionOut` of duration D, the next clip starts at
   `prev.start + prev.duration − D`; without one, exactly at `prev.start + prev.duration`.
3. Every clip has a stable, unique `id` — patches and humans reference ids, never positions.
4. Every duration is explicit and > 0. No "until the end" magic.
5. Assets live in `assets/` and are referenced project-relative (`assets/clip.mp4`). Add media
   only via `add-asset` / `shotnode_add_asset` (they copy + probe; use the returned src).
6. No randomness, wall-clock or network inputs anywhere. Determinism is the product.
7. Transitions come from the registry (27 types + aliases); durations stay within (0, 5] s.
8. Text sizes are canvas pixels (fontSize 140 at 1080p ≈ large title). Position presets beat
   raw x/y expressions; use custom expressions only when a preset cannot express the intent.
9. `check` (or `shotnode_check_project`) must pass — zero errors — before any render. Render
   refuses otherwise; warnings do not block but must be read and reported to the human.
10. Render output is verified: the returned summary must show the expected duration, h264/aac
    and resolution. If ffprobe disagrees with the project math, stop and fix the project.

## Keep it editable

- Prefer `shotnode_add_clip` / `shotnode_add_text` / `shotnode_apply_patch` over hand-editing
  `project.json` — patches validate atomically; a refused patch leaves the file untouched.
- Never rename or reuse clip ids in one project; append with `/tracks/N/clips/-`.
- Keep text content in the project (never baked into images) so it stays editable.
- Vertical videos: `--width 1080 --height 1920`. Keep captions in the middle band so platform
  UI chrome does not cover them (roughly 15% top / 20% bottom margins on 9:16).

## Work loop

1. **Propose 2–3 storylines** in plain words (beats, text, media) and let the human pick.
2. Create the project (`shotnode_create_project` / `init`) with a **descriptive unique name**
   (`launch_teaser_v1`) — never `Untitled`, never blank.
3. Add assets, then build the timeline clip by clip.
4. `check --json`; fix every error. Re-run after each structural change.
5. `preview --at` 2–4 key times (scene midpoints, every text window). **Read the PNGs** — that
   is how you see the video; confirm text placement, contrast and the transition midpoints.
6. Give the human the frame PNGs and the storyline summary and wait for approval — passing
   checks alone never justifies rendering.
7. `render --quality good` (draft while iterating, delivery for the final file). Verify the
   returned summary, report the absolute output path.

## What to read next

| Request needs | Read |
|---|---|
| CLI flags, failure recovery | `/shotnode-cli` |
| Transitions, text styles, overlay recipes | `/shotnode-registry` + `references/effects.md` |
| Project schema, contiguity math, patch protocol | `references/format.md` (full: `docs/PROJECT_FORMAT.md`) |
| Driving ZCode/Claude/Cursor via MCP | `/shotnode-mcp` + `docs/MCP.md` |
| Setup problems (ffmpeg, fonts, Pillow) | `doctor --json` first, then `tools/setup_text_tool.sh` |

## Naming etiquette

The product is **ShotNode Studio**; the CLI is `shotnode`; the mobile app is **ShotNode**.
Never shorten the product name to just "Studio" in user-facing text, and do not substitute
other video-framework names when talking about ShotNode.
