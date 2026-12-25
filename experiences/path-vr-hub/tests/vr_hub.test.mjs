import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { readCode } from '../../path-vr-shared/node/read_code.mjs';
import { createBoothTimer, readBoothKiosk, recordCompletionStamp } from '../../path-vr-shared/workplace_app.mjs';
import { hintLanguage } from '../../path-vr-shared/app_hint_lang.mjs';
import * as hints from '../../path-vr-shared/hint_lang.mjs';
import { COPY, CARDS, LANGS, LANG_BUTTONS, pickLang, withLang, reserveHref, lobbySearch } from '../copy.mjs';
import { cardLinks, publicLobbyUrl, langAttr } from '../app.mjs';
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
import { BOOTH_SESSION_KEY, BOOTH_SLIDES, BOOTH_COPY, parseBoothConfig, visitorStorage, resetBoothStorage, withBoothParams } from '../booth_mode.mjs';
import { AUTOPLAY_GAP_MS, QUIZ_COPY, buildQuizRound, evaluateQuizPick } from '../phrase_quiz.mjs';
import {
  A4_W,
  A4_H,
  MINI_W,
  MINI_H,
  KIT_COPY,
  KIT_IDLE_PRESETS,
  buildKioskLaunchUrl,
  buildA4PosterModel,
  renderA4PosterCanvas,
  buildMiniCardModel,
  renderMiniCardCanvas
} from '../expo_kit.mjs';
import {
  DAILY_STORAGE_KEY,
  DAILY_WORKPLACES,
  DAILY_COPY,
  DAILY_CARD_W,
  DAILY_CARD_H,
  formatLocalDateKey,
  pickDailyWorkplace,
  shiftDateKey,
  readDailyState,
  writeDailyState,
  markDailyStep,
  recordDailyPhrasePlay,
  recordDailyQuizAnswer,
  syncDailyAuto,
  computeStreak,
  dailySummary,
  buildDailyCardModel,
  renderDailyCardCanvas,
  renderDailyCardBlob
} from '../daily_mission.mjs';
import {
  CLASSROOM_WEEKS,
  CLASSROOM_COPY,
  WORKSHEET_W,
  WORKSHEET_H,
  weekPhrases,
  buildPresentSlides,
  buildWeekWorksheetModel,
  renderWeekWorksheetCanvas,
  renderWeekWorksheetBlob,
  partnersHref
} from '../classroom_kit.mjs';
import { wrapLines, fitWrappedLines } from '../canvas_text.mjs';
import { createHubServer, parseRange, resolveRequestPath, DEFAULT_PORT } from '../server.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const DEVICE_VOICE = new RegExp(['speech', 'Synthesis'].join('') + '|' + ['Speech', 'Synthesis', 'Utterance'].join(''), 'i');
const BANNED = ['·', '—', '추천', '적합', '합격', '검증', '보장', '점수', '등급', 'WebXR', 'Three.js', 'Whisper', 'WASM'];
const HINT_LANG_KEYS = ['synk-path-airport-hint-lang', 'synk-path-medical-hint-lang', 'synk-path-kbeauty-hint-lang', 'synk-path-cafe-hint-lang', 'synk-path-startup-hint-lang'];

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

test('여섯 언어(ko, mn, en, vi, zh, uz)가 모든 모듈에서 같은 키를 갖고 빈 문구가 없다', () => {
  assert.deepEqual(LANGS, ['ko', 'mn', 'en', 'vi', 'zh', 'uz']);
  assert.deepEqual(Object.keys(COPY), LANGS);
  assert.deepEqual(LANG_BUTTONS.map((b) => b.label), ['KO', 'MN', 'EN', 'VI', 'ZH', 'UZ']);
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
    ['quiz', QUIZ_COPY],
    ['kit', KIT_COPY],
    ['share', SHARE_LABELS],
    ['daily', DAILY_COPY],
    ['classroom', CLASSROOM_COPY],
  ]) {
    const shape = keyShape(dict.ko);
    assert.deepEqual(Object.keys(dict), LANGS, `${label} 언어 목록`);
    for (const lang of LANGS) {
      assert.deepEqual(keyShape(dict[lang]), shape, `${label} ${lang}`);
      for (const s of strings(dict[lang])) assert.ok(typeof s === 'string' && s.trim().length > 0, `${label} ${lang} 빈 문구`);
    }
  }
});

test('한국어 확정 문구(8카드 + 30초 탐색기 + 완주 여권 + 표현 수첩 + 블라인드 퀴즈 + 현장 키트 + 현장 QR + 키오스크)가 그대로 있다', () => {
  const ko = COPY.ko;
  assert.equal(ko.title, 'SYNK PATH | 한국 일터 실사 VR');
  assert.equal(ko.cards.cafe.title, '카페 바리스타');
  assert.equal(ko.cards.startup.title, 'IT 스타트업 오피스');
  assert.equal(ko.cards.airport.title, '인천공항 체크인');
  assert.equal(ko.passport.title, '내 한국 일터 체험 여권');
  assert.equal(ko.qr.openBtn, '현장 QR');
  assert.equal(KIT_COPY.ko.openBtn, '현장 키트');
  assert.equal(DAILY_COPY.ko.title, '오늘의 5분 출근 미션');
  assert.equal(DAILY_COPY.ko.streakBadge, '연속 출근 {n}일 / 7일');
  assert.equal(DAILY_COPY.ko.cardFooter, '매일 5분 실전 루틴 | synk.im/path/vr/');
  assert.equal(CLASSROOM_COPY.ko.openBtn, '교실 수업');
  assert.equal(CLASSROOM_COPY.ko.weekTitles.week4, '4주차: 긴급 대응과 면접 마무리 (인천공항과 돌봄 면접)');
  assert.deepEqual(CLASSROOM_COPY.ko.wsCheckLabels, ['듣기', '0.8배속 따라 말하기', '실사 VR 완주']);
  const html = read('index.html');
  for (const s of [
    ko.h1, ko.lead, ko.passport.title, ko.passport.saveBtn, ko.passport.shareBtn,
    ko.qr.openBtn, ko.qr.title, KIT_COPY.ko.openBtn, KIT_COPY.ko.modalTitle, KIT_COPY.ko.a4Btn, KIT_COPY.ko.miniBtn,
    PHRASEBOOK_COPY.ko.title, PHRASEBOOK_COPY.ko.speedSlow, QUIZ_COPY.ko.autoPlayBtn, QUIZ_COPY.ko.modeQuizBtn,
    EXPLORER_COPY.ko.title, EXPLORER_COPY.ko.saveCardBtn, BOOTH_COPY.ko.barBadge,
    DAILY_COPY.ko.eyebrow, DAILY_COPY.ko.title, DAILY_COPY.ko.sub, DAILY_COPY.ko.todayJobLabel,
    DAILY_COPY.ko.step1Title, DAILY_COPY.ko.step1Btn, DAILY_COPY.ko.step2Title, DAILY_COPY.ko.step2Btn,
    DAILY_COPY.ko.step3Title, DAILY_COPY.ko.step3Btn, DAILY_COPY.ko.stepTodo, DAILY_COPY.ko.saveCardBtn, DAILY_COPY.ko.shareCardBtn,
    CLASSROOM_COPY.ko.openBtn, CLASSROOM_COPY.ko.partnersBtn, CLASSROOM_COPY.ko.modalTitle, CLASSROOM_COPY.ko.modalSub,
    CLASSROOM_COPY.ko.weekTitles.week1, CLASSROOM_COPY.ko.weekFlow, CLASSROOM_COPY.ko.presentBtn, CLASSROOM_COPY.ko.worksheetBtn,
    CLASSROOM_COPY.ko.slidePlayBtn, CLASSROOM_COPY.ko.slideSlowBtn, CLASSROOM_COPY.ko.slideToggleTrBtn,
    CLASSROOM_COPY.ko.slidePrevBtn, CLASSROOM_COPY.ko.slideNextBtn, CLASSROOM_COPY.ko.slideQrHint, CLASSROOM_COPY.ko.slideExitBtn,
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
    'phrase_quiz.mjs': read('phrase_quiz.mjs'),
    'expo_kit.mjs': read('expo_kit.mjs'),
    'share_kit.mjs': read('share_kit.mjs'),
    'daily_mission.mjs': read('daily_mission.mjs'),
    'classroom_kit.mjs': read('classroom_kit.mjs'),
    'canvas_text.mjs': read('canvas_text.mjs'),
    'index.html': read('index.html'),
    'README.md': read('README.md'),
    'style.css content': (read('style.css').match(/content:\s*(?:'[^']*'|"[^"]*")/g) || []).join('\n'),
    COPY: JSON.stringify(COPY),
    PHRASES: JSON.stringify(PHRASES),
    PHRASEBOOK_COPY: JSON.stringify(PHRASEBOOK_COPY),
    EXPLORER_COPY: JSON.stringify(EXPLORER_COPY),
    BOOTH_COPY: JSON.stringify(BOOTH_COPY),
    QUIZ_COPY: JSON.stringify(QUIZ_COPY),
    KIT_COPY: JSON.stringify(KIT_COPY),
    SHARE_LABELS: JSON.stringify(SHARE_LABELS),
    DAILY_COPY: JSON.stringify(DAILY_COPY),
    CLASSROOM_COPY: JSON.stringify(CLASSROOM_COPY)
  };
  for (const [name, blob] of Object.entries(blobs)) {
    for (const bad of BANNED) assert.equal(blob.includes(bad), false, `${name}: ${bad}`);
  }
  for (const rel of [
    'index.html', 'app.mjs', 'copy.mjs', 'passport_card.mjs', 'phrases_data.mjs', 'phrase_card.mjs',
    'shadow_recorder.mjs', 'explorer_data.mjs', 'explorer_card.mjs', 'booth_mode.mjs',
    'phrase_quiz.mjs', 'expo_kit.mjs', 'qr_svg.mjs', 'share_kit.mjs', 'server.mjs', 'style.css', 'README.md',
    'daily_mission.mjs', 'classroom_kit.mjs', 'canvas_text.mjs'
  ]) {
    assert.equal(DEVICE_VOICE.test(read(rel)), false, `기기 음성: ${rel}`);
  }
});

test('여덟 카드가 대칭 4x2 주소로 이어지고 그림, 9종 OG 자산이 있다', () => {
  assert.deepEqual(CARDS.map((c) => [c.id, c.href]), [
    ['hotel', '/path/workday/'],
    ['trade', '/path/trade/'],
    ['medical', '/path/medical/'],
    ['kbeauty', '/path/kbeauty/'],
    ['cafe', '/path/cafe/'],
    ['startup', '/path/startup/'],
    ['airport', '/path/airport/'],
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
  for (const og of ['og-vr-hub.png', 'og-hotel.png', 'og-trade.png', 'og-medical.png', 'og-kbeauty.png', 'og-cafe.png', 'og-startup.png', 'og-airport.png', 'og-care.png']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'assets', 'og', og)), `OG 없음: ${og}`);
  }
});

test('완주 스탬프 여권 집계(7일터 + 면접)와 1080x1350 PNG 카드 생성, 서버 전송 없음', async () => {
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
  assert.equal(careOnlyModel.countLabel, '0 / 7 + 면접');
  assert.equal(careOnlyModel.subline, COPY.ko.passport.subCareOnly);
  assert.equal(passportCountText(passportSummary(readStamps(fakeStorage)), COPY.en.passport), '0 / 7 + Interview');
  assert.equal(passportSubtitle(passportSummary(readStamps(fakeStorage)), COPY.en.passport), COPY.en.passport.subCareOnly);

  for (const id of ['hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'airport']) {
    writeStamp(id, { doneAt: '2026-12-08' }, fakeStorage);
  }
  const sAll = readStamps(fakeStorage);
  assert.equal(passportSummary(sAll).count, 7);
  assert.equal(passportSummary(sAll).allDone, true);
  assert.equal(passportSummary(sAll).careDone, true);

  const model = buildPassportCardModel({ stamps: sAll, lang: 'en', date: new Date(2026, 11, 8) });
  assert.equal(model.width, PASSPORT_W);
  assert.equal(model.height, PASSPORT_H);
  assert.equal(model.filename, 'synk-path-passport-20261208.png');
  assert.equal(model.title, COPY.en.passport.cardFullTitle);
  assert.equal(model.items.length, 8);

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

test('일터 표현 수첩: 8일터 24문장, 24개 체험 장면 MP3, 0.8배속과 섀도잉 녹음기, 1080x1350 요약 카드', async () => {
  assert.equal(PHRASES.length, 24);
  assert.deepEqual(PHRASE_WORKPLACES, ['all', 'hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'airport', 'care']);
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
  assert.equal(sheetAll.items.length, 8);
  assert.equal(sheetAll.practicedCount, 2);
  assert.match(sheetAll.sub, /Shadowed 2 \/ 24/);
  assert.equal(sheetAll.filename, 'synk-path-phrases-all-20261208.png');
  assert.match(sheetAll.footer[0], /Review with scene voice clips \| synk\.im\/path\/vr\/\?lang=en#phrasebook/);
  for (const l of LANGS) {
    for (const id of ['hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'airport', 'care']) {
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

test('30초 첫 일터 탐색기: 결정적 2곳 매칭, 한국 첫 출근 카드 1080x1350 PNG + QR', () => {
  // 6차 F4: 인천공항이 1순위로 나와도 어긋나지 않게 카드 이름을 한국으로 넓힌다.
  const CARD_NAMES = {
    ko: { saveCardBtn: '한국 첫 출근 카드 저장', cardTitle: '나의 한국 첫 출근 카드', cardSavedToast: '한국 첫 출근 카드를 저장했습니다', cardSharedToast: '한국 첫 출근 카드를 공유했습니다' },
    mn: { saveCardBtn: 'Солонгосын анхны ажлын карт хадгалах', cardTitle: 'Миний Солонгосын анхны ажлын карт', cardSavedToast: 'Солонгосын анхны ажлын картыг хадгаллаа', cardSharedToast: 'Солонгосын анхны ажлын картыг хуваалцлаа' },
    en: { saveCardBtn: 'Save Korea First-Day Card PNG', cardTitle: 'My Korea First-Day Card', cardSavedToast: 'Saved your Korea First-Day Card', cardSharedToast: 'Shared your Korea First-Day Card' },
    vi: { saveCardBtn: 'Lưu thẻ ngày đầu tại Hàn Quốc', cardTitle: 'Thẻ ngày đầu đi làm tại Hàn Quốc', cardSavedToast: 'Đã lưu thẻ ngày đầu tại Hàn Quốc', cardSharedToast: 'Đã chia sẻ thẻ ngày đầu tại Hàn Quốc' },
    zh: { saveCardBtn: '保存韩国首日上班卡', cardTitle: '我的韩国首日上班卡', cardSavedToast: '已保存韩国首日上班卡', cardSharedToast: '已分享韩国首日上班卡' },
    uz: { saveCardBtn: 'Koreyadagi birinchi ish kuni kartasini saqlash', cardTitle: 'Mening Koreyadagi birinchi ish kunim kartasi', cardSavedToast: 'Koreyadagi birinchi ish kuni kartasi saqlandi', cardSharedToast: 'Koreyadagi birinchi ish kuni kartasi ulashildi' }
  };
  for (const lang of LANGS) {
    for (const [key, want] of Object.entries(CARD_NAMES[lang])) assert.equal(EXPLORER_COPY[lang][key], want, `${lang}.${key}`);
    for (const key of ['saveCardBtn', 'cardTitle', 'cardSavedToast', 'cardSharedToast']) {
      assert.doesNotMatch(EXPLORER_COPY[lang][key], /서울|Seoul|Сөүл|首尔|Seul/, `${lang}.${key}에 서울이 남음`);
    }
  }
  assert.match(read('index.html'), /<button id="btn-save-explorer"[^>]*>한국 첫 출근 카드 저장<\/button>/);
  assert.match(read('explorer_card.mjs').split('\n')[0], /"My Korea First-Day Card"/);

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

  const airport = matchWorkplaces({ who: 'guests', moment: 'solve', space: 'gangnam' });
  assert.equal(airport.complete, true);
  assert.equal(airport.picks[0], 'airport');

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
  assert.deepEqual(parseBoothConfig(''), { enabled: false, idleSec: 30, startAttract: false, baseLang: 'ko' });
  assert.deepEqual(parseBoothConfig('?booth=1'), { enabled: true, idleSec: 30, startAttract: false, baseLang: 'ko' });
  assert.deepEqual(parseBoothConfig('?booth=1&idle=5&attract=1'), { enabled: true, idleSec: 10, startAttract: true, baseLang: 'ko' });
  assert.deepEqual(parseBoothConfig('?booth=1&idle=999'), { enabled: true, idleSec: 300, startAttract: false, baseLang: 'ko' });
  assert.equal(BOOTH_SLIDES.length, 7);
  for (const s of BOOTH_SLIDES) {
    assert.ok(fs.existsSync(path.join(ROOT, s.img)), `부스 슬라이드 그림 없음: ${s.img}`);
  }
  const mem = new Map([
    [STAMP_STORAGE_KEY, '{"hotel":{"doneAt":"2026-12-08"}}'],
    [PRACTICED_STORAGE_KEY, '{"hotel_01":{"at":"2026-12-08"}}'],
    [DAILY_STORAGE_KEY, '{"completedDates":["2026-12-08"]}'],
    ['unrelated-key', 'keep-me']
  ]);
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k)
  };
  for (const key of HINT_LANG_KEYS) mem.set(key, 'vi');
  assert.equal(resetBoothStorage(fakeStorage), true);
  assert.equal(mem.has(STAMP_STORAGE_KEY), false);
  assert.equal(mem.has(PRACTICED_STORAGE_KEY), false);
  assert.equal(mem.has(DAILY_STORAGE_KEY), false);
  for (const key of HINT_LANG_KEYS) assert.equal(mem.has(key), false, `6차 F1: 앞 손님 힌트 언어 ${key}도 비운다`);
  assert.equal(mem.get('unrelated-key'), 'keep-me');
  // C1, C2, C3, C4 + Fable F1 regressions (sessionStorage booth continuity across workplace visits)
  const sessMap = new Map();
  const fakeSession = {
    getItem: (k) => (sessMap.has(k) ? sessMap.get(k) : null),
    setItem: (k, v) => sessMap.set(k, String(v)),
    removeItem: (k) => sessMap.delete(k)
  };
  assert.deepEqual(parseBoothConfig('?booth=1&idle=25', fakeSession), { enabled: true, idleSec: 25, startAttract: false, baseLang: 'ko' });
  assert.ok(sessMap.has(BOOTH_SESSION_KEY));
  assert.equal(JSON.parse(sessMap.get(BOOTH_SESSION_KEY)).baseLang, 'ko', '6차 F1: 키오스크 기본 언어를 세션에 함께 저장');
  // Returning from a workplace to /path/vr/ without ?booth=1 keeps kiosk mode enabled
  assert.deepEqual(parseBoothConfig('', fakeSession), { enabled: true, idleSec: 25, startAttract: false, baseLang: 'ko' });
  assert.equal(withBoothParams('/path/startup/?lang=en', { enabled: true, idleSec: 25 }), '/path/startup/?lang=en&booth=1&idle=25');
  assert.equal(cardLinks('ko', { enabled: true, idleSec: 30 }).startup, '/path/startup/?booth=1');
  assert.equal(publicLobbyUrl('en'), 'https://synk.im/path/vr/?lang=en', 'F1: 손님 휴대폰용 QR 주소에는 booth=1을 넣지 않는다');
  // Explicit ?booth=0 exits kiosk mode and clears session
  assert.deepEqual(parseBoothConfig('?booth=0', fakeSession), { enabled: false, idleSec: 30, startAttract: false, baseLang: 'ko' });
  assert.equal(parseBoothConfig('?booth=1&lang=zh', memSession()).baseLang, 'zh', '중국어 키오스크 기본 언어');
  assert.equal(parseBoothConfig('?booth=1&lang=uz', memSession()).baseLang, 'uz', '우즈베크어 키오스크 기본 언어');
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
  assert.match(appSrc, /from '\.\/copy\.mjs\?v=6'/, 'F1: 하위 모듈 캐시 갱신 토큰 v=6');
  assert.match(appSrc, /from '\.\/phrase_quiz\.mjs\?v=6'/, '블라인드 퀴즈 모듈 캐시 토큰 v=6');
  assert.match(appSrc, /from '\.\/expo_kit\.mjs\?v=6'/, '현장 키트 모듈 캐시 토큰 v=6');
  assert.match(appSrc, /from '\.\/daily_mission\.mjs\?v=6'/, '출근 미션 모듈 캐시 토큰 v=6');
  assert.match(appSrc, /from '\.\/classroom_kit\.mjs\?v=6'/, '교실 수업 모듈 캐시 토큰 v=6');
  assert.match(appSrc, /e\.key === 'Tab'/, 'D6: QR 모달 포커스 트랩');
  assert.match(appSrc, /filterBox\.setAttribute\('aria-label', pb\.filterAriaLabel\)/, 'D7: 필터 aria-label 다국어');
  assert.equal(appSrc.includes("playBtn.setAttribute('aria-pressed'"), false, 'D8: 멈추기 토글 이중부정 제거');
  assert.match(appSrc, /res\.mode === 'link-copied'/, 'D4: link-copied 분기 처리');
  assert.match(appSrc, /res\.mode === 'error'/, 'D4: error 분기 처리');
  assert.equal(/했어요|링크를/.test(JSON.stringify(COPY.ko.passport) + JSON.stringify(COPY.ko.qr) + JSON.stringify(SHARE_LABELS.ko) + JSON.stringify(EXPLORER_COPY.ko) + JSON.stringify(QUIZ_COPY.ko) + JSON.stringify(KIT_COPY.ko)), false, 'D10: 합쇼체와 주소 용어 통일');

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

test('연속 듣기와 블라인드 듣기 퀴즈: 결정적 5문장 출제, 단일 일터 3문장 출제, 비평가형 피드백', () => {
  assert.equal(AUTOPLAY_GAP_MS, 2000);
  const roundAll = buildQuizRound({ phrases: PHRASES, workplace: 'all', lang: 'ko', seed: 7 });
  assert.equal(roundAll.length, 5);
  for (const q of roundAll) {
    assert.equal(q.choices.length, 3);
    assert.ok(q.choices.some((c) => c.id === q.correctId));
    assert.equal(new Set(q.choices.map((c) => c.id)).size, 3);
  }
  const first = roundAll[0];
  assert.equal(evaluateQuizPick(first, first.correctId).correct, true);
  const wrongId = first.choices.find((c) => c.id !== first.correctId).id;
  assert.equal(evaluateQuizPick(first, wrongId).correct, false);

  const airportRound = buildQuizRound({ phrases: PHRASES, workplace: 'airport', lang: 'mn', seed: 3 });
  assert.equal(airportRound.length, 3);
  for (const q of airportRound) {
    assert.equal(q.phrase.workplace, 'airport');
    assert.equal(q.choices.length, 3);
  }
  const appSrc = read('app.mjs');
  assert.match(appSrc, /autoPlayActive \|\| autoPlayTimer/, '연속 듣기 중 키오스크 유휴 전환 보류');
});

test('박람회와 어학당 현장 키트: A4 포스터(1240x1754), 미니 QR 카드(1050x600), 키오스크 주소 생성기', () => {
  assert.deepEqual([...KIT_IDLE_PRESETS], [15, 30, 60, 120]);
  assert.equal(
    buildKioskLaunchUrl({ lang: 'ko', idleSec: 30, startAttract: true }),
    'https://synk.im/path/vr/?booth=1&attract=1'
  );
  assert.equal(
    buildKioskLaunchUrl({ lang: 'mn', idleSec: 60, startAttract: false }),
    'https://synk.im/path/vr/?booth=1&lang=mn&idle=60'
  );
  assert.equal(
    buildKioskLaunchUrl({ lang: 'vi', idleSec: 999, startAttract: true }),
    'https://synk.im/path/vr/?booth=1&lang=vi&idle=300&attract=1'
  );
  const a4 = buildA4PosterModel({ lang: 'vi', date: new Date(2026, 11, 8) });
  assert.equal(a4.width, A4_W);
  assert.equal(a4.height, A4_H);
  assert.equal(a4.jobs.length, 8);
  assert.equal(a4.filename, 'synk-path-a4-poster-vi-20261208.png');
  const { doc: a4Doc, calls: a4Calls } = mockCanvasDoc();
  const a4Canvas = renderA4PosterCanvas(a4, a4Doc);
  assert.equal(a4Canvas.width, 1240);
  assert.equal(a4Canvas.height, 1754);
  assert.ok(a4Calls.length >= 20);

  const mini = buildMiniCardModel({ lang: 'mn', date: new Date(2026, 11, 8) });
  assert.equal(mini.width, MINI_W);
  assert.equal(mini.height, MINI_H);
  assert.equal(mini.filename, 'synk-path-mini-card-mn-20261208.png');
  const { doc: miniDoc, calls: miniCalls } = mockCanvasDoc();
  const miniCanvas = renderMiniCardCanvas(mini, miniDoc);
  assert.equal(miniCanvas.width, 1050);
  assert.equal(miniCanvas.height, 600);
  assert.ok(miniCalls.length >= 6);
  assert.equal(/\bfetch\(|XMLHttpRequest|sendBeacon/.test(read('expo_kit.mjs')), false, '현장 키트 서버 전송 없음');
});

test('?lang= 전파: 한국어는 깨끗한 주소, 다른 언어는 8카드와 사전예약에 붙는다', () => {
  assert.deepEqual(cardLinks('ko'), {
    hotel: '/path/workday/',
    trade: '/path/trade/',
    medical: '/path/medical/',
    kbeauty: '/path/kbeauty/',
    cafe: '/path/cafe/',
    startup: '/path/startup/',
    airport: '/path/airport/',
    care: '/path/interview/film/rehearsal.html'
  });
  assert.deepEqual(cardLinks('mn'), {
    hotel: '/path/workday/?lang=mn',
    trade: '/path/trade/?lang=mn',
    medical: '/path/medical/?lang=mn',
    kbeauty: '/path/kbeauty/?lang=mn',
    cafe: '/path/cafe/?lang=mn',
    startup: '/path/startup/?lang=mn',
    airport: '/path/airport/?lang=mn',
    care: '/path/interview/film/rehearsal.html?lang=mn'
  });
  for (const lang of LANGS) assert.equal(reserveHref(lang), `/reserve/path/?from=path-vr-hub&lang=${lang}`);
  assert.equal(lobbySearch('?lang=vi', 'mn'), '?lang=mn');
});

test('CSP media-src/blob 허용, 버전 토큰 ?v=6, 인라인 스크립트와 스타일 없음, 글자 대비 4.5:1', () => {
  const html = read('index.html');
  assert.match(html, /img-src 'self' data: blob:/);
  assert.match(html, /media-src 'self' blob:/);
  assert.match(html, /href="style\.css\?v=6"/);
  assert.match(html, /src="app\.mjs\?v=6"/);
  assert.doesNotMatch(html, /\?v=[0-57-9]/, 'index.html에 옛 토큰 없음');
  for (const file of fs.readdirSync(ROOT).filter((f) => f.endsWith('.mjs') && f !== 'server.mjs')) {
    const src = read(file);
    const rel = [...src.matchAll(/(?:from|import)\s*\(?\s*'(\.\/[^']+)'/g)].map((m) => m[1]);
    for (const spec of rel) assert.match(spec, /\.mjs\?v=6$/, `${file}: ${spec} 토큰 v=6`);
  }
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
    ['#ffffff', '#0b0b0b', '검정 무대 제목'],
    ['#a8a8a8', '#0b0b0b', '검정 무대 받침'],
    ['#0a0a0a', '#ffffff', '흰 지면 본문'],
    ['#2b2b2b', '#ffffff', '카드 설명'],
    ['#595959', '#ffffff', '카드 장소'],
    ['#ffffff', '#0a0a0a', '순흑 버튼'],
    ['#0a0a0a', '#fed027', '포인트 반전 버튼'],
    ['#fed027', '#0a0a0a', '완료 도장과 발표 번역'],
    ['#0a0a0a', '#f5f5f5', '연회 지면 본문'],
    ['#595959', '#f5f5f5', '연회 지면 보조'],
    ['#8f1d1d', '#fff3f3', '오답 안내'],
    ['#ffffff', '#0b0b0b', '발표 대사']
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
      ['/phrase_quiz.mjs', /javascript/],
      ['/expo_kit.mjs', /javascript/],
      ['/qr_svg.mjs', /javascript/],
      ['/share_kit.mjs', /javascript/],
      ['/daily_mission.mjs', /javascript/],
      ['/classroom_kit.mjs', /javascript/],
      ['/canvas_text.mjs', /javascript/],
      ['/assets/cards/airport.webp', /image\/webp/],
      ['/assets/og/og-airport.png', /image\/png/],
      ['/assets/phrases/airport_01.mp3', /audio\/mpeg/]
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

test('5차 회귀(F3): 키오스크 주소 생성기는 빈 경로나 null 경로에서도 /path/vr/로 돌아간다', () => {
  assert.equal(buildKioskLaunchUrl({ pathname: '' }), 'https://synk.im/path/vr/?booth=1&attract=1');
  assert.equal(buildKioskLaunchUrl({ pathname: null }), 'https://synk.im/path/vr/?booth=1&attract=1');
});

test('5차 회귀(G1): 단일 일터 퀴즈는 세 보기 모두 같은 일터 문장으로 낸다', () => {
  const round = buildQuizRound({ phrases: PHRASES, workplace: 'airport', lang: 'mn', seed: 3 });
  assert.ok(round.length > 0);
  for (const q of round) {
    assert.equal(q.choices.length, 3);
    for (const c of q.choices) assert.equal(c.workplace, 'airport');
  }
});

test('5차 회귀(F2): 몽골어 미니 QR 카드 제목은 말줄임 없이 글자 크기를 줄여 두 줄에 모두 그린다', () => {
  const calls = [];
  const ctx = new Proxy({
    font: '20px sans-serif',
    measureText(s) {
      const px = Number((/(\d+)px/.exec(this.font) || [0, 20])[1]);
      return { width: [...String(s)].length * px * 0.6 };
    },
    fillText(text, x, y) { calls.push({ text: String(text), x, y, font: this.font }); },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; }
  }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const doc = {
    fonts: { ready: Promise.resolve() },
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx, toBlob: (cb) => cb({ size: 1 }) })
  };
  const mini = buildMiniCardModel({ lang: 'mn', date: new Date(2026, 11, 8) });
  renderMiniCardCanvas(mini, doc);
  const titleLines = calls.filter((c) => /^800 /.test(c.font) && c.x === 64 && c.y >= 176 && c.y < 300);
  assert.equal(titleLines.length, 2);
  assert.equal(titleLines.some((c) => c.text.includes('…')), false, '제목 말줄임 없음');
  assert.equal(titleLines.map((c) => c.text).join(' '), mini.title.replace(/\s+/g, ' ').trim());
  const px = Number(/800 (\d+)px/.exec(titleLines[0].font)[1]);
  assert.ok(px < 44 && px >= 28, `제목 글자 크기 축소: ${px}px`);
  assert.equal(titleLines[1].y - titleLines[0].y, Math.round(px * 1.28));
});

function memSession() {
  const map = new Map();
  return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

test('6차 회귀(F1): 키오스크 기본 언어는 손님이 바꾼 언어로 덮이지 않고 다음 손님 때 되돌아온다', () => {
  const ses = memSession();
  const savedLang = () => JSON.parse(ses.map.get(BOOTH_SESSION_KEY)).baseLang;
  assert.equal(parseBoothConfig('?booth=1', ses).baseLang, 'ko');
  assert.equal(savedLang(), 'ko');
  // 손님이 로비에서 VI를 고르고 일터에 다녀오면 카드 링크가 ?lang=vi&booth=1로 돌아온다.
  const back = parseBoothConfig('?lang=vi&booth=1', ses);
  assert.equal(back.enabled, true);
  assert.equal(back.baseLang, 'ko', '손님의 ?lang=vi가 부스 기본 언어를 덮지 않는다');
  assert.equal(savedLang(), 'ko');
  assert.equal(parseBoothConfig('?lang=vi', ses).baseLang, 'ko', 'booth 없이 돌아와도 세션 기본 언어 그대로');
  // 직원이 새 대기 주소로 열면 기본 언어를 새로 정한다.
  const staff = parseBoothConfig('?booth=1&lang=mn&attract=1', ses);
  assert.deepEqual(staff, { enabled: true, idleSec: 30, startAttract: true, baseLang: 'mn' });
  assert.equal(savedLang(), 'mn');
  assert.equal(parseBoothConfig('?lang=en&booth=1', ses).baseLang, 'mn');
  // 일터 앱의 유휴 복귀 주소(/path/vr/?booth=1&attract=1&lang=mn)도 같은 기본 언어를 다시 세운다.
  assert.equal(parseBoothConfig('?booth=1&attract=1&lang=mn', ses).baseLang, 'mn');
  // 세션이 비어 있으면 주소의 lang, 없으면 hint, 모르는 값은 한국어.
  assert.equal(parseBoothConfig('?booth=1&hint=en', memSession()).baseLang, 'en');
  assert.equal(parseBoothConfig('?booth=1&lang=zz', memSession()).baseLang, 'ko');

  const hubApp = read('app.mjs');
  const resetBody = hubApp.slice(hubApp.indexOf('function resetForNextVisitor('), hubApp.indexOf('function isVisitorActiveMedia('));
  assert.match(resetBody, /boothCfg\?\.enabled && boothCfg\.baseLang/);
  assert.match(resetBody, /lang = pickLang\(boothCfg\.baseLang\);/);
  assert.match(resetBody, /applyLang\(document, lang\);/);
  assert.ok(resetBody.includes('history.replaceState(null, \'\', `${location.pathname}${lobbySearch(location.search, lang)}${location.hash}`)'), '주소창 ?lang=도 기본 언어로 복구');
  const attractBody = hubApp.slice(hubApp.indexOf('function openBoothAttract('), hubApp.indexOf('function closeBoothAttract('));
  const resetAt = attractBody.indexOf('resetForNextVisitor({ showNotice: false })');
  assert.ok(resetAt > 0 && resetAt < attractBody.indexOf('renderBoothUi()'), '대기 화면은 기본 언어로 되돌린 뒤 그린다');
});

test('6차 회귀(F2): 일곱 일터 앱 모두 헤드셋 보기 중 유휴 복귀를 미루고 키오스크 기본 언어로 돌아간다', () => {
  const APPS = {
    'path-vr-expo': 'v=4',
    'path-trade-vr': 'v=4',
    'path-medical-vr': 'v=4',
    'path-kbeauty-vr': 'v=4',
    'path-cafe-vr': 'v=3',
    'path-startup-vr': 'v=2',
    'path-airport-vr': null
  };
  for (const [dir, ver] of Object.entries(APPS)) {
    const src = readCode(path.join(ROOT, '..', dir, 'src', 'app.mjs'));
    assert.match(src, /xrPresenting: false/, `${dir}: ui.xrPresenting`);
    const declAt = src.indexOf('let touchBoothIdle = () => {};');
    assert.ok(declAt > 0 && declAt < src.indexOf('onXrState:'), `${dir}: 무대를 만들기 전에 touchBoothIdle 선언`);
    assert.match(src, /ui\.xrPresenting = Boolean\(presenting\);\s*touchBoothIdle\(\);/, `${dir}: onXrState 갱신`);
    assert.match(src, /const isMediaBusy = \(\) => Boolean\(ui\.xrPresenting \|\| /, `${dir}: 헤드셋 보기 중 복귀 보류`);
    assert.match(src, /function handleProp\(id\) \{\s*touchBoothIdle\(\);/, `${dir}: handleProp 타이머 갱신`);
    assert.match(src, /function handleXrAction\(id\) \{\s*touchBoothIdle\(\);/, `${dir}: handleXrAction 타이머 갱신`);
    assert.match(src, /touchBoothIdle = scheduleBoothReturn;/, `${dir}: 유휴 타이머 연결`);
    assert.match(src, /const baseLang = saved\?\.enabled && saved\?\.baseLang\s*\? normalizeLang\(saved\.baseLang\)/, `${dir}: 세션 기본 언어 유지`);
    assert.match(src, /JSON\.stringify\(\{ enabled: true, idleSec, baseLang \}\)/, `${dir}: 기본 언어 저장`);
    assert.match(src, /q\.set\('lang', boothKiosk\.baseLang\)/, `${dir}: 기본 언어로 복귀`);
    assert.doesNotMatch(src, /q\.set\('lang', ui\.lang\)/, `${dir}: 손님 언어로 복귀하지 않음`);
    assert.match(src, /for \(const key of ALL_HINT_LANG_KEYS\) sessionStorage\.removeItem\(key\);/, `${dir}: 부스 탭의 힌트 언어 키 정리`);
    assert.doesNotMatch(src, /localStorage\.removeItem\(/, `${dir}: 일반 이용 기록 보존`);
    for (const key of HINT_LANG_KEYS) {
      if (dir === 'path-airport-vr' && key === 'synk-path-airport-hint-lang') continue;
      assert.ok(src.includes(`'${key}'`), `${dir}: ${key}`);
    }
    if (/function storeLang\(/.test(src)) assert.match(src, /if \(remember\) storeLang\(ui\.lang, boothKiosk\);/, `${dir}: 부스의 언어 선택 분리`);
    if (ver) {
      // 다른 회차가 일터 앱 토큰을 올려도 깨지지 않게, 적어도 이 버전 이상인지만 본다.
      const got = /src="src\/app\.mjs\?v=(\d+)"/.exec(fs.readFileSync(path.join(ROOT, '..', dir, 'index.html'), 'utf8'));
      assert.ok(got && Number(got[1]) >= Number(ver.slice(2)), `${dir}: 버전 토큰 ${ver} 이상`);
    }
  }
});

test('6차 회귀(F3): 로비 8카드 사진은 스크롤 직후 비지 않게 바로 디코딩한다', () => {
  const html = read('index.html');
  const cards = html.split('<article class="hub-card').slice(1);
  assert.equal(cards.length, 8);
  for (const card of cards) {
    const img = /<img [^>]*>/.exec(card)?.[0] || '';
    assert.match(img, /src="assets\/cards\/[a-z]+\.webp"/);
    assert.match(img, /decoding="sync"/);
  }
  assert.doesNotMatch(html, /decoding="async"/);
});

function memStorage(entries = []) {
  const map = new Map(entries);
  return { map, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
}

function installBrowserValue(t, key, descriptor) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, ...descriptor });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, key, previous);
    else delete globalThis[key];
  });
}

test('부스에서 일터와 로비를 오가고 10초간 쉬어도 일반 기록과 언어는 그대로 남는다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const local = memStorage(HINT_LANG_KEYS.map((key) => [key, 'vi']));
  const tab = memStorage([['unrelated', 'keep']]);
  const page = { search: '', replace(url) { this.redirect = url; } };
  installBrowserValue(t, 'localStorage', { value: local });
  installBrowserValue(t, 'sessionStorage', { value: tab });
  installBrowserValue(t, 'location', { value: page });
  installBrowserValue(t, 'document', { value: { querySelectorAll: () => [] } });
  const lang = hintLanguage({ hints: { ...hints, LANG_STORAGE_KEY: HINT_LANG_KEYS[0] } });
  recordCompletionStamp('hotel');
  markPracticed('hotel_01');
  recordDailyQuizAnswer({ storage: local });
  const original = new Map(local.map);
  assert.equal(lang.fields(null).lang, 'vi');

  page.search = '?booth=1&idle=10';
  const kiosk = readBoothKiosk(new URLSearchParams(page.search), hints.normalizeLang);
  const storage = visitorStorage(parseBoothConfig(page.search));
  assert.equal(storage, tab);
  assert.deepEqual(readStamps(), {});
  assert.deepEqual(readPracticed(), {});
  assert.equal(lang.fields(kiosk).lang, 'ko');
  recordCompletionStamp('airport', {}, kiosk);
  writeStamp('cafe');
  markPracticed('cafe_01');
  recordDailyQuizAnswer({ storage });
  const controls = lang.create({
    job: { view: {} }, boothKiosk: kiosk, ui: { captions: true }, state: { snapshot: () => ({}) },
    $: (id) => id === 'lang-help' ? {} : null, syncCaption() {}
  });
  controls.handle.setLang('mn');
  page.search = '';
  assert.equal(lang.fields(kiosk).lang, 'mn');
  assert.deepEqual(Object.keys(readStamps()), ['cafe', 'airport']);
  assert.deepEqual(Object.keys(readPracticed()), ['cafe_01']);
  assert.deepEqual(local.map, original);
  const schedule = createBoothTimer(kiosk, () => false);
  schedule();
  t.mock.timers.tick(9999);
  assert.ok(tab.getItem(STAMP_STORAGE_KEY));
  assert.ok(tab.getItem(DAILY_STORAGE_KEY));
  t.mock.timers.tick(1);
  assert.equal(page.redirect, '/path/vr/?booth=1&attract=1&idle=10');
  assert.deepEqual([...tab.map.keys()], ['unrelated', BOOTH_SESSION_KEY]);
  assert.deepEqual(local.map, original);

  writeStamp('medical');
  markPracticed('medical_01');
  recordDailyQuizAnswer({ storage });
  assert.ok(tab.getItem(DAILY_STORAGE_KEY));
  controls.handle.setLang('en');
  assert.ok(resetBoothStorage());
  assert.equal(tab.getItem(DAILY_STORAGE_KEY), null);
  assert.deepEqual([...tab.map.keys()], ['unrelated', BOOTH_SESSION_KEY]);
  assert.deepEqual(local.map, original);
  page.search = '?booth=0';
  assert.equal(visitorStorage(parseBoothConfig(page.search)), local);
  assert.deepEqual(Object.keys(readStamps()), ['hotel']);
  assert.deepEqual(Object.keys(readPracticed()), ['hotel_01']);
});

test('부스 탭 저장소가 차단되어도 일반 이용자 저장소를 열지 않는다', (t) => {
  let accesses = 0;
  installBrowserValue(t, 'location', { value: { search: '?booth=1&idle=10' } });
  installBrowserValue(t, 'sessionStorage', { get() { throw Error('blocked'); } });
  installBrowserValue(t, 'localStorage', { get() { accesses++; return memStorage(); } });
  assert.deepEqual(readStamps(), {});
  assert.deepEqual(readPracticed(), {});
  assert.equal(writeStamp('airport'), null);
  assert.equal(markPracticed('airport_01'), null);
  assert.equal(resetBoothStorage(), false);
  recordCompletionStamp('airport', {}, { enabled: true });
  assert.equal(accesses, 0);
});

test('오늘의 5분 출근 미션: 날짜별 일터 결정적 순환과 일곱 실사 일터 순회', () => {
  assert.equal(DAILY_STORAGE_KEY, 'synk-path-vr-daily');
  assert.deepEqual([...DAILY_WORKPLACES], ['hotel', 'trade', 'medical', 'kbeauty', 'cafe', 'startup', 'airport']);
  assert.equal(formatLocalDateKey(new Date(2026, 11, 9)), '2026-12-09');
  assert.equal(shiftDateKey('2026-12-31', 1), '2027-01-01');
  assert.equal(shiftDateKey('2027-03-01', -1), '2027-02-28');
  assert.equal(pickDailyWorkplace('2026-12-09'), pickDailyWorkplace('2026-12-09'), '같은 날은 같은 일터');
  const week = Array.from({ length: 7 }, (_, i) => pickDailyWorkplace(shiftDateKey('2026-12-09', i)));
  assert.equal(new Set(week).size, 7, '7일 동안 일곱 일터를 한 번씩');
  for (let i = 0; i < 6; i++) {
    const a = DAILY_WORKPLACES.indexOf(week[i]);
    assert.equal(week[i + 1], DAILY_WORKPLACES[(a + 1) % 7], '다음 날은 다음 일터');
  }
  assert.equal(pickDailyWorkplace('2026-12-16'), week[0], '8일째에 처음 일터로 돌아온다');
});

test('오늘의 5분 출근 미션: 세 단계 자동 연동, 완료일 기록, 1일부터 7일까지 연속 출근 집계', () => {
  const store = memStorage();
  const day0 = '2026-12-09';
  const s0 = dailySummary({ dateKey: day0, storage: store });
  assert.equal(s0.doneCount, 0);
  assert.equal(s0.canSave, false, '0단계면 카드 저장 비활성');
  assert.equal(s0.phraseIds.length, 3);

  // 1단계: 오늘 일터 세 문장을 듣거나 따라 말하면 완료 (다른 일터 문장은 세지 않음)
  const other = PHRASES.find((p) => p.workplace !== s0.workplace);
  assert.equal(recordDailyPhrasePlay(other.id, { dateKey: day0, storage: store }).plays.length, 0);
  recordDailyPhrasePlay(s0.phraseIds[0], { dateKey: day0, storage: store });
  const afterOne = recordDailyPhrasePlay(s0.phraseIds[1], { dateKey: day0, storage: store });
  assert.equal(afterOne.steps.phrases, false);
  assert.equal(afterOne.canSave, false);
  const afterThree = recordDailyPhrasePlay(s0.phraseIds[2], { dateKey: day0, storage: store });
  assert.equal(afterThree.steps.phrases, true);
  assert.equal(afterThree.canSave, true, '1단계 이상이면 카드 저장 가능');

  // 2단계: 오늘 답변 3회
  recordDailyQuizAnswer({ dateKey: day0, storage: store });
  assert.equal(recordDailyQuizAnswer({ dateKey: day0, storage: store }).steps.quiz, false);
  assert.equal(recordDailyQuizAnswer({ dateKey: day0, storage: store }).steps.quiz, true);

  // 3단계: 오늘 날짜로 찍힌 오늘 일터 도장만 인정
  const stale = syncDailyAuto({ dateKey: day0, storage: store, stamps: { [s0.workplace]: { doneAt: '2026-12-01' } } });
  assert.equal(stale.steps.shift, false);
  const done = syncDailyAuto({ dateKey: day0, storage: store, stamps: { [s0.workplace]: { doneAt: day0 } } });
  assert.equal(done.allDone, true);
  assert.equal(done.streak, 1);
  assert.deepEqual(readDailyState(store).completedDates, [day0]);

  // 표현 수첩에서 오늘 따라 말해 둔 세 문장은 1단계로 인정
  const store2 = memStorage();
  const practiced = Object.fromEntries(s0.phraseIds.map((id) => [id, { at: day0 }]));
  assert.equal(syncDailyAuto({ dateKey: day0, storage: store2, practiced }).steps.phrases, true);

  // 예전 날짜에 연습한 문장은 같은 일터가 다시 돌아와도 오늘 1단계로 찍히지 않는다
  const prevDateKey = shiftDateKey(day0, -1);
  const storeOld = memStorage();
  const practicedOld = Object.fromEntries(s0.phraseIds.map((id) => [id, { at: prevDateKey }]));
  assert.equal(syncDailyAuto({ dateKey: day0, storage: storeOld, practiced: practicedOld }).steps.phrases, false);
  const weekAgo = Object.fromEntries(s0.phraseIds.map((id) => [id, { at: shiftDateKey(day0, -7) }]));
  assert.equal(syncDailyAuto({ dateKey: day0, storage: storeOld, practiced: weekAgo }).steps.phrases, false);
  // 세 문장 중 하나라도 어제 것이면 아직 미완료, 오늘 다시 말하면 완료
  const mixed = { ...practiced, [s0.phraseIds[2]]: { at: prevDateKey } };
  assert.equal(syncDailyAuto({ dateKey: day0, storage: storeOld, practiced: mixed }).steps.phrases, false);
  assert.equal(syncDailyAuto({ dateKey: day0, storage: storeOld, practiced }).steps.phrases, true);

  // 연속 일수: 매일 세 단계를 마치면 1..7일
  const store3 = memStorage();
  for (let i = 0; i < 9; i++) {
    const key = shiftDateKey('2026-12-01', i);
    for (const step of ['phrases', 'quiz', 'shift']) markDailyStep(step, { dateKey: key, storage: store3 });
    const sum = dailySummary({ dateKey: key, storage: store3 });
    assert.equal(sum.streak, i + 1);
    assert.equal(sum.calendarActive, Math.min(7, i + 1));
  }
  // 오늘 아직 안 했어도 어제까지의 연속은 유지, 하루 건너뛰면 끊김
  assert.equal(dailySummary({ dateKey: '2026-12-10', storage: store3 }).streak, 9);
  assert.equal(dailySummary({ dateKey: '2026-12-11', storage: store3 }).streak, 0);
  assert.equal(computeStreak(['2026-12-05', '2026-12-07', '2026-12-08'], '2026-12-08'), 2);
  assert.equal(computeStreak([], '2026-12-08'), 0);

  // 깨진 저장 값도 안전하게 읽는다
  const broken = memStorage([[DAILY_STORAGE_KEY, '{oops']]);
  assert.deepEqual(readDailyState(broken), { days: {}, completedDates: [] });
  assert.equal(writeDailyState({ days: {}, completedDates: ['bad', '2026-12-01'] }, broken), true);
  assert.deepEqual(readDailyState(broken).completedDates, ['2026-12-01']);
});

test('출근 인증 카드: 6개국어 1080x1350 PNG, 7일 완주 제목, 서버 전송 없음, 키오스크 초기화', async () => {
  const store = memStorage();
  for (let i = 0; i < 7; i++) {
    const key = shiftDateKey('2026-12-03', i);
    for (const step of ['phrases', 'quiz', 'shift']) markDailyStep(step, { dateKey: key, storage: store });
  }
  const summary = dailySummary({ dateKey: '2026-12-09', storage: store });
  assert.equal(summary.streak, 7);
  for (const lang of LANGS) {
    const model = buildDailyCardModel({ summary, lang, date: new Date(2026, 11, 9) });
    assert.equal(model.width, DAILY_CARD_W);
    assert.equal(model.height, DAILY_CARD_H);
    assert.equal(model.filename, 'synk-path-streak-20261209.png');
    assert.equal(model.title, DAILY_COPY[lang].cardFullTitle);
    assert.equal(model.calendar.filter((c) => c.active).length, 7);
    assert.equal(model.workplaceTitle, COPY[lang].cards[summary.workplace].title);
    const { doc, calls } = mockCanvasDoc();
    const canvas = renderDailyCardCanvas(model, doc);
    assert.equal(canvas.width, 1080);
    assert.equal(canvas.height, 1350);
    assert.ok(calls.length >= 18, `${lang} 그린 글 ${calls.length}`);
    assert.ok(calls.some((c) => c.text === model.streakLine));
  }
  const first = buildDailyCardModel({ summary: dailySummary({ dateKey: '2026-12-09', storage: memStorage() }), lang: 'ko', date: new Date(2026, 11, 9) });
  assert.equal(first.title, DAILY_COPY.ko.cardTitle);
  assert.equal(first.canSave, false);
  assert.equal(first.qrUrl, 'https://synk.im/path/vr/#daily-mission');
  assert.equal(buildDailyCardModel({ summary, lang: 'uz' }).qrUrl, 'https://synk.im/path/vr/?lang=uz#daily-mission');
  const { doc } = mockCanvasDoc();
  assert.ok(await renderDailyCardBlob(buildDailyCardModel({ summary, lang: 'zh' }), doc));
  assert.equal(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(read('daily_mission.mjs')), false, '출근 미션 서버 전송 없음');

  const kiosk = memStorage([[DAILY_STORAGE_KEY, '{"days":{},"completedDates":["2026-12-08"]}'], ['unrelated-key', 'keep-me']]);
  assert.equal(resetBoothStorage(kiosk), true);
  assert.equal(kiosk.map.has(DAILY_STORAGE_KEY), false, '다음 손님 초기화 때 출근 기록도 비운다');
  assert.equal(kiosk.map.get('unrelated-key'), 'keep-me');

  const html = read('index.html');
  const passportAt = html.indexOf('id="passport-bar"');
  const dailyAt = html.indexOf('id="daily-mission-sec"');
  assert.ok(passportAt > 0 && dailyAt > passportAt && dailyAt < html.indexOf('id="explorer-sec"'), '여권 바로 아래 배치');
  assert.equal((html.match(/data-daily-day="/g) || []).length, 7);
  assert.match(html, /<button id="btn-save-daily"[^>]*disabled/);
  const appSrc = read('app.mjs');
  assert.match(appSrc, /recordDailyQuizAnswer\(\{ storage \}\);/, '퀴즈 답변 연동');
  assert.match(appSrc, /noteDailyPhrase\(item\.id\);/, '표현 듣기와 따라 말하기 연동');
  assert.match(appSrc, /syncDailyAuto\(\{ storage, stamps: readStamps\(storage\), practiced: readPracticed\(ALL_PHRASE_IDS, storage\) \}\)/, '여권 도장과 연습 기록 자동 연동');
  assert.match(appSrc, /if \(boothCfg\.enabled\) resetBoothStorage\(storage\);/, '현재 부스 탭만 초기화한다');
});

test('교실 수업 패킷: 4주 x 2일터 = 8일터 24문장 완전 커버리지와 6개국어 문구', () => {
  assert.deepEqual(CLASSROOM_WEEKS.map((w) => [w.id, w.weekNo, [...w.workplaces]]), [
    ['week1', 1, ['hotel', 'cafe']],
    ['week2', 2, ['kbeauty', 'medical']],
    ['week3', 3, ['trade', 'startup']],
    ['week4', 4, ['airport', 'care']]
  ]);
  const allIds = CLASSROOM_WEEKS.flatMap((w) => [...w.phraseIds]);
  assert.equal(allIds.length, 24);
  assert.deepEqual([...new Set(allIds)].sort(), PHRASES.map((p) => p.id).sort(), '24문장을 빠짐없이 한 번씩');
  for (const w of CLASSROOM_WEEKS) {
    assert.equal(w.phraseIds.length, 6);
    for (const p of weekPhrases(w.id)) assert.ok(w.workplaces.includes(p.workplace));
  }
  assert.equal(new Set(CLASSROOM_WEEKS.flatMap((w) => w.workplaces)).size, 8);
  for (const lang of LANGS) {
    const cc = CLASSROOM_COPY[lang];
    assert.deepEqual(Object.keys(cc.weekTitles), ['week1', 'week2', 'week3', 'week4'], `${lang} 주차 제목`);
    assert.equal(cc.wsCheckLabels.length, 3);
    assert.ok(cc.weekLabel.includes('{n}') && cc.worksheetSavedToast.includes('{n}'));
    assert.ok(cc.slideStep.includes('{i}') && cc.slideStep.includes('{n}'));
    const slides = buildPresentSlides({ weekId: 'week2', lang });
    assert.equal(slides.length, 6);
    for (const s of slides) {
      assert.ok(s.audio.endsWith('.mp3'));
      assert.ok(fs.existsSync(path.join(ROOT, s.audio.replace(/^\.\//, ''))));
      assert.equal(s.translation, PHRASES.find((p) => p.id === s.id).meaning[lang]);
      assert.match(s.qrUrl, /^https:\/\/synk\.im\/path\//);
    }
  }
  assert.equal(buildPresentSlides({ weekId: 'week4', lang: 'zh' }).at(-1).qrUrl, 'https://synk.im/path/interview/film/rehearsal.html?lang=zh');
  assert.equal(partnersHref('ko'), '/path/partners/');
  assert.equal(partnersHref('uz'), '/path/partners/?lang=uz');
});

test('A4 과제 워크시트: 1240x1754 흰 바탕, 6문장, 체크박스, 스캔 가능한 QR 2개, 서버 전송 없음', async () => {
  for (const lang of ['ko', 'zh', 'uz', 'mn', 'en', 'vi']) {
    for (const w of CLASSROOM_WEEKS) {
      const model = buildWeekWorksheetModel({ weekId: w.id, lang, date: new Date(2026, 11, 9) });
      assert.equal(model.width, WORKSHEET_W);
      assert.equal(model.height, WORKSHEET_H);
      assert.equal(model.filename, `synk-path-week${w.weekNo}-worksheet-${lang}-20261209.png`);
      assert.equal(model.items.length, 6);
      assert.equal(model.qrs.length, 2);
      assert.deepEqual(model.qrs.map((q) => q.workplace), [...w.workplaces]);
    }
  }
  const fills = [];
  const calls = [];
  const ctx = new Proxy({
    font: '20px sans-serif',
    fillStyle: '#000000',
    measureText(s) {
      const px = Number((/(\d+)px/.exec(this.font) || [0, 20])[1]);
      return { width: [...String(s)].length * px * 0.62 };
    },
    fillText(text, x, y) { calls.push({ text: String(text), x, y, font: this.font }); },
    fillRect(x, y, w, h) { fills.push({ x, y, w, h, style: this.fillStyle }); },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; }
  }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const doc = { fonts: { ready: Promise.resolve() }, createElement: () => ({ width: 0, height: 0, getContext: () => ctx, toBlob: (cb) => cb({ size: 1 }) }) };
  for (const lang of ['ko', 'zh', 'uz']) {
    fills.length = 0;
    calls.length = 0;
    const model = buildWeekWorksheetModel({ weekId: 'week3', lang, date: new Date(2026, 11, 9) });
    const canvas = renderWeekWorksheetCanvas(model, doc);
    assert.equal(canvas.width, 1240);
    assert.equal(canvas.height, 1754);
    assert.deepEqual(fills[0], { x: 0, y: 0, w: 1240, h: 1754, style: '#ffffff' }, `${lang} 흰 바탕`);
    assert.ok(fills.filter((f) => f.style === '#141820').length > 200, `${lang} 진한 잉크 QR 두 개`);
    for (const item of model.items) assert.ok(calls.some((c) => c.text === item.ko || item.ko.replace(/\s/g, '').startsWith(c.text.replace(/\s/g, ''))), `${lang} 한국어 문장`);
    for (const label of model.checkLabels) assert.equal(calls.filter((c) => c.text === label).length, 6, `${lang} 체크 칸 ${label}`);
    for (const c of calls) {
      assert.ok(c.y > 0 && c.y < 1754, `${lang} 세로 넘침: ${c.text}`);
      assert.equal(c.text.includes('…'), false, `${lang} 말줄임 없음: ${c.text}`);
    }
    assert.ok(Math.max(...calls.map((c) => c.y)) <= 1754 - 40);
  }
  assert.ok(await renderWeekWorksheetBlob(buildWeekWorksheetModel({ weekId: 'week1', lang: 'zh' }), doc));
  assert.equal(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(read('classroom_kit.mjs')), false, '워크시트 서버 전송 없음');
});

test('교실 화면 연결: 상단 교실 수업과 기관 안내, 발표 모달 접근성, 6개 언어 칩', () => {
  const html = read('index.html');
  assert.match(html, /<button id="btn-open-class"[^>]*>교실 수업<\/button>/);
  assert.match(html, /<a id="link-partners"[^>]*href="\/path\/partners\/"[^>]*>기관 안내<\/a>/);
  for (const l of ['ZH', 'UZ']) {
    assert.match(html, new RegExp(`data-lang="${l.toLowerCase()}"[^>]*>${l}</button>`));
    assert.match(html, new RegExp(`data-kit-lang="${l.toLowerCase()}"[^>]*>${l}</button>`));
  }
  assert.equal((html.match(/data-class-lang="/g) || []).length, 6);
  assert.equal((html.match(/data-class-week="/g) || []).length, 4);
  assert.match(html, /<div id="class-modal"[^>]*role="dialog"[^>]*aria-modal="true"/);
  assert.match(html, /<div id="class-present-modal"[^>]*role="dialog"[^>]*aria-modal="true"/);
  assert.match(html, /<a id="link-class-partners"[^>]*href="\/path\/partners\/"/);
  assert.match(read('style.css'), /\.present-ko \{[^}]*font-size: clamp\(28px, 3\.6vw, 48px\)/);
  const appSrc = read('app.mjs');
  const openBody = appSrc.slice(appSrc.indexOf('function openClassModal('), appSrc.indexOf('function closeClassModal('));
  assert.match(openBody, /stopAudio\(\);/);
  assert.match(openBody, /recorder\.stop\(\)/);
  assert.match(openBody, /setBackgroundInert\(true\)/);
  assert.match(appSrc, /e\.key === 'ArrowRight'/);
  assert.match(appSrc, /e\.key === 'ArrowLeft'/);
  assert.match(appSrc, /playPresentAudio\(0\.8\)/);
  assert.match(appSrc, /partnersHref\(lang\)/, '기관 안내 주소에 ?lang= 전파');
  assert.match(appSrc, /'class-modal', 'class-present-modal'/, '열린 겹창 목록에 교실 창 포함');
});

test('모든 PNG 생성기가 중국어 글꼴을 포함하고, 중국어는 글자 사이에서 줄을 바꾼다', () => {
  for (const file of ['passport_card.mjs', 'phrase_card.mjs', 'explorer_card.mjs', 'expo_kit.mjs', 'daily_mission.mjs', 'classroom_kit.mjs']) {
    const src = read(file);
    for (const font of ["'Noto Sans SC'", "'Microsoft YaHei'", "'PingFang SC'"]) {
      assert.ok(src.includes(font), `${file}: ${font}`);
    }
  }
  const ctx = { font: '20px x', measureText(s) { return { width: [...String(s)].length * 20 }; } };
  const zh = '每天换一个职场，只练五分钟，填满七天连续上班日历。';
  const lines = wrapLines(ctx, zh, 200, 4);
  assert.ok(lines.length >= 3, '공백 없는 중국어도 여러 줄');
  for (const line of lines) assert.ok(line.length * 20 <= 200);
  assert.equal(lines.join(''), zh);
  const fit = fitWrappedLines(ctx, 'K-Beauty 美妆顾问 咨询', 700, 30, 14, 'x', 120, 3);
  assert.equal(fit.lines.join('').replace(/\s/g, ''), 'K-Beauty美妆顾问咨询');
  assert.ok(fit.lines.every((l) => !l.endsWith('…')));
  const mini = buildMiniCardModel({ lang: 'zh', date: new Date(2026, 11, 9) });
  const { doc, calls } = mockCanvasDoc();
  renderMiniCardCanvas(mini, doc);
  for (const c of calls) assert.ok(c.text.length * 14 <= 1050, `중국어 미니 카드 넘침: ${c.text}`);
});

test('r6 검수: 첫 응대 띄어쓰기와 교실 수업 자료 명칭 통일 (F5, H3, H4)', () => {
  const html = read('index.html');
  const kit = read('classroom_kit.mjs');
  assert.equal(CLASSROOM_COPY.ko.modalTitle, '어학당과 대학 교실 수업 자료');
  assert.equal(CLASSROOM_COPY.ko.weekTitles.week1, '1주차: 환대와 첫 응대 (호텔과 카페)');
  assert.match(html, /<h2 id="class-title" class="qr-title">어학당과 대학 교실 수업 자료<\/h2>/);
  assert.match(html, />1주차: 환대와 첫 응대 \(호텔과 카페\)<\/h3>/);
  for (const [name, src] of [['index.html', html], ['classroom_kit.mjs', kit]]) {
    assert.ok(!src.includes('첫응대'), `${name}: 첫응대 붙여 쓰기 없음`);
    assert.ok(!src.includes('패킷'), `${name}: 패킷 표현 없음`);
  }
});

test('r6 검수: canvas_text의 한자 범위 정규식은 ASCII 이스케이프만 쓴다 (F6)', () => {
  const src = read('canvas_text.mjs');
  const line = src.split(/\r?\n/).find((l) => l.startsWith('const CJK = '));
  const esc = (hex) => String.fromCharCode(92) + 'u' + hex;
  assert.equal(line, 'const CJK = /[' + [['2E80', '9FFF'], ['F900', 'FAFF'], ['FF00', 'FFEF'], ['3000', '303F']].map(([a, b]) => esc(a) + '-' + esc(b)).join('') + ']/;');
  assert.ok(/^[\x20-\x7e]+$/.test(line), 'CJK 줄은 ASCII 문자만');
});

test('r6 검수: 우즈베크어 퀴즈 완료 문구는 oʻting 명령형 (H1)', () => {
  assert.match(QUIZ_COPY.uz.quizDoneBody, /Yana bir bosqichdan oʻting/);
  assert.ok(!QUIZ_COPY.uz.quizDoneBody.includes('oʻtang'));
});

test('r6 검수: 발표 모달 이름은 안정된 주차 제목을 가리킨다 (H2)', () => {
  const html = read('index.html');
  assert.match(html, /<div id="class-present-modal" class="present-modal" role="dialog" aria-modal="true" aria-labelledby="present-week" hidden>/);
  assert.ok(!html.includes('aria-labelledby="present-ko"'));
  assert.match(html, /<span id="present-week" class="present-week">/);
});

test('r6 검수: 출근 인증 카드 저장과 공유 단추 이름 통일 (H5)', () => {
  const html = read('index.html');
  assert.equal(DAILY_COPY.ko.saveCardBtn, '출근 인증 카드 저장');
  assert.equal(DAILY_COPY.ko.shareCardBtn, '출근 인증 카드 공유');
  assert.match(html, /<button id="btn-share-daily"[^>]*>출근 인증 카드 공유<\/button>/);
  assert.match(html, /<button id="btn-save-daily"[^>]*>출근 인증 카드 저장<\/button>/);
});

test('r6 검수: 첫날 1~2단계만 마친 카드는 연속 0일 대신 오늘 진행을 보여 준다', () => {
  const want = {
    ko: '오늘 미션 {done} / 3 완료',
    mn: 'Өнөөдрийн даалгавар {done} / 3',
    en: 'Today {done} / 3 done',
    vi: 'Hôm nay xong {done} / 3',
    zh: '今日完成 {done} / 3',
    uz: 'Bugun {done} / 3 bajarildi'
  };
  for (const lang of LANGS) assert.equal(DAILY_COPY[lang].cardTodayLine, want[lang], `${lang} cardTodayLine`);
  const store = memStorage();
  const day = '2026-12-09';
  markDailyStep('quiz', { dateKey: day, storage: store });
  const one = dailySummary({ dateKey: day, storage: store });
  assert.equal(one.streak, 0);
  for (const lang of LANGS) {
    const model = buildDailyCardModel({ summary: one, lang, date: new Date(2026, 11, 9) });
    assert.equal(model.streakLine, want[lang].replace('{done}', '1'), `${lang} 1단계`);
    assert.ok(!model.streakLine.includes(DAILY_COPY[lang].cardStreakLine.replace('{n}', '0')), `${lang}: 연속 0일 표시 없음`);
  }
  markDailyStep('phrases', { dateKey: day, storage: store });
  const two = dailySummary({ dateKey: day, storage: store });
  assert.equal(buildDailyCardModel({ summary: two, lang: 'ko' }).streakLine, '오늘 미션 2 / 3 완료');
  markDailyStep('shift', { dateKey: day, storage: store });
  const three = dailySummary({ dateKey: day, storage: store });
  assert.ok(three.streak >= 1, '세 단계를 마치면 연속 기록이 시작된다');
  assert.equal(buildDailyCardModel({ summary: three, lang: 'ko' }).streakLine, `연속 출근 ${three.streak}일`);
});

test('r6 검수: 발표 모달 닫기, 재생 단추 토글, 포커스 유지, 중국어 lang 태그 (F1~F4)', () => {
  const app = read('app.mjs');
  const html = read('index.html');
  // F1: 발표 중 초기화되면 소리를 멈추고 두 모달을 모두 닫은 뒤 배경 잠금을 푼다
  const close = app.slice(app.indexOf('function closeClassOverlays()'), app.indexOf('function hasAnyOpenOverlay()'));
  assert.match(close, /stopAudio\(\);/);
  assert.match(close, /present\.hidden = true;/);
  assert.match(close, /classModal\.hidden = true;/);
  assert.match(close, /if \(!hasAnyOpenOverlay\(\)\) setBackgroundInert\(false\);/);
  // F2: 재생 중인 단추만 정지 문구와 aria-pressed=true
  assert.match(html, /<button id="btn-present-play"[^>]*aria-pressed="false"/);
  assert.match(html, /<button id="btn-present-slow"[^>]*aria-pressed="false"/);
  const render = app.slice(app.indexOf('function renderPresent()'), app.indexOf('function playPresentAudio('));
  assert.match(render, /el\.textContent = on \? PHRASEBOOK_COPY\[lang\]\.stop : text;/);
  assert.match(render, /el\.setAttribute\('aria-pressed', on \? 'true' : 'false'\);/);
  assert.match(render, /setToggle\('btn-present-play', playingNormal, cc\.slidePlayBtn\);/);
  assert.match(render, /setToggle\('btn-present-slow', playingSlow, cc\.slideSlowBtn\);/);
  // F3: 끝 슬라이드에서 막힌 단추의 포커스를 모달 안 다른 단추로 옮긴다
  assert.match(render, /const focused = document\.activeElement;/);
  assert.match(render, /target\.focus\(\)/);
  assert.match(render, /document\.getElementById\('btn-present-play'\)/);
  // r6 F5: 한국어용 keep-all이 중국어 문단을 쉼표에서만 끊지 않게 zh-Hans는 보통 줄바꿈
  assert.match(read('style.css'), /:lang\(zh-Hans\) \{\s*word-break: normal;\s*line-break: strict;\s*\}/);
  // r6 F4: 호텔 2번 손님은 호텔 체험과 같은 박태준
  const hotel2 = PHRASES.find((p) => p.id === 'hotel_02');
  assert.deepEqual(hotel2.speaker, { ko: '박태준 손님', mn: 'Зочин Пак Тэжүн', en: 'Guest Taejun Park', vi: 'Khách hàng Park Taejun', zh: '客人 朴泰俊', uz: 'Mehmon Park Tejun' });
  assert.ok(fs.readFileSync(path.join(ROOT, '..', 'path-vr-expo', 'data', 'cinema_pilot.json'), 'utf8').includes('박태준'), '호텔 체험의 손님 이름과 같다');
  // F4: 번역 언어 요소마다 lang, 중국어는 zh-Hans
  assert.equal(langAttr('zh'), 'zh-Hans');
  assert.equal(langAttr('mn'), 'mn');
  assert.equal(COPY.zh.htmlLang, 'zh-Hans');
  assert.match(app, /job\.lang = langAttr\(classLang\);/);
  assert.match(app, /tr\.lang = langAttr\(classLang\);/);
  assert.match(render, /for \(const id of \['present-job', 'present-speaker'\]\)/);
  assert.match(render, /tr\.lang = langAttr\(classLang\);/);
});

test('r6 검수: 베트남어 요양보호사는 nhân viên chăm sóc로 통일', () => {
  const nurse = ['đi', 'ều dưỡng'].join('');
  for (const file of ['copy.mjs', 'phrases_data.mjs', 'explorer_data.mjs', 'classroom_kit.mjs', 'booth_mode.mjs']) {
    assert.ok(!read(file).includes(nurse), `${file}: ${nurse} 없음`);
  }
  assert.equal(COPY.vi.cards.care.title, 'Phỏng vấn nhân viên chăm sóc');
});

test('목소리와 얼굴은 가상 인물이라, 실제 사람이나 원어민이 녹음했다는 말이 여섯 언어 어디에도 없다', () => {
  const recordedPerson = {
    ko: /출연진|원어민|실사 인물|실제 (?:인물|사람|배우|음성|목소리|일터 음성|한국어 동료)/,
    mn: /жүжигч|жинхэнэ|эх дуу|бодит ажлын яриа|дэлгэц дээрх хүн/i,
    en: /\breal (?:actors?|people|voices?|Korean lines)|\bactors?\b|cast audio|native|live-action/i,
    vi: /diễn viên|người thật|bản xứ|thoại gốc/i,
    zh: /真人|演员|原声|真实职场|真实的韩语/,
    uz: /aktyor|haqiqiy (?:ovoz|koreys|ish joyi)|asl ovoz|ekrandagi inson/i
  };
  const virtual = { ko: '가상 고객', mn: 'виртуал зочин', en: 'virtual guests', vi: 'nhân vật ảo', zh: '虚拟客人', uz: 'virtual qahramon' };
  const dicts = { COPY, PHRASEBOOK_COPY, EXPLORER_COPY, BOOTH_COPY, QUIZ_COPY, KIT_COPY, SHARE_LABELS, DAILY_COPY, CLASSROOM_COPY };
  for (const lang of LANGS) {
    for (const [name, dict] of Object.entries(dicts)) {
      for (const s of strings(dict[lang])) assert.doesNotMatch(s, recordedPerson[lang], `${name}.${lang}`);
    }
    assert.ok(COPY[lang].lead.toLowerCase().includes(virtual[lang]), `${lang} 소개 글이 가상의 손님이라고 말한다`);
  }
  assert.ok(!recordedPerson.ko.test(read('index.html')), 'index.html의 처음 한국어');
});
