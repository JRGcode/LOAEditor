// LOA Editor: browse LOA's content in a friendly way and make new content packs, above all stories.
import { S, api, h, escapeHtml as esc, plain, toast, loadSources, buildIndex, KINDS, kindInfo, entriesOfList, lookup, activeSource, dirtyFiles, addTextIds, artUrl } from './core.js';
import { SchemaSet } from './xsd.js';
import { serializeDocument, serializeKeepingLayout, serializeElement, parseXml } from './xml.js';
import { overview, eventWindow, richText, artifactPicture } from './views.js';
import { nodeEditor, declFor } from './form.js';
import { storyBuilder, newStoryDialog, useAsTemplate } from './story.js';
import { schemaProblems, eventProblems, chainProblems, startProblems, contractProblems, activityProblems, pursuitProblems, checkPack } from './checks.js';
import { modal, settingsDialog, newPackDialog, newEntryDialog, copyEntryDialog } from './dialogs.js';
import { markdown } from './md.js';
import { packageDialog } from './package.js';
import { activityPanel } from './activity.js';

const $ = (sel) => document.querySelector(sel);
const prefs = JSON.parse(localStorage.getItem('loaeditor.prefs') || '{}');
prefs.filter ||= 'all';
prefs.textIds ??= true;
const savePrefs = () => localStorage.setItem('loaeditor.prefs', JSON.stringify(prefs));
if (prefs.activePack) S.activePack = prefs.activePack;

// ---------- loading ----------

async function load(keepRoute = true) {
  if (dirtyFiles().length && !confirm('Reloading drops your unsaved changes. Go on?')) return;
  const raw = await api('state');
  S.raw = raw;
  S.schemas = new SchemaSet(raw.schemas);
  loadSources(raw);
  buildIndex();
  renderHeader();
  renderSidebar();
  if (keepRoute) route(); else location.hash = '#/';
}

const ctx = {
  goto: (id, tab = 'overview') => {
    const e = lookup(id);
    if (e) location.hash = `#/e/${encodeURIComponent(keyOf(e))}/${tab}`;
    else toast(`Nothing has the id ${id}.`, 'error');
  },
  gotoEl: (el, tab = 'overview') => {
    const e = S.entries.find((x) => x.el === el);
    if (e) location.hash = `#/e/${encodeURIComponent(keyOf(e))}/${tab}`;
    renderSidebar();
  },
  refresh: () => { buildIndex(); renderSidebar(); route(); },
  newPack: () => newPackDialog(async (folder) => { S.activePack = folder; prefs.activePack = folder; savePrefs(); await load(); }),
  newStory: () => newStoryDialog(ctx),
  save: () => saveAll(),
  reload: () => load(),
};

/** A stable key for an entry: source, file and position. */
function keyOf(e) {
  const i = [...e.file.doc.documentElement.children].indexOf(e.el);
  return `${e.source.key}|${e.file.path}|${i}`;
}

function entryByKey(key) {
  const [src, path, i] = key.split('|');
  const s = S.sources.find((x) => x.key === src);
  const f = s?.files.find((x) => x.path === path);
  const el = f?.doc?.documentElement.children[Number(i)];
  return el ? S.entries.find((e) => e.el === el) : null;
}

// ---------- header and sidebar ----------

function renderHeader() {
  const packs = S.sources.filter((s) => !s.readonly);
  const sel = $('#pack');
  sel.innerHTML = packs.map((p) => `<option value="${esc(p.folder)}">${p.isLoa ? "LOA itself (editing on)" : `${esc(p.label)} (${esc(p.packId)})`}</option>`).join('') + '<option value="__new">+ New pack…</option>';
  if (!packs.length) sel.insertAdjacentHTML('afterbegin', '<option value="" selected>No pack yet</option>');
  sel.value = S.activePack || '';
  updateSaveButton();
}

function updateSaveButton() {
  const n = dirtyFiles().length;
  const b = $('#save');
  b.textContent = n ? `💾 Save (${n})` : '💾 Saved';
  b.classList.toggle('primary', n > 0);
  b.disabled = !n;
  document.title = (n ? '• ' : '') + 'LOA Editor';
}
S.onDirty = updateSaveButton;

function visible(e) {
  if (prefs.filter === 'loa') return e.source.isLoa;
  if (prefs.filter === 'pack') return e.source.folder === S.activePack;
  return true;
}

function renderSidebar() {
  const nav = $('#nav');
  const counts = new Map();
  for (const e of S.entries) if (visible(e)) counts.set(e.list, (counts.get(e.list) || 0) + 1);
  const known = new Set(KINDS.map((k) => k.kind));
  const extra = [...counts.keys()].filter((k) => !known.has(k)).map((k) => kindInfo(k));
  let html = `<a href="#/" class="navitem home">🏠 Home</a>
    <div class="filter">${[['all', 'All'], ['loa', 'LOA'], ['pack', 'My pack']].map(([v, l]) => `<button class="${prefs.filter === v ? 'on' : ''}" data-filter="${v}">${l}</button>`).join('')}</div>`;
  let group = '';
  for (const k of [...KINDS, ...extra]) {
    const n = counts.get(k.kind) || 0;
    if (!n && !['Chains/Chain', 'Events/Event', 'Artifacts/Artifact', 'Decisions/Decision', 'Camp/Upgrade'].includes(k.kind)) continue;
    if (k.group !== group) { group = k.group; html += `<div class="navgroup">${esc(group)}</div>`; }
    html += `<a href="#/list/${encodeURIComponent(k.kind)}" class="navitem" data-kind="${esc(k.kind)}">${k.icon} ${esc(k.label)} <span class="count">${n}</span></a>`;
  }
  nav.innerHTML = html;
  markNav();
}

function markNav() {
  const m = location.hash.match(/^#\/list\/([^/]+)/);
  const e = location.hash.match(/^#\/e\/([^/]+)/);
  const kind = m ? decodeURIComponent(m[1]) : e ? entryByKey(decodeURIComponent(e[1]))?.list : null;
  for (const a of document.querySelectorAll('.navitem')) a.classList.toggle('on', a.dataset.kind ? a.dataset.kind === kind : !kind && location.hash.length <= 2);
}

// ---------- routing ----------

function route() {
  const main = $('#main');
  const hash = location.hash || '#/';
  markNav();
  main.scrollTop = 0;
  if (!S.raw?.ok) { main.replaceChildren(welcome()); return; }
  let m;
  if ((m = hash.match(/^#\/list\/([^/]+)/))) main.replaceChildren(listView(decodeURIComponent(m[1])));
  else if ((m = hash.match(/^#\/e\/([^/]+)\/?(\w*)/))) {
    const e = entryByKey(decodeURIComponent(m[1]));
    main.replaceChildren(e ? entryView(e, m[2] || 'overview') : h('<div class="empty">That entry is gone. <a href="#/">Home</a></div>'));
  } else if ((m = hash.match(/^#\/search\/(.*)/))) main.replaceChildren(searchView(decodeURIComponent(m[1])));
  else main.replaceChildren(home());
}

// ---------- home ----------

function welcome() {
  const p = S.raw?.paths || {};
  const box = h(`<div class="welcome">
    <h1>⚔️ LOA Editor</h1>
    <p>Point the editor at the Life of Adventure mod to see its content and make your own.</p>
    <p class="muted">Looked in <code>${esc(p.loa || '')}</code> and found no LOA content there (no <code>ModuleData/LOA/pack.xml</code>).</p>
    <p><button class="primary big" id="pickLoa">📁 Choose the LOA folder…</button></p>
    <p class="muted small">Either the LOA repo, or the installed mod: <code>…/Mount &amp; Blade II Bannerlord/Modules/LOA</code>.</p>
  </div>`);
  box.querySelector('#pickLoa').onclick = () => settingsDialog(() => load(false));
  return box;
}

function home() {
  const src = activeSource();
  const p = S.raw.paths;
  const box = h('<div class="home"></div>');
  const myCount = (list) => S.entries.filter((e) => e.source === src && e.list === list).length;
  box.innerHTML = `
    <section class="hero">
      <div>
        <h1>Life of Adventure content</h1>
        <p class="muted">Reading <code>${esc(p.content)}</code>${p.game ? ` · game at <code>${esc(p.game)}</code>` : ' · game not found (places show by id)'}${p.schemasBundled ? ' · using the editor\'s copy of the schemas' : ''}</p>
      </div>
    </section>
    <section class="make">
      <h2>Make something</h2>
      <div class="make-grid">
        <button class="make-card story" data-new="Chains/Chain"><span class="big-icon">📜</span><b>New story</b><span>A narrative chain: stages, scenes, choices and endings, built step by step.</span></button>
        <button class="make-card" data-new="Events/Event"><span class="big-icon">❗</span><b>New event</b><span>A pop-up dilemma with options.</span></button>
        <button class="make-card" data-new="Artifacts/Artifact"><span class="big-icon">🗡️</span><b>New artifact</b><span>A unique item with bonuses.</span></button>
        <button class="make-card" data-new="Decisions/Decision"><span class="big-icon">⚖️</span><b>New decision</b><span>An action on the camp screen.</span></button>
        <button class="make-card" data-new="Camp/Upgrade"><span class="big-icon">⛺</span><b>New camp building</b><span>Tiers of bonuses for gold.</span></button>
      </div>
      <p class="muted small">${src ? `New content goes into <b>${esc(src.label)}</b> (<code>${esc(src.dir || '')}</code>). Change it in the pack menu at the top.` : 'You have no content pack yet: the first thing you make asks you to create one.'}</p>
    </section>
    ${src ? `<section><h2>📦 ${esc(src.label)} <span class="muted small">${esc(src.packId)}</span> <button class="mini ghost" id="openFolder">Open folder</button> ${src.isLoa ? '' : '<button class="mini accent" id="packagePack">📦 Package as a mod</button>'}</h2>
      <div class="tiles">${KINDS.filter((k) => myCount(k.kind)).map((k) => `<a class="tile" href="#/list/${encodeURIComponent(k.kind)}" data-mine="1">${k.icon} ${esc(k.label)} <b>${myCount(k.kind)}</b></a>`).join('') || '<span class="muted">Empty so far.</span>'}</div></section>` : ''}
    <section><h2>📜 Stories to learn from</h2><div class="story-list"></div></section>
    <section><h2>Everything LOA has</h2><div class="tiles">${KINDS.map((k) => { const n = S.entries.filter((e) => e.source.isLoa && e.list === k.kind).length; return n ? `<a class="tile" href="#/list/${encodeURIComponent(k.kind)}" title="${esc(k.blurb)}">${k.icon} ${esc(k.label)} <b>${n}</b></a>` : ''; }).join('')}</div></section>`;
  const list = box.querySelector('.story-list');
  for (const e of entriesOfList('Chains/Chain')) {
    const stages = e.el.querySelectorAll(':scope > Stage').length;
    const card = h(`<div class="story-card"><div><a href="#/e/${encodeURIComponent(keyOf(e))}/story"><b>${esc(e.label)}</b></a> <span class="badge ${e.source.isLoa ? 'loa' : 'mine'}">${esc(e.source.label)}</span>
      <div class="muted small">${esc(plain(e.el.getAttribute('journalText')).slice(0, 160))}</div><div class="muted small">${stages} stages</div></div></div>`);
    if (e.source.isLoa) {
      const b = h('<button class="mini">Use as template</button>');
      b.onclick = () => useAsTemplate(e, ctx);
      card.appendChild(b);
    }
    list.appendChild(card);
  }
  box.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-new]');
    if (b) newEntryDialog(b.dataset.new, ctx);
    if (ev.target.closest('[data-mine]')) { prefs.filter = 'pack'; savePrefs(); renderSidebar(); }
  });
  box.querySelector('#packagePack')?.addEventListener('click', () => packageDialog(ctx));
  box.querySelector('#openFolder')?.addEventListener('click', () => api('openFolder', { folder: src.folder }).catch((e) => toast(e.message, 'error')));
  return box;
}

// ---------- lists ----------

function summaryOf(e) {
  const el = e.el;
  return plain(el.getAttribute('text') || el.getAttribute('description') || el.getAttribute('journalText') || '').slice(0, 140);
}

function artOf(e) {
  if (e.list === 'Artifacts/Artifact') return artifactPicture(e, 'artifact-thumbnail');
  const a = e.el.getAttribute('art') || (e.el.getAttribute('type') && lookup(e.el.getAttribute('type'))?.el.getAttribute('art'));
  return a ? `<img src="${artUrl(a)}" loading="lazy" onerror="this.remove()">` : '';
}

function entryRow(e) {
  const trig = e.list === 'Events/Event' ? (e.el.getAttribute('trigger') === 'followup' ? '<span class="chip scene">scene</span>' : `<span class="chip">${esc(e.el.getAttribute('trigger') || 'daily')}</span>`) : '';
  const purp = e.list === 'Contracts/Contract' ? purposesOf(e).map((p) => `<span class="chip" title="${esc(p)}">${esc(purposeName(p))}</span>`).join(' ') : '';
  const rarity = e.el.getAttribute('rarity') ? `<span class="chip rarity-${esc(e.el.getAttribute('rarity'))}">${esc(e.el.getAttribute('rarity'))}</span>` : '';
  const override = !e.source.isLoa && (S.byId.get(e.id) || []).some((x) => x.source.isLoa) ? '<span class="chip warnchip">replaces LOA\'s</span>' : '';
  const dirty = e.file.dirty ? '<span class="dot" title="Unsaved"></span>' : '';
  return `<a class="row-card" href="#/e/${encodeURIComponent(keyOf(e))}/${e.list === 'Chains/Chain' ? 'story' : 'overview'}">
    <div class="thumb">${artOf(e)}</div>
    <div class="grow"><div><b>${esc(e.label)}</b> ${dirty} ${trig} ${purp} ${rarity} ${override}</div><div class="muted small">${esc(e.id)}</div><div class="small">${esc(summaryOf(e))}</div></div>
    <span class="badge ${e.source.isLoa ? 'loa' : 'mine'}">${esc(e.source.label)}</span>
  </a>`;
}

// the trigger picked in the events list, kept while you move around the editor
let eventTrigger = '';
const triggerOf = (e) => e.el.getAttribute('trigger') || 'daily';

// the camp purpose picked in the contracts list ('-' for contracts that favour none)
let contractPurpose = '';
const purposesOf = (e) => (e.el.getAttribute('purposes') || '').split(/\s+/).filter(Boolean);
const purposeName = (id) => plain(lookup(id)?.label || '') || id.replace(/^[^:]*:/, '');
const hasPurpose = (e, p) => (p === '-' ? !purposesOf(e).length : purposesOf(e).includes(p));

function listView(kind) {
  const info = kindInfo(kind);
  const all = entriesOfList(kind).filter(visible);
  const isEvents = kind === 'Events/Event';
  let trigSel = '';
  if (isEvents) {
    const counts = new Map();
    for (const e of all) counts.set(triggerOf(e), (counts.get(triggerOf(e)) || 0) + 1);
    if (eventTrigger && !counts.has(eventTrigger)) eventTrigger = '';
    const names = [...counts.keys()].sort((a, b) => (a === 'followup') - (b === 'followup') || a.localeCompare(b));
    trigSel = `<select class="trig-in" title="Show only events with this trigger"><option value="">All triggers (${all.length})</option>${names.map((t) => `<option value="${esc(t)}"${t === eventTrigger ? ' selected' : ''}>${t === 'followup' ? 'followup (scenes)' : esc(t)} (${counts.get(t)})</option>`).join('')}</select>`;
  }
  const isContracts = kind === 'Contracts/Contract';
  if (isContracts) {
    // every camp purpose, so you can also see which ones no contract favours
    const ids = [...new Set([...entriesOfList('Camp/Purpose').map((e) => e.id), ...all.flatMap(purposesOf)])].filter(Boolean);
    const count = (p) => all.filter((e) => hasPurpose(e, p)).length;
    if (contractPurpose && contractPurpose !== '-' && !ids.includes(contractPurpose)) contractPurpose = '';
    const opts = ids.map((p) => [p, purposeName(p)]).sort((a, b) => a[1].localeCompare(b[1]));
    trigSel = `<select class="trig-in" title="Show only contracts that this company purpose sees three times as often"><option value="">All purposes (${all.length})</option>${opts.map(([p, n]) => `<option value="${esc(p)}"${p === contractPurpose ? ' selected' : ''}>${esc(n)} (${count(p)})</option>`).join('')}<option value="-"${contractPurpose === '-' ? ' selected' : ''}>No purpose named (${count('-')})</option></select>`;
  }
  const box = h(`<div class="list">
    <header class="list-h"><div><h1>${info.icon} ${esc(info.label)}</h1><p class="muted">${esc(info.blurb)}</p></div>
      <div class="btnrow">${trigSel}<input class="filter-in" placeholder="Filter…"><button class="primary" id="newHere">+ New ${esc(info.one)}</button></div></header>
    <div class="rows"></div></div>`);
  const rows = box.querySelector('.rows');
  const fin = box.querySelector('.filter-in');
  const draw = () => {
    const q = fin.value, ql = q.toLowerCase();
    const list = all.filter((e) => (!q || e.label.toLowerCase().includes(ql) || e.id.includes(ql) || summaryOf(e).toLowerCase().includes(ql)) && (!isEvents || !eventTrigger || triggerOf(e) === eventTrigger) && (!isContracts || !contractPurpose || hasPurpose(e, contractPurpose)));
    // group events into random ones and scenes
    if (isEvents) {
      const scenes = list.filter((e) => triggerOf(e) === 'followup');
      const rnd = list.filter((e) => triggerOf(e) !== 'followup');
      rows.innerHTML = [
        rnd.length || !eventTrigger ? `<h3>🎲 Random events (${rnd.length})</h3>${rnd.map(entryRow).join('')}` : '',
        scenes.length || !eventTrigger ? `<h3>🎬 Scenes (${scenes.length})</h3>${scenes.map(entryRow).join('')}` : '',
      ].join('') || '<p class="muted">Nothing matches.</p>';
    } else rows.innerHTML = list.map(entryRow).join('') || `<p class="muted">${all.length ? 'Nothing matches.' : 'Nothing here yet.'}</p>`;
  };
  draw();
  fin.oninput = draw;
  const ts = box.querySelector('.trig-in');
  if (ts) ts.onchange = () => { if (isContracts) contractPurpose = ts.value; else eventTrigger = ts.value; draw(); };
  box.querySelector('#newHere').onclick = () => newEntryDialog(kind, ctx);
  return box;
}

function searchView(q) {
  const ql = q.toLowerCase();
  const hits = S.entries.filter((e) => visible(e) && (e.label.toLowerCase().includes(ql) || e.id.toLowerCase().includes(ql) || summaryOf(e).toLowerCase().includes(ql)));
  return h(`<div class="list"><header class="list-h"><h1>🔎 “${esc(q)}”</h1><span class="muted">${hits.length} found</span></header><div class="rows">${hits.slice(0, 300).map((e) => entryRow(e).replace('<b>', `<span class="muted">${kindInfo(e.kind).icon}</span> <b>`)).join('')}</div></div>`);
}

// ---------- one entry ----------

function entryView(e, tab) {
  const info = kindInfo(e.kind);
  const isChain = e.list === 'Chains/Chain';
  const tabs = [['overview', 'Overview'], ...(isChain ? [['story', '📜 Story builder']] : []), ['edit', '✏️ Edit'], ['xml', 'XML'], ['problems', 'Problems']];
  const box = h(`<div class="entry">
    <header class="entry-h">
      <div><div class="crumbs"><a href="#/list/${encodeURIComponent(e.list)}">${info.icon} ${esc(info.label)}</a></div>
      <h1>${esc(e.label)}</h1>
      <div class="muted small"><code>${esc(e.id || '(no id)')}</code> · <span class="badge ${e.source.isLoa ? 'loa' : 'mine'}">${esc(e.source.label)}</span> · ${esc(e.file.path)}${e.file.dirty ? ' · <b class="warn">unsaved</b>' : ''}</div></div>
      <div class="btnrow actions"></div>
    </header>
    <nav class="tabs">${tabs.map(([k, l]) => `<a href="#/e/${encodeURIComponent(keyOf(e))}/${k}" class="${k === tab ? 'on' : ''}">${l}</a>`).join('')}</nav>
    <div class="tab-body"></div></div>`);
  const actions = box.querySelector('.actions');
  if (e.source.readonly || e.source.folder !== S.activePack) {
    const b = h(`<button class="${e.source.isLoa && e.source.readonly ? 'primary' : ''}">⧉ Copy to my pack</button>`);
    b.onclick = () => copyEntryDialog(e, ctx);
    actions.appendChild(b);
  }
  if (!e.source.readonly && !e.source.isLoa && e.id) {
    const pk = h(`<button class="accent" title="Make a mod with this ${esc(kindInfo(e.kind).one)} and what it needs">📦 Package as a mod</button>`);
    pk.onclick = () => packageDialog(ctx, [e]);
    actions.appendChild(pk);
  }
  if (!e.source.readonly) {
    const del = h('<button class="danger">🗑 Delete</button>');
    del.onclick = () => {
      if (!confirm(`Delete ${e.label}? It is removed from ${e.file.path} when you save.`)) return;
      e.el.parentNode.removeChild(e.el);
      e.file.dirty = true;
      buildIndex();
      updateSaveButton();
      renderSidebar();
      location.hash = `#/list/${encodeURIComponent(e.list)}`;
    };
    actions.appendChild(del);
  }
  const body = box.querySelector('.tab-body');
  if (tab === 'story' && isChain) body.appendChild(storyBuilder(e, ctx));
  else if (tab === 'edit') body.appendChild(editTab(e));
  else if (tab === 'xml') body.appendChild(xmlTab(e));
  else if (tab === 'problems') body.appendChild(problemsTab(e));
  else body.innerHTML = `<div class="overview">${overview(e)}</div>`;
  return box;
}

function editTab(e) {
  const wrap = h('<div class="edit-layout"></div>');
  const left = h('<div class="edit-form"></div>');
  const right = h('<div class="edit-preview"></div>');
  if (e.source.readonly) {
    const n = h(`<div class="banner">This is part of ${esc(e.source.label)}, shown read-only. Copy it to your pack to change it.</div>`);
    const b = h('<button class="primary">⧉ Copy to my pack</button>');
    b.onclick = () => copyEntryDialog(e, ctx);
    n.appendChild(b);
    left.appendChild(n);
  }
  const decl = declFor(e);
  if (decl?.doc) left.appendChild(h(`<p class="muted small">${esc(decl.doc)}</p>`));
  let t;
  const preview = () => {
    if (e.list === 'Events/Event') right.innerHTML = `<div class="gsec-h">Preview</div>${eventWindow(e.el)}`;
    else right.innerHTML = `<div class="gsec-h">Preview</div><div class="overview">${overview(e)}</div>`;
  };
  // an activity gets its length and dilemma pool on top; changes there redraw the whole tab, so the form below
  // shows the new values, and changes in the form redraw the panel
  const panel = e.list === 'Activities/Activity'
    ? activityPanel(e, { readonly: e.source.readonly, gotoEl: ctx.gotoEl, onChange: () => { updateSaveButton(); renderSidebar(); wrap.replaceWith(editTab(e)); } })
    : null;
  if (panel) left.appendChild(panel);
  left.appendChild(nodeEditor(e.el, decl, { file: e.file, readonly: e.source.readonly, onChange: () => { clearTimeout(t); t = setTimeout(() => { preview(); panel?.redraw(); }, 250); } }));
  preview();
  wrap.append(left, right);
  return wrap;
}

function xmlTab(e) {
  const box = h('<div class="xml-tab"></div>');
  const ta = h('<textarea class="code" spellcheck="false"></textarea>');
  ta.value = serializeElement(e.el);
  ta.readOnly = e.source.readonly;
  box.appendChild(ta);
  if (!e.source.readonly) {
    const err = h('<div class="err"></div>');
    const b = h('<button class="primary">Apply XML</button>');
    b.onclick = () => {
      try {
        const el = e.file.doc.importNode(parseXml(ta.value).documentElement, true);
        e.el.parentNode.replaceChild(el, e.el);
        e.file.dirty = true;
        buildIndex();
        updateSaveButton();
        ctx.gotoEl(el, 'overview');
        toast('Applied.', 'ok');
      } catch (x) { err.textContent = x.message; }
    };
    box.append(h('<div class="btnrow"></div>'), err);
    box.lastChild.previousSibling.appendChild(b);
  }
  requestAnimationFrame(() => { ta.style.height = Math.min(window.innerHeight - 260, ta.scrollHeight + 10) + 'px'; });
  return box;
}

function problemsOf(e) {
  const out = schemaProblems(e.el, declFor(e));
  if (e.list === 'Events/Event') out.push(...eventProblems(e.el));
  if (e.list === 'Chains/Chain') out.push(...chainProblems(e.el));
  if (e.list === 'Starts/Start') out.push(...startProblems(e.el));
  if (e.list === 'Contracts/Contract') out.push(...contractProblems(e.el));
  if (e.list === 'Activities/Activity') out.push(...activityProblems(e.el));
  if (e.list === 'Activities/Pursuit') out.push(...pursuitProblems(e.el));
  return out;
}

const ICON = { error: '⛔', warn: '⚠️', info: 'ℹ️' };

function problemsTab(e) {
  const p = problemsOf(e);
  return h(`<div class="problems">${p.length ? `<ul>${p.map((x) => `<li class="${x.level}">${ICON[x.level]} ${esc(x.msg)}</li>`).join('')}</ul>` : '<p class="ok">✅ No problems found.</p>'}</div>`);
}

// ---------- save, check, guide ----------

async function saveAll() {
  const files = dirtyFiles();
  if (!files.length) return;
  let ids = 0;
  for (const f of files) {
    if (f.source.readonly) continue;
    if (prefs.textIds) for (const e of S.entries.filter((x) => x.file === f)) ids += addTextIds(e);
  }
  let saved = 0;
  for (const f of files) {
    if (f.source.readonly || !f.doc) continue;
    try {
      const text = f.text && !f.isNew ? serializeKeepingLayout(f.doc, f.text) : serializeDocument(f.doc);
      await api('saveFile', { folder: f.source.folder, file: f.path, text });
      f.text = text;
      f.dirty = false;
      f.isNew = false;
      saved++;
    } catch (x) { toast(`${f.path}: ${x.message}`, 'error'); }
  }
  buildIndex();
  updateSaveButton();
  renderSidebar();
  route();
  toast(`Saved ${saved} file${saved === 1 ? '' : 's'}${ids ? `, with ${ids} new text id${ids === 1 ? '' : 's'}` : ''}.`, 'ok');
}

function checkDialog() {
  const src = activeSource();
  if (!src) { toast('No pack to check.', 'error'); return; }
  const probs = checkPack(src);
  const errors = probs.filter((p) => p.level === 'error').length;
  const body = h(`<div class="checkres">
    <p>${errors ? `⛔ ${errors} error${errors === 1 ? '' : 's'}` : '✅ No errors'} · ${probs.length - errors} note${probs.length - errors === 1 ? '' : 's'}</p>
    <ul class="problist">${probs.map((p, i) => `<li class="${p.level}" data-i="${i}">${ICON[p.level]} ${p.entry ? `<a href="#">${esc(p.entry.label)}</a>: ` : ''}${esc(p.msg)}</li>`).join('')}</ul>
    <div class="gsec-h">LOA's own XML check</div>
    <p class="muted small">Runs <code>LOA.XmlCheck</code> against the saved files, the same check LOA's build uses. Save first.</p>
    <button class="mini" id="runCheck">Run it</button><pre class="out"></pre>
  </div>`);
  const close = modal({ title: `Check ${esc(src.label)}`, body, cancel: 'Close', wide: true });
  body.querySelector('.problist').addEventListener('click', (ev) => {
    const li = ev.target.closest('[data-i]');
    const p = li && probs[Number(li.dataset.i)];
    if (p?.entry) { ev.preventDefault(); close(); location.hash = `#/e/${encodeURIComponent(keyOf(p.entry))}/problems`; }
  });
  body.querySelector('#runCheck').onclick = async (ev) => {
    if (dirtyFiles().length) toast('You have unsaved changes: the check reads the saved files.', 'error');
    ev.target.disabled = true;
    body.querySelector('.out').textContent = 'Running…';
    try {
      const r = await api('check', { folder: src.folder });
      body.querySelector('.out').textContent = (r.tool ? `${r.tool}\n\n` : '') + (r.output || (r.ok ? 'OK' : ''));
    } catch (x) { body.querySelector('.out').textContent = x.message; }
    ev.target.disabled = false;
  };
}

function guideDialog() {
  const body = h(`<div class="guide">${markdown(S.raw.guide || 'The modding guide was not found.')}</div>`);
  body.addEventListener('click', (ev) => {
    const a = ev.target.closest('[data-anchor]');
    if (!a) return;
    ev.preventDefault();
    body.querySelector(`[id="${a.dataset.anchor}"]`)?.scrollIntoView({ behavior: 'smooth' });
  });
  modal({ title: '📖 LOA modding guide', body, cancel: 'Close', wide: true });
}

// ---------- wiring ----------

function wire() {
  window.addEventListener('hashchange', route);
  $('#pack').onchange = (ev) => {
    if (ev.target.value === '__new') { ev.target.value = S.activePack || ''; ctx.newPack(); return; }
    S.activePack = ev.target.value;
    prefs.activePack = S.activePack;
    savePrefs();
    renderSidebar();
    route();
  };
  $('#nav').addEventListener('click', (ev) => {
    const f = ev.target.closest('[data-filter]');
    if (f) { prefs.filter = f.dataset.filter; savePrefs(); renderSidebar(); route(); }
  });
  let st;
  $('#search').addEventListener('input', (ev) => {
    clearTimeout(st);
    const q = ev.target.value.trim();
    st = setTimeout(() => { location.hash = q ? `#/search/${encodeURIComponent(q)}` : '#/'; }, 200);
  });
  $('#save').onclick = saveAll;
  $('#newStory').onclick = () => ctx.newStory();
  $('#check').onclick = checkDialog;
  $('#package').onclick = () => packageDialog(ctx);
  $('#settings').onclick = () => settingsDialog(() => load());
  $('#guide').onclick = guideDialog;
  $('#reload').onclick = () => load();
  $('#textIds').checked = prefs.textIds;
  $('#textIds').onchange = (ev) => { prefs.textIds = ev.target.checked; savePrefs(); };
  document.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); saveAll(); }
  });
  document.addEventListener('click', (ev) => {
    const a = ev.target.closest('a.ref[data-goto]');
    if (a) { ev.preventDefault(); ctx.goto(a.dataset.goto); }
  });
  window.addEventListener('beforeunload', (ev) => { if (dirtyFiles().length) { ev.preventDefault(); ev.returnValue = ''; } });
}

wire();
load().catch((e) => { $('#main').innerHTML = `<div class="empty err">Could not load: ${esc(e.message)}. Is the server running?</div>`; });
