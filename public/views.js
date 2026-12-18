// Read-only, friendly views of content: event windows, artifact cards, story maps and readable effects.
import { S, escapeHtml as esc, plain, idLink, artUrl, humanise, settlementName, kindInfo, lookup, usesOf, RARITIES } from './core.js';
import { phasesOf, drawCounts, dilemmaRange, lengthText, poolByPhase, poolProblems, SETTING_MIN, SETTING_MAX } from './activity.js';

// ---------- text ----------

/** Player text with {VARIABLES} highlighted. */
export function richText(s) {
  return esc(plain(s)).replace(/\{([A-Z_][A-Z0-9_.]*)\}/g, '<span class="var">{$1}</span>').replace(/\n/g, '<br>');
}

const num = (v) => Number(v);
const signed = (n) => (n > 0 ? '+' : '') + n;
const scopeTxt = (el) => (el.getAttribute('scope') ? ` <span class="muted">(${esc(el.getAttribute('scope').replace(/^scope:/, '').toUpperCase())})</span>` : '');

/** "+8", "+4%", or a fraction "0.04" shown as "+4%" (kind="flat" keeps it a plain number). */
export function bonusValue(el, fractions) {
  const v = el.getAttribute('value') ?? '';
  if (/%$/.test(v)) return v.startsWith('-') || v.startsWith('+') ? v : '+' + v;
  if (!fractions || el.getAttribute('kind') === 'flat') return signed(num(v));
  const pct = Math.round(num(v) * 1000) / 10;
  return signed(pct) + '%';
}

export function statName(stat) {
  return `<span class="stat" title="${esc(stat)}">${esc(humanise(stat || ''))}</span>`;
}

function modifierLine(el) {
  const tag = el.nodeName;
  if (tag === 'Roll') {
    const flat = el.getAttribute('kind') === 'flat';
    const f = (v) => (flat ? v : Math.round(num(v) * 1000) / 10 + '%');
    return `${statName(el.getAttribute('stat'))} <b>${f(el.getAttribute('min'))} – ${f(el.getAttribute('max'))}</b>`;
  }
  if (el.hasAttribute('min') && el.hasAttribute('max') && !el.hasAttribute('value')) {
    return `${statName(el.getAttribute('stat'))} <b>${esc(el.getAttribute('min'))} – ${esc(el.getAttribute('max'))}</b>${el.getAttribute('kind') ? ' ' + esc(el.getAttribute('kind')) : ''}`;
  }
  return `<b class="${String(el.getAttribute('value')).startsWith('-') ? 'neg' : 'pos'}">${esc(bonusValue(el, tag !== 'Bonus'))}</b> ${statName(el.getAttribute('stat'))}`;
}

// ---------- conditions and effects as sentences ----------

/** A settlement attribute: a scope the story keeps ("tyal" → Tyal), "town" (where the player is), or a game id. */
function placeTxt(el, attr = 'settlement') {
  const v = el.getAttribute(attr) || 'town';
  if (v.includes(':')) return `<b>${esc(settlementName(v) || v)}</b>`;
  // the story it is in, or the stories that show the event it is in
  const ev = el.closest?.('Event');
  const chains = [el.closest?.('Chain'), ...(ev ? (S.usedBy.get(ev.getAttribute('id')) || []).filter((u) => u.entry.list === 'Chains/Chain').map((u) => u.entry.el) : [])].filter(Boolean);
  const kept = chains.flatMap((ch) => [...ch.children]).find((c) => c.nodeName === 'SaveScope' && c.getAttribute('name') === v && c.getAttribute('settlement'));
  if (kept) return `<b>${esc(settlementName(kept.getAttribute('settlement')) || v)}</b>`;
  return v === 'town' ? 'the town' : `<span class="var">{${esc(v.toUpperCase())}}</span>`;
}

const clanTxt = (id) => {
  const c = S.raw?.game?.clans?.find((x) => `clan:${x.id}` === id || x.id === id);
  return `<b>${esc(c ? c.name : id)}</b>`;
};

/** Who a settlement goes to, or must belong to: an adventurer's company, a clan, a scoped hero's clan, or the player's. */
function ownerTxt(el) {
  if (el.getAttribute('adventurer')) return `${idLink(el.getAttribute('adventurer'))}'s company`;
  if (el.getAttribute('clan')) return clanTxt(el.getAttribute('clan'));
  if (el.getAttribute('scope')) return `<span class="var">{${esc(el.getAttribute('scope').replace(/^scope:/, '').toUpperCase())}}</span>'s clan`;
  return 'your clan';
}

const flagList = (v) => (v || '').split(/\s+/).filter(Boolean).map((f) => `<code>${esc(f)}</code>`).join(', ');
/** " (75% chance)" for a 0-1 fraction, or nothing. */
const pct = (v, what) => (v != null && v !== '' ? ` <span class="muted">(<b>${Math.round(num(v) * 1000) / 10}%</b> ${what})</span>` : '');
const idList = (v) => (v || '').split(/\s+/).filter(Boolean).map((id) => idLink(id)).join(', ');

const COND = {
  gold_at_least: (e) => `Has at least <b>${esc(e.getAttribute('value'))}</b> gold`,
  men_at_least: (e) => `Has at least <b>${esc(e.getAttribute('value'))}</b> healthy men`,
  men_at_most: (e) => `Has at most <b>${esc(e.getAttribute('value'))}</b> healthy men`,
  prestige_at_least: (e) => `Has at least <b>${esc(e.getAttribute('value'))}</b> Prestige`,
  provisions_at_least: (e) => `Has at least <b>${esc(e.getAttribute('value'))}</b> provisions`,
  in_settlement: (e) => `Is inside a settlement${e.getAttribute('kind') ? ` (${esc(e.getAttribute('kind'))})` : ''}`,
  terrain_is: (e) => `Terrain is <b>${esc(e.getAttribute('value'))}</b>`,
  has_flag: (e) => `Story flag <code>${esc(e.getAttribute('flag'))}</code> is set`,
  culture_is: (e) => `Culture is <b>${esc(e.getAttribute('value'))}</b>`,
  is_adventurer: () => 'Leads an adventurer company',
  attribute_at_least: (e) => `<b>${esc(humanise(e.getAttribute('attribute')))}</b> is at least <b>${esc(e.getAttribute('value'))}</b>`,
  focus_at_least: (e) => `At least <b>${esc(e.getAttribute('value'))}</b> focus in <b>${esc(e.getAttribute('skill'))}</b>`,
  skill_at_least: (e) => `<b>${esc(e.getAttribute('skill'))}</b> is at least <b>${esc(e.getAttribute('value'))}</b>`,
  trait_at_least: (e) => `<b>${esc(humanise(e.getAttribute('trait')))}</b> is at least <b>${esc(e.getAttribute('value'))}</b>`,
  trait_at_most: (e) => `<b>${esc(humanise(e.getAttribute('trait')))}</b> is at most <b>${esc(e.getAttribute('value'))}</b>`,
  relation_at_least: (e) => `Relation is at least <b>${esc(e.getAttribute('value'))}</b>`,
  clan_relation_at_least: (e) => `Relation with the leader of <b>${esc(humanise((e.getAttribute('clan') || '').replace(/^clan:/, '')))}</b> is at least <b>${esc(e.getAttribute('value'))}</b>`,
  lord_contracts_at_least: (e) => `At least <b>${esc(e.getAttribute('value'))}</b> contracts finished for <b>${esc(humanise((e.getAttribute('culture') || '').replace(/^culture:/, '')))}</b> lords`,
  has_artifact: (e) => `Holds ${idLink(e.getAttribute('artifact'))}${e.getAttribute('equipped') === 'true' ? ' (equipped)' : ''}`,
  artifacts_at_least: (e) => `Holds at least <b>${esc(e.getAttribute('value'))}</b> artifacts`,
  chain_active: (e) => `Story ${idLink(e.getAttribute('chain'))} is running`,
  chain_ended: (e) => `Story ${idLink(e.getAttribute('chain'))} has ended${e.getAttribute('result') ? ` with <b>${esc(e.getAttribute('result'))}</b>` : ''}`,
  band_unlocked: (e) => `Band ${idLink(e.getAttribute('band'))} is unlocked`,
  clan_tier_at_least: (e) => `Clan tier is at least <b>${esc(e.getAttribute('value'))}</b>`,
  settlement_owner_is: (e) => `${placeTxt(e)} is held by ${ownerTxt(e)}`,
  town_culture_is: (e) => `${placeTxt(e)} is a <b>${esc((e.getAttribute('value') || '').replace(/^culture:/, ''))}</b> town`,
  settlement_at_war: (e) => `${placeTxt(e)}'s faction is at war`,
  flag_count_at_least: (e) => `At least <b>${esc(e.getAttribute('value'))}</b> of these flags are set: ${flagList(e.getAttribute('flags'))}`,
  player_family: () => 'Is family of yours (spouse, parent, sibling, child, grandparent or grandchild)',
  hero_age_between: (e) => `${e.getAttribute('scope') ? 'Is' : 'You are'} aged <b>${esc(e.getAttribute('minAge') || '0')}</b> to <b>${esc(e.getAttribute('maxAge') || 'any')}</b>`,
  rare_window: (e) => `Only ${esc(e.getAttribute('days'))} day(s) in every ${esc(e.getAttribute('every'))}`,
};

const EFF = {
  add_gold: (e) => (num(e.getAttribute('value')) >= 0 ? `Gain <b class="pos">${esc(e.getAttribute('value'))}</b> gold` : `Pay <b class="neg">${-num(e.getAttribute('value'))}</b> gold`),
  add_prestige: (e) => `<b class="${num(e.getAttribute('value')) < 0 ? 'neg' : 'pos'}">${signed(num(e.getAttribute('value')))}</b> Prestige`,
  add_renown: (e) => `<b class="${num(e.getAttribute('value')) < 0 ? 'neg' : 'pos'}">${signed(num(e.getAttribute('value')))}</b> renown`,
  add_provisions: (e) => `<b>${signed(num(e.getAttribute('value')))}</b> provisions`,
  add_modifier: (e) => `<b class="${String(e.getAttribute('value')).startsWith('-') ? 'neg' : 'pos'}">${esc(bonusValue(e, false))}</b> ${statName(e.getAttribute('stat'))}${e.getAttribute('days') ? ` for ${esc(e.getAttribute('days'))} days` : ''}${e.getAttribute('source') ? ` <span class="muted">“${esc(plain(e.getAttribute('source')))}”</span>` : ''}`,
  give_artifact: (e) => `Gain the artifact ${idLink(e.getAttribute('artifact'))}`,
  start_event: (e) => {
    const ids = (e.getAttribute('event') || '').split(/\s+/).filter(Boolean);
    const links = ids.map((id) => idLink(id));
    const what = ids.length > 1 ? `one of ${links.slice(0, -1).join(', ')} or ${links.at(-1)} at random` : `the event ${idLink(e.getAttribute('event'))}`;
    return `Show ${what}${e.getAttribute('days') ? `${ids.length > 1 ? ',' : ''} after ${esc(e.getAttribute('days'))} day(s)` : ''}${pct(e.getAttribute('chance'), 'chance')}`;
  },
  end_contract: (e) => {
    const o = e.getAttribute('outcome');
    return o === 'success' ? 'The contract <b class="pos">succeeds</b>' : o === 'failure' ? 'The contract <b class="neg">fails</b>' : o === 'cancel' ? 'The contract <b>is cancelled</b>' : `End the contract${o ? ` (${esc(o)})` : ' <span class="muted">(no outcome set)</span>'}`;
  },
  give_gear: (e) => `Gain a tier ${esc(e.getAttribute('tier') || '?')} ${esc(humanise(e.getAttribute('gear') || 'equipment'))}`,
  give_random_artifact: (e) => {
    const odds = [['famedChance', 'famed'], ['masterworkChance', 'masterwork']].filter(([a]) => num(e.getAttribute(a)) > 0).map(([a, w]) => `<b>${Math.round(num(e.getAttribute(a)) * 1000) / 10}%</b> ${w}`);
    return `Gain a random artifact${odds.length ? ` <span class="muted">(${odds.join(', ')})</span>` : ''}`;
  },
  start_chain: (e) => `Start the story ${idLink(e.getAttribute('chain'))}`,
  set_flag: (e) => `Set story flag <code>${esc(e.getAttribute('flag'))}</code>${e.getAttribute('days') ? ` for ${esc(e.getAttribute('days'))} days` : ''}`,
  clear_flag: (e) => `Clear story flag <code>${esc(e.getAttribute('flag'))}</code>`,
  add_trait_xp: (e) => `<b>${signed(num(e.getAttribute('value')))}</b> ${esc(humanise(e.getAttribute('trait')))} trait XP`,
  add_attribute: (e) => `<b>+${esc(e.getAttribute('value'))}</b> ${esc(humanise(e.getAttribute('attribute')))}`,
  add_focus: (e) => `<b>+${esc(e.getAttribute('value'))}</b> focus in ${esc(e.getAttribute('skill'))}`,
  add_attribute_points: (e) => `<b>+${esc(e.getAttribute('value'))}</b> attribute point(s)`,
  add_focus_points: (e) => `<b>+${esc(e.getAttribute('value'))}</b> focus point(s)`,
  give_item: (e) => `Gain ${esc(e.getAttribute('count') || '1')} <code>${esc(e.getAttribute('item'))}</code>${e.getAttribute('modifier') ? ` (${esc(e.getAttribute('modifier'))})` : ''}`,
  add_skill_xp: (e) => `<b>+${esc(e.getAttribute('value'))}</b> ${esc(e.getAttribute('skill'))} XP`,
  change_relation: (e) => `Relation <b>${signed(num(e.getAttribute('value')))}</b>`,
  wound_troops: (e) => `Wound <b>${Math.round(num(e.getAttribute('share')) * 100)}%</b> of the troops`,
  claim_location: () => 'Give the location\'s trait XP and mark it visited',
  spawn_party: (e) => `Spawn the party ${idLink(e.getAttribute('spawn'))}${e.getAttribute('tier') ? ` (tier ${esc(e.getAttribute('tier'))})` : ''}${e.getAttribute('attack') === 'true' ? ', and it <b class="neg">attacks you at once</b>' : ''}`,
  shift_trait_level: (e) => `${num(e.getAttribute('value')) < 0 ? 'Lower' : 'Raise'} <b>${esc(humanise(e.getAttribute('trait')))}</b> one level`,
  unlock_band: (e) => `Unlock the band ${idLink(e.getAttribute('band'))}`,
  artifact_craft: (e) => {
    const list = (name, fallback) => (e.getAttribute(name) || fallback).trim().split(/\s+/).map((v) => Number(v).toLocaleString()).join(' / ');
    return `Open the smith's made-to-order pages: pick an artifact type, rarity and bonuses <span class="muted">(base ${esc(list('prices', '2500 45000 110000 180000'))}; each named bonus +${esc(list('bonusPrices', '750 6000 15000 25000'))} denars, common to illustrious)</span>`;
  },
  unlock_culture_bands: (e) => `Open every recruitable band of <b>${esc(humanise((e.getAttribute('culture') || '').replace(/^culture:/, '')))}</b> <span class="muted">(up to the Barracks tier limit)</span>`,
  change_settlement_owner: (e) => `Hand ${placeTxt(e)} and its villages to ${ownerTxt(e)} <span class="muted">(skipped if it is under siege or already theirs)</span>`,
  set_npc_adventurer_hostile: (e) => {
    const who = e.getAttribute('adventurer') ? `${idLink(e.getAttribute('adventurer'))}'s company`
      : e.getAttribute('scope') ? `<span class="var">{${esc(e.getAttribute('scope').replace(/^scope:/, '').toUpperCase())}}</span>'s company` : 'An NPC adventurer company (none named)';
    return e.getAttribute('hostile') === 'false' ? `${who} makes peace with you` : `${who} goes to <b class="neg">war</b> with you`;
  },
  spawn_npc_adventurer: (e) => {
    const who = e.getAttribute('adventurer') ? `${idLink(e.getAttribute('adventurer'))}'s company` : e.getAttribute('townCulture') === 'true' ? "a company of the town's culture" : `a new company${e.getAttribute('culture') ? ` (${esc(e.getAttribute('culture'))})` : ''}`;
    const where = e.getAttribute('settlement') ? ` at ${placeTxt(e)}` : '';
    return `Spawn ${who}${where}${e.getAttribute('maleLeader') === 'true' ? ', led by a man' : ''}${e.getAttribute('flag') ? `, then set <code>${esc(e.getAttribute('flag'))}</code>` : ''}`;
  },
  hire_npc_adventurer: (e) => `Hire the company${e.getAttribute('free') === 'true' ? ' for free' : ''}`,
  add_gold_by_flags: (e) => `Gain <b class="pos">${esc(e.getAttribute('value') || '0')}</b> gold, plus <b class="pos">${esc(e.getAttribute('perFlag') || '0')}</b> for each of these flags set: ${flagList(e.getAttribute('flags'))}`,
  give_artifact_by_flags: (e) => `Gain one of ${idList(e.getAttribute('artifacts'))}, by how many of ${flagList(e.getAttribute('flags'))} are set${e.getAttribute('upgradeArtifacts') ? `; with at least <b>${esc(e.getAttribute('upgradeAtLeast') || '1')}</b> of ${flagList(e.getAttribute('upgradeFlags'))}, one of ${idList(e.getAttribute('upgradeArtifacts'))} instead` : ''}`,
  add_favour: (e) => `They owe a ${esc(e.getAttribute('strength') || 'minor')} favour`,
};

function genericScript(el) {
  const skip = new Set(['type']);
  const attrs = [...el.attributes].filter((a) => !skip.has(a.name)).map((a) => `<span class="chip">${esc(a.name)}: ${a.value.includes(':') && S.byId.has(a.value) ? idLink(a.value) : esc(plain(a.value))}</span>`).join(' ');
  return `<b>${esc(humanise(el.getAttribute('type') || el.nodeName))}</b> ${attrs}`;
}

// types whose sentence already names the scoped hero
const SCOPE_IN_TEXT = new Set(['change_settlement_owner', 'settlement_owner_is', 'set_npc_adventurer_hostile']);

export function scriptLine(el) {
  const type = el.getAttribute('type');
  const table = el.nodeName === 'Condition' ? COND : EFF;
  try {
    return (table[type] ? table[type](el) : genericScript(el)) + (table[type] && !SCOPE_IN_TEXT.has(type) ? scopeTxt(el) : '');
  } catch {
    return genericScript(el);
  }
}

/** A ShowIf, ValidIf or Effects list as nested bullet points. */
export function scriptList(listEl) {
  if (!listEl) return '';
  const items = [...listEl.children].map((c) => {
    if (c.nodeName === 'All' || c.nodeName === 'Any' || c.nodeName === 'Not') {
      const word = { All: 'All of', Any: 'Any of', Not: 'None of' }[c.nodeName];
      return `<li><b>${word}:</b>${scriptList(c)}</li>`;
    }
    if (c.nodeName === 'Condition' || c.nodeName === 'Effect') return `<li>${scriptLine(c)}</li>`;
    return `<li>${genericLine(c)}</li>`;
  });
  return items.length ? `<ul class="script">${items.join('')}</ul>` : '';
}

function genericLine(el) {
  if (['Modifier', 'Bonus', 'Roll'].includes(el.nodeName) && el.hasAttribute('stat')) return modifierLine(el);
  const attrs = [...el.attributes].map((a) => `<span class="chip">${esc(a.name)}: ${S.byId.has(a.value) ? idLink(a.value) : esc(plain(a.value))}</span>`).join(' ');
  return `<b>${esc(el.nodeName)}</b> ${attrs}`;
}

// A purpose's <OpensBands>: the band group it lets the company recruit.
function opensBandsLine(el) {
  const own = el.getAttribute('culture') === 'own';
  return `Opens <b>${esc(humanise(el.getAttribute('group') || ''))}</b> bands${own ? ' of the hero\'s own culture' : ' of every culture'} <span class="muted">(up to the Barracks tier limit)</span>`;
}

// ---------- generic tree ----------

const LONG = new Set(['text', 'description', 'story', 'journalText', 'tooltip', 'resultText', 'failText']);

export function genericView(el, depth = 0) {
  const attrs = [...el.attributes];
  const rows = attrs.map((a) => {
    let v;
    if (S.byId.has(a.value) && !(a.name === 'id' && depth === 0)) v = idLink(a.value);
    else if (/^(town|castle|village):/.test(a.value) && settlementName(a.value)) v = `${esc(settlementName(a.value))} <code>${esc(a.value)}</code>`;
    else if (a.name === 'art') v = `<code>${esc(a.value)}</code>`;
    else v = LONG.has(a.name) ? richText(a.value) : esc(plain(a.value));
    return `<tr><th>${esc(a.name)}</th><td>${v}</td></tr>`;
  }).join('');
  const children = [...el.children];
  const lists = new Set(['ShowIf', 'ValidIf', 'Effects', 'OnFailure', 'OnStart', 'OnExpose', 'Requirements']);
  const kids = children.map((c) => {
    if (lists.has(c.nodeName) || (c.children.length && [...c.children].every((x) => ['Condition', 'Effect', 'All', 'Any', 'Not'].includes(x.nodeName)) && !c.attributes.length)) {
      return `<div class="gsec"><div class="gsec-h">${esc(sectionName(c.nodeName))}</div>${scriptList(c)}</div>`;
    }
    if (!c.children.length && (c.nodeName === 'Condition' || c.nodeName === 'Effect')) return `<div class="gline">${scriptLine(c)}</div>`;
    if (!c.children.length && ['Modifier', 'Bonus', 'Roll'].includes(c.nodeName)) return `<div class="gline">${modifierLine(c)}</div>`;
    if (!c.children.length && c.nodeName === 'OpensBands') return `<div class="gline">${opensBandsLine(c)}</div>`;
    return `<details class="gnode" ${depth < 1 ? 'open' : ''}><summary><b>${esc(c.nodeName)}</b> ${esc(nodeTitle(c))}</summary>${genericView(c, depth + 1)}</details>`;
  }).join('');
  return `${rows ? `<table class="attrs">${rows}</table>` : ''}${kids}`;
}

export function sectionName(tag) {
  return {
    ShowIf: 'Shown only if', ValidIf: 'Available only if', Effects: 'Effects', OnFailure: 'If the check fails', OnStart: 'When it starts',
    OnExpose: 'When exposed', OnAccept: 'When accepted', OnSuccess: 'On success', OnExpire: 'When time runs out', OnFail: 'On failure',
  }[tag] || tag;
}

export function nodeTitle(el) {
  for (const a of ['id', 'name', 'title', 'text', 'type', 'stat']) if (el.getAttribute(a)) return plain(el.getAttribute(a)).slice(0, 60);
  return '';
}

// ---------- kind-specific views ----------

const RARITY = { common: 'Common', masterwork: 'Masterwork', famed: 'Famed', illustrious: 'Illustrious' };

/** An art picture. When it doesn't exist yet, the fallback is shown instead, as LOA does in game. */
function artImg(path, cls = 'art', fallback = '') {
  if (!path && fallback) [path, fallback] = [fallback, ''];
  if (!path) return `<div class="${cls} noart"></div>`;
  const fb = fallback ? ` data-fallback="${esc(artUrl(fallback))}"` : '';
  return `<div class="${cls}"><img src="${artUrl(path)}" alt=""${fb} onerror="if(this.dataset.fallback){this.src=this.dataset.fallback;delete this.dataset.fallback;this.title='Its own art is still to come: showing its fallback'}else{this.parentNode.classList.add('noart');this.remove()}"></div>`;
}

function chips(el, names) {
  return names.filter((n) => el.getAttribute(n)).map((n) => `<span class="chip"><span class="k">${esc(humanise(n))}</span> ${S.byId.has(el.getAttribute(n)) ? idLink(el.getAttribute(n)) : esc(plain(el.getAttribute(n)))}</span>`).join(' ');
}

function artifactView(entry) {
  const el = entry.el;
  const easy = entry.file.root === 'EasyArtifacts';
  const type = el.getAttribute('type') ? lookup(el.getAttribute('type')) : null;
  const rarity = el.getAttribute('rarity') || (easy ? 'famed' : 'common');
  const bonuses = [...el.children].filter((c) => ['Bonus', 'Modifier'].includes(c.nodeName));
  const generated = !easy && !el.getAttribute('name');
  return `
  <div class="artifact-card rarity-${esc(rarity)}">
    ${artifactPicture(entry, 'art square')}
    <div>
      <div class="rarity">${esc(RARITY[rarity] || rarity)} ${esc(el.getAttribute('slot') || (type ? plain(type.el.getAttribute('name')) : ''))}${easy ? ' <span class="chip">easy format</span>' : ''}</div>
      <h2>${esc(generated ? `Generated ${RARITY[rarity] || ''} ${type ? plain(type.el.getAttribute('name')) : 'artifact'}` : plain(el.getAttribute('name')))}</h2>
      ${el.getAttribute('description') ? `<p>${richText(el.getAttribute('description'))}</p>` : ''}
      ${bonuses.length ? `<ul class="bonuses">${bonuses.map((b) => `<li>${modifierLine(b)}</li>`).join('')}</ul>` : generated ? `<p class="muted">Each one given out is new, with a generated name and rolled bonuses from its type.</p>` : ''}
      ${el.getAttribute('story') ? `<div class="story"><div class="gsec-h">Its story</div>${richText(el.getAttribute('story'))}</div>` : ''}
      <div class="chips">${chips(el, ['type', 'culture', 'item', 'setting'])}</div>
    </div>
  </div>`;
}

const SLOT_ART = { head: 'helm', helmet: 'helm', helm: 'helm', shoulders: 'shoulders', torso: 'armour', armour: 'armour', armor: 'armour', arms: 'arms', legs: 'legs', weapon: 'blade', regalia: 'circlet', trinket: 'charm', banner: 'standard', war_table: 'war_table', reliquary: 'reliquary', trophy_rack: 'trophy_rack' };
const ARTIFACT_ART = 'LOA/LoaArt/artifact/';

export function artifactPicture(entry, className) {
  const el = entry.el;
  const easy = entry.file.root === 'EasyArtifacts';
  const rarity = el.getAttribute('rarity') || (easy ? 'famed' : 'common');
  const slot = SLOT_ART[el.getAttribute('slot')];
  const type = lookup(el.getAttribute('type'));
  const typeArt = type?.el.getAttribute('art') || (easy && slot ? ARTIFACT_ART + slot : '');
  const defaultArt = ARTIFACT_ART + 'default';
  const candidates = [...new Set([el.getAttribute('art'), el.getAttribute('fallbackArt'),
    typeArt && typeArt + '_' + rarity, typeArt, defaultArt].filter(Boolean))];
  const art = candidates.map((path) => {
    const framed = RARITIES.slice(1).includes(rarity) && path.startsWith(ARTIFACT_ART) && (path === typeArt || path === defaultArt);
    return [artUrl(path), framed ? artUrl(ARTIFACT_ART + 'frame/' + rarity) : ''];
  });
  const [[picture, ring], ...fallbacks] = art;
  return `<div class="${className} artifact-picture">
    <img src="${esc(picture)}" alt="" data-fallbacks="${esc(JSON.stringify(fallbacks))}"
         onerror="const rest=JSON.parse(this.dataset.fallbacks); const next=rest.shift(); const ring=this.nextElementSibling; if(!next){this.parentNode.classList.add('noart');ring.remove();this.remove();return;} this.dataset.fallbacks=JSON.stringify(rest);ring.hidden=!next[1];if(next[1])ring.src=next[1];this.src=next[0];">
    <img class="rarity-frame" alt="" ${ring ? `src="${esc(ring)}"` : 'hidden'} onerror="this.hidden=true">
  </div>`;
}

function equipmentView(entry) {
  return `<div class="artifact-card">
    ${artImg(entry.el.getAttribute('art'), 'art equipment-silhouette')}
    <div><h2>${esc(entry.label)}</h2><p class="muted">This image sits behind the equipment slots in the Artifacts menu.</p></div>
  </div>${genericView(entry.el)}`;
}

function artifactTypeView(entry) {
  const el = entry.el;
  const rolls = [...el.querySelectorAll(':scope > Roll')];
  return `
  <div class="artifact-card">
    ${artImg(el.getAttribute('art'), 'art square', el.getAttribute('fallbackArt'))}
    <div>
      <div class="rarity">Artifact type · slot ${esc(el.getAttribute('slot'))}</div>
      <h2>${esc(plain(el.getAttribute('name')))}</h2>
      <p class="muted">Generated artifacts of this type roll from these bonuses (common one, masterwork two, famed three, illustrious four):</p>
      <ul class="bonuses">${rolls.map((r) => `<li>${modifierLine(r)}</li>`).join('')}</ul>
      ${rolls.length ? `<p class="muted">LOA makes one artifact of each rarity from this type, so content can give one by id without an &lt;Artifact&gt; for it:</p>
      <div class="chips">${RARITIES.map((r) => `<span class="chip"><code>${esc(entry.id)}_${r}</code></span>`).join(' ')}</div>` : ''}
    </div>
  </div>${genericView(el)}`;
}

const VENUES = { village: 'villages', town: 'towns', castle: 'castles' };

function activityView(entry) {
  const el = entry.el;
  const meter = el.getAttribute('result') === 'meter';
  const venues = (el.getAttribute('venue') || 'village').split(/\s+/).filter(Boolean).map((v) => VENUES[v] || v).join(', ');
  const places = (el.getAttribute('settlements') || '').split(/\s+/).filter(Boolean);
  const kids = (tag) => [...el.querySelectorAll(`:scope > ${tag}`)];
  const pursuits = S.entries.filter((e) => e.list === 'Activities/Pursuit' && e.el.getAttribute('activity') === entry.id);
  const label = (attr, fallback) => plain(el.getAttribute(attr)) || fallback;
  const pool = poolByPhase(el);
  const range = dilemmaRange(el);
  const fewest = drawCounts(phasesOf(el), SETTING_MIN);
  const most = drawCounts(phasesOf(el), SETTING_MAX);
  const problems = poolProblems(el);
  return `
  <div class="artifact-card">
    ${artImg(el.getAttribute('art'), 'art square', el.getAttribute('fallbackArt'))}
    <div>
      <div class="rarity">Activity · held near ${esc(venues)}${places.length ? ' (only ' + places.map((p) => esc(settlementName(p) || p)).join(', ') + ')' : ''}</div>
      <h2>${esc(plain(el.getAttribute('title')) || entry.id)}</h2>
      ${el.getAttribute('text') ? `<p>${richText(el.getAttribute('text'))}</p>` : ''}
      <div class="chips">${chips(el, ['cost', 'cooldownDays', 'travelDays', 'siteDays', 'minHours', 'maxHours', 'startEvent', 'category', 'minChance', 'maxChance', 'setting'])}</div>
      <p class="muted">${meter
        ? `Ends on a <b>meter</b> (${esc(label('chanceLabel', 'Progress'))}): no roll; the meter's final value picks the outcome.`
        : `Ends on a <b>roll</b> against the ${esc(label('chanceLabel', 'Chance of success').toLowerCase())}: the margin (chance less roll) picks the outcome.`}
        A pursuit is called "${esc(label('pursuitLabel', 'Pursuit'))}"; while it is chosen the window says "${esc(label('choosingName', 'Choosing what to pursue'))}".</p>
    </div>
  </div>
  <div class="links">
    <div><div class="gsec-h">Phases and dilemmas</div><ul class="script">${pool.rows.map((r, i) => `<li><b>${esc(r.phase.name)}</b>: draws ${fewest[i] === most[i] ? fewest[i] : `${fewest[i]} to ${most[i]}`}${r.phase.stretch ? ' (can stretch)' : ''} from ${r.own.length ? r.own.map((d) => idLink(d.id)).join(', ') : 'no dilemmas of its own'}</li>`).join('') || '<li class="muted">None.</li>'}
      ${pool.everyPhase.length ? `<li><b>Any phase</b>: ${pool.everyPhase.map((d) => idLink(d.id)).join(', ')}</li>` : ''}</ul>
      <p class="small">${range.fewest === range.most ? `${range.fewest} dilemmas` : `${range.fewest} to ${range.most} dilemmas (Mod Options' Activity dilemmas, ${SETTING_MIN} to ${SETTING_MAX})`}, ${esc(lengthText(el, range.fewest))} of game time${range.most > range.fewest ? ` at ${range.fewest}` : ''}.</p>
      ${problems.length ? `<ul class="act-problems">${problems.map((p) => `<li>⚠️ ${esc(p)}</li>`).join('')}</ul>` : ''}</div>
    <div><div class="gsec-h">Outcomes, first reached wins</div><ul class="script">${kids('Outcome').map((o) => {
      const m = o.getAttribute('margin');
      const when = m == null ? 'otherwise' : meter ? `meter at least ${esc(m)}` : `margin at least ${esc(m)}`;
      const name = plain(o.getAttribute('name'));
      return `<li><b>${esc(o.getAttribute('id'))}</b>${name ? ` "${esc(name)}"` : ''}: ${when}${o.getAttribute('risks') ? ` (${esc(o.getAttribute('risks'))} risk)` : ''} → ${idLink(o.getAttribute('event') || '')}</li>`;
    }).join('') || '<li class="muted">None.</li>'}</ul></div>
    <div><div class="gsec-h">Pursuits${el.getAttribute('pursuitLabel') ? ` · ${esc(label('pursuitLabel', ''))}` : ''}</div><ul class="script">${pursuits.map((p) => `<li>${idLink(p.id)} <span class="muted">${esc(p.el.getAttribute('risk') || '')} risk${p.el.getAttribute('trophy') ? '' : ', no trophy'}</span></li>`).join('') || '<li class="muted">None yet: add a pursuit for each risk.</li>'}</ul></div>
  </div>${genericView(el)}`;
}

function pursuitView(entry) {
  const el = entry.el;
  const trophy = el.getAttribute('trophy');
  return `
  <div class="story-head">
    <div class="rarity">Pursuit · ${esc(el.getAttribute('risk') || '')} risk</div>
    <h2>${esc(plain(el.getAttribute('name')) || entry.id)}</h2>
    <div class="chips">${chips(el, ['activity', 'trophy', 'cultures', 'terrain', 'weight', 'setting'])}</div>
    <p class="muted">${trophy ? `The outcome's give_activity_trophy gives ${idLink(trophy)} at its rarity: ${RARITIES.map((r) => `<code>${esc(trophy)}_${r}</code>`).join(', ')}.` : 'No trophy: give_activity_trophy gives nothing for it, and the outcome events give their own rewards.'}</p>
  </div>${genericView(el)}`;
}

function autoBandsView(entry) {
  const el = entry.el;
  return `
  <div class="story-head">
    <div class="rarity">Auto-band rule${el.getAttribute('mode') === 'remove' ? ' · removes it' : ''}</div>
    <h2>${esc(entry.id)}</h2>
    <p>Once the game has loaded its troops, makes a band <code>${esc((entry.id.split(':')[0] || 'pack'))}:auto_&lt;troop id&gt;</code> for every troop that matches and that no &lt;Band&gt; names. A &lt;Band&gt; written for a troop always wins.</p>
  </div>${genericView(el)}`;
}

/** Looks like the in-game event window. */
export function eventWindow(el, opts = {}) {
  const options = [...el.querySelectorAll(':scope > Option')];
  return `
  <div class="event-window">
    ${artImg(el.getAttribute('art'), 'ev-art', el.getAttribute('fallbackArt'))}
    <div class="ev-body">
      <h2>${esc(plain(el.getAttribute('title')) || '(no title)')}</h2>
      <p>${richText(el.getAttribute('text') || '')}</p>
      <div class="ev-options">
        ${options.map((o) => {
          const check = o.querySelector(':scope > Check');
          return `<div class="ev-option" title="${esc(plain(o.getAttribute('tooltip') || ''))}">
            <span>${richText(o.getAttribute('text') || o.getAttribute('id'))}</span>
            ${check ? `<span class="odds">${esc(check.getAttribute('skill'))} ${esc(check.getAttribute('difficulty'))}</span>` : ''}
          </div>`;
        }).join('') || '<p class="muted">No options yet.</p>'}
      </div>
    </div>
  </div>`;
}

function optionDetails(o) {
  const check = o.querySelector(':scope > Check');
  const part = (tag) => (o.querySelector(`:scope > ${tag}`) ? `<div class="gsec"><div class="gsec-h">${sectionName(tag)}</div>${scriptList(o.querySelector(`:scope > ${tag}`))}</div>` : '');
  return `
  <div class="option-card">
    <div class="option-h"><code>${esc(o.getAttribute('id'))}</code> ${richText(o.getAttribute('text') || '')}</div>
    ${o.getAttribute('tooltip') ? `<div class="muted">Tooltip: ${richText(o.getAttribute('tooltip'))}</div>` : ''}
    ${o.getAttribute('trait') ? `<div>Traits: <b>${esc(o.getAttribute('trait'))}</b>${o.getAttribute('traitXp') ? ` (${esc(o.getAttribute('traitXp'))} XP)` : ''}</div>` : ''}
    ${check ? `<div>Skill check: <b>${esc(check.getAttribute('skill'))}</b> against ${esc(check.getAttribute('difficulty'))}${check.getAttribute('subject') ? ` (rolled by ${esc(check.getAttribute('subject').toUpperCase())})` : ''}</div>` : ''}
    ${part('ShowIf')}${part('ValidIf')}${part('Effects')}${part('OnFailure')}
    ${o.getAttribute('resultText') ? `<div class="result"><b>${check ? 'On success' : 'Then'}:</b> ${richText(o.getAttribute('resultText'))}</div>` : ''}
    ${o.getAttribute('failText') ? `<div class="result fail"><b>On failure:</b> ${richText(o.getAttribute('failText'))}</div>` : ''}
  </div>`;
}

function eventView(entry) {
  const el = entry.el;
  const trig = el.getAttribute('trigger') || 'daily';
  const scopes = [...el.querySelectorAll(':scope > Scope')];
  const showIf = el.querySelector(':scope > ShowIf');
  return `
  ${eventWindow(el)}
  <div class="facts">
    <span class="chip big ${trig === 'followup' ? 'scene' : ''}">${trig === 'followup' ? '🎬 Scene (only shown by a story, decision or effect)' : `🎲 Random: ${esc(humanise(trig))}`}</span>
    ${el.getAttribute('waitForSettlement') ? `<span class="chip big">📍 Waits until you are in ${placeTxt(el, 'waitForSettlement')}</span>` : ''}
    ${chips(el, ['category', 'weight', 'cooldownDays', 'actor', 'setting'])}
  </div>
  ${scopes.length ? `<div class="gsec"><div class="gsec-h">Characters</div><ul class="script">${scopes.map((s) => `<li><span class="var">{${esc(s.getAttribute('name').toUpperCase())}}</span> is ${esc(humanise(s.getAttribute('pick')))}${s.getAttribute('optional') === 'true' ? ' (optional)' : ''}${s.children.length ? scriptList(s) : ''}</li>`).join('')}</ul></div>` : ''}
  ${showIf ? `<div class="gsec"><div class="gsec-h">Fires only if</div>${scriptList(showIf)}</div>` : ''}
  <div class="gsec-h">Options</div>
  ${[...el.querySelectorAll(':scope > Option')].map(optionDetails).join('')}`;
}

function decisionView(entry) {
  const el = entry.el;
  const part = (tag, label) => (el.querySelector(`:scope > ${tag}`) ? `<div class="gsec"><div class="gsec-h">${label}</div>${scriptList(el.querySelector(`:scope > ${tag}`))}</div>` : '');
  return `
  <div class="artifact-card">
    ${artImg(el.getAttribute('art'), 'art square', el.getAttribute('fallbackArt'))}
    <div>
      <div class="rarity">Decision${el.getAttribute('category') ? ' · ' + esc(plain(el.getAttribute('category'))) : ''}</div>
      <h2>${esc(plain(el.getAttribute('title')))}</h2>
      <p>${richText(el.getAttribute('text') || '')}</p>
      <div class="chips">${chips(el, ['cooldownDays', 'aiWeight', 'setting'])}</div>
    </div>
  </div>
  ${part('ShowIf', 'Listed only if')}${part('ValidIf', 'Can be taken only if')}${part('Effects', 'Effects')}`;
}

function upgradeView(entry) {
  const el = entry.el;
  const tiers = [...el.querySelectorAll(':scope > Tier')];
  const atts = [...el.querySelectorAll(':scope > Attachment')];
  return `
  <div class="artifact-card">
    ${artImg(el.getAttribute('art'), 'art square', el.getAttribute('fallbackArt'))}
    <div>
      <div class="rarity">Camp building${el.getAttribute('order') ? ' · order ' + esc(el.getAttribute('order')) : ''}</div>
      <h2>${esc(plain(el.getAttribute('name')))}</h2>
      <p>${richText(el.getAttribute('description') || '')}</p>
    </div>
  </div>
  <table class="tiers"><tr><th>Tier</th><th>Gold</th><th>Days</th><th>Whole bonus at this tier</th></tr>
  ${tiers.map((t, i) => `<tr><td>${i + 1}</td><td>${esc(t.getAttribute('gold'))}</td><td>${esc(t.getAttribute('days'))}</td><td>${[...t.children].map(modifierLine).join('<br>')}</td></tr>`).join('')}
  </table>
  ${atts.length ? `<div class="gsec-h">Attachments</div><div class="att-grid">${atts.map((a) => `
    <div class="att">
      ${artImg(a.getAttribute('art'), 'art small')}
      <div><b>${esc(plain(a.getAttribute('name')))}</b> <span class="muted">${esc(a.getAttribute('gold') || '')} gold · ${esc(a.getAttribute('days') || '')} days</span>
      <div class="muted">${richText(a.getAttribute('description') || '')}</div>
      ${[...a.children].map((m) => `<div>${modifierLine(m)}</div>`).join('')}
      <div class="chips">${chips(a, ['purpose', 'officer'])}</div></div>
    </div>`).join('')}</div>` : ''}`;
}

// ---------- stories ----------

/** Where each stage goes: [{ from, to, kind, label }]. */
export function chainEdges(chain) {
  const edges = [];
  for (const st of chain.querySelectorAll(':scope > Stage')) {
    const from = st.getAttribute('id');
    for (const c of st.children) {
      const to = c.getAttribute('next');
      if (!to) continue;
      if (c.nodeName === 'OnSuccess') edges.push({ from, to, kind: 'success', label: '' });
      else if (c.nodeName === 'OnExpire') edges.push({ from, to, kind: 'expire', label: 'time out' });
      else if (c.nodeName === 'OnFail') edges.push({ from, to, kind: 'fail', label: 'failed' });
      else if (c.nodeName === 'Branch') edges.push({ from, to, kind: 'branch', label: c.getAttribute('option') + (c.getAttribute('result') ? ` (${c.getAttribute('result')})` : '') });
    }
  }
  return edges;
}

export const OBJECTIVE = {
  travel_to: { label: 'Go to a place', icon: '🧭' },
  talk_to: { label: 'Talk to someone', icon: '💬' },
  defeat_party: { label: 'Defeat a party', icon: '⚔️' },
  event: { label: 'A scene plays', icon: '🎬' },
  condition: { label: 'Until something is true', icon: '✔️' },
  wait: { label: 'Wait some days', icon: '⏳' },
};

export function objectiveSummary(obj) {
  if (!obj) return '🏁 Ending';
  const t = obj.getAttribute('type');
  const o = OBJECTIVE[t] || { label: t, icon: '•' };
  let what = '';
  if (t === 'travel_to') what = settlementName(obj.getAttribute('settlement')) || obj.getAttribute('settlement') || (obj.getAttribute('scope') || '').toUpperCase();
  else if (t === 'talk_to') what = (obj.getAttribute('scope') || '').toUpperCase();
  else if (t === 'defeat_party') what = lookup(obj.getAttribute('spawn'))?.label || obj.getAttribute('spawn') || '';
  else if (t === 'event') what = lookup(obj.getAttribute('event'))?.label || obj.getAttribute('event') || '';
  else if (t === 'wait') what = (obj.getAttribute('days') || '?') + ' days';
  return `${o.icon} ${what || o.label}`;
}

/** A left-to-right map of a story's stages. Returns SVG markup. */
export function chainGraph(chain, selected) {
  const stages = [...chain.querySelectorAll(':scope > Stage')];
  if (!stages.length) return '<p class="muted">No stages yet.</p>';
  const ids = stages.map((s) => s.getAttribute('id'));
  const edges = chainEdges(chain);
  // depth: main paths first (success and branches), then time-outs and failures
  const depth = new Map([[ids[0], 0]]);
  for (const pass of [['success', 'branch'], ['success', 'branch', 'expire', 'fail']]) {
    let changed = true;
    let guard = 0;
    while (changed && guard++ < 50) {
      changed = false;
      for (const e of edges) {
        if (!pass.includes(e.kind) || !depth.has(e.from) || !ids.includes(e.to)) continue;
        const d = depth.get(e.from) + 1;
        if (!depth.has(e.to) || (pass.length === 2 && depth.get(e.to) < d && d < ids.length)) { if (depth.get(e.to) !== d) { depth.set(e.to, d); changed = true; } }
      }
    }
  }
  let maxD = Math.max(...depth.values());
  for (const id of ids) if (!depth.has(id)) depth.set(id, ++maxD); // unreachable stages at the end
  const cols = new Map();
  for (const id of ids) { const d = depth.get(id); if (!cols.has(d)) cols.set(d, []); cols.get(d).push(id); }
  const W = 190, H = 62, GX = 70, GY = 26, PAD = 20;
  const pos = new Map();
  for (const [d, list] of cols) list.forEach((id, i) => pos.set(id, { x: PAD + d * (W + GX), y: PAD + i * (H + GY) }));
  const width = PAD * 2 + (Math.max(...cols.keys()) + 1) * (W + GX) - GX;
  const height = PAD * 2 + Math.max(...[...cols.values()].map((l) => l.length)) * (H + GY) - GY + 30;
  const color = { success: '#4caf7a', branch: '#5b9bd5', expire: '#9a9a9a', fail: '#d0605e' };
  const paths = edges.filter((e) => pos.has(e.to) && pos.has(e.from)).map((e, i) => {
    const a = pos.get(e.from), b = pos.get(e.to);
    let d, lx, ly;
    if (b.x > a.x) {
      const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2;
      d = `M${x1},${y1} C${x1 + GX / 2},${y1} ${x2 - GX / 2},${y2} ${x2},${y2}`;
      lx = (x1 + x2) / 2; ly = (y1 + y2) / 2 - 4;
    } else {
      // backwards or same column: loop under the boxes
      const x1 = a.x + W / 2, y1 = a.y + H, x2 = b.x + W / 2, y2 = b.y + H;
      const low = Math.max(y1, y2) + 24 + (i % 3) * 6;
      d = `M${x1},${y1} C${x1},${low} ${x2},${low} ${x2},${y2}`;
      lx = (x1 + x2) / 2; ly = low - 4;
    }
    const dash = e.kind === 'expire' || e.kind === 'fail' ? 'stroke-dasharray="5 4"' : '';
    return `<path d="${d}" fill="none" stroke="${color[e.kind]}" stroke-width="2" ${dash} marker-end="url(#arr-${e.kind})"/>` +
      (e.label ? `<text x="${lx}" y="${ly}" class="elabel" fill="${color[e.kind]}">${esc(e.label)}</text>` : '');
  }).join('');
  const boxes = stages.map((st, i) => {
    const id = st.getAttribute('id');
    const p = pos.get(id);
    const obj = st.querySelector(':scope > Objective');
    const ending = !obj;
    const cls = ['stage-box', ending ? 'ending' : '', i === 0 ? 'first' : '', id === selected ? 'selected' : ''].join(' ');
    return `<g class="${cls}" data-stage="${esc(id)}" transform="translate(${p.x},${p.y})">
      <rect width="${W}" height="${H}" rx="8"/>
      <text x="10" y="20" class="sid">${i === 0 ? '▶ ' : ''}${esc(id)}${st.getAttribute('days') ? `  ·  ${esc(st.getAttribute('days'))}d` : ''}</text>
      <text x="10" y="42" class="sobj">${esc(truncate(objectiveSummary(obj), 26))}</text>
    </g>`;
  }).join('');
  const markers = Object.entries(color).map(([k, c]) => `<marker id="arr-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`).join('');
  return `<svg class="chain-graph" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${markers}</defs>${paths}${boxes}</svg>
  <div class="legend"><span style="color:${color.success}">━ done</span> <span style="color:${color.branch}">━ player's choice</span> <span style="color:${color.expire}">╍ time runs out</span> <span style="color:${color.fail}">╍ failed</span> <span>▶ first stage</span> <span class="end-key">▭ ending</span></div>`;
}

const truncate = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

function chainView(entry) {
  const el = entry.el;
  const entries = [...el.querySelectorAll(':scope > Entry')];
  const scopes = [...el.querySelectorAll(':scope > SaveScope')];
  const starters = (S.usedBy.get(entry.id) || []).filter((u) => u.entry.id !== entry.id);
  const stages = [...el.querySelectorAll(':scope > Stage')];
  return `
  <div class="story-head">
    <div class="rarity">Story${el.getAttribute('repeatable') === 'true' ? ' · repeatable' : ''}</div>
    <h2>${esc(plain(el.getAttribute('journalTitle')) || entry.id)}</h2>
    <p>${richText(el.getAttribute('journalText') || '')}</p>
  </div>
  <div class="gsec"><div class="gsec-h">How it starts</div><ul class="script">
    ${entries.map((e) => `<li>${e.getAttribute('type') === 'decision' ? `Taking the decision ${idLink(e.getAttribute('decision'))}` : e.getAttribute('type') === 'event_option' ? `Choosing <b>${esc(e.getAttribute('option'))}</b> in ${idLink(e.getAttribute('event'))}` : genericLine(e)}</li>`).join('')}
    ${starters.map((u) => `<li>${esc(kindInfo(u.entry.kind).one)} ${idLink(u.entry.id)} (${esc(u.el.nodeName)} ${esc(u.attr)})</li>`).join('')}
    ${!entries.length && !starters.length ? '<li class="muted">Nothing starts it yet. Use the console: <code>loa.start_chain ' + esc(entry.id) + '</code></li>' : ''}
  </ul></div>
  ${scopes.length ? `<div class="gsec"><div class="gsec-h">Characters kept for the whole story</div><ul class="script">${scopes.map((s) => `<li><span class="var">{${esc(s.getAttribute('name').toUpperCase())}}</span> is ${esc(humanise(s.getAttribute('pick') || ''))}${scriptList(s)}</li>`).join('')}</ul></div>` : ''}
  <div class="gsec-h">Story map</div>
  <div class="graph-wrap">${chainGraph(el)}</div>
  <div class="gsec-h">Stages</div>
  ${stages.map((st) => stageCard(st)).join('')}`;
}

export function stageCard(st) {
  const obj = st.querySelector(':scope > Objective');
  const start = st.querySelector(':scope > OnStart');
  const exits = [...st.children].filter((c) => c.getAttribute('next'));
  return `
  <div class="stage-card ${obj ? '' : 'ending'}" data-stage="${esc(st.getAttribute('id'))}">
    <div class="option-h"><code>${esc(st.getAttribute('id'))}</code> ${obj ? esc(objectiveSummary(obj)) : '🏁 Ending'} ${st.getAttribute('days') ? `<span class="chip">${esc(st.getAttribute('days'))} days</span>` : ''}</div>
    <p>${richText(st.getAttribute('text') || '')}</p>
    ${obj ? `<div>Objective: <b>${esc(OBJECTIVE[obj.getAttribute('type')]?.label || obj.getAttribute('type'))}</b> ${obj.getAttribute('text') ? `“${esc(plain(obj.getAttribute('text')))}”` : ''} ${chips(obj, ['settlement', 'scope', 'spawn', 'tier', 'event', 'days'])}</div>` : ''}
    ${start ? `<div class="gsec"><div class="gsec-h">${obj ? 'When it starts' : 'Rewards and results'}</div>${scriptList(start)}</div>` : ''}
    ${exits.length ? `<div class="exits">${exits.map((x) => `<span class="chip exit-${x.nodeName}">${x.nodeName === 'Branch' ? `choice <b>${esc(x.getAttribute('option'))}</b>` : esc(sectionName(x.nodeName))} → <b>${esc(x.getAttribute('next'))}</b></span>`).join(' ')}</div>` : ''}
  </div>`;
}

function spawnView(entry) {
  const el = entry.el;
  return `
  <div class="story-head">
    <div class="rarity">Map party · ${esc(el.getAttribute('behaviour') || '')}</div>
    <h2>${esc(plain(el.getAttribute('name')) || entry.id)}</h2>
    <div class="chips">${chips(el, ['clan', 'template', 'strength', 'min', 'max', 'distance', 'lifetime', 'tracked', 'artifact', 'artifact_chance'])}</div>
  </div>${genericView(el)}`;
}

/** How a contract is won, by its type. Only the types that use a spawn, item or target say so. */
function contractHow(el) {
  const type = el.getAttribute('type') || 'beat_parties';
  const need = (a, what) => (el.getAttribute(a) ? (S.byId.has(el.getAttribute(a)) ? idLink(el.getAttribute(a)) : `<code>${esc(el.getAttribute(a))}</code>`) : `<span class="neg">(no ${what} set)</span>`);
  const where = el.getAttribute('target') === 'town' ? 'the town' : 'one of its villages';
  const tiers = [...el.querySelectorAll(':scope > Tier')];
  const amounts = (unit) => (tiers.some((t) => t.getAttribute('amount')) ? tiers.map((t) => `<b>${esc(t.getAttribute('amount') || '?')}</b>`).join(' / ') + ` ${unit} by tier` : `<span class="neg">(no amount set on its tiers)</span>`);
  const scene = (tag) => el.querySelector(`:scope > ${tag}`)?.getAttribute('event');
  const sceneLink = (tag, what) => (scene(tag) ? idLink(scene(tag)) : `<span class="neg">(no &lt;${tag}&gt; ${what} set)</span>`);
  if (type === 'task') {
    const ids = [...el.querySelectorAll(':scope > OnAccept Effect[type="start_event"]')].map((x) => x.getAttribute('event') || '').join(' ');
    const n = ids.split(/\s+/).filter(Boolean).length;
    return `A skill check in the giver's town, settled by ${n > 1 ? `one of ${idList(ids)}` : n ? `the dilemma ${idList(ids)}` : '<span class="neg">its dilemma (none started in OnAccept)</span>'}. Fails if time runs out first.`;
  }
  return {
    beat_parties: () => `Beat every party it spawns (${need('spawn', 'party')}) near ${where}.`,
    clear_the_road: () => `Beat every party it spawns (${need('spawn', 'party')}) near ${where}.`,
    deliver: () => `Bring ${need('item', 'item')} to ${el.getAttribute('target') === 'castle' ? 'a castle near the town' : 'the town'} and hand it over.`,
    escort: () => `See the caravan ${need('spawn', 'caravan')} safely to a nearby town.`,
    missive: () => 'Carry a letter to a lord near the town.',
    clear_hideout: () => (el.getAttribute('quiet') === 'true' ? 'Clear the nearest bandit hideout. Pays the exceptional reward only for the night approach, not a direct assault.' : 'Clear the nearest bandit hideout.'),
    war: () => `Mercenary work against a kingdom at war with the town: ${el.getAttribute('goal') ? `<b>${esc(humanise(el.getAttribute('goal')))}</b>` : '<span class="neg">(no goal set)</span>'}.`,
    transport: () => "Carry the giver's goods to another town of the faction.",
    escort_person: () => 'Bring a townsperson to another town of the faction.',
    defend_raid: () => `Beat the raiders (${need('spawn', 'party')}) before they loot one of the town's villages.`,
    scholar_tour: () => `Visit three towns of different cultures, settled at each by ${sceneLink('Tour', 'stop event')}, then return.`,
    prison_break: () => 'Free a prisoner held in a dungeon.',
    village_rescue: () => `Find the way into the villa through ${sceneLink('Scene', 'clue event')}, then free the captive inside.`,
    pirate_bounty: () => 'Hunt down a pirate crew at sea. Needs War Sails and a ship.',
    party_bounty: () => 'Beat a named bandit or deserter party already on the map near the town.',
    win_board_game: () => 'Win a board game against the giver.',
    take_alley: () => "Take an alley from the town's gang.",
    smith_weapon: () => 'Forge a weapon for the giver.',
    win_tournament: () => 'Win a tournament.',
    trade_profit: () => `Make a trading profit of ${amounts('denars')}: goods bought cheap and sold dear.`,
    scout_army: () => `Keep an enemy army near the town in sight on the map for ${amounts('hours')}. Fighting any of its lords fails it.`,
    disguise_contact: () => 'Go into a nearby town in disguise and set up a contact there. Needs the game\'s disguise mission.',
    house_job: () => `Go into the house LOA opens in the town, where ${sceneLink('Scene', 'scene event')} settles the job.`,
  }[type]?.() || '';
}

function contractView(entry) {
  const el = entry.el;
  return `
  <div class="artifact-card">
    ${artImg(el.getAttribute('art'), 'art square')}
    <div>
      <div class="rarity">Contract · ${esc(humanise(el.getAttribute('type') || 'beat_parties'))}</div>
      <h2>${esc(plain(el.getAttribute('title')) || entry.id)}</h2>
      ${el.getAttribute('description') ? `<p>${richText(el.getAttribute('description'))}</p>` : ''}
      <p><b>How it's won:</b> ${contractHow(el)}</p>
      ${el.getAttribute('outcome') ? `<p class="muted">${richText(el.getAttribute('outcome'))}</p>` : ''}
      <div class="chips">${chips(el, ['givers', 'days', 'weight', 'purposes', 'setting'])}</div>
    </div>
  </div>
  ${genericView(el)}`;
}

/** A start's hero or one of its companions: who they are and what they're good at. */
function startPerson(el, title) {
  const who = [el.getAttribute('female') === 'true' ? 'woman' : el.getAttribute('female') === 'false' ? 'man' : '', el.getAttribute('age') ? `aged ${el.getAttribute('age')}` : ''].filter(Boolean).join(', ');
  const skills = [...el.children].filter((c) => c.nodeName === 'Skill').map((c) => `${esc(c.getAttribute('id'))} ${esc(c.getAttribute('value') || '')}${Number(c.getAttribute('focus')) ? ` <span class="muted">(${'•'.repeat(Number(c.getAttribute('focus')))})</span>` : ''}`);
  const traits = [...el.children].filter((c) => c.nodeName === 'Trait').map((c) => `${esc(c.getAttribute('id'))} ${Number(c.getAttribute('value')) > 0 ? '+' : ''}${esc(c.getAttribute('value') || '')}`);
  return `<div class="card"><div class="gsec-h">${title}</div>
    <h3>${esc(plain(el.getAttribute('name')) || '(no name)')}${el.getAttribute('scope') ? ` <span class="var">{${esc(el.getAttribute('scope').toUpperCase())}}</span>` : ''}</h3>
    ${who ? `<p class="muted">${esc(who)}</p>` : ''}
    ${skills.length ? `<p>${skills.join(' · ')}</p>` : ''}
    ${traits.length ? `<p class="muted">${traits.join(' · ')}</p>` : ''}
    <div class="chips">${chips(el, ['culture', 'template', 'equipment'])}</div>
  </div>`;
}

function startView(entry) {
  const el = entry.el;
  const hero = el.querySelector(':scope > Hero');
  const companions = [...el.children].filter((c) => c.nodeName === 'Companion');
  return `
  <div class="artifact-card">
    ${artImg(el.getAttribute('art'), 'art square', el.getAttribute('fallbackArt'))}
    <div>
      <div class="rarity">${esc(humanise(el.getAttribute('type') || 'start'))} start</div>
      <h2>${esc(plain(el.getAttribute('name')) || entry.id)}</h2>
      ${el.getAttribute('text') ? `<p>${richText(el.getAttribute('text'))}</p>` : ''}
      <div class="chips">${chips(el, ['culture', 'suggestedTown', 'storyLevel', 'setting'])}</div>
    </div>
  </div>
  ${hero ? startPerson(hero, 'The hero') : ''}
  ${companions.map((c) => startPerson(c, 'Companion: in the clan and party from day one')).join('')}
  ${genericView(el)}`;
}

function locationView(entry) {
  const el = entry.el;
  const at = el.getAttribute('settlement') || '';
  const trait = el.getAttribute('trait') || '';
  return `<div class="story-head">
    <div class="rarity">Location · ${esc(settlementName(at) || at || 'no settlement')}</div>
    <h2>${esc(entry.label)}</h2>
    <p>${richText(el.getAttribute('text') || '')}</p>
    <p class="small">First visit by each hero: <b class="pos">+${esc(el.getAttribute('xp') || '?')} XP</b> ${trait.includes(':') ? idLink(trait) : esc(humanise(trait))}.
      Shown with <code>${esc(el.getAttribute('event') || 'loa:location_visit')}</code>.</p>
  </div>`;
}

export function overview(entry) {
  const list = entry.list;
  let body;
  if (list === 'Artifacts/Artifact') body = artifactView(entry);
  else if (list === 'Artifacts/ArtifactType') body = artifactTypeView(entry);
  else if (list === 'Artifacts/ArtifactEquipment') body = equipmentView(entry);
  else if (list === 'Events/Event') body = eventView(entry);
  else if (list === 'Decisions/Decision') body = decisionView(entry);
  else if (list === 'Camp/Upgrade') body = upgradeView(entry);
  else if (list === 'Chains/Chain') body = chainView(entry);
  else if (list === 'Spawns/Spawn') body = spawnView(entry);
  else if (list === 'Locations/Location') body = locationView(entry);
  else if (list === 'Starts/Start') body = startView(entry);
  else if (list === 'Contracts/Contract') body = contractView(entry);
  else if (list === 'Activities/Activity') body = activityView(entry);
  else if (list === 'Activities/Pursuit') body = pursuitView(entry);
  else if (list === 'Bands/AutoBands') body = autoBandsView(entry);
  else body = `<div class="story-head"><div class="rarity">${esc(kindInfo(entry.kind).label)}</div><h2>${esc(entry.label)}</h2>${entry.el.getAttribute('description') ? `<p>${richText(entry.el.getAttribute('description'))}</p>` : ''}</div>${genericView(entry.el)}`;
  return body + linksSection(entry);
}

function linksSection(entry) {
  const uses = usesOf(entry);
  const used = (S.usedBy.get(entry.id) || []).filter((u) => u.entry !== entry);
  if (!uses.length && !used.length) return '';
  const dedupe = (arr) => [...new Map(arr.map((u) => [u.entry.id + u.entry.source.key, u])).values()];
  return `<div class="links">
    ${used.length ? `<div><div class="gsec-h">Used by</div><ul class="script">${dedupe(used).map((u) => `<li>${esc(kindInfo(u.entry.kind).one)}: ${idLink(u.entry.id)} <span class="muted">${u.entry.source.isLoa ? '' : '(' + esc(u.entry.source.label) + ')'}</span></li>`).join('')}</ul></div>` : ''}
    ${uses.length ? `<div><div class="gsec-h">Uses</div><ul class="script">${uses.map((u) => `<li>${esc(kindInfo(lookup(u.id).kind).one)}: ${idLink(u.id)}</li>`).join('')}</ul></div>` : ''}
  </div>`;
}
