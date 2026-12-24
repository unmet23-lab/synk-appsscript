import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { readCode } from '../../path-vr-shared/node/read_code.mjs';
import {
  CASE_ORDER,
  createTradeState,
  matchApologySpeech,
  matchVoiceApproval,
  orderReadings,
  orderId,
  PHASES,
  PHASE_INFO,
  PHONE_HINT_RATIO
} from '../src/trade_state.mjs';
import {
  VOICE_STATUS,
  PROP_ACTIONS,
  RUSH_PHONE_AT,
  CHIPS,
  captionText,
  caseToast,
  currentPropAction,
  debriefView,
  erpTitle,
  hintText,
  progressChips,
  shortcutProp,
  shouldRingRushPhone,
  shouldTriggerImpatience,
  tensionLevel,
  voiceStatusText,
  xrPanelSpec
} from '../src/trade_ui.mjs';
import { createTradeServer, parseRange, resolveRequestPath } from '../server.mjs';
import { defaultSpeechBase } from '../src/voice_mic.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
// The same file together with the shared engine modules it runs on.
const code = (rel) => readCode(path.join(ROOT, rel));
const pilot = JSON.parse(read('data/trade_pilot.json'));
const kase = pilot.cases[0];
const ian = pilot.cases[1];
const yuna = pilot.cases[2];
const voiceOpts = { keywords: kase.voice.keywords, minHangul: kase.voice.minHangul, target: kase.voice.target, wrongOrders: kase.voice.wrongOrders };

// Every quoted literal ('', "", or a template string that may span lines).
function allLiterals(src) {
  const re = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
  return src.match(re) || [];
}

// The device voice words are assembled so this test file never contains them.
const DEVICE_VOICE = new RegExp(['speech', 'Synthesis'].join('') + '|' + ['Speech', 'Synthesis', 'Utterance'].join(''), 'i');
const SRC_FILES = ['src/app.mjs', 'src/trade_ui.mjs', 'src/trade_stage.mjs', 'src/trade_state.mjs', 'src/voice_mic.mjs', 'src/sfx_vr.mjs'];
const CLIP_KEYS = [
  't01_orient', 't02_handover',
  't03_minjae_in', 't03b_minjae_listen', 'c1_impatient', 't03w_minjae_warn', 't04_minjae_happy',
  'c2_in', 'c2_listen', 'c2_impatient', 'c2_happy', 'c2_cold',
  'c3_in', 'c3_listen', 'c3_happy',
  't05_debrief'
];
const IAN_SORRY = '납품 누락으로 불편을 드려 정말 죄송합니다';
const IAN_PLAN = '당사 부담 항공 특송 EX-1302 건으로 48시간 안에 바로 보충해 드리겠습니다';
const YUNA_DONE = '정기 단가 EX-1402 조건에 원산지 증명서와 영문 포장 변경까지 확정했습니다';

/** A shift driver with a controllable clock. */
function shift({ mode = 'standard' } = {}) {
  let t = 1_000_000;
  const st = createTradeState(pilot, { now: () => t });
  st.tick = (sec) => { t += sec * 1000; };
  st.mode = mode;
  return st;
}

// The plain path: phone, Minjae's papers and EX-1204, Ian's apology and air express, Yuna's request
// and both terms, the team lead's closing words, closing card.
const ROUTE = {
  orient_speak: (st) => st.start(st.mode),
  orient_phone: (st) => st.clipEnded('t01_orient'),
  orient_handover: (st) => st.triggerProp('phone'),
  c1_speak: (st) => st.clipEnded('t02_handover'),
  c1_docs: (st) => st.clipEnded('t03_minjae_in'),
  c1_erp: (st) => { st.triggerProp('docs'); st.confirmDocs(); st.triggerProp('erp'); },
  c1_stamp: (st) => st.selectOrder('EX-1204'),
  c1_voice: (st) => st.triggerProp('stamp'),
  c1_happy: (st) => st.submitVoice('EX-1204 건 수하인 철자와 수량 일치 확인했습니다. 승인 도장 찍어 드렸으니 바로 호치민 선적 진행해 주세요'),
  c2_speak: (st) => st.clipEnded('t04_minjae_happy'),
  c2_apology: (st) => st.clipEnded('c2_in'),
  c2_erp: (st) => st.submitVoice(IAN_SORRY),
  c2_stamp: (st) => { st.triggerProp('erp'); st.selectOrder('EX-1302'); },
  c2_voice: (st) => st.triggerProp('stamp'),
  c2_happy: (st) => st.submitVoice(IAN_PLAN),
  c3_speak: (st) => st.clipEnded('c2_happy'),
  c3_docs: (st) => st.clipEnded('c3_in'),
  c3_erp: (st) => { st.triggerProp('docs'); st.confirmDocs(); st.triggerProp('erp'); },
  c3_stamp: (st) => { st.togglePerk('fta'); st.togglePerk('packaging'); st.selectOrder('EX-1402'); },
  c3_voice: (st) => st.triggerProp('stamp'),
  c3_happy: (st) => st.submitVoice(YUNA_DONE),
  debrief_speak: (st) => st.clipEnded('c3_happy'),
  complete: (st) => st.clipEnded('t05_debrief')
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

test('자료: 공간, 인물 사진 네 장, 벽, 네 소품 좌표가 네온 확정값 그대로다', () => {
  assert.equal(pilot.schemaVersion, 2);
  assert.equal(pilot.id, 'trade-export-cinema-shift');
  assert.deepEqual(pilot.room, { width: 3.2, height: 1.8, depth: 3.2, center: [0, 1.42, 0] });
  assert.deepEqual(pilot.posters, {
    soyeon: 'assets/cinema/poster_soyeon.webp',
    minjae: 'assets/cinema/poster_minjae.webp',
    ian: 'assets/cinema/poster_ian.webp',
    yuna: 'assets/cinema/poster_yuna.webp'
  });
  assert.deepEqual(pilot.walls, {
    front: 'assets/cinema/poster_soyeon.webp',
    left: 'assets/cinema/wall_left.webp',
    right: 'assets/cinema/wall_right.webp',
    rear: 'assets/cinema/wall_rear.webp'
  });
  assert.deepEqual(pilot.props.erp, { u: 0.110, v: 0.585, w: 0.21, h: 0.42, label: '무역 ERP 모니터' });
  assert.deepEqual(pilot.props.docs, { u: 0.435, v: 0.895, w: 0.36, h: 0.14, label: '선적 서류' });
  assert.deepEqual(pilot.props.stamp, { u: 0.678, v: 0.855, w: 0.12, h: 0.15, label: '승인 도장' });
  assert.deepEqual(pilot.props.phone, { u: 0.870, v: 0.840, w: 0.16, h: 0.20, label: '사내 전화기' });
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
  for (const rel of Object.values(pilot.posters)) {
    const buf = fs.readFileSync(path.join(ROOT, rel));
    assert.equal(buf.subarray(0, 4).toString('latin1'), 'RIFF', rel);
    assert.equal(buf.subarray(8, 12).toString('latin1'), 'WEBP', rel);
  }
});

test('자료: 실사 클립 16편의 경로, 포스터, 길이, 반복, 소리, 자막 원문', () => {
  assert.deepEqual(Object.keys(pilot.clips), CLIP_KEYS);
  const expect = {
    t01_orient: ['soyeon', 7, false, false, '출근 첫날 환영해요. 책상 위 수출 서류랑 무역 ERP 먼저 확인해 보고, 오른쪽 전화기부터 한 번 눌러 볼까요?'],
    t02_handover: ['soyeon', 7, false, false, '좋아요. 마침 세 시 호치민 수출 건으로 강민재 대리가 오네요. 서류에 오타가 없는지 꼭 확인하고 승인해 주세요.'],
    t03_minjae_in: ['minjae', 7, false, false, '선배님, 큰일 났어요! 오늘 오후 세 시 호치민 수출 마감인데, 서류 확인하고 승인 도장 좀 빨리 찍어 주실 수 있을까요?'],
    t03b_minjae_listen: ['minjae', 4, true, true, ''],
    t03w_minjae_warn: ['minjae', 7, false, false, '어, 잠깐만요! 그 건은 회사 이름 철자가 틀린 건 아닌가요? 그대로 보내면 세관에서 묶여요. 다시 확인해 주세요!'],
    t04_minjae_happy: ['minjae', 7, false, false, '와, 오타까지 정확히 잡아 주셔서 살았습니다! 덕분에 마감 전에 베트남 수출 무사히 보냅니다. 정말 감사합니다!'],
    c1_impatient: ['minjae', 7, false, false, '죄송한데, 세 시 마감까지 얼마 안 남았어요! 서류 확인 조금만 서둘러 주실 수 있을까요?'],
    c2_in: ['ian', 7, false, false, '저기요, 지난번 베트남 납품 물량이 이백 개나 빠져서 왔잖아요! 이번 주문까지 밀리면 거래처 바로 바꿉니다!'],
    c2_listen: ['ian', 4, true, true, ''],
    c2_impatient: ['ian', 7, false, false, '지금 제 말 듣고 계신 건가요? 본사 일정이 급하니까 해결 방안부터 빨리 말씀해 주세요.'],
    c2_happy: ['ian', 7, false, false, '바로 사과하시고 항공 특송으로 책임져 주시니 신뢰가 갑니다. 이 조건이면 다음 분기 계약도 계속 함께 가죠!'],
    c2_cold: ['ian', 7, false, false, '일단 알겠습니다. 하지만 다음 납품 때 또 차질이 생기면 그때는 정말 어렵습니다.'],
    c3_in: ['yuna', 7, false, false, '안녕하세요, 유나입니다. 이번 정기 주문은 단가를 맞추고, 원산지 증명서와 영문 포장 변경까지 오늘 꼭 확정해 주세요.'],
    c3_listen: ['yuna', 4, true, true, ''],
    c3_happy: ['yuna', 7, false, false, '역시 이 팀은 정말 꼼꼼하네요. 원산지 증명서와 영문 포장까지 챙겨 주셔서 감사합니다. 오늘 바로 주문 넣을게요!'],
    t05_debrief: ['soyeon', 7, false, false, '첫 실전 근무 정말 잘해 주셨어요! 긴장되는 마감과 바이어 협상도 차분하게 풀어내는 게 진짜 해외영업의 시작입니다.']
  };
  assert.equal(Object.keys(expect).length, 16);
  for (const [key, [poster, seconds, loop, muted, caption]] of Object.entries(expect)) {
    const c = pilot.clips[key];
    assert.equal(c.src, `assets/cinema/${key}.mp4`);
    assert.equal(c.poster, poster, key);
    assert.equal(c.seconds, seconds, key);
    assert.equal(c.loop, loop, key);
    assert.equal(c.muted, muted, key);
    assert.equal(c.caption, caption, key);
  }
});

test('자료: 근무 모드, 강민재 대리 서류 카드, ERP 네 건, 음성, 배지 여섯 종, 완료 문구', () => {
  assert.deepEqual(pilot.modes.standard, { label: '기본 근무', patienceSec: 22, phone: false });
  assert.deepEqual(pilot.modes.rush, { label: '선적 마감 러시', patienceSec: 13, phone: true, phoneCases: ['c2', 'c3'] });
  assert.deepEqual(pilot.cases.map((c) => c.id), [...CASE_ORDER]);
  assert.equal(kase.id, 'c1');
  assert.deepEqual(kase.clips, { speak: 't03_minjae_in', listen: 't03b_minjae_listen', impatient: 'c1_impatient', warn: 't03w_minjae_warn', happy: 't04_minjae_happy' });
  assert.equal(kase.name, '강민재 대리');
  assert.equal(kase.nameLatin, 'KANG MINJAE');
  assert.equal(kase.poster, 'minjae');
  assert.equal(kase.situation, '오후 3시 호치민 선적 마감을 앞둔 서류 오류 대조');
  assert.equal(kase.docCard.tag, 'B/L DRAFT & INVOICE');
  assert.equal(kase.docCard.title, '선적 서류 원본');
  assert.equal(kase.docCard.confirm, '서류 확인');
  assert.deepEqual(kase.docCard.rows, [
    ['문서 번호', 'INV-2612-04'],
    ['수하인', 'MINH RETAIL CO., LTD.'],
    ['목적항 및 조건', '호치민 (VNSGN), FOB 부산'],
    ['품목 및 수량', '스테인리스 텀블러 1,000개'],
    ['선적 마감', '오늘 오후 3시']
  ]);
  assert.deepEqual(kase.orders, [
    { no: 'EX-1201', status: '선적 완료', note: '지난주 출항', selectable: false, reason: '지난주 출항이 끝난 선적 건이에요' },
    { no: 'EX-1202', status: '수하인 오타', note: 'MINH RETAL 표기', selectable: true, warn: true, reason: '수하인 철자가 MINH RETAL로 잘못 적혀 있어요' },
    { no: 'EX-1203', status: '수량 불일치', note: 'C/I 1,200 vs P/L 1,000', selectable: false, reason: '인보이스와 포장 명세서 수량이 달라 승인할 수 없어요' },
    { no: 'EX-1204', status: '서류 일치', note: 'MINH RETAIL, 1,000개, FOB 부산', selectable: true, correct: true, reason: '' }
  ]);
  assert.equal(kase.voice.minHangul, 4);
  assert.deepEqual(kase.voice.keywords, ['1204', '일이공사', '승인', '도장', '서류', '일치', '확인', '선적', '진행', '호치민', '오타', '철자', '보내', '완료', '마감', '대리', '민재', '감사', '바로', '드릴게요']);
  assert.equal(kase.voice.voicePrompt, 'EX-1204 승인 완료를 직접 말씀해 주세요');
  assert.equal(kase.voice.voiceSkip, '마이크 없이 서류 건네기');
  assert.equal(kase.voice.tip, 'EX-1204 건 수하인 철자와 수량 일치 확인했습니다. 승인 도장 찍어 드렸으니 바로 호치민 선적 진행해 주세요.');
  assert.deepEqual(kase.voice.reactionLabels, { happy: '다급함에서 안도로' });
  assert.deepEqual(pilot.badges, {
    cleanCatch: '오타 차단',
    quickRecover: '위기 수습',
    claimSolved: '클레임 해결',
    buyerPerfect: '단골 조건 완벽',
    voiceBrief: '직접 브리핑',
    rushFinish: '마감 러시 완주'
  });
  assert.equal(pilot.complete.title, '첫 해외영업 실전 근무를 마쳤습니다');
  assert.equal(pilot.complete.notice, '체험 시안 | 2027년 2월 정식 출시 예정');
});

test('자료: 이안 바이어 사과, 보충 방안 세 건, 음성, 반응 두 갈래', () => {
  assert.equal(ian.id, 'c2');
  assert.equal(ian.name, '이안 바이어');
  assert.equal(ian.nameLatin, 'IAN');
  assert.equal(ian.poster, 'ian');
  assert.equal(ian.situation, '지난 납품 이백 개 누락에 대한 해외 바이어의 강한 항의');
  assert.deepEqual(ian.clips, { speak: 'c2_in', listen: 'c2_listen', impatient: 'c2_impatient', happy: 'c2_happy', cold: 'c2_cold' });
  assert.equal(ian.apologyPrompt, '먼저 납품 누락으로 불편을 드려 죄송하다고 진심을 담아 사과해 주세요');
  assert.equal(ian.apologySkip, '마이크 없이 사과 전하기');
  assert.deepEqual(ian.apology.keywords, ['죄송', '사과', '미안', '유감', '송구', '사죄', '죄송합니다', '죄송해요']);
  assert.equal(ian.docCard, undefined, '이안 바이어는 서류 없이 바로 항의한다');
  assert.deepEqual(ian.orders, [
    { no: 'EX-1300', status: '누락 원주문', note: '이백 개 미납 건', selectable: false, reason: '이백 개가 빠져서 항의가 들어온 기존 주문이에요' },
    { no: 'EX-1301', status: '해상 일반 보충', note: '7일 소요, 추가 비용 없음', selectable: true, correct: true, reason: '' },
    { no: 'EX-1302', status: '항공 특송 긴급 보충', note: '48시간 도착, 당사 부담', selectable: true, correct: true, upgrade: true, reason: '' }
  ]);
  assert.equal(ian.voice.voicePrompt, '선택한 긴급 보충 방안을 직접 말씀해 주세요');
  assert.equal(ian.voice.voiceSkip, '마이크 없이 확인서 건네기');
  assert.deepEqual(ian.voice.keywords, ['1301', '1302', '항공', '특송', '해상', '보충', '이백', '200', '책임', '사과', '죄송', '진행', '발송', '도착', '승인', '확인', '계약', '바이어', '바로']);
  assert.deepEqual(ian.voice.wrongOrders, ['1300']);
  assert.deepEqual(ian.voice.reactionLabels, { happy: '강한 항의에서 신뢰로', cold: '강한 항의에서 아쉬운 수긍으로' });
  assert.equal(ian.voice.tip, '먼저 납품 누락으로 불편을 드려 정말 죄송합니다. 당사 부담 항공 특송 EX-1302 건으로 48시간 안에 바로 보충해 드리겠습니다.');
});

test('자료: 유나 바이어 요청서, 견적 세 건, 필수 조건 두 가지, 음성', () => {
  assert.equal(yuna.id, 'c3');
  assert.equal(yuna.name, '유나 바이어');
  assert.equal(yuna.nameLatin, 'YUNA');
  assert.equal(yuna.poster, 'yuna');
  assert.equal(yuna.situation, '정기 단가와 원산지 증명서, 영문 포장 변경을 요청한 단골 바이어');
  assert.deepEqual(yuna.clips, { speak: 'c3_in', listen: 'c3_listen', happy: 'c3_happy' });
  assert.deepEqual(yuna.docCard, {
    tag: 'REGULAR BUYER',
    title: '단골 바이어 요청서',
    rows: [
      ['바이어', '유나  YUNA'],
      ['품목 및 수량', '스테인리스 텀블러 3,000개'],
      ['필수 요청', '정기 단가, 원산지 증명서, 영문 포장 변경'],
      ['발주 일정', '오늘 확정 시 즉시 본 발주']
    ],
    confirm: '요청서 확인'
  });
  assert.deepEqual(yuna.orders, [
    { no: 'EX-1401', status: '신규 단가 견적', note: '정기 할인 미적용', selectable: true, reason: '단골 바이어 정기 단가 할인이 빠진 견적이에요' },
    { no: 'EX-1402', status: '정기 단가 확정', note: '3,000개, FOB 부산', selectable: true, correct: true, reason: '' },
    { no: 'EX-1403', status: '타 바이어 물량', note: '예약 배정 완료', selectable: false, reason: '다른 바이어에게 배정된 물량이에요' }
  ]);
  assert.deepEqual(yuna.perks, [{ id: 'fta', label: '원산지 증명서 포함' }, { id: 'packaging', label: '영문 포장 변경' }]);
  assert.equal(yuna.perkHint, '원산지 증명서와 영문 포장 변경 두 가지 모두 챙겨 주세요');
  assert.equal(yuna.voice.voicePrompt, 'EX-1402 정기 단가와 두 가지 조건 확정을 직접 말씀해 주세요');
  assert.equal(yuna.voice.voiceSkip, '마이크 없이 견적서 건네기');
  assert.deepEqual(yuna.voice.keywords, ['1402', '정기', '단가', '원산지', '증명서', '영문', '포장', '변경', '확인', '승인', '발주', '유나', '감사', '준비', '포함', '진행', '완료']);
  assert.deepEqual(yuna.voice.wrongOrders, ['1401', '1403']);
  assert.deepEqual(yuna.voice.reactionLabels, { happy: '세심한 요청에서 본 발주로' });
  assert.equal(yuna.voice.tip, '늘 함께해 주셔서 감사합니다. 정기 단가 EX-1402 조건에 원산지 증명서 발급과 영문 포장 변경까지 오늘 모두 확정해 두었습니다.');
});

// ===================================================================================
// 2. Full flow, typo warning return, badges, modes
// ===================================================================================

test('전 흐름: 오리엔테이션, 강민재 대리, 이안 바이어, 유나 바이어, 팀장 마무리, 완료 카드, reset', () => {
  const st = shift();
  assert.equal(st.snapshot().phase, 'title');
  assert.equal(st.snapshot().chapter, 0);
  st.start();
  let s = st.snapshot();
  assert.equal(s.clip, 't01_orient');
  assert.equal(s.poster, 'soyeon');
  assert.equal(s.activeProp, null, '오리엔테이션 초반에는 전화기가 아직 빛나지 않는다');
  assert.deepEqual(s.interactiveProps, ['phone']);
  assert.equal(st.clipProgress('t01_orient', PHONE_HINT_RATIO).activeProp, 'phone');
  st.clipEnded('t01_orient');
  s = st.snapshot();
  assert.equal(s.phase, 'orient_phone');
  assert.equal(s.clipHold, true);
  assert.equal(captionText(s, true, pilot), '', '마지막 장면 정지 중에는 자막이 없다');

  const phone = st.triggerProp('phone');
  assert.equal(phone.sound, 'phone');
  assert.equal(phone.snapshot.phase, 'orient_handover');
  assert.equal(phone.snapshot.phoneChecked, true);
  assert.equal(phone.snapshot.clip, 't02_handover');
  assert.equal(phone.snapshot.chapter, 1);

  st.clipEnded('t02_handover');
  s = st.snapshot();
  assert.equal(s.phase, 'c1_speak');
  assert.equal(s.poster, 'minjae');
  assert.equal(s.chapter, 2);
  assert.deepEqual(s.interactiveProps, ['docs']);

  st.clipEnded('t03_minjae_in');
  s = st.snapshot();
  assert.equal(s.phase, 'c1_docs');
  assert.equal(s.clip, 't03b_minjae_listen');
  assert.equal(s.clipLoop, true);
  assert.equal(s.activeProp, 'docs');
  assert.equal(st.patience().waiting, true);

  const blocked = st.triggerProp('erp');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.hint, 'docs', '서류를 보기 전에는 ERP가 열리지 않는다');

  const docs = st.triggerProp('docs');
  assert.equal(docs.opened, 'docs');
  assert.equal(docs.snapshot.docsOpen, true);
  assert.equal(docs.snapshot.activeProp, 'erp');
  assert.deepEqual(docs.snapshot.interactiveProps, ['docs', 'erp']);
  st.confirmDocs();
  assert.equal(st.snapshot().phase, 'c1_erp');
  assert.equal(st.snapshot().erpOpen, false);
  const erp = st.triggerProp('erp');
  assert.equal(erp.opened, 'erp');
  assert.equal(erp.snapshot.erpOpen, true);
  assert.equal(erp.snapshot.orders.length, 4);

  const pick = st.selectOrder('EX-1204');
  assert.equal(pick.ok, true);
  assert.equal(pick.snapshot.phase, 'c1_stamp');
  assert.equal(pick.snapshot.approvedOrder, 'EX-1204');
  assert.equal(pick.snapshot.activeProp, 'stamp');

  const stamp = st.triggerProp('stamp');
  assert.equal(stamp.sound, 'stamp');
  s = stamp.snapshot;
  assert.equal(s.phase, 'c1_voice');
  assert.equal(s.voiceOn, true);
  assert.equal(s.voicePrompt, 'EX-1204 승인 완료를 직접 말씀해 주세요');
  assert.equal(s.voiceSkipLabel, '마이크 없이 서류 건네기');

  st.tick(9);
  const said = st.submitVoice('EX-1204 승인 완료했습니다. 바로 선적 진행해 주세요');
  assert.equal(said.ok, true);
  s = said.snapshot;
  assert.equal(s.phase, 'c1_happy');
  assert.equal(s.clip, 't04_minjae_happy');
  assert.equal(s.method, 'voice');
  assert.deepEqual(s.badges, ['voiceBrief', 'cleanCatch']);

  // Ian: no papers, he speaks first, then the apology on the microphone.
  st.clipEnded('t04_minjae_happy');
  s = st.snapshot();
  assert.equal(s.phase, 'c2_speak');
  assert.equal(s.clip, 'c2_in');
  assert.equal(s.poster, 'ian');
  assert.equal(s.chapter, 3);
  assert.equal(s.caseIndex, 2);
  assert.deepEqual(s.interactiveProps, [], '이안 바이어 대사 중에는 누를 물건이 없다');
  st.clipEnded('c2_in');
  s = st.snapshot();
  assert.equal(s.phase, 'c2_apology');
  assert.equal(s.clip, 'c2_listen');
  assert.equal(s.voiceOn, true);
  assert.equal(s.voiceKind, 'apology');
  assert.equal(s.voicePrompt, ian.apologyPrompt);
  assert.equal(s.voiceSkipLabel, '마이크 없이 사과 전하기');
  assert.equal(st.triggerProp('erp').ok, false, '사과 전에는 ERP가 열리지 않는다');
  st.submitVoice(IAN_SORRY);
  s = st.snapshot();
  assert.equal(s.phase, 'c2_erp');
  assert.equal(s.sincereApology, true);
  assert.equal(s.activeProp, 'erp');
  st.triggerProp('erp');
  assert.equal(st.snapshot().orders.length, 3);
  const air = st.selectOrder('EX-1302');
  assert.equal(air.ok, true);
  assert.equal(air.upgrade, true);
  st.triggerProp('stamp');
  s = st.snapshot();
  assert.equal(s.phase, 'c2_voice');
  assert.equal(s.voiceKind, 'approval');
  assert.equal(s.voicePrompt, '선택한 긴급 보충 방안을 직접 말씀해 주세요');
  assert.equal(s.voiceSkipLabel, '마이크 없이 확인서 건네기');
  st.submitVoice(IAN_PLAN);
  s = st.snapshot();
  assert.equal(s.phase, 'c2_happy');
  assert.equal(s.clip, 'c2_happy');
  assert.ok(s.badges.includes('claimSolved'));

  // Yuna: the request card, both terms, EX-1402.
  st.clipEnded('c2_happy');
  s = st.snapshot();
  assert.equal(s.phase, 'c3_speak');
  assert.equal(s.poster, 'yuna');
  assert.equal(s.chapter, 4);
  assert.deepEqual(s.interactiveProps, ['docs']);
  st.clipEnded('c3_in');
  st.triggerProp('docs');
  s = st.snapshot();
  assert.equal(s.docsOpen, true);
  assert.equal(s.docCard.title, '단골 바이어 요청서');
  st.confirmDocs();
  st.triggerProp('erp');
  st.togglePerk('fta');
  st.togglePerk('packaging');
  assert.equal(st.selectOrder('EX-1402').ok, true);
  st.triggerProp('stamp');
  assert.equal(st.snapshot().voicePrompt, 'EX-1402 정기 단가와 두 가지 조건 확정을 직접 말씀해 주세요');
  st.submitVoice(YUNA_DONE);
  s = st.snapshot();
  assert.equal(s.phase, 'c3_happy');
  assert.ok(s.badges.includes('buyerPerfect'));

  // The team lead's closing words, then the closing card.
  st.clipEnded('c3_happy');
  s = st.snapshot();
  assert.equal(s.phase, 'debrief_speak');
  assert.equal(s.clip, 't05_debrief');
  assert.equal(s.poster, 'soyeon');
  assert.equal(s.chapter, 1);
  assert.equal(captionText(s, true, pilot), pilot.clips.t05_debrief.caption);
  st.clipEnded('t05_debrief');
  s = st.snapshot();
  assert.equal(s.phase, 'complete');
  assert.equal(s.clipHold, true);
  assert.equal(progressChips(s), null);
  assert.deepEqual(s.badges, ['voiceBrief', 'cleanCatch', 'claimSolved', 'buyerPerfect']);

  const view = debriefView(st.buildDebrief(), pilot);
  assert.equal(view.title, '첫 해외영업 실전 근무를 마쳤습니다');
  assert.deepEqual(view.cases.map((c) => c.name), ['강민재 대리', '이안 바이어', '유나 바이어']);
  assert.deepEqual(view.cases.map((c) => c.reaction), ['다급함에서 안도로', '강한 항의에서 신뢰로', '세심한 요청에서 본 발주로']);
  assert.equal(view.cases[0].order, '승인 EX-1204 서류 일치');
  assert.equal(view.cases[1].order, '승인 EX-1302 항공 특송 긴급 보충');
  assert.equal(view.cases[2].order, '승인 EX-1402 정기 단가 확정');
  assert.equal(view.cases[2].perks, '원산지 증명서 포함, 영문 포장 변경');
  assert.match(view.cases[0].time, /^소요 시간 \d+초$/);
  assert.equal(view.cases[0].method, pilot.complete.methodVoice);
  assert.deepEqual(view.cases[0].spoken, ['EX-1204 승인 완료했습니다. 바로 선적 진행해 주세요']);
  assert.deepEqual(view.cases[1].spoken, [IAN_SORRY, IAN_PLAN], '사과와 보충 안내 두 마디가 모두 남는다');
  assert.deepEqual(view.cases.map((c) => c.tip), [kase.voice.tip, ian.voice.tip, yuna.voice.tip]);
  assert.deepEqual(view.badges, ['직접 브리핑', '오타 차단', '클레임 해결', '단골 조건 완벽']);
  assert.equal(view.altMode, 'rush');
  assert.equal(view.altModeLabel, '마감 러시로 도전');

  const fresh = st.reset();
  assert.equal(fresh.phase, 'title');
  assert.deepEqual(fresh.badges, []);
  assert.equal(fresh.approvedOrder, null);
  assert.deepEqual(st.buildDebrief().cases.map((c) => c.order), [null, null, null]);
});

test('정해진 경로가 상태 목록의 모든 단계를 한 번씩 지나고, 남는 단계는 이안 바이어의 아쉬운 수긍뿐이다', () => {
  assert.deepEqual(['title', ...ROUTE_ORDER], PHASES.filter((p) => p !== 'c2_cold'));
  for (const p of PHASES) assert.ok(PHASE_INFO[p], p);
  walkTo('complete');
});

test('EX-1202 오타 경고: 실사로 되묻고, 끝나면 같은 ERP 패널로 돌아와 EX-1204로 수습한다', () => {
  const st = walkTo('c1_erp');
  const warn = st.selectOrder('EX-1202');
  assert.equal(warn.ok, false);
  assert.equal(warn.warn, true);
  assert.equal(warn.clip, 't03w_minjae_warn');
  assert.equal(warn.hint, '수하인 철자가 MINH RETAL로 잘못 적혀 있어요');
  let s = warn.snapshot;
  assert.equal(s.clip, 't03w_minjae_warn');
  assert.equal(s.clipLoop, false);
  assert.equal(s.erpOpen, true, '경고 영상 중에도 ERP 패널은 열려 있다');
  assert.equal(s.orderHint.no, 'EX-1202');
  assert.equal(captionText(s, true, pilot), pilot.clips.t03w_minjae_warn.caption);
  assert.equal(st.clipEnded('t03b_minjae_listen').ok, false, '경고 중 대기 장면 끝 알림은 무시한다');

  const back = st.clipEnded('t03w_minjae_warn');
  assert.equal(back.ok, true);
  assert.equal(back.resumed, true);
  s = back.snapshot;
  assert.equal(s.phase, 'c1_erp');
  assert.equal(s.clip, 't03b_minjae_listen');
  assert.equal(s.erpOpen, true);
  assert.equal(s.orderHint.no, 'EX-1202', '바로잡을 수 있게 사유가 남는다');

  const fix = st.selectOrder('1204');
  assert.equal(fix.ok, true);
  assert.equal(fix.snapshot.phase, 'c1_stamp');
  st.triggerProp('stamp');
  st.skipVoice();
  s = st.snapshot();
  assert.equal(s.phase, 'c1_happy');
  assert.equal(s.method, 'hand');
  assert.deepEqual(s.badges, ['quickRecover'], '경고 뒤 바로잡으면 위기 수습, 오타 차단은 없다');
  assert.equal(st.buildDebrief().cases[0].misassigned, true);
});

test('경고 영상이 끝나기 전에 EX-1204를 고르면 경고를 끊고 바로 도장 단계로 간다', () => {
  const st = walkTo('c1_erp');
  st.selectOrder('EX-1202');
  const fix = st.selectOrder('EX-1204');
  assert.equal(fix.ok, true);
  assert.equal(fix.snapshot.interrupt, null);
  assert.equal(fix.snapshot.clip, 't03b_minjae_listen');
  assert.equal(st.clipEnded('t03w_minjae_warn').ok, false, '늦게 온 경고 끝 알림은 무시한다');
});

test('EX-1201, EX-1203은 짧은 사유만 보이고 영상도 단계도 바뀌지 않으며, 오타 차단은 남는다', () => {
  const st = walkTo('c1_erp');
  for (const [no, reason] of [['EX-1201', '지난주 출항이 끝난 선적 건이에요'], ['EX-1203', '인보이스와 포장 명세서 수량이 달라 승인할 수 없어요']]) {
    const r = st.selectOrder(no);
    assert.equal(r.ok, false);
    assert.equal(r.hint, reason);
    assert.equal(r.warn, undefined);
    assert.equal(r.snapshot.phase, 'c1_erp');
    assert.equal(r.snapshot.clip, 't03b_minjae_listen');
  }
  assert.equal(st.selectOrder('EX-9999').ok, false);
  st.selectOrder('EX-1204');
  st.triggerProp('stamp');
  st.skipVoice();
  assert.deepEqual(st.snapshot().badges, ['cleanCatch']);
  assert.deepEqual(st.buildDebrief().cases[0].wrongPicks, ['EX-1201', 'EX-1203']);
});

test('편의 규칙: 대사 중 서류 바로 열기, 단계 밖 소품은 아무 일 없음, 오리엔테이션 초반 전화기도 통한다', () => {
  const early = shift();
  early.start();
  assert.equal(early.triggerProp('phone').snapshot.phase, 'orient_handover');
  assert.equal(early.triggerProp('phone').ok, false, '핸드오버 중 전화기는 소리만 나고 단계는 그대로');
  assert.equal(early.triggerProp('stamp').ok, false);

  const st = walkTo('c1_speak');
  const skip = st.triggerProp('docs');
  assert.equal(skip.ok, true);
  assert.equal(skip.snapshot.phase, 'c1_docs');
  assert.equal(skip.snapshot.docsOpen, true);
  assert.equal(st.clipEnded('t03_minjae_in').ok, false, '늦게 온 입장 영상 끝 알림은 무시한다');
  assert.equal(st.triggerProp('stamp').ok, false, '도장은 EX-1204를 고르기 전에는 찍히지 않는다');
  assert.equal(st.selectOrder('EX-1204').ok, false, 'ERP 단계 전에는 고를 수 없다');
  const r = st.triggerProp('erp');
  assert.equal(r.snapshot.phase, 'c1_erp');
  assert.equal(r.snapshot.erpOpen, true, '서류를 연 채 ERP를 누르면 확인과 열기가 한 번에');
});

test('배지: 선적 마감 러시로 세 건을 끝까지 가면 마감 러시 완주, 기본 근무는 아니다', () => {
  const rush = walkTo('complete', { mode: 'rush' });
  assert.equal(rush.snapshot().mode, 'rush');
  assert.equal(rush.snapshot().modeLabel, '선적 마감 러시');
  assert.ok(rush.snapshot().badges.includes('rushFinish'));
  assert.deepEqual(rush.snapshot().badges, ['voiceBrief', 'cleanCatch', 'claimSolved', 'buyerPerfect', 'rushFinish']);
  const view = debriefView(rush.buildDebrief(), pilot);
  assert.equal(view.altMode, 'standard');
  assert.equal(view.altModeLabel, '기본 근무로 돌아가기');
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

test('긴장: 기본 22초, 러시 13초 기준으로 차오르고 압박선은 절반부터, 러시 전화벨은 이안과 유나 응대 중 60%에서 한 번씩, 녹음 중엔 울리지 않는다', () => {
  const std = walkTo('c1_docs');
  assert.equal(std.patience().ratio, 0);
  std.tick(11);
  assert.ok(Math.abs(std.patience().ratio - 0.5) < 1e-9);
  std.tick(30);
  assert.equal(std.patience().ratio, 1);
  const rush = walkTo('c1_docs', { mode: 'rush' });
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
  assert.equal(shouldRingRushPhone({ modePhone: true, ratio: 0.9, waiting: true, caseId: 'c1', phoneCases: cases }), false, '강민재 대리 응대 중에는 울리지 않는다');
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

test('재촉: 강민재 대리와 이안 바이어는 기다림이 다 차면 한 번 재촉 영상을 보고 하던 단계로 돌아오고, 녹음 중에는 끼어들지 않는다', () => {
  const st = walkTo('c1_erp');
  st.triggerProp('erp');
  st.selectOrder('EX-1201');
  st.tick(22);
  assert.equal(st.patience().ratio, 1);
  const im = st.triggerImpatience();
  assert.equal(im.ok, true);
  assert.equal(im.clip, 'c1_impatient');
  let s = im.snapshot;
  assert.equal(s.clip, 'c1_impatient');
  assert.equal(s.clipLoop, false);
  assert.equal(s.phase, 'c1_erp');
  assert.equal(s.erpOpen, true, '재촉 중에도 ERP 패널과 사유는 그대로');
  assert.equal(s.orderHint.no, 'EX-1201');
  assert.equal(s.impatientCount, 1);
  assert.equal(captionText(s, true, pilot), pilot.clips.c1_impatient.caption);
  assert.equal(st.patience().ratio, 0, '재촉 뒤 기다림은 처음부터');
  assert.equal(st.triggerImpatience().ok, false, '재촉 영상 중에는 다시 재촉하지 않는다');
  const back = st.clipEnded('c1_impatient');
  assert.equal(back.resumed, true);
  assert.equal(back.snapshot.phase, 'c1_erp');
  assert.equal(back.snapshot.clip, 't03b_minjae_listen');
  st.tick(30);
  assert.equal(st.triggerImpatience().ok, false, '한 사람에게 한 번만 재촉한다');
  st.selectOrder('EX-1204');
  st.triggerProp('stamp');
  st.skipVoice();
  assert.deepEqual(st.snapshot().badges, [], '재촉을 받은 뒤 승인하면 오타 차단은 남지 않는다');
  assert.equal(st.buildDebrief().cases[0].hadDelay, true);

  const ianWait = walkTo('c2_apology');
  ianWait.tick(22);
  const im2 = ianWait.triggerImpatience();
  assert.equal(im2.ok, true);
  assert.equal(im2.clip, 'c2_impatient');
  assert.equal(im2.snapshot.voiceOn, false, '재촉 영상 중에는 사과 도크를 잠시 닫아 녹음이 겹치지 않게 한다');
  assert.equal(ianWait.clipEnded('c2_impatient').snapshot.voiceOn, true, '재촉 영상이 끝나면 사과 도크가 다시 열린다');

  const yunaWait = walkTo('c3_erp');
  yunaWait.tick(60);
  assert.equal(yunaWait.triggerImpatience().ok, false, '유나 바이어는 재촉 영상이 없다');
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

test('이안 바이어: 직접 사과하고 항공 특송을 고르면 신뢰, 그 밖에는 아쉬운 수긍으로 갈린다', () => {
  // Sincere apology plus air express: trust.
  assert.equal(walkTo('c2_happy').snapshot().clip, 'c2_happy');

  // Sincere apology plus sea freight: cold.
  let st = walkTo('c2_erp');
  st.triggerProp('erp');
  const sea = st.selectOrder('EX-1301');
  assert.equal(sea.ok, true);
  assert.equal(sea.upgrade, false);
  st.triggerProp('stamp');
  st.submitVoice('해상 보충 EX-1301 건으로 진행하겠습니다');
  let s = st.snapshot();
  assert.equal(s.phase, 'c2_cold');
  assert.equal(s.clip, 'c2_cold');
  assert.equal(s.badges.includes('claimSolved'), false);
  st.clipEnded('c2_cold');
  assert.equal(st.snapshot().phase, 'c3_speak', '아쉬운 수긍 뒤에도 유나 바이어로 이어진다');
  assert.equal(st.buildDebrief().cases[1].reaction, '강한 항의에서 아쉬운 수긍으로');

  // Apology without the microphone, then air express: still cold.
  st = walkTo('c2_apology');
  const skip = st.skipVoice();
  assert.equal(skip.ok, true);
  assert.equal(skip.snapshot.phase, 'c2_erp');
  assert.equal(skip.snapshot.sincereApology, false);
  st.triggerProp('erp');
  st.selectOrder('EX-1302');
  st.triggerProp('stamp');
  st.skipVoice();
  assert.equal(st.snapshot().phase, 'c2_cold', '마이크 없이 건넨 사과는 진심 사과로 치지 않는다');
  assert.equal(st.buildDebrief().cases[1].method, 'hand');

  // Real speech without an apology word: heard, but not sincere.
  st = walkTo('c2_apology');
  const plain = st.submitVoice('지금 바로 확인해 볼게요');
  assert.equal(plain.ok, true);
  assert.equal(plain.match.sincere, false);
  assert.equal(plain.snapshot.sincereApology, false);
  st.triggerProp('erp');
  st.selectOrder('EX-1302');
  st.triggerProp('stamp');
  st.submitVoice(IAN_PLAN);
  assert.equal(st.snapshot().phase, 'c2_cold');

  // Noise asks again and keeps the apology step.
  st = walkTo('c2_apology');
  const noise = st.submitVoice('음음음음');
  assert.equal(noise.ok, false);
  assert.equal(noise.snapshot.phase, 'c2_apology');
  assert.equal(noise.snapshot.voiceHint, 'noise');

  // The missing original order is locked with a short reason; naming it alone asks again.
  st = walkTo('c2_erp');
  st.triggerProp('erp');
  const locked = st.selectOrder('EX-1300');
  assert.equal(locked.ok, false);
  assert.equal(locked.hint, '이백 개가 빠져서 항의가 들어온 기존 주문이에요');
  assert.equal(locked.snapshot.phase, 'c2_erp');
  st.selectOrder('EX-1302');
  st.triggerProp('stamp');
  const wrong = st.submitVoice('EX-1300 건 보내 드릴게요');
  assert.equal(wrong.ok, false);
  assert.equal(wrong.match.reason, 'wrong-order');
  assert.equal(voiceStatusText('wrong-order', wrong.snapshot), '승인한 EX-1302 건으로 다시 말씀해 주세요');

  for (const said of ['죄송합니다', '불편을 드려 사과드립니다', '정말 미안합니다', '유감입니다', IAN_SORRY]) {
    assert.equal(matchApologySpeech(said, { keywords: ian.apology.keywords }).sincere, true, said);
  }
  for (const said of ['지난번 납품에서 이백 개가 누락됐습니다', '누락 건 책임지겠습니다']) {
    assert.equal(matchApologySpeech(said, { keywords: ian.apology.keywords }).sincere, false, `사과 없는 말은 진심 사과가 아니다: ${said}`);
  }
  assert.equal(matchApologySpeech('', { keywords: ian.apology.keywords }).reason, 'empty');
});

test('유나 바이어: 원산지 증명서와 영문 포장 변경을 모두 켜야 EX-1402가 승인되고, 오답 없이 마치면 단골 조건 완벽', () => {
  let st = walkTo('c3_docs');
  const blocked = st.triggerProp('erp');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.hint, 'docs');
  assert.equal(hintText(blocked.hint, blocked.caseId), '단골 바이어 요청서를 먼저 확인해 주세요');
  assert.equal(hintText('docs', 'c1'), '선적 서류를 먼저 확인해 주세요');
  assert.deepEqual(currentPropAction(st.snapshot()), { id: 'docs', label: '요청서 확인하기' });
  st.triggerProp('docs');
  st.confirmDocs();
  st.triggerProp('erp');
  let s = st.snapshot();
  assert.equal(s.phase, 'c3_erp');
  assert.deepEqual(s.perkOptions.map((p) => [p.id, p.on]), [['fta', false], ['packaging', false]]);

  const none = st.selectOrder('EX-1402');
  assert.equal(none.ok, false);
  assert.equal(none.hint, yuna.perkHint);
  assert.deepEqual(none.perks, ['fta', 'packaging']);
  assert.equal(none.snapshot.orderHint.perk, true);
  st.togglePerk('fta');
  const one = st.selectOrder('EX-1402');
  assert.equal(one.ok, false);
  assert.deepEqual(one.perks, ['packaging']);
  const both = st.togglePerk('packaging');
  assert.equal(both.on, true);
  assert.equal(both.snapshot.orderHint, null, '두 조건을 다 켜면 안내가 사라진다');
  assert.equal(st.togglePerk('nope').ok, false);
  const ok = st.selectOrder('EX-1402');
  assert.equal(ok.ok, true);
  assert.equal(ok.snapshot.phase, 'c3_stamp');
  assert.equal(st.togglePerk('fta').ok, false, 'ERP 단계가 지나면 조건은 잠긴다');
  st.triggerProp('stamp');
  const wrong = st.submitVoice('EX-1401 건 발주 넣었습니다');
  assert.equal(wrong.match.reason, 'wrong-order');
  st.skipVoice();
  s = st.snapshot();
  assert.equal(s.phase, 'c3_happy');
  assert.ok(s.badges.includes('buyerPerfect'), '조건 안내를 본 것은 오답이 아니다');

  // Picking the quote without the regular discount is a miss.
  st = walkTo('c3_erp');
  const miss = st.selectOrder('EX-1401');
  assert.equal(miss.ok, false);
  assert.equal(miss.hint, '단골 바이어 정기 단가 할인이 빠진 견적이에요');
  assert.equal(st.selectOrder('EX-1403').hint, '다른 바이어에게 배정된 물량이에요');
  st.togglePerk('fta');
  st.togglePerk('packaging');
  st.selectOrder('EX-1402');
  st.triggerProp('stamp');
  st.skipVoice();
  assert.equal(st.snapshot().badges.includes('buyerPerfect'), false);
  assert.deepEqual(st.buildDebrief().cases[2].wrongPicks, ['EX-1401', 'EX-1403']);

  // A locked line only shows its reason and does not cost the badge.
  st = walkTo('c3_erp');
  st.selectOrder('EX-1403');
  st.togglePerk('fta');
  st.togglePerk('packaging');
  st.selectOrder('EX-1402');
  st.triggerProp('stamp');
  st.skipVoice();
  assert.ok(st.snapshot().badges.includes('buyerPerfect'));
});

// ===================================================================================
// 3. Voice matching and wrong order numbers
// ===================================================================================

test('matchVoiceApproval: 다양한 승인 전달은 통과, 빈 입력과 잡음은 거부', () => {
  for (const said of [
    'EX-1204 승인 완료했습니다',
    '일이공사 건 승인 도장 찍어 드렸어요',
    '천이백사 건 확인했습니다',
    '도장 찍었으니 바로 보내 주세요',
    '대리님 이제 됐어요',
    '감사합니다 선적 진행하세요',
    kase.voice.tip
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
  assert.deepEqual(orderReadings('EX-1204'), ['1204', '일이공사', '천이백사']);
  assert.equal(orderId('ex1204'), 'EX-1204');
  assert.equal(orderId('1204'), 'EX-1204');
});

test('잘못된 주문 번호 차단: 1201, 1202, 1203만 말하면 wrong-order로 다시 말하게 한다', () => {
  for (const said of ['EX-1202 승인 완료했습니다', '1201 건 보내 주세요', '일이공삼 승인했어요', '천이백이 건 도장 찍었어요', 'ex 1203 진행하세요']) {
    const m = matchVoiceApproval(said, voiceOpts);
    assert.equal(m.matched, false, said);
    assert.equal(m.reason, 'wrong-order', said);
  }
  assert.equal(matchVoiceApproval('1202 말고 1204로 승인했습니다', voiceOpts).matched, true, '1204를 함께 말하면 통과');
  assert.equal(matchVoiceApproval('12045 건 승인', voiceOpts).reason === 'wrong-order', false, '다른 긴 숫자는 주문 번호가 아니다');
  assert.equal(matchVoiceApproval('오후 3시 전에 1,000개 보내 주세요', voiceOpts).matched, true, '수량과 시각은 막지 않는다');

  const st = walkTo('c1_voice');
  const wrong = st.submitVoice('EX-1202 승인 완료했습니다');
  assert.equal(wrong.ok, false);
  assert.equal(wrong.match.reason, 'wrong-order');
  assert.equal(wrong.snapshot.phase, 'c1_voice');
  assert.equal(wrong.snapshot.voiceHint, 'wrong-order');
  assert.equal(voiceStatusText('wrong-order'), VOICE_STATUS['wrong-order']);
  assert.match(VOICE_STATUS['wrong-order'], /EX-1204/);
  assert.equal(st.submitVoice('').ok, false);
  const ok = st.submitVoice('EX-1204 승인 완료했습니다');
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.snapshot.badges.includes('voiceBrief'), true);
});

test('말하기 단계가 아니면 음성과 건너뛰기는 아무 일도 하지 않는다', () => {
  const st = walkTo('c1_erp');
  assert.equal(st.submitVoice('EX-1204 승인 완료').ok, false);
  assert.equal(st.skipVoice().ok, false);
  assert.equal(st.snapshot().phase, 'c1_erp');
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

test('서버: 기본 포트 4298, 200, 206, 416, HEAD, 405, 음성 마운트, 경로 이탈 403', async () => {
  assert.match(read('server.mjs'), /createTradeServer\(port = 4298\)/);
  assert.match(read('server.mjs'), /'\/speech\/interview\/': path\.resolve\(ROOT, '\.\.\/path-vr\/interview'\)/);
  const server = await createTradeServer(0);
  const { port } = server.address();
  try {
    const index = await request(port, '/');
    assert.equal(index.status, 200);
    assert.match(index.headers['content-type'], /text\/html/);
    assert.equal(index.headers['accept-ranges'], 'bytes');

    const data = await request(port, '/data/trade_pilot.json');
    assert.equal(data.status, 200);
    assert.match(data.headers['content-type'], /application\/json/);

    const posterPath = path.join(ROOT, 'assets/cinema/poster_soyeon.webp');
    const size = fs.statSync(posterPath).size;
    const part = await request(port, '/assets/cinema/poster_soyeon.webp', { headers: { Range: 'bytes=100-1123' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers['content-type'], 'image/webp');
    assert.equal(part.headers['content-range'], `bytes 100-1123/${size}`);
    assert.equal(part.headers['content-length'], '1024');
    assert.ok(part.body.equals(fs.readFileSync(posterPath).subarray(100, 1124)));

    const tail = await request(port, '/assets/cinema/poster_minjae.webp', { headers: { Range: 'bytes=-16' } });
    assert.equal(tail.status, 206);
    assert.equal(tail.body.length, 16);

    const bad = await request(port, '/assets/cinema/poster_soyeon.webp', { headers: { Range: `bytes=${size + 10}-` } });
    assert.equal(bad.status, 416);
    assert.equal(bad.headers['content-range'], `bytes */${size}`);

    const head = await request(port, '/assets/cinema/poster_soyeon.webp', { method: 'HEAD', headers: { Range: 'bytes=0-9' } });
    assert.equal(head.status, 206);
    assert.equal(head.headers['content-length'], '10');
    assert.equal(head.body.length, 0);

    assert.equal((await request(port, '/', { method: 'POST' })).status, 405);
    assert.equal((await request(port, '/favicon.ico')).status, 204);

    const speech = await request(port, '/speech/interview/whisper-model.mjs');
    assert.equal(speech.status, 200);
    assert.match(speech.headers['content-type'], /javascript/);
    assert.equal((await request(port, '/speech/interview/audio-worklet.js', { method: 'HEAD' })).status, 200);

    for (const evil of [
      '/../package.json',
      '/../path-vr-expo/server.mjs',
      '/%2e%2e/%2e%2e/package.json',
      '/assets/../../path-vr-expo/index.html',
      '/speech/interview/../../path-trade-vr/server.mjs',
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
    assert.equal((await request(port, '/assets/cinema/t99_missing.mp4')).status, 404);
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
    server = await createTradeServer(0);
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
  const stage = code('src/trade_stage.mjs');
  const failBody = stage.slice(stage.indexOf('function fail(play)'), stage.indexOf('function playClip('));
  assert.match(failBody, /onVideoFallback\(play\.key\)/);
  assert.match(failBody, /for \(const s of slots\) s\.target = 0;/, '실패하면 포스터가 보인다');
  assert.match(stage, /if \(current\.failed && elapsed >= current\.expectedMs\) finish\(current\);/, '영상이 없어도 정해진 길이 뒤 다음 장면으로');
  assert.match(stage, /v\.onerror = \(\) => \{ if \(mine\(\)\) fail\(play\); \};/);
  assert.match(stage, /const BASE = pilot\.basePoster/, '없는 인물 사진은 팀장 사진을 빌린다');
  const app = code('src/app.mjs');
  assert.match(app, /onVideoFallback: handleVideoFallback/);
  const fb = app.slice(app.indexOf('function handleVideoFallback'), app.indexOf('function handleProp'));
  assert.match(fb, /!ui\.captionsChosen/);
  assert.match(fb, /setCaptions\(true, \{ auto: true \}\)/);
  assert.match(app, /if \(!auto\) ui\.captionsChosen = true;/);
  // With captions on and no film, every spoken clip still has its line on screen.
  const st = shift();
  st.start();
  assert.equal(captionText(st.snapshot(), true, pilot), pilot.clips.t01_orient.caption);
  assert.equal(captionText(st.snapshot(), false, pilot), '');
});

// ===================================================================================
// 5. Stage geometry, responsive view
// ===================================================================================

test('무대: 공간 중심 1.42m, 소품 좌표 투영, 16:9는 52도, 16:10과 세로 화면도 네 소품이 들어온다', async () => {
  const { ROOM, CAMERA_POS, FRONT_Z, HALO_Z, uvToWorld, fitVerticalFov, propSpanHalfWidth, lookStepDeg, planPosterSwap } = await import('../src/trade_stage.mjs');
  assert.equal(ROOM.width, pilot.room.width);
  assert.equal(ROOM.height, pilot.room.height);
  assert.equal(ROOM.depth, pilot.room.depth);
  assert.equal(ROOM.cy, pilot.room.center[1]);
  assert.equal(CAMERA_POS[1], 1.42);
  const phone = uvToWorld(pilot.props.phone.u, pilot.props.phone.v);
  assert.ok(Math.abs(phone.x - (-1.6 + 0.87 * 3.2)) < 1e-9);
  assert.ok(Math.abs(phone.y - (1.42 + 0.9 - 0.84 * 1.8)) < 1e-9);
  assert.equal(phone.z, HALO_Z);
  const erp = uvToWorld(pilot.props.erp.u, pilot.props.erp.v);
  assert.ok(erp.x < 0 && phone.x > 0, 'ERP는 왼쪽, 전화기는 오른쪽');
  assert.equal(fitVerticalFov(16 / 9, pilot.props), 52);
  const dist = CAMERA_POS[2] - FRONT_Z;
  for (const aspect of [1440 / 900, 4 / 3]) {
    const v = fitVerticalFov(aspect, pilot.props);
    assert.ok(v >= 52 && v <= 64, `${aspect} 시야각 ${v}`);
    const hHalf = Math.atan(Math.tan((v * Math.PI) / 360) * aspect);
    assert.ok(Math.tan(hHalf) * dist >= propSpanHalfWidth(pilot.props) - 1e-9, `${aspect}: 무역 ERP부터 전화기까지 보인다`);
  }
  assert.equal(fitVerticalFov(390 / 844, pilot.props), 64);
  assert.equal(lookStepDeg(16 / 9, 52), 45);
  assert.ok(lookStepDeg(390 / 844, 64) < 45, '세로 화면은 보폭이 좁다');
  assert.deepEqual(planPosterSwap({ a: 'soyeon', b: 'minjae', target: 0 }, 'minjae'), { a: 'soyeon', b: 'minjae', target: 1, changed: true });
  assert.equal(planPosterSwap({ a: 'soyeon', b: 'minjae', target: 1 }, 'minjae').changed, false);
});

test('무대 코드: 이중 영상 140ms 크로스페이드, 브라스 광학 링, 헤드셋 패널과 자막 바', () => {
  const stage = code('src/trade_stage.mjs');
  assert.match(stage, /const CROSSFADE_MS = 140;/);
  assert.match(stage, /const slots = \[makeVideo\('A'\), makeVideo\('B'\)\];/);
  assert.match(stage, /halo: \['#E2C078'\]/);
  assert.match(stage, /background: 0x0e1520,/);
  assert.match(stage, /function setXrPanel\(spec\)/);
  assert.match(stage, /function setXrCaption\(text\)/);
  assert.match(stage, /queueMicrotask\(\(\) => \{ void checkXr\(\); \}\);/, '헤드셋 지원 확인은 무대가 만들어진 뒤에 알린다');
  assert.match(stage, /export const createTradeStage = stage\.createStage;/);
  assert.doesNotMatch(stage, /eunjeong|junho/, '호텔 편 인물 이름이 남지 않는다');
});

// ===================================================================================
// 6. Screen helpers
// ===================================================================================

test('화면 도우미: 네 진행 칩, 키보드 소품 단추와 단축키, 배지 알림, 헤드셋 패널', () => {
  assert.equal(progressChips(shift().snapshot()), null);
  assert.deepEqual([...CHIPS], ['박소연 팀장', '강민재 대리', '이안 바이어', '유나 바이어']);
  const o = walkTo('orient_speak');
  let chips = progressChips(o.snapshot());
  assert.deepEqual(chips.chips.map((c) => c.name), ['박소연 팀장', '강민재 대리', '이안 바이어', '유나 바이어']);
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[false, true], [false, false], [false, false], [false, false]]);
  assert.equal(chips.label, '1 / 4  박소연 팀장');
  chips = progressChips(walkTo('c1_erp').snapshot());
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[true, false], [false, true], [false, false], [false, false]]);
  chips = progressChips(walkTo('c1_happy').snapshot());
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[true, false], [true, true], [false, false], [false, false]], '반응 영상이 나오는 동안에도 좁은 화면에서 현재 인물 이름이 남는다');
  chips = progressChips(walkTo('c2_erp').snapshot());
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[true, false], [true, false], [false, true], [false, false]]);
  assert.equal(chips.label, '3 / 4  이안 바이어');
  chips = progressChips(walkTo('c3_voice').snapshot());
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[true, false], [true, false], [true, false], [false, true]]);
  chips = progressChips(walkTo('debrief_speak').snapshot());
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[false, true], [true, false], [true, false], [true, false]], '팀장 마무리 때는 세 건이 모두 끝나 있다');

  assert.deepEqual(PROP_ACTIONS, { phone: '사내 전화기 누르기', docs: '선적 서류 확인하기', erp: '무역 ERP 열기', stamp: '승인 도장 찍기' });
  assert.deepEqual(currentPropAction(walkTo('orient_phone').snapshot()), { id: 'phone', label: '사내 전화기 누르기' });
  assert.deepEqual(currentPropAction(walkTo('c1_stamp').snapshot()), { id: 'stamp', label: '승인 도장 찍기' });
  assert.equal(currentPropAction(walkTo('c1_voice').snapshot()), null);
  const docsSnap = walkTo('c1_docs').snapshot();
  assert.equal(shortcutProp({ key: 'd', code: 'KeyD', target: { tagName: 'BODY' } }, docsSnap), 'docs');
  assert.equal(shortcutProp({ key: 's', code: 'KeyS', target: { tagName: 'BODY' } }, docsSnap), null, '지금 못 쓰는 소품');
  assert.equal(shortcutProp({ key: 'd', code: 'KeyD', ctrlKey: true }, docsSnap), null);
  assert.equal(shortcutProp({ key: 'd', code: 'KeyD', repeat: true }, docsSnap), null);
  assert.equal(shortcutProp({ key: 'd', code: 'KeyD', target: { tagName: 'INPUT' } }, docsSnap), null);

  const before = walkTo('c1_voice');
  const prev = before.snapshot();
  const next = before.submitVoice('EX-1204 승인 완료').snapshot;
  const t = caseToast(prev, next, pilot);
  assert.equal(t.badge, true);
  assert.deepEqual(t.all, ['직접 브리핑', '오타 차단']);

  const title = xrPanelSpec(shift().snapshot(), { pilot });
  assert.deepEqual(title.buttons.map((b) => b.label), ['기본 근무', '선적 마감 러시', '출근하기']);
  assert.deepEqual(title.lines, ['서울 강남 수출 회사, 세 건의 실전 무역 업무']);
  const docs = walkTo('c1_docs');
  docs.triggerProp('docs');
  const dp = xrPanelSpec(docs.snapshot(), { pilot });
  assert.equal(dp.id, 'docs');
  assert.equal(dp.buttons[0].label, '서류 확인');
  assert.ok(dp.lines.some((l) => l.includes('MINH RETAIL CO., LTD.')));
  const ep = xrPanelSpec(walkTo('c1_erp').snapshot(), { pilot });
  assert.equal(ep.id, 'erp');
  assert.equal(ep.title, '무역 ERP 선적 현황');
  assert.deepEqual(ep.buttons.map((b) => b.id), ['order-EX-1201', 'order-EX-1202', 'order-EX-1203', 'order-EX-1204']);
  assert.deepEqual(ep.buttons.map((b) => b.tone), ['muted', '', 'muted', '']);
  const vp = xrPanelSpec(walkTo('c1_voice').snapshot(), { pilot, voiceLive: '1202 승인', voiceCode: 'wrong-order' });
  assert.equal(vp.title, 'EX-1204 승인 완료를 직접 말씀해 주세요');
  assert.deepEqual(vp.lines, ['1202 승인', VOICE_STATUS['wrong-order']]);
  assert.equal(vp.buttons[1].label, '서류 건네기');

  // Ian on the headset: the apology prompt, then three supply options.
  const ap = xrPanelSpec(walkTo('c2_apology').snapshot(), { pilot });
  assert.equal(ap.id, 'apology');
  assert.equal(ap.title, ian.apologyPrompt);
  assert.deepEqual(ap.buttons.map((b) => b.label), ['말하기 시작', '사과 전하기']);
  const ip = xrPanelSpec(walkTo('c2_erp').snapshot(), { pilot });
  assert.equal(ip, null, 'ERP를 열기 전에는 패널이 없다');
  const ianErp = walkTo('c2_stamp');
  const ianVoice = walkTo('c2_voice');
  assert.equal(xrPanelSpec(ianVoice.snapshot(), { pilot }).buttons[1].label, '확인서 건네기');
  assert.equal(ianErp.snapshot().approvedOrder, 'EX-1302');
  const ie = walkTo('c2_erp');
  ie.triggerProp('erp');
  const iePanel = xrPanelSpec(ie.snapshot(), { pilot });
  assert.equal(iePanel.title, '무역 ERP 긴급 보충 방안');
  assert.deepEqual(iePanel.buttons.map((b) => b.id), ['order-EX-1300', 'order-EX-1301', 'order-EX-1302']);
  assert.deepEqual(iePanel.buttons.map((b) => b.tone), ['muted', '', '']);

  // Yuna on the headset: the request card, three quotes and the two term chips.
  const yd = walkTo('c3_docs');
  yd.triggerProp('docs');
  const ydPanel = xrPanelSpec(yd.snapshot(), { pilot });
  assert.equal(ydPanel.title, '단골 바이어 요청서');
  assert.equal(ydPanel.buttons[0].label, '요청서 확인');
  assert.ok(ydPanel.lines.includes('필수 요청  정기 단가, 원산지 증명서, 영문 포장 변경'));
  const ye = walkTo('c3_erp');
  let yePanel = xrPanelSpec(ye.snapshot(), { pilot });
  assert.equal(yePanel.title, '무역 ERP 정기 견적');
  assert.deepEqual(yePanel.buttons.map((b) => b.id), ['order-EX-1401', 'order-EX-1402', 'order-EX-1403', 'perk-fta', 'perk-packaging']);
  assert.deepEqual(yePanel.buttons.slice(3).map((b) => b.label), ['미선택  원산지 증명서 포함', '미선택  영문 포장 변경']);
  ye.togglePerk('fta');
  yePanel = xrPanelSpec(ye.snapshot(), { pilot });
  assert.equal(yePanel.buttons[3].label, '선택됨  원산지 증명서 포함');
  assert.equal(yePanel.buttons[3].tone, 'gold');
  assert.equal(xrPanelSpec(walkTo('c3_voice').snapshot(), { pilot }).buttons[1].label, '견적서 건네기');
  assert.equal(erpTitle('c1'), '무역 ERP 선적 현황');

  const done = walkTo('complete');
  const cp = xrPanelSpec(done.snapshot(), { pilot, debrief: done.buildDebrief() });
  assert.equal(cp.title, '첫 해외영업 실전 근무를 마쳤습니다');
  assert.deepEqual(cp.buttons.map((b) => b.label), ['다시 체험하기', '마감 러시로 도전']);
  assert.ok(cp.lines.some((l) => l.includes('강민재 대리  승인 EX-1204')));
  assert.ok(cp.lines.some((l) => l.includes('이안 바이어  승인 EX-1302')));
  assert.ok(cp.lines.some((l) => l.includes('유나 바이어  승인 EX-1402')));
  assert.ok(cp.lines.length <= 9, '헤드셋 완료 패널은 줄이 넘치지 않는다');
});

// ===================================================================================
// 7. Screen words, device voice, HTML frame, sound, accessibility
// ===================================================================================

test('화면 문구에 가운뎃점, 줄표, 금지 단어, 도구 이름, 내부 기술 용어, 기기 음성이 없다', () => {
  const banned = ['·', '—', '추천', '적합', '합격', '검증', '보장', '점수', '등급', 'WebXR', 'Three.js', 'Whisper', 'WASM', 'ChatGPT', 'GPT', 'Claude', 'Gemini', 'Copilot', 'Midjourney', 'Sora', 'Veo', 'Kling', 'Runway', 'ElevenLabs', 'API', 'JSON', 'WebGL', 'shader', 'undefined', 'null'];
  const blobs = {
    'data/trade_pilot.json': JSON.stringify(pilot),
    'index.html': read('index.html'),
    'README.md': read('README.md'),
    'style.css content': (read('style.css').match(/content:\s*(?:'[^']*'|"[^"]*")/g) || []).join('\n')
  };
  for (const rel of SRC_FILES) {
    // Hangul literals are what the visitor sees; Latin literals are checked for the marks and evaluative words.
    const lits = allLiterals(read(rel));
    blobs[rel] = lits.filter((l) => /[가-힣]/.test(l)).join('\n');
    blobs[`${rel} marks`] = lits.join('\n');
  }
  for (const [name, blob] of Object.entries(blobs)) {
    const list = name.endsWith(' marks') ? ['·', '—', '추천', '적합', '합격', '검증', '보장', '점수', '등급', 'WebXR', 'Three.js', 'Whisper', 'WASM'] : banned;
    for (const bad of list) assert.equal(blob.includes(bad), false, `${name}: 금지 표현 ${bad}`);
  }
  for (const rel of ['index.html', 'server.mjs', 'style.css', 'README.md', 'data/trade_pilot.json', ...SRC_FILES]) {
    const src = read(rel);
    assert.equal(DEVICE_VOICE.test(src), false, `기기 음성 낱말: ${rel}`);
    assert.equal(src.includes('·'), false, `가운뎃점: ${rel}`);
    assert.equal(src.includes('—'), false, `줄표: ${rel}`);
  }
});

test('index.html: 제목, CSP, 방문 집계 제외, main, 직무 탭, 타이틀 카드, 네 진행 칩, 완료 카드 확정 문구', () => {
  const html = read('index.html');
  assert.match(html, /<title>SYNK PATH \| 해외영업과 무역 실사 VR<\/title>/);
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /<meta name="synk-visit-scope" content="excluded" \/>/);
  assert.match(html, /<main>/);
  assert.match(html, /<span class="brand-badge">(?:<span class="sr-only">SYNK <\/span>|SYNK )PATH<\/span>/);
  assert.match(html, /<h1>해외영업과 무역<\/h1>/);
  assert.match(html, /<p>서울 강남 수출 회사, 세 건의 실전 무역 업무<\/p>/);
  const nav = html.slice(html.indexOf('<nav class="job-switch"'), html.indexOf('</nav>') + 6);
  assert.match(nav, /<nav class="job-switch" aria-label="직무 선택">/);
  assert.match(nav, /<a class="job-tab" href="\/path\/workday\/" data-job="hotel">호텔 프런트<\/a>/);
  assert.match(nav, /<span class="job-tab is-active" aria-current="page" data-job="trade">해외영업과 무역<\/span>/);
  assert.ok(html.indexOf('<nav class="job-switch"') < html.indexOf('<h1>'), '직무 탭은 타이틀 카드 위쪽');
  assert.match(html, /data-mode="standard">기본 근무<\/button>/);
  assert.match(html, /data-mode="rush">선적 마감 러시<\/button>/);
  assert.match(html, /<button id="btn-start" class="btn-gold" type="button">출근하기<\/button>/);
  assert.match(html, /<div class="notice">체험 시안 \| 2027년 2월 정식 출시 예정<\/div>/);
  const chipNames = [...html.matchAll(/<span class="chip-name">([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(chipNames, ['박소연 팀장', '강민재 대리', '이안 바이어', '유나 바이어']);
  assert.equal((html.match(/<span class="chip" aria-hidden="true">/g) || []).length, 4);
  assert.equal((html.match(/<span class="chip-arrow" aria-hidden="true">›<\/span>/g) || []).length, 3);
  assert.match(html, /<div id="erp-perks" class="erp-perks hidden" role="group" aria-label="필수 조건"><\/div>/);
  assert.match(html, /id="progress-chips"[^>]*role="status"/);
  assert.match(html, /<button id="btn-cc"[^>]*>자막<\/button>/);
  assert.match(html, /<button id="btn-sound"[^>]*>소리<\/button>/);
  assert.match(html, /<button id="btn-vr" class="mini hidden"[^>]*>VR<\/button>/, 'VR 단추는 지원될 때만 드러난다');
  assert.match(html, /id="look-left"[^>]*aria-label="왼쪽 둘러보기"/);
  assert.match(html, /id="look-right"[^>]*aria-label="오른쪽 둘러보기"/);
  assert.match(html, /<button id="prop-exec-btn" class="sr-action hidden" type="button"><\/button>/);
  assert.match(html, /<div id="tension-bar" class="tension-bar" aria-hidden="true"><\/div>/);
  assert.match(html, /<div id="tension-tint" class="tension-tint" aria-hidden="true"><\/div>/);
  assert.match(html, /<button id="btn-docs-ok" class="btn-gold btn-small" type="button">서류 확인<\/button>/);
  assert.match(html, /<button id="btn-voice-skip" class="link-skip" type="button">마이크 없이 서류 건네기<\/button>/);

  const card = html.slice(html.indexOf('<section id="complete-card"'), html.indexOf('</section>', html.indexOf('<section id="complete-card"')));
  assert.match(card, /<h2 id="done-title" tabindex="-1">첫 해외영업 실전 근무를 마쳤습니다<\/h2>/);
  assert.match(card, /<button id="btn-replay" class="btn-gold" type="button">다시 체험하기<\/button>/);
  assert.match(card, /<button id="btn-replay-rush" class="btn-ghost" type="button">마감 러시로 도전<\/button>/);
  assert.match(card, /<a id="btn-reserve-path" class="btn-reserve" href="\/reserve\/path\/\?from=path-trade-vr&amp;lang=ko">2027년 2월 출시 사전예약<\/a>/);
  assert.match(card, /<a id="btn-switch-hotel" class="job-switch-link" href="\/path\/workday\/">호텔 프런트 실사 VR 체험하기<\/a>/);
  assert.ok(card.indexOf('btn-switch-hotel') > card.indexOf('btn-reserve-path'), '호텔 링크는 사전예약 아래 보조 링크');
  assert.match(card, /<div class="notice">체험 시안 \| 2027년 2월 정식 출시 예정<\/div>/);
  assert.equal(pilot.complete.notice, '체험 시안 | 2027년 2월 정식 출시 예정');

  // Every id the app looks up exists in the page.
  const app = code('src/app.mjs');
  const ids = [...new Set([...app.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map((m) => m[1]))];
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), `없는 요소: #${id}`);
});

test('효과음: 전화벨, 긴장 맥박, 배지 차임, 승인 도장, 전화기 확인음이 모두 마스터 음량을 거친다', async () => {
  const src = code('src/sfx_vr.mjs').replace(/\r\n/g, '\n');
  assert.equal((src.match(/\.connect\(c\.destination\)/g) || []).length, 0, '스피커 직결 효과음이 없다');
  const fns = ['playPhoneRing', 'playTensionPulse', 'playBadge', 'playStamp', 'playPhoneClick', 'playPaper', 'playTap', 'playWarn', 'playSuccess', 'startAmbience'];
  for (const fn of fns) {
    const start = src.indexOf(`function ${fn}()`);
    assert.notEqual(start, -1, `${fn} 선언 없음`);
    const end = src.indexOf('\n  }\n', start);
    const body = src.slice(start, end);
    assert.match(body, /outNode\(\)/, `${fn}은 마스터 음량으로`);
    assert.doesNotMatch(body, /destination/, `${fn}은 바로 스피커로 가지 않는다`);
  }
  const { createVrSfx } = await import('../src/sfx_vr.mjs');
  const sfx = createVrSfx();
  for (const fn of fns) assert.doesNotThrow(() => sfx[fn](), `${fn}: 오디오가 없는 곳에서도 조용히 넘어간다`);
  assert.equal(sfx.setMuted(true), true);
  const app = code('src/app.mjs');
  assert.match(app, /sounds: \{ phone: 'playPhoneClick'/);
  assert.match(app, /stamp: 'playStamp' \}/);
});

test('접근성 대비: 화살표, 상단 단추, 진행 칩, 잠긴 주문, 배지 칩, 사전예약 링크, 직무 탭, 조건 칩이 4.5:1을 넘고 팔레트가 맞다', () => {
  const css = read('style.css');
  assert.match(css, /background: #0a0a0a;/, '딥 슬레이트 네이비 바탕');
  assert.match(css, /--gold: #fed027;/, '웜 브라스 골드');
  assert.match(css, /--ink: #ffffff;/, '크림 아이보리');
  const navy = hexRgb('#0a0a0a');
  const walls = [[255, 255, 255], [246, 242, 233], [128, 128, 128], [0, 0, 0]];
  for (const sel of ['.edge-arrow', '.mini', '.voice-label', '.link-skip']) {
    const b = cssBlock(css, sel);
    const bg = cssColor(b, 'background');
    const fg = cssColor(b, 'color');
    for (const wall of walls) {
      const base = over(bg.rgb, bg.a, wall);
      const text = over(fg.rgb, fg.a, base);
      assert.ok(ratio(text, base) >= 4.5, `${sel} 대비 ${ratio(text, base).toFixed(2)} (벽 ${wall})`);
    }
  }
  const chipBox = cssColor(cssBlock(css, '.progress-chips'), 'background');
  for (const sel of ['.progress-chips .chip', '.progress-chips .chip.is-done', '.progress-chips .chip.is-now']) {
    const fg = cssColor(cssBlock(css, sel)).rgb;
    for (const wall of walls) {
      const base = over(chipBox.rgb, chipBox.a, wall);
      assert.ok(ratio(fg, base) >= 4.5, `${sel} 대비 ${ratio(fg, base).toFixed(2)} (벽 ${wall})`);
    }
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
    ['.erp-hint', 'color'],
    ['.mode-opt', 'color'],
    ['.job-tab', 'color'],
    ['.job-tab.is-active', 'color'],
    ['.job-switch-link', 'color'],
    ['.perk-chip', 'color']
  ]) {
    const blk = cssBlock(css, sel);
    const fg = cssColor(blk, prop).rgb;
    if (/background:\s*#[0-9a-fA-F]{6}/.test(blk)) {
      const solidBg = cssColor(blk, 'background').rgb;
      assert.ok(ratio(fg, solidBg) >= 4.5, `${sel} 솔리드 대비 ${ratio(fg, solidBg).toFixed(2)}`);
      continue;
    }
    let bgOverPanel = panel;
    if (/background:\s*rgba/.test(blk)) {
      const selfBg = cssColor(blk, 'background');
      bgOverPanel = over(selfBg.rgb, selfBg.a, panel);
    }
    assert.ok(ratio(fg, bgOverPanel) >= 4.5, `${sel} 대비 ${ratio(fg, bgOverPanel).toFixed(2)}`);
    assert.ok(ratio(fg, navy) >= 4.5, `${sel} 어두운 바탕 대비`);
  }
  assert.ok(ratio(hexRgb('#0a0a0a'), hexRgb('#fed027')) >= 4.5, '브라스 단추 위 네이비 글자');
  const pressed = cssBlock(css, ".perk-chip[aria-pressed='true']");
  const pressedBg = cssColor(pressed, 'background');
  assert.ok(ratio(cssColor(pressed).rgb, over(pressedBg.rgb, pressedBg.a, panel)) >= 4.5, '켜진 조건 칩 글자');
  assert.ok(ratio(hexRgb('#ffffff'), navy) >= 7, '네이비 위 아이보리 본문');
});

test('카본 교차 검수 회귀: 보조키 화살표 차단, 모델 실패 알림, 토글 aria 일관성, 완료 포커스, XR maxWidth, 상단 safe-t', () => {
  const app = code('src/app.mjs');
  const mic = code('src/voice_mic.mjs');
  const stage = code('src/trade_stage.mjs');
  const css = read('style.css');
  assert.match(app, /if \(!job\.arrowsWithModifiers && \(e\.altKey \|\| e\.ctrlKey \|\| e\.metaKey\)\) return;/);
  assert.doesNotMatch(app, /arrowsWithModifiers: true/, '이 일터는 보조키와 함께 누른 화살표를 넘긴다');
  assert.match(app, /status === 'failed'[\s\S]*ui\.voiceCode = 'model-failed'/);
  assert.match(mic, /active\.code = 'model-failed';\s*if \(attachFailure === 'model'\)[^\n]*\s*else if \(attachFailure === 'notify'\) onModel\?\.\('failed'\);/);
  assert.match(mic, /attachFailure = 'notify',/, '알림이 기본값이다');
  assert.doesNotMatch(read('src/voice_mic.mjs'), /attachFailure/, '이 일터는 기본값을 쓴다');
  assert.match(app, /renderDebrief\(\);\s*if \(!job\.toastOverDone\) \$\('done-title'\)\?\.focus\(\);/);
  assert.doesNotMatch(app, /toastOverDone: true/);
  assert.match(stage, /g\.fillText\(b\.label,\s*x \+ bw \/ 2,\s*y \+ bh \/ 2,\s*squeeze\(maxW\)\);/);
  assert.match(stage, /g\.fillText\(captionText,\s*CAP_W \/ 2,\s*CAP_H \/ 2,\s*squeeze\(CAP_W - 96\)\);/);
  assert.match(css, /\.top-controls \{[^}]*top: calc\(16px \+ var\(--safe-t\)\);/);
  assert.match(css, /\.sr-action \{[^}]*top: calc\(14px \+ var\(--safe-t\)\);/);
  assert.match(css, /\.badge-toast \{[^}]*top: calc\(64px \+ var\(--safe-t\)\);/);
  assert.match(css, /\.erp-panel \{[^}]*left: 64px;/);
});

test('반응형과 겹침 방지: 자막은 도크 위로, 좁은 화면 규칙, 완료 카드 스크롤, 움직임 줄이기', () => {
  const css = read('style.css');
  const m = /body\.dock-on \.caption \{ bottom: calc\((\d+)px \+ var\(--safe-b\)\); \}/.exec(css);
  assert.ok(m && Number(m[1]) >= 220, '말하기 도크가 떠 있으면 자막은 그 위');
  assert.ok(code('src/app.mjs').includes("${voiceOn ? ' dock-on' : ''}"));
  assert.doesNotMatch(css, /body\.voice-on\s+\.caption/, '말하는 중에도 대리의 경고 자막을 숨기지 않는다');
  assert.match(css, /--safe-t:\s*env\(safe-area-inset-top,\s*0px\);/);
  assert.match(css, /\.complete-card \{[^}]*max-height: calc\(100dvh - 82px[^}]*overflow-y: auto;/);
  assert.match(css, /@media \(max-width: 720px\)[\s\S]*\.doc-card \{ width: calc\(100vw - 32px\);/);
  assert.match(css, /\.done-actions \.btn-reserve\s*\{[^}]*flex: 1 1 100%/);
  assert.match(css, /\.title-bar \{[^}]*width: min\(760px, calc\(100vw - 32px\)\);/);
  const narrow = css.slice(css.lastIndexOf('@media (max-width: 720px)'));
  assert.match(narrow, /\.progress-chips \{ left: 10px; max-width: calc\(100vw - 190px\);/, '좁은 화면에서 진행 칩이 상단 단추와 겹치지 않는다');
  // 721~960px 태블릿 폭에서도 칩은 점으로 줄고 지금 사람 이름만 남는다(언어 6칸과 겹치지 않게)
  const tablet = css.slice(css.indexOf('@media (max-width: 960px)'), css.lastIndexOf('@media (max-width: 720px)'));
  assert.ok(css.indexOf('@media (max-width: 960px)') > 0 && tablet.length > 0, '칩 축약 분기는 960px부터');
  assert.match(tablet, /\.progress-chips \{ left: 10px; max-width: calc\(100vw - 430px\);/, '태블릿 폭에서 칩이 한 줄 언어 단추 앞에서 멈춘다');
  assert.match(tablet, /\.progress-chips \.chip \.chip-name \{ display: none; \}/);
  assert.match(tablet, /\.progress-chips \.chip\.is-now \.chip-name \{ display: block;[^}]*text-overflow: ellipsis;/, '지금 사람 이름만 남고 나머지는 점');
  assert.match(tablet, /\.progress-chips \.chip-dot \{ display: inline-block;/);
  assert.match(css, /\.progress-chips \.chip-dot \{ display: none; \}/, '넓은 화면은 이름 칩');
  assert.match(css, /\.job-switch \{[^}]*flex-wrap: wrap;/);
  assert.match(css, /html, body \{[^}]*overflow: hidden;/);
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /\.orb-ring \{ animation: none; \}/);
  assert.match(reduced, /\.tension-bar\.on \{ animation: none;/);
  assert.match(css, /\.case-said::before \{ content: '내가 한 말  '/);
  assert.match(css, /\.case-tip::before \{ content: '실무 현장 표현  '/);
  assert.doesNotMatch(css, /#ff0000|#f00\b|rgb\(255, 0, 0/i, '빨간 타이머 색은 쓰지 않는다');
});

test('음성 모듈: 로컬은 /speech/interview/, 홈페이지 공개 경로는 /path/interview/를 쓴다', () => {
  assert.equal(defaultSpeechBase({ location: { pathname: '/' } }), '/speech/interview/');
  assert.equal(defaultSpeechBase({ location: { pathname: '/path/trade/' } }), '/path/interview/');
  assert.equal(defaultSpeechBase({ location: { pathname: '/path/trade/index.html' } }), '/path/interview/');
  const app = code('src/app.mjs');
  assert.match(app, /if \(ui\.voiceListening \|\| ui\.voiceBusy \|\| ui\.activeVoiceToken\)[\s\S]*void voice\.cancel\(\)/, '건너뛰면 녹음을 안전하게 끊는다');
});

test('README: 실행 명령, 네 인물, 영상 16편, 배지, 시험 명령', () => {
  const readme = read('README.md');
  assert.match(readme, /node experiences\/path-trade-vr\/server\.mjs/);
  assert.match(readme, /node --test experiences\/path-trade-vr\/tests\/trade_pilot\.test\.mjs/);
  for (const word of ['박소연 팀장', '강민재 대리', '이안 바이어', '유나 바이어', '선적 마감 러시', '첫 해외영업 실전 근무를 마쳤습니다', '4298', 'EX-1202', 'EX-1204', 'EX-1302', 'EX-1402']) assert.ok(readme.includes(word), word);
  for (const rel of Object.values(pilot.posters)) assert.ok(readme.includes(path.basename(rel)), rel);
  for (const key of CLIP_KEYS) assert.ok(readme.includes(`assets/cinema/${key}.mp4`), key);
  for (const label of Object.values(pilot.badges)) assert.ok(readme.includes(label), label);
});

test('교차 검수 회귀(A1·A2): 이안 승인 건 외 다른 주문 번호 차단, 경고·재촉 중 기다림 시계 정지', () => {
  // A1: 이안 바이어에서 EX-1302 승인 뒤 EX-1301을 말하면 wrong-order로 되묻는다.
  const st1 = walkTo('c2_voice');
  const wrong = st1.submitVoice('EX-1301 해상 보충으로 진행하겠습니다');
  assert.equal(wrong.ok, false);
  assert.equal(wrong.match.reason, 'wrong-order');
  assert.equal(st1.snapshot().phase, 'c2_voice');
  const ok = st1.submitVoice('EX-1302 항공 특송으로 보충해 드리겠습니다');
  assert.equal(ok.ok, true);
  assert.equal(st1.snapshot().phase, 'c2_happy');

  // A2: 러시(13초)에서 7초에 EX-1202 경고를 듣는 7초 동안 기다림이 흐르지 않아, 끝난 뒤 바로 재촉이 터지지 않는다.
  const st2 = walkTo('c1_erp', { mode: 'rush' });
  st2.tick(7);
  assert.ok(st2.patience().ratio > 0.5 && st2.patience().ratio < 0.6);
  const w = st2.selectOrder('EX-1202');
  assert.equal(w.warn, true);
  st2.tick(7);
  assert.equal(st2.patience().waiting, false, '경고 영상이 나오는 동안에는 기다림이 멈춘다');
  assert.equal(st2.patience().ratio, 0);
  st2.clipEnded('t03w_minjae_warn');
  assert.equal(st2.patience().waiting, true);
  assert.ok(st2.patience().ratio < 0.6, '경고 7초가 빠져 고칠 여유가 그대로 남는다');

  // GA4: 이안 사과 단계에서 재촉 영상이 재생되는 동안에는 말하기 도크가 닫히고, 끝나면 다시 열린다.
  const st3 = walkTo('c2_apology');
  assert.equal(st3.snapshot().voiceOn, true);
  st3.tick(25);
  assert.equal(st3.triggerImpatience().ok, true);
  assert.equal(st3.snapshot().voiceOn, false, '재촉 영상 중에는 녹음 버튼이 닫힌다');
  st3.clipEnded('c2_impatient');
  assert.equal(st3.snapshot().voiceOn, true, '재촉 영상이 끝나면 말하기 도크가 다시 열린다');

  // GA8: 이안 사과만 음성으로 하고 세 건 승인 브리핑은 모두 건너뛰면 직접 브리핑 배지를 주지 않는다.
  const st4 = walkTo('c1_voice');
  st4.skipVoice();
  st4.clipEnded('t04_minjae_happy');
  st4.clipEnded('c2_in');
  st4.submitVoice(IAN_SORRY);
  st4.triggerProp('erp');
  st4.selectOrder('EX-1302');
  st4.triggerProp('stamp');
  st4.skipVoice();
  st4.clipEnded('c2_happy');
  st4.clipEnded('c3_in');
  st4.triggerProp('docs');
  st4.confirmDocs();
  st4.triggerProp('erp');
  st4.togglePerk('fta');
  st4.togglePerk('packaging');
  st4.selectOrder('EX-1402');
  st4.triggerProp('stamp');
  st4.skipVoice();
  st4.clipEnded('c3_happy');
  st4.clipEnded('t05_debrief');
  assert.equal(st4.snapshot().badges.includes('voiceBrief'), false, '승인 브리핑을 모두 건너뛰면 직접 브리핑 배지가 붙지 않는다');
  assert.equal(st4.buildDebrief().cases.every((c) => c.method === 'hand'), true);

  // GA3: 서류나 ERP 카드가 열리면 panel-open으로 자막이 카드 위쪽으로 올라가 겹치지 않는다.
  const css = read('style.css');
  assert.match(css, /body\.panel-open \.caption \{ top: calc\(62px \+ var\(--safe-t\)\); bottom: auto; \}/);
});

// ---------- language hint mode and the record card ----------
const i18n = await import('../src/i18n_hints.mjs');
const card = await import('../src/record_card.mjs');
const BANNED_ALL = ['·', '—', '추천', '적합', '합격', '검증', '보장', '점수', '등급', 'WebXR', 'Three.js', 'Whisper', 'WASM'];
// The same evaluative words in Chinese and Uzbek, plus the Chinese dash.
const BANNED_ZH_UZ = ['——', '推荐', '合格', '通过面试', '验证', '保证', '分数', '评分', '得分', '等级', 'tavsiya', 'baho', 'kafolat', 'daraja'];
const HINT_LANGS = ['mn', 'en', 'vi', 'zh', 'uz'];

test('다국어 힌트: 여섯 언어 공통 사전은 키가 같고 확정 문구 그대로다', () => {
  assert.deepEqual(i18n.LANGS, ['ko', 'mn', 'en', 'vi', 'zh', 'uz']);
  assert.deepEqual(i18n.LANG_BUTTONS, { ko: 'KO', mn: 'MN', en: 'EN', vi: 'VI', zh: 'ZH', uz: 'UZ' });
  const keys = Object.keys(i18n.COMMON_I18N.ko).sort();
  for (const lang of i18n.LANGS) assert.deepEqual(Object.keys(i18n.COMMON_I18N[lang]).sort(), keys, lang);
  assert.equal(i18n.COMMON_I18N.mn.tradeTab, 'Гадаад худалдаа');
  assert.equal(i18n.COMMON_I18N.en.saveRecord, 'Save record card');
  assert.equal(i18n.COMMON_I18N.vi.reserve, 'Đăng ký trước ra mắt 02/2027');
  assert.equal(i18n.COMMON_I18N.ko.methodHand, '직접 전달');
  assert.equal(i18n.COMMON_I18N.zh.tradeTab, '海外贸易');
  assert.equal(i18n.COMMON_I18N.zh.speakHintLabel, '试着用韩语这样说');
  assert.equal(i18n.COMMON_I18N.zh.notice, '体验预览 | 预计2027年2月正式上线');
  assert.equal(i18n.COMMON_I18N.zh.recordSavedCopied, '已保存卡片并复制链接');
  assert.equal(i18n.COMMON_I18N.uz.tradeTab, 'Eksport savdo');
  assert.equal(i18n.COMMON_I18N.uz.airportTab, 'Incheon roʻyxatga olish');
  assert.equal(i18n.COMMON_I18N.uz.reserve, '2027-yil fevral ochilishiga yozilish');
  assert.equal(i18n.COMMON_I18N.uz.methodHand, 'Qoʻlda topshirildi');
});

test('다국어 힌트: 자막이 있는 장면 13편 모두 몽골어, 영어, 베트남어, 중국어, 우즈베크어 번역이 있고 한국어 원문은 그대로다', () => {
  const spoken = Object.entries(pilot.clips).filter(([, c]) => c.caption).map(([k]) => k);
  assert.equal(spoken.length, 13);
  assert.deepEqual(Object.keys(i18n.CAPTION_I18N).sort(), [...spoken].sort());
  for (const key of spoken) {
    assert.deepEqual(Object.keys(i18n.CAPTION_I18N[key]), HINT_LANGS, `${key} 언어 순서`);
    for (const lang of HINT_LANGS) {
      const lines = i18n.captionLines(key, pilot.clips[key].caption, lang);
      assert.equal(lines.ko, pilot.clips[key].caption);
      assert.ok(lines.tr.length > (lang === 'zh' ? 8 : 10), `${key} ${lang}`);
      assert.equal(/[가-힣]/.test(lines.tr), false, `${key} ${lang} 한국어가 남음`);
    }
    assert.match(i18n.CAPTION_I18N[key].zh, /[一-鿿]/, `${key} 중국어 간체`);
    assert.equal(/[Ѐ-ӿ]/.test(i18n.CAPTION_I18N[key].uz), false, `${key} 우즈베크어는 라틴 표기`);
    assert.equal(i18n.captionLines(key, pilot.clips[key].caption, 'ko').tr, '');
  }
  assert.equal(i18n.CAPTION_I18N.c2_cold.en, 'Understood for now. However, if another issue occurs on the next delivery, we really cannot continue.');
  assert.equal(i18n.CAPTION_I18N.t03w_minjae_warn.vi, 'Khoan đã! Mã đó bị sai chính tả tên công ty phải không? Gửi thế sẽ bị giữ ở hải quan đấy. Kiểm tra lại giúp em!');
});

test('다국어 힌트: 언어 고르기, ?lang= 읽기와 링크 유지(ko는 생략)', () => {
  assert.equal(i18n.langFromSearch('?lang=mn'), 'mn');
  assert.equal(i18n.langFromSearch('?lang=xx'), 'ko');
  assert.equal(i18n.langFromSearch('?lang=uz'), 'uz');
  assert.equal(i18n.langFromSearch('?fast=1&lang=zh'), 'zh');
  assert.equal(i18n.normalizeLang('ZH'), 'zh');
  assert.equal(i18n.normalizeLang(' Uz '), 'uz');
  assert.equal(i18n.normalizeLang('zh-CN'), 'ko', '모르는 꼴은 한국어로');
  assert.equal(i18n.withLang('/path/workday/', 'en'), '/path/workday/?lang=en');
  assert.equal(i18n.withLang('/path/vr/?lang=vi', 'ko'), '/path/vr/');
  assert.equal(i18n.withLang('/path/vr/', 'zh'), '/path/vr/?lang=zh');
  assert.equal(i18n.withLang('/path/medical/?from=x#top', 'uz'), '/path/medical/?from=x&lang=uz#top');
});

test('다국어 힌트: 화면에 나오는 한국어 문구는 다섯 힌트 언어 모두 번역이 있다', () => {
  const lines = [
    ...Object.values(pilot.badges), pilot.complete.title, pilot.complete.methodVoice, pilot.complete.methodHand,
    ...pilot.cases.flatMap((c) => [
      ...Object.values(c.voice.reactionLabels), c.voice.voicePrompt, c.voice.voiceSkip, c.apologyPrompt, c.apologySkip, c.perkHint,
      c.docCard?.title, c.docCard?.confirm, ...(c.perks || []).map((p) => p.label),
      ...c.orders.flatMap((o) => [o.reason, o.status, /[가-힣]/.test(o.note) ? o.note : ''])
    ]),
    ...Object.values(PROP_ACTIONS), '요청서 확인하기', hintText('docs', 'c1'), hintText('docs', 'c3'),
    ...['c1', 'c2', 'c3'].map(erpTitle), ...CHIPS,
    ...Object.values(VOICE_STATUS).filter((v) => !v.includes('EX-1204')), '승인한 EX-1302 건으로 다시 말씀해 주세요',
    '기본 근무', '선적 마감 러시', '출근하기', '마감 러시로 도전', '기본 근무로 돌아가기', '자막 켜기', '자막 끄기', '소리 켜기', '소리 끄기',
    '말하기 시작', '말하기 마침', '마이크 여는 중', '인식하는 중', '필수 조건', '획득 배지', '서울 강남 수출 회사, 세 건의 실전 무역 업무',
    '호텔 프런트 실사 VR 체험하기', '근무 시간 1분 5초', '소요 시간 15초', '승인 EX-1204 서류 일치', '이안 바이어 응대를 마쳤어요'
  ].filter(Boolean);
  for (const lang of HINT_LANGS) {
    for (const ko of lines) {
      const out = i18n.tr(lang, ko);
      assert.notEqual(out, ko, `${lang} 번역 없음: ${ko}`);
      assert.equal(/[가-힣]/.test(out), false, `${lang} 번역에 한국어가 남음: ${out}`);
    }
  }
  for (const lang of HINT_LANGS) assert.deepEqual(Object.keys(i18n.TEXT_I18N[lang]), Object.keys(i18n.TEXT_I18N.mn), `${lang} 화면 문구 키`);
  const chips = progressChips(walkTo('c1_erp').snapshot());
  assert.equal(i18n.tr('en', chips.label), '2 / 4  Kang Minjae');
  assert.equal(i18n.tr('zh', chips.label), '2 / 4  Kang Minjae');
  assert.equal(i18n.tr('en', progressChips(walkTo('debrief_speak').snapshot()).label), '4 / 4  Team Lead Park Soyeon wrap-up');
  assert.equal(i18n.tr('zh', progressChips(walkTo('debrief_speak').snapshot()).label), '4 / 4  组长 Park Soyeon 总结');
  assert.equal(i18n.tr('uz', progressChips(walkTo('debrief_speak').snapshot()).label), '4 / 4  Jamoa rahbari Park Soyeon yakuni');
  assert.equal(i18n.tr('en', '승인 EX-1302 항공 특송 긴급 보충'), 'Approved EX-1302 Express air resupply');
  assert.equal(i18n.tr('zh', '승인 EX-1302 항공 특송 긴급 보충'), '已批准 EX-1302 航空快递紧急补货');
  assert.equal(i18n.tr('uz', '승인 EX-1204 서류 일치'), 'EX-1204 tasdiqlandi Hujjatlar mos');
  assert.equal(i18n.tr('zh', '근무 시간 1분 5초'), '工作时长 1分5秒');
  assert.equal(i18n.tr('uz', '소요 시간 15초'), 'Vaqt 15 soniya');
  assert.equal(i18n.tr('zh', '이안 바이어 응대를 마쳤어요'), '已完成对买家 Ian 的接待');
  assert.equal(i18n.tr('zh', '강민재 대리 응대를 마쳤어요'), '已完成对 Kang Minjae 的接待');
  assert.equal(i18n.tr('uz', '유나 바이어 응대를 마쳤어요'), 'Xaridor Yuna bilan ish yakunlandi');
  assert.equal(i18n.tr('uz', '박소연 팀장'), 'Jamoa rahbari Park Soyeon');
  assert.equal(i18n.formatDuration('zh', 65), '1分5秒');
  assert.equal(i18n.formatDuration('zh', 40), '40秒');
  assert.equal(i18n.formatDuration('uz', 125), '2 daqiqa 5 soniya');
  for (const c of pilot.cases) for (const lang of HINT_LANGS) assert.ok(i18n.tipTranslation(lang, c.id), `${c.id} ${lang}`);
});

test('다국어 힌트: 말하기 도우미는 ko에서 숨고, 모국어에서는 안내와 예시 한국어 한 줄을 보여 주며 그 한 줄로 실제 응대가 이어진다', () => {
  const c1 = walkTo('c1_voice').snapshot();
  assert.equal(i18n.voiceHintView('ko', c1, pilot), null);
  const en = i18n.voiceHintView('en', c1, pilot);
  assert.equal(en.label, 'Try saying in Korean');
  assert.equal(en.example, `예시 한국어: ${kase.voice.tip}`);
  assert.ok(en.guide && en.exampleTr);
  const ianApology = i18n.voiceHintView('mn', walkTo('c2_apology').snapshot(), pilot);
  assert.ok(ianApology.example.includes('죄송합니다') && !ianApology.example.includes('EX-1302'));
  assert.equal(walkTo('c2_apology').submitVoice(ianApology.example.slice(i18n.EXAMPLE_PREFIX.length)).ok, true);
  const st1301 = walkTo('c2_erp');
  st1301.triggerProp('erp');
  st1301.selectOrder('EX-1301');
  st1301.triggerProp('stamp');
  const h1301 = i18n.voiceHintView('en', st1301.snapshot(), pilot);
  assert.ok(h1301.example.includes('EX-1301') && !h1301.example.includes('EX-1302'));
  const zh1301 = i18n.voiceHintView('zh', st1301.snapshot(), pilot);
  assert.ok(zh1301.example.includes('EX-1301') && zh1301.exampleTr.includes('EX-1301'));
  const uz1301 = i18n.voiceHintView('uz', st1301.snapshot(), pilot);
  assert.ok(uz1301.exampleTr.includes('EX-1301') && !/[가-힣]/.test(uz1301.exampleTr));
  assert.equal(st1301.submitVoice(h1301.example.slice(i18n.EXAMPLE_PREFIX.length)).ok, true);
  assert.equal(i18n.COMMON_I18N.en.micBusy, 'Recognizing');
  // Chinese and Uzbek get the same helper: their own label, guide and meaning under the Korean line.
  const zh = i18n.voiceHintView('zh', c1, pilot);
  assert.equal(zh.label, '试着用韩语这样说');
  assert.equal(zh.example, `예시 한국어: ${kase.voice.tip}`);
  assert.match(zh.guide, /[一-鿿]/);
  assert.match(zh.exampleTr, /EX-1204/);
  const uzApology = i18n.voiceHintView('uz', walkTo('c2_apology').snapshot(), pilot);
  assert.equal(uzApology.label, 'Koreys tilida shunday aytib koʻring');
  assert.equal(uzApology.guide, 'Avval samimiy uzr soʻrang');
  assert.ok(uzApology.example.includes('죄송합니다') && uzApology.exampleTr && !/[가-힣]/.test(uzApology.exampleTr));
  assert.equal(i18n.voiceHintView('vi', walkTo('c1_erp').snapshot(), pilot), null);
  assert.equal(walkTo('c1_voice').submitVoice(kase.voice.tip).ok, true);
  assert.equal(walkTo('c2_apology').submitVoice(ian.voice.tip).ok, true);
  assert.equal(walkTo('c3_voice').submitVoice(yuna.voice.tip).ok, true);
});

test('다국어 힌트와 기록 카드: 새 모듈 문구에 금지 표현, 가운뎃점, 줄표, 기술 용어, 기기 음성이 없다', () => {
  const blobs = [
    i18n.allTranslatedText().join('\n'),
    allLiterals(code('src/i18n_hints.mjs')).join('\n'),
    allLiterals(code('src/record_card.mjs')).join('\n'),
    allLiterals(code('src/app.mjs')).join('\n')
  ];
  for (const blob of blobs) for (const bad of BANNED_ALL) assert.equal(blob.includes(bad), false, `금지 표현: ${bad}`);
  for (const blob of blobs) for (const bad of BANNED_ZH_UZ) assert.equal(blob.toLowerCase().includes(bad.toLowerCase()), false, `중국어·우즈베크어 금지 표현: ${bad}`);
  // Uzbek uses the modifier letters, never a straight or curly quote, inside its words.
  const uzLines = [...Object.values(i18n.COMMON_I18N.uz), ...Object.values(i18n.TEXT_I18N.uz), ...Object.values(i18n.CAPTION_I18N).map((r) => r.uz)];
  for (const line of uzLines) assert.equal(/[A-Za-z]['‘’`][A-Za-z]/.test(line), false, `우즈베크어 따옴표: ${line}`);
  for (const rel of ['src/i18n_hints.mjs', 'src/record_card.mjs']) assert.equal(DEVICE_VOICE.test(read(rel)), false, rel);
  assert.equal(/\bfetch\(|XMLHttpRequest|sendBeacon/.test(code('src/record_card.mjs')), false);
  for (const [, spec] of (read('src/record_card.mjs') + read('src/i18n_hints.mjs')).matchAll(/from '(\.\.\/[^']+)'/g)) assert.ok(spec.startsWith('../../path-vr-shared/'), `공용 엔진 말고는 폴더 밖 모듈을 불러오지 않는다: ${spec}`);
});

function completedView(mode = 'standard') {
  const st = shift({ mode });
  for (const p of ROUTE_ORDER) { ROUTE[p](st); st.tick(3); }
  return debriefView(st.buildDebrief(), pilot);
}

test('기록 카드 모델: 딥 네이비와 웜 브라스, 일터 이름, 날짜, 근무 모드, 배지, 세 건 요약, 바닥글', () => {
  const view = completedView('rush');
  const ko = card.buildRecordCardModel({ job: 'trade', debriefView: view, lang: 'ko', dateText: '2026.12.07' });
  assert.equal(ko.width, 1080);
  assert.equal(ko.height, 1350);
  assert.equal(ko.title, '해외영업과 무역 실전 체험 기록');
  assert.deepEqual(ko.meta, ['2026.12.07', '선적 마감 러시', `소요 시간 ${view.total}`]);
  assert.deepEqual(ko.badges, view.badges);
  assert.deepEqual(ko.items.map((i) => i.name), ['강민재 대리', '이안 바이어', '유나 바이어']);
  assert.deepEqual(ko.items.map((i) => i.reaction), ['다급함에서 안도로', '강한 항의에서 신뢰로', '세심한 요청에서 본 발주로']);
  assert.match(ko.items[0].result, /^승인 EX-1204/);
  assert.match(ko.items[1].result, /^승인 EX-1302/);
  assert.deepEqual(ko.footer, ['실전 일터 체험 기록 | synk.im/path/vr/', '체험 시안 | 2027년 2월 정식 출시 예정']);
  assert.equal(ko.filename, 'synk-path-trade-20261207.png');
  assert.equal(ko.theme.bgTop, '#0b0b0b');
  assert.equal(ko.theme.bgBottom, '#0a0a0a');
  assert.equal(ko.theme.accent, '#fed027');
  const vi = card.buildRecordCardModel({ job: 'trade', debriefView: view, lang: 'vi', dateText: '2026.12.07' });
  assert.equal(vi.title, 'Nhật ký ca làm xuất nhập khẩu');
  assert.match(vi.items[0].result, /^Đã duyệt EX-1204/);
  assert.equal(vi.items[2].name, 'Khách hàng Yuna');
  const zh = card.buildRecordCardModel({ job: 'trade', debriefView: view, lang: 'zh', dateText: '2026.12.07' });
  assert.equal(zh.title, '海外贸易实景体验记录');
  assert.deepEqual(zh.items.map((i) => i.name), ['Kang Minjae', '买家 Ian', '买家 Yuna']);
  assert.deepEqual(zh.items.map((i) => i.reaction), ['从着急到安心', '从强烈不满到信任', '从细致要求到正式下单']);
  assert.match(zh.items[0].result, /^批准 EX-1204/);
  assert.equal(zh.meta[2], `用时 ${i18n.durationText('zh', view.total)}`);
  assert.deepEqual(zh.footer, ['实景职场体验记录 | synk.im/path/vr/', '体验预览 | 预计2027年2月正式上线']);
  assert.match(zh.items[0].said, /[가-힣]/, '내가 한 한국어 문장은 그대로');
  const uz = card.buildRecordCardModel({ job: 'trade', debriefView: view, lang: 'uz', dateText: '2026.12.07' });
  assert.equal(uz.title, 'Eksport savdo amaliy tajriba yozuvi');
  assert.deepEqual(uz.items.map((i) => i.name), ['Kang Minjae', 'Xaridor Ian', 'Xaridor Yuna']);
  assert.match(uz.items[1].result, /^Tasdiqlandi EX-1302/);
  assert.equal(uz.footer[1], 'Sinov versiyasi | 2027-yil fevralda rasmiy ochiladi');
  assert.equal(card.buildRecordCardModel({ job: 'hotel', debriefView: view, lang: 'zh', dateText: '2026.12.07' }).title, '酒店前台实景体验记录');
  assert.equal(card.buildRecordCardModel({ job: 'hotel', debriefView: view, lang: 'uz', dateText: '2026.12.07' }).title, 'Mehmonxona amaliy tajriba yozuvi');
  // Hotel room lines in the shared card module.
  const roomView = { guests: [{ id: 'g1', name: '김준호', room: '901호 업그레이드', spoken: [] }, { id: 'g2', name: '박태준', room: '802호', spoken: [] }] };
  assert.deepEqual(card.buildRecordCardModel({ job: 'hotel', debriefView: roomView, lang: 'zh', dateText: '2026.12.07' }).items.map((i) => i.result), ['分配 901号房 升级', '分配 802号房']);
  assert.deepEqual(card.buildRecordCardModel({ job: 'hotel', debriefView: roomView, lang: 'uz', dateText: '2026.12.07' }).items.map((i) => i.result), ['901-xona yuqori toifa', '802-xona']);
  for (const lang of i18n.LANGS) {
    const m = card.buildRecordCardModel({ job: 'trade', debriefView: view, lang, dateText: '2026.12.07' });
    const text = card.modelText(m).join('\n');
    for (const bad of BANNED_ALL) assert.equal(text.includes(bad), false, `${lang} 금지 표현 ${bad}`);
    for (const bad of BANNED_ZH_UZ) assert.equal(text.toLowerCase().includes(bad.toLowerCase()), false, `${lang} 금지 표현 ${bad}`);
    for (const item of m.items) assert.ok([...item.said].length <= card.SAID_MAX + 2, '말줄임');
    if (lang !== 'ko') for (const line of [m.title, ...m.badges, ...m.items.map((i) => i.reaction)]) assert.equal(/[가-힣]/.test(line), false, `${lang} 카드에 한국어가 남음: ${line}`);
  }
  // Chinese and Uzbek need a font that has their letters on the canvas.
  const cardSrc = code('src/record_card.mjs');
  for (const face of ['"Noto Sans SC"', '"Microsoft YaHei"', '"PingFang SC"']) {
    assert.match(cardSrc, new RegExp(`const FONT = '[^']*${face}`), `FONT ${face}`);
    assert.match(cardSrc, new RegExp(`const LATIN = '[^']*${face}`), `LATIN ${face}`);
  }
  const st = shift();
  for (const p of ROUTE_ORDER) {
    if (p === 'c1_happy') st.skipVoice();
    else ROUTE[p](st);
  }
  assert.equal(st.snapshot().phase, 'complete');
  const quiet = card.buildRecordCardModel({ job: 'trade', debriefView: debriefView(st.buildDebrief(), pilot), lang: 'en', dateText: '2026.12.07' });
  assert.equal(quiet.items[0].said, 'Handed over');
});

function fakeCanvasDoc() {
  const calls = [];
  const ctx = new Proxy({
    font: '16px x',
    measureText(s) { const px = Number(/(\d+)px/.exec(this.font)?.[1] || 16); return { width: [...String(s)].length * px * 0.55 }; },
    fillText(text, x, y, maxWidth) { calls.push({ text, x, y, maxWidth, align: this.textAlign }); },
    createLinearGradient() { return { addColorStop() {} }; }
  }, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
  const anchors = [];
  const doc = {
    fonts: { ready: Promise.resolve() },
    body: { append(a) { anchors.push(a); } },
    createElement(tag) {
      if (tag === 'canvas') return { width: 0, height: 0, getContext: () => ctx, toBlob: (cb, type) => cb({ type, size: 1 }) };
      return { tag, style: {}, clicked: 0, click() { this.clicked += 1; }, remove() {} };
    }
  };
  return { doc, calls, anchors };
}

test('기록 카드 그리기와 저장: 모든 글은 최대 폭 안에, PNG는 synk-path-trade-YYYYMMDD.png로', async () => {
  const view = completedView('rush');
  for (const lang of i18n.LANGS) {
    const { doc, calls } = fakeCanvasDoc();
    const canvas = card.renderRecordCardCanvas(card.buildRecordCardModel({ job: 'trade', debriefView: view, lang, dateText: '2026.12.07' }), doc);
    assert.equal(canvas.width, 1080);
    assert.equal(canvas.height, 1350);
    for (const c of calls) {
      assert.ok(Number.isFinite(c.maxWidth) && c.maxWidth > 0, `최대 폭 없음: ${c.text}`);
      const left = c.align === 'center' ? c.x - c.maxWidth / 2 : c.x;
      assert.ok(left >= 0 && left + c.maxWidth <= 1080, `가로 넘침: ${c.text}`);
      assert.ok(c.y > 0 && c.y < 1350, `세로 넘침: ${c.text}`);
    }
    // A long title wraps onto two lines, so read the drawn lines back as one text.
    const drawn = calls.map((c) => c.text).join(' ');
    if (lang === 'zh') assert.ok(drawn.includes('海外贸易实景体验记录') && drawn.includes('实景职场体验记录 | synk.im/path/vr/'), 'zh 카드 제목과 바닥글');
    if (lang === 'uz') assert.ok(drawn.includes('Eksport savdo amaliy tajriba yozuvi') && drawn.includes('Sinov versiyasi | 2027-yil fevralda rasmiy ochiladi'), 'uz 카드 제목과 바닥글');
  }
  // Chinese and Uzbek cards save as PNG too.
  for (const lang of ['zh', 'uz']) {
    const { doc: d, anchors: a } = fakeCanvasDoc();
    const m = card.buildRecordCardModel({ job: 'trade', debriefView: view, lang, dateText: '2026.12.07' });
    const r = await card.downloadRecordCard(m, m.filename, { doc: d, urlApi: { createObjectURL: (b) => { assert.equal(b.type, 'image/png'); return `blob:${lang}`; }, revokeObjectURL() {} } });
    assert.deepEqual(r, { ok: true, filename: 'synk-path-trade-20261207.png' });
    assert.equal(a[0].href, `blob:${lang}`);
  }
  const { doc, anchors } = fakeCanvasDoc();
  const revoked = [];
  const urlApi = { createObjectURL: () => 'blob:t', revokeObjectURL: (u) => revoked.push(u) };
  const model = card.buildRecordCardModel({ job: 'trade', debriefView: view, lang: 'en', dateText: '2026.12.07' });
  const res = await card.downloadRecordCard(model, model.filename, { doc, urlApi });
  assert.deepEqual(res, { ok: true, filename: 'synk-path-trade-20261207.png' });
  assert.equal(anchors[0].download, 'synk-path-trade-20261207.png');
  assert.equal(anchors[0].clicked, 1);
  await new Promise((r) => setTimeout(r, 1600));
  assert.deepEqual(revoked, ['blob:t']);
});

test('화면 틀: 언어 선택기, 직무 탭 6종, OG 메타, 2단 자막, 말하기 도우미, 체험 기록 저장 및 공유 단추', () => {
  const html = read('index.html');
  assert.match(html, /property="og:image" content="https:\/\/synk\.im\/path\/vr\/assets\/og\/og-trade\.png"/);
  assert.match(html, /href="style\.css\?v=\d+"/);
  assert.match(html, /src="src\/app\.mjs\?v=\d+"/);
  const top = html.slice(html.indexOf('<div class="top-controls">'), html.indexOf('role="toolbar"'));
  assert.match(top, /<div id="lang-switch" class="lang-switch" role="group" aria-label="언어 선택">/);
  for (const [code, label] of [['ko', 'KO'], ['mn', 'MN'], ['en', 'EN'], ['vi', 'VI'], ['zh', 'ZH'], ['uz', 'UZ']]) {
    assert.match(top, new RegExp(`data-lang="${code}" aria-pressed="(true|false)"[^>]*>${label}</button>`));
  }
  assert.equal((top.match(/class="lang-opt"/g) || []).length, 6, '언어 단추 여섯 개');
  assert.match(top, /data-lang="zh" aria-pressed="false" lang="zh-Hans">ZH<\/button>/);
  assert.match(top, /data-lang="uz" aria-pressed="false" lang="uz">UZ<\/button>/);
  // One cache token per module across every place that loads it.
  const appTok = /src="src\/app\.mjs\?v=(\d+)"/.exec(html)[1];
  assert.equal(appTok, '6');
  const appSrc = code('src/app.mjs');
  const cardSrc = code('src/record_card.mjs');
  const tokens = (src, name) => [...src.matchAll(new RegExp(`from '\\./${name.replace('.', '\\.')}(\\?v=\\d+)?'`, 'g'))].map((m) => m[1] || '');
  assert.deepEqual(tokens(appSrc, 'i18n_hints.mjs'), ['?v=5']);
  assert.deepEqual(tokens(cardSrc, 'i18n_hints.mjs'), ['?v=5']);
  assert.deepEqual(tokens(appSrc, 'record_card.mjs'), ['?v=3']);
  for (const f of ['src/trade_ui.mjs', 'src/trade_stage.mjs', 'src/trade_state.mjs', 'src/voice_mic.mjs', 'src/sfx_vr.mjs']) {
    assert.deepEqual(tokens(read(f), 'i18n_hints.mjs').filter((t) => t !== '?v=5'), [], `${f}가 다른 토큰으로 사전을 부른다`);
    assert.deepEqual(tokens(read(f), 'record_card.mjs').filter((t) => t !== '?v=3'), [], `${f}가 다른 토큰으로 카드를 부른다`);
  }
  assert.match(appSrc, /const htmlLang = \(code\) => \(code === 'zh' \? 'zh-Hans' : code\);/);
  assert.match(appSrc, /document\.documentElement\.lang = htmlLang\(L\);/);
  const nav = /<nav class="job-switch" aria-label="직무 선택">([\s\S]*?)<\/nav>/.exec(html)[1];
  assert.match(nav, /<a class="job-tab" href="\/path\/vr\/" data-job="hub">일터 로비<\/a>/);
  assert.match(nav, /<a class="job-tab" href="\/path\/medical\/" data-job="medical">의료 코디네이터<\/a>/);
  assert.match(nav, /<a class="job-tab" href="\/path\/kbeauty\/" data-job="kbeauty">K-뷰티 어드바이저<\/a>/);
  assert.match(nav, /<a class="job-tab" href="\/path\/cafe\/" data-job="cafe">카페 바리스타<\/a>/);
  assert.match(nav, /<a class="job-tab" href="\/path\/startup\/" data-job="startup">IT 스타트업 오피스<\/a>/);
  assert.match(nav, /<a class="job-tab" href="\/path\/airport\/" data-job="airport">인천공항 체크인<\/a>/);
  assert.equal((nav.match(/class="job-tab/g) || []).length, 8);
  assert.ok(html.indexOf('id="voice-hint-box"') > html.indexOf('id="voice-prompt"'));
  const actions = html.slice(html.indexOf('class="done-actions"'), html.indexOf('</div>', html.indexOf('class="done-actions"')));
  assert.match(actions, /<button id="btn-save-record" class="btn-ghost" type="button">체험 기록 저장<\/button>/);
  assert.match(actions, /<button id="btn-share-record" class="btn-ghost btn-share" type="button">/);
  assert.equal(typeof card.shareRecordCard, 'function');
  assert.match(code('src/app.mjs'), /if \(ui\.sharing \|\| !ui\.recordView\)/, 'C1: 중복 공유 잠금');
  assert.equal(i18n.COMMON_I18N.ko.recordShared, '체험 기록 카드를 공유했습니다', 'C3: 합쇼체 통일');
  assert.equal(i18n.COMMON_I18N.ko.recordSavedCopied, '카드를 저장하고 링크를 복사했습니다', 'C3: 합쇼체 통일');
  assert.match(html, /<a id="btn-other-jobs" class="job-switch-link" href="\/path\/vr\/">다른 일터 체험 보러 가기<\/a>/);
  const css = read('style.css');
  assert.match(css, /\.caption \.cap-tr \{[^}]*color: #fed027;[^}]*font-size: 0\.9em;/);
  const app = code('src/app.mjs');
  assert.match(app, /history\.replaceState\(/);
  assert.match(app, /withLang\(a\.dataset\.href, L\)/);
  assert.match(app, /if \(L !== 'ko' && !ui\.captions && !ui\.captionsChosen\) setCaptions\(true, \{ auto: true \}\);/);
  assert.match(app, /make\('p', 'case-tip-tr', meaning\)/);
  assert.match(app, /buildRecordCardModel\(\{ job: app\.job\.key,/);
  assert.match(app, /key: 'trade',/);
  const lin = (c) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const blend = (fg, a, bg) => fg.map((v, i) => v * a + bg[i] * (1 - a));
  const bgA = Number(/\.lang-switch \{[^}]*background: rgba\(11, 11, 11, ([\d.]+)\)/.exec(css)[1]);
  for (const film of [[255, 255, 255], [0, 0, 0]]) {
    const base = blend([11, 11, 11], bgA, film);
    assert.ok(ratio([0xd4, 0xd4, 0xd4], base) >= 4.5, '언어 단추 글자');
    assert.ok(ratio([0x0a, 0x0a, 0x0a], [0xff, 0xff, 0xff]) >= 4.5, '고른 언어 단추 글자');
  }
  // Narrow screens: language buttons go under caption and sound so the progress chips keep their room.
  assert.match(css, /@media \(max-width: 720px\) \{\s*\/\*[^*]*\*\/\s*\.top-controls \{ flex-direction: column-reverse;/);
  assert.match(css, /body\.panel-open \.caption \{ top: calc\(104px \+ var\(--safe-t\)\);/);
  // Six language buttons on the narrow second row (about 196px wide, down to 92px): hints and toasts start below them.
  const narrowTop = css.slice(css.indexOf('@media (max-width: 720px)'));
  assert.match(narrowTop, /\.lang-opt \{ min-width: 30px; padding: 0 5px; font-size: 11px; \}/);
  assert.match(narrowTop, /\.hint, \.badge-toast \{ top: calc\(100px \+ var\(--safe-t\)\); \}/);
  assert.match(html, /href="style\.css\?v=5"/);
  assert.match(app, /orb\.setAttribute\('aria-label', label\);/);
  assert.match(app, /b\.setAttribute\('aria-label', app\.ui\.lang === 'ko' \? view\.orderLabel\(o\) : app\.orderLabel\(o\)\);[\s\S]*app\.orderLabel = \(o\) => \[o\.no, T\(o\.status\), T\(o\.note\)\]\.filter\(Boolean\)\.join\(' '\);/);
});
