# Testing

ShotNode verifies behavior end to end with real renders — there is no unit-test framework, by
design; graph bugs are visual and protocol bugs are conversational. Three suites cover it.

## The suites

### `bash test/e2e.sh` — CLI end to end

Synthetic media (FFmpeg lavfi, fully local) through the real CLI: doctor → text tool →
init → add-asset + probe → 3-op patch → invalid patch refused (project unchanged) → check →
3 preview PNGs → render (ffprobe-verified h264/aac/resolution/duration) → draft preset →
registry. 12 assertions, exit 0 on pass.

### `node test/mcp_smoke.mjs` — MCP end to end

Spawns `shotnode mcp` over stdio and drives the full protocol: handshake (protocol echo,
serverInfo), ping, tools/list (12 tools, `shotnode_*` naming), then create → add_asset →
add_clip (auto-place) → add_text → apply_patch (replace + refusal) → check → preview →
**render with h264 verification**, plus unknown-tool `-32602`. Self-contained: temp
`SHOTNODE_PROJECTS_ROOT`, no external media.

### Cross-agent probes (maintained as needed)

A scenario matrix over the raw stdio server: older/newer protocol versions, missing version,
hostile input (garbage methods, unknown tools, missing args), double initialize, notification
handling. Keeps the server honest for *every* MCP client, not just one.

## Verify before claiming done

The repo rule ([AGENTS.md](../../AGENTS.md)):

```bash
bash test/e2e.sh          # must pass
node test/mcp_smoke.mjs   # must pass
```

Additional gates:

- Changed `electron/*` or `studio/*` → re-capture screenshots and **look at them** — layout
  regressions (flex/grid min-height chains) are visual:
  `npx electron . --screenshot out.png` (plus `--shot-view settings`, `--shot-legacy`).
- Changed `src/render.js` or `tools/text_to_png.py` → rebuild the demo
  (`bash examples/demo/make_demo.sh`) and **look at extracted frames**.
- Changed MCP/CLI behavior → update the skills in the same change.

## What runs before publish

`npm publish` is gated by `prepublishOnly`, which runs e2e + MCP smoke — a failing environment
(ffmpeg missing, etc.) blocks the publish. Install the packed tarball into an isolated prefix
and re-run the smoke test from *the installed copy* to verify the artifact, not the checkout:

```bash
npm pack
npm install -g --prefix /tmp/sn-test shotnode-studio-0.1.0.tgz
node /tmp/sn-test/lib/node_modules/shotnode-studio/test/mcp_smoke.mjs
```

## Writing tests

- Test through the surfaces (CLI argv, JSON-RPC stdio), not module internals — that's what the
  contract is.
- Synthetic media only: `testsrc2`, `gradients`, `sine` lavfi sources — no network, no fixtures
  to download.
- Work dirs via `mktemp -d` + `SHOTNODE_PROJECTS_ROOT` override; clean up with a trap.
- A new tool/flag means: e2e step (CLI), smoke step (MCP), doc page, skill row — all four.

## Related pages

- The contract the tests assert: [The check gate](../reference/validation.md)
- Contributor rules: [Contributing](contributing.md)
