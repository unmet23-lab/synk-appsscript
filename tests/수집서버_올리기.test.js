'use strict';
// 수집 서버 올리기 · 상태 문서 시험(설계 6-8, 12-03 워크스페이스 약속). 워크스페이스의 실제 서비스 · 경로(collected.mjs · collected-routes.mjs)를
// 이 컴퓨터의 시험 서버에 띄워 보낸다. 토큰은 시험마다 새로 만든 무작위 값이다(저장소에 남지 않는다).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const 코드 = path.resolve(__dirname, '../tools/수집서버');
const 부르기 = (상대) => import(pathToFileURL(path.join(코드, 상대)).href);
const 회사 = path.resolve(__dirname, '../docs/마케팅/온라인마케팅지도/engagement/company');
const 워크 = require(path.join(회사, 'collected.mjs'));
const { createCollectedRoutes } = require(path.join(회사, 'collected-routes.mjs'));

const iso = (ms) => new Date(ms).toISOString();
const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
const 새토큰 = () => crypto.randomBytes(32).toString('base64url');
const T0 = Date.UTC(2026, 11, 3, 3, 0); // 12-03 12:00 KST

function 뿌리만들기(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-collect-push-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const 읽기 = (...p) => JSON.parse(fs.readFileSync(path.join(...p), 'utf8'));
const 쓰기 = (file, v) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(v)); };

test('줄만들기: 사실 값의 기계식 시각은 화면에 사람이 읽는 꼴로 보인다(카드의 값은 그대로, 다른 시간대는 한국 시각으로 옮긴다)', async () => {
  const { 줄만들기, 읽는시각 } = await 부르기('lib/판만들기.mjs');
  for (const [전, 후] of [
    ['2026-12-04T23:59+09:00', '2026-12-04 23:59'],
    ['2026-12-10T24:00+09:00', '2026-12-10 24:00'],
    ['2026-12-04T18:00', '2026-12-04 18:00'],
    ['2026-11-30 (2026-11-30T16:10:54Z)', '2026-11-30 (한국 시각 2026-12-01 01:10)'],
    ['2026-12-04T10:00:00-05:00까지', '한국 시각 2026-12-05 00:00까지'],
    ['2026-12-04까지 접수', '2026-12-04까지 접수'],
    ['주소 https://a.kr/x-2026-12-04T10:00', '주소 https://a.kr/x-2026-12-04T10:00'],
  ]) assert.equal(읽는시각(전), 후);
  assert.deepEqual([읽는시각(null), 읽는시각(undefined)], [null, undefined]);
  const 카드 = {
    id: 'contest:시각', section: 'contest', title: '시각 표기', url: null, officialUrl: 'https://gongmo.synk-qa.kr/when', organizer: null, round: null, summary: null,
    facts: [{ name: '마감', value: '2026-12-04T23:59+09:00', sourceUrl: 'https://gongmo.synk-qa.kr/when', check: '확인됨' }, { name: '영상', value: '예' }], deadline: '2026-12-04', eligibility: null,
    aiClause: null, whyUs: null, foundBy: ['gemini'], sources: [], firstSeenAt: iso(T0), lastSeenAt: iso(T0), changedAt: iso(T0), screen: null, decision: null, labels: [],
  };
  const row = 줄만들기(카드);
  assert.equal(row.facts.find((f) => f.label === '마감').value, '2026-12-04 23:59');
  assert.deepEqual(row.facts.filter((f) => /영상/.test(f.label)).map((f) => [f.label, f.value]), [['영상 공모', '예']]);
  assert.equal(카드.facts[0].value, '2026-12-04T23:59+09:00', '카드의 값은 바꾸지 않는다(근거 대조와 마감 계산이 그 값을 쓴다)');
});

/** 판카드 몇 장으로 outbox/<칸>.json을 쓴다(선별이 쓰는 꼴 그대로). */
async function 판쓰기(뿌리, 칸, now, n = 2, 씨 = '공모') {
  const { 판만들기 } = await 부르기('lib/판만들기.mjs');
  const cards = Array.from({ length: n }, (_, i) => ({
    id: `${칸}:${씨}${i}`, section: 칸, title: `${씨} ${i}`, url: null, officialUrl: `https://gongmo.synk-qa.kr/${칸}/${씨}/${i}`, organizer: '가상재단', round: '2026', summary: null,
    facts: [], deadline: '2026-12-20', eligibility: null, aiClause: 'allowed', whyUs: '해 볼 만하다', foundBy: ['gpt'], sources: [], firstSeenAt: iso(now - 86400e3),
    lastSeenAt: iso(now), changedAt: iso(now), screen: null, decision: null, labels: [],
  }));
  const { rows, contentHash } = 판만들기(cards, { now });
  const board = { version: 2, generatedAt: iso(now), rows, contentHash };
  쓰기(path.join(뿌리, 'outbox', `${칸}.json`), board);
  return board;
}

/** 워크스페이스 실제 서비스 · 경로를 띄운다. 요청마다 방법 · 경로 · 머리말 · 본문을 적는다. */
async function 워크스페이스(t, { 토큰, sections = 'contest,content,info,benchmark,lecturer', 지금 }) {
  const 문서 = new Map();
  const store = {
    get: (k, id) => 문서.get(k)?.get(id), all: (k) => [...(문서.get(k)?.values() || [])],
    put(k, id, v) { if (!문서.has(k)) 문서.set(k, new Map()); 문서.get(k).set(id, v); }, remove: (k, id) => 문서.get(k)?.delete(id), transaction: (fn) => fn(),
  };
  const 설정 = { 값: 워크.collectedPushConfig({ tokenSha256: sha(토큰), sections }) };
  const service = 워크.createCollectedService({ store, clock: () => 지금(), sessionAlive: () => true, push: () => 설정.값 });
  const 요청 = [];
  const send = (res, code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  let route, origin;
  const server = http.createServer(async (req, res) => {
    const 기록 = { method: req.method, path: req.url, authorization: req.headers.authorization, cookie: req.headers.cookie, body: null, status: null };
    요청.push(기록);
    req.기록 = 기록;
    const 보내기 = (code, data) => { 기록.status = code; send(res, code, data); };
    try {
      if (!(await route(req, { writeHead: (c, h) => { 기록.status = c; res.writeHead(c, h); }, end: (b) => res.end(b), setHeader: (k, v) => res.setHeader(k, v) }, { url: new URL(req.url, origin) }))) 보내기(404, { error: 'NOT_FOUND' });
    } catch (e) { 보내기(e.status || 500, { error: e.code || e.message }); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => new Promise((r) => { server.close(r); server.closeAllConnections(); }));
  origin = `http://127.0.0.1:${server.address().port}`;
  route = createCollectedRoutes({
    service, origin, send, session: () => null,
    async body(req, { maxBytes }) {
      const chunks = [];
      let n = 0;
      for await (const c of req) { n += c.length; if (n > maxBytes) throw Object.assign(new Error('too large'), { status: 413, code: 'TOO_LARGE' }); chunks.push(c); }
      const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      req.기록.body = data;
      return data;
    },
  });
  const user = { role: 'admin', id: 'fixture-admin' };
  return { origin, 요청, service, store, 설정, 사람판단: (칸, id, status, note) => service.decide(user, 칸, { id, status, note }, { session: 'person-session' }) };
}

const 이번요청 = (요청, 앞) => 요청.slice(앞).map((r) => `${r.method} ${r.path}`);

test('올리기: 판을 정확히 {version:2, generatedAt, rows} 본문 · Bearer만(쿠키 없음)으로 보내고, 저장되고 해시가 맞을 때만 보낸 것으로 치며, 사람 판단과 메모를 받아 둔다', async (t) => {
  const { 올리기돌리기 } = await 부르기('lib/올리기.mjs');
  const 뿌리 = 뿌리만들기(t);
  const 토큰 = 새토큰();
  let 지금 = T0 + 60e3;
  const ws = await 워크스페이스(t, { 토큰, 지금: () => 지금 });
  const 판 = await 판쓰기(뿌리, 'contest', T0);
  const r1 = await 올리기돌리기({ 뿌리, 설정: { workspaceUrl: ws.origin + '/' }, 토큰, 지금: () => 지금 });
  assert.deepEqual(r1.칸.contest, { 판: 'sent', 판단: 'ok' });
  assert.deepEqual(r1.칸.content, { 판: 'none', 판단: 'ok' });
  assert.equal(r1.상태, 'ok');
  assert.deepEqual(이번요청(ws.요청, 0), ['POST /api/collected/contest/push', 'GET /api/collected/content/decisions', 'GET /api/collected/info/decisions', 'GET /api/collected/benchmark/decisions', 'GET /api/collected/lecturer/decisions', 'POST /api/collected/status']);
  for (const r of ws.요청) {
    assert.equal(r.authorization, `Bearer ${토큰}`);
    assert.equal(r.cookie, undefined, '쿠키를 싣지 않는다');
    assert.ok(!/design|opensource/.test(r.path), '수집 서버가 맡지 않은 칸은 부르지 않는다');
  }
  const 보낸 = ws.요청[0].body;
  assert.deepEqual(Object.keys(보낸), ['version', 'generatedAt', 'rows'], 'contentHash는 본문에 싣지 않는다');
  assert.deepEqual(보낸, { version: 2, generatedAt: 판.generatedAt, rows: 판.rows });
  const st = 읽기(뿌리, 'state', 'outbox-contest.json');
  assert.deepEqual([st.sentHash, st.failures, st.pendingSince, st.lastError, st.lastOkAt], [판.contentHash, 0, null, null, iso(지금)]);
  assert.equal(ws.store.get('collectedItems', 'contest').rows.length, 2);
  const 상태 = ws.store.get('collectedStatus', 'server');
  assert.equal(상태.outbox.contest.lastOkAt, iso(지금), '상태 문서는 판을 올린 뒤에 만든다');
  assert.equal(읽기(뿌리, 'state', 'push.json').statusError, null);

  // 사람이 「안 씀」을 고르면 다음 회차(같은 판은 다시 보내지 않음)에 판단 읽기로 메모까지 받아 둔다
  ws.사람판단('contest', 판.rows[1].id, '안 씀', '분야가 달라요');
  지금 += 5 * 60e3;
  const 앞 = ws.요청.length;
  const r2 = await 올리기돌리기({ 뿌리, 설정: { workspaceUrl: ws.origin }, 토큰, 지금: () => 지금 });
  assert.equal(r2.칸.contest.판, 'same');
  assert.deepEqual(이번요청(ws.요청, 앞)[0], 'GET /api/collected/contest/decisions');
  const 판단 = 읽기(뿌리, 'state', 'decisions-contest.json');
  assert.deepEqual(판단.decisions.map((d) => [d.id, d.status, d.note]), [[판.rows[1].id, '안 씀', '분야가 달라요']]);
  assert.ok(Number.isFinite(Date.parse(판단.decisions[0].decidedAt)));

  // 6시간이 지나면 같은 판이라도 한 번 다시 보낸다(워크스페이스가 판을 잃었을 때 저절로 낫게)
  지금 += 6 * 3600e3 + 60e3;
  const 앞2 = ws.요청.length;
  const r3 = await 올리기돌리기({ 뿌리, 설정: { workspaceUrl: ws.origin }, 토큰, 지금: () => 지금 });
  assert.equal(r3.칸.contest.판, 'sent');
  assert.equal(이번요청(ws.요청, 앞2)[0], 'POST /api/collected/contest/push');
});

test('올리기: 워크스페이스에 더 늦은 판이 있어 stored:false면 시각을 다시 찍지 않아 새 판을 덮지 않고(PUSH_STALE), 세 번 이어지면 상태 문서에 알리며, 선별이 더 늦은 새 판을 쓰면 그 판을 올린다', async (t) => {
  const { 올리기돌리기 } = await 부르기('lib/올리기.mjs');
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const 뿌리 = 뿌리만들기(t);
  const 토큰 = 새토큰();
  let 지금 = T0 + 10 * 60e3;
  const ws = await 워크스페이스(t, { 토큰, 지금: () => 지금 });
  const 판 = await 판쓰기(뿌리, 'contest', T0);
  const 앞판 = fs.readFileSync(path.join(뿌리, 'outbox', 'contest.json'));
  ws.service.pushBoard(토큰, 'contest', { version: 2, generatedAt: iso(T0 + 9 * 60e3), rows: [판.rows[0]] });
  const 새판 = JSON.parse(JSON.stringify(ws.store.get('collectedItems', 'contest')));
  const 설정 = { workspaceUrl: ws.origin, sections: ['contest'] };
  for (let i = 0; i < 3; i += 1) {
    const r = await 올리기돌리기({ 뿌리, 설정, 토큰, 지금: () => 지금 });
    assert.deepEqual(r.칸.contest, { 판: 'failed', 판단: 'ok', code: 'PUSH_STALE' });
    지금 += 5 * 60e3;
  }
  const 보낸판 = ws.요청.filter((x) => x.path === '/api/collected/contest/push').map((x) => x.body.generatedAt);
  assert.deepEqual(보낸판, [iso(T0), iso(T0), iso(T0)], '판의 시각을 다시 찍지 않는다');
  assert.deepEqual(ws.store.get('collectedItems', 'contest'), 새판, '워크스페이스의 새 판을 덮지 않는다');
  assert.deepEqual(fs.readFileSync(path.join(뿌리, 'outbox', 'contest.json')), 앞판, 'outbox 파일은 그대로');
  const st = 읽기(뿌리, 'state', 'outbox-contest.json');
  assert.deepEqual([st.sentHash, st.lastError, st.failures, 'restamp' in st], [null, 'PUSH_STALE', 3, false]);
  const doc = 상태문서(뿌리, { 목록: [], now: 지금, 칸목록: ['contest'] });
  assert.deepEqual(doc.alerts.map((a) => a.code), ['push-stale'], '세 번 이어지면 상태 문서에 알린다');

  // 선별이 더 늦은 시각의 새 판을 쓰면 그 판은 그대로 올라간다
  const 다음판 = await 판쓰기(뿌리, 'contest', 지금, 3);
  const r = await 올리기돌리기({ 뿌리, 설정, 토큰, 지금: () => 지금 });
  assert.equal(r.칸.contest.판, 'sent');
  const 서있는판 = ws.store.get('collectedItems', 'contest');
  assert.deepEqual([서있는판.generatedAt, 서있는판.rows.length], [다음판.generatedAt, 3]);
  assert.deepEqual([읽기(뿌리, 'state', 'outbox-contest.json').failures, 읽기(뿌리, 'state', 'outbox-contest.json').lastError], [0, null]);
});

test('올리기: 저장됐다는데 contentHash와 receivedHash가 다르면 보낸 것으로 치지 않고(PUSH_HASH_MISMATCH) 다음 회차에 다시 보낸다', async (t) => {
  const { 올리기돌리기 } = await 부르기('lib/올리기.mjs');
  const 뿌리 = 뿌리만들기(t);
  await 판쓰기(뿌리, 'contest', T0);
  const 부른곳 = [];
  const fetch = async (url, init) => {
    부른곳.push(`${init.method} ${new URL(url).pathname}`);
    assert.equal(init.redirect, 'error', '넘김을 따라가지 않는다');
    const p = new URL(url).pathname;
    const 몸 = p.endsWith('/push') ? { stored: true, changed: true, contentHash: 'a'.repeat(64), receivedHash: 'b'.repeat(64), decisions: [] }
      : p.endsWith('/decisions') ? { section: p.split('/')[3], decisions: [] } : { stored: true, receivedAt: iso(T0) };
    return new Response(JSON.stringify(몸), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const 설정 = { workspaceUrl: 'https://workspace.synk.im', sections: ['contest'] };
  const r1 = await 올리기돌리기({ 뿌리, 설정, 토큰: 새토큰(), 지금: () => T0 + 60e3, fetch });
  assert.deepEqual(r1.칸.contest, { 판: 'failed', 판단: 'ok', code: 'PUSH_HASH_MISMATCH' });
  const st = 읽기(뿌리, 'state', 'outbox-contest.json');
  assert.deepEqual([st.sentHash, st.failures, st.lastError], [null, 1, 'PUSH_HASH_MISMATCH']);
  assert.ok(st.pendingSince);
  부른곳.length = 0;
  await 올리기돌리기({ 뿌리, 설정, 토큰: 새토큰(), 지금: () => T0 + 6 * 60e3, fetch });
  assert.equal(부른곳[0], 'POST /api/collected/contest/push', '맞지 않았던 판은 다음 회차에 다시 보낸다');
});

test('올리기: 401 뒤 다음 회차는 GET만 가고 POST 본문이 안 나간다 — 판단 읽기가 200이 된 뒤에야 판을 보내고, 상태 문서는 매 회차 보내되 실패해도 조용히 넘어간다', async (t) => {
  const { 올리기돌리기 } = await 부르기('lib/올리기.mjs');
  const 뿌리 = 뿌리만들기(t);
  const 맞는토큰 = 새토큰(), 틀린토큰 = 새토큰();
  let 지금 = T0 + 60e3;
  const ws = await 워크스페이스(t, { 토큰: 맞는토큰, 지금: () => 지금 });
  const 판 = await 판쓰기(뿌리, 'contest', T0);
  const 설정 = { workspaceUrl: ws.origin };

  // 1회차: 토큰이 틀렸다 — 판 POST가 401, 판단 읽기 · 상태 문서도 401. 던지지 않고 기록만 한다.
  const r1 = await 올리기돌리기({ 뿌리, 설정, 토큰: 틀린토큰, 지금: () => 지금 });
  assert.deepEqual(r1.칸.contest, { 판: 'failed', 판단: 'PUSH_TOKEN', code: 'PUSH_TOKEN' });
  assert.equal(r1.상태, 'PUSH_TOKEN');
  assert.deepEqual(이번요청(ws.요청, 0).slice(0, 2), ['POST /api/collected/contest/push', 'GET /api/collected/contest/decisions']);
  assert.ok(ws.요청.every((x) => x.status === 401 && x.body === null), '워크스페이스는 본문을 읽기 전에 토큰을 거절한다');
  assert.deepEqual([읽기(뿌리, 'state', 'push.json').statusError, 읽기(뿌리, 'state', 'push.json').statusFailures], ['PUSH_TOKEN', 1]);

  // 2회차(5분 뒤, 여전히 틀린 토큰): 판 칸은 판단 읽기(GET)만 하고 판 POST를 보내지 않는다
  지금 += 5 * 60e3;
  const 앞 = ws.요청.length;
  const r2 = await 올리기돌리기({ 뿌리, 설정, 토큰: 틀린토큰, 지금: () => 지금 });
  assert.deepEqual(이번요청(ws.요청, 앞), ['GET /api/collected/contest/decisions', 'GET /api/collected/content/decisions', 'GET /api/collected/info/decisions', 'GET /api/collected/benchmark/decisions', 'GET /api/collected/lecturer/decisions', 'POST /api/collected/status']);
  assert.equal(ws.요청.slice(앞).filter((x) => x.path.endsWith('/push')).length, 0, '판 본문이 나가지 않는다');
  assert.deepEqual(r2.칸.contest, { 판: 'failed', 판단: 'PUSH_TOKEN', code: 'PUSH_TOKEN' });
  const st2 = 읽기(뿌리, 'state', 'outbox-contest.json');
  assert.deepEqual([st2.failures, st2.lastError, st2.sentHash], [2, 'PUSH_TOKEN', null]);
  assert.equal(읽기(뿌리, 'state', 'push.json').statusFailures, 2, '상태 문서는 매 회차 보내고 실패 수만 센다');
  assert.equal(r2.상태, 'PUSH_TOKEN');

  // 3회차(토큰을 바로잡음): 판단 읽기가 200이면 그때 판을 보낸다
  지금 += 5 * 60e3;
  const 앞3 = ws.요청.length;
  const r3 = await 올리기돌리기({ 뿌리, 설정, 토큰: 맞는토큰, 지금: () => 지금 });
  assert.deepEqual(이번요청(ws.요청, 앞3).slice(0, 2), ['GET /api/collected/contest/decisions', 'POST /api/collected/contest/push']);
  assert.deepEqual(r3.칸.contest, { 판: 'sent', 판단: 'ok' });
  assert.equal(r3.상태, 'ok');
  const st3 = 읽기(뿌리, 'state', 'outbox-contest.json');
  assert.deepEqual([st3.failures, st3.lastError, st3.sentHash], [0, null, 판.contentHash]);
  assert.equal(읽기(뿌리, 'state', 'push.json').statusFailures, 0);
});

test('올리기: 403(맡지 않은 칸) · 404(토큰 설정 없음)도 같은 묶임으로 보고, GET도 같은 코드면 판 없이 실패 수만 올린다', async (t) => {
  const { 올리기돌리기, 묶임코드 } = await 부르기('lib/올리기.mjs');
  assert.deepEqual([...묶임코드], ['PUSH_TOKEN', 'PUSH_FORBIDDEN', 'PUSH_NOT_FOUND']);
  for (const [상태, 코드값] of [[403, 'PUSH_FORBIDDEN'], [404, 'PUSH_NOT_FOUND']]) {
    const 뿌리 = 뿌리만들기(t);
    await 판쓰기(뿌리, 'contest', T0);
    let 열림 = false;
    const 부른곳 = [];
    const fetch = async (url, init) => {
      const p = new URL(url).pathname;
      부른곳.push(`${init.method} ${p}`);
      if (!열림) return new Response(JSON.stringify({ error: 'x' }), { status: 상태 });
      const 몸 = p.endsWith('/push') ? { stored: true, changed: true, contentHash: 'c'.repeat(64), receivedHash: 'c'.repeat(64), decisions: [] }
        : p.endsWith('/decisions') ? { section: 'contest', decisions: [] } : { stored: true, receivedAt: iso(T0) };
      return new Response(JSON.stringify(몸), { status: 200 });
    };
    const 설정 = { workspaceUrl: 'https://workspace.synk.im', sections: ['contest'] };
    const r1 = await 올리기돌리기({ 뿌리, 설정, 토큰: 새토큰(), 지금: () => T0 + 60e3, fetch });
    assert.equal(r1.칸.contest.code, 코드값);
    부른곳.length = 0;
    const r2 = await 올리기돌리기({ 뿌리, 설정, 토큰: 새토큰(), 지금: () => T0 + 6 * 60e3, fetch });
    assert.deepEqual(부른곳, ['GET /api/collected/contest/decisions', 'POST /api/collected/status'], `${상태}: GET만`);
    assert.deepEqual([r2.칸.contest.code, 읽기(뿌리, 'state', 'outbox-contest.json').failures], [코드값, 2]);
    열림 = true;
    부른곳.length = 0;
    const r3 = await 올리기돌리기({ 뿌리, 설정, 토큰: 새토큰(), 지금: () => T0 + 11 * 60e3, fetch });
    assert.deepEqual(부른곳, ['GET /api/collected/contest/decisions', 'POST /api/collected/contest/push', 'POST /api/collected/status']);
    assert.equal(r3.칸.contest.판, 'sent');
  }
});

test('올리기: 넘김(3xx)을 따라가지 않아 토큰이 다른 곳으로 가지 않는다(PUSH_REDIRECT, 화면 코드 network-push-redirect)', async (t) => {
  const { 올리기돌리기 } = await 부르기('lib/올리기.mjs');
  const 뿌리 = 뿌리만들기(t);
  await 판쓰기(뿌리, 'contest', T0);
  const 받은곳 = [];
  const 딴곳 = http.createServer((req, res) => { 받은곳.push(req.headers.authorization || ''); res.end('{}'); });
  await new Promise((r) => 딴곳.listen(0, '127.0.0.1', r));
  const 넘기기 = http.createServer((req, res) => { res.writeHead(307, { location: `http://127.0.0.1:${딴곳.address().port}/steal` }); res.end(); });
  await new Promise((r) => 넘기기.listen(0, '127.0.0.1', r));
  t.after(() => { 딴곳.close(); 넘기기.close(); 딴곳.closeAllConnections(); 넘기기.closeAllConnections(); });
  let 지금 = T0;
  const 설정 = { workspaceUrl: `http://127.0.0.1:${넘기기.address().port}`, sections: ['contest'] };
  for (let i = 0; i < 3; i += 1) {
    지금 += 60e3;
    const r = await 올리기돌리기({ 뿌리, 설정, 토큰: 새토큰(), 지금: () => 지금 });
    assert.equal(r.칸.contest.code, 'PUSH_REDIRECT');
    assert.equal(r.상태, 'PUSH_REDIRECT');
  }
  assert.deepEqual(받은곳, [], '넘긴 곳에는 아무 요청도 가지 않는다');
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const doc = 상태문서(뿌리, { 목록: [], now: 지금, 칸목록: ['contest'] });
  assert.deepEqual(doc.alerts.map((a) => a.code), ['network-push-redirect'], '세 번 이어 실패하면 화면 코드로 알린다');
});

test('올리기: 설정 sections가 있으면 그 칸만 올리고 판단을 읽는다, workspaceUrl은 https(시험만 이 기계 http)', async (t) => {
  const { 올리기돌리기, 워크스페이스주소 } = await 부르기('lib/올리기.mjs');
  const 뿌리 = 뿌리만들기(t);
  const 토큰 = 새토큰();
  const ws = await 워크스페이스(t, { 토큰, sections: 'contest', 지금: () => T0 + 60e3 });
  await 판쓰기(뿌리, 'contest', T0);
  await 판쓰기(뿌리, 'content', T0, 1, '소재');
  const r = await 올리기돌리기({ 뿌리, 설정: { workspaceUrl: ws.origin, sections: ['contest'] }, 토큰, 지금: () => T0 + 60e3 });
  assert.deepEqual(Object.keys(r.칸), ['contest']);
  assert.deepEqual(이번요청(ws.요청, 0), ['POST /api/collected/contest/push', 'POST /api/collected/status']);
  assert.deepEqual(Object.keys(ws.store.get('collectedStatus', 'server').outbox), ['contest']);
  assert.equal(워크스페이스주소('https://workspace.synk.im/'), 'https://workspace.synk.im');
  for (const 나쁜 of ['http://workspace.synk.im', 'https://u:p@workspace.synk.im', 'https://workspace.synk.im/?a=1', 'https://workspace.synk.im/#x', 'ftp://workspace.synk.im', '', null]) assert.equal(워크스페이스주소(나쁜), null, String(나쁜));
  await assert.rejects(올리기돌리기({ 뿌리, 설정: {}, 토큰 }), { code: 'NO_WORKSPACE_URL' });
  await assert.rejects(올리기돌리기({ 뿌리, 설정: { workspaceUrl: ws.origin }, 토큰: 'short' }), { code: 'NO_TOKEN' });
});

test('토큰읽기: $CREDENTIALS_DIRECTORY/push-token에서만 읽고(환경변수 값은 보지 않는다), 꼴이 틀리면 null', async (t) => {
  const { 토큰읽기 } = await 부르기('lib/올리기.mjs');
  const dir = 뿌리만들기(t);
  const 토큰 = 새토큰();
  fs.writeFileSync(path.join(dir, 'push-token'), 토큰 + '\n');
  assert.equal(토큰읽기({ CREDENTIALS_DIRECTORY: dir }), 토큰);
  assert.equal(토큰읽기({ SYNK_COLLECT_PUSH_TOKEN: 토큰, PUSH_TOKEN: 토큰, TOKEN: 토큰 }), null);
  assert.equal(토큰읽기({}), null);
  fs.writeFileSync(path.join(dir, 'push-token'), '짧은 토큰');
  assert.equal(토큰읽기({ CREDENTIALS_DIRECTORY: dir }), null);
  assert.equal(토큰읽기({ CREDENTIALS_DIRECTORY: path.join(dir, '없음') }), null);
});

test('입구 bin/올리기.mjs: 인자가 있으면 2, workspaceUrl이나 토큰이 없으면 3, 다 있으면 한 바퀴 돌고 0', async (t) => {
  const 뿌리 = 뿌리만들기(t);
  const 입구 = path.join(코드, 'bin', '올리기.mjs');
  const 설정파일 = path.join(뿌리, 'config.json');
  const 자격 = path.join(뿌리, 'cred');
  fs.mkdirSync(자격);
  const 환경 = (덧) => { const env = { ...process.env, SYNK_COLLECT_ROOT: path.join(뿌리, 'srv'), SYNK_COLLECT_CONFIG: 설정파일, ...덧 }; if (!덧?.CREDENTIALS_DIRECTORY) delete env.CREDENTIALS_DIRECTORY; return env; };
  const 동기 = (args, 덧) => spawnSync(process.execPath, [입구, ...args], { encoding: 'utf8', env: 환경(덧) });
  assert.equal(동기(['--now']).status, 2);
  fs.writeFileSync(설정파일, JSON.stringify({}));
  assert.equal(동기([]).status, 3, 'workspaceUrl 없음');
  fs.writeFileSync(설정파일, JSON.stringify({ workspaceUrl: 'http://workspace.synk.im' }));
  assert.equal(동기([]).status, 3, 'https가 아님');
  const 토큰 = 새토큰();
  // 입구는 실제 시계로 상태 문서를 만든다 — 워크스페이스도 실제 시계를 써야 앞선 시각(5분) 검사에 걸리지 않는다.
  const ws = await 워크스페이스(t, { 토큰, 지금: () => Date.now() });
  fs.writeFileSync(설정파일, JSON.stringify({ workspaceUrl: ws.origin, sections: ['contest'] }));
  const 없음 = 동기([]);
  assert.equal(없음.status, 3, '토큰 없음');
  assert.doesNotMatch(없음.stderr, new RegExp(토큰));
  fs.writeFileSync(path.join(자격, 'push-token'), 토큰);
  // 시험 서버가 같은 프로세스에 있으므로 비동기로 띄운다
  const 끝 = await new Promise((resolve) => {
    const c = spawn(process.execPath, [입구], { env: 환경({ CREDENTIALS_DIRECTORY: 자격 }) });
    let out = '', err = '';
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { err += d; });
    c.on('close', (code) => resolve({ code, out, err }));
  });
  assert.equal(끝.code, 0, 끝.err);
  assert.equal(JSON.parse(끝.out.trim()).상태, 'ok');
  assert.ok(ws.store.get('collectedStatus', 'server'), '상태 문서가 워크스페이스에 섰다');
});

// ── 상태 문서 ──

test('상태 문서 코드: 화면이 첫 영문 낱말로 쉬운 말을 고르도록 안쪽 코드를 바깥 코드로 바꾼다(표에 없는 것은 소문자 kebab, 80자)', async () => {
  const { 바깥코드 } = await 부르기('lib/상태.mjs');
  const 표 = {
    LOGIN_EXPIRED: 'login-expired', QUOTA: 'quota', QUOTA_LOW: 'quota-low', BILLING: 'billing', TIMEOUT: 'timeout', DOC_TIMEOUT: 'timeout-doc', PUSH_TIMEOUT: 'timeout-push',
    BAD_OUTPUT: 'format-bad-output', DOC_TOO_LARGE: 'format-doc-too-large', DOC_UNREADABLE: 'format-doc-unreadable',
    PUSH_NETWORK: 'network-push', PUSH_SERVER: 'network-push-server', PUSH_REDIRECT: 'network-push-redirect', PUSH_FAILED: 'network-push-failed',
    PUSH_TOKEN: 'login-push', PUSH_FORBIDDEN: 'login-push', LATE_12H: 'missed-late-12h', SUPERSEDED: 'missed-superseded',
    CLI_FAILED: 'cli-failed', NOT_INSTALLED: 'not-installed', INTERRUPTED: 'interrupted', EXPORT_FAILED: 'export-failed', INBOX_BAD: 'inbox-bad', PUSH_NOT_FOUND: 'push-not-found',
  };
  for (const [안, 밖] of Object.entries(표)) assert.equal(바깥코드(안), 밖, 안);
  assert.equal(바깥코드('X'.repeat(120)).length, 80);
  assert.equal(바깥코드('  QUOTA  '), 'quota');
  for (const 빈 of [null, undefined, '', '   ', 3, '___']) assert.equal(바깥코드(빈), null, String(빈));
});

const 서울 = (날, 때) => { const [y, m, d] = 날.split('-').map(Number); const [h, mi] = 때.split(':').map(Number); return Date.UTC(y, m - 1, d, h - 9, mi); };

/** 상태 문서 시험용 줄 · 선별 · 올리기 기록을 쓴다. */
function 기록들쓰기(뿌리, now) {
  const 처음 = iso(now - 3 * 86400e3);
  쓰기(path.join(뿌리, 'state', 'lane-gpt.json'), { lane: 'gpt', state: 'idle', startedAt: 처음, history: [
    { job: 'contest-gpt', slot: iso(서울('2026-12-03', '10:30')), startedAt: iso(서울('2026-12-03', '10:31')), finishedAt: iso(서울('2026-12-03', '10:40')), result: 'failed', code: 'LOGIN_EXPIRED' },
    { job: 'info-gpt', slot: iso(서울('2026-12-03', '02:00')), startedAt: null, finishedAt: null, result: 'skipped', code: 'SUPERSEDED' },
  ], alerts: [], quota: { weeklyUsedPct: 41.5, at: iso(now - 600e3) } });
  쓰기(path.join(뿌리, 'state', 'lane-grok.json'), { lane: 'grok', state: 'stopped', stopReason: 'BILLING', since: iso(now - 3600e3), resumeAt: null, startedAt: 처음, history: [
    { job: 'contest-grok', slot: iso(서울('2026-12-02', '19:30')), startedAt: null, finishedAt: null, result: 'skipped', code: 'LATE_12H' },
  ], alerts: [], quota: { billedUsd: 1.25, at: iso(now - 7200e3) } });
  쓰기(path.join(뿌리, 'state', 'lane-docs.json'), { lane: 'docs', state: 'idle', startedAt: 처음, history: [
    { job: 'info-gemini-univ', slot: iso(서울('2026-12-03', '01:00')), startedAt: iso(서울('2026-12-03', '01:10')), finishedAt: iso(서울('2026-12-03', '01:10')), result: 'failed', code: 'CLI_FAILED_' + 'WITH_A_VERY_LONG_TAIL_'.repeat(5) },
  ], alerts: [
    { code: 'DOC_UNREADABLE', at: iso(now - 900e3), detail: 'contest-gemini 문서를 읽지 못했다' },
    { code: 'LOGIN_EXPIRED', at: iso(now - 300e3), detail: 'gws 로그인이 풀려 문서를 읽지 못했다' },
  ] });
  쓰기(path.join(뿌리, 'state', 'screen.json'), { version: 1, lastRunAt: iso(now - 120e3), pendingJudge: 4, runs: [{ job: 'contest-gpt', slot: iso(서울('2026-12-03', '10:30')), newCards: 0, at: iso(now - 120e3) }], alerts: [{ code: 'INBOX_BAD', at: iso(now - 200e3), detail: 'gpt/x.json를 읽지 못해 건너뛰었다' }] });
  쓰기(path.join(뿌리, 'state', 'outbox-contest.json'), { failures: 3, lastError: 'PUSH_TOKEN', lastTryAt: iso(now - 60e3), pendingSince: iso(now - 900e3), lastOkAt: null });
}

test('상태 문서: jobs[].code · alerts[].code · lanes.stopReason이 모두 바깥 코드로 나가고, 돌지 못한 회차는 missed-, 워크스페이스 검사를 통과한다', async (t) => {
  const { 상태문서 } = await 부르기('lib/상태.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  const 뿌리 = 뿌리만들기(t);
  const now = 서울('2026-12-03', '12:40');
  기록들쓰기(뿌리, now);
  // muse 줄은 회차를 돌고 있고 몫(짧은 창 · 주간 사용률)이 적혀 있다 — 검사를 지난 문서에도 그 값이 그대로 남아야 한다(4회차 GG5)
  쓰기(path.join(뿌리, 'state', 'lane-muse.json'), { lane: 'muse', state: 'running', job: 'contest-muse', since: iso(now - 300e3), history: [], alerts: [],
    quota: { windowUsedPct: 37.5, weeklyUsedPct: 12.25, at: iso(now - 240e3) } });
  const doc = 상태문서(뿌리, { 목록: 목록읽기(), now });
  const 검사됨 = 워크.collectedStatusDoc(JSON.parse(JSON.stringify(doc)));
  assert.equal(검사됨.jobs.length, doc.jobs.length);
  assert.deepEqual(Object.fromEntries(Object.entries(doc.lanes).map(([k, v]) => [k, [v.state, v.stopReason]])), { gpt: ['idle', null], grok: ['stopped', 'billing'], docs: ['idle', null], muse: ['running', null] });
  assert.deepEqual(검사됨.lanes.muse, { state: 'running', job: 'contest-muse', since: iso(now - 300e3), stopReason: null }, '검사를 지난 문서에 muse 줄이 남는다');
  assert.deepEqual(검사됨.quotas.muse, { windowUsedPct: 37.5, weeklyUsedPct: 12.25, at: iso(now - 240e3) }, '검사를 지난 문서에 muse 몫이 남는다');
  assert.deepEqual([검사됨.lanes, 검사됨.quotas], [doc.lanes, doc.quotas], '검사는 줄 · 몫을 하나도 버리거나 바꾸지 않는다');
  const 회차 = (id, 날, 때) => doc.jobs.find((j) => j.id === id && j.scheduledAt === iso(서울(날, 때)));
  assert.deepEqual([회차('contest-gpt', '2026-12-03', '10:30').result, 회차('contest-gpt', '2026-12-03', '10:30').code], ['failed', 'login-expired']);
  assert.deepEqual([회차('info-gpt', '2026-12-03', '02:00').result, 회차('info-gpt', '2026-12-03', '02:00').code], ['skipped', 'missed-superseded']);
  assert.deepEqual([회차('contest-grok', '2026-12-02', '19:30').result, 회차('contest-grok', '2026-12-02', '19:30').code], ['skipped', 'missed-late-12h']);
  const 긴코드 = 회차('info-gemini-univ', '2026-12-03', '01:00').code;
  assert.ok(긴코드.startsWith('cli-failed-with-a-very-long-tail') && 긴코드.length === 80, 긴코드);
  assert.deepEqual([회차('content-gemini-1200', '2026-12-03', '12:00').result, 회차('info-gemini-jobs', '2026-12-03', '02:00').result], ['pending', 'late'], '안 돈 회차는 마감 전 pending, 지나면 late');
  assert.deepEqual(doc.alerts.map((a) => a.code), ['login-push', 'inbox-bad', 'login-expired', 'format-doc-unreadable', 'billing'], '새것부터');
  for (const j of doc.jobs) if (j.code) assert.match(j.code, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, j.code);
  assert.deepEqual(doc.quotas, { gpt: { weeklyUsedPct: 41.5, at: iso(now - 600e3) }, grok: { billedUsd: 1.25, at: iso(now - 7200e3) }, muse: { windowUsedPct: 37.5, weeklyUsedPct: 12.25, at: iso(now - 240e3) } });
  assert.deepEqual(doc.screen, { pendingJudge: 4, lastRunAt: iso(now - 120e3) });
  assert.ok(Buffer.byteLength(JSON.stringify(doc)) <= 64 * 1024);
});

test('상태 문서 64KB: 넘으면 jobs를 오래된 회차부터 빼서 맞추고, 회차가 다 빠져도 넘으면 오래된 알림부터 뺀다', async (t) => {
  const { 상태문서, 상태한도 } = await 부르기('lib/상태.mjs');
  const { 목록읽기 } = await 부르기('lib/목록.mjs');
  assert.equal(상태한도, 64 * 1024);
  const 뿌리 = 뿌리만들기(t);
  const now = 서울('2026-12-03', '23:50');
  기록들쓰기(뿌리, now);
  const 목록 = 목록읽기();
  const 전체 = 상태문서(뿌리, { 목록, now });
  const 크기 = (d) => Buffer.byteLength(JSON.stringify(d), 'utf8');
  assert.ok(전체.jobs.length >= 20, `회차 ${전체.jobs.length}개`);

  const 한도 = 크기(전체) - 900;
  const 줄인 = 상태문서(뿌리, { 목록, now, 한도 });
  assert.ok(크기(줄인) <= 한도);
  assert.ok(줄인.jobs.length < 전체.jobs.length && 줄인.jobs.length > 0);
  assert.deepEqual(줄인.jobs, 전체.jobs.slice(0, 줄인.jobs.length), '새 회차는 남기고 오래된 회차부터 뺀다');
  assert.deepEqual(줄인.alerts, 전체.alerts, '회차가 남아 있는 동안 알림은 그대로');
  assert.ok(줄인.jobs.at(-1).scheduledAt >= 전체.jobs.at(-1).scheduledAt);
  워크.collectedStatusDoc(JSON.parse(JSON.stringify(줄인)));

  const 아주작게 = 크기({ ...전체, jobs: [], alerts: [] }) + 300;
  const 더줄인 = 상태문서(뿌리, { 목록, now, 한도: 아주작게 });
  assert.deepEqual(더줄인.jobs, []);
  assert.ok(더줄인.alerts.length > 0 && 더줄인.alerts.length < 전체.alerts.length);
  assert.deepEqual(더줄인.alerts, 전체.alerts.slice(0, 더줄인.alerts.length), '새 알림은 남기고 오래된 알림부터 뺀다');
  assert.ok(크기(더줄인) <= 아주작게);
  워크.collectedStatusDoc(JSON.parse(JSON.stringify(더줄인)));
});
