// Problems in content: against the schema, the modding guide's rules, and the rest of the content.
import { S, plain, textId, lookup, settlementName, REF_ATTRS } from './core.js';
import { checkValue, scriptAttrsFromDoc } from './xsd.js';
import { declFor, childDecl } from './form.js';
import { poolProblems } from './activity.js';

/** Schema problems in an element and below: [{ level, msg, el }]. */
export function schemaProblems(el, decl, out = [], path = '') {
  const where = path ? `${path} › ${el.nodeName}` : el.nodeName;
  if (!decl) { out.push({ level: 'error', msg: `${where}: <${el.nodeName}> is not allowed here`, el }); return out; }
  const t = decl.type;
  for (const a of t.attrs) {
    const v = el.getAttribute(a.name);
    if (v == null) { if (a.required) out.push({ level: 'error', msg: `${where}: needs ${a.name}`, el }); continue; }
    if (a.required && v === '') { out.push({ level: 'error', msg: `${where}: ${a.name} is empty`, el }); continue; }
    for (const e of checkValue(v, a.type)) out.push({ level: 'error', msg: `${where} ${a.name}: ${e}`, el });
  }
  if (!t.anyAttribute) for (const a of el.attributes) if (!t.attrs.some((x) => x.name === a.name)) out.push({ level: 'warn', msg: `${where}: unknown attribute ${a.name}`, el });
  if (el.nodeName === 'Condition' || el.nodeName === 'Effect') {
    const typeAttr = t.attrs.find((a) => a.name === 'type');
    const doc = typeAttr?.type.enums.find((e) => e.value === el.getAttribute('type'))?.doc;
    for (const a of scriptAttrsFromDoc(doc)) if (!a.optional && !el.hasAttribute(a.name) && !/\bor\b/.test(doc || '')) out.push({ level: 'warn', msg: `${where} ${el.getAttribute('type')}: usually needs ${a.name}`, el });
    // who a settlement goes to, or whose company goes to war: LOA takes one name only
    const type = el.getAttribute('type');
    const set = (names) => names.filter((n) => el.getAttribute(n));
    if (['change_settlement_owner', 'settlement_owner_is'].includes(type) && set(['scope', 'clan', 'adventurer']).length > 1) out.push({ level: 'error', msg: `${where} ${type}: name the owner with only one of scope, clan or adventurer (${set(['scope', 'clan', 'adventurer']).join(' and ')} are set).`, el });
    if (type === 'set_npc_adventurer_hostile' && set(['adventurer', 'scope']).length !== 1) out.push({ level: 'error', msg: `${where} ${type}: needs exactly one of adventurer or scope.`, el });
  }
  const counts = {};
  for (const c of el.children) {
    counts[c.nodeName] = (counts[c.nodeName] || 0) + 1;
    schemaProblems(c, childDecl(decl, c.nodeName), out, where);
  }
  for (const c of t.children) {
    const n = counts[c.name] || 0;
    if (n > c.max) out.push({ level: 'error', msg: `${where}: at most ${c.max} <${c.name}>`, el });
    if (n < c.min) out.push({ level: 'error', msg: `${where}: needs <${c.name}>`, el });
  }
  return out;
}

const stages = (chain) => [...chain.querySelectorAll(':scope > Stage')];

/** The guide's chain checklist, plus broken links between stages. */
export function chainProblems(chain) {
  const out = [];
  const all = stages(chain);
  const ids = all.map((s) => s.getAttribute('id'));
  const push = (level, msg, stage) => out.push({ level, msg, stage });
  if (!plain(chain.getAttribute('journalTitle'))) push('warn', 'The story has no title for the Stories tab.');
  if (!all.length) push('error', 'The story has no stages.');
  const starts = chain.querySelectorAll(':scope > Entry').length + (S.usedBy.get(chain.getAttribute('id')) || []).filter((u) => u.entry.el !== chain).length;
  if (!starts) push('info', 'Nothing starts this story yet (add a way to start it, or use loa.start_chain to test).');
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  for (const d of new Set(dup)) push('error', `Two stages are called ${d}.`, d);
  const reach = new Set();
  const walk = (id) => {
    if (reach.has(id)) return;
    reach.add(id);
    const st = all.find((s) => s.getAttribute('id') === id);
    if (st) for (const c of st.children) if (c.getAttribute('next')) walk(c.getAttribute('next'));
  };
  if (ids[0]) walk(ids[0]);
  let endings = 0;
  for (const st of all) {
    const id = st.getAttribute('id');
    const obj = st.querySelector(':scope > Objective');
    if (!obj) {
      endings++;
      if (!plain(st.getAttribute('text'))) push('warn', `Ending ${id} has no text saying how the story ends.`, id);
    } else {
      const type = obj.getAttribute('type');
      if (!Number(st.getAttribute('days')) && type !== 'wait') push('warn', `Stage ${id} has no time limit, so a forgotten story never ends.`, id);
      else if (type !== 'wait' && !st.querySelector(':scope > OnExpire')) push('warn', `Stage ${id} has a time limit but nothing for when it runs out.`, id);
      if (!st.querySelector(':scope > OnSuccess') && !st.querySelector(':scope > Branch')) push('warn', `Stage ${id} goes nowhere when its objective is done.`, id);
      const need = { talk_to: ['scope', 'event'], defeat_party: ['spawn'], event: ['event'], wait: ['days'] }[type] || [];
      for (const a of need) if (!obj.getAttribute(a)) push('error', `Stage ${id}: the objective needs ${a === 'event' ? 'a scene' : a}.`, id);
      if (type === 'travel_to' && !obj.getAttribute('settlement') === !obj.getAttribute('scope')) push('error', `Stage ${id}: the objective needs either a settlement or a place the story keeps (scope).`, id);
      const placeScope = obj.getAttribute('settlement') && chain.querySelector(`:scope > SaveScope[name="${obj.getAttribute('settlement')}"][settlement]`);
      if (placeScope) push('error', `Stage ${id}: settlement="${obj.getAttribute('settlement')}" is the name of a place the story keeps; use scope="${obj.getAttribute('settlement')}" instead.`, id);
      if (!plain(obj.getAttribute('text'))) push('info', `Stage ${id}: the objective has no line for the Stories tab.`, id);
      const ev = obj.getAttribute('event') && lookup(obj.getAttribute('event'), 'Events/Event');
      if (obj.getAttribute('event') && !ev) push('error', `Stage ${id}: no scene called ${obj.getAttribute('event')}.`, id);
      if (ev) {
        if (ev.el.getAttribute('trigger') !== 'followup') push('warn', `Stage ${id}: the scene ${ev.id} is a random event; story scenes use trigger="followup".`, id);
        const opts = [...ev.el.querySelectorAll(':scope > Option')].map((o) => o.getAttribute('id'));
        for (const b of st.querySelectorAll(':scope > Branch')) if (!opts.includes(b.getAttribute('option'))) push('error', `Stage ${id}: branch on "${b.getAttribute('option')}", which the scene has no option for.`, id);
        const optEls = [...ev.el.querySelectorAll(':scope > Option')];
        if (optEls.length && optEls.every((o) => o.querySelector(':scope > ValidIf') || o.querySelector(':scope > ShowIf'))) push('warn', `Stage ${id}: every option of ${ev.id} has conditions; give one that is open to everyone, or the story can stall.`, id);
      }
      if (obj.getAttribute('scope') && !chain.querySelector(`:scope > SaveScope[name="${obj.getAttribute('scope')}"]`)) push('error', `Stage ${id}: no character called ${obj.getAttribute('scope')}.`, id);
      if (obj.getAttribute('spawn')) {
        const sp = lookup(obj.getAttribute('spawn'));
        if (!sp) push('error', `Stage ${id}: no map party called ${obj.getAttribute('spawn')}.`, id);
        else if (!sp.el.getAttribute('lifetime')) push('warn', `Stage ${id}: the party ${sp.id} has no lifetime.`, id);
      }
    }
    for (const c of st.children) {
      const next = c.getAttribute('next');
      if (next && !ids.includes(next)) push('error', `Stage ${id}: goes to "${next}", which is not a stage.`, id);
    }
    if (!reach.has(id)) push('warn', `Stage ${id} can never be reached.`, id);
  }
  if (all.length && !endings) push('warn', 'The story has no ending stage (a stage with no objective).');
  return out;
}

/** Rules for starts: their companions. The mod rejects the same mistakes when it loads the start. */
export function startProblems(el) {
  const out = [];
  const companions = [...el.querySelectorAll(':scope > Companion')];
  if (companions.length > 4) out.push({ level: 'error', msg: `A start can begin with at most 4 companions; this one has ${companions.length}.` });
  const scopes = companions.map((c) => c.getAttribute('scope'));
  for (const d of new Set(scopes.filter((s, i) => s && scopes.indexOf(s) !== i))) out.push({ level: 'error', msg: `Two companions use the scope ${d}.` });
  const id = el.getAttribute('id');
  const chains = S.entries.filter((e) => e.list === 'Chains/Chain' && [...e.el.querySelectorAll(':scope > Entry')].some((en) => en.getAttribute('type') === 'start' && en.getAttribute('start') === id));
  const intro = el.querySelector(':scope > Intro')?.getAttribute('event');
  const introEl = intro && lookup(intro)?.el;
  for (const c of companions) {
    const scope = c.getAttribute('scope');
    if (!scope) continue;
    const named = chains.some((ch) => ch.el.querySelector(`:scope > SaveScope[name="${scope}"]`))
      || (introEl && (introEl.querySelector(`:scope > Scope[name="${scope}"]`) || new RegExp(`\\{${scope.toUpperCase()}[}.]`).test(introEl.outerHTML)));
    if (!named) out.push({ level: 'info', msg: `Companion ${plain(c.getAttribute('name')) || scope}: no story this start begins, nor its intro, names the scope ${scope}, so nothing can refer to them.` });
  }
  return out;
}

/** Whether a contract starts this event, itself or through a run of events that lead to it. */
function startedByContract(id) {
  const seen = new Set([id]);
  const queue = [id];
  while (queue.length) {
    for (const u of S.usedBy.get(queue.shift()) || []) {
      if (u.entry.list === 'Contracts/Contract') return true;
      if (u.entry.list === 'Events/Event' && !seen.has(u.entry.id)) { seen.add(u.entry.id); queue.push(u.entry.id); }
    }
  }
  return false;
}

/** Guide rules for events. */
export function eventProblems(el) {
  const out = [];
  const trig = el.getAttribute('trigger') || 'daily';
  if (trig !== 'followup') {
    if (!el.getAttribute('weight')) out.push({ level: 'info', msg: 'A random event without a weight uses the default.' });
    if (!el.getAttribute('cooldownDays') && !el.getAttribute('category')) out.push({ level: 'warn', msg: 'A random event with no cooldown or category can repeat often.' });
  }
  const opts = [...el.querySelectorAll(':scope > Option')];
  if (!opts.length) out.push({ level: 'error', msg: 'An event needs at least one option.' });
  if (opts.length && opts.every((o) => o.querySelector(':scope > ValidIf') || o.querySelector(':scope > ShowIf'))) out.push({ level: 'warn', msg: 'Every option has conditions: give one that is open to everyone.' });
  // end_contract only works in an event a contract queued, directly or through follow-up events
  const id = el.getAttribute('id');
  if (el.querySelector('Effect[type="end_contract"]') && id && !startedByContract(id)) {
    out.push({ level: 'warn', msg: "end_contract does nothing here: no contract starts this event. Start it from a task contract's OnAccept." });
  }
  for (const o of opts) if (opts.length > 1 && !o.getAttribute('tooltip') && (o.querySelector(':scope > Effects') || o.querySelector(':scope > Check'))) out.push({ level: 'info', msg: `Option ${o.getAttribute('id')} has no tooltip of its own. LOA lists its effects and odds anyway; write one only to add what they don't say.` });
  return out;
}

/** What each contract type needs, from the schema: a task needs its dilemma instead. */
const CONTRACT_NEEDS = { beat_parties: ['spawn'], clear_the_road: ['spawn'], escort: ['spawn'], deliver: ['item'], war: ['goal'] };
const TASK_TAKES_NO = ['spawn', 'item'];
const AMOUNT_TYPES = ['deliver', 'trade_profit', 'scout_army'];
const AMOUNT_WHAT = { deliver: 'how many of the item to bring', trade_profit: 'the denars of trading profit to make', scout_army: 'the hours to keep the army in sight' };

/** Rules for contracts: what each type needs, and a task contract's dilemma. */
export function contractProblems(el) {
  const out = [];
  const type = el.getAttribute('type') || 'beat_parties';
  if (el.getAttribute('mode') === 'remove') return out;
  for (const a of CONTRACT_NEEDS[type] || []) if (!el.getAttribute(a)) out.push({ level: 'error', msg: `A ${type} contract needs ${a}.` });
  for (const [tag, ty] of [['Tour', 'scholar_tour'], ['Scene', 'village_rescue house_job']]) {
    const has = !!el.querySelector(`:scope > ${tag}`);
    if (!has && ty.split(' ').includes(type)) out.push({ level: 'error', msg: `A ${type} contract needs <${tag} event="..." />, the event it runs.` });
    if (has && !ty.split(' ').includes(type)) out.push({ level: 'error', msg: `Only a ${ty.replace(' ', ' or ')} contract takes <${tag}>.` });
  }
  const tiers = [...el.querySelectorAll(':scope > Tier')];
  if (AMOUNT_TYPES.includes(type) && tiers.some((t) => !t.getAttribute('amount'))) out.push({ level: 'error', msg: `Every tier of a ${type} contract needs amount: ${AMOUNT_WHAT[type]}.` });
  if (!AMOUNT_TYPES.includes(type) && type !== 'task' && tiers.some((t) => t.getAttribute('amount'))) out.push({ level: 'error', msg: 'Only deliver, trade_profit and scout_army contracts take an amount.' });
  if (el.getAttribute('quiet') && type !== 'clear_hideout') out.push({ level: 'error', msg: 'Only a clear_hideout contract takes quiet.' });
  if (el.getAttribute('target') === 'castle' && type !== 'deliver' && type !== 'task') out.push({ level: 'error', msg: 'Only deliveries and tasks can target a castle.' });
  if (type === 'house_job') {
    const ev = lookup(el.querySelector(':scope > Scene')?.getAttribute('event') || '', 'Events/Event');
    if (ev && ev.el.getAttribute('trigger') !== 'followup') out.push({ level: 'warn', msg: 'The house scene is a random event; it should use trigger="followup" and waitForSettlement="town".' });
    if (ev && !ev.el.querySelector('Effect[type="end_contract"]')) out.push({ level: 'warn', msg: 'The house scene never uses end_contract, so the job can only end by running out of time.' });
  }
  if (type !== 'task') return out;
  for (const a of TASK_TAKES_NO) if (el.getAttribute(a)) out.push({ level: 'warn', msg: `A task contract takes no ${a}: LOA ignores it.` });
  if ([...el.querySelectorAll(':scope > Tier')].some((t) => t.getAttribute('parties') || t.getAttribute('amount'))) out.push({ level: 'warn', msg: 'A task contract takes no parties or amount in its tiers: LOA ignores them.' });
  const starts = [...el.querySelectorAll(':scope > OnAccept Effect[type="start_event"]')];
  if (!starts.length) {
    out.push({ level: 'error', msg: "A task contract's OnAccept must start_event its dilemma. Without one, the contract can only end by running out of time." });
    return out;
  }
  for (const id of starts.flatMap((s) => (s.getAttribute('event') || '').split(/\s+/).filter(Boolean))) {
    const ev = lookup(id, 'Events/Event');
    if (!ev) continue; // the reference check reports a missing id
    if (ev.el.getAttribute('trigger') !== 'followup') out.push({ level: 'warn', msg: `The dilemma ${id} is a random event; a task's dilemma uses trigger="followup".` });
    if (!ev.el.querySelector('Effect[type="end_contract"]')) out.push({ level: 'warn', msg: `The dilemma ${id} has no end_contract, so the contract can only end by running out of time.` });
    if (!['town', 'target'].includes(ev.el.getAttribute('waitForSettlement'))) out.push({ level: 'info', msg: `The dilemma ${id} has no waitForSettlement="town" (or "target" for a job at a castle or village), so it can open before the player gets there.` });
  }
  return out;
}

/** Rules for activities: venues against settlements, a meter's levels, and a pursuit for every risk. */
export function activityProblems(el) {
  const out = [];
  if (el.getAttribute('mode') === 'remove') return out;
  const id = el.getAttribute('id');
  const venues = (el.getAttribute('venue') || 'village').split(/\s+/).filter(Boolean);
  for (const p of (el.getAttribute('settlements') || '').split(/\s+/).filter(Boolean)) {
    const kind = p.includes(':') ? p.split(':')[0] : '';
    if (['town', 'castle', 'village'].includes(kind) && !venues.includes(kind)) out.push({ level: 'error', msg: `settlements names ${p}, but the activity is only held near ${venues.join(', ')}: add ${kind} to venue.` });
  }
  if (el.getAttribute('result') === 'meter') {
    for (const o of el.querySelectorAll(':scope > Outcome[margin]')) {
      const m = Number(o.getAttribute('margin'));
      if (m < 0 || m > 100) out.push({ level: 'warn', msg: `Outcome ${o.getAttribute('id')}: a meter runs from 0 to 100, so margin="${o.getAttribute('margin')}" is never reached the way you expect.` });
    }
    if ([...el.querySelectorAll(':scope > Outcome')].some((o) => !plain(o.getAttribute('name')))) out.push({ level: 'info', msg: 'Some outcomes have no name: on a meter the window shows the level reached, such as "Distinction".' });
  }
  const pursuits = S.entries.filter((e) => e.list === 'Activities/Pursuit' && e.el.getAttribute('activity') === id);
  for (const r of el.querySelectorAll(':scope > Risk')) {
    if (!pursuits.some((p) => p.el.getAttribute('risk') === r.getAttribute('id'))) out.push({ level: 'warn', msg: `No pursuit has risk="${r.getAttribute('id')}", so the start event can offer nothing of that risk.` });
  }
  // the dilemma pool: a phase with no dilemmas is skipped, one with too few ends early
  for (const msg of poolProblems(el)) out.push({ level: 'warn', msg });
  return out;
}

/** Rules for pursuits: a risk its activity has, and a trophy type that makes artifacts. */
export function pursuitProblems(el) {
  const out = [];
  if (el.getAttribute('mode') === 'remove') return out;
  const act = lookup(el.getAttribute('activity') || '');
  const risk = el.getAttribute('risk');
  if (act && risk && !act.el.querySelector(`:scope > Risk[id="${risk}"]`)) out.push({ level: 'error', msg: `${act.id} has no risk "${risk}".` });
  const trophy = el.getAttribute('trophy');
  const type = trophy ? lookup(trophy) : null;
  if (type && type.list === 'Artifacts/ArtifactType' && !type.el.querySelector(':scope > Roll')) out.push({ level: 'error', msg: `The trophy ${trophy} rolls no bonuses, so LOA makes no artifacts from it.` });
  return out;
}

/** Everything wrong with a pack: [{ level, msg, entry?, file? }]. */
export function checkPack(src) {
  const out = [];
  for (const f of src.files) if (f.error) out.push({ level: 'error', msg: `${f.path}: not valid XML: ${f.error}`, file: f });
  const mine = S.entries.filter((e) => e.source === src);
  const seen = new Map();
  for (const e of mine) {
    const add = (p) => out.push({ ...p, entry: e });
    if (e.id) {
      if (seen.has(e.id + e.list)) add({ level: 'error', msg: `Two entries have the id ${e.id}.` });
      seen.set(e.id + e.list, e);
      const ns = e.id.split(':')[0];
      const overrides = (S.byId.get(e.id) || []).some((x) => x.source.isLoa);
      if (ns !== src.packId && !overrides) add({ level: 'warn', msg: `${e.id} is not in the pack's namespace (${src.packId}:).` });
    }
    const decl = declFor(e);
    for (const p of schemaProblems(e.el, decl)) add(p);
    if (e.list === 'Events/Event') for (const p of eventProblems(e.el)) add(p);
    if (e.list === 'Chains/Chain') for (const p of chainProblems(e.el)) add(p);
    if (e.list === 'Starts/Start') for (const p of startProblems(e.el)) add(p);
    if (e.list === 'Contracts/Contract') for (const p of contractProblems(e.el)) add(p);
    if (e.list === 'Activities/Activity') for (const p of activityProblems(e.el)) add(p);
    if (e.list === 'Activities/Pursuit') for (const p of pursuitProblems(e.el)) add(p);
    for (const node of [e.el, ...e.el.querySelectorAll('*')]) {
      for (const a of node.attributes) {
        if (node === e.el && a.name === 'id') continue;
        if (REF_ATTRS[a.name] && a.value.includes(':') && !a.value.startsWith('{=') && !(node.nodeName === 'Condition' && a.name === 'chain')) {
          // some attributes (artifacts, purposes) hold several ids
          for (const v of a.value.split(/\s+/)) if (v.includes(':') && !S.byId.has(v)) add({ level: 'error', msg: `${node.nodeName} ${a.name}="${v}": nothing has that id.` });
        }
        if (a.name === 'clan' && /^clan:/.test(a.value) && S.raw?.game?.clans?.length && !S.raw.game.clans.some((c) => `clan:${c.id}` === a.value)) add({ level: 'warn', msg: `${node.nodeName}: no clan ${a.value} in the game.` });
        // a script's settlement is a place the story keeps: in a chain it must be one of its SaveScopes
        if (a.name === 'settlement' && (node.nodeName === 'Condition' || node.nodeName === 'Effect') && !a.value.includes(':') && a.value !== 'town' && e.list === 'Chains/Chain'
          && ![...e.el.children].some((c) => c.nodeName === 'SaveScope' && c.getAttribute('name') === a.value)) add({ level: 'warn', msg: `${node.getAttribute('type') || node.nodeName}: the story keeps no place called ${a.value}.` });
        if (['settlement', 'suggestedTown', 'spawnNear'].includes(a.name) && /^(town|castle|village|hideout|settlement):/.test(a.value) && S.raw?.game?.settlements.length && !settlementName(a.value)) add({ level: 'warn', msg: `${node.nodeName}: no settlement ${a.value} in the game.` });
        if (a.name === 'settlements' && node.nodeName === 'Activity' && S.raw?.game?.settlements.length) for (const v of a.value.split(/\s+/).filter(Boolean)) if (!settlementName(v)) add({ level: 'warn', msg: `Activity: no settlement ${v} in the game.` });
      }
    }
  }
  return out;
}

export { textId };
