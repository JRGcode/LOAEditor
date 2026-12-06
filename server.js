// LOA Editor: a small local server with no dependencies.
//
//   node server.js            then open http://localhost:4317
//
// Point it at LOA (the repo, or the installed Modules/LOA folder) and at a folder for your packs.
// LOA's content is read only. Your packs are read and written. Settings live in config.json.

'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const zlib = require('zlib');
const os = require('os');

// Run from source (node server.js), everything sits beside this file. Run as the packaged app
// (one executable with the editor inside), your settings, packs and zips sit beside the
// executable, and the editor's own files are unpacked to a temp folder.
let sea = null;
try { sea = require('node:sea'); if (!sea.isSea()) sea = null; } catch { sea = null; }
const IS_APP = !!sea;

function unpackApp() {
  const manifest = JSON.parse(Buffer.from(sea.getAsset('manifest.json')).toString('utf8'));
  const dir = path.join(os.tmpdir(), `loaeditor-${manifest.version}-${manifest.build}`);
  for (const key of manifest.files) {
    const file = path.join(dir, ...key.split('/'));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, Buffer.from(sea.getAsset(key)));
  }
  return { dir, version: manifest.version };
}

const APP = IS_APP ? unpackApp() : { dir: __dirname, version: readVersion() };
function readVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version; } catch { return 'dev'; }
}
const HERE = IS_APP ? path.dirname(process.execPath) : __dirname; // your data
const CONFIG_FILE = path.join(HERE, 'config.json');
const PUBLIC_DIR = path.join(APP.dir, 'public');
const HISTORY_DIR = path.join(HERE, '.history');
const BUNDLED_SCHEMAS = path.join(APP.dir, 'schemas');
const BUNDLED_GUIDE = path.join(APP.dir, 'docs', 'modding-guide.md');
const EXPORTS_DIR = path.join(HERE, 'exports');

const DEFAULT_CONFIG = {
  port: 4317,
  loaPath: '../LOA',   // the LOA repo, or <game>/Modules/LOA
  packsDir: './packs', // where your packs live; can be <game>/Modules
  gameDir: '',         // the Bannerlord folder, for town and clan names; found from loaPath when it can be
};

function loadConfig() {
  let cfg = { ...DEFAULT_CONFIG };
  if (fs.existsSync(CONFIG_FILE)) {
    try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) }; }
    catch (e) { console.warn('config.json could not be read, using defaults:', e.message); }
  }
  return cfg;
}
let config = loadConfig();
const saveConfig = () => fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2) + '\n');
if (!fs.existsSync(CONFIG_FILE)) {
  // First run: if LOA is not at the default place, look for it in the usual Steam folders.
  const hasLoa = (d) => ['src/LOA.Content/ModuleData/LOA', 'ModuleData/LOA'].some((s) => fs.existsSync(path.join(d, s, 'pack.xml')));
  if (!hasLoa(path.resolve(HERE, config.loaPath))) {
    const game = 'steamapps/common/Mount & Blade II Bannerlord';
    const steam = process.platform === 'win32'
      ? ['C:/Program Files (x86)/Steam', 'C:/Program Files/Steam', ...'DEFGH'.split('').map((d) => `${d}:/SteamLibrary`)]
      : [path.join(os.homedir(), 'Library/Application Support/Steam'), path.join(os.homedir(), '.steam/steam'), path.join(os.homedir(), '.local/share/Steam')];
    const found = steam.map((s) => path.join(s, game, 'Modules', 'LOA')).find(hasLoa);
    if (found) config.loaPath = found;
  }
  saveConfig();
}

const abs = (p) => path.resolve(HERE, p || '.');
const exists = (p) => { try { return fs.existsSync(p); } catch { return false; } };

/** Works out where everything is from the folder the user pointed at. */
function layout() {
  const loa = abs(config.loaPath);
  const contentCandidates = [
    path.join(loa, 'src', 'LOA.Content', 'ModuleData', 'LOA'), // the repo
    path.join(loa, 'ModuleData', 'LOA'),                       // an installed module
    loa,                                                       // the content folder itself
  ];
  const content = contentCandidates.find((c) => exists(path.join(c, 'pack.xml')));
  const repoModule = path.join(loa, 'src', 'LOA.Core', '_Module');
  const moduleDir = exists(repoModule) ? repoModule : exists(path.join(loa, 'ModuleData')) ? loa : null;
  const schemas = exists(path.join(loa, 'schemas', 'Events.xsd')) ? path.join(loa, 'schemas') : BUNDLED_SCHEMAS;
  const guide = exists(path.join(loa, 'docs', 'modding-guide.md')) ? path.join(loa, 'docs', 'modding-guide.md') : BUNDLED_GUIDE;
  let game = config.gameDir ? abs(config.gameDir) : '';
  if (!game) {
    // <game>/Modules/LOA → <game>
    if (path.basename(path.dirname(loa)).toLowerCase() === 'modules') game = path.dirname(path.dirname(loa));
    else {
      // the repo keeps the game folder in Directory.Build.user.props
      const props = path.join(loa, 'Directory.Build.user.props');
      if (exists(props)) {
        const m = fs.readFileSync(props, 'utf8').match(/<GameFolder>([^<]+)<\/GameFolder>/);
        if (m) game = m[1].replace(/&amp;/g, '&').trim();
      }
    }
  }
  if (game && !exists(path.join(game, 'Modules', 'SandBox'))) game = '';
  // Editing LOA itself: only with "editLoa": true in config.json (no setting shows it, and a fresh
  // config never has it), and only in the LOA repo, never an installed copy a game update would replace.
  const loaEditable = config.editLoa === true && content === contentCandidates[0];
  return { loa, content, loaEditable, moduleDir, schemas, guide, game, packs: abs(config.packsDir) };
}

/** The folder name saves use for LOA's own content; it can't be a pack folder's name. */
const LOA_FOLDER = ':loa';

// ---------- helpers ----------

function walk(dir, filter) {
  if (!exists(dir)) return [];
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(full, filter));
    else if (!filter || filter(full)) out.push(full);
  }
  return out;
}

const rel = (base, full) => path.relative(base, full).split(path.sep).join('/');

function inside(parent, child) {
  const r = path.relative(parent, child);
  return !!r && !r.startsWith('..') && !path.isAbsolute(r);
}

function readXmlFiles(dir) {
  return walk(dir, (f) => f.toLowerCase().endsWith('.xml'))
    .map((f) => ({ path: rel(dir, f), text: fs.readFileSync(f, 'utf8') }))
    .filter((f) => f.path !== 'pack.xml')
    .sort((a, b) => a.path.localeCompare(b.path));
}

const attr = (text, name) => (text.match(new RegExp('\\b' + name + '\\s*=\\s*"([^"]*)"')) || [])[1] || '';

function listPacks(L) {
  if (!exists(L.packs)) return [];
  const packs = [];
  for (const e of fs.readdirSync(L.packs, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const root = path.join(L.packs, e.name);
    const content = path.join(root, 'ModuleData', 'LOA');
    const packXml = path.join(content, 'pack.xml');
    if (!exists(packXml)) continue;
    const packId = attr(fs.readFileSync(packXml, 'utf8'), 'id');
    if (packId === 'loa') continue; // LOA itself, when packs live in the game's Modules folder
    const sub = path.join(root, 'SubModule.xml');
    const subText = exists(sub) ? fs.readFileSync(sub, 'utf8') : '';
    packs.push({
      folder: e.name,
      packId,
      name: (subText.match(/<Name\s+value="([^"]*)"/) || [])[1] || e.name,
      version: (subText.match(/<Version\s+value="([^"]*)"/) || [])[1] || 'v1.0.0',
      dir: root,
      files: readXmlFiles(content),
    });
  }
  return packs.sort((a, b) => a.folder.localeCompare(b.folder));
}

/** Towns, castles, villages, clans, cultures and party templates from the game, for pickers. */
let gameCache = { dir: null, data: null };
function gameData(gameDir) {
  if (!gameDir) return null;
  if (gameCache.dir === gameDir) return gameCache.data;
  const data = { settlements: [], clans: [], cultures: [], partyTemplates: [] };
  const clean = (s) => (s || '').replace(/^\{=[^}]*\}/, '');
  const read = (p) => (exists(p) ? fs.readFileSync(p, 'utf8') : '');
  const uncomment = (s) => s.replace(/<!--[\s\S]*?-->/g, '');
  try {
    const sandbox = path.join(gameDir, 'Modules', 'SandBox', 'ModuleData');
    const core = path.join(gameDir, 'Modules', 'SandBoxCore', 'ModuleData');
    // War Sails ships the whole map again with the Nord lands added, and makes Nord a main culture.
    const naval = path.join(gameDir, 'Modules', 'NavalDLC', 'ModuleData');
    const hasNaval = exists(path.join(naval, 'settlements.xml'));
    data.warSails = hasNaval;
    const byId = new Map();
    for (const file of [path.join(sandbox, 'settlements.xml'), ...(hasNaval ? [path.join(naval, 'settlements.xml')] : [])]) {
      for (const m of uncomment(read(file)).matchAll(/<Settlement\b([^>]*)>([\s\S]*?)<\/Settlement>/g)) {
        const id = attr(m[1], 'id');
        const body = m[2];
        // the kind is in the components: <Town is_castle=..>, <Village bound=..>, <Hideout>
        const town = body.match(/<Town\b([^>]*)>/);
        const village = body.match(/<Village\b([^>]*)>/);
        const kind = town ? (/is_castle\s*=\s*"true"/.test(town[1]) ? 'castle' : 'town') : village ? 'village' : /<Hideout\b/.test(body) ? 'hideout' : null;
        if (!id || !kind) continue;
        const s = { id, name: clean(attr(m[1], 'name')), kind, culture: attr(m[1], 'culture').replace(/^Culture\./, '') };
        if (village) s.bound = attr(village[1], 'bound').replace(/^Settlement\./, '');
        if (file.includes('NavalDLC') && !byId.has(id)) s.dlc = 'War Sails';
        byId.set(id, s);
      }
    }
    data.settlements = [...byId.values()];
    const clanFiles = [path.join(sandbox, 'spclans.xml'), path.join(sandbox, 'bandits.xml'), ...(hasNaval ? [path.join(naval, 'clans.xml')] : [])];
    for (const file of clanFiles) {
      for (const m of uncomment(read(file)).matchAll(/<Faction\b([^>]*)>/g)) {
        const id = attr(m[1], 'id');
        if (!id || data.clans.some((c) => c.id === id)) continue;
        const outlaw = file.endsWith('bandits.xml') || /is_(outlaw|bandit)\s*=\s*"true"/.test(m[1]);
        data.clans.push({ id, name: clean(attr(m[1], 'name')), outlaw, ...(file.includes('NavalDLC') ? { dlc: 'War Sails' } : {}) });
      }
    }
    // cultures that own land or field bandits; a culture with settlements on the map counts as land-owning
    const landed = new Set(data.settlements.map((s) => s.culture));
    for (const file of [path.join(core, 'spcultures.xml'), ...(hasNaval ? [path.join(naval, 'naval_cultures.xml')] : [])]) {
      for (const m of uncomment(read(file)).matchAll(/<Culture\b([^>]*)>/g)) {
        const id = attr(m[1], 'id');
        if (!id || data.cultures.some((c) => c.id === id)) continue;
        const bandit = /is_bandit\s*=\s*"true"/.test(m[1]);
        const main = /is_main_culture\s*=\s*"true"/.test(m[1]) || (!bandit && landed.has(id));
        if (main || bandit) data.cultures.push({ id, name: clean(attr(m[1], 'name')), main, ...(file.includes('NavalDLC') || (hasNaval && id === 'nord') ? { dlc: 'War Sails' } : {}) });
      }
    }
    for (const file of [path.join(sandbox, 'partyTemplates.xml'), ...(hasNaval ? [path.join(naval, 'naval_partyTemplates.xml')] : [])]) {
      for (const m of uncomment(read(file)).matchAll(/<MBPartyTemplate\b([^>]*)>/g)) {
        const id = attr(m[1], 'id');
        if (id && !data.partyTemplates.includes(id)) data.partyTemplates.push(id);
      }
    }
  } catch (e) {
    console.warn('Could not read game data:', e.message);
  }
  gameCache = { dir: gameDir, data };
  return data;
}

function state() {
  const L = layout();
  const schemas = {};
  for (const f of walk(L.schemas, (x) => x.endsWith('.xsd'))) schemas[rel(L.schemas, f)] = fs.readFileSync(f, 'utf8');
  return {
    config,
    paths: {
      loa: L.loa, content: L.content || null, schemas: L.schemas, schemasBundled: L.schemas === BUNDLED_SCHEMAS,
      game: L.game || null, packs: L.packs, packsExists: exists(L.packs),
    },
    ok: !!L.content,
    schemas,
    guide: exists(L.guide) ? fs.readFileSync(L.guide, 'utf8') : '',
    loa: L.content ? { folder: LOA_FOLDER, packId: 'loa', name: 'LOA', editable: !!L.loaEditable, dir: L.loaEditable ? L.content : undefined, files: readXmlFiles(L.content) } : null,
    packs: listPacks(L),
    game: gameData(L.game),
  };
}

function backup(file) {
  if (!exists(file)) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.mkdirSync(HISTORY_DIR, { recursive: true });
  fs.copyFileSync(file, path.join(HISTORY_DIR, stamp + '__' + path.basename(path.dirname(file)) + '__' + path.basename(file)));
}

function packContentDir(folder) {
  if (folder === LOA_FOLDER) {
    const L = layout();
    if (!L.loaEditable) throw new Error('LOA\'s own content is read-only here.');
    return L.content;
  }
  if (!/^[A-Za-z0-9_.\-]+$/.test(folder || '')) throw new Error('Bad pack folder name.');
  const dir = path.join(layout().packs, folder, 'ModuleData', 'LOA');
  if (!exists(path.join(dir, 'pack.xml'))) throw new Error('No pack in folder ' + folder);
  return dir;
}

function packFile(folder, file) {
  const dir = packContentDir(folder);
  if (!/^[A-Za-z0-9_\-/]+\.xml$/.test(file || '') || file === 'pack.xml') throw new Error('Bad file name: ' + file);
  const full = path.resolve(dir, file);
  if (!inside(dir, full)) throw new Error('File must be inside the pack.');
  return full;
}

/** Windows drive letters that exist, for the folder browser. */
function drives() {
  if (process.platform !== 'win32') return ['/', os.homedir()];
  const out = [];
  for (let c = 65; c <= 90; c++) { const d = String.fromCharCode(c) + ':\\'; if (exists(d)) out.push(d); }
  return out;
}

// ---------- zip (store or deflate, no dependencies) ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
/** entries: [{ name: 'Folder/file.xml', data: Buffer }] → a .zip as a Buffer. */
function makeZip(entries) {
  const parts = [], central = [];
  let offset = 0;
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const crc = crc32(e.data);
    const packed = zlib.deflateRawSync(e.data);
    const deflate = packed.length < e.data.length;
    const body = deflate ? packed : e.data;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(deflate ? 8 : 0, 8);
    head.writeUInt16LE(time, 10); head.writeUInt16LE(date, 12); head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(body.length, 18); head.writeUInt32LE(e.data.length, 22); head.writeUInt16LE(name.length, 26);
    parts.push(head, name, body);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(deflate ? 8 : 0, 10);
    cen.writeUInt16LE(time, 12); cen.writeUInt16LE(date, 14); cen.writeUInt32LE(crc, 16);
    cen.writeUInt32LE(body.length, 20); cen.writeUInt32LE(e.data.length, 24); cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
    central.push(cen, name);
    offset += 30 + name.length + body.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

function packRoot(folder) {
  if (folder === LOA_FOLDER) throw new Error('LOA itself can\'t be packaged or given art here.');
  packContentDir(folder); // checks the name and that it is a pack
  return path.join(layout().packs, folder);
}

const xmlAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// ---------- actions ----------

const actions = {
  browse({ dir }) {
    const d = dir ? path.resolve(dir) : abs(config.loaPath);
    let dirs = [];
    try {
      dirs = fs.readdirSync(d, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith('$') && !e.name.startsWith('.'))
        .map((e) => e.name).sort((a, b) => a.localeCompare(b));
    } catch (e) { return { dir: d, parent: path.dirname(d) === d ? null : path.dirname(d), dirs: [], drives: drives(), error: e.message }; }
    const looksLikeLoa = exists(path.join(d, 'src', 'LOA.Content', 'ModuleData', 'LOA', 'pack.xml')) || exists(path.join(d, 'ModuleData', 'LOA', 'pack.xml'));
    const hasPacks = dirs.some((n) => exists(path.join(d, n, 'ModuleData', 'LOA', 'pack.xml')));
    return { dir: d, parent: path.dirname(d) === d ? null : path.dirname(d), dirs, drives: drives(), looksLikeLoa, hasPacks, isModules: dirs.includes('Native') && dirs.includes('SandBox') };
  },

  setConfig(body) {
    for (const k of ['loaPath', 'packsDir', 'gameDir']) if (typeof body[k] === 'string') config[k] = body[k];
    saveConfig();
    gameCache = { dir: null, data: null };
    return { ok: true };
  },

  createPack({ folder, id, name, version }) {
    if (!/^[A-Za-z0-9_.\-]+$/.test(folder || '')) throw new Error('Folder: letters, digits, dot, dash and underscore only.');
    if (!/^[a-z][a-z0-9_]*$/.test(id || '')) throw new Error('Pack id: lower case letters, digits and underscores, starting with a letter.');
    if (id === 'loa') throw new Error('The id "loa" belongs to LOA itself.');
    const L = layout();
    const root = path.join(L.packs, folder);
    if (exists(root)) throw new Error('That folder already exists.');
    const content = path.join(root, 'ModuleData', 'LOA');
    fs.mkdirSync(content, { recursive: true });
    fs.mkdirSync(path.join(root, 'GUI', 'Art'), { recursive: true });
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    fs.writeFileSync(path.join(root, 'SubModule.xml'),
`<?xml version="1.0" encoding="utf-8"?>
<Module>
  <Id value="${esc(folder)}" />
  <Name value="${esc(name || folder)}" />
  <Version value="${esc(version || 'v1.0.0')}" />
  <DefaultModule value="false" />
  <ModuleCategory value="Singleplayer" />
  <ModuleType value="Community" />
  <DependedModules>
    <DependedModule Id="LOA" />
  </DependedModules>
  <DependedModuleMetadatas>
    <DependedModuleMetadata id="LOA" order="LoadBeforeThis" />
  </DependedModuleMetadatas>
  <SubModules />
</Module>
`);
    fs.writeFileSync(path.join(content, 'pack.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<LoaPack id="${id}" apiVersion="1" />\n`);
    return { ok: true };
  },

  saveFile({ folder, file, text }) {
    const full = packFile(folder, file);
    if (typeof text !== 'string' || !text.trim().startsWith('<')) throw new Error('Not XML.');
    backup(full);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
    return { ok: true };
  },

  deleteFile({ folder, file }) {
    const full = packFile(folder, file);
    if (exists(full)) { backup(full); fs.unlinkSync(full); }
    return { ok: true };
  },

  /** Copy pictures from one pack to another. paths are "GUI/Art/x" style, relative to the module, without .png. */
  copyArt({ from, to, paths }) {
    const a = packRoot(from), b = packRoot(to);
    let copied = 0;
    const missing = [];
    for (const p of paths || []) {
      if (!/^[A-Za-z0-9_\-/ .]+$/.test(p) || p.split('/').includes('..')) continue;
      const src = path.join(a, p + '.png');
      if (!exists(src)) { missing.push(p); continue; }
      const dst = path.join(b, p + '.png');
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
      copied++;
    }
    return { copied, missing };
  },

  /**
   * Save a PNG for an art path ("<module>/<path>" without .png). A pack writes into its own module folder;
   * LOA (only when it is editable here) writes into the repo's _Module folder.
   */
  saveArt({ folder, art, data }) {
    const parts = String(art || '').split('/');
    if (parts.length < 2 || !parts.every((p) => /^[A-Za-z0-9_\-]+$/.test(p))) throw new Error('Art path: letters, digits, dash and underscore, folders split by "/".');
    const [mod, ...rest] = parts;
    const L = layout();
    let root;
    if (folder === LOA_FOLDER) {
      if (!L.loaEditable || !L.moduleDir) throw new Error('LOA\'s own art is read-only here.');
      if (mod !== 'LOA') throw new Error('LOA\'s art paths start with "LOA/".');
      root = L.moduleDir;
    } else {
      root = packRoot(folder);
      if (mod !== folder) throw new Error(`This pack's art paths start with "${folder}/".`);
    }
    const buf = Buffer.from(String(data || ''), 'base64');
    if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('That file is not a PNG.');
    const file = path.join(root, ...rest) + '.png';
    if (!inside(root, file)) throw new Error('Bad art path.');
    backup(file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buf);
    return { ok: true, width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  },

  /** Name and version the mod, write its README.txt, and zip the whole module folder into exports/. */
  packageMod({ folder, name, version, author, description, contents }) {
    const root = packRoot(folder);
    if (!/^v?\d+(\.\d+){1,3}$/.test(version || '')) throw new Error('Version: numbers like v1.0.0.');
    if (!version.startsWith('v')) version = 'v' + version;
    const subFile = path.join(root, 'SubModule.xml');
    let sub = fs.readFileSync(subFile, 'utf8');
    if (name) sub = sub.replace(/<Name\s+value="[^"]*"\s*\/>/, `<Name value="${xmlAttr(name)}" />`);
    sub = sub.replace(/<Version\s+value="[^"]*"\s*\/>/, `<Version value="${xmlAttr(version)}" />`);
    fs.writeFileSync(subFile, sub);
    const packId = attr(fs.readFileSync(path.join(root, 'ModuleData', 'LOA', 'pack.xml'), 'utf8'), 'id');
    const readme = [
      `${name || folder} ${version}`,
      author ? `by ${author}` : '',
      '',
      description || '',
      '',
      'A content pack for Life of Adventure (LOA), a Mount & Blade II: Bannerlord mod.',
      '',
      'REQUIRES',
      '  Life of Adventure (LOA).',
      '',
      'INSTALL',
      `  1. Unzip so the folder "${folder}" sits in <Bannerlord>/Modules/ (next to LOA).`,
      `  2. In the launcher, tick "${name || folder}" and keep it below LOA.`,
      '',
      contents && contents.length ? 'CONTENTS\n' + contents.map((c) => '  - ' + c).join('\n') : '',
      '',
      `Pack id: ${packId}. Made with LOA Editor.`,
      '',
    ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\r\n');
    fs.writeFileSync(path.join(root, 'README.txt'), readme);
    const files = walk(root, (f) => !path.basename(f).startsWith('.'))
      .filter((f) => !rel(root, f).split('/').some((p) => p.startsWith('.')))
      .sort();
    const zip = makeZip(files.map((f) => ({ name: folder + '/' + rel(root, f), data: fs.readFileSync(f) })));
    fs.mkdirSync(EXPORTS_DIR, { recursive: true });
    const out = path.join(EXPORTS_DIR, `${folder}_${version}.zip`);
    fs.writeFileSync(out, zip);
    return { ok: true, zip: out, bytes: zip.length, files: files.map((f) => rel(root, f)), version };
  },

  /** Copy a pack into the game's Modules folder so the launcher sees it. */
  installMod({ folder }) {
    const root = packRoot(folder);
    const L = layout();
    if (!L.game) throw new Error('The game folder is not known. Set it under ⚙️ → Folders.');
    const target = path.join(L.game, 'Modules', folder);
    if (path.resolve(target) === path.resolve(root)) return { ok: true, dir: target, already: true };
    const packId = attr(fs.readFileSync(path.join(root, 'ModuleData', 'LOA', 'pack.xml'), 'utf8'), 'id');
    if (exists(target)) {
      const other = path.join(target, 'ModuleData', 'LOA', 'pack.xml');
      if (!exists(other) || attr(fs.readFileSync(other, 'utf8'), 'id') !== packId) throw new Error(`Modules/${folder} already exists and is a different mod. Rename this one's folder.`);
      fs.rmSync(target, { recursive: true, force: true });
    }
    fs.cpSync(root, target, { recursive: true, filter: (s) => !path.basename(s).startsWith('.') });
    return { ok: true, dir: target };
  },

  openFolder({ folder, exports: ex }) {
    const L = layout();
    if (ex) fs.mkdirSync(EXPORTS_DIR, { recursive: true });
    const dir = ex ? EXPORTS_DIR : folder === LOA_FOLDER ? packContentDir(folder) : folder ? path.join(L.packs, folder) : L.packs;
    if (folder && folder !== LOA_FOLDER && !/^[A-Za-z0-9_.\-]+$/.test(folder)) throw new Error('Bad pack folder name.');
    if (!exists(dir)) throw new Error('Folder not found.');
    const cmd = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    execFile(cmd, [dir], () => {});
    return { ok: true };
  },

  check({ folder }) {
    const dir = packContentDir(folder);
    const L = layout();
    const exes = ['Release', 'Debug'].map((c) => path.join(L.loa, 'tools', 'LOA.XmlCheck', 'bin', c, 'net472', 'LOA.XmlCheck.exe'));
    const exe = exes.find(exists);
    const args = [dir, '--schemas', L.schemas];
    return new Promise((resolve) => {
      if (!exe && !exists(path.join(L.loa, 'tools', 'LOA.XmlCheck'))) {
        return resolve({ ok: null, tool: null, output: "LOA's own XML check is only available when LOA points at the LOA source repo. The editor's checks still run." });
      }
      const done = (err, stdout, stderr) => resolve({
        ok: !err,
        tool: exe ? path.relative(L.loa, exe) : 'dotnet run --project tools/LOA.XmlCheck',
        output: (stdout || '') + (stderr || '') + (err && !stdout && !stderr ? String(err.message) : ''),
      });
      if (exe) execFile(exe, args, { timeout: 60000 }, done);
      else execFile('dotnet', ['run', '--project', path.join(L.loa, 'tools', 'LOA.XmlCheck'), '--', ...args], { timeout: 180000, cwd: L.loa }, done);
    });
  },
};

// ---------- http ----------

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function sendFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, 'Not found', 'text/plain');
    send(res, 200, data, TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream');
  });
}

/** Art paths in content are "<Module>/<path>" without .png. "LOA/..." is LOA's own art. */
function artFile(artPath) {
  const parts = artPath.split('/').filter(Boolean);
  if (parts.length < 2 || parts.some((p) => p === '..' || p.includes('\\') || p.includes(':'))) return null;
  const [mod, ...rest] = parts;
  const tail = rest.join('/') + '.png';
  const L = layout();
  const candidates = [];
  if (mod === 'LOA' && L.moduleDir) candidates.push(path.join(L.moduleDir, tail));
  candidates.push(path.join(L.packs, mod, tail));
  if (L.game) candidates.push(path.join(L.game, 'Modules', mod, tail));
  return candidates.find(exists) || null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const host = (req.headers.host || '').replace(/:\d+$/, '');
  if (!['localhost', '127.0.0.1'].includes(host)) return send(res, 403, 'Forbidden', 'text/plain');
  try {
    if (req.method === 'GET' && url.pathname === '/api/state') return send(res, 200, state());
    if (req.method === 'GET' && url.pathname.startsWith('/art/')) {
      const f = artFile(decodeURIComponent(url.pathname.slice(5)));
      return f ? sendFile(res, f) : send(res, 404, 'No art', 'text/plain');
    }
    if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5);
      if (!Object.prototype.hasOwnProperty.call(actions, name)) return send(res, 404, { error: 'Unknown action' });
      let body = '';
      for await (const chunk of req) { body += chunk; if (body.length > 20e6) throw new Error('Too large'); }
      return send(res, 200, await actions[name](JSON.parse(body || '{}')));
    }
    if (req.method === 'GET') {
      const p = url.pathname === '/' ? '/index.html' : url.pathname;
      const file = path.resolve(PUBLIC_DIR, '.' + decodeURIComponent(p));
      if (!inside(PUBLIC_DIR, file)) return send(res, 403, 'Forbidden', 'text/plain');
      return sendFile(res, file);
    }
    send(res, 405, 'Method not allowed', 'text/plain');
  } catch (e) {
    send(res, 400, { error: e.message });
  }
});

const URL_HOME = `http://localhost:${config.port}`;
const openBrowser = () => {
  const cmd = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  execFile(cmd, [URL_HOME], () => {});
};
const wantBrowser = (IS_APP || process.argv.includes('--open')) && !process.argv.includes('--no-open');

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.log(`LOA Editor is already running at ${URL_HOME} (or another program uses port ${config.port}).`);
    if (wantBrowser) openBrowser();
  } else console.error('LOA Editor could not start:', e.message);
  // Leave the window open long enough to read when started by a double-click.
  setTimeout(() => process.exit(1), IS_APP ? 10000 : 0);
});

server.listen(config.port, '127.0.0.1', () => {
  const L = layout();
  console.log(`LOA Editor ${APP.version} running at ${URL_HOME}`);
  console.log(`  LOA:   ${L.loa}${L.content ? '' : '   (no LOA content found here: pick the folder in the app)'}`);
  console.log(`  Packs: ${L.packs}`);
  console.log(`  Game:  ${L.game || '(not found: town and clan names unavailable)'}`);
  if (IS_APP) console.log('\nKeep this window open while you use the editor. Close it to stop.');
  if (wantBrowser) openBrowser();
});
