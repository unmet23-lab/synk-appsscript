'use strict';
// 수집 서버 근거 확인 · 1단계 거르기 시험(설계 6-7 2 · 3). 바깥 인터넷 없이 이 컴퓨터의 시험 서버만 연다.
// 공개쪽읽기.js의 시험 자리(lookup · 주소허용 · 포트허용)로 공개 이름을 127.0.0.1에 붙인다. 운영 코드는 이 자리를 쓰지 않는다.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const 코드 = path.resolve(__dirname, '../tools/수집서버');
const 부르기 = (상대) => import(pathToFileURL(path.join(코드, 상대)).href);
const 공개쪽 = require('../tools/lib/공개쪽읽기.js');

// EUC-KR로 바꾸는 표(Node에는 EUC-KR 인코더가 없어 디코더로 거꾸로 만든다 — KS X 1001 완성형 범위).
const euc표 = (() => {
  const 표 = new Map();
  const 풀이 = new TextDecoder('euc-kr');
  for (let a = 0xa1; a <= 0xfe; a += 1) {
    for (let b = 0xa1; b <= 0xfe; b += 1) {
      const c = 풀이.decode(Uint8Array.of(a, b));
      if (c.length === 1 && c !== '�' && !표.has(c)) 표.set(c, [a, b]);
    }
  }
  return 표;
})();
const euc로 = (글) => Buffer.from([...글].flatMap((c) => (c.charCodeAt(0) < 0x80 ? [c.charCodeAt(0)] : euc표.get(c) || [0x3f])));

const 긴글 = '이 공모전은 생성형 AI 도구로 만든 영상을 받습니다. 주제는 우리 동네의 하루이고 길이는 1분 안쪽입니다. 수상작은 누리집과 상영회에서 소개합니다. 접수는 누리집 신청 양식으로만 받으며 한 사람이 여러 편을 낼 수 있습니다. 심사는 주제 표현, 완성도, 창의성을 봅니다. 결과는 개별 연락 없이 누리집에 올립니다. 자세한 내용은 공고문 붙임 파일을 확인해 주세요.';
const 공고쪽 = `<!doctype html><html><head><meta charset="utf-8"><title>공고</title><script>var x = "접수 마감 2027년";</script></head><body><h1>2026 AI 영상 공모전</h1><p>접수&nbsp;마감 <b>2026년 12월 20일</b> 18시</p><p>${긴글}</p></body></html>`;
const euc쪽 = `<html><head><title>공고</title></head><body><p>접수 마감 2026년 12월 20일</p><p>${긴글}</p></body></html>`;

let 서버, 포트;
const 받은요청 = [];
before(async () => {
  서버 = http.createServer((req, res) => {
    받은요청.push({ url: req.url, headers: req.headers });
    const 쪽 = (형식, 몸, 상태 = 200, 덧 = {}) => { res.writeHead(상태, { 'content-type': 형식, ...덧 }); res.end(몸); };
    switch (req.url) {
      case '/notice/15': return 쪽('text/html; charset=utf-8', 공고쪽);
      case '/script': return 쪽('text/html; charset=utf-8', '<!doctype html><div id="app"></div><script src="/app.js"></script>');
      case '/file.pdf': return 쪽('application/pdf', Buffer.from('%PDF-1.7 접수 마감 2026년 12월 20일'));
      case '/euc': return 쪽('text/html; charset=euc-kr', euc로(euc쪽));
      case '/euc-meta': return 쪽('text/html', Buffer.concat([Buffer.from('<meta http-equiv="Content-Type" content="text/html; charset=euc-kr">'), euc로(euc쪽)]));
      case '/to-meta': return 쪽('text/html', '', 302, { location: 'http://169.254.169.254/latest/meta-data/' });
      case '/to-internal': return 쪽('text/html', '', 302, { location: 'http://metadata.google.internal/computeMetadata/v1/' });
      case '/to-notice': return 쪽('text/html', '', 301, { location: '/notice/15' });
      default: return 쪽('text/html', '없는 쪽', 404);
    }
  });
  await new Promise((r) => 서버.listen(0, '127.0.0.1', r));
  포트 = 서버.address().port;
});
after(() => new Promise((r) => 서버.close(r)));

const 시험선택 = () => ({ lookup: (이름, 옵션, cb) => cb(null, [{ address: '127.0.0.1', family: 4 }]), 주소허용: (a) => a === '127.0.0.1', 포트허용: () => true });
const 주소 = (쪽) => `http://gongmo.synk-qa.kr:${포트}${쪽}`;
const 사실 = (쪽, quote = '접수 마감 2026년 12월 20일', 덧 = {}) => ({ name: '마감', value: '2026-12-20', sourceUrl: 주소(쪽), quote, ...덧 });

test('근거 확인: 원문에 인용이 있으면 확인됨(태그 · &nbsp; · 공백을 풀어 대조, 스크립트 안 글은 보지 않음), 넘김을 따라간 끝 주소를 적는다', async () => {
  const { 근거확인기 } = await 부르기('lib/근거확인.mjs');
  const 확인기 = 근거확인기({ 선택: 시험선택() });
  assert.deepEqual(await 확인기.사실(사실('/notice/15')), { check: '확인됨', checkedUrl: 주소('/notice/15') });
  assert.deepEqual(await 확인기.사실(사실('/to-notice')), { check: '확인됨', checkedUrl: 주소('/notice/15') });
  assert.equal((await 확인기.사실(사실('/notice/15', '접수 마감 2027년'))).check, '인용 없음', '스크립트 안의 글은 원문으로 치지 않는다');
  assert.equal((await 확인기.사실(사실('/notice/15', '접수 마감 2026년 12월 31일'))).check, '인용 없음');
  assert.deepEqual(await 확인기.사실({ name: '갈래', value: '공모전', sourceUrl: null, quote: null }), { check: null, checkedUrl: null });
  assert.equal(확인기.열어본수(), 2, '같은 주소는 한 바퀴에 한 번만 연다');
  for (const r of 받은요청) {
    for (const 머리 of ['cookie', 'authorization', 'metadata-flavor', 'x-google-metadata-request']) assert.equal(r.headers[머리], undefined, `${머리} 머리말을 보내지 않는다`);
  }
});

test('근거 확인: PDF · 스크립트가 그리는 화면 · 너무 짧은 인용은 확인 못 함, 없는 쪽은 열리지 않음', async () => {
  const { 근거확인기 } = await 부르기('lib/근거확인.mjs');
  const 확인기 = 근거확인기({ 선택: 시험선택() });
  assert.equal((await 확인기.사실(사실('/file.pdf'))).check, '확인 못 함');
  assert.equal((await 확인기.사실(사실('/script'))).check, '확인 못 함');
  assert.equal((await 확인기.사실(사실('/notice/15', '마감'))).check, '확인 못 함');
  assert.equal((await 확인기.사실(사실('/gone'))).check, '열리지 않음');
});

test('근거 확인: 메타데이터 주소(169.254.169.254) · 안쪽 이름으로 넘기거나 안쪽 IP로 풀리는 이름은 열지 않는다', async () => {
  const { 근거확인기 } = await 부르기('lib/근거확인.mjs');
  // 연결 실패도 「열리지 않음」이라 결과만으로는 막았는지 가릴 수 없다 — 이름 풀기와 붙기(한 걸음)를 적어 막힌 곳으로는 묻지도 붙지도 않았음을 본다.
  const 물은이름 = [], 붙은곳 = [];
  const 적는선택 = (풀린) => ({
    lookup: (이름, 옵션, cb) => { 물은이름.push(이름); cb(null, 풀린); },
    걸음: (u, 주소들, 옵션) => { 붙은곳.push(u.href); return 공개쪽.한걸음(u, 주소들, 옵션); },
  });
  const 확인기 = 근거확인기({ 선택: { ...시험선택(), ...적는선택([{ address: '127.0.0.1', family: 4 }]) } });
  const 앞 = 받은요청.length;
  assert.equal((await 확인기.사실(사실('/to-meta'))).check, '열리지 않음');
  assert.equal((await 확인기.사실(사실('/to-internal'))).check, '열리지 않음');
  assert.deepEqual(받은요청.slice(앞).map((r) => r.url), ['/to-meta', '/to-internal'], '넘긴 곳으로는 아무것도 가지 않는다');
  assert.deepEqual(붙은곳, [주소('/to-meta'), 주소('/to-internal')], '넘긴 곳(메타데이터 주소 · 안쪽 이름)으로는 붙지 않는다');
  assert.deepEqual([...new Set(물은이름)], ['gongmo.synk-qa.kr'], '넘긴 곳의 이름은 풀지도 않는다');
  // 이름이 10.x로 풀리면(기본 주소 검사) 붙지 않는다
  물은이름.length = 0;
  붙은곳.length = 0;
  const 안쪽 = 근거확인기({ 선택: 적는선택([{ address: '10.0.0.5', family: 4 }]) });
  assert.equal((await 안쪽.사실({ name: '마감', value: '2026-12-20', sourceUrl: 'https://intra.synk-qa.kr/notice', quote: '접수 마감 2026년 12월 20일' })).check, '열리지 않음');
  assert.deepEqual([물은이름, 붙은곳], [['intra.synk-qa.kr'], []], '안쪽 IP로 풀리는 이름에는 붙지 않는다');
  // 숫자 주소 · 자격이 든 주소는 처음부터 열지 않는다(이름도 묻지 않는다)
  물은이름.length = 0;
  for (const 나쁜 of ['http://169.254.169.254/latest/meta-data/', 'http://user:pw@gongmo.synk-qa.kr/notice']) {
    assert.equal((await 안쪽.사실({ name: '마감', value: 'x', sourceUrl: 나쁜, quote: '접수 마감 2026년 12월 20일' })).check, '열리지 않음', 나쁜);
  }
  assert.deepEqual([물은이름, 붙은곳], [[], []], '숫자 주소 · 자격 주소는 이름도 묻지 않고 붙지도 않는다');
});

test('근거 확인: EUC-KR 쪽(머리말 charset · meta charset)도 읽어 인용을 찾는다', async () => {
  const { 근거확인기 } = await 부르기('lib/근거확인.mjs');
  const 확인기 = 근거확인기({ 선택: 시험선택() });
  assert.equal(euc로('접수 마감').length, 9, 'EUC-KR 표가 만들어졌다');
  assert.equal((await 확인기.사실(사실('/euc'))).check, '확인됨');
  assert.equal((await 확인기.사실(사실('/euc-meta'))).check, '확인됨');
});

test('카드들확인: 근거 주소가 있는 사실만 보고, 한 바퀴 주소 한도를 넘은 것은 다음 바퀴로 미루며, 열리지 않음은 6시간 뒤 세 번까지 다시 연다', async () => {
  const { 근거확인기, 카드들확인, 확인끝났나 } = await 부르기('lib/근거확인.mjs');
  const 지금 = Date.UTC(2026, 11, 3, 1);
  const 카드 = { id: 'contest:a', facts: [사실('/notice/15'), 사실('/gone', '접수 마감', { name: '접수' }), { name: '갈래', value: '공모전', sourceUrl: null, quote: null }, 사실('/euc', '접수 마감 2026년 12월 20일', { name: '제출' })] };
  const 바뀐 = await 카드들확인([카드], 근거확인기({ 한도: 2, 선택: 시험선택() }), { 지금 });
  assert.deepEqual(바뀐, ['contest:a']);
  assert.deepEqual(카드.facts.map((f) => f.check ?? null), ['확인됨', '열리지 않음', null, null], '한도(2)를 넘은 세 번째 주소는 이번에 보지 않는다');
  assert.equal(확인끝났나(카드), false);
  assert.equal(카드.facts[0].checkedAt, new Date(지금).toISOString());
  assert.equal(카드.facts[0].tries, 1);

  // 다음 바퀴(1시간 뒤): 남은 것만 보고, 열리지 않음은 아직 다시 열지 않는다
  await 카드들확인([카드], 근거확인기({ 선택: 시험선택() }), { 지금: 지금 + 3600e3 });
  assert.deepEqual(카드.facts.map((f) => f.check ?? null), ['확인됨', '열리지 않음', null, '확인됨']);
  assert.equal(카드.facts[1].tries, 1);
  assert.equal(확인끝났나(카드), true, '열리지 않음도 한 번은 확인한 것이다');

  // 6시간이 지나면 열리지 않음만 다시 연다 — 세 번까지
  let t = 지금;
  for (const 기대 of [2, 3, 3]) {
    t += 7 * 3600e3;
    await 카드들확인([카드], 근거확인기({ 선택: 시험선택() }), { 지금: t });
    assert.equal(카드.facts[1].tries, 기대);
  }
  assert.equal(카드.facts[0].tries, 1, '확인된 사실은 다시 열지 않는다');
});

test('1단계 거르기: 공식 원문에서 확인한 지난 마감은 지남, 확인 못 했으면 딱지만, 공식 원문의 AI 금지는 거르고, 근거 주소가 없거나 사람이 「안 씀」이면 다시 올리지 않는다', async () => {
  const { 일단계, 근거있나 } = await 부르기('lib/거르기.mjs');
  const 오늘 = '2026-12-03';
  const 공식 = 'https://gongmo.synk-qa.kr/notice/15';
  const 카드 = (덧 = {}) => ({ section: 'contest', title: '2026 AI 영상 공모전', url: null, officialUrl: 공식, deadline: '2026-12-20', aiClause: 'allowed', facts: [], ...덧 });
  const 마감사실 = (check, checkedUrl = 공식) => ({ name: '마감', value: '2026-11-30', sourceUrl: checkedUrl, quote: '접수 마감 2026년 11월 30일', check, checkedUrl });

  assert.deepEqual(일단계(카드(), { 오늘 }), { status: 'pending', reason: null, labels: [] });
  assert.equal(일단계(카드({ deadline: '2026-11-30', facts: [마감사실('확인됨')] }), { 오늘 }).status, 'expired');
  // 같은 사이트 다른 쪽에서 확인해도 공식 원문이다(넘긴 끝 주소 기준) · 모음 사이트에서 확인한 것은 공식이 아니다
  assert.equal(일단계(카드({ deadline: '2026-11-30', facts: [마감사실('확인됨', 'https://www.gongmo.synk-qa.kr/board/view?id=15')] }), { 오늘 }).status, 'expired');
  const 모음 = 일단계(카드({ deadline: '2026-11-30', facts: [마감사실('확인됨', 'https://www.contestkorea.com/sub/view.php?int_gbn=1&Txt_bcode=1')] }), { 오늘 });
  assert.equal(모음.status, 'pending');
  assert.deepEqual(모음.labels, ['마감이 지난 것으로 보이나 공식 원문에서 확인하지 못했어요.']);
  assert.equal(일단계(카드({ deadline: '2026-11-30', facts: [마감사실('인용 없음')] }), { 오늘 }).status, 'pending');

  const 금지 = { name: 'AI 조항', value: '생성형 AI 사용 불가', sourceUrl: 공식, quote: '생성형 AI를 활용한 작품은 접수하지 않습니다', check: '확인됨', checkedUrl: 공식 };
  assert.deepEqual(일단계(카드({ aiClause: 'prohibited', facts: [금지] }), { 오늘 }), { status: 'filtered', reason: '공식 원문이 생성형 AI 사용을 금지해요.', labels: [] });
  const 금지미확인 = 일단계(카드({ aiClause: 'prohibited', facts: [{ ...금지, check: '열리지 않음' }] }), { 오늘 });
  assert.deepEqual([금지미확인.status, 금지미확인.labels], ['pending', ['AI 사용 금지로 보이나 공식 원문에서 확인하지 못했어요.']]);

  const 맨손 = 카드({ officialUrl: null, facts: [{ name: '마감', value: '2026-12-20', sourceUrl: null, quote: null }] });
  assert.equal(근거있나(맨손), false);
  assert.deepEqual(일단계(맨손, { 오늘 }), { status: 'filtered', reason: '근거 주소가 하나도 없어요.', labels: [] });
  assert.deepEqual(일단계(카드({ decision: { status: '안 씀' } }), { 오늘 }), { status: null, reason: null, labels: [] });
  // 콘텐츠 칸은 마감 · AI 조항으로 거르지 않는다
  assert.equal(일단계(카드({ section: 'content', deadline: '2026-11-01', aiClause: 'prohibited' }), { 오늘 }).status, 'pending');
});

test('1단계 거르기: 「확인됨」이어도 인용이 이번 회차의 그 사실을 말할 때만 자동으로 거른다 — 마감 인용에는 카드의 마감이 연도까지, AI 금지 인용에는 AI라는 말이 있고 공식 공고 쪽 자체에서 확인했어야 한다', async () => {
  const { 일단계, 날짜적힘 } = await 부르기('lib/거르기.mjs');
  const 오늘 = '2026-12-03';
  const 공식 = 'https://gongmo.synk-qa.kr/notice/2026';
  const 작년쪽 = 'https://gongmo.synk-qa.kr/notice/2025';
  const 카드 = (덧 = {}) => ({ section: 'contest', title: '2026 AI 영상 공모전', url: null, officialUrl: 공식, deadline: '2026-11-30', aiClause: 'allowed', facts: [], ...덧 });
  // 같은 기관의 작년 공고에서 확인한 「접수 마감 2025-11-30」은 2026-11-30 마감의 근거가 아니다(실제 마감이 12-31이어도 지남으로 거르던 것)
  const 작년마감 = { name: '마감', value: '2026-11-30', sourceUrl: 작년쪽, quote: '접수 마감 2025-11-30', check: '확인됨', checkedUrl: 작년쪽 };
  const r = 일단계(카드({ facts: [작년마감] }), { 오늘 });
  assert.deepEqual([r.status, r.labels], ['pending', ['마감이 지난 것으로 보이나 공식 원문에서 확인하지 못했어요.']]);
  assert.equal(일단계(카드({ facts: [{ ...작년마감, sourceUrl: 공식, checkedUrl: 공식, quote: '접수 마감 11월 30일' }] }), { 오늘 }).status, 'pending', '연도가 없는 인용으로도 거르지 않는다');
  assert.equal(일단계(카드({ facts: [{ ...작년마감, sourceUrl: 공식, checkedUrl: 공식, quote: '접수 마감 2026. 11. 30.(월) 18:00' }] }), { 오늘 }).status, 'expired');
  for (const q of ['접수 마감 2026년 11월 30일', '2026. 10. 1.(수) ~ 2026. 11. 30.(일)', '마감 2026-11-30 18:00', 'Deadline: November 30, 2026', 'Entries close 30 Nov 2026']) assert.equal(날짜적힘(q, '2026-11-30'), true, q);
  for (const q of ['접수 마감 2025-11-30', '접수 마감 11월 30일', '2026. 10. 1. ~ 11. 30.', '마감 2026-11-300']) assert.equal(날짜적힘(q, '2026-11-30'), false, q);

  // AI 금지: 작년 공고 쪽에서 확인한 인용 · AI를 말하지 않는 인용으로는 거르지 않는다
  const 금지 = { name: 'AI 조항', value: '생성형 AI 사용 불가', sourceUrl: 공식, quote: '생성형 AI를 활용한 작품은 접수하지 않습니다', check: '확인됨', checkedUrl: 공식 };
  const ai = (f) => 일단계(카드({ deadline: '2026-12-31', aiClause: 'prohibited', facts: [f] }), { 오늘 });
  assert.equal(ai(금지).status, 'filtered');
  const 작년 = ai({ ...금지, sourceUrl: 작년쪽, checkedUrl: 작년쪽 });
  assert.deepEqual([작년.status, 작년.labels], ['pending', ['AI 사용 금지로 보이나 공식 원문에서 확인하지 못했어요.']], '같은 기관의 작년 공고 쪽');
  assert.equal(ai({ ...금지, quote: '작품은 한 사람이 한 편만 접수합니다' }).status, 'pending', 'AI를 말하지 않는 인용');
  assert.equal(ai({ ...금지, checkedUrl: 'https://www.gongmo.synk-qa.kr/board/view?id=2026' }).status, 'filtered', '공식 주소에서 넘겨진 끝 주소로 확인해도 근거 주소가 공식 공고면 같은 쪽이다');
});
