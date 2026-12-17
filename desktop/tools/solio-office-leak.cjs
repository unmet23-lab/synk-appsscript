'use strict';
/* 사무실의 봇 기능 목록이 공개 저장소의 파일이나 설치본에 실을 폴더로 새지 않았는지 대조한다(2026-12-17 사무실 설계 7절).
   목록은 개발 PC의 git이 올리지 않는 파일 하나에만 있다(desktop/src/solio-bots-dev.cjs가 찾는 자리).
   대조하는 글: 봇마다의 자세한 소개, 보는 곳, 업무 강도마다 하는 일(모두 문장 통째로), 그리고 기능 이름(낱말 그대로).
   읽는 정보는 내 가게 화면에 이미 있는 칸 이름(하는 일, 손님 같은 것)이라 대조하지 않는다.
   기능 이름 가운데 공개판에 이미 있다는 표시(pub)나 목록을 만들 때 이미 코드에 있었다는 표시(known)가 달린 것은 이름 대조에서 뺀다. 그 기능의 문장은 그대로 대조한다.
   목록 파일 자체나 같은 내용의 사본(같은 이름이나 같은 바이트)이 대조할 곳에 있어도 걸린다.
   공개 저장소는 두 겹으로 본다. desktop, tools, tests, docs 네 폴더는 아직 추적하지 않은 파일까지 공백을 맞춰 읽고, 저장소에 추적하는 모든 글 파일은 git grep으로 글 그대로 찾고 목록의 바이트 사본은 git의 파일 지문으로 찾는다(카본 검수 H2).
   걸린 곳을 알릴 때 목록의 글은 옮기지 않고 몇째 글인지만 말한다(시험 기록과 검수 묶음에 글이 남지 않게).
   출시 Preview를 얼리는 도구와 설치본을 만드는 도구가 guardStage로 실을 폴더와 공개 저장소를 함께 대조한다. 공개 저장소만 볼 때는 이 파일을 바로 돌린다.
   저장소 대조를 node 시험으로 두지 않는 까닭: CI와 이 PC의 조건부 시험 일꾼은 목록이 없는 깨끗한 사본에서 돌아 늘 건너뜀이 된다 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');
const { devCapsFiles, DEV_CAPS_NAME, DEV_BOTS } = require('../src/solio-bots-dev.cjs');

const DESKTOP = path.resolve(__dirname, '..');
const TEXT_EXTS = Object.freeze(['cjs', 'mjs', 'js', 'jsx', 'ts', 'tsx', 'json', 'jsonl', 'html', 'htm', 'css', 'md', 'txt', 'svg', 'yml', 'yaml', 'csv', 'tsv', 'xml', 'toml', 'ini', 'gs', 'py', 'rs', 'sh', 'ps1', 'bat', 'cmd', 'srt', 'vtt']);
const TEXT_EXT = new RegExp(`\\.(?:${TEXT_EXTS.join('|')})$`, 'i');
/* 이보다 큰 글 파일은 읽지 않고 걸린 것으로 알린다(말없이 건너뛰면 그 안의 글을 놓친다) */
const MAX_TEXT = 64 * 1024 * 1024;
/* 이 파일이 실을 폴더에 있으면 사무실을 싣는 판이다(없으면 사무실이 없는 시험용 원본이라 대조할 것이 없다) */
const OFFICE_MARKS = Object.freeze(['renderer/solio-office-model.mjs', 'src/solio-bots-dev.cjs']);
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const norm = s => String(s).replace(/\s+/g, ' ');
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* 기능 목록 파일 자리. 환경 변수 SYNK_SOLIO_BOTS_DEV_FILE이 먼저이고, 준 저장소 뿌리와 이 도구가 든 저장소의 자리가 다음이다 */
function findCapsFile({ root = null, file = process.env.SYNK_SOLIO_BOTS_DEV_FILE } = {}) {
  if (file) { try { return fs.statSync(file).isFile() ? path.resolve(file) : null; } catch { return null; } }
  const seen = new Set();
  for (const r of [root, path.resolve(DESKTOP, '..')]) {
    if (!r) continue;
    for (const f of devCapsFiles(r)) {
      const k = path.resolve(f);
      if (seen.has(k)) continue;
      seen.add(k);
      try { if (fs.statSync(k).isFile()) return k; } catch {}
    }
  }
  return null;
}
/* 대조할 글을 뽑는다. 너무 짧은 문장은 흔한 말과 겹치므로 뺀다 */
function needlesOf(data) {
  const phrases = new Set(), names = new Set();
  const put = (set, s, min) => { const t = typeof s === 'string' ? norm(s).trim() : ''; if (t.length >= min) set.add(t); };
  for (const k of DEV_BOTS) {
    const b = data && data.bots && data.bots[k];
    if (!b || typeof b !== 'object') continue;
    put(phrases, b.job, 8);
    put(phrases, b.sees, 8);
    for (const s of Array.isArray(b.lv) ? b.lv : []) put(phrases, s, 8);
    for (const c of Array.isArray(b.caps) ? b.caps : []) if (c && c.pub !== true && c.known !== true) put(names, c.name, 2);
  }
  return { phrases: [...phrases], names: [...names] };
}
/* 목록 파일과 바이트가 같은 사본을 git이 아는 파일 지문(blob)으로 찾을 때 쓴다. 줄끝만 바꿔 넣은 사본도 같은 것으로 본다 */
function blobIds(raw) {
  const id = b => crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
  const lf = raw.toString('latin1').replace(/\r\n/g, '\n');
  return new Set([raw, Buffer.from(lf, 'latin1'), Buffer.from(lf.replace(/\n/g, '\r\n'), 'latin1')].map(id));
}
function loadList(file) {
  const raw = fs.readFileSync(file);
  let data;
  try { data = JSON.parse(raw.toString('utf8')); } catch { throw Error('Solio office: 기능 목록 파일을 읽지 못했다'); }
  const { phrases, names } = needlesOf(data);
  if (!phrases.length) throw Error('Solio office: 기능 목록에 대조할 글이 없다');
  const all = [...phrases.map(t => ({ kind: '문장', t })), ...names.map(t => ({ kind: '기능 이름', t }))];
  // 긴 글이 먼저 맞게 길이 차례로 잇는다
  const order = all.map((x, i) => i).sort((a, b) => all[b].t.length - all[a].t.length);
  return { file, size: raw.length, hash: sha(raw), blobs: blobIds(raw), all, re: new RegExp(order.map(i => esc(all[i].t)).join('|'), 'g'), index: new Map(all.map((x, i) => [x.t, i])) };
}
/* 파일 하나를 본다. 걸린 것: 사본(이름이나 바이트가 같다), 목록의 글(몇째 글인지만) */
/* \uXXXX와 \u{X…}로 적은 글자를 푼다. 풀 수 없는 값은 그대로 둔다 */
function unescapeU(text) {
  return text.replace(/\\u\{([0-9a-fA-F]{1,6})\}|\\u([0-9a-fA-F]{4})/g, (m, a, b) => {
    const c = parseInt(a || b, 16);
    try { return c <= 0x10ffff ? String.fromCodePoint(c) : m; } catch { return m; }
  });
}
function checkFile(abs, rel, list, max = MAX_TEXT) {
  const out = [];
  let st;
  try { st = fs.lstatSync(abs); } catch { return out; }
  if (!st.isFile()) return out;
  if (path.basename(rel) === DEV_CAPS_NAME) out.push({ rel, kind: '목록 파일', n: 0 });
  else if (st.size === list.size) { try { if (sha(fs.readFileSync(abs)) === list.hash) out.push({ rel, kind: '목록 사본', n: 0 }); } catch {} }
  if (!TEXT_EXT.test(rel)) return out;
  // 너무 큰 글 파일은 읽지 않고 걸린 것으로 알린다. 말없이 건너뛰면 그 안의 글을 놓친다(카본 검수 H1)
  if (st.size > max) { out.push({ rel, kind: TOO_BIG, n: 0 }); return out; }
  let text;
  try { text = norm(fs.readFileSync(abs, 'utf8')); } catch { return out; }
  // 묶은 번들처럼 한글을 \uXXXX로 적은 글도 풀어서 함께 본다(Fable 검수 F7)
  if (/\\u[0-9a-fA-F]{4}|\\u\{[0-9a-fA-F]{1,6}\}/.test(text)) text += ' ' + norm(unescapeU(text));
  const seen = new Set();
  list.re.lastIndex = 0;
  for (const m of text.matchAll(list.re)) {
    const i = list.index.get(m[0]);
    if (i === undefined || seen.has(i)) continue;
    seen.add(i);
    out.push({ rel, kind: list.all[i].kind, n: i + 1 });
  }
  return out;
}
function checkFiles(files, list, max = MAX_TEXT) { return files.flatMap(f => checkFile(f.abs, f.rel, list, max)); }
/* 폴더 안의 모든 파일(git과 상관없이). 바로 가기는 따라가지 않는다 */
function walk(dir) {
  const out = [], stack = [''];
  while (stack.length) {
    const rel = stack.pop();
    let entries;
    try { entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      const r = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) stack.push(r);
      else if (e.isFile()) out.push({ rel: r, abs: path.join(dir, r) });
    }
  }
  return out;
}
/* 공백을 맞춰 읽는 파일: desktop, tools, tests, docs 아래의 추적하는 파일과 아직 추적하지 않았지만 무시하지 않는 파일. desktop, tools, tests는 글 파일 모두, docs는 md만 읽는다.
   목록 파일 이름은 저장소 어디든 추적하는 파일이면 걸린다. 네 폴더 밖의 추적하는 파일은 trackedHits가 본다(공용 작업본은 무시하지 않는 큰 폴더가 많아 추적하지 않는 파일은 네 폴더 밖을 걷지 않는다) */
function repoFiles(repoRoot) {
  const ls = args => execFileSync('git', ['ls-files', ...args], { cwd: repoRoot, maxBuffer: 1 << 28 }).toString('utf8').split('\0').filter(Boolean);
  const read = f => (/^(?:desktop|tools|tests)\//.test(f) ? TEXT_EXT.test(f) : /^docs\//.test(f) && /\.md$/i.test(f));
  const files = new Set(ls(['--cached', '--others', '--exclude-standard', '-z', '--', 'desktop', 'tools', 'tests', 'docs']).filter(f => read(f) || path.basename(f) === DEV_CAPS_NAME));
  for (const f of ls(['--cached', '-z', '--', '*' + DEV_CAPS_NAME])) files.add(f);
  return [...files].map(rel => ({ rel, abs: path.join(repoRoot, rel) }));
}
/* 저장소에 추적하는 모든 파일을 본다(카본 검수 H2). 목록 파일과 바이트가 같은 사본은 git이 아는 파일 지문으로 찾고(이름이나 확장자를 바꿔도 걸린다),
   목록의 글은 git grep으로 작업본의 글 그대로 찾는다. 그림 같은 바이너리는 보지 않고, 줄이 바뀐 문장은 공백을 맞춰 읽는 네 폴더에서만 잡는다.
   목록 사본으로 걸린 파일은 그 안의 글을 따로 세지 않는다. 글을 담은 임시 패턴 파일은 이 PC의 임시 폴더에 두고 바로 지운다 */
function trackedHits(repoRoot, list) {
  const git = args => {
    const r = spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: repoRoot, maxBuffer: 1 << 30 });
    if (r.error) throw r.error;
    return r;
  };
  const out = [], copies = new Set();
  const ls = git(['ls-files', '-s', '-z']);
  if (ls.status !== 0) throw Error('git ls-files');
  const recs = ls.stdout.toString('utf8').split('\0').filter(Boolean);
  for (const rec of recs) {
    const m = /^\d+ ([0-9a-f]{40,64}) \d\t([\s\S]+)$/.exec(rec);
    if (m && list.blobs.has(m[1]) && !copies.has(m[2])) { copies.add(m[2]); out.push({ rel: m[2], kind: '목록 사본', n: 0 }); }
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-office-leak-'));
  try {
    const pat = path.join(dir, 'needles.txt');
    fs.writeFileSync(pat, list.all.map(x => x.t).join('\n') + '\n');
    const g = git(['grep', '-I', '-F', '-o', '-z', '--no-color', '-f', pat]);
    if (g.status === 1) return { hits: out, tracked: recs.length };
    if (g.status !== 0) throw Error('git grep');
    const seen = new Set();
    for (const line of g.stdout.toString('utf8').split('\n')) {
      const at = line.indexOf('\0');
      if (at < 0) continue;
      const rel = line.slice(0, at), i = list.index.get(line.slice(at + 1));
      if (i === undefined || copies.has(rel) || seen.has(rel + '\0' + i)) continue;
      seen.add(rel + '\0' + i);
      out.push({ rel, kind: list.all[i].kind, n: i + 1 });
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  return { hits: out, tracked: recs.length };
}
/* 두 겹에서 같은 곳이 걸리면 한 번만 알린다 */
function mergeHits(...lists) {
  const seen = new Set(), out = [];
  for (const h of lists.flat()) {
    const k = `${h.rel}\0${h.kind}\0${h.n}`;
    if (!seen.has(k)) { seen.add(k); out.push(h); }
  }
  return out;
}
/* 공개 저장소를 두 겹으로 대조한다. 저장소를 읽지 못하면 오류를 던진다 */
function repoHits(repoRoot, list) {
  const files = repoFiles(repoRoot), wide = trackedHits(repoRoot, list);
  return { files: files.length, tracked: wide.tracked, hits: mergeHits(checkFiles(files, list), wide.hits) };
}
const TOO_BIG = '너무 커서 대조하지 못한 글 파일';
/* 걸린 곳의 머리말. 큰 파일만 걸렸으면 글이 있다고 하지 않는다 */
const headOf = (where, hits) => hits.every(h => h.kind === TOO_BIG) ? `${where}에 너무 커서 대조하지 못한 글 파일이 있다` : `${where}에 봇 기능 목록의 글이 있다`;
/* 걸린 곳을 알린다. 목록의 글은 옮기지 않는다 */
function report(hits, max = 20) {
  const lines = hits.slice(0, max).map(h => `  ${h.rel}: ${h.kind}${h.n ? ` ${h.n}째` : ''}`);
  if (hits.length > max) lines.push(`  그 밖에 ${hits.length - max}곳`);
  return lines.join('\n');
}
/* 실을 폴더를 대조하고, root가 저장소 뿌리면 공개 저장소도 함께 대조한다(출시본은 목록이 있는 개발 PC에서만 만드니 늦어도 이때 찾는다).
   사무실을 싣는 판인데 목록 파일이 없거나 저장소를 읽지 못하면 대조하지 못했다고 멈춘다 */
function guardStage(stage, { root = null, file, repo = true, maxText = MAX_TEXT } = {}) {
  // 없는 폴더나 파일을 주면 사무실이 없는 폴더로 넘기지 않고 멈춘다(카본 검수 H3)
  let st = null;
  try { st = fs.statSync(stage); } catch {}
  if (!st || !st.isDirectory()) throw Error('Solio office: 실을 폴더가 없다. 대조할 폴더 자리를 확인한다');
  if (!OFFICE_MARKS.some(r => fs.existsSync(path.join(stage, r)))) return { checked: false, why: 'no-office' };
  const capsFile = findCapsFile({ root, file });
  if (!capsFile) throw Error('Solio office: 기능 목록 파일이 없어 실을 폴더를 대조하지 못했다. 출시본과 설치본은 기능 목록이 있는 개발 PC에서 만든다');
  const list = loadList(capsFile);
  const files = walk(stage), hits = checkFiles(files, list, maxText);
  if (hits.length) throw Error(`Solio office: ${headOf('실을 폴더', hits)}\n` + report(hits));
  if (!repo || !root) return { checked: true, files: files.length, repo: null };
  let r;
  try { r = repoHits(root, list); } catch { throw Error('Solio office: 공개 저장소의 파일 목록을 읽지 못해 대조하지 못했다'); }
  if (r.hits.length) throw Error(`Solio office: ${headOf('공개 저장소', r.hits)}\n` + report(r.hits));
  return { checked: true, files: files.length, repo: r.files, tracked: r.tracked };
}
/* 공개 저장소를 대조한다. 목록 파일이 없으면 통과가 아니라 대조하지 못한 것이다 */
function auditRepo({ repoRoot = path.resolve(DESKTOP, '..'), file } = {}) {
  const capsFile = findCapsFile({ root: repoRoot, file });
  if (!capsFile) return { checked: false, why: 'no-list' };
  const list = loadList(capsFile), r = repoHits(repoRoot, list);
  return { checked: true, files: r.files, tracked: r.tracked, needles: list.all.length, hits: r.hits };
}

module.exports = { findCapsFile, needlesOf, loadList, checkFile, checkFiles, walk, repoFiles, trackedHits, report, guardStage, auditRepo, OFFICE_MARKS, MAX_TEXT };

if (require.main === module) {
  const at = process.argv.indexOf('--stage');
  try {
    if (at > 0) {
      // 폴더를 주지 않았거나 없는 폴더면 1, 사무실 표지가 없는 폴더면 2로 마친다. 통과로 보이지 않게 한다(카본 검수 H3)
      const dir = process.argv[at + 1];
      if (!dir || dir.startsWith('--')) { console.error('대조할 실을 폴더를 --stage 뒤에 주세요.'); process.exitCode = 1; }
      else {
        const r = guardStage(path.resolve(dir), { repo: false });
        if (r.checked) console.log(`실을 폴더 ${r.files}개 파일에서 걸린 곳이 없습니다.`);
        else { console.log('사무실 표지가 없는 폴더라 대조하지 못했습니다. 실을 폴더가 맞는지 보세요.'); process.exitCode = 2; }
      }
    }
    else {
      const r = auditRepo();
      if (!r.checked) { console.log('건너뜀: 기능 목록 파일이 없어 대조하지 못했습니다.'); process.exitCode = 2; }
      else if (r.hits.length) { console.log(`${headOf('공개 저장소', r.hits).replace(/있다$/, '있습니다')}(${r.hits.length}곳).\n${report(r.hits)}`); process.exitCode = 1; }
      else console.log(`공개 저장소의 추적하는 파일 ${r.tracked}개와 네 폴더의 파일 ${r.files}개를 글 ${r.needles}가지와 대조했고 걸린 곳이 없습니다.`);
    }
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
