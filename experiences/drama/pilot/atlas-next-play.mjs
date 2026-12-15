// 드라마 1화의 새 길(12-05 — WORLD는 12-04부터 새 엔진 한 길이다, docs/_ops/결정.md). WORLD 셸이 연 게임 코치를 문(window.SYNKAtlasGame)으로
// 받아(키트 kit/atlas-next.mjs) 1화의 학습 기록을 남긴다. 문도 개발 깃발도 없으면(이PC 시범 서버 · WORLD 밖) pilot.mjs는 이 파일을 싣지 않고 기록 없이 간다.
//   은행    drama-pilot — 지도(packages/atlas/map)에 대사 줄마다 계열 줄 하나가 있고 문항 줄은 없다. 그래서 제시는 1화가 넘긴 난도 · 응답 꼴(spoken)로
//           지도가 짓는다(계열 줄이 없는 줄은 제시가 던지고, 그 차례는 기록 없이 간다).
//   차례    장면의 한 줄 · 테이크 2 · 새 상황 · 복습이 제시(present) 하나이고, 그 차례의 테이크가 시도 1, 2, …가 된다(옛 기록기 learning-entry.cjs와 같은 뜻).
//           「혼자 해 봄」은 서버가 테이크 응답의 trail로 정하고, 그 차례의 첫 시도만 판정할 수 있다. 받아 적은 글 · 소리는 넣지 않는다.
//   판      첫 제시 바로 앞에 startSet으로 판 하나를 연다 — 기본 판은 30분 쉬면 낡아 앞 제시에 도움 · 답을 더 달 수 없다. 판은 셸이 닫는다(틀이
//           떠날 때 · 패널을 닫을 때). 1화는 finishSet을 부르지 않는다.
//   빼기    「제가 한 말과 달라요」는 그 받아쓰기로 판정한 마지막 시도를 뺀다(exclude). 판이 열린 동안만 된다 — 셸의 문이 판의 셈에서도 그 답을 거두고,
//           판이 닫힌 뒤에는 겉이 RUN_ENDED로 거절한다(판 기록을 다시 세지 않는 규칙 — packages/atlas/test/build/product-exclude.test.mjs).
//   다시 만나기  새 엔진은 사건 목록을 게임에 돌려주지 않는다. 그래서 코치가 받은 보임 · 도움 · 시도를 이 기기의 줄 기록(drama-lines.mjs)에도 적고,
//           3일 다시 만나기 · 지난번 틀린 장면은 그 기록에서 읽는다. 기록과 코치가 어긋나면(기록을 비움 · 다른 기기에서 본 줄) 코치의 만남(exposure)을
//           믿는다 — 코치가 본 적 없다는 줄의 기록은 버리고, 코치는 봤는데 기록에 없는 줄은 「모름」이다. 서울행 「내 팬」도 같은 기록을 읽는다.
//   오류    문을 거친 오류는 셸 창의 것이라 code로만 가른다. RUN_ENDED(겉이 닫힘)를 보거나 판을 다시 정하면(onRetired) 그 뒤로는 기록 없이 간다.
import { ended, openNext } from './kit/atlas-next.mjs';
import { readLineLog, revisitOf, writeLineLog } from '../../synk-world-app/drama-lines.mjs';

// 셸의 게임 이름(틀 주소 drama/)과 게임 은행 표(synk-world-app/world-atlas-game.mjs GAME_BANKS.drama)와 같다 — 시험이 견준다.
export const GAME_ID = 'drama';
export const BANKS = Object.freeze(['drama-pilot']);
// 판 길이 — 한 번 연 1화에서 낼 수 있는 제시 수의 위 끝(장면 셋 · 테이크 2 · 새 상황 둘 · 복습). 넘어도 판은 그대로다(새것 한도만 정한다).
export const SET_LENGTH = 12;
const PHASES = Object.freeze(['scene', 'retake', 'transfer', 'review']);
// text: 한국어 대사 카드가 보임, answer: 빈칸을 열었거나 모범을 봄, explanation: 장면이 끝난 뒤 그 줄에 준 코치 노트(11-03).
const HELPS = Object.freeze(['text', 'answer', 'explanation']);
// call-wrong · call-unheard: 부르는 말 노트(12-08, WORLD 그룹 합류 설계 5절 — tools/lib/드라마판정.mjs callCheck). 모르는 노트 종류는 hold로 접히므로 여기 둔다.
const NOTE_KINDS = Object.freeze(['ending', 'length', 'missing', 'call-wrong', 'call-unheard']);
const LINE = /^[a-zA-Z0-9_.:-]{1,120}$/;
const line = (id) => typeof id === 'string' && LINE.test(id);
const quietly = (fn) => { try { return fn(); } catch { return null; } };

/** 그 줄의 지도 문항 열쇠 — 계열(familyKey)은 줄 이름 그대로다. */
export const itemKeyOf = (lineId) => `${GAME_ID}.${lineId}`;

// 판정 종류(11-03, 몽골 시범 §7 ①) — 받아 적힌 테이크는 규칙 판정의 갈래를 choice의 고른 칸에 남긴다: pass · note-ending · note-length · note-missing ·
// note-call-wrong · note-call-unheard(12-08 부르는 말) · hold(판정 보류) · unclear(글은 받아 적혔지만 한국어인지 · 말 빠르기를 가리지 못함).
// 받아 적은 글 · 빠진 낱말(note.word) · 들린 호칭(note.got)은 넣지 않는다.
export function judgedAs(data) {
  if (data?.status === 'ok') {
    const o = data.observation;
    if (o?.kind === 'pass') return 'pass';
    if (o?.kind === 'note' && NOTE_KINDS.includes(o.note?.kind)) return `note-${o.note.kind}`;
    return 'hold';
  }
  if (data?.status === 'unclear' && String(data.transcript || '').trim()) return 'unclear';
  return null;
}

// 화면이 아는 테이크 결과를 코치 답 하나로(옛 기록기 learning-entry.cjs answerOf와 같은 뜻). 판정이 있는 테이크는 서버가 정한 trail({correct, assessable,
// reason})을 그대로 쓴다. 받아쓰기를 끈 녹음 · 서버 사정은 판정 없는 시도, 소리가 안 들린 테이크는 대답 없음(unanswered)이다.
export function takeAnswer(outcome) {
  if (outcome?.kind === 'result') {
    const t = outcome.data?.trail, judged = judgedAs(outcome.data);
    const choice = judged ? { choice: { selectedId: judged, correctId: 'pass' } } : {};
    if (t && [true, false, null].includes(t.correct) && typeof t.assessable === 'boolean')
      return { correct: t.correct, assessable: t.assessable, ...(t.reason === 'unanswered' ? { reason: 'unanswered' } : {}), ...choice };
    return { correct: null, assessable: false, ...choice };
  }
  if (outcome?.kind === 'unheard') return { correct: null, assessable: false, reason: 'unanswered' };
  if (outcome?.kind === 'off' || outcome?.kind === 'down') return { correct: null, assessable: false };
  return null;
}

// 줄 기록의 주인 — 서울행 owner()와 같은 값(같은 출처 위 창의 WORLD 셸 client.snapshot.accountId, 없으면 손님). 셸을 못 읽으면(혼자 뜨는 길) 코치가
// 손님이면 손님, 아니면 null(줄 기록을 적지 않는다).
export function ownerOf(win, coach) {
  for (const up of [win?.parent, win?.top]) {
    if (!up || up === win) continue;
    try {
      const client = up.__synkWorld?.client;
      if (client) return client.snapshot?.accountId || 'guest';
    } catch {
      // 다른 출처 — 셸을 읽지 못한다
    }
  }
  return quietly(() => coach.summary()?.storage?.guest) === true ? 'guest' : null;
}

function storageOf(win) {
  try {
    return win?.localStorage ?? null;
  } catch {
    return null;
  }
}

// 새 길을 연다. 문이 없고 개발 깃발도 없거나 셸이 지금 판이라고 하면 null(기록 없이 간다). RUN_ENDED는 그대로 던진다.
export async function openDrama({ win = globalThis.window } = {}) {
  const coach = await openNext({ win, gameId: GAME_ID, banks: [...BANKS] });
  return coach ? createDrama(coach, { owner: ownerOf(win, coach), storage: storageOf(win) }) : null;
}

/** 키트로 연 코치 하나로 1화의 기록기 — pilot.mjs가 쓰는 꼴(open · review · seen · flush)이다. */
export function createDrama(coach, { owner = null, storage = null, now = () => Date.now() } = {}) {
  let live = coach;   // RUN_ENDED를 보거나 판을 다시 정하면 null — 그 뒤로는 기록 없이 간다
  let setOpened = false;
  let setLength = SET_LENGTH;   // 2화는 보임이 더 많아 첫 제시 전에 expect로 넓힌다
  quietly(() => coach.onRetired?.(() => { live = null; }));
  // 코치 부르기 하나. 기록이 거절돼도 장면은 멈추지 않는다 — RUN_ENDED면 이 겉을 더 부르지 않고, 그 밖의 오류는 그 부르기만 버린다.
  const call = (fn) => {
    if (!live) return null;
    try { return fn(live); } catch (error) { if (ended(error)) live = null; return null; }
  };
  const storageNow = () => call((c) => c.summary()?.storage) ?? null;
  const generation = (st = storageNow()) => (Number.isInteger(st?.generation) ? st.generation : null);

  // ── 줄 기록 ──
  // 지금 세대의 기록 — 세대가 바뀌었으면(기록을 비움) 빈 기록에서 다시 쓴다.
  const loadLog = (gen) => {
    const saved = owner != null && storage ? readLineLog(storage, owner) : null;
    return saved && saved.gen === gen ? saved : { gen, presentations: [] };
  };
  // 그 보임의 기록을 고친다(적을 때마다 읽고 고쳐 쓴다 — 같은 기기의 다른 탭이 적은 보임을 지우지 않게).
  function note(shown, change) {
    if (owner == null || !storage) return;
    const log = loadLog(generation());
    let p = log.presentations.find((x) => x.id === shown.id);
    if (!p) { p = { ...shown, attempts: [], answers: [], dropped: 0 }; log.presentations.push(p); }
    change(p);
    writeLineLog(storage, owner, log, { now: now() });
  }
  const nextK = (p) => Math.max(-1, ...p.attempts.map((a) => a.k), ...p.answers) + 1;

  // 판은 첫 제시 바로 앞에 한 번 연다 — 1화를 열고 아무것도 하지 않으면 판도 없다.
  const ensureSet = () => {
    if (setOpened) return;
    setOpened = true;
    call((c) => c.startSet?.({ length: setLength }));
  };

  // 차례 하나(장면의 한 줄 · 테이크 2 · 새 상황 · 복습). lazy: 측정 문항을 아끼는 늦은 기록 — 그 전의 시도는 남기지 않아 문항을 쓰지 않는다.
  //  · true(C, 설계 §17): 판정(맞음 · 고칠 점)이 난 첫 테이크가 올 때 보임 · 도움 · 답을 한꺼번에 남긴다.
  //  · 'transcribed'(B, 11-03): 받아 적기까지 간 첫 테이크(안 들림 · 판정 보류 포함)가 올 때 남긴다. 받아쓰기 꺼짐 · 서버 사정만 남기지 않는다.
  function open({ lineId, skillId = null, phase, lazy = false, difficulty = null } = {}) {
    if (!live || !line(lineId) || !PHASES.includes(phase)) return null;
    // 장면 · 테이크 2 · 복습은 한국어 대사 카드를 보고 말하기(1), 새 상황은 상황만 보고 스스로 만들어 말하기(2). 대본이 난도를 적은 줄(2화)은 그 값을 쓴다.
    const product = {
      itemKey: itemKeyOf(lineId), familyKey: lineId, ...(typeof skillId === 'string' ? { skillId } : {}),
      modality: 'speaking', difficulty: [1, 2, 3].includes(difficulty) ? difficulty : phase === 'transfer' ? 2 : 1, responseFormat: 'spoken', audioRequired: false,
    };
    let pid = null, shown = null;
    const present = () => {
      ensureSet();
      const id = call((c) => c.present(product));
      if (typeof id !== 'string') return null;
      pid = id;
      shown = { id, lineId, phase, at: now() };
      note(shown, () => {});
      return id;
    };
    if (!lazy && !present()) return null;
    const helped = new Set();
    const attempts = []; // 받은 시도 — { eventId, no }
    const excluded = new Set();
    const sendHelp = (kind) => {
      if (!call((c) => c.help(pid, kind))) return;
      if (kind === 'answer') note(shown, (p) => p.answers.push(nextK(p)));
    };
    return Object.freeze({
      // lazy이면 보이기 전 도움은 모았다가 보일 때 남긴다. 다만 lazy 문항의 모범(answer)을 보면 그 자리에서 보임 · 도움을 남긴다 — 정답을 본 학생이
      // 다음에 다시 와서 「혼자 해 봄」으로 잡히지 않게(화면 검수 A2).
      help(kind) {
        if (!HELPS.includes(kind) || helped.has(kind)) return;
        helped.add(kind);
        if (!pid && lazy && kind === 'answer') { if (present()) for (const k of helped) sendHelp(k); return; }
        if (pid) sendHelp(kind);
      },
      // 「혼자 해 봄」은 그 차례의 첫 시도만이다 — 둘째 시도부터는 판정할 수 없는 시도로 남긴다(11-02 설계 검토).
      take(outcome) {
        const answered = takeAnswer(outcome);
        if (!answered || !live) return null;
        if (!pid) {
          if (lazy === 'transcribed' ? !['result', 'unheard'].includes(outcome?.kind) : ![true, false].includes(answered.correct)) return null;
          if (!present()) return null;
          for (const kind of helped) sendHelp(kind);
        }
        const result = attempts.length && answered.assessable ? { ...answered, assessable: false } : answered;
        const recorded = call((c) => c.answer(pid, result));
        if (typeof recorded?.eventId !== 'string') return null;
        const no = attempts.length + 1;
        attempts.push({ eventId: recorded.eventId, no });
        note(shown, (p) => p.attempts.push({ no, choice: result.choice?.selectedId ?? null, unanswered: result.reason === 'unanswered', at: now(), k: nextK(p) }));
        return recorded;
      },
      // 「제가 한 말과 달라요」: 그 받아쓰기로 판정한 마지막 시도를 기록에서 뺀다(결정 10-31 ②). 판이 닫혔으면 겉이 거절하고 시도는 그대로 남는다.
      excludeLast() {
        const last = attempts.at(-1);
        if (!last || excluded.has(last.eventId)) return;
        excluded.add(last.eventId);
        if (!call((c) => c.exclude(last.eventId))) return;
        note(shown, (p) => {
          const at = p.attempts.findIndex((a) => a.no === last.no);
          if (at >= 0) p.attempts.splice(at, 1);
          p.dropped += 1;
        });
      },
      // lazy 문항이 기록에 남았는지(그 문항을 쓴 테이크 · 모범 보기가 왔는지) — 화면이 첫 화면 카드를 거둘지 정한다.
      get recorded() { return !!pid; },
    });
  }

  // 이 계정이 그 대사를 본 적이 있는지(코치의 만남 — 다른 기기 · 접힌 기록 포함). 기록이 아직 덜 모였으면 null.
  function seen(lineId) {
    if (!line(lineId)) return null;
    const value = call((c) => c.exposure({ itemKey: itemKeyOf(lineId), familyKey: lineId }))?.seen;
    return value === true || value === false ? value : null;
  }

  // 지난번 틀린 장면 줄 · 다시 만나기의 재료(설계 §18) — { history, unknown, transferAt, delayedSeen } | null(모름). 정책은 화면(takes.mjs planRevisit)이
  // 정한다. 코치가 저장소를 못 쓰거나, 이 기기에 그 계정의 요약이 아직 없거나, 보기가 내 답을 다 얹지 못한 동안은 null이다.
  function review({ lineIds = [], transferId = null, delayedId = null } = {}) {
    const st = storageNow();
    if (!st || st.available !== true || st.base !== true || st.waiting === true) return null;
    const lines = (Array.isArray(lineIds) ? lineIds : []).filter(line);
    const known = new Map();
    const met = (id) => { if (!known.has(id)) known.set(id, seen(id)); return known.get(id); };
    // 코치가 본 적 없다는 줄의 기록은 믿지 않는다(기록을 비움 · 다른 계정의 기록). 코치를 못 읽은 줄(null)도 기록을 쓰지 않는다.
    const kept = (owner != null && storage ? loadLog(generation(st)).presentations : []).filter((p) => met(p.lineId) === true);
    if (!live) return null;
    const facts = revisitOf(kept, { lineIds: lines, transferId });
    const unknown = lines.filter((id) => !facts.shown.has(id) && met(id) !== false);
    const transferUnknown = line(transferId) && !facts.shown.has(transferId) && met(transferId) !== false;
    const delayed = line(delayedId) ? met(delayedId) : null;
    return {
      history: facts.history, unknown, transferAt: transferUnknown ? undefined : facts.transferAt,
      delayedSeen: delayed === true || delayed === false ? delayed : null,
    };
  }

  return Object.freeze({
    open, review, seen,
    // 이번 판에서 낼 보임 수(2화). 판을 열기 전에만 바뀐다 — 부르지 않으면 1화의 길이 그대로다.
    expect(length) { if (!setOpened && Number.isInteger(length) && length >= 1) setLength = length; },
    // 쓰기는 코치(셸 창)가 차례대로 저장한다 — 화면이 기다릴 것이 없다.
    flush() {},
    get closed() { return !live; },
  });
}
