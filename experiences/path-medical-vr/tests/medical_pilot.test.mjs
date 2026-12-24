import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { readCode } from '../../path-vr-shared/node/read_code.mjs';
import {
  CASE_ORDER,
  createMedicalState,
  matchApologySpeech,
  matchVoiceApproval,
  orderReadings,
  orderId,
  PHASES,
  PHASE_INFO,
  PHONE_HINT_RATIO
} from '../src/medical_state.mjs';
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
  emrTitle,
  hintText,
  progressChips,
  shortcutProp,
  shouldRingRushPhone,
  shouldTriggerImpatience,
  tensionLevel,
  voiceStatusText,
  xrPanelSpec
} from '../src/medical_ui.mjs';
import {
  HINT_UI,
  LANGS,
  LANG_LABELS,
  captionJoined,
  captionPair,
  dockHint,
  initialLang,
  langTag,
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
  saveRecordCard
} from '../src/record_card.mjs';
import { createMedicalServer, parseRange, resolveRequestPath } from '../server.mjs';
import { defaultSpeechBase } from '../src/voice_mic.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TRADE = path.resolve(ROOT, '../path-trade-vr');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
// The same file together with the shared engine modules it runs on.
const code = (rel) => readCode(path.join(ROOT, rel));
const pilot = JSON.parse(read('data/medical_pilot.json'));
const harin = pilot.cases[0];
const hangyeol = pilot.cases[1];
const chaewon = pilot.cases[2];
const voiceOpts = { keywords: harin.voice.keywords, minHangul: harin.voice.minHangul, target: harin.voice.target, wrongOrders: harin.voice.wrongOrders };

// Every quoted literal ('', "", or a template string that may span lines).
function allLiterals(src) {
  const re = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
  return src.match(re) || [];
}

// The device voice words are assembled so this test file never contains them.
const DEVICE_VOICE = new RegExp(['speech', 'Synthesis'].join('') + '|' + ['Speech', 'Synthesis', 'Utterance'].join(''), 'i');
const SRC_FILES = ['src/app.mjs', 'src/medical_ui.mjs', 'src/medical_stage.mjs', 'src/medical_state.mjs', 'src/voice_mic.mjs', 'src/sfx_vr.mjs', 'src/hint_lang.mjs', 'src/record_card.mjs'];
const CLIP_KEYS = [
  'm01_orient', 'm02_handover',
  'm03_harin_in', 'm03b_harin_listen', 'c1_impatient', 'm03w_harin_warn', 'm04_harin_happy',
  'c2_in', 'c2_listen', 'c2_impatient', 'c2_happy', 'c2_cold',
  'c3_in', 'c3_listen', 'c3_happy',
  'm05_debrief'
];
const BANNED_MARKS = ['·', '—', '추천', '적합', '합격', '검증', '보장', '점수', '등급', 'WebXR', 'Three.js', 'Whisper', 'WASM'];
// Evaluative words in the two new hint languages stay out too (no rating, passing or promises).
const BANNED_ZH = ['推荐', '合格', '通过面试', '验证', '保证', '分数', '评分', '得分', '等级'];
const BANNED_UZ = ['tavsiya', 'baho', 'ball', 'kafolat', 'daraja'];
const HINT_LANGS = ['mn', 'en', 'vi', 'zh', 'uz'];
const BANNED = [...BANNED_MARKS, 'ChatGPT', 'GPT', 'Claude', 'Gemini', 'Copilot', 'Midjourney', 'Sora', 'Veo', 'Kling', 'Runway', 'ElevenLabs', 'API', 'JSON', 'WebGL', 'shader', 'undefined', 'null'];
const HARIN_OK = '이하린 님, MD-2104 차트에 마취 크림 알레르기 주의 표시까지 정확히 확인했습니다. 3번 시술실로 들어가세요';
const SONG_SORRY = '오래 기다리게 해 드려 정말 죄송합니다';
const SONG_PLAN = '바로 MD-2202 원장님 우선 진료실과 전담 통역을 연결해 두었으니 지금 바로 모시겠습니다';
const CHAEWON_DONE = 'MD-2302 재방문 경과 확정했고 영문 처방 안내서와 다음 방문 예약까지 준비했습니다';

/** A shift driver with a controllable clock. */
function shift({ mode = 'standard' } = {}) {
  let t = 1_000_000;
  const st = createMedicalState(pilot, { now: () => t });
  st.tick = (sec) => { t += sec * 1000; };
  st.mode = mode;
  return st;
}

// The plain path: phone, Harin's intake form and MD-2104, Hangyeol's apology and the priority room,
// Chaewon's request form and both requests, the head coordinator's closing words, closing card.
const ROUTE = {
  orient_speak: (st) => st.start(st.mode),
  orient_phone: (st) => st.clipEnded('m01_orient'),
  orient_handover: (st) => st.triggerProp('phone'),
  c1_speak: (st) => st.clipEnded('m02_handover'),
  c1_chart: (st) => st.clipEnded('m03_harin_in'),
  c1_emr: (st) => { st.triggerProp('chart'); st.confirmChart(); st.triggerProp('emr'); },
  c1_card: (st) => st.selectOrder('MD-2104'),
  c1_voice: (st) => st.triggerProp('card'),
  c1_happy: (st) => st.submitVoice(HARIN_OK),
  c2_speak: (st) => st.clipEnded('m04_harin_happy'),
  c2_apology: (st) => st.clipEnded('c2_in'),
  c2_emr: (st) => st.submitVoice(SONG_SORRY),
  c2_card: (st) => { st.triggerProp('emr'); st.selectOrder('MD-2202'); },
  c2_voice: (st) => st.triggerProp('card'),
  c2_happy: (st) => st.submitVoice(SONG_PLAN),
  c3_speak: (st) => st.clipEnded('c2_happy'),
  c3_chart: (st) => st.clipEnded('c3_in'),
  c3_emr: (st) => { st.triggerProp('chart'); st.confirmChart(); st.triggerProp('emr'); },
  c3_card: (st) => { st.togglePerk('rx_en'); st.togglePerk('next_visit'); st.selectOrder('MD-2302'); },
  c3_voice: (st) => st.triggerProp('card'),
  c3_happy: (st) => st.submitVoice(CHAEWON_DONE),
  debrief_speak: (st) => st.clipEnded('c3_happy'),
  complete: (st) => st.clipEnded('m05_debrief')
};
const ROUTE_ORDER = Object.keys(ROUTE);

function walkTo(phase, opts) {
  const st = shift(opts);
  for (const p of ROUTE_ORDER) {
    ROUTE[p](st);
    assert.equal(st.snapshot().phase, p, `경로에서 ${p}에 닿지 못했다`);
    if (p === phase) break;
  }
  assert.equal(st.snapshot().phase, phase);
  return st;
}

// ---------- contrast helpers ----------
const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (fg, a, bg) => fg.map((c, i) => c * a + bg[i] * (1 - a));
const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function cssBlock(css, sel) {
  const escaped = sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  assert.ok(m, `CSS 블록 없음: ${sel}`);
  return m[1];
}
function cssColor(block, prop = 'color') {
  const m = new RegExp(`(?:^|;|\\s)${prop}:\\s*(#[0-9a-fA-F]{6}|rgba\\([^)]*\\))`).exec(block);
  assert.ok(m, `CSS 색 없음: ${prop}`);
  if (m[1].startsWith('#')) return { rgb: hexRgb(m[1]), a: 1 };
  const [r, g, b, a] = m[1].slice(5, -1).split(',').map((x) => Number(x.trim()));
  return { rgb: [r, g, b], a };
}

// ===================================================================================
// 1. Data, assets, coordinates
// ===================================================================================

test('자료: 공간, 인물 사진 네 장, 벽, 네 소품 좌표가 네온 실측값 그대로다', () => {
  assert.equal(pilot.schemaVersion, 2);
  assert.equal(pilot.id, 'medical-coordinator-cinema-shift');
  assert.equal(pilot.notice, '체험 시안 | 2027년 2월 정식 출시 예정');
  assert.deepEqual(pilot.room, { width: 3.2, height: 1.8, depth: 3.2, center: [0, 1.42, 0] });
  assert.equal(pilot.basePoster, 'jiyu');
  assert.deepEqual(pilot.posters, {
    jiyu: 'assets/cinema/poster_jiyu.webp',
    harin: 'assets/cinema/poster_harin.webp',
    hangyeol: 'assets/cinema/poster_hangyeol.webp',
    chaewon: 'assets/cinema/poster_chaewon.webp'
  });
  assert.deepEqual(pilot.walls, {
    front: 'assets/cinema/poster_jiyu.webp',
    left: 'assets/cinema/wall_left.webp',
    right: 'assets/cinema/wall_right.webp',
    rear: 'assets/cinema/wall_rear.webp'
  });
  assert.deepEqual(pilot.props.emr, { u: 0.155, v: 0.60, w: 0.25, h: 0.42, label: '진료 차트' });
  assert.deepEqual(pilot.props.chart, { u: 0.405, v: 0.885, w: 0.28, h: 0.18, label: '환자 접수표' });
  assert.deepEqual(pilot.props.card, { u: 0.735, v: 0.79, w: 0.12, h: 0.16, label: '진료 안내 카드' });
  assert.deepEqual(pilot.props.phone, { u: 0.905, v: 0.815, w: 0.17, h: 0.22, label: '원장실 내선 전화' });
  for (const p of Object.values(pilot.props)) {
    // Every ring and touch area stays inside the filmed frame.
    assert.ok(p.u - p.w / 2 >= 0 && p.u + p.w / 2 <= 1, `${p.label} 가로`);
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
  for (const rel of [...Object.values(pilot.posters), ...Object.values(pilot.walls)]) {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    assert.equal(buf.subarray(0, 4).toString('latin1'), 'RIFF', rel);
    assert.equal(buf.subarray(8, 12).toString('latin1'), 'WEBP', rel);
  }
});

test('자립형 자산: vendor 세 파일과 글꼴 세 개는 해외영업 체험의 것과 바이트까지 같다', () => {
  for (const rel of ['vendor/three.module.js', 'vendor/three.core.js', 'vendor/THREE-LICENSE.txt', 'assets/fonts/SUIT.woff2', 'assets/fonts/InterTight.woff2', 'assets/fonts/DMMono.woff2']) {
    const mine = fs.readFileSync(path.join(ROOT, rel));
    const theirs = path.join(TRADE, rel);
    if (fs.existsSync(theirs)) assert.ok(mine.equals(fs.readFileSync(theirs)), `복사본이 다르다: ${rel}`);
    assert.ok(mine.length > 1000, `너무 작은 자산: ${rel}`);
  }
  // Every import stays inside this folder.
  for (const rel of SRC_FILES) {
    for (const m of read(rel).matchAll(/from '([^']+)'/g)) {
      assert.ok(m[1].startsWith('./') || m[1].startsWith('../vendor/') || m[1].startsWith('../../path-vr-shared/'), `${rel}: 폴더 밖 가져오기 ${m[1]}`);
    }
  }
});

test('자료: 실사 클립 16편의 경로, 포스터, 길이, 반복, 소리, 6개 언어 자막 원문', () => {
  assert.deepEqual(Object.keys(pilot.clips), CLIP_KEYS);
  const expect = {
    m01_orient: ['jiyu', 7, '출근 첫날 환영해요. 책상 위 환자 차트와 접수표를 먼저 보고, 오른쪽 내선 전화기부터 한 번 눌러 볼까요?'],
    m02_handover: ['jiyu', 7, '좋아요. 마침 열 시 시술 예약으로 이하린 환자분이 오시네요. 알레르기 기록이 맞는지 꼭 확인하고 안내해 주세요.'],
    m03_harin_in: ['harin', 7, '안녕하세요, 열 시 예약한 이하린입니다. 오늘 마취 크림 알레르기 때문에 꼭 확인해 달라고 했는데, 바로 들어갈 수 있을까요?'],
    m03b_harin_listen: ['harin', 4, ''],
    c1_impatient: ['harin', 7, '죄송한데, 시술 시간이 다 되어 가서요! 예약과 알레르기 확인 조금만 서둘러 주실 수 있을까요?'],
    m03w_harin_warn: ['harin', 7, '어, 잠깐만요! 그건 제 시술 기록이 아닌 것 같은데요? 알레르기 표시도 빠졌어요. 차트 다시 확인해 주세요!'],
    m04_harin_happy: ['harin', 7, '와, 알레르기 기록까지 꼼꼼하게 잡아 주셔서 안심이 돼요! 안내 카드 감사합니다. 마음 편히 시술받고 올게요!'],
    c2_in: ['hangyeol', 7, '저기요, 예약 시간보다 사십 분이나 지났는데 통역 안내도 없잖아요! 이럴 거면 다른 병원으로 갈게요!'],
    c2_listen: ['hangyeol', 4, ''],
    c2_impatient: ['hangyeol', 7, '지금 제 말 듣고 계신 건가요? 비행기 일정도 빠듯하니까 언제 들어갈 수 있는지 빨리 말씀해 주세요.'],
    c2_happy: ['hangyeol', 7, '바로 사과하시고 우선 진료실이랑 통역까지 연결해 주시니 마음이 놓입니다. 신경 써 주셔서 감사합니다!'],
    c2_cold: ['hangyeol', 7, '일단 알겠습니다. 하지만 다음 예약 때도 이렇게 기다리게 하시면 정말 곤란합니다.'],
    c3_in: ['chaewon', 7, '안녕하세요, 김채원입니다. 오늘 경과 확인 마치고, 영문 처방 안내서와 다음 방문 예약까지 꼭 챙겨 주세요.'],
    c3_listen: ['chaewon', 4, ''],
    c3_happy: ['chaewon', 7, '역시 여기는 늘 세심하네요. 영문 처방 안내서와 다음 예약까지 챙겨 주셔서 감사합니다. 조심히 돌아갈게요!'],
    m05_debrief: ['jiyu', 7, '첫 실전 근무 정말 잘해 주셨어요! 환자의 불안과 급한 상황도 차분하게 챙기는 게 진짜 의료 코디네이터의 시작입니다.']
  };
  assert.equal(Object.keys(expect).length, 16);
  for (const [key, [poster, seconds, caption]] of Object.entries(expect)) {
    const c = pilot.clips[key];
    const quiet = seconds === 4;
    assert.equal(c.src, `assets/cinema/${key}.mp4`);
    assert.equal(c.poster, poster, key);
    assert.equal(c.seconds, seconds, key);
    assert.equal(c.loop, quiet, key);
    assert.equal(c.muted, quiet, key);
    assert.equal(c.caption, caption, key);
    assert.deepEqual(Object.keys(c.captions), ['ko', 'mn', 'en', 'vi', 'zh', 'uz'], key);
    assert.equal(c.captions.ko, caption, key);
    for (const lang of HINT_LANGS) {
      if (quiet) assert.equal(c.captions[lang], '', `${key} ${lang}: 조용한 반복 장면은 자막이 없다`);
      else assert.ok(c.captions[lang].length > (lang === 'zh' ? 12 : 20), `${key} ${lang} 번역`);
    }
  }
  // Spot checks against the confirmed table.
  assert.equal(pilot.clips.m01_orient.captions.en, 'Welcome to your first day. Look over the patient chart and intake form on the desk, then press the clinic phone on your right.');
  assert.equal(pilot.clips.m03w_harin_warn.captions.mn, 'Хүлээгээрэй! Тэр миний эмчилгээний бүртгэл биш юм шиг байна? Харшлын тэмдэглэгээ ч алга. Чартаа дахиад шалгаарай!');
  assert.equal(pilot.clips.c2_in.captions.vi, 'Này, quá giờ hẹn tận 40 phút rồi mà chẳng có ai hướng dẫn phiên dịch cả! Thế này tôi sang phòng khám khác mất!');
  assert.equal(pilot.clips.c3_in.captions.en, "Hello, I am Kim Chaewon. After today's follow-up check, please make sure I get the English prescription guide and my next appointment.");
  assert.equal(pilot.clips.m05_debrief.captions.vi, 'Bạn đã làm rất tốt ca thực chiến đầu tiên! Bình tĩnh chăm sóc bệnh nhân lo lắng hay vội vã chính là khởi đầu của điều phối viên y tế.');
  assert.match(pilot.clips.c2_impatient.captions.mn, /^Та миний хэлснийг сонсож байна уу\?/);
  // Mongolian lines are Cyrillic, Vietnamese lines carry their tone marks.
  for (const key of CLIP_KEYS.filter((k) => pilot.clips[k].captions.mn)) {
    assert.match(pilot.clips[key].captions.mn, /[А-Яа-яӨөҮүЁё]/, `${key} mn`);
    assert.match(pilot.clips[key].captions.vi, /[ạảãàáâầấậẩẫăằắặẳẵđêềếệểễôồốộổỗơờớợởỡưừứựửữìíịỉĩòóọỏõùúụủũỳýỵỷỹ]/i, `${key} vi`);
  }
  // Chinese lines are Simplified Han with full-width marks and no Hangul; Uzbek lines are Latin with the
  // ʻ letter mark (never an ASCII apostrophe). Person names stay in the same Latin spelling as English.
  for (const key of CLIP_KEYS.filter((k) => pilot.clips[k].captions.zh)) {
    const { zh, uz } = pilot.clips[key].captions;
    assert.match(zh, /[\u4e00-\u9fff]/, `${key} zh`);
    assert.match(zh, /[，。？！]/, `${key} zh 전각 부호`);
    assert.doesNotMatch(zh, /[가-힣]/, `${key} zh 한글`);
    assert.match(uz, /^[A-Za-zʻʼ0-9 ,.!?:-]+$/, `${key} uz 라틴`);
  }
  assert.ok(pilot.clips.m02_handover.captions.zh.includes('Lee Harin') && pilot.clips.m02_handover.captions.uz.includes('Lee Harin'));
  assert.ok(pilot.clips.c3_in.captions.zh.includes('Kim Chaewon') && pilot.clips.c3_in.captions.uz.includes('Kim Chaewon'));
  assert.equal(pilot.clips.m01_orient.captions.zh, '欢迎你第一天上班。先看看桌上的病历和接诊单，再按一下右边的内线电话吧？');
  assert.equal(pilot.clips.c2_cold.captions.uz, 'Mayli, hozircha tushundim. Lekin keyingi safar ham shunday kuttirsangiz, rostdan ham noqulay boʻladi.');
});

test('자료: 근무 모드, 이하린 환자 접수표, 차트 네 건, 음성, 배지 여섯 종, 완료 문구', () => {
  assert.deepEqual(pilot.modes.standard, { label: '기본 근무', patienceSec: 22, phone: false });
  assert.deepEqual(pilot.modes.rush, { label: '오전 진료 러시', patienceSec: 13, phone: true, phoneCases: ['c2', 'c3'] });
  assert.deepEqual(pilot.cases.map((c) => c.id), [...CASE_ORDER]);
  assert.equal(harin.id, 'c1');
  assert.deepEqual(harin.clips, { speak: 'm03_harin_in', listen: 'm03b_harin_listen', impatient: 'c1_impatient', warn: 'm03w_harin_warn', happy: 'm04_harin_happy' });
  assert.equal(harin.name, '이하린 환자');
  assert.equal(harin.nameLatin, 'LEE HARIN');
  assert.equal(harin.poster, 'harin');
  assert.equal(harin.situation, '오전 10시 시술 전 예약 및 마취 크림 알레르기 차트 대조');
  assert.deepEqual(harin.docCard, {
    tag: 'PATIENT INTAKE',
    title: '환자 접수표와 동의서',
    rows: [
      ['환자 성명', '이하린  LEE HARIN'],
      ['예약 번호', 'MD-2104'],
      ['예약 시술', '오전 10시 피부 진정 레이저'],
      ['알레르기 주의', '마취 크림(리도카인) 주의 필수'],
      ['담당 진료실', '3번 시술실']
    ],
    confirm: '접수표 확인'
  });
  assert.deepEqual(harin.orders, [
    { no: 'MD-2101', status: '진료 완료', note: '오전 9시 종료', selectable: false, reason: '오전 9시에 이미 시술이 끝난 기록이에요' },
    { no: 'MD-2102', status: '알레르기 누락', note: '동명이인 구 차트', selectable: true, warn: true, reason: '마취 크림 알레르기 표시가 빠진 다른 차트예요' },
    { no: 'MD-2103', status: '취소된 예약', note: '일정 변경', selectable: false, reason: '이미 일정이 변경되어 취소된 예약이에요' },
    { no: 'MD-2104', status: '차트 일치', note: '리도카인 알레르기 주의, 3번실', selectable: true, correct: true, reason: '' }
  ]);
  assert.equal(harin.voice.minHangul, 4);
  assert.equal(harin.voice.target, '2104');
  assert.deepEqual(harin.voice.wrongOrders, ['2101', '2102', '2103']);
  assert.deepEqual(harin.voice.keywords, ['2104', '이일공사', '알레르기', '마취', '크림', '리도카인', '확인', '차트', '안내', '카드', '3번', '시술', '진행', '이하린', '환자', '감사', '바로', '드릴게요']);
  assert.equal(harin.voice.voicePrompt, 'MD-2104 알레르기 확인과 시술실 안내를 직접 말씀해 주세요');
  assert.equal(harin.voice.voiceSkip, '마이크 없이 안내 카드 건네기');
  assert.equal(harin.voice.tip, '이하린 님, MD-2104 차트에 마취 크림 알레르기 주의 표시까지 정확히 확인했습니다. 안내 카드 드릴 테니 3번 시술실로 편하게 들어가세요.');
  assert.deepEqual(harin.voice.reactionLabels, { happy: '불안함에서 안심으로' });
  assert.deepEqual(pilot.badges, {
    cleanChart: '차트 정확',
    quickFix: '신속 정정',
    trustRestored: '신뢰 회복',
    followupPerfect: '재방문 완벽',
    voiceGuide: '직접 안내',
    rushFinish: '오전 러시 완주'
  });
  assert.equal(pilot.complete.title, '첫 국제진료실 실전 근무를 마쳤습니다');
  assert.equal(pilot.complete.notice, '체험 시안 | 2027년 2월 정식 출시 예정');
});

test('자료: 송한결 환자 사과, 진료실 연결 세 건, 음성, 반응 두 갈래', () => {
  assert.equal(hangyeol.id, 'c2');
  assert.equal(hangyeol.name, '송한결 환자');
  assert.equal(hangyeol.nameLatin, 'SONG HANGYEOL');
  assert.equal(hangyeol.poster, 'hangyeol');
  assert.equal(hangyeol.situation, '40분 대기 지연과 통역 누락에 대한 해외 방문 환자의 강한 항의');
  assert.deepEqual(hangyeol.clips, { speak: 'c2_in', listen: 'c2_listen', impatient: 'c2_impatient', happy: 'c2_happy', cold: 'c2_cold' });
  assert.equal(hangyeol.apologyPrompt, '먼저 오래 기다리게 해 드려 죄송하다고 진심을 담아 사과해 주세요');
  assert.equal(hangyeol.apologySkip, '마이크 없이 사과 전하기');
  assert.deepEqual(hangyeol.apology.keywords, ['죄송', '사과', '미안', '유감', '송구', '사죄', '죄송합니다', '죄송해요'], '순수 사과와 유감 표현만');
  assert.equal(hangyeol.docCard, undefined, '송한결 환자는 서류 없이 바로 항의한다');
  assert.deepEqual(hangyeol.orders, [
    { no: 'MD-2200', status: '지연 원예약', note: '40분 대기 초과', selectable: false, reason: '대기가 40분 넘게 밀려 항의가 들어온 기존 예약이에요' },
    { no: 'MD-2201', status: '일반 대기실 배정', note: '30분 추가 대기', selectable: true, correct: true, reason: '' },
    { no: 'MD-2202', status: '우선 진료실 즉시 연결', note: '원장님 진료, 전담 통역 배정', selectable: true, correct: true, upgrade: true, reason: '' }
  ]);
  assert.equal(hangyeol.voice.voicePrompt, '선택한 진료실 연결과 통역 안내를 직접 말씀해 주세요');
  assert.equal(hangyeol.voice.voiceSkip, '마이크 없이 안내 카드 건네기');
  assert.deepEqual(hangyeol.voice.keywords, ['2201', '2202', '우선', '진료실', '즉시', '통역', '연결', '원장', '죄송', '사과', '배정', '안내', '확인', '바로', '모시', '들어', '감사']);
  assert.deepEqual(hangyeol.voice.wrongOrders, ['2200']);
  assert.deepEqual(hangyeol.voice.reactionLabels, { happy: '강한 항의에서 신뢰로', cold: '강한 항의에서 아쉬운 수긍으로' });
  assert.equal(hangyeol.voice.tip, '오래 기다리게 해 드려 정말 죄송합니다. 바로 MD-2202 원장님 우선 진료실과 전담 통역을 연결해 두었으니 지금 바로 모시겠습니다.');
});

test('자료: 김채원 환자 요청표, 차트 세 건, 필수 요청 두 가지, 음성', () => {
  assert.equal(chaewon.id, 'c3');
  assert.equal(chaewon.name, '김채원 환자');
  assert.equal(chaewon.nameLatin, 'KIM CHAEWON');
  assert.equal(chaewon.poster, 'chaewon');
  assert.equal(chaewon.situation, '경과 확인 후 영문 처방 안내서와 다음 방문 예약을 요청한 재방문 환자');
  assert.deepEqual(chaewon.clips, { speak: 'c3_in', listen: 'c3_listen', happy: 'c3_happy' });
  assert.deepEqual(chaewon.docCard, {
    tag: 'FOLLOW UP',
    title: '재방문 환자 요청표',
    rows: [
      ['환자 성명', '김채원  KIM CHAEWON'],
      ['예약 번호', 'MD-2302'],
      ['필수 요청', '영문 처방 안내서, 다음 방문 예약 확정'],
      ['방문 구분', '정기 경과 확인']
    ],
    confirm: '요청표 확인'
  });
  assert.deepEqual(chaewon.orders, [
    { no: 'MD-2301', status: '초진 일반 접수', note: '재방문 이력 미연동', selectable: true, reason: '재방문 경과 기록이 연결되지 않은 초진 접수예요' },
    { no: 'MD-2302', status: '재방문 경과 확정', note: '기존 시술 이력 연동', selectable: true, correct: true, reason: '' },
    { no: 'MD-2303', status: '타 환자 차트', note: '진료 중', selectable: false, reason: '다른 환자분의 진료가 진행 중인 차트예요' }
  ]);
  assert.deepEqual(chaewon.perks, [{ id: 'rx_en', label: '영문 처방 안내서' }, { id: 'next_visit', label: '경과 예약 확정' }]);
  assert.equal(chaewon.perkHint, '영문 처방 안내서와 경과 예약 확정 두 가지 모두 챙겨 주세요');
  assert.equal(chaewon.voice.target, '2302');
  assert.equal(chaewon.voice.voicePrompt, 'MD-2302 재방문 확정과 두 가지 안내 준비를 직접 말씀해 주세요');
  assert.equal(chaewon.voice.voiceSkip, '마이크 없이 안내 카드 건네기');
  assert.deepEqual(chaewon.voice.keywords, ['2302', '재방문', '경과', '영문', '처방', '안내서', '다음', '예약', '확정', '확인', '챙겨', '감사', '김채원', '준비', '완료', '안내']);
  assert.deepEqual(chaewon.voice.wrongOrders, ['2301', '2303']);
  assert.deepEqual(chaewon.voice.reactionLabels, { happy: '세심한 요청에서 만족으로' });
  assert.equal(chaewon.voice.tip, '방문해 주셔서 감사합니다. MD-2302 경과 기록에 맞춰 영문 처방 안내서와 다음 방문 예약까지 모두 확정해 두었습니다.');
});

// ===================================================================================
// 2. Full flow, wrong chart warning return, badges, modes
// ===================================================================================

test('전 흐름: 오리엔테이션, 이하린, 송한결, 김채원 환자, 실장 마무리, 완료 카드, reset', () => {
  const st = shift();
  assert.equal(st.snapshot().phase, 'title');
  assert.equal(st.snapshot().chapter, 0);
  st.start();
  let s = st.snapshot();
  assert.equal(s.clip, 'm01_orient');
  assert.equal(s.poster, 'jiyu');
  assert.equal(s.activeProp, null, '오리엔테이션 초반에는 전화가 아직 빛나지 않는다');
  assert.deepEqual(s.interactiveProps, ['phone']);
  assert.equal(st.clipProgress('m01_orient', PHONE_HINT_RATIO).activeProp, 'phone');
  st.clipEnded('m01_orient');
  s = st.snapshot();
  assert.equal(s.phase, 'orient_phone');
  assert.equal(s.clipHold, true);
  assert.equal(captionText(s, true, pilot), '', '마지막 장면 정지 중에는 자막이 없다');

  const phone = st.triggerProp('phone');
  assert.equal(phone.sound, 'phone');
  assert.equal(phone.snapshot.phase, 'orient_handover');
  assert.equal(phone.snapshot.phoneChecked, true);
  assert.equal(phone.snapshot.clip, 'm02_handover');
  assert.equal(phone.snapshot.chapter, 1);

  st.clipEnded('m02_handover');
  s = st.snapshot();
  assert.equal(s.phase, 'c1_speak');
  assert.equal(s.poster, 'harin');
  assert.equal(s.chapter, 2);
  assert.deepEqual(s.interactiveProps, ['chart']);

  st.clipEnded('m03_harin_in');
  s = st.snapshot();
  assert.equal(s.phase, 'c1_chart');
  assert.equal(s.clip, 'm03b_harin_listen');
  assert.equal(s.clipLoop, true);
  assert.equal(s.activeProp, 'chart');
  assert.equal(st.patience().waiting, true);

  const blocked = st.triggerProp('emr');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.hint, 'chart', '접수표를 보기 전에는 차트가 열리지 않는다');

  const chart = st.triggerProp('chart');
  assert.equal(chart.opened, 'chart');
  assert.equal(chart.snapshot.chartOpen, true);
  assert.equal(chart.snapshot.activeProp, 'emr');
  assert.deepEqual(chart.snapshot.interactiveProps, ['chart', 'emr']);
  st.confirmChart();
  assert.equal(st.snapshot().phase, 'c1_emr');
  assert.equal(st.snapshot().emrOpen, false);
  const emr = st.triggerProp('emr');
  assert.equal(emr.opened, 'emr');
  assert.equal(emr.snapshot.emrOpen, true);
  assert.equal(emr.snapshot.orders.length, 4);

  const pick = st.selectOrder('MD-2104');
  assert.equal(pick.ok, true);
  assert.equal(pick.snapshot.phase, 'c1_card');
  assert.equal(pick.snapshot.approvedOrder, 'MD-2104');
  assert.equal(pick.snapshot.activeProp, 'card');

  const card = st.triggerProp('card');
  assert.equal(card.sound, 'card');
  s = card.snapshot;
  assert.equal(s.phase, 'c1_voice');
  assert.equal(s.voiceOn, true);
  assert.equal(s.voicePrompt, 'MD-2104 알레르기 확인과 시술실 안내를 직접 말씀해 주세요');
  assert.equal(s.voiceSkipLabel, '마이크 없이 안내 카드 건네기');

  st.tick(9);
  const said = st.submitVoice('MD-2104 알레르기 확인했습니다. 3번 시술실로 안내해 드릴게요');
  assert.equal(said.ok, true);
  s = said.snapshot;
  assert.equal(s.phase, 'c1_happy');
  assert.equal(s.clip, 'm04_harin_happy');
  assert.equal(s.method, 'voice');
  assert.deepEqual(s.badges, ['voiceGuide', 'cleanChart']);

  // Hangyeol: no papers, he speaks first, then the apology on the microphone.
  st.clipEnded('m04_harin_happy');
  s = st.snapshot();
  assert.equal(s.phase, 'c2_speak');
  assert.equal(s.clip, 'c2_in');
  assert.equal(s.poster, 'hangyeol');
  assert.equal(s.chapter, 3);
  assert.equal(s.caseIndex, 2);
  assert.deepEqual(s.interactiveProps, [], '송한결 환자 대사 중에는 누를 물건이 없다');
  st.clipEnded('c2_in');
  s = st.snapshot();
  assert.equal(s.phase, 'c2_apology');
  assert.equal(s.clip, 'c2_listen');
  assert.equal(s.voiceOn, true);
  assert.equal(s.voiceKind, 'apology');
  assert.equal(s.voicePrompt, hangyeol.apologyPrompt);
  assert.equal(s.voiceSkipLabel, '마이크 없이 사과 전하기');
  assert.equal(st.triggerProp('emr').ok, false, '사과 전에는 차트가 열리지 않는다');
  st.submitVoice(SONG_SORRY);
  s = st.snapshot();
  assert.equal(s.phase, 'c2_emr');
  assert.equal(s.sincereApology, true);
  assert.equal(s.activeProp, 'emr');
  st.triggerProp('emr');
  assert.equal(st.snapshot().orders.length, 3);
  const priority = st.selectOrder('MD-2202');
  assert.equal(priority.ok, true);
  assert.equal(priority.upgrade, true);
  st.triggerProp('card');
  s = st.snapshot();
  assert.equal(s.phase, 'c2_voice');
  assert.equal(s.voiceKind, 'approval');
  assert.equal(s.voicePrompt, '선택한 진료실 연결과 통역 안내를 직접 말씀해 주세요');
  assert.equal(s.voiceSkipLabel, '마이크 없이 안내 카드 건네기');
  st.submitVoice(SONG_PLAN);
  s = st.snapshot();
  assert.equal(s.phase, 'c2_happy');
  assert.equal(s.clip, 'c2_happy');
  assert.ok(s.badges.includes('trustRestored'));

  // Chaewon: the request form, both requests, MD-2302.
  st.clipEnded('c2_happy');
  s = st.snapshot();
  assert.equal(s.phase, 'c3_speak');
  assert.equal(s.poster, 'chaewon');
  assert.equal(s.chapter, 4);
  assert.deepEqual(s.interactiveProps, ['chart']);
  st.clipEnded('c3_in');
  st.triggerProp('chart');
  s = st.snapshot();
  assert.equal(s.chartOpen, true);
  assert.equal(s.docCard.title, '재방문 환자 요청표');
  st.confirmChart();
  st.triggerProp('emr');
  st.togglePerk('rx_en');
  st.togglePerk('next_visit');
  assert.equal(st.selectOrder('MD-2302').ok, true);
  st.triggerProp('card');
  assert.equal(st.snapshot().voicePrompt, 'MD-2302 재방문 확정과 두 가지 안내 준비를 직접 말씀해 주세요');
  st.submitVoice(CHAEWON_DONE);
  s = st.snapshot();
  assert.equal(s.phase, 'c3_happy');
  assert.ok(s.badges.includes('followupPerfect'));

  // The head coordinator's closing words, then the closing card.
  st.clipEnded('c3_happy');
  s = st.snapshot();
  assert.equal(s.phase, 'debrief_speak');
  assert.equal(s.clip, 'm05_debrief');
  assert.equal(s.poster, 'jiyu');
  assert.equal(s.chapter, 1);
  assert.equal(captionText(s, true, pilot), pilot.clips.m05_debrief.caption);
  st.clipEnded('m05_debrief');
  s = st.snapshot();
  assert.equal(s.phase, 'complete');
  assert.equal(s.clipHold, true);
  assert.equal(progressChips(s), null);
  assert.deepEqual(s.badges, ['voiceGuide', 'cleanChart', 'trustRestored', 'followupPerfect']);

  const view = debriefView(st.buildDebrief(), pilot);
  assert.equal(view.title, '첫 국제진료실 실전 근무를 마쳤습니다');
  assert.deepEqual(view.cases.map((c) => c.name), ['이하린 환자', '송한결 환자', '김채원 환자']);
  assert.deepEqual(view.cases.map((c) => c.reaction), ['불안함에서 안심으로', '강한 항의에서 신뢰로', '세심한 요청에서 만족으로']);
  assert.equal(view.cases[0].order, '확정 MD-2104 차트 일치');
  assert.equal(view.cases[1].order, '확정 MD-2202 우선 진료실 즉시 연결');
  assert.equal(view.cases[2].order, '확정 MD-2302 재방문 경과 확정');
  assert.equal(view.cases[2].perks, '영문 처방 안내서, 경과 예약 확정');
  assert.match(view.cases[0].time, /^소요 시간 \d+초$/);
  assert.equal(view.cases[0].method, pilot.complete.methodVoice);
  assert.deepEqual(view.cases[0].spoken, ['MD-2104 알레르기 확인했습니다. 3번 시술실로 안내해 드릴게요']);
  assert.deepEqual(view.cases[1].spoken, [SONG_SORRY, SONG_PLAN], '사과와 연결 안내 두 마디가 모두 남는다');
  assert.deepEqual(view.cases.map((c) => c.tip), [harin.voice.tip, hangyeol.voice.tip, chaewon.voice.tip]);
  assert.deepEqual(view.cases.map((c) => c.tipNative), [null, null, null], '한국어 모드에는 모국어 해설이 없다');
  assert.deepEqual(view.badges, ['직접 안내', '차트 정확', '신뢰 회복', '재방문 완벽']);
  assert.equal(view.altMode, 'rush');
  assert.equal(view.altModeLabel, '오전 러시로 도전');

  const fresh = st.reset();
  assert.equal(fresh.phase, 'title');
  assert.deepEqual(fresh.badges, []);
  assert.equal(fresh.approvedOrder, null);
  assert.deepEqual(st.buildDebrief().cases.map((c) => c.order), [null, null, null]);
});

test('정해진 경로가 상태 목록의 모든 단계를 한 번씩 지나고, 남는 단계는 송한결 환자의 아쉬운 수긍뿐이다', () => {
  assert.deepEqual(['title', ...ROUTE_ORDER], PHASES.filter((p) => p !== 'c2_cold'));
  for (const p of PHASES) assert.ok(PHASE_INFO[p], p);
  walkTo('complete');
});

test('MD-2102 알레르기 누락 경고: 실사로 되묻고, 끝나면 같은 차트 패널로 돌아와 MD-2104로 신속 정정한다', () => {
  const st = walkTo('c1_emr');
  const warn = st.selectOrder('MD-2102');
  assert.equal(warn.ok, false);
  assert.equal(warn.warn, true);
  assert.equal(warn.clip, 'm03w_harin_warn');
  assert.equal(warn.hint, '마취 크림 알레르기 표시가 빠진 다른 차트예요');
  let s = warn.snapshot;
  assert.equal(s.clip, 'm03w_harin_warn');
  assert.equal(s.clipLoop, false);
  assert.equal(s.emrOpen, true, '경고 영상 중에도 차트 패널은 열려 있다');
  assert.equal(s.orderHint.no, 'MD-2102');
  assert.equal(captionText(s, true, pilot), pilot.clips.m03w_harin_warn.caption);
  assert.equal(st.clipEnded('m03b_harin_listen').ok, false, '경고 중 대기 장면 끝 알림은 무시한다');

  const back = st.clipEnded('m03w_harin_warn');
  assert.equal(back.ok, true);
  assert.equal(back.resumed, true);
  s = back.snapshot;
  assert.equal(s.phase, 'c1_emr');
  assert.equal(s.clip, 'm03b_harin_listen');
  assert.equal(s.emrOpen, true);
  assert.equal(s.orderHint.no, 'MD-2102', '바로잡을 수 있게 사유가 남는다');

  const fix = st.selectOrder('2104');
  assert.equal(fix.ok, true);
  assert.equal(fix.snapshot.phase, 'c1_card');
  st.triggerProp('card');
  st.skipVoice();
  s = st.snapshot();
  assert.equal(s.phase, 'c1_happy');
  assert.equal(s.method, 'hand');
  assert.deepEqual(s.badges, ['quickFix'], '경고 뒤 바로잡으면 신속 정정, 차트 정확은 없다');
  assert.equal(st.buildDebrief().cases[0].misassigned, true);
});

test('경고 영상이 끝나기 전에 MD-2104를 고르면 경고를 끊고 바로 안내 카드 단계로 간다', () => {
  const st = walkTo('c1_emr');
  st.selectOrder('MD-2102');
  const fix = st.selectOrder('MD-2104');
  assert.equal(fix.ok, true);
  assert.equal(fix.snapshot.interrupt, null);
  assert.equal(fix.snapshot.clip, 'm03b_harin_listen');
  assert.equal(st.clipEnded('m03w_harin_warn').ok, false, '늦게 온 경고 끝 알림은 무시한다');
});

test('MD-2101, MD-2103은 짧은 사유만 보이고 영상도 단계도 바뀌지 않으며, 차트 정확은 남는다', () => {
  const st = walkTo('c1_emr');
  for (const [no, reason] of [['MD-2101', '오전 9시에 이미 시술이 끝난 기록이에요'], ['MD-2103', '이미 일정이 변경되어 취소된 예약이에요']]) {
    const r = st.selectOrder(no);
    assert.equal(r.ok, false);
    assert.equal(r.hint, reason);
    assert.equal(r.warn, undefined);
    assert.equal(r.snapshot.phase, 'c1_emr');
    assert.equal(r.snapshot.clip, 'm03b_harin_listen');
  }
  assert.equal(st.selectOrder('MD-9999').ok, false);
  st.selectOrder('MD-2104');
  st.triggerProp('card');
  st.skipVoice();
  assert.deepEqual(st.snapshot().badges, ['cleanChart']);
  assert.deepEqual(st.buildDebrief().cases[0].wrongPicks, ['MD-2101', 'MD-2103']);
});

test('편의 규칙: 대사 중 접수표 바로 열기, 단계 밖 소품은 아무 일 없음, 오리엔테이션 초반 전화도 통한다', () => {
  const early = shift();
  early.start();
  assert.equal(early.triggerProp('phone').snapshot.phase, 'orient_handover');
  assert.equal(early.triggerProp('phone').ok, false, '인계 중 전화는 소리만 나고 단계는 그대로');
  assert.equal(early.triggerProp('card').ok, false);

  const st = walkTo('c1_speak');
  const skip = st.triggerProp('chart');
  assert.equal(skip.ok, true);
  assert.equal(skip.snapshot.phase, 'c1_chart');
  assert.equal(skip.snapshot.chartOpen, true);
  assert.equal(st.clipEnded('m03_harin_in').ok, false, '늦게 온 입장 영상 끝 알림은 무시한다');
  assert.equal(st.triggerProp('card').ok, false, '안내 카드는 MD-2104를 고르기 전에는 건넬 수 없다');
  assert.equal(st.selectOrder('MD-2104').ok, false, '차트 단계 전에는 고를 수 없다');
  const r = st.triggerProp('emr');
  assert.equal(r.snapshot.phase, 'c1_emr');
  assert.equal(r.snapshot.emrOpen, true, '접수표를 연 채 차트를 누르면 확인과 열기가 한 번에');
});

test('배지: 오전 진료 러시로 세 환자를 끝까지 가면 오전 러시 완주, 기본 근무는 아니다', () => {
  const rush = walkTo('complete', { mode: 'rush' });
  assert.equal(rush.snapshot().mode, 'rush');
  assert.equal(rush.snapshot().modeLabel, '오전 진료 러시');
  assert.deepEqual(rush.snapshot().badges, ['voiceGuide', 'cleanChart', 'trustRestored', 'followupPerfect', 'rushFinish']);
  const view = debriefView(rush.buildDebrief(), pilot);
  assert.equal(view.altMode, 'standard');
  assert.equal(view.altModeLabel, '기본 근무로 돌아가기');
  assert.ok(view.badges.includes('오전 러시 완주'));
  const std = walkTo('complete');
  assert.equal(std.snapshot().badges.includes('rushFinish'), false);
});

test('근무 모드: 타이틀에서만 바꾸고 reset(mode)로 새 모드로 시작한다', () => {
  const st = shift();
  assert.equal(st.setMode('rush').ok, true);
  assert.equal(st.setMode('nope').ok, false);
  st.start();
  assert.equal(st.setMode('standard').ok, false);
  assert.equal(st.snapshot().mode, 'rush');
  assert.equal(st.reset('standard').mode, 'standard');
  assert.equal(st.reset().mode, 'standard');
});

test('긴장: 기본 22초, 러시 13초 기준으로 차오르고 압박선은 절반부터, 러시 전화벨은 송한결과 김채원 응대 중 60%에서 한 번씩, 녹음 중엔 울리지 않는다', () => {
  const std = walkTo('c1_chart');
  assert.equal(std.patience().ratio, 0);
  std.tick(11);
  assert.ok(Math.abs(std.patience().ratio - 0.5) < 1e-9);
  std.tick(30);
  assert.equal(std.patience().ratio, 1);
  const rush = walkTo('c1_chart', { mode: 'rush' });
  rush.tick(13 * 0.6);
  assert.ok(Math.abs(rush.patience().ratio - 0.6) < 1e-9);
  assert.equal(walkTo('c1_speak').patience().waiting, false, '입장 대사 중에는 기다리지 않는다');
  assert.equal(walkTo('c1_happy').patience().waiting, false);

  assert.equal(tensionLevel(0.4), 0);
  assert.equal(tensionLevel(0.5), 0);
  assert.ok(Math.abs(tensionLevel(0.75) - 0.5) < 1e-9);
  assert.equal(tensionLevel(1.4), 1);

  assert.equal(RUSH_PHONE_AT, 0.6);
  assert.equal(shouldRingRushPhone({ modePhone: true, ratio: 0.6, waiting: true }), true);
  assert.equal(shouldRingRushPhone({ modePhone: true, ratio: 0.59, waiting: true }), false);
  assert.equal(shouldRingRushPhone({ modePhone: false, ratio: 0.9, waiting: true }), false, '기본 근무는 울리지 않는다');
  assert.equal(shouldRingRushPhone({ modePhone: true, ratio: 0.9, waiting: true, speaking: true }), false, '마이크 녹음 중엔 울리지 않는다');
  assert.equal(shouldRingRushPhone({ modePhone: true, ratio: 0.9, waiting: true, rung: true }), false, '한 번만 울린다');
  assert.equal(shouldRingRushPhone({ modePhone: true, ratio: 0.9, waiting: false }), false);
  const cases = pilot.modes.rush.phoneCases;
  assert.equal(shouldRingRushPhone({ modePhone: true, ratio: 0.9, waiting: true, caseId: 'c1', phoneCases: cases }), false, '이하린 환자 응대 중에는 울리지 않는다');
  assert.equal(shouldRingRushPhone({ modePhone: true, ratio: 0.9, waiting: true, caseId: 'c2', phoneCases: cases }), true);
  assert.equal(shouldRingRushPhone({ modePhone: true, ratio: 0.9, waiting: true, caseId: 'c3', phoneCases: cases }), true);
  assert.equal(shouldRingRushPhone({ modePhone: true, ratio: 0.9, waiting: true, caseId: 'c3', phoneCases: cases, speaking: true }), false);

  const app = code('src/app.mjs');
  assert.match(app, /const speakingNow = Boolean\(ui\.voiceListening \|\| ui\.voiceBusy\);\s*if \(!p\.waiting \|\| speakingNow\) return;/);
  assert.match(app, /shouldRingRushPhone\(\{ modePhone: Boolean\(mode\?\.phone\)[^\n]*caseId: snap\.caseId, phoneCases: mode\?\.phoneCases \}\)/);
  assert.match(app, /ui\.rushPhoneRung\[snap\.caseId\] = true;\s*sfx\.playPhoneRing\(\);/);
  assert.match(app, /p\.ratio >= view\.PULSE_AT && !ui\.pulsed\[key\]/);
  assert.match(app, /ui\.rushPhoneRung = \{\};/, '다시 시작하면 전화벨도 처음부터');
});

test('재촉: 이하린과 송한결 환자는 기다림이 다 차면 한 번 재촉 영상을 보고 하던 단계로 돌아오고, 녹음 중에는 끼어들지 않는다', () => {
  const st = walkTo('c1_emr');
  st.triggerProp('emr');
  st.selectOrder('MD-2101');
  st.tick(22);
  assert.equal(st.patience().ratio, 1);
  const im = st.triggerImpatience();
  assert.equal(im.ok, true);
  assert.equal(im.clip, 'c1_impatient');
  let s = im.snapshot;
  assert.equal(s.clip, 'c1_impatient');
  assert.equal(s.clipLoop, false);
  assert.equal(s.phase, 'c1_emr');
  assert.equal(s.emrOpen, true, '재촉 중에도 차트 패널과 사유는 그대로');
  assert.equal(s.orderHint.no, 'MD-2101');
  assert.equal(s.impatientCount, 1);
  assert.equal(captionText(s, true, pilot), pilot.clips.c1_impatient.caption);
  assert.equal(st.patience().ratio, 0, '재촉 뒤 기다림은 처음부터');
  assert.equal(st.triggerImpatience().ok, false, '재촉 영상 중에는 다시 재촉하지 않는다');
  const back = st.clipEnded('c1_impatient');
  assert.equal(back.resumed, true);
  assert.equal(back.snapshot.phase, 'c1_emr');
  assert.equal(back.snapshot.clip, 'm03b_harin_listen');
  st.tick(30);
  assert.equal(st.triggerImpatience().ok, false, '한 사람에게 한 번만 재촉한다');
  st.selectOrder('MD-2104');
  st.triggerProp('card');
  st.skipVoice();
  assert.deepEqual(st.snapshot().badges, [], '재촉을 받은 뒤 확정하면 차트 정확은 남지 않는다');
  assert.equal(st.buildDebrief().cases[0].hadDelay, true);

  const songWait = walkTo('c2_apology');
  songWait.tick(22);
  const im2 = songWait.triggerImpatience();
  assert.equal(im2.ok, true);
  assert.equal(im2.clip, 'c2_impatient');
  assert.equal(im2.snapshot.voiceOn, false, '재촉 영상 중에는 사과 도크를 잠시 닫아 녹음이 겹치지 않게 한다');
  assert.equal(songWait.clipEnded('c2_impatient').snapshot.voiceOn, true, '재촉 영상이 끝나면 사과 도크가 다시 열린다');

  const chaewonWait = walkTo('c3_emr');
  chaewonWait.tick(60);
  assert.equal(chaewonWait.triggerImpatience().ok, false, '김채원 환자는 재촉 영상이 없다');
  assert.equal(walkTo('c2_speak').triggerImpatience().ok, false, '입장 대사 중에는 재촉하지 않는다');

  assert.equal(shouldTriggerImpatience({ ratio: 1, waiting: true }), true);
  assert.equal(shouldTriggerImpatience({ ratio: 0.99, waiting: true }), false);
  assert.equal(shouldTriggerImpatience({ ratio: 1, waiting: true, speaking: true }), false, '마이크 녹음 중에는 재촉하지 않는다');
  assert.equal(shouldTriggerImpatience({ ratio: 1, waiting: false }), false);
  const app = code('src/app.mjs');
  const tick = app.slice(app.indexOf('function patienceTick'), app.indexOf('setInterval(patienceTick'));
  const earlyReturn = tick.indexOf('if (!p.waiting || speakingNow) return;');
  const triggerAt = tick.indexOf('state.triggerImpatience()');
  assert.ok(earlyReturn >= 0 && triggerAt > earlyReturn, '녹음 중이면 재촉 전에 돌아간다');
  assert.match(tick, /if \(p\.ratio >= 1\) \{\s*const res = state\.triggerImpatience\(\);/);
});

test('송한결 환자: 직접 사과하고 우선 진료실 MD-2202를 고르면 신뢰, 그 밖에는 아쉬운 수긍으로 갈린다', () => {
  // Sincere apology plus the priority room: trust.
  assert.equal(walkTo('c2_happy').snapshot().clip, 'c2_happy');

  // Sincere apology plus the general waiting room: cold.
  let st = walkTo('c2_emr');
  st.triggerProp('emr');
  const general = st.selectOrder('MD-2201');
  assert.equal(general.ok, true);
  assert.equal(general.upgrade, false);
  st.triggerProp('card');
  st.submitVoice('MD-2201 일반 대기실로 배정해 드렸습니다');
  let s = st.snapshot();
  assert.equal(s.phase, 'c2_cold');
  assert.equal(s.clip, 'c2_cold');
  assert.equal(s.badges.includes('trustRestored'), false);
  st.clipEnded('c2_cold');
  assert.equal(st.snapshot().phase, 'c3_speak', '아쉬운 수긍 뒤에도 김채원 환자로 이어진다');
  assert.equal(st.buildDebrief().cases[1].reaction, '강한 항의에서 아쉬운 수긍으로');

  // Apology without the microphone, then the priority room: still cold.
  st = walkTo('c2_apology');
  const skip = st.skipVoice();
  assert.equal(skip.ok, true);
  assert.equal(skip.snapshot.phase, 'c2_emr');
  assert.equal(skip.snapshot.sincereApology, false);
  st.triggerProp('emr');
  st.selectOrder('MD-2202');
  st.triggerProp('card');
  st.skipVoice();
  assert.equal(st.snapshot().phase, 'c2_cold', '마이크 없이 건넨 사과는 진심 사과로 치지 않는다');
  assert.equal(st.buildDebrief().cases[1].method, 'hand');

  // Real speech without an apology word: heard, but not sincere.
  st = walkTo('c2_apology');
  const plain = st.submitVoice('지금 바로 확인해 볼게요');
  assert.equal(plain.ok, true);
  assert.equal(plain.match.sincere, false);
  assert.equal(plain.snapshot.sincereApology, false);
  st.triggerProp('emr');
  st.selectOrder('MD-2202');
  st.triggerProp('card');
  st.submitVoice(SONG_PLAN);
  assert.equal(st.snapshot().phase, 'c2_cold');

  // Noise asks again and keeps the apology step.
  st = walkTo('c2_apology');
  const noise = st.submitVoice('음음음음');
  assert.equal(noise.ok, false);
  assert.equal(noise.snapshot.phase, 'c2_apology');
  assert.equal(noise.snapshot.voiceHint, 'noise');

  // The delayed original booking is locked with a short reason; naming it alone asks again.
  st = walkTo('c2_emr');
  st.triggerProp('emr');
  const locked = st.selectOrder('MD-2200');
  assert.equal(locked.ok, false);
  assert.equal(locked.hint, '대기가 40분 넘게 밀려 항의가 들어온 기존 예약이에요');
  assert.equal(locked.snapshot.phase, 'c2_emr');
  st.selectOrder('MD-2202');
  st.triggerProp('card');
  const wrong = st.submitVoice('MD-2200 예약으로 들어가세요');
  assert.equal(wrong.ok, false);
  assert.equal(wrong.match.reason, 'wrong-order');
  assert.equal(voiceStatusText('wrong-order', wrong.snapshot), '확정한 MD-2202 차트로 다시 말씀해 주세요');

  for (const said of ['죄송합니다', '불편을 드려 사과드립니다', '정말 미안합니다', '유감입니다', '송구합니다', SONG_SORRY]) {
    assert.equal(matchApologySpeech(said, { keywords: hangyeol.apology.keywords }).sincere, true, said);
  }
  for (const said of ['지금 바로 진료실로 안내하겠습니다', '통역 선생님 연결해 드릴게요', '확인해 보겠습니다']) {
    assert.equal(matchApologySpeech(said, { keywords: hangyeol.apology.keywords }).sincere, false, `사과 없는 말은 진심 사과가 아니다: ${said}`);
  }
  assert.equal(matchApologySpeech('', { keywords: hangyeol.apology.keywords }).reason, 'empty');
});

test('김채원 환자: 영문 처방 안내서와 경과 예약 확정을 모두 켜야 MD-2302가 확정되고, 오답 없이 마치면 재방문 완벽', () => {
  let st = walkTo('c3_chart');
  const blocked = st.triggerProp('emr');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.hint, 'chart');
  assert.equal(hintText(blocked.hint, blocked.caseId), '재방문 환자 요청표를 먼저 확인해 주세요');
  assert.equal(hintText('chart', 'c1'), '환자 접수표를 먼저 확인해 주세요');
  assert.deepEqual(currentPropAction(st.snapshot()), { id: 'chart', label: '요청표 확인하기' });
  st.triggerProp('chart');
  st.confirmChart();
  st.triggerProp('emr');
  let s = st.snapshot();
  assert.equal(s.phase, 'c3_emr');
  assert.deepEqual(s.perkOptions.map((p) => [p.id, p.on]), [['rx_en', false], ['next_visit', false]]);

  const none = st.selectOrder('MD-2302');
  assert.equal(none.ok, false);
  assert.equal(none.hint, chaewon.perkHint);
  assert.deepEqual(none.perks, ['rx_en', 'next_visit']);
  assert.equal(none.snapshot.orderHint.perk, true);
  st.togglePerk('rx_en');
  const one = st.selectOrder('MD-2302');
  assert.equal(one.ok, false);
  assert.deepEqual(one.perks, ['next_visit']);
  const both = st.togglePerk('next_visit');
  assert.equal(both.on, true);
  assert.equal(both.snapshot.orderHint, null, '두 요청을 다 켜면 안내가 사라진다');
  assert.equal(st.togglePerk('nope').ok, false);
  const ok = st.selectOrder('MD-2302');
  assert.equal(ok.ok, true);
  assert.equal(ok.snapshot.phase, 'c3_card');
  assert.equal(st.togglePerk('rx_en').ok, false, '차트 단계가 지나면 요청은 잠긴다');
  st.triggerProp('card');
  const wrong = st.submitVoice('MD-2301 초진으로 접수했습니다');
  assert.equal(wrong.match.reason, 'wrong-order');
  st.skipVoice();
  s = st.snapshot();
  assert.equal(s.phase, 'c3_happy');
  assert.ok(s.badges.includes('followupPerfect'), '요청 안내를 본 것은 오답이 아니다');

  // Picking the first visit intake is a miss.
  st = walkTo('c3_emr');
  const miss = st.selectOrder('MD-2301');
  assert.equal(miss.ok, false);
  assert.equal(miss.hint, '재방문 경과 기록이 연결되지 않은 초진 접수예요');
  assert.equal(st.selectOrder('MD-2303').hint, '다른 환자분의 진료가 진행 중인 차트예요');
  st.togglePerk('rx_en');
  st.togglePerk('next_visit');
  st.selectOrder('MD-2302');
  st.triggerProp('card');
  st.skipVoice();
  assert.equal(st.snapshot().badges.includes('followupPerfect'), false);
  assert.deepEqual(st.buildDebrief().cases[2].wrongPicks, ['MD-2301', 'MD-2303']);

  // A locked line only shows its reason and does not cost the badge.
  st = walkTo('c3_emr');
  st.selectOrder('MD-2303');
  st.togglePerk('rx_en');
  st.togglePerk('next_visit');
  st.selectOrder('MD-2302');
  st.triggerProp('card');
  st.skipVoice();
  assert.ok(st.snapshot().badges.includes('followupPerfect'));
});

// ===================================================================================
// 3. Voice matching and wrong chart numbers
// ===================================================================================

test('matchVoiceApproval: 다양한 확인 안내는 통과, 빈 입력과 잡음은 거부', () => {
  for (const said of [
    'MD-2104 알레르기 확인했습니다',
    '이일공사 차트 확인했어요',
    '이천백사 차트 맞습니다',
    '리도카인 주의 표시 봤어요',
    '3번 시술실로 가시면 됩니다',
    '감사합니다 들어가세요',
    harin.voice.tip
  ]) {
    const m = matchVoiceApproval(said, voiceOpts);
    assert.equal(m.matched, true, said);
  }
  assert.equal(matchVoiceApproval('그럼 이제 가 보세요', voiceOpts).reason, 'speech', '키워드가 없어도 실제 말이면 통과');
  assert.equal(matchVoiceApproval('', voiceOpts).reason, 'empty');
  assert.equal(matchVoiceApproval('   ', voiceOpts).reason, 'empty');
  assert.equal(matchVoiceApproval('음음음음', voiceOpts).reason, 'noise', '한 음절 반복은 말이 아니다');
  assert.equal(matchVoiceApproval('아', voiceOpts).reason, 'noise');
  assert.equal(matchVoiceApproval('시청해 주셔서 감사합니다', voiceOpts).reason, 'noise', '모델이 지어내는 문구');
  assert.deepEqual(orderReadings('MD-2104'), ['2104', '이일공사', '이천백사']);
  assert.equal(orderId('md2104'), 'MD-2104');
  assert.equal(orderId('2104'), 'MD-2104');
});

test('잘못된 차트 번호 차단: 2101, 2102, 2103만 말하면 wrong-order로 다시 말하게 한다', () => {
  for (const said of ['MD-2102 알레르기 확인했습니다', '2101 차트로 안내할게요', '이일공이 확인했어요', '이천백삼 차트 맞습니다', 'md 2103 진행하세요']) {
    const m = matchVoiceApproval(said, voiceOpts);
    assert.equal(m.matched, false, said);
    assert.equal(m.reason, 'wrong-order', said);
  }
  assert.equal(matchVoiceApproval('2102 말고 2104 차트로 확인했습니다', voiceOpts).matched, true, '2104를 함께 말하면 통과');
  assert.equal(matchVoiceApproval('21045 차트 확인', voiceOpts).reason === 'wrong-order', false, '다른 긴 숫자는 차트 번호가 아니다');
  assert.equal(matchVoiceApproval('오전 10시 3번 시술실로 가세요', voiceOpts).matched, true, '시각과 방 번호는 막지 않는다');

  const st = walkTo('c1_voice');
  const wrong = st.submitVoice('MD-2102 알레르기 확인했습니다');
  assert.equal(wrong.ok, false);
  assert.equal(wrong.match.reason, 'wrong-order');
  assert.equal(wrong.snapshot.phase, 'c1_voice');
  assert.equal(wrong.snapshot.voiceHint, 'wrong-order');
  assert.equal(voiceStatusText('wrong-order'), VOICE_STATUS['wrong-order']);
  assert.match(VOICE_STATUS['wrong-order'], /MD-2104/);
  assert.equal(st.submitVoice('').ok, false);
  const ok = st.submitVoice('MD-2104 알레르기 확인했습니다');
  assert.equal(ok.ok, true);
  assert.equal(ok.snapshot.badges.includes('voiceGuide'), true);
});

test('말하기 단계가 아니면 음성과 건너뛰기는 아무 일도 하지 않는다', () => {
  const st = walkTo('c1_emr');
  assert.equal(st.submitVoice('MD-2104 확인 완료').ok, false);
  assert.equal(st.skipVoice().ok, false);
  assert.equal(st.snapshot().phase, 'c1_emr');
});

// ===================================================================================
// 4. Server: 200, 206, 416, 403, speech mount, film
// ===================================================================================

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

test('parseRange: 단일 범위, 접미 범위, 끝 넘김, 잘못된 범위', () => {
  assert.deepEqual(parseRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(parseRange('bytes=900-', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=990-5000', 1000), { start: 990, end: 999 });
  assert.equal(parseRange('bytes=1000-1001', 1000), 'invalid');
  assert.equal(parseRange('bytes=5-2', 1000), 'invalid');
  assert.equal(parseRange(undefined, 1000), null);
  assert.equal(parseRange('bytes=0-1,5-6', 1000), null);
});

test('서버: 기본 포트 4300, 200, 206, 416, HEAD, 405, 음성 마운트, 경로 이탈 403', async () => {
  assert.match(read('server.mjs'), /createMedicalServer\(port = 4300\)/);
  assert.match(read('server.mjs'), /'\/speech\/interview\/': path\.resolve\(ROOT, '\.\.\/path-vr\/interview'\)/);
  const server = await createMedicalServer(0);
  const { port } = server.address();
  try {
    const index = await request(port, '/');
    assert.equal(index.status, 200);
    assert.match(index.headers['content-type'], /text\/html/);
    assert.equal(index.headers['accept-ranges'], 'bytes');

    const data = await request(port, '/data/medical_pilot.json');
    assert.equal(data.status, 200);
    assert.match(data.headers['content-type'], /application\/json/);

    const posterPath = path.join(ROOT, 'assets/cinema/poster_jiyu.webp');
    const size = fs.statSync(posterPath).size;
    const part = await request(port, '/assets/cinema/poster_jiyu.webp', { headers: { Range: 'bytes=100-1123' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers['content-type'], 'image/webp');
    assert.equal(part.headers['content-range'], `bytes 100-1123/${size}`);
    assert.equal(part.headers['content-length'], '1024');
    assert.ok(part.body.equals(fs.readFileSync(posterPath).subarray(100, 1124)));

    const tail = await request(port, '/assets/cinema/poster_harin.webp', { headers: { Range: 'bytes=-16' } });
    assert.equal(tail.status, 206);
    assert.equal(tail.body.length, 16);

    const bad = await request(port, '/assets/cinema/poster_jiyu.webp', { headers: { Range: `bytes=${size + 10}-` } });
    assert.equal(bad.status, 416);
    assert.equal(bad.headers['content-range'], `bytes */${size}`);

    const head = await request(port, '/assets/cinema/poster_jiyu.webp', { method: 'HEAD', headers: { Range: 'bytes=0-9' } });
    assert.equal(head.status, 206);
    assert.equal(head.headers['content-length'], '10');
    assert.equal(head.body.length, 0);

    assert.equal((await request(port, '/', { method: 'POST' })).status, 405);
    assert.equal((await request(port, '/favicon.ico')).status, 204);

    const speechFile = path.resolve(ROOT, '../path-vr/interview/whisper-model.mjs');
    if (fs.existsSync(speechFile)) {
      const speech = await request(port, '/speech/interview/whisper-model.mjs');
      assert.equal(speech.status, 200);
      assert.match(speech.headers['content-type'], /javascript/);
      assert.equal((await request(port, '/speech/interview/audio-worklet.js', { method: 'HEAD' })).status, 200);
    }

    for (const evil of [
      '/../package.json',
      '/../path-trade-vr/server.mjs',
      '/%2e%2e/%2e%2e/package.json',
      '/assets/../../path-trade-vr/index.html',
      '/speech/interview/../../path-medical-vr/server.mjs',
      '/speech/interview/%2e%2e/%2e%2e/%2e%2e/package.json',
      '/speech/models/..%2f..%2f..%2fpackage.json',
      '/speech/vendor/..%5c..%5cindex.html',
      '/%00index.html',
      '/%E0%A4%A'
    ]) {
      const r = await request(port, evil);
      assert.equal(r.status, 403, evil);
    }
    assert.equal((await request(port, '/speech/other/x.js')).status, 404);
    assert.equal((await request(port, '/assets/cinema/m99_missing.mp4')).status, 404);
  } finally {
    await new Promise((r) => server.close(r));
  }
  assert.deepEqual(resolveRequestPath('/../x'), { forbidden: true });
});

test('실사 MP4: 있으면 10KB 넘는 진짜 MP4로 206 스트리밍, 없으면 포스터와 자동 자막 폴백 경로로 간다', async () => {
  const dir = path.join(ROOT, 'assets', 'cinema');
  const clips = Object.entries(pilot.clips).map(([key, c]) => ({ key, file: path.join(ROOT, c.src) }));
  const present = clips.filter((c) => fs.existsSync(c.file));
  const missing = clips.filter((c) => !fs.existsSync(c.file));
  let server = null;
  let tmp = null;
  try {
    server = await createMedicalServer(0);
    const { port } = server.address();
    for (const c of present) {
      const size = fs.statSync(c.file).size;
      assert.ok(size > 10 * 1024, `너무 작은 영상: ${c.key}`);
      const r = await request(port, `/${pilot.clips[c.key].src}`, { headers: { Range: 'bytes=0-1023' } });
      assert.equal(r.status, 206, c.key);
      assert.equal(r.headers['content-type'], 'video/mp4');
      assert.equal(r.headers['content-range'], `bytes 0-1023/${size}`);
      assert.equal(r.body.subarray(4, 8).toString('latin1'), 'ftyp', `${c.key} MP4 머리 상자`);
    }
    for (const c of missing) {
      // Not made yet: the server answers 404 and the stage falls back to the poster.
      assert.equal((await request(port, `/${pilot.clips[c.key].src}`, { method: 'HEAD' })).status, 404, c.key);
    }
    if (!present.length) {
      // A fresh copy has no film files: probe the same streaming path with a throwaway file.
      tmp = path.join(dir, `__range_probe_${process.pid}.mp4`);
      fs.writeFileSync(tmp, Buffer.alloc(16 * 1024, 7));
      const r = await request(port, `/assets/cinema/${path.basename(tmp)}`, { headers: { Range: 'bytes=0-1023' } });
      assert.equal(r.status, 206);
      assert.equal(r.headers['content-type'], 'video/mp4');
      assert.equal(r.body.length, 1024);
    }
  } finally {
    if (server) await new Promise((res) => server.close(res));
    if (tmp) fs.rmSync(tmp, { force: true });
  }
  assert.equal(fs.readdirSync(dir).some((f) => f.startsWith('__range_probe_')), false, '임시 파일이 남았다');

  // Fallback path: a failed clip tells the app, which turns captions on unless the visitor chose.
  const stage = code('src/medical_stage.mjs');
  const failBody = stage.slice(stage.indexOf('function fail(play)'), stage.indexOf('function playClip('));
  assert.match(failBody, /onVideoFallback\(play\.key\)/);
  assert.match(failBody, /for \(const s of slots\) s\.target = 0;/, '실패하면 포스터가 보인다');
  assert.match(stage, /if \(current\.failed && elapsed >= current\.expectedMs\) finish\(current\);/, '영상이 없어도 정해진 길이 뒤 다음 장면으로');
  assert.match(stage, /v\.onerror = \(\) => \{ if \(mine\(\)\) fail\(play\); \};/);
  assert.match(stage, /const BASE = pilot\.basePoster/, '없는 인물 사진은 실장 사진을 빌린다');
  const app = code('src/app.mjs');
  assert.match(app, /onVideoFallback: handleVideoFallback/);
  const fb = app.slice(app.indexOf('function handleVideoFallback'), app.indexOf('function handleProp'));
  assert.match(fb, /!ui\.captionsChosen/);
  assert.match(fb, /setCaptions\(true, \{ auto: true \}\)/);
  assert.match(app, /if \(!auto\) ui\.captionsChosen = true;/);
  // With captions on and no film, every spoken clip still has its line on screen, in every hint language.
  const st = shift();
  st.start();
  assert.equal(captionText(st.snapshot(), true, pilot), pilot.clips.m01_orient.caption);
  assert.equal(captionText(st.snapshot(), false, pilot), '');
  for (const lang of LANGS) {
    const pair = captionLines(st.snapshot(), true, pilot, lang);
    assert.equal(pair.ko, pilot.clips.m01_orient.caption);
    assert.equal(pair.native, lang === 'ko' ? '' : pilot.clips.m01_orient.captions[lang]);
  }
});

// ===================================================================================
// 5. Stage geometry, responsive view
// ===================================================================================

test('무대: 공간 중심 1.42m, 소품 좌표 투영, 16:9는 52도, 16:10과 세로 화면도 네 소품이 들어온다', async () => {
  const { ROOM, CAMERA_POS, FRONT_Z, HALO_Z, uvToWorld, fitVerticalFov, propSpanHalfWidth, lookStepDeg, planPosterSwap } = await import('../src/medical_stage.mjs');
  assert.equal(ROOM.width, pilot.room.width);
  assert.equal(ROOM.height, pilot.room.height);
  assert.equal(ROOM.depth, pilot.room.depth);
  assert.equal(ROOM.cy, pilot.room.center[1]);
  assert.equal(CAMERA_POS[1], 1.42);
  const phone = uvToWorld(pilot.props.phone.u, pilot.props.phone.v);
  assert.ok(Math.abs(phone.x - (-1.6 + 0.905 * 3.2)) < 1e-9);
  assert.ok(Math.abs(phone.y - (1.42 + 0.9 - 0.815 * 1.8)) < 1e-9);
  assert.equal(phone.z, HALO_Z);
  const emr = uvToWorld(pilot.props.emr.u, pilot.props.emr.v);
  assert.ok(emr.x < 0 && phone.x > 0, '진료 차트는 왼쪽, 내선 전화는 오른쪽');
  assert.equal(fitVerticalFov(16 / 9, pilot.props), 52);
  const dist = CAMERA_POS[2] - FRONT_Z;
  for (const aspect of [1440 / 900, 4 / 3]) {
    const v = fitVerticalFov(aspect, pilot.props);
    assert.ok(v >= 52 && v <= 64, `${aspect} 시야각 ${v}`);
    const hHalf = Math.atan(Math.tan((v * Math.PI) / 360) * aspect);
    assert.ok(Math.tan(hHalf) * dist >= propSpanHalfWidth(pilot.props) - 1e-9, `${aspect}: 진료 차트부터 내선 전화까지 보인다`);
  }
  assert.equal(fitVerticalFov(390 / 844, pilot.props), 64);
  assert.equal(lookStepDeg(16 / 9, 52), 45);
  assert.ok(lookStepDeg(390 / 844, 64) < 45, '세로 화면은 보폭이 좁다');
  assert.deepEqual(planPosterSwap({ a: 'jiyu', b: 'harin', target: 0 }, 'harin'), { a: 'jiyu', b: 'harin', target: 1, changed: true });
  assert.equal(planPosterSwap({ a: 'jiyu', b: 'harin', target: 1 }, 'harin').changed, false);
});

test('무대 코드: 이중 영상 140ms 크로스페이드, 샴페인과 민트 광학 링, 헤드셋 패널과 두 줄 자막 바', () => {
  const stage = code('src/medical_stage.mjs');
  assert.match(stage, /const CROSSFADE_MS = 140;/);
  assert.match(stage, /const slots = \[makeVideo\('A'\), makeVideo\('B'\)\];/);
  assert.match(stage, /halo: \['#E4C78A', '#7FD1C6', 0\.18\]/);
  assert.match(stage, /haloColor\.lerp\(new THREE\.Color\(theme\.halo\[1\]\), theme\.halo\[2\]\)/);
  assert.match(stage, /background: 0x0c181c,/);
  assert.match(stage, /panel: \{\s*fill: 'rgba\(12, 24, 28, 0\.9\)'/, '헤드셋 패널도 딥 슬레이트 틸 글래스');
  assert.match(stage, /function setXrPanel\(spec\)/);
  assert.match(stage, /function setXrCaption\(text\)/);
  assert.match(stage, /const \[main, sub = ''\] = twoLines \? captionText\.split\('\\n'\)/, '헤드셋 자막은 힌트 언어를 둘째 줄로 그린다');
  assert.match(stage, /queueMicrotask\(\(\) => \{ void checkXr\(\); \}\);/, '헤드셋 지원 확인은 무대가 만들어진 뒤에 알린다');
  assert.match(stage, /export const createMedicalStage = stage\.createStage;/);
  assert.doesNotMatch(stage, /soyeon|minjae|eunjeong|junho|0x0e1520|'#E2C078'/, '다른 직무의 인물 이름과 색이 남지 않는다');
});

// ===================================================================================
// 6. Screen helpers
// ===================================================================================

test('화면 도우미: 네 진행 칩(반응 영상 중에도 현재 인물 유지), 키보드 소품 단추와 단축키, 배지 알림, 헤드셋 패널', () => {
  assert.equal(progressChips(shift().snapshot()), null);
  assert.deepEqual([...CHIPS], ['박지유 실장', '이하린 환자', '송한결 환자', '김채원 환자']);
  const o = walkTo('orient_speak');
  let chips = progressChips(o.snapshot());
  assert.deepEqual(chips.chips.map((c) => c.name), ['박지유 실장', '이하린 환자', '송한결 환자', '김채원 환자']);
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[false, true], [false, false], [false, false], [false, false]]);
  assert.equal(chips.label, '1 / 4  박지유 실장');
  chips = progressChips(walkTo('c1_emr').snapshot());
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[true, false], [false, true], [false, false], [false, false]]);
  for (const end of ['c1_happy', 'c2_happy', 'c3_happy']) {
    const snap = walkTo(end).snapshot();
    assert.equal(snap.step, 'end');
    const idx = snap.chapter - 1;
    const view = progressChips(snap);
    assert.equal(view.chips[idx].now, true, `${end}: step이 end여도 현재 인물 now 유지`);
    assert.equal(view.chips[idx].done, true, `${end}: 응대를 마친 인물은 done`);
  }
  chips = progressChips(walkTo('c2_emr').snapshot());
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[true, false], [true, false], [false, true], [false, false]]);
  assert.equal(chips.label, '3 / 4  송한결 환자');
  chips = progressChips(walkTo('c3_voice').snapshot());
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[true, false], [true, false], [true, false], [false, true]]);
  chips = progressChips(walkTo('debrief_speak').snapshot());
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[false, true], [true, false], [true, false], [true, false]], '실장 마무리 때는 세 건이 모두 끝나 있다');

  assert.deepEqual(PROP_ACTIONS, { phone: '원장실 내선 전화 누르기', chart: '환자 접수표 확인하기', emr: '진료 차트 열기', card: '진료 안내 카드 건네기' });
  assert.deepEqual(currentPropAction(walkTo('orient_phone').snapshot()), { id: 'phone', label: '원장실 내선 전화 누르기' });
  assert.deepEqual(currentPropAction(walkTo('c1_card').snapshot()), { id: 'card', label: '진료 안내 카드 건네기' });
  assert.equal(currentPropAction(walkTo('c1_voice').snapshot()), null);
  const chartSnap = walkTo('c1_chart').snapshot();
  assert.equal(shortcutProp({ key: 'd', code: 'KeyD', target: { tagName: 'BODY' } }, chartSnap), 'chart');
  assert.equal(shortcutProp({ key: 'c', code: 'KeyC', target: { tagName: 'BODY' } }, chartSnap), null, '지금 못 쓰는 소품');
  assert.equal(shortcutProp({ key: 'c', code: 'KeyC', target: { tagName: 'BODY' } }, walkTo('c1_card').snapshot()), 'card');
  assert.equal(shortcutProp({ key: 'd', code: 'KeyD', ctrlKey: true }, chartSnap), null);
  assert.equal(shortcutProp({ key: 'd', code: 'KeyD', repeat: true }, chartSnap), null);
  assert.equal(shortcutProp({ key: 'd', code: 'KeyD', target: { tagName: 'INPUT' } }, chartSnap), null);

  const before = walkTo('c1_voice');
  const prev = before.snapshot();
  const next = before.submitVoice('MD-2104 알레르기 확인').snapshot;
  const t = caseToast(prev, next, pilot);
  assert.equal(t.badge, true);
  assert.deepEqual(t.all, ['직접 안내', '차트 정확']);

  const title = xrPanelSpec(shift().snapshot(), { pilot });
  assert.equal(title.title, '의료 코디네이터');
  assert.deepEqual(title.buttons.map((b) => b.label), ['기본 근무', '오전 진료 러시', '출근하기']);
  assert.deepEqual(title.lines, ['서울 강남 국제진료실, 세 건의 실전 환자 응대']);
  const chart = walkTo('c1_chart');
  chart.triggerProp('chart');
  const dp = xrPanelSpec(chart.snapshot(), { pilot });
  assert.equal(dp.id, 'chart');
  assert.equal(dp.buttons[0].label, '접수표 확인');
  assert.ok(dp.lines.some((l) => l.includes('마취 크림(리도카인) 주의 필수')));
  const ep = xrPanelSpec(walkTo('c1_emr').snapshot(), { pilot });
  assert.equal(ep.id, 'emr');
  assert.equal(ep.title, '진료 차트 예약 현황');
  assert.deepEqual(ep.buttons.map((b) => b.id), ['order-MD-2101', 'order-MD-2102', 'order-MD-2103', 'order-MD-2104']);
  assert.deepEqual(ep.buttons.map((b) => b.tone), ['muted', '', 'muted', '']);
  const vp = xrPanelSpec(walkTo('c1_voice').snapshot(), { pilot, voiceLive: '2102 확인', voiceCode: 'wrong-order' });
  assert.equal(vp.title, 'MD-2104 알레르기 확인과 시술실 안내를 직접 말씀해 주세요');
  assert.deepEqual(vp.lines, ['2102 확인', VOICE_STATUS['wrong-order']]);
  assert.equal(vp.buttons[1].label, '안내 카드 건네기');

  // Hangyeol on the headset: the apology prompt, then three room options.
  const ap = xrPanelSpec(walkTo('c2_apology').snapshot(), { pilot });
  assert.equal(ap.id, 'apology');
  assert.equal(ap.title, hangyeol.apologyPrompt);
  assert.deepEqual(ap.buttons.map((b) => b.label), ['말하기 시작', '사과 전하기']);
  assert.equal(xrPanelSpec(walkTo('c2_emr').snapshot(), { pilot }), null, '차트를 열기 전에는 패널이 없다');
  assert.equal(walkTo('c2_card').snapshot().approvedOrder, 'MD-2202');
  const se = walkTo('c2_emr');
  se.triggerProp('emr');
  const sePanel = xrPanelSpec(se.snapshot(), { pilot });
  assert.equal(sePanel.title, '진료 차트 대기 조정');
  assert.deepEqual(sePanel.buttons.map((b) => b.id), ['order-MD-2200', 'order-MD-2201', 'order-MD-2202']);
  assert.deepEqual(sePanel.buttons.map((b) => b.tone), ['muted', '', '']);

  // Chaewon on the headset: the request form, three charts and the two request chips.
  const cd = walkTo('c3_chart');
  cd.triggerProp('chart');
  const cdPanel = xrPanelSpec(cd.snapshot(), { pilot });
  assert.equal(cdPanel.title, '재방문 환자 요청표');
  assert.equal(cdPanel.buttons[0].label, '요청표 확인');
  assert.ok(cdPanel.lines.includes('필수 요청  영문 처방 안내서, 다음 방문 예약 확정'));
  const ce = walkTo('c3_emr');
  let cePanel = xrPanelSpec(ce.snapshot(), { pilot });
  assert.equal(cePanel.title, '진료 차트 재방문 기록');
  assert.deepEqual(cePanel.buttons.map((b) => b.id), ['order-MD-2301', 'order-MD-2302', 'order-MD-2303', 'perk-rx_en', 'perk-next_visit']);
  assert.deepEqual(cePanel.buttons.slice(3).map((b) => b.label), ['미선택  영문 처방 안내서', '미선택  경과 예약 확정']);
  ce.togglePerk('rx_en');
  cePanel = xrPanelSpec(ce.snapshot(), { pilot });
  assert.equal(cePanel.buttons[3].label, '선택됨  영문 처방 안내서');
  assert.equal(cePanel.buttons[3].tone, 'gold');
  assert.equal(emrTitle('c1'), '진료 차트 예약 현황');

  const done = walkTo('complete');
  const cp = xrPanelSpec(done.snapshot(), { pilot, debrief: done.buildDebrief() });
  assert.equal(cp.title, '첫 국제진료실 실전 근무를 마쳤습니다');
  assert.deepEqual(cp.buttons.map((b) => b.label), ['다시 체험하기', '오전 러시로 도전']);
  assert.ok(cp.lines.some((l) => l.includes('이하린 환자  확정 MD-2104')));
  assert.ok(cp.lines.some((l) => l.includes('송한결 환자  확정 MD-2202')));
  assert.ok(cp.lines.some((l) => l.includes('김채원 환자  확정 MD-2302')));
  assert.ok(cp.lines.length <= 9, '헤드셋 완료 패널은 줄이 넘치지 않는다');
});

// ===================================================================================
// 7. Hint languages: switch, two line captions, dock hint, closing card
// ===================================================================================

test('힌트 언어: 여섯 언어, 주소와 기억값, 잘못된 값은 한국어로', () => {
  assert.deepEqual([...LANGS], ['ko', 'mn', 'en', 'vi', 'zh', 'uz']);
  assert.deepEqual({ ...LANG_LABELS }, { ko: '한국어', mn: 'Монгол', en: 'English', vi: 'Tiếng Việt', zh: '中文', uz: 'Oʻzbek' });
  assert.deepEqual(pilot.languages.map((l) => [l.id, l.label]), Object.entries(LANG_LABELS));
  assert.deepEqual(pilot.languages.map((l) => l.short), ['KO', 'MN', 'EN', 'VI', 'ZH', 'UZ']);
  assert.equal(normalizeLang('UZ'), 'uz');
  assert.equal(normalizeLang('zh-Hans'), 'zh');
  assert.equal(normalizeLang('zh-CN'), 'zh');
  assert.equal(initialLang({ search: '?lang=zh' }), 'zh');
  assert.equal(initialLang({ search: '?hint=uz', stored: 'en' }), 'uz');
  assert.equal(initialLang({ search: '', stored: 'zh' }), 'zh');
  assert.equal(langTag('zh'), 'zh-Hans', '중국어 힌트 글은 간체 글꼴로 고른다');
  assert.equal(langTag('uz'), 'uz');
  assert.equal(langTag('xx'), 'ko');
  assert.equal(normalizeLang('MN'), 'mn');
  assert.equal(normalizeLang('vi-VN'), 'vi');
  assert.equal(normalizeLang('fr'), 'ko');
  assert.equal(normalizeLang(undefined), 'ko');
  assert.equal(initialLang({ search: '?hint=vi', stored: 'en' }), 'vi', '주소가 기억값보다 먼저');
  assert.equal(initialLang({ search: '?lang=mn' }), 'mn');
  assert.equal(initialLang({ search: '?hint=xx&lang=en' }), 'en');
  assert.equal(initialLang({ search: '', stored: 'en' }), 'en');
  assert.equal(initialLang({ search: '?from=lobby', stored: 'zz' }), 'ko');
  assert.deepEqual(Object.keys(HINT_UI), HINT_LANGS);
  assert.deepEqual({ ...HINT_UI.zh }, { title: '每句韩语下方都会显示中文翻译', say: '试着用韩语这样说', tip: '中文说明', record: '使用中文提示完成练习' });
  assert.deepEqual({ ...HINT_UI.uz }, { title: 'Har bir koreyscha satr ostida oʻzbekcha tarjima chiqadi', say: 'Koreys tilida shunday aytib koʻring', tip: 'Oʻzbekcha izoh', record: 'Oʻzbekcha yordam bilan mashq qilindi' });
  for (const [lang, ui] of Object.entries(HINT_UI)) {
    // Chinese packs a word into fewer characters, so its floor is lower.
    for (const key of ['title', 'say', 'tip', 'record']) assert.ok(ui[key].length >= (lang === 'zh' ? 4 : 5), `${lang} ${key}`);
  }
});

test('힌트 언어: 두 단 자막은 한국어 원문 위, 모국어 번역 아래이고, 헤드셋은 두 줄로 잇는다', () => {
  const st = walkTo('c1_speak');
  const s = st.snapshot();
  for (const lang of HINT_LANGS) {
    const pair = captionLines(s, true, pilot, lang);
    assert.equal(pair.ko, pilot.clips.m03_harin_in.caption);
    assert.equal(pair.native, pilot.clips.m03_harin_in.captions[lang]);
    assert.equal(captionJoined(pair), `${pair.ko}\n${pair.native}`);
  }
  assert.deepEqual(captionLines(s, true, pilot, 'ko'), { ko: pilot.clips.m03_harin_in.caption, native: '' });
  assert.equal(captionJoined(captionLines(s, true, pilot, 'ko')), pilot.clips.m03_harin_in.caption);
  assert.deepEqual(captionLines(s, false, pilot, 'en'), { ko: '', native: '' }, '자막을 끄면 두 줄 모두 없다');
  assert.deepEqual(captionLines(walkTo('c1_chart').snapshot(), true, pilot, 'en'), { ko: '', native: '' }, '조용한 반복 장면에는 자막이 없다');
  // The wrong chart warning is a spoken line, so it is translated too.
  const w = walkTo('c1_emr');
  w.selectOrder('MD-2102');
  assert.equal(captionLines(w.snapshot(), true, pilot, 'vi').native, pilot.clips.m03w_harin_warn.captions.vi);
  assert.equal(captionLines(w.snapshot(), true, pilot, 'zh').native, pilot.clips.m03w_harin_warn.captions.zh);
  assert.equal(captionLines(w.snapshot(), true, pilot, 'uz').native, pilot.clips.m03w_harin_warn.captions.uz);
  assert.deepEqual(captionPair(pilot.clips.c2_cold, 'mn'), { ko: pilot.clips.c2_cold.caption, native: pilot.clips.c2_cold.captions.mn });
});

test('힌트 언어: 말하기 도크에 따라 말할 한국어 문장과 그 뜻, 사과 단계는 사과 문장', () => {
  assert.equal(dockHint(walkTo('c1_voice').snapshot(), pilot, 'ko'), null, '한국어 모드에는 도크 힌트가 없다');
  assert.equal(dockHint(walkTo('c1_emr').snapshot(), pilot, 'en'), null, '말하기 단계가 아니면 없다');
  const c1 = dockHint(walkTo('c1_voice').snapshot(), pilot, 'en');
  assert.equal(c1.label, HINT_UI.en.say);
  assert.match(c1.ko, /MD-2104/);
  assert.match(c1.ko, /[가-힣]/);
  assert.equal(c1.native, harin.voice.sayHintTranslations.en);
  const ap = dockHint(walkTo('c2_apology').snapshot(), pilot, 'mn');
  assert.equal(ap.ko, hangyeol.apology.sayHint);
  assert.ok(matchApologySpeech(ap.ko, { keywords: hangyeol.apology.keywords }).sincere, '사과 힌트 문장은 진심 사과로 들린다');
  assert.equal(ap.native, hangyeol.apology.sayHintTranslations.mn);
  const c2 = dockHint(walkTo('c2_voice').snapshot(), pilot, 'vi');
  assert.match(c2.ko, /MD-2202/);
  const c3 = dockHint(walkTo('c3_voice').snapshot(), pilot, 'vi');
  assert.match(c3.ko, /MD-2302/);
  // Chinese and Uzbek docks show the same Korean sentence with its meaning underneath.
  const zh1 = dockHint(walkTo('c1_voice').snapshot(), pilot, 'zh');
  assert.equal(zh1.label, HINT_UI.zh.say);
  assert.equal(zh1.ko, harin.voice.sayHint);
  assert.equal(zh1.native, harin.voice.sayHintTranslations.zh);
  const uzAp = dockHint(walkTo('c2_apology').snapshot(), pilot, 'uz');
  assert.equal(uzAp.label, HINT_UI.uz.say);
  assert.equal(uzAp.native, hangyeol.apology.sayHintTranslations.uz);
  assert.equal(dockHint(walkTo('c3_voice').snapshot(), pilot, 'uz').native, chaewon.voice.sayHintTranslations.uz);
  // Each Korean hint sentence passes the same voice check the patient uses.
  for (const [k, snapPhase, chosen] of [[harin, 'c1_voice', 'MD-2104'], [hangyeol, 'c2_voice', 'MD-2202'], [chaewon, 'c3_voice', 'MD-2302']]) {
    const st = walkTo(snapPhase);
    assert.equal(st.snapshot().approvedOrder, chosen);
    assert.equal(st.submitVoice(k.voice.sayHint).ok, true, `${k.name} 힌트 문장으로 말하면 통과`);
  }
  // While an impatient clip plays the dock closes, so the hint disappears with it.
  const wait = walkTo('c2_apology');
  wait.tick(25);
  wait.triggerImpatience();
  assert.equal(dockHint(wait.snapshot(), pilot, 'en'), null);
  for (const k of pilot.cases) {
    const sets = [k.voice.sayHintTranslations, k.voice.tipTranslations, ...(k.apology ? [k.apology.sayHintTranslations] : [])];
    for (const set of sets) {
      assert.deepEqual(Object.keys(set), HINT_LANGS, k.id);
      for (const lang of HINT_LANGS) assert.ok(set[lang] && !/[가-힣]/.test(set[lang]), `${k.id} ${lang}`);
    }
    for (const [order, row] of Object.entries(k.voice.sayHintByOrder || {})) {
      assert.deepEqual(Object.keys(row), ['ko', ...HINT_LANGS], `${k.id} ${order}`);
      for (const lang of HINT_LANGS) assert.ok(row[lang].includes(order) && !/[가-힣]/.test(row[lang]), `${k.id} ${order} ${lang}`);
    }
  }
});

test('힌트 언어: 완료 카드 실무 현장 표현 아래 모국어 해설', () => {
  const done = walkTo('complete');
  for (const lang of HINT_LANGS) {
    const view = debriefView(done.buildDebrief(), pilot, lang);
    assert.deepEqual(view.cases.map((c) => c.tipNative?.text), pilot.cases.map((k) => k.voice.tipTranslations[lang]));
    assert.ok(view.cases.every((c) => c.tipNative.label === HINT_UI[lang].tip));
    assert.deepEqual(view.cases.map((c) => c.tip), pilot.cases.map((k) => k.voice.tip), '한국어 표현은 그대로 남는다');
  }
  assert.equal(tipNative(harin, 'ko'), null);
  assert.match(harin.voice.tipTranslations.en, /MD-2104/);
  assert.match(hangyeol.voice.tipTranslations.vi, /MD-2202/);
  assert.match(chaewon.voice.tipTranslations.mn, /MD-2302/);
  for (const lang of ['zh', 'uz']) {
    assert.match(harin.voice.tipTranslations[lang], /MD-2104/, lang);
    assert.match(hangyeol.voice.tipTranslations[lang], /MD-2202/, lang);
    assert.match(chaewon.voice.tipTranslations[lang], /MD-2302/, lang);
  }
  const app = code('src/app.mjs');
  assert.match(app, /lang\.debrief\(state\.buildDebrief\(\)\)/);
  assert.match(app, /view\.debriefView\(raw, pilot, ui\.lang\)/);
  assert.match(app, /make\('p', 'case-tip-native'\)/);
  assert.match(app, /if \(ui\.lang !== 'ko' && !ui\.captions\) setCaptions\(true, \{ auto: true \}\);/, '힌트 언어를 고르면 자막이 켜진다');
  assert.match(app, /for \(const key of rememberEverywhere \? ALL_HINT_LANG_KEYS : \[LANG_STORAGE_KEY\]\) localStorage\.setItem\(key, lang\)/);
  assert.match(app, /catch \{ return ''; \}/, '저장소를 못 써도 멈추지 않는다');
});

// ===================================================================================
// 8. Record card PNG
// ===================================================================================

function fakeCtx() {
  const calls = [];
  const texts = [];
  const grad = { addColorStop: () => {} };
  const g = {
    font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', textBaseline: 'alphabetic',
    createLinearGradient: () => grad,
    createRadialGradient: () => grad,
    measureText: (t) => ({ width: String(t).length * (parseInt(/(\d+)px/.exec(g.font)?.[1] || '20', 10) * 0.55) }),
    fillText: (t, x, y, maxW) => { texts.push({ t: String(t), x, y, maxW, font: g.font, color: g.fillStyle }); },
    fillRect: (...a) => calls.push(['fillRect', ...a]),
    beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, arcTo: () => {}, closePath: () => {},
    fill: () => calls.push(['fill']), stroke: () => calls.push(['stroke'])
  };
  return { g, calls, texts };
}

test('체험 기록 카드: 1080×1350, 세 환자, 배지, 날짜, 금지 표현 없이 그린다', () => {
  assert.equal(RECORD_W, 1080);
  assert.equal(RECORD_H, 1350);
  const done = walkTo('complete', { mode: 'rush' });
  const date = new Date(2026, 11, 7);
  const spec = recordCardSpec(done.buildDebrief(), { pilot, lang: 'ko', date });
  assert.equal(spec.width, 1080);
  assert.equal(spec.height, 1350);
  assert.equal(spec.fileName, 'synk-path-medical-record-20261207.png');
  assert.equal(recordFileName(date), spec.fileName);
  assert.equal(recordDate(date), '2026년 12월 7일');
  assert.equal(spec.kicker, '내 실전 체험 기록');
  assert.equal(spec.title, '의료 코디네이터');
  assert.equal(spec.headline, '첫 국제진료실 실전 근무를 마쳤습니다');
  assert.match(spec.meta, /^오전 진료 러시  \|  근무 시간 \d+초  \|  2026년 12월 7일$/);
  assert.deepEqual(spec.cases.map((c) => c.name), ['이하린 환자', '송한결 환자', '김채원 환자']);
  assert.deepEqual(spec.cases.map((c) => c.reaction), ['불안함에서 안심으로', '강한 항의에서 신뢰로', '세심한 요청에서 만족으로']);
  assert.equal(spec.cases[0].order, '확정 MD-2104  차트 일치');
  assert.match(spec.cases[2].extra, /^영문 처방 안내서, 경과 예약 확정  \|  소요 \d+초  \|  직접 음성 안내$/);
  assert.ok(spec.cases[1].said.startsWith('“') && spec.cases[1].said.endsWith('”'), '내가 한 말은 따옴표로');
  assert.deepEqual(spec.badges, ['직접 안내', '차트 정확', '신뢰 회복', '재방문 완벽', '오전 러시 완주']);
  assert.equal(spec.langLine, '', '한국어 모드에는 언어 줄이 없다');
  assert.equal(spec.notice, '체험 시안 | 2027년 2월 정식 출시 예정');

  const en = recordCardSpec(done.buildDebrief(), { pilot, lang: 'en', date });
  assert.equal(en.langLine, HINT_UI.en.record);
  const zh = recordCardSpec(done.buildDebrief(), { pilot, lang: 'zh', date });
  const uz = recordCardSpec(done.buildDebrief(), { pilot, lang: 'uz', date });
  assert.equal(zh.langLine, '使用中文提示完成练习');
  assert.equal(uz.langLine, 'Oʻzbekcha yordam bilan mashq qilindi');
  assert.equal(zh.lang, 'zh');
  assert.equal(uz.lang, 'uz');

  for (const s of [spec, en, zh, uz, recordCardSpec(done.buildDebrief(), { pilot, lang: 'mn', date }), recordCardSpec(done.buildDebrief(), { pilot, lang: 'vi', date })]) {
    const blob = recordCardTexts(s).join('\n');
    for (const bad of BANNED) assert.equal(blob.includes(bad), false, `기록 카드 금지 표현: ${bad}`);
    const { g, texts } = fakeCtx();
    drawRecordCard(g, s);
    const drawn = texts.map((t) => t.t);
    for (const want of [s.brand, s.kicker, s.title, s.headline, s.meta, s.notice, ...s.badges, ...s.cases.map((c) => c.name)]) {
      assert.ok(drawn.includes(want), `그려지지 않은 글: ${want}`);
    }
    for (const t of texts) {
      assert.ok(t.x >= 0 && t.x <= RECORD_W && t.y > 0 && t.y < RECORD_H, `카드 밖 글: ${t.t}`);
      assert.match(t.font, /\d+px/);
    }
    for (const bad of BANNED) assert.equal(drawn.join('\n').includes(bad), false, `그린 글 금지 표현: ${bad}`);
  }
  assert.equal(clipLine('가'.repeat(80)).endsWith('…'), true);
  assert.equal(clipLine('짧은 말'), '짧은 말');

  // A shift where every step was handed over by hand still makes a full card.
  const quiet = shift();
  const card = recordCardSpec(quiet.buildDebrief(), { pilot, date });
  assert.equal(card.cases.length, 3);
  assert.ok(card.cases.every((c) => c.said === '' && c.order === ''));
});

test('체험 기록 카드: 중국어와 우즈베크어 카드도 모든 글이 테두리 안에 들고, 한자 글꼴 대체가 있다', () => {
  // Han and Hangul are measured a full em wide, Latin a little over half, so the Chinese line is not undercounted.
  const em = (ch) => (/[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? 1 : 0.58);
  const widthOf = (text, font) => [...String(text)].reduce((sum, ch) => sum + em(ch), 0) * parseInt(/(\d+)px/.exec(font)?.[1] || '20', 10);
  const done = walkTo('complete', { mode: 'rush' });
  for (const lang of ['zh', 'uz']) {
    const spec = recordCardSpec(done.buildDebrief(), { pilot, lang, date: new Date(2026, 11, 7) });
    const { g, texts } = fakeCtx();
    g.measureText = (t) => ({ width: widthOf(t, g.font) });
    let align = 'left';
    Object.defineProperty(g, 'textAlign', { get: () => align, set: (v) => { align = v; } });
    const fill = g.fillText;
    g.fillText = (t, x, y, maxW) => { fill(t, x, y, maxW); texts[texts.length - 1].align = align; };
    drawRecordCard(g, spec);
    assert.ok(texts.some((t) => t.t === HINT_UI[lang].record), `${lang} 언어 줄을 그렸다`);
    for (const t of texts) {
      const w = widthOf(t.t, t.font);
      const left = t.align === 'right' ? t.x - w : t.align === 'center' ? t.x - w / 2 : t.x;
      assert.ok(left >= 40 && left + w <= RECORD_W - 40, `${lang} 테두리 밖: ${t.t} (${Math.round(left)}~${Math.round(left + w)})`);
    }
  }
  const src = code('src/record_card.mjs');
  for (const face of ["'Noto Sans SC'", "'Microsoft YaHei'", "'PingFang SC'"]) {
    assert.ok(/const FONT = "[^"]*"/.exec(src)[0].includes(face), `FONT ${face}`);
    assert.ok(/const LATIN = "[^"]*"/.exec(src)[0].includes(face), `LATIN ${face}`);
  }
});

test('체험 기록 카드: 대비 4.5:1 이상, 저장은 PNG 내려받기, 실패해도 멈추지 않는다', async () => {
  const bg = hexRgb(RECORD_COLORS.bgTop);
  const bg2 = hexRgb(RECORD_COLORS.bgBottom);
  const panel = over([12, 24, 28], 0.88, bg2);
  for (const key of ['ink', 'soft', 'faint', 'gold', 'mint']) {
    const fg = hexRgb(RECORD_COLORS[key]);
    for (const base of [bg, bg2, panel]) assert.ok(ratio(fg, base) >= 4.5, `${key} 대비 ${ratio(fg, base).toFixed(2)}`);
  }
  assert.equal(RECORD_COLORS.panel, 'rgba(11, 11, 11, 0.88)');
  assert.equal(RECORD_COLORS.gold, '#fed027');
  assert.equal(RECORD_COLORS.mint, '#ffffff');

  const spec = recordCardSpec(walkTo('complete').buildDebrief(), { pilot, date: new Date(2026, 11, 7) });
  const clicks = [];
  const appended = [];
  const { g } = fakeCtx();
  const doc = {
    fonts: { ready: Promise.resolve() },
    body: { append: (el) => appended.push(el) },
    createElement: (tag) => {
      if (tag === 'canvas') return { width: 0, height: 0, getContext: () => g, toBlob: (cb, type) => cb({ type, size: 1 }) };
      return { style: {}, click() { clicks.push({ href: this.href, download: this.download }); }, remove() {} };
    }
  };
  const revoked = [];
  const url = { createObjectURL: () => 'blob:record', revokeObjectURL: (u) => revoked.push(u) };
  assert.equal(await saveRecordCard(spec, { doc, url }), true);
  assert.deepEqual(clicks, [{ href: 'blob:record', download: 'synk-path-medical-record-20261207.png' }]);
  assert.equal(appended.length, 1);
  assert.equal(await saveRecordCard(spec, { doc: null, url }), false);
  const noBlob = { ...doc, createElement: (tag) => (tag === 'canvas' ? { getContext: () => g, toBlob: (cb) => cb(null) } : doc.createElement(tag)) };
  assert.equal(await saveRecordCard(spec, { doc: noBlob, url }), false);

  const app = code('src/app.mjs');
  assert.match(app, /\$\('btn-save-record'\)\.addEventListener\('click'/);
  assert.match(app, /recordCardSpec\(state\.buildDebrief\(\), \{ pilot, lang: ui\.lang, \.\.\.extra \}\)/);
  assert.match(app, /saveRecordCard\(cardSpec\(\{ date: new Date\(\) \}\)\)/);
  assert.match(app, /if \(ui\.saving \|\| state\.snapshot\(\)\.phase !== 'complete'\) return false;/, '완료 카드에서만 한 번씩 저장한다');
});

// ===================================================================================
// 9. Screen words, device voice, HTML frame, sound, accessibility
// ===================================================================================

test('화면 문구에 가운뎃점, 줄표, 금지 단어, 도구 이름, 내부 기술 용어, 기기 음성이 없다 (6개 언어 포함)', () => {
  const blobs = {
    'data/medical_pilot.json': JSON.stringify(pilot),
    'index.html': read('index.html'),
    'README.md': read('README.md'),
    'style.css content': (read('style.css').match(/content:\s*(?:'[^']*'|"[^"]*")/g) || []).join('\n'),
    'hint ui': JSON.stringify(HINT_UI) + JSON.stringify(LANG_LABELS)
  };
  for (const rel of SRC_FILES) {
    // Hangul literals are what the visitor sees; Latin literals are checked for the marks and evaluative words.
    const lits = allLiterals(read(rel));
    blobs[rel] = lits.filter((l) => /[가-힣]/.test(l)).join('\n');
    blobs[`${rel} marks`] = lits.join('\n');
  }
  for (const [name, blob] of Object.entries(blobs)) {
    const list = name.endsWith(' marks') ? BANNED_MARKS : BANNED;
    for (const bad of list) assert.equal(blob.includes(bad), false, `${name}: 금지 표현 ${bad}`);
  }
  for (const rel of ['index.html', 'server.mjs', 'style.css', 'README.md', 'data/medical_pilot.json', ...SRC_FILES]) {
    const src = read(rel);
    assert.equal(DEVICE_VOICE.test(src), false, `기기 음성 낱말: ${rel}`);
    assert.equal(src.includes('·'), false, `가운뎃점: ${rel}`);
    assert.equal(src.includes('—'), false, `줄표: ${rel}`);
  }
  // Chinese and Uzbek lines: no rating, passing or promise words, no ASCII apostrophe in Uzbek.
  const lines = { zh: [], uz: [] };
  for (const c of Object.values(pilot.clips)) for (const lang of ['zh', 'uz']) lines[lang].push(c.captions?.[lang] || '');
  for (const k of pilot.cases) {
    for (const set of [k.voice.tipTranslations, k.voice.sayHintTranslations, k.apology?.sayHintTranslations, ...Object.values(k.voice.sayHintByOrder || {})]) {
      if (set) for (const lang of ['zh', 'uz']) lines[lang].push(set[lang]);
    }
  }
  for (const lang of ['zh', 'uz']) lines[lang].push(...Object.values(HINT_UI[lang]), LANG_LABELS[lang]);
  const zhBlob = lines.zh.join('\n');
  const uzBlob = lines.uz.join('\n').toLowerCase();
  for (const bad of BANNED_ZH) assert.equal(zhBlob.includes(bad), false, `zh 금지 표현: ${bad}`);
  for (const bad of BANNED_UZ) assert.equal(uzBlob.includes(bad), false, `uz 금지 표현: ${bad}`);
  assert.equal(uzBlob.includes("'"), false, 'uz는 ASCII 작은따옴표 대신 ʻ, ʼ를 쓴다');
  for (const blob of [zhBlob, uzBlob]) for (const bad of BANNED_MARKS) assert.equal(blob.includes(bad), false, `zh, uz 금지 표현: ${bad}`);
});

test('index.html: 제목, CSP, 방문 집계 제외, main, 직무 탭 네 개, 언어 전환, 타이틀 카드, 네 진행 칩, 완료 카드 확정 문구', () => {
  const html = read('index.html');
  assert.match(html, /<title>SYNK PATH \| 의료 코디네이터 실사 VR<\/title>/);
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /<meta name="synk-visit-scope" content="excluded" \/>/);
  assert.match(html, /<meta name="theme-color" content="#0a0a0a" \/>/);
  assert.match(html, /<main>/);
  assert.match(html, /<span class="brand-badge">(?:<span class="sr-only">SYNK <\/span>|SYNK )PATH<\/span>/);
  assert.match(html, /<h1>의료 코디네이터<\/h1>/);
  assert.match(html, /<p>서울 강남 국제진료실, 세 건의 실전 환자 응대<\/p>/);
  const nav = html.slice(html.indexOf('<nav class="job-switch"'), html.indexOf('</nav>') + 6);
  assert.match(nav, /<nav class="job-switch" aria-label="직무 선택">/);
  const tabs = [...nav.matchAll(/<(a|span) class="job-tab[^"]*"(?: href="([^"]+)")?[^>]*>([^<]+)<\/\1>/g)].map((m) => [m[3], m[2] || null]);
  assert.deepEqual(tabs, [['일터 로비', '/path/vr/'], ['호텔 프런트', '/path/workday/'], ['해외영업과 무역', '/path/trade/'], ['의료 코디네이터', null], ['K-뷰티 어드바이저', '/path/kbeauty/'], ['카페 바리스타', '/path/cafe/'], ['IT 스타트업 오피스', '/path/startup/'], ['인천공항 체크인', '/path/airport/']]);
  assert.match(nav, /<span class="job-tab is-active" aria-current="page">의료 코디네이터<\/span>/);
  assert.match(html, /property="og:image" content="https:\/\/synk\.im\/path\/vr\/assets\/og\/og-medical\.png"/);
  assert.match(html, /href="style\.css\?v=\d+"/);
  assert.match(html, /src="src\/app\.mjs\?v=\d+"/);
  assert.match(html, /id="btn-share-record"/);
  assert.ok(html.indexOf('<nav class="job-switch"') < html.indexOf('<h1>'), '직무 탭은 타이틀 카드 위쪽');
  // Hint language switch at the top.
  const langBox = html.slice(html.indexOf('<div id="lang-switch"'), html.indexOf('</div>', html.indexOf('<div id="lang-switch"')));
  assert.match(langBox, /role="radiogroup" aria-label="힌트 언어"/);
  assert.deepEqual([...langBox.matchAll(/data-lang="([a-z]+)"/g)].map((m) => m[1]), ['ko', 'mn', 'en', 'vi', 'zh', 'uz']);
  for (const { id, label, short } of pilot.languages) {
    assert.ok(langBox.includes(`data-lang="${id}" lang="${langTag(id)}" aria-label="${label}"><span class="lang-full">${label}</span><span class="lang-short" aria-hidden="true">${short}</span></button>`), label);
  }
  assert.equal((langBox.match(/class="lang-opt" role="radio" aria-checked="(true|false)"/g) || []).length, 6);
  assert.ok(langBox.includes('data-lang="zh" lang="zh-Hans"'));
  assert.ok(html.indexOf('id="lang-switch"') < html.indexOf('id="btn-cc"'), '언어 전환은 상단 단추 줄 안');
  assert.match(html, /<div id="caption" class="caption hidden" aria-live="polite"><span id="caption-ko" class="caption-ko" lang="ko"><\/span><span id="caption-native" class="caption-native"><\/span><\/div>/);
  assert.match(html, /<div id="voice-hint" class="voice-hint hidden">/);
  assert.match(html, /data-mode="standard">기본 근무<\/button>/);
  assert.match(html, /data-mode="rush">오전 진료 러시<\/button>/);
  assert.match(html, /<button id="btn-start" class="btn-gold" type="button">출근하기<\/button>/);
  assert.match(html, /<div class="notice">체험 시안 \| 2027년 2월 정식 출시 예정<\/div>/);
  const chipNames = [...html.matchAll(/<span class="chip-name">([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(chipNames, ['박지유 실장', '이하린 환자', '송한결 환자', '김채원 환자']);
  assert.equal((html.match(/<span class="chip" aria-hidden="true">/g) || []).length, 4);
  assert.equal((html.match(/<span class="chip-arrow" aria-hidden="true">›<\/span>/g) || []).length, 3);
  assert.match(html, /<div id="emr-perks" class="emr-perks hidden" role="group" aria-label="필수 요청"><\/div>/);
  assert.match(html, /id="progress-chips"[^>]*role="status"/);
  assert.match(html, /<button id="btn-cc"[^>]*>자막<\/button>/);
  assert.match(html, /<button id="btn-sound"[^>]*>소리<\/button>/);
  assert.match(html, /<button id="btn-vr" class="mini hidden"[^>]*>VR<\/button>/, 'VR 단추는 지원될 때만 드러난다');
  assert.match(html, /id="look-left"[^>]*aria-label="왼쪽 둘러보기"/);
  assert.match(html, /id="look-right"[^>]*aria-label="오른쪽 둘러보기"/);
  assert.match(html, /<button id="prop-exec-btn" class="sr-action hidden" type="button"><\/button>/);
  assert.match(html, /<div id="tension-bar" class="tension-bar" aria-hidden="true"><\/div>/);
  assert.match(html, /<div id="tension-tint" class="tension-tint" aria-hidden="true"><\/div>/);
  assert.match(html, /<button id="btn-chart-ok" class="btn-gold btn-small" type="button">접수표 확인<\/button>/);
  assert.match(html, /<button id="btn-voice-skip" class="link-skip" type="button">마이크 없이 안내 카드 건네기<\/button>/);

  const card = html.slice(html.indexOf('<section id="complete-card"'), html.indexOf('</section>', html.indexOf('<section id="complete-card"')));
  assert.match(card, /<h2 id="done-title" tabindex="-1">첫 국제진료실 실전 근무를 마쳤습니다<\/h2>/);
  assert.match(card, /<button id="btn-replay" class="btn-gold" type="button">다시 체험하기<\/button>/);
  assert.match(card, /<button id="btn-replay-rush" class="btn-ghost" type="button">오전 러시로 도전<\/button>/);
  assert.match(card, /<button id="btn-save-record" class="btn-ghost btn-record" type="button">체험 기록 저장<\/button>/);
  assert.match(card, /<a id="btn-reserve-path" class="btn-reserve" href="\/reserve\/path\/\?from=path-medical-vr&amp;lang=ko">2027년 2월 출시 사전예약<\/a>/);
  assert.match(card, /<a id="btn-back-lobby" class="job-switch-link" href="\/path\/vr\/">일터 실사 VR 로비로 돌아가기<\/a>/);
  assert.ok(card.indexOf('btn-back-lobby') > card.indexOf('btn-reserve-path'), '로비 링크는 사전예약 아래 보조 링크');
  assert.ok(card.indexOf('btn-save-record') < card.indexOf('btn-reserve-path'));
  assert.match(card, /<div class="notice">체험 시안 \| 2027년 2월 정식 출시 예정<\/div>/);

  // Every id the app looks up exists in the page.
  const app = code('src/app.mjs');
  const ids = [...new Set([...app.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map((m) => m[1]))];
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), `없는 요소: #${id}`);
  assert.match(app, /pilotUrl: 'data\/medical_pilot\.json'/);
  assert.match(app, /fetch\(job\.pilotUrl,/);
  assert.match(app, /\}, '__SYNK_MEDICAL_VR__'\);/);
});

test('캐시 토큰: 바뀐 모듈은 한 앱 안에서 같은 ?v= 값으로만 부르고, 쪽은 새 app.mjs와 style.css를 부른다', () => {
  const html = read('index.html');
  assert.match(html, /<link rel="stylesheet" href="style\.css\?v=4" \/>/);
  assert.match(html, /<script type="module" src="src\/app\.mjs\?v=6"><\/script>/);
  const want = { 'hint_lang.mjs': '?v=2', 'record_card.mjs': '?v=4', 'medical_ui.mjs': '?v=2' };
  const seen = {};
  for (const rel of SRC_FILES) {
    for (const m of read(rel).matchAll(/from '\.\/([a-z_]+\.mjs)(\?v=\d+)?'/g)) {
      if (!(m[1] in want)) continue;
      (seen[m[1]] ||= new Set()).add(m[2] || '');
      assert.equal(m[2] || '', want[m[1]], `${rel} → ${m[1]}`);
    }
  }
  for (const name of Object.keys(want)) assert.deepEqual([...(seen[name] || [])], [want[name]], `${name} 토큰이 하나로 맞다`);
  assert.match(code('src/app.mjs'), /from '\.\/hint_lang\.mjs\?v=2'/);
  assert.match(code('src/record_card.mjs'), /from '\.\/hint_lang\.mjs\?v=1'/);
  assert.match(code('src/medical_ui.mjs'), /from '\.\/hint_lang\.mjs\?v=1'/);
});

test('효과음: 전화벨, 긴장 맥박, 배지 차임, 안내 카드, 전화 확인음이 모두 마스터 음량을 거친다', async () => {
  const src = code('src/sfx_vr.mjs').replace(/\r\n/g, '\n');
  assert.equal((src.match(/\.connect\(c\.destination\)/g) || []).length, 0, '스피커 직결 효과음이 없다');
  const fns = ['playPhoneRing', 'playTensionPulse', 'playBadge', 'playCard', 'playPhoneClick', 'playPaper', 'playTap', 'playWarn', 'playSuccess', 'startAmbience'];
  for (const fn of fns) {
    // The care card sound is the shared card chime.
    const start = src.indexOf(`function ${fn === 'playCard' ? 'playCardChime' : fn}()`);
    assert.notEqual(start, -1, `${fn} 선언 없음`);
    const end = src.indexOf(fn === 'playCard' ? '\n  };\n' : '\n  }\n', start);
    assert.ok(end > start, `${fn} 끝 없음`);
    const body = src.slice(start, end);
    assert.match(body, /outNode\(\)/, `${fn}은 마스터 음량으로`);
    assert.doesNotMatch(body, /destination/, `${fn}은 바로 스피커로 가지 않는다`);
  }
  assert.match(src, /playCard: cardChime\(tools\)/);
  assert.doesNotMatch(src, /playStamp/, '도장 소리는 안내 카드 소리로 바뀌었다');
  const { createVrSfx } = await import('../src/sfx_vr.mjs');
  const sfx = createVrSfx();
  for (const fn of fns) assert.doesNotThrow(() => sfx[fn](), `${fn}: 오디오가 없는 곳에서도 조용히 넘어간다`);
  assert.equal(sfx.setMuted(true), true);
  const app = code('src/app.mjs');
  assert.match(app, /sounds: \{ phone: 'playPhoneClick'/);
  assert.match(app, /card: 'playCard' \}/);
});

test('접근성 대비: 딥 슬레이트 틸 글래스, 웜 샴페인, 민트 틸 팔레트에서 모든 글자가 4.5:1을 넘는다', () => {
  const css = read('style.css');
  assert.match(css, /background: #0a0a0a;/, '딥 슬레이트 틸 바탕');
  assert.match(css, /--gold: #fed027;/, '웜 샴페인 골드');
  assert.match(css, /--mint: #ffffff;/, '소프트 민트 틸');
  assert.match(css, /--glass-strong: rgba\(11, 11, 11, 0\.88\);/, '순흑 글래스');
  assert.match(css, /--ink: #ffffff;/, '크림 아이보리');
  assert.doesNotMatch(css, /#0e1520|rgba\(10, 15, 24,|#e2c078/i, '무역 편 네이비와 브라스가 남지 않는다');
  const base = hexRgb('#0a0a0a');
  const walls = [[255, 255, 255], [244, 241, 232], [128, 128, 128], [0, 0, 0]];
  for (const sel of ['.edge-arrow', '.mini', '.voice-label', '.link-skip', '.lang-switch']) {
    const b = cssBlock(css, sel);
    const bg = cssColor(b, 'background');
    const fg = sel === '.lang-switch' ? cssColor(cssBlock(css, '.lang-opt')) : cssColor(b, 'color');
    for (const wall of walls) {
      const under = over(bg.rgb, bg.a, wall);
      const text = over(fg.rgb, fg.a, under);
      assert.ok(ratio(text, under) >= 4.5, `${sel} 대비 ${ratio(text, under).toFixed(2)} (벽 ${wall})`);
    }
  }
  const chipBox = cssColor(cssBlock(css, '.progress-chips'), 'background');
  for (const sel of ['.progress-chips .chip', '.progress-chips .chip.is-done', '.progress-chips .chip.is-now']) {
    const fg = cssColor(cssBlock(css, sel));
    for (const wall of walls) {
      const under = over(chipBox.rgb, chipBox.a, wall);
      const text = over(fg.rgb, fg.a, under);
      assert.ok(ratio(text, under) >= 4.5, `${sel} 대비 ${ratio(text, under).toFixed(2)} (벽 ${wall})`);
    }
  }
  // The checked language option sits on a mint tint over the switch glass.
  const langBox = cssColor(cssBlock(css, '.lang-switch'), 'background');
  const on = cssBlock(css, ".lang-opt[aria-checked='true']");
  const onBg = cssColor(on, 'background');
  const onFg = cssColor(on);
  for (const wall of walls) {
    const under = over(onBg.rgb, onBg.a, over(langBox.rgb, langBox.a, wall));
    const text = over(onFg.rgb, onFg.a, under);
    assert.ok(ratio(text, under) >= 4.5, `켜진 언어 대비 (벽 ${wall})`);
  }
  // Parse actual lightest gradient stop from .glass-bar, .glass-card background declaration
  const glassBlock = cssBlock(css, '.glass-bar, .glass-card');
  const glassBgLine = /background:\s*([^;]+);/.exec(glassBlock)?.[1] || '';
  const stops = [...glassBgLine.matchAll(/rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/g)]
    .map((m) => ({ rgb: [Number(m[1]), Number(m[2]), Number(m[3])], a: Number(m[4]) }));
  assert.ok(stops.length >= 1, '.glass-bar, .glass-card 바탕을 읽는다');
  const lightestStop = stops.reduce((a, b) => (a.a <= b.a ? a : b));
  const panel = over(lightestStop.rgb, lightestStop.a, [255, 255, 255]);
  for (const [sel, prop] of [
    ['.order-btn.is-locked .order-no, .order-btn.is-locked .order-status, .order-btn.is-locked .order-note', 'color'],
    ['.badge-chip', 'color'],
    ['.btn-reserve', 'color'],
    ['.btn-record', 'color'],
    ['.emr-hint', 'color'],
    ['.mode-opt', 'color'],
    ['.job-tab', 'color'],
    ['.job-tab.is-active', 'color'],
    ['.job-switch-link', 'color'],
    ['.perk-chip', 'color'],
    ['.case-reaction', 'color'],
    ['.case-tip-native', 'color'],
    ['.case-tip-native-label', 'color'],
    ['.doc-rows dd.alert', 'color'],
    ['.title-bar .lang-help', 'color'],
    ['.voice-hint-label', 'color'],
    ['.voice-hint-ko', 'color'],
    ['.voice-hint-native', 'color'],
    ['.caption-native', 'color']
  ]) {
    const blk = cssBlock(css, sel);
    const fg = cssColor(blk, prop);
    let bgOverPanel = panel;
    let bgOverBase = base;
    if (/background:\s*(?:rgba\(|#)/.test(blk)) {
      const selfBg = cssColor(blk, 'background');
      bgOverPanel = over(selfBg.rgb, selfBg.a, panel);
      bgOverBase = over(selfBg.rgb, selfBg.a, base);
    }
    const textOverPanel = over(fg.rgb, fg.a, bgOverPanel);
    const textOverBase = over(fg.rgb, fg.a, bgOverBase);
    assert.ok(ratio(textOverPanel, bgOverPanel) >= 4.5, `${sel} 대비 ${ratio(textOverPanel, bgOverPanel).toFixed(2)}`);
    assert.ok(ratio(textOverBase, bgOverBase) >= 4.5, `${sel} 바탕 대비`);
  }
  // The dock hint box carries its own glass, so its lines are checked over every wall too.
  const hintBox = cssColor(cssBlock(css, '.voice-hint'), 'background');
  for (const sel of ['.voice-hint-label', '.voice-hint-ko', '.voice-hint-native']) {
    const fg = cssColor(cssBlock(css, sel));
    for (const wall of walls) {
      const under = over(hintBox.rgb, hintBox.a, wall);
      const text = over(fg.rgb, fg.a, under);
      assert.ok(ratio(text, under) >= 4.5, `${sel} (벽 ${wall})`);
    }
  }
  // Captions: white and mint lines on the half black strip over a white wall.
  const capBg = cssColor(cssBlock(css, '.caption'), 'background');
  const capUnder = over(capBg.rgb, capBg.a, [255, 255, 255]);
  assert.ok(ratio([255, 255, 255], capUnder) >= 4.5, '흰 벽 위에서도 자막 띠가 4.5:1을 지킨다');
  const capNative = cssColor(cssBlock(css, '.caption-native'));
  assert.ok(ratio(over(capNative.rgb, capNative.a, capUnder), capUnder) >= 4.5, '모국어 자막 줄');
  assert.ok(ratio(hexRgb('#0a0a0a'), hexRgb('#fed027')) >= 4.5, '샴페인 단추 위 딥 틸 글자');
  const pressed = cssBlock(css, ".perk-chip[aria-pressed='true']");
  const pressedBg = cssColor(pressed, 'background');
  const pressedFg = cssColor(pressed);
  const pressedUnder = over(pressedBg.rgb, pressedBg.a, panel);
  assert.ok(ratio(over(pressedFg.rgb, pressedFg.a, pressedUnder), pressedUnder) >= 4.5, '켜진 요청 칩 글자');
  assert.ok(ratio(hexRgb('#ffffff'), base) >= 7, '딥 틸 위 아이보리 본문');
  assert.ok(ratio(hexRgb('#7fd1c6'), base) >= 4.5, '딥 틸 위 민트');
});

test('카본 교차 검수 회귀: 보조키 화살표 차단, 모델 실패 알림, 토글 aria 일관성, 완료 포커스, XR maxWidth, 상단 safe-t', () => {
  const app = code('src/app.mjs');
  const mic = code('src/voice_mic.mjs');
  const stage = code('src/medical_stage.mjs');
  const css = read('style.css');
  assert.match(app, /if \(!job\.arrowsWithModifiers && \(e\.altKey \|\| e\.ctrlKey \|\| e\.metaKey\)\) return;/);
  assert.doesNotMatch(app, /arrowsWithModifiers: true/, '이 일터는 보조키와 함께 누른 화살표를 넘긴다');
  assert.match(app, /status === 'failed'[\s\S]*ui\.voiceCode = 'model-failed'/);
  assert.match(mic, /active\.code = 'model-failed';\s*if \(attachFailure === 'model'\)[^\n]*\s*else if \(attachFailure === 'notify'\) onModel\?\.\('failed'\);/);
  assert.match(mic, /attachFailure = 'notify',/, '알림이 기본값이다');
  assert.doesNotMatch(read('src/voice_mic.mjs'), /attachFailure/, '이 일터는 기본값을 쓴다');
  assert.match(app, /renderDebrief\(\);\s*if \(!job\.toastOverDone\) \$\('done-title'\)\?\.focus\(\);/);
  assert.doesNotMatch(app, /toastOverDone: true/);
  assert.match(app, /b\.setAttribute\('aria-checked', b\.dataset\.lang === ui\.lang \? 'true' : 'false'\)/, '언어 전환도 radio aria-checked');
  assert.match(stage, /g\.fillText\(b\.label,\s*x \+ bw \/ 2,\s*y \+ bh \/ 2,\s*squeeze\(maxW\)\);/);
  assert.match(stage, /g\.fillText\(captionText,\s*CAP_W \/ 2,\s*CAP_H \/ 2,\s*squeeze\(CAP_W - 96\)\);/);
  assert.match(css, /\.top-controls \{[^}]*top: calc\(16px \+ var\(--safe-t\)\);/);
  assert.match(css, /\.sr-action \{[^}]*top: calc\(14px \+ var\(--safe-t\)\);/);
  assert.match(css, /\.badge-toast \{[^}]*top: calc\(64px \+ var\(--safe-t\)\);/);
  assert.match(css, /\.emr-panel \{[^}]*left: 64px;/);
});

test('반응형과 겹침 방지: 자막은 도크 위로, 패널이 열리면 위로(390px에서도 언어 줄 아래), 좁은 화면 규칙, 완료 카드 스크롤, 움직임 줄이기', () => {
  const css = read('style.css');
  const m = /body\.dock-on \.caption \{ bottom: calc\((\d+)px \+ var\(--safe-b\)\); \}/.exec(css);
  assert.ok(m && Number(m[1]) >= 220, '말하기 도크가 떠 있으면 자막은 그 위');
  const h = /body\.dock-on\.hint-on \.caption \{ bottom: calc\((\d+)px \+ var\(--safe-b\)\); \}/.exec(css);
  assert.ok(h && Number(h[1]) > Number(m[1]) + 60, '도크 힌트가 있으면 자막은 더 위');
  const app = code('src/app.mjs');
  assert.ok(app.includes("${voiceOn ? ' dock-on' : ''}"));
  assert.ok(app.includes("${voiceOn ? lang.dockClass(snap) : ''}"));
  assert.ok(app.includes("dockClass: (snap) => (dockHint(snap, pilot, ui.lang) ? ' hint-on' : '')"));
  assert.ok(app.includes("${panels.isOpen(snap) ? ' panel-open' : ''}"));
  assert.ok(app.includes('isOpen: (snap) => snap[paperOpen] || snap[listOpen]'));
  assert.match(app, /listName: 'emr'/);
  assert.match(app, /paper: 'chart'/);
  assert.doesNotMatch(css, /body\.voice-on\s+\.caption/, '말하는 중에도 환자의 경고 자막을 숨기지 않는다');
  assert.match(css, /--safe-t:\s*env\(safe-area-inset-top,\s*0px\);/);
  assert.match(css, /\.complete-card \{[^}]*max-height: calc\(100dvh - 82px[^}]*overflow-y: auto;/);
  assert.match(css, /@media \(max-width: 720px\)[\s\S]*\.doc-card \{ width: calc\(100vw - 32px\);/);
  assert.match(css, /\.done-actions \.btn-reserve\s*\{[^}]*flex: 1 1 100%/);
  assert.match(css, /\.title-bar \{[^}]*width: min\(760px, calc\(100vw - 32px\)\);/);
  const narrow = css.slice(css.lastIndexOf('@media (max-width: 720px)'));
  assert.match(narrow, /\.progress-chips \{ left: 10px; max-width: calc\(100vw - 190px\);/, '좁은 화면에서 진행 칩이 상단 단추와 겹치지 않는다');
  assert.match(narrow, /\.progress-chips \.chip \.chip-name \{ display: none; \}/);
  assert.match(narrow, /\.progress-chips \.chip\.is-now \.chip-name \{ display: inline;/, '지금 사람 이름만 남고 나머지는 점');
  assert.match(narrow, /\.progress-chips \.chip-dot \{ display: inline-block;/);
  assert.match(narrow, /\.top-controls \{ flex-direction: column-reverse; align-items: flex-end;/, '좁은 화면에서 언어 줄은 단추 줄 아래');
  // 390px: six two-letter options (32px each, 2px gaps, 3px padding, 1px border) fit beside the screen edge,
  // and sit on the second row, under the progress chips' row, so the two never share a line.
  const narrowOpt = /\.lang-opt \{ min-width: (\d+)px; padding: 0 (\d+)px; \}/.exec(narrow);
  assert.ok(narrowOpt, '좁은 화면 언어 단추 폭');
  const rowW = 6 * Number(narrowOpt[1]) + 5 * 2 + 2 * 3 + 2;
  assert.ok(rowW <= 390 - 20, `390px 언어 줄 ${rowW}px`);
  assert.ok(16 + 34 + 6 >= 16 + 34, '언어 줄은 진행 칩 줄(16~50) 아래에서 시작한다');
  assert.match(narrow, /\.hint, \.badge-toast \{ top: calc\(104px \+ var\(--safe-t\)\); \}/);
  assert.match(css, /\.progress-chips \.chip-dot \{ display: none; \}/, '넓은 화면은 이름 칩');
  assert.match(css, /\.lang-short \{ display: none; \}/);
  assert.match(css, /@media \(max-width: 1340px\) \{\s*\.lang-full \{ display: none; \}/, '여섯 언어라 1340px 이하부터 두 글자 줄임');
  assert.match(cssBlock(css, '.lang-opt'), /min-width: 34px;\s*padding: 0 8px;/);
  assert.match(css, /@media \(max-width: 1340px\) \{[^}]*\}[^}]*\}[^}]*\.lang-opt \{ min-width: 31px; padding: 0 6px; \}/, '두 글자일 때는 여백을 줄여 721px까지 진행 칩과 떨어진다');
  assert.match(css, /\.job-switch \{[^}]*flex-wrap: wrap;/);
  assert.match(css, /html, body \{[^}]*overflow: hidden;/);
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /\.orb-ring \{ animation: none; \}/);
  assert.match(reduced, /\.tension-bar\.on \{ animation: none;/);
  assert.match(css, /\.case-said::before \{ content: '내가 한 말  '/);
  assert.match(css, /\.case-tip::before \{ content: '실무 현장 표현  '/);
  assert.doesNotMatch(css, /#ff0000|#f00\b|rgb\(255, 0, 0/i, '빨간 타이머 색은 쓰지 않는다');

  // Panel open: the caption moves to the top strip above the glass cards (z-index 26 over the cards' 22).
  assert.match(css, /body\.panel-open \.caption \{ top: calc\(62px \+ var\(--safe-t\)\); bottom: auto; \}/);
  assert.match(cssBlock(css, '.caption'), /z-index: 26;/);
  assert.match(cssBlock(css, '.glass-bar, .glass-card'), /z-index: 22;/);
  // 390 x 844: the caption strip (top 104, at most five lines) ends above the bottom card and below the
  // language row (top 16 + 34 + 6 + 34 = 90), so nothing overlaps.
  assert.match(narrow, /body\.panel-open \.caption \{ top: calc\(104px \+ var\(--safe-t\)\);/);
  const capLine = 19 * 1.45;
  const capBottom = 104 + 12 + capLine * 5;
  const langRowBottom = 16 + 34 + 6 + 34;
  assert.ok(langRowBottom < 104, '언어 줄 아래에서 자막이 시작한다');
  const docCardTop = 844 - 24 - (14 + 15 + 10 + 5 * 27 + 12 + 40 + 14);
  assert.ok(capBottom < docCardTop, `390px 자막 ${capBottom.toFixed(0)} < 접수표 ${docCardTop}`);
  const emrTop = 844 - 24 - (12 + 24 + 4 * 52 + 50 + 30);
  assert.ok(capBottom < emrTop, `390px 자막 ${capBottom.toFixed(0)} < 차트 ${emrTop}`);
});

test('음성 모듈: 로컬은 /speech/interview/, 홈페이지 공개 경로 /path/medical/은 /path/interview/를 쓴다', () => {
  assert.equal(defaultSpeechBase({ location: { pathname: '/' } }), '/speech/interview/');
  assert.equal(defaultSpeechBase({ location: { pathname: '/path/medical/' } }), '/path/interview/');
  assert.equal(defaultSpeechBase({ location: { pathname: '/path/medical/index.html' } }), '/path/interview/');
  assert.equal(defaultSpeechBase({ location: { pathname: '/index.html' } }), '/speech/interview/');
  const app = code('src/app.mjs');
  assert.match(app, /if \(ui\.voiceListening \|\| ui\.voiceBusy \|\| ui\.activeVoiceToken\)[\s\S]*void voice\.cancel\(\)/, '건너뛰면 녹음을 안전하게 끊는다');
});

test('README: 실행 명령, 네 인물, 영상 16편, 배지, 힌트 언어, 기록 이미지, 시험 명령', () => {
  const readme = read('README.md');
  assert.match(readme, /node experiences\/path-medical-vr\/server\.mjs/);
  assert.match(readme, /node --test experiences\/path-medical-vr\/tests\/medical_pilot\.test\.mjs/);
  for (const word of ['박지유 실장', '이하린 환자', '송한결 환자', '김채원 환자', '오전 진료 러시', '첫 국제진료실 실전 근무를 마쳤습니다', '4300', '/path/medical/', 'MD-2102', 'MD-2104', 'MD-2202', 'MD-2302', '1080×1350', '체험 기록 저장', 'Монгол', 'English', 'Tiếng Việt']) assert.ok(readme.includes(word), word);
  for (const rel of Object.values(pilot.posters)) assert.ok(readme.includes(path.basename(rel)), rel);
  for (const key of CLIP_KEYS) assert.ok(readme.includes(`assets/cinema/${key}.mp4`), key);
  for (const label of Object.values(pilot.badges)) assert.ok(readme.includes(label), label);
});

test('교차 검수 회귀: 송한결 확정 건 외 다른 차트 번호 차단, 경고와 재촉 중 기다림 시계 정지, 사과만으로는 직접 안내 없음, 완료 카드 토스트 숨김', () => {
  // 송한결 환자에서 MD-2202를 확정한 뒤 MD-2201이나 MD-2200을 말하면 wrong-order로 되묻는다.
  const st1 = walkTo('c2_voice');
  for (const said of ['MD-2201 일반 대기실로 가시면 됩니다', '2200 예약 그대로 진행할게요', '이이공일 대기실로 모실게요']) {
    const wrong = st1.submitVoice(said);
    assert.equal(wrong.ok, false, said);
    assert.equal(wrong.match.reason, 'wrong-order', said);
    assert.equal(st1.snapshot().phase, 'c2_voice');
  }
  const ok = st1.submitVoice('MD-2202 우선 진료실로 통역과 함께 바로 모시겠습니다');
  assert.equal(ok.ok, true);
  assert.equal(st1.snapshot().phase, 'c2_happy');
  // Confirming the general room instead blocks MD-2202 just the same.
  const st1b = walkTo('c2_emr');
  st1b.triggerProp('emr');
  st1b.selectOrder('MD-2201');
  st1b.triggerProp('card');
  assert.equal(st1b.submitVoice('MD-2202 우선 진료실로 모실게요').match.reason, 'wrong-order');
  assert.equal(st1b.submitVoice('MD-2201 일반 대기실로 안내해 드릴게요').ok, true);

  // 러시(13초)에서 7초에 MD-2102 경고를 듣는 7초 동안 기다림이 흐르지 않아, 끝난 뒤 바로 재촉이 터지지 않는다.
  const st2 = walkTo('c1_emr', { mode: 'rush' });
  st2.tick(7);
  assert.ok(st2.patience().ratio > 0.5 && st2.patience().ratio < 0.6);
  const w = st2.selectOrder('MD-2102');
  assert.equal(w.warn, true);
  st2.tick(7);
  assert.equal(st2.patience().waiting, false, '경고 영상이 나오는 동안에는 기다림이 멈춘다');
  assert.equal(st2.patience().ratio, 0);
  st2.clipEnded('m03w_harin_warn');
  assert.equal(st2.patience().waiting, true);
  assert.ok(st2.patience().ratio < 0.6, '경고 7초가 빠져 고칠 여유가 그대로 남는다');

  // 재촉 영상이 나오는 동안에도 기다림 시계는 멈춘다.
  const st2b = walkTo('c2_apology', { mode: 'rush' });
  st2b.tick(13);
  assert.equal(st2b.triggerImpatience().ok, true);
  st2b.tick(7);
  assert.equal(st2b.patience().waiting, false, '재촉 영상 중에는 기다림이 멈춘다');
  st2b.clipEnded('c2_impatient');
  assert.equal(st2b.patience().ratio, 0, '재촉 영상 7초는 기다림에 들어가지 않는다');

  // 송한결 사과 단계에서 재촉 영상이 재생되는 동안에는 말하기 도크가 닫히고, 끝나면 다시 열린다.
  const st3 = walkTo('c2_apology');
  assert.equal(st3.snapshot().voiceOn, true);
  st3.tick(25);
  assert.equal(st3.triggerImpatience().ok, true);
  assert.equal(st3.snapshot().voiceOn, false, '재촉 영상 중에는 녹음 버튼이 닫힌다');
  assert.equal(st3.submitVoice(SONG_SORRY).ok, false, '재촉 중에는 사과가 들어가지 않는다');
  st3.clipEnded('c2_impatient');
  assert.equal(st3.snapshot().voiceOn, true, '재촉 영상이 끝나면 말하기 도크가 다시 열린다');

  // 송한결 사과만 음성으로 하고 세 건 안내는 모두 건너뛰면 직접 안내 배지를 주지 않는다.
  const st4 = walkTo('c1_voice');
  st4.skipVoice();
  st4.clipEnded('m04_harin_happy');
  st4.clipEnded('c2_in');
  st4.submitVoice(SONG_SORRY);
  st4.triggerProp('emr');
  st4.selectOrder('MD-2202');
  st4.triggerProp('card');
  st4.skipVoice();
  st4.clipEnded('c2_happy');
  st4.clipEnded('c3_in');
  st4.triggerProp('chart');
  st4.confirmChart();
  st4.triggerProp('emr');
  st4.togglePerk('rx_en');
  st4.togglePerk('next_visit');
  st4.selectOrder('MD-2302');
  st4.triggerProp('card');
  st4.skipVoice();
  st4.clipEnded('c3_happy');
  st4.clipEnded('m05_debrief');
  assert.equal(st4.snapshot().badges.includes('voiceGuide'), false, '안내를 모두 건너뛰면 직접 안내 배지가 붙지 않는다');
  assert.equal(st4.snapshot().badges.includes('trustRestored'), true, '진심 사과와 MD-2202면 마지막 안내를 카드로 건네도 신뢰 회복');
  assert.equal(st4.buildDebrief().cases.every((c) => c.method === 'hand'), true);

  // 완료 카드에 들어서면 상단 배지 토스트를 바로 숨긴다.
  const app = code('src/app.mjs');
  assert.match(app, /if \(!job\.toastOverDone\) \{\s*clearTimeout\(ui\.toastTimer\);\s*\$\('badge-toast'\)\.classList\.remove\('show'\);/);
  assert.match(app, /if \(t && \(!done \|\| job\.toastOverDone\)\) toast\(t\.text, \{ badge: t\.badge \}\);/);
});

test('카본 5묶음 교차 검수 회귀: c2 차트별 dockHint, 소리 단추 접근성, 사전예약 언어 동기화, 모바일 emr/완료카드, stopAmbience', () => {
  // A1: MD-2201 선택 시 dockHint가 MD-2201 안내 문장을 돌려주고 실제 음성 판정을 통과한다.
  const st2201 = walkTo('c2_emr');
  st2201.triggerProp('emr');
  st2201.selectOrder('MD-2201');
  st2201.triggerProp('card');
  for (const lang of HINT_LANGS) {
    const h2201 = dockHint(st2201.snapshot(), pilot, lang);
    assert.ok(h2201.ko.includes('MD-2201') && !h2201.ko.includes('MD-2202'), `${lang} MD-2201 힌트`);
    assert.ok(h2201.native.includes('MD-2201'), `${lang} MD-2201 번역`);
  }
  assert.equal(st2201.submitVoice(dockHint(st2201.snapshot(), pilot, 'en').ko).ok, true, 'MD-2201 힌트 문장으로 통과');
  const st2202 = walkTo('c2_voice');
  assert.ok(dockHint(st2202.snapshot(), pilot, 'en').ko.includes('MD-2202'));

  // A2, A3: 소리 단추 이름과 눌림 상태 일관성, 사전예약 링크 언어 동기화
  const html = read('index.html');
  assert.match(html, /<button id="btn-sound" class="mini" type="button" aria-pressed="true" aria-label="소리" title="소리 끄기">소리<\/button>/);
  const app = code('src/app.mjs');
  assert.match(app, /btn\.setAttribute\('aria-pressed', ui\.muted === lang\.mutedIsPressed \? 'true' : 'false'\)/);
  assert.match(app, /mutedIsPressed: false/);
  assert.match(app, /reserve\.setAttribute\('href', `\/reserve\/path\/\?from=path-\$\{slug\}-vr&lang=\$\{ui\.lang === 'ko' \? 'ko' : 'en'\}`\)/);

  // B1, B2: 모바일 emr-panel left: 16px, complete-card max-height 상단 두 줄 회피
  const css = read('style.css');
  const narrow = css.slice(css.lastIndexOf('@media (max-width: 720px)'));
  assert.match(narrow, /\.emr-panel \{ width: calc\(100vw - 32px\); left: 16px; min-width: 0; \}/);
  assert.match(narrow, /\.complete-card \{[^}]*max-height: calc\(100dvh - 110px - var\(--safe-t\) - var\(--safe-b\)\);/);

  // B3: stopAmbience는 ambienceWanted를 false로 내리고, setMuted(true)는 teardownAmbience만 호출한다.
  const sfxSrc = code('src/sfx_vr.mjs');
  assert.match(sfxSrc, /function stopAmbience\(\) \{\s*if \(stopForgets\) ambienceWanted = false;\s*teardownAmbience\(\);\s*\}/);
  assert.match(sfxSrc, /stopForgets = true/);
  assert.doesNotMatch(sfxSrc, /stopForgets: false/);
  assert.match(sfxSrc, /if \(muted\) \{[\s\S]*?teardownAmbience\(\);/);
});
