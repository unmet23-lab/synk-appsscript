// 기기의 기록부(설계 §5-4). 저장 포트에서 한 번 읽어 메모리에 올리고(load), 그 뒤 사건은 메모리에서 바로 쓰고 저장은 뒤에서 한다.
//   ① 저장이 끝난 사건만 근거다 — add()의 stored가 true가 된 뒤에야 보기에 얹힌다(§5-2 「저장된 답만 근거다」).
//      저장이 실패하면 계기(health)에 알리고, 그 계열은 이 판의 메모리 만남 표에만 남긴다(같은 판에서 다시 재지 않게 — 근거는 아님).
//   ② 받은 표지(ack)와 요약을 한 기록으로 덧붙인다 — 요약에 든 사건(받은 차례 ≤ 요약의 「어디까지 접었나」)만 얹을 목록에서 빠지므로
//      빠지는 답도 두 번 얹히는 답도 없다. 같은 판 묶음이면 줄 갱신 차례가 크거나 같은 요약만 쓴다(두 탭이 각자 덧붙여도).
//   ③ 얹기는 단계 2의 overlay(own.mjs가 입력을 만든다). 그 밖에 요약 값만 쓰는 때 — 서버가 시각을 누른 사건이 아직 요약에 안 들었을 때,
//      판 묶음(두뇌 · 색인)이 다른 요약, 요약을 아직 한 번도 못 받았을 때.
//   ④ 손님(동의 꺼진 계정 포함)은 기기가 원천이다 — 사건을 다 들고 같은 어댑터 · 근거 줄로 요약을 스스로 접는다.
// 기록 꼴(포트의 값): { kind: 'event', event, touches?, book? }(book — 손님 저장소의 이 앱 사건이 든 책 이름, 계정 잇기 설계 D5 · app.mjs)
//                    · { kind: 'ack', acks: [[id, seq]], clamped, dropped, summary?, offsetMs? }
//                    · { kind: 'local', summary, until }(손님이 스스로 접은 요약 — until = 그 요약에 든 마지막 포트 열쇠)
//                    · { kind: 'mark', mark, account?, revision?, until?, ids?, at }(손님 저장소의 경계 표지 — 단계 4 §18-5-3: 옮김 ·
//                      두기 · 로그아웃 · 있었음. 옮김 표지의 ids는 그때 실제로 옮긴 2판 번호(함께 간 2판 제외 포함) + 옛 POST로 실제로 보낸
//                      옛 꼴 번호 — move.mjs)
//                    · { kind: 'cleared', gen, at, legacy, carried }(비움 표지 — 단계 4 계획 §22-4. 손님 비우기와 계정 비우기의 넷째 걸음이
//                      저장소 안을 지울 때 같은 트랜잭션으로 쓴다. gen은 지우기 세대, legacy는 옛 로그의 바닥 { epoch, at }, carried는 옮긴 장부
//                      칸 { families, items, last }) · { kind: 'gen', gen }(열쇠 0의 머리 기록 — 포트가 막이에 읽는다, port.mjs)
//                    · { kind: 'apps', turns }(열쇠 -1의 앱 머리 기록 — 앱마다 비운 차례, port.mjs) · { kind: 'app-cleared', app, turn, at }
//                      (이 앱만 비우기의 비운 줄 — 미리 서울 기록 약속 개정안 5-2. 다른 탭은 꼬리에서 그것을 만나면 통째로 다시 읽는다)
//                    · { kind: 'app-mark', mark: 'moved', app, id, account, revision, gen, book, at }(이 앱 옮김 표지 — 계정 잇기 설계 D5. 그
//                      책의 사건은 그 계정 몫이라 손님 보기에 접지 않고 손님 비우기가 지우지 않는다. 다른 탭은 꼬리에서 새 표지를 만나면 통째로
//                      다시 읽는다)
//   치우기의 합친 표지는 swept: { at }를 싣는다 — 다른 탭은 꼬리에서 그것을 만나면 포트를 통째로 다시 읽는다(단계 4 §18-5-5 A6).
//   쓰기는 모두 포트의 막이 트랜잭션(swap)으로 한다 — 이 기록부가 읽은 지우기 세대가 저장소의 지금 세대가 아니면(다른 탭이 비웠으면) 쓰지 않고
//   통째로 다시 읽은 뒤 onCleared로 한 번 알린다(단계 4 계획 §22-4 「늦게 쓰는 탭의 막이」 · 「다른 탭의 은퇴 알림」). 꼬리에서 새 세대의
//   비움 표지를 만나도 같다.
//   파생 기록(손님 요약 · 치우기 · 옮기기)을 쓰는 일은 호스트의 차례(src/coach/turn.mjs) 안에서 한다 — 기록부가 스스로 차례를
//   청하는 곳은 차례 밖에서 시작된 손님 요약 저장 하나뿐이고(exclusive), 호스트가 「차례 안」으로 둔 동안에는 다시 청하지 않는다
//   (Web Locks는 다시 들어갈 수 없다 — 단계 4 §18-5-1 R1 · s8).
import { overlay } from '../fold/device.mjs';
import { deviceKey, EMPTY_INDEX } from './adapt.mjs';
import { carriedList } from './carry.mjs';
import { createClock } from './clock.mjs';
import {
  appOf,
  appRows,
  bookIn,
  bookIndex,
  bookKey,
  isAppMark,
  opensApps,
  rootApp,
  rowApp,
  TAGGED_APPS,
  uploadGate,
} from './app.mjs';
import { createEvent, EVENT_FORM, EVENT_TYPES, eventId, isId, parentOf } from './events.mjs';
import { foldLines } from './fold-local.mjs';
import { createGroupIndex } from './groups.mjs';
import { ownFoldEvents, touchesOf, WAIT } from './own.mjs';
import { genOf, turnOf, turnsOf } from './port.mjs';
import { foldEdition, ISSUED_KEEP_MS } from './server.mjs';
import {
  applyDelta,
  emptySummary,
  headOrder,
  packSummary,
  unpackSummary,
  viewOf,
} from './summary.mjs';

export const KEEP_MS = 2 * 86_400_000;
// 치우기는 하루 한 번(어느 탭이든 — 합친 표지의 swept.at으로 잰다, 단계 4 §18-3 · A6).
export const SWEEP_EVERY_MS = 86_400_000;
const GUEST_REFOLD = 64;

const randomTag = () =>
  Array.from(
    { length: 8 },
    () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)],
  ).join('');

const isCurrent = event => event.schema === EVENT_FORM.current;
const issuedRow = event => ({
  id: event.id,
  at: Date.parse(event.at),
  review: event.reason.tier === 1,
  units: [...event.reason.introduced],
});
const isIssued = event => event.type === EVENT_TYPES.presented && isCurrent(event);

function noteSave(health, ok, code) {
  if (health) health.note('save', ok ? { ok: true } : { ok: false, code });
}

// 판 하나의 결정과 마침(미리 서울 기록 약속 개정안 5-1, 아래 settleSet) — 사건들에서 그 판 번호의 처음 결정 { id, variant }과 그 판의 어느
// 결정에든 단 마침의 번호를 찾는다. 없으면 null. 결정이 여럿인 옛 기록(앞 판의 다시 쓰기)도 처음 결정을 잇고, 어느 결정에든 마침이 있으면 마친
// 판이다.
function setIn(events, experienceId, setId) {
  const decisions = new Map();
  for (const event of events) {
    const decided =
      event?.type === EVENT_TYPES.setDecided &&
      event.setId === setId &&
      event.experienceId === experienceId;
    if (decided && !decisions.has(event.id))
      decisions.set(event.id, { id: event.id, variant: event.variant });
  }
  const done = events.find(
    event => event?.type === EVENT_TYPES.setCompleted && decisions.has(event.decisionId),
  );
  return { decision: decisions.values().next().value ?? null, completion: done?.id ?? null };
}
const tailEvents = rows =>
  rows.filter(row => row.value?.kind === 'event' && row.value.event).map(row => row.value.event);

// 머리가 다르면(gen) 새 머리의 요약 — 차례를 견주지 않는다(단계 4 §18-5-4 D1 · D2, summary.mjs headOrder). 같은 머리 · 같은 판 묶음이면
// 갱신 차례가 큰 요약, 차례가 같으면 접은 자리가 같거나 앞선 요약만 — 늦게 붙은 옛 요약(같은 차례 · 덜 접힘)이 새 요약을 덮어
// 접은 자리 · 「낸 것」이 뒤로 가지 않게(GPT 끝 판 GC2). 판 묶음이 바뀌면 새 요약.
function newer(current, next) {
  if (!next) return false;
  if (!current) return true;
  const order = headOrder(next, current);
  if (order !== 0) return order > 0;
  return (
    current.edition !== next.edition ||
    next.lineSeq > current.lineSeq ||
    (next.lineSeq === current.lineSeq && next.foldedUntil >= current.foldedUntil)
  );
}

function createState(guest, now) {
  return {
    guest,
    held: new Map(), // id → { event, touches, key(포트 열쇠), position, book }
    away: new Map(), // 옮긴 책(이 앱 옮김 표지가 있는 책)의 사건 — held와 같은 꼴. 손님 보기 · 접기 · 고르기에 들지 않는다(계정 잇기 설계 D5)
    appMarks: [], // 이 앱 옮김 표지(포트 열쇠 자리)
    // 마지막으로 통째로 읽은 때 든 옮김 표지 수 — 손님 보기(held)가 그 표지의 책을 모두 뺀 수다. 꼬리에서 새 표지를 읽으면 다시 읽기 전까지 이
    // 수보다 많다. 손님 요약 사본은 이 수를 적고(marks), 읽은 표지보다 적게 적힌 사본은 옮긴 책의 사건이 섞였을 수 있어 다시 접는다.
    settledMarks: 0,
    movedBooks: new Set(), // 옮긴 책의 열쇠(app.mjs bookKey)
    books: new Map(), // 앱 → 이 탭의 지금 책 이름(코치가 준다 — 뿌리 사건이 지을 때 단다). 포트에서 읽은 값이 아니라 다시 읽어도 그대로다
    groups: null, // held의 묶음 색인(groups.mjs — createRecord가 단다)
    folding: null, // 손님 접기의 지난 접기(fold-local.mjs — 바뀐 묶음만 다시 접는다)
    acks: new Map(), // id → 서버 차례
    clamped: new Set(),
    dropped: new Set(),
    failed: new Map(), // 저장 실패한 답의 계열 → 시각(이 판의 메모리에만)
    families: new Map(), // 이 기록부가 만든 제시 번호 → 계열(제시 저장이 실패 · 진행 중이어도 계열을 안다)
    summary: null,
    summaryKey: 0, // 지금 요약을 담은 기록의 열쇠
    summaryRows: new Set(), // 요약만 담은 기록(kind 'summary') — 새 요약이 서면 앞 것은 지운다(Fable 끝 판 P1)
    local: null,
    localRows: new Set(), // 손님의 로컬 요약 기록 — 새 것이 서면 앞 것은 지운다
    lastKey: 0,
    readKey: 0, // 포트에서 읽은 데까지(내 덧붙이기로는 오르지 않는다 — 다른 탭이 먼저 쓴 기록을 건너뛰지 않게, Fable 끝 판 P2)
    readRound: 0, // 통째로 다시 읽은 차례 — 그 전에 시작한 꼬리 읽기의 답은 버린다(GC1 묶음 GPT GA2)
    unsaved: new Set(), // 이 기록부에서 저장에 실패한(또는 부모가 없어 쓰지 않은) 사건 번호
    inflight: new Map(), // 저장 중인 사건 번호 → 그 저장 약속(자식은 부모의 저장이 끝난 뒤 결과를 보고 쓴다)
    lastAttempt: new Map(), // 제시 번호 → 이 기록부가 만든 그 제시의 마지막 답 번호(뒤 답은 앞 답에 기대어 쓴다 — §18-4)
    made: new Map(), // 이 기록부가 만든 사건 번호 → { gen, app, turn }: 그 사건을 지은 때의 지우기 세대와 몫(체험 표시 게임)과 그 앱의 비운 차례(그 뒤 비운 세대의 자식은 쓰지 않는다)
    decisions: new Map(), // settleSet이 잡고 아직 맞추지 못한 판의 결정 번호 → { setId, at }(그 번호를 넘긴 다음 맞추기가 그 번호로 쓴다 — GA5). 갚을 마침의 번호는 두지 않는다
    turnDepth: 0, // 호스트가 쥔 차례 안(§18-5-1 R1) — 0보다 크면 기록부가 차례를 다시 청하지 않는다
    saving: null, // 손님 요약 저장(하나씩 — 저장하는 사이 새로 접힌 요약은 dirty로 한 번 더)
    dirty: false,
    resync: false, // 꼬리에서 다른 탭의 치운 표시를 만났다 — 포트를 통째로 다시 읽는다(A6)
    ownSweeps: new Set(), // 이 기록부가 쓴 치운 표시 기록의 열쇠
    sweptAt: 0, // 가장 늦은 치우기의 시각(서버 시각을 고친 기기 시각 — 포트에서 읽은 값)
    serverTimed: false, // 이 세션에 서버의 답에서 서버 시각을 받았다 — 치우기는 그 뒤에만(A6)
    marks: [], // 손님 저장소의 경계 표지(포트 열쇠 자리 — §18-5-3)
    // 지우기 세대(단계 4 계획 §22-4) — 이 기록부가 읽은 저장소의 세대(머리 기록 · 비움 표지에서). 쓰기는 이 세대를 막이로 건다. 줄지 않는다.
    gen: 0,
    turns: {}, // 앱마다 비운 차례(앱 머리 기록 — 통째로 읽을 때 그 값으로 새로 든다, 개정안 5-2)
    appNoticed: null, // 알린(onAppCleared) 앱 차례 — null이면 처음 읽은 차례라 알리지 않는다
    noticed: 0, // 셸에 알린(onCleared) 가장 큰 세대 — 처음 읽은 세대와 이 기록부가 스스로 비운 세대는 알리지 않는다
    cleared: null, // 가장 늦은 비움 표지 { gen, at, legacy, carried }
    clearedKey: 0,
    positions: 0,
    seqInMs: 0,
    lastMs: -1,
    clock: createClock({ now }),
  };
}

// 포트에서 읽어 세운 값만 비운다(치운 뒤 다시 읽기 — A6). 이 기록부가 만든 쓰기의 상태(저장 실패 · 저장 중 · 앞 답 · 계열 · 번호)와
// 시계 · 차례 · 서버 시각을 받았는지는 그대로 둔다.
function resetRead(state) {
  state.readRound += 1; // 이 차례 전에 시작한 꼬리 읽기는 낡았다(readTail)
  state.held = new Map();
  state.away = new Map();
  state.appMarks = [];
  state.movedBooks = new Set();
  state.groups.reset();
  state.acks = new Map();
  state.clamped = new Set();
  state.dropped = new Set();
  state.summary = null;
  state.summaryKey = 0;
  state.summaryRows = new Set();
  state.local = null;
  state.localRows = new Set();
  state.lastKey = 0;
  state.readKey = 0;
  state.positions = 0;
  state.sweptAt = 0;
  state.marks = [];
  state.cleared = null; // 세대(gen)는 줄지 않아 그대로 둔다
  state.clearedKey = 0;
  // 앱 차례는 다시 읽은 앱 머리 기록의 값으로 새로 든다 — 전체 비우기는 앱 머리 기록을 지키지만 옛 엔진 탭의 전체 비우기는 그것까지 지워
  // 차례가 0이 된다. 앞에서 알던 더 큰 차례를 남기면 그 뒤의 새 답이 영영 막힌다(개정안 5-2 — 제품은 바닥을 보고 to로 다시 올린다).
  // 머리 기록이 없으면 모두 0이다.
  state.turns = {};
}

// 든 사건(held · away)에서 번호로 — 옮긴 책의 사건도 부모 사슬 · 몫을 가를 때는 찾는다.
const itemOf = (state, id) => state.held.get(id) ?? state.away.get(id) ?? null;

// 사건 줄이 옮긴 책의 몫인가(계정 잇기 설계 D5) — 이 앱 옮김 표지가 없으면 늘 거짓이다.
function awayOf(state, value) {
  if (!state.movedBooks.size) return false;
  const find = id => itemOf(state, id);
  const app = rowApp(value, find);
  const book = app == null ? null : bookIn(value, find);
  return book != null && state.movedBooks.has(bookKey(app, book));
}

function takeEvent(state, value, key) {
  const held = state.held.get(value.event.id);
  if (held) {
    // 같은 번호가 두 열쇠에 섰다(차례 없이 겹쳐 옮긴 옛 기록 — R10에서 받아들인 것). 더 작은 열쇠(포트 차례)로 맞춰 어느 탭 · 새로 연
    // 기록부가 읽어도 같은 열쇠로 든다 — 표지가 두 열쇠 사이에 서면 탭마다 옮길 옛 꼴이 갈렸다(Fable 5.2 끝 판 넘친 #11). 자리는 그대로.
    if (key < held.key) held.key = key;
    state.groups.lowerKey(value.event.id, held.key);
    return;
  }
  const away = state.away.get(value.event.id);
  if (away) {
    if (key < away.key) away.key = key;
    return;
  }
  state.positions += 1;
  const item = {
    event: value.event,
    touches: value.touches ?? null,
    key,
    position: state.positions,
    book: typeof value.book === 'string' && value.book !== '' ? value.book : null,
    // 사슬이 끊긴 자손 줄에 사본 지우기가 적은 앱(app.mjs rowApp).
    app: TAGGED_APPS.includes(value.app) ? value.app : null,
  };
  state.clock.know(Date.parse(value.event.at));
  // 옮긴 책의 사건은 따로 든다 — 손님 보기 · 접기 · 고르기에 들지 않는다(그 계정의 몫).
  if (awayOf(state, value)) {
    state.away.set(value.event.id, item);
    return;
  }
  state.held.set(value.event.id, item);
  state.groups.add(entryOf(item), key);
}

function takeAck(state, value, key, now) {
  for (const [id, seq] of value.acks ?? []) state.acks.set(id, seq);
  for (const id of value.clamped ?? []) state.clamped.add(id);
  for (const id of value.dropped ?? []) state.dropped.add(id);
  if (Number.isFinite(value.offsetMs)) state.clock.sync(now() + value.offsetMs);
  const next = unpackSummary(value.summary);
  // 옛 꼴(11-11 앞 — 요약을 받은 표지에 함께 실었다)의 요약도 받는다. 그 기록 열쇠를 적어 두어 치우기가 그 ack를 지우기 전에
  // 요약을 따로 한 기록으로 옮겨 적는다(GPT 끝 판 GE3).
  if (newer(state.summary, next)) {
    state.summary = next;
    state.summaryKey = key;
  }
  if (state.summary) state.clock.know(state.summary.latestAt);
  if (value.swept) {
    state.sweptAt = Math.max(state.sweptAt, value.swept.at ?? 0);
    if (!state.ownSweeps.has(key)) state.resync = true;
  }
}

function takeSummary(state, value, key) {
  state.summaryRows.add(key);
  const next = unpackSummary(value.summary);
  if (newer(state.summary, next)) {
    state.summary = next;
    state.summaryKey = key;
  }
  if (state.summary) state.clock.know(state.summary.latestAt);
}

// 손님 요약 기록 — 판 묶음이 다른 것(다른 판 엔진의 탭이 쓴 것)은 받지도 지우지도 않는다. 보기의 바탕은 늘 내 판 묶음으로 접은
// 요약이다(§18-5-1 R3 — 없으면 refoldGuest가 그 자리에서 메모리로 접는다).
function takeLocal(state, value, key, edition) {
  // 지금 든 요약을 담은 기록을 꼬리에서 다시 읽었다(내가 쓴 요약) — 풀지도 바꾸지도 않는다(설계 ③ 덧붙임).
  if (state.local?.key === key) return;
  const summary = unpackSummary(value.summary);
  if (summary?.edition !== edition) return;
  state.localRows.add(key);
  // marks — 그 요약을 접을 때 뺀 옮김 표지 수(없으면 0 — 옛 사본 · 옛 엔진 탭이 쓴 사본).
  const marks = Number.isSafeInteger(value.marks) && value.marks > 0 ? value.marks : 0;
  if (!state.local || value.until >= state.local.until)
    state.local = { summary, until: value.until, key, marks };
}

// 옛 로그의 바닥 { epoch, at }(단계 4 계획 §22-4) — epoch을 모르면 null로 둔다. 꼴이 틀리면 바닥이 없는 것이다.
const floorOf = value =>
  value && typeof value === 'object' && Number.isFinite(value.at)
    ? { epoch: value.epoch ?? null, at: value.at }
    : null;
// 옮긴 장부 칸의 「처음 옮긴 칸」 한 줄(F6) — 꼴이 틀린 줄은 버린다.
const cellRow = row =>
  row &&
  typeof row === 'object' &&
  typeof row.skillId === 'string' &&
  Number.isSafeInteger(row.difficulty)
    ? {
        skillId: row.skillId,
        difficulty: row.difficulty,
        independent: Number.isSafeInteger(row.independent) ? row.independent : 0,
        correct: Number.isSafeInteger(row.correct) ? row.correct : 0,
        helped: Number.isSafeInteger(row.helped) ? row.helped : 0,
        lastAt: typeof row.lastAt === 'string' ? row.lastAt : null,
      }
    : null;
const carriedOfValue = value =>
  value && typeof value === 'object' && Array.isArray(value.families) && Array.isArray(value.items)
    ? {
        families: [...value.families],
        items: [...value.items],
        last: value.last ?? null,
        cells: Array.isArray(value.cells) ? value.cells.map(cellRow).filter(Boolean) : null,
      }
    : null;

// 비움 표지(단계 4 계획 §22-4). 세대가 지금 읽은 세대보다 크면 다른 탭이 비운 것이다 — 메모리 사본을 버리고 포트를 통째로 다시 읽는다(치운
// 표시와 같은 resync — 처음부터 통째로 읽는 load · reload는 읽은 뒤 이 표시를 내린다). 같은 세대의 뒤 표지는 바닥 · 옮긴 장부 칸을 고친
// 것이다(liftFloor) — 은퇴시키지 않고 표지만 새로 든다.
function takeCleared(state, value, key) {
  const gen = genOf(value);
  if (gen > state.gen) state.resync = true;
  state.gen = Math.max(state.gen, gen);
  if (
    state.cleared &&
    (gen < state.cleared.gen || (gen === state.cleared.gen && key < state.clearedKey))
  )
    return;
  state.cleared = {
    gen,
    at: Number.isFinite(value.at) ? value.at : null,
    legacy: floorOf(value.legacy),
    carried: carriedOfValue(value.carried),
  };
  state.clearedKey = key;
}

// 이 앱만 비우기의 비운 줄(개정안 5-2) — 아는 것보다 큰 차례면 다른 탭이 그 앱을 비운 것이다. 통째로 다시 읽어 지운 사건 · 요약을 버리고
// 앱 머리 기록의 차례를 새로 든다(세대는 그대로라 은퇴 알림은 없다).
function takeAppCleared(state, value) {
  if (typeof value.app !== 'string' || !Number.isSafeInteger(value.turn)) return;
  if (value.turn > turnOf(state.turns, value.app)) state.resync = true;
}

// 이 앱 옮김 표지(계정 잇기 설계 D5) — 열쇠로 한 번만. 처음 보는 책이면 그 책의 사건이 이미 손님 보기에 들었을 수 있다 — 통째로 다시 읽어
// 다시 가른다(다른 탭이 이 앱을 비운 줄을 읽었을 때와 같다). 통째로 읽는 load · reload는 사건보다 표지를 먼저 든다(preMarks).
function takeAppMark(state, value, key) {
  if (!isAppMark(value) || state.appMarks.some(mark => mark.key === key)) return;
  state.appMarks.push({ ...value, key });
  const book = bookKey(value.app, value.book);
  if (state.movedBooks.has(book)) return;
  state.movedBooks.add(book);
  state.resync = true;
}
// 통째로 읽을 때 — 사건보다 표지를 먼저 든다. 표지는 그 책의 사건 뒤에 덧붙으므로 차례대로 읽으면 그 책의 사건이 손님 보기에 먼저 든다.
function preMarks(state, rows) {
  for (const { key, value } of rows) if (isAppMark(value)) takeAppMark(state, value, key);
}

// 이 앱 옮김 표지의 바깥 꼴(열쇠 포함).
const markOf = mark => ({
  app: mark.app,
  id: mark.id,
  account: mark.account,
  revision: mark.revision,
  gen: mark.gen,
  book: mark.book,
  at: mark.at,
  key: mark.key,
});

function take(state, { key, value }, now, edition) {
  state.lastKey = Math.max(state.lastKey, key);
  if (value.kind === 'event') takeEvent(state, value, key);
  else if (value.kind === 'ack') takeAck(state, value, key, now);
  else if (value.kind === 'summary') takeSummary(state, value, key);
  else if (value.kind === 'local') takeLocal(state, value, key, edition);
  else if (value.kind === 'gen') state.gen = Math.max(state.gen, genOf(value));
  else if (value.kind === 'apps') state.turns = turnsOf(value);
  else if (value.kind === 'app-cleared') takeAppCleared(state, value);
  else if (value.kind === 'app-mark') takeAppMark(state, value, key);
  else if (value.kind === 'cleared') takeCleared(state, value, key);
  // 표지는 열쇠로 한 번만 — 내가 쓴 표지는 꼬리를 읽을 때 다시 온다(내 덧붙이기는 읽은 자리를 올리지 않는다).
  else if (value.kind === 'mark' && !state.marks.some(mark => mark.key === key))
    state.marks.push({ ...value, key });
}

const entryOf = item => ({
  event: item.event,
  key: isCurrent(item.event) ? item.event.id : deviceKey(item.position, item.event),
  atMs: Date.parse(item.event.at),
});

// 묶음 하나의 만남 · 장부 줄을 계열마다 모으고, 그 묶음의 머리가 2판 제시이면 만남(답)마다 그 판 번호를 적는다(기록부 meetRows — 예상 급수의
// 근거, 단계 4 계획 §21-23의 2). 옛 꼴 제시 · 장부 · 본인 말 묶음에는 판 번호가 없다. 그래서 제시 종류와 2판 여부(isCurrent) 검사는 지금 길에서
// 닿지 않는 막이다 — 옛 꼴 제시는 판 번호 칸을 싣지 않는다. 시험이 없으니, 옛 꼴 제시가 판 번호를 싣게 되면 시험과 변형을 함께 더한다(Fable 끝 판 F3).
const setOfSource = event =>
  event.type === EVENT_TYPES.presented && isCurrent(event) && typeof event.setId === 'string'
    ? event.setId
    : null;
function addMeetRows(group, rows, families, sets) {
  const setId = setOfSource(group.source.event);
  for (const row of rows) {
    if (row.kind !== 'meet' && row.kind !== 'carry') continue;
    if (!families.has(row.family)) families.set(row.family, []);
    families.get(row.family).push(row);
    if (row.kind === 'meet' && setId) sets.set(row.key, setId);
  }
}

function folded(state, id) {
  if (state.guest) return Boolean(state.local) && state.held.get(id)?.key <= state.local.until;
  const seq = state.acks.get(id);
  return seq !== undefined && state.summary != null && seq <= state.summary.foldedUntil;
}

const pendingIds = state =>
  new Set([...state.held.keys()].filter(id => !folded(state, id) && !state.dropped.has(id)));
const baseOf = state => (state.guest ? (state.local?.summary ?? null) : state.summary);

// 사건 번호의 순번 — 같은 밀리초 안에서 센다(번호는 만든 차례대로 커진다).
function nextId(state, atMs, tag) {
  state.seqInMs = atMs === state.lastMs ? state.seqInMs + 1 : 0;
  state.lastMs = atMs;
  return eventId(atMs, state.seqInMs, tag);
}

function remember(state, event) {
  if (event.type !== EVENT_TYPES.attempted && event.type !== EVENT_TYPES.helped) return;
  const family =
    state.held.get(event.presentationId)?.event.familyKey ??
    state.families.get(event.presentationId);
  if (family && !state.failed.has(family)) state.failed.set(family, Date.parse(event.at));
}

// 아직 요약에 안 든 내 사건 → overlay의 입력. 누른 사건이 아직 요약에 안 들었으면 요약 값만.
// 밀린 사건이 든 묶음만 색인으로 모은다(머리가 든 차례) — 어느 묶음에도 들지 않은 밀린 사건은 든 차례로 따로.
function ownOf(state, index) {
  const pending = pendingIds(state);
  if ([...pending].some(id => state.clamped.has(id))) return [WAIT];
  const groups = state.groups;
  const keys = new Set();
  const sources = new Set();
  const loose = [];
  for (const id of pending) {
    const entry = groups.entry(id);
    keys.add(entry.key);
    const of = groups.sourcesOf(id);
    if (!of) loose.push(entry);
    else for (const source of of) sources.add(source);
  }
  const ordered = [...sources].sort((a, b) => groups.seq(a) - groups.seq(b)).map(groups.get);
  return ownFoldEvents(ordered, loose, keys, {
    index,
    memo: id => state.held.get(id)?.touches ?? null,
    find: groups.entry,
  });
}

// 서버의 답에 실린 요약 — 얹을 수 없는 부분 답(null) · 늦은 옛 답 · 옛 머리의 답(지금 요약 그대로)이면 null(요약 기록을 새로 쓰지
// 않는다 — GPT 끝 판 GD1 · GD2, 단계 4 §18-5-4).
function nextSummary(state, summary) {
  const delta = summary ? applyDelta(state.summary, summary) : null;
  return delta && delta !== state.summary ? delta : null;
}

// 서버의 답 하나를 기록 꼴로 — 받은 표지와 요약은 한 번의 덧붙이기로(설계 §5-4). 요약은 따로 한 기록이라 다음 요약이 서면 지운다.
function answerValues({ accepted, clamped, rejected, serverTime, next }, now) {
  return [
    {
      kind: 'ack',
      acks: accepted.map(row => [row.id, row.seq]),
      clamped: [...clamped],
      dropped: [...rejected],
      ...(Number.isFinite(serverTime) ? { offsetMs: serverTime - now() } : {}),
    },
    ...(next ? [{ kind: 'summary', summary: packSummary(next) }] : []),
  ];
}

// 치울 사건 — 이틀 지났고 서버가 접었고, 남길 묶음에 들지 않은 것. 기기는 묶음 통째로 다시 지어 얹으므로(어댑터) 남길 것은 묶음
// 단위다: 답이 안 달린 제시의 묶음, 아직 안 접힌 사건이 하나라도 든 묶음은 전부 남긴다(아르곤 끝 판 D1). 묶음 밖 사건(머리가
// 기기에 없는 자식 · 제외)은 얹을 사건의 부모만 남긴다.
function keptIds(state, pending) {
  const keep = new Set();
  for (const group of state.groups.all().values()) {
    const members = [group.source, ...group.children, ...group.exclusions].map(e => e.event.id);
    // 서버가 버린 제시에는 답이 달려도 서버가 받지 않는다 — 답을 기다리며 남기지 않는다(Fable 5.2 끝 판 넘친 #12).
    const open =
      group.source.event.type === EVENT_TYPES.presented &&
      !state.dropped.has(group.source.event.id) &&
      !group.children.some(child => child.event.type === EVENT_TYPES.attempted);
    if (open || members.some(id => pending.has(id))) for (const id of members) keep.add(id);
  }
  for (const id of pending) {
    const event = state.held.get(id).event;
    keep.add(event.presentationId ?? event.targetId);
  }
  return keep;
}

// 서버가 번호를 짚어 버린 사건(dropped)은 받은 표지가 없어 접힌 적이 없다 — 접힌 것과 같이 친다. 아니면 영영 남아 보기 · 대기열 ·
// 묶음 짓기에 계속 실렸다(Fable 5.2 끝 판 넘친 #12).
function staleIds(state, floor) {
  const keep = keptIds(state, pendingIds(state));
  return [...state.held.keys()].filter(
    id =>
      (folded(state, id) || state.dropped.has(id)) &&
      Date.parse(state.held.get(id).event.at) < floor &&
      !keep.has(id),
  );
}

// ── 손님 → 계정 옮기기의 경계(단계 4 계획 §18-5-3 — R5 · R6 · R11) ──
// 표지 꼴: moved(account · revision · until) · kept(account · until) · logout · visited(account).
// 열쇠 경계(Z) — Z 자신의 옮김 · 두기 표지는 until(고른 스냅숏의 읽은 자리 — 고른 뒤 표지 사이에 낀 손님 사건이 다음에 Z에게 물리게),
// 남의 표지 · 로그아웃 표지는 표지 열쇠 그대로(그 틈의 사건이 누구 것인지 모른다). Z 자신의 「있었음」은 빼고 가장 큰 것.
const MARKS = new Set(['moved', 'kept', 'logout', 'visited']);
function edgeOf(mark, account) {
  if (mark.mark === 'logout' || mark.account !== account) return mark.key;
  if (mark.mark === 'visited') return 0;
  return Number.isFinite(mark.until) ? mark.until : mark.key;
}
export const keyEdge = (marks, account) =>
  marks.reduce((edge, mark) => Math.max(edge, edgeOf(mark, account)), 0);

// Z가 이 판(revision)으로 실제로 옮겨 간 번호 — 옮김 표지의 ids(실제로 옮긴 2판 번호(함께 간 2판 제외 포함) + 옛 POST로 실제로 보낸 옛 꼴
// 번호). 경계 뒤에 덧붙은 자식 · 제외가 그 안의 사건을 겨누면 함께
// 옮긴다(R11 — 옮긴 뒤 다른 탭이 이어 낸 답, 그 뒤의 제외). 숫자 상한(until)으로 재면 그 자리 안이지만 옮기지 않은 사건(로그아웃 ·
// 남의 표지 앞 · 두기 · 옛 판)을 겨눈 제외까지 Z에게 갔고, 옮긴 부모 뒤에 달린 답은 아예 가지 않았다(GPT 끝 판 GE1 · 카본 E1).
// 판이 오르면(비움) 앞 판에 옮긴 것은 서버에 없으니 세지 않는다. ids 없는 옛 표지(리허설 저장소)는 아무것도 따라가지 않는다.
const movedIds = (marks, account, revision) =>
  new Set(
    marks
      .filter(
        mark => mark.mark === 'moved' && mark.account === account && mark.revision === revision,
      )
      .flatMap(mark => (Array.isArray(mark.ids) ? mark.ids : [])),
  );

// 묶음의 머리 — 제시 · 본인 말 · 판 결정 · 장부. 자식(전달 · 도움 · 답 · 마침 · 응답 · 제외)은 부모를 따라간다.
const isHead = event => parentOf(event) == null;

// 그 계정의 옮김 표지의 번호 — 넷째 걸음이 비우는 트랜잭션에서 읽은 줄로 센다(4-5 코드 검수 GPT GB1). before(그 비우기가 올린 새 판)를 주면
// 그보다 앞선 판의 표지와 판이 없는 옛 표지만 센다 — 서버는 그 판 앞의 기록만 지웠으니, 비운 뒤 그 계정으로 새로 옮긴 사건과 그 자식은 둔다(4-5 Opus
// 대체 설계 검토 F5). 주지 않으면 판과 상관없이 모두다.
const movedIn = (rows, account, before = null) =>
  new Set(
    rows.flatMap(({ value }) =>
      value.kind === 'mark' &&
      value.mark === 'moved' &&
      value.account === account &&
      Array.isArray(value.ids) &&
      (before == null || !Number.isSafeInteger(value.revision) || value.revision < before)
        ? value.ids
        : [],
    ),
  );

// 읽은 줄의 마지막 비움 표지(takeCleared와 같은 차례 — 세대가 크고, 같은 세대면 뒤 열쇠)의 바닥과 옮긴 장부 칸. 없으면 null.
function lastClearedIn(rows) {
  let last = null;
  for (const { key, value } of rows) {
    if (value.kind !== 'cleared') continue;
    const gen = genOf(value);
    if (last && (gen < last.gen || (gen === last.gen && key < last.key))) continue;
    last = { gen, key, legacy: floorOf(value.legacy), carried: carriedOfValue(value.carried) };
  }
  return last;
}

// 계정 비우기의 넷째 걸음이 지울 기록(단계 4 계획 §22-4) — 포트를 통째로 읽은 줄(rows)에서 옮김 표지의 번호(gone)와 그것에 기댄 사건(부모 사슬
// — 부모는 늘 앞 열쇠라 한 번 훑기로 다 걸린다), 손님 요약 사본. 같은 번호가 두 열쇠에 선 옛 기록(R10)도 빠짐없이 걸린다. { drop: 열쇠들,
// events: 지울 사건들 }.
function movedRows(rows, gone) {
  const drop = [];
  const events = [];
  for (const { key, value } of rows) {
    if (value.kind === 'local') drop.push(key);
    if (value.kind !== 'event') continue;
    if (!gone.has(value.event.id) && !gone.has(parentOf(value.event))) continue;
    gone.add(value.event.id);
    drop.push(key);
    events.push(value.event);
  }
  return { drop, events };
}

// 제시의 자식 — 전달 · 도움 · 답. 같은 제시의 자식은 차례가 뜻을 가진다: 뒤 답은 앞 답에 기대고(§18-4 시도 번호), 답의 판정은 그 앞의
// 도움 · 전달에 기댄다(adapt.mjs — 첫 답 앞의 도움이 있어야 도움 받은 답, 소리 상태는 전달에서). 그래서 열쇠 차례의 앞머리로만 옮기고
// 보낸다(설계 주인 11-13 — 카본 다시 A1 ② · GPT 다시 GA1 · GA3 · GA4).
const PRESENTATION_CHILDREN = new Set([
  EVENT_TYPES.delivery,
  EVENT_TYPES.helped,
  EVENT_TYPES.attempted,
]);
const ofPresentation = event => PRESENTATION_CHILDREN.has(event.type);

// 2판 사건 고르기 — 머리가 열쇠 경계 뒤이고 그 시각이 남이 다녀간 기준 시각(others) 뒤인 묶음. 장부는 기준 시각(all — 자기 결정 포함)이
// 0일 때만(장부에는 든 일이 언제 것인지 가릴 재료가 없다 — 결정 2의 보수 쪽). 자식 · 제외는 이번에 고른 부모를 따라가고, 열쇠 경계
// 뒤에 덧붙은 것은 부모를 Z가 이 판으로 이미 옮겨 갔으면(moved — 옮김 표지의 ids) 머리와 같이 남이 다녀간 기준 시각 뒤일 때만 따라간다
// (Z가 옮긴 뒤 남 · 기기 길 계정이 탭에 남은 제시에 낸 답이 Z로 가지 않게 — 카본 다시 A1 ①). 막힌 제시(stalled — 이번에 고르지 않았고
// 앞서 옮기지도 않은 전달 · 도움 · 답이 있는 제시)는 거기서 멈추고 그 뒤 전달 · 도움 · 답은 고르지 않는다 — 1번 답 없이 2번만 가면 서버가
// 차례(EVENT_LINK)로 영구히 버리고, 경계 앞에 남은 도움 없이 그 뒤 답만 가면 계정에서 답을 보고 낸 답이 혼자 맞힌 답이 된다(근거를
// 부풀린다 — GD1과 같은 까닭). 제외는 겨눈 것(이번에 고른 것 · ids에 든 것)만 따라가고 막힘을 걸지 않는다.
function takes(item, picked, { edge, moved, others, all }, stalled) {
  const { event } = item;
  if (isHead(event))
    return (
      item.key > edge &&
      Date.parse(event.at) > others &&
      (event.type !== EVENT_TYPES.carried || all === 0)
    );
  if (ofPresentation(event) && stalled.has(event.presentationId)) return false;
  const parent = parentOf(event);
  return (
    picked.has(parent) || (item.key > edge && Date.parse(event.at) > others && moved.has(parent))
  );
}
// 대기열에서 건너뛸 사건인가(unsent) — 건너뛸 번호 자신 · 그것에 기댄 자식(부모 사슬), 자식 하나가 건너뛰어진 제시의 뒤 전달 · 도움 ·
// 답(고르기와 같은 앞머리 규칙 — 건너뛴 도움이 못 올라가는 동안 답만 올라가면 서버 요약에 혼자 맞힌 답으로 굳는다). 건너뛰면 그 번호를
// 막힌 것에 더한다(자손이 따라 걸린다). 덜 보내는 쪽이고 버리지 않는다.
function skipped(event, blocked, stalled) {
  const child = ofPresentation(event);
  const leans =
    blocked.has(event.id) ||
    blocked.has(parentOf(event)) ||
    (child && stalled.has(event.presentationId));
  if (!leans) return false;
  blocked.add(event.id);
  if (child) stalled.add(event.presentationId);
  return true;
}

function pickCurrent(items, rule) {
  const picked = new Set();
  const stalled = new Set();
  return items.filter(item => {
    const { event } = item;
    if (!takes(item, picked, rule, stalled)) {
      // 고르지 않은 제시의 자식이 앞서 옮겨 간 것도 아니면 그 제시는 거기서 멈춘다 — 뒤 자식은 앞 자식에 기댄다.
      if (ofPresentation(event) && !rule.moved.has(event.id)) stalled.add(event.presentationId);
      return false;
    }
    picked.add(event.id);
    return true;
  });
}

// 이 앱만 비우기가 버리는 사본(계정 잇기 설계 5-A13) — 접힌 요약(손님 저장소는 local, 계정 저장소는 서버 요약 줄 summary)과 그 앱의 앞
// 비움 표지의 열쇠.
const staleCopies = (rows, app, copy) =>
  rows
    .filter(
      ({ value }) => value?.kind === copy || (value?.kind === 'app-cleared' && value.app === app),
    )
    .map(row => row.key);
// 옛 꼴 받은 표지에 실린 서버 요약을 벗긴 값(같은 열쇠로 제자리 바꾸기 — 계정 저장소의 이 앱만 비우기).
const acksWithoutSummary = rows =>
  rows
    .filter(({ value }) => value?.kind === 'ack' && value.summary != null)
    .map(({ key, value }) => ({
      key,
      value: Object.fromEntries(Object.entries(value).filter(([k]) => k !== 'summary')),
    }));

// 이 앱만 비우기의 계획(port swap의 plan) — 고른 차례와 지운 사건 수를 out { turn, dropped }에 적는다. 손님 저장소는 옮긴 책(그 계정의
// 몫)을 남긴다(계정 잇기 설계 5절 「비우기 둘」).
function appClearPlan({ app, guest, at, out }) {
  return (rows, next, current) => {
    if (next <= current) {
      out.turn = current; // 이미 그만큼 비웠다 — 지우지 않고 지금 자리로 답한다
      return null;
    }
    out.turn = next;
    const books = guest ? bookIndex(rows) : null;
    const { drop, events } = appRows(rows, app, books?.away ?? null);
    out.dropped = new Set(events.map(event => event.id)).size;
    const stale = staleCopies(rows, app, guest ? 'local' : 'summary');
    return {
      remove: [...new Set([...drop, ...stale])],
      put: guest ? [] : acksWithoutSummary(rows),
      append: [{ kind: 'app-cleared', app, turn: next, at }],
    };
  };
}

// 옮긴 책의 사본 지우기의 계획(port swap의 plan) — 그 번호의 사건 줄을 지우고, 그것을 부모나 겨눈 대상으로 둔 줄에 책 이름과 앱을 적어 다시
// 쓴다. 지운 사건 수를 out.dropped에 적는다. 지울 줄이 없으면 쓰지 않는다(null).
function dropCopiesPlan(gone, out) {
  return rows => {
    const { remove, named } = copiesOf(rows, gone);
    if (!remove.length) return null;
    out.dropped = named.size;
    return { remove, put: orphansNamed(rows, named) };
  };
}
// 지울 사본 — 그 번호의 사건 줄 열쇠와, 번호마다 그 줄의 { book, app }.
function copiesOf(rows, gone) {
  const books = bookIndex(rows);
  const named = new Map();
  const remove = [];
  for (const { key, value } of rows) {
    if (value?.kind !== 'event' || !gone.has(value.event.id)) continue;
    remove.push(key);
    named.set(value.event.id, {
      book: bookIn(value, books.findRow),
      app: rowApp(value, books.findRow),
    });
  }
  return { remove, named };
}
// 부모를 잃는 자손 줄(6-GA6) — 앱이 적히지 않은 줄에 부모의 책 이름과 앱을 적는다. 자기 이름이 있으면 그대로 두고(다른 탭의 새 엔진이 단
// 자손) 앱만 더한다.
function orphansNamed(rows, named) {
  const put = [];
  for (const { key, value } of rows) {
    if (value?.kind !== 'event' || named.has(value.event.id)) continue;
    const parent = named.get(parentOf(value.event));
    if (!parent?.book || !parent.app || TAGGED_APPS.includes(value.app)) continue;
    const book = typeof value.book === 'string' && value.book !== '' ? value.book : parent.book;
    put.push({ key, value: { ...value, book, app: parent.app } });
  }
  return put;
}

export async function openRecord(options) {
  const record = createRecord(options);
  await record.load();
  return record;
}

export function createRecord({
  port,
  revision,
  guest = false,
  memory,
  params,
  index = EMPTY_INDEX,
  health = null,
  now = () => Date.now(),
  tag = randomTag(),
  // 차례 밖에서 시작된 손님 요약 저장이 청하는 차례(호스트의 turn — (job, work) => 약속). 없으면 그대로 쓴다.
  exclusive = (_job, work) => work(),
  // 손님 요약 저장 묶음이 끝났다 — 호스트가 다른 탭에 알린다(받기 알림 설계 검토 D2 · 설계 주인 11-16 저녁). 호스트는 손님 · 동의를 끈 기록부에만 준다.
  onLocalSaved = null,
  // 다른 탭이 이 저장소를 비웠다(gen — 단계 4 계획 §22-4 다른 탭의 은퇴 알림). 세대마다 한 번 — 호스트가 셸에 알린다.
  onCleared = null,
  // 어느 탭이든(이 기록부 자신 포함) 그 앱만 비웠다(app — 개정안 5-2). 차례가 오를 때마다 한 번 — 호스트가 같은 게임의 판들에 알린다.
  onAppCleared = null,
}) {
  const state = createState(guest, now);
  const edition = () => foldEdition(params, index);
  // 부모 사슬 · 몫은 옮긴 책의 사건(away)까지 찾는다 — 그 자손도 같은 몫 · 같은 책이다.
  const findItem = id => itemOf(state, id);
  const findHeld = id => findItem(id)?.event ?? null;
  // 새 사건의 몫(개정안 5-2) — 부모 사슬의 몫이 먼저다(가장 위 뿌리가 이긴다, app.mjs의 appOf). 부모가 이 기록부에서 저장 중이면 made의 몫을,
  // 든 사건이면 사슬을 따라 고른다. 부모가 없거나 모르면 그 사건 자신의 뿌리 몫이다.
  function parentShare(parent) {
    const made = state.made.get(parent);
    if (made) return made.app;
    const held = findHeld(parent);
    return held ? appOf(held, findHeld) : null;
  }
  function shareOf(event) {
    const parent = parentOf(event);
    return (parent == null ? null : parentShare(parent)) ?? rootApp(event);
  }
  // 올리기 문(개정안 5-2) — accepts를 준 셈에서 지금 보낼 수 없는 사건을 막는다(blocked). 표시 없는 옛 몫은 늘, app 칸이 실린 몫은
  // 받는 문(app.mjs opensApps — 계정 잇기 설계 D7)을 받기 전까지. accepts가 없으면(null) 막지 않는다.
  function gate(event, accepts, blocked) {
    if (accepts == null) return;
    const kind = uploadGate(event, findHeld);
    if (kind === 'never' || (kind === 'app' && !opensApps(accepts))) blocked.add(event.id);
  }
  // 사건의 책 이름(계정 잇기 설계 D5) — 손님 기록부의 체험 표시 게임 몫만. 뿌리는 그 앱의 지금 책 이름(코치가 준다), 자손은 부모의 책(든
  // 부모는 그 줄의 이름이나 사슬의 이름, 이 기록부가 저장 중인 부모는 지을 때 단 이름)이다 — 판 도중에 책이 바뀌어도 한 판이 한 책에 있다.
  function bookFor(event, app) {
    if (!guest || app == null) return null;
    const parent = parentOf(event);
    if (parent == null) return state.books.get(app) ?? null;
    const item = findItem(parent);
    return item ? bookIn(item, findItem) : (state.made.get(parent)?.book ?? null);
  }
  // 새 뿌리 사건(판의 결정)의 책 — 손님 기록부의 체험 표시 게임 몫만, 그 앱의 지금 책 이름(계정 잇기 설계 D5).
  const rootBook = app => (guest && app != null ? (state.books.get(app) ?? null) : null);
  const movedBook = (app, book) =>
    app != null && book != null && state.movedBooks.has(bookKey(app, book));
  // 사건을 지은 때의 막이 — 세대와 몫과 그 앱의 차례, 그리고 그 사건의 책.
  function madeFence(event) {
    const app = event ? shareOf(event) : null;
    return {
      gen: state.gen,
      app,
      turn: app == null ? 0 : turnOf(state.turns, app),
      book: event ? bookFor(event, app) : null,
    };
  }
  // 손님 요약의 막이 — 체험 표시 게임(머리 기록에 아직 없으면 0)과 아는 앱의 차례 모두(개정안 5-2 — 그 앱의 첫 비우기도 걸리게).
  const appsFence = () => ({
    ...Object.fromEntries(TAGGED_APPS.map(app => [app, 0])),
    ...state.turns,
  });
  const savedCode = error =>
    error?.code === 'CLEARED'
      ? 'STORE_CLEARED'
      : error?.code === 'APP_CLEARED'
        ? 'APP_CLEARED'
        : 'STORAGE_ERROR';
  state.groups = createGroupIndex(index, edition);
  const accept = row => take(state, row, now, edition());

  // 막이 쓰기(단계 4 계획 §22-4 「늦게 쓰는 탭의 막이」) — 이 기록부가 읽은 세대를 포트에 넘겨(append의 expect) 같은 트랜잭션에서 대조하며
  // 덧붙인다. 다른 탭이 비웠으면(CLEARED) 쓰지 않고 통째로 다시 읽어 셸에 알린 뒤 그 거절을 그대로 던진다 — 부르는 쪽은 저장 실패로 받는다.
  // 막이를 모르는 포트(제품이 준 옛 꼴)는 둘째 인자를 버리고 막이 없이 덧붙인다. gen은 그 기록을 지은 때의 세대다 — 사건과 손님 요약은 만든(접은)
  // 때의 세대를 넘긴다. 부모의 저장 · 차례를 기다리는 사이 이 탭이 새 세대를 읽었어도 지워진 세상의 기록을 새 세대에 쓰지 않게(4-5 코드 검수
  // GPT GB2).
  // apps({ 앱: 차례 })를 주면 그 앱들의 비운 차례도 같은 트랜잭션에서 대조한다(개정안 5-2) — 사건은 그 몫의 앱 하나, 손님 요약은 체험 표시
  // 게임 모두. 다른 탭이 그 앱을 비웠으면(APP_CLEARED) 쓰지 않고 통째로 다시 읽은 뒤 그 거절을 그대로 던진다.
  async function put(values, gen = state.gen, apps = null) {
    try {
      return await port.append(values, apps ? { expect: gen, apps } : { expect: gen });
    } catch (error) {
      if (error?.code === 'CLEARED') await caughtUp(error.gen);
      else if (error?.code === 'APP_CLEARED') await caughtUp(null);
      throw error;
    }
  }
  const stamp = () => Math.round(now() + state.clock.offsetMs);
  // 비우기의 걸음(clear · dropMoved) — 꼬리부터 읽고 한다. 다른 탭이 먼저 비웠으면(막이) 다시 읽고 두 번까지 더 한다.
  async function fencedTurn(work) {
    for (let attempt = 0; ; attempt += 1) {
      await refresh();
      try {
        return await work();
      } catch (error) {
        if (error?.code !== 'CLEARED' || attempt >= 2) throw error;
        await caughtUp(error.gen);
      }
    }
  }
  // 스스로 비운 뒤 — 그 세대는 알리지 않고, 다시 읽어 메모리 사본을 맞추고, 손님 요약을 그 자리에서 접는다. 비우기는 이미 커밋됐다 — 다시 읽기가
  // 실패해도 비우기를 실패로 돌리지 않고(그러면 옛 엔진 비우기를 건너뛰었다), 다음 꼬리 읽기가 통째로 다시 읽게 해 둔다(4-5 코드 검수 GPT GB5).
  async function settleCleared(gen) {
    state.noticed = Math.max(state.noticed, gen);
    try {
      await reloadSettled();
      if (guest) foldLocal();
    } catch {
      state.resync = true;
      health?.note('save', { ok: false, code: 'CLEAR_RELOAD', dependent: true });
    }
  }
  // 막이에 걸려 다른 탭의 비우기를 알았을 때. 다시 읽기가 실패하면 막이가 알려 준 세대(gen)를 들고 다음 꼬리 읽기가 통째로 다시 읽게
  // 해 둔다 — 세대를 들지 않으면 셸에 알리지 못해 이 탭의 코치가 은퇴하지 않고 남았다(4-5 끝 판 카본 D4).
  async function caughtUp(gen) {
    try {
      await reloadSettled();
      if (guest) foldLocal();
    } catch {
      state.resync = true;
      if (Number.isSafeInteger(gen)) state.gen = Math.max(state.gen, gen);
    }
    noticeCleared();
    noticeAppCleared();
  }
  // 통째로 다시 읽는다 — 다시 읽는 사이 다른 탭이 또 비웠으면(꼬리에서 새 비움 표지 — resync) 그 세대를 다시 읽는다(refresh와 같은 세 번).
  // 그래도 비워지는 중이면 접지 않고 던진다 — 지운 세대의 사건으로 손님 요약을 접어 새 세대에 쓰면 비운 기록이 요약 사본으로
  // 되살아났다(4-5 끝 판 GPT GD2).
  async function reloadSettled() {
    for (let round = 0; round < 3; round += 1) {
      await reload();
      if (!state.resync) return;
    }
    throw Object.assign(new Error('Atlas record: 다시 읽는 사이 저장소가 거듭 비워졌다'), {
      code: 'CLEAR_RACE',
    });
  }
  // 앱 차례가 알린 것보다 올랐으면 그 앱마다 한 번 알린다(개정안 5-2 — 이 기록부 자신의 비우기도 알린다: 같은 문서의 같은 게임 판도 버린다).
  // 처음 읽은 차례는 알리지 않는다. 세대가 올라 차례가 0부터 다시 서면 알린 표도 그 값으로 맞춘다(전체 비우기는 onCleared가 알린다).
  function noticeAppCleared() {
    const told = state.appNoticed;
    state.appNoticed = { ...state.turns };
    if (!told) return;
    for (const [app, turn] of Object.entries(state.turns)) {
      if (turn <= turnOf(told, app)) continue;
      try {
        onAppCleared?.(app);
      } catch {
        // 셸의 알림이 던져도 기록부는 그대로다.
      }
    }
  }
  // 이 기록부가 아직 알리지 않은 새 세대를 읽었으면 한 번 알린다.
  function noticeCleared() {
    if (state.gen <= state.noticed) return;
    state.noticed = state.gen;
    try {
      onCleared?.(state.gen);
    } catch {
      // 셸의 알림이 던져도 기록부는 그대로다.
    }
  }
  // before(그 비우기가 올린 새 판)를 주면 그보다 앞선 판의 표지와 판이 없는 옛 표지만 센다 — 넷째 걸음의 경계(movedIn)와 같다. 4b가 비운 뒤 그
  // 계정으로 새로 옮긴 옛 손님 기록까지 「옮긴 것」으로 보고 옛 로그를 비웠다(4-5 끝 판 GPT GD1).
  const movedIdsOf = (account, before = null) =>
    new Set(
      state.marks
        .filter(
          mark =>
            mark.mark === 'moved' &&
            (account == null || mark.account === account) &&
            (before == null || !Number.isSafeInteger(mark.revision) || mark.revision < before),
        )
        .flatMap(mark => (Array.isArray(mark.ids) ? mark.ids : [])),
    );
  const requireSwap = () => {
    if (typeof port.swap !== 'function')
      throw Object.assign(new Error('Atlas record: 이 저장소는 안에서 비우지 못한다'), {
        code: 'STORAGE_UNSUPPORTED',
      });
  };
  // 꼬리 계획(port.mjs append의 after · plan)을 아는 포트인가 — 판의 결정과 마침을 한 번만 쓰는 settleSet이 기댄다(개정안 5-1).
  const requireTailPlan = () => {
    if (port.tailPlan !== true)
      throw Object.assign(
        new TypeError('Atlas record: 이 저장소는 판의 결정과 마침을 한 번만 쓰지 못한다'),
        { code: 'STORAGE_UNSUPPORTED' },
      );
  };
  // 판의 결정 · 마침 찾기는 옮긴 책의 사건까지 본다 — 판 번호는 판마다 하나라 다른 책의 판과 섞이지 않는다(set-id.mjs).
  const liveEvents = () =>
    [...state.held.values(), ...state.away.values()]
      .filter(({ event }) => !state.dropped.has(event.id))
      .map(({ event }) => event);
  // settleSet의 막이 — point를 주면 그 자리, 세션이 넘긴 결정 번호(decisionId)를 이 기록부가 잡았으면 그때의 막이, 아니면 이 기록부가 아는
  // 지금 자리다. 판의 결정과 마침은 그 판의 첫 결정을 잡은 세상에만 쓴다 — 그 사이 저장소 전체나 이 앱이 비워졌으면 아무것도 쓰지 않는다
  // (카본 A1 — 지금 세대로 걸면 지운 판을 비운 뒤에 다시 썼다). kept는 그 결정 번호를 아직 맞추지 못했을 때 잡아 둔 { setId, at }이다.
  function setFence(share, point, decisionId) {
    const base = point || decisionId == null ? null : state.made.get(decisionId);
    if (base) return { fence: base, kept: state.decisions.get(decisionId) ?? null };
    const turn = share == null ? 0 : point ? point.turn : turnOf(state.turns, share);
    return { fence: { gen: point ? point.gen : state.gen, app: share, turn }, kept: null };
  }

  // settleSet의 꼬리 계획 — 든 사건과 꼬리에 그 판의 결정이 있으면 결정을 쓰지 않고, 그 결정에 마침이 있으면 마침을 쓰지 않는다. 결정이
  // 없으면 variant로 결정부터 쓰고 마침을 단다(한 트랜잭션이라 부모 없는 마침이 남지 않는다). 고른 번호와 쓸 값은 outcome에 둔다.
  // book은 새 결정이 달 책 이름(지금 책)이다. 마침은 그 결정의 책을 단다 — 이미 있는 결정이면 그 줄의 책(계정 잇기 설계 D5).
  // gone({ id, book })은 이 기록부가 저장한 그 판의 결정이 옮긴 책에 있었다는 표시다. 든 사건과 꼬리에 그 결정이 없으면(서버가 받아 사본을
  // 지웠다) 새 결정을 짓지 않고 그 결정에 그 책 이름으로 마침만 단다 — 판 도중에 책이 바뀐 뒤 마쳐도 새 책에 새 결정이 붙어 다른 계정으로
  // 옮겨지지 않고, 그 마침은 다음 넣기에서 그 계정의 결정에 이어진다(GPT 화면 GD2).
  function setPlan(
    { experienceId, setId, variant, complete },
    ids,
    made,
    outcome,
    book = null,
    gone = null,
  ) {
    const row = (event, name) => ({ kind: 'event', event, ...(name ? { book: name } : {}) });
    // 그 판의 결정과 마침이 달 책 — 든 사건과 꼬리에 결정이 있으면 그 결정(지금 책을 밝힌 쓰기면 그 줄의 책), 없고 옮긴 책에 저장했던
    // 결정이면 그 결정과 그 책(gone), 둘 다 아니면 variant로 새 결정을 values에 짓는다.
    const decide = (found, tail, values) => {
      const decision = found.decision;
      if (decision && book == null) return { decision, named: book };
      if (decision) {
        const entry =
          tail.find(each => each.value?.kind === 'event' && each.value.event.id === decision.id)
            ?.value ?? findItem(decision.id);
        return { decision, named: entry?.book ?? state.made.get(decision.id)?.book ?? null };
      }
      if (gone) return { decision: { id: gone.id, variant }, named: gone.book };
      const event = made(EVENT_TYPES.setDecided, { experienceId, variant, setId }, ids.decision);
      values.push(row(event, book));
      return { decision: { id: event.id, variant }, named: book };
    };
    return tail => {
      const found = setIn([...liveEvents(), ...tailEvents(tail)], experienceId, setId);
      const values = [];
      const { decision, named } = decide(found, tail, values);
      let completionId = complete ? found.completion : null;
      if (complete && !completionId) {
        const fields = { decisionId: decision.id, experienceId, variant: decision.variant, setId };
        const event = made(EVENT_TYPES.setCompleted, fields, ids.completion);
        values.push(row(event, named));
        completionId = event.id;
      }
      Object.assign(outcome, { decisionId: decision.id, completionId, values });
      return values;
    };
  }

  // settleSet이 세션이 넘긴 결정을 이을 때 — 이 기록부가 그 결정을 옮긴 책에 저장했으면(저장이 끝났고 실패하지 않았다) { id, book }. 그
  // 사본이 지워졌어도 그 결정을 잇는다(GPT 화면 GD2). 아직 맞추지 못한 결정(kept)은 그 번호로 쓰니 따로 잇지 않는다.
  function goneDecision(share, decisionId, kept) {
    if (decisionId == null || kept) return null;
    const prior = state.made.get(decisionId);
    if (prior?.book == null || state.unsaved.has(decisionId)) return null;
    return movedBook(share, prior.book) ? { id: decisionId, book: prior.book } : null;
  }

  // 막이에 걸려 다시 읽은 뒤 그 판이 옮긴 책의 것인가(GPT 화면 GD3) — 다시 읽은 저장소에 그 판의 결정이 있으면 그 줄의 책, 없으면 이번에
  // 달 책(named). 몫이 없는 판(share null)은 보지 않는다.
  function movedSet(share, experienceId, setId, named) {
    if (share == null) return null;
    return () => {
      const found = setIn(liveEvents(), experienceId, setId).decision;
      const item = found ? findItem(found.id) : null;
      return movedBook(share, item ? bookIn(item, findItem) : named);
    };
  }

  // settleSet의 쓰기가 지난 뒤 — 쓴 줄을 든다. 이미 있어 쓰지 않은 결정 · 마침(다른 탭 · 앞 문서가 쓴 것)도 이 막이의 세상에 있던 것으로
  // 든다 — 그 번호에 단 자식(판 응답)이 그 뒤의 비우기를 지나 부모 없이 쓰이지 않게(엔진 검수 GPT GA2). 잡은 번호 가운데 저장소에 없는
  // 번호는 저장하지 못한 번호로 적는다. 쓴 번호들을 돌려준다.
  function landSet(keys, outcome, fence, reserved) {
    const wrote = keys.map((key, i) => {
      const value = outcome.values[i];
      state.made.set(value.event.id, { ...fence, book: value.book ?? null });
      accept({ key, value });
      return value.event.id;
    });
    const present = [...wrote, outcome.decisionId, outcome.completionId].filter(id => id != null);
    for (const id of present) {
      state.unsaved.delete(id);
      if (!state.made.has(id)) state.made.set(id, fence);
    }
    for (const id of reserved) if (!present.includes(id)) state.unsaved.add(id);
    return wrote;
  }

  // settleSet의 쓰기를 저장 중인 쓰기로 둔다 — saved()가 기다리고, 그 번호를 겨눈 자식(판 응답)이 저장이 끝난 뒤에 쓴다(store의 부모
  // 기다리기). writeOnce는 실패를 값으로 답한다 — 그래도 뜻밖의 예외가 나면 저장 실패로 바꿔 거절이 새지 않게 한다. 저장이 실패하지
  // 않았으면(맞췄거나 막이에 걸려 판이 지워졌다) 잡은 결정 번호를 다시 쓸 일이 없다.
  function trackSet(writing, reserved, decisionId) {
    const done = writing.catch(() => {
      for (const id of reserved) state.unsaved.add(id);
      return { ok: false, decisionId: null, completionId: null, wrote: [], code: 'STORAGE_ERROR' };
    });
    for (const id of reserved) state.inflight.set(id, done);
    void done.then(result => {
      for (const id of reserved) if (state.inflight.get(id) === done) state.inflight.delete(id);
      if (result.code !== 'STORAGE_ERROR') state.decisions.delete(decisionId);
    });
    return done;
  }

  // writeOnce가 막이(비우기)에 걸렸을 때 — 통째로 다시 읽고(put과 같다), moved()가 그 판을 옮긴 책의 것으로 보면 지금 자리의 막이를 돌려준다.
  // 막이가 아닌 실패, 옮긴 책이 아닌 판, 다시 읽기가 밀린 때(resync — 저장소를 모른다)는 null이다(GPT 화면 GD3).
  async function refenced(error, fence, moved) {
    if (error?.code === 'CLEARED') await caughtUp(error.gen);
    else if (error?.code === 'APP_CLEARED') await caughtUp(null);
    else return null;
    if (moved == null || state.resync || !moved()) return null;
    return { ...fence, gen: state.gen, turn: turnOf(state.turns, fence.app) };
  }

  // settleSet의 쓰기 — 막이를 걸고 꼬리를 읽은 트랜잭션에서 plan이 고른 결정 · 마침을 쓰고 쓴 줄을 든다. 막이에 걸리면 통째로 다시 읽는다(put과
  // 같다). reserved는 미리 잡은 번호들 — 쓰지 않은 번호(이미 있어 쓰지 않았거나 실패)는 저장하지 못한 번호로 적어, 그 번호를 겨눈 자식(판
  // 응답)이 부모 없이 쓰이지 않게 한다. 저장소에 있는 것으로 맞춘 번호(쓴 것과 이미 있던 것)는 저장하지 못한 번호에서 뺀다 — 앞 맞추기가
  // 쓰지 못한 결정 번호를 이번에 쓸 수 있다(GA5).
  // moved는 그 판이 옮긴 책의 것인지 다시 읽은 뒤 보는 함수다. 막이에 걸려 다시 읽었는데 그 판이 옮긴 책의 것이면(손님 비우기 둘이 그 책의
  // 결정을 남긴다) 보통 사건의 movedLate처럼 지금 자리로 한 번 다시 쓴다 — 낡은 탭의 판 마침이 손님 비우기에 막혀 사라지지 않게(GPT 화면
  // GD3). 다시 읽기가 밀렸으면(resync) 저장소를 모르니 다시 쓰지 않는다.
  async function writeOnce(plan, fence, outcome, reserved, moved = null) {
    const apps = fence.app == null ? null : { [fence.app]: fence.turn };
    let keys;
    try {
      keys = await port.append([], { expect: fence.gen, apps, after: state.readKey, plan });
    } catch (error) {
      const again = await refenced(error, fence, moved);
      if (again) return writeOnce(plan, again, outcome, reserved);
      for (const id of reserved) state.unsaved.add(id);
      noteSave(health, false, savedCode(error));
      return { ok: false, decisionId: null, completionId: null, wrote: [], code: savedCode(error) };
    }
    const wrote = landSet(keys, outcome, fence, reserved);
    noteSave(health, true);
    try {
      await refoldAfter(EVENT_TYPES.setCompleted);
    } catch {
      noteSave(health, false, 'LOCAL_SUMMARY');
    }
    const { decisionId, completionId } = outcome;
    return { ok: true, decisionId, completionId, wrote, code: null };
  }

  // 손님: 든 사건으로 요약을 스스로 접는다(서버와 같은 어댑터 · 근거 줄 · 접기).
  async function refoldGuest() {
    // 다른 탭이 먼저 쓴 기록까지 읽고, 포트에서 차례대로 읽은 데(readKey)까지만 접는다 — 든 사건 열쇠의 최댓값으로 잡으면 읽는 사이에
    // 끝난 내 덧붙이기가 아직 안 읽은 다른 탭 사건(더 앞 열쇠)까지 접었다고 적어, 그 사건이 요약에도 얹기에도 빠졌다(GPT 끝 판 GC1 ·
    // 단계 4 §18-5-1 A4 — s6). 내 덧붙이기로는 readKey가 오르지 않으니(take) 포트가 어떤 차례로 돌든 맞고, 그 뒤 열쇠의 내 사건은 밀린 것으로 얹힌다.
    await refresh();
    foldLocal();
  }

  // 손님 요약을 읽은 데까지 그 자리에서 접는다(꼬리를 읽지 않는다 — refoldGuest와 다시 읽은 뒤의 refresh가 부른다).
  function foldLocal() {
    const until = state.readKey;
    const items = [...state.held.values()].filter(item => item.key <= until);
    // 접은 뒤에 든 사건이 없고 판 묶음(두뇌 · 색인 · 기록 규칙 — 아르곤 끝 판 D2)이 같으면 다시 접지 않는다. 「접은 자리가 읽은 자리 이상」으로
    // 견주면 저장된 요약 기록의 열쇠가 늘 그 요약의 until보다 커서(접은 뒤에 덧붙는다) 영영 거짓이라, 열 때마다 · refold마다 든 사건 전부를
    // 다시 접고 요약 기록을 새로 썼다(Fable 5.2 끝 판 둘째 F4 · 설계 주인 11-13). 앞 저장이 실패했거나 차례를 못 얻어 건너뛴 요약(key 없음)이면
    // 접지는 않고 저장만 한 번 더 건다 — refold가 그 다시 시도 자리다(설계 주인 조건).
    // 옮김 표지를 다 읽기 전에 접은 요약(적힌 표지 수가 모자란 사본)은 옮긴 책의 사건이 섞였을 수 있다 — 다시 접는다(계정 잇기 설계 5절 「손님
    // 보기」).
    if (
      state.local &&
      state.local.summary?.edition === edition() &&
      !items.some(item => item.key > state.local.until) &&
      (state.local.marks ?? 0) >= state.appMarks.length
    ) {
      if (state.local.key == null) void saveLocal();
      return;
    }
    // 바뀐 묶음만 다시 접는다(fold-local.mjs). 접다가 던지면 다음 접기가 처음부터 짓는다.
    const prev = state.folding;
    state.folding = null;
    const fold = foldLines(prev, state.groups, until, { memory, params });
    state.folding = fold.folding;
    const lines = fold.lines;
    const floor = now() - ISSUED_KEEP_MS;
    const issued = items
      .map(item => item.event)
      .filter(event => isIssued(event) && Date.parse(event.at) >= floor)
      .map(issuedRow);
    const next = { ...emptySummary(edition()), lines, issued, lineSeq: until, foldedUntil: until };
    // 보기의 바탕은 이 메모리 요약이다 — 탭 하나여도 차례 없이 선다(s2). 저장은 뒤에서, 아무도 기다리지 않는다(§18-5-1 R2 —
    // coach.ready · 사건의 stored · 판 끝의 folded는 이 계산까지만 기다린다). 접은 때의 세대를 함께 든다 — 저장은 이 세대로 막이를 건다(GB2 ·
    // 4-5 코드 다시 검수 GPT GA8: 앞 저장을 기다리는 사이 다른 탭이 비웠으면 비우기 전 요약을 새 세대에 쓰지 않는다).
    state.local = {
      summary: next,
      until,
      key: null,
      gen: state.gen,
      apps: appsFence(),
      marks: state.settledMarks,
    };
    void saveLocal();
  }

  // 손님 요약 저장 — 하나씩, 저장하는 사이 새로 접힌 요약이 있으면 한 번 더. 호스트의 차례 안이면 그대로 쓰고, 밖이면 차례를 청한다
  // (exclusive — 못 얻으면 이번 저장만 건너뛴다, §18-5-1 R1 · R2). 저장 실패는 계기에만 — 사건 저장과 보기는 이미 섰다(아르곤 끝 판 D5).
  function saveLocal() {
    if (state.saving) {
      state.dirty = true;
      return state.saving;
    }
    state.saving = (async () => {
      // 이 묶음에서 쓴 요약 수 — 하나라도 쓰였으면 묶음이 끝난 뒤 한 번 알린다. 쓰기 · 받기 · 앞 요약 지우기가 다 끝난 뒤다. 건너뛴 저장(차례를
      // 못 얻음 · 실패 · 이미 쓴 요약)은 세지 않는다(설계 주인 11-16 저녁 조건 1). 받는 탭은 꼬리만 다시 읽고 다시 접지 않으므로 되알리지 않는다.
      // 쓰기가 실패해도 그 사이 새로 접힌 요약이 있으면 그것을 쓴다 — 막이에 걸린 쓰기는 통째로 다시 읽고 다시 접는데(caughtUp → foldLocal),
      // 그 접기가 부른 저장은 이 고리가 도는 중이라 표시만 남긴다. 실패에서 바로 멈추면 다시 접은 요약이 다음 접기까지 저장되지 않았다
      // (개정안 5-2 「걸리면 통째로 다시 읽고 다시 접은 요약을 쓴다」, 이 앱만 비우기 시험).
      let wrote = 0;
      do {
        state.dirty = false;
        if (await saveOnce()) wrote += 1;
        else if (!state.dirty) break;
      } while (state.dirty);
      if (wrote > 0) announceSaved();
    })().finally(() => {
      state.saving = null;
    });
    return state.saving;
  }

  function announceSaved() {
    try {
      onLocalSaved?.();
    } catch {
      // 알림이 던져도 저장은 그대로다 — 다른 탭은 다음 알림 · 다음 열기에 읽는다.
    }
  }

  async function saveOnce() {
    const local = state.local;
    if (!local || local.key != null) return false;
    // 그 요약을 접은 세대로 쓴다 — 차례를 기다리는 사이 다른 탭이 비웠으면 지워진 세상의 요약을 새 세대에 쓰지 않는다(GB2와 같은 꼴). 접은 때의
    // 세대는 요약과 함께 든다 — 저장을 시작할 때 읽으면 앞 저장을 기다리는 사이 새 세대를 읽은 탭이 비우기 전 요약을 새 세대에 썼다(GA8).
    const gen = local.gen ?? state.gen;
    const value = {
      kind: 'local',
      summary: packSummary(local.summary),
      until: local.until,
      ...(local.marks ? { marks: local.marks } : {}),
    };
    const write = async () => {
      const [key] = await put([value], gen, local.apps ?? appsFence());
      accept({ key, value });
      // 덧붙이고 얹었으면 쓴 저장이다 — 앞 요약 지우기만 실패하면 계기에만 남기고 알린다. 남은 행은 다음 저장의 지우기가 함께 지운다
      // (지우기는 remove가 된 뒤에만 rows에서 뺀다 — 받기 알림 다시 검수 Fable F1 · 설계 주인 11-16 저녁).
      try {
        await dropRows(state.localRows, state.local?.key ?? key);
      } catch {
        noteSave(health, false, 'LOCAL_SUMMARY_DROP');
      }
    };
    try {
      await (state.turnDepth > 0 ? write() : exclusive('summary', () => within(write)));
      return true;
    } catch (error) {
      if (error?.code === 'TURN_BUSY')
        health?.note('save', { ok: false, code: 'TURN_BUSY', dependent: true });
      else noteSave(health, false, 'LOCAL_SUMMARY');
      return false;
    }
  }

  // 차례 안 — 기록부 스스로 청한 차례(손님 요약 저장)도 그 동안은 다시 청하지 않는다(호스트의 enterTurn과 같은 표시).
  async function within(work) {
    state.turnDepth += 1;
    try {
      return await work();
    } finally {
      state.turnDepth -= 1;
    }
  }

  // 새 요약이 선 뒤 앞 요약 기록을 지운다 — 요약을 기록마다 통째로 쌓으면 문항 수백 개 뒤 저장소가 수십 MB가 된다(Fable 끝 판 P1).
  // 지우는 것은 지금 쓰는 요약(keep)보다 앞이고 이 기록부가 읽은 데까지인 것만(다른 탭이 그 뒤에 쓴 것은 남긴다).
  async function dropRows(rows, keep) {
    const stale = [...rows].filter(key => key < keep && key <= Math.max(state.readKey, keep));
    if (!stale.length) return;
    await port.remove(stale);
    for (const key of stale) rows.delete(key);
  }

  // 손님은 스스로 접는다 — 첫 만남을 넓게 바꾸는 사건(옮겨 온 장부 · 제외)이나 쌓인 사건이 많으면 바로 다시 접는다.
  const broad = type => type === EVENT_TYPES.carried || type === EVENT_TYPES.excluded;
  const refoldAfter = type =>
    guest && (broad(type) || pendingIds(state).size >= GUEST_REFOLD) ? refoldGuest() : null;

  // 부모(제시 · 겨눈 사건 · 판)가 이 기록부에서 저장되지 못했으면 자식도 쓰지 않는다 — 부모가 아직 저장 중이면 그 뒤에. 부모 없는
  // 자식이 저장되면 서버가 그 사건을 받지 못해 올리기가 막혔다(Fable 끝 판 P1 — 이제 서버도 그런 사건만 빼고 받는다).
  // 같은 제시의 답은 바로 앞 답에도 기댄다(단계 4 §18-4) — 앞 답이 저장되지 못했으면 뒤 답도 쓰지 않는다. 쓰면 1번이 없는
  // attemptNo 2가 남아 서버가 EVENT_LINK로 빼고, 손님 기기에서는 틀린 뒤 다시 맞힌 답이 혼자 낸 첫 답으로 접혔다(s4).
  // 딸린 거절은 계기에 코드만 센다(이어진 실패 수에 넣지 않는다 — G5 · H2).
  // 부모 · 앞 답을 이 기록부가 이 사건보다 앞선 세대에 지었고 다시 읽은 저장소에 없으면 그 사이의 비우기가 지운 것이다 — 부모가 저장됐어도
  // 자식을 새 세대에 쓰지 않는다. 저장된 부모는 unsaved에 없고 자식은 새 세대를 막이로 걸어 포트도 받았다(4-5 끝 판 카본 D1). 넷째 걸음처럼
  // 옮긴 사건만 지운 비우기 뒤에 남은 부모에는 잇는다 — 세대로만 가르면 남은 제시의 답까지 막혔다(4-5 끝 판 Fable F1). 다시 읽기가
  // 밀렸으면(resync) 저장소를 모르니 지운 것으로 본다.
  // 이 앱만 비우기(개정안 5-2)도 같다 — 부모를 그 앱의 앞 차례에 지었고 다시 읽은 저장소에 없으면 그 사이의 비우기가 지운 것이다. fence는 이
  // 사건을 지은 때의 { gen, app, turn }(made)이다.
  const clearedSince = (id, fence) => {
    if (id == null) return false;
    const made = state.made.get(id);
    if (!made) return false;
    const older =
      made.gen < fence.gen ||
      (fence.app != null && made.app === fence.app && made.turn < fence.turn);
    // 옮긴 책의 사건(away)은 손님 비우기 둘이 남긴다 — 다시 읽은 저장소에 있는 것으로 친다.
    return older && (state.resync || !(state.held.has(id) || state.away.has(id)));
  };
  // 쓰지 않을 까닭(딸린 거절의 코드) — 없으면 null.
  function blockedBy(event, before, fence) {
    const parent = parentOf(event);
    if (clearedSince(parent, fence)) return 'PARENT_CLEARED';
    if (state.unsaved.has(parent)) return 'PARENT_UNSAVED';
    if (before != null && (state.unsaved.has(before) || clearedSince(before, fence)))
      return 'ATTEMPT_UNSAVED';
    return null;
  }
  async function append(type, event, value, before = null, fence = madeFence(null)) {
    const blocked = blockedBy(event, before, fence);
    if (blocked) {
      state.unsaved.add(event.id);
      remember(state, event);
      health?.note('save', { ok: false, code: blocked, dependent: true });
      return false;
    }
    try {
      const apps = fence.app == null ? null : { [fence.app]: fence.turn };
      let key;
      try {
        [key] = await put([value], fence.gen, apps);
      } catch (error) {
        if (!movedLate(error, value, fence)) throw error;
        [key] = await put([value], state.gen, { [fence.app]: turnOf(state.turns, fence.app) });
      }
      accept({ key, value });
    } catch (error) {
      state.unsaved.add(event.id);
      remember(state, event);
      // 다른 탭이 저장소를 비운 뒤의 늦은 쓰기(막이) — 저장 실패와 가른다. 셸은 onCleared로 이 탭의 코치를 은퇴시킨다. 그 앱만 비운 뒤의
      // 늦은 쓰기는 같은 게임의 판이 onAppCleared로 세션을 버린다(개정안 5-2).
      noteSave(health, false, savedCode(error));
      return false;
    }
    noteSave(health, true);
    // 손님의 로컬 요약 저장이 실패해도 사건은 이미 저장됐다 — 근거(stored true)를 뒤집지 않고 계기에만 남긴다(아르곤 끝 판 D5).
    try {
      await refoldAfter(type);
    } catch {
      noteSave(health, false, 'LOCAL_SUMMARY');
    }
    return true;
  }

  // 사건은 지은 때의 막이로 쓴다(append). 옮긴 책의 사건은 손님 비우기의 막이에 걸지 않는다(계정 잇기 설계 5절 「막이」 · D5 낡은 탭 · 6-GA7) —
  // 막이에 걸려 다시 읽은 뒤 그 줄이 들 책(자기 이름, 없으면 부모 사슬 — 읽을 때와 같은 규칙)에 옮김 표지가 있으면 그 사건은 비우기 둘이 남기는
  // 그 계정의 몫이라, 지금 자리로 한 번 다시 쓴다. 옛 엔진 탭의 전체 비우기로 표지까지 지워졌으면 다시 쓰지 않는다(지운 세상에 부모 없는 줄이
  // 남지 않게).
  const movedLate = (error, value, fence) =>
    (error?.code === 'CLEARED' || error?.code === 'APP_CLEARED') &&
    movedBook(fence.app, bookIn(value, findItem));

  // 기록 값 — 제외의 닿는 줄 메모(touches)는 저장 직전에 잰다: 겨눈 사건 · 그 묶음의 답이 아직 저장 중이면 든 사건에 없어 메모가
  // 비었다(카본 끝 판 E3). 그래서 제외는 저장 중인 사건을 다 기다린 뒤에 잰다(store). nothingTouched는 판 응답을 빼는 문(코치
  // excludeResponse — 단계 4 계획 §22-5)만 준다: 판 응답은 접기 재료가 아니라 닿는 줄이 없다. 겨눈 응답이 기기에 없을 때(이틀 지나
  // 치웠거나 다른 기기의 응답)도 「닿는 줄 없음」을 빈 메모로 적어, 계정 보기가 그 제외를 서버가 접을 때까지 기다리지 않게 한다.
  // book은 지을 때 정한 책 이름(madeFence)이다 — 사건에는 싣지 않고 줄 값에만 둔다(서버로 가지 않는다, 계정 잇기 설계 D8).
  function valueOf(type, event, nothingTouched = false, book = null) {
    const touches =
      type === EVENT_TYPES.excluded
        ? (touchesOf(state.groups.touching(event.targetId), event.targetId, index) ??
          (nothingTouched ? { units: [], skills: [] } : null))
        : null;
    return { kind: 'event', event, ...(touches ? { touches } : {}), ...(book ? { book } : {}) };
  }

  function store(type, event, valueFor) {
    // 같은 제시의 바로 앞 답(이 기록부가 만든 것) — 저장 중이면 기다리고, 이미 실패했으면 append가 거절한다(§18-4 H1: 둘 다).
    const attempt = type === EVENT_TYPES.attempted;
    const before = attempt ? (state.lastAttempt.get(event.presentationId) ?? null) : null;
    if (attempt) state.lastAttempt.set(event.presentationId, event.id);
    // 이 사건을 만든 때의 지우기 세대 — 부모의 저장을 기다리는 사이 다른 탭이 비우고 이 탭이 새 세대를 읽었어도, 그 세대로 막이를 건다(GB2).
    // 사건의 몫(체험 표시 게임)과 그 앱의 차례도 함께 잡는다 — 막이는 코치가 아니라 사건의 몫으로 건다(개정안 5-2).
    const fence = madeFence(event);
    state.made.set(event.id, fence);
    const run = () => append(type, event, valueFor(fence.book), before, fence);
    const waits =
      type === EVENT_TYPES.excluded
        ? [...state.inflight.values()]
        : [state.inflight.get(parentOf(event)), before && state.inflight.get(before)].filter(
            Boolean,
          );
    const result = waits.length ? Promise.allSettled(waits).then(run) : run();
    state.inflight.set(event.id, result);
    result.finally(() => {
      if (state.inflight.get(event.id) === result) state.inflight.delete(event.id);
    });
    return result;
  }

  // 꼬리를 읽는 사이 통째로 다시 읽었으면(비우기 · 막이 · 치운 표시) 그 꼬리는 낡았다 — 버린다. 받으면 지운 제시가 메모리 사본에 되살아나,
  // 앞 세대에 지은 부모를 남은 것으로 보는 막이(clearedSince)가 그 자식을 새 세대에 썼다(GC1 묶음 GPT GA2). 버린 뒤에는 다시 읽은 자리부터
  // 꼬리를 한 번 더 읽는다 — 다시 읽기의 꼬리가 아직 오지 않았는데 돌아가면, 그사이 다른 탭이 저장한 사건을 모른 채 계정 비우기의 0 걸음이
  // 대기열을 세어 다시 묻지 않고 서버를 비웠다(입구 다시 검수 GPT GB1). 세 번 거듭 밀리면 통째로 다시 읽게 해 둔다 — 부르는 refresh가 곧
  // 다시 읽는다.
  async function readTail() {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const round = state.readRound;
      const rows = await port.range(state.readKey);
      if (round !== state.readRound) continue;
      // 그사이 같은 차례의 다른 꼬리 읽기가 받은 데(seen)까지는 다시 받지 않는다 — 늦게 온 앞 수신 표지가 시계를 앞 차이로 되돌렸다(입구
      // 다시 검수 -b GPT GA3). 받는 동안은 기다리지 않으니 이 사이에 다른 읽기가 끼지 않는다.
      const seen = state.readKey;
      for (const row of rows) {
        if (row.key <= seen) continue;
        accept(row);
        state.readKey = Math.max(state.readKey, row.key);
      }
      return;
    }
    state.resync = true; // 꼬리 읽기가 거듭 밀렸다(입구 다시 검수 GPT GB1)
  }

  // 꼬리를 읽는다 — 다른 탭의 치운 표시 · 새 세대의 비움 표지를 만났으면 포트를 통째로 다시 읽는다(A6 · 단계 4 계획 §22-4). 손님 기록부는
  // 다시 읽은 뒤 요약을 그 자리에서 다시 접는다(비운 저장소의 보기 바탕이 비지 않게). 새 세대를 읽었으면 셸에 한 번 알린다.
  async function refresh() {
    await readTail();
    let reloaded = false;
    for (let guard = 0; state.resync && guard < 3; guard += 1) {
      await reload();
      reloaded = true;
    }
    if (reloaded && guest) foldLocal();
    noticeCleared();
    noticeAppCleared();
  }

  // 다른 탭이 치웠다 — 메모리 사본을 버리고 포트를 통째로 다시 읽는다. 표지를 읽기 전에 치워진 사건이 받은 표지 없이 남아 두 번
  // 얹히지 않게(§18-5-5 A6). 다시 읽은 스냅숏 뒤에 끝난 덧붙이기는 꼬리로 한 번 더 읽는다.
  async function reload() {
    const rows = await port.read();
    resetRead(state);
    preMarks(state, rows);
    for (const row of rows) {
      accept(row);
      state.readKey = Math.max(state.readKey, row.key);
    }
    state.resync = false;
    state.settledMarks = state.appMarks.length;
    await readTail();
  }

  // 표지 · 사본 지우기를 쓴 뒤 — 통째로 다시 읽어 옮긴 책의 몫을 다시 가르고, 손님 요약을 그 자리에서 접는다. 쓰기는 이미 커밋됐다 — 다시 읽기가
  // 실패해도 쓰기를 실패로 돌리지 않고 다음 꼬리 읽기가 통째로 다시 읽게 해 둔다(settleCleared와 같다).
  async function settleRows() {
    try {
      await reloadSettled();
      if (guest) foldLocal();
    } catch {
      state.resync = true;
      health?.note('save', { ok: false, code: 'BOOK_RELOAD', dependent: true });
    }
  }

  // 이 앱만 비우기(미리 서울 기록 약속 개정안 5-2). 손님 저장소에서 그 앱의 몫(체험 표시 사건과 표시 없는 옛 몫, 그 자손 끝까지 — app.mjs)과
  // 손님 요약 사본 모두와 그 앱의 앞 비운 줄을 지우고, 그 앱의 차례를 올리고, 비운 줄 { kind: 'app-cleared', app, turn, at }을 덧붙인다 — 막이
  // 트랜잭션 하나(지울 것은 그 안에서 고른다, dropMoved와 같은 짜임). 저장소의 세대는 올리지 않는다(순간 맞춤 내용 기억 · WORLD의 손님 판 기록
  // · 나의 서울 드라마의 줄 기록이 세대를 열쇠로 쓴다). 지울 것이 없어도 차례는 올린다 — 저장 중이던 그 앱의 답이 비운 뒤 늦게 쓰이지 않게(앱
  // 차례 막이). 비우기 자신은 세대만 막이로 걸고 어긋나면 세 번까지 다시 한다(fencedTurn). 비움 표지(cleared)를 쓰지 않으므로 옛 로그의
  // 바닥과 옮긴 장부 칸은 그대로다. 비운 뒤 남은 기록으로 손님 요약을 다시 접고(손님은 치우지 않아 잃는 근거가 없다), 스스로 비운 것도
  // onAppCleared로 알린다(같은 문서의 같은 게임 판도 버린다). { dropped, point } — point는 비운 뒤의 자리 { gen, turn }.
  // to를 주면 새 차례는 그 값이다 — 트랜잭션 안에서 읽은 차례보다 크지 않으면 아무것도 지우지 않고 dropped 0과 지금 자리로 답한다(제품이
  // 끊긴 비우기를 마저 할 때 — 개정안 5-6 엔진 따라잡기, 그사이 쌓인 새 답을 다시 지우지 않게).
  // 계정 저장소(서버 길)도 같은 트랜잭션으로 그 앱의 몫을 지운다(계정 잇기 설계 D7 기기의 비우기 · 다른 기기의 따라잡기) — 손님 요약 사본
  // 대신 서버 요약 사본(요약 줄과 옛 꼴 받은 표지에 실린 요약)을 버려 다음 받기가 통째로 받는다. 비운 직후 다음 받기 전에 연 판이 비우기
  // 전 요약으로 고르지 않게(설계 5-A13). 손님 저장소에서는 옮긴 책의 몫(그 계정의 것)을 남긴다(5절 「비우기 둘」).
  async function clearApp({ app, to = null }) {
    if (!TAGGED_APPS.includes(app))
      throw new TypeError(`Atlas record: 체험 표시를 켜지 않은 게임의 비우기(${String(app)})`);
    if (to !== null && !(Number.isSafeInteger(to) && to >= 1))
      throw new TypeError(`Atlas record: 비울 차례 to는 1 이상의 정수다(${String(to)})`);
    requireSwap();
    if (port.appTurns !== true)
      throw Object.assign(new Error('Atlas record: 이 저장소는 앱 차례를 모른다'), {
        code: 'STORAGE_UNSUPPORTED',
      });
    return fencedTurn(async () => {
      const out = { dropped: 0, turn: null };
      const decide = appClearPlan({ app, guest, at: stamp(), out });
      // 막이로 건 세대가 비운 자리의 세대다 — 저장을 기다리는 사이 꼬리 읽기가 새 세대를 들었어도 그 세대로 적지 않는다.
      const gen = state.gen;
      await port.swap({ expect: gen, app, to, plan: decide });
      await settleCleared(gen);
      noticeAppCleared();
      return { dropped: out.dropped, point: { gen, turn: out.turn } };
    });
  }

  return {
    async load() {
      const rows = await port.read();
      preMarks(state, rows);
      for (const row of rows) {
        accept(row);
        state.readKey = Math.max(state.readKey, row.key);
      }
      state.resync = false; // 처음부터 통째로 읽었다 — 앞의 치운 표시는 다 반영됐다
      state.settledMarks = state.appMarks.length;
      state.noticed = state.gen; // 처음 읽은 세대는 알리지 않는다
      state.appNoticed = { ...state.turns }; // 처음 읽은 앱 차례도 알리지 않는다
      if (guest) await refoldGuest();
      return this;
    },
    // 다른 탭 · 게임 틀이 덧붙인 꼬리만 읽는다.
    refresh,
    get revision() {
      return revision;
    },
    get summary() {
      return baseOf(state);
    },
    edition,
    clock: state.clock,

    // 사건 하나를 만들어 저장한다. 돌려주는 stored는 저장이 끝난 뒤의 값(true면 근거, false면 근거가 아니다).
    // nothingTouched: 판 응답을 빼는 제외만(위 valueOf).
    add(type, fields, { nothingTouched = false } = {}) {
      const atMs = state.clock.next();
      const id = nextId(state, atMs, tag);
      const event = createEvent(type, fields, { id, atMs, revision: guest ? 0 : revision });
      if (type === EVENT_TYPES.presented) state.families.set(id, event.familyKey);
      return {
        event,
        stored: store(type, event, book => valueOf(type, event, nothingTouched, book)),
      };
    },

    // 보낼 대기열 — 받은 표지가 없고 버리지 않은 내 2판 사건(만든 차례). skip은 이 세션에 건너뛸 번호들(서버가 번호 없이 묶음째
    // 돌려보낸 사건을 가려낸 것 — 버리지 않는다)이고, 그것에 기댄 사건(부모 사슬 — 그 제시의 전달 · 도움 · 답, 그것들을 겨눈 제외,
    // 그 결정의 마침 · 응답)도 함께 건너뛰고 그 너머를 읽는다(단계 4 §18-5-2 R12 · R13). 부모 없이 보내면 서버가 EVENT_LINK로 빼고
    // 기기가 그것을 버려, 부모가 올라간 뒤에도 다시 가지 않았다(s9). 부모는 늘 앞 열쇠라 한 번 훑기로 사슬이 다 걸린다.
    // 같은 제시의 자식(전달 · 도움 · 답)은 앞 자식에도 기댄다 — 하나를 건너뛰면 그 제시의 뒤 자식도 건너뛴다(고르기와 같은 앞머리 규칙).
    // 1번 없이 2번을 보내면 서버가 EVENT_LINK로 짚어 기기가 멀쩡한 2번을 영구히 버렸고(GPT 끝 판 GE2 · 카본 E2), 건너뛴 도움 없이 답만
    // 올라가면 서버 요약에 혼자 맞힌 답으로 굳는다(설계 주인 11-13).
    // accepts(서버가 받기 답에 알린 고를 칸 — 올리기 문, 미리 서울 기록 약속 개정안 5-2)를 주면 체험 표시를 켠 게임의 표시 없는 옛 몫과 그
    // 자손은 늘(기기 안의 근거로만), app 칸이 실린 사건과 그 자손은 accepts에 'app'이 없는 동안 건너뛴다(버리지 않는다 — 건너뛴 것처럼 자손과
    // 같은 제시의 뒤 자식도 함께). 주지 않으면(null) 지금처럼 모두 센다 — 올리기의 「지금 보낼 수 없는 사건」 수가 그 차이로 이것을 센다.
    unsent(limit = 256, skip = null, { accepts = null } = {}) {
      const blocked = new Set(skip ?? []);
      const stalled = new Set(); // 자식 하나가 건너뛰어진 제시
      const out = [];
      for (const item of [...state.held.values()].sort((a, b) => a.key - b.key)) {
        const event = item.event;
        if (!isCurrent(event) || state.acks.has(event.id) || state.dropped.has(event.id)) continue;
        gate(event, accepts, blocked);
        if (skipped(event, blocked, stalled)) continue;
        out.push(event);
        if (out.length >= limit) break;
      }
      return out;
    },

    // 요약을 받을 기준(GET · POST의 since) — 지금 계정 요약의 판 묶음 · 줄 차례 · 세대 표지. gen이 없는 요약(gen 전에 받은 것)이면 gen을
    // 싣지 않는다 — 서버는 gen이 다르면 통째로 준다(§18-5-4 R17). 요약이 없으면 null(통째로).
    since() {
      const summary = state.summary;
      if (!summary) return null;
      return {
        edition: summary.edition,
        seq: summary.lineSeq,
        ...(summary.gen ? { gen: summary.gen } : {}),
      };
    },

    // 받은 요약의 자리(단계 4 계획 §21-22 — 학습일 답의 견주기) — 계정 기록부가 서버에서 받은 요약의 { edition, gen, foldedUntil }.
    // 손님 기록부(손님과 동의를 끈 계정)와 아직 받은 요약이 없는 계정은 null이다. 받은 요약이 바뀐 뒤에만 바뀐다.
    received() {
      const summary = state.summary;
      if (guest || !summary) return null;
      return {
        edition: summary.edition,
        gen: summary.gen ?? null,
        foldedUntil: summary.foldedUntil,
      };
    },
    // 받은 요약의 처음 장부 칸(단계 4 계획 §21-22) — 서버 길 계정의 summary().carried. 손님 기록부는 null(코치가 사건에서 짓는다).
    receivedCarried() {
      return guest ? null : (state.summary?.carried ?? null);
    },

    // 서버의 답 하나 — 받은 표지 · 누른 것 · 버린 것 · 요약을 한 기록으로 덧붙인다.
    async receive({
      accepted = [],
      clamped = [],
      rejected = [],
      rejectedCode = 'EVENT_REVISION', // 서버가 뺀 까닭 — 옛 동의 판(409) 또는 부모 · 차례가 맞지 않음(EVENT_LINK)
      summary = null,
      serverTime = null,
    }) {
      // 서버 시각을 받은 것(serverTimed — 치우기는 그 뒤에만, A6)은 시계를 실제로 맞춘 뒤에 켠다. 먼저 켜면 덧붙이기가 일시 실패했을 때
      // 시계는 안 맞췄는데 켜져, 앞선 기기 시계로 치우거나 미래의 치운 시각이 남았다(카본 끝 판 둘째 F1 · 설계 주인 11-13).
      const next = nextSummary(state, summary);
      // 달라진 것이 없는 답(받은 표지 · 누른 것 · 버린 것 · 새 요약이 없는 GET)은 기록을 쓰지 않는다 — 빈 표지가 쌓이고 다른 탭을
      // 깨웠다(단계 4 §18-5-5 B5). 서버 시각과의 차이만 이 기록부의 시계에 맞춘다.
      if (!accepted.length && !clamped.length && !rejected.length && !next) {
        if (Number.isFinite(serverTime)) {
          state.clock.sync(serverTime);
          state.serverTimed = true;
        }
        return baseOf(state);
      }
      const values = answerValues({ accepted, clamped, rejected, serverTime, next }, now);
      const keys = await put(values);
      values.forEach((value, i) => accept({ key: keys[i], value })); // 서버 시각을 실은 표지가 시계를 맞춘다(takeAck)
      if (Number.isFinite(serverTime)) state.serverTimed = true;
      if (rejected.length) noteSave(health, false, rejectedCode);
      // 앞 요약 행 지우기만 실패하면(정리 트랜잭션의 일시 오류 · 닫힘) 이미 덧붙이고 얹은 답을 실패로 올리지 않는다 — 계기에만 따로 남기고,
      // 남은 행은 다음 새 요약을 받을 때 지운다(지우기는 remove가 된 뒤에만 rows에서 뺀다 — 카본 끝 판 둘째 F2 · 설계 주인 11-13).
      if (next)
        try {
          await dropRows(state.summaryRows, state.summaryKey);
        } catch {
          noteSave(health, false, 'SUMMARY_DROP');
        }
      return baseOf(state);
    },

    // 서버가 접은 요약 위에 아직 요약에 안 든 내 사건을 얹은 보기(단계 2의 보기 꼴).
    view() {
      const base = baseOf(state);
      const own = base && base.edition === edition() ? ownOf(state, index) : [WAIT];
      const result = overlay(viewOf(base), own, memory, params, {
        familySkills: state.groups.familySkills(base),
        lookup: () => null,
      });
      for (const [family, at] of state.failed)
        if (!result.met.has(family)) result.met.set(family, at);
      return result;
    },

    // 고르기가 세는 「낸 것」 기록(설계 §5-4 한도 세기) — 요약의 최근 이틀 표 + 아직 요약에 안 든 내 2판 제시.
    // 줄마다 사건 번호(id)를 남긴다 — 코치가 판을 다시 세울 때 「낸 것 전부 − 이 판 일지에서 다시 돌릴 내 제시 번호」로 센다
    // (시각으로 가르면 탭 · 기기 시계 차이와 같은 밀리초로 어긋났다, 단계 4 §16). 번호가 없는 요약 줄은 겹치지 않게 따로 두고 그대로 낸다.
    issued() {
      const rows = new Map((baseOf(state)?.issued ?? []).map((row, i) => [row.id ?? `#${i}`, row]));
      for (const id of pendingIds(state)) {
        const event = state.held.get(id).event;
        if (isIssued(event)) rows.set(id, issuedRow(event));
      }
      const floor = now() + state.clock.offsetMs - ISSUED_KEEP_MS;
      return [...rows.values()]
        .filter(row => row.at >= floor)
        .map(({ id, at, review, units }) =>
          id === undefined ? { at, review, units } : { id, at, review, units },
        );
    },

    // 손님: 판 끝처럼 지금 든 사건까지 요약을 바로 접어 둔다(새 사건이 없으면 그대로 — 단계 4 판 끝 칸 견주기, 11-11). 계정은 서버가 접는다.
    refold: () => (guest ? refoldGuest() : Promise.resolve()),
    // 지금 저장 중인 사건(부모를 기다리는 자식까지)이 다 끝날 때까지 — 올리기 · 다른 탭에 알리기 전에 부른다.
    async saved() {
      while (state.inflight.size) await Promise.allSettled([...state.inflight.values()]);
    },
    pending: () => pendingIds(state),
    // 호스트가 차례 안에서 일을 시작하고 끝낼 때(§18-5-1 R1) — 그 동안 기록부는 차례를 다시 청하지 않는다.
    enterTurn() {
      state.turnDepth += 1;
    },
    leaveTurn() {
      state.turnDepth = Math.max(0, state.turnDepth - 1);
    },
    // 뒤에서 도는 손님 요약 저장이 끝날 때까지(호스트가 포트를 닫기 전 · 시험).
    localSaved: () => state.saving ?? Promise.resolve(),
    // 치울 때가 됐나 — 이 세션에 서버 시각을 받았고, 마지막 치우기(어느 탭이든)에서 하루가 지났다(A6 · §18-3 「하루 한 번」).
    compactDue: () =>
      !guest && state.serverTimed && now() + state.clock.offsetMs - state.sweptAt >= SWEEP_EVERY_MS,
    has: id => state.held.has(id),
    heldEvent: id => state.held.get(id)?.event ?? null,
    heldEvents: () =>
      [...state.held.values()].sort((a, b) => a.key - b.key).map(item => item.event),
    // 든 사건(든 차례 — { event, touches, key, position }) — 대조 시험이 처음부터 지은 값과 견줄 때만 읽는다. 고치지 않는다.
    heldItems: () => [...state.held.values()],
    // 단위마다의 근거 줄 전부(30일째 문장 — 단계 4 계획 §21-7). 든 사건 전부(저장이 끝난 사건 — 아직 요약에 접히지 않은 내 답 포함)를 요약
    // 접기와 같은 어댑터 · 근거 줄(rowsOfGroup)로 짓고, 단위 줄과 본인 말 줄만 서버 저장소와 같은 근거 줄 꼴로 단위마다 모은다(세기는
    // record/lookback.mjs의 unitLookback이 서버 읽기와 같이 한다 — §21-22). 저장 중인 사건은
    // 저장이 끝나면 든다(판 끝의 folded가 그 저장을 기다린다). 사건을 치우지 않는 기록부(손님과 동의를 끈 계정)만 처음부터 다 든다 — 계정
    // 기기는 이틀 치만 들어 코치가 부르지 않는다(서버 길은 서버의 돌아보기 읽기).
    unitRows() {
      const byUnit = new Map();
      for (const id of state.groups.all().keys())
        for (const row of state.groups.rows(id)) {
          if (row.kind !== 'unit' && row.kind !== 'say') continue;
          if (!byUnit.has(row.unit)) byUnit.set(row.unit, []);
          byUnit.get(row.unit).push(row);
        }
      return byUnit;
    },
    // 계열마다의 만남 줄 전부와 그 만남이 든 제시의 판 번호(예상 급수의 근거 — 단계 4 계획 §21-23의 2). 든 사건 전부를 unitRows와 같은
    // 어댑터 · 근거 줄(rowsOfGroup)로 짓고, 만남 · 장부 줄만 서버 저장소와 같은 꼴로 계열마다 모은다(셈은 record/first.mjs가 서버 읽기와
    // 같이 한다). setOf(key) = 그 만남(답)이 든 묶음의 머리가 2판 제시이면 그 판 번호, 아니면 null(옛 꼴 제시 · 장부 · 본인 말).
    // 사건을 치우지 않는 기록부(손님과 동의를 끈 계정)만 처음부터 다 든다 — 계정 기기는 이틀 치만 들어 코치가 부르지 않는다.
    meetRows() {
      const families = new Map();
      const sets = new Map();
      for (const [id, group] of state.groups.all())
        addMeetRows(group, state.groups.rows(id), families, sets);
      return { families, setOf: key => sets.get(key) ?? null };
    },
    acked: id => state.acks.get(id),
    // 코치가 읽는 묶음(읽기 전용 — 자식 · 제외는 포트 열쇠 차례, coach/record.mjs의 측정 · 놓침 기록 · 소리 전달). 고치지 않는다.
    familyGroups: family => state.groups.familyGroups(family),
    groups: () => state.groups.keyedGroups(),
    group: id => state.groups.keyedGroup(id),

    // 오래되고 서버가 접은 사건 · 지난 표지 기록을 치운다. 답이 아직 안 달린 제시와 얹을 사건의 부모는 둔다.
    // 먼저 남길 표지 · 요약을 한 기록으로 덧붙이고 나서 앞 기록을 지운다(그 사이 끊겨도 겹친 표지는 해가 없다).
    // 지우는 것은 이 스냅숏에 담은 차례(seen)까지다 — 다른 탭이 그 뒤에 덧붙인 표지 · 사건은 남긴다(아르곤 끝 판 D3).
    // 치우기는 이 세션에 서버 시각을 한 번 받은 뒤에만 한다 — 틀린 기기 시계로 이틀을 재지 않게(§18-5-5 A6). 합친 표지에 치운 표시를
    // 싣는다 — 다른 탭은 그것을 만나면 포트를 통째로 다시 읽는다.
    async compact() {
      if (guest || !state.serverTimed) return 0;
      await refresh();
      const seen = state.readKey;
      const at = Math.round(now() + state.clock.offsetMs);
      const gone = new Set(staleIds(state, at - KEEP_MS));
      const kept = id => state.held.has(id) && !gone.has(id);
      const value = {
        kind: 'ack',
        acks: [...state.acks].filter(([id]) => kept(id)),
        clamped: [...state.clamped].filter(kept),
        dropped: [...state.dropped].filter(kept),
        offsetMs: state.clock.offsetMs,
        swept: { at },
      };
      // 지금 요약이 지울 ack(옛 꼴)에서 왔으면 요약 기록을 같은 덧붙이기에 함께 쓴다 — 하나뿐인 요약을 지우지 않게(GPT 끝 판 GE3).
      const carry =
        state.summary && !state.summaryRows.has(state.summaryKey)
          ? [{ kind: 'summary', summary: packSummary(state.summary) }]
          : [];
      const [keepKey, ...carried] = await put([value, ...carry]);
      state.ownSweeps.add(keepKey);
      accept({ key: keepKey, value });
      carried.forEach((key, i) => accept({ key, value: carry[i] }));
      const isStale = row =>
        row.key <= seen &&
        (row.value.kind === 'ack' || (row.value.kind === 'event' && gone.has(row.value.event.id)));
      await port.remove((await port.read()).filter(isStale).map(row => row.key));
      for (const id of gone) state.held.delete(id);
      if (gone.size) state.groups.rebuild(state.held.values(), entryOf);
      return gone.size;
    },

    // 손님 로그를 계정 Z로 옮길 계획(§18-5-3 — 경계 둘을 다 지난 것만). 옛 꼴은 열쇠 경계 뒤의 것을 그대로 돌려준다 — 기준 시각으로
    // 고르는 지금 판의 규칙(guestLearningEvents)은 제품이 건다(옛 POST로 먼저 · 부모 먼저). 2판은 그 계정의 지금 판으로 도장을 찍고,
    // 제외의 닿는 줄 메모(touches)를 함께 낸다. until은 이 계획을 고른 읽은 자리(옮김 표지에 적는다) — 고르는 것도 읽은 자리까지만이다
    // (내 덧붙이기는 읽은 자리를 올리지 않는다 — 고른 것보다 작은 until이 적히면 다음에 같은 것을 또 고른다, A4와 같은 규칙). 부르는 쪽이
    // 꼬리부터 읽는다(move.mjs). watermarks: { others, all } — 남이 다녀간 기준 시각 · 자기 결정까지 든 기준 시각(제품의 deviceWatermark).
    // 옮긴 뒤에는 move.mjs가 실제로 옮긴 2판 번호(함께 간 2판 제외 포함)와 옛 POST로 실제로 보낸 옛 꼴 번호를 옮김 표지(ids)에 적는다 —
    // 다음 고르기에서 경계 뒤 자식 · 제외가 그 부모를 따라간다.
    // 체험 표시를 켠 게임의 몫(표시 없는 옛 몫 포함, 그 자손까지 — app.mjs)은 고르지 않고 손님 저장소에 남긴다(미리 서울 기록 약속 개정안
    // 5-2). 그 몫은 계정 잇기 묶음이 그 앱의 옮기기를 정할 때까지 손님 기기를 떠나지 않는다 — 그래서 그 앱의 손님 비우기가 모두 지울 수 있고,
    // 옮김 표지의 ids에도 들지 않아 그 계정의 비우기(dropMoved)가 지우지 않는다. 읽은 자리(until)는 남긴 몫까지 지나간다.
    guestUpload(accountRevision, { account = null, watermarks = {} } = {}) {
      const until = state.readKey;
      const items = [...state.held.values()]
        .filter(item => item.key <= until && appOf(item.event, findHeld) == null)
        .sort((a, b) => a.key - b.key);
      const edge = keyEdge(state.marks, account);
      const current = pickCurrent(
        items.filter(item => isCurrent(item.event)),
        {
          edge,
          moved: movedIds(state.marks, account, accountRevision),
          others: watermarks.others ?? 0,
          all: watermarks.all ?? 0,
        },
      );
      const legacy = items
        .filter(item => !isCurrent(item.event) && item.key > edge)
        .map(item => item.event);
      // 이번 옛 꼴 후보를 겨눈 2판 제외 — 옛 POST가 그 사건을 실제로 보냈을 때만 같은 회차에 함께 간다(move.mjs). 위 고르기에서는 겨눈
      // 옛 꼴이 picked에 없어 못 가고, 다음 회차에는 열쇠가 until 앞이라 못 가 기기에서 거둔 답이 계정에 남았다(설계 주인 11-13 — GPT
      // 다시 GA2 (b)). 앞서 보내 ids에 든 옛 꼴을 겨눈 것은 위 고르기의 지금 규칙(경계 뒤 · others 뒤)이다. 제외를 겨눈 제외는 없어(linkOk)
      // 사슬은 한 겹이다.
      const candidates = new Set(legacy.map(event => event.id));
      const chosen = new Set(current.map(item => item.event.id));
      const alongside = items.filter(
        item =>
          item.event.type === EVENT_TYPES.excluded &&
          isCurrent(item.event) &&
          candidates.has(item.event.targetId) &&
          !chosen.has(item.event.id),
      );
      const stamp = item => ({ ...item.event, revision: accountRevision });
      return {
        until,
        legacy,
        current: current.map(stamp),
        legacyExclusions: alongside.map(stamp),
        touches: new Map(
          [...current, ...alongside].filter(i => i.touches).map(i => [i.event.id, i.touches]),
        ),
      };
    },

    // 경계 표지를 쓴다(손님 저장소 — §18-5-3). 차례 안에서 부른다(호스트의 move 일).
    async mark({ mark, account = null, revision = null, until = null, ids = null }) {
      if (!MARKS.has(mark)) throw new TypeError(`Atlas record: 모르는 표지 ${mark}`);
      if (mark !== 'logout' && account == null) throw new TypeError('Atlas record: 계정 없는 표지');
      const value = {
        kind: 'mark',
        mark,
        ...(account != null ? { account } : {}),
        ...(Number.isSafeInteger(revision) ? { revision } : {}),
        ...(Number.isSafeInteger(until) ? { until } : {}),
        ...(mark === 'moved' && Array.isArray(ids) ? { ids: [...new Set(ids.filter(isId))] } : {}),
        at: Math.round(now() + state.clock.offsetMs),
      };
      const [key] = await put([value]);
      accept({ key, value });
      return key;
    },
    marks: () => state.marks.map(mark => ({ ...mark })),
    // 옮김 표지에 적힌 번호(판과 상관없이) — account를 주면 그 계정의 것만. 옛 기록 옮기기는 이 번호를 「이미 있음」으로 보고(단계 4 계획 §22-4 —
    // 카본새1 · Fable새1), 계정 비우기의 넷째 걸음은 그 계정의 것을 지운다.
    movedIds: (account = null, before = null) => movedIdsOf(account, before),
    // 가장 늦은 비움 표지 { gen, at, legacy, carried }의 사본(비운 적이 없으면 null)과 지금 읽은 지우기 세대.
    cleared: () =>
      state.cleared
        ? {
            ...state.cleared,
            legacy: state.cleared.legacy ? { ...state.cleared.legacy } : null,
            carried: state.cleared.carried
              ? {
                  ...state.cleared.carried,
                  families: [...state.cleared.carried.families],
                  items: [...state.cleared.carried.items],
                  cells: state.cleared.carried.cells?.map(row => ({ ...row })) ?? null,
                }
              : null,
          }
        : null,
    generation: () => state.gen,
    // 가장 늦은 치우기의 시각(0 = 치운 적 없음) — 놓침 기록(answerLog)의 창 경계를 이것으로 정한다(단계 4 계획 §25-5 floor).
    sweptAt: () => state.sweptAt,

    // 손님 저장소 비우기(단계 4 계획 §22-4 손님 1 — 설계 주인 답 2). 사건 · 요약 사본 · 옮기기 표지를 한 트랜잭션으로 지우고 비움 표지
    // { gen, at, legacy, carried: null }을 쓴다. 저장소를 다시 만들지 않고 안에서 비우므로 열쇠 번호는 이어지고 이름도 그대로다. legacy는 옛 로그의
    // 바닥의 epoch({ epoch } — 모르면 epoch null, 옛 로그가 없으면 legacy 자체가 null)이고 바닥 시각은 이 표지의 시각이다. 다른 탭이 먼저 비웠으면
    // (막이) 다시 읽고 두 번까지 더 한다. 이 기록부가 들던 쓰기 상태(저장 실패 · 앞 답 · 계열)도 비운다. 같은 문서의 코치 은퇴는 입구가 한다.
    async clear({ legacy = null } = {}) {
      if (!guest) throw new TypeError('Atlas record: 계정 저장소는 서버 비우기로 판을 올려 비운다');
      requireSwap();
      return fencedTurn(async () => {
        const gen = state.gen + 1;
        const at = stamp();
        const floor = legacy ? { epoch: legacy.epoch ?? null, at } : null;
        const value = { kind: 'cleared', gen, at, legacy: floor, carried: null };
        // 옮긴 책의 사건과 이 앱 옮김 표지는 남긴다 — 그 계정의 몫이다(계정 잇기 설계 5절 「비우기 둘」). 나머지는 모두 지운다(앱 머리 기록은
        // 포트가 지킨다). 남길 것은 비우는 트랜잭션이 읽은 줄에서 고른다.
        const decide = rows => {
          const books = bookIndex(rows);
          const kept = ({ value: row }) =>
            isAppMark(row) || (row?.kind === 'event' && books.away(row));
          return {
            remove: rows.filter(each => !kept(each)).map(each => each.key),
            append: [value],
          };
        };
        const [key] = await port.swap({ expect: state.gen, gen, plan: decide });
        for (const table of [state.unsaved, state.failed, state.families, state.lastAttempt])
          table.clear();
        await settleCleared(gen);
        return { gen, key };
      });
    },

    clearApp,

    // 이 기록부가 아는 그 앱의 비운 자리 { gen, turn }(개정안 5-2 clearPoint) — 손님 기록부만. 통째로 읽거나 꼬리에서 비운 줄을 읽을 때 바뀐다.
    // 꼬리 읽기가 거듭 밀려 통째로 다시 읽을 차례가 남았으면(resync) 지금 자리를 모른다 — null.
    appPoint(app) {
      if (!guest || state.resync) return null;
      return { gen: state.gen, turn: turnOf(state.turns, app) };
    },

    // 판의 결정과 마침을 한 번만 쓰는 꼬리 계획(port.mjs append의 after · plan)을 아는 저장소인가(개정안 5-1). 모르는 포트로는 판 종류를
    // 밝힌 코치를 세우지 않는다(coach/index.mjs).
    tailPlan: port.tailPlan === true,

    // 판의 결정과 마침을 한 번만 쓴다(개정안 5-1 「한 판에 결정 하나, 한 결정에 마침 하나」). 판 종류를 밝힌 코치의 결정 · 마침 쓰기(첫 제시의
    // 결정, 세션의 다시 쓰기, 닫기, 갚을 마침)가 모두 이 길이다. 막이(세대와 그 판의 몫의 앱 차례 — point { gen, turn }을 주면 그 자리, 아니면
    // 이 기록부가 아는 지금 자리)를 대조하는 그 트랜잭션에서 읽은 자리 뒤의 꼬리를 읽어(포트의 꼬리 계획), 든 사건과 그 꼬리에 그 판의 결정이
    // 있으면 결정을 쓰지 않고 그 결정에 마침이 있으면 마침을 쓰지 않는다. 쓰지 않은 것은 이미 있는 번호로 답한다. 결정이 없으면 variant로
    // 결정부터 쓰고 마침을 단다 — 둘은 한 트랜잭션이라 부모 없는 마침이 남지 않는다. complete가 거짓이면 결정만 맞춘다. app은 사건에 싣는
    // 체험 표시다. 돌려주는 값 { reserved, done } — reserved는 이번에 쓰면 쓸 번호 { decisionId, completionId }(부르는 자리에서 바로 안다),
    // done은 { ok, decisionId, completionId, wrote, code }의 약속이다(던지지 않는다). 막이에 걸리면(다른 탭이 저장소나 그 앱을 비워 그 판이
    // 지워졌다) 통째로 다시 읽고 code STORE_CLEARED · APP_CLEARED로, 저장소가 실패하면 STORAGE_ERROR로 ok 거짓이다.
    settleSet({
      experienceId,
      setId,
      variant,
      complete = true,
      app = null,
      point = null,
      decisionId = null,
    }) {
      requireTailPlan();
      const reserve = () => {
        const atMs = state.clock.next();
        return { id: nextId(state, atMs, tag), atMs };
      };
      const tagged = fields => (app == null ? fields : { ...fields, app });
      const share = shareOf(tagged({ experienceId, setId }));
      const { fence, kept } = setFence(share, point, decisionId);
      const book = rootBook(share);
      // 그 결정을 아직 맞추지 못했으면(저장 중 · 실패) 그 번호로 쓴다. 결정이 저장 중일 때 닫고 그 저장만 실패하면 마침의 트랜잭션이 새
      // 번호로 결정을 써서, 닫기가 돌려준 결정이 저장된 마침의 결정과 달랐다(엔진 검수 GPT GA5).
      const ids = {
        decision: kept?.setId === setId ? kept.at : reserve(),
        completion: complete ? reserve() : null,
      };
      // 갚을 마침(point를 준 맞추기 — completeSet)은 결정 번호를 돌려받아 다시 넘기는 길이 없으니 잡아 두지 않는다. 저장이 거듭 실패하면 다시
      // 쓰지 못할 번호만 쌓였다(다시 검수 GPT GA2).
      if (point == null) state.decisions.set(ids.decision.id, { setId, at: ids.decision });
      const made = (type, fields, at) =>
        createEvent(type, tagged(fields), {
          id: at.id,
          atMs: at.atMs,
          revision: guest ? 0 : revision,
        });
      const outcome = { decisionId: null, completionId: null, values: [] };
      const gone = goneDecision(share, decisionId, kept);
      const plan = setPlan(
        { experienceId, setId, variant, complete },
        ids,
        made,
        outcome,
        book,
        gone,
      );
      const reserved = [ids.decision.id, ...(ids.completion ? [ids.completion.id] : [])];
      // 잡은 번호는 쓰기 전에 지은 때의 막이를 든다 — 저장 중인 마침에 단 자식(판 응답)도 그 마침의 몫과 차례로 막이를 건다. 자식의 칸만으로는
      // 몫을 모를 때(체험 표시를 끈 코치) 막이 없이 쓰여 비운 뒤에 부모 없는 응답이 남았다(엔진 검수 GPT GA1).
      for (const id of reserved) state.made.set(id, { ...fence, book: fence.book ?? book });
      const moved = movedSet(share, experienceId, setId, gone?.book ?? fence.book ?? book);
      const done = trackSet(
        writeOnce(plan, fence, outcome, reserved, moved),
        reserved,
        ids.decision.id,
      );
      return {
        reserved: { decisionId: ids.decision.id, completionId: ids.completion?.id ?? null },
        done,
      };
    },

    // 계정 비우기의 넷째 걸음(단계 4 계획 §22-4 올리는 계정 4 — 설계 주인 답 3). 그 계정의 옮김 표지 모두(판과 상관없이)의 번호와 그것에 기댄
    // 사건(자식 · 제외 — 부모 사슬, 남기면 부모 없는 사건이 된다)을 지운다. 같은 트랜잭션에서 손님 요약 사본을 지우고, 세대를 올리고, 지운
    // 「옮겨 오기 전 기록」의 계열 · 문항과 마지막으로 옮긴 때를 비움 표지의 carried에 더한다(Fable -c FA1 — 옛 장부가 새 번호로 다시 들지
    // 않게). 옛 로그의 바닥(legacy)은 앞 표지의 것을 그대로 잇는다 — 이 걸음은 바닥을 새로 두지 않는다. 옮김 표지와 로그아웃 뒤의 손님 사건 ·
    // 남의 계정으로 옮긴 사건은 둔다. 지울 것이 없으면 쓰지 않는다. { gen, dropped } — dropped는 지운 사건 수. before(그 비우기가 올린 새 판)를
    // 주면 그보다 앞선 판의 옮김 표지만 센다(F5 — 비운 뒤 새로 옮긴 사건은 둔다).
    async dropMoved({ account, before = null }) {
      if (!guest) throw new TypeError('Atlas record: 옮긴 사건은 손님 저장소에서 지운다');
      if (account == null) throw new TypeError('Atlas record: 계정 없는 옮긴 사건 지우기');
      requireSwap();
      return fencedTurn(async () => {
        const gen = state.gen + 1;
        const at = stamp();
        let dropped = 0;
        // 지울 것은 비우는 트랜잭션 안에서 고른다 — 따로 읽고 고르면 그 사이 다른 탭이 옮긴 제시에 이어 단 답이 고르기에서 빠져 부모 없는 답으로
        // 남았다(4-5 코드 검수 GPT GB1). 옮김 표지와 앞 비움 표지(바닥 · 옮긴 장부 칸)도 그 트랜잭션이 읽은 줄에서 읽는다.
        const decide = rows => {
          const { drop, events } = movedRows(rows, movedIn(rows, account, before));
          if (!events.length) return null;
          dropped = new Set(events.map(event => event.id)).size;
          const last = lastClearedIn(rows);
          const value = {
            kind: 'cleared',
            gen,
            at,
            legacy: last?.legacy ?? null,
            carried: carriedList(events, last?.carried ?? null),
          };
          return { remove: drop, append: [value] };
        };
        await port.swap({ expect: state.gen, gen, plan: decide });
        if (!dropped) return { gen: state.gen, dropped: 0 };
        await settleCleared(gen);
        return { gen, dropped };
      });
    },

    // 옛 엔진 비우기가 됐다(손님 2 · 계정 4b) — 바닥과 옮긴 장부 칸을 거둔다(단계 4 계획 §22-4 옛 로그의 바닥 — Fable -c FA3). 옛 로그와 그
    // 장부가 비었으니 그 뒤의 옛 사건과 장부는 모두 새것이다. 같은 세대의 비움 표지를 하나 더 쓴다 — 다른 탭은 같은 세대라 은퇴하지 않고 표지만
    // 새로 든다. 거둘 것이 없으면 쓰지 않는다(false). gen은 그 비우기가 쓴(또는 읽은) 세대다 — 지금 비움 표지가 그 세대일 때만 거둔다. 먼저
    // 시작한 비우기의 옛 로그 확인이 늦게 끝나도 그사이 다음 비우기가 둔 바닥을 걷지 않게(4-5 코드 검수 GPT).
    async liftFloor(gen) {
      await refresh();
      const cleared = state.cleared;
      if (!cleared || cleared.gen !== gen || (cleared.legacy == null && cleared.carried == null))
        return false;
      const value = {
        kind: 'cleared',
        gen: cleared.gen,
        at: cleared.at,
        legacy: null,
        carried: null,
      };
      const [key] = await put([value]);
      accept({ key, value });
      return true;
    },

    // ── 손님 책(계정 잇기 설계 D5 — app.mjs) ──
    // 이 탭의 그 앱 지금 책 이름 — 그 앱의 뿌리 사건이 지을 때 단다. null이면 이름 없이 짓는다(지금 손님 책의 것으로 친다).
    setBook(app, book) {
      if (!TAGGED_APPS.includes(app))
        throw new TypeError(`Atlas record: 체험 표시를 켜지 않은 게임의 책(${String(app)})`);
      if (book != null && (typeof book !== 'string' || book === ''))
        throw new TypeError('Atlas record: 책 이름은 빈 글자가 아닌 글자다');
      if (book == null) state.books.delete(app);
      else state.books.set(app, book);
    },
    // 그 앱의 비운 차례(계정 저장소는 따라잡은 서버의 그 앱 세대).
    appTurn: app => turnOf(state.turns, app),
    // 책 읽기(계정 잇기 설계 5절) — 지금 손님 책(옮김 표지가 없는 그 앱 사건)과 그 앱 옮김 표지마다 그 책의 그 앱 사건 수와 마지막 번호(포트
    // 열쇠 차례). 부르는 쪽이 꼬리를 먼저 읽는다.
    books(app) {
      const mine = item => rowApp(item, findItem) === app;
      const tally = items => {
        const sorted = items.filter(mine).sort((a, b) => a.key - b.key);
        return { count: sorted.length, last: sorted.at(-1)?.event.id ?? null };
      };
      const away = [...state.away.values()];
      return {
        current: tally([...state.held.values()]),
        marked: state.appMarks
          .filter(mark => mark.app === app)
          .map(mark => ({
            ...markOf(mark),
            ...tally(away.filter(item => bookIn(item, findItem) === mark.book)),
          })),
      };
    },
    // 이 앱 옮김 표지를 쓴다(계정 잇기 설계 D5 옮기기 4). 꼬리를 읽고, 막이(세대)를 건 트랜잭션 하나에서 같은 앱 · 같은 책의 표지가 있으면 쓰지
    // 않고 그 표지로 답한다. 없으면 표지 없는 그 앱 사건 가운데 책 이름이 다른 줄(이름 없는 옛 줄 · 비운 직후 옛 이름을 단 줄)에 그 책 이름을
    // 적어 다시 쓰고(열쇠 그대로) 표지를 덧붙인다 — 누가 먼저 썼든 한 책의 표지는 하나이고, 지금 책의 사건이 빠짐없이 그 이름을 단다. 다른
    // 탭이 저장소를 비웠으면(막이) 쓰지 않고 다시 읽은 뒤 그 거절을 던진다(요약이 바뀌었다 — 제품이 다시 묻는다). 차례 안에서 부른다.
    // { mark, existing } — mark는 그 책의 표지(열쇠 포함). 표지에는 진도도 이름도 싣지 않는다(D8).
    async markMoved({ app, id, account, revision, gen, book }) {
      if (!guest) throw new TypeError('Atlas record: 옮김 표지는 손님 저장소에 쓴다');
      const value = {
        kind: 'app-mark',
        mark: 'moved',
        app,
        id,
        account,
        revision,
        gen,
        book,
        at: stamp(),
      };
      const named = text => typeof text === 'string' && text !== '';
      const whole = n => Number.isSafeInteger(n) && n >= 0;
      if (!isAppMark(value) || !named(id) || !named(account) || !whole(revision) || !whole(gen))
        throw new TypeError('Atlas record: 옮김 표지의 꼴이 틀렸다');
      requireSwap();
      await refresh();
      let found = null;
      const decide = rows => {
        const books = bookIndex(rows);
        found = books.marks.find(mark => mark.app === app && mark.book === book) ?? null;
        if (found) return null;
        const put = rows
          .filter(
            ({ value: row }) =>
              row?.kind === 'event' &&
              row.book !== book &&
              rowApp(row, books.findRow) === app &&
              !books.away(row),
          )
          .map(({ key, value: row }) => ({ key, value: { ...row, book } }));
        return { put, append: [value] };
      };
      let keys;
      try {
        keys = await port.swap({ expect: state.gen, plan: decide });
      } catch (error) {
        if (error?.code === 'CLEARED') await caughtUp(error.gen);
        throw error;
      }
      if (found) return { mark: markOf(found), existing: true };
      await settleRows();
      return { mark: markOf({ ...value, key: keys[0] }), existing: false };
    },
    // 옮긴 책 넣기의 재료(계정 잇기 설계 D5 옮기기 6) — 그 계정으로 옮긴 그 앱 표지마다 그 책의 사건(포트 열쇠 차례)과 제외의 닿는 줄 메모.
    // 부르는 쪽이 꼬리를 먼저 읽는다.
    movedBooks(app, account) {
      return state.appMarks
        .filter(mark => mark.app === app && mark.account === account)
        .map(mark => {
          const items = [...state.away.values()]
            .filter(item => rowApp(item, findItem) === app && bookIn(item, findItem) === mark.book)
            .sort((a, b) => a.key - b.key);
          return {
            mark: markOf(mark),
            events: items.map(item => item.event),
            touches: new Map(
              items.filter(item => item.touches).map(item => [item.event.id, item.touches]),
            ),
          };
        });
    },
    // 옮긴 책의 사본 지우기(계정 잇기 설계 D5 옮기기 6 · D7 기기의 비우기) — 그 번호의 사건 줄을 지운다. 같은 트랜잭션에서, 지우는 사건을 부모나
    // 겨눈 대상으로 둔 이름 없는 줄(옛 엔진이 단 자손)에 그 책 이름을 적어 다시 쓴다 — 부모가 지워진 뒤에도 자손이 어느 책인지 남는다. 표지는
    // 남긴다(그 책 이름을 단 늦은 사건을 가르는 데 쓴다). 세대는 그대로다(다른 탭의 손님 보기에 닿지 않는 몫이다). 지운 사건 수. 차례 안에서 부른다.
    async dropCopies(ids) {
      if (!guest) throw new TypeError('Atlas record: 옮긴 책의 사본은 손님 저장소에서 지운다');
      requireSwap();
      const gone = new Set(ids);
      if (!gone.size) return 0;
      await refresh();
      const out = { dropped: 0 };
      await port.swap({ expect: state.gen, plan: dropCopiesPlan(gone, out) });
      if (out.dropped) await settleRows();
      return out.dropped;
    },
    // 서버가 그 번호에 답했나 — 받았다(받은 표지)거나 번호를 짚어 버렸다(계정 기록부, 옮긴 책의 사본 지우기가 기댄다).
    answered: id => state.acks.has(id) || state.dropped.has(id),
    // 통째로 다시 읽는다 — 다른 탭이 지운 줄(사본 지우기)은 꼬리에 보이지 않는다(옮긴 책 넣기가 읽기 전에 부른다).
    async reread() {
      state.resync = true;
      await refresh();
    },
    // 올리기 몸의 apps(계정 잇기 설계 D7) — 체험 표시 앱마다 이 저장소의 그 앱 차례(계정 저장소는 따라잡은 서버 세대). 대기열의 그 앱
    // 사건은 모두 이 차례로 지은 것이다(이 앱만 비우기가 낮은 차례의 사건을 지우고 막이가 늦은 쓰기를 막는다). 묶음과 상관없이 모두 싣는다 —
    // 다른 기기가 남긴 이 앱 판 응답을 표시 없는 코치(WORLD 등)가 뺀 제외처럼 이 기기가 몫을 가르지 못한 사건도 서버는 사슬로 그 앱 몫임을
    // 알아, 세대가 없으면 버린다(account-link 시험 「몫을 가르지 못한」).
    appsOf() {
      return Object.fromEntries(TAGGED_APPS.map(app => [app, turnOf(state.turns, app)]));
    },
    // 받기 · 올리기 답의 apps({ 앱: { gen } } — 계정 잇기 설계 D7 「다른 기기」) — 그 앱의 서버 세대가 이 저장소의 차례보다 크면 그 세대까지
    // 이 앱만 비운다(비운 줄로 다른 탭 · 같은 문서의 판에도 알린다). 따라잡은 앱들.
    async catchUpApps(apps) {
      const caught = [];
      for (const app of TAGGED_APPS) {
        const entry =
          apps && typeof apps === 'object' && Object.hasOwn(apps, app) ? apps[app] : null;
        const gen = entry?.gen;
        if (!Number.isSafeInteger(gen) || gen <= turnOf(state.turns, app)) continue;
        await clearApp({ app, to: gen });
        caught.push(app);
      }
      return caught;
    },

    // 손님 저장소에서 옮겨 오는 2판 사건(§18-5-3 ③ — 계정 기록부). 이미 든 번호는 건너뛰고(두 번 옮겨도 한 번), 제외의 닿는 줄 메모도
    // 함께 한 번에 덧붙인다. 도장(판 번호)은 guestUpload가 찍었다. 옮긴 책 넣기(계정 잇기 설계 D5 옮기기 6)는 넣는 때의 판으로 다시 찍어 넘기고,
    // apps({ 앱: 차례 })로 그 앱의 차례를 막이로 건다 — 고른 뒤 그 앱이 따라잡기로 비워졌으면 넣지 않는다(APP_CLEARED).
    async importMoved(events, touches = new Map(), { apps = null } = {}) {
      const fresh = events.filter(event => isCurrent(event) && !state.held.has(event.id));
      if (!fresh.length) return [];
      const values = fresh.map(event => ({
        kind: 'event',
        event,
        ...(touches.get(event.id) ? { touches: touches.get(event.id) } : {}),
      }));
      const keys = await put(values, state.gen, apps);
      keys.forEach((key, i) => accept({ key, value: values[i] }));
      return keys;
    },

    // 옛 저장소에서 옮겨 온 옛 꼴 사건을 덧붙인다(손님 — carry.mjs의 legacyToImport가 아직 안 옮긴 것만 고른다).
    async importLegacy(events) {
      if (!events.length) return [];
      const values = events.map(event => ({ kind: 'event', event }));
      const keys = await put(values);
      keys.forEach((key, i) => accept({ key, value: values[i] }));
      if (guest) await refoldGuest();
      return keys;
    },
  };
}
