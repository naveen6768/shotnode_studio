// ShotNode Studio — project model (create/load/save/registry/assets).
// Copyright 2026 ShotNode contributors. Apache-2.0.
//
// A ShotNode project is a declarative, deterministic timeline document
// (format "shotnode-project", formatVersion 1). See docs/PROJECT_FORMAT.md.

import path from 'node:path';
import { ensureDir, exists, fail, nowIso, readJson, writeJson, isFile } from './util.js';
import { projectsRoot, registerProject, lookupProject, loadRegistry } from './paths.js';

export const FORMAT = 'shotnode-project';
export const FORMAT_VERSION = 1;

export function newProjectDoc({ name, width = 1920, height = 1080, fps = 30 }) {
  return {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    name,
    createdAt: nowIso(),
    modifiedAt: nowIso(),
    resolution: { width, height },
    fps,
    background: '#000000',
    tracks: [],
  };
}

export function projectFileFor(dir) {
  return path.join(dir, 'project.json');
}

export async function createProject({ name, width, height, fps, dir } = {}) {
  if (!name || typeof name !== 'string') {
    fail('project name is required', 'call: shotnode init <name>');
  }
  const invalid = /[\\/:*?"<>|\s]/.exec(name);
  if (invalid) {
    fail(`invalid project name "${name}" (bad character ${JSON.stringify(invalid[0])})`,
      'use letters, digits, dashes and underscores only, e.g. launch_teaser_v1');
  }
  const targetDir = dir
    ? path.resolve(dir.replace(/^~(?=\/|$)/, process.env.HOME || ''))
    : path.join(projectsRoot(), name);
  if (exists(targetDir) && exists(projectFileFor(targetDir))) {
    fail(`project already exists at ${targetDir}`, 'pick another --name, or open it: shotnode inspect ' + name);
  }
  await ensureDir(targetDir);
  for (const sub of ['assets', 'renders', 'frames']) {
    await ensureDir(path.join(targetDir, sub));
  }
  const doc = newProjectDoc({
    name,
    width: Number(width) > 0 ? Number(width) : 1920,
    height: Number(height) > 0 ? Number(height) : 1080,
    fps: Number(fps) > 0 ? Number(fps) : 30,
  });
  await writeJson(projectFileFor(targetDir), doc);
  await registerProject(name, targetDir);
  return { dir: targetDir, file: projectFileFor(targetDir), doc };
}

/**
 * Load a project from a name, a project.json path, or a project directory.
 * Returns { file, dir, doc }.
 */
export async function loadProject(ref) {
  const file = await lookupProject(String(ref || ''));
  if (!file) {
    fail(`project not found: ${ref}`,
      'list known projects: shotnode projects --json; or pass a path to a project.json');
  }
  const doc = await readJson(file);
  if (doc.format !== FORMAT) {
    fail(`${file} is not a ${FORMAT} document`,
      `expected "format": "${FORMAT}" with "formatVersion": ${FORMAT_VERSION}`);
  }
  if (Number(doc.formatVersion) !== FORMAT_VERSION) {
    fail(`unsupported formatVersion ${doc.formatVersion} in ${file}`,
      `this build understands formatVersion ${FORMAT_VERSION} only`);
  }
  return { file, dir: path.dirname(file), doc };
}

export async function saveProject(project, doc) {
  doc.modifiedAt = nowIso();
  await writeJson(project.file, doc);
}

export function assetsDir(project) {
  return path.join(project.dir, 'assets');
}

export function rendersDir(project) {
  return path.join(project.dir, 'renders');
}

export function framesDir(project) {
  return path.join(project.dir, 'frames');
}

/** Resolve "assets/foo.mp4" (or any relative path) against the project dir. */
export function resolveAssetPath(project, src) {
  if (!src) return null;
  if (path.isAbsolute(src)) return src;
  if (!project?.dir) return path.resolve(src);
  return path.join(project.dir, src);
}

export async function addAsset(project, sourcePath) {
  const expanded = String(sourcePath || '').replace(/^~(?=\/|$)/, process.env.HOME || '');
  const abs = path.resolve(expanded);
  if (!isFile(abs)) {
    fail(`asset not found: ${sourcePath}`, 'pass a path to an existing media file (video, image or audio)');
  }
  const dest = path.join(assetsDir(project), path.basename(abs));
  const { copyFile, mkdir } = await import('node:fs/promises');
  await mkdir(assetsDir(project), { recursive: true });
  await copyFile(abs, dest);
  return { assetPath: path.relative(project.dir, dest), absolutePath: dest };
}

export async function listRegisteredProjects() {
  const reg = await loadRegistry();
  const out = [];
  for (const [name, entry] of Object.entries(reg.projects || {})) {
    out.push({ name, path: entry.path, registeredAt: entry.registeredAt });
  }
  return out;
}
