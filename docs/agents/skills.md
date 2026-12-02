# Agent skills

ShotNode Studio ships four agent skills in [.agents/skills/](../../.agents/skills/) — the same
skill structure the ShotNode agents use everywhere. Skills teach agents the video-production
contract that generic tool descriptions can't: the ten project rules, the work loop, the
catalog, and recovery playbooks.

## The four skills

| Skill | Read it when | It carries |
|---|---|---|
| [`/shotnode`](../../.agents/skills/shotnode/SKILL.md) | Any request to make, edit, or render a video — **read first** | The project contract (10 rules), the work loop, routing to the other references |
| [`/shotnode-cli`](../../.agents/skills/shotnode-cli/SKILL.md) | Driving the CLI by job | Every command, JSON shapes, the failure playbook with `Fix:` hints |
| [`/shotnode-registry`](../../.agents/skills/shotnode-registry/SKILL.md) | Before inventing any visual pattern | 27 transitions + aliases, 5 text presets, overlay recipes, audio patterns, timeline skeletons |
| [`/shotnode-mcp`](../../.agents/skills/shotnode-mcp/SKILL.md) | Driving ZCode/Claude/Cursor over MCP | The 12-tool loop, auto-placement behavior, recovery from refused patches |

Three supporting references live under `shotnode/references/`: `work-loop.md` (the loop in
detail), `format.md` (the working subset of the schema), `effects.md` (the catalog).

## What the skills encode

- **The ten rules** every project must obey — one visual track, contiguity math, stable ids,
  explicit durations, project-relative assets, no randomness, catalog-only transitions,
  check-before-render, verified output.
- **The work loop** with the human approval gate: checks passing never justifies rendering.
- **Recovery patterns**: a refused patch changes nothing on disk; re-read with
  `shotnode_get_project`, recompute zero-based indices, retry.
- **Naming etiquette**: the product is ShotNode Studio; the CLI is `shotnode`; the mobile app is
  ShotNode.

## Installing for your agent

The skills ship with the npm package (inside `.agents/skills/`), so a checkout or install
already has them. For standalone installation into an agent's skill directory, copy the skill
folders — they are plain `SKILL.md` files with optional `references/`.

Agents without skill support still work: the [MCP tool descriptions](../reference/mcp-tools.md)
carry the essential contract inline, and [MCP_CLIENTS.md](../MCP_CLIENTS.md) includes a
verification script that exercises the whole loop.

## Keeping skills honest

The skills are maintained in the same change that changes CLI/MCP behavior — this is a repo
rule ([AGENTS.md](../../AGENTS.md)), so the skills can't drift from the tools. If you extend
the tool surface, update the skill in the same commit.

## Related pages

- Register the server first: [Agent setup](../MCP_CLIENTS.md)
- The tool surface the skills drive: [MCP tool reference](../reference/mcp-tools.md)
