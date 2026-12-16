'use strict';
/*
 * 기획부의 「시장 수요 조사관」을 사무실 기능 틀(office-features.cjs features())에 잇는다(기능줄_시장수요_설계.md).
 * - 조사 범위는 같은 회원의 최신 사업계획서 읽기에서 bizplan-profile-extractor로 뽑은 업종 · 대상 고객뿐이다.
 * - 고른 나라(0~5개, 조사할 때는 1개 이상)는 기능 폴더의 list.json에 둔다. 한 번 고르면 부서 이름을 바꿔도 줄이 남는다(usedFeatures).
 * - 나라별 조사 어댑터(readCountry)는 본체가 기능 틀에 주입한다. 없으면 NOT_CONFIGURED로 답한다.
 * - 손상 복구는 손님이 고를 때만 한다(recover 또는 run의 recoverCorrupt:true). 계정 확인은 ctx.current()다.
 */
const path = require('node:path');
const {createHash} = require('node:crypto');
const {extractProfile} = require('./bizplan-profile-extractor.cjs');
const {createMarketDemand, sourceForGap} = require('./office-feature-market-demand.cjs');
const {PAGE_ORIGIN} = require('./office-market-demand-reader.cjs');

const id = 'market-demand';
const fail = code => Object.assign(new Error(code), {code});
const running = new Set();
const COUNTRY_TEXT = /^[\p{L}\p{N} .'-]{2,64}$/u;
const SLOT_KEYS = ['placeholder', 'field', 'n', 'country', 'seriesId', 'kind', 'year', 'value', 'unit', 'label', 'startYear', 'displayDecimals'];
/* 원문 열기(12-16)가 열어도 되는 곳: 조사 어댑터(office-market-demand-reader.cjs)가 출처로 적는 세계은행 지표 페이지의 사이트뿐이다 */
const OPEN_SOURCES = Object.freeze([PAGE_ORIGIN + '/']);

/* 같은 회원의 사업계획서 읽기 가운데 가장 최근 것을 프로필로 바꾼다(P1-4).
   첫 부서에서 멈추지 않고 모든 부서의 사업계획서 판을 읽어, 분석 시각(read.analyzedAt · read.updatedAt · read.at)이 가장 늦은 유효한 읽기를 고른다.
   시각이 같으면 이 부서, 그다음 사업계획서가 붙는 부서를 먼저 친다 */
const readTime = read => [read?.analyzedAt, read?.updatedAt, read?.at].map(Number).find(v => Number.isFinite(v) && v > 0) ?? 0;
async function latestPlanSnapshot(ctx) {
  const bizplan = require('./office-feature-bizplan.cjs');
  let departments = [];
  try { departments = await ctx.departments?.() || []; } catch { departments = []; }
  const order = [ctx.dept, ...departments.filter(d => d?.id !== ctx.dept?.id && bizplan.attach(d)), ...departments.filter(d => d?.id !== ctx.dept?.id && !bizplan.attach(d))];
  let best = null;
  const seen = new Set();
  for (const dept of order) {
    if (!dept?.id || seen.has(dept.id)) continue;
    seen.add(dept.id);
    let snap;
    try { snap = await bizplan.snapshot({store: ctx.store, member: ctx.member, dept, io: ctx.io}); } catch { continue; }
    if (!snap?.read || snap.read.status === 'failed' || !Array.isArray(snap.read.paragraphs) || !snap.read.paragraphs.length) continue;
    let profile;
    try { profile = extractProfile(snap); } catch { continue; }
    if (profile?.version !== 1) continue;
    const at = readTime(snap.read);
    if (!best || at > best.at) best = {at, profile, snap, departmentId: dept.id};
  }
  // 사업계획서 정본(2026-12-08 설계 2.1): 정본 → 원클릭 심사본 → 부서 계획서 순으로 칸 단위 보충. 반환 꼴 {at, profile, snap, departmentId}는 그대로다.
  // 정본과 원클릭 심사본이 모두 없으면 부서 결과를 그대로 돌려준다(파일이 없는 것은 resolveMergedPlan 안에서 정상 보충한다).
  // GA14: 병합 중 실제 예외(읽기 · 파싱 오류 등)는 조용히 부서 판으로 덮지 않는다. canonError로 드러내 부른 쪽이 구분하게 한다
  let merged = null;
  try { merged = await require('./solio-canon.cjs').resolveMergedPlan({userData: ctx.userData, member: ctx.member, store: ctx.store, io: ctx.io, current: ctx.current, departmentBest: best}); }
  catch { return {...(best || {at: 0, profile: null, snap: null, departmentId: null}), canonError: true}; }
  if (!merged || (!merged.sources?.canon && !merged.sources?.oneclick)) return best;
  return {at: merged.at, profile: merged.profile, snap: merged.snap, departmentId: merged.departmentId};
}
async function latestPlanProfile(ctx) { return (await latestPlanSnapshot(ctx))?.profile ?? null; }
/* 조사(run)용: 정본 병합이 실패했으면 반쪽 계획서로 조사하지 않고 CANON_ERROR로 알린다 */
async function planProfileForRun(ctx) {
  const best = await latestPlanSnapshot(ctx);
  if (best?.canonError) throw fail('CANON_ERROR');
  return best?.profile ?? null;
}

const files = ctx => ctx.store.dir(ctx.member, id, ctx.dept.id);
const engineOf = ctx => createMarketDemand({root: path.join(files(ctx), 'surveys'), now: ctx.now || Date.now,
  readCountry: typeof ctx.readCountry === 'function' ? ctx.readCountry : async () => { throw fail('NOT_CONFIGURED'); }});
const known = (profile, field) => [...new Set((profile?.fields?.[field] || []).filter(f => f?.status === 'known').map(f => f.value))].slice(0, 6);

async function settings(ctx) {
  const saved = await ctx.store.readJson(path.join(files(ctx), 'list.json'), {missing: null});
  return Array.isArray(saved?.countries) ? {countries: saved.countries.filter(c => typeof c === 'string').slice(0, 5)} : {countries: []};
}

/* 계획서의 빈 [출처] 칸(B2-P1-7). 최신 사업계획서의 지은 판(compose.pages)에서 '[출처]'가 남은 칸을 {field, n}으로 모은다.
   n은 이미 매긴 출처 번호 다음부터 칸마다 하나씩이다. 지은 판이 없거나 칸 꼴을 읽지 못하면 빈 배열이다(지어내지 않는다) */
const GAP_FIELD = /^(?:title|head|lead|end|body\.[0-3]|nums\.[01])$/;
function planGaps(snap) {
  const pages = Array.isArray(snap?.compose?.pages) ? snap.compose.pages : [];
  const used = Array.isArray(snap?.compose?.refs) ? snap.compose.refs.length : 0;
  const textOf = v => typeof v === 'string' ? v : v && typeof v === 'object' && typeof v.text === 'string' ? v.text : '';
  const out = [];
  for (const page of pages) {
    if (!page || typeof page !== 'object') continue;
    const fields = [...['title', 'head', 'lead', 'end'].map(f => [f, page[f]]),
      ...(Array.isArray(page.body) ? page.body.slice(0, 4).map((v, i) => ['body.' + i, v]) : []),
      ...(Array.isArray(page.nums) ? page.nums.slice(0, 2).map((v, i) => ['nums.' + i, v]) : [])];
    for (const [field, value] of fields) {
      if (!GAP_FIELD.test(field) || !textOf(value).includes('[출처]')) continue;
      out.push({field, n: used + out.length + 1, text: textOf(value).replace(/\s+/g, ' ').trim().slice(0, 120)});
      if (out.length >= 20) return out;
    }
  }
  return out;
}

/* 지금 사업계획서 빈 칸들의 지문(3차 P1-7): 칸마다 필드 · 번호 · 문장을 묶어 해시한다. 계획서가 바뀌면 화면이 대조 결과를 비운다 */
const planFingerprint = gaps => createHash('sha256').update(JSON.stringify((gaps || []).map(g => [g.field, g.n, g.text]))).digest('hex').slice(0, 16);

async function snapshot(ctx) {
  const {countries} = await settings(ctx);
  const best = await latestPlanSnapshot(ctx);
  const profile = best?.profile ?? null;
  let latest = null, broken = false;
  try { latest = await engineOf(ctx).latestWithDiff({member: ctx.member, current: ctx.current}); }
  catch (e) { if (e.code === 'SNAPSHOT_CORRUPT') broken = true; else throw e; }
  let gaps = [];
  try { gaps = planGaps(best?.snap); } catch { gaps = []; }
  return {countries, plan: {ready: !!profile && known(profile, 'industry').length > 0 && known(profile, 'targetCustomers').length > 0,
    industries: known(profile, 'industry'), targets: known(profile, 'targetCustomers'), gaps, planFingerprint: planFingerprint(gaps), ...(best?.canonError ? {canonError: true} : {})},
    latest, broken, readerReady: typeof ctx.readCountry === 'function', running: running.has(ctx.member + '/' + ctx.dept.id)};
}

function only(args, keys) { if (Object.keys(args).some(k => !keys.includes(k))) throw fail('VALUE'); }

async function act(ctx) {
  const {action, args: a = {}} = ctx;
  if (action === 'set-countries') {
    only(a, ['countries']);
    const list = a.countries;
    // 0개(마지막 나라를 해제한 상태)도 저장한다. 조사(run)할 때만 1~5개가 있어야 한다(3차 P1-8)
    if (!Array.isArray(list) || list.length > 5 || !list.every(c => typeof c === 'string' && COUNTRY_TEXT.test(c.trim()))) throw fail('VALUE');
    const countries = [...new Set(list.map(c => c.trim()))];
    await ctx.store.line(ctx.member, () => ctx.store.writeJson(files(ctx), 'list.json', {countries, at: (ctx.now || Date.now)()}, ctx.current));
    return {ok: true, countries};
  }
  if (action === 'run') {
    only(a, ['recoverCorrupt']);
    if (a.recoverCorrupt !== undefined && typeof a.recoverCorrupt !== 'boolean') throw fail('VALUE');
    if (typeof ctx.readCountry !== 'function') throw fail('NOT_CONFIGURED');
    const {countries} = await settings(ctx);
    if (!countries.length) throw fail('COUNTRIES_REQUIRED');
    const profile = await planProfileForRun(ctx);
    if (!profile) throw fail('NO_PLAN');
    const key = ctx.member + '/' + ctx.dept.id;
    if (running.has(key)) throw fail('BUSY');
    running.add(key);
    try {
      const {snapshot: snap, diff} = await engineOf(ctx).run({member: ctx.member, current: ctx.current, profile,
        selectedCountries: countries, recoverCorrupt: a.recoverCorrupt === true});
      return {ok: true, revision: snap.revision, researchedAt: snap.researchedAt, rows: snap.rows.length, status: diff.status, changes: diff.changes.length};
    } finally { running.delete(key); }
  }
  if (action === 'recover') {
    only(a, []);
    const result = await engineOf(ctx).recoverCorrupt({member: ctx.member, current: ctx.current});
    // 격리 폴더의 경로는 본체에만 둔다
    return {ok: true, recovered: result.recovered === true};
  }
  if (action === 'gap-check') {
    only(a, ['slot', 'planFingerprint']);
    const slot = a.slot;
    if (!slot || typeof slot !== 'object' || Array.isArray(slot) || Object.keys(slot).some(k => !SLOT_KEYS.includes(k))) throw fail('VALUE');
    if (a.planFingerprint !== undefined && (typeof a.planFingerprint !== 'string' || !/^[a-f0-9]{16}$/.test(a.planFingerprint))) throw fail('VALUE');
    // 요청한 칸(필드 · 번호 · 자리표)이 지금 최신 사업계획서의 실제 빈 칸으로 아직 있어야 한다. 화면이 본 계획서 지문이 다르면 거절한다(3차 P1-7)
    let gaps = [];
    try { gaps = planGaps((await latestPlanSnapshot(ctx))?.snap); } catch { gaps = []; }
    if (slot.placeholder !== '[출처]' || !gaps.some(g => g.field === slot.field && g.n === slot.n) ||
        (a.planFingerprint !== undefined && a.planFingerprint !== planFingerprint(gaps))) return {ok: false, code: 'PLAN_CHANGED'};
    const snap = await engineOf(ctx).latest({member: ctx.member, current: ctx.current});
    if (!snap) throw fail('NOT_FOUND');
    let attachment = null;
    try { attachment = sourceForGap(snap, {...slot, member: ctx.member, revision: snap.revision}); }
    catch (e) { if (e.code !== 'SNAPSHOT_INVALID') throw e; }
    return {ok: true, revision: snap.revision, attachment};
  }
  /* 원문 열기(12-16): 화면은 조사 회차 · 나라 · 지표 번호와 산식의 몇째 원문인지(operand)만 보낸다.
     주소는 본체가 저장된 최신 조사에서 그 줄의 출처를 다시 꺼내고, 세계은행 지표 페이지일 때만 기본 브라우저로 넘긴다.
     그사이 다시 조사해 회차가 바뀌었으면 열지 않는다 */
  if (action === 'open') {
    only(a, ['revision', 'country', 'seriesId', 'operand']);
    if (!Number.isSafeInteger(a.revision) || a.revision < 1 || typeof a.country !== 'string' || !/^[A-Z]{2}$/.test(a.country) ||
        typeof a.seriesId !== 'string' || !/^[a-z0-9_-]{1,48}$/.test(a.seriesId) ||
        (a.operand !== undefined && (!Number.isSafeInteger(a.operand) || a.operand < 0 || a.operand > 99))) throw fail('VALUE');
    if (typeof ctx.openNotice !== 'function') return {ok: false, code: 'NOT_AVAILABLE'};
    const snap = await engineOf(ctx).latest({member: ctx.member, current: ctx.current});
    const row = snap?.revision === a.revision ? snap.rows.find(r => r.country === a.country && r.seriesId === a.seriesId) : null;
    const url = a.operand === undefined ? row?.evidence?.sourceUrl : row?.evidence?.calculation?.operands?.[a.operand]?.sourceUrl;
    if (typeof url !== 'string' || !url) return {ok: false, code: 'NOT_FOUND'};
    try { await ctx.openNotice(url, OPEN_SOURCES); }
    catch (e) { return {ok: false, code: e?.code === 'BLOCKED' ? 'OFF_SOURCE' : 'OPEN_FAILED'}; }
    return {ok: true};
  }
  throw fail('VALUE');
}

async function run() { throw fail('PROVIDER'); }

module.exports = {id, name: '시장 수요 조사관', tier: 'free', attach: dept => dept?.name === '기획부', snapshot, act, run, latestPlanProfile, latestPlanSnapshot, readTime, planGaps, planFingerprint};
