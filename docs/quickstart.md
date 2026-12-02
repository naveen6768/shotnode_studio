# Make your first video

Make a first video with ShotNode Studio in one of three ways: the CLI in your terminal, your
own AI agent over MCP, or the desktop app. All three produce the same thing — a project folder
under `~/ShotNodeProjects` and an MP4 in its `renders/` directory.

## Prerequisites

- Node 22+
- FFmpeg and ffprobe on PATH (`ffmpeg -version` must work; drawtext/freetype are **not**
  required)
- Python 3 with the Pillow wheel for text overlays (one-time setup below)

Set up once:

```bash
npm install -g github:naveen6768/shotnode_studio     # or npm link inside a checkout
bash tools/setup_text_tool.sh      # installs Pillow wheel-only into ~/.shotnode/pylibs
shotnode doctor
```

`doctor` should print five green lines — ffmpeg, ffprobe, font, textTool, projectsRoot:

```
✓ ffmpeg: ffmpeg version 9.0.1 ...
✓ ffprobe: ffprobe version 9.0.1 ...
✓ font: /System/Library/Fonts/SFNS.ttf
✓ textTool: Pillow 13.0.0 via python3 (PYTHONPATH=~/.shotnode/pylibs)
✓ projectsRoot: /Users/you/ShotNodeProjects
✓ doctor passed
```

Gate on `✓ doctor passed` before anything else. Problems: [Troubleshooting](help.md).

## Path 1 — CLI (see everything with your own eyes)

```bash
# 1. Create and register a project (1920x1080 landscape; add --width 1080 --height 1920 for vertical)
shotnode init first_video_v1
# ✓ project "first_video_v1" at /Users/you/ShotNodeProjects/first_video_v1

# 2. Add media — it is copied into assets/ and probed
shotnode add-asset first_video_v1 ~/Movies/intro.mp4
# ✓ assets/intro.mp4
#   duration: 4.0s  video: 1280x720 h264  audio: aac

# 3. Build the timeline with a JSON Patch (save this as patch.json)
cat > patch.json <<'EOF'
[
  {"op":"add","path":"/tracks/0/clips/-","value":{"id":"c_intro","type":"video","src":"assets/intro.mp4","start":0,"duration":4}},
  {"op":"add","path":"/tracks/-","value":{"id":"t_overlay","kind":"overlay","clips":[]}},
  {"op":"add","path":"/tracks/1/clips/-","value":{"id":"c_title","type":"text","text":"My first video","start":0.3,"duration":2,"style":{"position":"center","fontSize":140,"fadeIn":0.4,"fadeOut":0.5}}}
]
EOF
shotnode apply first_video_v1 patch.json
# ✓ applied 3 operation(s)

# 4. Check — the validation gate
shotnode check first_video_v1
# ✓ check passed

# 5. Look at frames before rendering
shotnode preview first_video_v1 --at 1.0,3.5
# ✓ /Users/you/ShotNodeProjects/first_video_v1/frames/frame-1_0.png
# ✓ /Users/you/ShotNodeProjects/first_video_v1/frames/frame-3_5.png

# 6. Render
shotnode render first_video_v1 --quality good
# ✓ /Users/you/ShotNodeProjects/first_video_v1/renders/first_video_v1-good.mp4
# { "video": { "codec": "h264", "width": 1920, "height": 1080 }, ... }
```

Verify the summary: `video.codec` is `h264`, `durationSeconds` matches your timeline math.
Full command reference: [CLI reference](reference/cli.md).

No media of your own yet? `bash examples/demo/make_demo.sh` builds a fully synthetic demo
project end to end.

## Path 2 — your AI agent over MCP (the agent does the work)

Register the MCP server once in your client — Claude Desktop, Codex, Cursor, Grok, ZCode all
use the same definition:

```json
{ "mcpServers": { "shotnode": { "command": "shotnode", "args": ["mcp"] } } }
```

Client-by-client config files and a handshake smoke test: [Agent setup](MCP_CLIENTS.md).
Then ask, in plain words:

> Using the shotnode tools, make a 10-second vertical product teaser: gradient-style intro
> clip, a title card, two beats, captions, and a music bed. Show me preview frames before
> rendering.

The agent runs the canonical loop — `shotnode_create_project` → `shotnode_add_asset` →
`shotnode_add_clip` / `shotnode_add_text` → `shotnode_check_project` → `shotnode_preview_frame`
→ you approve → `shotnode_render_project` — and reports the absolute MP4 path with an
ffprobe-verified summary. See it done end to end without a client:

```bash
node examples/mcp_motion_graphics.mjs    # a 15.2s vertical teaser produced THROUGH the MCP tools
```

## Path 3 — desktop app

```bash
npm run app            # from a checkout
```

The home screen shows a card for every project under `~/ShotNodeProjects`. Start cards create
a new project (composition, vertical, or legacy JSON); legacy JSON projects open in the built-in
editor with a three-lane timeline, filmstrip preview, inspector and Render MP4 button.
Walkthrough: [ShotNode Studio Desktop](desktop/studio-app.md).

## What happens under the hood

Every path converges on the same engine: the validator gates every mutation, the patch protocol
is the only edit path, and the renderer compiles one deterministic FFmpeg graph.
[How the render works](reference/render-engine.md).

## Related pages

- The loop in detail, with the approval gate: [The work loop](guides/work-loop.md)
- The exact rules projects obey: [Project format v1](PROJECT_FORMAT.md)
- Something failed? [Troubleshooting](help.md)
