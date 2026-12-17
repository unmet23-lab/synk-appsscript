// SYNK LEVEL 앱 안 실전 모의의 약속(장 docs/오리진/판/261217-LIFE-level-in-app-full-mock.md).
// 웹 시험장의 앱 안 모드(틀, experiences/topik-mock)와 월드 틀(부모, experiences/synk-world-app)이 함께 쓴다. DOM과 저장소를 만지지 않는 순수 모듈이다.
//   1. 열쇠 이름: 계정 기록 열쇠, 이 기기 열쇠 머리와 그 아래 기기 사본 · 올릴 결과 열쇠.
//   2. 계정 기록 꼴 {v:1, rows, last}와 합치기(교환 · 결합 · 멱등). 꼴이 틀린 줄은 그 줄만 버린다.
//   3. 틀과 부모가 주고받는 말의 봉투와 이름(약속 판 1).

export const FULL_MOCK_KEY = 'synk.level.full-mock.v1';
export const FULL_MOCK_PROTOCOL = 1; // 틀과 부모의 약속 판
export const FULL_MOCK_RECORD_V = 1; // 계정 값의 판
export const FULL_MOCK_STATE_V = 1; // 웹 시험장 상태의 판(exam.mjs newSession의 v)
export const FULL_MOCK_ROWS = 12; // 계정에 남기는 끝난 회 줄 수
export const FULL_MOCK_LAST_BYTES = 12000; // last.state의 글 길이 상한(푸는 상태는 많아야 약 7KB)

// ── 1. 열쇠 이름 ──
// 이 기기 열쇠 머리: 계정 기록 열쇠 뒤에 계정 이름(encodeURIComponent)만 온다. 계정 이름 안의 「:」는 %3A가 되어 머리와 꼬리가 섞이지 않는다.
export const keyHead = accountId => {
  if (typeof accountId !== 'string' || !accountId || accountId.length > 200) throw new TypeError('계정 이름이 필요하다');
  return `${FULL_MOCK_KEY}:${encodeURIComponent(accountId)}`;
};
// 꼬리는 encodeURIComponent가 내는 글자와 %XX뿐이다. 계정 이름 200자(UTF-16)는 많아야 %XX 600개다(한글 한 자가 셋).
const HEAD = /^synk\.level\.full-mock\.v1:(?:[A-Za-z0-9\-_.!~*'()]|%[0-9A-F]{2}){1,600}$/;
export const isKeyHead = head => typeof head === 'string' && HEAD.test(head);
export const accountOfHead = head => {
  if (!isKeyHead(head)) return null;
  try { return decodeURIComponent(head.slice(FULL_MOCK_KEY.length + 1)); } catch { return null; } // %FF처럼 UTF-8이 아닌 꼬리
};
// 기기 사본(틀만 적고 부모는 읽기만 한다)과 그 창 자리 칸 · 잠금 이름. 웹 시험장의 손님 열쇠(synk.topikMock.v1…)와 겹치지 않는다.
export const runKey = head => `${head}:run`;
export const runOwnerKey = head => `${head}:run.owner`;
export const runLeftKey = head => `${head}:run.left`;
export const runLockName = head => `${head}:run`;
// 올릴 결과(부모만 적는다): 회마다 한 열쇠. 값 안에도 계정 이름을 싣는다.
export const resultKey = (head, run) => `${head}:result:${run}`;
export const resultPrefix = head => `${head}:result:`;

// 회 번호: 부모가 새 회를 열 때 만든다. 끝낸 때와 함께 줄의 순서를 정하는 데도 쓴다.
const RUN = /^[a-z0-9]{6,12}-[a-z0-9]{4,16}$/;
export const isRun = run => typeof run === 'string' && RUN.test(run);
export const newRun = (now = Date.now(), random = Math.random) => {
  const tail = Array.from({ length: 8 }, () => Math.floor(random() * 36).toString(36)).join('');
  return `${Math.max(0, Math.floor(now)).toString(36).padStart(6, '0')}-${tail}`;
};

// ── 2. 계정 기록 꼴과 합치기 ──
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const isTime = x => Number.isSafeInteger(x) && x >= 0;
const isCount = (x, max = 1000) => Number.isSafeInteger(x) && x >= 0 && x <= max;

// 정한 순서로 쓴 글: 열쇠를 사전순으로 늘어놓은 JSON. 같은 값이면 늘 같은 글이 나온다.
export function canon(value) {
  if (Array.isArray(value)) return `[${value.map(canon).join(',')}]`;
  if (isObject(value)) return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canon(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

// 영역 맞은 수: {correct, total}. 건너뛴 영역은 null.
const area = x => x === null || (isObject(x) && Object.keys(x).length === 2 && isCount(x.correct, 200) && isCount(x.total, 200) && x.correct <= x.total);
// 쓰기 스스로 매기기: {points, max, scored, total, at}. at은 마지막으로 바꾼 때다. 한 번도 매기지 않았으면 null이고,
// 매겼다가 모두 되돌려도 null로 돌아가지 않는다(scored 0, at은 되돌린 때). 그래야 되돌림도 늦은 점수로 남는다.
const writing = x => x === null || (isObject(x) && Object.keys(x).length === 5 && isCount(x.points, 1000) && isCount(x.max, 1000) && x.points <= x.max
  && isCount(x.scored, 20) && isCount(x.total, 20) && x.scored <= x.total && isTime(x.at));
const ROW_KEYS = ['run', 'endedAt', 'formHash', 'listening', 'reading', 'writing'];

/** 끝난 회 줄(약 200바이트): 회 번호, 끝낸 때, 문항 지문, 듣기와 읽기의 맞은 수와 문항 수, 쓰기 점수와 매긴 때. */
export function isRow(row) {
  return isObject(row) && Object.keys(row).length === ROW_KEYS.length && ROW_KEYS.every(key => Object.hasOwn(row, key))
    && isRun(row.run) && isTime(row.endedAt) && typeof row.formHash === 'string' && row.formHash.length > 0 && row.formHash.length <= 128
    && area(row.listening) && area(row.reading) && writing(row.writing);
}
export const makeRow = ({ run, endedAt, formHash, listening = null, reading = null, writing: w = null }) => ({ run, endedAt, formHash, listening, reading, writing: w });

// last: 가장 늦게 끝난 회의 줄과 결과 상태(쓰기 글 포함). 다른 기기에서 결과 다시 보기와 쓰기 매기기에 쓴다.
export function isLast(last) {
  if (!isObject(last) || Object.keys(last).length !== 2 || !isRow(last.row) || !isObject(last.state)) return false;
  const state = last.state;
  if (state.v !== FULL_MOCK_STATE_V || state.exam !== 'topik-ii' || state.stage !== 'result' || state.formHash !== last.row.formHash) return false;
  return canon(state).length <= FULL_MOCK_LAST_BYTES;
}

// 줄 견주기. 같은 회 번호의 두 줄: (끝낸 때, 맞은 수 칸의 글, 매긴 때, 점수 글, 줄 전체의 글) 순으로 늦은 쪽.
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const scoreText = row => canon(row.writing);
const correctText = row => canon([row.listening, row.reading]);
const scoredAt = row => row.writing?.at ?? -1;
function rowOrder(a, b) {
  return cmp(a.endedAt, b.endedAt) || cmp(correctText(a), correctText(b)) || cmp(scoredAt(a), scoredAt(b))
    || cmp(scoreText(a), scoreText(b)) || cmp(canon(a), canon(b));
}
// 남길 열두 줄의 차례: (끝낸 때, 회 번호) 순으로 늦은 줄부터.
const rankOrder = (a, b) => cmp(a.endedAt, b.endedAt) || cmp(a.run, b.run);
// last 견주기: (끝낸 때, 회 번호, 매긴 때, 점수 글, 전체의 글) 순으로 늦은 쪽.
function lastOrder(a, b) {
  return cmp(a.row.endedAt, b.row.endedAt) || cmp(a.row.run, b.row.run) || cmp(scoredAt(a.row), scoredAt(b.row))
    || cmp(scoreText(a.row), scoreText(b.row)) || cmp(canon(a), canon(b));
}

export const emptyRecord = () => ({ v: FULL_MOCK_RECORD_V, rows: [], last: null });

/**
 * 계정 글 하나를 읽는다. {ok:true, value} | {ok:false, reason:'newer'|'broken'}.
 * 판이 이 앱보다 크면 'newer'(합치지도 쓰지도 않는다). 꼴이 틀린 줄과 last는 그것만 버린다. null(값 없음)은 빈 기록이다.
 */
export function readRecord(text) {
  if (text === null || text === undefined) return { ok: true, value: emptyRecord() };
  let value;
  try { value = typeof text === 'string' ? JSON.parse(text) : text; } catch { return { ok: false, reason: 'broken' }; }
  if (!isObject(value) || !Number.isSafeInteger(value.v) || value.v < 1) return { ok: false, reason: 'broken' };
  if (value.v > FULL_MOCK_RECORD_V) return { ok: false, reason: 'newer' };
  const rows = Array.isArray(value.rows) ? value.rows.filter(isRow) : [];
  return { ok: true, value: normalize({ v: FULL_MOCK_RECORD_V, rows, last: isLast(value.last) ? value.last : null }) };
}

// 회 번호마다 늦은 줄 하나, 그중 늦은 열두 줄. 줄은 늦은 것부터 늘어놓는다(같은 값이면 늘 같은 글).
function normalize(record) {
  const byRun = new Map();
  for (const row of record.rows) { const had = byRun.get(row.run); if (!had || rowOrder(row, had) > 0) byRun.set(row.run, row); }
  const rows = [...byRun.values()].sort((a, b) => rankOrder(b, a)).slice(0, FULL_MOCK_ROWS);
  return { v: FULL_MOCK_RECORD_V, rows, last: record.last };
}

/** 두 기록을 합친다(둘 다 readRecord를 거친 값). 순서와 횟수에 상관없이 같은 값을 낸다. */
export function mergeRecords(a, b) {
  const last = !a.last ? b.last : !b.last ? a.last : lastOrder(a.last, b.last) >= 0 ? a.last : b.last;
  return normalize({ v: FULL_MOCK_RECORD_V, rows: [...a.rows, ...b.rows], last });
}

/** 올릴 결과 하나(그 회의 줄과 결과 상태)를 기록 꼴로. 그 회가 가장 늦게 끝난 회이면 last에도 든다. */
export function recordOfResult({ row, state }) {
  const last = { row, state };
  return normalize({ v: FULL_MOCK_RECORD_V, rows: isRow(row) ? [row] : [], last: isLast(last) ? last : null });
}

export const recordText = record => JSON.stringify(record);

/**
 * 계정에 그 회의 결과({row, state})가 확인되었는가: 이 결과를 다시 합쳐도 계정 값(readRecord를 거친 값)이 그대로다.
 * 그 회 번호의 줄이 같거나 늦은 점수로 들었고(계정 last가 그 회이면 last도), 아니면 그 회가 늦은 열두 줄에 밀려났다는 뜻이다.
 * 다시 올려도 바뀌는 것이 없을 때만 확인이므로, 올릴 결과를 지워도 잃는 것이 없고 꼴이 이상한 계정 값에서도 끝없이 다시 올리지 않는다.
 */
export function confirmedIn(record, result) {
  // 꼴이 아닌 줄은 기록에 들지 않아(빈 기록) 합쳐도 그대로다. 그것을 확인으로 보면 계정에 없는 회의 결과를 지울 수 있다.
  if (!isRow(result?.row)) return false;
  return canon(mergeRecords(record, recordOfResult(result))) === canon(record);
}

// ── 기기 사본 ──
// 웹 시험장 상태(exam.mjs serialize의 글)에 칸을 더한 것이다. 틀만 적고 부모는 읽기만 한다.
//   run: 회 번호(늘). 결과 단계에서는 endedAt(결과에 들어선 때), counts{listening, reading}(영역 맞은 수 {correct,total}, 건너뛴 영역 null),
//   writingScore(쓰기 스스로 매기기를 한 번이라도 바꿨으면 {points,max,scored,total,at}, 아니면 null)도 싣는다.
// 읽은 값: null(없음, 읽을 수 없음, 회 번호가 없음) · {unsupported:true, v}(이 앱보다 새 판, 지우지도 덮지도 않는다) ·
//   {run, v, stage, formHash, order, closed:[낸 영역], remainingMs(아직 안 낸 영역의 남은 시간 합), row(결과 단계면 그 회의 줄)}.
export function readRunCopy(text) {
  if (typeof text !== 'string' || !text) return null;
  let value;
  try { value = JSON.parse(text); } catch { return null; }
  if (!isObject(value) || !Number.isSafeInteger(value.v) || value.v < 1) return null;
  if (value.v > FULL_MOCK_STATE_V) return { unsupported: true, v: value.v };
  if (!isRun(value.run) || value.exam !== 'topik-ii' || typeof value.formHash !== 'string' || !Array.isArray(value.order) || !isObject(value.sections)) return null;
  const order = value.order.filter(id => AREAS.includes(id) && isObject(value.sections[id]));
  if (order.length !== value.order.length) return null;
  const closed = order.filter(id => value.sections[id].closed === true);
  const remainingMs = order.filter(id => value.sections[id].closed !== true)
    .reduce((sum, id) => sum + (Number.isFinite(value.sections[id].remainingMs) && value.sections[id].remainingMs > 0 ? value.sections[id].remainingMs : 0), 0);
  const stage = typeof value.stage === 'string' ? value.stage : '';
  return { run: value.run, v: value.v, stage, formHash: value.formHash, order, closed, remainingMs, row: stage === 'result' ? rowFromCopy(value) : null };
}

/** 결과 단계 기기 사본(이미 JSON.parse한 값)의 줄. 칸이 모자라면 null. */
export function rowFromCopy(copy) {
  if (!isObject(copy) || copy.stage !== 'result' || !isObject(copy.counts)) return null;
  const row = makeRow({ run: copy.run, endedAt: copy.endedAt, formHash: copy.formHash, listening: copy.counts.listening ?? null,
    reading: copy.counts.reading ?? null, writing: copy.writingScore ?? null });
  return isRow(row) ? row : null;
}

// ── 3. 틀과 부모의 말 ──
// 봉투: {synk:'level-full-mock', p:1, open:<열림 번호>, type, …}. 받는 쪽은 보낸 창(부모는 이 틀, 틀은 부모)과 출처(같은 출처)를 먼저 본다.
// 열림 번호는 init이 정한다. init 전에 가는 hello만 0을 싣고, 그 뒤의 모든 말은 init의 번호를 싣는다(다르면 버린다).
export const ENVELOPE = 'level-full-mock';
// 틀 → 부모
//   hello {stateV}: 모듈이 뜨자마자(init 전, open 0). 약속 판은 봉투의 p.
//   ready {paper:{exam,listening,writing,reading,formHash,broadcast}, copy:{run,stage,formHash,v}|null}: 시험지 준비. listening · writing · reading은
//     문항 수, broadcast는 듣기 방송 준비(broadcastReady). copy는 이 기기 사본의 회 번호와 단계(guide · section · result 등)와 지문과 판.
//   paperFailed · storageFailed{run} · unsupported{stateV} · mismatch{run}
//   section {run, section, closedBy, remainingMs}: 영역을 냈거나 시간이 다 되어 닫혔다(남은 영역의 시간 합). 계정에 쓰지 않는다.
//   done {run, row, state}: 결과에 들어섰다(그 회의 줄과 결과 상태). 결과 단계의 기기 사본을 다시 열면 다시 보낸다.
//   scored {run, row, state}: 쓰기 스스로 매기기를 바꿨다.
//   next {section}: 결과의 다음 단추(가장 약한 영역). restart {from:'top'|'result'} · resume: 누르면 부모가 정한다.
//   started {run}: 그 회의 시계가 처음 돌았다(회마다 한 번, 기기 사본에 보냄 표시). saved {ok}: save의 답.
//   changed {run}: start의 run(copy) · replace(new)나 discard의 run이 지금 사본의 회가 아니다(그사이 다른 창이 다른 회를 적었다).
//     지우거나 덮지 않았고 부모가 지금 사본으로 다시 정한다.
export const CHILD_TYPES = Object.freeze(['hello', 'ready', 'paperFailed', 'storageFailed', 'unsupported', 'mismatch', 'section', 'done', 'scored', 'next', 'restart', 'resume', 'started', 'saved', 'changed']);
// 부모 → 틀
//   init {head, lang}: 열쇠 머리와 화면 말. 열림 번호는 봉투의 open.
//   retryPaper · save · stop · discard {run}(지금 사본이 그 회의 풀던 회일 때만 지운다)
//   start {how:'copy'|'new'|'view', run?, view?:{row,state}, prev?:row|null, canNew:boolean, hasRun:boolean, replace?:run|null, areas?:[area]}
//     areas: 결과의 다음 단추가 지금 열 수 있는 영역(공개본은 쓰기 연습이 준비 중이면 writing을 뺀다). 없으면 셋 다로 본다.
//     replace(new만): 부모가 정할 때 본 사본의 회(없으면 null). 지금 사본이 다른 회면 덮지 않고 changed로 알린다.
//   sealed {run}: 그 회의 결과가 계정에 확인되었다(기기 사본을 지우고 더는 적지 않는다).
export const PARENT_TYPES = Object.freeze(['init', 'retryPaper', 'start', 'save', 'sealed', 'discard', 'stop']);
export const START_HOW = Object.freeze(['copy', 'new', 'view']);
export const AREAS = Object.freeze(['listening', 'reading', 'writing']);
/** start의 areas를 읽는다. 배열이 아니면(이 칸을 모르는 부모) 셋 다로 본다. */
export const nextAreas = value => (Array.isArray(value) ? AREAS.filter(area => value.includes(area)) : [...AREAS]);

export const envelope = (open, type, body = {}) => ({ ...body, synk: ENVELOPE, p: FULL_MOCK_PROTOCOL, open, type });
/** 받은 말이 이 약속의 봉투인가. types는 받는 쪽이 받을 이름들. */
export const isEnvelope = (data, types) => isObject(data) && data.synk === ENVELOPE && data.p === FULL_MOCK_PROTOCOL
  && Number.isSafeInteger(data.open) && data.open >= 0 && types.includes(data.type);
