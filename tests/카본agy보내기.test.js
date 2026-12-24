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

test('검수돌리기: agy 몫은 agy로, 웹 몫만 웹으로 보내고, 하나라도 못 받으면 끝 코드 1, 첨부가 없으면 아무것도 보내지 않는다', async (t) => {
  const { 쓰기, 작업 } = 방(t);
  const 줄 = 조용히(t);
  const 그림 = 쓰기('화면01.png', 'x'), 영상 = 쓰기('최종.mp4', 'x');
  const 웹받음 = [];
  const 웹으로 = async (jobs, o, 처음) => { 웹받음.push([jobs.map((j) => j.이름), 처음]); return 0; };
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
});

test('끝까지: 기간 안에 보내기 --역할 맹검을 부르면 웹 차례를 잡지 않고 (가짜) agy가 그림을 받아 답 파일을 쓴다', { timeout: 60_000, skip: process.platform !== 'win32' && 'agy로 돌리는 것은 Windows(이 PC)뿐이다' }, (t) => {
  const { d, 쓰기 } = 방(t);
  쓰기('화면01.png', 'x');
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
      사건({ event: 'result', result: { status: 'SUCCESS', response: '본 파일 ' + fs.readdirSync('.').filter((f) => /png$/.test(f)).join() + ' / ' + 글.slice(0, 24) } });
    });`);
  쓰기('settings.json', '{}');
  const 차례 = 쓰기('차례.py', `import pathlib\npathlib.Path(r"${path.join(d, '차례불림')}").write_text("x")\n`);
  const r = spawnSync(process.execPath, [path.join(뿌리, 'tools', '아르곤웹.js'), '보내기', 작업, '--여러줄', '--역할', '맹검'], {
    cwd: d, encoding: 'utf8', timeout: 50_000, windowsHide: true,
    env: { ...process.env, SYNK_CARBON_NOW: '2026-12-25T09:00:00+09:00', SYNK_CARBON_ROUTE: '', SYNK_AGY_BIN: 가짜, SYNK_AGY_SETTINGS: path.join(d, 'settings.json'), SYNK_CHARYE_PY: 차례 },
  });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(fs.readFileSync(path.join(d, '답_1.md'), 'utf8'), /본 파일 그림1\.png \/ \[이 요청은 그림 1장을 눈으로 보고 답한다/);
  assert.equal(fs.existsSync(path.join(d, '차례불림')), false, '웹 차례를 부르지 않는다');
});
