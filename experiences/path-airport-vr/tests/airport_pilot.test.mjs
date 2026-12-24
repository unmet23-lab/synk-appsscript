import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { moduleTokens, readCode, sharedFilesOf } from '../../path-vr-shared/node/read_code.mjs';
import {
  CASE_ORDER,
  createAirportState,
  matchApologySpeech,
  matchVoiceApproval,
  orderReadings,
  orderId,
  PHASES,
  PHASE_INFO,
  PHONE_HINT_RATIO
} from '../src/airport_state.mjs';
import {
  VOICE_STATUS,
  PROP_ACTIONS,
  PROP_SHORTCUTS,
  PROP_CODES,
  RUSH_PHONE_AT,
  CHIPS,
  captionLines,
  captionText,
  caseToast,
  currentPropAction,
  debriefView,
  hintText,
  posTitle,
  progressChips,
  shortcutProp,
  shouldRingRushPhone,
  shouldTriggerImpatience,
  tensionLevel,
  voiceStatusText,
  xrPanelSpec
} from '../src/airport_ui.mjs';
import {
  HINT_UI,
  LANGS,
  LANG_LABELS,
  captionJoined,
  captionPair,
  dockHint,
  initialLang,
  normalizeLang,
  tipNative
} from '../src/hint_lang.mjs';
import {
  RECORD_COLORS,
  RECORD_H,
  RECORD_W,
  clipLine,
  drawRecordCard,
  recordCardSpec,
  recordCardTexts,
  recordDate,
  recordFileName,
  saveRecordCard,
  shareRecordCard
} from '../src/record_card.mjs';
import { createAirportServer, parseRange, resolveRequestPath } from '../server.mjs';
import { defaultSpeechBase } from '../src/voice_mic.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REF_VR = path.resolve(ROOT, '../path-startup-vr');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
// The same file together with the shared engine modules it runs on.
const code = (rel) => readCode(path.join(ROOT, rel));
const pilot = JSON.parse(read('data/airport_pilot.json'));
const yuchan = pilot.cases[0];
const jayden = pilot.cases[1];
const kyle = pilot.cases[2];

const DEVICE_VOICE = new RegExp(['speech', 'Synthesis'].join('') + '|' + ['Speech', 'Synthesis', 'Utterance'].join(''), 'i');
const SRC_FILES = ['src/app.mjs', 'src/airport_ui.mjs', 'src/airport_stage.mjs', 'src/airport_state.mjs', 'src/voice_mic.mjs', 'src/sfx_vr.mjs', 'src/hint_lang.mjs', 'src/record_card.mjs'];
const CLIP_KEYS = [
  'f01_orient', 'f02_handover',
  'f03_yuchan_in', 'f03b_yuchan_listen', 'c1_impatient', 'f03w_yuchan_warn', 'f04_yuchan_happy',
  'c2_in', 'c2_listen', 'c2_impatient', 'c2_happy', 'c2_cold',
  'c3_in', 'c3_listen', 'c3_happy',
  'f05_debrief'
];
const BANNED_MARKS = ['·', '—', '추천', '적합', '합격', '검증', '보장', '점수', '등급', 'WebXR', 'Three.js', 'Whisper', 'WASM'];
// The same rule in the two new hint languages: no ranking, passing, promising or recommending words.
const BANNED_ZH_UZ = ['推荐', '合格', '通过面试', '验证', '保证', '分数', '评分', '得分', '等级', '适合', 'tavsiya', 'baho', 'kafolat', 'daraja'];
const HINT_LANGS = ['mn', 'en', 'vi', 'zh', 'uz'];
const HANGUL = /[가-힣]/;
const HAN = /[\u4e00-\u9fff]/;
const CYRILLIC = /[А-Яа-яЁё]/;
// zh lines are Simplified Chinese with Latin codes and names; uz lines are Uzbek Latin (oʻ and gʻ with U+02BB).
function assertZh(text, where) {
  assert.match(text, HAN, `${where} zh 한자`);
  assert.equal(HANGUL.test(text) || CYRILLIC.test(text), false, `${where} zh에 한글이나 키릴 문자가 섞임: ${text}`);
  assert.equal(/[\u7e41\u9ad4\u8acb\u78ba\u8a8d\u9806]/.test(text), false, `${where} zh 번체 글자: ${text}`);
}
function assertUz(text, where) {
  assert.ok(text.length > 10, `${where} uz`);
  assert.equal(HANGUL.test(text) || HAN.test(text) || CYRILLIC.test(text), false, `${where} uz에 다른 문자가 섞임: ${text}`);
  assert.equal(/'/.test(text), false, `${where} uz는 ASCII 따옴표 대신 ʻ, ʼ를 쓴다: ${text}`);
  assert.match(text, /^[A-Za-zʻʼ0-9 ,.!?:\-]+$/, `${where} uz 라틴 표기: ${text}`);
}

const YUCHAN_OK = '강유찬 승객님, ICN-5104 보조배터리는 기내로 분리해 주시고 2킬로그램 무게는 무료로 조정해 드렸습니다';
const JAYDEN_SORRY = '환승 과정에서 태그와 우선 탑승이 빠져 정말 죄송합니다. 지금 바로 챙겨 드리겠습니다';
const JAYDEN_PLAN = 'ICN-5208 우선 탑승 복원과 음향 장비 기내 취급주의 태그를 지금 바로 발급해 드렸습니다';
const KYLE_DONE = 'ICN-5312 비즈니스 라운지 초대권과 우선 수하물 태그까지 두 가지 모두 깔끔하게 챙겨 드렸습니다';

function shift({ mode = 'standard' } = {}) {
  let t = 1_000_000;
  const st = createAirportState(pilot, { now: () => t });
  st.tick = (sec) => { t += sec * 1000; };
  st.mode = mode;
  return st;
}

const ROUTE = {
  orient_speak: (st) => st.start(st.mode),
  orient_phone: (st) => st.clipEnded('f01_orient'),
  orient_handover: (st) => st.triggerProp('phone'),
  c1_speak: (st) => st.clipEnded('f02_handover'),
  c1_card: (st) => st.clipEnded('f03_yuchan_in'),
  c1_pos: (st) => { st.triggerProp('card'); st.confirmCard(); st.triggerProp('pos'); },
  c1_tag: (st) => st.selectOrder('ICN-5104'),
  c1_voice: (st) => st.triggerProp('tag'),
  c1_happy: (st) => st.submitVoice(YUCHAN_OK),
  c2_speak: (st) => st.clipEnded('f04_yuchan_happy'),
  c2_apology: (st) => st.clipEnded('c2_in'),
  c2_pos: (st) => st.submitVoice(JAYDEN_SORRY),
  c2_tag: (st) => { st.triggerProp('pos'); st.selectOrder('ICN-5208'); },
  c2_voice: (st) => st.triggerProp('tag'),
  c2_happy: (st) => st.submitVoice(JAYDEN_PLAN),
  c3_speak: (st) => st.clipEnded('c2_happy'),
  c3_card: (st) => st.clipEnded('c3_in'),
  c3_pos: (st) => { st.triggerProp('card'); st.confirmCard(); st.triggerProp('pos'); },
  c3_tag: (st) => { st.togglePerk('lounge_pass'); st.togglePerk('priority_tag'); st.selectOrder('ICN-5312'); },
  c3_voice: (st) => st.triggerProp('tag'),
  c3_happy: (st) => st.submitVoice(KYLE_DONE),
  debrief_speak: (st) => st.clipEnded('c3_happy'),
  complete: (st) => st.clipEnded('f05_debrief')
};
const ROUTE_ORDER = Object.keys(ROUTE);

function walkTo(phase, opts) {
  const st = shift(opts);
  for (const p of ROUTE_ORDER) {
    ROUTE[p](st);
    assert.equal(st.snapshot().phase, p, `경로에서 ${p}에 닿지 못했다`);
    if (p === phase) break;
  }
  return st;
}

const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.722 * 0 + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg, a, bg) => fg.map((c, i) => c * a + bg[i] * (1 - a));
const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

test('자료: 공간, 인물 포스터 4장, 벽 3장, 실측 4소품 좌표, 자립형 자산이 일치한다', () => {
  assert.equal(pilot.schemaVersion, 2);
  assert.equal(pilot.id, 'airport-checkin-cinema-shift');
  assert.equal(pilot.basePoster, 'yunseul');
  assert.deepEqual(pilot.props.pos, { u: 0.155, v: 0.585, w: 0.24, h: 0.39, label: '체크인 단말기' });
  assert.deepEqual(pilot.props.card, { u: 0.330, v: 0.815, w: 0.29, h: 0.16, label: '여권과 탑승 안내표' });
  assert.deepEqual(pilot.props.tag, { u: 0.630, v: 0.815, w: 0.23, h: 0.24, label: '수하물 태그 프린터' });
  assert.deepEqual(pilot.props.phone, { u: 0.785, v: 0.780, w: 0.10, h: 0.27, label: '게이트 무전기' });
  for (const p of Object.values(pilot.props)) {
    assert.ok(p.u - p.w / 2 >= 0 && p.u + p.w / 2 <= 1.0001, `${p.label} 가로`);
    assert.ok(p.v - p.h / 2 >= 0 && p.v + p.h / 2 <= 1.0001, `${p.label} 세로`);
  }
  for (const rel of [
    ...Object.values(pilot.posters),
    ...Object.values(pilot.walls),
    'assets/fonts/SUIT.woff2',
    'assets/fonts/InterTight.woff2',
    'assets/fonts/DMMono.woff2',
    'vendor/three.module.js',
    'vendor/three.core.js',
    'vendor/THREE-LICENSE.txt'
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `없는 자산: ${rel}`);
  }
  for (const rel of ['vendor/three.module.js', 'vendor/three.core.js', 'vendor/THREE-LICENSE.txt', 'assets/fonts/SUIT.woff2', 'assets/fonts/InterTight.woff2', 'assets/fonts/DMMono.woff2']) {
    const mine = fs.readFileSync(path.join(ROOT, rel));
    const theirs = path.join(REF_VR, rel);
    if (fs.existsSync(theirs)) assert.ok(mine.equals(fs.readFileSync(theirs)), `복사본 불일치: ${rel}`);
  }
  for (const rel of SRC_FILES) {
    for (const m of read(rel).matchAll(/from '([^']+)'/g)) {
      assert.ok(m[1].startsWith('./') || m[1].startsWith('../vendor/') || m[1].startsWith('../../path-vr-shared/'), `${rel}: 폴더 밖 가져오기 ${m[1]}`);
    }
  }
});

test('자료: 실사 클립 16편과 6개 언어 자막 원문이 완전하다', () => {
  assert.deepEqual(Object.keys(pilot.clips), CLIP_KEYS);
  for (const key of CLIP_KEYS) {
    const c = pilot.clips[key];
    const quiet = key === 'f03b_yuchan_listen' || key === 'c2_listen' || key === 'c3_listen';
    assert.equal(c.src, `assets/cinema/${key}.mp4`);
    assert.equal(c.loop, quiet, key);
    assert.equal(c.muted, quiet, key);
    assert.equal(c.seconds, quiet ? 4 : 7, key);
    assert.deepEqual(Object.keys(c.captions), ['ko', 'mn', 'en', 'vi', 'zh', 'uz'], key);
    if (!quiet) {
      assert.ok(c.captions.ko.length > 20, `${key} ko`);
      assert.match(c.captions.mn, /[А-Яа-яӨөҮүЁё]/, `${key} mn`);
      assert.ok(c.captions.en.length > 20, `${key} en`);
      assert.match(c.captions.vi, /[ạảãàáâầấậẩẫăằắặẳẵđêềếệểễôồốộổỗơờớợởỡưừứựửữìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/i, `${key} vi`);
      assertZh(c.captions.zh, key);
      assertUz(c.captions.uz, key);
    } else {
      assert.equal(c.captions.zh, '', `${key} 조용한 장면 zh`);
      assert.equal(c.captions.uz, '', `${key} 조용한 장면 uz`);
    }
  }
});

test('전 흐름: 기본 근무 완주, 배지, 재시작, 오전 출국 러시 모드', () => {
  const st = walkTo('complete', { mode: 'standard' });
  const db = st.buildDebrief();
  assert.equal(db.title, '첫 인천공항 체크인 근무를 마쳤습니다');
  assert.deepEqual(db.badges.map((b) => b.id).sort(), ['cleanCheck', 'trustRestored', 'vipPerfect', 'voiceGuide']);
  assert.equal(db.cases[0].order, 'ICN-5104');
  assert.equal(db.cases[1].order, 'ICN-5208');
  assert.equal(db.cases[1].outcome, 'happy');
  assert.equal(db.cases[2].order, 'ICN-5312');
  assert.deepEqual(db.cases[2].perks, ['비즈니스 라운지 초대권', '우선 수하물 태그 부착']);

  const rush = walkTo('complete', { mode: 'rush' });
  assert.ok(rush.buildDebrief().badges.some((b) => b.id === 'rushFinish'));
});

test('분기: c1 ICN-5102 배터리 위탁 경고 후 정정(quickFix), c2 일반 안내(cold), c3 VIP 필수 요청 잠금', () => {
  const s1 = walkTo('c1_pos');
  const warn = s1.selectOrder('ICN-5102');
  assert.equal(warn.ok, false);
  assert.equal(warn.warn, true);
  assert.equal(warn.clip, 'f03w_yuchan_warn');
  s1.clipEnded('f03w_yuchan_warn');
  assert.equal(s1.selectOrder('ICN-5104').ok, true);
  s1.triggerProp('tag');
  s1.submitVoice(YUCHAN_OK);
  assert.ok(s1.snapshot().badges.includes('quickFix'));
  assert.equal(s1.snapshot().badges.includes('cleanCheck'), false);

  const s2 = walkTo('c2_apology');
  s2.skipVoice();
  s2.triggerProp('pos');
  assert.equal(s2.selectOrder('ICN-5201').ok, true);
  s2.triggerProp('tag');
  const h2 = dockHint(s2.snapshot(), pilot, 'en');
  assert.match(h2.ko, /ICN-5201/);
  s2.submitVoice('ICN-5201 일단 게이트 쪽으로 이동하셔서 현장 직원에게 다시 확인해 보셔야 합니다');
  assert.equal(s2.snapshot().phase, 'c2_cold');

  const s3 = walkTo('c3_pos');
  const blocked = s3.selectOrder('ICN-5312');
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.perks, ['lounge_pass', 'priority_tag']);
  s3.togglePerk('lounge_pass');
  assert.equal(s3.selectOrder('ICN-5312').ok, false);
  s3.togglePerk('priority_tag');
  assert.equal(s3.selectOrder('ICN-5312').ok, true);
});

test('화면 보조, 6개국 언어 힌트, 단축키 4종, 1080x1350 기록 카드 PNG 저장', async () => {
  assert.deepEqual(CHIPS, ['정윤슬 매니저', '강유찬 승객', '박제이든 승객', '한카일 VIP']);
  assert.equal(posTitle('c2'), '체크인 단말기 환승 수습');
  assert.equal(hintText('card', 'c1'), '여권과 안전 규정표를 먼저 확인해 주세요');
  assert.equal(hintText('card', 'c3'), 'VIP 탑승 요청표를 먼저 확인해 주세요');
  assert.equal(orderId('5104'), 'ICN-5104');
  assert.ok(orderReadings('ICN-5104').includes('오일공사'));
  assert.equal(matchVoiceApproval('ICN-5102로 드릴게요', { target: '5104', wrongOrders: ['5101', '5102', '5103'] }).reason, 'wrong-order');
  assert.equal(caseToast({ phase: 'c1_voice', badges: [] }, { phase: 'c1_happy', step: 'end', caseName: '강유찬 승객', badges: [] }, pilot).text, '강유찬 승객 수속을 마쳤어요');
  assert.equal(Object.keys(PROP_SHORTCUTS).length, 4);
  assert.equal(new Set(Object.values(PROP_SHORTCUTS)).size, 4);
  assert.equal(Object.keys(PROP_CODES).length, 4);
  assert.equal(new Set(Object.values(PROP_CODES)).size, 4);
  assert.equal(shortcutProp({ code: 'KeyT', key: 't' }, { interactiveProps: ['phone'] }), 'phone');
  assert.equal(shortcutProp({ code: 'KeyD', key: 'd' }, { interactiveProps: ['card'] }), 'card');
  assert.equal(shortcutProp({ code: 'KeyP', key: 'p' }, { interactiveProps: ['pos'] }), 'pos');
  assert.equal(shortcutProp({ code: 'KeyB', key: 'b' }, { interactiveProps: ['tag'] }), 'tag');
  assert.equal(matchApologySpeech('불편을 드려 죄송합니다').sincere, true);
  assert.equal(initialLang({ search: '?lang=mn' }), 'mn');
  assert.equal(defaultSpeechBase({ location: { pathname: '/path/airport/' } }), '/path/interview/');
  assert.equal(shouldRingRushPhone({ modePhone: true, ratio: RUSH_PHONE_AT, waiting: true, speaking: false, rung: false, caseId: 'c2', phoneCases: ['c2', 'c3'] }), true);
  assert.equal(shouldTriggerImpatience({ ratio: 1, waiting: true, speaking: false }), true);
  assert.equal(tensionLevel(0.75), 0.5);

  const st = walkTo('complete');
  const spec = recordCardSpec(st.buildDebrief(), { pilot, lang: 'en', date: new Date(2026, 11, 8) });
  assert.equal(spec.width, RECORD_W);
  assert.equal(spec.height, RECORD_H);
  assert.equal(spec.fileName, 'synk-path-airport-20261208.png');
  assert.equal(recordDate(new Date(2026, 11, 8)), '2026년 12월 8일');
  assert.equal(recordFileName(new Date(2026, 11, 8)), 'synk-path-airport-20261208.png');

  const calls = [];
  const ctx = new Proxy({
    font: '20px sans-serif',
    measureText(s) { return { width: [...String(s)].length * 14 }; },
    fillText(text, x, y) { calls.push({ text, x, y }); },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; }
  }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  drawRecordCard(ctx, spec);
  assert.ok(calls.length >= 12);
  const anchors = [];
  const ok = await saveRecordCard(spec, {
    doc: {
      fonts: { ready: Promise.resolve() },
      body: { append(a) { anchors.push(a); } },
      createElement(tag) {
        if (tag === 'canvas') return { width: 0, height: 0, getContext: () => ctx, toBlob: (cb) => cb({ size: 1 }) };
        return { style: {}, clicked: 0, click() { this.clicked += 1; }, remove() {} };
      }
    },
    url: { createObjectURL: () => 'blob:air', revokeObjectURL() {} }
  });
  assert.equal(ok, true);
  assert.equal(anchors[0].download, 'synk-path-airport-20261208.png');
  assert.equal(anchors[0].clicked, 1);

  const allCardText = recordCardTexts(spec).join(' ');
  for (const bad of BANNED_MARKS) assert.equal(allCardText.includes(bad), false, `기록 카드 금지어: ${bad}`);
});

test('힌트 언어: 여섯 언어, 확정 이름표와 힌트 문구, 주소와 기억값, 잘못된 값은 한국어로', () => {
  assert.deepEqual([...LANGS], ['ko', 'mn', 'en', 'vi', 'zh', 'uz']);
  assert.deepEqual({ ...LANG_LABELS }, { ko: '한국어', mn: 'Монгол', en: 'English', vi: 'Tiếng Việt', zh: '中文', uz: 'Oʻzbek' });
  assert.deepEqual(pilot.languages.map((l) => [l.id, l.label]), Object.entries(LANG_LABELS));
  assert.deepEqual(pilot.languages.map((l) => l.short), ['KO', 'MN', 'EN', 'VI', 'ZH', 'UZ']);
  assert.deepEqual(Object.keys(HINT_UI), HINT_LANGS);
  assert.deepEqual({ ...HINT_UI.zh }, {
    title: '每句韩语下方都会显示中文翻译',
    say: '试着用韩语这样说',
    tip: '中文说明',
    record: '使用中文提示完成练习'
  });
  assert.deepEqual({ ...HINT_UI.uz }, {
    title: 'Har bir koreyscha satr ostida oʻzbekcha tarjima chiqadi',
    say: 'Koreys tilida shunday aytib koʻring',
    tip: 'Oʻzbekcha izoh',
    record: 'Oʻzbekcha yordam bilan mashq qilindi'
  });
  assert.equal(LANG_LABELS.uz.codePointAt(1), 0x02bb, 'Oʻzbek의 ʻ는 U+02BB');
  assert.equal(normalizeLang('UZ'), 'uz');
  assert.equal(normalizeLang('zh-Hans'), 'zh');
  assert.equal(normalizeLang('zh-CN'), 'zh');
  assert.equal(normalizeLang('ja'), 'ko');
  assert.equal(initialLang({ search: '?lang=zh' }), 'zh');
  assert.equal(initialLang({ search: '?hint=uz', stored: 'en' }), 'uz', '주소가 기억값보다 먼저');
  assert.equal(initialLang({ search: '', stored: 'zh' }), 'zh');
  assert.equal(initialLang({ search: '?lang=xx', stored: 'uz' }), 'uz');
});

test('힌트 언어: 모든 힌트와 해설 세트에 여섯 언어가 있고, 품번은 번역에도 그대로 남는다', () => {
  for (const k of pilot.cases) {
    const sets = [['voice.sayHintTranslations', k.voice.sayHintTranslations], ['voice.tipTranslations', k.voice.tipTranslations]];
    if (k.apology) sets.push(['apology.sayHintTranslations', k.apology.sayHintTranslations]);
    for (const [where, set] of sets) {
      assert.deepEqual(Object.keys(set), HINT_LANGS, `${k.id} ${where}`);
      assertZh(set.zh, `${k.id} ${where}`);
      assertUz(set.uz, `${k.id} ${where}`);
      for (const code of set.en.match(/ICN-\\d{4}/g) || []) {
        assert.ok(set.zh.includes(code) && set.uz.includes(code), `${k.id} ${where} 품번 ${code}`);
      }
    }
    for (const [order, row] of Object.entries(k.voice.sayHintByOrder || {})) {
      assert.deepEqual(Object.keys(row), ['ko', ...HINT_LANGS], `${k.id} ${order}`);
      assertZh(row.zh, `${k.id} ${order}`);
      assertUz(row.uz, `${k.id} ${order}`);
      assert.ok(row.zh.includes(order) && row.uz.includes(order), `${k.id} ${order} 품번`);
    }
  }
  // Names stay in the same romanization as English.
  assert.ok(pilot.clips.f03_yuchan_in.captions.en.includes('Kang Yuchan') && pilot.clips.f03_yuchan_in.captions.zh.includes('Kang Yuchan') && pilot.clips.f03_yuchan_in.captions.uz.includes('Kang Yuchan'), 'Kang Yuchan');
  assert.ok(pilot.clips.c3_in.captions.en.includes('Han Kyle') && pilot.clips.c3_in.captions.zh.includes('Han Kyle') && pilot.clips.c3_in.captions.uz.includes('Han Kyle'), 'Han Kyle');
  const blob = JSON.stringify(pilot) + JSON.stringify(HINT_UI) + JSON.stringify(LANG_LABELS);
  for (const bad of BANNED_ZH_UZ) assert.equal(blob.includes(bad), false, `zh, uz 금지 표현: ${bad}`);
  assert.equal(/\bball\b/i.test(blob), false, 'uz 금지 표현: ball');
});

test('힌트 언어: zh와 uz도 두 단 자막, 말하기 도크, 완료 카드 해설이 이어진다', () => {
  const s = walkTo('c1_speak').snapshot();
  for (const lang of ['zh', 'uz']) {
    const pair = captionLines(s, true, pilot, lang);
    assert.equal(pair.ko, pilot.clips.f03_yuchan_in.caption);
    assert.equal(pair.native, pilot.clips.f03_yuchan_in.captions[lang]);
    assert.equal(captionJoined(pair), `${pair.ko}\n${pair.native}`);
    assert.deepEqual(captionPair(pilot.clips.c2_cold, lang), { ko: pilot.clips.c2_cold.caption, native: pilot.clips.c2_cold.captions[lang] });

    const c1 = dockHint(walkTo('c1_voice').snapshot(), pilot, lang);
    assert.equal(c1.label, HINT_UI[lang].say);
    assert.equal(c1.ko, yuchan.voice.sayHint);
    assert.equal(c1.native, yuchan.voice.sayHintTranslations[lang]);
    const ap = dockHint(walkTo('c2_apology').snapshot(), pilot, lang);
    assert.equal(ap.ko, jayden.apology.sayHint);
    assert.equal(ap.native, jayden.apology.sayHintTranslations[lang]);
    const c2 = dockHint(walkTo('c2_voice').snapshot(), pilot, lang);
    assert.equal(c2.native, jayden.voice.sayHintByOrder['ICN-5208'][lang]);
    const s2 = walkTo('c2_apology');
    s2.skipVoice();
    s2.triggerProp('pos');
    s2.selectOrder('ICN-5201');
    s2.triggerProp('tag');
    assert.equal(dockHint(s2.snapshot(), pilot, lang).native, jayden.voice.sayHintByOrder['ICN-5201'][lang]);

    const view = debriefView(walkTo('complete').buildDebrief(), pilot, lang);
    assert.deepEqual(view.cases.map((c) => c.tipNative?.text), pilot.cases.map((k) => k.voice.tipTranslations[lang]));
    assert.ok(view.cases.every((c) => c.tipNative.label === HINT_UI[lang].tip));
    assert.deepEqual(view.cases.map((c) => c.tip), pilot.cases.map((k) => k.voice.tip), '한국어 표현은 그대로 남는다');
    assert.equal(tipNative(kyle, lang).text, kyle.voice.tipTranslations[lang]);
  }
  const app = code('src/app.mjs');
  assert.match(code('src/hint_lang.mjs'), /return id === 'zh' \? 'zh-Hans' : id;/, '중국어 힌트 줄은 간체 글꼴로');
  for (const id of ['caption-native', 'voice-hint-native', 'lang-help']) assert.match(app, new RegExp(`\\$\\('${id}'\\)\\.lang = [^;]*langTag\\(ui\\.lang\\)`), id);
  assert.match(app, /native\.lang = langTag\(ui\.lang\);/, '완료 카드 해설 줄');
});

test('기록 카드: zh와 uz 언어 줄을 그리고, 중국어 글꼴이 글꼴 목록에 있다', () => {
  const done = walkTo('complete', { mode: 'rush' });
  const date = new Date(2026, 11, 9);
  for (const lang of ['zh', 'uz']) {
    const spec = recordCardSpec(done.buildDebrief(), { pilot, lang, date });
    assert.equal(spec.lang, lang);
    assert.equal(spec.langLine, HINT_UI[lang].record);
    assert.equal(spec.fileName, 'synk-path-airport-20261209.png');
    const drawn = [];
    const ctx = new Proxy({
      font: '20px sans-serif',
      measureText(t) { return { width: [...String(t)].length * 14 }; },
      fillText(t, x, y) { drawn.push({ t: String(t), x, y, font: this.font }); },
      createLinearGradient() { return { addColorStop() {} }; },
      createRadialGradient() { return { addColorStop() {} }; }
    }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
    drawRecordCard(ctx, spec);
    const line = drawn.find((d) => d.t === spec.langLine);
    assert.ok(line, `${lang} 언어 줄을 그린다`);
    assert.match(line.font, /'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC'/);
    for (const d of drawn) assert.ok(d.x >= 0 && d.x <= RECORD_W && d.y > 0 && d.y < RECORD_H, `카드 밖 글: ${d.t}`);
    const text = recordCardTexts(spec).join('\n');
    for (const bad of [...BANNED_MARKS, ...BANNED_ZH_UZ]) assert.equal(text.includes(bad), false, `${lang} 기록 카드 금지 표현: ${bad}`);
  }
  const src = code('src/record_card.mjs');
  assert.match(src, /const FONT = "SUIT, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif";/);
  assert.match(src, /const LATIN = "InterTight, SUIT, 'Noto Sans SC', 'Microsoft YaHei', 'PingFang SC', sans-serif";/);
});

test('언어 단추 여섯 개와 캐시 토큰: 같은 모듈은 어디서나 같은 ?v=로 부른다', () => {
  const html = read('index.html');
  const box = /<div id="lang-switch"[^>]*>([\s\S]*?)<\/div>/.exec(html)[1];
  assert.equal((box.match(/class="lang-opt"/g) || []).length, 6);
  for (const l of pilot.languages) {
    const attr = l.id === 'zh' ? 'zh-Hans' : l.id;
    assert.ok(box.includes(`data-lang="${l.id}" lang="${attr}" aria-label="${l.label}"><span class="lang-full">${l.label}</span><span class="lang-short" aria-hidden="true">${l.short}</span></button>`), l.id);
  }
  assert.match(html, /<link rel="stylesheet" href="style\.css\?v=3" \/>/);
  assert.match(html, /<script type="module" src="src\/app\.mjs\?v=3"><\/script>/);
  const app = code('src/app.mjs');
  assert.match(app, /from '\.\/hint_lang\.mjs\?v=2';/);
  assert.match(app, /from '\.\/record_card\.mjs\?v=3';/);
  assert.match(app, /from '\.\/airport_ui\.mjs\?v=2';/);
  assert.match(code('src/record_card.mjs'), /from '\.\/hint_lang\.mjs\?v=1';/);
  assert.match(code('src/airport_ui.mjs'), /from '\.\/hint_lang\.mjs\?v=1';/);
  // One token per module across every file that imports it (mixing ?v= and none makes the cache check warn).
  const files = SRC_FILES.map((rel) => path.join(ROOT, rel));
  const tokens = moduleTokens(files.flatMap((file) => [file, ...sharedFilesOf(file)]));
  assert.ok(tokens.has(path.resolve(ROOT, '../path-vr-shared/hint_lang.mjs')));
  assert.ok(tokens.has(path.resolve(ROOT, '../path-vr-shared/ui_common.mjs')));
  for (const [mod, set] of tokens) assert.equal(set.size, 1, `${mod}: ${[...set].join(', ')}`);
  const css = read('style.css');
  assert.match(css, /@media \(max-width: 1340px\) \{\s*\.lang-full \{ display: none; \}/, '1340px부터 언어는 두 글자 줄임');
  assert.match(css, /\.lang-opt \{[^}]*min-width: 34px;[^}]*padding: 0 8px;/);
  assert.match(css, /@media \(max-width: 860px\) \{\s*\.progress-chips \{ left: 10px;/, '860px부터 진행 칩은 점과 지금 이름만');
  assert.match(css, /\.top-controls \{ flex-direction: column-reverse;[^}]*\}\s*\.lang-opt \{ min-width: 30px; padding: 0 6px; \}/, '휴대폰에서는 언어 줄이 화면 설정 아래 둘째 줄');
});

test('HTML, CSS, 대비 4.5:1, 8직무 탭, OG 메타, 로컬 완주 도장, 키오스크 연속성, 금지 표현 없음', () => {
  const html = read('index.html');
  const css = read('style.css');
  const appSrc = code('src/app.mjs');
  const dataSrc = read('data/airport_pilot.json');

  assert.match(html, /property="og:url" content="https:\/\/synk\.im\/path\/airport\/"/);
  assert.match(html, /property="og:image" content="https:\/\/synk\.im\/path\/vr\/assets\/og\/og-airport\.png"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  for (const href of ['/path/vr/', '/path/workday/', '/path/trade/', '/path/medical/', '/path/kbeauty/', '/path/cafe/', '/path/startup/']) {
    assert.ok(html.includes(`href="${href}"`), `링크 누락: ${href}`);
  }
  assert.match(html, /<span class="job-tab is-active" aria-current="page">인천공항 체크인<\/span>/);
  assert.match(html, /id="btn-share-record"/);
  assert.match(html, /id="btn-sound"[^>]*aria-pressed="true"/);
  assert.match(html, /href="\/reserve\/path\/\?from=path-airport-vr&amp;lang=ko"/);
  assert.match(appSrc, /synk-path-vr-stamps/);
  assert.match(appSrc, /recordCompletionStamp\(job\.key/);
  assert.match(appSrc, /key: 'airport',/);
  assert.match(appSrc, /synk-path-vr-booth/);
  assert.match(read('server.mjs'), /SYNK PATH INCHEON AIRPORT CHECK-IN VR LIVE/);

  const bg = hexRgb('#0c1422');
  assert.ok(ratio(hexRgb('#eef4fc'), bg) >= 4.5, 'ink contrast');
  assert.ok(ratio(hexRgb('#c5d3e8'), bg) >= 4.5, 'ink-soft contrast');
  assert.ok(ratio(over(hexRgb('#eef4fc'), 0.72, bg), bg) >= 4.5, 'ink-faint contrast');
  assert.ok(ratio(hexRgb('#85c8ff'), bg) >= 4.5, 'accent contrast');
  assert.ok(ratio(hexRgb('#f2cb7a'), bg) >= 4.5, 'amber contrast');
  assert.ok(ratio(bg, hexRgb('#62b1f5')) >= 4.5, 'btn-gold contrast');

  for (const [name, content] of [['index.html', html], ['data/airport_pilot.json', dataSrc], ['src/airport_ui.mjs', code('src/airport_ui.mjs')], ['src/record_card.mjs', code('src/record_card.mjs')], ['src/hint_lang.mjs', code('src/hint_lang.mjs')]]) {
    for (const bad of BANNED_MARKS) assert.equal(content.includes(bad), false, `${name} 금지 표현: ${bad}`);
  }
  for (const rel of SRC_FILES) {
    assert.equal(DEVICE_VOICE.test(code(rel)), false, `${rel} 기기 음성 금지`);
  }
  assert.match(code('src/voice_mic.mjs'), /getUserMedia/, '공용 마이크 구현까지 기기 음성 검사 대상에 들어간다');
});

test('서버: 경로 보호, RFC 9110 Range(206/416), HTTP 200/403/404 동작', async () => {
  assert.equal(resolveRequestPath('/../secret').forbidden, true);
  assert.deepEqual(parseRange('bytes=0-99', 200), { start: 0, end: 99 });
  assert.deepEqual(parseRange('bytes=-50', 200), { start: 150, end: 199 });
  assert.equal(parseRange('bytes=-', 200), 'invalid');
  assert.equal(parseRange('bytes=300-400', 200), 'invalid');
  const server = await createAirportServer(0);
  try {
    const port = server.address().port;
    const res = await new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${port}/data/airport_pilot.json`, (r) => {
        const chunks = [];
        r.on('data', (c) => chunks.push(c));
        r.on('end', () => resolve({ status: r.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      }).on('error', reject);
    });
    assert.equal(res.status, 200);
    assert.equal(JSON.parse(res.body).id, 'airport-checkin-cinema-shift');
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('5차 회귀(A1): CSP는 style-src \'self\'만 허용하고 인라인 스타일을 열지 않는다', () => {
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(read('index.html'))?.[1] || '';
  assert.match(csp, /style-src 'self';/);
  assert.equal(csp.includes("'unsafe-inline'"), false);
});

test('5차 회귀(A2): c2 음성 안내 문구와 건네기 단추가 확정한 조치(ICN-5201, ICN-5208)를 따른다', () => {
  const gate = walkTo('c2_apology');
  gate.skipVoice();
  gate.triggerProp('pos');
  assert.equal(gate.selectOrder('ICN-5201').ok, true);
  gate.triggerProp('tag');
  const g = gate.snapshot();
  assert.equal(g.voiceKind, 'approval');
  assert.equal(g.voicePrompt, '확정한 게이트 현장 확인 안내 내역을 직접 말씀해 주세요');
  assert.equal(g.voiceSkipLabel, '마이크 없이 게이트 안내표 건네기');

  const fix = walkTo('c2_voice');
  const f = fix.snapshot();
  assert.equal(f.voiceKind, 'approval');
  assert.equal(f.voicePrompt, '확정한 우선 탑승과 음향 장비 취급주의 태그 발급 내역을 직접 말씀해 주세요');
  assert.equal(f.voiceSkipLabel, '마이크 없이 재발급 탑승권 건네기');
  assert.notEqual(g.voicePrompt, f.voicePrompt);
  assert.notEqual(g.voiceSkipLabel, f.voiceSkipLabel);

  const v = pilot.cases.find((c) => c.id === 'c2').voice;
  assert.equal(v.voicePrompt, '확정한 탑승과 음향 장비 안내 내역을 직접 말씀해 주세요');
  assert.equal(v.voiceSkip, '마이크 없이 탑승 안내 건네기');
});

test('5차 회귀(B2): 천 단위 쉼표가 찍힌 받아쓰기(5,104, 5,101)도 번호로 읽는다', () => {
  const ok = matchVoiceApproval('5,104번 안내', { target: '5104', wrongOrders: ['5101', '5102', '5103'] });
  assert.equal(ok.matched, true);
  assert.ok(ok.hits.includes('5104'));
  const wrong = matchVoiceApproval('5,101번', { target: '5104', wrongOrders: ['5101', '5102', '5103'] });
  assert.equal(wrong.matched, false);
  assert.equal(wrong.reason, 'wrong-order');
});

test('5차 회귀(B3): ICN 또는 아이씨엔 접두 뒤 두 음절 번호 읽기(백일)를 인정한다', () => {
  for (const said of ['ICN 백일', '아이씨엔 백일']) {
    const r = matchVoiceApproval(said, { target: '101', wrongOrders: [], keywords: [] });
    assert.equal(r.matched, true, said);
    assert.equal(r.reason, 'keyword', said);
    assert.ok(r.hits.includes('백일'), said);
  }
});

test('5차 회귀(D3): style.css에 옛 로즈골드와 플럼 색이 남아 있지 않다', () => {
  const css = read('style.css').toLowerCase();
  for (const old of ['#fae1cf', '#a87559', '#f5d4be', 'rgba(38, 24, 34', 'rgba(16, 10, 15', '#e2d4ce', '#f8ddcb', '#f7c5a6', '#ddd0ca', '#cab9b2', '#fceded', '#e8a27c', 'rose-gold', 'skin check', 'beauty pos', "soi's"]) {
    assert.equal(css.includes(old), false, `옛 색이나 흔적 남음: ${old}`);
  }
});

test('6차 회귀(F5): 3D 무대에 K-뷰티 로즈골드와 플럼 잔재가 없고 공항 네이비 색을 쓴다', () => {
  const stageSrc = code('src/airport_stage.mjs');
  const lower = stageSrc.toLowerCase();
  for (const old of ['roseGold', '0xc2937b', '#33242b', 'rgba(16, 10, 15', '0xe3d6ce', '#cef0ea', '0x80d9c3', 'rgba(255, 240, 232', 'rgba(18, 10, 16', 'rgba(20, 12, 18']) {
    assert.equal(stageSrc.includes(old) || lower.includes(old.toLowerCase()), false, `옛 색이나 흔적 남음: ${old}`);
  }
  assert.match(stageSrc, /base: '#162235'/, '바닥 바탕');
  assert.match(stageSrc, /tiles: \['rgba\(214, 238, 255, 0\.03\)', 'rgba\(8, 14, 26, 0\.08\)'\]/, '바닥 타일 음영');
  assert.match(stageSrc, /grain: \['#85c8ff', '#a9bdd8'\]/, '바닥 입자');
  assert.match(stageSrc, /grid: 'rgba\(10, 18, 32, 0\.55\)'/, '바닥 격자선');
  assert.match(stageSrc, /color: 0xd8e6f4, roughness: 0\.9/, '천장');
  assert.match(stageSrc, /trim: \{ color: 0x628db8, roughness: 0\.32, metalness: 0\.72 \}/, '기둥과 몰딩');
  assert.equal((stageSrc.match(/trimMat\)/g) || []).length, 3, '기둥과 몰딩 세 곳 모두 새 재질');
  assert.match(stageSrc, /caption: \{ fill: 'rgba\(10, 17, 30, 0\.80\)'/, '헤드셋 자막 배경');
  assert.match(stageSrc, /sub: '#fbe5b4' \}/, '헤드셋 보조 자막');
  assert.match(stageSrc, /ray: 0x85c8ff/, 'XR 포인터 광선');
});

test('6차 회귀(F1): 키오스크 기본 언어는 세션 값을 지키고 손님 언어로 덮지 않는다', () => {
  const appSrc = code('src/app.mjs');
  assert.match(appSrc, /const baseLang = saved\?\.enabled && saved\?\.baseLang\s*\? normalizeLang\(saved\.baseLang\)\s*: normalizeLang\(params\.get\('lang'\) \|\| params\.get\('hint'\) \|\| 'ko'\);/);
  const savedAt = appSrc.indexOf("saved = JSON.parse(sessionStorage.getItem(BOOTH_SESSION_KEY) || 'null')");
  assert.ok(savedAt > 0 && savedAt < appSrc.indexOf('const baseLang = saved?.enabled'), '세션을 먼저 읽고 기본 언어를 정한다');
  assert.match(appSrc, /q\.set\('lang', boothKiosk\.baseLang\)/);
  assert.match(appSrc, /initialLang\(\{ search: location\.search, stored: readStoredLang\(boothKiosk\) \}\)/, '주소에 언어가 없으면 현재 방문자가 고른 언어를 쓴다');
});
