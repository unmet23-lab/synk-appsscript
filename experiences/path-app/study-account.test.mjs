import test from 'node:test';
import assert from 'node:assert/strict';
import { createStudyAccount, STUDY_CACHE_PREFIX } from './study-account.mjs';
import { validateStudyDocument, createStudyDocument, emptyStudyDocument, CONSENT_VERSION, MIN_CONSENT_VERSION } from './study-shape.mjs';
import { createProfile, normalizeProfile } from './study-profile.mjs';

function memoryStorage() {
  const data = new Map();
  return { get length() { return data.size; }, key: (i) => [...data.keys()][i] ?? null, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); }, data };
}
// 서버 규칙(SYNK-talk synk-path의 path-study)을 따르는 가짜: 판 CAS, 응답 유실 재확인, 동의 base 규칙, 지우기 재확인.
// 행은 계정마다 따로다(운영 서버와 같다). 요청은 보낸 때 로그인한 계정의 행에 닿는다: 붙잡혀 있던 앞 계정의 요청은 계정이 바뀐 뒤에 풀려도 앞 계정 행에 닿는다.
function fakeServer() {
  const rows = new Map([['acct-1', { revision: 0, state: null }]]), calls = [];
  let down = null, saveFault = null, afterFault = null, loseAck = false, owner = 'acct-1', gate = null, saveGate = null, held = false, onLoad = null;
  const fault = (code, revision) => Object.assign(new Error(code), { code, revision });
  async function request(operation, values) {
    calls.push(operation);
    const who = owner, row = rows.get(who);
    const reply = () => ({ ok: true, scope: 'synk-path', resource: 'path-study', accountId: who, revision: row.revision, updatedAt: '2026-11-22T12:00:00.000Z', state: row.state ? JSON.parse(JSON.stringify(row.state)) : null });
    if (down) throw fault(down);
    if (operation === 'pathLoad') {
      // 시험이 계정 것을 받는 사이에 끼어들 수 있게 한 번 붙잡거나(holdLoad) 받기 직전에 부를 것(onLoad)을 둔다.
      if (onLoad) { const f = onLoad; onLoad = null; f(); }
      if (gate) { const g = gate; gate = null; held = true; await g; held = false; }
      return reply();
    }
    // 저장도 한 번 붙잡을 수 있다(holdSave): 보내는 사이 계정을 바꾸거나 고치는 시험. 풀린 뒤의 행으로 판단한다.
    if (operation === 'pathSave' && saveGate) { const g = saveGate; saveGate = null; held = true; await g; held = false; }
    // 저장을 한 번 실패시킨다(failNextSave). then을 주면 실패하는 그 순간에 부른다(실패 뒤의 받기만 붙잡는 시험).
    if (operation === 'pathSave' && saveFault) { const code = saveFault, f = afterFault; saveFault = null; afterFault = null; f?.(); throw fault(code); }
    const expected = values.expected_revision;
    if (operation === 'pathDelete') {
      if (row.state === null && expected === row.revision - 1) return reply();
      if (expected !== row.revision) throw fault('REVISION_CONFLICT', row.revision);
      row.state = null; row.revision++; return reply();
    }
    const state = validateStudyDocument(values.state);
    if (expected < row.revision && row.state && JSON.stringify(row.state) === JSON.stringify(state)) return reply();
    // 문서가 있는 행의 동의는 같거나, 더 높은 판을 지금 판 기준(base)으로 준 것만 받는다(운영 서버와 같다).
    const ok = row.state === null ? state.consent.base === row.revision
      : JSON.stringify(row.state.consent) === JSON.stringify(state.consent) || (state.consent.v > row.state.consent.v && state.consent.base === row.revision);
    // 운영 서버와 같은 차례: 동의 검사가 판 검사(저장)보다 먼저다.
    if (!ok) throw fault('PATH_STUDY_CONSENT_STALE', row.revision);
    if (expected !== row.revision) throw fault('REVISION_CONFLICT', row.revision);
    row.state = state; row.revision++;
    if (loseAck) { loseAck = false; throw fault('NETWORK'); }
    return reply();
  }
  return { get row() { return rows.get(owner); }, rowOf: (id) => rows.get(id), calls, request, setDown: (code) => { down = code; }, loseNextAck: () => { loseAck = true; }, failNextSave: (code, then = null) => { saveFault = code; afterFault = then; },
    holdLoad: () => { let open; gate = new Promise((r) => { open = r; }); return () => open(); }, held: () => held,
    holdSave: () => { let open; saveGate = new Promise((r) => { open = r; }); return () => open(); },
    beforeNextLoad: (f) => { onLoad = f; },
    // 같은 탭에서 다른 계정으로 바뀌었다: 처음 보는 계정이면 빈 행이고, 앞서 본 계정이면 그 계정의 행 그대로다.
    switchAccount: (id) => { owner = id; if (!rows.has(id)) rows.set(id, { revision: 0, state: null }); } };
}
// 옛 판 동의 문장으로 저장된 문서(동의 판을 올리기 전의 계정 문서).
const oldDoc = (patch = {}, consent = {}) => createStudyDocument(profile(patch), { v: MIN_CONSENT_VERSION, at: '2026-11-20T09:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 0, ...consent });
const until = async (check, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if (check()) return true; await new Promise((r) => setTimeout(r, 15)); } return false; };
const NOW = () => new Date('2026-11-22T12:00:00.000Z');
const profile = (patch = {}) => normalizeProfile({ ...createProfile(), topik: 3, target: 'jj-ug', ...patch });
const make = (server, storage = memoryStorage()) => createStudyAccount({ request: server.request, storage, now: NOW });

test('동의 전에는 none, 동의하면 서버에 base 0 · 보호자 확인과 함께 저장하고 consented', async () => {
  const server = fakeServer(), acct = make(server);
  assert.equal(await acct.open('acct-1'), true);
  assert.equal(acct.snapshot().phase, 'none');
  assert.equal(acct.snapshot().profile, null);
  assert.equal(await acct.give({ profile: profile(), minor: true, lang: 'mn' }), true);
  assert.equal(server.row.revision, 1);
  assert.deepEqual(server.row.state.consent, { v: CONSENT_VERSION, at: '2026-11-22T12:00:00.000Z', minor: true, guardian: true, lang: 'mn', base: 0 });
  assert.equal(acct.snapshot().phase, 'consented');
  assert.equal(acct.snapshot().profile.topik, 3);
  acct.close();
});

test('동의한 뒤 고치면 같은 동의로 저장하고, 지우면 빈 행과 다음 판이 남고 이 문서의 복구 기록도 지운다', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  assert.equal(acct.write(profile({ topik: 4 }), (p) => ({ ...p, topik: 4 })), true);
  await acct.retry();
  assert.ok(await until(() => server.row.revision === 2));
  assert.equal(server.row.state.profile.topik, 4);
  assert.equal(server.row.state.consent.base, 0, '동의는 바뀌지 않는다');
  assert.equal(await acct.remove(), true);
  assert.equal(server.row.state, null); assert.equal(server.row.revision, 3);
  assert.equal(acct.snapshot().phase, 'none');
  assert.equal([...storage.data.keys()].filter((k) => k.includes(':draft:')).length, 0, '남은 초안이 없다');
  // 지운 뒤 다시 동의하면 base는 지금 판(3)이다.
  assert.equal(await acct.give({ profile: profile({ topik: 1 }), minor: false, lang: 'en' }), true);
  assert.equal(server.row.state.consent.base, 3);
  acct.close();
});

test('다른 곳에서 지웠으면 이 탭의 고침을 다시 보내지 않고 동의 전으로 돌린다(되살리지 않는다)', async () => {
  const server = fakeServer(), acct = make(server);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  server.row.state = null; server.row.revision = 2; // 다른 기기에서 지움
  acct.write(profile({ topik: 5 }), (p) => ({ ...p, topik: 5 }));
  await acct.retry();
  assert.ok(await until(() => acct.snapshot().deletedElsewhere === true), '지워졌다고 알린다');
  assert.equal(acct.snapshot().phase, 'none');
  assert.equal(server.row.state, null, '서버에 다시 생기지 않는다');
  const op = acct.takeOrphan();
  assert.equal(typeof op, 'function', '계정에 닿지 못한 고침을 앱에 넘긴다');
  assert.equal(op(profile()).topik, 5);
  assert.equal(acct.takeOrphan(), null, '한 번만 넘긴다');
  acct.close();
});

test('판 충돌이면 계정 것을 받고 마지막 동작 하나만 다시 적용한다', async () => {
  const server = fakeServer(), acct = make(server);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  // 다른 기기가 급수를 바꿈
  server.row.state = { ...server.row.state, profile: { ...server.row.state.profile, topik: 6 } }; server.row.revision = 2;
  const op = (p) => ({ ...p, docs: [...p.docs, { id: 'jj-ug-form', doneAt: '2026-11-22T12:00:00.000Z' }] });
  acct.write(op(profile()), op);
  await acct.retry();
  assert.ok(await until(() => server.row.revision === 3), '다시 적용해 저장');
  assert.equal(server.row.state.profile.topik, 6, '다른 기기의 급수를 지킨다');
  assert.deepEqual(server.row.state.profile.docs.map((d) => d.id), ['jj-ug-form'], '이 탭의 서류 표시를 더한다');
  acct.close();
});

test('서버가 아직이거나 꺼졌으면 paused: 앱은 탭 저장으로 계속 쓴다', async () => {
  const server = fakeServer(); server.setDown('PATH_STUDY_UNAVAILABLE');
  const acct = make(server);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'paused');
  assert.equal(await acct.give({ profile: profile(), minor: false, lang: 'ko' }), false, '확인 못 한 상태에서는 동의 저장을 하지 않는다');
  assert.throws(() => acct.write(profile()), /PATH_STUDY_NOT_CONSENTED/);
  acct.close();
});

test('동의 저장이 서버에 닿지 않으면 동의 초안을 남기지 않고 동의 전으로 돌린다: 다시 누를 수 있고, 거부하면 나중에도 보내지 않는다', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  await acct.open('acct-1');
  server.setDown('NETWORK');
  assert.equal(await acct.give({ profile: profile(), minor: true, lang: 'ko' }), false);
  assert.notEqual(acct.snapshot().phase, 'consented', '보내지 못한 동의로 동의한 상태가 되지 않는다');
  assert.equal(acct.snapshot().consent, null);
  assert.equal([...storage.data.keys()].filter((k) => k.includes(':draft:')).length, 0, '보내지 못한 동의 초안이 남지 않는다');
  server.setDown(null);
  await acct.retry();
  assert.equal(server.row.state, null, '연결이 돌아와도 거부했거나 다시 누르지 않은 동의는 올라가지 않는다');
  assert.ok(await until(() => acct.snapshot().phase === 'none'));
  assert.equal(await acct.give({ profile: profile(), minor: true, lang: 'ko' }), true, '다시 누르면 저장된다');
  assert.equal(server.row.revision, 1);
  acct.close();
});

test('판 충돌 때 마지막 동작을 문서 꼴로 다시 적용하고, 남은 초안을 고르면 그 초안으로 계정을 덮는다', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  // 다른 기기가 같은 동의로 고쳐 판이 올랐다.
  server.row.state = { ...server.row.state, profile: { ...server.row.state.profile, gradePct: 77 } }; server.row.revision = 2;
  // 앱의 마지막 동작은 탭 저장 꼴(v가 붙은 프로필)을 돌려준다.
  acct.write(profile({ topik: 6 }), (p) => normalizeProfile({ ...p, topik: 6, v: 1 }));
  await acct.retry();
  assert.ok(await until(() => server.row.revision === 3), '충돌 뒤 다시 적용해 저장한다');
  assert.deepEqual([server.row.state.profile.topik, server.row.state.profile.gradePct], [6, 77], '계정 것 위에 바뀐 칸만 얹는다');
  assert.ok(await until(() => ![...storage.data.keys()].some((k) => k.includes(':draft:'))), '다시 적용한 저장 뒤에는 옛 사본이 남지 않는다(다음에 열 때 고르라고 묻지 않는다)');
  acct.close();

  // 이 탭에 보내지 못한 초안을 남기고 닫는다. 그사이 다른 기기가 고친다.
  const tab = make(server, storage);
  await tab.open('acct-1');
  server.setDown('NETWORK');
  tab.write(profile({ topik: 2, gradePct: 77 }));
  await tab.retry();
  tab.close();
  server.setDown(null);
  server.row.state = { ...server.row.state, profile: { ...server.row.state.profile, fundsWon: 9000000 } }; server.row.revision = 4;
  const again = make(server, storage);
  await again.open('acct-1');
  assert.equal(again.snapshot().phase, 'choose', '기준 판이 달라 고르게 한다');
  assert.equal(again.snapshot().localDrafts.length, 1);
  assert.equal(await again.pickDraft(again.snapshot().localDrafts[0].id), true);
  assert.ok(await until(() => server.row.revision === 5), '고른 초안으로 계정을 덮는다');
  assert.equal(server.row.state.profile.topik, 2);
  assert.equal(again.snapshot().phase, 'consented');
  again.close();
});

test('동의 저장의 응답만 잃었으면 다시 열어 계정의 동의 문서를 확인하고 exists를 돌려준다', async () => {
  const server = fakeServer(), acct = make(server);
  await acct.open('acct-1');
  server.loseNextAck();
  assert.equal(await acct.give({ profile: profile(), minor: false, lang: 'ko' }), 'exists');
  assert.equal(server.row.revision, 1, '서버에는 한 번만 저장됐다');
  assert.equal(acct.snapshot().phase, 'consented');
  acct.close();
});

test('앞 저장 실패로 계정 상태를 모르는 채 다시 동의하면 먼저 다시 불러와 저장하고, 연달아 바꾼 고침은 판 충돌 뒤에도 모두 남는다', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  server.setDown('NETWORK');
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'paused');
  server.setDown(null);
  assert.equal(await acct.give({ profile: profile(), minor: false, lang: 'ko' }), true, '다시 불러온 뒤 저장한다');
  assert.equal(server.row.revision, 1);
  server.setDown('NETWORK');
  acct.write(profile({ topik: 1 }), (p) => ({ ...p, topik: 1 }));
  await acct.retry();
  acct.write(profile({ topik: 1, gradePct: 66 }), (p) => ({ ...p, gradePct: 66 }));
  await acct.retry();
  server.setDown(null);
  server.row.state = { ...server.row.state, profile: { ...server.row.state.profile, fundsWon: 7000000 } }; server.row.revision = 2;
  await acct.retry();
  assert.ok(await until(() => server.row.revision === 3), '충돌 뒤 다시 적용해 저장한다');
  assert.deepEqual([server.row.state.profile.topik, server.row.state.profile.gradePct, server.row.state.profile.fundsWon], [1, 66, 7000000], '두 고침 모두와 다른 기기의 고침이 남는다');
  acct.close();
});

test('지우는 동안 계정이 닫히면 지웠다고 하지 않고, 남은 초안에서 계정 것을 고르면 그 초안을 지우며, 판 번호 없이 오류만 남으면 error다', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  server.setDown('NETWORK');
  const pending = acct.remove();
  acct.close();
  assert.equal(await pending, false, '계정이 닫혔으면 지웠다고 하지 않는다');
  server.setDown(null);
  assert.notEqual(server.row.state, null, '서버 문서는 그대로다');

  const tab = make(server, storage);
  await tab.open('acct-1');
  server.setDown('NETWORK');
  tab.write(profile({ topik: 2 }));
  await tab.retry();
  tab.close();
  server.setDown(null);
  server.row.state = { ...server.row.state, profile: { ...server.row.state.profile, gradePct: 50 } }; server.row.revision = 2;
  const again = make(server, storage);
  await again.open('acct-1');
  assert.equal(again.snapshot().phase, 'choose');
  assert.equal(await again.useAccount(), true);
  assert.ok(await until(() => ![...storage.data.keys()].some((k) => k.includes(':draft:'))), '고르지 않은 초안을 지운다');
  again.close();
  const third = make(server, storage);
  await third.open('acct-1');
  assert.equal(third.snapshot().phase, 'consented', '다시 열 때 묻지 않는다');
  third.close();

  server.setDown('INTERNAL_ERROR');
  const broken = make(server, memoryStorage());
  await broken.open('acct-1');
  assert.equal(broken.snapshot().phase, 'error', '판 번호 없이 오류만 남으면 불러오는 중이 아니라 오류다');
  broken.close();
});

test('보내지 못함 표시는 한 번 실패하면 계정에 닿을 때까지 켜져 있고, 판 충돌을 스스로 푸는 동안에는 켜지지 않는다', async () => {
  const server = fakeServer(), acct = make(server);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  server.setDown('NETWORK');
  acct.write(profile({ topik: 2 }), (p) => ({ ...p, topik: 2 }));
  await acct.retry();
  assert.equal(acct.snapshot().sendFailed, true);
  acct.write(profile({ topik: 3 }), (p) => ({ ...p, topik: 3 }));
  assert.equal(acct.snapshot().sendFailed, true, '끊긴 채 이어 눌러도 꺼지지 않는다');
  server.setDown(null);
  await acct.retry();
  assert.ok(await until(() => server.row.state.profile.topik === 3));
  assert.equal(acct.snapshot().sendFailed, false, '계정에 닿으면 꺼진다');
  server.row.state = { ...server.row.state, profile: { ...server.row.state.profile, gradePct: 40 } }; server.row.revision++;
  acct.write(profile({ topik: 4, gradePct: 40 }), (p) => ({ ...p, topik: 4 }));
  await acct.retry();
  assert.ok(await until(() => server.row.state.profile.topik === 4), '판 충돌을 풀어 저장한다');
  assert.equal(acct.snapshot().sendFailed, false, '판 충돌은 보내지 못함으로 치지 않는다');
  acct.close();
});

const drafts = (storage) => [...storage.data.keys()].filter((k) => k.includes(':draft:'));
// 남은 초안의 「기준 판:급수」(같은 내용의 사본은 하나로 센다. 이어 보이는 초안은 동기화가 제 사본을 하나 더 둔다).
const draftLooks = (storage) => [...new Set(drafts(storage).map((k) => { const c = JSON.parse(storage.getItem(k)); return `${c.baseRevision}:${c.state?.profile?.topik}`; }))].sort();

test('옛 판 동의 문서는 outdated로 읽기만 되고, 다시 동의하면 지금 판 · 지금 판 번호 기준으로 저장한 뒤 고칠 수 있다', async () => {
  assert.ok(CONSENT_VERSION > MIN_CONSENT_VERSION, '옛 판이 있을 때 뜻이 있는 시험이다');
  const server = fakeServer(), acct = make(server);
  server.row.state = oldDoc({ topik: 4 }); server.row.revision = 2;
  await acct.open('acct-1');
  const sn = acct.snapshot();
  assert.equal(sn.phase, 'consented');
  assert.equal(sn.outdated, true);
  assert.equal(sn.profile.topik, 4, '계정 것을 읽을 수 있다');
  assert.throws(() => acct.write(profile({ topik: 5 })), /PATH_STUDY_RENEW_REQUIRED/);
  assert.equal(server.row.revision, 2, '고침을 보내지 않는다');
  assert.equal(await acct.renew({ minor: true, lang: 'mn' }), true);
  assert.equal(server.row.revision, 3);
  assert.deepEqual(server.row.state.consent, { v: CONSENT_VERSION, at: '2026-11-22T12:00:00.000Z', minor: true, guardian: true, lang: 'mn', base: 2 });
  assert.equal(server.row.state.profile.topik, 4, '조건은 계정 것 그대로다');
  assert.equal(acct.snapshot().outdated, false);
  assert.equal(acct.write(profile({ topik: 5 }), (p) => ({ ...p, topik: 5 })), true, '다시 동의한 뒤에는 고칠 수 있다');
  await acct.retry();
  assert.ok(await until(() => server.row.state.profile.topik === 5));
  assert.equal(server.row.state.consent.v, CONSENT_VERSION);
  acct.close();
});

test('다시 동의하는 사이 다른 기기가 먼저 다시 동의했으면 덮지 않고 exists, 응답만 잃었으면 true다', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  server.row.state = oldDoc(); server.row.revision = 1;
  await acct.open('acct-1');
  assert.equal(acct.snapshot().outdated, true);
  const other = { v: CONSENT_VERSION, at: '2026-11-23T09:00:00.000Z', minor: false, guardian: false, lang: 'en', base: 1 };
  server.row.state = createStudyDocument(server.row.state.profile, other); server.row.revision = 2;
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), 'exists');
  assert.deepEqual(server.row.state.consent, other, '다른 기기의 동의를 덮지 않는다');
  assert.equal(server.row.revision, 2);
  assert.deepEqual(acct.snapshot().consent, other);
  assert.equal(acct.snapshot().outdated, false);
  assert.deepEqual(drafts(storage), [], '보내지 못한 다시 동의 초안이 남지 않는다');
  acct.close();

  const lost = fakeServer(), tab = make(lost);
  lost.row.state = oldDoc(); lost.row.revision = 1;
  await tab.open('acct-1');
  lost.loseNextAck();
  assert.equal(await tab.renew({ minor: false, lang: 'ko' }), true, '이 탭이 보낸 동의가 계정에 있으면 받은 것이다');
  assert.equal(lost.row.revision, 2, '서버에는 한 번만 저장됐다');
  assert.equal(tab.snapshot().outdated, false);
  tab.close();
});

test('다시 동의가 서버에 닿지 않으면 false: 초안을 남기지 않고, 연결이 돌아와도 누르지 않은 다시 동의는 올라가지 않는다', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  server.row.state = oldDoc(); server.row.revision = 1;
  await acct.open('acct-1');
  server.setDown('NETWORK');
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), false);
  assert.deepEqual(drafts(storage), [], '보내지 못한 다시 동의 초안이 남지 않는다');
  server.setDown(null);
  await acct.retry();
  assert.ok(await until(() => acct.snapshot().phase === 'consented'));
  assert.equal(acct.snapshot().outdated, true, '옛 판 그대로 읽기만 된다');
  assert.equal(server.row.state.consent.v, MIN_CONSENT_VERSION);
  assert.equal(server.row.revision, 1);
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), true, '다시 누르면 저장된다');
  assert.equal(server.row.state.consent.base, 1);
  acct.close();
});

test('이 탭이 고친 사이 다른 곳에서 지웠다가 새로 동의했으면 그 고침을 올리지 않고 consentChanged로 알리며, 옛 동의의 초안도 남기지 않는다', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  // 다른 기기가 지우고(판 2) 새로 동의했다(판 3).
  const fresh = createStudyDocument(profile({ topik: 1 }), { v: CONSENT_VERSION, at: '2026-11-23T09:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 2 });
  server.row.state = fresh; server.row.revision = 3;
  acct.write(profile({ topik: 6 }), (p) => ({ ...p, topik: 6 }));
  await acct.retry();
  assert.ok(await until(() => acct.snapshot().consentChanged === true), '동의가 바뀌었다고 알린다');
  assert.equal(server.row.state.profile.topik, 1, '옛 동의로 한 고침은 계정에 올라가지 않는다');
  assert.equal(server.row.revision, 3);
  assert.equal(acct.snapshot().profile.topik, 1, '계정 것을 보인다');
  assert.equal(acct.snapshot().deletedElsewhere, false);
  assert.equal(acct.takeOrphan(), null, '지워진 것이 아니라 탭에 넘길 고침이 없다');
  assert.ok(await until(() => drafts(storage).length === 0), '옛 동의의 초안이 남지 않는다');
  acct.clearNotice();
  assert.equal(acct.snapshot().consentChanged, false);
  acct.close();
  const again = make(server, storage);
  await again.open('acct-1');
  assert.equal(again.snapshot().phase, 'consented', '다음에 열 때 옛 초안을 고르라고 묻지 않는다');
  again.close();
});

test('지워진 것을 알아보려고 계정 것을 받는 사이 한 번 더 고쳐도 두 고침이 모두 앱에 넘어간다(검수 path-study-orphan-b 후속)', async () => {
  const server = fakeServer(), acct = make(server);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  server.row.state = null; server.row.revision = 2; // 다른 기기에서 지움
  server.beforeNextLoad(() => { acct.write(profile({ topik: 5, gradePct: 70 }), (p) => ({ ...p, gradePct: 70 })); });
  acct.write(profile({ topik: 5 }), (p) => ({ ...p, topik: 5 }));
  await acct.retry();
  assert.ok(await until(() => acct.snapshot().deletedElsewhere === true), '지워졌다고 알린다');
  assert.equal(server.row.state, null, '서버에 다시 생기지 않는다');
  const op = acct.takeOrphan();
  assert.equal(typeof op, 'function');
  const kept = op(profile({ topik: 1, gradePct: 10 }));
  assert.deepEqual([kept.topik, kept.gradePct], [5, 70], '받는 중에 한 고침까지 모두 남는다');
  acct.close();
});

test('지워진 것을 알아보는 사이 다른 계정으로 바뀌면 앞 계정의 고침을 넘기지 않고 지워짐도 알리지 않는다(검수 path-study-orphan-b 후속)', async () => {
  const server = fakeServer(), acct = make(server);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  server.row.state = null; server.row.revision = 2; // 다른 기기에서 지움
  const release = server.holdLoad();
  acct.write(profile({ topik: 5 }), (p) => ({ ...p, topik: 5 }));
  void acct.retry();
  assert.ok(await until(() => server.held()), '계정 것을 받으러 갔다');
  server.switchAccount('acct-2');
  const opening = acct.open('acct-2');
  release();
  await opening;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(acct.takeOrphan(), null, '앞 계정의 고침을 넘기지 않는다');
  assert.equal(acct.snapshot().deletedElsewhere, false, '앞 계정의 지워짐을 알리지 않는다');
  assert.equal(acct.snapshot().phase, 'none', '새 계정은 동의 전이다');
  acct.close();
});

// 옛 앱(동의 판 1)이 이 기기에 남기고 가 올라가지 않은 초안. 동기화 엔진이 쓰는 초안 꼴 그대로 둔다.
const leaveDraft = (storage, id, baseRevision, state) => {
  const draftId = globalThis.crypto.randomUUID();
  storage.setItem(STUDY_CACHE_PREFIX + encodeURIComponent(id) + ':draft:' + draftId, JSON.stringify({ version: 1, accountId: id, draftId, createdAt: '2026-11-21T09:00:00.000Z', baseRevision, state, pending: true }));
};

test('옛 앱이 남긴 옛 판 동의 초안은 다시 동의 없이 보내지 않고(다시 시도 포함), 다시 동의하면 보이던 조건 그대로 지금 판으로 저장한다(검수 GA2 · A1)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 2;
  leaveDraft(storage, 'acct-1', 2, oldDoc({ topik: 5 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  await acct.retry();
  await new Promise((r) => setTimeout(r, 450)); // 동기화가 스스로 보내는 때(400ms)도 지난다
  assert.ok(!server.calls.includes('pathSave'), '옛 판 문서는 서버로 보내지도 않는다');
  assert.equal(server.row.revision, 2);
  const sn = acct.snapshot();
  assert.equal(sn.phase, 'consented');
  assert.equal(sn.outdated, true, '다시 동의하기 전에는 읽기만 된다');
  assert.equal(sn.profile.topik, 5, '이 기기에 남은 고침을 이어 보인다');
  assert.equal(sn.sendFailed, false, '끊긴 것으로 알리지 않는다');
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), true);
  assert.equal(server.row.revision, 3);
  assert.equal(server.row.state.consent.v, CONSENT_VERSION);
  assert.equal(server.row.state.consent.base, 2);
  assert.equal(server.row.state.profile.topik, 5, '다시 동의할 때 보이던 조건 그대로 저장한다');
  assert.deepEqual(drafts(storage), [], '옛 초안이 남지 않는다');
  acct.close();
});

test('다시 동의를 누른 뒤 계정 것을 다시 보는 사이 다른 계정으로 바뀌면, 그 계정에 앞 계정의 답을 쓰지 않는다(검수 GA1 · A3)', async () => {
  const server = fakeServer(), acct = make(server);
  server.row.state = oldDoc(); server.row.revision = 1;
  server.setDown('NETWORK');
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'paused');
  server.setDown(null);
  const release = server.holdLoad();
  const renewing = acct.renew({ minor: true, lang: 'en' });
  assert.ok(await until(() => server.held()), '계정 것을 다시 보러 갔다');
  server.switchAccount('acct-2'); server.row.state = oldDoc({ topik: 2 }); server.row.revision = 4;
  await acct.open('acct-2');
  assert.equal(acct.snapshot().outdated, true);
  release();
  assert.equal(await renewing, false, '앞 계정에서 누른 다시 동의는 끝나지 않는다');
  assert.equal(server.row.revision, 4, '바뀐 계정에 아무것도 쓰지 않는다');
  assert.equal(server.row.state.consent.v, MIN_CONSENT_VERSION);
  assert.equal(acct.snapshot().outdated, true, '바뀐 계정은 스스로 다시 동의할 때까지 읽기만 된다');
  acct.close();
});

test('처음 동의도 계정 것을 다시 보는 사이 다른 계정으로 바뀌면 그 계정에 앞 계정의 조건과 답을 쓰지 않는다', async () => {
  const server = fakeServer(), acct = make(server);
  server.setDown('NETWORK');
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'paused');
  server.setDown(null);
  const release = server.holdLoad();
  const giving = acct.give({ profile: profile({ topik: 6 }), minor: true, lang: 'en' });
  assert.ok(await until(() => server.held()));
  server.switchAccount('acct-2');
  await acct.open('acct-2');
  assert.equal(acct.snapshot().phase, 'none');
  release();
  assert.equal(await giving, false);
  assert.equal(server.row.state, null, '바뀐 계정에 동의 문서가 생기지 않는다');
  assert.equal(server.row.revision, 0);
  assert.equal(acct.snapshot().phase, 'none');
  acct.close();
});

test('다시 동의를 보내는 동안에는 서버가 받을 때까지 읽기만 된다: 그사이 고친 것이 응답을 잃은 뒤의 정리에 함께 사라지지 않는다(검수 GA4 · A5)', async () => {
  const server = fakeServer(), acct = make(server);
  server.row.state = oldDoc(); server.row.revision = 1;
  await acct.open('acct-1');
  const release = server.holdSave();
  const renewing = acct.renew({ minor: false, lang: 'ko' });
  assert.ok(await until(() => server.held()), '다시 동의를 보내는 중이다');
  assert.equal(acct.snapshot().outdated, true, '서버가 받기 전에는 다시 동의 전처럼 보인다');
  assert.throws(() => acct.write(profile({ topik: 6 }), (p) => ({ ...p, topik: 6 })), /PATH_STUDY_RENEW_REQUIRED/);
  server.loseNextAck();
  release();
  assert.equal(await renewing, true, '응답만 잃었으면 다시 열어 확인하고 받은 것으로 본다');
  assert.equal(acct.snapshot().outdated, false);
  assert.equal(acct.write(profile({ topik: 6 }), (p) => ({ ...p, topik: 6 })), true, '받은 뒤에는 고칠 수 있다');
  await acct.retry();
  assert.ok(await until(() => server.row.state.profile.topik === 6));
  acct.close();
});

// 운영 서버는 붙잡혀 있던 앞 계정의 저장을 앞 계정 행에 받거나(닿음), 끊기면 받지 않는다(끊김). 어느 쪽이든 바뀐 계정에는 쓰지 않는다.
for (const landed of [true, false]) {
  test(`다시 동의를 보내는 사이 다른 계정으로 바뀌면 그 답을 받지 않고 바뀐 계정에 쓰지 않으며 앞 계정에 다시 동의 초안을 남기지 않는다: ${landed ? '앞 계정 행에 닿은 다시 동의는 그 계정을 다시 열 때 그대로 쓴다' : '닿지 않은 다시 동의는 다시 열어도 학생 모르게 보내지 않는다'}(검수 GA5 · A4, 끝 판 카본 B2)`, async () => {
    // 같은 탭이 다시 여는 것이라 보낸 동의의 기록을 함께 쓴다(sent).
    const server = fakeServer(), storage = memoryStorage(), sent = new Map();
    const acct = createStudyAccount({ request: server.request, storage, now: NOW, sent });
    server.row.state = oldDoc(); server.row.revision = 1;
    await acct.open('acct-1');
    const release = server.holdSave();
    if (!landed) server.failNextSave('NETWORK');
    const renewing = acct.renew({ minor: false, lang: 'ko' });
    assert.ok(await until(() => server.held()));
    server.switchAccount('acct-2');
    await acct.open('acct-2');
    release();
    assert.equal(await renewing, false, '앞 계정에서 누른 다시 동의의 답은 받지 않는다');
    assert.deepEqual([server.row.revision, server.row.state], [0, null], '바뀐 계정에는 아무것도 쓰지 않는다');
    assert.equal(acct.snapshot().phase, 'none', '바뀐 계정은 동의 전이다');
    assert.deepEqual(drafts(storage).filter((k) => k.includes('acct-1')), [], '앞 계정의 다시 동의 초안이 남지 않는다');
    acct.close();
    server.switchAccount('acct-1');
    assert.equal(server.row.revision, landed ? 2 : 1, landed ? '앞 계정 행에 닿았다' : '앞 계정 행에도 닿지 않았다');
    if (landed) {
      // 닿은 다시 동의 밑에 고르지 않은 옛 판 초안(다른 조건)이 남았다. 보낸 기록이 없는 탭이면 「동의가 바뀌어 올리지 못했다」고 알린다(대조, 끝 판 카본 A3).
      leaveDraft(storage, 'acct-1', 1, oldDoc({ topik: 4 }));
      const stranger = make(server, storage);
      await stranger.open('acct-1');
      assert.equal(stranger.snapshot().consentChanged, true, '보낸 기록이 없으면 알린다');
      stranger.close();
      leaveDraft(storage, 'acct-1', 1, oldDoc({ topik: 4 }));
    }
    const again = createStudyAccount({ request: server.request, storage, now: NOW, sent });
    await again.open('acct-1');
    assert.equal(again.snapshot().phase, 'consented');
    assert.equal(again.snapshot().outdated, !landed, landed ? '닿은 다시 동의를 다시 묻지 않는다' : '다시 열면 옛 판 그대로 읽기만 된다');
    assert.equal(again.snapshot().consentChanged, false, '이 탭이 보낸 다시 동의라 「동의가 바뀌었다」고 알리지 않는다');
    if (landed) assert.deepEqual(drafts(storage), [], '고르지 않은 옛 판 초안은 치운다');
    await again.retry();
    assert.equal(server.row.revision, landed ? 2 : 1, '누르지 않은 다시 동의를 보내지 않는다');
    assert.equal(server.row.state.consent.v, landed ? CONSENT_VERSION : MIN_CONSENT_VERSION);
    again.close();
  });

  test(`보통 고침을 보내는 사이 다른 계정으로 바뀌면 바뀐 계정에 쓰지 않는다: ${landed ? '앞 계정 행에 닿은 고침은 다시 열 때 그대로 보이고 고르라고 묻지 않는다' : '끊긴 고침은 앞 계정의 초안으로 남아 그 계정을 다시 열 때 이어 보낸다'}(끝 판 카본 B2)`, async () => {
    const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
    server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 1;
    await acct.open('acct-1');
    const release = server.holdSave();
    if (!landed) server.failNextSave('NETWORK');
    const up = (p) => ({ ...p, topik: 5 });
    acct.write(up(acct.snapshot().profile), up);
    void acct.retry();
    assert.ok(await until(() => server.held()), '고침을 보내는 중이다');
    server.switchAccount('acct-2');
    await acct.open('acct-2');
    release();
    await until(() => !server.held());
    await new Promise((r) => setTimeout(r, 30));
    assert.deepEqual([server.row.revision, server.row.state], [0, null], '바뀐 계정에는 쓰지 않는다');
    acct.close();
    server.switchAccount('acct-1');
    assert.equal(server.row.revision, landed ? 2 : 1);
    const again = make(server, storage);
    await again.open('acct-1');
    assert.ok(await until(() => server.row.revision === 2 && !again.snapshot().pending && again.snapshot().phase === 'consented'), landed ? '닿은 고침을 그대로 쓴다' : '남은 초안 하나가 계정 판 위라 이어 보낸다');
    assert.equal(server.row.state.profile.topik, 5);
    assert.equal(again.snapshot().profile.topik, 5);
    assert.ok(await until(() => drafts(storage).length === 0), '남은 초안이 없다');
    again.close();
  });
}

test('동의가 바뀐 것을 알아보려고 계정 것을 받는 사이 한 번 더 고쳐도, 옛 동의로 한 고침을 새 동의 위에 다시 쓰지 않는다(검수 GA3)', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  const fresh = createStudyDocument(profile({ topik: 1 }), { v: CONSENT_VERSION, at: '2026-11-23T09:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 2 });
  server.row.state = fresh; server.row.revision = 3; // 다른 기기가 지우고(판 2) 새로 동의했다(판 3)
  server.beforeNextLoad(() => { acct.write(profile({ topik: 6, gradePct: 70 }), (p) => ({ ...p, gradePct: 70 })); });
  acct.write(profile({ topik: 6 }), (p) => ({ ...p, topik: 6 }));
  await acct.retry();
  assert.ok(await until(() => acct.snapshot().consentChanged === true), '동의가 바뀌었다고 알린다');
  await new Promise((r) => setTimeout(r, 450));
  assert.equal(server.row.revision, 3, '두 고침 모두 계정에 올라가지 않는다');
  assert.deepEqual(server.row.state, fresh);
  assert.equal(acct.snapshot().profile.topik, 1, '계정 것을 보인다');
  assert.ok(await until(() => drafts(storage).length === 0), '옛 동의의 초안이 남지 않는다');
  acct.close();
});

// 다시 동의 · 처음 동의를 보내다 새로고침으로 끊기면 그 동의 초안이 저장소에 남는다(기준 판 = 동의의 base).
const consentDoc = (base, patch = {}) => createStudyDocument(profile(patch), { v: CONSENT_VERSION, at: '2026-11-22T12:00:00.000Z', minor: false, guardian: false, lang: 'ko', base });

test('다시 동의를 보내다 새로고침으로 끊기면 서버에 닿지 않은 동의는 이어 보내지 않고 다시 묻고, 닿은 동의는 고르라고 묻지 않고 그대로 쓴다(검수 GA5 · A4)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc(); server.row.revision = 1;
  leaveDraft(storage, 'acct-1', 1, consentDoc(1));
  const acct = make(server, storage);
  await acct.open('acct-1');
  await acct.retry();
  await new Promise((r) => setTimeout(r, 450)); // 동기화가 스스로 보내는 때(400ms)도 지난다
  assert.ok(!server.calls.includes('pathSave'), '결과를 보지 못한 다시 동의를 학생 모르게 보내지 않는다');
  assert.equal(server.row.revision, 1);
  assert.equal(acct.snapshot().phase, 'consented');
  assert.equal(acct.snapshot().outdated, true, '다시 동의를 다시 묻는다');
  assert.deepEqual(drafts(storage), []);
  acct.close();

  const done = fakeServer(), kept = memoryStorage(), sent = consentDoc(1);
  done.row.state = sent; done.row.revision = 2; // 서버가 받은 뒤, 응답을 보기 전에 새로고침했다
  leaveDraft(kept, 'acct-1', 1, sent);
  const tab = make(done, kept);
  await tab.open('acct-1');
  assert.equal(tab.snapshot().phase, 'consented', '이미 받은 동의를 고르라고 묻지 않는다');
  assert.equal(tab.snapshot().outdated, false);
  assert.equal(tab.snapshot().consentChanged, false);
  assert.deepEqual(drafts(kept), []);
  tab.close();
});

test('처음 동의를 보내다 새로고침으로 끊기면 다시 열어도 학생 모르게 보내지 않고 동의 전으로 다시 묻는다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  leaveDraft(storage, 'acct-1', 0, consentDoc(0));
  const acct = make(server, storage);
  await acct.open('acct-1');
  await acct.retry();
  await new Promise((r) => setTimeout(r, 450));
  assert.ok(!server.calls.includes('pathSave'));
  assert.equal(server.row.revision, 0);
  assert.equal(acct.snapshot().phase, 'none');
  assert.deepEqual(drafts(storage), []);
  acct.close();
});

test('다시 동의가 끊겨 실패해도 옛 앱이 남긴 고침은 잃지 않는다: 다시 열면 그 조건이 보이고, 다시 누르면 그대로 저장된다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 2;
  leaveDraft(storage, 'acct-1', 2, oldDoc({ topik: 5 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().profile.topik, 5);
  server.setDown('NETWORK');
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), false);
  assert.equal(server.row.revision, 2, '끊긴 다시 동의는 올라가지 않았다');
  server.setDown(null);
  // 앱을 다시 열지 않고 연결이 돌아온 뒤 다시 눌러도 그 고침 위에 다시 동의한다.
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), true);
  assert.equal(server.row.revision, 3);
  assert.equal(server.row.state.profile.topik, 5, '옛 앱이 남긴 고침이 들어간다');
  assert.equal(acct.snapshot().outdated, false);
  assert.deepEqual(drafts(storage), []);
  acct.close();

  // 다시 열어도 같다.
  const again = fakeServer(), kept = memoryStorage();
  again.row.state = oldDoc({ topik: 3 }); again.row.revision = 2;
  leaveDraft(kept, 'acct-1', 2, oldDoc({ topik: 5 }));
  const tab = make(again, kept);
  await tab.open('acct-1');
  again.setDown('NETWORK');
  assert.equal(await tab.renew({ minor: false, lang: 'ko' }), false);
  again.setDown(null);
  await tab.open('acct-1');
  assert.equal(tab.snapshot().outdated, true);
  assert.equal(tab.snapshot().profile.topik, 5, '옛 앱이 남긴 고침이 다시 보인다');
  assert.equal(again.row.revision, 2);
  tab.close();
});

test('끊긴 채 열려 고르기를 기다리던 초안이 하나고 계정과 같은 판 위의 고침이면, 다시 시도했을 때 고르지 않고 이어 보낸다(설계 P1-6)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  const consent = { v: CONSENT_VERSION, at: '2026-11-22T12:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 0 };
  server.row.state = createStudyDocument(profile({ topik: 2 }), consent); server.row.revision = 1;
  leaveDraft(storage, 'acct-1', 1, createStudyDocument(profile({ topik: 6 }), consent));
  const acct = make(server, storage);
  server.setDown('NETWORK');
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'choose', '계정 것을 모르는 동안에는 고르기를 기다린다');
  server.setDown(null);
  await acct.retry();
  assert.equal(acct.snapshot().phase, 'consented');
  assert.equal(acct.snapshot().profile.topik, 6);
  assert.ok(await until(() => server.row.state.profile.topik === 6), '남은 고침이 올라간다');
  assert.equal(server.row.revision, 2);
  acct.close();
});

test('처음 동의를 보내는 동안에는 서버가 받을 때까지 동의 전으로 보이고 계정에 쓰지 않는다: 끊긴 동의 초안에 그사이 고침이 섞여 함께 지워지지 않는다(2회차 GA1)', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  await acct.open('acct-1');
  const release = server.holdSave();
  const giving = acct.give({ profile: profile({ topik: 3 }), minor: false, lang: 'ko' });
  assert.ok(await until(() => server.held()));
  assert.equal(acct.snapshot().phase, 'none', '앱은 그사이 고침을 탭에 둔다');
  assert.equal(acct.snapshot().profile, null);
  assert.equal(acct.snapshot().consent, null);
  assert.throws(() => acct.write(profile({ topik: 6 }), (p) => ({ ...p, topik: 6 })), /PATH_STUDY_NOT_CONSENTED/);
  assert.deepEqual(drafts(storage).map((k) => JSON.parse(storage.getItem(k)).state.profile.topik), [3], '동의 초안에는 동의할 때 보인 조건만 있다');
  release();
  assert.equal(await giving, true);
  assert.equal(acct.snapshot().phase, 'consented');
  assert.equal(acct.write(profile({ topik: 6 }), (p) => ({ ...p, topik: 6 })), true, '받은 뒤에는 고칠 수 있다');
  await acct.retry();
  assert.equal(server.row.state.profile.topik, 6);
  assert.deepEqual(drafts(storage), []);
  acct.close();
});

test('보내지 못한 동의를 확인하려고 다시 여는 사이 같은 계정에서 또 동의를 누르면, 앞의 것은 서버가 아직 받지 않은 그 동의를 받은 것으로 알리지 않는다(2회차 GA2)', async () => {
  const twice = async (row, first, second) => {
    const server = fakeServer(), acct = make(server);
    Object.assign(server.row, row);
    await acct.open('acct-1');
    // 보내기 전 계정 것을 맞추는 받기는 그대로 두고, 보내지 못한 뒤 확인하러 다시 여는 받기만 붙잡는다.
    let releaseLoad = null;
    server.failNextSave('NETWORK', () => { releaseLoad = server.holdLoad(); });
    const one = first(acct);
    assert.ok(await until(() => server.held()), '끊긴 뒤 계정 것을 다시 받는 중이다');
    await acct.open('acct-1');
    const releaseSave = server.holdSave();
    const two = second(acct);
    assert.ok(await until(() => server.calls.filter((c) => c === 'pathSave').length === 2), '두 번째 동의를 보내는 중이다');
    releaseLoad();
    assert.equal(await one, false, '서버가 받지 않은 동의로 판정하지 않는다');
    assert.equal(server.row.revision, row.revision, '아직 아무것도 올라가지 않았다');
    releaseSave();
    assert.equal(await two, true, '두 번째 동의는 제대로 올라간다');
    assert.equal(server.row.state.consent.lang, 'en');
    assert.equal(acct.snapshot().phase, 'consented');
    assert.equal(acct.snapshot().outdated, false);
    acct.close();
  };
  await twice({ revision: 1, state: oldDoc() }, (a) => a.renew({ minor: false, lang: 'ko' }), (a) => a.renew({ minor: false, lang: 'en' }));
  await twice({ revision: 0, state: null }, (a) => a.give({ profile: profile(), minor: false, lang: 'ko' }), (a) => a.give({ profile: profile(), minor: false, lang: 'en' }));
});

test('옛 앱이 처음 동의를 보내는 사이 고친 채 남긴 초안은 지우지 않고 고르게 하며, 고르면 그 조건 위에 다시 동의한다(2회차 GA1)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 1;
  leaveDraft(storage, 'acct-1', 0, oldDoc({ topik: 6 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'choose', '계정이 받은 동의 뒤의 고침이라 말없이 지우지 않는다');
  await acct.pickDraft(acct.snapshot().localDrafts[0].id);
  await new Promise((r) => setTimeout(r, 450));
  assert.equal(server.row.revision, 1, '다시 동의하기 전에는 보내지 않는다');
  assert.equal(acct.snapshot().outdated, true);
  assert.equal(acct.snapshot().profile.topik, 6);
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), true);
  assert.equal(server.row.state.profile.topik, 6);
  assert.equal(server.row.state.consent.v, CONSENT_VERSION);
  assert.deepEqual(drafts(storage), []);
  acct.close();
});

test('동의도 조건도 계정 것과 같은 초안(응답만 잃은 저장)은 고르라고 묻지 않고 지운다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  for (const [doc, base, revision] of [[oldDoc({ topik: 3 }), 0, 1], [createStudyDocument(profile({ topik: 4 }), consentDoc(0).consent), 3, 4]]) {
    server.row.state = doc; server.row.revision = revision;
    leaveDraft(storage, 'acct-1', base, doc);
    const acct = make(server, storage);
    await acct.open('acct-1');
    assert.equal(acct.snapshot().phase, 'consented');
    assert.equal(acct.snapshot().consentChanged, false);
    assert.deepEqual(drafts(storage), []);
    assert.equal(server.row.revision, revision, '같은 것을 또 보내지 않는다');
    acct.close();
  }
});

test('다른 기기가 먼저 다시 동의했으면 옛 동의로 한 고침을 고르게 하지 않고 지우며, 계정 조건과 달랐을 때만 알린다', async () => {
  for (const [label, topik, lost] of [['다른 조건', 5, true], ['같은 조건', 1, false]]) {
    const server = fakeServer(), storage = memoryStorage();
    const other = createStudyDocument(profile({ topik: 1 }), { v: CONSENT_VERSION, at: '2026-11-23T09:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 2 });
    server.row.state = other; server.row.revision = 3;
    leaveDraft(storage, 'acct-1', 2, oldDoc({ topik }));
    const acct = make(server, storage);
    await acct.open('acct-1');
    assert.equal(acct.snapshot().phase, 'consented', label + ': 고르라고 묻지 않는다');
    assert.equal(acct.snapshot().outdated, false, label);
    assert.equal(acct.snapshot().profile.topik, 1, label + ': 계정 것을 보인다');
    assert.equal(acct.snapshot().consentChanged, lost, label);
    await acct.retry();
    assert.deepEqual(server.row.state, other, label);
    assert.equal(server.row.revision, 3, label);
    assert.deepEqual(drafts(storage), [], label);
    acct.close();
  }
});

test('되돌릴 동작 없이 고친 것도 동의가 바뀌었으면 올리지 않고 알리며, 옛 동의의 초안을 남기지 않는다(검수 GA6 · A2)', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  const fresh = createStudyDocument(profile({ topik: 1 }), { v: CONSENT_VERSION, at: '2026-11-23T09:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 2 });
  server.row.state = fresh; server.row.revision = 3;
  acct.write(profile({ topik: 6 }));
  await acct.retry();
  assert.ok(await until(() => acct.snapshot().consentChanged === true), '동의가 바뀌었다고 알린다');
  assert.equal(server.row.revision, 3);
  assert.ok(await until(() => drafts(storage).length === 0), '옛 동의의 초안이 남지 않는다');
  acct.close();
  const again = make(server, storage);
  await again.open('acct-1');
  assert.equal(again.snapshot().phase, 'consented', '다음에 열 때 옛 초안을 고르라고 묻지 않는다');
  again.close();
});

// 아래는 무작위 순서 시험(기기 여럿 · 끊김 · 응답 유실 · 새로고침을 섞어 돌림)이 찾은 길을 같은 순서로 재현한 것이다.

test('고른 초안을 계정 판 위로 옮기다 끊기면 풀지 못한 채 두고, 연결이 돌아오면 다시 시도가 그 초안을 올린다(앞서 줄 선 받기가 계정 것을 받아 와도)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 3;
  leaveDraft(storage, 'acct-1', 2, consentDoc(0, { topik: 6 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'choose');
  const id = acct.snapshot().localDrafts[0].id;
  // 다시 시도의 받기를 붙잡아 둔 채 초안을 고르고 한 번 더 다시 시도한다: 고른 초안 확인 → 받기 → 옮기기 차례로 줄을 선다.
  const release = server.holdLoad();
  const first = acct.retry();
  assert.ok(await until(() => server.held()));
  const picked = acct.pickDraft(id);
  const second = acct.retry();
  await new Promise((r) => setTimeout(r, 10));
  // 고른 초안을 확인하는 받기와 그 뒤의 받기는 계정 것을 받아 오고, 옮기기부터 끊긴다.
  server.beforeNextLoad(() => server.beforeNextLoad(() => server.setDown('NETWORK')));
  release();
  await Promise.all([first, picked, second]);
  assert.ok(await until(() => acct.snapshot().error?.code === 'NETWORK'));
  assert.equal(server.row.revision, 3, '아직 올라가지 않았다');
  server.setDown(null);
  await acct.retry();
  assert.ok(await until(() => server.row.revision === 4), '다시 시도가 고른 초안을 계정의 지금 판 위로 옮겨 올린다');
  assert.equal(server.row.state.profile.topik, 6);
  acct.close();
});

test('「계정 것 쓰기」 뒤에 동기화 줄에 다른 일이 남아 있어도 버린 초안을 바로 치운다: 다시 열 때 또 고르게 하지 않는다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 3;
  leaveDraft(storage, 'acct-1', 2, consentDoc(0, { topik: 6 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'choose');
  const releaseAccount = server.holdLoad();
  const used = acct.useAccount();
  assert.ok(await until(() => server.held()));
  const retried = acct.retry();
  await new Promise((r) => setTimeout(r, 10));
  let releaseRetry = null;
  server.beforeNextLoad(() => { releaseRetry = server.holdLoad(); });
  releaseAccount();
  assert.equal(await used, true);
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(drafts(storage), [], '동기화가 바빠도 버린 초안을 치운다');
  releaseRetry?.();
  await retried;
  acct.close();
  const again = make(server, storage);
  await again.open('acct-1');
  assert.equal(again.snapshot().phase, 'consented', '다시 열어도 고르라고 묻지 않는다');
  assert.equal(again.snapshot().consentChanged, false);
  again.close();
});

test('다시 동의가 계정에 닿으면 고르지 않은 옛 판 초안을 치운다: 다시 열 때 「동의가 바뀌었다」고 잘못 알리지 않는다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 1;
  leaveDraft(storage, 'acct-1', 1, oldDoc({ topik: 5 }));
  leaveDraft(storage, 'acct-1', 1, oldDoc({ topik: 6 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'choose');
  assert.equal(acct.snapshot().localDrafts.length, 2);
  assert.equal(await acct.pickDraft(acct.snapshot().localDrafts[0].id), true);
  assert.ok(await until(() => acct.snapshot().phase === 'consented' && acct.snapshot().outdated));
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), true);
  assert.equal(server.row.state.consent.v, CONSENT_VERSION);
  assert.deepEqual(drafts(storage), [], '고르지 않은 옛 판 초안도 남기지 않는다');
  assert.equal(acct.snapshot().localDrafts.length, 0, '치운 옛 판 초안은 남은 초안 목록에서도 내려, 로그아웃할 때 묻지 않는다');
  acct.close();
  const again = make(server, storage);
  await again.open('acct-1');
  assert.equal(again.snapshot().phase, 'consented');
  assert.equal(again.snapshot().consentChanged, false, '이 탭이 다시 동의한 것을 다른 곳의 일로 알리지 않는다');
  again.close();
});

test('남은 초안 고르기를 처리하는 동안에는 고르기 화면에 두고 고침을 받지 않는다: 늦게 닿은 「계정 것 쓰기」가 그사이 고친 것을 덮지 않게', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 3;
  // 계정 것과 같은 초안(응답만 잃은 저장): 열기가 계정 것을 받은 뒤 말없이 지운다.
  leaveDraft(storage, 'acct-1', 2, consentDoc(0, { topik: 3 }));
  const acct = make(server, storage);
  const releaseOpen = server.holdLoad();
  const opened = acct.open('acct-1');
  assert.ok(await until(() => server.held()));
  assert.equal(acct.snapshot().phase, 'choose', '계정 것을 받기 전에는 남은 초안이 있어 고르기로 보인다');
  const retried = acct.retry();
  await new Promise((r) => setTimeout(r, 10));
  const used = acct.useAccount();
  let releaseRetry = null;
  server.beforeNextLoad(() => { releaseRetry = server.holdLoad(); });
  releaseOpen();
  assert.ok(await until(() => releaseRetry !== null && server.held()), '「계정 것 쓰기」 앞의 받기가 붙잡혀 있다');
  // 열기가 같은 초안을 지워 고를 것이 없어졌어도, 고른 것을 처리하기 전에는 고치지 못한다.
  assert.equal(acct.snapshot().phase, 'choose');
  assert.throws(() => acct.write(profile({ topik: 6 })), /PATH_STUDY_NOT_CONSENTED/);
  releaseRetry();
  assert.equal(await used, true);
  await Promise.all([retried, opened]);
  assert.equal(acct.snapshot().phase, 'consented');
  assert.equal(acct.write(profile({ topik: 6 })), true);
  assert.ok(await until(() => server.row.revision === 4 && server.row.state.profile.topik === 6), '고르기가 끝난 뒤의 고침은 올라간다');
  acct.close();
});

test('남은 초안을 고르는 동안에는 다시 동의를 받지 않고, 동의 기준 판이 초안 기준 판보다 앞선 초안은 끊긴 동의로 보고 열 때 지운다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 8;
  leaveDraft(storage, 'acct-1', 7, oldDoc({ topik: 6 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'choose');
  const release = server.holdLoad();
  const picked = acct.pickDraft(acct.snapshot().localDrafts[0].id);
  assert.ok(await until(() => server.held()));
  // 고른 것을 처리하는 동안(받기가 붙잡혀 있다) 기다리지 않고 바로 false다.
  const during = await Promise.race([acct.renew({ minor: false, lang: 'ko' }), new Promise((r) => setTimeout(() => r('기다림'), 500))]);
  assert.equal(during, false, '고른 초안이 계정 판 위로 옮겨지기 전에는 동의를 얹지 않는다');
  release();
  assert.equal(await picked, true);
  acct.close();

  // 옮겨지기 전 문서에 얹힌 동의 초안(동의 기준 판 8, 초안 기준 판 7)이 남아 있으면 열 때 지운다.
  const odd = memoryStorage();
  leaveDraft(odd, 'acct-1', 7, consentDoc(8, { topik: 6 }));
  const again = make(server, odd);
  await again.open('acct-1');
  assert.deepEqual(drafts(odd), []);
  assert.equal(again.snapshot().phase, 'consented');
  assert.equal(again.snapshot().outdated, true, '계정의 옛 판 문서가 보이고 다시 동의를 기다린다');
  assert.equal(server.row.revision, 8, '학생 모르게 동의를 올리지 않는다');
  again.close();
});

test('지우는 동안 생긴 판 충돌에는 고른 초안을 올리지 않고, 지우지 못하면 학생이 다시 시도하지 않아도 그 뒤에 이어 올린다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 3;
  leaveDraft(storage, 'acct-1', 2, consentDoc(0, { topik: 6 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'choose');
  // 고른 초안을 확인하는 받기를 붙잡은 사이 지우기를 누른다: 지우기는 그 뒤에 줄을 서고, 받기가 판 충돌을 낸다.
  const release = server.holdLoad();
  const picked = acct.pickDraft(acct.snapshot().localDrafts[0].id);
  assert.ok(await until(() => server.held()));
  const removed = acct.remove();
  await new Promise((r) => setTimeout(r, 10));
  release();
  assert.equal(await picked, true);
  assert.equal(await removed, false, '판 충돌을 쥔 채로는 지우지 못했다고 답한다');
  assert.ok(server.row.state, '계정 문서는 그대로다');
  assert.ok(await until(() => server.row.revision === 4 && server.row.state?.profile.topik === 6), '지우지 못한 뒤에는 고른 초안을 이어 올린다');
  assert.ok(await until(() => acct.snapshot().pending === false && acct.snapshot().error === null));
  acct.close();
});

test('응답만 잃고 이미 올라간 고침은 판 충돌을 푼 뒤 복구 사본으로 남기지 않는다: 그 뒤 계정이 바뀌어도 다음 열기에서 거짓으로 알리지 않는다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 1;
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'consented');
  server.loseNextAck();
  acct.write(profile({ topik: 6 }));
  await acct.retry();
  assert.equal(server.row.revision, 2, '고침은 계정에 닿았지만 응답을 잃었다');
  assert.equal(acct.snapshot().pending, true);
  // 응답을 모르는 채 지우기를 누르면 판 충돌(계정 판 2, 이 탭이 아는 판 1)이 나고 계정 것을 받는다.
  assert.equal(await acct.remove(), false);
  assert.ok(await until(() => acct.snapshot().pending === false && acct.snapshot().error === null));
  assert.equal(acct.snapshot().profile.topik, 6);
  assert.deepEqual(drafts(storage), [], '계정 것과 똑같은 복구 사본을 남기지 않는다');
  acct.close();
  // 다른 기기가 계정을 지우고 새로 동의했다(지운 판 3, 새 동의 판 4).
  server.row.state = consentDoc(3, { topik: 4 }); server.row.revision = 4;
  const again = make(server, storage);
  await again.open('acct-1');
  assert.equal(again.snapshot().phase, 'consented');
  assert.equal(again.snapshot().consentChanged, false, '이 탭에는 올리지 못한 고침이 없었다');
  assert.equal(again.snapshot().deletedElsewhere, false);
  again.close();
});

test('판 충돌을 풀려고 계정 것을 받는 사이 같은 계정을 다시 열어도, 새로 연 쪽의 충돌은 앞의 응답을 기다리지 않고 푼다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 1;
  const acct = make(server, storage);
  await acct.open('acct-1');
  // 다른 기기가 먼저 고쳤다.
  server.row.state = consentDoc(0, { topik: 4 }); server.row.revision = 2;
  const release = server.holdLoad();
  acct.write(profile({ topik: 6 }));
  const first = acct.retry();
  assert.ok(await until(() => server.held()), '판 충돌을 풀려고 계정 것을 받는 중이다');
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'choose', '올리지 못한 고침이 남아 고르게 한다');
  assert.equal(await acct.pickDraft(acct.snapshot().localDrafts[0].id), true);
  assert.ok(await until(() => server.row.revision === 3), '앞 세대의 풀기가 응답을 기다려도 새로 연 쪽의 충돌을 푼다');
  assert.equal(server.row.state.profile.topik, 6);
  release();
  await first;
  assert.ok(await until(() => acct.snapshot().pending === false && acct.snapshot().error === null));
  acct.close();
});

test('고르기를 기다리던 옛 앱 초안이 하나고 계정과 같은 판 위의 것이면, 다시 동의를 누를 때 그 조건 위에 다시 동의한다(설계 P1-6)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 2;
  leaveDraft(storage, 'acct-1', 2, oldDoc({ topik: 5 }));
  const acct = make(server, storage);
  // 끊긴 채 열려 계정의 판 번호를 모른다: 고르기를 기다린다.
  server.setDown('NETWORK');
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'choose');
  server.setDown(null);
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), true, '고르지 않아도 그 초안 위에 다시 동의한다');
  assert.equal(server.row.revision, 3);
  assert.equal(server.row.state.consent.v, CONSENT_VERSION);
  assert.equal(server.row.state.profile.topik, 5, '옛 앱이 남긴 고침이 들어간다');
  assert.deepEqual(drafts(storage), []);
  acct.close();
});

test('다시 동의의 저장만 끊기면(계정 것은 맞췄다) 옛 앱이 남긴 고침은 그대로 남아 다시 보이고, 다시 누르면 그 조건으로 저장된다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 2;
  leaveDraft(storage, 'acct-1', 2, oldDoc({ topik: 5 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().profile.topik, 5);
  server.failNextSave('NETWORK');
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), false);
  assert.equal(server.row.revision, 2, '끊긴 다시 동의는 올라가지 않았다');
  assert.equal(acct.snapshot().outdated, true);
  assert.equal(acct.snapshot().profile.topik, 5, '옛 앱이 남긴 고침이 다시 보인다');
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), true);
  assert.equal(server.row.state.profile.topik, 5);
  assert.deepEqual(drafts(storage), []);
  acct.close();
});

test('이 탭이 앞서 보낸 다시 동의가 응답만 잃고 올라가 있으면, 그 뒤 다른 기기가 고쳤어도 다시 누를 때 「다른 곳에서 동의가 바뀌었다」고 알리지 않는다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 2;
  leaveDraft(storage, 'acct-1', 2, oldDoc({ topik: 5 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().profile.topik, 5);
  // 다시 동의의 저장이 계정에 닿았는데 응답을 잃었고, 다시 열어 보는 사이 연결도 끊겼다.
  const releaseSave = server.holdSave();
  const pressed = acct.renew({ minor: false, lang: 'ko' });
  assert.ok(await until(() => server.held()));
  server.loseNextAck(); server.setDown('NETWORK');
  releaseSave();
  assert.equal(await pressed, false);
  assert.equal(server.row.revision, 3);
  assert.equal(server.row.state.consent.v, CONSENT_VERSION, '이 탭의 다시 동의는 계정에 있다');
  // 다른 기기가 그 동의 위에서 더 고쳤다.
  server.row.state = createStudyDocument(profile({ topik: 6 }), server.row.state.consent); server.row.revision = 4;
  server.setDown(null);
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), 'exists');
  assert.equal(acct.snapshot().consentChanged, false, '계정의 동의는 이 탭이 보낸 것이다');
  assert.equal(acct.snapshot().phase, 'consented');
  assert.equal(acct.snapshot().profile.topik, 6);
  assert.deepEqual(drafts(storage), []);
  acct.close();
});

test('다시 열기 전에 누른 초안 고르기가 늦게 실패로 끝나도, 다시 연 뒤 새로 고른 초안을 올린다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 3;
  leaveDraft(storage, 'acct-1', 2, consentDoc(0, { topik: 6 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'choose');
  // 다시 시도의 받기를 붙잡아 두고 초안을 고른다: 그 고르기는 받기 뒤에 줄을 선다.
  const releaseOld = server.holdLoad();
  const first = acct.retry();
  assert.ok(await until(() => server.held()));
  const oldPick = acct.pickDraft(acct.snapshot().localDrafts[0].id);
  await new Promise((r) => setTimeout(r, 10));
  // 같은 계정을 다시 열고 다시 고른다. 새 고르기의 받기도 붙잡는다.
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'choose');
  const releaseNew = server.holdLoad();
  const newPick = acct.pickDraft(acct.snapshot().localDrafts[0].id);
  // 앞 세대의 받기를 풀면 그 뒤에 서 있던 옛 고르기가 실패로 끝난다.
  releaseOld();
  await Promise.all([first, oldPick]);
  await new Promise((r) => setTimeout(r, 10));
  releaseNew();
  assert.equal(await newPick, true);
  assert.ok(await until(() => server.row.revision === 4 && server.row.state.profile.topik === 6), '새로 고른 초안이 계정에 올라간다');
  acct.close();
});

test('판 충돌을 푸는 사이 줄에서 앞선 다른 일이 맞춤을 알려도, 그 풀기가 끊기면 다시 시도가 다시 풀어 그사이 고친 것을 올린다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 3;
  // 계정과 같은 판 위의 초안 하나: 열 때 고르지 않고 이어 보낸다.
  leaveDraft(storage, 'acct-1', 3, consentDoc(0, { topik: 6 }));
  const acct = make(server, storage);
  let releaseCarry = null;
  server.beforeNextLoad(() => server.beforeNextLoad(() => { releaseCarry = server.holdLoad(); }));
  const opened = acct.open('acct-1');
  assert.ok(await until(() => releaseCarry !== null && server.held()), '이어 보내는 초안의 받기를 붙잡았다');
  // 그사이 다른 기기가 고쳤고, 학생은 「계정 것 쓰기」를 누른다(이어 보내기 뒤에 줄을 선다).
  server.row.state = consentDoc(0, { topik: 4 }); server.row.revision = 4;
  const used = acct.useAccount();
  // 「계정 것 쓰기」의 받기는 지나가고, 판 충돌을 푸는 받기는 붙잡는다.
  let releaseFix = null;
  server.beforeNextLoad(() => server.beforeNextLoad(() => { releaseFix = server.holdLoad(); }));
  releaseCarry();
  assert.equal(await used, true);
  assert.ok(await until(() => releaseFix !== null && server.held()), '판 충돌을 푸는 받기를 붙잡았다');
  // 푸는 사이 학생이 고치고, 그 뒤 한 번 더 받는 것은 끊긴다.
  assert.equal(acct.write(profile({ topik: 5 }), (p) => ({ ...p, topik: 5 })), true);
  server.setDown('NETWORK');
  releaseFix();
  await opened;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(server.row.revision, 4, '아직 올라가지 않았다');
  server.setDown(null);
  await acct.retry();
  assert.ok(await until(() => server.row.revision === 5 && server.row.state.profile.topik === 5), '다시 시도가 충돌을 다시 풀고 고친 것을 올린다');
  acct.close();
});

test('열기와 다시 시도가 같은 남은 초안을 겹쳐 이어 보내도, 그 뒤 판 충돌에서 그 초안의 고침을 잃지 않고 다시 고르게 한다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 3;
  // 계정과 같은 판 위의 초안 하나(성적을 고쳤다): 열 때 고르지 않고 이어 보낸다.
  leaveDraft(storage, 'acct-1', 3, consentDoc(0, { topik: 3, gradePct: 80 }));
  const acct = make(server, storage);
  // 열기의 받기를 붙잡은 사이 다시 시도를 누른다: 둘 다 끝나며 같은 초안을 이어 보내려 한다.
  const release = server.holdLoad();
  const opened = acct.open('acct-1');
  assert.ok(await until(() => server.held()));
  const retried = acct.retry();
  await new Promise((r) => setTimeout(r, 10));
  release();
  await Promise.all([opened, retried]);
  assert.equal(acct.snapshot().phase, 'consented');
  assert.equal(acct.snapshot().profile.gradePct, 80, '이어 보내는 초안이 보인다');
  // 올리기 전에 다른 기기가 고쳤고, 학생은 TOPIK을 또 고친다.
  server.row.state = consentDoc(0, { topik: 4 }); server.row.revision = 4;
  assert.equal(acct.write(profile({ topik: 5, gradePct: 80 }), (p) => ({ ...p, topik: 5 })), true);
  await acct.retry();
  assert.ok(await until(() => acct.snapshot().phase === 'choose'), '판 충돌이 나면 이어 보내던 초안과 계정 것 가운데 고르게 한다');
  assert.equal(server.row.revision, 4, '계정 것을 말없이 덮지 않았다');
  const kept = [...storage.data.entries()].filter(([k]) => k.includes(':draft:')).map(([, v]) => JSON.parse(v).state.profile.gradePct);
  assert.ok(kept.includes(80), '초안의 고침(성적)이 남아 있다');
  acct.close();
});

test('이 탭의 지우기가 계정에 닿은 뒤 마무리를 기다리는 사이 같은 계정을 다시 열어도 「지웠다」고 답한다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 1;
  const acct = make(server, storage);
  await acct.open('acct-1');
  // 다른 기기가 먼저 지웠다(판 2). 이 탭은 모르고 고친 뒤 지우기를 누른다.
  server.row.state = null; server.row.revision = 2;
  assert.equal(acct.write(profile({ topik: 5 }), (p) => ({ ...p, topik: 5 })), true);
  // 고친 것을 보내는 중에 지우기를 누른다: 보낸 것은 동의 어긋남(409)으로 돌아오고, 그 풀기는 지우기 뒤에 계정 것을 받는다.
  const releaseSave = server.holdSave();
  const sent = acct.retry();
  assert.ok(await until(() => server.held()), '고친 것을 보내는 중이다');
  const removed = acct.remove();
  await new Promise((r) => setTimeout(r, 10));
  const release = server.holdLoad();
  releaseSave();
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(await until(() => server.held()), '동의 어긋남을 풀려고 계정 것을 받는 중이다');
  assert.equal(server.row.state, null);
  await acct.open('acct-1');
  release();
  assert.equal(await removed, true, '이 탭의 지우기는 계정에 닿았다');
  await sent;
  assert.equal(acct.snapshot().phase, 'none');
  assert.equal(server.row.state, null);
  acct.close();
});

test('옛 앱이 계정에서 지운 뒤 남긴 동의 없는 빈 초안은 열 때 치워, 고르게 하거나 빈 문서를 보내지 않는다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 2;
  leaveDraft(storage, 'acct-1', 1, emptyStudyDocument());
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'consented', '고르기를 묻지 않는다');
  assert.equal(acct.snapshot().profile.topik, 3);
  assert.deepEqual(drafts(storage), []);
  assert.ok(!server.calls.includes('pathSave'), '빈 문서를 보내지 않았다');
  acct.close();
});

test('「남은 변경 쓰기」로 고른 가장 새 초안이 계정에 닿으면 앞선 사본을 치워, 나중에 동의가 바뀌어도 올라가지 않았다고 잘못 알리지 않는다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 2;
  const put = (at, topik) => { const draftId = globalThis.crypto.randomUUID(); storage.setItem(STUDY_CACHE_PREFIX + 'acct-1:draft:' + draftId, JSON.stringify({ version: 1, accountId: 'acct-1', draftId, createdAt: at, baseRevision: 1, state: consentDoc(0, { topik }), pending: true })); };
  // 같은 탭에서 끊긴 채 남은 두 사본: 앞선 것(TOPIK 4)과 그 위에 더 고친 것(TOPIK 5).
  put('2026-11-21T09:00:00.000Z', 4); put('2026-11-21T09:05:00.000Z', 5);
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'choose');
  assert.equal(acct.snapshot().localDrafts.length, 2);
  assert.equal(await acct.pickDraft(acct.snapshot().localDrafts[0].id), true);
  assert.ok(await until(() => server.row.state?.profile.topik === 5 && acct.snapshot().pending === false), '가장 새 초안이 계정에 닿았다');
  assert.ok(await until(() => drafts(storage).length === 0), '고르지 않은 앞선 사본도 치웠다');
  acct.close();
  // 그 뒤 다른 기기가 지우고 새로 동의했다. 이 탭을 다시 열어도 고르게 하거나 알리지 않는다.
  server.row.state = consentDoc(4, { topik: 6 }); server.row.revision = 5;
  const again = make(server, storage);
  await again.open('acct-1');
  assert.equal(again.snapshot().phase, 'consented');
  assert.equal(again.snapshot().consentChanged, false);
  again.close();
});

test('가장 새 초안이 계정과 같으면 같은 동의의 앞선 사본도 함께 치워, 열기 · 다시 시도 · 다시 열기 어디서도 되돌린 값을 덮지 않는다(Fable 설계 검토 P1, 넓힌 무작위 시험)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 1;
  const put = (at, topik) => { const draftId = globalThis.crypto.randomUUID(); storage.setItem(STUDY_CACHE_PREFIX + 'acct-1:draft:' + draftId, JSON.stringify({ version: 1, accountId: 'acct-1', draftId, createdAt: at, baseRevision: 1, state: consentDoc(0, { topik }), pending: true })); };
  // 끊긴 채 남은 두 사본: 앞선 것(TOPIK 4)과 그 뒤 계정 값으로 되돌린 것(TOPIK 3). 학생의 지금 상태는 가장 새 것이다.
  put('2026-11-21T09:00:00.000Z', 4); put('2026-11-21T09:05:00.000Z', 3);
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'consented', '고르게 하지 않는다');
  // 가장 새 것은 기준 판이 계정 판이라 같은 내용으로 한 번 보낸다(이 탭이 앞서 보낸 고침이 늦게 닿아도 판 충돌로 막히게).
  assert.ok(await until(() => !acct.snapshot().pending && drafts(storage).length === 0), '앞선 사본도 치웠다');
  await acct.retry();
  await new Promise((r) => setTimeout(r, 600));
  acct.close();
  const again = make(server, storage);
  await again.open('acct-1');
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(again.snapshot().phase, 'consented');
  assert.equal(server.calls.filter((c) => c === 'pathSave').length, 1, '같은 내용 한 번만 보냈다');
  assert.equal(server.row.revision, 2);
  assert.equal(server.row.state.profile.topik, 3, '앞선 사본(급수 4)을 스스로 보내지 않았다');
  again.close();
});

test('옛 판 동의 계정에서도 가장 새 초안이 계정과 같으면 앞선 사본을 치워, 다시 동의가 앞선 값 위에 얹히지 않는다(Fable 설계 검토 P1)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 1;
  const put = (at, topik) => { const draftId = globalThis.crypto.randomUUID(); storage.setItem(STUDY_CACHE_PREFIX + 'acct-1:draft:' + draftId, JSON.stringify({ version: 1, accountId: 'acct-1', draftId, createdAt: at, baseRevision: 1, state: oldDoc({ topik }), pending: true })); };
  put('2026-11-21T09:00:00.000Z', 4); put('2026-11-21T09:05:00.000Z', 3);
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().outdated, true);
  assert.equal(acct.snapshot().profile.topik, 3);
  // 기준 판이 계정 판인 가장 새 것은 계정과 같아도 다시 동의 때까지 남긴다(끝 판 GPT GA3: 늦게 닿는 옛 고침이 그 값을 말없이 덮지 않게).
  assert.deepEqual(draftLooks(storage), ['1:3'], '앞선 사본(급수 4)은 치운다');
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), true);
  assert.equal(server.row.state.consent.v, CONSENT_VERSION);
  assert.equal(server.row.state.profile.topik, 3, '되돌린 값 위에 다시 동의했다');
  assert.deepEqual(drafts(storage), [], '다시 동의가 닿으면 남긴 초안도 치운다');
  acct.close();
});

// 초안 둘(가장 새 것과 앞선 것, 둘 다 계정과 같은 동의)의 여덟 칸: 가장 새 것이 계정과 같음 · 다름, 앞선 것이 같음 · 다름, 기준 판이 계정과 같음 · 다름.
// 칸마다 열기의 결론이 다시 시도와 다시 열기에서도 같아야 한다(치운 결과가 다음 판정의 증거를 지우지 않는다).
// 계정은 판 2다(기준 판 0의 지금 판 동의 초안은 끊긴 처음 동의라 열 때 따로 치운다).
for (const newestSame of [true, false]) for (const olderSame of [true, false]) for (const base of [2, 1]) {
  const name = `가장 새 것 ${newestSame ? '같음' : '다름'} · 앞선 것 ${olderSame ? '같음' : '다름'} · 기준 판 ${base === 2 ? '같음' : '다름'}`;
  test(`초안 둘의 칸(${name})은 열기 · 다시 시도 · 다시 열기에서 같은 결론이다`, async () => {
    const server = fakeServer(), storage = memoryStorage();
    server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 2;
    const put = (at, topik) => { const draftId = globalThis.crypto.randomUUID(); storage.setItem(STUDY_CACHE_PREFIX + 'acct-1:draft:' + draftId, JSON.stringify({ version: 1, accountId: 'acct-1', draftId, createdAt: at, baseRevision: base, state: consentDoc(0, { topik }), pending: true })); };
    put('2026-11-21T09:00:00.000Z', olderSame ? 3 : 4); put('2026-11-21T09:05:00.000Z', newestSame ? 3 : 5);
    // 기대: 가장 새 것이 계정과 같으면 앞선 것은 치우고, 가장 새 것은 기준 판이 같으면 같은 내용으로 한 번 보내고(늦게 닿는 앞선 고침을 막는다)
    // 다르면 그것도 치운다. 아니면 계정과 같은 앞선 것만 치우고, 하나 남은 가장 새 것은 기준 판이 같을 때 이어 보내고 다를 때 고르게 한다.
    const sent = base === 2 && (newestSame || olderSame);
    const left = sent || newestSame ? 0 : olderSame ? 1 : 2;
    const topik = sent && !newestSame ? 5 : 3;
    const look = async (acct) => {
      await until(() => !acct.snapshot().pending && acct.snapshot().phase !== 'loading');
      await new Promise((r) => setTimeout(r, 450));
      return { phase: acct.snapshot().phase, left: drafts(storage).length, topik: server.row.state.profile.topik, saves: server.calls.filter((c) => c === 'pathSave').length };
    };
    const acct = make(server, storage);
    await acct.open('acct-1');
    const first = await look(acct);
    assert.deepEqual(first, { phase: left ? 'choose' : 'consented', left, topik, saves: sent ? 1 : 0 }, '열기');
    await acct.retry();
    assert.deepEqual(await look(acct), first, '다시 시도');
    acct.close();
    const again = make(server, storage);
    await again.open('acct-1');
    assert.deepEqual(await look(again), first, '다시 열기');
    again.close();
  });
}

test('앞선 사본이 계정과 같아 치우고 가장 새 초안 하나가 남으면, 그대로 이어 보낸다', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 1;
  const put = (at, topik) => { const draftId = globalThis.crypto.randomUUID(); storage.setItem(STUDY_CACHE_PREFIX + 'acct-1:draft:' + draftId, JSON.stringify({ version: 1, accountId: 'acct-1', draftId, createdAt: at, baseRevision: 1, state: consentDoc(0, { topik }), pending: true })); };
  put('2026-11-21T09:00:00.000Z', 3); put('2026-11-21T09:05:00.000Z', 5);
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.ok(await until(() => server.row.state?.profile.topik === 5 && acct.snapshot().pending === false), '가장 새 초안이 계정에 닿았다');
  assert.equal(acct.snapshot().phase, 'consented');
  assert.ok(await until(() => drafts(storage).length === 0));
  acct.close();
});

test('판 충돌을 푼 뒤 다시 적용해도 바뀌는 것이 없으면(이미 계정에 들어간 고침) 복구 사본을 치워, 다음에 열 때 고르라고 묻지 않는다(끝 판 카본 A2)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 1;
  const acct = make(server, storage);
  await acct.open('acct-1');
  // 이 기기의 고침(급수 6)은 계정에 닿았지만 응답을 잃었다(판 2).
  server.loseNextAck();
  const op = (p) => ({ ...p, topik: 6 });
  acct.write(op(profile({ topik: 3 })), op);
  await acct.retry();
  assert.equal(server.row.revision, 2);
  // 그 뒤 다른 기기가 다른 칸(목표)을 고쳤다(판 3). 다시 시도하면 판 충돌이 나고, 계정 것 위에 다시 적용해도 바뀌는 것이 없다.
  server.row.state = { ...server.row.state, profile: { ...server.row.state.profile, target: 'jj-gr' } }; server.row.revision = 3;
  await acct.retry();
  assert.ok(await until(() => acct.snapshot().pending === false && acct.snapshot().error === null && drafts(storage).length === 0), '복구 사본을 치운다');
  assert.equal(server.row.revision, 3, '올릴 것이 없다');
  acct.close();
  const again = make(server, storage);
  await again.open('acct-1');
  assert.equal(again.snapshot().phase, 'consented', '이미 계정에 들어간 고침으로 고르라고 묻지 않는다');
  assert.equal(again.snapshot().profile.target, 'jj-gr', '다른 기기의 고침을 지킨다');
  assert.equal(again.snapshot().profile.topik, 6);
  again.close();
});

// 다른 탭은 이 탭의 저장소(sessionStorage)에 쓰지 못한다. 아래 두 시험의 초안은 같은 탭의 앞선 쪽(새로고침 전의 쪽이나 다시 열기 전의 세대)이 남긴 것이고,
// 다시 시도의 정리만 따로 보려고 연 뒤에 넣는다.
test('같은 탭의 앞선 쪽이 남긴 끊긴 처음 동의 초안은 다시 시도에서도 올리지 않고 치운다(끝 판 카본 A3)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = null; server.row.revision = 2;
  const put = (draftId, at, baseRevision, state) => storage.setItem(STUDY_CACHE_PREFIX + 'acct-1:draft:' + draftId, JSON.stringify({ version: 1, accountId: 'acct-1', draftId, createdAt: at, baseRevision, state, pending: true }));
  // 계정을 지우기 전의 고침이 남은 채 끊긴 연결로 연다.
  put('11111111-1111-4111-8111-111111111111', '2026-11-21T09:00:00.000Z', 1, consentDoc(0, { topik: 4 }));
  server.setDown('NETWORK');
  const a = make(server, storage);
  await a.open('acct-1');
  // 같은 탭의 앞선 쪽이 처음 동의를 누르고 서버에 닿기 전에 끊겼다(지금 판 동의, 계정 판 2 위).
  put('22222222-2222-4222-8222-222222222222', '2026-11-22T12:00:00.000Z', 2, consentDoc(2, { topik: 5 }));
  server.setDown(null);
  await a.retry();
  assert.ok(await until(() => drafts(storage).length === 0), '남은 초안을 치운다');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(server.row.state, null, '이 탭에서 누르지 않은 끊긴 동의가 올라가지 않는다');
  assert.equal(a.snapshot().phase, 'none', '동의 전으로 보인다');
  assert.equal(a.snapshot().deletedElsewhere, true, '지운 계정의 옛 고침은 지워졌다고 알린다');
  a.close();
});

test('고르기를 기다리다 다시 시도할 때 같은 탭의 앞선 쪽이 남긴 끊긴 다시 동의 초안도 치우고, 「동의가 바뀌었다」고 알리지 않는다(끝 판 카본 A3)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 2;
  const put = (draftId, at, baseRevision, state) => storage.setItem(STUDY_CACHE_PREFIX + 'acct-1:draft:' + draftId, JSON.stringify({ version: 1, accountId: 'acct-1', draftId, createdAt: at, baseRevision, state, pending: true }));
  // 옛 앱이 앞 판 위에 남긴 고침(급수 4)이 있어 고르기를 기다린다.
  put('55555555-5555-4555-8555-555555555555', '2026-11-21T09:00:00.000Z', 1, oldDoc({ topik: 4 }));
  const a = make(server, storage);
  await a.open('acct-1');
  assert.equal(a.snapshot().phase, 'choose');
  // 같은 탭의 앞선 쪽이 다른 조건(급수 5) 위에 다시 동의를 누르고 서버에 닿기 전에 끊겼다(계정 판 2 위).
  put('66666666-6666-4666-8666-666666666666', '2026-11-22T12:00:00.000Z', 2, consentDoc(2, { topik: 5 }));
  await a.retry();
  assert.ok(await until(() => drafts(storage).length === 1), '끊긴 다시 동의 초안을 치운다');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(server.row.revision, 2, '누르지 않은 다시 동의가 올라가지 않는다');
  assert.equal(a.snapshot().consentChanged, false, '「동의가 바뀌었다」고 잘못 알리지 않는다');
  assert.equal(a.snapshot().phase, 'choose', '옛 앱의 고침은 그대로 고르기를 기다린다');
  a.close();
});

test('고르기에서 계정 것 쓰기를 누르면 남은 초안 목록도 비워, 로그아웃할 때 올라가지 않은 변경이 있다고 보이지 않는다(끝 판 카본 A5)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 2;
  storage.setItem(STUDY_CACHE_PREFIX + 'acct-1:draft:44444444-4444-4444-8444-444444444444', JSON.stringify({ version: 1, accountId: 'acct-1', draftId: '44444444-4444-4444-8444-444444444444', createdAt: '2026-11-21T09:00:00.000Z', baseRevision: 1, state: consentDoc(0, { topik: 5 }), pending: true }));
  const a = make(server, storage);
  await a.open('acct-1');
  assert.equal(a.snapshot().phase, 'choose');
  assert.equal(a.snapshot().localDrafts.length, 1);
  assert.equal(await a.useAccount(), true);
  assert.equal(a.snapshot().phase, 'consented');
  assert.equal(a.snapshot().localDrafts.length, 0, '버린 초안이 남은 초안 목록에 남지 않는다');
  assert.equal(drafts(storage).length, 0);
  a.close();
});

// 동기화 엔진이 쓰는 초안 꼴 그대로, 만든 때와 id를 정해 남긴다.
const putDraftAt = (storage, draftId, at, baseRevision, state) => storage.setItem(STUDY_CACHE_PREFIX + 'acct-1:draft:' + draftId, JSON.stringify({ version: 1, accountId: 'acct-1', draftId, createdAt: at, baseRevision, state, pending: true }));
const settledOrChoose = (a, storage) => until(() => { const s = a.snapshot(); return s.phase === 'choose' || (s.phase === 'consented' && !s.pending && drafts(storage).length === 0); });

test('이어 받던 초안을 계정 값으로 되돌린 뒤 판 충돌을 풀어 계정이 그 값이면, 앞선 사본까지 치워 다시 열어도 고르라고 묻지 않는다(끝 판 GPT GA2)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 3;
  putDraftAt(storage, '11111111-1111-4111-8111-111111111111', '2026-11-21T09:00:00.000Z', 3, consentDoc(0, { topik: 4 }));
  const a = make(server, storage);
  await a.open('acct-1');
  assert.equal(a.snapshot().phase, 'consented');
  assert.equal(a.snapshot().profile.topik, 4, '남은 고침을 이어 보인다');
  // 보내기 전에 다른 기기가 목표를 고쳤다(판 4). 판 충돌을 풀려고 계정 것을 받기 직전에는 그 기기가 목표를 되돌렸다(판 5).
  server.row.state = consentDoc(0, { topik: 3, target: 'jj-gr' }); server.row.revision = 4;
  server.beforeNextLoad(() => { server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 5; });
  // 학생은 급수를 계정 값(3)으로 되돌린다.
  const op = (p) => ({ ...p, topik: 3 });
  a.write(op(a.snapshot().profile), op);
  assert.ok(await settledOrChoose(a, storage));
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(a.snapshot().phase, 'consented', '되돌리기 전의 앞선 사본(급수 4)으로 고르라고 묻지 않는다');
  assert.equal(a.snapshot().profile.topik, 3);
  assert.equal(drafts(storage).length, 0);
  assert.equal(server.row.revision, 5, '계정 것을 덮지 않는다');
  a.close();
});

test('계정 키에 바로 둔 옛 꼴 초안도 남은 초안으로 읽어, 가장 새 초안이 계정과 같으면 함께 치운다(끝 판 GPT GA3)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 3;
  storage.setItem(STUDY_CACHE_PREFIX + 'acct-1', JSON.stringify({ version: 1, accountId: 'acct-1', baseRevision: 3, state: consentDoc(0, { topik: 4 }), pending: true }));
  putDraftAt(storage, '22222222-2222-4222-8222-222222222222', '2026-11-22T11:00:00.000Z', 3, consentDoc(0, { topik: 3 }));
  const a = make(server, storage);
  await a.open('acct-1');
  await new Promise((r) => setTimeout(r, 700));
  // 가장 새 것(계정과 같음)은 같은 내용으로 한 번 보낸다(판 4). 앞선 옛 꼴 초안(급수 4)은 보내지 않는다.
  assert.equal(server.row.revision, 4);
  assert.equal(server.row.state.profile.topik, 3, '앞선 고침이 올라가 되돌린 값을 덮지 않는다');
  assert.equal(a.snapshot().phase, 'consented');
  assert.equal(a.snapshot().profile.topik, 3);
  assert.equal(storage.getItem(STUDY_CACHE_PREFIX + 'acct-1'), null, '옛 꼴 초안도 함께 치운다');
  a.close();
});

test('동기화가 깨진 기록으로 치는 초안은 가장 새 것으로 보지 않고 지우지도 않아, 하나뿐인 정상 고침을 이어 보낸다(끝 판 GPT GA4)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 3;
  putDraftAt(storage, '33333333-3333-4333-8333-333333333333', '2026-11-21T09:00:00.000Z', 3, consentDoc(0, { topik: 4 }));
  putDraftAt(storage, '44444444-4444-4444-8444-444444444444', 'invalid', 3, consentDoc(0, { topik: 3 }));
  const a = make(server, storage);
  await a.open('acct-1');
  assert.ok(await until(() => server.row.revision === 4), '하나뿐인 정상 고침을 이어 보낸다');
  assert.equal(server.row.state.profile.topik, 4);
  assert.notEqual(storage.getItem(STUDY_CACHE_PREFIX + 'acct-1:draft:44444444-4444-4444-8444-444444444444'), null, '깨진 기록은 손대지 않는다');
  a.close();
});

test('같은 상태의 사본이 여럿이면 가장 새 것 하나만 남겨, 「남은 변경 쓰기」가 가장 새 상태를 올린다(끝 판 GPT GA5)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 2 }); server.row.revision = 3;
  // 급수 3, 급수 4, 다시 급수 3. 앞선 급수 3 사본의 id가 저장소 차례로 앞선다.
  putDraftAt(storage, '00000000-0000-4000-8000-000000000001', '2026-11-21T09:00:00.000Z', 3, consentDoc(0, { topik: 3 }));
  putDraftAt(storage, '55555555-5555-4555-8555-555555555555', '2026-11-21T10:00:00.000Z', 3, consentDoc(0, { topik: 4 }));
  putDraftAt(storage, 'ffffffff-ffff-4fff-8fff-ffffffffffff', '2026-11-21T11:00:00.000Z', 3, consentDoc(0, { topik: 3 }));
  const a = make(server, storage);
  await a.open('acct-1');
  assert.equal(a.snapshot().phase, 'choose');
  assert.equal(a.snapshot().localDrafts.length, 2);
  assert.equal(drafts(storage).length, 2, '앞선 같은 사본을 치운다');
  assert.equal(await a.pickDraft(a.snapshot().localDrafts[0].id), true);
  assert.ok(await until(() => server.row.revision === 4));
  assert.equal(server.row.state.profile.topik, 3, '가장 새 상태(급수 3)를 올린다');
  a.close();
});

test('정리하고 계정 것을 다시 받는 사이 다른 기기가 계정을 지웠으면, 같은 호출에서 다시 정리해 지워졌다고 알린다(끝 판 GPT GA6)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 3;
  putDraftAt(storage, '66666666-6666-4666-8666-666666666666', '2026-11-21T09:00:00.000Z', 3, consentDoc(0, { topik: 3 }));
  putDraftAt(storage, '77777777-7777-4777-8777-777777777777', '2026-11-21T10:00:00.000Z', 3, consentDoc(0, { topik: 4 }));
  // 열 때 계정 것을 받은 다음, 정리하고 다시 받기 직전에 다른 기기가 계정을 지웠다(판 4).
  let loads = 0;
  const request = async (operation, values) => { if (operation === 'pathLoad' && ++loads === 2) { server.row.state = null; server.row.revision = 4; } return server.request(operation, values); };
  const a = createStudyAccount({ request, storage, now: NOW });
  await a.open('acct-1');
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(a.snapshot().phase, 'none', '지워진 계정이라 동의 전으로 보인다');
  assert.equal(a.snapshot().deletedElsewhere, true, '지워졌다고 알린다');
  assert.equal(drafts(storage).length, 0, '지운 계정의 옛 고침은 치운다');
  a.close();
});

test('다른 기기가 이 탭과 같은 내용을 두 판 뒤에 먼저 저장해 보낸 것의 답을 확인하지 못하면, 다시 시도가 같은 것을 또 보내지 않고 계정 것을 받아 맞춘다(넓힌 무작위 시험)', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  assert.equal(server.row.revision, 1);
  const up = (p) => ({ ...p, topik: 5 });
  assert.equal(acct.write(up(acct.snapshot().profile), up), true);
  // 그사이 다른 기기가 두 번 저장했고, 두 번째가 이 탭의 고침과 같은 내용이다(고쳤다가 되돌린 것처럼).
  const consent = server.row.state.consent;
  server.row.state = validateStudyDocument(createStudyDocument(profile({ topik: 4 }), consent)); server.row.revision = 2;
  server.row.state = validateStudyDocument(createStudyDocument(acct.snapshot().profile, consent)); server.row.revision = 3;
  await acct.retry();
  // 서버는 같은 내용이라 판 3으로 답하고, 동기화는 판 2를 기다려 답을 확인하지 못한다.
  assert.equal(acct.snapshot().error?.code, 'INVALID_CARE_RESPONSE');
  assert.equal(acct.snapshot().pending, true);
  const saves = server.calls.filter((c) => c === 'pathSave').length;
  await acct.retry();
  assert.ok(await until(() => !acct.snapshot().pending && acct.snapshot().phase === 'consented'), `다시 시도 뒤 ${JSON.stringify(acct.snapshot().error)} 보낼것 ${acct.snapshot().pending}`);
  assert.equal(acct.snapshot().error, null);
  assert.equal(acct.snapshot().profile.topik, 5);
  assert.equal(server.calls.filter((c) => c === 'pathSave').length, saves, '같은 것을 또 보내지 않는다');
  assert.equal(server.row.revision, 3);
  // 판 충돌을 풀며 계정과 같은 복구 사본을 치우고 다시 적용할 것이 없었다: 남은 초안 목록에서도 내려, 로그아웃할 때 묻지 않는다(be-r5 카본 A1).
  assert.equal(acct.snapshot().localDrafts.length, 0, '치운 복구 사본이 남은 초안 목록에 남지 않는다');
  assert.equal(drafts(storage).length, 0);
  acct.close();
  // 다시 열어도 고르라고 묻지 않는다(이 탭의 사본은 계정과 같아 치웠다).
  const again = make(server, storage);
  await again.open('acct-1');
  assert.ok(await until(() => again.snapshot().phase !== 'loading'));
  assert.equal(again.snapshot().phase, 'consented');
  assert.equal(again.snapshot().pending, false);
  assert.equal(again.snapshot().localDrafts.length, 0);
  again.close();
});

test('보낸 고침이 아직 날아가는 사이 계정 값으로 되돌리고 같은 계정을 다시 열면, 계정과 같아진 가장 새 초안을 치우지 않고 같은 내용으로 보내 늦게 닿는 앞선 고침을 막는다(넓힌 무작위 시험)', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 1;
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'consented');
  // 급수 4로 고친 저장이 서버 앞에서 붙잡혀 있다(아직 날아가는 중).
  const release = server.holdSave();
  const up = (p) => ({ ...p, topik: 4 }), down = (p) => ({ ...p, topik: 3 });
  acct.write(up(acct.snapshot().profile), up);
  void acct.retry();
  assert.ok(await until(() => server.held()), '급수 4 저장이 날아가는 중이다');
  // 학생이 계정 값으로 되돌리고, 앱이 같은 계정을 다시 연다(새로 연 세대는 앞 세대가 보낸 저장을 모른다. 새로고침도 같다).
  acct.write(down(acct.snapshot().profile), down);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'consented', '고르라고 묻지 않는다');
  await until(() => server.row.revision === 2, 1500);
  release();
  await until(() => !server.held());
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(server.row.state.profile.topik, 3, '늦게 닿은 급수 4 저장이 되돌린 값을 덮지 않는다');
  assert.ok(await until(() => !acct.snapshot().pending && acct.snapshot().phase === 'consented' && drafts(storage).length === 0));
  assert.equal(acct.snapshot().profile.topik, 3);
  acct.close();
});

// 급수 3 → 4 → 다시 3으로 남은 사본 셋. 앞선 급수 3 사본의 저장소 키가 가장 새 급수 3 사본보다 앞선다(동기화는 묶음의 때를 키가 앞선 사본의 것으로 잡는다).
const copiesFor = (storage) => {
  putDraftAt(storage, '00000000-0000-4000-8000-000000000001', '2026-11-21T09:00:00.000Z', 3, consentDoc(0, { topik: 3 }));
  putDraftAt(storage, '55555555-5555-4555-8555-555555555555', '2026-11-21T10:00:00.000Z', 3, consentDoc(0, { topik: 4 }));
  putDraftAt(storage, 'ffffffff-ffff-4fff-8fff-ffffffffffff', '2026-11-21T11:00:00.000Z', 3, consentDoc(0, { topik: 3 }));
};

test('끊긴 채 연 고르기에서도 「남은 변경 쓰기」가 가장 새 상태를 올린다: 똑같은 사본은 열 때 가장 새 것 하나로 줄인다(반례 검토 F1)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 2 }); server.row.revision = 3;
  copiesFor(storage);
  server.setDown('NETWORK');
  const a = make(server, storage);
  await a.open('acct-1');
  assert.equal(a.snapshot().phase, 'choose');
  assert.equal(await a.pickDraft(a.snapshot().localDrafts[0].id), true);
  assert.equal(a.snapshot().profile?.topik, 3, '고른 것이 가장 새 상태다');
  server.setDown(null);
  await a.retry();
  assert.ok(await until(() => server.row.revision === 4 && !a.snapshot().pending));
  assert.equal(server.row.state.profile.topik, 3, '가장 새 상태(급수 3)가 올라간다');
  a.close();
});

test('첫 받기가 끝나기 전에 누른 「남은 변경 쓰기」도 가장 새 상태를 올린다(반례 검토 F1)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 2 }); server.row.revision = 3;
  copiesFor(storage);
  const a = make(server, storage);
  const release = server.holdLoad();
  const opened = a.open('acct-1');
  assert.ok(await until(() => server.held()));
  assert.equal(a.snapshot().phase, 'choose', '받기 전에도 고르기 단추가 보인다');
  const picked = a.pickDraft(a.snapshot().localDrafts[0].id);
  release();
  await Promise.all([opened, picked]);
  assert.ok(await until(() => server.row.revision === 4 && !a.snapshot().pending));
  assert.equal(server.row.state.profile.topik, 3, '가장 새 상태(급수 3)가 올라간다');
  a.close();
});

test('다른 동의로 고친 초안 가운데 가장 새 것이 계정 조건과 같으면, 앞선 초안이 달랐어도 「올라가지 않았다」고 알리지 않는다(반례 검토 H)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 2 }); server.row.revision = 3;
  // 앞서 급수 4로 고쳤다가(앞선 초안) 계정 값 급수 2로 되돌렸다(가장 새 초안). 둘 다 옛 동의(기준 0) 아래다.
  putDraftAt(storage, '11111111-1111-4111-8111-111111111111', '2026-11-21T09:00:00.000Z', 3, consentDoc(0, { topik: 4 }));
  putDraftAt(storage, '22222222-2222-4222-8222-222222222222', '2026-11-21T10:00:00.000Z', 3, consentDoc(0, { topik: 2 }));
  // 다른 기기가 지우고(판 4) 같은 조건으로 새로 동의했다(판 5).
  server.row.state = consentDoc(4, { topik: 2 }); server.row.revision = 5;
  const a = make(server, storage);
  await a.open('acct-1');
  assert.ok(await until(() => a.snapshot().phase !== 'loading'));
  assert.equal(a.snapshot().phase, 'consented');
  assert.equal(a.snapshot().profile.topik, 2);
  assert.equal(a.snapshot().consentChanged, false, '학생의 지금 상태는 계정과 같다');
  assert.deepEqual(drafts(storage), [], '옛 동의 초안은 모두 치운다');
  a.close();
  // 가장 새 것이 달랐으면 알린다(앞선 것이 같아도).
  const s2 = memoryStorage();
  putDraftAt(s2, '11111111-1111-4111-8111-111111111111', '2026-11-21T09:00:00.000Z', 3, consentDoc(0, { topik: 2 }));
  putDraftAt(s2, '22222222-2222-4222-8222-222222222222', '2026-11-21T10:00:00.000Z', 3, consentDoc(0, { topik: 4 }));
  const b = make(server, s2);
  await b.open('acct-1');
  assert.ok(await until(() => b.snapshot().phase !== 'loading'));
  assert.equal(b.snapshot().consentChanged, true);
  b.close();
});

test('판 1 동의 계정에서 옛 앱이 보낸 고침이 날아가는 사이 계정 값으로 되돌리고 새 앱으로 새로고침하면, 계정과 같아진 가장 새 초안을 다시 동의 때까지 남긴다: 늦게 닿은 옛 고침 위에 말없이 다시 동의하지 않고 고르게 한다(끝 판 GPT GA3)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  // 판 1 동의 계정의 판 7은 급수 3이다. 옛 앱이 급수 5로 고친 저장을 보냈고, 답이 오기 전에 학생이 급수 3으로 되돌린 채 새로고침했다.
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 7;
  leaveDraft(storage, 'acct-1', 7, oldDoc({ topik: 3 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'consented');
  assert.equal(acct.snapshot().outdated, true);
  assert.equal(acct.snapshot().profile.topik, 3);
  assert.deepEqual(draftLooks(storage), ['7:3'], '계정과 같아도 기준 판이 계정 판인 가장 새 초안은 남긴다');
  await new Promise((r) => setTimeout(r, 450)); // 동기화가 스스로 보내는 때(400ms)도 지난다
  assert.ok(!server.calls.includes('pathSave'), '옛 판 문서는 보내지 않는다');
  assert.equal(acct.snapshot().sendFailed, false, '끊긴 것으로 알리지 않는다');
  // 옛 앱의 급수 5 저장이 이제야 닿는다(같은 동의, 기준 판 7).
  server.row.state = oldDoc({ topik: 5 }); server.row.revision = 8;
  assert.notEqual(await acct.renew({ minor: false, lang: 'ko' }), true, '늦게 닿은 옛 고침 위에 말없이 다시 동의하지 않는다');
  assert.ok(await until(() => acct.snapshot().phase === 'choose'), '어느 쪽을 쓸지 고르게 한다');
  assert.equal(server.row.revision, 8);
  assert.equal(server.row.state.consent.v, MIN_CONSENT_VERSION);
  // 학생이 되돌린 값(남은 변경)을 고르고 다시 동의하면 그 값으로 저장된다.
  assert.equal(await acct.pickDraft(acct.snapshot().localDrafts[0].id), true);
  assert.ok(await until(() => acct.snapshot().phase === 'consented' && acct.snapshot().profile?.topik === 3), '고른 값이 보인다');
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), true);
  assert.equal(server.row.state.consent.v, CONSENT_VERSION);
  assert.equal(server.row.state.profile.topik, 3, '학생이 되돌린 값이 들어간다');
  assert.ok(await until(() => drafts(storage).length === 0));
  acct.close();
});

test('판 1 동의 계정에서 되돌린 뒤 남긴 초안은 옛 고침이 끝내 닿지 않으면 다시 동의가 그 위에 얹혀 판을 올리고, 그 뒤에 닿는 옛 고침은 서버가 받지 않는다(끝 판 GPT GA3)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 7;
  leaveDraft(storage, 'acct-1', 7, oldDoc({ topik: 3 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.equal(await acct.renew({ minor: false, lang: 'ko' }), true);
  assert.equal(server.row.revision, 8);
  assert.equal(server.row.state.consent.v, CONSENT_VERSION);
  assert.equal(server.row.state.profile.topik, 3);
  assert.deepEqual(drafts(storage), [], '다시 동의가 닿으면 남긴 초안도 치운다');
  assert.equal(acct.snapshot().localDrafts.length, 0);
  await assert.rejects(server.request('pathSave', { expected_revision: 7, state: oldDoc({ topik: 5 }) }), /PATH_STUDY_CONSENT_STALE|REVISION_CONFLICT/, '늦게 닿은 옛 고침은 서버가 받지 않는다');
  assert.equal(server.row.state.profile.topik, 3);
  acct.close();
  // 다시 동의 대신 계정에서 지우고 이 탭에 두기를 골라도 남긴 초안이 지우기를 막지 않는다.
  const s2 = fakeServer(), st2 = memoryStorage();
  s2.row.state = oldDoc({ topik: 3 }); s2.row.revision = 7;
  leaveDraft(st2, 'acct-1', 7, oldDoc({ topik: 3 }));
  const b = make(s2, st2);
  await b.open('acct-1');
  assert.equal(b.snapshot().profile.topik, 3);
  assert.equal(await b.remove(), true);
  assert.deepEqual([s2.row.revision, s2.row.state], [8, null]);
  assert.deepEqual(drafts(st2), []);
  assert.equal(b.snapshot().localDrafts.length, 0);
  b.close();
});

test('다시 동의의 맞추기가 끝난 뒤 저장 직전에 다른 기기가 먼저 다시 동의하면, 덮지 않고 exists로 답하며 그 동의를 지키고 초안을 남기지 않는다(끝 판 GPT GB2)', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  server.row.state = oldDoc({ topik: 4 }); server.row.revision = 1;
  await acct.open('acct-1');
  const loads = server.calls.filter((c) => c === 'pathLoad').length;
  const release = server.holdSave();
  const renewing = acct.renew({ minor: false, lang: 'ko' });
  assert.ok(await until(() => server.held()), '맞추기를 마치고 다시 동의를 보내는 중이다');
  assert.ok(server.calls.filter((c) => c === 'pathLoad').length > loads, '다시 동의 앞의 맞추기가 계정 것을 다시 받았다(끝 판 GPT GB2 · 이번 GPT GA7)');
  const other = { v: CONSENT_VERSION, at: '2026-11-23T09:00:00.000Z', minor: false, guardian: false, lang: 'en', base: 1 };
  server.row.state = createStudyDocument(server.row.state.profile, other); server.row.revision = 2;
  release();
  assert.equal(await renewing, 'exists');
  assert.deepEqual(server.row.state.consent, other, '다른 기기의 동의를 덮지 않는다');
  assert.equal(server.row.revision, 2);
  assert.equal(server.calls.filter((c) => c === 'pathSave').length, 1, '또 보내지 않는다');
  assert.deepEqual(acct.snapshot().consent, other);
  assert.equal(acct.snapshot().outdated, false);
  assert.equal(acct.snapshot().consentChanged, false);
  assert.equal(acct.snapshot().profile.topik, 4);
  assert.deepEqual(drafts(storage), [], '보내지 못한 다시 동의 초안이 남지 않는다');
  acct.close();
});

test('보낸 것의 답을 확인하지 못한 뒤 다시 시도는 계정 것부터 다시 받아, 그사이 다른 기기가 바꾼 칸을 지키고 이 탭의 고침도 잃지 않는다(끝 판 GPT GB3)', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  const up = (p) => ({ ...p, topik: 5 });
  assert.equal(acct.write(up(acct.snapshot().profile), up), true);
  const consent = server.row.state.consent;
  // 다른 기기가 두 번 저장했고 두 번째가 이 탭의 고침과 같은 내용이다. 서버는 판 3으로 답하고 동기화는 그 답을 확인하지 못한다.
  server.row.state = validateStudyDocument(createStudyDocument(profile({ topik: 4 }), consent)); server.row.revision = 2;
  server.row.state = validateStudyDocument(createStudyDocument(acct.snapshot().profile, consent)); server.row.revision = 3;
  await acct.retry();
  assert.equal(acct.snapshot().error?.code, 'INVALID_CARE_RESPONSE');
  // 다시 시도 전에 그 기기가 다른 칸(목표)을 또 고쳤다(판 4).
  server.row.state = validateStudyDocument(createStudyDocument({ ...server.row.state.profile, target: 'jj-gr' }, consent)); server.row.revision = 4;
  const loads = server.calls.filter((c) => c === 'pathLoad').length, saves = server.calls.filter((c) => c === 'pathSave').length;
  await acct.retry();
  assert.ok(await until(() => !acct.snapshot().pending && acct.snapshot().phase === 'consented' && acct.snapshot().error === null));
  assert.ok(server.calls.filter((c) => c === 'pathLoad').length > loads, '다시 시도가 계정 것을 다시 받는다');
  assert.equal(acct.snapshot().profile.target, 'jj-gr', '그사이 다른 기기가 바꾼 칸을 받는다');
  assert.equal(acct.snapshot().profile.topik, 5, '이 탭의 고침도 있다');
  assert.equal(server.row.revision, 4, '이미 계정에 있는 고침을 또 올리지 않는다');
  assert.equal(server.row.state.profile.target, 'jj-gr');
  assert.equal(server.calls.filter((c) => c === 'pathSave').length, saves);
  assert.equal(acct.snapshot().localDrafts.length, 0);
  assert.ok(await until(() => drafts(storage).length === 0));
  acct.close();
});

test('버린 초안 가운데 저장소에서 지우지 못한 것은 남은 초안 목록에 남겨, 로그아웃이 묻지 않고 지우지 않는다(be-r5 GPT GA3)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 2;
  putDraftAt(storage, '11111111-1111-4111-8111-111111111111', '2026-11-21T09:00:00.000Z', 1, consentDoc(0, { topik: 4 }));
  putDraftAt(storage, '22222222-2222-4222-8222-222222222222', '2026-11-21T10:00:00.000Z', 1, consentDoc(0, { topik: 5 }));
  const stuck = STUDY_CACHE_PREFIX + 'acct-1:draft:22222222-2222-4222-8222-222222222222', removeItem = storage.removeItem;
  storage.removeItem = (k) => { if (k === stuck) throw new Error('지우지 못함'); removeItem(k); };
  const a = make(server, storage);
  await a.open('acct-1');
  assert.equal(a.snapshot().phase, 'choose');
  assert.equal(a.snapshot().localDrafts.length, 2);
  assert.equal(await a.useAccount(), true);
  assert.deepEqual(a.snapshot().localDrafts.map((d) => d.id), ['22222222-2222-4222-8222-222222222222'], '지우지 못한 초안은 목록에 남는다');
  storage.removeItem = removeItem;
  a.close();
});

test('계정에서 지우거나(동의 거두기) 로그아웃하면 이 탭이 보낸 그 계정의 동의 기록을 탭 메모리에서도 버린다(끝 판 GPT GA4)', async () => {
  const server = fakeServer(), sent = new Map();
  const acct = createStudyAccount({ request: server.request, storage: memoryStorage(), now: NOW, sent });
  await acct.open('acct-1');
  assert.equal(await acct.give({ profile: profile(), minor: true, lang: 'mn' }), true);
  assert.equal(sent.get('acct-1')?.size, 1, '보낸 동의를 기억한다(응답만 잃은 동의를 알아보는 데 쓴다)');
  assert.equal(await acct.remove(), true);
  assert.equal(sent.has('acct-1'), false, '거둔 동의의 기록을 버린다');
  // 실패한 동의 시도도 로그아웃하면 버린다.
  server.setDown('NETWORK');
  assert.equal(await acct.give({ profile: profile(), minor: true, lang: 'mn' }), false);
  server.setDown(null);
  acct.discardLocal('acct-1');
  assert.equal(sent.has('acct-1'), false, '로그아웃하면 그 계정의 기록을 버린다');
  // 다른 계정의 기록은 건드리지 않는다.
  server.switchAccount('acct-2');
  await acct.open('acct-2');
  assert.equal(await acct.give({ profile: profile(), minor: false, lang: 'ko' }), true);
  acct.discardLocal('acct-1');
  assert.equal(sent.get('acct-2')?.size, 1);
  acct.close();
});

test('지우기를 부른 뒤 기다리는 사이 같은 흐름에서 다른 계정을 열면, 새로 연 계정의 문서를 지우지 않는다(끝 판 GPT GA2 방어)', async () => {
  const server = fakeServer(), acct = make(server);
  await acct.open('acct-1'); await acct.give({ profile: profile({ topik: 2 }), minor: false, lang: 'ko' });
  server.switchAccount('acct-2'); server.row.state = consentDoc(0, { topik: 6 }); server.row.revision = 1;
  server.switchAccount('acct-1');
  const removing = acct.remove();
  server.switchAccount('acct-2');
  const opening = acct.open('acct-2');
  assert.equal(await removing, false, '앞 계정의 지우기는 끝나지 않는다');
  await opening;
  assert.equal(server.rowOf('acct-2').revision, 1, '새로 연 계정의 문서를 지우지 않는다');
  assert.equal(server.rowOf('acct-2').state.profile.topik, 6);
  assert.equal(server.rowOf('acct-1').state.profile.topik, 2, '앞 계정도 지우지 않았다');
  assert.ok(!server.calls.includes('pathDelete'));
  acct.close();
});

test('되돌릴 동작 없이 고친 것이 판 충돌을 푼 뒤 이미 계정에 들어 있으면, 치운 복구 사본을 남은 초안 목록에서 내리고 그 상태를 앱에 알린다(be-r5 카본 A1)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  let last = null;
  const acct = createStudyAccount({ request: server.request, storage, now: NOW, onChange: (sn) => { last = sn; } });
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  const next = { ...acct.snapshot().profile, topik: 5 };
  assert.equal(acct.write(next), true, '되돌릴 동작 없이 고친다');
  const consent = server.row.state.consent;
  // 다른 기기가 두 번 저장했고 두 번째가 이 탭의 고침과 같은 내용이다(보낸 것의 답을 확인하지 못한다).
  server.row.state = validateStudyDocument(createStudyDocument(profile({ topik: 4 }), consent)); server.row.revision = 2;
  server.row.state = validateStudyDocument(createStudyDocument(next, consent)); server.row.revision = 3;
  await acct.retry();
  assert.equal(acct.snapshot().error?.code, 'INVALID_CARE_RESPONSE');
  await acct.retry();
  assert.ok(await until(() => !acct.snapshot().pending && acct.snapshot().error === null && drafts(storage).length === 0));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(acct.snapshot().localDrafts.length, 0, '치운 복구 사본이 목록에 남지 않는다');
  assert.equal(last.localDrafts.length, 0, '앱이 받은 마지막 상태에도 남지 않는다');
  assert.equal(last.pending, false);
  assert.equal(last.profile.topik, 5);
  assert.equal(server.row.revision, 3, '이미 계정에 있는 고침을 또 올리지 않는다');
  acct.close();
});

// 다른 기기가 판 2로 다시 동의한 문서(조건은 급수만 바꾼다).
const renewedDoc = (topik, base) => createStudyDocument(profile({ topik }), { v: CONSENT_VERSION, at: '2026-11-22T10:00:00.000Z', minor: false, guardian: false, lang: 'ko', base });

test('판 1 계정에서 계정과 같아 남긴 초안이 있는 채 다른 기기가 같은 조건 위에 다시 동의하면, 잃은 고침이 없으니 「동의가 바뀌어 올리지 못했다」고 알리지 않는다(끝 판 GPT GA3 고침의 곁 흠)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 7;
  leaveDraft(storage, 'acct-1', 7, oldDoc({ topik: 3 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  assert.deepEqual(draftLooks(storage), ['7:3']);
  server.row.state = renewedDoc(3, 7); server.row.revision = 8;
  await acct.retry();
  assert.ok(await until(() => !acct.snapshot().outdated && !acct.snapshot().pending));
  assert.equal(acct.snapshot().consentChanged, false, '되돌려 계정과 같던 초안은 잃은 고침이 아니다');
  assert.equal(acct.snapshot().profile.topik, 3);
  assert.deepEqual(drafts(storage), []);
  assert.ok(!server.calls.includes('pathSave'));
  acct.close();
});

test('판 1 계정에서 남긴 초안 뒤에 옛 앱의 늦은 고침이 닿고 다른 기기가 그 위에 다시 동의하면, 학생이 되돌린 값이 계정에 없다고 알린다(끝 판 GPT GA3)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = oldDoc({ topik: 3 }); server.row.revision = 7;
  leaveDraft(storage, 'acct-1', 7, oldDoc({ topik: 3 }));
  const acct = make(server, storage);
  await acct.open('acct-1');
  // 옛 앱의 급수 5 저장이 늦게 닿고(판 8), 다른 기기가 그것을 보며 다시 동의했다(판 9).
  server.row.state = oldDoc({ topik: 5 }); server.row.revision = 8;
  server.row.state = renewedDoc(5, 8); server.row.revision = 9;
  await acct.retry();
  assert.ok(await until(() => !acct.snapshot().outdated && !acct.snapshot().pending));
  assert.equal(acct.snapshot().consentChanged, true, '말없이 지나가지 않는다');
  assert.equal(acct.snapshot().profile.topik, 5, '다른 기기가 다시 동의한 계정 것을 보인다');
  assert.deepEqual(drafts(storage), [], '옛 동의 초안은 서버가 받지 않으니 남기지 않는다');
  assert.ok(!server.calls.includes('pathSave'));
  acct.close();
});

test('이 탭이 고친 사이 다른 곳에서 지웠다가 새로 동의했어도 새 계정 조건이 이 탭에 보이던 것과 같으면, 잃은 고침이 없으니 알리지 않는다(동의 어긋남 풀기)', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  // 다른 기기가 지우고(판 2) 이 탭이 고치려던 것과 같은 조건으로 새로 동의했다(판 3).
  const fresh = createStudyDocument(profile({ topik: 6 }), { v: CONSENT_VERSION, at: '2026-11-23T09:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 2 });
  server.row.state = fresh; server.row.revision = 3;
  acct.write(profile({ topik: 6 }), (p) => ({ ...p, topik: 6 }));
  await acct.retry();
  assert.ok(await until(() => !acct.snapshot().pending && JSON.stringify(acct.snapshot().consent) === JSON.stringify(fresh.consent)));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(acct.snapshot().consentChanged, false, '보이던 조건이 계정 조건과 같다');
  assert.equal(acct.snapshot().profile.topik, 6);
  assert.equal(server.row.revision, 3, '옛 동의로 한 고침은 올리지 않는다');
  assert.ok(await until(() => drafts(storage).length === 0), '옛 동의의 초안이 남지 않는다');
  acct.close();
});

test('다시 적용한 저장이 계정에 닿은 직후 미뤄 둔 정리가 돌기 전에 같은 탭에서 닫았다 다시 열어도, 충돌 때 남은 옛 사본을 고르라고 묻지 않는다: 그것을 고르면 학생이 되돌린 값이 되살아난다(무작위 시험 씨앗 712386)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  const acct = make(server, storage);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  // 받은 프로필에는 판 표시(v)가 없어 고칠 때 붙인다(앱의 고침과 같다).
  const add = (id) => (p) => normalizeProfile({ ...p, v: 1, docs: [...p.docs.filter((d) => d.id !== id), { id, doneAt: '2026-11-22T12:00:00.000Z' }] });
  const drop = (id) => (p) => normalizeProfile({ ...p, v: 1, docs: p.docs.filter((d) => d.id !== id) });
  // 이 탭이 표시 m1을 더했는데 보내기 전에 다른 기기가 계정을 고쳤다(판 충돌).
  assert.equal(acct.write(add('m1')(acct.snapshot().profile), add('m1')), true);
  server.row.state = validateStudyDocument(createStudyDocument(profile({ topik: 4 }), server.row.state.consent)); server.row.revision++;
  await acct.retry();
  assert.ok(await until(() => acct.snapshot().phase === 'consented' && acct.snapshot().profile.docs.some((d) => d.id === 'm1') && acct.snapshot().profile.topik === 4), '계정 것 위에 고침을 다시 적용한다');
  // 학생이 m1을 되돌렸고, 다시 적용한 저장과 함께 계정에 닿는다.
  assert.equal(acct.write(drop('m1')(acct.snapshot().profile), drop('m1')), true);
  await acct.retry();
  assert.equal(acct.snapshot().pending, false);
  assert.equal(server.row.state.profile.docs.some((d) => d.id === 'm1'), false, '되돌린 값이 계정에 있다');
  // 미뤄 둔 정리(다음 차례)가 돌기 전에 같은 탭에서 닫았다 다시 연다(계정 바뀜 · 세션 다시 이어짐).
  const opened = acct.open('acct-1');
  await opened;
  await new Promise((r) => setTimeout(r, 30));
  assert.notEqual(acct.snapshot().phase, 'choose', '이미 계정에 들어간 옛 사본을 고르라고 묻지 않는다');
  assert.deepEqual(drafts(storage), [], '옛 사본이 남지 않는다');
  assert.equal(server.row.state.profile.docs.some((d) => d.id === 'm1'), false);
  acct.close();
});

test('판 충돌을 풀려고 계정 것을 받는 사이 학생이 또 고치고 다른 기기가 지웠다가 처음 고침과 같은 조건으로 새로 동의해도, 마지막 고침을 올리지 못했다고 알린다(GPT GA1)', async () => {
  const server = fakeServer(), storage = memoryStorage(), acct = make(server, storage);
  await acct.open('acct-1'); await acct.give({ profile: profile(), minor: false, lang: 'ko' });
  const consent = server.row.state.consent;
  // 다른 기기가 같은 동의로 다른 칸을 저장했다(판 2): 이 탭의 고침은 판 충돌로 돌아온다.
  server.row.state = validateStudyDocument(createStudyDocument(profile({ gradePct: 50 }), consent)); server.row.revision = 2;
  const fresh = validateStudyDocument(createStudyDocument(profile({ topik: 5 }), { v: CONSENT_VERSION, at: '2026-11-23T09:00:00.000Z', minor: false, guardian: false, lang: 'ko', base: 3 }));
  // 계정 것을 받는 사이 학생이 급수를 6으로 또 고치고, 다른 기기가 지웠다가(판 3) 처음 고침과 같은 급수 5로 새로 동의했다(판 4).
  server.beforeNextLoad(() => { acct.write(profile({ topik: 6 }), (p) => ({ ...p, topik: 6 })); server.row.state = fresh; server.row.revision = 4; });
  acct.write(profile({ topik: 5 }), (p) => ({ ...p, topik: 5 }));
  await acct.retry();
  assert.ok(await until(() => acct.snapshot().consentChanged === true), '마지막 고침(급수 6)이 계정에 없다고 알린다');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(server.row.revision, 4, '옛 동의로 한 고침을 새 동의 위에 올리지 않는다');
  assert.deepEqual(server.row.state, fresh);
  assert.equal(acct.snapshot().profile.topik, 5, '계정 것을 보인다');
  assert.ok(await until(() => drafts(storage).length === 0));
  acct.close();
});

test('다른 기기에서 지웠거나 지운 뒤 새로 동의한 것을 계정 것으로 알게 되면, 이 탭이 앞서 그 계정에 보낸 동의 기록도 버린다(GPT GA2)', async () => {
  const server = fakeServer(), sent = new Map();
  const acct = createStudyAccount({ request: server.request, storage: memoryStorage(), now: NOW, sent });
  await acct.open('acct-1');
  assert.equal(await acct.give({ profile: profile(), minor: true, lang: 'mn' }), true);
  assert.equal(sent.get('acct-1')?.size, 1);
  // 다른 기기가 지웠다(판 2). 이 탭은 모르고 고쳐 보낸다.
  server.row.state = null; server.row.revision = 2;
  acct.write(profile({ topik: 5 }), (p) => ({ ...p, topik: 5 }));
  await acct.retry();
  assert.ok(await until(() => acct.snapshot().deletedElsewhere === true));
  assert.equal(sent.has('acct-1'), false, '거둔 동의의 기록을 버린다');
  // 지운 빈 행 위에서 새로 준 동의는 기억한다.
  assert.equal(await acct.give({ profile: profile(), minor: false, lang: 'ko' }), true);
  assert.equal(sent.get('acct-1')?.size, 1);
  // 다른 기기가 또 지우고(판 4) 새로 동의했다(판 5). 이 탭의 고침은 동의 어긋남으로 돌아오고, 앞서 보낸 동의의 기록도 버린다.
  server.row.state = validateStudyDocument(createStudyDocument(profile({ topik: 1 }), { v: CONSENT_VERSION, at: '2026-11-23T09:00:00.000Z', minor: false, guardian: false, lang: 'en', base: 4 })); server.row.revision = 5;
  acct.write(profile({ topik: 6 }), (p) => ({ ...p, topik: 6 }));
  await acct.retry();
  assert.ok(await until(() => acct.snapshot().consentChanged === true), '올리지 못한 고침을 알린다');
  assert.equal(sent.has('acct-1'), false, '거둬진 동의의 기록을 버린다');
  acct.close();
});

test('지우기가 계정에 닿은 뒤 마무리를 기다리는 사이 같은 계정을 다시 열어 새로 동의하면, 앞 지우기가 끝나도 새 동의의 기록은 남긴다(카본 A2 · GPT GA3)', async () => {
  const server = fakeServer(), storage = memoryStorage(), sent = new Map();
  const acct = createStudyAccount({ request: server.request, storage, now: NOW, sent });
  await acct.open('acct-1');
  assert.equal(await acct.give({ profile: profile(), minor: false, lang: 'ko' }), true);
  // 다른 기기가 먼저 지웠다(판 2). 이 탭은 모르고 고친 것을 보내는 중에 지우기를 누른다: 지우기는 닿고, 동의 어긋남 풀기가 계정 것을 받다 붙잡힌다.
  server.row.state = null; server.row.revision = 2;
  acct.write(profile({ topik: 5 }), (p) => ({ ...p, topik: 5 }));
  const releaseSave = server.holdSave();
  const sending = acct.retry();
  assert.ok(await until(() => server.held()), '고친 것을 보내는 중이다');
  const removed = acct.remove();
  await new Promise((r) => setTimeout(r, 10));
  const release = server.holdLoad();
  releaseSave();
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(await until(() => server.held()), '동의 어긋남을 풀려고 계정 것을 받는 중이다');
  await acct.open('acct-1');
  assert.equal(await acct.give({ profile: profile({ topik: 2 }), minor: true, lang: 'mn' }), true, '다시 연 쪽에서 새로 동의했다');
  const fresh = [...(sent.get('acct-1') || [])].filter((s) => JSON.parse(s).base === 2);
  assert.equal(fresh.length, 1);
  release();
  assert.equal(await removed, true, '앞 지우기는 계정에 닿았다');
  await sending;
  assert.ok(sent.get('acct-1')?.has(fresh[0]), '새로 준 동의의 기록은 남는다');
  assert.equal(server.row.state?.consent?.base, 2, '새 동의는 계정에 있다');
  acct.close();
});

test('남은 초안 목록은 사본 묶음으로 맞춘다: 대표 사본만 치우고 같은 묶음의 다른 사본이 남으면 동기화처럼 키가 앞선 사본을 대표로 남기고, 다 치운 묶음은 내리며, 동기화와 같은 차례로 둔다(카본 A1 · GPT GA4 · 2회차 GPT GA1)', async () => {
  const A1 = '11111111-1111-4111-8111-111111111111', A2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', A3 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', B1 = '22222222-2222-4222-8222-222222222222';
  const key = (d) => STUDY_CACHE_PREFIX + 'acct-1:draft:' + d;
  // [치우지 못한 사본, 남은 초안 목록(차례대로)]: 만든 때는 A1 9:00 · B1 9:30 · A2 10:00 · A3 11:00이다.
  for (const [stuck, want] of [[[A2], [A2]], [[A2, A3], [A2]], [[A3, B1], [A3, B1]], [[A2, A3, B1], [A2, B1]]]) {
    const server = fakeServer(), storage = memoryStorage();
    server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 2;
    // 같은 고침의 똑같은 사본 셋(A1 · A2 · A3)과 다른 고침 하나(B1). 열 때 앞선 사본(A1 · A2)을 치우지 못해 세 사본이 한 묶음으로 남는다(묶음의 대표는 키가 앞선 A1).
    putDraftAt(storage, A1, '2026-11-21T09:00:00.000Z', 1, consentDoc(0, { topik: 4 }));
    putDraftAt(storage, A2, '2026-11-21T10:00:00.000Z', 1, consentDoc(0, { topik: 4 }));
    putDraftAt(storage, A3, '2026-11-21T11:00:00.000Z', 1, consentDoc(0, { topik: 4 }));
    putDraftAt(storage, B1, '2026-11-21T09:30:00.000Z', 1, consentDoc(0, { topik: 5 }));
    const removeItem = storage.removeItem;
    let blocked = new Set([key(A1), key(A2)]);
    storage.removeItem = (k) => { if (blocked.has(k)) throw new Error('지우지 못함'); removeItem(k); };
    const a = make(server, storage);
    await a.open('acct-1');
    assert.equal(a.snapshot().phase, 'choose');
    assert.deepEqual(a.snapshot().localDrafts.map((d) => d.id), [B1, A1], '두 묶음이고 A 묶음의 대표는 A1이다');
    // 「계정 것 쓰기」: 이번에는 stuck만 지우지 못한다.
    blocked = new Set(stuck.map(key));
    assert.equal(await a.useAccount(), true);
    assert.deepEqual(drafts(storage).sort(), stuck.map(key).sort());
    assert.deepEqual(a.snapshot().localDrafts.map((d) => d.id), want, `남은 묶음만, 동기화가 고를 대표와 차례로 보인다(${stuck.length}개 남음)`);
    storage.removeItem = removeItem;
    a.close();
  }
});

test('앞선 정리로 이미 저장소에서 사라진 목록 항목은, 남은 묶음이 모두 목록의 다른 항목과 맞으면 되살리지 않는다(2회차 GPT GA2)', async () => {
  const A1 = '11111111-1111-4111-8111-111111111111', B1 = '22222222-2222-4222-8222-222222222222', key = (d) => STUDY_CACHE_PREFIX + 'acct-1:draft:' + d;
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 2;
  putDraftAt(storage, A1, '2026-11-21T09:00:00.000Z', 1, consentDoc(0, { topik: 4 }));
  putDraftAt(storage, B1, '2026-11-21T09:30:00.000Z', 1, consentDoc(0, { topik: 5 }));
  const removeItem = storage.removeItem, getItem = storage.getItem;
  storage.removeItem = (k) => { if (k === key(B1)) throw new Error('지우지 못함'); removeItem(k); };
  // 동기화가 목록을 알린 뒤 이 제어기가 치우기 전에 처음 읽는 순간 A1이 저장소에서 사라진다(목록을 다시 맞추지 않은 앞선 정리를 흉내 낸다).
  // 동기화가 읽는 것은 그대로 두고 제어기의 읽기(readDrafts)만 가린다.
  let armed = false;
  storage.getItem = (k) => { if (armed && k === key(A1) && /readDrafts/.test(new Error().stack)) { armed = false; storage.data.delete(k); return null; } return getItem(k); };
  const a = make(server, storage);
  await a.open('acct-1');
  assert.deepEqual(a.snapshot().localDrafts.map((d) => d.id), [B1, A1]);
  armed = true;
  assert.equal(await a.useAccount(), true);
  assert.equal(armed, false, '치우기 전에 A1이 사라졌다');
  assert.deepEqual(drafts(storage), [key(B1)]);
  assert.deepEqual(a.snapshot().localDrafts.map((d) => d.id), [B1], '지우지 못한 B1만 남고 사라진 A1은 되살리지 않는다');
  storage.removeItem = removeItem; storage.getItem = getItem;
  a.close();
});

test('남은 초안을 지우지 못하고 저장소를 다시 읽지도 못하면, 남은 것이 없다고 단정하지 않고 목록을 그대로 둔다(GPT GA5)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 2;
  const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222', stuck = STUDY_CACHE_PREFIX + 'acct-1:draft:' + B;
  putDraftAt(storage, A, '2026-11-21T09:00:00.000Z', 1, consentDoc(0, { topik: 4 }));
  putDraftAt(storage, B, '2026-11-21T10:00:00.000Z', 1, consentDoc(0, { topik: 5 }));
  const removeItem = storage.removeItem, getItem = storage.getItem;
  let broken = false;
  // 지우기가 막힌 순간부터 그 기록은 읽기도 막힌다.
  storage.removeItem = (k) => { if (k === stuck) { broken = true; throw new Error('지우지 못함'); } removeItem(k); };
  storage.getItem = (k) => { if (broken && k === stuck) throw new Error('읽지 못함'); return getItem(k); };
  const a = make(server, storage);
  await a.open('acct-1');
  assert.equal(a.snapshot().phase, 'choose');
  assert.equal(await a.useAccount(), true);
  assert.ok(broken, '지우기가 막혔다');
  assert.ok(a.snapshot().localDrafts.some((d) => d.id === B), '지우지 못한 초안이 목록에 남아 로그아웃이 묻는다');
  storage.removeItem = removeItem; storage.getItem = getItem;
  a.close();
});

test('고른 초안이 계정에 닿은 뒤 미뤄 둔 정리로 남은 초안 목록이 바뀌면 앱에도 알린다(GPT GA6)', async () => {
  const server = fakeServer(), storage = memoryStorage();
  let last = null;
  server.row.state = consentDoc(0, { topik: 3 }); server.row.revision = 2;
  putDraftAt(storage, '11111111-1111-4111-8111-111111111111', '2026-11-21T09:00:00.000Z', 1, consentDoc(0, { topik: 4 }));
  putDraftAt(storage, '22222222-2222-4222-8222-222222222222', '2026-11-21T10:00:00.000Z', 1, consentDoc(0, { topik: 5 }));
  const acct = createStudyAccount({ request: server.request, storage, now: NOW, onChange: (sn) => { last = sn; } });
  await acct.open('acct-1');
  assert.equal(acct.snapshot().phase, 'choose');
  assert.equal(await acct.pickDraft(acct.snapshot().localDrafts[0].id), true);
  assert.ok(await until(() => server.row.state?.profile.topik === 5 && !acct.snapshot().pending), '고른 초안이 계정에 닿았다');
  assert.ok(await until(() => drafts(storage).length === 0), '고르지 않은 사본도 치웠다');
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(acct.snapshot().localDrafts.length, 0);
  assert.deepEqual(last.localDrafts, acct.snapshot().localDrafts, '앱이 받은 마지막 상태도 같다');
  acct.close();
});
