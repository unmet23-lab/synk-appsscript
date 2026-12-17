'use strict';
/*
 * 브랜딩(유료 5)과 홈페이지 제작(유료 4)이 함께 쓰는 저장 · 글 · 업무 도우미(12-04).
 * - 저장: 회원마다 한 줄 서기(store.line) 안에서 읽고 쓴다. 쓰기 바로 앞에 로그인과 링크를 다시 보고, 비밀값 꼴이 든 값은 쓰지 않는다.
 * - 내보내기: 저장 창이 준 자리에 새 임시 파일로 쓴 뒤 이름을 바꿔 넣는다. 경로는 돌려주지 않고 파일 이름만 돌려준다.
 */
const fs = require('./write-guard.cjs').fs;
const fsp = require('./write-guard.cjs').fsp;
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {hasSecret: baseHasSecret, CONTROL, sameKey, sameFile} = require('./solio-member-file.cjs');
const {GEMINI_AQ_PATTERN} = require('./byok-fallback-vault.cjs');
const hasSecret = text => baseHasSecret(text) || (typeof text === 'string' && GEMINI_AQ_PATTERN.test(text));

const fail = code => Object.assign(new Error(code), {code});
const STOP = new Set(['LIMIT', 'LOGIN', 'NO_CLI', 'CANCELLED', 'AUTH_CHANGED', 'NATIVE']);
const RECORD_ID = /^\d{8}T\d{6}Z-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const JOB_MS = 30 * 60_000;
const ACTIVE = ['queued', 'running', 'terminal', 'paused'];
const SECRET = Object.freeze({ok: false, code: 'SECRET_DETECTED'}), BAD = Object.freeze({ok: false, code: 'VALUE'}), BUSY = Object.freeze({ok: false, code: 'BUSY'});
/* 여러 줄 글의 제어 글자: 줄바꿈과 탭만 받는다 */
const BAD_BODY = new RegExp(CONTROL.source.replace('\\u0000-\\u001f', '\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f'));

// ───────────── 글 ─────────────

const plainObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const only = (args, keys) => Object.keys(args).every(k => keys.includes(k));
const count = v => [...v].length;
const lineOK = (v, n, empty = true) => typeof v === 'string' && v.length <= n * 2 && count(v) <= n && !CONTROL.test(v) && (empty || !!v.trim());
const bodyOK = (v, n) => typeof v === 'string' && v.length <= n * 2 && count(v) <= n && !BAD_BODY.test(v) && !!v.trim();
const clean = (v, n) => [...(typeof v === 'string' ? v : '').toWellFormed().replace(new RegExp(CONTROL.source, 'g'), ' ').replace(/\s+/g, ' ').trim()].slice(0, n).join('').trim();
/* 화면과 남에게 가는 글: 가운뎃점과 줄표를 쉼표로, 숫자 사이의 줄표는 물결로 바꾼다 */
const tidy = (v, n) => clean(clean(v, n * 2).replace(/(\d) ?— ?(?=\d)/g, '$1~').replace(/ ?[·•—]+ ?/g, ', ').replace(/^, |, $/g, ''), n);
const tidyList = (v, max, n) => [...new Set((Array.isArray(v) ? v : []).slice(0, 40).map(x => tidy(x, n)).filter(Boolean))].slice(0, max);
/* 앞은 자르고 꼬리(확인 지시)는 남긴다 */
const capText = (text, tail, max = 7900) => text.slice(0, max - tail.length).replace(/[\ud800-\udbff]$/, '') + tail;

// ───────────── 저장 ─────────────

/* target이 root이거나 그 아래인지(글로 된 경로) */
function inside(root, target) {
  const rel = path.relative(root, target);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
}
const lstatBig = at => fs.lstatSync(at, {bigint: true});
/* userData부터(userData 자체도) 파일까지의 길에 링크 · 정션 · 하드 링크가 있으면 막는다. 아직 없는 자리는 괜찮다(이름 바꾸기 바로 앞에 보려고 동기다) */
function assertInside(dir, ...rest) {
  // 무엇보다 먼저 글로 된 경로가 부서 폴더 안인지 본다. 「..」로 벗어나면 그 자리에 파일이 있어도 막는다
  if (rest.some(x => typeof x !== 'string' || !x)) throw fail('STORAGE');
  const own = path.resolve(dir), target = path.resolve(own, ...rest);
  if (!inside(own, target) || (rest.length > 0 && target === own)) throw fail('STORAGE');
  const base = path.resolve(dir, '../../../../..'); // userData/Office/<회원>/features/<기능>/<부서>
  const parts = path.relative(base, target).split(path.sep);
  let at = base, baseReal;
  try {
    const st = fs.lstatSync(base);
    if (st.isSymbolicLink() || !st.isDirectory()) throw fail('STORAGE');
    baseReal = fs.realpathSync.native(base);
    if (!sameKey(baseReal, path.join(fs.realpathSync.native(path.dirname(base)), path.basename(base)))) throw fail('STORAGE');
  } catch (e) { if (e.code === 'ENOENT') return; throw fail('STORAGE'); }
  const seen = [];
  for (const [i, part] of parts.entries()) {
    const next = path.join(at, part);
    let st;
    try { st = fs.lstatSync(next); } catch (e) { if (e.code === 'ENOENT') break; throw fail('STORAGE'); } // 아직 없으면 있는 데까지만 본다
    at = next; seen.push(part);
    const file = rest.length > 0 && i === parts.length - 1;
    if (st.isSymbolicLink() || (file ? !st.isFile() || st.nlink > 1 : !st.isDirectory())) throw fail('STORAGE');
  }
  let real, want;
  try { real = fs.realpathSync.native(at); want = path.join(baseReal, ...seen); } catch { throw fail('STORAGE'); }
  if (!sameKey(real, want)) throw fail('STORAGE');
}
/* 기록 파일 하나를 지운다. 확인과 지우기 사이에 기다림이 없고, 파일을 연 채로 자리를 다시 확인한다.
   Windows는 속의 파일이 열린 폴더의 이름을 바꾸지 못하므로, 연 뒤에는 폴더를 정션으로 바꿔치기할 수 없다 */
function removeRecord(dir, folder, name) {
  const file = path.join(dir, folder, name);
  assertInside(dir, folder, name);
  let seen;
  try { seen = lstatBig(file); } catch (e) { if (e.code === 'ENOENT') return; throw fail('STORAGE'); }
  const at = path.join(fs.realpathSync.native(dir), folder, name);
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const opened = fs.fstatSync(fd, {bigint: true});
    assertInside(dir, folder, name);
    const named = lstatBig(file);
    if (!opened.isFile() || opened.nlink > 1n || !named.isFile() || !sameFile(seen, opened) || !sameFile(named, opened) || !sameKey(fs.realpathSync.native(file), at)) throw fail('STORAGE');
    fs.unlinkSync(file);
  } finally { fs.closeSync(fd); }
}
function repository({store, member, deptId, feature, current = () => true}) {
  const dir = store.dir(member, feature, deptId);
  const check = () => { if (!current()) throw fail('AUTH_CHANGED'); };
  async function read(rest, {missing = null, valid}) {
    check(); assertInside(dir, ...rest);
    const v = await store.readJson(path.join(dir, ...rest), {missing});
    check();
    if (v !== missing && !valid(v)) throw fail('BROKEN');
    return v;
  }
  async function write(rest, value) {
    check(); assertInside(dir, ...rest);
    if (hasSecret(JSON.stringify(value))) throw fail('SECRET_DETECTED');
    await store.writeJson(path.join(dir, ...rest.slice(0, -1)), rest.at(-1), value, () => { if (!current()) return false; assertInside(dir, ...rest); return true; });
  }
  /* 기록 폴더의 번호들. 최신이 앞이다 */
  async function names(folder) {
    check(); assertInside(dir, folder, '.none');
    const at = path.join(dir, folder);
    let all, before;
    try { before = lstatBig(at); all = await fsp.readdir(at); } catch (e) { if (e.code === 'ENOENT') return []; throw fail('STORAGE'); }
    check();
    // 읽는 동안 폴더가 다른 것으로 바뀌었으면 그 목록을 쓰지 않는다
    assertInside(dir, folder, '.none');
    let after;
    try { after = lstatBig(at); } catch { throw fail('STORAGE'); }
    if (!before.isDirectory() || !after.isDirectory() || !sameFile(before, after)) throw fail('STORAGE');
    return all.filter(n => n.endsWith('.json') && RECORD_ID.test(n.slice(0, -5))).map(n => n.slice(0, -5)).sort().reverse();
  }
  async function remove(folder, id) {
    check();
    // 안전하게 지울 수 없으면 두고, 다음 저장이 다시 정리한다
    try { if (RECORD_ID.test(id)) removeRecord(dir, folder, id + '.json'); } catch {}
  }
  /* 로그인이 바뀐 뒤 자기가 남긴 표시만 되돌릴 때 쓴다. 자리는 같은 회원의 폴더 그대로다 */
  const rollback = () => repository({store, member, deptId, feature});
  return {dir, check, read, write, names, remove, rollback, line: work => store.line(member, async () => { check(); return work(); })};
}
/* 기록 번호. 같은 초에 두 번 만들거나 시계가 뒤로 가도 나중 것이 뒤에 온다 */
function nextId(at, names) {
  const m = names.length ? /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/.exec(names[0]) : null;
  const last = m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : -Infinity;
  return new Date(Math.max(at, last + 1000)).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z') + '-' + randomUUID();
}

// ───────────── 업무 ─────────────

const providerOf = dept => (dept?.tool === 'codex' ? 'codex' : 'claude');
const newJob = (kind, at, extra = {}) => ({taskId: randomUUID(), kind, at, ...extra});
const validJob = (j, kinds) => j === null || (plainObject(j) && typeof j.taskId === 'string' && kinds.includes(j.kind) && Number.isSafeInteger(j.at));
/* 맡긴 업무가 아직 살아 있는지. 업무 줄을 볼 수 있으면 그 줄로, 볼 수 없으면 시간으로 본다 */
async function jobActive(ctx, job) {
  if (!job) return false;
  if (typeof ctx.taskRows === 'function') {
    try { return (await ctx.taskRows()).some(r => r?.id === job.taskId && ACTIVE.includes(r.status)); } catch { /* 시간으로 본다 */ }
  }
  return (ctx.now || Date.now)() - job.at < JOB_MS;
}
/* list.json에 맡긴 업무를 적고 업무 줄에 세운다. 서지 못하면 앞의 상태로 되돌린다 */
async function enqueue(ctx, repo, readList, provider, job) {
  let before = null;
  await repo.line(async () => { const list = await readList(repo); before = list.pending; list.pending = job; await repo.write(['list.json'], list); });
  const current = ctx.current || (() => true);
  // 되돌리는 사이에 로그인이 바뀌어도 표시가 남지 않게, 남긴 회원의 자리에서 이 업무의 표시만 지운다
  const undo = () => { const into = repo.rollback(); return into.line(async () => { const list = await readList(into); if (list.pending?.taskId === job.taskId) { list.pending = before; await into.write(['list.json'], list); } }).catch(() => {}); };
  // 로그인이 바뀌면 맡기지 않는다
  const changed = async () => { await undo(); return {ok: false, code: 'AUTH_CHANGED'}; };
  if (!current()) return changed();
  let r;
  try { r = await ctx.submitFeature(provider, {kind: job.kind, id: job.taskId}); } catch (e) { await undo(); if (!current()) return {ok: false, code: 'AUTH_CHANGED'}; throw e; }
  if (!current()) return changed();
  if (!r?.ok) { await undo(); return {ok: false, code: current() ? r?.code || 'NOT_AVAILABLE' : 'AUTH_CHANGED'}; }
  return {ok: true, queued: true, id: job.taskId};
}
/* 업무 줄의 실패를 화면이 볼 수 있게 남긴다. 저장할 수 없으면 조용히 넘어간다(업무 줄의 실패는 그대로 올라간다) */
const recordFailure = (repo, readList, taskId, code, at) => repo.line(async () => {
  const list = await readList(repo);
  if (list.pending?.taskId !== taskId) return;
  Object.assign(list, {lastError: {code, kind: list.pending.kind, at}, pending: null});
  await repo.write(['list.json'], list);
}).catch(() => {});
/* 멈춘 업무의 표시를 바로 지운다. 업무의 신호는 이미 끊겼으므로 로그인만 보는 repo를 받는다 */
const recordStopped = (repo, readList, taskId, at) => recordFailure(repo, readList, taskId, 'STOPPED', at);
/* AI 차례 하나. 멈춰야 하는 까닭(한도 · 로그인 · 취소)은 그대로 올리고 나머지는 AI 실패다 */
async function ask(turn, prompt, schema, {provider, model, effort, timeoutMs, signal, current}) {
  // 파일에서 읽은 값까지 합친 마지막 글에 비밀값 꼴이 있으면 AI에 보내지 않는다
  if (hasSecret(prompt)) throw fail('SECRET_DETECTED');
  if (signal?.aborted) throw fail('CANCELLED');
  if (current && !current()) throw fail('AUTH_CHANGED');
  // 워크플로우 지도에서 고른 모델(model · effort)이 있으면 그것을 싣는다. 없으면 공급자 기본값이다
  const chosen = {...(typeof model === 'string' && model ? {model} : {}), ...(typeof effort === 'string' && effort ? {effort} : {})};
  try { return await turn(prompt, schema, {...(provider === 'codex' ? {effort: 'medium'} : {}), ...chosen, timeoutMs, ...(signal ? {signal} : {})}); }
  catch (e) { if (signal?.aborted) throw fail('CANCELLED'); throw STOP.has(e?.code) ? e : fail('AI'); }
}

// ───────────── 사업계획서 ─────────────

/* 최신 사업계획서의 확인된 값만. 비밀값 꼴이 든 값은 AI에 보내지 않는다.
   latestPlanSnapshot이 정본 → 원클릭 심사본 → 부서 계획서를 칸 단위로 보충한 프로필을 주므로 여섯 키 평면 꼴(validPlan)은 그대로다 */
async function planBrief(ctx) {
  const {latestPlanSnapshot} = require('./office-feature-market-demand-host.cjs');
  let best = null;
  try { best = await latestPlanSnapshot(ctx); } catch { best = null; }
  // GA7: 정본 병합 오류(canonError)가 있으면 부서 과거 프로필을 정상 정본처럼 돌려주지 않는다
  if (best?.canonError) {
    return {ready: false, canonError: true, title: [], industry: [], targetCustomers: [], differentiators: [], products: []};
  }
  const known = field => [...new Set((best?.profile?.fields?.[field] || []).filter(f => f?.status === 'known').map(f => clean(f.value, 200)).filter(v => v && !hasSecret(v)))].slice(0, 6);
  return {ready: !!best?.profile, title: known('title'), industry: known('industry'), targetCustomers: known('targetCustomers'), differentiators: known('differentiators'), products: known('products')};
}

const validPlan = p => plainObject(p) && typeof p.ready === 'boolean' && ['title', 'industry', 'targetCustomers', 'differentiators', 'products'].every(k => Array.isArray(p[k]) && p[k].length <= 6 && p[k].every(x => lineOK(x, 200)));

// ───────────── 내보내기 ─────────────

/* 저장 창이 준 자리에 글 하나를 쓴다. 돌려주는 것은 파일 이름뿐이다 */
/* 저장 창이 준 자리를 본다. 드라이브 뿌리부터 부모 폴더까지 링크나 정션이 없어야 하고, 대상은 없거나 보통 파일이어야 한다 */
function lookAt(target) {
  const parent = path.dirname(target), root = path.parse(target).root;
  let at = root, st;
  for (const part of ['', ...path.relative(root, parent).split(path.sep).filter(Boolean)]) {
    at = path.join(at, part);
    try { st = lstatBig(at); } catch { throw fail('STORAGE'); }
    if (st.isSymbolicLink() || !st.isDirectory()) throw fail('UNSAFE_PATH');
  }
  let real, file = null;
  try { real = fs.realpathSync.native(parent); } catch { throw fail('STORAGE'); }
  try { file = lstatBig(target); } catch (e) { if (e.code !== 'ENOENT') throw fail('UNSAFE_PATH'); }
  if (file && (file.isSymbolicLink() || !file.isFile())) throw fail('UNSAFE_PATH');
  return {parent: st, real, file};
}
const sameTarget = (a, b) => (!a.file && !b.file) || (!!a.file && !!b.file && sameFile(a.file, b.file) && a.file.size === b.file.size && a.file.mtimeNs === b.file.mtimeNs);
const samePlace = (a, b) => sameFile(a.parent, b.parent) && sameKey(a.real, b.real);
async function saveText(ctx, {defaultName, name, extensions, text}) {
  if (typeof ctx.saveFile !== 'function') return {ok: false, code: 'NOT_AVAILABLE'};
  const current = ctx.current || (() => true);
  const picked = await ctx.saveFile({defaultName, filters: [{name, extensions}]});
  if (!current()) throw fail('AUTH_CHANGED');
  if (!picked) return {ok: false, code: 'CANCELLED'};
  if (typeof picked !== 'string' || !path.isAbsolute(picked) || !extensions.includes(path.extname(picked).slice(1).toLowerCase())) return BAD;
  const target = path.resolve(picked), first = lookAt(target);
  const temp = path.join(path.dirname(target), `.solio-export-${randomUUID().slice(0, 12)}.tmp`); // 긴 파일 이름에서도 이름 한도를 넘지 않는다
  let made = null;
  try {
    const handle = await fsp.open(temp, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW || 0), 0o600);
    try {
      const opened = made = await handle.stat({bigint: true}), named = lstatBig(temp);
      if (!named.isFile() || named.nlink > 1n || !sameFile(opened, named) || !samePlace(first, lookAt(target))) throw fail('UNSAFE_PATH');
      await handle.writeFile(text, 'utf8'); await handle.sync();
    } finally { await handle.close(); }
    // 이름을 바꾸기 바로 앞에 폴더 · 대상 · 임시 파일이 처음 본 그대로인지 다시 본다(이 뒤로는 기다림이 없다)
    const last = lookAt(target), ours = lstatBig(temp);
    if (!samePlace(first, last) || !sameTarget(first, last) || !ours.isFile() || !sameFile(made, ours)) throw fail('UNSAFE_PATH');
    if (!current()) throw fail('AUTH_CHANGED');
    fs.renameSync(temp, target);
  } catch (e) { throw ['AUTH_CHANGED', 'UNSAFE_PATH'].includes(e.code) ? e : fail('STORAGE'); } // 오류 글에 든 경로가 밖으로 나가지 않게 한다
  finally { try { const st = lstatBig(temp); if (st.isFile() && made && sameFile(st, made)) fs.unlinkSync(temp); } catch {} }
  return {ok: true, fileName: path.basename(target)};
}

module.exports = {fail, STOP, RECORD_ID, SECRET, BAD, BUSY, plainObject, only, lineOK, bodyOK, clean, tidy, tidyList, capText, assertInside, repository, nextId,
  inside, providerOf, newJob, validJob, jobActive, enqueue, recordFailure, recordStopped, ask, planBrief, validPlan, saveText, hasSecret};
