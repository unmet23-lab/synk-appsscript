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

// ───────── 계정 낱말 줄(--L, 12-18 장 261214-MARKETING-mn-comment-dm-doors) ─────────

const 낱말줄 = (o = {}) => ({ id: 'L0001', accountKeys: ['lab-instagram', 'lab-facebook'], captionFor: [{ brand: 'lab', channel: 'instagram', lang: 'mn' }],
  word: 'ТЕСТ', lang: 'mn', link: 'https://synk.im/korean/topik-mock/#mn', dmText: 'Туршаарай.\nhttps://synk.im/korean/topik-mock/#mn', publicReply: 'Чатаа шалгаарай.',
  captionLine: 'Сэтгэгдлээр ТЕСТ гэж бичээрэй.', approvedOn: '2026-12-18', automationOn: null, automationOff: null, captionOn: false, captionUntil: null, ...o });
const 낱말읽기 = (...rows) => () => ({ ok: true, rows });
const 걸린낱말 = (o = {}) => { const r = 낱말줄({ automationOn: '2026-12-18', liveWord: 'ТЕСТ', ...o }); return { liveHash: require('../tools/lib/댓글DM계정낱말.js').등록지문(낱말줄()), ...r }; };
function 빈장부(t) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'meta-ctm-L-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  return path.join(폴더, '장부.json');
}

test('12-18 — --L이 없는 실행(예약 회차 포함)은 낱말 파일을 읽지 않고 L 줄을 걸지 않는다', async (t) => {
  const 장부 = 빈장부(t);
  const 부른 = [];
  const 읽기 = () => { throw new Error('낱말 파일을 읽으면 안 된다'); };
  const b = await 도구.실행({ write: true, rows: 줄들(), 장부, 최대: 20, 낱말읽기: 읽기, 걸기: async (a) => { 부른.push(a.D); return { ok: true }; } });
  assert(부른.length > 0 && 부른.every((D) => /^D\d{4}$/.test(D)), JSON.stringify(부른));
  assert(!JSON.stringify(b).includes('L0001'));
  const 실행기 = fs.readFileSync(path.join(__dirname, '..', 'tools', '예약큐예약', 'run-hidden.py'), 'utf8');
  assert.doesNotMatch(실행기, /메타댓글자동화\.js"[^\]]*"--L"/);
});

test('12-18 — 인자: --L은 L0001 꼴만 받고, --L이 없으면 인자 모양이 고치기 전과 같다', () => {
  assert.deepEqual(도구.인자(['--실행', '--D', 'D0021', '--최대', '3']), { write: true, 고른: ['D0021'], 최대: 3, json: false });
  assert.deepEqual(도구.인자(['--실행', '--L', 'L0001']), { write: true, 고른: [], 최대: 2, json: false, L고른: ['L0001'] });
  assert.throws(() => 도구.인자(['--L', 'D0001']), /L0001 꼴/);
});

test('12-18 카본 A5 · A6 — 같은 페이지의 계정열쇠가 빠진 줄은 걸지 않고, 건 뒤 문구가 바뀌면 건 날이 적혀 있어도 바뀜이다', async (t) => {
  const 장부 = 빈장부(t);
  const 미리 = (rows) => 도구.실행({ L고른: ['L0001'], 낱말읽기: 낱말읽기(...rows), 장부 });
  const 빠짐 = await 미리([낱말줄({ accountKeys: ['lab-instagram'] })]);
  assert.match(빠짐.실패[0].reason, /lab-facebook.*빠졌다/);
  assert.deepEqual([빠짐.걸것, 빠짐.이미], [[], []]);
  const 걸린 = 걸린낱말();
  fs.writeFileSync(장부, JSON.stringify({ items: { L0001: { hash: 'old' } } }));
  assert.deepEqual([(await 미리([걸린])).바뀜, (await 미리([걸린])).이미], [['L0001'], []]);
  // 같은 문구로 건 장부면 그대로 이미다.
  const 지금 = (await 도구.실행({ L고른: ['L0001'], 낱말읽기: 낱말읽기(낱말줄({ approvedOn: '2026-12-18' })), 장부: 빈장부(t), 걸기: async () => ({ ok: true }), write: true }));
  assert.deepEqual(지금.걸음.map((x) => x.D), ['L0001']);
});

test('12-18 아스트라 GA1 · GA3 · GA4 — 낱말을 고치면 바뀜, 보류된 줄도 문구가 바뀌면 바뀜, 이미 있던 자동화는 지문 없이 확인 필요다', async (t) => {
  // GA1: 건 뒤에 낱말을 고쳤으면 메타의 옛 낱말과 다르므로 이미가 아니라 바뀜이다.
  const 고친 = 걸린낱말({ word: 'ШАЛГАЛТ', captionLine: 'ШАЛГАЛТ гэж бич.' });
  const 미리고친 = await 도구.실행({ L고른: ['L0001'], 낱말읽기: 낱말읽기(고친), 장부: 빈장부(t) });
  assert.deepEqual([미리고친.바뀜, 미리고친.이미], [['L0001'], []]);
  // GA4: 다른 낱말과 겹쳐 보류된 줄도 장부의 지문과 다르면 바뀜으로 알리고 종료 코드에 들어간다.
  const 장부 = 빈장부(t);
  fs.writeFileSync(장부, JSON.stringify({ items: { L0001: { hash: 'old' } } }));
  const 겹침 = await 도구.실행({ L고른: ['L0001'], 낱말읽기: 낱말읽기(걸린낱말(), 낱말줄({ id: 'L0002', word: 'ТЕСТ2', captionLine: 'ТЕСТ2 гэж бич.' })), 장부 });
  assert.deepEqual([겹침.바뀜, 겹침.보류.map((x) => x.D)], [['L0001'], ['L0001']]);
  // GA3: 화면이 이미 있다고 한 자동화는 문구를 대조하지 못했으니 지문을 적지 않고 확인 필요다.
  const 새장부 = 빈장부(t);
  const 이미 = await 도구.실행({ write: true, L고른: ['L0001'], 낱말읽기: 낱말읽기(낱말줄()), 장부: 새장부, 걸기: async () => ({ ok: true, already: true }) });
  assert.deepEqual(이미.확인필요, ['L0001']);
  const 적힌 = JSON.parse(fs.readFileSync(새장부, 'utf8')).items.L0001;
  assert.equal(적힌.hash, null);
  assert.match(적힌.확인필요, /대조하지 못했다/);
  assert.match(도구.사람글(이미), /확인 필요 L0001/);
  const 다음 = await 도구.실행({ L고른: ['L0001'], 낱말읽기: 낱말읽기(낱말줄()), 장부: 새장부 });
  assert.deepEqual([다음.바뀜, 다음.걸것, 다음.이미], [['L0001'], [], []]);
});

test('12-18 카본 핵심 A5 · A6 — 같은 번호를 두 번 주어도 한 번만 걸고, 주입한 환경의 낱말 파일을 읽는다', async (t) => {
  const 받은 = [];
  const b = await 도구.실행({ write: true, L고른: ['L0001', 'L0001'], 낱말읽기: 낱말읽기(낱말줄()), 장부: 빈장부(t), 걸기: async (a) => { 받은.push(a.D); return { ok: true }; } });
  assert.deepEqual([받은, b.걸음.map((x) => x.D)], [['L0001'], ['L0001']]);
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'meta-ctm-words-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 낱말파일 = path.join(폴더, '낱말.json');
  fs.writeFileSync(낱말파일, JSON.stringify({ version: 1, rows: [낱말줄({ dmText: 'Туршаарай.\nhttps://synk.im/korean/topik-mock/#mn' })] }));
  const 미리 = await 도구.실행({ L고른: ['L0001'], 장부: 빈장부(t), env: { ...process.env, SYNK_ACCOUNT_WORDS_FILE: 낱말파일 } });
  assert.deepEqual(미리.걸것, ['L0001']);
  fs.writeFileSync(낱말파일, '{');
  await assert.rejects(도구.실행({ L고른: ['L0001'], 장부: 빈장부(t), env: { ...process.env, SYNK_ACCOUNT_WORDS_FILE: 낱말파일 } }), /계정 낱말 파일을 읽지 못했다/);
});

test('12-18 — 승인한 날이 있는 L 줄만 SYNK 페이지에 걸고, 걸린 줄 · 끈 줄 · 한 글자 · 서로 품는 낱말은 걸지 않는다', async (t) => {
  const 장부 = 빈장부(t);
  const 미리 = (rows, 고른 = ['L0001']) => 도구.실행({ L고른: 고른, 낱말읽기: 낱말읽기(...rows), 장부 });
  assert.deepEqual((await 미리([낱말줄({ approvedOn: null })])).보류.map((x) => x.까닭), ['승인한 날이 없다(유호님 승인을 장 기록에 적은 뒤 적는다)']);
  assert.deepEqual((await 미리([걸린낱말({ automationOff: '2026-12-19' })])).보류.map((x) => x.까닭), ['자동화를 끈 줄이다']);
  assert.match((await 미리([낱말줄({ word: 'Т', captionLine: 'Т гэж бич.' })])).보류[0].까닭, /한 글자/);
  const 품음 = await 미리([낱말줄(), 낱말줄({ id: 'L0002', word: 'тестийн', captionLine: 'тестийн гэж бич.' })]);
  assert.match(품음.보류[0].까닭, /L0002/);
  assert.deepEqual((await 미리([걸린낱말()])).이미, ['L0001']);
  // 12-18 아스트라 재검수 GA2: 낱말은 그대로 두고 DM만 고치면 등록 지문과 달라 바뀜이다.
  assert.deepEqual((await 미리([걸린낱말({ dmText: 'Өөр.\nhttps://synk.im/korean/topik-mock/#mn' })])).바뀜, ['L0001']);
  const 모름 = await 미리([낱말줄({ accountKeys: ['lab-instagram', 'lab-tiktok'] })]);
  assert.match(모름.실패[0].reason, /대응표에 없는 계정열쇠\(lab-tiktok\)/);
  assert.deepEqual((await 미리([낱말줄()], ['L0009'])).실패.map((x) => x.reason), ['계정 낱말 파일에 없는 번호다']);
  await assert.rejects(도구.실행({ L고른: ['L0001'], 고른: ['D0021'], 낱말읽기: 낱말읽기(낱말줄()), 장부 }), /같이 쓰지 않는다/);
  await assert.rejects(도구.실행({ L고른: ['L0001'], 낱말읽기: () => ({ ok: false, 까닭: 'JSON이 깨졌다' }), 장부 }), /계정 낱말 파일을 읽지 못했다/);

  const 받은 = [];
  const b = await 도구.실행({ write: true, L고른: ['L0001'], 낱말읽기: 낱말읽기(낱말줄()), 장부, 걸기: async (a) => { 받은.push(a); return { ok: true }; } });
  assert.deepEqual(b.걸음, [{ D: 'L0001', keyword: 'ТЕСТ', already: false, liveHash: require('../tools/lib/댓글DM계정낱말.js').등록지문(낱말줄()) }]);
  assert.match(도구.사람글(b), /liveHash [0-9a-f]{16}를 적는다/);
  assert.equal(받은[0].페이지, '1140051542527584');
  assert.equal(받은[0].message, 'Туршаарай.\nhttps://synk.im/korean/topik-mock/#mn');
  // 12-18 수신 시험: 메타 키워드는 대소문자를 가린다 — 낱말 그대로, 소문자, 첫 글자만 대문자를 함께 건다.
  assert.deepEqual(받은[0].keywords, ['ТЕСТ', 'тест', 'Тест']);
  assert.equal(JSON.parse(fs.readFileSync(장부, 'utf8')).items.L0001.페이지, '1140051542527584');
  assert.match(도구.이고스크립트(받은[0]), /"포트폴리오":"1057004986835568","페이지":"1140051542527584"/);
  // 대응표에 없는 계정열쇠가 있으면 아무것도 누르지 않고 실패로 끝난다(종료 2).
  const 안누름 = await 도구.실행({ write: true, L고른: ['L0001'], 낱말읽기: 낱말읽기(낱말줄({ accountKeys: ['x-account'] })), 장부: 빈장부(t), 걸기: async () => { throw new Error('누르면 안 된다'); } });
  assert.equal(안누름.실패.length, 1);
});

test('12-18 — @yuhobuilds 걸 안과 ego 스크립트는 고치기 전과 같다', () => {
  assert.equal(도구.이고스크립트({ D: 'D0021', name: 'x' }).split('\n')[1], 'await 걸기({"D":"D0021","name":"x","포트폴리오":"1057004986835568","페이지":"1534270013112464"});');
  const 안 = 도구.안만들기(줄들());
  assert(안.every((a) => !('페이지' in a) && !('포트폴리오' in a) && !('keywords' in a) && !a.실패 && !a.이미));
});

test('12-18 수신 시험 — 메타가 대소문자를 가려 L 줄은 낱말 꼴 셋을 함께 걸고, 꼴 하나만 건 옛 지문은 바뀜이다', async (t) => {
  const 낱말 = require('../tools/lib/댓글DM계정낱말.js');
  const 옛지문 = (r) => require('node:crypto').createHash('sha256').update(JSON.stringify([r.word, r.dmText, r.publicReply])).digest('hex').slice(0, 16);
  assert.notEqual(낱말.등록지문(낱말줄()), 옛지문(낱말줄()));
  // 지문은 꼴 셋을 모두 담는다(12-18 아스트라 GA2) — 한 꼴이라도 빠지면 값이 달라진다.
  const 꼴지문 = (꼴들, r) => require('node:crypto').createHash('sha256').update(JSON.stringify([꼴들, r.dmText, r.publicReply])).digest('hex').slice(0, 16);
  assert.equal(낱말.등록지문(낱말줄()), 꼴지문(['ТЕСТ', 'тест', 'Тест'], 낱말줄()));
  assert.notEqual(낱말.등록지문(낱말줄()), 꼴지문(['ТЕСТ'], 낱말줄()));
  const 미리 = (rows) => 도구.실행({ L고른: ['L0001'], 낱말읽기: 낱말읽기(...rows), 장부: 빈장부(t) });
  assert.deepEqual((await 미리([걸린낱말({ liveHash: 옛지문(낱말줄()) })])).바뀜, ['L0001']);
  assert.deepEqual((await 미리([걸린낱말()])).이미, ['L0001']);
  assert.deepEqual(도구.L안만들기([낱말줄()], ['L0001'])[0].keywords, ['ТЕСТ', 'тест', 'Тест']);
});

test('12-19 — 수정 화면에서 꼴을 더한 @yuhobuilds 번호는 장부의 꼴 목록을 지문에 담고, 꼴을 적지 않은 번호의 지문은 그대로다', async () => {
  const 지문 = (x) => require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16);
  const 줄들2 = () => [...줄들(), 줄({ routing_id: 10, keyword: 'PDF', title: 'PDF 자료', opening_message: '「PDF」 https://synk.im/prompts/#pdf' }), 줄({ routing_id: 22, keyword: '3D', title: '3D 자료', opening_message: '「3D」 https://synk.im/prompts/#3d' })];
  const 옛 = Object.fromEntries(도구.안만들기(줄들2()).map((a) => [a.D, a]));
  const PDF꼴 = ['PDF', 'pdf', 'Pdf'];
  const 장부 = { items: { D0010: { keywords: PDF꼴 }, D0022: {} } };
  const 새 = Object.fromEntries(도구.안만들기(줄들2(), 장부).map((a) => [a.D, a]));
  assert.deepEqual(새.D0010.keywords, PDF꼴);
  assert.equal(새.D0010.hash, 지문([PDF꼴, 옛.D0010.message, 옛.D0010.public_reply]));
  assert.notEqual(새.D0010.hash, 옛.D0010.hash);
  // 꼴을 적지 않은 번호(3D)와 다른 번호의 지문 · 꼴은 고치기 전과 같다
  for (const D of Object.keys(옛).filter((d) => d !== 'D0010')) assert.deepEqual(새[D], 옛[D]);
  // 꼴 목록이 키워드로 시작하지 않거나, 다른 낱말이 섞이거나, 겹치거나, 하나뿐이면 쓰지 않는다
  for (const 틀린 of [['pdf', 'PDF'], ['PDF', 'pdfs'], ['PDF', 'pdf', 'pdf'], ['PDF'], 'PDF', [null, 'PDF']]) {
    const a = 도구.안만들기(줄들2(), { items: { D0010: { keywords: 틀린 } } }).find((x) => x.D === 'D0010');
    assert.deepEqual([a.hash, 'keywords' in a], [옛.D0010.hash, false], JSON.stringify(틀린));
  }
  // 실행 미리보기: 장부에 꼴과 새 지문이 있으면 이미, 꼴만 적고 지문이 옛것이면 바뀜
  const 파일 = (items) => { const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ctm-')), '장부.json'); fs.writeFileSync(f, JSON.stringify({ items })); return f; };
  const 이미 = await 도구.실행({ rows: 줄들2(), 장부: 파일({ D0010: { keywords: PDF꼴, hash: 새.D0010.hash }, D0022: { hash: 옛.D0022.hash } }) });
  // 3D는 이 시험 줄의 「사진3D」와 서로 품어 보류로 가므로 이미에는 D0010만 선다
  assert.deepEqual([이미.이미, 이미.바뀜, 이미.보류.some((x) => x.D === 'D0022')], [['D0010'], [], true]);
  const 바뀜 = await 도구.실행({ rows: 줄들2(), 장부: 파일({ D0010: { keywords: PDF꼴, hash: 옛.D0010.hash } }) });
  assert.deepEqual(바뀜.바뀜, ['D0010']);
  // 겹침은 장부에 적힌 꼴 모두로 본다(12-19 아스트라 GA1): 메타는 대소문자를 가려 「PDF」만 건 동안은 「pdf자료」와 겹치지 않지만,
  // pdf · Pdf를 더하면 「pdf자료」 댓글에 두 자료가 나가므로 둘 다 보류다
  const 줄들3 = () => [...줄들2(), 줄({ routing_id: 30, keyword: 'pdf자료', title: 'pdf 자료', opening_message: '「pdf자료」 https://synk.im/prompts/#pdf2' })];
  const 홀로 = Object.fromEntries(도구.안만들기(줄들3()).map((a) => [a.D, a]));
  assert.deepEqual([홀로.D0010.hold, 홀로.D0030.hold], [undefined, undefined]);
  const 꼴더함 = Object.fromEntries(도구.안만들기(줄들3(), 장부).map((a) => [a.D, a]));
  assert.match(꼴더함.D0010.hold, /pdf자료/);
  assert.match(꼴더함.D0030.hold, /PDF/);
  // 대표 키워드가 같은 두 번호도 겹침이다 — 자기 자신은 번호로만 뺀다(12-19 아스트라 r2 GA1)
  const 같은키 = Object.fromEntries(도구.안만들기([...줄들2(), 줄({ routing_id: 31, keyword: 'PDF', title: 'PDF 둘째', opening_message: '「PDF」 https://synk.im/prompts/#pdf3' })]).map((a) => [a.D, a]));
  assert.match(같은키.D0010.hold, /PDF/);
  assert.match(같은키.D0031.hold, /PDF/);
  assert.equal(Object.fromEntries(도구.안만들기(줄들2()).map((a) => [a.D, a])).D0010.hold, undefined, '혼자인 PDF는 자기 자신과 겹치지 않는다');
});

test('12-18 아스트라 GA3 — 화면은 L 줄의 꼴마다 칩을 치고, 캠페인 줄(D)에는 keyword 하나만 친다', async () => {
  const { 키워드칩치기 } = await import(require('node:url').pathToFileURL(path.join(__dirname, '..', 'tools', 'lib', '메타댓글자동화_화면.mjs')).href);
  const 가짜 = () => { const 친 = []; return { 친, click: async (s) => 친.push(['click', s]), waitForTimeout: async () => {}, keyboard: { type: async (k) => 친.push(['type', k]), press: async (k) => 친.push(['press', k]) } }; };
  // 칩마다 키워드 칸을 먼저 누르고 친 뒤 Enter — 누르기를 빼거나 순서를 바꾸면 깨진다(12-18 아스트라 GA1).
  const 칩 = (k) => [['click', 'loc=css:input[data-ctm="kw"]'], ['type', k], ['press', 'Enter']];
  const L = 가짜();
  assert.deepEqual(await 키워드칩치기(L, 도구.L안만들기([낱말줄()], ['L0001'])[0]), ['ТЕСТ', 'тест', 'Тест']);
  assert.deepEqual(L.친, [...칩('ТЕСТ'), ...칩('тест'), ...칩('Тест')]);
  const D = 가짜();
  assert.deepEqual(await 키워드칩치기(D, { D: 'D0010', keyword: 'PDF' }), ['PDF']);
  assert.deepEqual(D.친, 칩('PDF'));
});
