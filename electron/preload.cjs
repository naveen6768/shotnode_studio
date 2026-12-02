// ShotNode Studio Desktop — preload bridge.
// Copyright 2026 ShotNode contributors. Apache-2.0.
//
// Two namespaces, one contract:
//   - window.desktop — the shell bridge (`<domain>:<action` channels, the
//     harvested desktop-app convention) with typed refusal errors and the
//     {ok, data|{message,fix}} envelope normalized here.
//   - window.shotnodeDesktop — legacy editor bridge (studio/index.html), kept
//     verbatim so the built-in JSON-engine editor keeps working as-is.
//     (The dead `listAssets` channel is dropped — nothing called it.)
const { contextBridge, ipcRenderer } = require('electron');

// Chromium's generic invoke errors get normalized into typed refusals,
// matching the harvested refusal taxonomy ("Refusal:", "NotAnswering:").
const GENERIC_RE = /^Error invoking remote method '[^']+': (?:(Refusal|NotAnswering): |(?:Error|[A-Z][A-Za-z]*(?:Error|Failed)): )?/;

function invoke(channel, ...args) {
  return ipcRenderer
    .invoke(channel, ...args)
    .then((res) => (res && typeof res === 'object' && 'ok' in res ? res : { ok: true, data: res }))
    .catch((err) => {
      const raw = err instanceof Error ? err.message : String(err);
      const kind = GENERIC_RE.exec(raw)?.[1];
      const e = new Error(raw.replace(GENERIC_RE, ''));
      if (kind) e.name = kind;
      return { ok: false, error: { message: e.message, kind: kind || undefined } };
    });
}

const desktop = {
  app: {
    version: () => invoke('app:version'),
    info: () => invoke('app:info'),
    theme: () => invoke('app:theme:get'),
    setTheme: (theme) => invoke('app:theme:set', theme),
    doctor: () => invoke('app:doctor'),
    quitToHome: () => invoke('app:quitToHome'),
    onThemeChanged: (cb) => {
      ipcRenderer.on('app:themeChanged', (_e, t) => cb(t));
    },
  },
  projects: {
    listAll: () => invoke('projects:listAll'),
    createComposition: (args) => invoke('projects:createComposition', args),
    remove: (args) => invoke('projects:delete', args),
    reveal: (target) => invoke('shell:reveal', { target }),
  },
  studio: {
    open: (name) => invoke('studio:open', { name }),
    close: () => invoke('studio:close'),
    status: () => invoke('studio:status'),
    onEvent: (cb) => {
      ipcRenderer.on('studio:event', (_e, ev) => cb(ev));
    },
    onClosed: (cb) => {
      ipcRenderer.on('studio:closed', () => cb());
    },
  },
};

contextBridge.exposeInMainWorld('desktop', desktop);

// Legacy bridge — exact method set the built-in editor (studio/app.js) calls.
const legacyInvoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
contextBridge.exposeInMainWorld('shotnodeDesktop', {
  version: () => legacyInvoke('app:version'),
  listProjects: () => legacyInvoke('projects:list'),
  createProject: (args) => legacyInvoke('projects:create', args),
  openProject: (name) => legacyInvoke('projects:open', { name }),
  checkProject: (name) => legacyInvoke('projects:check', { project: name }),
  applyPatch: (project, patch) => legacyInvoke('projects:applyPatch', { project, patch }),
  addClip: (project, trackKind, clip) => legacyInvoke('clips:add', { project, trackKind, clip }),
  addText: (args) => legacyInvoke('clips:addText', args),
  deleteClip: (project, ti, ci) => legacyInvoke('clips:delete', { project, ti, ci }),
  updateText: (project, ti, ci, text) => legacyInvoke('clips:updateText', { project, ti, ci, text }),
  addAssetDialog: (project) => legacyInvoke('assets:addDialog', { project }),
  previewSequence: (project) => legacyInvoke('preview:sequence', { project }),
  render: (project, quality) => legacyInvoke('render:start', { project, quality }),
  reveal: (target) => legacyInvoke('shell:reveal', { target }),
  openPath: (target) => legacyInvoke('shell:open', { target }),
  onProgress: (cb) => ipcRenderer.on('studio:progress', (_e, data) => cb(data)),
});
