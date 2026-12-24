'use strict';
/* 몽골어 검문 — 문법 층 답 해석의 «실패 방향» 회귀 (2026-09-06 · 철학 5회차 심문 아스트라 A6)
 *
 * 무엇을 지키나: 산문 폴백이 「판정: 정상 아님」을 `정상` 으로 읽던 구멍. 부정 판정을 통과로 읽으면
 *   다른 층이 초록일 때 «종합 통과»에 보태져 「판정불능은 통과가 아니다」가 깨진다.
 *
 * 실제 제미나이 왕복은 하지 않는다. 아래 main 검사는 API와 파일 입출력을 메모리 대역으로 바꾼다.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const 대조 = require(path.join(path.resolve(__dirname, '..'), 'tools', '몽골어대조.js'));

test('🔴 「정상 아님」은 정상이 아니다 — 부정이 붙으면 판정불능(null · 통과 아님)', () => {
  assert.strictEqual(대조.판정추출('판정: 정상 아님. 문법이 파손되어 있습니다.'), null);
  assert.strictEqual(대조.판정추출('판정: 정상이 아닙니다'), null);
  assert.strictEqual(대조.판정추출('판정: 정상적이지 않습니다'), null);
  assert.strictEqual(대조.판정추출('판정 : 정상은 아님'), null);
  /* 「파손 아님」을 정상으로 뒤집어 읽지도 않는다 — 산문은 못 믿는다 */
  assert.strictEqual(대조.판정추출('판정: 파손 아님'), null);
  /* 6회차 심문(아스트라) — 부정이 몇 어절 뒤에 오는 꼴 셋이 첫 수리를 지나갔다 */
  assert.strictEqual(대조.판정추출('판정: 정상으로 볼 수 없습니다.'), null);
  assert.strictEqual(대조.판정추출('판정: 정상이라 할 수 없다'), null);
  assert.strictEqual(대조.판정추출('판정: 정상 범위에 들지 못한다'), null);
  /* 마침표 «뒤»의 부정은 다른 문장이다 — 여기서 「없음」은 판정을 뒤집지 않는다 */
  assert.strictEqual(대조.판정추출('판정: 정상. 이유: 문제 없음'), '정상');
});

test('부정이 없으면 그대로 읽는다 — 정상·어색·파손 셋', () => {
  assert.strictEqual(대조.판정추출('판정: 정상'), '정상');
  assert.strictEqual(대조.판정추출('판정: 정상. 이유 없음'), '정상');
  assert.strictEqual(대조.판정추출('판정：정상입니다'), '정상');
  assert.strictEqual(대조.판정추출('판정: 어색 — 조사가 어긋났다'), '어색');
  assert.strictEqual(대조.판정추출('판정: 파손'), '파손');
  assert.strictEqual(대조.판정추출('아무 말도 없다'), null);
  assert.strictEqual(대조.판정추출(''), null);
});

test('문법파싱 — JSON 이 1순위, 산문은 폴백, 부정 산문은 null 로 실패한다', () => {
  assert.deepStrictEqual(
    대조.문법파싱(JSON.stringify({ 판정: '어색', 이유: 'x', 문제문장: 'y' })),
    { 판정: '어색', 이유: 'x', 문제문장: 'y' },
  );
  assert.strictEqual(대조.문법파싱('판정: 정상 아님. 문법이 파손되어 있습니다.'), null);
  const 산문 = 대조.문법파싱('판정: 정상\n이유: 없음');
  assert.ok(산문 && 산문.판정 === '정상', '부정 없는 산문은 그대로 읽는다');
});

test('실제 CLI 판정은 뜻 검토를 대기시키며 정상·정상 아님을 자동 통과시키지 않는다', async () => {
  const filename = path.resolve(__dirname, '../tools/몽골어대조.js');
  const source = fs.readFileSync(filename, 'utf8');
  for (const grammar of [JSON.stringify({ 판정: '정상', 이유: '' }), '판정: 정상 아님']) {
    const logs = [], ledger = [], pushed = [];
    const fakeProcess = { argv: ['node', filename, '안녕하세요', 'Сайн байна уу.'], env: {}, stdout: { isTTY: false }, exit(code) { throw new Error(`unexpected exit ${code}`); } };
    const fakeFs = {
      existsSync: () => true,
      readFileSync: () => 'test-key',
      mkdirSync() {},
      appendFileSync(_file, row) { ledger.push(JSON.parse(row)); },
    };
    const mockedRequire = (id) => {
      if (id === 'fs') return fakeFs;
      if (id === './모델정책.js') return { 기본용도: () => '글', 제미나이설정: () => ({ model: 'test-model', thinking_level: 'high' }), 제미나이키경로: () => 'test-key-file' };
      if (id === './lib/몽골어맞춤법.js') return { 맞춤법검사: async () => ({ 의심: [], 허용: [], 제안: {} }) };
      if (id === './lib/제미나이호출.js') return { 제미나이: async (_key, _model, _prompt, options) => options.schema ? grammar : '안녕하세요', 재시도가능: () => false };
      // 공용 작업본에서 쓴 장부를 곧바로 올리는 도우미(10-21) — 시험에서는 부른 경로만 적는다
      if (id === './lib/장부올리기.js') return { 장부올리기: async (paths) => { pushed.push([...paths]); return { 결과: '건너뜀', 이유: '시험' }; }, 장부올리기글: () => null };
      if (id === 'path' || id === 'crypto') return require(id);
      throw new Error(`unexpected dependency ${id}`);
    };
    await vm.runInNewContext(source + '\nmain();', {
      require: mockedRequire, module: { exports: {} }, __dirname: path.dirname(filename),
      process: fakeProcess, console: { log: (...args) => logs.push(args.join(' ')), error: (...args) => logs.push(args.join(' ')) }, Buffer,
    }, { filename });
    assert.strictEqual(fakeProcess.exitCode, 2);
    assert.strictEqual(ledger.length, 1);
    assert.strictEqual(ledger[0].통과, false);
    assert.strictEqual(ledger[0].층.뜻, null);
    const outcome = require('../tools/몽골어출구.js').한판읽기(logs.join('\n'), fakeProcess.exitCode);
    assert.strictEqual(outcome.갈래, '검수');
    assert.strictEqual(ledger[0].사유, grammar.startsWith('{') ? '공식 앱 뜻 검토 대기' : '판정불능');
    assert.deepStrictEqual(pushed, [['docs/_ops/몽골어검문.jsonl']], '장부를 적은 뒤 그 장부만 올리기를 부른다');
  }
});

/* ── 12-03 교차 검수(lab-check-bottleneck-20261203) CA2 · GA8 · CA3 ──
 * main을 메모리 대역으로 돌린다. 무료 문(제미나이) · 구독 통로(부르기) 호출을 차례로 남기고, 화면 줄 · 장부 · 종료 코드를 돌려준다. */
const 문법층 = (prompt) => /문법과 자연스러움/.test(prompt);
async function 검문돌리기({ argv, env = {}, 기본모델 = 'gemini-3.8-flash', 제미나이, 구독 }) {
  const filename = path.resolve(__dirname, '../tools/몽골어대조.js');
  const source = fs.readFileSync(filename, 'utf8');
  const logs = [], ledger = [], 호출 = [], 넘긴옵션 = [];
  const fakeProcess = { argv: ['node', filename, ...argv], env, stdout: { isTTY: false }, exit(code) { throw new Error(`unexpected exit ${code}`); } };
  const fakeFs = { existsSync: () => true, readFileSync: () => 'test-key', mkdirSync() {}, appendFileSync(_file, row) { ledger.push(JSON.parse(row)); } };
  const mockedRequire = (id) => {
    if (id === 'fs') return fakeFs;
    if (id === './모델정책.js') return { 기본용도: () => '글', 제미나이설정: () => ({ model: 기본모델, thinking_level: 'high' }), 제미나이키경로: () => 'test-key-file' };
    if (id === './lib/몽골어맞춤법.js') return { 맞춤법검사: async () => ({ 의심: [], 허용: [], 제안: {} }) };
    if (id === './lib/제미나이호출.js') {
      return {
        제미나이: async (_key, model, prompt, options) => {
          넘긴옵션.push({ 문: '무료', 구독스튜디오먼저: options.구독스튜디오먼저, 구독검수: options.구독검수 });
          const 한번 = { 문: '무료', 층: 문법층(prompt) ? '문법' : '역번역', model, prompt, schema: !!options.schema, thinking: options.thinking };
          호출.push(한번);
          return 제미나이(한번, options);
        },
        재시도가능: () => false,
      };
    }
    if (id === './lib/제미나이구독호출.js' && 구독) {
      return {
        부르기: async ({ model, prompt, schema, thinking, 스튜디오먼저 }) => {
          넘긴옵션.push({ 문: '구독', 스튜디오먼저 });
          const 한번 = { 문: '구독', 층: 문법층(prompt) ? '문법' : '역번역', model, prompt, schema: !!schema, thinking };
          호출.push(한번);
          return 구독(한번);
        },
        // 요청 이름만으로 짐작한 옛 표시가 다시 들어오면 이 값(hydrogen)이 화면에 보인다
        구독모델: (model) => (model === 'gemini-3.8-flash' ? 'gemini-4-hydrogen-high' : `${model}-high`),
      };
    }
    if (id === './lib/장부올리기.js') return { 장부올리기: async () => ({ 결과: '건너뜀', 이유: '시험' }), 장부올리기글: () => null };
    if (id === 'path' || id === 'crypto') return require(id);
    throw new Error(`unexpected dependency ${id}`);
  };
  const 끝 = vm.runInNewContext(source + '\nmain();', {
    require: mockedRequire, module: { exports: {} }, __dirname: path.dirname(filename),
    process: fakeProcess, console: { log: (...args) => logs.push(args.join(' ')), error: (...args) => logs.push(args.join(' ')) }, Buffer,
  }, { filename });
  return { 끝, logs, ledger, 호출, 넘긴옵션, process: fakeProcess, 모델줄: () => logs.find((l) => l.startsWith('모델:')) || '' };
}
const 빈답 = () => new Error('구독 통로 실패(종료 2) — 확인 불가: 제미나이 구독 호출 실패 — agy가 빈 답을 냈다');

test('CA2 — 문법 스키마 호출이 빈 답이면 같은 문법모델 · 문법사고로 스키마 없이 한 번만 다시 부르고, JSON 답 · 산문 답 둘 다 읽는다', async () => {
  for (const [다시답, 판정] of [[JSON.stringify({ 판정: '정상', 이유: '', 문제문장: '' }), '정상'], ['판정: 어색 — 조사가 어긋났다', '어색']]) {
    const r = await 검문돌리기({
      argv: ['안녕하세요', 'Сайн байна уу.'],
      env: { GEMINI_GRAMMAR_MODEL: 'grammar-model' },
      제미나이: (한번, options) => {
        if (한번.층 !== '문법') return '안녕하세요';
        if (options.schema) throw 빈답();
        return 다시답;
      },
    });
    await r.끝;
    const 문법 = r.호출.filter((x) => x.층 === '문법');
    assert.strictEqual(문법.length, 2, '스키마 호출 하나 + 스키마 없이 한 번');
    assert.deepStrictEqual(문법.map((x) => x.schema), [true, false]);
    assert.ok(문법.every((x) => x.model === 'grammar-model' && x.thinking === 'high'), JSON.stringify(문법.map((x) => [x.model, x.thinking])));
    assert.ok(문법[1].prompt.startsWith(문법[0].prompt), '같은 지시 뒤에 JSON 꼴만 덧붙인다');
    assert.match(문법[1].prompt, /JSON 한 덩어리만 낸다/);
    assert.strictEqual(r.ledger.length, 1);
    assert.strictEqual(r.ledger[0].층.문법, 판정, `다시 받은 답(${다시답})을 문법파싱이 읽는다`);
    assert.strictEqual(r.process.exitCode, 2, '뜻 검토 대기 — 통과 아님');
  }
});

test('CA2 — 빈 답이 아닌 오류(500 · 권한)는 다시 부르지 않고 그대로 실행 오류로 끝난다', async () => {
  for (const 오류 of ['500 Internal error', '403 권한이 없다']) {
    const r = await 검문돌리기({
      argv: ['안녕하세요', 'Сайн байна уу.'],
      제미나이: (한번) => { if (한번.층 === '문법') throw new Error(오류); return '안녕하세요'; },
    });
    await assert.rejects(r.끝, (e) => e.message === 오류);
    assert.strictEqual(r.호출.filter((x) => x.층 === '문법').length, 1, `${오류}: 다시 부르지 않는다`);
    assert.strictEqual(r.호출.filter((x) => x.층 === '역번역').length, 0);
    assert.strictEqual(r.ledger.length, 0);
  }
});

test('GA8 · CA3 — --구독 --원문없음은 역번역을 안 부르니 역번역 모델(hydrogen)을 적지 않고, 역번역을 부르면 실제로 부른 구독 모델을 적는다', async () => {
  const 구독 = (한번) => ({
    text: 한번.층 === '문법' ? JSON.stringify({ 판정: '정상', 이유: '' }) : '안녕하세요',
    selectedModel: 한번.model === 'gemini-3.8-flash' ? 'gemini-4-hydrogen-high' : `${한번.model}-high`,
    requestedModel: 한번.model,
  });
  const 반쪽 = await 검문돌리기({ argv: ['--원문없음', 'Сайн байна уу.', '--구독'], 구독 });
  await 반쪽.끝;
  assert.deepStrictEqual(반쪽.호출.map((x) => [x.문, x.층, x.model]), [['구독', '문법', 'gemini-4-carbon']], '문법 층만 불렀다');
  assert.ok(!/hydrogen/.test(반쪽.모델줄()), 반쪽.모델줄());
  assert.match(반쪽.모델줄(), /문법 채점은 gemini-4-carbon/);
  assert.ok(!/구독 통로에서는/.test(반쪽.모델줄()), '카본은 같은 모델(gemini-4-carbon-high)이라 덧붙이지 않는다');

  const 온 = await 검문돌리기({ argv: ['안녕하세요', 'Сайн байна уу.', '--구독'], 구독 });
  await 온.끝;
  assert.deepStrictEqual(온.호출.map((x) => [x.층, x.model]), [['문법', 'gemini-4-carbon'], ['역번역', 'gemini-3.8-flash']]);
  assert.match(온.모델줄(), /^모델: gemini-3\.8-flash · thinking=high \(구독 통로에서는 gemini-4-hydrogen-high\)/);
});

test('GA8 · CA3 — 무료 몫 상한으로 구독 통로에 넘겼을 때 실제 구독 모델이 요청과 다르면 「같은 모델」 대신 그 모델을 적는다', async () => {
  const 넘김답 = (model, 한번) => ({
    text: 한번.층 === '문법' ? JSON.stringify({ 판정: '정상', 이유: '' }) : '안녕하세요',
    대체: { from: 'google-ai-studio-free-api', 사유: '하루 몫 상한', 다시초: null },
    model, requestedModel: 한번.model, route: 'google-ai-subscription',
  });
  const 다름 = await 검문돌리기({ argv: ['안녕하세요', 'Сайн байна уу.'], 제미나이: (한번) => 넘김답('gemini-4-hydrogen-high', 한번) });
  await 다름.끝;
  assert.ok(다름.호출.every((x) => x.문 === '무료' && x.model === 'gemini-3.8-flash'));
  assert.ok(!/같은 모델/.test(다름.모델줄()), 다름.모델줄());
  assert.match(다름.모델줄(), /무료 몫 상한\(하루 몫 상한\) → 구독 문으로 넘김\(구독 통로 gemini-4-hydrogen-high · /);
  assert.strictEqual(다름.ledger[0].문, '글→구독');

  const 같음 = await 검문돌리기({ argv: ['안녕하세요', 'Сайн байна уу.'], 기본모델: 'gemini-4-carbon', 제미나이: (한번) => 넘김답('gemini-4-carbon-high', 한번) });
  await 같음.끝;
  assert.match(같음.모델줄(), /구독 문으로 넘김\(같은 모델 · /);
});

test('12-18 「옮겨 줘」 — 구독 부름(--구독)은 AI 스튜디오가 먼저 받게 스튜디오먼저를, 무료 문은 몫 대체가 스튜디오부터 가게 구독스튜디오먼저를 준다', async () => {
  const 답 = (한번) => ({ text: 한번.층 === '문법' ? JSON.stringify({ 판정: '정상', 이유: '' }) : '안녕하세요', selectedModel: `${한번.model}-studio` });
  const 구 = await 검문돌리기({ argv: ['안녕하세요', 'Сайн байна уу.', '--구독'], 구독: 답 });
  await 구.끝;
  assert.deepStrictEqual(구.넘긴옵션, [{ 문: '구독', 스튜디오먼저: true }, { 문: '구독', 스튜디오먼저: true }]);
  assert.match(구.모델줄(), /문법 채점은 gemini-4-carbon/);
  const 무 = await 검문돌리기({ argv: ['안녕하세요', 'Сайн байна уу.'], 제미나이: (한번) => 답(한번) });
  await 무.끝;
  // 구독검수(12-24): 몫 대체 부름도 검수라 2027-01-03까지는 스튜디오 대신 바로 agy로 간다
  assert.deepStrictEqual(무.넘긴옵션, [{ 문: '무료', 구독스튜디오먼저: true, 구독검수: true }, { 문: '무료', 구독스튜디오먼저: true, 구독검수: true }]);
});
