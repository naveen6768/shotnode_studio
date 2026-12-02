// Manages the embedded studio: a foreground `hyperframes preview` child process
// the desktop app owns for the lifetime of an open composition project.
//
// Embed protocol (upstream-supported, hyperframes 0.9.75):
//   - `HYPERFRAMES_DESKTOP_PROJECT=1` marks the host-app context (the CLI then
//     refuses detached `--background` runs and suppresses its own open hints —
//     the host owns the child).
//   - `preview <dir> --foreground --port <N> --no-open --json` prints one JSON
//     line per lifecycle event; the start event carries
//     {result: {serverUrl, studioUrl, port, pid, ready}}.
//   - The child is killed (SIGTERM → SIGKILL) when the project closes or the app quits.
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

let child = null;
let current = null; // { projectDir, projectName, port, studioUrl, onEvent, onExit }
let pending = null; // { resolve, reject } of the in-flight start call
let outputTail = [];

export function studioRunning() {
  return child !== null && current !== null;
}

export function studioState() {
  return current ? { ...current, onEvent: undefined, onExit: undefined } : null;
}

function hyperframesScript() {
  const pkgPath = require.resolve("hyperframes/package.json");
  const pkg = require(pkgPath);
  const bin = pkg.bin?.hyperframes ?? "bin/hyperframes.mjs";
  return path.join(path.dirname(pkgPath), bin);
}

/** Child runtime: the running Electron binary in Node mode — identical in dev and packaged. */
function childCommand() {
  // Full env (PATH matters for ffmpeg/python3 inside the CLI) + Node mode.
  return { cmd: process.execPath, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } };
}

function pickFreePort(host = "127.0.0.1") {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, host, () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on("error", reject);
  });
}

function projectNameOf(dir) {
  return path.basename(dir).replace(/[^a-zA-Z0-9_-]+/g, "_");
}

function noteOutput(text, win) {
  outputTail.push(text);
  if (outputTail.length > 100) outputTail.shift();
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{")) continue;
    let event;
    try {
      event = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (event?.operation === "start" && pending) {
      const { resolve, reject } = pending;
      pending = null;
      if (event.ok) {
        const r = event.result ?? {};
        current = {
          ...current,
          projectDir: r.projectDir ?? current?.projectDir,
          projectName: r.projectName ?? projectNameOf(current?.projectDir ?? ""),
          port: r.port ?? current?.port,
          pid: r.pid,
          serverUrl: r.serverUrl,
          studioUrl:
            r.studioUrl ??
            `${r.serverUrl}/#project/${encodeURIComponent(projectNameOf(current?.projectDir ?? ""))}`,
        };
        resolve({ ok: true, ...current, onEvent: undefined, onExit: undefined });
      } else {
        reject(new Error(event.error?.message ?? "The studio preview failed to start."));
      }
    }
    if (win && !win.isDestroyed()) {
      win.webContents.send("studio:event", event);
    }
  }
}

export async function startStudioPreview({ projectDir, win, onEvent, onExit } = {}) {
  if (child) throw new Error("A studio preview is already running — close the current project first.");
  if (!projectDir) throw new Error("startStudioPreview needs a projectDir.");

  const script = hyperframesScript();
  const { cmd, env } = childCommand();
  const port = await pickFreePort();
  outputTail = [];
  current = { projectDir, projectName: projectNameOf(projectDir), port, onEvent, onExit };

  const started = new Promise((resolve, reject) => {
    pending = { resolve, reject };
    const timer = setTimeout(() => {
      if (pending) {
        const { reject: fail } = pending;
        pending = null;
        fail(new Error(
          `The studio server did not report ready within 30s. Last output:\n${outputTail.join("").slice(-1500)}`,
        ));
      }
    }, 30_000);
    timer.unref?.();
  });

  child = spawn(cmd, [script, "preview", projectDir, "--foreground", "--port", String(port), "--no-open", "--json"], {
    env: { ...env, HYPERFRAMES_DESKTOP_PROJECT: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (c) => noteOutput(String(c), win));
  child.stderr.on("data", (c) => noteOutput(String(c), win));
  child.on("exit", (code, signal) => {
    const wasCurrent = current;
    const waiting = pending;
    child = null;
    current = null;
    if (waiting) {
      pending = null;
      waiting.reject(new Error(
        `The studio preview exited before it was ready (code ${code ?? "null"}). Last output:\n${outputTail.join("").slice(-1500)}`,
      ));
    }
    if (wasCurrent?.onExit) wasCurrent.onExit({ code, signal });
  });

  try {
    return await started;
  } catch (error) {
    try { child?.kill("SIGKILL"); } catch { /* already gone */ }
    child = null;
    current = null;
    throw error;
  }
}

export async function stopStudioPreview({ timeoutMs = 5000 } = {}) {
  if (!child) return { stopped: false };
  const c = child;
  current = null;
  return new Promise((resolve) => {
    const killTimer = setTimeout(() => {
      try { c.kill("SIGKILL"); } catch { /* already gone */ }
    }, timeoutMs);
    killTimer.unref?.();
    c.once("exit", () => {
      clearTimeout(killTimer);
      resolve({ stopped: true });
    });
    try { c.kill("SIGTERM"); } catch {
      clearTimeout(killTimer);
      resolve({ stopped: true });
    }
  });
}

export function studioOutputTail() {
  return outputTail.join("");
}
