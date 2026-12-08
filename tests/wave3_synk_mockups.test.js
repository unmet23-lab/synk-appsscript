'use strict';
// SYNK 2.0 Wave 3A(12-07) — synk.im 전면 리디자인 시안 3종 · 로컬 미리보기 서버 정적 · 동작 검증
// 확정 문구 원문 · 주요 주소 빠짐 없음 · 금지 말투 · 동결 하드웨어 낱말 · 서버 라우트 · 인메모리 핸드오프(진단 실제 묶음으로)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const REPO = path.resolve(__dirname, '..');
const DIR = path.join(REPO, 'docs', '디자인', 'synk.im_SYNK2_시안_20261207');
const read = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const imp = (p) => import(pathToFileURL(p).href);
const MOCKUPS = ['a.html', 'b.html', 'c.html'];

/** 화면에 보이는 글(태그 · 스타일 · 스크립트 뺀 것) + alt/aria-label/placeholder */
function visibleText(html) {
  const attrs = [...html.matchAll(/\s(?:alt|aria-label|placeholder|title)="([^"]*)"/g)].map((m) => m[1]).join(' ');
  return html.replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ') + ' ' + attrs;
}

const COMMON_COPY = [
  '>synk<', '>한글<', '>ENG<', '>MN<', '>60초 진단<', '>솔리오 앱<', '>문의<',
  '>무엇이든 물어보세요<', 'href="mailto:hello@synk.im">hello@synk.im<', '>새 소식<', '>내 홈<',
  '<a href="/founder/">회사</a>', '<a href="/privacy/">개인정보처리방침</a>', '<a href="/terms/">이용약관</a>', '<a href="/data-deletion/">데이터 삭제</a>', '© 2026 SYNK',
  '<div class="wm" aria-hidden="true"><span>synk</span></div>',
];
const FACTS = [
  'SYNK 엔터테인먼트', '사람 마음을 움직이는 콘텐츠·교육·유학·마케팅을 만듭니다',
  '몽글·마린·까몽 캐릭터, PULSE AI 모델, 버추얼 아이돌, 굿즈',
  'K팝·K드라마 패러디 숏폼, 웹드라마, 라디오, 글로벌 채널',
  '한국어 앱 몽글·SYNK WORLD, 고밀도 AI 실무 교육·출강',
  '60초 유학 자격·비용 확인, 실사 VR 일터 체험, 입학·정착·취업 연계',
  '브랜드 광고·영상 제작 납품, 고전환 마케팅 자동화',
  'SYNK SHIFT', '혼자서도 회사를 돌리는 AI 업무 도구를 설계합니다',
  '1인 사업자와 팀의 AI 업무 앱, 고객 전용 AI 대표',
  '내 방식과 판단 기준을 기억해 모든 AI에 연결하는 개인·팀 맥락 엔진, 휴대폰·PC 음성 대화 기본 포함',
  '고객사 고유 마스코트로 홍보 숏폼을 직접 만드는 솔리오 탑재 제작 도구',
];
const PAGE_COPY = {
  'a.html': [
    '콘텐츠와 교육으로 마음을 움직이고, AI 도구로 일을 줄입니다',
    '>아티스트<', '>콘텐츠<', '>아카데미<', '>라이프<', '>마케팅<', '>솔리오 · 치프<', '>SYNK 모티프<', '>숏폼 자동 제작<',
    '<small>AI 업무 앱</small>', '<small>맥락 엔진</small>', '<small>마스코트 홍보 영상</small>',
    '사업·업무 AI 도입이 필요하신가요?', '60초 통합 진단 시작하기 →', '한국어 학습과 한국 유학을 준비 중이신가요?', '60초 유학 자격·비용 확인 →', '실사 VR 체험',
    'opalin.mp4', 'opalin.webp', 'town.webp', 'hall.webp', 'class="scr"',
  ],
  'b.html': [
    '어떤 목적으로 SYNK를 찾으셨습니까?', '사업자와 실무자', '배우고, 직접 돌리고, 맡깁니다',
    '<b>01</b>AI 실무 교육<i>· 아카데미</i>', '<b>02</b>AI 업무 앱<i>· 솔리오와 모티프</i>', '<b>03</b>브랜드 광고 제작<i>· 마케팅</i>', '>60초 통합 진단 시작<',
    '한국어 학습자와 유학생', '한국어 첫 걸음부터 유학·취업까지',
    '<b>01</b>한국어 학습<i>· 몽글과 WORLD</i>', '<b>02</b>실사 VR 일터 체험', '<b>03</b>한국 유학·정착<i>· 라이프</i>', '>60초 유학 자격·비용 확인<',
    'SYNK 엔터테인먼트 (5개 부서)', 'SYNK SHIFT (3개 핵심 기술·제품)', 'hall.webp', 'town.webp', 'class="scr"',
  ],
  'c.html': [
    '사람의 마음을 움직이는 콘텐츠, 혼자서도 회사를 돌리는 AI',
    'SYNK 엔터테인먼트 5개 부서와 기술 조직 SYNK SHIFT가 하나의 법인 아래 움직입니다.',
    '<a class="pill dark" href="/diagnosis/">60초 통합 진단</a>', '<a class="pill line" href="/study-abroad/">유학·한국어 바로가기</a>',
    '>SYNK SHIFT · 솔리오<', '>아카데미 · AI 실무 교육<', '>마케팅 · 드라마 광고<', '>라이프 · 한국 유학<', '>아티스트 · 콘텐츠<', '>60초 통합 진단<',
    'hall.webp', 'opalin.mp4', 'town.webp', 'drama.mp4', 'class="pin"', 'class="scr"',
    '<b>무료 60초 진단</b> · AI 교육, 업무 도구, 광고 가운데 내게 맞는 시작점을 로그인 없이 찾습니다.',
  ],
};
const REQUIRED_URLS = [
  '/study-abroad/', '/korean/', '/classroom/', '/job/', '/community/', '/ai/', '/ai/manual/', '/ai/book/', '/studio/', '/studio/fit/',
  '/study-abroad/check/', '/path/workday/', '/reserve/', '/reserve/path/', '/founder/', '/account/platform.html#home', '/diagnosis/', '/pulse/casting/',
];

test('시안 폴더: 시안 셋 · 비교 화면 · 공통 · 서버 · 점검 스크립트가 모두 있다', () => {
  for (const f of ['index.html', ...MOCKUPS, 'common.css', 'common.js', 'serve.mjs', 'qa.mjs']) assert.ok(fs.existsSync(path.join(DIR, f)), f);
});

test('확정 문구: 공통 윗줄 · 끝 줄 · 바닥 메뉴 · 두 회사 정본 사실이 세 시안에 원문 그대로 있다', () => {
  for (const f of MOCKUPS) {
    const html = read(f);
    for (const s of [...COMMON_COPY, ...FACTS]) assert.ok(html.includes(s), `${f}: 「${s}」 없음`);
    assert.match(html, /<a href="\/diagnosis\/">60초 진단<\/a>/, `${f}: 60초 진단 → /diagnosis/`);
    assert.match(html, /data-open="solio"[^>]*>솔리오 앱</, `${f}: 솔리오 앱 → 솔리오 받기 창`);
    assert.match(html, /data-open="ask"[^>]*>문의</, `${f}: 문의 → 질문창`);
    assert.match(html, /data-open="ask"[^>]*>무엇이든 물어보세요</, `${f}: 무엇이든 물어보세요 → 질문창`);
  }
});

test('확정 문구: 시안별 첫 화면 문구와 미디어가 원문 그대로 있다', () => {
  for (const [f, list] of Object.entries(PAGE_COPY)) {
    const html = read(f);
    for (const s of list) assert.ok(html.includes(s), `${f}: 「${s}」 없음`);
  }
});

test('주요 주소: 기존 synk.im 주소와 /diagnosis/가 세 시안 모두에서 빠짐없이 이어진다', () => {
  for (const f of MOCKUPS) {
    const hrefs = new Set([...read(f).matchAll(/href="([^"]+)"/g)].map((m) => m[1]));
    for (const u of REQUIRED_URLS) assert.ok(hrefs.has(u), `${f}: ${u} 링크 없음`);
  }
});

test('금지어: AI 말투 · 억지 순우리말 · 과잉 해요체 · 동결 하드웨어가 0건', async () => {
  const { findForbidden } = await imp(path.join(DIR, 'qa.mjs'));
  for (const f of ['index.html', ...MOCKUPS]) assert.deepEqual(findForbidden(visibleText(read(f))), [], f);
  assert.deepEqual(findForbidden(read('common.js')), [], 'common.js(창 문구)');
  // 시험 문장 자체가 걸러지는지
  assert.equal(findForbidden('이렇게 해요').length, 1);
  assert.equal(findForbidden('AI 집사 기기').length >= 1, true);
  assert.equal(findForbidden('무엇이든 물어보세요').length, 0);
});

test('조잡함 금지: 크림 바탕 · 하단 고정 바 · 바깥 글로우가 없고 순백 · 순흑을 쓴다', () => {
  const css = read('common.css') + MOCKUPS.map(read).join('\n') + read('index.html');
  assert.doesNotMatch(css, /#F6F4F1|#FAF7F2|#F5F0E6|#FFF8E7|beige|cream/i, '크림 · 베이지 바탕');
  assert.doesNotMatch(css, /position:\s*fixed/i, '고정 바');
  assert.doesNotMatch(css, /box-shadow:[^;}]*0 0 (?:[2-9]\d|\d{3})px/i, '바깥 글로우');
  assert.match(read('common.css'), /--ink:#0B0B0C/);
  assert.match(read('common.css'), /--white:#FFFFFF/);
  // 끝 줄은 테두리 상자 · 복사 아이콘 없이
  for (const f of MOCKUPS) {
    const end = /<section class="end">[\s\S]*?<\/section>/.exec(read(f))[0];
    assert.doesNotMatch(end, /복사|copy|<svg|border/i, `${f}: 끝 줄 장식`);
  }
});

test('비교 화면: 시안 셋 · 진단 실체험 · 데스크톱/모바일 · 새 탭 전환이 있다', () => {
  const html = read('index.html');
  for (const s of ['시안 A · v12 두 회사 무대', '시안 B · 두 고객 여정 문', '시안 C · 에디토리얼 큰 무대', '60초 통합 진단 실체험', '데스크톱', '모바일(390px)', '새 탭으로 열기'])
    assert.ok(html.includes(s), s);
  for (const v of ['/a.html', '/b.html', '/c.html', '/diagnosis/']) assert.ok(html.includes(`data-v="${v}"`), v);
  assert.match(html, /\.bar\{[^}]*height:48px[^}]*background:#0B0B0C/);
});

test('원본 무변경: 진단 · 광고 진단 원본은 실서버 주소 그대로다(로컬 주소 치환은 응답에서만)', async () => {
  const data = fs.readFileSync(path.join(REPO, 'experiences', 'boss-diagnosis', 'data.mjs'), 'utf8');
  const { LIVE_HANDOFF, LOCAL_HANDOFF, rewriteHandoff, safeJoin } = await imp(path.join(DIR, 'serve.mjs'));
  assert.ok(data.includes(LIVE_HANDOFF));
  assert.ok(rewriteHandoff(data).includes(`'${LOCAL_HANDOFF}'`));
  assert.ok(!rewriteHandoff(data).includes(LIVE_HANDOFF));
  assert.equal(safeJoin(DIR, '../../x'), null);
  assert.equal(safeJoin(DIR, '..%2F..%2Fx'), null);
  assert.ok(safeJoin(DIR, 'a.html').endsWith('a.html'));
});

test('미리보기 서버: 라우트 · 원본 서빙 · 주소 치환 · 넘어가기 막기 · 실사이트 넘김', async (t) => {
  const { startPreviewServer } = await imp(path.join(DIR, 'serve.mjs'));
  const srv = await startPreviewServer({ port: 0, live: 'https://synk.im', assets: { get: async () => null } });
  t.after(() => srv.close());
  assert.match(srv.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  const get = (p, init) => fetch(new URL(p, srv.url), { redirect: 'manual', ...init });
  for (const p of ['/', '/a.html', '/b.html', '/c.html', '/common.css', '/common.js', '/diagnosis/', '/studio/fit/', '/diagnosis/app.js?v=1', '/studio/fit/app.js?v=2']) {
    const r = await get(p); assert.equal(r.status, 200, p); await r.arrayBuffer();
  }
  assert.match((await get('/diagnosis/')).headers.get('content-type'), /text\/html/);
  const data = await (await get('/diagnosis/data.mjs?v=1')).text();
  assert.match(data, /HANDOFF_ENDPOINT = '\/api\/public\/handoff'/);
  assert.ok(!data.includes('workspace.synk.im/api/public/handoff'));
  assert.equal((await get('/diagnosis')).headers.get('location'), '/diagnosis/');
  // 광고 진단의 이어받기 모듈도 응답에서만 꺼내기 주소를 이 서버로 바꾼다(원본은 실서버 주소 그대로)
  const fitHandoff = await (await get('/studio/fit/handoff.mjs?v=3')).text();
  assert.match(fitHandoff, /HANDOFF_REDEEM_URL = '\/api\/public\/handoff\/redeem'/);
  assert.match(fitHandoff, /HANDOFF_ENDPOINT = '\/api\/public\/handoff'/);
  assert.ok(!fitHandoff.includes('workspace.synk.im/api/public/handoff'));
  assert.ok(fs.readFileSync(path.join(REPO, 'experiences', 'studio-fit', 'handoff.mjs'), 'utf8').includes("'https://workspace.synk.im/api/public/handoff/redeem'"));
  for (const p of ['/diagnosis/..%2F..%2Fpackage.json', '/studio/fit/..%2F..%2F..%2Fpackage.json', '/assets/..%2Fpackage.json']) {
    const r = await get(p); assert.equal(r.status, 404, p); await r.arrayBuffer();
  }
  const away = await get('/study-abroad/check/?x=1');
  assert.equal(away.status, 302);
  assert.equal(away.headers.get('location'), 'https://synk.im/study-abroad/check/?x=1');
  assert.equal((await get('/a.html', { method: 'DELETE' })).status, 405);
});

test('미리보기 서버: 실사이트 미디어를 git blob에서 읽고 Range 206으로 영상을 준다', async (t) => {
  const { startPreviewServer, VENDOR_GIT } = await imp(path.join(DIR, 'serve.mjs'));
  if (!fs.existsSync(VENDOR_GIT)) { t.skip('synk-policy-publish.git 사본이 없는 기기'); return; }
  const srv = await startPreviewServer({ port: 0, live: '' });
  t.after(() => srv.close());
  const hall = await fetch(new URL('/assets/v12/home/hall.webp', srv.url));
  assert.equal(hall.status, 200);
  assert.equal(hall.headers.get('content-type'), 'image/webp');
  assert.equal(hall.headers.get('x-asset-source'), 'git');
  assert.ok((await hall.arrayBuffer()).byteLength > 10000);
  const font = await fetch(new URL('/assets/v11/synk-sans-v11.woff2', srv.url));
  assert.equal(font.headers.get('content-type'), 'font/woff2'); await font.arrayBuffer();
  for (const v of ['opalin.mp4', 'drama.mp4']) {
    const r = await fetch(new URL(`/assets/v12/home/${v}`, srv.url), { headers: { Range: 'bytes=0-99' } });
    assert.equal(r.status, 206, v);
    assert.match(r.headers.get('content-range'), /^bytes 0-99\/\d+$/);
    assert.equal((await r.arrayBuffer()).byteLength, 100);
  }
  const tail = await fetch(new URL('/assets/v12/home/opalin.mp4', srv.url), { headers: { Range: 'bytes=-10' } });
  assert.equal(tail.status, 206); assert.equal((await tail.arrayBuffer()).byteLength, 10);
  const bad = await fetch(new URL('/assets/v12/home/opalin.mp4', srv.url), { headers: { Range: 'bytes=99999999-' } });
  assert.equal(bad.status, 416); await bad.arrayBuffer();
  const none = await fetch(new URL('/assets/v12/home/없는파일.webp', srv.url));
  assert.equal(none.status, 404); await none.arrayBuffer();
});

test('인메모리 핸드오프: 진단 실제 묶음으로 발급 → 미리보기 → 꺼내기(1회) → 철회, 출처 확인', async (t) => {
  const { startPreviewServer } = await imp(path.join(DIR, 'serve.mjs'));
  const core = await imp(path.join(REPO, 'experiences', 'boss-diagnosis', 'core.mjs'));
  const srv = await startPreviewServer({ port: 0, live: '' });
  t.after(() => srv.close());
  const post = async (p, body, headers = {}) => {
    const r = await fetch(new URL(p, srv.url), { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
    return { status: r.status, json: await r.json() };
  };
  const result = core.recommendLadder({ role: 'store', bottleneck: 'ad', mode: 'delegate', budget: 'mid' });
  const hp = core.buildHandoffPayload(result);
  const body = (nonce) => ({
    sourceService: hp.sourceService, targetService: hp.targetService, purpose: hp.purpose, allowedFields: hp.allowedFields, payload: hp.payload,
    snapshotHash: hp.snapshotHash, consentAccepted: true, consentVersion: hp.consentVersion, idempotencyKey: core.idempotencyKeyOf(hp.snapshotHash, nonce),
  });

  const made = await post('/api/public/handoff', body('first1'));
  assert.equal(made.status, 201, JSON.stringify(made.json));
  assert.equal(made.json.ok, true);
  assert.match(made.json.handoffCode, /^SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.match(made.json.withdrawToken, /^[a-f0-9]{64}$/);
  const again = await post('/api/public/handoff', body('first1'));
  assert.equal(again.status, 200); assert.equal(again.json.handoffCode, made.json.handoffCode);

  const pv = await post('/api/public/handoff/preview', { handoffCode: made.json.handoffCode });
  assert.equal(pv.status, 200); assert.equal(pv.json.status, 'active');
  // 꺼내기: 받는 서비스(targetService)는 필수이고 발급 때와 같아야 한다. 틀리면 소비하지 않는다
  const target = hp.targetService;
  const other = target === 'studio-fit' ? 'academy' : 'studio-fit';
  assert.equal((await post('/api/public/handoff/redeem', { handoffCode: made.json.handoffCode })).status, 400);
  assert.equal((await post('/api/public/handoff/redeem', { handoffCode: made.json.handoffCode, targetService: other })).status, 403);
  assert.equal((await post('/api/public/handoff/preview', { handoffCode: made.json.handoffCode })).json.status, 'active');
  const got = await post('/api/public/handoff/redeem', { handoffCode: made.json.handoffCode, targetService: target });
  assert.equal(got.status, 200, JSON.stringify(got.json));
  assert.equal(got.json.status, 'consumed');
  assert.deepEqual(Object.keys(got.json.payload).sort(), [...hp.allowedFields].filter((f) => f in hp.payload).sort());
  assert.equal((await post('/api/public/handoff/redeem', { handoffCode: made.json.handoffCode, targetService: target })).status, 409);
  assert.equal((await post('/api/public/handoff/preview', { handoffCode: made.json.handoffCode })).json.status, 'consumed');

  const second = await post('/api/public/handoff', body('second2'));
  assert.equal(second.status, 201);
  assert.equal((await post('/api/public/handoff/withdraw', { handoffCode: second.json.handoffCode, withdrawToken: '0'.repeat(64) })).status, 403);
  const wd = await post('/api/public/handoff/withdraw', { handoffCode: second.json.handoffCode, withdrawToken: second.json.withdrawToken });
  assert.equal(wd.status, 200); assert.equal(wd.json.ok, true);
  assert.equal((await post('/api/public/handoff/redeem', { handoffCode: second.json.handoffCode, targetService: target })).status, 410);
  assert.equal((await post('/api/public/handoff/preview', { handoffCode: second.json.handoffCode })).json.status, 'withdrawn');

  assert.equal((await post('/api/public/handoff', { ...body('noconsent'), consentAccepted: false })).status, 400);
  assert.equal((await post('/api/public/handoff', body('origin01'), { Origin: 'https://evil.example' })).status, 403);
  const sameOrigin = await post('/api/public/handoff', body('origin02'), { Origin: srv.url.replace(/\/$/, '') });
  assert.equal(sameOrigin.status, 201);
  const wrongType = await fetch(new URL('/api/public/handoff', srv.url), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  assert.equal(wrongType.status, 415); await wrongType.arrayBuffer();
  if (srv.impl === 'customer-handoff.mjs') {
    // 실규격: 동의한 내용과 넘길 내용이 다르면 받지 않는다
    assert.equal((await post('/api/public/handoff', { ...body('hashbad1'), snapshotHash: 'f'.repeat(64) })).status, 400);
  }
});

test('인메모리 핸드오프: 꺼내는 즉시 원문을 지운다(실규격 저장소 · 대체본 모두)', async () => {
  const { memoryStore, loadHandoffService, fallbackHandoff } = await imp(path.join(DIR, 'serve.mjs'));
  const core = await imp(path.join(REPO, 'experiences', 'boss-diagnosis', 'core.mjs'));
  const hp = core.buildHandoffPayload(core.recommendLadder({ role: 'store', bottleneck: 'ad', mode: 'delegate', budget: 'mid' }));
  const input = {
    sourceService: hp.sourceService, targetService: hp.targetService, purpose: hp.purpose, allowedFields: hp.allowedFields, payload: hp.payload,
    snapshotHash: hp.snapshotHash, consentAccepted: true, consentVersion: hp.consentVersion, idempotencyKey: core.idempotencyKeyOf(hp.snapshotHash, 'erase01'),
  };
  const store = memoryStore();
  const { impl, service } = await loadHandoffService(store);
  if (impl === 'customer-handoff.mjs') {
    const made = service.create(input, { client: 't' });
    assert.ok(store.all('customerHandoffs').some((r) => r.encryptedPayload), '발급 뒤에는 암호화한 원문이 있다');
    assert.throws(() => service.redeem({ handoffCode: made.handoffCode }, { client: 't' }), (e) => e.status === 400);
    const out = service.redeem({ handoffCode: made.handoffCode, targetService: hp.targetService }, { client: 't' });
    assert.equal(out.status, 'consumed');
    assert.ok(store.all('customerHandoffs').every((r) => r.encryptedPayload === null), '꺼낸 뒤 원문이 남음');
    service.stop?.();
  }
  const fb = fallbackHandoff();
  const made = fb.create(input);
  assert.throws(() => fb.redeem({ handoffCode: made.handoffCode }), (e) => e.status === 400 && e.code === 'HANDOFF_INVALID');
  assert.throws(() => fb.redeem({ handoffCode: made.handoffCode, targetService: 'inquiry' }), (e) => e.status === 403);
  const first = fb.redeem({ handoffCode: made.handoffCode, targetService: hp.targetService });
  assert.equal(first.status, 'consumed');
  assert.ok(first.payload && typeof first.payload === 'object');
  assert.throws(() => fb.redeem({ handoffCode: made.handoffCode, targetService: hp.targetService }), (e) => e.status === 409);
  assert.throws(() => fb.create({ ...input, targetService: 'nowhere' }), (e) => e.status === 400);
});
