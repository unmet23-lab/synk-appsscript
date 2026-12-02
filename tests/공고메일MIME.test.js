'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readMail, MAX_MAIL_BYTES } = require('../tools/수집/공고메일MIME.js');

function eml(type, body, extra = '') {
  return Buffer.from(`Subject: =?UTF-8?B?6rO166qo7KCE?=\r\nFrom: person@example.test\r\n` +
    `Content-Type: ${type}\r\n${extra}\r\n${body}`);
}

test('헤더 주소를 버리고 인라인 태그 사이의 글자를 그대로 잇는다', () => {
  const input = eml('text/html; charset=utf-8', '<!DOCTYPE html><head><title>내부 제목</title></head><body>' +
    '<p>주최: 푸른 &amp; 하늘 재단</p><div>지원대상: 초<span>등</span>학생</div>' +
    '<div hidden>숨긴 정보</div><blockquote>인용한 메일</blockquote>' +
    '<a href="https://example.test/private/file">공고 보기</a><script>비밀</script>');
  const parsed = readMail(input);
  assert.equal(parsed.subject, '공모전');
  assert.match(parsed.body, /주최: 푸른 & 하늘 재단/);
  assert.match(parsed.body, /지원대상: 초등학생/);
  assert.match(parsed.body, /공고 보기/);
  assert.doesNotMatch(JSON.stringify(parsed), /@|private|숨긴|인용한|내부|비밀/);
});

test('multipart/related에서 지정한 루트만 쓰고 alternative는 plain을 우선한다', () => {
  const input = eml('multipart/related; boundary="rel"; start="<entry>"', [
    '--rel', 'Content-Type: text/html', 'Content-ID: <preview>', '', '비공개 미리보기',
    '--rel', 'Content-Type: multipart/alternative; boundary="alts"', 'Content-ID: <entry>', '',
    '--alts', 'Content-Type: text/html; charset=utf-8', '', '<p>다른 버전</p>',
    '--alts', 'Content-Type: text/plain; charset=utf-8', '', '공개 본문',
    '--alts--', '--rel--', '',
  ].join('\r\n'));
  assert.equal(readMail(input).body, '공개 본문');
});

test('mixed에서 뒤에 붙은 파일이 이름 없는 텍스트여도 첫 본문만 읽는다', () => {
  const input = eml('multipart/mixed; boundary=X', [
    '--X', 'Content-Type: text/plain; charset=utf-8', '', '공개 본문',
    '--X', 'Content-Type: text/plain; charset=utf-8', '', '첨부 비공개',
    '--X', 'Content-Type: message/rfc822', '', 'Subject: confidential', '', 'forward',
    '--X--', '',
  ].join('\r\n'));
  assert.equal(readMail(input).body, '공개 본문');
});

test('손상되거나 모호한 MIME을 평문으로 복구하지 않는다', () => {
  const cases = [
    eml('text/plain', 'private', 'Subject: second\r\n'),
    eml('text/plain', 'private', 'Content-Type: text/html\r\n'),
    eml('text/plain', 'private', 'Content-Disposition: attachment\r\n'),
    eml('text/plain; name="attachment.txt"', 'private'),
    eml('text/plain; charset=x-unknown', 'private'),
    eml('text/plain', 'irreversible=XX', 'Content-Transfer-Encoding: quoted-printable\r\n'),
    eml('text/plain', 'YWJj*', 'Content-Transfer-Encoding: base64\r\n'),
    eml('multipart/mixed; boundary=missing', 'private'),
    eml('message/rfc822', 'Subject: private\r\n\r\ninner'),
    Buffer.concat([eml('text/plain; charset=euc-kr', ''), Buffer.from([0xff])]),
    Buffer.alloc(MAX_MAIL_BYTES + 1),
  ];
  for (const input of cases) assert.throws(() => readMail(input), { code: 'INVALID_MAIL' });
});
