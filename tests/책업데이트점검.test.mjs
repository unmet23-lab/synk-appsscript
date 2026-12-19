// 1호 책 주간 업데이트 빠짐 점검(tools/책업데이트점검.mjs, 2026-12-19). 네트워크 없이 판정만 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 점검, 원본판정, 있어야할주, 그주월요일, 판읽기, 기본판들 } from '../tools/책업데이트점검.mjs';

const 때 = (날, 시 = '09:00') => Date.parse(`${날}T${시}:00+09:00`);
const 글 = (week, headline = `${week} 제목`) => ({ version: 1, season: null, weeks: [{ week, published: week, verdict: { headline } }] });
function 자리(ko, en) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), '책업데이트-'));
  const 판들 = [['ko', '한국어', ko], ['en', '영어', en]].map(([id, 이름, 주]) => {
    const 파일 = path.join(d, `${id}.json`); fs.writeFileSync(파일, JSON.stringify(글(주))); return { id, 이름, 파일 };
  });
  return { d, 판들, 상태파일: path.join(d, '상태.json') };
}
const 답 = (표) => async (url) => {
  const [상태, 글자] = 표(String(url)); return { status: 상태, ok: 상태 === 200, text: async () => 글자 };
};

test('월요일은 지난주까지만, 화요일부터 이번 주 글을 기다린다(한국 시각)', () => {
  assert.equal(그주월요일('2026-12-19'), '2026-12-14');
  assert.equal(그주월요일('2026-12-20'), '2026-12-14');
  assert.equal(있어야할주(때('2026-12-21')), '2026-12-14');
  assert.equal(있어야할주(때('2026-12-22', '00:30')), '2026-12-21');
  assert.equal(있어야할주(때('2027-01-01')), '2026-12-28');
});

test('빠진 주를 판마다 몇 주 밀렸는지와 함께 알리고, 다 있으면 조용하다', () => {
  const 판 = (주) => [{ id: 'ko', 이름: '한국어', 주 }, { id: 'en', 이름: '영어', 주: '2026-11-30' }];
  const [e] = 원본판정({ 지금: 때('2026-12-19'), 판들: 판('2026-12-07') });
  assert.equal(e.id, 'book-update-missing');
  assert.match(e.title, /12월 14일 주/);
  assert.match(e.detail, /한국어판은 12월 7일 주가 마지막이라 1주 밀렸어요, 영어판은 11월 30일 주가 마지막이라 2주 밀렸어요/);
  const 하나 = 원본판정({ 지금: 때('2026-12-19'), 판들: 판('2026-12-14') });
  assert.doesNotMatch(하나[0].detail, /한국어/);
  assert.deepEqual(원본판정({ 지금: 때('2026-12-21'), 판들: [{ id: 'ko', 이름: '한국어', 주: '2026-12-14' }] }), []);
});

test('라이브: 쪽 글이나 본편 자료 가운데 한 곳에 새 글이 있으면 조용하고, 둘 다 없으면 알린다', async () => {
  const s = 자리('2026-12-14', '2026-12-14');
  try {
    const 쪽에 = await 점검({ ...s, 지금: 때('2026-12-19'), 받기: 답(() => [200, '<h3>2026-12-14 <b>제목</b></h3>']) });
    assert.deepEqual([쪽에.이벤트들, 쪽에.라이브에있음], [[], true]);
    const 자료에 = await 점검({ ...s, 지금: 때('2026-12-19'), 받기: 답((u) => [200, u.includes('/data/') ? JSON.stringify(글('2026-12-14')) : '<p>들어가기</p>']) });
    assert.deepEqual(자료에.이벤트들, []);
    const 옛것 = await 점검({ ...s, 지금: 때('2026-12-19'), 받기: 답((u) => [200, u.includes('/data/') ? JSON.stringify(글('2026-12-07')) : '<p>들어가기</p>']) });
    assert.deepEqual(옛것.이벤트들.map((e) => e.id), ['book-update-not-live']);
    const 자료없음 = await 점검({ ...s, 지금: 때('2026-12-19'), 받기: 답((u) => (u.includes('/data/') ? [404, ''] : [200, '<p>들어가기</p>'])) });
    assert.deepEqual(자료없음.이벤트들.map((e) => e.id), ['book-update-not-live']);
    // 글을 쓴 그 월요일에는 아직 안 올라가 있어도 조용하다
    const 그날 = await 점검({ ...s, 지금: 때('2026-12-14'), 받기: 답((u) => (u.includes('/data/') ? [404, ''] : [200, ''])) });
    assert.deepEqual(그날.이벤트들, []);
  } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});

test('라이브를 못 읽은 첫날은 조용하고 둘째 날부터 알리며, 다시 읽히면 셈을 지운다. 마른 실행은 기록하지 않는다', async () => {
  const s = 자리('2026-12-14', '2026-12-14');
  const 막힘 = 답(() => [503, '']);
  try {
    const 마름 = await 점검({ ...s, 지금: 때('2026-12-17'), 받기: 막힘 });
    assert.deepEqual([마름.이벤트들, 마름.라이브에있음, fs.existsSync(s.상태파일)], [[], null, false]);
    assert.deepEqual((await 점검({ ...s, 지금: 때('2026-12-17'), 받기: 막힘, 쓰기: true })).이벤트들, []);
    const 둘째 = await 점검({ ...s, 지금: 때('2026-12-18'), 받기: 막힘, 쓰기: true });
    assert.deepEqual(둘째.이벤트들.map((e) => e.id), ['book-update-live-unread']);
    assert.match(둘째.이벤트들[0].detail, /HTTP_503/);
    await 점검({ ...s, 지금: 때('2026-12-19'), 받기: 답(() => [200, '2026-12-14 제목']), 쓰기: true });
    assert.deepEqual((await 점검({ ...s, 지금: 때('2026-12-20'), 받기: 막힘, 쓰기: true })).이벤트들, []);
  } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});

test('저장소의 두 원본을 읽고, 꼴이 깨진 원본은 멈춘다', () => {
  for (const 판 of 기본판들) assert.match(판읽기(판).주, /^\d{4}-\d\d-\d\d$/);
  const s = 자리('2026-12-14', '2026-12-14');
  try {
    fs.writeFileSync(s.판들[0].파일, '{"weeks":[]}');
    assert.throws(() => 판읽기(s.판들[0]), { code: 'SHAPE_CHANGED' });
  } finally { fs.rmSync(s.d, { recursive: true, force: true }); }
});
