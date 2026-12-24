'use strict';

/* 검수 보내기를 웹 대신 agy로(12-24 유호님 「웹으로 하지말고 1월 3일까지는 agy검수 필요할때는 전부 cli 나 터미널로 빠르게 진행해」).
 * tools/lib/카본agy보내기.js와 tools/아르곤웹.js 검수돌리기를 본다. 진짜 웹 · agy는 부르지 않는다(부르기 · 웹으로를 바꿔 끼우고, 끝 시험만 가짜 agy를 띄운다). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const agy = require('../tools/lib/카본agy보내기.js');
const 웹 = require('../tools/아르곤웹.js');

const 뿌리 = path.join(__dirname, '..');
const 안에 = Date.parse('2026-12-25T09:00:00+09:00');
const 뒤 = Date.parse('2027-01-04T00:00:00+09:00');

function 방(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-carbon-agy-send-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }));
  const 쓰기 = (이름, 몸) => { const f = path.join(d, 이름); fs.writeFileSync(f, 몸); return f; };
  const 작업 = (이름, files, 더 = {}) => ({ 이름, files, prompt: '화면을 보고 JSON으로 답한다.', out: path.join(d, `답_${이름}.md`), head: '카본 답', ...더 });
  return { d, 쓰기, 작업 };
}
function 조용히(t) {
  const 줄 = [];
  t.mock.method(console, 'log', (...a) => { 줄.push(a.join(' ')); });
  t.mock.method(console, 'error', (...a) => { 줄.push(a.join(' ')); });
  return 줄;
}

test('agy로갈까: 검수 역할이나 --검수만, 1월 3일까지만, 손으로 웹을 고르지 않았을 때만 agy다', () => {
  const 본 = (o, 더 = {}) => agy.agy로갈까(o, { env: {}, 플랫폼: 'win32', 지금: 안에, ...더 });
  for (const 역할 of ['맹검', '카본검수', '현지어대조']) assert.equal(본({ 역할 }), true, 역할);
  assert.equal(본({ 검수: true }), true, '역할 없이 --검수(카본 판 심사)');
  assert.equal(본({}), false, '이미지 만들기 · 묻기는 웹 그대로');
  assert.equal(본({ 역할: '기본' }), false);
  assert.equal(본({ 역할: '맹검', 여러줄: true }), true, '--여러줄은 줄을 고른 것이 아니다');
  for (const 손 of [{ 줄: 'c' }, { 두줄: true }, { b줄만: true }, { 차례없이: true, u: '2' }, { 통로: '웹' }]) {
    assert.equal(본({ 역할: '맹검', ...손 }), false, JSON.stringify(손));
  }
  assert.equal(본({ 역할: '맹검' }, { env: { SYNK_CARBON_ROUTE: '웹' } }), false, '웹으로 정해진 부름이 띄운 아이(카본웹부르기.js)');
  assert.equal(본({ 역할: '맹검' }, { 플랫폼: 'linux' }), false);
  assert.equal(본({ 역할: '맹검' }, { 지금: 뒤 - 1 }), true, '1월 3일 끝까지');
  assert.equal(본({ 역할: '맹검' }, { 지금: 뒤 }), false, '1월 4일 0시부터 웹');
  assert.equal(본({ 역할: '맹검', 통로: 'agy' }, { 지금: 뒤 }), true, '손으로 고른 agy는 그 뒤에도');
  assert.throws(() => 본({ 역할: '맹검', 통로: 'api' }), /웹 · agy/);
  assert.equal(agy.agy로갈까({ 역할: '맹검' }, { env: { NODE_TEST_CONTEXT: 'child' }, 플랫폼: 'win32' }), false, '시각을 주지 않은 시험은 웹 규칙 그대로');
  assert.equal(agy.agy로갈까({ 역할: '맹검' }, { env: { SYNK_CARBON_NOW: '2026-12-25T09:00:00+09:00' }, 플랫폼: 'win32' }), true, '넣어 준 env의 시각을 본다');
});

test('의뢰짓기: 그림은 이름표와 함께 따로, 글 파일은 전문을 붙이고, 영상 · 글이 아닌 파일이면 agy로 보내지 않는다', (t) => {
  const { 쓰기, 작업 } = 방(t);
  const 그림 = 쓰기('화면02.jpg', 'x'), 기준 = 쓰기('유호님_기준.txt', '\uFEFF기준 첫 줄\r\n둘째 줄');
  const r = agy.의뢰짓기(작업('가', [그림, 기준]));
  assert.deepEqual(r.그림들, [그림]);
  assert.match(r.prompt, /- 그림1\.jpg: 화면02\.jpg\n\n화면을 보고 JSON으로 답한다\./);
  assert.match(r.prompt, /\[첨부한 글 파일 「유호님_기준\.txt」 — 아래가 그 전문\]\n기준 첫 줄\n둘째 줄\n\[「유호님_기준\.txt」 끝\]$/);
  assert.equal(agy.의뢰짓기(작업('나', [기준])).prompt.startsWith('화면을 보고'), true, '그림이 없으면 이름표도 없다');
  assert.match(agy.의뢰짓기(작업('다', [쓰기('최종.mp4', 'x')])).못감, /영상/);
  assert.match(agy.의뢰짓기(작업('라', [쓰기('자료.pdf', Buffer.from([0x25, 0x50, 0, 0xff]))])).못감, /글이 아닌 파일/);
  assert.match(agy.의뢰짓기(작업('마', [쓰기('움직임.gif', 'x')])).못감, /열지 못하는 그림/);
  // 압축하지 않은 PDF는 UTF-8 글로 풀린다 — 이름이 달라도 머리로 가린다(12-25 검수 GA7)
  for (const [이름, 몸] of [['글로풀리는.pdf', '%PDF-1.4\n1 0 obj\n<<>>\nendobj\n'], ['이름만글.txt', '%PDF-1.7\n'], ['계약서.docx', 'x'], ['옛글.md', '{\\rtf1 x}']]) {
    assert.match(agy.의뢰짓기(작업('바', [쓰기(이름, 몸)])).못감, /글이 아닌 파일/, 이름);
  }
});

test('나누기: 답이 있으면 건너뛰고, 이미 웹에 보낸 작업은 웹에서 읽고, 보낸 적 없는 읽기는 줄에 서지 않고 바로 끝낸다', (t) => {
  const { 쓰기, 작업 } = 방(t);
  const 그림 = 쓰기('화면01.png', 'x');
  const 받은 = 작업('받은', [그림]), 보낸 = 작업('보낸', [그림]), 새 = 작업('새', [그림]);
  fs.writeFileSync(받은.out, 웹.답파일글('카본 답', '2026-12-24 12:00', 'https://gemini.google.com/app/a', '화면01.png', '{"a":1}'));
  fs.writeFileSync(웹.표시경로(보낸.out), '{}');
  const 보낼 = agy.나누기([받은, 보낸, 새], '보내기');
  assert.deepEqual(보낼.결과.map((x) => [x.작업.이름, x.결과]), [['받은', '건너뜀']]);
  assert.deepEqual(보낼.웹.map((x) => x.작업.이름), ['보낸'], '같은 질문을 두 번 묻지 않는다');
  assert.deepEqual(보낼.agy.map((x) => x.작업.이름), ['새']);
  assert.deepEqual(agy.나누기([받은], '보내기', { 덮어쓰기: true }).agy.map((x) => x.작업.이름), ['받은']);
  const 읽을 = agy.나누기([받은, 보낸, 새], '읽기');
  assert.deepEqual(읽을.웹.map((x) => x.작업.이름), ['보낸']);
  assert.deepEqual(읽을.결과.map((x) => [x.작업.이름, x.결과]), [['받은', '건너뜀'], ['새', '없음']]);
});

test('보내기: 셋씩 나란히 묻고 웹과 같은 꼴로 답을 쓴다 — 던지거나 빈 답 · Gemini 오류 문구면 답 파일을 쓰지 않는다', async (t) => {
  const { 쓰기, 작업 } = 방(t);
  const 그림 = 쓰기('화면01.png', 'x');
  const jobs = ['가', '나', '다', '라', '마'].map((n) => 작업(n, [그림], { prompt: `의뢰 ${n}` }));
  let 도는 = 0, 최대 = 0;
  const 받은 = [];
  const 부르기 = async (a) => {
    받은.push(a);
    도는 += 1; 최대 = Math.max(최대, 도는);
    await new Promise((r) => setTimeout(r, 20));
    도는 -= 1;
    if (a.prompt.endsWith('나')) throw new Error('RESOURCE_EXHAUSTED\n모든 계정');
    if (a.prompt.endsWith('다')) return { text: '  ' };
    if (a.prompt.endsWith('라')) return { text: '오류가 발생했습니다.\n다시 시도' };
    return { text: '{"판정":"그대로 냄"}', modelVersion: 'gemini-4-carbon-high' };
  };
  const 결과 = await agy.보내기(agy.나누기(jobs, '보내기').agy, { 역할: '맹검', 부르기, 지금: () => 안에, 알리기: () => {} });
  assert.deepEqual(결과.map((x) => [x.작업.이름, x.결과]), [['가', '받음'], ['나', '실패'], ['다', '실패'], ['라', '실패'], ['마', '받음']]);
  assert.equal(최대, 3);
  assert.match(결과[1].까닭, /RESOURCE_EXHAUSTED 모든 계정/);
  assert.deepEqual([받은[0].model, 받은[0].thinking, 받은[0].역할, 받은[0].검수, 받은[0].그림들], ['gemini-4-carbon', 'high', '맹검', true, [그림]]);
  const 글 = fs.readFileSync(jobs[0].out, 'utf8');
  assert.match(글, /^# 카본 답 — 2026-12-25 09:00:00\n\n대화: agy 터미널\(gemini-4-carbon-high, 대화 주소 없음\)\n올린 것: 화면01\.png\n\n/);
  assert.equal(웹.답파일몸(글).trim(), '{"판정":"그대로 냄"}');
  assert.equal(웹.답있음(jobs[0].out), true);
  for (const i of [1, 2, 3]) assert.equal(fs.existsSync(jobs[i].out), false, jobs[i].이름);
});

test('보내기: --덮어쓰기는 앞서 있던 답을 옮겨 두고 새로 묻고, 그 뒤 남이 받은 답은 덮지 않으며, 차례를 기다리는 사이 답이나 웹 보냄 표시가 생기면 묻지 않는다(12-25 검수 GA1 · GA2 · GA3 · A3)', async (t) => {
  const { d, 쓰기, 작업 } = 방(t);
  const 그림 = 쓰기('화면01.png', 'x');
  const [덮을, 사이, 늦은, 보낸, 오류] = ['덮을', '사이', '늦은', '보낸', '오류'].map((n) => 작업(n, [그림], { prompt: `의뢰 ${n}` }));
  const 답두기 = (j, 몸) => fs.writeFileSync(j.out, 웹.답파일글('카본 답', '2026-12-25 09:01', 'https://gemini.google.com/app/b', '화면01.png', 몸));
  const 옆 = (j, 꼬리) => fs.readdirSync(d).filter((f) => f.startsWith(`${path.basename(j.out)}.${꼬리}-`)).map((f) => 웹.답파일몸(fs.readFileSync(path.join(d, f), 'utf8')).trim());
  답두기(덮을, '{"옛":0}'); 답두기(사이, '{"옛":0}');
  const 물은 = [];
  const 부르기 = async (a) => {
    const 이름 = a.prompt.split(' ').at(-1);
    물은.push(이름);
    if (이름 === '사이') { 답두기(사이, '{"남":1}'); 답두기(늦은, '{"남":1}'); fs.writeFileSync(웹.표시경로(보낸.out), '{}'); } // 묻는 사이 다른 실행이 한 일
    return { text: `{"${이름}":2}`, modelVersion: 'gemini-4-carbon-high' };
  };
  const 몫 = agy.나누기([덮을, 사이, 늦은, 보낸], '보내기', { 덮어쓰기: true }).agy;
  const 결과 = await agy.보내기(몫, { 부르기, 동시: 1, 알리기: () => {} });
  assert.deepEqual(결과.map((x) => [x.작업.이름, x.결과]), [['덮을', '받음'], ['사이', '건너뜀'], ['늦은', '건너뜀'], ['보낸', '보냄']]);
  assert.deepEqual(물은, ['덮을', '사이']);
  assert.match(fs.readFileSync(덮을.out, 'utf8'), /"덮을":2/);
  assert.deepEqual([옆(덮을, '옛'), 옆(사이, '옛')], [['{"옛":0}'], ['{"옛":0}']], '앞서 있던 답은 지우지 않고 옮겨 둔다');
  assert.match(fs.readFileSync(사이.out, 'utf8'), /"남":1/, '먼저 받은 답이 자리를 갖는다');
  assert.deepEqual([옆(사이, 'agy'), 옆(덮을, 'agy')], [['{"사이":2}'], []], '늦게 온 agy 답은 곁에 남는다');
  assert.match(결과[1].까닭, /agy가 받은 답은 .+답_사이\.md\.agy-.+\.md에 두었다/);

  // 오류 문구만 든 파일은 답이 아니니 --덮어쓰기가 없어도 옮기고 묻는다. 옮기지 못하면 묻지 않는다
  답두기(오류, '오류가 발생했습니다.\n다시 시도');
  const 다시 = () => agy.보내기(agy.나누기([오류], '보내기').agy, { 부르기, 알리기: () => {} });
  const 막음 = t.mock.method(웹, '옛답치우기', async () => { throw new Error('앞서 있던 답 파일을 옮기지 못했다(EBUSY)'); });
  const 못옮김 = await 다시();
  막음.mock.restore();
  assert.ok(못옮김[0].결과 === '실패' && /EBUSY.+묻지 않았다/.test(못옮김[0].까닭) && !물은.includes('오류'), JSON.stringify(못옮김[0].까닭));
  assert.deepEqual([(await 다시())[0].결과, 옆(오류, '옛').length], ['받음', 1]);

  // 시작한 뒤에 다른 실행이 답을 받으면(앞: 첨부를 읽는 사이 · 뒤: 옮기기 바로 앞) --덮어쓰기여도 그 답을 옮기거나 다시 묻지 않는다(검수 d · e GA1 · GA2)
  const [앞, 뒤] = ['앞', '뒤'].map((n) => 작업(n, [그림], { prompt: `의뢰 ${n}` })), 원래 = 웹.옛답치우기, 원래할일 = 웹.할일정하기;
  const 읽는사이 = t.mock.method(웹, '할일정하기', (...a) => { const r = 원래할일(...a); 답두기(앞, '{"남":1}'); return r; });
  const 나눈 = agy.나누기([앞, 뒤], '보내기', { 덮어쓰기: true }).agy;
  읽는사이.mock.restore();
  const 끼움 = t.mock.method(웹, '옛답치우기', (out, 표) => { if (out === 뒤.out) 답두기(뒤, '{"남":1}'); return 원래(out, 표); });
  const 온 = await agy.보내기(나눈, { 부르기, 알리기: () => {} });
  끼움.mock.restore();
  for (const [i, j] of [앞, 뒤].entries()) {
    assert.deepEqual([온[i].결과, 물은.includes(j.이름), 옆(j, '옛')], ['건너뜀', false, []], j.이름);
    assert.match(fs.readFileSync(j.out, 'utf8'), /"남":1/);
  }

  // 묻는 사이 손으로 웹에도 보냈는데 agy가 먼저 답하면 그 답이 자리를 갖고, 웹이 늦게 쓰는 답(아르곤웹.mjs finish도 같은 답쓰기)은 곁에 남는다
  const 웹에도 = 작업('웹에도', [그림]);
  const 둘째 = await agy.보내기(agy.나누기([웹에도], '보내기').agy, { 부르기: async () => { fs.writeFileSync(웹.표시경로(웹에도.out), '{}'); return { text: '{"agy":1}' }; }, 알리기: () => {} });
  assert.equal(둘째[0].결과, '받음');
  assert.notEqual(await 웹.답쓰기(fs.promises, 웹에도.out, 웹.답파일글('카본 답', '2026-12-25 09:02', 'https://gemini.google.com/app/c', '화면01.png', '{"웹":1}'), '웹'), 웹에도.out);
  assert.match(fs.readFileSync(웹에도.out, 'utf8'), /"agy":1/);
  assert.deepEqual(옆(웹에도, '웹'), ['{"웹":1}']);
});

test('보내기: 두 실행이 같은 답을 함께 물으면 한쪽만 묻고 다른 쪽은 그 답을 기다려 쓰며, 그동안 웹 보내기도 보내지 않는다(12-25 검수 GA3 · A3)', async (t) => {
  const { d, 쓰기, 작업 } = 방(t);
  const 줄 = 조용히(t);
  const 하나 = 작업('가', [쓰기('화면01.png', 'x')]);
  let 물음 = 0, 답오게;
  const 답 = new Promise((r) => { 답오게 = r; });
  const 부르기 = async () => { 물음 += 1; await 답; return { text: '{"a":1}' }; };
  let 기다림;
  const 기다린다 = new Promise((r) => { 기다림 = r; });
  const 보냄 = (자리) => agy.보내기(agy.나누기([하나], '보내기').agy, { 부르기, 자리: { 쉬는ms: 20, ...자리 }, 알리기: (m) => { if (/다른 실행이 같은 것을/.test(m)) 기다림(); } });
  const 둘 = [보냄(), 보냄()];
  await 기다린다;
  assert.equal(agy.묻는중(하나.out), true);
  assert.deepEqual([agy.웹보내기막을까(하나.out, null, {}), agy.웹보내기막을까(하나.out, '웹', {}), agy.웹보내기막을까(하나.out, null, { SYNK_CARBON_ROUTE: '웹' })], [true, false, false], '손으로 고른 웹은 둘 다 그대로 보낸다');
  assert.equal(await 웹.돌리기([하나], { 역할: '맹검' }, '보내기'), 1, '1월 4일 0시를 넘겨 다시 부른 웹 보내기');
  assert.ok(줄.some((s) => /안 함 {2}가 — 다른 실행이 지금 agy 터미널로 묻고 있다/.test(s)), 줄.join('\n'));
  assert.deepEqual((await 보냄({ 한도ms: 0 })).map((x) => x.결과), ['실패'], '한도를 넘기면 까닭을 적고 끝낸다');
  답오게();
  assert.deepEqual((await Promise.all(둘)).flat().map((x) => x.결과).sort(), ['건너뜀', '받음']);
  assert.equal(물음, 1);
  assert.equal(agy.묻는중(하나.out), false);

  // 작업 사본끼리 이어 둔 폴더(정션)는 다른 경로로 불러도 같은 답이다
  const 이은 = path.join(d, '이은폴더'), 이은답 = path.join(이은, path.basename(하나.out));
  fs.symlinkSync(path.dirname(하나.out), 이은, 'junction');
  const 쥠 = await agy.자리쥐기(하나.out);
  assert.equal(agy.묻는중(이은답), true);
  쥠.풀기();
  assert.equal(agy.묻는중(이은답), false);
  fs.unlinkSync(이은);
});

test('검수돌리기: agy 몫은 agy로, 웹 몫만 웹으로 보내고, 하나라도 못 받으면 끝 코드 1, 첨부가 없으면 아무것도 보내지 않는다', async (t) => {
  const { 쓰기, 작업 } = 방(t);
  const 줄 = 조용히(t);
  const 그림 = 쓰기('화면01.png', 'x'), 영상 = 쓰기('최종.mp4', 'x');
  const 웹받음 = [];
  let 받은표;
  const 웹으로 = async (jobs, o, 처음, 옛답) => { 웹받음.push([jobs.map((j) => j.이름), 처음]); 받은표 = jobs.map((j) => 옛답.get(j)); return 0; };
  const 보내기 = async (몫, o) => 몫.map((m) => ({ 작업: m.작업, 결과: m.작업.이름 === '못받음' ? '실패' : '받음', 글자: 900, 까닭: '한도', 역할: o.역할 }));
  assert.equal(await 웹.검수돌리기([작업('가', [그림]), 작업('영상', [영상])], { 역할: '맹검' }, '보내기', { 보내기, 웹으로 }), 0);
  assert.deepEqual(웹받음, [[['영상'], '보내기']]);
  assert.ok(줄.some((s) => /영상: 웹으로 둔다 — 영상이 붙어 있다/.test(s)), 줄.join('\n'));
  assert.equal(await 웹.검수돌리기([작업('못받음', [그림])], { 역할: '맹검' }, '보내기', { 보내기, 웹으로 }), 1);
  assert.equal(await 웹.검수돌리기([작업('안보냄', [그림])], { 역할: '맹검' }, '읽기', { 보내기, 웹으로 }), 1, '보낸 적 없는 읽기');
  let 불림 = 0;
  assert.equal(await 웹.검수돌리기([작업('없음', [path.join(뿌리, '없는그림.png')])], { 역할: '맹검' }, '보내기', { 보내기: async () => { 불림 += 1; return []; }, 웹으로 }), 2);
  assert.equal(불림, 0);
  assert.equal(웹받음.length, 1);
  // 웹 몫에도 나눌 때 본 옛 답의 표를 넘긴다 — 웹 길이 그 뒤에 온 답을 옛 답으로 적지 않게
  const 옛영상 = 작업('옛영상', [영상]);
  fs.writeFileSync(옛영상.out, 웹.답파일글('카본 답', '2026-12-25 04:30', 'https://gemini.google.com/app/d', '최종.mp4', '{"옛":0}'));
  assert.equal(await 웹.검수돌리기([옛영상], { 역할: '맹검', 덮어쓰기: true }, '보내기', { 보내기, 웹으로 }), 0);
  assert.deepEqual([받은표[0] !== '', 받은표], [true, [웹.옛답표(옛영상.out, true)]]);
});

test('끝까지: 기간 안에 보내기 --역할 맹검을 부르면 웹 차례를 잡지 않고 (가짜) agy가 그림을 받아 답 파일을 쓴다', { skip: process.platform !== 'win32' && 'agy로 돌리는 것은 Windows(이 PC)뿐이다', timeout: 60_000 }, (t) => {
  const { d, 쓰기 } = 방(t);
  쓰기('화면01.png', Buffer.from('89504e470d0a1a0a00000000', 'hex'));
  쓰기('지시.md', '화면을 보고 답한다.');
  const 작업 = 쓰기('작업_1.json', JSON.stringify({ files: ['화면01.png'], promptFile: '지시.md', out: '답_1.md' }));
  const 가짜 = 쓰기('fake-agy.js', `
    const fs = require('fs');
    let 입력 = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (d) => { 입력 += d; });
    process.stdin.on('end', () => {
      const 글 = JSON.parse(입력).message.content;
      const 사건 = (e) => process.stdout.write(JSON.stringify(e) + '\\n');
      사건({ event: 'init', init: { model: process.argv[process.argv.indexOf('--model') + 1] } });
      if (!process.env.FAKE_AGY_SKIP) for (const f of fs.readdirSync('.').filter((n) => /png$/.test(n))) {
        사건({ event: 'step_update', step_update: { step_type: 'tool', tool_name: 'read_file', state: 'DONE', tool_info: { parameters: { Path: require('path').resolve(f) } } } });
      }
      사건({ event: 'result', result: { status: 'SUCCESS', response: '본 파일 ' + fs.readdirSync('.').filter((f) => /png$/.test(f)).join() + ' / ' + 글.slice(0, 24) } });
    });`);
  쓰기('settings.json', '{}');
  const 차례 = 쓰기('차례.py', `import pathlib\npathlib.Path(r"${path.join(d, '차례불림')}").write_text("x")\n`);
  const 부름 = (더 = {}) => spawnSync(process.execPath, [path.join(뿌리, 'tools', '아르곤웹.js'), '보내기', 작업, '--여러줄', '--역할', '맹검'], {
    cwd: d, encoding: 'utf8', timeout: 25_000, windowsHide: true,
    env: { ...process.env, SYNK_CARBON_NOW: '2026-12-25T09:00:00+09:00', SYNK_CARBON_ROUTE: '', SYNK_AGY_BIN: 가짜, SYNK_AGY_SETTINGS: path.join(d, 'settings.json'), SYNK_CHARYE_PY: 차례, ...더 },
  });
  // 그림을 열지 않고 낸 답이면 답 파일을 쓰지 않고 실패로 끝난다(12-25 검수 A1 · GA1)
  const 안봄 = 부름({ FAKE_AGY_SKIP: '1' });
  assert.equal(안봄.status, 1, `${안봄.stdout}\n${안봄.stderr}`);
  assert.match(안봄.stdout, /열지 않고 답했다\(그림1\.png\)/);
  assert.equal(fs.existsSync(path.join(d, '답_1.md')), false);
  const r = 부름();
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(fs.readFileSync(path.join(d, '답_1.md'), 'utf8'), /본 파일 그림1\.png \/ \[이 요청은 그림 1장을 눈으로 보고 답한다/);
  assert.equal(fs.existsSync(path.join(d, '차례불림')), false, '웹 차례를 부르지 않는다');
});
