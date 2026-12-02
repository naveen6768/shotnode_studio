// ShotNode Studio — CLI.
// Copyright 2026 ShotNode contributors. Apache-2.0.
//
// Failure contract: failures print "✗ message" then "Fix: hint" and exit
// non-zero (2 = validation errors, 1 = runtime error). Most commands accept
// --json for machine-readable output.

import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import {
  FixableError, fail, run, isFile, readJson,
} from './util.js';
import { createProject, loadProject, addAsset, listRegisteredProjects } from './project.js';
import { projectsRoot } from './paths.js';
import { applyPatch } from './patch.js';
import { validate } from './validate.js';
import { renderProject, previewFrames, probeFile } from './render.js';
import { defaultFont } from './fonts.js';
import { runMcpServer } from './mcp.js';

const require = createRequire(import.meta.url);
const { version: VERSION } = require('../package.json');

const HELP = `ShotNode Studio ${VERSION} — agent-first video framework

USAGE: shotnode <command> [args]

COMMANDS
  init <name> [--width N] [--height N] [--fps N] [--dir PATH]
                          Create + register a project (never guess a title later; name it now).
  projects                List registered projects.
  inspect <project>       Resolved timeline: durations, tracks, assets (great before patches).
  check <project>         Validation gate: schema, contiguity, transitions, assets. Exit 2 on errors.
  preview <project> --at 1.0,3.5
                          Extract deterministic preview frame PNGs into frames/.
  render <project> [--quality draft|good|delivery] [--out FILE]
                          Render MP4 (H.264/AAC) via the deterministic FFmpeg graph.
  add-asset <project> <file>
                          Copy a media file into assets/ and probe it.
  apply <project> <patch.json>
                          Apply a JSON Patch array file, validate, save atomically.
  doctor                  Verify ffmpeg/ffprobe/fonts/projects root.
  mcp                     Run the local MCP server on stdio (for ZCode / Claude / Cursor).
  version                 Print version.
  help                    This text.

AGENT LOOP
  init → add assets → add clips / apply patches → check --json →
  preview frames → (human approves) → render → verify the returned summary.

Use --json on any command for machine-readable output.`;

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    } else {
      args._.push(a);
    }
  }
  return args;
}

function printFixable(err) {
  process.stderr.write(`✗ ${err.message}\n`);
  if (err.fix) process.stderr.write(`Fix: ${err.fix}\n`);
}

async function needValidated(ref) {
  const project = await loadProject(ref);
  const validated = validate(project.doc, { projectDir: project.dir });
  return { project, doc: project.doc, validated };
}

async function cmdInit(args) {
  const name = args._[0];
  const created = await createProject({
    name,
    width: args.width,
    height: args.height,
    fps: args.fps,
    dir: args.dir,
  });
  const out = {
    project: created.doc.name, dir: created.dir, file: created.file,
    next: 'add-asset media, then add clips or apply patches; always check before render',
  };
  if (args.json) console.log(JSON.stringify(out, null, 2));
  else console.log(`✓ project "${created.doc.name}" at ${created.dir}\n  next: shotnode add-asset ${created.doc.name} <media>`);
}

async function cmdProjects(args) {
  const projects = await listRegisteredProjects();
  if (args.json) console.log(JSON.stringify({ projectsRoot: projectsRoot(), count: projects.length, projects }, null, 2));
  else if (projects.length === 0) console.log(`no registered projects (root: ${projectsRoot()})`);
  else for (const p of projects) console.log(`${p.name}\t${p.path}`);
}

async function cmdInspect(args) {
  const { project, validated } = await needValidated(args._[0]);
  const out = {
    file: project.file, dir: project.dir,
    stats: validated.stats, normalized: validated.normalized,
    warnings: validated.warnings, errors: validated.errors,
  };
  if (args.json) console.log(JSON.stringify(out, null, 2));
  else {
    console.log(JSON.stringify(out.stats, null, 2));
    if (validated.errors.length) console.log(`errors: ${validated.errors.length}`);
    if (validated.warnings.length) console.log(`warnings: ${validated.warnings.length}`);
  }
  process.exitCode = validated.ok ? 0 : 2;
}

async function cmdCheck(args) {
  const { validated } = await needValidated(args._[0]);
  if (args.json) console.log(JSON.stringify(validated, null, 2));
  else {
    console.log(JSON.stringify(validated.stats, null, 2));
    for (const e of validated.errors) console.log(`✗ ${e.path}: ${e.message}\n  Fix: ${e.fix || ''}`);
    for (const w of validated.warnings) console.log(`⚠ ${w.path}: ${w.message}`);
    console.log(validated.ok ? '✓ check passed' : `✗ check failed: ${validated.errors.length} error(s)`);
  }
  process.exitCode = validated.ok ? 0 : 2;
}

async function cmdPreview(args) {
  const { project, doc, validated } = await needValidated(args._[0]);
  if (!validated.ok) fail('project has check errors; fix them first', 'run: shotnode check --json');
  const times = String(args.at || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n));
  if (times.length === 0) fail('no --at times given', 'example: shotnode preview demo --at 0.5,2.0,4.0');
  const frames = await previewFrames(project, doc, validated, times);
  const out = { frames };
  if (args.json) console.log(JSON.stringify(out, null, 2));
  else for (const f of frames) console.log(`✓ ${f.file}`);
}

async function cmdRender(args) {
  const { project, doc, validated } = await needValidated(args._[0]);
  if (!validated.ok) {
    fail('project has check errors; render refused',
      `run "shotnode check --json" and fix: ${JSON.stringify(validated.errors, null, 2)}`);
  }
  const quality = args.quality || 'good';
  const result = await renderProject(project, doc, validated, { quality, out: args.out });
  const out = { output: result.outPath, quality, summary: result.summary, warnings: validated.warnings };
  if (args.json) console.log(JSON.stringify(out, null, 2));
  else {
    console.log(`✓ ${result.outPath}`);
    console.log(JSON.stringify(result.summary, null, 2));
    for (const w of validated.warnings) console.log(`⚠ ${w.path}: ${w.message}`);
  }
}

async function cmdAddAsset(args) {
  const project = await loadProject(args._[0]);
  const file = args._[1];
  if (!file) fail('usage: shotnode add-asset <project> <file>');
  const added = await addAsset(project, file);
  let probe = null;
  try { probe = await probeFile(added.absolutePath); } catch { probe = null; }
  const out = { asset: added.assetPath, absolutePath: added.absolutePath, probe };
  if (args.json) console.log(JSON.stringify(out, null, 2));
  else {
    console.log(`✓ assets/${path.basename(added.assetPath)}`);
    if (probe) console.log(`  duration: ${probe.durationSeconds}s  video: ${probe.video ? `${probe.video.width}x${probe.video.height} ${probe.video.codec}` : 'none'}  audio: ${probe.audio ? probe.audio.codec : 'none'}`);
  }
}

async function cmdApply(args) {
  const project = await loadProject(args._[0]);
  const patchFile = args._[1];
  if (!patchFile || !isFile(patchFile)) fail('usage: shotnode apply <project> <patch.json>', 'the file must contain a JSON array of patch operations');
  const patch = await readJson(patchFile);
  const doc = structuredClone(project.doc);
  applyPatch(doc, patch);
  const validated = validate(doc, { projectDir: project.dir });
  if (!validated.ok) {
    fail('patch would produce an invalid project (not saved)', JSON.stringify(validated.errors, null, 2));
  }
  await import('./project.js').then((m) => m.saveProject(project, doc));
  const out = { applied: patch.length, stats: validated.stats, warnings: validated.warnings };
  if (args.json) console.log(JSON.stringify(out, null, 2));
  else console.log(`✓ applied ${patch.length} operation(s)`);
}

async function cmdDoctor(args) {
  const checks = [];
  const ffmpeg = await run('ffmpeg', ['-version']);
  const ffprobe = await run('ffprobe', ['-version']);
  checks.push({ name: 'ffmpeg', ok: ffmpeg.code === 0, detail: ffmpeg.code === 0 ? ffmpeg.stdout.split('\n')[0] : 'not found on PATH' });
  checks.push({ name: 'ffprobe', ok: ffprobe.code === 0, detail: ffprobe.code === 0 ? ffprobe.stdout.split('\n')[0] : 'not found on PATH' });
  const font = defaultFont();
  checks.push({ name: 'font', ok: Boolean(font), detail: font || 'no suitable .ttf font found' });
  const { checkTextTool } = await import('./text.js');
  const textTool = await checkTextTool();
  checks.push({ name: 'textTool', ok: textTool.ok, detail: textTool.detail, fix: textTool.fix });
  const root = projectsRoot();
  let rootOk = true;
  try {
    const { mkdirSync, writeFileSync, unlinkSync } = await import('node:fs');
    mkdirSync(root, { recursive: true });
    const probe = path.join(root, '.doctor-write-test');
    writeFileSync(probe, 'ok');
    unlinkSync(probe);
  } catch { rootOk = false; }
  checks.push({ name: 'projectsRoot', ok: rootOk, detail: root });
  const ok = checks.every((c) => c.ok);
  const out = { ok, checks };
  if (args.json) console.log(JSON.stringify(out, null, 2));
  else {
    for (const c of checks) console.log(`${c.ok ? '✓' : '✗'} ${c.name}: ${c.detail}`);
    console.log(ok ? '✓ doctor passed' : '✗ doctor found problems');
  }
  process.exitCode = ok ? 0 : 1;
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  const cmd = args._[0] || 'help';
  args._ = args._.slice(1); // drop the command itself; handlers index positions from 0
  try {
    switch (cmd) {
      case 'init': return await cmdInit(args);
      case 'projects': return await cmdProjects(args);
      case 'inspect': return await cmdInspect(args);
      case 'check': return await cmdCheck(args);
      case 'preview': return await cmdPreview(args);
      case 'render': return await cmdRender(args);
      case 'add-asset': return await cmdAddAsset(args);
      case 'apply': return await cmdApply(args);
      case 'doctor': return await cmdDoctor(args);
      case 'mcp': return await runMcpServer();
      case 'version': case '--version': case '-v':
        console.log(VERSION);
        return;
      case 'help': case '--help': case '-h':
      default:
        console.log(HELP);
        if (cmd !== 'help' && !cmd.startsWith('-')) {
          process.exitCode = 1;
        }
        return;
    }
  } catch (err) {
    if (err instanceof FixableError) {
      printFixable(err);
      process.exitCode = 2;
    } else {
      process.stderr.write(`✗ ${err.stack || err.message}\n`);
      process.exitCode = 1;
    }
  }
}
