// 나레이션 굽기(tools/나레이션굽기.mjs) — 이 컴퓨터의 가짜 Typecast와 ElevenLabs(127.0.0.1)로만 돈다.
//   미리보기는 아무것도 부르지 않고, --굽기는 캐시에 없는 줄만 산다(같은 요청은 한 번), 다시 굽기는 0줄, 키는 어떤 파일·출력에도 남지 않는다.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import T from '../tools/lib/타입캐스트.cjs';
import { onsetSeconds, shiftWords, filterFor, loadPlan, readWavMono16, clippedSamples, topPitch, readElevenKey, REQUEST_LUFS, PITCH_WARN, SLOW_TEMPO } from '../tools/나레이션굽기.mjs';

const run = promisify(execFile);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOL = path.join(REPO, 'tools', '나레이션굽기.mjs');
const require = createRequire(import.meta.url);
const localAssets = require('../tools/lib/마스코트자산.js');
const assets = fs.existsSync(path.join(REPO, localAssets.오리지널시트)) ? localAssets
  : require(path.join(require('../tools/lib/공용작업본.js').공용작업본(REPO), 'tools/lib/마스코트자산.js'));
const EL_KEY = 'test-eleven-' + crypto.randomBytes(12).toString('hex');
const KEY = 'test-key-' + crypto.randomBytes(12).toString('hex');
const VOICE = 'tc_5c3c52cb5827e00008dd7f3b';
const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

// 가짜 Typecast: 잔량은 보낸 글자만큼 줄고, 말소리 대신 0.25초 무음 + 글 길이만큼 떨리는 소리(44.1kHz 16비트 wav)를 돌려준다.
// amp가 1을 넘으면 진짜 Typecast처럼 16비트 끝에서 잘라 보낸다.
function toneWav(text, amp = 0.3, rate = 44100) {
  const speech = Math.min(3, Math.max(0.6, [...text].length * 0.08)), seconds = speech + 0.6;
  const n = Math.round(rate * seconds), data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i / rate, on = t > 0.25 && t < 0.25 + speech ? 1 : 0;
    data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(32767 * on * amp * Math.sin(2 * Math.PI * 220 * t)))), i * 2);
  }
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVE', 8); head.write('fmt ', 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
  const words = text.trim().split(/\s+/).map((w, i, all) => ({ text: w, start: +(0.25 + (speech * i) / all.length).toFixed(3), end: +(0.25 + (speech * (i + 1)) / all.length).toFixed(3) }));
  return { audio: Buffer.concat([head, data]).toString('base64'), audio_duration: seconds, audio_format: 'wav', words };
}
function mockTypecast() {
  // loud: 목표 크기를 −20보다 높게 요청하면 잘린 소리를 돌려준다(진짜 Typecast가 −15.5·−17에서 그런다)
  const m = { tts: 0, subs: 0, used: 0, plan: 200000, refuse: false, loud: false, keys: new Set(), bodies: [] };
  m.server = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    m.keys.add(req.headers['x-api-key']);
    const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.headers['x-api-key'] !== KEY || m.refuse) return send(401, { message: 'invalid key' });
    if (req.url === '/v1/users/me/subscription') { m.subs++; return send(200, { plan: 'lite', credits: { plan_credits: m.plan, used_credits: m.used } }); }
    if (req.url === '/v1/text-to-speech/with-timestamps' && req.method === 'POST') {
      const body = JSON.parse(raw);
      m.tts++; m.used += [...body.text].length; m.bodies.push(body);
      return send(200, toneWav(body.text, m.loud && body.output.target_lufs > -20 ? 1.4 : 0.3));
    }
    send(404, {});
  });
  return new Promise((r) => m.server.listen(0, '127.0.0.1', () => { m.origin = 'http://127.0.0.1:' + m.server.address().port; r(m); }));
}
function mockEleven() {
  const m = { requests: [], status: 200 };
  m.server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    m.requests.push({ url: req.url, method: req.method, type: req.headers['content-type'], body });
    if (m.delay) await new Promise((r) => setTimeout(r, m.delay));
    if (m.failAfter && m.requests.length > m.failAfter) m.status = 500;
    res.writeHead(req.headers['xi-api-key'] === EL_KEY ? m.status : 401, { 'content-type': 'application/json' });
    if (res.statusCode !== 200) return res.end(JSON.stringify({ message: EL_KEY }));
    const characters = [...body.text];
    const wav = Buffer.from(toneWav(body.text, 0.3, 48000).audio, 'base64');
    const audio = m.requests.length % 2 ? wav.subarray(44) : wav;
    res.end(JSON.stringify({ audio_base64: audio.toString('base64'), alignment: {
      characters, character_start_times_seconds: characters.map((_, i) => 0.25 + i / 10),
      character_end_times_seconds: characters.map((_, i) => 0.25 + (i + 1) / 10),
    } }));
  });
  return new Promise((resolve) => m.server.listen(0, '127.0.0.1', () => {
    m.origin = 'http://127.0.0.1:' + m.server.address().port;
    resolve(m);
  }));
}
function fakeEnv(w, tc, el) {
  return { SYNK_TYPECAST_API: tc.origin, SYNK_TYPECAST_CACHE: w.cache, SYNK_TYPECAST_KEY_FILE: '',
    SYNK_ELEVENLABS_API: el.origin + '/', SYNK_ELEVENLABS_CACHE: path.join(w.dir, 'eleven'),
    SYNK_ELEVENLABS_KEY_FILE: '', ELEVENLABS_API_KEY: '' };
}
function workspace(planBody) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-narration-test-'));
  dirs.push(dir);
  fs.writeFileSync(path.join(dir, 'key.txt'), KEY + '\n');
  const planFile = path.join(dir, '계획.json');
  fs.writeFileSync(planFile, JSON.stringify(planBody, null, 1));
  return { dir, planFile, cache: path.join(dir, 'cache'), key: path.join(dir, 'key.txt') };
}
const PLAN = {
  voice: { id: VOICE, name: '범수' },
  defaults: { model: 'ssfm-v30', lang: 'ko', emotion: 'normal', intensity: 1, tempo: 1.12, seed: 1018, lufs: -17 },
  out: 'vo',
  ts: 'vo.ts',
  lines: [
    { id: 'a01', text: '클릭 한 번에 계정 열여섯 개가 보여요.' },
    { id: 'a02', text: '남은 사용량을 한눈에 봐요.', show: 'SYNK 계정판' },
    { id: 'a03', text: '클릭 한 번에 계정 열여섯 개가 보여요.' },
  ],
  take: { lead: 0.3, gap: 0.35, breakGap: 0.5, breaks: ['a02'], tail: 0.4, lufs: -15.9, wav: 'take/take.wav', mp3: '듣기/take.mp3' },
};
async function tool(args, env) {
  try {
    const r = await run(process.execPath, [TOOL, ...args], { env: { ...process.env, ...env }, windowsHide: true, maxBuffer: 1 << 24 });
    return { code: 0, out: r.stdout + r.stderr };
  } catch (e) { return { code: e.code, out: String(e.stdout) + String(e.stderr) }; }
}
const filesUnder = (dir) => fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? filesUnder(path.join(dir, e.name)) : [path.join(dir, e.name)]) : [];

test('오리지널 여섯 목소리와 한글 배역은 정본의 합성 설정을 그대로 쓴다', () => {
  const names = ['몽글', '솔리오', '노야', '유주', '비토', '모루'];
  const ids = ['mongle', 'solio', 'noya', 'yuzu', 'bito', 'moru'];
  const w = workspace({ voice: VOICE, lines: ids.flatMap((id, i) => [
    { id, voice: id, text: '첫 인사' }, { id: names[i], role: names[i], text: '첫 인사' },
  ]) });
  const plan = loadPlan(w.planFile);
  assert.deepEqual(plan.problems, []);
  const lines = plan.versions[0].lines;
  for (const [i, id] of ids.entries()) {
    const { voice, 이름 } = assets.오리지널목소리정보(id), p = voice.params;
    const line = lines[2 * i], role = lines[2 * i + 1];
    assert.deepEqual(line.voice, { id: voice.voiceId, name: 이름, character: id, provider: voice.provider, canonVoice: voice });
    assert.equal(role.character, id);
    assert.deepEqual(role.req, line.req);
    assert.equal(line.key, crypto.createHash('sha256').update(JSON.stringify(line.req)).digest('hex').slice(0, 32));
    assert.equal(line.settings.model, voice.model);
    if (voice.provider === 'elevenlabs') {
      assert.equal(line.legacyKey, null);
      assert.deepEqual(line.req, { provider: 'elevenlabs', model_id: voice.model, voice_id: voice.voiceId, text: '첫 인사',
        language_code: 'ko', output_format: 'pcm_48000',
        voice_settings: { stability: p.stability, similarity_boost: p.similarityBoost, style: p.style, speed: p.speed } });
    } else {
      assert.equal(line.req.voice_id, voice.voiceId);
      assert.equal(line.req.model, voice.model);
      assert.equal(line.req.output.target_lufs, -26);
      assert.equal(line.req.output.audio_tempo, p.tempo);
      assert.equal(line.settings.intensity, p.emotionIntensity ?? 1);
      assert.equal(line.settings.emotion, p.emotionType === 'smart' ? 'smart' : p.emotionPreset);
      assert.equal(line.req.prompt.emotion_type, p.emotionType);
    }
  }
});

test('강제 목소리, 줄 캐릭터, 목소리, 배역과 기본값 순서로 고르고 판과 줄의 설정을 우선한다', () => {
  const w = workspace({ voice: VOICE, voices: { 솔리오: { 캐릭터: '유주' } }, requestLufs: -30,
    versions: { test: { defaults: { model: 'ssfm-v30', tempo: 1.1, style: 0.3 }, lines: [
      { id: 'a', text: 'a', 캐릭터: '비토', voice: 'solio', role: '솔리오', smart: false, intensity: 0.8 },
      { id: 'b', text: 'b', voice: { character: 'solio', 이름: '목소리' }, role: '솔리오', lang: 'en-US', emotion: 'calm',
        tempo: 0.9, similarity_boost: 0.7, stability: 0, style: 0 },
      { id: 'c', text: 'c', role: '솔리오' }, { id: 'd', text: 'd', role: '해설' },
      { id: 'e', text: 'e', voice: { id: 'noya' }, model: 'custom' },
    ] } } });
  const plan = loadPlan(w.planFile);
  assert.deepEqual(plan.problems, []);
  const [a, b, c, d, e] = plan.versions[0].lines;
  assert.deepEqual([a.character, b.character, c.character, d.character, e.character], ['bito', 'solio', 'yuzu', null, 'noya']);
  assert.deepEqual([a.req.prompt.emotion_preset, a.req.prompt.emotion_intensity, a.req.output.target_lufs], ['normal', 0.8, -26]);
  assert.deepEqual([b.voice.name, b.req.language_code, b.req.model_id], ['목소리', 'en-US', 'eleven_v4']);
  assert.deepEqual(b.req.voice_settings, { stability: 0, similarity_boost: 0.7, style: 0, speed: 0.9 });
  assert.deepEqual([c.settings.tempo, d.req.output.target_lufs, e.settings.model, e.settings.style], [1.1, -30, 'custom', 0.3]);
  for (const l of loadPlan(w.planFile, { voice: VOICE + ':강제' }).versions[0].lines) {
    assert.deepEqual(l.voice, { id: VOICE, name: '강제', provider: 'typecast', character: null });
    assert.equal(l.character, null);
  }
  assert.throws(() => loadPlan(w.planFile, { voice: '미등록' }), /목소리 id 모양이 아닙니다.*오리지널 6종 .*moru/);
  const bad = workspace({ voice: '노야', lines: [{ id: 'x', text: 'x', lang: ' ', tempo: 3, speed: 0.9, smart: true }] });
  const errors = loadPlan(bad.planFile).problems.join('\n');
  for (const pattern of [/lang/, /tempo/, /speed 감속/]) assert.match(errors, pattern);
  assert.doesNotMatch(errors, /smart 감정|모르는 언어/);
});

test('r2 CA4·CA6: ElevenLabs 줄은 tempo 0.7~1.2만 받고, 오리지널 목소리 이름은 대소문자·공백을 가리지 않는다', () => {
  const ids = ['mongle', 'solio', 'noya', 'yuzu', 'bito'];
  const elevenId = ids.find((id) => assets.오리지널목소리정보(id).voice.provider === 'elevenlabs');
  assert.ok(elevenId, 'ElevenLabs 오리지널 목소리가 하나는 있다');
  const tempoErrors = (tempo) => loadPlan(workspace({ voice: elevenId, lines: [{ id: 'x', text: '가', tempo }] }).planFile).problems.join('\n');
  for (const tempo of [0.69, 1.21, 1.5, 0.5]) assert.match(tempoErrors(tempo), /ElevenLabs tempo\(speed\)는 0\.7~1\.2/, String(tempo));
  for (const tempo of [0.7, 1, 1.2]) assert.doesNotMatch(tempoErrors(tempo), /tempo/, String(tempo));

  const plan = loadPlan(workspace({ voice: VOICE, lines: [{ id: 'a', voice: ' Solio ', text: '가' }, { id: 'b', voice: 'solio', text: '가' }] }).planFile);
  assert.deepEqual(plan.problems, []);
  const [a, b] = plan.versions[0].lines;
  assert.equal(a.character, 'solio');
  assert.deepEqual(a.voice, b.voice);
});

test('r3 GA7 · CA9: 숫자가 아닌 tempo는 계획에서, 숫자가 아닌 --최대는 사기 전에 막는다', async () => {
  for (const voice of [VOICE, 'solio']) for (const tempo of [true, [1], '1', null]) {
    const { problems } = loadPlan(workspace({ voice, lines: [{ id: 'x', text: '가', tempo }] }).planFile);
    // ElevenLabs 정본 줄의 null은 「정하지 않음」이라 정본 속도를 쓴다
    if (tempo === null && voice === 'solio') assert.deepEqual(problems, []);
    else assert.match(problems.join('\n'), /tempo는 숫자여야 함/, `${voice} ${JSON.stringify(tempo)}`);
  }
  const w = workspace({ voice: VOICE, lines: [{ id: 'x', text: '가' }] });
  for (const max of ['', ' ', 'abc', 'NaN', '-5', 'Infinity']) {
    const r = await tool([w.planFile, '--굽기', '--최대', max], { SYNK_TYPECAST_API: 'http://127.0.0.1:9', SYNK_TYPECAST_CACHE: w.cache, SYNK_TYPECAST_KEY_FILE: '' });
    assert.equal(r.code, 1, max);
    assert.match(r.out, /--최대/, JSON.stringify(max));
  }
});

test('r3 GA6: 같은 ElevenLabs 줄을 두 실행이 함께 구워도 한 번만 사고 캐시를 같이 쓴다',
  { skip: !hasFfmpeg && 'ffmpeg 없음', timeout: 120000 }, async (t) => {
    const tc = await mockTypecast(), el = await mockEleven();
    t.after(() => { tc.server.close(); el.server.close(); });
    el.delay = 2500; // 두 실행이 모두 「캐시 없음」으로 본 뒤 겹치게 한다
    const w = workspace({ voice: 'solio', dsp: false, lines: [{ id: 'one', text: '한 줄' }] });
    const env = { ...fakeEnv(w, tc, el), ELEVENLABS_API_KEY: EL_KEY };
    const both = await Promise.all(['a', 'b'].map((out) => tool([w.planFile, '--굽기', '--json', '--출력', out], env)));
    for (const r of both) assert.equal(r.code, 0, r.out);
    assert.equal(el.requests.length, 1);
    assert.deepEqual(both.map((r) => JSON.parse(r.out).purchase.bought).sort(), [0, 1]);
    const [line] = loadPlan(w.planFile).versions[0].lines;
    const file = path.join(env.SYNK_ELEVENLABS_CACHE, line.voice.id, line.key);
    assert.ok(readWavMono16(file + '.wav').x.length > 0);
    assert.equal(JSON.parse(fs.readFileSync(file + '.json', 'utf8')).key, line.key);
    assert.deepEqual(filesUnder(env.SYNK_ELEVENLABS_CACHE).filter((f) => /\.(part|lock|stale)$/.test(f)), []);
    assert.equal(fs.readFileSync(path.join(env.SYNK_ELEVENLABS_CACHE, '구매기록.jsonl'), 'utf8').trim().split('\n').length, 1);
  });

test('r4 GA4 · GA9: 살아 있는 pid의 묵은 잠금은 지우지 않고 기다리며, 죽은 pid의 묵은 잠금은 바로 치우고 산다',
  { skip: !hasFfmpeg && 'ffmpeg 없음', timeout: 120000 }, async (t) => {
    const tc = await mockTypecast(), el = await mockEleven();
    t.after(() => { tc.server.close(); el.server.close(); });
    const w = workspace({ voice: 'solio', dsp: false, lines: [{ id: 'one', text: '한 줄' }] });
    const env = { ...fakeEnv(w, tc, el), ELEVENLABS_API_KEY: EL_KEY };
    const [line] = loadPlan(w.planFile).versions[0].lines;
    const file = path.join(env.SYNK_ELEVENLABS_CACHE, line.voice.id, line.key);
    const lockPath = file + '.wav.lock';
    fs.mkdirSync(path.dirname(lockPath), { recursive: true });
    const old = new Date(Date.now() - 300000);
    const writeLock = (pid) => {
      const body = JSON.stringify({ token: 'someone-else', pid, at: old.getTime() });
      fs.writeFileSync(lockPath, body);
      fs.utimesSync(lockPath, old, old);
      return body;
    };

    // 살아 있는 소유자(이 시험 프로세스)의 잠금은 200초가 지나도 지우지 않는다
    const liveBody = writeLock(process.pid);
    const running = tool([w.planFile, '--굽기', '--json'], env);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal(fs.readFileSync(lockPath, 'utf8'), liveBody, '살아 있는 실행의 잠금은 그대로다');
    assert.equal(el.requests.length, 0, '잠금을 잡지 못한 동안은 사지 않는다');
    fs.rmSync(lockPath, { force: true }); // 소유자가 끝내고 풀면 그때 산다
    const first = await running;
    assert.equal(first.code, 0, first.out);
    assert.equal(el.requests.length, 1);
    assert.ok(!fs.existsSync(lockPath));

    // 죽은 pid의 묵은 잠금은 기다리지 않고 치운 뒤 산다
    for (const ext of ['.wav', '.json']) fs.rmSync(file + ext, { force: true });
    writeLock(99999999);
    const started = Date.now();
    const second = await tool([w.planFile, '--굽기', '--json'], env);
    assert.equal(second.code, 0, second.out);
    assert.equal(JSON.parse(second.out).purchase.bought, 1);
    assert.equal(el.requests.length, 2);
    assert.ok(Date.now() - started < 60000, '죽은 실행의 잠금을 190초 기다리지 않는다');
    assert.deepEqual(filesUnder(env.SYNK_ELEVENLABS_CACHE).filter((f) => /\.(part|lock|stale)$/.test(f)), []);
  });

test('r3 CA5 · CA6: 섞은 계획은 없는 캐시 폴더를 모두 알리고, ElevenLabs 실패는 줄 id를 말하며 앞서 산 줄은 남긴다', async (t) => {
  const tc = await mockTypecast(), el = await mockEleven();
  t.after(() => { tc.server.close(); el.server.close(); });
  const w = workspace({ lines: [{ id: 'm', voice: VOICE, text: '하나' }, { id: 's', voice: 'solio', text: '둘' }] });
  const env = { ...fakeEnv(w, tc, el), ELEVENLABS_API_KEY: EL_KEY };
  const preview = await tool([w.planFile], env);
  assert.ok(preview.out.includes(`없습니다: ${w.cache}`) && preview.out.includes(`없습니다: ${env.SYNK_ELEVENLABS_CACHE}`), preview.out);
  fs.writeFileSync(w.planFile, JSON.stringify({ voice: 'solio', lines: [{ id: 'ok1', text: '하나' }, { id: 'bad2', text: '둘' }] }));
  el.failAfter = 1;
  const r = await tool([w.planFile, '--굽기'], env);
  assert.equal(r.code, 1);
  assert.match(r.out, /ElevenLabs 줄 bad2: ElevenLabs 합성 실패\(HTTP 500\)/);
  assert.equal(filesUnder(env.SYNK_ELEVENLABS_CACHE).filter((f) => f.endsWith('.wav')).length, 1);
  assert.deepEqual(filesUnder(env.SYNK_ELEVENLABS_CACHE).filter((f) => /\.(part|lock)$/.test(f)), []);
});

test('r2 CA2: --일레븐키파일을 명시하면 ELEVENLABS_API_KEY가 함께 있어도 파일 키를 쓴다', () => {
  const w = workspace({ lines: [] });
  const file = path.join(w.dir, 'eleven.txt');
  fs.writeFileSync(file, '# 주석\nfile-key-123\n');
  const env = { ELEVENLABS_API_KEY: 'env-key-456', SYNK_ELEVENLABS_API: 'https://api.elevenlabs.io' };
  assert.equal(readElevenKey({ explicit: file, env }), 'file-key-123');
  assert.equal(readElevenKey({ env: { ...env, SYNK_ELEVENLABS_KEY_FILE: file } }), 'file-key-123', '환경변수로 지정한 키 파일도 먼저다');
  assert.equal(readElevenKey({ env }), 'env-key-456', '파일을 지정하지 않았을 때만 환경변수 키');
  assert.throws(() => readElevenKey({ explicit: path.join(w.dir, 'missing.txt'), env }), /키 파일이 없습니다/);
});

test('두 가짜 서버에서 여섯 목소리를 굽고 기동음과 낱말을 확인한 뒤 키 없이 캐시만으로 다시 굽는다',
  { skip: !hasFfmpeg && 'ffmpeg 없음', timeout: 300000 }, async (t) => {
    const tc = await mockTypecast(), el = await mockEleven();
    t.after(() => { tc.server.close(); el.server.close(); });
    const w = workspace({ lines: [
      { id: 'm', character: 'mongle', text: '시작해 볼까', speed: 1.1, cut: 0.45 },
      { id: 's1', role: '솔리오', text: '첫  인사' },
      { id: 's2', voice: { character: 'solio' }, text: '둘째 인사' },
      { id: 'n', 캐릭터: '노야', text: '노야 차례', speed: 1.2 },
      { id: 'y', voice: { 캐릭터: '유주' }, text: '유주 차례' },
      { id: 'b1', role: 'bito', text: '첫 인사' },
      { id: 'b2', role: '비토', text: '둘째 인사' },
      { id: 'u', role: '모루', text: '모루 차례' },
    ] });
    const env = fakeEnv(w, tc, el);
    const elKey = path.join(w.dir, 'eleven-key.txt');
    fs.writeFileSync(elKey, '# 주석\nold-key\n\n' + EL_KEY + '\n  # 끝\n');
    const lines = loadPlan(w.planFile).versions[0].lines;
    const tcLines = [lines[0], lines[4], lines[5], lines[6]], elLines = [...lines.slice(1, 4), lines[7]];
    tc.plan = 1000 + tcLines.reduce((sum, l) => sum + l.chars, 0);
    const total = lines.reduce((sum, l) => sum + l.chars, 0);
    const capped = await tool([w.planFile, '--굽기', '--최대', String(total - 1)], env);
    assert.match(capped.out, /상한/);
    assert.deepEqual([tc.subs, tc.tts, el.requests.length], [0, 0, 0]);
    const first = await tool([w.planFile, '--굽기', '--키파일', w.key, '--일레븐키파일', elKey, '--json'], env);
    assert.equal(first.code, 0, first.out);
    const { purchase } = JSON.parse(first.out);
    assert.deepEqual([purchase.bought, purchase.chars, tc.subs], [8, total, 2]);
    assert.deepEqual(tc.bodies, tcLines.map((l) => l.req));
    assert.deepEqual(el.requests, elLines.map(({ req }) => ({
      url: '/v1/text-to-speech/' + req.voice_id + '/with-timestamps?output_format=pcm_48000',
      method: 'POST', type: 'application/json',
      body: { text: req.text, language_code: req.language_code, model_id: req.model_id, voice_settings: req.voice_settings },
    })));
    const elCache = env.SYNK_ELEVENLABS_CACHE;
    const purchases = fs.readFileSync(path.join(elCache, '구매기록.jsonl'), 'utf8').trim().split('\n').map((s) => JSON.parse(s));
    assert.deepEqual(purchases.map((p) => [p.provider, p.character, p.key, p.id, p.chars]),
      elLines.map((l) => ['elevenlabs', l.character, l.key, l.id, l.chars]));
    const cached = path.join(elCache, lines[1].voice.id, lines[1].key);
    assert.deepEqual(JSON.parse(fs.readFileSync(cached + '.json', 'utf8')).words, [
      { text: '첫', start: 0.25, end: 0.35 }, { text: '인사', start: 0.55, end: 0.75 },
    ]);
    for (const l of elLines) {
      const wav = path.join(elCache, l.voice.id, l.key + '.wav');
      assert.deepEqual(fs.readFileSync(wav), Buffer.from(toneWav(l.text, 0.3, 48000).audio, 'base64'));
    }
    const profiles = ['typecast_clean', 'glass_jarvis', 'glass_jarvis', 'noya_velvet', 'typecast_clean', 'helmet_visor', 'helmet_visor', 'moru_plain'];
    for (const [i, l] of lines.entries()) {
      const output = path.join(w.dir, 'vo', l.id);
      const meta = JSON.parse(fs.readFileSync(output + '.json', 'utf8'));
      const ping = ['s1', 'b1'].includes(l.id);
      assert.deepEqual(meta.dsp, { profile: profiles[i], character: l.character, ping });
      assert.deepEqual([meta.source.provider, meta.source.character], [l.voice.provider, l.character]);
      const buf = fs.readFileSync(output + '.wav'), fmt = buf.indexOf('fmt ') + 8;
      assert.deepEqual([buf.readUInt16LE(fmt), buf.readUInt16LE(fmt + 2), buf.readUInt32LE(fmt + 4), buf.readUInt16LE(fmt + 14)], [1, 1, 48000, 16]);
      assert.deepEqual(meta.words.map((word) => word.text), l.text.split(/\s+/));
      if (ping) {
        assert.equal(onsetSeconds(readWavMono16(output + '.wav')), 0);
        assert.ok(Math.abs(meta.words[0].start - (l.id === 's1' ? 0.4 : 0.43)) <= 0.02);
      }
      if (l.id === 'm') assert.equal(meta.dur, 0.45);
      if (l.id === 'n') assert.ok(meta.dur > 0.5 && meta.dur < 0.64, String(meta.dur));
    }
    fs.unlinkSync(w.key);
    fs.unlinkSync(elKey);
    const second = await tool([w.planFile, '--굽기', '--json'], env);
    assert.equal(second.code, 0, second.out);
    assert.equal(JSON.parse(second.out).purchase.bought, 0);
    assert.deepEqual([tc.subs, tc.tts, el.requests.length], [2, 4, 4]);
    for (const secret of [KEY, EL_KEY]) {
      assert.ok(!(first.out + second.out + capped.out).includes(secret));
      for (const f of filesUnder(w.dir)) assert.ok(!fs.readFileSync(f).includes(secret), f);
    }
    assert.equal(filesUnder(w.dir).filter((f) => f.endsWith('.part')).length, 0);
  });

test('같은 원음의 기동음과 DSP를 줄마다 바꾸고 계획 전체의 DSP도 끌 수 있다',
  { skip: !hasFfmpeg && 'ffmpeg 없음', timeout: 120000 }, async (t) => {
    const tc = await mockTypecast(), el = await mockEleven();
    t.after(() => { tc.server.close(); el.server.close(); });
    const plan = { voice: '솔리오', lines: [
      { id: 'a', text: '같은 원음', 기동음: false },
      { id: 'b', text: '같은 원음', ping: true },
      { id: 'c', text: '같은 원음', dsp: false },
      { id: 'd', text: '다른 원음', character: 'noya', speed: 1.8 },
    ] };
    const w = workspace(plan);
    const env = fakeEnv(w, tc, el);
    env.SYNK_ELEVENLABS_CACHE = ''; // 부모 환경에 실제 캐시가 지정돼 있어도 시험 폴더 안의 기본 경로만 쓴다.
    const read = (id) => JSON.parse(fs.readFileSync(path.join(w.dir, 'vo', id + '.json'), 'utf8'));
    const baked = await tool([w.planFile, '--굽기'], { ...env, ELEVENLABS_API_KEY: EL_KEY });
    assert.equal(baked.code, 0, baked.out);
    assert.ok(!baked.out.includes(EL_KEY));
    assert.deepEqual([read('a').dsp.ping, read('b').dsp.ping, read('c').dsp], [false, true, undefined]);
    assert.ok(read('d').dur > 0.32 && read('d').dur < 0.46, String(read('d').dur));
    assert.ok(fs.existsSync(path.join(w.dir, 'elevenlabs-cache', '구매기록.jsonl')));
    fs.writeFileSync(w.planFile, JSON.stringify({ ...plan, dsp: false }));
    const edited = await tool([w.planFile, '--다듬기'], { ...env, SYNK_PYTHON_EXE: path.join(w.dir, 'no-python') });
    assert.equal(edited.code, 0, edited.out);
    for (const { id } of plan.lines) assert.equal(read(id).dsp, undefined);
    assert.deepEqual([tc.subs, tc.tts, el.requests.length], [0, 0, 2]);
  });

test('ElevenLabs 단독 계획은 기본 키를 보호하고 401 응답 본문을 감추며 Typecast를 부르지 않는다', async (t) => {
  const tc = await mockTypecast(), el = await mockEleven();
  t.after(() => { tc.server.close(); el.server.close(); });
  const w = workspace({ voice: 'solio', lines: [{ id: 'one', text: '한 줄' }] });
  const env = fakeEnv(w, tc, el), args = [w.planFile, '--굽기'];
  const noKey = await tool(args, env);
  assert.equal(noKey.code, 1);
  assert.match(noKey.out, /가짜 ElevenLabs 주소에서는 실제 키 파일을 읽지 않습니다/);
  const missing = await tool([...args, '--일레븐키파일', path.join(w.dir, 'missing.txt')], env);
  assert.equal(missing.code, 2);
  assert.match(missing.out, /ElevenLabs 키 파일이 없습니다/);
  assert.equal(el.requests.length, 0);
  el.status = 401;
  const denied = await tool(args, { ...env, ELEVENLABS_API_KEY: EL_KEY });
  assert.equal(denied.code, 1);
  assert.match(denied.out, /ElevenLabs가 키를 거절했습니다\(401\)/);
  assert.ok(!denied.out.includes(EL_KEY));
  assert.deepEqual([tc.subs, tc.tts, el.requests.length], [0, 0, 1]);
  assert.deepEqual(filesUnder(env.SYNK_ELEVENLABS_CACHE), []);
});

test('요청 본문·캐시 열쇠는 옛 도구(LAB 관용구 나레이션.cjs·미니게임 목소리)와 같은 셈이다', () => {
  // 옛 나레이션.cjs의 request()·hash()를 그대로 옮겨 견준다 — 이 셈이 같아야 옛 원본을 다시 사지 않는다.
  const oldRequest = (s) => ({ seed: s.seed, model: 'ssfm-v30', voice_id: 'tc_61659cc118732016a95fe7c6', text: s.text, language: s.lang === 'ko' ? 'kor' : 'eng',
    output: { audio_format: 'wav', audio_tempo: s.tempo, target_lufs: s.lufs },
    prompt: s.emotion === 'smart' ? { emotion_type: 'smart', previous_text: s.prev || '', next_text: s.next || '' } : { emotion_type: 'preset', emotion_preset: s.emotion, emotion_intensity: s.intensity } });
  const oldHash = (o) => crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 32);
  for (const s of [{ seed: 1310, text: '손이 크다!', lang: 'ko', tempo: 1.05, lufs: -17, emotion: 'happy', intensity: 0.8 },
    { seed: 1310, text: 'Nope!', lang: 'en', tempo: 1.15, lufs: -17, emotion: 'smart', prev: 'Belly button out?', next: 'Three!' }]) {
    const mine = T.request({ ...s, model: 'ssfm-v30', voiceId: 'tc_61659cc118732016a95fe7c6' }, s.text);
    assert.deepEqual(mine, oldRequest(s));
    assert.equal(T.cacheKey(mine), oldHash(oldRequest(s)));
  }
});

test('낱말 시각은 다듬은 줄 파일의 첫 소리에 맞춰 옮기고 speed만큼 줄인다', () => {
  const rate = 1000, x = new Float32Array(1000);
  for (let i = 300; i < 900; i++) x[i] = 0.5;
  assert.equal(onsetSeconds({ rate, x }), 0.3);
  const words = [{ text: '클릭', start: 0.25, end: 0.5 }, { text: '한', start: 0.55, end: 0.7 }];
  assert.deepEqual(shiftWords(words, { onset: 0.02, speed: 1 }), [{ text: '클릭', start: 0.02, end: 0.27 }, { text: '한', start: 0.32, end: 0.47 }]);
  assert.deepEqual(shiftWords(words, { onset: 0.02, speed: 1.25 }).map((w) => w.start), [0.02, 0.26]);
  assert.match(filterFor({ speed: 1.05, cut: 1.06 }, 'both'), /^atempo=1\.05,silenceremove.*areverse.*,atrim=end=1\.06,afade=t=out:st=1\.000:d=0\.06$/);
  assert.doesNotMatch(filterFor({}, 'start'), /areverse/);
  // 크기 맞춤은 무음 자르기 앞(자르기 문턱이 말소리에 견줘 옛 판과 같은 자리), 옛 원본(gain null)은 손대지 않는다
  // speed는 가속(1~2)만 계획에 들어온다(감속은 loadPlan이 막는다 — 12-02)
  assert.match(filterFor({ speed: 1.1, gain: 9 }, 'both'), /^atempo=1\.1,volume=9dB,alimiter=limit=0\.89:attack=5:release=50:level=false:latency=1,silenceremove/);
  assert.doesNotMatch(filterFor({ gain: null }, 'both'), /volume|alimiter/);
  assert.equal(clippedSamples({ x: Float32Array.from([0.2, 1, -1, 32766 / 32768, 0.99]) }), 3);
});

test('최고 음높이: 말소리 높이는 그대로, 끝에서 뒤집혀 치솟는 소리는 기준(560Hz)을 넘는다', () => {
  // 48kHz 배음 셋인 목소리 비슷한 소리 — 0.4초 동안 f0
  const voice = (parts) => {
    const rate = 48000, x = [];
    let ph = 0;
    for (const [hz, sec] of parts) for (let i = 0; i < rate * sec; i++) { ph += 2 * Math.PI * hz / rate; x.push(0.5 * Math.sin(ph) + 0.25 * Math.sin(2 * ph) + 0.12 * Math.sin(3 * ph)); }
    return { rate, x: Float32Array.from(x) };
  };
  assert.ok(Math.abs(topPitch(voice([[300, 0.4]])) - 300) <= 3);
  assert.ok(topPitch(voice([[440, 0.3]])) <= PITCH_WARN);
  assert.ok(Math.abs(topPitch(voice([[440, 0.3], [640, 0.15]])) - 640) <= 6, '끝에서 640Hz로 뛴 소리');
  assert.equal(topPitch({ rate: 48000, x: new Float32Array(48000) }), null);
});

test('Typecast에는 낮은 크기(−26)로 요청하고 줄의 lufs까지는 우리 쪽에서 키운다 — lufs만 바꾸면 다시 사지 않는다', () => {
  const w = workspace({ voice: VOICE, defaults: { lufs: -15.5 }, lines: [{ id: 'b1', text: '아니?!' }, { id: 'n1', text: 'Not always no!', lang: 'en', lufs: -17 }] });
  const [b1, n1] = loadPlan(w.planFile).versions[0].lines;
  assert.equal(REQUEST_LUFS, -26);
  assert.deepEqual([b1.req.output.target_lufs, b1.gain, n1.req.output.target_lufs, n1.gain], [-26, 10.5, -26, 9]);
  assert.equal(b1.legacyKey, T.cacheKey(T.request(b1.settings, b1.text)), '옛 열쇠 = 줄의 lufs로 요청하던 셈');
  fs.writeFileSync(w.planFile, JSON.stringify({ voice: VOICE, defaults: { lufs: -17 }, lines: [{ id: 'b1', text: '아니?!' }] }));
  assert.equal(loadPlan(w.planFile).versions[0].lines[0].key, b1.key, 'lufs가 달라도 같은 원본');
  fs.writeFileSync(w.planFile, JSON.stringify({ voice: VOICE, requestLufs: 'line', defaults: { lufs: -15.5 }, lines: [{ id: 'b1', text: '아니?!' }] }));
  const legacy = loadPlan(w.planFile).versions[0].lines[0];
  assert.deepEqual([legacy.req.output.target_lufs, legacy.gain, legacy.key, legacy.legacyKey], [-15.5, null, b1.legacyKey, null]);
  for (const bad of [-10, 'loud']) {
    fs.writeFileSync(w.planFile, JSON.stringify({ voice: VOICE, requestLufs: bad, lines: [{ id: 'b1', text: '아니?!' }] }));
    assert.match(loadPlan(w.planFile).problems.join('\n'), /requestLufs는/);
  }
});

test('가짜 Typecast로: 잘린 옛 원본만 낮은 크기로 다시 사고, 깨끗한 옛 원본은 그대로 다듬고, 잘림은 알린다', { skip: !hasFfmpeg && 'ffmpeg 없음', timeout: 120000 }, async () => {
  const m = await mockTypecast();
  m.loud = true;
  try {
    const w = workspace({ voice: { id: VOICE, name: '범수' }, defaults: { model: 'ssfm-v30', lang: 'ko', emotion: 'normal', intensity: 1, tempo: 1, seed: 1027, lufs: -15.5 }, out: 'vo',
      lines: [{ id: 'b1', text: '아니?!' }, { id: 'b2', text: '서비스예요!' }] });
    const env = { SYNK_TYPECAST_API: m.origin, SYNK_TYPECAST_CACHE: w.cache };
    // 옛 도구가 줄의 lufs(−15.5)로 산 원본: b1은 잘려 왔고 b2는 깨끗하다
    const [b1, b2] = loadPlan(w.planFile).versions[0].lines;
    T.saveCached(T.request(b1.settings, b1.text), toneWav(b1.text, 1.4), {}, env);
    T.saveCached(T.request(b2.settings, b2.text), toneWav(b2.text, 0.3), {}, env);
    const preview = await tool([w.planFile], env);
    assert.equal(preview.code, 0, preview.out);
    assert.match(preview.out, /b1 .*잘린 옛 원본\(\d+\) → 새로 삼/);
    assert.match(preview.out, /b2 .*옛 크기 원본/);
    assert.match(preview.out, /새로 살 줄 1개 4자/);
    const baked = await tool([w.planFile, '--굽기', '--키파일', w.key], env);
    assert.equal(baked.code, 0, baked.out);
    assert.deepEqual(m.bodies.map((b) => [b.text, b.output.target_lufs]), [['아니?!', -26]]);
    assert.doesNotMatch(baked.out, /잘려 왔습니다|꽉 찬 표본/);
    const j1 = JSON.parse(fs.readFileSync(path.join(w.dir, 'vo', 'b1.json'), 'utf8')), j2 = JSON.parse(fs.readFileSync(path.join(w.dir, 'vo', 'b2.json'), 'utf8'));
    const { topPitchHz, ...level } = j1.level;
    assert.deepEqual(level, { requestLufs: -26, gainDb: 10.5, limit: 0.89, clippedSource: 0, clippedOut: 0 });
    assert.ok(Math.abs(topPitchHz - 220) <= 3, '가짜 소리 220Hz ' + topPitchHz);
    assert.doesNotMatch(baked.out, /최고 음높이/);
    assert.deepEqual([j1.source.key, j2.source.key, j2.level.requestLufs, j2.level.gainDb], [b1.key, b2.legacyKey, -15.5, null]);
    // −26 원본(0.3)을 10.5 dB 키우면 1을 넘는다 → 리미터가 −1 dBFS 아래로 누른다(잘리지 않음)
    const x = readWavMono16(path.join(w.dir, 'vo', 'b1.wav')).x;
    const peak = x.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
    assert.ok(peak > 0.8 && peak <= 0.9, '리미터 천장 근처 ' + peak);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(w.dir, 'vo', 'vo.json'), 'utf8')).lines.map((l) => l.key), [b1.key, b2.legacyKey]);
    // 옛 판 그대로("requestLufs": "line") 다듬으면 잘린 원본을 쓰되 알린다
    fs.writeFileSync(w.planFile, JSON.stringify({ ...JSON.parse(fs.readFileSync(w.planFile, 'utf8')), requestLufs: 'line' }));
    const legacy = await tool([w.planFile, '--다듬기'], env);
    assert.equal(legacy.code, 0, legacy.out);
    assert.match(legacy.out, /b1: Typecast 원본이 \d+표본 잘려 왔습니다\(-15\.5 LUFS로 요청\)/);
    assert.equal(m.tts, 1);
  } finally { m.server.close(); }
});

test('옛 계획 모양(segments·variants·previous·smart)도 읽고 틀린 설정은 굽기 전에 잡는다', () => {
  const w = workspace({ voice: VOICE, segments: [{ id: 'h1', text: '한 줄', smart: true, previous: '앞', next: '뒤' }], variants: { h1e: { replaces: 'h1', text: '다른 한 줄' } } });
  const p = loadPlan(w.planFile);
  assert.deepEqual(p.problems, []);
  assert.deepEqual(p.versions[0].lines.map((l) => [l.id, l.settings.emotion, l.settings.prev, l.variant]), [['h1', 'smart', '앞', false], ['h1e', 'normal', undefined, true]]);
  // --목소리는 판·줄·배역 단위 목소리까지 모두 덮는다(다른 목소리로 사지 않게)
  const A = 'tc_aaaaaaaaaaaaaaaaaaaaaaaa', B = 'tc_bbbbbbbbbbbbbbbbbbbbbbbb';
  fs.writeFileSync(w.planFile, JSON.stringify({ voice: A, voices: { host: A }, defaults: { voice: A },
    versions: { fun: { voice: A, lines: [{ id: 'x1', text: '하나' }, { id: 'x2', text: '둘', voice: A }, { id: 'x3', text: '셋', role: 'host' }] } } }));
  const forced = loadPlan(w.planFile, { voice: B + ':B' });
  assert.deepEqual(forced.versions[0].lines.map((l) => l.req.voice_id), [B, B, B]);
  assert.deepEqual(loadPlan(w.planFile).versions[0].lines.map((l) => l.req.voice_id), [A, A, A]);
  fs.writeFileSync(w.planFile, JSON.stringify({ voice: { id: 'tc_x' }, lines: [] }));
  assert.throws(() => loadPlan(w.planFile), /목소리 id 모양/);
  fs.writeFileSync(w.planFile, JSON.stringify({ voice: VOICE, lines: [{ id: 'a', text: '가', emotion: 'smart', model: 'ssfm-v21' }, { id: 'a', text: '' }, { id: 'b/c', text: '나', tempo: 3 }] }));
  const bad = loadPlan(w.planFile).problems.join('\n');
  for (const why of [/smart 감정은 ssfm-v30만/, /같은 id가 두 번/, /읽을 글\(text\)이 비었음/, /파일 이름에 못 쓰는 글자/, /tempo는 0\.5~2/]) assert.match(bad, why);
});

// 12-02 유호님 「속도가 너무 늦어지면서 음성이 너무 이상해졌거든」 — LAB 편들이 Typecast tempo 0.75 위에 speed(atempo) 0.66을 겹쳐 0.5배속으로 찌그러졌다
test('speed 감속(1 미만)은 굽기 전에 막고 가속(1~2)만 받으며, tempo 0.8 미만은 막지 않고 미리보기에서 알린다', async () => {
  const w = workspace({ voice: VOICE, lines: [
    { id: 'm1', text: '올 한 해 감사했습니다!', speed: 0.66, tempo: 0.75 },
    { id: 'm1b', text: '감사했습니다!', speed: 0.99 },
    { id: 'f1', text: '빨리 말해요.', speed: 1.05 },
    { id: 'f2', text: '아주 빨리.', speed: 2.5 },
    { id: 'f3', text: '보통 빠르기.', speed: 1 },
  ] });
  const problems = loadPlan(w.planFile).problems;
  assert.equal(problems.filter((p) => /speed 감속/.test(p)).length, 2);
  const all = problems.join('\n');
  assert.match(all, /줄\/m1: speed 감속\(0\.66\)은 ffmpeg atempo로 음성이 찌그러집니다 — 느리게 읽을 때는 speed를 빼고 Typecast tempo\(0\.8~0\.95\)로 다시 구우세요/);
  assert.match(all, /줄\/f2: speed는 1~2\(가속만\) 2\.5/);
  assert.doesNotMatch(all, /f1|f3|tempo는/, '가속 speed와 tempo 0.75(옛 계획)는 계획 문제가 아니다');
  const cli = await tool([w.planFile], { SYNK_TYPECAST_CACHE: path.join(w.dir, 'cache') });
  assert.equal(cli.code, 1, cli.out);
  assert.match(cli.out, /계획 파일 문제:[\s\S]*m1: speed 감속/);
  // 감속을 빼고 tempo만 낮춘 계획은 지나가되, 0.8 미만은 미리보기에서 알린다(사기 전에 보이게)
  assert.equal(SLOW_TEMPO, 0.8);
  fs.writeFileSync(w.planFile, JSON.stringify({ voice: VOICE, defaults: { tempo: 1 }, lines: [{ id: 'm1', text: '올 한 해 감사했습니다!', tempo: 0.75 }, { id: 'm1b', text: '감사했습니다!', tempo: 0.85 }] }));
  assert.deepEqual(loadPlan(w.planFile).problems, []);
  const preview = await tool([w.planFile], { SYNK_TYPECAST_CACHE: path.join(w.dir, 'cache') });
  assert.equal(preview.code, 0, preview.out);
  assert.match(preview.out, /⚠ m1: Typecast tempo 0\.75는 0\.8 미만이라 지나치게 느릴 수 있습니다 — 자연스러운 0\.8~1\.0 범위를 권장합니다/);
  assert.doesNotMatch(preview.out, /m1b: Typecast tempo/);
});

test('가짜 Typecast로: tempo 0.8 미만으로 구운 줄은 다듬을 때도 알린다', { skip: !hasFfmpeg && 'ffmpeg 없음', timeout: 120000 }, async () => {
  const m = await mockTypecast();
  try {
    const w = workspace({ voice: VOICE, defaults: { tempo: 1 }, out: 'vo', lines: [{ id: 'm1', text: '올 한 해 감사했습니다!', tempo: 0.75 }, { id: 'm1b', text: '감사했습니다!', tempo: 0.85 }] });
    const baked = await tool([w.planFile, '--굽기', '--키파일', w.key, '--json'], { SYNK_TYPECAST_API: m.origin, SYNK_TYPECAST_CACHE: w.cache });
    assert.equal(baked.code, 0, baked.out);
    const warnings = JSON.parse(baked.out.trim().split('\n').pop()).warnings;
    assert.ok(warnings.some((x) => /^m1: Typecast tempo 0\.75는 0\.8 미만이라 지나치게 느릴 수 있습니다/.test(x)), warnings.join('\n'));
    assert.ok(!warnings.some((x) => /^m1b: Typecast tempo/.test(x)));
    assert.deepEqual(m.bodies.map((b) => b.output.audio_tempo), [0.75, 0.85]);
  } finally { m.server.close(); }
});

test('가짜 Typecast로: 미리보기는 부르지 않고, --굽기는 없는 줄만 한 번씩 사고, 다시 굽기는 0줄', { skip: !hasFfmpeg && 'ffmpeg 없음', timeout: 120000 }, async () => {
  const m = await mockTypecast();
  try {
    const w = workspace(PLAN);
    const env = { SYNK_TYPECAST_API: m.origin, SYNK_TYPECAST_CACHE: w.cache };
    // 1) 미리보기: 네트워크·파일 쓰기 없음
    const preview = await tool([w.planFile, '--json'], env);
    assert.equal(preview.code, 0, preview.out);
    assert.deepEqual(JSON.parse(preview.out.trim().split('\n').pop()), { lines: 3, unique: 2, cached: 0, fromLegacy: 0, newLines: 2, newChars: [...PLAN.lines[0].text].length + [...PLAN.lines[1].text].length, credits: [...PLAN.lines[0].text].length + [...PLAN.lines[1].text].length, cacheRoot: w.cache, cacheExists: false });
    assert.equal(m.tts + m.subs, 0);
    assert.equal(fs.existsSync(path.join(w.dir, 'vo')), false);
    // 2) 굽기: 같은 글·설정의 a01·a03은 한 번만 산다
    const first = await tool([w.planFile, '--굽기', '--키파일', w.key], env);
    assert.equal(first.code, 0, first.out);
    assert.equal(m.tts, 2);
    for (const id of ['a01', 'a02', 'a03']) {
      const wav = path.join(w.dir, 'vo', id + '.wav');
      const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=sample_rate,channels,codec_name', '-of', 'json', wav]).toString()).streams[0];
      assert.deepEqual([probe.codec_name, probe.sample_rate, probe.channels], ['pcm_s16le', '48000', 1]);
      const meta = JSON.parse(fs.readFileSync(path.join(w.dir, 'vo', id + '.json'), 'utf8'));
      assert.equal(meta.words.length, PLAN.lines.find((l) => l.id === id).text.split(' ').length);
      assert.ok(meta.words[0].start < 0.06, '첫 낱말은 다듬은 파일의 첫 소리(앞 무음 0.02초 남김) 근처');
    }
    const manifest = JSON.parse(fs.readFileSync(path.join(w.dir, 'vo', 'vo.json'), 'utf8'));
    assert.deepEqual(manifest.lines.map((l) => l.id), ['a01', 'a02', 'a03']);
    assert.equal(manifest.lines[1].show, 'SYNK 계정판');
    const take = JSON.parse(fs.readFileSync(path.join(w.dir, 'take', 'take.json'), 'utf8'));
    assert.deepEqual(Object.keys(take.segs), ['a01', 'a02', 'a03']);
    assert.ok(Math.abs(take.segs.a01.start - 0.3) < 0.06, '첫 말소리는 앞 무음 0.3초 뒤');
    assert.ok(take.segs.a02.start - take.segs.a01.end >= 0.5, 'breaks 앞은 더 길게 쉰다');
    assert.ok(Math.abs(take.loudness.after - -15.9) < 1, '듣기 판 크기');
    assert.ok(fs.existsSync(path.join(w.dir, '듣기', 'take.mp3')));
    const log = fs.readFileSync(path.join(w.cache, '구매기록.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    assert.deepEqual(log.map((l) => l.id), ['a01', 'a02']);
    // 3) 다시 굽기: 다 캐시에 있어 Typecast를 부르지 않는다(키도 안 읽는다)
    const again = await tool([w.planFile, '--굽기'], env);
    assert.equal(again.code, 0, again.out);
    assert.equal(m.tts, 2);
    assert.match(again.out, /살 줄 없음/);
    // 4) 한 줄만 고치면 그 줄만 산다
    const changed = { ...PLAN, lines: PLAN.lines.map((l) => l.id === 'a02' ? { ...l, text: '남은 사용량을 바로 봐요.' } : l) };
    fs.writeFileSync(w.planFile, JSON.stringify(changed));
    const third = await tool([w.planFile, '--굽기', '--키파일', w.key], env);
    assert.equal(third.code, 0, third.out);
    assert.equal(m.tts, 3);
    assert.equal(m.bodies.at(-1).text, '남은 사용량을 바로 봐요.');
    // 5) 계획에서 뺀 줄은 이 도구가 만든 파일만 지운다(남이 둔 파일은 그대로)
    fs.writeFileSync(path.join(w.dir, 'vo', 'other.wav'), 'not mine');
    fs.writeFileSync(w.planFile, JSON.stringify({ ...changed, lines: changed.lines.filter((l) => l.id !== 'a03') }));
    const fourth = await tool([w.planFile, '--다듬기'], env);
    assert.equal(fourth.code, 0, fourth.out);
    assert.equal(fs.existsSync(path.join(w.dir, 'vo', 'a03.wav')) || fs.existsSync(path.join(w.dir, 'vo', 'a03.json')), false);
    assert.equal(fs.readFileSync(path.join(w.dir, 'vo', 'other.wav'), 'utf8'), 'not mine');
    assert.equal(m.tts, 3);
    assert.match(fs.readFileSync(path.join(w.dir, 'vo.ts'), 'utf8'), /export const VO = \[[\s\S]*"a02"[\s\S]*\] as const;/);
    // 6) 캐시를 안 옮긴 새 PC처럼 빈 캐시로 다듬으면: 종료 3, 목록(vo.json)·Remotion 목록은 그대로
    const listBefore = fs.readFileSync(path.join(w.dir, 'vo', 'vo.json')), tsBefore = fs.readFileSync(path.join(w.dir, 'vo.ts'));
    const emptyCache = { ...env, SYNK_TYPECAST_CACHE: path.join(w.dir, 'empty-cache') };
    const fifth = await tool([w.planFile, '--다듬기'], emptyCache);
    assert.equal(fifth.code, 3, fifth.out);
    assert.match(fifth.out, /목록\(vo\.json\)은 그대로 둡니다/);
    assert.deepEqual(fs.readFileSync(path.join(w.dir, 'vo', 'vo.json')), listBefore);
    assert.deepEqual(fs.readFileSync(path.join(w.dir, 'vo.ts')), tsBefore);
    assert.ok(fs.existsSync(path.join(w.dir, 'vo', 'a01.wav')));
    // 키는 어떤 출력·파일에도 없다
    for (const f of filesUnder(w.dir).filter((f) => f !== w.key)) assert.equal(fs.readFileSync(f).includes(KEY), false, f);
    for (const r of [preview, first, again, third, fourth, fifth]) assert.equal(r.out.includes(KEY), false);
    assert.deepEqual([...m.keys], [KEY]);
  } finally { m.server.close(); }
});

test('앞 무음 lead 0으로 이어 붙여도 끝나고, 결과는 줄 길이만큼이다(11-02 %TEMP% 54GB 재발 막기)', { skip: !hasFfmpeg && 'ffmpeg 없음', timeout: 120000 }, async () => {
  const m = await mockTypecast();
  try {
    const w = workspace({ ...PLAN, take: { ...PLAN.take, lead: 0, mp3: undefined } });
    const r = await tool([w.planFile, '--굽기', '--키파일', w.key], { SYNK_TYPECAST_API: m.origin, SYNK_TYPECAST_CACHE: w.cache });
    assert.equal(r.code, 0, r.out);
    const take = JSON.parse(fs.readFileSync(path.join(w.dir, 'take', 'take.json'), 'utf8'));
    assert.ok(take.segs.a01.start < 0.06, '앞 무음 없이 바로 말한다');
    assert.ok(take.seconds < take.segs.a03.end + 1, `길이가 줄 끝을 넘지 않는다(${take.seconds}초)`);
    assert.ok(fs.statSync(path.join(w.dir, 'take', 'take.wav')).size < 48000 * 2 * 30, '이어 붙인 판이 30초 분량보다 작다');
  } finally { m.server.close(); }
});

test('가짜 API에서는 실제 키 파일을 읽지 않고, 401·상한 초과·캐시에 없는 다듬기는 멈추거나 알린다', { skip: !hasFfmpeg && 'ffmpeg 없음', timeout: 120000 }, async () => {
  const m = await mockTypecast();
  try {
    const w = workspace(PLAN);
    const env = { SYNK_TYPECAST_API: m.origin, SYNK_TYPECAST_CACHE: w.cache, SYNK_TYPECAST_KEY_FILE: '' };
    const noKey = await tool([w.planFile, '--굽기'], env);
    assert.equal(noKey.code, 1);
    assert.match(noKey.out, /실제 키 파일을 읽지 않습니다/);
    const capped = await tool([w.planFile, '--굽기', '--키파일', w.key, '--최대', '5'], env);
    assert.equal(capped.code, 1);
    assert.match(capped.out, /상한 5자보다 많습니다/);
    assert.equal(m.tts, 0);
    m.refuse = true;
    const refused = await tool([w.planFile, '--굽기', '--키파일', w.key], env);
    assert.equal(refused.code, 1);
    assert.match(refused.out, /키를 거절했습니다\(401\)/);
    assert.equal(filesUnder(w.cache).filter((f) => f.endsWith('.part')).length, 0);
    const missing = await tool([w.planFile, '--다듬기'], env);
    assert.equal(missing.code, 3, missing.out);
    assert.match(missing.out, /원본 없음 a01,a02,a03/);
    const noFile = await tool([w.planFile, '--굽기', '--키파일', path.join(w.dir, '없는키.txt')], env);
    assert.equal(noFile.code, 2);
    assert.match(noFile.out, /키 파일이 없습니다/);
  } finally { m.server.close(); }
});
