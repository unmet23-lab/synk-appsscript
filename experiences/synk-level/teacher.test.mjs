import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createTeacher, sendable, TURNS } from './lib/teacher.mjs';
import { sentencesOf } from './lib/write.mjs';

const { scenes } = JSON.parse(fs.readFileSync(new URL('./content/teacher/asks.json', import.meta.url), 'utf8'));
const hash = { teacher: 'T', essay: 'E' }, scene = scenes[0];
const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
/** 답을 차례로 준다. 함수면 불러서, Error면 던진다 */
function make(replies, more = {}) {
  const sent = [];
  let n = 0;
  const post = async (where, body, { signal }) => { sent.push({ where, ...body }); const r = replies.shift(); if (r instanceof Error) throw r; return typeof r === 'function' ? r(body, signal) : r; };
  return { sent, t: createTeacher({ post, hash, scenes, uuid: () => `id${++n}`, ...more }) };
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
  assert.deepEqual(await createTeacher({ hash, scenes }).open(), { fix: false, talk: false, essay: false });
});

test('짧은 글: status 여덟 갈래와 200이 아닌 답, 끊김, 늦음이 저마다 갈 길 하나로 끝난다', async () => {
  const good = { status: 'ok', covers: [{ id: 'm1', ok: true }], fixes: [{ at: 1, from: '가', to: '나', rule_id: null }] };
  assert.deepEqual(await make([ok(good)]).t.fixer('u13-3')(['글']), { way: 'ok', covers: good.covers, fixes: good.fixes });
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
  const fails = [new Error('끊김'), { status: 500, data: {} }, { status: 401, data: {} }, ok({ status: 'unavailable', resend: true }), ok({ status: 'busy' }), ok({ status: 'done_before' }), next('a01'), ok({ status: 'ok', ask_id: 'a05' })];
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

test('이야기: 다섯째 차례는 같은 요청 번호로 한 번만 다시 보내고, 그래도 안 되면 고침 없이 끝난다', async () => {
  const five = ['a03', 'a06', 'a08', 'a10'].map(next), run = async (tail) => { const m = make([...five, ...tail]), k = m.t.talk(scene.id); let r; for (let i = 0; i < 5; i++) r = await k.answer('네.'); return { r, m }; };
  const once = await run([new Error('끊김'), ok({ status: 'done_before' })]);
  assert.deepEqual(once.r, { way: 'ok', end: true, say: '', fixes: [] });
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

test('53번 글은 쓰기 첨삭으로 가고, 보내기 전에 글 길이를 본다', async () => {
  const m = make([ok({ status: 'ok', feedback: { kind: 'essay' } }), ok({ status: 'unavailable' })]);
  assert.equal((await m.t.essay('w53-level-orders', '글')).way, 'ok');
  assert.equal((await m.t.essay('w53-level-orders', '글')).way, 'own');
  assert.deepEqual([m.sent[0].where, m.sent[0].bank_hash, m.sent[0].action], ['world-writing', 'E', 'feedback']);
  assert.deepEqual([sendable(['', ' ']), sendable(['', '글']), sendable(['가'.repeat(301)]), sendable(['가'.repeat(300)])], [false, true, false, true]);
  assert.equal(sentencesOf('하나예요. 둘이에요.').length, 2);
});
