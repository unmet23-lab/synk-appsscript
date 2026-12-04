// 게임 문(단계 4 계획 §23-2 · 4-6c). 셸이 게임 틀을 열 때(app-shell.mjs launchGame) 새 길 입구가 있으면 window.SYNKAtlasGame에 둔다.
// 틀의 게임(키트 kit/atlas-next.mjs)은 open({ gameId, banks })으로 셸 창의 게임 코치를 겉(facade)으로 받는다 — 판(손님 · 계정)과
// 세대는 입구의 gameCoach 한 길(faceCoach · coachFor · retire)이 정한다. 코치는 셸 창의 것이라 틀이 사라져도 판 일지와 마지막 답의 저장이 남는다.
// 규칙(§23-2 · 설계 주인 조건 넷 · 설계 검토 두 차례):
//   - 문은 그 게임 하나만 받는다 — gameId는 launchGame이 연 게임, banks는 GAME_BANKS에 있는 것만.
//   - open은 겉을 준다. 코치를 열지 못했으면 입구에 그 게임을 알리고(셸이 안내로 바꾼다) RUN_ENDED로 거절한다 — 패널이 닫히거나 틀 문서가
//     바뀌어 취소된 open과 같다. 게임은 옛 길을 열지 않고 멈춘다(다시 검토 A2).
//   - 겉은 틀 문서의 실행 번호에 묶인다. 같은 패널에서 open이 다시 오면(틀 다시 싣기) 앞 겉을 닫고 그 판을 finishSet({ record: false })로
//     닫은 뒤 새 겉을 준다. 앞 문서의 늦은 호출 · 늦게 끝난 open은 새 판을 건드리지 않는다(GA6).
//   - 틀의 pagehide(키트가 겉의 leave를 부른다)는 셸 창의 다음 차례에 겉과 판을 닫는다 — 같은 pagehide에서 게임이 떠나며 내는 마지막 답이
// 먼저 들어간다(다시 검토 F1).
//   - 판을 다시 정하면(입구의 retired) 틀에 onRetired로 알리고 겉을 닫는다. 게임은 다음 판을 열 때 open을 다시 부른다.
//   - 인수는 셸 창의 structuredClone으로 옮긴 뒤 부른다 — 옮기지 못하는 인수(함수 · DOM)는 DOOR_ARGUMENT 오류다. 닫힌 겉 · 손잡이는
//     RUN_ENDED로 던진다. 오류는 셸 창의 것이라 틀에서 instanceof Error가 거짓이다 — 게임은 code로만 가른다.
//   - 패널이 닫히면 겉을 닫고 그 판을 finishSet({ record: false })로 닫는다 — 기록부의 쓰기는 차례대로라 직전 답의 저장 뒤에 선다.
//   - 판의 한 수(§25-3 불변식 나): 겉을 지나는 답(일반 answer의 돌려줌 · 손잡이 answer의 recorded)을 겉의 한 함수(noteAnswer)가 같은 꼴로
//     받아 둔다. 판이 닫힐 때(겉의 finishSet · 같은 패널의 다시 open · 패널 닫힘과 틀이 떠남) 입구의 판 끝 함수(entry.ended)를 한 번 부른다 —
//     센 첫 답의 형식(countedModalities)과 그 판의 다시 접기(finishSet의 folded)를 싣는다. 판을 다시 정해 닫힌 겉(retired)은 부르지 않는다.
// 겉에 주지 않는 것: dispose · reset · tell · guestRecords · clearPractice류(셸 · 「나」의 일).

// 게임마다 받는 은행(지도 index.json의 bank). 열쇠 앞마디로 미루지 않는다 — 레이싱 · 낱말 마법 · 초급 주문(§23-0).
export const GAME_BANKS = Object.freeze({
  'blank-slice': Object.freeze(['blank-slice']),
  'entry-check': Object.freeze(['entry-check']),
  'korean-racing': Object.freeze(['korean-racing']),
  'korean-rhythm': Object.freeze(['korean-rhythm']),
  'korean-runner': Object.freeze(['korean-runner']),
  'order-rush': Object.freeze(['order-rush', 'order-rush-beginner']),
  'story-classroom': Object.freeze(['story-classroom']),
  'subway-rush': Object.freeze(['subway-rush']),
  'talk-rally': Object.freeze(['talk-rally']),
  'word-magic': Object.freeze(['word-magic']),
  'snap-words': Object.freeze(['snap-words']),
  // 한글 만나기(4-7 — 단계 4 계획 §26-3). 문이 서도 한글 앱이 새 길 모듈로 문을 찾기 전까지는 옛 길 그대로다(게임 세션 몫).
  'hangul-stage': Object.freeze(['hangul-stage']),
  // 드라마 1화(12-05 — 옛 엔진 묶음에서 새 엔진 한 길로). 은행에는 대사 줄마다 계열 줄 하나만 있어, 1화가 넘긴 난도 · 응답 꼴(spoken)로 문항을 짓는다.
  drama: Object.freeze(['drama-pilot']),
});

const COACH_METHODS = Object.freeze([
  'recommend',
  'present',
  'help',
  'delivery',
  'answer',
  // 본인이 「제가 한 말과 달라요」로 뺀 답(드라마 1화). 판이 열린 동안만 받고, 판의 셈에서도 그 답을 거둔다(아래 makeFacade의 dropAnswer).
  'exclude',
  'exposure',
  'exposures',
  'summary',
  'due',
  'itemUnits',
  'startSet',
  'finishSet',
  'today',
  'presentation',
]);
const LIVE_METHODS = Object.freeze([
  'settings',
  'intro',
  'level',
  'pick',
  'present',
  'answer',
  'observe',
  'stuck',
  'offerLessHelp',
  'acceptLessHelp',
  'declineLessHelp',
  'floor',
  'end',
  'trace',
]);

// 게임 코치가 읽는 오늘 · 표시 설정(코치 host.prefs — §23-4 (나)). 바꾸기는 WORLD 화면이 한다.
//   today: 이 기기의 흐름 열쇠(그 기기의 하루 안 값만). presentation: 셸의 학습 설정(education.presentation — 도움 · 설명 방식).
const DEVICE_FLOW = 'synk.atlas.learning.v1.device';
// 엔진의 순간 맞춤 내용 기억 열쇠 앞마디(packages/atlas/src/coach/flow-memory.mjs FLOW_MEMORY_PREFIX와 같다 — 시험이 견준다). 입구의 앞 판 쓸기와
// 세대 쓸기가 쓴다.
export const FLOW_MEMORY_PREFIX = 'synk.atlas.next.flow.';
// 엔진 내용 기억의 비운 세대 표지 열쇠 뒷마디(flow-memory.mjs FLOW_CLEARED_SUFFIX와 같다 — 시험이 견준다). 입구의 세대 쓸기는 이 열쇠를 남긴다 —
// 비운 것을 모르는 탭을 막는 것이 이 표지다(§25-3 · 4c 20beea9ed).
export const FLOW_CLEARED_SUFFIX = '#cleared';
const localDay = date =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
function readJson(storage, name) {
  try {
    const raw = storage?.getItem(name);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export function gamePrefs({ storage, presentation = () => null, now = () => new Date() }) {
  return Object.freeze({
    today: () => {
      const value = readJson(storage, `${DEVICE_FLOW}.today`);
      return value?.day === localDay(now()) ? value.condition : null;
    },
    presentation: () => {
      const value = presentation();
      return value && Object.keys(value).length ? value : null;
    },
  });
}

const coded = (code, message) => Object.assign(new Error(`Atlas game door: ${message}`), { code });
const ended = () => coded('RUN_ENDED', '이 판의 겉은 닫혔다');

// 셸 창으로 옮긴 인수 — 옮기지 못하면(함수 · DOM) 조용히 빼지 않고 코드가 있는 오류로 던진다(설계 주인 조건 ③).
function moved(args) {
  try {
    return structuredClone(args);
  } catch (error) {
    throw Object.assign(coded('DOOR_ARGUMENT', '셸로 옮기지 못하는 인수다'), { cause: error });
  }
}

// 닫히면 RUN_ENDED로 던지는 함수 묶음. after[name](돌려줌, 옮긴 인수) — 부른 뒤 겉이 볼 것(판의 한 수 · 판 끝).
function guarded(target, names, isOpen, after = {}) {
  const out = {};
  for (const name of names) {
    if (typeof target?.[name] !== 'function') continue;
    out[name] = (...args) => {
      if (!isOpen()) throw ended();
      const given = moved(args);
      const result = target[name](...given);
      after[name]?.(result, given);
      return result;
    };
  }
  return out;
}

// 판정된 답(§25-3 불변식 나 — 맞음 · 틀림). 건너뜀(skipped) · 판정 못 함(unassessed) · 「모르겠어요」(unknown)는 세지 않는다(옛 길의 「처음 낸 답」과 같다).
const JUDGED = new Set(['correct', 'incorrect']);
// 판의 한 수 — 이 판에서 겉을 지난 답(answers: [{ pid, recorded }])의 센 첫 답 형식들(이름 차례). 센 첫 답은 제시마다 판정이 맞음 · 틀림이고
// 저장 뒤 evidence가 「기록됨 · 전달됨」(stored · delivered)인 첫 답이다 — 판정 못 한 첫 답 뒤의 첫 판정 답도 센다. 형식(modality)과 전달은
// 코치가 돌려준 값이다 — 게임이 넘긴 modality · audioRequired는 읽지 않는다(셋째 판 확인 N2). 전달은 엔진이 기록부에 든 사건으로 정한다(가림은
// 보지 않는다 — 바람길 지시 문항처럼 가려진 답을 빼면 옛 길보다 적게 센다). 코치가 형식이나 evidence를 돌려주지 않는 엔진 판이면 null —
// 판을 적지 않는다(지금과 같다).
export async function countedModalities(answers) {
  // 모든 답의 evidence에 거절 처리기를 형식 검사보다 먼저 붙인다 — 건너뛸 답(같은 제시의 둘째 답 — k 검수 K147)도, 형식이 틀린 답이 섞여 null로
  // 끝나는 판의 답(l 검수 GI1)도 처리되지 않은 거절로 남지 않게. 셈은 답을 받을 때 한 번 감싼 그 약속(pending)으로 한다 — 다시 감싸면 같은 then을
  // 두 번 불러, 첫 부름에만 「기록됨 · 전달됨」을 주는 값이면 판 끝 셈에서 그 답이 빠졌다(5-3 ② m 검수 O1 · GI1 · GO1). 감싼 약속이 없는
  // 항목(바로 부른 셈)만 여기서 감싼다. 빈 항목(null)도 형식이 틀린 값이다 — 구조 분해로 던지지 않고 다른 답에 처리기를 붙인 뒤 null이다(GI2 · GO2).
  const list = (Array.isArray(answers) ? answers : []).map(row => {
    const recorded = row?.recorded;
    return { pid: row?.pid, recorded, pending: row && Object.hasOwn(row, 'pending') ? row.pending : guardEvidence(recorded?.evidence) };
  });
  if (list.some(({ recorded, pending }) => typeof recorded?.modality !== 'string' || !pending)) return null;
  const counted = new Set();
  const kinds = new Set();
  for (const { pid, recorded, pending } of list) {
    if (counted.has(pid) || !JUDGED.has(recorded.verdict)) continue;
    let evidence = null;
    try {
      evidence = await pending;
    } catch {
      evidence = null;
    }
    if (evidence?.stored !== true || evidence?.delivered !== true) continue;
    counted.add(pid);
    kinds.add(recorded.modality);
  }
  return [...kinds].sort();
}

// 답의 evidence를 한 번 감싼다 — then이 있는 값이면 거절 처리기를 붙인 약속이고, 아니면 null이다. 부르면 곧바로 던지는 then도 거절된 약속이
// 되어 셈 전체를 깨지 않는다(l 검수 GI2). then을 읽다 던지는 값도 그 답의 거절된 약속이다 — 읽기에서 던지면 답을 받는 자리가 답을 목록에 넣기
// 전에 멈췄다(5-3 ② m 검수 GI3 · GO3). then은 한 번 읽어 한 번 부른다. 이 창의 약속은 감싸지 않고 그대로다.
function guardEvidence(evidence) {
  let then;
  try {
    then = evidence?.then;
  } catch (error) {
    then = () => {
      throw error;
    };
  }
  if (typeof then !== 'function') return null;
  const pending = evidence instanceof Promise ? evidence : new Promise((resolve, reject) => then.call(evidence, resolve, reject));
  pending.then(undefined, () => {});
  return pending;
}

// 겉 하나 — 그 틀 문서의 실행 하나. close()는 다시 부를 수 없게 막고, 손잡이(live)도 같은 규칙으로 감싼다(설계 주인 조건 ①).
// noteAnswer(pid, recorded): 겉을 지난 답 — 일반 길은 돌려줌 그대로, 손잡이 길은 돌려줌의 recorded를 같은 꼴로 넘긴다. touch(): 제시 · 도움 ·
// 전달 · 판 열기 · 관찰(이 판에 무언가 있었다). finished(folded): 게임이 판을 닫았다(finishSet). dropAnswer(id): 게임이 뺀 답 · 제시(exclude) —
// 판 기록은 판이 닫힐 때 한 번 적고 다시 세지 않으므로, 판이 열린 동안 뺀 것은 그 판의 셈에서도 거둔다(닫힌 겉은 RUN_ENDED로 빼기를 거절한다).
function makeFacade(coach, { leave, onRetired, noteAnswer, touch, finished, dropAnswer }) {
  let open = true;
  const isOpen = () => open;
  const touched = Object.fromEntries(['present', 'help', 'delivery', 'startSet', 'observe'].map(name => [name, () => touch()]));
  const live = (...args) => {
    if (!open) throw ended();
    const handle = coach.live(...moved(args));
    return Object.freeze({
      spec: handle.spec,
      ...guarded(handle, LIVE_METHODS, isOpen, {
        ...touched,
        answer: (result, [pid]) => noteAnswer(pid, result?.recorded),
      }),
    });
  };
  const api = Object.freeze({
    ...guarded(coach, COACH_METHODS, isOpen, {
      ...touched,
      answer: (result, [pid]) => noteAnswer(pid, result),
      exclude: (_event, [id]) => dropAnswer(id),
      finishSet: result => finished(result?.folded ?? null),
    }),
    live,
    // 틀이 떠난다(pagehide) — 셸 창의 다음 차례에 겉과 판을 닫는다.
    leave,
    // 판을 다시 정해 겉이 닫힐 때 부를 함수. 돌려준 함수로 끊는다.
    onRetired,
    get closed() {
      return !open;
    },
  });
  return {
    api,
    close() {
      open = false;
    },
    get open() {
      return open;
    },
  };
}

// 틀 문서의 창(defaultView)이 떠날 때(pagehide) fn을 부르게 건다 — 뗄 함수를 돌려준다. 창을 못 읽거나 걸지 못하면 걸지 않는다(그때는 open 끝의
// 문서 견줌만 남는다). 창의 듣개 자리를 읽는 것도 걸기와 같은 try 안이다 — 읽기가 던지면 open이 코치를 청하기 전에 실패했다(j 검수 E214).
function watchHide(doc, fn) {
  let view = null;
  try {
    view = doc?.defaultView ?? null;
  } catch {
    view = null;
  }
  const hide = () => fn();
  try {
    if (typeof view?.addEventListener !== 'function') return () => {};
    view.addEventListener('pagehide', hide, { once: true });
  } catch {
    return () => {};
  }
  return () => {
    try {
      view.removeEventListener?.('pagehide', hide);
    } catch {
      // 떠난 창의 듣개는 떼지 못해도 된다
    }
  };
}

// 문 여럿이 셸의 같은 코치를 받을 수 있다 — 셸은 판 · 은행 조합마다 코치를 다시 쓰므로 패널을 닫고 다시 연 같은 게임의 문은 앞 문과 같은
// 코치를 받는다. 코치마다 앉힌 겉의 수를 세어, 다른 문이 앉혀 쓰는 코치의 판은 닫지 않는다(끝 판 GD1).
const holders = new WeakMap();
const hold = (coach, by) => {
  const count = Math.max(0, (holders.get(coach) ?? 0) + by);
  holders.set(coach, count);
  return count;
};
// 코치 → 다음 차례에 닫기로 한 앞 겉의 닫기들. 다른 문이 같은 코치를 앉히기 전에 먼저 닫는다 — 미룬 닫기가 돌기 전에 새 문이 앉으면 앞 판이
// 닫히지 않고 새 틀에 넘어갔다(다시 보기 C2). 새 틀이 문을 열 때는 앞 틀이 이미 내려가 그 마지막 답도 들어 있다.
const retiring = new WeakMap();

// entry: 입구(gameCoach(gameId, banks) · retired(coach, fn) · ended(coach, end) · unavailable(gameId)). gameId: launchGame이 연 게임.
//   unavailable(gameId) — 그 게임의 코치를 열지 못했다(open이 거절하기 바로 앞에 부른다).
//   ended(coach, { gameId, counted, folded }) — 판이 닫힐 때 한 번: counted는 센 첫 답 형식들의 약속(countedModalities — 엔진 판에 형식 ·
//   전달 칸이 없으면 null로 풀린다), folded는 그 판의 다시 접기(코치 finishSet의 folded — 판을 닫지 못했으면 null)다.
// later(fn): 셸 창의 다음 차례 — 시험만 바꾼다.
export function createGameDoor({ entry, gameId, later = fn => setTimeout(fn, 0) }) {
  const allowed = new Set(GAME_BANKS[gameId] ?? []);
  let closed = false;
  let runs = 0;
  // 기다리는 open — 실행 번호 → 그 open을 시작한 때의 틀 문서. dropped는 떠난 문서의 leave가 거둔 실행 번호다(일곱째 검수 GC1).
  const pending = new Map();
  const dropped = new Set();
  let current = null; // { coach, facade, run, doc, stopRetired, listeners, answers, touched }
  // 틀의 지금 문서를 돌려주는 함수 — 셸이 문을 만든 뒤 watchFrame으로 건다(app-shell launchGame). 걸지 않았으면 문서를 견주지 않는다.
  let frameDocument = null;
  const frameNow = () => {
    try {
      return typeof frameDocument === 'function' ? (frameDocument() ?? null) : null;
    } catch {
      return null;
    }
  };

  // 그 코치의 판을 기록 없이 닫는다 — 그 판의 다시 접기(folded)를 돌려준다. 던져도(이미 닫은 코치 — 판을 다시 정함) 문은 그대로 간다(null).
  function endSet(coach) {
    try {
      return coach.finishSet({ record: false })?.folded ?? null;
    } catch {
      return null; // 닫을 판이 없다
    }
  }
  // 그 겉의 판이 닫혔다 — 이 판에 무언가 있었으면(제시 · 답 · 도움 · 전달 · 판 열기) 입구의 판 끝 함수를 한 번 부르고 판의 답을 비운다. 센 첫
  // 답이 없어도 부른다 — 답 없이 문항만 보고 닫은 판도 셸이 묶음 만남을 다시 묻게(§25-3).
  function closeSet(slot, folded) {
    if (!slot.touched) return;
    const answers = slot.answers;
    slot.answers = [];
    slot.touched = false;
    try {
      entry.ended?.(slot.coach, { gameId, counted: countedModalities(answers), folded: folded ?? null });
    } catch {
      // 입구의 실패는 문을 막지 않는다 — 그 판을 세지 못할 뿐이다
    }
  }
  // 지금 겉을 닫고 그 판을 닫는다 — 코치의 판은 그 코치를 앉혀 쓰는 다른 문이 없을 때만 닫는다. 판 끝은 이 겉의 판으로 알린다.
  function retireCurrent() {
    const slot = current;
    current = null;
    if (!slot) return;
    slot.facade.close();
    slot.stopRetired?.();
    closeSet(slot, hold(slot.coach, -1) === 0 ? endSet(slot.coach) : null);
  }

  // 그 겉을 셸 창의 다음 차례에 닫는다 — 그 전에 다른 문이 같은 코치를 앉히면 그때 닫는다(위 retiring).
  function retireLater(slot) {
    const finish = () => {
      retiring.get(slot.coach)?.delete(finish);
      if (current === slot) retireCurrent();
    };
    if (!retiring.has(slot.coach)) retiring.set(slot.coach, new Set());
    retiring.get(slot.coach).add(finish);
    later(finish);
  }

  // 틀이 넘긴 은행 목록을 먼저 셸 창의 사본으로 옮기고 그 사본을 본다 — 본 목록과 입구에 넘기는 목록이 같다(끝 판 GD6).
  function checkAsk(asked, banks) {
    if (asked !== gameId) throw coded('DOOR_GAME', `이 문은 ${gameId}만 받는다`);
    const list = Array.isArray(banks) ? Array.from(banks) : null;
    if (!list?.length || list.some(bank => typeof bank !== 'string' || !allowed.has(bank)))
      throw coded('DOOR_BANK', `${gameId}의 은행이 아니다`);
    return list;
  }

  function seat(coach, run, doc = null) {
    const listeners = new Set();
    const slot = { coach, run, doc, listeners, stopRetired: null, facade: null, retired: null, answers: [], touched: false };
    const tell = (fn, detail) => {
      try {
        fn(detail);
      } catch {
        // 틀의 정리는 문을 막지 않는다
      }
    };
    slot.facade = makeFacade(coach, {
      // 판의 한 수 — 겉을 지난 답을 같은 꼴(코치가 돌려준 recorded)로 받아 둔다.
      noteAnswer: (pid, recorded) => {
        slot.touched = true;
        // 거절 처리기는 답을 받는 자리에서 바로 붙인다 — 판을 닫을 때의 셈에서만 붙이면 판이 열린 동안이나 판을 다시 정해 답 목록을 비운 뒤의
        // 거절이 처리되지 않은 거절로 남았다(l 검수 N1 · GN1). 감싼 약속은 답과 함께 두어 판 끝 셈이 그대로 쓴다(m 검수 O1).
        slot.answers.push({ pid, recorded, pending: guardEvidence(recorded?.evidence) });
      },
      touch: () => {
        slot.touched = true;
      },
      // 뺀 답(그 답의 번호)이나 뺀 제시(그 제시의 답 모두)를 판의 셈에서 거둔다 — 엔진도 그 답을 접기에서 뺀다.
      dropAnswer: id => {
        slot.answers = slot.answers.filter(row => row.recorded?.eventId !== id && row.pid !== id);
      },
      finished: folded => closeSet(slot, folded),
      // 틀이 떠난다(pagehide) — 그 겉과 판은 셸 창의 다음 차례에 닫는다. 그 문서가 기다리던 다음 open도 거둔다. 틀 하나에는 문서가 하나이고
      // 떠나는 문서의 pagehide는 보통 새 문서의 open보다 먼저 온다. 거두지 않으면 다음 코치를 기다리던 문서가 떠난 뒤 온 답이 떠난 문서에 겉을
      // 앉혔다 — RUN_ENDED여야 한다(5-3 ② 여섯째 검수 GB1). 거두는 것은 이 겉의 문서가 시작한 open뿐이다(어느 쪽이든 문서를 모르면 거둔다) —
      // 실행 번호를 올리면 늦게 온 앞 문서의 leave가 새 문서가 기다리던 open까지 거뒀다(5-3 ② 일곱째 검수 GC1).
      leave: () => {
        for (const [run, doc] of pending) if (doc === null || slot.doc === null || doc === slot.doc) dropped.add(run);
        retireLater(slot);
      },
      // 겉을 받은 틀이 듣개를 걸기 전에 판을 다시 정했으면(받은 뒤 await 사이) 건 때 다음 차례로 알린다(끝 판 D1).
      onRetired: fn => {
        if (typeof fn !== 'function') return () => {};
        if (slot.retired) {
          let live = true;
          later(() => {
            if (live) tell(fn, slot.retired);
          });
          return () => {
            live = false;
          };
        }
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    });
    for (const finish of [...(retiring.get(coach) ?? [])]) finish();
    current = slot;
    hold(coach, 1);
    // 판을 다시 정했다 — 틀에 알리고 겉을 닫는다(코치는 입구가 닫는다 — finishSet은 부르지 않는다). 그 판의 답은 적지 않는다(§25-3).
    slot.stopRetired = entry.retired?.(coach, detail => {
      if (current !== slot) return;
      current = null;
      hold(coach, -1);
      slot.answers = [];
      slot.touched = false;
      slot.retired = { reason: detail?.reason ?? 'retired' };
      slot.facade.close();
      for (const fn of [...listeners]) tell(fn, slot.retired);
      listeners.clear();
    });
    return slot.facade.api;
  }

  // 물음은 구조 분해하지 않고 받는다 — 매개변수 자리에서 풀면 null 물음이 본문 앞에서 code 없는 TypeError로 거절되어, 닫힌 문의 open이 RUN_ENDED를
  // 던진다는 약속과 모든 오류를 code로 가른다는 약속을 어겼다(5-3 ② m 검수 O2).
  async function open(ask = {}) {
    if (closed) throw ended();
    const list = checkAsk(ask?.gameId, ask?.banks);
    runs += 1;
    const run = runs;
    const doc = frameNow();
    retireCurrent(); // 같은 패널의 다시 open — 앞 문서의 겉을 닫고 그 판을 닫는다
    pending.set(run, doc);
    // 첫 open을 기다리는 문서는 겉이 없어 leave를 부르지 못한다 — 그 문서의 창이 떠나면(pagehide) 이 open을 거둔다. 떠난 뒤 틀 문서를 못 읽으면
    // (null) 견줄 수 없어 떠난 문서에 겉을 앉혔다(5-3 ② 여덟째 검수 GB1). 답이 오면 듣개를 뗀다.
    const unwatch = watchHide(doc, () => dropped.add(run));
    let coach = null;
    let failure = null;
    try {
      coach = await entry.gameCoach(gameId, list.sort());
    } catch (error) {
      failure = { error };
    } finally {
      pending.delete(run);
      unwatch();
    }
    const left = dropped.delete(run);
    // 기다리는 사이 패널이 닫혔거나, 이 문서가 떠났거나(leave), 틀 문서가 바뀌었다 — 겉을 주지 않고 RUN_ENDED(다시 검토 A2). 받은 코치의
    // 판은 닫는다 — 같은 코치를 이 문이나 다른 문(다시 연 패널)이 앉혀 쓰고 있으면 건드리지 않는다(끝 판 GD1). 틀에 새 문서가 섰어도 같다 —
    // 첫 open을 기다리다 떠난 문서는 겉이 없어 leave를 부르지 못하므로, open을 시작한 문서와 답이 온 때의 틀 문서를 견준다(5-3 ② 여섯째 검수
    // GB1 · 설계 주인 11-27 — 셸이 틀 문서를 알린다, 게임 키트는 그대로). 두 때 모두 틀 문서를 읽었을 때만 견준다 — 답이 온 때 못 읽은 것을
    // 바뀐 것으로 보면 읽개를 거둔 같은 문서의 open도 RUN_ENDED였다(일곱째 검수 GC2). 코치를 못 받은 open도 먼저 이것을 본다 — 거둔 open은
    // 원래 오류가 아니라 RUN_ENDED다(일곱째 검수 GC3).
    const docNow = frameNow();
    if (closed || run !== runs || left || (doc !== null && docNow !== null && docNow !== doc)) {
      if (coach && !holders.get(coach)) endSet(coach);
      throw ended();
    }
    if (coach) return seat(coach, run, doc);
    try {
      entry.unavailable?.(gameId);
    } catch {
      // 입구의 실패는 문을 막지 않는다
    }
    throw failure ? failure.error : ended();
  }

  return Object.freeze({
    api: Object.freeze({ open }),
    // 셸이 틀의 지금 문서를 돌려주는 함수를 건다(app-shell launchGame — 문을 틀보다 먼저 두므로 그때그때 틀을 찾는 함수다).
    watchFrame(getDocument) {
      frameDocument = typeof getDocument === 'function' ? getDocument : null;
    },
    // 패널이 닫힌다(attachPanelResource) — 문을 치우고(새 open은 바로 RUN_ENDED) 겉과 판은 셸 창의 다음 차례에 닫는다. 셸은 틀을 내리기
    // 전에 이것을 부르므로, 틀이 내려가며(pagehide) 내는 마지막 답이 겉 닫기보다 먼저 든다(끝 판 GD5 — 키트의 leave와 같은 차례).
    dispose() {
      if (closed) return;
      closed = true;
      if (current) retireLater(current);
    },
    get closed() {
      return closed;
    },
  });
}
