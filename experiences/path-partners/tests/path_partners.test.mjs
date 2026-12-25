import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import {
  COPY,
  LANGS,
  LANG_BUTTONS,
  CARDS,
  SAMPLES,
  SLOW_RATE,
  pickLang,
  withLang,
  reserveHref,
  pageLinks,
  qrTargets,
  copyAt,
  sampleAria,
  cardAria
} from '../copy.mjs';
import { encodeQrMatrix, renderQrSvg } from '../qr_svg.mjs';
import { DEFAULT_PORT, createPartnersServer, resolveRequestPath, parseRange } from '../server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const HTML = read('index.html');
const CSS = read('style.css');
const APP = read('app.mjs');

function textFiles(dir = ROOT) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'assets' || entry.name === 'node_modules') continue;
      out.push(...textFiles(full));
    } else if (/\.(mjs|js|html|css|md|json)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function collectStrings(node, at, out) {
  if (typeof node === 'string') out.push([at, node]);
  else if (Array.isArray(node)) node.forEach((v, i) => collectStrings(v, `${at}.${i}`, out));
  else if (node && typeof node === 'object') for (const [k, v] of Object.entries(node)) collectStrings(v, at ? `${at}.${k}` : k, out);
  return out;
}

function shape(node) {
  if (typeof node === 'string') return 'string';
  if (Array.isArray(node)) return node.map(shape);
  if (node && typeof node === 'object') return Object.fromEntries(Object.keys(node).sort().map((k) => [k, shape(node[k])]));
  return typeof node;
}

function decodeEntities(s) {
  return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

test('six languages share the exact same key shape with no empty text', () => {
  assert.deepEqual(LANGS, ['ko', 'mn', 'en', 'vi', 'zh', 'uz']);
  assert.deepEqual(LANG_BUTTONS.map((b) => b.lang), LANGS);
  assert.deepEqual(Object.keys(COPY), LANGS);
  const koShape = shape(COPY.ko);
  for (const lang of LANGS) {
    assert.deepEqual(shape(COPY[lang]), koShape, `${lang} key shape`);
    for (const [at, value] of collectStrings(COPY[lang], '', [])) {
      assert.ok(value.trim().length > 0, `${lang}.${at} is empty`);
    }
    assert.equal(COPY[lang].benefits.length, 4);
    assert.equal(COPY[lang].steps.length, 3);
    assert.equal(COPY[lang].curriculum.length, 4);
    for (const card of CARDS) assert.ok(COPY[lang].cards[card.id], `${lang} card ${card.id}`);
    for (const sample of SAMPLES) assert.ok(COPY[lang].samples[sample.id], `${lang} sample ${sample.id}`);
  }
  for (const lang of LANGS.slice(1)) {
    assert.notEqual(COPY[lang].h1, COPY.ko.h1, `${lang} h1 must be translated`);
    assert.notEqual(COPY[lang].lead, COPY.ko.lead, `${lang} lead must be translated`);
  }
});

test('Korean wording matches the confirmed copy sheet', () => {
  const ko = COPY.ko;
  assert.equal(ko.title, 'SYNK PATH | 대학 어학당과 유학원을 위한 실사 VR 한국어 도입 안내');
  assert.equal(ko.h1, '별도 VR 장비 없이 교실과 박람회에서 바로 여는 한국 일터 실사 VR 회화');
  assert.equal(ko.heroPrimaryCta, '시범 수업과 기관 안내 신청');
  assert.equal(ko.heroSecondaryCta, 'A4 제안서 인쇄 및 PDF 저장');
  assert.equal(ko.heroLobbyCta, '8개 실사 체험 직접 열어 보기');
  assert.deepEqual(ko.benefits.map((b) => b.title), ['장비 부담 0원', '6개국어 동시 수업', '일터 장면으로 듣고 말하기', '개인정보 없는 교실 운영']);
  assert.equal(ko.galleryTitle, '지금 바로 여는 8개 일터 실사 체험');
  assert.equal(ko.scenarioTitle, '교육 현장에 맞춘 2가지 운영 방식');
  assert.equal(ko.stepsTitle, '시범 도입은 3단계로 간편하게 시작합니다');
  assert.equal(ko.qrLobbyLabel, '학생 체험 로비 바로 열기');
  assert.equal(ko.qrReserveLabel, '기관 시범 도입 문의 남기기');
  assert.equal(ko.footerDraft, '사전 체험판 | 2027년 2월 정식 출시 예정');
  assert.equal(ko.footerNote, 'SYNK는 입학이나 비자, 취업 결과를 약속하지 않으며, 준비 과정과 현장 체험을 돕습니다.');
});

test('every data-copy key in the page exists in all languages and the Korean page text matches', () => {
  const keys = [...HTML.matchAll(/data-copy="([^"]+)"[^>]*>([^<]*)</g)];
  assert.ok(keys.length > 40, `found ${keys.length} copy slots`);
  for (const [, key, text] of keys) {
    for (const lang of LANGS) {
      const value = copyAt(lang, key);
      assert.equal(typeof value, 'string', `${lang}:${key}`);
      assert.ok(value.length > 0, `${lang}:${key}`);
    }
    assert.equal(decodeEntities(text).trim(), copyAt('ko', key), `ko page text for ${key}`);
  }
  for (const [, key] of HTML.matchAll(/data-copy-aria="([^"]+)"/g)) {
    for (const lang of LANGS) assert.ok(copyAt(lang, key), `${lang}:${key}`);
  }
  const links = pageLinks('ko');
  for (const [, name] of HTML.matchAll(/data-link="([^"]+)"/g)) assert.ok(links[name], `link ${name}`);
});

test('no banned characters, words, tech names, device voice or network sending in any page file', () => {
  const bannedChars = [0xb7, 0x2014].map((c) => String.fromCharCode(c));
  const bannedWords = [[0xcd94, 0xcc9c], [0xc801, 0xd569], [0xd569, 0xaca9], [0xac80, 0xc99d], [0xbcf4, 0xc7a5], [0xc810, 0xc218], [0xb4f1, 0xae09]].map((p) => String.fromCharCode(...p));
  const bannedTech = [['Web', 'XR'], ['Three', '.js'], ['Whis', 'per'], ['WA', 'SM']].map((p) => p.join('').toLowerCase());
  const deviceVoice = [['speech', 'Synthesis'], ['Speech', 'Recognition'], ['Speech', 'Synthesis', 'Utterance']].map((p) => p.join('').toLowerCase());
  const sending = [['fet', 'ch('], ['XMLHttp', 'Request'], ['send', 'Beacon'], ['Web', 'Socket'], ['Event', 'Source']].map((p) => p.join('').toLowerCase());
  const files = textFiles();
  assert.ok(files.length >= 6);
  for (const file of files) {
    const body = fs.readFileSync(file, 'utf8');
    const lower = body.toLowerCase();
    const rel = path.relative(ROOT, file);
    for (const ch of bannedChars) assert.ok(!body.includes(ch), `${rel} has banned char U+${ch.charCodeAt(0).toString(16)}`);
    for (const w of bannedWords) assert.ok(!body.includes(w), `${rel} has a banned word`);
    for (const w of bannedTech) assert.ok(!lower.includes(w), `${rel} names ${w}`);
    for (const w of deviceVoice) assert.ok(!lower.includes(w), `${rel} uses device voice ${w}`);
    if (!rel.startsWith('tests')) for (const w of sending) assert.ok(!lower.includes(w), `${rel} sends data via ${w}`);
  }
});

test('strict CSP, no inline script or style, visit scope excluded and OG meta set', () => {
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(HTML);
  assert.ok(csp);
  assert.equal(
    csp[1],
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"
  );
  assert.doesNotMatch(HTML, /<style[\s>]/i);
  assert.doesNotMatch(HTML, /\sstyle="/i);
  assert.doesNotMatch(HTML, /\son[a-z]+="/i);
  for (const [, attrs] of HTML.matchAll(/<script\b([^>]*)>/gi)) assert.match(attrs, /\bsrc="[^"]+"/, 'inline script found');
  assert.doesNotMatch(HTML, /(src|href)="(https?:)?\/\/(?!synk\.im)/i, 'no external asset hosts');
  assert.doesNotMatch(HTML, /<link[^>]+href="https?:/i);
  assert.match(HTML, /<meta name="synk-visit-scope" content="excluded" \/>/);
  assert.match(HTML, /<meta property="og:url" content="https:\/\/synk\.im\/path\/partners\/" \/>/);
  assert.match(HTML, /<meta property="og:image" content="https:\/\/synk\.im\/path\/vr\/assets\/og\/og-partners\.png" \/>/);
  assert.match(HTML, /id="btn-print-proposal"/);
  assert.match(HTML, /<a class="brand" href="\/study-abroad\/"[^>]*>[\s\S]*synk-master-white\.svg/);
  for (const b of LANG_BUTTONS) assert.match(HTML, new RegExp(`data-lang="${b.lang}"[^>]*>${b.label}<`));
  assert.doesNotMatch(APP, /innerHTML\s*=(?!\s*renderQrSvg)/, 'innerHTML only for generated QR SVG');
});

test('links carry the chosen language the way the brief asks', () => {
  assert.equal(pickLang('MN'), 'mn');
  assert.equal(pickLang('fr'), 'ko');
  assert.equal(withLang('/path/vr/', 'ko'), '/path/vr/');
  assert.equal(withLang('/path/vr/', 'vi'), '/path/vr/?lang=vi');
  assert.equal(reserveHref('ko'), '/path/partners/ask/');
  for (const lang of LANGS.slice(1)) assert.equal(reserveHref(lang), `/path/partners/ask/?lang=${lang}`);
  const mn = pageLinks('mn');
  assert.equal(mn.lobby, '/path/vr/?lang=mn');
  assert.equal(mn.classroom, '/path/vr/?lang=mn#classroom');
  assert.equal(mn.booth, '/path/vr/?booth=1&attract=1&lang=mn');
  assert.equal(mn['card:hotel'], '/path/workday/?lang=mn');
  assert.equal(mn['card:care'], '/path/interview/film/rehearsal.html?lang=mn');
  const ko = pageLinks('ko');
  assert.equal(ko.classroom, '/path/vr/#classroom');
  assert.equal(ko.booth, '/path/vr/?booth=1&attract=1');
  assert.deepEqual(qrTargets('ko'), {
    lobby: 'https://synk.im/path/vr/',
    reserve: 'https://synk.im/path/partners/ask/'
  });
  assert.deepEqual(qrTargets('zh'), {
    lobby: 'https://synk.im/path/vr/?lang=zh',
    reserve: 'https://synk.im/path/partners/ask/?lang=zh'
  });
  assert.equal(CARDS.length, 8);
  assert.deepEqual(CARDS.map((c) => c.id), ['hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'airport', 'care']);
  for (const card of CARDS) assert.match(HTML, new RegExp(`data-link="card:${card.id}"[^>]*target="_blank" rel="noopener"`));
});

test('기관 신청은 유형을 고르고 적을 칸을 채운 문의 양식으로 이어지고, 학생용 사전예약으로 가지 않는다', () => {
  const ASK = fs.readFileSync(path.join(ROOT, 'ask', 'index.html'), 'utf8');
  const script = ASK.match(/<script>([\s\S]*?)<\/script>/)[1];
  const open = (search) => {
    let to = '';
    new Function('location', script)({ search, replace: (url) => { to = url; } });
    return new URL(to);
  };
  for (const [search, first] of [['', '[기관 시범 수업과 안내 신청]'], ['?lang=mn', '[Байгууллагадаа туршилтын хичээл авах хүсэлт]'], ['?lang=vi', '[Trial class and info request for institutions]']]) {
    const url = open(search);
    assert.equal(url.hostname, 'docs.google.com');
    assert.equal(url.searchParams.get('entry.1425474537'), 'PATH \u00b7 유학\u00b7취업 연계');
    const lines = url.searchParams.get('entry.1372278933').split('\n');
    assert.equal(lines[0], first);
    assert.equal(lines.filter((line) => line.endsWith(': ')).length, 3);
  }
  assert.match(ASK, /name="robots" content="noindex"/);
  assert.doesNotMatch(HTML + fs.readFileSync(path.join(ROOT, 'copy.mjs'), 'utf8'), /\/reserve\/path\//);
});

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
}
function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
function rootVars(block) {
  return Object.fromEntries([...block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2].toLowerCase()]));
}

test('screen and print colors meet WCAG AA 4.5:1 and print rules exist', () => {
  const screenRoot = /:root\s*\{([^}]+)\}/.exec(CSS)[1];
  const v = rootVars(screenRoot);
  assert.equal(v.bg, '#ffffff');
  assert.equal(v.stage, '#0b0b0b');
  assert.equal(v.text, '#0a0a0a');
  assert.equal(v.sub, '#595959');
  assert.equal(v['muted-dark'], '#a8a8a8');
  assert.equal(v.accent, '#fed027');
  const pairs = [
    [v.text, v.bg], [v.sub, v.bg], [v.text, v.panel], [v.sub, v.panel],
    ['#ffffff', v.stage], [v['muted-dark'], v.stage], [v.accent, v.stage],
    [v['ink-on-accent'], v.accent], ['#ffffff', v.text]
  ];
  for (const [fg, bg] of pairs) assert.ok(contrast(fg, bg) >= 4.5, `${fg} on ${bg} = ${contrast(fg, bg).toFixed(2)}`);

  assert.match(CSS, /@page\s*\{\s*size:\s*A4 portrait;\s*margin:\s*14mm;\s*\}/);
  const printAt = CSS.indexOf('@media print');
  assert.ok(printAt > 0, '@media print block');
  const print = CSS.slice(printAt);
  const pv = rootVars(/:root\s*\{([^}]+)\}/.exec(print)[1]);
  assert.equal(pv.bg, '#ffffff');
  assert.equal(pv.text, '#0a0a0a');
  for (const fg of [pv.text, pv.sub, pv.accent]) assert.ok(contrast(fg, '#ffffff') >= 4.5, `print ${fg}`);
  assert.match(print, /display:\s*none\s*!important/);
  assert.match(print, /\.no-print/);
  assert.match(print, /\.sample-controls/);
  assert.match(print, /break-inside:\s*avoid/);
  assert.match(print, /\.qr-block/);
});

test('cards, sample audio and fonts are bundled inside the folder', () => {
  for (const card of CARDS) {
    const file = path.join(ROOT, card.img);
    assert.ok(fs.existsSync(file), card.img);
    assert.equal(fs.readFileSync(file).subarray(8, 12).toString('latin1'), 'WEBP', card.img);
    assert.match(HTML, new RegExp(`src="${card.img.replace('.', '\\.')}"`));
  }
  for (const sample of SAMPLES) {
    const file = path.join(ROOT, sample.audio);
    assert.ok(fs.existsSync(file), sample.audio);
    assert.ok(fs.statSync(file).size > 1000, sample.audio);
    assert.match(HTML, new RegExp(`src="${sample.audio.replace('.', '\\.')}"`));
  }
  assert.equal(SLOW_RATE, 0.8);
  for (const font of ['SUIT.woff2', 'InterTight.woff2']) {
    const file = path.join(ROOT, 'assets/fonts', font);
    assert.ok(fs.existsSync(file), font);
    assert.equal(fs.readFileSync(file).subarray(0, 4).toString('latin1'), 'wOF2', font);
    assert.match(CSS, new RegExp(`url\\('assets/fonts/${font.replace('.', '\\.')}'\\)`));
  }
});

test('QR encoder makes scannable SVG for both page targets in every language', () => {
  for (const lang of LANGS) {
    for (const url of Object.values(qrTargets(lang))) {
      const { size, modules } = encodeQrMatrix(url);
      assert.ok(size >= 21 && (size - 17) % 4 === 0, `size ${size}`);
      assert.equal(modules.length, size);
      const svg = renderQrSvg(url, { margin: 2, dark: '#111827', light: '#ffffff', label: COPY[lang].qrLobbyLabel });
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
      assert.match(svg, /shape-rendering="crispEdges"/);
      assert.match(svg, /fill="#111827"/);
      assert.doesNotMatch(svg, /<script|style=/);
    }
  }
  assert.match(renderQrSvg('x', { label: '<a&b>' }), /aria-label="&lt;a&amp;b&gt;"/);
});

function request(port, urlPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: urlPath, method: 'GET', headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('preview server answers 200, 206, 416, 403 and 404', async () => {
  assert.equal(DEFAULT_PORT, 4305);
  assert.deepEqual(resolveRequestPath('/%2e%2e/secret'), { forbidden: true });
  assert.deepEqual(resolveRequestPath('/tests/path_partners.test.mjs'), { notFound: true });
  assert.deepEqual(parseRange('bytes=0-9', 100), { start: 0, end: 9 });
  assert.deepEqual(parseRange('bytes=-10', 100), { start: 90, end: 99 });
  assert.equal(parseRange('bytes=200-', 100), 'invalid');
  assert.equal(parseRange('items=0-1', 100), null);

  const server = await createPartnersServer(0);
  const { port } = server.address();
  try {
    const home = await request(port, '/');
    assert.equal(home.status, 200);
    assert.match(home.headers['content-type'], /text\/html/);
    assert.match(home.body.toString('utf8'), /btn-print-proposal/);

    const size = fs.statSync(path.join(ROOT, 'assets/audio/hotel_01.mp3')).size;
    const part = await request(port, '/assets/audio/hotel_01.mp3', { Range: 'bytes=0-9' });
    assert.equal(part.status, 206);
    assert.equal(part.headers['content-range'], `bytes 0-9/${size}`);
    assert.equal(part.body.length, 10);
    assert.equal(part.headers['content-type'], 'audio/mpeg');

    const bad = await request(port, '/assets/audio/hotel_01.mp3', { Range: `bytes=${size + 10}-` });
    assert.equal(bad.status, 416);
    assert.equal(bad.headers['content-range'], `bytes */${size}`);

    assert.equal((await request(port, '/%2e%2e/package.json')).status, 403);
    assert.equal((await request(port, '/tests/path_partners.test.mjs')).status, 404);
    assert.equal((await request(port, '/nope.html')).status, 404);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('r6 review: Chinese uses zh-Hans like every other PATH page (A1)', () => {
  assert.match(APP, /zh: 'zh-Hans'/);
  assert.ok(!APP.includes('zh-CN'), 'app.mjs must not set zh-CN');
});

test('r6 review: Chinese text wraps between characters instead of only at commas (F5)', () => {
  assert.match(CSS, /:lang\(zh-Hans\) \{\s*word-break: normal;\s*line-break: strict;\s*\}/);
  assert.match(HTML, /href="style\.css\?v=3"/);
});

test('r6 review: Vietnamese names the care worker job, not a licensed nurse (B1)', () => {
  const nurse = ['đi', 'ều dưỡng'].join('');
  for (const [at, value] of collectStrings(COPY.vi, '', [])) assert.ok(!value.includes(nurse), `vi.${at} still says ${nurse}`);
  assert.equal(COPY.vi.cards.care.title, 'Phỏng vấn nhân viên chăm sóc');
  assert.match(COPY.vi.cards.care.line, /nhân viên chăm sóc/);
  assert.match(COPY.vi.scenario1Body, /phỏng vấn nhân viên chăm sóc/);
  assert.match(COPY.vi.curriculum[3][1], /Phỏng vấn nhân viên chăm sóc/);
});

test('r6 review: one name for the eight scenes and the class materials in every language (B2, B3, C4)', () => {
  const ko = COPY.ko;
  assert.equal(ko.scenario1Body, '매주 45분 회화 수업에 맞춰 1주차 호텔과 카페, 2주차 K-뷰티와 의료 코디네이터, 3주차 무역과 IT 스타트업, 4주차 인천공항과 요양보호사 지원 면접을 수업에 바로 활용할 수 있습니다. 로비의 교실 수업 자료에서 큰 화면 발표 모드를 바로 열고, 흰 바탕 A4 학생 과제 워크시트도 무료로 내려받을 수 있습니다.');
  assert.equal(ko.galleryTitle, '지금 바로 여는 8개 일터 실사 체험');
  assert.equal(ko.steps[0].title, '1. 8개 실사 체험 직접 확인');
  assert.equal(ko.scenario1Cta, '교실 수업 자료 바로 열기');
  for (const lang of LANGS) {
    const all = collectStrings(COPY[lang], '', []).map(([, v]) => v).join(' ');
    assert.ok(!all.includes('패킷'), `${lang} still says packet`);
  }
  assert.ok(!COPY.ko.scenario1Body.includes('국제진료실') && !COPY.ko.scenario1Body.includes('돌봄 면접'));
  assert.ok(!COPY.ko.lead.includes('돌봄 면접'));
  assert.ok(!HTML.includes('패킷') && !HTML.includes('8개 한국 일터') && !HTML.includes('8개 실사 일터'));
});

test('r6 review: class plan workplace names match the card titles letter for letter (B4)', () => {
  const order = [['hotel', 'cafe'], ['kbeauty', 'medical'], ['trade', 'startup'], ['airport', 'care']];
  for (const lang of LANGS) {
    const sep = lang === 'zh' ? '、' : ', ';
    order.forEach((ids, week) => {
      const want = ids.map((id) => COPY[lang].cards[id].title).join(sep);
      assert.equal(COPY[lang].curriculum[week][1], want, `${lang} week ${week + 1}`);
    });
  }
});

test('r6 review: the whole workplace card opens its link and print turns the overlay off (C2)', () => {
  const card = /\.work-card \{([^}]*)\}/.exec(CSS);
  assert.ok(card, 'work-card rule');
  for (const decl of ['position: relative;', 'cursor: pointer;', 'transition: border-color 0.18s, transform 0.18s;']) assert.ok(card[1].includes(decl), decl);
  assert.ok(CSS.includes('.work-card:hover'));
  const printAt = CSS.indexOf('@media print');
  assert.ok(CSS.slice(0, printAt).includes(".work-cta::after { content: ''; position: absolute; inset: 0; }"));
  assert.ok(CSS.slice(printAt).includes('.work-cta::after { content: none;'));
});

test('r6 review: sample players and card links have distinct accessible names in six languages (C3)', () => {
  assert.match(HTML, /<article class="sample" data-sample="hotel" aria-labelledby="sample-label-hotel">/);
  assert.match(HTML, /<article class="sample" data-sample="airport" aria-labelledby="sample-label-airport">/);
  assert.match(HTML, /id="sample-label-hotel"/);
  assert.match(HTML, /aria-label="호텔 프런트 체크인 재생"/);
  assert.match(HTML, /aria-label="호텔 프런트 체크인 0.8배속"/);
  assert.match(HTML, /aria-label="호텔 프런트 체험 바로 열기"/);
  assert.equal(sampleAria('ko', 'hotel').play, '호텔 프런트 체크인 재생');
  assert.equal(sampleAria('ko', 'hotel').slow, '호텔 프런트 체크인 0.8배속');
  assert.equal(cardAria('ko', 'hotel'), '호텔 프런트 체험 바로 열기');
  for (const card of CARDS) {
    assert.match(HTML, new RegExp(`data-card="${card.id}" aria-label="${COPY.ko.cards[card.id].title} 체험 바로 열기"`));
  }
  for (const lang of LANGS) {
    const names = [];
    for (const sample of SAMPLES) {
      const a = sampleAria(lang, sample.id);
      assert.ok(a.play.includes(COPY[lang].samples[sample.id].label) && a.slow.includes(COPY[lang].samples[sample.id].label), `${lang} ${sample.id}`);
      names.push(a.play, a.slow);
    }
    for (const card of CARDS) {
      const n = cardAria(lang, card.id);
      assert.ok(n.includes(COPY[lang].cards[card.id].title), `${lang} card ${card.id}`);
      assert.ok(!n.includes('{'), `${lang} card template left over`);
      names.push(n);
    }
    assert.equal(new Set(names).size, names.length, `${lang} names must all differ`);
  }
  for (const snippet of [
    'function applyAria(lang)',
    '  applyAria(lang);',
    "link.setAttribute('aria-label', name)",
    "play.setAttribute('aria-label', names.play)",
    "slow.setAttribute('aria-label', names.slow)"
  ]) assert.ok(APP.includes(snippet), `app.mjs sets ${snippet}`);
});

test('voices are described as SYNK virtual characters, never as recorded people, in six languages', () => {
  const recordedPerson = {
    ko: /출연진|원어민|실제 (?:인물|사람|배우|음성|목소리)|기계 (?:합성)?음/,
    mn: /жүжигч|жинхэнэ|машины|нийлэг/i,
    en: /\breal (?:cast|people|voices?|actors?|workplace scenes)|\bactors?\b|cast members?|native|synthetic|machine voice|on-location/i,
    vi: /diễn viên|người thật|bản xứ|giọng máy|tổng hợp|làm việc thật/i,
    zh: /真人|演员|原声|机器声音|合成语音|真实职场/,
    uz: /aktyor|haqiqiy (?:ovoz|ish joyi)|mashina ovozi|sintetik/i
  };
  const virtual = { ko: '가상 인물', mn: 'виртуал дүр', en: 'virtual characters', vi: 'nhân vật ảo', zh: '虚拟人物', uz: 'virtual qahramon' };
  for (const lang of LANGS) {
    for (const [at, value] of collectStrings(COPY[lang], '', [])) assert.doesNotMatch(value, recordedPerson[lang], `${lang}.${at}`);
    for (const value of [COPY[lang].benefits[2].body, COPY[lang].audioSectionSub]) {
      assert.ok(value.toLowerCase().includes(virtual[lang]), `${lang} names the virtual characters: ${value}`);
    }
    assert.ok(COPY[lang].benefits[2].body.includes('SYNK'), `${lang} says who made the characters`);
  }
  assert.ok(!recordedPerson.ko.test(HTML), 'first Korean page text');
});

test('the last step promises news of new scenes and class materials, not accounts or a date, in six languages', () => {
  const account = { ko: /계정/, mn: /бүртгэл/i, en: /account/i, vi: /tài khoản/i, zh: /账号/, uz: /hisob/i };
  const materials = { ko: '수업 자료', mn: 'хичээлийн материал', en: 'class materials', vi: 'tài liệu lớp học', zh: '课堂教学资料', uz: 'dars materiallari' };
  for (const lang of LANGS) {
    const { title, body } = COPY[lang].steps[2];
    for (const value of [title, body]) {
      assert.doesNotMatch(value, /2027/, `${lang} has no launch date`);
      assert.doesNotMatch(value, account[lang], `${lang} has no account promise`);
    }
    assert.ok(body.includes(materials[lang]), `${lang} names the class materials: ${body}`);
  }
  assert.equal(COPY.ko.steps[2].body, '문의를 남겨 주시면 새 일터 체험과 수업 자료가 나오는 대로 먼저 알려 드립니다.');
});
