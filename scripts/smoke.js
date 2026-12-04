// Starts a built LOA Editor executable in an empty folder and checks that it serves the editor.
//
//   node scripts/smoke.js dist/LOAEditor-1.0.0-win-x64/LOAEditor.exe
//
// With no LOA to find, the editor must fall back to the schemas and guide built into it.

'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const src = path.resolve(process.argv[2] || '');
if (!fs.existsSync(src)) throw new Error(`No executable at ${src}`);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'loaeditor-smoke-'));
const exe = path.join(dir, path.basename(src));
fs.copyFileSync(src, exe);
fs.chmodSync(exe, 0o755);
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ port: 4399, loaPath: './no-loa-here', packsDir: './packs', gameDir: '' }));

const child = spawn(exe, ['--no-open'], { cwd: dir });
let log = '';
child.stdout.on('data', (d) => { log += d; });
child.stderr.on('data', (d) => { log += d; });

const fail = (msg) => { console.error(`FAIL: ${msg}\n--- output ---\n${log}`); child.kill(); process.exit(1); };

(async () => {
  const base = 'http://127.0.0.1:4399';
  let state = null;
  for (let i = 0; i < 30 && !state; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    try { state = await (await fetch(`${base}/api/state`)).json(); } catch { /* not up yet */ }
  }
  if (!state) return fail('the server did not answer');
  const page = await fetch(`${base}/`);
  const html = await page.text();
  if (page.status !== 200 || !html.includes('LOA Editor')) return fail(`the page did not load (${page.status})`);
  for (const f of ['/app.js', '/style.css']) if ((await fetch(base + f)).status !== 200) return fail(`${f} is missing`);
  if (!state.paths.schemasBundled || Object.keys(state.schemas).length < 10) return fail('the built-in schemas are missing');
  if (state.guide.length < 1000) return fail('the built-in modding guide is missing');
  console.log(`OK: ${path.basename(src)} serves the editor, ${Object.keys(state.schemas).length} schemas, guide ${state.guide.length} chars.`);
  console.log(log.trim());
  child.kill();
  process.exit(0);
})();
