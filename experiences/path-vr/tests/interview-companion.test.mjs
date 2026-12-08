import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LANGS,
  COPY,
  QUESTION_HINTS,
  STAMP_STORAGE_KEY,
  CARD_W,
  CARD_H,
  normalizeLang,
  langFromSearch,
  withLang,
  reserveHref,
  questionHintView,
  formatCardDate,
  recordCompletionStamp,
  buildInterviewRecordModel,
  renderInterviewRecordCanvas,
  downloadInterviewRecord,
  wrapLines
} from '../interview/film/rehearsal-companion.mjs';
import { QUESTIONS } from '../interview/film/rehearsal-session.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const BANNED = ['·', '—', '추천', '적합', '합격', '검증', '보장', '점수', '등급', 'WebXR', 'Three.js', 'Whisper', 'WASM'];
const DEVICE_VOICE = new RegExp(['speech', 'Synthesis'].join('') + '|' + ['Speech', 'Synthesis', 'Utterance'].join(''), 'i');

test('6개국 언어, ?lang= 링크 전파, 사전예약 링크, 질문 힌트가 정확하다', () => {
  assert.deepEqual(LANGS, ['ko', 'mn', 'en', 'vi', 'zh', 'uz']);
  const keys = Object.keys(COPY.ko).sort();
  for (const l of LANGS) assert.deepEqual(Object.keys(COPY[l]).sort(), keys, l);
  assert.equal(normalizeLang('MN'), 'mn');
  assert.equal(normalizeLang('ZH'), 'zh');
  assert.equal(normalizeLang('uz'), 'uz');
  assert.equal(normalizeLang('jp'), 'ko');
  assert.equal(langFromSearch('?lang=vi'), 'vi');
  assert.equal(langFromSearch('?lang=zh'), 'zh');
  assert.equal(langFromSearch('?lang=uz'), 'uz');
  assert.equal(withLang('/path/vr/', 'ko'), '/path/vr/');
  assert.equal(withLang('/path/vr/', 'mn'), '/path/vr/?lang=mn');
  assert.equal(withLang('/path/vr/', 'zh'), '/path/vr/?lang=zh');
  assert.equal(withLang('/path/vr/', 'uz'), '/path/vr/?lang=uz');
  assert.equal(reserveHref('ko'), '/reserve/path/?from=path-care-interview&lang=ko');
  assert.equal(reserveHref('mn'), '/reserve/path/?from=path-care-interview&lang=en');
  assert.equal(reserveHref('zh'), '/reserve/path/?from=path-care-interview&lang=en');
  assert.equal(reserveHref('uz'), '/reserve/path/?from=path-care-interview&lang=en');
  assert.equal(reserveHref('en'), '/reserve/path/?from=path-care-interview&lang=en');

  for (const q of Object.values(QUESTIONS)) {
    assert.ok(QUESTION_HINTS[q], `질문 힌트 누락: ${q}`);
    assert.equal(questionHintView(q, 'ko'), null);
    for (const l of ['mn', 'en', 'vi', 'zh', 'uz']) {
      const v = questionHintView(q, l);
      assert.ok(v.questionTr && v.exampleKo && v.exampleTr, `${l} ${q}`);
    }
  }
});

test('완주 스탬프 로컬 기록이 기존 다른 직무 도장을 보존하며 care를 병합한다', () => {
  const mem = new Map();
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v))
  };
  fakeStorage.setItem(STAMP_STORAGE_KEY, JSON.stringify({ hotel: { doneAt: '2026-12-08' } }));
  const next = recordCompletionStamp('care', { followup: '경험' }, fakeStorage);
  assert.equal(next.hotel.doneAt, '2026-12-08');
  assert.equal(next.care.followup, '경험');
  assert.match(next.care.doneAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(recordCompletionStamp('care', {}, { getItem() { throw new Error('blocked'); }, setItem() {} }), null);
});

test('1080x1350 면접 기록 카드 생성과 PNG 내려받기, 금지 표현 없음', async () => {
  const calls = [];
  const ctx = new Proxy({
    font: '20px sans-serif',
    measureText(s) { return { width: [...String(s)].length * 14 }; },
    fillText(text, x, y, maxWidth) { calls.push({ text, x, y, maxWidth }); },
    createLinearGradient() { return { addColorStop() {} }; }
  }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const anchors = [];
  const doc = {
    fonts: { ready: Promise.resolve() },
    body: { append(a) { anchors.push(a); } },
    createElement(tag) {
      if (tag === 'canvas') return { width: 0, height: 0, getContext: () => ctx, toBlob: (cb, type) => cb({ type, size: 1 }) };
      return { style: {}, clicked: 0, click() { this.clicked += 1; }, remove() {} };
    }
  };
  const revoked = [];
  const urlApi = { createObjectURL: () => 'blob:care', revokeObjectURL: (u) => revoked.push(u) };
  const model = buildInterviewRecordModel({
    lang: 'en',
    answerQuote: '어르신을 돕고 싶어 지원했습니다.',
    followupQuestion: QUESTIONS.plan,
    date: new Date(2026, 11, 8)
  });
  assert.equal(model.width, CARD_W);
  assert.equal(model.height, CARD_H);
  assert.equal(model.filename, 'synk-path-care-20261208.png');
  assert.equal(formatCardDate(new Date(2026, 11, 8)), '2026.12.08');
  const canvas = renderInterviewRecordCanvas(model, doc);
  assert.equal(canvas.width, 1080);
  assert.equal(canvas.height, 1350);
  assert.ok(calls.length >= 8);
  const res = await downloadInterviewRecord(model, { doc, urlApi });
  assert.deepEqual(res, { ok: true, filename: 'synk-path-care-20261208.png' });
  assert.equal(anchors[0].download, 'synk-path-care-20261208.png');
  assert.equal(anchors[0].clicked, 1);

  // C1 regression: wrapLines fills the final line completely instead of breaking after one word, and ellipses only on overflow.
  const mnLines = wrapLines(ctx, COPY.mn.cardTip, 840, 2);
  assert.equal(mnLines.length, 2);
  assert.ok(mnLines[1].split(' ').length >= 2, `마지막 줄이 한 어절에서 끊기지 않는다: ${mnLines[1]}`);
  assert.equal(mnLines[1].endsWith('…'), false, '두 줄 안에 다 들어오면 말줄임표 없음');
  const overflowLines = wrapLines(ctx, '하나 둘 셋 넷 다섯 여섯 일곱 여덟 아홉 열 열하나 열둘', 180, 2);
  assert.equal(overflowLines.length, 2);
  assert.equal(overflowLines[1].endsWith('…'), true, '두 줄을 넘으면 말줄임표');
  assert.equal(COPY.ko.recordSaved, '면접 기록 카드를 저장했습니다');

  const src = read('interview/film/rehearsal-companion.mjs');
  for (const bad of BANNED) assert.equal(src.includes(bad), false, `금지 표현: ${bad}`);
  assert.equal(DEVICE_VOICE.test(src), false);
  assert.equal(/\bfetch\(|XMLHttpRequest|sendBeacon/.test(src), false, '서버 전송 없음');
});

test('rehearsal.html에 OG 메타, 6개국 전환기, 로비 링크, 기록 카드 저장, 사전예약 링크가 들어 있다', () => {
  const html = read('interview/film/rehearsal.html');
  assert.match(html, /property="og:image" content="https:\/\/synk\.im\/path\/vr\/assets\/og\/og-care\.png"/);
  assert.match(html, /id="btn-back-lobby"[^>]*href="\/path\/vr\/"/);
  assert.match(html, /id="lang-switch"/);
  assert.match(html, /data-lang="zh"/);
  assert.match(html, /data-lang="uz"/);
  assert.match(html, /id="question-caption-native"/);
  assert.match(html, /id="answer-hint"/);
  assert.match(html, /id="btn-save-record"/);
  assert.match(html, /id="btn-share-record"/);
  assert.match(html, /id="btn-reserve-path"[^>]*href="\/reserve\/path\/\?from=path-care-interview&amp;lang=ko"/);
  assert.match(html, /id="btn-result-lobby"[^>]*href="\/path\/vr\/"/);
  assert.match(html, /src="\.\/rehearsal-companion\.mjs\?v=\d+"/);
  assert.match(html, /href="\.\/rehearsal\.css\?v=\d+"/);
});

test('키오스크: 면접 화면도 처음 세운 언어(baseLang)를 지키고 대기 화면으로 돌아갈 때 그 언어와 깨끗한 기록으로 돌아간다', () => {
  const src = read('interview/film/rehearsal-companion.mjs');
  const kiosk = src.slice(src.indexOf('const boothKiosk = (() => {'), src.indexOf('function lobbyHref('));
  // 저장된 baseLang을 먼저 읽고, 없을 때만 주소의 lang이나 hint로 정한다
  assert.ok(kiosk.indexOf('let saved = null;') < kiosk.indexOf("raw === '1'"), '세션 값을 먼저 읽는다');
  assert.match(kiosk, /const baseLang = saved\?\.enabled && saved\?\.baseLang\s*\? normalizeLang\(saved\.baseLang\)\s*: normalizeLang\(sp\.get\('lang'\) \|\| sp\.get\('hint'\) \|\| 'ko'\);/);
  assert.match(kiosk, /JSON\.stringify\(\{ enabled: true, idleSec, baseLang \}\)/);
  assert.match(kiosk, /baseLang: normalizeLang\(saved\.baseLang \|\| 'ko'\)/);
  // 유휴 복귀: 도장, 연습, 오늘의 미션, 다섯 일터 힌트 언어를 모두 지운다
  const idle = src.slice(src.indexOf('const scheduleBoothReturn'), src.indexOf("location.replace(`/path/vr/?"));
  for (const key of ['STAMP_STORAGE_KEY', "'synk-path-vr-practiced'", "'synk-path-vr-daily'"]) {
    assert.ok(idle.includes(`localStorage.removeItem(${key})`), `${key}를 지운다`);
  }
  assert.match(idle, /for \(const key of BOOTH_HINT_LANG_KEYS\) localStorage\.removeItem\(key\);/);
  for (const w of ['airport', 'medical', 'kbeauty', 'cafe', 'startup']) {
    assert.ok(src.includes(`'synk-path-${w}-hint-lang'`), `${w} 힌트 언어 키`);
  }
  // 복귀 주소에는 손님이 고른 언어가 아니라 키오스크의 기본 언어를 싣는다
  assert.match(idle, /if \(boothKiosk\.baseLang && boothKiosk\.baseLang !== 'ko'\) q\.set\('lang', boothKiosk\.baseLang\);/);
  assert.doesNotMatch(idle, /q\.set\('lang', lang\)/);
  assert.match(read('interview/film/rehearsal.html'), /src="\.\/rehearsal-companion\.mjs\?v=7"/);
});
