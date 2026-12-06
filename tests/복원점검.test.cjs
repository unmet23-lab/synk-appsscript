'use strict';
// node --test tests/복원점검.test.cjs — 복원점검의 전용 드라이브 토큰(drive-oauth.json) 판정. 값은 모두 시험용 가짜다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { 점검, 표, 전용오스유효 } = require('../tools/복원/복원점검.cjs');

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
    assert.equal(t.칸('77yuhbs 드라이브 자격').내용, '공용 clasp(한도 주의)');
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
    assert.equal(t.칸('unmet23 clasp 자격').내용, '공용 clasp(한도 주의)');
    assert.equal(t.칸('unmet23 드라이브 자격'), undefined);
    t.쓰기('.synk-drive-unmet23/drive-oauth.json', JSON.stringify({ ...좋음, client_id: '' }));
    assert.equal(t.칸('unmet23 드라이브 자격').상태, '안 됨');
    assert.equal(t.칸('unmet23 clasp 자격').상태, '됨');
    assert.equal(t.칸('unmet23 clasp 자격').내용, '');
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

test('두 계정 모두 만료 시각과 24시간 경계에서 경고하고 비밀값을 표에 싣지 않는다', (c) => {
  const t = 판();
  c.after(t.끝);
  const obtainedAt = '2026-12-01T09:00:00+09:00';
  const 하루 = 86400;
  c.mock.method(Date, 'now', () => Date.parse(obtainedAt) + 하루 * 1000);
  const 경우 = [
    [하루 - 1, '안 됨', /만료/], [하루, '안 됨', /만료/],
    [하루 + 1, '참고', /24시간/], [String(2 * 하루), '참고', /24시간/],
    [2 * 하루 + 1, '됨', /^전용 토큰$/], [null, '됨', /^전용 토큰$/],
    ['invalid', '참고', /만료 시각을 확인할 수 없음/],
  ];
  for (const 계정 of ['77yuhbs', 'unmet23']) {
    for (const [refreshTokenExpiresIn, 상태, 메모] of 경우) {
      t.쓰기(`.synk-drive-${계정}/drive-oauth.json`, JSON.stringify({ ...좋음, obtainedAt, refreshTokenExpiresIn }));
      const 줄 = t.칸(계정 + ' 드라이브 자격');
      assert.equal(줄.상태, 상태);
      assert.match(줄.내용, 메모);
      const 출력 = 표([줄]);
      if (상태 !== '됨') assert.match(출력, /경고/);
      assert.doesNotMatch(출력 + JSON.stringify(줄), /fake-secret|fake-refresh/);
    }
  }
});
