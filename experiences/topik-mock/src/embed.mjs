// 앱 안 모드(?embed=level): SYNK LEVEL 앱의 월드 틀이 이 시험장을 같은 출처 틀로 띄울 때 틀 쪽이 지키는 약속
// (장 docs/오리진/판/261217-LIFE-level-in-app-full-mock.md 「만들 것」 2 · 3 · 6 · 8번).
// 말의 봉투와 이름, 열쇠 이름, 기기 사본의 줄은 부모와 함께 쓰는 약속 모듈(play-common/level-full-mock.mjs)을 그대로 쓴다.
// build.mjs가 그 모듈을 dist/vendor로 옮기고 아래 import 줄의 경로를 바꾼다.
// DOM이 없는 모듈이다. 화면과 시계와 소리는 app.mjs가 맡고, 여기서는 말을 거르고(createLink), 열쇠 머리로 이름을 짓고,
// 기기 사본을 어떻게 열지 정하고(planCopy), 결과 줄과 원고지 칸을 셈한다.
import {
  FULL_MOCK_STATE_V, isKeyHead, runKey, runOwnerKey, runLeftKey, runLockName, isRun, isRow, makeRow, rowFromCopy, readRunCopy,
  envelope, isEnvelope, PARENT_TYPES, START_HOW, AREAS, nextAreas,
} from '../../play-common/level-full-mock.mjs';
import { itemsOf, newSession, scoreSection, scoredSections, writingSelfScore, broadcastPlan, broadcastReady, remainingMs, restore } from './exam.mjs';
import { cellsOf } from './writing.mjs';

export { FULL_MOCK_STATE_V, isRun, isRow, makeRow, rowFromCopy, readRunCopy, runKey, START_HOW, AREAS, nextAreas };

// 이 모드는 TOPIK II 실전 하나만 연다.
export const EMBED_EXAM = 'topik-ii';
export const isEmbed = search => new URLSearchParams(String(search || '')).get('embed') === 'level';

// 열쇠 머리로 지은 저장 이름(exam.mjs의 recordBook · createSeat가 받는다). 기기 사본은 머리 하나에 한 열쇠다.
export const headNames = head => Object.freeze({
  record: () => runKey(head),
  owner: () => runOwnerKey(head),
  left: () => runLeftKey(head),
  lock: () => runLockName(head),
});

/**
 * 부모와의 말길. 보낸 창이 부모 창이고 출처가 지금 출처와 같으며 약속의 봉투인 말만 받는다.
 * init은 처음 한 번만 받고(열쇠 머리 꼴이 맞을 때만), 그 뒤로는 init의 열림 번호가 아닌 말과 두 번째 init을 버린다.
 * 보낼 때는 받는 출처를 지금 출처로 못 박는다. hello만 열림 번호 0을 싣고, 나머지는 init 전에는 보내지 않는다.
 */
export function createLink(win, { onInit = () => {}, onMessage = () => {} } = {}) {
  const parent = win.parent;
  const framed = Boolean(parent) && parent !== win;
  const origin = win.location.origin;
  let open = null, stopped = false;
  function post(type, body = {}) {
    if (stopped || !framed || (type !== 'hello' && open === null)) return false;
    try { parent.postMessage(envelope(type === 'hello' ? 0 : open, type, body), origin); return true; } catch { return false; }
  }
  function receive(event) {
    if (stopped || !framed || event.source !== parent || event.origin !== origin) return;
    const data = event.data;
    if (!isEnvelope(data, PARENT_TYPES)) return;
    if (open === null) {
      if (data.type !== 'init' || !isKeyHead(data.head)) return;
      open = data.open;
      onInit({ head: data.head, lang: data.lang });
      return;
    }
    if (data.type === 'init' || data.open !== open) return;
    onMessage(data);
  }
  win.addEventListener('message', receive);
  return {
    framed,
    post,
    get open() { return open; },
    stop() { stopped = true; win.removeEventListener('message', receive); },
  };
}

// ready에 싣는 시험지: 문항 수, 지문, 듣기 방송 준비.
export function paperOf(form) {
  const count = id => itemsOf(form, id).length;
  return { exam: form.exam, listening: count('listening'), writing: count('writing'), reading: count('reading'), formHash: form.formHash, broadcast: broadcastReady(broadcastPlan(form)) };
}

// ready에 싣는 이 기기 사본: 회 번호, 단계, 지문, 판. 이 앱보다 새 판이면 판만 싣는다.
export function copyBrief(text) {
  const copy = readRunCopy(text);
  if (!copy) return null;
  return copy.unsupported ? { run: null, stage: null, formHash: null, v: copy.v } : { run: copy.run, stage: copy.stage, formHash: copy.formHash, v: copy.v };
}

/**
 * start {how:'copy'}에서 기기 사본을 어떻게 열지 정한다. 사본은 읽기만 하고 지우지 않는다.
 *   none(사본이 없거나 다른 회) · unsupported{v}(이 앱보다 새 판) · mismatch{run}(시험지가 고쳐졌거나 이을 수 없는 사본) ·
 *   open{state}(풀던 회) · result{state, row, full}(결과 단계. full이 아니면 지금 시험지로 그릴 수 없어 적어 둔 맞은 수만 보인다).
 * 결과 단계인데 맞은 수가 비었으면(이 모드가 적은 사본은 늘 있다) 지금 시험지로 셈해 채우고 fixed로 알린다.
 */
export function planCopy(text, form, run, now = Date.now()) {
  const copy = readRunCopy(text);
  if (!copy) return { act: 'none' };
  if (copy.unsupported) return { act: 'unsupported', v: copy.v };
  if (isRun(run) && copy.run !== run) return { act: 'none' };
  const same = copy.formHash === form.formHash;
  if (copy.stage === 'result') {
    const found = same ? restore(text, form).state : null;
    if (found?.stage === 'result' && found.mode === 'real') {
      const row = rowFromCopy(found);
      if (row) return { act: 'result', state: found, row, full: true, fixed: false };
      const state = withResult(form, { ...found, counts: null }, now);
      return { act: 'result', state, row: rowFromCopy(state), full: true, fixed: true };
    }
    let value = null;
    try { value = JSON.parse(text); } catch { /* readRunCopy가 이미 읽었다 */ }
    const row = rowFromCopy(value);
    return row ? { act: 'result', state: value, row, full: false, fixed: false } : { act: 'mismatch', run: copy.run };
  }
  if (!same) return { act: 'mismatch', run: copy.run };
  // 지문은 같은데 이을 수 없는 사본(깨진 칸)도 지우지 않는다. 부모가 「새 회」나 「풀던 회 지우기」를 고르게 한다.
  const found = restore(text, form).state;
  if (!found || found.mode !== 'real' || found.stage === 'result') return { act: 'mismatch', run: copy.run };
  return { act: 'open', state: found };
}

// 새 회: 웹 시험장의 실전 전 영역 상태에 부모가 준 회 번호를 붙인다.
export const freshRun = (form, run, tabId) => ({ ...newSession(form, { mode: 'real', scope: 'all', tabId }), run });

// 영역 맞은 수: 점수를 매긴 영역(쓰기와 건너뛴 영역 빼고)만 {correct, total}, 나머지는 null.
export function areaCounts(form, state) {
  const scored = scoredSections(state);
  const of = id => {
    if (!scored.includes(id)) return null;
    const { correct, total } = scoreSection(form, state, id);
    return { correct, total };
  };
  return { listening: of('listening'), reading: of('reading') };
}

// 쓰기 스스로 매기기를 바꾼 때의 점수(writingSelfScore의 다 매긴 문항 합). 한 번 적으면 모두 되돌려도 null로 돌아가지 않는다.
export function writingScoreOf(form, state, at) {
  const { points, max, scored, total } = writingSelfScore(form, state);
  return { points, max, scored, total, at: Math.max(0, Math.floor(at)) };
}

// 결과에 들어선 회: 영역 맞은 수와 결과에 들어선 때를 상태에 함께 적는다(시험지가 바뀐 뒤에도 그 결과를 다시 보낼 수 있게).
export function withResult(form, state, at) {
  if (state.stage !== 'result' || (state.counts && typeof state.counts === 'object')) return state;
  return { ...state, counts: areaCounts(form, state), endedAt: Number.isSafeInteger(state.endedAt) ? state.endedAt : Math.max(0, Math.floor(at)), writingScore: state.writingScore ?? null };
}
export const withScore = (form, state, at) => ({ ...state, writingScore: writingScoreOf(form, state, at) });

// 결과 줄: 이 기기의 회는 사본에서, 결과 보기는 부모가 준 줄에 지금 쓰기 점수를 얹어서.
export function rowOf(state, viewRow = null) {
  if (viewRow) {
    const row = makeRow({ ...viewRow, writing: state?.writingScore ?? viewRow.writing });
    return isRow(row) ? row : viewRow;
  }
  return rowFromCopy(state);
}

// 영역을 낸 때 부모에게 알리는 남은 시간: 아직 안 낸 영역의 남은 시간 합.
export const leftMs = (state, now) => state.order.filter(id => !state.sections[id].closed).reduce((sum, id) => sum + Math.max(0, remainingMs(state.sections[id], now)), 0);

// 결과의 다음 단추가 잇는 영역: 맞힌 비율(쓰기는 다 매겼을 때의 점수 비율)이 가장 낮은 영역. 같으면 읽기, 듣기, 쓰기 순.
const TIE = ['reading', 'listening', 'writing'];
const areaRates = row => ({
  listening: row?.listening?.total ? row.listening.correct / row.listening.total : null,
  reading: row?.reading?.total ? row.reading.correct / row.reading.total : null,
  writing: row?.writing && row.writing.max > 0 && row.writing.scored === row.writing.total ? row.writing.points / row.writing.max : null,
});
// among: 고를 영역(기본 셋 다). 견줄 비율이 없으면 정한 차례(읽기, 듣기, 쓰기)에서 among의 첫 영역.
export function weakestArea(row, among = TIE) {
  const rate = areaRates(row);
  let best = null;
  for (const id of TIE) if (among.includes(id) && rate[id] !== null && (best === null || rate[id] < rate[best])) best = id;
  return best ?? TIE.find(id => among.includes(id)) ?? 'reading';
}
// 결과의 다음 단추. area는 가장 약한 영역(제목이 말한다), go는 앱이 지금 열 수 있는 영역(areas) 가운데 가장 약한 영역(단추가 연다).
// 공개본은 쓰기 연습이 준비 중이라 부모가 쓰기를 빼고 보낸다. 그때 쓰기가 가장 약하면 go는 읽기와 듣기 가운데 약한 쪽이다. 열 수 있는 영역이 없으면 null.
export function nextStep(row, areas = AREAS) {
  const area = weakestArea(row), ties = weakestTies(row);
  return { area, ties, go: areas.includes(area) ? area : areas.length ? weakestArea(row, areas) : null };
}
// 가장 낮은 비율을 함께 가진 영역 수(견줄 영역이 없으면 0). 둘 이상이면 결과는 그 영역이 가장 약하다고 말하지 않는다.
export function weakestTies(row) {
  const rate = areaRates(row), values = TIE.map(id => rate[id]).filter(value => value !== null);
  if (!values.length) return 0;
  const low = Math.min(...values);
  return values.filter(value => value === low).length;
}

// ── 원고지(이 모드만): 실제 답안지처럼 칸 수까지만 받는다. 51 · 52번은 빈칸마다 한 줄 60자, 53번 300칸, 54번 700칸. ──
export const BLANK_CAP = 60;
export const CELL_CAP = Object.freeze({ 53: 300, 54: 700 });
// 빈칸은 입력 칸의 maxlength(UTF-16 단위)와 같은 잣대로 센다. 글자(코드 포인트)는 쪼개지 않는다.
export const fitBlank = text => { let out = ''; for (const ch of String(text ?? '')) { if (out.length + ch.length > BLANK_CAP) break; out += ch; } return out; };
// 칸 안에 드는 가장 긴 앞부분(글자 단위). 늘 칸 안에 드는 값을 돌려준다.
export function fitCells(text, max) {
  const value = String(text ?? '');
  if (cellsOf(value) <= max) return value;
  const chars = Array.from(value);
  let low = 0, high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (cellsOf(chars.slice(0, mid).join('')) <= max) low = mid; else high = mid - 1;
  }
  return chars.slice(0, low).join('');
}
// 쓰던 글(prev)에 넣은 글이 칸을 넘으면 넣은 부분의 뒤쪽을 잘라 칸에 맞춘다. 앞뒤에 있던 글은 그대로 두고, 커서는 넣은 글 끝(UTF-16 자리)에 둔다.
// caret(넣은 뒤의 커서, UTF-16 자리)을 알면 커서 뒤를 그대로 남은 글로 본다. 앞뒤 맞추기만으로는 넣은 글이 뒤 글과 같은 글자로
// 시작할 때(…나무 앞에 나비) 넣은 자리를 뒤로 잡아 남은 칸에 넣은 글의 앞부분이 아닌 글자가 든다.
export function fitInsert(prev, next, max, caret = null) {
  const value = String(next ?? '');
  if (cellsOf(value) <= max) return { text: value, caret: null };
  const a = Array.from(String(prev ?? '')), b = Array.from(value);
  const at = Number.isSafeInteger(caret) && caret >= 0 && caret <= value.length ? Array.from(value.slice(0, caret)).length : -1;
  const kept = at >= 0 ? b.length - at : -1;
  let head = 0, tail = 0;
  if (kept >= 0 && kept <= a.length && b.slice(at).every((ch, i) => ch === a[a.length - kept + i])) {
    tail = kept;
    while (head < a.length - tail && head < at && a[head] === b[head]) head++;
  } else {
    while (head < a.length && head < b.length && a[head] === b[head]) head++;
    while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  }
  const before = b.slice(0, head), added = b.slice(head, b.length - tail), after = b.slice(b.length - tail);
  let low = 0, high = added.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (cellsOf([...before, ...added.slice(0, mid), ...after].join('')) <= max) low = mid; else high = mid - 1;
  }
  const text = [...before, ...added.slice(0, low), ...after].join('');
  if (cellsOf(text) > max) { const cut = fitCells(text, max); return { text: cut, caret: cut.length }; } // 쓰던 글부터 칸을 넘었다
  return { text, caret: [...before, ...added.slice(0, low)].join('').length };
}
export const capOf = item => (item.number <= 52 ? BLANK_CAP : CELL_CAP[item.number] ?? null);
export function capWriting(item, patch) {
  if (item.number <= 52) return Object.fromEntries(Object.entries(patch).map(([key, value]) => [key, fitBlank(value)]));
  const cap = CELL_CAP[item.number];
  return cap && typeof patch.text === 'string' ? { ...patch, text: fitCells(patch.text, cap) } : patch;
}

// 「처음부터 다시」를 보일 만한 회: 답을 적었거나 낸 영역이 있다(새로 연 회의 첫 안내에는 두지 않는다).
export const hasProgress = state => Boolean(state) && (Object.keys(state.answers || {}).length > 0 || Object.keys(state.writing || {}).length > 0
  || state.order.some(id => state.sections[id]?.closed));
