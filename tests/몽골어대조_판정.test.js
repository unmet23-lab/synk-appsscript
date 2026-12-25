'use strict';
/* 몽골어 검문이 네 칸(뜻 틀림, 철자, 오해나 비속어, 말맛)으로 답하고 앞의 셋만 막는지 본다(2026-12-24).
 *
 * 무엇을 지키나: 말맛은 무엇이 들었든 막지 않는다. 눈 하나라도 답을 못 내면 그 칸은 「없음」이 아니라 「못 쟀다」이고 통과가 아니다.
 *   (09-06에는 산문 답 「판정: 정상 아님」을 정상으로 읽어 못 읽은 답이 통과에 보태지던 구멍이 있었다. 이제 JSON만 읽는다.)
 *
 * 실제 모델은 부르지 않는다. main은 API와 파일 입출력을 메모리 대역으로 바꿔 돌린다.
 */
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

const 대조 = require('../tools/몽골어대조.js');
const { 한판읽기 } = require('../tools/몽골어출구.js');

const 글 = 'Сайн байна уу. Шалгалтын танхимд орно.';
const 지적 = (...줄들) => JSON.stringify({ 지적: 줄들.map(([칸, 문제, 고칠말 = 'x', 까닭 = 'y']) => ({ 칸, 문제, 고칠말, 까닭 })) });
const 틀림 = (...줄들) => JSON.stringify({ 틀림: 줄들.map(([원문, 번역, 까닭 = 'y']) => ({ 원문, 번역, 까닭 })) });

test('글 답은 세 칸으로 갈라 읽고, 글에 없는 말을 짚은 지적은 따로 모은다', () => {
  const 칸 = 대조.글답읽기(지적(['철자', 'танхимд'], ['오해', 'байна  уу'], ['말맛', 'орно'], ['철자', 'хуримын'], ['없는칸', 'орно']), 글);
  assert.deepStrictEqual(칸, { 철자: ['танхимд → x: y'], 오해: ['байна уу → x: y'], 말맛: ['орно → x: y'], 못찾음: ['철자: хуримын', '없는칸: орно'] });
  assert.deepStrictEqual(대조.글답읽기(지적(), 글), { 철자: [], 오해: [], 말맛: [], 못찾음: [] });
});

/* 2026-12-25 깨 보기에서 실제로 새던 꼴. 모델이 틀린 철자와 비속어를 짚었는데 옮긴 꼴이 글자 그대로가 아니라서 버려지고 통과가 됐다 */
test('막는 칸의 지적은 옮긴 꼴이 조금 달라도 살아 있고, 글에 없는 말뿐이면 통과가 아니라 못 잰 것이다', () => {
  const 글 = 'Сайн байна уу? Би өнөөдөр «Шинэ» номоо уншсан.\nӨдөр бүрт баярлалаа!';
  const 끝 = (...줄) => 대조.마지막말({ 뜻: [], ...대조.글답읽기(지적(...줄), 글) });
  const 샌것 = [['철자', 'бүрт'], ['철자', 'сайн байна уу'], ['철자', '"бүрт"'], ['오해', '«бүрт»'], ['오해', '“Бүрт”'], ['철자', '「Өдөр бүрт」'], ['철자', 'баярлалаа.'], ['철자', 'Өдөр бүрт...'], ['철자', 'Сайн байна'.normalize('NFD')],
    ['철자', 'бүрт(사전 제안 бүрд)'], ['철자', 'бүрт → бүрд'], ['오해나 비속어', 'бүрт'], ['철자 틀림', 'бүрт '], ['철자', 'Би … уншсан'], ['철자', 'номоо / бүрт'], ['철자', 'Шинэ номоо уншсан. Өдөр'],
    ...['бүрт: бүрд', 'бүрт – бүрд', 'бүрт = бүрд', 'бүрт ➔ бүрд', 'бүрт [бүрд]', 'номоо · бүрт', 'номоо\nбүрт', '철자 틀림: бүрт'].flatMap((문제) => [['철자', 문제], ['오해', 문제]])]
    .filter((x) => !/고칠 곳이 있다/.test(끝(x).얼굴)).map((x) => x.join(' '));
  assert.deepStrictEqual(샌것, []);
  for (const x of [['철자', 'хуримын'], ['오해', ''], ['spelling', 'бүрт'], ['철자', 'хуримын: танхим'], ['철자', '틀린 말']]) assert.match(끝(x).얼굴, /못 쟀다/, x.join(' '));
  assert.match(끝(['말맛', 'хуримын']).얼굴, /통과/, '말맛은 막는 칸이 아니라 못 찾아도 막지 않는다');
  assert.match(끝(['철자', 'бүрт'], ['오해', 'хуримын']).얼굴, /고칠 곳이 있다/, '찾은 지적이 있으면 그것으로 막는다');
});

test('못 읽은 답은 빈 칸이 아니라 null이다', () => {
  for (const 답 of ['판정: 정상 아님', '', null, '{"판정":"정상"}']) {
    assert.strictEqual(대조.글답읽기(답, 글), null, String(답));
    assert.strictEqual(대조.뜻답읽기(답), null, String(답));
  }
  assert.deepStrictEqual(대조.뜻답읽기(틀림(['시험장', 'хурим', '결혼식장이 됐다'])), ['시험장 → хурим: 결혼식장이 됐다']);
});

test('막는 것은 뜻, 철자, 오해 셋뿐이고 말맛은 막지 않는다', () => {
  const 빈 = { 뜻: [], 철자: [], 오해: [], 말맛: [] };
  assert.strictEqual(대조.마지막말(빈).통과, true);
  assert.strictEqual(대조.마지막말({ ...빈, 말맛: ['더 나은 말', '하나 더'] }).통과, true);
  for (const k of ['뜻', '철자', '오해']) {
    assert.match(대조.마지막말({ ...빈, [k]: ['x'] }).얼굴, /고칠 곳이 있다/, k);
    const 못잼 = 대조.마지막말({ ...빈, [k]: null });
    assert.strictEqual(못잼.통과, false, k);
    assert.match(못잼.사유, /층 미실행/, k);
  }
  assert.match(대조.마지막말({ ...빈, 뜻: null }, { 원문없음: true }).얼굴, /반쪽/, '원문이 없으면 뜻을 못 잰 채로 반쪽이라고 말한다');
  assert.strictEqual(대조.마지막말({ ...빈, 뜻: null }, { 원문없음: true }).통과, false);
});

/* main을 메모리 대역으로 돌린다. 무료 문(제미나이)과 구독 통로(부르기) 호출을 차례로 남기고, 화면 줄, 장부, 종료 코드를 돌려준다. */
const 어느눈 = (prompt) => (/고칠 곳만 찾아라/.test(prompt) ? '문법' : /\[직역\]/.test(prompt) ? '뜻' : '역번역');
const 깨끗 = (한번) => ({ 문법: 지적(), 뜻: 틀림(), 역번역: '안녕하세요' }[한번.층]);
async function 검문돌리기({ argv = ['안녕하세요', 글], env = {}, 기본모델 = 'gemini-3.8-flash', 제미나이 = 깨끗, 구독, 사전 = async () => ({ 의심: [], 허용: [], 제안: {} }) }) {
  const filename = path.resolve(__dirname, '../tools/몽골어대조.js');
  const source = fs.readFileSync(filename, 'utf8');
  const logs = [], ledger = [], 호출 = [], 넘긴옵션 = [], pushed = [];
  const fakeProcess = { argv: ['node', filename, ...argv], env, stdout: { isTTY: false }, exit(code) { throw new Error(`unexpected exit ${code}`); } };
  const fakeFs = { existsSync: () => true, readFileSync: () => 'test-key', mkdirSync() {}, appendFileSync(_file, row) { ledger.push(JSON.parse(row)); } };
  const mockedRequire = (id) => {
    if (id === 'fs') return fakeFs;
    if (id === './모델정책.js') return { 기본용도: () => '글', 제미나이설정: () => ({ model: 기본모델, thinking_level: 'high' }), 제미나이키경로: () => 'test-key-file' };
    if (id === './lib/몽골어맞춤법.js') return { 맞춤법검사: 사전 };
    if (id === './lib/그록호출.js') return { 마지막JSON: require('../tools/lib/그록호출.js').마지막JSON };
    if (id === './lib/제미나이호출.js') {
      return {
        제미나이: async (_key, model, prompt, options) => {
          넘긴옵션.push({ 문: '무료', 구독스튜디오먼저: options.구독스튜디오먼저, 구독검수: options.구독검수 });
          const 한번 = { 문: '무료', 층: 어느눈(prompt), model, prompt, schema: !!options.schema, thinking: options.thinking };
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
          const 한번 = { 문: '구독', 층: 어느눈(prompt), model, prompt, schema: !!schema, thinking };
          호출.push(한번);
          return 구독(한번);
        },
        // 요청 이름만으로 짐작한 옛 표시가 다시 들어오면 이 값(hydrogen)이 화면에 보인다
        구독모델: (model) => (model === 'gemini-3.8-flash' ? 'gemini-4-hydrogen-high' : `${model}-high`),
      };
    }
    // 공용 작업본에서 쓴 장부를 곧바로 올리는 도우미(10-21) — 시험에서는 부른 경로만 적는다
    if (id === './lib/장부올리기.js') return { 장부올리기: async (paths) => { pushed.push([...paths]); return { 결과: '건너뜀', 이유: '시험' }; }, 장부올리기글: () => null };
    if (id === 'path' || id === 'crypto') return require(id);
    throw new Error(`unexpected dependency ${id}`);
  };
  const 끝 = vm.runInNewContext(source + '\nmain();', {
    require: mockedRequire, module: { exports: {} }, __dirname: path.dirname(filename), setTimeout: (f) => f(),
    process: fakeProcess, console: { log: (...args) => logs.push(args.join(' ')), error: (...args) => logs.push(args.join(' ')) }, Buffer,
  }, { filename });
  return { 끝, logs, ledger, 호출, 넘긴옵션, pushed, process: fakeProcess, 모델줄: () => logs.find((l) => l.startsWith('모델:')) || '' };
}

test('실제 CLI — 막는 칸이 비면 0으로 통과하고, 말맛만 있어도 통과하며, 한 칸이라도 걸리면 2다', async () => {
  for (const [이름, 답, 종료, 갈래, 칸] of [
    ['모두 깨끗', {}, 0, '통과', { 뜻: 0, 철자: 0, 오해: 0, 말맛: 0 }],
    ['말맛만', { 문법: 지적(['말맛', 'орно'], ['말맛', 'байна']) }, 0, '통과', { 뜻: 0, 철자: 0, 오해: 0, 말맛: 2 }],
    ['뜻이 바뀜', { 뜻: 틀림(['시험장', 'хурим']) }, 2, '검수', { 뜻: 1, 철자: 0, 오해: 0, 말맛: 0 }],
    ['철자', { 문법: 지적(['철자', 'танхимд']) }, 2, '검수', { 뜻: 0, 철자: 1, 오해: 0, 말맛: 0 }],
    ['오해', { 문법: 지적(['오해', 'уу']) }, 2, '검수', { 뜻: 0, 철자: 0, 오해: 1, 말맛: 0 }],
    ['글 눈의 답을 못 읽음', { 문법: '판정: 정상' }, 2, '못잼', { 뜻: 0, 철자: null, 오해: null, 말맛: null }],
  ]) {
    const r = await 검문돌리기({ 제미나이: (한번) => 답[한번.층] ?? 깨끗(한번) });
    await r.끝;
    assert.strictEqual(r.process.exitCode, 종료, 이름);
    assert.strictEqual(r.ledger.length, 1, 이름);
    assert.strictEqual(r.ledger[0].통과, 종료 === 0, 이름);
    assert.deepStrictEqual(r.ledger[0].칸, 칸, 이름);
    assert.strictEqual(한판읽기(r.logs.join('\n'), r.process.exitCode).갈래, 갈래, 이름);
    assert.deepStrictEqual(r.pushed, [['docs/_ops/몽골어검문.jsonl']], '장부를 적은 뒤 그 장부만 올리기를 부른다');
    assert.deepStrictEqual(r.호출.map((x) => x.층), ['문법', '역번역', '뜻'], '무료 문은 하나씩 차례로 부른다');
  }
});

test('실제 CLI — 글에 없는 말만 짚은 답은 한 번 더 묻고, 두 번 다 그러면 못 잰 것으로 남긴다', async () => {
  for (const [이름, 둘째답, 종료, 철자] of [['둘째 답이 깨끗함', 지적(), 0, 0], ['둘째 답이 제대로 짚음', 지적(['철자', '«танхимд»']), 2, 1], ['둘째 답도 글에 없는 말', 지적(['철자', 'хуримын']), 2, null], ['둘째 답을 못 읽음', '정상', 2, null]]) {
    let 글눈수 = 0;
    const r = await 검문돌리기({ 제미나이: (한번) => (한번.층 !== '문법' ? 깨끗(한번) : (글눈수 += 1) === 1 ? 지적(['철자', 'хуримын']) : 둘째답) });
    await r.끝;
    assert.strictEqual(글눈수, 2, 이름);
    assert.strictEqual(r.process.exitCode, 종료, 이름);
    assert.strictEqual(r.ledger[0].칸.철자, 철자, 이름);
    assert.match(r.logs.join('\n'), /글에 없는 말을 짚어 한 번 더 묻는다: 철자: хуримын/, 이름);
  }
});

test('사전이 의심한 낱말은 제안과 함께 글 눈에 건네고, 사전이 답을 못 하면 철자 칸은 못 잰 것이다', async () => {
  const 의심 = await 검문돌리기({ 사전: async () => ({ 의심: ['бүрт'], 허용: [], 제안: { бүрт: ['бүрд', 'бүрт', 'бүр', 'бүт'] } }) });
  await 의심.끝;
  assert.match(의심.호출[0].prompt, /бүрт\(사전 제안 бүрд · бүрт · бүр\)/);
  assert.strictEqual(의심.process.exitCode, 0, '사전의 의심만으로는 막지 않는다. 진짜 오타인지는 글 눈이 가른다');

  let 물은수 = 0;
  const 사전 = async () => { 물은수 += 1; return null; };
  const 막힘 = await 검문돌리기({ 사전 });
  await 막힘.끝;
  assert.strictEqual(물은수, 2, '순간 장애면 한 번만 다시 묻는다');
  assert.strictEqual(막힘.ledger[0].칸.철자, null);
  assert.strictEqual(막힘.process.exitCode, 2);
  assert.match(막힘.logs.join('\n'), /맞춤법 사전이 답하지 않았다/);

  물은수 = 0;
  사전.마지막사유 = 'HTTP 429 — 시간당 몫 초과';
  await (await 검문돌리기({ 사전 })).끝;
  assert.strictEqual(물은수, 1, '몫이 찼으면 다시 묻지 않는다');
});

const 빈답 = () => new Error('구독 통로 실패(종료 2) — 확인 불가: 제미나이 구독 호출 실패 — agy가 빈 답을 냈다');

test('CA2 — 스키마를 붙인 호출이 빈 답이면 같은 모델과 사고 수준으로 스키마 없이 한 번만 다시 부른다', async () => {
  const r = await 검문돌리기({
    env: { GEMINI_GRAMMAR_MODEL: 'grammar-model' },
    제미나이: (한번, options) => {
      if (한번.층 === '문법' && options.schema) throw 빈답();
      return 한번.층 === '문법' ? 지적(['철자', 'танхимд']) : 깨끗(한번);
    },
  });
  await r.끝;
  const 문법 = r.호출.filter((x) => x.층 === '문법');
  assert.deepStrictEqual(문법.map((x) => x.schema), [true, false]);
  assert.ok(문법.every((x) => x.model === 'grammar-model' && x.thinking === 'high'), JSON.stringify(문법.map((x) => [x.model, x.thinking])));
  assert.ok(문법[1].prompt.startsWith(문법[0].prompt), '같은 지시 뒤에 JSON 꼴만 덧붙인다');
  assert.match(문법[1].prompt, /JSON 한 덩어리만 낸다/);
  assert.strictEqual(r.ledger[0].칸.철자, 1);
});

test('CA2 — 빈 답이 아닌 오류(500 · 권한)는 다시 부르지 않고 그대로 실행 오류로 끝난다', async () => {
  for (const 오류 of ['500 Internal error', '403 권한이 없다']) {
    const r = await 검문돌리기({ 제미나이: (한번) => { if (한번.층 === '문법') throw new Error(오류); return '안녕하세요'; } });
    await assert.rejects(r.끝, (e) => e.message === 오류);
    assert.deepStrictEqual(r.호출.map((x) => x.층), ['문법'], `${오류}: 다시 부르지 않는다`);
    assert.strictEqual(r.ledger.length, 0);
  }
});

test('GA8 · CA3 — --구독 --원문없음은 역번역을 안 부르니 역번역 모델(hydrogen)을 적지 않고, 역번역을 부르면 실제로 부른 구독 모델을 적는다', async () => {
  const 구독 = (한번) => ({
    text: 깨끗(한번),
    selectedModel: 한번.model === 'gemini-3.8-flash' ? 'gemini-4-hydrogen-high' : `${한번.model}-high`,
    requestedModel: 한번.model,
  });
  const 반쪽 = await 검문돌리기({ argv: ['--원문없음', 글, '--구독'], 구독 });
  await 반쪽.끝;
  assert.deepStrictEqual(반쪽.호출.map((x) => [x.문, x.층, x.model]), [['구독', '문법', 'gemini-4-carbon']], '글 보는 눈만 불렀다');
  assert.ok(!/hydrogen/.test(반쪽.모델줄()), 반쪽.모델줄());
  assert.match(반쪽.모델줄(), /문법 채점은 gemini-4-carbon/);
  assert.ok(!/구독 통로에서는/.test(반쪽.모델줄()), '카본은 같은 모델(gemini-4-carbon-high)이라 덧붙이지 않는다');
  assert.strictEqual(반쪽.ledger[0].칸.뜻, null, '원문이 없으면 뜻은 못 잰 채로 남긴다');

  const 온 = await 검문돌리기({ argv: ['안녕하세요', 글, '--구독'], 구독 });
  await 온.끝;
  assert.deepStrictEqual(온.호출.map((x) => [x.층, x.model]), [['문법', 'gemini-4-carbon'], ['역번역', 'gemini-3.8-flash'], ['뜻', 'gemini-4-carbon']]);
  assert.match(온.모델줄(), /^모델: gemini-3\.8-flash · thinking=high \(구독 통로에서는 gemini-4-hydrogen-high\)/);
});

test('GA8 · CA3 — 무료 몫 상한으로 구독 통로에 넘겼을 때 실제 구독 모델이 요청과 다르면 「같은 모델」 대신 그 모델을 적는다', async () => {
  const 넘김답 = (model, 한번) => ({
    text: 깨끗(한번),
    대체: { from: 'google-ai-studio-free-api', 사유: '하루 몫 상한', 다시초: null },
    model, requestedModel: 한번.model, route: 'google-ai-subscription',
  });
  const 다름 = await 검문돌리기({ 제미나이: (한번) => 넘김답('gemini-4-hydrogen-high', 한번) });
  await 다름.끝;
  assert.ok(다름.호출.every((x) => x.문 === '무료' && x.model === 'gemini-3.8-flash'));
  assert.ok(!/같은 모델/.test(다름.모델줄()), 다름.모델줄());
  assert.match(다름.모델줄(), /무료 몫 상한\(하루 몫 상한\) → 구독 문으로 넘김\(구독 통로 gemini-4-hydrogen-high · /);
  assert.strictEqual(다름.ledger[0].문, '글→구독');

  const 같음 = await 검문돌리기({ 기본모델: 'gemini-4-carbon', 제미나이: (한번) => 넘김답('gemini-4-carbon-high', 한번) });
  await 같음.끝;
  assert.match(같음.모델줄(), /구독 문으로 넘김\(같은 모델 · /);
});

test('12-18 「옮겨 줘」 — 구독 부름은 AI 스튜디오가 먼저 받게 스튜디오먼저를, 무료 문은 몫 대체가 스튜디오부터 가게 구독스튜디오먼저를 준다', async () => {
  const 답 = (한번) => ({ text: 깨끗(한번), selectedModel: `${한번.model}-studio` });
  const 구 = await 검문돌리기({ argv: ['안녕하세요', 글, '--구독'], 구독: 답 });
  await 구.끝;
  assert.deepStrictEqual(구.넘긴옵션, Array(3).fill({ 문: '구독', 스튜디오먼저: true }));
  const 무 = await 검문돌리기({ 제미나이: 답 });
  await 무.끝;
  // 구독검수(12-24): 몫 대체 부름도 검수라 2027-01-03까지는 스튜디오 대신 바로 agy로 간다
  assert.deepStrictEqual(무.넘긴옵션, Array(3).fill({ 문: '무료', 구독스튜디오먼저: true, 구독검수: true }));
});
