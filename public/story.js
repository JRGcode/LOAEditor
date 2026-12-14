// The Story builder: make and edit narrative chains without touching XML.
// A story is a chain: how it starts, the characters it keeps, and stages linked by what happens next.
import { S, h, escapeHtml as esc, plain, textId, markDirty, buildIndex, lookup, activeSource, targetFile, freshId, humanise, settlementName, placeLabel, toast, idLink, entriesOfList, artUrl } from './core.js';
import { slug } from './xml.js';
import { chainGraph, OBJECTIVE, objectiveSummary, richText } from './views.js';
import { nodeEditor, declFor, childDecl, autosize, insertOrdered, newElement, stripTextIds } from './form.js';
import { chainProblems } from './checks.js';
import { modal } from './dialogs.js';

const selected = new Map(); // chain id → selected stage id
const PICKS = [
  ['companion', 'one of the player\'s companions'],
  ['party_companion', 'a companion in the player\'s party'],
  ['wanderer_here', 'a wanderer in the town the player is in'],
  ['notable_here', 'a notable of the settlement the player is in'],
  ['lord_here', 'a lord in the settlement the player is in'],
  ['random_lord', 'any lord in the world'],
  ['random_notable', 'any notable in the world'],
];

// ---------- small building blocks ----------

function field(label, control, help) {
  const f = h(`<label class="f"><span class="fl">${label}</span></label>`);
  f.appendChild(control);
  if (help) f.appendChild(h(`<small>${help}</small>`));
  return f;
}

/** An input bound to an attribute; keeps the text id ({=...}) if it has one. */
function textInput(el, attr, onChange, opts = {}) {
  const tid = textId(el.getAttribute(attr));
  const inp = opts.multiline ? h(`<textarea rows="${opts.rows || 3}"></textarea>`) : h('<input type="text">');
  inp.value = plain(el.getAttribute(attr) || '');
  if (opts.placeholder) inp.placeholder = opts.placeholder;
  inp.addEventListener('input', () => {
    const v = inp.value;
    if (!v) el.removeAttribute(attr);
    else el.setAttribute(attr, (tid ? `{=${tid}}` : '') + v);
    onChange(false);
  });
  if (opts.multiline) autosize(inp);
  return inp;
}

function numInput(el, attr, onChange, placeholder = '') {
  const inp = h(`<input type="number" min="0" class="num" placeholder="${esc(placeholder)}">`);
  inp.value = el.getAttribute(attr) || '';
  inp.addEventListener('input', () => {
    if (inp.value === '') el.removeAttribute(attr);
    else el.setAttribute(attr, inp.value);
    onChange(false);
  });
  inp.addEventListener('change', () => onChange(true));
  return inp;
}

function button(label, cls, fn, title = '') {
  const b = h(`<button class="${cls}" title="${esc(title)}">${label}</button>`);
  b.addEventListener('click', (e) => { e.preventDefault(); fn(e); });
  return b;
}

const kids = (el, tag) => [...el.children].filter((c) => c.nodeName === tag);
/** The <Companion> elements of a start, by its id: the heroes a new game begun with it already has. */
const startCompanions = (startId) => { const st = startId && lookup(startId); return st ? kids(st.el, 'Companion') : []; };
const kid = (el, tag) => kids(el, tag)[0] || null;

function ensureChild(parent, tag, decl, atStart) {
  let c = kid(parent, tag);
  if (c) return c;
  c = parent.ownerDocument.createElement(tag);
  if (atStart) parent.insertBefore(c, parent.firstElementChild);
  else insertOrdered(parent, c, decl);
  return c;
}

// ---------- the builder ----------

/** ctx: { goto(id, tab), refresh(), newPack() } */
export function storyBuilder(entry, ctx) {
  const root = h('<div class="story-builder"></div>');
  const chain = entry.el;
  const doc = chain.ownerDocument;
  const decl = declFor(entry);
  const stageDecl = childDecl(decl, 'Stage');
  const readonly = entry.source.readonly;
  const packId = entry.source.packId;
  const local = entry.id.split(':')[1] || 'story';

  const dirty = (structural) => {
    markDirty(entry.file);
    if (structural) render();
    else updateChecks();
  };

  const stageEls = () => kids(chain, 'Stage');
  const stageById = (id) => stageEls().find((s) => s.getAttribute('id') === id);
  const sel = () => {
    const id = selected.get(entry.id);
    return stageById(id) || stageEls()[0] || null;
  };

  let checksBox;
  function updateChecks() {
    if (!checksBox) return;
    const probs = chainProblems(chain);
    checksBox.innerHTML = probs.length
      ? `<div class="gsec-h">Story checklist</div><ul>${probs.map((p) => `<li class="${p.level}" ${p.stage ? `data-stage="${esc(p.stage)}"` : ''}>${p.level === 'error' ? '⛔' : p.level === 'warn' ? '⚠️' : 'ℹ️'} ${esc(p.msg)}</li>`).join('')}</ul>`
      : '<div class="ok">✅ The story passes the guide\'s checklist: every stage has a time limit, every path reaches an ending.</div>';
  }

  function render() {
    root.innerHTML = '';
    if (readonly) root.appendChild(readonlyBanner(entry, ctx));
    checksBox = h('<div class="checklist"></div>');
    checksBox.addEventListener('click', (e) => {
      const li = e.target.closest('[data-stage]');
      if (li) { selected.set(entry.id, li.dataset.stage); render(); }
    });
    root.appendChild(checksBox);
    updateChecks();
    const cols = h('<div class="sb-cols"></div>');
    const left = h('<div class="sb-left"></div>');
    const right = h('<div class="sb-right"></div>');
    cols.append(left, right);
    root.appendChild(cols);
    left.appendChild(storyCard());
    left.appendChild(startsCard());
    left.appendChild(charactersCard());
    right.appendChild(mapCard());
    const st = sel();
    if (st) right.appendChild(stageEditor(st));
    if (readonly) for (const i of root.querySelectorAll('input, textarea, select, button:not(.keep)')) i.disabled = true;
  }

  // ----- the story itself -----

  function storyCard() {
    const card = h('<section class="card"><h3>📜 The story</h3></section>');
    card.appendChild(field('Title', textInput(chain, 'journalTitle', dirty, { placeholder: 'The Lost Heir' }), 'Shown on the camp screen\'s Stories tab.'));
    card.appendChild(field('Summary', textInput(chain, 'journalText', dirty, { multiline: true, placeholder: 'One or two sentences about what this story is about.' }), 'Shown under the title while the story runs.'));
    const rep = h('<input type="checkbox">');
    rep.checked = chain.getAttribute('repeatable') === 'true';
    rep.onchange = () => { if (rep.checked) chain.setAttribute('repeatable', 'true'); else chain.removeAttribute('repeatable'); dirty(false); };
    const cal = h('<input type="checkbox">');
    cal.checked = chain.getAttribute('setting') === 'calradia';
    cal.onchange = () => { if (cal.checked) chain.setAttribute('setting', 'calradia'); else chain.removeAttribute('setting'); dirty(false); };
    const opts = h('<div class="checks"></div>');
    const l1 = h('<label class="cb"></label>'); l1.append(rep, ' Can run more than once');
    const l2 = h('<label class="cb"></label>'); l2.append(cal, ' Needs the Calradia map (it names real towns)');
    opts.append(l1, l2);
    card.appendChild(opts);
    card.appendChild(h(`<div class="muted small">Id <code>${esc(entry.id)}</code> · file <code>${esc(entry.file.path)}</code> · test in game with <code>loa.start_chain ${esc(entry.id)}</code></div>`));
    return card;
  }

  // ----- how it starts -----

  function startsCard() {
    const card = h('<section class="card"><h3>🚪 How it starts</h3></section>');
    const list = h('<ul class="plain"></ul>');
    for (const en of kids(chain, 'Entry')) {
      const t = en.getAttribute('type');
      let what;
      if (t === 'decision') what = `The player takes the decision ${idLink(en.getAttribute('decision') || '?')}`;
      else if (t === 'event_option') what = `The player picks <b>${esc(en.getAttribute('option') || '?')}</b> in ${idLink(en.getAttribute('event') || '?')}`;
      else what = `A new game begins with the start ${idLink(en.getAttribute('start') || '?')}`;
      const li = h(`<li><span>${what}</span></li>`);
      li.appendChild(button('✕', 'mini ghost', () => { chain.removeChild(en); dirty(true); }, 'Remove'));
      list.appendChild(li);
    }
    for (const u of (S.usedBy.get(entry.id) || []).filter((u) => u.entry.el !== chain)) {
      list.appendChild(h(`<li><span>${esc(humanise(u.entry.kind.split('/')[1]))} ${idLink(u.entry.id)} starts it (${esc(u.el.nodeName)})</span></li>`));
    }
    if (!list.children.length) list.appendChild(h('<li class="muted">Nothing starts it yet.</li>'));
    card.appendChild(list);
    const bar = h('<div class="btnrow"></div>');
    bar.appendChild(button('+ A decision on the camp screen', 'mini', () => newStartingDecision()));
    bar.appendChild(button('+ An option in an event', 'mini', () => startFromEventOption()));
    if (entriesOfList('Starts/Start').length) bar.appendChild(button('+ A new-game start', 'mini', () => startFromStart()));
    card.appendChild(bar);
    return card;
  }

  function addEntry(attrs) {
    const en = doc.createElement('Entry');
    for (const [k, v] of Object.entries(attrs)) en.setAttribute(k, v);
    insertOrdered(chain, en, decl);
    dirty(true);
  }

  function newStartingDecision() {
    const src = entry.source;
    const body = h(`<div class="form">
      <label class="f"><span class="fl">Decision title</span><input name="title" value="Look into ${esc(plain(chain.getAttribute('journalTitle')) || 'the rumour')}"></label>
      <label class="f"><span class="fl">Text</span><textarea name="text" rows="3">${esc(plain(chain.getAttribute('journalText')) || '')}</textarea></label>
      <label class="f"><span class="fl">Can be taken again after (days)</span><input name="cd" type="number" value="30"></label>
      <p class="muted small">It shows on the Decisions tab while the story is not running and has not run.</p>
    </div>`);
    modal({ title: 'A decision that starts the story', body, ok: 'Create decision', onOk: () => {
      const f = targetFile(src, 'Decisions');
      const id = freshId(packId, local + '_start');
      const d = f.doc.createElement('Decision');
      d.setAttribute('id', id);
      d.setAttribute('cooldownDays', body.querySelector('[name=cd]').value || '30');
      if (chain.getAttribute('setting')) d.setAttribute('setting', chain.getAttribute('setting'));
      d.setAttribute('category', 'Stories');
      d.setAttribute('title', body.querySelector('[name=title]').value);
      d.setAttribute('text', body.querySelector('[name=text]').value);
      d.innerHTML = '';
      const showIf = f.doc.createElement('ShowIf');
      for (const type of ['chain_active', 'chain_ended']) {
        const not = f.doc.createElement('Not');
        const c = f.doc.createElement('Condition');
        c.setAttribute('type', type);
        c.setAttribute('chain', entry.id);
        not.appendChild(c);
        showIf.appendChild(not);
      }
      d.appendChild(showIf);
      f.doc.documentElement.appendChild(d);
      markDirty(f);
      buildIndex();
      addEntry({ type: 'decision', decision: id });
      toast('Decision added. Edit it under Decisions.');
      return true;
    } });
  }

  function startFromEventOption() {
    const events = S.entries.filter((e) => e.list === 'Events/Event' && e.id);
    const body = h(`<div class="form">
      <label class="f"><span class="fl">Event</span><select name="ev">${events.map((e) => `<option value="${esc(e.id)}">${esc(e.label)} (${esc(e.id)})</option>`).join('')}</select></label>
      <label class="f"><span class="fl">Option</span><select name="opt"></select></label>
    </div>`);
    const evSel = body.querySelector('[name=ev]');
    const optSel = body.querySelector('[name=opt]');
    const fill = () => {
      const e = lookup(evSel.value);
      optSel.innerHTML = e ? [...e.el.querySelectorAll(':scope > Option')].map((o) => `<option value="${esc(o.getAttribute('id'))}">${esc(o.getAttribute('id'))}: ${esc(plain(o.getAttribute('text')))}</option>`).join('') : '';
    };
    evSel.onchange = fill;
    fill();
    modal({ title: 'Start when the player picks an option', body, ok: 'Add', onOk: () => { addEntry({ type: 'event_option', event: evSel.value, option: optSel.value }); return true; } });
  }

  function startFromStart() {
    const starts = entriesOfList('Starts/Start');
    const body = h(`<div class="form"><label class="f"><span class="fl">Start</span><select name="st">${starts.map((e) => `<option value="${esc(e.id)}">${esc(e.label)}</option>`).join('')}</select></label>
      <p class="muted small">A start's companions come with it: each becomes a character of the story, under the name the start gives it.</p></div>`);
    modal({ title: 'Start with a new game', body, ok: 'Add', onOk: () => {
      const id = body.querySelector('select').value;
      addEntry({ type: 'start', start: id });
      const added = [];
      for (const c of startCompanions(id)) {
        const name = c.getAttribute('scope');
        if (!name || chain.querySelector(`:scope > SaveScope[name="${name}"]`)) continue;
        const sc = doc.createElement('SaveScope');
        sc.setAttribute('name', name);
        sc.setAttribute('pick', 'party_companion');
        insertOrdered(chain, sc, decl);
        added.push(plain(c.getAttribute('name')) || name);
      }
      if (added.length) { dirty(true); toast(`Added the start's companion${added.length > 1 ? 's' : ''} ${added.join(', ')} as characters.`); }
      return true;
    } });
  }

  /** The start companions that fill this scope: from every start that starts the story. */
  function companionsFor(scopeName) {
    const out = [];
    for (const en of kids(chain, 'Entry')) {
      if (en.getAttribute('type') !== 'start') continue;
      for (const c of startCompanions(en.getAttribute('start'))) if (c.getAttribute('scope') === scopeName) out.push({ start: en.getAttribute('start'), el: c });
    }
    return out;
  }

  // ----- characters -----

  function charactersCard() {
    const card = h('<section class="card"><h3>👥 Characters</h3><p class="muted small">Picked when the story starts and kept to its end. Text can name them as {NAME}; "talk to" objectives and effects can use them.</p></section>');
    const scopeDecl = childDecl(decl, 'SaveScope');
    for (const sc of kids(chain, 'SaveScope')) {
      const row = h('<div class="scope-row"></div>');
      const name = h('<input type="text" class="short" pattern="[a-z][a-z0-9_]*">');
      name.value = sc.getAttribute('name') || '';
      name.onchange = () => {
        const old = sc.getAttribute('name');
        const v = slug(name.value);
        if (!v) return;
        sc.setAttribute('name', v);
        for (const o of chain.querySelectorAll(`[scope="${old}"]`)) o.setAttribute('scope', v);
        dirty(true);
      };
      const pick = h(`<select>${PICKS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('')}<option value="">a fixed place (settlement)</option></select>`);
      pick.value = sc.getAttribute('pick') || '';
      pick.onchange = () => {
        if (pick.value) { sc.setAttribute('pick', pick.value); sc.removeAttribute('settlement'); } else { sc.removeAttribute('pick'); sc.setAttribute('settlement', ''); }
        dirty(true);
      };
      row.append(h(`<span class="var">{${esc((sc.getAttribute('name') || '').toUpperCase())}}</span>`), name, h('<span>is</span>'), pick);
      if (!sc.getAttribute('pick')) row.appendChild(settlementPicker(sc, 'settlement', dirty, false));
      row.appendChild(button('✕', 'mini ghost', () => { chain.removeChild(sc); dirty(true); }, 'Remove character'));
      card.appendChild(row);
      for (const c of companionsFor(sc.getAttribute('name'))) {
        card.appendChild(h(`<p class="muted small">🧭 Begun with the start ${idLink(c.start)}, this is its companion <b>${esc(plain(c.el.getAttribute('name')) || c.el.getAttribute('scope'))}</b>; started any other way, the pick above chooses.</p>`));
      }
      const conds = h(`<details class="sub"><summary>Only someone who… ${sc.children.length ? `(${sc.children.length} condition${sc.children.length > 1 ? 's' : ''})` : ''}</summary></details>`);
      conds.appendChild(nodeEditor(sc, scopeDecl, { file: entry.file, readonly, onChange: (s) => dirty(false) }));
      card.appendChild(conds);
    }
    card.appendChild(button('+ Character', 'mini', () => {
      const n = kids(chain, 'SaveScope').length + 1;
      const sc = doc.createElement('SaveScope');
      sc.setAttribute('name', n === 1 ? 'contact' : `person${n}`);
      sc.setAttribute('pick', 'random_notable');
      insertOrdered(chain, sc, decl);
      dirty(true);
    }));
    return card;
  }

  // ----- story map -----

  function mapCard() {
    const card = h('<section class="card"><h3>🗺️ Story map <span class="muted small">click a stage to edit it</span></h3></section>');
    const st = sel();
    const wrap = h(`<div class="graph-wrap">${chainGraph(chain, st?.getAttribute('id'))}</div>`);
    wrap.addEventListener('click', (e) => {
      const g = e.target.closest('[data-stage]');
      if (g) { selected.set(entry.id, g.dataset.stage); render(); }
    });
    card.appendChild(wrap);
    const bar = h('<div class="btnrow"></div>');
    bar.appendChild(button('+ Stage', 'mini', () => { const s = addStage(false, st); select(s); }));
    bar.appendChild(button('+ Ending', 'mini', () => { const s = addStage(true); select(s); }));
    card.appendChild(bar);
    return card;
  }

  const select = (st) => { selected.set(entry.id, st.getAttribute('id')); dirty(true); };

  function uniqueStageId(base) {
    let id = slug(base) || 'stage';
    let n = 2;
    while (stageById(id)) id = `${slug(base)}_${n++}`;
    return id;
  }

  /** A new stage: a waiting stage after `after`, or an ending at the end. */
  function addStage(ending, after) {
    const st = doc.createElement('Stage');
    st.setAttribute('id', uniqueStageId(ending ? 'ending' : 'stage'));
    if (ending) {
      st.setAttribute('text', '');
      const on = doc.createElement('OnStart');
      const flag = doc.createElement('Effect');
      flag.setAttribute('type', 'set_flag');
      flag.setAttribute('flag', `${packId}:${local}_${st.getAttribute('id')}`);
      on.appendChild(flag);
      st.appendChild(on);
      chain.appendChild(st);
    } else {
      st.setAttribute('days', '30');
      st.setAttribute('text', '');
      const o = doc.createElement('Objective');
      o.setAttribute('type', 'travel_to');
      o.setAttribute('settlement', '');
      st.appendChild(o);
      // after the given stage, or before the first ending
      const ref = after ? after.nextElementSibling : stageEls().find((s) => !kid(s, 'Objective'));
      chain.insertBefore(st, ref || null);
    }
    markDirty(entry.file);
    return st;
  }

  /** A drop-down of stages for "what happens next", with options to make a new one. */
  function nextSelect(current, exclude, emptyLabel, onPick) {
    const s = h('<select class="next"></select>');
    s.appendChild(h(`<option value="">${esc(emptyLabel)}</option>`));
    for (const st of stageEls()) {
      const id = st.getAttribute('id');
      if (id === exclude) continue;
      s.appendChild(h(`<option value="${esc(id)}">${esc(id)} · ${esc(objectiveSummary(kid(st, 'Objective')))}</option>`));
    }
    s.appendChild(h('<option value="__stage">+ a new stage…</option>'));
    s.appendChild(h('<option value="__ending">+ a new ending…</option>'));
    s.value = current || '';
    s.onchange = () => {
      let v = s.value;
      if (v === '__stage' || v === '__ending') v = addStage(v === '__ending', stageById(exclude)).getAttribute('id');
      onPick(v);
    };
    return s;
  }

  // ----- one stage -----

  function stageEditor(st) {
    const id = st.getAttribute('id');
    const obj = kid(st, 'Objective');
    const isFirst = stageEls()[0] === st;
    const card = h(`<section class="card stage-editor ${obj ? '' : 'ending'}"><h3>${obj ? '🎯 Stage' : '🏁 Ending'} <code>${esc(id)}</code>${isFirst ? ' <span class="chip">first stage</span>' : ''}</h3></section>`);
    const top = h('<div class="btnrow right"></div>');
    if (!isFirst) top.appendChild(button('Make first', 'mini ghost', () => { chain.insertBefore(st, stageEls()[0]); dirty(true); }, 'The story starts at the first stage'));
    top.appendChild(button('Delete stage', 'mini danger', () => deleteStage(st)));
    card.appendChild(top);

    const idIn = h('<input type="text" class="short">');
    idIn.value = id;
    idIn.onchange = () => renameStage(st, idIn.value);
    card.appendChild(field('Stage name', idIn, 'Lower case and underscores. Other stages point at this name.'));
    card.appendChild(field(obj ? 'Journal text' : 'How the story ends', textInput(st, 'text', dirty, { multiline: true, rows: 3, placeholder: obj ? 'What the player reads on the Stories tab during this stage.' : 'The outcome, written for the journal.' })));

    // what the player has to do
    const types = h('<div class="obj-types"></div>');
    for (const [t, o] of Object.entries(OBJECTIVE)) {
      const b = button(`${o.icon} ${o.label}`, `objtype ${obj?.getAttribute('type') === t ? 'on' : ''}`, () => setObjective(st, t));
      types.appendChild(b);
    }
    types.appendChild(button('🏁 Ending', `objtype ${obj ? '' : 'on'}`, () => setObjective(st, null)));
    card.appendChild(field('What happens in this stage', types));
    if (kids(st, 'Objective').length > 1) card.appendChild(h('<p class="warn">This stage has more than one objective. The builder edits the first; the others are on the Edit tab.</p>'));

    if (obj) {
      card.appendChild(objectiveFields(st, obj));
      card.appendChild(exitsFields(st, obj));
    }
    card.appendChild(effectsBlock(st, obj));
    return card;
  }

  function setObjective(st, type) {
    const obj = kid(st, 'Objective');
    if (!type) {
      if (!obj) return;
      const exits = [...st.children].filter((c) => c.nodeName !== 'OnStart');
      if (exits.length > 1 && !confirm('Make this an ending? Its objective and where it leads are removed.')) return;
      for (const c of exits) st.removeChild(c);
      st.removeAttribute('days');
    } else if (!obj) {
      const o = doc.createElement('Objective');
      o.setAttribute('type', type);
      insertOrdered(st, o, stageDecl);
      if (!st.getAttribute('days') && type !== 'wait') st.setAttribute('days', '30');
    } else {
      obj.setAttribute('type', type);
      // keep only what the new type uses
      const keep = { travel_to: ['settlement', 'event'], talk_to: ['scope', 'event'], defeat_party: ['spawn', 'tier'], event: ['event', 'days'], condition: [], wait: ['days'] }[type];
      for (const a of [...obj.attributes]) if (!['type', 'text', ...keep].includes(a.name)) obj.removeAttribute(a.name);
      if (type !== 'condition') for (const c of [...obj.children]) obj.removeChild(c);
      if (type === 'wait' && !obj.getAttribute('days')) obj.setAttribute('days', '3');
    }
    dirty(true);
  }

  function renameStage(st, value) {
    const old = st.getAttribute('id');
    const v = slug(value);
    if (!v || v === old) return;
    if (!/^[a-z]/.test(v)) { toast('A stage name starts with a letter.', 'error'); return; }
    if (stageById(v)) { toast(`There is already a stage called ${v}.`, 'error'); return; }
    st.setAttribute('id', v);
    for (const c of chain.querySelectorAll('[next]')) if (c.getAttribute('next') === old) c.setAttribute('next', v);
    selected.set(entry.id, v);
    dirty(true);
  }

  function deleteStage(st) {
    const id = st.getAttribute('id');
    if (!confirm(`Delete the stage ${id}? Links to it are removed too.`)) return;
    for (const c of [...chain.querySelectorAll('[next]')]) {
      if (c.getAttribute('next') !== id) continue;
      if (c.nodeName === 'Branch' || !c.children.length) c.parentNode.removeChild(c);
      else c.removeAttribute('next');
    }
    chain.removeChild(st);
    selected.delete(entry.id);
    dirty(true);
  }

  // ----- objective -----

  function objectiveFields(st, obj) {
    const type = obj.getAttribute('type');
    const box = h('<div class="objective"></div>');
    const line = textInput(obj, 'text', dirty, { placeholder: { travel_to: 'Go to Varcheg', talk_to: 'Speak with {CONTACT}', defeat_party: 'Defeat the Grey Wolves', event: 'Read the letter', wait: 'Wait for word', condition: 'Gather 2000 gold' }[type] });
    box.appendChild(field('Objective line', line, 'The short line the Stories tab shows for this stage.'));
    if (type === 'travel_to') {
      const picker = settlementPicker(obj, 'settlement', dirty, true);
      // Fill in "Go to <place>" while the line is still empty or the automatic one.
      picker.addEventListener('change', (ev) => {
        const cur = plain(obj.getAttribute('text') || '');
        if (cur && !/^Go to (\.\.\.|…)$/.test(cur) && !(S.raw?.game?.settlements || []).some((s) => cur === `Go to ${s.name}`) && !/^Go to \{[A-Z_]+\}$/.test(cur)) return;
        const v = ev.target.value;
        if (!v) return;
        const name = settlementName(v) || `{${v.toUpperCase()}}`;
        const tid = textId(obj.getAttribute('text'));
        obj.setAttribute('text', (tid ? `{=${tid}}` : '') + `Go to ${name}`);
        line.value = `Go to ${name}`;
      }, true);
      box.appendChild(field('Where', picker, 'A town or castle, or a character\'s place from Characters.'));
      box.appendChild(sceneBlock(st, obj, false));
    } else if (type === 'talk_to') {
      const scopes = kids(chain, 'SaveScope');
      if (!scopes.length) {
        box.appendChild(h('<p class="warn">Add a character under Characters first: "talk to" needs someone to talk to.</p>'));
      } else {
        const s = h(`<select><option value=""></option>${scopes.map((sc) => `<option value="${esc(sc.getAttribute('name'))}">{${esc(sc.getAttribute('name').toUpperCase())}}</option>`).join('')}</select>`);
        s.value = obj.getAttribute('scope') || '';
        s.onchange = () => { obj.setAttribute('scope', s.value); dirty(true); };
        box.appendChild(field('Who', s));
      }
      box.appendChild(sceneBlock(st, obj, true));
    } else if (type === 'defeat_party') {
      box.appendChild(field('Which party', spawnPicker(obj), 'It is put on the map near the player when the stage starts.'));
      const tier = numInput(obj, 'tier', dirty, 'auto');
      box.appendChild(field('Tier', tier, 'Optional: how strong the party is.'));
    } else if (type === 'event') {
      box.appendChild(sceneBlock(st, obj, true));
      box.appendChild(field('Delay (days)', numInput(obj, 'days', dirty, '0'), 'Days before the scene shows. 0 shows it at once.'));
    } else if (type === 'wait') {
      box.appendChild(field('Days to wait', numInput(obj, 'days', dirty)));
    } else if (type === 'condition') {
      const objDecl = childDecl(stageDecl, 'Objective');
      box.appendChild(h('<p class="muted small">Done as soon as all the conditions below hold (checked each hour).</p>'));
      box.appendChild(nodeEditor(obj, objDecl, { file: entry.file, readonly, onChange: () => dirty(false) }));
    }
    return box;
  }

  function exitsFields(st, obj) {
    const box = h('<div class="exits-ed"><div class="gsec-h">What happens next</div></div>');
    const id = st.getAttribute('id');
    const setExit = (tag, next) => {
      let ex = kid(st, tag);
      if (!next) {
        if (ex && !ex.children.length) st.removeChild(ex);
        else if (ex) ex.removeAttribute('next');
      } else {
        ex ||= insertOrdered(st, doc.createElement(tag), stageDecl);
        ex.setAttribute('next', next);
      }
      dirty(true);
    };
    const hasBranches = kids(st, 'Branch').length > 0;
    box.appendChild(field(hasBranches ? 'When done (an option with no branch)' : 'When the objective is done, go to', nextSelect(kid(st, 'OnSuccess')?.getAttribute('next'), id, '(the story ends with no outcome)', (v) => setExit('OnSuccess', v))));
    const days = numInput(st, 'days', dirty, 'never');
    box.appendChild(field('Time limit (days)', days, 'Give every stage that waits on the player a time limit, so a forgotten story ends.'));
    if (Number(st.getAttribute('days')) > 0 || kid(st, 'OnExpire')) {
      box.appendChild(field('If time runs out, go to', nextSelect(kid(st, 'OnExpire')?.getAttribute('next'), id, '(the story ends with no outcome)', (v) => setExit('OnExpire', v))));
    }
    if (obj.getAttribute('type') === 'defeat_party' || kid(st, 'OnFail')) {
      box.appendChild(field('If the player loses, go to', nextSelect(kid(st, 'OnFail')?.getAttribute('next'), id, '(nothing: the stage goes on)', (v) => setExit('OnFail', v))));
    }
    return box;
  }

  // ----- effects -----

  function effectsBlock(st, obj) {
    const box = h(`<div class="effects-ed"><div class="gsec-h">${obj ? 'When this stage starts' : 'Rewards and results'}</div></div>`);
    const onStart = kid(st, 'OnStart');
    if (onStart && onStart.children.length) {
      box.appendChild(nodeEditor(onStart, childDecl(stageDecl, 'OnStart'), { file: entry.file, readonly, onChange: (s) => dirty(false) }));
    } else box.appendChild(h(`<p class="muted small">${obj ? 'Nothing happens when it starts.' : 'No rewards yet.'}</p>`));
    const quick = [
      ['💰 Gold', 'add_gold', { value: '500' }],
      ['⭐ Prestige', 'add_prestige', { value: '10' }],
      ['🧠 Trait XP', 'add_trait_xp', { trait: 'honor', value: '50' }],
      ['🗡️ Artifact', 'give_artifact', { artifact: '' }],
      ['🛡️ Gear', 'give_gear', { gear: 'any', tier: '3' }],
      ['🚩 Flag', 'set_flag', { flag: `${packId}:${local}_${st.getAttribute('id')}` }],
      ['🎬 Scene', 'start_event', { event: '', days: '1' }],
      ['🐺 Spawn party', 'spawn_party', { spawn: '' }],
      ['➕ Modifier', 'add_modifier', { stat: 'party_morale', value: '5', days: '10' }],
    ];
    const bar = h('<div class="btnrow"></div>');
    for (const [label, type, attrs] of quick) {
      bar.appendChild(button(label, 'mini', () => {
        const on = ensureChild(st, 'OnStart', stageDecl, true);
        const e = doc.createElement('Effect');
        e.setAttribute('type', type);
        for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
        on.appendChild(e);
        dirty(true);
      }, `Add a ${type} effect`));
    }
    box.appendChild(bar);
    return box;
  }

  // ----- pickers -----

  function settlementPicker(el, attr, onChange, withScopes) {
    const g = S.raw?.game;
    const cur = el.getAttribute(attr) || '';
    if (!g?.settlements?.length) {
      const inp = h('<input type="text" placeholder="town:town_S1">');
      inp.value = cur;
      inp.oninput = () => { el.setAttribute(attr, inp.value); onChange(false); };
      return inp;
    }
    const s = h('<select class="settlement"><option value="">choose a place…</option></select>');
    if (withScopes) {
      const scopes = kids(chain, 'SaveScope');
      if (scopes.length) {
        const og = h('<optgroup label="Where a character is"></optgroup>');
        for (const sc of scopes) og.appendChild(h(`<option value="${esc(sc.getAttribute('name'))}">{${esc(sc.getAttribute('name').toUpperCase())}}</option>`));
        s.appendChild(og);
      }
    }
    // one group of towns and castles per culture, then that culture's villages
    const groups = new Map();
    const dlcCultures = new Set((g.cultures || []).filter((c) => c.dlc).map((c) => c.id));
    for (const x of g.settlements) {
      if (x.kind === 'hideout') continue;
      const culture = x.culture || 'other';
      const name = (g.cultures || []).find((c) => c.id === culture)?.name || humanise(culture);
      const label = `${name}${dlcCultures.has(culture) ? ' (War Sails)' : ''}${x.kind === 'village' ? ' villages' : ''}`;
      const key = `${name}\u0000${x.kind === 'village' ? 1 : 0}`;
      if (!groups.has(key)) groups.set(key, { label, list: [] });
      groups.get(key).list.push(x);
    }
    for (const [, { label, list }] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
      const og = h(`<optgroup label="${esc(label)}"></optgroup>`);
      for (const x of list.sort((a, b) => a.name.localeCompare(b.name))) og.appendChild(h(`<option value="${x.kind}:${esc(x.id)}">${esc(placeLabel(x))}</option>`));
      s.appendChild(og);
    }
    if (cur && ![...s.options].some((o) => o.value === cur)) s.appendChild(h(`<option value="${esc(cur)}">${esc(cur)}</option>`));
    s.value = cur;
    s.onchange = () => { el.setAttribute(attr, s.value); onChange(true); };
    return s;
  }

  function spawnPicker(obj) {
    const wrap = h('<div class="inline"></div>');
    const spawns = entriesOfList('Spawns/Spawn');
    const s = h(`<select><option value="">choose a party…</option>${spawns.map((e) => `<option value="${esc(e.id)}">${esc(e.label)} (${esc(e.id)})</option>`).join('')}</select>`);
    s.value = obj.getAttribute('spawn') || '';
    s.onchange = () => { obj.setAttribute('spawn', s.value); dirty(true); };
    wrap.appendChild(s);
    wrap.appendChild(button('+ New party', 'mini', () => newSpawnDialog(obj)));
    if (obj.getAttribute('spawn') && lookup(obj.getAttribute('spawn'))) wrap.appendChild(button('Open', 'mini ghost keep', () => ctx.goto(obj.getAttribute('spawn'), 'edit')));
    return wrap;
  }

  function newSpawnDialog(obj) {
    const g = S.raw?.game;
    const clans = (g?.clans || []).filter((c) => c.outlaw);
    const body = h(`<div class="form">
      <label class="f"><span class="fl">Name</span><input name="name" value="The Grey Wolves"></label>
      <label class="f"><span class="fl">What it does</span><select name="beh">
        <option value="hunt">Hunts the player wherever they go</option><option value="ambush">Waits and ambushes the player nearby</option>
        <option value="patrol">Wanders where it spawned</option><option value="hold">Guards the spot it spawned at</option><option value="flee">Runs from the player</option></select></label>
      <label class="f"><span class="fl">Troops from</span>${clans.length ? `<select name="clan">${clans.map((c) => `<option value="clan:${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>` : '<input name="clan" value="clan:mountain_bandits">'}</label>
      <label class="f"><span class="fl">Strength</span><input name="strength" type="number" step="0.1" value="0.9"><small>Compared with the player's party: 1 is as strong.</small></label>
      <label class="f"><span class="fl">Lifetime (days)</span><input name="life" type="number" value="20"></label>
    </div>`);
    modal({ title: 'A new map party', body, ok: 'Create party', onOk: () => {
      const f = targetFile(entry.source, 'Spawns');
      const name = body.querySelector('[name=name]').value || 'Rivals';
      const clan = body.querySelector('[name=clan]').value;
      const sp = f.doc.createElement('Spawn');
      const id = freshId(packId, `${local}_${name}`);
      sp.setAttribute('id', id);
      sp.setAttribute('behaviour', body.querySelector('[name=beh]').value);
      sp.setAttribute('clan', clan);
      const clanId = clan.replace(/^clan:/, '');
      if (g?.partyTemplates?.includes(`${clanId}_template`)) sp.setAttribute('template', `party_template:${clanId}_template`);
      sp.setAttribute('strength', body.querySelector('[name=strength]').value || '1');
      sp.setAttribute('distance', '6');
      sp.setAttribute('lifetime', body.querySelector('[name=life]').value || '20');
      sp.setAttribute('tracked', 'true');
      if (chain.getAttribute('setting')) sp.setAttribute('setting', chain.getAttribute('setting'));
      sp.setAttribute('name', name);
      f.doc.documentElement.appendChild(sp);
      markDirty(f);
      buildIndex();
      obj.setAttribute('spawn', id);
      dirty(true);
      return true;
    } });
  }

  // ----- scenes -----

  /** The scene an objective plays: pick one, make one, and edit it right here with where each option leads. */
  function sceneBlock(st, obj, required) {
    const box = h(`<div class="scene"><div class="gsec-h">🎬 ${required ? 'The scene' : 'Scene on arrival (optional)'}</div></div>`);
    const evId = obj.getAttribute('event') || '';
    const scenes = S.entries.filter((e) => e.list === 'Events/Event' && e.el.getAttribute('trigger') === 'followup');
    const row = h('<div class="inline"></div>');
    const s = h(`<select><option value="">${required ? 'choose a scene…' : 'no scene'}</option></select>`);
    const mine = scenes.filter((e) => e.source === entry.source);
    const others = scenes.filter((e) => e.source !== entry.source);
    const og = (label, list) => { if (!list.length) return; const g = h(`<optgroup label="${esc(label)}"></optgroup>`); for (const e of list) g.appendChild(h(`<option value="${esc(e.id)}">${esc(e.label)} (${esc(e.id)})</option>`)); s.appendChild(g); };
    og('This pack', mine);
    og('Other content', others);
    if (evId && !scenes.some((e) => e.id === evId)) s.appendChild(h(`<option value="${esc(evId)}">${esc(evId)}</option>`));
    s.value = evId;
    s.onchange = () => { if (s.value) obj.setAttribute('event', s.value); else obj.removeAttribute('event'); dirty(true); };
    row.appendChild(s);
    row.appendChild(button('+ New scene', 'mini', () => newScene(st, obj)));
    box.appendChild(row);
    const ev = evId && lookup(evId);
    if (evId && !ev) box.appendChild(h(`<p class="err">No event called ${esc(evId)}.</p>`));
    if (ev) box.appendChild(sceneEditor(st, ev));
    return box;
  }

  function newScene(st, obj) {
    const src = entry.source;
    const f = targetFile(src, 'Events', `events/${local}.xml`);
    const ev = f.doc.createElement('Event');
    const id = freshId(packId, `${local}_${st.getAttribute('id')}`);
    ev.setAttribute('id', id);
    ev.setAttribute('trigger', 'followup');
    if (chain.getAttribute('setting')) ev.setAttribute('setting', chain.getAttribute('setting'));
    if (S.byId.has('loa:story')) ev.setAttribute('category', 'loa:story');
    const objLine = plain(kid(st, 'Objective')?.getAttribute('text') || '');
    ev.setAttribute('title', (objLine && !/(\.\.\.|…)$/.test(objLine) ? objLine : '') || plain(chain.getAttribute('journalTitle') || '') || humanise(st.getAttribute('id')));
    ev.setAttribute('text', '');
    const o = f.doc.createElement('Option');
    o.setAttribute('id', 'continue');
    o.setAttribute('text', 'Continue.');
    ev.appendChild(o);
    f.doc.documentElement.appendChild(ev);
    markDirty(f);
    buildIndex();
    obj.setAttribute('event', id);
    dirty(true);
  }

  function sceneEditor(st, ev) {
    const el = ev.el;
    const roScene = ev.source.readonly;
    const sceneDirty = (structural) => { markDirty(ev.file); if (structural) render(); else updateChecks(); };
    const box = h('<div class="scene-ed"></div>');
    const head = h('<div class="scene-head"></div>');
    const art = el.getAttribute('art');
    head.appendChild(h(`<div class="ev-art small">${art ? `<img src="${artUrl(art)}" onerror="this.remove()">` : ''}</div>`));
    const fields = h('<div class="grow"></div>');
    if (roScene) {
      fields.appendChild(h(`<h4>${esc(plain(el.getAttribute('title')))}</h4><p>${richText(el.getAttribute('text') || '')}</p><p class="muted small">This scene belongs to ${esc(ev.source.label)}. Copy it to your pack to change its words; branches below still work.</p>`));
    } else {
      fields.appendChild(field('Scene title', textInput(el, 'title', sceneDirty)));
      fields.appendChild(field('Scene text', textInput(el, 'text', sceneDirty, { multiline: true, rows: 4, placeholder: 'What the player sees. Name characters as {CONTACT}.' })));
      const artIn = textInput(el, 'art', sceneDirty, { placeholder: 'LOA/LoaArt/event/varek_choice' });
      fields.appendChild(field('Picture', artIn, 'A PNG path without .png. LOA\'s own pictures are under LOA/LoaArt/event/.'));
    }
    head.appendChild(fields);
    box.appendChild(head);

    // options and where each leads
    const opts = kids(el, 'Option');
    const branches = kids(st, 'Branch');
    const setBranch = (option, result, next) => {
      let b = branches.find((x) => x.getAttribute('option') === option && (x.getAttribute('result') || '') === (result || ''));
      if (!next) { if (b) st.removeChild(b); }
      else {
        if (!b) { b = doc.createElement('Branch'); b.setAttribute('option', option); if (result) b.setAttribute('result', result); insertOrdered(st, b, stageDecl); }
        b.setAttribute('next', next);
      }
      dirty(true);
    };
    const list = h('<div class="scene-opts"></div>');
    opts.forEach((o, i) => {
      const oid = o.getAttribute('id');
      const card = h('<div class="opt"></div>');
      const top = h('<div class="opt-top"></div>');
      top.appendChild(h(`<span class="opt-n">${i + 1}</span>`));
      if (roScene) top.appendChild(h(`<span class="grow">${richText(o.getAttribute('text') || oid)}</span>`));
      else {
        const t = textInput(o, 'text', sceneDirty, { placeholder: 'What the player says or does' });
        t.classList.add('grow');
        top.appendChild(t);
        top.appendChild(button('🗑', 'mini ghost', () => {
          if (opts.length === 1) { toast('A scene needs at least one option.', 'error'); return; }
          el.removeChild(o);
          for (const b of branches.filter((b) => b.getAttribute('option') === oid)) st.removeChild(b);
          markDirty(ev.file);
          dirty(true);
        }, 'Delete option'));
      }
      card.appendChild(top);
      const check = kid(o, 'Check');
      const lead = h('<div class="opt-lead"></div>');
      const cur = (result) => branches.find((x) => x.getAttribute('option') === oid && (x.getAttribute('result') || '') === result)?.getAttribute('next');
      if (check) {
        lead.append(h(`<span>If the ${esc(check.getAttribute('skill') || '')} check succeeds →</span>`), nextSelect(cur('success') || cur(''), st.getAttribute('id'), '(follows "when done")', (v) => setBranch(oid, 'success', v)));
        lead.append(h('<span>if it fails →</span>'), nextSelect(cur('failure'), st.getAttribute('id'), '(follows "when done")', (v) => setBranch(oid, 'failure', v)));
      } else {
        lead.append(h('<span>Leads to →</span>'), nextSelect(cur(''), st.getAttribute('id'), '(follows "when done")', (v) => setBranch(oid, '', v)));
      }
      card.appendChild(lead);
      if (!roScene) {
        const more = h(`<details class="sub"><summary>Result text, tooltip, skill check, effects…</summary></details>`);
        more.appendChild(field('Result text', textInput(o, 'resultText', sceneDirty, { multiline: true, rows: 2, placeholder: 'What happens after picking it.' })));
        more.appendChild(field('Tooltip', textInput(o, 'tooltip', sceneDirty, { placeholder: 'What picking it does, in a few words.' })));
        const evDecl = declFor(ev);
        more.appendChild(nodeEditor(o, childDecl(evDecl, 'Option'), { file: ev.file, onChange: () => sceneDirty(false) }));
        card.appendChild(more);
      }
      list.appendChild(card);
    });
    box.appendChild(list);
    const bar = h('<div class="btnrow"></div>');
    if (!roScene) bar.appendChild(button('+ Option', 'mini', () => {
      const o = el.ownerDocument.createElement('Option');
      let n = opts.length + 1;
      while (opts.some((x) => x.getAttribute('id') === `option${n}`)) n++;
      o.setAttribute('id', `option${n}`);
      o.setAttribute('text', '');
      const evDecl = declFor(ev);
      insertOrdered(el, o, evDecl);
      markDirty(ev.file);
      dirty(true);
    }));
    bar.appendChild(button('Open the full event', 'mini ghost keep', () => ctx.goto(ev.id, 'overview')));
    box.appendChild(bar);
    return box;
  }

  render();
  return root;
}

function readonlyBanner(entry, ctx) {
  const b = h(`<div class="banner">This story is part of ${esc(entry.source.label)} and can't be changed here. Make your own from it: its stages, scenes and parties are copied into your pack with new ids.</div>`);
  b.appendChild(button('Use as a template', 'primary keep', () => useAsTemplate(entry, ctx)));
  return b;
}

// ---------- new stories ----------

/** The "New story" wizard. */
export function newStoryDialog(ctx) {
  const src = activeSource();
  if (!src) { toast('Make a content pack first: new content goes into a pack.', 'error'); ctx.newPack?.(); return; }
  const body = h(`<div class="form wizard">
    <label class="f"><span class="fl">Title</span><input name="title" placeholder="The Lost Heir" autofocus></label>
    <label class="f"><span class="fl">What is it about?</span><textarea name="summary" rows="3" placeholder="A dying merchant asks you to find his son, last seen with a band of deserters."></textarea><small>Shown on the Stories tab. You can change everything later.</small></label>
    <div class="f"><span class="fl">How does it start?</span>
      <label class="cb"><input type="radio" name="start" value="decision" checked> A decision on the camp screen</label>
      <label class="cb"><input type="radio" name="start" value="none"> Something else starts it (an event, an effect, or the console for testing)</label>
    </div>
    <div class="f"><span class="fl">First, the player has to…</span>
      <div class="obj-types">${Object.entries(OBJECTIVE).filter(([t]) => t !== 'condition').map(([t, o], i) => `<label class="objtype"><input type="radio" name="obj" value="${t}" ${i === 0 ? 'checked' : ''}> ${o.icon} ${o.label}</label>`).join('')}</div>
    </div>
    <label class="f"><span class="fl">Time limit for each stage (days)</span><input name="days" type="number" value="30"></label>
    <label class="cb"><input type="checkbox" name="cal" checked> It happens in Calradia (names real towns)</label>
    <p class="muted small">You get a first stage, a good ending and a bad ending (if time runs out), already linked. Add stages, scenes and branches in the Story builder.</p>
  </div>`);
  modal({ title: '📜 New story', body, ok: 'Create story', wide: true, onOk: () => {
    const title = body.querySelector('[name=title]').value.trim();
    if (!title) { toast('Give the story a title.', 'error'); return false; }
    const summary = body.querySelector('[name=summary]').value.trim();
    const objType = body.querySelector('[name=obj]:checked').value;
    const days = body.querySelector('[name=days]').value || '30';
    const cal = body.querySelector('[name=cal]').checked;
    const id = freshId(src.packId, title.replace(/^the\s+/i, ''));
    const local = id.split(':')[1];
    const f = targetFile(src, 'Chains', `chains/${local}.xml`);
    const d = f.doc;
    const ch = d.createElement('Chain');
    ch.setAttribute('id', id);
    if (cal) ch.setAttribute('setting', 'calradia');
    ch.setAttribute('journalTitle', title);
    if (summary) ch.setAttribute('journalText', summary);
    const mk = (tag, attrs = {}, children = []) => { const e = d.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); for (const c of children) e.appendChild(c); return e; };
    const objAttrs = { type: objType, text: { travel_to: 'Go to ...', talk_to: 'Speak with {CONTACT}', defeat_party: 'Defeat them', event: 'Decide what to do', wait: 'Wait for news' }[objType] };
    if (objType === 'travel_to') objAttrs.settlement = '';
    if (objType === 'talk_to') { objAttrs.scope = 'contact'; ch.appendChild(mk('SaveScope', { name: 'contact', pick: 'random_notable' })); }
    if (objType === 'defeat_party') objAttrs.spawn = '';
    if (objType === 'wait') objAttrs.days = '5';
    ch.appendChild(mk('Stage', { id: 'begin', days: objType === 'wait' ? '' : days, text: summary || 'Write what the player reads during this stage.' }, [
      mk('Objective', objAttrs), mk('OnSuccess', { next: 'success' }), ...(objType === 'wait' ? [] : [mk('OnExpire', { next: 'failure' })]),
    ]));
    if (objType === 'wait') ch.lastChild.removeAttribute('days');
    ch.appendChild(mk('Stage', { id: 'success', text: 'Write how the story ends when it goes well.' }, [mk('OnStart', {}, [mk('Effect', { type: 'add_prestige', value: '10' }), mk('Effect', { type: 'set_flag', flag: `${src.packId}:${local}_success` })])]));
    ch.appendChild(mk('Stage', { id: 'failure', text: 'Write how the story ends when time runs out.' }, [mk('OnStart', {}, [mk('Effect', { type: 'set_flag', flag: `${src.packId}:${local}_failure` })])]));
    if (body.querySelector('[name=start]:checked').value === 'decision') {
      const df = targetFile(src, 'Decisions');
      const decId = freshId(src.packId, local + '_start');
      const dec = df.doc.createElement('Decision');
      for (const [k, v] of Object.entries({ id: decId, cooldownDays: '30', ...(cal ? { setting: 'calradia' } : {}), category: 'Stories', title: `Look into ${title}`, text: summary || 'Write what the player reads before choosing this.' })) dec.setAttribute(k, v);
      const showIf = df.doc.createElement('ShowIf');
      for (const type of ['chain_active', 'chain_ended']) {
        const not = df.doc.createElement('Not');
        const c = df.doc.createElement('Condition');
        c.setAttribute('type', type);
        c.setAttribute('chain', id);
        not.appendChild(c);
        showIf.appendChild(not);
      }
      dec.appendChild(showIf);
      df.doc.documentElement.appendChild(dec);
      markDirty(df);
      ch.insertBefore(mk('Entry', { type: 'decision', decision: decId }), ch.firstChild);
    }
    for (const st of ch.querySelectorAll('Stage[days=""]')) st.removeAttribute('days');
    d.documentElement.appendChild(ch);
    markDirty(f);
    buildIndex();
    selected.set(id, 'begin');
    ctx.goto(id, 'story');
    toast('Story created. Fill in the first stage, then save (Ctrl+S).', 'ok');
    return true;
  } });
  setTimeout(() => body.querySelector('[name=title]').focus(), 50);
}

/** Copies a story, with the scenes and parties only it uses, into the active pack under new ids. */
export function useAsTemplate(entry, ctx) {
  const src = activeSource();
  if (!src) { toast('Make a content pack first.', 'error'); ctx.newPack?.(); return; }
  const oldPack = entry.id.split(':')[0];
  const ids = new Map(); // old id → new id
  const newChainId = freshId(src.packId, entry.id.split(':')[1]);
  ids.set(entry.id, newChainId);
  const local = newChainId.split(':')[1];
  // scenes and parties the chain refers to
  const refs = [];
  for (const n of entry.el.querySelectorAll('[event], [spawn]')) {
    for (const attr of ['event', 'spawn']) {
      const v = n.getAttribute(attr);
      const e = v && lookup(v);
      if (!e || ids.has(v)) continue;
      if (attr === 'event' && e.el.getAttribute('trigger') !== 'followup') continue;
      ids.set(v, freshId(src.packId, v.split(':')[1]));
      refs.push(e);
    }
  }
  const remap = (el) => {
    stripTextIds(el);
    for (const n of [el, ...el.querySelectorAll('*')]) {
      for (const a of [...n.attributes]) {
        if (ids.has(a.value)) n.setAttribute(a.name, ids.get(a.value));
        else if (a.name === 'flag' && a.value.startsWith(oldPack + ':')) n.setAttribute(a.name, src.packId + ':' + a.value.slice(oldPack.length + 1));
      }
    }
  };
  const cf = targetFile(src, 'Chains', `chains/${local}.xml`);
  const chainCopy = cf.doc.importNode(entry.el, true);
  for (const en of [...chainCopy.querySelectorAll(':scope > Entry')]) chainCopy.removeChild(en);
  remap(chainCopy);
  chainCopy.setAttribute('journalTitle', plain(entry.el.getAttribute('journalTitle')) + ' (copy)');
  cf.doc.documentElement.appendChild(chainCopy);
  markDirty(cf);
  for (const e of refs) {
    const f = e.list === 'Events/Event' ? targetFile(src, 'Events', `events/${local}.xml`) : targetFile(src, 'Spawns');
    const copy = f.doc.importNode(e.el, true);
    remap(copy);
    f.doc.documentElement.appendChild(copy);
    markDirty(f);
  }
  buildIndex();
  ctx.goto(newChainId, 'story');
  toast(`Copied with ${refs.length} scene(s) and map parties. Nothing starts the copy yet: add a way under "How it starts".`, 'ok');
}
