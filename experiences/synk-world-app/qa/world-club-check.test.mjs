// 동아리 튜터의 첫 실력 파악(clubCheck — world-learning-ui.mjs)의 끝: 문항을 하나도 내지 않고 끝낸 판은 진단 끝 기록(finishSet)과 완료 알림을
// 남기지 않는다(5-3 ② l 검수 GPT GZ2). 문항을 냈으면 지금처럼 둘 다 남긴다. 지금 판(옛 길)의 셸을 기기 기록으로 연다(world-position-unavailable와
// 같은 틀).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
// 변형 시험(qa/position-mutants.mjs의 clubShell)은 깬 셸 사본을 SYNK_LEARNING_UI_MODULE로 넘긴다. 그 밖에는 원본이다.
const { createWorldEducation } = await import(
  process.env.SYNK_LEARNING_UI_MODULE ? pathToFileURL(process.env.SYNK_LEARNING_UI_MODULE).href : '../world-learning-ui.mjs'
);
import { worldPosition } from '../world-position-kit.mjs';
import { worldLearning } from '../world-learning-map.mjs';
import { createWorldLearningPlan } from '../world-learning-plan.mjs';

worldPosition.topik.use(JSON.parse(fs.readFileSync(new URL('../world-topik-items.json', import.meta.url))));
const memory = () => {
  const rows = new Map();
  return { getItem: k => rows.get(k) ?? null, setItem: (k, v) => rows.set(k, String(v)), removeItem: k => rows.delete(k) };
};

function club() {
  const storage = memory();
  const finishes = [];
  let notices = 0;
  const progress = {
    owner: 'account-fixture',
    learningProfile: () => ({ profile: { status: 'active', revision: 1, consent: true } }),
    learningProfileValues: () => ({ audio: 'off', primaryReason: 'exam', reasons: ['exam'], examType: 'topik1', targetGrade: 2 }),
    status: () => ({ phase: 'blocked', scoped: true }),
    exportSnapshot: () => ({}),
    flush: async () => {},
    hangulReading: () => null,
  };
  const target = {
    localStorage: storage,
    addEventListener() {},
    removeEventListener() {},
    document: { querySelector: () => null },
    SYNKLearningHost: {
      ready: async () => {},
      createGame(options) {
        const coach = worldLearning.engine.createGame({ ...options, storage });
        return {
          ...coach,
          finishSet(args) {
            finishes.push(args?.kind ?? null);
            return coach.finishSet(args);
          },
        };
      },
    },
  };
  const home = { updateStudy() {}, toast() {}, closePanel() {}, attachPanelResource() {}, showPanel() {} };
  const education = createWorldEducation({
    home,
    getProgress: () => progress,
    engine: worldLearning,
    createPlan: createWorldLearningPlan,
    launchGame() {},
    startLesson() {},
    startReview() {},
    position: worldPosition,
    responses: true,
    town: { evidence: () => (notices += 1) },
    target,
  });
  return { education, finishes, notices: () => notices };
}

test('동아리 첫 실력 파악 — 문항을 내기 전에 끝내면 진단 끝 기록과 완료 알림을 남기지 않는다(l 검수 GPT GZ2)', async () => {
  const { education, finishes, notices } = club();
  try {
    const got = await education.clubCheck();
    assert.equal(got.status, 'ready', '문항이 있는 판');
    const end = got.finish();
    assert.deepEqual(finishes, [], '진단 끝 기록을 남기지 않는다');
    assert.equal(notices(), 0, '완료 알림을 남기지 않는다');
    assert.equal(end.set, null);
    assert.deepEqual(end.results, []);
  } finally {
    education.dispose();
  }
});

test('동아리 첫 실력 파악 — 문항을 냈으면 지금처럼 진단 끝 기록과 완료 알림을 한 번 남긴다', async () => {
  const { education, finishes, notices } = club();
  try {
    const got = await education.clubCheck();
    assert.equal(got.status, 'ready', '문항이 있는 판');
    assert.ok(got.session.next(), '문항 하나를 냈다');
    got.finish();
    assert.deepEqual(finishes, ['diagnostic'], '진단 끝 기록 한 번');
    assert.equal(notices(), 1, '완료 알림 한 번');
  } finally {
    education.dispose();
  }
});
