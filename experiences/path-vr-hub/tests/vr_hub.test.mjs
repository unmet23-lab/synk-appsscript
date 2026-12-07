import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { COPY, CARDS, LANGS, LANG_BUTTONS, pickLang, withLang, reserveHref, lobbySearch } from '../copy.mjs';
import { cardLinks } from '../app.mjs';
import {
  STAMP_STORAGE_KEY,
  PASSPORT_W,
  PASSPORT_H,
  readStamps,
  writeStamp,
  passportSummary,
  passportCountText,
  passportSubtitle,
  buildPassportCardModel,
  renderPassportCardCanvas,
  downloadPassportCard
} from '../passport_card.mjs';
import { createHubServer, resolveRequestPath, DEFAULT_PORT } from '../server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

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

test('한국어 확정 문구(5카드 + 완주 여권)가 그대로 있다', () => {
  const ko = COPY.ko;
  assert.equal(ko.title, 'SYNK PATH | 한국 일터 실사 VR');
  assert.equal(ko.tag, 'SYNK PATH 실전 일터 체험');
  assert.equal(ko.h1, '한국 일터의 첫 출근을 미리 겪어 보세요');
  assert.deepEqual(ko.cards.kbeauty, {
    badge: '뷰티 플래그십',
    title: 'K-뷰티 어드바이저',
    place: '서울 성수 플래그십 스토어',
    desc: '민감성 피부 성분 대조, 면세 영수증과 사은품 누락 항의 수습, 단골 선물 세트 주문까지 직접 응대합니다.',
    cta: 'K-뷰티 어드바이저 체험하기'
  });
  assert.equal(ko.passport.title, '내 한국 일터 체험 여권');
  assert.equal(ko.passport.saveBtn, '내 일터 여권 카드 저장');
  const html = read('index.html');
  for (const s of [ko.h1, ko.lead, ko.passport.title, ko.passport.saveBtn, ko.bannerTitle, ko.bannerCta, ...Object.values(ko.cards).flatMap((c) => Object.values(c))]) {
    assert.ok(html.includes(s), `HTML 기본 한국어: ${s}`);
  }
});

test('화면 글 어디에도 가운뎃점, 줄표, 금지 낱말, 내부 기술 용어, 기기 음성이 없다', () => {
  const blobs = {
    'copy.mjs': allLiterals(read('copy.mjs')).join('\n'),
    'app.mjs': allLiterals(read('app.mjs')).join('\n'),
    'passport_card.mjs': read('passport_card.mjs'),
    'index.html': read('index.html'),
    'README.md': read('README.md'),
    'style.css content': (read('style.css').match(/content:\s*(?:'[^']*'|"[^"]*")/g) || []).join('\n'),
    COPY: JSON.stringify(COPY)
  };
  for (const [name, blob] of Object.entries(blobs)) {
    for (const bad of BANNED) assert.equal(blob.includes(bad), false, `${name}: ${bad}`);
  }
  for (const rel of ['index.html', 'app.mjs', 'copy.mjs', 'passport_card.mjs', 'server.mjs', 'style.css', 'README.md']) {
    assert.equal(DEVICE_VOICE.test(read(rel)), false, `기기 음성: ${rel}`);
  }
});

test('다섯 카드가 정해진 주소로 이어지고 그림, OG 자산이 있다', () => {
  assert.deepEqual(CARDS.map((c) => [c.id, c.href]), [
    ['hotel', '/path/workday/'],
    ['trade', '/path/trade/'],
    ['medical', '/path/medical/'],
    ['kbeauty', '/path/kbeauty/'],
    ['care', '/path/interview/film/rehearsal.html']
  ]);
  const html = read('index.html');
  for (const c of CARDS) {
    assert.match(html, new RegExp(`<a class="card-cta" href="${c.href.replace(/[.]/g, '\\.')}" data-card-link="${c.id}"`), `${c.id} 링크`);
    assert.match(html, new RegExp(`data-card="${c.id}"`));
    assert.equal(c.img, `assets/cards/${c.id}.webp`);
    assert.match(html, new RegExp(`<img src="assets/cards/${c.id}\\.webp" alt=""`), `${c.id} 그림`);
    assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'cards', `${c.id}.webp`)), `${c.id}.webp`);
  }
  assert.match(html, /class="hub-card hub-card-wide" data-card="care"/);
  assert.match(html, /property="og:url" content="https:\/\/synk\.im\/path\/vr\/"/);
  assert.match(html, /property="og:image" content="https:\/\/synk\.im\/path\/vr\/assets\/og\/og-vr-hub\.png"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  for (const og of ['og-vr-hub.png', 'og-hotel.png', 'og-trade.png', 'og-medical.png', 'og-kbeauty.png', 'og-care.png']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'og', og)), `OG 없음: ${og}`);
  }
});

test('완주 스탬프 여권 집계와 1080x1350 PNG 카드 생성, 서버 전송 없음', async () => {
  const mem = new Map();
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v))
  };
  assert.deepEqual(readStamps(fakeStorage), {});
  assert.equal(passportSummary(readStamps(fakeStorage)).canSave, false);

  writeStamp('care', { doneAt: '2026-12-08' }, fakeStorage);
  const careOnlyModel = buildPassportCardModel({ stamps: readStamps(fakeStorage), lang: 'ko', date: new Date(2026, 11, 8) });
  assert.equal(careOnlyModel.countLabel, '0 / 4 + 면접');
  assert.equal(careOnlyModel.subline, COPY.ko.passport.subCareOnly);
  assert.equal(passportCountText(passportSummary(readStamps(fakeStorage)), COPY.en.passport), '0 / 4 + Interview');
  assert.equal(passportSubtitle(passportSummary(readStamps(fakeStorage)), COPY.en.passport), COPY.en.passport.subCareOnly);

  writeStamp('hotel', { doneAt: '2026-12-08' }, fakeStorage);
  writeStamp('kbeauty', { doneAt: '2026-12-08' }, fakeStorage);
  const s2 = readStamps(fakeStorage);
  const sum2 = passportSummary(s2);
  assert.equal(sum2.count, 2);
  assert.equal(sum2.allDone, false);
  assert.equal(sum2.canSave, true);

  writeStamp('trade', { doneAt: '2026-12-08' }, fakeStorage);
  writeStamp('medical', { doneAt: '2026-12-08' }, fakeStorage);
  const sAll = readStamps(fakeStorage);
  assert.equal(passportSummary(sAll).allDone, true);
  assert.equal(passportSummary(sAll).careDone, true);
  assert.match(read('index.html'), /id="passport-chips" class="passport-chips" role="list"/);
  assert.match(read('app.mjs'), /chipsBox\.setAttribute\('aria-label', p\.chipsLabel\)/);

  const model = buildPassportCardModel({ stamps: sAll, lang: 'en', date: new Date(2026, 11, 8) });
  assert.equal(model.width, PASSPORT_W);
  assert.equal(model.height, PASSPORT_H);
  assert.equal(model.filename, 'synk-path-passport-20261208.png');
  assert.equal(model.title, COPY.en.passport.cardFullTitle);
  assert.equal(model.items.length, 5);

  const calls = [];
  const ctx = new Proxy({
    font: '20px sans-serif',
    measureText(s) { return { width: [...String(s)].length * 14 }; },
    fillText(text, x, y) { calls.push({ text, x, y }); },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; }
  }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const anchors = [];
  const doc = {
    fonts: { ready: Promise.resolve() },
    body: { append(a) { anchors.push(a); } },
    createElement(tag) {
      if (tag === 'canvas') return { width: 0, height: 0, getContext: () => ctx, toBlob: (cb) => cb({ size: 1 }) };
      return { style: {}, clicked: 0, click() { this.clicked += 1; }, remove() {} };
    }
  };
  const canvas = renderPassportCardCanvas(model, doc);
  assert.equal(canvas.width, 1080);
  assert.equal(canvas.height, 1350);
  assert.ok(calls.length >= 10);
  const dl = await downloadPassportCard(model, { doc, urlApi: { createObjectURL: () => 'blob:pass', revokeObjectURL() {} } });
  assert.deepEqual(dl, { ok: true, filename: 'synk-path-passport-20261208.png' });
  assert.equal(anchors[0].download, 'synk-path-passport-20261208.png');
  assert.equal(STAMP_STORAGE_KEY, 'synk-path-vr-stamps');
  assert.equal(/\bfetch\(|XMLHttpRequest|sendBeacon/.test(read('passport_card.mjs')), false, '서버 전송 없음');
});

test('?lang= 전파: 한국어는 깨끗한 주소, 다른 언어는 5카드와 사전예약에 붙는다', () => {
  assert.deepEqual(cardLinks('ko'), {
    hotel: '/path/workday/',
    trade: '/path/trade/',
    medical: '/path/medical/',
    kbeauty: '/path/kbeauty/',
    care: '/path/interview/film/rehearsal.html'
  });
  assert.deepEqual(cardLinks('mn'), {
    hotel: '/path/workday/?lang=mn',
    trade: '/path/trade/?lang=mn',
    medical: '/path/medical/?lang=mn',
    kbeauty: '/path/kbeauty/?lang=mn',
    care: '/path/interview/film/rehearsal.html?lang=mn'
  });
  for (const lang of LANGS) assert.equal(reserveHref(lang), `/reserve/path/?from=path-vr-hub&lang=${lang}`);
  assert.equal(lobbySearch('?lang=vi', 'mn'), '?lang=mn');
});

test('CSP blob 허용, 방문 집계 제외, 인라인 스크립트와 스타일 없음, 글자 대비 4.5:1', () => {
  const html = read('index.html');
  assert.match(html, /img-src 'self' data: blob:/);
  assert.match(html, /<meta name="synk-visit-scope" content="excluded"/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/);
  assert.doesNotMatch(html, /<style\b/);
  assert.doesNotMatch(html, /\sstyle="/);
  assert.doesNotMatch(html, /\son[a-z]+="/);
  const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [fg, bg, what] of [
    ['#f6efe2', '#110e0b', '본문'],
    ['#d9cdb8', '#1b1612', '카드 설명'],
    ['#bdb2a0', '#1b1612', '카드 장소'],
    ['#e8c680', '#1b1612', '배지'],
    ['#1a140c', '#e8c680', '버튼'],
    ['#f5e0ad', '#241c14', '완료 칩']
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

test('서버: 기본 포트 4299, 정적 파일 및 passport_card.mjs 200, 경로 이탈 403', async () => {
  assert.equal(DEFAULT_PORT, 4299);
  assert.ok(resolveRequestPath('/../secret').forbidden);
  const server = await createHubServer(0);
  const { port } = server.address();
  try {
    for (const [p, type] of [['/', /text\/html/], ['/app.mjs', /javascript/], ['/passport_card.mjs', /javascript/], ['/assets/cards/kbeauty.webp', /image\/webp/], ['/assets/og/og-vr-hub.png', /image\/png/]]) {
      const r = await request(port, p);
      assert.equal(r.status, 200, p);
      assert.match(r.headers['content-type'], type, p);
    }
    assert.equal((await request(port, '/tests/vr_hub.test.mjs')).status, 404);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
