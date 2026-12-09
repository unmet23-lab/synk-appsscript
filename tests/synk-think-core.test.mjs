import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import * as core from '../experiences/synk-think/core/index.mjs';

const {
  COPY, formatWeekly,
  createSessionEngine, STATES, DUMP_LIMIT_MS, canTransition,
  createVoiceCapture, resolveLocalProcessing, createTranscriptBuffer, FINALIZE_WAIT_MS, FALLBACK_REASONS,
  stripFillers, splitSentences, extractPropositions, detectTension, buildForks, assertNoSpoiler, containsSpoiler, runSocratic,
  buildCard, verifyBrief, composeBrief, BRIEF_DIRECTIVE,
  detectSensitive, privacyState, SENSITIVE_FLAG,
  createThinkStorage, WEEKLY_KEY, TEMP_CARD_KEY, TEMP_CARD_TTL_MS, weekKey, isCardShape,
  createRingModel,
} = core;

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const APP = path.join(REPO, 'experiences', 'synk-think');
const CONTRACT = path.join(REPO, 'docs', 'SHIFT', '신규5종_20261209', 'WaveA_정밀계약_20261209.md');

// ---------------------------------------------------------------- 시험용 도구
function flatStrings(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => flatStrings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => flatStrings(x, out));
  return out;
}

function makeClock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms) => { t += ms; } };
}

// 가짜 타이머: 시험이 시간을 직접 흘린다.
function makeTimers() {
  let seq = 0;
  const timers = new Map();
  let now = 0;
  return {
    setTimer: (fn, ms) => { seq += 1; timers.set(seq, { fn, at: now + ms, ms }); return seq; },
    clearTimer: (id) => { timers.delete(id); },
    advance(ms) {
      now += ms;
      for (const [id, t] of [...timers.entries()].sort((a, b) => a[1].at - b[1].at)) {
        if (t.at <= now && timers.has(id)) { timers.delete(id); t.fn(); }
      }
    },
    pending: () => [...timers.values()],
  };
}

// 결과 이벤트 모양 흉내
function resultEvent(resultIndex, items) {
  const results = items.map(([transcript, isFinal]) => {
    const r = [{ transcript, confidence: 0.9 }];
    r.isFinal = isFinal;
    return r;
  });
  return { resultIndex, results };
}

function makeRecognitionEnv({ availability = 'available', availableThrows = false, noAvailable = false, startThrows = false, webkit = false } = {}) {
  const instances = [];
  const micCalls = [];
  class FakeRecognition {
    constructor() {
      this.started = false;
      this.stopped = false;
      this.aborted = false;
      instances.push(this);
    }
    start() {
      if (startThrows) throw new Error('InvalidStateError');
      this.started = true;
    }
    stop() { this.stopped = true; }
    abort() { this.aborted = true; }
  }
  if (!noAvailable) {
    FakeRecognition.availableCalls = [];
    FakeRecognition.available = async (opts) => {
      FakeRecognition.availableCalls.push(opts);
      if (availableThrows) throw new Error('boom');
      return availability;
    };
  }
  const env = {
    navigator: { mediaDevices: { [['get', 'User', 'Media'].join('')]: (...a) => { micCalls.push(a); return Promise.resolve({}); } } },
  };
  if (webkit) env.webkitSpeechRecognition = FakeRecognition; else env.SpeechRecognition = FakeRecognition;
  return { env, instances, micCalls, Ctor: FakeRecognition };
}

async function startCapture(opts = {}, envOpts = {}) {
  const timers = makeTimers();
  const kit = makeRecognitionEnv(envOpts);
  const finished = [];
  const pulses = [];
  const capture = createVoiceCapture({
    env: kit.env,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    onFinish: (r) => finished.push(r),
    onPulse: (p) => pulses.push(p.kind),
    ...opts,
  });
  capture.markNoticeShown();
  await capture.start();
  return { capture, timers, finished, pulses, ...kit, rec: kit.instances[kit.instances.length - 1] };
}

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  const writes = [];
  return {
    writes,
    map,
    get length() { return map.size; },
    key(i) { return [...map.keys()][i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { writes.push([k, v]); map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

function sampleCard(text = '이번 달에 신규 앱을 낼지 기존 고객 관리를 할지 고민이에요. 팀이 두 명뿐이라 아마 둘 다는 못 할 것 같아요.', preset = 'decision') {
  const s = runSocratic(text, preset);
  const answers = { [s.forks[0].id]: { choice: 'A' }, [s.forks[1].id]: { choice: 'B' } };
  return { s, card: buildCard({ text: s.cleaned, propositions: s.propositions, forks: s.forks, answers }) };
}

// ================================================================ 확정 문구표
test('확정 문구표 3.2절의 모든 문구가 COPY에 한 글자도 다르지 않게 들어 있다', () => {
  const doc = readFileSync(CONTRACT, 'utf8');
  const start = doc.indexOf('### 3.2 SYNK Think 확정 문구표');
  assert.ok(start > 0, '계약서 3.2절을 찾지 못했습니다');
  const rest = doc.slice(start).split('\n').slice(1).join('\n');
  const endRel = rest.search(/^#{2,3} /m);
  const section = endRel >= 0 ? rest.slice(0, endRel) : rest;
  assert.ok(section.length < rest.length || endRel < 0, '3.2절 끝 경계');
  const phrases = [...section.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  assert.ok(phrases.length >= 30, `문구 수가 너무 적습니다: ${phrases.length}`);
  const all = new Set(flatStrings(COPY));
  for (const p of phrases) assert.ok(all.has(p), `확정 문구 누락 또는 변형: ${p}`);
});

test('화면 문구와 생성 질문에 가운뎃점, 줄표, Claude Code 표기가 없다', () => {
  const presets = ['free', 'plan', 'decision', 'talk'];
  const forks = presets.flatMap((p) => buildForks('그냥 생각 정리', p));
  const userForks = presets.flatMap((p) => buildForks('이직 아니면 승진 준비', p));
  const neutral = assertNoSpoiler([{ question: '정답은 이쪽입니다' }, { question: '' }]).questions;
  const briefs = presets.flatMap((p) => {
    const { card } = sampleCard('이직 아니면 승진 준비가 고민이에요. 아마 둘 다는 어려울 것 같아요.', p);
    return [card.aiPromptBrief, composeBrief(card), ...flatStrings(card)];
  });
  const texts = [...flatStrings(COPY), ...flatStrings(forks), ...flatStrings(userForks), ...flatStrings(neutral), ...briefs, BRIEF_DIRECTIVE];
  assert.ok(userForks.some((f) => f.axis === 'user-tension'), '사용자 대립항 갈림길 포함');
  for (const t of texts) {
    assert.ok(!t.includes('·'), `가운뎃점: ${t}`);
    assert.ok(!t.includes('—'), `줄표: ${t}`);
    assert.ok(!/claude\s*code/i.test(t), `표기: ${t}`);
  }
});

test('주간 조용한 기록 문구는 확정 틀에 숫자만 채운다', () => {
  assert.equal(formatWeekly({ sessions: 3, forks: 6 }), '이번 주 내 생각을 먼저 정리한 작업 3회, 스스로 좁힌 결정 갈림길 6건');
  assert.equal(formatWeekly({ sessions: -1, forks: NaN }), '이번 주 내 생각을 먼저 정리한 작업 0회, 스스로 좁힌 결정 갈림길 0건');
});

// ================================================================ 90초 상태기계
test('상태기계: 글 경로 idle → dumping_text → review_text → forking → card', () => {
  const eng = createSessionEngine();
  assert.equal(eng.state, STATES.IDLE);
  eng.startText();
  assert.equal(eng.state, 'dumping_text');
  eng.updateText('기획 고민');
  eng.submitText();
  assert.equal(eng.state, 'review_text');
  eng.requestQuestions();
  assert.equal(eng.state, 'forking');
  eng.completeCard();
  assert.equal(eng.state, 'card');
  eng.reset();
  assert.equal(eng.state, 'idle');
  assert.equal(eng.text, '');
});

test('상태기계: 음성 경로는 dumping_voice → review_text로 전사를 그대로 넘긴다', () => {
  const eng = createSessionEngine();
  eng.startVoice();
  assert.equal(eng.state, 'dumping_voice');
  eng.finishVoice('말한 내용 그대로');
  assert.equal(eng.state, 'review_text');
  assert.equal(eng.text, '말한 내용 그대로');
  assert.equal(eng.fallback, null);
});

test('상태기계: 허용되지 않은 전이는 BAD_TRANSITION으로 막는다', () => {
  const eng = createSessionEngine();
  assert.throws(() => eng.requestQuestions('x'), { code: 'BAD_TRANSITION' });
  assert.throws(() => eng.completeCard(), { code: 'BAD_TRANSITION' });
  assert.throws(() => eng.finishVoice('x'), { code: 'BAD_TRANSITION' });
  assert.equal(canTransition('idle', 'forking'), false);
  assert.equal(canTransition('dumping_voice', 'review_text'), true);
});

test('상태기계: 글 모드는 90초가 지나면 적은 글을 지킨 채 review_text로 간다', () => {
  const clock = makeClock();
  const eng = createSessionEngine({ now: clock.now });
  eng.startText();
  eng.updateText('여기까지 적었다');
  clock.advance(DUMP_LIMIT_MS - 1);
  assert.equal(eng.tick().expired, false);
  assert.equal(eng.state, 'dumping_text');
  clock.advance(1);
  const r = eng.tick();
  assert.equal(r.expired, true);
  assert.equal(r.mode, 'text');
  assert.equal(eng.state, 'review_text');
  assert.equal(eng.text, '여기까지 적었다');
  assert.equal(DUMP_LIMIT_MS, 90_000);
});

test('상태기계: 음성 모드는 90초 만료를 알리고, 정상 종료 결과를 받을 때까지 기다린다', () => {
  const clock = makeClock();
  const events = [];
  const eng = createSessionEngine({ now: clock.now, onChange: (s) => events.push(s.event) });
  eng.startVoice();
  clock.advance(90_000);
  const r = eng.tick();
  assert.deepEqual([r.expired, r.mode], [true, 'voice']);
  assert.equal(eng.state, 'dumping_voice');
  assert.ok(events.includes('voice_expired'));
  assert.equal(eng.tick().expired, false, '만료 알림은 한 번만');
  eng.finishVoice('끝까지 말한 내용');
  assert.equal(eng.state, 'review_text');
});

test('상태기계: 빈 글로는 질문을 받지 않고, 프리셋은 시작 전에만 바꾼다', () => {
  const eng = createSessionEngine();
  eng.setPreset('decision');
  assert.equal(eng.preset, 'decision');
  assert.throws(() => eng.setPreset('nope'), { code: 'BAD_PRESET' });
  eng.startText();
  assert.throws(() => eng.setPreset('plan'), { code: 'BAD_TRANSITION' });
  eng.submitText('   ');
  assert.throws(() => eng.requestQuestions(), { code: 'EMPTY_TEXT' });
  assert.equal(eng.state, 'review_text');
});

// ================================================================ 음성: 고지와 기기 인식
test('음성: 외부 전송 고지를 띄우기 전에는 시작하지 않는다', async () => {
  const kit = makeRecognitionEnv();
  const capture = createVoiceCapture({ env: kit.env });
  await assert.rejects(() => capture.start(), { code: 'NOTICE_REQUIRED' });
  assert.equal(kit.instances.length, 0);
});

test('음성: 한국어가 available로 확인될 때만 processLocally = true', async () => {
  const { rec, Ctor, capture } = await startCapture({}, { availability: 'available' });
  assert.deepEqual(Ctor.availableCalls[0], { langs: ['ko-KR'], processLocally: true });
  assert.equal(rec.processLocally, true);
  assert.equal(capture.processLocally, true);
  assert.equal(rec.lang, 'ko-KR');
  assert.equal(rec.continuous, true);
  assert.equal(rec.interimResults, true);
});

test('음성: downloadable, unavailable이면 processLocally = false로 진행한다', async () => {
  for (const availability of ['downloadable', 'downloading', 'unavailable']) {
    const { rec } = await startCapture({}, { availability });
    assert.equal(rec.processLocally, false, availability);
    assert.equal(rec.started, true);
  }
});

test('음성: available API가 없거나 예외를 던지면 processLocally = false', async () => {
  const a = await startCapture({}, { noAvailable: true, webkit: true });
  assert.equal(a.rec.processLocally, false);
  assert.equal(a.capture.availability, 'api-missing');
  const b = await startCapture({}, { availableThrows: true });
  assert.equal(b.rec.processLocally, false);
  assert.equal(b.capture.availability, 'error');
});

test('음성: available 확인이 멈추면 시간 초과 뒤 processLocally = false', async () => {
  const never = { available: () => new Promise(() => {}) };
  const r = await resolveLocalProcessing(never, 'ko-KR', { timeoutMs: 5 });
  assert.deepEqual(r, { processLocally: false, availability: 'timeout' });
});

test('음성: 기기 인식 중 language-not-supported면 processLocally = false로 다시 열고 앞 전사를 지킨다', async () => {
  const { rec, instances, finished, capture } = await startCapture({}, { availability: 'available' });
  rec.onresult(resultEvent(0, [['앞서 말한 문장', true], ['잠정', false]]));
  rec.onerror({ error: 'language-not-supported' });
  rec.onend();
  assert.equal(finished.length, 0, '폴백으로 끝내지 않는다');
  assert.equal(instances.length, 2);
  const second = instances[1];
  assert.equal(second.processLocally, false);
  assert.equal(second.started, true);
  second.onresult(resultEvent(0, [['이어서 말함', true]]));
  assert.equal(capture.transcript, '앞서 말한 문장 잠정 이어서 말함');
});

test('음성: processLocally = false에서 language-not-supported면 전사를 지킨 채 폴백한다', async () => {
  const { rec, finished } = await startCapture({}, { availability: 'unavailable' });
  rec.onresult(resultEvent(0, [['말한 것', true]]));
  rec.onerror({ error: 'language-not-supported' });
  assert.equal(finished.length, 1);
  assert.equal(finished[0].fallbackReason, 'language-not-supported');
  assert.equal(finished[0].text, '말한 것');
});

// ================================================================ 음성: 전 오류 누적 전사 보존 폴백
test('음성: 미지원 브라우저는 바로 폴백으로 끝난다(빈 전사, unsupported)', async () => {
  const finished = [];
  const capture = createVoiceCapture({ env: {}, onFinish: (r) => finished.push(r) });
  capture.markNoticeShown();
  await capture.start();
  assert.equal(finished.length, 1);
  assert.equal(finished[0].fallbackReason, 'unsupported');
  assert.equal(finished[0].text, '');
  assert.equal(capture.status, 'done');
});

test('음성: start() 예외는 start-exception 폴백으로 끝난다', async () => {
  const { finished, capture } = await startCapture({}, { startThrows: true });
  assert.equal(finished.length, 1);
  assert.equal(finished[0].fallbackReason, 'start-exception');
  assert.equal(capture.status, 'done');
});

for (const code of ['not-allowed', 'service-not-allowed', 'network', 'no-speech', 'aborted', 'audio-capture']) {
  test(`음성: ${code} 오류에도 확정 전사와 마지막 잠정 문장을 1글자도 잃지 않는다`, async () => {
    const { rec, finished } = await startCapture();
    rec.onresult(resultEvent(0, [['첫 문장은 확정', true]]));
    rec.onresult(resultEvent(1, [['첫 문장은 확정', true], ['둘째 문장도 확정', true], ['셋째는 아직 잠정', false]]));
    rec.onerror({ error: code });
    rec.onend?.(); // 오류 뒤 따라오는 onend는 무시
    assert.equal(finished.length, 1);
    assert.equal(finished[0].fallbackReason, code);
    assert.equal(finished[0].text, '첫 문장은 확정 둘째 문장도 확정 셋째는 아직 잠정');
    assert.ok(FALLBACK_REASONS.includes(code));
    assert.equal(rec.aborted, true, '마이크를 놓는다');
  });
}

test('음성: 오류 없이 갑자기 끝나도(onend) unexpected-end 폴백으로 전사를 지킨다', async () => {
  const { rec, finished } = await startCapture();
  rec.onresult(resultEvent(0, [['중간까지', true], ['말하다 끊김', false]]));
  rec.onend();
  assert.equal(finished[0].fallbackReason, 'unexpected-end');
  assert.equal(finished[0].text, '중간까지 말하다 끊김');
});

test('음성 폴백 결과가 상태기계를 거쳐 review_text 편집 칸까지 그대로 간다', async () => {
  const eng = createSessionEngine();
  eng.startVoice();
  const timers = makeTimers();
  const kit = makeRecognitionEnv();
  const capture = createVoiceCapture({
    env: kit.env, setTimer: timers.setTimer, clearTimer: timers.clearTimer,
    onFinish: ({ text, fallbackReason }) => eng.finishVoice(text, { fallbackReason }),
  });
  capture.markNoticeShown();
  await capture.start();
  kit.instances[0].onresult(resultEvent(0, [['네트워크가 끊기기 전 말', false]]));
  kit.instances[0].onerror({ error: 'network' });
  assert.equal(eng.state, 'review_text');
  assert.equal(eng.text, '네트워크가 끊기기 전 말');
  assert.equal(eng.fallback, 'network');
  assert.equal(COPY.notices.voiceFallback, '마이크를 쓸 수 없거나 음성 인식이 끊겼습니다. 지금까지 적힌 내용부터 글로 이어서 정리할 수 있습니다.');
});

// ================================================================ 음성: 정상 종료 400ms
test('음성 정상 종료: stop() 뒤 마지막 확정 결과와 onend를 400ms 안에 받아 결합한다', async () => {
  const { rec, finished, capture, timers } = await startCapture();
  rec.onresult(resultEvent(0, [['처음 확정', true], ['마무리 잠정', false]]));
  capture.finish();
  assert.equal(rec.stopped, true);
  assert.equal(capture.status, 'stopping');
  assert.equal(timers.pending()[0].ms, FINALIZE_WAIT_MS);
  assert.equal(FINALIZE_WAIT_MS, 400);
  timers.advance(150);
  rec.onresult(resultEvent(1, [['처음 확정', true], ['마무리 확정됨', true]]));
  rec.onend();
  assert.equal(finished.length, 1);
  assert.equal(finished[0].fallbackReason, null);
  assert.equal(finished[0].endedBy, 'end');
  assert.equal(finished[0].text, '처음 확정 마무리 확정됨');
  assert.equal(timers.pending().length, 0, '대기 타이머 정리');
});

test('음성 정상 종료: onend가 오지 않으면 400ms에 확정 전사 + 잔여 잠정 문장을 결합해 넘긴다', async () => {
  const { rec, finished, capture, timers } = await startCapture();
  rec.onresult(resultEvent(0, [['확정 하나', true], ['남은 잠정 문장', false]]));
  capture.finish();
  timers.advance(399);
  assert.equal(finished.length, 0);
  timers.advance(1);
  assert.equal(finished.length, 1);
  assert.equal(finished[0].endedBy, 'timeout');
  assert.equal(finished[0].fallbackReason, null);
  assert.equal(finished[0].text, '확정 하나 남은 잠정 문장');
  assert.equal(rec.aborted, true, '마이크를 놓는다');
});

test('음성 정상 종료: 90초 만료 → finish() 경로도 400ms 결합 뒤 review_text로 간다', async () => {
  const clock = makeClock();
  const eng = createSessionEngine({ now: clock.now });
  eng.startVoice();
  const timers = makeTimers();
  const kit = makeRecognitionEnv();
  const capture = createVoiceCapture({
    env: kit.env, setTimer: timers.setTimer, clearTimer: timers.clearTimer,
    onFinish: ({ text, fallbackReason }) => eng.finishVoice(text, { fallbackReason }),
  });
  capture.markNoticeShown();
  await capture.start();
  kit.instances[0].onresult(resultEvent(0, [['90초 동안 말한 것', true], ['마지막 꼬리', false]]));
  clock.advance(90_000);
  if (eng.tick().mode === 'voice') capture.finish();
  timers.advance(400);
  assert.equal(eng.state, 'review_text');
  assert.equal(eng.text, '90초 동안 말한 것 마지막 꼬리');
  assert.equal(eng.fallback, null);
});

test('음성: 취소(cancel)는 결과를 넘기지 않고 인식기를 놓는다', async () => {
  const { rec, finished, capture } = await startCapture();
  rec.onresult(resultEvent(0, [['지울 말', true]]));
  capture.cancel();
  assert.equal(rec.aborted, true);
  assert.equal(finished.length, 0);
  assert.equal(capture.transcript, '');
  assert.equal(capture.status, 'idle');
});

test('음성: 링은 인식 이벤트 박자로만 움직이고 마이크 스트림을 따로 열지 않는다', async () => {
  const { rec, pulses, micCalls } = await startCapture();
  rec.onaudiostart();
  rec.onsoundstart();
  rec.onspeechstart();
  rec.onresult(resultEvent(0, [['안녕', false]]));
  rec.onspeechend();
  assert.deepEqual(pulses, ['audio', 'sound', 'speech', 'result', 'quiet']);
  assert.equal(micCalls.length, 0, '음성 인식 중 별도 마이크 점유 0회');
});

test('전사 그릇: 같은 자리의 잠정 문장은 확정으로 바뀌고, 결과 순서를 지킨다', () => {
  const b = createTranscriptBuffer();
  b.applyResultEvent(resultEvent(0, [['하나', false]]));
  assert.equal(b.text(), '하나');
  b.applyResultEvent(resultEvent(0, [['하나 확정', true], ['둘', false]]));
  assert.equal(b.finalText(), '하나 확정');
  assert.equal(b.text(), '하나 확정 둘');
  b.applyResultEvent({ resultIndex: 1, results: Object.assign([resultEvent(0, [['하나 확정', true]]).results[0], resultEvent(0, [['둘 확정', true]]).results[0]]) });
  assert.equal(b.text(), '하나 확정 둘 확정');
});

// ================================================================ 소크라테스 엔진, Anti-Crutch
test('필러 제거: 단독 말버릇만 지우고 뜻 있는 말은 남긴다', () => {
  const out = stripFillers('음 그러니까 어 이번 기획은 막 진짜 고객 그 그 고객 인터뷰부터 해야 할 것 같아요');
  assert.equal(out, '이번 기획은 고객 인터뷰부터 해야 할 것 같아요', '말 더듬기 되풀이도 하나로');
  assert.equal(stripFillers('그래서 그림 그리기'), '그래서 그림 그리기');
});

test('핵심 명제는 최대 3줄이고 원래 순서를 지킨다', () => {
  const text = '첫째 이야기입니다. 신규 앱을 낼지 고민이에요. 셋째 이야기인데 중요해요. 넷째는 걱정이에요. 다섯째 문장도 결정이 필요해요.';
  const props = extractPropositions(text);
  assert.ok(props.length <= 3 && props.length >= 1);
  const idx = props.map((p) => text.indexOf(p.replace(/…$/, '')));
  assert.ok(idx.every((i) => i >= 0), `원문에서 찾지 못한 명제: ${idx}`);
  assert.deepEqual(idx, [...idx].sort((a, b) => a - b));
  assert.deepEqual(extractPropositions('   '), []);
});

test('말로 한 글은 이음말에서 문장을 나눈다', () => {
  const parts = splitSentences('이번 달 매출이 줄었어 그래서 광고를 늘릴지 고민 중이야 근데 돈이 빠듯해');
  assert.equal(parts.length, 3);
});

test('갈림길 질문은 정확히 2개, 선택지는 선택 A, 선택 B, 직접 적기', () => {
  for (const preset of ['free', 'plan', 'decision', 'talk', 'unknown']) {
    const forks = buildForks('생각 정리', preset);
    assert.equal(forks.length, 2, preset);
    for (const f of forks) {
      assert.deepEqual(f.options.map((o) => o.label), ['선택 A', '선택 B', '직접 적기']);
      assert.ok(/[?]$/.test(f.question));
    }
  }
});

test('사용자가 말한 두 갈래를 첫 질문의 선택 A, 선택 B로 돌려준다', () => {
  assert.deepEqual(detectTension('이번 달에 신규 앱을 낼지 기존 고객 관리를 할지 고민이에요.'), { a: '신규 앱을 낼지', b: '기존 고객 관리를 할지' });
  assert.deepEqual(detectTension('이직 아니면 승진 준비'), { a: '이직', b: '승진 준비' });
  assert.equal(detectTension('오늘은 날씨가 좋다'), null);
  const forks = buildForks('서울 vs 부산 지사 중 어디에 낼까', 'decision');
  assert.equal(forks[0].axis, 'user-tension');
  assert.ok(forks[0].options[0].detail.includes('서울'));
  assert.ok(forks[0].options[1].detail.includes('부산 지사'));
});

test('Anti-Crutch: 해답 제시 질문은 중립 질문으로 바꾸고 선택지 해답 설명은 비운다', () => {
  const { questions, blocked } = assertNoSpoiler([
    { id: 'fork1', question: '정답은 신규 앱입니다. 바로 출시하세요.', options: [{ id: 'A', detail: '출시를 추천합니다' }, { id: 'B', detail: '미루는 쪽' }] },
    { id: 'fork2', question: '무엇을 먼저 지키고 싶나요', options: [] },
    { id: 'fork3', question: '세 번째 질문?', options: [] },
  ]);
  assert.equal(questions.length, 2);
  assert.ok(!containsSpoiler(questions[0].question));
  assert.equal(questions[0].options.find((o) => o.id === 'A').detail, '');
  assert.equal(questions[0].options.find((o) => o.id === 'B').detail, '미루는 쪽');
  assert.equal(questions[1].question, '무엇을 먼저 지키고 싶나요?');
  assert.ok(blocked.some((b) => b.field === 'question'));
  assert.ok(blocked.some((b) => b.field === 'option:A'));
});

test('Anti-Crutch: throw 모드는 해답 표현을 SpoilerError로 막는다', () => {
  assert.throws(() => assertNoSpoiler([{ question: '이렇게 하면 됩니다' }, { question: '좋은가요?' }], { mode: 'throw' }), { code: 'SPOILER_BLOCKED' });
  assert.throws(() => assertNoSpoiler([{ question: '1. 시장 조사 2. 출시' }], { mode: 'throw' }), { code: 'SPOILER_BLOCKED' });
  for (const s of ['하는 것이 좋습니다', '추천드립니다', '결론은 이렇다', '반드시 그렇게 해야 합니다', '먼저 조사하고 그 다음 출시']) {
    assert.ok(containsSpoiler(s), s);
  }
});

test('Anti-Crutch: 내장 질문과 선택지는 어느 프리셋에서도 해답 표현이 0건이다', () => {
  for (const preset of ['free', 'plan', 'decision', 'talk']) {
    for (const f of buildForks('A 아니면 B', preset).concat(buildForks('그냥 정리', preset))) {
      assert.equal(containsSpoiler(f.question), false, f.question);
      for (const o of f.options) assert.equal(containsSpoiler(o.detail), false, o.detail);
    }
  }
  assert.equal(runSocratic('생각', 'free').notice, '해답을 대신 쓰지 않고 판단 기준만 정리했습니다.');
});

// ================================================================ 1장 카드, aiPromptBrief 4요소
test('aiPromptBrief에는 coreJudgment, chosenTradeoffs, openAssumptions, 고정 지시문이 모두 들어간다', () => {
  const { card } = sampleCard();
  assert.ok(card.coreJudgment);
  assert.ok(card.aiPromptBrief.includes(card.coreJudgment));
  for (const t of card.chosenTradeoffs) {
    assert.ok(card.aiPromptBrief.includes(t.chosen));
    assert.ok(card.aiPromptBrief.includes(t.gaveUp));
  }
  assert.ok(card.openAssumptions.length >= 1 && card.openAssumptions.length <= 3);
  for (const a of card.openAssumptions) assert.ok(card.aiPromptBrief.includes(a));
  assert.ok(card.aiPromptBrief.endsWith(BRIEF_DIRECTIVE));
  assert.deepEqual(verifyBrief(card), { ok: true, missing: [] });
});

test('고정 지시문은 계약서 문장과 한 글자도 다르지 않다', () => {
  assert.equal(BRIEF_DIRECTIVE, '위 판단과 포기한 기준을 임의로 덮어쓰지 말고, 이 기준 위에서 실행안과 내가 놓친 위험 요소만 정리해 주세요.');
});

test('verifyBrief는 4요소 중 하나라도 빠지면 잡아낸다', () => {
  const { card } = sampleCard();
  assert.deepEqual(verifyBrief({ ...card, aiPromptBrief: card.aiPromptBrief.replace(BRIEF_DIRECTIVE, '') }).missing, ['directive']);
  assert.deepEqual(verifyBrief({ ...card, aiPromptBrief: card.aiPromptBrief.replace(card.coreJudgment, '') }).missing, ['coreJudgment']);
  assert.ok(verifyBrief({ ...card, openAssumptions: [] }).missing.includes('openAssumptions'));
  assert.ok(verifyBrief({ ...card, chosenTradeoffs: [] }).missing.includes('chosenTradeoffs'));
});

test('카드: 답하지 않은 갈림길이나 빈 직접 적기는 카드를 만들지 않는다', () => {
  const s = runSocratic('기획을 할지 말지', 'plan');
  assert.throws(() => buildCard({ text: s.cleaned, propositions: s.propositions, forks: s.forks, answers: { fork1: { choice: 'A' } } }), { code: 'FORK_UNANSWERED' });
  assert.throws(() => buildCard({ text: s.cleaned, propositions: s.propositions, forks: s.forks, answers: { fork1: { choice: 'A' }, fork2: { choice: 'custom', custom: '  ' } } }), { code: 'FORK_UNANSWERED' });
  const card = buildCard({ text: s.cleaned, propositions: s.propositions, forks: s.forks, answers: { fork1: { choice: 'A' }, fork2: { choice: 'custom', custom: '내가 정한 기준' } } });
  assert.equal(card.chosenTradeoffs[1].chosen, '내가 정한 기준');
  assert.ok(verifyBrief(card).ok);
});

test('카드 조립은 결정론이다(같은 입력이면 같은 브리프)', () => {
  const a = sampleCard().card;
  const b = sampleCard().card;
  assert.equal(a.aiPromptBrief, b.aiPromptBrief);
  assert.equal(composeBrief(a), a.aiPromptBrief);
  for (const key of ['coreJudgment', 'chosenTradeoffs', 'openAssumptions']) {
    assert.ok(a.aiPromptBrief.includes(COPY.cardTitles[key]));
  }
});

// ================================================================ 민감 주제, 저장 차단, 배너
test('민감 주제(건강, 돈, 가족, 식별 정보)를 sensitive_raw로 표시한다', () => {
  assert.deepEqual(detectSensitive('우울해서 정신과 상담을 받을지').categories, ['health']);
  assert.ok(detectSensitive('대출 이자가 걱정').categories.includes('money'));
  assert.ok(detectSensitive('남편과 이혼 고민').categories.includes('family'));
  assert.ok(detectSensitive('연락처 010-1234-5678').categories.includes('identity'));
  assert.equal(detectSensitive('병원').flag, SENSITIVE_FLAG);
});

test('일반 업무 고민과 내장 질문은 민감으로 잡지 않는다', () => {
  for (const t of ['신규 기획의 아이디어를 정리', '딸기 케이크 신메뉴', '2026-12-08 발표 준비', '고객 인터뷰를 먼저 할지 출시를 먼저 할지']) {
    assert.equal(detectSensitive(t).sensitive, false, t);
  }
  const { card } = sampleCard();
  assert.equal(detectSensitive(card).sensitive, false);
  for (const p of ['free', 'plan', 'decision', 'talk']) assert.equal(detectSensitive(buildForks('정리', p)).sensitive, false, p);
});

test('privacyState: 민감이면 저장 잠금, 쓰기 차단, 외부 전송 주의 배너를 함께 켠다', () => {
  const p = privacyState('카드값이 밀려서 고민');
  assert.equal(p.flag, 'sensitive_raw');
  assert.equal(p.saveLocked, true);
  assert.equal(p.storageWriteBlocked, true);
  assert.equal(p.showExternalBanner, true);
  assert.equal(p.bannerCopy, '민감한 개인 내용이 포함되어 있습니다. 외부 AI에 붙여 넣기 전에 실명이나 민감한 숫자를 지워 주세요.');
  assert.equal(p.lockNotice, '민감한 개인 내용이 감지되어 이 기기 저장소에 남기지 않습니다. 탭을 닫으면 바로 사라집니다.');
  const q = privacyState('신규 기획 정리');
  assert.deepEqual([q.saveLocked, q.showExternalBanner, q.bannerCopy], [false, false, null]);
});

test('저장소: sensitive_raw면 localStorage 쓰기를 하드 차단한다(카운터 포함 0회)', () => {
  const ls = memoryStorage();
  const st = createThinkStorage({ storage: ls, now: () => new Date(2026, 11, 9) });
  st.setSensitive(privacyState('부모님 병원비').flag);
  assert.deepEqual(st.recordSession({ forks: 2 }), { ok: false, code: 'SENSITIVE_RAW_BLOCKED' });
  assert.deepEqual(st.saveTemporary(sampleCard().card), { ok: false, code: 'SENSITIVE_RAW_BLOCKED' });
  assert.equal(ls.writes.length, 0);
  assert.equal(ls.length, 0);
  // 화면 숫자는 이 탭 메모리로만 올라간다
  assert.deepEqual(st.displayWeekly().sessions, 1);
});

test('저장소: 카드 내용이 민감하면 표식이 없어도 임시 저장을 막고 표식을 세운다', () => {
  const ls = memoryStorage();
  const st = createThinkStorage({ storage: ls });
  const { card } = sampleCard();
  const bad = { ...card, coreJudgment: '대출을 갚을지 고민', aiPromptBrief: `${card.aiPromptBrief}\n대출` };
  assert.equal(st.saveTemporary(bad).code, 'SENSITIVE_RAW_BLOCKED');
  assert.equal(st.sensitiveFlag, 'sensitive_raw');
  assert.equal(ls.writes.length, 0);
});

test('저장소: 기본으로는 주간 카운터 숫자만 남고 카드 본문은 남지 않는다', () => {
  const ls = memoryStorage();
  const st = createThinkStorage({ storage: ls, now: () => new Date(2026, 11, 9) });
  const { card } = sampleCard();
  st.recordSession({ forks: card.chosenTradeoffs.length });
  st.recordSession({ forks: 2 });
  assert.deepEqual([...ls.map.keys()], [WEEKLY_KEY]);
  const stored = JSON.parse(ls.getItem(WEEKLY_KEY));
  assert.deepEqual(Object.keys(stored).sort(), ['forks', 'sessions', 'week']);
  assert.deepEqual([stored.sessions, stored.forks], [2, 4]);
  assert.ok(!ls.getItem(WEEKLY_KEY).includes(card.coreJudgment));
  assert.equal(formatWeekly(st.displayWeekly()), '이번 주 내 생각을 먼저 정리한 작업 2회, 스스로 좁힌 결정 갈림길 4건');
});

test('저장소: 임시 저장은 누를 때만, 7일이 지나면 사라진다', () => {
  const ls = memoryStorage();
  let now = new Date(2026, 11, 9, 10);
  const st = createThinkStorage({ storage: ls, now: () => now });
  const { card } = sampleCard();
  assert.equal(st.loadTemporary().value, null);
  assert.equal(st.saveTemporary(card).ok, true);
  assert.deepEqual(st.loadTemporary().value, card);
  now = new Date(now.getTime() + TEMP_CARD_TTL_MS + 1);
  assert.equal(st.loadTemporary().value, null);
  assert.equal(ls.getItem(TEMP_CARD_KEY), null);
});

test('저장소: 기록 모두 지우기는 한 번에 이 앱 열쇠를 모두 지우고 다른 앱 값은 건드리지 않는다', () => {
  const ls = memoryStorage({ 'synk-calm:v1': '{"keep":true}' });
  const st = createThinkStorage({ storage: ls, now: () => new Date(2026, 11, 9) });
  st.recordSession({ forks: 2 });
  st.saveTemporary(sampleCard().card);
  st.setSensitive('sensitive_raw');
  const r = st.clearAll();
  assert.deepEqual(r, { ok: true, value: 2 });
  assert.deepEqual([...ls.map.keys()], ['synk-calm:v1']);
  assert.equal(st.sensitiveFlag, null);
  assert.deepEqual(st.displayWeekly().sessions, 0);
});

test('저장소: 손상된 값은 조용히 덮어쓰지 않고 STORAGE_CORRUPT로 알린다', () => {
  const ls = memoryStorage({ [WEEKLY_KEY]: '{broken', [TEMP_CARD_KEY]: '{"savedAt":1,"card":{"aiPromptBrief":1}}' });
  const st = createThinkStorage({ storage: ls, now: () => new Date(2026, 11, 9) });
  assert.equal(st.readWeekly().code, 'STORAGE_CORRUPT');
  assert.equal(st.recordSession({ forks: 1 }).code, 'STORAGE_CORRUPT');
  assert.equal(ls.getItem(WEEKLY_KEY), '{broken');
  assert.equal(st.loadTemporary().code, 'STORAGE_CORRUPT');
  assert.equal(isCardShape({ coreJudgment: 'a', aiPromptBrief: 'b', chosenTradeoffs: [{ question: 'q', chosen: 'c', gaveUp: '' }], openAssumptions: ['x'] }), true);
  assert.equal(isCardShape({ coreJudgment: 'a', aiPromptBrief: 'b', chosenTradeoffs: [{}], openAssumptions: [] }), false);
});

test('저장소: 주가 바뀌면 카운터는 새 주 0부터 센다(월요일 시작)', () => {
  assert.equal(weekKey(new Date(2026, 11, 9)), '2026-12-07');
  assert.equal(weekKey(new Date(2026, 11, 13)), '2026-12-07');
  assert.equal(weekKey(new Date(2026, 11, 14)), '2026-12-14');
  const ls = memoryStorage();
  let now = new Date(2026, 11, 9);
  const st = createThinkStorage({ storage: ls, now: () => now });
  st.recordSession({ forks: 2 });
  now = new Date(2026, 11, 15);
  assert.deepEqual([st.readWeekly().sessions, st.readWeekly().forks], [0, 0]);
  st.recordSession({ forks: 1 });
  assert.deepEqual(JSON.parse(ls.getItem(WEEKLY_KEY)), { week: '2026-12-14', sessions: 1, forks: 1 });
});

test('저장소: localStorage가 막힌 환경에서도 앱이 멈추지 않는다', () => {
  const throwing = { get length() { throw new Error('x'); }, getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, key() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
  const st = createThinkStorage({ storage: throwing });
  assert.equal(st.readWeekly().code, 'STORAGE_UNAVAILABLE');
  assert.equal(st.recordSession({ forks: 1 }).code, 'STORAGE_UNAVAILABLE');
  assert.equal(st.clearAll().code, 'STORAGE_UNAVAILABLE');
  assert.equal(createThinkStorage({ storage: null }).loadTemporary().code, 'STORAGE_UNAVAILABLE');
});

// ================================================================ 링
test('리액티브 링: 인식 박자에 부풀고 시간이 지나면 가라앉는다', () => {
  const ring = createRingModel();
  assert.equal(ring.sample(0, 90_000).energy, 0);
  ring.pulse('speech', 0);
  const hi = ring.sample(0, 45_000);
  assert.ok(hi.energy > 0.5);
  assert.equal(hi.progress, 0.5);
  assert.equal(hi.seconds, 45);
  ring.pulse('quiet', 0);
  const later = ring.sample(3000, 1_000);
  assert.ok(later.energy < 0.05);
  assert.equal(later.seconds, 1);
});

// ================================================================ 소스 가드
function listFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listFiles(p));
    else out.push(p);
  }
  return out;
}
const SOURCE_FILES = listFiles(APP).filter((f) => /\.(mjs|js|html|css)$/.test(f) && !f.includes(`${path.sep}qa${path.sep}`));

test('가드: 기기 낭독, 녹음기, 오디오 Blob, 별도 마이크 점유 코드가 0줄이다', () => {
  const banned = [/speechSynthesis/, /SpeechSynthesisUtterance/, /MediaRecorder/, /getUserMedia/, /new\s+Blob/, /AudioContext/, /createMediaStreamSource/];
  for (const f of SOURCE_FILES) {
    const src = readFileSync(f, 'utf8');
    for (const re of banned) assert.ok(!re.test(src), `${path.relative(REPO, f)}: ${re}`);
  }
});

test('가드: 사용자 입력은 textContent로만 그린다(innerHTML 계열 0줄)', () => {
  const targets = SOURCE_FILES.filter((x) => /\.(mjs|js|html)$/.test(x));
  assert.ok(targets.some((x) => x.endsWith('.html')), 'html도 검사');
  for (const f of targets) {
    const src = readFileSync(f, 'utf8');
    for (const re of [/innerHTML/, /outerHTML/, /insertAdjacentHTML/, /document\.write/, /\beval\(/, /new Function/]) {
      assert.ok(!re.test(src), `${path.relative(REPO, f)}: ${re}`);
    }
  }
});

test('가드: 외부 CDN 0개, 브랜드 폰트 5종은 assets/fonts에서 자립 참조한다', () => {
  for (const f of SOURCE_FILES) {
    const src = readFileSync(f, 'utf8');
    assert.ok(!/(?:src|href)\s*=\s*["']https?:/i.test(src), `외부 참조: ${f}`);
    assert.ok(!/url\(\s*['"]?https?:/i.test(src), `외부 url(): ${f}`);
    assert.ok(!/@import/.test(src), `@import: ${f}`);
    assert.ok(!/fetch\(/.test(src), `fetch: ${f}`);
  }
  const css = readFileSync(path.join(APP, 'app.css'), 'utf8');
  for (const font of ['SUIT-Variable', 'InterTight-Regular', 'InterTight-Medium', 'InterTight-SemiBold', 'DMMono-Medium']) {
    const file = path.join(APP, 'assets', 'fonts', `${font}.woff2`);
    assert.ok(existsSync(file) && statSync(file).size > 1000, `글꼴 없음: ${font}`);
    assert.ok(css.includes(`url('./assets/fonts/${font}.woff2')`), `CSS 참조 없음: ${font}`);
  }
  assert.ok(!css.includes('docs/'), '저장소 바깥 경로 참조 금지');
});

test('가드: index.html은 CSP로 외부 연결을 막고, 첫 화면 주 진입이 글로 적기다', () => {
  const html = readFileSync(path.join(APP, 'index.html'), 'utf8');
  assert.match(html, /Content-Security-Policy[^>]*default-src 'none'/);
  assert.match(html, /connect-src 'none'/);
  const app = readFileSync(path.join(APP, 'app.mjs'), 'utf8');
  const textBtn = app.indexOf('text: COPY.buttons.writeText');
  const voiceBtn = app.indexOf('text: COPY.buttons.speakVoice');
  assert.ok(textBtn > 0 && voiceBtn > textBtn, '글로 적기가 먼저');
  assert.match(app.slice(textBtn - 120, textBtn), /btn-ivory/, '글로 적기가 아이보리 주 버튼');
  assert.match(app.slice(voiceBtn - 120, voiceBtn), /btn-glass/, '음성은 보조 버튼');
  assert.match(app, /COPY\.notices\.voiceExternal/);
  assert.match(app, /markNoticeShown\(\)/);
});

// ================================================================ 카본 r1 지적 회귀 시험
test('[B1] "할지 말지", "될지 알지"는 깨진 갈림길을 만들지 않고 상황별 질문으로 넘긴다', () => {
  for (const text of ['회사를 그만둘지 말지 고민입니다', '어떻게 될지 알지 못해 불안해요', '회사를 그만둘지 아니면 말지 고민이에요']) {
    assert.equal(detectTension(text), null, text);
    const forks = buildForks(text, 'decision');
    const all = flatStrings(forks).join('\n');
    for (const bad of ['‘말지’', '‘알지’', '말지’ 쪽', '알지’ 쪽']) assert.ok(!all.includes(bad), `${text}: ${bad}`);
    assert.notEqual(forks[0].axis, 'user-tension', text);
  }
});

test('[B1][F1] 유효한 두 갈래는 사용자가 쓴 구절 그대로 돌려준다(어미를 바꾸지 않는다)', () => {
  assert.deepEqual(detectTension('이직을 할지 이사를 할지 고민이에요'), { a: '이직을 할지', b: '이사를 할지' });
  assert.deepEqual(detectTension('부모님께 말할지 혼자 해결할지 고민이에요'), { a: '부모님께 말할지', b: '혼자 해결할지' });
  const forks = buildForks('회사를 그만둘지 이직을 준비할지 고민', 'decision');
  assert.equal(forks[0].axis, 'user-tension');
  assert.equal(forks[0].options[0].detail, '‘회사를 그만둘지’ 쪽');
  assert.equal(forks[0].options[1].detail, '‘이직을 준비할지’ 쪽');
});

test('[B2] vs는 앞뒤가 띄어진 단어일 때만, 대소문자와 마침표를 가리지 않고 잡는다', () => {
  assert.equal(detectTension('우리 devs 팀과 envs 설정'), null);
  assert.equal(detectTension('csvs 파일과 divs 정리'), null);
  assert.deepEqual(detectTension('서울 Vs 부산'), { a: '서울', b: '부산' });
  assert.deepEqual(detectTension('서울 VS. 부산'), { a: '서울', b: '부산' });
  assert.deepEqual(detectTension('서울 vs 부산'), { a: '서울', b: '부산' });
});

test('[B3] 기획, 발표 프리셋 두 번째 축은 네온 확정 문구 그대로다', () => {
  const plan = buildForks('그냥 생각 정리', 'plan')[1];
  assert.equal(plan.question, '범위를 줄여야 한다면 어느 쪽을 먼저 덜어내야 할까요?');
  assert.deepEqual([plan.options[0].detail, plan.options[1].detail], ['기능의 수', '대상 고객의 범위']);
  const talk = buildForks('그냥 생각 정리', 'talk')[1];
  assert.equal(talk.question, '시간이 절반으로 줄면 무엇을 남겨야 할까요?');
  assert.deepEqual([talk.options[0].detail, talk.options[1].detail], ['근거와 숫자', '이야기와 사례']);
});

test('[B4] "권합니다", "권해요", "권장합니다"를 해답 제시로 잡는다', () => {
  for (const t of ['이 방법을 권합니다', '출시를 권해요', '이 쪽을 권장합니다', '권드립니다']) assert.ok(containsSpoiler(t), t);
  assert.ok(!containsSpoiler('권한이 필요한가요?'));
});

test('[A9] 가정 문구는 고른 기준 끝의 마침표를 지우고 쉼표를 붙인다', () => {
  const card = buildCard({
    text: '핵심 기능만 먼저 출시한다',
    propositions: ['핵심 기능만 먼저 출시한다'],
    forks: [{ id: 'fork1', question: '무엇을 지킬까요?', options: [] }],
    answers: { fork1: { choice: 'custom', custom: '핵심 기능만 먼저 출시한다.' } },
  });
  for (const a of card.openAssumptions) assert.ok(!/[.?!…],/u.test(a), a);
  assert.ok(card.openAssumptions.includes('핵심 기능만 먼저 출시한다, 이 기준이 지금 상황에서도 맞는지'));
});

test('[B5] 전사 그릇: resultIndex > 0 부분 갱신에도 앞쪽 잠정 구절이 사라지지 않는다', () => {
  const buf = createTranscriptBuffer();
  buf.applyResultEvent(resultEvent(0, [['첫 구절', false], ['둘째 구절', false]]));
  assert.equal(buf.interim, '첫 구절둘째 구절');
  const ev = resultEvent(1, [['첫 구절', false], ['둘째 구절 고침', false]]);
  buf.applyResultEvent(ev);
  assert.equal(buf.interim, '첫 구절둘째 구절 고침');
  buf.applyResultEvent(resultEvent(0, [['첫 구절 확정', true], ['둘째 구절 고침', false]]));
  assert.equal(buf.interim, '둘째 구절 고침');
  assert.equal(buf.finalText(), '첫 구절 확정');
});

test('[B6] 말하기 마치기 중의 no-speech, aborted는 폴백 없이 정상 종료다', async () => {
  for (const code of ['no-speech', 'aborted']) {
    const { capture, rec, finished } = await startCapture();
    rec.onresult(resultEvent(0, [['확정 문장', true]]));
    capture.finish();
    rec.onerror({ error: code });
    assert.equal(finished.length, 1, code);
    assert.equal(finished[0].fallbackReason, null, code);
    assert.equal(finished[0].text, '확정 문장');
  }
  const { rec, finished } = await startCapture();
  rec.onerror({ error: 'no-speech' });
  assert.equal(finished[0].fallbackReason, 'no-speech', '듣는 중의 no-speech는 그대로 폴백');
});

test('[B7] resolveLocalProcessing 기본 타이머는 전역 함수를 감싸 호출한다', async () => {
  const src = resolveLocalProcessing.toString();
  assert.match(src, /setTimer = \(fn, ms\) => setTimeout\(fn, ms\)/);
  assert.match(src, /clearTimer = \(id\) => clearTimeout\(id\)/);
  const Ctor = function () {};
  Ctor.available = () => new Promise(() => {});
  assert.deepEqual(await resolveLocalProcessing(Ctor, 'ko-KR', { timeoutMs: 5 }), { processLocally: false, availability: 'timeout' });
});

test('[B8] 확인 중 취소 뒤 바로 다시 시작해도 인식기는 하나만 연다', async () => {
  const instances = [];
  const resolvers = [];
  class Rec { constructor() { instances.push(this); } start() {} stop() {} abort() { this.aborted = true; } }
  Rec.available = () => new Promise((r) => resolvers.push(r));
  const capture = createVoiceCapture({ env: { SpeechRecognition: Rec } });
  capture.markNoticeShown();
  const first = capture.start();
  capture.cancel();
  const second = capture.start();
  resolvers[1]('unavailable');
  await second;
  resolvers[0]('available');
  await first;
  assert.equal(instances.length, 1);
  assert.equal(capture.status, 'listening');
  assert.equal(capture.processLocally, false, '두 번째 실행의 확인 결과를 쓴다');
});

test('[B9] 카운터 저장이 실패해도 이번 탭 숫자는 누적해 보여 준다', () => {
  const store = memoryStorage();
  store.setItem = () => { throw new Error('QuotaExceededError'); };
  const s = createThinkStorage({ storage: store, now: () => new Date(2026, 11, 9) });
  const res = s.recordSession({ forks: 2 });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'STORAGE_UNAVAILABLE');
  s.recordSession({ forks: 1 });
  const w = s.displayWeekly();
  assert.equal(w.sessions, 2);
  assert.equal(w.forks, 3);
});

test('[B10] backToReview는 갈림길 질문 화면에서만 된다', () => {
  const eng = createSessionEngine();
  assert.throws(() => eng.backToReview(), (e) => e.code === 'BAD_TRANSITION');
  eng.startText();
  assert.throws(() => eng.backToReview(), (e) => e.code === 'BAD_TRANSITION');
  eng.submitText('고민');
  assert.throws(() => eng.backToReview(), (e) => e.code === 'BAD_TRANSITION', 'review_text에서도 막힌다');
  eng.requestQuestions();
  eng.backToReview();
  assert.equal(eng.state, 'review_text');
});

test('[A3] 상태 알림 문구는 네온 확정 문구 그대로이고 금칙 표기가 없다', () => {
  assert.equal(COPY.status.copied, '브리프를 복사했습니다.');
  assert.equal(COPY.status.copyFailed, '복사하지 못했습니다. 아래 브리프를 직접 복사해 주세요.');
  assert.equal(COPY.status.saved, '이 기기에 임시 저장했습니다.');
});

// 화면 코드 회귀(DOM 없이 원문으로 확인)
const APP_SRC = readFileSync(path.join(APP, 'app.mjs'), 'utf8');
const CSS_SRC = readFileSync(path.join(APP, 'app.css'), 'utf8');
function viewSource(name) {
  const start = APP_SRC.indexOf(`function ${name}(`);
  const rest = APP_SRC.slice(start + 10);
  const relEnd = rest.search(/\r?\nfunction /);
  return relEnd < 0 ? APP_SRC.slice(start) : APP_SRC.slice(start, start + 10 + relEnd);
}

test('[A1] 음성 고지는 음성 단추 묶음보다 앞에 있고 aria-describedby로 이어진다', () => {
  const idle = viewSource('viewIdle');
  const notice = idle.search(/voiceNotice,\r?\n/);
  const actions = idle.indexOf("el('div', { class: 'actions' }, [startText, startVoice])");
  assert.ok(notice > 0 && actions > notice, '고지가 단추 묶음보다 앞');
  assert.match(idle, /'aria-describedby': VOICE_NOTICE_ID/);
  assert.match(idle, /id: VOICE_NOTICE_ID/);
  assert.match(APP_SRC, /const VOICE_NOTICE_ID = 'think-voice-notice'/);
});

test('[A2][A3] 복사 실패는 브리프를 골라 두고 상태 줄로 알리며, 완료는 data-done과 상태 줄로도 알린다', () => {
  const card = viewSource('viewCard');
  assert.match(card, /selectForManualCopy\(brief\)/);
  assert.match(card, /announce\(statusLine, COPY\.status\.copyFailed\)/);
  assert.match(card, /COPY\.status\.copied/);
  assert.match(card, /COPY\.status\.saved/);
  assert.match(card, /role: 'status', 'aria-live': 'polite'/);
  assert.match(APP_SRC, /btn\.dataset\.done = 'true'/);
  assert.match(CSS_SRC, /\.btn\[data-done="true"\] \{ outline: 2px solid var\(--focus\); outline-offset: 3px; \}/);
});

test('[A4] 화면 전환 뒤 포커스를 옮기고, 첫 로드에는 옮기지 않는다', () => {
  assert.match(viewSource('viewDumpingVoice'), /after: \(\) => done\.focus\(\)/);
  assert.match(viewSource('viewForking'), /firstFocus\.focus\(\)/);
  assert.match(viewSource('viewCard'), /if \(!initial\) firstHeading\.focus\(\)/);
  assert.match(viewSource('viewIdle'), /if \(!initial\) title\.focus/);
  assert.match(APP_SRC, /after\(\{ initial \}\)/);
});

test('[A5] 카드 기준 칸에 고른 기준, 포기한 것 라벨을 붙인다', () => {
  const card = viewSource('viewCard');
  assert.match(card, /`고른 기준: \$\{t\.chosen\}`/);
  assert.match(card, /`포기한 것: \$\{t\.gaveUp \|\| '직접 적은 기준 밖의 나머지'\}`/);
  assert.ok(composeBrief(sampleCard().card).includes('고른 기준: ') && composeBrief(sampleCard().card).includes('포기한 것: '));
});

test('[A6] 입력 칸 포커스 테두리는 대비 3:1 이상, 민감 배너 테두리는 무채색 헤어라인', () => {
  // 순백 무대 위 순흑 #0b0b0b 테두리(대비 약 19:1)
  assert.match(CSS_SRC, /\.dump:focus \{ border-color: #0b0b0b; \}/);
  assert.match(CSS_SRC, /\.fork-custom:focus \{ border-color: #0b0b0b; \}/);
  const warn = CSS_SRC.match(/\.callout\.is-warn \{[^}]*\}/)[0];
  assert.ok(!/242, 197, 124|F2C57C|D9B46A|FED027|--solio|--warn/i.test(warn), warn);
  assert.match(warn, /border-color: var\(--hl-l2?\)/);
  assert.match(CSS_SRC, /--hl-l: rgba\(10, 10, 10, 0\.12\);/);
  assert.match(CSS_SRC, /--hl-l2: rgba\(10, 10, 10, 0\.28\);/);
});

test('[A7] 움직임을 줄인 환경에서는 링 숨결과 박동을 0으로 두고 상시 rAF를 멈춘다', () => {
  const draw = viewSource('drawRing');
  assert.match(draw, /const still = reducedMotion\(\)/);
  assert.match(draw, /const energy = still \? 0 :/);
  assert.match(APP_SRC, /if \(!reducedMotion\(\)\) rafId = requestAnimationFrame\(frame\)/);
  assert.match(APP_SRC, /prefers-reduced-motion: reduce/);
});

test('[A8] el()은 spellcheck: false를 실제 속성으로 끈다', () => {
  const src = viewSource('el');
  const spell = src.indexOf("k === 'spellcheck'");
  const skip = src.indexOf('v === false) continue');
  assert.ok(spell > 0 && spell < skip, 'false 건너뛰기보다 먼저 처리');
  assert.match(src, /setAttribute\('spellcheck', v \? 'true' : 'false'\)/);
});

test('[C1][C2][C3] 브라우저 확인 스크립트가 음성 화면, 외부 요청, 저장소 불변을 검사한다', () => {
  const qa = readFileSync(path.join(APP, 'qa', 'verify.mjs'), 'utf8');
  assert.match(qa, /process\.env\.CHROMIUM_PATH/);
  assert.match(qa, /error: 'network' \}\); this\.onend && this\.onend\(\); \}, 1600\)/);
  assert.match(qa, /음성 화면 가로 넘침/);
  assert.match(qa, /폴백 화면 가로 넘침/);
  assert.match(qa, /page\.on\('request'/);
  assert.match(qa, /민감 경로 localStorage 전체 불변/);
  assert.equal((qa.match(/sessionStorage\.length\)\) === 0/g) || []).length, 2);
});

// ================================================================ Fable 5.2 최종 검수 지적 회귀 시험
test('[F1] ~ㄹ지 두 갈래는 어미를 깨지 않고, 의문사 물음은 갈래로 보지 않으며, 두 번째 갈래 꾸밈말을 지킨다', () => {
  assert.deepEqual(detectTension('회사에 남을지 이직할지 고민이에요'), { a: '회사에 남을지', b: '이직할지' });
  assert.deepEqual(detectTension('직접 만들지 외주를 줄지'), { a: '직접 만들지', b: '외주를 줄지' });
  assert.deepEqual(detectTension('집을 팔지 전세를 줄지'), { a: '집을 팔지', b: '전세를 줄지' });
  assert.deepEqual(detectTension('신규 앱을 낼지 기존 고객 관리를 할지'), { a: '신규 앱을 낼지', b: '기존 고객 관리를 할지' });
  for (const text of ['뭘 먼저 할지 어떻게 시작할지', '언제 갈지 누구랑 갈지', '무엇을 고를지 어디서 살지']) {
    assert.equal(detectTension(text), null, text);
    assert.notEqual(buildForks(text, 'decision')[0].axis, 'user-tension', text);
  }
  // 깨진 어미(~기 치환 결과)가 어디에도 나오지 않는다.
  for (const text of ['회사에 남을지 이직할지 고민이에요', '직접 만들지 외주를 줄지', '집을 팔지 전세를 줄지']) {
    const all = flatStrings(buildForks(text, 'decision')).join('\n');
    for (const bad of ['남으기', '만드기', '주기’', '파기', '이직하기']) assert.ok(!all.includes(bad), `${text}: ${bad}`);
  }
});

test('[F2] 사용자 갈림길 질문과 보기는 네온 확정 문구이고, 카드와 브리프의 고른 쪽과 포기한 쪽 극성이 일치한다', () => {
  const forks = buildForks('회사에 남을지 이직할지 고민이에요', 'decision');
  assert.equal(forks[0].question, '‘회사에 남을지’와 ‘이직할지’ 중 하나만 남긴다면 어느 쪽을 남기시겠어요?');
  assert.equal(forks[0].options[0].detail, '‘회사에 남을지’ 쪽');
  assert.equal(forks[0].options[1].detail, '‘이직할지’ 쪽');
  for (const [choice, kept, dropped] of [['A', '회사에 남을지', '이직할지'], ['B', '이직할지', '회사에 남을지']]) {
    const s = runSocratic('회사에 남을지 이직할지 고민이에요', 'decision');
    const card = buildCard({ text: s.cleaned, propositions: s.propositions, forks: s.forks, answers: { fork1: { choice }, fork2: { choice: 'A' } } });
    assert.equal(card.chosenTradeoffs[0].chosen, `‘${kept}’ 쪽`);
    assert.equal(card.chosenTradeoffs[0].gaveUp, `‘${dropped}’ 쪽`);
    assert.ok(card.aiPromptBrief.includes(`고른 기준: ‘${kept}’ 쪽 / 포기한 것: ‘${dropped}’ 쪽`), card.aiPromptBrief);
    assert.ok(!card.aiPromptBrief.includes('쪽을 남긴다') && !card.aiPromptBrief.includes('포기해도 괜찮은가요'), card.aiPromptBrief);
  }
  const app = viewSource('viewCard');
  assert.match(app, /`고른 기준: \$\{t\.chosen\}`/);
  assert.match(app, /`포기한 것: \$\{t\.gaveUp \|\| '직접 적은 기준 밖의 나머지'\}`/);
});

test('[F3] 말버릇만 적어도 카드 생성까지 멈추지 않는다', () => {
  for (const raw of ['음 그냥 뭐랄까', '어 음 그니까']) {
    const s = runSocratic(raw, 'free');
    assert.equal(s.cleaned, '');
    assert.equal(s.propositions.length, 1, raw);
    const card = buildCard({ text: s.cleaned, raw, propositions: s.propositions, forks: s.forks, answers: { fork1: { choice: 'A' }, fork2: { choice: 'B' } } });
    assert.equal(card.coreJudgment, raw);
    assert.deepEqual(verifyBrief(card), { ok: true, missing: [] });
  }
  // 명제가 비어도 원문으로 카드를 만들고, 빈 글만 막는다.
  const forks = buildForks('', 'free');
  assert.equal(buildCard({ text: '', raw: '음 그냥', propositions: [], forks, answers: { fork1: { choice: 'A' }, fork2: { choice: 'A' } } }).coreJudgment, '음 그냥');
  assert.throws(() => buildCard({ text: '', raw: '  ', propositions: [], forks, answers: { fork1: { choice: 'A' }, fork2: { choice: 'A' } } }), /빠진 요소/);
  assert.match(viewSource('finishCard'), /raw: engine\.text/);
  assert.match(viewSource('viewForking'), /propositions\.length\s*\?/);
});

test('[F4] 브리프는 높이 제한 없이 끝의 고정 지시문까지 다 보인다', () => {
  const brief = CSS_SRC.match(/\.brief \{[^}]*\}/)[0];
  assert.ok(!/max-height/.test(brief) && !/overflow-y/.test(brief), brief);
});

test('[F5] 적기, 말하기, 확인, 갈림길 화면에 새 생각 시작 단추가 있고, 갈림길에는 내 생각 고치기 단추가 있다', () => {
  assert.equal(COPY.actions.editThought, '내 생각 고치기');
  for (const v of ['viewDumpingText', 'viewDumpingVoice', 'viewReview', 'viewForking']) assert.match(viewSource(v), /newThoughtButton\(\)/, v);
  assert.match(viewSource('newThoughtButton'), /COPY\.buttons\.newThought/);
  assert.match(viewSource('newThoughtButton'), /on: \{ click: newThought \}/);
  assert.match(viewSource('newThought'), /voice\.cancel\(\)/);
  assert.ok(!/storage\.clearAll/.test(viewSource('newThought')), '새 생각은 저장 기록을 지우지 않는다');
  assert.match(viewSource('viewForking'), /COPY\.actions\.editThought, on: \{ click: \(\) => engine\.backToReview\(\) \}/);
  // 엔진은 적기, 말하기, 확인, 갈림길 어디서든 첫 화면으로, 갈림길에서는 확인 칸으로 돌아간다.
  for (const start of ['startText', 'startVoice']) {
    const eng = createSessionEngine();
    eng[start]();
    eng.reset();
    assert.equal(eng.state, 'idle');
  }
  const eng = createSessionEngine();
  eng.startText();
  eng.submitText('이직 아니면 승진 준비');
  eng.requestQuestions();
  eng.backToReview();
  assert.equal(eng.state, 'review_text');
  assert.equal(eng.text, '이직 아니면 승진 준비');
});

test('[F6] 음성 90초는 인식기가 실제로 듣기 시작한 순간부터 센다', async () => {
  const clock = makeClock();
  const eng = createSessionEngine({ now: clock.now });
  eng.startVoice();
  clock.advance(20_000); // 권한 창과 가용성 확인 대기
  let calls = 0;
  const { rec, Ctor, capture } = await startCapture({ onListeningStart: () => { calls += 1; eng.markListeningStart(); } });
  assert.equal(calls, 0, '인식기를 열기만 해서는 시작으로 보지 않는다');
  rec.onstart();
  rec.onaudiostart();
  assert.equal(calls, 1, '한 실행에 한 번만 알린다');
  assert.equal(eng.remainingMs(), 90_000);
  clock.advance(89_000);
  assert.equal(eng.tick().expired, false);
  clock.advance(1_000);
  assert.equal(eng.tick().expired, true);
  // 기기 인식 실패로 다시 열어도 시계를 다시 잡지 않는다.
  const kit = await startCapture({ onListeningStart: () => { calls += 1; } });
  kit.rec.onaudiostart();
  kit.rec.onerror({ error: 'language-not-supported' });
  kit.rec.onend();
  kit.instances[kit.instances.length - 1].onstart();
  assert.equal(calls, 2);
  // 말하기 화면이 아니거나 이미 만료되었으면 시계를 바꾸지 않는다.
  assert.equal(eng.markListeningStart(), false);
  assert.equal(createSessionEngine().markListeningStart(), false);
  assert.match(APP_SRC, /onListeningStart: \(\) => \{ if \(engine\.markListeningStart\(\)\)/);
  void Ctor; void capture;
});

test('[F7] 남은 시간은 aria-live 줄로 알리고, 민감 배너는 잉크 글자와 오프화이트 바탕의 무채색 헤어라인이다', () => {
  assert.deepEqual({ ...COPY.timeAlerts }, {
    left30: '남은 시간 30초입니다.',
    left10: '남은 시간 10초입니다.',
    expired: '90초가 끝나 글 확인 화면으로 옮겼습니다.',
  });
  assert.match(viewSource('makeRing'), /'aria-hidden': 'true'/);
  assert.match(APP_SRC, /const timeLive = el\('p', \{ class: 'sr-only', 'aria-live': 'polite'/);
  assert.match(APP_SRC, /announce\(timeLive, COPY\.timeAlerts\.left30\)/);
  assert.match(APP_SRC, /announce\(timeLive, COPY\.timeAlerts\.left10\)/);
  assert.equal((APP_SRC.match(/announce\(timeLive, COPY\.timeAlerts\.expired\)/g) || []).length, 2);
  assert.match(CSS_SRC, /\.sr-only \{/);
  const warn = CSS_SRC.match(/\.callout\.is-warn \{[^}]*\}/)[0];
  assert.match(warn, /(?:^|[\s;{])color: var\(--ink\)/);
  assert.match(warn, /background: var\(--off\)/);
  assert.match(CSS_SRC, /--off: #f6f6f4;/);
  assert.match(CSS_SRC, /--ink: #0a0a0a;/);
  assert.match(warn, /border-color: var\(--hl-l2?\)/);
  assert.ok(!/F2C57C|242, 197, 124|--warn/i.test(CSS_SRC), '골드 색 0건');
  for (const t of flatStrings(COPY)) assert.ok(!t.includes('·') && !t.includes('—') && !/claude\s*code/i.test(t), t);
});

// ================================================================ 1.5단계: 글로 바꾸기, 단축키, 구조도 내보내기
test('[1.5 폴백] 음성에서 글로 바꾸면 전사를 들고 글 정리 90초를 새로 잰다', () => {
  const clock = makeClock();
  const events = [];
  const eng = createSessionEngine({ now: clock.now, onChange: (s) => events.push(s.event) });
  assert.equal(canTransition('dumping_voice', 'dumping_text'), true);
  eng.startVoice();
  clock.advance(60_000);
  eng.switchToText('말하다 끊긴 내용', { fallbackReason: 'network' });
  assert.equal(eng.state, 'dumping_text');
  assert.equal(eng.text, '말하다 끊긴 내용');
  assert.equal(eng.fallback, 'network');
  assert.equal(eng.remainingMs(), DUMP_LIMIT_MS, '글 정리 시간은 새로 잰다');
  assert.ok(events.includes('voice_to_text'));
  eng.updateText('말하다 끊긴 내용 이어서 적음');
  eng.submitText();
  assert.equal(eng.state, 'review_text');
  assert.equal(eng.fallback, null, '확인 칸에서는 폴백 안내를 다시 띄우지 않는다');
  assert.throws(() => eng.switchToText('x'), { code: 'BAD_TRANSITION' });
});

test('[1.5 폴백] 사용자가 직접 바꾸면 폴백 표시 없이 넘어가고, 음성 90초가 끝난 뒤면 확인 칸으로 간다', () => {
  const clock = makeClock();
  const eng = createSessionEngine({ now: clock.now });
  eng.startVoice();
  eng.switchToText('조용한 자리라 글로');
  assert.deepEqual([eng.state, eng.fallback], ['dumping_text', null]);
  clock.advance(DUMP_LIMIT_MS);
  assert.equal(eng.tick().mode, 'text');
  assert.deepEqual([eng.state, eng.fallback, eng.text], ['review_text', null, '조용한 자리라 글로']);

  const late = createSessionEngine({ now: clock.now });
  late.startVoice();
  clock.advance(DUMP_LIMIT_MS);
  late.tick();
  late.switchToText('끝까지 말함', { fallbackReason: 'network' });
  assert.deepEqual([late.state, late.fallback], ['review_text', 'network']);
});

test('[1.5 폴백] 권한 거절, 미지원, 조용한 자리, 끊김 모두 화면 배선대로 글로 짧게 적기로 넘어간다', async () => {
  // app.mjs의 onFinish 배선과 같은 규칙
  const wire = (eng, stopRequested = false) => ({ text, fallbackReason }) => {
    if (eng.state !== STATES.DUMPING_VOICE) return;
    if (fallbackReason && !stopRequested) eng.switchToText(text, { fallbackReason }); else eng.finishVoice(text, { fallbackReason });
  };
  assert.match(APP_SRC, /if \(fallbackReason && !voiceStopRequested\) engine\.switchToText\(text, \{ fallbackReason \}\);\s*else engine\.finishVoice\(text, \{ fallbackReason \}\);/);
  // 「말하기 마치기」 뒤 마무리 중 끊김은 확인 칸으로 보낸다(음성을 새로 시작할 때 되돌린다)
  assert.match(viewSource('viewDumpingVoice'), /done\.disabled = true; voiceStopRequested = true; voice\.finish\(\);/);
  assert.match(viewSource('beginVoice'), /voiceStopRequested = false;\s*engine\.startVoice\(\);/);
  {
    const eng = createSessionEngine();
    eng.startVoice();
    const { rec, capture } = await startCapture({ onFinish: wire(eng, true) });
    rec.onresult(resultEvent(0, [['마치기 직전 말', true]]));
    capture.finish();
    rec.onerror({ error: 'network' });
    assert.deepEqual([eng.state, eng.fallback, eng.text], ['review_text', 'network', '마치기 직전 말']);
  }
  assert.match(viewSource('beginVoice'), /engine\.switchToText\(voice\.transcript, \{ fallbackReason: 'start-exception' \}\)/);

  const noSr = createSessionEngine();
  noSr.startVoice();
  const cap = createVoiceCapture({ env: {}, onFinish: wire(noSr) });
  cap.markNoticeShown();
  await cap.start();
  assert.deepEqual([noSr.state, noSr.fallback, noSr.text], ['dumping_text', 'unsupported', '']);

  for (const code of ['not-allowed', 'no-speech', 'network', 'audio-capture']) {
    const eng = createSessionEngine();
    eng.startVoice();
    const { rec } = await startCapture({ onFinish: wire(eng) });
    rec.onresult(resultEvent(0, [['여기까지 말함', true]]));
    rec.onerror({ error: code });
    assert.deepEqual([eng.state, eng.fallback, eng.text], ['dumping_text', code, '여기까지 말함'], code);
  }
});

test('[1.5 폴백] 까닭 표지는 담백한 명사형이고 모든 폴백 코드에 표지가 붙는다', () => {
  const { fallbackReasonLabel, MICROCOPY } = core;
  assert.equal(fallbackReasonLabel('not-allowed'), '마이크 권한 꺼짐');
  assert.equal(fallbackReasonLabel('service-not-allowed'), '마이크 권한 꺼짐');
  assert.equal(fallbackReasonLabel('unsupported'), '음성 인식을 지원하지 않는 브라우저');
  assert.equal(fallbackReasonLabel('no-speech'), '목소리 감지 안 됨');
  assert.equal(fallbackReasonLabel('audio-capture'), '마이크 연결 안 됨');
  assert.equal(fallbackReasonLabel('network'), '음성 인식 연결 끊김');
  assert.equal(fallbackReasonLabel('unexpected-end'), '음성 인식 끊김');
  assert.equal(fallbackReasonLabel(null), '');
  for (const code of FALLBACK_REASONS) assert.ok(fallbackReasonLabel(code), code);
  for (const t of flatStrings(MICROCOPY)) {
    assert.ok(t.trim().length > 0);
    assert.ok(!t.includes('·') && !t.includes('—') && !/claude\s*code/i.test(t), t);
  }
});

test('[1.5 폴백] 말하는 화면에 글로 짧게 적기 단추가 있고, 전사를 챙긴 뒤 인식기를 놓는다', () => {
  const v = viewSource('viewDumpingVoice');
  assert.match(v, /text: COPY\.buttons\.writeText, on: \{ click: switchVoiceToText \}/);
  const sw = viewSource('switchVoiceToText');
  const take = sw.indexOf('voice.transcript');
  const cancel = sw.indexOf('voice.cancel()');
  const go = sw.indexOf('engine.switchToText(text)');
  assert.ok(take > 0 && cancel > take && go > cancel, '전사 챙기기 → 인식기 놓기 → 글로 넘어가기');
  const dump = viewSource('viewDumpingText');
  assert.match(dump, /if \(engine\.fallback\) \{\s*parts\.push\(fallbackCallout\(engine\.fallback\)\);[\s\S]*?ta\.setAttribute\('aria-describedby', 'fallback-note'\);/);
  assert.match(viewSource('fallbackCallout'), /id: 'fallback-note'/);
  assert.match(dump, /ta\.setSelectionRange\(end, end\)/);
  assert.match(viewSource('fallbackCallout'), /COPY\.notices\.voiceFallback/);
});

test('[1.5 단축키] 적기, 말하기, 확인, 갈림길의 주 단추는 Ctrl+Enter로 누르고 글자 조합 중에는 받지 않는다', () => {
  for (const v of ['viewDumpingText', 'viewDumpingVoice', 'viewReview', 'viewForking']) {
    assert.match(viewSource(v), /primaryShortcut\(el\('button'/, v);
    assert.match(viewSource(v), /shortcutHint\(\)/, v);
  }
  assert.match(viewSource('primaryShortcut'), /'aria-keyshortcuts', 'Control\+Enter Meta\+Enter'/);
  assert.match(APP_SRC, /e\.isComposing \|\| e\.keyCode === 229/);
  assert.match(APP_SRC, /if \(!btn \|\| btn\.disabled\) return;/);
  assert.match(viewSource('shortcutHint'), /'aria-hidden': 'true'/);
  assert.match(CSS_SRC, /@media \(hover: none\), \(pointer: coarse\), \(max-width: 560px\) \{ \.kbd-hint \{ display: none; \} \}/);
});

function mockCtx(widthPerChar = 10) {
  const texts = [];
  return {
    font: '', fillStyle: '', textAlign: 'left', textBaseline: 'alphabetic', letterSpacing: '0px', texts,
    fillRect() {}, drawImage() {},
    measureText(s) { return { width: [...String(s)].length * widthPerChar }; },
    fillText(s) { texts.push(String(s)); },
  };
}

test('[1.5 카드] 줄 나누기: 띄어쓰기 먼저, 긴 낱말은 글자 단위, 줄 수를 넘으면 말줄임표', () => {
  const { wrapLines } = core;
  const ctx = mockCtx(10);
  assert.deepEqual(wrapLines(ctx, '가나 다라 마바', 50), ['가나 다라', '마바']);
  assert.deepEqual(wrapLines(ctx, '가나다라마바사아', 30), ['가나다', '라마바', '사아']);
  assert.deepEqual(wrapLines(ctx, '가나 다라 마바 사아 자차', 50, 2), ['가나 다라', '마바 사…']);
  assert.deepEqual(wrapLines(ctx, '   ', 50), []);
  assert.deepEqual(wrapLines(ctx, '줄\n바꿈', 100), ['줄 바꿈']);
  for (const line of wrapLines(ctx, '아주 긴 문장을 여러 줄로 나눠도 각 줄은 너비를 넘지 않는다', 80, 5)) assert.ok(ctx.measureText(line).width <= 80, line);
});

test('[1.5 카드] 구조도 PNG는 1080x1350이고 그린 글은 카드 안 글과 정해진 라벨에서만 나온다', () => {
  const { paintThinkCard, cardStrings, CARD_SIZE } = core;
  assert.deepEqual({ ...CARD_SIZE }, { width: 1080, height: 1350 });
  const { card } = sampleCard();
  const date = new Date(2026, 11, 9, 21, 40);
  const ctx = mockCtx(12);
  assert.equal(paintThinkCard(ctx, card, { logo: { width: 539, height: 134 }, date }), true);
  const allowed = cardStrings(card, { date });
  assert.ok(allowed.includes('2026.12.09'));
  assert.ok(ctx.texts.length >= 10);
  for (const t of ctx.texts) {
    const body = t.endsWith('…') ? t.slice(0, -1).trimEnd() : t;
    assert.ok(allowed.some((a) => a.includes(body)), `카드 밖 글: ${t}`);
  }
  assert.ok(ctx.texts.includes(COPY.cardTitles.coreJudgment));
  assert.ok(ctx.texts.includes(COPY.cardTitles.openAssumptions));
  assert.ok(!ctx.texts.some((t) => t.includes(BRIEF_DIRECTIVE)), '구조도 그림에는 브리프를 넣지 않는다');
  assert.equal(ctx.letterSpacing, '0px');
  assert.equal(paintThinkCard(mockCtx(), null), false);
  assert.equal(paintThinkCard(mockCtx(), { coreJudgment: '  ' }), false);
});

test('[1.5 카드] 아주 긴 카드도 본문 아래 꼬리를 침범하지 않게 줄 수를 줄인다', () => {
  const { paintThinkCard } = core;
  const long = '아주 긴 판단 문장 '.repeat(40);
  const card = {
    coreJudgment: long,
    chosenTradeoffs: [
      { question: long, chosen: long, gaveUp: long },
      { question: long, chosen: long, gaveUp: long },
    ],
    openAssumptions: [long, long, long],
    aiPromptBrief: long,
  };
  const ys = [];
  const ctx = mockCtx(14);
  ctx.fillText = (s, x, y) => { ctx.texts.push(String(s)); ys.push([String(s), y]); };
  paintThinkCard(ctx, card);
  const body = ys.filter(([s]) => s !== 'SYNK SHIFT / SYNK Think' && s !== 'synk.im/think');
  assert.ok(body.every(([, y]) => y < 1280 - 10), `꼬리 침범: ${Math.max(...body.map(([, y]) => y))}`);
});

test('[1.5 카드] 마크다운: 3단 구조도와 실행 브리프를 담고, 사용자 글은 문법으로 읽히지 않는다', () => {
  const { cardToMarkdown, exportFileName, cardDate } = core;
  const { card } = sampleCard();
  const date = new Date(2026, 11, 9, 21, 40);
  const md = cardToMarkdown(card, { date });
  assert.equal(md, cardToMarkdown(card, { date }), '결정론');
  assert.ok(md.startsWith('# SYNK Think 2026.12.09\n'));
  for (const h of [`## 1. ${COPY.cardTitles.coreJudgment}`, `## 2. ${COPY.cardTitles.chosenTradeoffs}`, `## 3. ${COPY.cardTitles.openAssumptions}`, `## ${COPY.cardTitles.aiPromptBrief}`]) {
    assert.ok(md.includes(`\n${h}\n`), h);
  }
  assert.ok(md.indexOf('## 1.') < md.indexOf('## 2.') && md.indexOf('## 2.') < md.indexOf('## 3.'));
  for (const t of card.chosenTradeoffs) assert.ok(md.includes(`- 고른 기준: `) && md.includes('- 포기한 것: '), t.question);
  assert.ok(md.includes(`\`\`\`text\n${card.aiPromptBrief}\n\`\`\``), '브리프는 울타리 안에 원문 그대로');
  assert.equal(cardDate(date), '2026.12.09');
  assert.equal(exportFileName('png', date), 'synk-think-20261209-2140.png');
  assert.equal(exportFileName('md', date), 'synk-think-20261209-2140.md');

  const evil = {
    coreJudgment: '# 제목처럼 <img src=x onerror=alert(1)> **굵게** [링크](javascript:alert(1))',
    chosenTradeoffs: [{ question: '- 목록처럼?', chosen: '> 인용처럼', gaveUp: '' }],
    openAssumptions: ['1. 번호처럼', '2) 괄호 번호', '## 제목 둘', '--- 가로줄처럼', '2025. 숫자만은 아님', '~~이 안~~과 &lt; 표기', '~~~ 물결'],
    aiPromptBrief: '브리프 ``` 울타리 깨기',
  };
  const out = cardToMarkdown(evil, { date });
  assert.ok(out.includes('\\# 제목처럼 \\<img src=x onerror=alert(1)\\> \\*\\*굵게\\*\\* \\[링크\\](javascript:alert(1))'));
  assert.ok(out.includes('### \\- 목록처럼?'));
  assert.ok(out.includes('- 고른 기준: \\> 인용처럼'));
  assert.ok(out.includes('- 포기한 것: 직접 적은 기준 밖의 나머지'));
  // 번호 목록은 숫자 뒤 구두점에 역슬래시를 둔다(숫자 앞 역슬래시는 글에 그대로 보인다)
  assert.ok(out.includes('\n- 1\\. 번호처럼\n'), '1. 번호');
  assert.ok(out.includes('\n- 2\\) 괄호 번호\n'), '2) 번호');
  assert.ok(out.includes('\n- \\## 제목 둘\n'), '## 제목');
  assert.ok(out.includes('\n- \\--- 가로줄처럼\n'), '가로줄');
  assert.ok(out.includes('\n- 2025\\. 숫자만은 아님\n'), '연도 마침표');
  assert.ok(!/\\\d/.test(out), '숫자 앞 역슬래시 없음');
  assert.ok(out.includes('\n- \\~\\~이 안\\~\\~과 \\&lt; 표기\n'), '지움줄과 문자 참조');
  assert.ok(out.includes('\n- \\~\\~\\~ 물결\n'), '물결 펜스');
  assert.ok(out.includes('````text\n브리프 ``` 울타리 깨기\n````'), '브리프 안 백틱보다 긴 울타리');
  assert.equal(cardToMarkdown(null), '');
});

test('[1.5 카드] 내려받기는 이 브라우저 안에서만: 저장소, 네트워크, new Blob 없이 data:와 canvas.toBlob만 쓴다', () => {
  assert.match(viewSource('downloadMarkdown'), /`data:text\/markdown;charset=utf-8,\$\{encodeURIComponent\(md\)\}`/);
  assert.match(viewSource('downloadCardImage'), /canvas\.toBlob\(resolve, 'image\/png'\)/);
  assert.match(viewSource('downloadCardImage'), /URL\.revokeObjectURL\(url\)/);
  for (const name of ['downloadMarkdown', 'downloadCardImage', 'saveLink', 'loadCardAssets']) {
    assert.ok(!/localStorage|sessionStorage|indexedDB|fetch\(|XMLHttpRequest|sendBeacon/.test(viewSource(name)), name);
  }
  const exportSrc = readFileSync(path.join(APP, 'core', 'card-export.mjs'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/localStorage|document\.|window\.|fetch\(/.test(exportSrc), '내보내기 코어는 순수 함수');
});

test('[1.5 카드] 민감 내용이 감지된 카드는 파일로 저장하기 전에 확인을 받는다', () => {
  const card = viewSource('viewCard');
  assert.match(card, /if \(p\.flag === SENSITIVE_FLAG\) \{\s*pendingExport = kind;\s*guard\.hidden = false;\s*guardOk\.focus\(\);\s*return;\s*\}\s*runExport\(kind\);/);
  assert.match(card, /MICROCOPY\.guardConfirm/);
  assert.match(card, /MICROCOPY\.guardCancel/);
  assert.match(card, /e\.key === 'Escape'/);
  assert.match(card, /\[imageBtn, mdBtn, saveBtn, newBtn, statusLine\]/);
  assert.match(CSS_SRC, /\.save-guard \{[^}]*border: 1px solid var\(--hl-l2\)/);
  const { MICROCOPY } = core;
  assert.deepEqual([MICROCOPY.exportImage, MICROCOPY.exportMarkdown, MICROCOPY.guardTitle, MICROCOPY.guardConfirm, MICROCOPY.guardCancel],
    ['카드 이미지 저장', '마크다운 저장', '민감한 내용이 든 카드', '그대로 저장', '취소']);
});

test('[1.5 머리] index.html: OG, 트위터, JSON-LD, PNG 다음 SVG 파비콘, 엄격한 CSP 유지', () => {
  const html = readFileSync(path.join(APP, 'index.html'), 'utf8');
  const png = html.indexOf('favicon-32.png');
  const svg = html.indexOf('favicon.svg');
  assert.ok(png > 0 && svg > png, 'PNG 아이콘이 SVG보다 먼저');
  for (const f of ['favicon-32.png', 'apple-touch-icon.png', 'favicon.svg']) assert.ok(existsSync(path.join(APP, 'assets', 'brand', f)), f);
  assert.ok(existsSync(path.join(APP, 'assets', 'og.png')) && statSync(path.join(APP, 'assets', 'og.png')).size > 5000, 'og.png');
  assert.match(html, /property="og:title" content="AI에게 묻기 전, 90초만 먼저 생각해 보세요\."/);
  assert.match(html, /property="og:description" content="두서없이 말하거나 짧게 적어도 괜찮습니다\./);
  assert.match(html, /property="og:url" content="https:\/\/synk\.im\/think\/"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
  assert.deepEqual([ld['@type'], ld.name, ld.url], ['WebApplication', 'SYNK Think', 'https://synk.im/think/']);
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<title>'));
  for (const d of ["default-src 'none'", "connect-src 'none'", "media-src 'none'", "worker-src 'none'", "script-src 'self'"]) assert.ok(html.includes(d), d);
  const urls = [...html.matchAll(/https?:\/\/[^\s"'<>]+/g)].map((m) => m[0]);
  assert.ok(urls.length >= 4 && urls.every((u) => /^https:\/\/(?:synk\.im\/|schema\.org)/.test(u)), urls.join(' '));
});

test('[1.5 카드] 로고를 못 풀면 캐시를 비워 다음 저장 때 다시 불러온다', () => {
  assert.match(viewSource('loadCardAssets'), /loading\.then\(\(a\) => \{ if \(!a\.logo && cardAssets === loading\) cardAssets = null; \}\);/);
});
