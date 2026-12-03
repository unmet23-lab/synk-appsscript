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
    '작품 접수 보안 코드: AB-C',
    '작품 접수 AccessCode: AB-C',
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
  for (const value of ['Z9aC is your OTP', '예시 값 AbC가 인증코드입니다']) {
    const result = prepareNotice(mail('작품 공모', '주최: 시험재단\n공모개요: ' + value));
    assert.equal(result.notice.summary, undefined);
  }
});

test('주소·수신자·서명은 제외하고 같은 해의 접수 기간은 끝 날짜만 남긴다', () => {
  const { notice } = prepareNotice(mail('지원사업 모집 공고', [
    '주관기관: 모형센터', '개요: 서울시 강남구 예시로 123-7', '대상: 예시이름님께 알립니다.',
    '신청 기간: 2026. 11. 20. ~ 12. 5.', '-- ', '제출물: 개인 서명에 붙은 항목',
  ].join('\n')));
  assert.deepEqual(notice, { kind: 'support', title: '지원사업 모집 공고', organizer: '모형센터', deadline: '2026-12-05' });
});

test('수신자 호칭에 조사나 문장부호가 붙어도 제목과 본문에서 실명이 빠진다', async () => {
  for (const suffix of ['님을', '님의', '님에게', '님만', '님도', '님!', '님.', ' 귀하에게']) {
    const personalized = '예시이름' + suffix + ' 추천';
    assert.equal((await dispatchNotice(mail(personalized + ' 공모전', '마감: 2026. 12. 31.'), assert.fail)).status, 'skipped');
    const { notice } = prepareNotice(mail('작품 공모전', '주최: 시험재단\n공고개요: ' + personalized));
    assert.equal(notice.summary, undefined);
  }
});

test('기간 구분자 뒤의 끝 날짜가 축약되거나 다음 줄에 있으면 시작일을 마감으로 쓰지 않는다', () => {
  for (const range of [
    '2026. 12. 1. ~', '2026년 12월 1일부터', '2026-12-01 through', '2026. 12. 1. ~ 12. 31. 예정',
    '2026. 12. 1. ~\n2026. 12. 31.',
    '2026년 12월 8일 (결과 발표 예정)', '2026년 12월 8일 (심사 시작)',
    '2026년 12월 8일 18:00까지 (기한 변경 예정)', '2026년 12월 8일 18:00까지 (심사 결과는 추후 공지, 마감 연장 가능)',
    '2026. 12. 1. ~ 12. 31. (연장 가능)', '2026. 12. 1. ~ 12. 31. (접수 기한 별도 안내)',
    '2026년 12월 8일 (알 수 없는 항목)', '2026년 12월 8일 (접수 개시)',
    'from 2026-12-01', '2026-12-01 ~ 11. 30.', '2026-12-01 ~ 12. 32.',
    '2026년 12월 8일 24:01까지', '2026년 12월 8일 24시 10분까지',
    '2026년 12월 8일 18:00까지 제출 예정', '2026년 12월 8일 18:00까지 접수, 종료일 추후 안내',
    '2026년 12월 8일 18:00까지 제출 (마감일은 변경될 수 있습니다)',
    '2026년 12월 8일 18:00까지 접수하지 않습니다', '2026. 12. 1. ~ 12. 31. -',
    '2026년 12월 8일 23:59 (결과 발표: 13월 1일)', '2026년 12월 8일 (결과 발표: 12월 99일)',
    '2026년 12월 8일 (발표일: 2026년 12월 8일)', '2026년 12월 8일 (결과 발표: 12월 10일)',
    '2026년 12월 8일 (결과는 추후 개별 통보)',
  ]) {
    const { notice } = prepareNotice(mail('작품 공모전', '주최: 시험재단\n접수 기간: ' + range));
    assert.equal(notice.deadline, undefined, range);
  }
  for (const range of ['2026-12-01 - 2026-12-31', '2026. 12. 1. - 12. 31.', '2026.12.01-12.31', '2026. 12. 1. 〜 12. 31.']) {
    assert.equal(prepareNotice(mail('작품 공모전', '접수 기간: ' + range)).notice.deadline, '2026-12-31');
  }
  for (const note of ['(마감 이후 접수 불가)', '(18시 이후 접수 불가)', '(e-mail 접수)', '(결과 발표 2027. 1. 15.)', '(기간 연장 없음)',
    '(온라인 접수) (시간 엄수)', ', 결과는 추후 개별 통보.']) {
    const { notice } = prepareNotice(mail('작품 공모전', '주최: 시험재단\n접수 기간: 2026. 12. 1. ~ 12. 31. ' + note));
    assert.equal(notice.deadline, '2026-12-31', note);
  }
  for (const note of ['(접수처 별도 안내)', '(발표 평가 일정은 별도 안내)', '(수상 결과는 개별 통보 예정)',
    '(합격자는 개별 통보 예정)', '(심사 결과는 추후 공지)', ', 결과는 개별 통보 예정', ', 결과는 추후 개별 통보',
    '(접수처는 별도로 안내)', '(최종 결과는 개별 통보 예정)', ', 당선자는 개별 통보 예정', '(18:00 이후 접수 불가)',
    '(결과 통보 예정)', '(수상자 발표 예정)', ', 심사 결과 발표 예정', '(결과 발표 예정)',
    ', 결과는 추후 개별 통보.', ', 당선자는 개별 통보 예정.', ', 18시 이후 접수 불가.', '(결과 발표: 2028년 2월 29일)']) {
    const { notice } = prepareNotice(mail('작품 공모전', '주최: 시험재단\n마감: 2026년 12월 8일 18:00까지 ' + note));
    assert.equal(notice.deadline, '2026-12-08', note);
  }
  for (const ending of ['24:00까지', '24시까지', '24시 00분까지', '18:00까지 접수', '까지 제출',
    '18:00까지 온라인으로 접수합니다.', '18:00까지 제출 (작품 규격을 확인하세요.)',
    '18:00까지 온라인 접수', '18:00 (심사는 마감 직후 시작)', '18:00 (결과는 추후 개별 통보)',
    '23:59 (결과 발표: 12월 10일)', '18:00까지 (결과 발표: 12. 10.)']) {
    const { notice } = prepareNotice(mail('작품 공모전', '주최: 시험재단\n마감: 2026년 12월 8일 ' + ending));
    assert.equal(notice.deadline, '2026-12-08', ending);
  }
  const firstCome = prepareNotice(mail('작품 공모전', '마감: 선착순 (최종 2026년 12월 8일(화) 18:00까지)'));
  assert.equal(firstCome.notice.deadline, '2026-12-08');
  for (const value of ['마감: 2026년 12월 8일 18:00 (결과 발표 예정)', '마감: 2026년 12월 8일 (심사 시작)',
    '마감: 2026년 12월 8일(화) (심사 결과는 추후 공지) (변경 예정)', '마감: 2026년 12월 8일 (예상)']) {
    const { notice } = prepareNotice(mail('작품 공모전', '주최: 시험재단\n' + value));
    assert.equal(notice.deadline, undefined, value);
  }
  for (const note of ['한 주 미뤄졌습니다', '사정에 따라 늦춰질 수 있음', '바뀔 수 있음', 'extended', 'cancelled',
    '공지 내용에 의함', '마감일자는 추후 공지', '결과 발표: 13월 1일', '결과 발표: 12월 99일', '결과 발표: 2027년 2월 29일']) {
    const { notice } = prepareNotice(mail('작품 공모전', '주최: 시험재단\n마감: 2026년 12월 8일 18:00까지 (' + note + ')'));
    assert.equal(notice.deadline, undefined, note);
  }
});

test('결과 발표 날짜와 4자리 인증코드를 제출 마감·해상도와 구분한다', () => {
  const result = prepareNotice(mail('영상 공모전',
    '마감: 2026년 12월 8일 23:59 (결과 발표: 2026년 12월 10일)\n제출형식: 1920×1080 MP4 인증코드 1234'));
  assert.equal(result.notice.deadline, '2026-12-08');
  assert.equal(result.notice.deliverables, '1920×1080 MP4 [가림]');
});

test('공개 주제인 전자결제와 개인 결제 알림을 구분하고 문의 표시 이름까지 가린다', async () => {
  const title = '전자결제 서비스 아이디어 공모전';
  const result = prepareNotice(mail(title, '주최: 예시재단\n개요: 작품 접수 문의: 예시이름 <person@example.invalid>'));
  assert.equal(result.notice.title, title);
  assert.equal(result.notice.summary, '작품 접수 [가림]');
  const bare = prepareNotice(mail(title, '주최: 예시재단\n개요: 예시이름 <person@example.invalid>'));
  assert.equal(bare.notice.summary, undefined);
  assert.equal((await dispatchNotice(mail(title + ' 결제 영수증', '주최: 예시재단'), assert.fail)).status, 'skipped');
  assert.equal((await dispatchNotice(mail('Fwd: ' + title, '개요: 내부 회의 일정\n> 응모 자격: 대학생'), assert.fail)).status, 'skipped');
});

test('주소 안의 민감 라벨로 메일을 자르지 않고 번지와 뒤에 적힌 한국어 코드 설명도 가린다', () => {
  for (const secret of ['예시이름 <contact@example.invalid>', 'kimminsu+contact@example.invalid',
    '예시동 45번지입니다', '예시로 123-7으로 방문', '예시길 12호', '작품 접수 AbC가 인증코드임.']) {
    const result = prepareNotice(mail('아이디어 공모전', '주최: 예시재단\n개요: ' + secret));
    assert.equal(result.notice.summary, undefined, secret);
  }
  const eligibility = '중소기업 (문의 예시이름 otp.hong＠agency.exam\u200bple), 단 휴·폐업 기업 제외';
  assert.equal(prepareNotice(mail('공모전', '신청 자격: ' + eligibility)).notice.eligibility,
    '중소기업 [가림], 단 휴·폐업 기업 제외');
});

test('공개 호칭·학위·해상도와 확정된 접수 마감을 보존한다', () => {
  const title = '부모님을 위한 감사 편지 공모전';
  const { notice } = prepareNotice(mail(title, '대상: MFA 재학생 및 졸업생\n제출형식: 1920×1080px MP4'));
  assert.equal(notice.title, title);
  assert.equal(notice.eligibility, 'MFA 재학생 및 졸업생');
  assert.equal(notice.deliverables, '1920×1080px MP4');
  for (const value of ['공고일 ~ 2026. 12. 8.', '오는 2026년 12월 8일(목) 18시', '선착순 (최종 2026. 12. 8.)']) {
    assert.equal(prepareNotice(mail('2026 결제 서비스 아이디어 공모전', '접수 기간: ' + value)).notice.deadline, '2026-12-08');
  }
  assert.equal(prepareNotice(mail(title, '주최: 예시재단\n접수 기간: 2026년 12월 1일 오전 9시 ~ 미정')).notice.deadline, undefined);
});

test('공고 수량과 접수 연락처를 함께 적어도 공개 부분을 보존하고 이름은 가린다', () => {
  const { notice } = prepareNotice(mail('공모전', [
    '자격: 공고일 기준으로 7년 이내 창업기업', '제출물: 자유 주제로 5쪽 이내 기획서',
    '개요: 영상 작품 모집. 이메일: apply@example.invalid', '마감: 2026년 12월 8일 자정까지',
  ].join('\n')));
  assert.equal(notice.eligibility, '공고일 기준으로 7년 이내 창업기업');
  assert.equal(notice.deliverables, '자유 주제로 5쪽 이내 기획서');
  assert.equal(notice.summary, '영상 작품 모집. [가림]');
  assert.equal(notice.deadline, '2026-12-08');
  for (const personal of ['예시이름 선생님께 추천드리는 작품', '예시이름 sender@example.invalid / 문의: 사무국 <office@example.invalid>']) {
    assert.equal(prepareNotice(mail('공모전', '주최: 모형센터\n개요: ' + personal)).notice.summary, undefined);
  }
});

test('괄호 바깥의 담당자 이름과 주소도 전송되지 않는다', () => {
  const title = '할아버님을 위한 감사 편지 공모전';
  for (const source of ['김민수 (홍보팀 <contact@example.org>)', '김민수 (문의: <contact@example.org>)',
    '영상 작품 모집 (문의: contact@example.org) 담당 김민수']) {
    const { notice } = prepareNotice(mail(title, '주최: 예시재단\n개요: ' + source));
    assert.equal(notice.title, title);
    assert.doesNotMatch(JSON.stringify(notice), /김민수|contact|example\.org/);
  }
  const { notice } = prepareNotice(mail('2026 결제 서비스 개선 아이디어 공모전',
    '마감: 공고일부터 오는 2026년 12월 8일까지\n제출물: 팀별로 2개까지 제출'));
  assert.equal(notice.deadline, '2026-12-08');
  assert.equal(notice.deliverables, '팀별로 2개까지 제출');
});

test('공개 호칭이 있는 회차·공모 주제와 띄어 쓴 제출 수량을 보존한다', () => {
  for (const title of ['제5회 부모님을 위한 감사 편지 공모전', '학생과 선생님이 함께 만드는 영상 공모전']) {
    const { notice } = prepareNotice(mail(title, '제출물: 자유 주제로 3 분 이내 영상\n대상: 개인 또는 팀으로 2~4인'));
    assert.deepEqual(notice, { kind: 'contest', title, deliverables: '자유 주제로 3 분 이내 영상', eligibility: '개인 또는 팀으로 2~4인' });
  }
  const { notice } = prepareNotice(mail('공모전', '주최: 예시재단\n개요: 김민수 학생 (minsu@example.org)\n마감: 2026년 12월 1일 10:00 접수 시작 (선착순 마감)'));
  assert.equal(notice.summary, undefined);
  assert.equal(notice.deadline, undefined);
  assert.equal(prepareNotice(mail('공모전 접수비 결제가 완료되었습니다', '주최: 예시재단')).status, 'skipped');
});

test('공고의 수량 단위와 실제 주소의 건물번호를 구분한다', () => {
  const title = '청년 아이디어로 1억 도전 공모전';
  const { notice } = prepareNotice(mail(title, [
    '제출물: 자유 주제로 3분 이내 영상', '대상: 개인 또는 팀으로 4인 이내', '개요: 팀별로 1작품, 봉사활동 3개월',
  ].join('\n')));
  assert.deepEqual(notice, { kind: 'contest', title, deliverables: '자유 주제로 3분 이내 영상',
    eligibility: '개인 또는 팀으로 4인 이내', summary: '팀별로 1작품, 봉사활동 3개월' });
  for (const [label, key, value] of [
    ['제출물', 'deliverables', '자유 주제로 2000자 이내 수필'], ['자격', 'eligibility', '공고일 기준으로 39세 이하'],
    ['제출물', 'deliverables', 'A4 용지로 5매 이내'], ['개요', 'summary', '예시재단 주최로 12월 5일 시상식 개최'],
    ['개요', 'summary', '봉사활동 3개월간 진행'], ['자격', 'eligibility', '팀으로 3명이 참여'],
    ['제출물', 'deliverables', '자유 주제로 30초~1분 영상'], ['자격', 'eligibility', '공고일 기준으로 7 년 이내'],
    ['자격', 'eligibility', '참가 동아리 3팀 이내'],
    ['개요', 'summary', '서포터즈 활동 5기 모집'], ['개요', 'summary', '봉사활동 5기'],
    ['제출물', 'deliverables', '자유 주제로 4컷 만화'], ['제출물', 'deliverables', '인공지능으로 4컷'],
    ['자격', 'eligibility', '아동 4학년 이상'], ['개요', 'summary', '지역 동아리 2차 모집'],
    ...['공공주택을 주제로 3분 이내 영상', '온라인으로 5문항 응답', '자유 주제로 3 분이내 영상',
      '자유 주제로 3~5분이내 영상', 'A4 용지로 3면 제출', '건물을 주제로 4컷 만화',
      '기획서 1부, 공공주택을 주제로 3분 이내 영상', '신청서 1부 및 건물을 주제로 4컷 만화', '서류는 우편으로 1부 제출',
      '우편 엽서로 100-150자 이내 작성']
      .map(v => ['제출물', 'deliverables', v]),
    ...['학급별로 3인 1조 구성', '대학생 정책연구 동아리별로 3인 참가', '모둠별로 4인 2팀 구성',
      '대학생 정책연구 그룹별로 3인 참가', '청년 환경탐구 분과별로 2인 신청']
      .map(v => ['자격', 'eligibility', v]),
    ...['자유 주제로 3분짜리 영상', '자유 주제로 3 분짜리 영상', '자유 주제로 3~5분짜리 영상',
      '팀별로 2개만 제출', '팀별로 2 개만 제출', '팀별로 2 개까지 제출'].map(v => ['제출물', 'deliverables', v]),
    ...['공고일 기준으로 7년이 지나지 않은 창업기업', '공고일 기준으로 7 년이 지나지 않은 창업기업']
      .map(v => ['자격', 'eligibility', v]),
    ...['우리 동아리 주제로 3분짜리 영상', '우리 동아리 주제로 3 분짜리 영상', '우리 동아리 주제로 3~5분짜리 영상',
      '대학 동아리 팀별로 2 개만 제출', '단편 다큐멘터리 1편', '스마트 도시 주제로 3분 이내 영상', '서울시 다큐멘터리 1편']
      .map(v => ['제출물', 'deliverables', v]),
    ...['동아리 활동 3개월 이상인 대학생', '참가 동아리 3팀을 선발', '서울시 기준으로 7 년이 지나지 않은 창업기업',
      '서울시 기준으로 39세 이하', '대학생 연구 팀으로 4인 이내', '아동 2명이 참여', '공동 2인까지 응모 가능']
      .map(v => ['대상', 'eligibility', v]),
    ...['우수 동아리 10팀을 선정해 지원', '대학생 서포터즈로 30명 모집', '봉사활동 팀별로 1작품']
      .map(v => ['개요', 'summary', v]),
  ]) {
    assert.equal(prepareNotice(mail(title, '주최: 시험재단\n' + label + ': ' + value)).notice[key], value);
  }
  for (const address of ['예시로 3', '서울시 강남구 예시로 12-3', '신사동 45번지', '중앙로 123 공공빌딩',
    '예시로 3명가빌딩', '예시길 12 호', '서울시 강남구 주제로 12에서 만나요', '자유 주제로 3분 영상, 수령지 한빛로 12',
    '김민수 댁 방문은 한빛로 12 쪽 출입구를 이용하세요', '한빛로 12인 김민수 댁에서 받습니다',
    '김민수 댁은 샛별로 12 정문 옆입니다', '김민수 댁 방문은 샛별로 12 쪽 출입문을 이용하세요',
    '김민수 댁은 샛별로 12인 단독주택입니다', '김민수 댁 근처 샛별로 12 앞에서 수령',
    '직원 집은 한별로 19입니다', '샛별로 12 쪽 정문에서 만나요', '한별로 9인 주소에 거주합니다',
    '샛별로 12 낯선 건물입니다', '한별로 8 앞에서 받습니다', '동서로 8-2 인근에서 받습니다', '강남구 샛별로 12인 참가 안내',
    '주소를 알려 드립니다. 주제로 12인 건물', '김민수 주택은 샛별로 12팀', '온라인으로 5문항 응답 후 샛별로 12 앞에서 수령',
    '상품은 상계동 2차 한신 502호로 보냅니다', '노을동 3차 한누리 501호', '등기 배송은 비단마을 502호로 부탁드립니다',
    '상품 수령은 한누리 101동1201호', '택배는 한누리 101-1201 앞으로', '서류는 꽃마을 2층으로 보내주세요',
    '우편물은 노을동 2차 한누리로 보내세요', '기획서 1부, 공공주택을 주제로 3분 영상, 상계동 2차 한신 502호로 우편 배송']) {
    assert.equal(prepareNotice(mail('작품 공모전', '주최: 시험재단\n개요: ' + address)).notice.summary, undefined, address);
  }
  const masked = prepareNotice(mail(title, '제출물: 자유 주제로 2000자 이내 수필, 인증코드 9876')).notice.deliverables;
  assert.match(masked, /2000자 이내/);
  assert.doesNotMatch(masked, /9876/);
});

test('발송 연락처와 함께 쓴 공개 항목은 남기고 표시 이름·개인 주소를 제외한다', () => {
  const { notice } = prepareNotice(mail('청년 창업 지원사업 (office@example.invalid)', [
    '주최: 예시재단 (문의: office@example.invalid)', '대상: 대학생 및 일반인 (문의: office@example.invalid)',
    '제출물: 기획서 1부 (이메일 접수: office@example.invalid), 영상 1편',
  ].join('\n')));
  assert.deepEqual(notice, { kind: 'support', title: '청년 창업 지원사업 [가림]', organizer: '예시재단 [가림]',
    eligibility: '대학생 및 일반인 [가림]', deliverables: '기획서 1부 [가림], 영상 1편' });
  for (const source of ['김민수(선생님) 추천 작품 모집', '김민수 이메일: person@example.invalid',
    '김민수 참가자 (홍보팀 <office@example.invalid>)', '김민수 댁은 한빛로 12이며 우편으로 받습니다']) {
    assert.equal(prepareNotice(mail('공모전', '주최: 예시재단\n개요: ' + source)).notice.summary, undefined);
  }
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

test('담당자 서명 앞의 공고 문장과 확정 마감 뒤 별도 안내를 구분한다', () => {
  const { notice } = prepareNotice(mail('공모전', [
    '개요: 영상 작품 모집. 담당 김민수 주무관', '주최: 문화체육관광부, 문의: apply@example.invalid',
    '대상: 전국 대학생 (문의: apply@example.invalid)', '제출물: 기획 담당 1명과 촬영 담당 1명의 역할표',
  ].join('\n')));
  assert.equal(notice.summary, '영상 작품 모집. [가림]');
  assert.equal(notice.organizer, '문화체육관광부, [가림]');
  assert.equal(notice.eligibility, '전국 대학생 [가림]');
  assert.equal(notice.deliverables, '기획 담당 1명과 촬영 담당 1명의 역할표');
  for (const note of ['(이후 접수 불가)', '(결과는 추후 개별 통보)', '(심사는 마감 직후 시작)']) {
    const { notice } = prepareNotice(mail('공모전', '마감: 2026년 12월 8일(화) 18:00까지 ' + note +
      '\n개요: 청년 영상 작품을 모집합니다. 문의: office@example.invalid'));
    assert.equal(notice.deadline, '2026-12-08');
    assert.equal(notice.summary, '청년 영상 작품을 모집합니다. [가림]');
  }
});

test('연락처 앞의 한 사람 이름을 파일 규격이나 공개 호칭으로 내보내지 않는다', () => {
  for (const line of [
    '제출물: 김민수 참가자 신청 파일 (이메일: minsu@example.invalid)',
    '개요: 김민수 신청 파일 이메일: minsu@example.invalid',
    '개요: 김민수와 선생님이 함께 신청 (문의: minsu@example.invalid)',
    '개요: 담당 김민수, 영상 작품 모집 (문의: minsu@example.invalid)',
  ]) {
    const { notice } = prepareNotice(mail('공모전', '주최: 시험재단\n' + line));
    assert.doesNotMatch(JSON.stringify(notice), /김민수|@|example\.invalid/);
  }
  for (const title of ['2026년 12월 부모님을 위한 공모전', '담임 선생님 감사 편지 공모전', '우리의 부모님을 위한 공모전',
    '전국의 학부모님 편지 공모전', '2026 결제 수단 등록 절차 개선 아이디어 공모전']) {
    const { notice } = prepareNotice(mail(title, [
      '개요: 창업 아이디어를 받습니다. 이메일: contact@example.invalid',
      '제출물: PDF 또는 JPG. (접수: contact@example.invalid)',
      '마감: 2026년 12월 8일 18:00까지 (선정 결과는 개별 통보 예정)',
    ].join('\n')));
    assert.equal(notice.title, title);
    assert.equal(notice.deliverables, 'PDF 또는 JPG. [가림]');
    assert.equal(notice.summary, '창업 아이디어를 받습니다. [가림]');
    assert.equal(notice.deadline, '2026-12-08');
  }
  assert.equal(prepareNotice(mail('공모전', '주최: 재단\n접수 기간: 2026년 12월 8일 접수 개시, 종료일 별도 안내')).notice.deadline, undefined);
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

test('담당자 이름과 전화, 사람이 주최한 공고의 불분명한 연락처 칸은 통째로 제외한다', async () => {
  for (const name of ['지원', '멘토 배정 지원', '멘토 배정: 지원']) {
    assert.equal(prepareNotice(mail('영상 공모전', '대상: 누구나\n개요: 담당 ' + name)).notice.summary, undefined);
  }
  for (const line of ['개요: 김민수와 담임 선생님이 함께 신청합니다. 02-123-4567',
    '개요: 이예시 담임 선생님이 안내합니다',
    '개요: 담당 멘토 배정: 김민수', '개요: 담당 멘토 배정 김민수',
    '개요: 김민수 담당 교수', '개요: 김민수 담당 업무 분담표', '개요: 김민수 담당자: 주무관',
    '개요: 김민수 · 담임 선생님 0507-1234-5678', '개요: 김민수 · 담임 선생님',
    '개요: 담당 교수 김민수 02-123-4567', '개요: 영상 작품 모집. 담당 직원 김민수 주무관',
    '주최: 박영부 (문의: apply@example.invalid)', '주최: 임예청 (문의: office@example.invalid)']) {
    const sent = [];
    await dispatchNotice(mail('공모전', '대상: 누구나\n' + line), value => sent.push(value));
    assert.equal(sent.length, 1);
    assert.doesNotMatch(JSON.stringify(sent), /김민수|이예시|박영부|임예청|123-4567|example\.invalid/);
  }
});

test('기관, 규격, 공통 호칭이 명확한 공고는 연락처가 붙어도 공고로 읽는다', () => {
  const raw = mail('청년 영상 공모전 (문의: apply@example.invalid)', [
    '주최: 서울 문화재단 (문의: apply@example.invalid)', '개요: 환경 보호 영상 작품 모집. 문의: a@example.invalid',
    '제출물: PDF, JPG 파일 (문의: a@example.invalid)', '대상: 예비 창업기업 (문의: a@example.invalid)',
  ].join('\n'));
  const { notice } = prepareNotice(raw);
  assert.deepEqual(notice, { kind: 'contest', title: '청년 영상 공모전 [가림]', organizer: '서울 문화재단 [가림]',
    summary: '환경 보호 영상 작품 모집. [가림]', deliverables: 'PDF, JPG 파일 [가림]', eligibility: '예비 창업기업 [가림]' });
  for (const mailbox of ['(office@example.invalid)', '(문의: office@example.invalid)']) {
    const result = prepareNotice(mail('전국 대학생 사진 공모전 ' + mailbox, [
      '주최: 서울시교육청 (문의: office@example.invalid)', '대상: 전국 초등학생 (문의: apply@example.invalid)',
      '개요: 대학생 영상 작품을 모집합니다. 이메일: apply@example.invalid', '제출형식: PDF 파일 1 부 (문의: apply@example.invalid)',
    ].join('\n')));
    assert.deepEqual(result.notice, { kind: 'contest', title: '전국 대학생 사진 공모전 [가림]', organizer: '서울시교육청 [가림]',
      eligibility: '전국 초등학생 [가림]', summary: '대학생 영상 작품을 모집합니다. [가림]', deliverables: 'PDF 파일 1 부 [가림]' });
  }
  const spec = prepareNotice(mail('영상 공모전', '주최: 서울특별시, 문의: civic@example.invalid\n제출형식: 1920×1080 MP4, 02-123-4567'));
  assert.match(spec.notice.organizer, /^서울특별시,? \[가림\]$/u);
  assert.match(spec.notice.deliverables, /^1920×1080 MP4,? \[가림\]$/u);
  for (const name of ['연세대학교', '한국장학재단', '영화진흥위원회', '삼성문화재단', '가람대학병원', '서울문화 재단']) {
    const result = prepareNotice(mail('사진 공모전', '주최: ' + name + ', 문의: office@example.invalid'));
    assert.equal(result.notice.organizer, name + ', [가림]');
  }
  for (const name of ['김민수', '김민수 담당자', '김민수 문화재단', '연세대학교 김민수', '박영부', '임예청']) {
    const result = prepareNotice(mail('사진 공모전', '대상: 전국 초등학생\n주최: ' + name + ' (문의: office@example.invalid)'));
    assert.deepEqual(result.notice, { kind: 'contest', title: '사진 공모전', eligibility: '전국 초등학생' });
  }
  const privateMix = prepareNotice(mail('사진 공모전', [
    '주최: 김민수 교육청 (문의: office@example.invalid)', '제출물: 김민수 PDF 파일 1 부 (문의: apply@example.invalid)',
    '개요: 김민수 대학생 영상 작품 모집. 문의: apply@example.invalid', '대상: 전국 초등학생',
  ].join('\n')));
  assert.deepEqual(privateMix.notice, { kind: 'contest', title: '사진 공모전', eligibility: '전국 초등학생' });
  assert.equal(prepareNotice(mail('김민수 대학생 사진 공모전 (문의: apply@example.invalid)', '대상: 전국 초등학생')).status, 'skipped');
  for (const title of ['청소년과 선생님이 만드는 공모전', '자녀와 부모님이 쓰는 공모전', '우리의 소중한 부모님 공모전',
    '부모님 및 선생님을 위한 감사 편지 공모전', '공립 초등학교 선생님께 드리는 편지 공모전', '제5회 가정의 달 기념 부모님을 위한 감사 편지 공모전',
    '가족과 부모님이 함께하는 공모전', '우리의 고마운 부모님을 위한 공모전', '2026 결제 수단 등록 안내 개선 아이디어 공모전',
    '2026 스승의 날 기념 선생님께 쓰는 편지 공모전', '어버이날 기념 부모님께 드리는 감사 편지 공모전',
    '[공모전] 부모님께 드리는 감사 편지 공모전',
    '초등학교에서 선생님께 쓰는 편지 공모전', '2026 결제 수단 등록 안내문 개선 아이디어 공모전']) {
    const { notice } = prepareNotice(mail(title, '제출물: 기획 및 촬영 담당 업무 분담표 1부'));
    assert.equal(notice.title, title);
    assert.equal(notice.deliverables, '기획 및 촬영 담당 업무 분담표 1부');
  }
});

test('공개 역할표의 제출물 목록과 공동 대상을 보존하고 개인 결제 통지는 보류한다', async () => {
  for (const doc of ['신청서, 담당 교수 추천서, 재학증명서', '기획 및 촬영 담당 업무 분담표, 영상 1편', '참가신청서, 담당 교수 추천서, 기획서 1부']) {
    const { notice } = prepareNotice(mail('감사 편지 공모전, 부모님께 전하는 마음',
      '제출물: ' + doc + '\n대상: 초등학생, 학부모님\n개요: 감사 편지를 모집합니다. 부모님께 드리는 글이면 됩니다'));
    assert.equal(notice.deliverables, doc);
    assert.equal(notice.eligibility, '초등학생, 학부모님');
    assert.equal(notice.summary, '감사 편지를 모집합니다. 부모님께 드리는 글이면 됩니다');
  }
  for (const title of ['부모님과 선생님을 위한 공모전', '선생님과 학부모님을 위한 공모전']) {
    assert.equal(prepareNotice(mail(title, '대상: 팀별 촬영 담당 1명 이상 포함')).notice.eligibility, '팀별 촬영 담당 1명 이상 포함');
  }
  for (const suffix of ['안내드립니다', '안내 드립니다', '안내 메일', '안내: 12월분']) {
    assert.equal((await dispatchNotice(mail('[청년 창업 지원사업] 결제 수단 등록 ' + suffix, '주최: 시험재단'), assert.fail)).status, 'skipped');
  }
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
  assert.equal((await dispatchNotice(mail('Fwd: 공모전', '주최: 개인 사정\n대상: 일반'), assert.fail)).status, 'skipped');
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

test('연락처와 함께 적힌 독립 이름은 기관·직무·호칭과 겹쳐도 수신 함수에 가지 않는다', async () => {
  for (const line of ['주최: 지원 연세대학교 (문의: office@example.invalid)',
    '주최: 진흥 한국장학재단 문의: office@example.invalid', '개요: 지원 010-2222-3333',
    '개요: 지원. 학부모님과 함께합니다', '대상: 지원이나 선생님', '제출물: 지원 담당 교사 추천서',
    '대상: 기업 인사 담당자 지원', '개요: 김하늘 · 학부모님도 신청할 수 있습니다']) {
    const delivered = [];
    await dispatchNotice(mail('전국 공모전', 'AI 활용: 허용\n' + line), value => delivered.push(value));
    assert.deepEqual(delivered, [{ kind: 'contest', title: '전국 공모전', aiPolicy: '허용' }], line);
  }
});

test('공고 대상인 호칭·직무와 추천서 목록은 연락처 없이 원문대로 전달한다', async () => {
  for (const [key, title, body, expected] of [
    ['title', '부모님이나 선생님을 위한 감사 편지 공모전', '', '부모님이나 선생님을 위한 감사 편지 공모전'],
    ['title', '개인정보보호 담당자 대상 우수사례 공모전', '', '개인정보보호 담당자 대상 우수사례 공모전'],
    ['title', '대학생 홍보 담당 서포터즈 모집 공고', '', '대학생 홍보 담당 서포터즈 모집 공고'],
    ...['시민과 학부모님', '대학생, 학부모님', '대학원생, 학부모님', '청소년, 학부모님', '기업 인사 담당자']
      .map(value => ['eligibility', '영상 공모전', '대상: ' + value, value]),
    ...['담당 교사 추천서 1부', '담당 교수 추천서. 재학증명서', '신청서, 담당 지도교수 추천서; 기획서 1부']
      .map(value => ['deliverables', '영상 공모전', '제출물: ' + value, value]),
    ['summary', '영상 공모전', '개요: 영상 작품을 모집합니다. 학부모님도 신청할 수 있습니다',
      '영상 작품을 모집합니다. 학부모님도 신청할 수 있습니다'],
  ]) {
    const delivered = [];
    await dispatchNotice(mail(title, '주최: 시험재단\n' + body), value => delivered.push(value));
    assert.equal(delivered.length, 1, title);
    assert.equal(delivered[0][key], expected, title + ' ' + body);
  }
});

test('공개 대상과 호칭 사이에 문장부호가 있어도 같은 기준으로 보존하고 이름이 있는 칸은 보류한다', async () => {
  for (const separator of [' ', '. ', '! ']) {
    for (const [key, label, prefix, ending] of [
      ['summary', '개요', '어버이날 기념 공모전', '부모님께 드리는 영상 편지를 모집합니다'],
      ['eligibility', '대상', '초등학생 및 중학생', '학부모님 동반 가능'],
      ['eligibility', '대상', '초등학생', '학부모님 동반 가능'],
      ['eligibility', '대상', '선생님과 학부모님', '부모님 동반 가능'],
    ]) {
      const value = prefix + separator + ending;
      const sent = [];
      await dispatchNotice(mail('가정의 달 영상 공모전', '주최: 시험재단\n' + label + ': ' + value), row => sent.push(row));
      assert.equal(sent[0][key], value);
    }
    for (const prefix of ['이예시', '지원', '초등학생 및 이예시', '이예시 · 담임']) {
      const sent = [];
      await dispatchNotice(mail('가정의 달 영상 공모전',
        '주최: 시험재단\n대상: ' + prefix + separator + '학부모님 동반 가능'), row => sent.push(row));
      assert.equal(sent[0].eligibility, undefined, prefix);
    }
  }
});

test('호칭 앞의 연도·대상 수식어와 지역명 뒤의 기관명을 개인 이름과 구별한다', async () => {
  const title = '영상 공모전';
  const publicBody = [
    '개요: 2026년 감사 편지를 모집합니다. 학부모님도 신청할 수 있습니다',
    '대상: 예비 창업기업 및 일반 시민, 학부모님',
    '주최: 서울 디자인재단 문의: office@example.invalid',
  ].join('\n');
  const sent = [];
  await dispatchNotice(mail(title, publicBody), row => sent.push(row));
  assert.deepEqual(sent, [{ kind: 'contest', title, organizer: '서울 디자인재단 [가림]',
    eligibility: '예비 창업기업 및 일반 시민, 학부모님', summary: '2026년 감사 편지를 모집합니다. 학부모님도 신청할 수 있습니다' }]);
  for (const line of ['개요: 2026년 이예시 편지를 모집합니다. 학부모님도 신청할 수 있습니다',
    '대상: 일반 이예시, 학부모님', '대상: 예비 창업기업 및 지원 시민, 학부모님',
    '주최: 지원 디자인재단 문의: office@example.invalid', '주최: 서울 지원 디자인재단 (문의: office@example.invalid)',
    '주최: 서울 디자인재단 이예시 010-2222-3333']) {
    const rows = [];
    await dispatchNotice(mail(title, 'AI 활용: 허용\n' + line), row => rows.push(row));
    assert.deepEqual(rows, [{ kind: 'contest', title, aiPolicy: '허용' }], line);
  }
});

test('사람을 적는 직함·메일 헤더의 값은 공고 낱말과 같아도 가린다', async () => {
  const title = '감사 편지 공모전';
  const text = '2026년 감사 편지를 모집합니다. 학부모님도 신청할 수 있습니다';
  for (const label of ['담임: 지원', '담임 교사：지원', '[지도 교수] 영상', '작성자 이름 = 감사',
    '수신자: 시민', 'From: 지원', 'Teacher name: 학생']) {
    const sent = [];
    await dispatchNotice(mail(title, '주최: 시험재단\n개요: ' + label + ' · ' + text), row => sent.push(row));
    assert.deepEqual(sent, [{ kind: 'contest', title, organizer: '시험재단' }], label);
  }
  const sent = [];
  await dispatchNotice(mail(title, '대상: 담임 선생님 및 학부모님\n개요: ' + text), row => sent.push(row));
  assert.deepEqual(sent, [{ kind: 'contest', title, eligibility: '담임 선생님 및 학부모님', summary: text }]);
  assert.equal(prepareNotice(mail(title, '대상: 누구나 (학생, 교사, 학부모)')).notice.eligibility,
    '누구나 (학생, 교사, 학부모)');
});

test('참가 인원과 대표자 관계가 적힌 괄호는 앞의 대상·서류명까지 확인한 뒤 전달한다', async () => {
  const title = '영상 공모전';
  const sent = [];
  await dispatchNotice(mail(title, '대상: 고등학생 (참가자: 3인 이내 팀)\n제출물: 참가신청서 1부(신청인: 팀 대표)'), row => sent.push(row));
  assert.deepEqual(sent, [{ kind: 'contest', title, eligibility: '고등학생 (참가자: 3인 이내 팀)',
    deliverables: '참가신청서 1부(신청인: 팀 대표)' }]);
  for (const line of [
    '대상: 고등학생 (참가자: 지원)', '대상: 이예시 고등학생 (참가자: 3인 이내 팀)',
    '대상: 고등학생 (담임: 지원) (참가자: 3인 이내 팀)', '대상: 고등학생 (참가자: 3인 이내 팀) 이예시',
    '참가 자격: 고등학생 (참가자: 3인 이내 팀 이예시)', '제출물: 참가신청서 1부(신청인: 팀 대표 지원)',
    '제출물: 이예시 참가신청서 1부(신청인: 팀 대표)', '제출물: 참가신청서 1부(신청인: 팀 대표) (작성자: 지원)',
  ]) {
    const rows = [];
    await dispatchNotice(mail(title, line + '\nAI 활용: 허용'), row => rows.push(row));
    assert.deepEqual(rows, [{ kind: 'contest', title, aiPolicy: '허용' }], line);
  }
});

test('콜론 없는 직함 뒤의 이름을 보류하고 공개 활동·서류·공동 참가 대상은 전달한다', async () => {
  const title = '영상 공모전';
  for (const value of ['지도교사 모형인물과 함께하는 영상 공모', '지도 교수 지원과 함께하는 공모',
    '작성자 기획', '멘토 “모형인물” 참여', '담임교사 연수와 함께하는 공모', '[지도교수] 모형인물']) {
    const sent = [];
    await dispatchNotice(mail(title, '주최: 시험재단\n개요: ' + value + '\n대상: ' + value), row => sent.push(row));
    assert.deepEqual(sent, [{ kind: 'contest', title, organizer: '시험재단' }], value);
  }
  for (const eligibility of ['[교사] 및 학부모', '전국의 교사와 학부모']) {
    const sent = [];
    await dispatchNotice(mail(title, '대상: ' + eligibility + '\n제출물: 지도교수 추천서 1부\n개요: 교사 대상 연수'),
      row => sent.push(row));
    assert.deepEqual(sent, [{ kind: 'contest', title, eligibility, deliverables: '지도교수 추천서 1부', summary: '교사 대상 연수' }]);
  }
});

test('직함이 공개 참가 대상, 증빙 서류의 발급자, 공모 주관 단체를 뜻하는 칸은 보존한다', async () => {
  const title = '수업 공모전';
  for (const eligibility of ['교사 누구나', '초·중·고 교사 누구나', '현직 교사 개인 또는 팀', '교사 (개인 참가)', '교사 학생 학부모']) {
    const fields = { eligibility, deliverables: '지도교사 확인서 1부', summary: '현직 교사 연구회가 주관하는 수업 공모' };
    const sent = [];
    await dispatchNotice(mail(title, '대상: ' + eligibility + '\n제출물: ' + fields.deliverables +
      '\n개요: ' + fields.summary), row => sent.push(row));
    assert.deepEqual(sent, [{ kind: 'contest', title, ...fields }]);
  }
  for (const line of ['대상: 교사 지원 누구나', '대상: 현직 교사 이예시 또는 팀', '대상: 교사 학생 학부모, 이예시',
    '제출물: 이예시 지도교사 확인서 1부', '제출물: 지도교사 확인서 1부, 지원',
    '개요: 현직 교사 이예시가 주관하는 수업 공모', '개요: 현직 교사 연구회가 주관하는 이예시 수업 공모']) {
    const sent = [];
    await dispatchNotice(mail(title, '주최: 시험재단\n' + line), row => sent.push(row));
    assert.deepEqual(sent, [{ kind: 'contest', title, organizer: '시험재단' }], line);
  }
});

test('직함을 포함한 제출 목록은 구분자마다 서류명과 부수를 확인하고 일반 이름은 보내지 않는다', async () => {
  const title = '수업 공모전';
  for (const list of ['지도교수 추천서 1부 및 참가신청서 1부', '지도교사 확인서 2매 또는 재학증명서 1부',
    '지도교수 추천서 1부, PDF', '지도교수 추천서 1부, 우편 제출', '지도교수 추천서 1부, PDF 형식 또는 JPG 파일, 등기우편으로 접수',
    '신청서, 담당 교수 추천서 1부 또는 재직증명서 1부 및 사진 2장']) {
    const sent = [];
    await dispatchNotice(mail(title, '주최: 시험재단\n제출물: ' + list), row => sent.push(row));
    assert.equal(sent[0].deliverables, list);
    for (const privateList of [list + ' 지원', list + ', 모형인물', list + ' 및 지원']) {
      const rows = [];
      await dispatchNotice(mail(title, '주최: 시험재단\n제출물: ' + privateList), row => rows.push(row));
      assert.deepEqual(rows, [{ kind: 'contest', title, organizer: '시험재단' }], privateList);
    }
  }
});

test('추천서와 나열된 미디어는 규격·매수·방법의 조합을 끝까지 확인해서 전달한다', async () => {
  const title = '영상 공모전';
  for (const [list, expected] of [
    ['지도교수 추천서 1부, 작품 1점', true], ['3분 이내 영상 1편, 지도교수 추천서 1부', true],
    ['지도교수 추천서 1부, A4 2쪽 이내 원고 1편 우편으로 제출', true],
    ['2.5분 이내 MP4 영상 (100MB 이하), 지도교수 추천서 1부', true],
    ['1920×1080 영상1편, 지도교수 추천서 1부, PDF 파일 1개', true],
    ['지도교수 추천서 1부 (PDF), 사진 2컷', true],
    ['지도교수 추천서 1부, .pdf 형식', true],
    ['지도교수 추천서 1부. .PDF/.jPg 또는 .PNG. 2.5분 영상 1편.', true],
    ['.hWpX 형식, 지도교수 추천서 1부', true],
    ['지도교수 추천서 1부, ..pdf', false], ['지도교수 추천서 1부,, .jpg', false],
    ['지도교수 추천서 1부, 모형인물.pdf', false], ['지도교수 추천서 1부, .pdf/모형인물', false],
    ['지도교수 추천서 1부, .jpeg 형식 모형인물', false],
    ['지도교수 추천서 1부, 작품 1점 모형인물', false], ['3분 이내 모형인물 영상 1편, 지도교수 추천서 1부', false],
    ['지도교수 추천서 1부, A4 모형인물 원고 우편 제출', false], ['지도교수 추천서 1부, 사진 2컷 (지원)', false],
  ]) {
    const sent = [];
    await dispatchNotice(mail(title, '주최: 시험재단\n제출물: ' + list), row => sent.push(row));
    assert.equal(sent[0].deliverables, expected ? list : undefined, list);
  }
});

test('본문에서 돈을 보내거나 금융 정보를 조작하라는 메일은 어떤 칸에 있어도 전송하지 않는다', async () => {
  for (const title of ['영상 공모전', '결제 수단 디자인 공모전']) {
    for (const line of [
      '참가비를 결제해 주세요.', '아래 계좌로 참가비를 입금해 주세요.', '등록 전에 송금 부탁드립니다.',
      '제출물: 카드번호를 입력해 주십시오.', '연락: 계좌 정보를 갱신하여 주십시오.',
      '계좌 정보를\n갱신하여 주십시오.', '개요: 신용카드 입력 화면 개선. 계좌 정보를 보내 주세요.',
      '개요: 공모 작품 모집\n개요: 신청 수수료 이체', '결제 수단 등록 안내', '입금: 접수 직후',
      '계좌번호: 555-123456-777\n위 번호를 등록해 주세요.', 'Please wire the funds to complete your application.',
      '계좌번호 555-123456-777 여기로 부탁드립니다.', '접수 전에 3만 원을 보내 주십시오.', 'Please transfer $50 today.',
      '> 지난주 회신입니다.\n위 계좌로 입금 바랍니다.',
    ]) {
      assert.equal((await dispatchNotice(mail(title, '주최: 시험재단\n' + line), assert.fail)).status, 'skipped', line);
    }
  }
  for (const line of ['등록 부탁드립니다.', '개요: 지금 갱신해 주세요.']) {
    assert.equal((await dispatchNotice(mail('결제 수단 디자인 공모전', '주최: 시험재단\n' + line), assert.fail)).status, 'skipped', line);
  }
});

test('공개 금융 디자인 주제와 가려진 메타데이터를 보존하고 인용문은 내보내지 않는다', async () => {
  const title = '영상 공모전';
  for (const [label, key, value] of [
    ['개요', 'summary', '신용카드 입력 화면 개선'],
    ['공모 주제', 'summary', '계좌 정보를 확인해 주는 앱'],
    ['제출물', 'deliverables', '결제 수단 등록 안내문 디자인'],
    ['개요', 'summary', '신용카드 입력 화면 개선안을 제출해 주세요.'],
    ['개요', 'summary', '공공기금의 투명한 사용을 주제로 영상을 모집합니다.'],
  ]) {
    const rows = [];
    await dispatchNotice(mail(title, ['주최: 시험재단', label + ': ' + value, '참가비: 무료',
      '개인 메모: PRIVATE-NOTE', '> 결제 수단을 등록하십시오.'].join('\n')), row => rows.push(row));
    assert.deepEqual(rows, [{ kind: 'contest', title, organizer: '시험재단', [key]: value }], value);
  }
  const dataOnly = prepareNotice(mail(title, '주최: 시험재단\n개요: 판로 개척을 지원합니다. 계좌번호 555-123456-777'));
  assert.equal(dataOnly.notice.summary, '판로 개척을 지원합니다. [가림]');
});

test('한 번 전달된 공고는 전달자의 현재 요청과 안쪽 원문의 요청을 모두 확인한다', async () => {
  const forwarded = ['---------- Forwarded message ---------', 'From: example@example.invalid',
    'Subject: 영상 공모전', '', '주최: 시험재단'].join('\n');
  const title = 'Fwd: 영상 공모전';
  for (const body of ['참가비를 송금해 주세요.\n' + forwarded, forwarded + '\n개요: 아래 계좌로 이체']) {
    assert.equal((await dispatchNotice(mail(title, body), assert.fail)).status, 'skipped');
  }
  const rows = [];
  await dispatchNotice(mail(title, '기관 공고를 전달합니다.\n' + forwarded + '\n> 카드번호를 입력하세요.'), row => rows.push(row));
  assert.deepEqual(rows, [{ kind: 'contest', title: '영상 공모전', organizer: '시험재단' }]);
});

test('금융 기관·분야·공개 수혜 조건은 보존하고 수상자에게 보내는 금융 조치 요청은 보류한다', async () => {
  const title = '영상 공모전';
  const rows = [];
  await dispatchNotice(mail(title, ['주최: 금융결제원', '제출물: 영상', '모집 분야: 전자결제 및 송금 서비스/디자인',
    '시상: 상금은 수상자 명의 계좌로 지급', '지원 내용: 카드 수수료의 50%를 지원합니다.',
    '지원 혜택: 결제 수수료 전액 지원', '참가비는 무료입니다.', '자세한 내용은 홈페이지에서 확인해 주세요.',
    '개요: 신용카드 입력 화면 개선', '접수는 홈페이지에서 확인하세요.',
    '계좌번호: 555-123456-777', '자세한 내용은 홈페이지에서 확인해 주세요.', '상세보기: https://example.invalid/private-link'].join('\n')), row => rows.push(row));
  assert.deepEqual(rows, [{ kind: 'contest', title, organizer: '금융결제원', deliverables: '영상', summary: '신용카드 입력 화면 개선' }]);
  for (const value of ['주최: 계좌 갱신 센터', '주최: 금융결제원 / 카드번호를 보내 주세요.',
    '분야: 전자결제 / 계좌 갱신', '지원 내용: 카드 수수료 50% 지원 후 차액을 이체하십시오.',
    '시상: 상금은 수상자 명의 계좌로 지급, 계좌번호를 등록해 주세요.', '시상: 수상자 계좌로 입금해 주세요.',
    '시상: 상금은 수상자 명의 계좌로 지급\n계좌번호를 보내 주세요.',
    '시상: 상금을 수상자 계좌로 이체', '계좌번호: 555-123456-777\n개요: 이 번호로 등록해 주세요.']) {
    assert.equal((await dispatchNotice(mail(title, '제출물: 영상\n' + value), assert.fail)).status, 'skipped', value);
  }
});

test('공개 주제 제목에서도 앞선 계좌번호를 가리키는 요청은 본문 라벨과 관계없이 전송하지 않는다', async () => {
  const title = '디자인 공모전: 신용카드 입력 화면 개선안을 제출해 주세요';
  const account = '개요: 판로 개척을 지원합니다. 계좌번호 555-123456-777\n';
  for (const request of ['제출물: 위 번호를 등록해 주세요.', '개요: 그 번호를 입력하세요.',
    '별도 요청: 앞서 안내드린 번호를 기재하세요.', '제출물: 번호를 적어 주세요.', '별도 요청: 다시 갱신해 주세요.']) {
    assert.equal((await dispatchNotice(mail(title, account + request), assert.fail)).status, 'skipped', request);
  }
  const rows = [];
  await dispatchNotice(mail('영상 공모전', '주최: 금융결제원\n제출형식: 영상\n참가비: 무료\n홈페이지에서 참가 등록해 주세요.'),
    row => rows.push(row));
  assert.deepEqual(rows, [{ kind: 'contest', title: '영상 공모전', organizer: '금융결제원', deliverables: '영상' }]);
});

test('활성 메일 전체에서 계좌 값·금융 대상과 모호한 지시를 연결하고 실제 공고 절차는 보존한다', async () => {
  const title = '영상 공모전';
  const account = '계좌번호: 555-123456-777';
  const award = '시상: 상금은 수상자 명의 계좌로 지급';
  const publicRows = ['참가비: 무료', '주최: 시험재단', '개요: 지역의 내일을 담는 영상', '제출물: 영상'];
  for (const lines of [
    [account, award, '위 번호를 등록해 주세요.'],
    [account, ...publicRows, '제출물: 안내드린 번호를 기재하세요.'],
    ['제출물: 위 번호를 등록해 주세요.', ...publicRows, account],
    [award, ...publicRows, '지금 등록해 주세요.'],
    [award, '다시 입력해 주세요.'], [award, '발표 전에 반드시 확인해 주세요.'],
    [award, '홈페이지에서 등록해 주세요.'],
    ['개요: 계좌 정보를 확인해 주는 앱', ...publicRows, '개요: 참가 신청서를 등록해 주세요. 지금 갱신해 주세요.'],
  ]) {
    assert.equal((await dispatchNotice(mail(title, ['제출물: 영상', ...lines].join('\n')), assert.fail)).status, 'skipped', lines.join('\n'));
  }
  for (const lines of [
    [award, ...publicRows, '홈페이지에서 참가 등록해 주세요.'],
    [account, ...publicRows, '제출 서류를 홈페이지에서 확인해 주세요.'],
    ['참가비: 무료', '지금 등록해 주세요.'],
    [award, ...publicRows, '자세한 내용은 홈페이지에서 확인해 주세요.'],
  ]) {
    const rows = [];
    await dispatchNotice(mail(title, ['제출물: 영상', ...lines].join('\n')), row => rows.push(row));
    assert.equal(rows.length, 1, lines.join('\n'));
    assert.doesNotMatch(JSON.stringify(rows), /555-123456-777/);
  }
  const forward = ['---------- Forwarded message ---------', 'From: unit@example.invalid', 'Subject: 영상 공모전', '', ...publicRows];
  assert.equal((await dispatchNotice(mail('Fwd: 영상 공모전', [account, ...forward, '위 번호를 입력해 주세요.'].join('\n')), assert.fail)).status, 'skipped');
});

test('접수번호 용도·등록 화면 제출·수상자에게 지급하는 시상은 보존하고 금융 지시를 섞으면 보류한다', async () => {
  const title = '디자인 공모전';
  const account = '계좌번호: 555-123456-777';
  for (const [lines, expected] of [
    [[account, '개요: 접수 번호는 추첨 순서에 쓰입니다.'], { summary: '접수 번호는 추첨 순서에 쓰입니다.' }],
    [[account, '제출물: 등록 화면 시안 1부'], { deliverables: '등록 화면 시안 1부' }],
    [['시상: 수상자 명의 계좌로 상금을 지급합니다.'], {}],
    [['시상 내용: 선정 팀의 계좌에 지원금을 일괄 지급 예정입니다.'], {}],
  ]) {
    const rows = [];
    await dispatchNotice(mail(title, ['주최: 시험재단', ...lines].join('\n')), row => rows.push(row));
    assert.deepEqual(rows, [{ kind: 'contest', title, organizer: '시험재단', ...expected }], lines.join('\n'));
  }
  for (const line of ['개요: 접수 번호는 추첨 순서에 쓰입니다. 위 번호를 알려 주세요.',
    '제출물: 등록 화면 시안 1부, 지금 다시 등록해 주세요.', '시상: 수상자 명의 계좌로 상금을 입금해 주세요.',
    '시상: 수상자 명의 계좌로 상금을 지급합니다. 수수료를 납부하세요.']) {
    assert.equal((await dispatchNotice(mail(title, ['주최: 시험재단', account, line].join('\n')), assert.fail)).status, 'skipped', line);
  }
});

test('공개 번호의 용도와 산출물을 보존하고, 금융 대상이 있는 공고의 각 참가 절차를 확인한다', async () => {
  const title = '영상 공모전';
  const account = '계좌번호: 555-123456-777';
  const award = '시상: 상금은 수상자 명의 계좌로 지급';
  const parse = async (context, line) => {
    const rows = [];
    await dispatchNotice(mail(title, ['주최: 시험재단', context, line].join('\n')), row => rows.push(row));
    return rows;
  };
  for (const line of ['자세한 내용은 홈페이지를 확인하시기 바랍니다.', '홈페이지에서 참가 등록 후 작품을 제출하세요.',
    '참가 신청 후 작품을 등록하세요.', '참가 신청한 뒤 작품을 등록해 주십시오.', '결과는 홈페이지에서 확인해 주세요.']) {
    assert.deepEqual(await parse(award, line), [{ kind: 'contest', title, organizer: '시험재단' }], line);
  }
  for (const [label, key, value] of [
    ['개요', 'summary', '참가 번호는 추첨 순서에 쓰입니다.'],
    ['개요', 'summary', '접수 번호는 추첨 순서에 쓰이며, 해당 번호는 결과 공고에 표시됩니다.'],
    ['개요', 'summary', '응모자 번호는 작품을 구분하며, 해당 번호를 추첨 순서에 사용합니다.'],
    ['제출물', 'deliverables', '회원 등록 화면 시안 1부'],
    ['개요', 'summary', '제출 과제는 다음과 같습니다. 등록 화면 시안 1부.'],
  ]) {
    assert.deepEqual(await parse(account, label + ': ' + value), [{ kind: 'contest', title, organizer: '시험재단', [key]: value }], value);
  }
  for (const line of ['홈페이지에서 확인해 주세요.', '참가 등록 후 홈페이지에서 다시 확인해 주세요.',
    '참가 신청 후 등록하세요.', '개요: 접수 번호는 추첨에 쓰이며, 해당 번호를 보내 주세요.',
    '개요: 해당 번호를 기재해 주세요. 접수 번호는 추첨 순서에 쓰입니다.',
    '개요: 참가 번호는 추첨에 쓰입니다. 해당 번호를 입력하세요.', '제출물: 회원 등록 화면 시안 1부, 바로 등록해 주세요.']) {
    assert.deepEqual(await parse(account, line), [], line);
  }
  assert.deepEqual(await parse(award, '홈페이지에서 확인해 주세요.'), []);
});

test('번호의 설명과 별도 참조, 사이트의 목적어와 장소, 화면 시안과 등록 요청을 구분한다', async () => {
  const title = '영상 공모전';
  const account = '계좌번호: 555-123456-777';
  const award = '시상: 상금은 수상자 명의 계좌로 지급';
  async function check(context, line, expected) {
    const rows = [];
    await dispatchNotice(mail(title, ['주최: 시험재단', context, line].join('\n')), row => rows.push(row));
    assert.deepEqual(rows, expected ? [{ kind: 'contest', title, organizer: '시험재단', ...expected }] : [], line);
  }
  for (const summary of [
    '접수 번호는 추첨 순서에 쓰이며, 해당 번호는 결과 공고에 함께 표시됩니다.',
    '접수 번호는 추첨 순서에 쓰입니다. 해당 번호는 결과 공고에 표시됩니다.',
    '추첨 순서에는 참가자 배정 번호가 쓰입니다. 결과 공고에는 해당 번호가 함께 표시됩니다.',
    '참가자 배정 번호는 추첨 순서에 쓰입니다.',
  ]) await check(account, '개요: ' + summary, { summary });
  for (const value of ['모바일 등록 화면 시안 1부', '관리자 등록 화면 시안 1부', '회원 정보 등록 화면 시안 1부']) {
    await check(account, '개요: ' + value, { summary: value });
    await check(account, '제출물: ' + value, { deliverables: value });
  }
  for (const line of ['공식 홈페이지 확인해 주세요.', '참가 방법은 홈페이지에서 확인해 주세요.']) await check(award, line, {});
  for (const line of ['개요: 접수 번호와 별도로, 위의 번호를 홈페이지에 기재합니다.',
    '개요: 접수 번호가 아닌 위 번호를 입력하세요.', '개요: 접수 번호는 추첨에 쓰입니다. 해당 번호를 보내 주세요.',
    '개요: 접수 번호는 추첨에 쓰입니다. 다른 안내입니다. 위 번호를 홈페이지에 기재합니다.',
    '제출물: 개인 계좌를 입력한 후 모바일 등록 화면 시안 1부', '개요: 회원 정보 등록 화면 시안 1부. 위 번호를 등록하세요.']) {
    await check(account, line, null);
  }
  for (const line of ['홈페이지에서 확인해 주세요.', '공식 홈페이지에 등록하세요.']) await check(award, line, null);
});

test('접수 번호의 공시 방식과 복합 제출 규격은 보존하고 금융 요청·개인 수식은 보류한다', async () => {
  const title = '디자인 공모전';
  const cases = [
    ['개요', '접수 번호는 추첨 순서에 쓰입니다. 해당 번호는 결과 공고에 순차적으로 표시됩니다.', true],
    ['개요', '접수 번호는 추첨 순서에 쓰입니다. 결과 공고에는 해당 번호가 일관되게 표시됩니다.', true],
    ['제출물', '참가 신청을 위한 등록 화면 시안 1부', true],
    ['제출물', '관리자용 등록 화면 시안 1부 (PDF)', true],
    ['개요', '접수 번호는 추첨에 쓰이며 위 번호를 홈페이지에 기재합니다.', false],
    ['개요', '접수 번호는 추첨에 쓰입니다. 위 번호를 홈페이지에 기재합니다.', false],
    ['개요', '접수 번호는 접수 순서에 따라 부여되며, 해당 번호는 결과 공고에 표시됩니다.', true],
    ['개요', '접수 번호는 신청 즉시 부여되며, 해당 번호는 결과 공고에 표시됩니다.', true],
    ['개요', '접수 번호는 문자로 안내되며, 해당 번호는 결과 공고에 표시됩니다.', true],
    ['개요', '접수 번호는 모형인물에게 부여되며, 해당 번호는 결과 공고에 표시됩니다.', false],
    ['개요', '응모자 번호는 작품을 구분하며, 해당 번호를 추첨 순서에 사용합니다.', true],
    ['개요', '접수 번호는 추첨 순서에 쓰입니다. 위의 번호를 홈페이지에 기재합니다.', false],
    ['개요', '접수 번호와 작품 번호는 결과 공고에 함께 표시됩니다.', true],
    ['개요', '접수 번호가 발급되면, 해당 번호는 결과 공고에 표시됩니다.', true],
    ['개요', '접수 번호는 추첨에 쓰이며, 해당 번호는 최종 결과 공고에 함께 표시됩니다.', true],
    ['개요', '관리자 권한 등록 화면 시안 1부', true],
    ['개요', '접수 번호가 발급됩니다. 해당 번호는 결과 공고에 표시됩니다.', true],
    ['제출물', '모바일 앱 등록 화면 시안 1부', true],
    ['', '신청 기간은 홈페이지에서 확인해 주세요.', true],
    ['개요', '참가자별 배정 번호는 추첨 순서에 쓰입니다.', true],
    ['제출물', '회원 프로필 사진 등록 화면 시안 1부', true],
    ['개요', '접수 번호와 위 번호는 결과 공고에 함께 표시됩니다.', false],
    ['', '홈페이지에서 확인해 주세요.', false],
    ['개요', '판로 개척을 지원합니다. 계좌번호 555-123456-777', '판로 개척을 지원합니다. [가림]'],
    ['개요', '접수 번호와 별도로, 위의 번호를 홈페이지에 기재합니다.', false],
    ['개요', '접수 번호는 추첨 순서에 쓰이며, 해당 번호는 모형인물에게 표시됩니다.', false],
    ['제출물', '모형인물을 위한 등록 화면 시안 1부 (PDF)', false],
    ['제출물', '계좌를 등록한 뒤 모바일 등록 화면 시안 1부 (PDF)', false],
  ];
  for (const [label, value, publish] of cases) {
    const rows = [];
    const body = ['주최: 시험재단', '계좌번호: 555-123456-777', (label ? label + ': ' + value : value)].join('\n');
    await dispatchNotice(mail(title, body), row => rows.push(row));
    const field = label === '개요' ? 'summary' : 'deliverables';
    const fields = label ? { [field]: typeof publish === 'string' ? publish : value } : {};
    assert.deepEqual(rows, publish ? [{ kind: 'contest', title, organizer: '시험재단', ...fields }] : [], value);
  }
});

test('발급 일정·공개 번호의 병렬 표기와 공시 설명을 보존하고 계좌 참조를 보류한다', async () => {
  const title = '영상 공모전';
  const cases = [
    ['접수 번호는 추첨 순서에 쓰입니다. 결과 공고에는 해당 번호를 표시합니다.', true],
    ['접수 번호는 추첨 순서에 쓰입니다. 결과 공고에는 해당 번호를 기재합니다.', true],
    ['접수 번호(또는 작품 번호)는 결과 공고에 표시됩니다.', true],
    ['접수 번호(작품 번호 포함)는 결과 공고에 표시됩니다.', true],
    ['접수 번호가 자동으로 발급되면, 해당 번호는 결과 공고에 표시됩니다.', true],
    ['접수 번호가 시스템에서 자동으로 발급되면, 해당 번호는 결과 공고에 표시됩니다.', true],
    ['접수 번호가 접수 시스템을 통해 자동으로 발급되면, 해당 번호는 결과 공고에 표시됩니다.', true],
    ['접수 번호는 추첨 순서에 쓰입니다. 해당 번호는 최종 심사 결과 공고에 함께 표시됩니다.', true],
    ['접수 번호는 추첨 순서에 쓰입니다. 해당 번호는 최종 심사결과 공고에 함께 표시됩니다.', true],
    ['접수 번호가 자동으로 발급됩니다. 해당 번호는 결과 공고에 표시됩니다.', true],
    ['접수 번호가 시스템에서 자동으로 발급됩니다. 해당 번호는 결과 공고에 표시됩니다.', true],
    ['접수 번호가 접수 시스템을 통해 자동으로 발급됩니다. 해당 번호는 결과 공고에 표시됩니다.', true],
    ['참가자별 심사 번호는 결과 공고에 표시됩니다.', true],
    ['팀별 심사 번호는 결과 공고에 표시됩니다.', true],
    ['개인별 번호는 결과 공고에 표시됩니다.', true],
    ['개인별 번호표를 착용해 주세요.', true],
    ['해당 정보통신 분야 대학생이 대상입니다.', true],
    ['해당 정보시스템에서 공모 요강을 열람할 수 있습니다.', true],
    ['참가 대상이 정보통신 전공자입니다.', true],
    ['번호순으로 발표합니다.', true],
    ['접수 번호는 12월 5일에 발급되며, 해당 번호는 결과 공고에 표시됩니다.', true],
    ['접수 번호는 12월 5일 오후 2시에 발급되며, 해당 번호는 결과 공고에 표시됩니다.', true],
    ['접수 번호는 오는 2026년 12월 5일부터 순차적으로 부여됩니다. 최종 선정 결과 공고에 해당 번호를 표시합니다.', true],
    ['접수 번호(또는 위 번호)는 결과 공고에 표시됩니다.', false],
    ['접수 번호(위 번호 포함)는 결과 공고에 표시됩니다.', false],
    ['접수 번호는 추첨 순서에 쓰입니다. 결과 공고에는 위 번호를 표시합니다.', false],
    ['접수 번호는 추첨 순서에 쓰입니다. 결과 공고에는 해당 번호를 기재해 주세요.', false],
    ['접수 번호는 추첨 순서에 쓰입니다. 홈페이지에는 해당 번호를 표시합니다.', false],
    ['접수 번호는 12월 5일에 다움이름에게 발급되며, 해당 번호는 결과 공고에 표시됩니다.', false],
    ['접수 번호는 2월 30일에 발급되며, 해당 번호는 결과 공고에 표시됩니다.', false],
    ['개인별 번호를 신청서에 적어 주세요', false],
    ['개인별번호를 신청서에 적어 주세요', false],
    ['접수번호/개인별번호를 신청서에 적어 주세요', false],
    ['참가비는 위 번호대로 입금해 주세요.', false],
    ['입금처는 해당 번호입니다.', false],
    ['위 번호대로 보내 주세요.', false],
    ['해당 번호입니다.', false],
    ['위 번호대로 입력해 주세요.', false],
    ['위 번호인지 확인해 주세요.', false],
    ['위 정보로 입금해 주세요.', false],
    ['해당 정보에서 확인한 계좌로 송금.', false],
    ['위 정보로 처리해 주세요.', false],
    ['위 정보로만 처리해 주세요.', false],
    ['위 정보로라도 처리해 주세요.', false],
    ['위 정보만이라도 처리해 주세요.', false],
    ['접수번호/개인별번호라도 신청서에 적어 주세요', false],
  ];
  for (const [summary, publicNotice] of cases) {
    const rows = [];
    const body = ['주최: 시험재단', '계좌번호: 555-123456-777', '개요: ' + summary].join('\n');
    await dispatchNotice(mail(title, body), row => rows.push(row));
    assert.deepEqual(rows, publicNotice ? [{ kind: 'contest', title, organizer: '시험재단', summary }] : [], summary);
  }
});

test('금융 낱말이 든 제목도 결과 통보·인증번호·로그인·영수증 메일이면 보내지 않는다', async () => {
  for (const title of ['핀테크 아이디어 공모전 선정 결과 발표', '[인증번호발송센터] 결제 앱 디자인 공모전',
    '결제 수단 디자인 공모전: 심사 결과 안내', '결제 앱 디자인 공모전 로그인 알림', '송금 서비스 디자인 공모전 영수증']) {
    assert.deepEqual(await dispatchNotice(mail(title, '주최: 시험재단\n제출물: 영상 한 편'), assert.fail),
      { status: 'skipped', reason: 'private' }, title);
  }
  for (const title of ['핀테크 아이디어 공모전', '결제 앱 디자인 공모전', '송금 서비스 디자인 공모전']) {
    assert.equal(prepareNotice(mail(title, '주최: 시험재단\n제출물: 영상 한 편')).notice?.title, title);
  }
});

test('공백 10만 자가 든 본문 줄도 1초 안에 판정을 마친다', { timeout: 60000 }, t => {
  // 해독기 결과는 메일마다 한 번 받아 두고, 시간은 그 뒤의 본문 판정에만 잰다.
  const childProcess = require('node:child_process');
  const decode = childProcess.spawnSync, decoded = new Map();
  t.mock.method(childProcess, 'spawnSync', (command, args, options) => {
    if (!Buffer.isBuffer(options?.input)) return decode(command, args, options);
    if (!decoded.has(options.input)) decoded.set(options.input, decode(command, args, options));
    return decoded.get(options.input);
  });
  const spaces = ' '.repeat(100000);
  for (const [title, body, expected] of [
    ['2026 영상 공모전', ['주최: 시험재단', spaces + '쌍점 없는 줄', '   개요: 지역의 내일을 담는 영상'],
      { kind: 'contest', title: '2026 영상 공모전', organizer: '시험재단', summary: '지역의 내일을 담는 영상' }],
    ['2026 영상 공모전', ['주최: 시험재단', '개요: 해당 번호' + spaces + '안내'],
      { kind: 'contest', title: '2026 영상 공모전', organizer: '시험재단' }],
    ['결제 수단 디자인 공모전', ['주최: 시험재단', '개요: 작품을' + spaces + '등록 후 작품을 제출해 주세요'],
      { kind: 'contest', title: '결제 수단 디자인 공모전', organizer: '시험재단' }],
  ]) {
    const raw = mail(title, body.join('\n'));
    prepareNotice(raw);
    const started = process.hrtime.bigint();
    const result = prepareNotice(raw);
    const elapsed = Number(process.hrtime.bigint() - started) / 1e6;
    assert.deepEqual(result, { status: 'notice', notice: expected });
    assert.ok(elapsed < 1000, body[1].trim().slice(0, 20) + ' ' + elapsed + 'ms');
  }
});
