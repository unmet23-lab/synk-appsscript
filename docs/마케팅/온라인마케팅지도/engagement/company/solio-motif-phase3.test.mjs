// SYNK 모티프 3단계 구획 C1 시험: 실제 회사 서버(createCompanyApp) HTTP로 웹 1길 · 네이티브 · phase3Bridge · 30초 유예 삭제 · 외부 LLM 경계를 확인한다.
// 자료는 모두 지어낸 것이다. 외부 패키지 없이 자립 실행된다(격리 회사 배포 QA 포함).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createCompanyApp } from './server.mjs';
import { NATIVE_ENTRY_IDENTITY } from './entry-destinations.mjs';
import { SOLIO_MOTIF_KINDS } from './solio-motif-sync.mjs';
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
      const res = await fetch(f.base + path, { method, redirect: 'manual', headers: { Cookie: this.cookie(), ...(post ? { 'Content-Type': 'application/json', Origin: ORIGIN, 'X-CSRF-Token': this.csrf } : {}), ...headers },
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
  const edu = await app.request(NATIVE_PREFIX + '/action', { body: { type: 'update_edu_profile', profile: { tutorId: 'marin', topikLevel: 2, nativeLang: 'mn' } } });
  assert.equal(edu.status, 200, JSON.stringify(edu.data));
  assert.equal(edu.data.edu.profile.tutorId, 'marin');
  assert.equal(f.count(SOLIO_MOTIF_KINDS.phase3Edu), 1);
  const raw = f.store.db.prepare('SELECT body FROM documents WHERE kind=?').get(SOLIO_MOTIF_KINDS.phase3Edu).body;
  assert.doesNotMatch(raw, /marin|mn/, '교육 문서는 store.encrypt로만 저장한다');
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
  assert.deepEqual(edu.data.edu.tutors.map(x => x.name), ['까몽', '마린', '몽글']);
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
  assert.ok(js.includes(".replace(/\\u00B7/g, '와 ')"), 'Strata label_ko 가운뎃점은 그릴 때만 정제');
  assert.ok(js.includes('window.SpeechRecognition || window.webkitSpeechRecognition'));
});
