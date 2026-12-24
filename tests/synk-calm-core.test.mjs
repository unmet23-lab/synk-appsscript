import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import * as core from '../experiences/synk-calm/core/index.mjs';

const {
  BRAND, PROTOCOLS, BREATH_COPY, STAGE_COPY, UI_COPY, UX_COPY,
  LAYER_KEYS, LAYER_META, INTENSITY_LEVELS, NSDR_GUIDES, RATING_LABELS,
  getProtocol, getCurrentNsdrGuide,
  evaluateBreathState, breathPlan, cosineEase,
  createSoundEngine, generateLoopChannel, makeSoftLimiterCurve, padVoices, createRng, generateNoise,
  LIMITER_THRESHOLD, BINAURAL_ON_GAIN, BINAURAL_OFF_GAIN,
  createCalmStorage, STORAGE_KEY, toLocalDateKey,
  createSessionEngine, SESSION_STATUS,
  detectPlatformContext,
} = core;

const CORE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'experiences', 'synk-calm', 'core');
const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const P = (id) => getProtocol(id);

// ---------------------------------------------------------------- Web Audio Mock
class MockParam {
  constructor(v = 0) { this.value = v; this.events = []; }
  setTargetAtTime(v, t, tc) { this.events.push({ kind: 'target', v, t, tc }); this.value = v; }
  setValueAtTime(v, t) { this.events.push({ kind: 'set', v, t }); this.value = v; }
}
class MockNode {
  constructor(ctx, kind) { this.ctx = ctx; this.kind = kind; this.outputs = []; ctx.created.push(this); }
  connect(dest, out, input) { this.outputs.push({ dest, out, input }); return dest; }
  disconnect() { this.outputs = []; this.disconnected = true; }
}
class MockBuffer {
  constructor(ch, len, sr) { this.numberOfChannels = ch; this.length = len; this.sampleRate = sr; this.data = Array.from({ length: ch }, () => new Float32Array(len)); }
  getChannelData(i) { return this.data[i]; }
  copyToChannel(src, i) { this.data[i].set(src); }
}
function makeMockCtx({ minimal = false, sampleRate = 8000 } = {}) {
  return class MockAudioContext {
    constructor() {
      this.created = [];
      this.state = 'suspended';
      this.currentTime = 0;
      this.sampleRate = sampleRate;
      this.destination = { kind: 'destination' };
      this.resumeCalls = 0;
      this.suspendCalls = 0;
      MockAudioContext.instances.push(this);
      if (!minimal) {
        this.createWaveShaper = () => Object.assign(new MockNode(this, 'waveshaper'), { curve: null, oversample: 'none' });
        this.createChannelMerger = (n) => Object.assign(new MockNode(this, 'merger'), { inputs: n });
        this.createAnalyser = () => Object.assign(new MockNode(this, 'analyser'), {
          fftSize: 2048, smoothingTimeConstant: 0.8, getFloatTimeDomainData(a) { a.fill(0.1); },
        });
      }
    }
    resume() { this.resumeCalls++; this.state = 'running'; return Promise.resolve(); }
    suspend() { this.suspendCalls++; this.state = 'suspended'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    createGain() { return Object.assign(new MockNode(this, 'gain'), { gain: new MockParam(1) }); }
    createBiquadFilter() { return Object.assign(new MockNode(this, 'biquad'), { type: 'lowpass', frequency: new MockParam(350), Q: new MockParam(1) }); }
    createOscillator() {
      const n = Object.assign(new MockNode(this, 'osc'), { type: 'sine', frequency: new MockParam(440), started: false, stopped: false });
      n.start = () => { n.started = true; }; n.stop = () => { n.stopped = true; };
      return n;
    }
    createBufferSource() {
      const n = Object.assign(new MockNode(this, 'bufsrc'), { buffer: null, loop: false, started: false, stopped: false });
      n.start = () => { n.started = true; }; n.stop = () => { n.stopped = true; };
      return n;
    }
    createBuffer(ch, len, sr) { return new MockBuffer(ch, len, sr); }
    static instances = [];
  };
}

// ---------------------------------------------------------------- 1. 문구표
test('BRAND 확정 문구', () => {
  assert.deepEqual({ ...BRAND }, {
    name: 'SYNK Calm',
    division: 'SYNK SHIFT',
    headline: '일을 잠깐 멈추고 화면의 곡선을 따라 숨을 고릅니다.',
    subheadline: '상황에 맞는 네 가지 장면에서 숨 곡선과 남은 초로 들숨과 날숨을 안내하고 여섯 가지 소리를 섞어 들려줍니다.',
  });
  assert.ok(Object.isFrozen(BRAND));
});

test('PROTOCOLS 순서와 핵심 값', () => {
  assert.deepEqual(PROTOCOLS.map((p) => p.id), ['reset', 'focus', 'recover', 'sleep']);
  // 화면에 쓰지 않던 옛 칸(장면의 다른 이름, 짧은 태그, 상황 설명)은 지웠다. 장면 이름은 cardTitle, 쓰는 때는 cardFeeling만 둔다(2026-12-18).
  for (const p of PROTOCOLS) for (const k of ['name', 'shortTag', 'situation']) assert.ok(!(k in p), `${p.id}에 옛 칸 ${k}`);
  assert.deepEqual(PROTOCOLS.map((p) => p.breathProfile), ['reset-3stage', 'steady-focus', 'resonance-0.1hz', 'sleep-descent']);
  assert.deepEqual(PROTOCOLS.map((p) => p.defaultDurationSec), [180, 600, 900, 1200]);
  assert.deepEqual(P('reset').durationsSec, [180, 300, 600]);
  assert.deepEqual(PROTOCOLS.map((p) => p.mechanism), [
    '두 번 마시고 길게 내쉬는 숨부터 세 단계로 흐르며, 깊은 폭포 저음과 따뜻한 화음, 호흡 물결 소리를 들려줍니다.',
    '5초 들숨과 7초 날숨을 안내하며, 높은 소리를 걸러 낸 저음 노이즈에 일정한 빠르기의 진폭 리듬을 얹어 들려줍니다.',
    '5초 들숨과 5초 날숨에 맞춰 빗소리 결의 핑크 노이즈와 처마 위 빗소리, 새벽 숲 바람을 중심으로 들려줍니다.',
    '긴 날숨 리듬과 함께 소리의 속도와 밝기가 서서히 낮아지다가 마지막에 조용히 꺼집니다.',
  ]);
  // 첫 화면 문구(장면 이름, 쓰는 때, 작용 설명)에는 전문 표기를 두지 않고, 과학 표기는 근거 줄과 논문에만 남긴다
  for (const p of PROTOCOLS) {
    for (const w of ['Hz', '바이노럴', '공명', 'SYNK SHIFT']) {
      assert.ok(![p.cardTitle, p.cardFeeling, p.mechanism].some((s) => s.includes(w)), `${p.id} 첫 화면 문구에 「${w}」`);
    }
  }
  assert.equal(P('reset').scienceLine, '순환 한숨 + 0.1Hz 호흡 공명 + 8.5Hz 알파 변조');
  assert.equal(P('focus').scienceLine, '14Hz 베타 진폭 변조 + 브라운과 핑크 혼합 노이즈');
  assert.equal(P('focus').citations[0].summary, '진폭 변조 빠르기와 깊이를 바꾼 음악, 핑크 노이즈를 배경으로 주의력 어려움 정도별 성인의 지속 주의 과제 수행과 대학생의 fMRI와 뇌파 반응을 살폈습니다.');
  assert.equal(P('sleep').scienceLine, '4초 들숨과 7초 날숨 + 7Hz에서 2.5Hz 하강 변조');
  assert.deepEqual({ ...P('sleep').audioPreset, chordHz: [...P('sleep').audioPreset.chordHz] }, {
    noiseType: 'brown', noiseLevel: 0.62, padLevel: 0.40, breathWaveLevel: 0.55, amRateHz: 7.0, amEndRateHz: 2.5, amDepth: 0.18,
    lowpassStartHz: 620, lowpassEndHz: 240, binauralBeatHz: 3.0, binauralCarrierHz: 136, chordHz: [65.41, 98.0, 130.81],
  });
  assert.deepEqual(PROTOCOLS.map((p) => [p.accentHex, p.darkGlowHex]), [
    ['#3D6BC9', '#5B8DEF'], ['#24448C', '#7DA6FF'], ['#3E6B58', '#6EC4A4'], ['#9C6B32', '#E0A96D'],
  ]);
  for (const p of PROTOCOLS) assert.ok(p.durationsSec.includes(p.defaultDurationSec));
  assert.ok(Object.isFrozen(PROTOCOLS[0].audioPreset.chordHz));
});

test('BREATH/STAGE/UI 문구', () => {
  assert.equal(BREATH_COPY.inhale2, '한 번 더 짧게 들이마십니다');
  assert.equal(BREATH_COPY.focus, '한 가지 생각에 머뭅니다');
  assert.equal(STAGE_COPY['resonance-0.1hz'], '2단계 0.1Hz 호흡 공명');
  assert.equal(UI_COPY.resume, '이어서 듣기');
  assert.equal(UI_COPY.binauralLabel, '이어폰 입체 주파수');
  assert.equal(UI_COPY.binauralHint, '이어폰 착용 시 좌우 귀에 미세한 주파수 차이를 더합니다');
  assert.equal(UI_COPY.detailTuningOpen, '소리 세부 조절');
  assert.equal(UI_COPY.detailTuningClose, '세부 조절 접기');
  assert.deepEqual({ ...UI_COPY.noiseTypes }, { brown: '브라운', pink: '핑크', hybrid: '저역 균형' });
  assert.equal(UI_COPY.doneTitle, '뇌 식히기를 마쳤습니다.');
});

test('문구 금지 표현 검사', () => {
  const strings = [];
  const walk = (v) => {
    if (typeof v === 'string') strings.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk({ BRAND, PROTOCOLS, BREATH_COPY, STAGE_COPY, UI_COPY, UX_COPY, LAYER_META, INTENSITY_LEVELS, NSDR_GUIDES, RATING_LABELS });
  const banned = [/528\s*Hz/i, /432\s*Hz/i, /솔페지오/, /우주 주파수/, /치유 주파수/, /해요/, /드려요/, /봐요/, /·/, /—/];
  for (const s of strings) for (const re of banned) assert.ok(!re.test(s), `금지 표현 ${re} 발견: ${s}`);
});

// 앱 소개서 13쪽 「약속하지 않는 것」(진단과 치료, 스트레스 완화나 숙면이나 집중력 향상 같은 효과, 소리로 생기는 몸의 변화)과
// 어긋나지 않게, 화면 문구와 검색 결과 · 홈 화면 설명에 효과를 단정하는 말을 두지 않는다(2026-12-18).
test('효과를 단정하는 말이 문구표와 주소 설명에 없다', () => {
  const strings = [];
  const walk = (v) => {
    if (typeof v === 'string') strings.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk({ BRAND, PROTOCOLS, BREATH_COPY, STAGE_COPY, UI_COPY, UX_COPY, LAYER_META, INTENSITY_LEVELS, NSDR_GUIDES, RATING_LABELS });
  const appDir = path.join(CORE_DIR, '..');
  const meta = readFileSync(path.join(appDir, 'index.html'), 'utf8').match(/<meta name="description" content="([^"]+)"/);
  assert.ok(meta, 'index.html에 설명 줄이 있다');
  const manifest = JSON.parse(readFileSync(path.join(appDir, 'manifest.webmanifest'), 'utf8'));
  assert.ok(manifest.description, 'manifest에 설명이 있다');
  strings.push(meta[1], manifest.description);
  const claims = [/과학적 근거/, /입증/, /개선/, /유의미/, /효과/, /촉진/, /유도/, /치료/, /진단/, /되돌립니다/, /식힙니다/, /가라앉힙니다/];
  for (const s of strings) for (const re of claims) assert.ok(!re.test(s), `효과 단정 ${re} 발견: ${s}`);
  // 인용 출처(저자, 해, 학술지)는 지우지 않는다. 소개서 8쪽이 앱 안에 논문 출처를 밝힌다고 쓴다.
  assert.deepEqual(PROTOCOLS.flatMap((p) => p.citations.map((c) => `${c.authors} ${c.year}`)), [
    'Balban et al. 2023', 'Lehrer & Gevirtz 2014', 'Woods, Loui et al. 2024', 'Lehrer et al. 2020', 'Zaccaro et al. 2018',
  ]);
  for (const p of PROTOCOLS) for (const c of p.citations) assert.ok(c.journal && c.summary, `${c.authors} 학술지와 요약`);
  assert.equal(UX_COPY.scienceFooter, '위 논문들은 장면 설계에 참고한 외부 연구이며, SYNK Calm 자체를 시험한 것이 아닙니다.');
});

test('사운드 정본 규칙: 금지 노드와 파형이 소스에 없다', () => {
  for (const f of readdirSync(CORE_DIR).filter((x) => x.endsWith('.mjs'))) {
    const src = readFileSync(path.join(CORE_DIR, f), 'utf8');
    for (const word of ['sawtooth', 'square', 'bandpass', 'DynamicsCompressor', 'createDynamicsCompressor']) {
      assert.ok(!src.includes(word), `${f}에 ${word} 사용`);
    }
  }
});

// ---------------------------------------------------------------- 2. breath-math
// 176초는 숨 열여덟 번(9초 네 번, 10초 열네 번)이 꼭 맞게 들어가 숨이 늘어나지 않는 길이다
const EXACT = 176;

test('reset-3stage 단계 경계: 20%와 85%에 가장 가까운 숨의 끝', () => {
  const r = P('reset');
  assert.equal(evaluateBreathState(r, 0, EXACT).stageId, 'cyclic-sigh');
  assert.equal(evaluateBreathState(r, 35.9, EXACT).stageId, 'cyclic-sigh');
  assert.equal(evaluateBreathState(r, 36, EXACT).stageId, 'resonance-0.1hz');
  assert.equal(evaluateBreathState(r, 145.9, EXACT).stageId, 'resonance-0.1hz');
  assert.equal(evaluateBreathState(r, 146, EXACT).stageId, 'gentle-return');
  const s = evaluateBreathState(r, 0, EXACT);
  assert.equal(s.stageLabel, '1단계 순환 한숨');
  assert.equal(s.cycleSec, 9);
  for (const total of r.durationsSec) {
    const { stretch, stages } = breathPlan(r.breathProfile, total);
    const [, even, last] = stages.map((x) => x.from * stretch);
    assert.ok(Math.abs(even - total * 0.2) <= 4.6 && Math.abs(last - total * 0.85) <= 5.2, `${total}초: ${even}, ${last}`);
  }
});

test('reset-3stage 단계는 숨이 끝난 자리에서만 넘어가고 마지막 날숨과 함께 끝난다', () => {
  const r = P('reset');
  for (let total = 60; total <= 1200; total += 1) {
    const { stretch, stages } = breathPlan(r.breathProfile, total);
    assert.ok(stretch >= 1 && stages.length === 3 && stages[0].from === 0 && stages[1].from < stages[2].from, `${total}초`);
    for (const end of [stages[1].from * stretch, stages[2].from * stretch, total]) {
      const [before, after] = [evaluateBreathState(r, end - 0.02, total), evaluateBreathState(r, Math.min(total, end + 0.02), total)];
      assert.equal(before.phaseName, 'exhale', `${total}초의 ${end}`);
      assert.ok(before.breathValue < 0.001 && after.breathValue < 0.001, `${total}초의 ${end}`);
    }
  }
  // 고를 수 있는 길이에서는 늘어난 것을 느낄 수 없다
  for (const total of r.durationsSec) assert.ok(breathPlan(r.breathProfile, total).stretch < 1.025, `${total}초`);
  assert.ok(close(evaluateBreathState(r, 1, 180).cycleSec, (9 * 180) / EXACT));
  assert.deepEqual(breathPlan('steady-focus', 600), { stretch: 1, stages: [{ stageId: 'steady-focus', from: 0 }] });
});

test('순환 한숨 9초 주기 파형', () => {
  const r = P('reset');
  const at = (t) => evaluateBreathState(r, t, EXACT);
  assert.equal(at(0).phaseName, 'inhale');
  assert.equal(at(0).breathValue, 0);
  assert.ok(close(at(1).breathValue, 0.37, 1e-9));
  assert.equal(at(2).phaseName, 'inhale2');
  assert.ok(close(at(2).breathValue, 0.74, 1e-9));
  assert.equal(at(2.5).phaseLabel, '한 번 더 짧게 들이마십니다');
  assert.equal(at(3).phaseName, 'exhale');
  assert.ok(close(at(3).breathValue, 1, 1e-9));
  assert.ok(close(at(6).breathValue, 0.5, 1e-9));
  assert.ok(at(8.99).breathValue < 0.001);
  assert.equal(at(9).phaseName, 'inhale');
});

test('0.1Hz 공명: 정확히 10초 주기', () => {
  const s = evaluateBreathState(P('recover'), 0, 900);
  assert.equal(s.cycleSec, 10);
  assert.ok(close(s.cycleHz, 0.1));
  assert.equal(evaluateBreathState(P('recover'), 5, 900).phaseName, 'exhale');
  assert.ok(close(evaluateBreathState(P('recover'), 5, 900).breathValue, 1));
  assert.ok(close(evaluateBreathState(P('recover'), 2.5, 900).breathValue, 0.5));
  // reset 중반은 단계 시작부터 들숨
  const mid = evaluateBreathState(P('reset'), 36, EXACT);
  assert.equal(mid.phaseName, 'inhale');
  assert.ok(close(mid.breathValue, 0));
  assert.equal(mid.cycleSec, 10);
});

test('gentle-return 4.5s+5.5s', () => {
  const start = 146;
  assert.equal(evaluateBreathState(P('reset'), start + 4.4, EXACT).phaseName, 'inhale');
  assert.equal(evaluateBreathState(P('reset'), start + 4.5, EXACT).phaseName, 'exhale');
  assert.equal(evaluateBreathState(P('reset'), start, EXACT).stageLabel, '3단계 맑게 마무리');
});

test('steady-focus 12초 주기와 문구', () => {
  const s = evaluateBreathState(P('focus'), 6, 600);
  assert.equal(s.cycleSec, 12);
  assert.equal(s.phaseName, 'exhale');
  assert.equal(s.phaseLabel, BREATH_COPY.focus);
  assert.equal(s.stageLabel, '14Hz 집중 유지');
  assert.equal(s.currentAmHz, 14);
  assert.equal(s.currentLowpassHz, 780);
});

test('sleep-descent 11초 주기와 90초 코사인 페이드', () => {
  const sl = P('sleep');
  const s = evaluateBreathState(sl, 4, 1200);
  assert.equal(s.cycleSec, 11);
  assert.equal(s.phaseName, 'exhale');
  assert.equal(evaluateBreathState(sl, 1200 - 91, 1200).fadeGain, 1);
  assert.ok(close(evaluateBreathState(sl, 1200 - 45, 1200).fadeGain, 0.5, 1e-9));
  assert.equal(evaluateBreathState(sl, 1200, 1200).fadeGain, 0);
  // 짧은 세션은 totalSec*0.25
  assert.ok(close(evaluateBreathState(sl, 200 - 25, 200).fadeGain, 0.5, 1e-9));
  assert.equal(evaluateBreathState(sl, 200 - 51, 200).fadeGain, 1);
  // 단조 감소
  let prev = 1;
  for (let t = 1110; t <= 1200; t += 0.5) {
    const g = evaluateBreathState(sl, t, 1200).fadeGain;
    assert.ok(g <= prev + 1e-12);
    prev = g;
  }
});

test('공통 마지막 6초 페이드', () => {
  const r = P('reset');
  assert.equal(evaluateBreathState(r, 173.9, 180).fadeGain, 1);
  assert.ok(close(evaluateBreathState(r, 177, 180).fadeGain, 0.5, 1e-9));
  assert.equal(evaluateBreathState(r, 180, 180).fadeGain, 0);
});

test('AM과 lowpass 선형 보간, 클램프, 반환 형태', () => {
  const sl = P('sleep');
  const half = evaluateBreathState(sl, 600, 1200);
  assert.ok(close(half.currentAmHz, 4.75));
  assert.ok(close(half.currentLowpassHz, 430));
  const r = evaluateBreathState(P('reset'), 90, 180);
  assert.ok(close(r.currentAmHz, 9.0));
  assert.ok(close(r.currentLowpassHz, 540));
  const over = evaluateBreathState(sl, 99999, 1200);
  assert.equal(over.progress, 1);
  assert.equal(over.remainingSec, 0);
  const under = evaluateBreathState(sl, -50, 1200);
  assert.equal(under.progress, 0);
  assert.equal(under.remainingSec, 1200);
  const zero = evaluateBreathState(sl, 10, 0);
  assert.equal(zero.progress, 0);
  assert.deepEqual(Object.keys(r).sort(), ['breathValue', 'currentAmHz', 'currentLowpassHz', 'cycleHz', 'cycleSec', 'fadeGain', 'phaseLabel', 'phaseName', 'phaseProgress', 'progress', 'remainingSec', 'stageId', 'stageLabel'].sort());
  assert.equal(evaluateBreathState(P('recover'), 1, 900).phaseLabel, '천천히 들이마십니다');
  assert.equal(evaluateBreathState(P('recover'), 6, 900).phaseLabel, '길게 내쉽니다');
});

test('호흡 값은 연속이며 0~1 범위', () => {
  for (const p of PROTOCOLS) {
    let prev = evaluateBreathState(p, 0, p.defaultDurationSec).breathValue;
    for (let t = 0.05; t < p.defaultDurationSec; t += 0.05) {
      const v = evaluateBreathState(p, t, p.defaultDurationSec).breathValue;
      assert.ok(v >= 0 && v <= 1);
      assert.ok(Math.abs(v - prev) < 0.06, `${p.id} t=${t}`);
      prev = v;
    }
  }
  assert.equal(cosineEase(0), 0);
  assert.equal(cosineEase(1), 1);
});

// ---------------------------------------------------------------- 3. sound-engine 순수 부분
test('노이즈 루프 이음매에 클릭이 없다', () => {
  const sr = 8000;
  for (const type of ['brown', 'pink', 'hybrid']) {
    const d = generateLoopChannel(type, sr, createRng(7));
    assert.equal(d.length, sr * 6);
    let maxStep = 0;
    for (let i = 1; i < d.length; i++) maxStep = Math.max(maxStep, Math.abs(d[i] - d[i - 1]));
    const seam = Math.abs(d[0] - d[d.length - 1]);
    assert.ok(seam <= maxStep * 1.05, `${type} seam ${seam} > ${maxStep}`);
    for (const v of d) assert.ok(Number.isFinite(v));
  }
});

test('노이즈 스펙트럼 기울기: brown이 pink보다 저역 중심', () => {
  const diffEnergy = (d) => { let s = 0; for (let i = 1; i < d.length; i++) s += (d[i] - d[i - 1]) ** 2; return s / d.length; };
  const brown = generateNoise('brown', 40000, createRng(3));
  const pink = generateNoise('pink', 40000, createRng(3));
  assert.ok(diffEnergy(brown) < diffEnergy(pink));
});

test('소프트 리미터: -3dBFS 이하 선형, 피크만 제한', () => {
  const curve = makeSoftLimiterCurve(2049);
  const n = curve.length;
  const at = (x) => curve[Math.round(((x + 1) / 2) * (n - 1))];
  assert.ok(close(at(0), 0, 1e-6));
  assert.ok(close(at(0.5), 0.5, 1e-3));
  assert.ok(close(at(-0.6), -0.6, 1e-3));
  assert.ok(at(1) < 1 && at(1) > LIMITER_THRESHOLD);
  for (let i = 1; i < n; i++) assert.ok(curve[i] >= curve[i - 1]);
});

test('패드 보이스: triangle 1 + sine 3, 저중역', () => {
  for (const p of PROTOCOLS) {
    const v = padVoices(p.audioPreset.chordHz);
    assert.equal(v.sineHz.length, 3);
    assert.equal(v.triangleHz, Math.min(...p.audioPreset.chordHz));
    for (const f of v.sineHz) assert.ok(f < 400);
    const all = [v.triangleHz, ...v.sineHz];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(Math.abs(all[i] - all[j]) > 2);
  }
});

// ---------------------------------------------------------------- 3. sound-engine 그래프
function startEngine(protocolId = 'reset', opts = {}) {
  const Ctx = makeMockCtx(opts);
  const engine = createSoundEngine({ AudioContextClass: Ctx });
  const pr = engine.start(P(protocolId), opts.mix);
  const ctx = Ctx.instances[Ctx.instances.length - 1];
  return { engine, ctx, pr };
}

test('사운드 그래프 구성', async () => {
  const { engine, ctx, pr } = startEngine('reset');
  await pr;
  assert.equal(ctx.resumeCalls, 1, 'suspended면 resume 호출');
  assert.ok(engine.isRunning());
  const n = engine.getNodes();
  const oscs = ctx.created.filter((x) => x.kind === 'osc');
  for (const o of oscs) assert.ok(o.type === 'sine' || o.type === 'triangle');
  assert.equal(oscs.filter((o) => o.type === 'triangle').length, 1);
  for (const f of ctx.created.filter((x) => x.kind === 'biquad')) {
    assert.equal(f.type, 'lowpass');
    assert.ok(close(f.Q.value, Math.SQRT1_2, 1e-9));
  }
  assert.equal(n.padFilter.frequency.value, 420);
  // AM 변조
  assert.equal(n.amOsc.type, 'sine');
  assert.equal(n.amOsc.frequency.value, 8.5);
  assert.ok(close(n.amDepthGain.gain.value, 0.11));
  assert.ok(close(n.amGain.gain.value, 0.89));
  assert.ok(n.amOsc.outputs.some((o) => o.dest === n.amDepthGain));
  assert.ok(n.amDepthGain.outputs.some((o) => o.dest === n.amGain.gain));
  assert.ok(n.padFilter.outputs.some((o) => o.dest === n.amGain));
  assert.ok(n.amGain.outputs.some((o) => o.dest === n.padGain));
  // 드리프트 제한
  assert.ok(n.driftGain.gain.value <= 0.15);
  assert.ok(n.driftOsc.frequency.value <= 0.15);
  // 바이노럴
  assert.equal(n.binauralL.frequency.value, 150);
  assert.equal(n.binauralR.frequency.value, 158);
  assert.ok(n.binauralL.outputs.some((o) => o.dest === n.merger && o.input === 0));
  assert.ok(n.binauralR.outputs.some((o) => o.dest === n.merger && o.input === 1));
  assert.equal(n.binauralGain.gain.value, BINAURAL_OFF_GAIN);
  // 마스터 체인
  assert.ok(n.bus.outputs.some((o) => o.dest === n.masterGain));
  assert.ok(n.masterGain.outputs.some((o) => o.dest === n.limiter));
  assert.ok(n.limiter.outputs.some((o) => o.dest === n.analyser));
  assert.ok(n.analyser.outputs.some((o) => o.dest === ctx.destination));
  assert.equal(n.analyser.fftSize, 256);
  assert.equal(n.analyser.smoothingTimeConstant, 0.85);
  assert.ok(n.limiter.curve instanceof Float32Array);
  // 노이즈 버퍼: 6초 스테레오 비상관
  const buf = n.noiseVoice.src.buffer;
  assert.equal(buf.numberOfChannels, 2);
  assert.equal(buf.length, ctx.sampleRate * 6);
  const [L, R] = [buf.getChannelData(0), buf.getChannelData(1)];
  let lr = 0, ll = 0, rr = 0;
  for (let i = 0; i < L.length; i++) { lr += L[i] * R[i]; ll += L[i] * L[i]; rr += R[i] * R[i]; }
  assert.ok(Math.abs(lr / Math.sqrt(ll * rr)) < 0.5, '좌우 비상관');
  assert.ok(n.noiseVoice.src.loop);
  assert.ok(ctx.created.filter((x) => x.kind === 'bufsrc').every((s) => s.started));
  assert.ok(oscs.every((o) => o.started));
  // 마스터 페이드인은 setTargetAtTime
  assert.ok(n.masterGain.gain.events.some((e) => e.kind === 'target'));
  const tel = engine.getTelemetry();
  assert.equal(tel.protocolId, 'reset');
  assert.ok(tel.level > 0);
  assert.deepEqual(tel.fallbacks, { waveShaper: false, merger: false, analyser: false });
  engine.destroy();
  assert.equal(ctx.state, 'closed');
});

test('updateBreath가 필터, 호흡 게인, AM, 페이드를 갱신', () => {
  const { engine } = startEngine('reset');
  const n = engine.getNodes();
  const b = evaluateBreathState(P('reset'), 90, 180);
  const before = n.breathGain.gain.events.length;
  engine.updateBreath({ ...b, breathValue: 1 });
  assert.equal(n.breathFilter.frequency.value, 620);
  assert.ok(close(n.breathGain.gain.value, 0.72 * 0.6 * 1.0));
  assert.ok(n.breathGain.gain.events.length > before);
  assert.ok(n.breathGain.gain.events.at(-1).kind === 'target');
  assert.ok(close(n.amOsc.frequency.value, 9.0));
  assert.ok(close(n.noiseFilter.frequency.value, 540 * 1.15));
  engine.updateBreath({ ...b, breathValue: 0 });
  assert.equal(n.breathFilter.frequency.value, 160);
  assert.ok(close(n.breathGain.gain.value, 0.72 * 0.6 * 0.12));
  engine.updateBreath({ ...b, fadeGain: 0.5 });
  assert.ok(close(n.masterGain.gain.value, engine.getMix().masterVolume * 0.5));
  engine.destroy();
});

test('setMix, 바이노럴 토글, 노이즈 교체 크로스페이드', () => {
  const { engine, ctx } = startEngine('reset');
  const n = engine.getNodes();
  engine.setMix({ binauralEnabled: true });
  assert.equal(n.binauralGain.gain.value, BINAURAL_ON_GAIN);
  engine.setMix({ binauralEnabled: false, noiseLevel: 2, padLevel: -1 });
  assert.equal(n.binauralGain.gain.value, BINAURAL_OFF_GAIN);
  assert.equal(engine.getMix().noiseLevel, 1);
  assert.equal(engine.getMix().padLevel, 0);
  const old = n.noiseVoice;
  engine.setMix({ noiseType: 'pink' });
  assert.notEqual(n.noiseVoice, old);
  assert.equal(n.noiseVoice.type, 'pink');
  assert.equal(old.gain.gain.value, 0);
  assert.ok(old.src.stopped);
  assert.equal(n.noiseVoice.gain.gain.value, 1);
  assert.equal(engine.getMix().noiseType, 'pink');
  engine.setMix({ noiseType: 'radio' });
  assert.equal(engine.getMix().noiseType, 'pink');
  assert.ok(ctx.created.length > 0);
  engine.destroy();
});

test('setMode는 500ms 스무스 크로스페이드', () => {
  const { engine } = startEngine('reset');
  const n = engine.getNodes();
  engine.setMode(P('focus'));
  const ev = n.amOsc.frequency.events.at(-1);
  assert.equal(ev.kind, 'target');
  assert.equal(ev.v, 14);
  assert.ok(ev.tc * 4 <= 0.5 + 1e-9);
  assert.equal(n.binauralR.frequency.value, 184);
  assert.ok(close(n.amGain.gain.value, 0.875));
  assert.equal(n.noiseVoice.type, 'hybrid');
  assert.equal(engine.getTelemetry().protocolId, 'focus');
  assert.equal(engine.getTelemetry().modeChanges, 1);
  engine.destroy();
});

test('pause, resume, stop', async () => {
  const { engine, ctx } = startEngine('recover');
  engine.pause();
  assert.ok(engine.isPaused());
  assert.ok(engine.getNodes().masterGain.gain.value <= 0.001);
  ctx.state = 'suspended';
  await engine.resume();
  assert.ok(!engine.isPaused());
  assert.ok(ctx.resumeCalls >= 2);
  const n = engine.getNodes();
  engine.stop();
  assert.ok(!engine.isRunning());
  assert.equal(engine.getNodes(), null);
  assert.ok(n.oscList.every((o) => o.stopped));
  // 다시 시작 가능
  engine.start(P('sleep'));
  assert.ok(engine.isRunning());
  assert.equal(engine.getTelemetry().protocolId, 'sleep');
  engine.destroy();
});

test('밖에서 멎은 소리 장치는 wake로 다시 켜고, 손님이 멈춘 소리는 그대로 둔다', async () => {
  const { engine, ctx } = startEngine('reset');
  for (const state of ['interrupted', 'suspended']) { // 아이폰은 전화나 화면 잠금 뒤에 interrupted로 남는다
    ctx.state = state;
    await engine.wake();
    assert.equal(ctx.state, 'running', state);
  }
  const calls = ctx.resumeCalls;
  await engine.wake();
  assert.equal(ctx.resumeCalls, calls); // 도는 중에는 부르지 않는다
  engine.pause();
  ctx.state = 'interrupted';
  await engine.wake();
  assert.equal(ctx.state, 'interrupted');
  await engine.resume(); // 손님이 이어 하기를 누르면 interrupted에서도 돌아온다
  assert.equal(ctx.state, 'running');
  engine.stop();
  ctx.state = 'suspended';
  await engine.wake();
  assert.equal(ctx.state, 'suspended');
  engine.destroy();
});

test('소리가 앱 밖에서 멎으면 숨도 함께 멈추고, 다시 나면 함께 이어진다', async () => {
  const Base = makeMockCtx();
  const Ctx = class extends Base { // 상태가 바뀌면 알리는 소리 장치
    addEventListener(_name, fn) { this.tell = fn; }
    go(state) { this.state = state; this.tell?.(); }
    resume() { this.resumeCalls++; if (this.state !== 'running') this.go('running'); return Promise.resolve(); }
    suspend() { this.suspendCalls++; if (this.state === 'running') this.go('suspended'); return Promise.resolve(); }
  };
  const nap = (ms) => new Promise((done) => setTimeout(done, ms));
  let session = null;
  const sound = createSoundEngine({ AudioContextClass: Ctx, onCut: (cut) => { if (cut) session.pause(); else session.resume(); } });
  session = createSessionEngine({ soundEngine: sound, storage: createCalmStorage(memStore()), scheduleFrame: () => 0, cancelFrame: () => {} });
  const status = () => session.getState().status;
  session.start();
  const ctx = Base.instances[0];
  assert.equal(status(), 'running');
  for (const halted of ['suspended', 'interrupted']) { // 잠금 화면의 멈춤과 이어폰은 suspended, 전화는 interrupted
    ctx.go(halted);
    assert.equal(status(), 'paused', halted);
    await nap(360);
    assert.equal(ctx.suspendCalls, 0, '앱이 한 번 더 재우면 잠금 화면의 재생이 듣지 않는다');
    ctx.go('running');
    assert.equal(status(), 'running', halted);
  }
  // 멈춘 채 앱으로 돌아온 손님은 앱의 단추로 이어 간다
  ctx.go('suspended');
  session.resume();
  assert.deepEqual([status(), ctx.state], ['running', 'running']);
  // 앱에서 멈춘 숨은 장치가 밖에서 켜져도 멈춰 있다
  session.pause();
  await nap(360);
  assert.equal(ctx.suspendCalls, 1);
  ctx.go('running');
  assert.equal(status(), 'paused');
  session.resume();
  // 장치가 다 잠들기 전에 이어 하면 소리가 남는다
  let land = null;
  ctx.suspend = () => { land = () => ctx.go('suspended'); return Promise.resolve(); };
  session.pause();
  await nap(360);
  session.resume();
  land();
  assert.deepEqual([status(), ctx.state], ['running', 'running']);
  // 소리를 모두 끄고 눈으로 쉬는 숨은 상관없이 흐른다
  session.setMix({ layers: Object.fromEntries(LAYER_KEYS.map((k) => [k, 0])), binauralEnabled: false });
  ctx.go('interrupted');
  assert.equal(status(), 'running');
  ctx.go('running');
  session.stop();
  ctx.go('suspended');
  assert.equal(status(), 'completed');
  session.destroy();
  sound.destroy();
});

test('낼 소리가 없으면 장치를 재우고, 다시 시작하면 깨운다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { engine, ctx } = startEngine('reset');
  const seen = () => [ctx.state, ctx.suspendCalls];
  engine.stop();
  t.mock.timers.tick(1900);
  assert.deepEqual(seen(), ['running', 0], '마지막 소리가 다 사그라들기를 기다린다');
  engine.start(P('reset')); // 끝 화면의 「다시 시작하기」
  t.mock.timers.tick(5000);
  assert.deepEqual(seen(), ['running', 0]);
  engine.stop();
  engine.stop();
  t.mock.timers.tick(2100);
  assert.deepEqual(seen(), ['suspended', 1]);
  engine.previewMode(P('focus')); // 첫 화면으로 가면 다시 깬다
  t.mock.timers.tick(5000);
  assert.deepEqual(seen(), ['running', 1]);
  engine.stopPreview();
  t.mock.timers.tick(2100);
  assert.deepEqual(seen(), ['suspended', 2]);
  engine.destroy();
});

test('숨을 시작한 동안만 아이폰의 무음 스위치를 넘고, 미리 듣기와 소리를 모두 끈 숨은 다른 앱의 음악을 막지 않는다', async () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const audioSession = { type: 'auto' };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { audioSession } });
  try {
    const engine = createSoundEngine({ AudioContextClass: makeMockCtx() });
    engine.previewMode(P('reset'));
    assert.equal(audioSession.type, 'auto');
    engine.stopPreview();
    engine.start(P('reset'));
    assert.equal(audioSession.type, 'playback');
    engine.pause();
    assert.equal(audioSession.type, 'playback');
    const { layers } = engine.getMix();
    engine.setLayers(Object.fromEntries(Object.keys(layers).map((k) => [k, 0])));
    assert.equal(audioSession.type, 'auto');
    engine.setLayers(layers);
    assert.equal(audioSession.type, 'playback');
    engine.stop();
    assert.equal(audioSession.type, 'playback'); // 사그라드는 동안은 그대로 두고, 다 사그라들면 놓는다
    await new Promise((done) => setTimeout(done, 460));
    assert.equal(audioSession.type, 'auto');
    engine.destroy();
  } finally {
    if (had) Object.defineProperty(globalThis, 'navigator', had); else delete globalThis.navigator;
  }
});

test('숨이 1초에 한 번만 와도 소리가 계단처럼 튀지 않게 느리게 따라간다', () => {
  const { engine, ctx } = startEngine('reset');
  const n = engine.getNodes();
  const b = evaluateBreathState(P('reset'), 90, 180);
  const pace = () => n.breathGain.gain.events.at(-1).tc;
  engine.updateBreath(b);
  ctx.currentTime += 0.016;
  engine.updateBreath(b);
  assert.ok(close(pace(), 0.1));
  ctx.currentTime += 1;
  engine.updateBreath(b);
  assert.ok(close(pace(), 0.5));
  ctx.currentTime += 30;
  engine.updateBreath(b);
  assert.ok(close(pace(), 0.6));
  engine.destroy();
});

test('최소 Mock 환경 폴백 (WaveShaper, Merger, Analyser 없음)', () => {
  const { engine, ctx } = startEngine('focus', { minimal: true });
  const n = engine.getNodes();
  assert.ok(engine.isRunning());
  assert.equal(n.limiter, undefined);
  assert.equal(n.analyser, undefined);
  assert.ok(n.masterGain.outputs.some((o) => o.dest === ctx.destination));
  const tel = engine.getTelemetry();
  assert.deepEqual(tel.fallbacks, { waveShaper: true, merger: true, analyser: true });
  assert.equal(tel.level, 0);
  engine.updateBreath(evaluateBreathState(P('focus'), 10, 600));
  engine.setMix({ binauralEnabled: true });
  engine.destroy();
});

test('AudioContext가 없으면 명확한 오류', () => {
  const saved = [globalThis.AudioContext, globalThis.webkitAudioContext];
  delete globalThis.AudioContext;
  delete globalThis.webkitAudioContext;
  try {
    const e = createSoundEngine();
    assert.throws(() => e.start(P('reset')));
    assert.equal(e.isRunning(), false);
  } finally {
    if (saved[0]) globalThis.AudioContext = saved[0];
    if (saved[1]) globalThis.webkitAudioContext = saved[1];
  }
});

// ---------------------------------------------------------------- 4. storage
function memStore(initial) {
  const map = new Map(initial ? Object.entries(initial) : []);
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), map };
}

test('storage: 오늘 기록, 연속 일수, 30개 제한', () => {
  let clock = new Date(2026, 11, 8, 10, 0, 0);
  const ls = memStore();
  const s = createCalmStorage(ls, { now: () => clock });
  assert.equal(s.key, 'synk.calm.v1');
  assert.deepEqual(s.getToday(), { date: '2026-12-08', seconds: 0, minutes: 0, sessions: 0 });
  assert.equal(s.recordSession({ protocolId: 'reset', durationSec: 180, completedSec: 10 }), null);
  s.recordSession({ protocolId: 'reset', durationSec: 180, completedSec: 180, completed: true });
  s.recordSession({ protocolId: 'focus', durationSec: 600, completedSec: 600, completed: true });
  assert.deepEqual(s.getToday(), { date: '2026-12-08', seconds: 780, minutes: 13, sessions: 2 });
  assert.equal(s.getStreak(), 1);
  clock = new Date(2026, 11, 9, 9);
  s.recordSession({ protocolId: 'sleep', durationSec: 1200, completedSec: 1200, completed: true });
  assert.equal(s.getStreak(), 2);
  assert.equal(s.getToday().sessions, 1);
  clock = new Date(2026, 11, 10, 23);
  assert.equal(s.getStreak(), 2, '어제 기록이 있으면 유지');
  clock = new Date(2026, 11, 12, 9);
  assert.equal(s.getStreak(), 0, '하루 이상 끊기면 0');
  s.recordSession({ protocolId: 'reset', durationSec: 180, completedSec: 180 });
  assert.equal(s.getStreak(), 1);
  for (let i = 0; i < 40; i++) s.recordSession({ protocolId: 'reset', durationSec: 180, completedSec: 60 });
  assert.equal(s.getHistory().length, 30);
  assert.ok(JSON.parse(ls.map.get(STORAGE_KEY)).history.length === 30);
  const sum = s.getSummary();
  assert.equal(sum.streakDays, 1);
  assert.equal(sum.todaySessions, 41);
});

test('storage: 월말 연속과 로컬 날짜 키', () => {
  assert.equal(toLocalDateKey(new Date(2026, 0, 5, 0, 30)), '2026-01-05');
  let clock = new Date(2026, 10, 30, 22);
  const s = createCalmStorage(memStore(), { now: () => clock });
  s.recordSession({ protocolId: 'reset', completedSec: 180 });
  clock = new Date(2026, 11, 1, 7);
  s.recordSession({ protocolId: 'reset', completedSec: 180 });
  assert.equal(s.getStreak(), 2);
});

test('storage: 손상된 JSON 복구와 믹스 저장', () => {
  const ls = memStore({ [STORAGE_KEY]: '{broken json' });
  const s = createCalmStorage(ls, { now: () => new Date(2026, 11, 8) });
  assert.equal(s.getToday().sessions, 0);
  assert.equal(s.getMix('reset'), null);
  s.saveMix('reset', { noiseType: 'pink', noiseLevel: 0.3, binauralEnabled: true, masterVolume: 5, junk: 1 });
  assert.deepEqual(s.getMix('reset'), { noiseType: 'pink', noiseLevel: 0.3, binauralEnabled: true, masterVolume: 1 });
  s.saveMix('reset', { padLevel: 0.2, noiseType: 'radio' });
  assert.deepEqual(s.getMix('reset'), { noiseType: 'pink', noiseLevel: 0.3, binauralEnabled: true, masterVolume: 1, padLevel: 0.2 });
  // 잘못된 형태도 복구
  const ls2 = memStore({ [STORAGE_KEY]: JSON.stringify({ daily: 'x', streak: { count: -3 }, history: 'no', mixes: [] }) });
  const s2 = createCalmStorage(ls2);
  assert.equal(s2.getStreak(), 0);
  assert.deepEqual(s2.getHistory(), []);
  // 쓰기 실패하는 저장소와 저장소 없음
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  const s3 = createCalmStorage(broken);
  assert.doesNotThrow(() => s3.recordSession({ completedSec: 100 }));
  const s4 = createCalmStorage(null);
  s4.recordSession({ protocolId: 'reset', completedSec: 120 });
  assert.equal(s4.getToday().minutes, 2);
  s4.reset();
  assert.equal(s4.getToday().minutes, 0);
});

// ---------------------------------------------------------------- 4. session-engine
function makeHarness(opts = {}) {
  let t = 0;
  const frames = new Map();
  let nextId = 1;
  const calls = [];
  const sound = new Proxy({}, {
    get: (_, name) => (...args) => { calls.push([name, ...args]); },
  });
  const storage = createCalmStorage(memStore(), { now: () => new Date(2026, 11, 8, 12) });
  const engine = createSessionEngine({
    soundEngine: sound,
    storage,
    now: () => t,
    scheduleFrame: (cb) => { const id = nextId++; frames.set(id, cb); return id; },
    cancelFrame: (id) => frames.delete(id),
    ...opts,
  });
  const advance = (ms, step = 1000 / 60) => {
    const end = t + ms;
    while (t < end) {
      t = Math.min(end, t + step);
      const pending = [...frames.entries()];
      frames.clear();
      for (const [, cb] of pending) cb(t);
    }
  };
  return { engine, calls, storage, advance, frames, setTime: (v) => { t = v; } };
}

test('session: idle -> running -> paused -> running -> completed', () => {
  const h = makeHarness();
  const { engine, calls } = h;
  const seen = [];
  const unsub = engine.subscribe((s) => seen.push(s.status));
  assert.equal(engine.getState().status, SESSION_STATUS.IDLE);
  assert.equal(engine.getState().protocolId, 'reset');
  assert.equal(engine.getState().durationSec, 180);
  assert.equal(engine.getState().breath.phaseName, 'inhale');

  engine.start();
  assert.equal(engine.getState().status, 'running');
  assert.equal(calls.find((c) => c[0] === 'start')[1].id, 'reset');
  h.advance(10000);
  assert.ok(close(engine.getState().elapsedSec, 10, 1e-6));
  assert.ok(calls.filter((c) => c[0] === 'updateBreath').length >= 590, '60fps 틱');

  engine.pause();
  assert.equal(engine.getState().status, 'paused');
  assert.equal(h.frames.size, 0);
  h.advance(5000);
  assert.ok(close(engine.getState().elapsedSec, 10, 1e-6), '일시정지 중 시간 정지');
  engine.resume();
  assert.equal(calls.filter((c) => c[0] === 'resume').length, 1);
  h.advance(171000);
  const st = engine.getState();
  assert.equal(st.status, 'completed');
  assert.equal(st.elapsedSec, 180);
  assert.equal(st.lastResult.completed, true);
  assert.equal(st.lastResult.recorded, true);
  assert.ok(calls.some((c) => c[0] === 'stop'));
  assert.equal(h.frames.size, 0);
  assert.equal(h.storage.getToday().sessions, 1);
  assert.equal(h.storage.getToday().minutes, 3);
  assert.equal(st.lastResult.summary.todayMinutes, 3);
  assert.ok(seen.includes('paused') && seen.includes('completed'));
  unsub();
  const len = seen.length;
  engine.restart();
  assert.equal(engine.getState().status, 'running');
  assert.equal(seen.length, len, '구독 해지 후 알림 없음');
  engine.destroy();
});

test('session: 수동 마치기는 부분 기록', () => {
  const h = makeHarness();
  h.engine.start();
  h.advance(45000);
  h.engine.stop();
  const st = h.engine.getState();
  assert.equal(st.status, 'completed');
  assert.equal(st.lastResult.completed, false);
  assert.equal(h.storage.getHistory()[0].completedSec, 45);
  h.engine.reset();
  assert.equal(h.engine.getState().status, 'idle');
  assert.equal(h.engine.getState().elapsedSec, 0);
});

test('session: 모드, 시간, 믹스 변경', () => {
  const h = makeHarness();
  const { engine, calls } = h;
  engine.selectMode('sleep');
  assert.equal(engine.getState().durationSec, 1200);
  assert.equal(engine.getState().mix.noiseType, 'brown');
  engine.selectMode('nope');
  assert.equal(engine.getState().protocolId, 'sleep');
  engine.setDuration(900);
  assert.equal(engine.getState().durationSec, 900);
  engine.setDuration(5);
  assert.equal(engine.getState().durationSec, 60);
  engine.setMix({ noiseLevel: 0.2, binauralEnabled: true });
  assert.equal(h.storage.getMix('sleep').noiseLevel, 0.2);
  assert.ok(calls.some((c) => c[0] === 'setMix'));
  // 저장된 믹스가 다시 선택할 때 복원
  engine.selectMode('focus');
  assert.equal(engine.getState().mix.noiseType, 'hybrid');
  engine.selectMode('sleep');
  assert.equal(engine.getState().mix.noiseLevel, 0.2);
  assert.equal(engine.getState().mix.binauralEnabled, true);

  engine.start();
  h.advance(3000);
  engine.selectMode('recover');
  const modeCall = calls.filter((c) => c[0] === 'setMode').at(-1);
  assert.equal(modeCall[1].id, 'recover');
  assert.equal(engine.getState().status, 'running');
  assert.ok(engine.getState().elapsedSec < 0.01);
  h.advance(2000);
  // 실행 중 남은 시간보다 짧게 줄이면 즉시 완료
  engine.setDuration(60);
  h.advance(60000);
  assert.equal(engine.getState().status, 'completed');
  engine.destroy();
});

test('session: 구독자 오류가 엔진을 멈추지 않는다', () => {
  const h = makeHarness();
  h.engine.subscribe(() => { throw new Error('ui bug'); });
  assert.doesNotThrow(() => { h.engine.start(); h.advance(1000); });
  assert.equal(h.engine.getState().status, 'running');
});

test('session + 실제 sound-engine 통합', () => {
  const Ctx = makeMockCtx();
  const sound = createSoundEngine({ AudioContextClass: Ctx });
  let t = 0;
  const frames = [];
  const engine = createSessionEngine({
    soundEngine: sound,
    storage: createCalmStorage(memStore()),
    now: () => t,
    scheduleFrame: (cb) => frames.push(cb),
    cancelFrame: () => {},
  });
  engine.start();
  assert.ok(sound.isRunning());
  for (let i = 0; i < 600; i++) { t += 1000 / 60; const cb = frames.shift(); if (cb) cb(t); }
  assert.ok(sound.getTelemetry().breathCutoffHz > 160);
  engine.pause();
  assert.ok(sound.isPaused());
  engine.resume();
  engine.stop();
  assert.ok(!sound.isRunning());
  sound.destroy();
});

// ---------------------------------------------------------------- 4. platform-bridge
test('platform-bridge 감지', () => {
  assert.deepEqual(detectPlatformContext({}), { inPlatform: false, isDesktop: false, backHref: null, backLabel: null });
  assert.deepEqual(detectPlatformContext(undefined), { inPlatform: false, isDesktop: false, backHref: null, backLabel: null });
  const q = detectPlatformContext({ location: { search: '?from=platform', hostname: 'localhost' }, document: { referrer: '' } });
  assert.equal(q.inPlatform, true);
  assert.equal(q.isDesktop, false);
  assert.equal(q.backHref, '/');
  const d = detectPlatformContext({ location: { search: '' }, synkDesktop: { version: 1 } });
  assert.equal(d.isDesktop, true);
  assert.equal(d.inPlatform, true);
  const r = detectPlatformContext({ location: { search: '', hostname: 'calm.example' }, document: { referrer: 'https://synk.im/lab' } });
  assert.equal(r.inPlatform, true);
  const ext = detectPlatformContext({ location: { search: '', hostname: 'calm.example' }, document: { referrer: 'https://google.com/' } });
  assert.equal(ext.inPlatform, false);
  const back = detectPlatformContext({ location: { search: '?from=platform&back=/experiences' } });
  assert.equal(back.backHref, '/experiences');
  for (const evil of ['//evil.com', 'https://evil.com', 'javascript:alert(1)', '/\\evil.com']) {
    const e = detectPlatformContext({ location: { search: `?from=platform&back=${encodeURIComponent(evil)}` } });
    assert.equal(e.backHref, '/', evil);
  }
  const throwing = {};
  Object.defineProperty(throwing, 'location', { get() { throw new Error('cross-origin'); } });
  Object.defineProperty(throwing, 'synkDesktop', { get() { throw new Error('blocked'); } });
  assert.doesNotThrow(() => detectPlatformContext(throwing));
  assert.equal(detectPlatformContext(throwing).inPlatform, false);
});

// ---------------------------------------------------------------- 5. 코어 v2 확장 검증
test('v2 프로토콜 감각 메타와 UX/NSDR/평점 정본', () => {
  assert.deepEqual(PROTOCOLS.map((p) => p.cardTitle), ['과열 식히기', '초점 모으기', '깊은 이완', '밤의 전환']);
  assert.deepEqual(LAYER_KEYS, ['brown', 'rain', 'wind', 'train', 'pad', 'breathWave']);
  assert.equal(Object.keys(LAYER_META).length, 6);
  assert.equal(NSDR_GUIDES.length, 8);
  assert.equal(getCurrentNsdrGuide(0), NSDR_GUIDES[0]);
  assert.equal(getCurrentNsdrGuide(40), NSDR_GUIDES[1]);
  assert.equal(getCurrentNsdrGuide(320), NSDR_GUIDES[0]);
  assert.equal(Object.keys(RATING_LABELS).length, 5);
  assert.equal(UX_COPY.homePrompt, '지금 무엇이 필요할까요');
  for (const p of PROTOCOLS) {
    assert.ok(p.cardFeeling);
    for (const k of LAYER_KEYS) assert.equal(typeof p.defaultLayers[k], 'number');
  }
});

test('v2 사운드 엔진: 6종 공간 레이어, 자극 강도 3단, 미리듣기, 텔레메트리 파형', async () => {
  const { engine, ctx, pr } = startEngine('reset');
  await pr;
  const n = engine.getNodes();
  assert.ok(n.rainVoice && n.windVoice && n.trainVoice);
  assert.equal(n.windLfo.frequency.value, 0.075);
  assert.equal(n.trainLfo.frequency.value, 0.85);
  assert.equal(n.trainFilter.frequency.value, 155);

  // 6종 레이어 조절
  engine.setLayers({ rain: 0.8, wind: 0.5, train: 0.4 });
  assert.ok(n.rainGain.gain.value > 0.3);
  assert.ok(n.windGain.gain.value > 0.15);
  assert.ok(n.trainGain.gain.value > 0.15);

  // 자극 강도 3단 AM 깊이 변화
  const balancedDepth = engine.getTelemetry().amDepth;
  engine.setIntensity('gentle');
  const gentleDepth = engine.getTelemetry().amDepth;
  engine.setIntensity('deep');
  const deepDepth = engine.getTelemetry().amDepth;
  assert.ok(gentleDepth < balancedDepth && balancedDepth < deepDepth);

  // 텔레메트리 파형과 에너지
  const tel = engine.getTelemetry();
  assert.ok(tel.waveform instanceof Float32Array && tel.waveform.length === 64);
  assert.ok(tel.rms > 0 && tel.lowEnergy >= 0 && tel.lowEnergy <= 1);

  // 미리듣기(-12dB) 및 본 세션 전환
  engine.stop();
  await engine.previewMode(P('recover'));
  assert.ok(engine.isPreviewing());
  assert.ok(engine.getNodes().masterGain.gain.value <= 0.25);
  await engine.start(P('recover'));
  assert.ok(!engine.isPreviewing());
  assert.ok(engine.getNodes().masterGain.gain.value > 0.5);
  engine.stop();
  await engine.previewMode(P('sleep'));
  engine.stopPreview();
  assert.ok(!engine.isPreviewing() && !engine.isRunning());
  assert.ok(ctx.created.length > 0);
  engine.destroy();
});

test('v2 세션: 손끝 호흡 3.5초 들숨과 5.5초 날숨 연속 보간', () => {
  const h = makeHarness();
  h.engine.start();
  h.engine.setTouchBreathEnabled(true);
  assert.equal(h.engine.getState().touchBreathEnabled, true);
  assert.equal(h.engine.getState().breath.breathValue, 0);

  // 1.75초 동안 누르면 약 0.5 도달
  h.engine.setTouchHolding(true);
  h.advance(1750);
  assert.ok(close(h.engine.getState().breath.breathValue, 0.5, 0.03));
  assert.equal(h.engine.getState().breath.phaseName, 'inhale');
  assert.equal(h.engine.getState().breath.isManualTouch, true);

  // 추가로 2초 눌러 1.0 포화
  h.advance(2000);
  assert.equal(h.engine.getState().breath.breathValue, 1);

  // 떼고 2.75초 지나면 약 0.5로 하강
  h.engine.setTouchHolding(false);
  h.advance(2750);
  assert.ok(close(h.engine.getState().breath.breathValue, 0.5, 0.03));
  assert.equal(h.engine.getState().breath.phaseName, 'exhale');

  h.engine.setTouchBreathEnabled(false);
  assert.equal(h.engine.getState().touchBreathEnabled, false);
  h.engine.destroy();
});

test('v2 세션: 집중 자연 완료 시 3분 뇌 식히기 자동 전환 vs 수동 종료', () => {
  const h = makeHarness({ initialProtocolId: 'focus' });
  h.engine.setDuration(60);
  h.engine.setAutoCooldown(true);
  h.engine.start();
  h.advance(61000);

  const st = h.engine.getState();
  assert.equal(st.status, 'running');
  assert.equal(st.protocolId, 'reset');
  assert.equal(st.durationSec, 180);
  assert.equal(st.autoCooldownTransition, true);
  assert.equal(h.storage.getHistory().length, 1);
  assert.equal(h.storage.getHistory()[0].protocolId, 'focus');
  assert.ok(h.calls.some((c) => c[0] === 'setMode' && c[1].id === 'reset'));

  // 3분 쿨다운이 끝나면 정상 완료
  h.advance(181000);
  assert.equal(h.engine.getState().status, 'completed');
  assert.equal(h.storage.getHistory().length, 2);

  // 수동 종료 시에는 자동 전환하지 않음
  h.engine.selectMode('focus');
  h.engine.setAutoCooldown(true);
  h.engine.start();
  h.advance(40000);
  h.engine.stop();
  assert.equal(h.engine.getState().status, 'completed');
  assert.equal(h.engine.getState().protocolId, 'focus');
  h.engine.destroy();
});

test('v2 세션: recover NSDR 40초 순환 신체 이완 안내', () => {
  const h = makeHarness({ initialProtocolId: 'recover' });
  assert.equal(h.engine.getState().nsdrGuide, null, '대기 중에는 null');
  h.engine.start();
  assert.equal(h.engine.getState().nsdrGuide, NSDR_GUIDES[0]);
  h.advance(41000);
  assert.equal(h.engine.getState().nsdrGuide, NSDR_GUIDES[1]);
  h.engine.setNsdrEnabled(false);
  assert.equal(h.engine.getState().nsdrGuide, null);
  h.engine.destroy();
});

test('v2 저장소 및 세션: 프리셋 5개 제한, 2초 체감 점수, 주간 7일·최고 조합 집계', () => {
  const h = makeHarness();
  // 프리셋 6개 저장 시 최신 5개만 유지
  for (let i = 1; i <= 6; i++) {
    h.engine.setLayers({ rain: i * 0.1 });
    h.engine.saveCurrentPreset(`조합 ${i}`);
  }
  const presets = h.engine.getPresets();
  assert.equal(presets.length, 5);
  assert.equal(presets[0].name, '조합 6');
  assert.ok(!presets.some((p) => p.name === '조합 1'));

  // 프리셋 적용 + 자동 시작
  h.engine.applyPreset({ ...presets[0], protocolId: 'sleep', intensity: 'gentle' }, { autoStart: true });
  assert.equal(h.engine.getState().status, 'running');
  assert.equal(h.engine.getState().protocolId, 'sleep');
  assert.equal(h.engine.getState().mix.intensity, 'gentle');

  // 프리셋 삭제
  assert.equal(h.engine.deletePreset(presets[0].id), true);
  assert.equal(h.engine.getPresets().length, 4);

  // 세션 종료 후 체감 점수 기록 및 분석 집계
  h.advance(60000);
  h.engine.stop();
  h.engine.rateLastSession(5);
  const analytics = h.engine.getAnalytics();
  assert.equal(analytics.weeklyMinutes, 1);
  assert.equal(analytics.avgRating, 5);
  assert.equal(analytics.last7Days.length, 7);
  assert.equal(analytics.last7Days[6].label, '오늘');
  assert.equal(analytics.last7Days[6].minutes, 1);
  assert.equal(analytics.bestCombo.protocolId, 'sleep');
  assert.equal(analytics.bestCombo.avgRating, 5);
  h.engine.destroy();
});
