'use strict';
/* 솔리오 디자인부 공동 템플릿 카탈로그(설계_솔리오_디자인부_공동템플릿_20261208.md 7.2절 · 12.1절 3항):
   회원별 격리 캐시, 지정 철회 4짝, 실행 직전 서버 확인(verifyServerTemplateAccess), 전부 아니면 무 검증, 순방향 호환, 304, 뒤 읽기 알림, 내장 설계도 6종 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const C = require('../src/solio-design-catalog.cjs');

const A = 'member-aaaa-1111', B = 'member-bbbb-2222';
const KEY = 'sk-ant-' + 'a1B2'.repeat(6);
const roots = [];
const temp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'solio-dtpl-')); roots.push(d); return d; };
test.after(() => { for (const r of roots) fs.rmSync(r, {recursive: true, force: true}); });

/* 서버 DTO 한 건(5.3절). patch로 한 칸씩 망가뜨린다 */
const T = (id, patch = {}) => ({id, title: id + ' 템플릿', summary: '큰 제목과 넉넉한 여백으로 대표 작업을 보여 주는 구성', siteTypes: ['brand', 'portfolio'], targets: ['homepage'], moodTags: ['에디토리얼'], pinned: false, pinOrder: null,
  blueprint: {layoutArchetype: 'editorial-showcase', sectionFlow: ['첫 화면', '대표 작업', '문의'], visualSystem: {surfaceTone: 'light', density: 'airy', radiusStyle: 'soft', paletteHint: {surface: '#ffffff', ink: '#111111', accent: '#E0482B'}},
    typography: {heroScale: '아주 큰 제목', bodyReadability: '본문 16px', hierarchyNote: ''}, designRules: {adopt: ['여백을 넉넉히'], avoid: ['작은 글자']}},
  provenance: {origin: 'Awwwards', collectedAt: '2026-12-05'}, publishedAt: '2026-12-08T05:10:00.000Z', ...patch});
const BODY = (templates, patch = {}) => ({version: 1, accessMode: 'open', catalogRevision: 12, updatedAt: '2026-12-08T05:10:00.000Z', templates, ...patch});
const ETAG_O = '"dtpl-v1-o-12-0123456789abcdef"', ETAG_E = '"dtpl-v1-e-13-fedcba9876543210"';

/* 실제 fetch 답처럼 바이트 조각을 하나씩 내주는 ReadableStream. 읽은 조각 수(pulled)와 취소(cancelled)를 남긴다 */
function streamOf(bytes, o, chunk) {
  let i = 0;
  o.total = Math.ceil(bytes.length / chunk); o.pulled = 0; o.cancelled = false;
  return new ReadableStream({
    pull(ctrl) { if (i >= bytes.length) { ctrl.close(); return; } o.pulled++; ctrl.enqueue(new Uint8Array(bytes.subarray(i, i + chunk))); i += chunk; },
    cancel() { o.cancelled = true; },
  }, {highWaterMark: 0});
}
/* 가짜 서버. reply(req)가 {status, body | raw, etag, chunk, length} 또는 던짐을 돌려준다. 받은 요청을 모두 남긴다.
   몸통은 getReader()로 읽는 진짜 ReadableStream이고(chunk 바이트씩), 304는 몸통이 없다. make()는 같은 userData로 새 인스턴스(앱 재시작)를 만든다 */
function rig({reply, ttlMs, cooldownMs = 30_000, chunk = 4096} = {}) {
  const o = {userData: temp(), who: {id: A, generation: 1}, t: Date.UTC(2026, 11, 8), reqs: [], updated: [], revoked: [], reply: reply || (() => ({status: 200, body: BODY([T('tpl_server_a1')]), etag: ETAG_O}))};
  o.make = () => C.createDesignCatalog({userData: o.userData, current: () => o.who, getAccessToken: async () => 'token-' + (o.who?.id || 'none'), now: () => o.t, ttlMs, cooldownMs,
    onUpdated: m => o.updated.push(m), onAuthRevoked: async (m, code, info) => { o.revoked.push([m, code]); o.revokedInfo = info; },
    fetcher: async (url, init) => {
      o.reqs.push({url, init, who: o.who && {...o.who}});
      const r = await o.reply({url, init, n: o.reqs.length});
      const text = r.raw !== undefined ? r.raw : r.body === undefined ? '' : JSON.stringify(r.body);
      const bytes = Buffer.from(text, 'utf8');
      const headers = {get: n => { const k = n.toLowerCase(); return k === 'etag' ? r.etag ?? null : k === 'content-length' && r.length !== undefined ? String(r.length) : null; }};
      return {status: r.status, headers, body: r.status === 304 ? null : streamOf(bytes, o, r.chunk || chunk)};
    }});
  o.cat = o.make();
  o.restart = () => { o.cat = o.make(); return o.cat; };
  o.file = member => path.join(o.userData, 'Solio', 'Office', member, C.CACHE_FILE);
  o.marker = member => path.join(o.userData, 'Solio', 'Office', member, C.REVOKED_FILE);
  o.ids = (member = A) => o.cat.view(member).templates.map(t => t.id);
  o.inm = i => o.reqs[i].init.headers['If-None-Match'];
  return o;
}
const settle = () => new Promise(r => setImmediate(r));
/* 뒤에서 도는 읽기와 저장이 끝날 때까지 기다린다 */
async function until(ok, n = 200) { for (let i = 0; i < n && !ok(); i++) await new Promise(r => setTimeout(r, 2)); }

test('내장 설계도 6종: 네 가지 성격을 두 종 이상씩 덮고, 옛 꾸러미 9곳은 겹침 없이 셋으로 모인다', () => {
  assert.deepEqual(C.BUILTIN_IDS, ['tpl_builtin_dark_tech', 'tpl_builtin_editorial_saas', 'tpl_builtin_modern_studio', 'tpl_builtin_local_service', 'tpl_builtin_minimal_portfolio', 'tpl_builtin_content_showcase']);
  assert.deepEqual(C.BUILTIN_DESIGN_TEMPLATES.map(t => t.siteTypes), [['product', 'brand'], ['service', 'product'], ['brand', 'portfolio'], ['service', 'brand'], ['portfolio', 'brand'], ['portfolio', 'service']]);
  for (const type of C.SITE_TYPES) assert.ok(C.builtinsFor(type).length >= 2, type);
  for (const t of C.BUILTIN_DESIGN_TEMPLATES) { assert.deepEqual(C.cleanTemplate(JSON.parse(JSON.stringify(t))), t, t.id); assert.ok(Object.isFrozen(t.blueprint.sectionFlow)); assert.doesNotMatch(JSON.stringify(t), /[·—]/); }
  assert.deepEqual(Object.keys(C.LEGACY_PRESET_TO_BUILTIN), ['linear', 'resend', 'vercel', 'stripe', 'notion', 'figma', 'framer', 'raycast', 'zed']);
  assert.deepEqual([...new Set(Object.values(C.LEGACY_PRESET_TO_BUILTIN))], ['tpl_builtin_dark_tech', 'tpl_builtin_editorial_saas', 'tpl_builtin_modern_studio']);
  assert.deepEqual([C.isServerTemplateId('tpl_server_a1'), C.isServerTemplateId('tpl_builtin_dark_tech'), C.isServerTemplateId('linear')], [true, false, false]);
});

test('읽기: 지금 로그인의 토큰으로 쿠키 없이 묻고, 이동을 따르지 않으며, 회원 폴더에 0600 캐시를 원자적으로 남긴다', async () => {
  const o = rig();
  assert.deepEqual(o.cat.view(A), {state: 'fallback', templates: [], accessMode: null, catalogRevision: null});
  assert.deepEqual(await o.cat.refresh(A), {ok: true, catalogState: 'live'});
  const {url, init} = o.reqs[0];
  assert.equal(url, 'https://workspace.synk.im/api/native/solio/design-templates');
  assert.deepEqual([init.method, init.redirect, init.credentials, init.headers.Authorization, init.headers['If-None-Match']], ['GET', 'error', 'omit', 'Bearer token-' + A, undefined]);
  assert.match(init.headers.Authorization, /^Bearer token-member-aaaa-1111$/);
  assert.deepEqual([o.cat.view(A).state, o.ids(), o.cat.view(A).accessMode, o.cat.view(A).catalogRevision], ['live', ['tpl_server_a1'], 'open', 12]);
  const saved = JSON.parse(fs.readFileSync(o.file(A), 'utf8'));
  assert.deepEqual([saved.v, saved.etag, saved.accessMode, saved.templates.map(t => t.id)], [1, ETAG_O, 'open', ['tpl_server_a1']]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(o.file(A)).mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(path.dirname(o.file(A))), [C.CACHE_FILE], '임시 파일이 남지 않는다');
  // 30초 안의 손 새로 읽기는 쉰다
  assert.deepEqual(await o.cat.refresh(A), {ok: true, catalogState: 'live', cooldown: true});
  assert.equal(o.reqs.length, 1);
});

test('회원별 격리: 회원 A가 받은 목록은 로그아웃 · 회원 B 전환 뒤 보이지 않고, A가 다시 들어오면 A의 캐시만 읽는다', async () => {
  const o = rig();
  await o.cat.refresh(A);
  o.who = {id: B, generation: 2};
  o.reply = () => { throw new Error('offline'); };
  for (const m of [A, B]) assert.deepEqual([o.cat.view(m).state, o.cat.view(m).templates], ['fallback', []], m);
  assert.equal((await o.cat.refresh(B)).catalogState, 'fallback');
  assert.equal(fs.existsSync(o.file(B)), false, 'B에게 A의 캐시를 옮기지 않는다');
  assert.deepEqual(await o.cat.verifyServerTemplateAccess(A), {ok: false, code: 'LOGIN'}, '다른 회원의 확인은 언제나 실패다');
  o.who = null;
  assert.deepEqual([o.cat.view(A).state, o.cat.view(A).templates], ['fallback', []]);
  o.who = {id: A, generation: 3};
  assert.deepEqual([o.cat.view(A).state, o.ids()], ['cached', ['tpl_server_a1']]);
  // 기다리는 사이 계정이 바뀐 답은 누구에게도 남기지 않는다
  const p = rig();
  p.reply = () => { p.who = {id: B, generation: 9}; return {status: 200, body: BODY([T('tpl_server_zz')]), etag: ETAG_O}; };
  await p.cat.refresh(A);
  assert.deepEqual([fs.existsSync(p.file(A)), fs.existsSync(p.file(B)), p.cat.view(B).templates], [false, false, []]);
});

test('지정 철회 4짝: 401 AUTH_REQUIRED · 403 CLIENT_FORBIDDEN · 403 ACCOUNT_UNAVAILABLE · 403 ENTITLEMENT_REQUIRED는 캐시를 지우고 내장으로 내리며 onAuthRevoked를 부른다', async () => {
  for (const [status, code, kind] of [[401, 'AUTH_REQUIRED', 'LOGIN'], [403, 'CLIENT_FORBIDDEN', 'LOGIN'], [403, 'ACCOUNT_UNAVAILABLE', 'LOGIN'], [403, 'ENTITLEMENT_REQUIRED', 'ENTITLEMENT_REQUIRED']]) {
    const o = rig();
    await o.cat.refresh(A);
    assert.ok(fs.existsSync(o.file(A)));
    o.reply = () => ({status, body: {error: {code}}});
    o.t += 60_000;
    await o.cat.refresh(A);
    assert.deepEqual([o.cat.view(A).state, o.ids(), fs.existsSync(o.file(A)), o.revoked, o.cat.revokedOf(A)], ['fallback', [], false, [[A, kind]], kind], code);
  }
});

test('철회 해제: LOGIN은 다시 로그인하면 풀리고, ENTITLEMENT_REQUIRED는 다시 로그인해도 남아 서버의 200 · 304에서만 풀린다', async () => {
  const o = rig();
  await o.cat.refresh(A);
  o.reply = () => ({status: 401, body: {error: {code: 'AUTH_REQUIRED'}}});
  o.t += 60_000; await o.cat.refresh(A);
  assert.equal(o.cat.revokedOf(A), 'LOGIN');
  o.who = {id: A, generation: 2}; o.cat.accountChanged();
  assert.equal(o.cat.revokedOf(A), null);
  const e = rig();
  await e.cat.refresh(A);
  e.reply = () => ({status: 403, body: {error: {code: 'ENTITLEMENT_REQUIRED'}}});
  e.t += 60_000; await e.cat.refresh(A);
  e.who = {id: A, generation: 2}; e.cat.accountChanged();
  assert.deepEqual([e.cat.revokedOf(A), e.cat.view(A).state], ['ENTITLEMENT_REQUIRED', 'fallback'], '다시 로그인으로 풀리지 않는다');
  assert.deepEqual(await e.cat.verifyServerTemplateAccess(A), {ok: false, code: 'ENTITLEMENT_REQUIRED'});
  e.reply = () => ({status: 200, body: BODY([T('tpl_server_a1')], {accessMode: 'entitlement'}), etag: ETAG_E});
  assert.deepEqual(await e.cat.verifyServerTemplateAccess(A), {ok: true});
  assert.deepEqual([e.cat.revokedOf(A), e.cat.view(A).state, e.cat.view(A).accessMode], [null, 'live', 'entitlement']);
});

test('프록시 403: 서버 code 짝이 없는 403 · 5xx · 끊김은 잠시 닿지 못함이라 캐시와 대기 업무를 지킨다', async () => {
  for (const reply of [() => ({status: 403, raw: '<html>Forbidden by proxy</html>'}), () => ({status: 403, body: {error: {code: 'SOMETHING_ELSE'}}}), () => ({status: 401, body: {}}), () => ({status: 502, raw: ''}), () => { throw new Error('ECONNRESET'); }]) {
    const o = rig();
    await o.cat.refresh(A);
    o.who = {id: A, generation: 2}; // 새 세션: 디스크 캐시만 있다
    o.reply = reply;
    assert.deepEqual(await o.cat.verifyServerTemplateAccess(A), {ok: false, code: 'CATALOG_OFFLINE'});
    assert.deepEqual([o.cat.view(A).state, o.ids(), fs.existsSync(o.file(A)), o.revoked, o.cat.revokedOf(A)], ['cached', ['tpl_server_a1'], true, [], null]);
  }
});

test('실행 직전 확인: open 응답은 같은 세션에 live여도 매번 If-None-Match로 다시 묻고, 서버가 유료 잠금을 켠 직후 403 ENTITLEMENT_REQUIRED로 바로 막는다', async () => {
  const o = rig();
  await o.cat.refresh(A);
  o.reply = ({init}) => (init.headers['If-None-Match'] === ETAG_O ? {status: 304} : {status: 500});
  for (let i = 0; i < 2; i++) assert.deepEqual(await o.cat.verifyServerTemplateAccess(A), {ok: true});
  assert.deepEqual([o.reqs.length, o.inm(1), o.inm(2)], [3, ETAG_O, ETAG_O], 'TTL 안이어도 open은 매번 묻는다');
  // 서버만 SYNK_SOLIO_CATALOG_REQUIRE_ENTITLEMENT=1을 켰다: 옛 open ETag는 304가 아니라 이용권 검사를 받는다
  o.reply = () => ({status: 403, body: {error: {code: 'ENTITLEMENT_REQUIRED'}}});
  assert.deepEqual(await o.cat.verifyServerTemplateAccess(A), {ok: false, code: 'ENTITLEMENT_REQUIRED'});
  assert.deepEqual([o.inm(3), o.revoked, fs.existsSync(o.file(A)), o.cat.view(A).state], [ETAG_O, [[A, 'ENTITLEMENT_REQUIRED']], false, 'fallback']);
  // 인증 만료는 LOGIN, 캐시도 확인도 없는 처음은 조건 없이 묻는다
  const l = rig({reply: () => ({status: 401, body: {error: {code: 'AUTH_REQUIRED'}}})});
  assert.deepEqual(await l.cat.verifyServerTemplateAccess(A), {ok: false, code: 'LOGIN'});
  assert.equal(l.inm(0), undefined);
});

test('실행 직전 확인: 이번 세션에 이용권을 확인한 entitlement live는 6시간 안에만 다시 묻지 않는다', async () => {
  const o = rig({reply: () => ({status: 200, body: BODY([T('tpl_server_a1')], {accessMode: 'entitlement'}), etag: ETAG_E})});
  await o.cat.refresh(A);
  assert.deepEqual(await o.cat.verifyServerTemplateAccess(A), {ok: true});
  assert.equal(o.reqs.length, 1);
  // 6시간(6 * 60 * 60 * 1000ms)에서 1ms 모자라면 묻지 않고, 6시간이 차면 다시 묻는다
  o.t += 6 * 60 * 60 * 1000 - 1;
  assert.deepEqual(await o.cat.verifyServerTemplateAccess(A), {ok: true});
  assert.equal(o.reqs.length, 1);
  o.t += 1;
  o.reply = () => ({status: 304});
  assert.deepEqual(await o.cat.verifyServerTemplateAccess(A), {ok: true});
  assert.deepEqual([o.reqs.length, o.inm(1)], [2, ETAG_E]);
  // 다시 로그인(새 세션)하면 디스크의 entitlement 캐시만으로는 통과하지 않는다
  o.who = {id: A, generation: 2};
  assert.equal(o.cat.view(A).state, 'cached');
  assert.deepEqual(await o.cat.verifyServerTemplateAccess(A), {ok: true});
  assert.equal(o.reqs.length, 3);
  // 앱 재시작(GJ4): 로그인 세대는 그대로여도 새 인스턴스는 디스크의 entitlement 캐시를 첫 확인에서 서버에 다시 묻는다
  const r = rig({reply: () => ({status: 200, body: BODY([T('tpl_server_a1')], {accessMode: 'entitlement'}), etag: ETAG_E})});
  await r.cat.refresh(A);
  assert.deepEqual(await r.cat.verifyServerTemplateAccess(A), {ok: true});
  assert.equal(r.reqs.length, 1);
  r.restart();
  assert.deepEqual([r.cat.view(A).state, r.cat.view(A).accessMode], ['cached', 'entitlement']);
  r.reply = () => ({status: 304});
  assert.deepEqual(await r.cat.verifyServerTemplateAccess(A), {ok: true});
  assert.deepEqual([r.reqs.length, r.inm(1), r.cat.view(A).state], [2, ETAG_E, 'live']);
  r.reply = () => ({status: 403, body: {error: {code: 'ENTITLEMENT_REQUIRED'}}});
  r.restart();
  assert.deepEqual(await r.cat.verifyServerTemplateAccess(A), {ok: false, code: 'ENTITLEMENT_REQUIRED'}, '재시작 직후 이용권이 끊겼으면 첫 확인에서 막는다');
});

test('304: 받아 둔 목록과 ETag를 그대로 두고 live로 올린다. 보낸 ETag가 없는 304는 믿지 않는다', async () => {
  const o = rig();
  await o.cat.refresh(A);
  o.who = {id: A, generation: 2};
  o.reply = () => ({status: 304});
  o.t += 60_000;
  assert.equal((await o.cat.refresh(A)).catalogState, 'live');
  assert.deepEqual([o.ids(), o.inm(1), JSON.parse(fs.readFileSync(o.file(A), 'utf8')).etag], [['tpl_server_a1'], ETAG_O, ETAG_O]);
  const n = rig({reply: () => ({status: 304})});
  assert.equal((await n.cat.refresh(A)).catalogState, 'fallback');
  // 실행 직전 확인도 같다(GJ5): 보낸 ETag 없는 304와 규격에 어긋난 200은 통과시키지 않는다
  const v = rig({reply: () => ({status: 304})});
  assert.deepEqual(await v.cat.verifyServerTemplateAccess(A), {ok: false, code: 'CATALOG_OFFLINE'});
  assert.deepEqual([v.reqs.length, v.inm(0), v.cat.view(A).state], [1, undefined, 'fallback']);
  const bad = rig({reply: () => ({status: 200, body: BODY([T('tpl_server_a2', {summary: ''})]), etag: ETAG_O})});
  assert.deepEqual(await bad.cat.verifyServerTemplateAccess(A), {ok: false, code: 'CATALOG_OFFLINE'});
  assert.equal(bad.cat.view(A).state, 'fallback');
  const kept = rig();
  await kept.cat.refresh(A);
  kept.who = {id: A, generation: 2};
  const before = fs.readFileSync(kept.file(A));
  kept.reply = () => ({status: 200, body: BODY([T('tpl_server_a2')], {version: 2}), etag: ETAG_E});
  assert.deepEqual(await kept.cat.verifyServerTemplateAccess(A), {ok: false, code: 'CATALOG_OFFLINE'});
  assert.deepEqual([kept.cat.view(A).state, kept.ids(), fs.readFileSync(kept.file(A)).equals(before)], ['cached', ['tpl_server_a1'], true]);
});

test('전부 아니면 무: 한 건이라도 어긋나면 답 전체를 버리고 앞의 캐시 · ETag · 상태를 지키며 live로 올리지 않는다', async () => {
  const big = 'ㄱ'.repeat(2400);
  const bad = [
    ['필수 칸 없음', [T('tpl_server_a2', {summary: undefined})]],
    // 글자 수 규격은 모두 지키고 한글로 가득 채워 바이트만 7KB를 넘긴다
    ['7KB 초과', [T('tpl_server_a2', {title: big.slice(0, 60), summary: big.slice(0, 140), moodTags: Array(6).fill(big.slice(0, 20)), provenance: {origin: big.slice(0, 60), collectedAt: '2026-12-05'},
      blueprint: {layoutArchetype: big.slice(0, 60), sectionFlow: Array(8).fill(big.slice(0, 60)), visualSystem: {surfaceTone: 'dark'}, typography: {heroScale: big.slice(0, 100), bodyReadability: big.slice(0, 100), hierarchyNote: big.slice(0, 100)},
        designRules: {adopt: Array(4).fill(big.slice(0, 140)), avoid: Array(4).fill(big.slice(0, 140))}}})]],
    ['제어 글자', [T('tpl_server_a2', {title: '줄\n바꿈'})]],
    ['짝 없는 서로게이트', [T('tpl_server_a2', {summary: '깨진 \ud800 글'})]],
    ['비밀값', [T('tpl_server_a2', {summary: '키 ' + KEY})]],
    ['모르는 색 열쇠', [T('tpl_server_a2', {blueprint: {...T('x').blueprint, visualSystem: {paletteHint: {brand: '#111111'}}}})]],
    ['색 꼴', [T('tpl_server_a2', {blueprint: {...T('x').blueprint, visualSystem: {paletteHint: {accent: 'red'}}}})]],
    ['출처 날짜', [T('tpl_server_a2', {provenance: {origin: 'Awwwards', collectedAt: '2026/12/05'}})]],
    ['섹션 셋 미만', [T('tpl_server_a2', {blueprint: {...T('x').blueprint, sectionFlow: ['하나', '둘']}})]],
    ['내장 이름 칸', [T('tpl_builtin_dark_tech')]],
    ['겹친 번호', [T('tpl_server_a2'), T('tpl_server_a2')]],
    ['성격 꼴', [T('tpl_server_a2', {siteTypes: ['shop']})]],
    ['정상 하나와 깨진 하나', [T('tpl_server_ok'), T('tpl_server_a2', {title: ''})]],
  ];
  const size = Buffer.byteLength(JSON.stringify(bad[1][1][0]), 'utf8');
  assert.ok(size > C.ITEM_BYTES && size < 12_000, String(size));
  assert.ok(C.cleanBlueprint(bad[1][1][0].blueprint), '크기 말고는 규격 안이다');
  assert.equal(C.cleanTemplate(bad[1][1][0]), null);
  for (const [why, templates, extra = {}] of [...bad, ['판 번호', [T('tpl_server_a2')], {version: 2}], ['접근 방식', [T('tpl_server_a2')], {accessMode: 'free'}], ['60건 초과', Array.from({length: 61}, (_, i) => T('tpl_server_m' + i))]]) {
    const o = rig();
    await o.cat.refresh(A);
    const before = fs.readFileSync(o.file(A));
    o.who = {id: A, generation: 2};
    o.reply = () => ({status: 200, body: BODY(templates, extra), etag: '"dtpl-v1-o-99-ffffffffffffffff"'});
    assert.equal((await o.cat.refresh(A)).catalogState, 'cached', why);
    assert.deepEqual([o.ids(), fs.readFileSync(o.file(A)).equals(before), o.revoked], [['tpl_server_a1'], true, []], why);
    // 다음 확인도 앞의 ETag로 묻는다
    o.reply = () => ({status: 304}); o.t += 60_000;
    await o.cat.verifyServerTemplateAccess(A);
    assert.equal(o.inm(2), ETAG_O, why);
  }
  // 처음(fallback)에서 깨진 답을 받아도 fallback에 머문다
  const f = rig({reply: () => ({status: 200, body: BODY([T('tpl_server_a2', {summary: ''})]), etag: ETAG_O})});
  assert.equal((await f.cat.refresh(A)).catalogState, 'fallback');
  assert.equal(fs.existsSync(f.file(A)), false);
});

test('308KB 수신 상한: 넘는 답은 끝까지 읽지 않고 버리며 캐시를 지킨다. 서버 300KB 게이트 안의 답은 받는다', async () => {
  assert.equal(C.MAX_BYTES, 315_392, '308KB = 300KB 서버 게이트 + 8KB 여유');
  const o = rig();
  await o.cat.refresh(A);
  o.who = {id: A, generation: 2};
  o.reply = () => ({status: 200, raw: JSON.stringify(BODY([T('tpl_server_a2')], {pad: 'x'.repeat(C.MAX_BYTES * 2)})), etag: ETAG_O});
  assert.equal((await o.cat.refresh(A)).catalogState, 'cached');
  assert.deepEqual(o.ids(), ['tpl_server_a1']);
  assert.equal(o.cancelled, true, '넘는 순간 흐름을 취소한다');
  assert.ok(o.pulled < o.total, `끝까지 읽지 않는다 (${o.pulled}/${o.total})`);
  // 서버가 미리 알린 길이가 넘으면 몸통을 읽지도 않는다
  o.reply = () => ({status: 200, raw: JSON.stringify(BODY([T('tpl_server_a2')], {pad: 'x'.repeat(C.MAX_BYTES)})), etag: ETAG_O, length: C.MAX_BYTES + 100});
  o.t += 60_000;
  assert.equal((await o.cat.refresh(A)).catalogState, 'cached');
  assert.deepEqual([o.pulled, o.cancelled], [0, true]);
  // 경계: 딱 308KB는 받고 1바이트 넘으면 버린다
  const sized = n => { const head = JSON.stringify(BODY([T('tpl_server_a2')], {pad: ''})); return JSON.stringify(BODY([T('tpl_server_a2')], {pad: 'x'.repeat(n - Buffer.byteLength(head))})); };
  for (const [n, want] of [[C.MAX_BYTES, 'live'], [C.MAX_BYTES + 1, 'fallback']]) {
    const b = rig({reply: () => ({status: 200, raw: sized(n), etag: ETAG_O})});
    assert.equal(Buffer.byteLength(sized(n)), n);
    assert.equal((await b.cat.refresh(A)).catalogState, want, String(n));
  }
  // 300KB 게이트와 308KB 사이(약 302KB)의 한글 답: 3바이트 글자가 조각 경계에 갈려도 제대로 풀어 받는다
  const kor = BODY([T('tpl_server_a2', {title: '여백 중심 한글 템플릿'})], {pad: '가'.repeat(Math.floor((302 * 1024 - 2000) / 3))});
  const korRaw = JSON.stringify(kor), korBytes = Buffer.byteLength(korRaw);
  assert.ok(korBytes > 300 * 1024 && korBytes < C.MAX_BYTES, String(korBytes));
  const k = rig({reply: () => ({status: 200, raw: korRaw, etag: ETAG_O, chunk: 1021})});
  assert.equal((await k.cat.refresh(A)).catalogState, 'live');
  assert.deepEqual([k.cat.view(A).templates[0].title, k.pulled, k.cancelled], ['여백 중심 한글 템플릿', k.total, false]);
  // 아주 잘게(7바이트) 갈라도 같다
  const small = JSON.stringify(BODY([T('tpl_server_a3', {title: '가나다라마바사 템플릿', summary: '한글과 😀 이모지가 조각 사이에 갈리는 답'})]));
  const m = rig({reply: () => ({status: 200, raw: small, etag: ETAG_O, chunk: 7})});
  assert.equal((await m.cat.refresh(A)).catalogState, 'live');
  assert.deepEqual([m.cat.view(A).templates[0].title, m.cat.view(A).templates[0].summary], ['가나다라마바사 템플릿', '한글과 😀 이모지가 조각 사이에 갈리는 답']);
  // 5KB 안팎 60건(서버 상한)은 받는다
  const many = Array.from({length: 60}, (_, i) => T('tpl_server_n' + String(i).padStart(2, '0'), {summary: '가'.repeat(140), moodTags: Array(6).fill('나'.repeat(20)), blueprint: {...T('x').blueprint, sectionFlow: Array(8).fill('다'.repeat(60))}}));
  const raw = JSON.stringify(BODY(many));
  assert.ok(raw.length < C.MAX_BYTES && Buffer.byteLength(raw) <= 307_200 + 8_192, String(Buffer.byteLength(raw)));
  assert.ok(Buffer.byteLength(raw) <= C.MAX_BYTES, String(Buffer.byteLength(raw)));
  const p = rig({reply: () => ({status: 200, raw, etag: ETAG_O})});
  assert.equal((await p.cat.refresh(A)).catalogState, 'live');
  assert.equal(p.ids().length, 60);
});

test('정상 빈 배열은 live이고, 모르는 최상위 칸과 targets의 새 값은 받아 두되 homepage가 든 항목만 쓴다', async () => {
  const e = rig({reply: () => ({status: 200, body: BODY([]), etag: ETAG_O})});
  assert.equal((await e.cat.refresh(A)).catalogState, 'live');
  assert.deepEqual(e.ids(), []);
  const o = rig({reply: () => ({status: 200, body: BODY([T('tpl_server_both', {targets: ['homepage', 'branding'], futureField: {x: 1}}), T('tpl_server_brand', {targets: ['branding']}), T('tpl_server_pin', {pinned: true, pinOrder: 1})], {nextCursor: 'later', notices: []}), etag: ETAG_O})});
  assert.equal((await o.cat.refresh(A)).catalogState, 'live');
  assert.deepEqual(o.ids(), ['tpl_server_pin', 'tpl_server_both'], '상단 고정이 먼저다');
  const t = o.cat.view(A).templates[1];
  assert.deepEqual([t.targets, Object.hasOwn(t, 'futureField')], [['homepage', 'branding'], false]);
});

test('뒤 읽기: 방을 열 때 한 번 읽고, 끝나 상태나 판이 바뀌면 onUpdated로 알린다. 30초 안은 쉬고, 바뀐 것이 없으면 알리지 않는다', async () => {
  const o = rig();
  o.who = {id: A, generation: 1};
  assert.equal(o.cat.background(A), true);
  await until(() => o.updated.length);
  assert.deepEqual([o.updated, o.cat.view(A).state], [[A], 'live']);
  assert.equal(o.cat.background(A), false, 'live이고 6시간 안이면 읽지 않는다');
  o.t += C.TTL_MS;
  o.reply = () => ({status: 304});
  assert.equal(o.cat.background(A), true);
  await until(() => o.reqs.length === 2); for (let i = 0; i < 20; i++) await settle();
  assert.deepEqual([o.reqs.length, o.updated], [2, [A]], '바뀐 것이 없으면 알리지 않는다');
  // 캐시에 없는 고른 서버 번호가 있으면(cached) 30초 쉼 뒤 한 번 더 읽는다
  const c = rig();
  await c.cat.refresh(A);
  c.who = {id: A, generation: 2};
  c.reply = () => { throw new Error('offline'); };
  assert.equal(c.cat.background(A, {missingIds: ['tpl_server_new']}), true);
  await settle();
  assert.equal(c.cat.background(A, {missingIds: ['tpl_server_new']}), false);
  c.t += 30_000;
  assert.equal(c.cat.background(A, {missingIds: ['tpl_server_new']}), true);
  assert.deepEqual(c.cat.forMember(A).view().state, 'cached');
  // onUpdated ①(J3): live에서 6시간이 지나 새 catalogRevision의 200을 받으면 알린다
  const r = rig();
  assert.equal(r.cat.background(A), true);
  await until(() => r.updated.length === 1);
  r.t += 6 * 60 * 60 * 1000;
  r.reply = () => ({status: 200, body: BODY([T('tpl_server_a1')], {catalogRevision: 13}), etag: ETAG_E});
  assert.equal(r.cat.background(A), true);
  await until(() => r.updated.length === 2);
  assert.deepEqual([r.updated, r.cat.view(A).catalogRevision, r.cat.view(A).state], [[A, A], 13, 'live']);
  // onUpdated ②: cached에서 304로 판은 그대로이고 상태만 live로 바뀌어도 알린다
  const u = rig();
  await u.cat.refresh(A);
  u.who = {id: A, generation: 2};
  u.t += 6 * 60 * 60 * 1000;
  u.reply = () => ({status: 304});
  assert.equal(u.cat.view(A).state, 'cached');
  assert.equal(u.cat.background(A), true);
  await until(() => u.updated.length === 1);
  assert.deepEqual([u.updated, u.cat.view(A).state, u.ids(), u.inm(1)], [[A], 'live', ['tpl_server_a1'], ETAG_O]);
});

test('GF3 · J4: cached는 6시간 안이고 캐시에 없는 서버 번호도 없으면 뒤 읽기를 하지 않는다. 없는 번호가 있거나 6시간이 지나면 읽는다', async () => {
  const o = rig();
  await o.cat.refresh(A);
  o.who = {id: A, generation: 2};
  o.reply = () => ({status: 304});
  assert.equal(o.cat.view(A).state, 'cached');
  for (const missingIds of [undefined, [], ['tpl_server_a1']]) {
    assert.equal(o.cat.background(A, missingIds === undefined ? undefined : {missingIds}), false, JSON.stringify(missingIds));
  }
  for (let i = 0; i < 20; i++) await settle();
  assert.equal(o.reqs.length, 1, '저장 직후의 cached는 실제 요청을 보내지 않는다');
  o.t += 60_000;
  assert.equal(o.cat.background(A, {missingIds: ['tpl_server_a1']}), false, '쉼이 지나도 캐시에 이미 있는 번호만이면 읽지 않는다');
  // 캐시에 없는 서버 번호가 있으면 읽는다
  assert.equal(o.cat.background(A, {missingIds: ['tpl_server_a1', 'tpl_server_new']}), true);
  await until(() => o.reqs.length === 2 && o.cat.view(A).state === 'live');
  assert.deepEqual([o.reqs.length, o.cat.view(A).state], [2, 'live']);
  // 6시간이 지나면 없는 번호가 없어도 읽는다
  const s = rig();
  await s.cat.refresh(A);
  s.who = {id: A, generation: 2};
  s.reply = () => ({status: 304});
  s.t += 6 * 60 * 60 * 1000 - 1;
  assert.equal(s.cat.background(A), false);
  s.t += 1;
  assert.equal(s.cat.background(A), true);
  await until(() => s.reqs.length === 2 && s.cat.view(A).state === 'live');
  assert.deepEqual([s.reqs.length, s.cat.view(A).state], [2, 'live']);
  // fallback은 쉼만 지키면 읽는다
  const f = rig({reply: () => { throw new Error('offline'); }});
  assert.equal(f.cat.background(A), true);
  await until(() => f.reqs.length === 1);
  assert.equal(f.cat.background(A), false, '30초 안은 쉰다');
  f.t += 30_000;
  assert.equal(f.cat.background(A), true);
});

test('GF2: catalogRevision이 없거나 null · 음수 · 소수인 200은 잘못된 답이라 버리고 앞의 캐시를 지킨다', async () => {
  for (const [why, patch] of [['없음', {catalogRevision: undefined}], ['null', {catalogRevision: null}], ['음수', {catalogRevision: -1}], ['소수', {catalogRevision: 1.5}], ['글자', {catalogRevision: '12'}]]) {
    const o = rig();
    await o.cat.refresh(A);
    const before = fs.readFileSync(o.file(A));
    o.who = {id: A, generation: 2};
    o.reply = () => ({status: 200, body: BODY([T('tpl_server_a2')], patch), etag: ETAG_E});
    assert.equal((await o.cat.refresh(A)).catalogState, 'cached', why);
    assert.deepEqual([o.ids(), fs.readFileSync(o.file(A)).equals(before)], [['tpl_server_a1'], true], why);
    assert.deepEqual(await o.cat.verifyServerTemplateAccess(A), {ok: false, code: 'CATALOG_OFFLINE'}, why);
  }
  // 0은 정상이다
  const z = rig({reply: () => ({status: 200, body: BODY([T('tpl_server_a1')], {catalogRevision: 0}), etag: ETAG_O})});
  assert.deepEqual([(await z.cat.refresh(A)).catalogState, z.cat.view(A).catalogRevision], ['live', 0]);
});

test('GJ2: 캐시 저장의 임시 파일 쓰기나 이름 바꾸기가 실패해도 앞의 정상 캐시 파일은 그대로다', async () => {
  for (const where of ['open', 'rename']) {
    const o = rig();
    await o.cat.refresh(A);
    const before = fs.readFileSync(o.file(A));
    o.who = {id: A, generation: 2};
    o.reply = () => ({status: 200, body: BODY([T('tpl_server_new1')], {catalogRevision: 13}), etag: ETAG_E});
    const realOpen = fs.promises.open, realRename = fs.renameSync;
    if (where === 'open') fs.promises.open = async (p, ...x) => { if (String(p).includes('.' + C.CACHE_FILE + '.')) throw Object.assign(new Error('EIO'), {code: 'EIO'}); return realOpen.call(fs.promises, p, ...x); };
    else fs.renameSync = (from, to) => { if (String(to) === o.file(A)) throw Object.assign(new Error('EPERM'), {code: 'EPERM'}); return realRename(from, to); };
    try { assert.equal((await o.cat.refresh(A)).catalogState, 'live', where); } finally { fs.promises.open = realOpen; fs.renameSync = realRename; }
    assert.equal(fs.readFileSync(o.file(A)).equals(before), true, where + ': 앞의 캐시가 그대로다');
    assert.deepEqual(fs.readdirSync(path.dirname(o.file(A))), [C.CACHE_FILE], where + ': 임시 파일이 남지 않는다');
    assert.deepEqual(C.readCache(o.userData, A).templates.map(t => t.id), ['tpl_server_a1'], where);
  }
});

test('GF1: 403 ENTITLEMENT_REQUIRED에서 캐시 지우기가 EPERM으로 실패해도 재시작 · 뒤이은 401 · 다시 로그인으로 옛 캐시를 읽지 않고, 서버 200 뒤에야 풀린다', async () => {
  const o = rig();
  await o.cat.refresh(A);
  const old = fs.readFileSync(o.file(A));
  const realRm = fs.rmSync, realWrite = fs.writeFileSync, realTrunc = fs.truncateSync;
  const deny = fn => function (p, ...x) { if (String(p) === o.file(A)) throw Object.assign(new Error('EPERM'), {code: 'EPERM'}); return fn.call(this, p, ...x); };
  fs.rmSync = deny(realRm); fs.writeFileSync = deny(realWrite); fs.truncateSync = deny(realTrunc);
  try {
    o.reply = () => ({status: 403, body: {error: {code: 'ENTITLEMENT_REQUIRED'}}});
    o.t += 60_000;
    assert.equal((await o.cat.refresh(A)).catalogState, 'fallback');
  } finally { fs.rmSync = realRm; fs.writeFileSync = realWrite; fs.truncateSync = realTrunc; }
  assert.equal(fs.readFileSync(o.file(A)).equals(old), true, '지우기 · 덮기 · 비우기가 모두 막혀 옛 캐시 파일이 남았다');
  assert.deepEqual(JSON.parse(fs.readFileSync(o.marker(A), 'utf8')), {version: 1, code: 'ENTITLEMENT_REQUIRED', revokedAt: o.t});
  if (process.platform !== 'win32') assert.equal(fs.statSync(o.marker(A)).mode & 0o777, 0o600);
  assert.equal(C.readCache(o.userData, A), null, '철회 표시가 있으면 옛 캐시를 읽지 않는다');
  // (b) 같은 실행 중 뒤이은 401 AUTH_REQUIRED가 이용권 철회를 LOGIN으로 덮지 못하고, 다시 로그인해도 옛 캐시를 읽지 않는다
  o.reply = () => ({status: 401, body: {error: {code: 'AUTH_REQUIRED'}}});
  o.t += 60_000;
  await o.cat.refresh(A);
  assert.equal(o.cat.revokedOf(A), 'ENTITLEMENT_REQUIRED');
  o.who = {id: A, generation: 2}; o.cat.accountChanged();
  assert.deepEqual([o.cat.revokedOf(A), o.cat.view(A).state, o.ids()], ['ENTITLEMENT_REQUIRED', 'fallback', []]);
  o.who = null; o.cat.accountChanged(); o.who = {id: A, generation: 3};
  assert.deepEqual([o.cat.revokedOf(A), o.cat.view(A).state], ['ENTITLEMENT_REQUIRED', 'fallback'], '로그아웃 뒤 다시 로그인도 풀지 못한다');
  // (a) 앱 재시작: 새 인스턴스도 옛 캐시를 cached로 읽지 않는다. 닿지 못함 · 401에도 그대로다
  o.reply = () => { throw new Error('offline'); };
  o.restart();
  assert.deepEqual([o.cat.view(A).state, o.cat.revokedOf(A)], ['fallback', 'ENTITLEMENT_REQUIRED']);
  assert.deepEqual(await o.cat.verifyServerTemplateAccess(A), {ok: false, code: 'CATALOG_OFFLINE'});
  assert.equal(o.inm(o.reqs.length - 1), undefined, '옛 ETag로 묻지 않는다');
  assert.equal(fs.existsSync(o.marker(A)), true);
  o.reply = () => ({status: 401, body: {error: {code: 'AUTH_REQUIRED'}}});
  o.t += 60_000;
  await o.cat.refresh(A);
  o.who = {id: A, generation: 4};
  assert.deepEqual([o.cat.view(A).state, o.cat.revokedOf(A)], ['fallback', 'ENTITLEMENT_REQUIRED']);
  // (c) 서버의 정상 200 뒤에야 철회 표시가 지워지고 캐시를 다시 쓴다
  o.reply = () => ({status: 200, body: BODY([T('tpl_server_a2')], {accessMode: 'entitlement', catalogRevision: 14}), etag: ETAG_E});
  assert.deepEqual(await o.cat.verifyServerTemplateAccess(A), {ok: true});
  assert.deepEqual([o.cat.revokedOf(A), fs.existsSync(o.marker(A)), o.cat.view(A).state, o.ids()], [null, false, 'live', ['tpl_server_a2']]);
  o.restart();
  assert.deepEqual([o.cat.view(A).state, o.ids()], ['cached', ['tpl_server_a2']]);
  // 지우기만 실패하면 캐시 파일을 철회 표시로 덮어, 표시 파일이 사라져도 옛 목록을 읽지 않는다
  const d = rig();
  await d.cat.refresh(A);
  const dn = function (p, ...x) { if (String(p) === d.file(A)) throw Object.assign(new Error('EPERM'), {code: 'EPERM'}); return realRm.call(this, p, ...x); };
  fs.rmSync = dn;
  try {
    d.reply = () => ({status: 403, body: {error: {code: 'ENTITLEMENT_REQUIRED'}}});
    d.t += 60_000;
    await d.cat.refresh(A);
  } finally { fs.rmSync = realRm; }
  assert.deepEqual(JSON.parse(fs.readFileSync(d.file(A), 'utf8')), {revoked: true});
  fs.rmSync(d.marker(A));
  d.restart();
  assert.deepEqual([d.cat.view(A).state, C.readCache(d.userData, A)], ['fallback', null]);
});

test('GG1: 앞선 verify의 늦은 200이 그사이 refresh가 처리한 403 ENTITLEMENT_REQUIRED를 되돌리지 못한다', async () => {
  const o = rig();
  await o.cat.refresh(A);
  let releaseVerify;
  const hold = new Promise(r => { releaseVerify = r; });
  o.reply = async ({n}) => {
    if (n === 2) { await hold; return {status: 200, body: BODY([T('tpl_server_late')], {catalogRevision: 20}), etag: ETAG_E}; }
    return {status: 403, body: {error: {code: 'ENTITLEMENT_REQUIRED'}}};
  };
  const v = o.cat.verifyServerTemplateAccess(A); // open이라 TTL 안이어도 묻는다(2번 요청, 붙잡힘)
  await until(() => o.reqs.length === 2);
  o.t += 60_000;
  assert.deepEqual(await o.cat.refresh(A), {ok: true, catalogState: 'fallback'}); // 3번 요청: 403
  releaseVerify();
  assert.deepEqual(await v, {ok: false, code: 'ENTITLEMENT_REQUIRED'});
  assert.deepEqual([o.cat.view(A).state, o.ids(), o.cat.revokedOf(A), fs.existsSync(o.file(A)), fs.existsSync(o.marker(A))], ['fallback', [], 'ENTITLEMENT_REQUIRED', false, true], '철회가 되돌려지지 않는다');
  // 다음 확인도 캐시 없이(If-None-Match 없이) 다시 묻는다
  assert.deepEqual(await o.cat.verifyServerTemplateAccess(A), {ok: false, code: 'ENTITLEMENT_REQUIRED'});
  assert.deepEqual([o.reqs.length, o.inm(3)], [4, undefined]);
  // 두 성공이 겹치면 더 늦게 시작한 요청의 답이 남고, 앞선 요청의 늦은 답이 덮지 못한다
  const p = rig();
  await p.cat.refresh(A);
  let releaseOld;
  const holdOld = new Promise(r => { releaseOld = r; });
  p.reply = async ({n}) => (n === 2 ? (await holdOld, {status: 200, body: BODY([T('tpl_server_old')], {catalogRevision: 30}), etag: ETAG_O}) : {status: 200, body: BODY([T('tpl_server_new')], {catalogRevision: 31}), etag: ETAG_E});
  const older = p.cat.verifyServerTemplateAccess(A);
  await until(() => p.reqs.length === 2);
  p.t += 60_000;
  assert.equal((await p.cat.refresh(A)).catalogState, 'live');
  releaseOld();
  assert.deepEqual(await older, {ok: true});
  assert.deepEqual([p.ids(), p.cat.view(A).catalogRevision, JSON.parse(fs.readFileSync(p.file(A), 'utf8')).catalogRevision], [['tpl_server_new'], 31, 31]);
});

test('캐시 파일: 링크 폴더 · 깨진 파일 · 다른 꼴은 읽지 않고 내장으로 쓴다', async () => {
  const o = rig();
  await o.cat.refresh(A);
  fs.writeFileSync(o.file(A), '{');
  o.who = {id: A, generation: 2};
  assert.equal(o.cat.view(A).state, 'fallback');
  fs.writeFileSync(o.file(A), JSON.stringify({v: 1, accessMode: 'open', fetchedAt: 1, templates: [T('tpl_server_a1', {title: KEY})]}));
  o.who = {id: A, generation: 3};
  assert.equal(o.cat.view(A).state, 'fallback');
  if (process.platform !== 'win32') {
    const l = rig(), out = temp();
    fs.mkdirSync(path.join(l.userData, 'Solio', 'Office'), {recursive: true});
    fs.symlinkSync(out, path.join(l.userData, 'Solio', 'Office', A));
    await l.cat.refresh(A);
    assert.deepEqual(fs.readdirSync(out), [], '링크 너머에 쓰지 않는다');
  }
});

/* ── r2 GPT 지적(GA3 · GA7) 회귀(12-08) ── */
test('GA3: 회원 폴더가 링크 · 정션이면 정상 200의 refresh · verify도 그 너머의 철회 표시를 지우지도 읽지도 않는다', async () => {
  const o = rig(), out = temp();
  const marker = path.join(out, C.REVOKED_FILE), body = JSON.stringify({version: 1, code: 'ENTITLEMENT_REQUIRED', revokedAt: 1});
  fs.writeFileSync(marker, body);
  fs.mkdirSync(path.join(o.userData, 'Solio', 'Office'), {recursive: true});
  fs.symlinkSync(out, path.join(o.userData, 'Solio', 'Office', A), 'junction');
  o.reply = () => ({status: 200, body: BODY([T('tpl_server_a1')], {accessMode: 'entitlement'}), etag: ETAG_E});
  assert.equal((await o.cat.refresh(A)).ok, true);
  o.t += 60_000;
  await o.cat.verifyServerTemplateAccess(A);
  assert.equal(fs.readFileSync(marker, 'utf8'), body, '링크 너머의 철회 표시가 그대로다');
  assert.deepEqual(fs.readdirSync(out), [C.REVOKED_FILE], '링크 너머에 캐시도 쓰지 않는다');
  // 403 철회도 링크 너머에 표시를 쓰거나 지우지 않는다
  fs.rmSync(marker);
  o.reply = () => ({status: 403, body: {error: {code: 'ENTITLEMENT_REQUIRED'}}});
  o.t += 60_000;
  await o.cat.refresh(A);
  assert.deepEqual(fs.readdirSync(out), []);
});

test('GA7: 200이 세대 검사를 지나 캐시 저장을 기다리는 사이 403 ENTITLEMENT_REQUIRED가 오면 캐시를 쓰지 못하고 철회를 되돌리지 못하며 verify도 승인하지 않는다', async () => {
  const o = rig();
  await o.cat.refresh(A);
  let release, reached;
  const hold = new Promise(r => { release = r; }), entered = new Promise(r => { reached = r; });
  const realOpen = fs.promises.open;
  // 2번 요청(200)의 캐시 임시 파일 열기에서 붙잡는다
  fs.promises.open = async (p, ...x) => { if (String(p).includes('.' + C.CACHE_FILE + '.') && o.reqs.length === 2) { reached(); await hold; } return realOpen.call(fs.promises, p, ...x); };
  o.reply = ({n}) => (n === 2 ? {status: 200, body: BODY([T('tpl_server_late')], {accessMode: 'entitlement', catalogRevision: 20}), etag: ETAG_E} : {status: 403, body: {error: {code: 'ENTITLEMENT_REQUIRED'}}});
  try {
    const v = o.cat.verifyServerTemplateAccess(A);
    await entered;
    o.t += 60_000;
    const r = o.cat.refresh(A); // 3번 요청: 403
    await until(() => o.reqs.length === 3);
    await settle();
    release();
    assert.deepEqual(await v, {ok: false, code: 'ENTITLEMENT_REQUIRED'});
    assert.deepEqual(await r, {ok: true, catalogState: 'fallback'});
  } finally { fs.promises.open = realOpen; }
  assert.deepEqual([o.cat.view(A).state, o.ids(), o.cat.revokedOf(A), fs.existsSync(o.file(A)), fs.existsSync(o.marker(A))], ['fallback', [], 'ENTITLEMENT_REQUIRED', false, true], '철회가 되돌려지지 않는다');
  assert.deepEqual(fs.readdirSync(path.dirname(o.file(A))), [C.REVOKED_FILE], '임시 파일도 남지 않는다');
  // 다음 확인도 승인하지 않는다
  assert.deepEqual(await o.cat.verifyServerTemplateAccess(A), {ok: false, code: 'ENTITLEMENT_REQUIRED'});
  o.restart();
  assert.deepEqual([o.cat.view(A).state, o.cat.revokedOf(A)], ['fallback', 'ENTITLEMENT_REQUIRED']);
});

/* ── r3 Fable 설계 검토(GA1 · GA3) 회귀(12-08) ── */
test('GA1 · GA3 r3: 앞선 200의 캐시 저장이 디스크 줄을 붙잡고 있어도 403 ENTITLEMENT_REQUIRED의 onAuthRevoked는 디스크 정리를 기다리지 않고 바로 불린다', async () => {
  const o = rig();
  await o.cat.refresh(A);
  let release, reached;
  const hold = new Promise(r => { release = r; }), entered = new Promise(r => { reached = r; });
  const realOpen = fs.promises.open;
  // 2번 요청(200)의 캐시 임시 파일 열기에서 붙잡는다(디스크 줄이 막힌다)
  fs.promises.open = async (p, ...x) => { if (String(p).includes('.' + C.CACHE_FILE + '.') && o.reqs.length >= 2) { reached(); await hold; } return realOpen.call(fs.promises, p, ...x); };
  o.reply = ({n}) => (n === 2 ? {status: 200, body: BODY([T('tpl_server_late')], {accessMode: 'entitlement', catalogRevision: 20}), etag: ETAG_E} : {status: 403, body: {error: {code: 'ENTITLEMENT_REQUIRED'}}});
  let v, r;
  try {
    v = o.cat.verifyServerTemplateAccess(A);
    await entered;
    o.t += 60_000;
    r = o.cat.refresh(A); // 3번 요청: 403
    await until(() => o.revoked.length > 0);
    // 캐시 저장이 아직 붙잡혀 있는데도 철회 알림은 이미 갔다. 메모리 상태도 이미 철회다
    assert.deepEqual(o.revoked, [[A, 'ENTITLEMENT_REQUIRED']], '디스크 줄이 막혀도 onAuthRevoked가 먼저 불린다');
    assert.deepEqual([o.revokedInfo.at, o.cat.view(A).state, o.cat.revokedOf(A), fs.existsSync(o.marker(A))], [o.t, 'fallback', 'ENTITLEMENT_REQUIRED', false], '표시 파일은 디스크 줄 차례에 남는다');
  } finally { release(); }
  try {
    assert.deepEqual(await v, {ok: false, code: 'ENTITLEMENT_REQUIRED'});
    assert.deepEqual(await r, {ok: true, catalogState: 'fallback'});
  } finally { fs.promises.open = realOpen; }
  // 디스크 정리도 끝까지 한다(표시를 남기고 캐시를 지운다)
  assert.deepEqual([fs.existsSync(o.file(A)), fs.existsSync(o.marker(A)), o.revoked.length], [false, true, 1]);
});
