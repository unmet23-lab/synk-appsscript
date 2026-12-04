// 「나」 칸(Atlas 재설계 단계 4-5 — docs/_ops/qa/atlas-redesign-20261110/단계4_계획.md §22-6 · §22-9 WORLD). 목록의 거름 · 나눔 · 순서(meUnits)와
// 학습 화면의 몫 — 새 길 홈 코치가 엔진 판일 때만 서고, 「이미 알아요」 · 「다시 배울래요」는 코치의 tell로 적고, 되돌리기는 그 사건을 빼며, 「연습
// 기록 비우기」는 입구의 clearPractice를 부른다. 변형은 qa/position-mutants.mjs의 「나 칸」 갈래에 있다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { openMap } from '../../../packages/atlas/src/index.mjs';
import { sourceStatements } from '../../../tests/lib/source-statements.cjs';
import { positionPlanner } from '../world-atlas-next.mjs';

// 변형 시험(qa/position-mutants.mjs의 「나 칸」 갈래)은 깬 사본을 환경 변수로 넘긴다 — 목록(SYNK_ME_NEXT_MODULE), 학습 화면(SYNK_LEARNING_UI_MODULE).
// 그 밖에는 원본이다.
const load = (env, fallback) =>
  import(process.env[env] ? pathToFileURL(process.env[env]).href : fallback);
const { meUnits } = await load('SYNK_ME_NEXT_MODULE', '../world-me-next.mjs');
const { createWorldEducation } = await load('SYNK_LEARNING_UI_MODULE', '../world-learning-ui.mjs');
const { worldPosition } = await import('../world-position-kit.mjs');
const { worldLearning } = await import('../world-learning-map.mjs');

const row = (unit, state, more = {}) => ({
  unit,
  kind: 'word',
  label: null,
  last: 'good',
  state,
  lapses: 0,
  lastAt: 1000,
  ...more,
});

test('meUnits — 흔들림 · 또렷함 · 직접 말함만 나누고 익히는 중은 싣지 않는다. 이름이 없는 단위는 목록과 수에서 빼고 그 수를 센다(N3)', () => {
  const names = new Map([
    ['u.a', { label: '가' }],
    ['u.b', { label: '나' }],
    ['u.c', { label: '다' }],
    ['u.l', { label: '라' }],
  ]);
  const me = meUnits(
    {
      units: [
        row('u.a', 'shaky'),
        row('u.b', 'clear', { label: '요약의 이름' }),
        row('u.c', 'said', { last: 'known' }),
        row('u.l', 'learning'),
        row('family:x', 'shaky'),
        row('u.nameless', 'clear'),
        row('u.own', 'said', { label: '스스로' }),
      ],
    },
    names,
  );
  assert.deepEqual(
    me.shaky.map(r => r.unit),
    ['u.a'],
  );
  assert.deepEqual(
    me.clear.map(r => [r.unit, r.label]),
    [['u.b', '나']],
    '이름은 「내 위치」와 같은 단위 길의 이름이 앞선다',
  );
  assert.deepEqual(
    me.said.map(r => [r.unit, r.label]),
    [
      ['u.c', '다'],
      ['u.own', '스스로'],
    ],
    '단위 길에 이름이 없으면 요약 줄의 이름을 쓴다',
  );
  assert.deepEqual(me.counts, { shaky: 1, clear: 1, said: 2 });
  assert.equal(me.unnamed, 2, 'family: 단위와 이름 없는 단위 둘이 빠졌다');
});

// 단위 갈래와 이름은 진짜 지도에서 읽는다 — 코치 요약 줄의 kind · label이 이 값이다(packages/atlas/src/coach/index.mjs summary).
const mapJson = name => JSON.parse(fs.readFileSync(new URL(`../../../packages/atlas/map/${name}.json`, import.meta.url), 'utf8'));
const MAP = openMap({ index: mapJson('index'), units: mapJson('units') });
const mapRow = (unit, state, more = {}) => {
  const { kind, label } = MAP.unit(unit);
  return row(unit, state, { kind, label, ...more });
};

test('meUnits — 한글 글자 단위는 세 목록과 수에서 빼고 이름 없는 단위로도 세지 않는다. 드라마 시범의 계열 단위와 낱말 · 문법 · 생활 단위는 그대로다(§26-12)', () => {
  const letters = mapJson('units').units.map(([unit]) => unit).filter(unit => unit.startsWith('ko.hangul.'));
  assert.equal(letters.length, 49);
  // 지도의 갈래 이름이 바뀌면 여기서 먼저 안다 — 글자 단위는 모두 이 갈래이고, 이 갈래는 글자 단위뿐이다.
  assert.ok(letters.every(unit => MAP.unit(unit).kind === 'hangul' && MAP.unit(unit).label));
  assert.ok(mapJson('units').units.every(([unit, kind]) => (kind === 'hangul') === unit.startsWith('ko.hangul.')));
  // 이름이 있는 글자 · 이름 사전이 없는 글자 · 「내 위치」 단위 길이 이름을 대는 글자 — 셋 다 싣지 않는다.
  // 가르는 것은 갈래다(단위 이름의 앞머리가 아니다): 앞머리만 글자인 갈래 모르는 줄은 남고, 앞머리가 다른 글자 갈래는 빠진다.
  const states = ['shaky', 'clear', 'said'];
  const me = meUnits(
    {
      units: [
        ...letters.map((unit, i) => mapRow(unit, states[i % 3])),
        mapRow('ko.hangul.v-a', 'shaky', { label: null }),
        row('ko.hangul.later', 'said', { kind: null, label: '갈래 모름' }),
        row('u.letter', 'shaky', { kind: 'hangul', label: 'ㄱ' }),
        mapRow('ko.grammar.G201', 'shaky'),
        row('ko.word.w1', 'clear', { label: '사과' }),
        row('life.greetings', 'said', { kind: 'life', label: '인사' }),
        mapRow('family:s1e01-6', 'shaky'),
        mapRow('family:s1e01-7', 'clear', { label: '부탁하는 말' }),
      ],
    },
    new Map([['ko.hangul.v-eo', { label: 'ㅓ' }]]),
  );
  assert.deepEqual(
    states.map(state => me[state].map(r => [r.unit, r.kind])),
    [
      [['ko.grammar.G201', 'grammar']],
      [
        ['family:s1e01-7', 'family'],
        ['ko.word.w1', 'word'],
      ],
      [
        ['ko.hangul.later', null],
        ['life.greetings', 'life'],
      ],
    ],
  );
  assert.deepEqual(me.counts, { shaky: 1, clear: 2, said: 2 });
  assert.equal(me.unnamed, 1, '드라마 시범의 이름 없는 계열 단위는 전처럼 수만 세고, 글자는 세지 않는다');
});

test('meUnits — 흔들리는 말은 놓친 수가 많은 것부터, 같으면 마지막 자리가 오래된 것부터. 나머지 둘은 이름 차례다', () => {
  const me = meUnits({
    units: [
      // 놓친 수가 같은 둘은 이름 차례(셋 → 하나)와 마지막 자리 차례(하나 → 셋)가 다르다.
      row('u.1', 'shaky', { label: '하나', lapses: 1, lastAt: 2000 }),
      row('u.2', 'shaky', { label: '둘', lapses: 3, lastAt: 9000 }),
      row('u.3', 'shaky', { label: '셋', lapses: 1, lastAt: 5000 }),
      row('u.4', 'clear', { label: '다리' }),
      row('u.5', 'clear', { label: '가방' }),
      row('u.6', 'said', { label: '사과' }),
      row('u.7', 'said', { label: '바다' }),
    ],
  });
  assert.deepEqual(
    me.shaky.map(r => r.label),
    ['둘', '하나', '셋'],
  );
  assert.deepEqual(
    me.clear.map(r => r.label),
    ['가방', '다리'],
  );
  assert.deepEqual(
    me.said.map(r => r.label),
    ['바다', '사과'],
  );
});

test('meUnits — 요약이 없거나 꼴이 아니면 빈 목록이다. 홈 플래너에 실려 셸이 같은 함수를 부른다', () => {
  assert.deepEqual(meUnits(null), {
    shaky: [],
    clear: [],
    said: [],
    counts: { shaky: 0, clear: 0, said: 0 },
    unnamed: 0,
  });
  // 깬 목록 사본을 받은 변형 시험에서는 플래너가 원본을 실으므로 같은 함수인지 보지 않는다.
  if (!process.env.SYNK_ME_NEXT_MODULE) assert.equal(positionPlanner.meUnits, meUnits);
});

// ── 학습 화면의 몫 — 가짜 홈 코치(엔진 판)와 진짜 홈 플래너의 position(unitRoutes · meUnits) ──

const memory = () => {
  const values = new Map();
  return {
    values,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
};

function setup({ phase = 'engine', atlasNext = {}, coach: given = null } = {}) {
  const told = [];
  const excluded = [];
  const coach = given ?? {
    watch: () => () => {},
    responses: () => ({ complete: true, rows: [] }),
    itemUnits: () => [],
    summary: () => ({
      units: [
        row('u.shaky', 'shaky', { label: '흔들림' }),
        row('u.clear', 'clear', { label: '또렷함' }),
        row('u.said', 'said', { label: '말함', last: 'known' }),
      ],
    }),
    tell(unit, kind) {
      told.push([unit, kind]);
      return { id: `tell-${told.length}`, type: 'self.reported' };
    },
    exclude(eventId) {
      excluded.push(eventId);
      return { id: `x-${eventId}` };
    },
    untell(eventId) {
      excluded.push(eventId);
      return { event: { id: `x-${eventId}` }, stored: Promise.resolve(!eventId.startsWith('fail')) };
    },
  };
  let onChange = null;
  const today = {
    items: [],
    minutes: 0,
    line: null,
    empty: { code: 'done', text: null },
    capped: false,
    cappedText: null,
    firstDay: false,
    state: 'engine',
    redrawAt: null,
  };
  const planner = {
    todayKey: () => '2026-10-22',
    say: () => null,
    position: positionPlanner,
    createWorldTodayPlan: () => ({
      status: 'empty',
      selected: null,
      selectedKind: null,
      reason: '',
      resume: null,
      candidates: [],
      examPlan: null,
      today,
    }),
    watchHomePlan: options => {
      onChange = options.onChange;
      // 코치는 판과 상관없이 준다 — 학습 화면이 판(엔진인가)을 스스로 보는지 가린다.
      return {
        phase: () => (typeof phase === 'function' ? phase() : phase),
        coach: () => coach,
        redrawAt() {},
        dispose() {},
      };
    },
  };
  const homeNext = {
    judge: () => null,
    answers: () => null,
    openGames: () => null,
    coach: async () => null,
    retired: () => () => {},
    painted() {},
    planner: async () => planner,
    life: () => 'engine',
  };
  const storage = memory();
  const progress = {
    owner: 'account-a',
    learningProfile: () => ({ profile: { status: 'active', revision: 1, consent: true } }),
    learningProfileValues: () => ({ audio: 'off' }),
    status: () => ({ phase: 'synced', rejected: false, scoped: true, message: '' }),
    exportSnapshot: () => ({}),
    flush: async () => {},
    hangulReading: () => ({ answer: 'reads' }),
  };
  const home = {
    updateStudy() {},
    toast() {},
    closePanel() {},
    attachPanelResource() {},
    showPanel() {},
  };
  const target = {
    localStorage: storage,
    addEventListener() {},
    removeEventListener() {},
    setTimeout,
    document: { querySelector: () => null },
  };
  const education = createWorldEducation({
    home,
    getProgress: () => progress,
    engine: worldLearning,
    createPlan: () => ({ selected: null, reason: '' }),
    launchGame() {},
    startLesson() {},
    startReview() {},
    position: worldPosition,
    responses: true,
    target,
    atlasNext,
    homeNext,
  });
  const ready = async () => {
    for (let tick = 0; tick < 20 && !onChange; tick += 1)
      await new Promise(resolve => setTimeout(resolve, 0));
  };
  return { education, told, excluded, ready, change: () => onChange?.() };
}

test('학습 화면 — 「나」는 새 길 홈 코치가 엔진 판일 때만 서고, 확인 중이거나 지금 판이면 null이다', async () => {
  const engine = setup();
  await engine.ready();
  const me = engine.education.me();
  assert.deepEqual(
    [me.shaky.map(r => r.unit), me.clear.map(r => r.unit), me.said.map(r => r.unit)],
    [['u.shaky'], ['u.clear'], ['u.said']],
  );
  const checking = setup({ phase: 'checking' });
  await checking.ready();
  assert.equal(checking.education.me(), null, '확인 중이면 칸이 서지 않는다');
});

test('학습 화면 — 「이미 알아요」 · 「다시 배울래요」는 코치의 tell로 적고 사건 번호를 준다. 되돌리기는 그 사건을 뺀다', async () => {
  const env = setup();
  await env.ready();
  assert.equal(env.education.tellMe('u.shaky', 'known'), 'tell-1');
  assert.equal(env.education.tellMe('u.clear', 'relearn'), 'tell-2');
  assert.deepEqual(env.told, [
    ['u.shaky', 'known'],
    ['u.clear', 'relearn'],
  ]);
  assert.equal(await env.education.undoMe('tell-2'), true, '저장되면 참으로 풀린다');
  assert.deepEqual(env.excluded, ['tell-2'], '되돌리기는 tell이 돌려준 사건을 코치의 untell로 뺀다');
  assert.equal(await env.education.undoMe('fail-1'), false, '저장되지 않으면 거짓이다(4-5 끝 판 GPT GB4)');
  assert.equal(await env.education.undoMe(null), false);
  assert.equal(env.education.tellMe('u.x', 'maybe'), null, '본인 말이 아닌 값은 적지 않는다');
});

test('학습 화면 — 「연습 기록 비우기」는 입구의 clearPractice를 부르고 그 결과를 준다. 입구가 없으면 null이다', async () => {
  const calls = [];
  const env = setup({
    atlasNext: {
      clearPractice: async options => {
        calls.push(options ?? null);
        return { ok: true, path: 'upload', revision: 2, partial: false };
      },
    },
  });
  await env.ready();
  assert.deepEqual(await env.education.clearPractice(), {
    ok: true,
    path: 'upload',
    revision: 2,
    partial: false,
  });
  assert.deepEqual(await env.education.clearPractice({ allowSkipped: 3 }), {
    ok: true,
    path: 'upload',
    revision: 2,
    partial: false,
  });
  assert.deepEqual(calls, [null, { allowSkipped: 3 }], '학생이 확인한 수를 그대로 넘긴다(F4)');
  const bare = setup({ atlasNext: {} });
  await bare.ready();
  assert.equal(await bare.education.clearPractice(), null);
});

// ── 앱의 배선(app-shell.mjs — 브라우저 셸이라 원문으로 본다, atlas-next-mock-shell.test.mjs와 같은 꼴). 변형 시험은 깬 앱 원문을 SYNK_APP_SHELL_SOURCE로 넘긴다 ──

test('앱의 배선 — 감싸기가 입구의 clearPractice를 잇고, 「내 계정」 시트가 응답 목록 뒤에 「나」 칸을 그린다. 비우기는 한 번 더 묻고 결과를 알린다', () => {
  const source = fs.readFileSync(
    process.env.SYNK_APP_SHELL_SOURCE ?? new URL('../app-shell.mjs', import.meta.url),
    'utf8',
  );
  assert.match(
    source,
    /async clearPractice\(options\)\{if\(disposed\)return null;const entry=await load\(\);return disposed\?null:entry\.clearPractice\(options\);\}/,
    '감싸기가 학생이 확인한 수(allowSkipped)를 입구에 넘긴다(F4)',
  );
  assert.match(
    source,
    /const education=life\.education,owner=client\.snapshot\?\.accountId\|\|'guest',same=\(\)=>life\.education===education&&\(client\.snapshot\?\.accountId\|\|'guest'\)===owner;/,
    '다시 묻고 다시 부르는 것은 처음 누른 로그인의 학습 화면에만 한다(4-5 코드 다시 검수 GPT -c GA1)',
  );
  assert.match(
    source,
    /for\(let asks=0;asks<3&&result\?\.code==='UNSENT_SKIPPED'&&Number\.isSafeInteger\(result\.skipped\)&&result\.skipped>0;asks\+=1\)\{\r?\n  if\(!same\(\)\|\|!window\.confirm\(meText\('me\.clearSkippedAsk',\{n:result\.skipped\}\)\)\|\|!same\(\)\)return;\r?\n  waiting\(\);try\{result=await education\.clearPractice\(\{allowSkipped:result\.skipped\}\);\}/,
    '지금 보낼 수 없는 기록의 수를 알리고 한 번 더 묻는다. 그사이 수가 늘었으면 새 수로 다시 묻는다(F4 · GPT -c GA4)',
  );
  assert.match(source, /\$\{responsesSection\(\)\}\$\{meSection\(true\)\}<div id="world-classroom-lessons">/);
  assert.match(source, /mountResponses\(\);refreshResponses\(\);mountMe\(\);waitMe\(\);/);
  assert.match(source, /if\(!window\.confirm\(meText\('me\.clearAsk'\)\)\)return;/, '비우기 전에 한 번 더 묻는다');
  assert.match(
    source,
    /result\?\.code==='UNSENT'\?'me\.clearUnsent'/,
    '못 올린 기록이 있어 멈춘 것을 따로 알린다',
  );
  assert.match(
    source,
    /\n if\(operating\)try\{await account\.restore\(\);\}catch\{[^}]*\}\r?\n(?: \/\/[^\n]*\r?\n)* if\(!sheetOpen\(view\)\)return;\r?\n if\(sheet\?\.hasDraft\?\.\(\)\)\{redrawMeParts\(\);return;\}\r?\n profile\(\);/,
    '결과와 상관없이 계정 설정 스냅샷을 새로 받아 시트를 다시 그린다(§22-4 · 4-5 Opus 대체 설계 검토 F8) — 그 시트가 열려 있을 때만, 원고가 있으면 칸만(4-5 끝 판 GPT GB1)',
  );
});

test('「나」 목록 모듈(world-me-next.mjs)은 입구 모듈이 정적으로 받는다 — 리허설 서버와 공개 묶음의 새 길 목록에 함께 싣는다', () => {
  const source = file => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
  assert.match(source('../world-atlas-next.mjs'), /^import \{ meUnits \} from '\.\/world-me-next\.mjs';/m);
  assert.ok(source('../server.mjs').includes("'/world-me-next.mjs'"), '리허설 서버가 낸다');
  assert.ok(source('../../../tools/build-world-app-public.mjs').includes("'world-me-next.mjs'"), '공개 묶음이 싣는다');
});

// ── 4-5 끝 판 처리 — 셸 원문(app-shell.mjs)의 블록을 그대로 vm에서 돌린다. 화면 · 입구는 시험용 짝이다 ──

const shellSource = () =>
  fs.readFileSync(process.env.SYNK_APP_SHELL_SOURCE ?? new URL('../app-shell.mjs', import.meta.url), 'utf8');
const deferred = () => {
  let resolve = null;
  const promise = new Promise(done => {
    resolve = done;
  });
  return { promise, resolve };
};
function shellSandbox(names, context) {
  const statements = sourceStatements(shellSource());
  vm.createContext(context);
  vm.runInContext(names.map(name => statements.declaration(name)).join('\n'), context);
  return context;
}

test('학습 화면 — 확인 중에 「나」 칸을 물으면 홈 코치가 선 뒤 한 번 알린다. 기다리는 사이 다시 물으면 같은 약속이고, 닫으면 거짓이다(4-5 끝 판 GPT GB5)', async () => {
  let phase = 'checking';
  const env = setup({ phase: () => phase });
  await env.ready();
  let settled = null;
  const pending = env.education.meReady().then(value => {
    settled = value;
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(settled, null, '확인 중에는 기다린다');
  assert.equal(env.education.meReady(), env.education.meReady(), '기다리는 사이 다시 물으면 같은 약속이다');
  phase = 'engine';
  env.change();
  await Promise.race([pending, new Promise(resolve => setTimeout(resolve, 2000))]);
  assert.equal(settled, true, '홈 코치가 엔진 판으로 서면 칸을 그릴 수 있다');
  assert.equal(await env.education.meReady(), true, '엔진 판이면 곧 참이다');
  const two = setup({ phase: 'checking' });
  await two.ready();
  let closed = null;
  const waiting = two.education.meReady().then(value => {
    closed = value;
  });
  two.education.dispose();
  await Promise.race([waiting, new Promise(resolve => setTimeout(resolve, 2000))]);
  assert.equal(closed, false, '닫으면 거짓으로 끝낸다');
});

test('앱의 비우기 — 비우는 사이 다시 누르면 묻지 않는다. 누른 시트가 닫혔으면 다시 열지 않고, 쓰던 반 과제 원고가 있으면 시트 대신 칸만 고친다(4-5 끝 판 카본 B3 · GPT GB1)', async () => {
  const run = async ({ draft = false, close = null } = {}) => {
    const calls = [];
    const confirms = [];
    const pending = deferred();
    const button = { disabled: false, isConnected: true };
    const view = { isConnected: true, querySelector: selector => (selector === '[data-me-clear]' ? button : null) };
    let kind = 'world-profile';
    const education = {
      clearPractice: () => {
        calls.push('clear');
        return pending.promise;
      },
    };
    const context = shellSandbox(['clearingPractice', 'CLEAR_SLOW_MS', 'clearPracticeNow', 'sheetOpen'], {
      setTimeout: () => 1,
      clearTimeout: () => {},
      window: {
        confirm: text => {
          confirms.push(text);
          return true;
        },
      },
      $: selector => (selector === '#panel-content .ws-me' && view.isConnected ? view : null),
      meText: key => key,
      life: { education },
      client: { snapshot: { accountId: 'a' } },
      home: { toast: text => calls.push(`toast:${text}`), openPanel: () => kind },
      operating: true,
      account: {
        restore: async () => {
          calls.push('restore');
        },
      },
      sheet: { hasDraft: () => draft },
      profile: () => calls.push('profile'),
      redrawMeParts: () => calls.push('parts'),
    });
    const first = context.clearPracticeNow();
    // 두 번째 누름은 기다리지 않는다 — 겹침 막이가 빠진 변형에서는 첫 비우기를 기다리며 멈춘다.
    await Promise.race([context.clearPracticeNow(), new Promise(resolve => setTimeout(resolve, 50))]);
    assert.equal(button.disabled, true, '비우는 사이 단추를 막는다');
    close?.({ view, shut: () => (kind = '') });
    pending.resolve({ ok: true });
    await first;
    return { calls, confirms, button };
  };
  const plain = await run();
  assert.deepEqual(plain.confirms, ['me.clearAsk'], '비우는 사이 다시 누른 것은 묻지 않는다');
  assert.deepEqual(plain.calls, ['toast:me.clearing', 'clear', 'toast:me.clearDone', 'restore', 'profile']);
  assert.equal(plain.button.disabled, false, '끝나면 단추를 푼다');
  const draft = await run({ draft: true });
  assert.deepEqual(draft.calls.slice(-2), ['restore', 'parts'], '원고가 있으면 시트를 다시 그리지 않고 칸만 고친다');
  const closing = await run({ close: ({ shut }) => shut() });
  assert.deepEqual(closing.calls.slice(-1), ['restore'], '닫는 중(닫기 전환)이면 시트를 다시 열지 않는다');
  const gone = await run({
    close: ({ view }) => {
      view.isConnected = false;
    },
  });
  assert.deepEqual(gone.calls.slice(-1), ['restore'], '시트가 사라졌으면 그리지 않는다');
});

test('앱의 비우기 진행 — 비우는 동안 단추 글과 상태 알림으로 보이고, 한 번 부른 비우기가 10초를 넘기면 한 번 더 알린다. 다시 묻는 사이에는 알리지 않고 끝나면 단추 글을 되돌린다(설계 주인 11-20 밤 · 계획 §24-8)', async () => {
  const calls = [];
  const timers = [];
  const first = deferred();
  const second = deferred();
  const answers = [first.promise, second.promise];
  const live = () => timers.filter(timer => !timer.cleared).length;
  const button = { disabled: false, isConnected: true, textContent: 'me.clearButton' };
  const view = { isConnected: true, querySelector: selector => (selector === '[data-me-clear]' ? button : null) };
  const context = shellSandbox(['clearingPractice', 'CLEAR_SLOW_MS', 'clearPracticeNow', 'sheetOpen'], {
    setTimeout: (fn, ms) => {
      timers.push({ fn, ms, cleared: false });
      return timers.length;
    },
    clearTimeout: id => {
      if (id) timers[id - 1].cleared = true;
    },
    window: {
      confirm: text => {
        calls.push(`confirm:${text}:${live()}`);
        return true;
      },
    },
    $: selector => (selector === '#panel-content .ws-me' && view.isConnected ? view : null),
    meText: key => key,
    life: {
      education: {
        clearPractice: options => {
          calls.push(`clear:${options?.allowSkipped ?? ''}`);
          return answers.shift();
        },
      },
    },
    client: { snapshot: { accountId: 'a' } },
    home: { toast: text => calls.push(`toast:${text}`), openPanel: () => 'world-profile' },
    operating: false,
    account: { restore: async () => {} },
    sheet: { hasDraft: () => false },
    profile: () => calls.push('profile'),
    redrawMeParts: () => calls.push('parts'),
  });
  const run = context.clearPracticeNow();
  assert.equal(button.textContent, 'me.clearing', '비우는 동안 단추 글이 진행을 말한다');
  assert.equal(button.disabled, true);
  assert.deepEqual(timers.map(timer => timer.ms), [10000], '한 번 부른 비우기가 10초를 넘기면 한 번 더 알린다');
  timers[0].fn();
  first.resolve({ ok: false, code: 'UNSENT_SKIPPED', skipped: 2 });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(timers.map(timer => [timer.ms, timer.cleared]), [[10000, true], [10000, false]], '다시 부르면 새로 잰다');
  assert.equal(button.textContent, 'me.clearing');
  second.resolve({ ok: true });
  await run;
  assert.deepEqual(calls, [
    'confirm:me.clearAsk:0',
    'toast:me.clearing',
    'clear:',
    'toast:me.clearingSlow',
    'confirm:me.clearSkippedAsk:0',
    'toast:me.clearing',
    'clear:2',
    'toast:me.clearDone',
    'profile',
  ]);
  assert.equal(live(), 0, '끝나면 기다림 알림을 걷는다');
  assert.equal(button.textContent, 'me.clearButton', '끝나면 단추 글을 되돌린다');
  assert.equal(button.disabled, false);
});

test('앱의 「나」 칸 — 확인 중에 연 시트는 홈 코치가 선 뒤 칸을 제자리(반 수업 앞)에 넣는다. 그사이 닫았거나 이미 칸이 있으면 넣지 않는다(4-5 끝 판 GPT GB5)', async () => {
  const run = async ({ ready = true, close = false, present = false } = {}) => {
    const inserted = [];
    const mounted = [];
    const wait = deferred();
    const view = { isConnected: true };
    const anchor = { insertAdjacentHTML: (where, html) => inserted.push([where, html]) };
    let kind = 'world-profile';
    const nodes = {
      '#panel-content .ws-me': view,
      '#panel-content [data-world-me]': present ? {} : null,
      '#panel-content #world-classroom-lessons': anchor,
    };
    const context = shellSandbox(['waitMe', 'sheetOpen'], {
      life: { education: { meReady: () => wait.promise } },
      $: selector => nodes[selector] ?? null,
      home: { openPanel: () => kind },
      meSection: () => '<section data-world-me></section>',
      mountMe: () => mounted.push('me'),
    });
    context.waitMe();
    if (close) kind = '';
    wait.resolve(ready);
    await wait.promise;
    await null;
    return { inserted, mounted };
  };
  const done = await run();
  assert.deepEqual(done.inserted, [['beforebegin', '<section data-world-me></section>']]);
  assert.deepEqual(done.mounted, ['me'], '넣은 칸의 단추를 잇는다');
  assert.deepEqual((await run({ ready: false })).inserted, [], '엔진 판으로 서지 않았으면 넣지 않는다');
  assert.deepEqual((await run({ close: true })).inserted, [], '닫는 중이면 넣지 않는다');
  assert.deepEqual((await run({ present: true })).inserted, [], '이미 칸이 있으면 기다리지 않는다');
});

test('앱의 「나」 칸 — 제목의 수는 보이는 줄(되돌리기 줄 포함)로, 「더 보기」는 되돌리기로 가린 단위를 뺀 줄로 센다. 되돌리기 줄이 있으면 빈 안내를 쓰지 않는다(4-5 끝 판 카본 B2)', () => {
  const rows = (prefix, n) =>
    Array.from({ length: n }, (_, i) => ({ unit: `${prefix}${i}`, label: `${prefix}${i}`, lastAt: 1 }));
  let me = { shaky: [], clear: [], said: [] };
  const context = shellSandbox(['ME_PAGE', 'meUndo', 'meSection'], {
    meNow: () => me,
    meText: (key, values) => (values ? `${key}=${values.n ?? values.label}` : key),
    escape: String,
    t: key => key,
    Date,
  });
  vm.runInContext("meUndo={unit:'s0',eventId:'e1',label:'s0',state:'said',at:Date.now()};", context);
  // 하나뿐인 목록에서 「다시 배울래요」 — 그 단위가 세 목록 밖으로 빠졌다.
  let html = context.meSection();
  assert.match(html, /<h4>me\.said=1<\/h4>/, '되돌리기 줄 하나가 보이면 1이다(0개 제목이 아니다)');
  assert.match(html, /me\.note/, '되돌리기 줄이 있으면 「아직 나눠 보여 줄 말이 없어요」를 쓰지 않는다');
  assert.doesNotMatch(html, /me\.empty/);
  // 그 단위가 흔들리는 말(다섯 줄)로 옮겨 가 가려졌다 — 보이는 줄은 다섯이고 「더 보기」가 없다.
  me = { shaky: [...rows('k', 5), { unit: 's0', label: 's0', lastAt: 0 }], clear: [], said: [] };
  html = context.meSection();
  assert.match(html, /<h4>me\.shaky=5<\/h4>/, '가린 단위는 수에 넣지 않는다');
  assert.doesNotMatch(html, /data-me-more="shaky"/, '숨긴 줄이 없으면 「더 보기」도 없다');
  assert.match(html, /<h4>me\.said=1<\/h4>/);
});

test('앱의 「내가 남긴 응답」 — 「더 보기」는 학생이 누른 때만 펼친 것으로 보고 다시 그린 칸에 잇는다. 서버 읽기 뒤 다시 그리면 초점을 같은 응답으로 돌려준다(4-5 끝 판 GPT GB6 · GB7 · 카본 B1)', () => {
  const source = shellSource();
  const context = shellSandbox(['responsesOpened', 'openResponses'], {});
  const responsesOpened = vm.runInContext('responsesOpened', context); // const 선언은 맥락의 칸이 아니다
  const hidden = [{ hidden: true }, { hidden: true }];
  let removed = 0;
  const box = {
    dataset: {},
    querySelectorAll: selector => (selector === '[data-response-later]' ? hidden : []),
    querySelector: selector => (selector === '[data-responses-more]' ? { remove: () => (removed += 1) } : null),
  };
  assert.equal(responsesOpened(box), false, '단추가 없던 짧은 목록도 누르기 전에는 펼친 것이 아니다');
  context.openResponses(box);
  assert.equal(responsesOpened(box), true);
  assert.deepEqual([hidden.map(row => row.hidden), removed], [[false, false], 1], '숨긴 줄을 펴고 단추를 걷는다');
  assert.doesNotMatch(source, /const open=!box\.querySelector\('\[data-responses-more\]'\)/, '단추가 없음을 펼침으로 보지 않는다');
  assert.match(source, /const open=responsesOpened\(box\),focused=box\.contains\(document\.activeElement\)\?document\.activeElement:null,keep=focused\?\.dataset\?\.responseRemove\?\?null;/);
  assert.match(
    source,
    /if\(focused&&next\)\(\[\.\.\.next\.querySelectorAll\('\[data-response-remove\]'\)\]\.find\(button=>button\.dataset\.responseRemove===keep&&!button\.closest\('\[hidden\]'\)\)\|\|next\.querySelector\('h3'\)\)\?\.focus\?\.\(\{preventScroll:true\}\);/,
    '초점이 칸 안에 있었으면 같은 응답의 단추로, 없으면 칸 제목으로',
  );
  assert.match(source, /if\(open&&next\)openResponses\(next\);/, '펼친 채면 다시 그린 칸도 편다');
});

test('앱의 「나」 칸 되돌리기 — 저장이 끝난 뒤에 칸을 다시 그리고, 저장되지 않으면 되돌리기를 남긴 채 알린다. 기다리는 사이 다시 누르면 한 번만 뺀다(4-5 끝 판 GPT GB4)', async () => {
  const run = async answer => {
    const calls = [];
    const pending = deferred();
    let handler = null;
    const box = { isConnected: true, addEventListener: (type, fn) => (handler = fn) };
    const undo = { disabled: false, dataset: { meUndo: 'tell-9' } };
    const context = shellSandbox(['meUndo', 'mountMe'], {
      $: selector => (selector === '#panel-content [data-world-me]' ? box : null),
      life: {
        education: {
          undoMe: id => {
            calls.push(`undo:${id}`);
            return pending.promise;
          },
        },
      },
      home: { toast: text => calls.push(`toast:${text}`) },
      meText: key => key,
      redrawMe: () => calls.push('redraw'),
      clearPracticeNow: () => calls.push('clear'),
      meNow: () => null,
    });
    vm.runInContext("meUndo={unit:'u1',eventId:'tell-9',label:'u1',state:'said',at:0};", context);
    context.mountMe();
    const click = () => handler({ target: { closest: selector => (selector === '[data-me-undo]' ? undo : null) } });
    click();
    click();
    assert.equal(undo.disabled, true, '기다리는 사이 단추를 막는다');
    pending.resolve(answer);
    await pending.promise;
    await new Promise(resolve => setTimeout(resolve, 0));
    return { calls, undo, left: vm.runInContext('meUndo', context) };
  };
  const saved = await run(true);
  assert.deepEqual(saved.calls, ['undo:tell-9', 'redraw'], '저장된 뒤에 한 번 그린다');
  assert.equal(saved.left, null, '되돌리기를 걷는다');
  const failed = await run(false);
  assert.deepEqual(failed.calls, ['undo:tell-9', 'toast:me.toldFailed'], '저장되지 않으면 알리고 다시 그리지 않는다');
  assert.equal(failed.undo.disabled, false, '되돌리기를 다시 누를 수 있다');
  assert.equal(failed.left?.eventId, 'tell-9', '되돌리기를 남긴다');
});
