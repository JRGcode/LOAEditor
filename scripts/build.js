// Builds LOA Editor as one executable (a Node single executable application) and zips it.
//
//   node scripts/build.js                     builds for this computer
//   node scripts/build.js --target mac-x64    win-x64 | mac-arm64 | mac-x64
//
// The editor's files (public/, schemas/, docs/) go inside the executable. A target other than this
// computer's downloads the matching Node from nodejs.org. Mac builds must run on a Mac (codesign).
// Output: dist/LOAEditor-<version>-<target>.zip

'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const WORK = path.join(DIST, 'build');
const FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';
const POSTJECT = 'postject@1.0.0-alpha.6';

const argOf = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const host = process.platform === 'win32' ? `win-${process.arch}` : process.platform === 'darwin' ? `mac-${process.arch}` : `linux-${process.arch}`;
const target = argOf('--target') || host;
if (!['win-x64', 'mac-arm64', 'mac-x64'].includes(target)) throw new Error(`Unknown target ${target}`);
const isMac = target.startsWith('mac');
if (isMac && process.platform !== 'darwin') throw new Error('Mac builds need a Mac (to sign the executable).');

const run = (cmd, args, opts = {}) => {
  console.log('>', cmd, args.join(' '));
  execFileSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' && cmd === 'npx', ...opts });
};

const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const name = `LOAEditor-${version}-${target}`;
const outDir = path.join(DIST, name);
fs.rmSync(outDir, { recursive: true, force: true });
fs.rmSync(WORK, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(WORK, { recursive: true });

// 1. The editor's files, as SEA assets.
const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.name.startsWith('.')) continue;
    if (e.isDirectory()) walk(rel); else files.push(rel);
  }
};
['public', 'schemas', 'docs'].forEach(walk);
const hash = crypto.createHash('sha1');
for (const f of files) hash.update(f).update(fs.readFileSync(path.join(ROOT, f)));
const manifest = { version, build: hash.digest('hex').slice(0, 8), files };
fs.writeFileSync(path.join(WORK, 'manifest.json'), JSON.stringify(manifest));
const assets = { 'manifest.json': path.join(WORK, 'manifest.json') };
for (const f of files) assets[f] = path.join(ROOT, f);
const seaConfig = {
  main: path.join(ROOT, 'server.js'),
  output: path.join(WORK, 'sea-prep.blob'),
  disableExperimentalSEAWarning: true,
  useSnapshot: false,
  useCodeCache: false,
  assets,
};
fs.writeFileSync(path.join(WORK, 'sea-config.json'), JSON.stringify(seaConfig, null, 2));
run(process.execPath, ['--experimental-sea-config', path.join(WORK, 'sea-config.json')]);

// 2. A Node binary for the target, the same version as the one building the blob.
let nodeBin = process.execPath;
if (target !== host) {
  const plat = isMac ? `darwin-${target.split('-')[1]}` : 'win-x64';
  const base = `node-${process.version}-${plat}`;
  const archive = path.join(WORK, base + (isMac ? '.tar.gz' : '.zip'));
  const url = `https://nodejs.org/dist/${process.version}/${path.basename(archive)}`;
  console.log('> download', url);
  run('curl', ['-fsSL', '-o', archive, url]);
  run('tar', ['-xf', archive, '-C', WORK]);
  nodeBin = isMac ? path.join(WORK, base, 'bin', 'node') : path.join(WORK, base, 'node.exe');
}
const exe = path.join(outDir, isMac ? 'LOAEditor' : 'LOAEditor.exe');
fs.copyFileSync(nodeBin, exe);
if (isMac) {
  fs.chmodSync(exe, 0o755);
  run('codesign', ['--remove-signature', exe]);
}

// 3. Put the editor inside it.
const pj = ['--yes', POSTJECT, exe, 'NODE_SEA_BLOB', path.join(WORK, 'sea-prep.blob'), '--sentinel-fuse', FUSE];
if (isMac) pj.push('--macho-segment-name', 'NODE_SEA');
run('npx', pj);
if (isMac) run('codesign', ['--sign', '-', exe]);

// 4. Read-me and zip.
fs.copyFileSync(path.join(ROOT, 'README.md'), path.join(outDir, 'README.md'));
fs.writeFileSync(path.join(outDir, 'START HERE.txt'), (isMac ? [
  'LOA Editor ' + version,
  '',
  '1. Double-click LOAEditor. A Terminal window opens and the editor opens in your browser.',
  '2. The first time, macOS may say it cannot check the app. Then open System Settings,',
  '   Privacy & Security, and click "Open Anyway" next to LOAEditor. Or run, in Terminal:',
  '     xattr -dr com.apple.quarantine <this folder>',
  '3. Keep the Terminal window open while you use the editor. Close it to stop.',
  '',
  'Your settings, packs and packaged mods are kept in this folder.',
] : [
  'LOA Editor ' + version,
  '',
  '1. Double-click LOAEditor.exe. A window opens and the editor opens in your browser.',
  '2. The first time, Windows may say it protected your PC. Click "More info", then "Run anyway".',
  '3. Keep the window open while you use the editor. Close it to stop.',
  '',
  'Your settings, packs and packaged mods are kept in this folder.',
]).join(isMac ? '\n' : '\r\n') + (isMac ? '\n' : '\r\n'));

const zip = path.join(DIST, name + '.zip');
fs.rmSync(zip, { force: true });
if (isMac) run('ditto', ['-c', '-k', '--keepParent', outDir, zip]);
else run(path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', zip, '-C', DIST, name]); // Windows' own tar writes zips
console.log(`\nBuilt ${path.relative(ROOT, zip)} (${(fs.statSync(zip).size / 1048576).toFixed(1)} MB)`);
