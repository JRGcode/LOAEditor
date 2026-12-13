// Dialogs: the modal frame, folder picker, settings, new pack, new entry and copying LOA content.
import { S, h, api, escapeHtml as esc, plain, toast, activeSource, targetFile, freshId, markDirty, buildIndex, KINDS, kindInfo, humanise } from './core.js';
import { parseXml } from './xml.js';
import { stripTextIds } from './form.js';

/** A modal. onOk returns true (or a promise of true) to close. Returns a close function. */
export function modal({ title, body, ok = 'OK', cancel = 'Cancel', onOk, wide }) {
  const back = h(`<div class="modal-back"><div class="modal ${wide ? 'wide' : ''}"><header><h2>${title}</h2><button class="ghost x" title="Close">✕</button></header><div class="modal-body"></div><footer></footer></div></div>`);
  const bodyBox = back.querySelector('.modal-body');
  if (typeof body === 'string') bodyBox.innerHTML = body; else bodyBox.appendChild(body);
  const foot = back.querySelector('footer');
  const close = () => { back.remove(); document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  back.querySelector('.x').onclick = close;
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  if (cancel) { const c = h(`<button class="ghost">${esc(cancel)}</button>`); c.onclick = close; foot.appendChild(c); }
  if (onOk) {
    const b = h(`<button class="primary">${esc(ok)}</button>`);
    b.onclick = async () => {
      b.disabled = true;
      try { if (await onOk()) close(); } catch (e) { toast(e.message, 'error'); } finally { b.disabled = false; }
    };
    foot.appendChild(b);
    bodyBox.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') b.click(); });
  }
  document.body.appendChild(back);
  return close;
}

// ---------- folders ----------

/** Browse the disk for a folder. Resolves to the chosen path or null. */
export function pickFolder(title, start, hint) {
  return new Promise((resolve) => {
    let current = start;
    let chosen = null;
    const body = h(`<div class="picker"><p class="muted small">${hint || ''}</p><div class="pathbar"><input type="text" class="path"><button class="mini go">Go</button></div><div class="drives"></div><div class="status"></div><ul class="dirs"></ul></div>`);
    const pathIn = body.querySelector('.path');
    const load = async (dir) => {
      const r = await api('browse', { dir });
      current = r.dir;
      pathIn.value = r.dir;
      body.querySelector('.drives').innerHTML = r.drives.map((d) => `<button class="mini ghost" data-dir="${esc(d)}">${esc(d)}</button>`).join('');
      const tags = [r.looksLikeLoa && '✅ This is LOA', r.hasPacks && '📦 Has content packs', r.isModules && '🎮 This is a Modules folder'].filter(Boolean);
      body.querySelector('.status').innerHTML = r.error ? `<span class="err">${esc(r.error)}</span>` : tags.map((t) => `<span class="chip">${t}</span>`).join(' ');
      body.querySelector('.dirs').innerHTML = (r.parent ? `<li data-dir="${esc(r.parent)}">⬆ ..</li>` : '') + r.dirs.map((d) => `<li data-dir="${esc(r.dir.replace(/[\\/]$/, '') + (r.dir.includes('\\') ? '\\' : '/') + d)}">📁 ${esc(d)}</li>`).join('');
    };
    body.addEventListener('click', (e) => {
      const t = e.target.closest('[data-dir]');
      if (t) load(t.dataset.dir);
    });
    body.querySelector('.go').onclick = () => load(pathIn.value);
    const close = modal({ title, body, ok: 'Use this folder', wide: true, onOk: () => { chosen = current; return true; } });
    const obs = new MutationObserver(() => { if (!document.body.contains(body)) { obs.disconnect(); resolve(chosen); } });
    obs.observe(document.body, { childList: true });
    load(start).catch((e) => { toast(e.message, 'error'); close(); });
  });
}

/** Where LOA, the packs and the game are. */
export function settingsDialog(onSaved) {
  const c = S.raw.config;
  const p = S.raw.paths;
  const body = h(`<div class="form">
    <div class="f"><span class="fl">LOA folder</span><div class="inline"><input name="loaPath"><button class="mini" data-pick="loaPath">Browse…</button></div>
      <small>The LOA repo, or the installed mod (<code>&lt;game&gt;/Modules/LOA</code>). Now: ${p.content ? '✅ ' + esc(p.content) : '⛔ not found'}</small></div>
    <div class="f"><span class="fl">Content packs folder</span><div class="inline"><input name="packsDir"><button class="mini" data-pick="packsDir">Browse…</button></div>
      <small>Where your packs live. Point it at the game's <code>Modules</code> folder to edit installed packs directly. Now: ${esc(p.packs)}${p.packsExists ? '' : ' (made when you create a pack)'}</small></div>
    <div class="f"><span class="fl">Bannerlord folder (optional)</span><div class="inline"><input name="gameDir" placeholder="found from LOA when left empty"><button class="mini" data-pick="gameDir">Browse…</button></div>
      <small>Used for town, clan and culture names. Now: ${p.game ? '✅ ' + esc(p.game) : 'not found, so places are shown by id'}</small></div>
  </div>`);
  for (const k of ['loaPath', 'packsDir', 'gameDir']) body.querySelector(`[name=${k}]`).value = c[k] || '';
  body.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pick]');
    if (!b) return;
    e.preventDefault();
    const input = body.querySelector(`[name=${b.dataset.pick}]`);
    const start = input.value || p.loa;
    const hint = { loaPath: 'Pick the LOA repo folder or the installed Modules/LOA folder.', packsDir: 'Pick the folder that holds (or will hold) your pack folders.', gameDir: 'Pick the Mount & Blade II Bannerlord folder.' }[b.dataset.pick];
    const dir = await pickFolder('Choose a folder', start, hint);
    if (dir) input.value = dir;
  });
  modal({ title: '⚙️ Folders', body, ok: 'Save and reload', wide: true, onOk: async () => {
    const out = {};
    for (const k of ['loaPath', 'packsDir', 'gameDir']) out[k] = body.querySelector(`[name=${k}]`).value.trim();
    await api('setConfig', out);
    await onSaved();
    return true;
  } });
}

// ---------- packs ----------

export function newPackDialog(onMade) {
  const body = h(`<div class="form">
    <label class="f"><span class="fl">Name</span><input name="name" placeholder="My Stories"><small>Shown in the game's launcher.</small></label>
    <label class="f"><span class="fl">Pack id</span><input name="id" placeholder="mystories"><small>Lower case, no spaces. Starts every id in the pack: <code>mystories:lost_heir</code>. Never change it after release.</small></label>
    <label class="f"><span class="fl">Folder</span><input name="folder" placeholder="MyStories"><small>Made in ${esc(S.raw.paths.packs)}</small></label>
  </div>`);
  const name = body.querySelector('[name=name]');
  const id = body.querySelector('[name=id]');
  const folder = body.querySelector('[name=folder]');
  let touched = false;
  id.oninput = folder.oninput = () => { touched = true; };
  name.oninput = () => {
    if (touched) return;
    id.value = name.value.toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/^[0-9]+/, '').slice(0, 20);
    folder.value = name.value.replace(/[^A-Za-z0-9]+/g, '');
  };
  modal({ title: '📦 New content pack', body, ok: 'Create pack', onOk: async () => {
    await api('createPack', { name: name.value.trim(), id: id.value.trim(), folder: folder.value.trim() });
    toast('Pack created. Enable it in the launcher, after LOA.', 'ok');
    await onMade(folder.value.trim());
    return true;
  } });
  setTimeout(() => name.focus(), 50);
}

// ---------- new entries ----------

/**
 * Starting points from the modding guide. {ID} is the new id, {PACK} the pack id, {NAME} the name typed.
 * A starter with no xml uses the schema's required attributes. extra: more entries made with it ({EVENT} is their id).
 */
export const STARTERS = [
  { kind: 'Artifacts/Artifact', root: 'EasyArtifacts', label: 'Artifact (easy format)', blurb: 'A unique artifact: a name, a slot and its bonuses. Text ids are made for you.', xml: `<Artifact name="{NAME}" slot="trinket" rarity="famed" description="" story=""><Bonus stat="party_morale" value="+5" /></Artifact>` },
  { kind: 'Events/Event', root: 'Events', label: 'Random event', blurb: 'A pop-up dilemma that fires by itself, with three options.', xml: `<Event id="{ID}" trigger="daily" weight="8" cooldownDays="60" title="{NAME}" text=""><ShowIf><Condition type="men_at_least" value="10" /></ShowIf><Option id="help" text="" tooltip="" resultText="" /><Option id="take" text="" tooltip="" resultText=""><Effects><Effect type="add_gold" value="200" /></Effects></Option><Option id="leave" text="" resultText="" /></Event>` },
  { kind: 'Events/Event', root: 'Events', label: 'Story scene', blurb: 'A followup event: only shown by a story, a decision or the start_event effect.', xml: `<Event id="{ID}" trigger="followup" title="{NAME}" text=""><Option id="continue" text="Continue." /></Event>` },
  { kind: 'Decisions/Decision', root: 'Decisions', label: 'Decision', blurb: 'An action on the camp screen\'s Decisions tab.', xml: `<Decision id="{ID}" cooldownDays="60" category="Company" title="{NAME}" text=""><ShowIf><Condition type="is_adventurer" /></ShowIf><ValidIf><Condition type="gold_at_least" value="500" /></ValidIf><Effects><Effect type="add_gold" value="-500" /></Effects></Decision>` },
  { kind: 'Camp/Upgrade', root: 'Camp', label: 'Camp building', blurb: 'A camp upgrade with three tiers.', xml: `<Upgrade id="{ID}" order="60" name="{NAME}" description=""><Tier gold="1200" days="3"><Modifier stat="party_morale" value="2" kind="flat" /></Tier><Tier gold="3000" days="5"><Modifier stat="party_morale" value="4" kind="flat" /></Tier><Tier gold="6000" days="7"><Modifier stat="party_morale" value="6" kind="flat" /></Tier></Upgrade>` },
  { kind: 'Contracts/Contract', root: 'Contracts', label: 'Contract', blurb: 'Any type: pick it, and what it needs, on the Edit tab.', xml: null },
  {
    kind: 'Contracts/Contract', root: 'Contracts', label: 'Task contract', blurb: "A job in the giver's town settled by a skill check. Also makes its dilemma event, which wins, fails or cancels the contract.",
    xml: `<Contract id="{ID}" type="task" givers="notable" days="4" weight="8" title="{NAME}" description="" outcome=""><Post chance="0.025"><Condition type="event_available" event="{EVENT}" /></Post><Tier level="1" gold="400" prestige="12" relation="2" failRelation="-1" /><OnAccept><Effect type="start_event" event="{EVENT}" /></OnAccept></Contract>`,
    extra: [{ root: 'Events', xml: `<Event id="{EVENT}" trigger="followup" waitForSettlement="town" actor="giver" figures="player" title="{NAME}" text=""><Scope name="giver" pick="notable_here" optional="true" /><Option id="careful" text="" resultText="" failText=""><Check skill="Charm" difficulty="60" /><Effects><Effect type="end_contract" outcome="success" /></Effects><OnFailure><Effect type="end_contract" outcome="failure" /></OnFailure></Option><Option id="bold" text="" resultText="" failText=""><Check skill="Roguery" difficulty="70" /><Effects><Effect type="end_contract" outcome="success" /></Effects><OnFailure><Effect type="end_contract" outcome="failure" /></OnFailure></Option><Option id="decline" text="Decline the job." resultText="You leave the matter with the person who posted the contract."><Effects><Effect type="end_contract" outcome="cancel" /></Effects></Option></Event>` }],
  },
  { kind: 'Activities/Activity', root: 'Activities', label: 'Activity', blurb: 'An outing planned from the camp, ending on a roll. Make its start event and outcome events, and a pursuit for each risk.', xml: `<Activity id="{ID}" title="{NAME}" text="" venue="village" cost="300" cooldownDays="30" travelDays="2" siteDays="5" startEvent="" category="" minChance="5" maxChance="80"><Phase id="first" name="" dilemmas="2" /><Risk id="low" chance="55" prestige="5" renown="3" /><Risk id="high" chance="25" prestige="15" renown="20" /><Outcome id="success" margin="1" event="" /><Outcome id="failure" event="" /></Activity>` },
  { kind: 'Activities/Activity', root: 'Activities', label: 'Activity with a meter', blurb: 'An outing that ends on a meter, such as a course of study: no roll, and named levels for where the meter ended.', xml: `<Activity id="{ID}" title="{NAME}" text="" venue="town castle" result="meter" cost="500" cooldownDays="60" travelDays="2" siteDays="10" startEvent="" category="" minChance="0" maxChance="100" choosingName="" pursuitLabel="" chanceLabel=""><Phase id="first" name="" dilemmas="3" /><Risk id="low" chance="30" prestige="5" renown="3" /><Outcome id="distinction" margin="80" event="" name="Distinction" /><Outcome id="pass" margin="40" event="" name="Pass" /><Outcome id="fail" event="" name="Fail" /></Activity>` },
  { kind: 'Activities/Pursuit', root: 'Activities', label: 'Pursuit', blurb: 'Something an activity offers to go after. The trophy is optional.', xml: `<Pursuit id="{ID}" activity="" risk="low" weight="10" name="{NAME}" />` },
  { kind: 'Bands/AutoBands', root: 'Bands', label: 'Auto-band rule', blurb: 'Bands for every troop of an overhaul that no band names, filtered by tier, occupation and culture.', xml: `<AutoBands id="{ID}" minTier="1" maxTier="6" exclude="" />` },
  { kind: 'Locations/Location', root: 'Locations', label: 'Location', blurb: 'A town, castle or village that gives trait XP on the first visit. Pick the settlement and trait on the Edit tab.', xml: `<Location id="{ID}" settlement="town:town_ES4" trait="loa:roadwise" xp="30" name="{NAME}" text="Describe what the visitor sees here." />` },
  { kind: 'Spawns/Spawn', root: 'Spawns', label: 'Map party', blurb: 'A party events and stories put on the map.', xml: `<Spawn id="{ID}" behaviour="hunt" clan="clan:mountain_bandits" template="party_template:mountain_bandits_template" strength="0.9" distance="6" lifetime="20" tracked="true" name="{NAME}" />` },
];

/** "New…" for any kind: a starter if there is one, otherwise the schema's required attributes. */
export function newEntryDialog(kind, ctx) {
  const src = activeSource();
  if (!src) { toast('Make a content pack first: new content goes into a pack.', 'error'); ctx.newPack(); return; }
  if (kind === 'Chains/Chain') { ctx.newStory(); return; }
  const info = kindInfo(kind);
  const starters = STARTERS.filter((s) => s.kind === kind);
  const body = h(`<div class="form">
    <label class="f"><span class="fl">Name</span><input name="name" placeholder="${esc(humanise(info.one))}"></label>
    ${starters.length > 1 ? `<div class="f"><span class="fl">Start from</span>${starters.map((s, i) => `<label class="cb"><input type="radio" name="st" value="${i}" ${i ? '' : 'checked'}> <b>${esc(s.label)}</b> <span class="muted">${esc(s.blurb)}</span></label>`).join('')}</div>` : starters[0] ? `<p class="muted small">${esc(starters[0].blurb)}</p>` : ''}
    <p class="muted small">Goes into ${esc(src.label)}. Fill in the rest on the Edit tab.</p>
  </div>`);
  modal({ title: `New ${esc(info.one)}`, body, ok: 'Create', onOk: () => {
    const name = body.querySelector('[name=name]').value.trim() || humanise(info.one);
    const st = starters[Number(body.querySelector('[name=st]:checked')?.value || 0)];
    const [root, tag] = kind.split('/');
    const fileRoot = st?.root || root;
    const f = targetFile(src, fileRoot);
    const id = freshId(src.packId, name.replace(/^the\s+/i, ''));
    const evId = st?.extra ? freshId(src.packId, `${name.replace(/^the\s+/i, '')} task`) : '';
    const fill = (xml) => xml.replaceAll('{ID}', id).replaceAll('{EVENT}', evId).replaceAll('{PACK}', src.packId).replaceAll('{NAME}', esc(name));
    let el;
    if (st?.xml) {
      el = f.doc.importNode(parseXml(fill(st.xml)).documentElement, true);
    } else {
      el = f.doc.createElement(tag);
      const schema = S.schemas.forRoot(root);
      const decl = schema?.root(root)?.type.children.find((c) => c.name === tag);
      for (const a of decl?.type.attrs || []) if (a.required) el.setAttribute(a.name, a.name === 'id' ? id : a.type.enums[0]?.value || '');
      if (!el.hasAttribute('id') && decl?.type.attrs.some((a) => a.name === 'id')) el.setAttribute('id', id);
      for (const a of ['name', 'title']) if (decl?.type.attrs.some((x) => x.name === a)) { el.setAttribute(a, name); break; }
    }
    f.doc.documentElement.appendChild(el);
    markDirty(f);
    for (const x of st?.extra || []) {
      const xf = targetFile(src, x.root);
      xf.doc.documentElement.appendChild(xf.doc.importNode(parseXml(fill(x.xml)).documentElement, true));
      markDirty(xf);
    }
    buildIndex();
    if (evId) toast(`Made its dilemma too: ${evId}. Write its text and options there.`, 'ok');
    const newId = el.getAttribute('id') || (fileRoot === 'EasyArtifacts' ? S.entries.find((e) => e.el === el)?.id : '');
    ctx.gotoEl(el, 'edit', newId);
    return true;
  } });
  setTimeout(() => body.querySelector('[name=name]').focus(), 50);
}

/** Copy something from LOA (or another pack) into the active pack: as new content, or as an override with the same id. */
export function copyEntryDialog(entry, ctx) {
  const src = activeSource();
  if (!src) { toast('Make a content pack first.', 'error'); ctx.newPack(); return; }
  const body = h(`<div class="form">
    <label class="cb"><input type="radio" name="how" value="new" checked> <b>As something new</b> <span class="muted">a copy with its own id in your pack, to change freely</span></label>
    <label class="cb"><input type="radio" name="how" value="override"> <b>As a replacement</b> <span class="muted">same id: your pack's version replaces ${esc(entry.source.label)}'s in game</span></label>
  </div>`);
  modal({ title: `Copy “${esc(entry.label)}” to ${esc(src.label)}`, body, ok: 'Copy', onOk: () => {
    const how = body.querySelector('[name=how]:checked').value;
    const f = targetFile(src, entry.file.root);
    const el = f.doc.importNode(entry.el, true);
    if (how === 'new') {
      stripTextIds(el);
      if (el.getAttribute('id')) el.setAttribute('id', freshId(src.packId, entry.id.split(':')[1] || entry.label));
      else if (el.getAttribute('name')) el.setAttribute('name', plain(el.getAttribute('name')) + ' (copy)');
      if (el.getAttribute('journalTitle')) el.setAttribute('journalTitle', plain(el.getAttribute('journalTitle')) + ' (copy)');
      for (const en of [...el.querySelectorAll(':scope > Entry')]) el.removeChild(en);
    }
    f.doc.documentElement.appendChild(el);
    markDirty(f);
    buildIndex();
    ctx.gotoEl(el, 'edit');
    toast(how === 'new' ? 'Copied. Text ids are made when you save.' : 'Override made. It keeps LOA\'s text ids, so translations still work.', 'ok');
    return true;
  } });
}

export { KINDS };
