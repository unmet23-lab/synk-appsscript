'use strict';
// node --test tests/복원점검.test.cjs — 복원점검의 전용 드라이브 토큰(drive-oauth.json) 판정. 값은 모두 시험용 가짜다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { 점검, 전용오스유효 } = require('../tools/복원/복원점검.cjs');

const 좋음 = { client_id: 'x.apps.googleusercontent.com', client_secret: 'fake-secret', refresh_token: 'fake-refresh' };

function 판() {
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), '복원점검시험-'));
  const 쓰기 = (rel, 글) => { const f = path.join(집, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 글); return f; };
  const 칸 = (항목) => 점검({ 집, 꾸러미: 집, 시험: true }, () => ({ 됨: true, 글: '' })).find((r) => r.항목 === 항목);
  return { 집, 쓰기, 칸, 끝: () => fs.rmSync(집, { recursive: true, force: true }) };
}

test('전용오스유효: 없으면 null, 세 값이 다 찼을 때만 true, 깨지거나 비면 false', () => {
  const t = 판();
  try {
    assert.equal(전용오스유효(path.join(t.집, '없음', 'drive-oauth.json')), null);
    assert.equal(전용오스유효(t.쓰기('a.json', JSON.stringify({ ...좋음, email: 'x' }))), true);
    const 나쁨 = ['', '{깨짐', '[]', 'null', JSON.stringify({ ...좋음, refresh_token: '  ' }), JSON.stringify({ ...좋음, client_secret: 7 }),
      JSON.stringify({ client_id: 'a', client_secret: 'b' })];
    나쁨.forEach((글, i) => assert.equal(전용오스유효(t.쓰기(`b${i}.json`, 글)), false, 글));
    // 폴더 자리(읽기 실패)도 '없음'이 아니라 흠이다
    fs.mkdirSync(path.join(t.집, 'dir.json'));
    assert.equal(전용오스유효(path.join(t.집, 'dir.json')), false);
  } finally { t.끝(); }
});

test('77yuhbs: 깨진 drive-oauth.json은 .clasprc.json이 있어도 안 됨, 없을 때만 clasp로 본다', () => {
  const t = 판();
  try {
    assert.equal(t.칸('77yuhbs 드라이브 자격').상태, '안 됨');
    t.쓰기('.synk-drive-77yuhbs/.clasprc.json', '{}');
    assert.equal(t.칸('77yuhbs 드라이브 자격').상태, '됨');
    t.쓰기('.synk-drive-77yuhbs/drive-oauth.json', '{깨짐');
    const 칸 = t.칸('77yuhbs 드라이브 자격');
    assert.equal(칸.상태, '안 됨');
    assert.match(칸.내용, /깨짐/);
    t.쓰기('.synk-drive-77yuhbs/drive-oauth.json', JSON.stringify(좋음));
    assert.equal(t.칸('77yuhbs 드라이브 자격').상태, '됨');
    assert.ok(!JSON.stringify(t.칸('77yuhbs 드라이브 자격')).includes('fake-'));
  } finally { t.끝(); }
});

test('unmet23: clasp 칸은 그대로 두고, 전용 토큰이 있을 때만 드라이브 자격 칸이 생겨 깨지면 안 됨', () => {
  const t = 판();
  try {
    t.쓰기('.clasprc.json', '{}');
    assert.equal(t.칸('unmet23 clasp 자격').상태, '됨');
    assert.equal(t.칸('unmet23 드라이브 자격'), undefined);
    t.쓰기('.synk-drive-unmet23/drive-oauth.json', JSON.stringify({ ...좋음, client_id: '' }));
    assert.equal(t.칸('unmet23 드라이브 자격').상태, '안 됨');
    assert.equal(t.칸('unmet23 clasp 자격').상태, '됨');
    t.쓰기('.synk-drive-unmet23/drive-oauth.json', JSON.stringify(좋음));
    assert.equal(t.칸('unmet23 드라이브 자격').상태, '됨');
  } finally { t.끝(); }
});

test('끊긴 링크 drive-oauth.json도 없음이 아니라 안 됨이다', (c) => {
  const t = 판();
  try {
    fs.mkdirSync(path.join(t.집, '.synk-drive-77yuhbs'), { recursive: true });
    t.쓰기('.synk-drive-77yuhbs/.clasprc.json', '{}');
    try { fs.symlinkSync(path.join(t.집, '사라짐.json'), path.join(t.집, '.synk-drive-77yuhbs', 'drive-oauth.json'), 'file'); } catch (e) { c.skip(`링크를 만들 수 없다: ${e.code}`); return; }
    assert.equal(t.칸('77yuhbs 드라이브 자격').상태, '안 됨');
  } finally { t.끝(); }
});
