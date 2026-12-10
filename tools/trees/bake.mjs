// Bakes the tree pictures: renders tools/trees/bake.html in headless Chrome (the game's server must be running, npm start)
// and writes assets/trees.png and src/render/treeAtlas.js.   node tools/trees/bake.mjs
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), port = 9341, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bake-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--use-angle=metal', `--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (t) => new Promise((r) => setTimeout(r, t));
try {
  let t; for (let i = 0; i < 40 && !t; i++) { await sleep(250); try { t = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === 'page'); } catch { /* not up yet */ } }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); let id = 0; const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)?.(d.result); else if (d.method === 'Runtime.exceptionThrown') console.error(d.params.exceptionDetails.exception?.description); };
  const cmd = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await cmd('Runtime.enable'); await cmd('Page.navigate', { url: 'http://localhost:8105/tools/trees/bake.html' });
  let res; for (let i = 0; i < 120 && !res; i++) { await sleep(250); res = (await cmd('Runtime.evaluate', { expression: 'window.result', returnByValue: true })).result?.value; }
  if (!res) throw new Error('the bake page did not finish (is the server running?)');
  fs.writeFileSync(path.join(root, 'assets/trees.png'), Buffer.from(res.png.split(',')[1], 'base64'));
  fs.writeFileSync(path.join(root, 'src/render/treeAtlas.js'), `// Written by tools/trees/bake.mjs: where each tree's three pictures are in assets/trees.png, and the size of the
// square they show (metres; the ground line is \`below\` metres up from the bottom of each picture).
export const TREE_ATLAS = ${JSON.stringify(res.meta)};\n`);
  console.log(`${res.meta.trees.length} trees, ${res.meta.cols}x${res.meta.rows} tiles -> assets/trees.png (${(fs.statSync(path.join(root, 'assets/trees.png')).size / 1024).toFixed(0)} KB)`);
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { chrome.kill(); await sleep(500); try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Chrome still closing */ } }
process.exit(process.exitCode ?? 0);
