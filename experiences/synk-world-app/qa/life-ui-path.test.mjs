// 생활 화면(life-ui.mjs): 새 길 입구를 받은 문서(WORLD)의 시도는 늘 새 판 겉에 적히는가(신판 한 길 — 유호님 12-04), 홈 「이 표현 같이 연습」이 엔진
// 판정일 때만 그 표현을 바로 여는가, 확인 중에 연 복습 화면이 판정이 서면 다시 그려지는가, 새 길을
// 열지 못하면 확인 중에 머물지 않고 까닭을 알리는가. 화면은 가짜 문서 위에 세운다(그리기 내용은 보인 글만 본다).
import assert from 'node:assert/strict';
import test from 'node:test';

const node = () => ({
  style: { setProperty() {} },
  dataset: {},
  scrollTop: 0,
  addEventListener() {},
  removeEventListener() {},
  querySelector: () => null,
  querySelectorAll: () => [],
  append() {},
  prepend() {},
  remove() {},
  setAttribute() {},
  getAttribute: () => null,
  classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }),
  focus() {},
});
const panel = node();
const content = node();
globalThis.document ??= {
  hidden: false,
  head: node(),
  body: node(),
  documentElement: { ...node(), lang: 'ko' },
  querySelector: sel => (sel === '#world-panel' ? panel : sel === '#panel-content' ? content : null),
  querySelectorAll: () => [],
  createElement: () => node(),
  addEventListener() {},
  removeEventListener() {},
};
globalThis.getComputedStyle ??= () => ({ position: 'relative' });
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });

const { createLifeExperience } = await import('../life-ui.mjs');
const { createLifeProgress } = await import('../life-progress.mjs');
const { LESSONS } = await import('../life-content.mjs');
const { t } = await import('../../brand-opening/world-lang.mjs');

function memoryStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
  };
}
// 부른 일을 적는 기록부(옛 거울 · 새 판 겉 같은 겉).
function recorder(name, log) {
  const shown = [];
  return {
    shown: (...args) => {
      shown.push(args[0]);
      log.push(`${name}:shown`);
      return null;
    },
    help: () => log.push(`${name}:help`),
    delivery: () => log.push(`${name}:delivery`),
    answer: () => {
      log.push(`${name}:answer`);
      return null;
    },
    guided: () => log.push(`${name}:guided`),
    release() {},
    metrics: () => ({ slots: shown.length, presented: 0, answered: 0 }),
    dispose() {},
    seen: shown,
  };
}
// 틀린 본문항 하나 — 그 복습이 진도에 선다. 시계는 진짜 시각(화면의 「이 표현 같이 연습」이 Date.now()로 견준다).
function missedProgress() {
  const progress = createLifeProgress({ owner: 'guest', mode: 'local', storage: memoryStorage() });
  progress.summary([], LESSONS);
  const lesson = LESSONS[0];
  progress.startLesson(lesson);
  const [q1] = lesson.questions;
  progress.recordAnswer({ lessonId: lesson.id, questionId: q1.id, correct: false });
  return { progress, lesson, question: q1, reviewId: q1.review.id };
}
function lifeOn({ progress, state = { now: 'engine' }, entry = true, closed = () => null, onNext = null }) {
  const log = [];
  const oldTrail = recorder('old', log);
  const newTrail = { ...recorder('next', log), prepare: () => log.push('next:prepare') };
  const counts = { prepare: 0, ask: 0 };
  const shows = [];
  let practice = null;
  let tutor = null; // 화면이 튜터에 넘긴 것(레슨 안 「이 표현 같이 연습」 — onPreparePractice)
  const home = {
    showPanel: (title, html) => shows.push({ title, html }),
    closePanel() {},
    updateLearning: (value, options) => {
      practice = options?.preparePractice ?? practice;
    },
    mountLifeTutor: options => {
      tutor = options;
      return null;
    },
    attachPanelResource() {},
    toast() {},
    state: {},
  };
  const ui = createLifeExperience({
    home,
    getProgress: () => progress,
    asset: path => path,
    onNext,
    learning: {
      coach: () => null,
      prepare: () => {
        counts.prepare += 1;
      },
      life: {
        createLifeTrail: () => oldTrail,
        createLifeNext: () => newTrail,
        lifeItem: ({ question }) => ({ itemKey: question.id }),
        lessonSlot: (attempt, id) => `${attempt}:${id}`,
        reviewSlot: (run, id) => `${run}:${id}`,
      },
      // entry: false — 셸 없이 여는 생활 묶음(새 길 입구가 없다)
      ...(entry
        ? {
            next: {
              coach: () => {
                counts.ask += 1;
                return Promise.resolve(null);
              },
              retired: () => () => {},
              note() {},
              nextAt: () => null,
              state: () => state.now,
              closed,
            },
          }
        : {}),
    },
  });
  return { ui, log, oldTrail, newTrail, counts, shows, practice: () => practice, tutor: () => tutor };
}

test('새 길 입구가 있는 문서의 복습은 엔진 · 확인 중 · 열지 못함 어느 때나 새 판 겉에 적고, 열 때 코치를 청한다 — 옛 거울 · 옛 코치를 쓰지 않는다', () => {
  for (const now of ['engine', 'checking', 'failed']) {
    const { progress } = missedProgress();
    progress.setDueSource(() => ({ state: 'checking' }));
    const w = lifeOn({ progress, state: { now } });
    // 틀린 것은 1분 뒤 돌아온다 — 바로 열려면 레슨 결과의 「새 장면으로 다시 보기」처럼 고른 복습으로
    const id = Object.keys(progress.exportSnapshot().reviews)[0];
    w.ui.reviewStart(null, [id], { soon: true });
    assert.deepEqual(w.log.slice(0, 2), ['next:prepare', 'next:shown'], now);
    assert.ok(!w.log.some(line => line.startsWith('old:')), `${now}: 옛 거울에 적지 않는다`);
    assert.equal(w.counts.prepare, 0, `${now}: 옛 코치를 준비하지 않는다`);
    assert.equal(w.ui.metrics().trail.path, now);
    w.ui.dispose();
  }
});

test('홈 「이 표현 같이 연습」 — 엔진 판정일 때만 그 표현 하나를 간격 없이 열고, 확인 중 · 열지 못함이면 돌아올 때가 안 된 표현의 복습을 만들지 않는다(카본 B2)', () => {
  // [입구의 판(감시 상태), 진도의 판정, 그 표현 하나를 여나] — 감시가 엔진이어도 저장소가 아직 얹지 못하면 판정은 확인 중(GPT 처리 판 GA2)
  for (const [path, judged, expected] of [
    ['failed', 'checking', false],
    ['checking', 'checking', false],
    ['engine', 'checking', false],
    ['engine', 'engine', true],
  ]) {
    const { progress, question } = missedProgress();
    // 그 복습을 한 번 놓쳐 「어려운 표현」(lapses > 0 · streak 0)으로 — 다음 복습은 아직 오지 않았다
    const id = question.review.id;
    progress.startReview(1, id, null, { ids: [id] });
    progress.answerReview({ id, correct: false });
    const record = progress.exportSnapshot().reviews[id];
    assert.ok(record.lapses > 0 && record.streak === 0, '어려운 표현');
    assert.ok(record.dueAt > Date.now(), '다음 복습은 아직');
    assert.equal(progress.exportSnapshot().activeReview?.ids?.some(x => !progress.exportSnapshot().activeReview.answers[x]) ?? false, false);
    if (judged === 'checking') progress.setDueSource(() => ({ state: 'checking' }));
    else progress.setDueSource(() => ({ state: 'engine', ids: [], nextAt: null, times: [], upcoming: [] }));
    const w = lifeOn({ progress, state: { now: path } });
    w.ui.refresh();
    const prepare = w.practice();
    assert.equal(typeof prepare, 'function', '홈이 받은 연습 준비');
    assert.equal(prepare(question.id), true, `${path} · ${judged}: 안내 연습은 연다`);
    const active = progress.exportSnapshot().activeReview;
    assert.equal(Boolean(active?.ids?.includes(id) && !active.answers[id]), expected, `${path} · ${judged}: 복습 판을 만드는가`);
    w.ui.dispose();
  }
});

test('확인 중에 연 복습 화면은 판정이 서면 다시 그려진다 — 진도가 바뀌어 셸이 화면을 새로 할 때(GPT GB1)', () => {
  const { progress, reviewId } = missedProgress();
  progress.setDueSource(() => ({ state: 'checking' }));
  const w = lifeOn({ progress, state: { now: 'checking' } });
  w.ui.review();
  const checking = t('life.reviewChecking');
  assert.ok(w.shows.at(-1).html.includes(checking), '처음에는 확인 중');
  const painted = w.shows.length;
  w.ui.refresh();
  assert.equal(w.shows.length, painted, '판정이 그대로면 다시 그리지 않는다');
  progress.setDueSource(() => ({ state: 'engine', ids: [reviewId], nextAt: null, times: [Date.now()], upcoming: [] }));
  w.ui.refresh(); // 셸은 진도가 바뀌면 화면을 새로 한다(app-shell refreshLife → ui.refresh)
  assert.ok(w.shows.length > painted, '판정이 서면 다시 그린다');
  assert.ok(!w.shows.at(-1).html.includes(checking), '더는 확인 중이 아니다');
  assert.ok(w.shows.at(-1).html.includes('data-life-review-start') || w.shows.at(-1).html.includes('REVIEW · 01'), '돌아온 복습 하나');
  w.ui.dispose();
});

test('새 길을 열지 못한 문서의 복습 화면은 확인 중에 머물지 않는다 — PC 앱 창은 휴대폰 · 브라우저로, 그 밖에는 잠시 뒤 다시 열라고 알리고 다음 레슨은 그대로 연다', () => {
  const pc = { code: 'TRAIL_NOT_READY', pc: true, title: t('learning.pc.title'), body: t('learning.pc.body') };
  const other = { code: 'ENTRY_IMPORT', pc: false, title: t('msg.hostOpenFailed'), body: '' };
  for (const [name, shut, text] of [
    ['PC 앱 창', pc, `${pc.title}. ${pc.body}`],
    ['잠깐 끊김', other, t('life.reviewFailed')],
    ['까닭을 모름', null, t('life.reviewFailed')],
  ]) {
    const { progress } = missedProgress();
    progress.setDueSource(() => ({ state: 'checking' }));
    const state = { now: 'checking' };
    const asked = [];
    const w = lifeOn({ progress, state, closed: () => shut, onNext: () => asked.push('next') });
    w.ui.review();
    assert.ok(w.shows.at(-1).html.includes(t('life.reviewChecking')), `${name}: 정하는 동안은 확인 중`);
    assert.equal(w.counts.ask, 0, `${name}: 확인 중에는 다시 묻지 않는다`);
    // 생활 판정이 새 길을 열지 못한 채 끝난다 — 판정은 확인 중 그대로이고 화면을 다시 그리라고 알린다(world-life-next attach).
    state.now = 'failed';
    w.ui.refresh();
    const html = w.shows.at(-1).html;
    assert.ok(html.includes(text), `${name}: 까닭을 알린다`);
    assert.ok(!html.includes(t('life.reviewChecking')), `${name}: 더는 확인 중이 아니다`);
    const painted = w.shows.length;
    w.ui.refresh();
    assert.equal(w.shows.length, painted, `${name}: 그대로면 다시 그리지 않는다`);
    // 다시 열면 새 길을 한 번 더 묻고, 열리면 화면이 돌아온다.
    w.ui.review();
    assert.equal(w.counts.ask, 1, `${name}: 다시 열 때 한 번 묻는다`);
    state.now = 'engine';
    w.ui.refresh();
    assert.ok(w.shows.at(-1).html.includes(t('life.reviewChecking')), `${name}: 열리면 판정이 설 때까지 확인 중`);
    // 「다음 레슨 하기」 — 열린 문서는 홈의 다음 연습이 고르고, 닫힌 문서는 다음 레슨을 바로 연다.
    w.ui.next();
    assert.deepEqual(asked, ['next'], `${name}: 열린 문서는 홈이 고른다`);
    state.now = 'failed';
    const lesson = w.ui.summary().nextLesson;
    w.ui.next();
    assert.deepEqual(asked, ['next'], `${name}: 닫힌 문서는 홈에 묻지 않는다`);
    assert.equal(w.ui.metrics().lessonId, lesson.id, `${name}: 다음 레슨을 연다`);
    w.ui.dispose();
  }
});

test('셸 없이 여는 생활 묶음(새 길 입구 없음)은 배움의 거울에 적고, 열린 복습 화면을 진도가 바뀌어도 다시 그리지 않는다', () => {
  const { progress, lesson, reviewId } = missedProgress();
  const w = lifeOn({ progress, entry: false });
  w.ui.review();
  const painted = w.shows.length;
  const before = w.ui.summary();
  // 그 복습을 맞혀 다음 때를 미룬다 — 요약의 다음 때가 바뀐다
  progress.startReview(1, reviewId, null, { ids: [reviewId] });
  progress.answerReview({ id: reviewId, correct: true });
  const after = w.ui.summary();
  assert.notEqual(after.nextReviewAt, before.nextReviewAt, '시험이 판정 바뀜을 실제로 만든다');
  w.ui.refresh();
  assert.equal(w.shows.length, painted, '열린 복습 화면을 다시 그리지 않는다');
  w.ui.start(lesson.id);
  assert.ok(w.log.includes('old:shown') && !w.log.some(line => line.startsWith('next:')), '새 판 겉은 쓰지 않는다');
  w.ui.dispose();
});
