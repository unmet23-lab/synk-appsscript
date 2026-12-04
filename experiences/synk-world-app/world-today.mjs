// Atlas 새 길의 WORLD 홈(재설계 단계 4-3 — docs/_ops/qa/atlas-redesign-20261110/단계4_계획.md §20). 셸은 이 파일을 부르지 않는다 —
// 입구(world-atlas-next.mjs)가 정적으로 받아 홈 플래너로 넘기고, 셸은 입구를 동적 import로 부른다. 그래서
// 첫 화면 · 계정 묶음 · 생활 단독 묶음에는 실리지 않는다(설계 주인 11-15 · 설계 검토 H19).
// 홈의 추천은 드라마 「오늘」 한 장과 같은 세 줄(복습 again · 오늘 공부 new · 점검 check)이다. 엔진의 plan()이 낸 차례를 바꾸지 않고
// 활동마다 칸 하나를 정해, 칸마다 맨 앞 활동 하나만 줄로 세운다(§20-2). 줄의 글은 그 활동의 기록에서만 나온다(설계 주인 판단 3).
// 4-3에서 넘기는 활동은 다섯이다 — 하던 것 · 생활 복습 하나 · 다음 생활 레슨 하나 · 한글 먼저 · 짧은 연습(돌아온 단위가 든 문항만). 4-4b에서
// 시험을 고른 학생의 이번 주 계획(world-plan-next.mjs — 새 칸으로 지음)이 들어온다 — 숙제 연습(오늘 공부 칸)과 짧은 진단(점검 칸)이 활동이
// 되고, 계획은 examPlan에 실린다(§21-6 · §20-7). 4-6e-1에서 게임 셋(바람길 · 리듬 · 환승 — world-home-games.mjs)이 복습 칸에만 다시
// 들어온다(§25-1) — 생활 복습과 짧은 연습이 싣지 않은 돌아온 단위마다 문항 하나다. 오늘 공부 칸에는 자유 게임 줄을 세우지 않는다.
import { LESSONS, PACKS } from './life-content.mjs';
import {
  answersOf,
  buildWorldLearningCandidates,
  lifeLessonCandidate,
  lifeReviewCandidate,
  resumeCandidates,
  withAnswers,
  worldLearningSettings,
} from './world-account.bundle.mjs';
import { homeGames, routeKeys, todayRoute } from './world-home-games.mjs';
import { servableItems } from './world-position-next.mjs';
// ↑ world-learning-plan.mjs의 것을 셸과 같은 주소의 계정 묶음에서 받는다 — 그 원천은 묶음 안에만 있고 따로 나가지 않는다(서버 · 공개 빌드).
//   묶음은 tools/build-world-account.mjs가 짓고 CI가 낡은 묶음을 잡는다.

export const TODAY_KINDS = Object.freeze(['again', 'new', 'check']);
export const LIFE_REVIEW_ID = 'world.review.life';
const HANGUL_ID = 'world.play.hangul';
const PRACTICE_SUPPORTS = Object.freeze(['choose', 'step', 'independent']);
const DAY_START_HOUR = 4; // 엔진과 같은 하루(기기 현지 새벽 4시 경계)
// 조건에 걸려 줄이 하나도 없을 때의 이유 — 지금 판(Core · atlas/vellum.js activity.none)과 같은 문장이다. 화면이 tMessage로 화면 언어로 바꾼다.
const NO_FIT = '지금 조건에 맞는 활동이 없어요. 시간이나 소리 설정을 바꿔 볼 수 있어요.';
// 걸린 까닭이 소리가 아니라 도움 방식이면 그 문장이다(지금 판 msg.conditionsReason과 같은 글 — 화면이 화면 언어로 바꾼다). 설정으로 풀 수 없는
// 까닭(손님에게 닫힌 한글 만나기 — activity.unavailable)뿐이면 설정을 바꾸라고 하지 않는다 — 두 설정을 바꿔도 풀리지 않았다(5-3 ② l 검수 GV1).
const NO_FIT_SUPPORT = '지금 조건에 맞는 활동이 없어요. 시간이나 도움 방식을 바꿀 수 있어요.';
const noFitOf = causes =>
  causes.has('audio.unavailable') ? NO_FIT : causes.has('support.mismatch') ? NO_FIT_SUPPORT : causes.has('time.limit') ? NO_FIT : '';

const quiet = fn => {
  try {
    return fn();
  } catch {
    return null;
  }
};

// 학습일 열쇠 — 차례 표시(§20-8)를 비우는 때. 기기 현지 새벽 4시가 경계다. 다시 그리는 때(nextDayStart)와 같은 달력 현지 시각으로 센다 —
// 4시간을 빼서 세면 서머타임이 바뀌는 날 열쇠가 현지 5시(봄)나 3시(가을)에 바뀌어 다시 그리는 때와 어긋난다(엔진급 끝 판 B5).
export function todayKey(now = Date.now()) {
  const at = new Date(now);
  if (at.getHours() < DAY_START_HOUR) at.setDate(at.getDate() - 1);
  return `${at.getFullYear()}-${at.getMonth() + 1}-${at.getDate()}`;
}
// 다음 학습일이 시작되는 때(다시 그리는 때, 설계 검토 H22).
export function nextDayStart(now = Date.now()) {
  const at = new Date(now);
  at.setHours(DAY_START_HOUR, 0, 0, 0);
  if (at.getTime() <= now) at.setDate(at.getDate() + 1);
  return at.getTime();
}

// Core recommendActivities의 거름과 같다(atlas/learning.js — 열 수 없음 · 정한 시간보다 김 · 소리를 끈 날 소리가 듦 · 도움 방식이 맞지 않음).
// 걸린 활동은 사실 locked로 넘긴다(§20-6 사실 표 · 설계 검토 H15).
function blockedBy(candidate, settings) {
  if (candidate.available === false) return 'activity.unavailable';
  if (settings.minutes != null && candidate.minutes > settings.minutes) return 'time.limit';
  if (settings.audioAvailable === false && candidate.audioRequired) return 'audio.unavailable';
  if (
    settings.support &&
    settings.support !== 'choose' &&
    Array.isArray(candidate.supports) &&
    !candidate.supports.includes(settings.support)
  )
    return 'support.mismatch';
  return null;
}

// 제품의 목표 이름 → 두뇌의 목표({ kind } · 「더 배우고 싶어요」는 { kind: 'interest', topic }). 설정 목표와 겹치는 것만 센다.
const goalsOf = (candidate, settings) =>
  (candidate.goals ?? []).flatMap(goal =>
    goal.startsWith('interest.')
      ? [{ kind: 'interest', topic: goal.slice('interest.'.length) }]
      : settings.goals.includes(goal)
        ? [{ kind: goal }]
        : [],
  );

const itemsOf = targets =>
  (targets ?? [])
    .filter(target => typeof target?.itemKey === 'string')
    .map(target => ({ itemKey: target.itemKey }));

function activity(kind, open, facts, candidates, settings, role = null) {
  const blocked = blockedBy(open, settings);
  return {
    kind,
    open,
    blocked,
    plan: blocked
      ? { id: open.id, candidates: [], facts: { locked: true } }
      : { id: open.id, candidates, facts },
    // 이번 주 계획이 넘긴 활동(4-4b) — homework(숙제 연습) · check(점검 칸의 짧은 진단).
    ...(role ? { role } : {}),
    // 잠근 활동은 풀었을 때의 몫을 함께 든다(A10) — 숙제 연습만이 아니다. 풀어도 줄이 서지 않는 생활 복습 · 짧은 연습 · 게임도 조건에 걸린 날로
    // 세지 않는다(5-3 ② 넷째 검수 GE2).
    ...(blocked ? { unlocked: { id: open.id, candidates, facts } } : {}),
  };
}

// 생활 판정(lifeDue) → 생활 복습 사실(§20-6의 5). ①(soon)이 있으면 missed, 없고 ②(first)가 있으면 bridge. 단위는 lifeDue 차례에서
// 이름이 될 단위가 있는 첫 ①(없으면 첫 ②)이고, 생활 단위가 없는 ①뿐이면 단위 없이 넘긴다(이름 없는 문장 — 설계 주인 11-15 조건 2).
// 단위는 빈 글 · 빈칸뿐인 글이 아닌 것만 센다 — ②도 첫 항목 하나만 보지 않고 단위가 있는 첫 항목을 고른다(5-3 ② m 검수 W1).
export function reviewFact(items = []) {
  const named = list => list.find(item => typeof item?.unit === 'string' && item.unit.trim() !== '');
  const missed = items.filter(item => item?.why === 'soon');
  if (missed.length) {
    const unit = named(missed);
    return { kind: 'missed', ...(unit ? { unit: unit.unit } : {}) };
  }
  const bridge = items.filter(item => item?.why === 'first');
  if (!bridge.length) return null;
  const unit = named(bridge);
  return { kind: 'bridge', ...(unit ? { unit: unit.unit } : {}) };
}

// 짧은 연습의 어림 시간(분) — 실제 판은 그 항목의 문항(items — 아래 practiceSessionItems)에서 분량만큼 내고, 문항이 모자라면 그 수에서 끝난다.
// 분량 상한으로만 세면 6문항으로 끝날 듣기 판을 7문항의 시간(6분)으로 잡아 5분을 고른 학생의 숙제 · 복습 줄을 잠갔다(5-3 ② 다섯째 검수 E2).
// 그 항목의 문항이 없으면(풀을 모름 · 앞 공개판 셸 짝에서 시험 급수로 거른 풀 밖의 항목에 걸린 숙제) 분량으로 센다. 0으로 세면 6분 걸릴 판을
// 2분으로 보였다(5-3 ② 여섯째 검수 F1).
// 오늘 낼 수 있는가의 표(can — servableTable)가 있으면 그 문항 가운데 두뇌가 오늘 낼 수 있는 것만 센다. 풀 수로만 세면 하루 새 단위 한도로
// 여섯 문항만 낼 수 있는 날에도 7문항의 시간으로 잡아 줄을 잠갔다(j 검수 H122). 표에 없는 문항은 낼 수 있는 것으로 센다(모르면 막지 않는다).
// 같은 문항 열쇠는 한 번만 센다 — 풀에 겹쳐 든 문항을 두 번 세면 3문항으로 끝날 판을 6문항의 시간으로 잡아 줄을 잠갔다(5-3 ② m 검수 W3 ·
// GN1 · GW1). 분량으로 세는 것은 그 항목의 문항이 없을 때뿐이다 — 문항은 있는데 오늘 모두 막혔으면 최소치다. 낼 수 있는 수가 0일 때 분량으로
// 세면 막힌 활동이 분량 전체의 시간으로 부풀었다(m 검수 W2).
function practiceMinutes(items, length, listening, can = null) {
  const open = can instanceof Map ? items.filter(item => can.get(item?.itemKey) !== false) : items;
  const count = new Set(open.map(item => item?.itemKey ?? item)).size;
  return Math.max(2, Math.ceil((items.length > 0 ? Math.min(length, count) : length) * (listening ? 0.8 : 0.5)));
}

// 실제 짧은 연습 판이 받는 그 능력의 문항 — 셸(runPracticeNext)은 짧은 연습 풀 전체(학생의 시험으로 거르기 전)에서 능력으로 골라 판에 넘기고,
// 길 표가 그 풀을 싣는다(routes.pools.practice). 홈의 급수 풀(셸 practiceFor)로 세면 급수 풀에 6문항 · 전체 풀에 7문항인 듣기 능력(분량 7)의 판을
// 5분(6 × 0.8)으로 잡아, 실제로 6분(7 × 0.8)인 판의 줄을 5분을 고른 학생에게 세웠다(k 검수 R124 · 설계 주인 12-01 0시 30분). 길 표가 없는 앞
// 공개판 셸 짝은 그 셸의 규칙 그대로 급수 풀에서 고른다.
export function practiceSessionItems(pool, routes, skillId) {
  const all = Array.isArray(routes?.pools?.practice) ? routes.pools.practice : Array.isArray(pool) ? pool : [];
  return all.filter(item => item?.skillId === skillId);
}

// 오늘 낼 수 있는가의 표 하나 — 짧은 연습 줄의 대표 · 어림 시간과 숙제 줄의 어림 시간이 함께 읽는다(j 설계 검토 B). 자리마다 따로 물어 빠진
// 자리가 생겼다. 줄이 서는 능력(돌아온 단위가 든 문항의 능력)과 숙제 능력의 문항을 한 번에 묻는다 — 급수 풀 문항은 복습 줄의 대표 고르기가 읽고,
// 실제 판이 받는 풀(길 표의 짧은 연습 풀 전체 — practiceSessionItems)의 문항은 어림 시간이 읽는다. 둘을 함께 묻는다(설계 주인 12-01 0시 30분).
// 숙제 능력은 그 길이 볼 문항 열쇠 전부(길 표의 routeKeys — 처음 보는 짧은 연습 문항과 게임 문항, 돌아온 단위가 든 것 포함)도 더해 묻는다.
// 계획 공급 · 「이 항목 연습하기」와 같은 함수다. 급수로 거른 풀만 물으면 그 밖의 숙제 짧은 연습 문항을 낼 수 있다고 보아, 모두 막힌 날에도 짧은
// 연습을 골라 줄이 서지 않았다(k 검수 J149 · 설계 주인 11-30 22시 10분). 풀을 모르면 빈 풀로 친다. 묻지 못했거나 물을 문항이 없으면 null(모름)이다.
function servableTable({ pool, dueUnits, itemUnits, servable, homework = null, routes = null, reader = null }) {
  if (typeof servable !== 'function') return null;
  const items = Array.isArray(pool) ? pool : [];
  const asked = (Array.isArray(homework) ? homework : []).map(row => row?.skillId).filter(id => typeof id === 'string');
  const skills = new Set(asked);
  if (dueUnits?.size && typeof itemUnits === 'function')
    for (const item of items)
      if (
        typeof item?.itemKey === 'string' &&
        typeof item.skillId === 'string' &&
        (quiet(() => itemUnits(item.itemKey)) ?? []).some(row => dueUnits.has(row?.unit))
      )
        skills.add(item.skillId);
  const session = Array.isArray(routes?.pools?.practice) ? routes.pools.practice : [];
  const keys = new Set(
    [...items, ...session].filter(item => typeof item?.itemKey === 'string' && skills.has(item.skillId)).map(item => item.itemKey),
  );
  const routeOf = reader; // 길 표의 읽개 — todayActivities가 한 번 받아 넘긴다
  if (typeof routeOf === 'function') for (const skillId of asked) for (const key of routeKeys(quiet(() => routeOf(skillId)))) keys.add(key);
  if (!keys.size) return null;
  const can = quiet(() => servable([...keys]));
  return can instanceof Map ? can : null;
}

// 짧은 연습 — 항목(skillId)마다 하나. 그 항목에서 돌아온 단위마다 문항 하나만 후보다(§20-2). 두뇌는 할 것의 수를 문항으로 세고 새 문항까지
// 세므로, 문항을 모두 넘기면 돌아온 단위가 하나뿐인 큰 짧은 연습이 돌아온 표현이 여럿인 생활 복습을 앞지른다(설계 검토 H14 넷째 장면). TOPIK
// 문항은 단위를 여럿이 나눠 가져 돌아온 단위가 든 문항만 추려도 수가 커진다 — 그래서 단위마다 하나다. 그러면 할 것의 수가 돌아온 단위의 수가
// 되어 생활 복습(lifeDue ③ — 단위마다 복습 하나)과 같은 셈이다. 연습 화면이 실제로 내는 문항은 연습 코치가 고른다. 소리를 끈 날 듣기 짧은 연습은
// 빼지 않고 잠근다(activity → blockedBy의 소리 거름 — 사실 locked). 빼면 듣기 연습에만 돌아온 단위가 있는 날이 조건에 걸린 날(blocked)이 아니라
// 다 한 날로 보인다(엔진급 끝 판 B1).
// 대표 문항은 두뇌가 지금 낼 수 있는 문항부터(servable — 문항마다 계획을 한 번에 묻는다, world-position-next.mjs servableItems), 그다음 기억이
// 없는 단위(knownUnits — 홈 코치 summary().units에 없는 단위)가 적은 문항부터 고른다. 같은 수끼리는 풀 차례다. 두뇌는 하루 새 단위 한도를 오늘
// 아직 낸 적 없는 단위로 센다(packages/atlas select/choose.mjs blockedOf의 brandNew). 기억만 보면 오늘 이미 내고 건너뛴 단위도 새 단위로 세어,
// 한도를 채운 날 낼 수 있는 문항 대신 막힌 문항을 대표로 넘겨 그 줄이 사라졌다(5-3 ② 여덟째 검수 GC4). 돌아온 단위 G311의 대표로 새 단위 G402도
// 든 문항을 고르면 한도를 채운 날 줄이 사라졌고(여섯째 검수 GF1), 하루 새 단위를 19개 쓴 날 새 단위가 둘 든 문항을 골라도 그랬다(일곱째 검수
// GG1). 낼 수 있는지 모르면 기억 수로, 기억도 모르면 풀 차례다.
// 문항 하나는 돌아온 단위 하나의 대표다. 두 단위가 든 문항 하나가 두 단위를 함께 맡으면 두 단위가 돌아온 능력의 할 것이 하나로 세어져, 한 단위만
// 돌아온 능력과 같아졌다(여덟째 검수 GH3). 대표는 항목마다 위의 문항 차례로 문항을 하나씩 넣어 정한다(설계 주인 11-30). 넣는 문항은 아직 아무도
// 맡지 않은 돌아온 단위가 있으면 그 문항의 단위 차례로 첫 단위를 맡는다. 없으면 앞에 넣은 문항이 맡은 단위를 그 문항의 다른 돌아온 단위로 옮겨
// 자리를 낸다. 옮기는 문항도 같은 셈으로 자리를 찾는다(늘림 길). 그래도 자리가 없으면 그 문항을 넣지 않는다. 앞에 넣은 문항은 맡은 단위만 바뀌고
// 빠지지 않는다. 그래서 대표 수가 가장 많고, 낼 수 있는 대표 수는 낼 수 있는 문항만으로 얻는 가장 많은 수다. 남은 단위가 하나뿐인 문항부터 맡기던
// 두 번 훑기에서는 막힌 문항이 낼 수 있는 문항보다 먼저 단위를 가져가, 낼 수 있는 문항이 빠지고 그 항목의 줄이 사라졌다(i 검수 GH170). 빈 단위만
// 차례대로 맡기면 대표 셋이 될 판이 둘에 그쳤다(i 검수 GH173). 후보는 넣은 문항을 위의 문항 차례로 둔다.
function practiceActivities({ pool, dueUnits, itemUnits, settings, labels, length, knownUnits = null, can = null, routes = null }) {
  if (!Array.isArray(pool) || !dueUnits?.size || typeof itemUnits !== 'function') return [];
  const unitsAt = new Map();
  const unitsOf = item => {
    if (!unitsAt.has(item)) unitsAt.set(item, (quiet(() => itemUnits(item.itemKey)) ?? []).map(row => row?.unit));
    return unitsAt.get(item);
  };
  // 같은 능력 · 같은 문항 열쇠는 한 항목이다 — 풀에 겹쳐 든 항목이 돌아온 단위를 하나씩 맡아 같은 문항이 복습 후보에 두 번 들었다(l 검수 GM1).
  const keyed = new Set();
  const rows = pool.filter(item => {
    if (typeof item?.itemKey !== 'string' || typeof item.skillId !== 'string') return false;
    const key = `${item.skillId}\n${item.itemKey}`;
    if (keyed.has(key)) return false;
    if (!unitsOf(item).some(unit => dueUnits.has(unit))) return false;
    keyed.add(key);
    return true;
  });
  const held = item => (can instanceof Map && can.get(item.itemKey) === false ? 1 : 0);
  const unknownOf = item => (knownUnits instanceof Set ? unitsOf(item).filter(unit => !knownUnits.has(unit)).length : 0);
  const order = rows
    .map((item, at) => ({ item, at, held: held(item), unknown: unknownOf(item) }))
    .sort((a, b) => a.held - b.held || a.unknown - b.unknown || a.at - b.at)
    .map(row => row.item);
  // 문항(item)을 넣는다. owner는 그 항목의 돌아온 단위 → 그 단위를 맡은 문항이다. 자리를 내면 true이고, 못 내면 false이며 owner는 그대로다.
  // seen은 이번 넣기에서 이미 옮겨 보려 한 단위다. 같은 단위를 두 번 보지 않는다.
  const seat = (item, owner, seen) => {
    const due = unitsOf(item).filter(unit => dueUnits.has(unit));
    const free = due.filter(unit => !owner.has(unit));
    if (free.length) {
      owner.set(free[0], item);
      return true;
    }
    for (const unit of due) {
      if (seen.has(unit)) continue;
      seen.add(unit);
      if (seat(owner.get(unit), owner, seen)) {
        owner.set(unit, item);
        return true;
      }
    }
    return false;
  };
  const owners = new Map(); // 항목 → (돌아온 단위 → 그 단위를 맡은 문항)
  for (const item of order) {
    if (!owners.has(item.skillId)) owners.set(item.skillId, new Map());
    seat(item, owners.get(item.skillId), new Set());
  }
  return [...owners]
    .filter(([, owner]) => owner.size)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([skillId, owner]) => {
      const seated = new Set(owner.values());
      const items = order.filter(item => seated.has(item));
      const listening = skillId.split('.')[1] === 'listening';
      const open = {
        id: `world.practice.${skillId}`,
        label: practiceLabel(skillId, listening, labels),
        route: 'practice',
        skillId,
        minutes: practiceMinutes(practiceSessionItems(pool, routes, skillId), length, listening, can),
        minutesEstimated: true,
        supports: [...PRACTICE_SUPPORTS],
        audioRequired: listening,
        modality: listening ? 'listening' : 'reading',
        targets: [],
      };
      return activity('again', open, {}, items.map(item => ({ itemKey: item.itemKey })), settings);
    });
}

// 짧은 연습 줄의 제목 — 능력 이름을 모르면(labels를 받지 않음 · 이름 없음) 이름 없이 쓴다. 내부 능력 id(ko.reading.content)를 제목에 넣던
// 것(5-3 ② 여덟째 검수 GH5). 숙제 연습 줄도 같다.
function practiceLabel(skillId, listening, labels) {
  const name = quiet(() => labels?.(skillId));
  const kind = `${listening ? '듣기' : '읽기'} 짧은 연습`;
  return typeof name === 'string' && name ? `${kind} · ${name}` : kind;
}

// 게임(4-6e-1 — §25-1). 복습 칸에만 선다 — 게임마다 활동 하나(kind again)이고, 후보는 돌아온 단위마다 그 게임의 문항 하나다(짧은 연습과
// 같은 줄이기). 돌아온 단위 하나는 한 활동만 센다 — 맡는 차례는 생활 복습 · 짧은 연습 · 게임이다. 그래서 그날 생활 복습 후보 문항의 단위
// (taken.life — lifeReviewCandidate의 targets, 생활 은행 전체가 아니다)와 그 학생의 짧은 연습 풀에 든 단위(taken.practice)는 게임 후보에 넣지
// 않는다. 같은 단위를 두 활동이 함께 세면 그 단위의 복습을 두 줄이 다툰다. 목표는 넘기지 않는다 — 게임 후보는 exam · listening · travel 같은
// 목표를 실어, 넘기면 맞춘 목표 수가 할 것의 수보다 먼저 갈라 목표가 없는 생활 복습을 앞지른다. 맡을 단위가 없는 게임은 활동을 넘기지 않는다.
// 소리를 끈 날은 짧은 연습처럼 잠근다(blockedBy의 소리 거름). 게임 사이에서도 돌아온 단위 하나는 한 활동만 맡는다 — 같은 걸음 안에서는 목록
// 차례(바람길 · 리듬 · 환승)로 앞 게임이 맡는다. 두뇌는 문항의 모든 단위로 이유를 지으므로, 다른 활동(생활 복습 · 짧은 연습 · 다른 게임)이 맡은
// 돌아온 단위를 함께 실은 문항보다 그런 단위가 없는 문항을 먼저 고른다(두 번 훑기). 같은 게임이 이 앞에서 맡은 단위는 다른 활동 몫이 아니다 —
// 짧은 연습처럼 그 단위를 함께 실은 문항도 첫 훑기에서 고른다. 그런 문항이 없는 단위만 다른 활동 몫을 함께 실은 문항으로 맡는다 — 그 문항도 그
// 단위를 실제로 낸다. 활동은 맡은 단위(assigned — 맡은 차례대로 { unit, label, ready }, label은 코치 itemUnits의 이름, ready는 첫 걸음의 낼 수
// 있는 문항에서 맡았는가)를 함께 든다. 줄의 이유는 이것으로 짓는다(gameWhy).
// 단위는 두 걸음으로 맡긴다(설계 주인 11-30 (나)). 첫 걸음에는 모든 게임의 낼 수 있는 문항이 단위를 맡는다(servable — 짧은 연습과 같은 물음).
// 둘째 걸음에는 막힌 문항(servable이 거짓)이 아직 아무도 맡지 않은 단위만 맡는다. 두 걸음 모두 게임은 목록 차례이고, 게임 안에서는 문항 차례로
// 두 번 훑는다. 둘째 걸음의 다른 활동 몫에는 다른 게임이 두 걸음에서 맡은 단위가 모두 든다. 낼 수 있는지 묻지 못한 게임은 문항 모두가 첫 걸음이다.
// 낼 수 있는 문항을 먼저 보지 않으면 하루 새 단위 한도를 채운 날 막힌 문항이 그 단위를 맡아, 엔진이 낼 것 없음으로 보고 그 게임의 복습 줄이
// 사라졌다(GC4와 같은 종류 — 아홉째 검수 준비의 같은 종류 훑기). 게임마다 따로 먼저 보면 앞 게임의 막힌 문항이 뒤 게임의 낼 수 있는 문항보다
// 먼저 단위를 맡아, 두 게임 줄이 모두 그 단위를 잃었다(i 검수 GH236 · O249). 한 게임 안에서도 다른 활동 몫을 함께 실은 낼 수 있는 문항이 첫
// 훑기에서 밀린 사이 막힌 문항이 그 게임의 단위를 가져갔다(i 검수 GH233). 활동은 목록 차례이고, 후보와 맡은 단위는 맡은 차례다.
function gameActivities({ games, dueUnits, itemUnits, settings, taken, servable = null }) {
  if (!Array.isArray(games) || !dueUnits?.size || typeof itemUnits !== 'function') return [];
  const owned = unit => taken.life.has(unit) || taken.practice.has(unit);
  const boards = []; // 게임마다 { game, steps: [첫 걸음 문항, 둘째 걸음 문항], picked, items, assigned }
  for (const game of games) {
    if (!game?.open || !Array.isArray(game.items)) continue;
    const rows = game.items
      .filter(item => typeof item?.itemKey === 'string')
      .map(item => {
        const units = (quiet(() => itemUnits(item.itemKey)) ?? []).filter(row => dueUnits.has(row?.unit));
        return { itemKey: item.itemKey, due: units.map(row => row.unit), labels: new Map(units.map(row => [row.unit, row.label ?? null])) };
      });
    const can = typeof servable === 'function' ? quiet(() => servable(rows.filter(row => row.due.length).map(row => row.itemKey))) : null;
    const blocked = row => can instanceof Map && can.get(row.itemKey) === false;
    boards.push({ game, steps: [rows.filter(row => !blocked(row)), rows.filter(blocked)], picked: new Set(), items: [], assigned: [] });
  }
  const holder = new Map(); // 돌아온 단위 → 그 단위를 맡은 게임(boards의 칸 — 두 걸음 모두)
  for (const step of [0, 1])
    for (const board of boards)
      for (const pure of [true, false])
        for (const row of board.steps[step]) {
          if (board.picked.has(row.itemKey)) continue;
          if (pure && row.due.some(unit => owned(unit) || (holder.has(unit) && holder.get(unit) !== board))) continue;
          const fresh = row.due.filter(unit => !holder.has(unit) && !owned(unit));
          if (!fresh.length) continue;
          for (const unit of fresh) {
            holder.set(unit, board);
            board.assigned.push(Object.freeze({ unit, label: row.labels.get(unit), ready: step === 0 }));
          }
          board.picked.add(row.itemKey);
          board.items.push({ itemKey: row.itemKey });
        }
  const out = [];
  for (const { game, items, assigned } of boards)
    if (items.length) out.push({ ...activity('again', game.open, {}, items, settings), assigned: Object.freeze(assigned) });
  return out;
}
// 짧은 연습이 쥐는 단위(taken.practice — 게임이 맡지 않는다). 그 학생의 짧은 연습 풀에 든 단위이되, 두뇌가 오늘 낼 수 없는 문항(servable이
// 거짓 — 돌아온 단위가 든 문항만 묻는다, 짧은 연습 줄과 같은 물음)은 단위를 쥐지 않는다. 짧은 연습 문항이 모두 막힌 날에도 그 단위를 짧은
// 연습이 쥐어, 같은 단위를 실은 낼 수 있는 게임 문항이 맡지 못하고 그 단위의 복습 줄이 없었다(아홉째 검수 준비의 같은 종류 훑기 P2 · 설계
// 주인 11-30). 낼 수 있는지 모르면(servable이 없거나 묻지 못함) 전과 같이 풀 전체의 단위다.
function practiceUnits(pool, dueUnits, itemUnits, servable) {
  if (typeof servable !== 'function' || !Array.isArray(pool) || typeof itemUnits !== 'function') return unitsOfItems(pool, itemUnits);
  const due = item => (quiet(() => itemUnits(item.itemKey)) ?? []).some(row => dueUnits?.has(row?.unit));
  const asked = pool.filter(item => typeof item?.itemKey === 'string' && due(item)).map(item => item.itemKey);
  const can = asked.length ? quiet(() => servable(asked)) : null;
  if (!(can instanceof Map)) return unitsOfItems(pool, itemUnits);
  return unitsOfItems(
    pool.filter(item => can.get(item?.itemKey) !== false),
    itemUnits,
  );
}
// 문항들의 단위(Set).
const unitsOfItems = (items, itemUnits) =>
  new Set(
    typeof itemUnits === 'function'
      ? (Array.isArray(items) ? items : []).flatMap(item => // 배열이 아닌 풀은 빈 풀이다(l 검수 GV2)
          typeof item?.itemKey === 'string' ? (quiet(() => itemUnits(item.itemKey)) ?? []).map(row => row?.unit) : [],
        )
      : [],
  );

// 숙제 연습(§21-6 · 검토 D3) — 이번 주 계획의 숙제 항목마다 하나(오늘 공부 칸). 후보는 그 항목의 처음 보는 짧은 연습 문항 가운데 돌아온 단위가
// 든 문항을 뺀 것이다 — 그 단위는 복습 칸의 짧은 연습이 맡는다(다음 레슨과 같은 거름, 20-13). 목표는 숙제 하나 { kind: homework, skill, status? }다 —
// 상태(missed)가 있을 때만 두뇌가 숙제 문장을 짓고, 도움받은 첫 만남만 있는 능력은 목표 수에만 센다. 쓰기 숙제는 짧은 연습이 없어 넘기지 않는다.
// 소리를 끈 날 듣기 숙제는 빼지 않고 잠근다(짧은 연습과 같은 거름 — blockedBy).
// 4-6e-2(§25-3 불변식 다): 숙제 줄은 그 능력의 길로 연다 — routes는 셸이 문서마다 한 벌 지은 길 표(world-home-games.mjs createRoutes)다. 짧은
// 연습 길이면 후보는 그 능력의 처음 보는 짧은 연습 문항(실제 짧은 연습과 같은 판정)이고, 게임 길이면 그 게임의 처음 보는 문항(묶음 만남의 게임 몫)이다.
// 어느 길이든 돌아온 단위가 든 문항은 뺀다 — 그 판정은 길 답이 실은 것 하나다(오늘 갈 길의 free — 설계 주인 11-30 22시 10분). 홈이 따로 다시
// 판정하면 길을 고른 거름과 후보를 고른 거름이 갈렸다(k 검수 J365). 활동 id는 길과 상관없이 world.homework.<능력>이고 줄 규칙도 그대로다(낼 후보가
// 있을 때만 줄 · 소리를 끈 날은 잠근 뒤 풀어서 한 번 더 셈). 그래서 그 길에서 오늘 낼 수 있는 처음 보는 문항이 모두 돌아온 단위에 걸린 날에는 홈
// 숙제 줄이 서지 않고 계획 판 단추만 남는다(25-12의 9).
// 앞 공개판 셸(③ — 길 표를 짓지 않고 week.fresh만 넘긴다)이 캐시에 남아 이 모듈과 짝이 된 문서에서는 그 셸의 규칙 그대로 짧은 연습 풀과 fresh로 짓는다.
// 길 표를 넘기는 셸이 공개되고 캐시가 걷힌 뒤(5-3 뒤) 이 갈래를 걷는다.
const practiceRoute = (pool, fresh) =>
  Array.isArray(pool) && typeof fresh === 'function'
    ? skillId => ({
        route: 'practice',
        practice: pool.filter(
          item => item?.skillId === skillId && typeof item.itemKey === 'string' && quiet(() => fresh(item)) === true,
        ),
      })
    : null;
export const HOMEWORK_PREFIX = 'world.homework.';
function homeworkActivities({ homework, routes, pool, fresh, dueUnits, itemUnits, settings, labels, length, can = null, reader = null }) {
  // 길 표가 있으면 todayActivities가 한 번 받아 넘긴 읽개다 — 받다 던졌으면 없다(숙제 줄만 빠진다).
  const routeOf = typeof routes?.reader === 'function' ? reader : practiceRoute(pool, fresh);
  if (!Array.isArray(homework) || typeof routeOf !== 'function') return [];
  const returned = key =>
    Boolean(dueUnits?.size) &&
    typeof itemUnits === 'function' &&
    (quiet(() => itemUnits(key)) ?? []).some(row => dueUnits.has(row?.unit));
  const out = [];
  for (const row of homework) {
    const skillId = row?.skillId;
    if (typeof skillId !== 'string' || !['listening', 'reading'].includes(row.domain)) continue;
    const listening = row.domain === 'listening';
    const route = quiet(() => routeOf(skillId));
    // 오늘 갈 길은 계획 판 단추 · 「이 항목 연습하기」와 같은 함수다(todayRoute — 두뇌가 오늘 낼 수 있는 짧은 연습 문항이 없으면 오늘 낼 수 있는
    // 문항이 있는 첫 게임, 5-3 ② j 검수 L-2 · 설계 주인 11-30 16시 40분). 길이 없으면 낼 후보가 없어 줄이 서지 않는다 — 막힌 짧은 연습 문항을
    // 후보로 넘기면 두뇌가 하루 한도를 다시 셀 때까지 줄이 섰다. 소리는 여기서 거르지 않는다 — 소리를 끈 날은 활동이 잠근다(blockedBy).
    // 후보는 고른 길의 문항 가운데 돌아온 단위가 들지 않은 것(way.free — 길 답의 판정)이다. 앞 공개판 셸과 짝이 된 갈래(practiceRoute)의 길 답은
    // 그 판정을 싣지 않아 지금처럼 홈이 판정한다.
    const way = todayRoute(route, true, can);
    const game = way?.route === 'game' ? way.game : null;
    const items = !way
      ? []
      : Array.isArray(way.free)
        ? way.free
        : (game ? game.items : (route?.practice ?? [])).filter(item => !returned(item.itemKey));
    const open = game
      ? { ...game.open, id: `${HOMEWORK_PREFIX}${skillId}`, skillId, audioRequired: true, targets: [] }
      : {
          id: `${HOMEWORK_PREFIX}${skillId}`,
          label: practiceLabel(skillId, listening, labels),
          route: 'practice',
          skillId,
          minutes: practiceMinutes(practiceSessionItems(pool, routes, skillId), length, listening, can),
          minutesEstimated: true,
          supports: [...PRACTICE_SUPPORTS],
          audioRequired: listening,
          modality: listening ? 'listening' : 'reading',
          targets: [],
        };
    const goal = { kind: 'homework', skill: skillId, ...(typeof row.status === 'string' ? { status: row.status } : {}) };
    out.push(
      activity('new', open, { goals: [goal] }, items.map(item => ({ itemKey: item.itemKey })), settings, 'homework'),
    );
  }
  return out;
}

// 점검 칸의 짧은 진단(§21-6 · 20-2) — 이번 주 계획에 아직 하지 않은 다시 확인(시작점 포함)이 있고 진단이 낼 문항이 있을 때만이다. 진단은 문항
// 차례를 제품이 정하므로(§21-5) 후보 없이 넘기고, 이유는 두뇌의 설명 사실(host.start · host.recheck)이다. 여는 길은 내 위치의 짧은 진단이다.
const CHECK_OPEN = Object.freeze({
  id: 'world.position.check',
  label: '짧은 진단',
  route: 'position',
  minutes: 5,
  minutesEstimated: true,
  targets: Object.freeze([]),
  goals: Object.freeze(['exam', 'prepare']),
  audioRequired: false,
  modality: 'reading',
});
function checkActivity(week, settings) {
  const plan = week?.examPlan;
  const area = Array.isArray(plan?.areas) ? plan.areas.find(row => row?.area === 'recheck') : null;
  if (!area || !(area.remaining > 0) || week.diagnostic?.ready !== true) return null;
  const start = Array.isArray(plan.notes) && plan.notes.includes('start');
  return activity(
    'check',
    { ...CHECK_OPEN, targets: [], goals: [...CHECK_OPEN.goals] },
    { describe: start ? 'start' : 'recheck', goals: areaGoal(week, 'recheck') },
    [],
    settings,
    'check',
  );
}

// 점검 칸의 시험 형식 · 쓰기 · 말하기(4-4d — §21-23의 3, 설계 주인 11-17 답 3 · 4). 짧은 진단과 같이 후보 없이 넘기고, 이유는 두뇌의 설명
// 사실이다(시험 형식 host.form · 쓰기 host.writing · host.writing.start · 말하기 host.speaking · host.speaking.again). 칸이 있는 설명은
// { key, slots }로 넘기고, 칸의 꼴은 엔진의 칸 표 한 곳이 검사한다(제품은 표를 따로 들지 않는다 — 칸이 틀리면 그 줄의 이유가 비어 줄이 서지
// 않는다). 다음 영역의 목표({ kind: 'plan.area.<영역>' })와 한 가지 고치기의 목표({ kind: 'practiceNeed', id })는 이 넷에만 싣는다 — 오늘 공부 ·
// 복습 칸의 줄은 계획 목표가 있을 때와 없을 때 같다. 시험 형식 줄은 이번 주에 시험 형식 판을 하지 않았을 때만 선다(week.mock.done — 이 기기의
// 판 기록). 시험 형식에는 영역 목표가 없다(지금 판 planTokens와 같다 — 시험 형식은 이번 주 계획의 영역이 아니다).
const areaGoal = (week, area) =>
  week?.examPlan?.next?.area === area ? [{ kind: `plan.area.${area}` }] : [];
// 이번 주 계획에 그 영역의 몫이 남았나(설계 주인 11-17 다시 여쭘의 답 1 — 이레 측정에서 쓰기가 계획을 넘어 매일 서고 말하기 줄이 0번이었다).
// 쓰기 · 말하기 줄은 이 몫이 남았을 때만 넘긴다. 짧은 진단 · 시험 형식과 같은 「이번 주 몫」 규칙이다 — 점검 칸은 이번 주 계획에서 남은 몫을
// 보이는 자리라, 계획을 채운 영역이 날마다 서면 계획이 한 주의 양을 정한다는 원칙이 깨진다. 영역이 계획에 없으면 몫도 없다.
const areaLeft = (week, area) => {
  const row = Array.isArray(week?.examPlan?.areas) ? week.examPlan.areas.find(item => item?.area === area) : null;
  return Boolean(row) && row.remaining > 0;
};
// 보탬을 막는 몫(끝 판 검수 GE1 — 설계 주인 11-17 오후 답). 보탬은 넘길 점검 칸 활동(잠긴 것 포함)이 하나도 없고, 계획이 낸 넷(다시 확인 ·
// 시험 형식 · 쓰기 · 말하기)의 이번 주 남은 몫이 모두 0일 때만 선다. 넷을 고르게 본다. 몫이 남았는데 줄을 지을 수 없는 주(진단이 낼 문항이 없음 ·
// 시험 형식 판의 분을 읽지 못함 · 말하기 항목의 유형을 읽지 못함)에도 보탬은 서지 않는다. 시험 형식은 계획의 영역이 아니라서, 셸이 넘긴 판(week.mock
// — 고르기가 ready일 때만)이 있고 이번 주에 판을 하지 않았으면 몫이 남은 것으로 본다. 쓰기 항은 지금은 결과를 바꾸지 않는다(보탬도 쓰기 값이 있어야
// 서고, 그 값이 있으면 쓰기 몫이 남은 날 쓰기 줄이 넘어간다). 넷을 고르게 보려고 둔다.
// 소리를 끈 주에는 지금 판 계획이 소리가 필요한 영역(말하기 · 듣기)을 그 주의 몫으로 묻지 않는다(world-exam-plan.mjs — notes speaking-audio-off ·
// audio-off, 이미 정한 제품 동작이다). 그래서 소리 때문에 계획에서 빠진 말하기는 남은 몫이 아니고, 그날은 소리 없이 할 수 있는 쓰기 고치기가
// 보탬으로 선다. 「조건에 걸린 날 안내가 가려진다」(해석 1의 근거)는 계획에 몫이 남았는데 플래너가 조건으로 잠근 줄에만 맞는다. 잠긴 줄도 넘긴
// 줄이라 보탬을 막는다. 계획에서 빠진 말하기를 잠긴 줄로 되살리면 계획 화면과 홈이 서로 다른 말을 한다(설계 주인이 되돌리게 한 안 1).
const mockLeft = week => Boolean(week?.mock) && week.mock.done !== true;
const checkLeft = week =>
  areaLeft(week, 'recheck') || mockLeft(week) || areaLeft(week, 'writing') || areaLeft(week, 'speaking');
const MOCK_OPEN = Object.freeze({
  id: 'world.mock',
  label: '시험 형식 연습',
  route: 'mock',
  minutesEstimated: false,
  targets: Object.freeze([]),
  goals: Object.freeze(['exam', 'prepare']),
  modality: 'reading',
});
function mockActivity(week, settings) {
  const mock = week?.mock;
  if (!mock || mock.done === true || !Number.isFinite(mock.minutes)) return null;
  return activity(
    'check',
    {
      ...MOCK_OPEN,
      targets: [],
      goals: [...MOCK_OPEN.goals],
      minutes: mock.minutes,
      audioRequired: mock.audioRequired === true,
    },
    { describe: 'form' },
    [],
    settings,
    'check',
  );
}
function writingActivity(week, settings) {
  const writing = week?.writing;
  if (!writing || typeof writing.routeId !== 'string' || !areaLeft(week, 'writing')) return null;
  return writingLine(week, writing, settings);
}
// 보탬(설계 주인 11-17 다시 여쭘의 답 2) — 점검 칸 넷의 이번 주 몫이 모두 차 넘길 점검 칸 활동이 하나도 없는 날에만 부른다(아래 todayActivities).
// 넘길 줄이 조건에 걸려 잠긴 날과, 계획이 낸 넷의 몫이 남았는데 줄을 지을 수 없는 날에도 부르지 않는다(checkLeft). 이번 주 쓰기에서 열린 한 가지 고치기(그
// 고치기의 마지막 사건 needAt이 이번 주 계획의 주 안)가 아직 열려 있으면 그것을 한 줄로 세운다. 고쳐 쓰기의 효과는 첫 글을 쓴 바로 뒤에 가장
// 크고, 다음 주 계획까지 미루면 한 주쯤 식는다. 계획이 찬 뒤에는 첫 글(host.writing.start)이 서지 않으므로 고치기가 닫히면 더 열리지 않는다.
// 도움을 받아 고친 판(assisted)은 고치기가 아직 열린 것이라 「이번에는 혼자」 줄로 한 번 더 설 수 있다. 거듭 설 수 있는 상한은 계획 주의 끝이다
// (도움을 받아 다시 고치면 needAt이 옮겨 그 주 안에서는 다시 서고, 다음 계획 주에는 needAt이 지난주라 서지 않는다). 고친 판은 앱이 지금 세는
// 대로 쓰기 한 수에 든다(셈의 꼴은 그대로다).
function writingFixActivity(week, settings) {
  const writing = week?.writing;
  const bounds = week?.examPlan?.week;
  if (!writing?.need || typeof writing.routeId !== 'string' || !bounds) return null;
  const at = Date.parse(writing.needAt);
  if (!(at >= bounds.start && at < bounds.end)) return null;
  return writingLine(week, writing, settings);
}
function writingLine(week, writing, settings) {
  const facts = writing.need
    ? {
        describe: { key: 'writing', slots: { focus: writing.focus, need: writing.need } },
        goals: [...areaGoal(week, 'writing'), { kind: 'practiceNeed', id: writing.focus }],
      }
    : { describe: 'writing.start', goals: areaGoal(week, 'writing') };
  const open = {
    id: 'topik2-writing-53',
    label: writing.label,
    route: 'writing',
    routeId: writing.routeId,
    minutes: writing.minutes,
    minutesEstimated: true,
    targets: [],
    goals: ['exam', 'prepare', 'writing'],
    audioRequired: false,
    modality: 'writing',
  };
  return activity('check', open, facts, [], settings, 'check');
}
function speakingActivity(week, settings) {
  const speaking = week?.speaking;
  if (!speaking || typeof speaking.routeId !== 'string' || !areaLeft(week, 'speaking')) return null;
  const facts =
    speaking.untried > 0
      ? { describe: { key: 'speaking', slots: { type: speaking.type, untried: speaking.untried } }, goals: areaGoal(week, 'speaking') }
      : { describe: 'speaking.again', goals: areaGoal(week, 'speaking') };
  const open = {
    id: 'world.speaking.check',
    label: speaking.label,
    route: 'speaking',
    routeId: speaking.routeId,
    minutes: speaking.minutes,
    minutesEstimated: true,
    targets: [],
    goals: ['exam', 'prepare', 'speaking'],
    audioRequired: true,
    modality: 'speaking',
  };
  return activity('check', open, facts, [], settings, 'check');
}
// 같은 자리일 때의 제품 차례(설계 주인 11-17 답 3) — 짧은 진단은 이번 주 계획에 다시 확인이 남았을 때만 서므로 늘 앞을 차지하지 않는다.
export const CHECK_ORDER = Object.freeze(['world.position.check', 'world.mock', 'topik2-writing-53', 'world.speaking.check']);

// 홈 계획에 넘길 활동(§20-2 표). engine: 엔진 판정이 선 때만 엔진에 기대는 활동(생활 복습 · 짧은 연습)을 넘긴다 — 확인 중에는 제품 사실로
// 말할 수 있는 활동(하던 것 · 한글 먼저 · 다음 레슨)만이다(설계 검토 H8 · H12).
//   snapshot — 생활 진도 exportSnapshot() · life — 진도 요약(summary(PACKS, LESSONS) — nextLesson) · judged — 생활 판정(lifeDue)
//   dueUnits — 홈 코치 due()의 단위들(Set) · itemUnits(itemKey) — 홈 코치 itemUnits
export function todayActivities({
  snapshot = {},
  life = null,
  judged = null,
  settings = {},
  now = Date.now(),
  answers = null,
  openGames = null,
  pool = [],
  practiceLength = 5,
  labels = null,
  dueUnits = null,
  itemUnits = null,
  // 기억이 있는 단위(Set — 홈 코치 summary().units). 짧은 연습의 대표 문항을 하루 새 단위 한도에 걸리지 않는 것부터 고른다(GF1).
  knownUnits = null,
  // servable(문항 열쇠들) → Map(열쇠 → 낼 수 있나) — 두뇌가 지금 낼 수 있는 문항(홈 코치 계획 — servableItems). 대표 문항을 그것부터 고른다(GC4).
  servable = null,
  engine = false,
  // 이번 주 계획(4-4b) — { examPlan(world-plan-next buildPlanNext), routes(길 표 — 4-6e-2), diagnostic: { ready } }. 시험을 고르지 않았거나 확인 중이면 null.
  week = null,
  // 홈의 게임 목록(4-6e-1 — world-home-games.mjs homeGames의 값). 없으면 게임 줄이 없다.
  games = null,
} = {}) {
  const values = settings ?? {};
  const normalized = worldLearningSettings(values);
  const told = answersOf(answers);
  const out = [];
  // 하던 레슨 · 하던 복습 — 후보 없이 사실로(설계 검토 H4)
  const resumes = resumeCandidates(snapshot, values, now);
  for (const open of resumes)
    out.push(
      activity(open.route === 'review' ? 'again' : 'new', open, { resume: true }, [], normalized),
    );
  const resumingReview = resumes.some(open => open.route === 'review');
  const resumedLesson = resumes.find(open => open.route === 'lesson')?.lessonId ?? null;
  // 생활 복습 — lifeDue가 낸 복습 모두를 한 활동으로(차례 그대로, M8 · 설계 검토 H21). 엔진 판정이 선 때만.
  const items = engine && judged?.state === 'engine' && Array.isArray(judged.items) ? judged.items : [];
  // 그날 생활 복습 후보 — 그 문항의 단위는 게임이 맡지 않는다(아래 gameActivities). 하던 복습이 있어 생활 복습 줄을 넘기지 않는 날도 그 복습이 맡는다.
  const lifeOpen = items.length
    ? lifeReviewCandidate(
        items.map(item => item.id),
        snapshot,
        values,
        now,
      )
    : null;
  if (items.length && !resumingReview) {
    const open = lifeOpen;
    const fact = reviewFact(items);
    if (open)
      out.push(
        activity('again', open, fact ? { review: fact } : {}, itemsOf(open.targets), normalized),
      );
  }
  // 다음 생활 레슨 하나 — 허브 「지금 할 일」과 같은 레슨(진도 요약의 nextLesson, 설계 주인 11-15 · 검토 H14의 (나)). 돌아온 단위가 든
  // 문항은 후보에서 뺀다 — 그 단위는 복습 줄이 맡고(설계 검토 H21), 그 문항 때문에 레슨이 돌아온 층(1)이 되어 할 것의 수로 생활 복습을
  // 앞지르지 않게 한다(지금 판이 복습이 기다리는 동안 레슨에 겨눌 문항을 싣지 않는 것 — life-plan.mjs reviewWaiting — 과 같은 뜻).
  const nextId = life?.nextLesson?.id ?? null;
  if (nextId && nextId !== resumedLesson) {
    const base = lifeLessonCandidate(nextId, values);
    if (base) {
      const open = withAnswers(base, told);
      const returned = key =>
        Boolean(dueUnits?.size) &&
        typeof itemUnits === 'function' &&
        (quiet(() => itemUnits(key)) ?? []).some(row => dueUnits.has(row?.unit));
      out.push(
        activity(
          'new',
          open,
          { describe: 'next', goals: goalsOf(open, normalized) },
          itemsOf(open.targets).filter(item => !returned(item.itemKey)),
          normalized,
        ),
      );
    }
  }
  // 한글 먼저 — 「아직 못 읽어요」를 고른 학생, 한글 만나기를 열 수 있을 때만(소리를 끈 날 · 손님에게 닫힌 때는 잠김, 설계 검토 H15)
  if (snapshot?.hangul?.answer === 'new') {
    const open = buildWorldLearningCandidates({
      progress: snapshot,
      settings: values,
      now,
      openGames,
    }).find(candidate => candidate.id === HANGUL_ID);
    if (open) out.push(activity('new', open, { prerequisite: true }, [], normalized));
  }
  // 오늘 낼 수 있는가의 표 하나 — 짧은 연습 줄(대표 · 어림 시간)과 숙제 줄(어림 시간)이 함께 읽는다(j 설계 검토 B).
  // 길 표의 읽개 — 홈 한 번 계산에 숙제가 있을 때 한 번 받는다. 문항 조회(servableTable)와 숙제 줄(homeworkActivities)이 같은 읽개를 쓴다.
  // 받다 던지면 읽개가 없는 것으로 친다 — 숙제 줄만 빠지고 다른 홈 줄은 선다. 숙제 줄이 따로 받다 던지면 홈 계산 전체가 멈춰 확인 중 판으로도
  // 내려가지 못했다(l 검수 V1 · GV3).
  const homework = engine && Array.isArray(week?.examPlan?.homework) && week.examPlan.homework.length ? week.examPlan.homework : null;
  const reader = homework && typeof week?.routes?.reader === 'function' ? quiet(() => week.routes.reader()) : null;
  const canServe = engine ? servableTable({ pool, dueUnits, itemUnits, servable, homework: week?.examPlan?.homework, routes: week?.routes, reader }) : null;
  // 짧은 연습 — 복습으로만 줄이 된다(§20-2)
  if (engine)
    out.push(
      ...practiceActivities({
        pool,
        dueUnits,
        itemUnits,
        settings: normalized,
        labels,
        length: Number.isInteger(practiceLength) && practiceLength > 0 ? practiceLength : 5,
        knownUnits,
        can: canServe,
        routes: week?.routes,
      }),
    );
  // 게임 — 복습 칸에만, 생활 복습과 짧은 연습이 싣지 않은 돌아온 단위로(§25-1).
  if (engine)
    out.push(
      ...gameActivities({
        games,
        dueUnits,
        itemUnits,
        settings: normalized,
        taken: {
          life: unitsOfItems(itemsOf(lifeOpen?.targets), itemUnits),
          practice: practiceUnits(pool, dueUnits, itemUnits, servable),
        },
        servable,
      }),
    );
  // 이번 주 계획(4-4b): 숙제 연습(오늘 공부)과 점검 칸의 짧은 진단 — 엔진 판정이 선 때만(계획은 새 칸으로 짓는다).
  if (engine && week?.examPlan) {
    out.push(
      ...homeworkActivities({
        homework: week.examPlan.homework,
        routes: week.routes,
        pool,
        fresh: week.fresh,
        dueUnits,
        itemUnits,
        settings: normalized,
        labels,
        length: Number.isInteger(practiceLength) && practiceLength > 0 ? practiceLength : 5,
        can: canServe,
        reader,
      }),
    );
    const checks = [
      checkActivity(week, normalized),
      mockActivity(week, normalized),
      writingActivity(week, normalized),
      speakingActivity(week, normalized),
    ].filter(Boolean);
    // 보탬 — 넘길 점검 칸 활동이 하나도 없고 계획이 낸 넷의 몫도 모두 찬 날에만(설계 주인 11-17 다시 여쭘의 답 2 · 위 writingFixActivity · checkLeft).
    // 다른 줄이 하나라도 넘어가는 날(잠긴 줄 포함), 몫이 남았는데 넘길 줄이 없는 날에는 서지 않는다(끝 판 검수 GE1).
    if (checks.length === 0 && !checkLeft(week)) checks.push(writingFixActivity(week, normalized));
    for (const check of checks) if (check) out.push(check);
  }
  return out;
}

// 확인 중의 차례 — 엔진 없이 제품 사실로만: 하던 것 → 한글 먼저 → 다음 레슨(두뇌 PLAN_FACTS의 차례와 같다).
const CHECKING_CODES = Object.freeze({
  resume: 'host.resume',
  prerequisite: 'host.prerequisite',
  next: 'host.next',
});
// 계획이 넘긴 활동(act.role — 숙제 연습 · 점검 칸)은 엔진 판의 두뇌만 줄로 세운다. 확인 중 판에 내려오면 그 활동의 설명(describe)을 「다음
// 레슨」 문장으로 잘못 읽으니 뺀다(끝 판 F10 — plan()이 던지는 가정한 장애에서 점검 칸 활동이 host.next 줄로 섰다).
function checkingEntries(activities, say) {
  const rank = act =>
    act.plan.facts.resume ? 0 : act.plan.facts.prerequisite ? 1 : act.plan.facts.describe ? 2 : 3;
  return activities
    .filter(act => !act.role && rank(act) < 3)
    .sort((a, b) => rank(a) - rank(b))
    .map(act => {
      const fact = act.plan.facts.resume
        ? 'resume'
        : act.plan.facts.prerequisite
          ? 'prerequisite'
          : 'next';
      const code = CHECKING_CODES[fact];
      const why = { code, slots: {}, evidence: fact === 'next' ? { fact: 'describe', describe: 'next' } : { fact } };
      return {
        id: act.plan.id,
        locked: Boolean(act.blocked),
        fact: fact === 'next' ? -1 : 0,
        tier: 9,
        offered: 0,
        idle: false,
        none: true,
        capped: false,
        why: { ...why, line: quiet(() => say(why)) },
      };
    });
}

const NEXT_WHY = Object.freeze({
  code: 'host.next',
  slots: Object.freeze({}),
  evidence: Object.freeze({ fact: 'describe', describe: 'next' }),
});

// 게임 줄의 이유(4-6e-1 — 설계 주인 11-23 GB2 결정). 두뇌는 후보 문항의 모든 단위로 이유를 지으므로, 다른 활동 몫(짧은 연습 · 생활 복습 · 앞
// 게임)의 단위를 함께 실은 문항이면 그 단위의 이름을 말한다. 줄의 말은 그 줄이 맡은 단위(act.assigned)로만 짓는다 — 두뇌의 이유가 맡은 단위를
// 가리키면 그대로 쓰고, 아니면 맡은 단위 가운데 이름이 있는 첫 단위로 두뇌 dueReason과 같은 꼴(놓친 적이 있으면 unit.shaky, 없으면 unit.due)을
// 코치 due()의 값으로 다시 짓는다. 이름은 코치 itemUnits의 이름을 say의 둘째 인자(단위 → 이름)로 넘긴다. 이름 있는 맡은 단위가 없거나 문장을 짓지
// 못하면 단위 이름 없는 게임 줄이다 — 다른 활동 몫의 이름을 빌리지 않는다. 두뇌와 문항 고르기는 그대로다. 두뇌의 이유를 버린 뒤 고르는 맡은
// 단위는 낼 수 있는 문항에서 맡은 것(ready)뿐이다. 막힌 문항에서 맡은 단위는 오늘 그 게임에 나오지 않는다(5-3 ② j 검수 N265).
const GAME_NAMELESS = Object.freeze({
  ko: '게임에서 만난 말이 돌아왔어요. 잊기 전에 한 번 더 만나요.',
  en: 'Something you met in a game is back. Let’s review it once more before it fades.',
  mn: 'Тоглоомд үзсэн үг хэллэг эргэн ирлээ. Мартахаасаа өмнө дахин нэг давтъя.',
});
const dueWhy = row => {
  const evidence = { sittings: row.sittings ?? 0, lapses: row.lapses ?? 0 };
  return row.lapses > 0
    ? { code: 'unit.shaky', slots: { unit: row.unit, misses: row.lapses, reviews: row.sittings, days: row.days }, evidence }
    : { code: 'unit.due', slots: { unit: row.unit, days: row.days }, evidence };
};
function gameWhy(entry, act, { say, due, lang }) {
  // 손으로 지은 활동(맡은 단위를 들지 않음 — todayRows만 부르는 시험)은 두뇌의 이유 그대로다. 홈의 게임 활동은 늘 맡은 단위를 든다.
  if (!Array.isArray(act.assigned)) return entry.why;
  if (entry.why?.line && act.assigned.some(row => row.unit === entry.why.slots?.unit)) return entry.why;
  const rows = due instanceof Map ? due : new Map();
  const mine = act.assigned.filter(row => rows.has(row.unit) && row.ready !== false);
  if (!mine.length) return null;
  const named = mine.find(row => typeof row.label === 'string' && row.label.trim());
  const why = dueWhy(rows.get((named ?? mine[0]).unit));
  const line = named ? quiet(() => say(why, id => (id === named.unit ? named.label : null))) : null;
  return { ...why, line: line || (Object.hasOwn(GAME_NAMELESS, lang) ? GAME_NAMELESS[lang] : GAME_NAMELESS.ko) };
}

// 한 줄 — 그 활동이 줄이 되는가, 되면 그 이유(§20-2 · §20-3). 이유 문장이 없으면 줄이 아니다 — 숙제 연습 · 생활 복습 · 짧은 연습만 todayRows가
// 이유 아랫줄 없이 세운다(설계 주인 11-26).
function rowWhy(entry, act, { capped, say, due, lang }) {
  const open = act.open;
  if (entry.locked) return null;
  if (open.resume || open.id === HANGUL_ID) return entry.why;
  // 점검 칸의 짧은 진단은 제품이 차례를 정한다 — 후보 없이 넘겨 none이어도 줄이다(다음 레슨과 같다). 이유는 설명 사실의 문장이다.
  if (act.role === 'check') return entry.why;
  // 숙제 연습은 낼 후보가 있을 때만 줄이다(none도 locked도 아님 — 층이나 숙제 문장으로 가르지 않는다, 설계 검토 A9). 상한 날에도 줄이다 —
  // 상한은 복습만 미룬다(20-3). 맨 앞 층이 9인데 두뇌가 숙제 문장을 내는 날(진단 직후 새 단위 한도 — 21-5)은 줄이 서지 않는다.
  if (act.role === 'homework') return entry.none ? null : entry.why;
  if (open.route === 'lesson') {
    // 다음 레슨은 채우기여도 줄이다. 맨 앞 줄이 새것일 때만 엔진의 문장이고, 그 밖에는 기록을 말하지 않는 다음 레슨 문장이다 —
    // 돌아온 단위는 복습 줄이 맡는다(설계 검토 H21).
    if (entry.why?.code === 'unit.new' && entry.why.line) return entry.why;
    return { ...NEXT_WHY, line: quiet(() => say(NEXT_WHY)) };
  }
  // 상한 날 홈은 복습을 권하지 않는다(①과 ②도 — 설계 주인 11-15 조건 3). 낼 것이 없는 복습은 줄이 아니다(새 단위 한도로 막힌 다리 포함).
  if (capped || entry.none) return null;
  if (open.id === LIFE_REVIEW_ID) return entry.fact >= 0 || entry.tier <= 2 ? entry.why : null;
  if (open.route === 'practice') return entry.tier === 1 ? entry.why : null;
  // 숙제가 아닌 게임은 짧은 연습과 같다 — 맨 앞 층이 1일 때만 줄이고, 이유는 맡은 단위의 문장(unit.due 등 — gameWhy)이라 자리를 말하지 않는다(§25-1).
  if (open.route === 'game') return entry.tier === 1 ? gameWhy(entry, act, { say, due, lang }) : null;
  return null;
}

// 세 줄 — plan()의 차례 그대로, 칸마다 한 줄. opened: 이번 학습일에 이 문서에서 연 칸.
// 점검 칸 넷이 두뇌에서 같은 자리(잠김 · 앞지른 사실 · 층 · 맞춘 목표 수 · 할 것)이면 제품 차례(CHECK_ORDER)로 다시 가른다(설계 주인 11-17 답 3).
// 두뇌의 차례는 그대로 두고, 점검 칸 항목들이 앉은 자리 안에서만 그 차례를 바꾼다 — 다른 칸의 줄은 움직이지 않는다.
const brainKey = entry => [
  Number(Boolean(entry.locked)),
  entry.fact < 0 ? Number.POSITIVE_INFINITY : entry.fact,
  entry.tier,
  -(entry.goals ?? 0),
  -(entry.todo ?? 0),
];
const checkRank = entry => {
  const at = CHECK_ORDER.indexOf(entry.id);
  return at < 0 ? CHECK_ORDER.length : at;
};
// 점검 칸의 차례 돌리기(설계 주인 11-17 저녁 — 끝 판 F16의 답 1). 늘어놓은 줄 가운데 잠기지 않은 줄 n개에서 오늘의 줄은 shift mod n번째다
// (shift는 아래 checkShift). 잠긴 줄은 돌리지 않고 뒤에 둔다 — 조건에 걸린 날의 규칙은 그대로다. n은 실제로 설 줄(stands — 이유 문장이 있는 줄)만
// 센다. 이유 문장이 없어 빠질 줄까지 세면 두 줄로 돌릴 날에 세 후보로 돌려 같은 줄이 다시 나왔다(5-3 ② m 검수 GW3). 서지 못할 줄은 잠긴 줄처럼
// 뒤에 둔다.
function checkOrdered(entries, byId, shift = 0, stands = entry => !entry.locked) {
  const isCheck = entry => byId.get(entry?.id)?.role === 'check';
  const checks = entries.filter(isCheck);
  if (checks.length < 2) return entries;
  const sorted = [...checks].sort((a, b) => {
    const x = brainKey(a);
    const y = brainKey(b);
    for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return x[i] - y[i];
    return checkRank(a) - checkRank(b);
  });
  const open = sorted.filter(entry => !entry.locked && stands(entry));
  const turn = open.length > 1 ? shift % open.length : 0;
  const turned = [...open.slice(turn), ...open.slice(0, turn), ...sorted.filter(entry => !open.includes(entry))];
  let next = 0;
  return entries.map(entry => (isCheck(entry) ? turned[next++] : entry));
}
// 밀린 날 수(설계 주인 11-17 저녁 답 1). 상태를 새로 저장하지 않고, 계획과 셸이 이미 가진 값으로만 센다. k = 「오늘이 이번 계획 주의 몇째
// 학습일인가 − 1」 − 「이번 주 점검 칸 넷에서 한 수의 합」(0 밑은 0). 한 수는 다시 확인을 끝낸 수(계획의 recheck done), 시험 형식 판의 수(셸이 넘기는
// week.mockDone — 이 기기의 판 기록이라 그만둔 판도 센다), 쓰기 · 말하기 수(계획의 writing · speaking done — 배우기 허브에서 한 것도 기기 기록이라
// 센다)다. 계획 주는 한국 시각 월요일 0시부터 이레이고(world-exam-plan.mjs examWeek) 학습일은 기기 현지 새벽 4시가 경계라(todayKey), 계획 주의
// 월요일을 1째 날로 센다. 주의 시작이나 한 수 값을 하나라도 읽지 못하면 0이다(지금 차례 그대로). 줄을 따르는 학생은 날마다 한 수씩 늘어 늘 0이다.
const KST_MS = 9 * 3_600_000;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
// 계획이 실패한 확인 중 판의 다시 그리기(5-3 ② 여섯째 검수 GA3 · GF2 · 설계 주인 11-27): 홈 코치마다 계획이 처음 실패한 때를 이 문서에만 적고,
// 그 한 시간 뒤에 한 번만 다시 그린다. 그때도 실패하면 더 걸지 않는다 — 실패가 이어지는 판에 한 시간 예약을 되풀이하지 않는다(다섯째 검수 A4).
// 그 뒤로는 다음 학습일 · 생활 판정의 때 · 판 감시가 다시 그린다. 계획이 서면 지운다 — 다음 실패에 다시 한 번 건다.
const failedPlans = new WeakMap();
// 이 문서의 단조 시계(밀리초) — 기기 시계를 되돌려도 뒤로 가지 않는다. 다시 그리기 예약은 단조 시계로 울린다.
const monoNow = () => (typeof globalThis.performance?.now === 'function' ? globalThis.performance.now() : Date.now());
function failedPlanRetry(coach, now) {
  let row = failedPlans.get(coach);
  if (!row) {
    row = { first: now, mono: monoNow(), ran: false };
    failedPlans.set(coach, row);
  }
  // 한 시간 뒤의 다시 그리기를 한 번 돌았으면(그때를 지난 그리기가 있었다) 기기 시계를 그 앞으로 되돌려도 다시 걸지 않는다 — 첫 실패의 때만
  // 남기면 이미 돈 한 번을 몰라 되돌린 시계에서 또 걸었다(l 검수 GM2). 그때를 지났는가는 단조 시계로도 본다 — 예약 뒤에 기기 시계를 되돌리면
  // 예약한 다시 그리기가 울려도 기기 시각이 그때 앞이라 그 한 번을 적지 않고 다시 걸었다(5-3 ② m 검수 GW4).
  if (now >= row.first + HOUR_MS || monoNow() >= row.mono + HOUR_MS) row.ran = true;
  return row.ran ? null : row.first + HOUR_MS;
}
function checkShift(week, now) {
  const plan = week?.examPlan;
  const start = plan?.week?.start;
  const mock = week?.mockDone;
  if (!Number.isFinite(start) || !Array.isArray(plan?.areas) || !Number.isSafeInteger(mock) || mock < 0) return 0;
  let done = mock;
  for (const area of ['recheck', 'writing', 'speaking']) {
    const row = plan.areas.find(item => item?.area === area);
    const value = row ? row.done : 0;
    if (!Number.isSafeInteger(value) || value < 0) return 0;
    done += value;
  }
  const monday = new Date(start + KST_MS);
  const first = Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate());
  const at = new Date(now);
  if (at.getHours() < DAY_START_HOUR) at.setDate(at.getDate() - 1);
  const day = Math.round((Date.UTC(at.getFullYear(), at.getMonth(), at.getDate()) - first) / DAY_MS) + 1;
  return Math.max(0, day - 1 - done);
}

// 복습 칸의 게임 뒤로 보내기(4-6e-1 — §25-1). 두뇌는 잠김 · 사실 · 층 · 목표 수 · 할 것의 수가 같으면 활동 id의 사전 순으로 가르는데,
// world.play.*가 world.practice.* · world.review.life보다 앞이라 그 차례에는 뜻이 없다. 할 것의 수도 겨룸이 되지 못한다 — 두뇌는 문항을 세고,
// 짧은 연습은 항목마다 활동이 나뉘지만 게임은 활동 하나에 맡은 단위를 모두 싣는다. 그래서 복습 칸 항목 가운데 잠김 · 사실 · 층이 같은 것 안에서
// 게임 항목을 생활 복습과 짧은 연습 뒤로 보낸다(목표 수와 할 것의 수는 보지 않는다). checkOrdered와 같은 짜임으로, 그 항목들이 앉은 자리
// 안에서만 차례를 바꾼다 — 생활 복습과 짧은 연습 사이의 차례는 두뇌 차례 그대로다(4-3의 장면 값).
function gamesBehind(entries, byId) {
  const isGame = entry => byId.get(entry?.id)?.open?.route === 'game';
  const groups = new Map();
  entries.forEach((entry, at) => {
    if (byId.get(entry?.id)?.kind !== 'again') return;
    const [locked, fact, tier] = brainKey(entry);
    const key = `${locked}|${fact}|${tier}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(at);
  });
  const out = [...entries];
  for (const places of groups.values()) {
    const members = places.map(at => entries[at]);
    if (!members.some(isGame)) continue;
    const ordered = [...members.filter(entry => !isGame(entry)), ...members.filter(isGame)];
    places.forEach((at, i) => {
      out[at] = ordered[i];
    });
  }
  return out;
}

// 줄이 서는 이유 — 서면 그 줄의 이유(rowWhy), 서지 않으면 null. 숙제 연습 · 생활 복습 · 짧은 연습은 엔진 문장이 없어도(null) 이유 아랫줄 없이
// 줄이다. 문장이 없는 까닭이 그 화면 언어의 틈이든(줄은 B 켜기 전 원어민 확인으로 채운다 — 설계 주인 11-26 · 엔진 고침 검수 b GA2) 이름 없는
// 단위(표시 이름이 없는 TOPIK 문항 계열)든 같다 — 짧은 연습이 서지 않으면 그 문항이 돌아온 날 홈이 다 한 날로 보였다(설계 주인 11-26 (다) ·
// 5-3 ② 다섯째 검수 E1). 그 밖의 줄은 이유 문장이 없으면 줄이 아니다. 홈의 조건 셈(잠근 활동을 풀면 줄이 서는가)도 이 판단을 쓴다(넷째 검수 GE2).
// 빈 문장('')도 문장이 없는 것이다 — bare만 null로 가르면 빈 문장을 받은 숙제 연습 · 생활 복습 · 짧은 연습 줄이 서지 못했다(5-3 ② m 검수 W4).
function standingWhy(entry, act, ctx) {
  const why = rowWhy(entry, act, ctx);
  const bare = Boolean(why) && !why.line && (act.role === 'homework' || act.open.id === LIFE_REVIEW_ID || act.open.route === 'practice');
  if (!why?.line && !bare) return null;
  return why;
}

// due: 코치 due()의 줄(단위 → 줄, Map) · lang: 화면 언어 — 게임 줄의 이유를 맡은 단위로 지을 때 쓴다(gameWhy).
export function todayRows({ entries = [], activities = [], opened = new Set(), say = () => null, dayCapped, shift = 0, due = null, lang = 'ko' } = {}) {
  const byId = new Map(activities.map(act => [act.plan.id, act]));
  const listed = Array.isArray(entries) ? entries : [];
  // 하루 복습 상한(§20-3): plan 쪽 칸(dayCapped — plan 머리에서 한 번 센 엔진 전체의 값)을 먼저 읽는다(설계 주인 11-15, §20-14). 그 칸이 없는
  // 옛 엔진이면 어느 항목의 capped로든 읽는다. 생활 복습 항목만 보면 생활 복습 없이 짧은 연습이나 다음 레슨만 있는 상한 날을 「다 만났어요」로
  // 잘못 말한다(끝 판 GB1).
  const capped = typeof dayCapped === 'boolean' ? dayCapped : listed.some(entry => Boolean(entry?.capped));
  // 점검 칸의 차례는 실제로 설 줄만 세어 돌린다(GW3) — 설 줄은 아래 줄 짓기와 같은 판단(standingWhy)이다.
  const stands = entry => {
    const act = byId.get(entry?.id);
    return Boolean(act) && Boolean(standingWhy(entry, act, { capped, say, due, lang }));
  };
  entries = gamesBehind(checkOrdered(listed, byId, shift, stands), byId);
  const rows = [];
  const taken = new Set();
  for (const entry of entries) {
    const act = byId.get(entry.id);
    if (!act || taken.has(act.kind)) continue;
    const why = standingWhy(entry, act, { capped, say, due, lang });
    if (!why) continue;
    taken.add(act.kind);
    rows.push({
      kind: act.kind,
      activityId: act.plan.id,
      route: act.open.route,
      title: act.open.label,
      why: { code: why.code, slots: why.slots ?? {}, evidence: why.evidence ?? {}, text: why.line || null },
      minutes: act.open.minutes,
      open: act.open,
      opened: opened.has(act.kind),
    });
  }
  return { rows, capped };
}

// 단추가 지금 열 줄(§20-8) — 하던 것 줄은 건너뛰지 않고, 그 밖에는 이번 학습일에 아직 열지 않은 칸의 첫 줄, 다 열었으면 다시 첫 줄부터다.
export function pickRow(rows, opened = new Set()) {
  return (
    rows.find(row => row.open.resume) ?? rows.find(row => !opened.has(row.kind)) ?? rows[0] ?? null
  );
}

// 홈 계획 한 번 — 지금 판의 꼴(selected · reason · resume · status · candidates · examPlan)에 today를 더한다(§20-1 · §20-9).
//   coach — 자리를 잡은 홈 코치(엔진) 또는 null(확인 중) · progress — 생활 진도 · say(why, label?) — 화면 언어의 Vellum 문장(label은 단위 → 이름 —
//   셸 이름표보다 먼저 쓴다, 게임 줄의 이유가 맡은 단위의 이름을 넘긴다)
export function createWorldTodayPlan({
  coach = null,
  progress = null,
  judged = null,
  settings = {},
  now = Date.now(),
  answers = null,
  openGames = null,
  pool = [],
  practiceLength = 5,
  labels = null,
  opened = new Set(),
  lang = 'ko',
  say = () => null,
  week = null,
  // 홈의 게임 목록(4-6e-1). 주지 않으면 지금 값으로 짓는다(homeGames — gameStorage는 저장한 환승 난도를 읽을 저장소로, 시험이 넘긴다).
  games,
  gameStorage,
} = {}) {
  // 생활 판정이 아직 확인 중이면 홈도 확인 중이다 — 홈 코치가 섰어도 엔진에 기대는 줄을 그리지 않는다(설계 검토 H12).
  const engine = Boolean(coach) && typeof coach.plan === 'function' && judged?.state === 'engine';
  const snapshot = quiet(() => progress?.exportSnapshot?.()) ?? {};
  const life = quiet(() => progress?.summary?.(PACKS, LESSONS)) ?? null;
  const due = engine ? quiet(() => coach.due()) : null;
  const dueUnits = Array.isArray(due) ? new Set(due.map(row => row?.unit).filter(Boolean)) : null;
  const known = engine ? quiet(() => coach.summary()?.units) : null;
  const knownUnits = Array.isArray(known) ? new Set(known.map(row => row?.unit).filter(Boolean)) : null;
  const activities = todayActivities({
    snapshot,
    life,
    judged,
    settings,
    now,
    answers,
    openGames,
    pool,
    practiceLength,
    labels,
    dueUnits,
    itemUnits: engine ? key => coach.itemUnits(key) : null,
    knownUnits,
    servable: engine ? keys => servableItems(coach, keys) : null,
    engine,
    week: engine ? week : null,
    games: engine
      ? (games ??
        quiet(() =>
          homeGames({ progress: snapshot, settings, now, openGames, ...(gameStorage !== undefined ? { storage: gameStorage } : {}) }),
        ))
      : null,
  });
  // 엔진 판에서 plan()이 실패하면(가정한 장애) 확인 중 판으로 내려 제품 사실 줄만 그린다 — 빈 목록으로 읽으면 다음 레슨이 남았는데 다 한 날이
  // 된다(엔진급 끝 판 F3).
  // 학습자가 「맞춤 정보」에서 확인해 준 문제 형식(편한 것 · 불편한 것) — 두뇌가 같은 급한 정도 안에서만 차례에 쓴다.
  const { formats } = answersOf(answers);
  const planned = engine ? quiet(() => coach.plan(activities.map(act => act.plan), { lang, formats })) : null;
  const live = engine && Array.isArray(planned);
  const entries = live ? planned : checkingEntries(activities, say);
  const shift = live && week ? checkShift(week, now) : 0;
  const dueRows = Array.isArray(due) ? new Map(due.filter(row => typeof row?.unit === 'string').map(row => [row.unit, row])) : null;
  const { rows, capped } = todayRows({ entries, activities, opened, say, dayCapped: live ? planned.capped : undefined, shift, due: dueRows, lang });
  const selected = pickRow(rows, opened);
  const checking = !live;
  const cappedText = capped ? quiet(() => say({ code: 'day.capped', slots: {} })) : null;
  // 조건에 걸린 날(blocked)은 걸린 활동이 풀리면 줄이 되는 때다. 상한 날의 복습 칸 활동(하던 것 밖)은 풀려도 줄이 아니라 그날의 까닭은 상한이다.
  // 판(status) · 이유 · 빈 날 코드는 한 차례(확인 중 → 조건 → 상한 → 다 한 날)로 정한다(엔진급 끝 판 F5).
  // 조건에 걸린 활동(설계 검토 A10 · 4-4b 끝 판 F2): 두뇌는 잠근 활동에 층을 셈하지 않으므로, 조건에 걸린 날로 세기 전에 그 활동만 풀어
  // 한 번 더 셈한다(plan은 보기만 읽는다). 풀어도 줄이 서지 않으면(처음 보는 문항이 없음 · 새 단위 한도에 막힘) 조건에 걸린 날이 아니라 낼 것이
  // 없는 날이다. 소리만이 아니라 시간 · 도움 방식 조건도 같다 — 소리만 보던 판은 3 · 5분 설정에서 낼 문항이 없는 숙제를 「시간이나 소리 설정을
  // 바꿔 볼 수 있어요」로 셌는데, 시간을 바꿔도 줄은 서지 않았다. 숙제 연습만이 아니다 — 시간에 걸린 생활 복습이 새 단위 한도로 풀어도 비는 날도
  // 그렇게 셌다(5-3 ② 넷째 검수 GE2). 줄이 서는지는 줄을 세우는 판단(standingWhy)으로 본다 — 후보 없이 여는 활동(하던 것 · 진단)과 다음 레슨은
  // 두뇌가 낼 것이 없어도(none) 줄이다.
  const dry = new Set();
  if (live)
    for (const act of activities) {
      if (!act.blocked || !act.unlocked) continue;
      const again = quiet(() => coach.plan([act.unlocked], { lang, formats }));
      const entry = Array.isArray(again) ? again[0] : null;
      if (entry && !standingWhy(entry, act, { capped, say, due: dueRows, lang })) dry.add(act.plan.id);
    }
  const stuck = activities.filter(
    act => act.blocked && !dry.has(act.plan.id) && !(capped && act.kind === 'again' && !act.open.resume),
  );
  const blocked = stuck.length > 0;
  const firstDay =
    !Object.values(snapshot.lessons ?? {}).some(run => Number.isFinite(run?.completedAt)) &&
    !Object.keys(snapshot.reviews ?? {}).length;
  const status = rows.length ? 'ready' : checking ? 'checking' : blocked ? 'unavailable' : 'empty';
  // 다시 그리는 때(설계 검토 H22): 생활 판정이 아는 앞으로 열릴 때(times — ①이 열림 · 다리 · 돌아올 단위) 가운데 가장 이른 것과 다음 학습일.
  // nextAt만 보면 열린 복습이 있는 동안 비어 있어(「지금 열 것이 없을 때」의 값) 그 사이 ①이 열리는 때를 놓친다.
  const upcoming = (Array.isArray(judged?.times) ? judged.times : [judged?.nextAt]).filter(
    at => Number.isFinite(at) && at > now,
  );
  // 이번 주 계획의 주가 바뀌는 때(한국 시각 월요일 0시 — examWeek)에도 다시 그린다. 학습일(기기 현지 새벽 4시)만 보면 시간대가 다른 기기에서
  // 새 주의 점검 칸이 다음 학습일까지 지난주 완료로 남는다(5-3 전 고침 GI1 — 로스앤젤레스는 일요일 07:00에 주가 바뀐다).
  const weekEnd = live ? week?.examPlan?.week?.end : null;
  // 엔진 판 홈은 한 시간마다도 다시 그린다(5-3 ② 넷째 검수 GE1 · 설계 주인 11-26 (나)). 짧은 연습 · 게임 문항의 단위가 돌아오는 때는 생활
  // 판정의 times에 없다 — 그것만 보면 TOPIK 복습이 열린 뒤 다음 학습일까지 홈에 서지 않았다. 그래서 그 복습은 홈에서 최대 한 시간 늦게 선다.
  // 다시 그리기는 다른 때와 같은 길(redrawAt → 셸의 refresh · redrawNext — 열기 중 · 판 잠금 막이)로만 간다. 계획이 선 판(live)에 건다. plan()이
  // 실패해 확인 중으로 내려간 판은 첫 실패의 한 시간 뒤에 한 번만 다시 그린다(failedPlanRetry — 여섯째 검수 GA3 · GF2). 생활이 확인 중인 판은
  // 판 감시가 판이 서면 다시 그린다(다섯째 검수 A4).
  if (live) failedPlans.delete(coach);
  const hourly = !engine ? null : live ? now + HOUR_MS : failedPlanRetry(coach, now);
  const redraw = [...upcoming, nextDayStart(now), weekEnd, hourly].filter(at => Number.isFinite(at) && at > now);
  return {
    status,
    selected: selected?.open ?? null,
    selectedKind: selected?.kind ?? null,
    reason: selected ? selected.why.text : status === 'unavailable' ? noFitOf(new Set(stuck.map(act => act.blocked))) : '',
    resume: selected?.open?.resume ? selected.open : null,
    candidates: activities.map(act => act.open),
    // 이번 주 계획(4-4b) — 엔진 판이고 시험을 고른 학생만. 확인 중이면 싣지 않는다(새 칸이 자리를 잡기 전이다).
    examPlan: live ? (week?.examPlan ?? null) : null,
    today: {
      items: rows,
      minutes: rows.reduce((sum, row) => sum + (Number.isFinite(row.minutes) ? row.minutes : 0), 0),
      line: null,
      empty: rows.length
        ? null
        : {
            // 조건에 걸린 날(blocked)은 다 한 날이 아니다 — 홈 단추는 지금 판처럼 학습 조건으로 간다(§20-8). 조건이 상한보다 앞이다 — 걸린 활동은
            // 조건을 바꾸면 줄이 되고, 상한은 복습만 미룬다(위 blocked · 엔진급 끝 판 F5).
            code: checking ? 'checking' : blocked ? 'blocked' : capped ? 'day.capped' : 'done',
            text: !checking && !blocked && capped ? cappedText : null,
          },
      capped,
      cappedText,
      firstDay,
      state: checking ? 'checking' : 'engine',
      redrawAt: redraw.length ? Math.min(...redraw) : null,
    },
    learningEffectClaim: false,
    abilityClaim: false,
    grade: null,
  };
}

// ── 판 셋(§20-4) ──
// 홈은 생활 판정(watchLifeDue)의 판을 따른다 — 생활이 확인 중이면 확인 중이고, 열지 못했으면 화면(homePhase)이 먼저 가른다(설계 검토 H12). 생활이 엔진이면 홈 코치를
// 열고, 그 요약이 이 기기에서 자리를 잡으면 엔진이다. 홈 코치만 못 받으면 확인 중에 머물며, 간격을 늘려 다시 연다
// (설계 검토 H11). 홈 코치가 닫히면(retired) 확인 중으로 돌아가 다시 연다.
// 다시 묻기는 생활 판정이 한다(입구의 reopened · 화면이 코치를 청할 때 — refresh마다 묻지 않는다, 설계 검토 H10).
export function watchHomePlan({
  open,
  retired = () => () => {},
  lifeState = () => 'checking',
  onChange = () => {},
  every = 3000,
  most = 60_000,
  timers = globalThis,
} = {}) {
  let coach = null;
  let opening = null;
  let generation = 0;
  let disposed = false;
  let unwatch = () => {};
  let settleTimer = null;
  let offSettle = null; // 자리를 잡기를 기다리는 동안 건 받기 알림의 되돌림(D7)
  let retryTimer = null;
  let redrawTimer = null;
  let settleWait = every;
  let retryWait = every;
  const settled = summary => summary?.storage?.base === true && summary.storage.waiting !== true;
  const changed = () => {
    if (!disposed) quiet(onChange);
  };
  const clear = timer => {
    if (timer) quiet(() => timers.clearTimeout(timer));
    return null;
  };

  function drop() {
    generation += 1;
    quiet(unwatch);
    unwatch = () => {};
    coach = null;
    opening = null;
    stopSettle();
    settleWait = every; // 새로 열 코치의 첫 확인은 처음 간격부터(m 검수 W5 — 늘어난 간격이 남았다)
  }
  function stopSettle() {
    settleTimer = clear(settleTimer);
    if (typeof offSettle === 'function') quiet(offSettle);
    offSettle = null;
  }
  function attach() {
    if (disposed || coach || opening || retryTimer) return;
    const at = ++generation;
    opening = Promise.resolve()
      .then(() => open())
      .catch(() => null)
      .then(made => {
        if (disposed || at !== generation) return;
        opening = null;
        if (!made || typeof made.plan !== 'function') {
          retryTimer = timers.setTimeout(() => {
            retryTimer = null;
            changed();
          }, retryWait);
          retryWait = Math.min(most, retryWait * 2);
          return;
        }
        retryWait = every;
        coach = made;
        unwatch =
          quiet(() =>
            retired(made, () => {
              if (disposed || at !== generation) return;
              drop();
              changed();
            }),
          ) ?? (() => {});
        changed();
      });
  }
  function settle() {
    if (settleTimer || offSettle || disposed || !coach) return;
    // 받기 알림 — 요약이 자리를 잡기를 받기 알림으로 기다린다. 첫 받기 · 받기 사다리의 늦은 칸에서 자리를 잡으면 곧 다시 그린다(받기 알림 설계 검토
    // D7 — 단계 4 계획 §21-20). 알림을 걸면 타이머를 두지 않는다 — 타이머를 남기면 길이 다시 둘이 된다(설계 주인 11-16 저녁 조건 4). 자리를 잡으면
    // 듣기를 그치고, 그 뒤의 알림은 셸이 듣는다(hearHome). 받기 알림이 없는 코치만 타이머로 기다린다(3초부터 두 배씩, 60초까지).
    // 다시 그리기는 알림을 받은 자리가 아니라 다음 차례(마이크로태스크)로 미룬다 — 셸의 받기 알림과 같은 규칙이다(§21-20 조건 3 · 4-4b 다시 검수 -d P3).
    const made = coach;
    const at = generation;
    offSettle = quiet(() =>
      typeof made.watch === 'function'
        ? made.watch(() => {
            if (disposed || at !== generation || coach !== made) return;
            if (!settled(quiet(() => made.summary()))) return;
            stopSettle();
            settleWait = every;
            queueMicrotask(() => {
              if (!disposed && at === generation && coach === made) changed();
            });
          })
        : null,
    );
    if (typeof offSettle === 'function') return;
    offSettle = null;
    settleTimer = timers.setTimeout(() => {
      settleTimer = null;
      if (disposed || !coach) return;
      if (settled(quiet(() => coach.summary()))) {
        stopSettle();
        settleWait = every;
        changed();
      } else {
        settleWait = Math.min(most, settleWait * 2);
        settle();
      }
    }, settleWait);
  }
  function phase() {
    if (disposed) return 'old';
    const life = quiet(lifeState);
    if (life === 'old' || life === 'disposed') return 'old';
    if (life !== 'engine') return 'checking';
    if (!coach) {
      attach();
      return 'checking';
    }
    if (!settled(quiet(() => coach.summary()))) {
      settle();
      return 'checking';
    }
    // 자리를 잡았다 — 걸어 둔 기다림을 거둔다. 알림 · 타이머보다 먼저 이 물음이 자리를 보면 기다림이 남아 늦게 다시 그리기를 한 번 더 불렀다(5-3 ②
    // m 검수 W5). 거둔 기다림이 내려던 다시 그리기 한 번은 빚으로 남는다 — 홈을 다시 그리지 않는 물음(내 위치 열기 · 시험 형식 열기 · 「나」 · 길 표)이
    // 먼저 자리를 보면 홈이 다음 refresh까지 확인 중에 남았다(B 전 묶음 13 · A 전 묶음 검수 F1). 그 한 번을 다음 차례(마이크로태스크)에
    // 세대와 코치가 그대로일 때만 낸다. 홈 그리기가 물었으면 한 번 더 그리는 것은 받아들인다.
    if (settleTimer || offSettle) {
      stopSettle();
      settleWait = every;
      const at = generation;
      const made = coach;
      queueMicrotask(() => {
        if (!disposed && at === generation && coach === made) changed();
      });
    }
    return 'engine';
  }
  return Object.freeze({
    phase,
    coach: () => (phase() === 'engine' ? coach : null),
    // 다음에 다시 그릴 때(①이 열리는 때 · 새벽 4시 — 설계 검토 H22). 걸어 둔 것은 하나뿐이다.
    redrawAt(at) {
      redrawTimer = clear(redrawTimer);
      if (disposed || !Number.isFinite(at)) return;
      const delay = Math.min(Math.max(1000, at - Date.now()), 2_147_000_000);
      redrawTimer = timers.setTimeout(() => {
        redrawTimer = null;
        changed();
      }, delay);
    },
    // 코치를 내려놓고 다음 물음에서 다시 연다 — 은행이 늦게 와 은행 없이 연 코치를 바꿀 때(엔진급 끝 판 F2). 기다리던 다시 열기도 지운다.
    reopen() {
      if (disposed) return;
      retryTimer = clear(retryTimer);
      retryWait = every;
      drop();
      changed();
    },
    dispose() {
      disposed = true;
      drop();
      retryTimer = clear(retryTimer);
      redrawTimer = clear(redrawTimer);
    },
  });
}
