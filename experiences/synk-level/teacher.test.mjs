import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createTeacher, sendable, TURNS } from './lib/teacher.mjs';
import { sentencesOf } from './lib/write.mjs';

const { scenes } = JSON.parse(fs.readFileSync(new URL('./content/teacher/asks.json', import.meta.url), 'utf8'));
const hash = { teacher: 'T', essay: 'E' }, scene = scenes[0];
const ok = (data) => ({ status: 200, data: { ok: true, accountId: 'A', ...data } });
/** 답을 차례로 준다. 함수면 불러서, Error면 던진다. 401이면 로그인도 끝난다. login()은 새 로그인이다 */
function make(replies, more = {}) {
  const sent = [];
  let n = 0, count = 1, seat = 1;
  const post = async (where, body, { signal }) => {
    sent.push({ where, ...body });
    const mine = seat, next = replies.shift();
    if (next instanceof Error) throw next;
    const r = await (typeof next === 'function' ? next(body, signal) : next);
    if (r?.status === 401 && seat === mine) seat = 0;
    return r;
  };
  post.seat = () => seat;
  return { sent, login: () => { seat = count += 1; }, t: createTeacher({ post, hash, scenes, uuid: () => `id${++n}`, ...more }) };
}
const next = (id) => ok({ status: 'ok', ask_id: id, say: `그렇군요. ${id}`, say_easy: id, fixes: [] });

test('열렸는지: 지문이 같고 남은 횟수가 있어야 열린 것이고, 못 물었으면 닫힌 것이며 다음에 다시 묻는다', async () => {
  const st = (open, left, content_hash = 'T') => ok({ open, left, content_hash }), w = (enabled, bankHash = 'E') => ok({ enabled, bankHash });
  const all = { fix: true, talk: true };
  assert.deepEqual(await make([st(all, { fix: 1, talk: 5 }), w(true)]).t.open(), { fix: true, talk: true, essay: true });
  assert.deepEqual(await make([st(all, { fix: 0, talk: 4 }), w(true, 'X')]).t.open(), { fix: false, talk: false, essay: false });
  assert.deepEqual(await make([st(all, { fix: 2, talk: 5 }, 'X'), w(false)]).t.open(), { fix: false, talk: false, essay: false });
  const m = make([new Error('끊김'), { status: 503, data: {} }, st({ fix: true, talk: false }, { fix: 1, talk: 0 }), w(false)]);
  assert.deepEqual(await m.t.open(), { fix: false, talk: false, essay: false });
  assert.deepEqual(await m.t.open(), { fix: true, talk: false, essay: false });
  await m.t.open();
  assert.equal(m.sent.length, 4);
  const half = make([new Error('끊김'), w(true), st(all, { fix: 1, talk: 5 }), w(true)]);
  assert.deepEqual([await half.t.open(), await half.t.open()], [{ fix: false, talk: false, essay: true }, { fix: true, talk: true, essay: true }], '한 곳만 못 물었으면 다시 묻는다');
  assert.deepEqual(await createTeacher({ hash, scenes }).open(), { fix: false, talk: false, essay: false });
});

test('짧은 글: status 여덟 갈래와 200이 아닌 답, 끊김, 늦음이 저마다 갈 길 하나로 끝난다', async () => {
  const good = { status: 'ok', covers: [{ id: 'm1', ok: true }], fixes: [{ at: 1, from: '가', to: '나', rule_id: null }] };
  assert.deepEqual(await make([ok(good)]).t.fixer('u13-3')(['글']), { way: 'ok', covers: good.covers, fixes: good.fixes, more: 0 });
  for (const status of ['off', 'limit', 'budget', 'stale', 'busy', 'done_before']) assert.deepEqual(await make([ok({ status, resend: false })]).t.fixer('u13-3')(['글']), { way: 'own', why: status });
  assert.equal((await make([ok({ status: 'unavailable', resend: false })]).t.fixer('u13-3')(['글'])).way, 'own');
  for (const bad of [{ status: 500, data: {} }, { status: 200, data: null }, new Error('끊김'), undefined, ok({ status: 'ok' }), ok({ status: 'ok', covers: [], fixes: 'x' })]) assert.equal((await make([bad]).t.fixer('u13-3')(['글'])).way, 'own');
  assert.deepEqual(await make([{ status: 401, data: {} }]).t.fixer('u13-3')(['글']), { way: 'own', why: 'login', login: true });
  let cut = false;
  const slow = make([(_, signal) => new Promise(() => signal.addEventListener('abort', () => { cut = true; }))], { wait: 20 });
  assert.equal((await slow.t.fixer('u13-3')(['글'])).way, 'own');
  assert.ok(cut);
});

test('짧은 글: 보내기 전에 막히면 한 번은 다시 보낼 수 있고, 새 요청 번호를 쓰며, 두 번째는 이어 가기만 남는다', async () => {
  const stuck = ok({ status: 'unavailable', resend: true }), m = make([stuck, stuck]), send = m.t.fixer('u13-3');
  assert.deepEqual(await send(['글']), { way: 'again' });
  assert.equal((await send(['글'])).way, 'own');
  assert.notEqual(m.sent[0].request_id, m.sent[1].request_id);
});

test('이야기: 첫째에서 넷째 차례가 무엇으로 실패해도 원고의 안 물은 물음으로 잇고 다섯째 고침을 받는다', async () => {
  const fails = [new Error('끊김'), { status: 500, data: {} }, ok({ status: 'unavailable', resend: true }), ok({ status: 'busy' }), ok({ status: 'done_before' }), next('a01'), ok({ status: 'ok', ask_id: 'a05' })];
  for (const at of [0, 1, 2, 3]) for (const fail of fails) {
    const replies = ['a03', 'a06', 'a08', 'a10'].map(next);
    replies[at] = fail;
    const m = make([...replies, ok({ status: 'ok', say: '고마워요.', fixes: [{ at: 2, from: '가', to: '나', rule_id: null }] })]), talk = m.t.talk(scene.id);
    for (let i = 0; i < 4; i++) {
      const r = await talk.answer('네, 좋아요.');
      assert.equal(r.by, i === at ? 'own' : 'teacher');
      if (i === at) assert.equal(r.ask.say, scene.asks.find((q) => q.id === r.ask.id).say);
    }
    const end = await talk.answer('네, 좋아요.');
    assert.ok(end.end); assert.equal(end.fixes.length, 1);
    assert.equal(new Set(talk.asked).size, TURNS);
    assert.deepEqual(m.sent.map((b) => [b.turn, b.asked.length, b.said.length]), [1, 2, 3, 4, 5].map((n) => [n, n, n - 1]));
    assert.equal(await talk.answer('또'), null);
  }
});

test('이야기: 로그인이 끝나면 그 뒤로는 아무것도 보내지 않고, 원고의 물음만으로 끝까지 잇는다', async () => {
  for (const at of [0, 1, 2, 3, 4]) {
    const replies = [...['a03', 'a06', 'a08', 'a10'].map(next), ok({ status: 'ok', say: '고마워요.', fixes: [] })];
    replies[at] = { status: 401, data: null };
    const m = make(replies), talk = m.t.talk(scene.id), got = [];
    for (let i = 0; i < TURNS; i++) got.push(await talk.answer(`말 ${i + 1}`));
    assert.deepEqual(got.slice(0, 4).map((r) => r.by), [0, 1, 2, 3].map((i) => (i < at ? 'teacher' : 'own')));
    assert.deepEqual(got[4], { way: 'ok', end: true, say: '', fixes: [], more: 0 });
    assert.deepEqual([m.sent.length, new Set(talk.asked).size], [at + 1, TURNS]);
  }
});

test('이야기: 다섯째 차례는 같은 요청 번호로 한 번만 다시 보내고, 그래도 안 되면 고침 없이 끝난다', async () => {
  const five = ['a03', 'a06', 'a08', 'a10'].map(next), run = async (tail) => { const m = make([...five, ...tail]), k = m.t.talk(scene.id); let r; for (let i = 0; i < 5; i++) r = await k.answer('네.'); return { r, m }; };
  const once = await run([new Error('끊김'), ok({ status: 'done_before' })]);
  assert.deepEqual(once.r, { way: 'ok', end: true, say: '', fixes: [], more: 0 });
  assert.equal(once.m.sent.length, 6);
  assert.equal(once.m.sent[4].request_id, once.m.sent[5].request_id);
  assert.equal((await run([new Error('끊김'), ok({ status: 'ok', say: '네.', fixes: [] })])).r.say, '네.');
});

test('이야기: 닫힌 답은 그 자리에서 미리 쓴 길로 가고, 보내는 중에 또 누른 것은 보내지 않는다', async () => {
  for (const status of ['off', 'limit', 'budget', 'stale']) {
    const m = make([ok({ status })]), k = m.t.talk(scene.id);
    assert.deepEqual(await k.answer('네.'), { way: 'own', why: status });
    assert.equal(await k.answer('네.'), null);
  }
  const m = make([next('a02')]), k = m.t.talk(scene.id, { recall: ['x', 'y', 'z'] });
  const [a, b] = await Promise.all([k.answer('네.'), k.answer('네.')]);
  assert.equal(a.ask.id, 'a02'); assert.equal(b, null); assert.equal(m.sent.length, 1);
  assert.deepEqual(m.sent[0].recall, ['x', 'y']);
});

test('서버가 보여 주지 못한 고침의 수를 그대로 넘긴다. 고침이 비었어도 수가 있으면 다 맞은 글이 아니다', async () => {
  const good = { status: 'ok', covers: [{ id: 'm1', ok: true }], fixes: [] };
  for (const [more, want] of [[2, 2], [0, 0], [undefined, 0], [-1, 0], ['2', 0]]) assert.equal((await make([ok({ ...good, more })]).t.fixer('u13-3')(['글'])).more, want);
  const m = make([...['a03', 'a06', 'a08', 'a10'].map(next), ok({ status: 'ok', say: '고마워요.', fixes: [], more: 1 })]), k = m.t.talk(scene.id);
  let end; for (let i = 0; i < 5; i++) end = await k.answer('네.');
  assert.deepEqual(end, { way: 'ok', end: true, say: '고마워요.', fixes: [], more: 1 });
});

test('누구의 답인지 모르면 버리고, 열려 있는지부터 다시 묻는다', async () => {
  const st = (accountId, w = accountId) => [ok({ accountId, open: { fix: true, talk: true }, left: { fix: 2, talk: 5 }, content_hash: 'T' }), ok({ accountId: w, enabled: true, bankHash: 'E' })];
  const fixed = (accountId) => ok({ accountId, status: 'ok', covers: [], fixes: [] }), closed = { way: 'own', why: 'account' }, all = { fix: true, talk: true, essay: true }, none = { fix: false, talk: false, essay: false };
  for (const accountId of [undefined, null, '', 7]) { const { t } = make([fixed(accountId)]); assert.deepEqual([await t.fixer('u13-3')(['글']), t.account()], [closed, null]); }
  // 한 로그인의 답인데 서버가 앞과 다른 계정이라고 한다
  const n = make([...st('A'), fixed('B'), fixed(undefined), fixed('B'), ...st('A'), fixed('A')]);
  await n.t.open();
  for (let i = 0; i < 3; i += 1) assert.deepEqual([await n.t.fixer('u13-3')(['글']), n.t.account()], [closed, 'A'], '한 로그인의 계정은 처음 안 계정이다');
  assert.deepEqual([await n.t.open(), n.t.account(), (await n.t.fixer('u13-3')(['글'])).way], [all, 'A', 'ok']);
  assert.deepEqual(await make(st('A', 'B')).t.open(), none, '두 함수가 서로 다른 계정이라고 한다');
});

test('로그인이 끝나거나 바뀌면 계정을 잊고, 앞 로그인으로 보낸 것의 답은 언제 와도 쓰지 않는다', async () => {
  const gone = { status: 401, data: null }, none = { fix: false, talk: false, essay: false }, later = () => { let come; const wait = new Promise((yes) => { come = yes; }); return [() => wait, come]; };
  const st = (accountId) => [ok({ accountId, open: { fix: true, talk: true }, left: { fix: 2, talk: 5 }, content_hash: 'T' }), ok({ accountId, enabled: true, bankHash: 'E' })];
  const fixed = (accountId) => ok({ accountId, status: 'ok', covers: [], fixes: [] }), login = { way: 'own', why: 'login', login: true };
  const m = make([...st('A'), gone, gone, fixed('B'), st('B')[0], gone]), send = (t) => t.fixer('u13-3')(['글']);
  await m.t.open();
  assert.deepEqual([await m.t.open({ fresh: true }), m.t.account()], [none, null]);
  assert.deepEqual([await send(m.t), m.t.account(), m.sent.length], [login, null, 4], '로그인이 없으면 보내지 않는다');
  m.login();
  assert.deepEqual([(await send(m.t)).way, m.t.account()], ['ok', 'B'], '다음 사람의 첫 답을 버리지 않는다');
  assert.deepEqual([await m.t.open({ fresh: true }), m.t.account()], [none, null], '묻는 사이에 로그인이 끝났다');
  // 앞사람이 보낸 글의 답이 다음 사람이 로그인한 뒤에 온다
  for (const last of [fixed('A'), gone]) {
    const [slow, come] = later(), n = make([...st('A'), slow, ...st('B')]);
    await n.t.open();
    const before = send(n.t);
    n.login();
    await n.t.open();
    come(last);
    assert.deepEqual(await before, login);
    assert.deepEqual([await n.t.open(), n.t.account(), n.sent.length], [{ fix: true, talk: true, essay: true }, 'B', 5]);
  }
});

test('로그인 번호를 모르는 통로도 받는다. 계정이 달라진 답은 버리고 다음부터 새 계정으로 안다', async () => {
  let who = 'A';
  const t = createTeacher({ post: async () => (who ? ok({ status: 'ok', covers: [], fixes: [], accountId: who }) : { status: 401, data: {} }), hash, scenes });
  assert.equal((await t.fixer('u13-3')(['글'])).way, 'ok');
  assert.equal(t.account(), 'A');
  who = 'B';
  assert.deepEqual(await t.fixer('u13-3')(['글']), { way: 'own', why: 'account' });
  assert.equal((await t.fixer('u13-3')(['글'])).way, 'ok');
  assert.equal(t.account(), 'B');
  who = null;
  assert.deepEqual(await t.fixer('u13-3')(['글']), { way: 'own', why: 'login', login: true });
  assert.equal(t.account(), null);
  // 거절되었거나 계정이 달라진 것을 안 뒤에는 앞사람의 이야기를 보내지 않는다
  for (const [how, by] of [['거절', 'own'], ['다른 계정', 'account']]) {
    let id = 'A', refuse = false;
    const told = [], post = async (_, body) => {
      if (body.action === 'talk') told.push(id);
      return refuse ? { status: 401, data: {} } : ok({ status: 'ok', covers: [], fixes: [], accountId: id, ask_id: scene.asks[body.turn]?.id, say: '네.', say_easy: '네.' });
    };
    const u = createTeacher({ post, hash, scenes }), k = u.talk(scene.id);
    await k.answer('하나');
    if (how === '거절') { refuse = true; await u.fixer('u13-3')(['글']); refuse = false; id = 'B'; }
    else { id = 'B'; await u.fixer('u13-3')(['글']); await u.fixer('u13-3')(['글']); }
    const r = await k.answer('둘');
    assert.deepEqual([r.why ?? r.by, told], [by, ['A']], how);
  }
});

test('이야기 가운데 계정이 바뀌면 그 자리에서 끝낸다', async () => {
  const other = ok({ accountId: 'B', status: 'ok', ask_id: 'a06', say: '그렇군요.', say_easy: '네', fixes: [] }), closed = { way: 'own', why: 'account' };
  const m = make([next('a03'), other]), k = m.t.talk(scene.id);
  assert.equal((await k.answer('네.')).ask.id, 'a03');
  assert.deepEqual(await k.answer('네.'), closed);
  assert.equal(await k.answer('네.'), null); assert.equal(m.sent.length, 2);
  const last = make([...['a03', 'a06', 'a08', 'a10'].map(next), new Error('끊김'), other]), t = last.t.talk(scene.id);
  let r; for (let i = 0; i < 5; i++) r = await t.answer('네.');
  assert.deepEqual(r, closed);
  // 화면이 열렸는지 새로 물어 다른 계정인 것을 알았으면, 앞사람이 쓴 말을 보내지 않는다
  const st = (accountId) => [ok({ accountId, open: { talk: true }, left: { talk: 5 }, content_hash: 'T' }), ok({ accountId })];
  const n = make([...st('A'), next('a03'), ...st('B')]), old = n.t.talk(scene.id);
  await n.t.open();
  await old.answer('앞사람의 말');
  n.login();
  await n.t.open();
  assert.deepEqual([await old.answer('다음 말'), await old.answer('또'), n.sent.length], [closed, null, 5]);
});

test('이야기의 주인은 그 로그인으로 나중에 안 계정이기도 하다. 첫 답이 끊겼어도 다른 사람에게 이어지지 않는다', async () => {
  let release;
  const st = (accountId) => [ok({ accountId, open: { talk: true }, left: { talk: 5 }, content_hash: 'T' }), ok({ accountId, enabled: true, bankHash: 'E' })];
  for (const [who, end] of [['B', 'account'], ['A', 'own']]) {
    const m = make([() => new Promise((_, no) => { release = no; }), ...st('A'), ...st(who)]), k = m.t.talk(scene.id), first = k.answer('하나');
    await m.t.open(); release(new Error('끊김'));
    assert.equal((await first).by, 'own');
    m.login(); await m.t.open();
    const r = await k.answer('둘');
    assert.deepEqual([r.why ?? r.by, m.sent.filter((x) => x.action === 'talk').length], [end, 1], who);
  }
});

test('randomUUID가 없는 브라우저에서도 같은 꼴의 요청 번호로 보낸다', async (ctx) => {
  Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: undefined });
  ctx.after(() => { delete crypto.randomUUID; });
  const ids = [], post = async (_, body) => { ids.push(body.request_id); return ok({ status: 'ok', covers: [], fixes: [] }); };
  const t = createTeacher({ post, hash, scenes });
  for (let i = 0; i < 2; i += 1) assert.equal((await t.fixer('u13-3')(['글'])).way, 'ok');
  assert.equal(new Set(ids).size, 2);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('53번 글은 쓰기 첨삭으로 가고, 보내기 전에 글 길이를 본다', async () => {
  const m = make([ok({ status: 'ok', feedback: { kind: 'essay' } }), ok({ status: 'unavailable' })]);
  assert.equal((await m.t.essay('w53-level-orders', '글')).way, 'ok');
  assert.equal((await m.t.essay('w53-level-orders', '글')).way, 'own');
  assert.deepEqual([m.sent[0].where, m.sent[0].bank_hash, m.sent[0].action], ['world-writing', 'E', 'feedback']);
  assert.deepEqual([sendable(['', ' ']), sendable(['', '글']), sendable(['가'.repeat(301)]), sendable(['가'.repeat(300)])], [false, true, false, true]);
  assert.equal(sentencesOf('하나예요. 둘이에요.').length, 2);
});
