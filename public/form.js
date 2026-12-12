// The Edit tab: a form built from LOA's schemas. Every field shows its help text, enums become drop-downs,
// ids get suggestions, and conditions and effects only show the fields their type uses.
import { S, h, escapeHtml as esc, plain, textId, isLocalizable, suggestions, markDirty, humanise, api, toast, artUrl, bumpArt } from './core.js';
import { checkValue, isNumericType, scriptAttrsFromDoc } from './xsd.js';
import { scriptLine, nodeTitle } from './views.js';

const LONG = new Set(['text', 'description', 'story', 'journalText', 'tooltip', 'resultText', 'failText']);
let dlCount = 0;

/** The schema declaration for a top-level entry. */
export function declFor(entry) {
  const schema = S.schemas?.forRoot(entry.file.root);
  if (!schema) return null;
  const root = schema.root(entry.file.root);
  return root?.type.children.find((c) => c.name === entry.el.nodeName) || null;
}

/** The declaration of a child element under a parent declaration. */
export function childDecl(parentDecl, name) {
  return parentDecl?.type.children.find((c) => c.name === name) || null;
}

/** A form for one element and everything inside it. ctx: { file, readonly, onChange(structural) }. */
export function nodeEditor(el, decl, ctx, depth = 0) {
  const box = h('<div class="node"></div>');
  const render = () => {
    box.innerHTML = '';
    box.appendChild(attrFields(el, decl, ctx, render));
    const kids = h('<div class="kids"></div>');
    for (const c of el.children) kids.appendChild(childBlock(c, el, decl, ctx, render, depth));
    box.appendChild(kids);
    if (!ctx.readonly) box.appendChild(addBar(el, decl, ctx, render));
  };
  render();
  return box;
}

function changed(ctx, structural) {
  if (ctx.file) markDirty(ctx.file);
  ctx.onChange?.(structural);
}

// ---------- attributes ----------

function isScript(el) {
  return el.nodeName === 'Condition' || el.nodeName === 'Effect';
}

/** Which attributes to show: script elements show what their type lists; others show every declared one. */
function visibleAttrs(el, decl) {
  const declared = decl?.type.attrs || [];
  if (!isScript(el)) {
    const names = declared.map((a) => a.name);
    for (const a of el.attributes) if (!names.includes(a.name)) names.push(a.name);
    return names;
  }
  const typeAttr = declared.find((a) => a.name === 'type');
  const doc = typeAttr?.type.enums.find((e) => e.value === el.getAttribute('type'))?.doc || '';
  const listed = scriptAttrsFromDoc(doc, declared.map((a) => a.name)).map((a) => a.name);
  const names = ['type', ...listed];
  for (const a of el.attributes) if (!names.includes(a.name)) names.push(a.name);
  return names;
}

function attrFields(el, decl, ctx, rerender) {
  const wrap = h('<div class="fields"></div>');
  const declared = decl?.type.attrs || [];
  const names = visibleAttrs(el, decl);
  for (const name of names) {
    const a = declared.find((x) => x.name === name) || { name, required: false, doc: decl?.type.anyAttribute ? '' : 'Not in the schema: LOA may ignore it.', type: { base: 'string', enums: [], patterns: [] }, unknown: !decl?.type.anyAttribute };
    wrap.appendChild(attrRow(el, a, ctx, rerender));
  }
  if (!ctx.readonly && isScript(el)) {
    const others = declared.filter((a) => !names.includes(a.name));
    if (others.length) {
      const sel = h(`<select class="add-attr"><option value="">+ field…</option>${others.map((a) => `<option value="${esc(a.name)}" title="${esc(a.doc)}">${esc(a.name)}</option>`).join('')}</select>`);
      sel.onchange = () => { el.setAttribute(sel.value, ''); changed(ctx, true); rerender(); };
      wrap.appendChild(h('<div class="row"><label></label></div>')).appendChild(sel);
    }
  }
  return wrap;
}

function attrRow(el, a, ctx, rerender) {
  const tag = el.nodeName;
  const has = el.hasAttribute(a.name);
  const raw = el.getAttribute(a.name) ?? '';
  const loc = isLocalizable(tag, a.name);
  const tid = textId(raw);
  const value = loc || tid ? plain(raw) : raw;
  const t = a.type;
  const row = h(`<div class="row ${a.unknown ? 'unknown' : ''}">
    <label title="${esc(a.doc)}">${esc(humanise(a.name))}${a.required ? '<span class="req">*</span>' : ''}<small>${esc(a.name)}</small></label>
    <div class="ctl"></div>
  </div>`);
  const ctl = row.querySelector('.ctl');
  let input;
  const enums = t.enums || [];
  if (enums.length && !t.open) {
    input = h(`<select>${a.required && has ? '' : '<option value=""></option>'}${enums.map((e) => `<option value="${esc(e.value)}" title="${esc(e.doc)}">${esc(e.value)}</option>`).join('')}</select>`);
    if (has && !enums.some((e) => e.value === raw)) input.appendChild(h(`<option value="${esc(raw)}">${esc(raw)} (unknown)</option>`));
    input.value = raw;
  } else if (t.base === 'boolean') {
    input = h('<select><option value=""></option><option>true</option><option>false</option></select>');
    input.value = raw;
  } else if (LONG.has(a.name) || value.length > 70) {
    input = h('<textarea rows="3"></textarea>');
    input.value = value;
    autosize(input);
  } else {
    input = h('<input type="text" spellcheck="false">');
    input.value = value;
    const sugg = suggestions(tag, a.name, el);
    for (const e of enums) sugg.set(e.value, e.doc?.slice(0, 60) || '');
    if (sugg.size) {
      const id = 'dl' + dlCount++;
      const dl = h(`<datalist id="${id}">${[...sugg].slice(0, 600).map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</datalist>`);
      ctl.appendChild(dl);
      input.setAttribute('list', id);
    }
    if (isNumericType(t)) input.classList.add('num');
  }
  if (ctx.readonly) input.disabled = true;
  ctl.prepend(input);
  if (tid) ctl.appendChild(h(`<span class="tid" title="Text id for translation. Keep it unique.">${esc(tid)}</span>`));
  const hint = h('<div class="hint"></div>');
  const err = h('<div class="err"></div>');
  ctl.appendChild(err);
  ctl.appendChild(hint);
  const showHint = () => {
    const v = input.value;
    const e = enums.find((x) => x.value === v);
    hint.textContent = e?.doc || '';
    const errs = v === '' ? (a.required ? ['required'] : []) : a.unknown ? [] : checkValue(v, t);
    err.textContent = errs.join('; ');
  };
  showHint();
  const commit = () => {
    const v = input.value;
    if (v === '' && !a.required) el.removeAttribute(a.name);
    else el.setAttribute(a.name, (tid ? `{=${tid}}` : '') + v);
    showHint();
    // a new condition or effect type changes which fields show
    const structural = isScript(el) && a.name === 'type';
    changed(ctx, structural);
    if (structural) rerender();
  };
  input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', commit);
  if (a.name === 'art' && input.tagName === 'INPUT') ctl.appendChild(artPicker(el, input, ctx));
  if (!ctx.readonly && !a.required && has && (a.unknown || isScript(el))) {
    const x = h('<button class="mini ghost" title="Remove this field">✕</button>');
    x.onclick = () => { el.removeAttribute(a.name); changed(ctx, true); rerender(); };
    ctl.appendChild(x);
  }
  return row;
}

// ---------- art ----------

// where new pictures go, by what they are for, and the size LOA draws them at
const ART_DIRS = { Upgrade: 'camp', Attachment: 'attachment', Purpose: 'purpose', Event: 'event', Decision: 'decision', Start: 'start', Artifact: 'artifact', ArtifactType: 'artifact', ArtifactEquipment: 'artifact', Contract: 'contracts' };
const ART_SIZES = { Upgrade: [260, 190], Attachment: [96, 96], Purpose: [96, 96], ArtifactEquipment: [286, 380] };

const artModule = (src) => (src.isLoa ? 'LOA' : src.folder);

function defaultArt(el, src) {
  const dir = ART_DIRS[el.nodeName] || el.nodeName.toLowerCase();
  const name = (el.getAttribute('id') || el.getAttribute('name') || '').split(':').pop().replace(/[^A-Za-z0-9_\-]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'art_' + Date.now();
  return src.isLoa ? `LOA/LoaArt/${dir}/${name}` : `${src.folder}/GUI/Art/${dir}/${name}`;
}

const readBase64 = (file) => new Promise((ok, fail) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
  r.onerror = () => fail(r.error);
  r.readAsDataURL(file);
});

/** Previews of an art path, with a button to save a PNG there. A camp building also gets its under-construction picture. */
function artPicker(el, input, ctx) {
  const src = ctx.file?.source;
  const canEdit = !ctx.readonly && !!src;
  const building = el.nodeName === 'Upgrade';
  const slots = building ? [{ label: 'Built', suffix: '' }, { label: 'Under construction', suffix: '_building' }] : [{ label: 'Picture', suffix: '' }];
  const size = ART_SIZES[el.nodeName];
  const box = h('<div class="artpick"></div>');
  const draw = () => {
    const p = input.value.trim();
    box.innerHTML = '';
    for (const s of slots) {
      const slot = h(`<div class="artslot"><div class="artimg"><span class="muted small">No picture yet</span></div><div class="small">${esc(s.label)}</div></div>`);
      if (p) {
        const img = new Image();
        img.onload = () => { slot.querySelector('.artimg').replaceChildren(img); img.title = `${p + s.suffix}.png, ${img.naturalWidth} x ${img.naturalHeight}`; };
        img.src = artUrl(p + s.suffix);
      }
      if (canEdit) {
        const btn = h('<button class="mini">Choose PNG…</button>');
        const file = h('<input type="file" accept="image/png,.png" hidden>');
        btn.onclick = () => file.click();
        file.onchange = () => file.files[0] && upload(s, file.files[0]);
        slot.append(btn, file);
      }
      box.appendChild(slot);
    }
    const notes = [];
    if (size) notes.push(`${size[0]} x ${size[1]} PNG${building ? 's' : ''}.`);
    if (building) notes.push('The under-construction picture shows while a level is being built: the same path with _building on the end.');
    if (canEdit && !p) notes.push('Choosing a picture fills in the path.');
    if (notes.length) box.appendChild(h(`<div class="hint">${esc(notes.join(' '))}</div>`));
  };
  const upload = async (slot, file) => {
    try {
      let p = input.value.trim();
      const own = p.startsWith(artModule(src) + '/');
      if (p && !own) {
        // the path points at another module's picture: a new one goes into ours
        if (slot.suffix) throw new Error(`The built picture comes from ${p.split('/')[0]}. Choose your own built picture first, then the under-construction one.`);
        p = defaultArt(el, src);
      }
      if (!p) p = defaultArt(el, src);
      const r = await api('saveArt', { folder: src.folder, art: p + slot.suffix, data: await readBase64(file) });
      bumpArt(p + slot.suffix);
      if (input.value.trim() !== p) { input.value = p; input.dispatchEvent(new Event('input')); }
      draw();
      const off = size && (r.width !== size[0] || r.height !== size[1]);
      toast(`Saved ${p + slot.suffix}.png (${r.width} x ${r.height})${off ? `. LOA expects ${size[0]} x ${size[1]}.` : '.'}`, off ? 'warn' : 'ok');
    } catch (e) { toast(e.message, 'error'); }
  };
  input.addEventListener('change', draw);
  draw();
  return box;
}

export function autosize(ta) {
  const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(400, ta.scrollHeight + 2) + 'px'; };
  ta.addEventListener('input', fit);
  requestAnimationFrame(fit);
}

// ---------- children ----------

function childBlock(c, parent, decl, ctx, rerender, depth) {
  const cd = childDecl(decl, c.nodeName);
  const summary = isScript(c) ? scriptLine(c) : `<b>${esc(c.nodeName)}</b> <span class="muted">${esc(nodeTitle(c))}</span>`;
  const d = h(`<details class="child ${cd ? '' : 'unknown'}" ${depth < 1 && !isScript(c) ? 'open' : ''}>
    <summary><span class="sum">${summary}</span><span class="tools"></span></summary>
  </details>`);
  if (!cd) d.querySelector('.sum').insertAdjacentHTML('beforeend', ' <span class="err">not allowed here</span>');
  if (isScript(c) && !c.getAttribute('type')) d.open = true;
  const tools = d.querySelector('.tools');
  if (!ctx.readonly) {
    const btn = (label, title, fn) => {
      const b = h(`<button class="mini ghost" title="${title}">${label}</button>`);
      b.onclick = (ev) => { ev.preventDefault(); ev.stopPropagation(); fn(); changed(ctx, true); rerender(); };
      tools.appendChild(b);
    };
    btn('↑', 'Move up', () => { const p = prevEl(c); if (p) parent.insertBefore(c, p); });
    btn('↓', 'Move down', () => { const n = nextEl(c); if (n) parent.insertBefore(n, c); });
    btn('⧉', 'Duplicate', () => {
      const copy = c.cloneNode(true);
      if (copy.getAttribute('id') && !copy.getAttribute('id').includes(':')) copy.setAttribute('id', copy.getAttribute('id') + '_copy');
      stripTextIds(copy);
      parent.insertBefore(copy, c.nextSibling);
    });
    btn('🗑', 'Delete', () => { if (confirm(`Delete this ${c.nodeName}?`)) parent.removeChild(c); });
  }
  let body = null;
  const open = () => {
    if (body) return;
    body = nodeEditor(c, cd, { ...ctx, onChange: (s) => { ctx.onChange?.(s); refreshSummary(); } }, depth + 1);
    d.appendChild(body);
  };
  const refreshSummary = () => {
    d.querySelector('.sum').innerHTML = isScript(c) ? scriptLine(c) : `<b>${esc(c.nodeName)}</b> <span class="muted">${esc(nodeTitle(c))}</span>`;
  };
  if (d.open) open();
  d.addEventListener('toggle', () => d.open && open());
  return d;
}

const prevEl = (n) => n.previousElementSibling;
const nextEl = (n) => n.nextElementSibling;

/** Copies get new text ids when saved. */
export function stripTextIds(el) {
  for (const n of [el, ...el.querySelectorAll('*')]) for (const a of [...n.attributes]) if (a.value.startsWith('{=')) n.setAttribute(a.name, plain(a.value));
}

function addBar(el, decl, ctx, rerender) {
  const bar = h('<div class="addbar"></div>');
  const allowed = (decl?.type.children || []).filter((c) => [...el.children].filter((x) => x.nodeName === c.name).length < c.max);
  for (const c of allowed) {
    const b = h(`<button class="mini" title="${esc(c.doc || '')}">+ ${esc(friendlyTag(c.name))}</button>`);
    b.onclick = () => {
      const n = newElement(el.ownerDocument, c);
      insertOrdered(el, n, decl);
      changed(ctx, true);
      rerender();
    };
    bar.appendChild(b);
  }
  return bar;
}

export function friendlyTag(tag) {
  return { ShowIf: 'Show if', ValidIf: 'Valid if', OnFailure: 'On failure', OnStart: 'On start', OnSuccess: 'On success', OnExpire: 'On expire', OnFail: 'On fail', SaveScope: 'Character' }[tag] || tag;
}

/** A new element with its required attributes filled in. */
export function newElement(doc, cdecl, attrs = {}) {
  const n = doc.createElement(cdecl.name);
  for (const a of cdecl.type.attrs) {
    if (!a.required || a.name in attrs) continue;
    const e = a.type.enums;
    n.setAttribute(a.name, a.default ?? (a.name === 'type' ? '' : e.length ? e[0].value : ''));
  }
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
}

/** Puts a child where the schema's sequence wants it. */
export function insertOrdered(parent, node, decl) {
  const order = (name) => decl?.type.children.find((c) => c.name === name)?.order ?? 9999;
  if (!decl?.type.ordered) { parent.appendChild(node); return node; }
  const o = order(node.nodeName);
  const after = [...parent.children].find((c) => order(c.nodeName) > o);
  parent.insertBefore(node, after || null);
  return node;
}
