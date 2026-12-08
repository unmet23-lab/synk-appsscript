import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import { appSource, installMessengerModules } from './support/messenger-client.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const pub = name => readFileSync(join(here, '..', 'public', name), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function bootFixture() {
  const nodes = new Map(), listeners = new Map(), requests = [], timers = new Map();
  let now = 0, next = 0;
  const get = selector => {
    if (!nodes.has(selector)) {
      nodes.set(selector, {
        innerHTML: '', value: '', open: false, style: {},
        classList: { add() {}, remove() {}, toggle() {} },
        addEventListener() {}, querySelector: get, querySelectorAll: () => [],
        setAttribute() {}, close() {},
      });
    }
    return nodes.get(selector);
  };
  const listen = (target, type, handler) => {
    const key = target + ':' + type;
    if (!listeners.has(key)) listeners.set(key, []);
    listeners.get(key).push(handler);
  };
  const parent = { postMessage() {} };
  const window = { parent, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener: (type, handler) => listen('window', type, handler) };
  const document = { hidden: false, body: get('body'), querySelector: get, querySelectorAll: () => [], addEventListener: (type, handler) => listen('document', type, handler) };
  const context = vm.createContext({
    window, document,
    location: { pathname: '/messenger/', origin: 'http://localhost', replace() {} },
    URL, URLSearchParams, AbortController,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    setTimeout(callback, delay) { timers.set(++next, { at: now + delay, delay, callback }); return next; },
    clearTimeout: id => timers.delete(id),
    fetch(path, options) {
      return new Promise((resolve, reject) => {
        requests.push({ path, options, resolve, reject });
        options.signal?.addEventListener('abort', () => reject(options.signal.reason), { once: true });
      });
    },
  });
  installMessengerModules(context);
  const run = code => vm.runInContext(code, context);
  run(appSource);
  run("renderShell=()=>{app.innerHTML='ready';};voiceController=()=>null;clearChannelSelection=()=>{};connectEvents=()=>{};refreshChannels=async()=>{};refreshMessages=async()=>{};refreshVisibleWorkday=async()=>{};cancelWorkdayRefresh=()=>{};moduleVisible=true;");
  const respond = (index, status, data = {}) => requests[index].resolve({ ok: status >= 200 && status < 300, status, json: async () => data });
  const advance = async ms => {
    const end = now + ms;
    while (true) {
      const due = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      now = due[1].at;
      timers.delete(due[0]);
      due[1].callback();
      await settle();
    }
    now = end;
  };
  return { run, get, respond, advance };
}

test('messenger index.html renders a 0ms inline Mongle + 11-dot LED Solio boot stage with strict CSP', () => {
  const html = pub('index.html');
  assert.doesNotMatch(html, /class="spinner"/, 'legacy spinner is replaced in initial boot');
  assert.doesNotMatch(html, /\sstyle=/, 'CSP style-src self forbids inline styles');
  assert.match(html, /class="boot" role="status" aria-live="polite"/);
  assert.match(html, /class="cm-motion-stage" data-actor="duo" data-mood="happy" data-size="boot" aria-hidden="true"/);
  assert.match(html, /class="cm-char-svg" viewBox="0 0 180 108"/);
  assert.match(html, /id="cm-boot-solio-g"/);
  assert.match(html, /class="cm-s-rim-ring"/);
  assert.match(html, /<img src="assets\/synk-ko\.svg" alt="싱ㅋ">/);
  assert.match(html, /<p>우리의 대화 공간을 열고 있어요\.<\/p>/);
  assert.match(html, /<span class="cm-loading-line" aria-hidden="true"><\/span>/);
  const blinkBlock = /class="cm-s-blink">([\s\S]*?)<\/g>/.exec(html);
  assert.ok(blinkBlock, 'Solio blink group exists');
  const ledDots = blinkBlock[1].match(/fill="#FFF6E5"/g) || [];
  assert.equal(ledDots.length, 22, 'both Solio eyes use canonical 11-dot LED diamonds (11x2=22)');
});

test('messenger signal.css sizes character SVGs past the global 18px rule, fixes light-theme logo inversion, and styles night moonlight rim', () => {
  const css = pub('signal.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /\.cm-motion-stage \.cm-char-svg\{display:block;width:100%;height:auto;overflow:visible\}/);
  assert.match(css, /\.boot \.page-error\{display:flex;flex-direction:column;align-items:center;/);
  assert.doesNotMatch(css, /^\.boot img,\.auth-brand \.brand-logo,\.auth-wordmark\{filter:brightness\(0\) invert\(1\)\}/m, 'light mode must not invert dark synk-ko.svg to invisible white');
  assert.match(css, /html\[data-lobby-theme="night"\] \.boot img,html\[data-lobby-theme="night"\] \.auth-brand \.brand-logo,html\[data-lobby-theme="night"\] \.auth-wordmark\{filter:brightness\(0\) invert\(1\)\}/);
  assert.match(css, /html\[data-lobby-theme="night"\] \.cm-s-rim-ring\{stroke:rgba\(255,246,229,\.22\);stroke-opacity:1;/);
  assert.ok(css.includes('html[data-lobby-theme="night"] .cm-motion-stage[data-size="inline"] .cm-s-rim-ring{stroke:rgba(255,246,229,.52);stroke-width:2.6;filter:drop-shadow(0 0 3.5px rgba(255,246,229,.3))}'), 'small inline Solio gets a thicker, brighter moonlight rim at night');
  assert.ok(css.indexOf('.cm-motion-stage[data-size="inline"] .cm-s-rim-ring{') > css.indexOf('html[data-lobby-theme="night"] .cm-s-rim-ring{'), 'the inline rim comes after the base night rim');
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{[\s\S]*\.cm-loading-line::after\{transform:none;width:100%;opacity:\.55\}\}/);
});

test('messenger app.js replaces all spinners with unique-ID Solio/Mongle loaders and shows them during boot error and reconnect', async () => {
  assert.doesNotMatch(appSource, /<span class="spinner">/, 'all legacy spinners removed from app.js');
  const f = bootFixture();

  const firstSvg = f.run("messengerCharSvg('solio','scan','inline')");
  const secondSvg = f.run("messengerCharSvg('solio','scan','inline')");
  const id1 = /id="(cm-c\d+-)solio-g"/.exec(firstSvg)?.[1];
  const id2 = /id="(cm-c\d+-)solio-g"/.exec(secondSvg)?.[1];
  assert.ok(id1 && id2 && id1 !== id2, 'consecutive SVG instances get distinct defs IDs');
  assert.equal((firstSvg.match(/fill="#FFF6E5"/g) || []).length, 22, 'dynamic Solio keeps 11x2 LED dots');
  assert.doesNotMatch(firstSvg, /\sstyle=/);

  const loadingHtml = f.run("messengerLoadingHtml('대화를 불러오고 있어요.', { roleStatus: true })");
  assert.match(loadingHtml, /class="message-loading" role="status"/);
  assert.match(loadingHtml, /data-actor="solio" data-mood="scan" data-size="inline"/);
  assert.match(loadingHtml, /<span>대화를 불러오고 있어요\.<\/span>/);

  const first = f.run('boot()');
  f.respond(0, 503, { error: '잠시 후 다시 시도' });
  await first;
  const errHtml = f.get('#app').innerHTML;
  assert.match(errHtml, /class="page-error"/);
  assert.match(errHtml, /data-actor="mongle" data-mood="curious" data-size="stage"/);
  assert.match(errHtml, /id="retry-boot"/);
  assert.match(errHtml, /role="status"/);

  await f.advance(2000);
  const retryHtml = f.get('#app').innerHTML;
  assert.match(retryHtml, /data-actor="solio" data-mood="scan" data-size="stage"/);
  assert.match(retryHtml, /<p role="status">메신저에 다시 연결하고 있어요\.<\/p>/);
  assert.match(retryHtml, /<span class="cm-loading-line" aria-hidden="true"><\/span>/);
  assert.doesNotMatch(retryHtml, /\sstyle=/);
});

test('signal.css drops the unused spinner, and app.js puts Solio on room info loading and Mongle on empty and error screens', () => {
  const css = pub('signal.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /\.spinner\b/, 'the unused spinner rule is gone');
  assert.doesNotMatch(css, /@keyframes spin\b/, 'its keyframes are gone too');
  assert.ok(css.includes('.cm-motion-stage[data-size="compact"]{width:48px;margin:0 auto 4px}'));
  assert.ok(css.includes('.info-loading{display:flex;align-items:center;gap:8px;color:var(--ink3);font-size:13px;padding:4px 0}'));
  assert.ok(css.includes('.voice-notice.has-motion{display:flex;align-items:center;gap:8px}'));
  assert.ok(css.includes('.voice-notice.has-motion .cm-motion-stage{flex:none;margin:0}'));
  assert.ok(css.includes('.voice-loading-line{width:100%;max-width:none;height:2px;margin:2px 0}'));
  assert.doesNotMatch(appSource, /class="spinner"/);

  assert.match(appSource, /const sz = size === 'inline' \|\| size === 'compact' \|\| size === 'boot' \? size : 'stage';/);
  assert.ok(appSource.includes(`<div class="info-loading" role="status">\${messengerCharSvg('solio', 'scan', 'inline')}<span>불러오고 있어요.</span></div>`));
  assert.doesNotMatch(appSource, /<p class="info-empty">불러오고 있어요\.<\/p>/);
  const stage = "${messengerCharSvg('mongle', 'curious', 'stage')}", compact = "${messengerCharSvg('mongle', 'curious', 'compact')}";
  assert.ok(appSource.includes(`<section class="category-empty" aria-live="polite">${stage}<h2>`));
  assert.doesNotMatch(appSource, /category-empty-icon/);
  assert.ok(appSource.includes(`large-empty">${stage}<strong>\${state.fileQuery`), 'no files');
  assert.ok(appSource.includes(`<div class="large-empty">${stage}<p>\${esc(error.message)}</p><button class="button" id="retry-files">`), 'files error');
  assert.ok(appSource.includes(`large-empty">${stage}<strong>고정한 메시지가 없어요</strong>`), 'no pins');
  assert.ok(appSource.includes(`<div class="large-empty">${stage}<p>\${esc(error.message)}</p><button class="button" data-retry-pins>`), 'pins error');
  assert.doesNotMatch(appSource, /empty-tile/);
  assert.ok(appSource.includes(`<div class="drawer-empty">${compact}맞는 메시지가 없어요.`), 'search 0');
  for (const tail of ['<button class="button" id="retry-search">', '<button class="button" data-retry-thread>', '<button class="button" id="personal-retry">']) {
    assert.ok(appSource.includes(`<div class="drawer-empty">${compact}\${esc(error.message)}${tail}`), tail);
  }
  assert.ok(appSource.includes(`<div class="drawer-empty">${compact}<strong>\${tab==='notifications'?'아직 알림이 없어요'`), 'personal empty');
  assert.match(appSource, /window\.SynkVoice\.createVoice\(\{api,toast,esc,charStage:messengerCharSvg,/);

  const f = bootFixture();
  const svg = f.run("messengerCharSvg('mongle','curious','compact')");
  assert.match(svg, /data-actor="mongle" data-mood="curious" data-size="compact"/);
  assert.doesNotMatch(svg, /\sstyle=/);
});

// 통화 줄: 준비 단계에는 솔리오, 다시 연결 · 끊긴 통화에는 몽글을 붙이고, 같은 상태로 다시 그려도 줄을 덮지 않는다
class VoiceEl {
  constructor(tag, registry) { Object.assign(this, { tagName: tag, registry, dataset: {}, style: {}, attributes: {}, listeners: {}, stubs: new Map(), hidden: false, disabled: false, textContent: '', _id: '', _html: '', writes: 0, children: [] }); }
  get id() { return this._id; }
  set id(value) { this._id = value; this.registry.set(value, this); }
  get innerHTML() { return this._html; }
  set innerHTML(value) { this._html = String(value); this.writes += 1; }
  append() {} prepend() {} insertAdjacentElement() {}
  remove() { if (this._id && this.registry.get(this._id) === this) this.registry.delete(this._id); }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(type, listener) { (this.listeners[type] ||= []).push(listener); }
  removeEventListener() {}
  querySelector(selector) { if (!this.stubs.has(selector)) this.stubs.set(selector, new VoiceEl('div', new Map())); return this.stubs.get(selector); }
  contains() { return false; }
  focus() {}
}
async function voiceFixture(t, { charStage } = {}) {
  const registry = new Map(), storage = new Map(), log = [], held = [];
  const header = new VoiceEl('div', registry), mainHeader = new VoiceEl('header', registry);
  const document = { body: null, activeElement: null, fullscreenElement: null, getElementById: id => registry.get(id) || null, createElement: tag => new VoiceEl(tag, registry), querySelector: sel => (sel === '.header-actions' ? header : sel === '.main-header' ? mainHeader : null) };
  document.body = new VoiceEl('body', registry);
  const sender = function () {}; sender.prototype.createEncodedStreams = () => {};
  class FakeWorker {
    constructor() { this.handlers = new Map(); }
    addEventListener(type, fn) { this.handlers.set(type, fn); }
    removeEventListener(type) { this.handlers.delete(type); }
    postMessage(message) { if (message?.kind === 'init') setTimeout(() => this.handlers.get('message')?.({ data: { kind: 'initAck', data: { enabled: false } } }), 0); }
    terminate() {}
  }
  const globals = { document, window: { addEventListener() {} }, isSecureContext: true, Worker: FakeWorker, RTCPeerConnection: function () {}, RTCRtpSender: sender, BroadcastChannel: undefined,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key), key: index => [...storage.keys()][index] ?? null, get length() { return storage.size; } },
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }), enumerateDevices: async () => [] } } };
  const saved = {};
  for (const [key, value] of Object.entries(globals)) { saved[key] = Object.getOwnPropertyDescriptor(globalThis, key); Object.defineProperty(globalThis, key, { value, configurable: true, writable: true }); }
  const rooms = [];
  class Room {
    constructor(options) { this.handlers = new Map(); options?.encryption?.worker?.postMessage({ kind: 'init' }); this.state = 'disconnected'; this.canPlaybackAudio = true; this.localParticipant = { on() {}, permissions: {} }; rooms.push(this); }
    on(type, fn) { this.handlers.set(type, fn); return this; }
    emit(type, ...args) { this.handlers.get(type)?.(...args); }
    async setE2EEEnabled() {} async disconnect() { this.state = 'disconnected'; } removeAllListeners() {}
  }
  class ExternalE2EEKeyProvider { async setKey() {} }
  const sdk = { Room, ExternalE2EEKeyProvider, RoomEvent: { ConnectionStateChanged: 'csc', Disconnected: 'disconnected', TrackSubscribed: 'ts', TrackUnsubscribed: 'tu', AudioPlaybackStatusChanged: 'aps', EncryptionError: 'ee', MediaDevicesError: 'mde', LocalTrackUnpublished: 'ltu', ActiveSpeakersChanged: 'asc', ParticipantConnected: 'pc', ParticipantDisconnected: 'pd', TrackMuted: 'tm', TrackUnmuted: 'tun' },
    ParticipantEvent: {}, Track: { Source: {} }, DisconnectReason: {}, isBrowserSupported: () => true, isE2EESupported: () => true };
  const admission = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', channelId: 'c1', state: 'active', encryption: { required: true, status: 'awaiting_acks', epoch: 'epoch-1' } };
  const api = (path, options = {}) => {
    const key = `${options.method || 'GET'} ${path}`;
    log.push(key);
    if (key === 'GET /api/voice/preferences') return Promise.resolve({ preferences: { revision: 0, callNotifications: true, callSounds: true, doNotDisturb: false } });
    if (key === 'GET /api/voice/invitations') return Promise.resolve({ items: [] });
    if (key === 'GET /api/voice/current') return Promise.resolve({ admission });
    if (key === 'GET /api/channels/c1/voice') return Promise.resolve({ permissions: { canJoin: true }, call: null });
    if (/\/encryption\/(key|ack)$/.test(path)) return new Promise((resolve, reject) => held.push({ key, resolve, reject }));
    return Promise.resolve({ mediaState: 'connecting' });
  };
  const { createVoice } = await import('../public/voice.js');
  const voice = createVoice({ api, toast() {}, esc: value => String(value ?? ''), openModal() {}, modal: new VoiceEl('dialog', new Map()), embedded: true, parentMessage() {},
    members: () => [{ id: 'me', name: '나' }], channels: () => [{ id: 'c1', kind: 'channel', name: '프로젝트', memberIds: ['me'] }], selectedChannelId: () => 'c1', openChannel() {}, loadSdk: async () => sdk, ...(charStage ? { charStage } : {}) });
  t.after(async () => { voice.dispose(); await new Promise(done => setTimeout(done, 30)); for (const [key, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, key, d); else delete globalThis[key]; } });
  const tick = () => new Promise(done => setTimeout(done, 5));
  const until = async (check, label) => { for (let i = 0; i < 400 && !check(); i++) await tick(); assert.ok(check(), label); };
  await voice.init({ voice: { enabled: true, invitations: true, maxConcurrentParticipants: 4, maxSessionSeconds: 7200 }, user: { id: 'me' } });
  const strip = () => registry.get('voice-dock')?.querySelector('#voice-strip');
  return { voice, registry, held, rooms, strip, tick, until, click: action => registry.get('voice-dock').listeners.click.forEach(fn => fn({ target: { closest: () => ({ dataset: { voiceAction: action } }) } })) };
}

test('voice strip: recover and reconnecting show Mongle, preparing steps show Solio with a thin shimmer, and a same-state repaint never rewrites the strip', async t => {
  let made = 0;
  const calls = [];
  const charStage = (actor, mood, size) => { calls.push([actor, mood, size]); made += 1; return `<span class="cm-motion-stage" data-actor="${actor}" data-mood="${mood}" data-size="${size}" data-n="${made}" aria-hidden="true"></span>`; };
  const f = await voiceFixture(t, { charStage });

  // 끊긴 통화 카드: 몽글 갸웃 + 글은 그대로
  await f.until(() => f.strip()?.innerHTML.includes('연결 끊김'), 'recover card');
  let html = f.strip().innerHTML;
  assert.match(html, /<p class="voice-notice has-motion"><span class="cm-motion-stage" data-actor="mongle" data-mood="curious" data-size="inline"[^>]*><\/span><span>새로고침 등으로 연결이 끊긴 통화가 있어요\. 다시 연결하면 마이크를 다시 확인해요\.<\/span><\/p>/);
  assert.doesNotMatch(html, /voice-loading-line/, 'no shimmer on the recover card');
  let writes = f.strip().writes;
  f.voice.syncChannel('c1');
  await f.tick(); await f.tick();
  assert.equal(f.strip().writes, writes, 'same recover state: the strip is not rewritten');

  // 다시 연결 → 암호화 준비(securing): 솔리오 + 쉬머 바
  f.click('recover');
  await f.until(() => f.held.some(row => row.key.endsWith('/encryption/key')), 'key requested');
  await f.until(() => f.registry.get('voice-dock').dataset.phase === 'securing' && f.strip().innerHTML.includes('voice-notice'), 'securing strip');
  html = f.strip().innerHTML;
  assert.match(html, /<\/div><span class="cm-loading-line voice-loading-line" aria-hidden="true"><\/span><ul class="voice-people"/, 'the shimmer sits right under the main row');
  assert.match(html, /<p class="voice-notice has-motion" role="status"><span class="cm-motion-stage" data-actor="solio" data-mood="scan" data-size="inline"[^>]*><\/span><span>암호화 키를 받아 통화 도구를 준비하고 있어요\.<\/span><\/p>/);
  writes = f.strip().writes;
  f.voice.syncChannel('c1');
  await f.tick(); await f.tick();
  f.voice.syncChannel('c1');
  await f.tick(); await f.tick();
  assert.equal(f.strip().writes, writes, 'same securing state: cached stage keeps the html identical');

  // 키를 받고 ACK를 기다리는 동안 연결이 흔들리면(reconnecting) 몽글로 바뀐다
  f.held.shift().resolve({ epoch: 'epoch-1', key: 'key-one', challenge: 'c', proofContext: 'context-one', status: 'awaiting_acks' });
  await f.until(() => f.held.some(row => row.key.endsWith('/encryption/ack')), 'ack requested');
  f.rooms.at(-1).emit('csc', 'reconnecting');
  await f.until(() => f.registry.get('voice-dock').dataset.phase === 'reconnecting', 'reconnecting');
  await f.tick(); await f.tick();
  html = f.strip().innerHTML;
  assert.match(html, /voice-loading-line/);
  assert.match(html, /<p class="voice-notice has-motion" role="status"><span class="cm-motion-stage" data-actor="mongle" data-mood="curious" data-size="inline"[^>]*><\/span><span>연결이 잠시 끊겨 다시 연결하고 있어요\.<\/span><\/p>/);

  // 그림은 (인물:표정)마다 한 번만 만든다
  assert.deepEqual(calls, [['mongle', 'curious', 'inline'], ['solio', 'scan', 'inline']]);
});

test('voice strip without charStage keeps the old notices word for word and still shows the shimmer', async t => {
  const f = await voiceFixture(t);
  await f.until(() => f.strip()?.innerHTML.includes('연결 끊김'), 'recover card');
  let html = f.strip().innerHTML;
  assert.ok(html.includes('<p class="voice-notice">새로고침 등으로 연결이 끊긴 통화가 있어요. 다시 연결하면 마이크를 다시 확인해요.</p>'));
  assert.doesNotMatch(html, /has-motion|cm-motion-stage/);
  f.click('recover');
  await f.until(() => f.registry.get('voice-dock').dataset.phase === 'securing' && f.strip().innerHTML.includes('voice-notice'), 'securing strip');
  html = f.strip().innerHTML;
  assert.ok(html.includes('<p class="voice-notice" role="status">암호화 키를 받아 통화 도구를 준비하고 있어요.</p>'));
  assert.match(html, /voice-loading-line/);
  assert.doesNotMatch(html, /has-motion|cm-motion-stage/);
});
