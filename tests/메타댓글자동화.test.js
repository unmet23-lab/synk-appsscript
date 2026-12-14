'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 도구 = require('../tools/메타댓글자동화.js');

const 줄 = (o) => ({ enabled: true, account_id: 도구.유호빌드계정, opening_mode: 'resource', link_url: 'https://synk.im/prompts/', public_reply_text: 'DM으로 자료 보내 드렸어요 🙌', ...o });
const 줄들 = () => [
  줄({ routing_id: 21, keyword: '배경', title: '사진에서 배경만 지우는 자료', opening_message: '「배경」 고마워요!\nPDF: https://synk.im/prompts/pdf/a.pdf\n자동으로 보낸 메시지예요. 그만 받으려면 “중단”이라고 보내 주세요.' }),
  줄({ routing_id: 8, keyword: '세션', title: '세션 그대로', opening_message: '「세션」 고마워요! 아래 링크의 빠른 시작을 따라 하세요.', link_url: 'https://github.com/x/y' }),
  줄({ routing_id: 3, keyword: '매뉴얼', title: 'AI 직원 매뉴얼', opening_message: "이 메시지에 '매뉴얼'이라고 답장해 주세요.", link_url: 'https://synk.im/builds/manual/' }),
  줄({ routing_id: 13, keyword: '팔', title: '팔 없는 캐릭터', opening_message: '「팔」 https://synk.im/prompts/#arm' }),
  줄({ routing_id: 30, keyword: '사진', title: '사진', opening_message: '「사진」 https://synk.im/prompts/#p' }),
  줄({ routing_id: 31, keyword: '사진3D', title: '사진3D', opening_message: '「사진3D」 https://synk.im/prompts/#q' }),
  줄({ routing_id: 40, keyword: '다른계정', account_id: '1', opening_message: 'x' }),
  줄({ routing_id: 41, keyword: '꺼짐', enabled: false, opening_message: 'x' }),
];

test('12-15 — 켜진 @yuhobuilds 캠페인만, 「중단」 줄은 빼고 링크가 없으면 link_url을 붙이며, 옛 두 단계 문구는 한 번에 받는 글로 바꾼다', () => {
  const 안 = 도구.안만들기(줄들());
  assert.deepEqual(안.map((a) => a.D), ['D0021', 'D0008', 'D0003', 'D0013', 'D0030', 'D0031']);
  const 배경 = 안.find((a) => a.D === 'D0021');
  assert.doesNotMatch(배경.message, /중단/);
  assert.match(배경.message, /pdf\/a\.pdf\n\n자동으로 보낸 메시지예요\.$/);
  assert.equal(배경.name, 'D0021 배경 · 사진에서 배경만 지우는 자료');
  assert.match(안.find((a) => a.D === 'D0008').message, /https:\/\/github\.com\/x\/y/);
  const 매뉴얼 = 안.find((a) => a.D === 'D0003').message;
  assert.doesNotMatch(매뉴얼, /답장해 주세요/);
  assert.match(매뉴얼, /https:\/\/synk\.im\/builds\/manual\//);
});

test('12-15 — 게시물을 고를 수 없어 한 글자 키워드와 서로 품는 키워드는 보류한다', () => {
  const 안 = 도구.안만들기(줄들());
  const 보류 = Object.fromEntries(안.filter((a) => a.hold).map((a) => [a.D, a.hold]));
  assert.match(보류.D0013, /한 글자/);
  assert.match(보류.D0030, /사진3D/);
  assert.match(보류.D0031, /사진/);
  assert.equal(안.find((a) => a.D === 'D0021').hold, undefined);
});

test('12-15 — 장부에 같은 지문이면 이미, 지문이 다르면 문구 바뀜, 없으면 걸 것', () => {
  const 안 = 도구.안만들기(줄들());
  const 배경 = 안.find((a) => a.D === 'D0021');
  const 판 = 도구.나누기(안, { items: { D0021: { hash: 배경.hash }, D0008: { hash: 'old' } } });
  assert.deepEqual(판.이미.map((a) => a.D), ['D0021']);
  assert.deepEqual(판.바뀜.map((a) => a.D), ['D0008']);
  assert.deepEqual(판.걸것.map((a) => a.D), ['D0003']);
  assert.deepEqual(도구.나누기(안, { items: {} }, ['D0008']).걸것.map((a) => a.D), ['D0008']);
});

test('12-15 — 실행은 한 회차 최대 건만 걸고 장부에 적으며, 실패하면 그 회차를 멈춘다', async () => {
  const 장부 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ctm-')), '장부.json');
  const 부른 = [];
  const b = await 도구.실행({ write: true, rows: 줄들(), 장부, 최대: 2, 걸기: async (a) => { 부른.push(a.D); return { ok: true }; } });
  assert.deepEqual(b.걸음.map((x) => x.D), ['D0021', 'D0008']);
  assert.deepEqual(b.미룸, ['D0003']);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(장부, 'utf8')).items).sort(), ['D0008', 'D0021']);
  const b2 = await 도구.실행({ write: true, rows: 줄들(), 장부, 최대: 5, 걸기: async () => ({ ok: false, reason: '양식이 예상과 다르다' }) });
  assert.deepEqual([b2.걸음.length, b2.실패.map((x) => x.D), b2.이미.sort()], [0, ['D0003'], ['D0008', 'D0021']]);
  assert.match(도구.사람글(b2), /⚠ 실패 D0003 「매뉴얼」 — 양식이 예상과 다르다/);
  assert.match(도구.사람글(b2), /보류 D0013 「팔」/);
  const 미리 = await 도구.실행({ rows: 줄들(), 장부 });
  assert.deepEqual([미리.mode, 미리.걸것], ['미리보기', ['D0003']]);
});

test('12-15 — 인자와 ego 결과 줄 읽기', () => {
  assert.deepEqual(도구.인자(['--실행', '--D', 'D0021', '--최대', '3']), { write: true, 고른: ['D0021'], 최대: 3, json: false });
  assert.throws(() => 도구.인자(['--D', '21']), /D0021 꼴/);
  assert.deepEqual(도구.마지막json('잡음\n​{"D":"D0021","ok":true}\n'), { D: 'D0021', ok: true });
  assert.match(도구.이고스크립트({ D: 'D0021', name: 'x' }), /메타댓글자동화_화면\.mjs'\);\nawait 걸기\(\{"D":"D0021"/);
});

test('12-15 — 예약큐는 릴스 DM 등록 뒤에 한 회차 한 건만 3분 안에 걸고, 단계 한도 합은 회차 한도 118분 안쪽', () => {
  const 실행기 = fs.readFileSync(path.join(__dirname, '..', 'tools', '예약큐예약', 'run-hidden.py'), 'utf8');
  const 단계 = [...실행기.matchAll(/^\s*\("([^"]+)", (\d+), \[([^\]]*)\]/gm)].map((m) => ({ 이름: m[1], 분: Number(m[2]), 인자: m[3] }));
  const 이름들 = 단계.map((s) => s.이름);
  const 자리 = 이름들.indexOf('인스타 댓글 자료 DM 자동화');
  assert(자리 > 이름들.indexOf('릴스 댓글 DM 자동 연결'), '릴스 DM 등록(Talk 캠페인을 켜는 단계) 뒤에 둔다');
  assert.equal(단계[자리].분, 3);
  assert.match(단계[자리].인자, /"tools\/메타댓글자동화\.js", "--실행", "--최대", "1"/);
  assert(단계.reduce((합, s) => 합 + s.분, 0) <= 118);
  // 걸기 실패(2) · Talk 못 읽음(3)은 회차 오류가 아니라 점검으로 남긴다
  assert.match(실행기, /name == "인스타 댓글 자료 DM 자동화" and code in \(2, 3\)/);
});

test('12-15 — 끊긴 회차가 남긴 ego 공간은 profileId 없이 다시 잡는다', () => {
  const 화면 = fs.readFileSync(path.join(__dirname, '..', 'tools', 'lib', '메타댓글자동화_화면.mjs'), 'utf8');
  assert.match(화면, /already exists/);
  assert.match(화면, /taskSpace\('메타 댓글 자동화'\);/);
});
