// 계정 기록부의 올리기 · 받기(단계 4 계획 §18-5-2 · §18-5-1 · 설계 §5-3) — 호스트가 저장소마다 하나 둔다. 손님은 쓰지 않는다.
//   나르개(transport)는 제품이 준다 — { post(events, since) → 답, get(since) → 답 }. 배열 하나 받는 함수꼴(옛 시험)은 post로만 받는다.
//   나르개(계정 클라이언트)는 { status, code, ids?, revision? }를 실은 오류를 던진다 — 갈래는 failureOf(계획 §18-5-2 표).
//   묶음은 건수(256)와 바이트(약 200KB) 둘로 자른다. 413은 반으로, 번호 없는 400류는 반씩 나눠 걸리는 사건을 가려 이 세션 동안
//   건너뛴다 — 버리지 않고(talk가 따라오면 저절로 간다) 그것에 기댄 사건도 함께(기록부 unsent의 skip — R12 · R13). 버리는 것은 서버가
//   번호를 짚었을 때뿐이다(409 EVENT_REVISION · EVENT_CONFLICT + ids). 사건 하나가 뒤 대기열을 막지 않는다.
//   GET과 POST는 한 줄(lane)로 선다 — 머리가 바뀌는 사이 늦은 답이 앞 답을 덮지 않게(B5). 둘 다 호스트의 차례(turn) 안에서 돈다.
//   체험 표시 앱(계정 잇기 설계 D7): 받는 문 'app-gen'을 연 서버에 보내는 묶음마다 post의 셋째 인자 { apps: { 앱: 세대 } }로 체험 표시
//   앱마다의 세대를 싣는다. 답의 apps({ 앱: { gen } })가 저장소의 차례보다 크면 요약을 받기 전에 그 앱만 비우고(기록부 catchUpApps), 답의 appRejected { ids, code }는 그
//   번호만 버린다(coach/record.mjs).
import { opensApps, TAGGED_APPS } from '../record/app.mjs';
import { APP_DOOR } from '../record/events.mjs';

export const UPLOAD_LIMIT = 256;
export const BATCH_BYTES = 200_000; // 서버 본문 상한 262,144의 약 4분의 3(봉투 · since 몫을 남긴다)
export const SIFT_CAP = 8; // 한 세션에 가려낸 사건이 이것을 넘으면 그 세션은 올리기를 쉰다(R13)
export const UPLOAD_DELAY_MS = 1500;
export const PULL_GAP_MS = 5 * 60_000; // 화면이 다시 보일 때의 GET은 5분에 한 번까지(B5)
export const PULL_RETRY_MS = 3_000; // 첫 받기가 차례에 밀렸을 때(다른 탭이 쥠) 다시 받기까지
// 이 문서에서 받기가 아직 안 됐는데 받기가 offline으로 끊겼을 때 다시 받기까지 — 받기만의 실패 수로 타고 300초에 머문다(설계 주인 11-16).
export const PULL_LADDER_MS = [5_000, 15_000, 60_000, 300_000];
export const WRITES_RETRY_MS = 300_000; // 쓰기 막힘(WRITES_DISABLED) 뒤 다시 보내 보기까지 — 물러서기의 마지막 간격과 같다
const BACKOFF_MS = [UPLOAD_DELAY_MS, 5_000, 15_000, 60_000, 300_000]; // 같은 실패는 물러서기
const AUTH_CODES = new Set(['AUTH_REQUIRED', 'AUTH_SESSION_MISSING', 'SESSION_REVOKED']);
const CODE = /^[A-Z][A-Z0-9_]{1,39}$/;

const codeOf = error =>
  typeof error?.code === 'string' && CODE.test(error.code) ? error.code : 'UPLOAD_FAILED';

// 상태 번호가 없는 실패 — 네트워크 · 시간 초과(계정 클라이언트의 NETWORK), 토큰 없음(AUTH_REQUIRED), 설정 없음(CONFIG).
function noStatus(error) {
  const code = typeof error?.code === 'string' ? error.code : '';
  if (AUTH_CODES.has(code)) return 'auth';
  return error?.retryable === false && code && code !== 'NETWORK' ? 'other' : 'offline';
}

// 서버 답의 갈래(계획 §18-5-2 표). method는 'post' · 'get'.
//   offline   네트워크 · 408 · 429 · 5xx — 물러서며 다시
//   too-large 413 — 묶음을 반으로
//   ids       409 EVENT_REVISION · EVENT_CONFLICT + ids — 그 번호만 버린다
//   sift      번호 없는 400류 · ids 없는 409 EVENT_CONFLICT(옛 talk) — 반씩 나눠 가려낸다
//   account   409 REVISION_CONFLICT · 403 LEARNING_DISABLED — 올리기 · 받기를 멈추고 셸이 계정을 다시 읽는다
//   writes    POST의 403 WRITES_DISABLED(옛 talk는 POST의 FEATURE_DISABLED) — 올리기만 멈춘다(스위치 꺼짐이 아니다)
//   switch    GET의 403 FEATURE_DISABLED — 그 계정의 서버 스위치 꺼짐
//   bad-since GET의 400류 — since 없이 한 번 다시(통째)
//   auth      401(토큰을 다시 받고도) — 셸의 인증 처리에 맡긴다
//   other     그 밖의 4xx — 올리기 · 받기를 멈추고 셸이 계정을 다시 읽는다
// 상태 번호 · 코드로 정해지는 갈래 — [POST의 갈래, GET의 갈래].
const BY_CODE = new Map([
  ['409 REVISION_CONFLICT', ['account', 'account']],
  ['403 LEARNING_DISABLED', ['account', 'account']],
  ['403 WRITES_DISABLED', ['writes', 'other']],
  ['403 FEATURE_DISABLED', ['writes', 'switch']],
]);

function postFailure(status, code, error) {
  if (status === 413) return 'too-large';
  const conflict = status === 409 && (code === 'EVENT_REVISION' || code === 'EVENT_CONFLICT');
  if (conflict && Array.isArray(error.ids) && error.ids.length) return 'ids';
  return status === 400 || conflict ? 'sift' : 'other';
}

export function failureOf(error, method) {
  const status = Number.isInteger(error?.status) ? error.status : 0;
  if (status === 0) return noStatus(error);
  if (status === 408 || status === 429 || status >= 500) return 'offline';
  if (status === 401) return 'auth';
  const code = typeof error?.code === 'string' ? error.code : '';
  const post = method === 'post';
  const known = BY_CODE.get(`${status} ${code}`);
  if (known) return known[post ? 0 : 1];
  if (post) return postFailure(status, code, error);
  return status === 400 ? 'bad-since' : 'other';
}

// post(events, since, extra?) — extra는 받는 문 'app-gen'을 연 서버에 보내는 묶음에 { apps }(계정 잇기 설계 D7 — 체험 표시 앱마다 그 앱
// 사건을 지은 세대)로 붙는다.
export function carrierOf(transport) {
  if (!transport) return { post: null, get: null };
  if (typeof transport === 'function') return { post: transport, get: null };
  return {
    post:
      typeof transport.post === 'function'
        ? (events, since, ...extra) => transport.post(events, since, ...extra)
        : null,
    get: typeof transport.get === 'function' ? since => transport.get(since) : null,
  };
}

const encoder = new TextEncoder();
export const eventBytes = event => encoder.encode(JSON.stringify(event)).length;

// 묶음 자르기 — 앞에서부터 건수와 바이트 둘 다 안에 드는 데까지(첫 사건은 늘 넣는다 — 너무 크면 413이 가려낸다).
export function cutBatch(events, { limit = UPLOAD_LIMIT, bytes = BATCH_BYTES } = {}) {
  const out = [];
  let total = 0;
  for (const event of events) {
    const size = eventBytes(event);
    if (out.length >= limit || (out.length && total + size > bytes)) break;
    out.push(event);
    total += size;
  }
  return out;
}

// 가려낸 사건의 계기 코드 — 서버 코드를 붙인다(예: REJECTED_INVALID_EVENTS).
const rejectedCode = error => {
  const code = `REJECTED_${codeOf(error)}`;
  return CODE.test(code) ? code : 'UPLOAD_REJECTED';
};

// trail(): 기록부 겉(coach/record.mjs) · carrier(): 지금 나르개(carrierOf — 셸이 바꿀 수 있다) · note: 계기 · tell: 같은 문서의 판들에 알림 ·
// announce: 다른 탭에 알림 · onAccount: 셸에 알림(판 · 동의 · 스위치 · 인증) · turn: 호스트의 차례(파생 기록을 쓰는 일 하나 동안).
export function createSync({
  trail,
  carrier,
  note,
  tell,
  announce,
  onAccount,
  writesRetryMs = WRITES_RETRY_MS,
  turn = (_job, work) => work(),
  now = () => Date.now(),
  // 간격을 재는 시계 — 서버 시각으로 고치지 않은 기기 시계(호스트가 준다). 받기 간격을 고친 시계(now)로 재면 첫 받기로 서버와의 차이가 설 때
  // 시계가 한 번에 움직여, 기기 시계가 앞선 기기에서는 앞선 만큼 + 5분 동안 화면 복귀 받기가 돌지 않았다(Fable 5.2 끝 판 둘째 넘친 #18).
  clock = now,
  // 받기 다시 하기의 시계(차례에 밀린 첫 받기 · 끊긴 받기의 다시 받기) — 시험이 가짜 시계를 넘긴다. 올리기의 시계는 그대로 전역이다.
  timers = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: id => clearTimeout(id) },
}) {
  const state = {
    closed: false,
    timer: null,
    lane: Promise.resolve(),
    uploading: null,
    pulling: null,
    sweeping: null, // 하루 한 번 치우기(A6)
    stopped: null, // 'account' · 'auth' · 'other' — 올리기 · 받기를 멈춘 까닭(사건 덧붙이기는 계속)
    writesOff: false, // 올리기만 멈춤(WRITES_DISABLED)
    writesTimer: null, // 쓰기 막힘을 풀고 다시 보내 볼 때
    switchOff: false, // 그 계정의 서버 스위치 꺼짐(GET 403 FEATURE_DISABLED)
    paused: false, // 이 세션에 가려낸 사건이 SIFT_CAP을 넘었다
    skipped: new Set(), // 이 세션에 건너뛸 번호(가려낸 사건)
    // 서버가 받기(GET) 답에 알린 받는 문(accepts — 미리 서울 기록 약속 개정안 5-2, 계정 잇기 설계 D7의 'app-gen'). 그 문이 없는 동안 체험
    // 표시 사건은 대기열에 둔 채 올리지 않는다(기록부 unsent의 올리기 문). 마지막 받기 답의 값을 따른다.
    accepts: [],
    failures: 0, // 이어진 offline 실패(물러서기)
    received: false, // 이번 바퀴에 서버의 답을 기록부에 받았다
    lastError: null, // 이번 바퀴를 멈춘 오류
    lastPull: Number.NEGATIVE_INFINITY,
    first: null, // 첫 받기의 결과 { ok, code? }
    firstWaiters: new Set(),
    // 이 문서에서 받기(GET)가 된 적 있음 — 받은 답을 기록부에 받은 뒤에만 서고, 뒤에 실패해도 거짓으로 돌아가지 않는다. 첫 받기가 실패로 적혀
    // first가 그대로여도 셸이 「기록이 다 왔다」를 읽는 자리다(status().pulled — 4-4a Fable 끝 판 F1 · 설계 주인 11-16 승인).
    pulled: false,
    pullMisses: 0, // 받기만의 이어진 offline 실패 — 올리기 성공으로 0이 되지 않는다(받기 다시 하기의 사다리 칸, 설계 주인 11-16)
    // 앞 받기가 offline으로 끊겼다 — 받기가 되거나 offline이 아닌 실패로 끝나면 내린다. 다시 온라인은 사다리 칸만 처음으로 되돌리고 이것은
    // 남긴다. 그래서 그때 부른 받기가 차례에 밀려도 첫 칸으로 다시 건다(GPT GA2 · Fable FA1).
    pullDropped: false,
    pullTimer: null, // 다시 받기의 사다리 — 끊긴 받기 · 차례에 밀린 다시 받기
    pullDue: null, // 건 다시 받기가 돌 때(clock)
    // 첫 받기가 차례에 밀렸을 때의 다시 받기(PULL_RETRY_MS) — 사다리와 따로 둔다. 멈춤(조건 5)은 이것을 지우지 않는다. 쓰기 막힘은 받기를
    // 막지 않는다(Fable FA3).
    firstTimer: null,
  };

  // 지금 보낼 대기열 — 이 세션에 건너뛸 것과 올리기 문(accepts)에 걸린 것을 뺀다.
  const queue = (limit, log = trail()) =>
    log.unsent(limit, state.skipped, { accepts: state.accepts });

  // GET · POST 한 줄 — 앞 일이 끝난 뒤에 다음 일을 시작한다(실패해도 줄은 이어진다).
  function inLane(work) {
    const run = state.lane.then(work, work);
    state.lane = run.catch(() => {});
    return run;
  }

  // 스위치가 꺼지면(GET 403 FEATURE_DISABLED) 올리기도 멈춘다 — 같은 403을 POST로 다시 받아 쓰기 문 닫힘으로 잘못 알리지 않게(카본 끝 판 D).
  const canPost = () =>
    !state.closed && !state.stopped && !state.writesOff && !state.switchOff && !state.paused;
  const canGet = () => !state.closed && !state.stopped && !state.switchOff;

  function stop(kind, error) {
    if (state.closed) return; // 닫힌 뒤 돌아온 실패는 셸에 알리지 않는다(카본 · GPT 끝 판 D)
    const code = codeOf(error);
    if (kind === 'writes') {
      state.writesOff = true;
      // 쓰기 막힘은 긴 간격으로 다시 보내 본다 — 문이 잠깐 닫혔다 열리면 같은 호스트가 다시 올린다(403이 또 오면 또 막힘 · 또 알림). 셸은
      // 알림마다 계정을 다시 읽어 learningSync가 거짓이면 기기 길로 닫는다(Fable 5.2 끝 판 넘친 #3 — 문서를 다시 열 때까지 올리지 않던 것).
      clearTimeout(state.writesTimer);
      state.writesTimer = setTimeout(() => {
        state.writesTimer = null;
        if (state.closed) return;
        state.writesOff = false;
        schedule();
      }, writesRetryMs);
      state.writesTimer?.unref?.();
    } else if (kind === 'switch') state.switchOff = true;
    else state.stopped = kind;
    if (kind !== 'auth' && kind !== 'switch') note('save', { ok: false, code });
    clearTimeout(state.timer);
    state.timer = null;
    clearPullRetry(); // 올리기 · 받기가 멈추면(stopped · writesOff · switchOff) 다시 받기도 그친다(설계 주인 11-16 조건 5)
    // 첫 받기의 차례 다시 받기(firstTimer)는 그대로 둔다 — 쓰기 막힘에도 받기는 되고, 다른 멈춤은 canGet이 막는다(Fable FA3).
    const revision = Number.isSafeInteger(error?.revision) ? error.revision : null;
    try {
      onAccount?.({ kind, code, status: error?.status ?? null, revision });
    } catch {
      // 셸의 알림이 던져도 기록부는 그대로다.
    }
    tell('account', { kind, code });
  }

  // 가려낸 사건 하나 — 이 세션 동안 건너뛴다(버리지 않음). 가려낸 것이 SIFT_CAP을 넘으면 이 세션은 쉰다.
  function isolate(event, error) {
    state.skipped.add(event.id);
    note('save', { ok: false, code: rejectedCode(error) });
    return state.skipped.size > SIFT_CAP ? 'paused' : 'ok';
  }

  // 받기 · 올리기 답의 apps(계정 잇기 설계 D7 「다른 기기」) — 그 앱의 서버 세대가 이 저장소의 차례보다 크면 요약을 받기 전에 그 세대까지 이
  // 앱만 비운다(비우기가 버린 요약 사본 대신 이 답의 요약을 받게).
  // 따라잡았으면 참이다.
  async function catchUp(answer) {
    if (!answer?.apps || typeof answer.apps !== 'object') return false;
    return ((await trail().catchUpApps?.(answer.apps)) ?? []).length > 0;
  }

  async function receive(answer) {
    if (state.closed) return; // 닫힌 뒤 돌아온 답은 받지 않는다 — 서버는 받았으니 다음에 같은 번호가 「받음」으로 돌아온다
    const caught = await catchUp(answer);
    await trail().receive(answer);
    state.received = true;
    // 따라잡기가 요약 사본을 버렸는데 이 답에 새 요약이 없으면 곧 받는다(보기가 「확인 중」에 머물지 않게 — 받기 줄은 이 회차 뒤에 선다).
    if (caught && !answer?.summary) void pull({ force: true });
  }

  async function split(events) {
    const half = Math.ceil(events.length / 2);
    const first = await send(events.slice(0, half));
    return first === 'ok' ? send(events.slice(half)) : first;
  }

  // 한 묶음을 보낸다 — 보낼 때마다 지금 대기열(건너뛸 것 · 기댄 것 뺌)과 맞춰 거른다(앞 조각에서 가려낸 사건의 자식이 뒤 조각에 있다).
  async function send(batch) {
    if (state.closed) return 'closed'; // 닫힌 뒤에는 가려내기 · 나머지 보내기를 잇지 않는다(카본 · GPT 끝 판 D)
    const allowed = new Set(queue(Number.POSITIVE_INFINITY).map(e => e.id));
    const events = batch.filter(event => allowed.has(event.id));
    if (!events.length) return 'ok';
    // 서버가 받는 문(app-gen)을 연 뒤에는 체험 표시 앱의 세대를 묶음마다 싣는다(계정 잇기 설계 D7) — 다르면 서버가 그 앱 사건만
    // appRejected로 돌려준다. 문을 열지 않은 서버에는 싣지 않는다(그 앱 사건도 보내지 않는다).
    const apps = opensApps(state.accepts) ? (trail().appsOf?.() ?? null) : null;
    let answer;
    try {
      answer = await carrier().post(events, trail().since(), ...(apps ? [{ apps }] : []));
    } catch (error) {
      if (state.closed) return 'closed';
      return refused(events, error);
    }
    await receive(answer);
    return 'ok';
  }

  // 반씩 나눠 가려낸다 — 하나만 남으면 그 사건을 이 세션 동안 건너뛴다.
  const sift = (events, error) => (events.length === 1 ? isolate(events[0], error) : split(events));

  // 서버가 번호를 짚은 사건만 버리고(받은 표지 기록의 dropped) 나머지를 다시 보낸다. 짚은 번호가 이 묶음에 없으면 가려내기로
  // (같은 묶음을 되풀이하지 않게).
  async function dropNamed(events, error) {
    const ids = new Set(error.ids);
    const gone = events.filter(event => ids.has(event.id)).map(event => event.id);
    if (!gone.length) return sift(events, error);
    await receive({ rejected: gone, rejectedCode: codeOf(error) });
    const rest = events.filter(event => !ids.has(event.id));
    return rest.length ? send(rest) : 'ok';
  }

  function refused(events, error) {
    const kind = failureOf(error, 'post');
    if (kind === 'too-large' || kind === 'sift') return sift(events, error);
    if (kind === 'ids') return dropNamed(events, error);
    state.lastError = error; // 멈춤 갈래(offline · account · writes · auth · other)는 settle이 이 오류로 셸에 알린다
    return kind;
  }

  // 올리기가 됐다 — 받기가 아직이면(첫 받기가 끊긴 뒤) 서버가 돌아온 것이니 다음 받기를 5초 뒤로 당긴다. 곧바로 받지 않는다 — 받기만 고장 난
  // 서버에 올리기 답마다 GET이 가지 않게(설계 주인 11-16 조건 4). 이미 건 받기가 더 이르면 그대로 둔다. 받는 중이면 그 받기의 답을 따른다.
  function pullSoonAfterUpload() {
    if (!state.pulled && state.pullDropped && !state.pulling)
      armPull({ delay: PULL_LADDER_MS[0], sooner: true });
  }

  function settle(outcome, sent) {
    if (state.closed || outcome === 'closed') return;
    if (state.received) {
      announce();
      tell('receive');
    }
    if (outcome === 'ok') {
      state.failures = 0;
      pullSoonAfterUpload();
      // 한 묶음 넘게 남았거나 올리는 사이에 쓴 것이 있으면 이어서 — 이번에 보낸 것만 남았으면 곧바로 다시 보내지 않는다(헛돌지 않게).
      if (queue(UPLOAD_LIMIT).some(event => !sent.has(event.id))) schedule();
      return;
    }
    if (outcome === 'offline') {
      state.failures += 1;
      tell('offline');
      schedule();
      return;
    }
    if (outcome === 'paused') {
      state.paused = true;
      note('save', { ok: false, code: 'UPLOAD_PAUSED' });
      tell('offline');
      return;
    }
    stop(outcome, state.lastError);
  }

  async function round() {
    state.received = false;
    state.lastError = null;
    try {
      await trail().refresh(); // 차례에 들자마자 꼬리부터 — 다른 탭이 방금 받은 표지를 보고 같은 사건을 또 보내지 않게
    } catch {
      note('save', { ok: false, code: 'REFRESH_FAILED' });
    }
    await trail().saved();
    const events = canPost() ? cutBatch(queue(UPLOAD_LIMIT)) : [];
    if (!events.length) return;
    const outcome = await send(events);
    settle(outcome, new Set(events.map(event => event.id)));
  }

  // 차례를 못 얻었다(TURN_BUSY) — 이번 바퀴를 쉬고 다음 바퀴에(실패로 세지 않는다, §18-5-1 R2). 못 얻는 일이 이어지면 차례가 스스로
  // 기다리지 않고 차례 없이 한다(turn.mjs).
  function busy(error, then = null) {
    if (error?.code !== 'TURN_BUSY') throw error;
    then?.();
    return null;
  }
  // 차례 밖의 오류(저장소 예외 — 다른 탭의 판 올림으로 연결이 닫힘 · 용량 등)는 계기에 남기고 거절을 새지 않게 한다(카본 끝 판 D).
  function broke(error, first = false) {
    if (state.closed) return null;
    const code =
      typeof error?.code === 'string' && CODE.test(error.code) ? error.code : 'SYNC_FAILED';
    note('save', { ok: false, code });
    if (first) {
      // 받은 답을 쓰다 난 예외(other)도 offline이 아니다 — 받기 다시 하기를 그친다(조건 2).
      endPullRetry();
      settleFirst({ ok: false, kind: 'other', code });
    }
    return null;
  }

  function upload() {
    if (!canPost() || !carrier().post) return state.uploading;
    if (state.uploading) return state.uploading;
    if (!queue(1).length) return null;
    state.uploading = inLane(() =>
      turn('upload', round).catch(error =>
        error?.code === 'TURN_BUSY' ? busy(error, schedule) : broke(error),
      ),
    ).finally(() => {
      state.uploading = null;
      sweep();
    });
    return state.uploading;
  }

  // 하루 한 번 치운다 — 서버 시각을 받은 뒤, 같은 줄에서 차례 안에(못 얻으면 다음에 — 차례 없이 하지 않는다, §18-5-5 A6).
  function sweep() {
    if (state.closed || state.sweeping || !trail()?.compactDue?.()) return;
    state.sweeping = inLane(() => turn('compact', () => trail().compact()))
      .catch(error =>
        error?.code === 'TURN_BUSY' ? null : note('save', { ok: false, code: 'COMPACT_FAILED' }),
      )
      .finally(() => {
        state.sweeping = null;
      });
  }

  // 쓰기 · 알림마다 부른다. 물러서는 중(failures > 0)에는 이미 건 기한을 미루지 않는다 — 걸린 기한이 새 기한보다 이르다. 부를 때마다 다시
  // 걸면 15초 · 60초 · 300초 간격보다 자주 답하는 동안 다시 보내기가 영영 밀렸다(Fable 5.2 끝 판 F2). 쓰기의 1.5초 모으기는 failures가 0일
  // 때만이다(다시 온라인 — online()이 failures를 0으로 두고 부르면 곧 보낸다).
  function schedule() {
    if (!canPost() || !carrier().post) return;
    if (state.failures > 0 && state.timer) return;
    clearTimeout(state.timer);
    const delay = BACKOFF_MS[Math.min(state.failures, BACKOFF_MS.length - 1)];
    state.timer = setTimeout(() => {
      state.timer = null;
      void upload();
    }, delay);
    state.timer?.unref?.();
  }

  function settleFirst(result) {
    if (state.first) return;
    state.first = result;
    for (const done of [...state.firstWaiters]) done(result);
    state.firstWaiters.clear();
  }

  // 받기 실패 — 닫힌 뒤 돌아온 실패는 getRound가 여기 오기 전에 거른다(닫을 때 첫 받기는 이미 CLOSED로 풀렸다).
  async function getFailed(kind, error) {
    if (kind === 'offline') {
      // 올리기 물러서기(failures)는 끊김 하나에 한 번만 올린다 — 같은 끊김을 사다리 · 화면 복귀로 다시 받다 또 끊긴 것까지 세면, GET만 끊기고
      // POST는 되는 동안 몇 분 만에 첫 쓰기의 올리기가 300초 뒤로 밀렸다(4-4b 끝 판 Fable F3 — 사다리 전에는 한 번이었다).
      if (!state.pullDropped) state.failures += 1;
      // 받기만의 실패 수 — 이 문서에서 받기가 아직이면 그 사다리로 다시 건다(설계 주인 11-16 — offline에서만, 다른 갈래는 멈추거나 셸이 맡는다).
      state.pullMisses += 1;
      state.pullDropped = true;
      if (!state.pulled) armPull();
    } else {
      // offline이 아닌 실패는 받기 다시 하기를 그친다. offline으로 끊긴 뒤 bad-since로 바뀌면 남은 타이머가 GET을 더 내고, 화면 복귀가 5분
      // 막이를 건너뛰며, 올리기 성공이 다시 걸었다(조건 2 · 4, GPT GA1 · 카본 A1).
      endPullRetry();
      if (kind === 'bad-since') note('save', { ok: false, code: codeOf(error) });
      else stop(kind, error);
    }
    settleFirst({ ok: false, kind, code: codeOf(error) });
    return null;
  }

  // 받기 한 번 — 기준(since)이 맞지 않으면 since 없이 한 번 다시(통째). 실패는 { error }로 돌려준다(닫힌 뒤면 다시 하지 않는다).
  async function fetchSummary(get) {
    try {
      return { answer: await get(trail().since()) };
    } catch (error) {
      if (state.closed || failureOf(error, 'get') !== 'bad-since') return { error };
    }
    try {
      return { answer: await get(null) };
    } catch (again) {
      return { error: again };
    }
  }

  // 받기 답의 받는 문(개정안 5-2 · 계정 잇기 설계 D7) — 글자만 든다. 체험 표시 앱마다의 서버 세대(apps의 { gen })가 함께 오지 않은 답에서는
  // 그 문을 열지 않는다 — 세대를 모르는 채 이 앱 사건을 올리지 않고 기기에 둔다(계정 잇기 설계 10절 한계 잣대 3, GPT 화면 GC6). 체험 표시
  // 사건의 문을 처음 알았으면 참이다.
  const knowsGens = apps =>
    apps != null &&
    typeof apps === 'object' &&
    TAGGED_APPS.every(app => {
      const gen = Object.hasOwn(apps, app) ? apps[app]?.gen : null;
      return Number.isSafeInteger(gen) && gen >= 0;
    });
  function takeAccepts(answer) {
    const had = opensApps(state.accepts);
    const fields = Array.isArray(answer?.accepts)
      ? answer.accepts.filter(field => typeof field === 'string')
      : [];
    state.accepts = knowsGens(answer?.apps) ? fields : fields.filter(field => field !== APP_DOOR);
    return !had && opensApps(state.accepts);
  }
  async function getRound() {
    const { answer, error } = await fetchSummary(carrier().get);
    if (state.closed) return null;
    if (error) return getFailed(failureOf(error, 'get'), error);
    await catchUp(answer);
    const before = trail().summary();
    await trail().receive({
      summary: answer?.summary ?? null,
      serverTime: answer?.serverTime ?? null,
    });
    // 받는 문(5-2) — 처음 알았으면 실패가 없었어도 곧 올리기를 다시 깨운다(대기열에 둔 체험 표시 사건이 간다).
    const wake = takeAccepts(answer);
    const backing = state.failures > 0;
    state.failures = 0;
    // 물러서는 중이었으면 걸린 긴 기한(60초 · 300초)을 버리고 곧 다시 보낸다 — 서버가 돌아온 것을 받기로 안 뒤에도 그 기한을 끝까지 기다려,
    // 판을 끝내고 화면만 다시 본 사람이 그 안에 탭을 닫으면 그 판이 다음 방문까지 서버에 없었다(Fable 5.2 끝 판 둘째 넘친 #17).
    if (backing || wake) {
      clearTimeout(state.timer);
      state.timer = null;
      schedule();
    }
    // 받기가 됐다 — 첫 받기의 된 답과 같은 자리에서만 선다(올리기 성공 · 시간 초과 · 받은 답을 쓰다 난 예외는 세우지 않는다, F1 조건 1).
    // 알림보다 먼저 세워, 알림을 받는 쪽이 그 자리에서 status()를 읽어도 참이다(GPT · 카본 엔진 묶음 GA1 · A1). 받기 다시 하기는 여기서 그친다.
    const newlyPulled = !state.pulled;
    state.pulled = true;
    endPullRetry();
    if (trail().summary() !== before) {
      announce();
      tell('receive');
    } else if (newlyPulled) tell('receive'); // 처음 된 받기는 요약이 그대로여도 한 번 알린다(F1 조건 2)
    settleFirst({ ok: true });
    return answer;
  }

  // 받기 다시 하기(설계 주인 11-16 — 4-4a 다시 검수 Fable P2). 이 문서에서 받기가 아직 안 됐을 때(pulled 거짓)만 쓴다. offline으로 끊긴 받기를
  // 받기만의 실패 수로 사다리(PULL_LADDER_MS)를 타며 다시 건다. pulled가 서거나, 닫히거나, 올리기 · 받기가 멈추면(stopped · writesOff ·
  // switchOff) 걸지 않고 건 것도 지운다. offline이 아닌 실패로 끝나면 그친다(endPullRetry). 받는 길(get)이 없는 나르개에서는 걸지 않는다
  // (손님은 이 모듈을 쓰지 않는다).
  const canRetryPull = () => !state.pulled && canGet() && !state.writesOff && !!carrier().get;
  function clearPullRetry() {
    timers.clearTimeout(state.pullTimer);
    state.pullTimer = null;
    state.pullDue = null;
  }
  function clearFirstRetry() {
    timers.clearTimeout(state.firstTimer);
    state.firstTimer = null;
  }
  // 받기 다시 하기를 그친다 — 받기가 됐거나 offline이 아닌 실패로 끝났다. 사다리 칸과 「앞 받기가 끊겼다」를 내리고, 사다리와 첫 받기의
  // 차례 다시 받기를 모두 지운다.
  function endPullRetry() {
    state.pullMisses = 0;
    state.pullDropped = false;
    clearPullRetry();
    clearFirstRetry();
  }
  // delay가 없으면 사다리의 지금 칸이다. sooner면 이미 건 받기가 그보다 이르면 두고, 늦으면 당긴다.
  function armPull({ delay = null, sooner = false } = {}) {
    if (!canRetryPull()) {
      clearPullRetry();
      return;
    }
    const wait =
      delay ?? PULL_LADDER_MS[Math.min(Math.max(state.pullMisses, 1), PULL_LADDER_MS.length) - 1];
    if (sooner && state.pullTimer && state.pullDue !== null && state.pullDue - clock() <= wait)
      return;
    timers.clearTimeout(state.pullTimer);
    state.pullDue = clock() + wait;
    state.pullTimer = timers.setTimeout(() => {
      state.pullTimer = null;
      state.pullDue = null;
      if (canRetryPull()) void pull({ force: true });
    }, wait);
    state.pullTimer?.unref?.();
  }

  // 요약 받기. force가 아니면 5분에 한 번까지(화면이 다시 보일 때). 받는 길(get)이 없는 나르개면 하지 않는다 — 셸이 나르개를 늦게
  // 걸면(틀이 연 호스트를 셸이 받을 때) first()가 그때 받는다.
  function pull({ force = false } = {}) {
    if (!canGet() || !carrier().get) return Promise.resolve(null);
    if (state.pulling) return state.pulling;
    // 간격이 음수면(고치지 않은 기기 시계가 문서가 열린 동안 뒤로 갔다 — 틀리게 앞서 있던 시계를 OS가 맞춤) 「5분 안」으로 치지 않고 받는다 —
    // 뒤로 간 만큼 + 5분 동안 화면 복귀 받기가 돌지 않았다(Fable 5.2 합친 끝 판 넘친 #17).
    const gap = clock() - state.lastPull;
    // 이 문서에서 받기가 아직 안 됐고 앞 받기가 offline으로 끊겼으면 5분 막이를 건너뛴다 — 화면이 다시 보이면 곧 받는다(설계 주인 11-16 (가)).
    const retrying = !state.pulled && state.pullDropped;
    if (!force && !retrying && gap >= 0 && gap < PULL_GAP_MS) return Promise.resolve(null);
    // 실제로 받으면 첫 받기의 차례 다시 받기(3초)를 지운다 — 이 받기가 또 차례에 밀리면 아래에서 다시 걸고, 끊기면 사다리가 맡는다. 남겨 두면
    // 다시 온라인이 부른 받기가 끊긴 뒤 3초 타이머가 사다리 첫 칸(5초)보다 먼저 받아, 또 끊기면 첫 칸을 건너뛰었다(4-4b 끝 판 GPT GC1).
    clearFirstRetry();
    const before = state.lastPull;
    state.lastPull = clock();
    // 차례를 못 얻어(다른 탭이 쥠) 받지 못했으면 받은 것으로 치지 않는다 — 첫 받기는 잠시 뒤 다시(카본 끝 판 D).
    const missedTurn = () => {
      state.lastPull = before;
      if (!state.first && !state.closed) {
        clearFirstRetry();
        state.firstTimer = timers.setTimeout(() => {
          state.firstTimer = null;
          void pull({ force: true });
        }, PULL_RETRY_MS);
        state.firstTimer?.unref?.();
      } else if (state.pullDropped) armPull(); // 다시 받기가 차례에 밀렸으면 같은 칸(다시 온라인 뒤면 첫 칸)으로 다시 건다
    };
    state.pulling = inLane(() =>
      turn('get', getRound).catch(error =>
        error?.code === 'TURN_BUSY' ? busy(error, missedTurn) : broke(error, true),
      ),
    ).finally(() => {
      state.pulling = null;
      sweep();
    });
    return state.pulling;
  }

  // 처음인 기기의 판 정하기가 기다리는 첫 받기의 결과 — 한도 안에서(계획 §18-5-5 G4). coach.ready는 이것을 기다리지 않는다.
  function firstPull(wait) {
    if (state.first) return Promise.resolve(state.first);
    return new Promise(resolve => {
      const done = result => {
        clearTimeout(timer);
        state.firstWaiters.delete(done);
        resolve(result);
      };
      const timer = setTimeout(
        () => done({ ok: false, kind: 'timeout', code: 'PULL_TIMEOUT' }),
        wait,
      );
      timer.unref?.();
      state.firstWaiters.add(done);
    });
  }

  return {
    upload,
    schedule,
    pull,
    firstPull,
    // 아직 한 번도 받으려 하지 않았으면 받는다(열 때 · 셸이 나르개를 건 때 — 셸의 코치가 여럿이어도 한 번).
    first: () =>
      state.lastPull === Number.NEGATIVE_INFINITY
        ? pull({ force: true })
        : (state.pulling ?? Promise.resolve(null)),
    // 다시 온라인 — 물러서기를 풀고 곧 올리고 받는다.
    online() {
      state.failures = 0;
      // 받기 다시 하기의 사다리도 처음으로 — 지금 받고, 또 끊기면 5초부터 다시 탄다(설계 주인 11-16 조건 4). 「앞 받기가 끊겼다」는
      // 남긴다 — 지금 받기가 차례에 밀려도 첫 칸(5초)으로 다시 걸고, 화면 복귀도 5분 막이를 건너뛴다(GPT GA2 · Fable FA1).
      state.pullMisses = 0;
      clearPullRetry();
      schedule();
      void pull({ force: true });
    },
    // 화면이 다시 보일 때 — 받기는 5분에 한 번까지. 이 문서에서 받기가 아직이고 앞 받기가 끊겼으면 곧 받는다(받는 중이면 그 받기를 같이 쓴다).
    visible() {
      void pull();
    },
    // 이 세션에 건너뛴 것을 뺀 대기열이 남았나 — 계정 비우기의 0 걸음(단계 4 계획 §22-4)이 다 올렸는지 본다. 서버가 받지 않아 이 세션에
    // 건너뛴 사건과 올리기 문에 걸린 사건(5-2)은 비우기와 상관없이 지금 서버에 가지 않으므로 세지 않는다.
    left: () => (trail() ? queue(1).length : 0),
    // 이 세션에 보낼 수 없는 사건의 수 — 서버가 받지 않아 건너뛴 사건과 그것에 기댄 자식, 올리기 문에 걸린 사건(서버가 'app'을 알리기 전의 체험
    // 표시 사건, 표시 없는 옛 몫 — 미리 서울 기록 약속 개정안 5-2)이다. 쉬는 세션(가려낸 것이 SIFT_CAP을 넘음)이면 남은 사건 모두다. 계정 비우기의
    // 0 걸음이 이 수를 알려 한 번 더 묻는다(4-5 Opus 대체 설계 검토 F4 · 설계 주인 11-18).
    held: () => {
      const log = trail();
      if (!log) return 0;
      const all = log.unsent(Number.POSITIVE_INFINITY).length;
      return state.paused ? all : all - queue(Number.POSITIVE_INFINITY, log).length;
    },
    status: () => ({
      stopped: state.stopped,
      writesOff: state.writesOff,
      switchOff: state.switchOff,
      paused: state.paused,
      skipped: state.skipped.size,
      failures: state.failures,
      pulled: state.pulled,
      // 받은 요약의 자리 { edition, gen, foldedUntil }(단계 4 계획 §21-22 — 학습일 답의 견주기). 손님과 동의를 끈 계정, 첫 받기 전은 null.
      received: trail()?.received?.() ?? null,
    }),
    close() {
      state.closed = true;
      clearTimeout(state.timer);
      clearTimeout(state.writesTimer);
      clearFirstRetry();
      clearPullRetry();
      settleFirst({ ok: false, kind: 'closed', code: 'CLOSED' });
    },
  };
}
