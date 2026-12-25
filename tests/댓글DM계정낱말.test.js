'use strict';
// 계정 낱말 파일(docs/마케팅/댓글DM_계정낱말.json) 읽기 — 12-18 장 261214-MARKETING-mn-comment-dm-doors.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 낱말 = require('../tools/lib/댓글DM계정낱말.js');

const 링크 = 'https://synk.im/korean/topik-mock/#mn';
const 줄 = (o = {}) => ({ id: 'L0001', accountKeys: ['lab-instagram', 'lab-facebook'], captionFor: [{ brand: 'lab', channel: 'instagram', lang: 'mn' }],
  word: 'ТЕСТ', lang: 'mn', link: 링크, dmText: 'Туршаарай.\n' + 링크, publicReply: 'Чатаа шалгаарай.', captionLine: 'Сэтгэгдлээр ТЕСТ гэж бичээрэй.',
  approvedOn: null, automationOn: null, automationOff: null, captionOn: false, captionUntil: null, ...o });

function 파일(t, 내용) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'account-words-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const f = path.join(폴더, 'words.json');
  fs.writeFileSync(f, typeof 내용 === 'string' ? 내용 : JSON.stringify(내용));
  return f;
}

test('저장소의 정본 파일은 읽히고, 몽골어 DM은 끝 줄과 링크까지 120자 아래, 한국어가 없고 링크는 쿼리 없는 하나다', () => {
  const r = 낱말.읽기(낱말.기본파일);
  assert.equal(r.ok, true, r.까닭);
  const L = r.rows.find((x) => x.id === 'L0001');
  assert.equal(L.link, 링크);
  assert([...L.dmText].length < 120);
  assert.deepEqual(L.dmText.match(/https?:\/\/\S+/g), [링크]);
  assert.doesNotMatch(L.dmText + L.publicReply + L.captionLine, /[가-힣]/);
  assert.match(L.captionLine, /ТЕСТ/);
  assert.doesNotMatch(L.captionLine, /https?:|synk\.im/);
  assert([...L.word].length >= 2 && /^[Ѐ-ӿ]+$/.test(L.word), '키릴 두 글자 이상');
});

test('틀린 줄은 { ok: false }와 까닭이다', (t) => {
  const 틀림 = (o) => 낱말.읽기(파일(t, { version: 1, rows: [줄(o)] }));
  assert.equal(낱말.읽기(파일(t, '{')).까닭, 'JSON이 깨졌다');
  assert.equal(낱말.읽기(path.join(os.tmpdir(), '없는-낱말-파일.json')).까닭, '파일 없음');
  assert.equal(낱말.읽기(파일(t, { version: 2, rows: [] })).ok, false);
  for (const [o, 까닭] of [
    [{ id: 'D0001' }, /L0001 꼴/],
    [{ link: 링크.replace('#mn', '?a=1#mn'), dmText: 'x ' + 링크.replace('#mn', '?a=1#mn') }, /쿼리 없는/],
    [{ link: 'https://example.org/#mn', dmText: 'x https://example.org/#mn' }, /쿼리 없는/],
    [{ dmText: 'Т'.repeat(120) + 링크 }, /120자 아래가 아니다/],
    [{ dmText: '두 링크 ' + 링크 + ' ' + 링크 }, /link 하나만/],
    [{ dmText: 'Туршаарай.' }, /link 하나만/],
    [{ dmText: '무료예요 ' + 링크 }, /한국어가 섞였다/],
    [{ publicReply: 'Чат https://synk.im/' }, /publicReply/],
    [{ captionLine: 'Сэтгэгдлээр ТЕСТ https://synk.im/' }, /주소 없는 한 줄/],
    [{ captionLine: 'Сэтгэгдлээр бичээрэй.' }, /낱말이 든/],
    [{ captionLine: 'ТЕСТ\nгэж' }, /한 줄/],
    // 12-18 카본 A3 · A4: 끝줄 앞뒤 빈칸은 다음 원고에서 옛 끝줄을 못 알아보게 하고, 빈칸 든 낱말은 메타 칩 하나가 되지 않는다.
    [{ captionLine: ' Сэтгэгдлээр ТЕСТ гэж бичээрэй.' }, /한 줄/],
    [{ captionLine: 'Сэтгэгдлээр ТЕСТ гэж бичээрэй. ' }, /한 줄/],
    [{ word: 'TOPIK ТЕСТ', captionLine: 'Сэтгэгдлээр TOPIK ТЕСТ гэж бичээрэй.' }, /word가 틀렸다/],
    // 12-18 카본 핵심 A3: 서버 거르기의 정규화 뒤에도 두 글자 이상 같은 낱말로 남아야 한다.
    [{ word: 'Т\u200B', captionLine: 'Сэтгэгдлээр Т\u200B гэж бичээрэй.' }, /word가 틀렸다/],
    [{ word: 'e\u0301', captionLine: 'Сэтгэгдлээр e\u0301 гэж бичээрэй.' }, /word가 틀렸다/],
    [{ word: 'Т!', captionLine: 'Сэтгэгдлээр Т! гэж бичээрэй.' }, /word가 틀렸다/],
    [{ word: 'ＴＥＳＴ', captionLine: 'Сэтгэгдлээр ＴＥＳＴ гэж бичээрэй.' }, /word가 틀렸다/],
    [{ approvedOn: '2026-13-01' }, /YYYY-MM-DD/],
    [{ captionOn: 'yes' }, /true나 false/],
    [{ automationOn: '2026-12-18' }, /승인한 날 없이/],
    [{ approvedOn: '2026-12-18', automationOff: '2026-12-19' }, /건 날 없이 끈 날/],
    [{ approvedOn: '2026-12-18', automationOn: '2026-12-18', captionOn: true }, /끝줄 끝나는 날/],
    [{ approvedOn: '2026-12-18', captionOn: true, captionUntil: '2027-01-17' }, /자동화 건 날/],
    // 12-18 아스트라 GA1: 건 날에는 메타에 등록한 낱말을 함께 적는다.
    [{ approvedOn: '2026-12-18', automationOn: '2026-12-18' }, /liveWord/],
    [{ approvedOn: '2026-12-18', liveWord: 'ТЕСТ' }, /liveWord/],
    [{ approvedOn: '2026-12-18', automationOn: '2026-12-18', liveWord: 'Т', liveHash: 'a'.repeat(16) }, /liveWord가 틀렸다/],
    [{ approvedOn: '2026-12-18', automationOn: '2026-12-18', liveWord: 'ТЕСТ' }, /liveHash/],
    [{ approvedOn: '2026-12-18', automationOn: '2026-12-18', liveWord: 'ТЕСТ', liveHash: 'XYZ' }, /16자리 지문/],
    // 12-18 아스트라 재검수 GA1: 스킴은 빈칸까지 한 토큰이고, IP 주소도 주소다.
    [{ dmText: 'Туршаарай.\nhttps://' + 링크 }, /link 하나만/],
    [{ dmText: 'Туршаарай.\n' + 링크 + '\nhttps://1.1.1.1/' }, /link 하나만/],
    [{ dmText: 'Туршаарай.\n' + 링크 + '\n1.1.1.1/a' }, /link 하나만/],
    [{ publicReply: 'Чат 10.0.0.1 үз.' }, /publicReply/],
    // 12-18 아스트라 GA5: 대문자 스킴과 스킴 없는 도메인도 주소다.
    [{ dmText: 'Туршаарай.\n' + 링크 + '\nHTTPS://example.org/' }, /link 하나만/],
    [{ dmText: 'Туршаарай.\n' + 링크 + '\nexample.org/a' }, /link 하나만/],
    [{ publicReply: 'Чатаа шалгаарай synk.im/korean/topik-mock/' }, /publicReply/],
    [{ publicReply: 'Чат HTTPS://synk.im/' }, /publicReply/],
    [{ captionLine: 'Сэтгэгдлээр ТЕСТ гэж бичээд example.org үз.' }, /주소 없는 한 줄/],
    // 12-18 아스트라 GA8: 날짜는 차례대로만 선다.
    [{ approvedOn: '2026-12-18', automationOn: '2026-12-17', liveWord: 'ТЕСТ', liveHash: 'a'.repeat(16) }, /승인한 날보다 앞/],
    [{ approvedOn: '2026-12-18', automationOn: '2026-12-19', automationOff: '2026-12-18', liveWord: 'ТЕСТ', liveHash: 'a'.repeat(16) }, /끈 날이 건 날보다 앞/],
    [{ approvedOn: '2026-12-18', automationOn: '2026-12-19', liveWord: 'ТЕСТ', liveHash: 'a'.repeat(16), captionOn: true, captionUntil: '2026-12-18' }, /끝줄 끝나는 날이 자동화 건 날보다 앞/],
    [{ 메모: 'x' }, /모르는 칸/],
    // 12-19: 셈 기록을 적을 장 id는 판 id 꼴만 받는다(tools/댓글낱말점검.mjs).
    [{ originCard: 'docs/오리진/판/x.md' }, /originCard/],
    [{ originCard: 261214 }, /originCard/],
    [{ originCard: '' }, /originCard/],
    [{ retiredCaptionLines: 'x' }, /retiredCaptionLines/],
    [{ retiredCaptionLines: ['Сэтгэгдлээр ТЕСТ гэж бичээрэй.'] }, /retiredCaptionLines/],
    [{ retiredCaptionLines: [' Хуучин.'] }, /retiredCaptionLines/],
    // 12-18 아스트라 넷째 판 GA1: 끝줄을 켤 때 낸 끝줄을 고정하고, 문구를 바꾸면 옛 문구가 물린 목록에 있어야 한다.
    [{ approvedOn: '2026-12-18', automationOn: '2026-12-18', liveWord: 'ТЕСТ', liveHash: 'a'.repeat(16), captionOn: true, captionUntil: '2027-01-17' }, /liveCaptionLine/],
    [{ liveCaptionLine: 'Сэтгэгдлээр ТЕСТ гэж бичээрэй.' }, /건 날과 낸 끝줄\(liveCaptionLine\)은 함께/],
    // 12-18 아스트라 다섯째 판: 자동화를 걸면 끝줄을 켜기 전에도 낸 끝줄을 함께 고정하고, 끈 뒤에도 지우지 않는다.
    [{ approvedOn: '2026-12-18', automationOn: '2026-12-18', liveWord: 'ТЕСТ', liveHash: 'a'.repeat(16) }, /건 날과 낸 끝줄\(liveCaptionLine\)은 함께/],
    [{ approvedOn: '2026-12-18', automationOn: '2026-12-18', automationOff: '2026-12-19', liveWord: 'ТЕСТ', liveHash: 'a'.repeat(16) }, /건 날과 낸 끝줄\(liveCaptionLine\)은 함께/],
    [{ approvedOn: '2026-12-18', automationOn: '2026-12-18', liveWord: 'ТЕСТ', liveHash: 'a'.repeat(16), captionLine: 'ТЕСТ гэж бичвэл холбоос ирнэ.', liveCaptionLine: 'Сэтгэгдлээр ТЕСТ гэж бичээрэй.' }, /retiredCaptionLines에 옮겨/],
    [{ accountKeys: [] }, /accountKeys/],
    [{ captionFor: [{ brand: 'lab', channel: 'instagram' }] }, /captionFor/],
  ]) {
    const r = 틀림(o);
    assert.equal(r.ok, false, JSON.stringify(o));
    assert.match(r.까닭, 까닭, JSON.stringify(o));
  }
  assert.match(낱말.읽기(파일(t, { version: 1, rows: [줄(), 줄()] })).까닭, /같은 id/);
  assert.equal(낱말.읽기(파일(t, { version: 1, rows: [줄({ originCard: '261214-MARKETING-mn-comment-dm-doors' })] })).ok, true);
  // 옮겨 두면 읽힌다. 틀린 파일에서도 이 판의 끝줄 후보는 느슨하게 모인다.
  const 옮김 = { approvedOn: '2026-12-18', automationOn: '2026-12-18', liveWord: 'ТЕСТ', liveHash: 'a'.repeat(16), captionLine: 'ТЕСТ гэж бичвэл холбоос ирнэ.', liveCaptionLine: 'Сэтгэгдлээр ТЕСТ гэж бичээрэй.' };
  assert.equal(낱말.읽기(파일(t, { version: 1, rows: [줄({ ...옮김, retiredCaptionLines: ['Сэтгэгдлээр ТЕСТ гэж бичээрэй.'] })] })).ok, true);
  const 틀린 = 파일(t, { version: 1, rows: [줄(옮김)] });
  const 판 = { brand: 'lab', channel: 'instagram', lang: 'mn' };
  assert.deepEqual(낱말.판끝줄후보(틀린, 판), { 줄들: ['ТЕСТ гэж бичвэл холбоос ирнэ.', 'Сэтгэгдлээр ТЕСТ гэж бичээрэй.'], 기록없음: false });
  assert.deepEqual(낱말.판끝줄후보(틀린, { ...판, channel: 'youtube' }), { 줄들: [], 기록없음: false });
  assert.deepEqual(낱말.판끝줄후보(파일(t, '{'), 판), { 줄들: [], 기록없음: false });
  const { liveCaptionLine: _l, ...기록지움 } = 옮김;
  assert.deepEqual(낱말.판끝줄후보(파일(t, { version: 1, rows: [줄({ ...기록지움, automationOff: '2026-12-19' })] }), 판), { 줄들: ['ТЕСТ гэж бичвэл холбоос ирнэ.'], 기록없음: true });
});

test('자동화가 걸려 있는 동안만 계정 낱말이고, 끝줄은 켜짐 · 걸림 · 기한 안일 때만 낸다', () => {
  const 걸림 = 줄({ approvedOn: '2026-12-18', automationOn: '2026-12-18', liveWord: 'ТЕСТ', liveHash: 낱말.등록지문(줄()) });
  assert.deepEqual(낱말.계정낱말들([줄()], 'lab-instagram'), []);
  assert.deepEqual(낱말.계정낱말들([걸림], 'lab-instagram'), ['ТЕСТ']);
  assert.deepEqual(낱말.계정낱말들([걸림], 'lab-youtube'), []);
  assert.deepEqual(낱말.계정낱말들([{ ...걸림, automationOff: '2026-12-20' }], 'lab-instagram'), []);
  assert.deepEqual(낱말.계정낱말들([{ ...걸림, word: 'Т', liveWord: 'Т' }], 'lab-instagram'), [], '한 글자는 가리지 않는다');
  // 12-18 아스트라 GA1: 건 뒤에 word를 고쳐도 서버는 메타에 등록한 낱말로 거르고, 끝줄은 다시 걸 때까지 내지 않는다.
  const 고친 = { ...걸림, word: 'ШАЛГАЛТ', captionLine: 'Сэтгэгдлээр ШАЛГАЛТ гэж бичээрэй.', captionOn: true, captionUntil: '2027-01-17' };
  assert.deepEqual(낱말.계정낱말들([고친], 'lab-instagram'), ['ТЕСТ']);
  assert.equal(낱말.끝줄낼수있나(고친, new Date('2026-12-21T00:00:00Z')), false);
  assert.equal(낱말.끝줄낼수있나({ ...고친, liveWord: 'ШАЛГАЛТ' }, new Date('2026-12-21T00:00:00Z')), false, '지문은 옛 낱말의 것');
  assert.equal(낱말.끝줄낼수있나({ ...고친, liveWord: 'ШАЛГАЛТ', liveHash: 낱말.등록지문(고친) }, new Date('2026-12-21T00:00:00Z')), false, '낸 끝줄은 옛 문구');
  assert.equal(낱말.끝줄낼수있나({ ...고친, liveWord: 'ШАЛГАЛТ', liveHash: 낱말.등록지문(고친), liveCaptionLine: 고친.captionLine }, new Date('2026-12-21T00:00:00Z')), true);
  // 12-18 아스트라 재검수 GA2: 낱말과 링크는 그대로 두고 DM이나 공개 답글만 고쳐도 다시 걸고 확인하기 전에는 끝줄을 내지 않는다.
  const 켜둔 = { ...걸림, captionOn: true, captionUntil: '2027-01-17', liveCaptionLine: 걸림.captionLine };
  // 12-18 아스트라 넷째 판 GA1: 끝줄 문구만 바꿔도 낸 끝줄을 다시 고정하기 전에는 내지 않는다.
  assert.equal(낱말.끝줄낼수있나({ ...켜둔, captionLine: 'ТЕСТ гэж бич.', retiredCaptionLines: [켜둔.captionLine] }, new Date('2026-12-21T00:00:00Z')), false);
  assert.equal(낱말.끝줄낼수있나(켜둔, new Date('2026-12-21T00:00:00Z')), true);
  assert.equal(낱말.끝줄낼수있나({ ...켜둔, dmText: 켜둔.dmText + '\nХариу.' }, new Date('2026-12-21T00:00:00Z')), false);
  assert.equal(낱말.끝줄낼수있나({ ...켜둔, publicReply: 'Өөр.' }, new Date('2026-12-21T00:00:00Z')), false);
  const 켜짐 = { ...걸림, captionOn: true, captionUntil: '2027-01-17', liveCaptionLine: 걸림.captionLine };
  assert.equal(낱말.끝줄낼수있나(켜짐, new Date('2027-01-17T14:59:59.999Z')), true);
  assert.equal(낱말.끝줄낼수있나(켜짐, new Date('2027-01-17T15:00:00Z')), false, '한국 날짜가 끝나면 끝');
  assert.equal(낱말.끝줄낼수있나({ ...켜짐, automationOff: '2026-12-20' }, new Date('2026-12-21T00:00:00Z')), false);
  assert.equal(낱말.끝줄낼수있나({ ...켜짐, captionOn: false }, new Date('2026-12-21T00:00:00Z')), false);
  assert.equal(낱말.끝줄낼수있나(켜짐, new Date('x')), false);
  // 12-18 아스트라 GA8: 자동화를 건 한국 날짜보다 앞선 게시 시각에는 끝줄을 내지 않는다.
  assert.equal(낱말.끝줄낼수있나(켜짐, new Date('2026-12-17T14:59:59.999Z')), false);
  assert.equal(낱말.끝줄낼수있나(켜짐, new Date('2026-12-17T15:00:00Z')), true);
  assert.equal(낱말.판줄찾기([켜짐], { brand: 'lab', channel: 'instagram', lang: 'mn' }), 켜짐);
  assert.equal(낱말.판줄찾기([켜짐], { brand: 'lab', channel: 'facebook', lang: 'mn' }), null);
  assert.equal(낱말.판줄찾기([켜짐, { ...켜짐, id: 'L0002' }], { brand: 'lab', channel: 'instagram', lang: 'mn' }), null, '둘이면 고르지 않는다');
});

test('메타낱말들 — 낱말 그대로가 맨 앞이고 소문자 · 첫 글자만 대문자 · 대문자를 겹침 없이 낸다(메타 키워드는 대소문자를 가린다, 12-18 수신 시험)', () => {
  assert.deepEqual(낱말.메타낱말들('ТЕСТ'), ['ТЕСТ', 'тест', 'Тест']);
  assert.deepEqual(낱말.메타낱말들('тест'), ['тест', 'Тест', 'ТЕСТ']);
  assert.deepEqual(낱말.메타낱말들('Өдөр'), ['Өдөр', 'өдөр', 'ӨДӨР']);
  assert.deepEqual(낱말.메타낱말들('세션'), ['세션']);
  assert.ok(낱말.메타낱말들('ТЕСТ').length <= 10, '메타 키워드 상한 10개');
  // 꼴들은 서버 거르기(낱말꼴)에서 모두 같은 낱말이다 — 서버가 DM 몫으로 비우는 댓글과 메타가 DM을 보내는 댓글이 같다.
  assert.equal(new Set(낱말.메타낱말들('ТЕСТ').map(낱말.낱말꼴)).size, 1);
  // 지문은 꼴 셋을 모두 담는다: 낱말만 같고 꼴이 다르게 걸린 옛 등록과 구별된다(12-18 아스트라 GA2).
  const 꼴지문 = (꼴들, r) => require('node:crypto').createHash('sha256').update(JSON.stringify([꼴들, r.dmText, r.publicReply])).digest('hex').slice(0, 16);
  assert.equal(낱말.등록지문(줄()), 꼴지문(['ТЕСТ', 'тест', 'Тест'], 줄()));
  for (const 빠진 of [['ТЕСТ'], ['ТЕСТ', 'тест'], ['ТЕСТ', 'Тест']]) assert.notEqual(낱말.등록지문(줄()), 꼴지문(빠진, 줄()));
  assert.equal(낱말.등록지문(줄()), 낱말.등록지문({ ...줄(), captionLine: '다른 끝줄' }), '끝줄은 지문에 들지 않는다');
});

test('12-25 파일 맨 위에 잘못 적은 칸은 거부하되 걸린 줄은 돌려주고, 같은 페이지의 계정이 빠지면 끝줄은 내지 않고 낱말은 계속 걸린 것으로 본다', (t) => {
  const 걸림 = 줄({ approvedOn: '2026-12-18', automationOn: '2026-12-18', liveWord: 'ТЕСТ', liveCaptionLine: 줄().captionLine, captionOn: true, captionUntil: '2027-01-17' });
  걸림.liveHash = 낱말.등록지문(걸림);
  const r = 낱말.읽기(파일(t, { version: 1, captionOn: false, rows: [걸림] }));
  assert.equal(r.ok, false);
  assert.match(r.까닭, /맨 위에 모르는 칸\(captionOn\)/);
  assert.deepEqual(r.걸린줄, [걸림]);
  // 끄기 설정을 줄에서 떼어 맨 위로 옮겼거나, 덜 채운 새 줄이 함께 있거나, version이 틀려도 걸린 낱말은 안다. 끈 줄과 낱말을 모르는 줄은 빼고 돌려준다.
  const { captionOn, ...옮김 } = 걸림;
  for (const 원 of [{ version: 1, captionOn: false, rows: [옮김] }, { version: 1, rows: [옮김, { id: 'L0002', word: '' }, null] }, { version: 2, rows: [옮김] },
    { version: 1, rows: [옮김, { ...걸림, id: 'L0002', automationOff: '2026-12-20' }, { ...걸림, id: 'L0003', liveWord: null }] }]) {
    const x = 낱말.읽기(파일(t, 원));
    assert.deepEqual([x.ok, x.걸린줄], [false, [옮김]], JSON.stringify(원).slice(0, 80));
  }
  // 공개 답글에 낱말이 들면 그 글이 다시 DM을 부르는 말이 된다.
  for (const publicReply of ['Тест явууллаа.', '«ТЕСТ» шалгаарай.']) assert.match(낱말.읽기(파일(t, { version: 1, rows: [{ ...걸림, publicReply }] })).까닭, /DM을 부르는 낱말/);
  // 계정 목록에 빈 값이 섞여도 남은 계정의 낱말은 안다.
  const 섞임 = 낱말.읽기(파일(t, { version: 1, rows: [{ ...걸림, accountKeys: [null, ...걸림.accountKeys, ''] }] }));
  assert.deepEqual([섞임.ok, 섞임.걸린줄], [false, [걸림]]);
  const 때 = new Date('2026-12-21T00:00:00Z');
  assert.equal(낱말.끝줄낼수있나(걸림, 때), true);
  for (const 남은 of ['lab-instagram', 'lab-facebook']) {
    const 빠짐 = { ...걸림, accountKeys: [남은] };
    assert.equal(낱말.끝줄낼수있나(빠짐, 때), false, 남은);
    for (const k of ['lab-instagram', 'lab-facebook']) assert.deepEqual(낱말.계정낱말들([빠짐], k), ['ТЕСТ'], `${남은}만 적힌 줄의 ${k}`);
    assert.deepEqual(낱말.계정낱말들([빠짐], 'lab-youtube'), []);
  }
});
