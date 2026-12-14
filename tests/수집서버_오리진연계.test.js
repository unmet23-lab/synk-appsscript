'use strict';
// 수집 서버 → 오리진 스냅샷 시험(docs/오리진/설계_RSI_v2.md 1.3 ~ 1.5): 근거 상태 · 분해표 · 부서 · 점수 · 발행(순번 · 0건 · 안 바뀜) · 선별 훅 · PC 받기.
// 바깥 인터넷을 열지 않는다. 주소와 사례는 지어낸 값이다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const 코드 = path.resolve(__dirname, '../tools/수집서버');
const 부르기 = (상대) => import(pathToFileURL(path.join(코드, 상대)).href);
const { 받기, 자리정하기, 원격원문 } = require('../tools/수집서버/받기.cjs');
const python = process.platform === 'win32' ? 'python' : 'python3';
const 지금 = Date.UTC(2026, 11, 4, 3, 0); // 12-04 12:00 KST

function 임시(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-origin-export-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const 기본근거 = 'https://proof.synk-qa.kr/p';
const 사실 = (name, value, check = null, 덧 = {}) => ({ name, value, sourceUrl: 기본근거, quote: '비밀인용문: this exact sentence must never leave the server', check, ...덧 });
const 제품주소 = (n) => `https://product.synk-qa.kr/${n}`;
const 카드 = (n, 덧 = {}) => ({
  id: `benchmark:${String(n).padStart(24, '0')}`, section: 'benchmark', title: `제품 ${n}`, url: 제품주소(n), officialUrl: null, organizer: '가상회사', round: null,
  summary: '하루 세 문제', whyUs: '작게 시험', facts: [사실('대상 부서', 'ACADEMY'), 사실('핵심 흐름', '열기 → 풀기 → 도장'), 사실('검증 수치', '평점 4.8', '확인됨', { sourceUrl: 제품주소(n) })],
  firstSeenAt: '2026-12-01T01:00:00.000Z', lastSeenAt: '2026-12-03T01:00:00.000Z', screen: { status: 'pass', reason: '[우선:상 · 부서:ACADEMY] 좋다' }, decision: null, ...덧,
});
const 모음 = (...cards) => Object.fromEntries(cards.map((c) => [c.id, c]));
const 결정 = (status, 덧 = {}) => ({ id: 'x', status, note: '유호님만 보는 메모', decidedAt: '2026-12-03T05:00:00.000Z', ...덧 });
const 나무 = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort() : []);

test('같은 쪽 주소는 호스트 표기와 추적값을 접고 경로와 쿼리의 콘텐츠 ID를 구별한다', () => {
  const { 쪽열쇠, 같은쪽주소 } = require('../tools/lib/오리진스냅샷.cjs');
  const 대표 = 'https://WWW.Product.synk-qa.kr/Features/?q=b&q=a&id=4&utm_source=x#intro';
  assert.equal(쪽열쇠(대표), 'product.synk-qa.kr/Features?id=4&q=a&q=b');
  for (const 호스트 of ['product.synk-qa.kr', 'm.product.synk-qa.kr', 'mobile.product.synk-qa.kr']) {
    assert.ok(같은쪽주소(대표, `http://${호스트}/Features?id=4&q=a&fbclid=z&q=b`));
  }
  assert.ok(같은쪽주소('https://youtu.be/video1?t=4&si=x', 'https://www.youtube.com/watch?v=video1&t=4'));
  assert.ok(같은쪽주소('https://old.reddit.com/r/SUB/comments/AbC/title', 'https://new.reddit.com/r/sub/comments/abc/other-title/'));
  assert.ok(같은쪽주소('https://another.reddit.com/r/SUB/comments/AbC/title', 'https://another.reddit.com/r/sub/comments/abc'));
  for (const [a, b] of [
    ['https://90seconds.com/self-serve/', 'https://90seconds.com/customers/paypal'],
    ['https://apps.apple.com/kr/app/test/id1234', 'https://product.synk-qa.kr/kr/app/test/id1234'],
    ['https://product.synk-qa.kr/Features?id=a', 'https://product.synk-qa.kr/Features?id=b'],
    ['https://product.synk-qa.kr/?keyword=design', 'https://product.synk-qa.kr/?keyword=video'],
    ['https://product.synk-qa.kr/?design=1', 'https://product.synk-qa.kr/?design=2'],
    ['https://product.synk-qa.kr/Features', 'https://product.synk-qa.kr/features'],
    ['https://youtu.be/video1', 'https://youtube.com/watch?v=video2'],
    ['https://reddit.com/r/sub/comments/abc', 'https://reddit.com/r/sub/comments/def'],
  ]) assert.equal(같은쪽주소(a, b), false, a);
  for (const u of [null, '', 'javascript:alert(1)', 'file:///tmp/x', 'https://user:pw@x.kr/', 'https://x.kr/u/alice%40example.com']) {
    assert.equal(쪽열쇠(u), '', String(u));
    assert.equal(같은쪽주소(u, u), false, String(u));
  }
});

test('쪽열쇠는 유튜브 시작 시각을 제외하고 레딧 댓글 ID는 보존한다', () => {
  const { 쪽열쇠, 같은쪽주소 } = require('../tools/lib/오리진스냅샷.cjs');
  assert.equal(쪽열쇠('https://youtu.be/video1?t=4&si=x'), 'youtube.com/watch?v=video1');
  assert.ok(같은쪽주소('https://www.youtube.com/watch?v=video1', 'https://youtu.be/video1?t=4'));
  assert.ok(같은쪽주소('https://youtube.com/watch?v=video1&t=10', 'https://youtube.com/watch?v=video1&t=20'));
  assert.equal(같은쪽주소('https://youtube.com/shorts/video1?t=4', 'https://youtube.com/shorts/video1?t=8'), false);
  const 댓글 = 'https://old.reddit.com/r/SUB/comments/AbC/title/DeF';
  assert.equal(쪽열쇠(댓글), 'reddit.com/r/sub/comments/abc/_/def');
  assert.ok(같은쪽주소(댓글, 'https://new.reddit.com/r/sub/comments/abc/other-title/def/'));
  assert.equal(같은쪽주소(댓글, 'https://reddit.com/r/sub/comments/abc/title/ghi'), false);
  assert.equal(같은쪽주소(댓글, 'https://reddit.com/r/sub/comments/abc/title'), false);
});

test('공개 주소에서 빠지는 콘텐츠 쿼리도 출처 비교에서는 구별한다', async () => {
  const { 쪽열쇠, 같은쪽주소 } = require('../tools/lib/오리진스냅샷.cjs');
  const { 카드근거상태, 수치확인됨, 사실출처주소, 사실출처일치, 오리진스냅샷만들기, 오리진스냅샷md } = await 부르기('lib/오리진연계.mjs');
  const 쪽 = 'https://product.synk-qa.kr/';
  assert.equal(쪽열쇠(`${쪽}?s=design&productNo=1&page=2&SAMLResponse=fixture&utm_source=x#top`), 'product.synk-qa.kr?page=2&productNo=1&s=design');
  assert.equal(쪽열쇠(`${쪽}?s=alice%40example.com`), '');
  for (const 키 of ['author', 'code', 'keywords', 'searchKeyword', 'designer', 'insight', 'passage']) {
    assert.equal(쪽열쇠(`${쪽}?${키}=A1`), `product.synk-qa.kr?${키}=A1`);
    assert.equal(같은쪽주소(`${쪽}?${키}=A1`, `${쪽}?${키}=B2`), false, 키);
  }
  for (const [대표쿼리, 사실쿼리] of [['s=design', 's=video'], ['productNo=1', 'productNo=2'], ['author=1', 'author=2'], ['code=A1', 'code=B2']]) {
    const 대표 = `${쪽}?${대표쿼리}`;
    const f = 사실('검증 수치', '전환율 20%', '확인됨', { sourceUrl: `${쪽}?${사실쿼리}` });
    const c = 카드(1, { officialUrl: 대표, facts: [f] });
    assert.equal(같은쪽주소(대표, f.sourceUrl), false);
    assert.equal(사실출처일치(c, f), false);
    assert.equal(카드근거상태(c), '미확인');
    assert.equal(수치확인됨(c), false);
    const 결과 = 오리진스냅샷만들기(모음(c));
    assert.deepEqual(결과.items[0].teardown.검증수치[0], { 값: '전환율 20%', 확인: '확인됨', 출처: null });
    const md = 오리진스냅샷md({ ...결과, seq: 1, exportedAt: new Date(지금).toISOString() });
    assert.match(md, /전환율 20% \(다른 출처 확인\)/);
    assert.doesNotMatch(md, /[?&](?:s|productNo|author|code)=/);
    const 같은원본 = { ...f, sourceUrl: `${대표}&utm_source=x` };
    assert.equal(같은쪽주소(대표, 같은원본.sourceUrl), true);
    assert.equal(사실출처일치(c, 같은원본), false, '공개 주소에서 콘텐츠 쿼리가 사라지면 확인할 수 없다');
    assert.equal(사실출처주소(같은원본, c), null);
    assert.equal(사실출처주소({ ...f, sourceUrl: 쪽 }, c), null, '대표 주소 정제 후 다른 쪽과 겹치는 경우도 비운다');
  }
});

test('같은 쪽 주소 비교에서 비표준 포트를 구별한다', () => {
  const { 쪽열쇠, 같은쪽주소 } = require('../tools/lib/오리진스냅샷.cjs');
  assert.equal(쪽열쇠('http://www.example.com:8080/a/?id=1'), 'example.com:8080/a?id=1');
  assert.equal(같은쪽주소('http://example.com:8080/a', 'https://example.com/a'), false);
  assert.equal(같은쪽주소('http://example.com:8080/a', 'http://example.com:8081/a'), false);
  assert.equal(같은쪽주소('http://www.example.com:8080/a/', 'http://m.example.com:8080/a'), true);
  assert.equal(같은쪽주소('http://example.com:80/a', 'https://example.com:443/a'), true);
});

test('근거 상태: 인용 없음이 먼저이고 대표 출처의 값 있는 사실만 확인에 쓴다', async () => {
  const { 카드근거상태, 수치확인됨 } = await 부르기('lib/오리진연계.mjs');
  const 상태 = (...facts) => 카드근거상태({ url: 기본근거, facts });
  const 수치 = (확인, 값 = '1') => 사실('검증 수치', 값, 확인);
  assert.equal(상태(수치('확인됨'), 수치('인용 없음', '')), '실패');
  assert.equal(상태(수치('확인됨'), 수치('열리지 않음')), '확인됨');
  assert.equal(상태(수치('열리지 않음'), 수치('확인 못 함'), 수치(null)), '미확인');
  assert.equal(상태(수치('확인됨', '없음'), 사실('대상 부서', 'ACADEMY', '확인됨')), '미확인');
  assert.equal(상태(사실('쓴 AI', '제품 조사 모델', '확인됨')), '미확인', '분해표에 없는 이름은 확인 근거가 될 수 없다');
  assert.equal(상태(사실('형식', '15초 쇼츠', '확인됨')), '확인됨');
  assert.equal(카드근거상태({ facts: [수치('확인됨')] }), '미확인', '대표 출처가 필요하다');
  assert.equal(카드근거상태({}), '미확인');
  assert.equal(수치확인됨({ url: 기본근거, facts: [사실('형식', '15초', '확인됨'), 수치('확인됨', '없음')] }), false);
  for (const 이름 of ['검증 수치', '효과', '반응']) assert.equal(수치확인됨({ url: 기본근거, facts: [사실(이름, '30%', '확인됨')] }), true, 이름);
});

test('카드와 수치의 근거 판정은 분해표의 칸별 상한을 따른다', async () => {
  const { 길이 } = require('../tools/lib/오리진스냅샷.cjs');
  const { 카드근거상태, 수치확인됨, 오리진사전점수, 분해표꺼내기 } = await 부르기('lib/오리진연계.mjs');
  for (const [이름, 칸] of [['검증 수치', '검증수치'], ['첫 가치 체감', '첫가치체감'], ['핵심 흐름', '핵심흐름']]) {
    const 미확인 = Array.from({ length: 길이.칸당 }, (_, i) => 사실(이름, `미확인 항목 ${i + 1}`, '확인 못 함'));
    const 확인 = 사실(이름, '첫 사용 성공률 80%', '확인됨');
    const 초과 = 카드(1, { url: 기본근거, facts: [...미확인, 확인] });
    const 표 = 분해표꺼내기(초과);
    assert.equal(표[칸].length, 길이.칸당);
    assert.ok(표[칸].every((x) => x.확인 === '확인 못 함'));
    if (칸 === '검증수치') {
      assert.equal(수치확인됨(초과), false, '17번째 수치는 확인에 쓰지 않는다');
      assert.equal(오리진사전점수(초과).항목.수치, 10);
    }
    assert.equal(카드근거상태(초과), '미확인', 이름);

    const 이내 = { ...초과, facts: [사실(이름, '없음'), ...미확인.slice(1), 확인] };
    assert.equal(분해표꺼내기(이내)[칸].at(-1).확인, '확인됨');
    assert.equal(카드근거상태(이내), '확인됨', '빈 값은 칸을 차지하지 않는다');
    if (칸 === '검증수치') assert.equal(수치확인됨(이내), true);
    assert.equal(카드근거상태({ ...이내, facts: [...이내.facts, 사실(이름, '추가 항목', '인용 없음')] }), '실패', '상한 밖의 인용 없음도 실패다');
  }
});

test('대표 쪽 근거: 숫자와 칭찬을 각각 확인하고 스냅샷에 실제로 본 주소를 표시한다', async () => {
  const { 카드근거상태, 수치확인됨, 오리진사전점수, 오리진스냅샷만들기, 오리진스냅샷md } = await 부르기('lib/오리진연계.mjs');
  const 공식 = 'https://90seconds.com/self-serve/';
  const 앱장터 = 'https://apps.apple.com/kr/app/example/id1234';
  const 사례 = 'https://90seconds.com/customers/paypal';
  const 확인사실 = (name, value, sourceUrl = 공식, check = '확인됨') => 사실(name, value, check, { sourceUrl });
  const 흐름 = 확인사실('핵심 흐름', '촬영 요청을 만들고 검토');
  const 칭찬 = 확인사실('첫 가치 체감', '촬영 전에 제안서를 바로 봄');
  const 대표수치 = 확인사실('검증 수치', '납기 48시간');
  for (const 주소 of [앱장터, 사례]) {
    const c = 카드(1, { officialUrl: 공식, url: 주소, facts: [흐름, 칭찬, 확인사실('검증 수치', '별점 4.8', 주소)] });
    assert.equal(카드근거상태(c), '미확인');
    assert.equal(수치확인됨(c), false);
    const 점수 = 오리진사전점수(c).항목;
    assert.deepEqual([점수.근거, 점수.수치], [10, 10]);
    const v = 오리진스냅샷만들기(모음(c));
    assert.deepEqual(v.items[0].teardown.검증수치, [{ 값: '별점 4.8', 확인: '확인됨', 출처: 주소 }]);
    const md = 오리진스냅샷md({ ...v, seq: 1, exportedAt: new Date(지금).toISOString() });
    assert.ok(md.includes(`별점 4.8 (다른 출처 확인 <${주소}>)`), md);
  }
  for (const 확인 of ['열리지 않음', '확인 못 함']) {
    const c = 카드(1, { officialUrl: 공식, facts: [흐름, 칭찬, { ...대표수치, check: 확인 }] });
    assert.equal(카드근거상태(c), '미확인', 확인);
    assert.equal(수치확인됨(c), false, 확인);
  }
  const 엇갈린칭찬 = [
    확인사실('첫 가치 체감', '다른 쪽 기능', 사례),
    확인사실('전환·재방문 장치', '확인 못 한 장치', 공식, '확인 못 함'),
    확인사실('잘된 까닭', '열리지 않은 쪽의 설명', 사례, '열리지 않음'),
  ];
  const c = 카드(1, { officialUrl: 공식, facts: [흐름, 대표수치, ...엇갈린칭찬] });
  assert.equal(카드근거상태(c), '미확인', '수치 확인만으로 칭찬이 확인되지는 않는다');
  assert.equal(수치확인됨(c), true);
  const v = 오리진스냅샷만들기(모음(c));
  const md = 오리진스냅샷md({ ...v, seq: 1, exportedAt: new Date(지금).toISOString() });
  for (const 문구 of ['납기 48시간 (확인됨)', `다른 쪽 기능 (다른 출처 확인 <${사례}>)`, '확인 못 한 장치 (확인 못 함)', `열리지 않은 쪽의 설명 (열리지 않음 · <${사례}>)`]) {
    assert.ok(md.includes(문구), 문구);
  }
  c.facts.push(칭찬, 확인사실('검증 수치 2', '이용 업체 120곳'), 확인사실('검증 수치 3', '별점 4.8', 앱장터, '열리지 않음'));
  assert.equal(카드근거상태(c), '확인됨');
  assert.equal(수치확인됨(c), true);
  const 점수 = 오리진사전점수(c).항목;
  assert.deepEqual([점수.근거, 점수.수치], [25, 20]);
});

test('사실의 출처는 리디렉트 최종 도착 주소로 판단하고 비공개 주소는 버린다', async () => {
  const { 대표출처, 사실출처주소, 사실출처일치, 카드근거상태, 수치확인됨, 오리진사전점수 } = await 부르기('lib/오리진연계.mjs');
  const 시작 = 'https://product.synk-qa.kr/features?id=2';
  const 끝 = 'https://product.synk-qa.kr/en/features?id=2';
  const f = 사실('검증 수치', '전환율 20%', '확인됨', { sourceUrl: 시작, checkedUrl: `${끝}&SAMLResponse=fixture#x` });
  assert.equal(대표출처({ officialUrl: 'file:///x', url: 시작 }), 시작);
  assert.equal(사실출처주소(f), 끝);
  for (const [공식, 확인됨] of [[시작, false], [끝, true]]) {
    const c = { officialUrl: 공식, facts: [f] };
    assert.equal(사실출처일치(c, f), 확인됨);
    assert.equal(사실출처주소(f, c), 끝);
    assert.equal(카드근거상태(c), 확인됨 ? '확인됨' : '미확인');
    assert.equal(오리진사전점수(c).항목.수치, 확인됨 ? 20 : 10);
  }
  const 같은쪽넘김 = { ...f, checkedUrl: 'https://www.product.synk-qa.kr/features/?id=2&utm_source=1' };
  assert.equal(사실출처일치({ officialUrl: 시작 }, 같은쪽넘김), true);
  assert.equal(사실출처주소(같은쪽넘김, { officialUrl: 시작 }), 같은쪽넘김.checkedUrl);
  for (const checkedUrl of ['javascript:alert(1)', 'file:///x', 'https://user:pw@x.kr/', 'https://x.kr/u/alice%40example.com']) {
    const 못쓴주소 = { ...f, checkedUrl };
    const c = { url: 시작, facts: [못쓴주소] };
    assert.equal(사실출처주소(못쓴주소), null);
    assert.equal(사실출처일치(c, 못쓴주소), false);
    assert.equal(카드근거상태(c), '미확인');
    assert.equal(수치확인됨(c), false);
    assert.equal(오리진사전점수(c).항목.수치, 10);
  }
  for (const checkedUrl of ['', null, undefined]) {
    const 원주소 = { ...f, checkedUrl };
    assert.equal(사실출처주소(원주소), 시작);
    assert.equal(사실출처일치({ officialUrl: 시작 }, 원주소), true);
  }
});

test('공개할 수 없는 출처에서 확인한 수치는 Markdown에 다른 출처 확인으로 표시한다', async () => {
  const { 오리진스냅샷만들기, 오리진스냅샷md } = await 부르기('lib/오리진연계.mjs');
  const c = 카드(1, { facts: [
    사실('검증 수치', '평점 4.8', '확인됨', { sourceUrl: 'https://example.com/u/alice%40example.com' }),
  ] });
  const 결과 = 오리진스냅샷만들기(모음(c));
  assert.equal(결과.items[0].teardown.검증수치[0].출처, null);
  const md = 오리진스냅샷md({ ...결과, seq: 1, exportedAt: new Date(지금).toISOString() });
  assert.match(md, /평점 4\.8 \(다른 출처 확인\)/);
  assert.doesNotMatch(md, /alice|평점 4\.8 \(확인됨\)/);
});

test('스냅샷과 Markdown 및 PC가 최종 도착 출처를 같은 판정에 쓴다', async (t) => {
  const { 오리진벤치마크내보내기 } = await 부르기('lib/오리진연계.mjs');
  const 연계 = require('../tools/오리진수집연계.js');
  const 대표 = 'https://product.synk-qa.kr/en/features';
  const 주소들 = { sourceUrl: 'https://product.synk-qa.kr/features', checkedUrl: 대표 };
  const c = 카드(1, { officialUrl: 대표, facts: [
    사실('대상 부서', 'ACADEMY'),
    사실('검증 수치', '전환율 20%', '확인됨', 주소들),
    사실('첫 가치 체감', '첫 진단을 바로 받음', '확인됨', 주소들),
    사실('전환·재방문 장치', '다음 날 알림', null, { sourceUrl: 대표 }),
  ] });
  const 기능 = 'https://other-product.synk-qa.kr/features';
  const 사례 = 'https://other-product.synk-qa.kr/customers/case1';
  const 다른카드 = 카드(2, { officialUrl: 기능, facts: [
    사실('대상 부서', 'ACADEMY'),
    사실('검증 수치', '전환율 30%', '확인됨', { sourceUrl: 기능, checkedUrl: 사례 }),
  ] });

  const dir = 임시(t), 내보낼곳 = path.join(dir, 'exports');
  const 발행 = 오리진벤치마크내보내기(dir, 모음(c, 다른카드), 지금);
  const 스냅샷 = JSON.parse(fs.readFileSync(path.join(내보낼곳, 발행.relJson), 'utf8'));
  assert.equal(스냅샷.schema, 'synk-origin-benchmark/v3');
  const item = 스냅샷.items.find((x) => x.id === c.id);
  const 다른항목 = 스냅샷.items.find((x) => x.id === 다른카드.id);
  assert.deepEqual([item.근거상태, item.수치확인됨], ['확인됨', true]);
  assert.deepEqual([item.teardown.검증수치[0].출처, item.teardown.첫가치체감[0].출처], [대표, 대표]);
  assert.deepEqual([다른항목.근거상태, 다른항목.수치확인됨, 다른항목.teardown.검증수치[0].출처], ['미확인', false, 사례]);
  const md = fs.readFileSync(path.join(내보낼곳, 발행.relMd), 'utf8');
  assert.match(md, /전환율 20% \(확인됨\)/);
  assert.match(md, /다음 날 알림 \(아직 확인 전\)/);
  assert.ok(md.includes(`전환율 30% (다른 출처 확인 <${사례}>)`));

  const 원천 = path.join(내보낼곳, 'benchmark'), 수집함 = path.join(dir, '수집함'), 판 = path.join(dir, '판');
  fs.mkdirSync(수집함);
  const 옵션 = { 원천, 수집함, 판 };
  const 결과 = await 연계.동기화({ ...옵션, 실행: true, 지금 });
  assert.deepEqual(결과.유입.map((x) => [x.수집카드, x.근거상태]), [[c.id, '확인됨']]);
  const 줄 = JSON.parse(fs.readFileSync(path.join(수집함, 'ACADEMY.jsonl'), 'utf8'));
  assert.equal(줄.지표, '전환율 20% (인용 확인)');
  assert.equal(줄.칭찬, '첫 진단을 바로 받음');
  const 요약 = await 연계.요약(옵션);
  assert.deepEqual(요약.구현가능.map((x) => [x.수집카드, x.근거상태]), [[c.id, '확인됨']]);
  assert.deepEqual(요약.조사필요.map((x) => [x.수집카드, x.근거상태]), [[다른카드.id, '미확인']]);
});

test('분해표: 같은 이름 사실을 모두 모으고, 옛 이름도 받고, 원문 인용은 값에 남기지 않는다', async () => {
  const { 분해표꺼내기 } = await 부르기('lib/오리진연계.mjs');
  const 인용 = 'Users who finish three lessons a day come back more often';
  const 표 = 분해표꺼내기({ facts: [
    사실('검증 수치', '유지율 40%', '확인됨'), 사실('검증수치', '평점 4.8', '열리지 않음'), 사실('효과', '매출 2배'), 사실('반응', '조회 10만'),
    사실('2. 핵심 흐름', 'A → B'), 사실('핵심 흐름', 'C → D'), 사실('전환·재방문 장치', '연속 기록'), 사실('첫 가치 체감', '1분 안 첫 정답'), 사실('한계 · 주의', '강제 로그인'),
    사실('형식', '15초 쇼츠'), 사실('잘 된 까닭', `이유: ${인용}`, '확인됨', { quote: 인용 }), 사실('한계·주의', '없음'), 사실('쓴 AI', '몰라도 됨'),
  ] });
  assert.deepEqual(표.검증수치, [{ 값: '유지율 40%', 확인: '확인됨' }, { 값: '평점 4.8', 확인: '열리지 않음' }, { 값: '매출 2배', 확인: null }, { 값: '조회 10만', 확인: null }].map((x) => ({ ...x, 출처: 기본근거 })));
  assert.deepEqual(표.핵심흐름.map((x) => x.값), ['A → B', 'C → D']);
  assert.deepEqual([표.전환장치.length, 표.첫가치체감.length, 표.한계주의.length, 표.형식.length], [1, 1, 1, 1], '「없음」은 값이 아니다');
  assert.equal(표.잘된까닭[0].값, '이유:');
  assert.ok(!JSON.stringify(표).includes(인용) && !/quote/.test(JSON.stringify(표)));
});

test('부서: 6영문 키 정본. 적힌 값이 먼저이고(여럿이면 첫째가 주 부서), 옛 키는 새 키로 옮기며, 없으면 대문자 낱말과 또렷한 말로만 정하고, 겹치면 null', async () => {
  const { 부서추론, 핵심말 } = await 부르기('lib/오리진연계.mjs');
  const { 부서들 } = require('../tools/lib/부서정의.cjs');
  assert.deepEqual(Object.keys(핵심말).sort(), [...부서들].sort(), '여섯 키 모두 핵심말이 있다(TypeError가 날 수 없다)');
  const 명시 = (v, title = '무언가') => 부서추론({ title, facts: [사실('대상 부서', v)] });
  assert.deepEqual(명시('MARKETING'), { dept: 'MARKETING', depts: ['MARKETING'] });
  assert.deepEqual(명시('life, ACADEMY'), { dept: 'LIFE', depts: ['LIFE', 'ACADEMY'] });
  // 옛 키: LAB → ACADEMY, PATH → LIFE, SHIFT 그대로. PULSE는 글의 핵심말로 하나로 좁혀질 때만 정한다
  assert.deepEqual(명시('LAB'), { dept: 'ACADEMY', depts: ['ACADEMY'] });
  assert.deepEqual(명시('path, LAB'), { dept: 'LIFE', depts: ['LIFE', 'ACADEMY'] });
  assert.deepEqual(명시('PULSE', '버추얼 아이돌 팬덤 앱'), { dept: 'ARTIST', depts: ['ARTIST'] });
  assert.deepEqual(명시('PULSE', '리드 마그넷 뒤 이메일 온보딩'), { dept: 'MARKETING', depts: ['MARKETING'] });
  assert.equal(명시('PULSE', '무언가'), null, '좁혀지지 않는 PULSE는 정하지 않는다');
  assert.deepEqual(명시('PULSE, SHIFT', '무언가'), { dept: 'SHIFT', depts: ['SHIFT'] });
  const 글 = (title, 덧 = {}) => 부서추론({ title, facts: [], ...덧 })?.dept ?? null;
  assert.equal(글('CONTENTS에 가져올 것'), 'CONTENTS');
  assert.equal(글('LAB에 가져올 것'), 'ACADEMY');
  for (const 헷갈림 of ['LABEL 디자인', 'a collaboration lab', 'shift work', 'career path', 'IMPULSE 구매', 'real life', 'artistic', 'marketing team']) assert.equal(글(헷갈림), null, 헷갈림);
  for (const [제목, 부서] of [
    ['TOPIK 합격 앱', 'LIFE'], ['한국어 학습 앱', 'LIFE'], ['직장인 AI 실무 교육 워크숍', 'ACADEMY'], ['프롬프트 실습 강의', 'ACADEMY'],
    ['한국 유학 준비 앱', 'LIFE'], ['외국인 한국 여행 체험', 'LIFE'], ['90일 정착 도우미', 'LIFE'],
    ['버추얼 아이돌 데뷔', 'ARTIST'], ['캐릭터 IP 이모티콘 판매', 'ARTIST'],
    ['웹드라마 다음 회차 장치', 'CONTENTS'], ['AI 브리핑 라디오 구독', 'CONTENTS'],
    ['1인 SaaS 마케팅 자동화 퍼널', 'MARKETING'], ['GEO로 AI 검색 노출 늘리기', 'MARKETING'], ['프로그래매틱 SEO 사례', 'MARKETING'], ['어필리에이트 자동 발굴', 'MARKETING'], ['PLG 바이럴 공유 루프', 'MARKETING'],
    ['솔리오 같은 1인 사장님 도구', 'SHIFT'], ['원클릭 자동화 MCP 연결', 'SHIFT'], ['PC 음성 대화 소프트웨어', 'SHIFT'],
  ]) assert.equal(글(제목), 부서, 제목);
  assert.equal(글('ACADEMY와 LIFE'), null);
  assert.equal(글('TOPIK과 한국 유학'), 'LIFE');
  assert.equal(글('한국어 회화와 AI 실무 교육'), null);
  assert.equal(글('무언가', { screen: { reason: '[우선:중 · 부서:SHIFT] 좋다' } }), 'SHIFT');
  assert.equal(글('무언가', { screen: { reason: '[우선:중 · 부서:MARKETING] 좋다' } }), 'MARKETING');
});

test('사전 점수: 항목을 더해 100에서 멈추고, 우선 꼬리표는 앞머리의 하나만 읽는다', async () => {
  const { 오리진사전점수, 우선꼬리표, 분해표꺼내기 } = await 부르기('lib/오리진연계.mjs');
  const 칭찬 = { sourceUrl: 제품주소(1) };
  const 꽉 = 카드(1, { decision: 결정('써 볼 것'), facts: [...카드(1).facts, 사실('첫 가치 체감', 'ㄱ', '확인됨', 칭찬), 사실('전환·재방문 장치', 'ㄴ', '확인됨', 칭찬), 사실('한계·주의', 'ㄷ')] });
  assert.deepEqual(오리진사전점수(꽉), { 총점: 100, 항목: { 근거: 25, 수치: 20, 분해표: 20, 결정: 25, 우선: 10 } });
  const 옛분해표 = { ...분해표꺼내기(꽉), 검증수치: [{ 값: '평점 4.8', 확인: '확인됨' }] };
  assert.equal(오리진사전점수({}, 옛분해표).항목.수치, 20);
  const 중간 = 카드(2, { decision: 결정('보류'), screen: { status: 'pass', reason: '[우선:중]' }, facts: [사실('검증 수치', '4.8', '열리지 않음')] });
  assert.deepEqual(오리진사전점수(중간, 분해표꺼내기(중간), '미확인'), { 총점: 30, 항목: { 근거: 10, 수치: 10, 분해표: 0, 결정: 5, 우선: 5 } });
  assert.equal(오리진사전점수({ facts: [사실('검증 수치', '1', '인용 없음')] }).총점, 0);
  assert.deepEqual(['[우선:상 · 부서:ACADEMY] ㄱ', '[우선: 하]', '[우선:상|중|하 · 부서:ACADEMY]', '뒤에 [우선:상]', null].map(우선꼬리표), ['상', '하', null, null, null]);
});

test('스냅샷: 들이고 뺄 것을 가르고 차례를 세우며, 메모 · 인용은 담지 않고, 시각만 바뀐 재관측에는 해시가 그대로다', async () => {
  const { 오리진스냅샷만들기, 오리진스냅샷md } = await 부르기('lib/오리진연계.mjs');
  const 틀림 = [사실('검증 수치', '1', '인용 없음')];
  const cards = 모음(
    카드(1), 카드(2, { decision: 결정('써 볼 것'), facts: [사실('대상 부서', 'LIFE')] }), 카드(3, { decision: 결정('써 볼 것'), facts: 틀림 }), 카드(4, { facts: 틀림 }),
    카드(5, { decision: 결정('안 씀') }), 카드(6, { screen: { status: 'filtered' } }), 카드(7, { facts: [], title: '모름', summary: null, screen: { status: 'pass', reason: '좋다' } }),
    카드(8, { lastSeenAt: '2026-12-03T20:00:00.000Z' }),
  );
  const r = 오리진스냅샷만들기(cards);
  assert.deepEqual(r.items.map((x) => Number(x.id.slice(-2))), [2, 8, 1, 7], '써 볼 것 → 점수 → 마지막 본 날');
  assert.deepEqual(r.counts, { totalCards: 8, items: 4, adopted: 1, passed: 4, suppressed: 1, failedAdopted: 1, unclassified: 1, frozenDropped: 0 });
  assert.deepEqual(r.suppressed, [{ id: 카드(5).id, url: 카드(5).url, officialUrl: null, decidedAt: '2026-12-03T05:00:00.000Z' }]);
  assert.equal(r.items[1].lastSeenDate, '2026-12-04', '한국 날짜');
  assert.doesNotMatch(JSON.stringify(r), /비밀인용문|유호님만 보는 메모|"note"|"quote"/);
  assert.doesNotMatch(오리진스냅샷md({ ...r, seq: 1, exportedAt: new Date(지금).toISOString() }), /비밀인용문|유호님만 보는 메모/);
  const 다시 = structuredClone(cards);
  다시[카드(1).id].lastSeenAt = '2026-12-03T09:30:00.000Z';
  assert.equal(오리진스냅샷만들기(다시).contentHash, r.contentHash, '같은 날 다시 봐도 같은 해시');
  const 많이 = 오리진스냅샷만들기(모음(...Array.from({ length: 130 }, (_, i) => 카드(i)), ...Array.from({ length: 1010 }, (_, i) => 카드(i + 500, { decision: 결정('안 씀', { decidedAt: new Date(지금 + i * 1000).toISOString() }) }))));
  assert.deepEqual([많이.items.length, 많이.suppressed.length], [120, 1000]);
  assert.equal(많이.suppressed[0].id, 카드(1509).id, '최근 결정이 먼저다');
});

test('발행: 빈 첫 실행은 쓰지 않고, 바뀔 때만 새 순번으로 쓰며, A → B → A와 0건이 된 때도 새 파일이고, 상태를 잃어도 순번이 되돌아가지 않는다', async (t) => {
  const { 오리진벤치마크내보내기: 내보내기, 오리진스냅샷검사, 스냅샷파일식 } = await 부르기('lib/오리진연계.mjs');
  const 뿌리 = 임시(t);
  const A = 모음(카드(1)), B = 모음(카드(1), 카드(2));
  assert.equal(내보내기(뿌리, {}, 지금).이유, 'empty');
  assert.deepEqual(나무(뿌리), []);
  const a1 = 내보내기(뿌리, A, 지금);
  assert.deepEqual([a1.내보냄, a1.seq], [true, 1]);
  const 내용 = () => Object.fromEntries(나무(path.join(뿌리, 'exports')).map((n) => [n, fs.readFileSync(path.join(뿌리, 'exports', 'benchmark', '2026-12-04', n), 'utf8')]));
  const 처음 = 내용();
  assert.deepEqual(내보내기(뿌리, A, 지금 + 1000), { 내보냄: false, 이유: 'unchanged', seq: 1, contentHash: a1.contentHash });
  const b = 내보내기(뿌리, B, 지금), a2 = 내보내기(뿌리, A, 지금), 빈 = 내보내기(뿌리, {}, 지금);
  assert.ok(Object.entries(처음).filter(([n]) => n.endsWith('.md')).every(([, 글]) => 글.startsWith(`<!-- origin-snapshot: 000001-${a1.contentHash.slice(0, 12)} -->\n`)));
  assert.deepEqual([b.seq, a2.seq, 빈.seq, a2.contentHash === a1.contentHash], [2, 3, 4, true]);
  assert.equal(빈.counts.items, 0, '0건이 된 것도 발행한다');
  const 끝 = 내용();
  assert.equal(Object.keys(끝).length, 8);
  for (const [n, 글] of Object.entries(처음)) assert.equal(끝[n], 글, '앞 파일은 그대로');
  for (const [n, 글] of Object.entries(끝)) {
    const m = 스냅샷파일식.exec(n);
    if (m[3] === 'json') assert.equal(오리진스냅샷검사(Buffer.from(글), m[2], m[1]).까닭, null, n);
  }
  const 상태 = path.join(뿌리, 'state', 'origin-export.json');
  assert.deepEqual([JSON.parse(fs.readFileSync(상태)).seq, JSON.parse(fs.readFileSync(상태)).lastHash], [4, 빈.contentHash]);
  fs.rmSync(상태);
  assert.equal(내보내기(뿌리, {}, 지금).이유, 'unchanged', '남은 파일에서 순번과 해시를 되찾는다');
  fs.writeFileSync(상태, '{깨짐');
  assert.equal(내보내기(뿌리, A, 지금).seq, 5);
});

test('검사기: 해시 · 순번 · 상한 · 모르는 칸(note · quote) · 주소 · 상태 · 겹친 id를 거른다', async (t) => {
  const { 오리진벤치마크내보내기: 내보내기, 오리진스냅샷검사: 검사 } = await 부르기('lib/오리진연계.mjs');
  const { 내용해시 } = require('../tools/lib/오리진스냅샷.cjs');
  const 뿌리 = 임시(t);
  const r = 내보내기(뿌리, 모음(카드(1), 카드(2, { decision: 결정('안 씀') })), 지금);
  const v = JSON.parse(fs.readFileSync(path.join(뿌리, 'exports', r.relJson), 'utf8'));
  assert.equal(검사(v, v.contentHash.slice(0, 12), 1).됨, true);
  const 까닭 = (고침, ...더) => { const x = structuredClone(v); 고침(x); if (!더.length) x.contentHash = 내용해시(x); return 검사(x, ...더.filter((y) => y !== null)).까닭; };
  assert.equal(까닭(() => {}, 'ffffffffffff'), 'HASH_NAME');
  assert.equal(까닭(() => {}, undefined, 2), 'SEQ_MISMATCH');
  assert.equal(까닭((x) => { x.items[0].title = '바꿈'; }, null), 'HASH_MISMATCH');
  assert.equal(까닭((x) => { x.schema = 'other'; }), 'SCHEMA');
  for (const seq of [0, 1.5, '1']) assert.equal(까닭((x) => { x.seq = seq; }), 'SEQ');
  assert.equal(까닭((x) => { x.items[0].note = 'x'; }), 'ITEM_KEYS');
  const 수치항목 = (x) => x.items[0].teardown.검증수치[0];
  assert.equal(까닭((x) => { delete 수치항목(x).출처; }), 'ITEM_TEARDOWN', 'v3 출처 키는 필수다');
  const { 구스냅샷꼴, v2스냅샷꼴, 분해칸 } = require('../tools/lib/오리진스냅샷.cjs');
  for (const schema of [구스냅샷꼴, v2스냅샷꼴]) {
    const 옛부서 = (x) => {
      x.schema = schema;
      if (schema === 구스냅샷꼴) {
        x.items[0].dept = 'LAB';
        x.items[0].depts = ['LAB'];
        x.items[0].teardown.대상부서 = ['LAB'];
        delete x.counts.frozenDropped;
      }
    };
    assert.equal(까닭(옛부서), 'ITEM_TEARDOWN', schema);
    assert.equal(까닭((x) => {
      옛부서(x);
      for (const 칸 of 분해칸) for (const 항목 of x.items[0].teardown[칸]) delete 항목.출처;
    }), null, schema);
  }
  assert.equal(까닭((x) => { 수치항목(x).출처 = null; }), null, '출처가 null인 3칸도 받는다');
  for (const k of ['quote', 'note']) assert.equal(까닭((x) => { 수치항목(x)[k] = 'x'; }), 'ITEM_TEARDOWN');
  const 비안전주소들 = [
    'javascript:alert(1)', 'file:///c', 'https://user:pw@x.kr/', 'https://x.kr/a b', 'https://x.kr/a\tb', `https://x.kr/${'a'.repeat(1000)}`,
    'https://x.kr/u/alice%40example.com', 'https://x.kr/app?SAMLResponse=fixture', 'https://x.kr/app?token=abc', 'https://x.kr/app#hash',
  ];
  for (const u of 비안전주소들) {
    assert.equal(까닭((x) => { 수치항목(x).출처 = u; }), 'ITEM_TEARDOWN', u.slice(0, 40));
  }
  assert.equal(까닭((x) => { 수치항목(x).출처 = 'http://10.0.0.1/internal'; }), null, '사설 주소는 PC 공개 주소 검사에서 별도로 막는다');
  assert.equal(까닭((x) => { x.suppressed[0].note = 'x'; }), 'SUPPRESSED_KEYS');
  assert.equal(까닭((x) => { x.suppressed[0] = null; }), 'SUPPRESSED_KEYS');
  for (const url of ['javascript:alert(1)', 'https://a:b@x.kr/', 'file:///c', 5]) assert.equal(까닭((x) => { x.items[0].url = url; }), 'ITEM_URL');
  assert.equal(까닭((x) => { x.items[0].dept = 'HR'; }), 'ITEM_DEPT');
  assert.equal(까닭((x) => { x.items[0].유호님결정 = '안 씀'; }), 'ITEM_STATUS');
  assert.equal(까닭((x) => { x.items[0].근거상태 = '실패'; }), 'ITEM_EVIDENCE');
  assert.equal(까닭((x) => { x.items[0].id = '../x'; }), 'ITEM_ID');
  assert.equal(까닭((x) => { x.items[0].title = '가'.repeat(201); }), 'ITEM_TITLE');
  assert.equal(까닭((x) => { x.suppressed[0].id = x.items[0].id; }), 'DUPLICATE_ID');
  assert.equal(까닭((x) => { x.items = Array(121).fill(x.items[0]); }), 'ITEMS');
  assert.equal(까닭((x) => { x.suppressed = Array(1001).fill(x.suppressed[0]); }), 'SUPPRESSED');
  assert.equal(까닭((x) => { x.counts.items = 9; }), 'COUNTS');
  const 실패 = { id: 'benchmark:f', url: 'https://f.synk-qa.kr/1', officialUrl: null, checkedAt: null };
  assert.equal(까닭((x) => { x.failed = [실패]; }), null);
  assert.equal(까닭((x) => { x.failed = [실패]; }, null), 'HASH_MISMATCH', 'failed도 내용 해시에 든다');
  assert.equal(까닭((x) => { delete x.failed; }), 'KEYS');
  for (const 칸 of ['note', 'quote']) assert.equal(까닭((x) => { x.failed = [{ ...실패, [칸]: 'x' }]; }), 'FAILED_KEYS');
  assert.equal(까닭((x) => { x.failed = [{ ...실패, id: '../x' }]; }), 'FAILED_ID');
  assert.equal(까닭((x) => { x.failed = [{ ...실패, url: 'file:///c' }]; }), 'FAILED_URL');
  assert.equal(까닭((x) => { x.failed = [{ ...실패, checkedAt: '어제' }]; }), 'FAILED_TIME');
  assert.equal(까닭((x) => { x.failed = Array(501).fill(실패); }), 'FAILED');
  assert.equal(까닭((x) => { x.failed = [{ ...실패, id: x.items[0].id }]; }), 'DUPLICATE_ID');
  assert.deepEqual([검사(Buffer.from([0xff, 0xfe])).까닭, 검사(Buffer.from('{')).까닭, 검사(null).까닭], ['NOT_UTF8', 'NOT_JSON', 'NOT_OBJECT']);
});

test('선별 훅: 선별 한 바퀴가 스냅샷을 내보내고, 내보내기가 실패해도 선별은 끝나며 ORIGIN_EXPORT_FAILED만 남는다', async (t) => {
  const { 선별돌리기 } = await 부르기('lib/선별.mjs');
  const { 아이디 } = await 부르기('lib/맞추기.mjs');
  const iso = (ms) => new Date(ms).toISOString();
  const 근거쪽 = 'https://maker.synk-qa.kr/app';
  const 편지 = (뿌리) => {
    fs.mkdirSync(path.join(뿌리, 'inbox', 'gpt'), { recursive: true });
    fs.writeFileSync(path.join(뿌리, 'inbox', 'gpt', 'benchmark-product-gpt-1.json'), JSON.stringify({
      schema: 'synk-collect-raw/v1', job: 'benchmark-product-gpt', section: 'benchmark', who: 'gpt', model: 'gpt', slot: iso(지금), startedAt: iso(지금), finishedAt: iso(지금), promptSha: null, status: 'ok', code: null, text: '찾음', redacted: 0, usage: null,
      cards: [{ title: '하루 세 문제 앱', url: 'https://maker.synk-qa.kr/app', officialUrl: null, summary: '짧은 퀴즈', whyUs: '문제 수를 줄인다', facts: [{ name: '대상 부서', value: 'ACADEMY', sourceUrl: null, quote: null }, { name: '검증 수치', value: '유지율 40%', sourceUrl: 근거쪽, quote: 'retention reached forty percent' }] }],
    }));
    fs.mkdirSync(path.join(뿌리, 'state'), { recursive: true });
    fs.writeFileSync(path.join(뿌리, 'state', 'decisions-benchmark.json'), JSON.stringify({ decisions: [{ id: 아이디('benchmark', 'benchmark|https://maker.synk-qa.kr/app'), status: '써 볼 것', note: '유호님만 보는 메모', decidedAt: iso(지금) }] }));
  };
  const 근거읽기 = async (url) => ({ 됨: true, 끝주소: url, 글: `<p>${'채움 글입니다. '.repeat(60)}</p><p>retention reached forty percent</p>` });
  const 돌림 = (뿌리) => 선별돌리기({ 뿌리, 지금: () => 지금, 설정: {}, 근거읽기 });
  const 뿌리 = 임시(t);
  편지(뿌리);
  await 돌림(뿌리); // 카드를 받는 바퀴(판단은 다음 바퀴에 붙는다)
  assert.equal(fs.existsSync(path.join(뿌리, 'state', 'origin-export.json')), false, '판정 전에는 낼 것이 없다');
  await 돌림(뿌리);
  const 상태 = JSON.parse(fs.readFileSync(path.join(뿌리, 'state', 'origin-export.json'), 'utf8'));
  const 글 = fs.readFileSync(path.join(뿌리, 'exports', 상태.relJson), 'utf8');
  const [x] = JSON.parse(글).items;
  assert.deepEqual([x.title, x.dept, x.유호님결정, x.근거상태, x.수치확인됨], ['하루 세 문제 앱', 'ACADEMY', '써 볼 것', '확인됨', true]);
  assert.equal(JSON.parse(글).schema, 'synk-origin-benchmark/v3', '새 스냅샷은 v3다');
  assert.doesNotMatch(글 + fs.readFileSync(path.join(뿌리, 'exports', 상태.relMd), 'utf8'), /유호님만 보는 메모|retention reached/);
  await 돌림(뿌리);
  assert.equal(나무(path.join(뿌리, 'exports')).length, 2, '바뀌지 않으면 다시 쓰지 않는다');

  const 막힘 = 임시(t);
  편지(막힘);
  await 돌림(막힘);
  fs.mkdirSync(path.join(막힘, 'exports'), { recursive: true });
  fs.writeFileSync(path.join(막힘, 'exports', 'benchmark'), '폴더 자리에 파일');
  await 돌림(막힘);
  const 선별 = JSON.parse(fs.readFileSync(path.join(막힘, 'state', 'screen.json'), 'utf8'));
  assert.ok(선별.alerts.some((a) => a.code === 'ORIGIN_EXPORT_FAILED'));
  assert.equal(선별.lastRunAt, iso(지금));
});

test('PC 받기: 맞는 스냅샷만 오리진 폴더에 두고, 해시 · 꼴이 틀리거나 길이 벗어난 것은 거절하며, 다른 벤치마킹 파일은 조용히 지나간다', async (t) => {
  const { 오리진벤치마크내보내기: 내보내기 } = await 부르기('lib/오리진연계.mjs');
  const { 내용해시 } = require('../tools/lib/오리진스냅샷.cjs');
  const dir = 임시(t), 서버 = path.join(dir, 'server'), pc = path.join(dir, 'pc');
  const r = 내보내기(서버, 모음(카드(1)), 지금);
  const v = JSON.parse(fs.readFileSync(path.join(서버, 'exports', r.relJson), 'utf8'));
  const 원격뿌리 = path.join(서버, 'exports');
  const put = (rel, body) => { const f = path.join(원격뿌리, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); };
  const 몸 = JSON.stringify(v);
  const 날 = 'benchmark/2026-12-04';
  const h = v.contentHash.slice(0, 12);
  put(`${날}/오리진-000002-ffffffffffff.json`, 몸.replace('"seq":1', '"seq":2'));
  put(`${날}/오리진-000003-${h}.json`, 몸.replace('"seq":1', '"seq":3').replace('제품 1', '바꾼 글'));
  const 나쁜 = { ...structuredClone(v), seq: 4 };
  나쁜.suppressed = [{ id: 'a', url: null, officialUrl: null, decidedAt: null, note: '메모' }];
  나쁜.counts.suppressed = 1;
  나쁜.contentHash = 내용해시(나쁜);
  const 나쁜이름 = `오리진-000004-${나쁜.contentHash.slice(0, 12)}.json`;
  put(`${날}/${나쁜이름}`, JSON.stringify(나쁜));
  put(`${날}/오리진-000005-${h}.md`, Buffer.from([0x23, 0x00]));
  put(`${날}/오리진-000007-${h}.md`, fs.readFileSync(path.join(원격뿌리, r.relMd))); // 표식은 000001이다
  put(`${날}/오리진-000008-${h}.md`, '# 표식 없음\n');
  put(`benchmark/2026-13-40/오리진-000006-${h}.json`, 몸);
  put(`${날}/서버_다른것.md`, '다른 파일');
  put('benchmark/stray.json', '{}');

  const 열쇠 = path.join(dir, 'key'), 가짜 = path.join(dir, 'fake-ssh.js');
  fs.writeFileSync(열쇠, 'x');
  fs.writeFileSync(가짜, `'use strict';const fs=require('node:fs');const r=require('node:child_process').spawnSync(${JSON.stringify(python)},['-I','-'],{input:fs.readFileSync(0,'utf8'),encoding:'utf8'});process.stdout.write(r.stdout||'');process.exit(r.status??1);`);
  const 옵션 = { 상태파일: path.join(pc, 'state.json'), 잠금파일: path.join(pc, 'state.lock'), 공모폴더: path.join(pc, 'g'), path뿌리: path.join(pc, 'p'), 수요뿌리: path.join(pc, 's'), 오리진뿌리: path.join(pc, '오리진'), 원격뿌리, 주소: async () => '203.0.113.5', ssh: { 명령: process.execPath, 앞인자: [가짜] }, 열쇠, 알려진: 열쇠, 별칭: 'x', 시한ms: 60000 };
  const 결과 = await 받기(옵션);
  assert.equal(결과.코드, 3, 결과.알림.join('\n'));
  assert.deepEqual(결과.요약.받음.map((x) => x.rel).sort(), [r.relJson, r.relMd].sort());
  assert.deepEqual(나무(path.join(pc, '오리진')), [path.basename(r.relJson), path.basename(r.relMd)].sort());
  assert.deepEqual(Object.fromEntries(결과.요약.꼴틀림.map((x) => [x.rel, x.까닭])), {
    [`${날}/오리진-000002-ffffffffffff.json`]: 'HASH_NAME', [`${날}/오리진-000003-${h}.json`]: 'HASH_MISMATCH', [`${날}/${나쁜이름}`]: 'SUPPRESSED_KEYS',
    [`${날}/오리진-000005-${h}.md`]: 'BINARY', [`${날}/오리진-000007-${h}.md`]: 'MARKER', [`${날}/오리진-000008-${h}.md`]: 'MARKER', [`benchmark/2026-13-40/오리진-000006-${h}.json`]: 'DATE_FOLDER',
  });
  assert.equal((await 받기(옵션)).코드, 0, '같은 것을 다시 알리지 않는다');

  const c = { 오리진뿌리: path.join(pc, '오리진') };
  for (const rel of [`benchmark/../오리진-000001-${h}.json`, `benchmark/2026-12-04/../오리진-000001-${h}.json`, `${날}/..`, `${날}/오리진-1-${h}.json`, `${날}/오리진-000001-${h}.exe`]) {
    const 곳 = 자리정하기(rel, c);
    assert.equal(곳.자리, undefined, rel);
  }
  const p = spawnSync(python, ['-I', '-'], { input: 원격원문({ mode: 'read', root: 원격뿌리, fileLimit: 1e6, cap: 1e6, rels: [`benchmark/../${r.relJson}`, 'benchmark/2026-12-04/../../x'] }), encoding: 'utf8' });
  assert.deepEqual(JSON.parse(p.stdout).files.map((x) => x.error), ['BAD_PATH', 'BAD_PATH']);
});

test('분해표: 번호를 붙인 이름(검증 수치 2 · 효과 3 · 반응2)도 모두 모으고 수치 확인에 센다', async () => {
  const { 분해표꺼내기, 수치확인됨 } = await 부르기('lib/오리진연계.mjs');
  const facts = [사실('검증 수치', '1%'), 사실('검증 수치 2', '2%'), 사실('검증 수치 13', '13%'), 사실('효과 3', '3배'), 사실('반응2', '2만'), 사실('핵심 흐름 2', 'A → B')];
  const 표 = 분해표꺼내기({ facts });
  assert.deepEqual(표.검증수치.map((x) => x.값), ['1%', '2%', '13%', '3배', '2만']);
  assert.equal(표.핵심흐름.length, 1);
  assert.equal(수치확인됨({ url: 기본근거, facts: [사실('검증 수치 2', '2%', '확인됨')] }), true);
});

test('요청문: 카드마다 고유 주소를 쓰고 사실 이름을 겹치지 않게 하라고 두 요청문이 모두 말한다', () => {
  for (const 누가 of ['gpt', 'grok']) {
    const 글 = fs.readFileSync(path.join(코드, '요청문', `benchmark-product-${누가}.md`), 'utf8');
    for (const 식 of [/모음 글의 주소를 적지 않는다/, /한 카드에 묶어 적는다/, /`facts\[\]\.name`을 두 번 쓰지 않는다/, /`검증 수치 2`, `검증 수치 3`/]) assert.match(글, 식, 누가);
    assert.doesNotMatch(글, /같은 이름으로 여러 줄/);
    const 수치줄 = 글.split(/\r?\n/).find((줄) => 줄.includes('- `검증 수치`:'));
    assert.match(수치줄, /모든 `검증 수치`에는 .*`sourceUrl`과 .*300자 이내 `quote`가 꼭 있어야 한다/, 누가);
  }
});

test('실패 카드: 판정과 상관없이 failed로 알리고, 「안 씀」은 기각에만 두며, 500장에서 멈춘다', async () => {
  const { 오리진스냅샷만들기 } = await 부르기('lib/오리진연계.mjs');
  const 틀림 = (때) => [사실('검증 수치', '1', '인용 없음', { checkedAt: 때 }), 사실('효과', '2', '인용 없음', { checkedAt: '2026-12-01T00:00:00.000Z' })];
  const r = 오리진스냅샷만들기(모음(카드(1, { facts: 틀림('2026-12-03T00:00:00.000Z') }), 카드(2, { facts: 틀림(null), screen: { status: 'filtered' } }), 카드(3, { facts: 틀림(null), decision: 결정('안 씀') }), 카드(4)));
  assert.deepEqual(r.failed, [1, 2].map((n) => ({ id: 카드(n).id, url: 카드(n).url, officialUrl: null, checkedAt: new Date(n === 1 ? '2026-12-03T00:00:00Z' : '2026-12-01T00:00:00Z').toISOString() })));
  assert.deepEqual([r.items.length, r.suppressed.length], [1, 1]);
  assert.notEqual(오리진스냅샷만들기(모음(카드(4))).contentHash, 오리진스냅샷만들기(모음(카드(4), 카드(1, { facts: 틀림(null) }))).contentHash);
  assert.equal(오리진스냅샷만들기(모음(...Array.from({ length: 510 }, (_, i) => 카드(i, { facts: 틀림(null) })))).failed.length, 500);
});

test('원문 인용: 다른 사실의 인용도 제목 · 요약 · 우리에게 · 분해표 어디에도 남지 않고, 짧은 값과 제품 이름은 남는다', async () => {
  const { 오리진스냅샷만들기, 오리진스냅샷md } = await 부르기('lib/오리진연계.mjs');
  const 인용 = 'Learners kept coming back for thirty days because the first lesson ended with a small win they could share', 짧은인용 = '리뷰 12만 개가 넘는 앱입니다';
  const c = 카드(1, {
    title: `Duolingo English Test: ${인용}`, organizer: 'Duolingo', summary: `요약 “${인용.toUpperCase()}” 끝`, whyUs: `시험: ${짧은인용} 해 보기`,
    facts: [사실('대상 부서', 'LAB'), 사실('핵심 흐름', `A → ${인용.replace(/ /g, '  ')}`), 사실('첫 가치 체감', 인용.slice(9, 40)), 사실('검증 수치', '평점 4.8', '확인됨', { quote: 인용 }), 사실('한계·주의', '강제 로그인', null, { quote: 짧은인용 }), 사실('잘 된 까닭', `앞 ${인용.slice(0, 60)} 뒤`)],
  });
  const r = 오리진스냅샷만들기(모음(c)), [x] = r.items;
  assert.deepEqual([x.title, x.summary, x.whyUs], ['Duolingo English Test:', '요약 끝', '시험: 해 보기']);
  assert.deepEqual([x.teardown.핵심흐름[0].값, x.teardown.첫가치체감[0].값, x.teardown.검증수치[0].값, x.teardown.한계주의[0].값, x.teardown.잘된까닭[0].값], ['A →', '원문 참고', '평점 4.8', '강제 로그인', '앞 뒤']);
  assert.doesNotMatch((JSON.stringify(r) + 오리진스냅샷md({ ...r, seq: 1, exportedAt: '2026-12-04T00:00:00Z' })).toLowerCase(), /coming back|thirty days|12만/);
  const 긴 = `${'아주 긴 원문 문장이 이어진다 '.repeat(20)}끝`.trim();
  const 잘림 = 오리진스냅샷만들기(모음(카드(2, { title: 긴, whyUs: `${'앞말 '.repeat(50)}${긴}`, facts: [사실('검증 수치', '1', '확인됨', { quote: 긴 })] }))).items[0];
  assert.doesNotMatch(잘림.title + 잘림.whyUs, /아주 긴 원문/, '칸 길이에서 잘려도 남지 않는다');
});

test('받는 차례: 공모 → 정보 → 콘텐츠 → 벤치마킹(새 순번 먼저)이라, 쌓인 벤치마킹이 공모 보고서를 밀어내지 못한다', async (t) => {
  const { 받는차례 } = require('../tools/수집서버/받기.cjs');
  const 것 = (칸, rel, 순번) => ({ 칸, rel, 순번 });
  const 줄 = [것('benchmark', 'b1', '000001'), 것('content', 'c'), 것('benchmark', 'b10', '000010'), 것('info', 'i'), 것('contest', 'z')];
  assert.deepEqual(줄.sort(받는차례).map((x) => x.rel), ['z', 'i', 'c', 'b10', 'b1']);
  const dir = 임시(t), 원격뿌리 = path.join(dir, 'exports'), 열쇠 = path.join(dir, 'key'), 가짜 = path.join(dir, 'fake-ssh.js');
  const put = (rel, 크기) => { const f = path.join(원격뿌리, ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'.repeat(크기)); };
  for (let i = 1; i <= 5; i += 1) put(`benchmark/2026-12-04/오리진-00000${i}-aaaaaaaaaaaa.json`, 400);
  put('contest/report-20261204-0900-server-gpt.json', 400);
  fs.writeFileSync(열쇠, 'x');
  fs.writeFileSync(가짜, `'use strict';const fs=require('node:fs');const r=require('node:child_process').spawnSync(${JSON.stringify(python)},['-I','-'],{input:fs.readFileSync(0,'utf8'),encoding:'utf8'});process.stdout.write(r.stdout||'');process.exit(r.status??1);`);
  const r = await 받기({ 확인: true, 상한바이트: 1000, 파일상한: 500, 상태파일: path.join(dir, 's.json'), 잠금파일: path.join(dir, 's.lock'), 공모폴더: path.join(dir, 'g'), path뿌리: path.join(dir, 'p'), 수요뿌리: path.join(dir, 'q'), 오리진뿌리: path.join(dir, 'o'), 원격뿌리, 주소: async () => '203.0.113.5', ssh: { 명령: process.execPath, 앞인자: [가짜] }, 열쇠, 알려진: 열쇠, 별칭: 'x', 시한ms: 60000 });
  assert.deepEqual(r.요약.받을것.map((x) => x.rel), ['contest/report-20261204-0900-server-gpt.json', 'benchmark/2026-12-04/오리진-000005-aaaaaaaaaaaa.json']);
});

test('설치 묶음: 실제 collectFiles()에 부서 정본 · 스냅샷 검사기 · 연계 · 두 요청문이 모두 든다', async () => {
  const { collectFiles } = await 부르기('설치.mjs');
  const files = collectFiles();
  for (const f of ['tools/lib/부서정의.cjs', 'tools/lib/오리진스냅샷.cjs', 'tools/수집서버/lib/오리진연계.mjs', 'tools/수집서버/요청문/benchmark-product-gpt.md', 'tools/수집서버/요청문/benchmark-product-grok.md']) assert.ok(files.includes(f), f);
});

test('짧은 원문 문장: 글 전체가 인용과 똑같으면 15자가 안 돼도 지우고, 수치 · 부서 이름 · 제품 이름은 남긴다', async () => {
  const { 오리진스냅샷만들기 } = await 부르기('lib/오리진연계.mjs');
  const { 인용지우기 } = require('../tools/lib/오리진스냅샷.cjs');
  const 인용 = '첫 수업은 무료입니다';
  for (const s of [인용, `${인용}.`, `"${인용}"`, '첫  수업은 무료입니다 ']) {
    assert.equal(인용지우기(s, [인용]), '', s);
    assert.equal(인용지우기(s, [인용], { 이름: true }), '', s);
  }
  assert.equal(인용지우기('첫 수업을 공짜로 준다', [인용]), '첫 수업을 공짜로 준다');
  for (const s of ['30%', '4.8점', '4.8 / 5점', '12만 명', '1,200회', '$9.99']) assert.equal(인용지우기(s, [s]), s, s);
  for (const s of ['Duolingo', 'ACADEMY']) assert.equal(인용지우기(s, [s], { 이름: true }), s, s);
  for (const s of ['Try it now', 'Try it now!', 'Start free', '무료 체험']) for (const 옵션 of [{}, { 이름: true }]) assert.equal(인용지우기(s, [s], 옵션), '', s);
  const [짧은] = 오리진스냅샷만들기(모음(카드(2, { title: 'Try it now', summary: 'Try it now', facts: [사실('검증 수치', '30%', '확인됨', { quote: 'Try it now' })] }))).items;
  assert.deepEqual([짧은.title, 짧은.summary], ['가상회사', null]);
  const [x] = 오리진스냅샷만들기(모음(카드(1, {
    title: '제품', summary: 인용, whyUs: `${인용}.`,
    facts: [사실('대상 부서', 'ACADEMY', null, { quote: 'ACADEMY' }), 사실('첫 가치 체감', 인용, '확인됨', { quote: 인용 }), 사실('검증 수치', '30%', '확인됨', { quote: '30%' })],
  }))).items;
  assert.deepEqual([x.dept, x.summary, x.whyUs, x.teardown.첫가치체감[0].값, x.teardown.검증수치[0].값], ['ACADEMY', null, null, '원문 참고', '30%']);
});

test('[검수 P1-2] 안전URL: # 뒤와 인증 · 비밀 쿼리(대소문자 무관, token · key · sig · auth · pass · session이 든 이름 포함)를 떼고, 스냅샷 JSON · md에는 이 주소만 실린다', async (t) => {
  const 스냅샷 = require('../tools/lib/오리진스냅샷.cjs');
  const { 오리진스냅샷만들기, 오리진벤치마크내보내기 } = await 부르기('lib/오리진연계.mjs');
  const 비밀들 = ['token', 'access_token', 'ID_TOKEN', 'refresh_token', 'api_key', 'ApiKey', 'key', 'auth', 'sig', 'Signature', 'secret', 'password', 'passwd', 'pwd',
    'session', 'session_id', 'sid', 'code', 'jwt', 'bearer', 'cookie', 'credential', 'X-Amz-Signature', 'X-Amz-Security-Token', 'X-Goog-Signature', 'X-Goog-Credential', 'my_token_x', 'clientSecret', 'authz', 'oauth_sig2'];
  const 원 = `https://product.synk-qa.kr/p?page=2&${비밀들.map((k, i) => `${k}=v${i}SECRET`).join('&')}&q=ok#access_token=frag`;
  assert.equal(스냅샷.안전URL(원), 'https://product.synk-qa.kr/p?page=2&q=ok');
  assert.equal(스냅샷.안전URL('https://user:pw@x.synk-qa.kr/'), null);
  assert.equal(스냅샷.안전URL('javascript:alert(1)'), null);
  assert.equal(스냅샷.안전URL('https://x.synk-qa.kr/a#b'), 'https://x.synk-qa.kr/a');
  const r = 오리진스냅샷만들기(모음(카드(1, { url: 원, officialUrl: 'https://official.synk-qa.kr/?Token=abc#x' })));
  assert.equal(r.items[0].url, 'https://product.synk-qa.kr/p?page=2&q=ok');
  assert.equal(r.items[0].officialUrl, 'https://official.synk-qa.kr/');
  const dir = 임시(t);
  const 낸 = 오리진벤치마크내보내기(dir, 모음(카드(1, { url: 원, officialUrl: 'https://official.synk-qa.kr/?Token=abc#x' })), 지금);
  const 글들 = ['relJson', 'relMd'].map((k) => fs.readFileSync(path.join(dir, 'exports', 낸[k]), 'utf8')).join('\n');
  assert.ok(!/SECRET|abc|frag/.test(글들), '인증 값은 JSON에도 md에도 없다');
});

test('[검수 P2-2] 짧은 인용: 15자보다 짧아도 따옴표로 감싼 원문 토막은 지우고, 숫자만인 값은 남긴다', async () => {
  const 스냅샷 = require('../tools/lib/오리진스냅샷.cjs');
  const 인용들 = ['정말 편해요 매일 써요', 'it just works'];
  for (const [글, 기대] of [
    ['후기는 “정말 편해요” 라는 말이 많다', '후기는 라는 말이 많다'],
    ['평은 "it just works" 한 줄', '평은 한 줄'],
    ['「매일 써요」 반응', '반응'],
    ["‘편해요’ 반응", '반응'],
    ["'정말 편해요' 반응", '반응'],
    ['“30%” 늘었다', '“30%” 늘었다'],
    ['“전혀 다른 말” 이다', '“전혀 다른 말” 이다'],
  ]) assert.equal(스냅샷.인용지우기(글, 인용들), 기대, 글);
});

test('v2와 v3 해시는 동결 차단 수를 담고 스냅샷이 바뀌면 다시 발행한다', async (t) => {
  const 스냅샷 = require('../tools/lib/오리진스냅샷.cjs');
  const { 오리진벤치마크내보내기 } = await 부르기('lib/오리진연계.mjs');
  const 몸 = { items: [], suppressed: [], failed: [] };
  for (const schema of [스냅샷.v2스냅샷꼴, 스냅샷.스냅샷꼴]) {
    const 판 = { ...몸, schema };
    assert.equal(스냅샷.내용해시({ ...판, counts: { frozenDropped: 0 } }), 스냅샷.내용해시(판), schema);
    assert.notEqual(스냅샷.내용해시({ ...판, counts: { frozenDropped: 1 } }), 스냅샷.내용해시(판), schema);
    assert.notEqual(스냅샷.내용해시({ ...판, frozenDropped: 2 }), 스냅샷.내용해시({ ...판, frozenDropped: 1 }), schema);
  }
  assert.notEqual(스냅샷.내용해시({ ...몸, schema: 스냅샷.v2스냅샷꼴 }), 스냅샷.내용해시(몸), '판을 올리면 같은 내용도 다시 발행한다');
  assert.equal(스냅샷.내용해시({ ...몸, schema: 스냅샷.구스냅샷꼴, counts: { frozenDropped: 3 } }), 스냅샷.내용해시({ ...몸, schema: 스냅샷.구스냅샷꼴 }), 'v1은 하위 호환');
  assert.equal(스냅샷.스냅샷해시, 스냅샷.내용해시);
  const dir = 임시(t);
  const 보통 = 카드(1, { summary: '편집 앱 소개 https://product.synk-qa.kr/spec/(aibutlerdevice)' });
  const 동결 = (n) => 카드(n, { title: `AI 집사 기기 ${n}`, summary: 'AI 집사 기기 시제품' });
  const 첫 = 오리진벤치마크내보내기(dir, 모음(보통, 동결(2)), 지금);
  assert.equal(첫.내보냄, true);
  assert.equal(첫.counts.frozenDropped, 1);
  const 둘 = 오리진벤치마크내보내기(dir, 모음(보통, 동결(2), 동결(3)), 지금 + 1000);
  assert.equal(둘.내보냄, true, '동결만 늘어도 새 스냅샷');
  assert.equal(둘.counts.frozenDropped, 2);
  const 낸 = JSON.parse(fs.readFileSync(path.join(dir, 'exports', 둘.relJson), 'utf8'));
  assert.equal(스냅샷.오리진스냅샷검사(낸).됨, true, '검사기도 frozenDropped가 든 해시를 받는다');
  assert.equal(오리진벤치마크내보내기(dir, 모음(보통, 동결(2), 동결(3)), 지금 + 2000).이유, 'unchanged');
});

test('[GPT r2 P1-2 · Claude r2 P3] 안전URL: 공개 쿼리 허용 목록만 남겨 SAMLResponse · state · nonce · ticket 같은 처음 보는 인증 쿼리는 떼고, keyword · design · seq 같은 공개 키는 남긴다', async (t) => {
  const 스냅샷 = require('../tools/lib/오리진스냅샷.cjs');
  assert.equal(스냅샷.안전URL('https://sso.synk-qa.kr/acs?SAMLResponse=fixture&RelayState=r&keyword=ai&design=2&seq=7#x'), 'https://sso.synk-qa.kr/acs?keyword=ai&design=2&seq=7');
  for (const k of ['SAMLResponse', 'SAMLRequest', 'state', 'nonce', 'ticket', 'oauth_verifier', 'otp', 'unknown_param', 'x', 'k', 's', 'u', 'signedurl', 'X-Amz-Date'])
    assert.equal(스냅샷.안전URL(`https://a.synk-qa.kr/p?page=3&${k}=v`), 'https://a.synk-qa.kr/p?page=3', k);
  // 허용 목록 키는 그대로, 공개 캠페인 꼬리표 utm_*도 남되 인증 꼴의 utm_ 이름은 뗀다.
  assert.equal(스냅샷.안전URL('https://cafe.synk-qa.kr/bbs?bo_table=free&wr_id=12&utm_source=x&utm_token=t'), 'https://cafe.synk-qa.kr/bbs?bo_table=free&wr_id=12&utm_source=x');
  const { 오리진스냅샷만들기 } = await 부르기('lib/오리진연계.mjs');
  const url = 'https://product.synk-qa.kr/p?SAMLResponse=fixture&keyword=ai';
  const 개인정보 = 'https://product.synk-qa.kr/u/alice%40example.com';
  const r = 오리진스냅샷만들기(모음(카드(1, { url, facts: [
    사실('검증 수치', '30%', '확인됨', { sourceUrl: url }),
    사실('첫 가치 체감', '연습을 바로 시작', '확인됨', { sourceUrl: 개인정보 }),
  ] })));
  const [x] = r.items;
  assert.equal(x.url, 'https://product.synk-qa.kr/p?keyword=ai');
  assert.deepEqual(x.teardown.검증수치[0], { 값: '30%', 확인: '확인됨', 출처: x.url });
  assert.deepEqual(x.teardown.첫가치체감[0], { 값: '연습을 바로 시작', 확인: '확인됨', 출처: null });
  assert.doesNotMatch(JSON.stringify(r), /fixture|alice/);
});

test('[GPT r2 P2-1] 짧은 원문 문구(15자 미만 · 4자 이상)가 따옴표 없이 요약 속에 끼어 있어도 지우고, 숫자 · 단위 · 한 낱말 제품 이름은 남긴다', async () => {
  const { 인용지우기 } = require('../tools/lib/오리진스냅샷.cjs');
  assert.equal(인용지우기('사용자들은 시간 절약됨 이라고 평했다', ['시간 절약됨']), '사용자들은 이라고 평했다');
  assert.equal(인용지우기('후기에서 Start free 버튼이 눈에 띈다', ['Start free']), '후기에서 버튼이 눈에 띈다');
  assert.equal(인용지우기('Notion 연동으로 30% 빨라졌다', ['Notion', '30%', '12만 명']), 'Notion 연동으로 30% 빨라졌다');
  assert.equal(인용지우기('짧은 말 둘', ['짧은']), '짧은 말 둘', '4자가 안 되는 구절은 두고 간다');
  const { 오리진스냅샷만들기 } = await 부르기('lib/오리진연계.mjs');
  const [x] = 오리진스냅샷만들기(모음(카드(3, { summary: '후기에서 시간 절약됨 이라는 평이 많다', facts: [사실('검증 수치', '30%', '확인됨', { quote: '시간 절약됨' })] }))).items;
  assert.ok(!(x.summary || '').includes('시간 절약됨'), x.summary);
});

test('[W2 Astra P1] 안전URL: 경로 · 쿼리의 URL 인코딩 이메일(alice%40 · 이중 alice%2540) · 휴대전화 · 주민번호 · 비밀값은 여러 겹 풀어 보고 주소째 버린다(스냅샷 JSON · md에도 없다)', async (t) => {
  const 스냅샷 = require('../tools/lib/오리진스냅샷.cjs');
  for (const u of ['https://product.synk-qa.kr/u/alice%40example.com', 'https://product.synk-qa.kr/u/alice%2540example.com', 'https://product.synk-qa.kr/u/alice%252540example.com',
    'https://product.synk-qa.kr/p?q=alice%2540example.com', 'https://product.synk-qa.kr/p?q=alice+%40example.com', 'https://product.synk-qa.kr/call/010-1234-5678', 'https://product.synk-qa.kr/id/900101-1234567',
    `https://product.synk-qa.kr/k/ghp_${'A'.repeat(24)}`]) {
    assert.equal(스냅샷.안전URL(u), null, u);
  }
  assert.equal(스냅샷.안전URL('https://product.synk-qa.kr/p/12?page=2'), 'https://product.synk-qa.kr/p/12?page=2');
  const { 오리진스냅샷만들기, 오리진벤치마크내보내기 } = await 부르기('lib/오리진연계.mjs');
  const 원 = 'https://product.synk-qa.kr/u/alice%2540example.com';
  const r = 오리진스냅샷만들기(모음(카드(1, { url: 원, officialUrl: 'https://official.synk-qa.kr/u/alice%40example.com' })));
  assert.ok(!/alice/.test(JSON.stringify(r)), JSON.stringify(r.items[0]));
  const dir = 임시(t);
  const 낸 = 오리진벤치마크내보내기(dir, 모음(카드(1, { url: 원 })), 지금);
  const 글들 = ['relJson', 'relMd'].filter((k) => 낸[k]).map((k) => fs.readFileSync(path.join(dir, 'exports', 낸[k]), 'utf8')).join('\n');
  assert.ok(!/alice/.test(글들), '인코딩된 이메일이 내보낸 스냅샷에 남았다');
});

test('[Fable r2 P2-2] 안전URL 주민번호 검사는 유효한 생년월일 꼴만 본다: 13자리 기사 · 게시물 번호는 통과, 주민번호 꼴은 null', () => {
  const { 안전URL } = require('../tools/lib/오리진스냅샷.cjs');
  for (const u of ['https://www.hankyung.com/article/2023092573931', 'https://ex.com/t/1733561234567']) assert.equal(안전URL(u), u, u);
  for (const u of ['https://ex.com/p/900101-1234567', 'https://ex.com/p/9001011234567', 'https://ex.com/p?id=9001011234567']) assert.equal(안전URL(u), null, u);
});

test('[Astra r3 P1-5] 안전한공개주소도 안전URL과 같이 하이픈 없는 주민번호 꼴 주소를 \'\'로 막고, 13자리 기사 · 게시물 번호는 통과시킨다', () => {
  const { 안전한공개주소 } = require('../tools/lib/오리진스냅샷.cjs');
  for (const u of ['https://www.hankyung.com/article/2023092573931', 'https://ex.com/t/1733561234567']) assert.equal(안전한공개주소(u), u, u);
  for (const u of ['https://ex.com/p/900101-1234567', 'https://ex.com/p/9001011234567', 'https://ex.com/p?id=9001011234567']) assert.equal(안전한공개주소(u), '', u);
});

test('[Astra r4 P1-1] 호스트명에 든 하이픈 없는 주민번호 꼴도 안전URL null · 안전한공개주소 \'\'로 막고, 13자리 기사 주소는 통과시킨다', () => {
  const { 안전URL, 안전한공개주소 } = require('../tools/lib/오리진스냅샷.cjs');
  for (const u of ['https://9001011234567.example.com/post', 'https://900101-1234567.example.com/post']) {
    assert.equal(안전URL(u), null, u);
    assert.equal(안전한공개주소(u), '', u);
  }
  for (const u of ['https://www.hankyung.com/article/2023092573931', 'https://ex.com/t/1733561234567']) {
    assert.equal(안전URL(u), u, u);
    assert.equal(안전한공개주소(u), u, u);
  }
});

test('benchmark-product-muse 카드(6부서 · GitHub 대표 출처 검증 수치)가 오리진 스냅샷에서 확인됨 · 수치확인됨으로 정상 포함된다(12-09 CA4)', async () => {
  const { 오리진스냅샷만들기 } = await 부르기('lib/오리진연계.mjs');
  const repo = 'https://github.com/synk-qa/awesome-open-voice';
  const museCard = 카드(99, {
    title: 'Awesome Open Voice 로컬 음성 에이전트',
    url: repo,
    officialUrl: repo,
    foundBy: ['muse'],
    facts: [
      사실('대상 부서', 'SHIFT, ACADEMY'),
      사실('핵심 흐름', '설치 → 모델 내려받기 → 로컬 음성 대화'),
      사실('첫 가치 체감', '첫 실행 1분 만에 오프라인 음성 응답', '확인됨', { sourceUrl: repo }),
      사실('전환·재방문 장치', 'CLI 한 줄 확장 플러그인 생태계', '확인됨', { sourceUrl: repo }),
      사실('검증 수치', 'GitHub Stars 4,200개', '확인됨', { sourceUrl: repo }),
      사실('한계·주의', 'Apache-2.0 라이선스 · 8GB VRAM 필요'),
    ],
  });
  const r = 오리진스냅샷만들기(모음(museCard));
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].dept, 'SHIFT');
  assert.deepEqual(r.items[0].depts, ['SHIFT', 'ACADEMY']);
  assert.equal(r.items[0].근거상태, '확인됨');
  assert.equal(r.items[0].수치확인됨, true);
});
