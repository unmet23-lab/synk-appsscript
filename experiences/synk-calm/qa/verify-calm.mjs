// SYNK Calm 모두 확인하기. 부르는 파일과 쓰지 않기로 한 것을 먼저 보고, 시험 토막들을 크롬 여럿에서 함께 돌린다(10분 안팎).
//   node experiences/synk-calm/qa/verify-calm.mjs             모두
//   node experiences/synk-calm/qa/verify-calm.mjs --빠르게     마흔 가지 크기 훑기와 글의 밝기 재기를 뺀다(4분 안팎)
//   node experiences/synk-calm/qa/verify-calm.mjs --원천       크롬을 띄우지 않고 파일만 본다
// 그림과 토막마다의 기록은 .tmp/synk-calm-app-shots 에 남는다. 흠이 있으면 끝 코드 1
// 숨의 셈과 소리 엔진, 기록은 브라우저 없이 tests/synk-calm-core.test.mjs가 본다
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '..');
const OUT = path.resolve(HERE, '../../..', '.tmp', 'synk-calm-app-shots');
mkdirSync(OUT, { recursive: true });
const quick = process.argv.includes('--빠르게');
const read = (rel) => readFileSync(path.join(APP, rel), 'utf8');

let bad = 0;
const ok = (name, pass, more = '') => { if (!pass) bad += 1; console.log(`${pass ? '좋음' : '흠  '} [원천] ${name}${more ? ` (${more})` : ''}`); };

// ---------------------------------------------------------------- 원천
{
  /** main.mjs에서 이어지는 모든 모듈. 일꾼(Worker)과 일꾼만 부르는 것은 미리 받지 않는다 */
  const graph = [];
  const workers = new Set();
  (function walk(file) {
    if (graph.includes(file)) return;
    graph.push(file);
    for (const m of read(file).matchAll(/^\s*(?:import|export)[^'"]*?from\s+'(\.[^']+)'/gm)) walk(path.posix.join(path.posix.dirname(file), m[1]));
    for (const m of read(file).matchAll(/new Worker\(new URL\('(\.[^']+)', import\.meta\.url\)/g)) workers.add(path.posix.join(path.posix.dirname(file), m[1]));
  })('main.mjs');
  const html = read('index.html');
  const sheets = [...html.matchAll(/rel="stylesheet" href="\.\/([^"]+)"/g)].map((m) => m[1]);
  const css = sheets.map(read).join('\n');
  const pages = graph.length;
  for (const w of workers) { const at = graph.length; if (!graph.includes(w)) { graph.push(w); for (const m of read(w).matchAll(/^\s*import[^'"]*?from\s+'(\.[^']+)'/gm)) { const f = path.posix.join(path.posix.dirname(w), m[1]); if (!graph.includes(f)) graph.push(f); } } if (graph.length === at) continue; }
  const js = graph.map(read).join('\n');

  const early = [...html.matchAll(/rel="modulepreload" href="\.\/([^"]+)"/g)].map((m) => m[1]);
  const want = graph.slice(0, pages).filter((f) => f !== 'main.mjs');
  ok('미리 받는 모듈이 실제로 부르는 모듈과 같다', early.length === want.length && want.every((f) => early.includes(f)), `${early.length} / ${want.length}`);
  const own = ['core', 'home', 'room', 'rooms', 'sound', 'ui', 'sheets'].flatMap((d) => readdirSync(path.join(APP, d)).map((f) => `${d}/${f}`));
  ok('부르지 않는 모듈이 남아 있지 않다', own.every((f) => graph.includes(f)), own.filter((f) => !graph.includes(f)).join());

  const refs = new Set();
  for (const m of html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)) refs.add(m[1]);
  for (const m of css.matchAll(/url\(['"]?\.\.\/([^'")]+)/g)) refs.add(m[1]);
  for (const m of read('manifest.webmanifest').matchAll(/"src"\s*:\s*"\.\/([^"]+)"/g)) refs.add(m[1]);
  for (const n of ['dark', 'white']) refs.add(`assets/brand/synk-master-${n}.svg`);
  // 첫 화면: 방에 놓인 넷의 영상과 그 첫 장, 고른 자리에서 자라는 온 그림(세로와 가로)
  for (const id of ['curtain', 'window', 'strings', 'noya']) {
    for (const wide of ['', '-w']) for (const ext of ['mp4', 'webp']) refs.add(`assets/home/room-${id}${wide}.${ext}`);
    for (const shape of ['', '-pc']) refs.add(`assets/home/${id}${shape}.webp`);
  }
  // 네 방: 세로 그림(ph)과 가로 그림(pc)
  for (const p of ['ph', 'pc']) {
    for (const k of ['', '-leaf0', '-leaf1', '-leaf2']) refs.add(`assets/curtain/${p}${k}.webp`);
    refs.add(`assets/window/${p}.webp`);
    for (const k of ['', '-s', '-l']) refs.add(`assets/strings/${p}${k}.webp`);
    for (const k of ['', '-move', '-part', '-face', '-who']) refs.add(`assets/noya/${p}${k}.webp`);
  }
  for (const f of ['curtain/wind.mp3', 'window/rub.mp3', 'window/breath.mp3', 'window/bell.mp3', 'strings/lines.json', 'strings/plucks.mp3', 'noya/pile.webp', 'noya/comb.webp', 'noya/purr.mp3']) refs.add(`assets/${f}`);
  const missing = [...refs].filter((f) => !existsSync(path.join(APP, f)));
  ok('부르는 파일이 모두 있다', !missing.length, missing.join() || `${refs.size}개`);
  const spare = ['assets', 'assets/brand', 'assets/fonts', 'assets/home', 'assets/curtain', 'assets/window', 'assets/strings', 'assets/noya'].flatMap((d) => readdirSync(path.join(APP, d), { withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${d}/${f.name}`)).filter((f) => !refs.has(f));
  ok('쓰지 않는 그림과 글꼴이 남아 있지 않다', !spare.length, spare.join());

  ok('다른 곳의 글꼴이나 스크립트를 부르지 않는다', !/(?:src|href)="https?:/i.test(html) && !/url\(\s*['"]?https?:|@import/i.test(css) && !/import\s*\(?\s*['"]https?:/.test(js));
  const banned = [['sawtooth', /sawtooth/], ['square 파형', /['"]square['"]/], ['압축기', /DynamicsCompressor/], ['bandpass', /bandpass/], ['528Hz', /\b528\b/], ['432Hz', /\b432\b/], ['솔페지오', /솔페지오/]];
  const hits = banned.filter(([, re]) => re.test(js)).map(([n]) => n);
  ok('쓰지 않기로 한 소리 설정이 없다', !hits.length, hits.join());
  ok('주소 설명과 방문 측정 표시가 있고 찾기를 막지 않는다', /name="description" content="[^"]{30,}"/.test(html) && /synk-visit-scope" content="excluded"/.test(html) && !/noindex/.test(html));
}

// ---------------------------------------------------------------- 크롬에서
const parts = (name) => createRequire(import.meta.url)(`./${name}.cjs`).parts.map((part) => [name, part]);
const JOBS = [
  ...parts('hands'),
  ...parts('pane'),
  ...(quick ? [] : [...parts('layout'), ...['pc', 'ph', 'flat', 'tab'].flatMap((s) => ['home', 'curtain', 'window', 'strings', 'noya'].map((r) => ['contrast', `${s}-${r}`]))]),
];
if (process.argv.includes('--원천')) process.exit(bad ? 1 : 0);
const run = (args) => new Promise((done) => {
  const child = spawn(process.execPath, [path.join(HERE, 'harness.cjs'), ...args], { env: { ...process.env, OUT }, windowsHide: true });
  let text = '';
  child.stdout.on('data', (d) => { text += d; });
  child.stderr.on('data', (d) => { text += d; });
  child.on('close', (code) => {
    writeFileSync(path.join(OUT, `${args.join('-')}.txt`), text);
    const good = (text.match(/^좋음/gm) || []).length;
    const flaws = text.split('\n').filter((l) => l.startsWith('흠'));
    if (code || flaws.length || !good) { bad += Math.max(1, flaws.length); console.log(`흠   [${args.join(' ')}] 끝 코드 ${code}`); console.log((flaws.length ? flaws : text.split('\n').slice(-12)).map((l) => `     ${l.slice(0, 400)}`).join('\n')); } else console.log(`좋음 [${args.join(' ')}] ${good}가지`);
    done(good);
  });
});
const queue = [...JOBS];
let good = 0;
const lanes = Math.max(2, Math.min(5, Math.floor(os.cpus().length / 4))); // 그리는 횟수와 때를 재는 토막이 있어 너무 여럿을 함께 띄우지 않는다
await Promise.all(Array.from({ length: lanes }, async () => { while (queue.length) { const n = await run(queue.shift()); good += n; } }));
console.log(bad ? `\n흠 ${bad}` : `\n모두 좋음: 크롬에서 ${good}가지`);
process.exit(bad ? 1 : 0);
