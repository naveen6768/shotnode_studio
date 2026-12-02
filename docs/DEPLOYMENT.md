# Deployment runbook — taking ShotNode Studio to the general public

The complete, ordered path from this repo to a publicly usable product: CLI + MCP server +
agent skills via npm, discoverable MCP registration, agent skills installable by any agent,
and the desktop app as signed release artifacts. Everything the public path needs already
exists in the repo — this runbook just sequences it.

## What ships

| Surface | Distribution | Status in repo |
|---|---|---|
| **CLI** (`shotnode`) | npm global install | Ready — stdlib-only, `bin` wired, `engines.node >=22` |
| **MCP server** (`shotnode mcp`) | Same npm package, run by any MCP client | Ready — 12 tools, protocol negotiation, verified cross-agent |
| **Agent skills** (4 + references) | Inside the npm package + `npx skills add` from the repo | Ready — `.agents/skills/` |
| **Docs** (26 pages + `llms.txt`) | Ship in the package; optional docs site later | Ready — [docs/index.md](index.md) |
| **Desktop app** | GitHub Releases (signed/notarized macOS build) | Builds today via `npm run dist:dir`; signing is the remaining step |
| **`server.json`** | MCP registry submission manifest | Added at repo root |

## Phase 0 — preconditions (~30 min)

1. **npm account**: create at npmjs.com (enable 2FA), then `npm login` locally. Verified
   precondition: `npm view shotnode-studio` currently 404s → **the package name is free**.
2. **GitHub repo**: create the public repo, then:
   ```bash
   git remote add origin git@github.com:<owner>/shotnode_studio.git
   git push -u origin main
   ```
3. **Set package metadata** in `package.json` once the remote exists:
   ```json
   "repository": { "type": "git", "url": "git+https://github.com/<owner>/shotnode_studio.git" },
   "homepage": "https://github.com/<owner>/shotnode_studio#readme",
   "bugs": { "url": "https://github.com/<owner>/shotnode_studio/issues" }
   ```
4. Update the placeholder repo URLs in [`server.json`](../server.json) to the real owner.

## Phase 1 — CI + release pipeline (~30 min)

The repo ships [`.github/workflows/ci.yml`](../.github/workflows/ci.yml): every push/PR runs
e2e + MCP smoke on macOS and Linux (ffmpeg is preinstalled on GitHub runners). Tag pushes
(`v*`) publish to npm automatically — add an `NPM_TOKEN` secret
(npmjs.com → Access Tokens → Publish; automate → GitHub secrets).

## Phase 2 — npm publish (the public MCP distribution) (~15 min)

```bash
npm version 1.0.0          # production bump; creates the git tag
git push --follow-tags     # CI runs the full suite; the tag job publishes
# or manually: npm publish --access public   (prepublishOnly runs e2e + MCP smoke first)
```

What the public gets from this one command:

- `npm install -g shotnode-studio` → `shotnode` on PATH → `shotnode mcp` works everywhere.
- **Zero-install MCP registration** — clients can run it without a global install:
  ```json
  { "mcpServers": { "shotnode": { "command": "npx", "args": ["-y", "shotnode-studio", "mcp"] } } }
  ```
- Skills, docs and `llms.txt` inside the package (all whitelisted in `files`).

**Post-publish verification (do not skip):**

```bash
npm install -g --prefix /tmp/sn-verify shotnode-studio
node /tmp/sn-verify/lib/node_modules/shotnode-studio/test/mcp_smoke.mjs   # full render loop
printf '%s\n%s\n%s\n' \
 '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}' \
 '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
 '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
 | npx -y shotnode-studio mcp | tail -1    # zero-install path: expect 12 tools
```

## Phase 3 — make the MCP discoverable (~1–2 h)

1. **Update [MCP_CLIENTS.md](MCP_CLIENTS.md)** after publish: switch the primary snippet to the
   `npx -y shotnode-studio mcp` zero-install form (keep `shotnode mcp` for global installs).
2. **Official MCP Registry**: submit [`server.json`](../server.json)
   (registry.modelcontextprotocol.io — server submissions; validate the manifest against the
   registry's current `server.json` schema at submission time; the file already carries the
   stdio transport + npm package reference).
3. **Third-party directories**: list on PulseMCP, Smithery, Glama, mcp.so — all accept stdio
   servers with a package name; the same `server.json` content answers their forms.
4. **README install badges** (npm version/downloads) and the Quickstart's
   `npm install -g shotnode-studio` line become live the moment the package exists.

## Phase 4 — agent skills distribution (~30 min)

- **Already shipped** in the npm package (`.agents/skills/` is whitelisted in `files`).
- **Agent-native install**: once the repo is public, `npx skills add <owner>/shotnode_studio`
  installs the four skills straight from the repo (the `.agents/skills/` layout is what the
  skills.sh installer reads). Add this line to the README and
  [agents/skills.md](agents/skills.md) after the repo is up.
- Maintenance rule (AGENTS.md): any CLI/MCP behavior change updates the skill in the same
  commit — this keeps the public skills trustworthy.

## Phase 5 — desktop app (~half day + Apple signing)

1. Build: `npm run dist:dir` → unpacked `.app` in `dist/`.
2. For public distribution: `electron-builder` mac target (dmg + zip) with code signing and
   **notarization** (paid Apple Developer ID; `APPLE_ID`/`APPLE_APP_SPECIFIC_PASSWORD`/
   `APPLE_TEAM_ID` in CI secrets). Unsigned builds must say "local, unsigned" (the About panel
   already does).
3. Publish artifacts to **GitHub Releases** with SHA-256 checksums per file.
4. Windows/Linux builds are **phase 2**: the engine is cross-platform by design (font
   candidates for DejaVu/Segoe already ship), but only macOS is verified today — do not claim
   Windows support in docs until CI smoke passes there.

## Phase 6 — operations (ongoing)

- **Support**: GitHub Issues (bug/feature templates), `SECURITY.md` for reports.
- **Versioning**: semver; `npm version` + git tags; changelog notes in GitHub Releases.
- **Docs site (optional)**: `docs/` is plain markdown ready for GitHub Pages or Mintlify.
- **Privacy posture**: keep it — no network, no telemetry. State it everywhere it matters
  (README, MCP.md, registry listings); it's a real differentiator for MCP servers.

## Go-live checklist

- [ ] npm account + `npm login` (2FA on)
- [ ] GitHub repo public + pushed; `repository/homepage/bugs` set in `package.json`
- [ ] CI green on main (macOS + Linux)
- [ ] `NPM_TOKEN` secret in place; `npm version 1.0.0` tag → published
- [ ] Post-publish verification passed (global install + `npx -y` path, 12 tools, render loop)
- [ ] MCP_CLIENTS.md switched to zero-install snippet; README quickstart live
- [ ] Official MCP Registry submission (server.json) accepted
- [ ] Directory listings (Smithery/PulseMCP/Glama) submitted
- [ ] `npx skills add <owner>/shotnode_studio` verified; README line added
- [ ] Desktop: notarized dmg+zip on GitHub Releases with checksums (macOS first)
- [ ] SECURITY.md + issue templates; releases carry changelog notes

## Related pages

- Everything verified before deployment: [Testing](developers/testing.md)
- How clients register: [MCP_CLIENTS.md](MCP_CLIENTS.md)
- The docs entry point for the public: [index.md](index.md)
