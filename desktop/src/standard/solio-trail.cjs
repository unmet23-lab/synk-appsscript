'use strict';
/* 솔리오 표준, 기록(2026-12-24 1판). 모든 기능이 같은 꼴의 한 줄을 남긴다.
   한 줄: {at 때, app 앱 판, id 기능, step 걸음, ok, why 까닭, raw 원래 이름, file 우리 코드의 자리, ms, odd 카드에 없던 까닭, part 그 가운데 몇 건만의 일, times 이어진 횟수}
   손님의 글, 이름, 주소, 금액, 열쇠는 적지 않는다. 같은 줄은 하루에 한 번만 적고 나머지는 횟수로 센다. 그래서 석 달 치가 한눈에 읽힌다.
   읽을 때는 node desktop/tools/solio-trail.cjs */
const path = require('node:path'), fsp = require('node:fs/promises');
const {hasSecret} = require('../solio-member-file.cjs');
const DAY = 864e5, MOST = 400;
/* 칸마다 정한 꼴만 남긴다. 오류 이름 자리에 손님의 글이나 전화번호나 열쇠가 섞여 들어와도 적히지 않는다 */
const SHAPE = {
  app: /^\d+(?:\.\d+){0,3}$/, id: /^[a-z][a-z0-9-]{0,63}$/, why: /^[A-Z][A-Z_]{1,20}$/,
  raw: /^(?:(?=(?:\D*\d){0,4}\D*$)(?![A-Z0-9]{17})[A-Z][A-Z0-9_]{1,47}|[A-Z][A-Za-z]{0,40}Error|[1-5]\d\d)$/, // 대문자 이름, …Error, 응답 번호. 밑줄 없이 긴 것은 열쇠일 수 있어 버린다
  file: /^[\p{L}\w.-]{1,80}\.(?:cjs|mjs|js):\d+$/u,
};
const STEPS = ['읽기', '준비', '남기기', '하기', '적기', '되돌리기', '답하기', '보기', '카드'];
const safe = (k, v) => (typeof v === 'string' && SHAPE[k].test(v) && !hasSecret(v) ? v : null);
function clean(l) {
  const raw = safe('raw', l.raw) ?? (l.step === '카드' && /^(?:[1-9]|10) [가-힣 ]{1,40}$/.test(l.raw) ? l.raw : null), file = safe('file', l.file);
  return {at: Number(l.at) || 0, app: safe('app', l.app), id: safe('id', l.id), step: STEPS.includes(l.step) ? l.step : null, ok: l.ok === true, why: safe('why', l.why),
    ...(raw ? {raw} : {}), ...(file ? {file} : {}), ...(Number.isFinite(l.ms) ? {ms: Math.round(l.ms)} : {}), ...(Number.isInteger(l.part) ? {part: l.part} : {}), ...(l.odd === true ? {odd: true} : {}), ...(l.times > 1 ? {times: l.times} : {})};
}

function createTrail({dir, io = fsp, keepMonths = 3}) {
  const counts = new Map(), down = new Map(); // counts 오늘 이미 적은 줄마다 그 뒤로 몇 번 더 났나, down 멈춰 있는 기능
  let chain = Promise.resolve();
  const month = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  let pruned = false;
  /* 석 달보다 오래된 파일은 앱을 켜고 처음 적을 때 지운다. 남은 파일의 이름을 준다 */
  async function keepNew() {
    const files = (await io.readdir(dir).catch(() => [])).filter(f => /^\d{4}-\d\d\.jsonl$/.test(f)).sort(); pruned = true;
    for (const f of files.slice(0, -keepMonths)) await io.rm(path.join(dir, f), {force: true}).catch(() => {});
    return files.slice(-keepMonths);
  }
  const append = l => { chain = chain.then(async () => { await io.mkdir(dir, {recursive: true}); await io.appendFile(path.join(dir, month(l.at) + '.jsonl'), JSON.stringify(clean(l)) + '\n'); if (!pruned) await keepNew(); }).catch(() => {}); }; // 기록이 막혀도 일은 막히지 않는다
  const spill = (key, was) => { counts.delete(key); if (was.more) append({...was.line, at: was.at, times: was.more}); };
  function log(line) {
    const l = clean(line); // 세는 이름표에도 정한 꼴만 넣는다. 버릴 글이 매번 달라 같은 줄이 되풀이되지 않게 한다
    const whole = l.part === undefined, back = l.ok && !l.raw && l.step === '남기기';
    if (back && !down.get(l.id)) return; // 잘된 준비는 적지 않는다. 멈췄다가 다시 잘된 때만 한 줄 적는다
    if (whole && (back || !l.ok)) down.set(l.id, !l.ok);
    if (back) for (const [key, was] of counts) if (was.line.id === l.id) spill(key, was); // 풀리면 그동안 센 것을 적는다
    const key = [l.id, l.step, l.ok, l.why, l.raw, l.file, whole].join('|'), was = counts.get(key);
    if (was && l.at >= was.line.at && l.at - was.line.at < DAY) { was.more++; was.at = l.at; return; }
    if (was) spill(key, was);
    if (counts.size >= MOST) { const [first, old] = counts.entries().next().value; spill(first, old); }
    counts.set(key, {line: l, at: l.at, more: 0}); append(l);
  }
  /* 세어 둔 것까지 파일에 적는다 */
  async function flush() { for (const [key, was] of [...counts]) if (was.more) { append({...was.line, at: was.at, times: was.more}); was.more = 0; counts.set(key, was); } await chain; }
  async function read() {
    await flush();
    const out = [];
    for (const f of await keepNew()) for (const s of (await io.readFile(path.join(dir, f), 'utf8')).split('\n')) { try { if (s) out.push(JSON.parse(s)); } catch { /* 반쯤 적힌 마지막 줄 */ } }
    return out;
  }
  return {log, read, flush};
}
/* 어느 기능의 어느 걸음이 왜 멈췄고 코드 어디인지, 많이 난 차례로. 되살린 일, 짝을 만들지 못한 일, 한 일을 바로 적지 못해 외워 둔 일도 함께 센다. 셋 다 멈춤은 아니지만 자료가 위태로웠던 때다 */
function trailTable(lines) {
  const by = new Map();
  for (const l of lines) {
    if (l.ok && !/^(?:RESTORED|RESTARTED|NO_TWIN|NOT_YET)/.test(l.raw || '')) continue;
    const k = [l.id, l.step, l.why, l.raw || '', l.file || ''].join('|'), was = by.get(k);
    by.set(k, {id: l.id, step: l.step, why: l.why || '되살림', raw: l.raw || null, file: l.file || null, times: (was?.times || 0) + (l.times || 1), last: Math.max(was?.last || 0, l.at), app: l.app, odd: !!l.odd});
  }
  return [...by.values()].sort((a, b) => b.times - a.times || b.last - a.last);
}
module.exports = {createTrail, trailTable, clean};
