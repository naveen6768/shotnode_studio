# Contributing

The rules that keep ShotNode Studio coherent as it grows — distilled from
[AGENTS.md](../../AGENTS.md), which is the authoritative source.

## Architecture invariants

1. **CLI + MCP stay stdlib-only.** `src/*.js` must have zero npm runtime dependencies. The
   desktop's embedded Studio stack (`@hyperframes/*`, pinned 0.9.75) is the one user-approved
   runtime-dependency exception; do not add further runtime deps without explicit approval.
2. **FFmpeg/ffprobe on PATH are the only required external tools.** Text overlays go through
   the Pillow wheel setup (`tools/setup_text_tool.sh`, installing into `~/.shotnode/pylibs`) —
   never introduce a pip/venv dependency.
3. **No duplicated engine logic in `electron/main.mjs`.** The desktop reuses `src/*` and the
   MCP tool implementations (`TOOL_IMPLS`) — one engine, three surfaces.
4. **Embedded Studio house rules:** the shell never launches the studio child with
   `--background` (the CLI refuses it in host-app context); upstream attribution in
   [NOTICE](../../NOTICE) stays intact; never copy closed-app code into this repo.

## The edit protocol

- Never hand-edit a registered `project.json` while an agent loop owns it. Go through
  `shotnode apply` / `shotnode_add_clip` / `shotnode_apply_patch` so validation runs
  atomically.
- Every project gets a unique descriptive name (`<purpose>_v1`) — never `Untitled`, never
  blank.
- Always run `check` before `render`; render refuses on errors anyway.
- Preview frames are the review artifact: extract PNGs and let the human look before rendering.

## Behavior changes ship with docs and skills

Skills live in `.agents/skills/` and are canonical. **A change that alters CLI/MCP behavior
updates the matching skill in the same change.** The same applies to the pages under
`docs/` — see [Testing](testing.md) for the full verify-before-done checklist.

## Licensing

Apache-2.0. Keep [LICENSE](../../LICENSE) and [NOTICE](../../NOTICE) intact when
redistributing. Ship ShotNode branding only — no third-party product names in user-facing
text or docs (the naming etiquette in the [`/shotnode` skill](../../.agents/skills/shotnode/SKILL.md)
applies to code, docs and UI alike).

## Commit conventions

Recent history follows conventional-commit style scoped by surface:
`feat(desktop): …`, `fix(desktop): …`, `docs: …`, `feat: …`. Keep a change focused: one
surface (or doc set) per commit, tests green before it lands.

## Where to start

- [Architecture](architecture.md) — the module map and invariants
- [Testing](testing.md) — the suites and the visual gates
- Good first changes: doc gaps, `Fix:`-hint quality, doctor detail messages, new transition
  coverage in the registry skill
