'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {LIST, detail} = require('../src/solio-notice-source.cjs');
const {SIDO, regionsOf, createNoticeReader, storeText, lineOf, docOf, toRow} = require('../src/solio-bot-notices.cjs');

const no = i => 'PBLN_' + String(i).padStart(15, '0');
const today = '2026-12-14';
const info = {no: no(1), title: '[충남] 소상공인 창업 지원', agency: '충청남도', period: '접수 중', deadline: ''};
const page = (finalUrl, text) => ({status: 'ok', finalUrl, text});
const reader = read => createNoticeReader({fetcher: {read}});
const tr = (i, end = '') => '<tr><td>1</td><td>분야</td><td><a href="/sii/siia/selectSIIA200Detail.do?pblancId=' +
  no(i) + '">제목</a></td><td>' + (end ? end + '까지' : '접수 중') + '</td><td>기관</td><td></td><td></td><td></td></tr>';
const list = (...rows) => '<tbody>' + rows.join('') + '</tbody>';

test('맨 앞 꼬리표와 시도 정식 이름을 읽는다', () => {
  const names = ['서울특별시', '부산광역시', '대구광역시', '인천광역시', '광주광역시', '대전광역시', '울산광역시',
    '세종특별자치시', '경기도', '강원특별자치도', '충청북도', '충청남도', '전북특별자치도', '전라남도', '경상북도', '경상남도', '제주특별자치도'];
  assert.equal(SIDO.length, 17);
  names.forEach((agency, i) => {
    assert.deepEqual(regionsOf({title: '제목', agency}), [SIDO[i]]);
    assert.deepEqual(regionsOf({title: '[' + SIDO[i] + '] 제목', agency: '중소벤처기업부'}), [SIDO[i]]);
  });
  assert.deepEqual(regionsOf({title: '[전남광주] 공고'}), ['전남', '광주']);
  assert.deepEqual(regionsOf({agency: '전남광주통합특별시'}), ['전남', '광주']);
  assert.deepEqual(regionsOf({title: '[긴급] 공고 [충남]', agency: '중소벤처기업부'}), []);
});

test('오늘 마감은 남기고 중복을 빼며 모두 본 쪽에서 멈춘다', async () => {
  const urls = [];
  const pages = [list(tr(1), tr(2, '2026-12-13'), tr(3, today)), list(tr(3), tr(4)), list(tr(1))];
  const got = await reader(url => { urls.push(url); return page(url, pages.shift()); }).fresh({seen: new Set([no(1)]), today});
  assert.deepEqual(urls, [LIST, LIST + '&cpage=2', LIST + '&cpage=3']);
  assert.deepEqual(got.rows.map(row => row.no), [no(3), no(4)]);
  assert.equal(got.rows[0].deadline, today);
  assert.equal(got.more, false);
});

test('열 쪽이 모두 새 공고면 더 있다는 표시를 남긴다', async () => {
  let count = 0;
  const got = await reader(url => page(url, list(tr(++count)))).fresh({seen: [], today});
  assert.equal(count, 10);
  assert.equal(got.rows.length, 10);
  assert.equal(got.more, true);
});

test('읽기 실패와 형식 오류, 내려간 공고를 구분한다', async () => {
  for (const read of [() => { throw Error(); }, () => page('other', ''), () => ({status: 'timeout'})]) {
    assert.deepEqual(await reader(read).fresh({seen: [], today}), {ok: false, code: 'SOURCE'});
    assert.deepEqual(await reader(read).body(no(1)), {ok: false, code: 'SOURCE'});
  }
  const bad = {ok: false, code: 'FORMAT'}, gone = {ok: false, code: 'GONE'};
  assert.deepEqual(await reader(url => page(url, '다른 표')).fresh({today}), bad);
  // 내려간 공고(404, 410)와 읽을 수 없는 번호만 다시 읽어도 소용없는 것으로 가른다
  for (const http of [404, 410]) assert.deepEqual(await reader(() => ({status: 'error', http})).body(no(1)), gone);
  assert.deepEqual(await reader(() => ({status: 'error', http: 500})).body(no(1)), {ok: false, code: 'SOURCE'});
  assert.deepEqual(await reader(assert.fail).body('../'), gone);
  // 200으로 온 점검 안내나 바뀐 꼴은 형식 오류로 남겨 다시 읽는다
  for (const text of ['사업개요 짧음', '가'.repeat(200), '<p>잠시 점검 중입니다</p>']) assert.deepEqual(await reader(url => page(url, text)).body(no(1)), bad);
});

test('사업개요와 안내 문구 사이의 문단과 문자 참조를 복원한다', async () => {
  const html = '<script>사업개요</script>머리<h3>사업개요</h3><style>숨김</style><div>첫째 &amp; 둘째<br/>셋째&nbsp;  넷째</div>' +
    '<li>다섯째&#32;여섯째</li><p>신청&#x20;대상</p><dt>설명</dt><dd>자세한 내용</dd><tr><td>기한</td></tr>※ 본 지원사업 뒤';
  const got = await reader(url => page(url, html)).body(no(1));
  assert.deepEqual(got, {ok: true, text: '사업개요\n첫째 & 둘째\n셋째 넷째\n다섯째 여섯째\n신청 대상\n설명\n자세한 내용\n기한'});
  let path;
  const long = await reader(url => { path = url; return page(url, '사업개요' + '가'.repeat(7000)); }).body(no(1));
  assert.equal(path, detail(no(1)));
  assert.equal(long.text.length, 6000);
});

test('지정한 칸만 한 줄씩 쓰고 긴 칸의 뒷부분에 비밀값이 있어도 통째로 뺀다', () => {
  const canon = {identity: {brandName: '이름', oneLiner: '가\n 나', stage: 'operating', industry: '업종값'},
    essence: {products: '가'.repeat(501), pricing: '다른 값', differentiators: '나'.repeat(510) + ' sk-' + 'a'.repeat(22)},
    audience: {targetCustomers: '손님값', channels: '채널'}};
  assert.equal(storeText(canon, {sido: '서울', sigungu: '마포구'}), [
    '가게가 있는 곳: 서울 마포구', '하는 일: 가 나', '업종: 업종값', '상품: ' + '가'.repeat(500), '단계: 운영 중', '손님: 손님값',
  ].join('\n'));
  assert.equal(storeText({}, {}), '');
  // 강점이 정상으로 들어가는 경우: 빼야 할 칸(이름, 가격, 채널)이 섞이지 않은 입력으로 따로 본다
  assert.equal(storeText({essence: {differentiators: '강점값'}, identity: {industry: '업종값'}}, {sido: '부산', sigungu: ''}),
    ['가게가 있는 곳: 부산', '업종: 업종값', '강점: 강점값'].join('\n'));
  assert.equal(lineOf(info), info.title + ' | 충청남도 | 접수 중');
  assert.equal(lineOf({...info, title: '가'.repeat(250)}).length, 220);
  assert.equal(docOf(info, '본문'), info.title + '\n충청남도\n접수 중\n본문');
});

test('목록에 없는 이름과 근거 없는 답을 버리고 본래 공고 정보를 지킨다', () => {
  const answer = {verdict: 'fit', name: '창업 소상-공인', gain: '가\u0001\n나', check: '가'.repeat(125),
    title: '바뀐 제목', no: '다른 번호', agency: '다른 기관', deadline: '2025-01-01'};
  const at = '2026-12-14T03:00:00.000Z';
  assert.deepEqual(toRow(info, answer, at), {...info, found: at, name: answer.name, gain: '가 나', why: '', check: '가'.repeat(120), ready: ''});
  // 이름 거르기와 판정은 따로 본다: 제목에 없는 낱말이면 fit이어도 이름을 비우고, check여도 제목에 있는 이름은 남긴다
  assert.equal(toRow(info, {...answer, name: '창업 모집'}, at).name, '');
  assert.equal(toRow(info, {...answer, verdict: 'check'}, at).name, answer.name);
  // 금액은 소수점과 자릿수까지 제목의 숫자와 통째로 맞아야 한다
  const money = {...info, title: '시설자금 1.5억원, 운영자금 1,000만원 지원'};
  for (const [name, kept] of [['1.5억원', true], ['15억원', false], ['5억원', false], ['1000만원', true], ['100만원', false], ['운영자금 1,000만원', true]]) {
    assert.equal(toRow(money, {...answer, name}, at).name, kept ? name : '', name);
  }
  // 이름의 수는 제목의 같은 자리에서 온전한 수로 맞아야 한다. 다른 자리의 「제5차」가 「5억원」을 받쳐 주지 않는다
  const series = {...info, title: '제5차 시설자금 1.5억원 지원'};
  for (const [name, kept] of [['시설자금 5억원', false], ['시설자금 5 억원', false], ['시설자금 1.5 억원', true], ['시설자금 1.5억원', true],
    ['제5차 시설자금', true], ['5차 시설자금', true], ['5 차 시설자금', true], ['15차 시설자금', false]]) {
    assert.equal(toRow(series, {...answer, name}, at).name, kept ? name : '', name);
  }
  assert.equal(toRow({...info, title: '제15차 창업 지원'}, {...answer, name: '5차 창업'}, at).name, '', '「제15차」 속의 「5차」');
  // 퍼센트와 목록에 없는 단위도 수와 한 덩이로 맞아야 한다
  const rate = {...info, title: '제3차 융자 2.3% 금리 지원(업체당 7천만원)'};
  for (const [name, kept] of [['융자 3% 금리', false], ['융자 3 % 금리', false], ['융자 2.3% 금리', true], ['업체당 7천만원', true]]) {
    assert.equal(toRow(rate, {...answer, name}, at).name, kept ? name : '', name);
  }
  const times = {...info, title: '제5기 시설자금 1.5배 지원'};
  for (const [name, kept] of [['시설자금 5 배', false], ['시설자금 5배', false], ['시설자금 1.5배', true], ['제5기 시설자금', true]]) {
    assert.equal(toRow(times, {...answer, name}, at).name, kept ? name : '', name);
  }
  assert.equal(toRow(info, {...answer, gain: ' \n'}, at), null);
  assert.equal(toRow(info, {...answer, verdict: 'no'}, at), null);
});
