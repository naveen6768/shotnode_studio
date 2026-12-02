// ShotNode Studio — MCP server end-to-end smoke test.
// Spawns `shotnode mcp` over stdio, performs the MCP handshake, lists tools,
// and drives a full create → add-asset → add-clip → check → render cycle.
// Copyright 2026 ShotNode contributors. Apache-2.0.

import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'shotnode-mcp-'));
process.env.SHOTNODE_PROJECTS_ROOT = path.join(WORK, 'projects');
process.env.PYTHONPATH = path.join(os.homedir(), '.shotnode', 'pylibs');

const child = spawn('node', [path.join(ROOT, 'bin', 'shotnode.js'), 'mcp'], {
  env: { ...process.env },
  stdio: ['pipe', 'pipe', 'pipe'],
});

let buffer = '';
let nextId = 1;
const pending = new Map();

child.stdout.on('data', (d) => {
  buffer += d.toString();
  let idx;
  while ((idx = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.id !== undefined && pending.has(msg.id)) {
      const { resolve } = pending.get(msg.id);
      pending.delete(msg.id);
      resolve(msg);
    }
  }
});
child.stderr.on('data', (d) => process.stderr.write(`[mcp] ${d}`));

function call(method, params) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    setTimeout(() => {
      if (pending.has(id)) { pending.delete(id); reject(new Error(`timeout: ${method}`)); }
    }, 120000).unref();
  });
}

function expect(cond, label) {
  if (!cond) { console.error(`FAIL: ${label}`); process.exitCode = 1; process.exit(1); }
  console.log(`PASS: ${label}`);
}

function resultJson(res) {
  expect(!res.error, `no RPC error for ${res.id}`);
  expect(!res.result.isError, `tool success (${res.error ?? ''})`);
  return JSON.parse(res.result.content[0].text);
}

// 1. initialize handshake
const init = await call('initialize', {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'shotnode-smoke', version: '0.0.1' },
});
expect(init.result.protocolVersion === '2025-06-18', 'initialize handshake (protocol echo)');
expect(init.result.serverInfo.name === 'shotnode-mcp', 'serverInfo.name');
child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');

// 2. ping + tools/list
const ping = await call('ping', {});
expect(ping.result && Object.keys(ping.result).length === 0, 'ping');
const list = await call('tools/list', {});
expect(list.result.tools.length === 12, `tools/list (${list.result.tools.length} tools)`);
const names = list.result.tools.map((t) => t.name);
expect(names[0] === 'shotnode_create_project', 'tool naming (shotnode_*)');

// 3. create project
const created = resultJson(await call('tools/call', { name: 'shotnode_create_project', arguments: { name: 'mcp_demo' } }));
expect(created.project === 'mcp_demo', 'create_project');

// 4. generate a synthetic asset and add it
const media = path.join(WORK, 'clip.mp4');
fs.mkdirSync(path.dirname(media), { recursive: true });
await new Promise((resolve, reject) => {
  const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=3',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3',
    '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac',
    '-shortest', media]);
  ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error('ffmpeg failed'))));
});
const asset = resultJson(await call('tools/call', { name: 'shotnode_add_asset', arguments: { project: 'mcp_demo', sourcePath: media } }));
expect(asset.asset === 'assets/clip.mp4', 'add_asset returns project-relative src');
expect(asset.probe && asset.probe.video.width === 1280, 'add_asset probes media');

// 5. add a visual clip + text overlay via convenience tools
const clip = resultJson(await call('tools/call', {
  name: 'shotnode_add_clip',
  arguments: { project: 'mcp_demo', trackKind: 'visual', clip: { type: 'video', src: 'assets/clip.mp4', duration: 3, transitionOut: { type: 'fade', duration: 0.5 } } },
}));
expect(typeof clip.clipId === 'string' && clip.start === 0, 'add_clip auto-places visual clip');
const text = resultJson(await call('tools/call', {
  name: 'shotnode_add_text',
  arguments: { project: 'mcp_demo', text: 'Hello from MCP', start: 0.5, duration: 2, style: { fontSize: 110 } },
}));
expect(text.clipId && text.trackId.startsWith('t_overlay'), 'add_text creates overlay clip');

// 6. patch protocol: replace the text
const patched = resultJson(await call('tools/call', {
  name: 'shotnode_apply_patch',
  arguments: { project: 'mcp_demo', patch: [{ op: 'replace', path: '/tracks/1/clips/0/text', value: 'Patched by MCP' }] },
}));
expect(patched.applied === 1, 'apply_patch replace');

// 7. invalid patch is refused and leaves the project unchanged
const bad = await call('tools/call', {
  name: 'shotnode_apply_patch',
  arguments: { project: 'mcp_demo', patch: [{ op: 'replace', path: '/fps', value: 900 }] },
});
expect(bad.result.isError === true, 'invalid patch refused via isError');

// 8. check + preview + render
const check = resultJson(await call('tools/call', { name: 'shotnode_check_project', arguments: { project: 'mcp_demo' } }));
expect(check.ok === true, `check_project ok (duration ${check.stats.durationSeconds})`);
const frame = resultJson(await call('tools/call', { name: 'shotnode_preview_frame', arguments: { project: 'mcp_demo', at: 1.0 } }));
expect(fs.existsSync(frame.frame.file), 'preview_frame writes PNG');
const render = resultJson(await call('tools/call', { name: 'shotnode_render_project', arguments: { project: 'mcp_demo', quality: 'good' } }));
expect(render.summary.video.codec === 'h264' && Math.abs(render.summary.durationSeconds - 3) < 0.2, 'render_project h264 verified');
expect(fs.existsSync(render.output) && fs.statSync(render.output).size > 10000, 'render output exists and is non-trivial');

// 9. unknown tool → JSON-RPC error
const unknown = await call('tools/call', { name: 'shotnode_no_such_tool', arguments: {} });
expect(unknown.error && unknown.error.code === -32602, 'unknown tool returns -32602');

child.kill();
fs.rmSync(WORK, { recursive: true, force: true });
console.log('\nALL MCP SMOKE TESTS PASSED');
