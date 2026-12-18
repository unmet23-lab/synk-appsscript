// SYNK HANGUL 365 계정 잇기(experiences/mongle-app/lib/account.mjs, 설계 D3 · D4 · D5 · D6 · D7, 11절 「앱」 · 「보내는 몸」)
// 앞쪽은 이 기기와 이 탭의 표지와 세션(D3 · 5-A8 · 6-GA11 · 7-GA3), 뒤쪽은 가짜 계정 서버로 걷는 흐름이다.
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../experiences/mongle-app/lib/account.mjs';
import * as C from '../experiences/mongle-app/lib/course.mjs';
import { accountOptions, accountTransport, guestOptions, COACH_OPTIONS } from '../experiences/mongle-app/lib/record.mjs';
import {
  dropRelogin, dropSession, linkedAt, LINKED_KEY, markLinked, markRelogin, maskEmail, noteSignedOut, readSession, reloginAt, RELOGIN_KEY,
  SESSION_KEY, sessionVerdict, signedOutAt, SIGNED_OUT_KEY, writeSession,
} from '../experiences/mongle-app/lib/account.mjs';
import { ACCOUNT_PREFIX, accountKey, dropSignedIn, isAccountId, markSignedIn, signedIn } from '../experiences/mongle-app/lib/course.mjs';

const memory = () => {
  const map = new Map();
  return { getItem: (k) => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)); }, removeItem: (k) => { map.delete(k); }, map };
};
const MARK_ID = '00000000-0000-4000-8000-0000000000a1';

test('열쇠는 설계의 이름 그대로이고, 계정 칸 열쇠는 계정 번호 꼴만 받는다', () => {
  assert.equal(SESSION_KEY, 'synk.oauth.session.mongle');
  assert.equal(LINKED_KEY, 'synk.miri-week.linked');
  assert.equal(SIGNED_OUT_KEY, 'synk.miri-week.signedOut');
  assert.equal(RELOGIN_KEY, 'synk.miri-week.relogin');
  assert.equal(accountKey(MARK_ID, 'on'), `${ACCOUNT_PREFIX}${MARK_ID}.on`);
  for (const bad of ['', 'a.b', '../x', 'x'.repeat(65), null, 7]) {
    assert.equal(isAccountId(bad), false, String(bad));
    assert.throws(() => accountKey(bad, 'on'), RangeError);
  }
});

test('마지막 로그아웃 시각은 큰 값으로만 바뀌고, 이은 기기 표지와 「다시 확인」 표시는 읽고 지울 수 있다', () => {
  const local = memory();
  assert.equal(signedOutAt(local), null);
  noteSignedOut(local, 50);
  noteSignedOut(local, 40);
  assert.equal(signedOutAt(local), 50, '낡은 시각으로 내리지 않는다');
  noteSignedOut(local, 60);
  assert.equal(signedOutAt(local), 60);
  assert.equal(linkedAt(local), null);
  markLinked(local, 7);
  assert.deepEqual(JSON.parse(local.getItem(LINKED_KEY)), { v: 1, at: 7 });
  assert.equal(linkedAt(local), 7);
  markRelogin(local, 9);
  assert.equal(reloginAt(local), 9);
  dropRelogin(local);
  assert.equal(reloginAt(local), null);
  local.setItem(RELOGIN_KEY, '{');
  assert.equal(reloginAt(local), null, '깨진 표시는 없는 것으로 읽는다');
  const blocked = { getItem: () => { throw new Error('SecurityError'); } };
  assert.equal(signedOutAt(blocked), null);
  assert.equal(linkedAt(blocked), null);
});

test('세션의 나이: 로그아웃 앞의 세션과 「다시 확인」 표시 동안 다시 로그인 길을 거치지 않은 세션은 쓰지 않는다(D3 · 5-A8 · 7-GA3)', () => {
  const tab = memory();
  assert.equal(readSession(tab), null);
  assert.equal(sessionVerdict(readSession(tab)), 'none');
  writeSession(tab, { access_token: 'a', refresh_token: 'r', expires_at: 99, at: 100 });
  const s = readSession(tab);
  assert.deepEqual(s, { access_token: 'a', refresh_token: 'r', expires_at: 99, at: 100, relogin: false });
  assert.equal(sessionVerdict(s), 'fresh');
  assert.equal(sessionVerdict(s, { signedOut: 100 }), 'stale', '로그아웃과 같은 때 받은 세션도 쓰지 않는다');
  assert.equal(sessionVerdict(s, { signedOut: 120 }), 'stale');
  assert.equal(sessionVerdict(s, { signedOut: 90 }), 'fresh');
  assert.equal(sessionVerdict(s, { signedOut: 90, relogin: 95 }), 'unproven');
  writeSession(tab, { access_token: 'b', at: 130, relogin: true });
  assert.equal(sessionVerdict(readSession(tab), { signedOut: 90, relogin: 95 }), 'fresh');
  // 다음 사람이 다시 로그인해 표시가 지워진 뒤에 앞사람의 되살린 탭이 열려도 나이로 막힌다
  assert.equal(sessionVerdict({ access_token: 'old', at: 80, relogin: false }, { signedOut: 90 }), 'stale');
  for (const bad of ['{', JSON.stringify({ access_token: '', at: 1 }), JSON.stringify({ access_token: 'x' }), JSON.stringify({ access_token: 'x', at: -1 })]) {
    tab.setItem(SESSION_KEY, bad);
    assert.equal(readSession(tab), null, bad);
  }
  dropSession(tab);
  assert.equal(tab.getItem(SESSION_KEY), null);
});

test('로그인 표시는 그 계정 칸에만 있고, 가린 이메일은 앞 한 글자와 도메인 첫 글자만 보인다', () => {
  const local = memory();
  assert.equal(signedIn(local, MARK_ID), false);
  markSignedIn(local, MARK_ID, 5);
  assert.equal(signedIn(local, MARK_ID), true);
  assert.equal(signedIn(local, '00000000-0000-4000-8000-0000000000b2'), false);
  dropSignedIn(local, MARK_ID);
  assert.equal(signedIn(local, MARK_ID), false);
  assert.equal(maskEmail('synthetic.person@example.test'), 's•••@e•••');
  assert.equal(maskEmail('not-an-email'), '•••');
  assert.equal(maskEmail(null), '•••');
});

// ─── 흐름 ───
const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => m.delete(k), keys: () => m.keys() };
};
const fakeLocks = () => {
  let tail = Promise.resolve();
  return { request(name, fn) { const run = tail.then(() => fn()); tail = run.catch(() => {}); return run; } };
};
const ID = '0b6f3c1e-9d2a-4b7c-8e1f-2a3b4c5d6e7f';
const T0 = Date.UTC(2027, 0, 4, 3);
let n = 0;
const env = (over = {}) => {
  const e = { local: store(), tab: store(), locks: fakeLocks(), now: () => T0 + 1000, uuid: () => `id-${String(++n).padStart(6, '0')}`, ...over };
  e.kit = over.kit ?? (async () => null);
  return e;
};
// 액세스 토큰(서명 없음) — 화면에 가려 보일 이메일만 든다
const tokenOf = (email) => `h.${Buffer.from(JSON.stringify({ email, sub: ID })).toString('base64url')}.s`;
// 가짜 계정 서버와 계정 입구. calls에 부른 차례와 몸을 남긴다
function server({ learning = true, sync = true, gen = 0, version = 0, doc = null, fail = {} } = {}) {
  const s = { learning, sync, gen, version, doc, revision: 3, calls: [], revoked: [], fail };
  const hit = (name, body) => {
    s.calls.push({ name, body: body === undefined ? undefined : JSON.parse(JSON.stringify(body)) });
    if (s.fail[name]) { const f = s.fail[name]; if (typeof f === 'function') return f(); throw Object.assign(new Error(name), f); }
    return null;
  };
  const client = {
    load: async () => (hit('load') ?? { ok: true, account: { synk_user_id: ID, status: 'active' }, learning: { enabled: s.learning, revision: s.revision }, capabilities: { learningSync: s.sync }, sessions: [{ id: 'sess-1', current: true, revoked: false }] }),
    setLearning: async (on, rev) => { hit('setLearning', { on, rev }); s.learning = on; s.revision += 1; return { learning: { enabled: on, revision: s.revision } }; },
    revokeSession: async (id) => { hit('revokeSession', { id }); s.revoked.push(id); return { refreshRevoked: true }; },
    trail: {
      appState: async (q) => (hit('appState', q) ?? { app: 'mongle-app', gen: s.gen, version: s.version, doc: s.doc }),
      saveAppState: async (q) => {
        hit('saveAppState', q);
        if (q.gen !== s.gen) throw Object.assign(new Error('gen'), { code: 'APP_GEN', status: 409, gen: s.gen });
        if (q.version !== s.version) throw Object.assign(new Error('ver'), { code: 'APP_STATE_VERSION', status: 409, gen: s.gen, version: s.version, doc: s.doc });
        s.version += 1; s.doc = q.doc; return { gen: s.gen, version: s.version };
      },
      lastClear: async () => (hit('lastClear') ?? { lastClear: null }),
      lastClearApp: async (q) => (hit('lastClearApp', q) ?? { gen: s.gen, lastClear: null }),
      clearApp: async (q) => { hit('clearApp', q); if (q.gen !== s.gen) throw Object.assign(new Error('gen'), { code: 'APP_GEN', gen: s.gen }); s.gen += 1; s.doc = null; s.version = 0; return { gen: s.gen }; },
    },
  };
  const kit = {
    loadConfig: async () => ({ accountApiUrl: 'https://x', supabasePublishableKey: 'k', clients: { world: { clientId: 'w' } } }),
    mongleClient: (config, hooks) => { s.hooks = hooks; return client; },
    refreshMongleSession: async (config, session) => { hit('refresh'); return { ...session, access_token: `${session.access_token}.r`, expires_at: T0 + 3600000 }; },
  };
  return { s, client, kit };
}
const session = (over = {}) => ({ access_token: tokenOf('sara@example.com'), refresh_token: 'r1', expires_at: T0 + 3600000, at: T0, ...over });

test('세션이 없으면 손님, 로그아웃보다 오래된 세션과 다시 확인을 거치지 않은 세션은 버리고 폐기를 부른다(7-GA3 · 5-A8)', async () => {
  const { s, kit } = server();
  let e = env({ kit: async () => kit });
  assert.deepEqual(await A.openSession(e), { mode: 'guest' });
  // 마지막 로그아웃 시각보다 앞의 세션
  e = env({ kit: async () => kit }); A.writeSession(e.tab, session()); A.noteSignedOut(e.local, T0 + 5);
  assert.deepEqual(await A.openSession(e), { mode: 'guest', dropped: 'stale' });
  assert.equal(A.readSession(e.tab), null);
  await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(s.revoked, ['sess-1'], '폐기를 부른다');
  // 다시 확인 표시가 있는데 다시 로그인 길을 거치지 않은 세션(다음 사람이 다시 로그인해 표시가 지워진 뒤에 되살아나도 로그아웃 시각에 걸린다)
  e = env({ kit: async () => kit }); A.writeSession(e.tab, session({ at: T0 + 10 })); A.markRelogin(e.local, T0 + 5);
  assert.equal((await A.openSession(e)).dropped, 'unproven');
  // 다시 로그인 길을 거친 세션이 돌아오면 「다시 확인」 표시를 지운다
  e = env({ kit: async () => kit }); A.writeSession(e.tab, session({ at: T0 + 10, relogin: true })); A.markRelogin(e.local, T0 + 5);
  const open = await A.openSession(e);
  assert.equal(open.mode, 'account');
  assert.equal(A.reloginAt(e.local), null);
  assert.equal(open.who.email, 's•••@e•••', '이메일은 가려서만 든다');
  assert.equal(open.who.sessionId, 'sess-1');
});

test('학습 저장이 꺼진 계정은 묻고, learningSync만 꺼진 계정은 안내하며, 「나중에」는 로그인 표시와 이은 기기 표지를 적지 않는다(D4 · 6-GA17)', async () => {
  const off = server({ learning: false });
  let e = env({ kit: async () => off.kit }); A.writeSession(e.tab, session());
  let open = await A.openSession(e);
  assert.equal(open.mode, 'consent');
  await A.later(e, open.who, open.link);
  assert.equal(A.readSession(e.tab), null, '탭 세션을 지운다');
  assert.notEqual(A.reloginAt(e.local), null, '다음 로그인은 다시 확인 길로 간다');
  assert.equal(A.linkedAt(e.local), null);
  assert.equal(C.signedIn(e.local, ID), false);
  assert.deepEqual(off.s.revoked, ['sess-1']);
  // 「저장하기」는 동의를 켜고 판을 올린다
  const on = server({ learning: false });
  e = env({ kit: async () => on.kit }); A.writeSession(e.tab, session());
  open = await A.openSession(e);
  const who = await A.enableLearning(open.who, open.link);
  assert.equal(who.learning, true); assert.equal(who.revision, 4);
  // learningSync만 꺼진 계정
  const nosync = server({ sync: false });
  e = env({ kit: async () => nosync.kit }); A.writeSession(e.tab, session());
  assert.equal((await A.openSession(e)).mode, 'sync-off');
  // 계정을 못 읽으면 손님처럼 쓰고 세션은 남긴다(다음에 다시 본다)
  const down = server({ fail: { load: { code: 'NETWORK' } } });
  e = env({ kit: async () => down.kit }); A.writeSession(e.tab, session());
  assert.equal((await A.openSession(e)).mode, 'offline');
  assert.notEqual(A.readSession(e.tab), null);
  // 세션이 끊겼으면 지운다
  const lost = server({ fail: { load: { code: 'AUTH_REQUIRED', status: 401 } } });
  e = env({ kit: async () => lost.kit }); A.writeSession(e.tab, session());
  assert.equal((await A.openSession(e)).mode, 'lost');
  assert.equal(A.readSession(e.tab), null);
});

test('잇기는 서버 세대와 문서를 먼저 읽고, 다른 기기에서 비운 뒤면 낡은 계정 칸을 버리고 서버 문서로 시작한다(2-A2 · D6)', async () => {
  const sv = server({ gen: 2, version: 5, doc: C.toServer({ ...C.finish(C.fresh(), 3, T0), sync: { saved: 1, acked: 1, got: 4, vers: {}, dirty: [] } }) });
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  C.markSignedIn(e.local, ID, T0); C.save(e.local, C.finish(C.load(e.local, 1, ID), 9, T0), 1, ID); C.catchUp(e.local, ID, 1); // 이 기기는 세대 1의 낡은 칸을 들고 있다
  const r = await A.link(e, open.who, open.link);
  assert.equal(r.ok, true); assert.equal(r.gen, 2);
  assert.equal(e.local.m.has(C.slotKey(1, ID)), false, '낡은 칸은 버린다');
  const slot = C.load(e.local, 2, ID);
  assert.equal(C.isDone(slot, 3), true); assert.equal(C.isDone(slot, 9), false);
  assert.equal(slot.sync.got, 5);
  assert.equal(C.signedIn(e.local, ID), true); assert.notEqual(A.linkedAt(e.local), null);
  // 받기가 안 되면 잇지 않는다(로그인 표시를 적지 않는다)
  const down = server({ fail: { appState: { code: 'NETWORK' } } });
  const e2 = env({ kit: async () => down.kit }); A.writeSession(e2.tab, session());
  const o2 = await A.openSession(e2);
  assert.deepEqual(await A.link(e2, o2.who, o2.link), { ok: false, why: 'offline' });
  assert.equal(C.signedIn(e2.local, ID), false);
});

test('계정 칸을 올리면 이름 카드와 책 이름이 몸에 없고, 409로 합쳐 다시 쓰며, 비운 세대면 따라잡기를 알린다(GB10 · 3-B4 · 5-A10)', async () => {
  const sv = server();
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  const linked = await A.link(e, open.who, open.link);
  let s = C.load(e.local, linked.gen, ID);
  s = C.setName(C.finish(s, 1, T0), '사라', 'Сара'); s = C.markSaid(s, 'open.n11'); s = C.setPref(s, 'tutor', 'yuzu');
  await C.persist({ storage: e.local, locks: e.locks }, linked.gen, s, null, { ns: ID });
  const hooks = { gens: [], off: [] };
  const up = A.uploader(e, open.who, open.link, () => C.readFloor(e.local, ID), { onGen: (g) => hooks.gens.push(g), onOff: (c) => hooks.off.push(c) });
  const acked = await up.flush(1000);
  assert.equal(acked, 1);
  const sent = sv.s.calls.filter((c) => c.name === 'saveAppState').at(-1).body;
  const raw = JSON.stringify(sent);
  for (const bad of ['사라', 'Сара', 'book', '"name"']) assert.equal(raw.includes(bad), false, bad);
  assert.equal(sent.doc.prefs.tutor, 'yuzu'); assert.equal(sent.doc.vers['prefs.tutor'], 1);
  assert.deepEqual(C.load(e.local, 0, ID).sync.dirty, []);
  // 건너뛰기나 설정만 바꿔도(Day를 닫지 않아도) 올라간다
  await C.persist({ storage: e.local, locks: e.locks }, 0, C.setPref(C.load(e.local, 0, ID), 'reduceMotion', 'on'), null, { ns: ID, base: C.load(e.local, 0, ID) });
  assert.equal(await up.flush(1000), 2);
  assert.equal(sv.s.doc.prefs.reduceMotion, 'on');
  // 다른 기기가 먼저 써 version이 어긋나면 서버 문서와 합쳐 다시 쓴다 — 다른 기기의 Day도 남는다
  sv.s.doc = { ...sv.s.doc, days: { ...sv.s.doc.days, 4: { doneAt: T0 + 9 } } }; sv.s.version += 1;
  await C.persist({ storage: e.local, locks: e.locks }, 0, C.finish(C.load(e.local, 0, ID), 2, T0), null, { ns: ID });
  await up.flush(1000);
  assert.equal(C.isDone(C.parse(sv.s.doc), 4) && C.isDone(C.parse(sv.s.doc), 2), true);
  // 다른 기기에서 비워 세대가 오르면 409 APP_GEN으로 그 세대를 알린다
  sv.s.gen = 1;
  await C.persist({ storage: e.local, locks: e.locks }, 0, C.finish(C.load(e.local, 0, ID), 5, T0), null, { ns: ID });
  assert.equal(await up.flush(1000), null);
  assert.deepEqual(hooks.gens, [1]);
  up.stop();
});

test('로그아웃은 첫 자물쇠에서 표지를 거두고, 서버가 받은 만큼만 진도를 지우며, 탭 세션을 지우고 폐기를 부른다(D3 · 3-GB9 · 6-GA11)', async () => {
  const sv = server();
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  await A.link(e, open.who, open.link);
  await C.persist({ storage: e.local, locks: e.locks }, 0, C.setName(C.finish(C.load(e.local, 0, ID), 1, T0), '사라', ''), null, { ns: ID });
  const up = A.uploader(e, open.who, open.link, () => C.readFloor(e.local, ID));
  const r = await A.logout(e, open.who, open.link, up);
  assert.equal(r.dropped, true, '서버가 받았으니 진도를 지운다');
  assert.equal(e.local.m.has(C.slotKey(0, ID)), false);
  assert.equal(C.signedIn(e.local, ID), false);
  assert.equal(A.readSession(e.tab), null);
  assert.equal(A.linkedAt(e.local), null);
  assert.notEqual(A.reloginAt(e.local), null); assert.notEqual(A.signedOutAt(e.local), null);
  assert.deepEqual(sv.s.revoked, ['sess-1']);
  // 오프라인에서 Day를 마치고 로그아웃하면 진도는 계정 칸에 남아 다음 로그인에 올라가고 이름 카드는 지워진다
  const sv2 = server();
  const e2 = env({ kit: async () => sv2.kit }); A.writeSession(e2.tab, session());
  const o2 = await A.openSession(e2);
  await A.link(e2, o2.who, o2.link);
  await C.persist({ storage: e2.local, locks: e2.locks }, 0, C.setName(C.finish(C.load(e2.local, 0, ID), 5, T0), '사라', ''), null, { ns: ID });
  sv2.s.fail.saveAppState = { code: 'NETWORK' };
  const up2 = A.uploader(e2, o2.who, o2.link, () => C.readFloor(e2.local, ID));
  assert.equal((await A.logout(e2, o2.who, o2.link, up2)).dropped, false);
  const kept = C.load(e2.local, 0, ID);
  assert.equal(C.isDone(kept, 5), true); assert.equal(kept.name, null);
  // 다른 탭의 늦은 저장은 로그인 표시가 없어 그 계정 칸에 쓰지 못한다
  assert.equal(await C.persist({ storage: e2.local, locks: e2.locks }, 0, C.setName(kept, '사라', ''), null, { ns: ID }), false);
  assert.equal(C.load(e2.local, 0, ID).name, null);
  // 다른 탭은 storage 사건으로 안다
  assert.equal(A.signedOutBy({ key: C.onKey(ID), newValue: null }, ID), true);
  assert.equal(A.signedOutBy({ key: A.RELOGIN_KEY, newValue: '{"at":1}' }, ID), true);
  assert.equal(A.signedOutBy({ key: C.slotKey(0, ID), newValue: '{}' }, ID), false);
});

test('로그아웃이 마지막 올리기를 기다리는 사이 다른 탭이 새로 로그인해 적은 이은 기기 표지는 남긴다(계정 떼기 검수 GPT GA7)', async () => {
  const sv = server();
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  await A.link(e, open.who, open.link);
  const first = A.linkedAt(e.local);
  assert.notEqual(first, null);
  let release;
  const gate = new Promise((r) => { release = r; });
  const up = { flush: async () => { await gate; return null; }, stop() {} };
  const out = A.logout(e, open.who, open.link, up);
  A.markLinked(e.local, first + 5000); // 다른 탭이 새로 로그인해 이었다
  release();
  await out;
  assert.equal(A.linkedAt(e.local), first + 5000, '새로 적은 표지는 남는다');
  // 그사이 아무도 다시 잇지 않았으면 지운다(앞 시험과 같다)
  const sv2 = server();
  const e2 = env({ kit: async () => sv2.kit }); A.writeSession(e2.tab, session());
  const o2 = await A.openSession(e2);
  await A.link(e2, o2.who, o2.link);
  await A.logout(e2, o2.who, o2.link, { flush: async () => null, stop() {} });
  assert.equal(A.linkedAt(e2.local), null);
});

test('세션이 끊기면 로그인 표시와 이름 카드와 탭 세션을 지우고 진도는 남긴다(5-A7)', async () => {
  const e = env(); A.writeSession(e.tab, session());
  C.markSignedIn(e.local, ID, T0);
  C.save(e.local, C.setName(C.finish(C.load(e.local, 0, ID), 2, T0), '사라', ''), 0, ID);
  await A.sessionLost(e, ID);
  assert.equal(C.signedIn(e.local, ID), false); assert.equal(A.readSession(e.tab), null);
  assert.equal(C.load(e.local, 0, ID).name, null); assert.equal(C.isDone(C.load(e.local, 0, ID), 2), true);
});

test('세션 갱신을 기다리는 사이 세션이 끊기거나 로그아웃해 버린 세션은 갱신이 끝나도 되살리지 않는다(카본 화면 A1)', async () => {
  const sv = server();
  let release;
  sv.kit.refreshMongleSession = (config, s) => new Promise((done) => { release = () => done({ ...s, access_token: `${s.access_token}.r` }); });
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  const pending = sv.s.hooks.refresh();
  await A.sessionLost(e, ID, open.link);
  release();
  assert.equal(await pending, null, '갱신한 토큰을 돌려주지 않는다');
  assert.equal(open.link.session(), null);
  assert.equal(A.readSession(e.tab), null, '지운 탭 세션을 다시 적지 않는다');
  assert.throws(() => sv.s.hooks.guard(), (err) => err.code === 'AUTH_REQUIRED');
});

test('로그아웃 직전의 진도는 다른 기기가 먼저 올려 서버 판이 앞서도 합쳐 올리고, 서버가 받았으니 지운다(카본 화면 A2)', async () => {
  const sv = server();
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  await A.link(e, open.who, open.link);
  const docs = [];
  const up = A.uploader(e, open.who, open.link, () => C.readFloor(e.local, ID), { onDoc: (d) => docs.push(d) });
  await C.persist({ storage: e.local, locks: e.locks }, 0, C.finish(C.load(e.local, 0, ID), 1, T0), null, { ns: ID });
  assert.equal(await up.flush(1000), 1);
  // 다른 기기가 Day 4를 올려 서버 판이 앞선 채로, 이 기기에서 Day 2를 마치고 모아 올리기 전에 바로 로그아웃한다
  sv.s.doc = { ...sv.s.doc, days: { ...sv.s.doc.days, 4: { doneAt: T0 + 9 } } }; sv.s.version += 1;
  await C.persist({ storage: e.local, locks: e.locks }, 0, C.finish(C.load(e.local, 0, ID), 2, T0), null, { ns: ID });
  const r = await A.logout(e, open.who, open.link, up);
  assert.equal(r.dropped, true, '서버가 받았으니 진도를 지운다');
  const doc = C.parse(sv.s.doc);
  assert.deepEqual([1, 2, 4].map((d) => C.isDone(doc, d)), [true, true, true], '이 기기의 Day 2와 다른 기기의 Day 4가 다 남는다');
  assert.equal(docs.length, 0, '로그아웃 중에는 화면에 합친 문서를 알리지 않는다');
  assert.equal(C.signedIn(e.local, ID), false);
});

test('옮기기는 세대를 다시 받아 요지가 같을 때만 표지를 쓰고 넘기며, 세대를 받지 못하거나 요지가 다르면 옮기지 않는다(D5 · 3-GB7)', async () => {
  const sv = server({ gen: 0 });
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  await A.link(e, open.who, open.link);
  let book = { ...C.fresh(), book: 'book-m-0001' };
  book = C.setName(C.finish(C.setPref(book, 'tutor', 'noya'), 1, T0), '사라', 'Сара');
  C.save(e.local, book, 0);
  const marks = [];
  const guest = {
    books: async () => ({ current: { count: 7, last: 'e7' }, marked: marks }),
    moveBook: async (m) => { marks.push({ app: 'mongle-app', ...m }); return { ok: true, mark: m, existing: false }; },
  };
  const summary = A.summaryOf(C.load(e.local, 0), { count: 7, last: 'e7' }, open.who, 0);
  assert.deepEqual({ day: summary.day, name: summary.name, email: summary.email }, { day: 1, name: true, email: 's•••@e•••' });
  assert.equal('answers' in summary, false); // 사건 수를 답 수로 보이지 않는다
  const settle = { books: guest.books, uuid: e.uuid };
  // 세대를 다시 받지 못하면 옮기지 않는다
  sv.s.fail.appState = { code: 'NETWORK' };
  assert.equal((await A.moveBook(e, open.who, open.link, 0, summary.gist, { guest }, settle)).why, 'offline');
  assert.equal(marks.length, 0);
  delete sv.s.fail.appState;
  // 그사이 다른 기기가 비워 세대가 바뀌었으면 다시 묻는다
  sv.s.gen = 1;
  const again = await A.moveBook(e, open.who, open.link, 0, summary.gist, { guest }, settle);
  assert.equal(again.why, 'changed'); assert.equal(again.gist.gen, 1);
  assert.equal(C.load(e.local, 0).moving, null);
  // 새 요약으로 옮긴다
  C.catchUp(e.local, ID, 1);
  const r = await A.moveBook(e, open.who, open.link, 0, again.gist, { guest }, settle);
  assert.equal(r.ok, true);
  assert.equal(marks.length, 1); assert.equal(marks[0].book, 'book-m-0001'); assert.equal(marks[0].gen, 1);
  assert.equal('name' in marks[0] || JSON.stringify(marks[0]).includes('사라'), false, '표지에는 이름도 진도 사본도 없다');
  const acct = C.load(e.local, 1, ID);
  assert.deepEqual(acct.name, { ko: '사라', own: 'Сара' }, '누른 탭이 곧바로 넘길 때는 이름 카드도 간다');
  assert.equal(C.isDone(acct, 1), true);
  assert.notEqual(C.load(e.local, 0).book, 'book-m-0001');
  // 표지를 쓰지 못하면 아무것도 바뀌지 않는다. 표지가 없는 독립 대역으로 본다(GPT 화면 GE4). 계정 코치가 받은 세대보다 새 세대를 이미 알아
  // 거절하면 이 세대로는 옮기지 않고 새 요약으로 다시 묻는다(GPT 화면 GC2)
  for (const [code, why] of [['NO_GUEST', 'failed'], ['GEN_CHANGED', 'changed']]) {
    const e3 = env(); C.save(e3.local, book, 0); C.markSignedIn(e3.local, ID, T0);
    const tried = [];
    const bad = { books: async () => ({ current: { count: 7, last: 'e7' }, marked: [] }), moveBook: async (m) => { tried.push(m); return { ok: false, code }; } };
    const g3 = { ...C.gist(book, { count: 7, last: 'e7' }), gen: 1 };
    const r3 = await A.moveBook(e3, open.who, open.link, 0, g3, { guest: bad }, { books: bad.books, uuid: e3.uuid });
    assert.equal(r3.why, why, code);
    assert.equal(tried.length, 1, `${code}: 표지 쓰기를 한 번 불렀다`);
    assert.deepEqual(C.load(e3.local, 0), book, `${code}: 손님 책은 그대로다`);
    if (code === 'GEN_CHANGED') assert.equal(r3.gist, null);
  }
});

test('옮기기 부름이 던지면 「옮기는 중」 칸을 바로 지우지 않고 표지로 가리며, 이미 다른 계정이나 세대의 표지가 있으면 그 표지를 따라 넘긴다(Fable 화면 F2)', async () => {
  const sv = server({ gen: 1 });
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  await A.link(e, open.who, open.link);
  const book = C.setName(C.finish({ ...C.fresh(), book: 'book-t-0001' }, 1, T0), '사라', 'Сара');
  const cur = { count: 7, last: 'e7' };
  const want = { ...C.gist(book, cur), gen: 1 };
  const OTHER = 'acct-other-0001';
  const fresh = () => { const x = env(); C.save(x.local, book, 0); C.markSignedIn(x.local, ID, T0); C.catchUp(x.local, ID, 1); return x; };
  const coach = (marks, { write = true, read = true, answer = null } = {}) => ({
    books: async () => { if (!read) throw new Error('idb'); return { current: cur, marked: marks }; },
    moveBook: async (m) => { if (answer) return answer; if (write) marks.push({ app: 'mongle-app', ...m }); throw new Error('idb'); },
  });
  // 표지를 쓴 뒤 던졌다 — 표지를 읽어 지금 계정으로 넘기고, 사건은 아직 넣지 못한 것으로 본다
  const e1 = fresh(), m1 = [], c1 = coach(m1);
  const r1 = await A.moveBook(e1, open.who, open.link, 0, want, { guest: c1 }, { books: c1.books, uuid: e1.uuid });
  assert.equal(r1.ok, true); assert.equal(r1.moved, false); assert.equal(m1.length, 1);
  assert.equal(C.isDone(C.load(e1.local, 1, ID), 1), true, '진도는 표지의 계정과 세대로 갔다');
  assert.notEqual(C.load(e1.local, 0).book, 'book-t-0001');
  // 표지를 쓰기 전에 던졌다 — 아무것도 바뀌지 않는다
  const e2 = fresh(), c2 = coach([], { write: false });
  assert.deepEqual(await A.moveBook(e2, open.who, open.link, 0, want, { guest: c2 }, { books: c2.books, uuid: e2.uuid }), { ok: false, why: 'failed' });
  assert.deepEqual(C.load(e2.local, 0), book);
  // 던진 뒤 꼬리도 못 읽었다 — 「옮기는 중」 칸을 둔 채 다음 자물쇠의 settleIn이 가린다
  const e3 = fresh(), m3 = [], c3 = coach(m3, { read: true });
  const broken = { books: async () => { if (m3.length) throw new Error('idb'); return { current: cur, marked: m3 }; }, moveBook: c3.moveBook };
  assert.deepEqual(await A.moveBook(e3, open.who, open.link, 0, want, { guest: broken }, { books: broken.books, uuid: e3.uuid }), { ok: false, why: 'failed' });
  assert.equal(C.load(e3.local, 0).moving?.account, ID, '칸을 지우지 않았다');
  assert.equal(C.load(e3.local, 0).book, 'book-t-0001');
  const settled = await C.settleIn(e3.local, 0, { books: async () => ({ current: cur, marked: m3 }), uuid: e3.uuid });
  assert.deepEqual(settled.moved, { account: ID, gen: 1, book: 'book-t-0001' }, '다음 자물쇠가 표지를 따라 마친다');
  // 이미 다른 계정의 표지가 있다 — 진도와 이름 카드를 지금 계정으로 넘기지 않고 표지의 계정 칸으로 넘긴 뒤 다시 묻는다
  const e4 = fresh();
  const theirs = { ok: true, existing: true, mark: { app: 'mongle-app', id: MARK_ID, book: 'book-t-0001', account: OTHER, gen: 0, revision: 0 } };
  const c4 = coach([], { answer: theirs });
  assert.deepEqual(await A.moveBook(e4, open.who, open.link, 0, want, { guest: c4 }, { books: c4.books, uuid: e4.uuid }), { ok: false, why: 'changed', gist: null });
  assert.equal(C.isDone(C.load(e4.local, 1, ID), 1), false, '지금 계정에는 넘기지 않았다');
  assert.equal(C.isDone(C.load(e4.local, 0, OTHER), 1), true, '표지의 계정 칸으로 넘겼다');
  assert.equal(C.load(e4.local, 0, OTHER).name, null, '이름 카드는 버린다');
  assert.notEqual(C.load(e4.local, 0).book, 'book-t-0001');
  // 같은 계정이어도 표지의 세대가 지금 세대보다 옛것이면 그 계정이 그 뒤 비운 것이라 합치지 않는다
  const e5 = fresh();
  const older = { ...theirs, mark: { ...theirs.mark, account: ID, gen: 0 } };
  const c5 = coach([], { answer: older });
  assert.equal((await A.moveBook(e5, open.who, open.link, 0, want, { guest: c5 }, { books: c5.books, uuid: e5.uuid })).why, 'changed');
  assert.equal(C.isDone(C.load(e5.local, 1, ID), 1), false); assert.equal(C.isDone(C.load(e5.local, 0, ID), 1), false);
  // 같은 계정과 세대의 표지(앞서 이 탭이 쓴 것)면 그대로 이어서 넘긴다
  const e6 = fresh();
  const same = { ...theirs, mark: { ...theirs.mark, account: ID, gen: 1 } };
  const c6 = coach([], { answer: same });
  const r6 = await A.moveBook(e6, open.who, open.link, 0, want, { guest: c6 }, { books: c6.books, uuid: e6.uuid });
  assert.equal(r6.ok, true);
  assert.deepEqual(C.load(e6.local, 1, ID).name, { ko: '사라', own: 'Сара' }, '누른 탭이 넘기니 이름 카드도 간다');
});

test('계정에 남은 이 앱 기록 지우기는 서버의 이 앱 몫과 이 기기의 그 계정 낮은 세대 칸, 옮긴 사본을 지우고 손님 책은 남긴다(D4 · 7-GA8)', async () => {
  const sv = server({ gen: 0, sync: false });
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  assert.equal(open.mode, 'sync-off');
  C.save(e.local, C.finish(C.fresh(), 2, T0), 0, ID);
  const guestBook = { ...C.finish(C.fresh(), 1, T0), book: 'book-k-0001' };
  C.save(e.local, guestBook, 0);
  const dropped = [];
  const guest = { dropBooks: async (q) => { dropped.push(q); return { ok: true }; } };
  const r = await A.clearServerApp(e, open.who, open.link, guest);
  assert.deepEqual(r, { ok: true, gen: 1 });
  assert.deepEqual(dropped, [{ account: ID, gen: 1 }]);
  assert.equal(e.local.m.has(C.slotKey(0, ID)), false);
  assert.equal(C.readFloor(e.local, ID), 1);
  assert.deepEqual(C.load(e.local, 0), guestBook, '손님 책은 남긴다');
  assert.deepEqual(sv.s.calls.find((c) => c.name === 'clearApp').body, { revision: 3, app: 'mongle-app', gen: 0 });
  // 서버가 실패하면 아무것도 지우지 않는다
  const sv2 = server({ fail: { clearApp: { code: 'NETWORK' } } });
  const e2 = env({ kit: async () => sv2.kit }); A.writeSession(e2.tab, session());
  const o2 = await A.openSession(e2);
  C.save(e2.local, C.finish(C.fresh(), 2, T0), 0, ID);
  assert.equal((await A.clearServerApp(e2, o2.who, o2.link, guest)).ok, false);
  assert.equal(e2.local.m.has(C.slotKey(0, ID)), true);
});

test('계정 코치로 이 앱을 비우면 서버부터 비우고 그 계정의 낮은 세대 칸을 지우며, 일부만 되면 마저 할 세대를 알린다(D7)', async () => {
  const e = env();
  C.markSignedIn(e.local, ID, T0);
  C.save(e.local, C.finish(C.fresh(), 2, T0), 0, ID);
  let r = await A.clearAccountApp(e, { id: ID }, { reset: async (q) => { assert.deepEqual(q, { scope: 'app' }); return { ok: true, gen: 1, dropped: 3, guest: { ok: true } }; } });
  assert.deepEqual(r, { ok: true, gen: 1, guest: true });
  assert.equal(e.local.m.has(C.slotKey(0, ID)), false); assert.equal(C.readFloor(e.local, ID), 1);
  r = await A.clearAccountApp(e, { id: ID }, { reset: async () => ({ ok: false, step: 'device', gen: 2, code: 'STORAGE_ERROR', known: true }) });
  assert.deepEqual(r, { ok: false, why: 'device', gen: 2 });
  assert.equal(C.readFloor(e.local, ID), 2, '진도 몫은 그 세대로 따라잡는다');
  r = await A.clearAccountApp(e, { id: ID }, { reset: async (q) => { assert.deepEqual(q, { scope: 'app', to: 2 }); return { ok: true, gen: 2, guest: { ok: false } }; } }, { to: 2 });
  assert.deepEqual(r, { ok: true, gen: 2, guest: false });
  r = await A.clearAccountApp(e, { id: ID }, { reset: async () => ({ ok: false, step: 'clear', code: 'NETWORK', known: false }) });
  assert.deepEqual(r, { ok: false, why: 'unknown' });
});

test('계정 코치에 넘기는 나르개에는 전체 비우기가 없고, 손님 코치는 책 이름을 싣는다(D2 · D5)', async () => {
  const calls = [];
  const client = { trail: { get: async (q) => calls.push(['get', q]), post: async (q) => calls.push(['post', q]), clearApp: async (q) => calls.push(['clearApp', q]), clear: async () => calls.push(['clear']) } };
  const tr = accountTransport(client, 3);
  assert.deepEqual(Object.keys(tr).sort(), ['get', 'post', 'trailClearApp']);
  assert.equal('clear' in tr, false);
  await tr.post([{ id: 'e1' }], 'c1', { apps: { 'mongle-app': 2 } });
  await tr.get('c2');
  await tr.trailClearApp({ revision: 3, app: 'mongle-app', gen: 2 });
  assert.deepEqual(calls, [['post', { revision: 3, events: [{ id: 'e1' }], since: 'c1', apps: { 'mongle-app': 2 } }], ['get', { revision: 3, since: 'c2' }], ['clearApp', { revision: 3, app: 'mongle-app', gen: 2 }]]);
  const o = accountOptions({ account: ID, revision: 3, transport: tr, appGen: 2, clearedRevision: 1 });
  assert.equal(o.host.guest, undefined); assert.equal(o.host.account, ID); assert.equal(o.appGen, 2); assert.equal(o.clearedRevision, 1);
  assert.equal(o.appTag, true);
  assert.equal(guestOptions('book-z-0001').book, 'book-z-0001');
  assert.equal(guestOptions(null), COACH_OPTIONS);
});

test('이은 탭이 세대를 다시 받을 때는 로그인 표시를 새로 적지 않고, 그사이 로그아웃했으면 합치지 않는다(D7 「다른 기기」)', async () => {
  const sv = server({ gen: 0 });
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  await A.link(e, open.who, open.link);
  // 다른 기기가 비워 세대가 올랐다
  sv.s.gen = 2;
  const r = await A.link(e, open.who, open.link, null, { again: true });
  assert.equal(r.ok, true); assert.equal(r.gen, 2); assert.equal(C.readFloor(e.local, ID), 2);
  // 다른 탭이 로그아웃해 표시를 거뒀다 — 다시 받기는 표시를 되살리지 않고 세대도 적지 않는다
  C.dropSignedIn(e.local, ID);
  sv.s.gen = 3;
  assert.deepEqual(await A.link(e, open.who, open.link, null, { again: true }), { ok: false, why: 'signed-out' });
  assert.equal(C.signedIn(e.local, ID), false);
  assert.equal(C.readFloor(e.local, ID), 2);
});

test('두기는 요약의 요지에서 세대만 빼고 확인한다(D5 「이 기기에만 두기」)', async () => {
  const e = env();
  C.save(e.local, C.finish({ ...C.fresh(), book: 'book-k-0001' }, 1, T0), 0);
  const books = async () => ({ current: { count: 3, last: 'e3' }, marked: [] });
  const sum = A.summaryOf(C.load(e.local, 0), { count: 3, last: 'e3' }, { id: ID, email: null }, 4);
  assert.equal(sum.gist.gen, 4);
  assert.equal((await C.keepBook({ storage: e.local, locks: e.locks }, 0, sum.gist, { books, uuid: e.uuid })).why, 'changed', '세대가 든 요지는 두기의 요지와 다르다');
  const r = await C.keepBook({ storage: e.local, locks: e.locks }, 0, A.withoutGen(sum.gist), { books, uuid: e.uuid });
  assert.equal(r.ok, true);
  assert.equal(C.load(e.local, 0).kept, true);
  assert.equal(C.undecided(C.load(e.local, 0)), false);
});

test('권유 스위치는 구조 정리 뒤에 켜져 있고, 앱은 엔진의 dropEarlier를 부르지 않는다(3-GA2 · 11절 「앱」)', () => {
  assert.equal(A.INVITE_ON, true, '들어가는 길 셋(권유, 첫 화면, 설정)은 계정 화면 떼기와 계정 상태표 시험 뒤에 켰다(설계 9절). 손님에게 닿는 것은 앱 첫 공개 때다');
  const app = new URL('../experiences/mongle-app/', import.meta.url);
  const files = [];
  const walk = (rel) => {
    for (const e of fs.readdirSync(new URL(rel || '.', app), { withFileTypes: true })) {
      if (e.isDirectory()) { if (!['assets', 'build', 'node_modules'].includes(e.name)) walk(`${rel}${e.name}/`); } else if (/\.m?js$/.test(e.name)) files.push(`${rel}${e.name}`);
    }
  };
  walk('');
  assert.ok(files.includes('week.mjs') && files.includes('lib/account.mjs'));
  for (const f of files) assert.ok(!/\bdropEarlier\b/.test(fs.readFileSync(new URL(f, app), 'utf8')), f);
});

test('계정을 읽는 사이 다른 탭이 로그아웃하면 그 세션은 버리고 폐기를 부르며, 처음 잇기도 로그인 표시를 다시 적지 않는다(GPT 화면 GA3)', async () => {
  // 열 때 계정을 읽는 사이 다른 탭이 로그아웃했다(다시 로그인 길을 거친 세션이라도 그 탭이 새로 적은 「다시 확인」 표시는 남긴다)
  const sv = server();
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session({ relogin: true })); markRelogin(e.local, T0 - 5);
  sv.s.fail.load = () => { noteSignedOut(e.local, T0 + 10); markRelogin(e.local, T0 + 10); return null; };
  assert.deepEqual(await A.openSession(e), { mode: 'guest', dropped: 'stale' });
  assert.equal(readSession(e.tab), null);
  assert.equal(reloginAt(e.local), T0 + 10);
  await new Promise((res) => setTimeout(res, 0));
  assert.deepEqual(sv.s.revoked, ['sess-1']);
  // 처음 잇기가 세대를 읽는 사이 다른 탭이 로그아웃했다
  const sv2 = server();
  const e2 = env({ kit: async () => sv2.kit }); A.writeSession(e2.tab, session());
  const open = await A.openSession(e2);
  assert.equal(open.mode, 'account');
  sv2.s.fail.appState = () => { noteSignedOut(e2.local, T0 + 20); return null; };
  assert.deepEqual(await A.link(e2, open.who, open.link), { ok: false, why: 'signed-out' });
  assert.equal(C.signedIn(e2.local, ID), false, '그 탭이 지운 로그인 표시를 다시 적지 않는다');
  assert.equal(linkedAt(e2.local), null, '이은 기기 표지도 적지 않는다');
  assert.equal(e2.local.m.has(C.slotKey(0, ID)), false, '계정 칸도 쓰지 않는다');
  assert.equal(await A.dropStale(e2, open.who, open.link), true);
  assert.equal(readSession(e2.tab), null);
  assert.deepEqual(sv2.s.revoked, ['sess-1']);
});

test('옮기기는 자물쇠를 기다리는 사이 다른 탭이 로그아웃했으면 넘기지 않고, 책의 사건을 못 읽으면 옮기기와 두기 모두 다시 묻는다(GPT 화면 GA4 · GA11)', async () => {
  const sv = server({ gen: 0 });
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  await A.link(e, open.who, open.link);
  const book = C.setName(C.finish({ ...C.fresh(), book: 'book-g-0001' }, 1, T0), '사라', 'Сара');
  C.save(e.local, book, 0);
  const marks = [];
  const guest = { books: async () => ({ current: { count: 2, last: 'e2' }, marked: marks }), moveBook: async (m) => { marks.push(m); return { ok: true, mark: m }; } };
  const settle = { books: guest.books, uuid: e.uuid };
  const sum = A.summaryOf(C.load(e.local, 0), { count: 2, last: 'e2' }, open.who, 0);
  // 다른 탭의 로그아웃이 먼저 자물쇠를 잡았다
  await A.signOutMarks(e, ID, null);
  assert.deepEqual(await A.moveBook(e, open.who, open.link, 0, sum.gist, { guest }, settle), { ok: false, why: 'signed-out' });
  assert.equal(marks.length, 0);
  assert.deepEqual(C.load(e.local, 0), book, '손님 책은 그대로다');
  assert.equal(C.load(e.local, 0, ID).name, null, '로그아웃한 계정 칸에 이름 카드가 들지 않는다');
  // 다시 로그인한 뒤, 책의 사건을 못 읽으면 빈 책으로 보지 않고 다시 묻는다
  C.markSignedIn(e.local, ID, T0 + 30);
  const broken = { books: async () => { throw new Error('idb'); }, moveBook: guest.moveBook };
  const r = await A.moveBook(e, open.who, open.link, 0, sum.gist, { guest: broken }, settle);
  assert.equal(r.why, 'changed'); assert.equal(marks.length, 0);
  const k = await C.keepBook({ storage: e.local, locks: e.locks }, 0, A.withoutGen(sum.gist), { books: broken.books, uuid: e.uuid });
  assert.equal(k.why, 'changed'); assert.equal(C.load(e.local, 0).kept === true, false);
});

test('로그아웃의 진도 지우기는 같은 계정이 그사이 다시 로그인했거나 세대가 바뀌었으면 하지 않는다(GPT 화면 GA5)', async () => {
  const sv = server({ gen: 0 });
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  await A.link(e, open.who, open.link);
  const up = A.uploader(e, open.who, open.link, () => C.readFloor(e.local, ID));
  await C.persist({ storage: e.local, locks: e.locks }, 0, C.finish(C.load(e.local, 0, ID), 1, T0), null, { ns: ID });
  // 폐기를 기다리는 사이 다른 탭이 같은 계정으로 다시 로그인해 새 세대(1)로 따라잡고, 아직 못 올린 첫 걸음을 같은 저장 번호(1)로 적었다
  sv.s.fail.revokeSession = () => {
    C.markSignedIn(e.local, ID, T0 + 50);
    C.catchUp(e.local, ID, 1);
    C.save(e.local, { ...C.finish(C.fresh(), 2, T0), sync: { saved: 1, acked: 0, got: 0, vers: {}, dirty: [] } }, 1, ID);
    return null;
  };
  const r = await A.logout(e, open.who, open.link, up);
  assert.equal(r.dropped, false);
  assert.equal(C.isDone(C.load(e.local, 1, ID), 2), true, '다시 로그인한 탭의 새 걸음이 남는다');
  // 세대만 바뀐 때도 지우지 않는다(지우는 칸은 받은 사본의 세대 칸뿐이다)
  const st = store();
  C.save(st, { ...C.fresh(), sync: { saved: 4, acked: 4, got: 1, vers: {}, dirty: [] } }, 0, ID);
  assert.equal(C.dropIfAcked(st, ID, 4, 1), false);
  assert.equal(C.dropIfAcked(st, ID, 4, 0), true);
});

test('같은 세대에서 이미 받은 판보다 낡은 서버 문서와 늦은 받음은 설정과 판을 되돌리지 않는다(GPT 화면 GA6)', () => {
  // 다른 탭이 강사를 노야로 바꿔 2판까지 받아 적은 칸
  const local = { ...C.setPref(C.fresh(), 'tutor', 'noya'), sync: { saved: 2, acked: 2, got: 2, vers: { 'prefs.tutor': 2 }, dirty: [] } };
  const old = C.toServer({ ...C.setPref(C.fresh(), 'tutor', 'yuzu'), sync: { saved: 1, acked: 1, got: 0, vers: {}, dirty: ['prefs.tutor'] } });
  const merged = C.mergeServer(local, { version: 1, doc: old });
  assert.equal(merged.prefs.tutor, 'noya');
  assert.equal(merged.sync.got, 2);
  // 늦게 온 1판의 받음은 받은 번호만 올리고 got과 칸마다의 version은 내리지 않는다
  const sent = { ...C.setPref(C.fresh(), 'tutor', 'yuzu'), sync: { saved: 3, acked: 2, got: 0, vers: {}, dirty: ['prefs.tutor'] } };
  const late = C.acknowledge(local, sent, 1);
  assert.equal(late.sync.got, 2); assert.deepEqual(late.sync.vers, { 'prefs.tutor': 2 }); assert.equal(late.sync.acked, 3);
  // 새 판은 그대로 합친다
  const newer = C.toServer({ ...C.setPref(C.fresh(), 'tutor', 'yuzu'), sync: { saved: 0, acked: 0, got: 2, vers: { 'prefs.tutor': 2 }, dirty: ['prefs.tutor'] } });
  const next = C.mergeServer(local, { version: 3, doc: newer });
  assert.equal(next.prefs.tutor, 'yuzu'); assert.equal(next.sync.got, 3);
});

test('마지막 전체 비우기를 못 읽거나 세대가 없는 답이면 잇지 않고, 인증 오류는 인증 처리로 간다(GPT 화면 GA7 · GA10)', async () => {
  const sv = server({ fail: { lastClear: { status: 401, code: 'AUTH_REQUIRED' } } });
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  assert.deepEqual(await A.link(e, open.who, open.link), { ok: false, why: 'auth' });
  sv.s.fail.lastClear = { code: 'NETWORK' };
  assert.deepEqual(await A.link(e, open.who, open.link), { ok: false, why: 'offline' });
  assert.equal(C.signedIn(e.local, ID), false, '잇지 않았으니 로그인 표시도 없다');
  delete sv.s.fail.lastClear;
  sv.s.fail.appState = () => ({ app: 'mongle-app', version: 0, doc: null });
  assert.deepEqual(await A.link(e, open.who, open.link), { ok: false, why: 'offline' });
  assert.equal(C.signedIn(e.local, ID), false);
  delete sv.s.fail.appState;
  assert.equal((await A.link(e, open.who, open.link)).ok, true);
});

test('기기 저장소가 가득 차 표시를 못 적어도 로그아웃과 「나중에」는 로그인 표시와 탭 세션을 지우고 폐기를 부른다(GPT 화면 GA9)', async () => {
  const full = (st) => { const set = st.setItem; st.setItem = (k, v) => { if (k === RELOGIN_KEY || k === SIGNED_OUT_KEY) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); return set(k, v); }; };
  const sv = server();
  const e = env({ kit: async () => sv.kit }); A.writeSession(e.tab, session());
  const open = await A.openSession(e);
  await A.link(e, open.who, open.link);
  full(e.local);
  const r = await A.logout(e, open.who, open.link, null);
  assert.equal(r.revoked, true);
  assert.equal(readSession(e.tab), null);
  assert.equal(C.signedIn(e.local, ID), false);
  assert.deepEqual(sv.s.revoked, ['sess-1']);
  const sv2 = server({ learning: false });
  const e2 = env({ kit: async () => sv2.kit }); A.writeSession(e2.tab, session());
  const o2 = await A.openSession(e2);
  assert.equal(o2.mode, 'consent');
  full(e2.local);
  assert.equal(await A.later(e2, o2.who, o2.link), true);
  assert.equal(readSession(e2.tab), null);
  assert.deepEqual(sv2.s.revoked, ['sess-1']);
});
