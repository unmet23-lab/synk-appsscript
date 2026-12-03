'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

// Exercise the renderer in plain Node. Each button and listener belongs to its
// mounted document, as it does in the isolated Electron window.
class Element extends EventTarget {
  constructor(tag, doc) {
    super();
    this.tag = tag;
    this.ownerDocument = doc;
    this.attributes = new Map();
    this.children = [];
    this.label = '';
  }
  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); }
  set textContent(value) { this.label = value; this.children = []; }
  get textContent() { return this.label + this.children.map(child => child.textContent).join(' '); }
  append(...nodes) { this.children.push(...nodes); }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { this.label = ''; this.children = nodes; }
  get firstChild() { return this.children[0] ?? null; }
  button(label) {
    if (this.tag === 'button' && this.textContent.includes(label)) return this;
    for (const child of this.children) {
      const found = child.button(label);
      if (found) return found;
    }
    return null;
  }
}

async function mount(api, doc = {}) {
  doc.createElement = tag => new Element(tag, doc);
  const host = doc.createElement('section');
  const {mountBillingAssistant} = await import('../renderer/billing-assistant-view.mjs');
  return {host, view:mountBillingAssistant(host, api)};
}

function pending() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return {promise, resolve};
}

const tick = () => new Promise(resolve => setImmediate(resolve));
const snapshot = service => ({
  ok:true, totals:[], alerts:[],
  subscriptions:service ? [{service,status:'active',currency:'USD',amountMinor:1200,cycle:'monthly'}] : []
});

function roomClock() {
  const doc = new EventTarget();
  const win = doc.defaultView = new EventTarget();
  let now = new Date(2026, 11, 2, 23, 59, 59).getTime();
  win.Date = class extends Date { constructor(value = now) { super(value); } };
  let timer;
  win.setTimeout = (callback, delay) => { timer = {callback, delay}; return timer; };
  win.clearTimeout = id => { if (id === timer) timer = null; };
  return {
    doc, win, timer: () => timer,
    advance: ms => { now += ms; },
    visible(value) { doc.hidden = !value; doc.dispatchEvent(new Event('visibilitychange')); }
  };
}

test('visible change checks skip unchanged DOM and discard late data on hide, import or account switch', async () => {
  const clock = roomClock();
  const requests = [];
  const choice = pending();
  let owner = 'alpha';
  const first = {session:'alpha-cursor',revision:1};
  const second = {...first,revision:2};
  const {host,view} = await mount({
    snapshot:async () => ({...snapshot(owner),cursor:{...first,session:owner+'-cursor'}}),
    checkChanges(cursor) {
      const result = pending();
      requests.push({cursor,result});
      return result.promise;
    },
    importMail:() => choice.promise
  }, clock.doc);
  await view.show(owner);
  assert.equal(clock.timer().delay, 500);
  const details = host.children.at(-1);
  const initialList = details.children.at(-1);
  clock.timer().callback();
  clock.win.dispatchEvent(new Event('focus'));
  assert.equal(requests.length,1);
  requests[0].result.resolve({ok:true,unchanged:true});
  await tick();
  assert.equal(details.children.at(-1),initialList);
  clock.timer().callback();
  clock.visible(false);
  requests[1].result.resolve({...snapshot('hidden-result'),cursor:second});
  await tick();
  assert.equal(clock.timer(),null);
  assert.doesNotMatch(host.textContent,/hidden-result/);
  clock.visible(true);
  assert.deepEqual(requests[2].cursor,first);
  requests[2].result.resolve({...snapshot('new-receipt'),cursor:second});
  await tick();
  assert.match(host.textContent,/new-receipt/);
  clock.timer().callback();
  assert.deepEqual(requests[3].cursor,second);
  host.button('가져오기').dispatchEvent(new Event('click'));
  requests[3].result.resolve({...snapshot('stale'),cursor:first});
  await tick();
  choice.resolve({ok:true,cancelled:true});
  await tick();
  assert.doesNotMatch(host.textContent,/stale/);
  clock.timer().callback();
  owner = 'beta';
  await view.show(owner);
  clock.timer().callback();
  assert.equal(requests.length,6);
  requests[4].result.resolve({...snapshot('old-account'),cursor:first});
  requests[5].result.resolve({ok:false,code:'AUTH_CHANGED'});
  await tick();
  assert.equal(clock.timer(),null);
  assert.doesNotMatch(host.textContent,/old-account|new-receipt|beta/);
  assert.match(host.textContent,/계정 상태가 변경/);
  await view.show(null);
  view.dispose();
});

test('poll errors recover quietly and midnight reads stay bound to the original login', async () => {
  const clock = roomClock();
  const cursor = {session:'original',revision:1};
  let reads = 0, checks = 0;
  const {host,view} = await mount({
    snapshot:async () => { reads++; return {...snapshot('Figma'),cursor}; },
    checkChanges:async value => {
      assert.deepEqual(value,cursor);
      checks++;
      if (checks === 1) throw Error('temporarily busy');
      return checks === 2 ? {ok:true,unchanged:true} : {ok:false,code:'AUTH_CHANGED'};
    }
  }, clock.doc);
  await view.show('owner');
  const status = host.textContent;
  clock.timer().callback();
  await tick();
  assert.match(host.textContent,/다시 확인하고 있습니다/);
  clock.timer().callback();
  await tick();
  assert.equal(host.textContent,status);
  clock.advance(1000);
  clock.timer().callback();
  await tick();
  assert.equal(reads,1);
  assert.equal(checks,3);
  assert.doesNotMatch(host.textContent,/Figma/);
  assert.equal(clock.timer(),null);
  view.dispose();
});

test('a snapshot requested yesterday and returned today labels dates using the displayed day', async () => {
  const clock = roomClock();
  const result = pending();
  const {host, view} = await mount({
    snapshot:() => result.promise, checkChanges:async () => ({ok:true,unchanged:true})
  }, clock.doc);
  const opening = view.show('owner');
  clock.advance(1000);
  clock.timer().callback();
  const data = snapshot('Figma');
  data.subscriptions[0].nextBillingDate = '2026-12-02';
  result.resolve({...data,cursor:{session:'current',revision:1}});
  await opening;
  await tick();
  assert.match(host.textContent,/지난 결제 예정일 2026-12-02/);
  view.dispose();
});

test('the room retries a failed opening read with the original session after the ledger becomes available', async () => {
  const clock = roomClock();
  clock.advance(1000);
  const retryCursor = {session:'opening-session',revision:0};
  let reads = 0;
  const checks = [];
  const {host,view} = await mount({
    snapshot() { reads++; return {ok:false,code:'BILLING_UNAVAILABLE',retryCursor}; },
    checkChanges(cursor) {
      checks.push(cursor);
      return {...snapshot('Figma'),cursor:{...retryCursor,revision:1}};
    }
  },clock.doc);
  await view.show('owner');
  assert.equal(clock.timer().delay,500);
  clock.visible(false);
  assert.equal(clock.timer(),null);
  clock.visible(true);
  await tick();
  assert.equal(reads,1);
  assert.deepEqual(checks,[retryCursor]);
  assert.match(host.textContent,/Figma/);
  view.dispose();
});

test('a duplicate import keeps displayed rows, and an obsolete import session cannot reveal the next account', async () => {
  const clock = roomClock();
  const cursor = {session:'original',revision:1};
  let reads = 0, checks = 0;
  const {host,view} = await mount({
    snapshot:() => ({...snapshot(++reads === 1 ? 'Notion' : 'wrong-owner'),cursor}),
    importMail:async session => {
      assert.equal(session,cursor.session);
      return {ok:true,inserted:0,duplicates:1,ignored:0};
    },
    checkChanges(token) {
      assert.deepEqual(token,cursor);
      return ++checks === 1 ? {ok:true,unchanged:true} : {ok:false,code:'AUTH_CHANGED'};
    }
  },clock.doc);
  await view.show('owner');
  const details = host.children.at(-1);
  const list = details.children.at(-1);
  host.button('가져오기').dispatchEvent(new Event('click'));
  await tick();
  assert.equal(details.children.at(-1),list);
  assert.match(host.textContent,/중복 1건/);
  host.button('가져오기').dispatchEvent(new Event('click'));
  await tick();
  assert.equal(reads,1);
  assert.equal(checks,2);
  assert.equal(clock.timer(),null);
  assert.doesNotMatch(host.textContent,/Notion|wrong-owner/);
  view.dispose();
});

test('manual refresh restores the status after a transient error and stays bound to the displayed login', async () => {
  const clock = roomClock();
  const cursor = {session:'first',revision:3};
  let reads = 0;
  const checks = [];
  const responses = [{ok:false,code:'BILLING_UNAVAILABLE'}, {ok:true,unchanged:true}, {ok:false,code:'AUTH_CHANGED'}];
  const {host,view} = await mount({
    snapshot:() => ({...snapshot(++reads === 1 ? 'Figma' : 'wrong-owner'),cursor}),
    checkChanges(value) { checks.push(value); return responses.shift(); }
  },clock.doc);
  await view.show('first');
  const initial = host.textContent;
  const button = host.button('다시 읽기');
  button.dispatchEvent(new Event('click'));
  await tick();
  assert.match(host.textContent,/다시 시도/);
  button.dispatchEvent(new Event('click'));
  await tick();
  assert.equal(host.textContent,initial);
  button.dispatchEvent(new Event('click'));
  await tick();
  assert.deepEqual(checks,[cursor,cursor,cursor]);
  assert.equal(reads,1);
  assert.equal(clock.timer(),null);
  assert.doesNotMatch(host.textContent,/Figma|wrong-owner/);
  view.dispose();
});

test('after a session expires a manual reread verifies the displayed member and resumes with a fresh cursor', async () => {
  const clock = roomClock();
  const oldCursor = {session:'old',revision:1};
  const freshCursor = {session:'fresh',revision:1};
  let signedIn = 'A';
  let session = oldCursor;
  const owners = [];
  const checks = [];
  const {host,view} = await mount({
    snapshot(owner) {
      owners.push(owner);
      if (owner !== signedIn) return {ok:false,code:'AUTH_CHANGED'};
      return {...snapshot('Figma'),cursor:session};
    },
    checkChanges(cursor) {
      checks.push(cursor);
      return cursor === session ? {ok:true,unchanged:true} : {ok:false,code:'AUTH_CHANGED'};
    }
  },clock.doc);
  await view.show('A');
  signedIn = 'B';
  session = freshCursor;
  await clock.timer().callback();
  const reread = host.button('다시 읽기');
  reread.dispatchEvent(new Event('click'));
  await tick();
  assert.doesNotMatch(host.textContent,/Figma/);
  assert.match(host.textContent,/계정 상태가 변경/);
  signedIn = 'A';
  reread.dispatchEvent(new Event('click'));
  await tick();
  assert.match(host.textContent,/Figma/);
  await clock.timer().callback();
  assert.deepEqual(owners,['A','A','A']);
  assert.deepEqual(checks,[oldCursor,freshCursor]);
  view.dispose();
});

test('disk hints coalesce during a read, keep committed data, and stop while the room is hidden', async () => {
  const clock = roomClock();
  const cursor = {session:'original', revision:1};
  const checks = [], observers = [];
  let stops = 0;
  const {view,host} = await mount({
    snapshot:async () => ({...snapshot('initial'),cursor}),
    checkChanges() { const check = pending(); checks.push(check); return check.promise; },
    onChanged(session, callback) {
      assert.equal(session,cursor.session);
      observers.push(callback);
      return () => { stops++; };
    }
  },clock.doc);
  await view.show('owner');
  observers[0]();
  observers[0]();
  observers[0]();
  assert.equal(checks.length,1);
  checks[0].resolve({ok:true,unchanged:true});
  await tick();
  assert.equal(checks.length,2);
  checks[1].resolve({...snapshot('paid'),cursor:{...cursor,revision:2}});
  await tick();
  assert.match(host.textContent,/paid/);
  assert.equal(checks.length,2);
  clock.visible(false);
  assert.equal(stops,1);
  observers[0]();
  assert.equal(checks.length,2);
  clock.visible(true);
  assert.equal(observers.length,2);
  checks[2].resolve({ok:true,unchanged:true});
  await tick();
  view.dispose();
  assert.equal(stops,2);
});

test('a healthy watch reduces idle checks, preserves midnight and reverts promptly on watch failure', async () => {
  const clock = roomClock();
  const observers = [];
  const cursor = {session:'same-login',revision:1};
  let reads = 0;
  const {view} = await mount({
    snapshot:async () => ({...snapshot('paid'),cursor}),
    checkChanges:async () => { reads++; return {ok:true,unchanged:true}; },
    onChanged(session, hint, availability) { observers.push({hint,availability}); return () => {}; }
  },clock.doc);
  await view.show('owner');
  assert.equal(clock.timer().delay,500);
  observers[0].availability(true);
  assert.equal(clock.timer().delay,1000);
  clock.advance(1000);
  await clock.timer().callback();
  assert.equal(clock.timer().delay,2000);
  const afterMidnight = reads;
  for (let i = 0; i < 2; i++) {
    clock.advance(2000);
    await clock.timer().callback();
  }
  assert.equal(reads - afterMidnight,2);
  observers[0].availability(false);
  assert.equal(clock.timer().delay,500);
  clock.visible(false);
  assert.equal(clock.timer(),null);
  clock.visible(true);
  await tick();
  assert.equal(reads - afterMidnight,3);
  observers[0].availability(true);
  observers[0].hint();
  assert.equal(reads - afterMidnight,3);
  assert.equal(clock.timer().delay,500);
  observers[1].availability(true);
  observers[0].availability(false);
  assert.equal(clock.timer().delay,2000);
  view.dispose();
  assert.equal(clock.timer(),null);
});

test('the open room switches to the new local day once and defers reads while hidden', async () => {
  const clock = roomClock();
  let reads = 0;
  const {host,view} = await mount({async snapshot() { return snapshot('day-' + ++reads); }}, clock.doc);
  await view.show('owner');
  assert.equal(clock.timer().delay, 1000);
  clock.advance(1000);
  clock.timer().callback();
  clock.win.dispatchEvent(new Event('focus'));
  await tick();
  assert.match(host.textContent, /day-2/);
  assert.equal(reads, 2);
  clock.visible(false);
  assert.equal(clock.timer(), null);
  clock.advance(48 * 3600_000);
  clock.win.dispatchEvent(new Event('focus'));
  assert.equal(reads, 2);
  clock.visible(true);
  clock.win.dispatchEvent(new Event('focus'));
  await tick();
  assert.match(host.textContent, /day-3/);
  assert.equal(reads, 3);
  await view.show(null);
  assert.equal(clock.timer(), null);
  view.dispose();
  clock.advance(24 * 3600_000);
  clock.visible(true);
  assert.equal(reads, 3);
});

test('midnight during file selection waits for cancellation and keeps the action focusable', async () => {
  const clock = roomClock();
  const choice = pending();
  let imports = 0, reads = 0;
  const {host,view} = await mount({
    async snapshot() { return snapshot('day-' + ++reads); },
    importMail() { imports++; return choice.promise; }
  }, clock.doc);
  await view.show('owner');
  const button = host.button('가져오기');
  button.dispatchEvent(new Event('click'));
  assert.equal(button.getAttribute('aria-disabled'), 'true');
  assert.ok(!button.disabled);
  button.dispatchEvent(new Event('click'));
  clock.advance(1000);
  clock.timer().callback();
  clock.win.dispatchEvent(new Event('focus'));
  assert.equal(imports, 1);
  assert.equal(reads, 1);
  choice.resolve({ok:true,cancelled:true});
  await tick();
  assert.equal(reads, 2);
  assert.match(host.textContent, /day-2/);
  assert.match(host.textContent, /메일 파일 가져오기를 취소했습니다/);
  assert.equal(button.getAttribute('aria-disabled'), null);
  view.dispose();
  assert.equal(clock.timer(), null);
});

test('restoring the room after midnight retains the reason a hidden import failed', async () => {
  const clock = roomClock();
  const choice = pending();
  let reads = 0;
  const {host,view} = await mount({
    async snapshot() { return snapshot('day-' + ++reads); },
    importMail() { return choice.promise; }
  }, clock.doc);
  await view.show('owner');
  host.button('가져오기').dispatchEvent(new Event('click'));
  clock.visible(false);
  clock.advance(1000);
  choice.resolve({ok:false,code:'FILE_CHANGED'});
  await tick();
  assert.equal(reads, 1);
  clock.visible(true);
  await tick();
  assert.equal(reads, 2);
  assert.match(host.textContent, /day-2/);
  assert.match(host.textContent, /선택한 파일이 변경되었습니다/);
  await view.show('another-owner');
  assert.doesNotMatch(host.textContent, /선택한 파일이 변경되었습니다/);
  view.dispose();
});

const occurrences = (text, words) => text.split(words).length - 1;

test('an import failing after midnight and the automatic read failing the same way show the reason once', async () => {
  const clock = roomClock();
  const choice = pending();
  let reads = 0;
  const {host,view} = await mount({
    async snapshot() { return ++reads === 1 ? snapshot('day-1') : {ok:false,code:'BILLING_UNAVAILABLE'}; },
    importMail() { return choice.promise; }
  }, clock.doc);
  await view.show('owner');
  host.button('가져오기').dispatchEvent(new Event('click'));
  clock.advance(1000);
  clock.timer().callback();
  choice.resolve({ok:false,code:'IMPORT_FAILED'});
  await tick();
  assert.equal(reads, 2, 'an ordinary failure still reads the new day');
  assert.equal(occurrences(host.textContent, '요청을 처리하지 못했습니다'), 1, host.textContent);
  view.dispose();
});

test('an import refused for sign-in after midnight starts no automatic read and says so once', async () => {
  const clock = roomClock();
  const choice = pending();
  let reads = 0;
  const {host,view} = await mount({
    async snapshot() { return ++reads === 1 ? snapshot('day-1') : {ok:false,code:'SIGN_IN_REQUIRED'}; },
    importMail() { return choice.promise; }
  }, clock.doc);
  await view.show('owner');
  host.button('가져오기').dispatchEvent(new Event('click'));
  clock.advance(1000);
  clock.timer().callback();
  choice.resolve({ok:false,code:'SIGN_IN_REQUIRED'});
  await tick();
  clock.win.dispatchEvent(new Event('focus'));
  await tick();
  assert.equal(reads, 1);
  assert.equal(occurrences(host.textContent, '로그인이 필요합니다'), 1, host.textContent);
  assert.doesNotMatch(host.textContent, /day-1/);
  view.dispose();
});

test('a read refused across midnight clears the room without loading a different session', async () => {
  for (const code of ['AUTH_CHANGED', 'SIGN_IN_REQUIRED']) {
    const clock = roomClock();
    const delayed = pending();
    let reads = 0;
    const {host, view} = await mount({
      snapshot() {
        if (++reads === 1) return snapshot('original-account');
        if (reads === 2) return delayed.promise;
        return snapshot('another-account');
      }
    }, clock.doc);
    await view.show('original-owner');
    host.button('다시 읽기').dispatchEvent(new Event('click'));
    clock.advance(1000);
    clock.timer().callback();
    delayed.resolve({ok:false, code});
    await tick();
    clock.win.dispatchEvent(new Event('focus'));
    await tick();
    assert.equal(reads, 2, code);
    assert.doesNotMatch(host.textContent, /original-account|another-account/);
    assert.match(host.textContent, /로그인이 필요합니다|계정 상태가 변경/);
    await view.show('next-owner');
    assert.match(host.textContent, /another-account/);
    view.dispose();
  }
});

test('slow snapshots cannot repopulate a switched, signed-out or disposed billing room', async () => {
  const calls = [];
  const owners = [];
  const {host,view} = await mount({
    snapshot(owner) { const call = pending(); calls.push(call); owners.push(owner); return call.promise; },
    async importMail() { throw Error('Unexpected import'); }
  });
  view.show('owner-one');
  view.show('owner-one');
  view.show('owner-two');
  assert.deepEqual(owners, ['owner-one', 'owner-two']);
  calls[1].resolve(snapshot('Figma'));
  await tick();
  calls[0].resolve(snapshot('Notion'));
  await tick();
  assert.match(host.textContent, /Figma/);
  assert.doesNotMatch(host.textContent, /Notion/);
  host.button('결제 내역 다시 읽기').dispatchEvent(new Event('click'));
  view.show(null);
  calls[2].resolve(snapshot('Old Service'));
  await tick();
  assert.equal(host.hidden, true);
  assert.doesNotMatch(host.textContent, /Figma|Old Service/);
  view.show('owner-three');
  view.dispose();
  calls[3].resolve(snapshot('Last Service'));
  await tick();
  assert.equal(host.hidden, true);
  assert.doesNotMatch(host.textContent, /Last Service/);
});

test('an import is single-flight and its response cannot refresh or identify the previous account', async () => {
  const importResult = pending();
  let reads = 0, imports = 0;
  const {host,view} = await mount({
    async snapshot() { return snapshot(++reads === 1 ? 'Notion' : 'Figma'); },
    importMail() { imports++; return importResult.promise; }
  });
  view.show('first');
  await tick();
  const button = host.button('가져오기');
  button.dispatchEvent(new Event('click'));
  button.dispatchEvent(new Event('click'));
  assert.equal(imports, 1);
  view.show('second');
  await tick();
  importResult.resolve({ok:true,inserted:1,duplicates:0,ignored:0});
  await tick();
  assert.equal(reads, 2);
  assert.match(host.textContent, /Figma/);
  assert.doesNotMatch(host.textContent, /Notion|추가 1건/);
  view.dispose();
});

test('balances preserve currency units, and cancelling the picker preserves the current ledger', async () => {
  let reads = 0;
  const sample = {
    ...snapshot('GitHub'),
    subscriptions:[
      ...snapshot('GitHub').subscriptions,
      {service:'Ended plan',status:'ended',amountMinor:12000,currency:null,nextBillingDate:null}
    ],
    totals:[
      {currency:'USD',monthlyMinor:1250,yearlyMinor:15000},
      {currency:'JPY',monthlyMinor:980,yearlyMinor:11760},
      {currency:'KRW',monthlyMinor:9900,yearlyMinor:118800}
    ],
    alerts:[{service:'GitHub',type:'trial_ending',dueDate:'2026-12-09',daysUntil:7}]
  };
  const {host,view} = await mount({
    async snapshot() { reads++; return sample; },
    async importMail() { return {ok:true,cancelled:true,inserted:0,duplicates:0,ignored:0}; }
  });
  view.show('owner');
  await tick();
  for (const value of ['12.50','150.00','980','11,760','9,900','118,800','2026-12-09','7일']) {
    assert.ok(host.textContent.includes(value), 'Missing value ' + value);
  }
  host.button('가져오기').dispatchEvent(new Event('click'));
  await tick();
  assert.equal(reads,1);
  assert.match(host.textContent,/취소/);
  assert.match(host.textContent,/GitHub/);
  assert.match(host.textContent,/Ended plan[^]*통화 미상/);
  assert.doesNotMatch(host.textContent,/기록된 요금 통화 미상/);
  assert.doesNotMatch(host.textContent,/120\.00원|Ended plan[^]*다음 결제일 미상/);
  view.dispose();
});

test('an import that finds no receipt says so instead of reporting a finished import', async () => {
  const results = [{ok:true,inserted:0,duplicates:0,ignored:2}, {ok:true,inserted:0,duplicates:1,ignored:1}];
  const {host,view} = await mount({
    async snapshot() { return snapshot('Notion'); },
    async importMail() { return results.shift(); }
  });
  view.show('owner');
  await tick();
  host.button('가져오기').dispatchEvent(new Event('click'));
  await tick();
  assert.match(host.textContent, /선택한 메일에서 결제 내역을 찾지 못했습니다 \(제외 2건\)/);
  assert.doesNotMatch(host.textContent, /가져오기 완료/);
  // A duplicate means the receipt was found before, so that import did finish.
  host.button('가져오기').dispatchEvent(new Event('click'));
  await tick();
  assert.match(host.textContent, /메일 가져오기 완료 \(추가 0건 · 중복 1건 · 제외 1건\)/);
  view.dispose();
});

test('the room reads in plain Korean and its reread button is told apart from the room reread', async () => {
  const importing = pending();
  const {host,view} = await mount({
    async snapshot() {
      return {
        ok:true, subscriptions:[],
        totals:[{currency:'KRW',monthlyMinor:9900,yearlyMinor:118800}, {currency:'USD',monthlyMinor:1000,yearlyMinor:12000}],
        alerts:[
          {service:'GitHub',type:'trial_ending',dueDate:'2026-12-03',daysUntil:0},
          {service:'Figma',type:'price_increase',amountMinor:1500,deltaMinor:300,currency:'USD',date:'2026-12-01',dueDate:'2027-01-01'}
        ]
      };
    },
    importMail() { return importing.promise; }
  });
  view.show('owner');
  await tick();
  const reread = host.button('결제 내역 다시 읽기');
  assert.ok(reread);
  assert.equal(reread.getAttribute('aria-label'), null);
  for (const words of ['원화 합계', '달러 합계', '오늘 예정', '날짜 2026-12-01', '예정일 2027-01-01']) {
    assert.ok(host.textContent.includes(words), 'Missing ' + words);
  }
  assert.doesNotMatch(host.textContent, /KRW 합계|USD 합계|0일 남음|일자/);
  host.button('가져오기').dispatchEvent(new Event('click'));
  assert.match(host.textContent, /메일 파일을 확인하고 가져오는 중/);
  assert.doesNotMatch(host.textContent, /로컬|\.eml 메일 파일/);
  importing.resolve({ok:false,code:'INVALID_FILE'});
  await tick();
  assert.doesNotMatch(host.textContent, /로컬/);
  view.dispose();
});
