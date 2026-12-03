'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readMail, MAX_MAIL_BYTES } = require('../tools/수집/공고메일MIME.js');
const { prepareNotice } = require('../tools/수집/공고메일.js');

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

test('표의 여백, 소수 불투명도, HTML 원문의 개행을 표시되는 공고 기준으로 읽는다', () => {
  const input = eml('text/html; charset=utf-8',
    '<table><tr><td><img src="cid:icon"></td><td><b>주최:</b>\n  <span>예시재단</span></td></tr>' +
    '<tr><td>1</td><td>접수 기간: 2026. 12. 1. ~\n 2026. 12. 31.</td></tr></table>' +
    '<p style="opacity:0.9">지원대상: 지역 창작자</p><p style="opacity:0.00 !important">공모 개요: 숨긴 글</p>' +
    '<pre>제출물: 사진\nAI 규정: 사용 가능</pre>');
  assert.deepEqual(prepareNotice(input), { status: 'notice', notice: {
    kind: 'contest', title: '공모전', organizer: '예시재단', deadline: '2026-12-31',
    eligibility: '지역 창작자', deliverables: '사진', aiPolicy: '사용 가능',
  } });
});

test('스타일시트로 숨긴 안내는 제외하고 숨김을 해석할 수 없는 표는 전송하지 않는다', () => {
  const content = '<p class="old">AI 규정: 금지</p><p>AI 규정: 허용</p>';
  const html = css => eml('text/html; charset=utf-8', '<head><style>' + css + '</style></head>' + content);
  assert.equal(prepareNotice(html('@media screen { .old, #expired { display:none } }')).notice.aiPolicy, '허용');
  assert.equal(prepareNotice(html('body > p.old { display: none }')).notice.aiPolicy, '허용');
  assert.equal(prepareNotice(html('p.old:has(a) + p { display: none }')).reason, 'unreadable');
  assert.equal(prepareNotice(html('.old { display:none')).reason, 'unreadable');
});

test('탭으로 접힌 제목과 비어 있는 일반 텍스트 대안 뒤의 HTML 공고를 읽는다', () => {
  const raw = Buffer.from([
    'Subject: Public Contest', '\tSubmissions Open',
    'Content-Type: multipart/alternative; boundary="alts"', '',
    '--alts', 'Content-Type: text/plain; charset=utf-8', '', '\u00a0\u3000',
    '--alts', 'Content-Type: text/html; charset=utf-8', '', '<p>Organizer: Example Foundation</p>',
    '--alts--', '',
  ].join('\r\n'));
  assert.deepEqual(prepareNotice(raw).notice, {
    title: 'Public Contest Submissions Open', kind: 'contest', organizer: 'Example Foundation',
  });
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

test('사용할 일반 텍스트가 정상이면 선택하지 않은 큰 HTML 대안을 해독하지 않는다', () => {
  const input = eml('multipart/alternative; boundary=alt', [
    '--alt', 'Content-Type: text/plain; charset=utf-8', '', '주최: 예시재단',
    '--alt', 'Content-Type: text/html; charset=unknown', '', 'x'.repeat(150 * 1024),
    '--alt--', '',
  ].join('\r\n'));
  assert.deepEqual(prepareNotice(input).notice, { title: '공모전', kind: 'contest', organizer: '예시재단' });
});

test('EUC-KR 조합 바이트와 CP949 확장 바이트를 모두 한 음절로 읽는다', () => {
  for (const bytes of ['wdbD1jogpNSkqKTHpLG+57Lh', 'wdbD1jogjGO+57Lh']) {
    const raw = eml('text/plain; charset=euc-kr', bytes, 'Content-Transfer-Encoding: base64\r\n');
    assert.equal(prepareNotice(raw).notice.organizer, '똠양꿍');
  }
});

test('선택하지 않은 대안이라도 전송 인코딩 헤더가 서로 충돌하면 보류한다', () => {
  const raw = eml('multipart/alternative; boundary=x', [
    '--x', 'Content-Type: text/plain; charset=utf-8', '', '주최: 시험재단',
    '--x', 'Content-Type: text/html', 'Content-Transfer-Encoding: base64',
    'Content-Transfer-Encoding: 7bit', '', 'YQ==', '--x--', '',
  ].join('\r\n'));
  assert.deepEqual(prepareNotice(raw), { status: 'skipped', reason: 'unreadable' });
});

test('mixed 첫 본문이 비면 이름과 disposition이 없는 뒤 첨부를 본문으로 고르지 않는다', () => {
  const input = eml('multipart/mixed; boundary=X', [
    '--X', 'Content-Type: text/plain; charset=utf-8', '', '',
    '--X', 'Content-Type: text/plain; charset=utf-8', '', '공모 개요: 비공개 첨부',
    '--X--', '',
  ].join('\r\n'));
  assert.throws(() => readMail(input), { code: 'INVALID_MAIL' });
  assert.equal(prepareNotice(input).reason, 'unreadable');
});

test('공개 웹폰트와 Word 글꼴 선언이 있어도 화면의 공고를 읽고 알려지지 않은 외부 스타일은 보류한다', () => {
  const raw = head => eml('text/html; charset=utf-8', head + '<span class="preheader">숨김</span><p>주최: 예시재단</p>');
  const font = 'https://fonts.googleapis.com/css2?family=Roboto';
  const css = '@font-face{font-family:"\\@맑은 고딕";src:url("file:dummy")} span.preheader{display:none}';
  for (const head of ['<link rel="stylesheet" href="' + font + '"><style>' + css + '</style>',
    '<style>@import url("' + font + '");' + css + '</style>']) {
    assert.equal(prepareNotice(raw(head)).notice?.organizer, '예시재단');
    assert.doesNotMatch(readMail(raw(head)).body, /숨김|fonts\.googleapis|dummy/);
  }
  for (const font of [
    'https://fonts.googleapis.com/earlyaccess/nanumgothic.css',
    'https://fonts.googleapis.com/earlyaccess/nanummyeongjo.css',
    'https://fonts.googleapis.com/earlyaccess/notosanskr.css',
    'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css',
    'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.min.css',
    'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/pretendard.min.css',
    'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/pretendardvariable.min.css',
    'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/pretendard.css',
    'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css',
  ]) {
    const notice = prepareNotice(raw('<link rel="stylesheet" href="' + font + '"><style>' + css + '</style>'));
    assert.equal(notice.notice.organizer, '예시재단');
  }
  for (const link of ['https://example.test/newsletter.css', 'https://fonts.googleapis.com.example.test/css2',
    'https://fonts.googleapis.com/earlyaccess/notverified.css', 'https://cdn.jsdelivr.net/npm/pretendard/dist/web/static/pretendard.css']) {
    assert.equal(prepareNotice(raw('<link rel="stylesheet" href="' + link + '">')).reason, 'unreadable');
  }
});

test('데스크톱 화면 매체에서 선택자 우선순위·선언 순서·중요도·인라인을 적용한다', () => {
  const raw = eml('text/html; charset=utf-8', '<style>' +
    '@media print { .noprint { display:none } } @media only screen and (max-width:600px){.desktop{display:none}}' +
    '@media screen and (min-width:601px){p.mobile{display:none}}' +
    '.shown,.inline {display:none}.shown{display:block} p.priority{display:none!important}' +
    '</style><p class="desktop noprint">주최: 예시재단</p><p class="mobile">제출물: 비공개</p>' +
    '<p class="priority" style="display:block">AI 규정: 금지</p><p class="shown">AI 규정: 허용</p>' +
    '<p class="inline" style="display:block">제출물: 그림</p>');
  assert.deepEqual(prepareNotice(raw).notice, { title: '공모전', kind: 'contest', organizer: '예시재단', aiPolicy: '허용', deliverables: '그림' });
});

test('주석이 붙은 불투명도와 높이·넘침 조합은 가리고 pre-wrap 하위의 두 줄은 구분한다', () => {
  const raw = eml('text/html; charset=utf-8', '<style>.old{max-height:0}.old{overflow:hidden}</style>' +
    '<p style="opacity:0 /* hidden */">AI 규정: 금지</p><p class="old">주최: 비공개</p>' +
    '<div style="white-space:pre-wrap"><span>주최: 예시재단\nAI 규정: 허용</span></div>');
  assert.deepEqual(prepareNotice(raw).notice, { title: '공모전', kind: 'contest', organizer: '예시재단', aiPolicy: '허용' });
});

test('대문자와 선언 사이 주석을 읽고 해석 불가 선언으로 숨김을 해제하지 않는다', () => {
  const raw = css => eml('text/html; charset=utf-8', '<style>' + css + '</style><p class="old">AI 규정: 금지</p><p>AI 규정: 허용</p>');
  assert.equal(prepareNotice(raw('.old {DISPLAY /* note */: NONE}')).notice?.aiPolicy, '허용');
  assert.equal(prepareNotice(raw('.old {display:none; display:something-unknown}')).reason, 'unreadable');
});

test('복잡한 선택자·매체 조건이 꾸미기만 하면 읽되 숨김이나 불명확한 가시성은 보류한다', () => {
  const raw = css => eml('text/html; charset=utf-8', '<style>' + css + '</style>' +
    '<p class="old">AI 규정: 금지</p><p><a x-apple-data-detectors>주최: 예시재단</a></p><p>AI 규정: 허용</p>');
  const shown = '.old{display:none}a[x-apple-data-detectors]{font-size:inherit!important;color:inherit}' +
    '@media (prefers-color-scheme:dark){table td{height:auto;display:block;font-size:12pt}}' +
    '[data-role]:hover{opacity:.85}.unused>p.old{display:block}';
  assert.deepEqual(prepareNotice(raw(shown)).notice,
    { title: '공모전', kind: 'contest', organizer: '예시재단', aiPolicy: '허용' });
  for (const css of ['body>p{display:none}', '[x-apple-data-detectors]{display:var(--view)}',
    '@media (prefers-color-scheme:dark){p{opacity:0}}', 'p:has(a){max-height:0}']) {
    assert.equal(prepareNotice(raw(css)).reason, 'unreadable');
  }
});

test('CSS 라이브러리 누락과 실행기 기동 실패는 메일 오류와 구분한다', t => {
  const loader = require('node:module'), load = loader._load;
  const mocked = t.mock.method(loader, '_load', function (...args) {
    if (args[0] === 'esbuild') throw Object.assign(Error('시험용 모듈 없음'), { code: 'MODULE_NOT_FOUND' });
    return load.apply(this, args);
  });
  const input = eml('text/html; charset=utf-8', '<p style="display:block">주최: 예시재단</p>');
  assert.throws(() => prepareNotice(input), { code: 'MAIL_RUNTIME' });
  mocked.mock.mockImplementation(function (...args) {
    if (args[0] === 'esbuild') return { transformSync() { throw Error('시험용 실행기 중단'); } };
    return load.apply(this, args);
  });
  assert.throws(() => prepareNotice(input), { code: 'MAIL_RUNTIME' });
});

test('후손 글꼴·다크 모드 전용 색상과 0보다 큰 크기 함수가 공개 칸을 막지 않는다', () => {
  const input = eml('text/html; charset=utf-8', '<style>.notice p{font-size:16px}</style>' +
    '<style media="(prefers-color-scheme:dark)">p{color:#ddd;background:#222}</style>' +
    '<div class="notice"><p style="font-size:clamp(14px,2vw,18px)">주최: 예시재단</p></div>' +
    '<p style="font-size:min(0px,2vw)">AI 규정: 금지</p><p>AI 규정: 허용</p>');
  assert.deepEqual(prepareNotice(input).notice, { title: '공모전', kind: 'contest', organizer: '예시재단', aiPolicy: '허용' });
});

test('0 높이와 숨김 넘침은 높이를 적용하는 박스에서만 본문을 가린다', () => {
  const raw = eml('text/html; charset=utf-8', '<p>주최: 예시재단</p>' +
    '<span style="display:inline-block;height:0;overflow:hidden">AI 규정: 금지</span>' +
    '<div style="display:flex"><span style="height:0;overflow:hidden">AI 규정: 금지</span></div>' +
    '<span style="position:absolute;height:0;overflow:hidden">AI 규정: 금지</span>' +
    '<p><span style="height:0;overflow:hidden">AI 규정: 허용</span></p>');
  assert.deepEqual(prepareNotice(raw).notice, { title: '공모전', kind: 'contest', organizer: '예시재단', aiPolicy: '허용' });
  const ambiguous = eml('text/html; charset=utf-8', '<style>p span{display:inline-block}</style>' +
    '<p><span style="height:0;overflow:hidden">AI 규정: 금지</span></p><p>주최: 예시재단</p>');
  assert.deepEqual(prepareNotice(ambiguous).notice, { title: '공모전', kind: 'contest', organizer: '예시재단' });
});

test('표 셀의 단순 속성 선택자는 값 일치·단어 일치와 클래스 조합을 구분한다', () => {
  const raw = eml('text/html; charset=utf-8', '<style>td[class=hide],td[data-mode~="secret"].extra{display:none}</style>' +
    '<table><tr><td class="hide">AI 규정: 금지</td></tr><tr><td class="extra" data-mode="short secret">주최: 비공개</td></tr>' +
    '<tr><td class="hide extra">AI 규정: 허용</td></tr><tr><td data-mode="not-secret">주최: 예시재단</td></tr></table>');
  assert.deepEqual(prepareNotice(raw).notice, { title: '공모전', kind: 'contest', organizer: '예시재단', aiPolicy: '허용' });
});

test('not 매체 조건은 폭 비교까지 끝난 뒤 전체 결과를 부정한다', () => {
  const css = '<style media="not screen and (max-width:600px)">.old{display:none}</style>' +
    '<style>@media not print and (min-width:2000px){.archived{visibility:hidden}}</style>' +
    '<style media="not screen and (min-width:1200px)">.current{display:none}</style>';
  const input = eml('text/html; charset=utf-8', css + '<p class="old">AI 규정: 금지</p>' +
    '<p class="archived">주최: 과거재단</p><p class="current">AI 규정: 허용</p><p>주최: 예시재단</p>');
  assert.deepEqual(prepareNotice(input).notice, { title: '공모전', kind: 'contest', organizer: '예시재단', aiPolicy: '허용' });
});

test('후손과 직접 자식의 공백 처리는 일치하는 요소에만 적용한다', () => {
  const input = eml('text/html; charset=utf-8', '<style>.notice{white-space:pre-wrap}' +
    '.notice p{white-space:normal}.notice > div > p.keep{white-space:pre-wrap}</style>' +
    '<div class="notice"><p>지난 공모 규정 예시\nAI 규정: 금지</p>' +
    '<div><section><p class="keep">지난 공모 규정 예시\nAI 규정: 금지</p></section></div>' +
    '<div><p class="keep">주최: 예시재단\nAI 규정: 허용</p></div></div>');
  assert.deepEqual(prepareNotice(input).notice, { title: '공모전', kind: 'contest', organizer: '예시재단', aiPolicy: '허용' });
});

test('꾸미는 위치 변수와 관련 없는 푸터 링크가 본문 인라인 글을 가리지 않는다', () => {
  const input = eml('text/html; charset=utf-8', '<style>.notice p{position:var(--pos,relative)}.footer a{display:inline-block}</style>' +
    '<div class="notice"><p>주최: 예시재단</p><p><span style="height:0;overflow:hidden">AI 규정: 허용</span></p></div>' +
    '<div class="footer"><a style="height:0;overflow:hidden">제출물: 과거서류</a></div>');
  assert.deepEqual(prepareNotice(input).notice, { title: '공모전', kind: 'contest', organizer: '예시재단', aiPolicy: '허용' });
});

test('형제 선택자의 공백 상속이 예시 안의 줄을 공고 칸으로 되살리지 않는다', () => {
  const raw = eml('text/html; charset=utf-8', '<style>.notice p{white-space:pre-wrap}.notice p+p{white-space:inherit}</style>' +
    '<div class="notice"><p>주최: 예시재단</p><!-- 중간 -->\n<p>지난 공모 규정 예시\nAI 규정: 금지</p><p>AI 규정: 허용</p></div>');
  assert.deepEqual(prepareNotice(raw).notice, { title: '공모전', kind: 'contest', organizer: '예시재단', aiPolicy: '허용' });
});

test('불확실한 매체에서 flex·grid를 상속할 수 있으면 자식의 0 높이 가림까지 반영한다', () => {
  const raw = eml('text/html; charset=utf-8', '<style>.outer{display:flex}' +
    '@media (prefers-color-scheme:dark){.inner{display:inherit}}</style>' +
    '<div class="outer"><div class="inner"><span style="height:0;overflow:hidden">AI 규정: 금지</span></div></div>' +
    '<p>주최: 예시재단</p><p>AI 규정: 허용</p>');
  assert.deepEqual(prepareNotice(raw).notice, { title: '공모전', kind: 'contest', organizer: '예시재단', aiPolicy: '허용' });
});

test('적용할 표도 줄 보존도 없으면 미지원 선택자의 공백 접기만으로 공고를 보류하지 않는다', () => {
  const raw = eml('text/html; charset=utf-8', '<style>td:first-child{white-space:nowrap}</style><p>주최: 예시재단</p>');
  assert.equal(prepareNotice(raw).notice?.organizer, '예시재단');
  const rendered = css => prepareNotice(eml('text/html; charset=utf-8', '<style>' + css + '</style>' +
    '<pre>주최: 예시재단\n제출물: 영상</pre><p><span style="height:0;overflow:hidden">AI 규정: 허용</span></p>'));
  for (const css of ['td:first-child{white-space:inherit}', 'main > td:last-child{white-space:normal}',
    'td:nth-child(2n){white-space:inherit}', 'section > td:nth-last-of-type(-2n + 3){white-space:inherit}',
    'li:first-child{display:flex}', 'nav li:nth-child(2){display:grid}']) {
    assert.deepEqual(rendered(css).notice,
      { title: '공모전', kind: 'contest', organizer: '예시재단', deliverables: '영상', aiPolicy: '허용' }, css);
  }
  for (const css of ['pre:first-child{white-space:inherit}', ':is(td,pre){white-space:normal}']) {
    assert.equal(rendered(css).reason, 'unreadable', css);
  }
  for (const space of ['\u00a0', '\u2003']) {
    const className = 'hidden' + space + 'p';
    const input = eml('text/html; charset=utf-8', '<style>.' + className + ':first-child{display:none}</style>' +
      '<div class="' + className + '">AI 규정: 금지</div><div>주최: 예시재단</div>');
    assert.equal(prepareNotice(input).reason, 'unreadable');
    const visible = eml('text/html; charset=utf-8', '<style>.hidden{display:none}</style><p class="' + className +
      '">주최: 예시재단</p>');
    assert.equal(prepareNotice(visible).notice?.organizer, '예시재단');
  }
});

test('암묵적으로 생성된 html·body·tbody에도 숨김 규칙을 적용한다', () => {
  const raw = css => eml('text/html; charset=utf-8', '<style>' + css + '</style>' +
    '<p>주최: 예시재단</p><table><tr><td>AI 규정</td><td>금지</td></tr></table>');
  assert.equal(prepareNotice(raw('')).notice.aiPolicy, '금지');
  assert.deepEqual(prepareNotice(raw('tbody{display:none}')).notice,
    { title: '공모전', kind: 'contest', organizer: '예시재단' });
  for (const selector of ['html:first-child', 'body:last-child', 'tbody:first-child']) {
    assert.deepEqual(prepareNotice(raw(selector + '{display:none}')), { status: 'skipped', reason: 'unreadable' }, selector);
  }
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

test('해독기를 쓸 수 없으면 정상 메일을 제외 처리하지 않고 실행 오류로 알린다', t => {
  const { mailDecoder, decoderFailure } = require('../tools/수집/공고메일해독세션.cjs');
  t.mock.method(mailDecoder, 'read', () => { throw decoderFailure(); });
  assert.throws(() => prepareNotice(eml('text/plain', '주최: 예시재단')), { code: 'MAIL_RUNTIME' });
});

test('워커 모듈이 빠진 설치본은 해독 시간 한도까지 기다리지 않고 실패를 알린다', t => {
  const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'notice-missing-worker-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const isolated = path.join(dir, 'session.cjs');
  fs.copyFileSync(require.resolve('../tools/수집/공고메일해독세션.cjs'), isolated);
  const { mailDecoder } = require(isolated);
  const wait = t.mock.method(Atomics, 'wait');
  assert.throws(() => mailDecoder.read(Buffer.from('mail'), 1, 1024), { code: 'MAIL_RUNTIME' });
  assert.ok(wait.mock.calls.every(call => call.result !== 'timed-out'));
});

test('CSS 값 속 공백 10만 자도 1초 안에 해석을 마친다', { timeout: 60000 }, t => {
  // 해독기 결과는 한 번 받아 두고, 시간은 그 뒤의 HTML·CSS 해석에만 잰다.
  const { mailDecoder } = require('../tools/수집/공고메일해독세션.cjs');
  const read = t.mock.method(mailDecoder, 'read');
  const css = 'p{font-family:"a' + ' '.repeat(100000) + 'b";font-size:12px}';
  const input = eml('text/html; charset=utf-8', '<head><style>' + css + '</style></head><body><p>주최: 예시재단</p></body>');
  readMail(input);
  const decoded = read.mock.calls.at(-1).result;
  read.mock.mockImplementationOnce(() => decoded);
  const started = process.hrtime.bigint();
  const parsed = readMail(input);
  const elapsed = Number(process.hrtime.bigint() - started) / 1e6;
  assert.equal(parsed.body.trim(), '주최: 예시재단');
  assert.ok(elapsed < 1000, elapsed + 'ms');
});
