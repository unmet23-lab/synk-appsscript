// 판매처 공개 화면 대조(tools/판매처점검.mjs, 2026-12-18). 네트워크 없이 판정과 알림 기록만 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { 판정, 점검, 통과기록, 설정읽기, 숨고편들, 크몽편들, 상품자료, 열려있나, 저절로여는날, 예약읽기, 한국날, 기본설정파일 } from '../tools/판매처점검.mjs';

const 설정 = {
  옛말: ['첨벙', 'AI 모델 21명'],
  자리: [
    { id: 'soomgo', 이름: '숨고 포트폴리오', 꼴: '숨고목록', 주소: 'https://example.test/soomgo', 보는곳: 'https://example.test/s',
      편: [
        { id: 'a1', 이름: 'NOCTIN', 금액: 290000 },
        { id: 'a2', 이름: '잠깐', 금액: 1290000, 심사: { 낸날: '2026-12-17', 기한: '2026-12-21' } },
      ] },
    { id: 'kmong-portfolio', 이름: '크몽 포트폴리오', 꼴: '크몽목록', 주소: 'https://example.test/kmong', 보는곳: 'https://example.test/k',
      편: [{ id: '358061', 이름: '잠깐', 심사: { 낸날: '2026-12-17', 기한: '2026-12-31' } }] },
    { id: 'kmong-gig', 이름: '크몽 상품', 꼴: '크몽상품', 주소: 'https://example.test/gig/898976', 보는곳: 'https://example.test/g',
      상품: { 가장싼값: 290000, 가장비싼값: 1290000, 대표그림: 'new123' },
      있어야: [{ 글: '정해진 AI 모델 중에서', 뜻: '판매자 소개 글' }],
      없어야: [{ 글: 'old-photo', 뜻: '옛 프로필 사진' }] },
  ],
};
const 숨고 = (...편) => ({ ok: true, 편들: 편.map(([id, 금액, 제목 = id, 본문 = '']) => ({ id, 제목, 금액, 글: `${제목}\n${본문}` })) });
const 크몽 = (...편) => ({ ok: true, 편들: 크몽편들({ portfolios: 편 }) });
const 상품쪽 = ({ 싼 = 290000, 비싼 = 1290000, 그림 = 'https://cdn.test/gigs/new123.png', 소개 = '컷마다 먼저 보여 드립니다', 더 = '정해진 AI 모델 중에서', 추천 = '', sku = 'gig-898976' } = {}) => ({ ok: true,
  html: `<script type="application/ld+json">{"@type":"Product","sku":"${sku}","name":"AI 광고영상","description":"${소개}","image":"${그림}","offers":{"lowPrice":${싼},"highPrice":${비싼}}}</script>${더}${추천}` });
const 좋은결과 = () => ({ soomgo: 숨고(['a1', 290000]), 'kmong-portfolio': 크몽(), 'kmong-gig': 상품쪽() });
const 날 = (d, 시 = '09:00') => Date.parse(`${d}T${시}:00+09:00`);
const 아이디 = (판) => 판.이벤트들.map((e) => e.id);

test('심사 중인 편은 기한 전에는 조용하고, 줄에만 심사 중으로 남는다', () => {
  const 판 = 판정({ 설정, 결과들: 좋은결과(), 지금: 날('2026-12-18') });
  assert.deepEqual(판.이벤트들, []);
  assert.ok(판.줄들.some((줄) => /「잠깐」: 심사 중\(12월 17일에 냄, 기한 12월 21일\)/.test(줄)), 판.줄들.join('\n'));
  assert.ok(판.줄들.includes('크몽 상품: 기대대로'));
});

test('심사 통과는 알림이 나가 기록될 때까지 싣고, 기록된 뒤에는 싣지 않으며, 사라지면 빠짐, 다시 내면 새로 센다', () => {
  const 결과들 = { ...좋은결과(), soomgo: 숨고(['a1', 290000], ['a2', 1290000]) };
  const 첫날 = 판정({ 설정, 결과들, 지금: 날('2026-12-19') });
  const 통과 = 첫날.이벤트들.find((e) => e.id === 'storefront-passed-soomgo');
  assert.ok(통과, 아이디(첫날).join());
  assert.equal(통과.title, '숨고 포트폴리오 「잠깐」 심사 통과');
  assert.match(통과.detail, /공개 목록에 1,290,000원으로 보여요\. https:\/\/example\.test\/s$/);
  assert.deepEqual(첫날.새통과, [{ 열쇠: 'soomgo/a2', 자리: 'soomgo' }]);
  assert.equal(첫날.새상태.통과['soomgo/a2'], undefined, '판정은 통과를 기록하지 않는다(알림이 나간 뒤 통과기록이 적는다)');
  // 알림이 못 나가 기록되지 않았으면 다음 날 다시 싣는다
  assert.ok(아이디(판정({ 설정, 결과들, 상태: 첫날.새상태, 지금: 날('2026-12-20') })).includes('storefront-passed-soomgo'));
  // 기록된 뒤에는 싣지 않는다
  const 기록됨 = { 통과: { 'soomgo/a2': '2026-12-19' } };
  assert.deepEqual(판정({ 설정, 결과들, 상태: 기록됨, 지금: 날('2026-12-20') }).이벤트들, []);
  // 기록된 편이 사라지면 빠짐으로 알린다
  const 사라짐 = 판정({ 설정, 결과들: 좋은결과(), 상태: 기록됨, 지금: 날('2026-12-22') });
  assert.deepEqual(아이디(사라짐), ['storefront-missing-soomgo']);
  assert.match(사라짐.이벤트들[0].title, /숨고 포트폴리오에서 「잠깐」 안 보임/);
  // 다시 심사에 내며 낸날을 새로 적으면 그 앞의 통과 기록은 없는 것으로 본다(심사 중에는 조용, 다시 보이면 통과)
  const 다시낸 = structuredClone(설정);
  다시낸.자리[0].편[1].심사 = { 낸날: '2026-12-23', 기한: '2026-12-27' };
  assert.deepEqual(판정({ 설정: 다시낸, 결과들: 좋은결과(), 상태: 기록됨, 지금: 날('2026-12-24') }).이벤트들, []);
  assert.ok(아이디(판정({ 설정: 다시낸, 결과들, 상태: 기록됨, 지금: 날('2026-12-25') })).includes('storefront-passed-soomgo'));
});

test('대표 그림을 배열로 적으면 옛 그림과 새 그림은 통과하고, 모르는 그림은 알린다', () => {
  const 둘 = structuredClone(설정);
  둘.자리[2].상품.대표그림 = ['new123', 'old456'];
  const 본 = (그림) => 아이디(판정({ 설정: 둘, 결과들: { ...좋은결과(), 'kmong-gig': 상품쪽({ 그림 }) }, 지금: 날('2026-12-18') }));
  assert.deepEqual(본('https://cdn.test/gigs/new123.png'), []);
  assert.deepEqual(본('https://cdn.test/gigs/old456.png'), []);
  assert.equal(본('https://cdn.test/gigs/else789.png').length, 1);
});

test('가장 비싼 값을 배열로 적으면 옛 값과 새 값은 통과하고, 다른 값과 손님 화면에서 사라진 새 값은 알린다', () => {
  const 둘 = structuredClone(설정);
  둘.자리[2].상품.가장비싼값 = [990000, 1290000];
  둘.자리[2].있어야.push({ 글: '1,290,000<!-- -->원', 뜻: '새 구성의 값' });
  const 본 = (비싼, 화면값 = '1,290,000<!-- -->원') => 판정({ 설정: 둘, 결과들: { ...좋은결과(),
    'kmong-gig': 상품쪽({ 비싼, 더: `정해진 AI 모델 중에서${화면값}` }) }, 지금: 날('2026-12-18') }).이벤트들;
  assert.deepEqual(본(990000), []);
  assert.deepEqual(본(1290000), []);
  assert.match(본(1490000)[0].detail, /값 29만원부터 149만원\(기대 29만원부터 99만원 또는 129만원\)/);
  assert.match(본(990000, '')[0].detail, /새 구성의 값 안 보임/);
});

test('기한이 지나도 안 보이면 날마다 기한 지남을 싣고, 한국 날짜로 센다', () => {
  assert.deepEqual(판정({ 설정, 결과들: 좋은결과(), 지금: 날('2026-12-21', '23:59') }).이벤트들, []);
  const 판 = 판정({ 설정, 결과들: 좋은결과(), 지금: 날('2026-12-22', '00:01') });
  assert.deepEqual(아이디(판), ['storefront-overdue-soomgo']);
  assert.match(판.이벤트들[0].detail, /^12월 17일에 낸 뒤 5일째 공개 목록에 없어요/);
  assert.equal(한국날(Date.parse('2026-12-21T15:01:00Z')), '2026-12-22');
});

test('번호 칸이 있으면 번호로만 맞추고, 번호 칸이 없을 때만 편 글에서 번호를 경계 있게 찾는다', () => {
  const 칸이름다름 = 판정({ 설정, 결과들: { ...좋은결과(), 'kmong-portfolio': 크몽({ PID: 358061, title: '대상' }) }, 지금: 날('2026-12-29') });
  assert.ok(아이디(칸이름다름).includes('storefront-passed-kmong-portfolio'), 아이디(칸이름다름).join());
  const 칸없음 = 판정({ 설정, 결과들: { ...좋은결과(), 'kmong-portfolio': 크몽({ title: '대상', link: '/portfolio/view/358061' }) }, 지금: 날('2026-12-29') });
  assert.ok(아이디(칸없음).includes('storefront-passed-kmong-portfolio'), 아이디(칸없음).join());
  // 다른 편 글 속의 번호(관련 편, 긴 번호)에는 맞추지 않고 기대에 없는 편으로 본다
  for (const 편 of [{ id: 999, title: '남의 편', related: [358061] }, { no: 1358061, title: '남의 편' }]) {
    const 판 = 판정({ 설정, 결과들: { ...좋은결과(), 'kmong-portfolio': 크몽(편) }, 지금: 날('2026-12-29') });
    assert.ok(!아이디(판).includes('storefront-passed-kmong-portfolio'), JSON.stringify(편));
    assert.ok(아이디(판).includes('storefront-unexpected-kmong-portfolio'), 아이디(판).join());
  }
});

test('빠진 편, 다른 금액, 안 보이는 금액, 기대에 없는 편, 옛 이름은 보이는 날마다 싣는다', () => {
  const 결과들 = { ...좋은결과(), soomgo: 숨고(['a1', 490000], ['zz', 100000, '첨벙댕 광고', '옛 영상']) };
  const 판 = 판정({ 설정, 결과들, 지금: 날('2026-12-18') });
  assert.deepEqual(아이디(판).sort(), ['storefront-amount-soomgo', 'storefront-oldword-soomgo', 'storefront-unexpected-soomgo'].sort());
  assert.match(판.이벤트들.find((e) => e.id === 'storefront-amount-soomgo').detail, /「NOCTIN」 490,000원\(기대 290,000원\)/);
  assert.match(판.이벤트들.find((e) => e.id === 'storefront-oldword-soomgo').detail, /「첨벙댕 광고」 안에 「첨벙」/);
  const 금액없음 = 판정({ 설정, 결과들: { ...좋은결과(), soomgo: 숨고(['a1', null]) }, 지금: 날('2026-12-18') });
  assert.match(금액없음.이벤트들[0].detail, /「NOCTIN」 금액 안 보임\(기대 290,000원\)/);
  assert.deepEqual(아이디(판정({ 설정, 결과들: { ...좋은결과(), soomgo: 숨고() }, 지금: 날('2026-12-18') })), ['storefront-missing-soomgo']);
});

test('크몽 상품 쪽은 우리 상품 번호의 구조화 자료로만 값, 대표 그림, 옛 이름을 보고, 추천 상품으로 대신하지 않는다', () => {
  const 추천 = '<div>다른 판매자 1,490,000원 첨벙</div><script type="application/ld+json">{"@type":"Product","sku":"gig-1","description":"첨벙","offers":{"lowPrice":1,"highPrice":1490000}}</script>';
  assert.deepEqual(판정({ 설정, 결과들: { ...좋은결과(), 'kmong-gig': 상품쪽({ 추천 }) }, 지금: 날('2026-12-18') }).이벤트들, []);
  const 판 = 판정({ 설정, 결과들: { ...좋은결과(), 'kmong-gig': 상품쪽({ 비싼: 1490000, 그림: 'old.png', 소개: '첨벙댕 광고', 더: 'old-photo' }) }, 지금: 날('2026-12-18') });
  assert.deepEqual(아이디(판), ['storefront-page-kmong-gig']);
  assert.match(판.이벤트들[0].detail, /값 29만원부터 149만원\(기대 29만원부터 129만원\), 대표 그림이 바뀜, 상품 소개에 옛 이름 「첨벙」, 판매자 소개 글 안 보임, 옛 프로필 사진 다시 보임/);
  // 우리 상품 번호의 자료가 없으면 추천 상품 자료가 있어도 그것으로 대신하지 않는다
  const 번호없음 = 판정({ 설정, 결과들: { ...좋은결과(), 'kmong-gig': 상품쪽({ sku: 'gig-2', 추천 }) }, 지금: 날('2026-12-18') });
  assert.match(번호없음.이벤트들[0].detail, /^우리 상품 구조화 자료 안 보임\./);
  assert.equal(상품자료('<script type="application/ld+json">{"@graph":[{"@type":"Product","sku":"gig-9"}]}</script><script type="application/ld+json">{깨짐</script>').length, 1);
});

test('읽기 실패는 첫날 조용하고 둘째 날부터 며칠째인지 싣고, 404는 바로 싣고, 한 번 읽히면 기록을 지운다', () => {
  const 실패 = { ...좋은결과(), soomgo: { ok: false, 까닭: 'HTTP_503' } };
  const 첫날 = 판정({ 설정, 결과들: 실패, 지금: 날('2026-12-18') });
  assert.deepEqual(첫날.이벤트들, []);
  assert.ok(첫날.줄들.includes('숨고 포트폴리오: 읽지 못함(HTTP_503)'));
  assert.deepEqual(첫날.새상태.실패.soomgo, { 처음: '2026-12-18', 마지막: '2026-12-18', 까닭: 'HTTP_503' });
  assert.deepEqual(판정({ 설정, 결과들: 실패, 상태: 첫날.새상태, 지금: 날('2026-12-18', '15:00') }).이벤트들, []);
  const 둘째날 = 판정({ 설정, 결과들: 실패, 상태: 첫날.새상태, 지금: 날('2026-12-19') });
  assert.equal(둘째날.이벤트들[0].title, '숨고 포트폴리오 공개 화면 2일째 못 읽음');
  const 셋째날 = 판정({ 설정, 결과들: 실패, 상태: 둘째날.새상태, 지금: 날('2026-12-20') });
  assert.deepEqual(아이디(셋째날), ['storefront-read-soomgo']);
  assert.equal(셋째날.이벤트들[0].title, '숨고 포트폴리오 공개 화면 3일째 못 읽음');
  assert.match(셋째날.이벤트들[0].detail, /^12월 18일부터 읽지 못했어요\(까닭 HTTP_503\)/);
  // 점검이 하루 넘게 비었다가 한 번 실패하면 옛 기록을 잇지 않고 오늘부터 다시 센다(조용)
  const 빈뒤 = 판정({ 설정, 결과들: 실패, 상태: 첫날.새상태, 지금: 날('2026-12-21') });
  assert.deepEqual(빈뒤.이벤트들, []);
  assert.equal(빈뒤.새상태.실패.soomgo.처음, '2026-12-21');
  const 회복 = 판정({ 설정, 결과들: 좋은결과(), 상태: 셋째날.새상태, 지금: 날('2026-12-21') });
  assert.equal(회복.새상태.실패.soomgo, undefined);
  const 없어짐 = 판정({ 설정, 결과들: { ...좋은결과(), 'kmong-gig': { ok: false, 까닭: 'HTTP_404' } }, 지금: 날('2026-12-18') });
  assert.deepEqual(아이디(없어짐), ['storefront-read-kmong-gig']);
  assert.equal(없어짐.이벤트들[0].title, '크몽 상품 공개 화면 없어짐');
  assert.match(없어짐.이벤트들[0].detail, /^없는 쪽이라는 응답\(HTTP 404\)이 와요/);
  // 미래 날짜로 깨진 기록은 오늘부터 다시 센다
  const 미래 = 판정({ 설정, 결과들: 실패, 상태: { 실패: { soomgo: { 처음: '2027-01-05' } } }, 지금: 날('2026-12-18') });
  assert.equal(미래.새상태.실패.soomgo.처음, '2026-12-18');
  assert.deepEqual(미래.이벤트들, []);
});

test('목록 꼴이 바뀌면 그 자리의 실패로 치고, 금액이 글자로 오면 숫자만 읽는다', () => {
  assert.throws(() => 숨고편들({ response: {} }), { code: 'SHAPE_CHANGED' });
  assert.throws(() => 크몽편들({ total: 0 }), { code: 'SHAPE_CHANGED' });
  assert.deepEqual(숨고편들({ response: { items: [{ id: 'x', title: 't', serviceAmount: 5, contentText: 'c' }] } }),
    [{ id: 'x', 제목: 't', 금액: 5, 글: 't\nc' }]);
  assert.deepEqual(숨고편들({ response: { items: [{ id: 'x', serviceAmount: '1,290,000원' }, { id: 'y', serviceAmount: '가격 문의' }] } }).map((p) => p.금액), [1290000, null]);
});

test('점검은 쓰기 때 실패 기록만 남기고, 심사 통과는 알림이 나간 편만 통과기록이 적으며, 깨진 기록은 옆에 두고 새로 시작한다', async () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-판매처-'));
  try {
    const 설정파일 = path.join(방, '설정.json');
    fs.writeFileSync(설정파일, JSON.stringify(설정));
    const 상태파일 = path.join(방, '상태', '판매처점검.json');
    const 받은 = [];
    const fetchImpl = async (주소) => {
      받은.push(주소);
      if (주소.endsWith('/soomgo')) return { ok: true, json: async () => ({ response: { items: [{ id: 'a1', title: 'N', serviceAmount: 290000 }, { id: 'a2', title: '잠깐', serviceAmount: 1290000 }] } }) };
      if (주소.endsWith('/kmong')) return { ok: false, status: 503 };
      return { ok: true, text: async () => 상품쪽().html };
    };
    const 미리 = await 점검({ 설정파일, 상태파일, fetchImpl, 지금: 날('2026-12-19') });
    assert.equal(받은.length, 3);
    assert.ok(아이디(미리).includes('storefront-passed-soomgo'));
    assert.ok(!fs.existsSync(상태파일), '미리 보기는 기록을 쓰지 않는다');
    const 씀 = await 점검({ 설정파일, 상태파일, fetchImpl, 지금: 날('2026-12-19'), 쓰기: true });
    let 기록 = JSON.parse(fs.readFileSync(상태파일, 'utf8'));
    assert.equal(기록.실패['kmong-portfolio'].까닭, 'HTTP_503');
    assert.deepEqual(기록.통과, {}, '점검은 통과를 적지 않는다');
    // 알림에 실리지 않은 통과는 적지 않고, 실린 것만 적는다
    assert.equal(통과기록({ 판: 씀, 알린id: new Set(['storefront-read-kmong-portfolio']) }), 0);
    assert.equal(통과기록({ 판: 씀, 알린id: new Set(['storefront-passed-soomgo']) }), 1);
    기록 = JSON.parse(fs.readFileSync(상태파일, 'utf8'));
    assert.equal(기록.통과['soomgo/a2'], '2026-12-19');
    assert.equal(기록.실패['kmong-portfolio'].처음, '2026-12-19', '통과기록이 실패 기록을 지우지 않는다');
    const 다음날 = await 점검({ 설정파일, 상태파일, fetchImpl, 지금: 날('2026-12-20'), 쓰기: true });
    assert.deepEqual(아이디(다음날), ['storefront-read-kmong-portfolio']);
    // 깨진 기록: 미리 보기는 건드리지 않고, 쓰기 회차는 옆에 옮겨 두고 새로 시작하며 한 줄 알린다
    fs.writeFileSync(상태파일, '{깨짐');
    const 깨짐미리 = await 점검({ 설정파일, 상태파일, fetchImpl, 지금: 날('2026-12-21') });
    assert.equal(fs.readFileSync(상태파일, 'utf8'), '{깨짐');
    assert.ok(아이디(깨짐미리).includes('storefront-state-reset'));
    const 깨짐 = await 점검({ 설정파일, 상태파일, fetchImpl, 지금: 날('2026-12-21'), 쓰기: true });
    assert.equal(아이디(깨짐)[0], 'storefront-state-reset');
    assert.ok(fs.readdirSync(path.dirname(상태파일)).some((f) => f.startsWith('판매처점검.json.broken-')));
    assert.deepEqual(JSON.parse(fs.readFileSync(상태파일, 'utf8')).통과, {});
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('접수 창구는 여는 날 전에는 닫혀 있고 그날부터는 열려 있어야 하며, 제대로 열린 것은 알림이 나간 뒤 다시 싣지 않는다', () => {
  const 창구 = { 자리: [{ id: 'door', 이름: '크몽 영상 상품', 꼴: '크몽접수', 주소: 'https://example.test/door', 보는곳: 'https://example.test/d', 여는날: '2027-01-04' }] };
  const 본 = (열림, 지금, 상태, 설정 = 창구) => 판정({ 설정, 결과들: { door: { ok: true, 열림 } }, 상태, 지금 });
  const 쉬는중 = 본(false, 날('2026-12-25'));
  assert.deepEqual(쉬는중.이벤트들, []);
  assert.deepEqual(쉬는중.줄들, ['크몽 영상 상품: 접수 닫힘(여는 날 1월 4일)']);
  // 12월 23일에 있었던 일: 판매자 설정은 휴가인데 손님에게는 열려 있었다
  const 벌써 = 본(true, 날('2027-01-03', '23:59'));
  assert.deepEqual(아이디(벌써), ['storefront-early-door']);
  assert.equal(벌써.이벤트들[0].title, '크몽 영상 상품 접수가 벌써 열려 있음');
  assert.match(벌써.이벤트들[0].detail, /^1월 4일부터 받기로 했는데 손님 화면에서는 지금 맡길 수 있어요\..* https:\/\/example\.test\/d$/);
  const 아직 = 본(false, 날('2027-01-04'));
  assert.deepEqual(아이디(아직), ['storefront-late-door']);
  assert.equal(아직.이벤트들[0].title, '크몽 영상 상품 접수가 닫혀 있음');
  // 여는 날에 열렸으면 한 번 싣고, 알림이 나가 기록되면 조용하다. 기록이 없어도 이레가 지나면 싣지 않는다
  const 열림 = 본(true, 날('2027-01-04', '00:01'));
  assert.deepEqual(아이디(열림), ['storefront-passed-door']);
  assert.equal(열림.이벤트들[0].title, '크몽 영상 상품 접수 열림');
  assert.deepEqual(열림.새통과, [{ 열쇠: 'door/열림', 자리: 'door' }]);
  const 기록됨 = { 통과: { 'door/열림': '2027-01-04' } };
  assert.deepEqual(본(true, 날('2027-01-05'), 기록됨).이벤트들, []);
  assert.deepEqual(본(true, 날('2027-01-11')).이벤트들, []);
  // 다시 쉬기로 하고 여는날을 뒤로 옮기면 처음부터 새로 센다
  const 다시쉼 = structuredClone(창구);
  다시쉼.자리[0].여는날 = '2027-02-01';
  assert.deepEqual(아이디(본(true, 날('2027-01-31'), 기록됨, 다시쉼)), ['storefront-early-door']);
  assert.deepEqual(아이디(본(true, 날('2027-02-01'), 기록됨, 다시쉼)), ['storefront-passed-door']);
});

test('여는 날 이레 앞부터는 휴가나 접수 쉬기의 끝이 여는 날에 맞는지도 본다', () => {
  const 창구 = { 자리: [{ id: 'door', 이름: '크몽 영상 상품', 꼴: '크몽접수', 주소: 'https://example.test/door', 여는날: '2027-01-04' }] };
  const 본 = (저절로, d, 열림 = false) => 판정({ 설정: 창구, 결과들: { door: { ok: true, 열림, 저절로 } }, 지금: 날(d) });
  // 크몽 휴가는 하루나 주 단위로만 걸려 12월 28일 전에는 끝을 1월 4일에 맞출 수 없다. 그때까지는 줄에만 남긴다
  const 이른날 = 본('2027-01-07', '2026-12-27');
  assert.deepEqual(이른날.이벤트들, []);
  assert.deepEqual(이른날.줄들, ['크몽 영상 상품: 접수 닫힘(여는 날 1월 4일, 지금은 1월 7일에 열리게 되어 있음)']);
  const 안맞춤 = 본('2027-01-07', '2026-12-28');
  assert.deepEqual(아이디(안맞춤), ['storefront-reopen-door']);
  assert.equal(안맞춤.이벤트들[0].title, '크몽 영상 상품 접수가 1월 7일에 열리게 되어 있음');
  assert.equal(안맞춤.이벤트들[0].detail, '1월 4일부터 받기로 했으니 휴가나 접수 쉬기의 끝을 1월 4일로 맞춰야 해요.');
  assert.deepEqual(본('2027-01-04', '2026-12-28').이벤트들, []);
  assert.equal(본('', '2027-01-03').이벤트들[0].title, '크몽 영상 상품 접수를 다시 여는 날이 비어 있음');
  // 먼저 풀리게 되어 있어도 알리고, 벌써 열렸거나 여는 날에 닫힌 것은 그 말로만 알린다
  assert.deepEqual(아이디(본('2027-01-02', '2026-12-30')), ['storefront-reopen-door']);
  assert.deepEqual(아이디(본('', '2027-01-03', true)), ['storefront-early-door']);
  assert.deepEqual(아이디(본('2027-01-07', '2027-01-04')), ['storefront-late-door']);
  assert.equal(저절로여는날('크몽접수', { COMMON: { on_vacation: true, vacation: { expired_at: '27.01.07 12:00' } } }), '2027-01-07');
  assert.equal(저절로여는날('크몽접수', { COMMON: { on_vacation: true, vacation: null } }), '');
  assert.equal(저절로여는날('의뢰서접수', { state: 'paused', until: '2027-01-04' }), '2027-01-04');
  assert.equal(저절로여는날('의뢰서접수', { state: 'paused', until: '' }), '');
});

test('접수 상태는 손님에게 가는 자료로만 읽고, 모르는 꼴은 열림이나 닫힘으로 치지 않는다', async () => {
  assert.equal(열려있나('크몽접수', { COMMON: { on_vacation: true } }), false);
  assert.equal(열려있나('크몽접수', { COMMON: { on_vacation: false } }), true);
  for (const state of ['open', 'queue', 'full']) assert.equal(열려있나('의뢰서접수', { state }), true, state);
  assert.equal(열려있나('의뢰서접수', { state: 'paused', until: '2027-01-04' }), false);
  for (const [꼴, j] of [['크몽접수', {}], ['크몽접수', { COMMON: {} }], ['의뢰서접수', { state: 'closed' }], ['의뢰서접수', null]]) {
    assert.throws(() => 열려있나(꼴, j), { code: 'SHAPE_CHANGED' });
  }
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-접수-'));
  try {
    const 설정파일 = path.join(방, '설정.json');
    const 상태파일 = path.join(방, '상태.json');
    const 자리 = [
      { id: 'form', 이름: 'PULSE 의뢰서', 꼴: '의뢰서접수', 주소: 'https://example.test/form', 여는날: '2027-01-04' },
      { id: 'door', 이름: '크몽 영상 상품', 꼴: '크몽접수', 주소: 'https://example.test/door', 여는날: '2027-01-04' },
    ];
    fs.writeFileSync(설정파일, JSON.stringify({ 자리 }));
    const fetchImpl = async (주소) => ({ ok: true, json: async () => (주소.endsWith('/form') ? { state: 'open' } : { 바뀐꼴: true }) });
    const 첫날 = await 점검({ 설정파일, 상태파일, fetchImpl, 지금: 날('2027-01-04'), 쓰기: true });
    assert.deepEqual(아이디(첫날), ['storefront-passed-form']);
    assert.ok(첫날.줄들.includes('크몽 영상 상품: 읽지 못함(SHAPE_CHANGED)'), 첫날.줄들.join('\n'));
    assert.equal(통과기록({ 판: 첫날, 알린id: new Set(['storefront-passed-form']) }), 1);
    assert.deepEqual(아이디(await 점검({ 설정파일, 상태파일, fetchImpl, 지금: 날('2027-01-05'), 쓰기: true })), ['storefront-read-door']);
    const 쉬는중 = async (주소) => ({ ok: true, json: async () => (주소.endsWith('/form') ? { state: 'paused', until: '' } : { COMMON: { on_vacation: true, vacation: { expired_at: '27.01.07 12:00' } } }) });
    assert.deepEqual(아이디(await 점검({ 설정파일, 상태파일: path.join(방, '상태2.json'), fetchImpl: 쉬는중, 지금: 날('2026-12-28') })), ['storefront-reopen-form', 'storefront-reopen-door']);
    for (const 틀림 of [{ ...자리[0], 여는날: '1월 4일' }, { ...자리[0], 있어야: [{ 글: 'x', 뜻: 'y', 부터: '2027-1-4' }] }, { ...자리[0], 없어야: [{ 글: 'x' }] }]) {
      fs.writeFileSync(설정파일, JSON.stringify({ 자리: [틀림] }));
      assert.throws(() => 설정읽기(설정파일), { code: 'SHAPE_CHANGED' });
    }
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

const 전달자리 = { id: 'delivery', 이름: '크몽 전자책 코드 전달', 꼴: '예약실행', 예약: '전달 예약', 늦음시간: 3,
  멈추면: '그사이 책을 산 손님은 코드를 받지 못했을 수 있어요.', 전달기록: 'book-orders/kmong-delivery-v1', 보는곳: 'https://example.test/orders' };

test('코드 전달 예약이 멈추거나 꺼지면 알리고, PC를 막 켠 동안은 기다리며, 코드가 나갔는지 확인 안 된 주문을 맨 먼저 알린다', () => {
  const 지금 = 날('2026-12-25');
  const 본 = (r = {}) => 판정({ 설정: { 자리: [전달자리] }, 지금,
    결과들: { delivery: { ok: true, 상태: 'ACTIVE', 지난: 날('2026-12-25', '08:20'), 켜진시간: 100, 준비: true, 못보냄: 0, ...r } } });
  assert.deepEqual(본().이벤트들, []);
  assert.deepEqual(본().줄들, ['크몽 전자책 코드 전달: 12월 25일 8시 20분에 돎']);
  const 밤새 = { 지난: 날('2026-12-24', '23:19') };
  const 멈춤 = 본(밤새);
  assert.deepEqual(아이디(멈춤), ['storefront-stopped-delivery']);
  assert.equal(멈춤.이벤트들[0].title, '크몽 전자책 코드 전달 멈춤');
  assert.equal(멈춤.이벤트들[0].detail, '12월 24일 23시 19분 뒤로 끝까지 돌지 못했어요. 그사이 책을 산 손님은 코드를 받지 못했을 수 있어요. Codex 앱이 켜져 있는지, 사용량이 남아 있는지 확인이 필요해요. https://example.test/orders');
  assert.deepEqual(본({ ...밤새, 켜진시간: 0.2 }).이벤트들, [], 'PC를 막 켰으면 앱이 밀린 회차를 돌릴 틈을 준다');
  assert.deepEqual(아이디(본({ 지난: 날('2026-12-24', '08:20'), 켜진시간: 0.2 })), ['storefront-stopped-delivery'], '아침마다 새로 켜는 PC라도 하루가 넘으면 알린다');
  assert.deepEqual(본({ 지난: 날('2026-12-25', '06:00') }).이벤트들, [], '세 시간까지는 기다린다');
  assert.match(본({ 상태: 'PAUSED' }).이벤트들[0].detail, /^예약이 꺼져 있어요\. 그사이 책을 산/);
  assert.match(본({ 상태: '', 지난: 0 }).이벤트들[0].detail, /^예약이 없어졌어요\./);
  assert.match(본({ 지난: 0 }).이벤트들[0].detail, /^아직 한 번도 끝까지 돌지 못했어요\./);
  const 말함 = 본({ 남긴말: [{ 때: 날('2026-12-24', '15:15'), 말: '다시 됩니다.' }, { 때: 날('2026-12-24', '13:31'), 말: '확인하지 못했습니다.' }] });
  assert.deepEqual(아이디(말함), ['storefront-said-delivery']);
  assert.equal(말함.이벤트들[0].title, '크몽 전자책 코드 전달에서 온 소식');
  assert.equal(말함.이벤트들[0].detail, '12월 24일 15시 15분 「다시 됩니다.」 앞서 「확인하지 못했습니다.」 https://example.test/orders');
  const 긴말 = 본({ 남긴말: [15, 14, 13].map((시) => ({ 때: 날('2026-12-24', `${시}:31`), 말: '긴 말 '.repeat(80) })) }).이벤트들[0].detail;
  assert.ok(긴말.length <= 240 && 긴말.endsWith(' https://example.test/orders'), `아침 한 통에서 주소가 잘리지 않는다(${긴말.length}자)`);
  const 다막힘 = 본({ ...밤새, 못보냄: 2, 준비: false });
  assert.deepEqual(아이디(다막힘), ['storefront-unsent-delivery', 'storefront-supply-delivery', 'storefront-stopped-delivery']);
  assert.equal(다막힘.이벤트들[0].title, '코드가 나갔는지 확인 안 된 주문 2건');
  assert.equal(다막힘.이벤트들[1].title, '크몽 전자책 코드 전달에 쓸 자료가 맞지 않음');
  assert.deepEqual(다막힘.줄들, ['크몽 전자책 코드 전달: 12월 24일 23시 19분 뒤로 끝까지 돌지 못했어요, 확인 안 된 주문 2건, 보낼 자료가 맞지 않음']);
});

// Codex 앱의 예약 기록에서 점검이 읽는 표와 칸, 그리고 대화 기록에서 한 차례가 끝났다는 줄
async function 예약기록(집) {
  const { DatabaseSync } = await import('node:sqlite');
  fs.mkdirSync(path.join(집, 'sqlite'), { recursive: true });
  const db = new DatabaseSync(path.join(집, 'sqlite', 'codex.db'));
  db.exec(`CREATE TABLE automations (id TEXT, name TEXT, status TEXT, last_run_at INTEGER, target_thread_id TEXT);
    CREATE TABLE automation_runs (thread_id TEXT, automation_id TEXT, created_at INTEGER, updated_at INTEGER, archived_assistant_message TEXT)`);
  return db;
}
const 끝 = (때, 답) => JSON.stringify({ timestamp: new Date(때).toISOString(), type: 'event_msg', payload: { type: 'task_complete', last_agent_message: 답 } });

test('예약 상태는 Codex 앱의 기록에서, 확인 안 된 주문은 전달 기록의 파일 이름과 시각에서만 읽는다', async () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-전달-'));
  try {
    const 지금 = 날('2026-12-25');
    const env = { CODEX_HOME: path.join(방, 'codex'), LOCALAPPDATA: path.join(방, 'local') };
    const 읽기 = (z = 전달자리, 더 = {}) => 예약읽기(z, { 지금, env, 켜진시간: 50, 자료확인: async () => true, ...더 });
    await assert.rejects(읽기(), '기록이 없으면 멈춘 것으로 치지 않고 못 읽은 것으로 둔다');
    const db = await 예약기록(env.CODEX_HOME);
    const 넣기 = db.prepare('INSERT INTO automations VALUES (?, ?, ?, ?, ?)');
    넣기.run('p', '전달 예약', 'PAUSED', 날('2026-12-25', '08:50'), null);
    넣기.run('q', '전달 예약', 'ACTIVE', 날('2026-12-25', '08:20'), null);
    넣기.run('r', '다른 예약', 'ACTIVE', 날('2026-12-25', '08:55'), null);
    넣기.run('a', '이어 도는 예약', 'ACTIVE', 날('2026-12-25', '08:55'), 'th-1');
    넣기.run('c', '대화 없는 예약', 'ACTIVE', 날('2026-12-25', '08:55'), 'th-9');
    db.close();
    // 사용량 한도에 걸리면 회차는 시작한 때만 새로 찍고 답 없이 끝난다. 답을 남기고 끝난 때로 센다
    const 대화방 = path.join(env.CODEX_HOME, 'sessions', '2026', '12', '23');
    fs.mkdirSync(대화방, { recursive: true });
    const 전갈 = (판단, 말, 누구 = 'a') => `<heartbeat> <automation_id>${누구}</automation_id> <decision>${판단}</decision> <message>${말}</message> </heartbeat>`;
    const 기록글 = ['잘린 줄 "task_complete"', 끝(날('2026-12-24', '08:31'), 전갈('NOTIFY', '하루가 지난 말')),
      끝(날('2026-12-24', '13:31'), 전갈('NOTIFY', '주문을 확인하지\n못했습니다.')), 끝(날('2026-12-24', '14:15'), 전갈('DONT_NOTIFY', '이미 알렸습니다.')),
      끝(날('2026-12-25', '02:19'), 전갈('DONT_NOTIFY', '새 주문이 없습니다.')), 끝(날('2026-12-25', '03:05'), 전갈('NOTIFY', '같은 대화를 쓰는 다른 예약의 말', 'b')), 끝(날('2026-12-25', '03:19'), null), 끝(날('2026-12-25', '08:55'), null), ''].join('\n');
    fs.writeFileSync(path.join(대화방, 'rollout-2026-12-23T21-48-20-th-1.jsonl'), 기록글);
    const 이어도는 = await 읽기({ ...전달자리, 예약: '이어 도는 예약', 전달기록: undefined });
    assert.deepEqual(이어도는.남긴말, [{ 때: 날('2026-12-24', '13:31'), 말: '주문을 확인하지 못했습니다.' }], '이 예약이 하루 안에 알릴 일로 남긴 말만 옮긴다');
    assert.equal(이어도는.지난, 날('2026-12-25', '02:19'));
    // 대화를 보관함으로 옮겨도 마지막으로 끝난 때를 찾는다
    fs.renameSync(path.join(env.CODEX_HOME, 'sessions'), path.join(env.CODEX_HOME, 'archived_sessions'));
    assert.equal((await 읽기({ ...전달자리, 예약: '이어 도는 예약', 전달기록: undefined })).지난, 날('2026-12-25', '02:19'));
    assert.deepEqual(아이디(판정({ 설정: { 자리: [전달자리] }, 결과들: { delivery: 이어도는 }, 지금 })), ['storefront-said-delivery', 'storefront-stopped-delivery']);
    await assert.rejects(읽기({ ...전달자리, 예약: '대화 없는 예약' }), { code: 'SHAPE_CHANGED' });
    assert.deepEqual(await 읽기(), { ok: true, 상태: 'ACTIVE', 지난: 날('2026-12-25', '08:20'), 남긴말: [], 켜진시간: 50, 준비: true, 못보냄: 0 }, '전달 기록 폴더가 아직 없어도 읽힌다');
    assert.deepEqual(await 읽기({ ...전달자리, 예약: '없는 예약', 전달기록: undefined }), { ok: true, 상태: '', 지난: 0, 남긴말: [], 켜진시간: 50 });
    const 기록 = path.join(env.LOCALAPPDATA, 'synk', 전달자리.전달기록);
    const 맡기 = (이름, 보냄, 때) => {
      fs.mkdirSync(path.join(기록, 이름), { recursive: true });
      fs.writeFileSync(path.join(기록, `${이름}.claim`), 'x');
      fs.utimesSync(path.join(기록, `${이름}.claim`), 때 / 1000, 때 / 1000);
      if (보냄) fs.writeFileSync(path.join(기록, 이름, 'sent'), 'x');
    };
    맡기('kmong-보냄', true, 날('2026-12-24'));
    맡기('kmong-막힘', false, 날('2026-12-24', '22:15'));
    맡기('kmong-보내는중', false, 날('2026-12-25', '08:20'));
    맡기('kmong-지난일', false, 날('2026-12-22', '08:00'));
    fs.writeFileSync(path.join(기록, 'ready'), 'x');
    assert.equal((await 읽기()).못보냄, 1, '보낸 주문, 지금 보내는 주문, 사흘 넘게 알린 주문은 세지 않는다');
    assert.equal((await 읽기(전달자리, { 자료확인: async () => false })).준비, false);
    const 모듈깨짐 = await 읽기(전달자리, { 자료확인: async () => { throw new Error('모듈 없음'); } });
    assert.deepEqual([모듈깨짐.준비, 모듈깨짐.상태, 모듈깨짐.못보냄], [false, 'ACTIVE', 1], '자료 확인이 깨져도 멈춤과 확인 안 된 주문은 가려지지 않는다');

    const 설정파일 = path.join(방, '설정.json');
    const 상태파일 = path.join(방, '상태.json');
    fs.writeFileSync(설정파일, JSON.stringify({ 자리: [전달자리] }));
    const 본 = (예약보기, d) => 점검({ 설정파일, 상태파일, 지금: 날(d), 쓰기: true, 예약보기, fetchImpl: () => assert.fail('예약은 네트워크로 읽지 않는다') });
    assert.deepEqual(아이디(await 본(() => 읽기(), '2026-12-25')), ['storefront-unsent-delivery']);
    const 못읽음 = async () => { throw Object.assign(new Error('x'), { code: 'ERR_SQLITE_ERROR' }); };
    assert.deepEqual((await 본(못읽음, '2026-12-26')).이벤트들, []);
    const 둘째날 = await 본(못읽음, '2026-12-27');
    assert.equal(둘째날.이벤트들[0].title, '크몽 전자책 코드 전달 실행 기록 2일째 못 읽음');
    assert.match(둘째날.이벤트들[0].detail, /Codex 앱의 기록 자리나 꼴이 바뀌었는지/);
    for (const 틀림 of [{ 예약: '' }, { 늦음시간: 0 }, { 멈추면: '' }]) {
      fs.writeFileSync(설정파일, JSON.stringify({ 자리: [{ ...전달자리, ...틀림 }] }));
      assert.throws(() => 설정읽기(설정파일), { code: 'SHAPE_CHANGED' });
    }
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('회차마다 새 대화를 여는 예약은 답을 남긴 회차로 세고, 빈손 회차만 이어지면 멈춤으로 알린다', async () => {
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-회차-'));
  try {
    const 집 = path.join(방, 'codex');
    const db = await 예약기록(집);
    const 예약넣기 = db.prepare("INSERT INTO automations VALUES (?, ?, 'ACTIVE', ?, NULL)");
    const 회차넣기 = db.prepare('INSERT INTO automation_runs VALUES (?, ?, ?, ?, ?)');
    // 앱은 잘 끝난 회차를 보관하며 답을 함께 적기도 하고 대화 기록에만 남기기도 한다. 사용량 한도로 끝나면 거기도 비어 있다
    const 회차 = (누구, 시작, { 보관한답 = null, 대화의답 = null, 바뀐때 = 시작 + 4 * 60_000, 방 = path.join('sessions', ...한국날(시작).split('-')) }) => {
      const 대화 = `${누구}-${시작}`, 끝난때 = 시작 + 4 * 60_000;
      회차넣기.run(대화, 누구, 시작, 바뀐때, 보관한답);
      if (보관한답) return;
      fs.mkdirSync(path.join(집, 방), { recursive: true });
      fs.writeFileSync(path.join(집, 방, `rollout-${대화}.jsonl`), `${끝(끝난때, 대화의답)}\n`);
    };
    for (const 누구 of ['답 뒤로 빈손', '처음부터 빈손', '보관 안 함', '파일만 보관']) {
      예약넣기.run(누구, 누구, 날('2026-12-26', '08:36'));
      for (const 시 of ['06:32', '07:36', '08:36']) 회차(누구, 날('2026-12-26', 시), {});
    }
    // 앱은 지난 회차를 보관하거나 거기서 말을 이어도 바뀐 때를 새로 찍는다. 그것을 방금 돈 것으로 세지 않는다
    회차('답 뒤로 빈손', 날('2026-12-25', '03:39'), { 보관한답: '새 문의가 없습니다.', 바뀐때: 날('2026-12-26', '08:50') });
    회차('답 뒤로 빈손', 날('2026-12-25', '02:39'), { 보관한답: '새 문의가 없습니다.' });
    회차('보관 안 함', 날('2026-12-26', '07:50'), { 대화의답: '확인할 문의가 있어 보관하지 않습니다.' });
    회차('파일만 보관', 날('2026-12-26', '07:50'), { 대화의답: '새 문의가 없습니다.', 방: 'archived_sessions' });
    // 며칠을 빈손이어도 마지막으로 답한 때는 그대로다. 빈칸이나 줄바꿈만 남긴 것은 답이 아니다
    예약넣기.run('며칠째 빈손', '며칠째 빈손', 날('2026-12-26', '08:36'));
    회차('며칠째 빈손', 날('2026-12-22', '08:35'), { 보관한답: '새 문의가 없습니다.' });
    for (let n = 0; n < 60; n += 1) 회차넣기.run(`오래-${n}`, '며칠째 빈손', 날('2026-12-23', '08:36') + n * 3_600_000, 날('2026-12-26', '08:36'), null);
    회차('며칠째 빈손', 날('2026-12-26', '07:36'), { 보관한답: '\n' });
    회차('며칠째 빈손', 날('2026-12-26', '08:36'), { 대화의답: ' \n' });
    db.close();

    const 자리 = { id: 'watch', 이름: '크몽 새 문의 확인', 꼴: '예약실행', 늦음시간: 3, 멈추면: '그사이 온 문의는 알림이 가지 않았을 수 있어요.' };
    const 본 = async (예약, 지금 = 날('2026-12-26')) => {
      const watch = await 예약읽기({ ...자리, 예약 }, { 지금, env: { CODEX_HOME: 집 }, 켜진시간: 50 });
      return { 지난: watch.지난, ...판정({ 설정: { 자리: [자리] }, 결과들: { watch }, 지금 }) };
    };
    const 멈춤 = await 본('답 뒤로 빈손');
    assert.equal(멈춤.지난, 날('2026-12-25', '03:39'), '방금 시작했어도 답 없이 끝난 회차는 세지 않는다');
    assert.deepEqual(아이디(멈춤), ['storefront-stopped-watch']);
    assert.match(멈춤.이벤트들[0].detail, /^12월 25일 3시 39분 뒤로 끝까지 돌지 못했어요\. 그사이 온 문의는/);
    assert.equal((await 본('며칠째 빈손')).지난, 날('2026-12-22', '08:35'));
    // 답이 하나도 없으면 남아 있는 가장 오래된 회차부터 센다. 갓 만든 예약은 세 시간까지 기다린다
    const 처음부터 = await 본('처음부터 빈손', 날('2026-12-26', '09:33'));
    assert.equal(처음부터.지난, 날('2026-12-26', '06:32'));
    assert.deepEqual(아이디(처음부터), ['storefront-stopped-watch']);
    assert.deepEqual((await 본('처음부터 빈손')).이벤트들, []);
    for (const 누구 of ['보관 안 함', '파일만 보관']) {
      const 돎 = await 본(누구);
      assert.deepEqual([돎.줄들, 돎.이벤트들], [['크몽 새 문의 확인: 12월 26일 7시 50분에 돎'], []], 누구);
    }
  } finally {
    fs.rmSync(방, { recursive: true, force: true });
  }
});

test('부터와 까지가 붙은 기대 글은 그 기간에만 본다', () => {
  const 기간 = structuredClone(설정);
  기간.자리[2].있어야.push({ 글: 'D-DAY', 뜻: '시작일 안내', 까지: '2027-01-03' });
  기간.자리[2].없어야.push({ 글: 'D-DAY', 뜻: '지난 시작일 안내', 부터: '2027-01-04', 말: '아직 보임' });
  기간.자리 = [기간.자리[2]];
  const 본 = (더, d) => 판정({ 설정: 기간, 결과들: { 'kmong-gig': 상품쪽({ 더: `정해진 AI 모델 중에서${더}` }) }, 지금: 날(d) }).이벤트들.map((e) => e.detail);
  assert.deepEqual(본('D-DAY', '2027-01-03'), []);
  assert.match(본('', '2027-01-03')[0], /^시작일 안내 안 보임\./);
  assert.deepEqual(본('', '2027-01-04'), []);
  assert.match(본('D-DAY', '2027-01-04')[0], /^지난 시작일 안내 아직 보임\./);
});

test('저장소의 기대값 파일이 꼴에 맞고, 공개 저장소에 둘 수 없는 값이 없다', () => {
  const s = 설정읽기(기본설정파일);
  // 아침 알림은 한 통에 여덟 건까지만 싣는다. 돈을 낸 손님이 기다리는 일과 접수 창구를 뒤에 두면 다른 알림에 밀려 잘릴 수 있다
  assert.deepEqual(s.자리.map((z) => z.id), ['kmong-book-delivery', 'pulse-request', 'kmong-gig-door', 'kmong-inquiry-watch', 'soomgo', 'kmong-portfolio', 'kmong-gig', 'kmong-book']);
  for (const z of s.자리) for (const p of z.편 || []) if (p.심사) assert.ok(p.심사.낸날 <= p.심사.기한, `${z.id}/${p.id}`);
  const 글 = fs.readFileSync(기본설정파일, 'utf8');
  assert.doesNotMatch(글, /@[a-z0-9.-]+\.[a-z]{2,}|token|password|비밀번호/i);
  assert.throws(() => 설정읽기(path.join(os.tmpdir(), '없는-판매처-설정.json')));
});
