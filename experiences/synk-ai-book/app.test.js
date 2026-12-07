// SYNK 1호 도서 상점 시험: node --test experiences/synk-ai-book/app.test.js
// 빌드 산출물 · 네온 확정 문구 1:1 · 입력 검사 · preorder_ready / pg_live(포트원 v2 · 토스) 흉내 흐름 · 서버 끊김 · 금칙어 · 로컬 서체.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');

const HERE = __dirname;
const REPO = path.resolve(HERE, '../..');
const OUT = path.join(HERE, 'dist', 'ai', 'book');
const load = (rel) => import(pathToFileURL(path.join(HERE, rel)).href);
const sha10 = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 10);
const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
/** HTML → 사람이 보는 글(태그 · 스크립트 · 주석을 걷고 띄어쓰기를 하나로) */
const textOf = (html) => decode(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

let built = null;
function build() {
  if (built) return built;
  const r = spawnSync(process.execPath, [path.join(HERE, 'build.mjs')], { encoding: 'utf8' });
  assert.equal(r.status, 0, `build.mjs 실패\n${r.stdout}\n${r.stderr}`);
  built = { log: r.stdout, html: fs.readFileSync(path.join(OUT, 'index.html'), 'utf8'), css: fs.readFileSync(path.join(OUT, 'book.css'), 'utf8'), js: fs.readFileSync(path.join(OUT, 'book.mjs'), 'utf8') };
  return built;
}

/* ---------- 흉내 서버 ---------- */
function mockFetch(routes) {
  const calls = [];
  const fn = async (url, init = {}) => {
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ url, method: init.method || 'GET', body, headers: init.headers || {} });
    const u = new URL(url);
    const key = `${init.method || 'GET'} ${u.pathname}`;
    const h = routes[key] || routes[`${init.method || 'GET'} *`];
    if (!h) throw new Error(`흉내 서버에 없는 길: ${key}`);
    const out = await h({ url: u, body });
    if (out === 'NETWORK') throw new TypeError('Failed to fetch');
    const [status, data] = out;
    return { ok: status >= 200 && status < 300, status, json: async () => data };
  };
  fn.calls = calls;
  return fn;
}
const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const ORDER_ID = 'SYNK-202612-AB23CD';
const reservedOrder = { orderId: ORDER_ID, status: 'RESERVED', bookId: 'ai-manual-v1', productId: 'ai-manual-24w', planName: '24주 주간 업데이트 포함', amount: 59000, supplyPrice: 53636, vat: 5364, mode: 'preorder_ready', payment: { provider: 'none', mode: 'preorder_ready' } };
const pendingOrder = (provider) => ({ orderId: ORDER_ID, status: 'PENDING_PAYMENT', productId: 'ai-manual-12w', planName: '12주 주간 업데이트 포함', amount: 39000, supplyPrice: 35455, vat: 3545, mode: 'pg_live',
  payment: provider === 'toss'
    ? { mode: 'pg_live', provider: 'toss', clientKey: 'test_ck_fixture', orderId: ORDER_ID, orderName: '실전 AI & 바이브 코딩 매뉴얼 (12주 주간 업데이트 포함)', amount: 39000, currency: 'KRW', paymentMethod: 'card' }
    : { mode: 'pg_live', provider: 'portone-v2', storeId: 'store-fixture', channelKey: 'channel-fixture', paymentId: ORDER_ID, orderId: ORDER_ID, orderName: '실전 AI & 바이브 코딩 매뉴얼 (12주 주간 업데이트 포함)', amount: 39000, currency: 'KRW', paymentMethod: 'kakaopay' } });
const paidOrder = { ...pendingOrder('portone-v2'), status: 'PAID', payment: undefined, accessCode: 'SYNK-ABCD-EFGH', downloads: { pdf: 'p.sig', kit: 'k.sig', expiresAt: '2027-01-06T00:00:00Z' }, webbookUrl: 'https://synk.im/ai/manual/' };
const baseState = (over = {}) => ({ productId: 'ai-manual-12w', method: 'card', proof: 'cash', email: 'reader@example.com', proofNo: '', agree: true, requestId: '5f0c3c1e-7a1b-4c2d-9e3f-0a1b2c3d4e5f', ...over });

/* ---------- 네온 확정 문구표 — copy.mjs가 이것과 한 글자라도 다르면 빨갛다 ---------- */
const NEON = {
  logo: 'SYNK', navBuy: '구매하기',
  eyebrow: 'SYNK 1호 도서, 개정 1.3판 정식 출시',
  titleA: '실전 AI &', titleB: '바이브 코딩 매뉴얼',
  promise: '코딩을 몰라도 내 컴퓨터에 AI 작업실을 차리고, 매주 쏟아지는 도구 중 쓸 것만 골라 쓰게 해 드립니다.',
  setLabel: '포함 구성', setBody: '84쪽 전자책 PDF, 바로 쓰는 작업 폴더 11종, 매주 월요일 갱신되는 12주 웹북.',
  cta: '39,000원부터 구매하기',
  ctaNote: '결제 직후 PDF, 작업 폴더, 전용 웹북 비밀번호를 바로 받습니다.',
  ctaSub: '부가세 포함, 유호 지음',
  inc: [
    ['84쪽', '전자책 PDF', 'B5 판형 고해상도 전자책. 실전 화면 캡처 5종과 도해 20종, 비교표 24종을 담았습니다.'],
    ['12주', '매주 월요일 도구 추천 웹북', '직접 써 보고 지금 쓸 도구와 돈 아까운 도구, 바로 쓰는 예시를 매주 정리해 드립니다.'],
    ['11종', '바로 쓰는 AI 작업 폴더', '압축을 풀면 바로 AI 작업 환경이 세팅되는 설정 파일 묶음입니다.'],
  ],
  planTitle: '구성 선택',
  common: '공통 포함: 84쪽 전자책 PDF, 바로 쓰는 AI 작업 폴더 11종',
  plans: [
    ['12주 주간 업데이트 포함', '매주 월요일 AI 도구 추천 웹북 12주간 열람', '39,000원'],
    ['24주 주간 업데이트 포함', '매주 월요일 AI 도구 추천 웹북 24주간 열람 (12주 추가, 19,000원 절약)', '59,000원'],
  ],
  noAuto: '부가세 포함 가격입니다. 업데이트 기간이 끝나도 자동으로 결제되지 않습니다.',
  methods: ['신용·체크카드', '토스페이', '카카오페이', '네이버페이', '계좌이체'],
  emailLabel: '받을 이메일', emailHint: '전자책 PDF, 작업 폴더 링크, 전용 웹북 비밀번호, 영수증을 이 메일로 보내 드립니다.',
  proofs: ['현금영수증', '사업자 지출증빙', '발급 안 함'], proofPlaceholder: '휴대폰 번호 또는 사업자등록번호 (선택)',
  agreeA: 'PDF를 내려받거나 전용 웹북 비밀번호로 로그인하면 환불이 제한됩니다.',
  agreeB: '결제와 발송을 위한 개인정보 수집에 동의합니다.',
  payLive: '{금액} 결제하기', payPreorder: '{금액} 주문 예약하기',
  refund: 'PDF 내려받기와 웹북 로그인 전이라면 결제 후 7일 안에 전액 환불됩니다.',
  reservedTitle: '주문 예약이 접수되었습니다',
  reservedBody: 'PG 결제창 오픈 즉시 입력하신 메일로 결제 링크와 전자책 PDF, 작업 폴더 11종, 전용 웹북 비밀번호를 보내 드립니다.',
  paidTitle: '구매가 완료되었습니다',
  paidBody: '전자책 PDF와 작업 폴더를 바로 내려받으실 수 있습니다. 전용 웹북 비밀번호는 메일과 솔리오 앱 서재에도 함께 기록됩니다.',
  faq: [
    ['결제하면 무엇을 언제 받나요?', '결제가 완료되는 즉시 이 화면과 입력하신 이메일로 84쪽 전자책 PDF, 바로 쓰는 AI 작업 폴더 11종, 매주 월요일 갱신되는 전용 웹북 비밀번호를 받으실 수 있습니다.'],
    ['12주나 24주가 지나면 자동으로 다시 결제되나요?', '아니요. 일회성 구매이며 기간이 끝나도 자동 결제가 일어나지 않습니다. 내려받으신 PDF와 작업 폴더 11종은 평생 소장하실 수 있습니다.'],
    ['솔리오 앱에서도 읽을 수 있나요?', '네. 솔리오 PC 앱의 서재에서 같은 SYNK 계정으로 바로 구매하시거나, 홈페이지에서 받으신 주문번호와 전용 웹북 비밀번호를 입력해 서재에 연결하실 수 있습니다.'],
    ['회사 비용으로 지출증빙을 받을 수 있나요?', '결제하실 때 사업자 지출증빙을 선택하고 사업자등록번호를 입력하시면 증빙이 발급됩니다.'],
  ],
  foot: 'SYNK | 문의 hello@synk.im | 개인정보 처리방침',
};
const FORBIDDEN = ['체험', '데모', 'DEMO', '시안', '원클릭', '웹북 코드', '입장 코드', '스타터 킷', '미리보기', '예시입니다', '가격은 예시', '비교 허브', '✓', '✔'];

/* =================== 빌드 =================== */
test('빌드: dist/ai/book/에 페이지 · 스크립트 · 그림 · 서체 · 사용권이 모두 나온다', () => {
  const { log } = build();
  for (const f of ['index.html', 'book.css', 'book.mjs', 'copy.mjs', 'assets/book_obsidian.webp', 'fonts/SUIT-Variable.woff2', 'fonts/InterTight-Regular.woff2', 'fonts/InterTight-SemiBold.woff2', 'fonts/DMMono-Medium.woff2', 'fonts/SUIT-OFL.txt', 'fonts/InterTight-OFL.txt', 'fonts/DMMono-OFL.txt']) {
    assert.ok(fs.existsSync(path.join(OUT, f)), `${f}가 없다`);
  }
  assert.match(log, /지음: experiences\/synk-ai-book\/dist\/ai\/book\//);
  assert.deepEqual(fs.readFileSync(path.join(OUT, 'assets/book_obsidian.webp')), fs.readFileSync(path.join(REPO, 'docs/디자인/자체결제_시안_20261207/assets/book_obsidian.webp')), '책 그림이 시안 원본과 다르다');
});

test('빌드: 모든 자산 주소의 ?v= 지문이 그 파일 내용과 맞는다', () => {
  const { html, css, js } = build();
  const refs = [
    ...[...html.matchAll(/\b(?:href|src)="(?!https?:|mailto:|data:|#|\/)([^"]+)"/g)].map((m) => m[1]),
    ...[...css.matchAll(/url\('([^']+)'\)/g)].map((m) => m[1]),
    ...[...js.matchAll(/from '\.\/([^']+)'/g)].map((m) => m[1]),
  ];
  assert.ok(refs.length >= 9, `자산 주소가 ${refs.length}곳뿐이다`);
  for (const r of refs) {
    const [file, q] = r.split('?');
    assert.match(q || '', /^v=[0-9a-f]{10}$/, `${r}에 지문이 없다`);
    assert.equal(q, `v=${sha10(fs.readFileSync(path.join(OUT, file)))}`, `${r} 지문이 내용과 다르다`);
  }
  for (const want of ['book.css?v=', 'book.mjs?v=', 'assets/book_obsidian.webp?v=', 'fonts/SUIT-Variable.woff2?v=']) assert.ok(html.includes(want), want);
  assert.ok(!/\{\{|\}\}/.test(html), '채우지 않은 {{자리}}가 남았다');
  assert.ok(!/\.\.\//.test(html + css), '원본 상대 경로가 남았다');
});

test('서체: 정본 네 벌을 fonts/에 바이트 그대로 싣고 @font-face로 직접 부른다(바깥 CDN 0)', () => {
  const { html, css } = build();
  const canon = { 'SUIT-Variable.woff2': 'SUIT/SUIT-Variable.woff2', 'InterTight-Regular.woff2': '플랫폼_웹/InterTight-Regular.woff2', 'InterTight-SemiBold.woff2': '플랫폼_웹/InterTight-SemiBold.woff2', 'DMMono-Medium.woff2': '플랫폼_웹/DMMono-Medium.woff2' };
  for (const [out, src] of Object.entries(canon)) {
    assert.ok(fs.readFileSync(path.join(OUT, 'fonts', out)).equals(fs.readFileSync(path.join(REPO, 'docs/브랜드_폰트', src))), `${out}가 정본과 다르다`);
    assert.ok(css.includes(`url('fonts/${out}?v=`), `book.css가 ${out}를 안 부른다`);
  }
  const faces = [...css.matchAll(/@font-face\s*\{[^}]*\}/g)].map((m) => m[0]);
  assert.ok(faces.some((f) => /font-family:'SUIT Variable'/.test(f) && /SUIT-Variable\.woff2/.test(f)), 'SUIT Variable @font-face가 없다');
  assert.match(css, /--sans:'SUIT Variable'/);
  assert.doesNotMatch(html + css, /fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr|sun-typeface|unpkg|cdnjs/i);
  assert.equal([...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*>/g)].filter((m) => /https?:/.test(m[0])).length, 0, '바깥 스타일시트를 부른다');
});

test('서체(tests/지면폰트.test.js ⑦과 같은 술어): 원본 index.html이 부르는 book.css가 정본 SUIT를 상대 경로로 싣는다', () => {
  const src = fs.readFileSync(path.join(HERE, 'src/index.html'), 'utf8');
  const links = [...src.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).filter((t) => /rel\s*=\s*["']?stylesheet/i.test(t));
  assert.deepEqual(links.map((t) => t.match(/href="([^"]+)"/)[1]), ['book.css']);
  const css = fs.readFileSync(path.join(HERE, 'src/book.css'), 'utf8');
  const suit = [...css.matchAll(/@font-face\s*\{[^}]*\}/gi)].map((m) => m[0]).filter((f) => /font-family\s*:\s*["']?SUIT\b/i.test(f));
  assert.ok(suit.length >= 1);
  const canon = fs.readFileSync(path.join(REPO, 'docs/브랜드_폰트/SUIT/SUIT-Variable.woff2'));
  const ok = suit.some((f) => [...f.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/gi)].some(([, url]) => {
    const file = path.resolve(path.join(HERE, 'src'), decodeURIComponent(url.split(/[?#]/)[0]));
    return !path.relative(REPO, file).startsWith('..') && fs.existsSync(file) && fs.readFileSync(file).equals(canon);
  }));
  assert.ok(ok, 'src/book.css의 SUIT @font-face가 정본 파일을 가리키지 않는다');
});

/* =================== 문구 =================== */
test('문구: copy.mjs가 네온 확정 문구표와 한 글자도 다르지 않다', async () => {
  const { COPY } = await load('src/copy.mjs');
  for (const k of ['logo', 'navBuy', 'eyebrow', 'titleA', 'titleB', 'promise', 'setLabel', 'setBody', 'cta', 'ctaNote', 'ctaSub', 'planTitle', 'common', 'noAuto', 'emailLabel', 'emailHint', 'proofPlaceholder', 'agreeA', 'agreeB', 'payLive', 'payPreorder', 'refund', 'reservedTitle', 'reservedBody', 'paidTitle', 'paidBody']) {
    assert.equal(COPY[k], NEON[k], k);
  }
  assert.deepEqual(COPY.inc.map((x) => [x.big + x.unit, x.name, x.body]), NEON.inc);
  assert.deepEqual(COPY.plans.map((p) => [p.name, p.sub, p.priceText]), NEON.plans);
  assert.deepEqual(COPY.plans.map((p) => [p.productId, p.price]), [['ai-manual-12w', 39000], ['ai-manual-24w', 59000]]);
  assert.deepEqual(COPY.methods.map((m) => m.name), NEON.methods);
  assert.deepEqual(COPY.methods.map((m) => m.v), ['card', 'tosspay', 'kakaopay', 'naverpay', 'transfer'], '결제 수단 값이 서버 계약(PAYMENT_METHODS)과 다르다');
  assert.deepEqual(COPY.proofs.map((m) => m.name), NEON.proofs);
  assert.deepEqual(COPY.proofs.map((m) => m.v), ['cash', 'biz', 'none'], '증빙 값이 서버 계약(RECEIPT_TYPES)과 다르다');
  assert.deepEqual(COPY.faq.map((f) => [f.q, f.a]), NEON.faq);
  assert.equal(`${COPY.footBrand} | ${COPY.footContact} | ${COPY.footPrivacy}`, NEON.foot);
  assert.equal(COPY.footPrivacyHref, '/privacy/');
});

test('문구: 지은 페이지에 확정 문구가 그대로 보인다(히어로 · 구성 · 결제 시트 · 자주 묻는 질문 · 푸터)', async () => {
  const { html } = build();
  const text = textOf(html);
  const want = [NEON.logo, NEON.navBuy, NEON.eyebrow, NEON.promise, NEON.setLabel, NEON.setBody, NEON.cta, NEON.ctaNote, NEON.ctaSub,
    `${NEON.titleA} ${NEON.titleB}`.replace('& ', '&'), NEON.planTitle, NEON.common, NEON.noAuto, NEON.emailLabel, NEON.emailHint, NEON.agreeA, NEON.agreeB, NEON.refund, NEON.foot,
    '39,000원 주문 예약하기', ...NEON.inc.flat(), ...NEON.plans.flat(), ...NEON.methods, ...NEON.proofs, ...NEON.faq.flat()];
  for (const w of want) assert.ok(text.includes(w), `페이지에 없다: ${w}`);
  assert.ok(html.includes(`placeholder="${NEON.proofPlaceholder}"`));
  assert.ok(html.includes('결제&nbsp;직후'), '「결제 직후」가 줄 끝에서 갈라질 수 있다');
  assert.ok(html.includes('<a href="/privacy/">개인정보 처리방침</a>') && html.includes('href="mailto:hello@synk.im"'));
  assert.equal((html.match(/data-open-checkout/g) || []).length, 3, '상단 · 히어로 · 하단 구매 버튼이 모두 같은 시트를 열어야 한다');
  assert.equal((html.match(/https:\/\/synk\.im\/ai\/manual\//g) || []).length, 1, '웹북 링크는 하단 안내 한 곳에만');
});

test('금칙어 0건: 시안 · 체험 · 데모 · 내부 용어 · 붉은 체크 표시가 화면 어디에도 없다', async () => {
  const { html } = build();
  const { COPY, UI } = await load('src/copy.mjs');
  const B = await load('src/book.mjs');
  const screens = [
    textOf(html), html.match(/<title>([^<]*)<\/title>/)[1], ...[...html.matchAll(/(?:content|alt|placeholder|aria-label)="([^"]*)"/g)].map((m) => m[1]),
    textOf(B.reservedHTML({ orderId: ORDER_ID, order: reservedOrder, email: 'a@b.co' })),
    textOf(B.paidHTML({ orderId: ORDER_ID, order: paidOrder, accessCode: 'SYNK-ABCD-EFGH', email: 'a@b.co', method: 'card' })),
    JSON.stringify(COPY), JSON.stringify(UI),
  ].join('\n');
  for (const w of FORBIDDEN) assert.ok(!screens.includes(w), `금칙어: ${w}`);
  const foot = textOf(html.match(/<footer[\s\S]*?<\/footer>/)[0]);
  assert.ok(!foot.includes('·'), '푸터에 가운뎃점');
  assert.ok(!/class="dock|data-qa="dock/.test(html), '시안 전환 도크가 남았다');
});

/* =================== 계산 · 검사 =================== */
test('금액: 공급가액 = round(가격/1.1), 부가세 = 나머지(서버 원장과 같은 값)', async () => {
  const B = await load('src/book.mjs');
  assert.deepEqual(B.split(39000), { supply: 35455, vat: 3545 });
  assert.deepEqual(B.split(59000), { supply: 53636, vat: 5364 });
  assert.equal(B.won(59000), '59,000원');
  assert.equal(B.payLabel(39000, 'pg_live'), '39,000원 결제하기');
  assert.equal(B.payLabel(59000, 'preorder_ready'), '59,000원 주문 예약하기');
});

test('입력 검사: 이메일 형식 · 동의 · 증빙 번호', async () => {
  const B = await load('src/book.mjs');
  const { UI } = await load('src/copy.mjs');
  assert.deepEqual(B.validate(baseState()), {});
  for (const bad of ['', ' ', 'reader', 'reader@', '@example.com', 'a@b', 'a b@example.com', 'x'.repeat(65) + '@example.com']) assert.equal(B.validate(baseState({ email: bad })).email, UI.errEmail, bad);
  for (const ok of ['reader@example.com', ' Reader.Name+tag@sub.example.co.kr ']) assert.equal(B.validate(baseState({ email: ok })).email, undefined, ok);
  assert.equal(B.validate(baseState({ agree: false })).agree, UI.errAgree);
  assert.equal(B.validate(baseState({ agree: 'yes' })).agree, UI.errAgree, '참(true)만 동의로 친다');
  assert.equal(B.validate(baseState({ proof: 'biz', proofNo: '123-45-67890' })).proof, undefined);
  assert.equal(B.validate(baseState({ proof: 'cash', proofNo: '010 1234 5678' })).proof, undefined, '띄어쓰기는 걷는다');
  assert.equal(B.validate(baseState({ proof: 'cash', proofNo: '010-abcd' })).proof, UI.errProof);
  assert.equal(B.validate(baseState({ proof: 'none', proofNo: 'abc' })).proof, undefined, '발급 안 함이면 번호를 보지 않는다');
  const both = B.validate(baseState({ email: '', agree: false }));
  assert.deepEqual(Object.keys(both).sort(), ['agree', 'email']);
});

test('주문 본문: 계약 칸만 보내고 금액 · 가격은 절대 보내지 않는다', async () => {
  const B = await load('src/book.mjs');
  const body = B.orderBody(baseState({ email: ' Reader@Example.com ', proof: 'biz', proofNo: '123 45 67890', method: 'naverpay', productId: 'ai-manual-24w' }), 'rid');
  assert.deepEqual(body, { productId: 'ai-manual-24w', paymentMethod: 'naverpay', email: 'Reader@Example.com', receiptType: 'biz', receiptNumber: '1234567890', consentAccepted: true, consentVersion: '2026-12-v1', source: 'web', requestId: 'rid' });
  assert.equal(B.orderBody(baseState({ proof: 'none', proofNo: '010' }), 'r').receiptNumber, '', '발급 안 함이면 번호를 비운다');
  assert.match(B.newRequestId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(B.newRequestId({ getRandomValues: (a) => require('node:crypto').getRandomValues(a) }), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('API 주소: 기본 workspace.synk.im · 전역 변수로 교체 · ?api=는 로컬에서 연 페이지만', async () => {
  const B = await load('src/book.mjs');
  assert.equal(B.resolveApiBase({}), 'https://workspace.synk.im');
  assert.equal(B.resolveApiBase({ global: 'http://127.0.0.1:8787/' }), 'http://127.0.0.1:8787');
  assert.equal(B.resolveApiBase({ global: 'javascript:alert(1)' }), 'https://workspace.synk.im');
  assert.equal(B.resolveApiBase({ search: '?api=https://evil.example', hostname: 'synk.im' }), 'https://workspace.synk.im', '공개 주소에서 ?api=로 결제 서버를 바꿔치기하면 안 된다');
  assert.equal(B.resolveApiBase({ search: '?api=http://127.0.0.1:9000', hostname: '127.0.0.1' }), 'http://127.0.0.1:9000');
  assert.equal(B.resolveApiBase({ search: '?api=http://localhost:9000', hostname: 'localhost', global: 'https://x.example' }), 'http://localhost:9000');
});

test('카탈로그: mode와 라이브 가격을 받고, 모르는 상품 · 깨진 값은 버린다', async () => {
  const B = await load('src/book.mjs');
  assert.deepEqual(B.parseCatalog(null), { mode: 'preorder_ready', pg: null, prices: {} }, '서버에 닿지 않으면 정가 그대로');
  const c = B.parseCatalog({ version: 1, mode: 'pg_live', pg: { mode: 'pg_live', provider: 'portone-v2' }, books: [{ bookId: 'ai-manual-v1', plans: [
    { productId: 'ai-manual-12w', price: 39000, supplyPrice: 35455, vat: 3545 }, { productId: 'ai-manual-24w', price: '59000' }, { productId: 'other', price: 1 }] }] });
  assert.equal(c.mode, 'pg_live');
  assert.deepEqual(c.prices, { 'ai-manual-12w': { price: 39000, supplyPrice: 35455, vat: 3545 } });
  assert.equal(B.parseCatalog({ mode: 'weird' }).mode, 'preorder_ready');
});

/* =================== 흐름 =================== */
test('preorder_ready: 주문 생성 → 서버 주문번호로 「주문 예약이 접수되었습니다」', async () => {
  const B = await load('src/book.mjs');
  const fetchImpl = mockFetch({ 'POST /api/store/orders': () => [201, { version: 1, order: reservedOrder, receiptToken: 'rt', duplicate: false }] });
  const client = B.createClient({ base: 'https://workspace.synk.im', fetchImpl });
  const out = await B.runCheckout(baseState({ productId: 'ai-manual-24w', email: 'reader@example.com' }), { client, storage: memStorage(), pageUrl: 'https://synk.im/ai/book/', loadPortOne: () => assert.fail('예약 모드에서 PG를 부르면 안 된다'), loadToss: () => assert.fail('') });
  assert.equal(out.kind, 'reserved');
  assert.equal(out.orderId, ORDER_ID);
  assert.equal(fetchImpl.calls.length, 1);
  const call = fetchImpl.calls[0];
  assert.equal(call.url, 'https://workspace.synk.im/api/store/orders');
  assert.equal(call.method, 'POST');
  assert.equal(call.headers['Content-Type'], 'application/json');
  assert.deepEqual(Object.keys(call.body).sort(), ['consentAccepted', 'consentVersion', 'email', 'paymentMethod', 'productId', 'receiptNumber', 'receiptType', 'requestId', 'source']);
  const screen = textOf(B.reservedHTML(out));
  for (const w of [NEON.reservedTitle, NEON.reservedBody, ORDER_ID, '24주 주간 업데이트 포함', '59,000원', 'reader@example.com', '주문번호 복사']) assert.ok(screen.includes(w), w);
});

test('pg_live 포트원 v2: 서버 금액으로 결제창 → confirm → 영수증 · 다운로드 · 웹북 비밀번호', async () => {
  const B = await load('src/book.mjs');
  const fetchImpl = mockFetch({
    'POST /api/store/orders': () => [201, { version: 1, order: pendingOrder('portone-v2'), receiptToken: 'rt-1' }],
    [`POST /api/store/orders/${ORDER_ID}/confirm`]: () => [200, { version: 1, order: paidOrder, receiptToken: 'rt-1', accessCode: 'SYNK-ABCD-EFGH', entitled: false }],
  });
  const seen = [];
  const PortOne = { requestPayment: async (r) => { seen.push(r); return { paymentId: r.paymentId, transactionType: 'PAYMENT' }; } };
  const storage = memStorage();
  const client = B.createClient({ base: 'https://workspace.synk.im', fetchImpl });
  const out = await B.runCheckout(baseState({ method: 'kakaopay', email: 'buyer@example.com' }), { client, storage, pageUrl: 'https://synk.im/ai/book/', loadPortOne: async () => PortOne, loadToss: () => assert.fail('') });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].totalAmount, 39000, '금액은 서버 응답 값');
  assert.equal(seen[0].paymentId, ORDER_ID);
  assert.equal(seen[0].storeId, 'store-fixture');
  assert.deepEqual([seen[0].payMethod, seen[0].easyPay], ['EASY_PAY', { easyPayProvider: 'KAKAOPAY' }]);
  assert.equal(seen[0].redirectUrl, 'https://synk.im/ai/book/?rt=rt-1', '모바일 리다이렉트 복귀에도 영수증 열쇠를 싣는다');
  const confirm = fetchImpl.calls[1];
  assert.equal(confirm.url, `https://workspace.synk.im/api/store/orders/${ORDER_ID}/confirm`);
  assert.deepEqual(confirm.body, { receiptToken: 'rt-1', paymentId: ORDER_ID });
  assert.equal(out.kind, 'paid');
  assert.equal(out.accessCode, 'SYNK-ABCD-EFGH');
  assert.equal(storage.m.size, 0, '결제가 끝나면 임시 보관을 지운다');
  const html = B.paidHTML(out, { base: 'https://workspace.synk.im' });
  const screen = textOf(html);
  for (const w of [NEON.paidTitle, NEON.paidBody, 'SYNK-ABCD-EFGH', ORDER_ID, '39,000원', '35,455원', '3,545원', '카카오페이', '전자책 PDF 받기 (84쪽)', '바로 쓰는 AI 작업 폴더 11종 받기']) assert.ok(screen.includes(w), w);
  assert.ok(html.includes('href="https://synk.im/ai/manual/"'), '영수증에 독자 웹북 링크');
  assert.ok(html.includes('href="https://workspace.synk.im/api/store/downloads/pdf?token=p.sig"'));
});

test('pg_live 포트원: 결제창에서 취소하면 확인을 부르지 않고 완료도 없다', async () => {
  const B = await load('src/book.mjs');
  const fetchImpl = mockFetch({ 'POST /api/store/orders': () => [201, { version: 1, order: pendingOrder('portone-v2'), receiptToken: 'rt' }] });
  const PortOne = { requestPayment: async () => ({ code: 'FAILURE_TYPE_PG', message: '사용자가 결제를 취소했습니다' }) };
  const out = await B.runCheckout(baseState(), { client: B.createClient({ fetchImpl }), storage: memStorage(), pageUrl: 'https://synk.im/ai/book/', loadPortOne: async () => PortOne });
  assert.equal(out.kind, 'pg-failed');
  assert.equal(fetchImpl.calls.length, 1);
  assert.match(B.errorText(out.error), /결제가 끝나지 않았습니다/);
});

test('pg_live 토스: 결제창 리다이렉트 → 돌아오면(?orderId&paymentKey&amount) 자동 confirm', async () => {
  const B = await load('src/book.mjs');
  const fetchImpl = mockFetch({
    'POST /api/store/orders': () => [201, { version: 1, order: pendingOrder('toss'), receiptToken: 'rt-toss' }],
    [`POST /api/store/orders/${ORDER_ID}/confirm`]: () => [200, { version: 1, order: { ...paidOrder, paymentMethod: 'card' }, receiptToken: 'rt-toss', accessCode: 'SYNK-ABCD-EFGH' }],
  });
  const calls = [];
  const TossPayments = Object.assign((key) => ({ payment: (o) => ({ requestPayment: async (r) => { calls.push({ key, o, r }); } }) }), { ANONYMOUS: '@@ANONYMOUS' });
  const storage = memStorage();
  const client = B.createClient({ fetchImpl });
  const out = await B.runCheckout(baseState(), { client, storage, pageUrl: 'https://synk.im/ai/book/', loadToss: async () => TossPayments, loadPortOne: () => assert.fail('') });
  assert.equal(out.kind, 'redirect');
  assert.equal(calls[0].key, 'test_ck_fixture');
  assert.equal(calls[0].o.customerKey, '@@ANONYMOUS');
  assert.deepEqual(calls[0].r.amount, { currency: 'KRW', value: 39000 });
  assert.equal(calls[0].r.orderId, ORDER_ID);
  assert.equal(calls[0].r.successUrl, 'https://synk.im/ai/book/?pg=toss&rt=rt-toss');
  assert.equal(calls[0].r.failUrl, 'https://synk.im/ai/book/?pg=toss-fail');
  assert.equal(JSON.parse(storage.getItem(B.pendingKey(ORDER_ID))).receiptToken, 'rt-toss', '돌아와서 확인할 영수증 열쇠를 남긴다');
  const back = await B.resumeFromUrl(`?pg=toss&paymentType=NORMAL&orderId=${ORDER_ID}&paymentKey=pk_123&amount=39000`, { client, storage });
  assert.equal(back.kind, 'paid');
  assert.deepEqual(fetchImpl.calls.at(-1).body, { receiptToken: 'rt-toss', paymentKey: 'pk_123', amount: 39000 });
  const fail = await B.resumeFromUrl(`?pg=toss-fail&code=PAY_PROCESS_CANCELED&message=취소&orderId=${ORDER_ID}`, { client, storage });
  assert.equal(fail.kind, 'pg-failed');
});

test('서버 끊김: 네트워크 오류는 친절한 안내 + 다시 시도, 결제 완료를 지어내지 않는다', async () => {
  const B = await load('src/book.mjs');
  const { UI } = await load('src/copy.mjs');
  const fetchImpl = mockFetch({ 'POST *': () => 'NETWORK', 'GET *': () => 'NETWORK' });
  const client = B.createClient({ fetchImpl });
  await assert.rejects(() => B.runCheckout(baseState(), { client, storage: memStorage(), pageUrl: 'https://synk.im/ai/book/' }), (err) => err instanceof B.StoreError && err.kind === 'network' && err.retryable);
  assert.equal(B.errorText(new B.StoreError('network')), UI.errNetwork);
  await assert.rejects(() => client.catalog(), (err) => err.kind === 'network');
  // 확인 단계에서 끊겨도 paid가 아니라 confirm-failed
  const half = mockFetch({ 'POST /api/store/orders': () => [201, { version: 1, order: pendingOrder('portone-v2'), receiptToken: 'rt' }], [`POST /api/store/orders/${ORDER_ID}/confirm`]: () => 'NETWORK' });
  const out = await B.runCheckout(baseState(), { client: B.createClient({ fetchImpl: half }), storage: memStorage(), pageUrl: 'https://synk.im/ai/book/', loadPortOne: async () => ({ requestPayment: async (r) => ({ paymentId: r.paymentId }) }) });
  assert.equal(out.kind, 'confirm-failed');
  assert.equal(out.orderId, ORDER_ID);
});

test('서버 오류: 서버가 준 한국어 문구를 보이고, 이상한 응답은 완료로 치지 않는다', async () => {
  const B = await load('src/book.mjs');
  const { UI } = await load('src/copy.mjs');
  const fetchImpl = mockFetch({ 'POST /api/store/orders': () => [429, { error: { code: 'RATE_LIMITED', message: '요청이 많아요. 잠시 후 다시 시도해 주세요.', retryable: true } }] });
  await assert.rejects(() => B.runCheckout(baseState(), { client: B.createClient({ fetchImpl }), pageUrl: '' }), (err) => err.status === 429 && err.retryable && B.errorText(err) === '요청이 많아요. 잠시 후 다시 시도해 주세요.');
  const odd = mockFetch({ 'POST /api/store/orders': () => [201, { version: 1, order: { orderId: 'FAKE-1' } }] });
  await assert.rejects(() => B.runCheckout(baseState(), { client: B.createClient({ fetchImpl: odd }), pageUrl: '' }), (err) => err.kind === 'server');
  assert.equal(B.errorText(new B.StoreError('server', { message: 'INTERNAL' })), UI.errServer);
});

test('영수증 조회: ?orderId&token → GET 주문, 상태대로 예약 접수 · 구매 완료', async () => {
  const B = await load('src/book.mjs');
  let status = 'RESERVED';
  const fetchImpl = mockFetch({ [`GET /api/store/orders/${ORDER_ID}`]: ({ url }) => (url.searchParams.get('token') === 'tok' ? [200, { version: 1, order: status === 'PAID' ? paidOrder : reservedOrder }] : [404, { error: { code: 'NOT_FOUND' } }]) });
  const deps = { client: B.createClient({ base: 'https://workspace.synk.im', fetchImpl }), storage: memStorage() };
  assert.equal((await B.resumeFromUrl(`?orderId=${ORDER_ID}&token=tok`, deps)).kind, 'reserved');
  assert.equal(fetchImpl.calls[0].url, `https://workspace.synk.im/api/store/orders/${ORDER_ID}?token=tok`);
  status = 'PAID';
  const paid = await B.resumeFromUrl(`?orderId=${ORDER_ID}&token=tok`, deps);
  assert.equal(paid.kind, 'paid');
  assert.equal(paid.accessCode, 'SYNK-ABCD-EFGH');
  assert.equal((await B.resumeFromUrl(`?orderId=${ORDER_ID}&token=bad`, deps)).kind, 'receipt-failed');
  assert.equal((await B.resumeFromUrl('?orderId=<script>&token=x', deps)).kind, 'receipt-failed');
  assert.equal(await B.resumeFromUrl('?open=checkout', deps), null);
});

test('결과 화면은 서버 값을 이스케이프하고, 웹북 링크는 synk.im만 받는다', async () => {
  const B = await load('src/book.mjs');
  const html = B.paidHTML({ orderId: ORDER_ID, order: { ...paidOrder, planName: '<img src=x onerror=alert(1)>', webbookUrl: 'javascript:alert(1)', downloads: { pdf: '"><script>' } }, accessCode: '<b>x</b>', email: 'a@b.co' });
  assert.ok(!/<img src=x|<script>|<b>x<\/b>|javascript:/.test(html));
  assert.ok(html.includes('href="https://synk.im/ai/manual/"'));
});

/* =================== 교차 검수(ai-book-checkout-20261207) 14건 회귀 =================== */
const blockedStorage = () => ({ getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => { throw new Error('blocked'); } });
const srcBook = () => fs.readFileSync(path.join(HERE, 'src/book.mjs'), 'utf8');

test('GB5: Referer는 no-referrer, 바깥 링크는 noopener noreferrer, 영수증 열쇠는 탭 저장소', async () => {
  const { html } = build();
  const B = await load('src/book.mjs');
  assert.ok(html.includes('<meta name="referrer" content="no-referrer">'));
  assert.ok(!html.includes('strict-origin-when-cross-origin'));
  assert.ok(html.includes('rel="noopener noreferrer"'));
  const paid = B.paidHTML({ orderId: ORDER_ID, order: paidOrder, accessCode: 'X' });
  assert.equal((paid.match(/rel="noopener noreferrer"/g) || []).length, 3, '영수증의 내려받기 · 웹북 링크 모두 noreferrer');
  assert.equal(B.stripSensitive(`?orderId=${ORDER_ID}&token=tok&rt=r&paymentKey=pk&api=x`), `?orderId=${ORDER_ID}&api=x`);
  assert.equal(B.stripSensitive('?rt=r', ['rt']), '');
  const s = memStorage();
  assert.equal(B.rememberReceipt(s, ORDER_ID, 'tok'), true);
  assert.equal(B.recallReceipt(s, ORDER_ID), 'tok');
  // 주소에 열쇠 없이 ?orderId만 남아도 탭 저장소의 열쇠로 영수증을 다시 그린다
  const fetchImpl = mockFetch({ [`GET /api/store/orders/${ORDER_ID}`]: ({ url }) => (url.searchParams.get('token') === 'tok' ? [200, { order: reservedOrder }] : [404, {}]) });
  assert.equal((await B.resumeFromUrl(`?orderId=${ORDER_ID}`, { client: B.createClient({ fetchImpl }), storage: s })).kind, 'reserved');
  assert.equal(B.rememberReceipt(blockedStorage(), ORDER_ID, 'tok'), false, '막힌 저장소면 false(화면이 주소에 열쇠를 남긴다)');
});

test('B1 / GB3: remember는 쓰기 성공 여부를 돌려주고, 저장소가 막혀도 복귀 주소의 rt로 확인한다', async () => {
  const B = await load('src/book.mjs');
  assert.equal(B.remember(memStorage(), ORDER_ID, { receiptToken: 'x' }), true);
  assert.equal(B.remember(blockedStorage(), ORDER_ID, { receiptToken: 'x' }), false);
  assert.equal(B.remember(null, ORDER_ID, {}), false);
  const fetchImpl = mockFetch({
    'POST /api/store/orders': () => [201, { order: pendingOrder('toss'), receiptToken: 'rt-toss' }],
    [`POST /api/store/orders/${ORDER_ID}/confirm`]: () => [200, { order: paidOrder, receiptToken: 'rt-toss', accessCode: 'C' }],
  });
  const reqs = [];
  const TossPayments = Object.assign(() => ({ payment: () => ({ requestPayment: async (r) => { reqs.push(r); } }) }), { ANONYMOUS: 'A' });
  const client = B.createClient({ fetchImpl });
  const out = await B.runCheckout(baseState(), { client, storage: blockedStorage(), pageUrl: 'https://synk.im/ai/book/', loadToss: async () => TossPayments });
  assert.deepEqual([out.kind, out.stored], ['redirect', false]);
  assert.equal(new URL(reqs[0].successUrl).searchParams.get('rt'), 'rt-toss');
  // 다른 탭(저장소 빈 채)으로 돌아와도 rt로 확인
  const back = await B.resumeFromUrl(`?pg=toss&rt=rt-toss&orderId=${ORDER_ID}&paymentKey=pk&amount=39000`, { client, storage: memStorage() });
  assert.equal(back.kind, 'paid');
  assert.deepEqual(fetchImpl.calls.at(-1).body, { receiptToken: 'rt-toss', paymentKey: 'pk', amount: 39000 });
  // 포트원 모바일 리다이렉트 ?rt&paymentId
  const portone = await B.resumeFromUrl(`?rt=rt-toss&paymentId=${ORDER_ID}`, { client, storage: memStorage() });
  assert.equal(portone.kind, 'paid');
  assert.deepEqual(fetchImpl.calls.at(-1).body, { receiptToken: 'rt-toss', paymentId: ORDER_ID });
  assert.match(srcBook(), /scrubUrl\(\['rt'\]\);\s*open\(\);/, '도착 즉시 주소창에서 rt를 지운다');
});

test('B2 / GB2: 확인만 실패하면 확인 대기를 저장해 새로 고쳐도 「결제 확인 다시 시도」로 이어진다', async () => {
  const B = await load('src/book.mjs');
  const { UI } = await load('src/copy.mjs');
  assert.equal(UI.retryConfirm, '결제 확인 다시 시도');
  let up = false;
  const fetchImpl = mockFetch({
    'POST /api/store/orders': () => [201, { order: pendingOrder('portone-v2'), receiptToken: 'rt-1' }],
    [`POST /api/store/orders/${ORDER_ID}/confirm`]: () => (up ? [200, { order: paidOrder, receiptToken: 'rt-1', accessCode: 'C' }] : 'NETWORK'),
  });
  const storage = memStorage();
  let pg = 0;
  const deps = { client: B.createClient({ fetchImpl }), storage, pageUrl: 'https://synk.im/ai/book/', loadPortOne: async () => ({ requestPayment: async (r) => { pg++; return { paymentId: r.paymentId }; } }) };
  const out = await B.runCheckout(baseState({ method: 'kakaopay' }), deps);
  assert.equal(out.kind, 'confirm-failed');
  assert.equal(out.saved, true);
  const p = B.loadPendingConfirm(storage);
  assert.deepEqual([p.orderId, p.receiptToken, p.paymentId, p.paymentKey, p.amount], [ORDER_ID, 'rt-1', ORDER_ID, '', null]);
  assert.deepEqual(B.confirmBodyOf(p), { receiptToken: 'rt-1', paymentId: ORDER_ID });
  assert.deepEqual(B.confirmBodyOf({ receiptToken: 't', paymentKey: 'pk', amount: 39000 }), { receiptToken: 't', paymentKey: 'pk', amount: 39000 });
  assert.equal((await B.retryPendingConfirm(deps, p)).kind, 'confirm-failed', '다시 시도도 실패하면 여전히 대기');
  assert.ok(B.loadPendingConfirm(storage));
  up = true;
  const paid = await B.retryPendingConfirm(deps, B.loadPendingConfirm(storage));
  assert.equal(paid.kind, 'paid');
  assert.equal(B.loadPendingConfirm(storage), null, '확인되면 대기를 지운다');
  assert.equal(pg, 1, '확인 재시도는 결제창을 다시 열지 않는다');
  assert.equal(fetchImpl.calls.filter((c) => c.url.endsWith('/api/store/orders')).length, 1, '주문도 다시 만들지 않는다');
  storage.setItem(B.CONFIRM_KEY, JSON.stringify({ orderId: '<x>', receiptToken: 't', paymentId: 'p' }));
  assert.equal(B.loadPendingConfirm(storage), null, '깨진 보관값은 받지 않는다');
  // 화면 계약: 잠금 중엔 결제 단추 · 입력이 막히고 제출이 되지 않으며, 열 때 보관된 대기를 복원한다
  const src = srcBook();
  assert.match(src, /payBtn\.disabled = busy \|\| !catalogReady \|\| Boolean\(locked\)/);
  assert.match(src, /if \(busy \|\| !catalogReady \|\| locked\) return;/);
  assert.match(src, /emailIn\.disabled = on; proofIn\.disabled = on; agreeIn\.disabled = on;/);
  assert.match(src, /else if \(pendingConfirm\) \{[\s\S]*?lockForm\(pendingConfirm\);[\s\S]*?retryPendingConfirm\(deps, pendingConfirm\)/);
});

test('GB1: 서버 금액 · 방식이 화면과 다르면 결제창을 열지 않고 changed를 돌려준다', async () => {
  const B = await load('src/book.mjs');
  const { UI } = await load('src/copy.mjs');
  assert.equal(UI.priceChecking, '가격 확인 중…');
  assert.equal(UI.errChanged, '가격 또는 결제 방식이 변경되어 화면을 최신화했습니다. 확인 후 다시 눌러 주세요.');
  const order = { ...pendingOrder('portone-v2'), amount: 41000, payment: { ...pendingOrder('portone-v2').payment, amount: 41000 } };
  const fetchImpl = mockFetch({ 'POST /api/store/orders': () => [201, { order, receiptToken: 'rt' }] });
  const deps = { client: B.createClient({ fetchImpl }), storage: memStorage(), pageUrl: 'https://synk.im/ai/book/', loadPortOne: () => assert.fail('결제창을 열면 안 된다') };
  const out = await B.runCheckout(baseState({ expect: { amount: 39000, mode: 'pg_live' } }), deps);
  assert.deepEqual([out.kind, out.amount, out.mode, out.productId], ['changed', 41000, 'pg_live', 'ai-manual-12w']);
  const modeOut = await B.runCheckout(baseState({ expect: { amount: 41000, mode: 'preorder_ready' } }), deps);
  assert.deepEqual([modeOut.kind, modeOut.mode], ['changed', 'pg_live']);
  const ok = await B.runCheckout(baseState({ expect: { amount: 41000, mode: 'pg_live' } }), { ...deps, loadPortOne: async () => ({ requestPayment: async () => ({ code: 'X' }) }) });
  assert.equal(ok.kind, 'pg-failed', '같으면 그대로 결제창');
  const src = srcBook();
  assert.match(src, /catalogReady \? payLabel\(p\.price, mode\) : UI\.priceChecking/);
  assert.match(src, /\.finally\(\(\) => \{\s*catalogReady = true;/);
});

test('GB4: 토스 취소(?pg=toss-fail&code=PAY_PROCESS_CANCELED, orderId 없음)도 시트를 열고 취소 안내', async () => {
  const B = await load('src/book.mjs');
  const { UI } = await load('src/copy.mjs');
  const q = '?pg=toss-fail&code=PAY_PROCESS_CANCELED&message=%EC%B7%A8%EC%86%8C';
  assert.equal(B.isResumeQuery(q), true);
  assert.equal(B.isResumeQuery('?code=X'), true);
  assert.equal(B.isResumeQuery('?open=checkout'), false);
  const out = await B.resumeFromUrl(q, { client: B.createClient({ fetchImpl: mockFetch({}) }), storage: memStorage() });
  assert.deepEqual([out.kind, out.orderId], ['pg-failed', '']);
  assert.equal(B.errorText(out.error), UI.errPgCanceled);
});

test('B3: 리다이렉트 결제 실패로 돌아오면 저장해 둔 선택값(구성 · 수단 · 이메일 · 증빙)을 돌려준다', async () => {
  const B = await load('src/book.mjs');
  const storage = memStorage();
  const fetchImpl = mockFetch({ 'POST /api/store/orders': () => [201, { order: { ...pendingOrder('toss'), productId: 'ai-manual-24w' }, receiptToken: 'rt' }] });
  const TossPayments = Object.assign(() => ({ payment: () => ({ requestPayment: async () => {} }) }), { ANONYMOUS: 'A' });
  await B.runCheckout(baseState({ productId: 'ai-manual-24w', method: 'naverpay', proof: 'biz', proofNo: '123-45-67890', email: 'keep@example.com' }), { client: B.createClient({ fetchImpl }), storage, pageUrl: 'https://synk.im/ai/book/', loadToss: async () => TossPayments });
  const out = await B.resumeFromUrl(`?pg=toss-fail&code=REJECT_CARD_COMPANY&orderId=${ORDER_ID}`, { client: B.createClient({ fetchImpl }), storage });
  assert.equal(out.kind, 'pg-failed');
  assert.deepEqual(out.form, { productId: 'ai-manual-24w', paymentMethod: 'naverpay', email: 'keep@example.com', receiptType: 'biz', receiptNumber: '123-45-67890' });
  assert.ok(!('receiptToken' in out.form), '선택값에 영수증 열쇠를 섞지 않는다');
  assert.match(srcBook(), /restoreForm\(out\.form\);\s*showAlert\(errorText\(out\.error\), \(\) => emailIn\.focus\(\)\);/, '되살린 뒤 다시 시도는 빈 폼 제출이 아니라 이메일 칸 초점');
});

test('B4: 결제 · 확인 중(busy)에는 닫기 · 배경 · Esc로 시트가 닫히지 않는다', () => {
  assert.match(srcBook(), /function close\(\) \{[\s\S]*?if \(html\.dataset\.sheet !== '1' \|\| busy\) return;/);
});

test('B5: 내려받기 주소 — https · 같은 출처 http · 상대 경로는 그대로, 다른 출처 http는 버린다', async () => {
  const B = await load('src/book.mjs');
  assert.equal(B.downloadHref('http://127.0.0.1:8787', 'pdf', 'http://127.0.0.1:8787/api/store/downloads/pdf?token=a'), 'http://127.0.0.1:8787/api/store/downloads/pdf?token=a');
  assert.equal(B.downloadHref('http://127.0.0.1:8787', 'pdf', 'http://evil.example/x'), null);
  assert.equal(B.downloadHref('https://workspace.synk.im', 'kit', '/api/store/downloads/kit?token=b'), 'https://workspace.synk.im/api/store/downloads/kit?token=b');
  assert.equal(B.downloadHref('http://127.0.0.1:8787', 'kit', '/api/store/downloads/kit?token=b'), 'http://127.0.0.1:8787/api/store/downloads/kit?token=b');
  assert.equal(B.downloadHref('https://workspace.synk.im', 'kit', 'https://cdn.synk.im/k.zip'), 'https://cdn.synk.im/k.zip');
  assert.equal(B.downloadHref('https://workspace.synk.im', 'kit', 'k.sig'), 'https://workspace.synk.im/api/store/downloads/kit?token=k.sig');
  assert.ok(B.downloadHref('https://workspace.synk.im', 'pdf', '//evil.example/x').startsWith('https://workspace.synk.im/api/store/downloads/pdf?token='), '//로 시작하면 상대 경로로 치지 않는다');
});

test('B6 / GB9: 주문을 만든 뒤 PG SDK 적재 · 초기화가 실패하면 「주문은 접수되었으나 결제창을 열지 못했습니다」', async () => {
  const B = await load('src/book.mjs');
  const { UI } = await load('src/copy.mjs');
  assert.equal(UI.errPgInit, '주문은 접수되었으나 결제창을 열지 못했습니다. 잠시 후 다시 시도해 주세요.');
  const mk = (provider) => mockFetch({ 'POST /api/store/orders': () => [201, { order: pendingOrder(provider), receiptToken: 'rt' }] });
  const a = await B.runCheckout(baseState(), { client: B.createClient({ fetchImpl: mk('portone-v2') }), storage: memStorage(), pageUrl: 'https://synk.im/ai/book/', loadPortOne: async () => { throw new B.StoreError('network'); } });
  assert.equal(a.kind, 'pg-failed');
  assert.equal(B.errorText(a.error), UI.errPgInit);
  assert.ok(!B.errorText(a.error).includes('아직 일어나지 않았습니다'));
  const b = await B.runCheckout(baseState(), { client: B.createClient({ fetchImpl: mk('toss') }), storage: memStorage(), pageUrl: 'https://synk.im/ai/book/', loadToss: async () => () => { throw new Error('bad key'); } });
  assert.equal(B.errorText(b.error), UI.errPgInit);
});

test('GB6: 토스 카드 · 간편결제 모두 표준 결제창(flowMode DEFAULT)', async () => {
  const B = await load('src/book.mjs');
  const pay = pendingOrder('toss').payment;
  for (const method of ['card', 'tosspay', 'kakaopay', 'naverpay']) {
    const r = B.tossRequest(pay, { method, email: 'a@b.co', successUrl: 's', failUrl: 'f' });
    assert.equal(r.method, 'CARD');
    assert.equal(r.card.flowMode, 'DEFAULT', method);
  }
  assert.equal(B.tossRequest(pay, { method: 'transfer' }).method, 'TRANSFER');
  assert.ok(!srcBook().includes("flowMode: 'DIRECT'"));
});

test('GB7: 영수증 조회가 네트워크로 실패하면 retryable — 주소를 두고 「다시 불러오기」', async () => {
  const B = await load('src/book.mjs');
  const { UI } = await load('src/copy.mjs');
  assert.equal(UI.reload, '다시 불러오기');
  const net = await B.resumeFromUrl(`?orderId=${ORDER_ID}&token=tok`, { client: B.createClient({ fetchImpl: mockFetch({ 'GET *': () => 'NETWORK' }) }), storage: memStorage() });
  assert.deepEqual([net.kind, net.retryable], ['receipt-failed', true]);
  const nf = await B.resumeFromUrl(`?orderId=${ORDER_ID}&token=bad`, { client: B.createClient({ fetchImpl: mockFetch({ 'GET *': () => [404, { error: { code: 'NOT_FOUND' } }] }) }), storage: memStorage() });
  assert.deepEqual([nf.kind, nf.retryable], ['receipt-failed', false], '없는 주문은 다시 불러오기를 보이지 않는다');
  assert.match(srcBook(), /if \(out\.retryable\) \{[\s\S]*?showAlert\(UI\.errReceiptNet, reload, UI\.reload\);\s*return;/);
});

test('GB8: 결제 완료 영수증에도 「처음으로」 단추', async () => {
  const B = await load('src/book.mjs');
  const html = B.paidHTML({ orderId: ORDER_ID, order: paidOrder, accessCode: 'C' });
  assert.match(html, /<button type="button" class="rc-back" data-qa="back">처음으로<\/button>/);
});

test('GB10: 이메일은 100자까지(토스 customerEmail 한도)', async () => {
  const B = await load('src/book.mjs');
  const make = (n) => { const tail = '@example.com'; const local = 'a'.repeat(40); return local + '@' + 'b'.repeat(n - local.length - tail.length - 1) + '.example.com'; };
  assert.equal(make(100).length, 100);
  assert.equal(B.validEmail(make(100)), true);
  assert.equal(B.validEmail(make(101)), false);
});

test('GB11: 로컬 ?api= 시험 서버 쿼리는 PG 복귀 주소에도 이어 간다(공개 주소에선 버린다)', async () => {
  const B = await load('src/book.mjs');
  const local = B.returnUrl('http://127.0.0.1:5173/ai/book/', { search: '?api=http://127.0.0.1:8787', hostname: '127.0.0.1' });
  assert.equal(new URL(local).searchParams.get('api'), 'http://127.0.0.1:8787');
  assert.equal(B.returnUrl('https://synk.im/ai/book/', { search: '?api=https://evil.example', hostname: 'synk.im' }), 'https://synk.im/ai/book/');
  const reqs = [];
  const fetchImpl = mockFetch({ 'POST /api/store/orders': () => [201, { order: pendingOrder('toss'), receiptToken: 'rt' }] });
  const TossPayments = Object.assign(() => ({ payment: () => ({ requestPayment: async (r) => { reqs.push(r); } }) }), { ANONYMOUS: 'A' });
  await B.runCheckout(baseState(), { client: B.createClient({ fetchImpl }), storage: memStorage(), pageUrl: local, loadToss: async () => TossPayments });
  for (const u of [reqs[0].successUrl, reqs[0].failUrl]) assert.equal(new URL(u).searchParams.get('api'), 'http://127.0.0.1:8787', u);
  assert.equal(new URL(reqs[0].successUrl).searchParams.get('pg'), 'toss');
  assert.equal(new URL(reqs[0].failUrl).searchParams.get('pg'), 'toss-fail');
  const po = [];
  const f2 = mockFetch({ 'POST /api/store/orders': () => [201, { order: pendingOrder('portone-v2'), receiptToken: 'rt' }] });
  await B.runCheckout(baseState(), { client: B.createClient({ fetchImpl: f2 }), storage: memStorage(), pageUrl: local, loadPortOne: async () => ({ requestPayment: async (r) => { po.push(r); return { code: 'X' }; } }) });
  assert.equal(new URL(po[0].redirectUrl).searchParams.get('api'), 'http://127.0.0.1:8787');
  assert.match(srcBook(), /const pageUrl = returnUrl\(location\.origin \+ location\.pathname, loc\);/, '화면도 같은 복귀 주소를 쓴다');
});
