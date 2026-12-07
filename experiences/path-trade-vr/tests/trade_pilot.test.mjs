import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import {
  createTradeState,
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
  captionText,
  caseToast,
  currentPropAction,
  debriefView,
  progressChips,
  shortcutProp,
  shouldRingRushPhone,
  tensionLevel,
  voiceStatusText,
  xrPanelSpec
} from '../src/trade_ui.mjs';
import { createTradeServer, parseRange, resolveRequestPath } from '../server.mjs';
import { defaultSpeechBase } from '../src/voice_mic.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const pilot = JSON.parse(read('data/trade_pilot.json'));
const kase = pilot.cases[0];
const voiceOpts = { keywords: kase.voice.keywords, minHangul: kase.voice.minHangul, target: kase.voice.target, wrongOrders: kase.voice.wrongOrders };

// Every quoted literal ('', "", or a template string that may span lines).
function allLiterals(src) {
  const re = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g;
  return src.match(re) || [];
}

// The device voice words are assembled so this test file never contains them.
const DEVICE_VOICE = new RegExp(['speech', 'Synthesis'].join('') + '|' + ['Speech', 'Synthesis', 'Utterance'].join(''), 'i');
const SRC_FILES = ['src/app.mjs', 'src/trade_ui.mjs', 'src/trade_stage.mjs', 'src/trade_state.mjs', 'src/voice_mic.mjs', 'src/sfx_vr.mjs'];
const CLIP_KEYS = ['t01_orient', 't02_handover', 't03_minjae_in', 't03b_minjae_listen', 't03w_minjae_warn', 't04_minjae_happy'];

/** A shift driver with a controllable clock. */
function shift({ mode = 'standard' } = {}) {
  let t = 1_000_000;
  const st = createTradeState(pilot, { now: () => t });
  st.tick = (sec) => { t += sec * 1000; };
  st.mode = mode;
  return st;
}

// The plain path: phone, papers, ERP, EX-1204, stamp, own voice, relief, closing card.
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
  complete: (st) => st.clipEnded('t04_minjae_happy')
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

test('자료: 공간, 포스터, 벽, 네 소품 좌표가 네온 확정값 그대로다', () => {
  assert.deepEqual(pilot.room, { width: 3.2, height: 1.8, depth: 3.2, center: [0, 1.42, 0] });
  assert.deepEqual(pilot.posters, { soyeon: 'assets/cinema/poster_soyeon.webp', minjae: 'assets/cinema/poster_minjae.webp' });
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

test('자료: 실사 클립 6편의 경로, 포스터, 길이, 반복, 소리, 자막 원문', () => {
  assert.deepEqual(Object.keys(pilot.clips), CLIP_KEYS);
  const expect = {
    t01_orient: ['soyeon', 7, false, false, '출근 첫날 환영해요. 책상 위 수출 서류랑 무역 ERP 먼저 확인해 보고, 오른쪽 전화기부터 한 번 눌러 볼까요?'],
    t02_handover: ['soyeon', 7, false, false, '좋아요. 마침 세 시 호치민 수출 건으로 강민재 대리가 오네요. 서류에 오타가 없는지 꼭 확인하고 승인해 주세요.'],
    t03_minjae_in: ['minjae', 7, false, false, '선배님, 큰일 났어요! 오늘 오후 세 시 호치민 수출 마감인데, 서류 확인하고 승인 도장 좀 빨리 찍어 주실 수 있을까요?'],
    t03b_minjae_listen: ['minjae', 4, true, true, ''],
    t03w_minjae_warn: ['minjae', 7, false, false, '어, 잠깐만요! 그 건은 회사 이름 철자가 틀린 건 아닌가요? 그대로 보내면 세관에서 묶여요. 다시 확인해 주세요!'],
    t04_minjae_happy: ['minjae', 7, false, false, '와, 오타까지 정확히 잡아 주셔서 살았습니다! 덕분에 마감 전에 베트남 수출 무사히 보냅니다. 정말 감사합니다!']
  };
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

test('자료: 근무 모드, 서류 카드, ERP 네 건, 음성, 배지, 완료 문구', () => {
  assert.deepEqual(pilot.modes.standard, { label: '기본 근무', patienceSec: 22, phone: false });
  assert.deepEqual(pilot.modes.rush, { label: '선적 마감 러시', patienceSec: 13, phone: true });
  assert.equal(kase.id, 'c1');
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
  assert.deepEqual(pilot.badges, { cleanCatch: '오타 차단', voiceBrief: '직접 브리핑', quickRecover: '위기 수습', rushFinish: '마감 러시 완주' });
  assert.equal(pilot.complete.title, '첫 선적 마감 응대를 마쳤습니다');
});

// ===================================================================================
// 2. Full flow, typo warning return, badges, modes
// ===================================================================================

test('전 흐름: 오리엔테이션, 전화기, 핸드오버, 서류, ERP, 도장, 음성, 안도, 완료 카드, reset', () => {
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

  st.clipEnded('t04_minjae_happy');
  s = st.snapshot();
  assert.equal(s.phase, 'complete');
  assert.equal(s.clipHold, true);
  assert.equal(progressChips(s), null);

  const view = debriefView(st.buildDebrief(), pilot);
  assert.equal(view.title, '첫 선적 마감 응대를 마쳤습니다');
  assert.equal(view.case.name, '강민재 대리');
  assert.equal(view.case.reaction, '다급함에서 안도로');
  assert.equal(view.case.order, '승인 EX-1204');
  assert.match(view.case.time, /^소요 시간 \d+초$/);
  assert.equal(view.case.method, pilot.complete.methodVoice);
  assert.deepEqual(view.case.spoken, ['EX-1204 승인 완료했습니다. 바로 선적 진행해 주세요']);
  assert.equal(view.case.tip, kase.voice.tip);
  assert.deepEqual(view.badges, ['직접 브리핑', '오타 차단']);
  assert.equal(view.altMode, 'rush');
  assert.equal(view.altModeLabel, '마감 러시로 도전');

  const fresh = st.reset();
  assert.equal(fresh.phase, 'title');
  assert.deepEqual(fresh.badges, []);
  assert.equal(fresh.approvedOrder, null);
  assert.equal(st.buildDebrief().case.order, null);
});

test('정해진 경로가 상태 목록의 모든 단계를 한 번씩 지난다', () => {
  assert.deepEqual(['title', ...ROUTE_ORDER], [...PHASES]);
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
  assert.equal(st.buildDebrief().case.misassigned, true);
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
  assert.deepEqual(st.buildDebrief().case.wrongPicks, ['EX-1201', 'EX-1203']);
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

test('배지: 선적 마감 러시로 끝까지 가면 마감 러시 완주, 기본 근무는 아니다', () => {
  const rush = walkTo('complete', { mode: 'rush' });
  assert.equal(rush.snapshot().mode, 'rush');
  assert.equal(rush.snapshot().modeLabel, '선적 마감 러시');
  assert.ok(rush.snapshot().badges.includes('rushFinish'));
  assert.deepEqual(rush.snapshot().badges, ['voiceBrief', 'cleanCatch', 'rushFinish']);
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

test('긴장: 기본 22초, 러시 13초 기준으로 차오르고 압박선은 절반부터, 러시 전화벨은 60%에서 한 번, 녹음 중엔 울리지 않는다', () => {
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

  const app = read('src/app.mjs');
  assert.match(app, /const speakingNow = Boolean\(ui\.voiceListening \|\| ui\.voiceBusy\);\s*if \(!p\.waiting \|\| speakingNow\) return;/);
  assert.match(app, /shouldRingRushPhone\(\{ modePhone: Boolean\(mode\?\.phone\)/);
  assert.match(app, /ui\.rushPhoneRung = true;\s*sfx\.playPhoneRing\(\);/);
  assert.match(app, /p\.ratio >= PULSE_AT && !ui\.pulsed/);
  assert.match(app, /ui\.rushPhoneRung = false;/, '다시 시작하면 전화벨도 처음부터');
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
  const stage = read('src/trade_stage.mjs');
  const failBody = stage.slice(stage.indexOf('function fail(play)'), stage.indexOf('function playClip('));
  assert.match(failBody, /onVideoFallback\(play\.key\)/);
  assert.match(failBody, /for \(const s of slots\) s\.target = 0;/, '실패하면 포스터가 보인다');
  assert.match(stage, /if \(current\.failed && elapsed >= current\.expectedMs\) finish\(current\);/, '영상이 없어도 정해진 길이 뒤 다음 장면으로');
  assert.match(stage, /v\.onerror = \(\) => \{ if \(mine\(\)\) fail\(play\); \};/);
  assert.match(stage, /const BASE = pilot\.basePoster/, '없는 인물 사진은 팀장 사진을 빌린다');
  const app = read('src/app.mjs');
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
  const stage = read('src/trade_stage.mjs');
  assert.match(stage, /const CROSSFADE_MS = 140;/);
  assert.match(stage, /const slots = \[makeVideo\('A'\), makeVideo\('B'\)\];/);
  assert.match(stage, /const HALO_GOLD = '#E2C078';/);
  assert.match(stage, /scene\.background = new THREE\.Color\(0x0e1520\);/);
  assert.match(stage, /function setXrPanel\(spec\)/);
  assert.match(stage, /function setXrCaption\(text\)/);
  assert.match(stage, /queueMicrotask\(\(\) => \{ void checkXr\(\); \}\);/, '헤드셋 지원 확인은 무대가 만들어진 뒤에 알린다');
  assert.match(stage, /export function createTradeStage\(/);
  assert.doesNotMatch(stage, /eunjeong|junho/, '호텔 편 인물 이름이 남지 않는다');
});

// ===================================================================================
// 6. Screen helpers
// ===================================================================================

test('화면 도우미: 진행 칩, 키보드 소품 단추와 단축키, 배지 알림, 헤드셋 패널', () => {
  assert.equal(progressChips(shift().snapshot()), null);
  const o = walkTo('orient_speak');
  let chips = progressChips(o.snapshot());
  assert.deepEqual(chips.chips.map((c) => c.name), ['박소연 팀장', '강민재 대리']);
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[false, true], [false, false]]);
  chips = progressChips(walkTo('c1_erp').snapshot());
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[true, false], [false, true]]);
  chips = progressChips(walkTo('c1_happy').snapshot());
  assert.deepEqual(chips.chips.map((c) => [c.done, c.now]), [[true, false], [true, false]]);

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
  const docs = walkTo('c1_docs');
  docs.triggerProp('docs');
  const dp = xrPanelSpec(docs.snapshot(), { pilot });
  assert.equal(dp.id, 'docs');
  assert.equal(dp.buttons[0].label, '서류 확인');
  assert.ok(dp.lines.some((l) => l.includes('MINH RETAIL CO., LTD.')));
  const ep = xrPanelSpec(walkTo('c1_erp').snapshot(), { pilot });
  assert.equal(ep.id, 'erp');
  assert.deepEqual(ep.buttons.map((b) => b.id), ['order-EX-1201', 'order-EX-1202', 'order-EX-1203', 'order-EX-1204']);
  assert.deepEqual(ep.buttons.map((b) => b.tone), ['muted', '', 'muted', '']);
  const vp = xrPanelSpec(walkTo('c1_voice').snapshot(), { pilot, voiceLive: '1202 승인', voiceCode: 'wrong-order' });
  assert.equal(vp.title, 'EX-1204 승인 완료를 직접 말씀해 주세요');
  assert.deepEqual(vp.lines, ['1202 승인', VOICE_STATUS['wrong-order']]);
  const done = walkTo('complete');
  const cp = xrPanelSpec(done.snapshot(), { pilot, debrief: done.buildDebrief() });
  assert.equal(cp.title, '첫 선적 마감 응대를 마쳤습니다');
  assert.deepEqual(cp.buttons.map((b) => b.label), ['다시 체험하기', '마감 러시로 도전']);
  assert.ok(cp.lines.some((l) => l.includes('승인 EX-1204')));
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

test('index.html: 제목, CSP, 방문 집계 제외, main, 타이틀 카드, HUD, 완료 카드 확정 문구', () => {
  const html = read('index.html');
  assert.match(html, /<title>SYNK PATH \| 해외영업과 무역 실사 VR 파일럿<\/title>/);
  assert.match(html, /http-equiv="Content-Security-Policy"/);
  assert.match(html, /<meta name="synk-visit-scope" content="excluded" \/>/);
  assert.match(html, /<main>/);
  assert.match(html, /<span class="brand-badge">SYNK PATH<\/span>/);
  assert.match(html, /<h1>해외영업과 무역<\/h1>/);
  assert.match(html, /<p>서울 강남 수출 회사, 첫 선적 마감 응대<\/p>/);
  assert.match(html, /data-mode="standard">기본 근무<\/button>/);
  assert.match(html, /data-mode="rush">선적 마감 러시<\/button>/);
  assert.match(html, /<button id="btn-start" class="btn-gold" type="button">출근하기<\/button>/);
  assert.match(html, /<div class="notice">체험 시안 \| 2027년 2월 정식 출시 예정<\/div>/);
  assert.match(html, /<span class="chip" aria-hidden="true">박소연 팀장<\/span>.*<span class="chip" aria-hidden="true">강민재 대리<\/span>/);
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
  assert.match(card, /<h2 id="done-title" tabindex="-1">첫 선적 마감 응대를 마쳤습니다<\/h2>/);
  assert.match(card, /<button id="btn-replay" class="btn-gold" type="button">다시 체험하기<\/button>/);
  assert.match(card, /<button id="btn-replay-rush" class="btn-ghost" type="button">마감 러시로 도전<\/button>/);
  assert.match(card, /<a id="btn-reserve-path" class="btn-reserve" href="\/reserve\/path\/\?from=path-trade-vr&amp;lang=ko">2027년 2월 출시 사전예약<\/a>/);
  assert.match(card, /<div class="notice">해외영업과 무역 파일럿 시안 \| 2027년 2월 정식 출시 예정<\/div>/);
  assert.equal(pilot.complete.notice, '해외영업과 무역 파일럿 시안 | 2027년 2월 정식 출시 예정');

  // Every id the app looks up exists in the page.
  const app = read('src/app.mjs');
  const ids = [...new Set([...app.matchAll(/\$\('([a-z0-9-]+)'\)/g)].map((m) => m[1]))];
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), `없는 요소: #${id}`);
});

test('효과음: 전화벨, 긴장 맥박, 배지 차임, 승인 도장, 전화기 확인음이 모두 마스터 음량을 거친다', async () => {
  const src = read('src/sfx_vr.mjs').replace(/\r\n/g, '\n');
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
  const app = read('src/app.mjs');
  assert.match(app, /if \(res\.sound === 'phone'\) sfx\.playPhoneClick\(\);/);
  assert.match(app, /else if \(res\.sound === 'stamp'\) sfx\.playStamp\(\);/);
});

test('접근성 대비: 화살표, 상단 단추, 진행 칩, 잠긴 주문, 배지 칩, 사전예약 링크가 4.5:1을 넘고 팔레트가 맞다', () => {
  const css = read('style.css');
  assert.match(css, /background: #0e1520;/, '딥 슬레이트 네이비 바탕');
  assert.match(css, /--gold: #e2c078;/, '웜 브라스 골드');
  assert.match(css, /--ink: #f6f2e9;/, '크림 아이보리');
  const navy = hexRgb('#0e1520');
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
  assert.ok(stops.length >= 2, '.glass-bar, .glass-card 그라데이션 정지점을 읽는다');
  const lightestStop = stops.reduce((a, b) => (a.a <= b.a ? a : b));
  const panel = over(lightestStop.rgb, lightestStop.a, [255, 255, 255]);
  for (const [sel, prop] of [
    ['.order-btn.is-locked .order-no, .order-btn.is-locked .order-status, .order-btn.is-locked .order-note', 'color'],
    ['.badge-chip', 'color'],
    ['.btn-reserve', 'color'],
    ['.erp-hint', 'color'],
    ['.mode-opt', 'color']
  ]) {
    const blk = cssBlock(css, sel);
    const fg = cssColor(blk, prop).rgb;
    let bgOverPanel = panel;
    if (/background:\s*rgba/.test(blk)) {
      const selfBg = cssColor(blk, 'background');
      bgOverPanel = over(selfBg.rgb, selfBg.a, panel);
    }
    assert.ok(ratio(fg, bgOverPanel) >= 4.5, `${sel} 대비 ${ratio(fg, bgOverPanel).toFixed(2)}`);
    assert.ok(ratio(fg, navy) >= 4.5, `${sel} 네이비 대비`);
  }
  assert.ok(ratio(hexRgb('#0e1520'), hexRgb('#e2c078')) >= 4.5, '브라스 단추 위 네이비 글자');
  assert.ok(ratio(hexRgb('#f6f2e9'), navy) >= 7, '네이비 위 아이보리 본문');
});

test('카본 교차 검수 회귀: 보조키 화살표 차단, 모델 실패 알림, 토글 aria 일관성, 완료 포커스, XR maxWidth, 상단 safe-t', () => {
  const app = read('src/app.mjs');
  const mic = read('src/voice_mic.mjs');
  const stage = read('src/trade_stage.mjs');
  const css = read('style.css');
  assert.match(app, /if \(e\.altKey \|\| e\.ctrlKey \|\| e\.metaKey\) return;/);
  assert.match(app, /status === 'failed'[\s\S]*ui\.voiceCode = 'model-failed'/);
  assert.match(mic, /active\.code = 'model-failed';\s*onModel\?\.\('failed'\);/);
  assert.match(app, /renderDebrief\(\);\s*\$\('done-title'\)\?\.focus\(\);/);
  assert.match(stage, /g\.fillText\(b\.label,\s*x \+ bw \/ 2,\s*y \+ bh \/ 2,\s*maxW\);/);
  assert.match(stage, /g\.fillText\(captionText,\s*CAP_W \/ 2,\s*CAP_H \/ 2,\s*CAP_W - 96\);/);
  assert.match(css, /\.top-controls \{[^}]*top: calc\(16px \+ var\(--safe-t\)\);/);
  assert.match(css, /\.sr-action \{[^}]*top: calc\(14px \+ var\(--safe-t\)\);/);
  assert.match(css, /\.badge-toast \{[^}]*top: calc\(64px \+ var\(--safe-t\)\);/);
  assert.match(css, /\.erp-panel \{[^}]*left: 64px;/);
});

test('반응형과 겹침 방지: 자막은 도크 위로, 좁은 화면 규칙, 완료 카드 스크롤, 움직임 줄이기', () => {
  const css = read('style.css');
  const m = /body\.dock-on \.caption \{ bottom: calc\((\d+)px \+ var\(--safe-b\)\); \}/.exec(css);
  assert.ok(m && Number(m[1]) >= 220, '말하기 도크가 떠 있으면 자막은 그 위');
  assert.ok(read('src/app.mjs').includes("${snap.voiceOn ? ' dock-on' : ''}"));
  assert.doesNotMatch(css, /body\.voice-on\s+\.caption/, '말하는 중에도 대리의 경고 자막을 숨기지 않는다');
  assert.match(css, /--safe-t:\s*env\(safe-area-inset-top,\s*0px\);/);
  assert.match(css, /\.complete-card \{[^}]*max-height: calc\(100dvh - 82px[^}]*overflow-y: auto;/);
  assert.match(css, /@media \(max-width: 720px\)[\s\S]*\.doc-card \{ width: calc\(100vw - 32px\);/);
  assert.match(css, /\.done-actions \.btn-reserve\s*\{[^}]*flex: 1 1 100%/);
  assert.match(css, /\.title-bar \{[^}]*width: min\(760px, calc\(100vw - 32px\)\);/);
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
  const app = read('src/app.mjs');
  assert.match(app, /if \(ui\.voiceListening \|\| ui\.voiceBusy \|\| ui\.activeVoiceToken\)[\s\S]*void voice\.cancel\(\)/, '건너뛰면 녹음을 안전하게 끊는다');
});

test('README: 실행 명령, 두 인물, 영상 6편, 배지, 시험 명령', () => {
  const readme = read('README.md');
  assert.match(readme, /node experiences\/path-trade-vr\/server\.mjs/);
  assert.match(readme, /node --test experiences\/path-trade-vr\/tests\/trade_pilot\.test\.mjs/);
  for (const word of ['박소연 팀장', '강민재 대리', '선적 마감 러시', '첫 선적 마감 응대를 마쳤습니다', '4298', 'EX-1202', 'EX-1204']) assert.ok(readme.includes(word), word);
  for (const key of CLIP_KEYS) assert.ok(readme.includes(`assets/cinema/${key}.mp4`), key);
  for (const label of Object.values(pilot.badges)) assert.ok(readme.includes(label), label);
});
