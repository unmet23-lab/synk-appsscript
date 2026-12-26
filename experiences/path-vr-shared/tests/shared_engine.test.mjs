// node --test experiences/path-vr-shared/tests/shared_engine.test.mjs
// The seven workplaces share one engine: module tokens stay in step, local servers read it, and each public folder runs on its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JOB_SITES, jobSiteFiles } from '../../../tools/prepare-path-app-public.mjs';
import { SHARED_FILE, defineJobSite } from '../node/static_server.mjs';
import { moduleCalls, moduleTokens, readCode, sharedFilesOf } from '../node/read_code.mjs';
import { createVoiceMic } from '../voice_mic.mjs';
import { defineDeskShift } from '../desk_state.mjs';
import { holdSwipe } from '../cinema_stage.mjs';

const SHARED = path.resolve(import.meta.dirname, '..');
const EXPERIENCES = path.resolve(SHARED, '..');
const modules = fs.readdirSync(SHARED).filter((f) => f.endsWith('.mjs'));
const sources = [...modules.map((f) => path.join(SHARED, f)), ...Object.values(JOB_SITES).flatMap((d) => {
  const src = path.join(EXPERIENCES, d, 'src');
  return fs.readdirSync(src).map((f) => path.join(src, f));
})];

function checkSharedTokens(files, shared) {
  let count = 0;
  for (const [file, tokens] of moduleTokens(files)) {
    assert.ok(/\.m?js$/.test(file) && fs.existsSync(file) && fs.statSync(file).isFile(), file);
    if (path.dirname(file) !== shared) continue;
    assert.equal(tokens.size, 1, `${file}: ${[...tokens]}`);
    assert.match([...tokens][0], /^\?v=[A-Za-z0-9_.-]+$/, file);
    count++;
  }
  return count;
}

test('every import of a shared module exists and carries the same token everywhere', () => {
  assert.equal(checkSharedTokens(sources, SHARED), modules.length, 'no unused shared module');
});

test('relative module calls keep the full suffix and include commented imports and unknown extensions', () => {
  const source = `
    export * from './missing.msj?v=1';
    import(/* audio */ "./voice.mjs?v=2");
    import "../../path-vr-shared/start.mjs?v=1.2.3";
    export { start } from /* entry */ "./start.mjs?lang=ko&v=1.2#intro";
    import(// next
      './next.js#part');
    import './no-extension';
    // import './ignored.mjs';
    const example = "import('./ignored.mjs')";
  `;
  assert.deepEqual([...moduleCalls(source)], [
    { spec: './missing.msj', token: '?v=1' },
    { spec: './voice.mjs', token: '?v=2' },
    { spec: '../../path-vr-shared/start.mjs', token: '?v=1.2.3' },
    { spec: './start.mjs', token: '?lang=ko&v=1.2#intro' },
    { spec: './next.js', token: '#part' },
    { spec: './no-extension', token: '' }
  ]);
});

test('double-quoted re-exports and dynamic imports share a cache key across wrappers and nested modules', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'path-vr-imports-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const shared = path.join(root, 'path-vr-shared'), wrapper = path.join(root, 'job/src/voice.mjs');
  fs.mkdirSync(shared);
  fs.mkdirSync(path.dirname(wrapper), { recursive: true });
  const nested = path.join(shared, 'nested.mjs');
  fs.writeFileSync(wrapper, 'export * from "../../path-vr-shared/voice.mjs?v=A_1-b"; import("../../path-vr-shared/nested.mjs?v=123");');
  fs.writeFileSync(path.join(shared, 'voice.mjs'), 'export const voice = true;');
  fs.writeFileSync(nested, 'import(/* audio */ "./voice.mjs?v=A_1-b");');
  const files = [wrapper, ...sharedFilesOf(wrapper)];
  assert.equal(checkSharedTokens(files, shared), 2);
  for (const call of ['export * from "./voice.mjs?v=old"', 'import(/* audio */ "./voice.mjs?v=2")', "import('./voice.mjs')"]) {
    fs.writeFileSync(nested, call);
    assert.throws(() => checkSharedTokens(files, shared), /voice\.mjs/);
  }
  fs.writeFileSync(nested, "export * from './missing.msj?v=1';");
  assert.throws(() => checkSharedTokens(files, shared), /missing\.msj/);
  fs.writeFileSync(path.join(shared, 'missing.msj'), 'export {};');
  assert.throws(() => checkSharedTokens(files, shared), /missing\.msj/);
  fs.writeFileSync(nested, 'window.speechSynthesis.speak(text);');
  assert.match(readCode(wrapper), /speechSynthesis/);
});

function micFixture(options = {}) {
  const counts = { opened: 0, stopped: 0, closed: 0 };
  const platform = {
    navigator: { mediaDevices: { async getUserMedia() {
      counts.opened++;
      return { getTracks: () => [{ stop() { counts.stopped++; } }] };
    } } },
    AudioContext: class {
      audioWorklet = { async addModule() {} };
      async resume() {}
      async close() { counts.closed++; }
      createMediaStreamSource() { return { connect() {} }; }
      createAnalyser() { return { getFloatTimeDomainData() {} }; }
      createGain() { return { gain: {}, connect() {} }; }
    },
    AudioWorkletNode: class {
      port = { postMessage() {}, close() {} };
      connect(node) { return node; }
    },
    MessageChannel: class {},
    setTimeout: () => 1, clearTimeout() {}
  };
  const model = { ready: true, connectAudioPort() {}, KaldiRecognizer: class { setWords() {} on() {} remove() {} } };
  const mic = createVoiceMic({ platform, modelFactory: () => model, ...options });
  return { mic, model, platform, counts };
}

for (const action of ['cancel', 'dispose']) {
  test(action + ' prevents a queued restart from reopening the microphone', async () => {
    const { mic, counts } = micFixture();
    await mic.warmup();
    assert.equal((await mic.start()).recognizing, true);
    const stopping = mic.stop();
    const restart = mic.start();
    await mic[action]();
    await stopping;
    assert.deepEqual(await restart, { ok: false, recognizing: false, code: 'cancelled' });
    assert.deepEqual(counts, { opened: 1, stopped: 1, closed: 1 });
    assert.equal(mic.listening, false);
    if (action === 'cancel') {
      assert.ok((await mic.start()).recognizing);
      await mic.cancel();
    }
  });
}

test('dispose releases a late model without publishing ready or failed', async () => {
  const events = [];
  let finish, released = 0;
  const mic = createVoiceMic({
    modelFactory: () => new Promise((resolve) => { finish = resolve; }),
    onModel: (status) => events.push(status)
  });
  const warming = mic.warmup();
  mic.dispose();
  finish({ ready: true, dispose() { released++; } });
  assert.equal(await warming, false);
  assert.equal(released, 1);
  assert.deepEqual(events, ['loading']);
  assert.equal(mic.modelStatus, 'idle');
  assert.equal(await mic.warmup(), false);
});

test('dispose also settles a pending load event and removes its listeners', async () => {
  const listeners = new Map();
  const model = { on(event, fn) { listeners.set(event, fn); return () => listeners.delete(event); } };
  const mic = createVoiceMic({ modelFactory: () => model });
  const warming = mic.warmup();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(listeners.size, 2);
  mic.dispose();
  assert.equal(await warming, false);
  assert.equal(listeners.size, 0);
});

test('missing capture APIs and failed worklets never leave a live microphone, including silent mode', async () => {
  for (const api of ['AudioWorkletNode', 'MessageChannel', 'worklet error']) {
    const events = [];
    const { mic, platform, counts } = micFixture({ attachFailure: 'silent', onModel: (status) => events.push(status) });
    await mic.warmup();
    if (api === 'worklet error') platform.AudioWorkletNode = class { constructor() { throw Error('unavailable'); } };
    else delete platform[api];
    assert.deepEqual(await mic.start(), { ok: false, recognizing: false, code: 'model-failed' });
    assert.equal(mic.listening, false);
    assert.equal(counts.opened, api === 'worklet error' ? 1 : 0);
    assert.equal(counts.stopped, counts.opened);
    assert.equal(counts.closed, counts.opened);
    assert.deepEqual(events, ['loading', 'ready']);
  }
});

test('an unavailable recognizer after warmup closes the already open stream', async () => {
  const { mic, model, counts } = micFixture();
  await mic.warmup();
  model.ready = false;
  assert.deepEqual(await mic.start(), { ok: false, recognizing: false, code: 'model-failed' });
  assert.deepEqual(counts, { opened: 1, stopped: 1, closed: 1 });
  assert.equal(mic.listening, false);
});

test('worklet failure after model-loading closes the stream and finishes the pending recording', async () => {
  let finish;
  const final = new Promise((resolve) => { finish = resolve; });
  const { mic, platform, counts } = micFixture({ onFinal: finish });
  platform.AudioWorkletNode = class { constructor() { throw Error('unavailable'); } };
  assert.equal((await mic.start()).code, 'model-loading');
  assert.equal((await final).code, 'model-failed');
  assert.deepEqual(counts, { opened: 1, stopped: 1, closed: 1 });
  assert.equal(mic.listening, false);
});

const desk = defineDeskShift({
  steps: { doc: 'chart', list: 'orders', item: 'card' }, lead: { handover: 'handover' },
  people: { c1: { speak: 'hello' }, c2: {}, c3: {} },
  prefix: 'MD', targetOrder: 'MD-2104', wrongDigits: [], defaultKeywords: [], badges: {}
});

test('approval numbers cannot match inside a longer string of digits', () => {
  const options = { target: 'MD-2104', wrongOrders: [], keywords: [] };
  for (const text of ['21040', '12104', '121040']) {
    assert.equal(desk.matchVoiceApproval(text, options).matched, false, text);
    assert.equal(desk.matchVoiceApproval(text, { ...options, keywords: ['2104'] }).matched, false, text);
  }
  for (const text of ['2104', 'MD-2104', '2104번', '이천백사']) assert.ok(desk.matchVoiceApproval(text, options).matched, text);
});

test('numbered keywords allow spacing around a whole number without matching a longer number', () => {
  for (const [keyword, spoken, rejected] of [
    ['2번', '2 번', '12 번'],
    ['gate2', 'Gate 2', 'gate 20'],
    ['gate 21', 'gate21', 'gate 2 1'],
    ['2번 창구', '2 번 창구', '32번 창구'],
    ['A+2', 'a 2', 'a 22']
  ]) {
    const options = { keywords: [keyword], minHangul: 100 };
    assert.deepEqual(desk.matchVoiceApproval(spoken, options).hits, [keyword], spoken);
    assert.equal(desk.matchVoiceApproval(rejected, options).matched, false, rejected);
  }
});

test('repeated wrong picks pause patience from the first warning until playback ends', () => {
  let now = 0;
  const state = desk.createState({
    cases: [{ id: 'c1', clips: { warn: 'warning' }, orders: [{ no: 'MD-2105', warn: true }] }]
  }, { now: () => now });
  state.start('rush');
  state.triggerProp('phone');
  state.clipEnded('handover');
  state.clipEnded('hello');
  state.confirmChart();
  now = 12800;
  const before = state.patience();
  assert.equal(before.ratio, 12800 / 13000);
  assert.ok(state.selectOrder('2105').warn);
  now = 13100;
  assert.ok(state.selectOrder('2105').warn);
  now = 15000;
  assert.ok(state.clipEnded('warning').resumed);
  assert.deepEqual(state.patience(), before);
  now += 200;
  assert.equal(state.patience().ratio, 1);
});

test('local servers read browser modules of the engine only (digits allowed), never node/ or tests/', () => {
  const site = defineJobSite({ root: path.join(EXPERIENCES, 'path-cafe-vr') });
  for (const f of modules) {
    assert.match(f, SHARED_FILE);
    assert.equal(site.resolveRequestPath(`/path-vr-shared/${f}`).full, path.join(SHARED, f));
  }
  assert.match('i18n_hints.mjs', SHARED_FILE);
  for (const u of ['node/static_server.mjs', 'tests/shared_engine.test.mjs', '']) assert.deepEqual(site.resolveRequestPath(`/path-vr-shared/${u}`), { notFound: true }, u);
  assert.deepEqual(site.resolveRequestPath('/path-vr-shared/../path-vr/server.mjs'), { forbidden: true });
});

for (const slug of Object.keys(JOB_SITES)) {
  test(`public build of /path/${slug}/ stands alone: every module inside, one content token, no local-only file`, async () => {
    const { files, version, missing } = await jobSiteFiles(slug);
    assert.match(version, /^[0-9a-f]{12}$/);
    for (const name of files.keys()) assert.ok(!/^(?:tests|node)\/|server\.mjs$|\.md$/.test(name), name);
    for (const [name, text] of files) {
      if (!/\.m?js$/.test(name)) continue;
      for (const { spec, token } of moduleCalls(text)) {
        assert.ok(files.has(path.posix.join(path.posix.dirname(name), spec)), `${name}: ${spec}`);
        assert.equal(token, `?v=${version}`, `${name}: ${spec}`);
      }
    }
    assert.ok(files.get('index.html').includes(`src="src/app.mjs?v=${version}"`));
    assert.ok(files.get('index.html').includes(`href="style.css?v=${version}"`));
    assert.deepEqual(missing.filter((f) => !f.endsWith('.mp4')), [], 'only the films (not kept in git) may be missing');
  });
}

test('a swipe on the canvas is held so Chrome keeps the next tap, touchstart stays free, and an iPhone is left alone', () => {
  const held = (css) => {
    const real = globalThis.CSS, canvas = new EventTarget(), add = canvas.addEventListener.bind(canvas), passive = [];
    canvas.addEventListener = (type, fn, options) => { passive.push(options?.passive); add(type, fn, options); };
    globalThis.CSS = css;
    try { holdSwipe(canvas); } finally { if (real) globalThis.CSS = real; else delete globalThis.CSS; }
    const stopped = ['touchstart', 'touchmove', 'touchend'].filter((type) => !canvas.dispatchEvent(new Event(type, { cancelable: true })));
    return { stopped, passive };
  };
  assert.deepEqual(held({ supports: () => false }), { stopped: ['touchmove'], passive: [false] });
  assert.deepEqual(held({ supports: (name, value) => name === '-webkit-touch-callout' && value === 'none' }), { stopped: [], passive: [] });
});
