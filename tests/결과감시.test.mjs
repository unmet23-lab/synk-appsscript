// 결과 감시(tools/결과감시.mjs): 실제로 나온 결과와 그때를 세는 판정. 이 PC의 기록과 네트워크는 읽지 않는다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import { 결과보기, 게시셈, 그날판, 블로그확인, 새때, 아침줄, 예약셈, 자료셈 } from '../tools/결과감시.mjs';
import * as 책 from '../tools/책업데이트점검.mjs';
import * as 낱말점검 from '../tools/댓글낱말점검.mjs';

const { 게시표지점검 } = createRequire(import.meta.url)('../tools/lib/게시표지점검.js');
const 실제목록 = JSON.parse(fs.readFileSync(new URL('../tools/결과감시.json', import.meta.url), 'utf8'));

const 때 = (s) => Date.parse(s);
const 아침 = (날) => 때(`${날}T09:00:00+09:00`);

const 판 = (계정, 상태, 시각 = '2026-12-12T21:00:00+09:00') => ({ 계정, 때: 시각, 상태, 편: '편' });

test('어제 셈은 한국 날짜로 하고, 일부러 거둔 판은 빼고, 나갔는지 알 수 없는 판을 안 나갔다고 하지 않는다', () => {
  const 판들 = 그날판([판('가', '게시됨'), 판('나', null), 판('다', '실패'), 판('라', '보류'), 판('마', '예약됨'),
    판('바', '게시됨', '2026-12-12T13:00:00-03:00')], '2026-12-12'); // 바는 한국에서 13일 01시다
  assert.deepEqual(판들.map((p) => p.계정), ['가', '나', '다', '마']);
  const 셈 = 게시셈(판들, '2026-12-12');
  assert.equal(셈.이름, '어제 나간 편 1/4(확인할 길 없음 1)');
  assert.equal(셈.문제, '어제(12월 12일) 나갔어야 할 4개 가운데 2개가 안 나갔어요: 다 「편」(실패), 나 「편」(예약도 안 걸림)');
});

test('올리다 끊겨 작업실 서버도 모르는 판은 안 나갔다고 하지 않고, 다시 올리기 전에 채널을 보라고 한다', () => {
  const 끊김만 = 게시셈([판('가', '게시됨'), 판('나', '확인 필요')], '2026-12-12');
  assert.equal(끊김만.이름, '어제 나간 편 1/2(확인할 길 없음 1)');
  assert.equal(끊김만.문제, '어제(12월 12일) 올리다 끊겨 나갔는지 모르는 편이 1개 있어요. 다시 올리기 전에 채널에서 확인해 주세요: 나 「편」');
  const 섞임 = 게시셈([판('가', '확인 필요'), 판('나', null), 판('다', '게시됨')], '2026-12-12');
  assert.match(섞임.문제, /3개 가운데 1개가 안 나갔어요: 나 「편」\(예약도 안 걸림\) 어제\(12월 12일\) 올리다 끊겨/);
  assert.equal(섞임.이미알림, null, '예약큐가 알리지 않는 것이 섞이면 아침에 말한다');
});

test('걸었다고 믿은 편이 안 나갔거나 하나도 안 나간 날만 아침에 말하고, 예약을 안 건 판은 예약큐 알림에 맡긴다', () => {
  const 셈 = (...상태들) => 게시셈(상태들.map((s) => 판('가', s)), '2026-12-12');
  assert.equal(셈('게시됨', '예약됨').문제, null);
  assert.equal(셈('게시됨', null).이미알림, '예약큐 텔레그램');
  for (const 말할것 of [셈('게시됨', null, '실패'), 셈('게시됨', '예약했지만 안 나감'), 셈(null, null), 셈()]) assert.ok(말할것.문제 && !말할것.이미알림, 말할것.문제);
});

/** 12월 9일 21시에 나가기로 한 편 하나와 작업실 서버의 기록을 지어, 예약큐에 줄 인자를 돌려준다. */
function 큐자료(방, 결과, 서버) {
  const 쓰기 = (자리, 값) => { fs.mkdirSync(path.dirname(path.join(방, 자리)), { recursive: true }); fs.writeFileSync(path.join(방, 자리), JSON.stringify(값)); };
  쓰기('편/LAB_시험_20261209/게시/준비.json', { 브랜드: 'LAB', 슬롯: '2026-12-09', 성격: '상시', 제목: '시험', 판: Object.keys(결과).map((계정) => ({ 계정, 시각: '2026-12-09T21:00+09:00' })) });
  쓰기('편/LAB_시험_20261209/게시/게시결과.json', { 판: Object.entries(결과).map(([계정, 줄]) => ({ 계정, 시각: '2026-12-09T21:00+09:00', ...줄 })) });
  쓰기('편/sns-계정.json', { accounts: { 'lab-youtube': { platform: 'youtube', handle: 'y' }, 'lab-facebook': { platform: 'facebook', handle: 'f' }, 'lab-cn-douyin': { platform: 'douyin', handle: 'd' } } });
  쓰기('서버.json', { checkedAt: '2026-12-10T00:00:00Z', posts: [], channels: [{ id: 'y', platform: 'youtube', handle: 'y' }, { id: 'f', platform: 'facebook', handle: 'f' }], ...서버 });
  return ['--폴더', path.join(방, '편'), '--서버캐시', path.join(방, '서버.json')];
}

test('장부가 「예약됨」이어도 서버가 시각이 지나도록 들고 있거나 공개 게시물이 없으면 안 나간 것이다', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-outcome-queue-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 예약큐인자 = 큐자료(방, { 'lab-youtube': { 상태: '예약됨', 방법: '작업실', 작업: 'job-a' }, 'lab-facebook': { 상태: '예약됨', 방법: 'ego' }, 'lab-cn-douyin': { 상태: '예약됨', 방법: 'ego' } },
    { jobs: [{ id: 'job-a', channelId: 'y', status: 'scheduled', scheduledAt: '2026-12-09T12:00:00Z' }] });
  const [게시] = await 결과보기({ 지금: 아침('2026-12-10'), 목록: 볼것없음, 예약큐인자 });
  assert.equal(게시.이름, '어제 나간 편 0/3(확인할 길 없음 1)');
  assert.match(게시.문제, /3개 가운데 2개가 안 나갔어요: lab-youtube 「LAB 시험」\(예약했지만 안 나감\), lab-facebook 「LAB 시험」\(예약했지만 안 나감\)/);
  assert.equal(게시.이미알림, null);

  // 같은 자료라도 서버 기록을 게시 시각 바로 뒤에 받아 두었으면(밤새 받기가 멈췄거나 PC가 잠듦) 나갔는지 알 수 없다
  const 묵은기록 = 큐자료(방, { 'lab-youtube': { 상태: '예약됨', 방법: '작업실', 작업: 'job-a' }, 'lab-facebook': { 상태: '예약됨', 방법: 'ego' } },
    { checkedAt: '2026-12-09T13:30:00Z', jobs: [{ id: 'job-a', channelId: 'y', status: 'scheduled', scheduledAt: '2026-12-09T12:00:00Z' }] });
  const [모름] = await 결과보기({ 지금: 아침('2026-12-10'), 목록: 볼것없음, 예약큐인자: 묵은기록 });
  assert.deepEqual([모름.이름, 모름.문제], ['어제 나간 편 0/2(확인할 길 없음 2)', null]);
  // 그때 「승인 대기」였거나 서버에 없던 판도 받은 다음에 승인하거나 걸어서 나갔을 수 있다. 실패는 언제 받았든 실패다
  const 이른때 = '2026-12-09T11:50:00Z', 작업 = (덧) => [{ id: 'job-a', channelId: 'y', scheduledAt: '2026-12-09T12:00:00Z', ...덧 }], 승인대기 = 작업({ status: 'scheduled', reviewWaiting: true });
  const 표 = [[이른때, 승인대기, null], [이른때, [], null], [이른때, 작업({ status: 'failed' }), /\(실패\)$/], ['2026-12-10T00:00:00Z', 승인대기, /\(승인 대기\)$/], ['2026-12-10T00:00:00Z', [], /\(서버에 없음\)$/]];
  const 나온 = await Promise.all(표.map(async ([checkedAt, jobs], i) => (await 결과보기({ 지금: 아침('2026-12-10'), 목록: 볼것없음, 예약큐인자: 큐자료(path.join(방, String(i)), { 'lab-youtube': { 상태: '예약됨', 방법: '작업실', 작업: 'job-a' } }, { checkedAt, jobs }) }))[0].문제));
  표.forEach(([때, , 말], i) => (말 ? assert.match(나온[i], 말, `${i} ${때}`) : assert.equal(나온[i], null, `${i} ${때}`)));
});

test('서버가 글을 모으지 않는 블로그는 공개 글 목록에서 그 시각의 글을 찾는다', async () => {
  const 글 = '<item><pubDate>Sat, 12 Dec 2026 21:10:00 +0900</pubDate></item>';
  const 본것 = async (시각, 읽기) => (await 블로그확인([판('blog', '예약됨', 시각)], { blog: 'https://x/rss' }, 읽기))[0].상태;
  assert.equal(await 본것('2026-12-12T21:10:00+09:00', async () => 글), '게시됨');
  assert.equal(await 본것('2026-12-11T21:10:00+09:00', async () => 글), '예약했지만 안 나감');
  assert.equal(await 본것('2026-12-12T21:10:00+09:00', async () => { throw new Error('끊김'); }), '예약됨');
  assert.equal(await 본것('2026-12-12T21:10:00+09:00', async () => '<html>점검 중</html>'), '예약됨');
});

const 볼것없음 = { 예약에서뺌: {}, 블로그글목록: {}, 볼것: [] };
const 이력 = (작업) => ({ 갱신: '2026-12-24T00:00:00Z', 작업: Object.fromEntries(Object.entries(작업).map(([k, v]) => [k, { 상태: 'Ready', 본때: '2026-12-24T00:00:00Z', ...v }])) });
const 날마다 = (처음, 끝, 결과 = 0) => Array.from({ length: 끝 - 처음 + 1 }, (_, i) => ({ 때: `2026-12-${String(처음 + i).padStart(2, '0')}T00:00:00Z`, 결과 }));

test('멈춘 예약과 한 번 실패한 주간 예약을 마지막 성공 때로 알아챈다', () => {
  const 셈 = Object.fromEntries(예약셈(이력({
    '날마다 도는 것': { 실행: 날마다(14, 23) },
    '20일부터 안 도는 것': { 실행: 날마다(10, 20) },
    '주마다인데 지난번에 실패한 것': { 실행: [{ 때: '2026-11-29T00:00:00Z', 결과: 0 }, { 때: '2026-12-06T00:00:00Z', 결과: 0 }, { 때: '2026-12-13T00:00:00Z', 결과: 1 }, { 때: '2026-12-20T00:00:00Z', 결과: 1 }] },
    '껐다': { 상태: 'Disabled', 실행: 날마다(1, 3) },
    '지웠다': { 본때: '2026-12-20T00:00:00Z', 실행: 날마다(10, 19) },
    '손으로만 돈다': { 실행: 날마다(1, 3) },
    '아직 안 돌았다': { 실행: [{ 때: '2026-12-23T00:00:00Z', 결과: 0x41303 }] },
  }), 때('2026-12-24T00:00:00Z'), { '손으로만 돈다': '까닭' }).map((x) => [x.이름, x]));
  assert.deepEqual(Object.keys(셈), ['예약 「날마다 도는 것」', '예약 「20일부터 안 도는 것」', '예약 「주마다인데 지난번에 실패한 것」']);
  assert.equal(셈['예약 「날마다 도는 것」'].문제, null);
  assert.match(셈['예약 「20일부터 안 도는 것」'].문제, /4일째 성공이 없어요\(마지막 성공 12월 20일\)/);
  assert.match(셈['예약 「주마다인데 지난번에 실패한 것」'].문제, /18일째 성공이 없어요/);
});

test('로그인할 때만 도는 예약은 PC를 며칠 켜 두었다고 멈췄다고 하지 않는다', () => {
  const 셈 = (뺄것) => 예약셈(이력({ 'SYNK 작업 관리자 띄우기': { 실행: 날마다(18, 20) } }), 때('2026-12-24T00:00:00Z'), 뺄것);
  assert.match(셈({})[0].문제, /4일째 성공이 없어요/);
  assert.deepEqual(셈(실제목록.예약에서뺌), []);
});

test('연달아 실패해 이미 알리고 있는 예약은 아침에 두 번 말하지 않는다', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-outcome-'));
  const 앞 = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = 방;
  t.after(() => { process.env.LOCALAPPDATA = 앞; fs.rmSync(방, { recursive: true, force: true }); });
  fs.mkdirSync(path.join(방, 'synk', '예약결과'), { recursive: true });
  fs.writeFileSync(path.join(방, 'synk', '예약결과', '이력.json'), JSON.stringify(이력({ 백업: { 실행: [...날마다(1, 18), ...날마다(19, 23, 1)] }, 멈춘것: { 실행: 날마다(1, 18) } })));
  const 옵션 = { 지금: new Date('2026-12-24T00:00:00Z'), 목록: 볼것없음, 예약큐인자: ['--폴더', path.join(방, '없는폴더')] };
  const 문제 = (await 결과보기(옵션)).filter((x) => x.문제);
  assert.match(문제[0].문제, /어제 나간 편을 세지 못했어요\(Error: ENOENT/); // 끝 코드 「1」만으로는 까닭을 알 수 없다
  assert.equal(문제.find((x) => x.이름.includes('백업')).이미알림, '손볼 SYNK 예약');
  const 줄 = await 아침줄(옵션);
  assert.ok(줄.some((x) => x.includes('멈춘것')) && !줄.some((x) => x.includes('백업')), 줄.join('\n'));
});

test('자료의 때: 가장 새 날짜로 재고, 먼 앞날은 버리고, 못 읽으면 못 읽었다고 말한다', async () => {
  const 것 = { 이름: 'PATH 확인일', 주소: 'https://x', 찾기: 'checkedAt: "(\\d{4}-\\d\\d-\\d\\d)"', 한도시간: 56, 늦으면: '확인일이 멈춰 있어요' };
  const 글 = 'checkedAt: "2026-12-09", checkedAt: "2026-12-10", checkedAt: "2036-12-10"';
  assert.equal(새때(글, 것.찾기, 아침('2026-12-11')), 때('2026-12-10'));
  assert.equal(새때('{"completed":1798011962.376908,"ok":true}', '"completed":\\s*(\\d{10})', 아침('2026-12-25')), 1798011962000, '초로 적힌 때도 읽는다');
  assert.equal((await 자료셈(것, 아침('2026-12-11'), async () => 글)).문제, null);
  assert.equal((await 자료셈(것, 아침('2026-12-13'), async () => 글)).문제, '확인일이 멈춰 있어요(마지막 12월 10일, 3일 전)');
  assert.match((await 자료셈(것, 아침('2026-12-13'), async () => '빈 쪽')).문제, /PATH 확인일: 확인하지 못했어요\(날짜를 찾지 못함\)/);
  const 명령 = { 이름: '시험지', 명령: ['node', 'x'], 늦으면: '채점할 수 없어요' };
  assert.equal((await 자료셈(명령, 아침('2026-12-04'), async () => { throw new Error('exit 1'); })).문제, '채점할 수 없어요');
  assert.equal((await 자료셈(명령, 아침('2026-12-04'), async () => '')).문제, null);
});

test('볼 것 목록은 한 자리만 가리키고, 때를 찾는 줄에는 한도가 있다', () => {
  for (const 것 of 실제목록.볼것) {
    assert.ok(것.이름 && 것.늦으면, JSON.stringify(것));
    assert.equal([것.파일, 것.주소, 것.명령].filter(Boolean).length, 1, 것.이름);
    if (것.찾기) { new RegExp(것.찾기, 'gm'); assert.ok(것.한도시간 > 0, 것.이름); } else assert.ok(것.명령, 것.이름);
  }
});

test('아침 알림은 앞의 몇 건만 싣는다. 돈이 걸린 비용 차단은 다른 자료가 여럿 함께 늦은 날에도 맨 앞에 선다', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-outcome-first-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 파일 = path.join(방, '닷새 전.json');
  fs.writeFileSync(파일, '{"at":"2026-12-21T00:00:00Z"}');
  const 볼것 = 실제목록.볼것.filter((x) => !x.이미알림 && x.한도시간).map(({ 이름, 늦으면, 한도시간, 먼저 }) => ({ 이름, 늦으면, 한도시간, 먼저, 파일, 찾기: '"at":"([^"]+)"' }));
  const 줄 = await 아침줄({ 지금: 아침('2026-12-26'), 목록: { ...볼것없음, 볼것 }, 예약큐인자: ['--폴더', path.join(방, '없는폴더')] });
  assert.ok(줄.length > 5, 줄.join('\n'));
  assert.match(줄[0], /^PATH 영상의 비용 차단이 이번 달 비용을 0원으로 읽고 있어요/);
});

test('공모를 알리는 서버가 조용히 멈추면 다음 날 아침에 말한다', async () => {
  const 것 = 실제목록.볼것.find((x) => x.이름 === '서버의 공모 알림');
  const 기록 = JSON.stringify({ schema: 'synk-contest-alerted/v1', at: '2026-12-25T15:05:00.000Z', ledger: 'a1', sessions: { '접수:g': { 알린때: '2026-12-25T10:00:00.000Z' } } });
  const 문제 = async (때글) => (await 자료셈(것, Date.parse(때글), async () => 기록)).문제;
  assert.equal(await 문제('2026-12-26T09:00:00+09:00'), null);
  assert.match(await 문제('2026-12-27T09:00:00+09:00'), /공모를 알리는 서버가 멈췄거나/);
});

// 12월에 나가고도 하루 넘게 몰랐던 열한 건은 합이 195일이다(조사 2026-12-24). 그때의 자료를 넣고 아침을 하루씩 넘기며 며칠 만에 말하는지 센다.
// 넷은 이 감시가, 셋은 사고 뒤에 생긴 점검이 말한다. 순간 맞춤 실험실, 의뢰서 단추, 지운 옛 주소는 tests/손님걷기.test.mjs에 있고,
// 합치며 빠진 영상 관문 고침(13일) 하나는 결과로도 걸음으로도 보이지 않는다.
test('12월에 하루 넘게 몰랐던 일곱 건을 며칠 만에 말한다', async (t) => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-outcome-dec-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 쓰기 = (자리, 값) => { fs.mkdirSync(path.dirname(path.join(방, 자리)), { recursive: true }); fs.writeFileSync(path.join(방, 자리), JSON.stringify(값)); };
  const 며칠만에 = async (난날, 말하나) => { for (let n = 1; n <= 9; n += 1) if (await 말하나(아침(난날) + n * 86_400_000)) return n; return null; };
  const 볼것 = (이름) => { const x = 실제목록.볼것.find((v) => v.이름 === 이름); assert.ok(x, 이름); return x; };
  const 자료가 = (이름, 읽기) => async (지금) => (await 자료셈(볼것(이름), 지금, 읽기)).문제;

  // 장부에는 「예약됨」인데 작업실 서버는 하루 한도로 못 올린 유튜브 판
  const 큐 = 큐자료(방, { 'lab-youtube': { 상태: '예약됨', 방법: '작업실', 작업: 'job-a' } }, { jobs: [{ id: 'job-a', channelId: 'y', status: 'failed', scheduledAt: '2026-12-09T12:00:00Z' }] });
  const 유튜브 = async (지금) => (await 아침줄({ 지금, 목록: 볼것없음, 예약큐인자: 큐 })).some((x) => x.includes('lab-youtube 「LAB 시험」(실패)'));
  // 표지 없이 걸린 페이스북 예약
  쓰기('뿌리/docs/마케팅/LAB_시험_mn_20261216/게시/게시결과.json', { 판: [{ 계정: 'lab-facebook', 상태: '예약됨', 시각: '2026-12-16T21:00+09:00', 기록시각: '2026-12-16T05:00:00Z', coverSkipped: true, 표지빠짐: { 때: '2026-12-16T05:00:00Z', 까닭: '시험' } }] });
  // 낱말 댓글은 달렸는데 답글이 없는 자동 DM
  const 줄 = { id: 'L1', accountKeys: ['lab-instagram'], word: 'ТЕСТ', liveWord: 'ТЕСТ', automationOn: '2026-11-25' };
  const 디엠 = async (지금) => (await 낱말점검.점검({ 지금, 낱말: { 읽기: () => ({ ok: true, rows: [줄] }), 자동화켜짐: () => true }, 적기: async () => ({ ok: true }),
    읽기: async () => [{ 종류: '낱말', 때: 때('2026-11-26T03:00:00Z'), 플랫폼: 'instagram', 페르소나: 'lab-mn' }], 받은편지함: async () => ({ L1: { 행: [] } }) })).이벤트들.some((e) => e.id.includes('-stalled-'));

  const 나온날수 = {
    'PATH 자료 공개가 멈춤(8일)': await 며칠만에('2026-12-10', 자료가('PATH 앱에 실린 자료의 확인일', async () => 'checkedAt: "2026-12-10"')),
    '유튜브 여덟 편이 안 올라감(3일)': await 며칠만에('2026-12-09', 유튜브),
    '회사 서버의 자동 시험이 안 돎(22일)': await 며칠만에('2026-11-18', 자료가('회사 서버 저장소의 자동 시험', async () => '[{"createdAt":"2026-11-18T09:00:00Z"}]')),
    '몽골어 검문 시험지가 안 돎(21일)': await 며칠만에('2026-12-03', 자료가('몽골어 검문 시험지', async () => { throw new Error('exit 1'); })),
    '책 주간 글이 빔(5일)': await 며칠만에('2026-12-14', (지금) => 책.원본판정({ 지금, 판들: [{ id: 'ko', 이름: '한국어', 주: '2026-12-07' }] }).length > 0),
    '페이스북 표지가 빠짐(7일)': await 며칠만에('2026-12-16', (지금) => 게시표지점검({ 뿌리들: [path.join(방, '뿌리')], 보낸폴더: path.join(방, '없음'), 지금 })),
    '자료 DM이 안 감(18일)': await 며칠만에('2026-11-26', 디엠),
  };
  assert.deepEqual(나온날수, {
    'PATH 자료 공개가 멈춤(8일)': 3,
    '유튜브 여덟 편이 안 올라감(3일)': 1,
    '회사 서버의 자동 시험이 안 돎(22일)': 5,
    '몽골어 검문 시험지가 안 돎(21일)': 1,
    '책 주간 글이 빔(5일)': 1,
    '페이스북 표지가 빠짐(7일)': 1,
    '자료 DM이 안 감(18일)': 2,
  });
});
