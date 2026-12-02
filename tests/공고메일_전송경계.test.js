'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { prepareNotice, dispatchNotice } = require('../tools/수집/공고메일.js');

function mail(subject, body) {
  return Buffer.from([
    'From: Private sender <private-sender@example.invalid>',
    'To: Private receiver <private-receiver@example.invalid>',
    'Message-ID: <private-id@example.invalid>',
    'Subject: =?UTF-8?B?' + Buffer.from(subject).toString('base64') + '?=',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '', Buffer.from(body).toString('base64'), '',
  ].join('\r\n'));
}

test('전송 함수는 허용한 공고 칸만 한 번 받는다', async () => {
  const raw = mail('2026 영상 공모전', [
    '주최: 모형영상재단',
    '접수기간: 2026. 11. 14. ~ 2026년 12월 30일',
    '신청 자격: 만 19세 이상',
    '제출물: 영상 한 편',
    'AI 활용: 허용',
    '사업 개요: 지역의 내일을 담는 영상',
    '개인 메모: DO-NOT-EXPORT',
  ].join('\n'));
  const calls = [];
  const result = await dispatchNotice(raw, (...args) => calls.push(args));
  assert.deepEqual(calls, [[{ kind: 'contest', title: '2026 영상 공모전', organizer: '모형영상재단',
    deadline: '2026-12-30', eligibility: '만 19세 이상', deliverables: '영상 한 편',
    aiPolicy: '허용', summary: '지역의 내일을 담는 영상' }]]);
  assert.deepEqual(result, { status: 'notice', notice: calls[0][0] });
  assert.deepEqual(result, prepareNotice(raw));
});

test('민감 값은 제목·주최·자격·제출물·개요 어느 칸에도 남지 않는다', async () => {
  const raw = mail('겨울 공모전 private.person＠example.invalid', [
    '주최: 모형재단 ０１０－６６６６－１１１１',
    '자격: 일반 시민 321-09-11222',
    '제출물: 영상과 기획서 4321 1234 5566 1122',
    '공모개요: 도시 풍경 사진 client_secret=short-example',
  ].join('\n'));
  const { notice } = prepareNotice(raw);
  assert.deepEqual(notice, { kind: 'contest', title: '겨울 공모전 [가림]', organizer: '모형재단 [가림]',
    eligibility: '일반 시민 [가림]', deliverables: '영상과 기획서 [가림]', summary: '도시 풍경 사진 [가림]' });
  const values = [
    '작품 접수 확인 코드: A-B-C',
    '작품 접수 Bearer x-test-only',
    '작품 접수 인증번호 42 01',
    '작품 접수 첨부 링크 /files/secret-a',
    '작품 접수 https://example.invalid/a/secret-token?code=123',
    '작품 접수 example.invalid/private/link',
    '작품 접수 ghp_demo12345',
    '작품 접수 ZY3xQp5y78Rs',
    '작품 접수 계좌번호 110-123-456789',
    '작품 접수 Azure API Key = Example Only',
  ];
  for (const value of values) {
    const result = prepareNotice(mail('작품 공모', '주최: 시험재단\n공모개요: ' + value));
    assert.match(result.notice.summary, /^작품 접수 (?:Azure )?\[가림\]$/);
  }
});

test('주소·수신자 이름·모호한 마감·서명이나 인용 이력의 항목은 제외한다', () => {
  const { notice } = prepareNotice(mail('지원사업 모집 공고', [
    '주관기관: 모형센터', '개요: 서울시 강남구 예시로 123-7', '대상: 예시이름님께 알립니다.',
    '신청 기간: 2026. 11. 20. ~ 12. 5.', '-- ', '제출물: 개인 서명에 붙은 항목',
  ].join('\n')));
  assert.deepEqual(notice, { kind: 'support', title: '지원사업 모집 공고', organizer: '모형센터' });
});

test('Gmail 단일 전달은 내부 원제목과 공고만 남긴다', () => {
  const body = [
    '개요: 전달자가 적은 개인 사정', '', '---------- Forwarded message ---------',
    'From: Sample Sender <private-forward@example.invalid>', 'Date: Sat, 21 Nov 2026 09:30:00 +0900',
    'Subject: 봄 영상 공모전', 'To: Receiver <private-receiver@example.invalid>', '',
    '주최: 공공영상재단', '응모자격: 일반 시민',
  ].join('\n');
  assert.deepEqual(prepareNotice(mail('Fwd: 공고 공유', body)).notice, {
    kind: 'contest', title: '봄 영상 공모전', organizer: '공공영상재단', eligibility: '일반 시민',
  });
});

test('Outlook 한국어 단일 전달은 내부 헤더의 연락 정보를 버린다', () => {
  const body = [
    '________________________________', '보낸 사람: Sample Sender <private-forward@example.invalid>',
    '보낸 날짜: 2026년 11월 21일 토요일', '받는 사람: private-receiver@example.invalid',
    '제목: 봄 창업 지원사업', '', '모집 대상: 예비 창업가',
  ].join('\n');
  assert.deepEqual(prepareNotice(mail('전달: 공고 공유', body)).notice,
    { kind: 'support', title: '봄 창업 지원사업', eligibility: '예비 창업가' });
});

test('회신과 다단 전달, 모호한 원제목, 사적 원제목은 모델을 부르지 않는다', async () => {
  for (const subject of ['Re: 영상 공모전', 'Fwd: Re: 공모전', 'Fwd: Fw: 지원사업 공고']) {
    const result = await dispatchNotice(mail(subject, '주최: 개인\n마감: 2026-11-12'), assert.fail);
    assert.equal(result.status, 'skipped');
  }
  for (const title of ['영수증: 공모전 참가', 'Re: 공모전', 'Fwd: 공모전', '일정 변경', '']) {
    const body = '-----Original Message-----\nFrom: name@example.invalid\nSubject: ' + title + '\n\n대상: 전 국민';
    assert.equal((await dispatchNotice(mail('Fwd: 공모전', body), assert.fail)).status, 'skipped');
  }
  const nested = 'From: name@example.invalid\nSubject: 공모전 안내\n\n대상: 일반\nFrom: other@example.invalid';
  assert.equal((await dispatchNotice(mail('Fwd: 공모전', nested), assert.fail)).status, 'skipped');
});

test('공고 단어가 들어간 인증·결제·개인 안내와 불명확한 평문은 전송을 막는다', async () => {
  for (const [subject, body] of [
    ['지원사업 안내', '신청자격: 개인\n결제가 완료되었습니다.'],
    ['공모전 로그인 코드', '주최: 나의 계정'],
    ['여행 일정', '개요: 누구나'],
    ['정기 공모전', '기타: 회원정보'],
    ['겨울 공모전', '공모개요: <a href="https://example.invalid/key">링크</a>'],
    ['겨울 공모전', '공모개요: =EB=B0=9C'],
  ]) assert.equal((await dispatchNotice(mail(subject, body), assert.fail)).status, 'skipped');
});
