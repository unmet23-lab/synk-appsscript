import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { COPY, CARDS, LANGS, LANG_BUTTONS, pickLang, withLang, reserveHref, lobbySearch } from '../copy.mjs';
import { cardLinks, publicLobbyUrl } from '../app.mjs';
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
import { PHRASES, PHRASE_WORKPLACES, PHRASEBOOK_COPY } from '../phrases_data.mjs';
import { buildPhraseSheetModel, renderPhraseSheetCanvas, renderQrPosterCanvas } from '../phrase_card.mjs';
import { encodeQrMatrix, renderQrSvg } from '../qr_svg.mjs';
import { sharePngOrLink, SHARE_LABELS } from '../share_kit.mjs';
import {
  PRACTICED_STORAGE_KEY,
  normalizeSpeed,
  readPracticed,
  markPracticed,
  clearPracticed,
  pickRecorderMime,
  createShadowRecorder
} from '../shadow_recorder.mjs';
import { EXPLORER_QUESTIONS, EXPLORER_COPY, matchWorkplaces } from '../explorer_data.mjs';
import { buildExplorerCardModel, renderExplorerCardCanvas } from '../explorer_card.mjs';
import { BOOTH_SESSION_KEY, BOOTH_SLIDES, BOOTH_COPY, parseBoothConfig, resetBoothStorage, withBoothParams } from '../booth_mode.mjs';
import { createHubServer, parseRange, resolveRequestPath, DEFAULT_PORT } from '../server.mjs';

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

function mockCanvasDoc() {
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
    body: { append(a) { anchors.push(a); }, appendChild(a) { anchors.push(a); } },
    createElement(tag) {
      if (tag === 'canvas') return { width: 0, height: 0, getContext: () => ctx, toBlob: (cb) => cb({ size: 1 }) };
      return { style: {}, clicked: 0, click() { this.clicked += 1; }, remove() {} };
    }
  };
  return { doc, calls, anchors };
}

test('네 언어(ko, mn, en, vi)가 모든 모듈에서 같은 키를 갖고 빈 문구가 없다', () => {
  assert.deepEqual(LANGS, ['ko', 'mn', 'en', 'vi']);
  assert.deepEqual(Object.keys(COPY), LANGS);
  assert.deepEqual(LANG_BUTTONS.map((b) => b.label), ['KO', 'MN', 'EN', 'VI']);
  const base = keyShape(COPY.ko);
  for (const lang of LANGS) {
    assert.deepEqual(keyShape(COPY[lang]), base, `${lang} 키 모양`);
    for (const s of strings(COPY[lang])) assert.ok(typeof s === 'string' && s.trim().length > 0, `${lang} 빈 문구`);
    assert.deepEqual(Object.keys(COPY[lang].cards), CARDS.map((c) => c.id));
  }
  for (const [label, dict] of [
    ['phrasebook', PHRASEBOOK_COPY],
    ['explorer', EXPLORER_COPY],
    ['booth', BOOTH_COPY],
  ]) {
    const shape = keyShape(dict.ko);
    for (const lang of LANGS) {
      assert.deepEqual(keyShape(dict[lang]), shape, `${label} ${lang}`);
      for (const s of strings(dict[lang])) assert.ok(typeof s === 'string' && s.trim().length > 0, `${label} ${lang} 빈 문구`);
    }
  }
});

test('한국어 확정 문구(7카드 + 30초 탐색기 + 완주 여권 + 표현 수첩 + 현장 QR + 키오스크)가 그대로 있다', () => {
  const ko = COPY.ko;
  assert.equal(ko.title, 'SYNK PATH | 한국 일터 실사 VR');
  assert.equal(ko.cards.cafe.title, '카페 바리스타');
  assert.equal(ko.cards.startup.title, 'IT 스타트업 오피스');
  assert.equal(ko.passport.title, '내 한국 일터 체험 여권');
  assert.equal(ko.qr.openBtn, '현장 QR');
  const html = read('index.html');
  for (const s of [
    ko.h1, ko.lead, ko.passport.title, ko.passport.saveBtn, ko.passport.shareBtn,
    ko.qr.openBtn, ko.qr.title, PHRASEBOOK_COPY.ko.title, PHRASEBOOK_COPY.ko.speedSlow,
    EXPLORER_COPY.ko.title, EXPLORER_COPY.ko.saveCardBtn, BOOTH_COPY.ko.barBadge,
    ko.bannerTitle, ko.bannerCta, ...Object.values(ko.cards).flatMap((c) => Object.values(c))
  ]) {
    assert.ok(html.includes(s), `HTML 기본 한국어: ${s}`);
  }
});

test('화면 글 어디에도 가운뎃점, 줄표, 금지 낱말, 내부 기술 용어, 기기 음성이 없다', () => {
  const blobs = {
    'copy.mjs': allLiterals(read('copy.mjs')).join('\n'),
    'app.mjs': allLiterals(read('app.mjs')).join('\n'),
    'passport_card.mjs': read('passport_card.mjs'),
    'phrases_data.mjs': read('phrases_data.mjs'),
    'phrase_card.mjs': read('phrase_card.mjs'),
    'shadow_recorder.mjs': read('shadow_recorder.mjs'),
    'explorer_data.mjs': read('explorer_data.mjs'),
    'explorer_card.mjs': read('explorer_card.mjs'),
    'booth_mode.mjs': read('booth_mode.mjs'),
    'share_kit.mjs': read('share_kit.mjs'),
    'index.html': read('index.html'),
    'README.md': read('README.md'),
    'style.css content': (read('style.css').match(/content:\s*(?:'[^']*'|"[^"]*")/g) || []).join('\n'),
    COPY: JSON.stringify(COPY),
    PHRASES: JSON.stringify(PHRASES),
    PHRASEBOOK_COPY: JSON.stringify(PHRASEBOOK_COPY),
    EXPLORER_COPY: JSON.stringify(EXPLORER_COPY),
    BOOTH_COPY: JSON.stringify(BOOTH_COPY),
    SHARE_LABELS: JSON.stringify(SHARE_LABELS)
  };
  for (const [name, blob] of Object.entries(blobs)) {
    for (const bad of BANNED) assert.equal(blob.includes(bad), false, `${name}: ${bad}`);
  }
  for (const rel of [
    'index.html', 'app.mjs', 'copy.mjs', 'passport_card.mjs', 'phrases_data.mjs', 'phrase_card.mjs',
    'shadow_recorder.mjs', 'explorer_data.mjs', 'explorer_card.mjs', 'booth_mode.mjs',
    'qr_svg.mjs', 'share_kit.mjs', 'server.mjs', 'style.css', 'README.md'
  ]) {
    assert.equal(DEVICE_VOICE.test(read(rel)), false, `기기 음성: ${rel}`);
  }
});

test('일곱 카드가 정해진 주소로 이어지고 그림, 8종 OG 자산이 있다', () => {
  assert.deepEqual(CARDS.map((c) => [c.id, c.href]), [
    ['hotel', '/path/workday/'],
    ['trade', '/path/trade/'],
    ['medical', '/path/medical/'],
    ['kbeauty', '/path/kbeauty/'],
    ['cafe', '/path/cafe/'],
    ['startup', '/path/startup/'],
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
  assert.match(html, /property="og:url" content="https:\/\/synk\.im\/path\/vr\/"/);
  assert.match(html, /property="og:image" content="https:\/\/synk\.im\/path\/vr\/assets\/og\/og-vr-hub\.png"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  for (const og of ['og-vr-hub.png', 'og-hotel.png', 'og-trade.png', 'og-medical.png', 'og-kbeauty.png', 'og-cafe.png', 'og-startup.png', 'og-care.png']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'og', og)), `OG 없음: ${og}`);
  }
});

test('완주 스탬프 여권 집계(6일터 + 면접)와 1080x1350 PNG 카드 생성, 서버 전송 없음', async () => {
  const mem = new Map();
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k)
  };
  assert.deepEqual(readStamps(fakeStorage), {});
  assert.equal(passportSummary(readStamps(fakeStorage)).canSave, false);

  writeStamp('care', { doneAt: '2026-12-08' }, fakeStorage);
  const careOnlyModel = buildPassportCardModel({ stamps: readStamps(fakeStorage), lang: 'ko', date: new Date(2026, 11, 8) });
  assert.equal(careOnlyModel.countLabel, '0 / 6 + 면접');
  assert.equal(careOnlyModel.subline, COPY.ko.passport.subCareOnly);
  assert.equal(passportCountText(passportSummary(readStamps(fakeStorage)), COPY.en.passport), '0 / 6 + Interview');
  assert.equal(passportSubtitle(passportSummary(readStamps(fakeStorage)), COPY.en.passport), COPY.en.passport.subCareOnly);

  for (const id of ['hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup']) {
    writeStamp(id, { doneAt: '2026-12-08' }, fakeStorage);
  }
  const sAll = readStamps(fakeStorage);
  assert.equal(passportSummary(sAll).count, 6);
  assert.equal(passportSummary(sAll).allDone, true);
  assert.equal(passportSummary(sAll).careDone, true);

  const model = buildPassportCardModel({ stamps: sAll, lang: 'en', date: new Date(2026, 11, 8) });
  assert.equal(model.width, PASSPORT_W);
  assert.equal(model.height, PASSPORT_H);
  assert.equal(model.filename, 'synk-path-passport-20261208.png');
  assert.equal(model.title, COPY.en.passport.cardFullTitle);
  assert.equal(model.items.length, 7);

  const { doc, calls, anchors } = mockCanvasDoc();
  const canvas = renderPassportCardCanvas(model, doc);
  assert.equal(canvas.width, 1080);
  assert.equal(canvas.height, 1350);
  assert.ok(calls.length >= 14);
  const dl = await downloadPassportCard(model, { doc, urlApi: { createObjectURL: () => 'blob:pass', revokeObjectURL() {} } });
  assert.deepEqual(dl, { ok: true, filename: 'synk-path-passport-20261208.png' });
  assert.equal(anchors[0].download, 'synk-path-passport-20261208.png');
  assert.equal(STAMP_STORAGE_KEY, 'synk-path-vr-stamps');
  assert.equal(/\bfetch\(|XMLHttpRequest|sendBeacon/.test(read('passport_card.mjs')), false, '서버 전송 없음');
});

test('일터 표현 수첩: 7일터 21문장, 21개 체험 장면 MP3, 0.8배속과 섀도잉 녹음기, 1080x1350 요약 카드', async () => {
  assert.equal(PHRASES.length, 21);
  assert.deepEqual(PHRASE_WORKPLACES, ['all', 'hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'care']);
  for (const item of PHRASES) {
    const audioPath = path.join(ROOT, item.audio.replace(/^\.\//, ''));
    assert.ok(fs.existsSync(audioPath), `장면 MP3 없음: ${item.audio}`);
    assert.ok(fs.statSync(audioPath).size > 10_000, `MP3 크기 부족: ${item.audio}`);
    for (const lang of LANGS) {
      assert.ok(item.speaker[lang]?.length > 1, `${item.id} speaker ${lang}`);
      assert.ok(item.meaning[lang]?.length > 5, `${item.id} meaning ${lang}`);
      assert.ok(item.tip[lang]?.length > 5, `${item.id} tip ${lang}`);
    }
  }
  assert.equal(normalizeSpeed(0.8), 0.8);
  assert.equal(normalizeSpeed('0.8'), 0.8);
  assert.equal(normalizeSpeed(1.5), 1);

  const mem = new Map();
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k)
  };
  const allIds = PHRASES.map((p) => p.id);
  markPracticed('startup_01', allIds, fakeStorage, new Date(2026, 11, 8));
  markPracticed('cafe_01', allIds, fakeStorage, new Date(2026, 11, 8));
  assert.equal(Object.keys(readPracticed(allIds, fakeStorage)).length, 2);
  assert.equal(PRACTICED_STORAGE_KEY, 'synk-path-vr-practiced');

  // Mock MediaRecorder lifecycle & memory revocation
  let revoked = [];
  let tracksStopped = 0;
  class FakeRecorder {
    static isTypeSupported(m) { return m === 'audio/webm'; }
    constructor(stream, opts = {}) {
      this.stream = stream;
      this.mimeType = opts.mimeType || 'audio/webm';
      this.state = 'inactive';
      this.listeners = new Map();
    }
    addEventListener(ev, fn) {
      const arr = this.listeners.get(ev) || [];
      arr.push(fn);
      this.listeners.set(ev, arr);
    }
    emit(ev, payload) {
      for (const fn of this.listeners.get(ev) || []) fn(payload);
    }
    start() {
      this.state = 'recording';
      queueMicrotask(() => {
        this.emit('dataavailable', { data: new Blob(['voice-bytes'], { type: this.mimeType }) });
        this.stop();
      });
    }
    stop() {
      if (this.state === 'inactive') return;
      this.state = 'inactive';
      this.emit('stop');
    }
  }
  assert.equal(pickRecorderMime(FakeRecorder), 'audio/webm');
  const rec = createShadowRecorder({
    nav: {
      mediaDevices: {
        getUserMedia: async () => ({ getTracks: () => [{ stop() { tracksStopped += 1; } }] })
      }
    },
    Recorder: FakeRecorder,
    urlApi: {
      createObjectURL: () => 'blob:voice-1',
      revokeObjectURL: (u) => revoked.push(u)
    }
  });
  assert.equal(rec.isSupported(), true);
  const recRes = await rec.start('startup_01');
  assert.equal(recRes.ok, true);
  assert.equal(rec.getUrl('startup_01'), 'blob:voice-1');
  assert.equal(tracksStopped, 1);
  rec.clearAll();
  assert.deepEqual(revoked, ['blob:voice-1']);
  assert.equal(/\bfetch\(|XMLHttpRequest|sendBeacon/.test(read('shadow_recorder.mjs')), false, '녹음 외부 전송 없음');

  // D1 regression: cancelling or superseding start() while getUserMedia is pending stops stale stream cleanly
  let deferred1;
  let deferred2;
  let reqCount = 0;
  let stopped1 = 0;
  let stopped2 = 0;
  const raceRec = createShadowRecorder({
    nav: {
      mediaDevices: {
        getUserMedia: () => new Promise((res) => {
          reqCount += 1;
          if (reqCount === 1) deferred1 = res;
          else deferred2 = res;
        })
      }
    },
    Recorder: FakeRecorder,
    urlApi: { createObjectURL: () => 'blob:race-2', revokeObjectURL() {} }
  });
  const p1 = raceRec.start('hotel_01');
  assert.equal(raceRec.isBusy(), true);
  assert.equal(raceRec.getPendingId(), 'hotel_01');
  raceRec.clearAll();
  assert.equal(raceRec.isBusy(), false);
  deferred1({ getTracks: () => [{ stop() { stopped1 += 1; } }] });
  assert.deepEqual(await p1, { ok: false, reason: 'cancelled' });
  assert.equal(stopped1, 1, 'D1: 취소된 대기 스트림 트랙 즉시 해제');

  // Concurrent double start: second call supersedes first
  reqCount = 0;
  stopped1 = 0;
  stopped2 = 0;
  const pa = raceRec.start('hotel_01');
  const pb = raceRec.start('cafe_01');
  deferred1({ getTracks: () => [{ stop() { stopped1 += 1; } }] });
  deferred2({ getTracks: () => [{ stop() { stopped2 += 1; } }] });
  assert.deepEqual(await pa, { ok: false, reason: 'cancelled' });
  const resB = await pb;
  assert.equal(resB.ok, true);
  assert.equal(resB.phraseId, 'cafe_01');
  assert.equal(stopped1, 1, 'D1: 첫 대기 스트림 누수 없음');
  assert.equal(stopped2, 1, 'D1: 두 번째 녹음 완료 후 트랙 해제');
  assert.equal(raceRec.hasRecording('hotel_01'), false);
  assert.equal(raceRec.hasRecording('cafe_01'), true);

  const sheetAll = buildPhraseSheetModel({ workplace: 'all', lang: 'en', practiced: readPracticed(allIds, fakeStorage), date: new Date(2026, 11, 8) });
  assert.equal(sheetAll.items.length, 7);
  assert.equal(sheetAll.practicedCount, 2);
  assert.match(sheetAll.sub, /Shadowed 2 \/ 21/);
  assert.equal(sheetAll.filename, 'synk-path-phrases-all-20261208.png');
  assert.match(sheetAll.footer[0], /Review with scene voice clips \| synk\.im\/path\/vr\/\?lang=en#phrasebook/);
  for (const l of LANGS) {
    for (const id of ['hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'care']) {
      assert.equal(PHRASEBOOK_COPY[l].workplaceNames[id], COPY[l].cards[id].title, `D9 ${l}.${id}`);
    }
    assert.ok(PHRASEBOOK_COPY[l].filterAriaLabel.length > 3, `D7 ${l} filterAriaLabel`);
  }
  const { doc, calls } = mockCanvasDoc();
  const canvas = renderPhraseSheetCanvas(sheetAll, doc);
  assert.equal(canvas.width, 1080);
  assert.equal(canvas.height, 1350);
  assert.ok(calls.length >= 16);
  assert.equal(clearPracticed(fakeStorage), true);
  assert.deepEqual(readPracticed(allIds, fakeStorage), {});
});

test('30초 첫 일터 탐색기: 결정적 2곳 매칭, 서울 첫 출근 카드 1080x1350 PNG + QR', () => {
  assert.equal(EXPLORER_QUESTIONS.length, 3);
  assert.equal(matchWorkplaces({ who: 'team' }).complete, false);
  const tech = matchWorkplaces({ who: 'team', moment: 'solve', space: 'seongsu' });
  assert.equal(tech.complete, true);
  assert.equal(tech.picks.length, 2);
  assert.equal(tech.picks[0], 'startup');

  const hosp = matchWorkplaces({ who: 'guests', moment: 'detail', space: 'seongsu' });
  assert.equal(hosp.complete, true);
  assert.ok(hosp.picks.includes('kbeauty') && hosp.picks.includes('cafe'));

  const care = matchWorkplaces({ who: 'care', moment: 'listen', space: 'warm' });
  assert.equal(care.complete, true);
  assert.equal(care.picks[0], 'care');

  const model = buildExplorerCardModel({ answers: { who: 'team', moment: 'solve', space: 'seongsu' }, lang: 'ko', date: new Date(2026, 11, 8) });
  assert.equal(model.complete, true);
  assert.equal(model.filename, 'synk-path-firstday-20261208.png');
  assert.equal(model.picks.length, 2);
  assert.equal(model.choices.length, 3);
  const { doc, calls } = mockCanvasDoc();
  const canvas = renderExplorerCardCanvas(model, doc);
  assert.equal(canvas.width, 1080);
  assert.equal(canvas.height, 1350);
  assert.ok(calls.length >= 12);
});

test('박람회 무인 키오스크 모드(?booth=1): 파싱, 유휴 시간 범위 제한, 다음 손님 초기화', () => {
  assert.deepEqual(parseBoothConfig(''), { enabled: false, idleSec: 30, startAttract: false });
  assert.deepEqual(parseBoothConfig('?booth=1'), { enabled: true, idleSec: 30, startAttract: false });
  assert.deepEqual(parseBoothConfig('?booth=1&idle=5&attract=1'), { enabled: true, idleSec: 10, startAttract: true });
  assert.deepEqual(parseBoothConfig('?booth=1&idle=999'), { enabled: true, idleSec: 300, startAttract: false });
  assert.equal(BOOTH_SLIDES.length, 6);
  for (const s of BOOTH_SLIDES) {
    assert.ok(fs.existsSync(path.join(ROOT, s.img)), `부스 슬라이드 그림 없음: ${s.img}`);
  }
  const mem = new Map([
    [STAMP_STORAGE_KEY, '{"hotel":{"doneAt":"2026-12-08"}}'],
    [PRACTICED_STORAGE_KEY, '{"hotel_01":{"at":"2026-12-08"}}'],
    ['unrelated-key', 'keep-me']
  ]);
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k)
  };
  assert.equal(resetBoothStorage(fakeStorage), true);
  assert.equal(mem.has(STAMP_STORAGE_KEY), false);
  assert.equal(mem.has(PRACTICED_STORAGE_KEY), false);
  assert.equal(mem.get('unrelated-key'), 'keep-me');
  // C1, C2, C3, C4 + Fable F1 regressions (sessionStorage booth continuity across workplace visits)
  const sessMap = new Map();
  const fakeSession = {
    getItem: (k) => (sessMap.has(k) ? sessMap.get(k) : null),
    setItem: (k, v) => sessMap.set(k, String(v)),
    removeItem: (k) => sessMap.delete(k)
  };
  assert.deepEqual(parseBoothConfig('?booth=1&idle=25', fakeSession), { enabled: true, idleSec: 25, startAttract: false });
  assert.ok(sessMap.has(BOOTH_SESSION_KEY));
  // Returning from a workplace to /path/vr/ without ?booth=1 keeps kiosk mode enabled
  assert.deepEqual(parseBoothConfig('', fakeSession), { enabled: true, idleSec: 25, startAttract: false });
  assert.equal(withBoothParams('/path/startup/?lang=en', { enabled: true, idleSec: 25 }), '/path/startup/?lang=en&booth=1&idle=25');
  assert.equal(cardLinks('ko', { enabled: true, idleSec: 30 }).startup, '/path/startup/?booth=1');
  assert.equal(publicLobbyUrl('en'), 'https://synk.im/path/vr/?lang=en', 'F1: 손님 휴대폰용 QR 주소에는 booth=1을 넣지 않는다');
  // Explicit ?booth=0 exits kiosk mode and clears session
  assert.deepEqual(parseBoothConfig('?booth=0', fakeSession), { enabled: false, idleSec: 30, startAttract: false });
  assert.equal(sessMap.has(BOOTH_SESSION_KEY), false);

  assert.match(BOOTH_COPY.mn.barInfo, /секундийн турш дэлгэцэнд хүрэхгүй бол/, 'C4: 몽골어 유휴 안내 문구 정확성');
  const hubApp = read('app.mjs');
  assert.match(hubApp, /openBoothAttract\(\{ clearVisitor = true \}/, 'C1: 대기 화면 진입 시 앞 손님 즉시 초기화');
  assert.match(hubApp, /isVisitorActiveMedia\(\)/, 'C2: 녹음·재생 중 유휴 전환 보류');
  assert.match(hubApp, /\['scroll', 'pointermove'\]/, 'C2: 스크롤·포인터 이동 유휴 감지 포함');
  assert.match(hubApp, /focusedFilter/, 'C3: 필터 키보드 초점 보존');
  assert.match(hubApp, /focusedOpt/, 'C3: 탐색기 키보드 초점 보존');
});

test('오프라인 표준 QR 인코더, 부스 QR 포스터, 모바일 바로 공유 유틸', async () => {
  for (const lang of LANGS) {
    const url = publicLobbyUrl(lang);
    const qr = encodeQrMatrix(url);
    assert.ok(qr.version >= 2 && qr.version <= 5);
    assert.equal(qr.size, 17 + qr.version * 4);
    assert.equal(qr.modules.length, qr.size);
    const svg = renderQrSvg(url, { label: COPY[lang].qr.title });
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.match(svg, /<path d="M/);
  }
  const { doc, calls } = mockCanvasDoc();
  const poster = renderQrPosterCanvas({
    url: 'https://synk.im/path/vr/?lang=en',
    title: COPY.en.qr.title,
    sub: COPY.en.qr.sub,
    scanHint: COPY.en.qr.scanHint,
    notice: COPY.en.notice,
    lang: 'en'
  }, doc);
  assert.equal(poster.width, 1080);
  assert.equal(poster.height, 1350);
  assert.ok(calls.length >= 6);

  let sharedPayload = null;
  const mobileRes = await sharePngOrLink(
    { blob: new Blob(['png'], { type: 'image/png' }), filename: 'card.png', title: 'SYNK PATH', text: 'Passport', url: 'https://synk.im/path/vr/' },
    {
      nav: {
        canShare: ({ files }) => Array.isArray(files) && files.length === 1,
        share: async (payload) => { sharedPayload = payload; }
      },
      doc
    }
  );
  assert.deepEqual(mobileRes, { ok: true, mode: 'file-share' });
  assert.equal(sharedPayload.files[0].name, 'card.png');

  let filesOnlyPayload = null;
  const filesOnlyRes = await sharePngOrLink(
    { blob: new Blob(['png'], { type: 'image/png' }), filename: 'card.png', title: 'SYNK PATH', text: 'Passport', url: 'https://synk.im/path/vr/' },
    {
      nav: {
        canShare: (p) => Boolean(p.files) && !p.url,
        share: async (payload) => { filesOnlyPayload = payload; }
      },
      doc
    }
  );
  assert.deepEqual(filesOnlyRes, { ok: true, mode: 'file-share' });
  assert.deepEqual(Object.keys(filesOnlyPayload), ['files']);

  const appSrc = read('app.mjs');
  assert.match(appSrc, /if \(activeAudio === audio\)/, 'D5: Audio 인스턴스 가드');
  assert.match(appSrc, /setBackgroundInert\(true\)/, 'D6: QR 모달 배경 inert');
  assert.match(appSrc, /header\.hub-top, main\.hub-main/, 'F3: QR 모달 배경 header.hub-top 포함');
  assert.match(appSrc, /from '\.\/copy\.mjs\?v=3'/, 'F1: 하위 모듈 캐시 갱신 토큰 v=3');
  assert.match(appSrc, /e\.key === 'Tab'/, 'D6: QR 모달 포커스 트랩');
  assert.match(appSrc, /filterBox\.setAttribute\('aria-label', pb\.filterAriaLabel\)/, 'D7: 필터 aria-label 다국어');
  assert.equal(appSrc.includes("playBtn.setAttribute('aria-pressed'"), false, 'D8: 멈추기 토글 이중부정 제거');
  assert.match(appSrc, /res\.mode === 'link-copied'/, 'D4: link-copied 분기 처리');
  assert.match(appSrc, /res\.mode === 'error'/, 'D4: error 분기 처리');
  assert.equal(/했어요|링크를/.test(JSON.stringify(COPY.ko.passport) + JSON.stringify(COPY.ko.qr) + JSON.stringify(SHARE_LABELS.ko) + JSON.stringify(EXPLORER_COPY.ko)), false, 'D10: 합쇼체와 주소 용어 통일');

  let copiedUrl = '';
  const desktopRes = await sharePngOrLink(
    { blob: new Blob(['png'], { type: 'image/png' }), filename: 'card.png', title: 'SYNK PATH', text: 'Passport', url: 'https://synk.im/path/vr/' },
    {
      nav: { clipboard: { writeText: async (txt) => { copiedUrl = txt; } } },
      doc
    }
  );
  assert.deepEqual(desktopRes, { ok: true, mode: 'download-and-copy' });
  assert.equal(copiedUrl, 'https://synk.im/path/vr/');
});

test('?lang= 전파: 한국어는 깨끗한 주소, 다른 언어는 7카드와 사전예약에 붙는다', () => {
  assert.deepEqual(cardLinks('ko'), {
    hotel: '/path/workday/',
    trade: '/path/trade/',
    medical: '/path/medical/',
    kbeauty: '/path/kbeauty/',
    cafe: '/path/cafe/',
    startup: '/path/startup/',
    care: '/path/interview/film/rehearsal.html'
  });
  assert.deepEqual(cardLinks('mn'), {
    hotel: '/path/workday/?lang=mn',
    trade: '/path/trade/?lang=mn',
    medical: '/path/medical/?lang=mn',
    kbeauty: '/path/kbeauty/?lang=mn',
    cafe: '/path/cafe/?lang=mn',
    startup: '/path/startup/?lang=mn',
    care: '/path/interview/film/rehearsal.html?lang=mn'
  });
  for (const lang of LANGS) assert.equal(reserveHref(lang), `/reserve/path/?from=path-vr-hub&lang=${lang}`);
  assert.equal(lobbySearch('?lang=vi', 'mn'), '?lang=mn');
});

test('CSP media-src/blob 허용, 버전 토큰 ?v=3, 인라인 스크립트와 스타일 없음, 글자 대비 4.5:1', () => {
  const html = read('index.html');
  assert.match(html, /img-src 'self' data: blob:/);
  assert.match(html, /media-src 'self' blob:/);
  assert.match(html, /href="style\.css\?v=3"/);
  assert.match(html, /src="app\.mjs\?v=3"/);
  assert.match(read('style.css'), /\[hidden\]\s*\{\s*display:\s*none\s*!important;\s*\}/, 'CSS display가 HTML hidden 속성을 덮지 못하게 보호');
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
    ['#f5e0ad', '#241c14', '완료 칩'],
    ['#cef0ea', '#1b1612', 'QR/공유 버튼'],
    ['#0e1918', '#9cdbd1', '키오스크 배지']
  ]) assert.ok(ratio(fg, bg) >= 4.5, `${what} 대비 ${ratio(fg, bg).toFixed(2)}`);
});

function request(port, urlPath, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: urlPath, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('서버: 기본 포트 4299, 정적 파일, 표현 MP3, RFC 9110 Range(206/416), 경로 이탈 403', async () => {
  assert.equal(DEFAULT_PORT, 4299);
  assert.ok(resolveRequestPath('/../secret').forbidden);
  // D2 regression: suffix byte ranges, empty range, and out-of-bounds range
  assert.deepEqual(parseRange('bytes=0-99', 200), { start: 0, end: 99 });
  assert.deepEqual(parseRange('bytes=150-', 200), { start: 150, end: 199 });
  assert.deepEqual(parseRange('bytes=-50', 200), { start: 150, end: 199 });
  assert.deepEqual(parseRange('bytes=-500', 200), { start: 0, end: 199 });
  assert.equal(parseRange('bytes=-', 200), 'invalid');
  assert.equal(parseRange('bytes=-0', 200), 'invalid');
  assert.equal(parseRange('bytes=200-250', 200), 'invalid');
  assert.equal(parseRange('bytes=50-10', 200), 'invalid');
  const server = await createHubServer(0);
  const { port } = server.address();
  try {
    for (const [p, type] of [
      ['/', /text\/html/],
      ['/app.mjs', /javascript/],
      ['/passport_card.mjs', /javascript/],
      ['/phrases_data.mjs', /javascript/],
      ['/phrase_card.mjs', /javascript/],
      ['/shadow_recorder.mjs', /javascript/],
      ['/explorer_data.mjs', /javascript/],
      ['/explorer_card.mjs', /javascript/],
      ['/booth_mode.mjs', /javascript/],
      ['/qr_svg.mjs', /javascript/],
      ['/share_kit.mjs', /javascript/],
      ['/assets/cards/startup.webp', /image\/webp/],
      ['/assets/og/og-startup.png', /image\/png/],
      ['/assets/phrases/startup_01.mp3', /audio\/mpeg/]
    ]) {
      const r = await request(port, p);
      assert.equal(r.status, 200, p);
      assert.match(r.headers['content-type'], type, p);
    }
    const suffixRes = await request(port, '/assets/phrases/startup_01.mp3', { headers: { Range: 'bytes=-128' } });
    assert.equal(suffixRes.status, 206);
    assert.equal(suffixRes.body.length, 128);
    assert.match(suffixRes.headers['content-range'], /^bytes \d+-\d+\/\d+$/);
    const badRangeRes = await request(port, '/assets/phrases/startup_01.mp3', { headers: { Range: 'bytes=9999999-' } });
    assert.equal(badRangeRes.status, 416);
    assert.match(badRangeRes.headers['content-range'], /^bytes \*\/\d+$/);
    const emptyRangeRes = await request(port, '/assets/phrases/startup_01.mp3', { headers: { Range: 'bytes=-' } });
    assert.equal(emptyRangeRes.status, 416);
    assert.equal((await request(port, '/tests/vr_hub.test.mjs')).status, 404);
  } finally {
    await new Promise((r) => server.close(r));
  }
});
