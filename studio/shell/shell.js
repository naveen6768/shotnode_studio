// ShotNode Studio shell — Home + Settings over the two engines.
// Composition projects open in the embedded studio (window.desktop.studio),
// legacy JSON projects open in the built-in editor (../index.html).
const D = window.desktop;

const $ = (sel) => document.querySelector(sel);
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

const state = { theme: null, info: null };

function toast(msg, fix) {
  const t = $('#toast');
  t.textContent = msg;
  if (fix) {
    const f = el('span', 'fix', `Fix: ${fix}`);
    t.appendChild(f);
  }
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), fix ? 9000 : 3200);
}

function unwrap(res) {
  if (res.ok) return res.data;
  const e = new Error(res.error.message);
  if (res.error.fix) e.fix = res.error.fix;
  throw e;
}

function relTime(iso) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (!Number.isFinite(s)) return '';
  if (s < 90) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

// ── theme ────────────────────────────────────────────────────────────────────

async function refreshThemeUI() {
  state.theme = unwrap(await D.app.theme());
  document.documentElement.dataset.chrome = state.theme.chrome === 'system'
    ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'paper')
    : state.theme.chrome;
  document.documentElement.dataset.accent = state.theme.accent || 'default';
  localStorage.setItem('shotnode-appearance', JSON.stringify(state.theme));
  for (const b of document.querySelectorAll('#segChrome button')) {
    b.classList.toggle('active', b.dataset.chrome === state.theme.chrome);
  }
  for (const s of document.querySelectorAll('#swAccents .swatch')) {
    s.classList.toggle('active', s.dataset.accent === state.theme.accent);
  }
}

async function setTheme(partial) {
  const saved = unwrap(await D.app.setTheme({ ...state.theme, ...partial }));
  state.theme = saved;
  await refreshThemeUI();
}

// ── home ─────────────────────────────────────────────────────────────────────

async function renderProjects() {
  const { compositions, legacy } = unwrap(await D.projects.listAll());
  const grid = $('#projectGrid');
  grid.textContent = '';
  const all = [...compositions, ...legacy];
  all.sort((a, b) => (b.modifiedAt ?? '').localeCompare(a.modifiedAt ?? ''));
  $('#emptyState').classList.toggle('hidden', all.length > 0);

  for (const p of all) {
    const card = el('button', 'project-card');
    card.appendChild(el('span', 'p-kind', p.kind === 'composition' ? 'Studio composition' : 'JSON engine'));
    card.appendChild(el('div', 'p-name', p.name));
    const meta = el('div', 'p-meta');
    const primary = [p.resolution, p.fps ? `${p.fps} fps` : null].filter(Boolean).join(' · ');
    meta.appendChild(el('span', null, primary || (p.kind === 'composition' ? 'composition' : 'JSON engine project')));
    meta.appendChild(el('span', null, relTime(p.modifiedAt)));
    card.appendChild(meta);
    if (p.topic) card.appendChild(el('div', 'p-topic', `“${p.topic}”`));

    const actions = el('div', 'p-actions');
    const revealBtn = el('button', 'icon-btn', '⌁'); // reveal in Finder
    revealBtn.title = 'Reveal in Finder';
    revealBtn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      unwrap(await D.projects.reveal(p.dir));
    });
    const delBtn = el('button', 'icon-btn danger', '✕');
    delBtn.title = 'Delete project';
    delBtn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      const ok = confirmDialog(`Delete “${p.name}”?`, 'The project folder and its renders are removed from disk. This cannot be undone.');
      if (!ok) return;
      try {
        unwrap(await D.projects.remove({ name: p.name, kind: p.kind }));
        await renderProjects();
        toast(`Deleted ${p.name}`);
      } catch (e) { toast(e.message, e.fix); }
    });
    actions.append(revealBtn, delBtn);
    card.appendChild(actions);

    card.addEventListener('click', () => openProject(p));
    grid.appendChild(card);
  }
}

async function openProject(p) {
  try {
    if (p.kind === 'composition') {
      await showStudioOpening(p.name);
      unwrap(await D.studio.open(p.name)); // main navigates the window to the studio URL
    } else {
      // Legacy JSON engine: the built-in editor (keeps its own auto-open logic).
      window.location.href = '../index.html';
    }
  } catch (e) {
    toast(e.message, e.fix);
  }
}

async function showStudioOpening(name) {
  toast(`Opening ${name} in the studio…`);
}

// ── new project dialog ───────────────────────────────────────────────────────

function wireNewDialog() {
  const dlg = $('#dlgNew');
  for (const card of document.querySelectorAll('.start-card')) {
    card.addEventListener('click', () => {
      const kind = card.dataset.kind;
      const sel = $('#newKind');
      sel.value = kind === 'legacy' ? 'legacy' : `composition|${card.dataset.orientation}`;
      $('#fpsField').classList.toggle('hidden', kind !== 'legacy');
      $('#newError').classList.add('hidden');
      $('#newName').value = '';
      dlg.showModal();
      $('#newName').focus();
    });
  }
  $('#newKind').addEventListener('change', () => {
    $('#fpsField').classList.toggle('hidden', $('#newKind').value !== 'legacy');
  });
  $('#btnCreate').addEventListener('click', async (ev) => {
    ev.preventDefault();
    const form = $('#formNew');
    if (!form.reportValidity()) return;
    const name = $('#newName').value.trim();
    const [kind, orientation] = $('#newKind').value.split('|');
    try {
      if (kind === 'composition') {
        unwrap(await D.projects.createComposition({ name, orientation }));
      } else {
        const res = await window.shotnodeDesktop.createProject({
          name,
          orientation: { landscape: 'landscape', vertical: 'vertical', square: 'square' }[orientation ?? 'landscape'],
          fps: Number($('#newFps').value),
        });
        if (!res.ok) {
          const e = new Error(res.error.message);
          if (res.error.fix) e.fix = res.error.fix;
          throw e;
        }
      }
      dlg.close();
      await renderProjects();
      toast(`Created ${name}`);
    } catch (e) {
      const box = $('#newError');
      box.textContent = e.fix ? `${e.message} — Fix: ${e.fix}` : e.message;
      box.classList.remove('hidden');
    }
  });
}

function confirmDialog(title, body) {
  return new Promise((resolve) => {
    const dlg = $('#dlgConfirm');
    $('#confirmTitle').textContent = title;
    $('#confirmBody').textContent = body;
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
    dlg.showModal();
  });
}

// ── settings ─────────────────────────────────────────────────────────────────

async function runDoctor() {
  const list = $('#doctorList');
  list.textContent = '';
  list.appendChild(el('span', 'muted', 'Checking…'));
  try {
    const { ok, checks } = unwrap(await D.app.doctor());
    list.textContent = '';
    for (const c of checks) {
      const row = el('div', 'doctor-row');
      row.appendChild(el('span', `doctor-dot ${c.ok ? 'ok' : 'fail'}`));
      row.appendChild(el('span', null, `${c.ok ? '✓' : '✗'} ${c.name}`));
      row.appendChild(el('span', 'doctor-detail', c.detail ?? ''));
      list.appendChild(row);
    }
    if (!ok) toast('Some engine pieces are missing — see the list.', 'each row says how to fix it');
  } catch (e) {
    list.textContent = '';
    list.appendChild(el('span', 'muted', `Doctor failed: ${e.message}`));
  }
}

function wireSettings() {
  $('#btnSettings').addEventListener('click', () => {
    $('#viewHome').classList.add('hidden');
    $('#viewSettings').classList.remove('hidden');
  });
  $('#btnBack').addEventListener('click', () => {
    $('#viewSettings').classList.add('hidden');
    $('#viewHome').classList.remove('hidden');
    renderProjects();
  });
  for (const b of document.querySelectorAll('#segChrome button')) {
    b.addEventListener('click', () => setTheme({ chrome: b.dataset.chrome }));
  }
  for (const s of document.querySelectorAll('#swAccents .swatch')) {
    s.addEventListener('click', () => setTheme({ accent: s.dataset.accent }));
  }
  $('#btnDoctor').addEventListener('click', runDoctor);
}

// ── boot ─────────────────────────────────────────────────────────────────────

async function boot() {
  wireNewDialog();
  wireSettings();

  const info = unwrap(await D.app.info());
  state.info = info;
  $('#appVersion').textContent = `v${info.version}`;
  $('#projectsRootLabel').textContent = info.projectsRoot;
  $('#aboutVersion').textContent = `v${info.version}`;
  $('#aboutRoot').textContent = info.projectsRoot;
  $('#skillsList').textContent = 'shotnode · shotnode-cli · shotnode-mcp · shotnode-registry';

  await refreshThemeUI();
  D.app.onThemeChanged((t) => {
    state.theme = t;
    document.documentElement.dataset.chrome = t.chrome === 'system'
      ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'paper')
      : t.chrome;
    document.documentElement.dataset.accent = t.accent || 'default';
  });

  await renderProjects();

  // Screenshot hook: ?view=settings|night lets the verification loop capture surfaces.
  const params = new URLSearchParams(location.search);
  if (params.get('view') === 'settings') {
    $('#btnSettings').click();
  }
  if (params.get('chrome')) {
    document.documentElement.dataset.chrome = params.get('chrome');
  }

  // Hand-over: ?open=<name> opens that project immediately (dock/Finder handoff).
  const open = params.get('open');
  if (open) {
    const { compositions, legacy } = unwrap(await D.projects.listAll());
    const p = [...compositions, ...legacy].find((x) => x.name === open);
    if (p) openProject(p);
  }
}

boot().catch((e) => {
  toast(`Studio shell failed to start: ${e.message}`, e.fix);
});
