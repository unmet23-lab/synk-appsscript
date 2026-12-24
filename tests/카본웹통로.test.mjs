// 카본 통로(12-16): 화면 검수 · 영상 직시청은 웹 카본이 먼저, 막히면 그 건만 agy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 카본부르기만들기, 카본자리보기만들기, agy의뢰만들기, 후캡처고르기, 인자읽기, 핵심까닭확인 } from '../tools/검수묶음.mjs';
import { carbonWatchFiles } from '../tools/영상직시청관문.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('카본부르기만들기: agy 통로면 agy를 그대로 쓴다', async () => {
  const agy부르기 = async () => ({ text: '{}', selectedModel: 'gemini-4-carbon-high' });
  assert.equal(카본부르기만들기({ 통로: 'agy', agy부르기, 웹부르기: async () => { throw new Error('불리면 안 된다'); } }), agy부르기);
});

test('카본부르기만들기: 웹 통로면 웹 답을 쓰고 agy는 부르지 않는다', async () => {
  let agy = 0, 받은 = null;
  const call = 카본부르기만들기({ 통로: '웹', agy부르기: async () => { agy += 1; return { text: '{}' }; },
    웹부르기: async (a) => { 받은 = a; return { text: '{"findings":[]}', selectedModel: 'gemini-4-carbon-web' }; }, 그림들: ['a.png'] });
  const r = await call({ prompt: '의뢰', schema: {}, timeoutMs: 1 });
  assert.equal(r.selectedModel, 'gemini-4-carbon-web');
  assert.equal(agy, 0);
  assert.deepEqual(받은.그림들, ['a.png']);
  assert.equal(받은.prompt, '의뢰');
});

test('카본부르기만들기: 웹이 막히면 그 묶음만 agy로 한 번 보낸다', async () => {
  const 말 = [];
  let agy = 0;
  const call = 카본부르기만들기({ 통로: '웹', 알리기: (m) => 말.push(m),
    agy부르기: async (a) => { agy += 1; assert.equal(a.prompt, '의뢰'); return { text: '{"a":1}', selectedModel: 'gemini-4-carbon-high' }; },
    웹부르기: async () => { throw new Error('카본 웹으로 보내지 못했다(줄이 모두 막혔거나 꺼짐)'); } });
  const r = await call({ prompt: '의뢰' });
  assert.equal(agy, 1);
  assert.equal(r.selectedModel, 'gemini-4-carbon-high');
  assert.ok(말.some((m) => /agy로 보낸다/.test(m)));
});

test('카본부르기만들기: 자리보기가 false면 웹 줄에 서지 않고 그 묶음을 agy로 먼저 보낸다(백엔드)', async () => {
  const 말 = [];
  let agy = 0, 웹 = 0, 자리 = false;
  const call = 카본부르기만들기({ 통로: '웹', 알리기: (m) => 말.push(m), 자리보기: () => 자리,
    agy부르기: async () => { agy += 1; return { text: '{}', selectedModel: 'gemini-4-carbon-high' }; },
    웹부르기: async () => { 웹 += 1; return { text: '{}', selectedModel: 'gemini-4-carbon-web' }; } });
  assert.equal((await call({ prompt: '의뢰' })).selectedModel, 'gemini-4-carbon-high');
  assert.deepEqual([agy, 웹], [1, 0]);
  assert.ok(말.some((m) => /자리가 차 있어.*agy로 먼저 보낸다/.test(m)), 말.join(' | '));
  자리 = true;
  assert.equal((await call({ prompt: '의뢰' })).selectedModel, 'gemini-4-carbon-web', '자리가 나면 다시 웹');
  assert.deepEqual([agy, 웹], [1, 1]);
});

test('카본부르기만들기: 자리보기가 까닭 글을 주면(100KB 넘는 의뢰서) 그 까닭을 알리고 agy로 먼저 보낸다', async () => {
  const 말 = [];
  let agy = 0, 웹 = 0;
  const 자리보기 = (a) => (Buffer.byteLength(String(a?.prompt || ''), 'utf8') > 100_000 ? '의뢰서가 100KB를 넘어' : true);
  const call = 카본부르기만들기({ 통로: '웹', 알리기: (m) => 말.push(m), 자리보기,
    agy부르기: async () => { agy += 1; return { text: '{}', selectedModel: 'gemini-4-carbon-high' }; },
    웹부르기: async () => { 웹 += 1; return { text: '{}', selectedModel: 'gemini-4-carbon-web' }; } });
  assert.equal((await call({ prompt: '가'.repeat(40_000) })).selectedModel, 'gemini-4-carbon-high');
  assert.ok(말.some((m) => /의뢰서가 100KB를 넘어 이 묶음은 agy로 먼저 보낸다/.test(m)), 말.join(' | '));
  assert.equal((await call({ prompt: '작은 의뢰' })).selectedModel, 'gemini-4-carbon-web');
  assert.deepEqual([agy, 웹], [1, 1]);
});

test('카본부르기만들기(12-17): 자리보기가 「스튜디오」면 AI 스튜디오에 먼저 보내고, 못 받으면 agy, agy도 한도로 막히면 웹 줄 · 스튜디오 부르기가 없으면 agy', async () => {
  const 말 = [];
  let 스튜디오 = 0, agy = 0, 웹 = 0, 스튜디오오류 = null, agy오류 = null;
  const call = 카본부르기만들기({ 통로: '웹', 알리기: (m) => 말.push(m), 자리보기: () => '스튜디오',
    스튜디오부르기: async (a) => { 스튜디오 += 1; assert.equal(typeof a.알리기, 'function'); if (스튜디오오류) throw 스튜디오오류; return { text: '{}', selectedModel: 'gemini-4-carbon-studio', 방: 'r1' }; },
    agy부르기: async () => { agy += 1; if (agy오류) throw agy오류; return { text: '{}', selectedModel: 'gemini-4-carbon-high' }; },
    웹부르기: async () => { 웹 += 1; return { text: '{}', selectedModel: 'gemini-4-carbon-web' }; } });
  assert.equal((await call({ prompt: '큰 의뢰' })).selectedModel, 'gemini-4-carbon-studio');
  assert.deepEqual([스튜디오, agy, 웹], [1, 0, 0]);
  assert.ok(말.some((m) => /카본 AI 스튜디오로 받음\(agy 몫을 쓰지 않음\) · r1/.test(m)), 말.join(' | '));
  스튜디오오류 = new Error('카본 AI 스튜디오로 받지 못했다 · 온보딩');
  assert.equal((await call({ prompt: '큰 의뢰' })).selectedModel, 'gemini-4-carbon-high');
  assert.deepEqual([스튜디오, agy, 웹], [2, 1, 0]);
  assert.ok(말.some((m) => /카본 AI 스튜디오가 막혀\(카본 AI 스튜디오로 받지 못했다 · 온보딩\) 이 묶음은 agy로 먼저 보낸다/.test(m)), 말.join(' | '));
  agy오류 = new Error('Carbon quota — RESOURCE_EXHAUSTED: Individual quota reached');
  assert.equal((await call({ prompt: '큰 의뢰' })).selectedModel, 'gemini-4-carbon-web', 'agy도 한도면 묶음을 버리지 않고 웹 줄');
  assert.deepEqual([스튜디오, agy, 웹], [3, 2, 1]);
  const 옛 = 카본부르기만들기({ 통로: '웹', 알리기: (m) => 말.push(m), 자리보기: () => '스튜디오',
    agy부르기: async () => ({ text: '{}', selectedModel: 'gemini-4-carbon-high' }), 웹부르기: async () => { throw new Error('불리면 안 된다'); } });
  assert.equal((await 옛({ prompt: 'x' })).selectedModel, 'gemini-4-carbon-high');
  assert.ok(말.some((m) => /카본 AI 스튜디오 길이 없어 이 묶음은 agy로 먼저 보낸다/.test(m)), 말.join(' | '));
});

test('카본자리보기만들기(12-18): 그림 없는 의뢰서는 크기와 상관없이 AI 스튜디오 먼저 · 후 캡처가 붙는 화면 묶음만 Gemini 앱', () => {
  let 물음 = 0;
  const 자리 = { 있음: true };
  const 자리있나 = () => { 물음 += 1; return 자리.있음; };
  const 작은 = { prompt: '가'.repeat(30_000) }, 큰 = { prompt: '가'.repeat(40_000) }; // 90KB · 120KB
  // 백엔드: 100KB 이하도 줄 자리가 있으면 스튜디오(전에는 Gemini 앱), 자리가 차 있으면 까닭 글 → agy 먼저, 100KB 넘으면 자리를 묻지 않고 늘 스튜디오
  const 백 = 카본자리보기만들기({ 통로: '웹', 종류: '백엔드', 그림수: 0, 자리있나 });
  assert.equal(백.자리보기(작은), '스튜디오');
  assert.equal(물음, 1);
  자리.있음 = false;
  assert.match(백.자리보기(작은), /자리가 차 있어/);
  assert.equal(백.자리보기(큰), '스튜디오');
  assert.equal(물음, 2, '100KB 넘는 의뢰서에는 줄 자리를 묻지 않는다');
  assert.match(백.알림, /그림 없는 의뢰서라 AI 스튜디오 놀이터 카본 먼저/);
  // 화면: 후 캡처 그림이 붙으면 Gemini 앱(자리보기 없음), 없으면 늘 스튜디오
  const 그림있는화면 = 카본자리보기만들기({ 통로: '웹', 종류: '화면', 그림수: 3, 자리있나 });
  assert.equal(그림있는화면.자리보기, null);
  assert.match(그림있는화면.알림, /Gemini Ultra 웹 여덟 줄\(후 캡처 그림 3장을 붙인다/);
  const 그림없는화면 = 카본자리보기만들기({ 통로: '웹', 종류: '화면', 그림수: 0, 자리있나 });
  assert.equal(그림없는화면.자리보기(작은), '스튜디오');
  assert.match(그림없는화면.알림, /후 캡처 그림이 없어 AI 스튜디오/);
  // 손 스위치: --통로 스튜디오는 자리가 차 있어도 스튜디오, --통로 웹은 웹 줄에서 기다린다, agy 통로는 자리보기 · 알림 없음
  assert.equal(카본자리보기만들기({ 통로: '웹', 종류: '백엔드', 손통로: '스튜디오', 자리있나 }).자리보기(작은), '스튜디오');
  assert.equal(카본자리보기만들기({ 통로: '웹', 종류: '백엔드', 손통로: '웹', 자리있나 }).자리보기, null);
  assert.deepEqual(카본자리보기만들기({ 통로: 'agy', 종류: '백엔드', 자리있나 }), { 자리보기: null, 알림: '' });
  assert.equal(물음, 2, '손 스위치와 화면 묶음은 줄 자리를 묻지 않는다');
});

test('agy 통로(12-24): 후 캡처가 있으면 몇 장을 여는지 알리고, 의뢰서 앞에 어느 그림이 어느 화면인지 적어 그림과 함께 넘긴다', () => {
  assert.match(카본자리보기만들기({ 통로: 'agy', 종류: '화면', 그림수: 3 }).알림, /agy 터미널\(후 캡처 그림 3장을 직접 열어 본다\)/);
  const 폴더 = path.join(os.tmpdir(), 'synk-bundle-x');
  const 그림들 = [path.join(폴더, '캡처', '후', '1440', '01-홈.png'), path.join(폴더, '캡처', '후', '390', '01-홈.jpg')];
  const a = { prompt: '의뢰서 전문', schema: { type: 'object' }, timeoutMs: 5 };
  const r = agy의뢰만들기(a, 그림들, 폴더);
  assert.deepEqual([r.그림들, r.schema, r.timeoutMs], [그림들, a.schema, 5]);
  assert.match(r.prompt, /^그림 2장은 아래 의뢰서 화면 항목의 「후」 캡처\(바뀐 뒤 화면\)다\./);
  assert.match(r.prompt, /- 그림1\.png: 캡처\/후\/1440\/01-홈\.png\n- 그림2\.jpg: 캡처\/후\/390\/01-홈\.jpg\n\n의뢰서 전문$/);
  assert.equal(agy의뢰만들기(a, [], 폴더), a, '그림이 없으면 의뢰 그대로');
});

test('카본자리보기만들기 + 카본부르기만들기(12-18): 줄 자리가 있는 작은 백엔드 의뢰서는 스튜디오가 받고 Gemini 앱과 agy는 부르지 않는다', async () => {
  const 말 = [];
  let 스튜디오 = 0, agy = 0, 웹 = 0;
  const { 자리보기 } = 카본자리보기만들기({ 통로: '웹', 종류: '백엔드', 그림수: 0, 자리있나: () => true });
  const call = 카본부르기만들기({ 통로: '웹', 알리기: (m) => 말.push(m), 자리보기,
    스튜디오부르기: async () => { 스튜디오 += 1; return { text: '{}', selectedModel: 'gemini-4-carbon-studio', 방: 'r2' }; },
    agy부르기: async () => { agy += 1; return { text: '{}', selectedModel: 'gemini-4-carbon-high' }; },
    웹부르기: async () => { 웹 += 1; return { text: '{}', selectedModel: 'gemini-4-carbon-web' }; } });
  assert.equal((await call({ prompt: '작은 백엔드 의뢰' })).selectedModel, 'gemini-4-carbon-studio');
  assert.deepEqual([스튜디오, agy, 웹], [1, 0, 0]);
  assert.ok(말.some((m) => /카본 AI 스튜디오로 받음\(agy 몫을 쓰지 않음\) · r2/.test(m)), 말.join(' | '));
});

test('카본부르기만들기: 웹 자리가 없는데 agy가 한도 · 로그인으로 막히면 그 묶음을 버리지 않고 웹 줄에 선다 · 다른 오류는 그대로 던진다', async () => {
  const 말 = [];
  let 웹 = 0, agy오류 = new Error('Carbon quota — RESOURCE_EXHAUSTED: Individual quota reached');
  const call = 카본부르기만들기({ 통로: '웹', 알리기: (m) => 말.push(m), 자리보기: () => false,
    agy부르기: async () => { throw agy오류; },
    웹부르기: async () => { 웹 += 1; return { text: '{}', selectedModel: 'gemini-4-carbon-web' }; } });
  assert.equal((await call({ prompt: '의뢰' })).selectedModel, 'gemini-4-carbon-web');
  assert.equal(웹, 1);
  assert.ok(말.some((m) => /agy도 한도로 막혀 웹 줄에 서서 기다린다/.test(m)), 말.join(' | '));
  agy오류 = new Error('agy 종료 코드 1 — 답 파일 없음');
  await assert.rejects(call({ prompt: '의뢰' }), /답 파일 없음/, '막힘이 아닌 agy 오류는 웹으로 돌리지 않고 그대로(검수 기록에 실패로 남는다)');
  assert.equal(웹, 1);
});

test('웹자리있나: ego 빈 자리에서 gemini 줄에 먼저 선 번호표를 빼 1 이상이면 웹 · 죽은 주인과 묵은 표는 세지 않는다', () => {
  const { 웹자리있나 } = require('../tools/lib/카본웹부르기.js');
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-webseat-'));
  const 상태파일 = path.join(방, 'state.json'), 큐폴더 = path.join(방, 'gemini.queue');
  fs.mkdirSync(큐폴더);
  const 지금 = Date.now();
  const 자리 = (pid, 분전 = 1) => ({ id: `x${pid}`, pid, tag: 'argonweb', startedAt: new Date(지금 - 분전 * 60_000).toISOString() });
  const 상태 = (...a) => fs.writeFileSync(상태파일, JSON.stringify({ active: a }));
  const 묻기 = (덧 = {}) => 웹자리있나({ 상태파일, 큐폴더, 상한: 2, 지금, pidAlive: (pid) => pid < 900, ...덧 });
  assert.equal(묻기(), true, '상태 파일이 없으면 빈 자리');
  상태(자리(11));
  assert.equal(묻기(), true, '한 자리 남음');
  상태(자리(11), 자리(12));
  assert.equal(묻기(), false, '두 자리 다 참');
  assert.equal(묻기({ 상한: 3 }), true);
  상태(자리(11), 자리(901));
  assert.equal(묻기(), true, '죽은 주인은 세지 않는다');
  상태(자리(11), 자리(12, 7 * 60));
  assert.equal(묻기(), true, '6시간 넘은 자리는 세지 않는다');
  상태(자리(11));
  fs.writeFileSync(path.join(큐폴더, '1797397516_남의일'), '');
  assert.equal(묻기(), false, '빈 자리 하나를 먼저 선 번호표가 가져간다');
  const 묵은 = path.join(큐폴더, '1797397000_묵은표');
  fs.writeFileSync(묵은, '');
  fs.utimesSync(묵은, new Date(지금 - 10 * 60_000), new Date(지금 - 10 * 60_000));
  fs.writeFileSync(path.join(큐폴더, '메모.txt'), '');
  assert.equal(묻기({ 상한: 3 }), true, '5분 넘게 안 고친 번호표 · 번호표 꼴이 아닌 파일은 세지 않는다');
  fs.writeFileSync(상태파일, '{깨짐');
  assert.equal(묻기(), true, '상태를 읽지 못하면 옛길(웹)');
});

test('웹자리있나(12-17): 답 기다림에 ego 자리를 돌려주니 꺼지지도 쉬지도 않고 아무도 쥐지 않은 gemini 줄에서 번호표를 빼 센다 · 옛길(off)은 자리와 줄 가운데 적은 쪽', () => {
  const { 웹자리있나, 빈줄수 } = require('../tools/lib/카본웹부르기.js');
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-webline-'));
  const 상태파일 = path.join(방, 'state.json'), 큐폴더 = path.join(방, 'gemini.queue');
  fs.mkdirSync(큐폴더);
  const 지금 = Date.now();
  const 줄 = (키, 덧 = {}) => ({ 줄: `gemini-${키}`, 꺼짐: false, 쥔이: null, ...덧 });
  const 쉰줄 = new Set();
  const 줄쉼 = (이름) => (쉰줄.has(이름) ? { 까지: 지금 + 60_000 } : null);
  const 자리 = (pid) => ({ id: `x${pid}`, pid, tag: 'argonweb', startedAt: new Date(지금 - 60_000).toISOString() });
  // 자리 둘이 모두 찼어도(보내는 몇 분뿐이라) 빈 줄이 있으면 웹
  fs.writeFileSync(상태파일, JSON.stringify({ active: [자리(11), 자리(12)] }));
  const 묻기 = (줄들, 덧 = {}) => 웹자리있나({ 상태파일, 큐폴더, 상한: 2, 지금, pidAlive: () => true, 줄들, 줄쉼, ...덧 });
  const 여섯 = ['a', 'b', 'c', 'd', 'e', 'f'];
  assert.equal(묻기(여섯.map((k) => 줄(k))), true, '자리는 찼어도 줄 여섯이 비었다');
  assert.equal(빈줄수({ 줄들: 여섯.map((k) => 줄(k)), 줄쉼, 지금 }), 6);
  const 다쥠 = 여섯.map((k) => 줄(k, { 쥔이: `argonweb-${k}` }));
  assert.equal(묻기(다쥠), false, '여섯 줄이 모두 답을 기다리는 중이면 agy');
  const 하나빔 = 여섯.map((k) => 줄(k, k === 'c' ? {} : { 쥔이: `argonweb-${k}` }));
  assert.equal(묻기(하나빔), true, '한 줄이 비었다');
  fs.writeFileSync(path.join(큐폴더, '1797397516_남의일'), '');
  assert.equal(묻기(하나빔), false, '빈 줄 하나를 먼저 선 번호표가 가져간다');
  fs.rmSync(path.join(큐폴더, '1797397516_남의일'));
  쉰줄.add('gemini-c');
  assert.equal(묻기(하나빔), false, '쉬는 줄은 세지 않는다');
  쉰줄.clear();
  assert.equal(묻기(하나빔.map((l) => (l.줄 === 'gemini-c' ? { ...l, 꺼짐: true } : l))), false, '꺼진 줄은 세지 않는다');
  // 옛길(SYNK_EGO_WAIT_RELEASE=off)은 답 기다림에도 자리를 쥐니 자리와 빈 줄 가운데 적은 쪽
  const 옛길 = { env: { ...process.env, SYNK_EGO_WAIT_RELEASE: 'off' } };
  assert.equal(묻기(여섯.map((k) => 줄(k)), 옛길), false, '옛길은 자리 둘이 차면 agy');
  fs.writeFileSync(상태파일, JSON.stringify({ active: [자리(11)] }));
  assert.equal(묻기(여섯.map((k) => 줄(k)), 옛길), true);
  assert.equal(묻기(다쥠, 옛길), false, '옛길도 줄이 모두 차면 agy');
  // 시험 맥락에서 줄들을 주지 않으면 실제 공용 차례를 읽지 않는다(모름 → 자리 셈)
  assert.equal(빈줄수({ env: { NODE_TEST_CONTEXT: 'child' } }), null);
  assert.equal(빈줄수({ 줄들: [], 줄쉼, 지금 }), null, '줄이 하나도 없으면 모름');
});

test('후캡처고르기: 화면마다 넓은 폭 먼저, 남으면 좁은 폭, 넷까지 · 폴더 밖 · 없는 파일은 빠짐으로 알린다', () => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cap-'));
  const 쓰기 = (rel) => { const p = path.join(폴더, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'x'); return rel; };
  const 장 = (이름, 판, 기기, 그림) => ({ 이름, 판, 기기, 그림 });
  const 목록 = { 화면: { 장들: [
    장('홈', '후', 1440, 쓰기('캡처/후/1440/홈.png')), 장('홈', '후', 390, 쓰기('캡처/후/390/홈.png')), 장('홈', '전', 1440, 쓰기('캡처/전/1440/홈.png')),
    장('목록', '후', 390, 쓰기('캡처/후/390/목록.png')), 장('목록', '후', 1440, 쓰기('캡처/후/1440/목록.png')),
    장('결제', '후', 1440, 쓰기('캡처/후/1440/결제.png')), 장('결제', '후', 390, 쓰기('캡처/후/390/결제.png')),
    장('없음', '후', 1440, '캡처/후/1440/없음.png'), 장('밖', '후', 1440, '../밖.png'),
  ] } };
  const { 그림들, 빠짐 } = 후캡처고르기(폴더, 목록);
  const r = 그림들.map((p) => path.relative(폴더, p).replace(/\\/g, '/'));
  assert.deepEqual(r, ['캡처/후/1440/홈.png', '캡처/후/1440/목록.png', '캡처/후/1440/결제.png', '캡처/후/390/홈.png']);
  assert.deepEqual(빠짐, ['캡처/후/1440/없음.png', '../밖.png'], '붙일 차례인데 못 여는 그림 — 부르는 쪽이 멈춘다');
  assert.deepEqual(후캡처고르기(폴더, {}), { 그림들: [], 빠짐: [] });
});

test('인자읽기: --통로 값을 받는다', () => {
  assert.equal(인자읽기(['카본', '이름', '--통로', 'agy']).통로, 'agy');
});

test('carbonWatchFiles: 웹 통로가 답하면 agy를 부르지 않고, 웹이 막히면 agy로 넘긴다', async () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-watch-web-'));
  const 영상 = path.join(방, 'v.mp4');
  fs.writeFileSync(영상, Buffer.alloc(32, 7));
  const request = { prompt: '본문', responseSchema: { type: 'object' } };
  const files = [{ videoPath: 영상, name: 'target.mp4' }];
  let 웹받은 = null;
  const 답 = await carbonWatchFiles({ request, files, runWeb: async (a) => { 웹받은 = a; return '{"findings":[]}'; } });
  assert.equal(답, '{"findings":[]}');
  assert.equal(웹받은.files[0].name, 'target.mp4');
  await assert.rejects(carbonWatchFiles({ request, files, runWeb: async () => { throw new Error('웹 막힘'); } }), /웹 막힘/,
    '시험에서 agy를 주입하지 않았으면 웹 실패를 그대로 던진다(실제 agy를 부르지 않는다)');
  await assert.rejects(carbonWatchFiles({ request, files: [{ ...files[0], videoSha256: '0'.repeat(64) }], runWeb: async () => '{}' }), /바뀌었다/);
});

test('핵심까닭확인: 핵심 경로가 없는 --등급 핵심 백엔드는 갈래 있는 까닭을 요구한다', () => {
  const 백 = { 종류: '백엔드', 등급: '핵심' };
  assert.throws(() => 핵심까닭확인(백, ['experiences/academy-cohort/core.js']), /--핵심까닭/);
  assert.throws(() => 핵심까닭확인({ ...백, 핵심까닭: '중요함' }, ['a.js']), /--등급 일상/);
  assert.throws(() => 핵심까닭확인({ ...백, 핵심까닭: '마음: 그냥 핵심' }, ['a.js']), /갈래/);
  assert.equal(핵심까닭확인({ ...백, 핵심까닭: '외부발송: 수강생에게 공지 메일을 자동으로 보낸다' }, ['a.js']), '외부발송: 수강생에게 공지 메일을 자동으로 보낸다');
  assert.equal(핵심까닭확인(백, ['desktop/src/auth/session.cjs']), null, '핵심 경로가 섞이면 묻지 않는다');
  assert.equal(핵심까닭확인({ 종류: '백엔드', 등급: '일상' }, ['a.js']), null);
  assert.equal(핵심까닭확인({ 종류: '화면' }, ['a.js']), null);
  assert.equal(핵심까닭확인({ ...백, 배포후보: 'x' }, ['a.js']), null, '배포 후보는 배포 관문이라 묻지 않는다');
  assert.equal(인자읽기(['준비', 'x', '--핵심까닭', '결제: 환불']).핵심까닭, '결제: 환불');
});

test('빈줄수(12-19): 해지한 구독이 끝난 계정의 줄은 끝나는 날 0시(서울)부터 세지 않는다(날은 SYNK_GEMINI_SUB_NOW)', (t) => {
  const { 빈줄수 } = require('../tools/lib/카본웹부르기.js');
  const 앞때 = process.env.SYNK_GEMINI_SUB_NOW;
  t.after(() => { if (앞때 === undefined) delete process.env.SYNK_GEMINI_SUB_NOW; else process.env.SYNK_GEMINI_SUB_NOW = 앞때; });
  const 여덟 = [['a', '77yuhbs'], ['b', 'unmet25'], ['c', '77unmet'], ['d', 'synk.yuh'], ['e', 'unmet22'], ['f', 'yuhobuilds'], ['g', 'unmet23'], ['h', 'unmet29']]
    .map(([k, 계정]) => ({ 줄: `gemini-${k}`, 계정, 꺼짐: false, 쥔이: null }));
  const 셈 = (때) => { process.env.SYNK_GEMINI_SUB_NOW = `${때}+09:00`; return 빈줄수({ 줄들: 여덟, 줄쉼: () => null }); };
  assert.equal(셈('2027-01-03T23:59:00'), 8);
  assert.equal(셈('2027-01-04T00:00:00'), 7, 'yuhobuilds');
  assert.equal(셈('2027-01-05T00:00:00'), 6, 'unmet25');
  assert.equal(셈('2027-01-09T00:00:00'), 5, '77unmet — 남는 셋과 가족 둘');
});
