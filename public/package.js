// Package content as a mod you can share: pick what goes in (stories, events, decisions, artifacts, anything),
// bring along what it needs, and zip a ready-to-install Bannerlord module.
import { S, h, api, toast, kindInfo, usesOf, dirtyFiles, escapeHtml as esc, plain } from './core.js';
import { slug, parseXml, serializeDocument } from './xml.js';
import { modal } from './dialogs.js';
import { checkPack } from './checks.js';

const pascal = (s) => (String(s || '').replace(/['’]/g, '').match(/[A-Za-z0-9]+/g) || ['MyMod']).map((w) => w[0].toUpperCase() + w.slice(1)).join('');

/** Everything in src the chosen entries need, as entry → [entries that need it]. */
export function withDependencies(chosen, src) {
  const need = new Map();
  for (const e of chosen) need.set(e, []);
  const queue = [...chosen];
  const add = (e, by) => {
    if (!e || e.source !== src) return;
    if (need.has(e)) { if (by && !need.get(e).includes(by)) need.get(e).push(by); return; }
    need.set(e, by ? [by] : []);
    queue.push(e);
  };
  while (queue.length) {
    const e = queue.shift();
    for (const u of usesOf(e)) for (const x of S.byId.get(u.id) || []) add(x, e);
    // what starts a story: a decision or event of the pack whose effect starts it
    if (e.list === 'Chains/Chain') {
      for (const u of S.usedBy.get(e.id) || []) {
        if (u.el.nodeName === 'Effect' && u.el.getAttribute('type') === 'start_chain') add(u.entry, e);
      }
    }
  }
  return need;
}

/** Copy entries into fresh documents, file by file, renaming the namespace and the module folder. */
function buildFiles(entries, from, to) {
  const docs = new Map();
  const order = from.files.flatMap((f) => S.entries.filter((e) => e.file === f && entries.has(e)));
  const art = new Set();
  const nsRe = from.packId !== to.packId ? new RegExp(`(^|[^A-Za-z0-9_])${from.packId}:`, 'g') : null;
  const tidRe = from.packId !== to.packId ? new RegExp(`\\{=${from.packId}_`, 'g') : null;
  const folderPrefix = from.folder + '/';
  const fix = (v) => {
    if (v.startsWith(folderPrefix)) { art.add(v.slice(folderPrefix.length)); v = to.folder + '/' + v.slice(folderPrefix.length); }
    if (nsRe) v = v.replace(nsRe, `$1${to.packId}:`);
    if (tidRe) v = v.replace(tidRe, `{=${to.packId}_`);
    return v;
  };
  for (const e of order) {
    if (!docs.has(e.file.path)) {
      const root = e.file.doc.documentElement;
      const doc = parseXml(`<?xml version="1.0" encoding="utf-8"?>\n<${root.nodeName}/>`);
      for (const a of root.attributes) doc.documentElement.setAttribute(a.name, a.value);
      docs.set(e.file.path, doc);
    }
    const doc = docs.get(e.file.path);
    const copy = doc.importNode(e.el, true);
    for (const n of [copy, ...copy.querySelectorAll('*')]) for (const a of [...n.attributes]) {
      // a camp building's under-construction picture sits beside its art with _building on the end
      if (n.nodeName === 'Upgrade' && a.name === 'art' && a.value.startsWith(folderPrefix)) art.add(a.value.slice(folderPrefix.length) + '_building');
      const v = fix(a.value); if (v !== a.value) n.setAttribute(a.name, v);
    }
    doc.documentElement.appendChild(copy);
  }
  return { files: [...docs].map(([path, doc]) => ({ path, text: serializeDocument(doc) })), art: [...art] };
}

/** A line per entry for the README. */
const contentsLines = (need) => [...need.keys()].map((e) => `${kindInfo(e.kind).one}: ${e.label || e.id}`);

/**
 * The Package mod dialog. preselect: entries to start with (from an entry page); none means the whole pack.
 * ctx: { save, reload, settings }
 */
export function packageDialog(ctx, preselect) {
  const src = preselect?.[0]?.source || S.sources.find((s) => s.folder === S.activePack && !s.readonly);
  if (!src || src.readonly || src.isLoa) {
    toast(preselect?.length ? 'This is LOA\'s own content. Use it as a template in your pack first, then package that.' : 'Make a content pack first.', 'error');
    return;
  }
  const mine = S.entries.filter((e) => e.source === src && e.id);
  if (!mine.length) { toast('This pack is empty: make something first.', 'error'); return; }
  const info = (S.raw.packs || []).find((p) => p.folder === src.folder) || {};
  const whole = !preselect?.length;
  const first = preselect?.[0];
  const defName = whole ? info.name || src.folder : plain(first.label || first.id);
  const takenFolders = new Set((S.raw.packs || []).map((p) => p.folder.toLowerCase()));
  const takenIds = new Set(S.sources.map((s) => s.packId));
  const unique = (base, taken, join) => { let v = base, i = 2; while (taken.has(join ? v.toLowerCase() : v)) v = base + (join ? '' : '_') + i++; return v; };

  const body = h(`<div class="form package">
    <p class="muted">Makes a Bannerlord module that needs only LOA: send the .zip, the player unzips it into <code>Modules</code> and ticks it in the launcher.</p>
    <div class="pk-grid">
      <label class="f"><span class="fl">Mod name</span><input name="name"><small>Shown in the launcher.</small></label>
      <label class="f"><span class="fl">Version</span><input name="version" class="short"><small>Raise it each time you share an update.</small></label>
      <label class="f"><span class="fl">Folder</span><input name="folder"><small class="folderhint"></small></label>
      <label class="f"><span class="fl">Pack id</span><input name="id"><small>Every id in the mod starts with it.</small></label>
      <label class="f"><span class="fl">Author</span><input name="author" placeholder="optional"></label>
    </div>
    <label class="f"><span class="fl">Description</span><textarea name="desc" rows="2" placeholder="What the mod adds, for the README."></textarea></label>
    <div class="gsec-h">What goes in</div>
    <div class="pk-tools"><button class="mini ghost" data-all="1">Tick all</button><button class="mini ghost" data-all="0">Untick all</button><span class="muted small pk-count"></span></div>
    <div class="pk-list"></div>
    <div class="pk-problems"></div>
  </div>`);
  const $ = (n) => body.querySelector(`[name=${n}]`);
  $('name').value = defName;
  $('version').value = whole ? info.version || 'v1.0.0' : 'v1.0.0';
  $('folder').value = whole ? src.folder : unique(pascal(defName), takenFolders, true);
  $('id').value = whole ? src.packId : unique(slug(defName).replace(/_/g, '').slice(0, 20) || 'mymod', takenIds);
  $('desc').value = whole ? '' : plain(first.el.getAttribute('journalText') || first.el.getAttribute('text') || '');
  let idTouched = false, folderTouched = false;
  $('id').oninput = () => { idTouched = true; };
  $('folder').oninput = () => { folderTouched = true; render(); };
  $('name').oninput = () => {
    if (whole && $('folder').value === src.folder) return;
    if (!folderTouched) $('folder').value = unique(pascal($('name').value), takenFolders, true);
    if (!idTouched) $('id').value = unique(slug($('name').value).replace(/_/g, '').slice(0, 20) || 'mymod', takenIds);
    render();
  };

  // ticks
  const ticked = new Set(whole ? mine : preselect);
  const inPlace = () => $('folder').value.trim() === src.folder;
  const groups = new Map();
  for (const e of mine) { const k = kindInfo(e.kind); if (!groups.has(k.label)) groups.set(k.label, { k, list: [] }); groups.get(k.label).list.push(e); }

  function render() {
    const place = inPlace();
    if (place) for (const e of mine) ticked.add(e);
    const need = withDependencies([...ticked], src);
    body.querySelector('.folderhint').innerHTML = place
      ? `Packages the pack <b>${esc(src.folder)}</b> as it is, with everything in it. Give a new folder name to make a separate mod with only what you tick.`
      : `A new mod folder next to your packs. Ids move from <code>${esc(src.packId)}:</code> to the new pack id.`;
    $('id').disabled = place;
    if (place) $('id').value = src.packId;
    body.querySelectorAll('.pk-tools button').forEach((b) => { b.disabled = place; });
    body.querySelector('.pk-count').textContent = `${need.size} of ${mine.length} going in`;
    body.querySelector('.pk-list').innerHTML = [...groups.values()].map(({ k, list }) => `
      <div class="pk-group"><div class="pk-gh">${k.icon} ${esc(k.label)}</div>
      ${list.map((e) => {
        const i = mine.indexOf(e);
        const auto = !ticked.has(e) && need.has(e);
        const by = auto ? need.get(e).map((x) => x.label || x.id).slice(0, 2).join(', ') : '';
        return `<label class="cb pk-item ${auto ? 'auto' : ''}"><input type="checkbox" data-i="${i}" ${ticked.has(e) || auto ? 'checked' : ''} ${place || auto ? 'disabled' : ''}>
          <span>${esc(e.label || e.id)} <code class="muted">${esc(e.id)}</code>${auto ? ` <span class="chip">needed by ${esc(by)}</span>` : ''}</span></label>`;
      }).join('')}</div>`).join('');
  }
  body.querySelector('.pk-list').addEventListener('change', (ev) => {
    const e = mine[Number(ev.target.dataset.i)];
    if (ev.target.checked) ticked.add(e); else ticked.delete(e);
    render();
  });
  body.querySelectorAll('.pk-tools button').forEach((b) => { b.onclick = () => { ticked.clear(); if (b.dataset.all === '1') mine.forEach((e) => ticked.add(e)); render(); }; });
  render();

  let confirmed = false;
  const close = modal({
    title: '📦 Package as a mod',
    body,
    ok: 'Package',
    wide: true,
    onOk: async () => {
      const name = $('name').value.trim();
      let version = $('version').value.trim();
      const folder = $('folder').value.trim();
      const id = $('id').value.trim();
      if (!name) throw new Error('Give the mod a name.');
      if (!/^v?\d+(\.\d+){1,3}$/.test(version)) throw new Error('Version: numbers like v1.0.0.');
      if (!version.startsWith('v')) version = 'v' + version;
      if (!/^[A-Za-z0-9_.\-]+$/.test(folder)) throw new Error('Folder: letters, digits, dot, dash and underscore only.');
      const place = inPlace();
      if (!place && takenFolders.has(folder.toLowerCase())) throw new Error(`There is already a pack in the folder ${folder}. Pick another name.`);
      if (!place && !/^[a-z][a-z0-9_]*$/.test(id)) throw new Error('Pack id: lower case letters, digits and underscores, starting with a letter.');
      if (!place && takenIds.has(id)) throw new Error(`The pack id ${id} is taken. Pick another.`);
      const need = withDependencies([...ticked], src);
      if (!need.size) throw new Error('Tick something to put in the mod.');

      // unsaved work first, so the mod has it
      if (dirtyFiles().length) await ctx.save();

      // problems in what goes in
      const probs = checkPack(src).filter((p) => p.level === 'error' && (!p.entry || need.has(p.entry)));
      if (probs.length && !confirmed) {
        body.querySelector('.pk-problems').innerHTML = `<div class="banner"><div><b>${probs.length} problem(s) could stop this working in game:</b><ul class="problist">${probs.slice(0, 8).map((p) => `<li class="error">${p.entry ? `<b>${esc(p.entry.label || p.entry.id)}</b>: ` : ''}${esc(p.msg)}</li>`).join('')}</ul>Fix them, or click Package again to package anyway.</div></div>`;
        body.querySelector('.pk-problems').scrollIntoView({ block: 'nearest' });
        confirmed = true;
        return false;
      }

      const contents = contentsLines(need);
      if (!place) {
        await api('createPack', { folder, id, name, version });
        const built = buildFiles(need, src, { folder, packId: id });
        for (const f of built.files) await api('saveFile', { folder, file: f.path, text: f.text });
        if (built.art.length) await api('copyArt', { from: src.folder, to: folder, paths: built.art });
      }
      const r = await api('packageMod', { folder, name, version, author: $('author').value.trim(), description: $('desc').value.trim(), contents });
      await ctx.reload();
      showResult(r, { folder, name, contents, place });
      return true;
    },
  });
  return close;
}

function showResult(r, { folder, name, contents, place }) {
  const kb = (r.bytes / 1024).toFixed(1);
  const game = S.raw.paths?.game;
  const body = h(`<div class="package-done">
    <p class="ok big-line">✅ <b>${esc(name)} ${esc(r.version)}</b> is packaged.</p>
    <p>Share this file (${kb} KB):<br><code class="path">${esc(r.zip)}</code></p>
    <p class="muted small">${place ? '' : `Its source is the new pack <b>${esc(folder)}</b>: edit it there and package again for an update. `}Players unzip it into <code>Bannerlord/Modules</code> and tick <b>${esc(name)}</b> below LOA in the launcher.</p>
    <details class="sub"><summary>${contents.length} item(s) and ${r.files.length} file(s) inside</summary><ul class="small">${contents.map((c) => `<li>${esc(c)}</li>`).join('')}</ul><ul class="small muted">${r.files.map((f) => `<li>${esc(folder)}/${esc(f)}</li>`).join('')}</ul></details>
    <div class="btnrow"><button class="primary" data-act="open">📂 Show the zip</button>${game ? '<button data-act="install">🎮 Install into my game</button>' : ''}</div>
    <p class="muted small install-note">${game ? `Install copies it to <code>${esc(game)}\\Modules\\${esc(folder)}</code> so you can test it.` : 'Set the game folder under ⚙️ → Folders to install it with one click.'}</p>
  </div>`);
  body.querySelector('[data-act=open]').onclick = () => api('openFolder', { exports: true }).catch((e) => toast(e.message, 'error'));
  const inst = body.querySelector('[data-act=install]');
  if (inst) inst.onclick = async () => {
    inst.disabled = true;
    try {
      const x = await api('installMod', { folder });
      body.querySelector('.install-note').innerHTML = x.already ? 'Your packs already live in the game\'s Modules folder: it is installed.' : `Installed to <code>${esc(x.dir)}</code>. Start the launcher and tick <b>${esc(name)}</b> below LOA.`;
      toast('Installed into the game.', 'ok');
    } catch (e) { toast(e.message, 'error'); inst.disabled = false; }
  };
  modal({ title: '📦 Mod ready', body, cancel: 'Close', wide: false });
}
