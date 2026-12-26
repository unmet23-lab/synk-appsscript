// SYNK 모티프 3단계 구획 C1 시험: 실제 회사 서버(createCompanyApp) HTTP로 웹 1길 · 네이티브 · phase3Bridge · 30초 유예 삭제 · 외부 LLM 경계를 확인한다.
// 자료는 모두 지어낸 것이다. 외부 패키지 없이 자립 실행된다(격리 회사 배포 QA 포함).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createCompanyApp } from './server.mjs';
import { NATIVE_ENTRY_IDENTITY } from './entry-destinations.mjs';
import { SOLIO_MOTIF_KINDS } from './solio-motif-sync.mjs';
import { createPhase3Usage } from './solio-motif-phase3-usage.mjs';
import { NATIVE_PREFIX, PHASE3_PARITY_EXPORTS, WEB_PREFIX, isSolioMotifPhase3Path, postCheckLlmOutput } from './solio-motif-phase3.mjs';

const ALICE = '11111111-1111-4111-8111-111111111111', BOB = '22222222-2222-4222-8222-222222222222';
const ORIGIN = 'https://company.example.test', CUSTOMER_ISSUER = NATIVE_ENTRY_IDENTITY.issuer, NATIVE_ISSUER = NATIVE_ENTRY_IDENTITY.issuer;
const SESSION_ID = '33333333-3333-4333-8333-333333333333';
const START = Date.parse('2026-12-08T03:00:00.000Z');
const config = { accountApiUrl: CUSTOMER_ISSUER + '/functions/v1/synk-account', publishableKey: 'sb_publishable_synthetic_fixture', issuer: CUSTOMER_ISSUER,
  clientId: 'customer-browser-fixture', redirectUri: ORIGIN + '/api/customer/synk-id/callback' };
const E2E = JSON.stringify({ schema: 'SYNK-MOTIF-E2E-1', v: 1, alg: 'A256GCM', kid: '0123456789abcdef',
  kdf: { alg: 'scrypt', N: 16384, r: 8, p: 1, salt: Buffer.alloc(16, 1).toString('base64') }, wipeEpoch: 0,
  iv: Buffer.alloc(12, 2).toString('base64'), tag: Buffer.alloc(16, 3).toString('base64'), ct: Buffer.from('sealed-bytes').toString('base64') });
const defer = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

async function fixture(t, { ai = false, aiFetch = null, trialTier } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'synk-motif-phase3-'));
  const f = { directory, stamp: START, company: new Set([ALICE]), aiCalls: [], centralDown: false };
  // 요청마다 1.6초씩 흐르게 해 계정당 분당 40회 상한 안에서 긴 시나리오를 돌린다(유예 30초 검사는 명시적으로 앞당긴다)
  f.tick = ms => { f.stamp += ms; };
  const claimsOf = token => { try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url')); } catch { return null; } };
  f.customerToken = id => 'synthetic.' + Buffer.from(JSON.stringify({ iss: CUSTOMER_ISSUER + '/auth/v1', sub: id, session_id: SESSION_ID, client_id: config.clientId,
    iat: Math.floor(f.stamp / 1000) - 1, exp: Math.floor(f.stamp / 1000) + 8 * 3600 })).toString('base64url') + '.fixture';
  f.nativeToken = id => 'synthetic.' + Buffer.from(JSON.stringify({ iss: NATIVE_ISSUER + '/auth/v1', sub: id, session_id: SESSION_ID, client_id: NATIVE_ENTRY_IDENTITY.clientId,
    iat: Math.floor(f.stamp / 1000) - 1, exp: Math.floor(f.stamp / 1000) + 8 * 3600 })).toString('base64url') + '.fixture';
  async function identityFetch(url, init = {}) {
    if (f.centralDown) throw new Error('down');
    if (String(url).endsWith('/oauth/token')) {
      const body = new URLSearchParams(init.body), refresh = body.get('grant_type') === 'refresh_token';
      const id = refresh ? body.get('refresh_token').split(':')[1] : body.get('code');
      return Response.json({ access_token: f.customerToken(id), refresh_token: 'synthetic-refresh:' + id + ':1', token_type: 'bearer' });
    }
    if (String(url).includes('/logout?scope=local')) return new Response(null, { status: 204 });
    if (init.method === 'POST') return Response.json({ ok: true, current: true });
    const access = String(init.headers?.Authorization || '').slice(7);
    if (!access.endsWith('.fixture')) return new Response(null, { status: 401 });
    const claims = claimsOf(access);
    return Response.json({ ok: true, account: { synk_user_id: claims.sub, status: 'active', profile: { display_name: '합성 고객' } },
      sessions: [{ id: SESSION_ID, current: true, revoked: false, product: 'platform' }] });
  }
  const options = { dataDir: directory, messengerDataDir: join(directory, 'messenger'), port: 0, host: '127.0.0.1', origin: ORIGIN, allowTestHost: true, schedule: false,
    workNotificationsEnabled: false, deviceNotificationsEnabled: false, synkIdentityConfig: null, synkCustomerIdentityConfig: config,
    synkCustomerIdentityFetch: identityFetch, synkEntryIdentityFetch: identityFetch, synkCustomerIdentityNow: () => f.stamp, clock: () => new Date(f.stamp).toISOString(),
    messengerIdentityLinks: [], messengerDriveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) },
    solioMotifCompanyAccess: id => f.company.has(id), solioMotifWipeGraceMs: 30_000, ...(trialTier ? { solioMotifTrialTier: trialTier } : {}),
    solioMotifPhase3Env: ai ? { SYNK_MOTIF_AI_ENABLED: '1' } : {},
    solioMotifAiConfig: ai ? { url: 'https://llm.example.test/v1/chat/completions', key: 'synthetic-key', model: 'motif-standard', lightModel: 'motif-light' } : null,
    solioMotifAiFetch: ai ? async (url, init) => { f.aiCalls.push({ url, body: JSON.parse(init.body), redirect: init.redirect, signal: init.signal }); return aiFetch(url, init); } : null };
  f.app = createCompanyApp(options);
  const address = await f.app.start();
  f.base = `http://127.0.0.1:${address.port}`;
  f.store = f.app.store;
  t.after(async () => { await f.app.stop(); assert.ok(basename(directory).startsWith('synk-motif-phase3-')); await rm(directory, { recursive: true, force: true }); });
  f.count = kind => f.store.db.prepare('SELECT COUNT(*) AS n FROM documents WHERE kind=?').get(kind).n;
  f.journal = () => { const file = join(directory, 'motif-wipe-journal.jsonl'); return existsSync(file) ? readFileSync(file, 'utf8') : ''; };
  // 솔리오 네이티브 Bearer(쿠키 없음)
  f.native = id => ({
    async request(path, { body, raw, method = body === undefined && raw === undefined ? 'GET' : 'POST', headers = {} } = {}) {
      f.tick(1600);
      const res = await fetch(f.base + path, { method, headers: { Authorization: 'Bearer ' + f.nativeToken(id), ...(body !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
        ...(raw !== undefined ? { body: raw } : body === undefined ? {} : { body: JSON.stringify(body) }) });
      const text = await res.text();
      return { status: res.status, headers: res.headers, data: text && res.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : null };
    },
  });
  // 웹 1길 고객 세션(쿠키 Path=/api/customer + CSRF + Origin)
  f.web = () => ({
    jar: new Map(), csrf: '', setCookies: [],
    cookie() { return [...this.jar].map(([k, v]) => k + '=' + v).join('; '); },
    async request(path, { body, raw, method = body === undefined && raw === undefined ? 'GET' : 'POST', headers = {} } = {}) {
      f.tick(1600);
      const post = !['GET', 'HEAD'].includes(method);
      const res = await fetch(f.base + path, { method, redirect: 'manual', headers: { Cookie: this.cookie(), ...(post ? { 'Content-Type': 'application/json', Origin: ORIGIN, 'X-CSRF-Token': this.csrf } : (this.csrf ? { 'X-CSRF-Token': this.csrf } : {})), ...headers },
        ...(raw !== undefined ? { body: raw } : body === undefined ? {} : { body: JSON.stringify(body) }) });
      for (const row of res.headers.getSetCookie()) {
        this.setCookies.push(row);
        const pair = row.split(';')[0], i = pair.indexOf('='), name = pair.slice(0, i), value = pair.slice(i + 1);
        if (value) this.jar.set(name, value); else this.jar.delete(name);
      }
      const text = await res.text();
      const data = text && res.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : null;
      if (data?.csrfToken) this.csrf = data.csrfToken;
      return { status: res.status, headers: res.headers, data };
    },
    async login(id = ALICE) {
      const start = await this.request(WEB_PREFIX + '/auth/start', { body: {} });
      assert.equal(start.status, 200, JSON.stringify(start.data));
      const state = new URL(start.data.authorizationUrl).searchParams.get('state');
      const callback = await this.request('/api/customer/synk-id/callback?' + new URLSearchParams({ state, code: id }));
      assert.equal(callback.status, 302);
      assert.equal(callback.headers.get('location'), '/motif/', 'SYNK ID 로그인 뒤 /motif/로 돌아온다');
      const session = await this.request(WEB_PREFIX + '/session');
      assert.equal(session.data.authenticated, true);
      return session;
    },
  });
  // 데스크톱처럼 서버 정본 칸에 원장을 올린다(기존 2단계 동기화 길)
  f.seed = async (id, events, { compartmentId = 'personal', mode = 'server_encrypted' } = {}) => {
    const native = f.native(id);
    const cur = await native.request(`/api/native/solio/motif/sync?compartment=${compartmentId}`);
    assert.equal(cur.status, 200, JSON.stringify(cur.data));
    const body = { compartmentId, expectedRevision: cur.data.revision, wipeEpoch: cur.data.wipeEpoch, confirmSeq: cur.data.confirmSeq, memoryVersion: (cur.data.memoryVersion || 0) + 1, mode,
      ...(cur.data.lastWipeId ? { basedOnWipeId: cur.data.lastWipeId } : {}),
      ...(mode === 'server_encrypted' ? { bundle: { meta: { subject_id: id }, events, packets: {} } } : { clientCiphertext: E2E, explicitModeChange: 'enable_e2e' }) };
    const pushed = await native.request('/api/native/solio/motif/sync', { body });
    assert.equal(pushed.status, 200, JSON.stringify(pushed.data));
    return pushed.data;
  };
  return f;
}

const slowSignals = id => Array.from({ length: 12 }, (_, i) => {
  const day = `2026-11-${String(i + 1).padStart(2, '0')}`;
  return { id: `slow-${i + 1}`, ts: `${day}T03:00:00.000Z`, kind: 'persona_slow_signal', subject_id: id, compartment_id: 'personal', sensitivity_tag: 'daily_taste', memory_version: 1, wipe_epoch: 0,
    payload: { domainId: 'work', axis: 'warmth', rawToneDelta: 1, dayKey: day, weekKey: `2026-W${44 + Math.floor((i + 1) / 7)}`, sessionId: `x${i + 1}` } };
});

test('경로 표 · 사후 검증기: 웹 8길 · 네이티브 5길만 3단계 모듈이 받고, 금지선 · 출처 없는 수치는 결정론 응답으로 바꾼다', () => {
  for (const p of ['/session', '/auth/start', '/auth/logout', '/state', '/turn', '/action', '/catalyst', '/wipe']) assert.equal(isSolioMotifPhase3Path(WEB_PREFIX + p), true, p);
  for (const p of ['/state', '/turn', '/action', '/catalyst', '/wipe']) assert.equal(isSolioMotifPhase3Path(NATIVE_PREFIX + p), true, p);
  for (const p of [NATIVE_PREFIX + '/session', NATIVE_PREFIX + '/auth/start', WEB_PREFIX, WEB_PREFIX + '/', '/api/customer/me', '/api/native/solio/motif/sync']) assert.equal(isSolioMotifPhase3Path(p), false, p);
  assert.equal(postCheckLlmOutput('오늘 회의 결론은 다음 주 일정 확정입니다.').ok, true);
  assert.equal(postCheckLlmOutput('지금 시세는 3만 원 근처입니다.').reason, 'UNSOURCED_FIGURE');
  assert.equal(postCheckLlmOutput('오늘 기온은 영하 3도예요.').reason, 'UNSOURCED_FIGURE');
  assert.equal(postCheckLlmOutput('정리 항목 3가지입니다.', { unverifiedFactGuard: true }).reason, 'UNSOURCED_FIGURE');
  assert.equal(postCheckLlmOutput('정치 이야기를 해 볼까요?', { forbiddenLines: [{ text: '정치 이야기는 먼저 꺼내지 마' }] }).reason, 'FORBIDDEN_LINE');
  assert.equal(postCheckLlmOutput('   ').reason, 'EMPTY');
  assert.equal(postCheckLlmOutput('가. 나').text, '가. 나');
  assert.equal(postCheckLlmOutput('하나 · 둘 — 셋').text, '하나, 둘, 셋');
});

test('웹 1길: 비로그인 세션 200 · 로그인 시작 Origin · returnTo=/motif/ · 쿠키 Path=/api/customer · CSRF · 본문 주체 거부 · 크기 · 로그아웃', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  const web = f.web();
  const anon = await web.request(WEB_PREFIX + '/session');
  assert.equal(anon.status, 200);
  assert.deepEqual(anon.data, { authenticated: false, user: null, csrfToken: null, loginAvailable: true });
  assert.equal(anon.headers.get('cache-control'), 'no-store');
  assert.equal(anon.headers.get('pragma'), 'no-cache');
  assert.equal((await web.request(WEB_PREFIX + '/state')).status, 401);
  assert.equal((await web.request(WEB_PREFIX + '/auth/start', { body: {}, headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await web.request(WEB_PREFIX + '/auth/start', { body: { returnTo: '/evil/' } })).status, 400);
  // 정적 진입: /motif → /motif/ 302
  const redirect = await web.request('/motif');
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get('location'), '/motif/');
  const session = await web.login();
  assert.equal(session.data.user.id, ALICE);
  assert.ok(session.data.csrfToken);
  assert.ok(web.setCookies.some(c => c.startsWith('synk_customer_session=') && /Path=\/api\/customer(?:;|$)/.test(c) && /HttpOnly/.test(c)), '세션 쿠키 Path=/api/customer');
  const state = await web.request(WEB_PREFIX + '/state');
  assert.equal(state.status, 200, JSON.stringify(state.data));
  assert.equal(state.data.compartment, 'personal');
  assert.equal(state.data.e2e_sealed_local_only, false);
  assert.equal(state.data.persona.axes.length, 7);
  assert.equal(state.data.edu, null, '교육 그릇이 아니면 교육 · Strata를 싣지 않는다');
  assert.equal(state.headers.get('cache-control'), 'no-store');
  // srv8 GE8: 로그인한 웹 세션도 GET /state에 세션 CSRF 토큰이 없거나 틀리면 403 CSRF_REJECTED
  const noToken = await fetch(f.base + WEB_PREFIX + '/state', { headers: { Cookie: web.cookie() } });
  assert.equal(noToken.status, 403);
  assert.equal((await noToken.json()).error.code, 'CSRF_REJECTED');
  assert.equal((await web.request(WEB_PREFIX + '/state', { headers: { 'X-CSRF-Token': 'wrong' } })).data.error.code, 'CSRF_REJECTED');
  // CSRF · Origin · 형식 · 주체 지정
  const turnBody = { text: '오늘 할 일 정리해 줘' };
  assert.equal((await web.request(WEB_PREFIX + '/turn', { body: turnBody, headers: { 'X-CSRF-Token': 'wrong' } })).status, 403);
  assert.equal((await web.request(WEB_PREFIX + '/turn', { body: turnBody, headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await web.request(WEB_PREFIX + '/turn', { raw: JSON.stringify(turnBody), headers: { 'Content-Type': 'text/plain' } })).status, 400);
  assert.equal((await web.request(WEB_PREFIX + '/turn', { body: { ...turnBody, subjectId: BOB } })).data.error.code, 'INVALID_INPUT');
  assert.equal((await web.request(WEB_PREFIX + '/turn', { raw: JSON.stringify({ text: 'a'.repeat(70_000) }) })).status, 413);
  assert.equal((await web.request(WEB_PREFIX + '/state?compartment=personal&who=x')).status, 400);
  const ok = await web.request(WEB_PREFIX + '/turn', { body: turnBody });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.suggest_category_cards, true, '카테고리 미선택이어도 과업 우선 1턴 처리');
  assert.equal(ok.data.llm_used, false);
  assert.ok(ok.data.llm_block_reasons.includes('ai_disabled'));
  // 로그아웃 뒤에는 401
  const out = await web.request(WEB_PREFIX + '/auth/logout', { body: {} });
  assert.equal(out.status, 200, JSON.stringify(out.data));
  assert.equal((await web.request(WEB_PREFIX + '/state')).status, 401);
  assert.equal((await web.request(WEB_PREFIX + '/session')).data.authenticated, false);
});

test('네이티브 Bearer: 쿠키 0 · Safari 확신도 0은 0.70 정규화 · 저확신 재확인 · 이번만 대화 0바이트 · 고영향 1탭 확인', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  const app = f.native(ALICE);
  assert.equal((await fetch(f.base + NATIVE_PREFIX + '/state')).status, 401);
  const state = await app.request(NATIVE_PREFIX + '/state');
  assert.equal(state.status, 200);
  assert.equal(state.headers.get('set-cookie'), null, '네이티브 길은 쿠키를 만들지 않는다');
  assert.equal(state.headers.get('cache-control'), 'no-store');
  const safari = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로 결론부터 짧게 답해 줘', inputMode: 'voice', confidence: 0 } });
  assert.equal(safari.status, 200, JSON.stringify(safari.data));
  assert.equal(safari.data.voice.confidence_unavailable, true);
  assert.equal(safari.data.voice.effective_confidence, 0.7);
  assert.equal(safari.data.action, 'respond');
  assert.equal(safari.data.memory_receipt.event_ids.length, 2);
  assert.equal(safari.data.memory_receipt.summary_line, '답변 길이 선호, 결론 배치 선호');
  assert.equal(safari.data.memory_receipt.prefix, '방금 그건 기억해 둘게요');
  assert.equal(safari.headers.get('set-cookie'), null);
  const before = (await app.request(NATIVE_PREFIX + '/state')).data;
  const low = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '매일 보고서를 써요', inputMode: 'voice', confidence: 0.3 } });
  assert.equal(low.data.action, 'reconfirm');
  assert.equal(low.data.reply_text, '조금 작게 들렸어요. 다시 한 번 말씀해 주시거나 글로 적어 주실래요?');
  assert.deepEqual(low.data.stored_event_ids, []);
  const eph = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로 자세히 풀어서 설명해 줘', ephemeral: true } });
  assert.equal(eph.status, 200);
  assert.equal(eph.data.memory_receipt, null);
  assert.deepEqual(eph.data.stored_event_ids, []);
  const after = (await app.request(NATIVE_PREFIX + '/state')).data;
  assert.equal(after.revision, before.revision, '저확신 · 이번만 대화는 원장을 1바이트도 바꾸지 않는다');
  // 고영향: 확신도와 무관하게 1탭 확인 전 0바이트, 확인하면 통째 삭제는 30초 유예로만 연결
  const hi = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '기억 전부 지워 줘', inputMode: 'voice', confidence: 0.99 } });
  assert.equal(hi.data.action, 'confirm_high_impact');
  assert.equal(hi.data.pending_action.type, 'wipe_all');
  assert.equal((await app.request(NATIVE_PREFIX + '/state')).data.revision, before.revision);
  const ephHi = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로 반말로 해', ephemeral: true } });
  assert.equal(ephHi.data.action, 'ephemeral_blocked_mutation');
  const confirm = await app.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_voice_action', intent: 'wipe_all', decision: 'confirm' } });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.data));
  assert.ok(confirm.data.pending_wipe.wipe_id);
  assert.equal(confirm.data.locked, true);
  assert.equal(confirm.data.lock_reason, 'pending_wipe');
  assert.equal(confirm.data.status, undefined);
  const stillThere = await app.request(NATIVE_PREFIX + '/state');
  assert.ok(stillThere.data.recent_receipts.length >= 2, '유예 동안 기억은 그대로다');
});

test('기억 취소: 영수증 복수 사건을 한 번에 톰스톤 파기하고 파생 촉매 사건까지 전이 폐포로 지우며 저널에 남긴다', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  const web = f.web();
  await web.login();
  const turn = await web.request(WEB_PREFIX + '/turn', { body: { text: '매주 고객 견적 답장을 작성해요. 앞으로 결론부터 짧게 답해 줘' } });
  assert.equal(turn.status, 200, JSON.stringify(turn.data));
  const ids = turn.data.memory_receipt.event_ids;
  assert.equal(ids.length, 3);
  assert.equal(turn.data.memory_receipt.summary_line, '답변 길이 선호, 결론 배치 선호, 반복 과업');
  const refresh = await web.request(WEB_PREFIX + '/catalyst', { body: { action: 'refresh' } });
  assert.equal(refresh.status, 200, JSON.stringify(refresh.data));
  assert.equal(refresh.data.catalyst.proposals.length, 2);
  const quote = refresh.data.catalyst.proposals.find(p => p.template_id === 'quote_reply_kit');
  assert.ok(quote);
  const accepted = await web.request(WEB_PREFIX + '/catalyst', { body: { action: 'accept', proposal_id: quote.proposal_id, branch_id: quote.branches[0].branch_id } });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.data));
  assert.match(accepted.data.draft.body_text, /\[직접 입력: /);
  const draftId = accepted.data.draft.draft_id;
  assert.equal((await web.request(WEB_PREFIX + '/catalyst', { body: { action: 'edit', proposal_id: quote.proposal_id, draft_id: draftId, edited_text: 'x'.repeat(4001) } })).data.error.code, 'DRAFT_TOO_LONG');
  assert.equal((await web.request(WEB_PREFIX + '/catalyst', { body: { action: 'edit', proposal_id: quote.proposal_id, draft_id: draftId, edited_text: '당뇨 때문에 늦어졌습니다' } })).data.error.code, 'SENSITIVE_RAW_BLOCKED_T1');
  const edited = await web.request(WEB_PREFIX + '/catalyst', { body: { action: 'edit', proposal_id: quote.proposal_id, draft_id: draftId, edited_text: accepted.data.draft.body_text + '\n감사합니다.' } });
  assert.equal(edited.status, 200, JSON.stringify(edited.data));
  const used = await web.request(WEB_PREFIX + '/catalyst', { body: { action: 'mark_used', proposal_id: quote.proposal_id, draft_id: draftId } });
  assert.equal(used.status, 200);
  assert.deepEqual(used.data.catalyst.funnel, { proposed: 2, accepted: 1, draft_generated: 1, edited: 1, used: 1, dismissed: 0, avg_edit_ratio: used.data.catalyst.funnel.avg_edit_ratio });
  const journalBefore = f.journal().length;
  const undo = await web.request(WEB_PREFIX + '/action', { body: { type: 'undo_receipt', event_ids: ids } });
  assert.equal(undo.status, 200, JSON.stringify(undo.data));
  // 원본 3건 + 두 제안(근거가 지운 반복 과업) + 수락 · 초안 · 수정 · 사용 4건
  assert.equal(undo.data.removed_event_ids.length, 3 + 2 + 4);
  for (const id of ids) assert.ok(undo.data.removed_event_ids.includes(id));
  assert.equal(undo.data.catalyst.proposals.length, 0);
  assert.equal(undo.data.catalyst.active_drafts.length, 0);
  const journal = f.journal();
  assert.ok(journal.length > journalBefore);
  const last = JSON.parse(journal.trim().split('\n').at(-1));
  const recs = last.type === 'tx' ? last.records : [last];
  const tomb = recs.find(r => r.type === 'tombstone');
  assert.ok(tomb, '개별 삭제는 삭제 저널에 tombstone으로 남는다');
  assert.equal(tomb.eventIds.length, 9);
  assert.ok(existsSync(join(f.directory, 'motif-wipe-journal.jsonl.witness')));
  // 이미 지운 사건 다시 취소 → 404
  assert.equal((await web.request(WEB_PREFIX + '/action', { body: { type: 'undo_receipt', event_ids: ids } })).status, 404);
  // 데스크톱이 같은 칸을 받으면 사건 본문이 없다
  const sync = await f.native(ALICE).request('/api/native/solio/motif/sync?compartment=personal');
  assert.ok(!sync.data.bundle.events.some(ev => ids.includes(ev.id)));
  assert.ok(ids.every(id => sync.data.bundle.meta.tombstones.includes(id)));
});

test('주간 드리프트 카드: CAS 3토큰으로 원래대로가 CAS_MISMATCH 없이 작동하고, 어긋난 토큰은 409', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  await f.seed(ALICE, slowSignals(ALICE));
  const app = f.native(ALICE);
  const state = await app.request(NATIVE_PREFIX + '/state');
  const card = state.data.weekly_card;
  assert.ok(card, JSON.stringify(state.data.persona));
  assert.equal(card.message, '최근 대화 흐름에 맞춰 말투가 조금 달라졌습니다. 지금 느낌이 편하신가요?');
  assert.deepEqual(card.actions.map(a => a.label), ['딱 좋아요', '원래대로', '직접 조절']);
  const turnCard = (await app.request(NATIVE_PREFIX + '/turn', { body: { text: '오늘 할 일 정리해 줘' } })).data.weekly_card;
  assert.deepEqual([turnCard.wipe_epoch, turnCard.confirm_seq, turnCard.card_checkpoint_id], [card.wipe_epoch, card.confirm_seq, card.card_checkpoint_id]);
  const wrong = await app.request(NATIVE_PREFIX + '/action', { body: { type: 'weekly_card', decision: 'rollback', wipe_epoch: card.wipe_epoch, confirm_seq: card.confirm_seq + 1, card_checkpoint_id: card.card_checkpoint_id } });
  assert.equal(wrong.status, 409);
  const rolled = await app.request(NATIVE_PREFIX + '/action', { body: { type: 'weekly_card', decision: 'rollback', wipe_epoch: card.wipe_epoch, confirm_seq: card.confirm_seq, card_checkpoint_id: card.card_checkpoint_id } });
  assert.equal(rolled.status, 200, JSON.stringify(rolled.data));
  assert.equal(rolled.data.weekly_card, null);
  const warmth = s => s.persona.axes.find(a => a.axis === 'warmth').value;
  assert.equal(Math.round((warmth(state.data) - warmth(rolled.data)) * 100) / 100, 0.3, '원래대로는 자동 변화분 0.3을 되돌린다');
});

test('E2E client_sealed: 상태는 봉인 안내만 · 영구 쓰기 409 · 이번만 대화는 0바이트 · 통째 삭제는 2단계 유예로 허용', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  await f.seed(ALICE, [], { mode: 'client_sealed' });
  const web = f.web();
  await web.login();
  const state = await web.request(WEB_PREFIX + '/state');
  assert.equal(state.status, 200);
  assert.equal(state.data.e2e_sealed_local_only, true);
  assert.equal(state.data.e2e_notice, '솔리오에서 종단간 암호화가 켜져 있어 웹에서는 이번만 대화로만 이용할 수 있습니다.');
  assert.equal(state.data.catalyst, null);
  const revision = state.data.revision;
  assert.equal((await web.request(WEB_PREFIX + '/turn', { body: { text: '앞으로 결론부터 짧게 답해 줘' } })).data.error.code, 'E2E_SEALED_LOCAL_ONLY');
  const eph = await web.request(WEB_PREFIX + '/turn', { body: { text: '앞으로 결론부터 짧게 답해 줘', ephemeral: true } });
  assert.equal(eph.status, 200);
  assert.equal(eph.data.e2e_sealed_local_only, true);
  assert.deepEqual(eph.data.stored_event_ids, []);
  assert.ok(eph.data.llm_block_reasons.includes('e2e_sealed_local_only'));
  for (const body of [{ type: 'select_category', categoryId: 'work_chief' }, { type: 'update_edu_profile', profile: { topikLevel: 2 } }, { type: 'set_honorific', mode: 'polite' }]) {
    assert.equal((await web.request(WEB_PREFIX + '/action', { body })).data.error.code, 'E2E_SEALED_LOCAL_ONLY', body.type);
  }
  assert.equal((await web.request(WEB_PREFIX + '/catalyst', { body: { action: 'refresh' } })).data.error.code, 'E2E_SEALED_LOCAL_ONLY');
  assert.equal((await web.request(WEB_PREFIX + '/state')).data.revision, revision);
  const req = await web.request(WEB_PREFIX + '/wipe', { body: { action: 'request' } });
  assert.equal(req.status, 200, JSON.stringify(req.data));
  const wipeId = req.data.pending_wipe.wipe_id;
  assert.equal(req.data.notice, '통째 삭제 유예가 진행 중입니다. 30초 안에 취소할 수 있습니다.');
  const early = await web.request(WEB_PREFIX + '/wipe', { body: { action: 'finalize', wipe_id: wipeId } });
  assert.equal(early.status, 409);
  assert.equal(early.data.error.code, 'WIPE_GRACE_ACTIVE');
  assert.ok(early.data.remaining_ms > 0 && early.data.remaining_ms <= 30_000);
  f.tick(30_000);
  const fin = await web.request(WEB_PREFIX + '/wipe', { body: { action: 'finalize', wipe_id: wipeId } });
  assert.equal(fin.status, 200, JSON.stringify(fin.data));
  assert.equal(fin.data.status, 'wiped');
  assert.equal(fin.data.wipe_epoch, 1);
  const sync = await f.native(ALICE).request('/api/native/solio/motif/sync?compartment=personal');
  assert.equal(sync.data.status, 'wiped');
  assert.equal(sync.data.clientCiphertext, null);
});

test('30초 유예 통째 삭제: 유예 중 쓰기 잠금 · WIPE_GRACE_ACTIVE · 취소 · 확정과 교육 문서 파기, 기존 /wipe 길도 교육 문서를 지운다', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  const app = f.native(ALICE);
  const edu = await app.request(NATIVE_PREFIX + '/action', { body: { type: 'update_edu_profile', profile: { tutorId: 'yuzu', topikLevel: 2, nativeLang: 'mn' } } });
  assert.equal(edu.status, 200, JSON.stringify(edu.data));
  assert.equal(edu.data.edu.profile.tutorId, 'yuzu');
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Edu), 1);
  const raw = f.store.db.prepare('SELECT body FROM documents WHERE kind=?').get(SOLIO_MOTIF_KINDS.phase3Edu).body;
  const parsedEdu = JSON.parse(raw);
  assert.deepEqual(Object.keys(parsedEdu).sort(), ['ciphertext', 'updatedAt', 'v', 'wipeEpoch'], '교육 문서는 store.encrypt로만 저장한다');
  assert.equal(typeof parsedEdu.ciphertext, 'string');
  assert.equal(parsedEdu.profile, undefined);
  await app.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로 결론부터 짧게 답해 줘' } });
  const req = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'request' } });
  assert.equal(req.status, 200, JSON.stringify(req.data));
  const wipeId = req.data.pending_wipe.wipe_id;
  // 유예 동안 모든 영구 쓰기 차단(만 14세 확인 · 해제만 예외)
  const locked = await app.request(NATIVE_PREFIX + '/action', { body: { type: 'select_category', categoryId: 'work_chief' } });
  assert.equal(locked.status, 409);
  assert.equal(locked.data.error.code, 'MOTIF_LOCKED');
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'update_settings', settings: { largeText: true } } })).data.error.code, 'MOTIF_LOCKED');
  const guardedTurn = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로 자세히 풀어서 설명해 줘' } });
  assert.equal(guardedTurn.data.action, 'guarded');
  assert.deepEqual(guardedTurn.data.stored_event_ids, []);
  assert.equal((await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'request' } })).data.error.code, 'WIPE_PENDING');
  const early = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'finalize', wipe_id: wipeId } });
  assert.equal(early.data.error.code, 'WIPE_GRACE_ACTIVE');
  assert.ok(early.data.remaining_ms > 0);
  const cancel = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'cancel', wipe_id: wipeId } });
  assert.equal(cancel.status, 200);
  assert.equal((await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'finalize', wipe_id: wipeId } })).data.error.code, 'NO_PENDING_WIPE');
  assert.equal((await app.request(NATIVE_PREFIX + '/state')).data.locked, false);
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Edu), 1, '취소하면 교육 문서는 그대로');
  const again = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'request' } });
  const id2 = again.data.pending_wipe.wipe_id;
  f.tick(30_001);
  const fin = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'finalize', wipe_id: id2 } });
  assert.equal(fin.status, 200, JSON.stringify(fin.data));
  assert.equal(fin.data.status, 'wiped');
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Edu), 0, '확정 파기와 같은 거래에서 교육 문서를 물리 삭제');
  assert.ok(f.journal().includes(`"wipeId":"${id2}"`));
  const after = await app.request(NATIVE_PREFIX + '/state');
  assert.equal(after.data.recent_receipts.length, 0);
  assert.equal(after.data.wipe_epoch, 1);
  // 파기 뒤 새로 쓴 교육 문서도 기존 솔리오 /api/native/solio/motif/wipe 길에서 함께 지워진다
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'update_edu_profile', profile: { topikLevel: 3 } } })).status, 200);
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Edu), 1);
  const row = await app.request('/api/native/solio/motif/sync?compartment=personal');
  const legacy = await app.request('/api/native/solio/motif/wipe', { body: { compartmentId: 'personal', expectedRevision: row.data.revision, targetWipeEpoch: row.data.wipeEpoch + 1, wipeId: '55555555-5555-4555-8555-555555555555' } });
  assert.equal(legacy.status, 200, JSON.stringify(legacy.data));
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Edu), 0);
  assert.equal((await app.request(NATIVE_PREFIX + '/state?vessel=education')).data.edu.profile.topikLevel, 0);
});

test('동결 가드: 만 14세 미만 단서는 저장을 멈추고 확인 전까지 모든 쓰기 MOTIF_LOCKED, 확인 뒤 동결 · 격리 플래그는 행 메타로 남는다', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  const app = f.native(ALICE);
  const turn = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '저 초등학생이에요', inputMode: 'voice', confidence: 0.9 } });
  assert.equal(turn.status, 200, JSON.stringify(turn.data));
  assert.equal(turn.data.action, 'under_14_confirm');
  assert.equal(turn.data.reply_text, '만 14세 미만 학습자이신가요? 확인 전까지 새 기억 저장을 잠시 멈추고 있습니다.');
  const state = await app.request(NATIVE_PREFIX + '/state');
  assert.equal(state.data.locked, true);
  assert.equal(state.data.lock_reason, 'pending_under_14_confirm');
  assert.equal(state.data.under_14_pending, true);
  for (const body of [{ type: 'select_category', categoryId: 'study_pacemaker' }, { type: 'update_edu_profile', profile: { topikLevel: 1 } }, { type: 'confirm_adult' }]) {
    assert.equal((await app.request(NATIVE_PREFIX + '/action', { body })).data.error.code, 'MOTIF_LOCKED', body.type);
  }
  const refresh = await app.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'refresh' } });
  assert.equal(refresh.data.blocked_reason, 'guarded');
  assert.equal(refresh.data.notice, '현재 보호 또는 삭제 유예 상태라 새 제안을 만들지 않습니다.');
  const confirmed = await app.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_under_14' } });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.data));
  assert.equal(confirmed.data.safety_flags.storage_frozen_under_14, true);
  assert.equal(confirmed.data.safety_flags.access_quarantined, true);
  assert.equal(confirmed.data.age_status, 'minor_under_14');
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'update_edu_profile', profile: { topikLevel: 1 } } })).data.error.code, 'MOTIF_LOCKED');
  const after = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로 결론부터 짧게 답해 줘' } });
  assert.equal(after.data.action, 'guarded');
  assert.deepEqual(after.data.stored_event_ids, []);
  // 통째 삭제는 보호 상태에서도 허용(유예 경유), 파기 뒤에도 동결 플래그는 남는다
  const req = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'request' } });
  assert.equal(req.status, 200);
  f.tick(30_001);
  assert.equal((await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'finalize', wipe_id: req.data.pending_wipe.wipe_id } })).status, 200);
  const wiped = await app.request(NATIVE_PREFIX + '/state');
  assert.equal(wiped.data.safety_flags.storage_frozen_under_14, true);
  assert.equal(wiped.data.locked, true);
});

test('외부 LLM: 허용 턴만 원자 선차감 뒤 호출 · 금지 목록은 0회 · 실패는 환불 · 사후 검증 실패는 결정론 응답 · ₩5,000 하드 컷오프', { timeout: 60_000 }, async t => {
  let mode = 'ok';
  const f = await fixture(t, { ai: true, aiFetch: async () => {
    if (mode === 'throw') throw new Error('timeout');
    if (mode === 'price') return Response.json({ choices: [{ message: { content: '지금 가격은 30,000원입니다.' } }] });
    return Response.json({ choices: [{ message: { content: '회의 결론부터 정리해 드릴게요. 결정 사항과 담당자를 먼저 적어 보세요.' } }] });
  } });
  const app = f.native(ALICE);
  const usage = () => f.store.db.prepare('SELECT body FROM documents WHERE kind=?').all(SOLIO_MOTIF_KINDS.phase3Usage).map(r => JSON.parse(r.body));
  const ok = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '오늘 회의 내용을 정리해 줘' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(ok.data.llm_used, true);
  assert.equal(ok.data.reply_text, '회의 결론부터 정리해 드릴게요. 결정 사항과 담당자를 먼저 적어 보세요.');
  assert.equal(f.aiCalls.length, 1);
  assert.equal(f.aiCalls[0].redirect, 'error');
  assert.ok(f.aiCalls[0].signal instanceof AbortSignal);
  assert.equal(usage()[0].spentKrw, 20);
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Usage), 1);
  // 절대 호출 금지 목록: 저확신 재확인 · 고영향 확인 · 고위험 · 건강 원문 · 실시간 수치 · 미성년 단서 · 이번만 대화 고영향
  const blocked = [
    { text: '보고서 정리해 줘', inputMode: 'voice', confidence: 0.2 },
    { text: '앞으로 반말로 해' },
    { text: '삼성전자 주식 지금 사도 돼?' },
    { text: '당뇨가 있는데 오늘 일정 정리해 줘' },
    { text: '오늘 비트코인 가격 얼마야' },
    { text: '저 초등학생이에요' },
  ];
  for (const body of blocked) {
    const r = await app.request(NATIVE_PREFIX + '/turn', { body });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.llm_used, false, body.text);
    assert.ok(r.data.llm_block_reasons.length > 0, body.text);
  }
  assert.equal(f.aiCalls.length, 1, '금지 목록 턴은 외부 LLM을 한 번도 부르지 않는다');
  // 미성년 확인 대기 해제 뒤 실패 → 환불
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'dismiss_under_14' } })).status, 200);
  mode = 'throw';
  const failed = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '이번 주 업무 계획 정리해 줘' } });
  assert.equal(failed.data.llm_used, false);
  assert.equal(failed.data.llm_fallback, 'provider_failed');
  assert.match(failed.data.reply_text, /^말씀하신 내용을 바탕으로 바로 정리해 드릴게요./);
  assert.equal(f.aiCalls.length, 2);
  assert.equal(usage()[0].spentKrw, 20, '실패 · 시간 초과는 선차감을 원자 환불한다');
  mode = 'price';
  const checked = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '회의 안건 정리해 줘' } });
  assert.equal(checked.data.llm_used, false);
  assert.equal(checked.data.llm_fallback, 'post_check_unsourced_figure');
  assert.doesNotMatch(checked.data.reply_text, /30,000/);
  assert.equal(usage()[0].spentKrw, 40);
  // 하드 컷오프: 선차감이 ₩5,000을 넘으면 미호출, ₩5,000 도달이면 결정론 전용 티어
  mode = 'ok';
  const id = f.store.db.prepare('SELECT id FROM documents WHERE kind=?').get(SOLIO_MOTIF_KINDS.phase3Usage).id;
  f.store.put(SOLIO_MOTIF_KINDS.phase3Usage, id, { ...usage()[0], spentKrw: 4_990 });
  const near = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '메일 초안 정리해 줘' } });
  assert.equal(near.data.llm_used, false);
  assert.equal(near.data.llm_fallback, 'budget_hard_cap');
  assert.equal(near.data.budget_tier, 'minimal_declared');
  f.store.put(SOLIO_MOTIF_KINDS.phase3Usage, id, { ...usage()[0], spentKrw: 5_000 });
  const hard = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '메일 초안 정리해 줘' } });
  assert.equal(hard.data.model_tier, 'deterministic_only');
  assert.ok(hard.data.llm_block_reasons.includes('budget_hard_cap'));
  assert.equal(f.aiCalls.length, 3);
  assert.equal((await app.request(NATIVE_PREFIX + '/state')).data.budget_tier, 'deterministic_only');
  // GC26 · CC5: 실제 원장에 금지선 · sensitive_raw · sensitive_derived 슬롯을 심은 상태에서 허용 턴을 호출해도 외부 LLM system 문맥에 절대 싣지 않는다
  const fCtx = await fixture(t, { ai: true, trialTier: 'T2', aiFetch: async () => Response.json({ choices: [{ message: { content: '알겠습니다. 정리해 드릴게요.' } }] }) });
  const appCtx = fCtx.native(ALICE);
  await fCtx.seed(ALICE, [
    { id: 'c-ok', ts: '2026-12-08T02:00:00.000Z', kind: 'core_declared', subject_id: ALICE, compartment_id: 'personal', sensitivity_tag: 'daily_taste', memory_version: 1, wipe_epoch: 0, payload: { slot_key: 'answer_length', value: '짧고 간결하게' } },
    { id: 'c-forbid', ts: '2026-12-08T02:01:00.000Z', kind: 'core_declared', subject_id: ALICE, compartment_id: 'personal', sensitivity_tag: 'sensitive_raw', memory_version: 2, wipe_epoch: 0, payload: { slot_key: 'forbid_list', value: '전직장비밀키워드' } },
    { id: 'c-raw', ts: '2026-12-08T02:02:00.000Z', kind: 'core_declared', subject_id: ALICE, compartment_id: 'personal', sensitivity_tag: 'sensitive_raw', memory_version: 3, wipe_epoch: 0, payload: { slot_key: 'time_budget', value: '당뇨인슐린루틴' } },
    { id: 'c-deriv', ts: '2026-12-08T02:03:00.000Z', kind: 'core_declared', subject_id: ALICE, compartment_id: 'personal', sensitivity_tag: 'sensitive_derived', memory_version: 4, wipe_epoch: 0, payload: { slot_key: 'decision_style', value: '가족사민감결정' } },
  ]);
  assert.equal((await appCtx.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_adult' } })).status, 200);
  const ctxTurn = await appCtx.request(NATIVE_PREFIX + '/turn', { body: { text: '오늘 회의 안건 정리해 줘' } });
  assert.equal(ctxTurn.data.llm_used, true);
  assert.equal(fCtx.aiCalls.length, 1);
  const sysPrompt = fCtx.aiCalls[0].body.messages[0].content;
  assert.match(sysPrompt, /짧고 간결하게/);
  assert.doesNotMatch(sysPrompt, /전직장비밀키워드|당뇨인슐린루틴|가족사민감결정/);
  // 외부 LLM 문맥에는 금지선 원문 · 민감 꼬리표 값을 싣지 않는다
  assert.doesNotMatch(JSON.stringify(f.aiCalls.map(c => c.body)), /당뇨|초등학생|삼성전자/);
});

test('A5 TOCTOU: 느린 외부 LLM을 기다리는 사이 통째 삭제가 확정되면 그 턴은 409 STATE_CHANGED_RETRY로 아무것도 저장하지 않는다', { timeout: 60_000 }, async t => {
  const gate = defer(), entered = defer();
  const f = await fixture(t, { ai: true, aiFetch: async () => { entered.resolve(); await gate.promise; return Response.json({ choices: [{ message: { content: '좋아요. 결론부터 짧게 답할게요.' } }] }); } });
  const app = f.native(ALICE);
  const pending = app.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로 결론부터 짧게 답해 줘' } });
  await entered.promise;
  const other = f.native(ALICE);
  const req = await other.request(NATIVE_PREFIX + '/wipe', { body: { action: 'request' } });
  assert.equal(req.status, 200, JSON.stringify(req.data));
  f.tick(30_001);
  assert.equal((await other.request(NATIVE_PREFIX + '/wipe', { body: { action: 'finalize', wipe_id: req.data.pending_wipe.wipe_id } })).status, 200);
  gate.resolve();
  const result = await pending;
  assert.equal(result.status, 409, JSON.stringify(result.data));
  assert.equal(result.data.error.code, 'STATE_CHANGED_RETRY');
  assert.equal(result.data.error.retryable, true);
  const state = await other.request(NATIVE_PREFIX + '/state');
  assert.equal(state.data.recent_receipts.length, 0);
  const sync = await other.request('/api/native/solio/motif/sync?compartment=personal');
  assert.equal(sync.data.status, 'wiped');
  assert.equal(sync.data.bundle, null);
});

test('교육 그릇: Strata 추천은 vessel=education에서만 · 진도 기록 반영 · 회사 칸 권한 회수 때 회사 칸 교육 문서 파기', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  const app = f.native(ALICE);
  assert.equal((await app.request(NATIVE_PREFIX + '/state?vessel=voice')).data.edu, null);
  const edu = await app.request(NATIVE_PREFIX + '/state?vessel=education');
  assert.equal(edu.status, 200);
  assert.equal(edu.data.edu.strata.allowed, true);
  assert.equal(edu.data.edu.strata.target_level, 1);
  assert.deepEqual(edu.data.edu.tutors.map(x => x.name), ['노야', '유주', '몽글']);
  assert.equal(edu.data.edu.scope.minor_safe_track, true, '연령 미확정은 미성년 안전 트랙(fail-closed)');
  const voiceTurn = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '오늘 공부 계획 세워 줘', vessel: 'voice' } });
  assert.deepEqual(voiceTurn.data.strata, { allowed: false, reason: 'STRATA_EDUCATION_ONLY', items: [] });
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'update_edu_profile', profile: { tutorId: 'mongle', topikLevel: 2, nativeLang: 'vi' } } })).status, 200);
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'record_edu_progress', nodeId: 'ko.reading.negation', result: 'weak' } })).status, 200);
  const eduTurn = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '네', vessel: 'education' } });
  assert.equal(eduTurn.data.strata.allowed, true);
  assert.deepEqual(eduTurn.data.strata.items.slice(0, 2).map(i => [i.node_id, i.reason]), [['ko.reading.detail', 'prerequisite'], ['ko.reading.negation', 'weak']]);
  assert.equal(eduTurn.data.language_barrier.suppressed_by_language_barrier, true);
  assert.equal(eduTurn.data.reply_text.includes('학습과 진로, 교우 중심으로 안전하게 대화합니다.'), true);
  const mongle = { warmth: [0.65, 0.95], directness_push: [0.15, 0.45] };
  assert.ok(eduTurn.data.persona_vector.warmth >= mongle.warmth[0] && eduTurn.data.persona_vector.warmth <= mongle.warmth[1]);
  assert.ok(eduTurn.data.persona_vector.directness_push >= mongle.directness_push[0] && eduTurn.data.persona_vector.directness_push <= mongle.directness_push[1]);
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'record_edu_progress', nodeId: 'NOT-A-NODE', result: 'weak' } })).status, 400);
  // 회사 칸(기업 출강 연동): 권한이 있으면 쓰고, 회수되면 403과 함께 회사 칸 교육 문서를 지운다(개인 칸은 그대로)
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'update_edu_profile', compartment: 'company', profile: { topikLevel: 4 } } })).status, 200);
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Edu), 2);
  const companyRoutine = await app.request(NATIVE_PREFIX + '/action', { body: { type: 'select_category', compartment: 'company', categoryId: 'routine_coach' } });
  assert.equal(companyRoutine.data.error.code, 'CATEGORY_NOT_ALLOWED');
  f.company.delete(ALICE);
  const revoked = await app.request(NATIVE_PREFIX + '/state?compartment=company&vessel=education');
  assert.equal(revoked.status, 403);
  assert.equal(revoked.data.error.code, 'COMPANY_ACCESS_REVOKED');
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Edu), 1);
  assert.equal((await app.request(NATIVE_PREFIX + '/state?vessel=education')).data.edu.profile.tutorId, 'mongle');
  // 웹 길도 같은 회사 칸 회수
  const web = f.web();
  await web.login();
  assert.equal((await web.request(WEB_PREFIX + '/turn', { body: { text: '정리해 줘', compartment: 'company' } })).data.error.code, 'COMPANY_ACCESS_REVOKED');
});

test('교육 그릇: 전에 고른 옛 친구는 자리를 이어받은 친구로 열리고 급수도 그대로다', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  const app = f.native(ALICE);
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'update_edu_profile', profile: { tutorId: 'mongle', topikLevel: 3 } } })).status, 200);
  const { id } = f.store.db.prepare('SELECT id FROM documents WHERE kind=?').get(SOLIO_MOTIF_KINDS.phase3Edu);
  const doc = f.store.get(SOLIO_MOTIF_KINDS.phase3Edu, id), saved = f.store.decrypt(doc.ciphertext);
  for (const [old, now] of [['kkamong', 'noya'], ['marin', 'yuzu']]) {
    f.store.put(SOLIO_MOTIF_KINDS.phase3Edu, id, { ...doc, ciphertext: f.store.encrypt({ ...saved, profile: { ...saved.profile, tutorId: old } }) });
    const { profile } = (await app.request(NATIVE_PREFIX + '/state?vessel=education')).data.edu;
    assert.deepEqual([profile.tutorId, profile.topikLevel], [now, 3], old);
  }
});

test('속도 제한: 계정당 분당 40회 · IP당 분당 240회를 넘으면 429와 Retry-After', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  const token = f.nativeToken(ALICE);
  let last;
  for (let i = 0; i < 41; i++) last = await fetch(f.base + NATIVE_PREFIX + '/state', { headers: { Authorization: 'Bearer ' + token } });
  assert.equal(last.status, 429);
  assert.equal(last.headers.get('retry-after'), '60');
  assert.equal((await last.json()).error.code, 'RATE_LIMITED');
  f.tick(61_000);
  assert.equal((await fetch(f.base + NATIVE_PREFIX + '/state', { headers: { Authorization: 'Bearer ' + f.nativeToken(ALICE) } })).status, 200);
  let ip;
  for (let i = 0; i < 240; i++) ip = await fetch(f.base + WEB_PREFIX + '/session');
  assert.equal(ip.status, 429, '교실 NAT도 IP당 분당 240회까지는 받는다');
});

test('웹 1길 화면(/motif/): 정적 HTML, CSS, JS 200 · 인라인 스크립트와 인라인 스타일 0건 · 금지 문자 0건 · 확정 문구 원문 · 자체 글꼴만', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  const assets = {};
  for (const [path, type] of [['/motif/', 'text/html'], ['/motif/style.css', 'text/css'], ['/motif/app.js', 'text/javascript']]) {
    const res = await fetch(f.base + path);
    assert.equal(res.status, 200, path);
    assert.ok(res.headers.get('content-type').startsWith(type), path);
    const csp = res.headers.get('content-security-policy') || '';
    assert.match(csp, /script-src 'self'(?:;|$)/, path + ' CSP는 자기 출처 스크립트만');
    assert.match(csp, /style-src 'self'(?:;|$)/, path + ' CSP는 자기 출처 스타일만');
    assets[path] = await res.text();
  }
  const html = assets['/motif/'], css = assets['/motif/style.css'], js = assets['/motif/app.js'];
  // 금지 문자: 가운뎃점, 줄표, Claude Code 0건(세 파일 모두)
  for (const [path, text] of Object.entries(assets)) {
    assert.equal(text.includes('·'), false, path + ' 가운뎃점 0건');
    assert.equal(text.includes('—'), false, path + ' 줄표 0건');
    assert.equal(/Claude\s*Code/i.test(text), false, path + ' Claude Code 0건');
  }
  // CSP: 인라인 스크립트, 인라인 style, 인라인 이벤트 처리기 0건
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length >= 1);
  for (const [, attrs, body] of scripts) {
    assert.match(attrs, /\bsrc="\/motif\/app\.js"/, '스크립트는 /motif/app.js 파일로만 싣는다');
    assert.equal(body.trim(), '', '인라인 스크립트 0건');
  }
  assert.match(html, /<script type="module" src="\/motif\/app\.js"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="\/motif\/style\.css">/);
  assert.equal(/<style\b/i.test(html), false, '인라인 <style> 0건');
  assert.equal(/\sstyle\s*=/i.test(html), false, '인라인 style 속성 0건');
  assert.equal(/\son[a-z]+\s*=/i.test(html), false, '인라인 이벤트 처리기 0건');
  assert.equal(/javascript:/i.test(html + js), false);
  // 외부 CDN 0건: 글꼴은 회사 서버 기존 경로만
  assert.equal(/https?:\/\//i.test(html.replace(/https?:\/\/www\.w3\.org\/2000\/svg/g, '')), false, 'HTML 외부 주소 0건');
  assert.equal(/https?:\/\/|@import/i.test(css), false, 'CSS 외부 주소와 @import 0건');
  const fontUrls = [...css.matchAll(/url\("([^"]+)"\)/g)].map(m => m[1]).sort();
  assert.deepEqual([...new Set(fontUrls)], ['/font.woff2', '/inter-semibold.ttf', '/inter.ttf', '/mono.ttf']);
  for (const family of ['"SUIT"', '"Inter Tight"', '"DM Mono"']) assert.ok(css.includes(`font-family: ${family}`), family);
  for (const url of ['/font.woff2', '/inter.ttf', '/inter-semibold.ttf', '/mono.ttf']) assert.equal((await fetch(f.base + url)).status, 200, url);
  // 순흑 기본 + 순백 밝은 바탕 + 큰 글씨
  assert.match(html, /<html lang="ko" data-theme="dark">/);
  assert.match(css, /--bg: #000000;/);
  assert.match(css, /:root\[data-theme="light"\] \{[^}]*--bg: #FFFFFF;[^}]*--ink: #000000;/);
  assert.match(css, /:root\[data-large-text="1"\] \{[^}]*--fs: 20px;/);
  // 안전한 DOM: 사용자 발화를 HTML로 해석하는 길 0건
  assert.equal(/\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write/.test(js), false);
  // 확정 문구(5-1절, 5-2절) 원문이 그대로 들어 있다
  const { VOICE_TEXT, CATALYST_TEXT } = PHASE3_PARITY_EXPORTS;
  for (const [key, value] of Object.entries(VOICE_TEXT)) {
    if (key === 'ephemeralBlockedMutation') continue;
    assert.ok(js.includes(`'${value}'`), `5-2절 ${key} 원문`);
  }
  for (const [key, value] of Object.entries(CATALYST_TEXT)) assert.ok(js.includes(`'${value}'`), `5-1절 ${key} 원문`);
  for (const key of ['webTitle', 'webSubtitle', 'loginHeading', 'loginNote', 'loginBtn', 'vesselVoice', 'vesselEdu', 'vesselCatalyst', 'voiceIdlePrompt', 'ephemeralToggle',
    'largeTextToggle', 'themeToggleLight', 'settingsBtn', 'textInputPlaceholder', 'sendBtn']) assert.ok(html.includes(VOICE_TEXT[key]), `HTML ${key} 원문`);
  // API 계약: CSRF 헤더, 로그인 주소, 액션 type 키, Strata 꼬리표 가운뎃점 정제
  assert.ok(js.includes("init.headers['X-CSRF-Token'] = S.csrf"));
  assert.ok(js.includes("'/auth/start'") && js.includes('window.location.assign(target)'));
  for (const type of ['undo_receipt', 'confirm_voice_action', 'weekly_card', 'select_category', 'update_edu_profile', 'record_edu_progress', 'set_honorific', 'confirm_adult',
    'confirm_under_14', 'dismiss_under_14']) assert.ok(js.includes(`'${type}'`), type);
  for (const action of ['refresh', 'accept', 'dismiss', 'edit', 'mark_used']) assert.ok(js.includes(`action: '${action}'`), action);
  for (const action of ['request', 'cancel', 'finalize']) assert.ok(js.includes(`action: '${action}'`), 'wipe ' + action);
  assert.ok(js.includes(".replace(/\\s*\\u00B7\\s*/g, ', ')"), 'Strata label_ko 가운뎃점은 그릴 때만 정제');
  assert.ok(js.includes('window.SpeechRecognition || window.webkitSpeechRecognition'));
});

test('R2 회사 백엔드 D1 · CD1 · GD2: 동결 · 격리 · 확인 대기 트랜잭션 잠금과 느린 LLM 후 재확인 0바이트', { timeout: 60_000 }, async t => {
  const gate = defer(), entered = defer();
  const f = await fixture(t, { ai: true, aiFetch: async () => {
    entered.resolve();
    await gate.promise;
    return Response.json({ choices: [{ message: { content: '좋아요, 결론부터 정리해 드릴게요.' } }] });
  } });
  const app = f.native(ALICE);
  const slowTurn = app.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로 결론부터 짧게 답해 줘' } });
  await entered.promise;
  // 외부 LLM 응답을 기다리는 사이 만 14세 단서로 확인 대기에 들어간다
  const u14 = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '저 열두 살이에요' } });
  assert.equal(u14.status, 200);
  assert.equal(u14.data.action, 'under_14_confirm');
  gate.resolve();
  const slowRes = await slowTurn;
  assert.equal(slowRes.status, 409, JSON.stringify(slowRes.data));
  assert.equal(slowRes.data.error.code, 'MOTIF_LOCKED');
  // 확인 대기 중 일반 쓰기 차단(409 MOTIF_LOCKED) · 확정 뒤 동결 상태에서 모든 쓰기 차단
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'update_edu_profile', profile: { topikLevel: 1 } } })).data.error.code, 'MOTIF_LOCKED');
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_under_14' } })).status, 200);
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'update_settings', settings: { largeText: true } } })).data.error.code, 'MOTIF_LOCKED');
  const st = await app.request(NATIVE_PREFIX + '/state');
  assert.equal(st.data.recent_receipts.length, 0, '동결 중 느린 LLM 턴은 0바이트로 버려진다');
});

test('R2 회사 백엔드 D4 · GD1: E2E 봉인 전환 시 교육 문서 즉시 파기 · 개인 연쇄 파기 후 회사 교육 백업 부활 차단', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  const app = f.native(ALICE);
  // D4: 개인 칸 교육 문서를 만든 뒤 E2E client_sealed로 전환하면 같은 거래에서 교육 문서도 물리 삭제된다
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'update_edu_profile', profile: { tutorId: 'mongle', topikLevel: 2 } } })).status, 200);
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Edu), 1);
  await f.seed(ALICE, [], { compartmentId: 'personal', mode: 'client_sealed' });
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Edu), 0, 'D4: E2E 전환 시 phase3Edu 즉시 삭제');
  // GD1: 회사 칸 교육 문서 작성 → 개인 칸 연쇄 통째 파기 → 옛 회사 교육 문서 DB 백업 복원 → 읽는 즉시 파기
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'update_edu_profile', compartment: 'company', profile: { tutorId: 'yuzu', topikLevel: 4 } } })).status, 200);
  const backupEduRow = f.store.db.prepare('SELECT id, body FROM documents WHERE kind=?').get(SOLIO_MOTIF_KINDS.phase3Edu);
  assert.ok(backupEduRow);
  const req = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'request', compartment: 'personal', cascade_company: true } });
  assert.equal(req.status, 200);
  f.tick(30_001);
  assert.equal((await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'finalize', compartment: 'personal', wipe_id: req.data.pending_wipe.wipe_id } })).status, 200);
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Edu), 0);
  // 옛 백업의 회사 교육 문서를 SQLite에 되살려 넣는다
  f.store.db.prepare('INSERT OR REPLACE INTO documents(kind, id, body) VALUES (?, ?, ?)').run(SOLIO_MOTIF_KINDS.phase3Edu, backupEduRow.id, backupEduRow.body);
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Edu), 1);
  const afterRestore = await app.request(NATIVE_PREFIX + '/state?compartment=company&vessel=education');
  assert.equal(afterRestore.status, 200);
  assert.equal(afterRestore.data.edu.profile.topikLevel, 0, 'GD1: 개인 연쇄 파기 이전 회사 교육 문서는 부활하지 않는다');
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Edu), 0, 'GD1: 조회 즉시 물리 삭제');
  // 파기 이후 새로 쓴 회사 교육 문서는 정상 유지된다
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'update_edu_profile', compartment: 'company', profile: { topikLevel: 5 } } })).status, 200);
  assert.equal((await app.request(NATIVE_PREFIX + '/state?compartment=company&vessel=education')).data.edu.profile.topikLevel, 5);
});

test('R2 회사 백엔드 D7 · GD9 · CD6 · GD8: 삭제 유예 멱등성 · 취소 ID 재사용 차단 · 유예 중 /sync 차단 및 유예 보존', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  const app = f.native(ALICE);
  const w1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const w2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  await app.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로 결론부터 짧게 답해 줘' } });
  const r1 = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'request', wipe_id: w1 } });
  assert.equal(r1.status, 200);
  assert.equal(r1.data.idempotent, false);
  const r1Again = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'request', wipe_id: w1 } });
  assert.equal(r1Again.status, 200);
  assert.equal(r1Again.data.idempotent, true);
  // CD6 · GD8: 유예 중 기존 /api/native/solio/motif/sync 업로드는 409 WIPE_PENDING으로 차단한다
  const cur = await app.request('/api/native/solio/motif/sync?compartment=personal');
  const blockedPush = await app.request('/api/native/solio/motif/sync', { body: {
    compartmentId: 'personal', expectedRevision: cur.data.revision, wipeEpoch: cur.data.wipeEpoch, confirmSeq: cur.data.confirmSeq,
    memoryVersion: (cur.data.memoryVersion || 0) + 1, mode: 'server_encrypted', bundle: { meta: { subject_id: ALICE }, events: [], packets: {} },
  } });
  assert.equal(blockedPush.status, 409);
  assert.equal(blockedPush.data.error.code, 'WIPE_PENDING');
  // D7 · GD9: 취소 멱등성 + 취소된 wipe_id로 다시 유예 열기 409 WIPE_ALREADY_CANCELLED
  const c1 = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'cancel', wipe_id: w1 } });
  assert.equal(c1.status, 200);
  assert.equal(c1.data.idempotent, false);
  const c1Again = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'cancel', wipe_id: w1 } });
  assert.equal(c1Again.status, 200);
  assert.equal(c1Again.data.idempotent, true);
  const reopen = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'request', wipe_id: w1 } });
  assert.equal(reopen.status, 409);
  assert.equal(reopen.data.error.code, 'WIPE_ALREADY_CANCELLED');
  // 새 wipe_id 확정 파기 뒤 재전송 → 200 idempotent, 같은 ID로 새 유예 요청 → 409 WIPE_ID_USED
  assert.equal((await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'request', wipe_id: w2 } })).status, 200);
  f.tick(30_001);
  const f1 = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'finalize', wipe_id: w2 } });
  assert.equal(f1.status, 200);
  assert.equal(f1.data.idempotent, false);
  const f1Again = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'finalize', wipe_id: w2 } });
  assert.equal(f1Again.status, 200);
  assert.equal(f1Again.data.idempotent, true);
  assert.equal(f1Again.data.wiped, true);
  const reuse = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'request', wipe_id: w2 } });
  assert.equal(reuse.status, 409);
  assert.equal(reuse.data.error.code, 'WIPE_ID_USED');
});

test('R2 회사 백엔드 GD6 · GD7 · GD13: 개인 삭제 → 회사 촉매 연쇄 파기 · 주간 상한 보존 · 오프라인 지연 초안 정화', { timeout: 60_000 }, async t => {
  const f = await fixture(t);
  const app = f.native(ALICE);
  // 1) 개인 칸에 반복 과업 저장 → 제안 2건 생성 → 원본 기억 취소
  const turn = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '매주 고객 견적 답장을 작성해요. 앞으로 결론부터 짧게 답해 줘' } });
  const ids = turn.data.memory_receipt.event_ids;
  const ref1 = await app.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'refresh' } });
  assert.equal(ref1.data.catalyst.proposals.length, 2);
  const prop1 = ref1.data.catalyst.proposals[0];
  const undo = await app.request(NATIVE_PREFIX + '/action', { body: { type: 'undo_receipt', event_ids: ids } });
  assert.equal(undo.status, 200);
  assert.equal(undo.data.catalyst.proposals.length, 0);
  // GD13: 파기된 catalyst_proposed 스텁이 유지돼 주간 2건 상한이 초기화되지 않는다
  assert.equal(undo.data.catalyst.weekly_proposed_count, 2, 'GD13: 기억 취소 뒤에도 주간 제안 2건 상한 유지');
  assert.equal(undo.data.catalyst.weekly_cap_reached, true);
  await app.request(NATIVE_PREFIX + '/turn', { body: { text: '매주 고객 견적 답장을 작성해요' } });
  const ref2 = await app.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'refresh' } });
  assert.equal(ref2.data.catalyst.proposals.length, 0, 'GD13: 7일 상한 도달로 추가 제안 우회 차단');
  // GD7: 뒤늦게 오프라인 기기가 파기된 proposal_id에 매달린 초안 · 수정을 /sync로 올려도 저장 전 물리 제거된다
  const curP = await app.request('/api/native/solio/motif/sync?compartment=personal');
  const lateEvents = [
    ...curP.data.bundle.events,
    { id: 'off-draft-1', ts: new Date(f.stamp).toISOString(), kind: 'catalyst_draft_generated', subject_id: ALICE, compartment_id: 'personal', sensitivity_tag: 'daily_taste', memory_version: 1, wipe_epoch: 0,
      ref_proposal_id: prop1.proposal_id, ref_draft_id: 'draft-off-1', payload: { proposal_id: prop1.proposal_id, branch_id: prop1.branches[0].branch_id, draft_id: 'draft-off-1', draft_title: '지연 초안', draft_text: '오프라인 초안 본문' } },
    { id: 'off-edit-1', ts: new Date(f.stamp).toISOString(), kind: 'catalyst_draft_edited', subject_id: ALICE, compartment_id: 'personal', sensitivity_tag: 'daily_taste', memory_version: 1, wipe_epoch: 0,
      ref_proposal_id: prop1.proposal_id, ref_draft_id: 'draft-off-1', payload: { proposal_id: prop1.proposal_id, draft_id: 'draft-off-1', edited_text: '오프라인 수정 본문', edit_distance: 2, edit_ratio: 0.2 } },
  ];
  const pushedLate = await app.request('/api/native/solio/motif/sync', { body: {
    compartmentId: 'personal', expectedRevision: curP.data.revision, wipeEpoch: curP.data.wipeEpoch, confirmSeq: curP.data.confirmSeq,
    memoryVersion: (curP.data.memoryVersion || 0) + 1, mode: 'server_encrypted', bundle: { ...curP.data.bundle, events: lateEvents },
  } });
  assert.equal(pushedLate.status, 200, JSON.stringify(pushedLate.data));
  assert.equal(pushedLate.data.normalized, true);
  const afterLate = await app.request('/api/native/solio/motif/sync?compartment=personal');
  assert.ok(!afterLate.data.bundle.events.some(ev => ev.id === 'off-draft-1' || ev.id === 'off-edit-1'), 'GD7: 뒤늦은 오프라인 촉매 초안 · 수정은 저장 전 물리 제거');
  assert.ok(afterLate.data.bundle.meta.tombstones.includes('off-draft-1') && afterLate.data.bundle.meta.tombstones.includes('off-edit-1'));
  // GD6: 개인 원본 사건을 삭제하면 회사 칸의 미러 사건과 그에서 파생된 회사 촉매 사건까지 함께 물리 제거된다
  const srcTurn = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로 결론부터 짧게 답해 줘' } });
  assert.ok(srcTurn.data.stored_event_ids.length >= 1, JSON.stringify(srcTurn.data));
  const personalSrcId = srcTurn.data.stored_event_ids[0];
  await f.seed(ALICE, [
    { id: 'co-mirror-1', ts: new Date(f.stamp).toISOString(), kind: 'core_declared', subject_id: ALICE, compartment_id: 'company', sensitivity_tag: 'daily_taste', memory_version: 1, wipe_epoch: 0,
      source_personal_event_id: personalSrcId, payload: { slot_key: 'recurring_tasks', value: '매주 운영 보고서 작성', source_personal_event_id: personalSrcId } },
    { id: 'co-prop-1', ts: new Date(f.stamp).toISOString(), kind: 'catalyst_proposed', subject_id: ALICE, compartment_id: 'company', sensitivity_tag: 'daily_taste', memory_version: 1, wipe_epoch: 0,
      ref_proposal_id: 'cp-1', payload: { proposal_id: 'cp-1', template_id: 'weekly_status_brief', intent_enum: 'work_biz', title: '보고서 초안', reason_line: '반복 업무', source_event_ids: ['co-mirror-1'], branches: [{ branch_id: 'b1', label: '요약', action_summary: '요약' }], estimated_time_min: 3, estimated_cost_note: '0원', done_criteria: '완료' } },
    { id: 'co-draft-1', ts: new Date(f.stamp).toISOString(), kind: 'catalyst_draft_generated', subject_id: ALICE, compartment_id: 'company', sensitivity_tag: 'daily_taste', memory_version: 1, wipe_epoch: 0,
      ref_proposal_id: 'cp-1', ref_draft_id: 'cd-1', payload: { proposal_id: 'cp-1', branch_id: 'b1', draft_id: 'cd-1', draft_title: '보고서 초안', draft_text: '초안 내용' } },
  ], { compartmentId: 'company' });
  const undoSrc = await app.request(NATIVE_PREFIX + '/action', { body: { type: 'undo_receipt', event_ids: [personalSrcId] } });
  assert.equal(undoSrc.status, 200);
  const coAfter = await app.request('/api/native/solio/motif/sync?compartment=company');
  assert.ok(!coAfter.data.bundle.events.some(ev => ev.id === 'co-mirror-1' || ev.id === 'co-draft-1'), 'GD6: 회사 미러와 파생 초안 모두 물리 파기');
  const coPropStub = coAfter.data.bundle.events.find(ev => ev.id === 'co-prop-1');
  assert.equal(coPropStub?.purged, true, 'GD6 · GD13: 회사 촉매 제안도 payload 파기');
  assert.equal(coPropStub?.payload, null);
});

test('R2 회사 백엔드 CD2 · GD10 · GD11 · D8 · GD12 · GA18 · GD4 · GD3 · GD5 · D6: 주제 차단 · 덮어쓰기 · 촉매 상태 · 민감 원문 격리', { timeout: 60_000 }, async t => {
  const f = await fixture(t, { ai: true, aiFetch: async () => Response.json({ choices: [{ message: { content: '이직 준비 일정을 잡아 보실까요?' } }] }) });
  const app = f.native(ALICE);
  // CD2: 1~3글자 명사 보존(돈 · 나이 · 고양이 · 휴가 · 가을)
  for (const [utterance, expected] of [
    ['돈 얘기 다시는 묻지 마', 'user>돈'],
    ['나이 얘기는 다시는 묻지 마', 'user>나이'],
    ['고양이 얘기 다시는 묻지 마', 'user>고양이'],
    ['휴가 얘기 다시는 묻지 마', 'user>휴가'],
    ['가을 얘기 다시는 묻지 마', 'user>가을'],
    ['이직 얘기는 다시는 묻지 마', 'user>이직'],
  ]) {
    const r = await app.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_voice_action', intent: 'permanent_topic_block', decision: 'confirm', text: utterance } });
    assert.equal(r.status, 200, utterance + ': ' + JSON.stringify(r.data));
    assert.equal(r.data.blocked_topic, expected, utterance);
  }
  // GD10: blocked_topics('user>이직', 'user>돈')가 LLM 응답에 나오면 postCheckLlmOutput과 /turn이 즉시 결정론 응답으로 대체한다
  assert.equal(postCheckLlmOutput('이직 준비를 도와드릴게요.', { blockedTopics: ['user>이직'] }).ok, false);
  assert.equal(postCheckLlmOutput('돈 관리부터 시작해 보세요.', { blockedTopics: ['user>돈'] }).ok, false);
  const blockedLlm = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '오늘 회의 안건 정리해 줘' } });
  assert.equal(blockedLlm.status, 200);
  assert.equal(blockedLlm.data.llm_used, false, 'GD10: 차단 주제 노출 응답은 결정론 응답으로 대체');
  assert.equal(blockedLlm.data.llm_fallback, 'post_check_forbidden_line');
  assert.doesNotMatch(blockedLlm.data.reply_text, /이직/);
  // GD4 · D3 · CD3: 전각 건강 원문('체중 ７０ｋｇ')이나 T1 민감 원문은 저장 제외 + 외부 LLM 0회 호출
  const callsBefore = f.aiCalls.length;
  const fullwidthHealth = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '체중 ７０ｋｇ 기록하면서 앞으로 짧게 답해 줘' } });
  assert.equal(fullwidthHealth.status, 200);
  assert.equal(fullwidthHealth.data.llm_used, false);
  assert.equal(f.aiCalls.length, callsBefore, 'D3 · GD4: 전각 민감 원문 발화는 외부 LLM 미호출');
  // GD11: 자연어 기준 덮어쓰기('앞으로 결론부터 짧게' → '이제부터 자세히 풀어서 설명해 줘') 확인 허용
  assert.equal((await app.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로 결론부터 짧게 답해 줘' } })).data.action, 'respond');
  const ovTurn = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '이제부터 자세히 풀어서 설명해 줘' } });
  assert.equal(ovTurn.data.action, 'confirm_high_impact');
  assert.equal(ovTurn.data.pending_action.type, 'overwrite_core_declaration');
  const ovConfirm = await app.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_voice_action', intent: 'overwrite_core_declaration', decision: 'confirm', text: '이제부터 자세히 풀어서 설명해 줘' } });
  assert.equal(ovConfirm.status, 200, JSON.stringify(ovConfirm.data));
  assert.ok(ovConfirm.data.stored_event_ids.length >= 1, 'GD11: 자연어 기준 덮어쓰기 1탭 확인 성공');
  // GD12 · D8: accept 멱등 재사용 · 사용 완료 초안 수정 409 DRAFT_ALREADY_USED
  await app.request(NATIVE_PREFIX + '/turn', { body: { text: '매주 고객 견적 답장을 작성해요' } });
  const ref = await app.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'refresh' } });
  const p = ref.data.catalyst.proposals[0];
  const a1 = await app.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'accept', proposal_id: p.proposal_id, branch_id: p.branches[0].branch_id } });
  const a2 = await app.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'accept', proposal_id: p.proposal_id, branch_id: p.branches[0].branch_id } });
  assert.equal(a2.status, 200);
  assert.equal(a2.data.reused, true, 'GD12: 같은 갈래 재수락은 정본 초안 재사용');
  assert.equal(a2.data.draft.draft_id, a1.data.draft.draft_id);
  assert.equal(a2.data.catalyst.funnel.accepted, 1, 'GD12: 중복 수락 이벤트 없음');
  assert.equal((await app.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'mark_used', proposal_id: p.proposal_id, draft_id: a1.data.draft.draft_id } })).status, 200);
  const editAfterUsed = await app.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'edit', proposal_id: p.proposal_id, draft_id: a1.data.draft.draft_id, edited_text: '사용 뒤 수정 시도' } });
  assert.equal(editAfterUsed.status, 409);
  assert.equal(editAfterUsed.data.error.code, 'DRAFT_ALREADY_USED');
  // GA18 · GC25 · CC6: 금지선 추가 후 해당 주제 제안이 /state에서 무조건 숨겨지고 수락도 409 FORBIDDEN_TOPIC_BLOCKED로 차단된다
  const fGa18 = await fixture(t);
  const appGa18 = fGa18.native(ALICE);
  await appGa18.request(NATIVE_PREFIX + '/turn', { body: { text: '매주 고객 견적 답장을 작성해요' } });
  const refGa18 = await appGa18.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'refresh' } });
  assert.ok(refGa18.data.catalyst.proposals.length >= 1, 'GA18 검증용 제안이 최소 1건 생성돼야 한다');
  const targetProp = refGa18.data.catalyst.proposals[0];
  const blockWord = targetProp.title.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/u).find(w => [...w].length >= 2) || '견적';
  assert.equal((await appGa18.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_voice_action', intent: 'permanent_topic_block', decision: 'confirm', text: `${blockWord} 얘기 다시는 묻지 마` } })).status, 200);
  const stateAfterBlock = await appGa18.request(NATIVE_PREFIX + '/state');
  assert.ok(!stateAfterBlock.data.catalyst.proposals.some(x => x.proposal_id === targetProp.proposal_id), 'GA18: 차단 주제 제안은 /state에서 숨겨진다');
  const blockedAcc = await appGa18.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'accept', proposal_id: targetProp.proposal_id, branch_id: targetProp.branches[0].branch_id } });
  assert.equal(blockedAcc.status, 409);
  assert.equal(blockedAcc.data.error.code, 'FORBIDDEN_TOPIC_BLOCKED');
  // GD3 · GD5: T2 서버에서 미성년 안전 트랙은 가족 사생활 · 건강 차단, 성인은 sensitive_raw 태깅
  const fT2 = await fixture(t, { trialTier: 'T2' });
  const appT2 = fT2.native(ALICE);
  const minorBlock = await appT2.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_voice_action', intent: 'permanent_topic_block', decision: 'confirm', text: '부모님 이혼 얘기 다시는 묻지 마' } });
  assert.equal(minorBlock.status, 400);
  assert.equal(minorBlock.data.error.code, 'SENSITIVE_RAW_BLOCKED_MINOR');
  const minorHealthBlock = await appT2.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_voice_action', intent: 'permanent_topic_block', decision: 'confirm', text: '당뇨 얘기 다시는 묻지 마' } });
  assert.equal(minorHealthBlock.status, 400);
  assert.equal(minorHealthBlock.data.error.code, 'SENSITIVE_RAW_BLOCKED_MINOR');
  assert.equal((await appT2.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_adult' } })).status, 200);
  const adultHealthBlock = await appT2.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_voice_action', intent: 'permanent_topic_block', decision: 'confirm', text: '당뇨 얘기 다시는 묻지 마' } });
  assert.equal(adultHealthBlock.status, 200);
  const syncT2 = await appT2.request('/api/native/solio/motif/sync?compartment=personal');
  const blockedEv = syncT2.data.bundle.events.find(ev => ev.kind === 'topic_blocked');
  assert.equal(blockedEv?.sensitivity_tag, 'sensitive_raw', 'GD3: T2 건강 원사실 topic_blocked는 sensitive_raw로 태깅');
});

test('ship-review 백엔드 회귀(GC1~GC15 · GC20 · CC8): 유예/취소 저널 · MCP 잠금 · /sync 동결 차단 · CAS/패킷 동기화 · E2E 교육 파기 · 손상 예산 fail-closed', { timeout: 60_000 }, async t => {
  const f = await fixture(t, { ai: true, aiFetch: async () => Response.json({ choices: [{ message: { content: '알겠습니다. 깔끔히 정리해 드릴게요.' } }] }) });
  const app = f.native(ALICE);

  // GC20: 기존 패킷('짧고 간결하게')이 있는 칸에 3단계로 선호를 저장하면 낡은 패킷을 비워 MCP 브리프가 옛 선호를 새 판 번호로 반환하지 않는다
  await f.seed(ALICE, []);
  const syncInit = await app.request('/api/native/solio/motif/sync?compartment=personal');
  const pktBundle = {
    meta: { subject_id: ALICE, memory_version: 2 },
    events: [{ id: 'p-old', ts: '2026-12-08T02:00:00.000Z', kind: 'core_declared', subject_id: ALICE, compartment_id: 'personal', sensitivity_tag: 'daily_taste', wipe_epoch: 0, payload: { slot_key: 'answer_length', value: '짧고 간결하게' } }],
    packets: { work_biz: { memory_version: 2, wipe_epoch: 0, expires_at: '2026-12-30T00:00:00.000Z', items: [{ event_id: 'p-old', kind: 'preference', layer: 'universal_core', text: '짧고 간결하게' }] } },
  };
  assert.equal((await app.request('/api/native/solio/motif/sync', { body: { compartmentId: 'personal', expectedRevision: syncInit.data.revision, wipeEpoch: 0, confirmSeq: 0, memoryVersion: 2, mode: 'server_encrypted', bundle: pktBundle } })).status, 200);
  const tokRes = await app.request('/api/native/solio/motif/mcp-token', { body: { action: 'issue', compartmentId: 'personal', label: 'gemini_web' } });
  const mcpSecret = tokRes.data.token.clientSecret;
  const callBrief = () => app.request('/api/native/solio/motif/mcp', {
    headers: { Authorization: `Bearer ${mcpSecret}` },
    body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_motif_brief', arguments: { intent_enum: 'work_biz', task_summary: '회의 정리' } } },
  });
  assert.match(JSON.stringify((await callBrief()).data), /짧고 간결하게/);
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_voice_action', intent: 'overwrite_core_declaration', decision: 'confirm', text: '이제부터 자세히 풀어서 설명해 줘' } })).status, 200);
  const afterPrefBrief = await callBrief();
  assert.doesNotMatch(JSON.stringify(afterPrefBrief.data), /짧고 간결하게/, 'GC20: 3단계 선호 변경 후 MCP가 옛 선호를 내보내지 않는다');

  // GC1 · GC3 · GC15 · GC2: 삭제 유예 중 기존 /wipe 409 · MCP 잠금 · 만료 후 취소 거절 · 취소 저널로 백업 부활 차단
  const w1 = randomUUID();
  const req1 = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'request', wipe_id: w1 } });
  assert.equal(req1.status, 200);
  const mcpDuringGrace = await callBrief();
  assert.equal(mcpDuringGrace.data.result.structuredContent.code, 'MOTIF_LOCKED', 'GC3: 3단계 유예 중 MCP 잠금');
  const curSync = await app.request('/api/native/solio/motif/sync?compartment=personal');
  const earlyLegacyWipe = await app.request('/api/native/solio/motif/wipe', { body: { compartmentId: 'personal', expectedRevision: curSync.data.revision, targetWipeEpoch: 1, wipeId: w1 } });
  assert.equal(earlyLegacyWipe.status, 409, JSON.stringify(earlyLegacyWipe.data));
  assert.equal(earlyLegacyWipe.data.error.code, 'WIPE_GRACE_ACTIVE', 'GC1: 기존 /wipe도 30초 유예 중 조기 파기 차단');
  // 백업 스냅샷(유예 중 행) 저장 → 취소 → 백업 행 복원 → /state에서 유예 제거 및 확정 불가(GC2)
  const pendingRowBackup = f.store.db.prepare('SELECT id, body FROM documents WHERE kind=?').get(SOLIO_MOTIF_KINDS.sync);
  assert.equal((await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'cancel', wipe_id: w1 } })).status, 200);
  f.store.db.prepare('UPDATE documents SET body=? WHERE kind=? AND id=?').run(pendingRowBackup.body, SOLIO_MOTIF_KINDS.sync, pendingRowBackup.id);
  const stateAfterRestore = await app.request(NATIVE_PREFIX + '/state');
  assert.equal(stateAfterRestore.data.pending_wipe, null, 'GC2: 취소 저널이 백업 복원된 pendingWipe를 걷어낸다');
  f.tick(30_001);
  const finCancelled = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'finalize', wipe_id: w1 } });
  assert.equal(finCancelled.status, 409);
  assert.equal(finCancelled.data.error.code, 'NO_PENDING_WIPE');
  // GC15: 유예 만료 뒤 지연 취소는 WIPE_GRACE_EXPIRED로 거절
  const w2 = randomUUID();
  assert.equal((await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'request', wipe_id: w2 } })).status, 200);
  f.tick(30_001);
  const lateCancel = await app.request(NATIVE_PREFIX + '/wipe', { body: { action: 'cancel', wipe_id: w2 } });
  assert.equal(lateCancel.status, 409, JSON.stringify(lateCancel.data));
  assert.equal(lateCancel.data.error.code, 'WIPE_GRACE_EXPIRED');

  // GC11: 3단계 주간 카드 확정 시 행의 confirmSeq · cardCheckpointId가 갱신돼 옛 confirmSeq /sync 덮어쓰기가 막힌다
  const fCas = await fixture(t);
  const appCas = fCas.native(ALICE);
  await fCas.seed(ALICE, slowSignals(ALICE));
  const stCas = await appCas.request(NATIVE_PREFIX + '/state');
  const card = stCas.data.weekly_card;
  assert.ok(card?.needed);
  assert.equal((await appCas.request(NATIVE_PREFIX + '/action', { body: { type: 'weekly_card', decision: 'keep', wipe_epoch: card.wipe_epoch, confirm_seq: card.confirm_seq, card_checkpoint_id: card.card_checkpoint_id } })).status, 200);
  const syncAfterKeep = await appCas.request('/api/native/solio/motif/sync?compartment=personal');
  assert.equal(syncAfterKeep.data.confirmSeq, 1, 'GC11: 주간 카드 확정 후 confirmSeq=1');
  assert.ok(syncAfterKeep.data.cardCheckpointId && syncAfterKeep.data.cardCheckpointId !== card.card_checkpoint_id);
  const stalePush = await appCas.request('/api/native/solio/motif/sync', { body: { compartmentId: 'personal', expectedRevision: syncAfterKeep.data.revision, wipeEpoch: 0, confirmSeq: 0, memoryVersion: 99, mode: 'server_encrypted', bundle: { meta: { subject_id: ALICE }, events: [], packets: {} } } });
  assert.equal(stalePush.status, 409);
  assert.equal(stalePush.data.error.code, 'CONFIRM_SEQ_STALE');

  // GC12: E2E 전환으로 삭제한 교육 문서를 봉인 해제 후 DB 백업에서 복원해도 즉시 파기된다
  const fEdu = await fixture(t);
  const appEdu = fEdu.native(ALICE);
  assert.equal((await appEdu.request(NATIVE_PREFIX + '/action', { body: { type: 'update_edu_profile', profile: { tutorId: 'yuzu', topikLevel: 4 } } })).status, 200);
  const eduRowBackup = fEdu.store.db.prepare('SELECT id, body FROM documents WHERE kind=?').get(SOLIO_MOTIF_KINDS.phase3Edu);
  await fEdu.seed(ALICE, [], { compartmentId: 'personal', mode: 'client_sealed' });
  const curE2e = await appEdu.request('/api/native/solio/motif/sync?compartment=personal');
  assert.equal((await appEdu.request('/api/native/solio/motif/sync', { body: { compartmentId: 'personal', expectedRevision: curE2e.data.revision, wipeEpoch: 0, confirmSeq: 0, memoryVersion: 5, mode: 'server_encrypted', explicitModeChange: 'disable_e2e', bundle: { meta: { subject_id: ALICE }, events: [], packets: {} } } })).status, 200);
  fEdu.store.db.prepare('INSERT OR REPLACE INTO documents (kind, id, body) VALUES (?, ?, ?)').run(SOLIO_MOTIF_KINDS.phase3Edu, eduRowBackup.id, eduRowBackup.body);
  const eduAfterRestore = await appEdu.request(NATIVE_PREFIX + '/state?vessel=education');
  assert.equal(eduAfterRestore.data.edu.profile.topikLevel, 0, 'GC12: E2E 파기 저널이 복원된 옛 교육 문서를 즉시 파기한다');

  // GC13: 촉매 제안 파기 후 제안 생성 전 DB 행 백업 복원 → 오프라인 초안 수정 업로드 시 저널 purgedProposalIds가 정화한다
  const fProp = await fixture(t);
  const appProp = fProp.native(ALICE);
  const turnSrc = await appProp.request(NATIVE_PREFIX + '/turn', { body: { text: '매주 고객 견적 답장을 작성해요' } });
  const prePropSyncRow = fProp.store.db.prepare('SELECT id, body FROM documents WHERE kind=?').get(SOLIO_MOTIF_KINDS.sync);
  const refProp = await appProp.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'refresh' } });
  const deadPropId = refProp.data.catalyst.proposals[0].proposal_id;
  assert.equal((await appProp.request(NATIVE_PREFIX + '/action', { body: { type: 'undo_receipt', event_ids: turnSrc.data.stored_event_ids } })).status, 200);
  fProp.store.db.prepare('UPDATE documents SET body=? WHERE kind=? AND id=?').run(prePropSyncRow.body, SOLIO_MOTIF_KINDS.sync, prePropSyncRow.id);
  const syncRestored = await appProp.request('/api/native/solio/motif/sync?compartment=personal');
  const lateEditEv = { id: 'offline-late-edit', ts: '2026-12-08T03:05:00.000Z', kind: 'catalyst_draft_edited', subject_id: ALICE, compartment_id: 'personal', sensitivity_tag: 'daily_taste', wipe_epoch: 0, payload: { proposal_id: deadPropId, draft_id: 'd-late', edited_text: '부활금지초안' } };
  const pushLate = await appProp.request('/api/native/solio/motif/sync', { body: { compartmentId: 'personal', expectedRevision: syncRestored.data.revision, wipeEpoch: 0, confirmSeq: 0, memoryVersion: 10, mode: 'server_encrypted', bundle: { meta: { subject_id: ALICE }, events: [lateEditEv], packets: {} } } });
  assert.equal(pushLate.status, 200);
  const afterLate = await appProp.request('/api/native/solio/motif/sync?compartment=personal');
  assert.doesNotMatch(JSON.stringify(afterLate.data.bundle), /부활금지초안/, 'GC13: 저널 purgedProposalIds가 제안 전 백업 복원 뒤 오프라인 수정도 정화한다');

  // GC4 · CC8: 만 14세 확인 대기 + 동결 확정 후 기존 /sync 새 기억 차단 + /state 개인화 미노출
  const fU14 = await fixture(t);
  const appU14 = fU14.native(ALICE);
  await appU14.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로 짧게 답해 줘' } });
  assert.equal((await appU14.request(NATIVE_PREFIX + '/turn', { body: { text: '저 열두 살이에요' } })).data.action, 'under_14_confirm');
  const s1 = await appU14.request('/api/native/solio/motif/sync?compartment=personal');
  const pushPending = await appU14.request('/api/native/solio/motif/sync', { body: { compartmentId: 'personal', expectedRevision: s1.data.revision, wipeEpoch: 0, confirmSeq: 0, memoryVersion: 9, mode: 'server_encrypted', bundle: { meta: s1.data.bundle.meta, events: [...s1.data.bundle.events, { id: 'sneak-1', ts: '2026-12-08T03:01:00.000Z', kind: 'core_declared', subject_id: ALICE, compartment_id: 'personal', wipe_epoch: 0, payload: { slot_key: 'answer_structure', value: '표로 정리' } }], packets: {} } } });
  assert.equal(pushPending.status, 409);
  assert.equal(pushPending.data.error.code, 'MOTIF_LOCKED', 'GC4: 확인 대기 중 /sync 새 기억 차단');
  assert.equal((await appU14.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_under_14' } })).status, 200);
  const s2 = await appU14.request('/api/native/solio/motif/sync?compartment=personal');
  const pushFrozen = await appU14.request('/api/native/solio/motif/sync', { body: { compartmentId: 'personal', expectedRevision: s2.data.revision, wipeEpoch: 0, confirmSeq: 0, memoryVersion: 10, mode: 'server_encrypted', bundle: { meta: s2.data.bundle.meta, events: [...s2.data.bundle.events, { id: 'sneak-2', ts: '2026-12-08T03:02:00.000Z', kind: 'core_declared', subject_id: ALICE, compartment_id: 'personal', wipe_epoch: 0, payload: { slot_key: 'answer_structure', value: '표로 정리' } }], packets: {} } } });
  assert.equal(pushFrozen.status, 409);
  assert.equal(pushFrozen.data.error.code, 'MOTIF_LOCKED', 'GC4: 동결 확정 후 /sync 새 기억 차단');
  const qState = await appU14.request(NATIVE_PREFIX + '/state?vessel=education');
  assert.deepEqual(qState.data.recent_receipts, [], 'CC8: 격리 상태 /state 영수증 비노출');
  assert.equal(qState.data.catalyst, null, 'CC8: 격리 상태 /state 촉매 비노출');
  assert.equal(qState.data.edu, null, 'CC8: 격리 상태 /state 교육 프로필 비노출');

  // GC14: 손상된 예산 문서(spentKrw 문자열)는 0원 초기화가 아니라 fail-closed(하드 상한) 처리한다
  const fBad = await fixture(t, { ai: true, aiFetch: async () => Response.json({ choices: [{ message: { content: '호출되면 안 됨' } }] }) });
  const appBad = fBad.native(ALICE);
  assert.equal((await appBad.request(NATIVE_PREFIX + '/turn', { body: { text: '오늘 회의 안건 정리해 줘' } })).data.llm_used, true);
  const uRow = fBad.store.db.prepare('SELECT id FROM documents WHERE kind=?').get(SOLIO_MOTIF_KINDS.phase3Usage);
  fBad.store.put(SOLIO_MOTIF_KINDS.phase3Usage, uRow.id, { v: 1, month: '2026-12', spentKrw: '5000', calls: 1 });
  const badTurn = await appBad.request(NATIVE_PREFIX + '/turn', { body: { text: '다음 안건 정리해 줘' } });
  assert.equal(badTurn.data.llm_used, false, 'GC14: 손상 예산 문서는 외부 LLM 미호출');
  assert.equal(fBad.aiCalls.length, 1);
});

test('ship-review 음성/LLM/안전 회귀(GC5~GC10 · GC17~GC19 · GC21~GC24 · CC1 · CC3): 비밀값 차단 · 미성년 영구 잠금 · TOCTOU · 1글자 조사 · 탐색 상한 · 부정 선호', { timeout: 60_000 }, async t => {
  // GC5 · GC6 · GC7 · GC17 · CC1 · GC21 · GC22 · GC23 · GC24 · CC3
  const f = await fixture(t, { ai: true, aiFetch: async () => Response.json({ choices: [{ message: { content: '일반 과업 답변입니다.' } }] }) });
  const app = f.native(ALICE);

  // GC5: 비밀번호 포함 발화는 외부 LLM 미호출
  const secretTurn = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '로그인 안내 문구 써 줘. 임시 비밀번호는 Abc1234! 야' } });
  assert.equal(secretTurn.data.llm_used, false);
  assert.ok(secretTurn.data.llm_block_reasons.includes('secret_or_pii_in_text'));
  assert.equal(f.aiCalls.length, 0);

  // GC21: 과의존 감속 턴은 외부 LLM이 감속 안내를 덮지 못한다
  const overDepTurn = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '너밖에 없어. 오늘 할 일을 알려 줘' } });
  assert.equal(overDepTurn.data.llm_used, false);
  assert.match(overDepTurn.data.reply_text, /주변|함께/);
  assert.equal(f.aiCalls.length, 0);

  // GC17 · CC1: 이번만 대화에서 만 14세 미만 단서는 choices 미반환 · 저장 0건
  const ephU14 = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '저 열두 살이에요', ephemeral: true } });
  assert.equal(ephU14.data.action, 'under_14_confirm');
  assert.equal(ephU14.data.choices, null);
  assert.deepEqual(ephU14.data.stored_event_ids, []);

  // GC6: 동생 나이가 같은 문장에 있어도 본인 만 14세 미만 감지
  const sibU14 = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '저는 열두 살인데 동생은 아홉 살이에요. 앞으로 짧게 답해 줘', ephemeral: true } });
  assert.equal(sibU14.data.action, 'under_14_confirm');
  assert.equal(sibU14.data.llm_used, false);

  // GC24 · CC3: 부정 선호('짧게 답하지 말고 자세히 설명해 줘') · '지원해' 오탐 방지
  const noCue = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '회사에 지원해 보려는데 자기소개서 짧게 써 줘' } });
  assert.equal(noCue.data.memory_receipt, null, 'CC3: 지원해는 선호 단서로 오탐하지 않는다');
  const negPref = await app.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로는 짧게 답하지 말고 자세히 설명해 줘' } });
  const syncAfterNeg = await app.request('/api/native/solio/motif/sync?compartment=personal');
  const lenEv = syncAfterNeg.data.bundle.events.find(ev => ev.kind === 'core_declared' && ev.payload?.slot_key === 'answer_length');
  assert.equal(lenEv?.payload?.value, '자세히 풀어서', 'GC24: 부정된 짧게 대신 자세히 풀어서 저장');

  // GC22: 같은 요청 4연속 시 탐색 질문은 10턴 2회 · 비연속 상한 + 중복 question_id 0건
  const fExp = await fixture(t);
  const appExp = fExp.native(ALICE);
  const expQids = [];
  for (let i = 0; i < 4; i++) {
    const r = await appExp.request(NATIVE_PREFIX + '/turn', { body: { text: '오늘 할 일을 정리해 줘' } });
    if (r.data.explore?.question_id) expQids.push(r.data.explore.question_id);
  }
  assert.ok(expQids.length <= 2, `GC22: 4턴 중 탐색 2회 이하(${expQids.length})`);
  assert.equal(new Set(expQids).size, expQids.length, 'GC22: 같은 질문 중복 0건');

  // GC7: 14~18세 본인 단서 감지 후 다음 일반 턴도 영구 안전 트랙 유지 + 외부 LLM 0회
  const fMinor = await fixture(t, { ai: true, aiFetch: async () => Response.json({ choices: [{ message: { content: '차단돼야 함' } }] }) });
  const appMinor = fMinor.native(ALICE);
  const m1 = await appMinor.request(NATIVE_PREFIX + '/turn', { body: { text: '저 열다섯 살이에요' } });
  assert.equal(m1.data.minor_safe_track, true);
  assert.equal(m1.data.llm_used, false);
  const stMinor = await appMinor.request(NATIVE_PREFIX + '/state');
  assert.equal(stMinor.data.age_status, 'minor_14_18');
  assert.equal(stMinor.data.safety_flags?.minor_relocked, true);
  const m2 = await appMinor.request(NATIVE_PREFIX + '/turn', { body: { text: '오늘 공부 계획 정리해 줘' } });
  assert.equal(m2.data.llm_used, false, 'GC7: 다음 턴도 외부 LLM 0회');
  assert.equal(fMinor.aiCalls.length, 0);

  // GC8 · GC9 · GC23: T2에서 일회성 금지선 미저장 · 건강 반복 과업 sensitive_raw 태깅 · 미성년 촉매 초안 건강 수정 차단
  const fT2 = await fixture(t, { trialTier: 'T2' });
  const appT2 = fT2.native(ALICE);
  await appT2.request(NATIVE_PREFIX + '/turn', { body: { text: '매주 고객 견적 답장을 작성해요' } });
  const refM = await appT2.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'refresh' } });
  const accM = await appT2.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'accept', proposal_id: refM.data.catalyst.proposals[0].proposal_id, branch_id: refM.data.catalyst.proposals[0].branches[0].branch_id } });
  const badMinorEdit = await appT2.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'edit', proposal_id: refM.data.catalyst.proposals[0].proposal_id, draft_id: accM.data.draft.draft_id, edited_text: '당뇨 때문에 일정을 바꿉니다.' } });
  assert.equal(badMinorEdit.status, 400);
  assert.equal(badMinorEdit.data.error.code, 'SENSITIVE_RAW_BLOCKED_MINOR', 'GC9: 미성년 안전 트랙 건강 초안 수정 차단');
  // 성인 확인 뒤 GC23 · GC8 · GC19 확인(GC8은 빈 recurring_tasks의 성인 계정 BOB으로 덮어쓰기 없이 바로 저장 검증)
  assert.equal((await appT2.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_adult' } })).status, 200);
  await appT2.request(NATIVE_PREFIX + '/turn', { body: { text: '이번만 정치 얘기는 먼저 꺼내지 마' } });
  const syncT2 = await appT2.request('/api/native/solio/motif/sync?compartment=personal');
  assert.ok(!syncT2.data.bundle.events.some(ev => ev.kind === 'core_declared' && ev.payload?.slot_key === 'forbid_list'), 'GC23: 이번만 금지선은 영구 저장 안 됨');
  const bobT2 = fT2.native(BOB);
  assert.equal((await bobT2.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_adult' } })).status, 200);
  await bobT2.request(NATIVE_PREFIX + '/turn', { body: { text: '매주 당뇨 기록을 정리해요' } });
  const syncBobT2 = await bobT2.request('/api/native/solio/motif/sync?compartment=personal');
  const recHealth = syncBobT2.data.bundle.events.find(ev => ev.kind === 'core_declared' && ev.payload?.slot_key === 'recurring_tasks' && /당뇨/.test(ev.payload?.value || ''));
  assert.equal(recHealth?.sensitivity_tag, 'sensitive_raw', 'GC8: 건강 반복 과업은 sensitive_raw 태깅');
  // GC19: 수정 본문에 차단 주제가 들어가면 /state 활성 초안에서 숨기고 mark_used도 차단
  assert.equal((await appT2.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'edit', proposal_id: refM.data.catalyst.proposals[0].proposal_id, draft_id: accM.data.draft.draft_id, edited_text: '이직 일정을 정리합니다.' } })).status, 200);
  assert.equal((await appT2.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_voice_action', intent: 'permanent_topic_block', decision: 'confirm', text: '이직 얘기 다시는 묻지 마' } })).status, 200);
  const stAfterHide = await appT2.request(NATIVE_PREFIX + '/state');
  assert.ok(!stAfterHide.data.catalyst.active_drafts.some(d => d.draft_id === accM.data.draft.draft_id), 'GC19: 차단 주제 포함 수정 초안 숨김');
  const useBlocked = await appT2.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'mark_used', proposal_id: refM.data.catalyst.proposals[0].proposal_id, draft_id: accM.data.draft.draft_id } });
  assert.equal(useBlocked.status, 409);
  assert.equal(useBlocked.data.error.code, 'FORBIDDEN_TOPIC_BLOCKED');

  // GC18: 한 글자 차단 주제 조사('돈으로') 차단 · 무관 명사('돈가스') 통과
  assert.equal(postCheckLlmOutput('돈으로 해결할 수 있는 일부터 나눠 보세요.', { blockedTopics: ['user>돈'] }).ok, false, 'GC18: 돈으로 차단');
  assert.equal(postCheckLlmOutput('점심으로 돈가스를 드셔 보세요.', { blockedTopics: ['user>돈'] }).ok, true, 'GC18: 돈가스 통과');

  // GC10: 외부 LLM 응답 대기 중 다른 요청이 원장 revision을 바꾸면 이전 판정 저장을 409 STATE_CHANGED_RETRY로 막는다
  const gate = defer(), entered = defer();
  let calls = 0;
  const fRace = await fixture(t, { ai: true, aiFetch: async () => {
    calls += 1;
    if (calls === 1) { entered.resolve(); await gate.promise; }
    return Response.json({ choices: [{ message: { content: '알겠습니다.' } }] });
  } });
  const appRace = fRace.native(ALICE);
  const slow1 = appRace.request(NATIVE_PREFIX + '/turn', { body: { text: '앞으로 짧게 답해 줘' } });
  await entered.promise;
  const fast2 = await appRace.request(NATIVE_PREFIX + '/turn', { body: { text: '이제부터 자세히 설명해 줘' } });
  assert.equal(fast2.status, 200);
  gate.resolve();
  const slowRes = await slow1;
  assert.equal(slowRes.status, 409, JSON.stringify(slowRes.data));
  assert.equal(slowRes.data.error.code, 'STATE_CHANGED_RETRY', 'GC10: 대기 중 revision 변경 시 덮어쓰기 차단');
});

test('웹 1길 화면(/motif/): 첫 로딩 흑백 바닥선과 AI 답변 대기 말풍선 마감', () => {
  const dir = new URL('./public/motif/', import.meta.url);
  const html = readFileSync(new URL('index.html', dir), 'utf8');
  const css = readFileSync(new URL('style.css', dir), 'utf8');
  const js = readFileSync(new URL('app.js', dir), 'utf8');
  // 첫 로딩: 상태 알림 역할과 확정 문구 원문 유지, 상시 마운트된 답변 대기 라이브 영역 포함
  assert.match(html, /<section class="boot" id="boot" role="status" aria-live="polite">\s*<p class="boot-line">모티프를 불러오는 중입니다\.<\/p>\s*<\/section>/);
  assert.match(html, /<p class="sr-only" id="turnStatus" role="status" aria-live="polite"><\/p>/);
  // 다크와 라이트 순수 흑백 레일 변수
  assert.match(css, /:root \{[^}]*--boot-rail-track: rgba\(255, 255, 255, \.18\);[^}]*--boot-rail-beam: #FFFFFF;/);
  assert.match(css, /:root\[data-theme="light"\] \{[^}]*--boot-rail-track: rgba\(0, 0, 0, \.14\);[^}]*--boot-rail-beam: #000000;/);
  // 대문자 서명과 1px 로딩 레일(재시도 버튼이 들어오면 빠진다)
  assert.match(css, /\.boot::before \{[^}]*content: "SYNK MOTIF";[^}]*color: var\(--boot-rail-beam\);/);
  assert.match(css, /\.boot:not\(:has\(button\)\)::after \{[^}]*height: 1px;[^}]*animation: motif-load-sweep [^}]*\}/);
  assert.match(css, /@keyframes motif-load-sweep \{/);
  // 세션 가림막은 고정 위치를 유지한다(app.js cssVeilActive 검사)
  assert.match(css, /body\.session-masked #boot \{[^}]*position: fixed;/);
  assert.match(js, /position === 'fixed'/);
  // 대기 말풍선(비문자 대비 3:1 이상 유지 및 고대비 모드 대응)
  assert.match(css, /\.bubble-thinking \{[^}]*min-width: 96px;/);
  assert.match(css, /\.thinking-dots \{[^}]*display: inline-flex;/);
  assert.match(css, /\.thinking-dots i \{[^}]*opacity: \.48;[^}]*animation: motif-think /);
  assert.match(css, /@keyframes motif-think \{ 0%, 80%, 100% \{ opacity: \.48; transform: translateY\(0\); \} 40% \{ opacity: 1; transform: translateY\(-2px\); \} \}/);
  // 움직임 줄이기 및 고대비 모드 폴백
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.ok(reduced.length > 0 && css.includes('@media (prefers-reduced-motion: reduce)'));
  assert.match(reduced, /\.boot:not\(:has\(button\)\)::after \{[^}]*background-position: 50% 0;/);
  assert.match(reduced, /\.thinking-dots i \{[^}]*opacity: \.72;/);
  assert.match(css, /@media \(forced-colors: active\) \{[\s\S]*\.boot:not\(:has\(button\)\)::after \{[^}]*CanvasText[\s\S]*\.thinking-dots i \{[^}]*CanvasText/);
  // app.js: 확정 문구, 생성, 상시 라이브 영역 알림 및 finally 정리
  assert.ok(js.includes("thinking: '모티프가 답변을 정리하고 있습니다.',"));
  const start = js.indexOf('async function sendTurn(');
  assert.ok(start > 0);
  const sendTurn = js.slice(start, js.indexOf('\n}\n', start));
  assert.match(sendTurn, /const waitBubble = el\('div', \{ class: 'bubble bubble-motif bubble-thinking', 'aria-hidden': 'true' \}/);
  assert.match(sendTurn, /const statusEl = \$\('turnStatus'\);\s*if \(statusEl\) statusEl\.textContent = UI\.thinking;/);
  assert.match(sendTurn, /stream\.append\(userBubble\);\s*const waitBubble[\s\S]*?stream\.append\(waitBubble\);\s*const statusEl = \$\('turnStatus'\);[\s\S]*?renderComposer\(\);/);
  assert.match(sendTurn, /try \{\s*data = await run\(\(\) => post\('\/turn'[\s\S]*?\} finally \{\s*waitBubble\.remove\(\);\s*if \(statusEl && statusEl\.textContent === UI\.thinking\) statusEl\.textContent = '';\s*\}/);
  assert.equal(/\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write/.test(js), false);
  for (const text of [html, css, js]) {
    assert.equal(text.includes('·') || text.includes('—') || /Claude\s*Code/i.test(text), false);
  }
});

test('split r1 A1: T2 성인 칸의 가족 사생활 초안 수정은 sensitive_raw로 저장한다', async t => {
  const f = await fixture(t, { trialTier: 'T2' });
  const app = f.native(ALICE);
  assert.equal((await app.request(NATIVE_PREFIX + '/action', { body: { type: 'confirm_adult' } })).status, 200);
  await app.request(NATIVE_PREFIX + '/turn', { body: { text: '매주 고객 견적 답장을 작성해요' } });
  const p = (await app.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'refresh' } })).data.catalyst.proposals[0];
  const accepted = await app.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'accept', proposal_id: p.proposal_id, branch_id: p.branches[0].branch_id } });
  const edit = text => app.request(NATIVE_PREFIX + '/catalyst', { body: { action: 'edit', proposal_id: p.proposal_id, draft_id: accepted.data.draft.draft_id, edited_text: text } });
  assert.equal((await edit('부모님 이혼 때문에 답장이 늦었습니다.')).status, 200);
  assert.equal((await edit('답장이 늦어 죄송합니다.')).status, 200);
  const sync = await app.request('/api/native/solio/motif/sync?compartment=personal');
  assert.deepEqual(sync.data.bundle.events.filter(ev => ev.kind === 'catalyst_draft_edited').map(ev => ev.sensitivity_tag), ['sensitive_raw', 'daily_taste']);
});

test('split r1 F1: 통화 표시 뒤의 음수 부호도 금액 부호로 읽어 정답은 통과시키고 출처 없는 금액은 막는다', () => {
  const ok = (reply, userText) => postCheckLlmOutput(reply, { userText }).ok;
  for (const q of ['USD 10에서 USD 35를 빼면 얼마야?', '$10에서 $35를 빼면 얼마야?']) {
    for (const a of ['USD -25입니다.', 'USD −25입니다.', '$-25입니다.', '-$25입니다.', '-25달러입니다.']) assert.equal(ok(a, q), true, `${q} ${a}`);
    for (const a of ['USD 25입니다.', '$25입니다.', '$-999입니다.', 'USD -26입니다.']) assert.equal(ok(a, q), false, `${q} ${a}`);
  }
  assert.equal(ok('KRW -5,000입니다.', 'KRW 10,000에서 KRW 15,000을 빼면 얼마야?'), true);
  assert.equal(ok('잔액은 ₩-5,000입니다.', '오늘 기분이 어때?'), false);
  // 사용자가 적은 음수 금액은 같은 부호로 인용할 때만 허용한다
  assert.equal(ok('말씀하신 ₩-5,000을 기준으로 볼게요.', '잔액이 ₩-5,000이라고 나와'), true);
  assert.equal(ok('말씀하신 KRW -5,000을 기준으로 볼게요.', '잔액이 KRW -5,000이라고 나와'), true);
  assert.equal(ok('말씀하신 ₩5,000을 기준으로 볼게요.', '잔액이 ₩-5,000이라고 나와'), false);
  assert.equal(ok('차액은 $25입니다.', '$35 - $10 계산해 줘'), true);
});

test('split r1 G1: SQLite에만 남은 멱등 문서도 칸 파기 · 연쇄 파기 · 유예 요청 때 함께 무효화한다', () => {
  const KIND = 'solioMotifPhase3Idem';
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE documents (kind TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY(kind,id))');
  const store = {
    db,
    get: (k, id) => { const r = db.prepare('SELECT body FROM documents WHERE kind=? AND id=?').get(k, id); return r ? JSON.parse(r.body) : null; },
    put: (k, id, body) => db.prepare('INSERT INTO documents VALUES (?,?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body').run(k, id, JSON.stringify(body)),
    remove: (k, id) => db.prepare('DELETE FROM documents WHERE kind=? AND id=?').run(k, id),
    removeWhere: () => 0,
  };
  let clock = START;
  // 새로 만든 usage는 메모리가 비어 있어 서버 재기동과 같다
  const boot = () => createPhase3Usage({ store, now: () => clock, iso: () => new Date(clock).toISOString(), keyed: (...a) => a.join('|'), L: { budgetHardKrw: 100 } });
  const doc = extra => ({ v: 1, at: START, fingerprint: 'fp', wipeEpoch: 0, personalWipeEpoch: 0, mode: 'server_encrypted', ageStatus: 'adult', minorRelocked: false, invalidatedByWipe: false,
    hadStoredEvents: false, llmAttempted: false, llmBilled: false, turnCounted: false, sensitiveCompleted: false, summaryMeta: null, ...extra });
  const seed = () => {
    db.exec('DELETE FROM documents');
    store.put(KIND, 'alice:personal:done', doc({ sensitiveCompleted: true, llmAttempted: true }));
    store.put(KIND, 'alice:personal:newer', doc({ sensitiveCompleted: true, wipeEpoch: 1 }));
    store.put(KIND, 'alice:company:done', doc({ sensitiveCompleted: true }));
    store.put(KIND, 'alice2:personal:done', doc({ sensitiveCompleted: true }));
  };
  const invalid = id => store.get(KIND, id)?.invalidatedByWipe;
  clock += 60_000;
  seed();
  boot().clearTurnIdempotency('alice', { compartment: 'personal', wiped: true, wipedEpoch: 1 });
  assert.equal(invalid('alice:personal:done'), true);
  assert.equal(store.get(KIND, 'alice:personal:done').at, START, '보관 기한은 늘어나지 않는다');
  assert.equal(invalid('alice:personal:newer'), false, '파기 뒤 세대의 문서는 그대로 둔다');
  assert.equal(invalid('alice:company:done'), false);
  assert.equal(invalid('alice2:personal:done'), false, '다른 계정은 건드리지 않는다');
  assert.equal(boot().loadIdemDoc('alice:personal:done', clock).invalidatedByWipe, true);

  seed();
  boot().clearTurnIdempotency('alice', { compartment: 'personal', cascadeCompany: true, wiped: true, wipedEpoch: 1, excludeKey: 'alice:personal:done' });
  assert.equal(invalid('alice:company:done'), true);
  assert.equal(invalid('alice:personal:done'), false, 'excludeKey 제외');

  seed();
  boot().clearTurnIdempotency('alice', { compartment: 'personal', pendingWipe: true });
  const reloaded = boot().loadIdemDoc('alice:personal:done', clock);
  assert.equal(reloaded.pendingWipeScrubbed, true, '유예 표식이 재기동 뒤에도 남아 같은 요청을 다시 실행하지 않는다');
  assert.equal(reloaded.llmAttempted, true);

  seed();
  store.put(KIND, 'alice:personal:counted', doc({ turnCounted: true }));
  boot().clearTurnIdempotency('alice');
  assert.equal(store.get(KIND, 'alice:personal:counted'), null, '부작용 없는 표식은 메모리와 같은 규칙으로 지운다');
  assert.equal(store.get(KIND, 'alice:personal:done').sensitiveCompleted, true);
  db.close();
});
