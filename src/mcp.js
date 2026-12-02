// ShotNode Studio — local MCP server (Model Context Protocol, stdio transport).
// Copyright 2026 ShotNode contributors. Apache-2.0.
//
// Newline-delimited JSON-RPC 2.0 over stdio. Implements:
//   initialize / notifications/initialized / ping / tools/list / tools/call
// All media work happens locally; nothing is sent anywhere.

import readline from 'node:readline';
import { createRequire } from 'node:module';
import { FixableError, fail } from './util.js';
import {
  createProject, loadProject, saveProject, addAsset, listRegisteredProjects,
  assetsDir, framesDir,
} from './project.js';
import { applyPatch } from './patch.js';
import { validate } from './validate.js';
import { renderProject, previewFrames, probeFile } from './render.js';
import { run, isFile } from './util.js';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { version: SERVER_VERSION } = require('../package.json');

const PROTOCOL_VERSION = '2025-06-18';
// Spec: if the server supports the client's requested version it must echo it;
// otherwise it must respond with another version it supports. The tool surface
// is identical across these, so all are genuinely supported.
const SUPPORTED_PROTOCOL_VERSIONS = new Set(['2024-11-05', '2025-03-26', '2025-06-18']);

function jsonText(value) {
  return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] };
}

function errorResult(err) {
  const fix = err instanceof FixableError && err.fix ? `\n\nFix: ${err.fix}` : '';
  return {
    content: [{ type: 'text', text: `✗ ${err.message}${fix}` }],
    isError: true,
  };
}

// ---------- shared tool implementations ----------

async function loadValidated(ref) {
  const project = await loadProject(ref);
  const validated = validate(project.doc, { projectDir: project.dir });
  return { project, doc: project.doc, validated };
}

async function saveValidated(project, doc) {
  const validated = validate(doc, { projectDir: project.dir });
  if (!validated.ok) {
    fail('patch would produce an invalid project (not saved)',
      `${JSON.stringify(validated.errors, null, 2)}\nRecompute indices with shotnode inspect / get_project, fix the patch, and re-apply. The on-disk project is unchanged.`);
  }
  await saveProject(project, doc);
  return validated;
}

async function toolCreateProject(args) {
  const created = await createProject(args);
  return {
    project: created.doc.name,
    dir: created.dir,
    file: created.file,
    hint: 'add assets with shotnode_add_asset, then build the timeline with shotnode_add_clip / shotnode_apply_patch. Always run shotnode_check_project before rendering.',
  };
}

async function toolListProjects() {
  const projects = await listRegisteredProjects();
  return { projectsRoot: process.env.SHOTNODE_PROJECTS_ROOT || undefined, count: projects.length, projects };
}

async function toolGetProject(args) {
  const { project } = await loadValidated(args.project);
  return { file: project.file, dir: project.dir, doc: project.doc };
}

async function toolAddAsset(args) {
  const project = await loadProject(args.project);
  const added = await addAsset(project, args.sourcePath);
  let probed = null;
  try {
    probed = await probeFile(added.absolutePath);
  } catch {
    probed = null; // not media-probeable; still copied
  }
  return { asset: added.assetPath, absolutePath: added.absolutePath, probe: probed };
}

async function toolApplyPatch(args) {
  if (!Array.isArray(args.patch)) fail('patch must be an array of JSON Patch operations');
  const project = await loadProject(args.project);
  const doc = structuredClone(project.doc);
  applyPatch(doc, args.patch);
  const validated = await saveValidated(project, doc);
  return { applied: args.patch.length, stats: validated.stats, warnings: validated.warnings };
}

function findOrCreateTrack(doc, kind, trackId) {
  let track = doc.tracks.find((t) => (trackId && t.id === trackId) || (!trackId && t.kind === kind));
  if (!track) {
    if (kind === 'visual' && doc.tracks.some((t) => t.kind === 'visual')) {
      fail('a visual track already exists', 'reference its clips with shotnode_apply_patch, or pass trackId');
    }
    track = { id: trackId || `t_${kind}_${doc.tracks.length + 1}`, kind, clips: [] };
    doc.tracks.push(track);
  }
  return track;
}

async function toolAddClip(args) {
  const kind = args.trackKind || 'visual';
  const project = await loadProject(args.project);
  const doc = structuredClone(project.doc);
  const track = findOrCreateTrack(doc, kind, args.trackId);
  const clip = structuredClone(args.clip || {});
  if (!clip.id) {
    clip.id = `c_${kind}_${track.clips.length + 1}_${Math.random().toString(16).slice(2, 6)}`;
  }
  if (kind === 'visual' && (clip.start === undefined || clip.start === null)) {
    // auto-place at the chain position (end, or overlap by transitionOut)
    const last = track.clips[track.clips.length - 1];
    if (last) {
      const trDur = last.transitionOut ? Number(last.transitionOut.duration ?? 0.5) : 0;
      clip.start = Math.round(((Number(last.start) || 0) + (Number(last.duration) || 0) - trDur) * 1000) / 1000;
    } else {
      clip.start = 0;
    }
  }
  track.clips.push(clip);
  const validated = await saveValidated(project, doc);
  return { clipId: clip.id, trackId: track.id, start: clip.start ?? null, stats: validated.stats, warnings: validated.warnings };
}

async function toolAddText(args) {
  if (!args.text || !String(args.text).trim()) fail('text must be a non-empty string');
  const style = {
    position: 'center',
    fontSize: 120,
    fontColor: '#FFFFFF',
    fadeIn: 0.4,
    fadeOut: 0.4,
    ...(args.style || {}),
  };
  return toolAddClip({
    project: args.project,
    trackKind: 'overlay',
    trackId: args.trackId,
    clip: {
      type: 'text',
      text: String(args.text),
      start: args.start,
      duration: args.duration,
      style,
    },
  });
}

async function toolCheckProject(args) {
  const { validated } = await loadValidated(args.project);
  return validated;
}

async function toolPreviewFrame(args) {
  const { project, doc, validated } = await loadValidated(args.project);
  if (!validated.ok) {
    fail('project has check errors; fix them before previewing', JSON.stringify(validated.errors, null, 2));
  }
  const frames = await previewFrames(project, doc, validated, [args.at]);
  return { frame: frames[0], framesDir: framesDir(project) };
}

async function toolRenderProject(args) {
  const { project, doc, validated } = await loadValidated(args.project);
  if (!validated.ok) {
    fail('project has check errors; render refused', JSON.stringify(validated.errors, null, 2));
  }
  if (validated.warnings.length) {
    // warnings do not block, but agents must see them
  }
  const result = await renderProject(project, doc, validated, { quality: args.quality || 'good', out: args.out });
  return {
    output: result.outPath,
    quality: result.quality,
    summary: result.summary,
    warnings: validated.warnings,
  };
}

async function toolInspectProject(args) {
  const { project, validated } = await loadValidated(args.project);
  return {
    file: project.file,
    dir: project.dir,
    stats: validated.stats,
    normalized: validated.normalized,
    warnings: validated.warnings,
    errors: validated.errors,
  };
}

async function toolProbeMedia(args) {
  const target = String(args.file || '');
  const expanded = target.replace(/^~(?=\/|$)/, process.env.HOME || '');
  if (!isFile(expanded)) fail(`file not found: ${target}`);
  return probeFile(path.resolve(expanded));
}

// ---------- tool catalog ----------

const positionEnum = ['center', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right', 'custom'];

function tool(name, description, inputSchema) {
  return { name, description, inputSchema };
}

export function toolCatalog() {
  const projectRef = { type: 'string', description: 'Project name or path to a project.json' };
  return [
    tool('shotnode_create_project', 'Create a new ShotNode video project (project.json + assets/renders/frames dirs) and register it.', {
      type: 'object', required: ['name'],
      properties: {
        name: { type: 'string', description: 'Unique project name, e.g. launch_teaser_v1 (letters/digits/dash/underscore)' },
        width: { type: 'integer', description: 'Canvas width, default 1920' },
        height: { type: 'integer', description: 'Canvas height, default 1080 (use 1080x1920 for vertical)' },
        fps: { type: 'integer', description: 'Frames per second, default 30' },
        dir: { type: 'string', description: 'Explicit project directory (default: ~/ShotNodeProjects/<name>)' },
      },
    }),
    tool('shotnode_list_projects', 'List all registered ShotNode projects.', {
      type: 'object', properties: {},
    }),
    tool('shotnode_get_project', 'Read a project document (project.json) and its directory.', {
      type: 'object', required: ['project'], properties: { project: projectRef },
    }),
    tool('shotnode_add_asset', 'Copy a media file (video/image/audio) into the project assets/ dir and probe it (duration, streams). Returns the relative src to use in clips.', {
      type: 'object', required: ['project', 'sourcePath'],
      properties: { project: projectRef, sourcePath: { type: 'string', description: 'Path to an existing media file' } },
    }),
    tool('shotnode_apply_patch', 'Apply a JSON Patch (RFC 6901 subset: add/remove/replace/move/copy/test) to the project document, validate, and save only if valid. Paths like /tracks/0/clips/- append clips; "-" appends.', {
      type: 'object', required: ['project', 'patch'],
      properties: {
        project: projectRef,
        patch: { type: 'array', description: 'Array of patch operations', items: { type: 'object' } },
      },
    }),
    tool('shotnode_add_clip', 'Append a clip (visual: video/image, overlay: text/image, audio: audio) to the matching track, validate, save. Visual clips auto-place at the chain position when start is omitted.', {
      type: 'object', required: ['project', 'clip'],
      properties: {
        project: projectRef,
        trackKind: { type: 'string', enum: ['visual', 'overlay', 'audio'], description: 'default visual' },
        trackId: { type: 'string', description: 'explicit track id (optional)' },
        clip: { type: 'object', description: 'Clip object: { type, src|text, start, duration, ... }' },
      },
    }),
    tool('shotnode_add_text', 'Add a text overlay clip with sane defaults (centered, fades).', {
      type: 'object', required: ['project', 'text', 'start', 'duration'],
      properties: {
        project: projectRef,
        text: { type: 'string' },
        start: { type: 'number', description: 'timeline seconds' },
        duration: { type: 'number', description: 'seconds > 0' },
        style: {
          type: 'object',
          properties: {
            position: { type: 'string', enum: positionEnum },
            fontSize: { type: 'number' }, fontColor: { type: 'string' },
            fadeIn: { type: 'number' }, fadeOut: { type: 'number' },
            box: { type: 'boolean' }, boxColor: { type: 'string' },
            offsetX: { type: 'number' }, offsetY: { type: 'number' },
          },
        },
      },
    }),
    tool('shotnode_check_project', 'Run the full validation gate (schema, contiguity, transitions, assets). Read errors+warnings; render refuses on errors.', {
      type: 'object', required: ['project'], properties: { project: projectRef },
    }),
    tool('shotnode_preview_frame', 'Extract one deterministic preview frame PNG at a timeline second.', {
      type: 'object', required: ['project', 'at'],
      properties: { project: projectRef, at: { type: 'number', description: 'timeline seconds' } },
    }),
    tool('shotnode_render_project', 'Render the project to an MP4 (H.264/AAC) via the deterministic FFmpeg graph. Refused when check has errors. Verify duration/size in the returned summary.', {
      type: 'object', required: ['project'],
      properties: {
        project: projectRef,
        quality: { type: 'string', enum: ['draft', 'good', 'delivery'], description: 'default good' },
        out: { type: 'string', description: 'explicit output path (default renders/<name>-<quality>.mp4)' },
      },
    }),
    tool('shotnode_inspect_project', 'Resolved timeline view: computed durations, normalized tracks, assets, warnings.', {
      type: 'object', required: ['project'], properties: { project: projectRef },
    }),
    tool('shotnode_probe_media', 'ffprobe any media file (duration, codecs, resolution) without adding it to a project.', {
      type: 'object', required: ['file'],
      properties: { file: { type: 'string' } },
    }),
  ];
}

export const TOOL_IMPLS = {
  shotnode_create_project: toolCreateProject,
  shotnode_list_projects: toolListProjects,
  shotnode_get_project: toolGetProject,
  shotnode_add_asset: toolAddAsset,
  shotnode_apply_patch: toolApplyPatch,
  shotnode_add_clip: toolAddClip,
  shotnode_add_text: toolAddText,
  shotnode_check_project: toolCheckProject,
  shotnode_preview_frame: toolPreviewFrame,
  shotnode_render_project: toolRenderProject,
  shotnode_inspect_project: toolInspectProject,
  shotnode_probe_media: toolProbeMedia,
};

// ---------- JSON-RPC / stdio loop ----------

function respond(id, result) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
}

function respondError(id, code, message) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n');
}

export async function runMcpServer() {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  process.stderr.write(`shotnode-mcp ${SERVER_VERSION} ready (protocol ${PROTOCOL_VERSION})\n`);

  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch {
      respondError(null, -32700, 'parse error: line is not JSON');
      return;
    }
    const { id, method, params } = msg || {};
    const isRequest = 'id' in (msg || {});
    try {
      switch (method) {
        case 'initialize': {
          const requested = typeof params?.protocolVersion === 'string' ? params.protocolVersion : '';
          respond(id, {
            protocolVersion: SUPPORTED_PROTOCOL_VERSIONS.has(requested) ? requested : PROTOCOL_VERSION,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: 'shotnode-mcp', version: SERVER_VERSION },
          });
          break;
        }
        case 'notifications/initialized':
        case 'notifications/cancelled':
        case 'notifications/progress':
          break; // notifications: no response
        case 'ping':
          respond(id, {});
          break;
        case 'tools/list':
          respond(id, { tools: toolCatalog() });
          break;
        case 'tools/call': {
          const name = params?.name;
          const impl = TOOL_IMPLS[name];
          if (!impl) {
            if (isRequest) respondError(id, -32602, `unknown tool: ${name}`);
            break;
          }
          try {
            const result = await impl(params?.arguments || {});
            if (isRequest) respond(id, jsonText(result)); // notifications get no response
          } catch (err) {
            if (isRequest) respond(id, errorResult(err));
            else process.stderr.write(`tool ${name} failed: ${err.message}\n`);
          }
          break;
        }
        case undefined:
          break;
        default:
          if (isRequest) respondError(id, -32601, `method not found: ${method}`);
      }
    } catch (err) {
      if (isRequest) respondError(id, -32603, `internal error: ${err.message}`);
      process.stderr.write(`handler error: ${err.stack || err.message}\n`);
    }
  });

  rl.on('close', () => {
    // Do not force-exit here: async tool handlers must be allowed to flush
    // their responses first. Node exits naturally once the loop drains.
    process.exitCode = 0;
  });
}
