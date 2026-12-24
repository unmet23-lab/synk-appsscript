'use strict';
// 페이스북과 인스타그램 표지가 빠진 편을 아침 점검에 한 번씩 싣는 판정(tools/lib/게시표지점검.js, 2026-12-22 · 인스타 12-25)
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { 게시표지점검 } = require('../tools/lib/게시표지점검.js');

let 예약도구;
before(async () => { 예약도구 = await import('../tools/브라우저예약.mjs'); });

const 지금 = Date.parse('2026-12-24T09:00:00+09:00');
const 줄 = (때, 덧 = {}) => ({
  계정: 'lab-facebook', 상태: '예약됨', 시각: '2026-12-26T21:00:00+09:00', 기록시각: 때,
  coverSkipped: true, 표지빠짐: { 때, 까닭: '썸네일 칸이 10분 안에 나오지 않음' }, ...덧,
});
const 확인못함 = { coverSkipped: undefined };

function 자리(t) {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-cover-check-'));
  t.after(() => fs.rmSync(방, { recursive: true, force: true }));
  const 공용 = path.join(방, '공용'), 운영 = path.join(방, '운영'), 보낸폴더 = path.join(방, 'outbox');
  fs.mkdirSync(보낸폴더);
  const 기록파일 = (뿌리, 편) => path.join(뿌리, 'docs', '마케팅', 편, '게시', '게시결과.json');
  const 적기 = (뿌리, 편, ...판) => {
    fs.mkdirSync(path.dirname(기록파일(뿌리, 편)), { recursive: true });
    fs.writeFileSync(기록파일(뿌리, 편), '\uFEFF' + JSON.stringify({ 판 }));
  };
  const 영수증 = (날, 이벤트, 덧 = {}) => fs.writeFileSync(path.join(보낸폴더, `daily-${날}.receipt.json`),
    JSON.stringify({ day: 날, status: 'sent', shownIds: ['git-lock', ...(이벤트 ? [이벤트.id] : [])], ...덧 }));
  const 보기 = (옵션 = {}) => 게시표지점검({ 뿌리들: [공용, 운영], 보낸폴더, 지금, ...옵션 });
  /** 이벤트 id에 담긴 편 이름들 */
  const 편들 = (옵션) => (보기(옵션)?.id.replace('post-cover-skipped:', '').split('|') || []).map((x) => /^LAB_(.+)_mn_\d{8}@/.exec(x)[1]);
  return { 방, 공용, 운영, 보낸폴더, 기록파일, 적기, 영수증, 보기, 편들 };
}

test('표지가 빠진 편의 이름, 공개 시각, 까닭과 할 수 있는 일을 한 줄로 묶고, 아직 손쓸 수 있는 편을 앞에 적는다', (t) => {
  const { 공용, 적기, 보기 } = 자리(t);
  적기(공용, 'LAB_됐어요_mn_20261223', { 계정: 'lab-tiktok', 상태: '예약됨' }, 줄('2026-12-23T05:10:00.000Z'));
  assert.deepEqual(보기(), {
    id: 'post-cover-skipped:LAB_됐어요_mn_20261223@2026-12-23T05:10:00.000Z', kind: 'post_cover', needs_attention: true, notify: true,
    title: '페이스북 표지가 빠진 편 1개: 됐어요(12월 26일 21시)',
    detail: '썸네일 칸이 10분 안에 나오지 않음. 공개 전인 편은 예약을 지우고 다시 걸면 표지를 넣을 수 있어요.',
  });
  적기(공용, 'LAB_손글씨이름_훌란_mn_20261222', 줄('2026-12-23T05:30:00.000Z', {
    상태: '게시됨', 시각: '2026-12-23T21:30:00+09:00', 표지빠짐: { 때: '2026-12-23T05:30:00.000Z', 까닭: '올린 표지가 화면에 뜨지 않음' } }));
  const 둘 = 보기();
  assert.equal(둘.id, 'post-cover-skipped:LAB_됐어요_mn_20261223@2026-12-23T05:10:00.000Z|LAB_손글씨이름_훌란_mn_20261222@2026-12-23T05:30:00.000Z');
  assert.equal(둘.title, '페이스북 표지가 빠진 편 2개: 됐어요(12월 26일 21시), 손글씨이름 훌란(12월 23일 21시 30분)');
  assert.equal(둘.detail, '썸네일 칸이 10분 안에 나오지 않음, 올린 표지가 화면에 뜨지 않음. 공개 전인 편은 예약을 지우고 다시 걸면 표지를 넣을 수 있어요.');
  const 나간뒤 = 보기({ 지금: Date.parse('2026-12-27T09:00:00+09:00') });
  assert.match(나간뒤.title, /: 손글씨이름 훌란\(.+\), 됐어요\(/, '모두 나간 뒤에는 공개 차례대로');
  assert.match(나간뒤.detail, /\. 이미 공개돼 영상 속 장면이 표지로 나갔어요\.$/);
});

test('취소하거나 지운 편, 까닭 기록이 없는 옛 편, 일주일 넘은 편과 깨진 기록은 싣지 않는다', (t) => {
  const { 공용, 기록파일, 적기, 보기, 편들 } = 자리(t);
  const 때 = '2026-12-23T05:10:00.000Z';
  for (const 상태 of ['취소됨', '지움', '삭제됨', '실패', '보류']) 적기(공용, `LAB_${상태}_mn_20261223`, 줄(때, { 상태 }));
  적기(공용, 'LAB_옛편_mn_20261216', 줄(때, { 표지빠짐: undefined }));
  적기(공용, 'LAB_표지있음_mn_20261223', 줄(때, { coverSkipped: undefined, 표지빠짐: undefined }));
  적기(공용, 'LAB_오래된편_mn_20261216', 줄('2026-12-16T23:59:00.000Z'));
  적기(공용, 'LAB_때없음_mn_20261223', 줄(때, { 표지빠짐: { 까닭: '때 없음' } }));
  적기(공용, 'LAB_깨짐_mn_20261223');
  fs.writeFileSync(기록파일(공용, 'LAB_깨짐_mn_20261223'), '{bad');
  fs.writeFileSync(path.join(공용, 'docs', '마케팅', '메모.md'), '폴더가 아닌 것');
  assert.equal(보기(), null);
  assert.deepEqual(편들({ 최대일: 8 }), ['오래된편'], '일주일 잣대로만 빠졌다');
});

test('실어 보낸 편은 다시 알리지 않고, 못 보냈거나 잘렸거나 그날 못 읽은 편은 다음 날 다시 싣는다', (t) => {
  const { 공용, 운영, 보낸폴더, 적기, 영수증, 보기, 편들 } = 자리(t);
  적기(공용, 'LAB_첫편_mn_20261221', 줄('2026-12-21T05:10:00.000Z'));
  적기(공용, 'LAB_둘째편_mn_20261221', 줄('2026-12-21T05:20:00.000Z', { 시각: '2026-12-27T21:00:00+09:00' }));
  const 첫알림 = 보기();
  영수증('2026-12-23', 첫알림, { status: 'failed' });
  assert.deepEqual(편들(), ['첫편', '둘째편'], '보내지 못한 날은 알린 것으로 세지 않는다');
  영수증('2026-12-23', null, { attentionIds: [첫알림.id] });
  assert.deepEqual(편들(), ['첫편', '둘째편'], '본문에서 잘린 날은 알린 것으로 세지 않는다');
  영수증('2026-12-22', 첫알림);
  assert.equal(보기(), null, '앞날에 함께 실어 보낸 편은 모두 다시 알리지 않는다');
  // 공개를 확인하는 회차가 상태와 기록시각을 새로 적어도 같은 편을 또 알리지 않는다.
  적기(공용, 'LAB_첫편_mn_20261221', 줄('2026-12-21T05:10:00.000Z', { 상태: '게시됨', 기록시각: '2026-12-23T20:00:00.000Z' }));
  assert.equal(보기(), null);
  // 앞날 보낼 때 운영 사본을 읽지 못했으면, 더 먼저 빠진 편도 나중에 싣는다.
  적기(운영, 'LAB_못읽던편_mn_20261220', 줄('2026-12-20T05:10:00.000Z'));
  assert.deepEqual(편들(), ['못읽던편']);
  // 취소하고 다시 걸었는데 표지가 또 빠졌으면 새로 알린다.
  적기(공용, 'LAB_첫편_mn_20261221', 줄('2026-12-23T21:00:00.000Z'));
  assert.deepEqual(편들().sort(), ['못읽던편', '첫편']);
  // 영수증이 깨졌으면 놓치지 않고 한 번 더 알린다.
  영수증('2026-12-23', 보기());
  assert.equal(보기(), null);
  fs.writeFileSync(path.join(보낸폴더, 'daily-2026-12-23.receipt.json'), '{bad');
  assert.deepEqual(편들().sort(), ['못읽던편', '첫편']);
});

test('한꺼번에 많이 빠져도 한 줄로 묶어 모두 알리고, 기간 끝에 걸린 편도 미루지 않는다', (t) => {
  const { 공용, 적기, 영수증, 보기, 편들 } = 자리(t);
  for (const n of [1, 2, 3, 4]) 적기(공용, `LAB_${n}번_mn_20261222`, 줄('2026-12-22T05:10:00.000Z', { 시각: `2026-12-2${n + 4}T13:00:00+09:00` }));
  적기(공용, 'LAB_끝번_mn_20261217', 줄('2026-12-17T01:00:00.000Z', { 상태: '게시됨', 시각: '2026-12-18T13:00:00+09:00' }));
  const 알림 = 보기();
  assert.equal(알림.title, '페이스북 표지가 빠진 편 5개: 1번(12월 25일 13시), 2번(12월 26일 13시), 3번(12월 27일 13시) 등');
  assert.deepEqual(편들(), ['1번', '2번', '3번', '4번', '끝번'], '이름을 다 적지 못한 편도 함께 알린 것으로 남긴다');
  assert.equal(알림.detail.match(/나오지 않음/g).length, 1, '같은 까닭은 한 번만 적는다');
  영수증('2026-12-24', 알림);
  assert.equal(보기({ 지금: 지금 + 86_400_000 }), null);
});

test('표지를 볼 수 없었던 편은 홀로 알리지 않고, 빠진 편이 나온 날 함께 적는다', (t) => {
  const { 공용, 적기, 영수증, 보기, 편들 } = 자리(t);
  적기(공용, 'LAB_모르는편_mn_20261220', 줄('2026-12-20T09:47:00.000Z', { ...확인못함, 시각: '2026-12-25T21:00:00+09:00' }));
  assert.equal(보기(), null);
  적기(공용, 'LAB_됐어요_mn_20261223', 줄('2026-12-23T05:10:00.000Z'));
  const 알림 = 보기();
  assert.equal(알림.title, '페이스북 표지가 빠졌거나 확인 못 한 편 2개: 됐어요(12월 26일 21시), 모르는편(12월 25일 21시, 확인 못 함)');
  assert.match(알림.detail, /^썸네일 칸이 10분 안에 나오지 않음\. 공개 전인 편은/);
  assert.deepEqual(편들(), ['됐어요', '모르는편']);
  영수증('2026-12-24', 알림);
  assert.equal(보기({ 지금: 지금 + 86_400_000 }), null);
});

test('두 사본의 줄이 다르면 나중에 적은 줄을 믿고, 같은 편은 한 번만 싣는다', (t) => {
  const { 공용, 운영, 적기, 보기, 편들 } = 자리(t);
  const 편 = 'LAB_됐어요_mn_20261223', 먼저 = '2026-12-23T05:10:00.000Z', 나중 = '2026-12-23T06:00:00.000Z';
  const 표지있음 = 줄(나중, { coverSkipped: undefined, 표지빠짐: undefined });
  적기(공용, 편, 줄(먼저));
  적기(운영, 편, 줄(먼저));
  assert.deepEqual(편들(), ['됐어요']);
  for (const [새것, 옛것] of [[공용, 운영], [운영, 공용]]) {
    적기(새것, 편, 표지있음);
    적기(옛것, 편, 줄(먼저));
    assert.equal(보기(), null, '다시 걸어 표지를 넣었으면 알리지 않는다');
  }
  적기(운영, 'LAB_운영에만_mn_20261223', 줄(먼저));
  assert.deepEqual(편들(), ['운영에만']);
});

test('게시 기록 폴더를 하나도 읽지 못하면 조용히 넘기지 않고 오류를 낸다', (t) => {
  const { 운영, 적기, 보기, 편들 } = 자리(t);
  assert.throws(() => 보기(), { code: 'NO_POST_RECORDS' });
  적기(운영, 'LAB_됐어요_mn_20261223', 줄('2026-12-23T05:10:00.000Z'));
  assert.deepEqual(편들(), ['됐어요'], '한쪽만 있어도 읽는다');
});

test('예약 도구가 남긴 기록을 그대로 읽고, 다시 적은 편은 앞 예약의 표시를 이어받지 않는다', (t) => {
  const { 방, 공용, 운영, 기록파일, 적기, 보기 } = 자리(t);
  const 편 = 'LAB_됐어요_mn_20261223', 파일들 = [기록파일(공용, 편), 기록파일(운영, 편)];
  적기(공용, 편);
  적기(운영, 편);
  const video = path.join(방, 'video.mp4');
  fs.writeFileSync(video, 'video');
  const job = { platform: 'facebook', account: 'lab-facebook', time: '2027-01-02T21:00:00+09:00', textSha: 'x', keyword: '됐어요' };
  const 걸기 = (결과) => {
    예약도구.upsertReceipt(path.join(공용, 'docs', '마케팅', 편),
      예약도구.buildReceipt(job, { video }, { count: 1, facebook: true, ...결과 }), { opsRoot: 운영 });
    const [가, 나] = 파일들.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')).판);
    assert.deepEqual(가, 나, '두 사본이 늘 같다');
    assert.equal(가.length, 1);
    return 가[0];
  };
  // 예약을 누른 뒤 목록 확인에서 멈추면 아무것도 적히지 않고, 다시 돌리면 existing으로 적힌다. 그때는 표지를 볼 수 없다.
  for (const [다시, 까닭] of [[{}, undefined], [{ existing: true }, '이미 걸려 있던 예약이라 표지를 확인하지 못함']]) {
    const 빠짐 = 걸기({ coverSkipped: true, coverWhy: '표지 파일 창을 열지 못함' });
    assert.equal(빠짐.coverSkipped, true);
    assert.deepEqual(빠짐.표지빠짐, { 때: 빠짐.기록시각, 까닭: '표지 파일 창을 열지 못함' });
    const 알림 = 보기({ 지금: Date.now() });
    assert.equal(알림.title, '페이스북 표지가 빠진 편 1개: 됐어요(1월 2일 21시)');
    assert.match(알림.detail, /^표지 파일 창을 열지 못함\. /);

    const 뒤 = 걸기(다시);
    assert.equal('coverSkipped' in 뒤, false);
    assert.deepEqual(뒤.표지빠짐, 까닭 && { 때: 뒤.기록시각, 까닭 });
    assert.equal(보기({ 지금: Date.now() }), null);
  }
});

test('작업실로 건 인스타 줄도 싣는다: 기록시각이 없으면 나중에 덧붙인 줄과 운영 사본 줄을 믿고, 플랫폼이 섞이면 이름마다 적는다(12-25)', (t) => {
  const { 공용, 운영, 적기, 영수증, 보기 } = 자리(t);
  const 인스타 = (덧) => ({ 계정: 'lab-instagram', 상태: '예약됨', 시각: '2026-12-26T21:00:00+09:00', 방법: '작업실', ...덧 });
  const 빠짐 = { coverSkipped: true, 표지빠짐: { 때: '2026-12-23T05:40:00.000Z', 까닭: '표지 그림을 JPEG로 바꾸지 못함' } };
  // 표지 없이 걸었다가 취소하고 표지를 실어 다시 걸면 알리지 않는다. 다시 건 판에서도 빠졌으면 알린다.
  적기(운영, 'LAB_됐어요_mn_20261223', 인스타({ 상태: '취소됨', ...빠짐 }), 인스타());
  assert.equal(보기(), null);
  적기(운영, 'LAB_됐어요_mn_20261223', 인스타({ 상태: '취소됨' }), 인스타(빠짐));
  적기(공용, 'LAB_됐어요_mn_20261223', 인스타({ 상태: '취소됨' }), 인스타());
  const 홀로 = 보기();
  assert.equal(홀로.id, 'post-cover-skipped:LAB_됐어요_mn_20261223@2026-12-23T05:40:00.000Z', '아직 못 받은 공용 줄보다 운영 줄을 믿는다');
  assert.equal(홀로.title, '인스타그램 표지가 빠진 편 1개: 됐어요(12월 26일 21시)');
  assert.equal(홀로.detail, '표지 그림을 JPEG로 바꾸지 못함. 공개 전인 편은 예약을 지우고 다시 걸면 표지를 넣을 수 있어요.');
  // 같은 편의 두 플랫폼이 함께 빠지면 편은 하나로 세고 이름마다 플랫폼을 적는다.
  적기(운영, 'LAB_됐어요_mn_20261223', 줄('2026-12-23T05:10:00.000Z'), 인스타(빠짐));
  const 함께 = 보기();
  assert.equal(함께.title, '인스타그램과 페이스북 표지가 빠진 편 1개: 됐어요(인스타그램 12월 26일 21시), 됐어요(페이스북 12월 26일 21시)');
  영수증('2026-12-24', 함께);
  assert.equal(보기({ 지금: 지금 + 86_400_000 }), null);
});
