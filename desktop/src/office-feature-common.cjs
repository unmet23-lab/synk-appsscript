'use strict';
/*
 * 브랜딩 · 홈페이지 제작 · 자동 답장(12-04)이 함께 쓰는 것: 글 다듬기, 색 값 검증, 지어낸 사실 거르기, 사업계획서 요약, 시안 이력, 파일 내보내기.
 * 저장은 모두 createFeatureStore의 부서 폴더 안이고, 쓰기는 writeJson의 원자 교체와 계정 확인을 거친다.
 */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {sameFile} = require('./solio-member-file.cjs');

const fail = code => Object.assign(new Error(code), {code});
// 결합 이모지(👩‍💻)를 잇는 \u200c · \u200d는 글자의 일부라 둔다. 제로폭 공백 · 방향 제어 · BOM은 막는다
const CONTROL_LINE = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;
const CONTROL_TEXT = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/;
const CONTROL_ALL = new RegExp(CONTROL_LINE.source, 'g');
const READ_ID = /^\d{8}T\d{6}Z-[0-9a-f-]{36}$/;
const HEX = /^#[0-9A-Fa-f]{6}$/;
const cleanLine = (v, n) => (typeof v === 'string' ? v.replace(CONTROL_ALL, ' ').replace(/\s+/g, ' ').trim().slice(0, n).replace(/[\ud800-\udbff]$/, '') : '');
const lineOk = (v, n) => typeof v === 'string' && v.length <= n && !CONTROL_LINE.test(v);
const textOk = (v, n) => typeof v === 'string' && v.length <= n && !CONTROL_TEXT.test(v);
const hexOf = v => (typeof v === 'string' && HEX.test(v) ? v.toUpperCase() : null);
const only = (args, keys) => Object.keys(args).every(k => keys.includes(k));
const plainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const readIdOk = v => typeof v === 'string' && READ_ID.test(v);

/* 두 색의 대비(WCAG). 홈페이지의 글자색을 고를 때 쓴다 */
function luminance(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); }

/* 글이 받은 사실에 없는 것을 지어냈는지: 받은 글에 없는 숫자, 이메일, 링크, 행정구역 주소, 한글 값, 후기 · 별점 · 순위 낱말 */
const CLAIM = /후기|리뷰|별점|평점|만족도|추천율|재구매율|수상|일위|최저가|무료|할인/g;
const PLACE = /특별시|광역시|특별자치|[가-힣]{1,5}(?:구|군|읍|면|동)\s+[가-힣]{1,8}(?:로|길|동|리)(?=[\s,.]|에|의|$)/g;
const PRICE_WORD = /[일이삼사오육칠팔구십백천만억]{1,8}\s*원(?=[\s,.에의은이을부까]|$)/g;
/* 숫자가 원문에 있어도 뜻이 바뀌면 지어낸 것이다(「상품 12종」에서 「경력 12년」). 숫자와 단위, 주장 낱말과 숫자를 짝으로 견준다 */
const UNIT_PAIR = /\d+(?:[.,]\d+)*\s*(?:(?:km|kg|m|g)(?![a-z])|년|개월|주|일|시간|분|명|인|팀|곳|개|종|건|회|차|배|위|등|%|퍼센트|원|만|억|천|평|㎡)/gi;
const CLAIM_PAIR = /(?:경력|업력|창립|설립|누적|돌파|달성|보유|운영|평균|최대|최소|상위)[\s:·\-/()[\]]*\d+(?:[.,]\d+)*/gi;
const pairsOf = (text, re) => (text.match(re) || []).map(x => x.replace(/[\s:·\-/()[\]]+/g, '').toLowerCase());
const JOINERS = /[\u200c\u200d]/g;
const PHONE_WORD = /[공영일이삼사오육칠팔구]{3}[\s-][공영일이삼사오육칠팔구]{3,4}/g;
/* 숫자나 경력의 주인을 넓히는 말. 받은 글에 없는데 숫자 · 경력과 한 문장에 서면 과장이다(「대표 경력 12년」에서 「전 직원 경력 12년」) */
const SCOPE = /전\s*직원|전원|모두|모든|전체|평균|누적|최소|최대|연간|월간|업계|국내|세계|최초|유일/g;
const CAREER_OWNER = /[가-힣A-Za-z0-9]{1,8}\s*(?:경력|업력)(?!\s*단절)/g;
const compact = s => s.replace(/\s+/g, '');
function widensOwner(s, from) {
  const known = compact(from);
  if ((s.match(CAREER_OWNER) || []).some(x => !known.includes(compact(x)))) return true;
  return s.split(/[\n!?。]|\.(?!\d)/).some(piece => /\d|경력|업력/.test(piece) && (piece.match(SCOPE) || []).some(x => !known.includes(compact(x))));
}
/* 경력의 주인과 기간은 한 쌍이다. 「대표 경력 12년, 전 직원 경력 3년」에서 「전 직원 경력 12년」은 지어낸 것이다.
   주인은 앞의 두 낱말까지 함께 보고(하나뿐이면 그 낱말), 그 쌍이 받은 글에 그대로(띄어쓰기는 무시) 없으면 참이다 */
const OWNER_WORD = '[가-힣A-Za-z0-9]{1,30}', SPAN = '\\d+(?:[.,]\\d+)?\\s*(?:년|개월)', CAREER = '(?:경력|업력)';
// 낱말 사이의 괄호와 구분자는 없는 것으로 본다(「경력(12년)」, 「경력: 12년」)
const GAP = '[\\s:·\\-/()\\[\\]]*';
const APPROX = '(?:약|총|합계|누적|만|거의|대략)';
const CAREER_SPANS = [`(?:${OWNER_WORD}\\s+)?${OWNER_WORD}`].flatMap(owner => [
  new RegExp(`(${owner})${GAP}(${CAREER})(?:은|는|이|가|도|만)?${GAP}(?:${APPROX}\\s*)?(${SPAN})`, 'gi'),
  new RegExp(`(${owner})${GAP}(?:${APPROX}\\s*)?(${SPAN})(?:의)?${GAP}(${CAREER})(?!${GAP}단절)`, 'gi')]);
function swapsCareer(s, from) {
  const plain = v => v.replace(new RegExp(`(경력|업력)(?:은|는|이|가|도|만)?([\\s:·\\-/()[\\]]*)(?:${APPROX}\\s*)?(?=\\d)`, 'g'), '$1$2').replace(new RegExp(`([\\s:·\\-/()[\\]])${APPROX}\\s*(?=\\d)`, 'g'), '$1').replace(/(년|개월)의(?=[\s:·\-/()[\]]*(?:경력|업력))/g, '$1');
  const known = plain(from);
  return CAREER_SPANS.some(re => [...s.matchAll(re)].some(m => {
    const flex = [...compact(m[1] + m[2] + m[3])].map((c, i, all) => c.replace(/[.]/g, '\\.') + (i === all.length - 1 ? '' : /[\d.]/.test(c) && /[\d.]/.test(all[i + 1]) ? '' : GAP)).join('');
    // 앞 글자가 이어지면 다른 낱말이다(「부대표 경력 12년」은 「대표 경력 12년」이 아니다)
    return !new RegExp('(?<![가-힣A-Za-z0-9])' + flex, 'i').test(known);
  }));
}
function inventsFacts(text, source) {
  // 안 보이는 이음 글자를 끼워 낱말이나 숫자를 감추지 못하게 빼고 본다
  const s = String(text || '').replace(JOINERS, ''), from = String(source || '').replace(JOINERS, '');
  if (/[^\s@]@[^\s@]+\.[^\s@]/.test(s) || /https?:|www\.|\b[a-z0-9-]{1,60}\.(?:com|net|org|kr|io|co|shop)\b/i.test(s)) return true;
  const known = new Set(from.match(/\d+/g) || []);
  if ((s.match(/\d+/g) || []).some(n => !known.has(n))) return true;
  if ([UNIT_PAIR, CLAIM_PAIR].some(re => { const have = new Set(pairsOf(from, re)); return pairsOf(s, re).some(p => !have.has(p)); })) return true;
  if (/\d/.test(s) && ['경력', '업력'].some(w => s.includes(w) && !from.includes(w))) return true;
  if (widensOwner(s, from) || swapsCareer(s, from)) return true;
  return [CLAIM, PLACE, PRICE_WORD, PHONE_WORD].some(re => (s.match(re) || []).some(w => !from.includes(w)));
}

/* 사업계획서에서 확인된 사실만. 이 회원의 모든 부서에서 가장 늦은 읽기 */
async function planFacts(ctx) {
  let best = null;
  try { best = await require('./office-feature-market-demand-host.cjs').latestPlanSnapshot(ctx); } catch { best = null; }
  const known = field => [...new Set((best?.profile?.fields?.[field] || []).filter(f => f?.status === 'known').map(f => cleanLine(f.value, 200)).filter(v => v && !v.includes('[가림]')))].slice(0, 6);
  return {ready: !!best?.profile, overview: known('overview'), industry: known('industry'), products: known('products'), targetCustomers: known('targetCustomers'), differentiators: known('differentiators')};
}

/* ── 시안 이력: reads/<번호>.json. 링크 · 정션을 따라가지 않는다 ── */
const stamp = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const sameKey = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
async function readsSafe(dir, io) {
  const folder = path.join(dir, 'reads');
  try {
    const st = await io.lstat(folder);
    if (st.isSymbolicLink() || !st.isDirectory() || (await io.lstat(dir)).isSymbolicLink()) return false;
    const base = path.resolve(dir, '../../../../..'); // userData/Office/<회원>/features/<기능>/<부서>
    return sameKey(path.relative(await io.realpath(base), await io.realpath(folder)), path.relative(base, folder));
  } catch (e) { return e.code === 'ENOENT' ? null : false; }
}
/* readsSafe의 동기판. 지우기 바로 앞의 마지막 확인에 쓴다(기다림이 없어 계정 전환이 끼어들지 못한다) */
function readsSafeSync(dir) {
  const folder = path.join(dir, 'reads');
  try {
    const st = fs.lstatSync(folder);
    if (st.isSymbolicLink() || !st.isDirectory() || fs.lstatSync(dir).isSymbolicLink()) return false;
    const base = path.resolve(dir, '../../../../..');
    return sameKey(path.relative(fs.realpathSync.native(base), fs.realpathSync.native(folder)), path.relative(base, folder));
  } catch (e) { return e.code === 'ENOENT' ? null : false; }
}
async function readNames(dir, io) {
  if (!await readsSafe(dir, io)) return [];
  let names = [];
  try { names = await io.readdir(path.join(dir, 'reads')); } catch { return []; }
  return names.filter(n => n.endsWith('.json') && READ_ID.test(n.slice(0, -5))).sort().reverse();
}
/* 파일이 없거나 내용이 깨졌을 때만 null. 디스크 오류를 「없음」으로 보면 다른 시안이 대신 보이므로 STORAGE로 알린다 */
async function readOne(store, dir, io, readId, valid) {
  if (!readIdOk(readId)) return null;
  const safe = await readsSafe(dir, io);
  if (safe === false) throw fail('STORAGE');
  if (safe === null) return null;
  const file = path.join(dir, 'reads', readId + '.json');
  try {
    const st = await io.lstat(file);
    if (!st.isFile() || st.isSymbolicLink()) return null;
    const r = await store.readJson(file, {missing: null});
    return r && r.id === readId && valid(r) ? r : null;
  } catch (e) {
    if (e?.code === 'ENOENT' || e?.code === 'BROKEN') return null;
    throw fail('STORAGE');
  }
}
/* 새 이력의 시각과 번호. 같은 초에 두 번 만들거나 PC 시계가 뒤로 가도 새것이 뒤에 온다 */
async function newReadId(dir, io, now, seed) {
  let at = now;
  const last = (await readNames(dir, io))[0];
  if (last) {
    const t = Date.parse(last.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z.*$/, '$1-$2-$3T$4:$5:$6Z'));
    if (Number.isFinite(t)) at = Math.max(at, t + 1000);
  }
  return {at, id: stamp(at) + '-' + (seed || randomUUID())};
}
/* 이력 파일 하나만 쓴다. 정리는 list.json을 남긴 뒤 trimReads가 한다 */
async function writeRead(store, dir, io, record, current) {
  if (await readsSafe(dir, io) === false) throw fail('STORAGE');
  await store.writeJson(path.join(dir, 'reads'), record.id + '.json', record, current);
}
/* 기본 파일 도구인가. 시험이 끼운 도구면 false */
const realIo = io => !io || io === fsp;
/* trimReads의 동기판. 처음부터 끝까지 기다림이 없어, 저장을 마친 뒤 답하기까지 로그인 전환이 끼어들 틈이 없다 */
function trimReadsSync(dir, keep, current, protectIds = []) {
  if (!readsSafeSync(dir)) return;
  const folder = path.join(dir, 'reads'), safe = new Set(protectIds.filter(readIdOk).map(x => x + '.json'));
  let names = [];
  try { names = fs.readdirSync(folder); } catch { return; }
  names = names.filter(n => n.endsWith('.json') && READ_ID.test(n.slice(0, -5))).sort().reverse();
  let room = Math.max(0, keep - names.filter(n => safe.has(n)).length);
  for (const name of names) {
    if (safe.has(name) || room-- > 0) continue;
    try {
      const file = path.join(folder, name);
      if (!readsSafeSync(dir)) continue;
      const st = fs.lstatSync(file);
      if (!st.isFile() || st.isSymbolicLink()) continue;
      if (!current()) throw fail('AUTH_CHANGED');
      fs.unlinkSync(file);
    } catch (e) { if (e?.code === 'AUTH_CHANGED') throw e; /* 다음에 다시 정리한다 */ }
  }
}
/* 최신 keep개만 남긴다. protectIds(고른 시안 · 최신 시안)는 오래돼도 그 안에 자리를 잡아 둔다 */
async function trimReads(dir, io, keep, current, protectIds = []) {
  if (realIo(io)) return trimReadsSync(dir, keep, current, protectIds);
  // 비동기 rm은 안에서 기다린 뒤 지운다. 실제 파일은 확인부터 지우기까지 기다림이 없는 동기 호출로 지운다
  const sync = typeof io.unlinkSync === 'function';
  const names = await readNames(dir, io), safe = new Set(protectIds.filter(readIdOk).map(x => x + '.json'));
  let room = Math.max(0, keep - names.filter(n => safe.has(n)).length);
  for (const name of names) {
    if (safe.has(name) || room-- > 0) continue;
    if (!current()) throw fail('AUTH_CHANGED');
    try {
      const file = path.join(dir, 'reads', name);
      if (sync) {
        if (!readsSafeSync(dir)) continue;
        const now = fs.lstatSync(file);
        if (!now.isFile() || now.isSymbolicLink()) continue;
        if (!current()) throw fail('AUTH_CHANGED');
        io.unlinkSync(file);
        continue;
      }
      const st = await io.lstat(file);
      if (!st.isFile() || st.isSymbolicLink() || !await readsSafe(dir, io)) continue;
      // 기다리는 사이 계정이 바뀌었으면 지우지 않는다. 이 확인과 지우기 사이에는 기다림이 없다
      if (!current()) throw fail('AUTH_CHANGED');
      await (io.unlink ? io.unlink(file) : io.rm(file, {force: true}));
    } catch (e) { if (e?.code === 'AUTH_CHANGED') throw e; /* 다음에 다시 정리한다 */ }
  }
}
async function saveRead(store, dir, io, record, keep, current, protectIds = []) {
  await writeRead(store, dir, io, record, current);
  if (Number.isInteger(keep)) await trimReads(dir, io, keep, current, [record.id, ...protectIds]);
}
/* list.json에 남은(커밋된) 최신 이력. 번호가 없으면 없는 것이다. 폴더에 남은 미커밋 파일은 보지 않는다 */
async function committedRead(store, dir, io, readId, valid) {
  return readIdOk(readId) ? readOne(store, dir, io, readId, valid) : null;
}

/* 저장할 폴더와 그 윗폴더가 모두 진짜 폴더인지 본다. 링크나 정션이 하나라도 있으면 거절하고, 실제 경로를 돌려준다 */
const MAC_LINKS = new Set(['/var', '/tmp', '/etc']);
function assertSafeDir(dir) {
  try {
    const st = fs.lstatSync(dir);
    if (st.isSymbolicLink() || !st.isDirectory()) throw fail('UNSAFE_PATH');
    for (let cur = path.resolve(dir); ; cur = path.dirname(cur)) {
      if (fs.lstatSync(cur).isSymbolicLink() && !(process.platform === 'darwin' && MAC_LINKS.has(cur))) throw fail('UNSAFE_PATH');
      if (path.dirname(cur) === cur) break;
    }
    return fs.realpathSync.native(dir);
  } catch { throw fail('UNSAFE_PATH'); }
}
/* ── 파일로 내보내기. 경로는 본체의 저장 창만 다루고 화면에는 파일 이름만 돌려준다.
   계정 확인과 이름 바꾸기 사이에 기다림이 없어 다른 계정으로 바뀐 뒤에는 쓰지 않는다 ── */
/* 하드링크를 지원하지 않는 저장소의 답. 윈도우의 exFAT USB는 EISDIR로 온다 */
const NO_LINK = new Set(['EXDEV', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EACCES', 'EISDIR', 'EINVAL']);
async function exportText(ctx, {defaultName, filters, data}) {
  if (typeof ctx.saveFile !== 'function') throw fail('NOT_AVAILABLE');
  const current = ctx.current || (() => true);
  if (!current()) throw fail('AUTH_CHANGED');
  const target = await ctx.saveFile({defaultName, filters});
  if (!current()) throw fail('AUTH_CHANGED');
  if (!target) return {ok: false, code: 'CANCELLED'};
  if (typeof target !== 'string' || !path.isAbsolute(target)) throw fail('VALUE');
  // 저장 창이 닫힌 때의 그 자리. 마지막에 이때와 다르면 덮지 않는다
  let beforeTarget = null;
  try { beforeTarget = fs.lstatSync(target, {bigint: true}); } catch (e) { if (e.code !== 'ENOENT') throw fail('UNSAFE_PATH'); }
  if (beforeTarget && (beforeTarget.isSymbolicLink() || !beforeTarget.isFile() || Number(beforeTarget.nlink) > 1)) throw fail('UNSAFE_PATH');
  const dir = path.dirname(target), expected = assertSafeDir(dir), name = path.basename(target);
  const temp = path.join(dir, '.' + name + '.' + randomUUID() + '.tmp');
  const unsafe = () => fail('UNSAFE_PATH');
  let dirStat = null, opened = null, fd = null;
  const sameDir = () => { if (!sameKey(assertSafeDir(dir), expected) || !sameFile(fs.lstatSync(dir, {bigint: true}), dirStat)) throw unsafe(); };
  const sameTemp = () => { const st = fs.lstatSync(temp, {bigint: true}); if (st.isSymbolicLink() || !sameFile(st, opened)) throw unsafe(); };
  const safely = work => { try { work(); } catch { throw unsafe(); } };
  try {
    safely(() => { dirStat = fs.lstatSync(dir, {bigint: true}); sameDir(); });
    const {O_CREAT, O_EXCL, O_WRONLY, O_NOFOLLOW = 0} = fs.constants;
    // 빈 파일만 먼저 열고, 연 파일이 고른 폴더 안의 그 파일인지 본 뒤에야 글을 쓴다
    fd = fs.openSync(temp, O_CREAT | O_EXCL | O_WRONLY | O_NOFOLLOW, 0o600);
    opened = fs.fstatSync(fd, {bigint: true});
    safely(() => {
      if (!opened.isFile() || Number(opened.nlink) > 1) throw unsafe();
      sameTemp();
      sameDir();
      if (!sameKey(path.dirname(fs.realpathSync.native(temp)), expected)) throw unsafe();
    });
    fs.writeFileSync(fd, data, 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd); fd = null;
    if (!current()) throw fail('AUTH_CHANGED');
    // 여기부터 이름 바꾸기까지 기다림이 없다
    const finalTemp = path.join(expected, path.basename(temp)), finalTarget = path.join(expected, name);
    const stillEmpty = () => { try { fs.lstatSync(finalTarget); } catch (e) { if (e.code === 'ENOENT') return; } throw unsafe(); };
    safely(() => { sameDir(); sameTemp(); });
    if (beforeTarget) {
      // 덮어쓰기를 허락받은 그 파일 그대로일 때만 바꾼다
      safely(() => {
        const st = fs.lstatSync(finalTarget, {bigint: true});
        if (st.isSymbolicLink() || !st.isFile() || Number(st.nlink) > 1 || !sameFile(st, beforeTarget) || st.size !== beforeTarget.size || st.mtimeNs !== beforeTarget.mtimeNs) throw unsafe();
      });
      fs.renameSync(finalTemp, finalTarget);
      opened = null;
    } else {
      // 비어 있던 자리: 이미 있으면 실패하는 하드링크로 넣는다. 그사이 다른 앱이 만든 파일을 덮지 않는다
      stillEmpty();
      let linked = false;
      try { fs.linkSync(finalTemp, finalTarget); linked = true; } catch (e) {
        if (e.code === 'EEXIST') throw unsafe();
        if (!NO_LINK.has(e.code)) throw e;
      }
      if (linked) {
        // 저장은 끝났다. 임시 이름을 못 지우면 아래 finally에서 한 번 더 지운다
        try { fs.unlinkSync(finalTemp); opened = null; } catch { /* 아래에서 다시 */ }
      } else {
        stillEmpty();
        fs.renameSync(finalTemp, finalTarget);
        opened = null;
      }
    }
  } catch (e) {
    throw ['AUTH_CHANGED', 'UNSAFE_PATH'].includes(e.code) ? e : fail('STORAGE');
  } finally {
    if (fd !== null) try { fs.closeSync(fd); } catch { /* 이미 닫혔다 */ }
    // 폴더나 임시 파일이 바뀌었으면 건드리지 않는다
    if (opened) try { sameDir(); sameTemp(); fs.unlinkSync(temp); } catch { /* 남은 임시 파일은 그대로 둔다 */ }
  }
  return {ok: true, name: path.basename(target)};
}

module.exports = {fail, CONTROL_LINE, READ_ID, readIdOk, cleanLine, lineOk, textOk, hexOf, only, plainObject, contrast, inventsFacts, planFacts, readOne, committedRead, newReadId, writeRead, realIo, trimReadsSync, trimReads, saveRead, assertSafeDir, exportText};
