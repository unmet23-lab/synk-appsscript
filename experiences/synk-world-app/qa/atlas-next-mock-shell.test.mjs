// 4-4d 시험 형식 연습 새 판의 셸 배선(단계4_계획 §21-23의 1 · 5) — world-learning-ui.mjs openMock의 판 셋 검사(지금 판 · 확인 중 · 엔진)와
// 새 길 연습(openMockNext · runMockNext). 여는 곳 넷(알림 시트 · 홈 줄 · 내 위치 단추 · 이번 주 계획 단추)은 모두 education.mock(openMock)을 지난다.
// 새 길 문서는 어느 길로도 옛 코치 'world-mock'을 열지 않는다. 진짜 엔진 코치(손님 메모리 저장소) · 진짜 지도 조각 · 진짜 홈 플래너로 돌리고,
// 홈 코치와 시험 형식 코치는 앱처럼 같은 저장소 열쇠로 연다. 셸 판은 글(HTML)만 본다(qa/atlas-next-plan-shell.test.mjs와 같은 방식).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import * as atlas from '../../../packages/atlas/src/index.mjs';
import { sliceOf } from '../../../packages/atlas/tools/map-ship.mjs';
import { worldPosition } from '../world-position-kit.mjs';
import { worldLearning } from '../world-learning-map.mjs';
import { banksOf, homeBanksOf, planPlanner, positionPlanner } from '../world-atlas-next.mjs';
// 길 표(4-6e-2 — 단계4_계획 §25-3)는 입구가 홈 플래너에 실어 준다. 이 시험의 플래너도 싣는다(게임 목록은 싣지 않는다 — 게임 길은 qa/atlas-next-routes-shell.test.mjs가 본다).
import { createRoutes } from '../world-home-games.mjs';
import { createWorldTodayPlan, todayKey, watchHomePlan } from '../world-today.mjs';
import { todayPractice } from '../world-mock-next.mjs';
import { createPlanLog } from '../world-plan-next.mjs';
import { memoryStorage } from './storage-scenes.mjs';
import STRINGS from '../../brand-opening/world-strings.mjs';

// 변형 시험은 깬 셸 사본을 SYNK_LEARNING_UI_MODULE로 넘긴다. 그 밖에는 원본이다.
const { createWorldEducation } = await import(
  process.env.SYNK_LEARNING_UI_MODULE ? pathToFileURL(process.env.SYNK_LEARNING_UI_MODULE).href : '../world-learning-ui.mjs'
);

const readJson = url => JSON.parse(fs.readFileSync(new URL(url, import.meta.url), 'utf8'));
const INDEX = readJson('../../../packages/atlas/map/index.json');
const UNITS = readJson('../../../packages/atlas/map/units.json');
const WORDS = readJson('../../../packages/atlas/map/words.json');
worldPosition.topik.use(readJson('../world-topik-items.json'));
const PLANNER = Object.freeze({ createWorldTodayPlan, watchHomePlan, todayKey, say: () => '', position: positionPlanner, createRoutes, plan: planPlanner });
const EXAM_T1 = { reasons: ['exam'], primaryReason: 'exam', examType: 'topik1', targetGrade: 2, examDate: '2027-04-18', weeklyMinutes: 120 };
const ko = key => STRINGS[key].ko;
const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
async function until(check, label, ms = 8000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw Error(`기다림이 넘쳤다: ${label}`);
    await tick(10);
  }
}

let stores = 0;
// 판 상자: innerHTML 글을 들고 단추 누르기(위임 click)와 판 안 단추의 click(querySelector로 건 것)을 흉내 낸다. 판 안 단추는 판 글에 그 속성이
// 있을 때만 찾고(문서의 querySelector와 같은 판정), 판 글을 바꾸면 앞 글의 단추에 건 click은 진짜 DOM처럼 사라진다 — 판 글에 없는 단추를 눌러
// 시험이 지나가지 않게 한다(끝 판 검수 카본 B2).
function stage() {
  const clicks = [];
  const handlers = new Map();
  const has = selector => {
    const found = /\[(data-[a-z-]+)(?:="([^"]*)")?\]/.exec(selector);
    if (!found) return true;
    const [, name, value] = found;
    return value === undefined ? new RegExp(`\\s${name}(?=[\\s=>])`).test(box.html) : box.html.includes(`${name}="${value}"`);
  };
  const box = {
    html: '',
    isConnected: true,
    get innerHTML() {
      return this.html;
    },
    set innerHTML(value) {
      this.html = String(value);
      handlers.clear();
    },
    addEventListener(type, fn) {
      if (type === 'click') clicks.push(fn);
    },
    contains: () => true,
    closest: () => null,
    focus() {},
    querySelectorAll: () => [],
    querySelector: selector =>
      has(selector)
        ? {
            focus() {},
            addEventListener(type, fn) {
              if (type === 'click') handlers.set(selector, fn);
            },
          }
        : null,
  };
  box.press = (attr, value = '') => {
    const camel = attr.replace(/^data-/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const button = { dataset: { [camel]: value }, disabled: false, hasAttribute: name => name === attr };
    for (const fn of [...clicks]) fn({ target: { closest: selector => (selector === 'button' ? button : null) } });
  };
  box.tap = selector => {
    const fn = handlers.get(selector);
    assert.ok(fn, `${selector} 단추가 있다`);
    handlers.delete(selector);
    fn();
  };
  return box;
}

// 셸 하나 — life: 생활 판정의 판('engine' · 'failed'). planner: 입구가 플래너를 주는 때(끝내 주지 않으면 확인 중에 머문다). fast: 창의 시계를 30ms로.
// wrap: 홈 코치에 얹을 것(만남 · 요약을 바꿔 열 수 없는 날을 흉내 낸다).
// mockWrap — 시험 형식 코치(world-mock)만 감싼다(저장 · 접기를 시험이 붙잡는 장면). wrap은 홈 코치를 감싼다.
// owner: 학습자(기본 손님) · extra: 셸에 더 넘길 것(학습자 응답 responses 따위 — Fable 끝 판 F7 장면).
function shell({ values = { audio: 'off', ...EXAM_T1 }, life = 'engine', planner = async () => PLANNER, fast = false, wrap = made => made, mockWrap = made => made, mockChanged = null, owner = 'guest', extra = {} } = {}) {
  stores += 1;
  const key = `synk-atlas:mock-shell-${process.pid}-${stores}`;
  const port = atlas.memoryPort();
  const openCoach = async (gameId, banks) => {
    const coach = atlas.createCoach({
      gameId,
      mapData: { index: banks.map(bank => sliceOf(INDEX, bank, WORDS)), units: UNITS, words: WORDS },
      dayOffset: 540,
      host: { guest: true, port, key },
    });
    await coach.ready;
    return coach;
  };
  const opens = [];
  const toasts = [];
  const shown = [];
  // 이 기기의 판 기록(4-4d — 점검 칸의 시험 형식 줄) — 앱처럼 그 코치의 저장소 이름으로 연다(같은 저장소의 코치는 같은 기록).
  const logStorage = memoryStorage();
  const planLog = made => (made ? createPlanLog({ storage: logStorage, store: key }) : null);
  const coaches = [];
  const mockCalls = [];
  const retirers = [];
  const resources = [];
  let box = null;
  const storage = new Map();
  const engine = {
    ...worldLearning,
    engine: {
      ...worldLearning.engine,
      createGame(options) {
        if (options.gameId !== 'world-home-empty') opens.push(options.gameId);
        return worldLearning.engine.createGame(options);
      },
    },
  };
  const node = () => ({
    isConnected: true,
    focus() {},
    closest: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    contains: () => false,
    addEventListener() {},
    insertAdjacentHTML() {},
  });
  const document = {
    visibilityState: 'visible',
    activeElement: null,
    addEventListener() {},
    removeEventListener() {},
    querySelector(selector) {
      const html = shown.at(-1) ?? '';
      for (const stageName of ['data-mock-stage', 'data-position-stage'])
        if (selector.includes(`[${stageName}]`)) return box && html.includes(stageName) ? box : null;
      const found = /\[(data-[a-z-]+)(?:="([^"]*)")?\]/.exec(selector);
      if (!found) return null;
      const [, name, value] = found;
      const hit = value === undefined ? new RegExp(`\\s${name}(?=[\\s=>])`).test(html) : html.includes(`${name}="${value}"`);
      return hit ? node() : null;
    },
  };
  const target = {
    localStorage: { getItem: name => storage.get(name) ?? null, setItem: (name, value) => storage.set(name, String(value)), removeItem: name => storage.delete(name) },
    document,
    addEventListener() {},
    removeEventListener() {},
    setTimeout: fast ? (fn, ms) => setTimeout(fn, Math.min(ms, 30)) : setTimeout,
  };
  const state = { values, panel: null };
  const progress = {
    owner,
    learningProfile: () => ({ profile: { status: 'active', revision: 1, consent: true } }),
    learningProfileValues: () => state.values,
    status: () => ({ phase: 'synced', rejected: false, scoped: false, message: '' }),
    exportSnapshot: () => ({}),
    summary: () => ({ nextLesson: null, resume: false }),
    flush: async () => {},
    hangulReading: () => ({ answer: 'reads' }),
  };
  const home = {
    updateStudy() {},
    toast(text) {
      toasts.push(String(text));
    },
    closePanel() {},
    // 판 자원(판을 닫으면 부르는 정리) — 진짜 홈처럼 다음 판을 열거나 셸을 닫을 때 부른다(연습의 영역 시계가 남지 않게).
    attachPanelResource(resource) {
      resources.push(resource);
    },
    openPanel: () => state.panel,
    showPanel(title, html) {
      shown.push(String(html));
      if (/data-(mock|position)-stage/.test(html)) box = stage();
    },
  };
  const homeNext = {
    async coach() {
      const made = wrap(await openCoach('world-home', homeBanksOf(worldPosition.practice.pool)));
      coaches.push(made);
      return made;
    },
    planner,
    retired: () => () => {},
    life: () => life,
    ask: async () => {},
    judge: () => ({ state: life === 'engine' ? 'engine' : 'old', items: [], ids: [], times: [], upcoming: [], stuck: [] }),
    answers: () => null,
    openGames: () => null,
    packs() {},
    painted() {},
    planLog,
  };
  // 입구의 겉 — 시험 형식 코치(같은 저장소의 world-mock)와 판을 다시 정할 때 부를 함수만.
  const atlasNext = {
    async mockCoach(pool) {
      mockCalls.push(pool.length);
      const made = mockWrap(await openCoach('world-mock', banksOf(pool)));
      coaches.push(made);
      return made;
    },
    retired(coach, fn) {
      const row = { coach, fn, live: true };
      retirers.push(row);
      return () => {
        row.live = false;
      };
    },
  };
  const education = createWorldEducation({
    home,
    getProgress: () => progress,
    engine,
    createPlan: () => ({ selected: null, reason: '' }),
    launchGame() {},
    startLesson() {},
    startReview() {},
    position: worldPosition,
    target,
    homeNext,
    atlasNext,
    ...(mockChanged ? { mockChanged } : {}),
    ...extra,
  });
  return {
    education,
    opens,
    toasts,
    shown,
    state,
    mockCalls,
    box: () => box,
    last: () => shown.at(-1) ?? '',
    homeCoach: () => coaches[0] ?? null,
    planTimes: area => planLog(true).times(area),
    // 판을 닫는다 — 진짜 홈처럼 판 자원을 바로 정리하고 판 조각은 흐려지는 동안(160ms) 문서에 남긴다(검수 s3e1 GB1).
    closeFading() {
      for (const resource of resources.splice(0).reverse())
        try {
          resource?.dispose?.();
        } catch {
          // 닫힌 판의 정리는 다음 정리를 막지 않는다
        }
      state.panel = '';
    },
    retire() {
      for (const row of retirers.filter(entry => entry.live)) row.fn({ reason: 'account' });
    },
    dispose() {
      for (const resource of resources.splice(0))
        try {
          resource?.dispose?.();
        } catch {
          // 닫힌 판의 정리는 다음 정리를 막지 않는다
        }
      education.dispose();
      for (const made of coaches) made.dispose();
    },
  };
}

// 시험 형식 판을 끝까지 푼다(소리를 끈 날 — 읽기만). wrong: 틀린 보기를 고른다. 끝 한 장이 서면 참. submitted: 마지막 영역을 낸 데서 멈춘다 — 낸 뒤
// 판이 그대로면(다음 영역도 끝 한 장도 아님) 끝 한 장이 저장이나 접기를 기다리는 중이라 참.
async function runToEnd(app, { wrong = false, submitted = false } = {}) {
  for (let guard = 0; guard < 400; guard += 1) {
    const html = app.box().html;
    if (html.includes('data-mock-done')) return true;
    if (html.includes('data-mock-between')) {
      app.box().press('data-mock-next-section');
      await tick(0);
      continue;
    }
    if (!html.includes('data-mock-run')) {
      await tick(10);
      continue;
    }
    const marks = [...html.matchAll(/data-mock-go="(\d+)" data-mark="(\w+)"( aria-current="step")?/g)].map(match => ({
      index: Number(match[1]),
      mark: match[2],
      current: Boolean(match[3]),
    }));
    const current = marks.find(row => row.current);
    const choices = [...html.matchAll(/data-mock-choice="([^"]+)"([^>]*)>/g)].filter(match => !/disabled/.test(match[2])).map(match => match[1]);
    if (current && current.mark !== 'answered' && choices.length) {
      const run = /data-mock-run="([^"]+)"/.exec(html)[1];
      const item = worldPosition.mock.pool.find(row => row.id === run);
      const pick = wrong ? choices.find(id => id !== item.correctId) : item.correctId;
      app.box().press('data-mock-choice', pick);
      continue;
    }
    const open = marks.find(row => row.mark !== 'answered');
    if (open) {
      app.box().press('data-mock-go', String(open.index));
      continue;
    }
    app.box().press('data-mock-submit');
    await tick(10);
    if (submitted && app.box().html === html) return true;
  }
  return false;
}

test('열지 못한 판 문서 — openMock은 옛 연습으로 가지 않고 열지 못했다고 알린다(신판 한 길)', async () => {
  const app = shell({ life: 'failed' });
  try {
    await app.education.mock();
    assert.ok(app.toasts.includes(ko('msg.hostOpenFailed')), '열지 못했다고 알린다');
    assert.ok(!app.opens.includes('world-mock'), '옛 코치를 열지 않는다');
    assert.equal(app.mockCalls.length, 0, '시험 형식 코치를 받지 않는다');
    assert.ok(!app.shown.some(html => /data-mock-stage/.test(html)), '연습 판을 열지 않는다');
  } finally {
    app.dispose();
  }
});

test('확인 중 문서 — 판이 설 때까지 한도 안에서 기다린 뒤 「확인 중」으로 알리고, 옛 코치를 열지 않는다(§21-23의 1)', async () => {
  const app = shell({ planner: () => new Promise(() => {}), fast: true });
  try {
    await app.education.mock();
    assert.ok(app.toasts.includes(ko('homeTutor.checking')), '확인 중이라고 알린다');
    assert.ok(!app.opens.includes('world-mock'), '옛 코치를 열지 않는다');
    assert.equal(app.mockCalls.length, 0);
    assert.ok(!app.shown.some(html => /data-mock-stage/.test(html)), '연습 판을 열지 않는다');
  } finally {
    app.dispose();
  }
});

test('엔진 문서 — 새 코치(world-mock)로 안내 · 영역 · 끝 한 장까지 가고, 옛 코치를 열지 않는다 · 끝 한 장의 「다음 연습」은 그날 낼 것이 있는 연습만이다', async () => {
  const app = shell();
  try {
    await until(() => app.homeCoach(), '홈 코치');
    await app.education.mock();
    assert.equal(app.mockCalls.length, 1, '새 길 코치를 한 번 받는다');
    assert.match(app.box().html, /data-mock-intro/, '안내 한 장');
    app.box().tap('[data-mock-start]');
    assert.match(app.box().html, /data-mock-run/, '첫 문항');
    assert.equal(await runToEnd(app, { wrong: true }), true, '끝 한 장');
    assert.ok(!app.opens.includes('world-mock'), '새 길 문서는 옛 코치 world-mock을 열지 않는다');
    const homeCoach = app.homeCoach();
    assert.equal(homeCoach.summary().storage.unfolded, 0, '판을 닫아 손님 요약이 그 답으로 접혔다');
    const links = [...app.box().html.matchAll(/data-position-practice="([^"]+)"/g)].map(match => match[1]);
    const routes = todayPractice({ coach: homeCoach, pool: worldPosition.practice.pool, audioAvailable: false });
    assert.ok(links.length > 0, '틀린 항목의 연습을 잇는다(홈 코치로 센 그날의 연습)');
    assert.ok(links.every(id => routes.has(id)), `잇는 연습(${links.join(', ')})은 그날 낼 것이 있는 연습뿐`);
  } finally {
    app.dispose();
  }
});

test('엔진 문서 — 끝 한 장이 답의 저장을 기다리는 사이 판이 닫히면 판을 기록 없이 닫고 끝 한 장을 그리지 않는다(진단 Fable 끝 판 F2와 같은 막이)', async () => {
  let release = () => {};
  const hold = new Promise(resolve => (release = resolve));
  const sets = [];
  // 답의 저장(evidence)이 끝나는 때를 시험이 정한다 — 진짜 저장을 기다린 뒤 풀린다.
  const app = shell({
    mockWrap: made => ({
      ...made,
      answer(pid, result) {
        const out = made.answer(pid, result);
        return { ...out, evidence: hold.then(() => out?.evidence) };
      },
      finishSet(options) {
        sets.push(options);
        return made.finishSet(options);
      },
    }),
  });
  try {
    await until(() => app.homeCoach(), '홈 코치');
    await app.education.mock();
    app.box().tap('[data-mock-start]');
    assert.equal(await runToEnd(app, { submitted: true }), true, '마지막 영역을 냈다');
    await tick(30);
    assert.deepEqual(sets, [], '끝내기가 저장을 기다린다 — 판은 아직 닫지 않았다');
    app.box().isConnected = false;
    release();
    await until(() => sets.length > 0, '판을 닫는다');
    assert.deepEqual(
      sets.map(options => options.record),
      [false],
      '판 기록 없이 닫기만 한다',
    );
    assert.doesNotMatch(app.box().html, /data-mock-done/, '닫힌 판에 끝 한 장을 그리지 않는다');
    await until(() => app.homeCoach().summary().storage.unfolded === 0, '그 답이 손님 요약에 접힌다');
  } finally {
    release();
    app.dispose();
  }
});

test('엔진 문서 — 손님 끝 한 장은 판이 그 답으로 다시 접힌 뒤에 짓는다(진단 Fable 끝 판 F3와 같은 막이)', async () => {
  let release = () => {};
  const hold = new Promise(resolve => (release = resolve));
  const sets = [];
  // 접기가 끝나는 때를 시험이 정한다 — 진짜 접기를 기다린 뒤 풀린다.
  const app = shell({
    mockWrap: made => ({
      ...made,
      finishSet(options) {
        const out = made.finishSet(options);
        sets.push(options);
        return out && { ...out, folded: hold.then(() => out.folded) };
      },
    }),
  });
  try {
    await until(() => app.homeCoach(), '홈 코치');
    await app.education.mock();
    app.box().tap('[data-mock-start]');
    assert.equal(await runToEnd(app, { submitted: true }), true, '마지막 영역을 냈다');
    await until(() => sets.length === 1, '판을 닫는다');
    await tick(50);
    assert.doesNotMatch(app.box().html, /data-mock-done/, '접기가 끝나기 전에는 끝 한 장을 짓지 않는다');
    release();
    await until(() => app.box().html.includes('data-mock-done'), '접힌 뒤의 끝 한 장');
    assert.equal(app.homeCoach().summary().storage.unfolded, 0, '끝 한 장은 그 답이 다 접힌 칸으로 지었다');
  } finally {
    release();
    app.dispose();
  }
});

// 끝내기는 시작하자마자 판을 끝난 것으로 두어(ended) 판을 닫을 때의 정리(stop)가 아무것도 하지 않는다. 그래서 끝내기가 기다리는 사이 판만 닫히면
// 끝내기가 stop처럼 홈을 다시 그려야 한다 — 그러지 않으면 홈 점검 칸과 열린 내 위치 판이 방금 마친 판을 모른 채 남는다(끝 판 검수 카본 E1).
// 셸의 refresh는 앱의 mockChanged를 부르므로 그 수로 다시 그림을 센다.
test('엔진 문서 — 끝 한 장이 답의 저장을 기다리는 사이 판만 닫혀도 판을 닫을 때처럼 홈을 다시 그린다(끝 판 검수 카본 E1)', async () => {
  let release = () => {};
  const hold = new Promise(resolve => (release = resolve));
  let refreshes = 0;
  const app = shell({
    mockChanged: () => {
      refreshes += 1;
    },
    mockWrap: made => ({
      ...made,
      answer(pid, result) {
        const out = made.answer(pid, result);
        return { ...out, evidence: hold.then(() => out?.evidence) };
      },
    }),
  });
  try {
    await until(() => app.homeCoach(), '홈 코치');
    await app.education.mock();
    app.box().tap('[data-mock-start]');
    assert.equal(await runToEnd(app, { submitted: true }), true, '마지막 영역을 냈다');
    await tick(30);
    const before = refreshes;
    app.box().isConnected = false;
    release();
    await until(() => refreshes > before, '판만 닫혀도 홈을 다시 그린다');
    assert.doesNotMatch(app.box().html, /data-mock-done/, '닫힌 판에 끝 한 장을 그리지 않는다');
  } finally {
    release();
    app.dispose();
  }
});

test('엔진 문서 — 손님 끝 한 장이 접기를 기다리는 사이 판이 닫히면 끝 한 장은 그리지 않되 끝낸 판이라 홈을 다시 그린다(카본 E1)', async () => {
  let release = () => {};
  const hold = new Promise(resolve => (release = resolve));
  const sets = [];
  let refreshes = 0;
  const app = shell({
    mockChanged: () => {
      refreshes += 1;
    },
    mockWrap: made => ({
      ...made,
      finishSet(options) {
        const out = made.finishSet(options);
        sets.push(options);
        return out && { ...out, folded: hold.then(() => out.folded) };
      },
    }),
  });
  try {
    await until(() => app.homeCoach(), '홈 코치');
    await app.education.mock();
    app.box().tap('[data-mock-start]');
    assert.equal(await runToEnd(app, { submitted: true }), true, '마지막 영역을 냈다');
    await until(() => sets.length === 1, '판을 닫는다');
    const before = refreshes;
    app.box().isConnected = false;
    release();
    await until(() => refreshes > before, '판이 닫혀도 홈을 다시 그린다');
    assert.doesNotMatch(app.box().html, /data-mock-done/, '닫힌 판에 끝 한 장을 그리지 않는다');
  } finally {
    release();
    app.dispose();
  }
});

test('엔진 문서 — 처음 보는 문항이 모자라면 시험 형식 코치를 열지 않고 알린 뒤 내 위치로 간다 · 기록이 다 오지 않았으면 그 까닭으로 알린다', async () => {
  const short = shell({ wrap: made => ({ ...made, exposures: items => items.map(() => ({ seen: true, met: true })) }) });
  try {
    await until(() => short.homeCoach(), '홈 코치');
    await short.education.mock();
    assert.ok(short.toasts.includes(ko('mock.unavailable')));
    assert.equal(short.mockCalls.length, 0, '열 수 없는 날에는 시험 형식 코치를 받지 않는다');
    await until(() => /data-position-next/.test(short.last()), '내 위치 판');
  } finally {
    short.dispose();
  }
  const partial = shell({
    wrap: made =>
      ({
        ...made,
        // 서버 길 계정의 기록부처럼 — 이 문서에서 받기가 되지 않았다(첫 받기가 오프라인으로 끝남 · 뒤의 받기도 없음).
        summary: () => ({ ...made.summary(), storage: { ...made.summary().storage, guest: false, sync: {} } }),
        synced: async () => ({ ok: false, kind: 'offline', base: true }),
      }),
  });
  try {
    await until(() => partial.homeCoach(), '홈 코치');
    await partial.education.mock();
    assert.ok(partial.toasts.includes(ko('position.diagnostic.history')), `기록이 다 오지 않았다 — ${partial.toasts.join(' | ')}`);
    assert.equal(partial.mockCalls.length, 0);
    await until(() => /data-position-next/.test(partial.last()), '내 위치 판');
  } finally {
    partial.dispose();
  }
});

test('엔진 문서 — 연습 도중 판을 다시 정해 코치가 닫히면 안내 한 줄과 함께 닫고 내 위치로 간다 · 닫힌 판의 보기를 눌러도 답을 적지 않는다', async () => {
  let answered = 0;
  const app = shell({
    // 시험 형식 코치가 답을 적는 횟수를 센다 — 닫힌 판의 보기 누름이 답을 적는지 본다.
    mockWrap: made => ({
      ...made,
      answer(pid, result) {
        answered += 1;
        return made.answer(pid, result);
      },
    }),
  });
  try {
    await until(() => app.homeCoach(), '홈 코치');
    await app.education.mock();
    app.box().tap('[data-mock-start]');
    const mockBox = app.box();
    const html = mockBox.html;
    app.retire();
    assert.ok(app.toasts.includes(ko('practice.next.changed')));
    await until(() => /data-position-next/.test(app.last()), '내 위치 판');
    // 닫힌 판의 단추는 더 남기지 않는다 — 닫힌 판(앞 상자)의 보기를 눌러도 답을 적지 않고, 판을 다시 그리거나 알림을 더 띄우지 않는다
    // (끝 판 검수 GPT GB1 · 카본 B1 — 누른 뒤의 단언이 없어 클릭이 답을 적어도 지나갔다).
    // 판을 닫을 때 연 문항은 「답하지 않음」 답으로 남는다(session.stop) — 그 수를 기준으로 누른 뒤에 더 적지 않는지 본다.
    const choice = /data-mock-choice="([^"]+)"/.exec(html)[1];
    const answers = answered;
    const shown = app.shown.length;
    const toasts = app.toasts.length;
    mockBox.press('data-mock-choice', choice);
    await tick(20);
    assert.equal(answered, answers, '닫힌 판의 보기를 눌러도 답을 적지 않는다');
    assert.equal(mockBox.html, html, '닫힌 판의 글은 그대로다');
    assert.equal(app.shown.length, shown, '판을 다시 그리지 않는다');
    assert.equal(app.toasts.length, toasts, '알림을 더 띄우지 않는다');
  } finally {
    app.dispose();
  }
});

test('확인 중에 연 시험 형식은 기다린 사이 학생이 다른 판을 열었으면 덮지 않는다(이번 주 계획과 같은 막이 — 4-4b 다시 검수 Fable FA2)', async () => {
  // 판이 끝내 서지 않는다 — 한도가 지나도 학생이 연 다른 판 위에 「확인 중」 알림을 띄우지 않는다.
  const stuck = shell({ planner: () => new Promise(() => {}), fast: true });
  try {
    const opening = stuck.education.mock();
    await tick(5);
    stuck.state.panel = 'life-review';
    await opening;
    assert.ok(!stuck.toasts.includes(ko('homeTutor.checking')), '다른 판을 연 학생에게는 알리지 않는다');
    assert.ok(!stuck.shown.some(html => /data-mock-stage/.test(html)));
  } finally {
    stuck.dispose();
  }
  // 판이 선다 — 그 사이 연 다른 판을 덮지 않는다.
  let release = null;
  const app = shell({ planner: () => new Promise(resolve => (release = () => resolve(PLANNER))) });
  try {
    const opening = app.education.mock();
    await tick(20);
    app.state.panel = 'life-review';
    release();
    await opening;
    assert.ok(!app.shown.some(html => /data-mock-stage/.test(html)), '연습 판을 그리지 않는다');
    assert.equal(app.mockCalls.length, 0);
  } finally {
    app.dispose();
  }
});

test('엔진 문서 — 끝 한 장이 답의 저장을 기다리는 사이 누른 「그만두기」는 받지 않는다 — 끝까지 마친 판의 판 기록과 응답 줄이 남는다(Fable 끝 판 F7)', async () => {
  for (const press of [false, true]) {
    let release = () => {};
    const hold = new Promise(resolve => (release = resolve));
    const sets = [];
    // 학습자 응답이 켜진 계정 — 끝까지 마친 판은 판 기록과 함께 닫고 응답 줄을 단다.
    const app = shell({
      owner: 'acct-mock',
      extra: { responses: true },
      mockWrap: made => ({
        ...made,
        answer(pid, result) {
          const out = made.answer(pid, result);
          return { ...out, evidence: hold.then(() => out?.evidence) };
        },
        finishSet(options) {
          sets.push(options);
          return made.finishSet(options);
        },
      }),
    });
    const name = press ? '저장을 기다리는 사이 그만두기를 누름' : '누르지 않음';
    try {
      await until(() => app.homeCoach(), '홈 코치');
      await app.education.mock();
      app.box().tap('[data-mock-start]');
      assert.equal(await runToEnd(app, { submitted: true }), true, `${name} — 마지막 영역을 냈다`);
      await tick(20);
      if (press) app.box().press('data-mock-stop');
      release();
      await until(() => app.box().html.includes('data-mock-done'), `${name} — 끝 한 장`);
      assert.deepEqual(sets, [{ kind: 'mock' }], `${name} — 끝까지 마친 판은 판 기록과 함께 한 번 닫는다`);
      assert.match(app.box().html, /data-set-response-box/, `${name} — 응답 줄`);
    } finally {
      release();
      app.dispose();
    }
  }
});

test('알림 시트의 판정(mockReady) — 열지 못한 판과 확인 중은 거짓, 엔진은 고르기가 설 때만 참이고 시험 형식 코치를 만들지 않는다 · 홈을 다시 그릴 때마다 앱에 알린다(§21-23의 5)', async () => {
  const failed = shell({ life: 'failed' });
  try {
    assert.equal(failed.education.mockReady(), false, '열지 못한 판 — 누르면 알림만 나오는 단추를 두지 않는다');
  } finally {
    failed.dispose();
  }
  const checking = shell({ planner: () => new Promise(() => {}) });
  try {
    // 홈을 한 번 그려 확인 중 판을 읽은 뒤에 본다 — 엔진 분기와 같은 차례다(끝 판 검수 그록 KB2). 만든 자리에서 바로 보면, 계획을 아직 읽지 않은 엔진
    // 셸도 거짓이라 확인 중 판이 참이 되는 회귀를 놓친다.
    checking.education.refresh();
    await until(() => checking.education.metrics().plan?.today?.state === 'checking', '확인 중 판으로 그린 홈');
    assert.equal(checking.education.mockReady(), false, '확인 중');
  } finally {
    checking.dispose();
  }
  let told = 0;
  const app = shell({ mockChanged: () => (told += 1) });
  try {
    app.education.refresh();
    await until(() => app.education.metrics().plan?.today?.state === 'engine', '엔진 판');
    assert.ok(told > 0, '홈을 다시 그리면 앱에 알린다');
    assert.equal(app.education.mockReady(), true, '처음 보는 문항이 있고 기록이 다 왔다');
    assert.equal(app.mockCalls.length, 0, '판정은 시험 형식 코치를 만들지 않는다');
  } finally {
    app.dispose();
  }
  const short = shell({ wrap: made => ({ ...made, exposures: items => items.map(() => ({ seen: true, met: true })) }) });
  try {
    short.education.refresh();
    await until(() => short.education.metrics().plan?.today?.state === 'engine', '엔진 판');
    assert.equal(short.education.mockReady(), false, '처음 보는 문항이 모자라면 거짓');
  } finally {
    short.dispose();
  }
});

// 앱(app-shell.mjs)은 node에서 못 올려 원문을 본다 — 셸 시험 틀은 입구 칸을 손으로 짓기 때문이다(현장 노트 「셸 시험 틀이 입구 칸을 직접 넣으면」).
// 변형 시험은 깬 앱 원문을 SYNK_APP_SHELL_SOURCE로 넘긴다.
test('앱의 배선 — 시험 점검 카드의 판정은 셸의 mockReady(새 이름 mockNow)이고, 두 단추는 그린 때 고른 대상을 그대로 열며, 홈을 다시 그리면 열린 카드를 맞춘다 · 옛 이름(canMock · exam-start)은 옛 뜻 · 입구 감싸기가 시험 형식 코치를 잇는다(§21-23의 1 · 5 · ③ 섞임 표 27)', () => {
  const source = fs.readFileSync(process.env.SYNK_APP_SHELL_SOURCE ?? new URL('../app-shell.mjs', import.meta.url), 'utf8');
  assert.match(source, /\n  canMock:\(\)=>typeof education\?\.mock==='function',\r?\n  mockNow:\(\)=>typeof education\?\.mockReady==='function'\?education\.mockReady\(\)===true:typeof education\?\.mock==='function',panel:\(\)=>home\.openPanel\?\.\(\)\?\?null,/, '옛 이름 canMock은 옛 뜻(입구가 있는가), 새 뜻은 mockNow');
  assert.match(source, /if\(kind==='exam-mock'\)return run\(\(\)=>life\.education\?\.mock\?\.\(\)\);/);
  assert.match(source, /if\(kind==='exam-check'\)return run\(\(\)=>life\.education\?\.position\?\.\(\{start:true\}\)\);/);
  assert.doesNotMatch(source, /kind==='exam-check'[^\n]*education\?\.mock/, '누른 때 다시 고르지 않는다');
  // 옛 이름은 옛 뜻(③ 섞임 표 27): ③ 공개 직후 캐시에 남은 옛 알림 모듈의 주 단추는 누른 때 고른다.
  assert.match(source, /if\(kind==='exam-start'\)return run\(\(\)=>\{const education=life\.education;return typeof education\?\.mock==='function'\?education\.mock\(\):education\?\.position\?\.\(\{start:true\}\);\}\);/, '옛 이름 exam-start는 옛 뜻');
  assert.match(source, /'reminder-exam-start','reminder-exam-mock','reminder-exam-check','reminder-exam-plan'/, '시험 점검 단추의 명령(옛 이름과 새 이름)');
  assert.match(source, /\n  mockChanged:\(\)=>reminders\?\.examChanged\?\.\(\),\r?\n/);
  assert.match(source, /async mockCoach\(pool\)\{if\(disposed\)return null;const entry=await load\(\);return disposed\?null:entry\.mockCoach\(pool\);\},/);
});

test('그만둔 시험 형식 판도 이 기기의 판 기록에 한 판으로 적힌다 — 문항을 처음 낸 때 한 번(설계 다시 검수 Opus 대체 FA2 · 설계 주인 11-17 답 3)', async () => {
  const app = shell();
  try {
    await until(() => app.homeCoach(), '홈 코치');
    await app.education.mock();
    assert.match(app.box().html, /data-mock-intro/, '안내 한 장');
    assert.equal(app.planTimes('mock').length, 0, '안내 한 장에서는 적지 않는다(아직 문항을 내지 않았다)');
    app.box().tap('[data-mock-start]');
    assert.match(app.box().html, /data-mock-run/, '첫 문항');
    assert.equal(app.planTimes('mock').length, 1, '문항을 처음 낸 때 한 판');
    // 답하면 판을 다시 그린다 — 다시 그려도 한 판이다
    const choice = /data-mock-choice="([^"]+)"/.exec(app.box().html)?.[1];
    assert.ok(choice, '보기');
    app.box().press('data-mock-choice', choice);
    assert.equal(app.planTimes('mock').length, 1, '다시 그려도 한 판');
    // 그만두기 — 판을 기록 없이 닫아도(엔진의 판 기록은 없다) 이 기기의 판 기록에는 남는다
    app.box().press('data-mock-stop');
    await until(() => app.box().html.includes('data-mock-done'), '그만둔 뒤의 끝 한 장');
    assert.equal(app.planTimes('mock').length, 1, '그만둬도 한 판 — 두 번 적지 않는다');
    assert.deepEqual(app.planTimes('recheck'), [], '다른 영역에는 적지 않는다');
  } finally {
    app.dispose();
  }
});

// 검수 s3d G2: 새 길 시험 형식 판이 끝나면(그만둠 포함) 판 끝 수가 올라 이번 주 계획이 묶음 만남을 다시 묻는다 — 짧은 진단 · 짧은 연습(planOnce)과 같다.
// 그대로면 다 쓴 시험 형식 칸이 이번 주 계획 판에 서 있고, 누르면 「열 수 없어요」와 함께 내 위치로 튕긴다.
test('시험 형식 판이 끝나면(그만둠 포함) 이번 주 계획이 묶음 만남을 다시 묻는다 — 판 끝 수가 오른다(검수 s3d G2)', async () => {
  let weekAsked = 0;
  const app = shell({
    wrap: made => ({
      ...made,
      exposures(items) {
        if (/weekNext/.test(new Error().stack ?? '')) weekAsked += 1;
        return made.exposures(items);
      },
    }),
  });
  try {
    await until(() => app.homeCoach(), '홈 코치');
    await app.education.mock();
    app.box().tap('[data-mock-start]');
    assert.match(app.box().html, /data-mock-run/, '첫 문항');
    app.education.refresh();
    const before = weekAsked;
    app.education.refresh();
    assert.equal(weekAsked, before, '판 도중에는 열쇠가 같아 다시 묻지 않는다');
    app.box().press('data-mock-stop');
    await until(() => app.box().html.includes('data-mock-done'), '그만둔 뒤의 끝 한 장');
    app.education.refresh();
    assert.ok(weekAsked > before, '판이 끝났으니 다시 묻는다 — 낸 문항은 이제 처음 보는 문항이 아니다');
  } finally {
    app.dispose();
  }
});

test('엔진 문서 — 끝 한 장이 답의 저장을 기다리는 사이 판을 닫으면, 판 조각이 흐려지며 남은 동안 저장이 끝나도 판을 기록 없이 닫고 끝 한 장을 그리지 않는다(검수 s3e1 GB1)', async () => {
  let release = () => {};
  const hold = new Promise(resolve => (release = resolve));
  const sets = [];
  const app = shell({
    mockWrap: made => ({
      ...made,
      answer(pid, result) {
        const out = made.answer(pid, result);
        return { ...out, evidence: hold.then(() => out?.evidence) };
      },
      finishSet(options) {
        sets.push(options);
        return made.finishSet(options);
      },
    }),
  });
  try {
    await until(() => app.homeCoach(), '홈 코치');
    await app.education.mock();
    app.box().tap('[data-mock-start]');
    assert.equal(await runToEnd(app, { submitted: true }), true, '마지막 영역을 냈다');
    await tick(30);
    assert.deepEqual(sets, [], '끝내기가 저장을 기다린다 — 판은 아직 닫지 않았다');
    app.closeFading();
    assert.equal(app.box().isConnected, true, '흐려지는 동안 판 조각은 문서에 남는다');
    release();
    await until(() => sets.length > 0, '판을 닫는다');
    assert.deepEqual(
      sets.map(options => options.record),
      [false],
      '판 기록 없이 닫기만 한다',
    );
    assert.doesNotMatch(app.box().html, /data-mock-done/, '닫히는 판에 끝 한 장을 그리지 않는다');
  } finally {
    release();
    app.dispose();
  }
});

// 앞 게임의 판 끝 · 다시 접기 알림이 시험 형식 열기를 끊지 않는다(l 검수 GPT GS1 · 설계 주인 12-01 12시 40분 — 장면으로 먼저 재현). 이번 주 계획
// 판에서 시험 형식을 누른 뒤 열기가 시험 형식 코치를 기다리는 사이, 앞 게임의 판 끝과 다시 접기 알림이 온다. 계획을 뒤에서 다시 그리는 자리는 모두
// openPlan의 keepScroll 갈래를 지나 열기 대기(heldMock)에서 미룬다 — 열기는 끊기지 않고 안내 한 장이 선다.
test('시험 형식을 여는 중에 앞 게임의 판 끝 · 다시 접기 알림이 와도 열기가 끊기지 않는다 — 계획 다시 그리기는 열기 대기에서 미룬다(l 검수 GPT GS1)', async () => {
  const ears = new Set();
  let release = null;
  const app = shell({
    planner: async () => ({ ...PLANNER, gameEnds: fn => (ears.add(fn), () => ears.delete(fn)) }),
    // 시험 형식 코치 받기를 붙든다 — 그 사이 알림이 온다.
    mockWrap: made => Object.assign(new Promise(resolve => (release = () => resolve(made))), { dispose: () => made.dispose() }),
  });
  try {
    await until(() => app.homeCoach(), '홈 코치');
    assert.equal(await app.education.plan(), 'shown', '이번 주 계획 판');
    assert.match(app.last(), /data-plan-board/);
    assert.equal(ears.size, 1, '셸이 게임 판 끝을 듣는다');
    const shown = app.shown.length;
    const mocking = app.education.mock();
    await until(() => release, '시험 형식 코치를 기다린다');
    let fold = () => {};
    const folded = new Promise(resolve => (fold = resolve));
    for (const fn of [...ears]) fn({ gameId: 'korean-runner', at: Date.now(), areas: ['listening'], folded });
    fold(true);
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(app.shown.length, shown, '열기를 기다리는 동안 계획을 다시 그리지 않는다');
    release();
    await mocking;
    assert.match(app.box()?.html ?? '', /data-mock-intro/, '시험 형식 안내 한 장이 선다 — 열기가 끊기지 않았다');
    assert.equal(app.shown.length, shown + 1, '미룬 계획 다시 그리기는 시험 형식 판이 선 뒤 하지 않는다');
  } finally {
    app.dispose();
  }
});
