// SYNK 지니 1차 시제품 화면. 엔진 코어(packages/genie)를 브라우저에서 그대로 불러 쓴다.
// 모든 동적 글은 textContent와 createElement로만 그린다(HTML 문자열로 그리지 않는다).

import * as G from '../../../packages/genie/src/index.mjs';
import { GenieCloudAdapter, guestEventId, prepareGuestVisit } from './cloud-adapter.mjs';
import { pageIdSession } from './id-session.mjs';
import { geniePortrait, genieScene, mascotUrl } from './portrait.mjs';

import { BrowserLedger, LocalStorageAdapter, STORAGE_KEY, editGuestLedger, noticeKey } from './local-ledger.mjs';
export { LocalStorageAdapter };
const DRAFT_KEY = 'synk-genie:draft';

export class MemoryStorageAdapter {
  constructor() { this.data = { events: [], settings: {}, rev: 0 }; }
  load() { return structuredClone(this.data); }
  peekRev() { return this.data.rev; }
  save({ events, settings }, baseRev = 0, { force = false } = {}) {
    if (!force && this.data.rev > baseRev) return { ok: false, conflict: true, rev: this.data.rev };
    const rev = Math.max(this.data.rev, baseRev) + 1;
    this.data = structuredClone({ events, settings, rev });
    return { ok: true, rev };
  }
  reset(baseRev = 0) { return this.save({ events: [], settings: {} }, baseRev, { force: true }); }
}

/** 읽기는 되는데 쓰기가 막힌 브라우저에서도 기존 원장은 그대로 읽고, 쓸 수 없다는 사실만 알린다. */
function createStorage() {
  let store = null;
  try {
    store = window.localStorage;
    store.getItem(STORAGE_KEY);
  } catch {
    return { adapter: new MemoryStorageAdapter(), writable: false };
  }
  try {
    if (window.indexedDB) return {adapter: new BrowserLedger(store, window.indexedDB), writable: true};
  } catch { /* Storage access is restricted. */ }
  return {adapter: new LocalStorageAdapter(STORAGE_KEY, store), writable: false};
}

function readDraft() {
  if (cloud) return null;
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (data && (data.rev ?? 0) < (guestStorage.load().privacyRev ?? 0)) {
      window.sessionStorage.removeItem(DRAFT_KEY);
      return null;
    }
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function writeDraft(value) {
  if (cloud) return;
  try {
    if (value) window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ ...value, rev: state.rev }));
    else window.sessionStorage.removeItem(DRAFT_KEY);
  } catch { /* 이 브라우저는 임시 저장을 막았다 */ }
}

// ─── 작은 도구 ──────────────────────────────────────────────────────

const $ = (sel) => document.querySelector(sel);
const TOKEN = document.querySelector('meta[name="genie-token"]')?.content ?? '';
const BOOT_MODE = document.querySelector('meta[name="genie-mode"]')?.content === 'live' ? 'live' : 'demo';
const STATIC_HOST = document.querySelector('meta[name="genie-host"]')?.content === 'static';

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = Boolean(v);
    else if (k === 'disabled') el.disabled = Boolean(v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

function coin() {
  return crypto.getRandomValues(new Uint8Array(1))[0] % 2 === 0;
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const josa = (word, pair) => G.josa(word, pair);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
const clip = (text, max) => [...String(text ?? '')].slice(0, max).join('');

/** 지금 고른 캐릭터를 부르는 말(몽글이가, 까몽이가, 마린이가). */
function characterSubject() {
  return G.characterSubject(state.character);
}

/** 공개 순간의 결과나 제목으로 화면을 옮기고 초점을 둔다(움직임 줄이기 설정이면 바로). */
function reveal(selector) {
  requestAnimationFrame(() => {
    const el = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (!el) return;
    if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
    el.focus({ preventScroll: true });
  });
}

const FALLBACK_REASONS = Object.freeze({
  call_limit: '이번 실행에서 쓸 수 있는 실제 AI 호출을 모두 썼어요.',
  no_key_available: '지금 쓸 수 있는 AI 연결 키가 없어요.',
  timeout: 'AI 답이 25초 안에 오지 않았어요.',
  rate_limited: '요청이 몰려 AI 연결이 잠시 막혔어요.',
  invalid_json: 'AI 답이 약속한 형식과 달랐어요.',
  invalid_length: 'AI가 쓴 글의 길이가 기준과 달랐어요.',
  duplicate_pair: 'AI가 쓴 두 글이 거의 같아서 고를 수 없었어요.',
  empty_response: 'AI 답이 비어 있었어요.',
  request_failed: 'AI 연결 요청이 실패했어요.',
});

function fallbackText(reason) {
  if (!reason) return '';
  if (reason.startsWith('pair_incomplete')) return '두 답 중 하나를 받지 못해, 섞지 않고 두 답 모두 체험용 예시로 바꿨어요.';
  return FALLBACK_REASONS[reason] ?? '실제 AI 연결이 잠시 막혔어요.';
}

const UNKNOWN_BACKUP_TASK = '백업에 어느 과제에서 나온 글인지 확인하기 어려운 항목이 있어 복원을 멈췄어요.';
const NOT_SAVED = '화면에서는 바뀌었지만 이 브라우저에 저장하지 못했어요. 기억 서랍에서 백업 파일을 받아 두세요.';

// ─── 상태 ───────────────────────────────────────────────────────────

const { adapter: guestStorage, writable: STORAGE_WRITABLE } = createStorage();
let cloudConfig = window.SYNK_GENIE;
let storage = guestStorage;
let cloud = null;
let appReady = false;
let cloudStatus = '';
function newEventId() {
  const id = uuid();
  return !cloud && cloudConfig ? guestEventId(id, guestStorage) : id;
}

const QUICK_EXAMPLES = Object.freeze({
  work: [
    { topic: '신제품 출시 보도자료 쓰기', frustration: '첫 문단을 어떻게 시작할지 막막해요' },
    { topic: '주간 회의 보고서 정리', frustration: '매번 길어지기만 하고 요점이 안 보여요' },
    { topic: '거래처 제안서 목차 잡기', frustration: '무엇을 앞에 둬야 할지 모르겠어요' },
  ],
  creative: [
    { topic: '웹소설 1화 첫 장면 쓰기', frustration: '첫 문장만 열 번째 고치고 있어요' },
    { topic: '유튜브 영상 대본 도입부', frustration: '처음 10초에 사람들이 나가요' },
    { topic: '브랜드 인스타그램 소개 글', frustration: '다 비슷비슷해 보여서 답답해요' },
  ],
  growth: [
    { topic: '토익 900점 공부 계획 세우기', frustration: '계획만 세우고 지키질 못해요' },
    { topic: '매일 글쓰기 습관 만들기', frustration: '사흘을 못 넘기고 포기하게 돼요' },
    { topic: '이직 준비 포트폴리오 정리', frustration: '무엇부터 해야 할지 헤매고 있어요' },
  ],
});

const SKILLS = Object.freeze([
  { id: 'beginner', label: '처음 써 봐요' },
  { id: 'intermediate', label: '가끔 써요' },
  { id: 'advanced', label: '매일 써요' },
]);

const MODE_LABELS = Object.freeze({
  teacher: '선생님처럼 짚어 주는 중',
  friend: '친구처럼 듣는 중',
  comforter: '곁에서 들어 주는 중',
  pet: '옆에서 기다리는 중',
});

const ROUND_HINTS = Object.freeze({
  1: '두 글은 말투만 달라요. 담긴 내용은 같아요.',
  2: '말투는 고르신 쪽으로 맞췄어요. 이번엔 설명의 자세함만 달라요.',
  3: '이번엔 하나를 양보해야 해요. 말투와 자세함 중 어느 쪽을 지킬까요?',
});

/** 3막 질문 카드는 깔끔한 존댓말로 묻는다(반말은 왼쪽 말풍선에만). */
const SCENE_POLITE = Object.freeze({
  dilemma_speed_quality: '방금 말씀하신 일의 초안을 80점으로 오늘 내놓고 반응을 보며 고칠까요, 100점이 될 때까지 다듬고 내놓을까요?',
  dilemma_collab_mode: '아이디어에 구멍이 보일 때 어떤 도움이 좋으세요? 구멍부터 바로 짚어 주는 쪽, 살릴 점부터 같이 키우는 쪽, 먼저 들어 주는 쪽이 있어요.',
  dilemma_voice_format: '결정이 필요할 때 추천안 하나로 분명히 밀어 드릴까요, 두 가지 안을 나란히 비교해 드릴까요?',
});

const EXPORT_TABS = Object.freeze([
  { id: 'genieMd', label: 'GENIE.md', file: 'GENIE.md' },
  { id: 'claude', label: 'Claude', file: 'GENIE-claude.md' },
  { id: 'chatgpt', label: 'ChatGPT', file: 'GENIE-chatgpt.md' },
  { id: 'gemini', label: 'Gemini', file: 'GENIE-gemini.md' },
]);

const GENIE_MD_GUIDE = [
  '30초면 끝나요.',
  '1. 「복사」 단추를 누르세요.',
  '2. 작업 폴더의 파일을 읽는 AI 도구라면 그 폴더에 GENIE.md로 저장하세요.',
  '3. 저장한 뒤 그 도구에 「작업 폴더의 GENIE.md를 읽고 그대로 따라 줘」라고 한 번 말해 주세요.',
  '4. 그 밖의 AI에는 새 대화의 첫 메시지로 붙여 넣으면 돼요.',
].join('\n');

function freshProof() {
  return {
    index: 0, count: 0, position: 1, task: '', taskEdited: false, pair: null, leftSource: 'genie', chosenSide: null, judgedId: null,
    revisions: 0, fixText: '', pendingRules: null, appliedRules: [], busy: false, refining: false, rerun: false,
  };
}

function freshUi() {
  return {
    act: 1,
    domain: 'work',
    topic: '',
    frustration: '',
    skill: 'beginner',
    inputMethod: 'text',
    rounds: [],
    winners: { 1: null, 2: null },
    loading: null,
    dilemmaIndex: 0,
    dilemmaPicked: null,
    act4View: 'proof',
    proof: freshProof(),
    exportTab: 'genieMd',
    chatgptCopied: false,
    includeTask: false,
    distressShown: false,
    resetArmed: false,
    editing: null,
    tensionEditing: null,
    tensionDraft: '',
    pendingRestore: null,
  };
}

const state = {
  serverMode: BOOT_MODE,
  tokenStale: false,
  ledger: G.createLedger(),
  rev: 0,
  profile: null,
  compiled: null,
  character: 'mongle',
  fallbackReason: null,
  drawerOpen: false,
  storageWritable: STORAGE_WRITABLE,
  /** 저장된 기록을 읽지 못했을 때 그 기록을 빈 원장으로 덮어쓰지 않도록 저장을 멈춘다. */
  saveBlocked: false,
  ui: freshUi(),
};

function origin() {
  return state.serverMode === 'live' ? 'live' : 'demo';
}

function topicKey() {
  const topic = state.ui.topic.trim();
  return topic ? G.taskKey(topic) : undefined;
}

// ─── 세대 가드와 요청 취소 ──────────────────────────────────────────
// 초기화, 복원, 다른 탭의 삭제(ledger), 새 일 시작과 과제 철회(task), 4막 질문 바꾸기(proof) 때 세대를 올리고
// 진행 중인 요청을 모두 끊는다. 늦게 돌아온 답은 요청 때의 세대와 다르면 원장과 화면을 건드리지 않는다.

const gens = { ledger: 0, task: 0, proof: 0 };
const inflight = new Map();

function snapshot() {
  return { ledger: gens.ledger, task: gens.task, proof: gens.proof };
}

function stillCurrent(snap, { proof = false } = {}) {
  return snap.ledger === gens.ledger && snap.task === gens.task && (!proof || snap.proof === gens.proof);
}

function abortChannel(channel) {
  for (const [ctrl, ch] of inflight) {
    if (!channel || ch === channel) {
      ctrl.abort();
      inflight.delete(ctrl);
    }
  }
}

function bumpLedger() { gens.ledger += 1; abortChannel(null); }
function bumpTask() { gens.task += 1; abortChannel(null); }
function bumpProof() { gens.proof += 1; abortChannel('proof'); }

// ─── 원장과 저장 ────────────────────────────────────────────────────

function compileNow() {
  state.profile = G.foldEvents(state.ledger.events);
  const key = topicKey();
  state.compiled = G.compileAll(state.profile, { includeCurrentTask: state.ui.includeTask, ...(key ? { currentTaskKey: key } : {}) });
}

/** 영속 저장. 성공했을 때만 true. 다른 탭이 먼저 새 판을 썼으면 덮어쓰지 않고 그 판을 불러온다. */
function mutate(action, { baseRev = state.rev, force = false, discard = false } = {}) {
  if (cloud || !state.storageWritable) return action();
  const generation = gens.ledger;
  return editGuestLedger(guestStorage, navigator.locks, baseRev, () => {
    if (generation !== gens.ledger || cloud || state.rev !== baseRev) return false;
    return action();
  }, { force, discard }).then(result => {
    if (result.ok) return result.value;
    if (result.unavailable) {
      state.storageWritable = false;
      syncFromStorage({force:true});
      renderBanner();
      return false;
    }
    state.ui.resetArmed = false;
    state.ui.pendingRestore = null;
    syncFromStorage({ force: true });
    toast(result.discardable ? '계정으로 옮길 수 없는 체험 기록이에요. 기억 서랍에서 백업하거나 전체 초기화로 지울 수 있어요.'
      : result.claimed ? '로그인한 계정으로 이관 중인 체험 기록이에요. 로그인한 화면에서 이어 주세요.'
      : '다른 탭에서 먼저 바뀐 기록이 있어 그 기록을 불러왔어요. 방금 한 일을 한 번 더 해 주세요.');
    return false;
  });
}

function persist({ force = false, reset = false } = {}) {
  if (state.saveBlocked && !force) return false;
  if (!state.storageWritable) return false;
  const res = storage.save({ events: state.ledger.events, settings: { includeTask: state.ui.includeTask } }, state.rev, { force, reset });
  if (res.ok) {
    state.rev = res.rev;
    return true;
  }
  if (res.conflict) {
    syncFromStorage({ force: true });
    toast('다른 탭에서 먼저 바뀐 기록이 있어 그 기록을 불러왔어요. 방금 한 일을 한 번 더 해 주세요.');
    return false;
  }
  state.storageWritable = false;
  renderBanner();
  return false;
}

function refresh({ save = true } = {}) {
  compileNow();
  return save ? persist() : false;
}

function add(type, payload, eventOrigin = origin()) {
  const id = newEventId();
  const res = G.appendEvent(state.ledger, { id, timestamp: new Date().toISOString(), origin: eventOrigin, type, payload });
  state.ledger = res.ledger;
  const saved = refresh();
  // 저장이 다른 탭과 부딪혀 그 판으로 다시 맞췄거나 원장이 받지 않은 사건은 kept가 false다(화면에 얹지 않는다).
  const kept = state.ledger.events.some((e) => e.id === id);
  return { id, saved, kept };
}

/** 같은 화면에서 진행 중이던 일이 취소되거나 세대가 바뀌어 버려졌을 때, 그 일이 걸어 둔 진행 깃발만 푼다. */
function releaseStale(ui, { loading = null, round = null, proof = null } = {}) {
  if (state.ui !== ui) return;
  if (loading !== null && ui.loading === loading) ui.loading = null;
  if (round && !round.appended) round.committed = false;
  if (round) round.revealing = false;
  if (proof) {
    proof.busy = false;
    proof.refining = false;
  }
  ui.dilemmaPicked = null;
  render();
}

/** 앞 라운드의 선택이 지금 원장에 실제로 있는지(저장 충돌 뒤 다시 맞출 때). */
function choiceInLedger(r) {
  return state.ledger.events.some((e) => e.type === 'ab.chosen' && e.payload?.roundId === r.roundId);
}

function apply(result) {
  if (result?.ledger) state.ledger = result.ledger;
  return refresh();
}

function stamp() {
  return { id: newEventId(), timestamp: new Date().toISOString(), origin: origin() };
}

function ledgerFrom(events) {
  return G.restoreLedger(G.createLedger(), { events }, { mode: 'replace' }).ledger;
}

function latestTask(profile) {
  return profile?.layers.context.tasks.reduce((latest, item) => !latest || item.lastSeq > latest.lastSeq ? item : latest, null);
}

/** 다른 탭이 저장한 판을 불러온다. 지운 기록이 있으면 진행 중인 요청을 끊고 화면의 원문도 비운다. */
function syncFromStorage({ force = false, reset = false } = {}) {
  const saved = storage.load();
  if (saved.corrupt) return;
  if (!force && saved.rev <= state.rev) return;
  let next;
  try {
    next = ledgerFrom(saved.events);
  } catch {
    return;
  }
  const before = new Map(state.ledger.events.map((e) => [e.id, e]));
  const after = new Map(next.events.map((e) => [e.id, e]));
  const priorTask = latestTask(state.profile);
  const localErasure = !cloud && (saved.privacyRev ?? 0) > state.rev;
  const taskErased = localErasure && next.events.some(e => !before.has(e.id) && e.type === 'memory.retracted'
    && e.payload?.targetLayer === 'context' && e.payload?.canonicalKey?.startsWith('task:'));
  const localReset = !cloud && (saved.resetRev ?? 0) > state.rev;
  const destructive = reset || localErasure || [...before.values()].some(e => {
    const updated = after.get(e.id);
    return !updated || (updated.redacted && (!e.redacted ||
      JSON.stringify(updated.payload) !== JSON.stringify(e.payload) ||
      updated.redactedKeys?.some(key => !e.redactedKeys?.includes(key))));
  });
  state.ledger = next;
  state.rev = saved.rev;
  state.saveBlocked = false;
  state.ui.includeTask = Boolean(saved.settings?.includeTask);
  clearUndo();
  compileNow();
  if (destructive) {
    bumpLedger();
    if (!next.events.length || cloud || localReset || taskErased) {
      // A draft can contain part of an erased task even if the user has edited its title.
      stopMic();
      state.ui = freshUi();
      state.character = 'mongle';
      state.fallbackReason = null;
      writeDraft(null);
      if (state.drawerOpen) closeDrawer();
      renderBanner();
      if (next.events.length) resumeFromLedger();
    } else {
      if (localErasure && state.profile.retractedKeys.some(r => r.targetLayer === 'context' && r.canonicalKey === 'skill')) {
        state.ui.skill = freshUi().skill;
      }
      const key = topicKey();
      if (key && state.profile.retractedKeys.some((r) => r.targetLayer === 'context' && r.canonicalKey === key)) forgetCurrentTopic(key);
      dropRetractedRounds();
    }
  } else if (cloud) {
    const task = latestTask(state.profile);
    if (task && (task.topic !== priorTask?.topic || task.frustration !== priorTask?.frustration) &&
        (!state.ui.topic.trim() || state.ui.topic.trim() === priorTask?.topic?.trim())) {
      bumpLedger();
      stopMic();
      state.ui = { ...freshUi(), includeTask: state.ui.includeTask };
      resumeFromLedger();
    }
  }
  render();
}

/** 다른 탭에서 지운 라운드는 지금 화면에서도 원문을 비운다. */
function dropRetractedRounds() {
  const ids = new Set(state.ledger.events.filter((e) => e.type === 'ab.presented' && e.redacted).map((e) => e.payload.roundId));
  if (!ids.size || !state.ui.rounds.some((r) => ids.has(r.roundId))) return;
  const ui = state.ui;
  state.ui = { ...freshUi(), domain: ui.domain, skill: ui.skill, includeTask: ui.includeTask, topic: ui.topic, frustration: ui.frustration };
}

// ─── 서버 ───────────────────────────────────────────────────────────

async function api(path, body, { channel = 'main' } = {}) {
  const ctrl = new AbortController();
  inflight.set(ctrl, channel);
  let res;
  try {
    if (cloud) return await cloud.generate(path.slice('/api/'.length), body, { signal: ctrl.signal });
    if (STATIC_HOST) {
      const { staticGuestReply } = await import('../public-host/guest.mjs');
      ctrl.signal.throwIfAborted();
      return staticGuestReply(path, body);
    }
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Genie-Token': TOKEN },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (err) {
    if (ctrl.signal.aborted) throw Object.assign(new Error('aborted'), { aborted: true });
    if (cloud && err.status) throw err;
    throw Object.assign(new Error('network'), { status: 0, network: true, cause: err });
  } finally {
    inflight.delete(ctrl);
  }
  let data;
  try {
    data = await res.json();
  } catch {
    data = { ok: false, error: 'bad_response' };
  }
  if (ctrl.signal.aborted) throw Object.assign(new Error('aborted'), { aborted: true });
  if (res.status === 403 && data.error === 'bad_token') {
    state.tokenStale = true;
    renderBanner();
  }
  if (!res.ok || data.ok === false) throw Object.assign(new Error(data.error ?? 'request_failed'), { data, status: res.status });
  return data;
}

function failureText(err, fallback) {
  if (err?.status === 403 && err?.data?.error === 'bad_token') return '서버가 새로 시작됐어요. 페이지를 새로 고침해 주세요.';
  if (err?.network) return '지니 서버에 연결하지 못했어요. 서버가 켜져 있는지 확인해 주세요.';
  return fallback;
}

function noteFallback(data) {
  if (state.serverMode !== 'live') return;
  const next = data?.fallbackReason || null;
  if (next === state.fallbackReason) return;
  state.fallbackReason = next;
  renderBanner();
}

async function loadHealth() {
  if (cloud || STATIC_HOST) {
    state.serverMode = cloud ? 'live' : 'demo';
    renderBadge();
    renderBanner();
    render();
    return;
  }
  try {
    const res = await fetch('/api/health');
    if (!res.ok) throw new Error(String(res.status));
    const data = await res.json();
    state.serverMode = data.mode === 'live' ? 'live' : 'demo';
  } catch {
    // 연결이 안 되면 체험 모드로 꾸미지 않고 연결 확인이 필요하다고 알린다.
    state.serverMode = 'offline';
  }
  renderBadge();
  renderBanner();
  if (state.ui.act === 1) render();
}

// ─── 지니(마스코트) ─────────────────────────────────────────────────

function genieMode(stage, { withDistress = false } = {}) {
  const signal = {};
  // 위로 신호는 「어디서 막혔나요」 칸만 본다(주제 낱말이 오탐을 만들지 않게).
  if (withDistress) signal.text = state.ui.frustration;
  if (stage === 'loading') signal.stage = 'loading';
  return G.selectGenieMode(state.profile, signal);
}

function setFace(expressionKey) {
  const file = G.expressionFileName(state.character, expressionKey);
  Object.assign($('#genie-face'), geniePortrait(state.character, file));
}

function say(stage, opts = {}) {
  const mode = genieMode(stage, opts);
  const speech = G.getGenieSpeech(state.character, stage, {
    mode: mode.mode, branch: mode.branch, variant: opts.variant, tie: opts.tie, loading: opts.loading, questionIndex: opts.questionIndex,
  });
  Object.assign($('#genie-face'), geniePortrait(state.character, speech.expressionFile, {
    stage, firstActGreeting: opts.firstActGreeting && state.ui.act === 1,
  }));
  $('#genie-name').textContent = G.CHARACTER_NAMES[state.character];
  $('#genie-mode').textContent = MODE_LABELS[mode.mode] ?? '';
  $('#genie-speech').textContent = speech.text;
  return speech;
}

// ─── 머리 ───────────────────────────────────────────────────────────

const BADGE = Object.freeze({
  live: { label: '실제 AI 모드', detail: '시작하면 「지금 하는 일」 한 줄로 실제 AI가 글을 써요. 4단계 비교 때는 정리된 지침 요약도 함께 보내요.' },
  demo: { label: '체험 모드', detail: '실제 AI 대신 미리 준비한 예시 글로 동작해요. 입력한 내용은 이 컴퓨터 밖으로 나가지 않아요.' },
  offline: { label: '서버 연결 확인 필요', detail: '지니 서버에 연결하지 못했어요. 서버가 켜져 있는지 확인하고 페이지를 새로 고침해 주세요.' },
});

function renderBadge() {
  const badge = $('#mode-badge');
  const info = BADGE[state.serverMode] ?? BADGE.demo;
  badge.dataset.mode = state.serverMode;
  badge.textContent = info.label;
  $('#mode-detail').textContent = info.detail;
}

function toggleModeDetail() {
  const badge = $('#mode-badge');
  const open = badge.getAttribute('aria-expanded') !== 'true';
  badge.setAttribute('aria-expanded', String(open));
  $('#mode-detail').hidden = !open;
}

function renderBanner() {
  const banner = $('#fallback-banner');
  const rows = [];
  const syncMessages = {
    pending: '계정에 전송 중이에요. 창을 닫으면 아직 보내지 않은 변경은 사라져요.',
    offline: '계정에 연결하지 못했어요. 창을 열어 두고 연결 상태를 확인해 주세요.',
    conflict: '다른 기기에서 바뀐 기록을 불러왔어요. 반영되지 않은 변경은 다시 입력해 주세요.',
    invalid: '서버가 받지 않은 변경이 있어 계정에 저장된 기록을 다시 불러왔어요.',
    guest_busy: '이 브라우저의 체험 기록을 이관하지 못했어요. 기존 기록은 브라우저에 보관했어요.',
    guest_conflict: '계정 기록이 초기화되어 이전 체험 기록은 브라우저에 보관했어요.',
    guest_context_required: '체험 기록에 어느 과제에서 나온 글인지 확인하기 어려운 항목이 있어요. 체험 기록은 이 브라우저에 보관했어요.',
    guest_too_large: '체험 기록을 합치면 계정 원장의 크기나 개수 한도를 넘어요. 계정은 계속 쓸 수 있고, 체험 기록은 로그아웃 후 백업하거나 전체 초기화로 지울 수 있어요.',
    guest_rejected: '체험 기록의 형식이나 방문 표를 확인하지 못해 이관하지 않았어요. 계정은 계속 쓸 수 있고, 체험 기록은 로그아웃 후 백업하거나 전체 초기화로 지울 수 있어요.',
    guest_reference_pending: '체험 기록에 필요한 앞선 사건이 아직 계정에 없어요. 다른 기기에서 동기화한 뒤 이 계정에서 다시 열면 이관을 이어가요.',
  };
  if (cloud && syncMessages[cloudStatus]) rows.push(h('div', { class: 'banner-row' }, h('p', { text: syncMessages[cloudStatus] })));
  const reload = () => h('button', { type: 'button', class: 'pill primary small', 'data-qa': 'reload', onclick: () => window.location.reload() }, '새로 고침');
  if (state.tokenStale) {
    rows.push(h('div', { class: 'banner-row', 'data-qa': 'banner-token' }, h('p', { text: '서버가 새로 시작됐어요. 페이지를 새로 고침해 주세요.' }), reload()));
  } else if (state.serverMode === 'offline') {
    rows.push(h('div', { class: 'banner-row', 'data-qa': 'banner-offline' }, h('p', { text: '지니 서버에 연결하지 못했어요. 서버를 켠 뒤 새로 고침해 주세요.' }), reload()));
  }
  if (!state.storageWritable) {
    rows.push(h('div', { class: 'banner-row', 'data-qa': 'banner-storage' },
      h('p', { text: '이 브라우저에서는 기억을 안전하게 저장할 수 없어 이 탭에서만 체험해요. 창을 닫기 전에 기억 서랍에서 백업 파일을 받아 두세요.' })));
  }
  if (state.fallbackReason && state.serverMode === 'live') {
    rows.push(h('div', { class: 'banner-row', 'data-qa': 'banner-fallback' },
      h('p', { text: `지금은 체험 모드로 동작 중이에요. ${fallbackText(state.fallbackReason)} 아래 글은 미리 준비한 예시예요.` })));
  }
  banner.replaceChildren(...rows);
  banner.hidden = rows.length === 0;
}

function renderSteps() {
  for (const li of document.querySelectorAll('#steps li')) {
    const step = Number(li.dataset.step);
    li.classList.toggle('is-done', step < state.ui.act);
    li.classList.toggle('is-current', step === state.ui.act);
    if (step === state.ui.act) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  }
}

let toastTimer = null;
/** 하단 알림. action을 주면 단추 하나를 함께 보여 준다(되돌리기). */
function toast(text, { action = null, duration = 2600 } = {}) {
  const el = $('#toast');
  const children = [h('span', { class: 'toast-text', text })];
  if (action) {
    children.push(h('button', {
      type: 'button', class: 'toast-action', 'data-qa': 'toast-action',
      onclick: () => { closeToast(); action.run(); },
    }, action.label));
  }
  el.replaceChildren(...children);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(closeToast, duration);
}

function closeToast() {
  clearTimeout(toastTimer);
  const el = $('#toast');
  el.hidden = true;
  el.replaceChildren();
}

// ─── 공통 조각 ──────────────────────────────────────────────────────

function loadingBlock(text) {
  const speech = G.getGenieSpeech(state.character, 'loading', {});
  return h('div', { class: 'loading', role: 'status', 'data-qa': 'loading' },
    h('img', { src: mascotUrl(speech.expressionFile), alt: `${G.CHARACTER_NAMES[state.character]} 집중한 표정`, width: 72, height: 72 }),
    h('p', { text }));
}

function jelly(options, current, onPick, { label, grid4 = false, role = 'tablist', qa, controls } = {}) {
  const wrap = h('div', { class: `jelly${grid4 ? ' grid4' : ''}`, role, 'aria-label': label, 'data-qa': qa });
  for (const opt of options) {
    const selected = opt.id === current;
    const attrs = role === 'tablist'
      ? { role: 'tab', 'aria-selected': String(selected), tabindex: selected ? '0' : '-1', id: `${qa}-tab-${opt.id}`, 'aria-controls': controls }
      : { 'aria-pressed': String(selected) };
    wrap.append(h('button', { type: 'button', ...attrs, 'data-id': opt.id, onclick: () => onPick(opt.id) }, opt.label));
  }
  if (role === 'tablist') {
    wrap.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const idx = options.findIndex((o) => o.id === current);
      const next = options[(idx + (e.key === 'ArrowRight' ? 1 : options.length - 1)) % options.length];
      onPick(next.id);
      requestAnimationFrame(() => document.querySelector(`[data-qa="${qa}"] [data-id="${next.id}"]`)?.focus());
    });
  }
  return wrap;
}

/** 한 줄 입력에서 Enter를 누르면 옆 단추를 누른 것처럼 보낸다. */
function enterSubmits(input, run) {
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      run();
    }
  });
}

// ─── 1막 ────────────────────────────────────────────────────────────

let recognition = null;
let recording = false;

function stopMic() {
  if (recognition) {
    try { recognition.abort?.(); } catch { /* 이미 멈췄다 */ }
    try { recognition.stop(); } catch { /* 이미 멈췄다 */ }
  }
  recognition = null;
  recording = false;
}

function saveDraft() {
  const ui = state.ui;
  writeDraft({ domain: ui.domain, topic: ui.topic, frustration: ui.frustration, skill: ui.skill, inputMethod: ui.inputMethod });
}

function act1() {
  const ui = state.ui;
  const topicField = h('textarea', {
    class: 'field', id: 'topic', rows: 2, maxlength: 200, value: ui.topic,
    placeholder: '예: 신제품 출시 보도자료 쓰기', 'data-qa': 'topic',
  });
  const frustrationField = h('input', {
    class: 'field', id: 'frustration', type: 'text', maxlength: 160, value: ui.frustration,
    placeholder: '예: 첫 문단을 어떻게 시작할지 막막해요', 'data-qa': 'frustration',
  });
  const start = h('button', { type: 'button', class: 'pill primary', 'data-qa': 'start', disabled: !ui.topic.trim() }, '결 찾기 시작');
  const micNote = h('p', { class: 'notice', id: 'mic-note', role: 'status', 'data-qa': 'mic-note' });
  const mic = h('button', { type: 'button', class: 'pill line small fit', 'data-qa': 'mic', 'aria-pressed': 'false' }, '말로 입력');

  const sync = () => { start.disabled = !ui.topic.trim(); };
  topicField.addEventListener('input', () => { ui.topic = topicField.value; ui.inputMethod = 'text'; sync(); saveDraft(); });
  frustrationField.addEventListener('input', () => { ui.frustration = frustrationField.value; saveDraft(); });

  mic.addEventListener('click', () => toggleMic(mic, topicField, micNote, sync));
  start.addEventListener('click', () => startJourney());

  const examples = QUICK_EXAMPLES[ui.domain].map((ex) => h('button', {
    type: 'button', class: 'chip soft', 'data-qa': 'example',
    onclick: () => {
      ui.topic = ex.topic;
      ui.frustration = ex.frustration;
      ui.inputMethod = 'text';
      topicField.value = ex.topic;
      frustrationField.value = ex.frustration;
      sync();
      saveDraft();
      say('listening');
    },
  }, ex.topic));

  const scope = cloud
    ? '같은 SYNK ID로 로그인한 기기에서 기억을 이어 쓸 수 있어요. 글을 만들 때는 요청 내용과 필요한 지침을 AI 모델에 보내요.'
    : state.serverMode === 'live'
    ? '실제 AI 모드예요. 시작하면 「지금 하는 일」 한 줄만 AI에게 보내요. 4단계 비교 때는 정리된 지침 요약도 함께 보내요.'
    : state.serverMode === 'offline'
      ? '지니 서버에 연결되지 않았어요. 서버를 켠 뒤 새로 고침해 주세요.'
      : '체험 모드예요. 입력한 내용은 이 컴퓨터 밖으로 나가지 않아요.';

  return h('section', { class: 'view', 'data-qa': 'act1' },
    h('h1', { class: 'title', tabindex: '-1' }, '지금 막힌 일 하나만 알려 주세요'),
    h('p', { class: 'lead' }, '10분이면 충분해요. 몇 번 고르기만 하면 Claude, ChatGPT, Gemini에 바로 붙여 넣을 나만의 지침이 만들어져요.'),
    h('fieldset', { class: 'group' },
      h('legend', { class: 'label' }, '어떤 분야의 일인가요?'),
      jelly(G.DOMAINS.map((d) => ({ id: d, label: G.DOMAIN_LABELS[d] })), ui.domain, (id) => { stopMic(); ui.domain = id; saveDraft(); render(); }, { label: '분야', role: 'group', qa: 'domain' })),
    h('div', { class: 'group' },
      h('label', { class: 'label', for: 'topic' }, '지금 하는 일'),
      topicField,
      h('div', { class: 'examples' },
        h('p', { class: 'examples-label' }, '예시로 빠르게 체험하기'),
        h('div', { class: 'row' }, examples)),
      h('div', { class: 'row' }, mic),
      micNote),
    h('div', { class: 'group' },
      h('label', { class: 'label', for: 'frustration' }, '어디서 막혔나요? (적지 않아도 돼요)'),
      frustrationField),
    h('fieldset', { class: 'group' },
      h('legend', { class: 'label' }, 'AI는 얼마나 써 보셨나요?'),
      jelly(SKILLS, ui.skill, (id) => { ui.skill = id; saveDraft(); render(); }, { label: 'AI 사용 경험', role: 'group', qa: 'skill' })),
    h('div', { class: 'start-row' }, start, h('p', { class: 'notice', 'data-qa': 'send-scope' }, scope)));
}

function toggleMic(button, field, note, sync) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    note.textContent = '이 브라우저에서는 음성 입력을 쓸 수 없어요. 크롬이나 엣지에서 열거나 글로 적어 주세요.';
    return;
  }
  if (recording && recognition) {
    stopMic();
    return;
  }
  const rec = new SR();
  recognition = rec;
  rec.lang = 'ko-KR';
  rec.interimResults = true;
  rec.continuous = false;
  const before = field.value.trim();
  let failed = false;
  const active = () => recognition === rec && state.ui.act === 1 && button.isConnected;
  rec.onresult = (event) => {
    if (!active()) return;
    let text = '';
    for (const r of event.results) text += r[0].transcript;
    field.value = clip([before, text.trim()].filter(Boolean).join(' '), 200);
    state.ui.topic = field.value;
    state.ui.inputMethod = 'voice';
    sync();
    saveDraft();
  };
  rec.onerror = (event) => {
    if (!active()) return;
    const messages = {
      'not-allowed': '마이크 사용을 허락해 주시면 말로 입력할 수 있어요.',
      'service-not-allowed': '마이크 사용을 허락해 주시면 말로 입력할 수 있어요.',
      'no-speech': '소리가 들리지 않았어요. 단추를 다시 누르고 말해 주세요.',
      'audio-capture': '연결된 마이크를 찾지 못했어요. 글로 적어 주셔도 괜찮아요.',
      network: '음성 인식 연결이 끊겼어요. 글로 적어 주셔도 괜찮아요.',
    };
    failed = true;
    note.textContent = messages[event.error] ?? '음성 입력이 잠시 멈췄어요. 다시 눌러 주세요.';
  };
  rec.onend = () => {
    if (recognition === rec) {
      recording = false;
      recognition = null;
    }
    if (!button.isConnected) return;
    if (!failed) note.textContent = '목소리는 브라우저 음성 인식 서비스로 전송돼요.';
    button.classList.remove('recording');
    button.setAttribute('aria-pressed', 'false');
    button.textContent = '말로 입력';
  };
  try {
    rec.start();
    recording = true;
    button.classList.add('recording');
    button.setAttribute('aria-pressed', 'true');
    button.textContent = '듣는 중이에요. 누르면 멈춰요';
    note.textContent = '목소리는 브라우저 음성 인식 서비스로 전송돼요. 말씀하시면 글로 적어 드려요.';
    say('listening');
  } catch {
    note.textContent = '음성 입력을 시작하지 못했어요. 글로 적어 주셔도 괜찮아요.';
  }
}

async function startJourney() {
  const ui = state.ui;
  if (!ui.topic.trim()) return;
  stopMic();
  bumpTask();
  const recorded = await mutate(() => {
    const hasSession = state.ledger.events.some((e) => e.type === 'session.started');
    if (!hasSession) add('session.started', { character: state.character, domain: ui.domain });
    else if (state.profile?.session?.domain !== ui.domain) add('domain.changed', { domain: ui.domain });
    return add('context.stated', {
      topic: ui.topic.trim(),
      frustration: ui.frustration.trim(),
      skillLevel: ui.skill,
      inputMethod: ui.inputMethod,
      capturedDate: today(),
    }).kept;
  });
  if (!recorded || state.ui !== ui) return;
  saveDraft();
  ui.rounds = [];
  ui.winners = { 1: null, 2: null };
  ui.act = 2;
  await loadRound(1);
}

// ─── 2막 ────────────────────────────────────────────────────────────

function requestRound(roundIndex) {
  const ui = state.ui;
  return api('/api/generate-ab', {
    domain: ui.domain,
    topic: ui.topic.trim(),
    roundIndex,
    round1Winner: ui.winners[1] ?? undefined,
    // 3라운드는 2라운드 승자가 꼭 있어야 한다(재시도에서도 빠뜨리지 않는다).
    round2Winner: roundIndex === 3 ? ui.winners[2] ?? undefined : undefined,
  });
}

/**
 * 라운드를 받아 온다. commit은 앞 라운드의 선택을 원장에 적는 일로, 다음 라운드가 무사히 왔을 때만 한다.
 * 받지 못하면 앞 라운드가 다시 열리고, 그사이 고친 기각 태그와 메모가 그대로 저장된다.
 */
async function loadRound(roundIndex, { commit = null } = {}) {
  const ui = state.ui;
  const snap = snapshot();
  const topicAt = ui.topic.trim();
  const loadingText = roundIndex === 1 ? `${characterSubject()} 두 글을 쓰고 있어요. 잠깐이면 돼요.` : '다음 두 글을 준비하고 있어요.';
  ui.loading = loadingText;
  render();
  say('loading');
  const prevAt = currentRound();
  let data;
  try {
    data = await requestRound(roundIndex);
  } catch (err) {
    if (err.aborted || !stillCurrent(snap)) {
      releaseStale(ui, { loading: loadingText, round: prevAt });
      return;
    }
    ui.loading = null;
    const prev = currentRound();
    if (prev) {
      prev.committed = false;
      prev.retryNote = true;
    }
    if (!prev) ui.act = 1;
    render();
    say('error');
    toast(failureText(err, prev ? '글을 받아 오지 못했어요. 고칠 곳이 있으면 고친 뒤 다음 단추를 다시 눌러 주세요.' : '글을 받아 오지 못했어요. 처음 화면에서 다시 시작해 주세요.'));
    return;
  }
  if (!stillCurrent(snap) || state.ui !== ui || ui.topic.trim() !== topicAt) {
    releaseStale(ui, { loading: loadingText, round: prevAt });
    return;
  }
  const presented = await mutate(() => stillCurrent(snap) && state.ui === ui &&
    (!commit || commit() !== false) && presentRound(roundIndex, data));
  if (!presented) {
    // 다른 탭과 저장이 부딪혀 그 판으로 다시 맞췄다. 버려진 라운드는 화면에 얹지 않고, 앞 라운드를 다시 열어 둔다.
    if (state.ui !== ui) return;
    ui.loading = null;
    if (prevAt && ui.rounds.includes(prevAt)) {
      prevAt.appended = choiceInLedger(prevAt);
      prevAt.committed = false;
    } else if (!currentRound()) {
      ui.act = 1;
    }
    render();
    return;
  }
  noteFallback(data);
  ui.loading = null;
  render();
  const r = currentRound();
  if (roundIndex === 1 && !ui.distressShown && G.detectDistress(ui.frustration) !== 'none') {
    ui.distressShown = true;
    say('abIntro', { withDistress: true });
  } else if (roundIndex === 3) {
    say('predictionSealed', { tie: r?.prediction?.pick === 'tie' });
  } else {
    say('abIntro');
  }
  reveal('[data-qa="round-label"]');
}

function payloadOption(o) {
  return { id: o.id, text: o.text, excerpt: o.excerpt, axes: o.axes };
}

function presentRound(roundIndex, data) {
  const roundId = uuid();
  const displayOrder = coin() ? ['A', 'B'] : ['B', 'A'];
  const optionA = payloadOption(data.optionA);
  const optionB = payloadOption(data.optionB);
  const payload = { roundId, roundIndex, axis: data.axis, optionA, optionB, displayOrder };
  const key = topicKey();
  // 이 라운드를 만든 「지금 하는 일」의 키. 그 일을 지우면 이 라운드의 시안과 메모도 함께 지운다.
  if (key) payload.taskKey = key;
  if (roundIndex === 3) {
    const details = G.computeAxisDetails(state.ledger.events);
    payload.prediction = G.predictChoice(details.weights, optionA, optionB, { details });
  }
  const eventOrigin = data.origin === 'live' ? 'live' : 'demo';
  if (!add('ab.presented', payload, eventOrigin).kept) return false;
  state.ui.rounds.push({
    roundIndex,
    roundId,
    displayOrder,
    origin: eventOrigin,
    options: { A: data.optionA, B: data.optionB },
    prediction: payload.prediction ?? null,
    chosenId: null,
    revealing: false,
    revealed: false,
    tags: [],
    note: '',
    followup: '',
    followupDraft: '',
    followupDone: false,
    committed: false,
    appended: false,
    retryNote: false,
  });
  return true;
}

function currentRound() {
  return state.ui.rounds.at(-1) ?? null;
}

function outcomeOf(r) {
  if (!r.prediction || !r.chosenId) return null;
  if (r.prediction.pick === 'tie') return 'tie';
  return r.prediction.pick === r.chosenId ? 'hit' : 'miss';
}

async function chooseCard(idx) {
  const r = currentRound();
  if (!r || r.chosenId) return;
  r.chosenId = r.displayOrder[idx];
  if (r.roundIndex !== 3) {
    render();
    say('abChosen');
    reveal('[data-qa="reject-panel"]');
    return;
  }
  // 봉투를 여는 짧은 박자: 집중한 표정으로 0.65초, 움직임 줄이기 설정이면 바로 연다.
  const snap = snapshot();
  r.revealing = true;
  render();
  setFace('집중');
  if (!reducedMotion()) await sleep(650);
  if (!stillCurrent(snap) || currentRound() !== r) {
    // 같은 화면에 이 라운드가 그대로 있으면 「여는 중」에 멈추지 않게 깃발을 푼다.
    if (currentRound() === r) {
      r.revealing = false;
      r.revealed = true;
      render();
    }
    return;
  }
  r.revealing = false;
  r.revealed = true;
  render();
  const outcome = outcomeOf(r);
  say(outcome === 'hit' ? 'predictionHit' : outcome === 'miss' ? 'predictionMiss' : 'predictionTie');
  reveal('[data-qa="envelope"]');
}

function predictionName() {
  return `${G.CHARACTER_NAMES[state.character]}의 예측`;
}

function sceneArt(scene, qa) {
  return h('img', { class: 'scene-art', src: scene.src, alt: scene.alt, width: scene.width, height: scene.height,
    loading: 'lazy', decoding: 'async', 'data-qa': qa });
}

function envelope(r) {
  const opened = Boolean(r.chosenId) && r.revealed;
  const box = h('div', { class: `envelope${opened ? ' is-open' : ''}`, 'data-qa': 'envelope', 'aria-live': 'polite' });
  // 여는 중에도 봉인 장면을 유지해 레이아웃이 튀지 않게 한다.
  const scene = genieScene(state.character, opened ? 'envelope-opened' : 'envelope-sealed');
  if (scene) box.append(sceneArt(scene, 'envelope-scene'));
  if (!opened) {
    if (r.revealing) {
      box.append(h('p', { class: 'envelope-title' }, '봉투를 열고 있어요.'));
      return box;
    }
    const tie = r.prediction?.pick === 'tie';
    box.append(
      h('p', { class: 'envelope-title' }, G.sealedNotice(state.character)),
      h('p', { class: 'sub' }, tie ? '이번엔 두 글이 비슷해 「반반」이라고 적어 두었대요. 고르시면 바로 열어 보여 드릴게요.' : '고르시면 바로 열어서 보여 드릴게요.'));
    return box;
  }
  const outcome = outcomeOf(r);
  const pickIdx = r.prediction.pick === 'tie' ? -1 : r.displayOrder.indexOf(r.prediction.pick) + 1;
  const title = outcome === 'hit'
    ? `봉투를 열었어요. 예측은 글 ${pickIdx}, 맞혔어요.`
    : outcome === 'miss'
      ? `봉투를 열었어요. 예측은 글 ${pickIdx}${pickIdx === 1 ? '이었는데' : '였는데'} 빗나갔어요.`
      : '봉투를 열었어요. 이번엔 「반반」이라고 적어 두었어요.';
  box.append(h('p', { class: `envelope-title${outcome === 'hit' ? ' is-hit' : ''}`, 'data-qa': `envelope-${outcome}` }, title));
  if (r.prediction.reason) box.append(h('p', { class: 'envelope-reason', 'data-qa': 'envelope-reason' }, r.prediction.reason));
  if (outcome === 'miss') {
    if (r.followupDone) {
      box.append(h('p', { class: 'sub' }, `알려 주신 이유를 기억해 둘게요: ${r.followup}`));
    } else {
      const input = h('input', { class: 'field', type: 'text', maxlength: 120, id: 'followup', value: r.followupDraft, placeholder: '예: 숫자가 들어간 쪽이 더 믿음이 갔어요', 'data-qa': 'followup' });
      // 다른 태그를 눌러 화면이 다시 그려져도 적던 이유는 지우지 않는다.
      input.addEventListener('input', () => { r.followupDraft = input.value; });
      const send = h('button', { type: 'button', class: 'pill line small', 'data-qa': 'followup-send' }, '알려 주기');
      const submit = () => {
        const text = input.value.trim();
        if (!text) { input.focus(); return; }
        r.followup = text;
        r.followupDone = true;
        render();
        say('missFollowupThanks');
      };
      send.addEventListener('click', submit);
      enterSubmits(input, submit);
      box.append(h('label', { class: 'label', for: 'followup' }, '고르신 글에서 무엇이 더 끌렸나요? 한 줄이면 돼요.'), input, h('div', { class: 'row' }, send));
    }
  }
  return box;
}

function rejectPanel(r) {
  const tags = Object.entries(G.REJECT_TAGS);
  const note = h('input', { class: 'field', type: 'text', id: 'reject-note', maxlength: 120, value: r.note, placeholder: '예: 첫 줄이 너무 돌려 말해요', 'data-qa': 'reject-note' });
  note.addEventListener('input', () => { r.note = note.value; });
  return h('div', { class: 'panel plain', 'data-qa': 'reject-panel' },
    h('p', { class: 'label' }, '고르지 않은 글은 무엇이 아쉬웠나요?'),
    h('p', { class: 'sub' }, '두 개까지 고를 수 있고, 건너뛰어도 괜찮아요.'),
    h('div', { class: 'tag-row' }, tags.map(([id, t]) => {
      const on = r.tags.includes(id);
      return h('button', {
        type: 'button', class: 'tag-chip', 'aria-pressed': String(on), 'data-qa': 'reject-tag', 'data-id': id,
        disabled: !on && r.tags.length >= 2,
        onclick: () => {
          r.tags = on ? r.tags.filter((x) => x !== id) : [...r.tags, id].slice(0, 2);
          render();
        },
      }, t.label);
    })),
    h('label', { class: 'label', for: 'reject-note' }, '한 줄 메모 (적지 않아도 돼요)'),
    note,
    r.retryNote ? h('p', { class: 'notice strong', 'data-qa': 'retry-note' }, '다음 글을 받지 못해 이 선택은 아직 저장하지 않았어요. 고칠 곳을 고친 뒤 다시 눌러 주세요.') : null);
}

async function commitRound() {
  const ui = state.ui;
  const r = currentRound();
  if (!r?.chosenId || r.committed || r.revealing) return;
  r.committed = true;
  // 선택은 다음 단계가 무사히 열릴 때 적는다. 그래야 실패 뒤 고친 태그와 메모가 그대로 남는다.
  const appendChoice = () => {
    if (r.appended) return;
    r.appended = true;
    r.retryNote = false;
    const payload = { roundId: r.roundId, chosenId: r.chosenId, rejectTags: r.tags, note: r.note.trim() };
    if (r.roundIndex === 3 && r.followupDone && outcomeOf(r) === 'miss') payload.missFollowupNote = r.followup;
    if (!add('ab.chosen', payload, r.origin).kept) {
      r.appended = false;
      return false;
    }
    return true;
  };
  const focus = r.options[r.chosenId].focus;
  if (r.roundIndex === 1) {
    ui.winners[1] = focus;
    await loadRound(2, { commit: appendChoice });
  } else if (r.roundIndex === 2) {
    // 2라운드를 고른 뒤에 필요한 3라운드 갈래 하나만 만든다.
    ui.winners[2] = focus;
    await loadRound(3, { commit: appendChoice });
  } else {
    if (!await mutate(appendChoice)) { render(); return; }
    if (allDilemmasAnswered()) await enterAct4();
    else enterAct3();
  }
}

/** 철회되지 않은 딜레마 답(프로필 기준). 서랍에서 지우면 다시 묻는다. */
function answeredDilemmas() {
  const answered = new Set();
  for (const layer of G.LAYERS) {
    for (const it of layerItems(layer)) if (it.dilemmaId) answered.add(it.dilemmaId);
  }
  return answered;
}

function allDilemmasAnswered() {
  const answered = answeredDilemmas();
  return G.DILEMMA_IDS.filter((id) => answered.has(id)).length >= G.DILEMMA_IDS.length;
}

function nextDilemmaIndex() {
  const answered = answeredDilemmas();
  const idx = G.DILEMMA_IDS.findIndex((id) => !answered.has(id));
  return idx < 0 ? null : idx;
}

/** 기억은 그대로 두고 1막으로 돌아가 새 일로 결을 더 찾는다. */
function startNewTopic() {
  const prev = state.ui;
  stopMic();
  bumpTask();
  state.ui = { ...freshUi(), domain: prev.domain, skill: prev.skill, includeTask: prev.includeTask };
  writeDraft(null);
  if (state.drawerOpen) closeDrawer();
  compileNow();
  render();
  say('askContext');
}

function newTopicButton(extraClass = '') {
  return h('button', { type: 'button', class: `pill line${extraClass}`, 'data-qa': 'new-topic', onclick: () => startNewTopic() }, '새 일로 결 더 찾기');
}

function act2() {
  const ui = state.ui;
  const r = currentRound();
  const view = h('section', { class: 'view', 'data-qa': 'act2' },
    h('h1', { class: 'title', tabindex: '-1' }, 'AI가 어느 쪽처럼 답해 주면 좋겠어요?'));
  if (ui.loading || !r) {
    view.append(loadingBlock(ui.loading ?? '글을 준비하고 있어요.'));
    return view;
  }
  view.append(
    h('p', { class: 'label', 'data-qa': 'round-label', tabindex: '-1' }, `라운드 ${r.roundIndex} / 3`),
    h('p', { class: 'lead', 'data-qa': 'round-hint' }, ROUND_HINTS[r.roundIndex]));
  if (r.roundIndex === 3) view.append(envelope(r));

  const grid = h('div', { class: 'ab-grid', 'data-qa': 'ab-grid' });
  r.displayOrder.forEach((optId, idx) => {
    const o = r.options[optId];
    const chosen = r.chosenId === optId;
    const predicted = r.roundIndex === 3 && r.revealed && r.prediction?.pick === optId;
    const card = h('article', { class: `card${chosen ? ' is-chosen' : ''}`, 'data-qa': 'ab-card', 'aria-label': `글 ${idx + 1}` },
      h('div', { class: 'card-head' },
        h('h2', { class: 'card-title' }, `글 ${idx + 1}`),
        h('div', { class: 'card-tags' },
          predicted ? h('span', { class: 'predict-tag', 'data-qa': 'predict-tag' }, predictionName()) : null,
          chosen ? h('span', { class: 'chosen-chip' }, '고른 글') : null)),
      h('p', { class: 'card-text' }, o.text));
    if (!r.chosenId) {
      card.append(h('div', { class: 'row' }, h('button', { type: 'button', class: 'pill line', 'data-qa': 'ab-choose', onclick: () => chooseCard(idx) }, '이 글이 더 나 같아요')));
    }
    grid.append(card);
  });
  view.append(grid);

  if (r.chosenId && !r.revealing) {
    view.append(rejectPanel(r));
    view.append(h('div', { class: 'row' },
      h('button', { type: 'button', class: 'pill primary', 'data-qa': 'next-round', onclick: () => commitRound() }, r.roundIndex === 3 ? '기준 세우기로' : '다음 라운드')));
  }
  return view;
}

// ─── 3막 ────────────────────────────────────────────────────────────

function enterAct3() {
  const ui = state.ui;
  ui.act = 3;
  ui.dilemmaIndex = nextDilemmaIndex() ?? 0;
  render();
  say('dilemmaIntro', { questionIndex: ui.dilemmaIndex, variant: ui.dilemmaIndex });
}

function act3() {
  const ui = state.ui;
  const id = G.DILEMMA_IDS[ui.dilemmaIndex];
  const d = G.DILEMMAS[id];
  const view = h('section', { class: 'view', 'data-qa': 'act3' },
    h('h1', { class: 'title', tabindex: '-1' }, '마지막으로 기준 세 가지만 정할게요'),
    h('p', { class: 'label', 'data-qa': 'dilemma-label' }, `질문 ${ui.dilemmaIndex + 1} / ${G.DILEMMA_IDS.length}`));
  view.append(h('div', { class: 'panel' },
    ui.topic.trim() ? h('p', { class: 'sub' }, `「${ui.topic.trim()}」${josa(ui.topic.trim(), '을/를')} 떠올리며 골라 주세요.`) : null,
    h('p', { class: 'scene', 'data-qa': 'scene', tabindex: '-1' }, SCENE_POLITE[id] ?? d.scene)));
  const choices = h('div', { class: 'choices' });
  for (const opt of d.options) {
    const picked = ui.dilemmaPicked === opt.id;
    choices.append(h('button', {
      type: 'button', class: `choice${picked ? ' is-picked' : ''}`, 'data-qa': 'dilemma-choice', 'data-id': opt.id,
      disabled: Boolean(ui.dilemmaPicked), 'aria-pressed': String(picked),
      onclick: () => answerDilemma(id, opt),
    }, h('span', { class: 'choice-label' }, opt.label), h('span', { class: 'choice-desc' }, opt.shortText)));
  }
  view.append(choices);
  return view;
}

async function answerDilemma(dilemmaId, opt) {
  const ui = state.ui;
  if (ui.dilemmaPicked) return;
  const snap = snapshot();
  ui.dilemmaPicked = opt.id;
  const recorded = await mutate(() => {
    add('dilemma.answered', { dilemmaId, axis: G.DILEMMAS[dilemmaId].axis, choiceId: opt.id, label: opt.label, shortRule: opt.shortText, note: '' });
    // 서랍에서 지운 딜레마에 3막에서 다시 답했다면 그 답이 곧 복구 승인이다. 묘비 뒤 「복구 대기」에 두면
    // 답한 것으로 세지 않아 같은 질문이 끝없이 다시 나온다.
    const key = `dilemma:${dilemmaId}`;
    const pending = state.profile?.pendingRevivals?.find((r) => r.canonicalKey === key);
    if (pending) apply(G.reviveMemory(state.ledger, { targetLayer: pending.targetLayer, canonicalKey: key, ...stamp() }));
    return true;
  });
  if (!recorded) { releaseStale(ui); return; }
  render();
  say('abChosen');
  await sleep(reducedMotion() ? 150 : 700);
  if (!stillCurrent(snap) || state.ui !== ui) {
    releaseStale(ui);
    return;
  }
  ui.dilemmaPicked = null;
  const next = nextDilemmaIndex();
  if (next !== null) {
    ui.dilemmaIndex = next;
    render();
    say('dilemmaIntro', { questionIndex: next, variant: next });
    reveal('[data-qa="scene"]');
    return;
  }
  await enterAct4();
}

// ─── 4막: 블라인드 증명 ─────────────────────────────────────────────

async function enterAct4() {
  const ui = state.ui;
  ui.act = 4;
  ui.act4View = 'proof';
  ui.proof = freshProof();
  render();
  say('proofIntro');
  await loadProofTask(0);
}

async function loadProofTask(index) {
  const ui = state.ui;
  bumpProof();
  const snap = snapshot();
  const p = ui.proof;
  try {
    const task = await api('/api/proof-task', { domain: ui.domain, topic: ui.topic, index }, { channel: 'proof' });
    if (!stillCurrent(snap, { proof: true }) || ui.proof !== p) return;
    p.task = task.prompt;
    p.index = index;
    p.count = Number.isInteger(task.count) ? task.count : 0;
    p.position = Number.isInteger(task.position) ? task.position : (index % Math.max(1, p.count)) + 1;
    p.taskEdited = false;
  } catch (err) {
    if (err.aborted || !stillCurrent(snap, { proof: true })) return;
    if (!p.task) p.task = '이번 주에 할 일 하나를 정리해서 팀에 알리는 글을 써 줘';
  }
  render();
}

/**
 * 체험 지니 답에 쓸 신호. 출처 이름(직접 고침)이 아니라 항목이 실제로 가리키는 방향을 본다.
 * 직접 고친 항목(overridden)은 그 항목의 방향(dimension.polarity)이 가중치보다 앞선다.
 * 서로 반대인 정정(이모지 넣기와 빼기처럼)은 나중에 고친 쪽만 보낸다.
 */
function signalsFromProfile(profile) {
  const w = profile.axisWeights;
  const L = profile.layers;
  const items = [...L.styleRules, ...L.voice, ...L.collaboration, ...L.philosophy];
  const find = (key) => items.find((it) => it.canonicalKey === key) ?? null;
  const direction = (item, pos, neg) => (item?.dimension ? (item.dimension.polarity > 0 ? pos : neg) : null);
  const toneDiff = w.directness - w.warmth;
  const densDiff = w.evidence - w.conciseness;
  let tone = toneDiff > 0 ? 'directness' : toneDiff < 0 ? 'warmth' : state.ui.winners[1];
  const toneItem = find('axis:tone');
  if (toneItem?.overridden) tone = (toneItem.polarity ? (toneItem.polarity > 0 ? 'directness' : 'warmth') : null) ?? direction(toneItem, 'directness', 'warmth') ?? tone;
  let density = densDiff > 0 ? 'evidence' : densDiff < 0 ? 'conciseness' : state.ui.winners[2];
  const densityItem = find('axis:density');
  if (densityItem?.overridden) density = direction(densityItem, 'evidence', 'conciseness') ?? density;
  const formatItem = find('dilemma:dilemma_voice_format');
  const paceItem = find('dilemma:dilemma_speed_quality');
  let fixes = items.filter((it) => it.overridden && it.source === 'corrected').map((it) => it.canonicalKey);
  let tags = L.styleRules.map((it) => it.tag).filter(Boolean);
  for (const [a, b] of [['pref:allow_emoji', 'tag:emoji_overuse'], ['pref:no_example', 'tag:too_vague'], ['pref:use_jargon', 'tag:jargon']]) {
    const ia = find(a);
    const ib = find(b);
    if (!ia || !ib) continue;
    const loser = (ia.lastSeq ?? 0) >= (ib.lastSeq ?? 0) ? b : a;
    fixes = fixes.filter((k) => k !== loser);
    if (loser.startsWith('tag:')) tags = tags.filter((t) => t !== loser.slice(4));
  }
  return {
    tone,
    density,
    pace: direction(paceItem, 'speed', 'quality') ?? paceItem?.choiceId ?? null,
    collab: profile.collabPreference,
    format: direction(formatItem, 'single', 'compare') ?? formatItem?.choiceId ?? null,
    tags,
    fixes,
    fixTexts: items.filter((it) => it.canonicalKey.startsWith('fix:')).map((it) => it.shortText).filter(Boolean),
  };
}

/** 두 답을 받아 온다. 한 번에 하나만, 실패하면 직전 비교를 그대로 둔다. */
async function fetchProofPair({ sameQuestion = false } = {}) {
  const ui = state.ui;
  const p = ui.proof;
  const task = p.task.trim();
  if (!task || p.busy) return;
  const snap = snapshot();
  const keyAt = topicKey();
  const previous = { pair: p.pair, chosenSide: p.chosenSide, leftSource: p.leftSource, judgedId: p.judgedId, appliedRules: p.appliedRules };
  p.busy = true;
  p.pendingRules = null;
  const loadingText = sameQuestion ? '고친 지침으로 같은 질문의 두 답을 다시 받아 오고 있어요.' : '같은 질문에 두 답을 받아 오고 있어요.';
  ui.loading = loadingText;
  render();
  say('proofIntro', { loading: true });
  try {
    const options = { includeCurrentTask: ui.includeTask, ...(keyAt ? { currentTaskKey: keyAt } : {}) };
    const data = await api('/api/before-after', {
      domain: ui.domain,
      taskPrompt: task,
      ...(cloud ? options : {
        genieMd: G.compileForLive(state.profile, options).text,
        signals: signalsFromProfile(state.profile),
        fallback: 'demo',
      }),
    }, { channel: 'proof' });
    if (!stillCurrent(snap, { proof: true }) || ui.proof !== p) {
      releaseStale(ui, { loading: loadingText, proof: ui.proof === p ? p : null });
      return;
    }
    noteFallback(data);
    const pairOrigin = data.pairOrigin === 'live' ? 'live' : 'demo';
    p.pair = {
      baseline: data.baseline.text, genie: data.genie.text, pairOrigin, taskPrompt: task, taskKey: keyAt,
      custom: pairOrigin === 'demo' && data.custom === true,
    };
    p.leftSource = coin() ? 'genie' : 'baseline';
    p.chosenSide = null;
    p.judgedId = null;
    p.rerun = sameQuestion;
    p.appliedRules = sameQuestion ? p.appliedRules : [];
    p.busy = false;
    ui.loading = null;
    render();
    say('proofIntro');
    reveal('[data-qa="proof-pair-task"]');
  } catch (err) {
    if (err.aborted || !stillCurrent(snap, { proof: true }) || ui.proof !== p) {
      releaseStale(ui, { loading: loadingText, proof: ui.proof === p ? p : null });
      return;
    }
    Object.assign(p, previous);
    p.busy = false;
    ui.loading = null;
    render();
    say('error');
    toast(failureText(err, previous.pair ? '새 답을 받아 오지 못해 직전 비교를 그대로 두었어요. 다시 눌러 주세요.' : '두 답을 받아 오지 못했어요. 다시 눌러 주세요.'));
  }
}

function judge(side) {
  const p = state.ui.proof;
  if (!p.pair || p.chosenSide || p.busy) return;
  p.chosenSide = side;
  const genieSide = p.leftSource === 'genie' ? 'left' : 'right';
  const choseGenie = side === genieSide;
  const payload = {
    proofId: uuid(),
    taskPrompt: p.pair.taskPrompt,
    leftSource: p.leftSource,
    chosenSide: side,
    choseGenie,
    blind: true,
    pairOrigin: p.pair.pairOrigin,
    revisionCount: p.revisions,
  };
  // 이 비교를 만든 시점의 과제 키를 그대로 쓴다(그사이 주제가 바뀌어도 섞이지 않게).
  if (p.pair.taskKey) payload.taskKey = p.pair.taskKey;
  const { id, kept } = add('proof.judged', payload, p.pair.pairOrigin);
  if (!kept) { p.chosenSide = null; render(); return; }
  p.judgedId = id;
  // revisionCount는 「이번 비교 전에 고친 횟수」다. 비교마다 0부터 다시 센다.
  p.revisions = 0;
  render();
  say(choseGenie ? 'proofRevealGenie' : 'proofRevealBaseline');
  reveal('[data-qa="proof-reveal"]');
}

async function submitCorrection() {
  const ui = state.ui;
  const p = ui.proof;
  const text = p.fixText.trim();
  if (!text) { document.querySelector('[data-qa="proof-fix"]')?.focus(); return; }
  if (p.refining || p.busy) return;
  const snap = snapshot();
  p.refining = true;
  render();
  try {
    const data = await api('/api/refine', { text }, { channel: 'proof' });
    if (!stillCurrent(snap, { proof: true }) || state.ui.proof !== p) {
      releaseStale(ui, { proof: ui.proof === p ? p : null });
      return;
    }
    p.pendingRules = Array.isArray(data.rules) && data.rules.length ? data.rules : [data.rule];
    p.refining = false;
    render();
    reveal('[data-qa="correction-confirm"]');
  } catch (err) {
    if (err.aborted || !stillCurrent(snap, { proof: true }) || state.ui.proof !== p) {
      releaseStale(ui, { proof: ui.proof === p ? p : null });
      return;
    }
    p.refining = false;
    render();
    toast(failureText(err, '고친 내용을 읽지 못했어요. 한 줄로 다시 적어 주세요.'));
  }
}

/** 확인한 규칙만 원장에 적는다. 이 비교의 과제 키와 판정 사건 id를 함께 남긴다. */
function confirmCorrection() {
  const p = state.ui.proof;
  const rules = p.pendingRules;
  if (!rules?.length || !p.pair) return;
  let ledger = state.ledger;
  for (const rule of rules) {
    const payload = {
      targetLayer: rule.targetLayer,
      canonicalKey: rule.canonicalKey,
      ruleText: rule.ruleText,
      shortText: rule.shortText,
      reason: rule.reason,
      ...(rule.polarity === 1 || rule.polarity === -1 ? { polarity: rule.polarity } : {}),
      ...(p.pair.taskKey ? { taskKey: p.pair.taskKey } : {}),
      ...(p.judgedId ? { proofEventId: p.judgedId } : {}),
    };
    ledger = G.appendEvent(ledger, { id: newEventId(), timestamp: new Date().toISOString(), origin: origin(), type: 'feedback.corrected', payload }).ledger;
  }
  state.ledger = ledger;
  const saved = refresh();
  p.revisions += 1;
  p.appliedRules = rules;
  p.pendingRules = null;
  p.fixText = '';
  render();
  say('correctionSaved');
  // 반영 결과는 패널에 바로 보이니, 다음 단추를 가리는 알림은 저장이 안 됐을 때만 띄운다.
  if (!saved) toast(NOT_SAVED);
  reveal('[data-qa="proof-fix-saved"]');
}

async function nextProofQuestion() {
  const ui = state.ui;
  const p = ui.proof;
  if (p.busy) return;
  p.pair = null;
  p.chosenSide = null;
  p.pendingRules = null;
  p.appliedRules = [];
  p.fixText = '';
  await loadProofTask(p.index + 1);
  await fetchProofPair();
}

function goExport() {
  closeToast();
  state.ui.act4View = 'export';
  render();
  say('exportReady');
}

function proofView() {
  const ui = state.ui;
  const p = ui.proof;
  const view = h('section', { class: 'view', 'data-qa': 'proof' },
    h('h1', { class: 'title', tabindex: '-1' }, '새 질문으로 내 지니를 시험해 볼까요?'),
    h('p', { class: 'lead' }, '같은 분야의 새 과제예요. 이름표를 가린 두 답 가운데 더 나 같고 손볼 게 적은 쪽을 골라 주세요.'));

  const taskField = h('textarea', { class: 'field', id: 'proof-task', rows: 2, maxlength: 300, value: p.task, 'data-qa': 'proof-task', disabled: p.busy });
  taskField.addEventListener('input', () => { p.task = taskField.value; p.taskEdited = true; });
  view.append(h('div', { class: 'group' },
    h('div', { class: 'label-row' },
      h('label', { class: 'label', for: 'proof-task' }, '검증 과제 (직접 바꿔도 돼요)'),
      p.count ? h('span', { class: 'counter', 'data-qa': 'proof-count' }, `새 질문 ${p.position} / ${p.count}`) : null),
    taskField,
    p.taskEdited && !p.pair && state.serverMode !== 'live'
      ? h('p', { class: 'notice', 'data-qa': 'custom-task-note' }, '체험 모드에서는 예시 구조로 답을 조립해요. 자유 과제 맞춤 답은 실제 AI 모드에서 동작해요.')
      : null));

  if (ui.loading) {
    view.append(loadingBlock(ui.loading));
    return view;
  }

  if (!p.pair) {
    view.append(h('div', { class: 'row' },
      h('button', { type: 'button', class: 'pill primary', 'data-qa': 'proof-fetch', onclick: () => fetchProofPair() }, '두 답 받아 보기'),
      h('button', { type: 'button', class: 'pill line', 'data-qa': 'skip-to-export', onclick: () => goExport() }, '비교 없이 지침 보기'),
      newTopicButton()));
    return view;
  }

  view.append(h('p', { class: 'pair-task', 'data-qa': 'proof-pair-task', tabindex: '-1' },
    p.rerun ? `고친 지침으로 다시 받은 두 답이에요. 질문: 「${p.pair.taskPrompt}」` : `이 질문으로 받은 두 답이에요. 질문: 「${p.pair.taskPrompt}」`));
  if (p.pair.custom) {
    view.append(h('p', { class: 'notice', 'data-qa': 'custom-pair-note' }, '체험 모드에서는 예시 구조로 답을 조립해요. 자유 과제 맞춤 답은 실제 AI 모드에서 동작해요.'));
  }

  const sides = p.leftSource === 'genie' ? ['genie', 'baseline'] : ['baseline', 'genie'];
  if (p.chosenSide) {
    const chosenIdx = p.chosenSide === 'left' ? 1 : 2;
    const chosenSource = sides[chosenIdx - 1];
    view.append(h('p', { class: `reveal${chosenSource === 'genie' ? ' is-genie' : ''}`, 'data-qa': 'proof-reveal', role: 'status', tabindex: '-1' },
      chosenSource === 'genie'
        ? `고르신 답변 ${chosenIdx}${chosenIdx === 1 ? '이' : '가'} 내 지니가 적용된 답이었어요.`
        : `고르신 답변 ${chosenIdx}${chosenIdx === 1 ? '은' : '는'} 일반 AI 답이었어요. 지니 답에서 아쉬운 점을 알려 주세요.`));
  }
  const grid = h('div', { class: 'ab-grid', 'data-qa': 'proof-grid' });
  sides.forEach((source, idx) => {
    const side = idx === 0 ? 'left' : 'right';
    const card = h('article', { class: 'card neutral', 'data-qa': 'proof-card', 'aria-label': `답변 ${idx + 1}` },
      h('div', { class: 'card-head' },
        h('h2', { class: 'card-title' }, `답변 ${idx + 1}`),
        p.chosenSide ? h('span', { class: 'origin-tag', 'data-qa': 'proof-origin' }, source === 'genie' ? '내 지니 적용' : '일반 AI') : null),
      h('p', { class: 'card-text' }, p.pair[source]));
    if (!p.chosenSide) {
      card.append(h('div', { class: 'row' }, h('button', { type: 'button', class: 'pill line', 'data-qa': 'proof-choose', onclick: () => mutate(() => judge(side)) }, '이 답이 더 나 같아요')));
    }
    grid.append(card);
  });
  view.append(grid);
  view.append(h('p', { class: 'notice' }, p.pair.pairOrigin === 'live' ? '두 답 모두 같은 실제 AI 모델과 같은 설정으로 받았어요.' : '두 답 모두 체험용 예시예요. 실제 AI 결과와 섞지 않았어요.'));

  if (p.chosenSide) {
    view.append(correctionPanel(p));
    // 정정 확인 중이거나 반영한 뒤에는 그 단계의 단추가 주 단추다(검정 주 단추는 한 화면에 하나).
    const applied = p.appliedRules.length > 0 || Boolean(p.pendingRules);
    view.append(h('div', { class: 'row' },
      h('button', { type: 'button', class: applied ? 'pill line' : 'pill primary', 'data-qa': 'to-export', onclick: () => goExport() }, '지침 내보내기'),
      newTopicButton()));
  }
  return view;
}

function correctionPanel(p) {
  const panel = h('div', { class: 'panel', 'data-qa': 'correction' });
  if (p.pendingRules) {
    const list = h('ul', { class: 'rule-list' }, p.pendingRules.map((r) => h('li', {}, h('strong', {}, r.shortText))));
    panel.append(
      h('div', { class: 'confirm', 'data-qa': 'correction-confirm', tabindex: '-1' },
        h('p', { class: 'label' }, '이렇게 이해했어요'),
        list,
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'pill primary small', 'data-qa': 'proof-fix-apply', onclick: () => mutate(confirmCorrection) }, '이대로 반영'),
          h('button', { type: 'button', class: 'pill line small', 'data-qa': 'proof-fix-cancel', onclick: () => { p.pendingRules = null; render(); } }, '취소'))));
    return panel;
  }
  const fix = h('input', { class: 'field', id: 'proof-fix', type: 'text', maxlength: 200, value: p.fixText, placeholder: '예: 너무 길어요, 결론부터 말해 줘요', 'data-qa': 'proof-fix', disabled: p.refining });
  fix.addEventListener('input', () => { p.fixText = fix.value; });
  enterSubmits(fix, () => submitCorrection());
  panel.append(
    h('label', { class: 'label', for: 'proof-fix' }, '지니 답에서 고치고 싶은 점을 한 줄로 적어 주세요'),
    fix,
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'pill line small', 'data-qa': 'proof-fix-send', disabled: p.refining, onclick: () => submitCorrection() }, p.refining ? '읽는 중이에요' : '고쳐서 반영'),
      p.appliedRules.length ? null : h('button', { type: 'button', class: 'pill line small', 'data-qa': 'proof-next', onclick: () => nextProofQuestion() }, '새 질문으로 다시 비교')));
  if (p.appliedRules.length) {
    const demoPair = p.pair.pairOrigin === 'demo';
    panel.append(h('div', { class: 'applied', 'data-qa': 'proof-fix-saved', tabindex: '-1' },
      h('p', { class: 'label' }, '반영한 규칙'),
      h('ul', { class: 'rule-list' }, p.appliedRules.map((r) => h('li', {},
        h('strong', {}, r.shortText),
        demoPair && r.demoApplicable === false ? h('span', { class: 'sub rule-note' }, ' 체험 답에는 보이지 않지만 내보낼 지침에 저장됐어요') : null))),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'pill primary small', 'data-qa': 'proof-rerun', onclick: () => fetchProofPair({ sameQuestion: true }) }, '같은 질문으로 다시 비교'),
        h('button', { type: 'button', class: 'pill line small', 'data-qa': 'proof-next', onclick: () => nextProofQuestion() }, '새 질문으로 비교'))));
  }
  return panel;
}

// ─── 4막: 내보내기 ──────────────────────────────────────────────────

function exportText(tab) {
  const c = state.compiled;
  if (tab === 'genieMd') return c.genieMd;
  if (tab === 'claude') return c.claude.text;
  if (tab === 'gemini') return c.gemini.text;
  return `칸 1. ChatGPT가 당신에 대해 알아야 할 것\n${c.chatgpt.aboutMe}\n\n칸 2. ChatGPT가 어떻게 응답하면 좋을까요\n${c.chatgpt.howToRespond}\n`;
}

/** 복사한 단추의 글자를 2초 동안 「복사했어요」로 바꿔 알린다(본문을 가리는 알림을 띄우지 않는다). */
async function copyText(text, button) {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    const area = h('textarea', { class: 'visually-hidden', 'aria-hidden': 'true' });
    area.value = text;
    document.body.append(area);
    try {
      area.select();
      ok = document.execCommand?.('copy') === true;
    } catch {
      ok = false;
    } finally {
      area.remove();
    }
  }
  if (button?.isConnected) {
    const label = button.textContent;
    button.textContent = ok ? '복사했어요' : '복사하지 못했어요';
    button.dataset.copied = ok ? 'true' : 'false';
    setTimeout(() => {
      if (!button.isConnected) return;
      button.textContent = label;
      delete button.dataset.copied;
    }, 2000);
  }
  if (!ok) toast('복사하지 못했어요. 글을 직접 선택해 복사해 주세요.');
  return ok;
}

function download(name, text, type = 'text/markdown;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name, class: 'visually-hidden' });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportView() {
  const ui = state.ui;
  const c = state.compiled;
  const tab = EXPORT_TABS.find((t) => t.id === ui.exportTab) ?? EXPORT_TABS[0];
  const view = h('section', { class: 'view', 'data-qa': 'export' },
    h('h1', { class: 'title', tabindex: '-1' }, '내 지니 지침이 완성됐어요'),
    h('p', { class: 'lead' }, '쓰는 곳을 고르고 복사해서 붙여 넣으면 끝나요.'));
  const scene = genieScene(state.character, 'export-ready');
  if (scene) view.append(h('figure', { class: 'scene-banner', 'data-qa': 'export-scene' }, sceneArt(scene)));

  view.append(jelly(EXPORT_TABS, ui.exportTab, (id) => { closeToast(); ui.exportTab = id; render(); }, { label: '붙여 넣을 곳', grid4: true, qa: 'export-tabs', controls: 'export-panel' }));

  const panel = h('div', { class: 'export-panel', id: 'export-panel', role: 'tabpanel', 'aria-labelledby': `export-tabs-tab-${tab.id}`, 'data-qa': 'export-panel' });
  const toggleInput = h('input', { type: 'checkbox', checked: ui.includeTask, 'data-qa': 'include-task' });
  toggleInput.addEventListener('change', () => mutate(() => {
    ui.includeTask = toggleInput.checked;
    refresh();
    render();
  }));
  panel.append(h('label', { class: 'toggle' }, toggleInput, h('span', { class: 'track', 'aria-hidden': 'true' }), h('span', {}, '지금 하는 일도 함께 넣기 (그 주제를 물을 때만 참고하게 해요)')));

  const guide = tab.id === 'genieMd' ? GENIE_MD_GUIDE : c[tab.id].instructions;
  panel.append(h('p', { class: 'instructions', 'data-qa': 'export-guide' }, guide));

  if (c.isEmpty) panel.append(h('p', { class: 'sub' }, '아직 모인 기억이 적어요. 결 찾기와 기준 세우기를 마치면 더 알찬 지침이 돼요.'));
  if (c.filteredCount > 0) {
    panel.append(h('p', { class: 'notice', 'data-qa': 'filtered-notice' },
      `캐릭터 말투가 섞인 기억 ${c.filteredCount}개는 지침에서 뺐어요. 기억 서랍에서 고치거나 지울 수 있어요.`));
  }

  if (tab.id === 'chatgpt') {
    const omitted = c.chatgpt.omittedCount ?? 0;
    if (omitted > 0) panel.append(h('p', { class: 'notice strong', 'data-qa': 'chatgpt-omitted' }, `칸마다 1,400자 예산 때문에 ${omitted}개 항목을 줄였어요. 전체는 GENIE.md에 있어요.`));
    const boxes = [
      { title: '칸 1. ChatGPT가 당신에 대해 알아야 할 것', text: c.chatgpt.aboutMe, len: c.chatgpt.aboutMeLength, qa: 'chatgpt-about' },
      { title: '칸 2. ChatGPT가 어떻게 응답하면 좋을까요', text: c.chatgpt.howToRespond, len: c.chatgpt.howToRespondLength, qa: 'chatgpt-how' },
    ];
    for (const [i, b] of boxes.entries()) {
      // 칸 1을 먼저 붙여 넣고, 칸 1을 복사하면 칸 2가 다음 주 단추가 된다.
      const primary = (i === 0 && !ui.chatgptCopied) || (i === 1 && ui.chatgptCopied);
      const label = i === 0 && ui.chatgptCopied ? '칸 1 복사됨' : `칸 ${i + 1} 복사`;
      const copyBtn = h('button', {
        type: 'button', class: primary ? 'pill primary' : 'pill line', 'data-qa': `${b.qa}-copy`, disabled: !b.text,
      }, label);
      copyBtn.addEventListener('click', async () => {
        const ok = await copyText(b.text, copyBtn);
        if (ok && i === 0 && !ui.chatgptCopied) {
          ui.chatgptCopied = true;
          setTimeout(() => { if (state.ui === ui && ui.exportTab === 'chatgpt') render(); }, 2000);
        }
      });
      panel.append(h('div', { class: 'box', 'data-qa': b.qa },
        h('h2', { class: 'box-title' }, b.title),
        h('div', { class: 'row box-actions' },
          copyBtn,
          h('p', { class: 'counter', 'data-qa': `${b.qa}-count` }, `${b.len.toLocaleString('ko-KR')} / ${c.chatgpt.maxChars.toLocaleString('ko-KR')}자`)),
        h('pre', { class: 'code', tabindex: '0' }, b.text || '아직 채울 내용이 없어요.')));
    }
    panel.append(h('button', { type: 'button', class: 'text-link', 'data-qa': 'download', onclick: () => download(tab.file, exportText(tab.id)) }, '.md 파일로 내려받기'));
  } else {
    const text = exportText(tab.id);
    const copyBtn = h('button', { type: 'button', class: 'pill primary', 'data-qa': 'copy', disabled: !text.trim() }, '복사');
    copyBtn.addEventListener('click', () => copyText(exportText(tab.id), copyBtn));
    panel.append(h('div', { class: 'row' },
      copyBtn,
      h('button', { type: 'button', class: 'pill line', 'data-qa': 'download', onclick: () => download(tab.file, exportText(tab.id)) }, '.md 내려받기')));
    panel.append(h('pre', { class: 'code', 'data-qa': 'export-preview', tabindex: '0' }, text));
  }
  view.append(panel);

  view.append(h('div', { class: 'row' },
    h('button', { type: 'button', class: 'pill line small', 'data-qa': 'back-to-proof', onclick: () => { closeToast(); ui.act4View = 'proof'; render(); say('proofIntro'); } }, '블라인드 비교로 돌아가기'),
    newTopicButton(' small')));
  return view;
}

// ─── 기억 서랍 ──────────────────────────────────────────────────────

function itemText(item) {
  if (item.layer === 'exemplars') return `「${item.approvedExcerpt}」 (고른 이유: ${item.reason})`;
  if (item.kind === 'task') return `${item.shortText} (${item.capturedDate} 기록, 일회성 과제)`;
  return item.shortText || item.ruleText;
}

function layerItems(layer) {
  const L = state.profile?.layers?.[layer];
  if (!L) return [];
  if (layer === 'context') return [...L.persistent, ...L.tasks];
  return L;
}

/** 지운 직후 5초 동안만 메모리에 들고 있는 되돌리기 스냅숏. 시간이 지나거나 페이지를 떠나면 버린다. */
let undo = null;
function clearUndo() {
  if (undo) clearTimeout(undo.timer);
  undo = null;
}

function offerUndo(before, tombId, wasTask) {
  clearUndo();
  undo = { ledger: before, tombId, wasTask, timer: setTimeout(clearUndo, 5000) };
  toast('방금 지운 기억을 되돌릴까요?', { action: { label: '되돌리기', run: () => mutate(runUndo) }, duration: 5000 });
}

function runUndo() {
  if (!undo) return;
  const { ledger, tombId } = undo;
  clearUndo();
  if (state.ledger.events.at(-1)?.id !== tombId) {
    toast('그사이 기록이 바뀌어 되돌릴 수 없어요.');
    return;
  }
  state.ledger = ledger;
  const saved = refresh();
  render();
  toast(saved ? '되돌렸어요.' : NOT_SAVED);
}

function memoryRow(item) {
  const ui = state.ui;
  const key = `${item.layer}::${item.canonicalKey}`;
  const editing = ui.editing === key;
  const li = h('li', { class: 'memory-item', 'data-qa': 'memory-item', 'data-key': key });
  if (editing) {
    const current = item.layer === 'exemplars' ? item.reason : item.shortText;
    const input = h('textarea', { class: 'field', rows: 2, maxlength: 200, value: current, 'aria-label': '기억 고치기', 'data-qa': 'memory-edit-input' });
    li.append(input, h('div', { class: 'row' },
      h('button', {
        type: 'button', class: 'pill line small', 'data-qa': 'memory-edit-save',
        onclick: () => mutate(() => {
          const v = input.value.trim();
          if (!v) return;
          const s = stamp();
          const fields = item.layer === 'exemplars' ? { reason: v } : { ruleText: v, shortText: v };
          const saved = apply(G.editMemory(state.ledger, { targetLayer: item.layer, canonicalKey: item.canonicalKey, ...fields, ...s }));
          ui.editing = null;
          render();
          toast(saved ? '고친 내용을 저장했어요.' : NOT_SAVED);
        }),
      }, '저장'),
      h('button', { type: 'button', class: 'pill line small', 'data-qa': 'memory-edit-cancel', onclick: () => { ui.editing = null; renderDrawer(); } }, '취소')));
    requestAnimationFrame(() => input.focus());
    return li;
  }
  li.append(
    h('p', { class: 'memory-text' }, itemText(item)),
    h('div', { class: 'memory-meta' },
      h('div', { class: 'source-row' },
        h('span', { class: 'source', 'data-qa': 'memory-source' }, item.sourceLabel),
        item.reasonKind === 'miss_explain' ? h('span', { class: 'source', 'data-qa': 'memory-miss-explain' }, '이유를 알려 줌') : null),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'pill line small', 'data-qa': 'memory-edit', onclick: () => { ui.editing = key; renderDrawer(); } }, '고치기'),
        h('button', {
          type: 'button', class: 'pill line small', 'data-qa': 'memory-retract',
          onclick: () => mutate(() => retractItem(item)),
        }, '지우기'))));
  return li;
}

/** 지우기: 바로 원문을 파기해 저장하고, 5초 동안만 되돌리기를 준다. 성공 문구는 저장이 된 뒤에만. */
function retractItem(item) {
  const before = state.ledger;
  const s = stamp();
  const isTask = item.layer === 'context' && item.kind === 'task';
  const saved = apply(G.retractMemory(state.ledger, { targetLayer: item.layer, canonicalKey: item.canonicalKey, ...s }));
  // 기준 답(딜레마)을 지우면 다음에 3단계로 갈 때 그 질문을 다시 묻는다(allDilemmasAnswered가 프로필을 본다).
  if (isTask) forgetCurrentTopic(item.canonicalKey);
  render();
  say('retracted');
  if (!saved) {
    toast(NOT_SAVED);
    return;
  }
  if (!cloud) offerUndo(before, s.id, isTask);
}

/** 지운 과제가 지금 화면의 주제라면 화면에 남은 주제 글과 시안, 4막 비교와 정정 초안도 비운다. */
function forgetCurrentTopic(key) {
  const ui = state.ui;
  const topic = ui.topic.trim();
  if (!topic || G.taskKey(topic) !== key) return;
  stopMic();
  bumpTask();
  writeDraft(null);
  ui.topic = '';
  ui.frustration = '';
  if (ui.act === 2 || ui.act === 3) {
    state.ui = { ...freshUi(), domain: ui.domain, skill: ui.skill, includeTask: ui.includeTask };
  } else if (ui.act === 4) {
    bumpProof();
    ui.loading = null;
    ui.proof = freshProof();
    loadProofTask(0);
  }
  compileNow();
}

function newTopicSection() {
  return h('div', { class: 'drawer-section', 'data-qa': 'new-topic-section' },
    h('h3', {}, '새 일로 이어 가기'),
    h('p', { class: 'sub' }, '지금까지 모은 기억은 그대로 두고, 다른 일 하나로 결을 더 찾아요.'),
    h('div', { class: 'row' }, newTopicButton(' small')));
}

function statsSection() {
  const pf = state.profile;
  const ps = pf.proofStats;
  const proofLabel = (b) => `${b.total}번 비교해 ${b.choseGenie}번 지니 답을 골랐어요. 판정 전 정정은 평균 ${b.avgRevisions}번이에요.`;
  const origins = [];
  if (pf.origins.live) origins.push(`실제 AI ${pf.origins.live}개`);
  if (pf.origins.demo) origins.push(`체험 ${pf.origins.demo}개`);
  const pred = pf.predictionStats;
  const predRows = [];
  if (pred.liveStats.total) predRows.push(h('span', { 'data-qa': 'pred-live' }, `실제 AI: ${pred.liveStats.label}`));
  if (pred.demoStats.total) predRows.push(h('span', { 'data-qa': 'pred-demo' }, `체험: ${pred.demoStats.label}`));
  if (!predRows.length) predRows.push(h('span', {}, G.NO_PREDICTION_LABEL));
  const proofRows = [];
  if (ps.live.total) proofRows.push(h('span', { 'data-qa': 'proof-live' }, `실제 AI: ${proofLabel(ps.live)}`));
  if (ps.demo.total) proofRows.push(h('span', { 'data-qa': 'proof-demo' }, `체험: ${proofLabel(ps.demo)}`));
  if (!proofRows.length) proofRows.push(h('span', {}, '아직 비교 기록이 없어요.'));
  return h('div', { class: 'drawer-section', 'data-qa': 'drawer-stats' },
    h('h3', {}, '지금까지의 기록'),
    h('div', { class: 'stat' },
      h('strong', {}, `모은 기록 ${pf.eventCount}개`),
      origins.length ? h('span', { class: 'sub' }, origins.join(', ')) : null),
    h('div', { class: 'stat' }, h('strong', {}, '봉투 예측'), predRows),
    h('div', { class: 'stat', 'data-qa': 'proof-stats' }, h('strong', {}, '블라인드 비교'), proofRows));
}

function ruleTextOf(layer, canonicalKey) {
  const it = layerItems(layer).find((x) => x.canonicalKey === canonicalKey);
  return it ? itemText(it) : null;
}

function tensionsSection() {
  const pf = state.profile;
  const ui = state.ui;
  if (!pf.tensions.length) return null;
  const resolve = (args, done) => mutate(() => {
    const s = stamp();
    const saved = apply(G.resolveTension(state.ledger, { ...args, ...s }));
    ui.tensionEditing = null;
    ui.tensionDraft = '';
    render();
    toast(saved ? done : NOT_SAVED);
  });
  return h('div', { class: 'drawer-section', 'data-qa': 'tensions' },
    h('h3', {}, '서로 엇갈리는 기억'),
    pf.tensions.map((t) => {
      const sides = t.sides.map((side) => {
        const item = side.items[0];
        const text = side.items.map((i) => ruleTextOf(i.layer, i.canonicalKey)).find(Boolean) ?? side.description;
        return { side, item, text };
      });
      const card = h('div', { class: 'memory-item', 'data-qa': 'tension', 'data-key': t.key },
        h('p', { class: 'memory-text' }, t.question));
      const buttons = h('div', { class: 'tension-choices' });
      sides.forEach((x, i) => {
        if (!x.item) return;
        const other = sides[1 - i]?.item;
        buttons.append(h('button', {
          type: 'button', class: 'choice small', 'data-qa': 'tension-pick', 'data-rule': x.item.ruleId,
          onclick: () => resolve({
            tensionKey: t.key,
            resolution: x.item.source === 'observed' ? 'keep_observed' : 'keep_declared',
            winnerRuleId: x.item.ruleId,
            ...(other ? { loserRuleId: other.ruleId } : {}),
          }, '고르신 쪽으로 정리했어요. 지침에 바로 반영했어요.'),
        }, h('span', { class: 'choice-label' }, '이쪽 따르기'), h('span', { class: 'choice-desc strong' }, x.text)));
      });
      card.append(buttons);
      if (ui.tensionEditing === t.key) {
        const input = h('input', { class: 'field', type: 'text', maxlength: 80, value: ui.tensionDraft, placeholder: '예: 초안은 짧게, 보고서는 자세하게', 'data-qa': 'tension-condition', 'aria-label': '나눌 상황' });
        input.addEventListener('input', () => { ui.tensionDraft = input.value; });
        const save = () => {
          const text = input.value.trim();
          if (!text) { input.focus(); return; }
          resolve({ tensionKey: t.key, resolution: 'contextual', conditionText: text, condition: text }, '상황에 따라 나눠 적었어요. 지침에 바로 반영했어요.');
        };
        enterSubmits(input, save);
        card.append(h('label', { class: 'label' }, '어떤 상황에서 어느 쪽을 따를까요?'), input, h('div', { class: 'row' },
          h('button', { type: 'button', class: 'pill line small', 'data-qa': 'tension-condition-save', onclick: save }, '나눠서 저장'),
          h('button', { type: 'button', class: 'pill line small', onclick: () => { ui.tensionEditing = null; renderDrawer(); } }, '취소')));
        requestAnimationFrame(() => input.focus());
      } else {
        card.append(h('div', { class: 'row' },
          h('button', { type: 'button', class: 'pill line small', 'data-qa': 'tension-contextual', onclick: () => { ui.tensionEditing = t.key; ui.tensionDraft = ''; renderDrawer(); } }, '상황에 따라 나누기')));
      }
      return card;
    }));
}

function revivalsSection() {
  const pf = state.profile;
  if (!pf.pendingRevivals.length) return null;
  return h('div', { class: 'drawer-section', 'data-qa': 'revivals' },
    h('h3', {}, '지운 뒤 다시 보인 기억'),
    h('p', { class: 'sub' }, '지우신 기억과 같은 내용이 다시 보였어요. 허락하시기 전에는 지침에 넣지 않아요.'),
    pf.pendingRevivals.map((r) => h('div', { class: 'memory-item' },
      h('p', { class: 'memory-text' }, r.preview || G.LAYER_LABELS[r.targetLayer]),
      h('div', { class: 'row' },
        h('button', {
          type: 'button', class: 'pill line small', 'data-qa': 'revive',
          onclick: () => mutate(() => {
            const s = stamp();
            const saved = apply(G.reviveMemory(state.ledger, { targetLayer: r.targetLayer, canonicalKey: r.canonicalKey, ...s }));
            render();
            toast(saved ? '다시 넣었어요.' : NOT_SAVED);
          }),
        }, '다시 넣기')))));
}

/** 복원 뒤 화면 상태를 원장에 맞춘다(진행 중인 요청은 모두 끊는다). */
function adoptLedger(ledger, replace = false) {
  const prev = state.ui;
  bumpLedger();
  bumpTask();
  stopMic();
  clearUndo();
  state.ledger = ledger;
  state.saveBlocked = false;
  state.ui = { ...freshUi(), domain: prev.domain, skill: prev.skill, includeTask: prev.includeTask, pendingRestore: null };
  compileNow();
  const saved = persist({ force: true, reset: replace });
  resumeFromLedger();
  return saved;
}

function backupSection() {
  const ui = state.ui;
  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'visually-hidden', 'data-qa': 'restore-file', 'aria-label': '백업 파일 고르기' });
  let mode = 'merge';
  let expectedRev;
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      if (expectedRev === undefined) expectedRev = cloud?.serverRev ?? state.rev;
      if (cloud && file.size > 8 * 1024 * 1024) throw new Error('file_too_large');
      const text = cloud ? new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()) : await file.text();
      const result = G.restoreLedger(state.ledger, text, { mode });
      if (result.aborted) {
        // 유효한 기록이 하나도 없으면 지금 원장은 손대지 않는다.
        toast('이 파일에는 쓸 수 있는 기록이 없어요. 지금 기억은 그대로 두었어요.');
        return;
      }
      if (mode === 'replace') {
        ui.pendingRestore = { ledger: result.ledger, report: result.report, name: file.name,
          expectedRev, ...(cloud ? { backup: JSON.parse(text) } : {}) };
        renderDrawer();
        reveal('[data-qa="restore-confirm"]');
        return;
      }
      if (cloud) {
        await cloud.restoreRemote(JSON.parse(text), mode, expectedRev);
        toast('계정 원장에 합쳐서 복원했어요.');
        return;
      }
      const saved = await mutate(() => adoptLedger(result.ledger), {baseRev: expectedRev, force: true});
      render();
      toast(saved
        ? `합쳐서 복원했어요. 새로 ${result.report.added}개, 겹친 ${result.report.duplicates}개, 건너뛴 ${result.report.rejected}개.`
        : NOT_SAVED);
    } catch (error) {
      toast(error.code === 'GUEST_CONTEXT_REQUIRED' ? UNKNOWN_BACKUP_TASK
        : '지니 백업 파일이 아니거나 읽을 수 없어요. 지금 기억은 그대로 두었어요.');
    } finally {
      fileInput.value = '';
    }
  });
  const pickFile = (m) => { mode = m; expectedRev = cloud?.serverRev ?? state.rev; ui.pendingRestore = null; fileInput.click(); };
  const section = h('div', { class: 'drawer-section', 'data-qa': 'backup' },
    h('h3', {}, '백업과 복원'),
    h('p', { class: 'sub' }, cloud ? '같은 SYNK ID로 로그인한 기기에서 이 기억을 이어 쓸 수 있어요.' : '기억은 이 브라우저에만 저장돼요. 다른 기기로 옮기거나 안전하게 보관하려면 백업 파일을 받아 두세요.'),
    h('div', { class: 'row' },
      h('button', {
        type: 'button', class: 'pill line small', 'data-qa': 'backup-download',
        // 아직 고르지 않은 라운드의 봉투 예측은 백업 사본에서 가린다.
        onclick: async () => {
          try {
            const data = cloud ? JSON.stringify(await cloud.backup()) : G.exportLedger(state.ledger, { redactUnsealed: true });
            download('synk-genie-backup.json', data, 'application/json;charset=utf-8');
          } catch { toast('계정 백업을 받아 오지 못했어요.'); }
        },
      }, '백업 파일 받기'),
      h('button', { type: 'button', class: 'pill line small', 'data-qa': 'restore-merge', onclick: () => pickFile('merge') }, '합쳐서 복원'),
      h('button', { type: 'button', class: 'pill line small', 'data-qa': 'restore-replace', onclick: () => pickFile('replace') }, '덮어써서 복원')),
    fileInput);
  if (ui.pendingRestore) {
    const pending = ui.pendingRestore;
    const n = pending.ledger.events.length;
    section.append(h('div', { class: 'confirm', 'data-qa': 'restore-confirm', tabindex: '-1' },
      h('p', { class: 'label' }, `${n}개 기록으로 바꿀까요? 직전 백업은 자동으로 내려받아요.`),
      pending.report.rejected ? h('p', { class: 'sub' }, `읽지 못한 기록 ${pending.report.rejected}개는 건너뛰어요.`) : null,
      h('div', { class: 'row' },
        h('button', {
          type: 'button', class: 'pill primary small', 'data-qa': 'restore-confirm-yes',
          onclick: async () => {
            const stampText = new Date().toISOString().replace(/[:.]/g, '-');
            if (cloud) {
              try {
                const prior = await cloud.backup();
                download('synk-genie-before-restore-' + stampText + '.json', JSON.stringify(prior), 'application/json;charset=utf-8');
                await cloud.restoreRemote(pending.backup, 'replace', pending.expectedRev);
                state.ui.pendingRestore = null;
                render();
                toast('계정 원장을 복원했어요.');
              } catch (error) {
                toast(error.code === 'GUEST_CONTEXT_REQUIRED' ? UNKNOWN_BACKUP_TASK
                  : '계정 원장을 덮어쓸 수 없어요. 최신 기록을 확인해 주세요.');
              }
              return;
            }
            download(`synk-genie-before-restore-${stampText}.json`, G.exportLedger(state.ledger), 'application/json;charset=utf-8');
            const saved = await mutate(() => adoptLedger(pending.ledger, true), {baseRev: pending.expectedRev, force: true});
            render();
            toast(saved ? `덮어써서 복원했어요. 기록 ${n}개, 건너뛴 ${pending.report.rejected}개.` : NOT_SAVED);
          },
        }, '바꾸기'),
        h('button', { type: 'button', class: 'pill line small', 'data-qa': 'restore-confirm-no', onclick: () => { ui.pendingRestore = null; renderDrawer(); } }, '그만두기'))));
  }
  return section;
}

function characterSection() {
  return h('div', { class: 'drawer-section', 'data-qa': 'character' },
    h('h3', {}, '함께할 친구'),
    h('div', { class: 'row' }, G.CHARACTERS.map((c) => h('button', {
      type: 'button', class: 'chip', 'aria-pressed': String(state.character === c), 'data-id': c, 'data-qa': 'character-pick',
      onclick: () => mutate(() => {
        if (state.character === c) return;
        state.character = c;
        if (state.ledger.events.some((e) => e.type === 'session.started')) add('character.changed', { character: c });
        // 본문 문구(「몽글이가 …」)도 바로 새 친구 이름으로 다시 그린다.
        render();
        say('greeting');
      }),
    }, G.CHARACTER_NAMES[c]))));
}

function resetSection() {
  const ui = state.ui;
  return h('div', { class: 'drawer-section', 'data-qa': 'reset' },
    h('h3', {}, '전체 초기화'),
    ui.resetArmed ? h('p', { class: 'danger-note' }, '한 번 더 누르면 모든 기억과 기록이 지워지고 되돌릴 수 없어요.') : h('p', { class: 'sub' }, cloud ? '모든 기기에서 이 계정의 지니 기억을 지웁니다.' : '이 브라우저에 쌓인 지니 기억을 모두 지웁니다.'),
    h('div', { class: 'row' },
      h('button', {
        type: 'button', class: 'pill line small', 'data-qa': 'reset-all',
        onclick: () => {
          if (!ui.resetArmed) { ui.resetArmed = true; ui.resetBaseRev = cloud?.serverRev ?? state.rev; renderDrawer(); return; }
          resetAll(ui.resetBaseRev);
        },
      }, ui.resetArmed ? '정말 모두 지우기' : '전체 초기화'),
      ui.resetArmed ? h('button', { type: 'button', class: 'pill line small', onclick: () => { ui.resetArmed = false; renderDrawer(); } }, '그만두기') : null));
}

async function resetAll(baseRev) {
  stopMic();
  bumpLedger();
  bumpTask();
  clearUndo();
  // 키를 지우지 않고 빈 원장을 새 판 번호로 적어 다른 탭이 옛 기록으로 덮어쓰지 못하게 한다.
  let saved = false;
  if (cloud) {
    try { await cloud.resetRemote(baseRev); saved = true; }
    catch {
      state.ui.resetArmed = false;
      renderDrawer();
      toast('계정 초기화를 완료하지 못했어요. 최신 기록을 확인해 주세요.');
      return;
    }
  } else if (state.storageWritable) {
    const res = await mutate(() => storage.reset(baseRev), {baseRev, force: true, discard: true});
    if (!res?.ok) return;
    state.rev = res.rev;
    saved = true;
    if (cloudConfig) void prepareGuestVisit(cloudConfig, guestStorage);
  }
  writeDraft(null);
  state.saveBlocked = false;
  state.ledger = G.createLedger();
  state.ui = freshUi();
  state.fallbackReason = null;
  state.character = 'mongle';
  compileNow();
  closeDrawer();
  renderBanner();
  render();
  say('greeting', { firstActGreeting: true });
  toast(saved ? '모두 지웠어요. 처음부터 다시 시작해요.' : NOT_SAVED);
}

function renderDrawer() {
  if (!state.drawerOpen) return;
  const body = $('#drawer-body');
  const focus = focusMarker(body);
  const sections = [statsSection(), tensionsSection(), revivalsSection()];
  const layers = h('div', { class: 'drawer-section', 'data-qa': 'layers' }, h('h3', {}, '내 지니가 기억하는 것'));
  for (const layer of G.LAYERS) {
    const items = layerItems(layer);
    layers.append(h('h4', { class: 'label' }, G.LAYER_LABELS[layer]));
    if (!items.length) layers.append(h('p', { class: 'empty' }, '아직 모인 기억이 없어요.'));
    else layers.append(h('ul', { class: 'memory-list', 'data-layer': layer }, items.map(memoryRow)));
  }
  sections.push(layers, newTopicSection(), characterSection(), backupSection(), resetSection());
  body.replaceChildren(...sections.filter(Boolean));
  restoreFocus(body, focus);
}

const BACKGROUND = ['.skip', '.top', '.layout'];

function drawerFocusables() {
  const nodes = [...$('#drawer').querySelectorAll('button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])')];
  const toastEl = $('#toast');
  if (!toastEl.hidden) nodes.push(...toastEl.querySelectorAll('button'));
  return nodes.filter((el) => !el.disabled && !el.closest('[hidden]') && !el.classList.contains('visually-hidden') && el.getClientRects().length > 0);
}

let lastFocus = null;
function openDrawer() {
  closeToast();
  lastFocus = document.activeElement;
  state.drawerOpen = true;
  state.ui.resetArmed = false;
  $('#drawer').hidden = false;
  $('#drawer-backdrop').hidden = false;
  document.body.classList.add('drawer-open');
  for (const sel of BACKGROUND) { const el = $(sel); if (el) el.inert = true; }
  renderDrawer();
  $('#close-drawer').focus();
}

function closeDrawer() {
  state.drawerOpen = false;
  state.ui.editing = null;
  state.ui.tensionEditing = null;
  state.ui.pendingRestore = null;
  $('#drawer').hidden = true;
  $('#drawer-backdrop').hidden = true;
  document.body.classList.remove('drawer-open');
  for (const sel of BACKGROUND) { const el = $(sel); if (el) el.inert = false; }
  const back = lastFocus?.isConnected ? lastFocus : $('#open-drawer');
  back?.focus?.();
}

function trapFocus(e) {
  if (!state.drawerOpen || e.key !== 'Tab') return;
  const nodes = drawerFocusables();
  if (!nodes.length) return;
  const first = nodes[0];
  const last = nodes.at(-1);
  const active = document.activeElement;
  const inside = nodes.includes(active);
  if (e.shiftKey && (active === first || !inside)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !inside)) {
    e.preventDefault();
    first.focus();
  }
}

// ─── 그리기 ─────────────────────────────────────────────────────────

/** 다시 그리기 전에 초점이 있던 자리(data-qa, data-id, data-key)를 적어 둔다. */
function focusMarker(root) {
  const el = document.activeElement;
  if (!el || !root.contains(el) || el === root) return null;
  const qaEl = el.closest('[data-qa]');
  if (!qaEl) return null;
  const keyEl = el.closest('[data-key]');
  return { qa: qaEl.dataset.qa, id: qaEl.dataset.id ?? null, key: keyEl?.dataset.key ?? null };
}

function restoreFocus(root, marker) {
  if (!marker) return;
  const scope = marker.key ? root.querySelector(`[data-key="${CSS.escape(marker.key)}"]`) ?? root : root;
  const sel = `[data-qa="${CSS.escape(marker.qa)}"]${marker.id ? `[data-id="${CSS.escape(marker.id)}"]` : ''}`;
  const target = scope.querySelector(sel) ?? root.querySelector(sel);
  if (target && !target.disabled) target.focus({ preventScroll: true });
}

let lastAct = null;
function render() {
  const ui = state.ui;
  renderSteps();
  const main = $('#main');
  const key = `${ui.act}:${ui.act4View}`;
  const marker = lastAct === key ? focusMarker(main) : null;
  if (lastAct !== null && lastAct !== key) {
    stopMic();
    closeToastSoft();
  }
  let view;
  if (ui.act === 1) view = act1();
  else if (ui.act === 2) view = act2();
  else if (ui.act === 3) view = act3();
  else view = ui.act4View === 'export' ? exportView() : proofView();
  main.replaceChildren(view);
  if (lastAct !== null && lastAct !== key) {
    window.scrollTo({ top: 0 });
    if (!state.drawerOpen) main.querySelector('h1')?.focus({ preventScroll: true });
  } else {
    restoreFocus(main, marker);
  }
  lastAct = key;
  if (state.drawerOpen) renderDrawer();
}

/** 단계가 바뀌면 지난 알림을 닫는다. 되돌리기가 걸린 알림은 서랍에서 띄운 것이라 그대로 둔다. */
function closeToastSoft() {
  if (undo) return;
  closeToast();
}

// ─── 시작 ───────────────────────────────────────────────────────────

/** 원장에서 이어 갈 자리를 찾는다: 기준 셋을 다 정했고 주제가 있으면 4막 비교부터. */
function resumeFromLedger() {
  const ui = state.ui;
  const pf = state.profile;
  if (pf.session.character) state.character = pf.session.character;
  if (pf.session.domain) ui.domain = pf.session.domain;
  const task = latestTask(pf);
  const skill = pf.layers.context.persistent.find(item => item.canonicalKey === 'skill')?.value;
  if (task) {
    ui.topic = task.topic ?? '';
    ui.frustration = task.frustration ?? '';
  }
  if (SKILLS.some(s => s.id === skill)) ui.skill = skill;
  const draft = readDraft();
  if (draft) {
    if (G.DOMAINS.includes(draft.domain)) ui.domain = draft.domain;
    if (typeof draft.topic === 'string' && draft.topic.trim()) ui.topic = clip(draft.topic, 200);
    if (typeof draft.frustration === 'string') ui.frustration = clip(draft.frustration, 160);
    if (SKILLS.some((s) => s.id === draft.skill)) ui.skill = draft.skill;
    if (draft.inputMethod === 'voice' || draft.inputMethod === 'text') ui.inputMethod = draft.inputMethod;
  }
  compileNow();
  if (allDilemmasAnswered() && ui.topic.trim() && task) {
    ui.act = 4;
    ui.act4View = 'proof';
    loadProofTask(0);
  }
}

function boot() {
  const saved = storage.load();
  let bootProblem = Boolean(saved.corrupt);
  if (saved.events.length) {
    try {
      state.ledger = ledgerFrom(saved.events);
    } catch {
      state.ledger = G.createLedger();
      bootProblem = true;
    }
  }
  state.rev = saved.rev ?? 0;
  // 저장본을 읽지 못했으면 빈 원장으로 덮어쓰지 않는다. 백업 복원이나 전체 초기화 뒤에 다시 저장한다.
  state.saveBlocked = bootProblem;
  state.ui.includeTask = Boolean(saved.settings?.includeTask);
  compileNow();
  resumeFromLedger();

  $('#open-drawer').addEventListener('click', openDrawer);
  $('#close-drawer').addEventListener('click', closeDrawer);
  $('#drawer-backdrop').addEventListener('click', closeDrawer);
  $('#mode-badge').addEventListener('click', toggleModeDetail);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.drawerOpen) closeDrawer();
    trapFocus(e);
  });
  // 다른 탭이 저장하면 이 탭의 원장과 화면을 바로 맞춘다(지운 원문이 되살아나지 않게).
  const refreshGuest = async () => {
    if (cloud || !guestStorage.db) return;
    try { await guestStorage.reload(); syncFromStorage(); } catch { /* Retry on the next focus. */ }
  };
  window.addEventListener('storage', e => {
    if (e.key === noticeKey || e.key === null) void refreshGuest();
  });
  window.addEventListener('pageshow', refreshGuest);
  window.addEventListener('focus', refreshGuest);
  window.addEventListener('pagehide', () => { clearUndo(); stopMic(); abortChannel(null); });

  renderBadge();
  renderBanner();
  render();
  say(state.ui.act === 4 ? 'proofIntro' : 'greeting', { firstActGreeting: true });
  if (bootProblem) toast('저장된 기록을 읽지 못해 손대지 않고 두었어요. 기억 서랍에서 백업을 복원하거나 초기화해 주세요.');
  else if (guestStorage.migrationOutcome === 'conflict') toast('이전 탭의 변경을 확인할 수 없어 원본을 보관했어요. 이전 탭에서 백업을 받은 뒤 새로 고쳐 주세요.');
  loadHealth();
}

async function start() {
  if (guestStorage.open) {
    let opening = true;
    const opened = guestStorage.open().catch(() => { state.storageWritable = false; });
    const protectLegacy = async (observed, previous) => {
      const duringOpen = opening;
      await opened;
      try {
        const result = await guestStorage.protectLegacy(observed, previous, duringOpen);
        if (result === 'erased' && !cloud) syncFromStorage();
        if (result === 'conflict') {
          if (!cloud) state.storageWritable = false;
          renderBanner();
          toast('이전 탭의 변경을 확인할 수 없어 원본을 보관했어요. 이전 탭에서 백업을 받은 뒤 새로 고쳐 주세요.');
        }
        else if (result) toast('이전 버전의 지니가 열려 있다면 그 탭을 새로 고친 뒤 이어 주세요.');
      } catch { /* The authoritative ledger remains in IndexedDB. */ }
    };
    window.addEventListener('storage', e => {
      if (e.key === STORAGE_KEY) void protectLegacy(e.newValue, e.oldValue);
      else if (e.key === null) void protectLegacy();
    });
    // A suspended page may miss the storage event for a genuine v1 reset.
    // The early guard leaves that empty record for IndexedDB to reconcile.
    const checkOnReturn = () => { void protectLegacy(); };
    window.addEventListener('focus', checkOnReturn);
    window.addEventListener('pageshow', checkOnReturn);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) checkOnReturn(); });
    await opened;
    opening = false;
    if (guestStorage.migrationOutcome === 'conflict') state.storageWritable = false;
  }
  if (!cloudConfig) {
    const provider = pageIdSession();
    if (provider) {
      try { cloudConfig = await provider.open(); }
      catch (error) { provider.dispose(); throw error; }
    }
  }
  if (!cloudConfig) { boot(); return; }
  const owner = cloudConfig.getSession()?.owner || null;
  let suspended = false;
  const checkAccount = () => {
    let next;
    try { next = cloudConfig.getSession()?.owner || null; }
    catch {
      if (!suspended) {
        suspended = true;
        appReady = false;
        state.saveBlocked = true;
        $('#open-drawer').disabled = true;
        bumpLedger();
        cloud?.dispose();
        stopMic();
        clearUndo();
        state.ledger = G.createLedger();
        state.ui = freshUi();
        compileNow();
        if (state.drawerOpen) closeDrawer();
        $('#drawer-body').replaceChildren();
      }
      if (cloudConfig.status === 'checking') $('#main').replaceChildren(h('p', {}, 'SYNK ID 연결을 확인하고 있어요.'));
      else showAccountError();
      return false;
    }
    if (!suspended && next === owner) return true;
    appReady = false;
    bumpLedger();
    cloud?.dispose();
    window.location.reload();
    return false;
  };
  cloudConfig.subscribeSession?.(checkAccount);
  const sync = () => {
    if (!checkAccount() || !appReady || document.hidden) return;
    cloud?.sync().catch(() => {});
  };
  window.addEventListener('online', sync);
  window.addEventListener('focus', sync);
  window.addEventListener('pageshow', sync);
  document.addEventListener('visibilitychange', sync);
  setInterval(sync, 3000);
  if (owner) {
    try {
      cloud = new GenieCloudAdapter(cloudConfig, {
        onChange: options => { if (appReady) syncFromStorage({ force: true, ...options }); },
        onStatus: code => { cloudStatus = code; if (appReady) renderBanner(); },
      });
      const guest = state.storageWritable ? guestStorage : {load: () => guestStorage.load()};
      const { imported } = await cloud.connect({ guest });
      if (!checkAccount()) return;
      if (imported) {
        try { window.sessionStorage.removeItem(DRAFT_KEY); } catch { /* 임시 저장이 막힌 브라우저 */ }
      }
      storage = cloud;
      state.storageWritable = true;
      state.serverMode = 'live';
    } catch {
      $('#main').replaceChildren(h('p', {}, '계정의 지니 기록을 불러오지 못했어요.'), h('button', {
        type: 'button', class: 'pill line', onclick: () => window.location.reload(),
      }, '다시 연결'));
      return;
    }
  } else {
    if (state.storageWritable) await prepareGuestVisit(cloudConfig, guestStorage);
    if (!checkAccount()) return;
  }
  appReady = true;
  boot();
  if (cloudConfig.status === 'guest') {
    const login = h('a', { href: '/id/', target: '_blank', rel: 'noopener', class: 'pill line small' }, 'SYNK ID로 로그인');
    document.querySelector('.top-actions')?.prepend(login);
  }
}

function showAccountError() {
  $('#main').replaceChildren(h('p', {}, 'SYNK ID 연결을 확인하지 못했어요.'), h('button', {
    type: 'button', class: 'pill line', onclick: () => window.location.reload(),
  }, '다시 연결'));
}

void start().catch(showAccountError);
