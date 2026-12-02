// ShotNode Studio Desktop — Electron main process.
// Copyright 2026 ShotNode contributors. Apache-2.0.
//
// Shell over two engines:
//   1. The embedded studio (OSS hyperframes stack) for composition projects —
//      the app owns a foreground `hyperframes preview` child per open project
//      (electron/studioHost.mjs, protocol: HYPERFRAMES_DESKTOP_PROJECT=1).
//   2. The ShotNode legacy JSON engine (src/*.js) for legacy projects — the
//      same code the CLI and MCP server run; mutations go through the MCP tool
//      implementations so desktop, CLI and MCP can never drift apart.
//
// Shell patterns (guards, theme, single-instance, <domain>:<action channels,
// {ok,data|{message,fix}} envelope) follow the harvested desktop blueprint.

// ── Bootstrap guards (before anything heavy loads) ──────────────────────────
// The embedded studio child runs this same binary in Node mode; that child gets
// ELECTRON_RUN_AS_NODE set explicitly at spawn, so seeing it here means someone
// launched the app itself as Node.
if (process.env.ELECTRON_RUN_AS_NODE === '1') {
  process.stderr.write(
    'ShotNode Studio cannot run as Node. A launcher started the app itself where it meant to start the app\'s own Node.\n',
  );
  process.exit(3);
}
// Remote debugging stays a dev-machine thing; packaged builds refuse it unless
// SHOTNODE_ALLOW_DEBUG=1 opts in (QA builds only).
const allowDebug = process.env.SHOTNODE_ALLOW_DEBUG === '1';
const wantsDebug = ['remote-debugging-port', 'remote-debugging-pipe']
  .some((flag) => process.argv.some((a) => a.startsWith(`--${flag}`)));
if (!allowDebug && process.env.NODE_ENV !== 'development' && !process.argv.includes('--dev') && wantsDebug) {
  process.stderr.write('ShotNode Studio does not open to remote debugging. Run from source, or set SHOTNODE_ALLOW_DEBUG=1 for QA builds.\n');
  process.exit(3);
}

import { app, BrowserWindow, ipcMain, dialog, shell, nativeTheme } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pkg = require('../package.json');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

import { TOOL_IMPLS } from '../src/mcp.js';
import { loadProject, addAsset, assetsDir, saveProject } from '../src/project.js';
import { validate } from '../src/validate.js';
import { applyPatch } from '../src/patch.js';
import { renderProject, previewSequence, probeFile } from '../src/render.js';
import { FixableError } from '../src/util.js';
import { startStudioPreview, stopStudioPreview, studioState, studioOutputTail } from './studioHost.mjs';
import { loadTheme, saveTheme, resolvedChrome, BACKGROUND_BY_CHROME } from './theme.mjs';
import { attachRebrand } from './rebrand.mjs';

// GUI launches (Finder/Dock) don't inherit the shell PATH; make sure the
// engines' external tools (ffmpeg, ffprobe, python3) are reachable.
for (const dir of ['/opt/homebrew/bin', '/usr/local/bin']) {
  if (!`${process.env.PATH || ''}`.split(':').includes(dir)) {
    process.env.PATH = `${process.env.PATH || ''}:${dir}`;
  }
}

// Test/isolation hook (harvest pattern): relocate userData.
if (process.env.SHOTNODE_DESKTOP_DATA) app.setPath('userData', process.env.SHOTNODE_DESKTOP_DATA);

// Headless verification capture (`--screenshot`, CI/QA): transient and read-only
// w.r.t. the user profile, so it must not collide with a live app instance —
// relocate its userData (unless explicitly isolated) and skip the instance lock.
const isHeadlessCapture = process.argv.includes('--screenshot');
if (isHeadlessCapture && !process.env.SHOTNODE_DESKTOP_DATA) {
  app.setPath('userData', path.join(app.getPath('temp'), 'shotnode-studio-capture'));
}

// One ShotNode Studio per machine; a second launch hands over and exits.
// (Headless captures are exempt — they run beside a live app by design.)
if (!isHeadlessCapture && !app.requestSingleInstanceLock()) {
  app.quit();
}

const projectsRoot = process.env.SHOTNODE_PROJECTS_ROOT
  || path.join(app.getPath('home'), 'ShotNodeProjects');

let win = null;

function wrap(fn) {
  return async (_event, args = {}) => {
    try {
      return { ok: true, data: await fn(args) };
    } catch (err) {
      return {
        ok: false,
        error: {
          message: err.message,
          fix: err instanceof FixableError ? err.fix : undefined,
        },
      };
    }
  };
}

function loadValidated(name) {
  return (async () => {
    const project = await loadProject(name);
    const validated = validate(project.doc, { projectDir: project.dir });
    return { project, doc: project.doc, validated };
  })();
}

// ── Composition (embedded-studio) projects: dirs with index.html ────────────

function compositionDirs() {
  try {
    return fs.readdirSync(projectsRoot, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      .filter((e) => fs.existsSync(path.join(projectsRoot, e.name, 'index.html')))
      .map((e) => e.name);
  } catch {
    return [];
  }
}

function compositionMeta(name) {
  const dir = path.join(projectsRoot, name);
  const index = path.join(dir, 'index.html');
  let modifiedAt = null;
  try { modifiedAt = fs.statSync(index).mtime.toISOString(); } catch { /* gone */ }
  return { name, kind: 'composition', dir, modifiedAt };
}

function createCompositionProject({ name, orientation = 'landscape' }) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(name)) {
    throw new FixableError(`"${name}" is not a valid project name`, 'use letters, digits, dashes or underscores — e.g. launch_teaser_v1');
  }
  const dir = path.join(projectsRoot, name);
  if (fs.existsSync(dir)) {
    throw new FixableError(`a project called "${name}" already exists`, 'pick a different name — every project gets a unique, descriptive one');
  }
  fs.mkdirSync(dir, { recursive: true });
  // Blank composition template ships inside the embedded CLI package.
  const template = path.join(__dirname, '..', 'node_modules', 'hyperframes', 'dist', 'templates', 'blank', 'index.html');
  let html = fs.readFileSync(template, 'utf8');
  html = html.replace(/(<h1 id="title"[^>]*>)Title(<\/h1>)/, `$1${name.replace(/[-_]+/g, ' ')}$2`);
  const [w, h] = orientation === 'vertical' ? [1080, 1920] : orientation === 'square' ? [1080, 1080] : [1920, 1080];
  html = html.replaceAll('width=1920', `width=${w}`).replaceAll('height=1080', `height=${h}`);
  fs.writeFileSync(path.join(dir, 'index.html'), html);
  return { name, kind: 'composition', dir, index: path.join(dir, 'index.html' ) };
}

async function runDoctor() {
  const { run } = await import('../src/util.js');
  const { checkTextTool } = await import('../src/text.js');
  const checks = [];
  for (const bin of ['ffmpeg', 'ffprobe']) {
    const r = await run(bin, ['-version'], {});
    checks.push({ name: bin, ok: r.code === 0, detail: r.code === 0 ? String(r.stdout).split('\n')[0] : 'not found on PATH' });
  }
  try {
    const text = await checkTextTool();
    checks.push({ name: 'text tool (python3 + Pillow)', ok: Boolean(text), detail: text ? 'ready' : 'run: bash tools/setup_text_tool.sh' });
  } catch (e) {
    checks.push({ name: 'text tool (python3 + Pillow)', ok: false, detail: e.message });
  }
  // Render browser for the embedded engine (managed Chrome or a local one).
  const { run: run2 } = await import('../src/util.js');
  const hyperframesBin = require.resolve('hyperframes/package.json');
  const binPath = path.join(path.dirname(hyperframesBin), 'bin', 'hyperframes.mjs');
  const br = await run2(process.execPath, [binPath, 'browser', 'path'], { ELECTRON_RUN_AS_NODE: '1' });
  checks.push({ name: 'render browser (managed Chrome)', ok: br.code === 0 && String(br.stdout).trim().length > 0, detail: br.code === 0 ? String(br.stdout).trim().split('\n')[0] : 'first render downloads it — or run: hyperframes browser ensure' });
  return { ok: checks.every((c) => c.ok), checks };
}

// ── Legacy engine handlers (unchanged contract; legacy editor + CLI parity) ──

const legacyHandlers = {
  'app:version': async () => pkg.version,

  'projects:list': async () => {
    const projects = [];
    for (const entry of (await TOOL_IMPLS.shotnode_list_projects({})).projects) {
      try {
        const { doc } = await loadValidated(entry.name);
        projects.push({ ...entry, kind: 'legacy', modifiedAt: doc?.modifiedAt, resolution: doc ? `${doc.resolution.width}x${doc.resolution.height}` : null, fps: doc?.fps, topic: doc?.topic ?? null });
      } catch {
        projects.push({ ...entry, kind: 'legacy' });
      }
    }
    return projects;
  },

  'projects:create': async ({ name, orientation = 'landscape', fps }) => {
    const dims = { landscape: [1920, 1080], vertical: [1080, 1920], square: [1080, 1080] }[orientation] || [1920, 1080];
    return TOOL_IMPLS.shotnode_create_project({ name, width: dims[0], height: dims[1], fps });
  },

  'projects:open': async ({ name }) => {
    const { project, doc, validated } = await loadValidated(name);
    const assets = fs.existsSync(assetsDir(project))
      ? fs.readdirSync(assetsDir(project)).filter((f) => !f.startsWith('.')).map((f) => ({
          name: f,
          path: path.join(assetsDir(project), f),
        }))
      : [];
    for (const a of assets) {
      try { a.probe = await probeFile(a.path); } catch { a.probe = null; }
    }
    return { doc, dir: project.dir, file: project.file, assets, check: validated };
  },

  'projects:check': async ({ project }) => TOOL_IMPLS.shotnode_check_project({ project }),

  'projects:applyPatch': async ({ project, patch }) => TOOL_IMPLS.shotnode_apply_patch({ project, patch }),

  'clips:add': async ({ project, trackKind, clip }) =>
    TOOL_IMPLS.shotnode_add_clip({ project, trackKind, clip }),

  'clips:addText': async (args) => TOOL_IMPLS.shotnode_add_text(args),

  'clips:delete': async ({ project, ti, ci }) => {
    const { project: proj, doc } = await loadValidated(project);
    const cloned = structuredClone(doc);
    applyPatch(cloned, [{ op: 'remove', path: `/tracks/${ti}/clips/${ci}` }]);
    const validated = validate(cloned, { projectDir: proj.dir });
    if (!validated.ok) {
      throw new FixableError('removing this clip would make the timeline invalid (not saved)',
        `${validated.errors.map((e) => `${e.path}: ${e.message}`).join('; ')} — visual tracks must stay contiguous`);
    }
    await saveProject(proj, cloned);
    return { stats: validated.stats };
  },

  'clips:updateText': async ({ project, ti, ci, text }) => {
    const { project: proj, doc } = await loadValidated(project);
    const cloned = structuredClone(doc);
    applyPatch(cloned, [{ op: 'replace', path: `/tracks/${ti}/clips/${ci}/text`, value: String(text) }]);
    const validated = validate(cloned, { projectDir: proj.dir });
    if (!validated.ok) {
      throw new FixableError('text edit would make the project invalid (not saved)',
        validated.errors.map((e) => e.message).join('; '));
    }
    await saveProject(proj, cloned);
    return { stats: validated.stats };
  },

  'assets:addDialog': async ({ project }) => {
    const res = await dialog.showOpenDialog(win, {
      title: 'Import media into ShotNode',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Media', extensions: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'png', 'jpg', 'jpeg', 'gif', 'wav', 'mp3', 'm4a', 'aac', 'flac'] },
      ],
    });
    if (res.canceled) return { added: [] };
    const added = [];
    for (const filePath of res.filePaths) {
      const asset = await addAsset(await loadProject(project), filePath);
      let probe = null;
      try { probe = await probeFile(asset.absolutePath); } catch { probe = null; }
      added.push({ asset: asset.assetPath, absolutePath: asset.absolutePath, probe });
    }
    return { added };
  },

  'preview:sequence': async ({ project }) => {
    const { project: proj, doc, validated } = await loadValidated(project);
    if (!validated.ok) {
      throw new FixableError('project has check errors — fix them to refresh the preview',
        validated.errors.map((e) => `${e.path}: ${e.message}`).join('; '));
    }
    const frames = await previewSequence(proj, doc, validated, {});
    return { frames, durationSeconds: validated.stats.durationSeconds };
  },

  'render:start': async ({ project, quality = 'good' }) => {
    const { project: proj, doc, validated } = await loadValidated(project);
    if (!validated.ok) {
      throw new FixableError('project has check errors; render refused',
        validated.errors.map((e) => `${e.path}: ${e.message}`).join('; '));
    }
    const result = await renderProject(proj, doc, validated, {
      quality,
      onProgress: (frac) => {
        if (win && !win.isDestroyed()) {
          win.webContents.send('studio:progress', { kind: 'render', frac, quality });
        }
      },
    });
    return { output: result.outPath, summary: result.summary, quality: result.quality, warnings: validated.warnings };
  },

  'shell:reveal': async ({ target }) => {
    shell.showItemInFolder(target);
    return true;
  },

  'shell:open': async ({ target }) => {
    await shell.openPath(target);
    return true;
  },
};

// ── Shell handlers (home/settings/embed) ─────────────────────────────────────

const shellHandlers = {
  'app:info': async () => ({
    version: pkg.version,
    projectsRoot,
    studio: studioState(),
    packaged: app.isPackaged,
  }),

  'app:theme:get': async () => loadTheme(app.getPath('userData')),

  'app:theme:set': async (theme) => {
    const saved = saveTheme(app.getPath('userData'), theme);
    if (win && !win.isDestroyed()) {
      win.setBackgroundColor(BACKGROUND_BY_CHROME[resolvedChrome(saved, nativeTheme)]);
      win.webContents.send('app:themeChanged', saved);
    }
    return saved;
  },

  'projects:listAll': async () => {
    const compositions = compositionDirs().map(compositionMeta);
    const legacy = (await legacyHandlers['projects:list']());
    return { compositions, legacy };
  },

  'projects:createComposition': async ({ name, orientation }) => createCompositionProject({ name, orientation }),

  'projects:delete': async ({ name, kind }) => {
    const dir = path.join(projectsRoot, name);
    if (!fs.existsSync(dir)) throw new FixableError(`project "${name}" does not exist`, 'refresh the home screen');
    if (studioState()?.projectDir === dir) await stopStudioPreview();
    await fs.promises.rm(dir, { recursive: true, force: true });
    if (kind === 'legacy') {
      const { unregisterProject } = await import('../src/paths.js');
      await unregisterProject(name);
    }
    return { deleted: name };
  },

  'studio:open': async ({ name }) => {
    const dir = path.join(projectsRoot, name);
    if (!fs.existsSync(path.join(dir, 'index.html'))) {
      throw new FixableError(`"${name}" is not a composition project`, 'composition projects have an index.html — legacy JSON projects open in the built-in editor');
    }
    const started = await startStudioPreview({
      projectDir: dir,
      win,
      onExit: () => { if (win && !win.isDestroyed()) win.webContents.send('studio:closed', {}); },
    });
    if (win && !win.isDestroyed()) win.loadURL(started.studioUrl);
    return started;
  },

  'studio:close': async () => {
    const stopped = await stopStudioPreview();
    if (win && !win.isDestroyed()) win.loadFile(path.join(__dirname, '..', 'studio', 'shell', 'index.html'));
    return stopped;
  },

  'studio:status': async () => studioState(),

  'app:doctor': async () => runDoctor(),

  'app:quitToHome': async () => {
    await stopStudioPreview();
    if (win && !win.isDestroyed()) win.loadFile(path.join(__dirname, '..', 'studio', 'shell', 'index.html'));
    return true;
  },
};

const handlers = { ...legacyHandlers, ...shellHandlers };

// ── Window lifecycle ─────────────────────────────────────────────────────────

function buildMenu() {
  const { Menu } = require('electron');
  const menu = Menu.buildFromTemplate([
    {
      label: 'ShotNode Studio',
      submenu: [
        { label: 'About ShotNode Studio', role: 'about' },
        { type: 'separator' },
        { label: 'Quit', role: 'quit' },
      ],
    },
    { label: 'Edit', role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        {
          label: 'Back to Home',
          accelerator: 'Command+Shift+H',
          click: () => {
            (async () => {
              await stopStudioPreview({ timeoutMs: 3000 });
              if (win && !win.isDestroyed()) {
                win.loadFile(path.join(__dirname, '..', 'studio', 'shell', 'index.html'));
              }
            })();
          },
        },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'toggleDevTools' },
      ],
    },
    { label: 'Window', role: 'windowMenu' },
  ]);
  Menu.setApplicationMenu(menu);
  if (process.platform === 'darwin' && app.dock) {
    try { app.dock.setIcon(path.join(__dirname, '..', 'branding', 'shotnode-logo-icon.png')); } catch { /* cosmetic */ }
  }
}

function argvValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : null;
}

function createWindow() {
  const theme = loadTheme(app.getPath('userData'));
  win = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1120,
    minHeight: 700,
    backgroundColor: BACKGROUND_BY_CHROME[resolvedChrome(theme, nativeTheme)],
    title: 'ShotNode Studio',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 14, y: 18 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  attachRebrand(win);

  // Hand-over: `open -b pro.shotnode.studio <dir>` and second-instance opens.
  const handoverDir = process.argv.find((a) => fs.existsSync(a) && fs.existsSync(path.join(a, 'index.html')));
  // Verification-hook surface params: --shot-view settings --shot-chrome paper
  const shotQuery = {};
  for (const [flag, key] of [['--shot-view', 'view'], ['--shot-chrome', 'chrome'], ['--shot-accent', 'accent']]) {
    const v = argvValue(flag);
    if (v) shotQuery[key] = v;
  }
  const hasQuery = handoverDir || Object.keys(shotQuery).length > 0;
  const legacyShot = process.argv.includes('--shot-legacy');
  const page = legacyShot ? path.join(__dirname, '..', 'studio', 'index.html') : path.join(__dirname, '..', 'studio', 'shell', 'index.html');
  win.loadFile(page, hasQuery && !legacyShot ? { query: { ...(handoverDir ? { open: path.basename(handoverDir) } : {}), ...shotQuery } } : undefined);

  const shotIdx = process.argv.indexOf('--screenshot');
  if (shotIdx >= 0) {
    const outPath = process.argv[shotIdx + 1] || 'studio-screenshot.png';
    const delay = Number(argvValue('--shot-delay') || 4500);
    const openProject = argvValue('--project');
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          if (openProject) {
            const openRes = await win.webContents.executeJavaScript(
              `window.desktop && window.desktop.studio.open(${JSON.stringify(openProject)}).then(r => JSON.stringify(r).slice(0, 300)).catch(e => 'ERR:' + (e && e.message))`,
              true,
            );
            console.log(`[screenshot] studio.open(${openProject}) ->`, openRes);
            await new Promise((r) => setTimeout(r, 2500));
          }
          const image = await win.webContents.capturePage();
          fs.writeFileSync(outPath, image.toPNG());
          console.log(`screenshot written: ${path.resolve(outPath)}`);
        } catch (e) {
          console.error('screenshot failed:', e.message);
        }
        app.exit(0);
      }, delay);
    });
  }

  win.on('closed', () => { win = null; });
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(() => {
  for (const [channel, fn] of Object.entries(handlers)) {
    ipcMain.handle(channel, wrap(fn));
  }
  buildMenu();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', async () => {
  await stopStudioPreview({ timeoutMs: 3000 });
});
