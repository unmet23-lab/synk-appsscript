'use strict';
// 수집 서버 라디오 소재 시험(12-04 유호님 「글로벌 AI 기술 · 오픈소스 충격(도화선) × 한국 정책 · 산업 대응과 고찰(본론 토론)」).
// 카드 스키마의 토론 칸이 엄격 꼴이고, 카드 검사 · 맞추기 · 판 줄 · 판정 눈가림 · 요청문 · 예약표 · 내보내기가
// synkbrief 롱폼 라디오 소재를 출처별로 나눠 모으고 다섯 갈래(①~⑤)로 싣는지 본다. 토론 칸과 화면 자료는 라디오 일의 카드에만 남고
// 다른 일의 카드는 줄 · 선별 · 판 · 내보내기 어디에서도 비우는지, 라디오 md와 카드 JSON이 늘 같은 원문의 짝인지도 본다. 바깥 인터넷을 열지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const 코드 = path.resolve(__dirname, '../tools/수집서버');
const 부르기 = (상대) => import(pathToFileURL(path.join(코드, 상대)).href);
const 워크스페이스 = require('../docs/마케팅/온라인마케팅지도/engagement/company/collected.mjs');

const 라디오일 = Object.freeze({ 라디오: true }); // 라디오 일(목록의 export가 radio-md)의 답으로 맞춘다
const 안건 = '국가 AI 모델은 오픈소스로 공개해야 한다';
const 토론 = (덧 = {}) => ({
  motion: 안건,
  keyFacts: [
    { text: '새 공개 모델이 벤치마크 82.1점', url: 'https://models.synk-qa.kr/card/a', date: '2026-12-02' },
    { text: '주소 없는 수치', url: null, date: '2026-12-02' },
    { text: '발표일 모르는 수치', url: 'https://models.synk-qa.kr/card/b', date: '12월 초' },
  ],
  policy: [
    { where: '한국', text: '국가 AI 모델 사업 2차 선정', url: 'https://policy.synk-qa.kr/kr/1' },
    { where: 'EU', text: 'AI법 범용 모델 의무 시행', url: 'https://policy.synk-qa.kr/eu/1' },
    { where: 'Brazil', text: '브라질 AI 법안', url: null },
    { where: null, text: '나라 모름', url: null },
  ],
  sideA: [{ text: '공개해야 생태계가 큰다', url: 'https://forum.synk-qa.kr/a/1' }, { text: '', url: null }],
  sideB: [{ text: '빅테크 종속을 키운다', url: 'https://forum.synk-qa.kr/b/1' }],
  fit: ' Strong ',
  fitWhy: '정책 수단을 두고 갈린다',
  ...덧,
});
const 라디오카드 = (덧 = {}) => ({
  section: 'content', title: '국가 AI 모델 오픈소스 공개 논쟁', url: null, officialUrl: 'https://policy.synk-qa.kr/kr/1', organizer: 'synkbrief', round: null,
  summary: '국가 AI 모델을 공개할지 두고 의견이 갈린다', facts: [{ name: '갈래', value: '롱폼 라디오', sourceUrl: null, quote: null }],
  deadline: null, eligibility: null, aiClause: null, whyUs: '공개와 보호 가운데 무엇이 나은지 묻는다', debate: null, ...덧,
});
const 화면자료 = () => [
  { url: 'https://blog.synk-qa.kr/launch/demo.mp4', type: 'video', label: '새 모델 코딩 데모', sourceName: '가상 AI 회사 공식 블로그' },
  { url: 'https://github.synk-qa.kr/org/repo/raw/demo.gif', type: 'GIF ', label: 'README 시연', sourceName: '' },
  { url: 'https://policy.synk-qa.kr/roadmap.png', type: 'chart', label: '로드맵 표(12쪽)', sourceName: '과학기술정보통신부' },
  { url: 'https://policy.synk-qa.kr/report', type: 'table', label: '확장자도 갈래도 모르는 자료', sourceName: '기관' },
  { url: 'https://blog.synk-qa.kr/launch/demo.mp4', type: 'video', label: '같은 주소 두 번', sourceName: '중복' },
  { url: 'https://forum.synk-qa.kr/clip/1', type: 'video', label: '', sourceName: '무슨 화면인지 없음' },
  { url: 'javascript:alert(1)', type: 'image', label: '틀린 주소', sourceName: 'x' },
];
/** 모델이 토론 칸과 화면 자료를 채워 보낸 카드(칸 · 제목 · 공식 주소와 덧붙인 칸만 바꾼다. 주지 않으면 라디오 카드 그대로). */
const 채운카드 = (section = 'content', title = '국가 AI 모델 오픈소스 공개 논쟁', officialUrl = 'https://policy.synk-qa.kr/kr/1', 덧 = {}) =>
  라디오카드({ section, title, officialUrl, debate: 토론(), mediaRefs: 화면자료(), ...덧 });
const 시각 = (일, 시 = 0, 분 = 0) => Date.UTC(2026, 11, 일, 시, 분);
const iso = (ms) => new Date(ms).toISOString();
const 토론이름 = ['토론 안건', '핵심 사실', '정책 비교', '입장 A(속도와 도입)', '입장 B(신중과 보호)', '토론 적합'];
const 라디오줄이름 = [...토론이름, '화면 자료'];
const 라디오줄있나 = (row) => row.facts.some((f) => 라디오줄이름.includes(f.label));
const 라디오md줄 = /^- (토론 안건|[①-⑤]|화면 자료)/m;
const 읽기JSON = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));
const 못읽음 = async () => ({ 됨: false, 까닭: '시험은 바깥을 열지 않는다' });

function 임시뿌리(t, 앞) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 앞));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
/** 내보내기에 넣는 원문(선별이 보관한 꼴의 칸만). */
const 내보낼원문 = (일, slot, cards = []) => ({ job: 일.id, who: 일.who, model: null, slot: iso(slot), finishedAt: null, status: 'ok', code: null, redacted: 0, text: '보고', cards });
/** 받은 편지함의 편지(줄이 쓰는 synk-collect-raw/v1 꼴). */
const 편지 = (일, slot, cards) => ({
  schema: 'synk-collect-raw/v1', job: 일.id, section: 일.section, who: 일.who, model: 일.who, slot: iso(slot), startedAt: iso(slot + 60e3), finishedAt: iso(slot + 10 * 60e3),
  promptSha: null, status: 'ok', code: null, text: '보고', cards, redacted: 0, usage: null,
});
const 편지넣기 = (뿌리, 줄, 이름, body) => { fs.mkdirSync(path.join(뿌리, 'inbox', 줄), { recursive: true }); fs.writeFileSync(path.join(뿌리, 'inbox', 줄, 이름), JSON.stringify(body)); };

/** 스키마의 모든 노드(뿌리 · properties · items와 그 밖의 하위 스키마)에서 anyOf · oneOf가 붙은 자리. */
function 조합자리(스키마) {
  const 자리 = [];
  (function 걷기(s, at) {
    if (Array.isArray(s)) { s.forEach((x, i) => 걷기(x, `${at}[${i}]`)); return; }
    if (!s || typeof s !== 'object') return;
    for (const k of ['anyOf', 'oneOf']) if (Object.hasOwn(s, k)) 자리.push(`${at}.${k}`);
    for (const [k, v] of Object.entries(s)) 걷기(v, `${at}.${k}`);
  })(스키마, '$');
  return 자리.sort();
}

test('카드 스키마: 모든 객체가 엄격 꼴(모든 칸 필수, 다른 칸 없음)이고 뿌리 · 배열 원소 · 속성 어디에도 anyOf · oneOf가 없으며, 토론 칸은 안건과 ① ~ ⑤ 갈래를 갖는다', () => {
  const 스키마 = JSON.parse(fs.readFileSync(path.join(코드, '카드스키마.json'), 'utf8'));
  const 객체들 = [];
  (function 걷기(s, at) {
    if (Array.isArray(s)) { s.forEach((x, i) => 걷기(x, `${at}[${i}]`)); return; }
    if (!s || typeof s !== 'object') return;
    if ([].concat(s.type).includes('object')) 객체들.push([at, s]);
    for (const [k, v] of Object.entries(s)) 걷기(v, `${at}.${k}`);
  })(스키마, '$');
  assert.equal(객체들.length, 9, 객체들.map(([at]) => at).join(', '));
  for (const [at, s] of 객체들) {
    assert.equal(s.additionalProperties, false, `${at} additionalProperties`);
    assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort(), `${at} required`);
  }
  assert.deepEqual(조합자리(스키마), [], 'OpenAI strict 꼴은 조합 낱말을 받지 않는다');
  // 검사가 속성 밖의 자리(뿌리 · 배열 원소)와 깊은 속성도 본다
  const 복사 = JSON.parse(JSON.stringify(스키마));
  복사.anyOf = [{ type: 'object' }];
  복사.properties.cards.items.properties.mediaRefs.items.anyOf = [{ type: 'null' }];
  복사.properties.cards.items.properties.debate.properties.keyFacts.items.properties.url.oneOf = [{ type: 'string' }];
  assert.deepEqual(조합자리(복사), [
    '$.anyOf', '$.properties.cards.items.properties.debate.properties.keyFacts.items.properties.url.oneOf', '$.properties.cards.items.properties.mediaRefs.items.anyOf',
  ].sort());
  const d = 스키마.properties.cards.items.properties.debate;
  assert.deepEqual(d.required, ['motion', 'keyFacts', 'policy', 'sideA', 'sideB', 'fit', 'fitWhy']);
  assert.deepEqual(d.properties.keyFacts.items.required, ['text', 'url', 'date']);
  assert.deepEqual(d.properties.policy.items.required, ['where', 'text', 'url']);
  assert.ok(스키마.properties.cards.items.required.includes('debate'));
  const m = 스키마.properties.cards.items.properties.mediaRefs;
  assert.ok(스키마.properties.cards.items.required.includes('mediaRefs'));
  assert.deepEqual(m.items.required, ['url', 'type', 'label', 'sourceName']);
  assert.deepEqual(m.items.properties.type.enum, ['video', 'gif', 'image']);
});

test('카드 검사 · 토론: ① 공식 주소 없는 사실은 빼고 발표일은 날짜 꼴만, ② 나라를 맞추고, ③ ④ 빈 글을 빼며, 아무것도 없으면 null', async () => {
  const { 토론맞추기, 카드맞추기, 정책나라맞추기, 카드한도 } = await 부르기('lib/카드검사.mjs');
  const d = 토론맞추기(토론());
  assert.equal(d.motion, 안건);
  assert.deepEqual(d.keyFacts, [
    { text: '새 공개 모델이 벤치마크 82.1점', url: 'https://models.synk-qa.kr/card/a', date: '2026-12-02' },
    { text: '발표일 모르는 수치', url: 'https://models.synk-qa.kr/card/b', date: null },
  ]);
  assert.deepEqual(d.policy.map((p) => [p.where, p.text]), [['kr', '국가 AI 모델 사업 2차 선정'], ['eu', 'AI법 범용 모델 의무 시행'], ['other', '브라질 AI 법안'], [null, '나라 모름']]);
  assert.deepEqual(d.sideA, [{ text: '공개해야 생태계가 큰다', url: 'https://forum.synk-qa.kr/a/1' }]);
  assert.deepEqual([d.fit, d.fitWhy], ['strong', '정책 수단을 두고 갈린다']);
  const 틀린적합 = 토론맞추기(토론({ fit: 'maybe' }));
  assert.deepEqual([틀린적합.fit, 틀린적합.fitWhy], [null, null], '적합도가 틀리면 까닭도 버린다');
  // 「찬반이 뚜렷함」은 양쪽에 주소 있는 근거가 있을 때만 남는다(5회차 GU7)
  for (const 쪽 of [{ sideA: [] }, { sideB: [{ text: '주소 없는 근거', url: null }] }]) {
    const 한쪽 = 토론맞추기(토론(쪽));
    assert.deepEqual([한쪽.fit, 한쪽.fitWhy], ['some', '정책 수단을 두고 갈린다'], JSON.stringify(쪽));
  }
  const 많이 = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const 큰 = 토론맞추기({
    motion: null, keyFacts: 많이(9, (i) => ({ text: `사실 ${i}`, url: `https://a.synk-qa.kr/${i}`, date: null })),
    policy: 많이(9, (i) => ({ where: 'us', text: `정책 ${i}`, url: null })), sideA: 많이(9, (i) => ({ text: `가 ${i}`, url: null })), sideB: [], fit: null, fitWhy: '버림',
  });
  assert.deepEqual([큰.keyFacts.length, 큰.policy.length, 큰.sideA.length, 큰.fitWhy], [카드한도.keyFacts, 카드한도.policy, 카드한도.debateSide, null]);
  assert.equal(토론맞추기({ motion: null, keyFacts: [], policy: [], sideA: [], sideB: [], fit: null, fitWhy: null }), null, '채우지 않은 토론 칸');
  assert.equal(토론맞추기({ keyFacts: [{ text: '주소 없음', url: null, date: '2026-12-01' }] }), null, '공식 주소 없는 사실만 있으면 비운 것과 같다');
  for (const 틀림 of [null, undefined, [], '안건', 3]) assert.equal(토론맞추기(틀림), null);
  assert.deepEqual(['US', 'united states', '중국', 'Japan', 'europe', '대한민국', 'Kor', 'India', ' ', 7].map(정책나라맞추기), ['us', 'us', 'cn', 'jp', 'eu', 'kr', 'kr', 'other', null, null]);
  const 카드 = 카드맞추기(라디오카드({ debate: 토론() }), 'content', 라디오일);
  assert.equal(카드.debate.motion, 안건);
  assert.equal(카드맞추기(라디오카드(), 'content', 라디오일).debate, null);
  assert.equal(카드맞추기(라디오카드({ debate: undefined }), 'content', 라디오일).debate, null);
});

test('카드 검사 · 라디오 일만(GPT K2): 토론 칸과 화면 자료는 라디오 일로 맞춘 카드에만 남고, 공모 · 정보 · 라디오가 아닌 콘텐츠 카드는 채워 와도 null과 빈 배열로 비워 판에서 사실이 밀리지 않는다', async () => {
  const { 카드맞추기, 답검사, 토론맞추기, 미디어맞추기 } = await 부르기('lib/카드검사.mjs');
  const { 줄만들기 } = await 부르기('lib/판만들기.mjs');
  const 공모 = 채운카드('contest', '2026 AI 영상 공모전', 'https://gongmo.synk-qa.kr/notice/15', {
    organizer: '가상 문화재단', deadline: '2026-12-20',
    facts: Array.from({ length: 16 }, (_, i) => ({ name: i ? `사실 ${i}` : '마감', value: i ? `값 ${i}` : '2026-12-20', sourceUrl: null, quote: null })),
  });
  for (const [card, 칸, 옵션, 이름] of [
    [공모, 'contest', undefined, '공모(알림 없음)'], [채운카드('info', '유학생 시간제 취업 안내', 'https://info.synk-qa.kr/1'), 'info', {}, '정보'],
    [채운카드(), 'content', undefined, '콘텐츠(알림 없음)'], [채운카드(), 'content', { 라디오: false }, '라디오 아님'], [채운카드(), 'content', { 라디오: 'yes' }, '참 아닌 값'],
  ]) {
    const c = 카드맞추기(card, 칸, 옵션);
    assert.deepEqual([c.section, c.debate, c.mediaRefs], [칸, null, []], 이름);
  }
  const r = 카드맞추기(채운카드(), 'content', 라디오일);
  assert.deepEqual([r.debate, r.mediaRefs], [토론맞추기(토론()), 미디어맞추기(화면자료())], '라디오 일의 카드는 두 칸을 남긴다');
  const 답 = { report: '보고', unavailable: [], cards: [채운카드(), 공모] };
  const 일반 = 답검사(답, 'content');
  assert.deepEqual(일반.cards.map((c) => [c.debate, c.mediaRefs]), [[null, []]], '라디오 일이 아닌 답(칸이 다른 카드는 버린다)');
  assert.equal(일반.버린수, 1);
  assert.deepEqual(답검사(답, 'content', 라디오일).cards.map((c) => [c.debate?.motion, c.mediaRefs.length]), [[안건, 3]], '라디오 일의 답');
  // 판 줄: 공모 카드에 토론 줄 · 화면 자료 줄이 끼지 않아 사실 16줄 한도에서 사실이 밀리지 않는다
  const at = iso(시각(4, 3));
  const row = 줄만들기({ ...카드맞추기(공모, 'contest'), id: 'contest-1', firstSeenAt: at, lastSeenAt: at, changedAt: at, foundBy: ['gpt'], sources: [] });
  assert.equal(row.facts.length, 16);
  assert.ok(!라디오줄있나(row));
  assert.deepEqual([row.facts[0].label, row.facts[1].label, row.facts[15].label], ['주최', '마감', '사실 14']);
});

test('맞추기 · 토론: 토론 칸은 한 덩이로 다니고, 비어 있던 카드만 뒤에 온 카드의 토론으로 채운다', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const { 카드맞추기, 토론맞추기 } = await 부르기('lib/카드검사.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 카드맞추기(라디오카드(), 'content', 라디오일), { who: 'grok', now: 시각(3) });
  assert.equal(묶음.cards[a.id].debate, null);
  const b = 합치기(묶음, 카드맞추기(라디오카드({ debate: 토론() }), 'content', 라디오일), { who: 'gpt', now: 시각(4) });
  assert.deepEqual([b.id, b.새카드], [a.id, false]);
  const 처음토론 = 토론맞추기(토론());
  assert.deepEqual(묶음.cards[a.id].debate, 처음토론, '빈 토론 칸은 뒤에 온 토론 한 덩이로 채운다');
  // 안건부터 근거 · 적합까지 모두 다른 토론을 가진 같은 카드
  const 다른토론 = {
    motion: '다른 안건', keyFacts: [{ text: '다른 수치', url: 'https://other.synk-qa.kr/fact', date: '2026-12-03' }],
    policy: [{ where: 'us', text: '다른 정책', url: 'https://other.synk-qa.kr/policy' }],
    sideA: [{ text: '섞이면 안 되는 근거 A', url: 'https://other.synk-qa.kr/a' }], sideB: [{ text: '섞이면 안 되는 근거 B', url: 'https://other.synk-qa.kr/b' }],
    fit: 'weak', fitWhy: '다른 까닭',
  };
  const c = 합치기(묶음, 카드맞추기(라디오카드({ debate: 다른토론 }), 'content', 라디오일), { who: 'muse', now: 시각(5) });
  assert.deepEqual([c.id, c.새카드, c.바뀜, Object.keys(묶음.cards).length], [a.id, false, false, 1], '같은 카드로 합치고(따로 두지 않는다) 토론만 다르면 다시 판정하지 않는다');
  assert.deepEqual(묶음.cards[a.id].debate, 처음토론, '있는 토론 칸을 덮지도, 두 카드의 근거를 섞지도 않는다');
  assert.deepEqual(묶음.cards[a.id].foundBy, ['grok', 'gpt', 'muse']);
});

test('판 줄 · 토론: 안건 · 핵심 사실(발표일) · 정책 비교(나라) · 입장 A · 입장 B · 적합을 여섯 줄까지 싣고, 사실이 많고 근거가 길어도 줄은 16개 · 값은 300자 안이며 워크스페이스 검사를 통과한다', async () => {
  const { 줄만들기, 토론줄 } = await 부르기('lib/판만들기.mjs');
  const { 토론맞추기, 미디어맞추기 } = await 부르기('lib/카드검사.mjs');
  const d = 토론맞추기(토론());
  const 줄 = 토론줄(d);
  assert.deepEqual(줄.map((f) => f.label), 토론이름);
  assert.equal(줄[0].value, 안건);
  assert.deepEqual([줄[1].value, 줄[1].source], ['새 공개 모델이 벤치마크 82.1점 (2026-12-02 발표) / 발표일 모르는 수치', 'https://models.synk-qa.kr/card/a']);
  assert.equal(줄[2].value, '한국: 국가 AI 모델 사업 2차 선정 / EU: AI법 범용 모델 의무 시행 / 그 밖: 브라질 AI 법안 / 나라 모름');
  assert.deepEqual([줄[3].source, 줄[4].source], ['https://forum.synk-qa.kr/a/1', 'https://forum.synk-qa.kr/b/1']);
  assert.equal(줄[5].value, '찬반이 뚜렷해요. 정책 수단을 두고 갈린다');
  for (const f of 줄) assert.ok(!/[·—]/.test(f.label), `화면 이름에 가운뎃점 · 줄표를 쓰지 않는다: ${f.label}`);
  assert.deepEqual(토론줄(null), []);
  assert.deepEqual(토론줄(토론맞추기({ fit: 'weak', fitWhy: null })).map((f) => [f.label, f.value]), [['토론 적합', '찬반이 약해요']]);

  const at = iso(시각(4, 3));
  const 카드 = {
    ...라디오카드({ debate: d }), id: 'radio-card-1', url: 'https://forum.synk-qa.kr/a/1', firstSeenAt: at, lastSeenAt: at, changedAt: at, foundBy: ['gpt'], sources: [],
    mediaRefs: [{ url: 'https://blog.synk-qa.kr/launch/demo.mp4', type: 'video', label: '새 모델 코딩 데모', sourceName: '가상 AI 회사 공식 블로그' }],
    facts: Array.from({ length: 16 }, (_, i) => ({ name: i ? `사실 ${i}` : '갈래', value: i ? `값 ${i}` : '롱폼 라디오', sourceUrl: null, quote: null })),
  };
  const row = 줄만들기(카드);
  assert.equal(row.facts.length, 16);
  assert.deepEqual(row.facts.slice(0, 2).map((f) => f.label), ['브랜드', '갈래']);
  assert.deepEqual(row.facts.slice(-7).map((f) => f.label), 라디오줄이름, '토론 줄과 화면 자료 줄은 자리를 먼저 잡는다');
  assert.doesNotThrow(() => 워크스페이스.collectedRow(row, 0));
  const 토론없는줄 = 줄만들기({ ...카드, debate: null, mediaRefs: [] });
  assert.equal(토론없는줄.facts.length, 16);
  assert.ok(!라디오줄있나(토론없는줄));

  // 길이: 카드 한도(근거 200자, 화면 설명 200자, 출처 80자) 안의 글도 갈래마다 이으면 300자를 넘는다. 줄 값은 300자에서 자른다
  const 긴글 = (머리, n) => `${머리} ${'가'.repeat(n)}`;
  const 다섯 = (f) => Array.from({ length: 5 }, (_, i) => f(i));
  const 긴토론 = 토론맞추기({
    motion: 긴글('안건', 190), keyFacts: 다섯((i) => ({ text: 긴글(`사실 ${i}`, 180), url: `https://models.synk-qa.kr/card/${i}`, date: '2026-12-02' })),
    policy: 다섯((i) => ({ where: 'kr', text: 긴글(`정책 ${i}`, 180), url: null })),
    sideA: 다섯((i) => ({ text: 긴글(`가 ${i}`, 180), url: null })), sideB: 다섯((i) => ({ text: 긴글(`나 ${i}`, 180), url: null })),
    fit: 'strong', fitWhy: 긴글('까닭', 190),
  });
  const 긴화면 = 미디어맞추기(다섯((i) => ({ url: `https://blog.synk-qa.kr/${i}.png`, type: 'image', label: 긴글(`그림 ${i}`, 190), sourceName: '나'.repeat(90) })));
  assert.ok(긴토론.keyFacts.map((x) => x.text).join(' / ').length > 300 && 긴화면.map((m) => m.label).join(' / ').length > 300, '이으면 300자를 넘는 근거');
  const 긴줄 = 줄만들기({ ...카드, debate: 긴토론, mediaRefs: 긴화면 });
  assert.equal(긴줄.facts.length, 16);
  for (const f of 긴줄.facts) assert.ok(f.value.length <= 300 && f.label.length <= 40, `${f.label}: ${f.value.length}자`);
  const 길이 = Object.fromEntries(긴줄.facts.filter((f) => 라디오줄이름.includes(f.label)).map((f) => [f.label, f.value.length]));
  assert.deepEqual(Object.keys(길이), 라디오줄이름);
  for (const 이름 of ['핵심 사실', '정책 비교', '입장 A(속도와 도입)', '입장 B(신중과 보호)', '화면 자료']) assert.equal(길이[이름], 300, `${이름}은 300자에서 자른다`);
  assert.doesNotThrow(() => 워크스페이스.collectedRow(긴줄, 0));
});

test('카드 검사 · 화면 자료(mediaRefs): 주소 · 무슨 화면인지가 있는 것만, 같은 주소는 한 번, 갈래는 아는 확장자를 따르고 확장자로 모를 때만 적은 갈래를 쓰며, 출처 이름은 비면 사이트 이름으로 채우되 80자까지', async () => {
  const { 미디어맞추기, 카드맞추기, 카드한도 } = await 부르기('lib/카드검사.mjs');
  assert.deepEqual(미디어맞추기(화면자료()), [
    { url: 'https://blog.synk-qa.kr/launch/demo.mp4', type: 'video', label: '새 모델 코딩 데모', sourceName: '가상 AI 회사 공식 블로그' },
    { url: 'https://github.synk-qa.kr/org/repo/raw/demo.gif', type: 'gif', label: 'README 시연', sourceName: 'github.synk-qa.kr' },
    { url: 'https://policy.synk-qa.kr/roadmap.png', type: 'image', label: '로드맵 표(12쪽)', sourceName: '과학기술정보통신부' },
  ]);
  // 적은 갈래가 스키마에 있는 값이어도 확장자와 어긋나면 확장자를 따른다(GPT K4): .mp4를 그림으로 싣지 않는다
  assert.deepEqual(미디어맞추기([
    { url: 'https://cdn.synk-qa.kr/launch/demo.MP4?raw=1', type: 'image', label: 'mp4에 그림이라고 적음', sourceName: '출시 글' },
    { url: 'https://cdn.synk-qa.kr/launch/loop.gif', type: 'video', label: 'gif에 영상이라고 적음', sourceName: '출시 글' },
    { url: 'https://cdn.synk-qa.kr/report/chart.webp', type: 'gif', label: 'webp에 GIF라고 적음', sourceName: '기관' },
    { url: 'https://x.synk-qa.kr/status/1', type: 'Video', label: '확장자 없는 시연 클립', sourceName: 'X' },
    { url: 'https://x.synk-qa.kr/status/2', type: 'audio', label: '확장자도 갈래도 모름', sourceName: 'X' },
  ]).map((m) => [m.label, m.type]), [['mp4에 그림이라고 적음', 'video'], ['gif에 영상이라고 적음', 'gif'], ['webp에 GIF라고 적음', 'image'], ['확장자 없는 시연 클립', 'video']]);
  // 출처 이름은 받은 것도, 사이트 이름으로 채운 것도 80자까지(GPT K5)
  const 긴호스트 = `${'a'.repeat(60)}.${'b'.repeat(60)}.synk-qa.kr`;
  const [긴곳, 긴이름] = 미디어맞추기([
    { url: `https://www.${긴호스트}/clip.mp4`, type: 'video', label: '긴 사이트 이름', sourceName: '  ' },
    { url: 'https://blog.synk-qa.kr/a.png', type: 'image', label: '긴 출처 이름', sourceName: '가'.repeat(100) },
  ]);
  assert.equal(긴곳.sourceName, 긴호스트.slice(0, 카드한도.sourceName), 'www.를 뗀 사이트 이름을 80자에서 자른다');
  assert.equal(긴이름.sourceName, '가'.repeat(카드한도.sourceName));
  const 많이 = Array.from({ length: 9 }, (_, i) => ({ url: `https://blog.synk-qa.kr/${i}.png`, type: 'image', label: `그림 ${i}`, sourceName: '블로그' }));
  assert.equal(미디어맞추기(많이).length, 카드한도.mediaRefs);
  // 같은 파일의 다른 재생 구간 · 쪽은 다른 자료로 남기고, 그 밖의 # 조각은 지운다(5회차 GQ5 · GU5)
  const 자리 = (url) => ({ url, type: 'video', label: `자리 ${url}`, sourceName: '블로그' });
  assert.deepEqual(미디어맞추기(['https://blog.synk-qa.kr/v.mp4#t=10,20', 'https://blog.synk-qa.kr/v.mp4#t=40,52&autoplay=1', 'https://blog.synk-qa.kr/v.mp4#t=10,20',
    'https://policy.synk-qa.kr/r.pdf#page=4', 'https://blog.synk-qa.kr/v.mp4#intro'].map(자리)).map((m) => m.url),
  ['https://blog.synk-qa.kr/v.mp4#t=10,20', 'https://blog.synk-qa.kr/v.mp4#t=40,52', 'https://policy.synk-qa.kr/r.pdf#page=4', 'https://blog.synk-qa.kr/v.mp4']);
  // 한 X 게시물의 그래프 두 장은 다른 자료다(계정 이름은 지우고 몇째인지는 남긴다, GB7)
  assert.deepEqual(미디어맞추기(['https://x.com/synk_qa/status/1234567890123456789/photo/1', 'https://x.com/synk_qa/status/1234567890123456789/photo/2?s=20',
    'https://twitter.com/i/status/1234567890123456789/video/1', 'https://x.com/synk_qa/status/1234567890123456789', 'https://x.com/i/status/1234567890123456789/photo/2'].map(자리)).map((m) => m.url),
  ['photo=1', 'photo=2', 'video=1'].map((x) => `https://x.com/i/status/1234567890123456789#${x}`).concat('https://x.com/i/status/1234567890123456789'));
  for (const 틀림 of [null, undefined, {}, '주소', [null, 3, []]]) assert.deepEqual(미디어맞추기(틀림), []);
  assert.deepEqual(카드맞추기(라디오카드({ mediaRefs: 화면자료() }), 'content', 라디오일).mediaRefs.map((m) => m.type), ['video', 'gif', 'image']);
  assert.deepEqual(카드맞추기(라디오카드(), 'content', 라디오일).mediaRefs, [], '화면 자료가 없는 카드는 빈 배열');
});

test('카드 검사 · 주소(5회차 GU4): X 게시물은 어디에 적혀 와도 계정 이름을 뺀 번호 주소로 남기고, X의 다른 주소와 다른 사이트는 그대로 둔다', async () => {
  const { 주소, 카드맞추기 } = await 부르기('lib/카드검사.mjs');
  const 번호 = '1863201112223334445';
  for (const u of [`https://x.com/some_person/status/${번호}`, `https://twitter.com/some_person/status/${번호}?s=20`, `https://www.x.com/some_person/status/${번호}/photo/1`,
    `https://mobile.twitter.com/some_person/status/${번호}#m`, `https://x.com/i/status/${번호}`]) assert.equal(주소(u), `https://x.com/i/status/${번호}`, u);
  for (const u of ['https://x.com/OpenAI', `https://notx.com/some/status/${번호}`, 'https://blog.synk-qa.kr/x.com/a/status/1']) assert.equal(주소(u), u);
  const 글 = `https://x.com/some_person/status/${번호}`;
  const c = 카드맞추기(라디오카드({ url: 글, officialUrl: 글, facts: [{ name: '반응', value: '좋아요 100', sourceUrl: 글, quote: null }], mediaRefs: [{ url: 글, type: 'video', label: '시연 클립', sourceName: 'X' }],
    debate: 토론({ sideA: [{ text: '빨리 열어야 한다', url: 글 }] }) }), 'content', 라디오일);
  assert.ok(!JSON.stringify(c).includes('some_person'));
  assert.deepEqual([c.url, c.facts[0].sourceUrl, c.mediaRefs[0].url, c.debate.sideA[0].url], Array(4).fill(`https://x.com/i/status/${번호}`));
});

test('맞추기 · 판 줄 · 내보내기 · 화면 자료: 찾은 쪽마다 모아 5개까지(내용이 바뀐 것으로 치지 않는다), 워크스페이스에는 한 줄, 내보내기에는 자료마다 출처와 주소', async () => {
  const { 합치기 } = await 부르기('lib/맞추기.mjs');
  const { 카드맞추기 } = await 부르기('lib/카드검사.mjs');
  const { 화면자료줄 } = await 부르기('lib/판만들기.mjs');
  const { 화면자료md } = await 부르기('lib/내보내기.mjs');
  const 묶음 = { cards: {}, aliases: {} };
  const a = 합치기(묶음, 카드맞추기(라디오카드({ mediaRefs: 화면자료().slice(0, 1) }), 'content', 라디오일), { who: 'muse', now: 시각(3) });
  const sha = 묶음.cards[a.id].contentSha;
  const 뒤 = Array.from({ length: 6 }, (_, i) => ({ url: `https://blog.synk-qa.kr/more-${i}.gif`, type: 'gif', label: `시연 ${i}`, sourceName: '블로그' }));
  const b = 합치기(묶음, 카드맞추기(라디오카드({ mediaRefs: [화면자료()[0], ...뒤] }), 'content', 라디오일), { who: 'grok', now: 시각(4) });
  const card = 묶음.cards[a.id];
  assert.deepEqual(card.mediaRefs.map((m) => m.url), ['https://blog.synk-qa.kr/launch/demo.mp4', ...뒤.slice(0, 4).map((m) => m.url)], '같은 주소는 한 번, 5개까지');
  assert.deepEqual([b.바뀜, card.contentSha], [false, sha], '화면 자료만 늘면 다시 판정하지 않는다');
  const 줄 = 화면자료줄(card.mediaRefs);
  assert.deepEqual(줄.map((f) => [f.label, f.source]), [['화면 자료', 'https://blog.synk-qa.kr/launch/demo.mp4']]);
  assert.match(줄[0].value, /^영상: 새 모델 코딩 데모 \(가상 AI 회사 공식 블로그\) \/ GIF: 시연 0 \(블로그\)/);
  assert.deepEqual(화면자료줄([]), []);
  assert.deepEqual(화면자료md(card.mediaRefs.slice(0, 2)), [
    '- 화면 자료(mediaRefs):',
    '  - [video] 새 모델 코딩 데모 (출처: 가상 AI 회사 공식 블로그) — https://blog.synk-qa.kr/launch/demo.mp4',
    '  - [gif] 시연 0 (출처: 블로그) — https://blog.synk-qa.kr/more-0.gif',
  ]);
  assert.deepEqual(화면자료md(null), []);
});

test('판정 눈가림: 라디오 카드는 토론 안건 한 줄만 보이고 근거 목록은 싣지 않는다', async () => {
  const { 눈가림 } = await 부르기('lib/판정.mjs');
  const { 토론맞추기 } = await 부르기('lib/카드검사.mjs');
  const 보임 = 눈가림({ id: 'x', title: 't', facts: [], debate: 토론맞추기(토론()) });
  assert.equal(보임.motion, 안건);
  assert.ok(!('debate' in 보임));
  assert.ok(!('motion' in 눈가림({ id: 'y', title: 't', facts: [], debate: null })));
  assert.ok(!('motion' in 눈가림({ id: 'z', title: 't', facts: [], debate: 토론맞추기(토론({ motion: null })) })));
});

test('조건표 · 카드 규칙: 라디오 카드는 국가 정책을 다룬다고 거르지 않되 정당 · 정치인 비난이 중심이면 거르고, 카드 규칙은 ① ~ ⑤를 설명한다', () => {
  const 조건 = fs.readFileSync(path.join(코드, '조건표', 'content.md'), 'utf8');
  assert.match(조건, /`롱폼 라디오`인 synkbrief 카드/);
  assert.match(조건, /「정치 주제」로 거르지도 않는다/);
  assert.match(조건, /정당 · 정치인 비난이나 선거 공방/);
  assert.match(조건, /정책 발표와 정책 보고서, 칼럼은 2주 안에 나온 것이면 72시간이 지났어도 거르지 않는다/);
  const 규칙 = fs.readFileSync(path.join(코드, '요청문', '_카드규칙.md'), 'utf8');
  for (const 낱말 of ['`motion`', '`keyFacts`: ①', '`date`', '`policy`: ②', '`sideA`: ③', '`sideB`: ④', '`fit`: ⑤', '빅테크 종속', '규제 완화', 'https://x.com/i/status/<번호>', '`#t=12,20`(초)', '`#page=4`']) assert.ok(규칙.includes(낱말), 낱말);
});

test('내보내기 md · 토론: 안건과 ① ~ ⑤를 근거마다 주소 · 발표일까지 싣고, 토론 칸이 빈 카드는 토론 줄이 없다', async () => {
  const { 보고서md, 토론md } = await 부르기('lib/내보내기.mjs');
  const { 토론맞추기 } = await 부르기('lib/카드검사.mjs');
  const d = 토론맞추기(토론());
  const md = 보고서md({
    job: 'content-radio-gpt', who: 'gpt', model: 'gpt-6.2-sol', slot: iso(시각(3, 22, 30)), finishedAt: null, status: 'ok', code: null, redacted: 0, text: '보고',
    cards: [{ ...라디오카드({ debate: d }), facts: [] }, { ...라디오카드(), title: '토론 칸 빈 카드', facts: [] }],
  });
  const 첫카드 = md.split('### 2.')[0];
  for (const 줄 of [
    `- 토론 안건: ${안건}`,
    '- ① 핵심 사실과 수치:',
    '  - 새 공개 모델이 벤치마크 82.1점 (2026-12-02 발표) — https://models.synk-qa.kr/card/a',
    '  - 발표일 모르는 수치 (발표일 확인 필요) — https://models.synk-qa.kr/card/b',
    '- ② 한국 정책과 해외 비교:',
    '  - 한국: 국가 AI 모델 사업 2차 선정 — https://policy.synk-qa.kr/kr/1',
    '  - 그 밖: 브라질 AI 법안',
    '  - 나라 모름',
    '- ③ 입장 A 논리(속도전, 과감한 도입, 규제 완화, 오픈소스 활용):',
    '  - 공개해야 생태계가 큰다 — https://forum.synk-qa.kr/a/1',
    '- ④ 입장 B 논리(신중론, 안전망, 빅테크 종속 경계, 한국형 생태계 보호):',
    '  - 빅테크 종속을 키운다 — https://forum.synk-qa.kr/b/1',
    '- ⑤ 토론 적합: 찬반이 뚜렷해요(strong). 정책 수단을 두고 갈린다',
  ]) assert.ok(첫카드.split('\n').includes(줄), 줄);
  assert.ok(!라디오md줄.test(md.split('### 2.')[1]), '토론 칸이 빈 카드는 토론 줄이 없다');
  assert.deepEqual(토론md(null), []);
  assert.deepEqual(토론md(토론맞추기({ sideB: [{ text: '한쪽만 있음', url: null }] })), ['- ④ 입장 B 논리(신중론, 안전망, 빅테크 종속 경계, 한국형 생태계 보호):', '  - 한쪽만 있음']);
});

/**
 * 카드스키마.json이 쓰는 만큼만 보는 작은 검사기(type · enum · required · properties · additionalProperties · items) → 틀린 곳 목록.
 * 칸은 객체 자신의 이름으로만 찾고(toString 같은 물려받은 이름을 스키마 칸으로 보지 않는다), 보지 못하는 조합 낱말을 만나면 던진다.
 */
function 스키마검사(스키마, 값) {
  const 틀림 = [];
  const 형 = (x) => (x === null ? 'null' : Array.isArray(x) ? 'array' : Number.isInteger(x) ? 'integer' : typeof x);
  (function 보기(s, v, at) {
    for (const k of ['anyOf', 'oneOf', 'allOf', 'not', 'if', '$ref']) if (Object.hasOwn(s, k)) throw Error(`${at}: 검사기가 보지 못하는 ${k}`);
    const 형들 = [].concat(s.type || []);
    if (형들.length && !형들.some((t) => t === 형(v) || (t === 'number' && 형(v) === 'integer'))) { 틀림.push(`${at}: ${형(v)}`); return; }
    if (s.enum && !s.enum.includes(v)) 틀림.push(`${at}: enum ${v}`);
    if (형(v) === 'object') {
      for (const k of s.required || []) if (!Object.hasOwn(v, k)) 틀림.push(`${at}.${k}: 없음`);
      for (const k of Object.keys(v)) {
        if (s.properties && Object.hasOwn(s.properties, k)) 보기(s.properties[k], v[k], `${at}.${k}`);
        else if (s.additionalProperties === false) 틀림.push(`${at}.${k}: 다른 칸`);
      }
    }
    if (형(v) === 'array' && s.items) v.forEach((x, i) => 보기(s.items, x, `${at}[${i}]`));
  })(스키마, 값, '$');
  return 틀림;
}

test('내보내기 자리: 라디오 일(radio-md)은 칸 폴더가 아니라 exports/radio/<날짜>/서버_<일>-<HHmm>.md와 같은 이름의 카드 JSON으로 나가고, JSON의 answer는 카드스키마.json에 그대로 맞는다', async (t) => {
  const { 내보내기, 라디오꼴 } = await 부르기('lib/내보내기.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const { 카드맞추기 } = await 부르기('lib/카드검사.mjs');
  const 뿌리 = 임시뿌리(t, 'synk-collect-radio-');
  const 일들 = new Map(목록읽기().map((j) => [j.id, j]));
  const 상대 = (f) => path.relative(뿌리, f).split(path.sep).join('/');
  const 카드들 = [카드맞추기(채운카드(), 'content', 라디오일), 카드맞추기(라디오카드({ title: '토론 없는 카드' }), 'content', 라디오일)];
  const 일 = 일들.get('content-radio-gpt');
  const f = 내보내기(뿌리, 내보낼원문(일, 시각(3, 22, 30), 카드들), 일);
  assert.equal(상대(f), 'exports/radio/2026-12-04/서버_content-radio-gpt-0730.md');
  const 짝 = f.replace(/\.md$/, '.json');
  const j = 읽기JSON(짝);
  assert.equal(j.schema, 라디오꼴);
  assert.deepEqual([j.job, j.slotKst], ['content-radio-gpt', '2026-12-04 07:30']);
  const 스키마 = 읽기JSON(코드, '카드스키마.json');
  assert.deepEqual(스키마검사(스키마, j.answer), [], 'PC 라디오 제작이 같은 카드 스키마로 검사해 읽는다');
  assert.deepEqual(스키마검사(스키마, { report: '', unavailable: [], cards: [{ ...j.answer.cards[1], debate: null }] }), ['$.cards[0].debate: null'], '검사기가 빈 토론 null을 잡는다');
  const 덧칸 = JSON.parse(JSON.stringify(j.answer));
  덧칸.cards[0].mediaRefs[0].toString = '추가 칸';
  덧칸.cards[0].constructor = '추가 칸';
  assert.deepEqual(스키마검사(스키마, 덧칸).sort(), ['$.cards[0].constructor: 다른 칸', '$.cards[0].mediaRefs[0].toString: 다른 칸'], '물려받은 이름의 칸도 다른 칸으로 잡는다');
  assert.equal(j.answer.cards[0].debate.motion, 안건);
  assert.deepEqual(j.answer.cards[0].mediaRefs, 카드들[0].mediaRefs);
  assert.deepEqual(j.answer.cards[1].debate, { motion: null, keyFacts: [], policy: [], sideA: [], sideB: [], fit: null, fitWhy: null }, '토론 칸이 빈 카드는 빈 토론 꼴로 싣는다');
  const 전 = fs.readFileSync(짝);
  assert.equal(내보내기(뿌리, 내보낼원문(일, 시각(3, 22, 30), 카드들), 일), f, '같은 원문은 같은 자리');
  assert.ok(fs.readFileSync(짝).equals(전));
  assert.deepEqual(fs.readdirSync(path.dirname(f)).sort(), ['서버_content-radio-gpt-0730.json', '서버_content-radio-gpt-0730.md']);
});

test('내보내기 짝(GPT I3 · D5): 라디오 md와 카드 JSON은 늘 같은 원문의 짝이다. 쓰다 멈춰 한쪽만 남았으면 같은 원문이 남은 짝을 채우고, md는 같고 JSON이 다른 원문은 앞 짝을 덮지 않고 두 파일 모두 -2로 간다', async (t) => {
  const { 내보내기, 보고서md, 라디오json } = await 부르기('lib/내보내기.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const { 카드맞추기 } = await 부르기('lib/카드검사.mjs');
  const 뿌리 = 임시뿌리(t, 'synk-collect-radio-pair-');
  const 일 = 목록읽기().find((j) => j.id === 'content-radio-gpt');
  const 폴더 = path.join(뿌리, 'exports', 'radio', '2026-12-04');
  const 파일들 = () => fs.readdirSync(폴더).sort();
  const 글 = (이름) => fs.readFileSync(path.join(폴더, 이름));
  // 입장 A 근거를 글에 주소째 쓴 카드와 주소를 따로 둔 카드: md 줄은 같고 카드 JSON은 다르다
  const 채운 = (덧) => 카드맞추기(채운카드('content', '국가 AI 모델 오픈소스 공개 논쟁', 'https://policy.synk-qa.kr/kr/1', { debate: 토론({ fit: 'some', ...덧 }) }), 'content', 라디오일);
  const A = 내보낼원문(일, 시각(3, 22, 30), [채운({})]);
  const 붙인근거 = [{ text: '공개해야 생태계가 큰다 — https://forum.synk-qa.kr/a/1', url: null }];
  const B = 내보낼원문(일, 시각(3, 22, 30), [채운({ sideA: 붙인근거 })]);
  assert.equal(보고서md(B), 보고서md(A), '두 원문의 md가 같다');
  assert.notDeepEqual(라디오json(B), 라디오json(A), '카드 JSON은 다르다');
  const 첫짝 = ['서버_content-radio-gpt-0730.json', '서버_content-radio-gpt-0730.md'];
  const 둘째짝 = ['서버_content-radio-gpt-0730-2.json', '서버_content-radio-gpt-0730-2.md'];
  const fA = 내보내기(뿌리, A, 일);
  assert.equal(path.basename(fA), 첫짝[1]);
  const mdA = 글(첫짝[1]), jsonA = 글(첫짝[0]);

  // 쓰다 멈춰 md만 남은 자리: 같은 원문을 다시 내보내면 같은 이름으로 짝 JSON을 채운다(-2를 만들지 않는다)
  fs.rmSync(path.join(폴더, 첫짝[0]));
  assert.equal(내보내기(뿌리, A, 일), fA);
  assert.deepEqual(파일들(), 첫짝);
  assert.ok(글(첫짝[0]).equals(jsonA), 'md만 남았던 자리에 JSON을 채운다');
  // JSON만 남은 자리도 같은 원문이 md를 채운다
  fs.rmSync(fA);
  assert.equal(내보내기(뿌리, A, 일), fA);
  assert.deepEqual(파일들(), 첫짝);
  assert.ok(글(첫짝[1]).equals(mdA), 'JSON만 남았던 자리에 md를 채운다');

  // md는 같고 JSON이 다른 원문: PC가 이미 받아 갔을 수 있는 앞 짝을 덮지 않고, md까지 둘 다 -2로 둔다
  const fB = 내보내기(뿌리, B, 일);
  assert.equal(path.basename(fB), 둘째짝[1]);
  assert.deepEqual(파일들(), [...첫짝, ...둘째짝].sort());
  assert.ok(글(첫짝[0]).equals(jsonA) && 글(첫짝[1]).equals(mdA), '앞 짝은 그대로');
  assert.ok(글(둘째짝[1]).equals(mdA));
  assert.deepEqual(JSON.parse(글(둘째짝[0])).answer.cards[0].debate.sideA, 붙인근거, '-2 JSON은 뒤 원문의 것');
  // -2 짝도 쓰다 멈췄으면 같은 원문이 -2 자리를 채운다(앞 자리의 JSON을 건드리지 않는다). 다시 내보내면 그대로 둔다
  fs.rmSync(path.join(폴더, 둘째짝[0]));
  assert.equal(내보내기(뿌리, B, 일), fB);
  assert.equal(내보내기(뿌리, A, 일), fA);
  assert.equal(내보내기(뿌리, B, 일), fB);
  assert.deepEqual(파일들(), [...첫짝, ...둘째짝].sort());
  assert.ok(글(첫짝[0]).equals(jsonA));
  assert.deepEqual(JSON.parse(글(둘째짝[0])), 라디오json(B));
});

test('내보내기 · 라디오가 아닌 일(GPT I4): 원문 카드에 토론 칸과 화면 자료가 남아 있어도 PATH · 콘텐츠 md에는 라디오 줄을 싣지 않고 카드 JSON도 쓰지 않는다', async (t) => {
  const { 내보내기 } = await 부르기('lib/내보내기.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const { 카드맞추기 } = await 부르기('lib/카드검사.mjs');
  const 뿌리 = 임시뿌리(t, 'synk-collect-radio-other-');
  const 일들 = new Map(목록읽기().map((j) => [j.id, j]));
  const 상대 = (f) => path.relative(뿌리, f).split(path.sep).join('/');
  const 남은카드 = 카드맞추기(채운카드(), 'content', 라디오일); // 두 칸이 찬 카드가 카드 검사를 거치지 않고 내보내기 입구에 온 경우
  for (const [id, 칸, slot, 이름] of [['content-grok-0630', 'content', 시각(3, 21, 30), '서버_content-grok-0630-0630.md'], ['info-gpt', 'info', 시각(4, 5), '서버_info-gpt-1400.md']]) {
    const f = 내보내기(뿌리, 내보낼원문(일들.get(id), slot, [{ ...남은카드, section: 칸 }]), 일들.get(id));
    assert.equal(상대(f), `exports/${칸}/2026-12-04/${이름}`);
    const md = fs.readFileSync(f, 'utf8');
    assert.match(md, /^### 1\. 국가 AI 모델 오픈소스 공개 논쟁$/m, '카드는 싣는다');
    assert.ok(!라디오md줄.test(md) && !md.includes('demo.mp4'), `${id}: 라디오 줄이 없다`);
    assert.deepEqual(fs.readdirSync(path.dirname(f)), [이름], `${id}: 카드 JSON을 쓰지 않는다`);
  }
});

// 가짜 grok: 옆의 answer.json을 구조 답으로 낸다(바깥을 열지 않는다).
const 가짜그록 = `'use strict';
const fs = require('node:fs');
const path = require('node:path');
const 답 = JSON.parse(fs.readFileSync(path.join(__dirname, 'answer.json'), 'utf8'));
process.stdout.write(JSON.stringify({ text: '찾았다', structuredOutput: 답, stopReason: 'end_turn', usage: { input_tokens: 10 }, total_cost_usd: 0.01, num_turns: 1 }));
`;

test('정상 경로 · 라디오가 아닌 일(GPT D6): 모델이 콘텐츠 · 공모 일의 답에 토론 칸과 화면 자료를 채워 보내도 줄 편지 · 카드 · 판 줄 · 내보내기 어디에도 남지 않고, 라디오 일의 편지에는 남는다', async (t) => {
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const { 줄돌리기 } = await 부르기('lib/줄.mjs');
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const { 서울에서 } = await 부르기('lib/바탕.mjs');
  const 바닥 = 임시뿌리(t, 'synk-collect-radio-lane-');
  const 뿌리 = path.join(바닥, 'root'), 홈 = path.join(바닥, 'home'), 도구 = path.join(바닥, 'bin');
  for (const d of [뿌리, 홈, 도구]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(도구, 'grok.cjs'), 가짜그록);
  const 일들 = new Map(목록읽기().map((j) => [j.id, j]));
  const 목록 = ['content-grok-0630', 'content-radio-grok', 'contest-grok'].map((id) => 일들.get(id));
  let now = 서울에서('2026-12-04', '05:00');
  const 돌리기 = () => 줄돌리기('grok', { 뿌리, 홈, 지금: () => now, 설정: {}, 목록, grokBin: path.join(도구, 'grok.cjs') });
  assert.deepEqual(await 돌리기(), { 한일: 'none' }, '첫 깸은 기준만 잡는다');
  const 공모카드 = 채운카드('contest', '2026 AI 영상 공모전', 'https://gongmo.synk-qa.kr/notice/15', {
    organizer: '가상 문화재단', deadline: '2026-12-20', aiClause: 'allowed',
    facts: [{ name: '마감', value: '2026-12-20', sourceUrl: 'https://gongmo.synk-qa.kr/notice/15', quote: '접수 마감 2026년 12월 20일' }, { name: '갈래', value: '공모전', sourceUrl: null, quote: null }],
  });
  const 편지들 = {};
  for (const [job, 때, card] of [
    ['content-grok-0630', '06:31', 채운카드('content', '몽골 학생이 묻는 한국 아르바이트 시간', 'https://social.synk-qa.kr/p/1')],
    ['content-radio-grok', '11:31', 채운카드()],
    ['contest-grok', '19:31', 공모카드],
  ]) {
    fs.writeFileSync(path.join(도구, 'answer.json'), JSON.stringify({ report: '보고', unavailable: [], cards: [card] }));
    now = 서울에서('2026-12-04', 때);
    const r = await 돌리기();
    assert.deepEqual([r.한일, r.job, r.result], ['ran', job, 'ok'], job);
    const 이름 = fs.readdirSync(path.join(뿌리, 'inbox', 'grok')).filter((n) => n.startsWith(`${job}-`));
    assert.equal(이름.length, 1, job);
    편지들[job] = 읽기JSON(뿌리, 'inbox', 'grok', 이름[0]);
  }
  assert.deepEqual(편지들['content-radio-grok'].cards.map((c) => [c.debate?.motion, c.mediaRefs.length]), [[안건, 3]], '라디오 일의 편지는 두 칸을 남긴다');
  for (const job of ['content-grok-0630', 'contest-grok']) assert.deepEqual(편지들[job].cards.map((c) => [c.debate, c.mediaRefs]), [[null, []]], `${job}의 편지는 두 칸을 비운다`);
  // 줄을 거치지 않고 편지함에 들어온 라디오가 아닌 편지도 선별이 비운다(선별은 편지함을 믿지 않는다)
  편지넣기(뿌리, 'grok', 'content-grok-1700-20261204T1700-a1b2.json', 편지(일들.get('content-grok-1700'), 서울에서('2026-12-04', '17:00'), [채운카드('content', '편의점 아르바이트 표현', 'https://social.synk-qa.kr/p/2')]));
  await 선별돌리기({ 뿌리, 지금: () => 서울에서('2026-12-04', '19:40'), 설정: {}, 근거읽기: 못읽음 });

  const 카드들 = (칸) => Object.values(읽기JSON(뿌리, 'cards', `${칸}.json`).cards);
  const 라디오아닌 = ['몽골 학생이 묻는 한국 아르바이트 시간', '편의점 아르바이트 표현', '2026 AI 영상 공모전'];
  const 본카드 = [...카드들('content'), ...카드들('contest')].filter((c) => 라디오아닌.includes(c.title));
  assert.deepEqual(본카드.map((c) => [c.title, c.debate, c.mediaRefs]).sort(), 라디오아닌.map((x) => [x, null, []]).sort(), '카드');
  const 줄들 = [...읽기JSON(뿌리, 'outbox', 'content.json').rows, ...읽기JSON(뿌리, 'outbox', 'contest.json').rows].filter((r) => 라디오아닌.includes(r.title));
  assert.deepEqual(줄들.map((r) => r.title).sort(), [...라디오아닌].sort(), '판에 실린다');
  for (const row of 줄들) assert.ok(!라디오줄있나(row), `판 줄: ${row.title}`);
  for (const 이름 of ['서버_content-grok-0630-0630.md', '서버_content-grok-1700-1700.md']) {
    const md = fs.readFileSync(path.join(뿌리, 'exports', 'content', '2026-12-04', 이름), 'utf8');
    assert.ok(/^### 1\. /m.test(md) && !라디오md줄.test(md) && !md.includes('demo.mp4'), `내보내기: ${이름}`);
  }
  assert.deepEqual(fs.readdirSync(path.join(뿌리, 'exports', 'content', '2026-12-04')).sort(), ['서버_content-grok-0630-0630.md', '서버_content-grok-1700-1700.md'], '콘텐츠 칸에는 카드 JSON이 없다');
  const 보고 = 읽기JSON(뿌리, 'exports', 'contest', 'report-20261204-1930-server-grok.json');
  assert.deepEqual(보고.items.map((x) => x.title), ['2026 AI 영상 공모전']);
  assert.ok(!JSON.stringify(보고).includes(안건) && !JSON.stringify(보고).includes('demo.mp4'));
});

test('선별 · 라디오 일: 라디오 일의 편지는 선별을 지나도 토론 칸과 화면 자료가 카드 · 판 줄 · md · 카드 JSON에 남는다(선별이 일의 라디오 여부를 카드 검사에 넘긴다)', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const { 토론맞추기, 미디어맞추기 } = await 부르기('lib/카드검사.mjs');
  const 뿌리 = 임시뿌리(t, 'synk-collect-radio-screen-');
  const 일 = 목록읽기().find((j) => j.id === 'content-radio-gpt');
  const slot = 시각(3, 22, 30);
  편지넣기(뿌리, 'gpt', 'content-radio-gpt-20261204T0730-a1b2.json', 편지(일, slot, [채운카드()]));
  await 선별돌리기({ 뿌리, 지금: () => slot + 30 * 60e3, 설정: {}, 근거읽기: 못읽음 });
  const [card] = Object.values(읽기JSON(뿌리, 'cards', 'content.json').cards);
  assert.deepEqual([card.debate, card.mediaRefs], [토론맞추기(토론()), 미디어맞추기(화면자료())], '카드에 두 칸이 남는다(선별 원문다듬기가 카드맞추기에 일의 라디오 여부를 넘긴다)');
  const row = 읽기JSON(뿌리, 'outbox', 'content.json').rows.find((r) => r.title === card.title);
  assert.deepEqual(row.facts.slice(-7).map((f) => f.label), 라디오줄이름, '판 줄');
  const md = fs.readFileSync(path.join(뿌리, 'exports', 'radio', '2026-12-04', '서버_content-radio-gpt-0730.md'), 'utf8');
  assert.ok(md.split('\n').includes(`- 토론 안건: ${안건}`) && md.split('\n').includes('- 화면 자료(mediaRefs):'), 'md');
  const j = 읽기JSON(뿌리, 'exports', 'radio', '2026-12-04', '서버_content-radio-gpt-0730.json');
  assert.deepEqual([j.answer.cards[0].debate.motion, j.answer.cards[0].mediaRefs.length], [안건, 3], '카드 JSON');
});

test('라디오 요청문 · 예약표: 세 일이 X · Reddit, GitHub · Hugging Face · 뉴스 · 해외 정책 · 고찰 글, 한국 정부 · 연구기관 · 산업 · 국내 오피니언을 나눠 맡고 토론 칸을 채우라고 하며, GPT는 월 · 수 · 금 07:30, 그록 매일 11:30, Muse 매일 16:00에 돈다', async () => {
  const { 목록읽기, 회차들 } = await 부르기('lib/목록.mjs');
  const { 요청문만들기 } = await 부르기('lib/줄.mjs');
  const { 서울, 서울에서, 서울날, 서울때 } = await 부르기('lib/바탕.mjs');
  const 목록 = 목록읽기();
  const 라디오 = 목록.filter((j) => j.id.startsWith('content-radio-')).sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(라디오.map((j) => [j.id, j.section, j.lane, j.export, j.prompt]), [
    ['content-radio-gpt', 'content', 'gpt', 'radio-md', '요청문/content-radio-gpt.md'],
    ['content-radio-grok', 'content', 'grok', 'radio-md', '요청문/content-radio-grok.md'],
    ['content-radio-muse', 'content', 'muse', 'radio-md', '요청문/content-radio-muse.md'],
  ]);
  assert.deepEqual(목록.filter((j) => j.export === 'radio-md').map((j) => j.id).sort(), 라디오.map((j) => j.id), '라디오 내보내기는 이 세 일만');
  assert.deepEqual(라디오.map((j) => [j.id, j.schedule.times, j.schedule.weekdays]), [
    ['content-radio-gpt', ['07:30'], [1, 3, 5]],
    ['content-radio-grok', ['11:30'], null],
    ['content-radio-muse', ['16:00'], null],
  ]);
  // 실제 회차: 2026-11-30(월)부터 12-06(일)까지 한 주. GPT는 월 · 수 · 금에만 돌고 화 · 목 · 토 · 일은 쉰다
  const 날들 = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
  const 돈때 = (job) => 회차들(job, 서울에서(날들[0], '00:00'), 서울에서(날들[6], '23:59')).map((x) => `${서울날(x)} ${서울때(x)}`);
  assert.deepEqual(돈때(라디오[0]), ['2026-11-30 07:30', '2026-12-02 07:30', '2026-12-04 07:30']);
  assert.deepEqual(돈때(라디오[0]).map((x) => 서울(서울에서(x.slice(0, 10))).요일), [1, 3, 5], '월 · 수 · 금');
  assert.deepEqual(날들.filter((날) => !돈때(라디오[0]).some((x) => x.startsWith(날))).map((날) => 서울(서울에서(날)).요일), [2, 4, 6, 7], '쉬는 날은 화 · 목 · 토 · 일');
  assert.deepEqual(돈때(라디오[1]), 날들.map((날) => `${날} 11:30`));
  assert.deepEqual(돈때(라디오[2]), 날들.map((날) => `${날} 16:00`));
  const 찾을것 = {
    'content-radio-grok': ['X 검색', 'Reddit', 'r/LocalLLaMA', '상위 댓글', '한국 AI 창업가'],
    'content-radio-muse': ['GitHub', 'README', 'Issues', 'Hugging Face', 'Spaces', 'Daily Papers', '글로벌 AI 뉴스', '미국 · 중국 · EU · 일본', '에세이', '해외 심층 테크 매체'],
    'content-radio-gpt': ['과학기술정보통신부', '국가인공지능위원회', '소프트웨어정책연구소(SPRi)', '한국지능정보사회진흥원(NIA)', '정보통신정책연구원(KISDI)', 'AI 기본법', '저작권', '국내 AI 전문가 · 창업가', '칼럼'],
  };
  const slot = 시각(4, 2);
  for (const job of 라디오) {
    const 글 = 요청문만들기(job, slot);
    for (const 낱말 of 찾을것[job.id]) assert.ok(글.includes(낱말), `${job.id}: ${낱말}`);
    assert.match(글, /도화선/);
    assert.match(글, /`organizer`는 `synkbrief`/);
    assert.match(글, /`갈래`를 `롱폼 라디오`/);
    assert.match(글, /`debate`를 채운다/);
    assert.match(글, /`mediaRefs`를 채운다/);
    assert.match(글, /`sideB`: ④ 입장 B/, '카드 규칙이 붙는다');
    assert.match(글, /일반 유튜버의 본편 영상/, '카드 규칙이 화면 자료의 범위를 정한다');
    assert.ok(!글.includes('{{'), `${job.id} 자리 글이 다 채워진다`);
    for (const other of 목록.filter((j) => j.lane === job.lane && j.id !== job.id)) {
      assert.ok(!other.schedule.times.some((x) => job.schedule.times.includes(x)), `${job.id}와 ${other.id}의 시각이 겹치지 않는다`);
    }
  }
  for (const job of 목록.filter((j) => j.who !== 'gemini' && !j.id.startsWith('content-radio-'))) {
    const 글 = 요청문만들기(job, slot);
    assert.ok(!글.includes('`debate`를 채운다') && !글.includes('`mediaRefs`를 채운다'), `${job.id}는 토론 칸과 화면 자료를 비워 둔다`);
  }
});
