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
    [{ 메모: 'x' }, /모르는 칸/],
    [{ accountKeys: [] }, /accountKeys/],
    [{ captionFor: [{ brand: 'lab', channel: 'instagram' }] }, /captionFor/],
  ]) {
    const r = 틀림(o);
    assert.equal(r.ok, false, JSON.stringify(o));
    assert.match(r.까닭, 까닭, JSON.stringify(o));
  }
  assert.match(낱말.읽기(파일(t, { version: 1, rows: [줄(), 줄()] })).까닭, /같은 id/);
});

test('자동화가 걸려 있는 동안만 계정 낱말이고, 끝줄은 켜짐 · 걸림 · 기한 안일 때만 낸다', () => {
  const 걸림 = 줄({ approvedOn: '2026-12-18', automationOn: '2026-12-18' });
  assert.deepEqual(낱말.계정낱말들([줄()], 'lab-instagram'), []);
  assert.deepEqual(낱말.계정낱말들([걸림], 'lab-instagram'), ['ТЕСТ']);
  assert.deepEqual(낱말.계정낱말들([걸림], 'lab-youtube'), []);
  assert.deepEqual(낱말.계정낱말들([{ ...걸림, automationOff: '2026-12-20' }], 'lab-instagram'), []);
  assert.deepEqual(낱말.계정낱말들([{ ...걸림, word: 'Т' }], 'lab-instagram'), [], '한 글자는 가리지 않는다');
  const 켜짐 = { ...걸림, captionOn: true, captionUntil: '2027-01-17' };
  assert.equal(낱말.끝줄낼수있나(켜짐, new Date('2027-01-17T14:59:59.999Z')), true);
  assert.equal(낱말.끝줄낼수있나(켜짐, new Date('2027-01-17T15:00:00Z')), false, '한국 날짜가 끝나면 끝');
  assert.equal(낱말.끝줄낼수있나({ ...켜짐, automationOff: '2026-12-20' }, new Date('2026-12-21T00:00:00Z')), false);
  assert.equal(낱말.끝줄낼수있나({ ...켜짐, captionOn: false }, new Date('2026-12-21T00:00:00Z')), false);
  assert.equal(낱말.끝줄낼수있나(켜짐, new Date('x')), false);
  assert.equal(낱말.판줄찾기([켜짐], { brand: 'lab', channel: 'instagram', lang: 'mn' }), 켜짐);
  assert.equal(낱말.판줄찾기([켜짐], { brand: 'lab', channel: 'facebook', lang: 'mn' }), null);
  assert.equal(낱말.판줄찾기([켜짐, { ...켜짐, id: 'L0002' }], { brand: 'lab', channel: 'instagram', lang: 'mn' }), null, '둘이면 고르지 않는다');
});
