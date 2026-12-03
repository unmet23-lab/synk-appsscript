'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { dispatchNotice } = require('../tools/수집/공고메일.js');

async function receive(subject, field) {
  const raw = Buffer.from('Subject: =?UTF-8?B?' + Buffer.from(subject).toString('base64') +
    '?=\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n주최: 예시재단\r\n' + field);
  const calls = [];
  await dispatchNotice(raw, notice => calls.push(notice));
  return calls;
}

test('결제 안내문을 주제로 한 공모 제목과 개인의 결제 수단 안내를 구별한다', async () => {
  for (const title of ['결제 수단 등록 안내문 디자인 공모전', '결제 수단 변경 안내 개선 아이디어 공모전',
    '결제 수단 등록 안내문을 개선하는 아이디어 공모전', '결제 수단 변경 안내 개선 방안 공모전',
    '전자결제 수단 등록 안내문 UX 디자인 경진대회', '결제 수단 등록 안내문 개선 제안 공모전',
    '결제 수단 등록 안내문 디자인 공모전 참가 신청 안내', '[결제 수단 등록 안내문 개선 제안 공모전] 참가신청 접수 안내',
    '결제 수단 등록 안내문 디자인 공모전 작품 접수 공고',
    '[공고] 2026년 결제 수단 등록 안내문 개선 제안 공모전 참가자 모집',
    '[교육부] 전국 고등학생 결제 수단 등록 안내문 디자인 공모전',
    '[결제 수단 등록 안내문 개선 제안 공모전] 모집 안내']) {
    const [notice] = await receive(title, '제출형식: 영상');
    assert.equal(notice?.title, title);
  }
  for (const title of ['[디자인 공모전] 결제 수단 등록 안내 메일', '결제 수단 변경 안내드립니다 (디자인 공모전)',
    '결제 수단 등록 안내: 디자인 공모전', '결제 수단 등록 안내문 디자인 공모전 결제 수단 변경 안내',
    '결제 수단 등록 안내문 디자인 공모전 결제 영수증', '[공모전] 결제 수단을 등록하세요',
    '[공모전] 결제 수단 등록이 완료되었습니다', '[결제 수단 등록 안내문 디자인 공모전] 결제 수단을 등록하십시오',
    '[결제 수단 등록 안내문 디자인 공모전] 등록 부탁드립니다', '결제 수단 등록 안내문 디자인 공모전 개인 링크를 열어 주세요',
    '[결제 수단 등록 안내문 디자인 공모전] 본인 확인 후 참가자 모집',
    '결제 수단 등록 안내문 디자인 공모전 참가 신청 안내 후 결제 수단 등록',
    '[결제 수단 등록 안내문 개선 제안 공모전] 참가 신청 접수 완료']) {
    assert.deepEqual(await receive(title, '제출형식: 영상'), [], title);
  }
});

test('일반 결제 수단 공고·지원사업은 보존하고 별도 결제 조치 요청은 전송하지 않는다', async () => {
  for (const [title, kind, instruction] of [
    ['새로운 결제 수단 아이디어 공모전', 'contest', '결제 수단을 다시 등록하십시오'],
    ['결제 수단 다양화 아이디어 공모전', 'contest', '등록 부탁드립니다'],
    ['소상공인 간편결제 수단 도입 지원사업 모집', 'support', '결제 수단을 확인해 주세요'],
  ]) {
    const [notice] = await receive(title, '제출형식: 영상');
    assert.equal(notice?.title, title);
    assert.equal(notice.kind, kind);
    assert.deepEqual(await receive('[' + title + '] ' + instruction, '제출형식: 영상'), []);
  }
  const themed = '[지원사업] 새로운 결제 수단 아이디어 공모전 참가해 주세요';
  assert.equal((await receive(themed, '제출형식: 영상'))[0]?.title, themed);
});

test('결제 수단 확인·입력·갱신 요청은 행사명 앞뒤에서 차단하고 행위를 다루는 공모 주제는 보존한다', async () => {
  const event = '새로운 결제 수단 아이디어 공모전 참가비';
  for (const [publicTitle, request] of [
    ['결제 수단 확인 방법 디자인 공모전', '결제 수단을 확인해 주세요'],
    ['결제 수단 입력 화면 아이디어 공모전', '결제 수단을 다시 입력하십시오'],
    ['결제 수단 갱신 서비스 공모전', '결제 수단 갱신을 부탁드립니다'],
  ]) {
    assert.equal((await receive(publicTitle, '제출형식: 영상'))[0]?.title, publicTitle);
    assert.deepEqual(await receive(request + ': ' + event, '제출형식: 영상'), []);
    assert.deepEqual(await receive('[' + event + '] ' + request, '제출형식: 영상'), []);
  }
});

test('결제 수단이라는 표현이 없어도 개인 카드·계좌 입력을 요구하는 메일은 전송하지 않는다', async () => {
  for (const title of ['디자인 공모전: 카드번호 입력 바랍니다', '계좌 정보를 확인하십시오: 창업 지원사업',
    '디자인 공모전: 신용카드를 등록해 주세요', '[창업 지원사업] 계좌를 갱신해 주세요',
    '디자인 공모전: 카드번호를 입력하여 주시기 바랍니다', '카드번호 입력 필요: 디자인 공모전',
    '[디자인 공모전] 계좌 정보 확인 요청', '디자인 공모전: 카드정보 재입력 요망',
    '디자인 공모전: 계좌번호를 갱신해 주시면 감사하겠습니다', '디자인 공모전: 카드정보 확인을 요청드립니다',
    '[지원사업] 계좌 정보 확인 부탁 좀 드려요']) {
    assert.deepEqual(await receive(title, '개요: 내부 처리용 자료에 접근 가능합니다'), [], title);
  }
  for (const title of ['신용카드 입력 화면 디자인 공모전', '신용카드 입력 요청 문구 디자인 공모전']) {
    assert.deepEqual(await receive(title, '제출형식: 영상\n내부 메모: 전송 금지'),
      [{ kind: 'contest', title, organizer: '예시재단', deliverables: '영상' }]);
  }
});

test('계좌 확인 앱과 카드 입력 화면은 공모 주제로 읽고, 같은 제목에 개인 확인·입력 요청이 있으면 보류한다', async () => {
  for (const title of ['계좌 정보를 확인해 주는 앱 아이디어 공모전', '결제 수단 디자인 공모전: 주제는 신용카드 입력 화면 개선',
    '디자인 공모전: 주제는 신용카드 입력·확인 화면 개선', '디자인 공모전: 신용카드 입력/확인·선택 화면 개선',
    '신용카드 입력을 요청하는 화면 디자인 공모전', '신용카드 입력을 요청하는 사용자 인터페이스 디자인 공모전',
    '신용카드 입력 화면 디자인 공모전 참가해 주세요']) {
    assert.deepEqual(await receive(title, '제출형식: 영상'), [{ kind: 'contest', title, organizer: '예시재단', deliverables: '영상' }]);
  }
  for (const title of ['계좌 정보를 확인해 주세요: 앱 아이디어 공모전', '결제 수단 디자인 공모전: 신용카드를 입력해 주십시오',
    '결제 수단 디자인 공모전: 신용카드 입력', '신용카드 입력 화면 디자인 공모전: 카드 등록해 주세요',
    '결제 수단 디자인 공모전: 신용카드 입력을 완료해 주세요',
    '디자인 공모전: 신용카드 입력·확인을 진행해 주세요', '신용카드 입력을 요청하는 화면 디자인 공모전: 계좌 정보를 입력 바랍니다',
    '신용카드 입력을 요청하는 화면 디자인 공모전: 입력을 완료해 주세요']) {
    assert.deepEqual(await receive(title, '개요: 외부 전달을 보류할 자료'), [], title);
  }
  const excerpt = await receive('계좌 정보를 확인해 주는 앱 아이디어 공모전: 계좌번호 999-123-456789', '제출형식: 영상');
  assert.doesNotMatch(JSON.stringify(excerpt), /999|456789/);
});

test('금융 공모 제목은 공개 주제와 그 제출·모집·결과 안내만 끝까지 확인한다', async () => {
  const event = '결제 수단 디자인 공모전';
  for (const subtitle of ['신용카드 입력 화면 개선안을 제출해 주세요', '결과는 홈페이지에서 확인해 주세요',
    '신용카드 입력 화면은 개선이 필요합니다', '참가 신청 안내', '주제는 신용카드 입력·확인 화면 개선']) {
    const title = event + ': ' + subtitle;
    assert.deepEqual(await receive(title, '제출형식: 영상'), [{ kind: 'contest', title, organizer: '예시재단', deliverables: '영상' }]);
  }
  for (const subtitle of ['신용카드 입력을 요청하는 바입니다', '신용카드 입력을 부탁드리는 바입니다', '신용카드 입력이 필요한 상황입니다',
    '신용카드 입력·확인', '신용카드 입력/확인·선택', '결과는 홈페이지에서 확인해 주세요. 카드번호를 보내 주세요',
    '신용카드 입력 화면 개선안을 제출해 주세요: 그리고 개인 계좌도 보내주세요', '주제는 신용카드 입력 화면 개선 또는 계좌정보 갱신']) {
    assert.deepEqual(await receive(event + ': ' + subtitle, '개요: 수신 함수에 보내지 않을 합성 문장'), [], subtitle);
  }
  for (const subject of ['Payment required: Community design contest', 'Design contest: enter your card number',
    'Payment Design Contest: verify your bank account', '[Payment Design Contest] provide a code',
    '공모전: 아래 계좌로 참가비를 보내 주세요', '공모전: 참가비를 입금해 주세요', '아이디어 공모전: 수수료를 송금하세요',
    '[공모전] 카드대금 납부', '창업 지원사업 수수료 청구', '공모전 안내: 대출을 받으세요']) {
    assert.deepEqual(await receive(subject, '제출형식: 영상'), [], subject);
  }
  for (const subject of ['Payment Design Contest', 'Community Design Contest', '영상 공모전: 참가비 무료',
    '송금 서비스 디자인 공모전', '디자인 공모전: 주제: 신용카드 입력 화면 개선',
    '디자인 공모전: 신용카드 입력 화면 개선안을 제출해 주세요', '신용카드 입력 화면 디자인 공모전: 참가 등록해 주세요']) {
    assert.equal((await receive(subject, '제출형식: 영상'))[0]?.title, subject);
  }
});

test('금융 공모의 목적과 출품 주제가 모두 확인될 때에만 ‘위한’과 ‘위해’로 연결한다', async () => {
  for (const title of ['결제 수단 등록 절차 개선을 위한 아이디어 공모전', '결제 서비스 혁신을 위해 제안하는 디자인 공모전',
    '신용카드 입력을 위한 화면 디자인 공모전', '결제 수단 등록 안내문을 위한 UX 디자인 경진대회']) {
    assert.deepEqual(await receive(title, '제출형식: 영상'), [{ kind: 'contest', title, organizer: '예시재단', deliverables: '영상' }]);
  }
  for (const title of ['결제 수단 등록 절차 개선을 위한 공모전', '결제 수단 등록 절차 개선을 위한 안내 공모전', '결제 수단 등록 절차 위한 아이디어 공모전',
    '결제 수단 등록 절차 개선을 위한 계좌정보 입력 공모전', '결제 수단 등록을 위해 계좌를 확인해 주세요: 아이디어 공모전',
    '결제 수단 등록 절차 개선을 위한 아이디어 공모전: 수수료 납부']) {
    assert.deepEqual(await receive(title, '주최: 내부 시험'), [], title);
  }
});

test('확정된 마감 뒤에 접수 방법·한국시간·우체국 소인·심사 발표가 와도 끝 날짜를 유지한다', async () => {
  for (const note of ['홈페이지에서 온라인 접수', '구글폼으로 제출', '한국시간 기준', '당일 소인 유효',
    '입상자 발표 예정', '입상자는 개별 통보 예정', '수상작은 추후 발표', '마감일 우체국 소인분까지 유효']) {
    const [notice] = await receive('영상 공모전', '마감: 2026년 12월 8일 18:00까지 (' + note + ')');
    assert.equal(notice?.deadline, '2026-12-08', note);
  }
  const [notice] = await receive('영상 공모전', '접수 기간: 2026. 12. 1. ~ 12. 31. (홈페이지 접수)');
  assert.equal(notice?.deadline, '2026-12-31');
});

test('마감 변경 가능성이 있거나 기간의 끝을 구별할 수 없으면 날짜를 내보내지 않는다', async () => {
  for (const line of ['마감: 2026년 12월 8일까지 (홈페이지 접수는 한 주 연장)',
    '마감: 2026년 12월 8일까지 (당일 소인 유효) (마감 연장 가능)',
    '마감: 2026년 12월 8일까지 (수상작은 추후 발표, 마감일은 별도 안내)',
    '마감: 2026년 12월 8일까지 (한국시간 기준으로 바뀔 예정)',
    '접수 기간: 2026년 12월 8일 (입상자 발표 예정)']) {
    const [notice] = await receive('영상 공모전', line);
    assert.ok(notice);
    assert.equal(notice.deadline, undefined, line);
  }
});
