'use strict';
/*
 * 솔리오 「사람 멘토 피드백」 1단계 본체(정본 설계 docs/디자인/솔리오_추가기능_20261130/커뮤니티_사람멘토_설계.md 2절).
 * - 「사람 멘토에게 받기」를 누른 그 순간에만 돈다. 켜 두는 설정이 없다.
 * - 사전 점검은 이 PC에 저장된 사업계획서 AI 심사 결과(bizplanSnapshot)를 외부 전송 없이 다시 읽는다. 새 AI 심사는 여기서 부르지 않는다.
 * - 보내기 전에 화면이 보인 동의 해시와 본체가 다시 계산한 해시가 같아야 한다(solio-mentor-anonymizer.cjs, 화면과 같은 모델).
 * - reserve → upload → confirm 세 걸음을 손님 앱이 만든 멱등 requestId(UUIDv4)로 묶는다. 걸음마다 requestId와 진행 상태를 먼저 이 PC에 적고 부른다.
 *   앱이 꺼져도 다시 켤 때 mentor-status의 서버 답으로만 상태를 정하고(짐작하지 않는다), 종료 상태를 이 PC에 저장한 뒤에만 ack를 보낸다.
 * - 저장: userData/Solio/Mentor/<회원 번호 SHA-256>/state.json. 링크 · 정션 · 하드 링크를 따르지 않고, 같은 폴더의 임시 파일에 쓴 뒤 바꿔 넣는다.
 * - 받은 피드백은 이 PC에 영구 사본으로 둔다. 서버가 30일 뒤 파기해도 손님 사본은 손님 것이다.
 */
const fs = require('./write-guard.cjs').fsp;
const path = require('node:path');
const crypto = require('node:crypto');
const A = require('./solio-mentor-anonymizer.cjs');
const {readRegular, checkRegular, sameFile, sameKey, syncOf, CREATE_FLAGS, createLine} = require('./solio-member-file.cjs');

const FILE = 'state.json', MAX_STATE = 16 * 1024 * 1024, SOFT_STATE = 12 * 1024 * 1024, MAX_RESPONSE = 512 * 1024, MAX_TOKEN = 16384, MAX_REQUESTS = 50;
/* r4 GA26 · 5차 GA23: 새 예약은 MAX_STATE에서 끝나지 않은 의뢰(이번 신규 포함)마다 128 KiB, 최소 256 KiB 여유를 남겨야 받는다.
   5차 GA5: 새 의뢰를 만들지 않는 쓰기(피드백 저장과 그 뒤 판단 · 보완 반영 · 별점 · 이의 · 지우기 · 대조)는 MAX_STATE + 512 KiB까지 쓴다(읽기 한도도 같다) */
const RESERVE_HEADROOM = 256 * 1024, RESERVE_PER_REQUEST = 128 * 1024, HARD_STATE = MAX_STATE + 512 * 1024;
/* 6차 GA4 · GA12 · GA17: 피드백을 받은 건의 보완문 적용 · 지우기 기록은 끝 무렵에 막히지 않게 HARD_STATE 위 64 KiB를 더 쓴다. 읽기 한도도 같다 */
const NOTE_SLACK = 64 * 1024, READ_STATE = HARD_STATE + NOTE_SLACK;
/* r4 GA21: 지우기 결과를 모르는 표식(deleteRequestedAt)은 서버가 파기 · 종료를 답할 때까지, 길어도 24시간 따라간다. r4 GA23: 예약 · 이어 올리기를 시도한 뒤 1분은 NOT_OWNER로 닫지 않는다 */
const DELETE_TRACK_MS = 24 * 60 * 60 * 1000, RESERVE_GRACE_MS = 60_000;
const fail = (code, extra = {}) => Object.assign(new Error(code), {code, ...extra});
const sha256 = v => crypto.createHash('sha256').update(String(v)).digest('hex');
const FUNCTIONS = Object.freeze(['mentor-reserve', 'mentor-upload', 'mentor-confirm', 'mentor-status', 'mentor-cancel', 'delete-mentor-data', 'get-mentor-feedback', 'mentor-dispute', 'mentor-rate']);
/* 서버의 정해진 거절 → 앱 code. 표에 없는 것은 NETWORK(잠시 쓸 수 없음)다 */
const SERVER_CODES = new Set(['SIGN_IN_REQUIRED', 'NOT_OWNER', 'PAYMENT_FAILED', 'NO_TICKET', 'HASH_MISMATCH', 'IN_PROGRESS', 'UPLOAD_IN_PROGRESS', 'CANCELLED', 'EXPIRED',
  'ALREADY_SUBMITTED', 'NOT_ELIGIBLE', 'PURGED', 'NOT_ASSIGNED', 'VALUE']);
/* 종료 상태(불가역): 늦게 온 open · assigned 같은 답이 이 상태를 되돌리지 못한다 */
const TERMINAL = new Set(['cancelled', 'refunded', 'expired', 'access_revoked']);
/* 잠시 뒤 다시 하면 되는 실패(서버의 정해진 거절이 아닌 것) */
const TRANSIENT = new Set(['NETWORK', 'FORBIDDEN', 'IN_PROGRESS', 'NOT_CONFIGURED', 'SIGN_IN_REQUIRED']);
/* 결제 상태의 단조 순위(GC6): 늦게 온 낮은 순위의 결제 상태(이미 refunded인데 refund_pending)가 앞선 상태를 덮지 못한다. 표에 없는 값은 견주지 않는다 */
const PAYMENT_RANK = Object.freeze({none: 0, pending: 1, ticket_held: 1, authorized: 2, capturing: 3, captured: 4, ticket_used: 4, refund_pending: 5, refunded: 6, voided: 6, failed: 6});
/* mentor-status가 돌려줄 수 있는 의뢰 상태(CC5). 이 밖의 값 · 빠진 값은 저장된 상태를 덮지 않는다 */
const KNOWN_STATES = new Set(['reserved', 'authorizing', 'open', 'assigned', 'submitted', 'cancelled', 'refunded', 'expired', 'access_revoked', 'deleting']);
/* 지우기 호출에 대한 서버의 정해진 거절(CC2): 지우지 않았다고 분명히 답한 것이다 */
const DELETE_REFUSED = new Set(['NOT_ELIGIBLE', 'NOT_OWNER', 'VALUE']);
const STEP = Object.freeze({RESERVING: 'reserving', RESERVED: 'reserved', UPLOADING: 'uploading', UPLOADED: 'uploaded', CONFIRMING: 'confirming', DONE: 'done', FAILED: 'failed'});

// ───────────── 회원 폴더 저장 ─────────────
function createMentorStore(userData, io = fs) {
  const rel = ['Solio', 'Mentor'];
  const folderOf = member => path.join(userData, ...rel, sha256(member));
  /* 회원 폴더의 실제 자리. userData의 실제 자리 바로 아래 Solio/Mentor/<해시>여야 하고, 그 길의 어느 폴더도 링크면 안 된다. 없으면 null */
  async function realFolder(member, {create = false} = {}) {
    const dir = folderOf(member);
    if (create) {
      // 만들기 전에 이미 있는 길(Solio, Mentor, 회원 폴더)이 링크 · 정션이 아닌지 먼저 본다. 아니면 mkdir가 저장 자리 밖에 폴더를 만든다
      let at = userData;
      for (const leaf of [...rel, sha256(member)]) {
        at = path.join(at, leaf);
        let st;
        try { st = await io.lstat(at, {bigint: true}); } catch (e) { if (e.code === 'ENOENT') break; throw fail('STORAGE'); }
        if (st.isSymbolicLink() || !st.isDirectory()) throw fail('STORAGE');
      }
      await io.mkdir(dir, {recursive: true, mode: 0o700});
    }
    let home;
    try { home = await io.realpath(userData); } catch { if (!create) return null; throw fail('STORAGE'); }
    let at = userData;
    for (const leaf of [...rel, sha256(member)]) {
      at = path.join(at, leaf);
      let st;
      try { st = await io.lstat(at, {bigint: true}); } catch (e) { if (e.code === 'ENOENT' && !create) return null; throw fail('STORAGE'); }
      if (st.isSymbolicLink() || !st.isDirectory()) throw fail('STORAGE');
    }
    let real;
    try { real = await io.realpath(dir); } catch { throw fail('STORAGE'); }
    if (!sameKey(real, path.join(home, ...rel, sha256(member)))) throw fail('STORAGE');
    return {dir, real, stat: await io.lstat(dir, {bigint: true})};
  }
  async function read(member) {
    const f = await realFolder(member);
    if (!f) return empty();
    let got;
    try { got = await readRegular(io, f.real, path.join(f.dir, FILE), READ_STATE); } catch (e) { throw fail(e.code === 'TOO_LARGE' ? 'BROKEN' : 'STORAGE'); }
    if (!got) return empty();
    let value = null;
    try { value = JSON.parse(got.bytes.toString('utf8')); } catch { value = null; }
    if (!value || typeof value !== 'object' || value.version !== 1 || !value.requests || typeof value.requests !== 'object') throw fail('BROKEN');
    return value;
  }
  /* 같은 폴더의 임시 파일에 쓰고 바꿔 넣는다. 마지막 확인(폴더 · 대상 파일 · guard)과 이름 바꾸기 사이에 기다림이 없다 */
  /* limit: 이번 쓰기에 허용할 바이트 상한. 기본은 MAX_STATE이고 READ_STATE(읽기 한도)를 넘지 못한다.
     6차 GA4: 대기 중인 유료 의뢰의 피드백 자리를 지키려고 edit이 MAX_STATE보다 낮은 상한을 줄 수 있다(올려 맞추지 않는다) */
  async function write(member, value, guard = () => true, {limit = MAX_STATE} = {}) {
    if (!guard()) throw fail('AUTH_CHANGED');
    // 읽기 한도를 넘는 장부는 다음에 읽지 못하니(BROKEN) 쓰기 전에 UTF-8 바이트 길이로 거절한다
    const text = JSON.stringify(value);
    if (Buffer.byteLength(text, 'utf8') > Math.min(READ_STATE, limit)) throw fail('STORAGE');
    const f = await realFolder(member, {create: true});
    const lstatSync = syncOf(io, 'lstatSync');
    const file = path.join(f.real, FILE), temp = path.join(f.real, '.' + FILE + '.' + crypto.randomUUID() + '.tmp');
    let renamed = false, ours;
    try {
      const handle = await io.open(temp, CREATE_FLAGS, 0o600);
      try { await handle.writeFile(text, 'utf8'); await handle.sync(); ours = await handle.stat({bigint: true}); } finally { await handle.close(); }
      // 여기부터 이름 바꾸기까지 기다림이 없다
      const now = lstatSync(f.dir, {bigint: true});
      if (now.isSymbolicLink() || !sameFile(now, f.stat) || !sameKey(syncOf(io, 'realpathSync')(f.dir), f.real)) throw fail('STORAGE');
      if (!sameFile(lstatSync(temp, {bigint: true}), ours)) throw fail('STORAGE');
      try { checkRegular(lstatSync(file, {bigint: true})); } catch (e) { if (e.code !== 'ENOENT') throw fail('STORAGE'); }
      if (!guard()) throw fail('AUTH_CHANGED');
      syncOf(io, 'renameSync')(temp, file);
      renamed = true;
    } finally {
      if (!renamed) try { syncOf(io, 'unlinkSync')(temp); } catch { /* 만들지 못한 임시 파일 */ }
    }
  }
  return {read, write, folderOf};
}
const empty = () => ({version: 1, requests: {}, order: []});

// ───────────── 서버 길(Supabase Edge Function) ─────────────
async function readLimited(response) {
  const body = response && response.body;
  if (!body) return typeof response?.text === 'function' ? String(await response.text()).slice(0, MAX_RESPONSE) : '';
  const chunks = [];
  let size = 0;
  for await (const chunk of body) { const b = Buffer.from(chunk); size += b.length; if (size > MAX_RESPONSE) throw fail('NETWORK'); chunks.push(b); }
  return Buffer.concat(chunks).toString('utf8');
}
function createMentorServer({getAccessToken, fetcher, baseUrl, apiKey = null, timeoutMs = 30000}) {
  /* guard: 부를 때의 계정이 지금도 같은지(토큰을 받아 온 뒤 fetch 바로 앞에서 다시 본다) */
  return async function call(fn, body, guard = null) {
    if (!FUNCTIONS.includes(fn)) throw fail('VALUE');
    if (typeof baseUrl !== 'string' || !/^https:\/\/[^\s/]+(?:\/[^\s]*)?$/.test(baseUrl) || typeof fetcher !== 'function' || typeof getAccessToken !== 'function') throw fail('NOT_CONFIGURED');
    let token;
    try { token = await getAccessToken(); } catch { throw fail('SIGN_IN_REQUIRED'); }
    if (typeof token !== 'string' || !token || token.length > MAX_TOKEN || /\s/.test(token)) throw fail('SIGN_IN_REQUIRED');
    // 토큰을 기다리는 사이 다른 계정으로 바뀌었으면 A의 의뢰를 B의 토큰으로 보내지 않는다. guard는 비동기여도 된다(5차 GA18: 최신 장부를 다시 읽는 확인)
    // 6차 GA5: 동기 guard는 기다리지 않고 같은 턴에서 곧바로 fetcher로 잇는다. 비동기 guard면 기다린 뒤 guard.sync(동기 계정 세대 확인)를
    // await 없이 다시 보고 같은 동기 턴에서 fetcher를 부른다(기다리는 사이 계정이 바뀌어도 보내지 않는다)
    if (typeof guard === 'function') {
      let ok = guard();
      if (ok && typeof ok.then === 'function') {
        ok = await ok;
        if (ok && typeof guard.sync === 'function') ok = guard.sync();
      }
      if (!ok) throw fail('AUTH_CHANGED');
    }
    let response, text;
    try {
      response = await fetcher(baseUrl.replace(/\/+$/, '') + '/' + fn, {method: 'POST', redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(timeoutMs),
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...(typeof apiKey === 'string' && apiKey ? {apikey: apiKey} : {})}, body: JSON.stringify(body)});
      text = await readLimited(response);
    } catch { throw fail('NETWORK'); }
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (response.ok && data && typeof data === 'object' && data.ok !== false) return data;
    const code = typeof data?.code === 'string' ? data.code : typeof data?.error?.code === 'string' ? data.error.code : '';
    // 403은 본문이 NOT_OWNER라고 분명히 말할 때만 「서버에 이 의뢰가 없다」로 본다. 그 밖의 403(게이트웨이 · 권한)은 FORBIDDEN(잠시 뒤 다시)이다
    if (response.status === 403) throw fail(data?.code === 'NOT_OWNER' ? 'NOT_OWNER' : SERVER_CODES.has(code) && code !== 'NOT_OWNER' ? code : 'FORBIDDEN', {status: 403});
    if (SERVER_CODES.has(code)) throw fail(code, {status: response.status});
    if (response.status === 401) throw fail('SIGN_IN_REQUIRED', {status: 401});
    throw fail('NETWORK', {status: response.status});
  };
}

// ───────────── 본체 ─────────────
/* current()는 지금 로그인({synk_user_id, sessionGeneration}), bizplanSnapshot(account)는 사업계획서 원클릭 판({ok, view} 또는 view) */
function createSolioMentor({userData, getAccessToken, fetcher, current = () => null, baseUrl = null, apiKey = null, bizplanSnapshot = async () => null,
  onChanged = () => {}, now = () => Date.now(), randomUUID = () => crypto.randomUUID(), io = fs, server = null, suggestRewrite = null} = {}) {
  const store = createMentorStore(userData, io);
  const rawCall = server || createMentorServer({getAccessToken, fetcher, baseUrl, apiKey});
  const line = createLine();
  const busy = new Set();
  /* 이 프로세스에서 지금 도는 지우기 · 예약(이어 올리기). 키는 `${member}\0${id}`이고 그 호출 동안만 있다(r4 GA5 · GA21 · GA23) */
  const activeDeletes = new Set(), activeReserves = new Set();
  const ping = () => { try { onChanged(); } catch { /* 화면 알림 실패는 무시 */ } };
  const memberOf = a => (a && typeof a.synk_user_id === 'string' && a.synk_user_id && a.synk_user_id.length <= 200 ? a.synk_user_id : null);
  /* 같은 회원이어도 로그아웃 뒤 다시 로그인하면 세대(sessionGeneration)가 바뀐다. gen을 주면 세대까지 같아야 한다 */
  const sameNow = (member, gen = null) => () => { const c = current(); return c?.synk_user_id === member && (gen == null || c?.sessionGeneration === gen); };
  const genOf = a => (a && a.sessionGeneration != null ? a.sessionGeneration : null);
  /* 서버 부르기는 늘 회원에 묶는다: 부르기 직전과 토큰을 받은 직후(fetch 앞)에 계정이 같은지 다시 본다 */
  /* gen: 그 동작을 시작한 로그인 세대. 같은 회원이 그사이 다시 로그인했으면(세대가 바뀜) 부르지 않는다(GC2) */
  /* 5차 GA18: beforeFetch를 주면 토큰을 받은 뒤 실제로 보내기 바로 앞에 한 번 더 부른다. false면 STALE_LOCAL로 멈추고 보내지 않는다 */
  async function call(member, fn, body, gen = null, beforeFetch = null) {
    const same = sameNow(member, gen);
    if (!same()) throw fail('AUTH_CHANGED');
    if (typeof beforeFetch !== 'function') return rawCall(fn, body, same);
    const guard = async () => {
      if (!same()) return false;
      if (!(await beforeFetch())) throw fail('STALE_LOCAL');
      return same();
    };
    // 6차 GA5: 비동기 확인이 끝난 뒤 fetch 직전에 같은 턴에서 다시 볼 동기 계정 세대 확인
    guard.sync = same;
    return rawCall(fn, body, guard);
  }
  function guardAccount(a) { const m = memberOf(a); if (!m) throw fail('SIGN_IN_REQUIRED'); if (!sameNow(m, genOf(a))()) throw fail('AUTH_CHANGED'); return m; }
  /* 회원의 장부를 읽고 고쳐 쓴다(회원마다 한 줄 차례). work(state)가 돌려준 값을 그대로 돌려준다 */
  /* feedbackSave: 이미 결제한 의뢰의 피드백을 받아 적는 쓰기(r4 GA26). HARD_STATE까지 허용한다.
     5차 GA5: 새 의뢰 줄을 만들지 않는 쓰기(피드백 뒤 판단 · 보완 반영 · 별점 · 이의 · 지우기 기록 · 대조)도 HARD_STATE까지 받는다.
     피드백 저장으로 장부가 16 MiB를 조금 넘긴 뒤에도 이 후속 쓰기가 STORAGE로 막혀 교착되지 않게 한다.
     새 의뢰 줄을 만드는 쓰기만 MAX_STATE까지이고(이미 넘은 장부면 늘리지 않는 만큼), 예약 앞 reserveRoom이 여유를 따로 본다 */
  /* 6차 GA4 · GA12 · GA17: 아직 피드백을 받지 않은 유료 · 진행 중 의뢰(pendingOf)마다 피드백 자리 128 KiB를 남긴다(reserved).
     - 일반 쓰기는 그런 의뢰가 있으면 HARD_STATE - reserved까지만(이미 그보다 큰 장부면 더 키우지 않는 만큼) 쓴다. 완료 건 보완문 적용도 여기 든다.
       지우기 기록(note: deleteRequestedAt 등 몇십 바이트)만 그 위 64 KiB를 더 받아, 끝 무렵에도 지우기가 막히지 않는다.
     - 피드백 저장(feedbackSave)은 언제나 HARD_STATE + 64 KiB(읽기 한도)까지 받는다(여러 건이 함께 결과를 받아도 STORAGE로 잃지 않는다).
     - 대기 의뢰가 없으면 이미 받은 피드백의 후속 쓰기(보완문 적용 · 판단 · 별점 · 지우기 기록)는 HARD_STATE + 64 KiB까지 받는다
       (오래된 완료 건의 큰 글은 trimForSize가 먼저 비운다).
     - 새 의뢰 줄은 지금처럼 MAX_STATE까지이고, 예약 앞 reserveRoom이 MAX_STATE - max(256 KiB, 대기 수 × 128 KiB) 여유를 따로 본다 */
  function edit(member, work, gen = null, {feedbackSave = false, note = false} = {}) {
    return line(member, async () => {
      const state = await store.read(member);
      const before = Buffer.byteLength(JSON.stringify(state), 'utf8');
      const had = new Set(Object.keys(state.requests));
      const out = await work(state);
      const grew = Object.keys(state.requests).some(id => !had.has(id));
      state.order = state.order.filter(id => state.requests[id]);
      // 50건이 넘으면 오래된 것부터 정리하되, 받은 피드백이 있거나 아직 끝나지 않았거나 확인하지 않은 건은 지우지 않는다(다 지킬 건이면 그대로 둔다)
      if (state.order.length > MAX_REQUESTS) {
        let over = state.order.length - MAX_REQUESTS;
        const drop = new Set();
        for (const id of state.order) {
          if (over <= 0) break;
          const r = state.requests[id];
          if (!r.feedback && (r.acked || r.gone)) { drop.add(id); over--; }
        }
        state.order = state.order.filter(id => !drop.has(id));
      }
      for (const id of Object.keys(state.requests)) if (!state.order.includes(id)) delete state.requests[id];
      trimForSize(state);
      await store.write(member, state, sameNow(member, gen), {limit: writeLimit(state, before, {feedbackSave, note, grew})});
      return out;
    });
  }
  const pendingOf = r => !!r && !r.feedback && !r.final && !r.gone && r.step !== STEP.FAILED;
  const pendingCount = state => state.order.filter(id => pendingOf(state.requests[id])).length;
  function writeLimit(state, before, {feedbackSave, note, grew}) {
    if (feedbackSave) return READ_STATE;
    if (grew) return Math.max(MAX_STATE, Math.min(before, HARD_STATE));
    const reserved = pendingCount(state) * RESERVE_PER_REQUEST;
    if (!reserved) return READ_STATE;
    const base = Math.max(HARD_STATE - reserved, Math.min(before, HARD_STATE));
    return note ? Math.min(READ_STATE, base + NOTE_SLACK) : base;
  }
  /* 장부가 12 MiB를 넘으면 오래된 끝난 의뢰부터 계획서 원문(planText)과 가린 packet만 비운다(최신 의뢰가 먼저 남는다).
     받은 피드백은 그대로 두고, 보완점별 원문(originals)은 비우기 전에 캐시로 남긴다. 그래도 16 MiB를 넘으면 store.write가 STORAGE로 거절한다 */
  const finished = r => r.step === STEP.FAILED || (r.step === STEP.DONE && !!(r.feedback || r.acked || r.final || r.purged || r.gone));
  function trimForSize(state) {
    let size = Buffer.byteLength(JSON.stringify(state), 'utf8');
    if (size <= SOFT_STATE) return;
    for (const id of state.order) {
      const r = state.requests[id];
      if (!r || !(r.planText || r.packet) || !finished(r)) continue;
      if (r.feedback && !r.originals) { r.originals = A.feedbackOriginals(r.feedback, r.planText || r.packet || ''); size += Buffer.byteLength(JSON.stringify(r.originals), 'utf8'); }
      for (const k of ['planText', 'packet']) if (typeof r[k] === 'string') { size -= Buffer.byteLength(JSON.stringify(r[k]), 'utf8'); delete r[k]; }
      r.textTrimmed = true;
      if (size <= SOFT_STATE) return;
    }
  }
  /* 새 예약 앞: 끝난 의뢰의 큰 글을 먼저 비우고, 그래도 MAX_STATE - 256 KiB를 넘으면 예약을 막는다(r4 GA26).
     막지 않으면 예약 · 결제가 서버에 나간 뒤 그 의뢰의 진행 · 피드백을 이 PC에 적지 못한다 */
  function reserveRoom(state) {
    trimForSize(state);
    // 5차 GA23: 끝나지 않은 의뢰(이번 신규 포함)마다 진행 · 피드백을 적을 자리를 128 KiB씩(최소 256 KiB) 남긴다
    // 6차 GA4: 세는 기준은 edit의 피드백 자리와 같은 pendingOf다(이번 신규 줄도 든다)
    const headroom = Math.max(RESERVE_HEADROOM, RESERVE_PER_REQUEST * pendingCount(state));
    if (Buffer.byteLength(JSON.stringify(state), 'utf8') > MAX_STATE - headroom) throw fail('STORAGE');
  }
  /* 고칠 때마다 그 건의 세대(rev)를 하나 올린다. 늦게 온 대조 답이 그사이 앞으로 간 상태를 되돌리지 못하게 이 값으로 가린다 */
  /* 종료 상태(cancelled 등)에 늦게 온 살아 있는 상태(open 등)는 덮어쓰지 않는다 */
  function applyFields(x, fields) {
    let f = fields;
    if (TERMINAL.has(x.serverState) && typeof f.serverState === 'string' && !TERMINAL.has(f.serverState)) { f = {...f}; delete f.serverState; delete f.notice; }
    Object.assign(x, f, {updatedAt: now(), rev: (Number.isInteger(x.rev) ? x.rev : 0) + 1});
    return x;
  }
  const patch = (member, id, fields, gen = null, opts = {}) => edit(member, s => { const x = s.requests[id]; if (!x) throw fail('NOT_FOUND'); return applyFields(x, fields); }, gen, opts);
  /* 읽은 뒤(seenRev) 다른 걸음이 이 건을 앞으로 보냈으면 늦은 답으로 고치지 않는다(null을 돌려준다) */
  const patchSeen = (member, id, seenRev, fields, gen = null) => edit(member, s => { const x = s.requests[id]; if (!x) throw fail('NOT_FOUND'); if ((x.rev || 0) > (seenRev || 0)) return null; return applyFields(x, fields); }, gen);
  const readOne = async (member, id) => { const s = await line(member, () => store.read(member)); const r = s.requests[id]; if (!r) throw fail('NOT_FOUND'); return r; };
  const okId = id => A.isUuidV4(id);

  async function viewOf(a) {
    let snap = null;
    try { snap = await bizplanSnapshot(a); } catch { snap = null; }
    return snap && typeof snap === 'object' && 'view' in snap ? snap.view : snap;
  }
  /* 화면에 줄 한 건. 업로드 토큰은 애초에 저장하지 않는다 */
  const expiresOf = r => (Number.isFinite(r.expiresAt) ? r.expiresAt : Number.isFinite(r.createdAt) ? r.createdAt + A.RESERVE_MS : null);
  /* 서버 의뢰 행이 남아 있어 이의를 낼 수 있는지(「지금 지우기」 뒤에는 서버에 의뢰가 없다) */
  const serverRowAlive = r => !r.purged && !r.deleting && r.serverState !== 'access_revoked' && !r.gone;
  function publicRequest(r) {
    const purge = A.purgeAt(r.consentedAt), exp = expiresOf(r);
    return {requestId: r.requestId, step: r.step, state: r.serverState || null, payment: r.payment || 'none', code: r.code || null, title: r.title, question: r.question,
      unmaskedFields: r.unmaskedFields, allowReassign: r.allowReassign, packet: r.packet || '', consentedAt: r.consentedAt, purgeAt: purge,
      expiresAt: exp, expired: r.serverState === 'reserved' && Number.isFinite(exp) && now() >= exp,
      feedback: r.feedback || null, submittedAt: r.submittedAt || null, decisions: r.decisions || {}, stars: r.stars || null, disputedAt: r.disputedAt || null,
      // 보완점별 원문은 피드백을 받을 때 그 의뢰의 계획서에서 고정한 발췌(originals)다. 발췌가 없는 옛 장부만 남은 원문(planText, 없으면 가린 packet)에서 찾는다
      originals: r.originals && typeof r.originals === 'object' ? r.originals : r.planText || r.packet ? A.feedbackOriginals(r.feedback, r.planText || r.packet) : {}, applied: r.applied || {},
      deleting: !!r.deleting, purged: !!r.purged, acked: !!r.acked, gone: !!r.gone, notice: r.notice || '',
      disputePending: !!r.disputePending,
      disputeOpen: !!r.feedback && !r.disputedAt && serverRowAlive(r) && A.disputeOpen(r.submittedAt, now())};
  }

  async function snapshot(a) {
    try {
      const member = guardAccount(a), gen = genOf(a);
      const s = await line(member, () => store.read(member));
      // 읽는 사이 로그아웃 · 재로그인(같은 회원의 새 세대 포함)했으면 앞 세션의 장부를 돌려주지 않는다
      if (!sameNow(member, gen)()) return {ok: false, code: 'AUTH_CHANGED'};
      return {ok: true, configured: typeof baseUrl === 'string' || !!server, price: A.MENTOR_PRICE, busy: busy.has(member),
        requests: s.order.map(id => s.requests[id]).filter(Boolean).reverse().map(publicRequest)};
    } catch (e) { return {ok: false, code: e.code || 'STORAGE'}; }
  }

  /* 1. 사전 점검과 첫 익명화 미리보기. 외부로 아무것도 보내지 않는다 */
  async function prepareDraft(a) {
    try {
      const member = guardAccount(a), gen = genOf(a);
      const view = await viewOf(a);
      if (!sameNow(member, gen)()) return {ok: false, code: 'AUTH_CHANGED'};
      const precheck = A.mentorPrecheck(view);
      const planText = A.planTextOf(view);
      if (!planText) return {ok: false, code: 'PLAN_MISSING', precheck};
      const name = typeof view?.read?.plan?.name === 'string' ? view.read.plan.name : typeof view?.list?.plan?.name === 'string' ? view.list.plan.name : '';
      const titleBase = name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim().slice(0, 80);
      const preview = A.buildRequest({planText, titleBase, perspectives: ['사업성'], question: ''});
      return {ok: true, precheck, planText, titleBase, preview: {packet: preview.packet, detections: preview.detections}, price: A.MENTOR_PRICE, consentText: A.CONSENT_TEXT};
    } catch (e) { return {ok: false, code: e.code || 'STORAGE'}; }
  }

  /* 서버 걸음 하나: 걸음 이름을 먼저 적고 부른다 */
  async function stepCall(member, id, step, fn, body, gen) {
    await patch(member, id, {step}, gen);
    return call(member, fn, body, gen);
  }
  /* reserve → upload → confirm. 이미 지난 걸음은 서버 답(uploaded, state)을 따라 건너뛴다 */
  async function runSteps(member, id, gen = null) {
    // 예약 · 이어 올리기가 도는 동안은 대조의 NOT_OWNER가 이 건을 닫지 못한다(r4 GA23)
    const key = member + '\0' + id;
    activeReserves.add(key);
    try { return await runStepsInner(member, id, gen); } finally { activeReserves.delete(key); }
  }
  async function runStepsInner(member, id, gen = null) {
    let r = await readOne(member, id);
    try {
      // 이번 시도 시각을 먼저 적는다. NOT_OWNER 유예는 만든 시각이 아니라 마지막 시도 시각부터 센다(r4 GA23)
      await patch(member, id, {lastReserveAttemptAt: now()}, gen);
      const reserved = await stepCall(member, id, STEP.RESERVING, 'mentor-reserve', r.reserveBody, gen);
      r = await patch(member, id, {step: STEP.RESERVED, serverState: typeof reserved.state === 'string' ? reserved.state : 'reserved', expiresAt: Number.isFinite(Date.parse(reserved.expiresAt)) ? Date.parse(reserved.expiresAt) : null, code: null, gone: false}, gen);
      if (reserved.uploaded !== true) {
        if (typeof reserved.uploadToken !== 'string' || !reserved.uploadToken || reserved.uploadToken.length > 512) throw fail('NETWORK');
        const up = await stepCall(member, id, STEP.UPLOADING, 'mentor-upload', {requestId: id, uploadToken: reserved.uploadToken, packet: Buffer.from(r.packet, 'utf8').toString('base64')}, gen);
        await patch(member, id, {step: STEP.UPLOADED, serverState: typeof up.state === 'string' ? up.state : 'reserved', gone: false}, gen);
      } else await patch(member, id, {step: STEP.UPLOADED, gone: false}, gen);
      const done = await stepCall(member, id, STEP.CONFIRMING, 'mentor-confirm', {requestId: id}, gen);
      // 접수(open · assigned · submitted)를 분명히 답할 때만 DONE이다. 빈 답 · 모르는 상태는 확정하지 않고 다음 대조에 맡긴다
      if (!(typeof done?.state === 'string' && ['open', 'assigned', 'submitted'].includes(done.state))) throw fail('NETWORK');
      await patch(member, id, {step: STEP.DONE, serverState: done.state, notice: A.statusText(done.state), gone: false}, gen);
      return {ok: true, requestId: id, state: done.state};
    } catch (e) {
      const code = e.code || 'NETWORK';
      // 끊김 · 진행 중은 걸음을 그대로 두고 다시 켤 때 서버 상태로 잇는다. 정해진 거절은 그 걸음에서 멈춘 것으로 적는다
      const hard = ['HASH_MISMATCH', 'PAYMENT_FAILED', 'NO_TICKET', 'NOT_OWNER', 'CANCELLED', 'EXPIRED'].includes(code);
      await patch(member, id, hard ? {step: STEP.FAILED, code} : {code}, gen).catch(() => {});
      return {ok: false, code, requestId: id};
    }
  }

  /* 2~4. 화면의 동의 해시를 본체가 다시 계산해 같을 때만 보낸다 */
  async function submitRequest(a, payload = {}) {
    let member;
    try { member = guardAccount(a); } catch (e) { return {ok: false, code: e.code}; }
    const gen = genOf(a);
    if (busy.has(member)) return {ok: false, code: 'BUSY'};
    busy.add(member); ping();
    try {
      const p = payload && typeof payload === 'object' ? payload : {};
      if (p.agreed !== true) return {ok: false, code: 'CONSENT_REQUIRED'};
      // 결제 방식은 이용권(ticket)이 기본이고 카드(card)만 따로 받는다(SYNK-talk mentor-reserve 정본 키). 그 밖의 값을 몰래 이용권으로 바꾸지 않는다
      if (p.paymentMode !== undefined && p.paymentMode !== 'ticket' && p.paymentMode !== 'card') return {ok: false, code: 'VALUE'};
      const formCode = A.checkRequestForm({titleBase: p.titleBase, perspectives: p.perspectives, question: p.question});
      if (formCode) return {ok: false, code: formCode};
      const view = await viewOf(a);
      const planText = A.planTextOf(view);
      if (!planText) return {ok: false, code: 'PLAN_MISSING'};
      const req = A.verifiedRequest({planText, titleBase: p.titleBase, perspectives: p.perspectives, question: p.question,
        extraMasks: Array.isArray(p.extraMasks) ? p.extraMasks : [], unmask: Array.isArray(p.unmask) ? p.unmask : [], allowReassign: p.allowReassign !== false});
      // 화면이 보인 것과 지금 보낼 것이 다르면(계획서가 그사이 바뀜, 가림 해제 · 제목 · 질문 · 다시 배정이 바뀜) 동의가 풀린 것이다
      if (typeof p.consentHash !== 'string' || p.consentHash !== req.consentHash) return {ok: false, code: 'CONSENT_CHANGED', consentHash: req.consentHash};
      if (!sameNow(member, gen)()) return {ok: false, code: 'AUTH_CHANGED'};
      const paymentMode = p.paymentMode === 'card' ? 'card' : 'ticket';
      const id = randomUUID();
      if (!okId(id)) return {ok: false, code: 'VALUE'};
      const at = now();
      const reserveBody = {requestId: id, title: req.title, question: req.question, unmasked_fields: req.unmaskedFields, allow_reassign: req.allowReassign,
        packet_sha256: req.packetSha256, consent_hash: req.consentHash, consentVersion: A.CONSENT_VERSION, paymentMode};
      // 서버를 부르기 전에 requestId와 보낼 것을 먼저 적는다. 앱이 꺼져도 이 줄로 서버 상태를 다시 묻는다
      await edit(member, s => {
        s.requests[id] = {requestId: id, step: STEP.RESERVING, createdAt: at, updatedAt: at, consentedAt: at, title: req.title, question: req.question,
          unmaskedFields: req.unmaskedFields, allowReassign: req.allowReassign, packetSha256: req.packetSha256, consentHash: req.consentHash, packet: req.packet,
          // 이 의뢰에 쓴 계획서 원문은 이 PC에만 둔다(서버로 보내지 않는다). 피드백을 볼 때 이 의뢰 자신의 원문 칸을 나란히 보이려고 쓴다
          planText, reserveBody, serverState: null, payment: 'none', decisions: {}, applied: {}, stars: null, feedback: null, rev: 0, lastReserveAttemptAt: at};
        s.order.push(id);
        // 장부가 한도 가까이 찼으면 예약을 서버에 보내기 전에 막는다(r4 GA26)
        reserveRoom(s);
      }, gen);
      return await runSteps(member, id, gen);
    } catch (e) { return {ok: false, code: e.code || 'STORAGE'}; }
    finally { busy.delete(member); ping(); }
  }

  /* 끊긴 예약을 같은 requestId · 같은 동의 해시로 잇는다(서버가 새 일회 토큰을 주거나 이미 올렸다고 답한다) */
  async function resumeRequest(a, id) {
    let member;
    try { member = guardAccount(a); } catch (e) { return {ok: false, code: e.code}; }
    if (!okId(id)) return {ok: false, code: 'VALUE'};
    const gen = genOf(a);
    if (busy.has(member)) return {ok: false, code: 'BUSY'};
    busy.add(member); ping();
    try {
      const r = await readOne(member, id);
      if (r.step === STEP.DONE || r.step === STEP.FAILED || !r.packet || !r.reserveBody) return {ok: false, code: 'NOT_ELIGIBLE'};
      return await runSteps(member, id, gen);
    } catch (e) { return {ok: false, code: e.code || 'STORAGE'}; }
    finally { busy.delete(member); ping(); }
  }

  /* 앱 시작 · 방 열기: 끝나지 않은 건마다 서버에 묻는다. 서버 답으로만 정하고, 종료 상태는 이 PC에 먼저 저장한 뒤에만 ack를 보낸다 */
  const ACTIVE_RANK = Object.freeze({reserved: 1, open: 2, assigned: 3, submitted: 4});
  /* 늦게 온 낮은 순위의 결제 상태는 저장된 결제 상태를 덮지 못한다(GC6). 표에 없는 값끼리는 서버 답을 따른다 */
  const payRank = p => (Object.prototype.hasOwnProperty.call(PAYMENT_RANK, p) ? PAYMENT_RANK[p] : null);
  function mergedPayment(saved, given) {
    if (typeof given !== 'string' || !given) return typeof saved === 'string' && saved ? saved : 'none';
    const a = payRank(saved), b = payRank(given);
    return a !== null && b !== null && b < a ? saved : given;
  }
  /* 지우기 표식이 남아 아직 서버 답을 기다리는 피드백 전 이용권 의뢰(반환 영수증 짝짓기 후보) */
  const ticketDeletePending = x => !!x && !x.gone && !x.purged && !x.ticketReturned && !x.feedback && x.reserveBody?.paymentMode !== 'card' && !!(x.deleting || Number.isFinite(x.deleteRequestedAt));
  async function reconcilePending(a) {
    let member;
    try { member = guardAccount(a); } catch (e) { return {ok: false, code: e.code}; }
    const gen = genOf(a);
    let s;
    try { s = await line(member, () => store.read(member)); } catch (e) { return {ok: false, code: e.code || 'STORAGE'}; }
    const results = [];
    const usedReceipts = new Set(Object.values(s.requests).map(x => x && x.ticketReceipt).filter(v => typeof v === 'string' && v));
    // 지우기 결과를 모르는 이용권 의뢰가 둘 이상이면 시각만으로 영수증을 어느 의뢰의 것인지 가를 수 없다(GC4)
    const pendingTicketDeletes = Object.values(s.requests).filter(ticketDeletePending).length;
    for (const id of [...s.order]) {
      const r = s.requests[id];
      if (!r || r.gone) continue;
      if (!sameNow(member, gen)()) break;
      // 끊겨 못 보낸 별점 · 이의는 ack한 건이어도 이번에 다시 보낸다(ack 건너뛰기보다 앞). 이의는 서버 의뢰 행이 남아 있을 때만 보낸다(GC1)
      const late = [];
      if (r.feedback && r.stars && !r.rateSent) late.push(resendRating(member, id, r, gen));
      if (r.feedback && r.disputePending && !r.disputedAt && serverRowAlive(r)) late.push(resendDispute(member, id, r, gen));
      for (const p of late) { const out = await p; if (out) results.push(out); }
      if (r.acked) continue;
      // 피드백을 받은 건은 상태를 다시 묻지 않는다. 단 지우기를 요청한 건(deleteRequestedAt)은 서버 답으로 파기를 확정할 때까지 묻고,
      // 종료 상태로 저장했는데 ack를 아직 못 보낸 건은 다시 물어 ack한다(CC1)
      if (r.serverState === 'submitted' && r.feedback && !r.deleting && !Number.isFinite(r.deleteRequestedAt) && !A.isFinal(r.serverState, r.payment)) continue;
      const card = r.reserveBody?.paymentMode === 'card';
      // 지운 건은 더 묻지 않는다. 단 피드백 전에 지운 카드 의뢰나 결제가 아직 움직이는 건은 환불이 끝날 때까지 대조하고 ack한다
      if (r.serverState === 'access_revoked' && !r.deleting && !(card && !r.feedback) && !A.OPEN_PAYMENTS.includes(r.payment)) continue;
      let st;
      try { st = await call(member, 'mentor-status', {requestId: id}, gen); } catch (e) {
        if (e.code === 'AUTH_CHANGED') break;
        if (e.code === 'NOT_OWNER') {
          // 이 회원의 보내기 · 이어 올리기가 도는 중이거나, 막 만든 예약(1분 안)이 아직 서버에 닿지 않았으면 NOT_OWNER로 gone을 찍지 않는다(GC5)
          // 유예는 만든 시각이 아니라 마지막 예약 · 이어 올리기 시도 시각부터 센다(r4 GA23). 지우기를 요청한 건의 NOT_OWNER는 지운 결과라 유예하지 않는다
          const lastTry = Math.max(Number.isFinite(r.createdAt) ? r.createdAt : 0, Number.isFinite(r.lastReserveAttemptAt) ? r.lastReserveAttemptAt : 0);
          const fresh = !r.deleting && !Number.isFinite(r.deleteRequestedAt) && now() - lastTry < RESERVE_GRACE_MS;
          if (busy.has(member) || activeReserves.has(member + '\0' + id) || fresh) { results.push({requestId: id, skipped: true}); continue; }
          results.push(await notOwner(member, id, r, usedReceipts, gen, pendingTicketDeletes));
          continue;
        }
        await patch(member, id, {notice: A.statusText('unknown')}, gen).catch(() => {});
        results.push({requestId: id, code: e.code || 'NETWORK'}); continue;
      }
      // 모르는 · 빠진 상태는 저장된 상태와 결제를 덮지 않는다(CC5)
      if (typeof st?.state !== 'string' || !KNOWN_STATES.has(st.state)) { results.push({requestId: id, code: 'UNKNOWN_STATE'}); continue; }
      const state = st.state;
      // 예약 만료: 저장된 값 → 서버가 준 값 → 만든 시각 + 15분(예약 응답만 잃은 건)
      const given = Date.parse(st.expiresAt);
      const expiresAt = Number.isFinite(r.expiresAt) ? r.expiresAt : Number.isFinite(given) ? given : Number.isFinite(r.createdAt) ? r.createdAt + A.RESERVE_MS : null;
      const expired = state === 'reserved' && Number.isFinite(expiresAt) && now() >= expiresAt;
      let stale = false, payment = 'none', final = false;
      // 종료 상태를 먼저 저장한다(이 쓰기가 실패하면 ack를 보내지 않는다)
      try {
        await edit(member, s2 => {
          const cur = s2.requests[id];
          if (!cur) throw fail('NOT_FOUND');
          // 묻는 사이 이어 올리기 · 지우기 등이 이 건을 앞으로 보냈으면 늦게 온 답으로 되돌리지 않는다(확정까지 끝난 건에 reserved는 늦은 답이다)
          const moved = (cur.rev || 0) !== (r.rev || 0);
          // 지우기 응답이 없어 짐작해 적은 카드 환불 대기(paymentSpeculative)는, 서버가 피드백 제출(submitted)과 매입(captured)을 분명히 답하면 바로잡는다(r4 GA24 · CA12)
          const specFix = !!cur.paymentSpeculative && state === 'submitted' && st.payment === 'captured';
          // 종료 상태(cancelled · refunded · expired · access_revoked)는 불가역이다: 늦게 온 살아 있는 상태가 덮지 못한다
          if ((state === 'reserved' && cur.step === STEP.DONE) || (TERMINAL.has(cur.serverState) && !TERMINAL.has(state))
            || (moved && ACTIVE_RANK[state] && (ACTIVE_RANK[cur.serverState] || 0) > ACTIVE_RANK[state])) {
            // 상태는 되돌리지 않되 짐작한 결제 칸만 서버 답으로 고친다
            if (specFix) Object.assign(cur, {payment: 'captured', paymentSpeculative: false, notice: '멘토가 이미 피드백을 제출해 결제는 환불되지 않았습니다.', updatedAt: now(), rev: (cur.rev || 0) + 1});
            stale = true; return cur;
          }
          payment = specFix ? 'captured' : mergedPayment(cur.payment, st.payment);
          final = A.isFinal(state, payment);
          const notice = state === 'reserved' && !expired ? '예약했습니다. 「이어서 올리기」를 누르면 의뢰가 접수됩니다.'
            : state === 'reserved' || (['pending', 'authorized', 'capturing'].includes(payment) && !['open', 'assigned', 'submitted'].includes(state)) ? '결제 상태를 확인하는 중입니다. 몇 분 안에 결과를 알려 드립니다.'
              : cur.deleting && state === 'access_revoked' && !final ? A.statusText('deleting') : A.statusText(state, payment);
          const fields = {serverState: state, payment, notice, expiresAt};
          // 서버가 결제 상태를 분명히 답해 짐작이 풀렸으면 표식을 내린다(매입 확인 · 환불 대기 이상)
          if (cur.paymentSpeculative && (specFix || (payRank(st.payment) !== null && payRank(st.payment) >= PAYMENT_RANK.refund_pending))) fields.paymentSpeculative = false;
          // 서버가 파기를 확정했으면 지우는 중 표식도 내린다(CC3). 서버 행이 없으니 보내지 못한 이의도 거둔다(GC1)
          if (st.purged === true) Object.assign(fields, {purged: true, deleting: false, disputePending: null});
          if (state === 'access_revoked') fields.disputePending = null;
          if (final) Object.assign(fields, {final: true, step: cur.step === STEP.DONE ? cur.step : STEP.FAILED});
          if (['open', 'assigned', 'submitted'].includes(state)) fields.step = STEP.DONE;
          // 이 프로세스에서 지우기가 도는 중이거나 묻는 사이 이 건이 바뀌었으면(rev) 지우기 표식을 건드리지 않는다(GC3).
          // 그렇지 않은데 서버가 아직 살아 있는 상태로 답하면, 앞 세션 · 앞 실행이 남긴 「지우는 중」(deleting)은 풀어 다시 누를 수 있게 한다(r4 GA5 · CA7).
          // 지우기를 요청한 시각(deleteRequestedAt)은 응답을 잃은 지우기가 늦게 끝날 수 있으니 서버가 파기 · 종료를 답하거나 24시간이 지날 때까지 남겨 끝까지 묻는다(r4 GA21)
          if (!moved && !activeDeletes.has(member + '\0' + id)) {
            if (ACTIVE_RANK[state] && cur.deleting) fields.deleting = false;
            if (Number.isFinite(cur.deleteRequestedAt) && (st.purged === true || final || (ACTIVE_RANK[state] && now() - cur.deleteRequestedAt > DELETE_TRACK_MS))) fields.deleteRequestedAt = null;
          }
          Object.assign(cur, fields, {updatedAt: now(), rev: (cur.rev || 0) + 1});
          return cur;
        }, gen);
      } catch (e) { results.push({requestId: id, code: e.code || 'STORAGE'}); continue; }
      if (stale) { results.push({requestId: id, stale: true}); continue; }
      // 피드백을 먼저 받아 이 PC에 둔 뒤에만 ack한다(ack가 먼저 가면 서버가 사본을 내줄 이유가 없어진다)
      let haveFeedback = !!r.feedback;
      if (state === 'submitted' && !r.feedback) haveFeedback = (await fetchFeedback(a, id).catch(() => ({ok: false}))).ok === true;
      if (final && (state !== 'submitted' || haveFeedback)) {
        try { await call(member, 'mentor-status', {requestId: id, ack: true}, gen); await patch(member, id, {acked: true}, gen); } catch { /* 다음에 다시 ack한다 */ }
      }
      results.push({requestId: id, state, payment});
    }
    ping();
    return {ok: true, results};
  }

  /* 서버에 이 의뢰 행이 없다(NOT_OWNER). 피드백 전 이용권 의뢰를 지우다 응답을 잃었으면, 아직 짝이 없는 최근 이용권 반환 영수증으로 결과를 되살린다.
     결과를 모르는 이용권 지우기가 둘 이상 겹쳐 있으면(pendingDeletes > 1) 시각만으로 다른 의뢰의 영수증을 짝짓지 않고 잔액 확인 안내만 단다(GC4) */
  async function notOwner(member, id, r, used, gen = null, pendingDeletes = 1) {
    const deletingCase = !!(r.deleting || Number.isFinite(r.deleteRequestedAt)), seen = r.rev || 0;
    // 묻는 사이 이어 올리기 등이 이 건을 앞으로 보냈으면(rev가 올랐으면) 늦게 온 NOT_OWNER로 gone을 찍지 않는다. 서버 행이 없으니 못 보낸 이의도 거둔다(GC1)
    const mark = fields => patchSeen(member, id, seen, {...fields, disputePending: null}, gen).catch(() => null);
    if (deletingCase && r.feedback) {
      if (!(await mark({gone: true, purged: true, deleting: false, serverState: 'access_revoked', notice: '서버에서 지웠습니다. 받은 피드백 사본은 이 PC에 그대로 있습니다.'}))) return {requestId: id, stale: true};
      return {requestId: id, code: 'NOT_OWNER', purged: true};
    }
    if (deletingCase && r.reserveBody?.paymentMode !== 'card') {
      let bal = null;
      try { bal = await call(member, 'mentor-status', {ticketBalance: true}, gen); } catch (e) {
        // 이 조회를 모르는 옛 서버(VALUE · NOT_ELIGIBLE)만 「확인하지 못함」으로 닫는다. 끊김 · 일시 오류는 gone을 찍지 않고 다음 대조에서 다시 묻는다
        if (!['VALUE', 'NOT_ELIGIBLE'].includes(e.code)) return {requestId: id, code: e.code || 'NETWORK'};
        bal = null;
      }
      const returns = (Array.isArray(bal?.recentReturns) ? bal.recentReturns : [])
        .filter(x => x && typeof x.receiptRef === 'string' && x.receiptRef && x.receiptRef.length <= 200)
        .map(x => ({ref: x.receiptRef, at: typeof x.at === 'number' ? x.at : Date.parse(x.at)})).filter(x => Number.isFinite(x.at));
      const balance = Number.isInteger(bal?.balance) && bal.balance >= 0 ? bal.balance : null;
      // 잔액 답을 받은 뒤의 최신 장부 한 줄 안에서 판단한다(r4 GA22). 대조 도중 다른 이용권 의뢰가 지우기를 시작했으면
      // 처음 읽은 장부로 센 수(pendingDeletes)에 더해 지금 장부로 다시 세어(둘 중 큰 수), 시각만으로 남의 영수증을 이 건에 붙이지 않는다
      let taken = null;
      const out = await edit(member, s2 => {
        const x = s2.requests[id];
        if (!x) throw fail('NOT_FOUND');
        if ((x.rev || 0) > seen) return {requestId: id, stale: true};
        const pending = Math.max(pendingDeletes, Object.values(s2.requests).filter(ticketDeletePending).length);
        const usedNow = new Set([...used, ...Object.values(s2.requests).map(y => y && y.ticketReceipt).filter(v => typeof v === 'string' && v)]);
        // 영수증은 지우기를 요청한 시각(deleteRequestedAt) 뒤의 것만 짝짓는다. 요청 시각을 모르거나 결과를 모르는 지우기가 여럿이면 짐작해 짝짓지 않는다
        const since = Number.isFinite(x.deleteRequestedAt) && pending <= 1 ? x.deleteRequestedAt : null;
        const hit = since === null ? null : returns.filter(y => !usedNow.has(y.ref) && y.at >= since).sort((p, q) => p.at - q.at)[0];
        if (hit) {
          taken = hit.ref;
          applyFields(x, {ticketReturned: true, ticketReceipt: hit.ref, payment: 'refunded', purged: true, deleting: false, serverState: 'access_revoked',
            notice: '서버에서 지웠고 이용권 1회도 돌려받았습니다.', disputePending: null});
          return {requestId: id, recovered: true};
        }
        applyFields(x, {gone: true, purged: true, deleting: false, serverState: 'access_revoked', disputePending: null,
          notice: '서버에서 이 의뢰 기록은 지워졌습니다. 이용권 1회가 돌아왔는지는 아직 확인하지 못했습니다. ' + (balance !== null ? `지금 이용권 잔액은 ${balance}회입니다.` : '이용권 잔액에서 확인해 주세요.')});
        return {requestId: id, code: 'NOT_OWNER'};
      }, gen).catch(() => null);
      if (!out) return {requestId: id, stale: true};
      if (taken && out.recovered) used.add(taken);
      return out;
    }
    if (!(await mark({gone: true, notice: '서버에 이 의뢰 기록이 더 없습니다.'}))) return {requestId: id, stale: true};
    return {requestId: id, code: 'NOT_OWNER'};
  }

  async function cancelRequest(a, id) {
    try {
      const member = guardAccount(a), gen = genOf(a);
      if (!okId(id)) return {ok: false, code: 'VALUE'};
      const r = await readOne(member, id);
      const res = await call(member, 'mentor-cancel', {requestId: id}, gen);
      const card = r.reserveBody?.paymentMode === 'card';
      // 이용권은 그 자리에서 돌아오지만, 카드는 결제사 환불이 끝나야 refunded다. 서버가 준 결제 상태를 그대로 적고, 없으면 카드는 환불 대기로 둔다
      const given = typeof res.payment === 'string' ? res.payment : card ? (res.refunded === true ? 'refunded' : 'refund_pending') : res.refunded === true ? 'refunded' : null;
      await edit(member, s => {
        const x = s.requests[id];
        if (!x) throw fail('NOT_FOUND');
        // 대조가 이미 끝을 확정했거나(final) ack까지 보낸 건은 늦게 온 취소 답으로 되돌리지 않는다(r4 CA12)
        if (x.final || x.acked) return x;
        // 이미 확정한 refunded를 refund_pending으로 되돌리지 않는다(결제 순위, r4 GA24)
        const payment = mergedPayment(x.payment, given);
        const notice = payment === 'refund_pending' ? A.statusText('cancelled', 'refund_pending')
          : payment === 'refunded' ? (card ? '의뢰를 취소했습니다. 결제한 금액은 전액 돌려드립니다.' : '의뢰를 취소했고 이용권 1회를 돌려드렸습니다.') : A.statusText('cancelled');
        return applyFields(x, {serverState: 'cancelled', payment, notice});
      }, gen);
      ping();
      return {ok: true, refunded: !!res.refunded};
    } catch (e) { return {ok: false, code: e.code || 'NETWORK'}; }
  }

  /* 「지금 지우기」: 서버가 DB와 파일을 모두 지웠을 때만 purged. 아니면 열람은 막혔고 삭제는 끝까지 재시도 중이라고 정직하게 알린다 */
  async function deleteServerData(a, id) {
    let key = null;
    try {
      const member = guardAccount(a), gen = genOf(a);
      if (!okId(id)) return {ok: false, code: 'VALUE'};
      // 이 호출이 도는 동안만 「지우는 중」이다. 대조는 이 표식이 있는 건의 deleting · deleteRequestedAt을 건드리지 않는다(GC3 · r4 GA5)
      key = member + '\0' + id;
      activeDeletes.add(key);
      const r = await readOne(member, id);
      // 부르기 전에 「지우는 중」과 요청 시각을 먼저 적는다(응답을 잃어도 다시 켤 때 이 단서로 결과를 되살린다).
      // 다시 누른 것이면 처음 요청 시각을 덮지 않는다(GC4: 처음 요청 뒤의 반환 영수증을 놓치지 않게)
      let prior = null;
      await edit(member, s => {
        const x = s.requests[id];
        if (!x) throw fail('NOT_FOUND');
        prior = Number.isFinite(x.deleteRequestedAt) ? x.deleteRequestedAt : null;
        return applyFields(x, {deleting: true, deleteRequestedAt: prior ?? now()});
      }, gen, {note: true});
      let res;
      try { res = await call(member, 'delete-mentor-data', {requestId: id}, gen); } catch (e) {
        // 서버가 지우지 않았다고 분명히 거절했으면(CC2) 이번 요청 표식을 걷는다(앞서 결과를 모르는 요청이 있었으면 그 시각은 남긴다).
        // 끊김이면 결과를 모르므로 요청 시각은 남기고 다시 누를 수 있게만 푼다
        const fields = DELETE_REFUSED.has(e.code) ? {deleting: false, deleteRequestedAt: prior}
          : e.code === 'NETWORK' ? {deleting: false, notice: '지우기 요청의 결과를 아직 확인하지 못했습니다. 다시 열 때 서버에 물어 정확히 알려 드립니다.'} : {deleting: false};
        await patch(member, id, fields, gen, {note: true}).catch(() => {});
        throw e;
      }
      const purged = res.purged === true, blocked = res.blocked === true || !purged;
      const card = r.reserveBody?.paymentMode === 'card';
      // 결제 · 피드백 판단은 지우는 사이 대조 · 피드백 받기가 앞으로 보낸 최신 행으로 한다
      await edit(member, s => {
        const x = s.requests[id];
        if (!x) throw fail('NOT_FOUND');
        // 멘토가 이미 피드백을 냈거나(submitted) 사본이 있으면 환불 대기를 짐작하지 않는다(r4 GA24 · CA12)
        const refundCard = card && !x.feedback && x.serverState !== 'submitted';
        const fields = {serverState: purged ? 'access_revoked' : (res.state === 'deleting' ? 'access_revoked' : res.state || 'access_revoked'), purged, deleting: !purged, deletedAt: now()};
        // 서버 의뢰 행이 지워졌으면 보내지 못한 이의도 더 보낼 곳이 없다(GC1)
        if (purged) fields.disputePending = null;
        // 피드백 전 카드 의뢰는 서버가 환불 대기로 옮긴다. 끝난 결제 상태가 아니면 refund_pending으로 적어 대조가 환불 완료까지 확인하고 ack한다.
        // 서버가 결제 상태를 말하지 않아 짐작한 환불 대기에는 paymentSpeculative를 단다(대조가 서버 답으로 바로잡는다). 이미 확정한 refunded는 되돌리지 않는다
        if (refundCard) {
          const pay = typeof res.payment === 'string' ? res.payment : '';
          const told = A.FINAL_PAYMENTS.includes(pay) || pay === 'refund_pending';
          fields.payment = mergedPayment(x.payment, told ? pay : 'refund_pending');
          fields.paymentSpeculative = !told && fields.payment === 'refund_pending';
        }
        const receipt = typeof res.ticketReceipt === 'string' && res.ticketReceipt && res.ticketReceipt.length <= 200 ? res.ticketReceipt : null;
        if (receipt) fields.ticketReceipt = receipt;
        // 이용권 의뢰가 반환(refunded · 영수증)을 받으면 결제 칸도 refunded로 적는다(대조가 옛 결제 상태로 다시 묻지 않게)
        if (!card && (res.refunded === true || receipt)) Object.assign(fields, {ticketReturned: true, payment: 'refunded'});
        fields.notice = !purged ? A.statusText('deleting')
          : refundCard && fields.payment === 'refund_pending' ? '서버에서 바로 지웠습니다. 결제 취소는 처리 중이며, 끝나면 알려 드립니다.'
            : fields.ticketReturned ? '서버에서 바로 지웠고 이용권 1회도 돌려받았습니다.'
              : x.feedback ? '서버에서 바로 지웠습니다. 받은 피드백 사본은 이 PC에 그대로 있습니다.' : '서버에서 바로 지웠습니다.';
        return applyFields(x, fields);
      }, gen, {note: true});
      ping();
      return purged ? {ok: true, purged: true, refunded: !!res.refunded} : {ok: true, purged: false, blocked, state: 'deleting', refunded: !!res.refunded};
    } catch (e) { return {ok: false, code: e.code || 'NETWORK'}; }
    finally { if (key) activeDeletes.delete(key); }
  }

  async function fetchFeedback(a, id) {
    try {
      const member = guardAccount(a), gen = genOf(a);
      if (!okId(id)) return {ok: false, code: 'VALUE'};
      await readOne(member, id);
      const f = await call(member, 'get-mentor-feedback', {requestId: id}, gen);
      const feedback = {strengths: f.strengths, improvements: f.improvements, judgeView: f.judgeView, summary: f.summary};
      if (A.checkFeedback(feedback)) return {ok: false, code: 'VALUE'};
      const submittedAt = Number.isFinite(Date.parse(f.submittedAt)) ? Date.parse(f.submittedAt) : Number.isFinite(f.submittedAt) ? f.submittedAt : now();
      // 피드백을 저장할 때 보완점 세 칸의 원문 발췌(originals)를 고정하고, 큰 계획서 원문(planText)과 가린 packet은 바로 비운다(GC8).
      // 끝난 의뢰 한 건이 몇 KB에 머물러 16 MiB 장부 한도 때문에 새 피드백을 못 받는 일이 없다. 수정 제안 · 나란히 보기는 이 발췌를 쓴다
      await edit(member, s => {
        const x = s.requests[id];
        if (!x) throw fail('NOT_FOUND');
        const source = x.planText || x.packet || '';
        const originals = source ? A.feedbackOriginals(feedback, source) : x.originals && typeof x.originals === 'object' ? x.originals : {};
        applyFields(x, {feedback, submittedAt, feedbackSavedAt: now(), serverState: 'submitted', step: STEP.DONE, notice: A.statusText('submitted'), originals});
        if (source) { delete x.planText; delete x.packet; x.textTrimmed = true; }
        return x;
        // 이미 결제한 피드백이다. 오래된 끝난 건의 원문 · packet을 먼저 비우고(edit의 trimForSize), 그래도 넘으면 HARD_STATE까지 받아 STORAGE로 잃지 않는다(r4 GA26)
      }, gen, {feedbackSave: true});
      ping();
      return {ok: true, feedback};
    } catch (e) { return {ok: false, code: e.code || 'NETWORK'}; }
  }

  /* 칸별 반영 상태(이 PC에만 둔다). decision이 null이면 고름을 지운다.
     「반영」은 여기서 바로 정하지 않는다: 수정안을 보고(suggest) 손님이 「이대로 적용」을 눌러야(apply) 정해진다 */
  async function markFeedbackDecision(a, id, itemKey, decision) {
    try {
      const member = guardAccount(a), gen = genOf(a);
      if (!okId(id) || !A.FEEDBACK_KEYS.includes(itemKey) || !(decision === null || A.FEEDBACK_DECISIONS.includes(decision))) return {ok: false, code: 'VALUE'};
      if (decision === 'apply') return {ok: false, code: 'NOT_ELIGIBLE'};
      const r = await edit(member, s => {
        const x = s.requests[id];
        if (!x) throw fail('NOT_FOUND');
        if (!x.feedback) throw fail('NOT_ELIGIBLE');
        x.decisions = {...(x.decisions || {})};
        x.applied = {...(x.applied || {})};
        if (decision === null) delete x.decisions[itemKey]; else x.decisions[itemKey] = decision;
        delete x.applied[itemKey];
        x.updatedAt = now();
        return x;
      }, gen);
      ping();
      return {ok: true, decisions: r.decisions, applied: r.applied};
    } catch (e) { return {ok: false, code: e.code || 'STORAGE'}; }
  }

  /* 「반영」을 누르면 그 칸의 수정안을 만든다(저장하지 않는다). 원문은 그 의뢰 자신의 계획서에서 찾는다 */
  async function suggestApply(a, id, itemKey) {
    try {
      const member = guardAccount(a), gen = genOf(a);
      if (!okId(id) || !A.FEEDBACK_KEYS.includes(itemKey)) return {ok: false, code: 'VALUE'};
      const r = await readOne(member, id);
      if (!r.feedback || A.checkFeedback(r.feedback)) return {ok: false, code: 'NOT_ELIGIBLE'};
      const item = itemKey === 'j' ? {section: '', direction: r.feedback.judgeView.reason} : r.feedback.improvements[Number(itemKey.slice(1))];
      // 피드백을 받을 때 고정한 발췌(originals)가 먼저다(GC8: 그 뒤 planText는 비운다). 발췌가 없는 옛 장부만 남은 원문에서 찾는다
      const fixed = r.originals && typeof r.originals === 'object' && typeof r.originals[itemKey] === 'string' ? r.originals[itemKey] : null;
      const original = !item.section ? '' : fixed !== null ? fixed : r.planText || r.packet ? A.originalSection(r.planText || r.packet, item.section) : '';
      let suggestion = A.draftRewrite({original, section: item.section, direction: item.direction});
      if (typeof suggestRewrite === 'function') {
        try {
          const v = await suggestRewrite({requestId: id, itemKey, section: item.section, direction: item.direction, original});
          if (typeof v === 'string' && v.trim() && v.length <= A.APPLY_TEXT_MAX) suggestion = v;
        } catch { /* 제안기가 실패하면 기본 초안을 쓴다 */ }
      }
      if (!sameNow(member, gen)()) return {ok: false, code: 'AUTH_CHANGED'};
      return {ok: true, requestId: id, itemKey, section: item.section || '', direction: item.direction, original, suggestion, applied: r.applied?.[itemKey]?.text || null};
    } catch (e) { return {ok: false, code: e.code || 'STORAGE'}; }
  }
  /* 손님이 확인한 수정문을 이 PC에 적고 「반영」을 정한다. text가 null이면 반영을 거둔다 */
  async function applyFeedback(a, id, itemKey, text) {
    try {
      const member = guardAccount(a), gen = genOf(a);
      // null만 반영 거두기다. 문자열이 아닌 값(숫자 · undefined)은 거두기로 바꾸지 않고 거절하고, 길이 한도를 넘으면 자르지 않고 거절한다
      if (text !== null && typeof text !== 'string') return {ok: false, code: 'VALUE'};
      const clean = typeof text === 'string' ? text.replace(/\r\n?/g, '\n').trim() : null;
      if (!okId(id) || !A.FEEDBACK_KEYS.includes(itemKey) || (text !== null && (!clean || clean.length > A.APPLY_TEXT_MAX))) return {ok: false, code: 'VALUE'};
      const r = await edit(member, s => {
        const x = s.requests[id];
        if (!x) throw fail('NOT_FOUND');
        if (!x.feedback) throw fail('NOT_ELIGIBLE');
        x.decisions = {...(x.decisions || {})};
        x.applied = {...(x.applied || {})};
        if (clean === null) { delete x.applied[itemKey]; if (x.decisions[itemKey] === 'apply') delete x.decisions[itemKey]; }
        else { x.applied[itemKey] = {text: clean, at: now()}; x.decisions[itemKey] = 'apply'; }
        x.updatedAt = now();
        return x;
      }, gen);
      ping();
      return {ok: true, decisions: r.decisions, applied: r.applied};
    } catch (e) { return {ok: false, code: e.code || 'STORAGE'}; }
  }

  /* 별점을 보낸다. 보내는 사이 손님이 별점을 바꿨으면(늦게 끝난 앞 전송이 새 별점을 덮었을 수 있다) 이 PC의 최신 별점을 한 번 더 보내
     서버의 마지막 점수가 늘 이 PC의 최신 별점과 같게 한다(GC7). 다시 보내기가 실패하면 rateSent를 그대로 두어 다음 대조에 맡긴다 */
  /* 5차 GA22: 같은 의뢰의 별점 보내기는 메모리 줄(rateQueues, 키 `${member}\0${id}`)에서 하나씩 차례로 돈다.
     앞 전송이 끝나기 전에 다음 전송이 네트워크에 나가지 않아, 늦은 옛 별점이 새 별점 뒤에 겹쳐 도착하지 않는다 */
  const rateQueues = new Map();
  function sendRating(member, id, stars, gen = null) {
    const key = member + '\0' + id;
    const run = (rateQueues.get(key) || Promise.resolve()).then(() => sendRatingNow(member, id, stars, gen));
    const tail = run.catch(() => {});
    rateQueues.set(key, tail);
    tail.then(() => { if (rateQueues.get(key) === tail) rateQueues.delete(key); });
    return run;
  }
  async function sendRatingNow(member, id, stars, gen = null) {
    // 줄을 기다리는 사이 손님이 별점을 바꿨으면 옛 값 대신 이 PC의 최신 별점을 보낸다
    let send = stars;
    try { const x = (await line(member, () => store.read(member))).requests[id]; if (x && Number.isInteger(x.stars)) send = x.stars; } catch { /* 읽기 실패면 받은 값으로 보낸다 */ }
    for (let round = 0; round < 3; round++) {
      if (round > 0) {
        try { await call(member, 'mentor-rate', {requestId: id, rating: send}, gen); } catch {
          // 다시 보내기가 실패했다: 앞 전송이 찍어 둔 rateSent가 남으면 서버에 늦게 닿은 옛 별점이 그대로 남는다. 다음 대조가 최신 별점을 꼭 다시 보내게 푼다(r4 GA25 · CA8)
          const again = send;
          await edit(member, s => { const x = s.requests[id]; if (x && x.stars === again) x.rateSent = false; return x; }, gen).catch(() => {});
          return;
        }
      }
      else await call(member, 'mentor-rate', {requestId: id, rating: send}, gen);
      const sent = send;
      const latest = await edit(member, s => { const x = s.requests[id]; if (!x) return null; if (x.stars === sent) x.rateSent = true; return x.stars; }, gen);
      if (!Number.isInteger(latest) || latest === sent) return;
      send = latest;
    }
  }
  /* 대조에서 못 보낸 별점을 다시 보낸다. 서버 의뢰가 30일 파기로 없어졌거나(NOT_OWNER · PURGED) 파기 시각이 지났으면 더 보내지 않고 멈춘다 */
  async function resendRating(member, id, r, gen = null) {
    const purge = A.purgeAt(r.consentedAt);
    const stop = () => edit(member, s => { const x = s.requests[id]; if (x && x.stars === r.stars) x.rateSent = 'skipped'; return x; }, gen).catch(() => {});
    if ((Number.isFinite(purge) && now() >= purge) || r.purged) { await stop(); return {requestId: id, rated: 'skipped'}; }
    try { await sendRating(member, id, r.stars, gen); return {requestId: id, rated: true}; } catch (e) {
      if (['NOT_OWNER', 'PURGED'].includes(e.code)) { await stop(); return {requestId: id, rated: 'skipped', code: e.code}; }
      return {requestId: id, code: e.code || 'NETWORK'};
    }
  }
  /* 끊겨 못 보낸 이의를 같은 글로 다시 보낸다. 서버는 같은 의뢰의 이의를 멱등으로 받으니, 이미 접수됐어도 성공으로 답한다 */
  async function resendDispute(member, id, r, gen = null) {
    // 같은 대조에서 앞서 보낸 별점 · 다른 동작(지우기 · 이의 접수)이 이 건을 바꿨을 수 있다. 보내기 직전에 최신 행을 다시 읽어 판단한다(r4 GA20)
    let cur = null;
    try { cur = (await line(member, () => store.read(member))).requests[id] || null; } catch (e) { return {requestId: id, code: e.code || 'STORAGE'}; }
    // 서버 행이 없거나(purged · access_revoked · 지우는 중 · gone) 이의가 이미 접수됐거나 거둬졌으면 보내지 않는다
    if (!cur || cur.purged === true || cur.serverState === 'access_revoked' || !serverRowAlive(cur) || !cur.disputePending || cur.disputedAt) return null;
    const pending = cur.disputePending;
    if (typeof pending.reason !== 'string' || !pending.reason) return null;
    // 5차 GA18: 토큰을 기다리는 사이 지우기 · 이의 접수가 끝났을 수 있다. 실제로 보내기 직전에 최신 행을 다시 읽어 보낼 곳이 없으면 멈춘다
    // 6차 CA3: 다시 읽기가 일시 오류(파일 잠금 등)로 실패하면 서버 거절로 보지 않는다. localRead 표식을 단 STORAGE로 돌려 disputePending을 남긴다
    const stillPending = async () => {
      let s2;
      try { s2 = await line(member, () => store.read(member)); } catch { throw fail('STORAGE', {localRead: true}); }
      const x = s2.requests[id];
      return !!x && x.purged !== true && x.serverState !== 'access_revoked' && serverRowAlive(x) && !!x.disputePending && !x.disputedAt && !activeDeletes.has(member + '\0' + id);
    };
    try { await call(member, 'mentor-dispute', {requestId: id, reason: pending.reason}, gen, stillPending); } catch (e) {
      if (e.code === 'STALE_LOCAL') return null;
      if (e.localRead === true) return {requestId: id, code: 'STORAGE'};
      if (TRANSIENT.has(e.code || 'NETWORK') || e.code === 'AUTH_CHANGED') return {requestId: id, code: e.code || 'NETWORK'};
      await edit(member, s => { const x = s.requests[id]; if (x && !x.disputedAt) { x.disputePending = null; x.notice = '이의를 접수하지 못했습니다. 이의 제기 기간이 지났거나 서버 의뢰가 지워졌습니다.'; } return x; }, gen).catch(() => {});
      return {requestId: id, code: e.code};
    }
    await edit(member, s => { const x = s.requests[id]; if (x && !x.disputedAt) Object.assign(x, {disputedAt: Number.isFinite(pending.at) ? pending.at : now(), disputePending: null, notice: '이의를 접수했습니다. 운영자가 살펴본 뒤 알려 드립니다.'}); return x; }, gen).catch(() => {});
    return {requestId: id, disputed: true};
  }
  /* 별점 1~5. 이 PC에 먼저 적고 서버에 보낸다(못 보내면 다음 대조 때 다시 보낸다) */
  async function rateFeedback(a, id, stars) {
    try {
      const member = guardAccount(a), gen = genOf(a);
      if (!okId(id) || !Number.isInteger(stars) || stars < 1 || stars > 5) return {ok: false, code: 'VALUE'};
      const r = await readOne(member, id);
      if (!r.feedback) return {ok: false, code: 'NOT_ELIGIBLE'};
      await patch(member, id, {stars, rateSent: false}, gen);
      let sent = true;
      try { await sendRating(member, id, stars, gen); } catch { sent = false; }
      ping();
      return {ok: true, stars, sent};
    } catch (e) { return {ok: false, code: e.code || 'STORAGE'}; }
  }

  /* 이의 제기: 피드백 제출부터 7일 안, 한 번. 「지금 지우기」로 서버 의뢰 행을 지운 뒤에는 낼 수 없다 */
  async function disputeRequest(a, id, reason) {
    try {
      const member = guardAccount(a), gen = genOf(a);
      const text = typeof reason === 'string' ? reason.replace(/\r\n?/g, '\n').trim() : '';
      if (!okId(id) || !text || text.length > A.LIMITS.disputeReason) return {ok: false, code: 'VALUE'};
      const r = await readOne(member, id);
      if (!r.feedback || r.disputedAt || !serverRowAlive(r)) return {ok: false, code: 'NOT_ELIGIBLE'};
      if (!A.disputeOpen(r.submittedAt, now())) return {ok: false, code: 'EXPIRED'};
      try { await call(member, 'mentor-dispute', {requestId: id, reason: text}, gen); } catch (e) {
        // 끊김 · 일시 오류면 결과를 모른다. 글을 이 PC에 남겨 두고 다음 대조에서 같은 글로 다시 보낸다.
        // 남기기(저장)조차 실패하면 다시 보낼 단서가 없으니 삼키지 않고 STORAGE로 알린다(GC10)
        if (TRANSIENT.has(e.code || 'NETWORK')) {
          try { await patch(member, id, {disputePending: {reason: text, at: now()}, notice: '이의를 아직 보내지 못했습니다. 연결되면 자동으로 다시 보냅니다.'}, gen); }
          catch (w) { ping(); return {ok: false, code: w.code === 'AUTH_CHANGED' ? 'AUTH_CHANGED' : 'STORAGE'}; }
          ping();
          return {ok: false, code: e.code || 'NETWORK', pending: true};
        }
        throw e;
      }
      await patch(member, id, {disputedAt: now(), disputePending: null, notice: '이의를 접수했습니다. 운영자가 살펴본 뒤 알려 드립니다.'}, gen);
      ping();
      return {ok: true};
    } catch (e) { return {ok: false, code: e.code || 'NETWORK'}; }
  }

  /* IPC 하나로 들어오는 동작. 인자는 각 함수가 다시 거른다 */
  async function act(a, action, args = {}) {
    const x = args && typeof args === 'object' ? args : {};
    switch (action) {
      case 'prepare': return prepareDraft(a);
      case 'submit': return submitRequest(a, x);
      case 'resume': return resumeRequest(a, x.requestId);
      case 'reconcile': return reconcilePending(a);
      case 'cancel': return cancelRequest(a, x.requestId);
      case 'delete': return deleteServerData(a, x.requestId);
      case 'fetch': return fetchFeedback(a, x.requestId);
      // null만 고름 지우기다. 빠진 값(undefined) · 숫자 · 객체를 null로 바꾸지 않는다(GC9 · CC4)
      case 'decide': return markFeedbackDecision(a, x.requestId, x.itemKey, x.decision);
      case 'suggest': return suggestApply(a, x.requestId, x.itemKey);
      case 'apply': return applyFeedback(a, x.requestId, x.itemKey, x.text);
      case 'rate': return rateFeedback(a, x.requestId, x.stars);
      case 'dispute': return disputeRequest(a, x.requestId, x.reason);
      default: return {ok: false, code: 'VALUE'};
    }
  }
  return {snapshot, act, prepareDraft, submitRequest, resumeRequest, reconcilePending, cancelRequest, deleteServerData, fetchFeedback, markFeedbackDecision, suggestApply, applyFeedback,
    rateFeedback, disputeRequest, accountChanged() { ping(); }, store};
}

const MENTOR_ACTIONS = Object.freeze(['prepare', 'submit', 'resume', 'reconcile', 'cancel', 'delete', 'fetch', 'decide', 'suggest', 'apply', 'rate', 'dispute']);
/* IPC 인자 거르기(main이 부른다). 정해진 낱말과 그 꼴의 값만 건너간다 */
function mentorArgs(action, args) {
  if (!MENTOR_ACTIONS.includes(action)) return null;
  const x = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
  const id = typeof x.requestId === 'string' && x.requestId.length <= 64 ? x.requestId : undefined;
  const key = typeof x.itemKey === 'string' ? x.itemKey.slice(0, 8) : '';
  const strList = (v, max, len) => (Array.isArray(v) ? v.filter(s => typeof s === 'string' && s.length <= len).slice(0, max) : []);
  // 결제 방식은 없으면 이용권, 이용권 · 카드 밖의 명시값(cash 등)은 몰래 바꾸지 않고 거절한다(null → main이 VALUE)
  if (action === 'submit' && x.paymentMode !== undefined && x.paymentMode !== 'ticket' && x.paymentMode !== 'card') return null;
  // null만 반영 거두기다. 문자열이 아니면 거절하고, 문자열은 줄끝을 맞춰 trim한 길이가 한도를 넘으면 자르지 않고 거절한다
  // 고름 지우기는 null만이다. 빠진 값 · 숫자 · 객체는 null로 바꾸지 않고 거절한다(GC9 · CC4)
  if (action === 'decide' && x.decision !== null && typeof x.decision !== 'string') return null;
  if (action === 'apply' && x.text !== null && (typeof x.text !== 'string' || x.text.replace(/\r\n?/g, '\n').trim().length > A.APPLY_TEXT_MAX)) return null;
  switch (action) {
    case 'prepare': case 'reconcile': return {};
    case 'submit': return {titleBase: typeof x.titleBase === 'string' ? x.titleBase.slice(0, 200) : '', perspectives: strList(x.perspectives, 4, 10),
      question: typeof x.question === 'string' ? x.question.slice(0, 1000) : '', extraMasks: strList(x.extraMasks, A.LIMITS.extraMasks, A.LIMITS.extraMask),
      unmask: strList(x.unmask, 200, 40), allowReassign: x.allowReassign !== false, agreed: x.agreed === true, consentHash: typeof x.consentHash === 'string' ? x.consentHash.slice(0, 64) : '',
      paymentMode: x.paymentMode === undefined ? 'ticket' : x.paymentMode};
    case 'decide': return {requestId: id, itemKey: key, decision: x.decision === null ? null : x.decision.slice(0, 12)};
    case 'suggest': return {requestId: id, itemKey: key};
    case 'apply': return {requestId: id, itemKey: key, text: x.text};
    case 'rate': return {requestId: id, stars: Number.isInteger(x.stars) ? x.stars : 0};
    case 'dispute': return {requestId: id, reason: typeof x.reason === 'string' ? x.reason.slice(0, 2000) : ''};
    default: return {requestId: id};
  }
}

module.exports = {createSolioMentor, createMentorStore, createMentorServer, mentorArgs, MENTOR_ACTIONS, STEP, FUNCTIONS};
