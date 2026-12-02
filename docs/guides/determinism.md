# Deterministic rendering

Determinism is the product: same project + same assets + same FFmpeg build ⇒ the same MP4,
every time. This page explains how that is enforced and what can quietly break it.

## What the engine guarantees

1. **Explicit seeking and trimming.** Every input enters the graph with explicit `-ss`/`-t`
   (and overlays are time-shifted with `-itsoffset`); nothing relies on decode-from-start
   behavior or default durations.
2. **Fixed encoder parameters.** Quality presets pin CRF and preset (`draft`/`good`/`delivery`);
   `-bitexact` strips encoder-embedded metadata variance; the target duration is passed
   explicitly with `-t`.
3. **A closed world.** The format has no fields for randomness, wall-clock time, or network
   sources — there is nothing to nondeterministically read. Keep it that way: do not add such
   fields.
4. **Frame-exact compositing.** The visual chain is scaled/padded to the canvas (`setsar=1`),
   normalized to the project fps, joined with `xfade` at exact offsets (`running − td`) or
   `concat`; overlays composite in `start` order inside explicit `between(t,S,E)` windows.
5. **Verified output.** Every render ends with an ffprobe summary — the engine checks its own
   work, and so should you.

## What can break determinism

| Cause | Effect | Guard |
|---|---|---|
| Different FFmpeg build/version | Encoders differ → bitstream differs | Pin the FFmpeg build per pipeline; determinism is per-build by contract |
| Edited assets without re-render | Output reflects the old bytes | Re-render; asset content is read at render time |
| Hand-editing `project.json` during an agent run | Two writers, last save wins | Mutate only through the patch protocol — it validates atomically |
| Deleting `frames/.text-cache/` between renders with a changed font install | Text re-rasterizes differently | Text rasterization is deterministic for the same Pillow + font; keep fonts stable per project |
| Wall-clock fields added by hand | Forbidden by design | The format has no such fields; `check` and code review are the gate |

Timestamps inside `project.json` (`createdAt`/`modifiedAt`) are bookkeeping, never rendered.

## Determinism vs "close enough"

The validator's contiguity check allows only 1e-6 seconds of slack on visual-chain starts. That
is deliberate: a 0.3s-slack "close enough" project renders fine once and then silently changes
behavior the day transition durations change. The check gate turns that class of bug into a
refused build. [The check gate](../reference/validation.md).

## Reproducing a render

```bash
shotnode inspect my_project --json     # resolved timeline + asset list
shotnode render my_project --quality good --out renders/repro.mp4
# renders/repro.mp4 is bit-comparable to renders/my_project-good.mp4
```

Compare with your tool of choice (e.g. hash the files): identical project + assets + FFmpeg
build ⇒ identical bytes.

## Related pages

- The loop determinism serves: [The work loop](work-loop.md)
- Graph compilation details: [Render engine](../reference/render-engine.md)
