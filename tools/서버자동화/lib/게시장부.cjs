'use strict';
// 게시 성과 전용. 기록의 순서도 데이터다. 늦은 행은 기존 보관 파일의 두 구간 사이에 들어간다.
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const KIND = 'synk-perf-part/v1';
const LIMIT = 4 * 1024 * 1024;
const archive = '게시성과_보관';
const digest = s => createHash('sha256').update(s).digest('hex');
const rows = s => s.split(/\r?\n/).filter(l => l.trim());
const canonical = a => a.length ? a.join('\n') + '\n' : '';
const fail = why => { throw new Error('게시성과 장부 오류: ' + why); };
// 판정 명령은 게시 잠금 안에서 읽은 세대를 재사용한다. 수신·복구는 원문 바이트도 직접 대조한다.
function version(file) {
  const s = fs.statSync(file, { bigint: true, throwIfNoEntry: false });
  return s ? [s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join('/') : 'absent';
}
function checkSource(file, expected) {
  const same = typeof expected === 'string' ? raw(file) === expected :
    expected?.file === file && version(file) === expected.version;
  if (!same) throw Object.assign(new Error('게시성과 장부 오류: 동시 변경'), { code: 'PERF_CONFLICT' });
}
function snapshot(file) {
  const state = { file, version: version(file), source: raw(file) };
  checkSource(file, state);
  state.text = text(file, state.source);
  return state;
}
const bytes = line => Buffer.byteLength(line) + 2; // CRLF로 꺼낼 때까지 포함
function raw(file) {
  try { return fs.readFileSync(file, 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return ''; throw e; }
}
function part(file, hash) {
  if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) fail('조각 이름');
  return path.join(path.dirname(file), archive, hash + '.jsonl');
}
function marker(line) {
  let r;
  try { r = JSON.parse(line); } catch { if (line.includes('synk-perf-part')) fail('참조 JSON'); return; }
  if (typeof r?.kind !== 'string' || !r.kind.startsWith('synk-perf-part')) return;
  if (r.kind !== KIND || ![r.count, r.from, r.to].every(Number.isSafeInteger) ||
      !(0 <= r.from && r.from < r.to && r.to <= r.count)) fail('참조 형식');
  return r;
}
function dataOnly(lines) {
  for (const line of lines) if (marker(line)) fail('외부 또는 중첩 참조');
  return lines;
}
function checkDir(file) {
  const d = fs.lstatSync(path.dirname(file));
  if (!d.isDirectory() || d.isSymbolicLink()) fail('보관 폴더');
}
function readPart(file, hash) {
  checkDir(file);
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.size > LIMIT) fail('조각 파일');
  const s = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  if (digest(s) !== hash) fail('조각 해시 불일치 ' + hash);
  const a = dataOnly(rows(s));
  if (canonical(a) !== s) fail('조각 줄끝');
  for (const l of a) JSON.parse(l);
  return a;
}
function decode(file, source = raw(file)) {
  const parts = new Map(), records = [], saved = [];
  for (const line of rows(source)) {
    const ref = marker(line);
    if (!ref) { records.push(line); continue; }
    const { sha256, count, from, to } = ref;
    if (!parts.has(sha256)) parts.set(sha256, { data: readPart(part(file, sha256), sha256), end: 0 });
    const p = parts.get(sha256);
    if (p.end !== from || p.data.length !== count) fail('조각 순서 또는 개수');
    for (let i = from; i < to; i++) {
      saved.push({ sha256, count, i, line: p.data[i] });
      records.push(p.data[i]);
    }
    p.end = to;
  }
  for (const p of parts.values()) if (p.end !== p.data.length) fail('조각 누락');
  return { records, saved, parts };
}
function text(file, source = raw(file)) {
  const d = decode(file, source);
  if (!d.parts.size) return source;
  return canonical(d.records).replace(/\n/g, source.includes('\r\n') ? '\r\n' : '\n');
}
function paths(repo, source) {
  const main = 'docs/_ops/게시성과.jsonl';
  const p = decode(path.resolve(repo, main), source).parts;
  return [main, ...Array.from(p.keys(), h => 'docs/_ops/' + archive + '/' + h + '.jsonl')];
}
function stage(file, content, publish) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(tmp, content, { flag: 'wx', flush: true });
    publish(tmp);
  } finally { fs.rmSync(tmp, { force: true }); }
}
function replace(file, next, expected) {
  stage(file, next, tmp => {
    checkSource(file, expected);
    fs.renameSync(tmp, file);
  });
}
function store(file, lines) {
  const s = canonical(lines), sha256 = digest(s), dest = part(file, sha256);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  checkDir(dest);
  stage(dest, s, tmp => {
    try { fs.linkSync(tmp, dest); }
    catch (err) { if (err.code !== 'EEXIST') throw err; }
  });
  if (canonical(readPart(dest, sha256)) !== s) fail('이미 있는 조각과 다름');
  return { kind: KIND, sha256, count: lines.length, from: 0, to: lines.length };
}
function preserve(lines, saved) {
  const items = [];
  let n = 0;
  for (const line of lines) {
    const p = saved[n];
    if (!p || p.line !== line) { items.push(line); continue; }
    const previous = items.at(-1);
    if (previous?.sha256 === p.sha256 && previous.to === p.i) previous.to++;
    else items.push({ kind: KIND, sha256: p.sha256, count: p.count, from: p.i, to: p.i + 1 });
    n++;
  }
  if (n !== saved.length) fail('보관 기록이 사라지거나 순서가 바뀜');
  return items.map(v => typeof v === 'string' ? v : JSON.stringify(v));
}
// 호출자가 게시 잠금을 잡고 읽은 원문을 expected로 준다. 조각은 덮어쓰지 않고, 본체를 마지막에 바꾼다.
function write(file, expanded, expected, { limit = LIMIT } = {}) {
  checkSource(file, expected);
  if (!Number.isSafeInteger(limit) || limit < 200 || limit > LIMIT) fail('분할 크기');
  const source = typeof expected === 'string' ? expected : expected.source;
  const old = decode(file, source);
  const lines = dataOnly(rows(expanded));
  // 새 글에서 기존 행이 빠지거나 순서가 바뀌었으면 교체하지 않는다.
  let at = 0;
  for (const line of lines) if (line === old.records[at]) at++;
  if (at !== old.records.length) fail('기존 행 누락 또는 순서 변경');
  const packed = pack(file, preserve(lines, old.saved), limit);
  // 구간 참조만 많아져도 중단되지 않도록 이 경우에만 펼친 순서대로 다시 묶는다.
  const head = packed || (old.saved.length && pack(file, lines, limit));
  if (!head) fail('참조와 본체가 분할 한도 초과');
  const next = canonical(head).replace(/\n/g, expanded.includes('\r\n') ? '\r\n' : '\n');
  if (canonical(decode(file, next).records) !== canonical(lines)) fail('분할 전후 기록 불일치');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (next !== source) replace(file, next, expected);
  return next;
}
function pack(file, items, limit) {
  let size = 0;
  for (const line of items) {
    if (bytes(line) > limit) fail('한 행이 분할 한도 초과');
    size += bytes(line);
  }
  const head = [];
  for (let i = 0; i < items.length;) {
    if (size <= limit || marker(items[i])) { head.push(items[i++]); continue; }
    let chunk = 0;
    const start = i;
    while (i < items.length && chunk + bytes(items[i]) <= limit && !marker(items[i])) chunk += bytes(items[i++]);
    if (chunk <= 190) { head.push(...items.slice(start, i)); continue; }
    const ref = JSON.stringify(store(file, items.slice(start, i)));
    head.push(ref);
    size += bytes(ref) - chunk;
  }
  return size <= limit ? head : null;
}
module.exports = { KIND, LIMIT, raw, text, snapshot, write, paths, dataOnly, rows, replace };
