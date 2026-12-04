// Atlas 학습의 WORLD 입구(재설계 단계 4 — docs/_ops/qa/atlas-redesign-20261110/단계4_계획.md §6 · §7 · §18-2 · §18-5). 셸이 동적 import로
// 부른다.
// 손님은 이 기기가 원천인 손님 저장소로 간다. 계정은 판을 정해(§18-2 1 · §18-5-5) 둘 가운데 하나로 간다 — 올리는 길(계정 · 동의 판의
// 저장소 + 나르개), 기기 길(동의 꺼짐 · 쓰기 문 닫힘 — 올리지 않는 그 계정의 기기 저장소, F6).
// 열지 못하면(계정 · 첫 받기 · 엔진 묶음 · 지도 · 저장소) 면에 null을 주고 까닭은 failure()가 말한다 — 다음 누름이 다시 정한다.
import { createPracticeNextSession, listeningOf } from './world-practice-next.mjs';
import { createWorldTodayPlan, todayKey, watchHomePlan } from './world-today.mjs';
import { createRoutes, HOME_GAME_BANKS, homeGames } from './world-home-games.mjs';
import {
  buildPositionNext,
  estimateNext,
  examSkills,
  recheckCards,
  servableItems,
  unitRoutes,
  unseenFamilies,
} from './world-position-next.mjs';
import { createDiagnosticNextSession, selectDiagnosticNext, withheldItem } from './world-diagnostic-next.mjs';
import { createMockNextSession, selectMockNext, todayPractice } from './world-mock-next.mjs';
import { createPositionNextView } from './world-position-next-view.mjs';
import {
  buildPlanNext,
  createPlanLog,
  PLAN_LOG_PREFIX,
  planBoard,
  planLogKey,
  planReader,
  planStart,
  recordsComplete,
  sideKey,
} from './world-plan-next.mjs';
import { monthWhy, pickMonth } from './world-lookback-next.mjs';
import { meUnits } from './world-me-next.mjs';
import { clearMonthAnswer, FIRST_GAME } from './world-month-answer.mjs';
import { lifeReviewCandidate } from './world-account.bundle.mjs';
import { createGameDoor, FLOW_CLEARED_SUFFIX, FLOW_MEMORY_PREFIX, GAME_BANKS, gamePrefs } from './world-atlas-game.mjs';

const ENTRY = '/atlas/loader.mjs';
// 입구(로더)를 받는 곳은 여기 하나다 — 코치의 받기(createAtlasNext load)와 미리 받기(warmEngine)가 같이 쓴다.
const importEntry = () => import(ENTRY);

// 엔진을 미리 받는다(B 전 묶음 15 뿌리): 셸이 복원과 나란히(또는 복원 뒤 이 주인에게 입구를 줄 때) 부른다. 로더의 SynkAtlas.load()는 문서에
// 한 약속이라 나중에 코치가 받는 엔진과 같다(못 받으면 그 약속을 비워 다음에 다시 받는다). 실패는 부르는 곳이 삼킨다.
export function warmEngine() {
  return importEntry().then(module => module?.SynkAtlas?.load?.());
}
// 「내 위치」 새 판(4-4a — 단계4_계획 §21-2 ~ 21-5): 계약(칸 셋 · 다시 확인 카드 · 짧은 진단)과 최소 그림. 홈 플래너에 실어 셸에 넘긴다 — 홈 코치
// 하나로 그린다(코치와 지도를 하나 더 열지 않는다, 21-2). 생활 카드는 지금 판 홈과 같은 생활 복습 후보 규칙(lifeReviewCandidate — 계정 묶음,
// world-today.mjs와 같은 주소)으로 연다.
export const positionPlanner = Object.freeze({
  examSkills,
  buildPositionNext,
  unseenFamilies,
  unitRoutes,
  recheckCards,
  // 두뇌가 오늘 낼 수 있는 문항(문항마다 계획을 한 번에 묻는다) — 다시 확인 카드와 홈 짧은 연습 대표가 묻는 물음을 이번 주 계획의 짧은 연습
  // 수도 묻는다(셸 world-learning-ui.mjs supplyOf — i 검수 L1026).
  servableItems,
  selectDiagnosticNext,
  withheldItem,
  createDiagnosticNextSession,
  // 시험 형식 연습 새 판(4-4d — 단계4_계획 §21-23의 1): 구성은 지금 판 selectMock(셸이 넘긴다), 처음 보는 문항은 묶음 만남, 진행은 'world-mock' 코치,
  // 끝 한 장의 「다음 연습」은 그날 낼 것이 있는 짧은 연습만(todayPractice).
  selectMockNext,
  createMockNextSession,
  todayPractice,
  createView: createPositionNextView,
  lifeReview: lifeReviewCandidate,
  // 30일째 문장(4-4c — 단계4_계획 §21-7): 코치(손님 · 동의를 끈 계정)나 서버 읽기가 낸 단위마다의 수에서 이름이 서는 단위 하나를 고르고 이유를 짓는다.
  pickMonth,
  monthWhy,
  // 예상 급수 칸(4-4d — 단계4_계획 §21-23의 2): 코치나 근거 상자가 낸 능력마다의 근거 수를 시험 · 영역으로 묶어 지금 판 문턱으로 센다.
  estimateNext,
  // 「나」 칸(4-5 — 단계4_계획 §22-6): 코치 요약의 단위 줄을 흔들리는 말 · 또렷한 말 · 내가 안다고 한 말로 나눈다(이름은 unitRoutes와 같은 단위 길).
  meUnits,
});
// 이번 주 계획 새 판(4-4b — 단계4_계획 §21-6): 능력 읽개 · 시작점 · 기기 판 기록으로 지금 판의 buildExamPlan을 새 칸으로 읽는다. 홈 코치 하나로
// 짓는다(내 위치와 같은 코치 · 같은 묶음 만남 — 셸 world-learning-ui.mjs weekNext).
export const planPlanner = Object.freeze({ planBoard, planReader, planStart, buildPlanNext, recordsComplete });
// 옛 엔진(atlas/game-learning.js)이 기록을 두던 열쇠 — 판이 오를 때 옮길 본인 값과 쓸 앞 판 열쇠의 이름을 짓는 데만 쓴다.
const LEGACY_KEY = 'synk.atlas.learning.v1.device';
// 「새 길 간 적 있음」 표지 — 계정마다 하나, 판과 무관한 자리(§18-5-5 B4 · R15). 값 { went?: true, path?, revision? } — path · revision은
// 마지막으로 정한 새 길('upload' | 'device')과 그 판이다. 계정을 네트워크로 못 읽을 때 그 값으로 새 길을 연다(끝 판 F1).
export const NEXT_MARK = 'synk.atlas.next.';
// 처음인 기기의 첫 받기를 기다리는 한도(§18-5-5 G4) · 옮기기 물음을 세는 한도(셸이 쓴다).
export const FIRST_SYNC_MS = 4000;
export const GUEST_COUNT_MS = 8000;
// 옮기기 물음 · 로그아웃 표지가 여는 계정 코치의 은행(손님 저장소를 옆으로 열 지도).
const MOVE_BANKS = ['topik-items'];
// 생활 화면의 은행(4-2 — 생활 원고 132문항, 경험 world-life, 단계 4 §19-1 ①).
const LIFE_BANKS = ['world-life'];
// 홈 코치의 은행(4-3 — §20-4): 생활과 짧은 연습 문항 풀 전체(학생의 수준으로 거르기 전)의 은행을 고정 묶음으로 — 설정이 바뀌어도 코치와
// 지도가 하나 더 열리지 않게(설계 검토 H24). 경험 이름은 world-home이다(다른 면과 같은 호스트라 기억은 문서 안에서 하나).
// 4-6e-1(§25-1): 홈 후보 게임 셋의 은행(바람길 · 리듬 · 환승)을 고정으로 더한다 — 코치는 지도에 없는 후보를 지우므로 그 조각을 홈 코치가 열어야
// 게임 줄이 선다. 리듬은 보충 연습 문항이 짧은 연습 풀에 있어 지금도 들지만, 보충 연습이 풀에서 빠져도 남게 적는다.
export const homeBanksOf = pool => [...new Set([...LIFE_BANKS, ...HOME_GAME_BANKS, ...banksOf(pool)])].sort();

// 기록이 바뀐 셈(4-6e-2 — 단계4_계획 §25-3 불변식 다). 셸의 길 표(world-home-games.mjs createRoutes)는 이 셈을 열쇠에 넣어, 셈이 오르면 다음에
// 읽을 때 다시 선다. 셈은 이 문서가 기록부에 쓸 때(입구가 이 문서에서 낸 코치의 겉이 제시 · 답 · 도움 · 전달 · 제외를 쓸 때)와 그 코치의 받기
// 알림(watch — 다른 탭의 refresh · 서버 receive)마다 오른다. 같은 문서의 쓰기는 watch로 오지 않기 때문이다. 화면 목록이나 판 끝을 따르지 않으므로
// 답 없이 닫은 판, 오류로 끊긴 판, 나중에 생기는 화면의 쓰기도 놓치지 않는다(설계 주인 25-12의 16). 순간 맞춤 손잡이(겉의 live()가 돌려준 것)의
// 제시 · 답도 엔진 안쪽 코치로 기록부에 쓰므로, 겉은 그 손잡이도 감싸 셈을 올린다(4-6e-2 검수 F1 — 주문 폭주 · 레이싱).
const WRITES = Object.freeze(['present', 'answer', 'help', 'delivery', 'exclude']);
const HANDLE_WRITES = Object.freeze(['present', 'answer']);
export function createWriteCount() {
  let count = 0;
  const bump = () => {
    count += 1;
  };
  return Object.freeze({
    count: () => count,
    // 코치의 겉 — 쓰는 메서드 다섯은 부를 때 셈을 올리고, 받기 알림(watch)은 듣는 함수를 부르기 전에 셈을 올린다(셸이 홈 코치에 거는 듣기 —
    // 듣는 곳을 따로 늘리지 않는다). 나머지는 그대로 넘긴다. 칸은 코치의 것을 그때그때 읽는다 — 입구 · 로더의 겉은 실린 엔진 판에 그 메서드가
    // 없으면 undefined를 내므로 셸의 typeof 검사가 그대로 선다.
    face(made) {
      if (!made || typeof made !== 'object') return made;
      const face = {};
      const calls = new Map();
      const counted = call => (...args) => {
        try {
          return call(...args);
        } finally {
          bump();
        }
      };
      // 순간 맞춤 손잡이 — 기록부에 쓰는 둘만 감싸고 나머지 칸은 그대로 옮긴다(손잡이는 얼린 값이다).
      const handleOf = handle => {
        if (!handle || typeof handle !== 'object') return handle;
        const copy = { ...handle };
        for (const name of HANDLE_WRITES) if (typeof handle[name] === 'function') copy[name] = counted((...args) => handle[name](...args));
        return Object.freeze(copy);
      };
      const wrapOf = name =>
        name === 'watch'
          ? listener =>
              made.watch((...args) => {
                bump();
                return listener(...args);
              })
          : name === 'live'
            ? (...args) => handleOf(made.live(...args))
            : counted((...args) => made[name](...args));
      for (const name of Object.keys(made)) {
        Object.defineProperty(face, name, {
          enumerable: true,
          get() {
            const value = made[name];
            if (!(WRITES.includes(name) || name === 'watch' || name === 'live') || typeof value !== 'function') return value;
            if (!calls.has(name)) calls.set(name, wrapOf(name));
            return calls.get(name);
          },
        });
      }
      return Object.freeze(face);
    },
  });
}

// 옮기기 물음에 학습 줄을 넣지 않는(null) 까닭 — 길(trail)을 받지 않은 셸 · 기기 길로 확인된 계정이 엔진만 못 받음(기기 길은 손님 기록을
// 올리지 않는다 — 다시 A2, 그 판은 붙들지 않아 다음 연습에서 다시 정한다). 그 밖의 실패(계정을 못 읽음 등)는 「못 셈」이다.
const SETTLED = new Set(['NO_TRAIL', 'DEVICE_UNLOADED']);
// 옮길 것이 없다는 답(손님 저장소가 없다) — 물음에 학습 줄을 넣지 않고 다녀감 표지도 쓰지 않는다.
const NOTHING_TO_MOVE = () => ({ attempts: 0, events: 0, none: true, note: async () => false, close() {} });
// 이 이름의 IndexedDB 저장소가 있을 수 있나 — 목록을 못 읽는 브라우저 · 읽기 실패는 「있을 수 있다」(코치가 열어 본다).
async function storeMaybe(name) {
  try {
    const list = await globalThis.indexedDB?.databases?.();
    return Array.isArray(list) ? list.some(db => db?.name === name) : true;
  } catch {
    return true;
  }
}
// 연습 문항의 열쇠 앞마디 → 지도의 은행 이름. 대개 같은 이름이고(TOPIK 은행 topik-items, 진단이 빌려 쓰는 게임 문항은 그 게임 이름),
// 다른 것만 따로 적는다 — 마을 읽기 문항(synk-town.…)의 은행은 synk-town-reading이다(최종 F4: 빠지면 그 30문항이 색인 밖
// 문항으로 떨어져 단위 · 진도 차례 · 이유 줄을 잃는다). 연습 풀에 새 은행이 들면 시험(world-practice.test.mjs 「은행 조각」)이 먼저 잡는다.
const SAME = [
  'topik-items',
  'blank-slice',
  'entry-check',
  'korean-runner',
  'korean-rhythm',
  'snap-words',
  'subway-rush',
  'talk-rally',
  'order-rush',
  'story-classroom',
];
const BANKS = new Map([...SAME.map(bank => [bank, bank]), ['synk-town', 'synk-town-reading']]);

export function banksOf(pool) {
  const banks = new Set();
  for (const item of pool ?? []) {
    const bank = BANKS.get(String(item?.itemKey ?? '').split('.')[0]);
    if (bank) banks.add(bank);
  }
  return [...banks].sort();
}

// 이 기기의 localStorage — 브라우저가 사이트 저장소를 막으면 속성을 읽기만 해도 SecurityError를 던진다. 그때는 null(표지 없이 연다)이고
// 계기에 남긴다(최종 GB1: 기본 인수에서 던지면 입구가 load 전에 멈췄다).
function deviceStorage(note) {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    note('save', { ok: false, code: 'LEGACY_STORAGE' });
    return null;
  }
}

const NEXT_PATHS = new Set(['upload', 'device']);
function markOf(storage, owner) {
  try {
    const value = JSON.parse(storage?.getItem?.(NEXT_MARK + owner) ?? 'null');
    const went = value?.went === true;
    const path = went && NEXT_PATHS.has(value?.path) ? value.path : null;
    const revision = path && Number.isSafeInteger(value?.revision) && value.revision > 0 ? value.revision : null;
    return { went, path: revision ? path : null, revision };
  } catch {
    return { went: false, path: null, revision: null };
  }
}
function writeMark(storage, owner, patch) {
  const was = markOf(storage, owner);
  const next = { ...was, ...patch };
  // 마지막 길 · 판은 내려가지 않는다 — 계정의 판은 오르기만 한다. 늦게 온 계정 읽기, 늦게 끝난 앞 비우기, 앞 판의 코치가 앞 판을 적으면
  // 다음 오프라인 시작이 비운 판을 열었다(4-5 끝 판 GC2 · GC3).
  if (Number.isSafeInteger(was.revision) && Number.isSafeInteger(patch.revision) && patch.revision < was.revision) {
    next.path = was.path;
    next.revision = was.revision;
  }
  const kept = next.went && NEXT_PATHS.has(next.path) && Number.isSafeInteger(next.revision) && next.revision > 0;
  try {
    storage?.setItem?.(
      NEXT_MARK + owner,
      JSON.stringify({
        ...(next.went ? { went: true } : {}),
        ...(kept ? { path: next.path, revision: next.revision } : {}),
      }),
    );
    return true;
  } catch {
    return false;
  }
}

// 같은 판의 길을 정한 계정 읽기 표 { revision, sent, path } — sent는 그 판의 길을 정한 계정 읽기 가운데 가장 늦게 떠난 때(기기 시계)이고, path는
// 그 읽기가 정한 길이다. 길 표지를 적는 쓰는 차례(claimPath · settlePath)가 쓴다(5-3 ② 아홉째 검수 준비 P3 · 설계 주인 11-30).
// 판을 올리지 않고 길만 바꾸는 서버 쓰기 깃발(learningSync)이 바뀌는 좁은 창에서, 같은 기기의 두 탭 가운데 앞서 읽은 탭의 늦은 확인(올리는
// 길의 첫 받기 · 기기 길의 판 정하기 끝)이 더 늦게 읽은 탭이 적은 같은 판의 길을 덮었다. 다음 오프라인 재개가 계정이 쓰지 않는 길의 저장소를
// 열어 그 문서의 답이 계정의 길에서 보이지 않았다. 길 표지(NEXT_MARK)의 꼴은 그대로 두고 따로 적는다. 수명은 길 표지와 같다 — 계정마다 한
// 칸이고, 길 표지처럼 지우는 자리가 없다.
export const PATH_READ_MARK = 'synk.atlas.path-read.';
// 표를 읽는다 — { revision, sent, path } · null(없음 · 꼴이 틀림) · undefined(못 읽음).
function pathReadOf(storage, owner) {
  let raw;
  try {
    raw = storage.getItem(PATH_READ_MARK + owner);
  } catch {
    return undefined;
  }
  try {
    const value = JSON.parse(raw ?? 'null');
    return Number.isSafeInteger(value?.revision) && value.revision > 0 && Number.isSafeInteger(value?.sent) && value.sent > 0 && NEXT_PATHS.has(value?.path)
      ? { revision: value.revision, sent: value.sent, path: value.path }
      : null;
  } catch {
    return null;
  }
}
// 표에 적는다 — 적었으면 참, 못 적었으면(용량 · 막힌 저장소) 거짓.
function writePathRead(storage, owner, entry) {
  try {
    storage.setItem(PATH_READ_MARK + owner, JSON.stringify(entry));
    return true;
  } catch {
    return false;
  }
}

// 「새 길 간 적 있음」을 더 새 판으로만 옮긴다 — 표지가 이미 이 판이나 더 새 판이면 그대로 둔다. 같은 판의 길은 확인된 쪽만 바꾼다: 기기 길은
// 판 정하기가 끝 그물을 지난 뒤, 올리는 길은 첫 받기(markWent)가. 판을 올리지 않고 길만 바꾸는 서버 쓰기 깃발(capabilities.learningSync)이나
// 늦게 온 읽기가 확인 전에 같은 판의 길을 덮지 않게(입구 다시 검수 -d A1). 판 정하기 끝 · 판 견줌이 쓴다.
function advanceMark(storage, owner, path, revision) {
  const was = markOf(storage, owner);
  // 새 길에 간 적 없는 기기의 표지는 첫 받기(markWent)만 적는다 — 판 견줌이 먼저 적으면 첫 받기가 실패해도 빈 저장소로 새 길을 열었다(5-3 전
  // 고침 E2).
  if (!was.went) return true;
  if (was.revision != null && was.revision >= revision) return true;
  return writeMark(storage, owner, { went: true, path, revision });
}

// ── 연습 기록 비우기의 입구 몫(4-5 — 단계4_계획 §22-4 · 22-1의 4) ──────────────────────────────────────────
// 「비웠는가」는 판 견줌으로 정한다(설계 주인 11-19 아침 — 설계 검토 atlas-redesign-stage4-me-clearing-design-20261119). 결과를 모르는
// 비우기를 따로 적는 표지는 없다 — 한 칸을 여러 탭이 「누구 것인가」를 따지며 고쳐 쓰던 짜임에서 P1이 거듭 나왔다(-c GA3 · GC2 · 끝 판 F3).
//   CLEARED_MARK — 계정마다 오르기만 하는 수 둘 { account, settled, asked }. settled는 이 기기가 몫(본인 값 옮기기 · 앞 판 쓸기 · 30일째 답)을
//   마친 마지막 비우기의 판, asked는 마지막 비우기(lastClear)를 읽는 데 성공했을 때의 계정 판이다. 판을 다시 정할 때 계정 판이 asked보다
//   올랐으면 lastClear를 읽고, 그 판이 settled보다 크면 누가 비웠든(누른 기기 · 다른 기기 · 결과를 모르던 이 기기의 비우기) 이 기기의 몫을 한다.
//   몫은 다시 해도 같아 여러 탭이 겹쳐도 큰 값이 이기면 된다(「새 길 간 적 있음」의 판과 같은 규칙).
//   CLEARING_MARK — 「남은 걸음」 표지, 계정마다 하나 { account, path, revision, at, left }. 서버 비우기는 끝났고(revision은 비운 뒤의 새 판) 이
//   기기의 손님 저장소 걸음이 남았다 — 'cleared'(넷째 걸음) · 'legacy'(전에 적힌 표지 — 할 걸음 없이 거둔다) · 'sweep'(앞 판 쓸기만 — 못 지운 열쇠가
//   있다, 4-5 끝 판 GC6). 더 큰 판의 표지가 이기고(그 판의 넷째 걸음 경계가 앞 판의 것을 덮는다), 걸음을 마친 뒤에는 판과 남은 걸음이
//   그대로일 때만 지운다(GC2). 남은 걸음은 늘 앞 판 쓸기를 다시 한다. left가 없는 옛 꼴(결과를 모르던 표지)은 읽지 않는다.
export const CLEARING_MARK = 'synk.atlas.clearing.';
export const CLEARED_MARK = 'synk.atlas.cleared.';
// 마지막 비우기가 누른 비우기의 시작보다 앞서 끝났는지 서버 시각으로 견줄 때의 여유(시계 어긋남을 재는 읽기의 오간 시간 절반에 더한다).
const CLOCK_SLACK_MS = 2000;
const LEFT = new Set(['cleared', 'legacy', 'sweep']);
export function clearingOf(storage, owner) {
  try {
    const value = JSON.parse(storage?.getItem?.(CLEARING_MARK + owner) ?? 'null');
    if (
      value?.account !== owner ||
      !NEXT_PATHS.has(value.path) ||
      !Number.isSafeInteger(value.revision) ||
      value.revision < 1 ||
      !Number.isFinite(value.at) ||
      !LEFT.has(value.left)
    )
      return null;
    return { path: value.path, revision: value.revision, at: value.at, left: value.left };
  } catch {
    return null;
  }
}
// 판 견줌의 두 수 — 못 읽으면 0(처음 보는 기기는 다시 정할 때 한 번 묻는다).
const countOf = value => (Number.isSafeInteger(value) && value > 0 ? value : 0);
export function clearedOf(storage, owner) {
  try {
    const value = JSON.parse(storage?.getItem?.(CLEARED_MARK + owner) ?? 'null');
    if (value?.account !== owner) return { settled: 0, asked: 0 };
    return { settled: countOf(value.settled), asked: countOf(value.asked) };
  } catch {
    return { settled: 0, asked: 0 };
  }
}
// 두 수를 올린다(내리지 않는다 — 늦게 끝난 앞 비우기나 늦게 온 읽기가 작은 판을 적어도 그대로다). 못 쓰면 거짓 — 다음 다시 정하기가 또 묻는다.
function raiseCleared(storage, owner, { settled = 0, asked = 0 }) {
  const was = clearedOf(storage, owner);
  const next = { settled: Math.max(was.settled, countOf(settled)), asked: Math.max(was.asked, countOf(asked)) };
  if (next.settled === was.settled && next.asked === was.asked) return true;
  try {
    storage?.setItem?.(CLEARED_MARK + owner, JSON.stringify({ account: owner, ...next }));
    return true;
  } catch {
    return false;
  }
}
// 이 기기가 서버 답에서 본 가장 새 판(설계 검토 F3) — 계정마다 오르기만 하는 수 하나 { account, seen }. 표지로 열기(keptPath)에만 쓴다. 문서
// 안 값만 들면 여섯째 검수 GC2가 새로고침 하나 건너로 옮겨 간다 — 판 2를 읽고 새 판의 표지를 적기 전에 문서가 닫히거나 망이 끊기면 다음
// 오프라인 시작이 표지의 판 1을 열었다. 방금 읽은 줄을 버리는 데는 쓰지 않는다 — 리허설 서버를 새로 깔아 판이 1로 돌아갔을 때 온라인
// 읽기까지 영영 버리지 않게(그 가름은 문서 안 값만 본다). 판 견줌의 두 수(CLEARED_MARK)와 같은 규칙이고 자리는 따로 둔다 — 그 칸은 이 기기가
// 몫을 마친 때에만 쓰는 자리라, 읽을 때마다 오르는 이 수를 섞지 않는다. 길은 적지 않으니 「같은 판의 길은 확인된 쪽만 바꾼다」(advanceMark)와
// 부딪히지 않는다.
export const SEEN_MARK = 'synk.atlas.seen.';
function seenOf(storage, owner) {
  try {
    const value = JSON.parse(storage?.getItem?.(SEEN_MARK + owner) ?? 'null');
    return value?.account === owner ? countOf(value.seen) : 0;
  } catch {
    return 0;
  }
}
// 올린다(내리지 않는다). 못 쓰면 거짓 — 그때도 이 문서의 표지로 열기는 문서 안 값(보기의 가장 새 판)이 막는다.
function raiseSeen(storage, owner, revision) {
  if (!storage || !(countOf(revision) > seenOf(storage, owner))) return true;
  try {
    storage.setItem(SEEN_MARK + owner, JSON.stringify({ account: owner, seen: revision }));
    return true;
  } catch {
    return false;
  }
}
// 서버 시각 값(밀리초 수 · ISO 글) → 밀리초, 읽을 수 없으면 null.
const msOf = value => {
  const ms = typeof value === 'number' ? value : typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isFinite(ms) ? ms : null;
};
function clearingOwners(storage) {
  const out = [];
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const name = storage.key(index);
      if (typeof name === 'string' && name.startsWith(CLEARING_MARK)) out.push(name.slice(CLEARING_MARK.length));
    }
  } catch {
    return [];
  }
  return out;
}
function writeClearing(storage, owner, mark) {
  try {
    if (!mark) storage?.removeItem?.(CLEARING_MARK + owner);
    else
      storage.setItem(
        CLEARING_MARK + owner,
        JSON.stringify({
          account: owner,
          path: mark.path,
          revision: mark.revision,
          at: mark.at,
          left: mark.left,
        }),
      );
    return true;
  } catch {
    return false;
  }
}
// 옛 엔진 구역(synk-account scopedStorage — `synk.account.<계정 열쇠>.r<판>.`). 계정 열쇠는 올리는 길이면 계정 id, 기기 길이면 local:<계정 id>다.
const zoneOf = (owner, path, revision) =>
  `synk.account.${path === 'upload' ? owner : `local:${owner}`}.r${revision}.`;
// 학생 본인 값 — 판이 올라도 남긴다(22-4 「판이 올라도 남기는 값」): 고른 화면 값과 한글 진도 사본. 오늘 상태(.today)와 내용 기억(.flow)은
// 엔진에서 나온 값이라 옮기지 않는다.
const OWN_KEYS = [`${LEGACY_KEY}.presentation`, 'hangul-stage.v1'];
// 본인 값을 새 판 구역으로 옮긴다 — 값이 남아 있는 가장 가까운 앞 판 구역에서(판이 둘 넘게 올라도, 이 기기가 그사이의 비우기를 몰랐어도
// 잇는다 — 설계 검토 F1). 새 판 구역에 이미 값이 있으면 덮지 않는다. 열쇠를 셀 수 없는 저장소면 바로 앞 판 구역만 본다. 못 읽거나
// 못 쓰면 그 열쇠만 건너뛴다.
function moveOwn(storage, owner, path, revision) {
  const zone = `synk.account.${path === 'upload' ? owner : `local:${owner}`}.r`;
  const to = zoneOf(owner, path, revision);
  let whole = true;
  let names = null;
  try {
    const count = storage?.length;
    if (typeof storage?.key === 'function' && Number.isSafeInteger(count) && count >= 0) {
      names = [];
      for (let index = 0; index < count; index += 1) {
        const name = storage.key(index);
        if (typeof name === 'string') names.push(name);
      }
    }
  } catch {
    names = null;
  }
  for (const name of OWN_KEYS)
    try {
      if (storage.getItem(to + name) != null) continue;
      let from = revision > 1 ? revision - 1 : null;
      if (names) {
        from = null;
        for (const key of names) {
          const found = key.startsWith(zone) ? /^(\d+)\.(.+)$/.exec(key.slice(zone.length)) : null;
          const at = found && found[2] === name ? Number(found[1]) : 0;
          if (at > 0 && at < revision && (from == null || at > from)) from = at;
        }
      }
      const value = from == null ? null : storage.getItem(zoneOf(owner, path, from) + name);
      // 쓰기 바로 앞에서 빈칸을 한 번 더 본다 — 위의 열쇠 이름 훑기와 앞 판 값 읽기 사이에 새 판 구역에 적힌 값을 덮지 않게. 이 줄과 쓰기
      // 사이에 끼는 다른 탭의 쓰기는 남는다(계획 §6 한계 잣대 15 — 본인 값 옮기기).
      if (value != null && storage.getItem(to + name) == null) storage.setItem(to + name, value);
    } catch {
      whole = false; // 그 열쇠만 건너뛰고, 다 옮기지 못한 것을 알린다(입구 다시 검수 GB5)
    }
  return whole;
}
// 앞 판 구역의 엔진 기록 열쇠(구역 앞머리 뒤의 이름) — 옛 엔진의 학습 로그와 그 쪽 · 쓰는 중 표지, 내용 기억, 옛 엔진 올리기 대기열과 그
// 쪽 · 쓰는 중 표지(계정 구역에서도 학습자 열쇠는 device다 — 11-18 조사). 구역 앞머리로 통째로 쓸지 않는다 — 본인 값 · 오늘 상태는 둔다.
function engineRecord(name, accountKey) {
  if (name === `${LEGACY_KEY}.flow`) return true;
  return [LEGACY_KEY, `synk.atlas.learning-sync.v1.${accountKey}`].some(
    base => name === base || name.startsWith(`${base}.page.`) || name.startsWith(`${base}.writer.`),
  );
}
// 앞 판 쓸기(22-4 올리는 계정 3) — 이 계정의 두 구역(계정 id · local:)에서 판이 below보다 앞선 엔진 기록 열쇠와, 그 판들의 판 기록 열쇠
// (synk.world.plan-log.v1:<저장소 이름>)를 지운다. 판이 확실히 앞선 것만 지운다 — 늦게 도는 탭이 다른 탭의 새 판 기록을 지우지 않게(GA2).
// 열쇠를 셀 수 없는 저장소면 쓸지 않는다(null). 한 열쇠를 지우다 던져도 나머지는 지우고, 못 지운 열쇠가 있으면 거짓이다 — 입구가 「일부만
// 비움」으로 알리고 표지에 쓸기를 남겨 다음 다시 정하기가 다시 쓴다(4-5 끝 판 GC6). 다 지웠으면 참.
function sweepEarlier(storage, owner, below) {
  const names = [];
  try {
    const count = storage?.length;
    if (typeof storage?.key !== 'function' || !Number.isSafeInteger(count) || count < 0) return null;
    for (let index = 0; index < count; index += 1) {
      const name = storage.key(index);
      if (typeof name === 'string') names.push(name);
    }
  } catch {
    return null;
  }
  const drop = [];
  for (const accountKey of [owner, `local:${owner}`]) {
    const zone = `synk.account.${accountKey}.r`;
    const plans = `${PLAN_LOG_PREFIX}synk-atlas:${accountKey}:`;
    // 앞 판의 순간 맞춤 내용 기억(4-6b — 단계4_계획 §23-4, GA9): 저장소 이름이 판마다라 열쇠도 판마다다.
    const flows = `${FLOW_MEMORY_PREFIX}synk-atlas:${accountKey}:`;
    for (const name of names)
      if (name.startsWith(zone)) {
        const found = /^(\d+)\.(.+)$/.exec(name.slice(zone.length));
        if (found && Number(found[1]) < below && engineRecord(found[2], accountKey)) drop.push(name);
      } else if (name.startsWith(plans) || name.startsWith(flows)) {
        const revision = name.slice((name.startsWith(plans) ? plans : flows).length);
        if (/^\d+$/.test(revision) && Number(revision) < below) drop.push(name);
      }
  }
  let whole = true;
  for (const name of drop)
    try {
      storage.removeItem(name);
    } catch {
      whole = false; // 나머지는 지운다
    }
  return whole;
}
// 저장소의 열쇠 목록 — 셀 수 없는 저장소면 null.
function storageKeys(storage) {
  try {
    const count = storage?.length;
    if (typeof storage?.key !== 'function' || !Number.isSafeInteger(count) || count < 0) return null;
    const names = [];
    for (let index = 0; index < count; index += 1) {
      const name = storage.key(index);
      if (typeof name === 'string') names.push(name);
    }
    return names;
  } catch {
    return null;
  }
}
// 저장소 이름 name의 마지막으로 비운 세대 — 엔진 내용 기억의 비운 세대 표지({ v: 1, gen }, 손님 비우기가 적는다). 없거나 읽지 못하면 null.
// 판 기록은 이 세대가 연 때의 세대보다 크면 쓰지 않는다(createPlanLog cleared — 4-6e-2 검수 GC1).
function clearedGen(storage, name) {
  try {
    const value = JSON.parse(storage.getItem(`${FLOW_MEMORY_PREFIX}${name}${FLOW_CLEARED_SUFFIX}`) ?? 'null');
    return value?.v === 1 && Number.isSafeInteger(value.gen) && value.gen > 0 ? value.gen : null;
  } catch {
    return null;
  }
}
// 코치를 열기 전에 본 비운 세대 표지와 판 기록 열쇠의 가장 뒤 세대(createPlanLog opened). 코치가 기록부를 읽기 전에 부른다 — 뒤에 부르면 여는
// 사이 다른 탭이 비운 것을 「열 때 있던 것」으로 본다.
function seenBefore(storage, name) {
  let last = 0;
  const base = sideKey(PLAN_LOG_PREFIX, name, 0);
  for (const key of storageKeys(storage) ?? []) {
    const gen = key.startsWith(`${base}@`) ? Number(key.slice(base.length + 1)) : Number.NaN;
    if (Number.isSafeInteger(gen) && gen > last) last = gen;
  }
  return Object.freeze({ mark: clearedGen(storage, name) ?? 0, last });
}
// 그 열쇠 값의 세대(gen) — 없거나 읽지 못하면 null.
function storedGen(storage, name) {
  try {
    const gen = JSON.parse(storage.getItem(name) ?? 'null')?.gen;
    return Number.isSafeInteger(gen) ? gen : null;
  } catch {
    return null;
  }
}
// 세대 쓸기(단계4_계획 §25-3 불변식 가 · 설계 주인 조건 1) — 저장소 이름 name의 기기 쪽 곁 기록(순간 맞춤 내용 기억 · 판 기록 두 앞마디) 가운데
// 지금 세대 gen보다 앞선 세대의 열쇠를 지운다. 열쇠는 판 기록과 같은 함수(sideKey)로 짓는다.
//   - 「@k」 열쇠는 k가 gen보다 작을 때만 지운다. 뒤 세대 열쇠는 연 직후 다른 탭이 비워 선 것일 수 있어 남긴다(앞 판 쓸기 sweepEarlier와 같은 규칙).
//   - 기본 열쇠(세대 0)는 값에 든 세대가 gen보다 앞설 때만 지운다 — 엔진은 세대 열쇠가 없으면 기본 열쇠에 같은 세대로 든 앞 꼴 기억을 이어받는다
//     (4c 20beea9ed — 쓸기는 그 이어받기를 깨지 않는다).
//   - gen 없는 옛 꼴 판 기록은 세대 1 이상이면 어디서 왔는지 가를 수 없어 옮기지 않고 지운다(v8 검토 · 설계 주인 25-12의 16). 세대 0이면 그 자리에서
//     gen 0을 실어 이어받는다(createPlanLog adopt — 두 번 돌려도 한 번만 적는다).
//   - 내용 기억의 비운 세대 표지(#cleared)와 이름이 다른 저장소의 열쇠는 건드리지 않는다 — 비운 것을 모르는 탭을 막는 것이 그 표지다(25-12의 13).
// 입구는 문서에서 한 저장소 · 한 세대의 코치를 처음 열 때와 손님 기록을 비운 직후에 부른다. 열쇠를 셀 수 없는 저장소면 쓸지 않는다(null). 한
// 열쇠를 지우다 던져도 나머지는 지우고 거짓, 다 했으면 참.
function sweepGenerations(storage, name, gen, opened = null) {
  if (!storage || typeof name !== 'string' || !name || !Number.isSafeInteger(gen) || gen < 0) return null;
  const names = storageKeys(storage);
  if (!names) return null;
  const plans = sideKey(PLAN_LOG_PREFIX, name, 0);
  const flows = sideKey(FLOW_MEMORY_PREFIX, name, 0);
  const drop = [];
  for (const key of names)
    for (const base of [plans, flows]) {
      if (!key.startsWith(base)) continue;
      const rest = key.slice(base.length);
      if (rest === '') {
        const was = storedGen(storage, key);
        if (was !== null ? was < gen : base === plans && gen > 0) drop.push(key);
      } else if (/^@\d+$/.test(rest)) {
        if (Number(rest.slice(1)) < gen) drop.push(key);
      }
      // 그 밖(비운 세대 표지 #cleared · 이름이 더 긴 다른 저장소)은 건드리지 않는다.
    }
  if (gen === 0) createPlanLog({ storage, store: name, gen, cleared: () => clearedGen(storage, name), opened }).adopt();
  let whole = true;
  for (const key of drop)
    try {
      storage.removeItem(key);
    } catch {
      whole = false; // 나머지는 지운다
    }
  return whole;
}
// 손님 저장소의 걸음 결과 → 남은 걸음. 안 됐으면 앞의 남은 걸음 그대로(없었으면 'cleared'), 됐으면 null.
const leftOf = (guest, before = null) => (guest?.ok === false ? (before ?? 'cleared') : null);

// 리허설 계정 길 — 리허설 서버의 /api/world/rehearsal/trail(rehearsal-trail.mjs)을 운영 계정 클라이언트(trail.get · post — talk
// lib/synk-account-client.js)와 같은 꼴로 감싼다. 오류는 { code, status, retryable, revision?, ids? }(엔진 sync.mjs failureOf가 가른다).
// headers(): 리허설 세션의 머리말(Authorization · X-Synk-Rehearsal-Tab — WorldClient와 같은 것). 운영은 world-account.mjs prepareAtlasTrail.
// owner(): 지금 세션의 주인 — 나르개를 받은 때의 주인과 다르면 요청 앞뒤에서 ACCOUNT_CHANGED로 던진다(운영 prepareAtlasTrail의 check와 같은
// 꼴 — 연습을 여는 사이 다른 합성 계정으로 들어오면 앞 계정의 코치가 새 토큰으로 받은 요약을 앞 계정 저장소에 받던 것, 넘친 #19).
// 손님 세션(로그아웃한 뒤)이면 계정 줄을 묻지 않고, 받은 줄에는 그때의 주인(account)을 싣는다 — 입구가 제 주인과 견준다(끝 판 둘째 C).
// onAuth(): 401을 받으면 부른다 — 셸이 WorldClient의 401과 같은 일(로그인으로)을 한다. 운영 나르개는 401에서 세션을 닫는데 리허설 나르개는
// 클라이언트를 지나지 않아 아무도 받지 않았다 — 세션이 끝난 뒤 안내 없이 기기에만 쌓였다(끝 판 둘째 넘친 #9).
export function rehearsalTrail({ fetcher = (...args) => globalThis.fetch(...args), headers = () => ({}), owner = () => null, onAuth = null } = {}) {
  const changed = () => Object.assign(new Error('ACCOUNT_CHANGED'), { code: 'ACCOUNT_CHANGED' });
  // 401은 주인이 그대로일 때만 셸에 알린다(로그인으로) — 앞 계정의 늦은 요청이 새 세션까지 로그인 화면으로 돌리지 않게(합친 끝 판
  // GC1 · C5). 주인이 바뀌었으면 그 답은 ACCOUNT_CHANGED로 버린다.
  async function call(path, { method = 'GET', body } = {}, from = undefined) {
    if (from !== undefined && owner() !== from) throw changed();
    let data;
    try {
      data = await send(path, { method, body });
    } catch (error) {
      if (from !== undefined && owner() !== from) throw changed();
      if (error?.status === 401)
        try {
          onAuth?.();
        } catch {
          // 셸의 정리는 실패를 던지는 것을 막지 않는다
        }
      throw error;
    }
    if (from !== undefined && owner() !== from) throw changed();
    return data;
  }
  async function send(path, { method = 'GET', body } = {}) {
    let response;
    try {
      response = await fetcher(`/api/world/${path}`, {
        method,
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Synk-Product': 'world',
          'X-Synk-Contract': '1',
          'X-Synk-Rehearsal': '1',
          ...headers(),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw Object.assign(new Error('NETWORK'), { code: 'NETWORK', retryable: true });
    }
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    // 받기(GET)의 성공 응답은 본문이 객체여야 한다 — 본문을 못 읽은 200이나 객체가 아닌 JSON(false · 0 · 글)을 끝난 받기로 치지 않게(j 검수
    // I921 · l 검수 GO1).
    if (response.ok && method === 'GET' && (data === null || typeof data !== 'object'))
      throw Object.assign(new Error('BAD_RESPONSE'), { code: 'BAD_RESPONSE', status: response.status, retryable: true });
    if (!response.ok || data?.ok === false) {
      const status = response.status;
      const code = (typeof data?.error === 'string' ? data.error : data?.error?.code) || 'SERVER_UNAVAILABLE';
      throw Object.assign(new Error(code), {
        code,
        status,
        retryable: status >= 500 || status === 408 || status === 429,
        ...(Number.isSafeInteger(data?.revision) ? { revision: data.revision } : {}),
        ...(Array.isArray(data?.ids) ? { ids: data.ids } : {}),
      });
    }
    return data;
  }
  const query = (revision, since) => {
    const q = new URLSearchParams({ revision: String(revision) });
    if (since) {
      q.set('edition', since.edition);
      q.set('since', String(since.seq));
      if (since.gen) q.set('gen', since.gen);
    }
    return q.toString();
  };
  return async () => {
    const from = owner();
    if (from === 'guest') throw changed();
    const data = await call('rehearsal/trail-account', {}, from);
    return {
      ...(typeof from === 'string' && from ? { account: from } : {}),
      learning: data?.learning ?? null,
      learningSync: data?.capabilities?.learningSync === true,
      transport: at =>
        Object.freeze({
          get: since => call(`rehearsal/trail?${query(at, since)}`, {}, from),
          post: (events, since) =>
            call('rehearsal/trail', { method: 'POST', body: { revision: at, events, ...(since ? { since } : {}) } }, from),
          // 30일째 문장의 돌아보기 읽기(단계 4 계획 §21-22) — offset = 기기의 현지 시각 − UTC(분).
          lookback: offset =>
            call(`rehearsal/trail-lookback?${new URLSearchParams({ revision: String(at), offset: String(offset) })}`, {}, from),
          // 예상 급수의 근거 읽기(단계 4 계획 §21-23의 2) — game · days는 상자(world-month-answer.mjs FIRST_KIND)가 준다.
          firstAnswers: ({ game, days }) =>
            call(`rehearsal/trail-first-answers?${new URLSearchParams({ revision: String(at), game, days: String(days) })}`, {}, from),
          // 연습 기록 비우기(단계 4 계획 §22-4) — 이 판으로 비운다. 답의 revision이 비운 뒤의 새 판이다.
          clear: () => call('rehearsal/trail-clear', { method: 'POST', body: { revision: at } }, from),
          // 판 응답 읽기(단계 4 계획 §22-5) — 30일 안, 뺀 것 제외, 새것부터.
          responses: () => call(`rehearsal/trail-responses?${new URLSearchParams({ revision: String(at) })}`, {}, from),
        }),
      // 마지막 비우기 읽기(단계 4 계획 §22-4) — 판을 묻지 않는다. 답은 revision(지금 판) · lastClear({ revision, at } | null).
      lastClear: () => call('rehearsal/trail-clear', {}, from),
    };
  };
}

// 딸린 사건의 부모 번호(제시 · 제외 대상 · 마침 · 결정).
const parentOf = event => event?.presentationId ?? event?.targetId ?? event?.completionId ?? event?.decisionId ?? null;
// 첫 답 수(물음의 「답 N개」): 옛 꼴 · 2판 모두 첫 시도의 답.
const firstAnswers = events =>
  events.filter(event => event?.type === 'practice.attempted' && event.attemptNo === 1).length;
// 생활 경험(world-life — life-items.mjs LIFE_GAME_ID)의 몫 { attempts, events } — 물음은 생활 레슨의 답을 생활 줄에 센다(짧은 진단 · 연습
// 줄에 넣으면 생활 레슨만 한 손님에게 같은 답이 다른 이름으로 두 줄에 섰다 — 합친 끝 판 넘친 #8). 2판은 판 번호(set.<경험>.… — §19
// M9)와 판 결정 · 마침의 경험 이름(<경험>.set), 옛 꼴은 결정의 경험 이름으로 가리고, 딸린 사건은 부모(제시 · 결정 · 마침 · 제외 대상)를 따른다.
const LIFE_GAME = 'world-life';
const lifeOwn = event =>
  event?.experienceId === LIFE_GAME ||
  event?.experienceId === `${LIFE_GAME}.set` ||
  (typeof event?.setId === 'string' && event.setId.startsWith(`set.${LIFE_GAME}.`));
function lifeShare(events) {
  const byId = new Map(events.map(event => [event?.id, event]));
  const life = events.filter(event => {
    const seen = new Set();
    for (let at = event; at && !seen.has(at); at = byId.get(parentOf(at))) {
      if (lifeOwn(at)) return true;
      seen.add(at);
    }
    return false;
  });
  return { attempts: firstAnswers(life), events: life.length };
}

// 게임 판이 판 기록에 적는 형식 — 이번 주 계획이 세는 듣기 · 읽기(§25-3 「셈」).
const GAME_AREAS = Object.freeze(['listening', 'reading']);
// 판을 정하지 못했다 — 면에 null을 주고, 까닭은 계기(PATH_<code>)와 failure()가 말한다.
const UNAVAILABLE = code => ({ path: 'unavailable', code });
const GUEST = Object.freeze({ path: 'guest' });
// 기다림 감싸개의 표식(설계 검토 F8) — 기다린 사이 입구가 닫힘 · 판을 다시 정함.
const CLOSED = Object.freeze({ stale: 'closed' });
const MOVED = Object.freeze({ stale: 'moved' });

// ── 계정 보기(설계 검토 물음 1 — 5-3 ② 일곱째 다시 짓기) ──────────────────────────────────────────
// 계정 읽기 · 마지막 비우기 · 판 알림이 「지금도 유효한가」를 한곳에서 정하는 I/O 없는 덩이다. 입구는 서버 답을 받는 모든 자리에서 이 문
// 셋(줄 읽음 line · 거절 refuse · 판 알림 notice)만 부르고, 보기가 무를 일을 정하면 그 자리에서 곧바로 무른다.
// 지난 회차마다 읽기 자리가 거절 표 · 못 읽은 판을 저마다 끌어다 보다가, 보지 않는 자리에서 P1이 났다(5-3 ② 셋째 ~ 여섯째 검수).
//   차례 — 읽기가 떠날 때 하나씩 받는다(depart).
//   거절 — 도착한 때까지 떠난 차례 수(물높이)를 적는다. 떠난 차례를 묻지 않고 도착하면 선다 — 운영의 거절(401 · 주인 바뀜 · 계정 없음)은
//     세션이 닫히는 쪽이라 되돌아오지 않는다(F4). 물높이보다 뒤에 떠난 읽기가 꼴 맞는 줄을 받아야 풀린다 — 거절보다 먼저 떠난 읽기의
//     성공이 늦게 와 거절을 지웠다(여섯째 검수 GA1). 꼴 틀린 줄(깨진 200 답)은 세우지도 풀지도 않는다(다섯째 검수 B2).
//   가장 새 판 — 어느 답에서든 본 판의 최댓값(문서 안 · 오르기만). 물린 판 — 서버가 판 울타리 · 동의 꺼짐으로 물린 판과 길(409 · 403).
//   못 읽은 판 — 알림 뒤 계정을 못 읽은 판(세대). 다음 연습 · 물음이 다시 읽어 정한다(이름만 옮겼다 — 설계 검토 물음 4).
// 거절 기억은 문서 안 값이다 — 거절 뒤 새로고침해 오프라인으로 열면 같은 계정의 표지로 열고, 망이 이어지면 첫 계정 읽기가 거절을 다시 세워
// 그 판을 무른다(설계 주인 11-27에 받은 한계).
export function createAccountView() {
  let sent = 0;
  let refusedAt = null;
  let newest = 0;
  const fences = new Set();
  let unsureAt = null;
  let unsureSince = null;
  let unsureBlind = false; // 그 세대에 차례를 모르는 「못 읽음」이 섰다 — 지우지 않는다
  const raise = revision => {
    if (!Number.isSafeInteger(revision) || revision <= newest) return false;
    newest = revision;
    return true;
  };
  return Object.freeze({
    depart: () => (sent += 1),
    // 줄 읽음 — ticket은 그 읽기가 떠날 때 받은 차례다. 꼴 맞는 줄(판이 1 이상의 안전한 정수 · 나르개가 함수 — 판 정하기가 판을 정하는 줄과
    // 같은 가름)만 센다. 가장 새 판이 올랐으면 참.
    line(ticket, line) {
      const revision = line?.learning?.revision;
      if (!(Number.isSafeInteger(revision) && revision >= 1 && typeof line?.transport === 'function')) return false;
      // 닫힘 울타리(뿌리 마 — 설계 주인 11-30 21시). 이 판의 올리는 길이 열린 줄(동의 · 쓰기 문)이 아니면 그 판의 올리는 길을 표지로 열지
      // 않는다. 어느 판을 쥐고 읽었든, 어느 자리가 읽었든 같다 — 판과 상관없는 값이라 세대를 보지 않고 여기서 넣는다. 받은 자리마다 넣다가
      // 한 자리가 문 앞에서 돌아가 빠졌다(셸 알림의 다시 읽기). 줄에서 울타리를 넣는 자리는 여기 하나다(시험이 센다).
      if (!(line.learning.enabled === true && line.learningSync === true)) fences.add(`upload:${revision}`);
      if (refusedAt !== null && ticket > refusedAt) refusedAt = null;
      return raise(revision);
    },
    refuse() {
      refusedAt = sent;
    },
    // 판 알림 — revision은 서버가 알린 판(마지막 비우기의 판 · 읽은 때의 지금 판 · 비운 뒤의 판 · 409의 판), fence는 서버가 물린 판
    // { path, revision }이다. 가장 새 판이 올랐으면 참.
    notice({ revision = null, fence = null } = {}) {
      if (NEXT_PATHS.has(fence?.path) && Number.isSafeInteger(fence.revision)) fences.add(`${fence.path}:${fence.revision}`);
      return raise(revision);
    },
    // 「못 읽음」 표시 — since는 그 표시를 세운 읽기가 떠나기 바로 앞에 받은 문서 안 차례(depart)다. 지우는 다시 보기는 그보다 늦게 떠난
    // 읽기여야 한다. 앞서 떠난 읽기의 「그대로」가 그 뒤 알림의 읽기 실패를 지워, 다음 연습이 닫힌 길의 코치를 다시 읽지 않고 내줬다(같은 종류
    // 훑기 넷째 ②). 두 차례를 모두 알 때만 지운다 — 때를 모르면 지우지 않고 다음 연습이 한 번 더 읽을 뿐이다. 벽시계로 재면 기기 시계를
    // 되돌린 뒤 늦게 떠난 실패가 앞 읽기보다 작아져 지워졌고, 차례가 0이면 null >= 0으로 적히지 않았다(k 검수 M796 · L1066 · L1074 — 설계
    // 주인 11-30 23시 10분). 길 표의 read는 탭 사이의 값이라 벽시계 그대로다 — 이 차례와 한 변수로 쓰지 않는다.
    // 같은 세대에 차례를 모르는 표시가 한 번이라도 서면 그 세대에서는 지우지 않는다 — 앞서 적힌 차례로 지우면 그 뒤에 선 차례 모르는 표시를
    // 지웠고, 차례 모르는 표시 뒤에 늦게 닿은 앞선 실패의 차례로도 지웠다(l 검수 O1 · GO2).
    markUnsure(at, since = null) {
      if (unsureAt !== at) {
        unsureSince = null;
        unsureBlind = false;
      }
      unsureAt = at;
      if (!Number.isSafeInteger(since)) unsureBlind = true;
      else if (unsureSince === null || since > unsureSince) unsureSince = since;
    },
    clearUnsure(at, sent = null) {
      if (unsureAt !== at || unsureBlind) return;
      if (!(Number.isSafeInteger(unsureSince) && Number.isSafeInteger(sent) && sent > unsureSince)) return;
      unsureAt = null;
      unsureSince = null;
    },
    refused: () => refusedAt !== null,
    newest: () => newest,
    fenced: (path, revision) => fences.has(`${path}:${revision}`),
    unsure: () => unsureAt,
    // 표지로 열어도 되나 — 새 길 · 1 이상의 정수 판인 표지이고, 거절이 서 있지 않고, 표지의 판이 가장 새 판과 floor(디스크 — 이 기기가 본 판)보다
    // 앞서지 않고, 서버가 물린 그 판 · 길이 아니다. 길 · 판이 없는 빈 표지는 null >= 0으로 참이었다(k 검수 L1084).
    keepable: (mark, floor = 0) =>
      refusedAt === null &&
      NEXT_PATHS.has(mark?.path) &&
      Number.isSafeInteger(mark.revision) &&
      mark.revision >= 1 &&
      mark.revision >= newest &&
      mark.revision >= floor &&
      !fences.has(`${mark.path}:${mark.revision}`),
  });
}

// owner: 'guest' 또는 계정 id. lang(): 지금 화면 언어. label(id): 능력 이름(단위 이름은 엔진의 지도가 안다).
// storage: 표지와 곁 기록을 둘 저장소(시험만 준다 — 주지 않으면 이 기기의 localStorage, null이면 표지 없이).
// trail: 계정 길(계정만 — 셸이 준다) — async () → { account?, learning: { enabled, revision }, learningSync, transport(revision) → { get(since),
//   post(events, since) } }. 운영은 world-account.mjs prepareAtlasTrail, 리허설은 위 rehearsalTrail.
//   부를 때마다 계정을 다시 읽는다(판 · 동의 · 쓰기 문이 바뀌었으면 그 값으로). account(줄의 주인)를 실으면 이 입구의 주인과 같을 때만 쓴다.
// health: 계기(시험 · 셸이 줄 때만). 주지 않으면 엔진을 받은 뒤 엔진의 createHealth로 만들고, 그전 실패는 모았다가 옮긴다(§18-2 9 · F7).
export function createAtlasNext({
  owner,
  lang = () => 'ko',
  label = () => null,
  load = importEntry,
  health: given = null,
  storage,
  trail = null,
  firstSyncMs = FIRST_SYNC_MS,
  // 게임 코치가 읽는 표시 설정(4-6c — 셸의 학습 설정, world-atlas-game.mjs gamePrefs).
  presentation = () => null,
  now = Date.now,
} = {}) {
  let health = given;
  const early = [];
  const note = (kind, outcome) => {
    if (health) health.note(kind, outcome);
    else if (early.length < 32) early.push([kind, outcome]);
  };
  const store = storage === undefined ? deviceStorage(note) : storage;
  // 코치의 오늘 · 표시 설정(4-6b · 4-6c — 단계4_계획 §23-4).
  const prefs = gamePrefs({ storage: store, presentation });
  const account = owner !== 'guest';
  // 은행 조합 · 판마다 코치 하나(준비 중인 약속째) — 후보에 다른 은행이 섞이면 그 은행을 받는 코치를 따로 연다(검수 끝 판 B5 · 다시 A4).
  // 같은 저장소의 호스트를 나눠 쓰므로 기록은 하나다.
  const coaches = new Map();
  const watchers = new Map(); // 코치 → 판을 다시 정해 닫을 때 부를 함수들(연습 화면이 안내 한 줄과 함께 닫힌다)
  const gone = new WeakMap(); // 판을 다시 정해 닫은 코치 → 그 까닭(retired가 전한다 — 살아 있음은 alive가 읽는다)
  const openedAt = new WeakMap(); // 코치 → 그 코치를 연 세대(뿌리 바 — alive)
  // 코치가 살아 있나(뿌리 바 — 설계 주인 12-01 12시 40분 · l 검수 GQ3) — 그 코치를 연 세대가 지금 세대인가. retire는 세대를 곧바로
  // 올리지만 닫은 코치 표(gone)는 그 코치의 약속이 풀린 다음 차례에 적는다 — gone만 보면 같은 실행 차례의 무르기를 놓쳐 앞 판 코치의 판
  // 기록 쓰기와 판 끝 알림이 그대로 나갔다. 이 입구가 연 코치가 아니면 거짓이다. gone은 무른 까닭을 전하는 데만 쓴다(retired).
  const alive = made => !disposed && !!made && openedAt.get(made) === generation;
  const plans = new WeakMap(); // 코치 → 그 코치를 연 판(30일째 문장의 돌아보기 읽기가 그 판의 동의 판 · 나르개로 묻는다 — §21-22)
  // 코치 → 그 저장소 이름(손님 synk-atlas:guest · 올리는 길 · 기기 길 — 엔진 storeName). 기기의 판 기록(4-4b §21-6 가)의 열쇠다 — 같은 판의
  // 코치(짧은 연습 · 홈)는 같은 저장소라 같은 기록을 읽는다. 동의 판이 오르면 이름이 바뀌어 앞 판의 기록은 읽히지 않는다.
  const stores = new WeakMap();
  // 코치 → 연 때 읽은 기록부 세대(§25-3 불변식 가 — summary().storage.generation). 그 코치의 판 기록은 늘 이 세대의 열쇠에 적는다. 엔진 판에 세대
  // 칸이 없으면 null(세대 0 열쇠에 gen 없이 적고, 쓸기 · 옛 꼴 옮기기를 돌리지 않는다). 계정 저장소는 비우면 이름이 바뀌어 세대가 늘 0이다.
  const gens = new WeakMap();
  // 코치 → 그 코치를 열기 전에 본 비운 세대 표지 · 판 기록 열쇠의 가장 뒤 세대(seenBefore — 4-6e-2 검수 GC1 고침의 뒤 고침).
  const openedWith = new WeakMap();
  // 이 문서에서 세대 쓸기를 돌린 저장소 · 세대(「이름@세대」) — 한 저장소 · 한 세대의 코치를 처음 열 때 한 번.
  const swept = new Set();
  // 게임 판 끝을 듣는 함수들(셸 — 홈 플래너의 gameEnds로 건다).
  const gameEndListeners = new Set();
  // 게임이 코치를 받지 못한 것을 듣는 함수들(gameUnavailable).
  const gameMissListeners = new Set();
  // 기록이 바뀐 셈(4-6e-2 — 위 createWriteCount). 이 입구가 연 코치는 모두 그 겉으로 낸다. 홈 플래너의 writes로 셸에 넘긴다.
  const writes = createWriteCount();
  let disposed = false;
  let generation = 0; // 판을 다시 정할 때마다 오른다 — 앞 판에서 열기 시작한 코치는 돌려주지 않는다
  let decided = null; // 계정의 판(약속) — 다시 정하면 비운다
  // 면에 코치를 주지 못한 뒤 새 길이 열릴 수 있을 때 부를 함수들(§19-3 7 — 생활 · 홈이 다시 묻는다). 규칙은 갈래를 세지 않는다(설계 주인
  // 11-13 · 끝 판 둘째 F2): 면(practiceCoach · lifeCoach)에 null을 준 뒤 코치를 주게 되면 까닭이 무엇이든 알린다 — 계정을 못 읽은 일시 실패
  // 뒤 다시 읽음 · 다른 코치가 첫 받기를 확인함 · 엔진 · 지도 · 저장소를 못 받은 뒤 됨, 계정 · 손님 모두(answered). 판이 풀린 것을 먼저 안
  // 자리(정하기 · 첫 받기의 확인)는 그때 바로 알리고, 그 알림 뒤 면이 다시 물어 코치를 받으면 또 알리지 않는다(told). lastPath는 마지막으로
  // 정한 판의 길이다(연습이 다시 정한 것을 생활 화면이 모르고 남지 않게 — 검수 A4).
  const reopeners = new Set();
  let lastPath = null;
  let gave = null; // 면에 마지막으로 준 것 — 'unavailable'(null) · 'next'(코치)
  let failed = null; // 마지막으로 면에 null을 준 까닭 { code } — 코치를 주면 비운다(failure)
  let told = false; // null을 준 뒤 이미 알렸다
  // 코치를 못 연 까닭(그 판으로 마지막에 못 연 것) — 면에 null을 줄 때 failure()로 옮긴다.
  const missed = new WeakMap();
  // 판이 풀린 횟수(알렸든 안 알렸든) — 면이 판을 묻는 사이에 풀렸는데(아직 null을 주기 전이라 알림이 버려짐) 그 면이 낡은 null을 주면, 준 직후
  // 알린다(합친 끝 판 C3 ②).
  let loosened = 0;
  function reopen(reason) {
    loosened += 1;
    if (disposed || gave !== 'unavailable' || told) return;
    told = true;
    for (const fn of [...reopeners])
      try {
        fn({ reason });
      } catch {
        // 한 화면의 실패가 다른 화면의 다시 묻기를 막지 않는다
      }
  }
  // 면에 준 것을 적는다(practiceCoach · lifeCoach가 돌려주는 값) — null 뒤의 코치면 알린다(위 규칙). since: 그 면이 묻기 시작할 때의 loosened —
  // 묻는 사이에 판이 풀렸으면 null을 준 직후 알린다. code: null을 주는 까닭(failure가 돌려준다).
  function answered(made, since = loosened, code = null) {
    if (disposed) return made;
    const was = gave;
    if (!made) {
      gave = 'unavailable';
      failed = { code: code ?? 'ENGINE' };
      told = false;
      if (since !== loosened) reopen('loosened');
      return made;
    }
    failed = null;
    if (was === 'unavailable') reopen('opened');
    // null 앞(문서 시작의 처음 정하기 · 열린 채 그대로)에 준 코치도 센다 — 다른 면이 묻는 사이 이 면이 코치를 받았으면 그 면이 null을 준 직후
    // 알린다(짧은 연습만 열리고 생활 판정이 알림 없이 남던 것 — 처리 판 A2). null 뒤면 reopen이 센다.
    else loosened += 1;
    gave = 'next';
    told = false;
    return made;
  }
  let loaded = null;

  // 입구(로더) · 엔진 모듈. 엔진은 로더의 SynkAtlas.load()(코치가 받는 것과 같은 약속) — 계기 · 저장소 이름(storeName)을 엔진에서 받는다.
  function entry() {
    loaded ??= Promise.resolve()
      .then(load)
      .then(async module => {
        let engine = null;
        try {
          engine = (await module?.SynkAtlas?.load?.()) ?? null;
        } catch {
          engine = null; // 코치의 ready가 같은 실패를 알린다
        }
        if (!health && typeof engine?.createHealth === 'function') {
          health = engine.createHealth();
          for (const [kind, outcome] of early.splice(0)) health.note(kind, outcome);
        }
        // 엔진을 못 받았으면(한 번의 네트워크 실패 등) 이 결과를 붙들지 않는다 — 문서 내내 엔진 없이 정하지 않게(끝 판 B).
        if (!engine) loaded = null;
        return { coach: module.coach, engine };
      });
    loaded.catch(() => {
      loaded = null; // 못 받았으면 다음에 다시
    });
    return loaded;
  }

  // ── 계정의 판 정하기(§18-2 1 · §18-5-5 B4 · F6 · G4) ──────────────────────────────────────────
  // 계정을 못 읽은 실패(네트워크 · 인증 등)는 붙들지 않는다 — 다음 연습에서 다시 읽는다. 정한 판은 다시 정할 때까지 쓴다.
  const failCode = error =>
    typeof error?.code === 'string' && /^[A-Z][A-Z0-9_]{1,30}$/.test(error.code) ? error.code : 'DECIDE_FAILED';
  const transientError = error => error?.retryable === true || error?.code === 'NETWORK';
  // 판이 바뀐 답(서버의 판 울타리 · 동의 꺼짐 — 엔진 sync.mjs의 'account' 갈래와 같다).
  const planFenced = error =>
    (error?.status === 409 && error?.code === 'REVISION_CONFLICT') ||
    (error?.status === 403 && error?.code === 'LEARNING_DISABLED');
  // 거절 — 인증 실패 · 주인 바뀜 · 그 밖의 거절(일시 실패가 아닌 것). 재시도 표시가 붙어도 401 · 주인 바뀜은 거절이다(5-3 ② 셋째 검수 B1).
  const refusal = error => !transientError(error) || error?.status === 401 || error?.code === 'ACCOUNT_CHANGED';
  // 판 알림의 꼴(설계 검토 F2) — 409는 알림의 판(없으면 물린 판 + 1), 403 동의 꺼짐은 알림에 판이 실렸을 때만 그 판이다(동의만 끄면 판이
  // 오르는지는 서버에서 확인하지 못했다). 물린 판 · 길은 알린 코치를 연 판이다.
  const noticeOf = (error, plan) => {
    const fenced = NEXT_PATHS.has(plan?.path) && Number.isSafeInteger(plan.revision) ? plan : null;
    const told = Number.isSafeInteger(error?.revision) ? error.revision : null;
    const conflict = error?.status === 409 && error?.code === 'REVISION_CONFLICT';
    return {
      revision: told ?? (conflict && fenced ? fenced.revision + 1 : null),
      fence: fenced ? { path: fenced.path, revision: fenced.revision } : null,
    };
  };
  // 계정 보기와 그 문(설계 검토 물음 1). current는 지금 세대의 정해진 판(동기 값 — F5), coachPlans는 지금 세대에 연(여는 중 포함) 코치의 판이다.
  const view = createAccountView();
  let current = null;
  const coachPlans = new Map();
  // 무를 것이 있나(F5) — 지금 세대에 정해진 새 길 판이 있거나 열린(여는 중) 코치가 있다. 없으면 세대를 올리지 않는다 — 판을 정하는 읽기
  // 자신이 거절됐을 때 세대가 올라 판 정하기가 세 번 읽고 PATH_CHANGING으로 끝났다. 한 번 읽고 그 거절 코드로 끝난다.
  const retirable = () => coaches.size > 0 || NEXT_PATHS.has(current?.path);
  // 지금 세대의 판(정한 판 · 연 코치의 판) 가운데 그 판보다 앞선 것이 있나.
  const behind = revision =>
    [current, ...coachPlans.values()].some(plan => NEXT_PATHS.has(plan?.path) && plan.revision < revision);
  // 가장 새 판이 올랐다 — 이 기기가 본 판(디스크 seen — F3)을 올리고, 지금 세대의 판이 그보다 앞서면 곧바로 무른다(물음 1의 3). 여는 중인
  // 코치와 이미 연 코치는 세대 검사(coachFor · open · confirmed)가 닫는다 — 판을 내준 뒤 코치를 여는 동안과 이미 열린 코치에는 판을 내주기
  // 직전에 끌어 보는 검사가 닿지 않았다(F1).
  function newer(reason) {
    raiseSeen(store, owner, view.newest());
    if (behind(view.newest())) retire(reason);
  }
  // 줄 읽음 · 거절 · 판 알림의 문 — 서버 답을 받는 자리(계정 읽기 · 미확인 나르개 · 마지막 비우기 · 비운 뒤의 판 · 셸 알림 · 판 응답 읽기의
  // 판 울타리)는 모두 이 셋을 지난다(F2).
  function heardLine(ticket, line) {
    if (view.line(ticket, line)) newer('account');
  }
  function heardRefusal() {
    view.refuse();
    if (retirable()) retire('account');
  }
  function heardNotice(notice, reason = 'account') {
    if (view.notice(notice)) newer(reason);
  }
  // 기다림 감싸개(설계 검토 F8) — 기다린 뒤 입구가 닫혔으면 CLOSED, at(그 흐름이 쥔 세대)이 지나갔으면 MOVED로 던진다. at을 주지 않으면
  // 닫힘만 본다. drop은 낡은 답이 연 것(옆으로 연 손님 저장소)을 닫는다. 흐름의 머리가 표식을 제 답(다시 정하기 · 「못 셈」 · 닫힘)으로
  // 바꾼다 — 기다림마다 검사를 손으로 적다가 하나가 빠져 옮기기 물음에서 P1이 거듭 났다(5-3 ② 셋째 C1 · 넷째 · 다섯째 · 여섯째 GA2).
  // 범위의 맨 await 수는 시험(qa/atlas-next-account.test.mjs 「기다림 감싸개」)이 센다.
  async function hold(promise, at = null, drop = null) {
    const value = await promise;
    const stale = disposed ? CLOSED : at !== null && at !== generation ? MOVED : null;
    if (!stale) return value;
    try {
      drop?.(value);
    } catch {
      // 닫기의 실패는 표식을 바꾸지 않는다
    }
    throw stale;
  }
  // 계정 줄을 읽는다(보기의 문 — 줄 읽음 · 거절). 줄이 주인을 실으면(운영 prepareAtlasTrail · 리허설 rehearsalTrail) 이 입구의 주인과 같을
  // 때만 쓴다 — 입구를 만든 뒤 세션이 다른 계정 · 손님으로 바뀌었는데 입구가 닫히기 전에 읽으면 새 계정의 판 · 나르개가 앞 계정의 저장소 ·
  // 표지에 붙었다(끝 판 둘째 C). 다른 주인의 줄도 거절이다(5-3 ② 넷째 검수 GA1).
  async function readLine() {
    const ticket = view.depart();
    let line;
    try {
      line = await trail();
    } catch (error) {
      if (refusal(error)) heardRefusal();
      throw error;
    }
    if (line?.account !== undefined && line.account !== owner) {
      heardRefusal();
      throw Object.assign(new Error('ACCOUNT_CHANGED'), { code: 'ACCOUNT_CHANGED' });
    }
    heardLine(ticket, line);
    return line;
  }
  // 계정 줄이 이 올리는 길의 판 그대로인가(판 · 동의 · 쓰기 문 · 나르개).
  const sameUpload = (plan, line) =>
    plan?.path === 'upload' &&
    line?.learning?.revision === plan.revision &&
    line?.learning?.enabled === true &&
    line?.learningSync === true &&
    typeof line?.transport === 'function';
  function decide() {
    if (decided) return decided;
    const at = generation;
    const deciding = decidePath(at)
      .catch(error => {
        if (decided === deciding && generation === at) decided = null;
        return settled(UNAVAILABLE(failCode(error)));
      })
      .then(plan => {
        if (generation !== at) return plan;
        current = plan;
        const was = lastPath;
        lastPath = plan.path;
        // 못 정한 뒤에 정해졌다(계정을 못 읽은 일시 실패 뒤 다시 읽음 등) — null로 남은 면이 다시 묻게 알린다.
        if (was === 'unavailable' && plan.path !== 'unavailable') reopen('decided');
        return plan;
      });
    decided = deciding;
    return deciding;
  }
  function settled(plan) {
    if (plan.path === 'unavailable') note('load', { ok: false, code: `PATH_${plan.code}`.slice(0, 40) });
    return plan;
  }
  // at: 이 판을 정하기 시작한 세대 — 기다리는 사이(계정 읽기 · 엔진 받기) 판을 다시 정했으면 이 판은 쓰이지 않는다(planNow가 다시 정한다, 끝 판
  // 둘째 C와 같은 짜임).
  async function decidePath(at) {
    if (typeof trail !== 'function') return settled(UNAVAILABLE('NO_TRAIL'));
    // 이 판의 길을 정한 계정 읽기가 떠난 때 — 같은 판의 길 표지는 이 차례로 적는다(claimPath — P3).
    const read = now();
    let line;
    try {
      line = await readLine();
    } catch (error) {
      // 표지는 읽기를 기다린 뒤에 다시 읽는다 — 그사이 다른 탭이 같은 판의 다른 길을 확인했으면 앞서 읽은 표지의 길은 계정이 쓰지 않는
      // 길이다(i 검수 GI1352 · 같은 종류 훑기 셋째 (가)).
      const kept = await keptPath(markOf(store, owner), error, at);
      if (kept) return kept;
      throw error;
    }
    const revision = line?.learning?.revision;
    // 꼴에 안 맞는 계정 줄도 일시 실패로 — 붙들지 않고 다음 연습에서 다시 읽는다(끝 판 F1).
    if (!Number.isSafeInteger(revision) || revision < 1 || typeof line.transport !== 'function')
      throw Object.assign(new Error('ACCOUNT_UNREAD'), { code: 'ACCOUNT_UNREAD' });
    // 이 문서가 이미 본 더 새 판보다 앞선 줄이면 쓰지 않는다 — 늦게 온 읽기 · 마지막 비우기 답보다 앞선 채 남은 계정 줄(5-3 ② 여섯째 검수
    // GC3 · 설계 검토 F10). 이번에는 못 열고(계기 PATH_BEHIND — 판이 거듭 바뀐 PATH_CHANGING과 가른다) 다음 연습이 다시 읽는다.
    if (revision < view.newest()) throw Object.assign(new Error('BEHIND'), { code: 'BEHIND' });
    // 「새 길 간 적 있음」은 계정 읽기를 기다린 뒤의 표지로 본다 — 그사이 다른 탭이 적었을 수 있다(같은 종류 훑기 셋째 (나)).
    if (line.learning.enabled === true && line.learningSync === true)
      return { path: 'upload', revision, line, transport: line.transport(revision), went: markOf(store, owner).went, read };
    // 이 판의 올리는 길은 닫혔다(쓰기 문 · 동의). 그 울타리는 줄 읽음의 문(view.line)이 이 줄을 받을 때 이미 넣었다(뿌리 마) — 기기 길
    // 표지를 적기 전에 멈춰도 다음 계정 읽기의 망 오류에 표지가 그 판의 올리는 길을 다시 열지 않는다(GE2 고침 1의 넷째 자리 · i 검수 F1363).
    // 기기 길(F6) — 올리지 않는다. 저장소 이름은 엔진이 짓는다(E1).
    let engine = null;
    try {
      ({ engine } = await entry());
    } catch {
      engine = null;
    }
    // 엔진을 못 받은 것은 일시 실패다 — 붙들지 않고 다음 연습에서 다시 정한다(끝 판 B). 기기 길인 것은 이미 알았다(DEVICE_UNLOADED).
    if (typeof engine?.storeName !== 'function')
      throw Object.assign(new Error('Atlas engine not loaded'), { code: 'DEVICE_UNLOADED' });
    // 「새 길 간 적 있음」은 여기서 적지 않는다 — 판을 내주는 planNow가 끝 그물(거절 · 더 새 판 · 비운 판)을 지난 뒤에 적는다. 여기서 적으면
    // 물린 판도 다녀간 판으로 적혀, 다음 판 정하기가 새 판의 올리는 길에서 첫 받기를 건너뛰고 빈 저장소로 열었다(5-3 ② 여덟째 검수 E1 · GC1).
    // 읽은 계정 줄(seen)은 판 견줌이 마지막 비우기를 물을 때 쓴다 — 줄을 또 읽지 않게(입구 다시 검수 GB7).
    return { path: 'device', revision, key: engine.storeName({ account: owner, revision, local: true }), seen: line, read };
  }
  // 새 길에 다녀간 계정이 계정 읽기에 네트워크 · 일시 실패로 못 닿으면(휴대폰을 오프라인으로 다시 엶) 표지의 마지막 길 · 판으로 새 길을
  // 연다 — 보기는 그 판의 기기 요약에서, 올리기는 나르개가 계정을 다시 읽을 때까지 오프라인 갈래다. 돌아와 판이 달랐으면 서버의 409 →
  // onAccount가 다시 정한다(이미 있는 길). 인증 실패 · 주인 바뀜 · 그 밖은 그 값으로 열지 않는다 — 표지는 계정마다라 남의 저장소를 열지
  // 않게(끝 판 F1 — 계획 §6 「켠 계정이 오프라인으로 다시 열어도 새 길이고 어제 놓친 것이 맨 앞」, 설계 주인 11-13).
  // 두 길 모두 「미확인」(unread)이다 — 계정 판을 확인하지 못했으니 옮기기 물음은 세지 않고(「못 셈」), 다음 연습 · 물음이 계정을 다시 읽어
  // 그대로면 푼다(planNow · 올리는 길은 나르개도 — 끝 판 둘째 C).
  async function keptPath(mark, error, at, again = true) {
    // 표지로 열기는 보기에 묻는다(설계 검토 물음 1의 5) — 거절이 서 있거나(이번 실패든 앞 읽기의 실패든 문이 세웠다 — 5-3 ② 넷째 검수 GA1),
    // 표지의 판이 이 문서가 본 가장 새 판이나 이 기기가 본 판(seen — F3)보다 앞서거나, 서버가 물린 그 판 · 길(409 · 403 — F2)이면 열지
    // 않는다. 이번에는 못 열고 다음 연습이 다시 읽는다(아래 비우기 줄과 같은 처리 — 여섯째 검수 GC2).
    if (!mark.went || !mark.path || !transientError(error) || !view.keepable(mark, seenOf(store, owner))) return null;
    // 표지의 판이 이 기기가 아는 비우기(몫을 마친 판 · 남은 걸음 표지의 판)보다 앞서면 그 판으로 열지 않는다 — 비운 판의 저장소다. 그 뒤 판의
    // 길은 모르니(동의를 바꿔 오른 판일 수 있다) 이번에는 못 열고, 다음 연습이 계정을 다시 읽어 정한다(입구 다시 검수 -c GA2 — 표지가
    // 앞 판에 남으면 세 번 모두 그 판을 골라 PATH_CHANGING으로 끝났다).
    if (mark.revision < Math.max(clearedOf(store, owner).settled, clearingOf(store, owner)?.revision ?? 0)) return null;
    // 길 표 — 끝 그물과 같은 견줌을 읽기만 한다. 표지의 판보다 더 새 판의 읽기나 그 판의 다른 길 읽기가 적혔으면 표지로 열지 않는다. 이번에는
    // 못 연다 — 그물에서 진 미확인 판이 같은 표지로 세 번 다시 정해져 PATH_CHANGING으로 끝났다(설계 주인 11-30 21시 20분).
    if (pathLost({ path: mark.path, revision: mark.revision, unread: true })) return null;
    if (mark.path === 'upload') {
      const plan = { path: 'upload', revision: mark.revision, line: null, went: true, unread: true };
      stamped.set(plan, null); // 그 표지가 이 판의 것이다 — 확인되면 그 읽기로 길 표지의 문을 밟는다(뿌리 다)
      plan.transport = unreadTransport(plan, at);
      return plan;
    }
    let engine = null;
    try {
      ({ engine } = await entry());
    } catch {
      engine = null;
    }
    // 엔진을 기다린 사이 다른 탭이 표지를 바꿨으면 지금 표지로 한 번 다시 고른다 — 앞서 읽은 표지의 판 · 길로 열면 그 탭이 확인한 길의
    // 저장소가 아니다(같은 종류 훑기 셋째 (가)). 다시 고른 뒤 또 바뀌었으면 표지로 열지 않는다 — 이번에는 못 열고 다음 연습이 다시 정한다
    // (j 검수 I1448 — 둘째 기다림 뒤의 표지를 보지 않고 그 앞 표지의 저장소를 열었다).
    const fresh = markOf(store, owner);
    if (fresh.path !== mark.path || fresh.revision !== mark.revision) return again ? keptPath(fresh, error, at, false) : null;
    // 엔진을 못 받았다 — 기기 길로 확인된 계정(DEVICE_UNLOADED)이 아니다: 계정을 못 읽어 그 판을 확인하지 못했으니 옮기기 물음은 「못 셈」이다
    // (SETTLED 밖 — 설계 주인 11-13 끝 판 둘째 GC3).
    if (typeof engine?.storeName !== 'function')
      throw Object.assign(new Error('Atlas engine not loaded'), { code: 'DEVICE_UNREAD' });
    const key = engine.storeName({ account: owner, revision: mark.revision, local: true });
    return { path: 'device', revision: mark.revision, key, unread: true };
  }
  // 계정을 못 읽은 채 연 올리는 길의 나르개 — 처음 부를 때 계정을 다시 읽어, 확인 읽기의 문(confirmRead)을 지난 뒤에만 그 판의 나르개를
  // 짓는다(아직 못 닿으면 그 실패를 그대로 던져 호스트가 물러서며 다시 한다). 쓰기 문만 닫혀도 받기는 200으로 지나가 올리기가 실패할 때까지 이
  // 코치에 머물던 것(끝 판 둘째 C). 받기 · 올리기 · 돌아보기가 겹쳐 불러도 읽기 하나를 함께 기다린다 — 늦게 떠난 둘째 읽기가 먼저 풀린 미확인
  // 뒤의 닫힘을 지나쳤다(j 검수 F1468). 문을 못 지나면(같은 판의 닫힘 · 더 새 판 · 닫힌 입구 · 바뀐 세대) 나르개를 짓지 않고 PLAN_CHANGED로
  // 던진다 — 물러진 판의 나르개로 요청이 나갔다(j 검수 F1467). 확인이 실패하면 다음 부름이 다시 읽는다.
  // 표지로 연 올리는 길 나르개 → 계정 확인 뒤의 나르개를 주는 함수(ready). 서버 비우기를 보내는 문(clearDoor)이 그 판의 나르개를 마련할 때 쓴다.
  const readyOf = new WeakMap();
  function unreadTransport(plan, at) {
    let real = null;
    let reading = null; // 떠 있는 확인 읽기
    const confirm = async () => {
      const sent = now(); // 확인하는 읽기가 떠난 때
      const line = await readLine();
      if (typeof line?.transport !== 'function')
        throw Object.assign(new Error('ACCOUNT_UNREAD'), { code: 'ACCOUNT_UNREAD', retryable: true });
      const confirmed = confirmRead(plan, line, at, sent);
      if (confirmed === null) throw Object.assign(new Error('ACCOUNT_UNREAD'), { code: 'ACCOUNT_UNREAD', retryable: true });
      if (!confirmed) throw Object.assign(new Error('PLAN_CHANGED'), { code: 'PLAN_CHANGED', retryable: true });
      return line.transport(plan.revision);
    };
    // 확인한 나르개는 real에 먼저 채운 뒤 reading을 비운다 — 비운 뒤 채우면 그 틈에 겹친 부름이 계정을 다시 읽어, 두 번째 읽기가 실패하면
    // 첫 확인이 된 뒤에도 그 부름이 실패했다(k 검수 M67).
    const ready = async () => {
      if (real) return real;
      reading ??= confirm()
        .then(to => {
          real ??= to;
          return real;
        })
        .finally(() => {
          reading = null;
        });
      return reading;
    };
    const carrier = Object.freeze({
      get: async since => (await ready()).get(since),
      post: async (events, since) => (await ready()).post(events, since),
      // 30일째 문장의 돌아보기 읽기(§21-22)도 같은 길로 잇는다 — 오프라인으로 연 뒤 다시 닿으면 그 판의 나르개로 묻는다. 이것이 없으면 다시 닿아
      // 받기가 이어져도 lookbackOf가 그 코치 내내 null이었다(4-4c 끝 판 GA1). 다시 읽은 계정의 나르개에 읽기가 없으면(옛 계정
      // 클라이언트) 그 실패로 던진다 — 셸은 같은 기기 자리에서 다시 묻지 않는다.
      lookback: async offset => {
        const to = await ready();
        if (typeof to.lookback !== 'function')
          throw Object.assign(new Error('LOOKBACK_UNAVAILABLE'), { code: 'LOOKBACK_UNAVAILABLE' });
        return to.lookback(offset);
      },
      // 예상 급수의 근거 읽기(§21-23의 2)도 같은 길로 잇는다 — 돌아보기 읽기와 같은 까닭. 읽기가 없는 나르개면 그 실패로 던진다.
      firstAnswers: async query => {
        const to = await ready();
        if (typeof to.firstAnswers !== 'function')
          throw Object.assign(new Error('FIRST_ANSWERS_UNAVAILABLE'), { code: 'FIRST_ANSWERS_UNAVAILABLE' });
        return to.firstAnswers(query);
      },
      // 판 응답 읽기(§22-5)도 같은 길로 잇는다 — 오프라인으로 연 뒤 다시 닿으면 그 판의 나르개로 한다. 문이 없는 나르개(옛 계정
      // 클라이언트)면 그 실패로 던진다. 연습 기록 비우기(§22-4)는 이 나르개로 보내지 않는다 — 서버 비우기를 보내는 문(clearDoor)이 확인 뒤의
      // 나르개(readyOf)로 보낸다.
      responses: async () => {
        const to = await ready();
        if (typeof to.responses !== 'function')
          throw Object.assign(new Error('RESPONSES_UNAVAILABLE'), { code: 'RESPONSES_UNAVAILABLE' });
        return to.responses();
      },
    });
    readyOf.set(carrier, ready);
    return carrier;
  }
  // 표지로 연 올리는 길이 계정을 다시 읽어 그 판 그대로였다 — 줄을 채우고 미확인을 푼다. 확인 읽기의 문만 부른다(시험이 센다).
  function adopt(plan, line) {
    plan.line = line;
    plan.unread = false;
  }
  // 확인 읽기의 문(j 설계 검토 뿌리 라). 판을 정한 뒤 계정을 다시 읽어 그 판을 확인하는 자리 — 표지로 연 나르개, 셸 알림의 다시 읽기, 다음
  // 연습의 다시 보기(기기 길 · 올리는 길) — 는 읽은 줄을 이 문 하나로 넣는다. 자리마다 따로 받아 결과가 갈렸다(j 검수 F1468 · F1714 · J694).
  // ① 이 판 그대로가 아니면 무른다. 올리는 길은 판 · 동의 · 쓰기 문이 그대로여야 한다. 닫힌 줄의 울타리는 이 문이 아니라 줄 읽음의 문
  //    (view.line)이 그 줄을 받을 때 넣는다 — 세대와 상관없다(뿌리 마). 기기 길은 같은 판에서 쓰기 문이 아직 닫혀 있어야 한다 — 표지로 연
  //    기기 길은 처음부터 다시 정한다.
  // ② 입구가 닫혔거나 세대가 바뀌었으면 이 판으로 아무것도 하지 않는다.
  // ③ 미확인 판이면 줄을 채워 푼다(adopt).
  // ④ 그 읽기가 떠난 때로 판의 read를 올린다 — 더 클 때만.
  // ⑤ 이 판으로 길 표지를 이미 적은 판이면 오른 read로 길 표지의 문(takePath)을 밟는다 — 지면 그 문이 무른다. 아직 적지 않은 판은 read만
  //    올린다 — 표지를 적는 자리(markWent · planNow 기기 길)가 오른 read로 밟는다. 요약 전의 올리는 길 판이 다시 읽기만으로 표지를 적으면 GE2가
  //    되살아난다. later(다시 보기)면 ⑤를 planNow 끝 그물 뒤로 넘긴다 — 처음 정한 기기 길 판을 그물 앞에서 적으면 물린 판도 적혔다(E1 · GC1).
  //    미확인 판은 판 견줌(마지막 비우기)을 묻지 않았다 — 확인되면 맞추기를 다시 건다(5-3 ② 여덟째 검수 GE4).
  // 참이면 이 판 그대로다. 거짓이면 이 판을 쓰지 않는다(무른 판 · 그사이 바뀐 세대 · 닫힌 입구). null이면 확인하지 못했다 — 꼴이 틀린 줄이다.
  function confirmRead(plan, line, at, sent, { reason = 'account', later = false } = {}) {
    const learning = line?.learning;
    // 꼴이 맞지 않는 줄(판이 1 이상의 정수가 아니거나 나르개가 함수가 아님)은 확인으로 치지 않는다 — 줄 읽음의 문(view.line)이 세지 않는 줄로
    // read와 길 표지를 올렸다(k 검수 G1561). 무르지도 않는다 — 거짓과 가르려고 null을 돌려준다. 부르는 쪽은 일시 실패처럼 받는다: 셸 다시
    // 확인은 겹친 알림이 있으면 다시 읽고 없으면 「못 읽음」을 세우고, 다시 보기는 그대로 가며, 비우기는 이번만 멈춘다(l 검수 J1 · P1 ·
    // GK3 · GJ2 · GP3 · GQ4 — 거짓으로 돌려주면 다시 보기가 판을 물렀고 셸 다시 확인은 겹친 알림과 「못 읽음」을 버렸다).
    if (!(Number.isSafeInteger(learning?.revision) && learning.revision >= 1 && typeof line?.transport === 'function')) return null;
    const same =
      plan?.path === 'upload'
        ? sameUpload(plan, line)
        : plan?.path === 'device' &&
          !plan.unread &&
          learning?.revision === plan.revision &&
          !(learning?.enabled === true && line?.learningSync === true);
    if (!same) {
      if (!disposed && at === generation) retire(reason);
      return false;
    }
    if (disposed || at !== generation) return false;
    const opened = plan.unread === true;
    if (opened) adopt(plan, line);
    if (Number.isSafeInteger(sent) && sent > (readOf(plan) ?? 0)) plan.read = sent;
    if (later) return true;
    if (stamped.has(plan) && stamped.get(plan) !== plan.read && !takePath(plan)) return false;
    if (opened) void settleClearing(plan, at, line);
    return true;
  }
  // 호스트가 셸에 알림(§18-5-2 표 — 판 · 동의 · 인증 · 그 밖). 판을 다시 정할 일이면 열린 코치를 닫는다.
  // at: 알린 코치를 연 판(세대) — 이미 다시 정한 뒤에 온 앞 판의 알림 · 늦게 끝난 다시 확인은 새 판의 코치를 닫지 않는다(끝 판 B).
  // plan: 알린 코치를 연 판 — 다시 확인은 그 판과 견준다(그사이 같은 세대에서 decided를 비웠어도 — 넘친 #21).
  function changed(detail = {}, at = generation, plan = null) {
    if (disposed) return;
    const kind = detail?.kind;
    if (kind === 'auth') return; // 셸의 인증 처리에 맡긴다(운영: 계정 클라이언트가 토큰을 다시 받고도 안 되면 로그아웃)
    // 판 알림은 판과 상관없는 값이다(가장 새 판 · 울타리) — 앞 세대 코치가 알린 것도 문에 먼저 넣고, 세대는 무를 때만 본다(뿌리 마 — 설계 주인
    // 11-30 21시 지을 것 2). 그 밖의 다시 읽기는 이 세대의 코치를 두고 볼 일이라 앞 세대면 하지 않는다.
    if (at !== generation && kind !== 'account') return;
    if (kind === 'writes' || kind === 'switch' || kind === 'other' || kind == null) {
      // 쓰기 문만 닫힘 · 받기 닫힘(서버가 새 길을 멈춤) · 그 밖(426 · 404 등 그 밖의 4xx) — 호스트는 올리기 · 받기만 멈췄다. 계정을 다시 읽어 판 ·
      // 동의 · 쓰기 문이 달라졌을 때만 닫는다. 그대로면 코치를 둔다 — 사건은 기기에 쌓이고 다음에 연 호스트가 다시 올린다(넘친 #7 — 같은 답이
      // 이어지는 동안 연습이 열자마자 닫히던 것).
      void recheckLine(at, kind === 'writes' ? 'writes' : 'other', plan);
      return;
    }
    // 판 · 동의(409 REVISION_CONFLICT · 403 LEARNING_DISABLED)는 판 알림이다(설계 검토 F2) — 알림의 판으로 가장 새 판을 올리고 물린 판 · 길을
    // 적는다. 올리는 길 판 1이 409로 물린 뒤 다음 연습의 계정 읽기가 망 오류면 표지의 판 1을 다시 열었다. 알린 코치는 닫는다.
    if (kind === 'account') {
      heardNotice(noticeOf(detail, plan));
      if (at === generation) retire('account');
      return;
    }
    retire(kind);
  }
  // 셸 알림의 다시 읽기 — 같은 판(세대)의 겹친 알림은 읽기 하나로 묶는다. 읽기가 떠 있는 동안 온 알림은 표시만 하고, 읽기가 「그대로」로
  // 끝났는데 표시가 남았으면 다시 읽는다 — 버리면 첫 읽기가 닫히기 전의 열림을 싣고 늦게 왔을 때 닫힌 뒤의 알림이 사라져 닫힌 올리는 길 코치가
  // 남았다(j 검수 J210). 끝은 있다 — 알린 호스트는 올리기 · 받기를 멈추고, 세대가 바뀌면 멈춘다.
  let rechecking = null; // 다시 확인하는 판(세대)
  let recheckAgain = false; // 그 읽기가 떠 있는 동안 온 알림
  // 그 알림이 온 때의 문서 안 차례 — 읽기가 일시 실패하면 「못 읽음」을 읽기와 알림 가운데 늦은 차례로 세운다. 읽기의 차례로만 세우면 그 읽기보다
  // 늦게, 알림보다 먼저 떠난 다시 보기가 알림 뒤의 닫힘을 읽지 않고 표시를 지웠다(k 검수 M recheckLine).
  let recheckNoticed = null;
  async function recheckLine(at, reason, opened) {
    if (rechecking === at) {
      recheckAgain = true;
      recheckNoticed = view.depart();
      return;
    }
    rechecking = at;
    recheckNoticed = null;
    let sent = null; // 확인하는 읽기가 떠난 때(벽시계 — 확인 읽기의 문이 길 표에 쓴다)
    let order = null; // 그 읽기가 떠나기 바로 앞의 문서 안 차례 — 못 읽으면 「못 읽음」 표시에 싣는다(6-4)
    // 못 읽었다 — 「못 읽음」을 읽기와 겹친 알림 가운데 늦은 차례로 세운다(k 검수 M recheckLine).
    const unsure = () => view.markUnsure(at, recheckNoticed !== null && recheckNoticed > order ? recheckNoticed : order);
    try {
      do {
        recheckAgain = false;
        sent = now();
        order = view.depart();
        const line = await readLine();
        if (disposed || at !== generation) return;
        // 견줄 판 — 알린 코치를 연 판. 정한 판(decided)을 기다리면 같은 세대에서 비웠을 때 판이 없어(undefined) 그대로인 계정에도 코치를
        // 닫았다(넘친 #21).
        const plan = opened ?? (await decided);
        if (disposed || at !== generation) return;
        // 확인 읽기의 문 — 같은 판에서 올리는 길이 닫혔으면 무른다(울타리는 줄 읽음의 문이 읽을 때 이미 넣었다 — 세대가 바뀌어 위에서
        // 돌아가도 같다, 뿌리 마). 그대로면 미확인을 풀고, 이미 표지를 적은 판은 이 읽기가 떠난 때로 길 표지의 문을 밟는다(j 검수 F1714).
        const confirmed = confirmRead(plan, line, at, sent, { reason });
        if (confirmed === false) return;
        // 꼴이 틀린 줄은 확인하지 못한 읽기다 — 겹친 알림이 있으면 다시 읽고, 없으면 「못 읽음」을 세운다(일시 실패와 같다 — l 검수 J1 ·
        // P1 · GJ2). 그 자리에서 끝내면 겹친 알림의 확인이 빠지고 멈춘 코치가 문서 내내 다시 쓰였다.
        if (confirmed === null && !recheckAgain) {
          unsure();
          return;
        }
      } while (recheckAgain);
    } catch (error) {
      // 계정을 못 읽었다 — 거절이면 문(readLine)이 이 판을 이미 물렀다(세대가 바뀌어 여기서 돌아간다 — 5-3 ② 다섯째 검수 B1). 일시 실패면
      // 지금 코치는 두고 다음 연습 · 물음이 다시 읽어 정하게 표시하고, 그 밖이면 판을 다시 정한다(못 읽은 채 멈춘 코치를 문서 내내 다시 쓰던
      // 것 — 끝 판 둘째 C).
      if (disposed || at !== generation) return;
      if (transientError(error)) unsure();
      else retire(reason);
    } finally {
      if (rechecking === at) rechecking = null;
    }
  }
  // 판을 다시 정한다 — 열린 코치를 닫고(그 코치로 돌던 연습 화면에 먼저 알린다), 다음 practiceCoach가 계정을 다시 읽는다.
  function retire(reason) {
    generation += 1;
    decided = null;
    current = null;
    const open = [...coaches.values()];
    coaches.clear();
    coachPlans.clear();
    for (const opening of open)
      void opening.then(made => {
        if (!made) return;
        gone.set(made, reason); // 닫은 뒤에 건 retired도 울린다 — 닫히기 직전에 그 코치를 받은 면이 영영 모르지 않게(합친 끝 판 C2)
        for (const fn of [...(watchers.get(made) ?? [])])
          try {
            fn({ reason });
          } catch {
            // 화면의 정리는 코치를 닫는 것을 막지 않는다
          }
        watchers.delete(made);
        made.dispose();
      });
  }

  function hostOf(plan, at) {
    // 손님 호스트는 다른 탭이 손님 저장소를 비웠다는 알림(STORE_CLEARED — 4-5 §22-4 다른 탭의 은퇴 알림)만 받아 판을 다시 정한다. 저장소
    // 닫힘(STORE_CLOSED)은 지금처럼 계기에만 남긴다(손님 저장소는 지우기 대상이 아니다 — 끝 판 F5 · 설계 주인 11-13).
    if (plan.path === 'guest')
      return {
        guest: true,
        health,
        onAccount: detail => {
          if (detail?.code === 'STORE_CLEARED') changed(detail, at);
        },
      };
    if (plan.path === 'device')
      // 손님 기록은 옮기기 물음을 지나서만 계정으로 간다(R16 · E2). 서버와 오가지 않으니 알림은 저장소 닫힘(다른 탭이 판이 오른 저장소를 열어 이
      // 판을 지움)뿐이다 — 판을 다시 정한다(F5 · 설계 주인 11-13).
      return { guest: true, account: owner, revision: plan.revision, key: plan.key, health, onAccount: detail => changed(detail, at) };
    return { account: owner, revision: plan.revision, transport: carrierOf(plan), health, onAccount: detail => changed(detail, at, plan) };
  }
  // 올리는 길 나르개(엔진 호스트가 받기 · 올리기에 쓴다)를 감싼다. 감싸개는 보기만 한다 — 인자 · 차례 · 돌려준 값 · 던진 오류 객체를 바꾸지
  // 않는다. 주인 바뀜(ACCOUNT_CHANGED)은 거절의 문으로 넣는다 — 엔진은 그것을 상태 없는 실패(오프라인)로 받아 다시 보낼 뿐이라 앞 계정의 코치가
  // 열려 있었다(E2 · GE1과 같은 종류 — 셸이 계정 클라이언트를 바꿀 때 입구를 닫아 이 공개로는 닿지 않는다). 그 밖의 문(돌아보기 · 첫 답 · 판 응답
  // 읽기)은 그대로 넘긴다 — 엔진은 그 셋을 받기 · 올리기 줄로 부르지 않는다. 서버 비우기는 넘기지 않는다 — 입구의 서버 비우기를 보내는
  // 문(clearDoor)만 보낸다. 엔진 reset은 입구가 준 clear를 부른다(l 검수 GK1 · GQ1 · 설계 주인 12-01 12시 40분).
  function carrierOf(plan) {
    const real = plan.transport;
    if (!real || typeof real.get !== 'function') return real;
    const watch = name => async (...args) => {
      try {
        return await real[name](...args);
      } catch (error) {
        if (error?.code === 'ACCOUNT_CHANGED' && !disposed) heardRefusal();
        throw error;
      }
    };
    const rest = { ...real };
    delete rest.clear;
    return Object.freeze({ ...rest, get: watch('get'), ...(typeof real.post === 'function' ? { post: watch('post') } : {}) });
  }

  // 올리는 길 — 이 기기에 그 계정 · 그 동의 판의 요약이 있거나(빈 요약 포함) 새 길 간 적이 있으면 연다. 처음인 기기는 첫 받기를 한도 안에서
  // 기다려 요약을 받으면 열고, 못 받으면 이번에는 못 연다(까닭은 계기와 failure에 — 다음 누름이 다시 받는다).
  // at: 이 코치를 연 판(세대) — 여는 사이(준비 · 첫 받기) 판을 다시 정했으면 앞 판의 코치는 표지를 쓰지 않는다: 늦게 준비된 판 1 코치가
  // 판 2의 표지를 판 1로 되돌려 다음 오프라인 재개가 앞 판을 열던 것(끝 판 둘째 C).
  async function confirmed(made, plan, at) {
    if (made.summary().storage.base) return markWent(plan, at);
    // 「새 길 간 적 있음」은 코치를 연 뒤의 표지로도 본다 — 판 정하기의 계정 읽기 · 코치 준비를 기다리는 사이 다른 탭이 적었을 수 있다(같은
    // 종류 훑기 셋째 (나)).
    if (plan.went || markOf(store, owner).went) return wentBefore(made, plan, at);
    const first = await made.synced(firstSyncMs);
    if (disposed || at !== generation) return false;
    if (first.ok && first.base) return markWent(plan, at);
    // 같은 판의 다른 코치(옮기기 물음 · 다른 은행 · 같은 기기의 다른 탭)가 그사이 새 길을 확인했으면 새 길에 간 계정의 규칙으로 연다. 곧
    // 적으면 다른 탭이 같은 판의 기기 길로 적은 표지를 요약 없이 올리는 길로 덮었다(같은 종류 훑기 셋째 (나)).
    if (plan.went || markOf(store, owner).went) return wentBefore(made, plan, at);
    const code = first.code ?? 'FIRST_SYNC';
    plan.late = true; // 첫 받기를 놓쳤다 — 이 판이 확인되면 알린다(markWent)
    missed.set(plan, code);
    note('load', { ok: false, code: `PATH_${code}`.slice(0, 40) });
    return false;
  }
  // 새 길에 간 적 있는 계정은 요약이 없어도 새 길로 연다(B4). 다만 표지가 같은 판의 기기 길이면 요약을 받은 뒤에 올리는 길로 옮긴다 — 곧
  // 옮기면 오프라인 재개가 아직 요약이 없는 계정 저장소를 열어 기기 길의 답이 보이지 않았다(5-3 전 고침 GE2 · 같은 판의 길은 확인된 쪽만
  // 바꾼다 — 입구 다시 검수 -d A1). 판이 오른 표지와 이미 올리는 길인 표지는 지금처럼 곧 적는다.
  // 미루기 전에 길 표를 읽기만 한다(claimPath의 ③과 같은 견줌 — ①은 적지 않는다). 더 새 판의 읽기가 있거나, 이 판의 다른 길을 이 읽기와
  // 같은 때나 더 늦게 떠난 읽기가 적었으면 진다 — 미루면 길 표를 보지 않은 채 코치를 내줘, 다른 탭이 더 늦게 확인한 기기 길과 다른 길로
  // 연습이 열렸다(j 검수 F1875 · F1863). 읽기를 모르는 판(표지로 연 미확인 판)은 이 판의 다른 길 읽기가 있으면 진다.
  function pathLost(plan) {
    if (!store) return false;
    const last = pathReadOf(store, owner);
    if (!last || !covers(last, plan.revision, readOf(plan) ?? 1)) return false;
    return last.revision > plan.revision || last.path !== plan.path;
  }
  function wentBefore(made, plan, at) {
    const mark = markOf(store, owner);
    if (mark.revision !== plan.revision || mark.path === 'upload') return markWent(plan, at);
    if (pathLost(plan)) {
      if (!disposed && at === generation) retire('account');
      return false;
    }
    const off = made.watch?.(() => {
      try {
        if (disposed || at !== generation || !made.summary().storage.base) return;
      } catch {
        return;
      }
      off?.();
      markWent(plan, at);
    });
    return !disposed && at === generation;
  }
  function markWent(plan, at) {
    if (disposed || at !== generation) return false;
    // 길 표지의 문(takePath) — 표지가 이미 이 판의 올리는 길이면 ①만 하고, 아니면 쓰는 차례(①~⑤)를 지난 읽기만 적는다. 거짓이면 그 문이
    // 물렀다 — 면은 다시 읽어 정한다(P3).
    if (!takePath(plan)) return false;
    plan.went = true;
    // 첫 받기를 놓쳐 null을 준 판이 확인됐다 — 그 면이 다시 묻는다(§19-3 7).
    if (plan.late) {
      plan.late = false;
      reopen('confirmed');
    }
    return true;
  }

  // 표의 값(entry)이 판 revision · 떠난 때 sent의 계정 읽기와 같거나 더 새 것인가. 더 새 판이면 떠난 때와 상관없이 새 것이고(view.newest
  // 규칙 그대로), 같은 판이면 더 늦게 떠난 읽기가 새 것이다. 적힌 때가 지금보다 뒤면(기기 시계를 되돌림) 믿지 않는다.
  const covers = (entry, revision, sent) =>
    !!entry && entry.sent <= now() && (entry.revision > revision || (entry.revision === revision && entry.sent >= sent));
  // 이 판의 길을 정한 계정 읽기가 떠난 때 — 표지로 연 미확인 판은 모른다(null).
  const readOf = plan => (Number.isSafeInteger(plan.read) && plan.read > 0 ? plan.read : null);
  // ① 표에 이 읽기가 떠난 때를 적는다 — 적힌 값이 이 읽기보다 앞설 때만 적는다(믿지 않는 값은 없는 것과 같다). 표를 못 읽었거나 적을 차례에
  // 못 적었으면 거짓이다.
  function stampPath(plan, read) {
    const last = pathReadOf(store, owner);
    if (last === undefined) return false;
    return covers(last, plan.revision, read) || writePathRead(store, owner, { revision: plan.revision, sent: read, path: plan.path });
  }
  // 같은 판의 길 표지를 적어도 되나 — 쓰는 차례(설계 주인 11-30 04시 반). ① 표에 이 읽기가 떠난 때를 적되 적힌 값보다 클 때만 적는다.
  // ② 표를 다시 읽는다. ③ 표의 값이 이 읽기(판 · 떠난 때 · 길이 모두 같다)일 때만 참이다 — 부르는 쪽이 길 표지를 적는다. ④ 다르면 거짓이다 — 부르는 쪽이 표지를 두고
  // 코치를 물러 다시 읽는다. 표지를 적은 뒤에는 ⑤(settlePath)가 표를 한 번 더 본다. localStorage에는 확인과 쓰기를 한 번에 하는 연산이
  // 없어, 앞선 탭이 ①의 읽기와 쓰기 사이에 더 새 탭이 ⑤의 읽기까지 마치면 앞선 값이 표와 표지에 남는다(엇갈림 표는 설계 검토 기록 i 회차
  // 절 — 다음 온라인 읽기가 바로잡는다). 표를 못 읽거나 못 쓰면 참이다 — 표 때문에 표지를 못 적어 새 길이 안 열리는 일이 없게. 읽기를
  // 모르는 판(표지로 연 미확인 판)은 표에 적지 않고, 같은 판이나 더 새 판의 읽기가 적혀 있으면 거짓이다.
  function claimPath(plan) {
    if (!store) return true;
    const read = readOf(plan);
    if (read === null) return !covers(pathReadOf(store, owner), plan.revision, 1);
    if (!stampPath(plan, read)) return true;
    const now2 = pathReadOf(store, owner);
    if (!now2) return true;
    return now2.revision === plan.revision && now2.sent === read && now2.path === plan.path;
  }
  // 길 표지가 이미 이 판의 그 길이면 표지는 그대로다 — ①만 한다. 이 읽기가 더 새 것이면 표에 남겨, 더 앞선 읽기가 다른 길로 덮지 못하게.
  function notePath(plan) {
    const read = readOf(plan);
    if (store && read !== null) stampPath(plan, read);
  }
  // ③ 쓰는 차례를 지난 읽기의 길 표지를 적고 ⑤ 표를 다시 본다 — 참이면 그대로, 거짓이면 표지를 되돌렸으니 부르는 쪽이 코치를 물러 다시 읽는다.
  function markPath(plan) {
    writeMark(store, owner, { went: true, path: plan.path, revision: plan.revision });
    return settlePath(plan);
  }
  // ⑤ 표지를 적은 뒤 표를 다시 읽는다 — 두 방향이다(설계 주인 11-30 05시 50분 · 06시 10분).
  // 표가 이 읽기보다 새것이면(더 새 판이거나 같은 판의 더 늦게 떠난 읽기 — 적힌 때가 지금보다 뒤면 믿지 않는다) 같은 판의 같은 길이 아닌 한
  // 표지의 판과 길을 표의 것으로 되돌리고 거짓이다. ②와 ③ 사이에 더 새 읽기의 표지가 먼저 닿았으면 이 탭의 ③이 그것을 덮었다.
  // 표가 이 읽기보다 앞선 것이거나 비었으면 이 읽기를 다시 적는다 — 표 먼저, 표지 다음, 한 번만. ③ 뒤에 앞선 읽기가 ①을 엇갈려 써 표와
  // 표지를 앞선 값으로 바꿨으면 되살린다. 표가 이 읽기 그대로면(같은 판 · 같은 떠난 때 · 같은 길) 할 것이 없다. 표를 못 써도 표지는 적는다(전과 같이).
  // 같은 판 · 같은 때 · 다른 길이면 같은 밀리초에 떠난 다른 읽기다 — 표가 이겨 표지를 표의 길로 두고 거짓이다(다시 적지 않는다).
  // 되돌림과 다시 적기는 망 없이 그 자리에서 한다 — 오프라인이어도 표지가 맞는다. 두 탭이 함께 해도 같은 값을 적는다. 표지는
  // 판을 내리지 않는다(writeMark). 읽기를 모르는 판(표지로 연 미확인 판)은 같은
  // 판의 읽기가 표에 있으면 그 읽기가 새것이고, 다시 적을 떠난 때가 없다. 표를 못 읽으면 참이다(전과 같이).
  function settlePath(plan) {
    if (!store) return true;
    const last = pathReadOf(store, owner);
    if (last === undefined) return true;
    const read = readOf(plan);
    if (covers(last, plan.revision, (read ?? 0) + 1)) {
      if (last.revision === plan.revision && last.path === plan.path) return true;
      writeMark(store, owner, { went: true, path: last.path, revision: last.revision });
      return false;
    }
    if (read === null) return true;
    if (last?.revision === plan.revision && last.sent === read) {
      if (last.path === plan.path) return true;
      // 같은 밀리초에 떠난 다른 읽기 — 무른 탭의 다시 읽기는 더 늦게 떠나 그 읽기가 정한다(i 검수 GF1816 · 설계 주인 11-30 08시 반).
      writeMark(store, owner, { went: true, path: last.path, revision: last.revision });
      return false;
    }
    writePathRead(store, owner, { revision: plan.revision, sent: read, path: plan.path });
    writeMark(store, owner, { went: true, path: plan.path, revision: plan.revision });
    return true;
  }
  // 길 표지의 문(뿌리 다 · 설계 주인 11-30 08시 반) — 확인 읽기의 문, markWent, planNow가 부른다(시험이 센다). 표지가 이미 이 판의 이
  // 길이면 ①만 한다. 아니면 쓰는 차례(①~⑤)를 지난 읽기만 표지를 적는다. 참이면 그 판과 read를 기억한다 — 확인 읽기가 read를 올린 판만 다시
  // 밟는다. 거짓이면 무른다(retire('account')) — 부르는 쪽은 다시 정한다.
  function takePath(plan) {
    const mark = markOf(store, owner);
    if (mark.path === plan.path && mark.revision === plan.revision) notePath(plan);
    else if (!(claimPath(plan) && markPath(plan))) {
      retire('account');
      return false;
    }
    stamped.set(plan, readOf(plan));
    return true;
  }

  // 그 판의 저장소 이름(엔진 storeName — 호스트가 여는 이름과 같다). 엔진을 못 받았으면 null(판 기록을 열지 않을 뿐이다).
  function storeOf(plan, engine) {
    if (typeof engine?.storeName !== 'function') return null;
    try {
      if (plan.path === 'guest') return engine.storeName({});
      if (plan.path === 'device') return plan.key ?? null;
      return engine.storeName({ account: owner, revision: plan.revision });
    } catch {
      return null;
    }
  }

  // 그 코치의 기록부 세대(코치 요약의 storage.generation) — 엔진 판에 세대 칸이 없거나 읽지 못하면 null.
  function generationOf(made) {
    try {
      const gen = made.summary()?.storage?.generation;
      return Number.isSafeInteger(gen) && gen >= 0 ? gen : null;
    } catch {
      return null;
    }
  }
  // 연 코치의 세대를 적고, 문서에서 그 저장소 · 세대의 코치를 처음 열 때 세대 쓸기를 돌린다(§25-3 「쓸기」). 연 코치의 세대는 저장소를 읽어
  // 정하므로 그때의 지금 세대다.
  function seatGeneration(made, name) {
    const gen = generationOf(made);
    gens.set(made, gen);
    if (!name || !store || gen === null || swept.has(`${name}@${gen}`)) return;
    swept.add(`${name}@${gen}`);
    sweepGenerations(store, name, gen, openedWith.get(made) ?? null);
  }

  // 입구 받기 · 코치 만들기 · 준비 — 어디서 실패해도 계기에 원인을 남기고 null.
  async function open(banks, plan, at, gameId) {
    let made = null;
    try {
      const { coach, engine } = await entry();
      const name = storeOf(plan, engine);
      const seen = name && store ? seenBefore(store, name) : null;
      made = writes.face(
        coach({
          gameId,
          banks,
          // 이유 줄이 「「은행」 처음 만나요」처럼 낱말 이름을 말하려면 낱말 이름이 든다 — 조각이 실으면 조각에서, 아니면 낱말 표에서.
          words: true,
          host: { ...hostOf(plan, at), prefs },
          lang: lang(),
          label,
        }),
      );
      await made.ready;
      if (name) stores.set(made, name);
      if (seen) openedWith.set(made, seen);
      plans.set(made, plan);
      openedAt.set(made, at);
      if (plan.path === 'upload' && !(await confirmed(made, plan, at))) {
        made.dispose();
        return null;
      }
      seatGeneration(made, name);
    } catch (error) {
      const code = error?.reason ? `LOAD_${error.reason}` : (error?.code ?? 'LOAD_FAILED');
      missed.set(plan, code);
      note('load', { ok: false, code });
      // 계정의 판은 정해졌는데 엔진 · 지도 · 저장소를 못 받아 이번에 못 여는 것 — 따로 세어 4-8에서 얼마나 밟는지 본다(끝 판 F1 · 설계 주인
      // 11-13). 다음 연습에서 다시 연다(끝 판 B · 다시 A2).
      if (plan.path !== 'guest') note('load', { ok: false, code: 'PATH_ENGINE' });
      made?.dispose();
      return null;
    }
    note('load', { ok: true });
    return made;
  }

  // gameId: 판 번호 · 도움의 contentRef · 단계 5 판 비교가 읽는 경험 이름(짧은 연습 world-practice · 생활 world-life — §19 M9).
  // at: 판을 정한 세대(planNow) — 앞 세대의 판이면 열지 않는다(판을 다시 정한 뒤 늦게 온 판으로 연습을 열지 않게, 끝 판 둘째 C).
  function coachFor(plan, banks, gameId = 'world-practice', at = generation) {
    if (disposed || at !== generation) return Promise.resolve(null);
    // 손님 입구는 판을 정하지 않는다 — 손님 코치를 처음 열 때 비우기가 확인된 계정의 남은 걸음을 뒤에서 건다(세대마다 한 번, F7).
    if (!account && plan.path === 'guest') void settleClearing(plan, at);
    const key = `${plan.path}:${plan.revision ?? 0}:${gameId}:${banks.join(',')}`;
    if (!coaches.has(key)) {
      const opening = open(banks, plan, at, gameId).then(made => {
        if (made && (at !== generation || disposed)) {
          made.dispose(); // 여는 사이에 판을 다시 정했다 — 앞 판의 코치는 돌려주지 않는다
          return null;
        }
        // 못 열었으면 다음에 다시
        if (!made && coaches.get(key) === opening) {
          coaches.delete(key);
          coachPlans.delete(key);
        }
        return made;
      });
      coaches.set(key, opening);
      coachPlans.set(key, plan);
    }
    // 준비되는 사이에 닫혔으면 돌려주지 않는다 — 그 코치는 dispose()가 닫는다(떠난 화면의 코치 · 호스트가 남지 않게). 받는 사이에 판을 다시
    // 정했으면(앞 세대 — 이미 연 코치를 다시 쓰는 길도) 그 코치는 retire가 닫으니 돌려주지 않는다(합친 끝 판 GC2 · C1 · C2). 끝 그물을 한 번
    // 더 본다 — 코치를 여는 사이 다른 탭이 본 판을 올렸거나 비웠으면 그 까닭으로 무르고 null이다(같은 종류 훑기 넷째 물음 · 설계 주인 11-30
    // 18시 (가)). 검사와 돌려주기 사이에 기다림을 두지 않는다.
    return coaches.get(key).then(made => {
      if (disposed || at !== generation) return null;
      const why = made ? staleWhy(plan) : null;
      if (!why) return made;
      retire(why);
      return null;
    });
  }
  // 면(짧은 연습 · 생활)의 계정 코치 — 판을 정해 그 판의 코치를 연다. 여는 사이에 판을 다시 정했으면(그 판의 코치는 닫혔다 — 여는 길 자신이
  // 첫 받기에서 다시 정한 것 포함) 한 번만 다시 정한다(되풀이하면 세대가 이어 바뀌는 동안 끝나지 않는다). 견줄 세대는 planNow가 마지막으로
  // 판을 정하기 직전의 것이다(자기가 다시 정한 판까지 버리지 않게). 판이 거듭 바뀌어 못 정한 물음(planNow가 null · 두 번 다 세대가 바뀜)도
  // 계기에 센다(PATH_CHANGING — 4-8에서 얼마나 밟는지 본다, 합친 끝 판 넘친 #24).
  async function faceCoach(banks, gameId, since) {
    for (let tries = 0; tries < 2; tries += 1) {
      try {
        const now = await hold(planNow());
        if (!now) note('load', { ok: false, code: 'PATH_CHANGING' });
        if (!now || now.plan.path === 'unavailable') return answered(null, since, now ? now.plan.code : 'PATH_CHANGING');
        const made = await hold(coachFor(now.plan, banks, gameId, now.at), now.at);
        return answered(made, since, missed.get(now.plan));
      } catch (error) {
        // 닫힌 입구는 null, 여는 사이 판을 다시 정했으면 한 번 더 정한다(기다림 감싸개 — 설계 검토 F8).
        if (error === CLOSED) return null;
        if (error !== MOVED) throw error;
      }
    }
    note('load', { ok: false, code: 'PATH_CHANGING' });
    return answered(null, since, 'PATH_CHANGING');
  }

  // 길 표지의 문을 지난 판과 그때의 read(takePath가 적는다). 기기 길은 끝 그물을 지난 판을 처음 한 번 적고(여덟째 검수 E1 · GC1), 확인 읽기가
  // read를 올리면 다시 밟는다(j 설계 검토 A3). 표지로 연 미확인 판은 그 표지가 이 판의 것이라 null로 넣는다 — 확인되면 밟는다(뿌리 다).
  const stamped = new WeakMap();
  // 끝 그물(설계 검토 F1) — 이 판의 코치를 내주면 안 되는 까닭('account' · 'cleared')을 돌려주고, 없으면 null이다. 읽기만 하고
  // 쓰지 않는다. 부르는 자리는 셋이다 — planNow의 그물, coachFor가 코치를 돌려주는 끝(새로 연 코치와 다시 쓰는 코치가 함께 지난다), 서버
  // 비우기를 보내는 문(clearDoor — l 검수 GK4 · 설계 주인 12-01 12시 40분). 다른
  // 탭이 올린 본 판 · 비운 판 · 길 표는 이 문서의 문을 지나지 않아 세대를 바꾸지 않는다. 그래서 그물 뒤 코치를 여는 기다림(준비 · 첫
  // 받기) 사이에 바뀐 것은 끝에서 다시 본다(같은 종류 훑기 넷째 물음 · 설계 주인 11-30 18시 (가)). 검사를 자리마다 다시 적지 않고(부르는 수는
  // 시험이 센다), 부르는 쪽은 검사와 돌려주기 사이에 기다림을 두지 않는다.
  function staleWhy(plan) {
    if (!account) return null;
    // 표지로 연 판(미확인)은 기다리는 사이 이 문서가 그 판 · 길의 닫힘을 읽었으면 내주지 않는다(계획 §6 「닫힘을 읽은 기억도 문서 안
    // 값이다」). 울타리는 표지로 열 때(keptPath)만 보아, 앞 세대의 확인 읽기가 늦게 넣은 울타리를 그물이 지나쳤다(같은 종류 훑기 넷째 ①).
    if (plan.unread === true && view.fenced(plan.path, plan.revision)) return 'account';
    if (!NEXT_PATHS.has(plan.path)) return null;
    // 무를 일(거절 · 더 새 판)은 문이 이미 밀었다. 여기서는 문이 밀 때 무를 것이 없던 차례만 거른다: 거절보다 먼저 떠난 읽기로 정한 판, 기다리는
    // 사이 본 더 새 판보다 앞선 판.
    // 고른 판은 다른 탭이 그사이 본 판(디스크 seen)도 다시 본다 — 판을 고를 때 본 seen보다 뒤에 오른 것이다. 탭 A가 표지의 판 1을 고른 뒤
    // 탭 B가 판 2를 읽어 seen을 올렸는데 A가 판 1 코치를 내줘 그 답이 판 2에 보이지 않았다(5-3 ② 여덟째 검수 GE3). 확인한 판도 같다 — 판
    // 견줌을 기다리는 사이 다른 탭이 더 새 판을 읽었으면 앞선 판의 코치를 내주지 않는다(j 검수 J648). 리허설 서버를 다시 깔아 판이 내려간
    // 기기는 계획 §6의 한계다(본 판도 그 표에 든다).
    if (view.refused() || plan.revision < view.newest() || plan.revision < seenOf(store, owner)) return 'account';
    // 이 기기가 이미 따라 한 비우기(settled)보다 앞선 판이면 이 판의 코치를 내주지 않고 다시 정한다. 늦게 온 계정 읽기(입구 다시 검수 GA2 ·
    // GB3), 판 견줌을 기다리는 사이 다른 탭이 따라 한 비우기, 이 세대의 판 견줌을 다시 쓰는 열기(-b GA5 · GA8)가 앞 판 코치를 열었다.
    // 「새 길 간 적 있음」은 쓰지 않는다 — 늦게 온 판의 길로 쓰면 그사이 기기 길로 비운 판의 길을 덮었다(-b GA1). 표지는 몫을 마친 쪽이
    // 이미 그 판으로 적었고, 계정을 못 읽은 채 연 판은 그 표지의 판이라 여기 걸리지 않는다.
    if (plan.revision < clearedOf(store, owner).settled) return 'cleared';
    // 길 표 — 같은 기기의 탭들이 함께 쓰는 표다. 이 판보다 더 새 판의 읽기나 이 판의 다른 길을 더 늦게 확인한 읽기가 적혔으면 내주지 않는다.
    // 모든 새 길 판에 건다 — 코치를 준비하는 사이 다른 탭이 같은 판의 올리는 길을 더 늦게 확인해도 기기 길 코치를 내줘 그 연습의 답이 서버에
    // 오르지 않았다(설계 주인 11-30 21시 20분). 읽기만 하고 적지 않는다 — 쓰는 차례(①~⑤)는 길 표지의 문이 맡는다.
    if (pathLost(plan)) return 'account';
    return null;
  }
  // 지금 세대의 판(계정) → { plan, at } · 못 정하면 null. 기다리는 사이(계정 읽기 · 엔진 받기) 판을 다시 정했으면 앞 판을
  // 버리고 다시 정한다 — 늦게 온 판 1에 판 2의 세대를 붙여 판 1 나르개로 연습을 열던 것(끝 판 둘째 C). 다시 읽어 볼 판(기기 길 · 표지로
  // 연 미확인 판 · 알림 뒤 못 읽은 판)은 한 번 읽어, 그대로면 그 판이고 달라졌으면 다시 정한다.
  async function planNow() {
    // 다시 보기를 한 세대. 다시 보기는 판을 내주는 걸음이다 — 세대마다 한 번, 누가 정했든 본다(설계 주인 12-01 12시 40분). 이 부름이 방금 읽어
    // 정한 새 세대의 판을 건너뛰면, 그 읽기가 앞서 떠나 늦게 와 열린 쓰기 문을 못 본 기기 길 판을 그대로 내줬다(l 검수 K1 · GK2 · GP1).
    // 부름마다 한 번이면 바뀐 세대의 캐시된 미확인 · 기기 길 판에서 건너뛰었다(k 검수 M planNow).
    let lookedAt = null;
    for (let tries = 0; tries < 3 && !disposed; tries += 1) {
      const at = generation;
      const plan = await decide();
      if (disposed) return null;
      if (at !== generation) continue;
      // 이번에 읽은 계정 줄 — 판 견줌이 마지막 비우기를 물을 때 쓴다(줄을 또 읽지 않게). 올리는 길은 판을 정한 줄이다.
      let seen = plan.line ?? plan.seen ?? null;
      if (lookedAt !== at && (plan.unread || plan.path === 'device' || view.unsure() === at)) {
        lookedAt = at;
        const asked = view.depart(); // 다시 보기 읽기가 떠나기 바로 앞의 문서 안 차례 — 그 뒤에 선 「못 읽음」은 지우지 않는다(같은 종류 훑기 넷째 ② · 6-4)
        const fresh = await lookAgain(plan, at, line => {
          seen = line;
        });
        if (disposed) return null;
        if (at !== generation) continue;
        if (fresh === false) {
          retire('account');
          continue;
        }
        if (fresh === true) view.clearUnsure(at, asked);
      }
      // 판 견줌과 남은 걸음을 새 판의 코치를 열기 전에 맞춘다(4-5 §22-4 — 본인 값을 옮기기 전에 새 판이 그 열쇠에 쓰지 않게).
      await settleClearing(plan, at, seen);
      if (disposed) return null;
      if (at !== generation) continue;
      // 그물(설계 검토 F1) — 무를 까닭은 끝 그물(staleWhy)이 읽기만 하고 돌려준다. 검사 → 표지 쓰기 → 돌려주기 사이에 기다림을 두지 않는다
      // — 기다리면 그 사이에 온 답을 이 검사가 놓친다(맨 await 수는 시험이 센다). 그 뒤 코치를 여는 기다림은 coachFor의 끝이 같은 함수로 다시
      // 본다(같은 종류 훑기 넷째 물음).
      // 판을 내줄 때마다 이 문서가 본 가장 새 판으로 본 판(seen)을 다시 올린다 — 다른 탭의 앞선 쓰기가 seen을 덮어 내렸어도 살아 있는 탭이
      // 되살린다. 남는 창은 계획 §6 한계 잣대 15다(i 검수 GF438 · 설계 주인 11-30 08시 반).
      raiseSeen(store, owner, view.newest());
      const why = staleWhy(plan);
      if (why) {
        retire(why);
        continue;
      }
      // 새 길에 간 적 있는 계정의 올리는 길은 방금 읽은 이 판으로 「새 길 간 적 있음」을 옮긴다 — 다시 정한 판의 첫 받기 전에 문서를 닫아도
      // 다음 오프라인 시작이 비운 판을 열지 않게(GC3). 판 견줌이 앞선 판의 길로 적던 자리를 걷고 여기로 옮겼다(입구 다시 검수 -c GA4).
      // 더 새 판으로만 옮긴다 — 같은 판의 길은 첫 받기가 확인한 뒤에 바꾼다(advanceMark — -d A1).
      if (account && plan.path === 'upload' && plan.went && !plan.unread) advanceMark(store, owner, 'upload', plan.revision);
      // 길 표지의 문(takePath) — 기기 길은 이 그물을 지난 뒤 적고(5-3 ② 여덟째 검수 E1 · GC1 — 판 정하기에서 적으면 물린 판도 적혔다), 그 뒤로는 다시 보기가 read를 올릴 때마다 다시 밟는다. 올리는 길은 이미 표지를 적은 판만이다 — 요약 전 판의 표지는
      // 첫 받기 · 요약이 확인한 뒤에 바꾼다(GE2). 거짓이면 그 문이 물렀다 — 다시 읽어 정한다(P3 · j 설계 검토 A3).
      const last = stamped.get(plan);
      const due = plan.path === 'device' || (plan.path === 'upload' && stamped.has(plan));
      if (account && !plan.unread && due && last !== readOf(plan) && !takePath(plan)) continue;
      return { plan, at };
    }
    return null;
  }
  // 계정을 다시 읽어 이 판이 그대로인가 — true(그대로 · 미확인 올리는 길이면 줄을 채워 푼다) · false(달라졌다 — 다시 정한다) · null(일시
  // 실패로 못 읽었다 — 그대로 간다, 기기 길은 기기가 원천이다). 기기 길은 서버와 오가지 않아 판 · 동의가 바뀐 것을 알 길이 없어 열 때마다 읽는다(운영은
  // 게임 열기처럼 verify 한 번). 표지로 연 기기 길은 읽히면 처음부터 다시 정한다.
  async function lookAgain(plan, at, seen = () => {}) {
    const sent = now(); // 확인하는 읽기가 떠난 때
    let line;
    try {
      line = await readLine();
    } catch {
      // 거절이면 문(readLine)이 이 판을 이미 물렀다 — 세대가 바뀌어 planNow가 다시 정한다(5-3 ② 셋째 검수 B1 · 다섯째 GA1 · B1). 일시 실패는
      // 그대로 간다(기기 길은 기기가 원천이다).
      return null;
    }
    if (!NEXT_PATHS.has(plan.path)) {
      seen(line);
      return true;
    }
    // 확인 읽기의 문 — 길 표지의 문은 planNow 끝 그물 뒤에서 밟는다(later). 꼴이 틀린 줄(null)은 확인하지 못한 읽기다 — 일시 실패처럼 그대로
    // 가고(무르지 않는다), 판 견줌에 그 줄을 넘기지 않는다(l 검수 P1 · GK3 · GP3).
    const confirmed = confirmRead(plan, line, at, sent, { later: true });
    if (confirmed !== true) return confirmed;
    seen(line);
    return true;
  }

  // ── 연습 기록 비우기(4-5 — 단계4_계획 §22-4 · 22-1의 4) ──────────────────────────────────────────
  // 같은 계정의 마지막 비우기(서버 — trail 길의 읽기). 받은 계정 줄(given)이 있으면 그 줄로 묻는다 — 마지막 비우기 읽기는 따로 서버에 가므로
  // 줄을 또 읽지 않는다. { revision, at, offset, slack, current } · undefined(못 읽음 · 읽기가 없는 줄 · 꼴이 틀림). revision은 마지막 비우기가 올린 판이다(비운 적이 없으면 0). current는 읽은 때의 계정 판이다(답에 없으면 null — 판 견줌의 asked).
  // at은 서버 시각(밀리초), offset은 답의 serverTime으로 잰 기기 시계의 어긋남(서버 − 기기 — 답에 시각이 없으면 null), slack은 그 어긋남을
  // 잰 읽기의 오간 시간 절반에 여유를 더한 것이다(clearedBefore). transient는 마지막 비우기 읽기가 일시 실패(망 오류 · 다시 해 볼 실패)로
  // 끝났을 때 부른다 — 판 견줌이 그 자리를 다시 건다(settleClearing). 거절은 문을 지났고, 읽기가 없는 줄 · 꼴이 틀린 답은 다시 물어도 같아
  // 부르지 않는다. 판 견줌은 받은 줄로 묻는다(계정 읽기 갈래는 비우기 흐름만 쓴다).
  async function lastClearOf(given = null, transient = null) {
    let line;
    try {
      line = given ?? (await readLine());
    } catch {
      return undefined; // 계정 읽기의 거절은 readLine이 이미 문을 지났다
    }
    if (typeof line?.lastClear !== 'function') return undefined;
    const sent = Date.now();
    let read;
    try {
      read = await line.lastClear();
    } catch (error) {
      if (!refusal(error)) {
        transient?.();
        return undefined;
      }
      // 마지막 비우기 읽기의 거절(인증 실패 · 주인 바뀜 · 그 밖의 거절)도 보기의 문을 지난다. 받은 줄(given)로 물으면 readLine을 거치지
      // 않아, 그 사이 로그아웃 · 계정 전환의 거절이 서지 않고 그 계정의 새 길 코치를 열었다(5-3 ② 일곱째 검수 D2).
      heardRefusal();
      return undefined;
    }
    try {
      const back = Date.now();
      const last = read?.lastClear;
      if (last !== null && !(Number.isSafeInteger(last?.revision) && last.revision > 0)) return undefined;
      const server = msOf(read.serverTime);
      const result = {
        revision: last?.revision ?? 0,
        at: last ? msOf(last.at) : null,
        offset: server == null ? null : server - (sent + back) / 2,
        slack: (back - sent) / 2 + CLOCK_SLACK_MS,
        current: Number.isSafeInteger(read?.revision) && read.revision > 0 ? read.revision : null,
      };
      // 판 알림(보기의 문 — 설계 검토 F2 · 5-3 ② 여섯째 검수 GC3): 마지막 비우기의 판과 읽은 때의 지금 판 가운데 큰 쪽으로 가장 새 판을
      // 올린다. 비운 이력이 없어도(lastClear null) 지금 판이 고른 판보다 뒤면 그 판을 곧바로 무른다 — 거기 남긴 답은 새 판에서 읽히지
      // 않았다. 고른 판이 비운 뒤의 판보다 앞서면 까닭은 비우기다.
      heardNotice({ revision: Math.max(result.revision, result.current ?? 0) }, behind(result.revision) ? 'cleared' : 'account');
      return result;
    } catch {
      return undefined;
    }
  }
  // 마지막 비우기가 누른 비우기를 시작하기(at — 기기 시각, 이 문서만 안다) 전에 끝났나 — 그러면 이 비우기가 아니다(4-5 끝 판 GC4). 서버
  // 시각으로 견주고, 시각을 모르면 거짓(이 비우기일 수 있다)이다.
  const clearedBefore = (last, at) =>
    Number.isFinite(last?.at) && Number.isFinite(last?.offset) && last.at + last.slack < at + last.offset;
  // 비운 뒤 이 기기의 몫(22-4 올리는 계정 2 · 3 — 성공 길과 판 견줌): 본인 값을 새 판 구역으로 옮기고(값이 남은 가장 가까운 앞 판 구역에서),
  // 앞 판을 쓸고, 30일째 문장의 답을 지운다. 쓸기 직전에 지금 판을 다시 읽어 그보다 앞선 판만 쓴다(4-5 설계 검수 GA2 — 늦게 도는 탭이 다른
  // 탭의 새 판 기록을 지우지 않게, 못 읽으면 서버가 준 판). 그 읽기도 보기의 문(readLine)을 지난다 — 거절이면 곧바로 무른다(5-3 ② 여섯째 검수
  // C1 · GC1 — 이 읽기의 거절을 판 정하기가 보지 않아 거절된 계정의 코치를 그대로 주었다). 앞 판에서 못 지운 열쇠가 있으면 거짓이다(GC6).
  async function settleDevice(path, revision) {
    // 본인 값은 두 구역(계정 id · local:) 모두 옮긴다 — 판 견줌이 고른 길과 비운 뒤에 열 길이 다를 수 있다(입구 다시 검수 GB4).
    let moved = true;
    for (const zonePath of NEXT_PATHS) if (!moveOwn(store, owner, zonePath, revision)) moved = false;
    let current = null;
    try {
      current = (await readLine())?.learning?.revision ?? null;
    } catch {
      current = null;
    }
    const swept = sweepEarlier(store, owner, Number.isSafeInteger(current) ? Math.min(current, revision) : revision);
    clearMonthAnswer(store, owner, { before: revision });
    return { swept: swept !== false, moved };
  }
  // 판 견줌과 남은 걸음(22-4 「실패와 다시 누르기」) — 판을 다시 정할 때(planNow) 새 판의 코치를 열기 전에. 세대마다 한 번 돈다(면 여럿이
  // 함께 물어도). 못 읽으면 수를 올리지 않는다 — 못 읽은 것이 굳지 않게 일시 실패로 끝난 자리는 면이 다시 부를 때 다시 걸고, 다음 다시
  // 정하기도 또 묻는다. 판 정하기가 기다리는 것은 이 기기의 몫(본인 값 옮기기 · 앞 판
  // 쓸기)뿐이다 — 손님 저장소의 남은 걸음(넷째 걸음)은 계정의 새 판 코치가 보는 값을 바꾸지 않아 뒤에서 한다(slot.guest — 4-5 대체 설계
  // 검토 F7 · 설계 주인 11-18). 로그아웃한 기기의 손님 입구는 남은 걸음 표지가 있는 계정의 걸음을 마저 한다.
  let settling = null;
  function settleClearing(plan, at, line = null) {
    if (!store || !(account ? NEXT_PATHS.has(plan.path) : plan.path === 'guest')) return null;
    // 같은 세대라도 표지로 연(미확인) 판의 자리는 그 판이 확인되면 다시 연다 — 미확인 판은 마지막 비우기를 묻지 않아, 확인된 뒤에도 그 자리를 다시
    // 쓰면 이 문서에서 앞 판 쓸기와 본인 값 옮기기가 빠졌다(5-3 ② 여덟째 검수 GE4).
    // 마지막 비우기를 일시 실패로 못 읽고 끝난 자리(retry)도 면이 다시 부를 때 다시 연다 — 그 세대 내내 다시 쓰면 첫 읽기가 망 오류였던 문서에서
    // 앞 판 쓸기와 본인 값 옮기기가 빠졌다(GE4와 같은 종류 — 아홉째 검수 준비의 같은 종류 훑기 · 설계 주인 11-30). retry는 그 읽기가 실패로
    // 끝난 뒤에만 서므로 걸린 읽기 중에는 새로 걸지 않는다(그 자리를 함께 기다린다). 거절로 끝난 자리는 다시 걸지 않고(문이 이미 물렀다), 입구가
    // 스스로 다시 부르지 않는다. 다시 건 자리가 옮기는 본인 값은 새 판 구역에 이미 쓴 값을 덮지 않는다(moveOwn).
    if (settling?.at !== at || (settling.unread && !plan.unread) || settling.retry) {
      // 자리를 먼저 적는다 — 손님 걸음이 여는 손님 코치(coachFor)가 같은 세대의 맞추기를 다시 부르면 이 자리를 본다.
      const slot = { at, unread: plan.unread === true, retry: false, guest: null, done: null };
      settling = slot;
      slot.done = settleOnce(plan, at, slot, line).catch(() => {});
    }
    return settling.done;
  }
  // 손님 저장소의 남은 걸음 하나(whose 계정의 표지 mark). 그사이 표지가 바뀌었으면(새 비우기 · 다른 탭이 마저 함) 덮지 않는다. 앞 판 쓸기만
  // 남았으면 손님 코치를 열지 않는다(GC6).
  async function guestSteps(plan, at, whose, mark) {
    if (mark.left === 'sweep') return stepsDone(at, whose, mark, null);
    const made = await coachFor(plan, MOVE_BANKS, 'world-practice', at);
    if (!made || disposed || at !== generation) return;
    // 넷째 걸음은 그 비우기가 올린 새 판(표지의 판)보다 앞선 판의 옮김 표지만 센다 — 비운 뒤 그 계정으로 새로 옮긴 사건은 둔다(4-5 대체
    // 설계 검토 F5). 손님 코치는 어느 계정의 걸음인지 받는다.
    const done = await made.reset({ settle: mark.left, revision: mark.revision, ...(account ? {} : { account: whose }) });
    if (!done?.ok) return;
    return stepsDone(at, whose, mark, leftOf(done.guest, mark.left));
  }
  // 남은 걸음의 끝 — 앞 판 쓸기를 다시 한다. 비운 뒤 못 지운 열쇠가 남았으면 또 지워 보고, 또 못 지우면 쓸기를 남긴다(4-5 끝 판 GC6).
  function stepsDone(at, whose, mark, left) {
    if (disposed || at !== generation) return;
    const now = clearingOf(store, whose);
    if (!now || now.revision !== mark.revision || now.left !== mark.left) return;
    const rest = sweepEarlier(store, whose, mark.revision) === false ? (left ?? 'sweep') : left;
    writeClearing(store, whose, rest ? { ...mark, left: rest } : null);
  }
  async function settleOnce(plan, at, slot, line = null) {
    if (!account) {
      // 손님 입구 — 남은 걸음 표지가 있는 계정마다 차례로 뒤에서 한다. 손님은 그 계정의 마지막 비우기를 읽을 수 없다 — 이 기기가 아직 모르는
      // 비우기는 그 계정이 돌아오면 판 견줌이 맞춘다(§6).
      const marks = clearingOwners(store)
        .map(whose => [whose, clearingOf(store, whose)])
        .filter(([, mark]) => mark);
      if (!marks.length) return;
      slot.guest = (async () => {
        for (const [whose, mark] of marks) await hold(guestSteps(plan, at, whose, mark).catch(() => {}), at);
      })().catch(() => {});
      return;
    }
    // 판 견줌 — 계정 판이 마지막으로 물은 판(asked)보다 올랐을 때만 마지막 비우기를 읽는다(계정을 못 읽은 채 연 판은 묻지 않는다). 비우기는
    // 늘 판을 올리므로, 판이 그대로면 그사이 비우기도 없다.
    if (!plan.unread && plan.revision > clearedOf(store, owner).asked) {
      // 마지막 비우기의 답은 문(lastClearOf)이 보기에 넣는다 — 고른 판이 비운 뒤의 판보다 앞서면 보기가 그 판을 이미 물렀다(4-5 끝 판 GC3).
      // 「새 길 간 적 있음」은 적지 않는다 — 앞선 판의 길은 비운 뒤의 판의 길이 아닐 수 있다(동의를 바꿔 오른 판). 다시 정한 판이 적는다
      // (입구 다시 검수 -c GA4). 이 기기의 몫(본인 값 옮기기 · 앞 판 쓸기)은 판의 세대와 무관하다(다시 해도 같다) — 물렀어도 마치고, 마친
      // 뒤에 세대를 본다.
      // 일시 실패로 못 읽었으면 이 자리에 적는다 — 면이 다시 부르면 settleClearing이 다시 건다.
      const last = await hold(
        lastClearOf(line, () => {
          slot.retry = true;
        }),
      );
      await hold(last === undefined ? null : followClear(plan.path, last, plan.revision), at);
    }
    // 손님 저장소의 남은 걸음 — 비운 뒤의 판을 받은 판의 코치로 뒤에서 한다. 고른 판이 그 판보다 앞서면 다시 정한다(GC3). 「새 길 간 적
    // 있음」은 적지 않는다 — 다른 탭이 기기 길로 비운 판 3의 표지를 늦게 온 판 1의 올리는 길로 덮었다(입구 다시 검수 -c GA4).
    const mark = clearingOf(store, owner);
    if (!mark) return;
    if (plan.revision < mark.revision) {
      retire('cleared');
      return;
    }
    slot.guest = guestSteps(plan, at, owner, mark).catch(() => {});
  }
  // 판 견줌의 한 걸음 — 마지막 비우기(last)가 이 기기가 몫을 마친 판(settled)보다 뒤면, 누가 비웠든 이 기기의 몫을 하고 손님 저장소의 걸음
  // (넷째 걸음 — 표지가 없던 기기도 한다, 설계 주인 11-19 아침)을 남은 걸음 표지로 남긴다. 「새 길 간 적 있음」은 기다리기 전에 고른
  // 판의 길 · 판으로 적는다 — 고른 판이 비운 뒤의 판이면 그 판이다(GC3 · 입구 다시 검수 -c GA4). 두 수는 몫을 마친 뒤에 올린다 — 그
  // 사이 문서를 닫으면 다음 다시 정하기가 또 묻고 다시 한다(몫은 다시 해도 같다). asked는 물은 때의 계정 판이다(답이 준 지금 판과 고른 판
  // 가운데 큰 쪽). 몫을 했으면 참.
  async function followClear(path, last, revision) {
    const asked = Math.max(revision ?? 0, last.current ?? 0);
    if (!(last.revision > clearedOf(store, owner).settled)) {
      raiseCleared(store, owner, { asked });
      return false;
    }
    // 비운 뒤의 판에 고른 판의 길을 적지 않는다 — 고른 판이 앞선 판(늦게 온 계정 읽기)이면 그 길은 비운 뒤의 판의 길이 아닐 수 있어, 동의를
    // 바꿔 오른 판의 길을 덮었다(입구 다시 검수 -c GA4). 더 새 판으로만 옮겨(advanceMark) 앞선 판이나 같은 판의 쓰기는 표지를 바꾸지 않고,
    // 부르는 쪽이 다시 정한다.
    advanceMark(store, owner, path, revision);
    const done = await settleDevice(path, last.revision);
    // 앞 판 쓸기가 자리를 낸 뒤 한 번 더 적는다 — 저장소가 차서 처음 쓰기가 실패했으면 표지가 비운 판에 남았다(-c GA2).
    advanceMark(store, owner, path, revision);
    // 기다리는 사이 다른 탭이 같은 비우기를 마쳤으면 남은 걸음 표지를 다시 적지 않는다 — 마친 걸음을 다시 하게 했다(입구 다시 검수 GB6).
    if (clearedOf(store, owner).settled >= last.revision) return true;
    const marked = settleLeft(path, last.revision, 'cleared');
    // 몫을 다 했을 때만 두 수를 올린다 — 표지나 본인 값을 못 적었으면 다음 다시 정하기가 또 묻고 다시 한다(입구 다시 검수 GB2 · GB5).
    if (marked && done.moved) raiseCleared(store, owner, { settled: last.revision, asked: Math.max(asked, last.revision) });
    return true;
  }
  // 비운 뒤의 남은 걸음 표지(rest — 없으면 다 했다). 더 큰 판의 표지가 이기고, 같은 판이면 먼저 적은 표지를 둔다(같은 판의 좁은 표지는 넓은
  // 걸음을 마친 뒤에만 선다 — 넷째 걸음을 다시 하지 않게). 다 했으면 이 판 이하의 표지를 지운다 — 그 판의 넷째 걸음 경계와 쓸기가 앞 판의 것을
  // 덮는다. 그사이 다른 탭이 더 새 판의 표지를 적었으면 덮지도 지우지도 않는다: 늦게 끝난 앞 비우기가 뒤 비우기의 표지를 지워 다음 오프라인
  // 시작이 앞 판을 열었다(4-5 끝 판 GC2).
  // 바라던 표지가 섰으면 참이다 — 못 썼으면 거짓(부르는 쪽이 몫을 마친 판을 올리지 않는다, GB2).
  function settleLeft(path, revision, rest) {
    const now = clearingOf(store, owner);
    if (!rest) return now && now.revision <= revision ? writeClearing(store, owner, null) : true;
    if (now && now.revision >= revision) return true;
    return writeClearing(store, owner, { path, revision, at: Date.now(), left: rest });
  }
  const stopped = path => ({ ok: false, path, code: 'DISPOSED', known: true });
  // 손님(22-4 손님 1 ~ 4). 손님 코치의 reset이 손님 저장소를 비운다. 손님 판 기록 열쇠를 지우고 같은 문서의 손님 코치를 은퇴시킨다(다시 정한다). 다른 탭은 엔진의 은퇴 알림(STORE_CLEARED)으로 바뀐다. 기기에 저장소가 없으면 「지금은 비우지 못했어요」.
  async function clearGuest() {
    if (!store) return { ok: false, path: 'guest', code: 'NO_STORAGE', known: true };
    const made = await coachFor(GUEST, MOVE_BANKS);
    if (disposed) return stopped('guest');
    if (!made) return { ok: false, path: 'guest', code: 'OPEN_FAILED', known: true };
    let done;
    try {
      done = await made.reset();
    } catch (error) {
      done = { ok: false, code: failCode(error) };
    }
    if (!done?.ok) return { ok: false, path: 'guest', code: done?.code ?? 'CLEAR_FAILED', known: true };
    let partial = false; // 판 기록 열쇠를 못 지웠으면 「일부만 비움」이다 — 손님 저장소는 이미 비었다
    const name = stores.get(made);
    // 비우기는 기록부 세대를 올리는 것만으로 앞 판 기록 · 내용 기억을 읽히지 않게 한다(§25-3 불변식 가). 비운 뒤 코치 요약의 새 세대로 세대 쓸기를
    // 그 자리에서 한 번 돌린다 — 앞 세대 열쇠가 다음 코치를 열 때까지 기기에 남지 않게(다섯째 판 검토 FA2). 비우기 자리의 쓸기는 옛 꼴을 옮기지
    // 않는다(새 세대는 1 이상이다). 세대 칸이 없는 엔진 판이거나 열쇠를 셀 수 없는 저장소면 지금처럼 그 코치의 판 기록 열쇠를 지운다.
    const after = gens.get(made) == null ? null : generationOf(made);
    try {
      const whole = name && after !== null ? sweepGenerations(store, name, after) : null;
      if (whole === false) partial = true;
      else if (whole === null && name) store.removeItem(planLogKey(name, gens.get(made) ?? 0));
    } catch {
      partial = true;
    }
    retire('cleared');
    return { ok: true, path: 'guest', partial };
  }
  // 서버 비우기를 보내는 문(설계 주인 12-01 12시 40분 — l 검수 GK1 · GQ1). 두 길 모두 엔진 reset이 받는 clear가 이 문이다 — 올리는
  // 길은 reset이 새 길의 대기열을 올린 뒤에 부른다. 나르개를 마련한 뒤(carrier — 표지로 연 올리는 길은 계정 확인 읽기) 닫힘 · 세대 · 끝 그물을
  // 차례로 읽고, 기다림 없이 곧바로 요청을 보낸다. 검사를 reset 앞에 두면 대기열을 올리는 사이 다른 탭이 같은 판의 다른 길을 확인한 것을 지나
  // 비웠다. 막으면 보내지 않고 막은 까닭을 gate.blocked에 남긴 채 던진다 — 서버에 닿지 않은 것이 분명하다. 무르기와 끝맺음은 reset이 돌아온
  // 뒤 부르는 쪽(clearAccount)이 한다 — 비우는 중인 코치를 그 reset 안에서 닫지 않게.
  // 서버 비우기의 사실은 이 문만 적는다(설계 주인 12-01 19시 — m 검수 GR1 · L1 · R1). 보낸 때(gate.sent)는 요청을 부르기 바로 앞에 적고
  // 그 사이에 기다림을 두지 않는다. sent가 없으면 보내지 않은 것이다 — 나르개를 마련하다 던진 것(계정 확인 읽기 실패)도 그렇다. 누른 때를 문 밖에서
  // 재면 누른 때와 보낸 때 사이(대기열 올리기)에 끝난 다른 기기의 비우기를 이 비우기로 보았다.
  async function clearDoor(gate, plan, at, carrier) {
    const to = await carrier();
    if (typeof to?.clear !== 'function') throw Object.assign(new Error('NO_CLEAR'), { code: 'NO_CLEAR' });
    gate.blocked = disposed ? 'disposed' : at !== generation ? 'generation' : staleWhy(plan);
    if (gate.blocked) throw Object.assign(new Error('PLAN_CHANGED'), { code: 'PLAN_CHANGED' });
    gate.sent = Date.now();
    return to.clear();
  }
  // 그 판의 나르개 — 표지로 연 올리는 길은 계정 확인 읽기를 지난 나르개다(readyOf). 확인하지 못하면 그 실패로 던진다.
  const readyTransport = plan => {
    const ready = readyOf.get(plan.transport);
    return ready ? ready() : plan.transport;
  };
  // 계정(22-4 올리는 계정 · 기기 길 계정 — 길 하나). 판의 코치로 비운다.
  async function clearAccount({ allowSkipped = 0 } = {}) {
    const picked = await planNow();
    if (disposed) return stopped('account');
    if (!picked) return { ok: false, path: 'account', code: 'PATH_CHANGING', known: true };
    const { plan, at } = picked;
    if (plan.path === 'unavailable') return { ok: false, path: 'unavailable', code: plan.code, known: true };
    const path = plan.path;
    // 올리는 길은 판을 정한 줄이다 — 실패 뒤 마지막 비우기를 이 줄로 묻는다.
    let line = plan.line ?? null;
    const made = await coachFor(plan, MOVE_BANKS, 'world-practice', at);
    if (disposed) return stopped(path);
    if (!made) return { ok: false, path, code: 'OPEN_FAILED', known: true };
    // 기기 길의 서버 비우기는 입구가 준다 — 코치 준비를 기다린 뒤 계정을 다시 읽어 그 판의 나르개로 비운다(판이 바뀌었으면 다시 정한다).
    // 읽기를 준비 앞에 두면 준비를 기다리는 사이 열린 같은 판의 올리는 길을 보지 못하고 잡아 둔 기기 길 비우기로 서버를 비웠다 — 읽은 뒤
    // 서버 비우기까지 기다림을 두지 않는다(j 검수 J980 · 같은 종류 훑기 셋째 (마)).
    let to = null; // 기기 길 — 확인 읽기를 지난 줄의 나르개
    if (path === 'device') {
      const sent = now(); // 확인하는 읽기가 떠나기 바로 앞 — 확인 읽기의 문이 이 때로 길 표지의 문을 밟는다
      try {
        line = await readLine();
      } catch (error) {
        return { ok: false, path, step: 'clear', code: failCode(error), known: true };
      }
      if (disposed) return stopped(path);
      if (at !== generation) return { ok: false, path, step: 'clear', code: 'PLAN_CHANGED', known: true };
      // 확인 읽기의 문 — 같은 판인가 · 쓰기 문이 아직 닫혔나를 이 자리에서 따로 견주지 않는다. 따로 견주다 회차마다 그 견줌에 없는 것(올리는
      // 길이 열림 · 다른 탭의 길 표)이 걸렸다(i 검수 GJ919 · j 검수 J980 · k 검수 M1131 — 설계 주인 11-30 23시 10분). 거짓이면 문이 물렀거나
      // 그사이 세대가 바뀌었다 — 이번 비우기를 멈춘다. 꼴이 틀린 줄(null)은 확인하지 못한 읽기다 — 판을 무르지 않고 이번 비우기만 멈춘다(l 검수
      // GQ4). 나르개는 문을 지난 줄에서 꺼낸다.
      const confirmed = confirmRead(plan, line, at, sent);
      if (confirmed === null) return { ok: false, path, step: 'clear', code: 'ACCOUNT_UNREAD', known: true };
      if (!confirmed) return { ok: false, path, step: 'clear', code: 'PLAN_CHANGED', known: true };
      to = line.transport(plan.revision);
      if (typeof to?.clear !== 'function') return { ok: false, path, step: 'clear', code: 'NO_CLEAR', known: true };
    }
    // 서버를 비운다. 새 길의 대기열은 엔진 reset이 서버 비우기 앞에서 올린다 — 서버가 받지 않아 지금 보낼 수 없는 사건은 막지도 버리지도 않고 그
    // 수를 알린다(UNSENT_SKIPPED — 4-5 대체 설계 검토 F4 · 설계 주인 11-18). 학생이 그 수를 보고 한 번 더 확인하면 셸이 allowSkipped로 다시
    // 부른다. 결과를 모르는 비우기를 따로 적지 않는다 — 다음 다시 정하기의 판 견줌이 맞춘다(계정 판이 오르면 마지막 비우기를
    // 읽는다). 앞 비우기의 남은 걸음 표지는 건드리지 않는다: 이 비우기가 서버에 닿지 않고 끝나도, 결과를 몰라도 그대로 남는다(4-5 코드 다시
    // 검수 -c GA3 · 끝 판 F3). 보낸 때(gate.sent)는 문이 적는다 — 다른 기기의 비우기와 가를 때 쓴다(GC4 · m 검수 GR1). 이 기기의 몫을 적을
    // 저장소가 없으면 비우지 않는다.
    if (!store) return { ok: false, path, code: 'MARK_FAILED', known: true };
    // 서버 비우기를 보내는 문 — 두 길 모두 엔진 reset이 이 문을 부른다(clearDoor). 문이 보내기 바로 앞에서 닫힘 · 세대 · 끝 그물을 읽는다 —
    // 다른 탭이 그사이 올린 본 판 · 비운 판 · 길 표는 이 문서의 문을 지나지 않는다(설계 주인 11-30 23시 10분 지을 것 2 · 12-01 12시 40분).
    // 기기 길은 확인 읽기를 지난 줄의 나르개로, 올리는 길은 판의 나르개로 보낸다.
    const gate = { blocked: null, sent: null }; // 문 표시 — 문(clearDoor)만 적는다: 막은 까닭 · 서버 비우기를 보낸 때
    let done;
    try {
      done = await made.reset({
        clear: () => clearDoor(gate, plan, at, () => to ?? readyTransport(plan)),
        ...(path === 'upload' ? { allowSkipped } : {}),
      });
    } catch (error) {
      done = { ok: false, path, step: 'clear', code: failCode(error), known: false };
    }
    // 문이 막았다 — 서버에 닿지 않은 것이 분명하다. 끝 그물의 까닭이면 그 까닭으로 무른다. 마지막 비우기 견줌으로 가지 않는다.
    if (gate.blocked) {
      if (disposed) return stopped(path);
      if (gate.blocked !== 'disposed' && gate.blocked !== 'generation' && at === generation) retire(gate.blocked);
      return { ok: false, path, step: 'clear', code: 'PLAN_CHANGED', known: true };
    }
    // 문이 보내지 않았다 — 올리기에서 멈췄거나, 나르개를 마련하다 던졌거나(계정 확인 읽기 실패 — m 검수 L1), 서버 비우기를 부를 수 없었다. 서버에
    // 닿지 않은 것이 분명하다. 보내지 않은 비우기는 누르지 않은 것과 같다 — 아무것도 바꾸지 않고, 마지막 비우기를 읽지도 판을 무르지도 않는다.
    // 다른 기기가 비웠으면 다음 판 정하기의 판 견줌이 몫을 한다(설계 주인 12-01 19시).
    if (gate.sent === null) {
      if (disposed) return stopped(path);
      return {
        ok: false,
        path,
        step: done?.step ?? 'clear',
        code: done?.code ?? 'CLEAR_FAILED',
        known: true,
        ...(Number.isSafeInteger(done?.skipped) && done.skipped > 0 ? { skipped: done.skipped } : {}),
      };
    }
    // 비운 뒤의 새 판도 판 알림이다(보기의 문 — 설계 검토 F2) — 이 문서의 앞 판 코치를 곧바로 무른다.
    if (done?.ok) {
      heardNotice({ revision: done.revision }, 'cleared');
      return cleared(path, done.revision, leftOf(done.guest));
    }
    // 서버 비우기가 실패했다(409 · 닿지 못함 · 답 끊김) — 같은 계정의 마지막 비우기를 읽어 판 견줌으로 맞춘다. 이 기기가 아직 몫을 하지 않은
    // 비우기면 누가 비웠든 몫을 한다(followClear — 결과를 모르던 앞 비우기도 여기서 맞는다, 설계 검토 F1).
    const last = await lastClearOf(line);
    if (disposed) return stopped(path);
    if (last !== undefined) {
      await followClear(path, last, plan.revision);
      if (disposed) return stopped(path);
      if (last.revision > plan.revision) {
        // 고른 판 뒤에 비워졌다. 그 비우기가 이 비우기가 아닌 것이 분명하면(서버가 받지 않았다 — 409 등, 또는 보내기 전에 끝났다) 「비웠어요」가
        // 아니다: 그사이 새 판에 쌓인 기록이 남았을 수 있어 판이 바뀌었다고 알린다. 다시 누르면 새 판을 비운다(4-5 끝 판 GC4 · m 검수 GR1).
        const after = await afterClear(path, last.revision, leftFor(last.revision));
        if (done?.known === true || clearedBefore(last, gate.sent))
          return { ok: false, path, step: 'clear', code: 'PLAN_CHANGED', known: true };
        return after;
      }
    }
    // 비워지지 않았다(또는 마지막 비우기를 못 읽었다). 결과를 모르면 늦게 끝나는 요청이 있을 수 있다 — 계정 판이 오르면 다음 다시 정하기가
    // 맞춘다. 서버가 받지 않은 것이 분명하면 판을 다시 정한다 — 다른 기기에서 동의를 껐다 켜 판만 올랐으면, 다시 눌러도 같은 앞 판으로 가서
    // 거절당했다(설계 검토 F2).
    if (done?.known === true && at === generation) retire('account');
    return { ok: false, path, step: 'clear', code: done?.code ?? 'CLEAR_FAILED', known: done?.known === true };
  }
  // 이 비우기(revision — 비운 뒤의 판)의 남은 걸음이 아직 있나 — 이 판 이상의 남은 걸음 표지(더 새 비우기의 넷째 걸음 경계가 앞 판의 것을 덮는다).
  function leftFor(revision) {
    const now = clearingOf(store, owner);
    return now != null && now.revision >= revision;
  }
  // 비운 뒤(22-4 올리는 계정 2 · 3 · 5) — 이 기기의 몫을 하고 남은 걸음을 적는다. 앞 판 코치는 비운 뒤의 판을 알린 문이 이미 물렀다(afterClear).
  async function cleared(path, revision, left) {
    // 「새 길 간 적 있음」 표지를 비운 뒤의 새 판으로 옮긴다 — 계정을 못 읽은 채 다시 열면 이 표지의 판으로 새 길을 연다(keptPath). 앞 판을
    // 가리키면 새 판 코치가 서기 전까지 남은 앞 판 저장소가 열려, 비운 기록이 다시 보이고 그 사이의 답은 버려졌다(4-5 대체 설계 검토 F3).
    // 그사이 다른 탭이 더 새 판을 적었으면 writeMark가 내리지 않는다(4-5 코드 다시 검수 -c GA2). 기다리기 전에 적는다 — 기다리는 사이
    // 문서를 닫아도 앞 판에 머물지 않게(4-5 끝 판 GC3). 다른 탭이 이 판이나 더 새 판의 길을 이미 확인했으면(길 표에 그 읽기가 있다) 두
    // 쓰기 모두 적지 않는다 — 비운 판의 기기 길로 그 탭이 확인한 올리는 길을 덮었다(i 검수 GJ1020 · 같은 종류 훑기 셋째 (라)). 길 표를
    // 적는 쪽은 표지도 적는다(takePath).
    if (!covers(pathReadOf(store, owner), revision, 1)) writeMark(store, owner, { went: true, path, revision });
    const done = await settleDevice(path, revision);
    // 앞 판 쓸기가 자리를 낸 뒤 한 번 더 적는다 — 저장소가 차서 처음 쓰기가 실패했으면 표지가 비운 판에 남아, 오프라인으로 다시 열 때 새 판을
    // 열지 못했다(입구 다시 검수 -c GA2).
    if (!covers(pathReadOf(store, owner), revision, 1)) writeMark(store, owner, { went: true, path, revision });
    // 기다리는 사이 다른 탭이 같은 비우기의 몫과 걸음을 모두 마치고 남은 걸음 표지까지 지웠으면(settled가 이 판 이상이고 이 판 이상의 표지가
    // 없다) 표지를 다시 세우지 않는다 — 마친 걸음을 다시 하게 했다(l 검수 GQ2 · 설계 주인 12-01 12시 40분 · 판 견줌 쪽은 GB6). settled는
    // 몫을 마친 쪽이 그 판의 표지를 적거나 지운 뒤에만 오르고(cleared · followClear), 표지는 걸음이 끝나거나(stepsDone) 같은 판 이상의
    // 비우기가 걸음 없이 끝날 때(settleLeft)만 지워진다. 다시 읽기와 표지 쓰기 사이에 기다림을 두지 않는다.
    const finished = clearedOf(store, owner).settled >= revision && !leftFor(revision);
    // 앞 판에서 못 지운 열쇠가 있으면 쓸기를 남겨 「일부만 비움」으로 알린다(GC6).
    const rest = finished ? null : (left ?? (done.swept ? null : 'sweep'));
    const marked = settleLeft(path, revision, rest);
    // 이 판까지 몫을 마쳤으면 두 수를 올린다 — 다음 다시 정하기는 이 판에서 마지막 비우기를 다시 묻지 않는다. 남은 걸음 표지나 본인 값을 못
    // 적었으면 올리지 않고 「일부만 비움」으로 알린다 — 다음 다시 정하기가 마지막 비우기를 다시 읽어 몫을 다시 한다(입구 다시 검수 GB2 · GB5).
    if (marked && done.moved) raiseCleared(store, owner, { settled: revision, asked: revision });
    return afterClear(path, revision, rest);
  }
  // 비운 뒤의 끝. 이 문서의 앞 판 코치는 비운 뒤의 판을 알린 문(heardNotice — 비우기 성공 · 마지막 비우기 읽기)이 이미 물렀다(새 판으로 다시
  // 연다). 여기서 한 번 더 무르지 않는다 — 무르기는 그 문이 민다(5-3 ② 여섯째 검수 설계 검토 물음 1의 3). 겹쳐 무르면 비우기를 마무리하는
  // 사이 새 판으로 연 코치까지 닫았다. 이 비우기의 걸음이 남았으면(rest) 곧바로 다시 정해 새 판의 코치로 마저 한다 — 그사이 다른 탭이 적은
  // 더 새 비우기의 걸음은 그 탭이 한다(GC2). 남은 걸음이 있으면 「일부만 비움」이다(다음 다시 정하기가 또 한다).
  async function afterClear(path, revision, rest) {
    if (rest && !disposed) {
      await planNow();
      // 판 정하기는 손님 저장소의 걸음을 기다리지 않지만, 누른 비우기는 「일부만 비움」인지 알리려고 그 걸음을 한 번 기다린다(F7).
      await settling?.guest;
    }
    // 끝낼 때의 상태로 정한다 — 남은 걸음이 있거나 이 기기의 몫을 마친 판(settled)이 이 비우기에 이르지 못했으면(표지 · 본인 값을 못 적음)
    // 「일부만 비움」이다. 같은 요청 안의 다시 정하기가 몫을 마쳤으면 일부가 아니고, 마지막 비우기로 맞춘 길에서 표지를 못 적었으면 일부다
    // (입구 다시 검수 -b GA2 · GA7).
    return { ok: true, path, revision, partial: leftFor(revision) || clearedOf(store, owner).settled < revision };
  }
  let clearing = null; // 지금 도는 비우기 — 겹쳐 누르면 같은 약속을 준다

  // 그 코치의 판 기록 — 저장소 이름과 연 때의 세대 열쇠로 연다(§25-3 불변식 가). 이 입구가 연 코치가 아니거나 엔진을 못 받았거나 저장소가 없으면 null.
  function planLogOf(made) {
    const name = made ? stores.get(made) : null;
    return name && store ? createPlanLog({ storage: store, store: name, gen: gens.get(made) ?? null, cleared: () => clearedGen(store, name), opened: openedWith.get(made) ?? null }) : null;
  }
  function listenGameEnds(fn) {
    if (typeof fn !== 'function' || disposed) return () => {};
    gameEndListeners.add(fn);
    return () => gameEndListeners.delete(fn);
  }
  // 게임이 코치를 받지 못했다(게임 문이 부른다) — 셸에 그 게임과 까닭을 알린다.
  function gameMissed(gameId) {
    if (disposed) return;
    const code = failed?.code ?? 'ENGINE';
    for (const fn of [...gameMissListeners])
      try {
        fn({ gameId, code });
      } catch {
        // 화면의 실패가 게임 문을 막지 않는다
      }
  }
  // 게임 판 끝(단계4_계획 §25-3 불변식 나). 문이 판이 닫힐 때 한 번 부른다 — end: { gameId, counted(센 첫 답 형식들의 약속 — 저장 뒤 evidence를
  // 기다린 값, 엔진 판에 형식 · 전달 칸이 없으면 null), folded(그 판의 다시 접기) }. 센 첫 답이 있는 형식(듣기 · 읽기)마다 그 코치의 판 기록(연
  // 때의 세대 열쇠)에 한 줄(형식 · 판이 닫힌 때 · 게임 이름)을 적고, 센 첫 답이 없어도 셸에 판 끝을 알린다(folded를 싣는다). 판을 다시 정해 닫은
  // 코치(gone)와 닫힌 입구의 판 끝은 적지도 알리지도 않는다 — 비운 뒤 늦게 끝난 판이 판 기록을 되살리지 않게. 판 기록은 판이 닫힐 때 한 번 쌓는
  // 곁 기록이라 그 뒤의 제외로 다시 세지 않는다(제품은 답 · 소리 전달을 제외하지 않는다 — product-exclude 시험). 닫은 코치는 연 세대로 읽는다
  // (alive — 뿌리 바): 이미 풀린 셈으로 부른 직후 같은 차례에 판을 다시 정하면 닫은 코치 표(gone)는 아직 서지 않았다(l 검수 GQ3).
  async function gameEnded(made, { gameId = null, counted = null, folded = null } = {}) {
    const at = now();
    if (!alive(made)) return false;
    let kinds = null;
    try {
      kinds = await counted;
    } catch {
      kinds = null;
    }
    if (!alive(made)) return false;
    const log = planLogOf(made);
    const areas = (Array.isArray(kinds) ? kinds : []).filter(area => GAME_AREAS.includes(area));
    for (const area of areas)
      try {
        log?.record(area, at, typeof gameId === 'string' ? gameId : null);
      } catch {
        // 이 기기에서 세지 못할 뿐이다
      }
    for (const fn of [...gameEndListeners])
      try {
        fn({ gameId, at, areas, folded });
      } catch {
        // 한 화면의 실패가 다른 화면의 알림을 막지 않는다
      }
    return true;
  }

  return {
    createPracticeNextSession,
    // 듣기 문항인가(소리가 드는가) — 짧은 연습 판의 소리 거름, 다시 확인 카드의 「낼 수 있나」 판정(unitRoutes의 silentItems), 연습 화면의 풀이
    // 함께 쓰는 한 술어다(world-practice-next.mjs — 아홉째 검수 준비 · 설계 주인 11-30).
    listeningOf,
    // 짧은 연습의 코치 — 손님은 손님 저장소, 계정은 정한 판의 저장소. 못 열면 null(까닭은 failure). 한 번 연 코치는 다시 쓴다.
    async practiceCoach(pool) {
      if (disposed) return null;
      const since = loosened;
      if (!account) return answered(await coachFor(GUEST, banksOf(pool)), since);
      return faceCoach(banksOf(pool), 'world-practice', since);
    },
    // 셸이 이 문서에서 학습 기록 설정(동의)을 바꾼 뒤 — 판을 다시 정한다(연 코치를 닫고 다음 연습이 계정을 다시 읽는다). 다른 기기에서 바뀐
    // 것만 올리기의 답으로 안다(넘친 #18 — 앞 판 코치로 연 다음 연습의 첫 답이 앞 판 저장소에만 남아 버려지던 것).
    redecide(reason = 'account') {
      if (!disposed && account) retire(reason);
    },
    // 연습 기록 비우기(4-5 — 단계4_계획 §22-4). 셸이 「연습 기록 비우기」를 한 번 더 물어 확인한 뒤 부른다. 길은 기록이 사는 곳으로 가른다 —
    // 손님(이 기기의 손님 기록 전부) · 올리는 계정 · 기기 길 계정(서버 비우기로 판을 올린다). 돌려줌:
    //   { ok: true, path, revision?(계정 — 비운 뒤의 새 판), partial } — partial이면 「일부만 비움」(앞 판 열쇠나 손님 저장소의 걸음이 남았다 —
    //   다음 다시 정하기가 마저 한다).
    //   { ok: false, path, step?, code, known } — 아무것도 비웠다고 하지 않는다(「지금은 비우지 못했어요」). 판을 못 정했으면 path는
    //   'unavailable'이고 code는 그 까닭이다. code UNSENT_SKIPPED(skipped — 서버가 받지 않아 지금 보낼 수 없는 기록 수)면 셸이 그 수를 알려 한 번 더 묻고,
    //   확인하면 clearPractice({ allowSkipped: skipped })로 다시 부른다(F4). known이 거짓이면 서버의 결과를 모른다 — 계정 판이 오르면 다음 다시 정하기가 판 견줌으로 맞춘다.
    // 성공하면 이 문서의 코치를 은퇴시킨다(새 판으로 다시 연다). 셸은 계정 설정 스냅샷을 새로 받아 「내 계정」 시트를 다시 그린다. 겹쳐 누르면
    // 도는 비우기의 약속을 그대로 준다.
    clearPractice(options = {}) {
      if (disposed) return Promise.resolve(stopped(account ? 'account' : 'guest'));
      clearing ??= (account ? clearAccount(options) : clearGuest())
        .catch(error => ({ ok: false, path: account ? 'account' : 'guest', code: failCode(error), known: false }))
        .finally(() => {
          clearing = null;
        });
      return clearing;
    },
    // 생활 화면의 코치(4-2 — 은행 world-life · 경험 world-life, §19-1 ①). 짧은 연습과 같은 판 정하기 · 같은 호스트(저장소)이고,
    // 문서의 시작 때 셸이 미리 연다(M7 — 「돌아온 복습」 판정이 홈의 첫 그림부터 엔진을 읽게). 못 열면 null.
    async lifeCoach() {
      if (disposed) return null;
      const since = loosened;
      if (!account) return answered(await coachFor(GUEST, LIFE_BANKS, 'world-life'), since);
      return faceCoach(LIFE_BANKS, 'world-life', since);
    },
    // 홈의 코치(4-3 — §20-4). 생활 · 짧은 연습과 같은 판 정하기 · 같은 호스트다. 못 열면 null. pool: 짧은 연습 문항 풀 전체.
    async homeCoach(pool) {
      if (disposed) return null;
      const since = loosened;
      const banks = homeBanksOf(pool);
      if (!account) return answered(await coachFor(GUEST, banks, 'world-home'), since);
      return faceCoach(banks, 'world-home', since);
    },
    // 시험 형식 연습의 코치(4-4d — §21-23의 1). 짧은 연습 · 생활 · 홈과 같은 판 정하기 · 같은 호스트이고 gameId는 근거를 세는 판의 게임 이름
    // (world-month-answer.mjs FIRST_GAME — 'world-mock')이다. 판 번호(set.world-mock.…)가 예상 급수 근거의 판을 가리므로 근거 상자와 같은
    // 상수를 쓴다(끝 판 F15). 못 열면 null. pool: 시험 형식 풀(은행 + 빈칸 베기).
    async mockCoach(pool) {
      if (disposed) return null;
      const since = loosened;
      if (!account) return answered(await coachFor(GUEST, banksOf(pool), FIRST_GAME), since);
      return faceCoach(banksOf(pool), FIRST_GAME, since);
    },
    // 게임 코치(4-6c — 단계4_계획 §23-2). 게임 문(world-atlas-game.mjs)이 부른다 — 짧은 연습 · 생활 · 홈과 같은 판 정하기 · 같은 호스트이고
    // gameId는 그 게임의 이름, banks는 셸의 게임 은행 표(GAME_BANKS)의 것이다. 못 열면 null.
    async gameCoach(gameId, banks) {
      if (disposed) return null;
      const since = loosened;
      if (!account) return answered(await coachFor(GUEST, banks, gameId), since);
      return faceCoach(banks, gameId, since);
    },
    // 면(코치를 청하는 위의 다섯)이 null을 받은 까닭 { code } — 마지막으로 null을 준 까닭이고, 코치를 주면 null이다. PC 앱의 옛 판은 code가
    // TRAIL_NOT_READY다.
    failure: () => (disposed ? null : failed),
    // 게임을 열기 전에 셸이 묻는다 — { ok: true } · { ok: false, code }. 계정은 판을 정해 보고, 엔진을 받는다(코치는 게임 문이 연다). 게임 은행 표에
    // 없는 게임은 이 입구를 쓰지 않는다.
    async gameReady(gameId) {
      if (disposed) return { ok: false, code: 'DISPOSED' };
      if (!Object.hasOwn(GAME_BANKS, gameId)) return { ok: true };
      if (account) {
        const picked = await planNow();
        if (disposed) return { ok: false, code: 'DISPOSED' };
        if (!picked) return { ok: false, code: 'PATH_CHANGING' };
        if (picked.plan.path === 'unavailable') return { ok: false, code: picked.plan.code };
      }
      const loaded = await entry().catch(() => null);
      if (disposed) return { ok: false, code: 'DISPOSED' };
      return loaded?.engine ? { ok: true } : { ok: false, code: 'ENGINE' };
    },
    // 연 게임이 코치를 받지 못했을 때 부를 함수 — fn({ gameId, code }). 셸이 그 게임의 자리를 안내로 바꾼다. 돌려준 함수로 끊는다.
    gameUnavailable(fn) {
      if (typeof fn !== 'function' || disposed) return () => {};
      gameMissListeners.add(fn);
      return () => gameMissListeners.delete(fn);
    },
    // 게임 틀을 열 때의 문(4-6c — 단계4_계획 §23-2). 게임 은행 표에 없는 게임은 문이 없다. 문이 서도 코치를 못 열 수 있다 — 문이 이 입구에 알리고
    // (gameUnavailable) 게임을 멈춘다.
    gameDoor(gameId) {
      if (disposed || !Object.hasOwn(GAME_BANKS, gameId)) return null;
      const self = this;
      return createGameDoor({
        entry: {
          gameCoach: (game, banks) => self.gameCoach(game, banks),
          retired: (made, fn) => self.retired(made, fn),
          unavailable: game => gameMissed(game),
          // 판 끝(§25-3 불변식 나) — 문이 판이 닫힐 때 한 번 부른다.
          ended: (made, end) => void gameEnded(made, end),
        },
        gameId,
      });
    },
    // 게임 판 끝(§25-3 불변식 나) — 문(world-atlas-game.mjs)이 부르는 자리와 같다(시험이 늦은 판 끝을 이 자리로 넣는다). 아래 gameEnded.
    gameEnded: (made, end) => gameEnded(made, end),
    // 게임 판 끝을 듣는다(셸 — 홈 플래너의 gameEnds와 같다). 돌려준 함수로 끊는다.
    gameEnds: fn => listenGameEnds(fn),
    // 홈 플래너(4-3 — world-today.mjs). 엔진을 받아야 화면 언어의 문장(Vellum)을 그린다 — 못 받으면 null.
    async homePlanner() {
      if (disposed) return null;
      const loaded = await entry().catch(() => null);
      const render = loaded?.engine?.renderReason;
      if (disposed || typeof render !== 'function') return null;
      return Object.freeze({
        createWorldTodayPlan,
        watchHomePlan,
        todayKey,
        // names(id): 단위 → 이름(홈 게임 줄이 맡은 단위의 이름 — world-today.mjs gameWhy). 셸 이름표(능력 이름)보다 먼저 쓴다.
        say: (why, language = lang(), names = null) =>
          render(why, { lang: language, label: typeof names === 'function' ? id => names(id) ?? label(id) : label }),
        // 내 위치 새 판(4-4a) — 홈과 같은 판 셋 · 같은 홈 코치로 그린다(셸 world-learning-ui.mjs openPosition).
        position: positionPlanner,
        // 이번 주 계획 새 판(4-4b) — 홈과 같은 홈 코치 · 내 위치와 같은 묶음 만남으로 짓는다(셸 world-learning-ui.mjs weekNext).
        plan: planPlanner,
        // 홈의 게임 목록(4-6e-1 — world-home-games.mjs). 홈 세 줄은 world-today.mjs가 같은 함수로 짓는다. 셸은 이 모듈을 직접 부르지 않는다.
        games: homeGames,
        // 게임 판 끝을 듣는다(§25-3 불변식 나 — 셸이 판 끝 수를 올리고 홈 · 열린 이번 주 계획 판을 다시 그린다). 앱의 입구 감싸개(app-shell.mjs
        // lazyAtlasNext)는 메서드를 이름으로 옮기므로 셸은 이 플래너로 건다. 돌려준 함수로 끊는다.
        gameEnds: fn => listenGameEnds(fn),
        // 길 표와 기록이 바뀐 셈(4-6e-2 — §25-3 불변식 다). 셸은 문서마다 길 표 한 벌을 짓고, 이 셈을 그 열쇠에 넣는다.
        createRoutes,
        writes: writes.count,
      });
    },
    // 30일째 문장의 돌아보기 읽기(4-4c 둘째 묶음 — 단계4_계획 §21-22). 그 코치를 연 판이 올리는 길이면 그 판의 동의 판과 묻는 함수를 준다.
    // 묻기는 그 판의 나르개(계정 감싸개를 지난다 — 계정이 바뀌면 답을 받은 뒤 던진다)로 한다. 손님 · 기기 길 · 이 입구가 연 코치가 아님 ·
    // 판을 다시 정해 닫은 코치 · 나르개에 읽기가 없으면 null(문장 없이 그린다).
    lookbackOf(made) {
      const plan = alive(made) ? plans.get(made) : null;
      if (disposed || plan?.path !== 'upload' || typeof plan.transport?.lookback !== 'function') return null;
      return Object.freeze({ revision: plan.revision, ask: offset => plan.transport.lookback(offset) });
    },
    // 예상 급수의 근거 읽기(4-4d — 단계4_계획 §21-23의 2). lookbackOf와 같은 규칙으로 그 판의 동의 판과 묻는 함수를 준다(묻는 값 game · days는
    // 상자가 넘긴다). 손님 · 기기 길 · 이 입구가 연 코치가 아님 · 닫은 코치 · 나르개에 읽기가 없으면 null(근거 수 없이 「확인 중」).
    firstAnswersOf(made) {
      const plan = alive(made) ? plans.get(made) : null;
      if (disposed || plan?.path !== 'upload' || typeof plan.transport?.firstAnswers !== 'function') return null;
      return Object.freeze({ revision: plan.revision, ask: query => plan.transport.firstAnswers(query) });
    },
    // 판 응답 읽기(4-5 — 단계4_계획 §22-5). 그 코치를 연 판이 올리는 길이면 서버를 읽어 코치에 넘기고(코치가 그 값을 호스트가 사는 동안 든다),
    // 코치의 목록({ complete, rows })을 준다. 손님 · 기기 길은 서버를 읽지 않고 코치의 목록이다. 못 읽으면 앞 값 그대로이고 계기(load)에
    // 남긴다. 이 입구가 연 코치가 아니거나 판을 다시 정해 닫은 코치 · 닫힌 코치면 null.
    async readResponses(made) {
      const plan = alive(made) ? plans.get(made) : null;
      if (disposed || !plan || typeof made.responses !== 'function') return null;
      // 읽기를 시작한 때의 판 — 기다리는 사이 판을 다시 정했으면(다른 읽기가 받은 409 · 403 포함) 앞 판의 목록을 주지 않는다. 코치의 살아
      // 있음은 연 세대로 읽고(alive — 뿌리 바), 같은 차례에 끝난 앞 읽기는 이 번호로도 거른다(4-5 코드 다시 검수 GA6).
      const at = generation;
      let server = null;
      if (plan.path === 'upload' && typeof plan.transport?.responses === 'function') {
        try {
          server = await plan.transport.responses();
        } catch (error) {
          const code = failCode(error);
          note('load', { ok: false, code: (code.startsWith('RESPONSES_') ? code : `RESPONSES_${code}`).slice(0, 40) });
          // 판 울타리 · 동의 꺼짐(409 REVISION_CONFLICT · 403 LEARNING_DISABLED)은 판이 바뀐 것이다 — 판을 다시 정하고(코치를 닫는다) 앞 판의
          // 목록을 주지 않는다(4-5 코드 검수 — 다른 기기에서 비운 판의 응답이 「내 계정」 · 연습 길이에 남던 것). 그 밖의 실패는 앞 값 그대로다.
          if (planFenced(error)) {
            // 판 알림(보기의 문 — 설계 검토 F2): 알림의 판으로 가장 새 판을 올리고 물린 판 · 길을 적는다.
            heardNotice(noticeOf(error, plan));
            if (alive(made) && at === generation && plans.get(made) === plan) retire('account');
            return null;
          }
        }
      }
      if (!alive(made) || at !== generation) return null;
      try {
        return made.responses(server == null ? {} : { server });
      } catch {
        return null;
      }
    },
    // 이 기기의 판 기록(4-4b — 단계4_계획 §21-6 가): 그 코치의 저장소 이름으로 연다. 이 입구가 연 코치가 아니거나 엔진을 못 받았으면 null —
    // 계획이 이번 주에 한 판을 세지 못할 뿐이다. 저장소가 없는 입구(storage null — 시험)도 null.
    planLog(made) {
      return planLogOf(made);
    },
    // 면에 null을 준 뒤 코치가 열릴 수 있을 때(판이 풀림 · null 뒤 코치를 줌) 부를 함수 — 생활 · 홈이 다시 묻는다(§19-3 7 — 까닭을 세지 않는다,
    // 계정 · 손님 모두). retired(코치 → 다시 정함)의 짝이다. 돌려준 함수로 끊는다.
    reopened(fn) {
      if (typeof fn !== 'function' || disposed) return () => {};
      reopeners.add(fn);
      return () => reopeners.delete(fn);
    },
    // 판을 다시 정해 그 코치를 닫을 때 부를 함수(연습 화면이 안내 한 줄과 함께 닫히게). 돌려준 함수로 끊는다.
    retired(made, fn) {
      if (!made || typeof fn !== 'function' || disposed) return () => {};
      // 이미 판을 다시 정해 닫은 코치 — 곧바로(다음 차례에) 알린다. 닫히기 직전에 그 코치를 받은 면이 닫힌 코치를 붙들고 남지 않게(C2).
      if (gone.has(made)) {
        const reason = gone.get(made);
        let live = true;
        queueMicrotask(() => {
          if (!live || disposed) return;
          try {
            fn({ reason });
          } catch {
            // 화면의 정리는 다른 화면의 알림을 막지 않는다
          }
        });
        return () => {
          live = false;
        };
      }
      if (!watchers.has(made)) watchers.set(made, new Set());
      watchers.get(made).add(fn);
      return () => watchers.get(made)?.delete(fn);
    },
    // 손님 → 계정 옮기기 물음(§18-5-3 — 셸의 기기 기록 물음이 부른다). 올리는 길의 계정만 — 계정 코치가 손님 저장소를 옆으로 열어 옮길 수를
    // 센다. 손님 저장소가 없으면 계정 코치를 열지 않는다 — 입장마다 지도 · 저장소 · 첫 받기를 열지 않게.
    //   watermarks: { others, all } — 물음의 기준 시각(남이 다녀간 때 · 자기 결정까지).
    // 돌려줌: null — 손님 기록을 올리지 않는 계정이다(기기 길 · 길을 받지 않은 셸 — 학습 줄 없이 묻는다) · { failed: true } — 판 · 엔진 · 저장소를
    //   못 열었다(학습 줄 없이 묻고 기준을 올리지 않는다) · { attempts, events, life, move(), keep(), note(mark), close() } — attempts는 짧은
    //   진단 · 연습의 첫 답 수, life는 생활 경험의 { attempts, events }(물음의 생활 줄이 센다 — 넘친 #8), events는 옮길 사건 전체. move()는
    //   { ok, … }다.
    async guestMove({ watermarks = {} } = {}) {
      if (!account || disposed) return null;
      let aside = null;
      // 기다리는 사이 입구가 닫혔으면 null, 판을 다시 정했으면 「못 셈」이다 — 기다림마다 손으로 적던 검사를 감싸개(hold) 하나로 모았다(설계
      // 검토 F7 · F8). 닫힌 입구 · 은퇴한 코치로 셈을 정하지 않고(5-3 ② 셋째 검수 C1), 손님 저장소 목록을 묻는 사이에도 0건으로 정하지 않는다 —
      // 「두기」가 기준 시각을 올려 그사이 쌓인 손님 기록이 다음 물음에서 빠졌다(넷째 · 다섯째 · 여섯째 검수 GA2). 옆으로 연 손님 저장소는 닫고
      // 돌려준다.
      try {
        const now = await hold(planNow());
        if (!now) return { failed: true }; // 판을 못 정했다(기다리는 사이 판이 거듭 바뀜) — 「못 셈」
        const { plan, at } = now;
        // 계정을 못 읽은 채 표지로 연 판(올리는 길 · 기기 길) — 판을 확인하지 못해 세지 않는다(「못 셈」 — 기준 시각을 올리지 않는다). 길을 가르기
        // 전에 본다(끝 판 둘째 C).
        if (plan.unread) return { failed: true };
        // 손님 기록을 올리지 않는 계정(기기 길 · 길 없음)은 null, 판을 못 정한 것은 「못 셈」 — 「두기」가 결정의 기준 시각을 올려 손님 기록을 빼지
        // 않게(끝 판 B1).
        if (plan.path !== 'upload') return plan.path === 'unavailable' && !SETTLED.has(plan.code) ? { failed: true } : null;
        const { engine } = await hold(entry());
        if (typeof engine?.storeName === 'function' && !(await hold(storeMaybe(engine.storeName({})), at))) return NOTHING_TO_MOVE();
        const made = await hold(coachFor(plan, MOVE_BANKS, 'world-practice', at));
        if (!made) return { failed: true };
        aside = await hold(made.guestRecords({ create: false }), at, opened => opened?.close());
        if (!aside) return NOTHING_TO_MOVE();
        const found = await hold(aside.plan(watermarks), at);
        const life = lifeShare(found.current);
        const held = aside;
        return {
          attempts: firstAnswers(found.current) - life.attempts,
          events: found.current.length,
          life,
          // 손님 저장소에 남은 옛 꼴 사건은 올리지 않는다 — 빈 답이면 엔진이 옮김 표지만 넘긴다.
          move: () => held.move({ watermarks, postLegacy: async () => ({ ok: true, ids: [] }) }),
          keep: () => held.keep(),
          note: mark => held.note(mark),
          close: () => held.close(),
        };
      } catch (error) {
        aside?.close();
        return error === CLOSED || disposed ? null : { failed: true };
      }
    },
    // 로그아웃 표지(§18-5-3 — 되는 만큼만): 이미 연 계정 코치가 있을 때만, 손님 저장소가 있을 때만 쓴다. 실패는 계기에만.
    async noteLogout() {
      if (!account || disposed) return false;
      const open = await Promise.all([...coaches.values()]);
      const made = open.find(Boolean);
      if (!made) return false;
      let aside = null;
      try {
        aside = await made.guestRecords({ create: false });
        return aside ? await aside.note('logout') : false;
      } catch {
        return false;
      } finally {
        aside?.close();
      }
    },
    // 계기에 남긴다(생활 판 겉 · 판정 — 4-2). 엔진을 받기 전이면 모아 두었다가 넘긴다.
    note,
    // 계기 요약(수 · 코드 · 시각만) — 엔진을 받기 전이면 모아 둔 것.
    health: () => health?.snapshot?.() ?? { early: early.map(([kind, outcome]) => ({ kind, ...outcome })) },
    dispose() {
      disposed = true;
      generation += 1;
      for (const opening of coaches.values()) void opening.then(made => made?.dispose());
      coaches.clear();
      coachPlans.clear();
      watchers.clear();
      reopeners.clear();
      gameEndListeners.clear();
      gameMissListeners.clear();
    },
  };
}
