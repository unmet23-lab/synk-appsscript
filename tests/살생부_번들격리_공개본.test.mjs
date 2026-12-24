// 옛 모티프 주소 이동 페이지와 WORLD 공개본 빌드 헬퍼 시험(살생부로 걷은 자리의 공개본 정리)
// 공용 판과 파일을 나눈 자리는 tests/lib/살생부판.mjs 머리에 있다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  ROOT, tmp, write,
} from './lib/살생부판.mjs';

test('옛 모티프 주소 이동 페이지: 두 잠금 안에서만 구판 복원본을 정리하고 미이관 저장본은 지키며, 예약이 없으면 예약 칸을 새로 쓰지 않고, 잠금이 없거나 저장소가 막혀도 쓰지 않고 이동한다', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const slug = ['gen', 'ie'].join('');
  const html = fs.readFileSync(path.join(ROOT, 'experiences/synk-legacy-redirects/public', slug, 'index.html'), 'utf8');
  // 잠금을 기다리는 동안 0초 refresh가 먼저 떠나지 않게 이 페이지만 1초다(살생부 리다이렉트 판정 정규식은 그대로 통과한다)
  assert.match(html, /<meta http-equiv="refresh" content="1; url=\/shift\/motif\/">/u);
  assert.match('1; url=/shift/motif/', /^\s*\d+(?:\.\d*)?\s*[;,]\s*(?:url\s*=\s*)?(['"]?)(.*?)\1\s*$/iu);
  const script = html.match(/<script>([\s\S]*?)<\/script>/u)[1];
  const KEY = 'synk-genie:v1'; const CLAIM = 'synk-genie:guest-claim:v1';
  const marker = '{"events":[],"rev":9007199254740991,"migrated":"indexeddb"}';
  const fence = '{"migrated":"indexeddb"}';
  const ledger = (rev, events, more = {}) => JSON.stringify({ format: 'synk-genie-ledger', schemaVersion: 1, rev, events, ...more });
  // 기본은 Web Lock + IndexedDB가 있는 브라우저다. locks · idb: false로 없는 브라우저를, fail로 IndexedDB 실패를 흉내 낸다
  const visit = async (init, { getter, setItem, locks = true, idb = true, fail } = {}) => {
    const data = new Map(Object.entries(init)); const went = []; const writes = [];
    const state = { txOpen: false, log: [] };
    const store = { getItem: (k) => data.get(k) ?? null, setItem: setItem || ((k, v) => { writes.push({ k, tx: state.txOpen }); data.set(k, String(v)); }) };
    const window = {};
    Object.defineProperty(window, 'localStorage', { get: getter || (() => store) });
    const ctx = { window, get localStorage() { return window.localStorage; }, location: { search: '?from=a', hash: '#b', replace: (u) => went.push(u) }, setTimeout, clearTimeout };
    if (locks) ctx.navigator = { locks: fakeLocks() };
    if (idb) ctx.indexedDB = fakeIndexedDB(state, { fail });
    vm.runInNewContext(script, ctx);
    const sync = [...went];
    // 이동할 때까지 기다린다(150ms 타이머보다 먼저 끝나야 정리 경로가 실제로 돈 것이다)
    // 호스트가 멈춘 시간을 잠금 지연으로 세지 않는다. 같은 가상 시계에서 실제 150ms 타이머와
    // 모의 IndexedDB의 콜백을 함께 돌리며 약속이 마무리될 때마다 다음 타이머로 진행한다.
    for (let elapsed = 0; !went.length && elapsed < 140; elapsed++) {
      await new Promise(resolve => setImmediate(resolve));
      t.mock.timers.tick(1);
    }
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(went, ['/shift/motif/?from=a#b']);
    assert.ok(writes.every((w) => w.tx), '쓰기는 IndexedDB 트랜잭션이 잠금을 쥔 동안에만');
    return { data: Object.fromEntries(data), writes: writes.map((w) => w.k), sync, log: state.log };
  };
  const R = 2 ** 53;
  const reserved = (rev) => JSON.stringify({ guest_rev: rev });
  const event = [{ id: 1 }];
  for (const [why, init, want] of [
    ['① 복원본 정리(예약 없음 → 예약 칸을 만들지 않는다)', { [KEY]: ledger(R, event) }, { [KEY]: marker }],
    ['① 복원본 + 구판이 쓴 예약', { [KEY]: ledger(R, event), [CLAIM]: reserved(R) }, { [KEY]: marker, [CLAIM]: fence }],
    ['② 사건이 빈 복원본도 표식으로', { [KEY]: ledger(R, []) }, { [KEY]: marker }],
    ['② 사건이 빈 복원본 + 구판이 쓴 예약', { [KEY]: ledger(R, []), [CLAIM]: reserved(R) }, { [KEY]: marker, [CLAIM]: fence }],
    ['이관을 마친 표식 + 구판이 쓴 예약', { [KEY]: marker, [CLAIM]: reserved(R) }, { [KEY]: marker, [CLAIM]: fence }],
  ]) assert.deepEqual((await visit(init)).data, want, why);
  for (const [why, init] of [
    ['빈 저장소', {}],
    ['이관을 마친 표식만(쓰기 0회)', { [KEY]: marker }],
    ['저장본 없이 예약만', { [CLAIM]: reserved(R) }],
    ['③ 미이관 저장본', { [KEY]: ledger(7, event) }],
    ['③ 미이관 저장본과 예약', { [KEY]: ledger(7, event), [CLAIM]: reserved(7) }],
    ['③ 이관 표식 + 진행 중 예약', { [KEY]: marker, [CLAIM]: reserved(7) }],
    ['형식이 다른 값', { [KEY]: ledger(R, event, { format: 'other' }) }],
    ['판이 다른 값', { [KEY]: ledger(R, event, { schemaVersion: 2 }) }],
    ['events가 배열이 아님', { [KEY]: ledger(R, {}) }],
    ['깨진 저장본', { [KEY]: '{' }],
    ['null 저장본', { [KEY]: 'null' }],
    ['깨진 예약', { [KEY]: marker, [CLAIM]: '{' }],
    ['빈 예약 문자열', { [KEY]: marker, [CLAIM]: '' }],
    ['이미 친 펜스', { [KEY]: marker, [CLAIM]: fence }],
  ]) {
    const r = await visit(init);
    assert.deepEqual(r.data, init, why);
    assert.deepEqual(r.writes, [], why);
  }
  // 진행 중 예약이 있어도 되살아난 저장본은 비우되, 예약은 지킨다(은퇴한 페이지와 같은 순서)
  assert.deepEqual((await visit({ [KEY]: ledger(R, event), [CLAIM]: reserved(7) })).data, { [KEY]: marker, [CLAIM]: reserved(7) });

  // ⑤ GA1 · GA5: 잠금을 쓸 수 없거나 IndexedDB가 실패하면 한 번도 쓰지 않고 이동만 한다(visit 안에서 이동 주소를 확인한다)
  const restored = { [KEY]: ledger(R, event), [CLAIM]: reserved(R) };
  for (const [why, opts, wantLog] of [
    ['Web Lock 없음', { locks: false }, []],
    ['IndexedDB 없음', { idb: false }, []],
    ['열기 onerror', { fail: 'open-error' }, [['open', 'synk-genie', 1]]],
    ['열기 onblocked', { fail: 'open-blocked' }, [['open', 'synk-genie', 1]]],
    ["'snapshots' 스토어 없음", { fail: 'no-store' }, [['open', 'synk-genie', 1], ['close']]],
    ['트랜잭션 예외', { fail: 'tx-throw' }, [['open', 'synk-genie', 1], ['tx', 'snapshots', 'readwrite'], ['close']]],
    ['get 요청 onerror', { fail: 'get-error' }, [['open', 'synk-genie', 1], ['tx', 'snapshots', 'readwrite'], ['get', KEY], ['close']]],
    ['localStorage getter SecurityError', { getter: () => { throw new Error('SecurityError'); } }, [['open', 'synk-genie', 1], ['tx', 'snapshots', 'readwrite'], ['get', KEY], ['close']]],
  ]) {
    const r = await visit(restored, opts);
    assert.deepEqual([r.data, r.writes], [restored, []], why);
    assert.deepEqual(r.log, wantLog, why);
    if (opts.locks === false || opts.idb === false) assert.deepEqual(r.sync, ['/shift/motif/?from=a#b'], `${why}: 기다리지 않고 바로 이동한다`);
  }
  // 용량 초과에도 이동한다
  await visit({ [KEY]: ledger(R, event) }, { setItem: () => { throw new Error('QuotaExceededError'); } });

  // 다른 이동 페이지에는 싣지 않고, refresh도 0초 그대로다
  const others = fs.readdirSync(path.join(ROOT, 'experiences/synk-legacy-redirects/public'), { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.html') && f !== `${slug}/index.html`);
  assert.ok(others.length > 10);
  for (const f of others) {
    const text = fs.readFileSync(path.join(ROOT, 'experiences/synk-legacy-redirects/public', f), 'utf8');
    assert.doesNotMatch(text, /localStorage|navigator|indexedDB/u, f);
    assert.match(text, /<meta http-equiv="refresh" content="0; url=/u, f);
  }
});

/** 같은 출처의 탭들이 나눠 쓰는 Web Lock 관리자(이름 하나, 먼저 온 순서). */
function fakeLocks() {
  let held = false;
  const queue = [];
  const pump = () => {
    if (held || !queue.length) return;
    held = true;
    const { name, cb, resolve, reject } = queue.shift();
    Promise.resolve().then(() => cb({ name, mode: 'exclusive' })).then(
      (v) => { held = false; resolve(v); pump(); },
      (e) => { held = false; reject(e); pump(); },
    );
  };
  return {
    get held() { return held; },
    request(name, cb) { assert.equal(name, 'synk-genie:guest-claim:v1'); return new Promise((resolve, reject) => { queue.push({ name, cb, resolve, reject }); pump(); }); },
  };
}

/**
 * 'synk-genie' v1 'snapshots' 스토어를 가진 IndexedDB 흉내. 실제 IDB처럼 트랜잭션을 만든 것만으로는 잠금을 얻지 못하고,
 * 앞선 readwrite 트랜잭션(holdIdb로 다른 탭이 잡은 것 포함)이 끝난 뒤에야 요청이 실행된다. 이 페이지의 트랜잭션이 잠금을 쥔 동안 state.txOpen이 참이다.
 */
function idbQueue(state) {
  state.idbQueue ??= Promise.resolve();
  return state.idbQueue;
}
/** 다른 탭(BrowserLedger.transact 등)이 Web Lock 없이 'snapshots' readwrite 트랜잭션을 잡는다. 돌려준 함수로 커밋한다. */
function holdIdb(state) {
  let release;
  const gate = new Promise((r) => { release = r; });
  state.idbQueue = idbQueue(state).then(() => gate);
  return () => release();
}
function fakeIndexedDB(state, { fail } = {}) {
  idbQueue(state);
  return {
    open(name, version) {
      state.log.push(['open', name, version]);
      const req = {};
      setTimeout(() => {
        if (fail === 'open-error') { req.onerror?.(); return; }
        if (fail === 'open-blocked') { req.onblocked?.(); return; }
        const db = {
          objectStoreNames: { contains: (n) => n === 'snapshots' && fail !== 'no-store' },
          transaction(store, mode) {
            state.log.push(['tx', store, mode]);
            if (fail === 'tx-throw') throw new Error('InvalidStateError');
            const tx = {
              objectStore(s) {
                assert.equal(s, 'snapshots');
                return {
                  get(k) {
                    state.log.push(['get', k]);
                    const r = {};
                    let done;
                    const prev = idbQueue(state);
                    state.idbQueue = new Promise((res) => { done = res; });
                    prev.then(() => setTimeout(() => {
                      state.txOpen = true;
                      if (fail === 'get-error') {
                        r.onerror?.();
                        setTimeout(() => { state.txOpen = false; tx.onabort?.(); done(); }, 0);
                        return;
                      }
                      r.result = undefined;
                      r.onsuccess?.();
                      setTimeout(() => { state.txOpen = false; tx.oncomplete?.(); done(); }, 0);
                    }, 0));
                    return r;
                  },
                };
              },
            };
            return tx;
          },
          close() { state.log.push(['close']); },
        };
        req.result = db;
        req.onsuccess?.();
      }, 0);
      return req;
    },
  };
}

test('옛 모티프 주소 이동 페이지: 다른 탭이 구판 예약 잠금이나 IndexedDB 트랜잭션을 쥐면 기다렸다가 두 잠금 안에서만 쓰고, 150ms 안에 못 얻으면 저장소를 건드리지 않고 이동한다', async ({ mock }) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const slug = ['gen', 'ie'].join('');
  const html = fs.readFileSync(path.join(ROOT, 'experiences/synk-legacy-redirects/public', slug, 'index.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/u)[1];
  const KEY = 'synk-genie:v1'; const CLAIM = 'synk-genie:guest-claim:v1';
  const marker = '{"events":[],"rev":9007199254740991,"migrated":"indexeddb"}';
  const fence = '{"migrated":"indexeddb"}';
  const R = 2 ** 53;
  const ledger = (rev, events) => JSON.stringify({ format: 'synk-genie-ledger', schemaVersion: 1, rev, events });
  const reserved = (rev) => JSON.stringify({ guest_rev: rev });
  const tick = () => new Promise((r) => setImmediate(r));
  // 위 시험처럼 페이지의 150ms 타이머와 모의 IndexedDB를 한 가상 시계로 돌린다. 진짜 시계로 40ms를 기다리면 바쁜 PC에서는 그 안에 끝나지 않는다(12-24).
  const sleep = async (ms) => {
    for (let i = 0; i < ms; i++) { await tick(); mock.timers.tick(1); }
    await tick();
  };
  const open = (init, { idb = true, webLock = true } = {}) => {
    const data = new Map(Object.entries(init)); const went = []; const writes = [];
    const locks = fakeLocks();
    const state = { txOpen: false, log: [] };
    const store = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { writes.push({ k, lock: locks.held, tx: state.txOpen }); data.set(k, String(v)); } };
    // 다른 탭: 같은 이름의 잠금을 먼저 쥔다
    let release = () => {};
    if (webLock) locks.request(CLAIM, () => new Promise((r) => { release = r; }));
    const page = () => {
      const ctx = { window: { localStorage: store }, navigator: { locks }, location: { search: '?from=a', hash: '#b', replace: (u) => went.push(u) }, setTimeout, clearTimeout };
      if (idb) ctx.indexedDB = fakeIndexedDB(state);
      vm.runInNewContext(script, ctx);
    };
    return { data, went, writes, state, page, release: () => release(), other: (k, v) => data.set(k, v) };
  };
  const view = (t) => Object.fromEntries(t.data);

  // ①~④는 Web Lock + IndexedDB가 모두 있는 브라우저 기준이다
  {
    const idb = true;
    const tag = 'IndexedDB';
    // ① 다른 탭이 잠금 안에서 진행 중 예약을 쓰고 놓으면, 기다린 페이지는 그 예약을 덮지 않는다
    let t = open({ [KEY]: ledger(R, [{ id: 1 }]) }, { idb });
    await tick();
    t.page();
    await sleep(20);
    assert.deepEqual([t.went, t.writes], [[], []], `${tag}: 잠금 전에는 읽지도 쓰지도 이동하지도 않는다`);
    t.other(CLAIM, reserved(7));
    t.release();
    await sleep(40);
    assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], tag);
    assert.deepEqual(view(t), { [KEY]: marker, [CLAIM]: reserved(7) }, tag);
    assert.deepEqual(t.writes, [{ k: KEY, lock: true, tx: idb }], `${tag}: 잠금(과 트랜잭션) 안에서만 쓴다`);
    if (idb) assert.deepEqual(t.state.log, [['open', 'synk-genie', 1], ['tx', 'snapshots', 'readwrite'], ['get', KEY], ['close']]);

    // ② 다른 탭이 미이관 원장(rev 7)을 쓰고 놓으면 그대로 둔다
    t = open({ [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }, { idb });
    await tick();
    t.page();
    await sleep(20);
    t.other(KEY, ledger(7, [{ id: 2 }]));
    t.other(CLAIM, reserved(7));
    t.release();
    await sleep(40);
    assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], tag);
    assert.deepEqual(view(t), { [KEY]: ledger(7, [{ id: 2 }]), [CLAIM]: reserved(7) }, tag);
    assert.deepEqual(t.writes, [], tag);

    if (idb) {
      // ②-2 Web Lock은 비어 있지만 다른 탭의 BrowserLedger가 'snapshots' readwrite 트랜잭션을 먼저 쥐고 rev 7 원장을 커밋하면,
      // 트랜잭션 생성 시점이 아니라 get 요청이 실제로 실행될 때(잠금 획득)까지 기다려 rev 7을 덮지 않는다
      t = open({ [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }, { idb, webLock: false });
      const commitOther = holdIdb(t.state);
      await tick();
      t.page();
      await sleep(20);
      assert.deepEqual(t.state.log, [['open', 'synk-genie', 1], ['tx', 'snapshots', 'readwrite'], ['get', KEY]], 'IDB 잠금 대기: 트랜잭션과 요청은 이미 만들었다');
      assert.deepEqual([t.went, t.writes, t.state.txOpen], [[], [], false], 'IDB 잠금 대기: 다른 탭의 트랜잭션이 끝나기 전에는 읽지도 쓰지도 이동하지도 않는다');
      t.other(KEY, ledger(7, [{ id: 2 }]));
      commitOther();
      await sleep(40);
      assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], 'IDB 잠금 대기');
      assert.deepEqual(view(t), { [KEY]: ledger(7, [{ id: 2 }]), [CLAIM]: reserved(R) }, 'IDB 잠금 대기: 미이관 rev 7 원장을 보존한다');
      assert.deepEqual(t.writes, [], 'IDB 잠금 대기');
      assert.deepEqual(t.state.log.at(-1), ['close']);
    }

    // ③ 잠금을 놓으면 구판이 남긴 복원본과 예약을 그 잠금 안에서 정리한다
    t = open({ [KEY]: ledger(R, []), [CLAIM]: reserved(R) }, { idb });
    await tick();
    t.page();
    t.release();
    await sleep(40);
    assert.deepEqual(view(t), { [KEY]: marker, [CLAIM]: fence }, tag);
    assert.ok(t.writes.every((w) => w.lock && w.tx === idb), tag);
    assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], tag);

    // ④ 잠금을 놓지 않는 탭: 150ms 뒤 저장소를 건드리지 않고 이동하고, 늦게 얻은 잠금에서도 쓰지 않는다
    t = open({ [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }, { idb });
    await tick();
    t.page();
    await sleep(100);
    assert.deepEqual(t.went, [], `${tag}: 150ms 전에는 기다린다`);
    await sleep(120);
    assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], tag);
    t.release();
    await sleep(40);
    assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], `${tag}: 한 번만 이동한다`);
    assert.deepEqual(t.writes, [], tag);
    assert.deepEqual(view(t), { [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }, tag);
    if (idb) assert.deepEqual(t.state.log, [], `${tag}: 늦은 잠금에서는 IndexedDB도 열지 않는다`);
  }

  // ⑤ IndexedDB가 없으면 Web Lock을 기다리지도 쓰지도 않고 바로 이동한다
  let t = open({ [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }, { idb: false });
  await tick();
  t.page();
  assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], '잠금만: 바로 이동한다');
  t.release();
  await sleep(40);
  assert.deepEqual([t.went, t.writes, view(t)], [['/shift/motif/?from=a#b'], [], { [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }], '잠금만: 쓰지 않는다');

  // ⑥ GA3: Web Lock은 비어 있지만 다른 탭이 'snapshots' readwrite 트랜잭션을 250ms 넘게 쥐면, 150ms 타이머로 저장소를 건드리지 않고
  // 이동하고, 그 뒤 트랜잭션이 풀려 늦게 도착한 get 콜백도 localStorage에 쓰지 않는다
  t = open({ [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) }, { webLock: false });
  const commitLate = holdIdb(t.state);
  await tick();
  t.page();
  await sleep(100);
  assert.deepEqual([t.went, t.writes], [[], []], 'IDB 장기 점유: 150ms 전에는 기다린다');
  await sleep(160);
  assert.deepEqual([t.went, t.writes], [['/shift/motif/?from=a#b'], []], 'IDB 장기 점유: 150ms 타이머로 쓰지 않고 이동한다');
  commitLate();
  await sleep(40);
  assert.deepEqual(t.went, ['/shift/motif/?from=a#b'], 'IDB 장기 점유: 한 번만 이동한다');
  assert.deepEqual(t.writes, [], 'IDB 장기 점유: 늦은 get 콜백도 쓰지 않는다');
  assert.deepEqual(view(t), { [KEY]: ledger(R, [{ id: 1 }]), [CLAIM]: reserved(R) });
  assert.deepEqual(t.state.log, [['open', 'synk-genie', 1], ['tx', 'snapshots', 'readwrite'], ['get', KEY], ['close']], 'IDB 장기 점유: 늦게라도 트랜잭션을 끝내고 닫는다');
});

test('WORLD 공개본: 실제 빌드 헬퍼로 홈 사본이 빠져도 공용 three.js 정본을 scene-assets/ · town/day-assets/에 싣고, 있으면 겹쳐 싣지 않으며, 1바이트라도 다르면 멈춘다', async () => {
  const world = await import('../tools/build-world-app-public.mjs');
  assert.deepEqual(world.WORLD_THREE_FILES, ['three.module.js', 'three.core.js', 'THREE-LICENSE.txt']);
  const names = world.WORLD_THREE_FILES;
  const vendor = (n) => fs.readFileSync(path.join(ROOT, 'experiences/play-common/vendor', n));
  // 실제 빌드와 같은 규칙: 같은 산출 경로를 두 번 쓰면 멈춘다(write()의 Duplicate payload file)
  const stage = (home) => {
    const out = tmp('synk-three-out');
    const log = [];
    const put = (from, rel) => {
      const target = path.join(out, rel);
      if (fs.existsSync(target)) throw Error('Duplicate payload file: ' + rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(from, target);
      log.push(rel);
    };
    const copyTreeFn = (source, target = '', accept = () => true) => {
      for (const d of fs.readdirSync(source, { withFileTypes: true })) {
        const next = path.join(source, d.name); const rel = target ? `${target}/${d.name}` : d.name;
        if (d.isDirectory()) copyTreeFn(next, rel, accept);
        else if (accept(next, rel)) put(next, rel);
      }
    };
    const copied = [];
    const copyFileFn = (from, rel) => { copied.push([path.relative(ROOT, from).replaceAll('\\', '/'), rel]); put(from, rel); };
    world.stageWorldHomeThree({ rootDir: ROOT, homeDir: home, copyTreeFn, copyFileFn });
    world.stageWorldTownThree({ rootDir: ROOT, homeDir: home, copyFileFn });
    return { out, log, copied, bytes: (rel) => fs.readFileSync(path.join(out, rel)) };
  };
  const check = (r, why) => {
    for (const n of names) {
      assert.ok(r.bytes(`scene-assets/${n}`).equals(vendor(n)), `${why}: scene-assets/${n}`);
      assert.ok(r.bytes(`town/day-assets/${n}`).equals(vendor(n)), `${why}: town/day-assets/${n}`);
    }
  };

  // ① 홈 사본이 없다 → 정본을 scene-assets/와 town/day-assets/에 싣는다(.html은 싣지 않는다)
  const home = tmp('synk-three-home');
  write(home, 'index.html', '<p>x</p>\n');
  write(home, 'scene-assets/sky.txt', 'sky\n');
  let r = stage(home);
  check(r, '사본 없음');
  assert.deepEqual(r.copied, [...names.map((n) => [`experiences/play-common/vendor/${n}`, `scene-assets/${n}`]), ...names.map((n) => [`experiences/play-common/vendor/${n}`, `town/day-assets/${n}`])]);
  assert.equal(fs.existsSync(path.join(r.out, 'index.html')), false);
  assert.ok(r.log.includes('scene-assets/sky.txt'));

  // ② 홈 사본이 정본과 같다 → scene-assets/는 copyTree가 한 번만 싣고 겹쳐 싣지 않는다
  for (const n of names) write(home, `scene-assets/${n}`, vendor(n));
  r = stage(home);
  check(r, '같은 사본');
  for (const n of names) assert.equal(r.log.filter((x) => x === `scene-assets/${n}`).length, 1, n);
  assert.deepEqual(r.copied.map(([, rel]) => rel), names.map((n) => `town/day-assets/${n}`));
  for (const n of names) assert.equal(world.resolveWorldThreeSource(ROOT, home, n), path.join(ROOT, 'experiences/play-common/vendor', n));

  // ③ 홈 three.core.js가 1바이트 다르다 → 홈 단계와 마을 단계 모두 멈춘다
  const bad = Buffer.from(vendor('three.core.js'));
  bad[bad.length - 1] ^= 1;
  write(home, 'scene-assets/three.core.js', bad);
  const differs = /Shared three\.js differs from the home scene-assets copy: three\.core\.js/u;
  assert.throws(() => stage(home), differs);
  assert.throws(() => world.stageWorldTownThree({ rootDir: ROOT, homeDir: home, copyFileFn: () => {} }), differs);
  assert.throws(() => world.resolveWorldThreeSource(ROOT, home, 'three.core.js'), differs);

  // 정본이 없으면 홈 사본을 쓴다
  const bare = tmp('synk-three-root');
  assert.equal(world.resolveWorldThreeSource(bare, home, 'three.core.js'), path.join(home, 'scene-assets', 'three.core.js'));
});
