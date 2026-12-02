// ShotNode Studio — filesystem layout, project registry.
// Copyright 2026 ShotNode contributors. Apache-2.0.

import os from 'node:os';
import path from 'node:path';
import { ensureDir, exists, readJson, writeJson } from './util.js';

export const REGISTRY_VERSION = 1;

export function projectsRoot() {
  return process.env.SHOTNODE_PROJECTS_ROOT || path.join(os.homedir(), 'ShotNodeProjects');
}

export function registryPath() {
  return path.join(projectsRoot(), 'registry.json');
}

export async function loadRegistry() {
  const file = registryPath();
  if (!exists(file)) return { version: REGISTRY_VERSION, projects: {} };
  try {
    const reg = await readJson(file);
    if (!reg || typeof reg !== 'object' || !reg.projects) {
      return { version: REGISTRY_VERSION, projects: {} };
    }
    return reg;
  } catch {
    return { version: REGISTRY_VERSION, projects: {} };
  }
}

export async function saveRegistry(reg) {
  await ensureDir(projectsRoot());
  await writeJson(registryPath(), reg);
}

export async function registerProject(name, projectDir) {
  const reg = await loadRegistry();
  reg.projects[name] = {
    path: path.resolve(projectDir),
    registeredAt: new Date().toISOString(),
  };
  await saveRegistry(reg);
}

export async function unregisterProject(name) {
  const reg = await loadRegistry();
  if (reg.projects[name]) {
    delete reg.projects[name];
    await saveRegistry(reg);
  }
}

export async function lookupProject(ref) {
  // 1) explicit filesystem path (file or directory)
  if (ref.includes('/') || ref.includes('\\') || ref.startsWith('~')) {
    const expanded = ref.replace(/^~(?=\/|$)/, os.homedir());
    const abs = path.resolve(expanded);
    if (exists(abs) && abs.endsWith('.json')) return abs;
    if (exists(abs)) {
      const pj = path.join(abs, 'project.json');
      if (exists(pj)) return pj;
    }
    return null;
  }
  // 2) registered name
  const reg = await loadRegistry();
  const entry = reg.projects[ref];
  if (entry) {
    const pj = path.join(entry.path, 'project.json');
    if (exists(pj)) return pj;
  }
  // 3) name inside projects root
  const pj = path.join(projectsRoot(), ref, 'project.json');
  if (exists(pj)) return pj;
  return null;
}
