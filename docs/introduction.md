# What is ShotNode Studio?

ShotNode Studio is a free, open-source, local-first video framework: you describe a video, an
AI agent (or you) builds a declarative JSON project, and ShotNode renders it to a deterministic
MP4 with FFmpeg — no cloud, no account, no per-render fees.

## Three things to know

**Agent-built.** You make the request in plain words; the agent drives ShotNode through the CLI
or the 12-tool MCP server and writes the project as plain JSON. You never need to hand-edit a
file.

**Editable.** The result is a project folder — `project.json` plus `assets/`, `renders/`,
`frames/` — not a flattened black box. Agents edit it through a validated JSON Patch protocol,
humans edit it in the desktop editor, and both work on the same document through the same
engine.

**Deterministic render.** Same project + same assets + same FFmpeg build = the same MP4, every
time. Every input is seeked and trimmed explicitly, the encoder runs with fixed presets and
`-bitexact`, and the format simply has no fields for randomness, wall-clock time or network
sources.

## The shape of the system

```
agent writes project.json  →  shotnode check  →  preview frames  →  (you approve)  →  shotnode render
```

One engine, three surfaces:

| Surface | What it is | Where it runs |
|---|---|---|
| **CLI** (`shotnode`) | `init`, `add-asset`, `apply`, `check`, `preview`, `render`, `doctor` | Any terminal; Node 22+ and FFmpeg on PATH |
| **MCP server** (`shotnode mcp`) | 12 `shotnode_*` tools over stdio JSON-RPC | Any MCP client: Claude, Codex, Cursor, Grok, ZCode |
| **Desktop app** | A two-engine shell: project home, legacy JSON editor, embedded Studio for compositions | macOS today |

All three surfaces call the same `src/*.js` modules — the validator, the patch applier and the
renderer cannot drift apart between agent, CLI and desktop.

## What it makes

ShotNode composites one **visual** track (video/images joined by transitions) with N **overlay**
tracks (text and images with alpha fades) and N **audio** tracks (mixed without normalization).
Typical deliverables:

- Launch teasers and product announcements (vertical 1080×1920 or landscape)
- Explainers with chapter cards and captions
- Social loops with kinetic text beats
- Logo stings, lower thirds, watermark passes over existing footage

The built-in catalog ships 27 FFmpeg `xfade` transitions, five text presets and named audio
patterns — agents compose from named patterns instead of inventing effects the validator will
refuse.

## What it is not

- Not a hosted service: nothing is uploaded, there is no telemetry, and there is nothing to
  sign into.
- Not a general NLE: there is no keyframing, no speed ramps, no color grading — the model is a
  declarative timeline that an agent can author and re-author reliably.
- Not the mobile app: ShotNode (the mobile editor) and ShotNode Studio share a project world
  model — the patch protocol mirrors the mobile editor's timeline patch applier — but they are
  separate products.

## Related pages

- Make your first video in five minutes: [Quickstart](quickstart.md)
- How agents drive ShotNode: [Agent setup](MCP_CLIENTS.md)
- The full project contract: [Project format v1](PROJECT_FORMAT.md)
