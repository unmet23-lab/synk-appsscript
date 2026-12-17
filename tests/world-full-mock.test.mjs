// SYNK LEVEL 앱 안 실전 모의의 부모 쪽(experiences/synk-world-app/world-full-mock.mjs) 시험.
// 계정 다리는 synk-play처럼 열쇠마다 앞값을 대조하는 가짜 서버로, 시트는 작은 가짜 문서와 창으로 말을 주고받아 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FULL_MOCK_KEY, keyHead, runKey, resultKey, isRun, makeRow, readRecord, recordText, mergeRecords, recordOfResult, emptyRecord, envelope }
  from '../experiences/play-common/level-full-mock.mjs';
import { createFullMockSync, listPending, fullMockDevice, openFullMockSheet, fullMockText, FULL_MOCK_EXAM_URL } from '../experiences/synk-world-app/world-full-mock.mjs';

const OWNER = 'acct-1', HEAD = keyHead(OWNER), ORIGIN = 'https://synk.im';
const RUN_A = 'mq0abc-abcd1234', RUN_B = 'mq0abd-bcde2345', RUN_C = 'mq0abe-cdef3456';
const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

class Store {
  constructor() { this.map = new Map(); }
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
}
const row = (run, { endedAt = 1000, formHash = 'f1', listening = { correct: 30, total: 50 }, reading = { correct: 35, total: 50 }, writing = null } = {}) =>
  makeRow({ run, endedAt, formHash, listening, reading, writing });
const stateOf = r => ({ v: 1, exam: 'topik-ii', stage: 'result', formHash: r.formHash, run: r.run, endedAt: r.endedAt, order: ['listening', 'writing', 'reading'],
  sections: { listening: { closed: true }, writing: { closed: true }, reading: { closed: true } }, counts: { listening: r.listening, reading: r.reading }, writingScore: r.writing });
const result = r => ({ row: r, state: stateOf(r) });
const scored = (at, points = 60) => ({ points, max: 100, scored: 4, total: 4, at });
const fault = code => Object.assign(new Error(code), { code });

// synk-play처럼 열쇠마다 앞값을 대조하는 가짜 서버. 받는 열쇠와 extraRecords를 끄고 켤 수 있다.
function server({ accepts = true, extra = true, accountId = OWNER } = {}) {
  const s = { records: {}, revision: 0, loads: 0, writes: 0, beforeWrite: null, failLoad: null, gate: null };
  const answer = () => ({ ok: true, scope: 'synk-play', accountId, revision: s.revision, state: { records: {} },
    recordKeys: accepts ? ['synk.campusCafe.v1', FULL_MOCK_KEY] : ['synk.campusCafe.v1'],
    ...(extra ? { extraRecords: Object.hasOwn(s.records, FULL_MOCK_KEY) ? { [FULL_MOCK_KEY]: s.records[FULL_MOCK_KEY] } : {} } : {}) });
  s.port = {
    load: async () => { s.loads += 1; if (s.gate) await s.gate; if (s.failLoad) throw s.failLoad; return answer(); },
    mutate: async body => {
      await s.beforeWrite?.(body);
      assert.equal(body.action, 'progress');
      assert.equal(typeof body.id, 'string');
      for (const c of body.changes) {
        assert.equal(c.key, FULL_MOCK_KEY);
        assert.equal(typeof c.value, 'string');
        if ((s.records[c.key] ?? null) !== c.previous) throw Object.assign(fault('REVISION_CONFLICT'), { status: 409 });
      }
      for (const c of body.changes) s.records[c.key] = c.value;
      s.revision += 1; s.writes += 1;
      return answer();
    },
  };
  s.account = () => readRecord(s.records[FULL_MOCK_KEY] ?? null).value;
  return s;
}
const bridge = (srv, store, extra = {}) => createFullMockSync({ owner: OWNER, prepare: async () => srv.port, storage: store, locks: null, ...extra });

test('끝난 결과를 계정에 합쳐 올리고, 확인되면 이 기기의 올릴 결과를 지운다(재는 값은 회마다 한 번)', async () => {
  const store = new Store(), srv = server(), sealed = [], counted = [];
  const sync = bridge(srv, store, { onSealed: r => sealed.push(r), onCounted: r => counted.push(r) });
  const a = row(RUN_A);
  assert.equal(sync.save(result(a), { finished: true }), true);
  const pending = JSON.parse(store.getItem(resultKey(HEAD, RUN_A)));
  assert.deepEqual([pending.v, pending.account, pending.run, pending.finished], [1, OWNER, RUN_A, true]);
  assert.equal(sync.status().pending, 1);
  const st = await sync.upload();
  assert.deepEqual([st.phase, st.pending, st.accepts], ['synced', 0, true]);
  assert.deepEqual(srv.account().rows, [a]);
  assert.equal(srv.account().last.row.run, RUN_A);
  assert.deepEqual(sealed, [RUN_A]);
  assert.deepEqual(counted, [RUN_A]);
  // 확인된 뒤 다시 매긴 점수도 곧바로 올라가고, 재는 값은 다시 세지 않는다.
  const a2 = row(RUN_A, { writing: scored(50) });
  assert.equal(sync.save(result(a2), { finished: true }), true);
  await sync.upload();
  assert.deepEqual(srv.account().rows, [a2]);
  assert.deepEqual(counted, [RUN_A]);
  assert.deepEqual(sealed, [RUN_A, RUN_A]);
  // 바뀐 것이 없으면 쓰지 않는다.
  const writes = srv.writes;
  sync.save(result(a2));
  await sync.upload();
  assert.equal(srv.writes, writes);
  assert.equal(sync.status().pending, 0);
});

test('결과 보기에서 매긴 점수(끝낸 기기가 아닌 결과)는 재는 값에 들지 않는다', async () => {
  const store = new Store(), srv = server(), counted = [];
  const sync = bridge(srv, store, { onCounted: r => counted.push(r) });
  sync.save(result(row(RUN_A, { writing: scored(70) })));
  await sync.upload();
  assert.deepEqual(counted, []);
  assert.equal(srv.account().rows.length, 1);
});

test('받는 열쇠에 이 칸이 없거나 extraRecords가 없는 서버에는 쓰지 않고 이 기기에 둔다', async () => {
  for (const srv of [server({ accepts: false }), server({ extra: false })]) {
    const store = new Store(), sync = bridge(srv, store);
    sync.save(result(row(RUN_A)), { finished: true });
    const st = await sync.upload();
    assert.deepEqual([st.phase, st.accepts, st.pending, srv.writes], ['unsupported', false, 1, 0]);
  }
});

test('계정 값의 판이 크거나 읽을 수 없으면 빈 값으로 치지 않고 쓰지 않는다', async () => {
  for (const [text, reason] of [[JSON.stringify({ v: 2, rows: [] }), 'newer'], ['{', 'broken']]) {
    const store = new Store(), srv = server(), sync = bridge(srv, store);
    srv.records[FULL_MOCK_KEY] = text;
    sync.save(result(row(RUN_A)), { finished: true });
    const st = await sync.upload();
    assert.deepEqual([st.phase, st.reason, st.pending, srv.writes, srv.records[FULL_MOCK_KEY]], ['unreadable', reason, 1, 0, text]);
  }
});

test('다른 기기가 먼저 쓰면 계정 값을 다시 읽어 합치고 두 결과를 모두 남긴다', async () => {
  const store = new Store(), srv = server(), sync = bridge(srv, store);
  const b = row(RUN_B, { endedAt: 900 });
  let raced = false;
  srv.beforeWrite = () => { if (raced) return; raced = true; srv.records[FULL_MOCK_KEY] = recordText(recordOfResult(result(b))); };
  const a = row(RUN_A);
  sync.save(result(a), { finished: true });
  const st = await sync.upload();
  assert.equal(st.phase, 'synced');
  assert.deepEqual(srv.account().rows.map(x => x.run), [RUN_A, RUN_B]);
  assert.equal(srv.loads, 2);
});

test('끝없이 엇갈리면 이번 차례를 넘기고 결과를 이 기기에 둔다', async () => {
  const store = new Store(), srv = server(), sync = bridge(srv, store);
  let n = 0;
  srv.beforeWrite = () => { n += 1; srv.records[FULL_MOCK_KEY] = recordText(recordOfResult(result(row(RUN_B, { endedAt: 900 + n })))); };
  sync.save(result(row(RUN_A)), { finished: true });
  const st = await sync.upload();
  assert.deepEqual([st.phase, st.reason, st.pending], ['waiting', 'REVISION_CONFLICT', 1]);
  assert.equal(srv.loads, 4);
});

test('올리는 사이 다시 매긴 점수는 지우지 않고 한 차례 더 올린다', async () => {
  const store = new Store(), srv = server(), sealed = [];
  const sync = bridge(srv, store, { onSealed: r => sealed.push(r) });
  const a2 = row(RUN_A, { writing: scored(80, 75) });
  let once = false;
  srv.beforeWrite = () => { if (once) return; once = true; sync.save(result(a2)); void sync.upload(); };
  sync.save(result(row(RUN_A)), { finished: true });
  const st = await sync.upload();
  assert.deepEqual([st.phase, st.pending], ['synced', 0]);
  assert.deepEqual(srv.account().rows, [a2]);
  assert.deepEqual(srv.account().last.row, a2);
  assert.deepEqual(sealed, [RUN_A]);
  assert.equal(JSON.parse(JSON.stringify(srv.writes)), 2);
});

test('다른 계정의 올릴 결과는 올리지 않는다(열쇠 머리와 값 안의 계정을 함께 본다)', async () => {
  const store = new Store(), srv = server(), sync = bridge(srv, store);
  const other = keyHead('acct-2');
  store.setItem(resultKey(other, RUN_A), JSON.stringify({ v: 1, account: 'acct-2', run: RUN_A, finished: true, ...result(row(RUN_A)) }));
  store.setItem(resultKey(HEAD, RUN_B), JSON.stringify({ v: 1, account: 'acct-2', run: RUN_B, finished: true, ...result(row(RUN_B)) }));
  store.setItem(resultKey(HEAD, RUN_C), 'not json');
  assert.deepEqual(listPending({ owner: OWNER, storage: store }), []);
  const st = await sync.upload();
  assert.deepEqual([st.phase, srv.writes], ['synced', 0]);
  assert.equal(store.length, 3);
});

test('다른 계정의 응답은 받지 않고, 로그인이 끝나면 다리를 멈추고, 연결이 끊기면 기다린다', async () => {
  const store = new Store();
  const held = bridge(server({ accountId: 'acct-2' }), store);
  held.save(result(row(RUN_A)), { finished: true });
  assert.deepEqual([(await held.upload()).phase, held.status().reason], ['held', 'PLAY_ACCOUNT_MISMATCH']);

  const srv = server(), stopped = bridge(srv, store);
  srv.failLoad = fault('AUTH_REQUIRED');
  assert.equal((await stopped.upload()).phase, 'stopped');
  assert.equal(stopped.save(result(row(RUN_B))), false);
  assert.equal(listPending({ owner: OWNER, storage: store }).length, 1);

  let changed = false;
  const guarded = bridge(server(), store, { guard: () => { if (changed) throw fault('ACCOUNT_CHANGED'); } });
  changed = true;
  assert.equal((await guarded.upload()).phase, 'stopped');

  const offline = server(), waiting = bridge(offline, store);
  offline.failLoad = new Error('fetch failed');
  const st = await waiting.upload();
  assert.deepEqual([st.phase, st.reason, st.pending], ['waiting', 'NETWORK_UNAVAILABLE', 1]);
});

test('같은 계정의 잠금이 오래 막히면 이번 차례를 넘긴다', async () => {
  const store = new Store(), never = { request: (name, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))) };
  const sync = bridge(server(), store, { locks: never, lockMs: 20 });
  sync.save(result(row(RUN_A)), { finished: true });
  const st = await sync.upload();
  assert.deepEqual([st.phase, st.reason], ['waiting', 'FULL_MOCK_LOCK_BUSY']);
});

test('올리는 동안 여러 번 불러도 한 차례만 더 돈다', async () => {
  const store = new Store(), srv = server(), sync = bridge(srv, store);
  let open;
  srv.gate = new Promise(resolve => { open = resolve; });
  const first = sync.upload();
  await tick();
  const more = [sync.upload(), sync.upload(), sync.upload()];
  assert.ok(more.every(p => p === first));
  srv.gate = null; open();
  await first;
  assert.equal(srv.loads, 2);
});

test('줄과 상태의 회가 다르면 적지 않고, 다시 매겨 바꿔 적어도 끝낸 기기의 표시는 남는다', () => {
  const store = new Store(), sync = bridge(server(), store);
  assert.equal(sync.save({ row: row(RUN_A), state: stateOf(row(RUN_B)) }), false);
  assert.equal(sync.save({ row: { ...row(RUN_A), extra: 1 }, state: stateOf(row(RUN_A)) }), false);
  assert.equal(sync.save(result(row(RUN_A)), { finished: true }), true);
  assert.equal(sync.save(result(row(RUN_A, { writing: scored(9) }))), true);
  assert.equal(JSON.parse(store.getItem(resultKey(HEAD, RUN_A))).finished, true);
  assert.equal(sync.pendingFor(RUN_A), true);
  assert.equal(sync.pendingFor(RUN_B), false);
});

test('「내 4급」은 이 계정의 기기 사본만 읽기 전용으로 읽는다', () => {
  const store = new Store();
  const copy = { v: 1, run: RUN_A, exam: 'topik-ii', stage: 'reading', formHash: 'f1', order: ['listening', 'writing', 'reading'],
    sections: { listening: { closed: true, remainingMs: 0 }, writing: { closed: true }, reading: { closed: false, remainingMs: 1_800_000 } } };
  store.setItem(runKey(HEAD), JSON.stringify(copy));
  const before = [...store.map.entries()];
  assert.deepEqual(fullMockDevice({ owner: OWNER, storage: store }), { run: RUN_A, v: 1, stage: 'reading', formHash: 'f1', order: copy.order, closed: ['listening', 'writing'], remainingMs: 1_800_000, row: null });
  assert.equal(fullMockDevice({ owner: 'acct-2', storage: store }), null);
  assert.deepEqual([...store.map.entries()], before);
});

// ── 시트 ──
class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase(); this.children = []; this.parent = null; this.listeners = new Map(); this.attrs = {};
    this.className = ''; this.textContent = ''; this.hidden = false; this.open = false; this.posted = [];
    const set = new Set();
    this.classList = { add: c => set.add(c), remove: c => set.delete(c), contains: c => set.has(c), toggle: (c, on) => (on ?? !set.has(c) ? set.add(c) : set.delete(c)) };
    if (tag === 'iframe') this.contentWindow = { postMessage: (msg, origin) => this.posted.push({ msg, origin }) };
  }
  append(...nodes) { for (const n of nodes) { if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1); n.parent = this; this.children.push(n); } }
  replaceChildren(...nodes) { for (const c of this.children) c.parent = null; this.children = []; this.append(...nodes); }
  remove() { if (this.parent) { this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; } this.detach(); }
  detach() { if (this.tagName === 'IFRAME') this.contentWindow = null; for (const c of this.children) c.detach(); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener(t, fn) { if (!this.listeners.has(t)) this.listeners.set(t, new Set()); this.listeners.get(t).add(fn); }
  removeEventListener(t, fn) { this.listeners.get(t)?.delete(fn); }
  dispatch(t) { const ev = { type: t, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } }; for (const fn of [...(this.listeners.get(t) || [])]) fn(ev); return ev; }
  click() { return this.dispatch('click'); }
  focus() {}
  querySelector(sel) { const tags = sel.split(',').map(s => s.trim().toUpperCase()); return this.find(c => tags.includes(c.tagName)); }
  find(test) { for (const c of this.children) { if (test(c)) return c; const f = c.find(test); if (f) return f; } return null; }
  byClass(cls) { return this.find(c => c.className.split(' ').includes(cls)); }
  get text() { return [this.textContent, ...this.children.map(c => c.text)].filter(Boolean).join(' '); }
  showModal() { this.open = true; }
  close() { if (this.open) { this.open = false; this.dispatch('close'); } }
}
function rig({ from = 'mock', canNew = true, srv = server(), store = new Store(), ...opts } = {}) {
  const doc = { createElement: tag => new El(tag), body: new El('body') };
  const listeners = new Set();
  const win = { location: { origin: ORIGIN }, addEventListener: (t, fn) => { if (t === 'message') listeners.add(fn); }, removeEventListener: (t, fn) => listeners.delete(fn) };
  const toasts = [], closed = [], next = [], sent = [];
  const sync = createFullMockSync({ owner: OWNER, prepare: async () => srv.port, storage: store, locks: null });
  const sheet = openFullMockSheet({ from, owner: OWNER, sync, storage: store, doc, win, lang: () => 'ko', canNew: () => canNew,
    onNext: a => next.push(a), onClosed: () => closed.push(next.length), send: a => sent.push(a), toast: t => toasts.push(t),
    helloMs: 80, readyMs: 120, saveMs: 40, lateMs: 400, accountMs: 60, openNo: 7, ...opts });
  const dialog = doc.body.children[0], frame = dialog.find(c => c.tagName === 'IFRAME'), child = frame.contentWindow;
  const say = (type, body = {}, { open = 7, source = child, origin = ORIGIN } = {}) => { for (const fn of [...listeners]) fn({ source, origin, data: envelope(open, type, body) }); };
  const posted = () => frame.posted.map(p => p.msg);
  const last = type => posted().filter(m => m.type === type).at(-1);
  const note = () => dialog.byClass('fm-note');
  const line = () => dialog.byClass('fm-line-text').textContent;
  const ready = async (copy = null, formHash = 'f1') => { say('hello', {}, { open: 0 }); say('ready', { paper: { exam: 'topik-ii', formHash }, copy }); await tick(5); };
  return { doc, dialog, frame, sync, sheet, say, posted, last, note, line, ready, toasts, closed, next, sent, srv, store, listeners };
}
const copyOf = (run, { stage = 'listening', formHash = 'f1' } = {}) => ({ v: 1, run, exam: 'topik-ii', stage, formHash, order: ['listening', 'writing', 'reading'],
  sections: { listening: { closed: false, remainingMs: 3_600_000 }, writing: { closed: false, remainingMs: 3_000_000 }, reading: { closed: false, remainingMs: 4_200_000 } } });
const T = key => fullMockText(key, 'ko');
const readRunCopyRun = store => { try { return JSON.parse(store.getItem(runKey(HEAD))).run; } catch { return null; } };

test('시트: 인사에 열쇠 머리와 열림 번호를 주고, 기기 사본이 없으면 8주 구간에서 새 회를 연다', async () => {
  const r = rig();
  assert.equal(r.dialog.open, true);
  assert.equal(r.frame.src, '/korean/topik-mock/embed.html?embed=level');
  r.say('hello', {}, { open: 0 });
  const init = r.last('init');
  assert.deepEqual([init.head, init.lang, init.open, init.p], [HEAD, 'ko', 7, 1]);
  assert.ok(r.frame.posted.every(p => p.origin === ORIGIN));
  r.say('ready', { paper: { exam: 'topik-ii', formHash: 'f1' }, copy: null });
  await tick(5);
  const start = r.last('start');
  assert.equal(start.how, 'new');
  assert.ok(isRun(start.run));
  assert.deepEqual([start.canNew, start.hasRun, start.prev], [true, false, null]);
  assert.equal(r.sheet.stage, 'running');
  assert.equal(r.line(), T('device'));
  r.say('started', { run: start.run });
  assert.deepEqual(r.sent, ['world_keep4_full_mock_start']);
});

test('시트: 다른 창, 다른 출처, 지난 열림 번호의 말은 버린다', async () => {
  const r = rig();
  r.say('hello', {}, { open: 0, source: {} });
  r.say('hello', {}, { open: 0, origin: 'https://evil.example' });
  r.say('hello', {}, { open: 3 });
  assert.equal(r.last('init'), undefined);
  r.say('hello', {}, { open: 0 });
  r.say('ready', { paper: { exam: 'topik-ii', formHash: 'f1' }, copy: null }, { open: 6 });
  await tick(5);
  assert.equal(r.last('start'), undefined);
  r.sheet.accountChanged();
});

test('시트: 푸는 회는 계정 응답을 기다리지 않고 잇는다', async () => {
  const store = new Store(), srv = server();
  srv.gate = new Promise(() => {});
  store.setItem(runKey(HEAD), JSON.stringify(copyOf(RUN_A)));
  const r = rig({ store, srv, canNew: false });
  await r.ready();
  const start = r.last('start');
  assert.deepEqual([start.how, start.run, start.hasRun], ['copy', RUN_A, false]);
  r.sheet.accountChanged();
});

test('시트: 시험지가 고쳐졌으면 8주 밖에서는 풀던 회 지우기를 보이고 누를 때만 지운다', async () => {
  const store = new Store();
  store.setItem(runKey(HEAD), JSON.stringify(copyOf(RUN_A, { formHash: 'old' })));
  const r = rig({ store, canNew: false });
  await r.ready();
  assert.equal(r.last('start'), undefined);
  assert.equal(r.note().hidden, false);
  assert.match(r.note().text, new RegExp(T('mismatch')));
  assert.equal(r.last('discard'), undefined);
  r.note().querySelector('button').click();
  assert.ok(r.last('discard'));
  assert.match(r.note().text, new RegExp(T('discarded')));
  r.sheet.close();
  assert.equal(r.dialog.open, false);
});

test('시트: 시험지가 고쳐졌으면 8주 구간에서는 새 회를 권하고 고를 때만 새 회로 덮는다', async () => {
  const store = new Store();
  store.setItem(runKey(HEAD), JSON.stringify(copyOf(RUN_A, { formHash: 'old' })));
  const r = rig({ store });
  await r.ready();
  assert.equal(r.last('start'), undefined);
  r.note().querySelector('button').click();
  const start = r.last('start');
  assert.equal(start.how, 'new');
  assert.notEqual(start.run, RUN_A);
  r.sheet.accountChanged();
});

test('시트: 끝난 회는 올릴 결과로 먼저 적고 계정에 확인되면 틀에 sealed를 보낸다', async () => {
  const r = rig();
  await r.ready();
  const run = r.last('start').run, done = row(run, { endedAt: 5000 });
  r.say('done', { run, ...result(done) });
  await tick(5);
  assert.deepEqual(r.srv.account().rows, [done]);
  assert.equal(r.last('sealed').run, run);
  assert.equal(r.line(), T('synced'));
  assert.equal(r.sync.status().pending, 0);
  // 확인된 회는 save 없이 바로 닫는다.
  const before = r.posted().length;
  r.sheet.close();
  assert.deepEqual(r.posted().slice(before).map(m => m.type), ['stop']);
  assert.deepEqual(r.closed, [0]);
});

test('시트: 결과를 못 올리면 못 올렸다는 말과 다시 올리기를 보인다', async () => {
  const srv = server();
  const r = rig({ srv });
  await r.ready();
  const run = r.last('start').run;
  srv.failLoad = new Error('fetch failed');
  r.say('done', { run, ...result(row(run)) });
  await tick(5);
  assert.equal(r.line(), T('notUploaded'));
  const retry = r.dialog.byClass('fm-retry');
  assert.equal(retry.hidden, false);
  srv.failLoad = null;
  retry.click();
  await tick(5);
  assert.equal(r.line(), T('synced'));
  assert.equal(retry.hidden, true);
  r.sheet.close();
});

test('시트: 지난 결과 줄로 열면 기기 사본과 상관없이 계정 last를 결과 보기로 연다', async () => {
  const store = new Store(), srv = server();
  const older = row(RUN_B, { endedAt: 900 }), latest = row(RUN_A, { endedAt: 2000 });
  srv.records[FULL_MOCK_KEY] = recordText(mergeRecords(recordOfResult(result(older)), recordOfResult(result(latest))));
  store.setItem(runKey(HEAD), JSON.stringify(copyOf(RUN_C)));
  const r = rig({ from: 'result', store, srv, canNew: false });
  await r.ready();
  const start = r.last('start');
  assert.equal(start.how, 'view');
  assert.deepEqual(start.view.row, latest);
  assert.deepEqual(start.prev, older);
  assert.equal(start.hasRun, true);
  assert.equal(r.line(), T('view'));
  // 결과 보기의 다시 매기기는 그 회의 올릴 결과로 올라가고, 결과 보기는 save 없이 닫는다.
  const rescored = row(RUN_A, { endedAt: 2000, writing: scored(99) });
  r.say('scored', { run: RUN_A, ...result(rescored) });
  await tick(5);
  assert.deepEqual(r.srv.account().last.row, rescored);
  const before = r.posted().length;
  r.sheet.close();
  assert.deepEqual(r.posted().slice(before).map(m => m.type), ['stop']);
  assert.equal(store.getItem(runKey(HEAD)) !== null, true);
});

test('시트: 결과 단계 사본이 계정에 이미 있으면 sealed로 지우게 하고 새 회를, 없으면 결과를 다시 보인다', async () => {
  const done = row(RUN_A, { endedAt: 3000 }), copy = { ...copyOf(RUN_A, { stage: 'result' }), ...stateOf(done) };
  const store1 = new Store(), srv1 = server();
  srv1.records[FULL_MOCK_KEY] = recordText(recordOfResult({ row: done, state: copy }));
  store1.setItem(runKey(HEAD), JSON.stringify(copy));
  const r1 = rig({ store: store1, srv: srv1 });
  await r1.ready();
  assert.equal(r1.last('sealed').run, RUN_A);
  assert.equal(r1.last('start').how, 'new');
  r1.sheet.accountChanged();

  const store2 = new Store(), srv2 = server();
  store2.setItem(runKey(HEAD), JSON.stringify(copy));
  const r2 = rig({ store: store2, srv: srv2, canNew: false });
  await r2.ready();
  assert.deepEqual([r2.last('start').how, r2.last('start').run], ['copy', RUN_A]);
  assert.equal(r2.last('sealed')?.run, RUN_A);
  assert.deepEqual(srv2.account().rows, [done]);
  r2.sheet.close();
});

test('시트: 푸는 중 닫기는 save를 보내 saved를 받은 뒤 떼고, 2초를 넘기면 한 번 더 눌러야 닫는다', async () => {
  const r = rig();
  await r.ready();
  r.sheet.close();
  assert.equal(r.last('save').type, 'save');
  assert.equal(r.dialog.open, true);
  r.say('saved', { ok: true });
  assert.equal(r.dialog.open, false);
  assert.deepEqual(r.toasts, [T('closedSaved')]);
  assert.equal(r.posted().at(-1).type, 'stop');
  assert.equal(await r.sheet.done, 'close');

  const q = rig();
  await q.ready();
  q.sheet.close();
  await tick(60);
  assert.equal(q.line(), T('closeLate'));
  assert.equal(q.dialog.open, true);
  q.sheet.close();
  assert.equal(q.dialog.open, false);
  assert.deepEqual(q.toasts, []);
});

test('시트: 「한 번 더 누르면 닫아요」는 잠깐만 두고, 그 뒤의 닫기는 다시 저장부터 하며 늦게 온 saved로 닫지 않는다', async () => {
  const r = rig({ lateMs: 80 });
  await r.ready();
  r.sheet.close();
  r.say('saved', { ok: false });
  assert.equal(r.line(), T('closeLate'));
  await tick(130);
  assert.equal(r.line(), T('device'), '그대로 이어 풀면 머리 줄을 되돌린다');
  r.say('saved', { ok: true });
  assert.equal(r.dialog.open, true, '닫기를 거둔 뒤에 온 saved는 시트를 닫지 않는다');
  const saves = () => r.posted().filter(m => m.type === 'save').length, before = saves();
  r.sheet.close();
  assert.equal(saves(), before + 1, '다음 닫기는 다시 저장부터 한다');
  assert.equal(r.dialog.open, true);
  r.say('saved', { ok: true });
  assert.equal(r.dialog.open, false);
  assert.equal(await r.sheet.done, 'close');
});

test('시트: 이어 풀던 회를 틀이 잇지 못하면 그 회를 놓고, 새 회를 열 수 있는지는 계정 값을 읽은 뒤에 고르게 한다', async () => {
  const store = new Store(), srv = server();
  let release = () => {};
  srv.gate = new Promise(resolve => { release = resolve; });
  store.setItem(runKey(HEAD), JSON.stringify(copyOf(RUN_A)));
  const r = rig({ store, srv, accountMs: 400 });
  await r.ready();
  assert.equal(r.last('start').how, 'copy');
  r.say('mismatch', { run: RUN_A });
  assert.equal(r.note().hidden, false);
  assert.equal(r.note().querySelector('button'), null, '받는 서버인지 모르는 동안에는 「풀던 회 지우기」만 내지 않는다');
  assert.equal(r.line(), '', '놓은 회의 저장 말을 그리지 않는다');
  release();
  await tick(20);
  const button = r.note().querySelector('button');
  assert.equal(button.textContent, T('startNew'));
  button.click();
  const start = r.last('start');
  assert.deepEqual([start.how, start.replace], ['new', RUN_A]);
  r.sheet.accountChanged();
});

test('시트: 결과의 다음 단추는 앱이 지금 열 수 있는 영역만 열고, 그 영역을 start에 실어 보낸다', async () => {
  const r = rig({ areas: () => ['listening', 'reading'] });
  await r.ready();
  assert.deepEqual(r.last('start').areas, ['listening', 'reading']);
  r.say('next', { section: 'writing' });
  assert.equal(r.dialog.open, true, '열 수 없는 영역으로는 닫지 않는다');
  r.say('next', { section: 'reading' });
  assert.equal(r.dialog.open, false);
  assert.deepEqual(r.next, ['reading']);
  const all = rig({ areas: () => undefined });
  await all.ready();
  assert.deepEqual(all.last('start').areas, ['listening', 'reading', 'writing'], '학교가 알려 주지 않으면 셋 다');
  all.sheet.accountChanged();
});

test('시트: Esc로는 닫지 않고, 브라우저가 억지로 닫으면 저장을 보낸 뒤 뗀다', async () => {
  const r = rig();
  await r.ready();
  const ev = r.dialog.dispatch('cancel');
  assert.equal(ev.defaultPrevented, true);
  r.dialog.close();
  assert.equal(r.last('save').type, 'save');
  r.say('saved', { ok: true });
  assert.deepEqual(r.toasts, [T('closedSaved')]);
  assert.equal(await r.sheet.done, 'close');
});

test('시트: 시작 전 닫기는 바로, 계정이 바뀌면 창을 바로 감추고 save를 보낸 뒤 틀의 saved나 2초 뒤에 stop을 보내고 뗀다', async () => {
  const r = rig();
  r.sheet.close();
  assert.deepEqual(r.posted().map(m => m.type), ['stop']);
  assert.equal(await r.sheet.done, 'close');

  const q = rig();
  await q.ready();
  q.sheet.accountChanged();
  assert.equal(q.posted().at(-1).type, 'save');
  assert.equal(q.dialog.open, false, '창은 바로 감춘다');
  assert.equal(q.listeners.size, 1, '틀이 적을 틈 동안은 아직 떼지 않는다');
  const run = q.last('start').run;
  q.say('done', { run, ...result(row(run)) });
  await tick(5);
  assert.equal(q.sync.status().pending, 0, '그사이 틀의 다른 말은 받지 않는다');
  q.say('saved', { ok: true });
  assert.equal(await q.sheet.done, 'account');
  assert.deepEqual(q.posted().slice(-2).map(m => m.type), ['save', 'stop']);
  assert.deepEqual(q.toasts, [], '새 계정에는 저장 알림을 띄우지 않는다');
  assert.equal(q.listeners.size, 0);

  // 틀이 답하지 않아도 2초(시험에서는 saveMs) 뒤에 stop을 보내고 뗀다
  const z = rig();
  await z.ready();
  z.sheet.accountChanged();
  z.sheet.accountChanged();
  assert.equal(await z.sheet.done, 'account');
  assert.deepEqual(z.posted().filter(m => m.type === 'save' || m.type === 'stop').map(m => m.type), ['save', 'stop']);
  assert.equal(z.listeners.size, 0);
});

test('시트: 결과에 들어선 회는 계정에 아직 못 올렸어도 save 없이 바로 닫고 저장 알림을 띄우지 않는다', async () => {
  const srv = server();
  const r = rig({ srv });
  await r.ready();
  const run = r.last('start').run;
  srv.failLoad = new Error('fetch failed');
  r.say('done', { run, ...result(row(run)) });
  await tick(5);
  assert.equal(r.line(), T('notUploaded'));
  const before = r.posted().length;
  r.sheet.close();
  assert.deepEqual(r.posted().slice(before).map(m => m.type), ['stop']);
  assert.equal(r.dialog.open, false);
  assert.deepEqual(r.toasts, []);
  assert.equal(await r.sheet.done, 'close');
});

test('시트: 결과 보기의 「이어 풀기」는 지금 시험지와 지문이 같은 푸는 회가 있을 때만 그린다', async () => {
  const store = new Store(), srv = server();
  srv.records[FULL_MOCK_KEY] = recordText(recordOfResult(result(row(RUN_A, { endedAt: 2000 }))));
  store.setItem(runKey(HEAD), JSON.stringify(copyOf(RUN_C, { formHash: 'old' })));
  const r = rig({ from: 'result', store, srv, canNew: false });
  await r.ready();
  const start = r.last('start');
  assert.deepEqual([start.how, start.hasRun], ['view', false]);
  // 그래도 이어 풀기 말이 오면(옛 틀) 이을 회가 없으니 아무것도 보내지 않는다
  const before = r.posted().length;
  r.say('resume');
  await tick(5);
  assert.equal(r.posted().length, before);
  r.sheet.close();
});

test('시트: 시험이 열리지 않은 안내 화면에서는 머리 줄에 저장을 말하지 않는다', async () => {
  const r = rig();
  assert.equal(r.line(), '');
  r.say('hello', {}, { open: 0 });
  r.say('storageFailed', { run: null });
  await tick(5);
  assert.match(r.note().text, new RegExp(T('storageFailed')));
  assert.equal(r.line(), '');
  r.sheet.close();
  // 새 회를 연 뒤 틀이 저장하지 못했다고 하면 머리 줄의 「이 기기에 저장」도 지운다
  const q = rig();
  await q.ready();
  assert.equal(q.line(), T('device'));
  q.say('storageFailed', { run: q.last('start').run });
  await tick(5);
  assert.equal(q.line(), '');
  q.sheet.close();
});

test('시트: 안내를 띄운 뒤 다른 창이 사본을 다른 회로 바꾸면 지우지도 새 회를 열지도 않고 지금 사본으로 다시 정한다', async () => {
  for (const canNew of [true, false]) {
    const store = new Store();
    store.setItem(runKey(HEAD), JSON.stringify(copyOf(RUN_A, { formHash: 'old' })));
    const r = rig({ store, canNew });
    await r.ready();
    assert.match(r.note().text, new RegExp(T('mismatch')));
    store.setItem(runKey(HEAD), JSON.stringify(copyOf(RUN_C)));
    const before = r.posted().length;
    r.note().querySelector('button').click();
    await tick(5);
    const sent = r.posted().slice(before);
    assert.ok(!sent.some(m => m.type === 'discard' || (m.type === 'start' && m.how === 'new')), JSON.stringify(sent));
    assert.deepEqual([r.last('start').how, r.last('start').run], ['copy', RUN_C], `canNew ${canNew}`);
    r.sheet.accountChanged();
  }
  // 바뀌지 않았으면 새 회는 그 사본 회를 replace로 싣고, 틀이 그사이 바뀐 것을 보고 changed를 보내면 다시 정한다
  const store = new Store();
  store.setItem(runKey(HEAD), JSON.stringify(copyOf(RUN_A, { formHash: 'old' })));
  const r = rig({ store });
  await r.ready();
  r.note().querySelector('button').click();
  assert.deepEqual([r.last('start').how, r.last('start').replace], ['new', RUN_A]);
  store.setItem(runKey(HEAD), JSON.stringify(copyOf(RUN_C)));
  r.say('changed', { run: RUN_C });
  await tick(5);
  assert.deepEqual([r.last('start').how, r.last('start').run], ['copy', RUN_C]);
  r.sheet.accountChanged();
  // 지우기 쪽은 discard에 그 회를 싣는다
  const s2 = new Store();
  s2.setItem(runKey(HEAD), JSON.stringify(copyOf(RUN_A, { formHash: 'old' })));
  const d = rig({ store: s2, canNew: false });
  await d.ready();
  d.note().querySelector('button').click();
  assert.equal(d.last('discard').run, RUN_A);
  d.sheet.close();
});

class FullStore extends Store {
  setItem(k, v) { if (k.includes(':result:')) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); super.setItem(k, v); }
}

test('시트: 결과 단계 사본의 결과를 올릴 결과로 남기지 못하면(저장 공간이 없다) 새 회로 그 사본을 덮지 않는다', async () => {
  const store = new FullStore(), done = row(RUN_A, { endedAt: 3000 });
  store.setItem(runKey(HEAD), JSON.stringify({ ...copyOf(RUN_A, { stage: 'result' }), ...stateOf(done) }));
  const r = rig({ store });
  await r.ready();
  await tick(20);
  assert.deepEqual([r.last('start').how, r.last('start').run], ['copy', RUN_A]);
  const before = r.posted().length;
  r.say('restart', { from: 'result' });
  await tick(5);
  assert.ok(!r.posted().slice(before).some(m => m.type === 'start'), '새 회를 열지 않는다');
  assert.match(r.note().text, new RegExp(T('storageFailed')));
  assert.equal(readRunCopyRun(store), RUN_A, '사본은 그대로다');
  r.sheet.close();
});

test('시트: 틀이 보낸 결과를 올릴 결과로 적지 못하면 머리 줄이 계정에 남겼다고 하지 않고 저장 공간이 없다고 알린다', async () => {
  const r = rig({ store: new FullStore() });
  await r.ready();
  const run = r.last('start').run;
  r.say('done', { run, ...result(row(run)) });
  await tick(5);
  assert.equal(r.line(), T('saveFailed'));
  assert.equal(r.dialog.byClass('fm-retry').hidden, true);
  r.sheet.close();
});

test('시트: 지난 결과는 계정에 아직 못 올린 다시 매긴 점수 위에서 연다(다음 매기기가 앞의 점수를 덮지 않게)', async () => {
  const done = row(RUN_A, { endedAt: 2000 }), rescored = row(RUN_A, { endedAt: 2000, writing: scored(50, 40) });
  for (const offline of [false, true]) {
    const store = new Store(), srv = server();
    srv.records[FULL_MOCK_KEY] = recordText(recordOfResult(result(done)));
    store.setItem(resultKey(HEAD, RUN_A), JSON.stringify({ v: 1, account: OWNER, run: RUN_A, finished: false, row: rescored, state: stateOf(rescored) }));
    if (offline) srv.failLoad = new Error('fetch failed');
    const r = rig({ from: 'result', store, srv, canNew: false });
    await r.ready();
    await tick(80);
    assert.deepEqual(r.last('start').view.row, rescored, `offline ${offline}`);
    r.sheet.close();
  }
});

test('저장소를 막은 브라우저: localStorage를 읽기만 해도 던져도 올릴 결과 목록과 기기 사본은 빈 값이다', () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Object.assign(new Error('blocked'), { name: 'SecurityError' }); } });
  try {
    assert.deepEqual(listPending({ owner: OWNER }), []);
    assert.equal(fullMockDevice({ owner: OWNER }), null);
  } finally {
    if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete globalThis.localStorage;
  }
});

test('시트: 8초 안에 인사가 없으면 틀을 떼고 웹 모의시험 줄을 낸다', async () => {
  const r = rig();
  await tick(100);
  assert.equal(r.dialog.find(c => c.tagName === 'IFRAME'), null);
  assert.match(r.note().text, new RegExp(T('noFrame')));
  assert.equal(r.note().querySelector('a').href, 'https://synk.im/korean/topik-mock/');
  r.sheet.close();
});

test('시트: 시험지를 못 받으면 다시 받기와 웹 줄을 내고, 저장할 수 없는 기기에는 새 회를 열지 않는다', async () => {
  const r = rig();
  r.say('hello', {}, { open: 0 });
  r.say('paperFailed');
  assert.match(r.note().text, new RegExp(T('paperFailed')));
  r.note().querySelector('button').click();
  assert.ok(r.last('retryPaper'));
  r.say('ready', { paper: { exam: 'topik-ii', formHash: 'f1' }, copy: null });
  await tick(5);
  assert.equal(r.last('start').how, 'new');
  r.say('storageFailed');
  assert.match(r.note().text, new RegExp(T('storageFailed')));
  assert.equal(r.note().querySelector('a').href, 'https://synk.im/korean/topik-mock/');
  const before = r.posted().length;
  r.sheet.close();
  assert.deepEqual(r.posted().slice(before).map(m => m.type), ['stop']);
});

test('시트: 결과의 다음 단추는 닫은 뒤 학교 화면에 그 영역을 연다', async () => {
  const r = rig();
  await r.ready();
  r.say('next', { section: 'reading' });
  assert.equal(r.dialog.open, false);
  assert.deepEqual(r.closed, [0]);
  assert.deepEqual(r.next, ['reading']);
  assert.equal(await r.sheet.done, 'next');
});

test('시트: 처음부터 다시는 새 회로, 결과의 다시 풀기는 그사이 생긴 푸는 회를 잇는다', async () => {
  const store = new Store();
  const r = rig({ store });
  await r.ready();
  const first = r.last('start').run;
  r.say('restart', { from: 'top' });
  const second = r.last('start');
  assert.equal(second.how, 'new');
  assert.notEqual(second.run, first);
  store.setItem(runKey(HEAD), JSON.stringify(copyOf(RUN_C)));
  r.say('restart', { from: 'result' });
  assert.deepEqual([r.last('start').how, r.last('start').run], ['copy', RUN_C]);
  r.say('resume');
  assert.deepEqual([r.last('start').how, r.last('start').run], ['copy', RUN_C]);
  r.sheet.accountChanged();
});

test('시트: 새 회를 열 수 없고 지난 결과도 없으면 웹 모의시험 줄을 낸다', async () => {
  const r = rig({ canNew: false });
  await r.ready();
  assert.equal(r.last('start'), undefined);
  assert.match(r.note().text, new RegExp(T('notAccepted').slice(0, 10)));
  r.sheet.close();
  const s = rig({ srv: server({ accepts: false }) });
  await s.ready();
  assert.equal(s.last('start'), undefined);
  s.sheet.close();
});

test('세 말의 글은 모두 채워져 있다', () => {
  for (const lang of ['ko', 'en', 'mn']) for (const key of ['title', 'back', 'backLabel', 'loading', 'device', 'view', 'synced', 'waiting', 'notUploaded', 'retryUpload', 'unreadable', 'offline',
    'paperFailed', 'retryPaper', 'web', 'noFrame', 'storageFailed', 'unsupported', 'notAccepted', 'noResult', 'mismatch', 'startNew', 'discard', 'discarded', 'closeLate', 'closedSaved', 'saveFailed']) {
    assert.ok(fullMockText(key, lang).length > 1, `${lang}:${key}`);
  }
  assert.equal(emptyRecord().rows.length, 0);
});

// 앱 셸이 시트를 정적으로 부르므로, 공개본이나 리허설 서버에서 시트나 기록 꼴 모듈이 빠지면 앱이 통째로 뜨지 않는다.
test('공개 빌드와 리허설 서버가 시트와 기록 꼴 모듈, 같은 출처 시험장을 싣는다', () => {
  const read = rel => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
  const tool = read('tools/build-world-app-public.mjs'), server = read('experiences/synk-world-app/server.mjs');
  const sheet = read('experiences/synk-world-app/world-full-mock.mjs'), shell = read('experiences/synk-world-app/app-shell.mjs');
  assert.match(shell, /from '\.\/world-full-mock\.mjs'/);
  assert.match(tool, /'world-campus-cafe\.mjs','world-full-mock\.mjs','app-shell\.mjs'/, '공개 빌드가 시트 모듈을 옮긴다');
  assert.ok(tool.includes("copyFile(path.join(root,'experiences/play-common/level-full-mock.mjs'),'play-common/level-full-mock.mjs')"), '기록 꼴을 /world/play-common/에 싣는다');
  const from = "from '../play-common/level-full-mock.mjs'";
  assert.equal(sheet.split(from).length, 2, '공개 빌드가 바꾸는 import는 이 한 줄이다');
  assert.ok(tool.includes(`const from="${from}"`) && tool.includes(`"from './play-common/level-full-mock.mjs'"`));
  assert.ok(server.includes("'/world-full-mock.mjs'") && server.includes("'/play-common/level-full-mock.mjs'"), '리허설 서버도 두 모듈을 낸다');
  assert.ok(server.includes("pathname.startsWith('/korean/topik-mock/')") && server.includes("'../topik-mock/dist'"), '리허설 서버는 같은 출처에서 시험장 빌드를 낸다');
  // 틀은 방문 셈이 없는 앱 안 입구를 연다(공개 사본이 셈을 넣는 index.html이 아니다). 같은 폴더라 시험장의 상대 주소(data/, audio/)가 그대로 맞는다.
  assert.equal(new URL(FULL_MOCK_EXAM_URL, 'https://synk.im/world/').pathname, '/korean/topik-mock/embed.html');
  assert.equal(new URL('data/topik-ii-m01.json', new URL(FULL_MOCK_EXAM_URL, 'https://synk.im/world/')).pathname, '/korean/topik-mock/data/topik-ii-m01.json');
});

