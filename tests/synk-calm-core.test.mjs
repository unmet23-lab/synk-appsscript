import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import * as core from '../experiences/synk-calm/core/index.mjs';
import { Meter, STEP, SHORTEST, FIRST, at, fadeAt, plan, readBreaths, turnAt, turns, wholeBreaths } from '../experiences/synk-calm/core/course.mjs';
import { hill } from '../experiences/synk-calm/room/hills.mjs';
import { Pace } from '../experiences/synk-calm/room/pace.mjs';
import { curtain } from '../experiences/synk-calm/rooms/curtain.mjs';
import { noya } from '../experiences/synk-calm/rooms/noya.mjs';
import { hang, seats } from '../experiences/synk-calm/rooms/seats.mjs';
import { strings as zither } from '../experiences/synk-calm/rooms/strings.mjs';
import { GLYPH, trace } from '../experiences/synk-calm/rooms/window-script.mjs';
import { phrase, topOf } from '../experiences/synk-calm/sound/phrase.mjs';
import { pluckWave } from '../experiences/synk-calm/sound/pluck.mjs';

const {
  BRAND, PROTOCOLS, PROTOCOL_IDS, ROOMS, UI_COPY, UX_COPY, NEAR_COPY, LAYER_KEYS, LAYER_META, NSDR_GUIDES, RATING_LABELS,
  getProtocol, getCurrentNsdrGuide, sceneOfHour, roomOfScene,
  createSoundEngine, generateLoopChannel, makeSoftLimiterCurve, padVoices, createRng, generateNoise, sanitizeMix, dominantLayerOf,
  LIMITER_THRESHOLD, DEFAULT_MIX, TAIL_MS,
  createCalmStorage, STORAGE_KEY, CHOICE_KEY, toLocalDateKey,
  createSessionEngine,
  detectPlatformContext,
} = core;

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'experiences', 'synk-calm');
const close = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
const P = (id) => getProtocol(id);
const span = (b) => b.inn + b.out;
const strings = (...tables) => {
  const out = [];
  const walk = (v) => { if (typeof v === 'string') out.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  tables.forEach(walk);
  return out;
};
const COPY = [BRAND, PROTOCOLS, ROOMS, UI_COPY, UX_COPY, { ...NEAR_COPY, limit: '' }, LAYER_META, NSDR_GUIDES, RATING_LABELS]; // limit은 상담이나 치료를 대신하지 않는다고 밝히는 줄이라 낱말을 세지 않는다

// ---------------------------------------------------------------- 1. 문구표
test('장면 넷의 이름과 길이와 숨', () => {
  assert.deepEqual(PROTOCOLS.map((p) => [p.id, p.cardTitle, p.durationsSec, p.defaultDurationSec, span(p.goal)]), [
    ['reset', '과열 식히기', [60, 180, 300], 180, 9.5],
    ['focus', '초점 모으기', [180, 600, 1500], 600, 12],
    ['recover', '깊은 이완', [180, 600, 1200], 600, 10],
    ['sleep', '밤의 전환', [300, 900, 1800], 900, 11],
  ]);
  assert.ok(Object.isFrozen(PROTOCOLS[0].audioPreset.chordHz));
  // 근거 창에 적은 초가 실제로 이끄는 초와 같다
  const sec = (v) => `${v}초`;
  for (const p of PROTOCOLS) assert.ok(p.scienceLine.includes(`들숨 ${sec(p.goal.inn)}, 날숨 ${sec(p.goal.out)}`), `${p.id}: ${p.scienceLine}`);
  // 첫머리 문구에는 전문 표기를 두지 않는다
  for (const p of PROTOCOLS) for (const w of ['Hz', '바이노럴', '공명', 'SYNK SHIFT']) assert.ok(![p.cardTitle, p.cardFeeling, p.scienceLine, p.mechanism].some((s) => s.includes(w)), `${p.id} 문구에 「${w}」`);
});

test('방 넷이 처음 권하는 장면. 유리창은 숨을 이끌지 않아 장면이 없다', () => {
  assert.deepEqual(ROOMS.map((r) => [r.id, r.best, Boolean(r.own)]), [['curtain', null, false], ['window', null, true], ['strings', 'focus', false], ['noya', 'sleep', false]]);
  assert.deepEqual([0, 4, 5, 11, 12, 16, 17, 20, 21, 23].map(sceneOfHour), ['sleep', 'sleep', 'focus', 'focus', 'reset', 'reset', 'recover', 'recover', 'sleep', 'sleep']);
  assert.deepEqual(PROTOCOL_IDS.map(roomOfScene), ['curtain', 'strings', 'curtain', 'noya']);
});

test('문구에 쓰지 않기로 한 말이 없다', () => {
  const banned = [/528\s*Hz/i, /432\s*Hz/i, /솔페지오/, /우주 주파수/, /치유 주파수/, /드려요/, /봐요/, /·/, /—/];
  for (const s of strings(...COPY)) for (const re of banned) assert.ok(!re.test(s), `${re} 발견: ${s}`);
});

// 앱 소개서의 「약속하지 않는 것」(진단과 치료, 스트레스 완화나 숙면이나 집중력 향상 같은 효과, 소리로 생기는 몸의 변화)과
// 어긋나지 않게, 화면 문구와 검색 결과와 홈 화면 설명에 효과를 단정하는 말을 두지 않는다(2026-12-18).
test('효과를 단정하는 말이 문구표와 주소 설명에 없다', () => {
  const all = strings(...COPY);
  const meta = readFileSync(path.join(APP, 'index.html'), 'utf8').match(/<meta name="description" content="([^"]+)"/);
  assert.ok(meta, 'index.html에 설명 줄이 있다');
  const manifest = JSON.parse(readFileSync(path.join(APP, 'manifest.webmanifest'), 'utf8'));
  assert.ok(manifest.description, 'manifest에 설명이 있다');
  all.push(meta[1], manifest.description);
  const claims = [/과학적 근거/, /입증/, /개선/, /유의미/, /효과/, /촉진/, /유도/, /치료/, /진단/, /되돌립니다/, /식힙니다/, /가라앉힙니다/];
  for (const s of all) for (const re of claims) assert.ok(!re.test(s), `효과 단정 ${re} 발견: ${s}`);
  // 인용 출처(저자, 해, 학술지)는 지우지 않는다
  assert.deepEqual(PROTOCOLS.flatMap((p) => p.citations.map((c) => `${c.authors} ${c.year}`)), [
    'Leslie et al. 2019', 'Lehrer & Gevirtz 2014', 'Woods, Loui et al. 2024', 'Lehrer et al. 2020', 'Zaccaro et al. 2018',
  ]);
  for (const p of PROTOCOLS) for (const c of p.citations) assert.ok(c.journal && c.summary, `${c.authors} 학술지와 요약`);
  assert.equal(UX_COPY.scienceFooter, '위 논문들은 장면 설계에 참고한 외부 연구이며, SYNK Calm 자체를 시험한 것이 아닙니다.');
});

test('쓰지 않기로 한 소리 장치와 파형이 소스에 없다', () => {
  for (const dir of ['core', 'sound', 'rooms', 'room']) for (const f of readdirSync(path.join(APP, dir))) {
    const src = readFileSync(path.join(APP, dir, f), 'utf8');
    for (const word of ['sawtooth', "'square'", 'bandpass', 'DynamicsCompressor']) assert.ok(!src.includes(word), `${dir}/${f}에 ${word}`);
  }
});

test('신체 이완 안내는 40초마다 넘어가고 여덟이 돌아온다', () => {
  assert.equal(NSDR_GUIDES.length, 8);
  assert.deepEqual([0, 39.9, 40, 319, 320, -5, NaN].map(getCurrentNsdrGuide), [0, 0, 1, 7, 0, 0, 0].map((i) => NSDR_GUIDES[i]));
});

// ---------------------------------------------------------------- 2. 숨의 차례표
const FROM = [FIRST, { period: SHORTEST, share: 0.5 }, { period: 3.4, share: 0.4 }, { period: 7, share: 0.5 }, { period: 14, share: 0.36 }];

test('지금 숨에서 출발해 한 번에 10분의 1씩만 길어지고 장면의 숨을 넘지 않는다', () => {
  for (const p of PROTOCOLS) for (const from of FROM) for (const total of p.durationsSec) {
    const c = plan(p.goal, from, total);
    const L = c.list.map(span);
    assert.ok(close(L[0], from.period), `${p.id} 첫 숨은 지금 숨 그대로`);
    const far = Math.max(span(p.goal), from.period);
    L.forEach((v, i) => {
      if (i) assert.ok(v >= L[i - 1] - 1e-9 && v <= L[i - 1] * STEP + 1e-9, `${p.id} ${i}번째 숨`);
      assert.ok(v <= far + 1e-9);
      assert.ok(close(c.list[i].at, L.slice(0, i).reduce((s, x) => s + x, 0), 1e-6), '숨 사이에 빈틈이 없다');
    });
    assert.ok(Math.abs(c.total - total) <= L.at(-1) * 0.5 + 1e-6, `${p.id} ${total}초를 골랐는데 ${c.total}초`);
    assert.ok(close(c.total, L.reduce((s, x) => s + x, 0), 1e-6), '마지막 날숨이 끝나는 때에 닫는다');
  }
});

test('이미 길게 쉬는 손님의 숨은 줄이지 않는다', () => {
  const c = plan(P('reset').goal, { period: 14, share: 0.4 }, 180);
  assert.ok(c.list.every((b) => close(span(b), 14)));
  assert.ok(c.list.at(-1).inn / 14 < 0.4, '들숨과 날숨의 몫만 장면에 가까워진다');
});

test('짧은 시간을 골라도 숨 하나는 쉰다', () => {
  assert.equal(plan(P('focus').goal, { period: 12, share: 0.4 }, 1).list.length, 1);
});

test('숨의 찬 정도는 끊기지 않고 0과 1 사이를 오간다', () => {
  for (const p of PROTOCOLS) {
    const c = plan(p.goal, FIRST, 180);
    let before = at(c, 0).amount;
    assert.ok(before < 0.01);
    for (let t = 0; t <= c.total; t += 0.02) {
      const b = at(c, t);
      assert.ok(b.amount >= 0 && b.amount <= 1 && b.flow >= 0 && b.flow <= 1, `${p.id} ${t}초`);
      assert.ok(Math.abs(b.amount - before) < 0.05, `${p.id} ${t}초에 튄다`);
      before = b.amount;
    }
    assert.ok(at(c, c.total).amount < 0.01, '다 내쉰 채로 끝난다');
  }
});

test('숨이 갈리는 때가 숨의 들고 남과 맞는다', () => {
  const c = plan(P('sleep').goal, FIRST, 300);
  assert.equal(turns(c), c.list.length * 2);
  for (let j = 0; j < turns(c); j += 1) {
    const turn = turnAt(c, j);
    assert.equal(turn.rising, j % 2 === 0);
    assert.equal(at(c, turn.at + 0.01).rising, turn.rising);
    assert.equal(at(c, turn.at + 0.01).i, turn.i);
  }
});

test('끝까지 쉰 숨만 센다', () => {
  const c = plan(P('reset').goal, FIRST, 180);
  assert.equal(wholeBreaths(c, 0).length, 0);
  assert.equal(wholeBreaths(c, 4).length, 0);
  assert.equal(wholeBreaths(c, 4.4).length, 1, '마지막 날숨을 거의 다 내쉬었으면 쉰 것으로 친다');
  assert.equal(wholeBreaths(c, c.total).length, c.list.length);
});

test('밤의 전환만 끝에서 소리가 잦아든다', () => {
  assert.equal(fadeAt(false, 1, 900), 1);
  assert.equal(fadeAt(true, 90, 900), 1);
  assert.ok(close(fadeAt(true, 45, 900), 0.5));
  assert.ok(close(fadeAt(true, 0, 900), 0));
  assert.ok(close(fadeAt(true, 75, 300), 1), '짧은 숨은 4분의 1만 잦아든다');
  assert.deepEqual(PROTOCOLS.filter((p) => p.fades).map((p) => p.id), ['sleep']);
});

/** 손끝이 inn초 동안 오르고 out초 동안 내려오기를 n번 한다. 화면의 점은 아래로 갈수록 커진다 */
function strokes(meter, { inn, out, n = 3, tall = 300, lift = false }) {
  let t = 10;
  for (let i = 0; i < n; i += 1) {
    for (let k = 0; k <= 1; k += 0.05) meter.move(600 - tall * k, t + inn * k);
    t += inn;
    if (lift) meter.lift(t); else for (let k = 0; k <= 1; k += 0.05) meter.move(600 - tall * (1 - k), t + out * k);
    t += out;
  }
  for (let k = 0; k <= 0.4; k += 0.05) meter.move(600 - tall * k, t + inn * k);
  return meter.read();
}

test('손끝이 오르내리는 때에서 지금 숨을 읽는다', () => {
  const read = strokes(new Meter(), { inn: 2, out: 3 });
  assert.ok(read.n >= 2);
  assert.ok(close(read.period, 5, 0.35), `${read.period}초`);
  assert.ok(close(read.share, 0.4, 0.05), `${read.share}`);
  const lifted = strokes(new Meter(), { inn: 1.8, out: 2.6, lift: true });
  assert.ok(close(lifted.period, 4.4, 0.35), `손을 떼며 내쉬어도 읽는다 ${lifted.period}초`);
  const still = new Meter();
  for (let i = 0; i < 50; i += 1) still.move(300 + (i % 2) * 6, i * 0.1);
  assert.equal(still.read().n, 0, '떨리는 손은 숨이 아니다');
});

test('대거나 돌아선 채 쉬던 동안은 다음 숨에 넣지 않고, 드물게 오는 손길도 제때로 읽는다', () => {
  /** 손끝이 a에서 z로 sec초 동안 부드럽게 간다. every초마다 한 번 알린다 */
  const glide = (meter, a, z, from, sec, every) => { for (let t = every; t < sec + 1e-6; t += every) meter.move(a + (z - a) * (0.5 - 0.5 * Math.cos(Math.PI * t / sec)), from + t); };
  const breath = (every, { rest = 0, pause = 0, nudge = 0 } = {}) => {
    const meter = new Meter();
    let t = 100;
    meter.move(600 + nudge, t);
    if (nudge) glide(meter, 600 + nudge, 600, t, 0.15, every); // 손을 대다가 살짝 밀렸다
    t += rest + (nudge ? 0.15 : 0); // 손을 대고 가만히 있다가
    for (let i = 0; i < 2; i += 1) {
      glide(meter, 600, 300, t, 1.6, every);
      t += 1.6;
      glide(meter, 300, 600, t, 2, every);
      t += 2 + pause;
    }
    glide(meter, 600, 300, t, 1.6, every);
    return meter.read();
  };
  for (const [name, read, want] of [
    ['1초에 60번', breath(1 / 60), 3.6],
    ['1초에 120번', breath(1 / 120), 3.6],
    ['1초에 다섯 번', breath(0.2), 3.6],
    ['대고 2초 쉰 뒤', breath(1 / 60, { rest: 2 }), 3.6],
    ['살짝 밀리고 1초 쉰 뒤', breath(1 / 60, { rest: 1, nudge: 9 }), 3.6],
    ['살짝 되밀리고 1초 쉰 뒤', breath(1 / 60, { rest: 1, nudge: -9 }), 3.6],
    ['다 내쉬고 0.8초 쉬며', breath(1 / 60, { pause: 0.8 }), 4.4],
  ]) {
    assert.equal(read.n, 2, name);
    assert.ok(close(read.period, want, 0.2), `${name}: ${read.period.toFixed(2)}초`);
  }
  // 1초에 서너 번만, 때로는 둘씩 묶어 알리는 기기에서 천천히 쓸어도 읽는다. 높이(px), 1초에 알리는 횟수, 한쪽으로 가는 초
  for (const [tall, hz, half] of [[80, 2, 4], [100, 4, 3], [120, 3, 4], [200, 4, 3], [110, 60, 3]]) for (const twin of [false, true]) {
    const meter = new Meter();
    const move = (t) => meter.move(560 - tall * (1 - Math.abs((t % (2 * half)) / half - 1)), 20 + t);
    for (let i = 0; i <= 5 * half * hz; i += 1) { move(i / hz); if (twin) move((i + 0.08) / hz); }
    const read = meter.read();
    assert.equal(read.n, 2, `${tall}px를 1초에 ${hz}번${twin ? ' 둘씩' : ''}`);
    assert.ok(close(read.period, half * 2, 1 / hz + 0.01), `${read.period.toFixed(2)}초`);
  }
});

test('손에서 읽은 숨은 사람의 숨 같은 것만 쓴다', () => {
  assert.deepEqual(readBreaths([]), { n: 0 });
  assert.deepEqual(readBreaths([{ inn: 0.3, out: 0.4 }, { inn: 12, out: 9 }]), { n: 0 });
  const fast = readBreaths([{ inn: 1, out: 1 }], 1.6);
  assert.equal(fast.period, SHORTEST);
  const two = readBreaths([{ inn: 9, out: 1 }, { inn: 2, out: 3 }, { inn: 2.4, out: 3.4 }]);
  assert.ok(close(two.period, 5.4) && close(two.share, 2.2 / 5.4), '마지막 둘을 고르게 섞는다');
  assert.equal(readBreaths([{ inn: 1, out: 4 }]).share, 0.36);
});

// ---------------------------------------------------------------- 3. 곁에 까는 소리의 재료
test('되풀이하는 소리의 이음매에 클릭이 없다', () => {
  const sr = 8000;
  for (const type of ['brown', 'pink', 'rain']) {
    const d = generateLoopChannel(type, sr, createRng(7));
    assert.equal(d.length, sr * 6);
    let step = 0;
    let finite = true;
    for (let i = 1; i < d.length; i += 1) { step = Math.max(step, Math.abs(d[i] - d[i - 1])); finite &&= Number.isFinite(d[i]); }
    assert.ok(finite);
    const seam = Math.abs(d[0] - d[d.length - 1]);
    assert.ok(seam <= step * 1.05, `${type} 이음매 ${seam} > ${step}`);
  }
});

test('폭포 저음이 바람보다 낮은 소리에 몰려 있다', () => {
  const edge = (d) => { let s = 0; for (let i = 1; i < d.length; i += 1) s += (d[i] - d[i - 1]) ** 2; return s / d.length; };
  assert.ok(edge(generateNoise('brown', 40000, createRng(3))) < edge(generateNoise('pink', 40000, createRng(3))));
});

test('리미터는 -3dBFS까지 손대지 않고 넘친 곳만 둥글린다', () => {
  const curve = makeSoftLimiterCurve(2049);
  const n = curve.length;
  const of = (x) => curve[Math.round(((x + 1) / 2) * (n - 1))];
  assert.ok(close(of(0), 0, 1e-6) && close(of(0.5), 0.5, 1e-3) && close(of(-0.6), -0.6, 1e-3));
  assert.ok(of(1) < 1 && of(1) > LIMITER_THRESHOLD);
  for (let i = 1; i < n; i += 1) assert.ok(curve[i] >= curve[i - 1]);
});

test('화음은 낮은 삼각파 하나와 사인파 셋이다', () => {
  for (const p of PROTOCOLS) {
    const v = padVoices(p.audioPreset.chordHz);
    assert.equal(v.sineHz.length, 3);
    assert.equal(v.triangleHz, Math.min(...p.audioPreset.chordHz));
    const all = [v.triangleHz, ...v.sineHz];
    assert.ok(all.every((f) => f < 400));
    for (let i = 0; i < all.length; i += 1) for (let j = i + 1; j < all.length; j += 1) assert.ok(Math.abs(all[i] - all[j]) > 2);
  }
});

test('소리 크기는 알맞은 값만 받는다', () => {
  assert.deepEqual(sanitizeMix(null), { ...DEFAULT_MIX, layers: { ...DEFAULT_MIX.layers } });
  assert.deepEqual(sanitizeMix({ binauralEnabled: 'yes', masterVolume: 9, layers: { rain: -1, wind: 0.4, radio: 1 } }), { binauralEnabled: false, masterVolume: 1, layers: { brown: 0, rain: 0, wind: 0.4, train: 0, pad: 0, breathWave: 1 } });
  assert.equal(dominantLayerOf(DEFAULT_MIX.layers), null, '방의 소리만 들었으면 곁 소리가 없다');
  assert.equal(dominantLayerOf({ rain: 0.3, pad: 0.5 }), 'pad');
});

// ---------------------------------------------------------------- 4. 가야금
test('들숨은 낮은 줄에서 오르고 날숨은 높은 줄에서 내려온다', () => {
  const rng = createRng(11);
  for (let round = 0; round < 200; round += 1) {
    const n = 4 + (round % 9);
    const top = topOf(n, rng);
    assert.ok(top >= 9 && top <= 11);
    for (const rising of [true, false]) {
      const run = phrase(rising, n, top, rng);
      assert.ok(run.length >= 2);
      run.forEach((p, i) => {
        assert.ok(p.k >= 0 && p.k <= 11 && p.at >= 0 && p.at < 1 && p.level > 0.3 && p.level < 1.7, JSON.stringify(p));
        if (i) assert.ok(rising ? p.k > run[i - 1].k : p.k < run[i - 1].k, '줄을 거슬러 가지 않는다');
      });
    }
  }
});

test('뜯은 소리는 뜯는 순간 가장 크고 끝에서 다 사그라든다', () => {
  for (const f of [98, 196, 440, 660]) {
    const w = pluckWave(8000, f, { secs: 3 });
    const loud = (a, b) => { let s = 0; for (let i = a; i < b; i += 1) s += w[i] * w[i]; return Math.sqrt(s / (b - a)); };
    let peak = 0;
    for (const v of w) peak = Math.max(peak, Math.abs(v));
    assert.ok(Number.isFinite(peak) && peak < 1.6, `${f}Hz 가장 큰 곳 ${peak}`);
    assert.ok(loud(0, 2000) > loud(8000, 10000) * 2, `${f}Hz`);
    assert.ok(Math.abs(w[0]) < 1e-3 && Math.abs(w.at(-1)) < 1e-3, '처음과 끝에 클릭이 없다');
  }
});

// ---------------------------------------------------------------- 5. 소리 장치
class MockParam {
  constructor(v = 0) { this.value = v; this.events = []; }
  setValueAtTime(v, t) { this.events.push({ v, t }); this.value = v; }
  setTargetAtTime(v, t, tc) { this.events.push({ v, t, tc }); this.value = v; }
  setValueAtTime(v, t) { this.setTargetAtTime(v, t, 0); }
  linearRampToValueAtTime(v, t) { this.setTargetAtTime(v, t, 0); }
  cancelScheduledValues(t) { this.events = this.events.filter((e) => e.t < t); }
}
class MockNode {
  constructor(ctx, kind) { this.kind = kind; this.outputs = []; ctx.created.push(this); }
  connect(dest) { this.outputs.push(dest); return dest; }
  disconnect() { this.outputs = []; this.gone = true; }
}
class MockBuffer {
  constructor({ numberOfChannels = 1, length, sampleRate }) { Object.assign(this, { numberOfChannels, length, sampleRate, data: Array.from({ length: numberOfChannels }, () => new Float32Array(length)) }); }
  getChannelData(i) { return this.data[i]; }
  copyToChannel(src, i) { this.data[i].set(src); }
}
function makeMockCtx() {
  return class MockAudioContext {
    static instances = [];
    constructor() {
      this.created = []; this.state = 'suspended'; this.currentTime = 0; this.sampleRate = 8000; this.destination = { kind: 'destination' }; this.resumeCalls = 0; this.suspendCalls = 0;
      MockAudioContext.instances.push(this);
    }
    addEventListener(_name, fn) { this.tell = fn; }
    removeEventListener(_name, fn) { if (this.tell === fn) this.tell = null; }
    go(state) { this.state = state; this.tell?.(); } // 상태가 바뀌면 알린다
    resume() { this.resumeCalls += 1; if (this.state !== 'running') this.go('running'); return Promise.resolve(); }
    suspend() { this.suspendCalls += 1; if (this.state === 'running') this.go('suspended'); return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    #source(kind, more) { const n = Object.assign(new MockNode(this, kind), more); n.start = () => { n.started = true; }; n.stop = (t) => { n.stopped = true; n.until = t; }; return n; }
    createGain() { return Object.assign(new MockNode(this, 'gain'), { gain: new MockParam(1) }); }
    createBiquadFilter() { return Object.assign(new MockNode(this, 'biquad'), { type: 'lowpass', frequency: new MockParam(350), Q: new MockParam(1), gain: new MockParam(0) }); }
    createOscillator() { return this.#source('osc', { type: 'sine', frequency: new MockParam(440), detune: new MockParam(0) }); }
    createBufferSource() { return this.#source('bufsrc', { buffer: null, loop: false, playbackRate: new MockParam(1) }); }
    createConvolver() { return new MockNode(this, 'convolver'); }
    createWaveShaper() { return Object.assign(new MockNode(this, 'waveshaper'), { curve: null, oversample: 'none' }); }
    createChannelMerger() { return new MockNode(this, 'merger'); }
    createAnalyser() { return Object.assign(new MockNode(this, 'analyser'), { fftSize: 2048, getFloatTimeDomainData(a) { a.fill(0.1); } }); }
    createBuffer(ch, length, sampleRate) { return new MockBuffer({ numberOfChannels: ch, length, sampleRate }); }
  };
}
/** 방에 들어선 소리 장치 */
function inRoom(mix, { onCut, id = 'reset', Ctx = makeMockCtx() } = {}) {
  const engine = createSoundEngine({ AudioContextClass: Ctx, onCut });
  const room = { stopped: 0, stop() { this.stopped += 1; } };
  let to = null;
  const got = engine.enter((_ctx, out) => { to = out; return room; }, P(id), mix);
  assert.ok(got === room, '방이 지은 소리를 돌려준다');
  return { engine, ctx: Ctx.instances[0], room, to, all: Ctx.instances };
}
const quiet = { layers: Object.fromEntries(LAYER_KEYS.map((k) => [k, 0])), binauralEnabled: false };

test('방의 소리와 곁 소리가 리미터를 지나 스피커로 나간다', () => {
  const { engine, ctx, to, all } = inRoom({ layers: { brown: 0.5, rain: 0.3, wind: 0.2, train: 0.4, pad: 0.6 }, binauralEnabled: true });
  const { graph } = engine;
  assert.ok(to.outputs[0] === graph.room && graph.room.outputs[0] === graph.master && graph.beds.outputs[0] === graph.master);
  assert.ok(graph.master.outputs[0] === graph.limiter && graph.limiter.outputs[0] === graph.analyser && graph.analyser.outputs[0] === ctx.destination);
  assert.equal(graph.limiter.oversample, '4x');
  const tel = engine.getTelemetry();
  assert.deepEqual([tel.open, tel.beds, tel.binaural, tel.contextState, tel.protocolId], [true, ['brown', 'rain', 'wind', 'train', 'pad'], true, 'running', 'reset']);
  assert.ok(ctx.created.filter((n) => n.kind === 'osc').every((o) => ['sine', 'triangle'].includes(o.type)));
  assert.ok(ctx.created.filter((n) => n.kind === 'biquad').every((f) => f.type === 'lowpass' && close(f.Q.value, Math.SQRT1_2, 1e-9)));
  assert.ok(ctx.created.filter((n) => n.kind === 'bufsrc').every((s) => s.loop && s.started && s.buffer.numberOfChannels === 2));
  engine.enter(() => ({}), P('focus'));
  assert.equal(all.length, 1, '방을 옮겨도 소리 장치는 하나다');
  engine.destroy();
});

test('곁 소리는 켤 때 짓고, 끄면 다 사그라든 뒤 치운다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { engine, ctx } = inRoom();
  assert.deepEqual(engine.getTelemetry().beds, []);
  engine.setMix({ layers: { rain: 0.5 } });
  assert.deepEqual(engine.getTelemetry().beds, ['rain']);
  const src = ctx.created.find((n) => n.kind === 'bufsrc');
  engine.setMix({ layers: { rain: 0 } });
  t.mock.timers.tick(1000);
  assert.ok(!src.stopped);
  engine.setMix({ layers: { rain: 0.2 } }); // 사그라드는 사이에 다시 켜면 그 소리를 이어 쓴다
  t.mock.timers.tick(5000);
  assert.ok(!src.stopped && engine.getTelemetry().beds.length === 1);
  engine.setMix({ layers: { rain: 0 } });
  t.mock.timers.tick(1600);
  assert.ok(src.stopped);
  assert.deepEqual(engine.getTelemetry().beds, []);
  engine.destroy();
});

test('방을 나서면 소리가 물러난 뒤 방의 소리를 뽑고 장치를 재운다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { engine, ctx, room } = inRoom({ layers: { rain: 0.4 } });
  engine.leave();
  t.mock.timers.tick(800);
  assert.equal(room.stopped, 0);
  t.mock.timers.tick(TAIL_MS);
  assert.equal(room.stopped, 1);
  assert.deepEqual([ctx.state, engine.getTelemetry().open, engine.getTelemetry().beds.length], ['suspended', false, 0]);
  engine.leave(); // 두 번 나서도 괜찮다
  engine.enter(() => room, P('sleep'));
  assert.equal(ctx.state, 'running');
  engine.destroy();
});

test('나서자마자 다른 방에 들어가면 장치가 잠들지 않는다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { engine, ctx } = inRoom();
  engine.leave();
  engine.enter(() => ({}), P('focus'));
  t.mock.timers.tick(10000);
  assert.deepEqual([ctx.state, ctx.suspendCalls], ['running', 0]);
  engine.destroy();
});

test('멈추면 재우고, 이어 하면 깨우고, 끝나면 끝 음이 이어진다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { engine, ctx } = inRoom();
  engine.start(P('reset'));
  assert.ok(close(engine.graph.master.gain.value, 0.8));
  engine.pause();
  assert.ok(engine.graph.master.gain.value < 0.001);
  t.mock.timers.tick(400);
  assert.equal(ctx.state, 'suspended');
  engine.resume();
  assert.deepEqual([ctx.state, engine.graph.master.gain.value], ['running', 0.8]);
  engine.stop();
  t.mock.timers.tick(5000);
  assert.deepEqual([ctx.state, engine.graph.master.gain.value], ['running', 0.8], '방의 울림이 이어진다');
  engine.start(P('reset'));
  engine.pause();
  t.mock.timers.tick(400);
  engine.stop(); // 멈춘 채 그만둬도 끝 음이 들린다
  assert.deepEqual([ctx.state, engine.graph.master.gain.value], ['running', 0.8]);
  engine.destroy();
});

test('오래 손이 없으면 쉬고 다음 손길에 다시 켜진다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { engine, ctx } = inRoom();
  engine.rest(8000);
  t.mock.timers.tick(7900);
  assert.equal(engine.resting, false);
  t.mock.timers.tick(200);
  assert.equal(engine.resting, true);
  t.mock.timers.tick(TAIL_MS);
  assert.equal(ctx.state, 'suspended');
  engine.wake();
  assert.deepEqual([engine.resting, ctx.state, engine.graph.master.gain.value], [false, 'running', 0.8]);
  engine.start(P('reset'));
  engine.rest(0);
  assert.equal(engine.resting, false, '숨을 이끄는 동안에는 쉬지 않는다');
  engine.destroy();
});

test('밖에서 멎은 소리 장치는 wake로 다시 켜고, 손님이 멈춘 소리는 그대로 둔다', async () => {
  const { engine, ctx } = inRoom();
  engine.start(P('reset'));
  for (const state of ['interrupted', 'suspended']) { // 아이폰은 전화나 화면 잠금 뒤에 interrupted로 남는다
    ctx.state = state;
    await engine.wake();
    assert.equal(ctx.state, 'running', state);
  }
  const calls = ctx.resumeCalls;
  await engine.wake();
  assert.equal(ctx.resumeCalls, calls, '도는 중에는 부르지 않는다');
  engine.pause();
  ctx.state = 'interrupted';
  await engine.wake();
  assert.equal(ctx.state, 'interrupted');
  await engine.resume();
  assert.equal(ctx.state, 'running');
  engine.destroy();
});

test('소리가 앱 밖에서 멎으면 숨도 함께 멈추고, 다시 나면 함께 이어진다', async () => {
  let session = null;
  const { engine: sound, ctx } = inRoom(undefined, { onCut: (cut) => { if (cut) session.pause(); else session.resume(); } });
  const nap = (ms) => new Promise((done) => setTimeout(done, ms));
  session = createSessionEngine({ soundEngine: sound, storage: createCalmStorage(memStore()), now: () => 0 });
  const status = () => session.getState().status;
  session.start();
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
  session.setMix(quiet);
  ctx.go('interrupted');
  assert.equal(status(), 'running');
  session.destroy();
  sound.destroy();
});

test('재운 장치가 멎고도 상태만 running으로 남으면, 이어 할 때 한 번 더 재웠다 켠다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { engine, ctx } = inRoom();
  // 진짜로 나고 있는지(alive)와 앱에 알리는 상태(state)가 어긋나는 기기. 첫 번째 잠은 알리지 않는다
  let alive = true;
  let told = 0;
  const calls = [];
  ctx.suspend = () => { calls.push('재움'); alive = false; told += 1; if (told > 1) ctx.go('suspended'); return Promise.resolve(); };
  ctx.resume = () => { calls.push('켬'); if (ctx.state !== 'running') { alive = true; ctx.go('running'); } return Promise.resolve(); };
  engine.start(P('reset'));
  engine.pause();
  t.mock.timers.tick(400);
  assert.deepEqual([calls, alive, ctx.state], [['재움'], false, 'running']);
  engine.resume();
  assert.deepEqual([alive, ctx.state], [true, 'running'], calls.join(' '));
  // 되살아난 뒤에는 손이 닿을 때마다 다시 재우지 않는다
  const n = calls.length;
  engine.wake();
  assert.equal(calls.length, n);
  engine.destroy();
});

test('쪽이 얼어 소리가 서 있던 동안은 숨에 넣지 않는다', () => {
  let session = null;
  let wall = 0;
  const { engine: sound, ctx } = inRoom(undefined, { onCut: (cut) => { if (cut) session.pause(); else session.resume(); } });
  session = createSessionEngine({ soundEngine: sound, storage: createCalmStorage(memStore()), now: () => wall, byEar: true });
  const flow = (sec, played = sec) => { wall += sec * 1000; ctx.currentTime += played; };
  const at = () => session.getState().elapsedSec;
  session.start();
  for (let i = 0; i < 20; i += 1) { flow(1); session.tick(); }
  assert.ok(close(at(), 20, 1e-6), `${at()}초`);
  // 잠금 화면에서 멈췄다가 다시 눌렀는데 곧바로 쪽이 얼었다. 세 분 뒤 돌아오니 소리 장치는 멎어 있다
  ctx.go('suspended');
  flow(12, 0);
  ctx.go('running');
  flow(0.4);
  assert.ok(close(at(), 20.4, 1e-6), `${at()}초`);
  flow(180, 0);
  ctx.go('suspended');
  assert.equal(session.getState().status, 'paused');
  assert.ok(close(at(), 20.4, 1e-6), `${at()}초`);
  // 멈춘 자리에서 그대로 이어진다
  flow(30, 0);
  session.resume();
  flow(5);
  assert.ok(close(at(), 25.4, 1e-6), `${at()}초`);
  // 소리는 다시 났는데 잠긴 쪽에 알림이 늦게 왔다. 이미 들은 만큼은 쉰 것이다
  ctx.go('suspended');
  flow(40, 0);
  ctx.resume = () => { ctx.state = 'running'; return Promise.resolve(); };
  session.resume();
  flow(1.3);
  ctx.tell();
  flow(2);
  assert.ok(close(at(), 28.7, 1e-6), `${at()}초`);
  // 멎었다는 알림이 늦게 와도 듣지 못한 동안은 세지 않는다
  flow(0.5);
  ctx.state = 'interrupted';
  flow(1.6, 0);
  ctx.tell();
  assert.equal(session.getState().status, 'paused');
  assert.ok(close(at(), 29.2, 1e-6), `${at()}초`);
  ctx.go('running');
  // 소리를 끄고 눈으로 쉬는 숨은 벽시계대로 흐른다
  sound.mute(true);
  session.tick();
  flow(60, 0);
  assert.ok(close(at(), 89.2, 1e-6), `${at()}초`);
  session.destroy();
  sound.destroy();
});

test('통화가 소리를 막고 있을 때 이어 하면, 소리가 돌아올 때까지 숨도 기다린다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let session = null;
  let wall = 0;
  const { engine: sound, ctx } = inRoom(undefined, { onCut: (cut) => { if (cut) session.pause(); else session.resume(); } });
  session = createSessionEngine({ soundEngine: sound, storage: createCalmStorage(memStore()), now: () => wall });
  const now = () => { const { status, elapsedSec } = session.getState(); return [status, sound.blocked, Math.round(elapsedSec * 10) / 10]; };
  session.start();
  wall = 12000;
  ctx.go('interrupted');
  assert.deepEqual(now(), ['paused', false, 12]);
  ctx.resume = () => new Promise(() => {}); // 아직 통화 중이다
  sound.engage(true); // 그사이 소리 시트에서 막대를 움직였다
  session.setMix({ layers: { breathWave: 0.65 } });
  session.resume();
  wall += 1000;
  assert.deepEqual(now(), ['running', false, 12], '소리가 없는 동안에는 숨도 서 있다');
  t.mock.timers.tick(1300);
  assert.deepEqual(now(), ['paused', true, 12], '끝내 켜지지 않으면 도로 멈춰 둔다');
  wall += 35000;
  ctx.go('running'); // 통화가 끝났다
  assert.deepEqual(now(), ['running', false, 12]);
  wall += 2000;
  assert.deepEqual(now(), ['running', false, 14]);
  // 소리를 끄면 통화 중에도 눈으로 이어 간다
  ctx.go('interrupted');
  session.resume();
  sound.mute(true);
  t.mock.timers.tick(1300);
  wall += 5000;
  assert.deepEqual(now(), ['running', false, 19]);
  session.destroy();
  sound.destroy();
  assert.doesNotThrow(() => ctx.go('closed'), '닫은 장치의 알림은 받지 않는다');
});

test('손을 읽던 방에 전화가 오면 숨은 통화가 끝나야 흐르고, 한 번도 열리지 않은 소리는 숨을 붙잡지 않는다', () => {
  const shut = () => new Promise(() => {}); // 통화 중이거나, 누름이 없어 소리를 열지 않는 휴대폰
  for (const heard of [true, false]) {
    let session = null;
    let wall = 0;
    const Ctx = heard ? makeMockCtx() : class extends makeMockCtx() { resume() { return shut(); } };
    const { engine: sound, ctx } = inRoom(undefined, { Ctx, onCut: (cut) => { if (cut) session.pause(); else session.resume(); } });
    session = createSessionEngine({ soundEngine: sound, storage: createCalmStorage(memStore()), now: () => wall, byEar: true });
    const flow = (sec, played = sec) => { wall += sec * 1000; ctx.currentTime += played; };
    const at = () => session.getState().elapsedSec;
    sound.engage(true);
    flow(3, heard ? 3 : 0);
    if (heard) { ctx.go('interrupted'); ctx.resume = shut; }
    session.start();
    flow(40, 0);
    assert.ok(close(at(), heard ? 0 : 40, 1e-6), `${heard} ${at()}초`);
    ctx.go('running');
    flow(3);
    assert.ok(close(at(), heard ? 3 : 43, 1e-6), `${heard} ${at()}초`);
    session.destroy();
    sound.destroy();
  }
});

test('밤의 전환을 마치고 다시 손을 대면 소리가 돌아온다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { engine } = inRoom(undefined, { id: 'sleep' });
  engine.start(P('sleep'));
  engine.updateBreath({ amount: 0, progress: 1, fade: 0 });
  engine.stop();
  engine.rest(0);
  assert.equal(engine.getTelemetry().fade, 0, '잠든 손님에게는 잦아든 채로 끝난다');
  engine.wake();
  assert.ok(engine.getTelemetry().masterGain > 0.5);
  engine.destroy();
});

test('들리는 숨을 쉬는 동안만 스피커를 잡아, 고르는 동안과 소리를 끈 손님의 음악은 막지 않는다', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const audioSession = { type: 'auto' };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { audioSession } });
  try {
    const { engine } = inRoom();
    const type = () => audioSession.type;
    assert.equal(type(), 'auto', '방을 고르는 동안');
    engine.engage(true);
    assert.equal(type(), 'playback', '손을 대 숨을 쉬기 시작하면');
    engine.engage(false);
    assert.equal(type(), 'auto', '고르는 화면으로 돌아오면');
    engine.start(P('reset'));
    assert.equal(type(), 'playback');
    engine.pause();
    assert.equal(type(), 'playback', '멈춘 동안에도 잡고 있어 잠금 화면에서 이어 할 수 있다');
    engine.resume();
    engine.setMix(quiet);
    assert.equal(type(), 'auto', '소리를 모두 끄면');
    engine.setMix({ layers: { breathWave: 1 } });
    assert.equal(type(), 'playback');
    engine.mute(true);
    assert.equal(type(), 'auto', '소리 단추를 끄면');
    engine.mute(false);
    assert.equal(type(), 'playback');
    engine.leave();
    t.mock.timers.tick(1000);
    assert.equal(type(), 'auto', '방을 나서면');
    engine.destroy();
  } finally {
    if (had) Object.defineProperty(globalThis, 'navigator', had); else delete globalThis.navigator;
  }
});

test('이끄는 숨을 따라 곁 소리가 움직이고, 화면이 꺼져 숨이 뜸하게 와도 계단처럼 튀지 않는다', () => {
  const { engine, ctx } = inRoom({ layers: { brown: 0.6, pad: 0.5 } }, { id: 'sleep' });
  const { audioPreset: a } = P('sleep');
  engine.start(P('sleep'));
  const brown = ctx.created.filter((n) => n.kind === 'biquad')[0];
  const master = engine.graph.master.gain;
  const pace = () => master.events.at(-1).tc;
  engine.updateBreath({ amount: 0.5, progress: 0 });
  assert.ok(close(brown.frequency.value, a.lowpassStartHz, 1e-6));
  engine.updateBreath({ amount: 0.5, progress: 1, fade: 0.25 });
  assert.ok(close(brown.frequency.value, a.lowpassEndHz, 1e-6), '끝으로 갈수록 어두워진다');
  assert.ok(close(master.value, 0.2), '밤에는 잦아든다');
  ctx.currentTime += 0.016;
  engine.updateBreath({ amount: 0.5 });
  assert.ok(close(pace(), 0.1));
  ctx.currentTime += 1;
  engine.updateBreath({ amount: 0.5 });
  assert.ok(close(pace(), 0.5));
  ctx.currentTime += 30;
  engine.updateBreath({ amount: 0.5 });
  assert.ok(close(pace(), 0.6));
  engine.destroy();
});

test('소리를 낼 수 없는 기기에서도 숨은 이어진다', () => {
  const saved = [globalThis.AudioContext, globalThis.webkitAudioContext];
  delete globalThis.AudioContext;
  delete globalThis.webkitAudioContext;
  try {
    const engine = createSoundEngine();
    assert.equal(engine.prime(), false);
    assert.equal(engine.enter(() => ({}), P('reset')), null);
    assert.doesNotThrow(() => { engine.engage(true); engine.start(P('reset')); engine.updateBreath({ amount: 0.4 }); engine.pause(); engine.resume(); engine.mute(true); engine.mute(false); engine.setMix({ layers: { rain: 1 } }); engine.setMode(P('focus')); engine.stop(); engine.rest(0); engine.wake(); engine.leave(); });
    assert.equal(engine.on, false);
    engine.destroy();
  } finally {
    if (saved[0]) globalThis.AudioContext = saved[0];
    if (saved[1]) globalThis.webkitAudioContext = saved[1];
  }
});

test('바람과 고르릉은 방에 든 뒤에야 받아져도 열린 방에 이어지고, 멈추면 미리 적은 값을 모두 거둔다', async () => {
  const had = [globalThis.fetch, globalThis.OfflineAudioContext, globalThis.AudioBuffer];
  const Ctx = makeMockCtx();
  let calls = 0;
  globalThis.AudioBuffer = MockBuffer;
  globalThis.fetch = async () => { calls += 1; if (calls % 2) throw new TypeError('끊겼다'); return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; };
  globalThis.OfflineAudioContext = class extends Ctx { async decodeAudioData() { return { sampleRate: 8000, length: 40000, numberOfChannels: 1, getChannelData: () => new Float32Array(40000).fill(0.2) }; } };
  try {
    for (const [name, loops] of [['wind', 4], ['purr', 2]]) {
      const { prepare, WindSound, PurrSound } = await import(`../experiences/synk-calm/sound/${name}.mjs?late`);
      const ac = new Ctx();
      const voice = new (WindSound || PurrSound)(ac, ac.createGain());
      const playing = () => ac.created.filter((n) => n.started && n.buffer && n.buffer === prepare.got);
      const breathe = (when = 0) => voice.breath({ rising: true, amount: 0.5, flow: 1 }, when);
      await assert.rejects(voice.ready);
      breathe();
      assert.equal(playing().length, 0, name);
      await prepare();
      breathe();
      breathe(2);
      assert.equal(playing().length, loops, `${name}: 한 번만 잇는다`);
      const later = () => ac.created.flatMap((n) => [n.gain, n.frequency, n.playbackRate]).filter((p) => p?.events.some((e) => e.t > ac.currentTime + 0.001)).length;
      assert.ok(later() > 0, name);
      voice.flush();
      assert.equal(later(), 0, `${name}: 크기와 빠르기를 모두 거둔다`);
      voice.stop();
    }
  } finally { [globalThis.fetch, globalThis.OfflineAudioContext, globalThis.AudioBuffer] = had; }
});

test('그림을 못 그리는 기기에서도 바람과 고르릉이 숨을 따라 커진다', () => {
  for (const kind of [curtain, noya]) {
    let loud = 0;
    const room = kind.make({ S: { step: 'lead', t: 1, since: 0 }, finger: { seen: 0 }, view: {}, paused: false, scene: 'reset', voice: { breath: ({ level }) => { loud = level; } } });
    for (let i = 0; i < 30; i += 1) room.swell(0.1);
    room.hum({ rising: true, amount: 0.5, flow: 1 }, 0);
    assert.ok(loud > 0.95, `${kind.id} ${loud}`);
  }
});

test('유리창: 손끝마다 한 소리가 나고, 떼거나 방을 나서면 모두 멎는다', async () => {
  const had = [globalThis.fetch, globalThis.OfflineAudioContext];
  const Ctx = makeMockCtx();
  let calls = 0;
  globalThis.fetch = async (url) => { calls += 1; if (calls === 1) throw new TypeError('끊겼다'); return { ok: true, arrayBuffer: async () => url }; };
  globalThis.OfflineAudioContext = class { async decodeAudioData(url) { return { url, duration: 3 }; } };
  try {
    const { prepare, PaneSound } = await import('../experiences/synk-calm/sound/pane.mjs?fresh');
    const ac = new Ctx();
    const voice = new PaneSound(ac, ac.createGain());
    const playing = (name) => ac.created.filter((n) => n.started && !n.stopped && n.buffer.url.includes(name)).length;
    const all = () => ['rub', 'breath', 'bell'].map(playing).join();
    await assert.rejects(prepare());
    voice.slide('a', 1, 0.5);
    voice.blow();
    voice.ring();
    assert.deepEqual([voice.full, all()], [false, '0,0,0'], '아직 오지 않은 소리는 내지 않는다');
    await prepare();
    for (let i = 0; i < 9; i += 1) { voice.slide('a', i / 3, 0.2); voice.slide('b', 1, 0.8); voice.blow(); }
    assert.deepEqual([voice.full, all()], [true, '2,1,0'], '긋는 동안 소리를 겹겹이 쌓지 않는다');
    voice.lift('a');
    voice.lift('없는 손');
    voice.hush();
    voice.ring(1, 0.6, true);
    assert.equal(all(), '1,0,1');
    voice.stop();
    assert.equal(all(), '0,0,0');
  } finally { [globalThis.fetch, globalThis.OfflineAudioContext] = had; }
});

test('유리창: 적혀 있는 한마디는 글자마다 획이 있고 제 칸 안에 선다', () => {
  for (const ch of '적으면걷혀요') assert.ok(GLYPH[ch]?.length, ch);
  const flat = trace(['적으면', '걷혀요'], { x: 40, y: 100, size: 80, r: 5 });
  assert.ok(flat.length % 6 === 0 && flat.length / 6 < 1024 && flat.every(Number.isFinite), `${flat.length / 6}토막`);
  const [xs, ys] = [0, 1].map((k) => flat.filter((_, i) => i % 6 === k || i % 6 === k + 2));
  assert.ok(Math.min(...xs) > 34 && Math.max(...xs) < 40 + 80 * 3.3 && Math.min(...ys) > 88 && Math.max(...ys) < 100 + 80 * 2.6, [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)].join());
});

test('유리창: 적은 말을 담거나 보내거나 읽는 코드가 없다', () => {
  for (const f of ['rooms/window.mjs', 'rooms/window-gl.mjs', 'rooms/window-script.mjs', 'sound/pane.mjs', 'room/own.mjs']) {
    const hit = readFileSync(path.join(APP, f), 'utf8').match(/localStorage|sessionStorage|indexedDB|document\.cookie|sendBeacon|XMLHttpRequest|WebSocket|readPixels|toDataURL|toBlob|captureStream|createImageBitmap\(.*canvas/);
    assert.equal(hit, null, `${f}: ${hit?.[0]}`);
  }
});

test('가야금: 잠금 화면에서 미리 뜯어 둔 음은 멈췄다 이으면 남은 만큼 다시 난다', () => {
  let notes = [];
  let clock = 0;
  const room = zither.make({ S: { step: 'lead', t: 0 }, finger: {}, view: {}, voice: { pluck: (k, _level, { when }) => notes.push([k, clock + when]) } });
  const book = (at, until) => { notes = []; clock = at; room.play(at, until); return notes.map(([k, t]) => `${k} ${t.toFixed(3)}`); };
  room.lead();
  room.turn({ rising: true, at: 0, length: 4 }, 0, 0);
  const inhale = book(0, 4);
  assert.ok(inhale.length > 8, `${inhale.length}음`);
  room.turn({ rising: false, at: 4, length: 5 }, 2, 0);
  book(2, 4.5); // 다음 날숨의 첫머리까지 미리 뜯어 두었다
  room.resume(1.5, 4);
  assert.deepEqual(book(1.5, 4), inhale.filter((n) => Number(n.split(' ')[1]) > 1.5));
  room.turn({ rising: false, at: 4, length: 5 }, 2.5, 0); // 다시 적은 날숨이 앞서 적은 날숨과 겹치지 않는다
  const exhale = [...book(2.5, 6), ...book(4, 9)];
  room.resume(5, 9);
  assert.deepEqual(book(5, 9), exhale.filter((n) => Number(n.split(' ')[1]) > 5));
});

test('가야금: 녹음이 오기 전에는 지어 둔 소리로, 온 뒤에는 세기에 맞는 녹음으로 운다', async () => {
  const had = [globalThis.fetch, globalThis.OfflineAudioContext, globalThis.AudioBuffer, globalThis.Worker];
  const Ctx = makeMockCtx();
  const workers = [];
  let calls = 0;
  const late = 1105 + 700; // 푸는 기기가 맨 앞에 붙인 빈 자리와 첫 음 앞의 고요
  const tape = new Float32Array(32000 * 96).map((_, i) => (i < late ? 0 : i)); // 점마다 제 자리를 적어 둔 녹음
  globalThis.AudioBuffer = MockBuffer;
  globalThis.Worker = class { constructor() { this.jobs = []; workers.push(this); } postMessage(job) { this.jobs.push(job); } terminate() { this.gone = true; } };
  globalThis.fetch = async () => { calls += 1; if (calls === 1) throw new TypeError('끊겼다'); return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; };
  globalThis.OfflineAudioContext = class { async decodeAudioData() { return { getChannelData: () => (calls === 2 ? tape.subarray(0, 32000 * 95) : tape) }; } };
  try {
    const { prepare, StringSound } = await import('../experiences/synk-calm/sound/gayageum.mjs?takes');
    const ac = new Ctx();
    const voice = new StringSound(ac, ac.createGain());
    const open = [98, 130.81, 146.83, 196, 220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33];
    voice.setNotes(open);
    await assert.rejects(voice.ready);
    assert.deepEqual([workers.length, workers[0].jobs.length], [1, 12]);
    const made = new Float32Array(8).fill(0.5);
    workers[0].onmessage({ data: { i: 3, wave: made } });
    assert.deepEqual([...voice.clip(3, 0.4).getChannelData(0)], [...made], '녹음을 못 받은 기기에서는 지어 둔 소리로 대답한다');
    await assert.rejects(prepare(), /잘렸습니다/, '뒤가 잘린 녹음은 쓰지 않는다');
    await prepare();
    assert.deepEqual([calls, workers.length, workers[0].gone], [3, 1, true], '녹음이 오면 짓던 것을 그만둔다');

    // 음마다 제자리에서 빈틈없이 떼어 냈고, 모두 더하면 녹음 파일의 길이와 같다
    const rows = [0.1, 0.4, 0.95].map((level) => open.map((_, i) => voice.clip(i, level)));
    const all = rows.flat();
    assert.equal(new Set(all).size, 36, '여린 것, 보통 것, 센 것이 줄마다 따로 있다');
    let from = late - Math.round((0.12216 - 0.12) * 32000);
    const first = from;
    for (const b of all) { assert.ok(Math.abs(b.getChannelData(0)[100] - (from + 100)) < 1, `${from}`); from += b.length + 3840; }
    const mp3 = readFileSync(path.join(APP, 'assets/strings/plucks.mp3'));
    const at = mp3.indexOf('Xing');
    assert.ok(Math.abs(mp3.readUInt32BE(at + 8) * 1152 / 32000 - (from - first + 3840) / 32000) < 0.12, '표와 녹음 파일의 길이가 다르다');

    // 다른 조율은 같은 녹음을 빠르기만 바꿔 쓴다
    voice.setNotes(open.map((f) => f * 2 ** (-3 / 12)));
    voice.pluck(5, 0.4);
    const s = ac.created.findLast((n) => n.kind === 'bufsrc');
    assert.ok(Math.abs(s.playbackRate.value / 2 ** (-3 / 12) - 1) < 0.002 && s.buffer === rows[1][5]);
    await prepare();
    assert.equal(calls, 3, '한 번 받은 녹음은 다시 받지 않는다');

    // 미리 적어 둔 음을 거둔 뒤 같은 때에 다시 뜯어도 거둔 음은 되살아나지 않는다
    voice.pluck(7, 0.4, { when: 1 });
    const early = ac.created.findLast((n) => n.kind === 'bufsrc');
    voice.flush();
    voice.pluck(7, 0.4, { when: 1 });
    assert.deepEqual([early.stopped, early.until], [true, undefined]);
    voice.stop();
  } finally { [globalThis.fetch, globalThis.OfflineAudioContext, globalThis.AudioBuffer, globalThis.Worker] = had; }
});

test('가야금: 일꾼을 못 부르고 녹음도 못 받은 기기는 소리를 틈틈이 지어 둔다', async () => {
  const had = [globalThis.fetch, globalThis.AudioBuffer, globalThis.Worker, globalThis.setTimeout];
  const Ctx = makeMockCtx();
  const later = [];
  globalThis.AudioBuffer = MockBuffer;
  globalThis.Worker = class { constructor() { throw new Error('일꾼 없음'); } };
  globalThis.fetch = async () => { throw new TypeError('끊겼다'); };
  globalThis.setTimeout = (fn, ms) => { later.push([ms, fn]); return 0; };
  try {
    const { StringSound } = await import('../experiences/synk-calm/sound/gayageum.mjs?alone');
    const ac = new Ctx();
    const voice = new StringSound(ac, ac.createGain());
    voice.ready.catch(() => {});
    assert.equal(later.length, 12);
    assert.ok(later.every(([ms], i) => !i || ms - later[i - 1][0] >= 50), '한꺼번에 짓지 않는다');
    later[11][1]();
    const ready = voice.clip(11, 0.4);
    assert.ok(ready.getChannelData(0).some((v) => Math.abs(v) > 0.05));
    assert.ok(voice.clip(11, 0.4) === ready, '지어 둔 것을 그대로 쓴다');
    voice.stop();
  } finally { [globalThis.fetch, globalThis.AudioBuffer, globalThis.Worker, globalThis.setTimeout] = had; }
});

// ---------------------------------------------------------------- 6. 기록
function memStore(initial) {
  const map = new Map(initial ? Object.entries(initial) : []);
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k), map };
}

test('기록: 오늘 쉰 시간, 이어진 날, 서른 개까지', () => {
  let clock = new Date(2026, 11, 8, 10, 0, 0);
  const ls = memStore();
  const s = createCalmStorage(ls, { now: () => clock });
  assert.equal(s.key, 'synk.calm.v1');
  assert.deepEqual(s.getToday(), { date: '2026-12-08', seconds: 0, minutes: 0, sessions: 0 });
  assert.equal(s.recordSession({ protocolId: 'reset', durationSec: 180, completedSec: 29.9 }), null);
  s.recordSession({ protocolId: 'reset', room: 'curtain', durationSec: 180, completedSec: 180, completed: true, first: 4.62, last: 9.5 });
  s.recordSession({ protocolId: 'focus', durationSec: 600, completedSec: 600, completed: true });
  assert.deepEqual(s.getToday(), { date: '2026-12-08', seconds: 780, minutes: 13, sessions: 2 });
  const [a, b] = s.getHistory();
  assert.deepEqual([a.room, a.first, a.last, b.room, b.first], ['curtain', 4.6, 9.5, null, null]);
  assert.equal(s.getStreak(), 1);
  clock = new Date(2026, 11, 9, 9);
  s.recordSession({ protocolId: 'sleep', durationSec: 1200, completedSec: 1200, completed: true });
  assert.equal(s.getStreak(), 2);
  assert.equal(s.getToday().sessions, 1);
  clock = new Date(2026, 11, 10, 23);
  assert.equal(s.getStreak(), 2, '어제 기록이 있으면 이어진다');
  clock = new Date(2026, 11, 12, 9);
  assert.equal(s.getStreak(), 0, '하루 넘게 끊기면 0');
  s.recordSession({ protocolId: 'reset', durationSec: 180, completedSec: 180 });
  assert.equal(s.getStreak(), 1);
  for (let i = 0; i < 40; i += 1) s.recordSession({ protocolId: 'reset', durationSec: 180, completedSec: 60 });
  assert.equal(s.getHistory().length, 30);
  assert.equal(JSON.parse(ls.map.get(STORAGE_KEY)).history.length, 30);
  const sum = s.getSummary();
  assert.deepEqual([sum.streakDays, sum.todaySessions], [1, 41]);
});

test('기록: 달이 바뀌어도 날이 이어진다', () => {
  assert.equal(toLocalDateKey(new Date(2026, 0, 5, 0, 30)), '2026-01-05');
  let clock = new Date(2026, 10, 30, 22);
  const s = createCalmStorage(memStore(), { now: () => clock });
  s.recordSession({ protocolId: 'reset', completedSec: 180 });
  clock = new Date(2026, 11, 1, 7);
  s.recordSession({ protocolId: 'reset', completedSec: 180 });
  assert.equal(s.getStreak(), 2);
});

test('기록: 젤리 화면에서 쓰던 기록과 저장한 소리를 잃지 않는다', () => {
  const old = {
    version: 2,
    daily: { '2026-12-24': { seconds: 540, sessions: 2 } },
    streak: { count: 3, lastDate: '2026-12-24' },
    history: [{ protocolId: 'reset', durationSec: 180, completedSec: 180, completed: true, rating: 4, dominantLayer: 'brown', intensity: 'balanced', date: '2026-12-24', endedAt: '2026-12-24T03:00:00.000Z' }],
    mixes: { reset: { noiseLevel: 0.7, layers: { brown: 0.7, breathWave: 0.2 } } },
    presets: [{ id: 'p-1', name: '비 오는 밤', protocolId: 'sleep', layers: { rain: 0.6, breathWave: 0 }, binauralEnabled: true }],
  };
  const s = createCalmStorage(memStore({ [STORAGE_KEY]: JSON.stringify(old) }), { now: () => new Date(2026, 11, 25, 9) });
  assert.equal(s.getStreak(), 3);
  assert.equal(s.getMix(), null, '장면마다 깔리던 옛 소리는 옮기지 않는다');
  const [preset] = s.getPresets();
  assert.deepEqual([preset.name, preset.layers.rain, preset.layers.breathWave, preset.binauralEnabled], ['비 오는 밤', 0.6, 1, true], '방의 소리가 꺼진 채 열리지 않는다');
  const a = s.getAnalytics();
  assert.deepEqual([a.weeklyMinutes, a.avgRating, a.bestCombo.protocolId, a.bestCombo.room], [9, 4, 'reset', null]);
  s.recordSession({ protocolId: 'sleep', room: 'noya', completedSec: 300 });
  assert.equal(s.getStreak(), 4);
  assert.equal(s.read().version, 3);
  assert.equal(s.getPresets().length, 1);
});

test('기록: 망가진 저장과 막힌 저장소에서도 앱이 열린다', () => {
  const ls = memStore({ [STORAGE_KEY]: '{broken json' });
  const s = createCalmStorage(ls, { now: () => new Date(2026, 11, 8) });
  assert.equal(s.getToday().sessions, 0);
  assert.equal(s.getMix(), null);
  s.saveMix({ layers: { rain: 0.3 }, binauralEnabled: true, masterVolume: 5, junk: 1 });
  assert.deepEqual(s.getMix(), { binauralEnabled: true, masterVolume: 1, layers: { brown: 0, rain: 0.3, wind: 0, train: 0, pad: 0, breathWave: 1 } });
  s.saveMix({ layers: { pad: 0.2 } });
  assert.deepEqual([s.getMix().layers.rain, s.getMix().layers.pad, s.getMix().binauralEnabled], [0.3, 0.2, true]);
  const odd = createCalmStorage(memStore({ [STORAGE_KEY]: JSON.stringify({ version: 3, daily: 'x', streak: { count: -3 }, history: 'no', mix: [], presets: [null, { name: '' }], prefs: 7 }) }));
  assert.deepEqual([odd.getStreak(), odd.getHistory(), odd.getPresets(), odd.getMix()], [0, [], [], null]);
  const broken = createCalmStorage({ getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } });
  assert.doesNotThrow(() => broken.recordSession({ completedSec: 100 }));
  const none = createCalmStorage(null);
  none.recordSession({ protocolId: 'reset', completedSec: 120 });
  assert.equal(none.getToday().minutes, 2);
  assert.deepEqual([none.savePreset({ name: '장마 전', layers: { rain: 0.4 } }), none.getPresets()], [null, []], '다시 열면 없을 것을 저장했다고 하지 않는다');
  none.reset();
  assert.equal(none.getToday().minutes, 0);
});

test('기록: 한 번 읽지 못했다고 남아 있던 것을 지우지 않고, 저장하지 못한 것은 저장했다고 하지 않는다', () => {
  const ls = memStore();
  const now = () => new Date(2026, 11, 25, 10);
  const first = createCalmStorage(ls, { now });
  const { id } = first.recordSession({ protocolId: 'sleep', room: 'noya', completedSec: 300 });
  first.savePreset({ name: '비 오는 밤', layers: { rain: 0.6 } });
  const all = () => JSON.stringify([...ls.map]);
  const before = all();
  let miss = 0;
  const shaky = createCalmStorage({ getItem(k) { if (miss) { miss -= 1; throw new Error('busy'); } return ls.getItem(k); }, setItem: ls.setItem }, { now });
  for (const save of [(s) => s.recordSession({ protocolId: 'reset', completedSec: 60 }), (s) => s.saveMix({ layers: { rain: 1 } }), (s) => s.savePrefs({ muted: true }), (s) => s.savePreset({ name: '새 이름' }), (s) => s.rateSession(id, 5)]) {
    miss = 1;
    save(shaky);
    assert.equal(all(), before, String(save));
  }
  const full = createCalmStorage({ getItem: ls.getItem, setItem() { throw new Error('quota'); } }, { now });
  assert.deepEqual([full.savePreset({ name: '새 이름' }), full.deletePreset(first.getPresets()[0].id), full.rateSession(id, 5), full.saveMix({ layers: { rain: 1 } })], [null, false, null, null]);
  assert.deepEqual([first.getPresets().length, first.getHistory()[0].rating], [1, null]);
  // 저장이 안 되는 기기에서도 고른 소리는 그 자리에서 이어진다
  const deaf = createSessionEngine({ storage: full });
  deaf.setMix({ layers: { rain: 0.5 } });
  deaf.setMix({ layers: { wind: 0.4 } });
  assert.deepEqual([deaf.getState().mix.layers.rain, deaf.getState().mix.layers.wind], [0.5, 0.4]);
});

test('기록: 지운 소리와 예전 음량은 기록에 남아 있다가 되살아나지 않는다', () => {
  const ls = memStore();
  ls.setItem(STORAGE_KEY, JSON.stringify({ version: 2, presets: [{ id: 'p-old', name: '밤비', layers: { rain: 0.5 } }] }));
  let miss = null;
  const s = createCalmStorage({ getItem(k) { if (k === miss) { miss = null; throw new Error('busy'); } return ls.getItem(k); }, setItem: ls.setItem });
  const session = createSessionEngine({ storage: s });
  session.setMix({ layers: { rain: 0.2 } });
  s.recordSession({ protocolId: 'sleep', completedSec: 120 });
  assert.equal(s.getPresets()[0].name, '밤비');
  session.setMix({ layers: { rain: 0.8 } });
  assert.equal(s.deletePreset('p-old'), true);
  assert.ok(![...ls.map.values()].join().includes('밤비'));
  miss = CHOICE_KEY;
  assert.deepEqual(s.getPresets(), []);
  miss = CHOICE_KEY;
  session.setMix({ layers: { wind: 0.4 } });
  assert.deepEqual([s.getMix().layers.rain, s.getToday().seconds], [0.8, 120]);
});

test('기록: 두 탭에서 번갈아 고쳐도 서로의 소리와 기록을 되돌리지 않는다', () => {
  const ls = memStore();
  let between = null;
  const slow = { getItem: ls.getItem, setItem(k, v) { const other = between; between = null; other?.(); ls.setItem(k, v); } };
  const [one, two] = [slow, ls].map((store) => createSessionEngine({ storage: createCalmStorage(store) }));
  one.setMix({ layers: { rain: 1 } });
  two.setMix({ layers: { wind: 1 } });
  assert.deepEqual([two.getState().mix.layers.rain, one.setMix({ layers: { pad: 0.5 } }).mix.layers.wind], [1, 1]);
  const s = createCalmStorage(ls);
  between = () => s.recordSession({ protocolId: 'sleep', room: 'noya', completedSec: 180 }); // 한 탭이 소리를 적는 사이에 다른 탭의 숨이 끝났다
  one.setMix({ layers: { rain: 0.3 } });
  assert.deepEqual([s.getHistory().length, s.getToday().seconds, s.getMix().layers.rain], [1, 180, 0.3]);
  assert.ok(ls.map.get(CHOICE_KEY));
});

test('기록: 방마다 고른 장면과 장면마다 고른 길이를 기억하고 없는 값은 버린다', () => {
  const s = createCalmStorage(memStore());
  assert.deepEqual(s.getPrefs(), { muted: false, guide: false, scene: {}, length: {} });
  s.savePrefs({ scene: { noya: 'recover' } });
  s.savePrefs({ length: { recover: 1200 }, muted: true });
  s.savePrefs({ scene: { strings: 'dance', attic: 'reset' }, length: { recover: 7, focus: 180 } });
  assert.deepEqual(s.getPrefs(), { muted: true, guide: false, scene: { noya: 'recover' }, length: { focus: 180 } });
});

test('기록: 저장한 소리는 다섯까지, 같은 이름은 바꿔 넣는다', () => {
  const s = createCalmStorage(memStore());
  for (let i = 1; i <= 6; i += 1) s.savePreset({ name: ` 조합 ${i} `, protocolId: 'recover', layers: { rain: i / 10 } });
  assert.deepEqual(s.getPresets().map((p) => p.name), ['조합 6', '조합 5', '조합 4', '조합 3', '조합 2']);
  s.savePreset({ name: '조합 3', layers: { wind: 1 } });
  assert.deepEqual([s.getPresets().length, s.getPresets()[0].name, s.getPresets()[0].layers.wind], [5, '조합 3', 1]);
  assert.equal(s.savePreset({ name: '   ' }), null);
  assert.equal(s.deletePreset(s.getPresets()[0].id), true);
  assert.equal(s.deletePreset('없는 것'), false);
  assert.equal(s.getPresets().length, 4);
});

test('기록: 답의 평균이 가장 높은 장면과 방을 꼽는다', () => {
  const s = createCalmStorage(memStore(), { now: () => new Date(2026, 11, 8, 12) });
  for (const [protocolId, room, rating] of [['reset', 'curtain', 3], ['reset', 'curtain', 4], ['sleep', 'noya', 5], ['focus', 'strings', null]]) {
    const { id } = s.recordSession({ protocolId, room, completedSec: 60 });
    if (rating) s.rateSession(id, rating);
  }
  const a = s.getAnalytics();
  assert.deepEqual([a.ratedCount, a.avgRating, a.weeklyMinutes, a.recent.length], [3, 4, 4, 4]);
  assert.deepEqual(a.bestCombo, { protocolId: 'sleep', room: 'noya', count: 1, avgRating: 5 });
  assert.deepEqual([a.last7Days.length, a.last7Days[6].label, a.last7Days[6].minutes], [7, '오늘', 4]);
  assert.equal(s.rateSession(s.getHistory()[0].id, 9), null);
  // 보이는 숫자는 둘 다 4.3점이어도 13/3이 30/7보다 높다
  const near = createCalmStorage(memStore());
  for (const [room, list] of [['curtain', [4, 4, 5]], ['noya', [4, 4, 4, 4, 4, 5, 5]]]) {
    for (const rating of list) near.rateSession(near.recordSession({ protocolId: 'recover', room, completedSec: 60 }).id, rating);
  }
  assert.deepEqual(near.getAnalytics().bestCombo, { protocolId: 'recover', room: 'curtain', count: 3, avgRating: 4.3 });
});

test('기록: 열어 둔 끝 화면의 답은 다른 탭에서 쉰 숨이 아니라 그 숨에 붙고, 저장하지 못한 숨에는 여쭙지 않는다', () => {
  const ls = memStore();
  const rest = (store = ls) => {
    let t = 0;
    const engine = createSessionEngine({ storage: createCalmStorage(store), now: () => t });
    engine.start();
    t = 45000;
    engine.stop();
    return engine;
  };
  const ratings = () => createCalmStorage(ls).getHistory().map((h) => h.rating);
  const [one, two] = [rest(), rest()];
  two.rateLastSession(1);
  one.rateLastSession(5);
  assert.deepEqual(ratings(), [5, 1]);
  const full = rest({ getItem: ls.getItem, setItem() { throw new Error('quota'); } });
  assert.equal(full.getState().lastResult.recorded, false);
  full.rateLastSession(3);
  assert.deepEqual(ratings(), [5, 1]);
});

// ---------------------------------------------------------------- 7. 이끄는 숨
function makeHarness() {
  let t = 0;
  const calls = [];
  const sound = new Proxy({}, { get: (_, name) => (name === 'heard' ? null : (...args) => { calls.push([name, ...args]); }) });
  const storage = createCalmStorage(memStore(), { now: () => new Date(2026, 11, 8, 12) });
  const engine = createSessionEngine({ soundEngine: sound, storage, now: () => t });
  return { engine, calls, storage, names: () => calls.map((c) => c[0]), run: (sec) => { for (let i = 0; i < Math.round(sec * 20); i += 1) { t += 50; engine.tick(); } }, jump: (sec) => { t += sec * 1000; engine.tick(); } };
}

test('숨: 시작하고, 멈추고, 잇고, 마지막 날숨과 함께 끝난다', () => {
  const h = makeHarness();
  h.engine.selectMode('reset', 60);
  assert.deepEqual([h.engine.getState().status, h.engine.getState().chosenSec], ['idle', 60]);
  h.engine.start({ first: { n: 2, period: 4, share: 0.5 }, wait: 1.2, room: 'curtain' });
  let s = h.engine.getState();
  assert.deepEqual([s.status, s.room, s.clockSec, s.elapsedSec], ['running', 'curtain', -1.2, 0]);
  assert.ok(close(span(s.course.list[0]), 4), '손에서 읽은 숨에서 출발한다');
  h.run(1.2 + 10);
  s = h.engine.getState();
  assert.ok(close(s.elapsedSec, 10, 0.06));
  assert.ok(h.names().includes('updateBreath'));
  h.engine.pause();
  h.jump(50);
  assert.ok(close(h.engine.getState().elapsedSec, 10, 0.06), '멈춘 동안에는 흐르지 않는다');
  assert.equal(h.engine.selectMode('sleep').protocolId, 'reset', '이끄는 동안에는 장면을 바꾸지 않는다');
  h.engine.start(); // 멈춘 채 시작을 누르면 이어진다
  h.run(70);
  s = h.engine.getState();
  assert.equal(s.status, 'completed');
  assert.ok(close(s.elapsedSec, s.course?.total ?? s.elapsedSec, 0.06));
  assert.deepEqual([s.lastResult.completed, s.lastResult.room, s.lastResult.recorded, s.lastResult.rating], [true, 'curtain', true, null]);
  assert.ok(close(s.lastResult.first, 4) && s.lastResult.last > s.lastResult.first);
  assert.deepEqual(h.names().filter((n) => n !== 'updateBreath'), ['setMode', 'start', 'pause', 'resume', 'stop']);
  h.engine.rateLastSession(5);
  assert.deepEqual([h.engine.getState().lastResult.rating, h.storage.getHistory()[0].rating], [5, 5]);
});

test('숨: 손에서 읽지 못했으면 정해 둔 숨에서 출발하고, 처음 숨도 그것으로 적는다', () => {
  const h = makeHarness();
  h.engine.selectMode('reset', 60);
  h.engine.start({ first: { n: 0 } });
  h.run(80);
  assert.ok(close(h.engine.getState().lastResult.first, FIRST.period, 1e-6));
});

test('숨: 그만하면 온전히 쉰 숨까지만 적고, 한 번도 쉬지 않았으면 처음으로 돌아간다', () => {
  const h = makeHarness();
  h.engine.start();
  h.run(2);
  assert.equal(h.engine.stop().status, 'idle');
  assert.deepEqual(h.storage.getHistory(), []);
  h.engine.start();
  h.run(12);
  let s = h.engine.stop();
  assert.deepEqual([s.status, s.lastResult.completed, s.lastResult.recorded], ['completed', false, false], '30초를 못 채우면 기록하지 않는다');
  h.engine.rateLastSession(4);
  assert.equal(h.engine.getState().lastResult.rating, null, '기록하지 않은 숨에는 답을 붙이지 않는다');
  h.engine.start();
  h.run(45);
  s = h.engine.stop();
  assert.deepEqual([s.lastResult.recorded, h.storage.getHistory().length], [true, 1]);
  assert.ok(close(s.lastResult.last, span(wholeBreaths(plan(P('reset').goal, FIRST, 180), 45).at(-1)), 1e-6));
});

test('숨: 화면이 꺼져 있던 동안에도 시간은 흐르고, 오래 있다 오면 끝나 있다', () => {
  const h = makeHarness();
  h.engine.selectMode('sleep', 300);
  h.engine.start();
  h.jump(120);
  assert.ok(close(h.engine.getState().elapsedSec, 120, 0.01));
  h.jump(4000);
  const s = h.engine.getState();
  assert.deepEqual([s.status, s.lastResult.completed], ['completed', true]);
  assert.ok(Math.abs(s.lastResult.completedSec - 300) < 6, `${s.lastResult.completedSec}초`);
});

test('숨: 마지막 날숨이 끝난 뒤 잠금 화면에서 누른 멈춤과 그만하기는 다 쉰 숨을 뒤집지 않는다', () => {
  for (const press of ['tick', 'pause', 'stop']) {
    let wall = 0;
    const storage = createCalmStorage(memStore());
    const session = createSessionEngine({ storage, now: () => wall });
    const { durationSec } = session.start();
    wall = durationSec * 1000 - 600;
    session.tick();
    wall += 800;
    const { status, lastResult } = session[press]();
    session.tick();
    assert.deepEqual([status, lastResult.completed, storage.getHistory().map((h) => h.completed)], ['completed', true, [true]], press);
  }
});

test('숨: 길이와 소리를 고치고, 저장한 소리를 다시 부른다', () => {
  const h = makeHarness();
  assert.equal(h.engine.selectMode('focus', 7).chosenSec, 600, '없는 길이는 그 장면의 길이로');
  assert.equal(h.engine.setDuration(5).chosenSec, 60);
  assert.equal(h.engine.setDuration(99999).chosenSec, 7200);
  assert.equal(h.engine.selectMode('없는 장면').protocolId, 'focus');
  h.engine.setMix({ layers: { rain: 0.4 } });
  assert.equal(h.storage.getMix().layers.rain, 0.4);
  h.engine.saveCurrentPreset('비');
  h.engine.setMix({ layers: { rain: 0, pad: 1 }, binauralEnabled: true });
  h.engine.applyPreset(h.engine.getPresets()[0]);
  const { mix } = h.engine.getState();
  assert.deepEqual([mix.layers.rain, mix.layers.pad, mix.binauralEnabled], [0.4, 0, false]);
});

test('숨: 신체 이완 안내는 깊은 이완에서 켰을 때만 나온다', () => {
  const h = makeHarness();
  h.engine.setNsdrEnabled(true);
  h.engine.selectMode('recover', 600);
  assert.equal(h.engine.getState().nsdrGuide, null);
  h.engine.start();
  h.jump(41);
  assert.equal(h.engine.getState().nsdrGuide, NSDR_GUIDES[1]);
  h.engine.setNsdrEnabled(false);
  assert.equal(h.engine.getState().nsdrGuide, null);
  h.engine.reset();
  h.engine.selectMode('sleep');
  h.engine.setNsdrEnabled(true);
  h.engine.start();
  assert.equal(h.engine.getState().nsdrGuide, null);
});

test('숨: 화면에서 난 흠이 숨을 멈추지 않는다', () => {
  const h = makeHarness();
  const before = console.error;
  console.error = () => {};
  try {
    h.engine.subscribe(() => { throw new Error('화면'); });
    let seen = 0;
    const off = h.engine.subscribe(() => { seen += 1; });
    h.engine.start();
    assert.ok(seen > 0);
    off();
    const had = seen;
    h.engine.pause();
    assert.equal(seen, had);
    assert.equal(h.engine.getState().status, 'paused');
  } finally { console.error = before; }
});

test('숨: 소리도 저장도 막힌 기기에서 끝까지 이끈다', () => {
  let t = 0;
  const engine = createSessionEngine({ now: () => t });
  engine.selectMode('reset', 60);
  engine.start();
  for (let i = 0; i < 90; i += 1) { t += 1000; engine.tick(); }
  const s = engine.getState();
  assert.deepEqual([s.status, s.lastResult.recorded], ['completed', false]);
  assert.deepEqual(engine.getPresets(), []);
  assert.equal(engine.getAnalytics().last7Days.length, 0);
});

// ---------------------------------------------------------------- 8. 방이 쓰는 셈
test('끝 화면의 언덕은 숨의 길이만큼 넓고 바닥에서 시작해 바닥에서 끝난다', () => {
  const dots = (d) => [...d.matchAll(/([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const [a, z] = [{ inn: 2, out: 2.6 }, { inn: 3.6, out: 5.9 }].map((b) => dots(hill(b, { h: 96, scale: 30 })));
  assert.ok(close(a.at(-1)[0] - a[0][0], 138, 0.1) && close(z.at(-1)[0] - z[0][0], 285, 0.1));
  for (const d of [a, z]) {
    assert.ok(close(d[0][1], 94.5, 0.1) && close(d.at(-1)[1], 94.5, 0.1));
    assert.ok(Math.min(...d.map((p) => p[1])) < 4, '꼭대기까지 오른다');
    d.forEach((p, i) => { if (i) assert.ok(p[0] > d[i - 1][0]); });
  }
});

test('그림이 버거운 기기에서만 결을 낮추고, 장수를 묶어 둔 아이폰에서는 되돌린다', () => {
  const run = (gap, n = 2000) => { const p = new Pace(); let turns = 0; for (let i = 0; i < n; i += 1) if (p.tick(typeof gap === 'function' ? gap(p) : gap)) turns += 1; return [p.quality, turns]; };
  assert.deepEqual(run(0.0166), [1, 0], '1초에 예순 장');
  assert.deepEqual(run(0.0083), [1, 0]);
  const [q, n] = run((p) => 0.05 * p.quality); // 결을 낮추면 빨라지는 기기
  assert.ok(q < 0.7 && n >= 1, `${q}`);
  assert.equal(run(0.0333)[0], 1, '저전력 모드는 결을 낮춰도 빨라지지 않는다');
  const one = new Pace();
  for (let i = 0; i < 300; i += 1) one.tick(i === 100 ? 9 : 0.0166); // 잠깐 다른 앱에 다녀온 틈은 세지 않는다
  assert.equal(one.quality, 1);
});

// ---------------------------------------------------------------- 9. 앱을 연 곳
test('방으로 들어갈 때 덮는 그림은 어느 창에서나 방이 그림을 놓는 그 자리에 걸린다', () => {
  for (const id of ['curtain', 'window', 'strings', 'noya']) for (const [w, h] of [[390, 844], [390, 664], [820, 1180], [707, 720], [844, 390], [1024, 768], [1366, 768], [1920, 945]]) {
    const phone = w / h < 0.8;
    const view = { w, h, phone, sb: phone ? 34 : 0 };
    const file = readFileSync(path.join(APP, 'assets/home', `${id}${phone ? '' : '-pc'}.webp`));
    const [wide, high] = [file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff];
    const s = seats[id](view)[2];
    const box = hang(id, view);
    assert.ok(Math.abs(box.width / s - wide) < 1.01 && Math.abs(box.height / s - high) < 1.01, `${id} ${w}×${h}: 건 크기 ${(box.width / s).toFixed(1)}×${(box.height / s).toFixed(1)}, 그림 ${wide}×${high}`);
    assert.ok(box.left <= 0.01 || id === 'noya', `${id} ${w}×${h}: 왼쪽이 빈다`); // 노야의 그림은 바탕이 순흑이라 비어도 된다
    assert.ok(box.left + box.width >= w - 0.01, `${id} ${w}×${h}: 오른쪽이 빈다`);
  }
});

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
