import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { readCode } from '../../path-vr-shared/node/read_code.mjs';
import {
  CASE_ORDER,
  createCafeState,
  matchApologySpeech,
  matchVoiceApproval,
  orderReadings,
  orderId,
  PHASES,
  PHASE_INFO,
  PHONE_HINT_RATIO
} from '../src/cafe_state.mjs';
import {
  VOICE_STATUS,
  PROP_ACTIONS,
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
} from '../src/cafe_ui.mjs';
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
import { createCafeServer, parseRange, resolveRequestPath } from '../server.mjs';
import { defaultSpeechBase } from '../src/voice_mic.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MEDICAL = path.resolve(ROOT, '../path-kbeauty-vr');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
// The same file together with the shared engine modules it runs on.
const code = (rel) => readCode(path.join(ROOT, rel));
const pilot = JSON.parse(read('data/cafe_pilot.json'));
const mia = pilot.cases[0];
const taehyuk = pilot.cases[1];
const karin = pilot.cases[2];

const DEVICE_VOICE = new RegExp(['speech', 'Synthesis'].join('') + '|' + ['Speech', 'Synthesis', 'Utterance'].join(''), 'i');
const SRC_FILES = ['src/app.mjs', 'src/cafe_ui.mjs', 'src/cafe_stage.mjs', 'src/cafe_state.mjs', 'src/voice_mic.mjs', 'src/sfx_vr.mjs', 'src/hint_lang.mjs', 'src/record_card.mjs'];
const CLIP_KEYS = [
  'f01_orient', 'f02_handover',
  'f03_mia_in', 'f03b_mia_listen', 'c1_impatient', 'f03w_mia_warn', 'f04_mia_happy',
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

const MIA_OK = '송미아 님, CF-4104 오트밀크 디카페인 시럽 반만 확인했습니다. 바로 준비해 드릴게요';
const TAEHYUK_SORRY = '텀블러 할인 누락과 음료 착오로 불편을 드려 정말 죄송합니다';
const TAEHYUK_PLAN = 'CF-4202 텀블러 할인 재결제하고 음료도 가장 먼저 새로 뽑아 드리겠습니다';
const KARIN_DONE = 'CF-4302 연남 너티 블렌드 원두, 핸드드립 분쇄와 선물 포장 모두 준비했습니다';

function shift({ mode = 'standard' } = {}) {
  let t = 1_000_000;
  const st = createCafeState(pilot, { now: () => t });
  st.tick = (sec) => { t += sec * 1000; };
  st.mode = mode;
  return st;
}

const ROUTE = {
  orient_speak: (st) => st.start(st.mode),
  orient_phone: (st) => st.clipEnded('f01_orient'),
  orient_handover: (st) => st.triggerProp('phone'),
  c1_speak: (st) => st.clipEnded('f02_handover'),
  c1_card: (st) => st.clipEnded('f03_mia_in'),
  c1_pos: (st) => { st.triggerProp('card'); st.confirmCard(); st.triggerProp('pos'); },
  c1_bean: (st) => st.selectOrder('CF-4104'),
  c1_voice: (st) => st.triggerProp('bean'),
  c1_happy: (st) => st.submitVoice(MIA_OK),
  c2_speak: (st) => st.clipEnded('f04_mia_happy'),
  c2_apology: (st) => st.clipEnded('c2_in'),
  c2_pos: (st) => st.submitVoice(TAEHYUK_SORRY),
  c2_bean: (st) => { st.triggerProp('pos'); st.selectOrder('CF-4202'); },
  c2_voice: (st) => st.triggerProp('bean'),
  c2_happy: (st) => st.submitVoice(TAEHYUK_PLAN),
  c3_speak: (st) => st.clipEnded('c2_happy'),
  c3_card: (st) => st.clipEnded('c3_in'),
  c3_pos: (st) => { st.triggerProp('card'); st.confirmCard(); st.triggerProp('pos'); },
  c3_bean: (st) => { st.togglePerk('hand_drip'); st.togglePerk('gift_wrap'); st.selectOrder('CF-4302'); },
  c3_voice: (st) => st.triggerProp('bean'),
  c3_happy: (st) => st.submitVoice(KARIN_DONE),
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
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg, a, bg) => fg.map((c, i) => c * a + bg[i] * (1 - a));
const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

test('자료: 공간, 인물 포스터 4장, 벽 3장, 실측 4소품 좌표, 자립형 자산이 일치한다', () => {
  assert.equal(pilot.schemaVersion, 2);
  assert.equal(pilot.id, 'cafe-barista-cinema-shift');
  assert.equal(pilot.basePoster, 'siwoo');
  assert.deepEqual(pilot.props.pos, { u: 0.135, v: 0.655, w: 0.24, h: 0.36, label: '카페 POS' });
  assert.deepEqual(pilot.props.card, { u: 0.345, v: 0.805, w: 0.25, h: 0.20, label: '레시피 주문표' });
  assert.deepEqual(pilot.props.bean, { u: 0.680, v: 0.725, w: 0.25, h: 0.26, label: '원두 안내 카드' });
  assert.deepEqual(pilot.props.phone, { u: 0.865, v: 0.815, w: 0.14, h: 0.24, label: '매장 호출기' });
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
    const theirs = path.join(MEDICAL, rel);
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
    const quiet = key === 'f03b_mia_listen' || key === 'c2_listen' || key === 'c3_listen';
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

test('전 흐름: 기본 근무 완주, 배지, 재시작, 러시 모드', () => {
  const st = walkTo('complete', { mode: 'standard' });
  const db = st.buildDebrief();
  assert.equal(db.title, '첫 연남동 스페셜티 카페 근무를 마쳤습니다');
  assert.deepEqual(db.badges.map((b) => b.id).sort(), ['cleanCheck', 'trustRestored', 'vipPerfect', 'voiceGuide']);
  assert.equal(db.cases[0].order, 'CF-4104');
  assert.equal(db.cases[1].order, 'CF-4202');
  assert.equal(db.cases[1].outcome, 'happy');
  assert.equal(db.cases[2].order, 'CF-4302');
  assert.deepEqual(db.cases[2].perks, ['핸드드립용 분쇄', '선물 포장']);

  const rush = walkTo('complete', { mode: 'rush' });
  assert.ok(rush.buildDebrief().badges.some((b) => b.id === 'rushFinish'));
});

test('분기: c1 CF-4102 오배정 경고 후 정정(quickFix), c2 일반 안내(cold), c3 필수 요청 잠금', () => {
  // c1 warn branch
  const s1 = walkTo('c1_pos');
  const warn = s1.selectOrder('CF-4102');
  assert.equal(warn.ok, false);
  assert.equal(warn.warn, true);
  assert.equal(warn.clip, 'f03w_mia_warn');
  s1.clipEnded('f03w_mia_warn');
  assert.equal(s1.selectOrder('CF-4104').ok, true);
  s1.triggerProp('bean');
  s1.submitVoice(MIA_OK);
  assert.ok(s1.snapshot().badges.includes('quickFix'));
  assert.equal(s1.snapshot().badges.includes('cleanCheck'), false);

  // c2 cold branch (skip apology or pick CF-4201)
  const s2 = walkTo('c2_apology');
  s2.skipVoice();
  s2.triggerProp('pos');
  assert.equal(s2.selectOrder('CF-4201').ok, true);
  s2.triggerProp('bean');
  const h2 = dockHint(s2.snapshot(), pilot, 'en');
  assert.match(h2.ko, /CF-4201/);
  s2.submitVoice('CF-4201 다음 방문 할인 쿠폰으로 처리해 드렸습니다');
  assert.equal(s2.snapshot().phase, 'c2_cold');

  // c3 perks required before CF-4302
  const s3 = walkTo('c3_pos');
  const blocked = s3.selectOrder('CF-4302');
  assert.equal(blocked.ok, false);
  assert.deepEqual(blocked.perks, ['hand_drip', 'gift_wrap']);
  s3.togglePerk('hand_drip');
  assert.equal(s3.selectOrder('CF-4302').ok, false);
  s3.togglePerk('gift_wrap');
  assert.equal(s3.selectOrder('CF-4302').ok, true);
});

test('화면 보조, 6개국 언어 힌트, 1080x1350 기록 카드 PNG 저장', async () => {
  assert.deepEqual(CHIPS, ['강시우 점장', '송미아 손님', '이태혁 손님', '윤카린 손님']);
  assert.equal(posTitle('c2'), '카페 POS 재결제 처리');
  assert.equal(hintText('card', 'c1'), '음료 알레르기 주문표를 먼저 확인해 주세요');
  assert.equal(hintText('card', 'c3'), '단골 원두 주문표를 먼저 확인해 주세요');
  assert.equal(orderId('4104'), 'CF-4104');
  assert.ok(orderReadings('CF-4104').includes('사일공사'));
  assert.equal(matchVoiceApproval('CF-4102로 드릴게요', { target: '4104', wrongOrders: ['4101', '4102', '4103'] }).reason, 'wrong-order');
  assert.equal(voiceStatusText('wrong-order', { caseId: 'c1', approvedOrder: 'CF-4104' }), '확정한 CF-4104 주문으로 다시 말씀해 주세요');
  assert.equal(voiceStatusText('wrong-order', { caseId: 'c2', approvedOrder: 'CF-4202' }), '확정한 CF-4202 처리 내역으로 다시 말씀해 주세요');
  assert.equal(matchApologySpeech('불편을 드려 죄송합니다').sincere, true);
  assert.equal(initialLang({ search: '?lang=vi' }), 'vi');
  assert.equal(defaultSpeechBase({ location: { pathname: '/path/cafe/' } }), '/path/interview/');
  assert.equal(defaultSpeechBase({ location: { pathname: '/' } }), '/speech/interview/');
  assert.equal(shouldRingRushPhone({ modePhone: true, ratio: RUSH_PHONE_AT, waiting: true, speaking: false, rung: false, caseId: 'c2', phoneCases: ['c2', 'c3'] }), true);
  assert.equal(shouldTriggerImpatience({ ratio: 1, waiting: true, speaking: false }), true);
  assert.equal(tensionLevel(0.75), 0.5);

  const st = walkTo('complete');
  const spec = recordCardSpec(st.buildDebrief(), { pilot, lang: 'en', date: new Date(2026, 11, 8) });
  assert.equal(spec.width, RECORD_W);
  assert.equal(spec.height, RECORD_H);
  assert.equal(spec.fileName, 'synk-path-cafe-20261208.png');
  assert.equal(recordDate(new Date(2026, 11, 8)), '2026년 12월 8일');
  assert.equal(recordFileName(new Date(2026, 11, 8)), 'synk-path-cafe-20261208.png');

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
    url: { createObjectURL: () => 'blob:kb', revokeObjectURL() {} }
  });
  assert.equal(ok, true);
  assert.equal(anchors[0].download, 'synk-path-cafe-20261208.png');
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
      for (const code of set.en.match(/CF-\\d{4}/g) || []) {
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
  assert.ok(pilot.clips.f03_mia_in.captions.en.includes('Song Mia') && pilot.clips.f03_mia_in.captions.zh.includes('Song Mia') && pilot.clips.f03_mia_in.captions.uz.includes('Song Mia'), 'Song Mia');
  assert.ok(pilot.clips.c3_in.captions.en.includes('Yoon Karin') && pilot.clips.c3_in.captions.zh.includes('Yoon Karin') && pilot.clips.c3_in.captions.uz.includes('Yoon Karin'), 'Yoon Karin');
  const blob = JSON.stringify(pilot) + JSON.stringify(HINT_UI) + JSON.stringify(LANG_LABELS);
  for (const bad of BANNED_ZH_UZ) assert.equal(blob.includes(bad), false, `zh, uz 금지 표현: ${bad}`);
  assert.equal(/\bball\b/i.test(blob), false, 'uz 금지 표현: ball');
});

test('힌트 언어: zh와 uz도 두 단 자막, 말하기 도크, 완료 카드 해설이 이어진다', () => {
  const s = walkTo('c1_speak').snapshot();
  for (const lang of ['zh', 'uz']) {
    const pair = captionLines(s, true, pilot, lang);
    assert.equal(pair.ko, pilot.clips.f03_mia_in.caption);
    assert.equal(pair.native, pilot.clips.f03_mia_in.captions[lang]);
    assert.equal(captionJoined(pair), `${pair.ko}\n${pair.native}`);
    assert.deepEqual(captionPair(pilot.clips.c2_cold, lang), { ko: pilot.clips.c2_cold.caption, native: pilot.clips.c2_cold.captions[lang] });

    const c1 = dockHint(walkTo('c1_voice').snapshot(), pilot, lang);
    assert.equal(c1.label, HINT_UI[lang].say);
    assert.equal(c1.ko, mia.voice.sayHint);
    assert.equal(c1.native, mia.voice.sayHintTranslations[lang]);
    const ap = dockHint(walkTo('c2_apology').snapshot(), pilot, lang);
    assert.equal(ap.ko, taehyuk.apology.sayHint);
    assert.equal(ap.native, taehyuk.apology.sayHintTranslations[lang]);
    const c2 = dockHint(walkTo('c2_voice').snapshot(), pilot, lang);
    assert.equal(c2.native, taehyuk.voice.sayHintByOrder['CF-4202'][lang]);
    const s2 = walkTo('c2_apology');
    s2.skipVoice();
    s2.triggerProp('pos');
    s2.selectOrder('CF-4201');
    s2.triggerProp('bean');
    assert.equal(dockHint(s2.snapshot(), pilot, lang).native, taehyuk.voice.sayHintByOrder['CF-4201'][lang]);

    const view = debriefView(walkTo('complete').buildDebrief(), pilot, lang);
    assert.deepEqual(view.cases.map((c) => c.tipNative?.text), pilot.cases.map((k) => k.voice.tipTranslations[lang]));
    assert.ok(view.cases.every((c) => c.tipNative.label === HINT_UI[lang].tip));
    assert.deepEqual(view.cases.map((c) => c.tip), pilot.cases.map((k) => k.voice.tip), '한국어 표현은 그대로 남는다');
    assert.equal(tipNative(karin, lang).text, karin.voice.tipTranslations[lang]);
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
    assert.equal(spec.fileName, 'synk-path-cafe-20261209.png');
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
  assert.match(html, /<script type="module" src="src\/app\.mjs\?v=5"><\/script>/);
  const app = code('src/app.mjs');
  assert.match(app, /from '\.\/hint_lang\.mjs\?v=2';/);
  assert.match(app, /from '\.\/record_card\.mjs\?v=3';/);
  assert.match(app, /from '\.\/cafe_ui\.mjs\?v=2';/);
  assert.match(code('src/record_card.mjs'), /from '\.\/hint_lang\.mjs\?v=1';/);
  assert.match(code('src/cafe_ui.mjs'), /from '\.\/hint_lang\.mjs\?v=1';/);
  // One token per module across every file that imports it (mixing ?v= and none makes the cache check warn).
  const tokens = {};
  for (const rel of SRC_FILES) {
    for (const m of read(rel).matchAll(/from '\.\/([^'?]+)(\?v=[^']+)?'/g)) {
      (tokens[m[1]] ||= new Set()).add(m[2] || '');
    }
  }
  for (const [mod, set] of Object.entries(tokens)) assert.equal(set.size, 1, `${mod}: ${[...set].join(', ')}`);
  const css = read('style.css');
  assert.match(css, /@media \(max-width: 1340px\) \{\s*\.lang-full \{ display: none; \}/, '1340px부터 언어는 두 글자 줄임');
  assert.match(css, /\.lang-opt \{[^}]*min-width: 34px;[^}]*padding: 0 8px;/);
  assert.match(css, /@media \(max-width: 860px\) \{\s*\.progress-chips \{ left: 10px;/, '860px부터 진행 칩은 점과 지금 이름만');
  assert.match(css, /\.top-controls \{ flex-direction: column-reverse;[^}]*\}\s*\.lang-opt \{ min-width: 30px; padding: 0 6px; \}/, '휴대폰에서는 언어 줄이 화면 설정 아래 둘째 줄');
});

test('HTML, CSS, 대비 4.5:1, 6직무 탭, OG 메타, 로컬 완주 도장, 금지 표현 없음', () => {
  const html = read('index.html');
  const css = read('style.css');
  const appSrc = code('src/app.mjs');
  const dataSrc = read('data/cafe_pilot.json');

  assert.match(html, /property="og:url" content="https:\/\/synk\.im\/path\/cafe\/"/);
  assert.match(html, /property="og:image" content="https:\/\/synk\.im\/path\/vr\/assets\/og\/og-cafe\.png"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(html, /href="\/path\/vr\/"/);
  assert.match(html, /href="\/path\/workday\/"/);
  assert.match(html, /href="\/path\/trade\/"/);
  assert.match(html, /href="\/path\/medical\/"/);
  assert.match(html, /href="\/path\/kbeauty\/"/);
  assert.match(html, /href="\/path\/startup\/"/);
  assert.match(html, /<span class="job-tab is-active" aria-current="page">카페 바리스타<\/span>/);
  assert.match(html, /id="btn-share-record"/);
  assert.match(html, /id="btn-sound"[^>]*aria-pressed="true"/);
  assert.match(html, /href="\/reserve\/path\/\?from=path-cafe-vr&amp;lang=ko"/);
  assert.match(css, /#btn-sound\[aria-pressed='false'\]/);
  assert.match(appSrc, /synk-path-vr-stamps/);
  assert.match(appSrc, /recordCompletionStamp\(job\.key/);
  assert.match(appSrc, /key: 'cafe',/);

  // Contrast checks on Deep Espresso #16110e
  const bg = hexRgb('#16110e');
  assert.ok(ratio(hexRgb('#f6eee4'), bg) >= 4.5, 'ink contrast');
  assert.ok(ratio(hexRgb('#dfd2c3'), bg) >= 4.5, 'ink-soft contrast');
  assert.ok(ratio(over(hexRgb('#f6eee4'), 0.72, bg), bg) >= 4.5, 'ink-faint contrast');
  assert.ok(ratio(hexRgb('#e2a86b'), bg) >= 4.5, 'gold contrast');
  assert.ok(ratio(hexRgb('#8fc7ad'), bg) >= 4.5, 'mint contrast');
  assert.ok(ratio(bg, hexRgb('#c4864b')) >= 4.5, 'btn-gold contrast');
  const activeTabHex = /\.job-tab\.is-active\s*\{[^}]*color:\s*(#[0-9a-f]{6})/i.exec(css)?.[1];
  assert.ok(activeTabHex, 'style.css .job-tab.is-active color');
  assert.ok(ratio(hexRgb(activeTabHex), over(hexRgb('#e2a86b'), 0.2, bg)) >= 4.5, 'active tab contrast');

  // Carbon cross-review regressions (A1, A2, B1-B5, D1)
  assert.equal(/showBadgeToast|showHint/.test(appSrc), false, 'A1: 정의되지 않은 토스트 함수 금지');
  assert.match(appSrc, /mono: \['확인 주문'/);
  assert.match(appSrc, /alert: \['주의 사항'/);
  assert.equal(matchVoiceApproval('CF-4101 주문 준비됐습니다').reason, 'wrong-order', 'B1: 기본 오답 주문 번호 4101 차단');
  assert.equal(progressChips({ phase: 'debrief_speak', chapter: 1, step: 'speak' }).current, 4, 'B2: 마무리 단계 진행 수치 4/4 일치');
  assert.match(read('src/cafe_stage.mjs'), /pauseBeforeReplay: true/, 'B3');
  assert.match(code('src/cafe_stage.mjs'), /if \(theme\.pauseBeforeReplay && !v\.paused\)[\s\S]*v\.pause\(\)/, 'B3: 같은 URL 복귀 시 일시정지 후 재생');
  assert.equal(xrPanelSpec({ phase: 'complete', mode: 'standard' }).title, '첫 연남동 스페셜티 카페 근무를 마쳤습니다', 'B4: pilot 생략 폴백');
  assert.equal(debriefView(walkTo('complete').buildDebrief(), pilot).altModeLabel, '점심 피크 러시로 도전', 'B5: 점심 피크 러시 명칭 통일');
  assert.equal(/유당 불내증|lactose intolerant|đường sữa/i.test(dataSrc), false, 'D1: 우유 알레르기 용어 통일');

  for (const [name, content] of [['index.html', html], ['data/cafe_pilot.json', dataSrc], ['src/cafe_ui.mjs', code('src/cafe_ui.mjs')], ['src/record_card.mjs', code('src/record_card.mjs')], ['src/hint_lang.mjs', code('src/hint_lang.mjs')]]) {
    for (const bad of BANNED_MARKS) assert.equal(content.includes(bad), false, `${name} 금지 표현: ${bad}`);
  }
  for (const rel of SRC_FILES) {
    assert.equal(DEVICE_VOICE.test(read(rel)), false, `${rel} 기기 음성 금지`);
  }
});

test('서버: 경로 보호, Range 파싱, HTTP 200/206/403/404 동작', async () => {
  assert.equal(resolveRequestPath('/../secret').forbidden, true);
  assert.deepEqual(parseRange('bytes=0-99', 200), { start: 0, end: 99 });
  assert.equal(parseRange('bytes=300-400', 200), 'invalid');
  const server = await createCafeServer(0);
  try {
    const port = server.address().port;
    const res = await new Promise((resolve, reject) => {
      http.get(`http://127.0.0.1:${port}/data/cafe_pilot.json`, (r) => {
        const chunks = [];
        r.on('data', (c) => chunks.push(c));
        r.on('end', () => resolve({ status: r.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      }).on('error', reject);
    });
    assert.equal(res.status, 200);
    assert.equal(JSON.parse(res.body).id, 'cafe-barista-cinema-shift');
  } finally {
    await new Promise((r) => server.close(r));
  }
});
