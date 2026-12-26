import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import * as stateModel from './state.mjs';
import * as content from './content.mjs';
import { createPathSession, GUEST_KEY, LEGACY_KEY, ACCOUNT_CACHE_PREFIX } from './account.mjs';
import { createPathDocument } from './document.mjs';
import * as accountUi from './account-ui.mjs';
import * as jobsUi from './jobs-ui.mjs';
import * as studyData from './study-data.mjs';
import * as studyMatch from './match.mjs';
import * as studyProfile from './study-profile.mjs';
import * as studyUi from './study-ui.mjs';
import * as channelData from './channel-data.mjs';
import * as channelUi from './channel-ui.mjs';
import * as pathUi from './path-ui.mjs';
import * as prepUi from './prep-ui.mjs';
import { handleServiceFeesEvent } from './service-fees-ui.mjs';
import * as docsData from './docs-data.mjs';
import * as studyAccount from './study-account.mjs';
import * as consentUi from './consent-ui.mjs';
import * as studyShape from './study-shape.mjs';
import * as translateUi from './translate-ui.mjs';
import * as translateShape from './translate-shape.mjs';
import * as docCheck from './doc-check.mjs';
import * as docCheckUi from './doc-check-ui.mjs';
import * as interviewShape from './interview-shape.mjs';
import * as freshness from './freshness.mjs';
import { createAskController } from './ask-app.mjs';
import { createSettleController } from './settle-app.mjs';
import { createCareController } from './care-app.mjs';
import { createArrivalController } from './settle-90d-ui.mjs';
import { createLadderController } from './career-ladder-app.mjs';
import * as viewUi from './view-ui.mjs';
import * as handsMod from './hands.mjs';
import * as viewData from './view-data.mjs';
import { viewText } from './view-text.mjs';
import { findEvidence } from './evidence.mjs';
import { splitProgramName } from './home-feed.mjs';
import { start as startMe } from '../play-common/me/me.mjs';

// The real app runs unchanged apart from its static ESM imports. This small DOM
// provides only element parsing, selectors, live input values and event bubbling;
// it deliberately does not emulate layout, navigation or CSS. The real account
// and jobs controllers receive synthetic storage/config fetches, never network.
const appSource = readFileSync(new URL('./app.mjs', import.meta.url), 'utf8')
  .replace(/^import [^\n]*\r?\n/gm, '');
const decode = text => String(text).replace(/&(amp|lt|gt|quot|#39);/g,
  (_, entity) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }[entity]));
const voidTags = new Set(['input', 'br', 'hr', 'img', 'meta', 'link']);

class Element {
  constructor(tag, attributes = {}, parent = null) {
    this.tagName = tag.toUpperCase();
    this.attributes = attributes;
    this.parentElement = parent;
    this.children = [];
    this.events = new Map();
    this.value = attributes.value || '';
    this.checked = Object.hasOwn(attributes, 'checked');
    this.disabled = Object.hasOwn(attributes, 'disabled');
    this.hidden = Object.hasOwn(attributes, 'hidden');
    // 마디를 견주다 깨질 때 화면 전체가 글로 풀려 node 하나가 수십 GB를 잡지 않게, 마디끼리 잇는 칸은 열거되지 않게 둔다(docs/현장노트/시험_화면확인.md)
    for (const name of ['parentElement', 'children', 'ownerDocument']) Object.defineProperty(this, name, { value: this[name], writable: true, enumerable: false, configurable: true });
  }
  get id() { return this.attributes.id || ''; }
  get dataset() {
    return Object.fromEntries(Object.entries(this.attributes).filter(([key]) => key.startsWith('data-'))
      .map(([key, value]) => [key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase()), value]));
  }
  get textContent() { return this.children.map(child => typeof child === 'string' ? child : child.textContent).join(''); }
  set textContent(value) { this.children = [String(value)]; }
  set innerHTML(html) { parseInto(this, html); }
  get innerHTML() { return this.textContent; }
  replaceWith(element) {
    const parent = this.parentElement;
    element.remove();
    element.parentElement = parent;
    parent.children.splice(parent.children.indexOf(this), 1, element);
    this.parentElement = null;
  }
  isEqualNode(other) {
    return !!other && this.tagName === other.tagName
      && Object.keys(this.attributes).length === Object.keys(other.attributes).length
      && Object.entries(this.attributes).every(([name, value]) => other.attributes[name] === value)
      && this.children.length === other.children.length
      && this.children.every((child, index) => typeof child === 'string'
        ? child === other.children[index] : child.isEqualNode(other.children[index]));
  }
  before(element) {
    const parent = this.parentElement;
    element.remove();
    element.parentElement = parent;
    parent.children.splice(parent.children.indexOf(this), 0, element);
  }
  getAttribute(name) { return this.attributes[name] ?? null; }
  hasAttribute(name) { return Object.hasOwn(this.attributes, name); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  removeAttribute(name) { delete this.attributes[name]; }
  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
  setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
  appendChild(element) { element.parentElement = this; this.children.push(element); return element; }
  contains(element) { return element === this || this.children.some(child => typeof child !== 'string' && child.contains(element)); }
  remove() {
    if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this);
    this.parentElement = null;
  }
  matches(selector) {
    if (selector.includes(',')) return selector.split(',').some(part => this.matches(part.trim()));
    const tag = selector.match(/^[a-z][\w-]*/i)?.[0];
    if (tag && this.tagName !== tag.toUpperCase()) return false;
    const id = selector.match(/#([\w-]+)/)?.[1];
    if (id && this.id !== id) return false;
    const classes = [...selector.matchAll(/\.([\w-]+)/g)].map(match => match[1]);
    if (classes.some(name => !(this.attributes.class || '').split(/\s+/).includes(name))) return false;
    for (const [, name, quoted, bare] of selector.matchAll(/\[([\w-]+)(?:=(?:"([^"]*)"|([^\]]+)))?\]/g)) {
      if (!Object.hasOwn(this.attributes, name)) return false;
      const value = quoted ?? bare;
      if (value !== undefined && this.attributes[name] !== value) return false;
    }
    return true;
  }
  closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) || null; }
  querySelectorAll(selector) {
    const result = [];
    for (const child of this.children) {
      if (typeof child === 'string') continue;
      if (child.matches(selector)) result.push(child);
      result.push(...child.querySelectorAll(selector));
    }
    return result;
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  addEventListener(type, callback) {
    if (!this.events.has(type)) this.events.set(type, []);
    this.events.get(type).push(callback);
  }
}

function parseInto(container, html) {
  container.children = [];
  const stack = [container];
  for (const token of String(html).match(/<!--[\s\S]*?-->|<[^>]*>|[^<]+/g) || []) {
    if (token.startsWith('<!--')) continue;
    if (token.startsWith('</')) { if (stack.length > 1) stack.pop(); continue; }
    const parent = stack.at(-1);
    if (!token.startsWith('<')) { parent.children.push(decode(token)); continue; }
    const tag = token.match(/^<([\w-]+)/)?.[1]?.toLowerCase();
    if (!tag) continue;
    const attributes = {};
    const tail = token.slice(tag.length + 1, token.length - 1);
    for (const [, name, double, single, unquoted] of tail.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
      attributes[name] = decode(double ?? single ?? unquoted ?? '');
    }
    const element = new Element(tag, attributes, parent);
    element.ownerDocument = parent.ownerDocument;
    parent.children.push(element);
    if (!voidTags.has(tag) && !token.endsWith('/>')) stack.push(element);
  }
  for (const textarea of container.querySelectorAll('textarea')) textarea.value = textarea.textContent;
}

function fixture() {
  let state = stateModel.updateProfile(stateModel.createInitialState('ko'), {
    onboarded: true, primaryGoal: 'job',
  }, '2026-11-09T10:00:00.000Z');
  return stateModel.upsertTask(state, {
    goal: 'job', sourceId: 'demo-job-a', body: '고객 문의를 정리해 담당자에게 전달한 경험입니다.',
  }, '2026-11-09T10:01:00.000Z');
}

async function boot(t, { came = null, translateServer = null, jobsFetcher = null, failRead = false, failWrite = false, legacy = false, raw = null, signedIn = false, downloadThrows = false, conflictSave = false, initialLocalConflict = false, publicWeb = false, seed = null, programs = null, study = false, studyState = null, studyLoadDown = null, studyGate = null, emptyAccount = false, workspace = null, clock = null, today = null, classroom = null, remoteGoal = null, vrLocalStorage = null, href = null, synk = null } = {}) {
  const initial = raw ?? JSON.stringify(legacy ? fixture() : { ...createPathDocument('ko'), state: fixture() });
  const originalKey = legacy ? LEGACY_KEY : GUEST_KEY;
  const records = new Map([[originalKey, initial]]);
  for (const [key, value] of Object.entries(seed || {})) records.set(key, value);
  const recoveryKey = ACCOUNT_CACHE_PREFIX + 'qa-account';
  const recoveryDocument = { ...createPathDocument('ko'), state: stateModel.upsertTask(fixture(), { ...fixture().tasks[0], body: '복구 선택 전 원문을 그대로 보존합니다.' }) };
  const recoveryRaw = '\n ' + JSON.stringify({ version: 1, accountId: 'qa-account', baseRevision: 1, state: recoveryDocument, pending: true }) + ' \n';
  if (initialLocalConflict) records.set(recoveryKey, recoveryRaw);
  let writes = 0;
  const storage = {
    get length() { return records.size; },
    key(index) { return [...records.keys()][index] ?? null; },
    getItem(key) { if (failRead) throw new Error('Read access denied'); return records.get(key) ?? null; },
    setItem(key, value) { if (failWrite) throw new Error('Write access denied'); writes += 1; records.set(key, String(value)); },
    removeItem(key) { records.delete(key); },
  };
  const fetcher = async input => {
    // Workspace 「사람 연결」 스위치(로그인 없는 GET status). 시험이 workspace를 주지 않으면 닫힌 것으로 답한다.
    if (String(input).startsWith('https://workspace.synk.im/')) return new Response(JSON.stringify({ open: workspace?.open === true }), { headers: { 'content-type': 'application/json' } });
    assert.equal(new URL(input, 'https://synk.im/path/app/').pathname, '/path/app/config.json', 'unconfigured preview never contacts a remote API');
    return new Response(JSON.stringify({ version: 1 }), { headers: { 'content-type': 'application/json' } });
  };
  let session, sessionOptions, jobsFeed, providerSignOuts = 0, accountOptions, owner = 'qa-account', revision = 1;
  let remote = { ...createPathDocument('ko'), state: remoteGoal ? stateModel.updateProfile(fixture(), { onboarded: true, primaryGoal: remoteGoal }, '2026-11-21T00:00:00.000Z') : fixture() };
  const requests = [];
  let statusOverride = null, useRemoteCalls = 0, confirmHook = null;
  const status = () => ({ configured: true, signedIn: true, accountId: owner, status: 'signed-in' });
  const studyRow = { revision: studyState ? 1 : 0, state: studyState ? studyShape.validateStudyDocument(studyState) : null, saves: 0, failNext: null, loadDown: studyLoadDown };
  const studyFault = (code, revision) => Object.assign(new Error(code), { code, revision });
  const studyReply = () => ({ ok: true, scope: 'synk-path', resource: 'path-study', accountId: owner, revision: studyRow.revision, updatedAt: '2026-11-22T00:00:00.000Z', state: structuredClone(studyRow.state) });
  async function studyServer(operation, values) {
    if (!study) throw studyFault('PATH_STUDY_UNAVAILABLE');
    if (operation === 'pathLoad') { if (studyGate) await studyGate; if (studyRow.loadDown) throw studyFault(studyRow.loadDown); return studyReply(); }
    const expected = values.expected_revision;
    if (operation === 'pathDelete') {
      if (studyRow.deleteGate) await studyRow.deleteGate;
      if (studyRow.deleteDown) throw studyFault(studyRow.deleteDown);
      if (studyRow.state === null && expected === studyRow.revision - 1) return studyReply();
      if (expected !== studyRow.revision) throw studyFault('REVISION_CONFLICT', studyRow.revision);
      studyRow.state = null; studyRow.revision++; return studyReply();
    }
    if (studyRow.down) throw studyFault(studyRow.down);
    if (studyRow.saveGate) await studyRow.saveGate;
    if (studyRow.failNext) { const code = studyRow.failNext; studyRow.failNext = null; throw studyFault(code); }
    const state = studyShape.validateStudyDocument(values.state);
    // 운영 서버와 같은 차례: 동의 검사가 판 검사(저장)보다 먼저다.
    // 문서가 있는 행의 동의는 같거나, 더 높은 판을 지금 판 기준(base)으로 준 것(다시 동의)만 받는다.
    const consentOk = studyRow.state === null ? state.consent.base === studyRow.revision
      : JSON.stringify(studyRow.state.consent) === JSON.stringify(state.consent) || (state.consent.v > studyRow.state.consent.v && state.consent.base === studyRow.revision);
    if (!consentOk) throw studyFault('PATH_STUDY_CONSENT_STALE', studyRow.revision);
    if (expected !== studyRow.revision) throw studyFault('REVISION_CONFLICT', studyRow.revision);
    studyRow.state = state; studyRow.revision++; studyRow.saves++; return studyReply();
  }
  const accountFactory = signedIn ? options => ({
    status,
    start: async () => { accountOptions = options; options.onStatus(status()); },
    request: async (operation, values, opts = {}) => {
      if (opts.resource === 'path-study') return studyServer(operation, values);
      requests.push({ operation, owner });
      assert.ok(['pathLoad', 'pathSave'].includes(operation));
      if (operation === 'pathSave' && conflictSave) throw Object.assign(new Error('Synthetic revision conflict'), { code: 'REVISION_CONFLICT', revision: 2 });
      if (operation === 'pathSave') { remote = structuredClone(values.state); revision++; }
      return { ok: true, scope: 'synk-path', resource: 'path-app', accountId: owner, revision,
        updatedAt: '2026-11-10T00:00:00.000Z', state: emptyAccount ? null : structuredClone(remote) };
    },
    signOut: async () => { providerSignOuts++; },
    requestTranslate: async body => { if (!translateServer) throw Object.assign(new Error('off'), { code: 'PATH_TRANSLATE_UNAVAILABLE' }); return translateServer(body, owner); },
    // 정착 동행 3조각: 시험이 classroom을 주지 않으면 엔진에 그 함수가 없는 것처럼(입구가 없어야 한다) 둔다.
    ...(classroom ? { requestClassroom: async (method, route, opts) => classroom(method, route, opts, owner) } : {}),
    requestWorkspace: async (method, path, body) => { if (!workspace?.handler) throw Object.assign(new Error('off'), { code: 'WORKSPACE_UNAVAILABLE' }); return workspace.handler(method, path, body, owner); },
    dispose() {},
  }) : undefined;
  const root = new Element('div', { id: 'app' });
  const announcer = new Element('div', { id: 'announcer' });
  // 새 겉의 층(#layer: 찾기, 메뉴, 알림)과 사진 무대(#stage)는 #app 밖에 있다.
  const layer = new Element('div', { id: 'layer' });
  const stage = new Element('div', { id: 'stage' });
  const timers = [], revoked = [], downloads = [], confirmations = [], visits = [], replaced = [], views = came ? [came.state] : [], windowEvents = {};
  let confirmation = true;
  const body = new Element('body');
  const document = {
    activeElement: null, body,
    documentElement: { lang: 'ko' },
    getElementById: id => id === 'app' ? root : id === 'announcer' ? announcer : id === 'layer' ? layer : id === 'stage' ? stage : root.querySelectorAll('[id]').find(el => el.id === id) ?? layer.querySelectorAll('[id]').find(el => el.id === id) ?? null,
    querySelector: selector => publicWeb && selector === 'meta[name="synk-path-runtime"]' ? new Element('meta', { name: 'synk-path-runtime', content: 'public-web' }) : null,
    createElement(tag) {
      const element = new Element(tag); element.ownerDocument = document;
      element.click = () => { if (downloadThrows) throw new Error('Download was blocked'); downloads.push({ href: element.href, filename: element.download }); };
      return element;
    },
  };
  root.ownerDocument = document; body.ownerDocument = document; layer.ownerDocument = document; stage.ownerDocument = document;
  class TestURL extends URL {}
  TestURL.createObjectURL = () => `blob:qa-${downloads.length}`;
  TestURL.revokeObjectURL = value => revoked.push(value);
  const context = {
    ...stateModel, ...content, ...accountUi, ...jobsUi, ...studyData, ...studyMatch, ...studyProfile, ...studyUi, ...channelData, ...channelUi, ...pathUi, ...prepUi, ...docsData, ...studyAccount, ...consentUi, normalizeStudyProfile: studyProfile.normalizeProfile,
    ...viewData, ...viewUi, ...handsMod, viewText, findEvidence, splitProgramName,
    // 기본은 예시 묶음이다. 실제 과정이 자료에 들어와도 아래 흐름 시험은 같은 묶음으로 돈다.
    PROGRAMS: programs ?? studyData.PROGRAMS.filter(program => program.example),
    renderTranslate: translateUi.renderTranslate, draftText: translateUi.draftText, trCountText: translateUi.countText, ERROR_TEXT: translateUi.ERROR_TEXT,
    splitPasted: translateShape.splitPasted, maskLines: translateShape.maskLines, validateTranslateRequest: translateShape.validateTranslateRequest,
    validateTranslateReply: translateShape.validateTranslateReply, validateCheckReply: translateShape.validateCheckReply, draftRows: translateShape.draftRows,
    TRANSLATE_CONSENT_VERSION: translateShape.TRANSLATE_CONSENT_VERSION, crypto: globalThis.crypto,
    docCheckItems: docCheck.docCheckItems, docCheckRows: docCheck.docCheckRows, validateDocCheckRequest: docCheck.validateDocCheckRequest, validateDocCheckReply: docCheck.validateDocCheckReply, DOC_CHECK_CONSENT_VERSION: docCheck.DOC_CHECK_CONSENT_VERSION,
    createAskController, createSettleController, createCareController, createArrivalController, createLadderController, handleServiceFeesEvent,
    renderDocCheck: docCheckUi.renderDocCheck, dcCanSend: docCheckUi.dcCanSend, dcMarkKey: docCheckUi.dcMarkKey, DC_ERROR_TEXT: docCheckUi.DC_ERROR_TEXT, INTERVIEW_PROGRAMS: interviewShape.INTERVIEW_PROGRAMS, freshText: freshness.freshText,
    location: href ? Object.assign(new URL(href), { assign: to => { visits.push(to); } }) : { assign: to => { visits.push(to); } },
    // href를 준 시험만 주소 해시 · history · 창 이벤트를 쓴다(딥링크 시험).
    ...(came ? { performance: { getEntriesByType: () => [{ type: came.type || 'back_forward' }] } } : {}),
    ...(href ? { history: { get state() { return views.at(-1) ?? null; }, pushState: state => { views.push(state); }, replaceState: (state, _t, url) => { if (views.length) views[views.length - 1] = state; else views.push(state); if (url === undefined) return; replaced.push(url); context.location.hash = ''; } }, addEventListener: (type, callback) => { (windowEvents[type] ||= []).push(callback); } } : {}),
    createPathSession: options => {
      sessionOptions = options;
      session = createPathSession({ ...options, storage, fetcher, lang: 'ko', ...(accountFactory ? { accountFactory } : {}),
        accountOptions: { getUrl: () => 'https://synk.im/path/app/', replaceUrl() {}, navigate() {} } });
      return { ...session, status: () => statusOverride || session.status(), useRemote: async () => { useRemoteCalls++; return session.useRemote(); } };
    },
    createJobsFeed: options => (jobsFeed = jobsUi.createJobsFeed({ ...options, fetcher: jobsFetcher ?? fetcher, getUrl: () => 'https://synk.im/path/app/' })),
    document,
    navigator: { language: 'ko' },
    sessionStorage: storage,
    ...(vrLocalStorage ? { localStorage: vrLocalStorage } : {}),
    ...(synk ? { SynkMe: synk } : {}),
    URL: TestURL, Blob,
    confirm: message => { confirmations.push(message); if (confirmHook) confirmHook(); return confirmation; },
    setTimeout: (callback, delay = 0) => { if (delay === 30) callback(); else timers.push({ callback, delay }); return timers.length; },
    clearTimeout: id => { if (timers[id - 1]) timers[id - 1].cancelled = true; },
    // clock: 앱이 읽는 Date.now를 시험이 정한다.
    ...(clock ? { Date: class extends Date { static now() { return clock(); } } } : {}),
    // today: 화면이 읽는 오늘(new Date())을 시험이 정한다.
    ...(today ? { Date: class extends Date { constructor(...a) { super(...(a.length ? a : [today])); } static now() { return Date.parse(today); } } } : {}),
  };
  vm.runInNewContext(appSource, context, { filename: 'path-app/app.mjs' });
  t.after(() => { session?.dispose(); jobsFeed?.dispose(); });
  // Let real account/config startup settle before interacting with the UI.
  for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve));
  const event = (type, target, extra = {}) => {
    for (const callback of root.events.get(type) || []) callback({ type, target, preventDefault() {}, ...extra });
  };
  const click = (action, extra = '') => {
    const button = root.querySelector(`button[data-action="${action}"]${extra}`);
    assert.ok(button, `visible action ${action}${extra} exists`);
    assert.equal(button.disabled, false);
    event('click', button);
  };
  const typeBody = body => {
    const textarea = root.querySelector('#body');
    assert.ok(textarea, 'editor is open');
    textarea.value = body;
    event('input', textarea);
  };
  // 층(#layer)의 누르기: 찾기 줄, 메뉴 줄, 되돌리기 단추를 실제로 누른다.
  const layerEvent = (type, target, extra = {}) => { for (const callback of layer.events.get(type) || []) callback({ type, target, preventDefault() {}, ...extra }); };
  const layerClick = selector => { const el = layer.querySelector(selector); assert.ok(el, `layer has ${selector}`); layerEvent('click', el); };
  return { root, announcer, click, event, typeBody, initial, session, layer, stage, layerEvent, layerClick,
    original: () => records.get(originalKey), saved: () => records.get(GUEST_KEY), writes: () => writes, record: key => records.get(key), keys: () => [...records.keys()],
    failWrites: () => { failWrite = true; }, providerSignOuts: () => providerSignOuts,
    notifyStatus: () => sessionOptions.onStatus(session.status()),
    switchOwner: id => { owner = id; remote = { ...createPathDocument('ko'), state: fixture() }; accountOptions.onStatus(status()); },
    flushTimers: (maximum = 0) => { for (const timer of timers.splice(0)) { if (timer.cancelled) continue; if (timer.delay <= maximum) timer.callback(); else timers.push(timer); } },
    revoked, downloads, confirmations, visits, document, timers, replaced, views,
    location: context.location, fireWindow: (type, extra = {}) => { for (const callback of windowEvents[type] || []) callback({ type, ...extra }); },
    setConfirmation: value => { confirmation = value; },
    setConfirmHook: callback => { confirmHook = callback; },
    setStatusOverride: value => { statusOverride = value; },
    useRemoteCalls: () => useRemoteCalls, requests, studyRow,
    recoveryRaw, storedRecoveryRaw: () => records.get(recoveryKey) };
}

const isVisible = element => element && !element.hidden && (!element.parentElement || isVisible(element.parentElement));
// 새 겉(설계 3, 4절): 깊은 화면의 입구가 앞 화면 안으로 들어갔다. 시험은 사람이 누르는 길 그대로 간다.
// 소식(channels)은 더 보기 시트에서, 준비 일정(prepare)은 내 길 판에서, 대학 자세히는 펼친 줄 안에서 연다.
function openChannels(app) { if (!app.root.querySelector('button[data-action="nav"][data-page="channels"]')) app.click('more'); app.click('nav', '[data-page="channels"]'); }
function openPrepare(app) { if (!app.root.querySelector('button[data-action="nav"][data-page="prepare"]')) app.click('nav', '[data-page="today"]'); app.click('nav', '[data-page="prepare"]'); }
function clickUnivOpen(app, id) {
  if (!app.root.querySelector(`button[data-action="univOpen"][data-id="${id}"]`)) app.click('rowOpen', `[data-id="prog:${id}"]`);
  app.click('univOpen', `[data-id="${id}"]`);
}
const progRows = app => app.root.querySelectorAll('button[data-action="rowOpen"]').filter(b => String(b.getAttribute('data-id')).startsWith('prog:'));
const navCurrent = (app, bar = 'nav.nav') => app.root.querySelector(bar).querySelectorAll('button').filter(b => b.getAttribute('aria-current') === 'page').map(b => b.getAttribute('data-page') || b.getAttribute('data-action'));

test('a failed initial storage read never permits a later profile action to overwrite the unread original', async t => {
  const app = await boot(t, { failRead: true });
  // Reading may be unavailable only at boot; this storage double allows later
  // writes, exercising the destructive path rather than a permanently denied API.
  // 새 겉(설계 2절 여덟째 자리): 잃어도 다시 고르면 되는 칸(목표, 언어)은 이 화면의 메모리에서 고른다. 읽지 못한 원본은 그대로 지킨다.
  const skip = app.root.querySelector('button[data-action="skip"]');
  assert.ok(skip); assert.equal(skip.disabled, false);
  app.event('click', skip);
  assert.equal(app.root.querySelector('.app-shell').getAttribute('data-page'), 'today', 'the choice applies in memory');
  assert.equal(app.original(), app.initial, 'the original draft survives until the user explicitly resets unreadable data');
  assert.equal(app.writes(), 0);
});

test('failed guest tombstone write preserves the in-memory draft and does not announce successful clearing', async t => {
  const app = await boot(t, { failWrite: true });
  app.click('nav', '[data-page="profile"]');
  app.click('clear');
  assert.equal(app.saved(), app.initial, 'the verified-empty-document clear cannot replace the original on storage failure');
  assert.doesNotMatch(app.announcer.textContent, /지웠어요|Cleared\./);
  openPrepare(app);
  app.click('openTask');
  assert.equal(app.root.querySelector('#body').value, fixture().tasks[0].body, 'a failed deletion must not empty the current working copy');

  const unreadable = await boot(t, { raw: '{"unfinished":', failWrite: true });
  unreadable.click('reset');
  assert.equal(unreadable.saved(), unreadable.initial);
  assert.doesNotMatch(unreadable.announcer.textContent, /지웠어요|Cleared\./);
  const skip = unreadable.root.querySelector('button[data-action="skip"]');
  assert.equal(skip.disabled, false, 'choices stay available in memory'); unreadable.event('click', skip);
  assert.equal(unreadable.saved(), unreadable.initial);
  assert.equal(unreadable.writes(), 0, 'a failed reset must keep the unread original write-blocked');
});

test('editing an unconfirmed draft invalidates a previously ticked review acknowledgment', async t => {
  const app = await boot(t);
  app.click('openTask');
  const acknowledgment = app.root.querySelector('#ack');
  acknowledgment.checked = true;
  app.typeBody('확인 체크 이후에 내용과 날짜를 바꾼 문장입니다.');
  assert.equal(app.root.querySelector('#ack').checked, false, 'the changed version has not been reviewed');
  assert.equal(JSON.parse(app.saved()).state.tasks[0].confirmedAt, null);
});

test('editing a prepared statement removes its previous completion message and stale result summary', async t => {
  const app = await boot(t);
  app.click('openTask');
  app.root.querySelector('#ack').checked = true;
  app.click('confirm');
  const previousSummary = fixture().tasks[0].body;
  assert.ok(app.root.querySelectorAll('.result-body').some(node => node.textContent === previousSummary));
  const completion = app.root.querySelector('#flash');
  assert.ok(isVisible(completion), 'the completed version has a visible success message');
  assert.match(completion.textContent, /준비 완료로 표시했어요/);
  const completionMessage = completion.textContent.trim();
  app.typeBody('완료 후 정정한 새로운 원문입니다.');
  assert.equal(JSON.parse(app.saved()).state.tasks[0].confirmedAt, null);
  assert.equal(app.root.querySelectorAll('.result-body').some(node => isVisible(node) && node.textContent === previousSummary), false,
    'a previous result must not remain presented beside the current unconfirmed version');
  const visibleMessages = app.root.querySelectorAll('.notice[role="status"]')
    .filter(isVisible).map(node => node.textContent.trim());
  assert.equal(visibleMessages.includes(completionMessage), false,
    'the old completion notice must be withdrawn after editing');
});

test('legacy tab drafts migrate through the real session controller while the original remains untouched', async t => {
  const app = await boot(t, { legacy: true });
  assert.equal(app.original(), app.initial);
  assert.equal(JSON.parse(app.saved()).state.tasks[0].body, fixture().tasks[0].body);
  app.click('openTask'); app.typeBody('계정 계약으로 옮긴 뒤 고친 초안입니다.');
  assert.equal(JSON.parse(app.saved()).state.tasks[0].body, '계정 계약으로 옮긴 뒤 고친 초안입니다.');
  assert.equal(app.original(), app.initial, 'legacy source bytes remain recoverable after migration and editing');
});

test('a refused logout keeps the account draft visible and does not announce that the user signed out', async t => {
  const app = await boot(t, { signedIn: true });
  assert.equal(app.session.status().accountId, 'qa-account');
  openPrepare(app);
  app.click('openTask');
  app.failWrites();
  app.typeBody('저장 공간 오류로 아직 이 화면에만 남아 있는 수정입니다.');
  assert.equal(app.session.status().pending, true, JSON.stringify(app.session.status()));
  app.click('nav', '[data-page="profile"]');
  app.click('accountSignOut');
  for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.providerSignOuts(), 0);
  assert.equal(app.session.status().signedIn, true);
  assert.equal(app.session.status().error.code, 'UNSAVED_ACCOUNT_DRAFT');
  assert.doesNotMatch(app.root.textContent, /로그아웃했습니다\.|Signed out\./);
  assert.doesNotMatch(app.announcer.textContent, /로그아웃했습니다\.|Signed out\./);
  assert.equal(app.session.document().state.tasks[0].body, '저장 공간 오류로 아직 이 화면에만 남아 있는 수정입니다.');
});

test('autosave notifications keep the composing textarea and flush the final Korean draft after compositionend', async t => {
  const app = await boot(t, { signedIn: true });
  app.click('openTask');
  const textarea = app.root.querySelector('#body'); textarea.focus();
  textarea.setSelectionRange(1, 1);
  app.event('compositionstart', textarea);
  textarea.value = 'ㅎ'; app.event('input', textarea, { isComposing: true });
  await app.session.retry();
  app.notifyStatus(); app.notifyStatus();
  assert.equal(app.root.querySelector('#body'), textarea, 'saving/synced and repeated status changes must preserve the composing DOM node');
  app.event('compositionend', textarea);
  assert.equal(app.root.querySelector('#body'), textarea, 'the final browser input event still needs the original node');
  textarea.value = '한글 조합을 끝낸 문장';
  app.event('input', textarea, { isComposing: false });
  app.flushTimers();
  assert.notEqual(app.root.querySelector('#body'), textarea, 'the queued latest-state render must eventually run');
  assert.equal(app.root.querySelector('#body').value, '한글 조합을 끝낸 문장');
  assert.equal(app.session.document().state.tasks[0].body, '한글 조합을 끝낸 문장');
  await app.session.retry();
  assert.equal(app.session.status().syncStatus, 'synced');
  assert.equal(app.root.querySelector('#body').value, '한글 조합을 끝낸 문장');
});

test('an account change during composition hides old text immediately and ignores detached input/end events', async t => {
  const app = await boot(t, { signedIn: true });
  app.click('openTask');
  const textarea = app.root.querySelector('#body'); textarea.focus();
  app.event('compositionstart', textarea);
  textarea.value = '이전 계정의 비공개 조합'; app.event('input', textarea, { isComposing: true });
  app.switchOwner('next-account');
  assert.equal(app.root.contains(textarea), false, 'owner reset cannot wait for compositionend');
  for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve));
  textarea.value = '다른 계정에 섞이면 안 되는 글';
  app.event('input', textarea, { isComposing: false });
  app.event('compositionend', textarea);
  app.flushTimers();
  assert.equal(app.session.status().accountId, 'next-account');
  assert.equal(app.session.document().state.tasks[0].body, fixture().tasks[0].body);
  assert.doesNotMatch(app.root.textContent, /다른 계정에 섞이면|이전 계정의 비공개/);
});

test('a failed download leaves an unpersisted account draft protected from logout', async t => {
  const app = await boot(t, { signedIn: true, downloadThrows: true });
  app.click('openTask'); app.failWrites(); app.typeBody('다운로드 실패 뒤에도 보존할 유일한 원문');
  app.click('nav', '[data-page="profile"]');
  app.click('accountExport');
  await new Promise(resolve => setImmediate(resolve));
  app.click('accountSignOut');
  for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.providerSignOuts(), 0);
  assert.equal(app.session.document().state.tasks[0].body, '다운로드 실패 뒤에도 보존할 유일한 원문');
  assert.equal(app.document.body.children.length, 0, 'failed clicks must not leak download anchors');
  assert.equal(app.root.querySelector('[data-action="accountConfirmBackup"]'), null, 'a failed attempt must not offer the backup acknowledgement');
  assert.equal(app.revoked.length, 0, 'blob URL cleanup must be delayed');
  app.flushTimers(60000);
  assert.equal(app.revoked.length, 1);
});

test('requesting a download does not acknowledge a backup; only the later explicit button unlocks unsafe logout', async t => {
  const app = await boot(t, { signedIn: true });
  app.click('openTask'); app.failWrites(); app.typeBody('아직 저장을 확인하지 않은 백업 원문');
  app.click('nav', '[data-page="profile"]'); app.click('accountExport');
  assert.equal(app.downloads.length, 1);
  assert.equal(app.session.status().backupConfirmed, false, 'a click cannot prove browser download completion or cancellation');
  assert.match(app.root.textContent, /다운로드 완료 여부를 확인할 수 없/);
  assert.doesNotMatch(app.root.textContent, /백업 파일로 내려받았습니다|was downloaded as a backup/);
  app.click('accountSignOut');
  for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.providerSignOuts(), 0);
  app.click('accountConfirmBackup');
  assert.equal(app.session.status().backupConfirmed, true);
  app.click('accountSignOut');
  for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.providerSignOuts(), 1);
});

test('cancelling the explicit backup-and-load confirmation preserves local conflict data; accepting later loads the account version', async t => {
  const app = await boot(t, { signedIn: true, conflictSave: true });
  app.click('openTask'); app.typeBody('원격 자료를 고르기 전에 보존할 로컬 초안');
  await app.session.retry();
  assert.equal(app.session.status().syncStatus, 'conflict');
  app.click('nav', '[data-page="profile"]'); app.click('accountUseRemote');
  assert.equal(app.session.document().state.tasks[0].body, '원격 자료를 고르기 전에 보존할 로컬 초안');
  app.setConfirmation(false); app.click('accountConfirmBackup');
  assert.equal(app.session.status().backupConfirmed, false);
  assert.equal(app.session.document().state.tasks[0].body, '원격 자료를 고르기 전에 보존할 로컬 초안');
  app.setConfirmation(true); app.click('accountConfirmBackup');
  for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.session.document().state.tasks[0].body, fixture().tasks[0].body);
  assert.match(app.root.textContent, /계정에 저장된 경로를 불러왔습니다/);
});

test('guest storage failure keeps a single top-level tab-save notice and does not claim account sync failed', async t => {
  const app = await boot(t);
  app.click('openTask'); app.failWrites(); app.typeBody('탭 보관 실패 후 유지할 초안');
  app.click('nav', '[data-page="profile"]');
  const note = app.root.querySelector('#store-note');
  assert.ok(isVisible(note)); assert.match(note.textContent, /이 탭/);
  assert.doesNotMatch(app.root.textContent, /동기화에 실패했습니다/);
  assert.equal(app.root.querySelectorAll('#store-note').length, 1);
  assert.ok(note.querySelector('[data-action="accountRetry"]'));
});

test('initial recovery conflict cancellation preserves raw data, while explicit remote choice reads without a download or write', async t => {
  const app = await boot(t, { signedIn: true, initialLocalConflict: true });
  assert.equal(app.session.status().loaded, false);
  assert.equal(app.session.status().syncStatus, 'local-conflict');
  app.setConfirmation(false); app.click('accountUseRemote');
  assert.equal(app.useRemoteCalls(), 0); assert.equal(app.session.status().loaded, false);
  assert.equal(app.storedRecoveryRaw(), app.recoveryRaw); assert.equal(app.downloads.length, 0);
  app.setConfirmation(true); app.click('accountUseRemote');
  for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.useRemoteCalls(), 1); assert.equal(app.session.status().loaded, true);
  assert.equal(app.session.document().state.tasks[0].body, fixture().tasks[0].body);
  assert.equal(app.storedRecoveryRaw(), app.recoveryRaw);
  assert.deepEqual(app.requests.map(row => row.operation), ['pathLoad', 'pathLoad']);
  assert.equal(app.downloads.length, 0);
  assert.match(app.root.textContent, /로컬 복구 자료/);
});

test('the initial recovery exception is rejected if a new loaded document appears during confirmation', async t => {
  const app = await boot(t, { signedIn: true, initialLocalConflict: true });
  // The controller status double models a completed load while the native
  // confirmation is open; the action must revalidate instead of bypassing backup.
  app.setConfirmHook(() => app.setStatusOverride({ ...app.session.status(), loaded: true }));
  app.click('accountUseRemote');
  assert.equal(app.useRemoteCalls(), 0);
  assert.equal(app.storedRecoveryRaw(), app.recoveryRaw);
  assert.match(app.root.textContent, /계정 상태/);
});

test('A to B to A while confirming initial recovery cannot reuse the earlier view consent', async t => {
  const app = await boot(t, { signedIn: true, initialLocalConflict: true });
  app.setConfirmHook(() => {
    app.switchOwner('other-account'); app.switchOwner('qa-account');
    // Even if the new A session is already back at the identical recovery
    // status, the old view's consent is stale; equal owner strings are insufficient.
    app.setStatusOverride({ ...app.session.status(), signedIn: true, mode: 'account', accountId: 'qa-account', loaded: false, syncStatus: 'local-conflict' });
  });
  app.click('accountUseRemote');
  assert.equal(app.useRemoteCalls(), 0);
  assert.equal(app.storedRecoveryRaw(), app.recoveryRaw);
  assert.match(app.root.textContent, /계정 상태/);
});

// ── 1단계: 내 조건 · 대학 ──
const STUDY_KEY = studyProfile.STUDY_KEY;
const studySeed = (owner, fields = { topik: 4, gradePct: 88 }) => ({ [STUDY_KEY]: JSON.stringify({ ...studyProfile.createProfile(), ...fields, ...(owner ? { owner } : {}) }) });
const pageText = app => app.root.textContent.replace(/\s+/g, ' ');
const studyGoalDocument = () => JSON.stringify({ ...createPathDocument('ko'), state: stateModel.updateProfile(stateModel.createInitialState('ko'), { onboarded: true, primaryGoal: 'study' }, '2026-11-21T00:00:00.000Z') });
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)); };
const until = async (check, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if (check()) return true; await new Promise(resolve => setTimeout(resolve, 10)); } return check(); };

test('대학 탭: 목록에서 자세히, 내 조건에서 넣은 값이 결과와 탭 저장에만 닿고 계정 문서는 그대로다', async t => {
  const app = await boot(t);
  const before = app.saved();
  // 새 겉: 넓은 화면 메뉴 일곱, 휴대폰 아래 탭은 넷과 더 보기.
  assert.equal(app.root.querySelector('nav.nav').querySelectorAll('button').length, 7);
  assert.equal(app.root.querySelector('nav.tabbar').querySelectorAll('button').length, 5);
  assert.doesNotMatch(pageText(app), /undefined/);
  app.click('nav', '[data-page="univ"]');
  assert.match(app.root.querySelector('h1').textContent, /대학과 과정/);
  assert.deepEqual(navCurrent(app), ['univ']);
  assert.equal(progRows(app).length, 3, '과정 줄 셋. 자세히는 줄을 펼친 안에 있다');
  assert.ok(app.root.querySelector('.cond-say'), '내 급수 한 문장과 바꾸기');
  assert.equal(app.root.querySelectorAll('img').every(img => img.getAttribute('width') && img.getAttribute('height')), true);
  assert.equal(app.root.querySelector('img.jb-jelly'), null, '시안 A: 숫자 판의 젤리 비행기 스티커를 걷어 냈다');

  app.click('nav', '[data-page="cond"]');
  assert.match(app.root.querySelector('h1').textContent, /내 조건/);
  assert.deepEqual(navCurrent(app), ['univ'], '내 조건은 대학 메뉴 아래 화면이다');
  app.click('studySet', '[data-key="topik"][data-id="3"]');
  assert.equal(app.document.activeElement.getAttribute('data-id'), '3', '누른 단추로 초점이 돌아온다');
  assert.equal(app.root.querySelector('button[data-action="studySet"][data-key="topik"][data-id="3"]').getAttribute('aria-pressed'), 'true');
  assert.match(app.announcer.textContent, /성적과 한국어를 넣으면 맞는 과정을 세어 줘요/, '화면 읽기 안내도 화면과 같은 말을 쓴다');

  const grade = app.root.querySelector('#sx-grade');
  grade.focus(); grade.value = '80'; app.event('input', grade);
  assert.equal(app.root.querySelector('#sx-grade'), grade, '치는 동안 숫자 칸은 다시 그리지 않는다');
  assert.match(app.root.querySelector('#sx-cond-result').textContent, /2\s*개의 예시 과정이 지금 조건에 맞아요/);
  assert.deepEqual((({ topik, gradePct, owner }) => ({ topik, gradePct, owner }))(JSON.parse(app.record(STUDY_KEY))), { topik: 3, gradePct: 80, owner: 'guest' });

  grade.value = '850'; app.event('input', grade);
  assert.equal(grade.getAttribute('aria-invalid'), 'true');
  assert.match(app.root.querySelector('#sx-grade-hint').textContent, /0부터 100까지/);
  assert.equal(JSON.parse(app.record(STUDY_KEY)).gradePct, 80, '읽을 수 없는 값은 조건을 바꾸지 않는다');
  grade.value = ''; app.event('input', grade);
  assert.equal(grade.getAttribute('aria-invalid'), null);
  assert.equal(JSON.parse(app.record(STUDY_KEY)).gradePct, null);
  assert.match(app.root.querySelector('#sx-cond-result').textContent, /성적과 한국어를 넣으면 맞는 과정을 세어 줘요\.\s*둘 중 하나라도 비어 있으면 세지 않아요/);

  const funds = app.root.querySelector('#sx-funds');
  funds.value = '1,600'; app.event('input', funds);
  assert.equal(JSON.parse(app.record(STUDY_KEY)).fundsWon, 16000000);
  assert.equal(app.saved(), before, '계정 · 손님 문서는 한 글자도 바뀌지 않는다');

  app.click('nav', '[data-page="univ"]');
  app.click('rowOpen', '[data-id="prog:example-a-ug"]');
  app.click('studyCompare', '[data-id="example-a-ug"]');
  app.click('rowOpen', '[data-id="prog:example-b-lang"]');
  app.click('studyCompare', '[data-id="example-b-lang"]');
  app.click('nav', '[data-page="univCompare"]');
  assert.match(app.root.querySelector('h1').textContent, /나란히 보기/);
  assert.equal(app.root.querySelector('table').getAttribute('data-cols'), '2');
  clickUnivOpen(app, 'example-a-ug');
  assert.match(app.root.querySelector('h1').textContent, /예시대학 A/);
  assert.match(pageText(app), /법무부 2026-10-07 보도자료/);

  app.click('nav', '[data-page="cond"]');
  app.click('studyClear');
  const cleared = JSON.parse(app.record(STUDY_KEY));
  assert.deepEqual([cleared.topik, cleared.fundsWon, cleared.compare], [null, null, ['example-a-ug', 'example-b-lang']], '조건만 지우고 비교에 담은 과정은 남긴다');
  assert.match(app.announcer.textContent, /조건을 모두 지웠어요/);
  app.click('nav', '[data-page="univ"]');
  app.click('studyCompare', '[data-id="example-b-lang"]');
  assert.match(app.announcer.textContent, /비교에서 뺐어요. 지금 1곳을 담았어요/);
  app.click('nav', '[data-page="profile"]');
  assert.match(pageText(app), /「내 조건」\(한국어, 성적, 준비한 돈\)과 「다가오는 날」은 계정에 저장되지 않고/);
  app.click('clear');
  assert.equal(app.record(STUDY_KEY), undefined, '이 탭의 자료를 지우면 내 조건도 지운다');
});

test('오늘 화면의 입구는 유학 준비 카드에만 있고, 공개판에는 예시 과정과 대학 탭을 싣지 않는다', async t => {
  // 새 겉: 유학 준비 1걸음 판의 「내 조건 모두 넣기」가 옛 유학 준비 카드의 입구다.
  const study = await boot(t, { raw: studyGoalDocument() });
  const entry = study.root.querySelector('#pane').querySelector('button[data-page="cond"]');
  assert.ok(entry); assert.match(entry.textContent, /내 조건 모두 넣기/);
  const job = await boot(t);
  assert.equal(job.root.querySelector('#pane').querySelector('button[data-page="cond"]'), null);
  const live = await boot(t, { raw: studyGoalDocument(), publicWeb: true });
  assert.equal(live.root.querySelector('nav.nav').querySelectorAll('button').length, 5, '대학과 서류 메뉴는 없어도 나머지는 있다');
  assert.equal(live.root.querySelector('button[data-page="univ"]'), null);
  assert.equal(live.root.querySelector('button[data-page="cond"]'), null);
  assert.doesNotMatch(pageText(live), /예시대학 [ABC]|내 조건|대학 탭/);
});

test('내 조건의 주인: 같은 계정이면 새로 고침 뒤에도 남고, 다른 계정이나 손님으로 돌아가면 지운다', async t => {
  const same = await boot(t, { signedIn: true, seed: studySeed('qa-account') });
  assert.equal(JSON.parse(same.record(STUDY_KEY)).gradePct, 88, '로그인한 학생이 새로 고쳐도 조건이 남는다');
  same.click('nav', '[data-page="univ"]'); same.click('nav', '[data-page="cond"]');
  assert.equal(same.root.querySelector('#sx-grade').value, '88');
  same.switchOwner('other-account');
  await settle();
  assert.equal(same.record(STUDY_KEY), undefined, '계정이 바뀌면 앞 사람의 조건을 지운다');

  const other = await boot(t, { signedIn: true, seed: studySeed('someone-else') });
  assert.equal(other.record(STUDY_KEY), undefined, '다른 계정의 조건은 보이지 않고 지워진다');
  other.click('nav', '[data-page="univ"]'); other.click('nav', '[data-page="cond"]');
  assert.equal(other.root.querySelector('#sx-grade').value, '');

  const inherit = await boot(t, { signedIn: true, seed: studySeed('guest') });
  assert.equal(JSON.parse(inherit.record(STUDY_KEY)).owner, 'qa-account', '손님이 넣은 조건은 로그인한 계정이 이어받는다');
  assert.equal(JSON.parse(inherit.record(STUDY_KEY)).topik, 4);

  const expired = await boot(t, { seed: studySeed('qa-account') });
  assert.equal(expired.record(STUDY_KEY), undefined, '세션이 끝나 손님으로 돌아오면 앞 계정의 조건을 지운다');
});

test('편집이 막힌 계정에서도 내 조건은 쓸 수 있고, 저장이 막히면 저장됐다고 하지 않는다', async t => {
  const locked = await boot(t, { signedIn: true });
  locked.setStatusOverride({ ...locked.session.status(), canEdit: false });
  locked.notifyStatus();
  locked.click('nav', '[data-page="univ"]'); locked.click('nav', '[data-page="cond"]');
  locked.click('studySet', '[data-key="education"][data-id="graduated"]');
  assert.equal(JSON.parse(locked.record(STUDY_KEY)).education, 'graduated');

  const blocked = await boot(t);
  blocked.failWrites();
  blocked.click('nav', '[data-page="univ"]'); blocked.click('nav', '[data-page="cond"]');
  assert.match(blocked.root.querySelector('.sx-store').textContent, /이 탭에만 저장돼요/);
  const grade = blocked.root.querySelector('#sx-grade');
  grade.value = '75'; blocked.event('input', grade);
  assert.equal(blocked.record(STUDY_KEY), undefined);
  assert.match(blocked.root.querySelector('.sx-store').textContent, /저장할 수 없어서 지금 화면에서만 기억해요/);
  assert.equal(blocked.root.querySelector('#sx-grade').value, '75', '화면 안에서는 넣은 값을 기억한다');
});

/** 한 브라우저. 앱을 열 때마다 새 창이고, 함께 쓰는 상자는 이 기기에 남는다. */
function device(lang = 'ko-KR') {
  const cells = new Map(), local = { get length() { return cells.size; }, key: i => [...cells.keys()][i] ?? null, getItem: k => cells.get(k) ?? null, setItem: (k, v) => { cells.set(k, String(v)); }, removeItem: k => { cells.delete(k); } };
  return { cells, me: app => startMe(app, { localStorage: local, navigator: { languages: [lang] } }) };
}
const openShared = async (t, me, options = {}) => { const app = await boot(t, { synk: { start: me }, ...options }); if (!options.signedIn) app.setStatusOverride({ ...app.session.status(), configured: true, error: null }); return app; };
const again = (t, me, app) => { const seed = Object.fromEntries(app.keys().map(k => [k, app.record(k)])); return openShared(t, me, { raw: seed[GUEST_KEY], seed }); };
const toCond = app => { app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]'); };
const levelBtn = v => `[data-key="topik"][data-id="${v}"]`, chosenLevel = app => [0, 1, 2, 3, 4, 5, 6].filter(v => app.root.querySelector(`[data-action="studySet"]${levelBtn(v)}`)?.getAttribute('aria-pressed') === 'true').join();

test('이 탭에 다른 말로 남은 문서가 있어도, 방금 다른 앱에서 고르신 말로 열리고 단추가 모두 눌린다', async t => {
  const { me } = device(); me('level').pick('lang', 'en');
  const app = await openShared(t, me); assert.equal(JSON.parse(app.initial).state.lang, 'ko'); assert.match(app.root.querySelector('nav.nav').textContent, /Schools/);
  app.click('nav', '[data-page="univ"]'); assert.equal(app.root.querySelector('.app-shell').getAttribute('data-page'), 'univ');
});

test('지우신 조건과 입국일은 어디서도 되살아나지 않고, 다른 앱에서 정하신 날은 완료 표시로 지워지지 않는다', async t => {
  const { cells, me } = device(), cost = me('cost'); cost.share(true);
  const app = await openShared(t, me); toCond(app); app.click('studySet', levelBtn(4));
  const funds = app.root.querySelector('#sx-funds'); funds.value = '900'; app.event('input', funds); app.event('change', funds);
  const fund = () => Object.entries(JSON.parse(cells.get('synk.me.v1')).rows).find(([k]) => k.startsWith('fund|path|'))?.[1].said.v; assert.deepEqual([cost.seat('한국어 급수').value, fund()], [4, 9000000]);
  funds.value = '20001'; app.event('input', funds); app.event('change', funds); assert.equal(fund(), 9000000, '읽지 못한 금액은 알리지 않는다');
  app.click('studyClear'); assert.deepEqual([cost.seat('한국어 급수'), fund()], [null, null]);
  const back = await again(t, me, app); toCond(back); assert.deepEqual([chosenLevel(back), back.root.querySelector('#sx-funds').value], ['', '']);

  const day = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10), travel = me('travel'); travel.pick('trip', day);
  const arrive = await openShared(t, me, { raw: JSON.stringify({ ...createPathDocument('ko'), state: stateModel.updateProfile(fixture(), { onboarded: true, primaryGoal: 'student' }) }) });
  const offered = () => { arrive.click('nav', '[data-page="today"]'); return arrive.root.querySelector('[data-action="arrivalKnown"]')?.getAttribute('data-value') ?? null; };
  assert.equal(offered(), day); arrive.click('arrivalOpen'); arrive.click('arrivalToggle'); assert.equal(offered(), day);
  arrive.click('arrivalKnown'); arrive.click('arrivalOpen'); arrive.click('arrivalClear'); assert.equal(offered(), null, '방금 지우신 날을 다시 권하지 않는다');
});

test('로그아웃하시면 그 계정에서 알린 급수가 다음 분께 보이지 않는다', async t => {
  const { me } = device(); me('cost').share(true);
  const app = await openShared(t, me, { signedIn: true }); toCond(app); app.click('studySet', levelBtn(4)); assert.equal(me('cost').seat('한국어 급수').value, 4);
  app.setStatusOverride({ configured: true, mode: 'guest', accountId: null, accountStatus: 'signed-out', syncStatus: 'local', error: null, canEdit: true }); app.notifyStatus();
  assert.equal(me('cost').seat('한국어 급수'), null);
  toCond(app); assert.equal(chosenLevel(app), '');
});

/** 이 앱이 상자에 알린 말씀 */
const said = (cells, what) => Object.entries(JSON.parse(cells.get('synk.me.v1')).rows).find(([k]) => k.startsWith(`${what}|path|`))?.[1].said?.v ?? null;

test('로그인하신 뒤에도 방금 고르신 말로 열리고, 로그인 전 임시 자료만 지우실 때 계정의 급수와 지금 있는 곳은 남는다', async t => {
  const { cells, me } = device(); me('level').pick('lang', 'en'); me('cost').share(true);
  const app = await openShared(t, me, { signedIn: true }); assert.match(app.root.querySelector('nav.nav').textContent, /Schools/, '계정에는 한국어로 남아 있다');
  toCond(app); app.click('studySet', levelBtn(4)); app.click('nav', '[data-page="profile"]');
  const loc = app.root.querySelector('#me-loc'); loc.value = 'korea'; app.event('change', loc); app.click('clearGuest');
  assert.deepEqual([said(cells, 'grade'), said(cells, 'place')], [4, 'kr']); toCond(app); assert.equal(chosenLevel(app), '4');
});

test('주소가 정해 준 목표, 저절로 채운 곳, 읽지 못한 금액의 앞자리는 알리지 않고, 손수 고르고 비우신 것만 알린다', async t => {
  const { cells, me } = device(), raw = JSON.stringify(createPathDocument('ko')); me('cost').share(true);
  const link = await openShared(t, me, { raw, href: 'https://synk.im/path/app/#arrival' }); assert.equal(link.root.querySelector('.app-shell').getAttribute('data-page'), 'arrival');
  const app = await again(t, me, link); assert.equal(said(cells, 'aim'), null);
  const goal = (act, extra) => { app.click('nav', '[data-page="profile"]'); app.click('changeGoal'); app.click(act, extra); return [said(cells, 'aim'), app.root.querySelector('[data-action="meUndo"][data-id="goal"]')]; };
  assert.deepEqual(goal('pickGoal', '[data-id="study"]'), ['study', null]); assert.equal(said(cells, 'place'), null); assert.deepEqual(goal('skip'), [null, null]);
  toCond(app); const funds = app.root.querySelector('#sx-funds'); for (const v of ['1', '10', '100', '100-', '100-120']) { funds.value = v; app.event('input', funds); } app.event('change', funds);
  await again(t, me, app); assert.equal(said(cells, 'fund'), null);
  const later = device(), alone = await openShared(t, later.me, { raw }); alone.click('pickGoal', '[data-id="study"]'); alone.click('nav', '[data-page="profile"]');
  const loc = alone.root.querySelector('#me-loc'); loc.value = 'korea'; alone.event('change', loc); later.me('cost').share(true); alone.notifyStatus(); assert.deepEqual([said(later.cells, 'aim'), said(later.cells, 'place')], ['study', 'kr']);
});

test('추천받은 급수를 바꿨다가 되돌리시면 온 곳까지 그대로 돌아오고, 다른 창에서 끄시면 추천이 사라진다', async t => {
  const { me } = device(); me('level').pick('grade', 3); me('level').share(true);
  const app = await openShared(t, me); toCond(app); assert.equal(chosenLevel(app), '3');
  app.click('studySet', levelBtn(5)); assert.equal(me('cost').seat('한국어 급수').value, 5);
  app.layerClick('[data-action="undo"]'); assert.equal(chosenLevel(app), '3'); assert.deepEqual(me('cost').seat('한국어 급수').from, ['level']);
  me('cost').share(false); app.notifyStatus(); assert.equal(chosenLevel(app), '');
});

test('먼저 적어 두신 급수도 함께 쓰기를 켜신 뒤 다시 여시면 알리고, 사다리에서 손수 푸신 급수는 다시 채우지 않는다', async t => {
  const { me } = device(), app = await openShared(t, me); toCond(app); app.click('studySet', levelBtn(4)); me('cost').share(true);
  const back = await again(t, me, app); assert.equal(me('cost').seat('한국어 급수').value, 4);
  back.click('ladderOpen'); const rung = v => `[data-key="topik"][data-value="${v}"]`, on = v => back.root.querySelector(`[data-action="ladderSet"]${rung(v)}`).getAttribute('aria-pressed');
  assert.equal(on(4), 'true'); back.click('ladderSet', rung(5)); back.click('ladderSet', rung(5)); assert.deepEqual([on(4), on(5)], ['false', 'false']);
});

test('함께 쓰기를 켜신 동안에만 급수를 다른 SYNK 앱에 알리고, 저장 글도 그때만 바뀌며, 끄시면 지운다', async t => {
  const { cells, me } = device(), told = () => [...cells].filter(([k, v]) => k.startsWith('synk.me.') && v.includes('|path|')).length;
  const cond = async () => { const app = await boot(t, { synk: { start: me } }); app.setStatusOverride({ ...app.session.status(), configured: true, error: null }); app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]'); return app; };
  const pick = (app, v) => app.click('studySet', `[data-key="topik"][data-id="${v}"]`), store = app => app.root.querySelector('.sx-store').textContent;

  const alone = await cond(); pick(alone, 4);
  assert.equal(told(), 0, '여쭙기 전에는 이 탭 밖에 적지 않는다');
  assert.match(store(alone), /이 탭에만 저장돼요/); assert.match(pageText(alone), /자료는 이 탭에만 저장되며/);

  me('cost').share(true);
  const shared = await cond(); pick(shared, 5);
  assert.equal(me('cost').seat('한국어 급수').value, 5);
  assert.match(store(shared), /이 기기의 다른 SYNK 앱에서도 쓰이고/); assert.match(pageText(shared), /다른 SYNK 앱과 함께 쓰는 것만 이 기기에 남고/); assert.doesNotMatch(pageText(shared), /이 탭에만 저장/);

  shared.click('nav', '[data-page="profile"]'); shared.click('meShare');
  assert.equal(told(), 0, '끄시면 이 앱이 알린 것을 지운다');
  assert.match(pageText(shared), /자료는 이 탭에만 저장되며/);
});

test('실제 과정이 있으면 공개판에도 대학 탭이 나오고 예시는 어디에도 나오지 않는다', async t => {
  const real = { ...studyData.PROGRAMS.find(program => program.example), id: 'test-ug', example: false, partner: false, image: null,
    name: { ko: '시험대학교', en: 'Test University' }, costs: { tuition: 4000000, dorm: null, living: null },
    source: { title: { ko: '시험대학교 모집 요강', en: 'Test University admissions guide' }, url: 'https://example.ac.kr/guide.pdf' }, checkedAt: '2026-11-21', postedAt: '2026-11-21' };
  for (const publicWeb of [true, false]) {
    const app = await boot(t, { raw: studyGoalDocument(), publicWeb, programs: [...studyData.PROGRAMS.filter(program => program.example), real] });
    assert.equal(app.root.querySelector('nav.nav').querySelectorAll('button').length, 7, 'publicWeb=' + publicWeb);
    assert.ok(app.root.querySelector('button[data-action="pathPick"][data-id="test-ug"]'), '1걸음 판에 실제 과정 줄이 있다');
    app.click('nav', '[data-page="univ"]');
    assert.equal(progRows(app).length, 1);
    assert.match(pageText(app), /대학이 공개한 모집 요강/);
    assert.doesNotMatch(pageText(app), /예시대학 [ABC]|예시 과정/);
    assert.equal(app.root.querySelectorAll('img').length, 0, '실제 대학에는 지어낸 건물 그림이 없다(히어로 실사 그림은 오늘 · 첫 실행 무대에만 있다)');
    clickUnivOpen(app, 'test-ug');
    assert.match(app.root.querySelector('h1').textContent, /시험대학교/);
    assert.match(pageText(app), /시험대학교 모집 요강/);
  }
});

test('실제 과정이 있으면 유학 첫 화면과 찾기는 연습 예시(예시대학 A · B) 대신 대학 탭으로 잇는다(대조표 다.1)', async t => {
  const real = { ...studyData.PROGRAMS.find(program => program.example), id: 'test-ug', example: false, partner: false, image: null,
    name: { ko: '시험대학교', en: 'Test University' }, costs: { tuition: 4000000, dorm: null, living: null },
    source: { title: { ko: '시험대학교 모집 요강', en: 'Test University admissions guide' }, url: 'https://example.ac.kr/guide.pdf' }, checkedAt: '2026-11-21', postedAt: '2026-11-21' };
  const app = await boot(t, { raw: studyGoalDocument(), publicWeb: false, programs: [...studyData.PROGRAMS.filter(program => program.example), real] });
  const home = pageText(app);
  assert.doesNotMatch(home, /연습 예시|예시대학 [AB]/);
  // 새 겉: 1걸음 판은 실제 과정 줄로 잇고, 사진 글의 단추는 대학 메뉴로 간다(옛 exploreGoal 자리, 설계 4절).
  assert.ok(app.root.querySelector('button[data-action="pathPick"][data-id="test-ug"]'));
  app.click('nav', '.cap-go[data-page="univ"]');
  assert.equal(progRows(app).length, 1);
  // 찾기: 유학 거르기에는 연습 예시 없이 유학 입구와 공식 안내만, 전체에도 유학 예시는 없고 취업 연습 예시는 남는다
  app.click('nav', '[data-page="explore"]');
  app.click('filter', '[data-id="study"]');
  assert.doesNotMatch(pageText(app), /예시대학 [AB]/);
  assert.equal(app.root.querySelector('details.practice'), null, '연습 예시 묶음이 없다');
  assert.ok(app.root.querySelector('button.sx-entry-btn'), '유학 입구 카드');
  // 머리글도 공고 · 연습 예시 대신 대학으로 잇는다(전체 거르기는 그대로)
  assert.match(pageText(app), /대학이 공개한 모집요강으로 과정을 비교해요/);
  assert.doesNotMatch(pageText(app), /실제 공고와 연습 예시를 구분해서 봐요/);
  app.click('filter', '[data-id="all"]');
  assert.doesNotMatch(pageText(app), /예시대학 [AB]/);
  assert.equal(app.root.querySelector('button.sx-entry-btn'), null, '일자리의 전체 거르기에는 대학 입구가 없다(검수 path-c-move-1216b 카본 H3)');
  assert.match(pageText(app), /예시공고A/);
  assert.match(pageText(app), /실제 공고와 연습 예시를 구분해서 봐요/);
});

test('오늘(유학): 과정을 고르면 둘째 걸음이 지금이 되고, 원서를 냈다고 표시하면 셋째 걸음이 지금이 된다', async t => {
  const real = studyData.programsFor(studyData.PROGRAMS, true), program = real.find(p => p.applyRounds.length && p.afterApply);
  const [start, end] = program.applyRounds.at(-1);
  const app = await boot(t, { raw: studyGoalDocument(), programs: real, today: `${end}T03:00:00Z` });
  // 새 겉: 옛 도장 셋 대신 내 길 다섯 걸음 띠(.chap)와 사진 글의 걸음 이름이다.
  const stamps = () => app.root.querySelector('.chap').querySelectorAll('button').map(b => (b.getAttribute('class').match(/\b(done|now)\b/) || [])[1] || 'next');
  const title = () => app.root.querySelector('#cap').querySelector('.cap-t').textContent.trim();
  assert.deepEqual(stamps(), ['now', 'next', 'next', 'next', 'next']);
  assert.equal(title(), '대학 고르기');
  app.click('nav', '[data-page="univ"]');
  clickUnivOpen(app, program.id);
  app.click('pathPick', `[data-id="${program.id}"]`);
  app.click('nav', '[data-page="today"]');
  assert.deepEqual(stamps(), ['done', 'now', 'next', 'next', 'next']);
  assert.equal(title(), '원서와 서류');
  assert.doesNotMatch(pageText(app), /과정 비교하기/);
  openPrepare(app);
  app.click('prepApplied', `[data-id="${start}"]`);
  app.click('nav', '[data-page="today"]');
  assert.deepEqual(stamps(), ['done', 'done', 'now', 'next', 'next']);
  assert.equal(title(), '입학 면접');
  // 과정 준비를 그만두면 처음으로 돌아간다
  app.click('nav', '[data-page="univ"]');
  clickUnivOpen(app, program.id);
  app.click('pathPick', `[data-id="${program.id}"]`);
  app.click('nav', '[data-page="today"]');
  assert.deepEqual(stamps(), ['now', 'next', 'next', 'next', 'next']);
});

test('오늘(유학): 사진 글과 걸음 띠는 바로 아래 판과 같은 차수를 보고 「원서를 냈어요」를 정한다', async t => {
  const real = studyData.programsFor(studyData.PROGRAMS, true);
  const program = real.find(p => p.applyRounds.length > 1 && p.afterApply && docsData.PROGRAM_DOCS[p.id]);
  const [first] = program.applyRounds[0], [start, end] = program.applyRounds.at(-1);
  const app = await boot(t, { raw: studyGoalDocument(), programs: real, today: `${end}T03:00:00Z` });
  const stamps = () => app.root.querySelector('.chap').querySelectorAll('button').map(b => (b.getAttribute('class').match(/\b(done|now)\b/) || [])[1] || 'next');
  const title = () => app.root.querySelector('#cap').querySelector('.cap-t').textContent.trim();
  const card = () => app.root.querySelector('#pane').textContent;
  // 차수는 서류 화면(내 길)에서 고른다. 준비 일정의 첫 단계를 펴 두고 간다.
  const round = value => {
    openPrepare(app);
    if (!app.root.querySelectorAll('.pv-btn[aria-expanded="true"]').some(b => b.id === 'pv-start')) app.click('prepStep', '[data-id="start"]');
    app.click('nav', '[data-page="path"]');
    const el = app.root.querySelector('[data-admission-field="roundStart"]');
    el.value = value;
    app.event('change', el);
    app.click('nav', '[data-page="today"]');
  };
  app.click('nav', '[data-page="univ"]');
  clickUnivOpen(app, program.id);
  app.click('pathPick', `[data-id="${program.id}"]`);
  openPrepare(app);
  app.click('prepApplied', `[data-id="${start}"]`);
  app.click('nav', '[data-page="today"]');
  assert.deepEqual(stamps(), ['done', 'done', 'now', 'next', 'next']);
  assert.match(card(), /원서를 냈어요/);
  // 앞 차수를 고르면 판이 그 차수에 아직 내지 않은 사람의 안내를 보이므로, 사진 글과 띠도 함께 돌아간다
  round(first);
  assert.doesNotMatch(card(), /원서를 냈어요/);
  assert.deepEqual(stamps(), ['done', 'now', 'next', 'next', 'next']);
  assert.equal(title(), '원서와 서류');
  round(start);
  assert.match(card(), /원서를 냈어요/);
  assert.deepEqual(stamps(), ['done', 'done', 'now', 'next', 'next']);
  assert.equal(title(), '입학 면접');
});

// ── 2단계: 채널과 다가오는 날 ──
test('다가오는 날: 넣은 날은 카드와 상관없이 오늘 화면에 보이고, 채널 글에서 넣고 빼며, 조건 지우기에도 남는다', async t => {
  const goalDoc = goal => JSON.stringify({ ...createPathDocument('ko'), state: stateModel.updateProfile(stateModel.createInitialState('ko'), { onboarded: true, primaryGoal: goal }, '2026-11-21T00:00:00.000Z') });
  // 시험을 돌리는 날에 지나지 않은 날 하나를 고른다(날짜가 지나도 이 시험이 깨지지 않게).
  const now = new Date();
  const pick = channelData.POSTS.flatMap(post => post.dates.map(date => ({ post, date }))).find(x => !['past', 'cancelled'].includes(channelData.dateStatus(x.date, now).state));
  const sample = channelData.POSTS.flatMap(post => post.dates.map(date => ({ post, date })))[0];
  const entry = x => ({ id: x.date.id, start: x.date.start, end: channelData.endDay(x.date) });
  for (const goal of ['study', 'student', 'job', null]) {
    const app = await boot(t, { raw: goalDoc(goal), seed: studySeed('guest', { dates: [entry(sample)] }) });
    assert.match(pageText(app), /다가오는 날|지난 날/, 'goal=' + goal);
    assert.match(pageText(app), /이 탭에만 있어요/);
    // 채널 탭은 모두에게 열리고 「오늘 화면에 보이기」가 이 자리를 약속하므로 새 소식도 카드와 상관없이 둔다(카본 A2).
    assert.match(pageText(app), /새 소식/, 'news goal=' + goal);
  }
  // 글에서 빠진 날만 있던 목록을 지우면 칸이 사라지므로 초점은 쪽 제목으로 간다(카본 A3).
  const cleaned = await boot(t, { raw: goalDoc('job'), seed: studySeed('guest', { dates: [{ id: 'gone-date', start: '2026-12-01', end: '2026-12-01' }] }) });
  cleaned.click('datesClean');
  assert.doesNotMatch(pageText(cleaned), /다가오는 날/);
  assert.match(cleaned.document.activeElement?.getAttribute('class') || '', /\bpage-title\b/, '초점이 쪽 제목에 있다');
  const fresh = await boot(t, { raw: goalDoc('study') });
  assert.doesNotMatch(pageText(fresh), /다가오는 날/, '넣은 날이 없으면 칸이 없다');
  assert.match(pageText(fresh), /새 소식/, '유학 카드에는 새 소식이 있다');
  if (!pick) { t.diagnostic('지나지 않은 날이 자료에 없어 넣기 흐름은 건너뛴다'); return; }
  openChannels(fresh);
  assert.match(fresh.root.querySelector('h1').textContent, /소식/);
  fresh.click('channelOpen', `[data-id="${pick.post.channel}"]`);
  fresh.click('postOpen', `[data-id="${pick.post.id}"]`);
  fresh.click('dateToggle', `[data-id="${pick.date.id}"]`);
  assert.match(fresh.announcer.textContent, /이 탭의 다가오는 날에 넣었어요/);
  assert.equal(fresh.root.querySelector(`button[data-action="dateToggle"][data-id="${pick.date.id}"]`).getAttribute('aria-pressed'), 'true');
  assert.deepEqual(JSON.parse(fresh.record(STUDY_KEY)).dates, [entry(pick)]);
  fresh.click('nav', '[data-page="univ"]');
  fresh.click('nav', '[data-page="cond"]');
  fresh.click('studySet', '[data-key="topik"][data-id="3"]');
  fresh.click('studyClear');
  assert.deepEqual(JSON.parse(fresh.record(STUDY_KEY)).dates, [entry(pick)], '조건만 지우고 넣은 날은 남긴다');
  fresh.click('nav', '[data-page="today"]');
  assert.ok(pageText(fresh).includes(pick.date.label.ko), '오늘 화면의 다가오는 날에 넣은 날 이름이 있다');
  fresh.click('postOpen', `[data-id="${pick.post.id}"]`);
  fresh.click('dateToggle', `[data-id="${pick.date.id}"]`);
  assert.match(fresh.announcer.textContent, /다가오는 날에서 뺐어요/);
  assert.deepEqual(JSON.parse(fresh.record(STUDY_KEY)).dates, []);
  openChannels(fresh);
  fresh.click('channelShow', '[data-id="scam"]');
  assert.match(fresh.announcer.textContent, /새 소식에서 뺐어요/);
  assert.deepEqual(JSON.parse(fresh.record(STUDY_KEY)).channelsOff, ['scam']);
});

test('달력 파일을 못 만들면 날짜 목록 위에 보이는 경고가 뜨고, 언어를 바꾸면 경고도 그 언어로 바뀐다', async t => {
  const goalDoc = JSON.stringify({ ...createPathDocument('ko'), state: stateModel.updateProfile(stateModel.createInitialState('ko'), { onboarded: true, primaryGoal: 'study' }, '2026-11-21T00:00:00.000Z') });
  const now = new Date();
  const pick = channelData.POSTS.flatMap(post => post.dates.map(date => ({ post, date }))).find(x => !['past', 'cancelled'].includes(channelData.dateStatus(x.date, now).state));
  if (!pick) { t.diagnostic('지나지 않은 날이 자료에 없어 건너뛴다'); return; }
  const app = await boot(t, { raw: goalDoc, downloadThrows: true });
  openChannels(app);
  app.click('channelOpen', `[data-id="${pick.post.channel}"]`);
  app.click('postOpen', `[data-id="${pick.post.id}"]`);
  app.click('dateIcs', `[data-id="${pick.date.id}"]`);
  assert.match(pageText(app), /이 브라우저에서는 달력 파일을 만들 수 없어요/, '눈으로 보이는 경고(페이블 F3)');
  assert.match(app.announcer.textContent, /달력 파일을 만들 수 없어요/);
  app.click('setLang', '[data-id="en"]');
  assert.match(pageText(app), /This browser cannot create the calendar file/, '언어를 바꾸면 경고도 바뀐다(페이블 FA1)');
  assert.doesNotMatch(pageText(app), /달력 파일을 만들 수 없어요/);
  app.click('nav', '[data-page="today"]');
  openChannels(app);
  assert.doesNotMatch(pageText(app), /cannot create the calendar file/, '다른 쪽으로 가면 지운다');
});

test('목록 날짜가 바뀌어도 카드와 상태 안내를 유지하며 실제 공고 변경과 오류를 보여 준다', async t => {
  const at = '2026-12-03T00:00:00.000Z';
  const later = '2026-12-03T00:15:00.000Z';
  const config = {
    version: 1, supabaseUrl: 'https://auth.example', accountApiUrl: 'https://jobs.example',
    supabasePublishableKey: 'sb_publishable_synthetic_only', portalUrl: 'https://synk.im/id/',
    clients: { 'path-app': { clientId: 'test-path', redirectUri: 'https://synk.im/path/app/' } },
  };
  const row = (id, observedAt) => ({ id: 'greenhouse-moloco-' + id, provider: 'greenhouse', board: 'moloco', jobId: id,
    company: 'Moloco', title: 'Engineer ' + id, location: 'Seoul, South Korea', url: 'https://boards.greenhouse.io/moloco/jobs/' + id,
    employmentType: null, observedAt, updatedAt: at });
  const payload = (id, observedAt) => Response.json({ ok: true, scope: 'synk-path-jobs', jobs: [row(id, observedAt)], sources: [{
    provider: 'greenhouse', board: 'moloco', company: 'Moloco', status: 'fresh', complete: true, observedAt, attemptedAt: observedAt,
    retryAfter: null, error: null, evidence: { careerUrl: 'https://www.moloco.com/company/careers', documentationUrl: 'https://docs.greenhouse.io/job-board.html', verifiedAt: at },
  }] });
  let response = new Response(null, { status: 503 });
  const app = await boot(t, { jobsFetcher: async url => new URL(url).pathname.endsWith('/config.json') ? Response.json(config) : response });
  app.click('nav', '[data-page="explore"]');
  await settle();
  const status = app.root.querySelector('.jobs-status');
  assert.match(status.textContent, /공고를 불러오지 못했어요/);
  assert.equal(app.root.querySelector('.jobs-sources'), null);
  response = payload('123', at);
  app.click('refreshJobs');
  await settle();
  assert.equal(app.root.querySelector('.jobs-status'), status);
  assert.deepEqual(status.parentElement.children.filter(x => typeof x !== 'string').map(x => x.tagName), ['UL', 'DIV']);

  const list = app.root.querySelector('.jobs-results');
  const link = app.root.querySelector('#job-link-greenhouse-moloco-123');
  assert.ok(list && status && link);
  link.focus();
  response = payload('123', later);
  app.click('refreshJobs');
  await settle();
  assert.equal(app.root.querySelector('.jobs-results'), list);
  assert.equal(app.root.querySelector('#job-link-greenhouse-moloco-123'), link);
  assert.equal(app.document.activeElement, link);
  assert.deepEqual(list.querySelectorAll('time').map(el => el.getAttribute('datetime')), [later, at]);

  response = new Response(null, { status: 503 });
  app.click('refreshJobs');
  await settle();
  assert.equal(app.root.querySelector('.jobs-status'), status);
  assert.match(status.textContent, /공고를 불러오지 못했어요/);
  assert.equal(app.root.querySelector('.jobs-results'), list, '일시 오류 동안 카드가 유지된다');

  response = payload('456', later);
  app.click('refreshJobs');
  await settle();
  assert.equal(app.root.querySelector('.jobs-status'), status);
  assert.doesNotMatch(status.textContent, /공고를 불러오지 못했어요/);
  assert.equal(app.root.querySelector('#job-link-greenhouse-moloco-123'), null);
  assert.ok(app.root.querySelector('#job-link-greenhouse-moloco-456'));
  assert.equal(app.document.activeElement, app.root.querySelector('#jobs-heading'));
});

function selectAdmissionField(app, field, value) {
  const el = app.root.querySelector(`[data-admission-field="${field}"]`);
  assert.ok(el, field);
  assert.ok(el.id, '선택을 바꿔도 같은 입력칸에 초점을 돌려준다');
  el.value = value;
  el.focus();
  app.event('change', el);
  assert.equal(app.document.activeElement, app.root.querySelector(`[data-admission-field="${field}"]`));
}

test('늦게 끝난 채용 요청은 읽는 글을 보존하고 찾기와 취업 홈에 피드 상태를 반영한다', async t => {
  const config = {
    version: 1, supabaseUrl: 'https://auth.example', accountApiUrl: 'https://jobs.example',
    supabasePublishableKey: 'sb_publishable_synthetic_only', portalUrl: 'https://synk.im/id/',
    clients: { 'path-app': { clientId: 'test-path', redirectUri: 'https://synk.im/path/app/' } }
  };
  let respond;
  const app = await boot(t, { jobsFetcher: async url => {
    if (new URL(url).pathname.endsWith('/config.json')) return Response.json(config);
    assert.equal(new URL(url).searchParams.get('action'), 'jobs');
    return new Promise(resolve => { respond = resolve; });
  } });
  app.click('nav', '[data-page="explore"]');
  await settle();
  openChannels(app);
  app.click('channelOpen', '[data-id="jobs"]');
  app.click('postOpen', '[data-id="jobs-parttime-d2-d4"]');
  const rules = () => app.root.querySelector('.sx-domain-panel').querySelector('details');
  rules().open = true;
  rules().querySelector('summary').focus();
  respond(new Response(null, { status: 503 }));
  await settle();
  assert.equal(rules().open, true, '피드 오류가 열어 둔 근거 설명을 닫지 않는다');
  assert.ok(app.document.activeElement === rules().querySelector('summary'));

  app.click('nav', '[data-page="explore"]');
  assert.match(pageText(app), /공고를 불러오지 못했어요/);
  const summary = app.root.querySelector('.practice').querySelector('summary');
  summary.focus();
  app.click('refreshJobs');
  assert.equal(app.root.querySelector('.jobs').getAttribute('aria-busy'), 'true');
  const refresh = app.root.querySelector('#job-refresh');
  assert.equal(refresh.getAttribute('aria-disabled'), 'true');
  assert.equal(app.document.activeElement, summary, 'updating listings leaves the rest of Explore in place');
  const query = app.root.querySelector('#job-query');
  query.value = '검색 중인 문장';
  query.focus();
  query.setSelectionRange(2, 4);
  app.event('input', query);
  await settle();
  respond(new Response(null, { status: 503 }));
  await settle();
  assert.equal(app.root.querySelector('.jobs').getAttribute('aria-busy'), 'false');
  assert.match(pageText(app), /공고를 불러오지 못했어요/);
  const newQuery = app.root.querySelector('#job-query');
  assert.equal(newQuery, query, 'the original search input preserves native editing state');
  assert.equal(app.root.querySelector('#job-refresh'), refresh);
  assert.equal(refresh.getAttribute('aria-disabled'), 'false');
  assert.equal(app.document.activeElement, newQuery);
  assert.equal(newQuery.value, '검색 중인 문장');
  assert.deepEqual([newQuery.selectionStart, newQuery.selectionEnd], [2, 4]);

  app.click('refreshJobs');
  await settle();
  app.click('nav', '[data-page="today"]');
  assert.doesNotMatch(pageText(app), /채용 공고 연결을 준비/);
  respond(Response.json({ ok: true, scope: 'synk-path-jobs', availability: 'disabled', jobs: [], sources: [] }));
  await settle();
  assert.match(pageText(app), /채용 공고 연결을 준비/);
});

test('취업 채널의 계산기는 조건이 바뀌면 결과를 갱신하고 계정 문서에 입력을 저장하지 않는다', async t => {
  const app = await boot(t, { raw: studyGoalDocument() });
  openChannels(app);
  app.click('channelOpen', '[data-id="jobs"]');
  app.click('postOpen', '[data-id="jobs-parttime-d2-d4"]');
  const saved = app.saved();
  const change = (key, value) => {
    const el = app.root.querySelector(`#work-${key}`);
    assert.ok(el, key);
    el.value = value;
    el.focus();
    app.event('change', el);
    assert.equal(app.document.activeElement.id, el.id);
  };
  assert.ok(app.root.querySelector('[data-work-result="needs-check"]'));
  app.root.querySelector('[data-fold="work-hours-rules"]').open = true;
  change('visa', 'D-2-2');
  assert.equal(app.root.querySelector('[data-fold="work-hours-rules"]').open, true, '조건을 바꿔도 펼쳐 둔 근거를 닫지 않는다');
  change('course', 'undergraduate');
  change('permitGranted', 'no');
  assert.ok(app.root.querySelector('[data-work-result="blocked"]'));
  assert.match(app.announcer.textContent, /0시간/);
  change('permitGranted', 'yes');
  change('year', '3');
  change('period', 'vacation');
  change('topik', '4');
  assert.ok(app.root.querySelector('[data-work-result="uncapped"]'));
  assert.equal(app.saved(), saved);
});

function selectMongolianVisaGuide(app) {
  selectAdmissionField(app, 'visaApplicationCountry', 'MN');
  selectAdmissionField(app, 'nationality', 'MN');
}

test('내 길에서 작성한 계약 초안은 화면 갱신 때 복원되고 다른 화면으로 이동하면 사라진다', async t => {
  const app = await openTranslate(t);
  const selector = 'input[data-stage="contract"][data-fee-field="feeWon"]';
  const details = app.root.querySelector('[data-fee-calculator]');
  details.open = true;
  app.event('toggle', details);
  const fee = app.root.querySelector(selector);
  fee.value = '12345';
  fee.focus();
  app.event('input', fee);
  app.notifyStatus();
  assert.equal(app.root.querySelector(selector).value, '12345');
  assert.ok(app.document.activeElement === app.root.querySelector(selector), '계약 금액 입력칸의 초점을 복원한다');
  assert.equal(app.keys().some(key => app.record(key)?.includes('12345')), false);
  app.click('nav', '[data-page="today"]');
  app.click('nav', '[data-page="path"]');
  assert.equal(app.root.querySelector(selector).value, '');
});

test('내 길: 대학 자세히에서 과정을 고르면 오늘에 카드가 생기고, 서류를 표시하고, 과정을 바꾸기 전에 묻는다', async t => {
  const real = studyData.programsFor(studyData.PROGRAMS, true);
  const app = await boot(t, { raw: studyGoalDocument(), programs: real });
  app.click('nav', '[data-page="univ"]');
  clickUnivOpen(app, 'wku-ug');
  assert.match(pageText(app), /이 과정의 원서부터 유학\(D-2\) 비자와 입학까지 한곳에서 챙겨요/);
  app.click('pathPick', '[data-id="wku-ug"]');
  assert.match(app.announcer.textContent, /이 과정으로 준비해요/);
  assert.equal(app.root.querySelector('button[data-action="pathPick"][data-id="wku-ug"]').getAttribute('aria-pressed'), 'true');
  assert.equal(JSON.parse(app.record(STUDY_KEY)).target, 'wku-ug');
  app.click('nav', '[data-page="today"]');
  assert.match(pageText(app), /내가 고른 과정/, '내 길 판에 고른 과정이 나온다');
  app.click('nav', '[data-page="path"]');
  assert.match(app.root.querySelector('h1').textContent, /원광대학교 학부/);
  assert.deepEqual(navCurrent(app), ['path'], '서류는 메뉴의 서류 화면이다');
  assert.equal(app.root.querySelector('button[data-action="pathPick"]').getAttribute('aria-pressed'), null, '「준비 그만하기」는 켜고 끄는 단추가 아니다');
  app.click('docToggle', '[data-id="wku-ug-passport"]');
  assert.match(app.announcer.textContent, /준비했어요로 표시했어요\. 이 묶음 1\/7\./);
  assert.equal(app.document.activeElement.getAttribute('data-id'), 'wku-ug-passport', '누른 단추로 초점이 돌아온다');
  app.root.querySelector('[data-fold="docs-apply"]').open = true;
  app.click('docToggle', '[data-id="wku-ug-translator"]');
  assert.match(app.announcer.textContent, /준비했어요로 표시했어요/);
  assert.doesNotMatch(app.announcer.textContent, /이 묶음/, '접힌 서류는 묶음 수에 들지 않아 수를 붙이지 않는다');
  assert.equal(app.root.querySelector('[data-fold="docs-apply"]').open, true, '펼쳐 둔 접힘은 다시 그려도 펼친 채다');
  assert.equal(app.document.activeElement.getAttribute('data-id'), 'wku-ug-translator', '접힌 서류를 눌러도 초점이 그 단추에 남는다');
  app.click('docToggle', '[data-id="wku-ug-translator"]');
  assert.equal(app.root.querySelector('[data-id="visa-d2-photo"]'), null);
  selectMongolianVisaGuide(app);
  app.click('docToggle', '[data-id="visa-d2-photo"]');
  assert.deepEqual(JSON.parse(app.record(STUDY_KEY)).docs.map(d => d.id), ['wku-ug-passport', 'visa-d2-photo']);
  // 다른 과정으로 바꾸면 그 과정에 없는 표시를 지운다. 묻고, 아니라고 하면 그대로 둔다.
  app.click('nav', '[data-page="univ"]');
  clickUnivOpen(app, 'jj-ug');
  app.setConfirmation(false);
  app.click('pathPick', '[data-id="jj-ug"]');
  assert.match(app.confirmations.at(-1), /앞 과정에서 표시한 서류 1개를 지우고 이 과정으로 바꿀까요/);
  assert.equal(JSON.parse(app.record(STUDY_KEY)).target, 'wku-ug', '아니라고 하면 바뀌지 않는다');
  app.setConfirmation(true);
  app.click('pathPick', '[data-id="jj-ug"]');
  const saved = JSON.parse(app.record(STUDY_KEY));
  assert.equal(saved.target, 'jj-ug');
  assert.deepEqual(saved.docs.map(d => d.id), ['visa-d2-photo'], '같은 비자 서류 표시는 이어진다');
  assert.match(app.announcer.textContent, /앞 과정의 표시 1개를 지웠어요/);
  // 조건 모두 지우기는 고른 과정과 표시를 남긴다.
  app.click('nav', '[data-page="cond"]');
  app.click('studySet', '[data-key="topik"][data-id="3"]');
  app.click('studyClear');
  assert.equal(JSON.parse(app.record(STUDY_KEY)).target, 'jj-ug');
  assert.equal(JSON.parse(app.record(STUDY_KEY)).docs.length, 1);
});

test('준비 탭: 고른 과정의 다섯 단계를 펴고 접고, 원서를 냈다고 표시하면 다음 날짜와 단계로 넘어간다', async t => {
  const real = studyData.programsFor(studyData.PROGRAMS, true), program = real.find(p => p.applyRounds.length > 1 && p.afterApply.rounds.at(-1).pay);
  const other = real.find(p => p !== program), [start, end] = program.applyRounds.at(-1), passport = `${program.id}-passport`;
  const app = await boot(t, { raw: studyGoalDocument(), programs: real, today: `${end}T03:00:00Z` });
  const open = () => app.root.querySelectorAll('.pv-btn[aria-expanded="true"]').map(b => b.id);
  const marks = () => JSON.parse(app.record(STUDY_KEY)).docs.map(d => d.id);
  // 새 겉: 과정을 고르기 전의 시작은 대학 메뉴의 줄이다(준비 일정은 고른 뒤 내 길 판에서 연다).
  app.click('nav', '[data-page="univ"]');
  clickUnivOpen(app, program.id);
  app.click('pathPick', `[data-id="${program.id}"]`);
  app.click('nav', '.sx-link[data-page="prepare"]');
  assert.equal(app.document.activeElement.id, 'pv-title');
  assert.deepEqual(open(), ['pv-apply'], '지금 단계가 펴져 있다');
  app.click('prepStep', '[data-id="visa"]');
  assert.deepEqual([open(), app.document.activeElement.id], [['pv-visa'], 'pv-visa']);
  const visa = app.root.querySelector('[data-fold="prep-visa"]').querySelector('button[data-action="docToggle"]').dataset.id;
  app.root.querySelector('[data-fold="prep-visa"]').open = true;
  app.click('docToggle', `[data-id="${visa}"]`);
  assert.match(app.announcer.textContent, /준비했어요로 표시했어요\. 이 묶음 1\/\d+\./, '나라를 고르지 않아도 비자 서류를 센다');
  assert.equal(app.root.querySelector('[data-fold="prep-visa"]').open, true);
  app.click('prepStep', '[data-id="visa"]');
  assert.deepEqual(open(), [], '다시 누르면 접는다');
  app.click('prepStep', '[data-id="apply"]');
  app.click('docToggle', `[data-id="${passport}"]`);
  app.click('prepApplied', `[data-id="${start}"]`);
  assert.deepEqual(marks(), [visa, passport, `${program.id}-applied-${start}`]);
  assert.deepEqual(open(), [app.document.activeElement.id], '초점이 새로 열린 지금 단계로 간다');
  assert.notEqual(open()[0], 'pv-apply');
  assert.match(app.announcer.textContent, /^원서를 냈어요로 표시했어요\. .+남았어요$/);
  // 내 길도 낸 차수를 따르고, 돌아오면 지금 단계가 다시 펴진다.
  app.click('prepStep', '[data-id="start"]');
  app.click('nav', '[data-page="path"]');
  assert.equal(app.root.querySelector('[data-admission-field="roundStart"]').querySelectorAll('option').find(o => o.hasAttribute('selected')).getAttribute('value'), start);
  openPrepare(app);
  assert.notDeepEqual(open(), ['pv-start']);
  // 과정을 바꿀 때 지우는 것은 서류 표시뿐이고, 돌아오면 낸 차수가 그대로다.
  app.click('nav', '[data-page="univ"]');
  clickUnivOpen(app, other.id);
  app.click('pathPick', `[data-id="${other.id}"]`);
  assert.match(app.confirmations.at(-1), /표시한 서류 \d개를 지우고/);
  assert.ok(marks().includes(`${program.id}-applied-${start}`));
  assert.ok(!marks().includes(passport));
});

test('계정 저장 동의: 로그인한 학생이 조건을 넣으면 한 번 묻고, 동의 화면에서 18세 미만은 보호자 확인 뒤에만 계정에 저장한다', async t => {
  const app = await boot(t, { signedIn: true, study: true });
  await settle();
  app.click('nav', '[data-page=\"univ\"]'); app.click('nav', '[data-page=\"cond\"]');
  app.click('studySet', '[data-key="topik"][data-id="3"]');
  assert.match(pageText(app), /이 조건을 계정에 저장하면 다른 기기에서도 이어서 볼 수 있어요/, '누른 뒤 한 번 묻는다');
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 3, '누른 동작은 탭에 먼저 반영됐다');
  app.click('studyConsentOpen');
  assert.match(app.root.querySelector('h1').textContent, /내 조건을 계정에 저장할까요/);
  assert.match(pageText(app), /Supabase, Inc\.\)의 싱가포르 서버예요\. 정보가 몽골 밖으로 옮겨져요/);
  assert.match(pageText(app), /Монгол хэлээр унших/, '몽골어 문장을 함께 둔다');
  const save = () => app.root.querySelector('[data-action="consentSave"]');
  assert.doesNotMatch(pageText(app), /계정 저장됨/, '동의 화면 위에는 준비 글의 「계정 저장됨」을 두지 않는다');
  assert.match(pageText(app), /나이를 고르면 저장할 수 있어요/, '저장 단추가 막힌 까닭을 알린다');
  assert.equal(save().getAttribute('aria-disabled'), 'true', '나이를 고르기 전에는 저장할 수 없다');
  app.click('consentAge', '[data-id="minor"]');
  assert.equal(save().getAttribute('aria-disabled'), 'true', '18세 미만은 보호자 확인 전에는 저장할 수 없다');
  assert.match(pageText(app), /보호자 확인을 누르면 저장할 수 있어요/);
  app.click('consentGuardian');
  assert.equal(app.root.querySelector('[data-action="consentGuardian"]').getAttribute('aria-checked'), 'true');
  assert.equal(save().getAttribute('aria-disabled'), null);
  app.click('consentSave');
  assert.ok(await until(() => app.studyRow.revision === 1), '서버가 받는다');
  assert.deepEqual({ ...app.studyRow.state.consent, at: 'x' }, { v: studyShape.CONSENT_VERSION, at: 'x', minor: true, guardian: true, lang: 'ko', base: 0 });
  assert.equal(app.studyRow.state.profile.topik, 3);
  assert.ok(await until(() => app.record(STUDY_KEY) === undefined || JSON.parse(app.record(STUDY_KEY)).topik === null), '서버가 받은 뒤 탭을 비운다');
  assert.match(pageText(app), /계정에 저장했어요/);
  app.click('nav', '[data-page=\"univ\"]'); app.click('nav', '[data-page=\"cond\"]');
  assert.match(pageText(app), /이 조건은 계정에 저장돼요/);
  app.click('studySet', '[data-key="topik"][data-id="5"]');
  assert.doesNotMatch(pageText(app), /아직 계정에 올라가지 않은 변경/, '정상으로 보내는 동안에는 올라가지 않았다고 알리지 않는다');
  assert.ok(await until(() => app.studyRow.state?.profile.topik === 5, 4000), '동의한 뒤의 고침은 계정 문서로 간다');
  app.click('nav', '[data-page="profile"]');
  assert.match(pageText(app), /「내 조건」 · 「다가오는 날」 · 고른 과정 · 서류 표시를 계정에 저장하고 있어요/);
  assert.doesNotMatch(pageText(app), /는 계정에 저장돼요\./, '저장 방식 칸에서 같은 말을 되풀이하지 않는다');
  app.setConfirmation(true);
  app.click('studyAccountDelete');
  assert.ok(await until(() => app.studyRow.state === null && app.studyRow.revision >= 3), '지우면 빈 행과 다음 판');
  assert.match(app.confirmations.at(-1), /지우고 동의를 거둬요/);
  assert.doesNotMatch(app.confirmations.at(-1), /백업/, '내려받는 백업에는 이 자료가 없다');
});

test('계정 저장 동의를 거부하면 이 탭에만 두고 다시 묻지 않으며, 서버가 꺼져 있으면 묻지 않고 탭 저장으로 계속 쓴다', async t => {
  const app = await boot(t, { signedIn: true, study: true });
  await settle();
  app.click('nav', '[data-page=\"univ\"]'); app.click('nav', '[data-page=\"cond\"]');
  app.click('studySet', '[data-key="topik"][data-id="2"]');
  app.click('consentRefuse');
  assert.match(pageText(app), /이 탭에만 둘게요/);
  app.click('studySet', '[data-key="topik"][data-id="4"]');
  assert.doesNotMatch(pageText(app), /이 조건을 계정에 저장하면/, '거부한 탭에서는 다시 묻지 않는다');
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 4);
  assert.equal(app.studyRow.saves, 0);
  const off = await boot(t, { signedIn: true, study: false });
  await settle();
  off.click('nav', '[data-page=\"univ\"]'); off.click('nav', '[data-page=\"cond\"]');
  off.click('studySet', '[data-key="topik"][data-id="1"]');
  assert.doesNotMatch(pageText(off), /이 조건을 계정에 저장하면/, '계정 저장이 쉬면 묻지 않는다');
  assert.equal(JSON.parse(off.record(STUDY_KEY)).topik, 1, '탭 저장으로 계속 쓴다');
});

test('계정에 저장된 조건과 이 탭에서 넣은 조건이 다르면 지우기 전에 어느 쪽을 쓸지 고르게 한다', async t => {
  const saved = studyShape.createStudyDocument({ ...studyProfile.createProfile(), topik: 5 }, { v: studyShape.CONSENT_VERSION, at: '2026-11-22T00:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 0 });
  const keep = await boot(t, { signedIn: true, study: true, studyState: saved, seed: studySeed('guest', { topik: 2 }) });
  assert.ok(await until(() => /이 탭에서 넣은 조건이 계정에 저장된 것과 달라요/.test(pageText(keep))), '고르라고 묻는다');
  assert.equal(JSON.parse(keep.record(STUDY_KEY)).topik, 2, '고르기 전에는 탭의 조건을 지우지 않는다');
  keep.click('studyUseAccount');
  assert.equal(JSON.parse(keep.record(STUDY_KEY) || '{"topik":null}').topik, null, '계정 것을 고르면 탭을 비운다');
  keep.click('nav', '[data-page="univ"]'); keep.click('nav', '[data-page="cond"]');
  assert.equal(keep.root.querySelector('button[data-action="studySet"][data-key="topik"][data-id="5"]').getAttribute('aria-pressed'), 'true', '계정의 조건을 보인다');
  assert.equal(keep.studyRow.saves, 0);

  const replace = await boot(t, { signedIn: true, study: true, studyState: saved, seed: studySeed('guest', { topik: 2 }) });
  assert.ok(await until(() => !!replace.root.querySelector('button[data-action="studyUseTab"]')));
  replace.click('studyUseTab');
  assert.ok(await until(() => replace.studyRow.state?.profile.topik === 2, 4000), '이 탭 것으로 바꾸면 계정 문서를 고친다');
  assert.equal(replace.studyRow.state.consent.base, 0, '동의 기록은 그대로 둔다');

  const same = await boot(t, { signedIn: true, study: true, studyState: saved, seed: studySeed('guest', { topik: 5 }) });
  assert.ok(await until(() => same.record(STUDY_KEY) === undefined || JSON.parse(same.record(STUDY_KEY)).topik === null), '같으면 묻지 않고 탭을 비운다');
  assert.doesNotMatch(pageText(same), /어느 쪽을 쓸까요/);
});

test('동의 저장이 서버에 닿지 않으면 동의 화면에 남아 까닭을 알리고 탭의 조건을 지키며, 다시 누르면 저장한다. 보내지 못한 변경이 남은 채 로그아웃을 확인하면 그 초안을 지운다', async t => {
  const app = await boot(t, { signedIn: true, study: true });
  await settle();
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studySet', '[data-key="topik"][data-id="4"]');
  app.click('studyConsentOpen');
  app.click('consentAge', '[data-id="adult"]');
  app.studyRow.failNext = 'NETWORK';
  app.click('consentSave');
  assert.ok(await until(() => /계정에 저장하지 못했어요/.test(pageText(app))), '실패를 알린다');
  assert.match(app.root.querySelector('h1').textContent, /내 조건을 계정에 저장할까요/, '동의 화면에 남는다');
  assert.equal(app.studyRow.state, null);
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 4, '탭의 조건은 그대로다');
  assert.ok(await until(() => !!app.root.querySelector('button[data-action="consentSave"]') && app.root.querySelector('button[data-action="consentSave"]').getAttribute('aria-disabled') === null));
  app.click('consentSave');
  assert.ok(await until(() => app.studyRow.revision === 1), '다시 누르면 저장한다');
  assert.ok(await until(() => /계정에 저장했어요/.test(pageText(app))));
  // 연결이 끊긴 채 고치면 보내지 못한 초안이 이 탭에 남는다. 로그아웃을 확인하면 그 초안을 지운다(공용 기기).
  const draftKeys = () => app.keys().filter((k) => k.startsWith('synk-path-study-account:'));
  app.studyRow.down = 'NETWORK';
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studySet', '[data-key="topik"][data-id="6"]');
  assert.ok(await until(() => draftKeys().length > 0), '보내지 못한 초안이 남아 있다');
  app.click('nav', '[data-page="profile"]');
  app.setConfirmation(true);
  app.click('accountSignOut');
  assert.ok(await until(() => app.providerSignOuts() === 1));
  assert.match(app.confirmations.at(-1), /로그아웃하면 이 변경은 지워져요/);
  assert.deepEqual(draftKeys(), [], '공용 기기에 성적 · 돈이 담긴 초안을 남기지 않는다');
  assert.equal(app.studyRow.state.profile.topik, 4, '보내지 못한 변경은 계정에 올라가지 않았다');
});

test('남은 초안을 고르기 전에 로그아웃하면 지워진다고 확인받고, 확인하지 않으면 로그아웃하지 않고 초안을 남긴다', async t => {
  const saved = studyShape.createStudyDocument({ ...studyProfile.createProfile(), topik: 5 }, { v: studyShape.CONSENT_VERSION, at: '2026-11-22T00:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 0 });
  // 다른 탭에서 끊긴 채 남은 두 초안(계정 판 1 위에서 고친 것). 둘 다 계정 것과 달라 고르기를 기다린다.
  const draft = (at, topik) => { const draftId = globalThis.crypto.randomUUID(); return ['synk-path-study-account:qa-account:draft:' + draftId, JSON.stringify({ version: 1, accountId: 'qa-account', draftId, createdAt: at, baseRevision: 1, state: studyShape.createStudyDocument({ ...studyProfile.createProfile(), topik }, saved.consent), pending: true })]; };
  const seed = { 'synk-path-study-consent-seen': 'qa-account', ...Object.fromEntries([draft('2026-11-21T09:00:00.000Z', 3), draft('2026-11-21T09:05:00.000Z', 4)]) };
  const app = await boot(t, { signedIn: true, study: true, studyState: saved, seed });
  const draftKeys = () => app.keys().filter((k) => k.startsWith('synk-path-study-account:') && k.includes(':draft:'));
  app.click('nav', '[data-page="profile"]');
  assert.ok(await until(() => /고르기 전에는 조건을 고칠 수 없어요/.test(pageText(app))), '고르기를 기다린다');
  assert.equal(draftKeys().length, 2);
  app.setConfirmation(false);
  app.click('accountSignOut');
  assert.ok(await until(() => app.confirmations.length > 0));
  assert.match(app.confirmations.at(-1), /로그아웃하면 이 변경은 지워져요/);
  await settle();
  assert.equal(app.providerSignOuts(), 0, '확인하지 않으면 로그아웃하지 않는다');
  assert.equal(draftKeys().length, 2, '초안을 남긴다');
  app.setConfirmation(true);
  app.click('accountSignOut');
  assert.ok(await until(() => app.providerSignOuts() === 1));
  assert.ok(await until(() => draftKeys().length === 0), '확인하면 공용 기기에 초안을 남기지 않는다');
  assert.equal(app.studyRow.state.profile.topik, 5, '고르지 않은 초안은 계정에 올라가지 않았다');
});

test('동의 화면 둘레 안내: 남은 초안 고르기, 막힘, 불러오는 중, 연결 오류, 서버 쉼을 저마다 알린다', () => {
  const html = consentUi.renderStudyNotices({ lang: 'ko', drafts: true });
  assert.match(html, /data-action="studyDraftAccount"/); assert.match(html, /data-action="studyDraftPick"/);
  const set = (view) => consentUi.renderStudyAccountSettings({ lang: 'ko', ...view }).replace(/<[^>]+>/g, ' ');
  assert.match(set({ phase: 'choose' }), /고르기 전에는 조건을 고칠 수 없어요/);
  assert.match(set({ phase: 'loading', store: 'wait' }), /불러오는 중이에요/);
  assert.match(set({ phase: 'error', store: 'blocked' }), /지금 불러오지 못했어요/);
  assert.match(consentUi.renderStudyAccountSettings({ lang: 'ko', phase: 'error', store: 'blocked' }), /data-action="studyAccountRetry"/);
  assert.match(set({ phase: 'paused', store: 'tab', errorCode: 'NETWORK' }), /연결을 확인하고 다시 시도해 주세요/);
  assert.equal(consentUi.renderStudyAccountSettings({ lang: 'ko', phase: 'paused', store: 'tab', errorCode: 'PATH_STUDY_UNAVAILABLE' }), '', '서버가 아직 열지 않았으면 칸을 두지 않는다');
  assert.match(consentUi.renderStudyConsent({ lang: 'ko', minor: null }), /data-fold="consent-mn"/, '몽골어 접이는 다시 그려도 펼친 채다');
});

test('이 탭에서 동의를 확인한 학생이 새로 고쳤을 때 계정을 못 불러오면 탭으로 돌아가지 않고 고침을 막으며, 다시 시도로 받으면 탭과 견준다', async t => {
  const saved = studyShape.createStudyDocument({ ...studyProfile.createProfile(), topik: 5 }, { v: studyShape.CONSENT_VERSION, at: '2026-11-22T00:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 0 });
  const app = await boot(t, { signedIn: true, study: true, studyState: saved, studyLoadDown: 'NETWORK', seed: { 'synk-path-study-consent-seen': 'qa-account', ...studySeed('qa-account', { topik: 2 }) } });
  await settle();
  assert.equal(app.record('synk-path-study-consent-seen'), 'qa-account', '불러오는 동안 「동의 확인」을 지우지 않는다');
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  assert.match(pageText(app), /계정에 저장한 조건을 지금 불러오지 못했어요/);
  assert.match(pageText(app), /지금 불러오지 못해 고칠 수 없어요/, '저장 안내 줄도 막힘을 알린다');
  assert.doesNotMatch(pageText(app), /이 조건은 이 탭에만 저장돼요|계정에 저장하면 다른 기기에서도/);
  app.click('studySet', '[data-key="topik"][data-id="6"]');
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 2, '막힌 동안 고침이 탭으로 가지 않는다');
  assert.match(app.announcer.textContent, /지금 불러오지 못해 고칠 수 없어요/, '바꾼 것처럼 알리지 않고 막힌 까닭을 알린다');
  assert.equal(app.studyRow.saves, 0);
  app.studyRow.loadDown = null;
  app.click('studyAccountRetry');
  assert.ok(await until(() => /이 탭에서 넣은 조건이 계정에 저장된 것과 달라요/.test(pageText(app))), '다시 시도로 받은 뒤에도 탭과 견주어 고르게 한다');
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 2, '고르기 전에는 탭을 지우지 않는다');
});

test('PATH 앱 원천에는 제어 문자가 없다(정규식의 \\b가 백스페이스로 바뀌는 일 따위)', () => {
  for (const name of ['app.mjs', 'consent-ui.mjs', 'study-account.mjs', 'study-shape.mjs', 'study-ui.mjs', 'channel-ui.mjs', 'path-ui.mjs', 'account.mjs']) {
    const text = readFileSync(new URL('./' + name, import.meta.url), 'utf8');
    assert.equal(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text), false, name);
  }
});

test('「이 탭에만 두기」는 새로 고쳐도 다시 묻지 않는다', async t => {
  const app = await boot(t, { signedIn: true, study: true, seed: { 'synk-path-study-consent-refused': 'qa-account' } });
  await settle();
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studySet', '[data-key="topik"][data-id="3"]');
  assert.doesNotMatch(pageText(app), /이 조건을 계정에 저장하면/);
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 3);
});

test('다른 곳에서 지워진 뒤 오래된 탭에서 조건을 누르면 앞의 「계정에 저장했어요」를 지우고, 누른 조건만 이 탭에 남기며 다시 묻지 않는다', async t => {
  const app = await boot(t, { signedIn: true, study: true });
  await settle();
  app.click('nav', '[data-page=\"univ\"]'); app.click('nav', '[data-page=\"cond\"]');
  app.click('studySet', '[data-key="topik"][data-id="3"]');
  app.click('studyConsentOpen');
  app.click('consentAge', '[data-id="adult"]');
  app.click('consentSave');
  assert.ok(await until(() => app.studyRow.revision === 1), '서버가 받는다');
  assert.match(pageText(app), /계정에 저장했어요/);
  app.click('studySet', '[data-key="education"][data-id="expected"]');
  assert.ok(await until(() => app.studyRow.state?.profile.education === 'expected', 4000));
  // 다른 기기에서 지움: 빈 행과 다음 판
  app.studyRow.state = null; app.studyRow.revision++;
  const gone = app.studyRow.revision;
  app.click('studySet', '[data-key="topik"][data-id="4"]');
  assert.ok(await until(() => /다른 곳에서 지워졌어요/.test(pageText(app)), 4000), '지워졌다고 알린다');
  assert.doesNotMatch(pageText(app), /계정에 저장했어요/, '앞의 저장 알림은 남지 않는다');
  assert.equal(app.studyRow.state, null, '계정에 다시 생기지 않는다');
  assert.equal(app.studyRow.revision, gone);
  const tab = JSON.parse(app.record(STUDY_KEY));
  assert.equal(tab.topik, 4, '누른 조건은 이 탭에 남는다');
  assert.equal(tab.education, null, '지워진 계정의 조건은 탭으로 되살리지 않는다');
  assert.doesNotMatch(pageText(app), /이 조건을 계정에 저장하면/, '동의를 거둔 뒤라 다시 묻지 않는다');
  app.click('studySet', '[data-key="topik"][data-id="5"]');
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 5, '그 뒤 고침도 탭에 남는다');
  assert.doesNotMatch(pageText(app), /이 조건을 계정에 저장하면/);
  assert.equal(app.studyRow.state, null);
});

test('다른 곳에서 이미 지워진 오래된 탭에서 「지우기」를 누르면 「지웠어요」 하나만 알리고 「다른 곳에서 지워졌어요」를 따로 남기지 않는다', async t => {
  const app = await boot(t, { signedIn: true, study: true });
  await settle();
  app.click('nav', '[data-page=\"univ\"]'); app.click('nav', '[data-page=\"cond\"]');
  app.click('studySet', '[data-key="topik"][data-id="3"]');
  app.click('studyConsentOpen');
  app.click('consentAge', '[data-id="adult"]');
  app.click('consentSave');
  assert.ok(await until(() => app.studyRow.revision === 1), '서버가 받는다');
  // 다른 기기에서 지우고, 그 뒤로도 판이 더 올라갔다
  app.studyRow.state = null; app.studyRow.revision += 3;
  app.click('nav', '[data-page="profile"]');
  app.setConfirmation(true);
  app.click('studyAccountDelete');
  assert.ok(await until(() => /유학 준비 자료를 지웠어요/.test(pageText(app)), 4000), '지웠다고 알린다');
  await settle();
  app.click('nav', '[data-page=\"univ\"]'); app.click('nav', '[data-page=\"cond\"]');
  assert.doesNotMatch(pageText(app), /다른 곳에서 지워졌어요/, '같은 일을 두 번 알리지 않는다');
  assert.equal(app.studyRow.state, null);
});


// ── 서류 번역 초안(2026-11-24). 이름 · 번호는 지어낸 값이다. ──
function fakeTranslateServer({ translateStatus = 'done', checkStatus = 'done', compared = true } = {}) {
  const calls = [];
  const server = async (body, owner) => {
    calls.push(structuredClone(body));
    const head = { ok: true, scope: 'synk-path', action: body.action, prompt: 'path-translate-v1', accountId: owner, remaining: 8 };
    if (body.action === 'translate') {
      if (translateStatus !== 'done') return { ...head, status: translateStatus, remaining: translateStatus === 'limit' ? 0 : 8, lines: [] };
      return { ...head, status: 'done', lines: body.lines.map((line, i) => ({ i, ko: i === 0 ? '<script>alert(1)</script> 졸업증명서' : i === 1 ? '성명: 바타인 테무렌(Батын Тэмүүлэн)' : line.includes('⟦R1⟧') ? '등록번호: ⟦R1⟧' : '졸업 연도: 2026년 6월 16일', flag: i === 1 ? 'name' : 'none' })) };
    }
    if (checkStatus !== 'done') return { ...head, status: checkStatus, remaining: 3, lines: [] };
    // 대조 원장은 따로 센다: 화면의 「오늘 N장 더」(초안 8)이 이 3으로 바뀌면 안 된다.
    return { ...head, status: 'done', remaining: 3, compared, lines: body.lines.map((_, i) => ({ i, back: i === 3 ? 'Төгссөн он: 2026 оны 6 сарын 16' : 'Тест мөр', verdict: i === 3 ? 'differs' : 'same', reason: i === 3 ? 'meaning' : 'none' })) };
  };
  return { server, calls };
}
async function openTranslate(t, options = {}) {
  const real = studyData.programsFor(studyData.PROGRAMS, true);
  const app = await boot(t, { raw: studyGoalDocument(), programs: real, ...options });
  app.click('nav', '[data-page="univ"]');
  clickUnivOpen(app, 'wku-ug');
  app.click('pathPick', '[data-id="wku-ug"]');
  app.click('nav', '.sx-link[data-page="prepare"]');
  app.click('nav', '[data-page="path"]');
  return app;
}
const PASTE = 'БҮРЭН ДУНД БОЛОВСРОЛЫН ГЭРЧИЛГЭЭ\nОвог нэр: Батын Тэмүүлэн\nРегистрийн дугаар: УБ01234567\nТөгссөн он: 2026 оны 6 сарын 15';
function fillTranslate(app, { age = 'adult', agree = true, text = PASTE } = {}) {
  const area = app.root.querySelector('#tr-text');
  area.value = text; app.event('input', area);
  const radio = app.root.querySelector(`input[data-action="trAge"][value="${age}"]`);
  radio.checked = true; app.event('change', radio);
  if (age === 'teen') { const g = app.root.querySelector('#tr-guardian'); g.checked = true; app.event('change', g); }
  if (agree && age !== 'under14') { const a = app.root.querySelector('#tr-agree'); a.checked = true; app.event('change', a); }
}

test('번역 초안: 졸업 · 성적증명서 줄에만 단추가 있고, 손님은 로그인 안내만 본다', async t => {
  const app = await openTranslate(t);
  selectAdmissionField(app, 'visaApplicationCountry', 'MN');
  assert.match(app.announcer.textContent, /비자 서류는 국적과 비자 신청 국가를 모두 몽골로 고르면 보여요/, '일정 칸을 바꾸면 바뀐 상태를 읽어 준다');
  selectAdmissionField(app, 'nationality', 'MN');
  assert.match(app.announcer.textContent, /비자 서류도 함께 보여요/);
  const ids = app.root.querySelectorAll('button[data-action="trOpen"]').map(b => b.getAttribute('data-id'));
  assert.deepEqual(ids.sort(), ['visa-d2-school', 'wku-ug-grad', 'wku-ug-transcript']);
  app.click('trOpen', '[data-id="wku-ug-grad"]');
  assert.match(app.root.querySelector('h1').textContent, /졸업\(예정\)증명서/);
  assert.match(pageText(app), /SYNK ID로 로그인하면 번역 초안을 만들 수 있어요/);
  assert.equal(app.root.querySelector('#tr-text'), null, '손님에게는 붙여 넣기 칸이 없다');
  app.click('trLeave');
  assert.match(app.root.querySelector('h1').textContent, /원광대학교 학부/);
});

test('번역 초안: 나이 · 동의 전에는 보내지 않고, 만 14세 미만은 막는다', async t => {
  const { server, calls } = fakeTranslateServer();
  const app = await openTranslate(t, { signedIn: true, translateServer: server });
  app.click('trOpen', '[data-id="wku-ug-grad"]');
  assert.match(pageText(app), /Anthropic\(미국\)/);
  assert.match(pageText(app), /Google\(미국\)/);
  assert.match(pageText(app), /SYNK는 보낸 글과 초안을 저장하지 않아요/);
  assert.equal(app.root.querySelector('button[data-action="trSend"]').disabled, true);
  fillTranslate(app, { age: 'under14', agree: false });
  assert.match(pageText(app), /만 14세 미만은 이 기능을 쓸 수 없어요/);
  assert.equal(app.root.querySelector('#tr-agree'), null);
  assert.equal(app.root.querySelector('button[data-action="trSend"]').disabled, true);
  const teen = app.root.querySelector('input[data-action="trAge"][value="teen"]');
  teen.checked = true; app.event('change', teen);
  const agree = app.root.querySelector('#tr-agree'); agree.checked = true; app.event('change', agree);
  assert.equal(app.root.querySelector('button[data-action="trSend"]').disabled, true, '보호자 확인 전');
  const g = app.root.querySelector('#tr-guardian'); g.checked = true; app.event('change', g);
  assert.equal(app.root.querySelector('button[data-action="trSend"]').disabled, false);
  assert.equal(calls.length, 0);
});

test('번역 초안: 보내면 등록번호를 가리고, 초안 띠 · 안내 · 걸린 줄의 까닭을 보이며, 모델 글은 글로만 보인다', async t => {
  const { server, calls } = fakeTranslateServer();
  const app = await openTranslate(t, { signedIn: true, translateServer: server });
  app.click('trOpen', '[data-id="wku-ug-grad"]');
  fillTranslate(app);
  app.click('trSend');
  await settle();
  assert.equal(calls.length, 2, '번역 뒤 대조를 이어서 보낸다');
  assert.equal(app.document.activeElement?.getAttribute('id'), 'tr-title', '초안이 나온 뒤 대조가 다시 그려도 초점은 쪽 제목에 남는다');
  assert.equal(calls[0].action, 'translate');
  assert.ok(!JSON.stringify(calls).includes('УБ01234567'), '등록번호는 앱에서 가려 보낸다');
  assert.equal(calls[0].lines[2], 'Регистрийн дугаар: ⟦R1⟧');
  assert.deepEqual(calls[0].consent, { v: 1, age: 'adult', guardian: false, lang: 'ko' });
  assert.equal(calls[1].action, 'check');
  assert.deepEqual(calls[1].drafts.slice(2, 3), ['등록번호: ⟦R1⟧'], '대조에는 가린 초안을 보낸다');
  const text = pageText(app);
  assert.match(text, /번역 초안 — 번역본이 아니에요/);
  assert.match(text, /Орчуулгын ноорог — албан ёсны орчуулга биш/);
  assert.match(text, /번역자가 원문과 대조해 고치고 번역자 확인서를 붙여 내요/);
  assert.match(text, /비자 서류의 공식 접수는 본인이 KVAC에 하거나 등록 행정사에게 맡겨요/);
  assert.match(text, /이 서류를 내는 곳의 번역 규칙/);
  assert.match(text, /Регистрийн дугаар: УБ01234567/, '원문 칸은 되돌려 보인다');
  assert.match(text, /등록번호: УБ01234567/, '초안 칸도 되돌린다');
  assert.match(text, /이름은 여권의 영문 철자로 맞추세요/);
  assert.match(text, /다시 옮긴 글의 뜻이 원문과 달라요/);
  assert.match(text, /숫자가 원문과 달라요/);
  assert.match(text, /뜻이 달라 보이는 줄 1곳/);
  assert.match(text, /<script>alert\(1\)<\/script> 졸업증명서/, '모델 글은 글자로 보인다');
  assert.equal(app.root.querySelectorAll('script').length, 0);
  assert.match(text, /오늘 8장 더 만들 수 있어요/);
  app.click('trFlagged');
  assert.equal(app.root.querySelectorAll('li.sx-tr-row').length, 3, '확인할 줄만 보기(원문에 없는 숫자 1 · 이름 줄 · 숫자와 뜻이 다른 줄)');
  app.click('trDownload');
  assert.match(app.downloads.at(-1).filename, /^번역초안_졸업증명서_\d{4}-\d{2}-\d{2}\.txt$/);
  app.setConfirmation(true);
  app.click('trLeave');
  assert.match(app.confirmations.at(-1), /초안이 지워져요/);
  app.click('trOpen', '[data-id="wku-ug-grad"]');
  assert.equal(app.root.querySelector('#tr-text').value, '', '떠나면 원문과 초안을 지운다');
});

test('번역 초안: 비자 줄만 서류 종류를 고르고, 복사 표시는 새 초안에 남지 않으며, 처리방침은 번역 문단으로 간다', async t => {
  const { server, calls } = fakeTranslateServer();
  const app = await openTranslate(t, { signedIn: true, translateServer: server });
  app.click('trOpen', '[data-id="wku-ug-grad"]');
  assert.equal(app.root.querySelector('input[data-action="trKind"]'), null, '대학 서류 줄은 연 줄이 종류를 정한다');
  assert.ok(app.root.querySelectorAll('a').some((a) => a.getAttribute('href') === 'https://synk.im/privacy/#path-translate'), '처리방침 링크는 번역 초안 문단으로 간다');
  fillTranslate(app);
  app.click('trSend');
  await settle();
  app.click('trCopy');
  await settle();
  assert.match(pageText(app), /초안을 복사했어요|복사하지 못했어요/);
  app.click('trEdit');
  app.click('trSend');
  await settle();
  assert.doesNotMatch(pageText(app), /초안을 복사했어요|복사하지 못했어요/, '새 초안에는 앞 초안의 복사 표시가 없다');
  app.click('trLeave');
  selectMongolianVisaGuide(app);
  app.click('trOpen', '[data-id="visa-d2-school"]');
  const radio = app.root.querySelector('input[data-action="trKind"][value="transcript"]');
  assert.ok(radio, '비자 줄은 졸업 · 성적증명서를 함께 가리켜 종류를 고른다');
  radio.checked = true; app.event('change', radio);
  fillTranslate(app);
  app.click('trSend');
  await settle();
  assert.equal(calls.filter((c) => c.action === 'translate').at(-1).kind, 'transcript');
});

test('번역 초안: 대조가 끝나 다시 그려도 초점이 같은 탭 · 같은 언어 단추에 남는다', async t => {
  for (const [what, selector, pickAt] of [
    ['English 단추', 'button[data-action="setLang"][data-id="en"]', 0],
    ['서류 메뉴(위 · 아래에 같은 단추)', 'button[data-action="nav"][data-page="path"]', 1],
    ['초안 단추', 'button[data-action="trCopy"]', 0],
  ]) {
    const { server } = fakeTranslateServer();
    let release = null;
    const gate = new Promise(resolve => { release = resolve; });
    const held = async (body, owner) => { if (body.action === 'check') await gate; return server(body, owner); };
    const app = await openTranslate(t, { signedIn: true, translateServer: held });
    app.click('trOpen', '[data-id="wku-ug-grad"]');
    fillTranslate(app);
    app.click('trSend');
    await settle();
    const buttons = app.root.querySelectorAll(selector);
    assert.ok(buttons.length > pickAt, `${what}이 있다`);
    buttons[pickAt].focus();
    release();
    await settle();
    const now = app.document.activeElement;
    assert.equal(now?.getAttribute('data-action'), buttons[pickAt].getAttribute('data-action'), what);
    assert.equal(now?.getAttribute('data-page'), buttons[pickAt].getAttribute('data-page'), what);
    assert.equal(now?.getAttribute('data-id'), buttons[pickAt].getAttribute('data-id'), what);
    assert.equal(app.root.querySelectorAll(selector).indexOf(now), pickAt, `${what}: 위아래에 같은 단추가 있어도 누르던 자리`);
  }
});

test('번역 초안: 손님이 로그인하고 돌아오면 같은 서류의 번역 쪽을 열고, 글 · 동의는 남기지 않는다', async t => {
  const KEY = 'synk-path-translate-return';
  const guest = await openTranslate(t);
  guest.click('trOpen', '[data-id="wku-ug-grad"]');
  guest.click('accountSignIn');
  const kept = guest.record(KEY);
  assert.deepEqual(Object.keys(JSON.parse(kept)).sort(), ['at', 'id'], '서류 줄 id와 누른 때만 둔다');
  assert.equal(JSON.parse(kept).id, 'wku-ug-grad');
  await settle();
  assert.equal(guest.record(KEY), undefined, '로그인이 시작되지 않으면 지운다');
  const seed = Object.fromEntries(guest.keys().map(key => [key, guest.record(key)]));
  const real = studyData.programsFor(studyData.PROGRAMS, true);
  const comeBack = (value, extra = {}) => boot(t, { raw: studyGoalDocument(), programs: real, signedIn: true, seed: { ...seed, [KEY]: value }, ...extra });

  const back = await comeBack(JSON.stringify({ id: 'wku-ug-grad', at: Date.now() - 1000 }));
  await settle();
  assert.match(back.root.querySelector('h1').textContent, /졸업\(예정\)증명서/);
  assert.equal(back.root.querySelector('#tr-text').value, '', '글은 남기지 않는다');
  assert.equal(back.root.querySelector('#tr-agree'), null, '동의는 다시 받는다');
  assert.equal(back.document.activeElement?.getAttribute('id'), 'tr-title', '돌아오면 쪽 제목에 초점');
  assert.equal(back.record(KEY), undefined, '한 번만 쓴다');

  const visaBack = await comeBack(JSON.stringify({ id: 'visa-d2-school', at: Date.now() }));
  await settle();
  visaBack.notifyStatus();
  assert.ok(visaBack.root.querySelector('#tr-text'), '계정 상태가 갱신된 뒤에도 같은 비자 서류에서 번역을 이어간다');
  assert.equal(visaBack.root.querySelector('#tr-text').value, '');
  assert.match(pageText(visaBack), /국적과 신청 국가에 따라/);
  visaBack.click('trLeave');
  assert.equal(visaBack.root.querySelector('button[data-id="visa-d2-school"]'), null, '국적과 신청 국가 선택은 이어받지 않는다');

  const wrongVisa = await comeBack(JSON.stringify({ id: 'visa-d4-school', at: Date.now() }));
  await settle();
  assert.equal(wrongVisa.root.querySelector('#tr-text'), null, '현재 준비하는 비자에 해당하는 서류만 복원한다');

  for (const [what, value] of [['10분이 지난 값', JSON.stringify({ id: 'wku-ug-grad', at: Date.now() - 11 * 60 * 1000 })], ['앞선 시각', JSON.stringify({ id: 'wku-ug-grad', at: Date.now() + 60 * 60 * 1000 })], ['번역 단추가 없는 서류', JSON.stringify({ id: 'wku-ug-passport', at: Date.now() })], ['깨진 값', '{"id":']]) {
    const app = await comeBack(value);
    await settle();
    assert.equal(app.root.querySelector('#tr-text'), null, what);
    assert.equal(app.record(KEY), undefined, `${what}은 지운다`);
  }
  // 계정 조건을 읽는 동안에는 열지 않고 기다린다. 그사이 다른 쪽에 다녀오면 「오늘」로 와도 끌고 가지 않는다.
  for (const [what, moves] of [['그대로 기다림', []], ['「오늘」을 다시 누름', ['today']], ['채널에 다녀옴', ['channels', 'today']], ['내 정보에 다녀옴', ['profile', 'today']]]) {
    let loaded = null;
    const app = await comeBack(JSON.stringify({ id: 'wku-ug-grad', at: Date.now() }), { study: true, studyGate: new Promise(resolve => { loaded = resolve; }) });
    await settle();
    assert.equal(app.root.querySelector('#tr-text'), null, `${what}: 읽는 동안은 열지 않는다`);
    assert.ok(app.record(KEY), `${what}: 읽는 동안은 남긴다`);
    const stay = !moves.some(page => page !== 'today');
    for (const page of moves) { if (page === 'channels') openChannels(app); else app.click('nav', `[data-page="${page}"]`); }
    loaded();
    await settle();
    assert.equal(!!app.root.querySelector('#tr-text'), stay, what);
    if (!stay) { app.click('nav', '[data-page="today"]'); assert.equal(app.root.querySelector('#tr-text'), null, `${what}: 「오늘」을 다시 눌러도`); }
    assert.equal(app.record(KEY), undefined, `${what}: 남기지 않는다`);
  }
  // 계정에 글이 없어 「나」 쪽이 저절로 열린 채 로그아웃하면(공용 기기) 다음 사람에게 남기지 않는다.
  const leaving = await comeBack(JSON.stringify({ id: 'wku-ug-grad', at: Date.now() }), { emptyAccount: true });
  await settle();
  assert.ok(leaving.record(KEY), '저절로 열린 쪽에서는 남긴다');
  leaving.click('accountSignOut');
  await settle();
  assert.equal(leaving.providerSignOuts(), 1);
  assert.equal(leaving.record(KEY), undefined, '로그아웃하면 지운다');
  assert.equal(leaving.root.querySelector('#tr-title'), null, '로그아웃한 화면에 번역 쪽이 열리지 않는다');
  const noProgram = await boot(t, { raw: studyGoalDocument(), programs: real, signedIn: true, seed: { [KEY]: JSON.stringify({ id: 'wku-ug-grad', at: Date.now() }) } });
  await settle();
  assert.equal(noProgram.root.querySelector('#tr-text'), null, '고른 과정이 없으면 열지 않는다');
  const cancelled = await boot(t, { raw: studyGoalDocument(), programs: real, seed: { ...seed, [KEY]: JSON.stringify({ id: 'wku-ug-grad', at: Date.now() }) } });
  await settle();
  assert.equal(cancelled.record(KEY), undefined, '로그인을 그만두고 손님으로 돌아오면 지운다');
});

test('번역 초안: 로그인 뒤 돌아온 비자 서류에서 「새로 쓰기」를 눌러도 내 길로 튕기지 않는다', async t => {
  const KEY = 'synk-path-translate-return';
  const guest = await openTranslate(t);
  guest.click('trOpen', '[data-id="wku-ug-grad"]');
  guest.click('accountSignIn');
  await settle();
  const seed = Object.fromEntries(guest.keys().map(key => [key, guest.record(key)]));
  const real = studyData.programsFor(studyData.PROGRAMS, true);
  const { server, calls } = fakeTranslateServer();
  const app = await boot(t, { raw: studyGoalDocument(), programs: real, signedIn: true, translateServer: server, seed: { ...seed, [KEY]: JSON.stringify({ id: 'visa-d2-school', at: Date.now() }) } });
  await settle();
  assert.ok(app.root.querySelector('#tr-text'), '로그인 복귀로 비자 서류의 번역 쪽이 열린다');
  fillTranslate(app);
  app.click('trSend');
  await settle();
  assert.equal(calls.filter(c => c.action === 'translate').length, 1);
  assert.match(pageText(app), /번역 초안 — 번역본이 아니에요/);
  app.setConfirmation(true);
  app.click('trFresh');
  assert.match(app.confirmations.at(-1) || '', /붙여 넣은 글과 초안을 모두 지울까요/);
  const area = app.root.querySelector('#tr-text');
  assert.ok(area, '내 길로 튕기지 않고 같은 비자 서류의 붙여 넣기 칸에 남는다');
  assert.equal(area.value, '', '글과 초안은 지운다');
  assert.equal(app.document.activeElement, area, '붙여 넣기 칸에 초점');
  assert.match(pageText(app), /국적과 신청 국가에 따라/);
  assert.doesNotMatch(pageText(app), /번역 초안 — 번역본이 아니에요/);
  app.notifyStatus();
  assert.ok(app.root.querySelector('#tr-text'), '같은 계정의 상태 갱신 뒤에도 남는다');
});

test('번역 초안: 한도 · 쉼 · 대조 실패를 알리고, 계정이 바뀌면 지운다', async t => {
  const limit = fakeTranslateServer({ translateStatus: 'limit' });
  const app = await openTranslate(t, { signedIn: true, translateServer: limit.server });
  app.click('trOpen', '[data-id="wku-ug-transcript"]');
  fillTranslate(app);
  app.click('trSend');
  await settle();
  assert.match(pageText(app), /오늘 만들 수 있는 10장을 다 썼어요/);
  assert.match(pageText(app).split('한국어 초안 만들기')[1] || '', /오늘 만들 수 있는 10장을 다 썼어요/, '실패 알림은 보내기 단추 바로 아래에 그린다');
  assert.equal(app.root.querySelector('#tr-text').value, PASTE, '붙여 넣은 글은 남긴다');
  const off = await openTranslate(t, { signedIn: true });
  off.click('trOpen', '[data-id="wku-ug-grad"]');
  fillTranslate(off);
  off.click('trSend');
  off.setConfirmation(false);
  off.click('trLeave');
  assert.match(off.confirmations.at(-1) || '', /초안을 만드는 중이에요/, '만드는 중에 떠나면 먼저 묻는다');
  assert.ok(off.root.querySelector('#tr-text'), '「아니요」면 그 쪽에 남는다');
  off.setConfirmation(true);
  await settle();
  assert.match(pageText(off), /번역 초안은 잠시 쉬어요/);
  const checkFail = fakeTranslateServer({ checkStatus: 'unavailable' });
  const third = await openTranslate(t, { signedIn: true, translateServer: checkFail.server });
  third.click('trOpen', '[data-id="wku-ug-grad"]');
  fillTranslate(third);
  third.click('trSend');
  await settle();
  assert.match(pageText(third), /다시 옮겨 비교하지 못했어요\. 초안은 이 화면에 남아 있으니 원문과 직접 비교해 보세요/);
  assert.match(pageText(third), /번역 초안 — 번역본이 아니에요/);
  third.switchOwner('other-account');
  await settle();
  third.notifyStatus();
  assert.doesNotMatch(pageText(third), /번역 초안 — 번역본이 아니에요/, '계정이 바뀌면 초안을 지운다');
});

// ── 서류 점검(2026-11-25). 이름 · 학교는 지어낸 값이다. ──
function fakeDocCheckServer({ status = 'done', gate = null } = {}) {
  const calls = [];
  const server = async (body, owner) => {
    calls.push(structuredClone(body));
    if (gate) await gate;
    const head = { ok: true, scope: 'synk-path', action: 'doc_check', prompt: 'path-doc-check-v1', accountId: owner };
    if (status !== 'done') return { ...head, status, remaining: status === 'limit' ? 0 : 9, items: [] };
    return { ...head, status: 'done', remaining: 9, items: docCheck.docCheckItems(body.doc).map((it, i) => ({ key: it.key, lines: i === 0 ? [0] : i === 2 ? [2] : [] })) };
  };
  return { server, calls };
}
function fillDocCheck(app, { age = 'adult', agree = true, text = PASTE } = {}) {
  const area = app.root.querySelector('#dc-text');
  area.value = text; app.event('input', area);
  const radio = app.root.querySelector(`input[data-action="dcAge"][value="${age}"]`);
  radio.checked = true; app.event('change', radio);
  if (age === 'teen') { const g = app.root.querySelector('#dc-guardian'); g.checked = true; app.event('change', g); }
  if (agree && age !== 'under14') { const a = app.root.querySelector('#dc-agree'); a.checked = true; app.event('change', a); }
}

test('서류 점검: 대학 서류 줄마다 단추가 있고 비자 줄에는 없다. 글을 받지 않는 서류는 조건만 보인다', async t => {
  const app = await openTranslate(t);
  const ids = app.root.querySelectorAll('button[data-action="dcOpen"]').map(b => b.getAttribute('data-id'));
  assert.deepEqual(ids.sort(), docsData.PROGRAM_DOCS['wku-ug'].docs.map(d => d.id).sort());
  app.click('dcOpen', '[data-id="wku-ug-bank"]');
  assert.match(app.root.querySelector('h1').textContent, /재정능력 입증서류/);
  assert.equal(app.root.querySelector('#dc-text'), null);
  assert.equal(app.root.querySelector('button[data-action="dcSend"]'), null);
  const first = app.root.querySelector('#dc-m-0');
  first.checked = true; app.event('change', first);
  app.click('setLang', '[data-id="en"]');
  assert.equal(app.root.querySelector('#dc-m-0').checked, false, '문장 수가 다른 언어의 줄로 표시를 옮기지 않는다');
  app.click('setLang', '[data-id="ko"]');
  assert.equal(app.root.querySelector('#dc-m-0').checked, true, '돌아오면 누른 표시가 그대로다');
  app.click('dcLeave');
  assert.equal(app.confirmations.length, 0, '표시만 있으면 묻지 않고 나간다');
  app.click('dcOpen', '[data-id="wku-ug-bank"]');
  assert.equal(app.root.querySelector('#dc-m-0').checked, false, '나가면 표시가 사라진다');
});

test('서류 점검: 나이 · 동의 전에는 보내지 않고, 등록번호를 가려 보내며, 찾은 줄은 붙여 넣은 글 그대로 보인다', async t => {
  const { server, calls } = fakeDocCheckServer();
  const app = await openTranslate(t, { signedIn: true, translateServer: server });
  app.click('dcOpen', '[data-id="wku-ug-grad"]');
  assert.equal(app.root.querySelector('button[data-action="dcSend"]').disabled, true);
  assert.doesNotMatch(pageText(app), /Google|Gemini/);
  fillDocCheck(app, { age: 'under14', agree: false });
  assert.match(pageText(app), /만 14세 미만은 이 기능을 쓸 수 없어요/);
  fillDocCheck(app, { age: 'teen' });
  assert.equal(app.root.querySelector('button[data-action="dcSend"]').disabled, false);
  app.click('dcSend');
  await settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, 'doc_check');
  assert.equal(calls[0].doc, 'wku-ug-grad');
  assert.deepEqual(calls[0].consent, { v: 1, age: 'teen', guardian: true, lang: 'ko' });
  assert.ok(!JSON.stringify(calls[0]).includes('УБ01234567'), '등록번호는 보내지 않는다');
  assert.equal(app.document.activeElement?.getAttribute('id'), 'dc-result', '결과 제목에 초점');
  const text = pageText(app);
  assert.match(text, /Регистрийн дугаар: УБ01234567/, '내 화면에는 붙여 넣은 줄 그대로');
  assert.match(text, /대학이나 비자신청센터\(KVAC\)의 확인이 아니에요/);
  assert.match(text, /오늘 9번 더 찾을 수 있어요/);
  for (const key of app.keys()) assert.doesNotMatch(String(app.record(key)), /УБ01234567|Тэмүүлэн/, `${key}에 글을 남기지 않는다`);
  app.setConfirmation(false);
  app.click('dcLeave');
  assert.match(app.confirmations.at(-1), /찾은 줄과 붙여 넣은 글이 지워져요/);
  assert.ok(app.root.querySelector('#dc-result'), '「아니요」면 그 쪽에 남는다');
  app.click('dcEdit');
  assert.equal(app.root.querySelector('#dc-text').value, PASTE);
  app.click('dcSend');
  await settle();
  app.click('dcFresh');
  assert.equal(app.root.querySelector('#dc-text').value, '');
  assert.equal(app.root.querySelector('button[data-action="dcSend"]').disabled, true, '동의를 다시 받는다');
});

test('서류 점검: 몽골어가 아닌 글도 받고, 길이가 어긋나면 보내지 않고 칸에서 알린다', async t => {
  const { server, calls } = fakeDocCheckServer();
  const app = await openTranslate(t, { signedIn: true, translateServer: server });
  app.click('dcOpen', '[data-id="wku-ug-transcript"]');
  fillDocCheck(app, { text: '짧다' });
  app.click('dcSend');
  assert.equal(calls.length, 0);
  assert.match(pageText(app), /글이 너무 짧아요/);
  assert.equal(app.root.querySelector('#dc-text').getAttribute('aria-invalid'), 'true');
  fillDocCheck(app, { text: 'Academic transcript\nMade-up school No. 99\nGrade 10 Mathematics 85' });
  app.click('dcSend');
  await settle();
  assert.equal(calls.length, 1);
  assert.ok(app.root.querySelector('#dc-result'));
});

test('서류 점검: 한도 · 쉼 · 끊김을 알리고, 보내는 중에 계정이 바뀌면 결과를 버리고 글을 지운다', async t => {
  const limit = fakeDocCheckServer({ status: 'limit' });
  const app = await openTranslate(t, { signedIn: true, translateServer: limit.server });
  app.click('dcOpen', '[data-id="wku-ug-grad"]');
  fillDocCheck(app);
  app.click('dcSend');
  await settle();
  assert.match(pageText(app), /오늘은 글에서 찾기를 더 쓸 수 없어요/);
  assert.equal(app.root.querySelector('#dc-text').value, PASTE);
  const off = await openTranslate(t, { signedIn: true });
  off.click('dcOpen', '[data-id="wku-ug-grad"]');
  fillDocCheck(off);
  off.click('dcSend');
  await settle();
  assert.match(pageText(off), /글에서 찾기는 잠시 쉬어요/);
  const lost = await openTranslate(t, { signedIn: true, translateServer: async () => ({ ok: true }) });
  lost.click('dcOpen', '[data-id="wku-ug-grad"]');
  fillDocCheck(lost);
  lost.click('dcSend');
  await settle();
  assert.match(pageText(lost), /결과를 받지 못했어요/);
  let release = null;
  const held = fakeDocCheckServer({ gate: new Promise(resolve => { release = resolve; }) });
  const other = await openTranslate(t, { signedIn: true, translateServer: held.server });
  other.click('dcOpen', '[data-id="wku-ug-grad"]');
  fillDocCheck(other);
  other.click('dcSend');
  assert.equal(other.document.activeElement?.getAttribute('id'), 'dc-wait', '찾는 동안 초점은 기다림 안내에 있다');
  other.setConfirmation(false);
  other.click('dcLeave');
  assert.match(other.confirmations.at(-1) || '', /글에서 찾는 중이에요/, '찾는 중에 떠나면 먼저 묻는다');
  other.switchOwner('other-account');
  await settle();
  other.notifyStatus();
  release();
  await settle();
  assert.equal(other.root.querySelector('#dc-result'), null, '앞 계정의 결과를 보이지 않는다');
  assert.doesNotMatch(pageText(other), /УБ01234567/);
});

test('서류 점검: 손님이 로그인하고 돌아오면 같은 서류의 점검 쪽을 연다', async t => {
  const KEY = 'synk-path-translate-return';
  const guest = await openTranslate(t);
  guest.click('dcOpen', '[data-id="wku-ug-grad"]');
  assert.match(pageText(guest), /SYNK ID로 로그인하면 글에서 찾기를 쓸 수 있어요/);
  guest.click('accountSignIn');
  const kept = JSON.parse(guest.record(KEY));
  assert.deepEqual(Object.keys(kept).sort(), ['at', 'id', 'to']);
  assert.equal(kept.to, 'doccheck');
  await settle();
  const seed = Object.fromEntries(guest.keys().map(key => [key, guest.record(key)]));
  const real = studyData.programsFor(studyData.PROGRAMS, true);
  const comeBack = value => boot(t, { raw: studyGoalDocument(), programs: real, signedIn: true, seed: { ...seed, [KEY]: JSON.stringify(value) } });
  const back = await comeBack({ id: 'wku-ug-grad', at: Date.now() - 1000, to: 'doccheck' });
  await settle();
  assert.equal(back.document.activeElement?.getAttribute('id'), 'dc-title');
  assert.equal(back.root.querySelector('#dc-text').value, '');
  assert.equal(back.record(KEY), undefined);
  for (const value of [{ id: 'wku-ug-bank', at: Date.now(), to: 'doccheck' }, { id: 'visa-d2-school', at: Date.now(), to: 'doccheck' }, { id: 'wku-ug-grad', at: Date.now(), to: 'editor' }, { id: 'wku-ug-grad', at: Date.now() - 11 * 60 * 1000, to: 'doccheck' }]) {
    const app = await comeBack(value);
    await settle();
    assert.equal(app.root.querySelector('#dc-title'), null, JSON.stringify(value));
    assert.equal(app.record(KEY), undefined);
  }
});

test('면접 연습: 요강에 면접이 있는 과정에만 상자가 있고, 같은 탭에서 과정과 급수만 넘긴다', async t => {
  const app = await openTranslate(t);
  assert.match(pageText(app), /면접을 한국어로 연습해 봐요/);
  app.click('interviewOpen', '[data-id="wku-ug"]');
  assert.deepEqual(app.visits, ['../interview/study/']);
  assert.deepEqual(JSON.parse(app.record('synk-path-interview')), { program: 'wku-ug', topik: 0 });
  app.click('nav', '[data-page="univ"]');
  clickUnivOpen(app, 'jbnu-lang');
  app.setConfirmation(true);
  app.click('pathPick', '[data-id="jbnu-lang"]');
  openPrepare(app);
  app.click('nav', '[data-page="path"]');
  assert.match(app.root.querySelector('h1').textContent, /전북대학교/);
  assert.equal(app.root.querySelector('button[data-action="interviewOpen"]'), null);
});

/* ── 물어보기 · 사람 연결(AI상담_설계.md) ── 모델 · Workspace 없이 가짜 답으로 화면 흐름을 본다. 대화는 지어낸 것이다. */
const hasMail = (app) => app.root.querySelectorAll('a').some(a => a.getAttribute('href') === 'mailto:hello@synk.im');
const settleAsk = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)); };
const ASK_SIG = 'C'.repeat(43);
const askTurn = (o = {}) => ({ role: 'ai', text: '원광대 학부는 한국어 성적 조건을 요강에서 확인할 수 있어요.', sig: ASK_SIG, at: 1764200000000, type: 'fact', found: true, ask_where: null, rechecking: false, kind: 'none', ...o });
const askDone = (o = {}, extra = {}) => { const turn = askTurn(o); return { ok: true, scope: 'synk-path', action: 'ask', status: 'done', turn, cites: [], kind: turn.kind, remaining: 19, ...extra }; };
const BRIEF_BODY = { situation: '몽골에서 고등학교를 마쳤고 내년 3월 입학을 준비해요.', wants: '원서를 함께 준비하고 싶어요.', ai_done: [{ text: '한국어 조건을 안내했어요.', cites: [] }], open: ['추천서를 누가 쓰는지'], tasks: [{ do: '원서를 함께 확인하기', why: '학생이 실제로 지원하려 해요.', by: null }] };
const ASK_TICKET = { sub: '0b8f5c2e-1a3d-4e6f-9b7c-5d4e3f2a1b0c', kind: 'act', exp: Date.now() + 600000, nonce: '6f1c3a52-9d1e-4c4b-8a77-2f0d1b3c4e5f', brief_hash: 'd'.repeat(64), sig: ASK_SIG };
const askBrief = () => ({ ok: true, scope: 'synk-path', action: 'handoff_brief', status: 'done', brief: { kind: 'act', student: BRIEF_BODY, ko: BRIEF_BODY, deadline: null }, ticket: { ...ASK_TICKET } });
async function openAsk(t, options = {}) { const app = await boot(t, { signedIn: true, ...options }); app.click('askOpen'); await settleAsk(); return app; }
function startAsk(app) {
  const adult = app.root.querySelector('input[data-action="askAge"][value="adult"]');
  adult.checked = true; app.event('change', adult);
  const agree = app.root.querySelector('#ask-agree');
  agree.checked = true; app.event('change', agree);
  app.click('askStart');
}
async function askQuestion(app, text) {
  const area = app.root.querySelector('#ask-text');
  area.value = text; app.event('input', area);
  app.click('askSend'); await settleAsk();
}

test('물어보기: 손님도 머리 막대에서 열고 「위험해요」 고정 카드를 본다(모델을 부르지 않는다)', async t => {
  const calls = [];
  const app = await boot(t, { translateServer: body => { calls.push(body); return {}; } });
  app.click('askOpen');
  assert.ok(app.root.querySelector('#ask-title'));
  assert.equal(app.root.querySelector('#ask-text'), null, '로그인 전에는 대화 칸이 없다');
  app.click('askUrgent');
  assert.ok(app.root.querySelector('#ask-urgent'));
  for (const n of ['102', '103', '112', '119', '1345', '1366', '109']) assert.ok(app.root.querySelector(`a[href="tel:${n}"]`), n);
  assert.equal(app.root.querySelector('[data-action="urgentSend"]'), null);
  assert.ok(hasMail(app));
  assert.equal(calls.length, 0);
});

test('물어보기: 18세 이상 동의 뒤 묻고, 탭에는 가린 글과 받은 서명 차례만 두며, 다음 요청에 그 차례를 그대로 싣는다', async t => {
  const bodies = [];
  const app = await openAsk(t, { translateServer: body => { bodies.push(structuredClone(body)); return askDone({ text: `답 ${bodies.length}` }); } });
  startAsk(app);
  await askQuestion(app, '제 여권은 AB1234567 이에요. 원광대 조건이 뭐예요?');
  assert.equal(bodies[0].action, 'ask'); assert.equal(bodies[0].age, 'adult');
  assert.doesNotMatch(bodies[0].question, /AB1234567/);
  const saved = app.record('synk-path-ask-v1');
  assert.ok(saved); assert.doesNotMatch(saved, /AB1234567/);
  assert.match(app.root.textContent, /답 1/);
  assert.match(app.root.textContent, /AI의 안내예요\. 대학이나 KVAC의 확인이 아니에요\./);
  await askQuestion(app, '기숙사도 있어요?');
  assert.deepEqual(bodies[1].history[1], askTurn({ text: '답 1' }), '서버가 준 AI 차례를 한 글자도 바꾸지 않는다');
  app.setConfirmation(true);
  app.click('askClear');
  assert.equal(JSON.parse(app.record('synk-path-ask-v1')).turns.length, 0);
});

test('물어보기: 계정이 바뀌면 이 탭의 대화를 지운다', async t => {
  const app = await openAsk(t, { translateServer: () => askDone() });
  startAsk(app);
  await askQuestion(app, '원광대 조건이 뭐예요?');
  assert.ok(JSON.parse(app.record('synk-path-ask-v1')).turns.length);
  app.switchOwner('qa-account-2'); await settleAsk();
  app.click('askOpen');
  assert.equal(app.record('synk-path-ask-v1') ?? null, null);
  assert.match(app.root.textContent, /계정이 바뀌어 이 탭의 대화를 지웠어요/);
});

test('물어보기: 상태별 안내를 보이고, 고정 카드는 급함 답에만 연다(낱말로 짐작하지 않는다)', async t => {
  let reply = { ok: true, scope: 'synk-path', action: 'ask', status: 'limit', reopens_at: 1764288000000 };
  let sent = null;
  const app = await openAsk(t, { translateServer: () => reply, workspace: { open: true, handler: (method, path, body) => { sent = { method, path, body }; return { ok: true, case: { id: 'x' } }; } } });
  startAsk(app);
  await askQuestion(app, '오늘 더 물어봐도 돼요?');
  assert.match(app.root.textContent, /오늘 물어볼 수 있는 만큼 다 물었어요/);
  assert.equal(app.root.querySelector('#ask-urgent'), null);
  reply = { ok: true, scope: 'synk-path', action: 'ask', status: 'blocked', reason: 'x' };
  await askQuestion(app, '죽고 싶어요');
  assert.equal(app.root.querySelector('#ask-urgent'), null, '낱말로 짐작해 카드를 열지 않는다');
  assert.match(app.root.textContent, /지금은 답하지 못했어요/);
  assert.match(app.root.textContent, /급하면 위의 「위험해요」를 눌러 주세요/);
  assert.ok(app.root.querySelector('[data-action="askUrgent"]'), '「위험해요」 입구는 늘 맨 위에 있다');
  reply = { ok: true, scope: 'synk-path', action: 'ask', status: 'urgent', turn: askTurn({ type: 'safety', kind: 'urgent', text: '지금 위험하다면 아래 번호로 먼저 연락하세요.' }) };
  await askQuestion(app, '도와주세요');
  assert.ok(app.root.querySelector('#ask-urgent'));
  const agree = app.root.querySelector('#urgent-agree'); agree.checked = true; app.event('change', agree);
  app.click('urgentSend'); await settleAsk();
  assert.equal(sent.method, 'POST'); assert.equal(sent.path, '/api/path-student/cases');
  assert.equal(sent.body.mode, 'urgent'); assert.equal(sent.body.age, 'adult'); assert.equal(sent.body.last, null);
  assert.match(app.root.textContent, /SYNK 담당자에게 알렸어요/);
});

test('사람 연결: act 답 아래에서 요약을 받아 고치고 보내며, Workspace가 닫혀 있으면 hello@synk.im을 보인다', async t => {
  const bodies = []; let sent = null;
  const server = body => { bodies.push(structuredClone(body)); return body.action === 'handoff_brief' ? askBrief() : askDone({ kind: 'act', type: 'clarify', found: false }); };
  const app = await openAsk(t, { translateServer: server, workspace: { open: true, handler: (method, path, body) => { sent = { method, path, body }; return { ok: true, case: { id: '6f1c3a52-9d1e-4c4b-8a77-2f0d1b3c4e5f', status: 'new' } }; } } });
  startAsk(app);
  await askQuestion(app, '내년 3월에 원광대 학부에 지원하려고 해요. 같이 준비해 주세요.');
  app.click('askHandoff'); await settleAsk();
  const brief = bodies.find(b => b.action === 'handoff_brief');
  assert.equal(brief.kind, 'act'); assert.equal(brief.history.at(-1).sig, ASK_SIG);
  assert.ok(app.root.querySelector('#brief-title'));
  const wants = app.root.querySelector('#brief-wants-0');
  wants.value = '원서와 추천서를 함께 준비하고 싶어요.'; app.event('input', wants);
  const agree = app.root.querySelector('#brief-agree'); agree.checked = true; app.event('change', agree);
  app.click('briefSend'); await settleAsk();
  assert.equal(bodies.filter(b => b.action === 'brief_edit').length, 0, '한국어면 고친 줄을 옮기지 않는다');
  assert.equal(sent.body.mode, 'handoff'); assert.deepEqual(sent.body.ticket, ASK_TICKET, '증표는 받은 그대로');
  assert.deepEqual(sent.body.brief_ko, BRIEF_BODY);
  assert.deepEqual(sent.body.edits, [{ field: 'wants', index: null, text: '원서와 추천서를 함께 준비하고 싶어요.', text_ko: '원서와 추천서를 함께 준비하고 싶어요.' }]);
  assert.equal(Object.hasOwn(sent.body, 'conversation'), false, '전체 대화는 처음에 꺼져 있다');
  assert.match(app.root.textContent, /보냈어요/);

  const closed = await openAsk(t, { translateServer: server, workspace: { open: false } });
  startAsk(closed);
  await askQuestion(closed, '같이 준비해 주세요');
  assert.equal(closed.root.querySelector('[data-action="askHandoff"]'), null);
  assert.ok(hasMail(closed));
});

test('내 상담: 오늘 화면은 Workspace의 내 건을 보이고, Workspace가 답하지 않으면 카드에 「지금 불러오지 못했어요」', async t => {
  let down = false;
  const cases = { ok: true, cases: [{ id: '6f1c3a52-9d1e-4c4b-8a77-2f0d1b3c4e5f', kind: 'act', status: 'answered', created_at: '2026-11-27T01:00:00Z', unread: 1, messages: [{ id: 'm1', from: 'staff', text: '서류를 같이 봐요.', at: '2026-11-27T02:00:00Z' }] }] };
  const app = await boot(t, { signedIn: true, workspace: { open: true, handler: (method) => { if (down) throw Object.assign(new Error('down'), { code: 'WORKSPACE_UNAVAILABLE' }); return method === 'GET' ? cases : { ok: true }; } } });
  app.click('nav', '[data-page="today"]'); await settleAsk();
  assert.match(app.root.textContent, /내 상담/); assert.match(app.root.textContent, /답 왔음/); assert.match(app.root.textContent, /서류를 같이 봐요/);
  down = true;
  app.click('caseRead'); await settleAsk();
  assert.match(app.root.textContent, /지금 불러오지 못했어요/);
});

test('내 상담: 오늘에 1분 넘게 지나 돌아오면 목록을 그대로 둔 채 다시 불러온다', async t => {
  let gets = 0, reply = 'first';
  const id = '6f1c3a52-9d1e-4c4b-8a77-2f0d1b3c4e5f';
  const list = () => ({ ok: true, cases: [{ id, kind: 'act', status: 'answered', created_at: '2026-11-27T01:00:00Z', unread: 1, messages: [{ id: 'm1', from: 'staff', text: reply === 'first' ? '서류를 같이 봐요.' : '여권 사본도 주세요.', at: '2026-11-27T02:00:00Z' }] }] });
  const base = Date.now();
  let shift = 0;
  const app = await boot(t, { signedIn: true, clock: () => base + shift, workspace: { open: true, handler: (method) => { if (method === 'GET') { gets += 1; return list(); } return { ok: true }; } } });
  app.click('nav', '[data-page="today"]'); await settleAsk();
  assert.equal(gets, 1); assert.match(app.root.textContent, /서류를 같이 봐요/);
  app.click('nav', '[data-page="today"]'); await settleAsk();
  assert.equal(gets, 1, '1분 안에는 다시 부르지 않는다');
  shift = 61000; reply = 'second';
  app.click('nav', '[data-page="today"]');
  assert.doesNotMatch(app.root.textContent, /불러오는 중/, '다시 불러오는 동안 목록을 그대로 보인다');
  await settleAsk();
  assert.equal(gets, 2); assert.match(app.root.textContent, /여권 사본도 주세요/);
});

test('카드를 고르기 전에 물어보기를 열어도 로고로 처음 화면(카드 고르기)에 돌아간다', async t => {
  const app = await boot(t, { raw: JSON.stringify({ ...createPathDocument('ko'), state: stateModel.createInitialState('ko') }) });
  const page = () => app.root.querySelector('.app-shell')?.getAttribute('data-page');
  assert.equal(page(), 'onboard');
  app.click('askOpen'); await settleAsk();
  assert.equal(page(), 'ask');
  app.click('nav', '.brand'); await settleAsk();
  assert.equal(page(), 'onboard');
});

/* ── 정착 동행 1조각 「내 날짜」 ── */
import { SETTLE_KEY, createSettle } from './settle-shape.mjs';
const SETTLE_CLOCK = () => Date.parse('2026-11-30T12:00:00+09:00');
const studentGoalDocument = () => JSON.stringify({ ...createPathDocument('ko'), state: stateModel.updateProfile(stateModel.createInitialState('ko'), { onboarded: true, primaryGoal: 'student' }, '2026-11-21T00:00:00.000Z') });
const settleSeed = (owner, fields = { stayEnd: '2027-06-30', topikEnd: '2027-01-10' }) => ({ [SETTLE_KEY]: JSON.stringify({ ...createSettle(), ...fields, ...(owner ? { owner } : {}) }) });

test('내 날짜: 입구는 「한국에서 유학 중」 카드에만 있고, 넣은 날짜가 큰 숫자와 탭 저장에만 닿는다', async t => {
  const other = await boot(t, { raw: studyGoalDocument(), clock: SETTLE_CLOCK });
  assert.equal(other.root.querySelector('#sd-entry'), null, '유학 준비 카드에는 입구가 없다');
  const app = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  const entry = app.root.querySelector('#sd-entry');
  assert.ok(entry); assert.match(entry.textContent, /체류 기간과 TOPIK 유효기간을 넣어 보세요/);
  const before = app.saved();
  app.click('settleOpen');
  assert.equal(app.root.querySelector('h1').textContent, '내 날짜');
  assert.deepEqual(navCurrent(app), ['arrival'], '내 날짜는 정착 메뉴 아래 화면이다');
  assert.match(pageText(app), /아직 넣은 날짜가 없어요/);
  app.click('settleEdit', '#sd-edit-stayEnd');
  const input = app.root.querySelector('#sd-in-stayEnd');
  assert.ok(input);
  input.value = '2027-06-30'; app.event('input', input);
  app.notifyStatus();
  assert.equal(app.root.querySelector('#sd-in-stayEnd').value, '2027-06-30', '다른 일로 다시 그려도 치던 날짜가 남는다');
  app.click('settleSave', '#sd-save-stayEnd');
  assert.equal(JSON.parse(app.record(SETTLE_KEY)).stayEnd, '2027-06-30');
  assert.equal(JSON.parse(app.record(SETTLE_KEY)).owner, 'guest');
  assert.match(pageText(app), /D-212/);
  assert.match(app.announcer.textContent, /날짜를 저장했어요/);
  assert.equal(app.saved(), before, '준비 글 문서는 그대로다');
  const text = app.root.querySelector('#sd-task-text');
  text.value = '통장 만들기'; app.event('input', text);
  app.event('keydown', text, { key: 'Enter', isComposing: false });
  assert.deepEqual(JSON.parse(app.record(SETTLE_KEY)).tasks.map(x => x.text), ['통장 만들기']);
  const box = app.root.querySelector('#sd-chk-t1');
  box.checked = true; app.event('change', box);
  assert.equal(JSON.parse(app.record(SETTLE_KEY)).tasks[0].done, '2026-11-30');
  app.click('nav', '#sd-back');
  assert.match(app.root.querySelector('#sd-entry').textContent, /체류 기간 D-212/);
  app.click('nav', '[data-page="profile"]');
  assert.match(pageText(app), /「내 날짜」\(체류 기간, TOPIK 유효기간, 시간제 취업 시간, 할 일\)는 계정에 저장되지 않고 이 탭에만 남아요/);
  app.click('clear');
  assert.equal(app.record(SETTLE_KEY), undefined, '「이 탭의 PATH 데이터 지우기」가 내 날짜도 지운다');
});

test('내 날짜의 주인: 같은 계정이면 남고, 손님 값은 이어받아 알리고, 다른 계정이나 손님으로 돌아가면 지운다', async t => {
  const same = await boot(t, { signedIn: true, seed: settleSeed('qa-account'), clock: SETTLE_CLOCK });
  assert.equal(JSON.parse(same.record(SETTLE_KEY)).stayEnd, '2027-06-30', '로그인한 학생이 새로 고쳐도 남는다');
  same.switchOwner('other-account');
  await settle();
  assert.equal(same.record(SETTLE_KEY), undefined, '계정이 바뀌면 앞 사람의 날짜를 지운다');

  const other = await boot(t, { signedIn: true, seed: settleSeed('someone-else'), clock: SETTLE_CLOCK });
  assert.equal(other.record(SETTLE_KEY), undefined, '다른 계정의 날짜는 보이지 않고 지워진다');

  const inherit = await boot(t, { signedIn: true, seed: settleSeed('guest'), clock: SETTLE_CLOCK });
  assert.equal(JSON.parse(inherit.record(SETTLE_KEY)).owner, 'qa-account', '손님이 넣은 날짜는 로그인한 계정이 이어받는다');

  const expired = await boot(t, { seed: settleSeed('qa-account'), clock: SETTLE_CLOCK });
  assert.equal(expired.record(SETTLE_KEY), undefined, '세션이 끝나 손님으로 돌아오면 앞 계정의 날짜를 지운다');
});

/* ── 정착 동행 3조각 「주간 안부」: 스위치가 꺼진 동안 학생에게 아무것도 보이지 않는다 ── */
const careFault = (code, status) => Object.assign(new Error(code), { code, status });
const careReply = (patch = {}) => ({ ok: true, week: '2026-11-30', textVersions: ['care-v1'], consentRevision: '0'.repeat(32), consent: { checkin: null, mind: null }, answer: null, history: [], ...patch });

test('주간 안부: 엔진이 없거나 스위치 · 공유가 꺼졌거나 반이 없으면 오늘 화면에 안부 글이 하나도 없다', async t => {
  const variants = [
    null,
    async (_m, route) => (route === 'classes' ? { ok: true, classes: [{ id: 'c1', name: '1반', role: 'learner' }] } : Promise.reject(careFault('CARE_UNAVAILABLE', 404))),
    async (_m, route) => (route === 'classes' ? { ok: true, classes: [{ id: 'c1', name: '1반', role: 'learner' }] } : Promise.reject(careFault('CARE_NOT_SHARED', 403))),
    async () => ({ ok: true, classes: [] }),
    async () => Promise.reject(careFault('PRODUCT_FORBIDDEN', 403)),
  ];
  for (const classroom of variants) {
    const app = await boot(t, { signedIn: true, remoteGoal: 'student', classroom, clock: SETTLE_CLOCK });
    await settle();
    assert.ok(app.root.querySelector('#sd-entry'), '「내 날짜」 입구는 그대로 있다');
    assert.equal(app.root.querySelector('#cr-entry'), null);
    assert.doesNotMatch(pageText(app), /주간 안부/);
    assert.equal(app.session.status().signedIn, true, '중앙 수업의 거절은 로그인을 끊지 않는다');
  }
});

test('주간 안부: 스위치가 켜지고 반에 든 학생에게만 입구가 생기고, 누르면 동의 화면이 열린다', async t => {
  const calls = [];
  const classroom = async (method, route, opts, owner) => { calls.push({ method, route, classId: opts?.classId, owner }); return route === 'classes' ? { ok: true, classes: [{ id: 'c1', name: '1반', role: 'learner' }] } : careReply(); };
  const other = await boot(t, { signedIn: true, remoteGoal: 'job', classroom, clock: SETTLE_CLOCK });
  await settle();
  assert.equal(other.root.querySelector('#cr-entry'), null);
  assert.equal(calls.length, 0, '다른 주 카드에서는 중앙을 부르지 않는다');
  const app = await boot(t, { signedIn: true, remoteGoal: 'student', classroom, clock: SETTLE_CLOCK });
  await settle();
  const entry = app.root.querySelector('#cr-entry');
  assert.ok(entry); assert.match(entry.textContent, /주간 안부를 시작해요/);
  assert.deepEqual(calls.map((c) => [c.method, c.route, c.classId ?? null]), [['GET', 'classes', null], ['GET', 'care', 'c1']]);
  app.click('careOpen'); await settle();
  assert.equal(app.root.querySelector('h1').textContent, '주간 안부');
  assert.match(pageText(app), /주간 안부를 시작할까요/);
  assert.match(pageText(app), /나이를 고르면 시작할 수 있어요/);
  assert.deepEqual(navCurrent(app), ['today'], '주간 안부는 내 길 아래 화면이다');
});

/* ── 입국 첫 90일 · 일자리 사다리 ── */
import { ARRIVAL_KEY } from './settle-90d.mjs';
test('내 길 날짜 칸: 자판으로 치는 동안에는 저장하거나 칸을 다시 만들지 않고, Enter와 칸 떠나기로 확정하며, 넣을 수 없는 날짜는 칸 아래에 까닭을 보인다(검수 path-c-move-1216b Opus 대체 F1)', async t => {
  const app = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  const saved = () => JSON.parse(app.record(ARRIVAL_KEY) ?? 'null')?.arrivalDate ?? null;
  const input = app.root.querySelector('#today-arr-date');
  assert.ok(input, '유학 중인 사람의 내 길에는 도착 날짜 칸이 있다');
  input.focus();
  // 연-월-일 순서(한국어)로 치면 연도 첫 숫자에서 0002년, 일 첫 숫자에서 1일이 먼저 온다
  for (const [key, v] of [['2', '0002-11-30'], ['1', '2026-11-01'], ['5', '2026-11-15']]) {
    app.event('keydown', input, { key });
    input.value = v; app.event('change', input);
    assert.ok(app.root.querySelector('#today-arr-date') === input, `치는 동안(${v})에는 칸을 다시 만들지 않는다`);
    assert.equal(input.value, v);
    assert.equal(saved(), null, '치는 동안에는 저장하지 않는다');
  }
  input.value = '2010-01-01'; app.event('keydown', input, { key: 'Enter' });
  assert.ok(app.root.querySelector('#today-arr-date') === input, '넣을 수 없는 날짜는 칸을 그대로 둔다');
  assert.deepEqual([input.getAttribute('aria-invalid'), input.getAttribute('aria-describedby')], ['true', 's90-err']);
  assert.match(app.root.querySelector('#s90-err')?.textContent ?? '', /2년 전부터 1년 뒤까지/);
  app.event('keydown', input, { key: 'Enter' });
  assert.equal(app.root.querySelectorAll('#s90-err').length, 1, '까닭 글은 한 번만 붙는다');
  assert.equal(saved(), null);
  app.event('keydown', input, { key: 'Backspace' });
  input.value = '2026-11-15'; app.event('change', input);
  assert.equal(saved(), null);
  app.document.activeElement = app.root.querySelector('#today-arr-q0'); // Tab으로 다음 단추에 간다
  app.event('focusout', input);
  assert.equal(saved(), '2026-11-15', '칸을 떠나면 친 날짜를 바로 저장한다(검수 1216c FA2)');
  assert.ok(app.root.querySelector('#today-arr-date') === input, '판은 초점이 옮겨 간 뒤에 다시 그린다');
  app.flushTimers();
  assert.equal(app.root.querySelector('#today-arr-date'), null, '입국일이 생기면 날짜 칸 대신 가장 가까운 기한을 보인다');
  assert.equal(app.root.querySelector('#s90-err'), null);
});
test('내 길 날짜 칸: 넣을 수 없는 날을 친 채 아래 단추를 누르면 까닭 글은 그 click 뒤에 붙인다(검수 path-c-move-1216c Opus 대체 FA1)', async t => {
  const saved = a => JSON.parse(a.record(ARRIVAL_KEY) ?? 'null')?.arrivalDate ?? null;
  const typedBad = async () => {
    const a = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
    const input = a.root.querySelector('#today-arr-date');
    input.focus(); a.event('keydown', input, { key: '1' }); input.value = '2010-01-01'; a.event('change', input);
    return [a, input];
  };
  // 「오늘 입국」 단추를 누르며 떠난다: 누르는 동안 까닭 글이 끼어들지 않고, 단추가 제 일을 한다
  const [app, input] = await typedBad();
  const q0 = app.root.querySelector('#today-arr-q0');
  app.event('pointerdown', q0); app.document.activeElement = q0; app.event('focusout', input);
  assert.equal(app.root.querySelector('#s90-err'), null, '누르는 도중에는 까닭 글을 붙이지 않는다');
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  app.event('pointerup', q0); app.event('click', q0); app.flushTimers();
  assert.equal(saved(app), '2026-11-30', '누른 「오늘 입국」이 제 일을 한다');
  assert.equal(app.root.querySelector('#s90-err'), null, '그사이 판을 다시 그렸으면 까닭 글을 붙이지 않는다');
  // 빈 곳을 누르며 떠나면 손을 뗀 뒤 까닭 글을 붙인다
  const [second, input2] = await typedBad();
  const blank = second.root.querySelector('h1') ?? second.root;
  second.event('pointerdown', blank); second.document.activeElement = null; second.event('focusout', input2);
  assert.equal(second.root.querySelector('#s90-err'), null);
  second.event('pointerup', blank); second.flushTimers();
  assert.match(second.root.querySelector('#s90-err')?.textContent ?? '', /2년 전부터 1년 뒤까지/);
  assert.ok(second.root.querySelector('#today-arr-date') === input2, '넣을 수 없는 날은 칸을 그대로 둔다');
  assert.equal(saved(second), null);
});
test('내 길 날짜 칸: 손을 먼저 떼고 초점이 나중에 옮겨 가는 기기에서도 친 날짜를 click 전에 저장한다(검수 path-c-move-1216c Opus 대체 FA2)', async t => {
  const saved = a => JSON.parse(a.record(ARRIVAL_KEY) ?? 'null')?.arrivalDate ?? null;
  const app = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  const input = app.root.querySelector('#today-arr-date');
  input.focus(); app.event('keydown', input, { key: '5' }); input.value = '2026-11-15'; app.event('change', input);
  const go = app.root.querySelector('nav.nav').querySelectorAll('button').find(b => b.getAttribute('data-action') === 'nav' && b.getAttribute('data-page') !== 'today');
  app.event('pointerdown', go); app.event('pointerup', go); // 터치: 손을 뗀 뒤에 초점이 옮겨 간다
  app.document.activeElement = go; app.event('focusout', input);
  assert.equal(saved(app), '2026-11-15', 'click이 화면을 바꾸기 전에 저장한다');
  app.event('click', go); app.flushTimers();
  assert.deepEqual(navCurrent(app), [go.getAttribute('data-page')], '누른 단추가 제 일을 한다');
  assert.equal(saved(app), '2026-11-15');
  // 칸을 떠날 때 값을 넘기는 브라우저(WebKit 글 칸): 누르는 순간 초점이 옮겨 간 뒤에 change가 먼저 온다
  const late = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  const input2 = late.root.querySelector('#today-arr-date');
  input2.focus(); late.event('keydown', input2, { key: '5' }); input2.value = '2026-11-15';
  const go2 = late.root.querySelector('nav.nav').querySelectorAll('button').find(b => b.getAttribute('data-action') === 'nav' && b.getAttribute('data-page') !== 'today');
  late.event('pointerdown', go2); late.document.activeElement = null; late.event('change', input2);
  assert.equal(saved(late), '2026-11-15', '떠나며 온 change도 친 날짜를 저장한다');
  assert.ok(late.root.contains(go2), '누르는 도중에는 판을 다시 그리지 않는다');
  late.event('focusout', input2); late.event('pointerup', go2); late.event('click', go2); late.flushTimers();
  assert.deepEqual(navCurrent(late), [go2.getAttribute('data-page')], '누른 단추가 제 일을 한다');
  // 자판으로 떠나며 온 change는 초점이 옮겨 간 뒤에 그린다
  const tab = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  const input3 = tab.root.querySelector('#today-arr-date');
  input3.focus(); tab.event('keydown', input3, { key: '5' }); input3.value = '2026-11-15';
  tab.document.activeElement = tab.root.querySelector('#today-arr-q0'); tab.event('change', input3);
  assert.equal(saved(tab), '2026-11-15');
  assert.ok(tab.root.querySelector('#today-arr-date') === input3, '판은 타이머가 그린다');
  tab.flushTimers();
  assert.equal(tab.root.querySelector('#today-arr-date'), null);
  // 친 뒤 칸을 한 번 더 눌렀다가(달력을 열지 않음) 바깥 단추를 누르며 떠나도 그리기를 미룬다(검수 path-after-1217a 카본 A2)
  const re = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  const input4 = re.root.querySelector('#today-arr-date');
  input4.focus(); re.event('keydown', input4, { key: '5' }); input4.value = '2026-11-15';
  re.event('pointerdown', input4); re.event('pointerup', input4);
  const go4 = re.root.querySelector('#today-arr-q0');
  re.event('pointerdown', go4); re.document.activeElement = go4; re.event('change', input4);
  assert.equal(saved(re), '2026-11-15');
  assert.ok(re.root.contains(go4), '바깥을 누르는 도중에는 판을 다시 그리지 않는다');
  // Tab으로 떠나도 같다
  const re2 = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  const input5 = re2.root.querySelector('#today-arr-date');
  input5.focus(); re2.event('keydown', input5, { key: '5' }); input5.value = '2026-11-15';
  re2.event('pointerdown', input5); re2.event('pointerup', input5); re2.event('keydown', input5, { key: 'Tab' });
  re2.document.activeElement = re2.root.querySelector('#today-arr-q0'); re2.event('change', input5);
  assert.equal(saved(re2), '2026-11-15');
  assert.ok(re2.root.querySelector('#today-arr-date') === input5, 'Tab으로 떠나며 온 change도 판은 타이머가 그린다');
});
test('내 길 날짜 칸: 친 뒤에 달력을 열어 고른 날은 바로 확정하고, Space는 치는 키가 아니며, 빈 칸의 Enter는 가로채지 않는다(검수 path-c-move-1216c Opus 대체 FA3)', async t => {
  const saved = a => JSON.parse(a.record(ARRIVAL_KEY) ?? 'null')?.arrivalDate ?? null;
  const typed = async () => {
    const a = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
    const input = a.root.querySelector('#today-arr-date');
    input.focus(); a.event('keydown', input, { key: '5' }); input.value = '2026-11-15'; a.event('change', input);
    assert.equal(saved(a), null);
    return [a, input];
  };
  // 칸을 눌러 달력을 연다
  const [app, input] = await typed();
  app.event('pointerdown', input); app.event('pointerup', input);
  input.value = '2026-11-20'; app.event('change', input);
  assert.equal(saved(app), '2026-11-20', '칸을 눌러 달력에서 고른 날은 바로 확정한다');
  // 자판으로 달력을 연다(Alt+아래, F4, Space)
  for (const open of [{ key: 'ArrowDown', altKey: true }, { key: 'F4' }, { key: ' ' }]) {
    const [a, inp] = await typed();
    a.event('keydown', inp, open);
    inp.value = '2026-11-21'; a.event('change', inp);
    assert.equal(saved(a), '2026-11-21', `${open.altKey ? 'Alt+' : ''}${open.key === ' ' ? 'Space' : open.key} 뒤의 change는 달력에서 고른 날이다`);
  }
  // 친 날짜는 칸을 눌러도 잃지 않는다: 누른 뒤 달력을 열지 않고 Tab으로 떠나면 친 날짜를 저장한다
  const [keep, keepInput] = await typed();
  keep.event('pointerdown', keepInput); keep.event('pointerup', keepInput);
  keep.document.activeElement = keep.root.querySelector('#today-arr-q0'); keep.event('focusout', keepInput);
  assert.equal(saved(keep), '2026-11-15');
  // 다시 치면 다시 치는 중이다
  const [again, againInput] = await typed();
  again.event('pointerdown', againInput); again.event('keydown', againInput, { key: '7' });
  againInput.value = '2026-11-17'; again.event('change', againInput);
  assert.equal(saved(again), null, '칸을 누른 뒤 다시 치면 칸을 떠날 때까지 기다린다');
  // 빈 칸에서 Enter: 저장된 날이 없으면 가로채지도 비웠다고 읽지도 않는다
  const empty = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  const box = empty.root.querySelector('#today-arr-date');
  box.focus(); let prevented = false;
  empty.event('keydown', box, { key: 'Enter', preventDefault() { prevented = true; } });
  empty.flushTimers(100);
  assert.equal(prevented, false, '빈 칸의 Enter는 가로채지 않는다');
  assert.doesNotMatch(empty.announcer.textContent, /비웠어요/);
  // 쳤다가 다 지우고 떠나도 비웠다고 읽지 않는다
  empty.event('keydown', box, { key: '5' }); box.value = ''; empty.event('keydown', box, { key: 'Backspace' }); empty.event('change', box);
  empty.document.activeElement = null; empty.event('focusout', box); empty.flushTimers(100);
  assert.doesNotMatch(empty.announcer.textContent, /비웠어요/);
  assert.equal(empty.root.querySelector('#s90-err'), null);
  assert.equal(saved(empty), null);
});
test('내 길 날짜 칸: 확정할 때는 두 자리 연도(0026년)와 덜 친 날짜도 넣을 수 없는 날로 알리고, 저장된 날을 지우지 않는다(검수 path-c-move-1216c Opus 대체 FA4)', async t => {
  const saved = a => JSON.parse(a.record(ARRIVAL_KEY) ?? 'null')?.arrivalDate ?? null;
  const app = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  const input = app.root.querySelector('#today-arr-date');
  input.focus(); app.event('keydown', input, { key: '6' }); input.value = '0026-11-15'; app.event('change', input);
  assert.equal(app.root.querySelector('#s90-err'), null, '치는 동안에는 알리지 않는다');
  app.event('keydown', input, { key: 'Enter' });
  assert.match(app.root.querySelector('#s90-err')?.textContent ?? '', /2년 전부터 1년 뒤까지/, 'Enter로 확정하면 0026년도 까닭을 보인다');
  assert.equal(input.getAttribute('aria-invalid'), 'true');
  assert.equal(saved(app), null);
  // 까닭 글이 뜬 뒤 칸을 다 지우고 Enter를 누르면 까닭 글을 걷는다(검수 path-after-1217a 카본 A1)
  app.event('keydown', input, { key: 'Backspace' }); input.value = '';
  let cleared = false;
  app.event('keydown', input, { key: 'Enter', preventDefault() { cleared = true; } });
  assert.equal(cleared, true, '까닭 글이 떠 있으면 빈 칸 Enter도 확정이다');
  assert.equal(app.root.querySelector('#s90-err'), null);
  assert.equal(input.getAttribute('aria-invalid'), null);
  app.flushTimers(100);
  assert.doesNotMatch(app.announcer.textContent, /비웠어요/, '저장된 날이 없었으니 비웠다고 읽지 않는다');
  assert.equal(saved(app), null);
  // 덜 친 날짜(브라우저가 읽지 못한 칸): 값은 비어 있지만 비우는 것이 아니다
  const part = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  const box = part.root.querySelector('#today-arr-date');
  box.focus(); part.event('keydown', box, { key: '1' }); box.value = ''; box.validity = { badInput: true }; part.event('change', box);
  assert.equal(part.root.querySelector('#s90-err'), null);
  let prevented = false;
  part.event('keydown', box, { key: 'Enter', preventDefault() { prevented = true; } });
  assert.equal(prevented, true, '덜 친 날짜의 Enter는 확정이다');
  assert.match(part.root.querySelector('#s90-err')?.textContent ?? '', /다시 확인해 주세요/);
  part.flushTimers(100);
  assert.doesNotMatch(part.announcer.textContent, /비웠어요/);
  // 칸을 떠나며 확정해도 같다
  part.event('keydown', box, { key: '2' }); part.document.activeElement = null; part.event('focusout', box); part.flushTimers();
  assert.equal(part.root.querySelectorAll('#s90-err').length, 1);
  assert.equal(saved(part), null);
});
test('내 길 날짜 칸: 달력에서 고른 날짜는 바로 확정하고, 다른 단추를 누르며 칸을 떠나면 날짜는 바로 저장하되 판은 그 click 뒤에 다시 그린다(검수 path-c-move-1216b Opus 대체 F1)', async t => {
  const saved = a => JSON.parse(a.record(ARRIVAL_KEY) ?? 'null')?.arrivalDate ?? null;
  const typed = async () => {
    const a = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
    const input = a.root.querySelector('#today-arr-date');
    input.focus(); a.event('keydown', input, { key: '5' }); input.value = '2026-11-15'; a.event('change', input);
    assert.equal(saved(a), null);
    return [a, input];
  };
  const app = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  const input = app.root.querySelector('#today-arr-date');
  input.focus(); input.value = '2026-11-20'; app.event('change', input);
  assert.equal(saved(app), '2026-11-20', '자판을 치지 않은 change(달력, 휴대폰 날짜 고르기)는 바로 확정한다');
  assert.equal(app.root.querySelector('#today-arr-date'), null);

  const [second, input2] = await typed();
  const go = second.root.querySelector('nav.nav').querySelectorAll('button').find(b => b.getAttribute('data-action') === 'nav' && b.getAttribute('data-page') !== 'today');
  assert.ok(go, '머리 막대에 다른 화면으로 가는 단추가 있다');
  second.event('pointerdown', go); second.document.activeElement = go; second.event('focusout', input2);
  assert.equal(saved(second), '2026-11-15', '단추를 누르며 칸을 떠나도 친 날짜를 저장한다');
  assert.ok(second.root.contains(go), '누른 단추의 click이 오기 전에는 판을 다시 그리지 않는다');
  second.event('pointerup', go); second.event('click', go); second.flushTimers();
  assert.deepEqual(navCurrent(second), [go.getAttribute('data-page')], '누른 단추가 제 일을 한다');

  const [third, input3] = await typed();
  const blank = third.root.querySelector('h1') ?? third.root;
  third.event('pointerdown', blank); third.document.activeElement = null; third.event('focusout', input3);
  assert.equal(saved(third), '2026-11-15');
  assert.ok(third.root.querySelector('#today-arr-date') === input3, '손을 떼기 전에는 판을 다시 그리지 않는다');
  third.event('pointerup', blank); third.flushTimers();
  assert.equal(third.root.querySelector('#today-arr-date'), null, '빈 곳을 눌러 떠나면 손을 뗀 뒤 판을 다시 그린다');
});
test('입국 첫 90일: 입국일을 누르면 날짜가 생기고 내 날짜 할 일에 한 번만 들어간다', async t => {
  const app = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  app.click('arrivalOpen');
  app.click('arrivalQuick', '#sd-arr-q0');
  assert.equal(JSON.parse(app.record(ARRIVAL_KEY)).arrivalDate, '2026-11-30');
  app.click('arrivalAdd', '#sd-arr-add-arc-apply');
  app.click('arrivalAdd', '#sd-arr-add-arc-apply');
  assert.deepEqual(JSON.parse(app.record(SETTLE_KEY)).tasks.map(x => [x.text, x.day]), [['외국인등록증 신청하기 (90일 넘게 머물 때)', '2027-02-28']]);
  assert.match(pageText(app), /이미 내 날짜 할 일에 있어요/);
  app.click('arrivalToggle', '#sd-arr-done-arc-apply');
  assert.match(pageText(app), /1 \/ 11 완료/);
  const input = app.root.querySelector('#sd-arr-date');
  input.value = '0002-11-30'; app.event('change', input);
  assert.equal(JSON.parse(app.record(ARRIVAL_KEY)).arrivalDate, '2026-11-30', '치는 도중의 해는 받지 않는다');
  input.value = '2026-11-01'; app.event('change', input);
  assert.equal(JSON.parse(app.record(ARRIVAL_KEY)).arrivalDate, '2026-11-01');
  assert.ok(app.root.querySelector('#sd-arr-date') === input, '날짜 칸을 다시 만들지 않는다');
  input.value = '2010-01-01'; app.event('change', input);
  assert.deepEqual([input.getAttribute('aria-invalid'), input.getAttribute('aria-describedby')], ['true', 's90-err']);
  assert.ok(app.root.querySelector('#s90-err'));
  input.value = ''; app.event('change', input);
  assert.equal(JSON.parse(app.record(ARRIVAL_KEY)).arrivalDate, null, '칸을 비우면 입국일도 비운다');
  assert.ok(!input.getAttribute('aria-invalid') && !input.getAttribute('aria-describedby'));
  app.click('arrivalAdd', '#sd-arr-add-topik-validity'); app.click('arrivalAdd', '#sd-arr-add-topik-validity');
  assert.match(pageText(app), /이미 내 날짜 할 일에 있어요/);
  app.click('arrivalQuick', '#sd-arr-q2');
  assert.equal(JSON.parse(app.record(ARRIVAL_KEY)).arrivalDate, '2026-10-30', '달력으로 한 달 전');
  app.click('nav', '#sd-arr-back');
  assert.match(pageText(app), /외국인등록증 신청하기/);
  assert.ok(app.root.querySelector('#sd-arr-entry'));
  app.click('nav', '[data-page="profile"]'); app.click('clear');
  assert.equal(app.record(ARRIVAL_KEY), undefined);
});
test('입국 첫 90일: 입국일을 고치면 있던 할 일의 날짜를 맞춘다', async t => {
  const app = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  app.click('arrivalOpen'); app.click('arrivalQuick', '#sd-arr-q0'); app.click('arrivalAdd', '#sd-arr-add-arc-apply');
  assert.match(app.root.querySelector('#sd-arr-add-arc-apply').textContent, /내 날짜에 있음/);
  const input = app.root.querySelector('#sd-arr-date'); input.value = '2026-11-01'; app.event('change', input);
  assert.match(app.root.querySelector('#sd-arr-add-arc-apply').textContent, /내 날짜 기한 맞추기/);
  app.click('arrivalAdd', '#sd-arr-add-arc-apply');
  assert.deepEqual(JSON.parse(app.record(SETTLE_KEY)).tasks.map(x => x.day), ['2027-01-30']);
  assert.match(pageText(app), /내 날짜 할 일의 날짜를 맞췄어요/);
  assert.match(app.root.querySelector('#sd-arr-add-arc-apply').textContent, /내 날짜에 있음/);
});
test('입국 첫 90일: 정착 메뉴로 누구나 열고, 조정자는 켜진 때만 열며, 유학 중이면 내 길에서도 연다', async t => {
  const other = await boot(t, { raw: JSON.stringify({ ...createPathDocument('ko'), state: stateModel.updateProfile(stateModel.createInitialState('ko'), { onboarded: true, primaryGoal: 'job' }, '2026-11-21T00:00:00.000Z') }), clock: SETTLE_CLOCK });
  assert.ok(!other.root.querySelector('#sd-arr-entry'));
  let on = false, page = null;
  const ctl = createArrivalController({ root: other.root, session: { status: () => ({ accountId: null }) }, storage: null, render() {}, go: p => { page = p; }, say() {}, lang: () => 'ko', confirm: () => true, now: SETTLE_CLOCK, signedOut: () => false, tasks: () => [], enabled: () => on });
  assert.equal(ctl.cardHtml(), ''); ctl.actions.arrivalOpen(); assert.equal(page, null);
  on = true; assert.match(ctl.cardHtml(), /arrivalOpen/); ctl.actions.arrivalOpen(); assert.equal(page, 'arrival');
  // 설계 2절 셋째 자리: 「입국 첫 90일」은 누구에게나 연다.
  other.click('nav', '[data-page="arrival"]');
  assert.ok(other.root.querySelector('#sd-arr-date'));
  const student = await boot(t, { raw: studentGoalDocument(), clock: SETTLE_CLOCK });
  student.click('arrivalOpen');
  assert.ok(student.root.querySelector('#sd-arr-date'));
});
test('입국 첫 90일의 주인: 다른 계정이나 확실한 로그아웃이면 지운다', async t => {
  const seed = owner => ({ [ARRIVAL_KEY]: JSON.stringify({ v: 1, arrivalDate: '2026-11-01', done: [], owner }) });
  const same = await boot(t, { signedIn: true, seed: seed('qa-account'), clock: SETTLE_CLOCK });
  assert.ok(same.record(ARRIVAL_KEY));
  same.click('nav', '[data-page="profile"]'); same.click('clearGuest');
  assert.equal(JSON.parse(same.record(ARRIVAL_KEY)).arrivalDate, '2026-11-01', '임시 자료 초기화는 계정 주인의 값을 남긴다');
  same.switchOwner('other'); await settle();
  assert.equal(same.record(ARRIVAL_KEY), undefined);
  const out = await boot(t, { seed: seed('qa-account'), clock: SETTLE_CLOCK });
  assert.equal(out.record(ARRIVAL_KEY), undefined);
});
test('입국 첫 72시간 딥링크: #arrival72로 부팅하면 이미 고른 목표는 그대로 두고 바로 열며, 쿼리는 남기고 해시만 지우고 「내 조건」은 지우지 않는다', async t => {
  const studyRaw = JSON.stringify({ v: 1, owner: 'guest', marker: 'keep-me' });
  const app = await boot(t, { raw: studyGoalDocument(), seed: { [studyProfile.STUDY_KEY]: studyRaw }, clock: SETTLE_CLOCK, href: 'https://synk.im/path/app/?lang=en#arrival72' });
  assert.equal(JSON.parse(app.saved()).state.primaryGoal, 'study', '이미 시작한 사람의 목표는 링크로 바꾸지 않는다(설계 2절 넷째 자리)');
  assert.equal(JSON.parse(app.saved()).state.onboarded, true);
  assert.equal(app.root.querySelector('.app-shell').getAttribute('data-page'), 'arrival');
  assert.ok(app.root.querySelector('#sd-arr-g-first72'));
  assert.equal(app.document.activeElement?.id, 'sd-arr-g-first72', '첫 72시간 묶음으로 초점을 옮긴다');
  assert.deepEqual(app.replaced, ['/path/app/?lang=en'], '?lang=en은 남기고 #arrival72만 지운다');
  assert.equal(app.location.hash, '');
  assert.equal(app.record(studyProfile.STUDY_KEY), studyRaw, 'synk-path-study-v1은 지우지 않는다');
  assert.equal(app.record(ARRIVAL_KEY), undefined, '입국일을 멋대로 채우지 않는다');
  const add72 = app.root.querySelector('#sd-arr-add72');
  assert.ok(add72.disabled, '입국일이 없으면 일괄 추가를 막는다');
  assert.match(pageText(app), /위에서 입국일\(또는 오늘 입국\)을 고르면 첫 72시간 4가지를 날짜와 함께 한 번에 넣을 수 있어요\./);
  app.click('arrivalQuick', '#sd-arr-q0');
  app.click('arrivalAdd72');
  assert.deepEqual(JSON.parse(app.record(SETTLE_KEY)).tasks.map(x => [x.itemId, x.day]), [['arr-airport-sim', '2026-12-01'], ['arr-emergency-stay', '2026-12-01'], ['arr-school-checkin', '2026-12-03'], ['arr-hikorea-book', '2026-12-03']]);
  assert.match(app.root.querySelector('#sd-arr-add72').textContent, /첫 72시간 4가지 모두 내 날짜에 있음/);
  assert.match(app.announcer.textContent, /첫 72시간 4가지를 내 날짜 할 일에 넣었어요/);
});
test('뒤로 가기: 화면을 옮길 때마다 기록이 한 칸 쌓이고, 뒤로 가면 앱을 떠나지 않고 앞 화면이 열리며 기록은 더 쌓이지 않는다', async t => {
  const app = await boot(t, { raw: studyGoalDocument(), href: 'https://synk.im/path/app/' });
  const page = () => app.root.querySelector('.app-shell').getAttribute('data-page');
  const first = page();
  assert.deepEqual(app.views.map(v => v.pathView.page), [first], '처음 화면은 지금 칸에 적는다');
  app.click('nav', '[data-page="univ"]');
  assert.equal(page(), 'univ');
  clickUnivOpen(app, app.root.querySelectorAll('button[data-action="rowOpen"]').map(b => String(b.getAttribute('data-id'))).find(id => id.startsWith('prog:')).slice(5));
  assert.equal(page(), 'univDetail');
  assert.deepEqual(app.views.map(v => v.pathView.page), [first, 'univ', 'univDetail']);
  assert.ok(app.views[2].pathView.univId, '어느 대학이었는지도 적는다');
  app.views.pop(); app.fireWindow('popstate', { state: app.views.at(-1) });
  assert.equal(page(), 'univ');
  app.views.pop(); app.fireWindow('popstate', { state: app.views.at(-1) });
  assert.equal(page(), first);
  assert.equal(app.views.length, 1);
  assert.deepEqual(app.replaced, [], '주소는 바꾸지 않는다');
  app.fireWindow('popstate', { state: null });
  assert.equal(page(), first, '우리가 쌓지 않은 칸은 건드리지 않는다');
});
test('뒤로 가기: 보던 서류의 점검과 번역은 글을 비운 채 다시 열리고, 입국 해시 링크는 브라우저가 쌓은 한 칸을 고쳐 쓴다', async t => {
  const app = await openTranslate(t, { href: 'https://synk.im/path/app/' });
  const page = () => app.root.querySelector('.app-shell').getAttribute('data-page');
  app.click('nav', '[data-page="path"]');
  for (const [action, to] of [['dcOpen', 'doccheck'], ['trOpen', 'translate']]) {
    app.click(action, '[data-id="wku-ug-grad"]');
    assert.equal(page(), to);
    assert.equal(JSON.stringify(app.views.at(-1)), JSON.stringify({ pathView: { page: to, docId: 'wku-ug-grad', prog: 'wku-ug' } }), '기록에는 서류 이름표만 적는다');
    app.click('nav', '[data-page="path"]');
    app.views.pop(); app.fireWindow('popstate', { state: app.views.at(-1) });
    assert.equal(page(), to);
    app.click('nav', '[data-page="path"]');
  }
  app.click('nav', '[data-page="univ"]'); clickUnivOpen(app, 'jj-ug'); app.click('pathPick', '[data-id="jj-ug"]');
  app.fireWindow('popstate', { state: { pathView: { page: 'doccheck', docId: 'wku-ug-grad', prog: 'wku-ug' } } });
  assert.equal(page(), 'doccheck', '준비 대학을 바꿨어도 앞 대학에서 보던 서류가 열린다');
  assert.equal(app.root.querySelector('h1').textContent.includes('졸업(예정)증명서'), true);
  app.click('nav', '[data-page="path"]');
  const before = app.views.length;
  app.location.hash = '#arrival72'; app.fireWindow('hashchange');
  assert.equal(page(), 'arrival');
  assert.equal(app.views.length, before, '해시로 생긴 칸 위에 또 쌓지 않는다');
});
// came: 다른 쪽에 다녀온 뒤 앱이 다시 켜진 때. 브라우저가 돌려주는 기록 한 칸과 온 길을 시험이 정한다.
const cameBack = (pathView, extra = {}) => ({ href: 'https://synk.im/path/app/', programs: studyData.programsFor(studyData.PROGRAMS, true), raw: studyGoalDocument(), came: { state: { pathView }, ...extra } });
const pageOf = app => app.root.querySelector('.app-shell').getAttribute('data-page');
test('뒤로 가기: 면접 연습에 다녀오면 앱이 다시 켜져도 보던 화면이 열리고, 그 칸을 덮어쓰지 않는다', async t => {
  for (const view of [{ page: 'path' }, { page: 'practice' }, { page: 'univDetail', univId: 'wku-ug' }, { page: 'doccheck', docId: 'wku-ug-grad', prog: 'wku-ug' }, { page: 'translate', docId: 'wku-ug-grad', prog: 'wku-ug' }]) {
    const app = await boot(t, cameBack(view));
    assert.equal(pageOf(app), view.page);
    assert.equal(JSON.stringify(app.views), JSON.stringify([{ pathView: view }]), '돌아온 칸은 그대로다');
    app.click('nav', '[data-page="univ"]');
    assert.deepEqual(app.views.map(v => v.pathView.page), [view.page, 'univ'], '그다음 화면은 그 위에 쌓인다');
    app.views.pop(); app.fireWindow('popstate', { state: app.views.at(-1) });
    assert.equal(pageOf(app), view.page);
  }
});
test('뒤로 가기: 새로 고침과 새로 연 주소, 모르는 화면, 내용이 메모리에만 있던 화면은 전처럼 첫 화면을 연다', async t => {
  for (const [view, type] of [[{ page: 'path' }, 'reload'], [{ page: 'path' }, 'navigate'], [{ page: 'nope' }], [{ page: 'constructor' }], [{ page: 'studyConsent' }], [{ page: 'askBrief' }], [undefined]]) {
    const app = await boot(t, cameBack(view, type ? { type } : {}));
    assert.equal(pageOf(app), 'today', JSON.stringify([view, type]));
    assert.equal(app.views.at(-1).pathView.page, 'today');
  }
  const gone = await boot(t, cameBack({ page: 'doccheck', docId: 'no-such-doc', prog: 'wku-ug' }));
  assert.equal(pageOf(gone), 'path', '없어진 서류면 서류 화면을 연다');
  assert.equal(gone.views.at(-1).pathView.page, 'path');
});
test('뒤로 가기: 로그인한 분은 계정과 조건을 읽는 동안에도 보던 서류를 지키고, 그 사이 다른 화면으로 가시면 끌어오지 않는다', async t => {
  const wait = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)); };
  const view = { page: 'doccheck', docId: 'wku-ug-grad', prog: 'wku-ug' };
  for (const leaves of [false, true]) {
    let open; const studyGate = new Promise(resolve => { open = resolve; });
    const app = await boot(t, { ...cameBack(view), signedIn: true, study: true, remoteGoal: 'study', studyGate });
    assert.equal(pageOf(app), 'doccheck');
    if (leaves) app.click('nav', '[data-page="univ"]');
    open(); await wait();
    assert.equal(pageOf(app), leaves ? 'univ' : 'doccheck');
    assert.deepEqual(app.views.map(v => v.pathView.page), leaves ? ['doccheck', 'univ'] : ['doccheck']);
  }
  const empty = await boot(t, { ...cameBack(view), signedIn: true, emptyAccount: true });
  assert.equal(pageOf(empty), 'profile', '계정 자료를 고르셔야 하면 그 화면이 먼저다');
});
test('뒤로 가기: 입국 해시가 붙은 주소로 돌아오면 입국 화면이 먼저다', async t => {
  const app = await boot(t, { ...cameBack({ page: 'path' }), href: 'https://synk.im/path/app/#arrival' });
  assert.equal(pageOf(app), 'arrival');
});
test('입국 첫 72시간 딥링크: hashchange로 들어와도 이미 고른 목표는 그대로 두고 입국 화면을 열며, #arrival은 화면만 연다', async t => {
  const jobDoc = JSON.stringify({ ...createPathDocument('ko'), state: stateModel.updateProfile(stateModel.createInitialState('ko'), { onboarded: true, primaryGoal: 'job' }, '2026-11-21T00:00:00.000Z') });
  const studyRaw = JSON.stringify({ v: 1, owner: 'guest', marker: 'keep-me' });
  const app = await boot(t, { raw: jobDoc, seed: { [studyProfile.STUDY_KEY]: studyRaw }, clock: SETTLE_CLOCK, href: 'https://synk.im/path/app/?lang=en' });
  assert.notEqual(app.root.querySelector('.app-shell').getAttribute('data-page'), 'arrival');
  assert.deepEqual(app.replaced, [], '해시가 없으면 주소를 건드리지 않는다');
  app.location.hash = '#other'; app.fireWindow('hashchange');
  assert.notEqual(app.root.querySelector('.app-shell').getAttribute('data-page'), 'arrival', '다른 해시는 무시한다');
  assert.equal(JSON.parse(app.saved()).state.primaryGoal, 'job');
  app.location.hash = '#arrival72'; app.fireWindow('hashchange');
  assert.equal(app.root.querySelector('.app-shell').getAttribute('data-page'), 'arrival');
  assert.equal(app.root.querySelector('h1').textContent, '입국 첫 90일');
  assert.equal(JSON.parse(app.saved()).state.primaryGoal, 'job', '이미 시작한 사람의 목표는 그대로 둔다');
  assert.equal(app.document.activeElement?.id, 'sd-arr-g-first72');
  assert.deepEqual(app.replaced, ['/path/app/?lang=en']);
  assert.equal(app.record(studyProfile.STUDY_KEY), studyRaw);
  app.click('nav', '#sd-arr-back');
  app.location.hash = '#arrival'; app.fireWindow('hashchange');
  assert.equal(app.root.querySelector('.app-shell').getAttribute('data-page'), 'arrival');
  assert.equal(app.document.activeElement?.id, 'sd-arr-title', '#arrival은 머리 제목에 초점을 둔다');
  assert.deepEqual(app.replaced, ['/path/app/?lang=en', '/path/app/?lang=en']);
});
test('입국 첫 72시간 딥링크: 로그인한 사용자의 계정 문서가 비어 있어도 손님 문서를 먼저 덮지 않고 첫 72시간 화면을 연다(F2)', async t => {
  const emptyGuest = JSON.stringify(createPathDocument('ko'));
  const app = await boot(t, { raw: emptyGuest, signedIn: true, emptyAccount: true, clock: SETTLE_CLOCK, href: 'https://synk.im/path/app/#arrival72' });
  assert.equal(app.root.querySelector('.app-shell').getAttribute('data-page'), 'arrival');
  assert.ok(app.root.querySelector('#sd-arr-g-first72'));
  assert.equal(app.document.activeElement?.id, 'sd-arr-g-first72');
  assert.equal(app.saved(), emptyGuest, '부팅 중 손님 저장소를 먼저 덮어쓰지 않는다');
  const existing = await boot(t, { raw: emptyGuest, signedIn: true, remoteGoal: 'job', clock: SETTLE_CLOCK, href: 'https://synk.im/path/app/#arrival72' });
  assert.equal(existing.root.querySelector('.app-shell').getAttribute('data-page'), 'arrival');
  assert.equal(existing.document.activeElement?.id, 'sd-arr-g-first72');
  assert.equal(existing.saved(), emptyGuest, '기존 계정 문서가 있어도 손님 저장소는 건드리지 않는다');
});
test('일자리 사다리: 손님이 누르면 바로 다시 세고, 글은 종이에 이스케이프되어 나오고, 복사가 막히면 글 칸을 낸다', async t => {
  const app = await boot(t, { clock: SETTLE_CLOCK });
  app.click('ladderOpen');
  assert.equal(app.root.querySelector('h1').textContent, '일자리까지 남은 칸');
  app.click('ladderSet', '#cl-topik-4');
  assert.equal(app.root.querySelector('#cl-topik-4').getAttribute('aria-pressed'), 'true');
  assert.match(app.announcer.textContent, /남은 칸 4개/);
  const box = app.root.querySelector('#cl-key-name'); box.checked = true; app.event('change', box);
  const name = app.root.querySelector('#cl-in-name'); name.value = '<b>Marin</b>'; app.event('input', name);
  assert.match(app.root.querySelector('#cl-paper').textContent, /<b>Marin<\/b>/);
  assert.ok(app.root.querySelector('#cl-in-name') === name, '치는 칸을 다시 만들지 않는다');
  app.click('ladderCopy'); await settle();
  assert.match(app.root.querySelector('#cl-plain').textContent, /\(TOPIK\): 4급/);
  app.click('setLang', '[data-id="en"]');
  assert.match(app.root.querySelector('#cl-paper').textContent, /Level 4/);
  assert.doesNotMatch(app.root.querySelector('section.sx-ladder').textContent, /[가-힣]/, '영어 화면에 한글이 남지 않는다');
  assert.ok(!app.keys().some(k => /Marin/.test(app.record(k))), '저장소에 적은 글을 남기지 않는다');
});
test('일자리 사다리: 찾기와 준비에서도 열리고 로그인 계정이 바뀌면 비운다', async t => {
  const app = await boot(t, { signedIn: true, clock: SETTLE_CLOCK });
  app.click('nav', '[data-page="explore"]'); app.click('ladderOpen');
  openPrepare(app); app.click('ladderOpen');
  app.click('ladderSet', '#cl-topik-4');
  app.click('nav', '[data-page="profile"]'); app.click('clearGuest');
  app.click('nav', '[data-page="explore"]'); app.click('ladderOpen');
  assert.equal(app.root.querySelector('#cl-topik-4').getAttribute('aria-pressed'), 'true', '로그인한 사람의 값은 임시 자료 초기화로 지우지 않는다');
  app.switchOwner('other'); await settle();
  app.click('ladderOpen');
  assert.equal(app.root.querySelector('#cl-topik-4').getAttribute('aria-pressed'), 'false');
});
test('일자리 사다리: 연 탭으로 돌아가고 활성 탭도 그 탭이다', async t => {
  // 준비 일정은 할 일이 있는 사람의 내 길 판에서 연다(기본 문서는 쓰던 지원 글이 하나 있다).
  const app = await boot(t, { clock: SETTLE_CLOCK });
  // 새 겉: 준비 일정은 내 길 아래 화면이고, 휴대폰 아래 탭에 없는 일자리는 「더 보기」가 켜진다.
  const bars = { explore: [['explore'], ['more']], today: [['today'], ['today']], prepare: [['today'], ['today']] };
  for (const page of ['explore', 'today', 'prepare']) {
    if (page === 'prepare') openPrepare(app); else app.click('nav', `[data-page="${page}"]`);
    app.click('ladderOpen');
    assert.deepEqual([navCurrent(app), navCurrent(app, 'nav.tabbar')], bars[page], page);
    assert.equal(app.root.querySelector('#cl-back').getAttribute('data-page'), page);
    app.click('nav', '#cl-back');
    assert.ok(app.root.querySelector('#cl-entry'));
  }
  app.click('ladderOpen');
  const sel = app.root.querySelector('#cl-target');
  assert.doesNotMatch(app.root.querySelector('#cl-paper').textContent, /희망 분야/);
  sel.value = 'tech-e71'; app.event('change', sel);
  assert.match(app.root.querySelector('#cl-paper').textContent, /E-7-1/);
});

test('연습: 일터 일곱 장면과 입학 면접, 브라우저 로컬 완주 도장 표시(서버 전송 없음), 영어 ?lang=en 링크 전파', async t => {
  const vrStore = {
    getItem(key) {
      return key === 'synk-path-vr-stamps'
        ? JSON.stringify({ hotel: { doneAt: '2026-12-08' }, startup: { doneAt: '2026-12-08' }, airport: { doneAt: '2026-12-08' } })
        : null;
    },
    setItem() { throw new Error('path-app must never write vr localStorage'); }
  };
  // 새 겉: 옛 오늘 화면의 VR 카드 여덟은 연습 메뉴의 장면 여덟(입학 면접과 일터 일곱)이다. 장면을 고르면 그 장면의 링크 하나가 판 아래 단추로 온다.
  const app = await boot(t, { vrLocalStorage: vrStore });
  app.click('nav', '[data-page="practice"]');
  const rows = () => app.root.querySelectorAll('button[data-action="scene"]');
  assert.equal(rows().length, 8);
  assert.equal(rows().filter(b => b.querySelector('i')).length, 3, '다녀온 곳 셋에 표시');
  assert.match(pageText(app), /일터 7곳 가운데 3곳을 다녀왔어요/);
  const more = () => app.root.querySelector('.more-row').querySelectorAll('a').map(a => a.getAttribute('href'));
  assert.ok(more().includes('https://synk.im/path/vr/'));
  assert.ok(more().includes('https://synk.im/path/vr/#phrasebook'));
  const sceneLink = id => { app.click('scene', `[data-id="${id}"]`); return app.root.querySelector('.dock').querySelector('a')?.getAttribute('href') || null; };

  app.click('setLang', '[data-id="en"]');
  assert.match(pageText(app), /3 of 7 workplaces done/);
  assert.ok(more().includes('https://synk.im/path/vr/?lang=en'));
  assert.ok(more().includes('https://synk.im/path/vr/?lang=en#phrasebook'));
  assert.equal(sceneLink('cafe'), 'https://synk.im/path/cafe/?lang=en');
  assert.equal(sceneLink('startup'), 'https://synk.im/path/startup/?lang=en');
  assert.equal(sceneLink('airport'), 'https://synk.im/path/airport/?lang=en');
  app.click('scene', '[data-id="interview"]');
  assert.ok(app.root.querySelector('.dock').querySelector('button[data-action="interviewOpen"]') || app.root.querySelector('.dock').querySelector('a[href="../interview/study/"]'), '입학 면접은 같은 탭에서 연다');

  const blocked = await boot(t, { vrLocalStorage: { getItem() { throw new Error('blocked'); } } });
  blocked.click('nav', '[data-page="practice"]');
  assert.equal(blocked.root.querySelectorAll('button[data-action="scene"]').length, 8);
  assert.equal(blocked.root.querySelectorAll('button[data-action="scene"]').filter(b => b.querySelector('i')).length, 0);
  assert.match(pageText(blocked), /일터 7곳 가운데 0곳을 다녀왔어요/);
});

/* ── 새 겉(설계 4절, 12절): 동작 대조, 화면마다 h1 하나와 style 없음, 영어 화면, 되돌리기, 저장이 막힌 손님 ── */
// 출발 판(옮기기 전 공개 앱)의 화면이 내던 동작 이름. 옮긴 뒤 빠져도 되는 것은 설계 4절 표의 여섯뿐이다.
const START_ACTIONS = 'accountRetry accountSignIn arrivalAdd arrivalAdd72 arrivalClear arrivalDate arrivalOpen arrivalQuick arrivalToggle askAge askAgeReset askAgree askBriefLeave askBriefRetry askClear askHandoff askLang askOpen askProfile askScreen askSend askStart askText askTopicOff askUrgent body briefAdd briefLine briefNote briefRemove briefRestore briefSend briefWith cancelOnboard careAge careClass careConsent careEdit careEditCancel careMindCancel careMindClear careMindStart careOpen carePick careReload careSend careStop caseDelete caseRead caseSend caseText casesLoad changeGoal channelOpen channelShow clear clearCompare compare confirm consentAge consentGuardian consentRefuse consentSave copy dateConfirm dateIcs dateToggle datesClean dcAge dcEdit dcFresh dcLeave dcMark dcOpen dcSend dcText detail docToggle exploreGoal filter finish interviewOpen jobBoard jobPage jobQuery ladderCopy ladderKey ladderOpen ladderPrint ladderSet ladderStage ladderTarget ladderText loc nav openTask pathPick pickGoal postOpen prepApplied prepStep prepareJob refreshJobs removeJob reset saveJob savedJobs scene searchJobs setGoal setLang settleCarryOk settleClear settleDraft settleEdit settleIcs settleOpen settlePick settleQuick settleSave settleTaskAdd settleTaskDay settleTaskRemove settleTaskText settleTaskToggle settleUnset settleWork skip step1 step2 studyAccountDelete studyAccountRetry studyClear studyCompare studyConsentOpen studyDraftAccount studyDraftPick studyFilter studyInput studyNoticeClose studySet studyUseAccount studyUseTab teenGuardian teenKind teenNote teenSend toggle topic trAge trAgree trCopy trDownload trEdit trFlagged trFresh trGuardian trKind trLeave trOpen trRecheck trSend trText univOpen urgentSend workHoursChange'.split(' ');
const GONE_ACTIONS = ['studyFilter', 'finish', 'step1', 'step2', 'toggle', 'exploreGoal'];
const appSources = () => readdirSync(new URL('./', import.meta.url)).filter(n => n.endsWith('.mjs') && !n.endsWith('.test.mjs'))
  .map(n => readFileSync(new URL(`./${n}`, import.meta.url), 'utf8')).join('\n');
const firstVisit = () => JSON.stringify({ ...createPathDocument('ko'), state: stateModel.createInitialState('ko') });
const shellPage = app => app.root.querySelector('.app-shell')?.getAttribute('data-page');
const realWithDocs = () => { const real = studyData.programsFor(studyData.PROGRAMS, true), program = real.find(p => p.applyRounds.length && docsData.PROGRAM_DOCS[p.id]); return { real, program, today: `${program.applyRounds.at(-1)[0]}T03:00:00Z` }; };
const pickProgram = (app, id) => { app.click('nav', '[data-page="univ"]'); clickUnivOpen(app, id); app.click('pathPick', `[data-id="${id}"]`); app.click('nav', '[data-page="today"]'); };

test('동작 대조: 출발 판의 동작은 빠지기로 한 여섯 말고 모두 새 겉에 남고, 목표 줄은 처음 화면과 목표 없는 내 길에 그려진다', async t => {
  const literal = new Set([...appSources().matchAll(/data-action="([A-Za-z][A-Za-z0-9]*)"/g)].map(m => m[1]));
  const app = await boot(t, { raw: firstVisit() });
  assert.equal(shellPage(app), 'onboard');
  const drawn = new Set(app.root.querySelectorAll('[data-action]').map(b => b.getAttribute('data-action')));
  for (const id of ['study', 'student', 'job']) assert.ok(app.root.querySelector(`button[data-action="pickGoal"][data-id="${id}"]`), `목표 줄 ${id}`);
  app.click('skip');
  assert.equal(shellPage(app), 'today');
  for (const id of ['study', 'student', 'job']) assert.ok(app.root.querySelector(`button[data-action="setGoal"][data-id="${id}"]`), `목표 없는 내 길의 목표 줄 ${id}`);
  for (const b of app.root.querySelectorAll('[data-action]')) drawn.add(b.getAttribute('data-action'));
  assert.deepEqual(START_ACTIONS.filter(a => !GONE_ACTIONS.includes(a) && !literal.has(a) && !drawn.has(a)), []);
});

test('새 겉: 앞 화면 일곱과 깊은 화면은 h1이 하나씩이고, 그린 화면에 style 속성이 없다(보안 정책 style-src self)', async t => {
  const { real, program, today } = realWithDocs();
  const app = await boot(t, { raw: studyGoalDocument(), programs: real, today });
  const check = label => {
    assert.equal(app.root.querySelectorAll('h1').length, 1, `${label}: h1 하나`);
    assert.deepEqual(app.root.querySelectorAll('[style]').map(n => n.getAttribute('style')), [], `${label}: style 없음`);
  };
  check('today');
  pickProgram(app, program.id);
  check('today, 과정 고름');
  for (const page of ['univ', 'path', 'practice', 'arrival', 'explore']) { app.click('nav', `[data-page="${page}"]`); check(page); }
  app.click('askOpen'); await settleAsk(); check('ask');
  app.click('nav', '[data-page="help"]'); check('help');
  app.click('nav', '.me'); check('profile');
  app.click('nav', '[data-page="today"]'); openPrepare(app); check('prepare');
  openChannels(app); check('channels');
  app.click('nav', '[data-page="univ"]'); clickUnivOpen(app, program.id); check('univDetail');
  app.click('nav', '[data-page="cond"]'); check('cond');
  app.click('nav', '[data-page="arrival"]'); app.click('nav', '[data-page="settle"]'); check('settle');
});

test('영어 화면: 앞 화면에 남는 한글은 언어 단추처럼 lang="ko"로 표시한 것뿐이다', async t => {
  const { real, program, today } = realWithDocs();
  const app = await boot(t, { raw: studyGoalDocument(), programs: real, today });
  pickProgram(app, program.id);
  app.click('setLang', '[data-id="en"]');
  const left = () => {
    let text = app.root.textContent;
    for (const n of app.root.querySelectorAll('[lang="ko"]')) text = text.replace(n.textContent, ' ');
    return (text.match(/[^\s]*[가-힣][^\s]*/g) || []);
  };
  assert.deepEqual(left(), [], 'today');
  for (const page of ['univ', 'path', 'practice', 'arrival', 'explore']) { app.click('nav', `[data-page="${page}"]`); assert.deepEqual(left(), [], page); }
});

test('되돌리기: 서류 표시와 과정 바꾸기를 되돌리면 지워진 표시까지 제자리로 오고, 알림은 한 번만 쓰인다', async t => {
  const { real, program, today } = realWithDocs();
  const other = real.find(p => p.id !== program.id && p.applyRounds.length);
  const app = await boot(t, { raw: studyGoalDocument(), programs: real, today });
  pickProgram(app, program.id);
  const id = app.root.querySelector('button[data-action="docToggle"]').getAttribute('data-id');
  const pressed = () => app.root.querySelector(`button[data-action="docToggle"][data-id="${id}"]`)?.getAttribute('aria-pressed');
  assert.equal(pressed(), 'false');
  app.click('docToggle', `[data-id="${id}"]`);
  assert.equal(pressed(), 'true');
  app.layerClick('[data-action="undo"]');
  assert.equal(pressed(), 'false', '표시를 되돌린다');
  assert.equal(app.layer.querySelector('[data-action="undo"]'), null, '되돌린 뒤 알림의 되돌리기 단추는 사라진다');
  // 표시한 채로 과정을 바꾸면 표시가 지워진다. 그 자리에서 되돌리면 과정과 지워진 표시가 함께 돌아온다.
  app.click('docToggle', `[data-id="${id}"]`);
  app.click('nav', '[data-page="univ"]');
  assert.equal(app.layer.querySelector('[data-action="undo"]'), null, '다른 화면으로 가면 앞 화면의 되돌리기는 내려간다');
  clickUnivOpen(app, other.id);
  app.click('pathPick', `[data-id="${other.id}"]`);
  const switched = JSON.parse(app.record(STUDY_KEY));
  assert.equal(switched.target, other.id, '되돌리기 전에 과정이 실제로 바뀌었다');
  assert.equal(switched.docs.some(d => d.id === id), false, '앞 과정의 서류 표시는 지워졌다');
  app.layerClick('[data-action="undo"]');
  app.click('nav', '[data-page="today"]');
  assert.equal(pressed(), 'true', '지워진 표시까지 돌아온다');
  assert.match(app.root.querySelector('#pane').textContent, new RegExp(studyData.PROGRAMS.find(p => p.id === program.id).name.ko.split(' ')[0]));
});

test('브라우저 저장이 막힌 손님: 언어를 먼저 바꾸거나 둘러보기로 들어와도 목표를 골라 내 길에 들어온다', async t => {
  const a = await boot(t, { raw: firstVisit(), failWrite: true });
  a.click('setLang', '[data-id="en"]');
  a.click('pickGoal', '[data-id="job"]');
  assert.equal(shellPage(a), 'today');
  assert.match(a.root.querySelector('h1').textContent, /[A-Za-z]/, '영어 그대로');
  const b = await boot(t, { raw: firstVisit(), failWrite: true });
  b.click('skip');
  assert.equal(shellPage(b), 'today');
  b.click('setGoal', '[data-id="study"]');
  assert.equal(shellPage(b), 'today');
  assert.ok(b.root.querySelector('.chap'), '목표를 고른 내 길의 걸음 띠');
  assert.equal(b.root.querySelector('button[data-action="setGoal"]'), null);
});

test('로그인했지만 계정 자료가 아직 없으면 내 정보로 보내되, 물어보기(맨 위 「위험해요」)는 그대로 연다', async t => {
  const app = await boot(t, { signedIn: true, emptyAccount: true });
  assert.equal(shellPage(app), 'profile');
  app.click('askOpen'); await settleAsk();
  assert.equal(shellPage(app), 'ask');
  assert.ok(app.root.querySelector('button[data-action="askUrgent"]'), '위험해요');
});

test('일자리 메뉴: 유학 목표여도 기본 거르기는 「전체」라 공고 자리가 보이고, 유학 거르기는 눌러야 고른다', async t => {
  const app = await boot(t, { raw: studyGoalDocument() });
  app.click('nav', '[data-page="explore"]');
  assert.equal(app.root.querySelector('button[data-action="filter"][data-id="all"]').getAttribute('aria-pressed'), 'true');
  app.click('filter', '[data-id="study"]');
  assert.equal(app.root.querySelector('button[data-action="filter"][data-id="study"]').getAttribute('aria-pressed'), 'true');
});
/* ── 검수 path-c-move-1216b(GPT 아스트라)에서 고친 것 ── */
test('근거 찾기 기록: 같은 탭에서 로그아웃하면 앞 계정이 찾은 결과와 기록을 다시 보이지 않는다(검수 B1)', async t => {
  const app = await openAsk(t, { raw: studyGoalDocument(), programs: studyData.programsFor(studyData.PROGRAMS, true) });
  app.click('evAsk', '[data-q]');
  assert.ok(app.root.querySelector('article.ans'), '찾은 결과가 보인다');
  app.click('nav', '[data-page="profile"]');
  app.setConfirmation(true);
  app.click('accountSignOut');
  assert.ok(await until(() => app.providerSignOuts() === 1));
  await settle();
  app.click('askOpen');
  await settleAsk();
  assert.equal(app.root.querySelector('article.ans'), null, '앞 계정의 결과를 다시 보이지 않는다');
  assert.equal(app.root.querySelector('button[data-action="evPick"]'), null, '앞 계정의 물음 기록도 없다');
  assert.ok(app.root.querySelector('button[data-action="evAsk"][data-q]'), '처음처럼 보기 질문부터 보인다');
});

test('공고 저장 되돌리기: 저장을 지운 뒤 되돌리면 실시간 목록의 수정본이 아니라 저장해 둔 그 판을 되살린다(검수 B2)', async t => {
  const at = '2026-12-02T00:15:00.000Z';
  const config = {
    version: 1, supabaseUrl: 'https://auth.example', accountApiUrl: 'https://jobs.example',
    supabasePublishableKey: 'sb_publishable_synthetic_only', portalUrl: 'https://synk.im/id/',
    clients: { 'path-app': { clientId: 'test-path', redirectUri: 'https://synk.im/path/app/' } },
  };
  const payload = title => Response.json({ ok: true, scope: 'synk-path-jobs', jobs: [{ id: 'greenhouse-moloco-7', provider: 'greenhouse', board: 'moloco', jobId: '7',
    company: 'Moloco', title, location: 'Seoul, South Korea', url: 'https://boards.greenhouse.io/moloco/jobs/7', employmentType: null, observedAt: at, updatedAt: at }], sources: [{
    provider: 'greenhouse', board: 'moloco', company: 'Moloco', status: 'fresh', complete: true, observedAt: at, attemptedAt: at,
    retryAfter: null, error: null, evidence: { careerUrl: 'https://www.moloco.com/company/careers', documentationUrl: 'https://docs.greenhouse.io/job-board.html', verifiedAt: at },
  }] });
  let response = payload('Engineer A');
  const app = await boot(t, { jobsFetcher: async url => new URL(url).pathname.endsWith('/config.json') ? Response.json(config) : response });
  app.click('nav', '[data-page="explore"]');
  await settle();
  const savedEntry = () => (JSON.parse(app.saved()).savedJobs || []).find(j => j.jobId === '7') || null;
  app.click('saveJob', '[data-id="greenhouse-moloco-7"]');
  const first = savedEntry();
  assert.equal(first?.snapshot?.title, 'Engineer A');
  response = payload('Engineer A (revised)');
  app.click('refreshJobs');
  await settle();
  app.click('removeJob', '[data-id="greenhouse-moloco-7"]');
  assert.equal(savedEntry(), null);
  app.layerClick('[data-action="undo"]');
  assert.deepEqual(savedEntry(), first, '저장해 둔 그 판(제목과 저장한 때까지)을 되살린다');
});

test('입국 딥링크: 번역 초안에서 떠나기를 취소하면 화면과 초안은 두고 주소의 입국 해시만 지운다(검수 B3)', async t => {
  const { server } = fakeTranslateServer();
  const app = await openTranslate(t, { signedIn: true, translateServer: server, href: 'https://synk.im/path/app/?lang=ko' });
  app.click('trOpen', '[data-id="wku-ug-grad"]');
  fillTranslate(app);
  app.click('trSend');
  await settle();
  assert.match(pageText(app), /번역 초안 — 번역본이 아니에요/);
  const page = app.root.querySelector('.app-shell').getAttribute('data-page');
  const before = app.replaced.length;
  app.setConfirmation(false);
  app.location.hash = '#arrival72'; app.fireWindow('hashchange');
  assert.match(app.confirmations.at(-1), /초안이 지워져요/);
  assert.equal(app.root.querySelector('.app-shell').getAttribute('data-page'), page, '머물면 화면을 바꾸지 않는다');
  assert.match(pageText(app), /번역 초안 — 번역본이 아니에요/, '초안은 그대로 둔다');
  assert.equal(app.location.hash, '', '취소한 갈 곳을 주소에 남기지 않는다(같은 링크를 다시 누르면 다시 묻는다)');
  assert.deepEqual(app.replaced.slice(before), ['/path/app/?lang=ko'], '쿼리는 남긴다');
});

test('서류 묶음 띠: 묶음을 고르면 판에서도 그 묶음 머리로 옮기고 초점을 둔다(검수 path-c-move-1216b Opus 대체 F2)', async t => {
  const real = studyData.programsFor(studyData.PROGRAMS, true);
  const app = await boot(t, { raw: studyGoalDocument(), programs: real });
  app.click('nav', '[data-page="univ"]');
  clickUnivOpen(app, 'wku-ug');
  app.click('pathPick', '[data-id="wku-ug"]');
  app.click('nav', '[data-page="path"]');
  const heads = app.root.querySelectorAll('h2.sx-h').filter(h => h.id.startsWith('sx-stage-'));
  const chips = app.root.querySelectorAll('button[data-action="docGroup"]');
  assert.ok(chips.length >= 2 && chips.length === heads.length, '띠의 묶음과 판의 묶음 머리가 같은 수다');
  assert.ok(heads.every(h => h.getAttribute('tabindex') === '-1'), '묶음 머리는 초점을 받을 수 있다');
  // 판(.pane-body)이 굴러가는 넓은 화면을 흉내 낸다: 판의 위는 100, 묶음 머리는 판 안 300 + 500 × 순서에 있다.
  const ids = heads.map(h => h.id), proto = Element.prototype, own = ['getBoundingClientRect', 'scrollHeight', 'clientHeight', 'scrollTop'];
  let scrolledShell = false;
  Object.defineProperty(proto, 'scrollHeight', { configurable: true, get() { return 4000; } });
  Object.defineProperty(proto, 'clientHeight', { configurable: true, get() { return 700; } });
  Object.defineProperty(proto, 'scrollTop', { configurable: true, get() { return this._st || 0; }, set(v) { if (!String(this.getAttribute('class') || '').includes('pane-body')) scrolledShell = true; this._st = v; } });
  proto.getBoundingClientRect = function () {
    const i = ids.indexOf(this.id);
    return { top: i >= 0 ? 100 + 300 + i * 500 - (this.closest('.pane-body')?._st || 0) : 100, bottom: 0 };
  };
  t.after(() => { for (const k of own) delete proto[k]; });
  const last = chips.length - 1, paneTop = () => app.root.querySelector('.pane-body').scrollTop;
  app.click('docGroup', `[data-id="${last}"]`);
  assert.equal(paneTop(), 300 + last * 500 - 12, '판만 굴려 고른 묶음의 머리를 판 위쪽에 둔다');
  assert.equal(app.document.activeElement?.id, ids[last], '초점도 그 묶음 머리에 둔다');
  app.click('docGroup', '[data-id="0"]');
  assert.equal(paneTop(), 300 - 12);
  assert.equal(app.document.activeElement?.id, ids[0]);
  assert.equal(scrolledShell, false, '판 밖의 틀은 굴리지 않는다');
});

test('서류 화면: 과정을 고르기 전에는 「대학 보기」 하나 대신 세 과정 바로 고르기를 보이고, 고르면 그 과정의 서류가 바로 열린다(설계 5절, 검수 path-c-move-1216b Opus 대체 F3)', async t => {
  const real = studyData.programsFor(studyData.PROGRAMS, true);
  const app = await boot(t, { raw: studyGoalDocument(), programs: real });
  app.click('nav', '[data-page="path"]');
  assert.match(pageText(app), /준비할 과정을 골라 주세요/);
  assert.match(pageText(app), /대학 화면에서 과정을 열고/);
  assert.doesNotMatch(pageText(app), /대학 탭/);
  assert.deepEqual(app.root.querySelectorAll('button[data-action="pathPick"]').map(b => b.getAttribute('data-id')), ['wku-ug', 'jj-ug', 'jbnu-ug']);
  assert.ok(app.root.querySelector('button[data-action="nav"][data-page="univ"]'), '대학 목록으로 가는 길도 남는다');
  app.click('pathPick', '[data-id="jj-ug"]');
  assert.equal(JSON.parse(app.record(STUDY_KEY)).target, 'jj-ug');
  assert.deepEqual(navCurrent(app), ['path'], '서류 화면에 머문다');
  assert.equal(app.root.querySelectorAll('button[data-action="pathPick"][data-id="wku-ug"]').length, 0, '고른 뒤에는 고르기 줄 대신 그 과정의 서류를 보인다');
  assert.ok(app.root.querySelectorAll('button[data-action="docGroup"]').length >= 1);
});

test('화면 글에 없어진 화면 이름(오늘 화면, 도움 탭, Schools tab 같은)이 남지 않는다(검수 path-c-move-1216b Opus 대체 F4)', () => {
  // 알려진 후속(범위 밖 파일이거나 범위 밖 시험이 지금 글을 기대해 다음 사슬에서 고칠 글)을 [파일, 글 조각, 까닭]으로 둔다.
  // 동의 문장 판 2에서 「끈 채널」을 고쳤다. 다시 동의 받는 화면만 바뀐 점을 알리려고 옛 이름을 일부러 든다.
  const LATER = [
    ['consent-ui.mjs', '「끈 채널」 이름만', '다시 동의 화면이 바뀐 점으로 옛 이름을 든다'],
    ['consent-ui.mjs', 'Only the name “channels you turned off”', '같은 까닭(영어)'],
  ];
  const STALE = /오늘 화면|대학 탭|「대학」 탭|준비 탭|탐색 탭|「도움」 탭|도움 탭|「나」 탭|「채널」|채널 모두 보기|이 채널|끈 채널|\b(?:on Today|to Today|Today screen|Today tab|Schools tab|Help tab|Prepare tab|Explore tab|in Prepare|Me tab|this channel|channels you turned off)\b|«Өнөөдөр»|«Тусламж»/;
  const dir = new URL('.', import.meta.url), found = [];
  for (const f of readdirSync(dir).filter(n => n.endsWith('.mjs') && !n.endsWith('.test.mjs'))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const [s] of src.matchAll(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g)) {
      if (!STALE.test(s)) continue;
      if (LATER.some(([file, part]) => file === f && (!part || s.includes(part)))) continue;
      found.push(`${f}: ${s.replace(/\s+/g, ' ').slice(0, 90)}`);
    }
  }
  assert.deepEqual(found, []);
});

test('인쇄: 「내 기록 한 장」은 사진 무대와 머리줄, 사진 글 없이 첫 장 맨 위부터 찍는다(검수 path-c-move-1216b Opus 대체 F5)', () => {
  const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  const print = css.slice(css.indexOf('@media print{'), css.indexOf('.sx-l-paper dl>div{border-bottom-color:#999}'));
  assert.match(print, /#stage,#layer\{display:none!important\}/);
  assert.match(print, /\.app-shell\[data-page=ladder\] :is\(\.skip,\.top,\.cap,\.segs,\.strip,\.dock,\.tabbar,\.sheet,\.sheet-scrim\)\{display:none!important\}/);
  assert.match(print, /\.app-shell\[data-page=ladder\],\.app-shell\[data-page=ladder\] :is\(\.view,\.pane,\.pane-body\)\{display:block!important;position:static!important;[^}]*height:auto!important;[^}]*overflow:visible!important;[^}]*padding:0!important/);
});

test('휴대폰 길게 누르기: 메뉴를 연 손을 뗄 때 오는 click 한 번은 먹고, 같은 누름의 contextmenu로 두 번 열지 않으며, 다음 누름은 그대로 받는다(검수 path-c-move-1216b Opus 대체 F6)', () => {
  const root = new Element('div', { id: 'app' }), layer = new Element('div', { id: 'layer' });
  root.innerHTML = '<ul><li class="item"><button type="button" class="item-t">줄</button></li></ul>';
  const docEvents = {}, timers = [];
  let asked = 0;
  const doc = { activeElement: null, getElementById: id => (id === 'layer' ? layer : null), createElement: tag => new Element(tag), addEventListener: (type, cb) => { (docEvents[type] ||= []).push(cb); } };
  const win = { setTimeout: f => { const h = { f, off: false }; timers.push(h); return h; }, clearTimeout: h => { if (h) h.off = true; }, addEventListener() {} };
  const runTimers = () => { for (const h of timers.splice(0)) if (!h.off) h.f(); };
  handsMod.createHands({ doc, win, root, run() {}, items: () => [], t: k => k, rowMenu: () => { asked += 1; return [{ label: '열기', icon: 'fwd' }]; } });
  const btn = root.querySelector('button.item-t');
  // 문서의 잡기 단계(capture)가 먼저, 줄의 듣기가 다음
  const fire = (type, extra = {}) => {
    for (const cb of docEvents[type] || []) cb({ type, target: btn, ...extra });
    for (const cb of root.events.get(type) || []) cb({ type, target: btn, ...extra });
  };
  const tapLayer = () => { for (const cb of docEvents.touchstart || []) cb({ type: 'touchstart', target: layer }); };
  const click = () => {
    let eaten = false;
    for (const cb of docEvents.click || []) cb({ type: 'click', target: btn, preventDefault() { eaten = true; }, stopPropagation() {} });
    return eaten;
  };
  const press = { touches: [{ clientX: 10, clientY: 20 }] };
  fire('touchstart', press); runTimers();
  assert.ok(layer.querySelector('.menu'), '길게 누르면 메뉴가 열린다');
  let prevented = false;
  fire('contextmenu', { clientX: 10, clientY: 20, preventDefault() { prevented = true; } });
  assert.equal(asked, 1, '같은 누름의 contextmenu로 메뉴를 다시 열지 않는다');
  assert.equal(prevented, true);
  fire('touchend');
  assert.equal(click(), true, '메뉴를 연 손을 뗄 때 오는 click은 먹는다');
  assert.equal(click(), false, '그다음 click은 그대로 받는다');
  fire('touchstart', press); runTimers(); fire('touchend');
  assert.equal(asked, 2);
  tapLayer();
  assert.equal(click(), false, '열린 메뉴의 줄을 새로 누르면 그 click은 받는다');
  fire('touchstart', press); fire('touchend'); runTimers();
  assert.equal(click(), false, '짧게 누르면 click을 그대로 받는다');
  assert.equal(asked, 2, '짧게 누르면 메뉴를 열지 않는다');
  fire('touchstart', press);
  fire('contextmenu', { clientX: 10, clientY: 20, preventDefault() {} });
  runTimers();
  assert.equal(asked, 3, 'contextmenu가 먼저 와도 메뉴는 한 번만 연다');
  fire('touchend');
  assert.equal(click(), true);
  fire('contextmenu', { clientX: 10, clientY: 20, preventDefault() {} });
  assert.equal(asked, 4, '마우스 오른쪽 단추는 그대로 메뉴를 연다');
  assert.equal(click(), false, '마우스로 연 메뉴 뒤의 click은 먹지 않는다');
});

test('사진 무대: 첫 사진이 풀리기 전에 A → B → A로 바꿔도 마지막 요청의 사진 하나만 켜고 무대를 비우지 않는다(검수 C1)', async () => {
  const kids = [], waits = [], timers = [];
  const stage = { setAttribute() {}, querySelectorAll: () => kids.slice(), appendChild(n) { kids.push(n); } };
  const img = () => {
    const el = { on: new Set(), remove() { const i = kids.indexOf(el); if (i >= 0) kids.splice(i, 1); } };
    el.classList = { add: c => el.on.add(c), remove: c => el.on.delete(c) };
    el.decode = () => new Promise(ok => waits.push({ el, ok }));
    return el;
  };
  const doc = { getElementById: id => (id === 'stage' ? stage : null), createElement: img };
  const win = { setTimeout: f => { timers.push(f); return timers.length; }, clearTimeout() {} };
  const hands = handsMod.createHands({ doc, win, root: null, run() {}, items: () => [], t: k => k });
  const A = { src: 'a.webp', w: 10, h: 10 }, B = { src: 'b.webp', w: 10, h: 10 };
  hands.showPhoto('a', A); hands.showPhoto('b', B); hands.showPhoto('a', A);
  assert.equal(waits.length, 3);
  for (const w of waits) w.ok();
  await settle();
  for (const f of timers.splice(0)) f();
  assert.equal(kids.length, 1, '사진 하나가 남는다');
  assert.equal(kids[0], waits[2].el, '마지막 요청의 사진이다');
  assert.ok(kids[0].on.has('on'));
});

test('찾기 창: 열린 동안 앱은 inert이고 Tab과 Shift Tab은 창 안에 머물며, 다시 열어도 Esc로 닫으면 처음 누른 단추로 돌아간다(검수 C2, C3)', async t => {
  const app = await boot(t, { raw: studyGoalDocument() });
  const opener = app.root.querySelector('button[data-action="find"]');
  opener.focus();
  app.click('find');
  let input = app.layer.querySelector('#find-q');
  assert.equal(app.document.activeElement, input);
  assert.equal(app.root.inert, true, '창이 열린 동안 배경 앱은 inert');
  for (const shiftKey of [false, true]) {
    let prevented = false;
    app.layerEvent('keydown', input, { key: 'Tab', shiftKey, preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(app.document.activeElement, input, '초점이 창 밖으로 빠지지 않는다');
  }
  app.click('find');
  input = app.layer.querySelector('#find-q');
  app.layerEvent('keydown', input, { key: 'Escape' });
  assert.equal(app.layer.querySelector('#find-q'), null);
  assert.equal(app.root.inert, false);
  assert.equal(app.document.activeElement, opener, '층을 다시 열어도 처음 누른 단추로 돌아온다');
});

test('근거 찾기: 영어 물음의 constructor 같은 낱말도 오류 없이 찾는다(검수 C4)', () => {
  const r = findEvidence('constructor toString hasOwnProperty', { lang: 'en', programs: studyData.programsFor(studyData.PROGRAMS, true), rules: [], target: null, now: new Date('2026-12-16T00:00:00Z') });
  assert.ok(Array.isArray(r.hits));
});

// index.html에는 검색 수집기가 읽을 첫 화면이 미리 그려져 있다. 첫 화면 글을 바꾸면 이 시험이 실패하니 그 판도 새로 받아 넣는다.
test('index.html에 미리 그린 첫 화면은 앱이 처음 온 사람에게 그리는 화면과 같다', async t => {
  const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const inner = html.match(/<div id="app">([\s\S]*)<\/div>\n<div id="layer">/)?.[1];
  assert.ok(inner, 'index.html의 #app에 첫 화면이 있다');
  const drawn = new Element('div', { id: 'app' });
  parseInto(drawn, inner);
  const shell = drawn.querySelector('.app-shell');
  assert.ok(shell.hasAttribute('data-pre'), '스크립트가 켜진 브라우저에서 숨길 표시가 있다');
  shell.removeAttribute('data-pre');
  const app = await boot(t, { raw: JSON.stringify(createPathDocument('ko')), publicWeb: true, programs: studyData.PROGRAMS });
  app.root.querySelector('.notices')?.remove();
  assert.equal(drawn.textContent, app.root.textContent);
  assert.equal(drawn.isEqualNode(app.root), true, '글뿐 아니라 짜임도 같다');
  const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  assert.match(css, /@media \(scripting:enabled\)\{#app>\.app-shell\[data-pre\]\{display:none\}\}/);
});

// 동의 문장 판 2(12-17): 옛 판 동의 문서는 다시 동의하기 전까지 읽기만 되고, 다시 동의하거나 계정에서 지우고 이 탭에 둔다(3단계 설계 P1-9).
const oldStudyDoc = (topik = 5, more = {}) => studyShape.createStudyDocument({ ...studyProfile.createProfile(), topik, ...more }, { v: studyShape.MIN_CONSENT_VERSION, at: '2026-11-20T09:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 0 });

test('옛 판 동의 문장에 동의한 계정은 다시 동의를 알리고 고침을 막으며, 다시 동의하면 지금 판으로 계정에 계속 저장한다', async t => {
  assert.ok(studyShape.CONSENT_VERSION > studyShape.MIN_CONSENT_VERSION, '옛 판이 있을 때 뜻이 있는 시험이다');
  const app = await boot(t, { signedIn: true, study: true, studyState: oldStudyDoc(5, { target: 'wku-ug' }), seed: studySeed('guest', { topik: 2 }), programs: studyData.programsFor(studyData.PROGRAMS, true) });
  await settle();
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  assert.match(pageText(app), /동의 내용이 바뀌었어요\. 다시 동의해야 계정에 계속 저장할 수 있고, 그동안은 계정에 저장한 조건을 보기만 할 수 있어요\./);
  assert.doesNotMatch(pageText(app), /이 탭에서 넣은 조건이 계정에 저장된 것과 달라요/, '다시 동의하기 전에는 탭과 견주지 않는다');
  const renewNote = /다시 동의하기 전에는 조건을 고칠 수 없어요\. 위 알림에서 「읽고 정하기」를 눌러 주세요\./;
  assert.match(app.root.querySelector('.sx-store')?.textContent || '', renewNote, '내 조건 화면도 계정 것을 읽기만 한다고 알린다');
  assert.doesNotMatch(pageText(app), /이 조건은 이 탭에만 저장돼요/, '계정에 있는 조건을 이 탭에만 있다고 알리지 않는다');
  app.click('studySet', '[data-key="topik"][data-id="6"]');
  assert.match(app.announcer.textContent, /다시 동의하기 전에는 조건을 고칠 수 없어요/, '바꾼 것처럼 알리지 않고 막힌 까닭을 알린다');
  assert.equal(app.studyRow.saves, 0, '고침을 보내지 않는다');
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 2, '막힌 고침이 탭으로도 가지 않는다');
  app.click('nav', '[data-page="path"]');
  assert.match(pageText(app), renewNote, '서류 화면의 표시 안내도 다시 동의를 기다린다고 알린다');
  assert.doesNotMatch(pageText(app), /표시는 이 탭에만 있어요/);
  openChannels(app);
  assert.doesNotMatch(pageText(app), /넣은 날은 이 탭에만 있어요/, '소식의 날짜 안내도 이 탭에만 있다고 알리지 않는다');
  for (const line of app.root.querySelectorAll('.sx-store-line')) assert.match(line.textContent, renewNote);
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studyConsentOpen');
  const text = pageText(app);
  assert.match(text, /동의 내용이 바뀌었어요\. 읽고 다시 정해 주세요\./);
  assert.match(text, /「끈 채널」 이름만 지금 화면에 맞게 「소식에서 끈 주제」로 바꿨고, 저장하는 것과 쓰는 곳은 그대로예요\./);
  assert.match(text, /내 길에 넣은 날, 소식에서 끈 주제, 고른 과정/);
  assert.match(text, /다시 동의하지 않아도 돼요\. 그러면 계정에 저장한 조건은 지우고 이 탭에만 둬요\. 탭을 닫으면 사라져요\./);
  assert.match(text, /다시 동의하고 계정에 계속 저장/);
  assert.ok(app.root.querySelector('button[data-action="studyRenewRefuse"]'), '계정에서 지우고 이 탭에 두는 단추');
  assert.ok(app.root.querySelector('button.sx-back[data-action="consentBack"]'), '돌아가기는 아무것도 바꾸지 않는다');
  app.click('consentAge', '[data-id="adult"]');
  app.click('consentSave');
  assert.ok(await until(() => app.studyRow.state?.consent.v === studyShape.CONSENT_VERSION), '서버가 다시 동의를 받는다');
  assert.equal(app.studyRow.state.consent.base, 1, '지금 판 번호 기준으로 다시 동의한다');
  assert.equal(app.studyRow.state.consent.minor, false);
  assert.equal(app.studyRow.state.profile.topik, 5, '조건은 계정 것 그대로다');
  assert.ok(await until(() => /다시 동의했어요\. 조건을 계정에 계속 저장해요\./.test(pageText(app))));
  assert.doesNotMatch(pageText(app), /동의 내용이 바뀌었어요/);
  assert.match(pageText(app), /이 탭에서 넣은 조건이 계정에 저장된 것과 달라요/, '다시 동의한 뒤에야 탭과 견준다');
  app.click('studyUseAccount');
  app.click('studySet', '[data-key="topik"][data-id="6"]');
  assert.ok(await until(() => app.studyRow.state?.profile.topik === 6, 4000), '다시 동의한 뒤의 고침은 계정 문서로 간다');
  assert.equal(app.studyRow.state.consent.v, studyShape.CONSENT_VERSION);
});

test('「나」의 유학 준비 자료 칸도 옛 판 동의를 알리고, 다시 동의 화면의 돌아가기는 아무것도 바꾸지 않는다', async t => {
  const app = await boot(t, { signedIn: true, study: true, studyState: oldStudyDoc(5) });
  await settle();
  app.click('nav', '[data-page="profile"]');
  assert.match(pageText(app), /2026-11-20에 처음 동의한 뒤 동의 내용이 바뀌었어요\. 다시 동의해야 계정에 계속 저장할 수 있고, 그동안은 계정에 저장한 조건을 보기만 할 수 있어요\./, '내 정보에서도 그동안은 보기만 된다고 말한다');
  app.click('studyConsentOpen');
  assert.match(pageText(app), /읽고 다시 정해 주세요/);
  app.click('consentBack');
  assert.match(pageText(app), /처음 동의한 뒤 동의 내용이 바뀌었어요/, '연 쪽으로 돌아간다');
  assert.equal(app.studyRow.state.consent.v, studyShape.MIN_CONSENT_VERSION, '계정 문서는 그대로다');
  assert.equal(app.studyRow.saves, 0);
  assert.equal(app.record('synk-path-study-consent-refused') ?? null, null, '돌아가기는 거부가 아니다');
});

test('다시 동의하지 않으면 확인을 받고 계정 문서를 지운 뒤 그 조건을 이 탭에 옮기며, 다시 묻지 않는다', async t => {
  const app = await boot(t, { signedIn: true, study: true, studyState: oldStudyDoc(5) });
  await settle();
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studyConsentOpen');
  app.setConfirmation(false);
  app.click('studyRenewRefuse');
  assert.match(app.confirmations.at(-1), /계정에 저장한 조건을 지우고 이 탭에만 둘까요\? 탭을 닫으면 사라져요\./);
  await settle();
  assert.notEqual(app.studyRow.state, null, '확인을 거절하면 아무것도 지우지 않는다');
  app.setConfirmation(true);
  app.click('studyRenewRefuse');
  assert.ok(await until(() => app.studyRow.state === null), '계정 문서를 지운다');
  assert.ok(await until(() => /계정에서 지우고 이 탭에만 뒀어요\. 탭을 닫으면 사라져요\./.test(pageText(app))));
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 5, '계정의 조건을 이 탭에 옮긴다');
  assert.equal(app.record('synk-path-study-consent-refused'), 'qa-account', '거부를 남긴다');
  assert.doesNotMatch(pageText(app), /동의 내용이 바뀌었어요|다른 곳에서 지워졌어요/);
  app.click('studySet', '[data-key="topik"][data-id="6"]');
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 6, '그 뒤 고침은 탭에 간다');
  assert.doesNotMatch(pageText(app), /이 조건을 계정에 저장하면/, '다시 묻지 않는다');
  assert.equal(app.studyRow.state, null);
});

test('다시 묻는 화면을 보는 사이 다른 기기가 먼저 다시 동의했으면 다시 동의를 눌러도 덮지 않고 그 동의를 이어서 쓴다', async t => {
  const app = await boot(t, { signedIn: true, study: true, studyState: oldStudyDoc(5) });
  await settle();
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studyConsentOpen');
  const other = { v: studyShape.CONSENT_VERSION, at: '2026-11-23T09:00:00.000Z', minor: false, guardian: false, lang: 'en', base: 1 };
  app.studyRow.state = studyShape.createStudyDocument(app.studyRow.state.profile, other); app.studyRow.revision = 2;
  app.click('consentAge', '[data-id="adult"]');
  app.click('consentSave');
  assert.ok(await until(() => /다른 기기에서 이미 다시 동의했어요\. 계정에 저장한 조건을 이어서 써요\./.test(pageText(app))));
  assert.deepEqual(app.studyRow.state.consent, other, '다른 기기의 동의를 덮지 않는다');
  assert.equal(app.studyRow.revision, 2);
  assert.doesNotMatch(pageText(app), /동의 내용이 바뀌었어요|읽고 다시 정해 주세요/);
});

test('계정에서 지우는 동안에는 저장 단추를 「저장하는 중」으로 바꾸지 않고, 두 단추와 다시 묻는 화면 열기를 막는다', async t => {
  const refusing = consentUi.renderStudyConsent({ lang: 'ko', minor: false, renew: true, busy: 'refuse' });
  assert.doesNotMatch(refusing, /저장하는 중/, '지우는 중에 저장한다고 쓰지 않는다');
  assert.match(refusing, /다시 동의하고 계정에 계속 저장/);
  assert.equal((refusing.match(/ disabled aria-disabled="true"/g) || []).length, 5, '돌아가기 · 저장 · 지우기 · 나이 두 단추를 모두 꺼 둔다');
  const savingMinor = consentUi.renderStudyConsent({ lang: 'ko', minor: true, guardian: true, renew: true, busy: 'save' });
  assert.match(savingMinor, /data-action="consentGuardian" disabled aria-disabled="true"/, '저장하는 동안 보호자 확인도 꺼 둔다');
  assert.equal((savingMinor.match(/data-action="consentAge" data-id="[a-z]+" disabled aria-disabled="true"/g) || []).length, 2, '저장하는 동안 나이 고르기도 꺼 둔다');
  assert.doesNotMatch(consentUi.renderStudyConsent({ lang: 'ko', minor: true, guardian: false, renew: true, busy: false }), /data-action="consent(Age|Guardian)"[^>]*disabled/, '쉬는 동안에는 켜 둔다');
  assert.match(consentUi.renderStudyConsent({ lang: 'ko', minor: false, renew: true, busy: 'save' }), /저장하는 중…/);
  const settings = consentUi.renderStudyAccountSettings({ lang: 'ko', phase: 'consented', consent: { at: '2026-11-22T09:00:00.000Z' }, busy: 'refuse' });
  assert.match(settings, /data-action="studyAccountDelete" disabled aria-disabled="true"/, '내 정보의 「계정에서 지우기」도 지우는 동안 꺼 둔다');

  const app = await boot(t, { signedIn: true, study: true, studyState: oldStudyDoc(5) });
  await settle();
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  let release; app.studyRow.deleteGate = new Promise(resolve => { release = resolve; });
  app.setConfirmation(true);
  app.click('studyRenewRefuse');
  await settle();
  for (const action of ['studyConsentOpen', 'studyRenewRefuse']) assert.equal(app.root.querySelector(`[data-action="${action}"]`).getAttribute('aria-disabled'), 'true', '지우는 동안 알림의 단추를 꺼 둔다');
  // 꺼진 단추는 브라우저가 누름을 보내지 않지만, 화면이 그사이 다시 그려지기 전의 누름도 앱이 막는지 본다.
  app.event('click', app.root.querySelector('[data-action="studyConsentOpen"]'));
  assert.doesNotMatch(pageText(app), /읽고 다시 정해 주세요/, '지우는 중에는 다시 묻는 화면을 열지 않는다');
  release();
  assert.ok(await until(() => app.studyRow.state === null));
  assert.ok(await until(() => /계정에서 지우고 이 탭에만 뒀어요\./.test(pageText(app))));
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 5, '계정의 조건을 이 탭에 옮긴다');
});

test('조건이 계정에 없을 때는 조건을 다루는 화면 위에 「계정 저장됨」을 두지 않는다: 이 탭에만 있거나 다시 동의를 기다리는 동안 저장된 것으로 읽히지 않게', async t => {
  const app = await boot(t, { signedIn: true, study: true, studyState: oldStudyDoc(5) });
  await settle();
  const cond = () => { app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]'); };
  app.click('nav', '[data-page="today"]');
  assert.doesNotMatch(pageText(app), /계정 저장됨/, '다시 동의를 기다리는 동안');
  cond();
  assert.match(pageText(app), /보기만 할 수 있어요/);
  assert.doesNotMatch(pageText(app), /계정 저장됨/);
  app.setConfirmation(true);
  app.click('studyRenewRefuse');
  assert.ok(await until(() => /계정에서 지우고 이 탭에만 뒀어요\./.test(pageText(app))));
  assert.match(pageText(app), /이 조건은 이 탭에만 저장돼요/);
  assert.doesNotMatch(pageText(app), /계정 저장됨/, '계정에서 지운 조건 위에 저장됐다고 알리지 않는다');
  app.click('nav', '[data-page="today"]');
  assert.doesNotMatch(pageText(app), /계정 저장됨/, '이 탭에만 있는 조건을 보이는 오늘 화면도 같다');
  app.click('nav', '[data-page="profile"]');
  assert.match(pageText(app), /계정 저장됨/, '내 정보에는 준비 글(계정 문서)의 저장 상태를 그대로 둔다');

  const fresh = await boot(t, { signedIn: true, study: true });
  await settle();
  fresh.click('nav', '[data-page="today"]');
  assert.match(pageText(fresh), /계정 저장됨/, '넣은 조건이 없으면 오늘 화면의 저장 상태는 그대로다');
  fresh.click('nav', '[data-page="univ"]'); fresh.click('nav', '[data-page="cond"]');
  fresh.click('studySet', '[data-key="topik"][data-id="3"]');
  assert.doesNotMatch(pageText(fresh), /계정 저장됨/);
  fresh.click('studyConsentOpen'); fresh.click('consentAge', '[data-id="adult"]'); fresh.click('consentSave');
  assert.ok(await until(() => /계정에 저장했어요\./.test(pageText(fresh))));
  assert.match(pageText(fresh), /계정 저장됨/, '조건을 계정에 저장한 뒤에는 다시 보인다');
});

test('처음 동의를 보내는 사이 다른 쪽에서 고친 조건도 잃지 않는다: 이 탭에 두었다가 서버가 동의를 받은 뒤 계정 문서에 이어 적는다', async t => {
  const app = await boot(t, { signedIn: true, study: true });
  await settle();
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studySet', '[data-key="topik"][data-id="3"]');
  app.click('studyConsentOpen');
  app.click('consentAge', '[data-id="adult"]');
  let release; app.studyRow.saveGate = new Promise(resolve => { release = resolve; });
  app.click('consentSave');
  await settle();
  app.click('nav', '[data-page="profile"]');
  assert.equal(app.root.querySelector('[data-action="studyConsentOpen"]').getAttribute('aria-disabled'), 'true', '보내는 동안 동의 단추를 꺼 둔다');
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studySet', '[data-key="topik"][data-id="6"]');
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 6, '서버가 받기 전의 고침은 이 탭에 남는다');
  assert.equal(app.studyRow.state, null);
  app.click('nav', '[data-page="path"]');
  app.studyRow.saveGate = null; release();
  assert.ok(await until(() => app.studyRow.state?.profile.topik === 6, 4000), '동의한 뒤 그 고침까지 계정에 간다');
  assert.equal(app.studyRow.saves, 2, '동의할 때 보인 조건을 먼저, 그 뒤의 고침을 이어서 보낸다');
  assert.ok(await until(() => /계정에 저장했어요\./.test(pageText(app))));
  assert.doesNotMatch(pageText(app), /이 탭에서 넣은 조건이 계정에 저장된 것과 달라요/, '같은 탭에서 이어 고친 것이라 다시 묻지 않는다');
  assert.doesNotMatch(pageText(app), /내 조건을 계정에 저장할까요/, '옮겨 간 쪽에 그대로 있다');
  assert.ok(app.root.querySelector('[data-action="nav"][data-page="path"][aria-current]') || /서류/.test(pageText(app)));
  assert.equal(JSON.parse(app.record(STUDY_KEY) || '{}').topik ?? null, null, '계정에 옮긴 뒤 탭을 비운다');
});

test('다시 묻는 화면을 보는 사이 다른 기기가 지웠으면 다시 동의를 눌러도 되살리지 않고, 지워졌다고 알린 뒤 다시 묻지 않는다', async t => {
  const app = await boot(t, { signedIn: true, study: true, studyState: oldStudyDoc(5) });
  await settle();
  app.click('nav', '[data-page="profile"]');
  app.click('studyConsentOpen');
  app.studyRow.state = null; app.studyRow.revision = 2; // 다른 기기에서 지움
  app.click('consentAge', '[data-id="adult"]');
  app.click('consentSave');
  assert.ok(await until(() => /계정의 유학 준비 자료가 다른 곳에서 지워졌어요\. 이제 넣는 조건은 이 탭에만 남아요\./.test(pageText(app))), '내 정보로 돌아가며 까닭을 알린다');
  assert.doesNotMatch(pageText(app), /읽고 다시 정해 주세요/);
  assert.equal(app.studyRow.state, null, '지운 문서를 되살리지 않는다');
  assert.equal(app.record('synk-path-study-consent-refused'), 'qa-account', '동의를 거둔 것으로 남긴다');
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studySet', '[data-key="topik"][data-id="6"]');
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 6, '이제 넣는 조건은 이 탭에 남는다');
  assert.doesNotMatch(pageText(app), /이 조건을 계정에 저장하면/, '다시 묻지 않는다');
});

test('다시 동의가 끊긴 뒤에도 「계정에서 지우고 이 탭에만 두기」가 답한다: 계정 것을 다시 불러와 지우고, 못 불러오면 묻지 않고 알린다', async t => {
  const app = await boot(t, { signedIn: true, study: true, studyState: oldStudyDoc(5) });
  await settle();
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studyConsentOpen');
  app.studyRow.loadDown = 'NETWORK'; app.studyRow.down = 'NETWORK';
  app.click('consentAge', '[data-id="adult"]');
  app.click('consentSave');
  assert.ok(await until(() => /다시 동의를 저장하지 못했어요\./.test(pageText(app))));
  app.setConfirmation(true);
  app.click('studyRenewRefuse');
  assert.ok(await until(() => /지우지 못했어요\. 잠시 뒤 다시 시도해 주세요\./.test(pageText(app))), '누른 단추가 아무 일도 하지 않게 두지 않는다');
  assert.equal(app.confirmations.length, 0, '지울 수 있는지 모르는 채 묻지 않는다');
  assert.notEqual(app.studyRow.state, null);
  app.studyRow.loadDown = null; app.studyRow.down = null;
  app.click('studyRenewRefuse');
  assert.ok(await until(() => app.studyRow.state === null), '연결이 돌아오면 다시 불러온 뒤 지운다');
  assert.match(app.confirmations.at(-1), /계정에 저장한 조건을 지우고 이 탭에만 둘까요\?/);
  assert.ok(await until(() => /계정에서 지우고 이 탭에만 뒀어요\./.test(pageText(app))));
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 5);
});

test('다시 동의가 끊긴 사이 다른 기기가 다시 동의했으면, 「계정에서 지우고 이 탭에만 두기」로 화면이 닫힐 때 이 탭의 조건과 바로 견준다', async t => {
  const app = await boot(t, { signedIn: true, study: true, studyState: oldStudyDoc(5), seed: studySeed('guest', { topik: 2 }) });
  await settle();
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studyConsentOpen');
  app.studyRow.loadDown = 'NETWORK'; app.studyRow.down = 'NETWORK';
  app.click('consentAge', '[data-id="adult"]');
  app.click('consentSave');
  assert.ok(await until(() => /다시 동의를 저장하지 못했어요\./.test(pageText(app))));
  // 그사이 다른 기기가 지금 판 동의로 다시 동의했다.
  app.studyRow.state = studyShape.createStudyDocument(app.studyRow.state.profile, { v: studyShape.CONSENT_VERSION, at: '2026-11-23T09:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 1 }); app.studyRow.revision = 2;
  app.studyRow.loadDown = null; app.studyRow.down = null;
  app.setConfirmation(true);
  app.click('studyRenewRefuse');
  assert.ok(await until(() => /다른 기기에서 이미 다시 동의했어요/.test(pageText(app))));
  assert.match(pageText(app), /이 탭에서 넣은 조건이 계정에 저장된 것과 달라요/, '조건을 처음 고칠 때까지 미루지 않고 닫자마자 고르게 한다');
  assert.equal(app.confirmations.length, 0, '지울지 묻지 않는다');
  assert.equal(app.studyRow.revision, 2, '다른 기기의 동의를 지우지 않는다');
});

test('다시 묻는 화면에서 계정에서 지우지 못하면 앞의 실패 글을 지우고 누른 단추 곁에 까닭을 띄운다', async t => {
  const app = await boot(t, { signedIn: true, study: true, studyState: oldStudyDoc(5) });
  await settle();
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studyConsentOpen');
  app.studyRow.failNext = 'NETWORK'; // 다시 동의 저장만 한 번 끊긴다(다시 불러오기는 된다)
  app.click('consentAge', '[data-id="adult"]');
  app.click('consentSave');
  assert.ok(await until(() => /다시 동의를 저장하지 못했어요\./.test(pageText(app))));
  app.studyRow.deleteDown = 'NETWORK';
  app.setConfirmation(true);
  app.click('studyRenewRefuse');
  const note = () => app.root.querySelector('.sx-store.is-warn')?.textContent || '';
  assert.ok(await until(() => /지우지 못했어요\. 잠시 뒤 다시 시도해 주세요\./.test(note())), '다시 묻는 화면의 알림 칸(누른 단추 곁)에 띄운다');
  assert.doesNotMatch(pageText(app), /다시 동의를 저장하지 못했어요\./, '앞의 실패 글을 남기지 않는다');
  assert.notEqual(app.studyRow.state, null);
});

test('다시 묻는 화면에서 다른 기기가 지운 것을 알면, 조건 화면으로 돌아가 지워졌다는 알림을 한 번만 띄운다', async t => {
  // 옛 앱이 남긴 고침 하나가 아직 계정에 닿지 못한 채(보내는 중) 다시 묻는 화면을 연다.
  const draftId = globalThis.crypto.randomUUID();
  const seed = { 'synk-path-study-consent-seen': 'qa-account', ['synk-path-study-account:qa-account:draft:' + draftId]: JSON.stringify({ version: 1, accountId: 'qa-account', draftId, createdAt: '2026-11-21T09:00:00.000Z', baseRevision: 1, state: oldStudyDoc(6), pending: true }) };
  let loaded; const gate = new Promise((resolve) => { loaded = resolve; });
  const app = await boot(t, { signedIn: true, study: true, studyState: oldStudyDoc(5), seed, studyGate: gate });
  app.studyRow.down = 'NETWORK'; loaded();
  await settle();
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studyConsentOpen');
  app.studyRow.state = null; app.studyRow.revision = 2; app.studyRow.down = null; // 다른 기기에서 지웠고 연결이 돌아왔다
  app.click('consentAge', '[data-id="adult"]');
  app.click('consentSave');
  assert.ok(await until(() => /계정의 유학 준비 자료가 다른 곳에서 지워졌어요/.test(pageText(app))));
  await settle();
  assert.equal((pageText(app).match(/계정의 유학 준비 자료가 다른 곳에서 지워졌어요/g) || []).length, 1, '같은 알림을 두 번 띄우지 않는다');
  assert.equal(app.studyRow.state, null);
});

test('로그인 전에 이 탭에 넣어 둔 조건이 계정 것과 다르면 「계정에서 지우고 이 탭에만 두기」가 그것이 바뀐다고 미리 묻고, 취소하면 아무것도 바꾸지 않는다', async t => {
  const app = await boot(t, { signedIn: true, study: true, studyState: oldStudyDoc(5), seed: studySeed('guest', { topik: 2 }) });
  await settle();
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studyConsentOpen');
  app.setConfirmation(false);
  app.click('studyRenewRefuse');
  assert.ok(await until(() => app.confirmations.length > 0));
  assert.match(app.confirmations.at(-1), /로그인 전에 이 탭에 넣어 둔 조건은 계정의 조건으로 바뀌어 없어져요\./, '덮이기 전에 알린다');
  await settle();
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 2, '취소하면 이 탭의 조건을 그대로 둔다');
  assert.notEqual(app.studyRow.state, null, '취소하면 계정에서 지우지 않는다');
  app.setConfirmation(true);
  app.click('studyRenewRefuse');
  assert.ok(await until(() => app.studyRow.state === null));
  assert.ok(await until(() => /계정에서 지우고 이 탭에만 뒀어요\./.test(pageText(app))));
  assert.equal(JSON.parse(app.record(STUDY_KEY)).topik, 5, '확인하면 계정의 조건을 이 탭에 둔다');
});

test('이 탭이 고친 사이 다른 기기에서 지웠다가 새로 동의했으면 그 고침을 계정에 올리지 않았다고 알린다', async t => {
  const app = await boot(t, { signedIn: true, study: true });
  await settle();
  app.click('nav', '[data-page="univ"]'); app.click('nav', '[data-page="cond"]');
  app.click('studySet', '[data-key="topik"][data-id="3"]');
  app.click('studyConsentOpen');
  app.click('consentAge', '[data-id="adult"]');
  app.click('consentSave');
  assert.ok(await until(() => app.studyRow.revision === 1), '서버가 받는다');
  // 다른 기기가 지우고(판 2) 새로 동의했다(판 3).
  app.studyRow.state = studyShape.createStudyDocument({ ...studyProfile.createProfile(), topik: 1 }, { v: studyShape.CONSENT_VERSION, at: '2026-11-23T09:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 2 });
  app.studyRow.revision = 3;
  app.click('studySet', '[data-key="topik"][data-id="6"]');
  assert.ok(app.layer.querySelector('[data-action="undo"]'), '누른 직후에는 되돌리기가 뜬다');
  assert.ok(await until(() => /다른 기기에서 계정 저장 동의가 바뀌어, 방금 고친 내용은 계정에 올라가지 않았어요\./.test(pageText(app)), 4000));
  assert.equal(app.layer.querySelector('[data-action="undo"]'), null, '올라가지 않은 고침의 「했어요 · 되돌리기」는 내린다');
  assert.equal(app.studyRow.state.profile.topik, 1, '옛 동의로 한 고침은 계정에 올라가지 않는다');
  assert.equal(app.studyRow.revision, 3);
  app.click('studyNoticeClose');
  assert.doesNotMatch(pageText(app), /방금 고친 내용은 계정에 올라가지 않았어요/);
});
