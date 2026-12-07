import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { COPY, CARDS, LANGS, LANG_BUTTONS, pickLang, withLang, reserveHref, lobbySearch } from '../copy.mjs';
import { cardLinks } from '../app.mjs';
import { createHubServer, resolveRequestPath, DEFAULT_PORT } from '../server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// The device voice words are assembled so this file never contains them.
const DEVICE_VOICE = new RegExp(['speech', 'Synthesis'].join('') + '|' + ['Speech', 'Synthesis', 'Utterance'].join(''), 'i');
const BANNED = ['·', '—', '추천', '적합', '합격', '검증', '보장', '점수', '등급', 'WebXR', 'Three.js', 'Whisper', 'WASM'];

function allLiterals(src) {
  const re = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
  return src.match(re) || [];
}

function keyShape(obj, prefix = '') {
  return Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' ? keyShape(v, `${prefix}${k}.`) : [`${prefix}${k}`])).sort();
}

function strings(obj) {
  return Object.values(obj).flatMap((v) => (v && typeof v === 'object' ? strings(v) : [v]));
}

test('네 언어(ko, mn, en, vi)가 같은 키를 갖고 빈 문구가 없다', () => {
  assert.deepEqual(LANGS, ['ko', 'mn', 'en', 'vi']);
  assert.deepEqual(Object.keys(COPY), LANGS);
  assert.deepEqual(LANG_BUTTONS.map((b) => b.label), ['KO', 'MN', 'EN', 'VI']);
  const base = keyShape(COPY.ko);
  for (const lang of LANGS) {
    assert.deepEqual(keyShape(COPY[lang]), base, `${lang} 키 모양`);
    for (const s of strings(COPY[lang])) assert.ok(typeof s === 'string' && s.trim().length > 0, `${lang} 빈 문구`);
    assert.deepEqual(Object.keys(COPY[lang].cards), CARDS.map((c) => c.id));
  }
});

test('한국어 확정 문구가 그대로 있다', () => {
  const ko = COPY.ko;
  assert.equal(ko.title, 'SYNK PATH | 한국 일터 실사 VR');
  assert.equal(ko.tag, 'SYNK PATH 실전 일터 체험');
  assert.equal(ko.h1, '한국 일터의 첫 출근을 미리 겪어 보세요');
  assert.equal(ko.lead, '읽고 고르는 설문이 아니라 실제 사람이 연기한 손님, 바이어, 환자를 마주 보고 한국어로 직접 말하며 응대하는 실사 VR 체험입니다. 상단에서 모국어를 고르면 힌트 자막과 함께 체험할 수 있습니다.');
  assert.deepEqual(ko.cards.hotel, { badge: '관광 서비스', title: '호텔 프런트', place: '서울 5성급 호텔 로비', desc: '화상회의 앞둔 출장객, 객실 항의 손님, 세심한 단골까지 세 분의 체크인을 직접 말로 응대합니다.', cta: '호텔 프런트 체험하기' });
  assert.deepEqual(ko.cards.trade, { badge: '해외영업과 무역', title: '해외영업과 무역', place: '서울 강남 수출 회사', desc: '선적 마감 서류 오타 차단, 납품 누락 바이어 클레임 사과, 단골 바이어 조건 확정을 실전처럼 처리합니다.', cta: '해외영업 체험하기' });
  assert.deepEqual(ko.cards.medical, { badge: '국제진료실', title: '의료 코디네이터', place: '서울 강남 국제진료실', desc: '시술 전 알레르기 차트 대조, 대기 지연 환자 진정과 우선 진료 연결, 재방문 처방 안내까지 직접 응대합니다.', cta: '의료 코디네이터 체험하기' });
  assert.deepEqual(ko.cards.care, { badge: '돌봄 면접', title: '요양보호사 지원 면접', place: '요양기관 면접실', desc: '면접관 세 분 앞에서 지원 동기와 돌봄 상황 질문에 한국어로 직접 답해 보는 실사 면접 연습입니다.', cta: '면접 연습 열기' });
  assert.equal(ko.bannerTitle, '2027년 2월 정식 출시를 가장 먼저 받아 보세요');
  assert.equal(ko.bannerDesc, '한국 유학 준비부터 실사 VR 일터 체험과 취업 연계까지, 이메일 한 줄로 출시 알림을 받으실 수 있습니다.');
  assert.equal(ko.bannerCta, '2027년 2월 출시 사전예약');
  assert.equal(COPY.en.bannerCta, 'Pre-register for Feb 2027');
  assert.equal(COPY.mn.bannerCta, '2027 оны 2 сарын нээлтэд бүртгүүлэх');
  assert.equal(COPY.vi.bannerCta, 'Đăng ký trước ra mắt 02/2027');
  const html = read('index.html');
  for (const s of [ko.h1, ko.lead, ko.bannerTitle, ko.bannerCta, ...Object.values(ko.cards).flatMap((c) => Object.values(c))]) {
    assert.ok(html.includes(s), `HTML 기본 한국어: ${s}`);
  }
});

test('화면 글 어디에도 가운뎃점, 줄표, 금지 낱말, 내부 기술 용어, 기기 음성이 없다', () => {
  const blobs = {
    'copy.mjs': allLiterals(read('copy.mjs')).join('\n'),
    'app.mjs': allLiterals(read('app.mjs')).join('\n'),
    'index.html': read('index.html'),
    'README.md': read('README.md'),
    'style.css content': (read('style.css').match(/content:\s*(?:'[^']*'|"[^"]*")/g) || []).join('\n'),
    COPY: JSON.stringify(COPY)
  };
  for (const [name, blob] of Object.entries(blobs)) {
    for (const bad of BANNED) assert.equal(blob.includes(bad), false, `${name}: ${bad}`);
  }
  for (const rel of ['index.html', 'app.mjs', 'copy.mjs', 'server.mjs', 'style.css', 'README.md']) {
    assert.equal(DEVICE_VOICE.test(read(rel)), false, `기기 음성: ${rel}`);
  }
});

test('네 카드가 정해진 주소로 이어지고 그림 자리가 있다', () => {
  assert.deepEqual(CARDS.map((c) => [c.id, c.href]), [
    ['hotel', '/path/workday/'],
    ['trade', '/path/trade/'],
    ['medical', '/path/medical/'],
    ['care', '/path/interview/film/rehearsal.html']
  ]);
  const html = read('index.html');
  for (const c of CARDS) {
    assert.match(html, new RegExp(`<a class="card-cta" href="${c.href.replace(/[.]/g, '\\.')}" data-card-link="${c.id}"`), `${c.id} 링크`);
    assert.match(html, new RegExp(`<article class="hub-card" data-card="${c.id}">`));
  }
  for (const id of ['hotel', 'trade', 'medical', 'care']) {
    const cardEntry = CARDS.find((c) => c.id === id);
    assert.equal(cardEntry.img, `assets/cards/${id}.webp`, `${id} CARDS.img`);
    assert.match(html, new RegExp(`<img src="assets/cards/${id}\\.webp" alt=""`), `${id} 그림`);
    assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'cards', `${id}.webp`)), `${id}.webp`);
  }
  assert.match(html, /<section id="hub-grid" class="hub-grid" aria-label="일터 체험 목록">/, '중복되지 않는 랜드마크 이름');
  const css = read('style.css');
  for (const id of ['hotel', 'trade', 'medical', 'care']) {
    assert.ok(css.includes(id === 'hotel' ? '.card-media {' : `.card-media-${id} {`), `${id} 그라데이션 바탕`);
  }
  assert.match(css, /\.card-media img\.is-missing \{ visibility: hidden; \}/);
  for (const rel of ['assets/fonts/SUIT.woff2', 'assets/fonts/InterTight.woff2']) assert.ok(fs.existsSync(path.join(ROOT, rel)), rel);
  assert.match(html, /<a id="btn-reserve" class="banner-cta" href="\/reserve\/path\/\?from=path-vr-hub&amp;lang=ko"/);
});

test('?lang= 전파: 한국어는 깨끗한 주소, 다른 언어는 카드와 사전예약에 붙는다', () => {
  assert.equal(pickLang('MN'), 'mn');
  assert.equal(pickLang('fr'), 'ko');
  assert.equal(pickLang(null), 'ko');
  assert.equal(withLang('/path/trade/', 'ko'), '/path/trade/');
  assert.equal(withLang('/path/trade/', 'vi'), '/path/trade/?lang=vi');
  assert.equal(withLang('/a/?x=1', 'en'), '/a/?x=1&lang=en');
  assert.deepEqual(cardLinks('ko'), {
    hotel: '/path/workday/',
    trade: '/path/trade/',
    medical: '/path/medical/',
    care: '/path/interview/film/rehearsal.html'
  });
  assert.deepEqual(cardLinks('mn'), {
    hotel: '/path/workday/?lang=mn',
    trade: '/path/trade/?lang=mn',
    medical: '/path/medical/?lang=mn',
    care: '/path/interview/film/rehearsal.html?lang=mn'
  });
  for (const lang of LANGS) assert.equal(reserveHref(lang), `/reserve/path/?from=path-vr-hub&lang=${lang}`);
  assert.equal(reserveHref('xx'), '/reserve/path/?from=path-vr-hub&lang=ko');
  assert.equal(lobbySearch('', 'en'), '?lang=en');
  assert.equal(lobbySearch('?lang=en&utm=a', 'ko'), '?utm=a');
  assert.equal(lobbySearch('?lang=vi', 'mn'), '?lang=mn');
  const app = read('app.mjs');
  assert.match(app, /history\.replaceState\(/);
  assert.match(app, /setAttribute\('aria-pressed'/);
});

test('언어 선택기, CSP, 방문 집계 제외, 인라인 스크립트와 스타일 없음', () => {
  const html = read('index.html');
  assert.match(html, /<div id="lang-switch" class="lang-switch" role="group" aria-label="언어 선택">/);
  for (const { lang, label } of LANG_BUTTONS) {
    assert.match(html, new RegExp(`data-lang="${lang}" aria-pressed="${lang === 'ko' ? 'true' : 'false'}"[^>]*>${label}</button>`));
  }
  assert.match(html, /<meta http-equiv="Content-Security-Policy" content="[^"]*script-src 'self'/);
  assert.match(html, /<meta name="synk-visit-scope" content="excluded"/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, '인라인 스크립트 없음');
  assert.doesNotMatch(html, /<style\b/, '인라인 스타일 블록 없음');
  assert.doesNotMatch(html, /\sstyle="/, '인라인 style 속성 없음');
  assert.doesNotMatch(html, /\son[a-z]+="/, '인라인 이벤트 없음');
  assert.match(html, /<script type="module" src="app\.mjs"><\/script>/);
});

test('레이아웃: 넓은 화면 2열, 좁은 화면 1열, 가로 넘침 막기, 움직임 줄이기, 글자 대비 4.5:1', () => {
  const css = read('style.css');
  assert.match(css, /\.hub-grid \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 760px\) \{[\s\S]*\.hub-grid \{ grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /body \{[^}]*overflow-x: hidden/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /#110e0b/);
  assert.match(css, /#e8c680/);
  const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [fg, bg, what] of [
    ['#f6efe2', '#110e0b', '본문'],
    ['#d9cdb8', '#1b1612', '카드 설명'],
    ['#bdb2a0', '#1b1612', '카드 장소'],
    ['#e8c680', '#1b1612', '배지'],
    ['#1a140c', '#e8c680', '버튼'],
    ['#d9cdb8', '#2a2016', '배너 설명'],
    ['#bdb2a0', '#110e0b', '고지']
  ]) assert.ok(ratio(fg, bg) >= 4.5, `${what} 대비 ${ratio(fg, bg).toFixed(2)}`);
});

function request(port, urlPath, { method = 'GET' } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: urlPath, method }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('서버: 기본 포트 4299, 정적 파일 200, 경로 이탈 403', async () => {
  assert.equal(DEFAULT_PORT, 4299);
  assert.ok(resolveRequestPath('/../secret').forbidden);
  assert.ok(resolveRequestPath('/%2e%2e/secret').forbidden);
  assert.ok(resolveRequestPath('/assets/..%2f..%2fpackage.json').forbidden);
  const server = await createHubServer(0);
  const { port } = server.address();
  try {
    const home = await request(port, '/');
    assert.equal(home.status, 200);
    assert.match(home.headers['content-type'], /text\/html/);
    assert.match(home.body.toString('utf8'), /SYNK PATH/);
    const withQuery = await request(port, '/?lang=mn');
    assert.equal(withQuery.status, 200);
    for (const [p, type] of [['/app.mjs', /javascript/], ['/copy.mjs', /javascript/], ['/style.css', /text\/css/], ['/assets/cards/hotel.webp', /image\/webp/], ['/assets/fonts/SUIT.woff2', /font\/woff2/]]) {
      const r = await request(port, p);
      assert.equal(r.status, 200, p);
      assert.match(r.headers['content-type'], type, p);
    }
    const head = await request(port, '/index.html', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.body.length, 0);
    assert.equal((await request(port, '/%2e%2e/%2e%2e/package.json')).status, 403);
    assert.equal((await request(port, '/assets/..%2F..%2Fserver.mjs')).status, 403);
    assert.equal((await request(port, '/nope.html')).status, 404);
    assert.equal((await request(port, '/tests/vr_hub.test.mjs')).status, 404);
    assert.equal((await request(port, '/', { method: 'POST' })).status, 405);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
