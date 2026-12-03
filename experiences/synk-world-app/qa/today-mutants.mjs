#!/usr/bin/env node
// 4-3 홈 세 줄(world-today.mjs)의 변형 시험(Atlas 재설계 단계4_계획 §20-10 「변형」). 홈 쪽 층의 규칙을 하나씩 일부러 깬 사본을 같은 폴더에
// 만들어 장면 시험(qa/atlas-next-home.test.mjs · 4-4b의 qa/atlas-next-plan.test.mjs)이 잡는지 본다. 원본은 건드리지 않는다. 사본은 점으로 시작하는 이름(서버가 내지 않는다)이고
// 끝나면 지운다. 장면 시험은 SYNK_TODAY_MODULE이 가리키는 사본을 받는다. 깨지 않은 사본이 먼저 통과해야 변형을 돌린다(사본을 못 받아
// 모든 변형이 「잡음」이 되는 일을 막는다). 홈 쪽 층의 규칙을 더하거나 고치면 여기에 깬 변형을 함께 더한다.
// 4-6e-1(§25-1)부터 홈 게임 목록(world-home-games.mjs)의 변형도 둔다 — 다섯째 칸이 그 파일 이름인 변형은 그 파일의 깬 사본을 만들고, 홈 사본이 그
// 사본을 부르게 import를 바꾼다. 장면 시험은 SYNK_HOME_GAMES_MODULE로 같은 사본을 받는다.
// 쓰는 법: node experiences/synk-world-app/qa/today-mutants.mjs [--갈래 <갈래>]
// 종료코드: 0 = 모든 변형을 잡음 · 1 = 살아남은 변형이 있음 · 2 = 목록 오류 또는 깨지 않은 사본이 장면 시험에 떨어짐
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = path.join(here, '..', 'world-today.mjs');
const GAMES_FILE = 'world-home-games.mjs';
const gamesSource = path.join(here, '..', GAMES_FILE);
// 4-6e-2부터 길 표(world-home-games.mjs createRoutes)와 홈 숙제 줄의 길을 qa/atlas-next-routes.test.mjs가 본다.
const scenes = [
  path.join(here, 'atlas-next-home.test.mjs'),
  path.join(here, 'atlas-next-plan.test.mjs'),
  path.join(here, 'atlas-next-routes.test.mjs'),
];
// 갈래마다 더 도는 장면 — 점검 칸의 차례 돌리기는 이레 측정(진짜 셸과 엔진 코치로 이레를 날마다 연다 — 느려서 그 갈래만)이 잡는다(설계 주인 11-17 저녁 답 1).
const BRANCH_SCENES = Object.freeze({ '점검 칸 돌리기': [path.join(here, 'atlas-next-check-week.test.mjs')] });

// 변형 하나 = [갈래, 이름, 바꿀 글, 바꾼 글]. 바꿀 글은 원본에 꼭 한 번 있어야 한다.
export const TODAY_MUTANTS = [
  ['칸', '같은 칸의 둘째 활동도 줄로 세운다', '    if (!act || taken.has(act.kind)) continue;\n', '    if (!act) continue;\n'],
  [
    '줄의 차례',
    '줄을 plan() 차례의 거꾸로 세운다',
    '  for (const entry of entries) {\n    const act = byId.get(entry.id);',
    '  for (const entry of [...entries].reverse()) {\n    const act = byId.get(entry.id);',
  ],
  ['이유 문장', '화면 언어의 문장이 없는 활동도 줄로 세운다', '  if (!why?.line && !bare) return null;\n', ''],
  ['이유 문장', '문장이 없는 언어에서 숙제 연습 · 생활 복습 · 짧은 연습 줄이 사라진다(설계 주인 11-26)', '  if (!why?.line && !bare) return null;\n', '  if (!why?.line) return null;\n'],
  [
    '이유 문장',
    '문장이 없는 짧은 연습 줄이 사라진다 — 이름 없는 문항 계열이 돌아온 날 홈이 다 한 날로 보인다(설계 주인 11-26 (다) · 5-3 ② 다섯째 검수 E1)',
    " || act.open.id === LIFE_REVIEW_ID || act.open.route === 'practice');\n",
    ' || act.open.id === LIFE_REVIEW_ID);\n',
  ],
  [
    '빈 날',
    '조건에 걸린 날을 다 한 날로 적는다',
    "blocked ? 'blocked' : capped ? 'day.capped' : 'done',",
    "capped ? 'day.capped' : 'done',",
  ],
  ['상한', '상한 날에도 복습 줄을 세운다', '  if (capped || entry.none) return null;\n', '  if (entry.none) return null;\n'],
  ["상한", "plan 쪽 칸을 읽지 않고 항목에서만 읽는다(설계 주인 11-15 · §20-14)", "  const capped = typeof dayCapped === 'boolean' ? dayCapped : listed.some(entry => Boolean(entry?.capped));\n", "  const capped = listed.some(entry => Boolean(entry?.capped));\n"],
  [
    '상한',
    '홈 계획이 plan 쪽 칸을 줄 규칙에 넘기지 않는다(§20-14)',
    '  const { rows, capped } = todayRows({ entries, activities, opened, say, dayCapped: live ? planned.capped : undefined, shift, due: dueRows, lang });\n',
    '  const { rows, capped } = todayRows({ entries, activities, opened, say, shift, due: dueRows, lang });\n',
  ],
  [
    '빈 날',
    '상한 날의 복습 칸 활동이 걸려도 조건에 걸린 날로 센다 — 풀려도 줄이 아닌데 조건을 바꾸라고 한다(Fable 엔진급 끝 판 F5)',
    // 4-4b에서 소리를 끈 날의 듣기 숙제(dry — 카본 A10)가 같은 줄에 들어왔다. 이 변형은 상한 날의 거름만 뺀다.
    "    act => act.blocked && !dry.has(act.plan.id) && !(capped && act.kind === 'again' && !act.open.resume),\n",
    '    act => act.blocked && !dry.has(act.plan.id),\n',
  ],
  [
    '빈 날',
    '빈 날 코드에서 상한을 조건보다 앞에 둔다 — 판은 조건(unavailable)인데 빈 날은 상한이다(Fable 엔진급 끝 판 F5)',
    "code: checking ? 'checking' : blocked ? 'blocked' : capped ? 'day.capped' : 'done',",
    "code: checking ? 'checking' : capped ? 'day.capped' : blocked ? 'blocked' : 'done',",
  ],
  [
    '확인 중',
    'plan()이 실패해도 엔진 판으로 빈 목록을 읽는다 — 다음 레슨이 남았는데 다 한 날이 된다(Fable 엔진급 끝 판 F3)',
    '  const live = engine && Array.isArray(planned);\n  const entries = live ? planned : checkingEntries(activities, say);\n',
    '  const live = engine;\n  const entries = live ? (planned ?? []) : checkingEntries(activities, say);\n',
  ],
  [
    '판 셋',
    'reopen이 홈 코치를 내려놓지 않는다 — 은행 없이 연 코치가 그 문서에서 그대로 남는다(Fable 엔진급 끝 판 F2)',
    '      retryWait = every;\n      drop();\n',
    '      retryWait = every;\n',
  ],
  ["상한", "상한을 생활 복습 항목에서만 읽는다 — 짧은 연습만 상한인 날을 다 한 날로 적는다(GPT 끝 판 GB1)", "  const capped = typeof dayCapped === 'boolean' ? dayCapped : listed.some(entry => Boolean(entry?.capped));\n", "  const capped = typeof dayCapped === 'boolean' ? dayCapped : Boolean(listed.find(entry => entry.id === LIFE_REVIEW_ID)?.capped);\n"],
  [
    '상한',
    '상한 문장을 짓지 않는다',
    "  const cappedText = capped ? quiet(() => say({ code: 'day.capped', slots: {} })) : null;\n",
    '  const cappedText = null;\n',
  ],
  [
    '확인 중',
    '생활 판정이 확인 중이어도 홈 코치가 있으면 엔진 줄을 그린다',
    "const engine = Boolean(coach) && typeof coach.plan === 'function' && judged?.state === 'engine';",
    "const engine = Boolean(coach) && typeof coach.plan === 'function';",
  ],
  [
    '확인 중',
    '확인 중에 한글 먼저를 하던 것보다 앞세운다',
    '    act.plan.facts.resume ? 0 : act.plan.facts.prerequisite ? 1 : act.plan.facts.describe ? 2 : 3;\n',
    '    act.plan.facts.prerequisite ? 0 : act.plan.facts.resume ? 1 : act.plan.facts.describe ? 2 : 3;\n',
  ],
  [
    '차례 표시',
    '하던 것 줄을 건너뛴다',
    '    rows.find(row => row.open.resume) ?? rows.find(row => !opened.has(row.kind)) ?? rows[0] ?? null\n',
    '    rows.find(row => !opened.has(row.kind)) ?? rows[0] ?? null\n',
  ],
  [
    '차례 표시',
    '연 칸을 건너뛰지 않는다',
    '    rows.find(row => row.open.resume) ?? rows.find(row => !opened.has(row.kind)) ?? rows[0] ?? null\n',
    '    rows.find(row => row.open.resume) ?? rows[0] ?? null\n',
  ],
  [
    'Core 거름',
    '정한 시간보다 긴 활동을 잠그지 않는다',
    "  if (settings.minutes != null && candidate.minutes > settings.minutes) return 'time.limit';\n",
    '',
  ],
  [
    'Core 거름',
    '소리를 끈 날 소리가 드는 활동을 잠그지 않는다',
    "  if (settings.audioAvailable === false && candidate.audioRequired) return 'audio.unavailable';\n",
    '',
  ],
  [
    '잠김',
    '걸린 활동을 잠그지 않고 후보를 넘긴다',
    '      ? { id: open.id, candidates: [], facts: { locked: true } }\n',
    '      ? { id: open.id, candidates, facts }\n',
  ],
  ["짧은 연습 후보","돌아온 단위마다 하나가 아니라 돌아온 단위가 든 문항을 모두 넘긴다","      const items = order.filter(item => seated.has(item));\n","      const items = order.filter(item => item.skillId === skillId);\n"],
  ["짧은 연습 후보","돌아온 단위가 없는 문항까지 넘긴다","      const items = order.filter(item => seated.has(item));\n","      const items = [...order.filter(item => seated.has(item)), ...pool.filter(item => item?.skillId === skillId && !rows.includes(item))];\n"],
  [
    '짧은 연습 줄',
    '돌아옴(층 1)이 아닌 짧은 연습도 줄로 세운다',
    "  if (open.route === 'practice') return entry.tier === 1 ? entry.why : null;\n",
    "  if (open.route === 'practice') return entry.why;\n",
  ],
  [
    '다음 레슨 후보',
    '돌아온 단위가 든 문항을 빼지 않는다',
    '          itemsOf(open.targets).filter(item => !returned(item.itemKey)),\n',
    '          itemsOf(open.targets),\n',
  ],
  [
    '다음 레슨 문장',
    '맨 앞 줄이 새것이 아니어도 엔진의 문장을 쓴다',
    "    if (entry.why?.code === 'unit.new' && entry.why.line) return entry.why;\n",
    '    if (entry.why?.line) return entry.why;\n',
  ],
  [
    '생활 복습 줄',
    '채우기만 남은 생활 복습도 줄로 세운다',
    '  if (open.id === LIFE_REVIEW_ID) return entry.fact >= 0 || entry.tier <= 2 ? entry.why : null;\n',
    '  if (open.id === LIFE_REVIEW_ID) return entry.why;\n',
  ],
  ["생활 복습 사실", "①의 단위 이름을 첫 ①에서만 찾는다(이름 없는 ①이 먼저면 이름을 잃는다)", "    const unit = named(missed);\n", "    const unit = named(missed.slice(0, 1));\n"],
  ['학습일', '학습일 경계를 자정으로 둔다', 'const DAY_START_HOUR = 4;', 'const DAY_START_HOUR = 0;'],
  [
    '학습일',
    '학습일 열쇠를 4시간을 빼서 센다 — 서머타임이 바뀌는 날 다시 그리는 때와 어긋난다(카본 엔진급 끝 판 B5)',
    'export function todayKey(now = Date.now()) {\n  const at = new Date(now);\n  if (at.getHours() < DAY_START_HOUR) at.setDate(at.getDate() - 1);\n',
    'export function todayKey(now = Date.now()) {\n  const at = new Date(now - DAY_START_HOUR * 3_600_000);\n',
  ],
  ["Core 거름", "소리를 끈 날 듣기 짧은 연습을 잠그지 않고 뺀다 — 듣기 연습만 남은 날을 다 한 날로 적는다(카본 엔진급 끝 판 B1)", "    if (!unitsOf(item).some(unit => dueUnits.has(unit))) return false;\n    keyed.add(key);\n", "    if (settings?.audioAvailable === false && item.skillId.split('.')[1] === 'listening') return false;\n    if (!unitsOf(item).some(unit => dueUnits.has(unit))) return false;\n    keyed.add(key);\n"],
  [
    '다시 그리기',
    '①이 열리는 때를 다시 그리는 때에 넣지 않는다',
    '  const upcoming = (Array.isArray(judged?.times) ? judged.times : [judged?.nextAt]).filter(\n',
    '  const upcoming = [].filter(\n',
  ],
  [
    '다시 그리기',
    '이번 주 계획의 주가 바뀌는 때를 다시 그리는 때에 넣지 않는다 — 시간대가 다른 기기에서 새 주의 점검 칸이 다음 학습일까지 지난주 완료로 남는다(5-3 전 고침 GI1)',
    '  const redraw = [...upcoming, nextDayStart(now), weekEnd, hourly].filter(',
    '  const redraw = [...upcoming, nextDayStart(now), hourly].filter(',
  ],
  [
    '다시 그리기',
    '엔진 판 홈을 한 시간마다 다시 그리지 않는다 — TOPIK 복습이 열린 뒤 다음 학습일까지 홈에 서지 않는다(5-3 ② 넷째 검수 GE1)',
    ' : live ? now + HOUR_MS : failedPlanRetry(coach, now);\n',
    ' : live ? null : failedPlanRetry(coach, now);\n',
  ],
  [
    '다시 그리기',
    '계획이 실패하는 동안 한 시간 다시 그리기를 되풀이한다(5-3 ② 다섯째 검수 A4 · 여섯째 검수 GA3의 한계 잣대)',
    ' : failedPlanRetry(coach, now);\n',
    ' : now + HOUR_MS;\n',
  ],
  [
    '다시 그리기',
    '계획이 실패한 확인 중 판을 다시 그리지 않는다 — 다음 학습일까지 홈이 확인 중에 남는다(5-3 ② 여섯째 검수 GA3 · GF2)',
    ' : failedPlanRetry(coach, now);\n',
    ' : null;\n',
  ],
  ["다시 그리기", "그 사이의 다시 그리기가 첫 실패 때를 덮는다 — 한 시간 뒤가 밀리며 실패하는 동안 되풀이된다(여섯째 검수 GA3)", "  if (!row) {\n    row = { first: now, mono: monoNow(), ran: false };\n", "  if (true) {\n    row = { first: now, mono: monoNow(), ran: false };\n"],
  [
    '다시 그리기',
    '계획이 서도 첫 실패 때를 지우지 않는다 — 다음 실패를 다시 그리지 않는다(여섯째 검수 GA3)',
    '  if (live) failedPlans.delete(coach);\n',
    '',
  ],
  ["짧은 연습 시간", "짧은 연습 · 숙제 연습의 시간을 분량 상한으로만 센다 — 6문항으로 끝날 판을 7문항의 시간으로 잠근다(5-3 ② 다섯째 검수 E2)", "  return Math.max(2, Math.ceil((items.length > 0 ? Math.min(length, count) : length) * (listening ? 0.8 : 0.5)));\n", "  return Math.max(2, Math.ceil(length * (listening ? 0.8 : 0.5)));\n"],
  ["짧은 연습 시간", "풀에 그 항목의 문항이 없는 숙제를 0문항으로 세어 2분으로 보인다(5-3 ② 여섯째 검수 F1)", "(items.length > 0 ? Math.min(length, count) : length)", "Math.min(length, count)"],
  ["짧은 연습 대표 문항","대표 문항을 풀 차례로만 고른다 — 새 단위가 든 문항이 대표가 되어 한도를 다 쓴 날 줄이 사라진다(여섯째 검수 GF1)","    .sort((a, b) => a.held - b.held || a.unknown - b.unknown || a.at - b.at)\n","    .sort((a, b) => a.at - b.at)\n"],
  ["짧은 연습 대표 문항","단위가 모두 기억에 있는 문항만 앞에 두고 나머지는 풀 차례다 — 새 단위가 둘 든 문항이 대표가 되어 한도에 하나만 남은 날 줄이 사라진다(일곱째 검수 GG1)","|| a.unknown - b.unknown ||","|| Math.min(a.unknown, 1) - Math.min(b.unknown, 1) ||"],
  ["짧은 연습 대표 문항","홈 계획이 코치의 기억 목록을 넘기지 않는다(여섯째 검수 GF1)","    knownUnits,\n    servable: engine ? keys => servableItems(coach, keys) : null,\n","    servable: engine ? keys => servableItems(coach, keys) : null,\n"],
  ['판 셋', '홈 코치가 닫혀도 확인 중으로 돌아가지 않는다', '              drop();\n              changed();\n', '              changed();\n'],
  [
    '판 셋',
    '홈 코치를 못 받으면 다시 열지 않는다',
    '          retryTimer = timers.setTimeout(() => {\n            retryTimer = null;\n            changed();\n          }, retryWait);\n',
    '          retryTimer = 1;\n',
  ],
  ['판 셋', '생활 판정이 확인 중이어도 엔진이 된다', "    if (life !== 'engine') return 'checking';\n", ''],
  [
    '판 셋',
    '홈 코치의 요약이 자리를 잡기 전에 엔진이다',
    "    if (!settled(quiet(() => coach.summary()))) {\n      settle();\n      return 'checking';\n    }\n",
    '',
  ],
  // 4-4b 이번 주 계획(단계4_계획 §21-6) — 숙제 연습 · 점검 칸 · 이번 주 계획 싣기. 설계 주인이 짚은 「숙제 연습의 층 9 거름을 뺌」이 첫 줄이다.
  [
    "숙제 연습 줄",
    "맨 앞 층이 9(낼 것 없음)여도 숙제 연습 줄을 세운다 — 숙제 문장만 있고 낼 문항이 없는 줄(설계 주인 11-15)",
    "  if (act.role === 'homework') return entry.none ? null : entry.why;\n",
    "  if (act.role === 'homework') return entry.why;\n",
  ],
  [
    "숙제 연습 줄",
    "숙제 연습을 층으로 가른다 — 층 3 · 4의 상태 없는 숙제가 홈에 서지 않는다(카본 A9)",
    "  if (act.role === 'homework') return entry.none ? null : entry.why;\n",
    "  if (act.role === 'homework') return entry.none || entry.tier > 2 ? null : entry.why;\n",
  ],
  [
    "숙제 연습 줄",
    "상한 날에는 숙제 연습 줄을 세우지 않는다 — 상한은 복습만 미룬다(20-3)",
    "  if (act.role === 'homework') return entry.none ? null : entry.why;\n",
    "  if (act.role === 'homework') return entry.none || capped ? null : entry.why;\n",
  ],
  // ── 4-6e-2 길 하나(§25-3 불변식 다) — 홈 숙제 줄은 그 능력의 길로 연다 ──
  [
    "숙제의 길",
    "홈 숙제의 게임 길을 뺀다 — 짧은 연습 새 문항이 없는 듣기 숙제가 홈에 서지 않는다",
    "    const game = way?.route === 'game' ? way.game : null;\n","    const game = null;\n",
  ],
  [
    "숙제의 길",
    "홈이 숙제 줄의 fresh로 길을 가른다 — 소리를 끈 날 짧은 연습 새 문항이 남은 듣기 숙제를 게임 길로 잠근다",
    "    const game = way?.route === 'game' ? way.game : null;\n","    const game = !(row.fresh > 0) ? (route?.games?.[0] ?? null) : null;\n",
  ],
  [
    "숙제의 길",
    "게임 문항의 돌아온 단위 걸림을 길 답에 싣지 않는다 — 같은 단위를 오늘 공부 칸과 복습 칸이 함께 낸다(판정은 길 답 하나 — 설계 주인 11-30 22시 10분)",
    "        returned: returned(item),\n",
    "        returned: false,\n",
    GAMES_FILE,
  ],
  [
    "숙제의 길",
    "짧은 연습 문항의 돌아온 단위 걸림을 길 답에 싣지 않는다 — 홈 숙제 줄이 돌아온 단위가 든 짧은 연습 문항을 낸다(설계 주인 11-30 22시 10분)",
    "returned: freshSet.has(item) && returned(item) })),\n",
    "returned: false })),\n",
    GAMES_FILE,
  ],
  // ── 4-6e-2 길 표(world-home-games.mjs createRoutes · routeFrom) ──
  [
    "길 표",
    "짧은 연습보다 게임을 먼저 연다",
    "  const route = practice.length ? 'practice' : ordered.length ? 'game' : null;\n",
    "  const route = ordered.length ? 'game' : practice.length ? 'practice' : null;\n",
    GAMES_FILE,
  ],
  [
    "길 표",
    "능력 밖 문항에 던지지 않는다 — 다른 능력의 답이 섞인 길이 조용히 선다(설계 주인 25-12의 10)",
    "    if (entry?.item?.skillId !== skillId)\n      throw TypeError(`WORLD routes: ${entry?.item?.itemKey ?? '(문항 없음)'} is not an item of ${skillId}`);\n",
    "    if (entry?.item?.skillId !== skillId) continue;\n",
    GAMES_FILE,
  ],
  [
    "길 표",
    "길 표가 능력으로 먼저 거른 뒤 세트를 센다 — 같은 세트의 다른 능력 문항을 만난 문항을 처음으로 본다(v6 검토)",
    "      ...mine.map(item => ({ kind: 'practice', item, fresh: freshSet.has(item), returned: freshSet.has(item) && returned(item) })),\n",
    "      ...mine.map(item => ({ kind: 'practice', item, fresh: practiceFresh({ setPool: mine, met: row => metOf(practiceRows.get(row)) })(item), returned: freshSet.has(item) && returned(item) })),\n",
    GAMES_FILE,
  ],
  [
    "길 표",
    "길 표가 freshBySet(화면용 seen)으로 센다 — 실제 짧은 연습이 내는 띄우기만 한 문항을 처음이 아닌 것으로 본다",
    "  const freshPractice = practiceFresh({ setPool: lists.practice, met: item => metOf(practiceRows.get(item)) });\n",
    "  const freshPractice = practiceFresh({ setPool: lists.practice, met: item => practiceRows.get(item)?.seen ?? true });\n",
    GAMES_FILE,
  ],
  [
    "길 표",
    "돌아온 단위를 길 표에 담는다 — 시각이 지나 돌아온 단위가 길에 비치지 않는다(v7 검토)",
    "  const routeOf = skillId => routeWith(skillId, () => dueOf(coach));\n",
    "  const held = dueOf(coach);\n  const routeOf = skillId => routeWith(skillId, () => held);\n",
    GAMES_FILE,
  ],
  [
    "길 표",
    "읽개가 돌아온 단위를 표를 지을 때 읽어 둔다 — 새로 그려도 시각이 지나 돌아온 단위를 모른다(사슬 -c GC3)",
    "  const reader = () => {\n    let due = null;\n",
    "  let due = dueOf(coach);\n  const reader = () => {\n",
    GAMES_FILE,
  ],
  [
    "길 표",
    "읽개가 능력마다 돌아온 단위를 다시 읽는다(사슬 -c GC3)",
    "(due ??= dueOf(coach))",
    "(due = dueOf(coach))",
    GAMES_FILE,
  ],
  [
    "길 표",
    "처음 보는 문항(짧은 연습 · 게임)이 없는 능력에도 돌아온 단위를 읽는다(사슬 -c GC3 · 설계 주인 11-30 22시 10분)",
    "    const due = played.some(({ row }) => row?.seen === false) || mine.some(item => freshSet.has(item)) ? dueNow() : NO_DUE;\n",
    "    const due = dueNow();\n",
    GAMES_FILE,
  ],
  [
    "길 표",
    "게임 숙제 후보를 짧은 연습 읽개(측정용 met)로 거른다 — 띄우기만 한 게임 문항을 처음으로 본다(셋째 판 확인 N1)",
    "        fresh: row?.seen === false,\n",
    "        fresh: metOf(row) === false,\n",
    GAMES_FILE,
  ],
  [
    "길 표",
    "시험 형식 몫을 다시 「나머지 전부」로 자른다 — 시험 형식 고르기가 판을 그릴 때마다 만남을 다시 묻는다",
    "    mock: Object.freeze(all.slice(d + p, d + p + m)),\n",
    "    mock: Object.freeze(all.slice(d + p)),\n",
    GAMES_FILE,
  ],
  [
    "길 표",
    "입장 검사 몫을 짧은 연습 구간의 끝에서 자른다 — 다른 문항의 만남을 입장 검사의 만남으로 읽는다(사슬 -d GA4)",
    "    entry: Object.freeze(all.slice(d + p + m + g)),\n",
    "    entry: Object.freeze(all.slice(d + p - lists.entry.length, d + p)),\n",
    GAMES_FILE,
  ],
  ["숙제 앞 셸", "길 표 없이 fresh만 넘기는 앞 공개판 셸의 숙제 줄을 짓지 않는다 — 캐시가 섞인 문서에서 홈 숙제 줄이 빠진다(새 사슬 GC2)", "  const routeOf = typeof routes?.reader === 'function' ? reader : practiceRoute(pool, fresh);\n", "  const routeOf = typeof routes?.reader === 'function' ? reader : null;\n"],
  [
    "숙제 앞 셸",
    "앞 공개판 셸의 처음 보는가를 보지 않는다 — 본 문항도 숙제 후보다(새 사슬 GC2)",
    "item?.skillId === skillId && typeof item.itemKey === 'string' && quiet(() => fresh(item)) === true,",
    "item?.skillId === skillId && typeof item.itemKey === 'string',",
  ],
  ["숙제 앞 셸", "길 표가 있어도 fresh로 짓는다 — 네 화면의 길이 갈린다(새 사슬 GC2)", "  const routeOf = typeof routes?.reader === 'function' ? reader : practiceRoute(pool, fresh);\n", "  const routeOf = practiceRoute(pool, fresh) ?? (typeof routes?.reader === 'function' ? reader : null);\n"],
  [
    "숙제 목표",
    "상태 없는 숙제를 놓친 답으로 넘긴다 — 사실이 아닌 숙제 문장을 짓는다(§21-6)",
    "    const goal = { kind: 'homework', skill: skillId, ...(typeof row.status === 'string' ? { status: row.status } : {}) };\n",
    "    const goal = { kind: 'homework', skill: skillId, status: row.status ?? 'missed' };\n",
  ],
  [
    "숙제 연습 칸",
    "숙제 연습을 복습 칸에 세운다",
    "      activity('new', open, { goals: [goal] }, items.map(item => ({ itemKey: item.itemKey })), settings, 'homework'),\n",
    "      activity('again', open, { goals: [goal] }, items.map(item => ({ itemKey: item.itemKey })), settings, 'homework'),\n",
  ],
  [
    "숙제 연습 잠김",
    "소리를 끈 날 듣기 숙제를 잠그지 않고 뺀다",
    "    if (typeof skillId !== 'string' || !['listening', 'reading'].includes(row.domain)) continue;\n",
    "    if (typeof skillId !== 'string' || !['listening', 'reading'].includes(row.domain) || (settings.audioAvailable === false && row.domain === 'listening')) continue;\n",
  ],
  [
    "소리 끈 날",
    "소리를 끈 날의 듣기 숙제를 한 번 더 셈하지 않는다 — 새 단위 한도에 막힌 날을 조건에 걸린 날로 적는다(카본 A10)",
    "      if (entry && !standingWhy(entry, act, { capped, say, due: dueRows, lang })) dry.add(act.plan.id);\n",
    "",
  ],
  [
    "소리 끈 날",
    "한 번 더 셈한 결과와 상관없이 조건에서 뺀다 — 소리를 켜면 낼 것이 있는 날을 다 한 날로 적는다",
    "      if (entry && !standingWhy(entry, act, { capped, say, due: dueRows, lang })) dry.add(act.plan.id);\n",
    "      dry.add(act.plan.id);\n",
  ],
  [
    "소리 끈 날",
    "다시 셈을 소리 조건에만 한다 — 시간 조건에 걸린 낼 것 없는 숙제를 조건에 걸린 날로 적는다(4-4b 끝 판 Fable F2)",
    "      if (!act.blocked || !act.unlocked) continue;\n",
    "      if (act.blocked !== 'audio.unavailable' || !act.unlocked) continue;\n",
  ],
  [
    "소리 끈 날",
    "다시 셈을 숙제 연습에만 한다 — 시간에 걸린 생활 복습이 새 단위 한도로 풀어도 비는 날을 조건에 걸린 날로 적는다(5-3 ② 넷째 검수 GE2)",
    "      if (!act.blocked || !act.unlocked) continue;\n",
    "      if (act.role !== 'homework' || !act.blocked || !act.unlocked) continue;\n",
  ],
  [
    "소리 끈 날",
    "잠근 숙제 연습만 풀었을 때의 몫을 든다 — 생활 복습을 다시 셈하지 못한다(넷째 검수 GE2)",
    "    ...(blocked ? { unlocked: { id: open.id, candidates, facts } } : {}),\n",
    "    ...(role === 'homework' && blocked ? { unlocked: { id: open.id, candidates, facts } } : {}),\n",
  ],
  [
    "소리 끈 날",
    "줄이 서는지 대신 두뇌의 none으로 가른다 — 시간에 걸린 다음 레슨이 새 단위 한도에 막힌 날을 다 한 날로 적는다(넷째 검수 GE2)",
    "      if (entry && !standingWhy(entry, act, { capped, say, due: dueRows, lang })) dry.add(act.plan.id);\n",
    "      if (entry?.none) dry.add(act.plan.id);\n",
  ],
  [
    "점검 칸",
    "진단이 낼 문항이 없어도 짧은 진단 줄을 세운다",
    "  if (!area || !(area.remaining > 0) || week.diagnostic?.ready !== true) return null;\n",
    "  if (!area || !(area.remaining > 0)) return null;\n",
  ],
  [
    "점검 칸",
    "이번 주 다시 확인을 마쳐도 짧은 진단 줄을 세운다",
    "  if (!area || !(area.remaining > 0) || week.diagnostic?.ready !== true) return null;\n",
    "  if (!area || week.diagnostic?.ready !== true) return null;\n",
  ],
  [
    "점검 칸",
    "시작점이어도 다시 확인 문장을 쓴다",
    "  const start = Array.isArray(plan.notes) && plan.notes.includes('start');\n",
    "  const start = false;\n",
  ],
  [
    "점검 칸",
    "후보 없이 넘긴 짧은 진단을 낼 것 없음으로 보고 줄에서 뺀다",
    "  if (act.role === 'check') return entry.why;\n",
    "",
  ],
  [
    "이번 주 계획",
    "확인 중에도 이번 주 계획을 싣는다",
    "    examPlan: live ? (week?.examPlan ?? null) : null,\n",
    "    examPlan: week?.examPlan ?? null,\n",
  ],
  [
    "이번 주 계획",
    "홈 계획이 이번 주 계획을 싣지 않는다 — 계획 입구 · 알림이 읽을 계획이 없다",
    "    examPlan: live ? (week?.examPlan ?? null) : null,\n",
    "    examPlan: null,\n",
  ],
  [
    '판 셋',
    "판 감시가 받은 코치의 받기 알림을 듣지 않는다 — 요약이 자리를 잡아도 타이머(3초부터 60초)까지 확인 중이다(받기 알림 설계 검토 D7)",
    "    offSettle = quiet(() =>\n      typeof made.watch === 'function'\n        ? made.watch(() => {\n            if (disposed || at !== generation || coach !== made) return;\n            if (!settled(quiet(() => made.summary()))) return;\n            stopSettle();\n            settleWait = every;\n            queueMicrotask(() => {\n              if (!disposed && at === generation && coach === made) changed();\n            });\n          })\n        : null,\n    );\n",
    "",
  ],
  [
    '판 셋',
    "받기 알림을 걸어도 타이머를 남긴다 — 자리를 잡기를 기다리는 길이 다시 둘이 된다(받기 알림 설계 검토 D7 · 설계 주인 조건 4)",
    "    if (typeof offSettle === 'function') return;\n",
    "",
  ],
  [
    '판 셋',
    "판 감시가 자리를 잡은 알림을 받은 자리에서 바로 그린다 — 엔진의 알림 도중에 홈을 다시 짓는다(§21-20 조건 3 · 4-4b 다시 검수 -d Fable P3)",
    "            queueMicrotask(() => {\n              if (!disposed && at === generation && coach === made) changed();\n            });\n",
    "            changed();\n",
  ],
  [
    '확인 중',
    '확인 중 판이 계획이 넘긴 활동(숙제 연습 · 점검 칸)의 설명을 다음 레슨으로 읽는다(Fable 끝 판 F10)',
    '    .filter(act => !act.role && rank(act) < 3)\n',
    '    .filter(act => rank(act) < 3)\n',
  ],
  // ── 점검 칸 넷(4-4d — 단계4_계획 §21-23의 3, 설계 주인 11-17 답 3 · 4): 시험 형식 · 쓰기 · 말하기 줄, 제품 차례, 계획 목표의 범위 ──
  ["점검 칸 넷", "같은 자리의 점검 칸을 두뇌 차례(활동 id 사전 순)로 둔다 — 제품 차례를 뺀다(설계 주인 11-17 답 3)", "  entries = gamesBehind(checkOrdered(listed, byId, shift, stands), byId);\n", "  entries = gamesBehind(listed, byId);\n"],
  [
    '점검 칸 넷',
    "제품 차례에서 시험 형식과 쓰기를 바꾼다",
    "export const CHECK_ORDER = Object.freeze(['world.position.check', 'world.mock', 'topik2-writing-53', 'world.speaking.check']);",
    "export const CHECK_ORDER = Object.freeze(['world.position.check', 'topik2-writing-53', 'world.mock', 'world.speaking.check']);",
  ],
  [
    '점검 칸 넷',
    "제품 차례로 가를 때 두뇌의 맞춘 목표 수를 보지 않는다 — 목표를 맞춘 줄이 앞서지 못한다",
    "  -(entry.goals ?? 0),\n",
    "",
  ],
  [
    '점검 칸 넷',
    "쓰기에 한 가지 고치기의 목표를 싣지 않는다",
    "        goals: [...areaGoal(week, 'writing'), { kind: 'practiceNeed', id: writing.focus }],\n",
    "        goals: areaGoal(week, 'writing'),\n",
  ],
  [
    '점검 칸 넷',
    "말하기에 다음 영역의 목표를 싣지 않는다",
    "      ? { describe: { key: 'speaking', slots: { type: speaking.type, untried: speaking.untried } }, goals: areaGoal(week, 'speaking') }\n",
    "      ? { describe: { key: 'speaking', slots: { type: speaking.type, untried: speaking.untried } }, goals: [] }\n",
  ],
  [
    '점검 칸 넷',
    "짧은 진단에 다음 영역의 목표를 싣지 않는다",
    "    { describe: start ? 'start' : 'recheck', goals: areaGoal(week, 'recheck') },\n",
    "    { describe: start ? 'start' : 'recheck' },\n",
  ],
  [
    '점검 칸 넷',
    "다음 영역이 아닌 점검 칸 활동에도 영역 목표를 싣는다",
    "  week?.examPlan?.next?.area === area ? [{ kind: `plan.area.${area}` }] : [];\n",
    "  week?.examPlan?.next?.area ? [{ kind: `plan.area.${week.examPlan.next.area}` }] : [];\n",
  ],
  [
    '점검 칸 넷',
    "이번 주에 시험 형식 판을 했어도 시험 형식 줄을 세운다",
    "  if (!mock || mock.done === true || !Number.isFinite(mock.minutes)) return null;\n",
    "  if (!mock || !Number.isFinite(mock.minutes)) return null;\n",
  ],
  [
    '점검 칸 넷',
    "시험 형식의 분을 싣지 않는다 — 시간 설정에 걸리지 않는다",
    "      minutes: mock.minutes,\n",
    "",
  ],
  [
    '점검 칸 넷',
    "시험 형식의 소리 요구를 버린다 — 소리를 끈 날 듣기가 든 판이 선다",
    "      audioRequired: mock.audioRequired === true,\n",
    "      audioRequired: false,\n",
  ],
  [
    '점검 칸 넷',
    "말하기가 소리를 요구하지 않는다 — 소리를 끈 날 말하기 줄이 선다",
    "    goals: ['exam', 'prepare', 'speaking'],\n    audioRequired: true,\n",
    "    goals: ['exam', 'prepare', 'speaking'],\n    audioRequired: false,\n",
  ],
  [
    '점검 칸 넷',
    "이번 주에 여섯 유형을 다 해 본 말하기에도 칸이 있는 문장을 고른다 — 칸이 틀려 줄이 서지 않는다",
    "    speaking.untried > 0\n",
    "    speaking.untried >= 0\n",
  ],
  [
    '점검 칸 넷',
    "쓰기 줄의 이번 주 몫 막이를 뺀다 — 쓰기가 계획을 넘어 매일 서고 말하기 차례가 오지 않는다(이레 측정 · 설계 주인 11-17 다시 여쭘의 답 1)",
    "  if (!writing || typeof writing.routeId !== 'string' || !areaLeft(week, 'writing')) return null;\n",
    "  if (!writing || typeof writing.routeId !== 'string') return null;\n",
  ],
  [
    '점검 칸 넷',
    "말하기 줄의 이번 주 몫 막이를 뺀다",
    "  if (!speaking || typeof speaking.routeId !== 'string' || !areaLeft(week, 'speaking')) return null;\n",
    "  if (!speaking || typeof speaking.routeId !== 'string') return null;\n",
  ],
  // 보탬을 막는 몫(끝 판 검수 GPT GE1 — 설계 주인 11-17 오후 답): 계획이 낸 넷을 고르게 본다. 쓰기 항을 빼는 변형은 동등 변형이라 두지 않는다
  // (보탬도 쓰기 값이 있어야 서고, 그 값이 있으면 쓰기 몫이 남은 날 쓰기 줄이 넘어간다 — world-today.mjs checkLeft 주석).
  [
    '점검 칸 넷',
    "보탬을 막는 몫이 다시 확인을 보지 않는다 — 진단이 낼 문항이 없는 날 다시 확인 몫이 남았는데 보탬이 선다(장면 나 · GPT GE1)",
    "  areaLeft(week, 'recheck') || mockLeft(week) || areaLeft(week, 'writing') || areaLeft(week, 'speaking');\n",
    "  mockLeft(week) || areaLeft(week, 'writing') || areaLeft(week, 'speaking');\n",
  ],
  [
    '점검 칸 넷',
    "보탬을 막는 몫이 시험 형식을 보지 않는다 — 판의 분을 읽지 못한 날 시험 형식 몫이 남았는데 보탬이 선다(장면 나)",
    "  areaLeft(week, 'recheck') || mockLeft(week) || areaLeft(week, 'writing') || areaLeft(week, 'speaking');\n",
    "  areaLeft(week, 'recheck') || areaLeft(week, 'writing') || areaLeft(week, 'speaking');\n",
  ],
  [
    '점검 칸 넷',
    "보탬을 막는 몫이 말하기를 보지 않는다 — 말하기 값이 없는 날 말하기 몫이 남았는데 보탬이 선다(장면 나)",
    "  areaLeft(week, 'recheck') || mockLeft(week) || areaLeft(week, 'writing') || areaLeft(week, 'speaking');\n",
    "  areaLeft(week, 'recheck') || mockLeft(week) || areaLeft(week, 'writing');\n",
  ],
  [
    '점검 칸 넷',
    "소리 때문에 계획에서 빠진 말하기를 남은 몫으로 본다(되돌린 안 1) — 소리를 끈 주에 보탬 대신 빈 점검 칸이 된다(장면 가)",
    "  areaLeft(week, 'recheck') || mockLeft(week) || areaLeft(week, 'writing') || areaLeft(week, 'speaking');\n",
    "  areaLeft(week, 'recheck') || mockLeft(week) || areaLeft(week, 'writing') || areaLeft(week, 'speaking') || Boolean(week?.examPlan?.notes?.includes('speaking-audio-off'));\n",
  ],
  [
    '점검 칸 넷',
    "시험 형식 몫이 이번 주에 한 판을 가리지 않는다 — 판을 마친 주에도 몫이 남은 것으로 보아 보탬이 서지 않는다(장면 가)",
    "const mockLeft = week => Boolean(week?.mock) && week.mock.done !== true;\n",
    "const mockLeft = week => Boolean(week?.mock);\n",
  ],
  [
    '점검 칸 넷',
    "시험 형식 판이 없는 주도 몫이 남은 것으로 본다 — 시험 형식을 낼 수 없는 주에 보탬이 서지 않는다",
    "const mockLeft = week => Boolean(week?.mock) && week.mock.done !== true;\n",
    "const mockLeft = week => week?.mock?.done !== true;\n",
  ],
  [
    '점검 칸 넷',
    "보탬이 몫을 보지 않고 넘길 줄만 본다 — 몫이 남았는데 넘길 줄이 없는 날에도 보탬이 선다(장면 나 · GPT GE1)",
    "    if (checks.length === 0 && !checkLeft(week)) checks.push(writingFixActivity(week, normalized));\n",
    "    if (checks.length === 0) checks.push(writingFixActivity(week, normalized));\n",
  ],
  [
    '점검 칸 넷',
    "몫을 남은 수가 아니라 계획 수로 본다 — 채운 영역도 남은 것으로 본다",
    "  return Boolean(row) && row.remaining > 0;\n",
    "  return Boolean(row) && row.planned > 0;\n",
  ],
  [
    '점검 칸 넷',
    "보탬이 다른 줄이 설 수 있는 날에도 선다 — 이번 주 쓰기에서 열린 고치기가 말하기를 민다(설계 주인 11-17 다시 여쭘의 답 2)",
    "    if (checks.length === 0 && !checkLeft(week)) checks.push(writingFixActivity(week, normalized));\n",
    "    checks.push(writingFixActivity(week, normalized));\n",
  ],
  [
    '점검 칸 넷',
    "보탬을 세우지 않는다 — 몫이 모두 찬 날 이번 주에 열린 고치기가 다음 주까지 식는다",
    "    if (checks.length === 0 && !checkLeft(week)) checks.push(writingFixActivity(week, normalized));\n",
    "",
  ],
  [
    '점검 칸 넷',
    "보탬이 이번 주 쓰기에서 열린 고치기인지 보지 않는다 — 지난주에 열린 고치기도 선다",
    "  if (!(at >= bounds.start && at < bounds.end)) return null;\n",
    "",
  ],
  // ── 점검 칸 돌리기(4-4d — 설계 주인 11-17 저녁 답 1): 밀린 날 수만큼 넘길 수 있는 줄을 돌린다. 이레 측정의 장면 셋이 잡는다. ──
  [
    '점검 칸 돌리기',
    '밀린 날 수를 늘 0으로 둔다 — 하지 않은 줄이 이레 내내 맨 앞에 선다(시험 형식만 하지 않는 학생 장면이 잡는다)',
    '  return Math.max(0, day - 1 - done);\n',
    '  return 0;\n',
  ],
  [
    '점검 칸 돌리기',
    '「− 1」을 뺀다 — 줄을 따르는 학생도 첫날부터 돈다(따르는 학생 장면이 잡는다)',
    '  return Math.max(0, day - 1 - done);\n',
    '  return Math.max(0, day - done);\n',
  ],
  [
    '점검 칸 돌리기',
    '시험 형식 판을 한 수로 세지 않는다 — 시험 형식을 한 학생도 다음 날부터 하루씩 밀린다',
    '  let done = mock;\n',
    '  let done = 0;\n',
  ],
  ["점검 칸 돌리기", "잠긴 줄도 돌린다 — 조건에 걸린 줄이 오늘의 줄 자리에 선다", "  const open = sorted.filter(entry => !entry.locked && stands(entry));\n", "  const open = sorted;\n"],
  // ── 복습 칸의 게임(4-6e-1 — 단계4_계획 §25-1): 장면 시험(qa/atlas-next-home.test.mjs의 4-6e-1 절)이 잡는다. ──
  [
    '게임',
    '단위마다 하나를 풀어 돌아온 단위가 든 문항을 모두 넘긴다',
    '          const fresh = row.due.filter(unit => !holder.has(unit) && !owned(unit));\n',
    '          const fresh = row.due.filter(unit => !owned(unit));\n',
  ],
  [
    '게임',
    '게임 활동에 목표를 넘긴다 — 맞춘 목표 수가 할 것의 수보다 먼저 갈라 생활 복습을 앞지른다',
    "    if (items.length) out.push({ ...activity('again', game.open, {}, items, settings), assigned: Object.freeze(assigned) });\n",
    "    if (items.length) out.push({ ...activity('again', game.open, { goals: goalsOf(game.open, settings) }, items, settings), assigned: Object.freeze(assigned) });\n",
  ],
  [
    '게임',
    '배정 단위 대신 전체 단위로 이유 짓기 — 두뇌가 문항의 모든 단위로 지은 이유(짧은 연습 몫 S340)를 게임 줄이 그대로 말한다(GB2 결정)',
    "  if (open.route === 'game') return entry.tier === 1 ? gameWhy(entry, act, { say, due, lang }) : null;\n",
    "  if (open.route === 'game') return entry.tier === 1 ? entry.why : null;\n",
  ],
  [
    '게임',
    '맡은 단위에 이름이 없으면 다른 활동 몫의 이름을 빌린다 — 두뇌의 이유로 물러선다(GB2 결정 2)',
    '  return { ...why, line: line || (Object.hasOwn(GAME_NAMELESS, lang) ? GAME_NAMELESS[lang] : GAME_NAMELESS.ko) };\n',
    '  return line ? { ...why, line } : entry.why;\n',
  ],
  [
    '게임',
    '맡은 단위의 이름을 say에 넘기지 않는다 — 셸 이름표는 단위 이름을 몰라 늘 이름 없는 줄이 된다',
    '  const line = named ? quiet(() => say(why, id => (id === named.unit ? named.label : null))) : null;\n',
    '  const line = named ? quiet(() => say(why)) : null;\n',
  ],
  [
    '게임',
    '놓친 적이 있어도 unit.due로 짓는다 — 두뇌 dueReason과 다른 꼴',
    '  return row.lapses > 0\n',
    '  return false\n',
  ],
  [
    '게임',
    '짧은 연습 먼저를 뺀다 — 짧은 연습 풀의 단위도 게임이 함께 센다',
    '  const owned = unit => taken.life.has(unit) || taken.practice.has(unit);\n',
    '  const owned = unit => taken.life.has(unit);\n',
  ],
  [
    '게임',
    '생활 먼저를 뺀다 — 그날 생활 복습이 실은 단위도 게임이 함께 센다',
    '  const owned = unit => taken.life.has(unit) || taken.practice.has(unit);\n',
    '  const owned = unit => taken.practice.has(unit);\n',
  ],
  [
    '게임',
    '게임 사이 단위 나눔을 뺀다 — 앞 게임이 맡은 단위를 뒤 게임이 다시 센다',
    '          if (pure && row.due.some(unit => owned(unit) || (holder.has(unit) && holder.get(unit) !== board))) continue;\n          const fresh = row.due.filter(unit => !holder.has(unit) && !owned(unit));\n',
    '          if (pure && row.due.some(unit => owned(unit))) continue;\n          const fresh = row.due.filter(unit => holder.get(unit) !== board && !owned(unit));\n',
  ],
  [
    '게임',
    '첫 훑기에서 같은 게임이 앞에서 맡은 단위도 다른 활동 몫으로 센다 — 함께 실은 문항이 밀려 다른 활동 몫 문항을 고른다',
    '          if (pure && row.due.some(unit => owned(unit) || (holder.has(unit) && holder.get(unit) !== board))) continue;\n',
    '          if (pure && row.due.some(unit => owned(unit) || holder.has(unit))) continue;\n',
  ],
  [
    '게임',
    '다른 활동이 맡은 단위가 없는 문항 먼저를 뺀다 — 두뇌가 다른 활동 몫의 단위로 이유를 짓는다',
    '    for (const pure of [true, false])\n',
    '    for (const pure of [false])\n',
  ],
  ["게임", "게임 뒤로 보내기를 뺀다 — 두뇌의 사전 순 차례로 게임이 생활 복습 · 짧은 연습을 앞지른다", "  entries = gamesBehind(checkOrdered(listed, byId, shift, stands), byId);\n", "  entries = checkOrdered(listed, byId, shift, stands);\n"],
  [
    '게임',
    '게임 뒤로 보내기가 목표 수 · 할 것의 수까지 본다 — 맡은 단위가 많은 게임이 앞에 남는다',
    '    const [locked, fact, tier] = brainKey(entry);\n    const key = `${locked}|${fact}|${tier}`;\n',
    "    const key = brainKey(entry).join('|');\n",
  ],
  ['게임', '층 2의 게임도 줄로 세운다', "  if (open.route === 'game') return entry.tier === 1 ? gameWhy(entry, act, { say, due, lang }) : null;\n", "  if (open.route === 'game') return entry.tier <= 2 ? gameWhy(entry, act, { say, due, lang }) : null;\n"],
  [
    '게임',
    '상한 날에도 게임 줄을 세운다',
    "  if (open.route === 'lesson') {\n",
    "  if (open.route === 'game' && entry.tier === 1) return entry.why;\n  if (open.route === 'lesson') {\n",
  ],
  [
    '게임',
    '소리를 끈 날 게임을 잠그지 않고 뺀다 — 게임에만 돌아온 단위가 있는 날이 조건에 걸린 날이 아니라 다 한 날로 보인다',
    "    if (items.length) out.push({ ...activity('again', game.open, {}, items, settings), assigned: Object.freeze(assigned) });\n",
    "    if (items.length && settings.audioAvailable !== false) out.push({ ...activity('again', game.open, {}, items, settings), assigned: Object.freeze(assigned) });\n",
  ],
  [
    '게임',
    '오늘 공부 칸에 자유 게임을 넘긴다',
    "    if (items.length) out.push({ ...activity('again', game.open, {}, items, settings), assigned: Object.freeze(assigned) });\n",
    "    if (items.length) out.push({ ...activity('new', game.open, {}, items, settings), assigned: Object.freeze(assigned) });\n",
  ],
  [
    '게임',
    '손님에게 닫힌 게임을 빼지 않고 잠가 넘긴다 — 그날을 조건에 걸린 날로 센다',
    '    if (!gameId || candidate.available === false) continue;\n',
    '    if (!gameId) continue;\n',
    GAMES_FILE,
  ],
  [
    '게임',
    '환승 난도를 목표 급으로만 정한다 — 저장한 난도를 보지 않는다',
    '          : SUBWAY_ITEMS[subwayLevel({ saved: savedSubwayLevel(storage), grade: settings?.targetGrade })];\n',
    '          : SUBWAY_ITEMS[subwayLevel({ grade: settings?.targetGrade })];\n',
    GAMES_FILE,
  ],
  [
    '게임',
    '환승 문항을 옛 후보 함수의 급 거름으로 되돌린다 — 게임이 내지 않는 결정도 싣는다',
    '          : SUBWAY_ITEMS[subwayLevel({ saved: savedSubwayLevel(storage), grade: settings?.targetGrade })];\n',
    '          : Object.freeze((candidate.targets ?? []).map(targetRow));\n',
    GAMES_FILE,
  ],
  ["짧은 연습 대표 문항","대표 문항을 고를 때 두뇌가 낼 수 있는지 보지 않는다 — 오늘 이미 내고 건너뛴 단위가 든 문항이 대표가 되어 한도를 채운 날 줄이 사라진다(5-3 ② 여덟째 검수 GC4)","    .sort((a, b) => a.held - b.held || a.unknown - b.unknown || a.at - b.at)\n","    .sort((a, b) => a.unknown - b.unknown || a.at - b.at)\n"],
  ["짧은 연습 대표 문항","대표 문항을 고를 때 기억이 없는 단위 수를 보지 않는다 — 낼 수 있는지 모르는 날 새 단위가 든 문항이 대표가 된다(여섯째 검수 GF1 · 여덟째 검수 GC4)","    .sort((a, b) => a.held - b.held || a.unknown - b.unknown || a.at - b.at)\n","    .sort((a, b) => a.held - b.held || a.at - b.at)\n"],
  ["짧은 연습 대표 문항","홈 계획이 두뇌가 낼 수 있는 문항을 묻지 않는다 — 한도를 채운 날 막힌 문항이 대표가 되어 줄이 사라진다(여덟째 검수 GC4)","    servable: engine ? keys => servableItems(coach, keys) : null,\n",""],
  ["짧은 연습 대표 문항","짧은 연습 줄이 받은 낼 수 있는 문항 표를 대표 고르기에 넘기지 않는다(여덟째 검수 GC4)","        knownUnits,\n        can: canServe,\n","        knownUnits,\n"],
  ["짧은 연습 후보","문항 하나가 든 돌아온 단위를 모두 맡는다 — 두 단위가 돌아온 능력의 할 것이 하나로 세어져 한 단위만 돌아온 능력과 같아진다(5-3 ② 여덟째 검수 GH3)","      owner.set(free[0], item);\n","      for (const unit of free) owner.set(unit, item);\n"],
  ["짧은 연습 후보","빈 단위가 없는 문항을 앞 문항의 단위를 옮기지 않고 뺀다 — 한 단위만 든 문항이 그 단위의 대표가 되지 못하고(여덟째 검수 GH3), 막힌 문항이 낼 수 있는 문항의 자리를 차지하며(i 검수 GH170), 대표 셋이 될 판이 둘에 그친다(i 검수 GH173)","    for (const unit of due) {\n      if (seen.has(unit)) continue;\n","    for (const unit of []) {\n      if (seen.has(unit)) continue;\n"],
  ["짧은 연습 후보","후보를 단위를 맡은 차례로 둔다 — 넣는 차례(낼 수 있는 문항 · 기억이 있는 문항 먼저)와 어긋나 그런 문항이 뒤로 밀린다(여덟째 검수 GH3)","      const items = order.filter(item => seated.has(item));\n","      const items = [...seated];\n"],
  ["짧은 연습 후보","자리가 없으면 앞 문항의 단위를 빼앗는다 — 뒤 문항 때문에 앞에 넣은 문항이 빠진다(설계 주인 11-30)","      if (seat(owner.get(unit), owner, seen)) {\n","      if (true) {\n"],
  ["짧은 연습 후보","앞 문항을 빈 단위로만 옮긴다 — 두 번 옮겨야 자리가 나는 판에서 대표가 모자란다(i 검수 GH173)","      if (seat(owner.get(unit), owner, seen)) {\n","      if (seat(owner.get(unit), owner, new Set(owner.keys()))) {\n"],
  ["짧은 연습 후보","항목 사이에서도 돌아온 단위를 나눠 맡는다 — 다른 항목이 맡은 단위는 이 항목의 대표가 되지 못한다(설계 주인 11-30 — 대표는 항목 안에서 고른다)","    if (!owners.has(item.skillId)) owners.set(item.skillId, new Map());\n","    if (!owners.has(item.skillId)) owners.set(item.skillId, owners.get(order[0].skillId) ?? new Map());\n"],
  ["짧은 연습 줄","짧은 연습 제목에 능력 이름이 없으면 내부 능력 id를 쓴다(5-3 ② 여덟째 검수 GH5)","  return typeof name === 'string' && name ? `${kind} · ${name}` : kind;\n","  return `${kind} · ${name || skillId}`;\n"],
  ["게임 줄 대표 문항","게임 줄이 대표 문항을 고를 때 두뇌가 낼 수 있는지 보지 않는다 — 한도를 채운 날 막힌 문항이 그 단위를 맡아 게임의 복습 줄이 사라진다(GC4와 같은 종류 — 아홉째 검수 준비의 같은 종류 훑기)","    boards.push({ game, steps: [rows.filter(row => !blocked(row)), rows.filter(blocked)], picked: new Set(), items: [], assigned: [] });\n","    boards.push({ game, steps: [rows, []], picked: new Set(), items: [], assigned: [] });\n"],
  ["게임 줄 대표 문항","홈 계획이 게임 줄에 낼 수 있는 문항 표를 넘기지 않는다(GC4와 같은 종류 — 아홉째 검수 준비의 같은 종류 훑기)","          practice: practiceUnits(pool, dueUnits, itemUnits, servable),\n        },\n        servable,\n","          practice: practiceUnits(pool, dueUnits, itemUnits, servable),\n        },\n"],
  ["게임 줄 대표 문항","게임 줄의 낼 수 있는지 물음이 돌아온 단위가 없는 문항까지 묻는다(아홉째 검수 준비의 같은 종류 훑기)","servable(rows.filter(row => row.due.length).map(row => row.itemKey))","servable(rows.map(row => row.itemKey))"],
  ["게임 줄 대표 문항","짧은 연습이 오늘 낼 수 없는 문항의 단위도 쥔다 — 짧은 연습 문항이 모두 막힌 날 그 단위를 낼 수 있는 게임 문항이 맡지 못한다(P2 · 아홉째 검수 준비 · 설계 주인 11-30)","          practice: practiceUnits(pool, dueUnits, itemUnits, servable),\n","          practice: unitsOfItems(pool, itemUnits),\n"],
  ["게임 줄 대표 문항","짧은 연습이 쥐는 단위를 낼 수 있는 문항으로 거르지 않는다(P2 · 아홉째 검수 준비 · 설계 주인 11-30)","    pool.filter(item => can.get(item?.itemKey) !== false),\n","    pool,\n"],
  ["게임 줄 대표 문항","막힌 문항도 첫 걸음에 둔다 — 게임마다 낼 수 있는 문항을 먼저 보기만 하면 앞 게임의 막힌 문항이 뒤 게임의 낼 수 있는 문항보다 먼저 단위를 가져가고(i 검수 GH236 · O249), 게임 안에서도 막힌 문항이 첫 훑기에서 그 게임의 단위를 가져간다(i 검수 GH233)","    boards.push({ game, steps: [rows.filter(row => !blocked(row)), rows.filter(blocked)], picked: new Set(), items: [], assigned: [] });\n","    boards.push({ game, steps: [[...rows.filter(row => !blocked(row)), ...rows.filter(blocked)], []], picked: new Set(), items: [], assigned: [] });\n"],
  ["게임 줄 대표 문항","둘째 걸음이 다른 게임이 맡은 단위를 다른 활동 몫으로 보지 않는다 — 다른 게임 몫을 함께 실은 막힌 문항을 첫 훑기에서 고른다(설계 주인 11-30 (나))","          if (pure && row.due.some(unit => owned(unit) || (holder.has(unit) && holder.get(unit) !== board))) continue;\n","          if (pure && row.due.some(unit => owned(unit) || (step === 0 && holder.has(unit) && holder.get(unit) !== board))) continue;\n"],
  ["게임 줄 대표 문항","둘째 걸음이 앞 게임 몫만 다른 활동 몫으로 본다 — 뒤 게임이 첫 걸음에서 맡은 단위를 함께 실은 막힌 문항을 첫 훑기에서 고른다(설계 주인 11-30 (나))","          if (pure && row.due.some(unit => owned(unit) || (holder.has(unit) && holder.get(unit) !== board))) continue;\n","          if (pure && row.due.some(unit => owned(unit) || (holder.has(unit) && boards.indexOf(holder.get(unit)) < boards.indexOf(board)))) continue;\n"],
  ["게임 줄 대표 문항","낼 수 있는지 묻지 못한 게임의 문항을 둘째 걸음에 둔다 — 목록 차례로 앞 게임이 맡을 단위를 뒤 게임의 낼 수 있는 문항이 가져간다(설계 주인 11-30 (나))","    const blocked = row => can instanceof Map && can.get(row.itemKey) === false;\n","    const blocked = row => !(can instanceof Map) || can.get(row.itemKey) === false;\n"],
  ["게임 줄 대표 문항","게임 줄의 후보를 게임의 문항 차례로 둔다 — 맡은 차례(첫 걸음의 낼 수 있는 문항 먼저)와 어긋난다(설계 주인 11-30 (나))","    if (items.length) out.push({ ...activity('again', game.open, {}, items, settings), assigned: Object.freeze(assigned) });\n","    if (items.length) out.push({ ...activity('again', game.open, {}, game.items.filter(item => items.some(one => one.itemKey === item.itemKey)).map(item => ({ itemKey: item.itemKey })), settings), assigned: Object.freeze(assigned) });\n"],
  ["게임 줄 대표 문항","게임 활동을 목록의 거꾸로 넘긴다 — 활동 차례는 목록 차례다(설계 주인 11-30 (나))","  for (const { game, items, assigned } of boards)\n","  for (const { game, items, assigned } of [...boards].reverse())\n"],
  // ── 5-3 ② j 검수 판정의 변형 줄(대체 설계 검토 A2 ~ A8 · B · C · j 검수 N265) ──
  ["짧은 연습 시간", "짧은 연습 · 숙제 연습의 어림 시간을 풀 수로 센다 — 오늘 여섯 문항만 낼 수 있는 날 5분을 고른 학생의 줄을 잠근다(j 검수 H122 · 대체 설계 검토 B)", "  const open = can instanceof Map ? items.filter(item => can.get(item?.itemKey) !== false) : items;\n", "  const open = items;\n"],
  ["짧은 연습 시간","숙제 줄에 「오늘 낼 수 있는가」 표를 넘기지 않는다 — 숙제 줄의 시간과 길이 풀 수로 선다(j 검수 H122 · L-2 · 대체 설계 검토 B · C)","        length: Number.isInteger(practiceLength) && practiceLength > 0 ? practiceLength : 5,\n        can: canServe,\n","        length: Number.isInteger(practiceLength) && practiceLength > 0 ? practiceLength : 5,\n"],
  ["숙제의 길","홈 숙제 줄이 오늘 거름 없이 길을 고른다 — 짧은 연습이 모두 막힌 날 계획 판 단추와 다른 길을 연다(j 검수 L-2 · 대체 설계 검토 C)","    const way = todayRoute(route, true, can);\n","    const way = todayRoute(route, true);\n"],
  ["게임 줄 대표 문항","맡은 단위가 막힌 문항에서 맡았는지를 들지 않는다 — 게임 줄의 말이 오늘 그 게임에 나오지 않는 단위를 고른다(j 검수 N265)","            board.assigned.push(Object.freeze({ unit, label: row.labels.get(unit), ready: step === 0 }));\n","            board.assigned.push(Object.freeze({ unit, label: row.labels.get(unit), ready: true }));\n"],
  ["게임 줄 대표 문항","게임 줄의 말이 막힌 문항에서 맡은 단위도 고른다 — 오늘 그 게임에 나오지 않는 단위의 이름을 말한다(j 검수 N265)","  const mine = act.assigned.filter(row => rows.has(row.unit) && row.ready !== false);\n","  const mine = act.assigned.filter(row => rows.has(row.unit));\n"],
  ["오늘 갈 길","오늘 거름을 걸지 않는다 — 처음 보는 짧은 연습이 모두 막힌 날도 짧은 연습이다(j 검수 L-2 · 대체 설계 검토 C)","  if (items.length && items.some(can)) {","  if (items.length) {","world-home-games.mjs"],
  ["오늘 갈 길","낼 수 있는지 모르면 막는다 — 묻지 못한 날 짧은 연습과 게임이 사라진다(j 검수 L-2)","  const can = item => !(served instanceof Map) || served.get(item?.itemKey) !== false;\n","  const can = item => served instanceof Map && served.get(item?.itemKey) !== false;\n","world-home-games.mjs"],
  ["오늘 갈 길","짧은 연습이 모두 막히면 게임 대신 길 없음이다 — 계획 판 단추는 게임인데 「이 항목 연습하기」와 홈 숙제 줄에 길이 없다(j 검수 L-2 · 대체 설계 검토 C)","  const game = audioAvailable ? games[0] : undefined;\n","  const game = audioAvailable && !items.length ? games[0] : undefined;\n","world-home-games.mjs"],
  ["오늘 갈 길","소리를 끈 날에도 게임을 단다(§25-6 · j 검수 L-2)","  const game = audioAvailable ? games[0] : undefined;\n","  const game = games[0];\n","world-home-games.mjs"],
  ["오늘 갈 길","게임을 짧은 연습보다 먼저 단다(§25-6 · j 검수 L-2)","  if (items.length && items.some(can)) {","  if (audioAvailable && games.length) return Object.freeze({ route: 'game', skillId: route.skillId, gameId: games[0].gameId, id: games[0].id, game: games[0], free: games[0].free, games });\n  if (items.length && items.some(can)) {","world-home-games.mjs"],
  // ── 5-3 ② 게임 문항의 오늘 거름(설계 주인 11-30 16시 40분 「C에 더할 것」) ──
  ["오늘 갈 길","게임에 오늘 거름을 걸지 않는다 — 문항이 모두 막힌 게임으로 길을 단다(설계 주인 11-30 16시 40분)","route.games.filter(game => Array.isArray(game?.items) && game.items.some(can))","route.games.filter(game => Array.isArray(game?.items))","world-home-games.mjs"],
  ["숙제의 길","길이 없는 숙제 줄도 짧은 연습 후보를 낸다 — 짧은 연습과 게임이 모두 막힌 날 홈 숙제 줄이 막힌 문항으로 선다(설계 주인 11-30 16시 40분)","    const items = !way\n      ? []\n      : Array.isArray(way.free)\n        ? way.free\n","    const items = Array.isArray(way?.free)\n        ? way.free\n"],
  ["숙제의 길", "낼 수 있는가 표가 숙제 능력의 길 열쇠(routeKeys — 짧은 연습 · 게임 문항)를 묻지 않는다 — 홈 풀 밖의 숙제 짧은 연습 문항과 막힌 게임을 낼 수 있다고 본다(설계 주인 11-30 16시 40분 · 22시 10분 · k 검수 J149)", "  const routeOf = reader; // 길 표의 읽개 — todayActivities가 한 번 받아 넘긴다\n", "  const routeOf = null;\n"],
  ["숙제의 길","홈의 표가 숙제 능력 길의 게임 문항만 묻는다 — 홈 풀 밖의 숙제 짧은 연습 문항을 낼 수 있다고 보아 막힌 짧은 연습을 고른다(k 검수 J149 · 설계 주인 11-30 22시 10분)","  if (typeof routeOf === 'function') for (const skillId of asked) for (const key of routeKeys(quiet(() => routeOf(skillId)))) keys.add(key);\n","  if (typeof routeOf === 'function') for (const skillId of asked) for (const game of quiet(() => routeOf(skillId))?.games ?? []) for (const item of game.items ?? []) keys.add(item.itemKey);\n"],
  ["오늘 갈 길","게임 차례에서 돌아온 단위 조건을 뺀다 — 첫 게임의 낼 수 있는 새 문항이 모두 돌아온 단위에 걸린 날 홈 숙제 줄의 후보가 빈다(k 검수 J365 · 설계 주인 11-30 22시 10분)","  const games = Object.freeze([...open.filter(game => freeOf(game).some(can)), ...open.filter(game => !freeOf(game).some(can))]);\n","  const games = Object.freeze(open);\n","world-home-games.mjs"],
  ["숙제의 길","홈 숙제 줄이 돌아온 단위를 따로 다시 판정한다 — 길 답이 실은 판정(free)을 쓰지 않는다(설계 주인 11-30 22시 10분)","      : Array.isArray(way.free)\n        ? way.free\n        : (game ? game.items","      : (game ? game.items"],
  // ── 5-3 ② k 검수 판정의 변형 줄(어림 시간 — 설계 주인 12-01 0시 30분 · 숙제 줄 후보 — 설계 주인 11-30 22시 10분) ──
  ["짧은 연습 시간","그 항목의 문항 수에 다른 항목의 문항까지 센다(다섯째 검수 E2)","  return all.filter(item => item?.skillId === skillId);\n","  return all;\n"],
  ["짧은 연습 시간","복습 칸 짧은 연습의 시간만 분량 상한으로 센다(다섯째 검수 E2)","        skillId,\n        minutes: practiceMinutes(practiceSessionItems(pool, routes, skillId), length, listening, can),\n","        skillId,\n        minutes: Math.max(2, Math.ceil(length * (listening ? 0.8 : 0.5))),\n"],
  ["짧은 연습 시간","숙제 연습의 시간만 분량 상한으로 센다(다섯째 검수 E2)","          minutes: practiceMinutes(practiceSessionItems(pool, routes, skillId), length, listening, can),\n","          minutes: Math.max(2, Math.ceil(length * (listening ? 0.8 : 0.5))),\n"],
  ["짧은 연습 시간","어림 시간을 급수 풀로 센다 — 급수 풀 6 · 전체 풀 7 · 분량 7인 듣기 능력을 5분으로 잡아 5분을 고른 학생에게 6분 판의 줄을 세운다(k 검수 R124 · 설계 주인 12-01 0시 30분)","  const all = Array.isArray(routes?.pools?.practice) ? routes.pools.practice : Array.isArray(pool) ? pool : [];\n","  const all = Array.isArray(pool) ? pool : [];\n"],
  ["짧은 연습 시간","「오늘 낼 수 있는가」 표가 실제 판이 받는 풀의 문항을 묻지 않는다 — 급수 풀 밖의 막힌 문항도 어림 시간에 센다(설계 주인 12-01 0시 30분 지을 것 2)","    [...items, ...session].filter(","    [...items].filter("],
  ["짧은 연습 시간","복습 칸의 짧은 연습 줄에 길 표를 넘기지 않는다 — 복습 줄의 어림 시간이 급수 풀로 선다(설계 주인 12-01 0시 30분)","        can: canServe,\n        routes: week?.routes,\n","        can: canServe,\n"],
  ["숙제 연습 후보","돌아온 단위가 든 문항을 빼지 않는다 — 그 단위는 복습 칸의 짧은 연습이 맡는다(검토 D3 — 앞 공개판 셸 짝의 갈래)","        : (game ? game.items : (route?.practice ?? [])).filter(item => !returned(item.itemKey));\n","        : (game ? game.items : (route?.practice ?? []));\n"],
  ["숙제 연습 후보","길 답의 판정(free) 대신 고른 길의 문항 전부를 후보로 넘긴다 — 돌아온 단위가 든 문항도 숙제 줄 후보다(k 검수 J365 · 설계 주인 11-30 22시 10분)","        ? way.free\n","        ? (game ? game.items : way.items)\n"],
  ["숙제 연습 후보","처음 보는 문항이 아닌 것도 넘긴다 — 짧은 연습 길의 후보를 짧은 연습 풀 전체에서 고른다","        ? way.free\n","        ? (game ? way.free : (routes?.pools?.practice ?? []).filter(item => item.skillId === skillId && !returned(item.itemKey)))\n"],
  ["오늘 갈 길","숙제 후보에 오늘 거름을 걸지 않는다 — 돌아온 단위가 든 문항만 오늘 낼 수 있는 날 막힌 문항이 후보로 남는다(l 검수 GPT GR1 · GL2 · 설계 주인 12-01 12시 40분)","  const homework = (list, among = null) => ({ free: Object.freeze(list.filter(item => (among === null || among.includes(item)) && can(item))) });\n","  const homework = (list, among = null) => ({ free: Object.freeze(list.filter(item => (among === null || among.includes(item)))) });\n","world-home-games.mjs"],
  ["오늘 갈 길","게임 갈래가 길 답의 후보(free)를 그대로 싣는다 — 짧은 연습 갈래와 달리 막힌 문항이 후보로 남는다(l 검수 GPT GR1 · GL2)","...(Array.isArray(game.free) ? homework(game.free) : {})","...(Array.isArray(game.free) ? { free: game.free } : {})","world-home-games.mjs"],
  ["숙제의 길","길 표의 읽개를 받다 던지면 홈 계산이 멈춘다(l 검수 아르곤 V1)","  const reader = homework && typeof week?.routes?.reader === 'function' ? quiet(() => week.routes.reader()) : null;\n","  const reader = homework && typeof week?.routes?.reader === 'function' ? week.routes.reader() : null;\n"],
  ["숙제의 길","숙제가 없어도 길 표의 읽개를 받는다(l 검수 GPT GV3)","  const homework = engine && Array.isArray(week?.examPlan?.homework) && week.examPlan.homework.length ? week.examPlan.homework : null;\n","  const homework = engine && Array.isArray(week?.examPlan?.homework) ? week.examPlan.homework : null;\n"],
  ["짧은 연습","배열이 아닌 풀로 단위를 세다 멈춘다(l 검수 GPT GV2)","(Array.isArray(items) ? items : []).flatMap(","(items ?? []).flatMap("],
  ["짧은 연습","같은 능력 · 같은 문항 열쇠가 겹쳐 든 풀에서 같은 문항이 복습 후보에 두 번 든다(l 검수 GPT GM1)","    if (keyed.has(key)) return false;\n",""],
  ["다시 그리기", "한 시간 뒤의 다시 그리기를 돈 뒤 시계를 되돌리면 또 건다(l 검수 GPT GM2)", "  if (now >= row.first + HOUR_MS || monoNow() >= row.mono + HOUR_MS) row.ran = true;\n", ""],
  // ── A 전 묶음(설계 주인 12-02 06시 20분 — 5-3 ② l · m 검수의 문 밖 후속) ──
  ["생활 복습 사실", "②의 단위 이름을 첫 ②에서만 찾는다 — 단위 없는 ②가 먼저면 뒤 ②의 단위를 잃는다(5-3 ② m 검수 카본 W1)", "  const unit = named(bridge);\n", "  const unit = named(bridge.slice(0, 1));\n"],
  ["생활 복습 사실", "빈 글 단위도 단위로 싣는다(5-3 ② m 검수 카본 W1)", "typeof item?.unit === 'string' && item.unit.trim() !== ''", "typeof item?.unit === 'string'"],
  ["짧은 연습 시간", "어림 시간에 같은 문항 열쇠를 두 번 센다 — 겹쳐 든 문항으로 판을 부풀려 줄을 잠근다(5-3 ② m 검수 카본 W3 · GPT GN1 · GW1)", "  const count = new Set(open.map(item => item?.itemKey ?? item)).size;\n", "  const count = open.length;\n"],
  ["짧은 연습 시간", "낼 수 있는 문항이 0이면 분량으로 센다 — 오늘 모두 막힌 활동을 분량 전체의 시간으로 잠근다(5-3 ② m 검수 카본 W2)", "(items.length > 0 ? Math.min(length, count) : length)", "(count > 0 ? Math.min(length, count) : length)"],
  ["이유 문장", "빈 문장('')을 받은 숙제 연습 · 생활 복습 · 짧은 연습 줄이 서지 못한다(5-3 ② m 검수 카본 W4)", "Boolean(why) && !why.line && (", "Boolean(why) && why.line == null && ("],
  ["줄이 없음", "줄이 없을 때의 안내가 걸린 까닭을 보지 않는다 — 설정으로 풀 수 없는 활동뿐인 날에도 시간 · 소리를 바꾸라고 한다(5-3 ② l 검수 GPT GV1)", "status === 'unavailable' ? noFitOf(new Set(stuck.map(act => act.blocked))) : ''", "status === 'unavailable' ? NO_FIT : ''"],
  ["점검 칸 돌리기", "점검 칸의 차례를 설 줄이 아닌 후보까지 세어 돌린다 — 이유 문장이 없어 빠질 줄 때문에 같은 줄이 다시 나온다(5-3 ② m 검수 GPT GW3)", "  const open = sorted.filter(entry => !entry.locked && stands(entry));\n", "  const open = sorted.filter(entry => !entry.locked);\n"],
  ["다시 그리기", "예약한 다시 그리기가 돈 것을 기기 시계로만 잰다 — 예약 뒤 시계를 되돌리면 그 한 번을 적지 않고 또 건다(5-3 ② m 검수 GPT GW4)", "  if (now >= row.first + HOUR_MS || monoNow() >= row.mono + HOUR_MS) row.ran = true;\n", "  if (now >= row.first + HOUR_MS) row.ran = true;\n"],
  ["자리 잡기", "요약이 자리를 잡은 뒤에도 기다림(받기 알림 · 타이머)을 남긴다 — 늦게 다시 그리기를 한 번 더 부른다(5-3 ② m 검수 카본 W5)", "    if (settleTimer || offSettle) {\n      stopSettle();\n      settleWait = every;\n      const at = generation;\n      const made = coach;\n      queueMicrotask(() => {\n        if (!disposed && at === generation && coach === made) changed();\n      });\n    }\n    return 'engine';\n", "    return 'engine';\n"],
  // ── B 전 묶음 13(A 전 묶음 검수 Fable F1 · 설계 주인 12-02 12시 40분) ──
  ["자리 잡기", "거둔 기다림의 빚을 내지 않는다 — 홈이 아닌 물음이 먼저 자리를 보면 홈이 다음 refresh까지 「기록 확인 중」이다(B 전 묶음 13)", "      queueMicrotask(() => {\n        if (!disposed && at === generation && coach === made) changed();\n      });\n", ""],
  ["자리 잡기", "빚을 거두는 자리에서 곧바로 낸다 — 물은 그리기 안에서 다시 그리기를 부른다(B 전 묶음 13)", "      queueMicrotask(() => {\n        if (!disposed && at === generation && coach === made) changed();\n      });\n", "      if (!disposed && at === generation && coach === made) changed();\n"],
  ["자리 잡기", "빚을 낼 때 세대 · 코치를 보지 않는다 — 내려놓은 코치의 빚을 낸다(B 전 묶음 13)", "      queueMicrotask(() => {\n        if (!disposed && at === generation && coach === made) changed();", "      queueMicrotask(() => {\n        changed();"],
  ["자리 잡기", "기다림이 없어도 빚을 낸다 — 자리를 볼 때마다 다시 그린다(B 전 묶음 13)", "      });\n    }\n    return 'engine';\n", "      });\n    }\n    queueMicrotask(() => changed());\n    return 'engine';\n"],
  ["자리 잡기", "코치를 내려놓아도 늘어난 기다림 간격이 남는다 — 새로 연 코치의 첫 확인이 늦다(5-3 ② m 검수 카본 W5)", "    settleWait = every; // 새로 열 코치의 첫 확인은 처음 간격부터(m 검수 W5 — 늘어난 간격이 남았다)\n", ""],
  // ── 5-3 ② m 검수 A 전 묶음의 문 밖 줄 ──
  [
    "길 표",
    "단위 읽기 실패도 붙든다 — 실패 때의 빈 답을 길 표가 다시 설 때까지 써 돌아온 단위가 든 처음 보는 문항이 숙제 후보에 남는다(m 검수 GPT GS1)",
    "    if (read === null) return [];\n    unitCache.set(key, read);\n    return read;\n",
    "    unitCache.set(key, read ?? []);\n    return read ?? [];\n",
    GAMES_FILE,
  ],
];

// 시험 묶음 안에서 이 실행기를 불러도 장면 시험이 돌게 NODE_TEST_CONTEXT를 지운다 — 두면 node가 「겹쳐 부른 시험」으로 보고 파일을 하나도
// 돌리지 않은 채 0으로 끝나, 깨지 않은 사본의 확인은 통과하고 모든 변형이 살아남은 것으로 보인다(4-4b 끝 판 GPT GB2 — position-mutants와 같은 고침).
// 통과는 종료 코드 0이면서 통과한 시험이 하나 이상일 때다.
function run(copy, more = [], games = null) {
  const env = { ...process.env, SYNK_TODAY_MODULE: copy, ...(games ? { SYNK_HOME_GAMES_MODULE: games } : {}) };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...scenes, ...more], {
    env,
    encoding: 'utf8',
  });
  return result.status === 0 && /^# pass [1-9]/m.test(result.stdout ?? '');
}

const original = fs.readFileSync(source, 'utf8').replace(/\r\n/g, '\n');
const gamesOriginal = fs.readFileSync(gamesSource, 'utf8').replace(/\r\n/g, '\n');
// 없는 갈래 이름이면 아무 변형도 돌리지 않고 0으로 끝나던 것을 멈춘다(4-4b 끝 판 GPT GB1).
const at = process.argv.indexOf('--갈래');
const only = at >= 0 ? process.argv[at + 1] : null;
const BRANCHES = [...new Set(TODAY_MUTANTS.map(([branch]) => branch))];
if (at >= 0 && !BRANCHES.includes(only)) {
  console.log(`없는 갈래다: ${only ?? '(빈 값)'} — ${BRANCHES.join(' · ')} 가운데 하나를 준다`);
  process.exit(2);
}
const copyOf = tag => path.join(here, '..', `.mutant-world-today-${process.pid}-${tag}.mjs`);

const plain = copyOf('plain');
fs.writeFileSync(plain, original);
let baseline;
try {
  // 깨지 않은 사본은 이번에 돌 갈래의 장면을 모두 돈다(갈래를 주지 않으면 모든 갈래의 장면).
  baseline = run(plain, only ? (BRANCH_SCENES[only] ?? []) : [...new Set(Object.values(BRANCH_SCENES).flat())]);
} finally {
  fs.rmSync(plain, { force: true });
}
if (!baseline) {
  console.log('깨지 않은 사본이 장면 시험에 떨어졌다 — 변형을 돌리지 않는다');
  process.exit(2);
}
// 게임 목록 변형은 따로 적재 길(게임 목록 사본 · 홈 사본의 import 바꾸기 · SYNK_HOME_GAMES_MODULE)을 탄다. 그 길도 깨지 않은 사본으로 먼저
// 통과해야 그 변형들을 돌린다 — 사본을 못 받아 모든 게임 목록 변형이 「잡음」이 되는 일을 막는다.
// 홈은 게임 목록 · 오늘 갈 길(todayRoute — j 검수 L-2) · 길이 볼 열쇠(routeKeys — 설계 주인 11-30 22시 10분)를 그 파일에서 받는다. 깬 사본도
// 같은 이름 셋을 내보낸다.
const GAMES_NAMES = '{ homeGames, routeKeys, todayRoute }';
const GAMES_IMPORT = `import ${GAMES_NAMES} from './${GAMES_FILE}';`;
if (TODAY_MUTANTS.some(([branch, , , , file]) => file && (!only || branch === only))) {
  const plainGames = path.join(here, '..', `.mutant-world-home-games-${process.pid}-plain.mjs`);
  const plainToday = copyOf('plain-games');
  fs.writeFileSync(plainGames, gamesOriginal);
  fs.writeFileSync(plainToday, original.replace(GAMES_IMPORT, `import ${GAMES_NAMES} from './${path.basename(plainGames)}';`));
  let gamesBaseline;
  try {
    gamesBaseline = original.split(GAMES_IMPORT).length === 2 && run(plainToday, [], plainGames);
  } finally {
    fs.rmSync(plainGames, { force: true });
    fs.rmSync(plainToday, { force: true });
  }
  if (!gamesBaseline) {
    console.log('깨지 않은 게임 목록 사본이 장면 시험에 떨어졌다 — 변형을 돌리지 않는다');
    process.exit(2);
  }
}

let survived = 0;
let broken = 0;
let ran = 0;
for (const [index, [branch, name, from, to, file = null]] of TODAY_MUTANTS.entries()) {
  if (only && branch !== only) continue;
  if (file && file !== GAMES_FILE) {
    console.log(`목록 오류 · ${branch} · ${name} — 모르는 파일 ${file}`);
    broken += 1;
    continue;
  }
  const target = file ? gamesOriginal : original;
  const count = target.split(from).length - 1;
  if (count !== 1) {
    console.log(`목록 오류 · ${branch} · ${name} — 바꿀 글이 ${count}번 있다`);
    broken += 1;
    continue;
  }
  const copy = copyOf(index);
  // 게임 목록의 변형: 그 파일의 깬 사본을 만들고, 홈 사본이 그 사본을 부르게 import를 바꾼다.
  const games = file ? path.join(here, '..', `.mutant-world-home-games-${process.pid}-${index}.mjs`) : null;
  const importLine = GAMES_IMPORT;
  if (games && original.split(importLine).length !== 2) {
    console.log(`목록 오류 · ${branch} · ${name} — 홈의 게임 목록 import를 못 찾았다`);
    broken += 1;
    continue;
  }
  if (games) fs.writeFileSync(games, gamesOriginal.replace(from, to));
  fs.writeFileSync(copy, games ? original.replace(importLine, `import ${GAMES_NAMES} from './${path.basename(games)}';`) : original.replace(from, to));
  try {
    ran += 1;
    const caught = !run(copy, BRANCH_SCENES[branch] ?? [], games);
    if (!caught) survived += 1;
    console.log(`${caught ? '잡음' : '살아남음'} · ${branch} · ${name}`);
  } finally {
    fs.rmSync(copy, { force: true });
    if (games) fs.rmSync(games, { force: true });
  }
}
console.log(`변형 ${ran} · 살아남음 ${survived} · 목록 오류 ${broken}`);
if (!ran && !broken) {
  console.log('돌린 변형이 없다 — 목록이나 갈래를 확인한다');
  process.exit(2);
}
process.exit(broken ? 2 : survived ? 1 : 0);
