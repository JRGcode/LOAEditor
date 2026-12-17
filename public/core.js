// Shared state, the content index and small helpers every view uses.
import { parseXml, plain, textId, easyArtifactId, escapeHtml, slug } from './xml.js';

export const S = {
  raw: null,          // what /api/state returned
  schemas: null,      // SchemaSet
  sources: [],        // { key, label, packId, folder, readonly, files: [File] }
  entries: [],        // every top-level content element
  byId: new Map(),    // id → [Entry]
  usedBy: new Map(),  // id → [{ entry, el, attr }]
  activePack: null,   // folder of the pack new content goes into
  localizable: new Set(), // "Tag@attr" pairs LOA writes with {=text ids}
  seenValues: new Map(),  // "attr" → Set of values used anywhere
  generated: new Map(), // generated artifact id → { type: Entry, rarity }
  onNavigate: null,
  onDirty: null,
};

// ---------- api ----------

export async function api(name, body) {
  const res = await fetch('/api/' + name, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

// art saved this session gets a fresh URL, so a page that already showed the old picture loads the new one
const artVersions = new Map();
export const bumpArt = (p) => artVersions.set(p, (artVersions.get(p) || 0) + 1);
export const artUrl = (p) => (p ? '/art/' + p.split('/').map(encodeURIComponent).join('/') + (artVersions.has(p) ? '?v=' + artVersions.get(p) : '') : '');

// ---------- the kinds of content ----------

// Friendly names for each kind of entry, as "<file root>/<element>". Order here is the sidebar's order.
export const KINDS = [
  { group: 'Stories', kind: 'Chains/Chain', label: 'Stories', one: 'story', icon: '📜', blurb: 'Narrative chains: stages, objectives, branches and endings told over weeks of play.' },
  { group: 'Stories', kind: 'Events/Event', label: 'Events & scenes', one: 'event', icon: '❗', blurb: 'Pop-up dilemmas with options. Random ones fire by trigger; followup ones are scenes a story or effect shows.' },
  { group: 'Stories', kind: 'Decisions/Decision', label: 'Decisions', one: 'decision', icon: '⚖️', blurb: 'Actions on the camp screen\'s Decisions tab.' },
  { group: 'Stories', kind: 'Dialogues/Dialogue', label: 'Dialogues', one: 'dialogue', icon: '💬', blurb: 'Conversation trees played in Bannerlord\'s own conversations.' },
  { group: 'Stories', kind: 'Starts/Start', label: 'Starts', one: 'start', icon: '🚩', blurb: 'Choices on LOA\'s start screen.' },
  { group: 'Stories', kind: 'Events/Category', label: 'Event categories', one: 'event category', icon: '🗂️', blurb: 'Events in a category share a cooldown.' },
  { group: 'Artifacts', kind: 'Artifacts/Artifact', alias: ['EasyArtifacts/Artifact'], label: 'Artifacts', one: 'artifact', icon: '🗡️', blurb: 'Items the adventurer or the camp equips for bonuses.' },
  { group: 'Artifacts', kind: 'Artifacts/ArtifactType', label: 'Artifact types', one: 'artifact type', icon: '🧩', blurb: 'A slot\'s name and the bonuses generated artifacts roll.' },
  { group: 'Artifacts', kind: 'Artifacts/ArtifactEquipment', label: 'Equipment silhouettes', one: 'equipment silhouette', icon: '👤', blurb: 'Replace the image behind the equipment slots.' },
  { group: 'Artifacts', kind: 'Artifacts/ArtifactNames', label: 'Name lists', one: 'name list', icon: '🔤', blurb: 'Words generated artifact names use, per culture.' },
  { group: 'Artifacts', kind: 'Artifacts/ArtifactCommission', label: 'Expeditions', one: 'expedition', icon: '🧭', blurb: 'Commissions that send a traveller to find an artifact.' },
  { group: 'Camp', kind: 'Camp/Upgrade', label: 'Camp buildings', one: 'camp building', icon: '⛺', blurb: 'Upgrades with up to five tiers and attachments.' },
  { group: 'Camp', kind: 'Camp/Officer', label: 'Officer posts', one: 'officer post', icon: '🎖️', blurb: 'Posts an attachment opens for a companion.' },
  { group: 'Camp', kind: 'Camp/Purpose', label: 'Company purposes', one: 'purpose', icon: '🎯', blurb: 'What the company is for, with its bonuses.' },
  { group: 'Camp', kind: 'Camp/CultureNames', label: 'Camp names', one: 'name list', icon: '🏷️', blurb: 'Culture-flavoured names for the camp.' },
  { group: 'Activities', kind: 'Activities/Activity', label: 'Activities', one: 'activity', icon: '🏹', blurb: 'Outings planned from the camp, such as the hunt: a site, phases of dilemmas and a roll or meter that picks the outcome.' },
  { group: 'Activities', kind: 'Activities/Pursuit', label: 'Pursuits', one: 'pursuit', icon: '🎯', blurb: 'What an activity offers to go after at its site: the hunt\'s quarry, a course of study. Each has a risk and an optional trophy.' },
  { group: 'World', kind: 'Contracts/Contract', label: 'Contracts', one: 'contract', icon: '📃', blurb: 'Jobs town notables post on the board.' },
  { group: 'World', kind: 'Rewards/RewardTable', label: 'Reward tables', one: 'reward table', icon: '🎁', blurb: 'Weighted rewards a pick of three draws from.' },
  { group: 'World', kind: 'Locations/Location', label: 'Locations', one: 'location', icon: '📍', blurb: 'Places that give trait XP the first time each hero visits, such as the realm capitals.' },
  { group: 'World', kind: 'Spawns/Spawn', label: 'Map parties', one: 'map party', icon: '🐺', blurb: 'Parties contracts, events and stories put on the map.' },
  { group: 'World', kind: 'Bands/Band', label: 'Bands', one: 'band', icon: '🛡️', blurb: 'Troop bands the camp recruits and rewards hand out.' },
  { group: 'World', kind: 'Bands/AutoBands', label: 'Auto-band rules', one: 'auto-band rule', icon: '🪄', blurb: 'Rules that make a band for every game troop no band names, so an overhaul\'s troops need no band each.' },
  { group: 'World', kind: 'Adventurers/Goal', label: 'Adventurer goals', one: 'goal', icon: '🗺️', blurb: 'Goals NPC adventurer companies follow.' },
  { group: 'World', kind: 'Adventurers/Job', label: 'Adventurer jobs', one: 'job', icon: '⚒️', blurb: 'Named jobs for NPC adventurers.' },
  { group: 'World', kind: 'Adventurers/Adventurer', label: 'Named adventurers', one: 'named adventurer', icon: '🧔', blurb: 'NPC adventurer companies with a name and bands of their own, which a story or event puts on the map.' },
  { group: 'World', kind: 'Adventurers/Nickname', label: 'Company nicknames', one: 'nickname', icon: '📛', blurb: 'Names NPC adventurer companies take, per culture.' },
  { group: 'World', kind: 'CompanionArchetypes/Archetype', label: 'Companion archetypes', one: 'companion archetype', icon: '🧑‍🤝‍🧑', blurb: 'Kinds of companion the companion search finds, with their skills.' },
  { group: 'Intrigue', kind: 'Secrets/Secret', label: 'Secrets', one: 'secret', icon: '🤫', blurb: 'Secrets lords and notables keep.' },
  { group: 'Intrigue', kind: 'Traits/Trait', label: 'Trait bonuses', one: 'trait', icon: '🧠', blurb: 'What each level of a personality trait gives the player.' },
  { group: 'Intrigue', kind: 'Traits/LeveledTrait', label: 'Leveled traits', one: 'leveled trait', icon: '🏅', blurb: 'Traits the player earns xp in, from contracts, decisions, events and stories, with bonuses per level.' },
  { group: 'Advanced', kind: 'Scripts/ScriptedCondition', label: 'Scripted conditions', one: 'scripted condition', icon: '⚙️', blurb: 'Named conditions other content reuses.' },
  { group: 'Advanced', kind: 'Scripts/ScriptedEffect', label: 'Scripted effects', one: 'scripted effect', icon: '⚙️', blurb: 'Named effects other content reuses.' },
];

export function kindInfo(kind) {
  const k = KINDS.find((x) => x.kind === kind || (x.alias || []).includes(kind));
  if (k) return k;
  const [root, tag] = kind.split('/');
  return { group: 'Other', kind, label: `${tag} (${root})`, one: tag, icon: '•', blurb: '' };
}

/** The list a kind shows in (easy artifacts list with artifacts). */
export const listKey = (kind) => kindInfo(kind).kind;

// ---------- files and entries ----------

export function makeFile(source, path, text) {
  const f = { source, path, text, doc: null, root: null, error: null, dirty: false, isNew: false };
  try {
    f.doc = parseXml(text);
    f.root = f.doc.documentElement.nodeName;
  } catch (e) {
    f.error = e.message;
  }
  return f;
}

export function loadSources(raw) {
  const sources = [];
  if (raw.loa) {
    // LOA is read-only unless the server says this copy may edit it (editLoa in config.json, the repo only)
    const src = { key: 'loa', label: 'LOA', packId: 'loa', folder: raw.loa.folder, isLoa: true, readonly: !raw.loa.editable, files: [], dir: raw.loa.dir };
    src.files = raw.loa.files.map((f) => makeFile(src, f.path, f.text));
    sources.push(src);
  }
  for (const p of raw.packs) {
    const src = { key: 'pack:' + p.folder, label: p.name, packId: p.packId, folder: p.folder, readonly: false, files: [], dir: p.dir };
    src.files = p.files.map((f) => makeFile(src, f.path, f.text));
    sources.push(src);
  }
  S.sources = sources;
  if (!sources.some((s) => s.folder === S.activePack)) S.activePack = (sources.find((s) => !s.readonly && !s.isLoa) || sources.find((s) => !s.readonly))?.folder || null;
}

export const activeSource = () => (S.activePack && S.sources.find((s) => !s.readonly && s.folder === S.activePack)) || null;

/** The id an entry is known by. Easy artifacts without one get theirs from the pack id and name. */
export function entryId(el, file) {
  const id = el.getAttribute('id');
  if (id) return id;
  if (file?.root === 'EasyArtifacts' && el.getAttribute('name')) return easyArtifactId(file.source.packId, el.getAttribute('name'));
  return '';
}

export function entryLabel(el) {
  for (const a of ['title', 'name', 'journalTitle']) {
    const v = el.getAttribute(a);
    if (v) return plain(v);
  }
  const id = el.getAttribute('id') || '';
  return id.includes(':') ? humanise(id.split(':')[1]) : id || el.nodeName;
}

export const humanise = (s) => (s || '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export function buildIndex() {
  const entries = [];
  const byId = new Map();
  const localizable = new Set();
  const seen = new Map();
  for (const src of S.sources) {
    for (const file of src.files) {
      if (!file.doc) continue;
      const root = file.doc.documentElement;
      file.root = root.nodeName;
      for (const el of root.children) {
        const kind = `${root.nodeName}/${el.nodeName}`;
        const e = { source: src, file, el, kind, list: listKey(kind), id: entryId(el, file), label: entryLabel(el) };
        entries.push(e);
        if (e.id) { if (!byId.has(e.id)) byId.set(e.id, []); byId.get(e.id).push(e); }
      }
      // learn which attributes carry text ids and which values are in use
      for (const node of root.querySelectorAll('*')) {
        for (const a of node.attributes) {
          if (src.isLoa && a.value.startsWith('{=')) localizable.add(`${node.nodeName}@${a.name}`);
          if (!seen.has(a.name)) seen.set(a.name, new Map());
          const m = seen.get(a.name);
          m.set(a.value, (m.get(a.value) || 0) + 1);
        }
      }
    }
  }
  // Easy artifacts write text without ids: LOA makes them, so they are not "localizable" for us.
  // generated artifacts: every artifact type that rolls bonuses has "<type>_<rarity>" for each rarity, unless written out
  const generated = new Map();
  for (const e of entries) {
    if (e.list !== 'Artifacts/ArtifactType' || !e.id || e.el.getAttribute('mode') === 'remove' || !e.el.querySelector(':scope > Roll')) continue;
    for (const rarity of RARITIES) {
      const id = `${e.id}_${rarity}`;
      if (byId.has(id) && !generated.has(id)) continue;
      generated.set(id, { type: e, rarity });
      byId.set(id, [e]);
    }
  }
  S.generated = generated;
  // who refers to whom: any attribute whose value is a known id
  const usedBy = new Map();
  for (const e of entries) {
    for (const node of [e.el, ...e.el.querySelectorAll('*')]) {
      for (const a of node.attributes) {
        if (node === e.el && a.name === 'id') continue;
        for (const v of refValues(a)) {
          // skip only a true self-reference: a task contract and its dilemma share an id but are different entries
          if (!byId.has(v) || byId.get(v).every((x) => x === e)) continue;
          // a generated artifact is used through its type
          const key = generated.has(v) ? generated.get(v).type.id : v;
          if (!usedBy.has(key)) usedBy.set(key, []);
          usedBy.get(key).push({ entry: e, el: node, attr: a.name });
        }
      }
    }
  }
  S.entries = entries;
  S.byId = byId;
  S.usedBy = usedBy;
  if (localizable.size) S.localizable = localizable;
  S.seenValues = seen;
}

function refValues(a) {
  if (!a.value.includes(':') || a.value.startsWith('{=')) return [];
  return a.value.includes(' ') ? a.value.split(/\s+/) : [a.value];
}

export const RARITIES = ['common', 'masterwork', 'famed', 'illustrious'];

/** A generated artifact id ("loa:helm_famed") as "Helm (famed)", or null for any other id. */
export function generatedLabel(id) {
  const g = S.generated?.get(id);
  return g ? `${g.type.label} (${g.rarity})` : null;
}

/** Ids an entry refers to. */
export function usesOf(entry) {
  const out = [];
  for (const node of [entry.el, ...entry.el.querySelectorAll('*')]) {
    for (const a of node.attributes) {
      if (node === entry.el && a.name === 'id') continue;
      for (const v of refValues(a)) if (S.byId.has(v) && v !== entry.id && !out.some((o) => o.id === v)) out.push({ id: v, attr: a.name, el: node });
    }
  }
  return out;
}

/** The entry an id names, preferring the active pack (it overrides LOA). */
/** The entry an id names. kind (an entry list key) picks among entries of different kinds that share the id, such as a task contract and its dilemma. */
export function lookup(id, kind) {
  const all = S.byId.get(id);
  const list = kind && all ? all.filter((e) => e.list === kind) : all;
  if (!list || !list.length) return null;
  return list.find((e) => e.source.folder === S.activePack) || list.find((e) => !e.source.isLoa) || list[0];
}

export function entriesOfList(list) {
  return S.entries.filter((e) => e.list === list);
}

export function isLocalizable(tag, attr) {
  return S.localizable.has(`${tag}@${attr}`);
}

// ---------- making changes ----------

export function markDirty(file) {
  file.dirty = true;
  S.onDirty?.();
}

export function dirtyFiles() {
  return S.sources.flatMap((s) => s.files.filter((f) => f.dirty));
}

/** The pack file new content of a root type goes into, made if needed. */
export function targetFile(src, root, preferredPath) {
  if (preferredPath) {
    const f = src.files.find((x) => x.path === preferredPath);
    if (f) return f;
  } else {
    const f = src.files.find((x) => x.root === root && !x.error);
    if (f) return f;
  }
  const path = preferredPath || defaultPath(root);
  const file = makeFile(src, path, `<?xml version="1.0" encoding="utf-8"?>\n<${root}>\n</${root}>\n`);
  file.isNew = true;
  src.files.push(file);
  return file;
}

const FOLDERS = { EasyArtifacts: 'artifacts/easy_artifacts.xml', Artifacts: 'artifacts/artifacts.xml' };
export const defaultPath = (root) => FOLDERS[root] || `${root.toLowerCase()}/${root.toLowerCase()}.xml`;

/** Text ids: "{=<pack>_<entry>_<part>}". Adds one to every localizable attribute that lacks one. */
export function addTextIds(entry) {
  if (entry.file.root === 'EasyArtifacts') return 0;
  const pack = entry.source.packId;
  const local = (entry.id.split(':')[1] || slug(entry.label)).slice(0, 40);
  const used = new Set();
  for (const f of entry.source.files) {
    if (!f.doc) continue;
    for (const node of f.doc.querySelectorAll('*')) for (const a of node.attributes) { const t = textId(a.value); if (t) used.add(t); }
  }
  let added = 0;
  const walk = (node, prefix) => {
    for (const a of [...node.attributes]) {
      if (!isLocalizable(node.nodeName, a.name) || !a.value || a.value.startsWith('{=')) continue;
      let id = `${pack}_${local}${prefix}_${slug(a.name)}`;
      let n = 2;
      while (used.has(id)) id = `${pack}_${local}${prefix}_${slug(a.name)}_${n++}`;
      used.add(id);
      node.setAttribute(a.name, `{=${id}}${a.value}`);
      added++;
    }
    const counts = {};
    for (const c of node.children) {
      const tag = c.nodeName.toLowerCase();
      counts[tag] = (counts[tag] || 0) + 1;
      const name = c.getAttribute('id') || c.getAttribute('name') || (counts[tag] > 1 ? tag + counts[tag] : tag);
      walk(c, `${prefix}_${slug(name)}`);
    }
  };
  walk(entry.el, '');
  return added;
}

/** A fresh id in a pack's namespace that nothing uses yet. */
export function freshId(packId, base) {
  let local = slug(base) || 'new';
  let id = `${packId}:${local}`;
  let n = 2;
  while (S.byId.has(id)) id = `${packId}:${local}_${n++}`;
  return id;
}

// ---------- known value lists ----------

// Every stat key in LOA's StatKeys.cs.
export const STATS = [
  ['Travel', 'party_speed map_sight sea_speed ford_speed organized_march_speed'],
  ['Provisions', 'provisions_use provisions_capacity provisions_terrain_cost provisions_price hunting_provisions'],
  ['The company', 'roster_capacity party_healing party_morale recruit_wages'],
  ['Bands', 'band_unit_cap band_grow_cost band_recruit_cost band_refill_cost'],
  ['Battle', 'battle_deaths battle_gold battle_loot ransom_value troop_battle_xp attack_fatalities defence_fatalities siege_progress raid_progress raid_loot retreat_losses troop_battle_xp_infantry troop_battle_xp_archers troop_battle_xp_cavalry troop_battle_xp_horse_archers troop_battle_xp_veterans battle_deaths_infantry battle_deaths_archers battle_deaths_cavalry battle_deaths_horse_archers battle_deaths_veterans'],
  ['Troop damage', 'naval_troop_damage naval_troop_damage_taken ship_damage_taken protection_companion_damage recruit_damage_taken cultural_defence_damage rough_mixed_damage ford_damage terrain_damage_plains terrain_damage_taken_plains terrain_damage_forest terrain_damage_taken_forest terrain_damage_hills terrain_damage_taken_hills terrain_damage_snow terrain_damage_taken_snow terrain_damage_desert terrain_damage_taken_desert terrain_damage_steppe terrain_damage_taken_steppe terrain_damage_swamp terrain_damage_taken_swamp terrain_damage_river terrain_damage_taken_river troop_damage troop_damage_infantry troop_damage_archers troop_damage_cavalry troop_damage_horse_archers bandit_damage bandit_damage_taken troop_damage_veterans troop_damage_taken troop_damage_taken_infantry troop_damage_taken_archers troop_damage_taken_cavalry troop_damage_taken_horse_archers troop_damage_taken_veterans'],
  ['Troops and weapons in battle', 'troop_hit_points troop_hit_points_infantry troop_hit_points_archers troop_hit_points_cavalry troop_hit_points_horse_archers troop_hit_points_veterans swing_damage_one_handed swing_damage_two_handed swing_damage_polearm thrust_damage_polearm cavalry_mount_speed'],
  ['Party heroes in battle', 'party_hero_hit_points party_hero_skill_one_handed party_hero_skill_two_handed party_hero_skill_polearm party_hero_skill_bow party_hero_skill_crossbow party_hero_skill_throwing party_hero_skill_riding party_hero_skill_athletics'],
  ['Companions', 'companion_limit companion_hit_points companion_skill_xp companion_damage'],
  ["The hero's weapons", 'personal_one_handed_damage personal_one_handed_speed personal_two_handed_damage personal_two_handed_speed personal_polearm_damage personal_polearm_speed personal_bow_damage personal_bow_speed personal_crossbow_damage personal_crossbow_speed personal_throwing_damage personal_throwing_speed personal_bow_accuracy personal_crossbow_accuracy personal_throwing_accuracy'],
  ["The hero's body, gear and mount", 'personal_foot_speed personal_mount_speed personal_mount_maneuver personal_missile_speed personal_handling personal_weapon_weight personal_ammunition personal_shield_hit_points personal_mount_charge personal_mount_hit_points personal_knockback_resistance personal_knockdown_resistance personal_dismount_resistance personal_sneak_damage personal_ranged_damage'],
  ['The adventurer', 'hero_hit_points hero_skill_xp hero_skill_charm'],
  ['Contracts', 'contract_gold contract_prestige criminal_contract_gold criminal_contract_prestige lawful_contract_prestige contract_gold_beat_parties contract_gold_deliver contract_gold_escort contract_gold_missive contract_prestige_beat_parties contract_prestige_deliver contract_prestige_escort contract_prestige_missive'],
  ['Prestige', 'prestige_gain prestige_daily'],
  ['Checks and activities', 'roguery_check civil_engineering_check hunting_check hunt_chance'],
  ['Intrigue and persuasion', 'poetry_check poetry_relation persuasion_chance persuasion_critical_failure secret_reveal'],
  ['Artifacts', 'artifact_head_armour artifact_body_armour artifact_arm_armour artifact_leg_armour sword_damage artifact_wear artifact_repair_cost'],
  ['The camp', 'camp_slots camp_build_time'],
].map(([area, list]) => ({ area, stats: list.split(' ') }));
// The keys LOA builds per weapon family (ArtifactWeapons.cs) and per troop kind (TroopWeaponStats.cs).
const WEAPON_FAMILIES = 'sword dagger axe mace polearm bow crossbow sling javelin throwing_axe throwing_knife'.split(' ');
const TROOP_KINDS = 'infantry archers cavalry horse_archers veterans'.split(' ');
STATS.push(
  { area: 'One kind of weapon', stats: WEAPON_FAMILIES.flatMap((f) => ['damage', 'speed', 'accuracy', 'skill'].map((e) => `artifact_${f}_${e}`)) },
  { area: 'Troops with one kind of weapon', stats: TROOP_KINDS.flatMap((k) => [`troop_${k}_ammunition`, ...WEAPON_FAMILIES.map((f) => `troop_${k}_${f}_damage`)]) },
);

export const SKILLS = 'OneHanded TwoHanded Polearm Bow Crossbow Throwing Riding Athletics Crafting Scouting Tactics Roguery Charm Leadership Trade Steward Medicine Engineering Mariner Boatswain Shipmaster'.split(' ');
export const ATTRIBUTES = 'vigor control endurance cunning social intelligence'.split(' ');
export const TRAITS = 'mercy valor honor generosity calculating'.split(' ');
export const CULTURES = 'aserai battania empire khuzait sturgia vlandia nord'.split(' ');

/** What an attribute's value refers to, for pickers and links. Returns entry list keys. */
export const REF_ATTRS = {
  event: ['Events/Event'], chain: ['Chains/Chain'], artifact: ['Artifacts/Artifact'], spawn: ['Spawns/Spawn'],
  band: ['Bands/Band'], decision: ['Decisions/Decision'], secret: ['Secrets/Secret'], rewards: ['Rewards/RewardTable'],
  purpose: ['Camp/Purpose'], officer: ['Camp/Officer'], upgrade: ['Camp/Upgrade'], adventurer: ['Adventurers/Adventurer', 'Adventurers/Job'],
  goal: ['Adventurers/Goal'], dialogue: ['Dialogues/Dialogue'], start: ['Starts/Start'], trait: ['Traits/LeveledTrait'],
  artifacts: ['Artifacts/Artifact'], upgradeArtifacts: ['Artifacts/Artifact'], purposes: ['Camp/Purpose'], fallbackSpawn: ['Spawns/Spawn'], archetype: ['CompanionArchetypes/Archetype'],
  activity: ['Activities/Activity'], trophy: ['Artifacts/ArtifactType'], startEvent: ['Events/Event'],
};

export function refListsFor(tag, attr) {
  if (attr === 'category' && (tag === 'Event' || tag === 'Activity')) return ['Events/Category'];
  if (attr === 'type' && ['Artifact', 'ArtifactCommission'].includes(tag)) return ['Artifacts/ArtifactType'];
  if (attr === 'template' && tag === 'Spawn') return ['Bands/Band'];
  // scripts name a named NPC adventurer, never a job
  if (attr === 'adventurer' && (tag === 'Condition' || tag === 'Effect')) return ['Adventurers/Adventurer'];
  return REF_ATTRS[attr] || null;
}

/** Suggestions for an attribute: ids it can refer to, game objects, and values used elsewhere. */
/**
 * The scope names an element can use: its chain's kept characters or places, its event's characters, the scopes of
 * the stories that show that event, and "town" for places.
 */
function scopeNames(el, places) {
  const out = new Map();
  if (places) out.set('town', 'the town the player is in, or the one the event fired in');
  const add = (root) => {
    for (const c of root?.children || []) {
      if ((c.nodeName !== 'SaveScope' && c.nodeName !== 'Scope') || !c.getAttribute('name')) continue;
      const place = c.getAttribute('settlement');
      if (!!place === places) out.set(c.getAttribute('name'), place ? settlementName(place) || place : humanise(c.getAttribute('pick') || ''));
    }
  };
  add(el.closest('Chain'));
  const ev = el.closest('Event');
  if (ev) {
    add(ev);
    for (const u of S.usedBy.get(ev.getAttribute('id')) || []) if (u.entry.list === 'Chains/Chain') add(u.entry.el);
  }
  return out;
}

export function suggestions(tag, attr, el) {
  const out = new Map(); // value → label
  // scripts and an event's waitForSettlement name scopes, not game ids
  const script = tag === 'Condition' || tag === 'Effect';
  if (el?.closest && ((script && (attr === 'settlement' || attr === 'scope')) || (tag === 'Event' && attr === 'waitForSettlement'))) {
    for (const [k, v] of scopeNames(el, attr !== 'scope')) out.set(k, v);
  }
  const lists = refListsFor(tag, attr);
  if (lists) for (const e of S.entries) if (lists.includes(e.list) && e.id) out.set(e.id, e.label);
  if (lists?.includes('Artifacts/Artifact')) for (const id of S.generated?.keys() || []) out.set(id, generatedLabel(id));
  const g = S.raw?.game;
  if (attr === 'stat') for (const s of STATS.flatMap((x) => x.stats)) out.set(s, '');
  if (attr === 'skill') for (const s of SKILLS) out.set(s, '');
  if (script && attr === 'attribute') for (const a of ATTRIBUTES) out.set(a, '');
  if (attr === 'trait') for (const s of TRAITS) out.set(s, '');
  if (attr === 'culture') {
    if (g?.cultures?.length) for (const c of g.cultures) out.set(c.id, c.name + (c.dlc ? ` (${c.dlc})` : ''));
    else for (const c of CULTURES) out.set(c, '');
  }
  if (attr === 'settlement' && g && !script) for (const s of g.settlements) if (s.kind !== 'hideout') out.set(`${s.kind}:${s.id}`, placeLabel(s));
  // an activity's settlements: the places of its venues
  if (attr === 'settlements' && tag === 'Activity' && g) {
    const venues = (el?.getAttribute?.('venue') || 'village').split(/\s+/);
    for (const s of g.settlements) if (venues.includes(s.kind)) out.set(`${s.kind}:${s.id}`, placeLabel(s));
  }
  if (attr === 'suggestedTown' && g) for (const s of g.settlements) if (s.kind === 'town') out.set(`town:${s.id}`, placeLabel(s));
  if (attr === 'clan' && g) for (const c of g.clans) out.set(`clan:${c.id}`, c.name);
  if (attr === 'template' && g) for (const t of g.partyTemplates) out.set(`party_template:${t}`, '');
  const seen = S.seenValues.get(attr);
  if (seen && !(script && attr === 'attribute') && !['text', 'title', 'tooltip', 'resultText', 'failText', 'description', 'story', 'journalText', 'id', 'name'].includes(attr)) {
    for (const v of seen.keys()) if (!out.has(v) && v.length < 80 && !v.startsWith('{=') && !(script && attr === 'settlement' && v.includes(':'))) out.set(v, '');
  }
  return out;
}

/** A game settlement for a list: "Varcheg", "Agilting Castle", "Varagos (village of Pravend Castle)". */
export function placeLabel(s) {
  let label = s.name;
  if (s.kind === 'castle' && !/castle/i.test(label)) label += ' (castle)';
  if (s.kind === 'village') {
    const of = s.bound && S.raw?.game?.settlements.find((x) => x.id === s.bound);
    label += of ? ` (village of ${of.name})` : ' (village)';
  }
  return label;
}

/** A settlement reference such as "town:town_S1" as "Varcheg". */
export function settlementName(ref) {
  const id = (ref || '').replace(/^(town|castle|village|settlement):/, '');
  const s = S.raw?.game?.settlements.find((x) => x.id === id);
  return s ? s.name : null;
}

// ---------- small DOM helpers ----------

export { escapeHtml, plain, textId };

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function toast(msg, kind = 'info') {
  const box = document.getElementById('toasts');
  const t = h(`<div class="toast ${kind}">${escapeHtml(msg)}</div>`);
  box.appendChild(t);
  setTimeout(() => t.classList.add('gone'), 3500);
  setTimeout(() => t.remove(), 4000);
}

/** A link to an entry by id, or plain text when no entry has it. */
export function idLink(id, text) {
  const e = lookup(id);
  if (!e) {
    const town = settlementName(id);
    return `<code title="${escapeHtml(id)}">${escapeHtml(text || town || id)}</code>`;
  }
  const gen = generatedLabel(id);
  if (gen) return `<a href="#" class="ref" data-goto="${escapeHtml(e.id)}" title="${escapeHtml(id)}: made from its artifact type">${escapeHtml(text || gen)}</a>`;
  return `<a href="#" class="ref" data-goto="${escapeHtml(id)}" title="${escapeHtml(id)}">${escapeHtml(text || e.label)}</a>`;
}
