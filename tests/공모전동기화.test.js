'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { spawnSync } = require('node:child_process');
const { Workspace } = require('../tools/작업실예약.js');
const { 열쇠 } = require('../tools/lib/contest-eligibility.cjs');
const { 동기화, 공모전판, 판묶기, 이력폴더 } = require('../tools/수집/공모전동기화.js');
const { createCollectedService, collectedRow, COLLECTED_LIMITS: 한도 } =
  require('../docs/마케팅/온라인마케팅지도/engagement/company/collected.mjs');
const { createCollectedRoutes } = require('../docs/마케팅/온라인마케팅지도/engagement/company/collected-routes.mjs');

const 지금 = new Date('2026-12-02T00:00:00.000Z'), 오늘 = '2026-12-02';
const 주소 = 'https://notices.example.test/';
const 공고 = (id, title, 값 = {}) => ({ id, title, ai_video: { value: 'AI 영상' }, latest_review: { url: 주소 + encodeURIComponent(id) }, ...값 });
const 파일 = (폴더, 이름, 내용) => fs.writeFileSync(path.join(폴더, 이름), JSON.stringify(내용));
const 본것파일 = f => path.join(f, 이력폴더, '본것.json');
const 날짜 = (ms = 0) => () => new Date(+지금 + ms);

function 보관함(t, 목록 = [공고('old-a', '도시의 밤')]) {
  const f = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-contest-test-'));
  t.after(() => {
    assert.equal(path.dirname(f), path.resolve(os.tmpdir()));
    fs.rmSync(f, { recursive: true, force: true });
  });
  파일(f, '통합목록.json', { items: 목록 });
  파일(f, '신청현황.json', { items: [] });
  return f;
}

async function 가짜서버(t) {
  const 문서 = new Map(), 세션 = new Map(), 경로 = [], 판들 = [];
  const store = {
    get: (k, id) => 문서.get(k)?.get(id),
    all: k => [...(문서.get(k)?.values() || [])],
    put(k, id, val) { if (!문서.has(k)) 문서.set(k, new Map()); 문서.get(k).set(id, val); },
    remove: (k, id) => 문서.get(k)?.delete(id),
    transaction: fn => fn(),
  };
  const service = createCollectedService({ store, clock: () => +지금 + 86400000, sessionAlive: id => 세션.has(id) });
  const user = { role: 'admin', id: 'fixture-admin' };
  const send = (res, code, data) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  let route, 다음세션 = 0;
  const server = http.createServer(async (req, res) => {
    const p = req.url;
    경로.push(p);
    try {
      if (p === '/api/login') {
        const id = 'fake-' + (++다음세션);
        세션.set(id, { hash: id, body: { csrfToken: id }, user });
        res.setHeader('set-cookie', 'synk_company_session=' + id);
        return send(res, 200, { user, csrfToken: id });
      }
      if (p === '/api/logout') {
        const removed = 세션.delete((req.headers.cookie || '').split('=')[1]);
        return send(res, removed ? 200 : 401, {});
      }
      assert.equal(await route(req, res, { url: new URL(p, origin) }), true);
    } catch (e) { send(res, e.status || 500, { error: e.message }); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  route = createCollectedRoutes({
    service, origin, send, session: req => 세션.get((req.headers.cookie || '').split('=')[1]),
    async body(req, { maxBytes }) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const buf = Buffer.concat(chunks);
      assert.ok(buf.length <= maxBytes);
      const data = JSON.parse(buf);
      판들.push(data);
      return data;
    },
  });
  async function 연결(options) {
    assert.deepEqual(options, { session: null });
    const ws = new Workspace(origin);
    await ws.login({ email: 'founder@example.test', password: 'fixture' });
    return ws;
  }
  const 사람판단 = (id, status) => service.decide(user, 'contest', { id, status }, { session: 'person' });
  const 외부판 = (rows, ms) => service.snapshot(user, 'contest', { version: 1, generatedAt: 날짜(ms)().toISOString(), rows }, { session: 'different-pc' });
  return { 연결, 경로, 세션, 판들, 저장판: () => store.get('collectedItems', 'contest'), 사람판단, 외부판 };
}

test('드라이런은 기존 지도와 KST 마감·신청·자격을 읽고, 회원 세션과 로컬 이력을 만들지 않는다', async t => {
  const 목록 = [
    공고('old-20261122-a', '열린 도시 영화제', { calendar_20261110: { end: '2026-11-30' } }),
    공고('ineligible', '참가 제한 대회'), 공고('taken', '이미 신청'), 공고('late', '지난 마감'),
    공고('before', '내일부터 접수'), 공고('at', '지금 마감'), 공고('bad-url', '주소 없음', { latest_review: { url: 'https://user:pass@example.test' } }),
    공고('wait', '자격 확인 중'), 공고('over', '접은 공고', { application_status: '포기' }),
  ];
  const f = 보관함(t, 목록);
  파일(f, '신청현황.json', { items: [{ id: 'taken', name: '이미 신청' }] });
  const 판정 = [
    ['열린 도시 영화제', { status: '됨', quote: '지역 제한 없음', 공고: { 마감: '2026-12-02 09:01' } }],
    ['참가 제한 대회', { status: '안 됨' }], ['지금 마감', { status: '됨', 공고: { 마감: '2026-12-02 09:00' } }],
    ['내일부터 접수', { status: '됨', 공고: { 접수시작: '2026-12-03' } }], ['지난 마감', { status: '됨', 공고: { 마감: '2026-12-01' } }],
  ];
  파일(f, '자격판정.json', { schema: 'synk-contest-eligibility-v1', items: Object.fromEntries(판정.map(([title, v]) => [열쇠(title), v])) });
  const 목록전 = fs.readdirSync(f);
  const r = await 동기화({ 보관함: f, 시계: 날짜(), 연결: () => assert.fail() });
  assert.deepEqual(r.body.rows.map(x => x.id), ['old-20261122-a', 'wait']);
  assert.equal(r.body.rows[0].firstSeenAt, '2026-11-22');
  assert.ok(r.body.rows[0].facts.some(x => x.label === '응모 자격' && x.value === '됨'));
  assert.ok(r.body.rows[0].facts.some(x => x.label === '자격 근거' && x.value === '지역 제한 없음'));
  assert.ok(r.body.rows[1].facts.some(x => x.value === '확인 전'));
  assert.equal(r.주소제외, 1);
  assert.deepEqual(fs.readdirSync(f), 목록전);
  const cli = path.resolve(__dirname, '../tools/수집/공모전동기화.js');
  for (const extra of [[], ['--dry-run']]) {
    const run = spawnSync(process.execPath, [cli, '--보관함', f, ...extra], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(JSON.parse(run.stdout).실행, false);
  }
  assert.deepEqual(fs.readdirSync(f), 목록전);
});

test('실제 서버 계약으로 전체 교체·해시·같은 판·판단 갱신·제외 복구·자동 로그아웃을 확인한다', async t => {
  const f = 보관함(t, [공고('old-a', '도시의 밤'), 공고('old-b', '바다')]), api = await 가짜서버(t);
  const run = ms => 동기화({ 보관함: f, 실행: true, 연결: api.연결, 시계: 날짜(ms) });
  const 첫 = await run(0);
  assert.match(첫.contentHash, /^[0-9a-f]{64}$/);
  assert.equal(api.저장판().contentHash, 첫.contentHash);
  assert.equal(첫.bytes, Buffer.byteLength(JSON.stringify(첫.body)));
  assert.deepEqual(api.판들, [첫.body], '판이 없는 공모전 칸에서는 후보 판만 보낸다');
  assert.equal((await run(10)).changed, false);
  assert.deepEqual(api.판들[1], 첫.body, '판이 생긴 뒤에는 기존 줄과 시각 그대로 전체 판단을 요청한다');
  api.사람판단('old-a', '안 씀'); api.사람판단('old-b', '보류');
  const r = await run(20);
  assert.deepEqual(r.body.rows.map(x => x.id), ['old-b']);
  assert.ok(r.body.rows[0].facts.some(f => f.label === '지난 상태' && f.value === '보류'));
  assert.deepEqual(api.판들.at(-1), r.body);
  assert.ok(JSON.parse(fs.readFileSync(본것파일(f))).decisions.some(x => x.id === 'old-a' && x.status === '안 씀'));
  api.사람판단('old-a', '');
  const 복구 = await run(30);
  assert.deepEqual(복구.body.rows.map(x => x.id).sort(), ['old-a', 'old-b']);
  assert.equal(api.저장판().contentHash, 복구.contentHash);
  assert.equal(api.세션.size, 0);
  assert.equal(api.경로.filter(x => x === '/api/login').length, 4);
  assert.equal(api.경로.filter(x => x === '/api/logout').length, 4);
  assert.ok(api.경로.every(p => !p.endsWith('/decision')));
  파일(f, '통합목록.json', { items: [] });
  assert.equal((await run(40)).body.rows.length, 0);
  assert.equal(api.저장판().rows.length, 0);
});

test('낡은 판·같은 시각 다른 판은 거절하고 마지막 성공 이력을 보존하며 로그아웃한다', async t => {
  const f = 보관함(t), api = await 가짜서버(t);
  const run = ms => 동기화({ 보관함: f, 실행: true, 연결: api.연결, 시계: 날짜(ms) });
  const 앞 = await run(50), local = fs.readFileSync(본것파일(f));
  파일(f, '통합목록.json', { items: [공고('another', '다른 영화제')] });
  for (const ms of [49, 50]) {
    await assert.rejects(run(ms), /더 최근/);
    assert.deepEqual(fs.readFileSync(본것파일(f)), local);
    assert.equal(api.저장판().contentHash, 앞.contentHash);
    assert.equal(api.세션.size, 0);
  }
});

test('기존 판을 읽은 직후 다른 PC가 새 판을 올렸으면 새 판과 본것을 보존하고 종료한다', async t => {
  const f = 보관함(t), api = await 가짜서버(t);
  const 첫 = await 동기화({ 보관함: f, 실행: true, 연결: api.연결, 시계: 날짜(-1000) });
  const local = fs.readFileSync(본것파일(f));
  const 연결 = async options => {
    const ws = await api.연결(options), get = ws.get.bind(ws);
    ws.get = async path => {
      const current = await get(path);
      api.외부판([], -100);
      return current;
    };
    return ws;
  };
  await assert.rejects(동기화({ 보관함: f, 실행: true, 연결, 시계: 날짜() }), /판단을 읽는 동안/);
  assert.deepEqual(api.판들, [첫.body, 첫.body]);
  assert.deepEqual(api.저장판().rows, []);
  assert.deepEqual(fs.readFileSync(본것파일(f)), local);
  assert.equal(api.세션.size, 0);
});

test('이력이 없는 PC도 서버 판을 보존하며 판 밖 「안 씀」을 읽어 첫 전송부터 추천에서 뺀다', async t => {
  const f = 보관함(t), api = await 가짜서버(t);
  const seed = await 동기화({ 보관함: f, 시계: 날짜(-1000) });
  api.외부판(seed.body.rows, -1000); api.사람판단('old-a', '안 씀'); api.외부판([], -500);
  const r = await 동기화({ 보관함: f, 실행: true, 연결: api.연결, 시계: 날짜() });
  assert.deepEqual(api.판들.map(p => p.rows.length), [0, 0]);
  assert.equal(api.판들[0].generatedAt, 날짜(-500)().toISOString());
  assert.equal(r.안씀제외, 1);
  assert.equal(api.저장판().rows.length, 0);
  assert.equal(api.세션.size, 0);
  const offline = await 동기화({ 보관함: f, 시계: 날짜(864e5), 연결: () => assert.fail() });
  assert.equal(offline.안씀제외, 1);
});

test('HTTP·응답 검증 실패에도 세션과 PC 잠금을 풀고, 겹친 실행은 로그인 전에 멈춘다', async t => {
  const f = 보관함(t), api = await 가짜서버(t);
  const run = 연결 => 동기화({ 보관함: f, 실행: true, 연결, 시계: 날짜() });
  let 시작, 재개;
  const 잡음 = new Promise(resolve => { 시작 = resolve; });
  const 기다림 = new Promise(resolve => { 재개 = resolve; });
  const 경로 = [];
  const 연결 = async () => ({ get: async () => { 시작(); await 기다림; return { section: 'contest', ready: false, rows: [] }; },
    post: async p => { 경로.push(p); if (p !== '/api/logout') throw Error('시험용 연결 끊김'); } });
  const 진행 = run(연결);
  await 잡음;
  try { await assert.rejects(run(() => assert.fail()), { code: 'LOCKED' }); } finally { 재개(); }
  await assert.rejects(진행, /연결 끊김/);
  assert.deepEqual(경로, ['/api/collected/contest/snapshot', '/api/logout']);
  assert.equal(fs.existsSync(본것파일(f)), false);
  for (const bad of [undefined, [{ id: 'old-a', status: '알수없음' }]]) {
    let 나옴 = false;
    await assert.rejects(run(async () => ({
      get: async () => ({ section: 'contest', ready: false, rows: [] }), post: async p => {
        if (p === '/api/logout') 나옴 = true;
        return { stored: true, changed: true, decisions: bad };
      },
    })), /판단/);
    assert.equal(나옴, true);
    assert.equal(fs.existsSync(본것파일(f)), false);
  }
  assert.equal((await run(api.연결)).body.rows.length, 1);
});

test('손상된 본것이나 지도는 빈 판으로 대체하지 않고 읽기 단계에서 멈춘다', async t => {
  const f = 보관함(t);
  const run = () => 동기화({ 보관함: f, 실행: true, 시계: 날짜(), 연결: () => assert.fail('연결 전에 거절') });
  fs.mkdirSync(path.join(f, 이력폴더));
  파일(path.join(f, 이력폴더), '본것.json', { version: 1, items: [{}], decisions: [] });
  await assert.rejects(run(), /이력 항목/);
  fs.unlinkSync(본것파일(f));
  파일(f, '통합목록.json', { broken: true });
  await assert.rejects(run(), /items/);
  assert.equal(fs.existsSync(본것파일(f)), false);
});

function 카드(id, extra = {}) {
  return { id, 전체이름: '공모 ' + id, 주소: 주소 + encodeURIComponent(id), 자격: '됨', ...extra };
}
const 판 = (열린, history = new Map(), decisions = new Map(), day = 오늘) =>
  공모전판({ 열린, 날짜: new Map(), 오늘: day }, history, decisions, 'D:/folder', 지금.toISOString());

test('200줄 경계, URL·문자 길이, surrogate, 긴 출처 id 충돌, 사실·판단 칸의 실제 서버 정규화', () => {
  const 열린 = Array.from({ length: 한도.rows + 1 }, (_, i) => 카드('n' + i));
  for (const n of [0, 199, 200, 201]) {
    const r = 판(열린.slice(0, n));
    assert.equal(r.body.rows.length, Math.min(n, 200));
    assert.equal(r.한도제외, Math.max(0, n - 200));
  }
  const raw = 'x'.repeat(200), 큰URL = 주소 + 'a'.repeat(1000 - 주소.length);
  const r = 판([카드(raw + '0', { 주소: 큰URL, 전체이름: '나'.repeat(199) + '😀', 자격근거: '가\n나'.repeat(150), 찾은곳: ['긴'.repeat(30), 'b', 'c', 'd', 'e'] }),
    카드(raw + '1', { 주소 }), 카드('url-long', { 주소: 큰URL + 'b' }), 카드('ftp', { 주소: 'ftp://bad.test' })]);
  assert.equal(r.주소제외, 2);
  const [a, b] = r.body.rows;
  assert.notEqual(a.id, b.id);
  assert.equal(a.title, '나'.repeat(199));
  assert.equal(a.url.length, 1000);
  assert.deepEqual(collectedRow(a), a);
  assert.ok(a.facts.every(v => v.value.length <= 300));
  assert.deepEqual(a.reviewers, ['긴'.repeat(24), 'b', 'c', 'd']);
});

test('행과 바이트 한도를 함께 넘겨도 모든 후보의 유효성, 본것과 제외 사유를 확인한다', () => {
  const 긴값 = '가'.repeat(한도.value);
  const 열린 = Array.from({ length: 한도.rows + 5 }, (_, i) => 카드('n' + i, {
    값: 긴값, 마감글: 긴값, 자격: 긴값, 자격근거: 긴값, AI허용: 긴값, 제출물: [긴값],
  }));
  const 마지막 = 열린.at(-1);
  const 판단 = new Map([['n1', '안 씀']]);
  열린[2].주소 = '';
  const r = 판(열린, new Map(), 판단);
  assert.ok(r.body.rows.length > 0 && r.body.rows.length < 한도.rows);
  const 후보 = 열린.filter(o => o.주소 && !판단.has(o.id));
  assert.deepEqual(r.body.rows.map(row => row.id), 후보.slice(0, r.body.rows.length).map(o => o.id));
  assert.equal(r.한도제외, 후보.length - r.body.rows.length);
  assert.equal(r.주소제외, 1);
  assert.equal(r.안씀제외, 1);
  assert.deepEqual(r.본것.get(마지막.id), { id: 마지막.id, firstSeenAt: 오늘 });
  마지막.전체이름 = '';
  assert.throws(() => 판(열린, new Map(), 판단), { code: 'SYNK_COLLECTED_INVALID' });
});

test('UTF-8 요청 전체 1,000,000바이트를 정확히 채우며 한 바이트 더 긴 줄은 다음 판으로 넘긴다', () => {
  const base = 판([카드('a')]).body.rows[0], iso = 지금.toISOString();
  const rows = Array.from({ length: 199 }, (_, i) => ({
    ...base, id: 'n' + i, facts: Array.from({ length: 16 }, () => ({ label: '값', value: '' })),
  }));
  let 남음 = 한도.bytes - Buffer.byteLength(JSON.stringify({ version: 1, generatedAt: iso, rows }));
  for (const row of rows) for (const fact of row.facts) {
    const 채움 = Math.min(300, 남음);
    fact.value = 'a'.repeat(채움);
    남음 -= 채움;
  }
  assert.equal(남음, 0);
  assert.deepEqual(collectedRow(rows[0]), rows[0]);
  const 맞음 = 판묶기([...rows, base], iso);
  assert.equal(맞음.body.rows.length, 199);
  assert.equal(맞음.bytes, 한도.bytes);
  assert.equal(맞음.bytes, Buffer.byteLength(JSON.stringify(맞음.body)));
  rows.at(-1).facts.at(-1).value += 'a';
  const 초과 = 판묶기(rows, iso);
  assert.equal(초과.body.rows.length, 198);
  assert.equal(초과.한도제외, 1);
});

test('합친 카드의 대표 출처가 바뀌어도 처음 본 날과 사람의 선택이 이어진다', () => {
  const 첫 = 판([카드('old', { 같은공고: ['alias'] })]);
  const 판단 = new Map([['old', '써 봄']]);
  const 둘 = 판([카드('new', { 같은공고: ['alias'] })], 첫.본것, 판단, '2026-12-03');
  assert.equal(둘.body.rows[0].id, 'old');
  assert.equal(둘.body.rows[0].firstSeenAt, 오늘);
  assert.ok(둘.body.rows[0].facts.some(f => f.label === '지난 상태' && f.value === '써 봄'));
  assert.equal(판([카드('new')], 둘.본것, new Map([['old', '안 씀']])).body.rows.length, 0);
});

test('실제 지도에서 한 카드가 둘로 나뉘면 판단은 원 대표 출처에 남고 첫 발견일은 양쪽에 남는다', async t => {
  const 원본 = [공고('a', '별의 축제'), 공고('b', '나무 축제', { latest_review: { url: 주소 + 'a' } })];
  const f = 보관함(t, 원본), api = await 가짜서버(t);
  const run = (실행, ms) => 동기화({ 보관함: f, 실행, 연결: api.연결, 시계: 날짜(ms) });
  const 합침 = await run(true, 0);
  assert.deepEqual(합침.body.rows.map(r => r.id), ['a']);
  api.사람판단('a', '안 씀');
  파일(f, '통합목록.json', { items: [공고('b', '나무 축제'), 원본[0]] });
  const 미리 = await run(false, 86400000);
  assert.deepEqual(미리.body.rows.map(r => r.id).sort(), ['a', 'b']);
  const 분리 = await run(true, 86400000);
  assert.deepEqual(분리.body.rows.map(r => r.id), ['b']);
  assert.equal(분리.body.rows[0].firstSeenAt, 오늘);
  const 기록 = JSON.parse(fs.readFileSync(본것파일(f)));
  assert.deepEqual(기록.items.map(v => [v.alias, v.id, v.firstSeenAt]).sort(), [['a', 'a', 오늘], ['b', 'b', 오늘]]);
  assert.deepEqual(기록.decisions, [{ id: 'a', status: '안 씀' }]);
});

test('업로드와 로그아웃이 함께 실패하면 업로드 오류를 유지하고, 저장 뒤 로그아웃 실패는 결과에 표시한다', async t => {
  const f = 보관함(t);
  const 업로드오류 = Object.assign(Error('시험용 저장 오류'), { code: 'POST_FAILED' });
  const 경로 = [];
  const run = 성공 => 동기화({ 보관함: f, 실행: true, 시계: 날짜(), 연결: async () => ({
    get: async () => ({ section: 'contest', ready: false, rows: [] }),
    post: async p => {
      경로.push(p);
      if (p === '/api/logout') throw Error('시험용 로그아웃 오류');
      if (!성공) throw 업로드오류;
      return { stored: true, changed: true, decisions: [] };
    },
  }) });
  await assert.rejects(run(false), e => e === 업로드오류 && e.로그아웃확인 === false);
  assert.equal(fs.existsSync(본것파일(f)), false);
  const r = await run(true);
  assert.equal(r.changed, true);
  assert.equal(r.로그아웃확인, false);
  assert.equal(JSON.parse(fs.readFileSync(본것파일(f))).items[0].id, 'old-a');
  assert.deepEqual(경로, ['/api/collected/contest/snapshot', '/api/logout', '/api/logout',
    '/api/collected/contest/snapshot', '/api/logout', '/api/logout']);
});

test('로그아웃 응답만 유실되면 같은 회차에서 다시 종료하고 닫힌 세션을 확인한다', async t => {
  const f = 보관함(t);
  let 시도 = 0;
  const 결과 = await 동기화({ 보관함: f, 실행: true, 시계: 날짜(), 연결: async () => ({
    get: async () => ({ section: 'contest', ready: false, rows: [] }),
    post: async p => {
      if (p !== '/api/logout') return { stored: true, changed: true, decisions: [] };
      if (++시도 === 1) throw new TypeError('네트워크 끊김');
      throw Object.assign(new Error('세션이 이미 끝났습니다.'), { status: 401 });
    },
  }) });
  assert.equal(시도, 2);
  assert.equal(결과.changed, true);
  assert.notEqual(결과.로그아웃확인, false);
});

test('기존 판의 시각 형식이 맞지 않으면 스냅숏을 보내기 전에 종료한다', async t => {
  const f = 보관함(t), 경로 = [];
  await assert.rejects(동기화({ 보관함: f, 실행: true, 시계: 날짜(), 연결: async () => ({
    get: async () => ({ section: 'contest', ready: true, generatedAt: '어제', rows: [] }),
    post: async p => { 경로.push(p); return {}; },
  }) }), /서버 판의 시각/);
  assert.deepEqual(경로, ['/api/logout']);
});

test('재전송 중 「안 씀」이 연달아 생기면 매번 제외하고 사이에 해제된 판단은 다음 회차에 복구한다', async t => {
  const f = 보관함(t, [공고('a', '가'), 공고('b', '나'), 공고('c', '다')]), api = await 가짜서버(t);
  await 동기화({ 보관함: f, 실행: true, 연결: api.연결, 시계: 날짜(-10) });
  const 후보판 = [];
  const 연결 = async options => {
    const ws = await api.연결(options), post = ws.post.bind(ws);
    ws.post = async (p, body) => {
      if (p.endsWith('/snapshot') && body.generatedAt >= 지금.toISOString()) {
        후보판.push(body);
        if (후보판.length === 1) api.사람판단('a', '안 씀');
        if (후보판.length === 2) { api.사람판단('a', ''); api.사람판단('b', '안 씀'); }
        if (후보판.length === 3) api.사람판단('c', '안 씀');
      }
      return post(p, body);
    };
    return ws;
  };
  await 동기화({ 보관함: f, 실행: true, 연결, 시계: 날짜() });
  assert.deepEqual(후보판.map(p => p.rows.map(r => r.id)), [['a', 'b', 'c'], ['b', 'c'], ['c'], []]);
  assert.deepEqual(후보판.map(p => p.generatedAt), [0, 1, 2, 3].map(ms => 날짜(ms)().toISOString()));
  assert.equal(api.저장판().rows.length, 0);
  const 다음 = await 동기화({ 보관함: f, 실행: true, 연결: api.연결, 시계: 날짜(20) });
  assert.deepEqual(다음.body.rows.map(r => r.id), ['a']);
});

test('KST 자정을 1ms 넘긴 재전송도 지도의 수집일과 처음 본 날을 유지하고 최신 판단을 기록한다', async t => {
  const f = 보관함(t, [공고('a', '가'), 공고('b', '나')]), api = await 가짜서버(t);
  const 자정전 = '2026-12-02T14:59:59.999Z', 자정 = '2026-12-02T15:00:00.000Z';
  await 동기화({ 보관함: f, 실행: true, 연결: api.연결, 시계: () => new Date('2026-12-01T12:00:00.000Z') });
  api.사람판단('b', '써 봄');
  파일(f, '통합목록.json', { items: [공고('a', '가'), 공고('b', '나'), 공고('c', '다')] });
  const 보낸판 = [];
  const 연결 = async options => {
    const ws = await api.연결(options), post = ws.post.bind(ws);
    ws.post = async (url, body) => {
      if (!url.endsWith('/snapshot') || body.generatedAt < 자정전) return post(url, body);
      보낸판.push(body);
      if (body.generatedAt === 자정전) api.사람판단('a', '보류');
      const 답 = await post(url, body);
      if (body.generatedAt === 자정) 답.decisions.reverse();
      return 답;
    };
    return ws;
  };
  const 결과 = await 동기화({ 보관함: f, 실행: true, 연결, 시계: () => new Date(자정전) });
  assert.deepEqual(보낸판.map(p => p.generatedAt), [자정전, 자정]);
  for (const p of 보낸판) {
    assert.deepEqual(p.rows.map(x => [x.id, x.collectedAt, x.firstSeenAt]), [
      ['a', '2026-12-02', '2026-12-01'], ['b', '2026-12-02', '2026-12-01'], ['c', '2026-12-02', '2026-12-02'],
    ]);
  }
  assert.equal(api.저장판().contentHash, 결과.contentHash);
  const 기록 = JSON.parse(fs.readFileSync(본것파일(f)));
  assert.deepEqual(new Map(기록.decisions.map(x => [x.id, x.status])), new Map([['a', '보류'], ['b', '써 봄']]));
  assert.equal(기록.items.find(x => x.alias === 'c').firstSeenAt, '2026-12-02');
  assert.equal(api.세션.size, 0);
});

test('제외를 반영하는 사이 최신 판이 바뀌면 다른 PC가 저장한 판을 보존한다', async t => {
  const f = 보관함(t, [공고('a', '가'), 공고('b', '나')]), api = await 가짜서버(t);
  const 첫 = await 동기화({ 보관함: f, 실행: true, 연결: api.연결, 시계: 날짜(-10) });
  const 연결 = async options => {
    const ws = await api.연결(options), post = ws.post.bind(ws);
    ws.post = async (p, body) => {
      if (p.endsWith('/snapshot') && body.generatedAt === 지금.toISOString()) api.사람판단('a', '안 씀');
      if (p.endsWith('/snapshot') && body.generatedAt === 날짜(1)().toISOString()) api.외부판([], 1);
      return post(p, body);
    };
    return ws;
  };
  await assert.rejects(동기화({ 보관함: f, 실행: true, 연결, 시계: 날짜() }), /더 최근/);
  assert.equal(첫.body.rows.length, 2);
  assert.equal(api.저장판().generatedAt, 날짜(1)().toISOString());
  assert.deepEqual(api.저장판().rows, []);
  assert.equal(api.세션.size, 0);
});

test('제외 없이 사람의 선택이 계속 바뀌는 동안에는 두 번만 보내고 최신 판단을 남긴다', async t => {
  const f = 보관함(t), api = await 가짜서버(t);
  await 동기화({ 보관함: f, 실행: true, 연결: api.연결, 시계: 날짜(-10) });
  let 회 = 0;
  const 연결 = async options => {
    const ws = await api.연결(options), post = ws.post.bind(ws);
    ws.post = async (p, body) => {
      if (p.endsWith('/snapshot') && body.generatedAt >= 지금.toISOString()) {
        assert.ok(++회 <= 2);
        api.사람판단('old-a', 회 === 1 ? '보류' : '써 봄');
      }
      return post(p, body);
    };
    return ws;
  };
  await assert.rejects(동기화({ 보관함: f, 실행: true, 연결, 시계: 날짜() }), /상태가 계속 바뀌/);
  assert.equal(회, 2);
  assert.deepEqual(JSON.parse(fs.readFileSync(본것파일(f))).decisions, [{ id: 'old-a', status: '써 봄' }]);
  assert.equal(api.세션.size, 0);
});
