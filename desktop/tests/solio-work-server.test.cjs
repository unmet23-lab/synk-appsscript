'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {createWorkServer} = require('../src/solio-work-server.cjs');

const state = {open: true, plan: 'free', top: 1, level: 1, slot: '2026-12-14T08',
  now: '2026-12-14T00:00:00.000Z', next: '2026-12-21T00:00:00.000Z', run: null};
const reply = (data, status = 200) => new Response(JSON.stringify({version: 1, ...data}), {status});
const create = (fetcher, getAccessToken = () => 'test') => createWorkServer({fetcher, getAccessToken});

test('고정 주소에 해당 요청의 칸만 보내고 서버가 내린 세기를 받는다', async () => {
  const calls = [];
  const work = create((url, init) => {
    assert.equal(url, 'https://workspace.synk.im/api/native/solio/work');
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.headers.Authorization, 'Bearer test');
    assert.equal(init.signal.aborted, false);
    calls.push(JSON.parse(init.body));
    return reply([state, {open: false, plan: 'free'}, {ok: true, answer: {picks: []}},
      {ok: false, later: state.next}, {}][calls.length - 1]);
  });
  assert.deepEqual(await work.status(3), state);
  assert.deepEqual(await work.status(3), {open: false});
  const base = {slot: state.slot, level: 1};
  const list = {...base, job: 'n1', store: '가게', rows: ['목록']};
  const single = {...base, job: 'n2', store: '가게', doc: '문서'};
  const done = {...base, result: 'none', rows: 0};
  assert.deepEqual(await work.ask({...list, doc: '빼기', extra: 1}), {ok: true, answer: {picks: []}});
  assert.deepEqual(await work.ask({...single, rows: []}), {ok: false, later: state.next});
  await work.done({...done, store: '빼기'});
  const status = {version: 1, op: 'status', level: 3};
  assert.deepEqual(calls, [status, status, {version: 1, op: 'ask', ...list},
    {version: 1, op: 'ask', ...single}, {version: 1, op: 'done', ...done}]);
});

test('손님 문의는 켜져 있는지부터 묻고, 꺼져 있으면 손님 글을 보내지 않는다', async () => {
  const input = {store: '가게', rows: ['값 줄'], rules: ['규칙 줄'], doc: '손님 글'}, calls = [];
  const create1 = answers => create((url, init) => { calls.push(JSON.parse(init.body)); return reply(answers.shift()); });
  for (const closed of [{open: false}, state, {...state, read: null}, {...state, read: true}]) {
    calls.length = 0;
    await assert.rejects(create1([closed]).now(input), {code: 'CLOSED'});
    assert.deepEqual(calls, [{version: 1, op: 'status', level: 1}]);
  }
  const live = {...state, read: {per: 'day', limit: 10, used: 0}}, picked = {lines: [], rules: [], date: '', human: true};
  calls.length = 0;
  assert.deepEqual(await create1([live, {ok: true, answer: picked, read: live.read}]).now({...input, slot: '빼기', won: 1}), {ok: true, answer: picked});
  assert.deepEqual(calls[1], {version: 1, op: 'now', job: 'n3', ...input});
  assert.deepEqual(await create1([live, {ok: false, later: state.next}]).now(input), {ok: false, later: state.next});
  await assert.rejects(create1([live, {ok: true}]).now(input), {code: 'NETWORK'});
  // 상태 답은 지금 화면이 받는 칸 그대로다
  assert.deepEqual(await create1([live]).status(3), state);
});

test('마친 회차 수(run)가 실린 상태도 칸을 바꾸지 않고 그대로 넘긴다', async () => {
  for (const run of [{per: 'day', limit: 45, used: 3}, {per: 'week', limit: 45, used: 45}]) {
    assert.deepEqual(await create(() => reply({...state, run})).status(3), {...state, run});
  }
});

test('이번 달 쓴 양(use)은 0 이상의 정수 퍼센트일 때만 그 칸만 넘기고, 꼴이 틀리면 칸을 빼고 나머지는 그대로 넘긴다(2단계 설계 10장)', async () => {
  assert.deepEqual(await create(() => reply({...state, use: {pct: 17, extra: 1}})).status(3), {...state, use: {pct: 17}});
  assert.deepEqual(await create(() => reply({...state, use: {pct: 0}})).status(3), {...state, use: {pct: 0}});
  assert.deepEqual(await create(() => reply({...state, use: {pct: 240}})).status(3), {...state, use: {pct: 240}}, '넘친 달도 그대로 건넨다');
  for (const use of [null, [], 'x', {}, {pct: -1}, {pct: 1.5}, {pct: '17'}, {pct: Number.MAX_SAFE_INTEGER + 2}]) {
    assert.deepEqual(await create(() => reply({...state, use})).status(3), state, JSON.stringify(use));
  }
  assert.deepEqual(await create(() => reply({open: false, use: {pct: 5}})).status(3), {open: false}, '닫힌 답에는 싣지 않는다');
});

test('토큰이 없거나 받는 도중 계정이 바뀌면 보내지 않는다', async () => {
  let sent = 0;
  const fetcher = () => { sent++; };
  for (const get of [() => '', () => null, () => 'a b', () => { throw Error(); }]) {
    await assert.rejects(create(fetcher, get).status(3), {code: 'LOGIN'});
  }
  let same = true;
  await assert.rejects(create(fetcher, () => { same = false; return 'test'; }).status(3, {guard: () => same}), {code: 'AUTH_CHANGED'});
  assert.equal(sent, 0);
});

for (const [status, code, expected] of [
  [401, 'AUTH_REQUIRED', 'LOGIN'], [403, 'CLIENT_FORBIDDEN', 'LOGIN'], [403, 'ACCOUNT_UNAVAILABLE', 'LOGIN'],
  [403, 'CLOSED', 'CLOSED'], [403, 'NOT_IN_PLAN', 'CLOSED'], [503, 'NOT_CONFIGURED', 'CLOSED'],
  [409, 'STALE', 'STALE'], [413, 'TOO_LONG', 'INPUT'], [400, 'INVALID_INPUT', 'INPUT'], [502, 'PROVIDER', 'PROVIDER'],
  [409, 'BUSY', 'NETWORK'], [429, 'RATE_LIMITED', 'NETWORK'], [503, 'TEMPORARY_UNAVAILABLE', 'NETWORK'],
  [500, 'CLOSED', 'NETWORK'], [401, 'OTHER', 'NETWORK'],
]) {
  test(status + ' ' + code + ' 응답을 ' + expected + '으로 돌려준다', async () => {
    await assert.rejects(create(() => reply({error: {code}}, status)).status(3), {code: expected, message: expected});
  });
}

test('잘못된 판과 날짜, 빠진 칸, 깨진 JSON과 너무 큰 답은 거절한다', async () => {
  for (const patch of [{version: 2}, {open: 1}, {slot: '2026-12-14'}, {level: '1'}, {now: '2026-02-30T00:00:00Z'},
    {next: '2026-12-15'}, {plan: null}, {top: null}, {run: undefined}]) {
    await assert.rejects(create(() => reply({...state, ...patch})).status(3), {code: 'NETWORK'});
  }
  for (const data of [{ok: true}, {ok: true, answer: []}, {ok: false, later: '1'}, {answer: {}}]) {
    await assert.rejects(create(() => reply(data)).ask({}), {code: 'NETWORK'});
  }
  const huge = JSON.stringify({...state, version: 1, value: '가'.repeat(360000)});
  for (const r of [new Response('{'), new Response(huge), {ok: true, text: () => huge}]) {
    await assert.rejects(create(() => r).status(3), {code: 'NETWORK'});
  }
});

test('답을 다 읽은 뒤에도 로그인 묶음을 대조한다', async () => {
  let same = true;
  const work = create(() => ({ok: true, async text() { same = false; return JSON.stringify({version: 1, ...state}); }}));
  await assert.rejects(work.status(3, {guard: () => same}), {code: 'AUTH_CHANGED'});
});

test('밖에서 끊은 요청은 취소로 구분한다', async () => {
  const controller = new AbortController();
  const work = create((url, {signal}) => {
    controller.abort();
    signal.throwIfAborted();
  });
  await assert.rejects(work.ask({}, {signal: controller.signal}), {code: 'CANCELLED'});
  await assert.rejects(work.status(3, {signal: controller.signal}), {code: 'CANCELLED'});
});

test('토큰을 기다리다 끊으면 바로 끝나고 뒤늦게 토큰을 받아도 보내지 않는다', async () => {
  const pending = Promise.withResolvers(), controller = new AbortController();
  let sent = 0;
  const work = create(() => { sent++; }, () => pending.promise);
  const answer = work.status(3, {signal: controller.signal});
  controller.abort();
  await assert.rejects(answer, {code: 'CANCELLED'});
  pending.resolve('test');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sent, 0);
});

test('응답을 계속 기다려도 요청별 제한 시간이 지나면 끝낸다', async t => {
  const limits = [];
  let timer;
  t.mock.method(AbortSignal, 'timeout', ms => {
    limits.push(ms);
    timer = new AbortController();
    return timer.signal;
  });
  const work = create(() => ({ok: true, text: () => new Promise(() => {})}));
  for (const call of [() => work.status(3), () => work.ask({}), () => work.done({result: 'none'})]) {
    const answer = call();
    await new Promise(resolve => setImmediate(resolve));
    timer.abort();
    await assert.rejects(answer, {code: 'NETWORK'});
  }
  assert.deepEqual(limits, [20000, 120000, 20000]);
});
