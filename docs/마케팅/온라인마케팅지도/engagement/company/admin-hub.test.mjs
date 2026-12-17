import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { mkdtemp, rm, readFile, access } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createCompanyApp } from './server.mjs';
import { parseMemberSearchRequest, parseAccessCodeRequest, readOverviewResponse, readAccessCodeResponse } from './admin-hub.mjs';
import { hash } from './store.mjs';

const PASSWORD = 'fixture-hub-password-2026';
const ADMIN_SYNK_ID = '11111111-1111-4111-8111-111111111111';
const MEMBER_SYNK_ID = '22222222-2222-4222-8222-222222222222';
const STAFF_SYNK_ID = '33333333-3333-4333-8333-333333333333';
const CODE_ID = '44444444-4444-4444-8444-444444444444';
const TOKEN = 'synthetic-hub-access-token';
const here = new URL('./', import.meta.url);

function sampleCentralSummary() {
  const dailySignups = Array.from({ length: 30 }, (_, i) => ({
    date: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
    count: i % 5,
  }));
  return {
    ok: true,
    op: 'summary',
    asOf: '2026-12-08T00:00:00.000Z',
    accounts: { total: 42, active: 39, disabled: 1, deletionRequested: 2, new7d: 6, new30d: 18, active7d: 15, active30d: 28 },
    dailySignups,
    services: {
      world: { users: 20, activeEntitlements: 10, recent7d: 4 },
      mongle: { users: 14, activeEntitlements: 7, recent7d: 3 },
      solio: { users: 9, activeEntitlements: 4, recent7d: 2 },
      path: { users: 6, activeEntitlements: 2, recent7d: 1 },
      lab: { classesActive: 2, learnersActive: 12, teachersActive: 3, pendingInvites: 4 },
    },
    entitlements: { totalActive: 22, activeUsers: 19, bySource: { billing: 8, 'access-code': 9, 'workspace-admin': 3, manual: 2, 'learning-check': 0, other: 0 } },
    accessCodes: { total: 5, active: 3, exhausted: 1, expired: 0, revoked: 1, totalRedemptions: 9 },
  };
}

function sampleDirectoryRows() {
  return [
    {
      id: MEMBER_SYNK_ID,
      name: '한지우',
      loginId: 'jiwoo@example.test',
      status: 'active',
      createdAt: '2026-11-15T04:00:00.000Z',
      lastSeenAt: '2026-12-07T08:00:00.000Z',
      services: ['world', 'mongle'],
      subscriptionBadge: 'paid',
      entitlements: [{ product: 'world', capability: 'practice.plus', source: 'billing', expiresAt: '2027-01-01T00:00:00.000Z' }],
      lab: { learner: false, teacher: false, classCount: 0 },
    },
    {
      id: STAFF_SYNK_ID,
      name: '김민수',
      loginId: 'minsu@example.test',
      status: 'active',
      createdAt: '2026-11-01T04:00:00.000Z',
      lastSeenAt: '2026-12-07T09:00:00.000Z',
      services: ['solio'],
      subscriptionBadge: 'vip',
      entitlements: [{ product: 'platform', capability: 'solio.vip', source: 'access-code', expiresAt: null }],
      lab: { learner: false, teacher: true, classCount: 1 },
    },
  ];
}

function sampleMemberDetail() {
  return {
    ok: true,
    op: 'member.detail',
    account: { id: MEMBER_SYNK_ID, name: '한지우', status: 'active', createdAt: '2026-11-15T04:00:00.000Z', onboardingPurpose: 'learn' },
    logins: [{ email: 'jiwoo@example.test', name: '한지우', createdAt: '2026-11-15T04:00:00.000Z', secretLeak: 'MUST_BE_STRIPPED' }],
    sessions: [{ product: 'world', lastSeenAt: '2026-12-07T08:00:00.000Z', active: true, tokenLeak: 'MUST_BE_STRIPPED' }],
    services: { world: { active: true, stateSaved: true }, mongle: { active: true, saved: true }, solio: { active: false }, path: { active: false }, lab: { classes: [] } },
    entitlements: [{ id: 'ent-1', product: 'world', capability: 'practice.plus', source: 'billing', active: true, createdAt: '2026-11-20T00:00:00.000Z', expiresAt: '2027-01-01T00:00:00.000Z' }],
    accessCodeRedemptions: [{ codeMask: 'WRLD-****-ABCD', service: 'world', tier: 'beta', redeemedAt: '2026-11-18T00:00:00.000Z' }],
    unexpectedSecret: 'MUST_NOT_PASS_THROUGH',
  };
}

async function fixture(t, { centralResponder } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'synk-admin-hub-'));
  let nowMs = Date.parse('2026-12-08T01:00:00.000Z');
  const centralCalls = [];
  const fetcher = async (url, init) => {
    const urlStr = String(url);
    if (urlStr.endsWith('/oauth/token')) {
      return new Response(JSON.stringify({ access_token: TOKEN }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    const body = init?.body ? JSON.parse(init.body) : null;
    centralCalls.push({ url: urlStr, body });
    if (body?.action === 'admin-reauth-claim') {
      return new Response(JSON.stringify({ ok: true, bound: true, loginAt: new Date(nowMs).toISOString() }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (centralResponder) return centralResponder(body, centralCalls.length);
    if (body?.action === 'admin-member-overview') {
      if (body.op === 'summary') return new Response(JSON.stringify(sampleCentralSummary()), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (body.op === 'directory') return new Response(JSON.stringify({ ok: true, op: 'directory', total: 2, page: body.page || 1, pageSize: 25, rows: sampleDirectoryRows() }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      if (body.op === 'member.detail') return new Response(JSON.stringify(sampleMemberDetail()), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (body?.action === 'admin-access-codes') {
      if (body.op === 'codes.list') {
        return new Response(JSON.stringify({
          ok: true, op: 'codes.list', total: 1, page: 1, pageSize: 25,
          counts: { active: 1, exhausted: 0, expired: 0, revoked: 0 },
          rows: [{ codeId: CODE_ID, codeMask: 'SLIO-••••-••••-••••-ABCD', service: 'solio', tier: 'beta', label: '초기 베타', status: 'active', maxUses: 10, usedCount: 1, grantDays: 30, expiresAt: '2027-01-01T00:00:00.000Z', createdAt: '2026-12-01T00:00:00.000Z' }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (body.op === 'code.issue') {
        return new Response(JSON.stringify({
          ok: true, op: 'code.issue', outcome: 'applied', requestId: body.requestId,
          code: 'SLIO-ABCD-EFGH-JKLM-2345',
          item: { codeId: CODE_ID, codeMask: 'SLIO-••••-••••-••••-2345', service: body.service, tier: body.tier, label: body.label, maxUses: body.maxUses, usedCount: 0, grantDays: body.grantDays, status: 'active', expiresAt: '2027-01-01T00:00:00.000Z', createdAt: new Date(nowMs).toISOString() },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (body.op === 'code.revoke') {
        return new Response(JSON.stringify({
          ok: true, op: 'code.revoke', outcome: 'applied', requestId: body.requestId,
          revokedEntitlementCount: body.revokeGrantedEntitlements ? 2 : 0,
          alreadyRevokedEntitlementCount: 0,
          item: { codeId: body.codeId, codeMask: 'SLIO-••••-••••-••••-2345', service: 'solio', tier: 'beta', status: 'revoked', revokedAt: new Date(nowMs).toISOString() },
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (body.op === 'code.redemptions') {
        return new Response(JSON.stringify({
          ok: true, op: 'code.redemptions', total: 1, page: 1, pageSize: 25,
          rows: [{ id: 'rd-1', synkUserId: MEMBER_SYNK_ID, name: '한지우', loginId: 'jiwoo@example.test', redeemedAt: '2026-12-02T00:00:00.000Z', entitlementId: 'ent-1' }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
    }
    return new Response(JSON.stringify({ ok: false, error: { code: 'UNKNOWN' } }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  };
  const verifier = async () => ({ synkUserId: ADMIN_SYNK_ID, expiresAt: nowMs + 3600_000 });
  const app = createCompanyApp({
    dataDir: dir,
    port: 0,
    allowTestHost: true,
    schedule: false,
    publicationLinkSchedule: false,
    publicationPerformanceSchedule: false,
    clock: () => new Date(nowMs).toISOString(),
    synkIdentityConfig: { accountApiUrl: 'https://identity.example.test/functions/v1/synk-account', publishableKey: 'fixture-pub', issuer: 'https://identity.example.test', clientId: 'workspace-browser' },
    synkIdentityVerifier: verifier,
    synkIdentityFetch: fetcher,
    synkIdentityNow: () => nowMs,
    messengerDriveStorage: { active: async () => null, status: async () => ({ provider: 'local' }) },
  });
  const address = await app.start();
  t.after(async () => {
    await app.stop();
    assert.ok(resolve(dir).startsWith(resolve(tmpdir()) + sep));
    await rm(dir, { recursive: true, force: true });
  });

  app.store.put('teams', 'team-a', { id: 'team-a', name: '프로덕트팀', active: true });
  const admin = app.store.createUser({ name: '대표 관리자', email: 'admin@example.test', password: PASSWORD, role: 'admin', teamId: 'team-a' });
  const member = app.store.createUser({ name: '김민수', email: 'minsu@example.test', password: PASSWORD, role: 'member', teamId: 'team-a' });
  app.store.put('users', member.id, { ...member, workspaceProfile: { memberships: [{ company: 'PULSE', role: 'producer' }], duties: ['social'] } });
  app.store.db.prepare('INSERT INTO synk_identity_links (synk_user_id, company_user_id, revision, linked_at) VALUES (?, ?, ?, ?)').run(STAFF_SYNK_ID, member.id, 'rev-1', new Date(nowMs).toISOString());

  // Seed website preregistrations — same email registered for BOTH app-reserve and ai-manual-season1 must count ONCE in totalUniqueEmails (GA3/CA3/A3)
  app.store.put('websiteInquiries', 'wi-1', {
    id: 'wi-1', type: '출시 소식 문의', email: 'same-fan@example.test',
    message: '[SYNK 사전예약]\n관심: 몽글 앱 · SYNK WORLD · 솔리오\n들어온 곳: reserve · 화면 언어 한국어',
    createdAt: new Date(nowMs).toISOString(),
  });
  app.store.put('websiteInquiries', 'wi-2', {
    id: 'wi-2', type: '출시 소식 문의', email: 'SAME-FAN@example.test',
    message: '[AI 매뉴얼 시즌 1 사전예약]\n동의: 출시와 시즌 1 시작 안내 회신(사전예약 안내 v1)\n들어온 곳: ai-manual · 화면 언어 한국어',
    createdAt: new Date(nowMs).toISOString(),
  });

  const base = `http://127.0.0.1:${address.port}`;
  function client() {
    const jar = new Map();
    return {
      jar,
      csrf: '',
      async req(path, { body, method = body === undefined ? 'GET' : 'POST', token, headers = {} } = {}) {
        const h = { Connection: 'close', Cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...headers };
        if (method === 'POST') {
          h.Origin = app.origin;
          h['Content-Type'] = 'application/json';
          if (this.csrf && !('X-CSRF-Token' in h)) h['X-CSRF-Token'] = this.csrf;
        }
        if (token) h.Authorization = 'Bearer ' + token;
        const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
        for (const c of res.headers.getSetCookie()) {
          const [k, v] = c.split(';')[0].split('=');
          if (v) jar.set(k, v); else jar.delete(k);
        }
        const data = await res.json().catch(() => null);
        if (data?.csrfToken) this.csrf = data.csrfToken;
        return { status: res.status, data, headers: res.headers };
      },
      async loginCompany(u = admin) {
        const res = await this.req('/api/login', { body: { email: u.email, password: PASSWORD } });
        assert.equal(res.status, 200);
        return res;
      },
      async linkAndLoginSynk(u = admin) {
        await this.loginCompany(u);
        const ch = await this.req('/api/synk-id/challenge', { body: { action: 'link', currentPassword: PASSWORD, confirm: true } });
        assert.equal(ch.status, 200);
        const ex = await this.req('/api/synk-id/exchange', { token: TOKEN, body: { challenge: ch.data.challenge, confirm: true } });
        assert.equal(ex.status, 200);
        return ex;
      },
      async interactiveSynkLogin() {
        const start = await this.req('/api/synk-id/start', { body: { action: 'login', expectedAccountId: ADMIN_SYNK_ID, returnTo: 'admin' } });
        assert.equal(start.status, 200);
        const stateParam = new URL(start.data.authorizationUrl).searchParams.get('state');
        const back = await this.req(`/api/synk-id/callback?state=${encodeURIComponent(stateParam)}&code=synthetic-oauth-code`);
        assert.equal(back.status, 302);
        const me = await this.req('/api/me');
        assert.equal(me.status, 200);
        return me;
      },
    };
  }
  return { app, admin, member, base, client, centralCalls, advance: ms => { nowMs += ms; }, now: () => nowMs };
}

test('overview enforces admin access, works in company-only mode, and merges central + local data with SYNK ID', async t => {
  const f = await fixture(t);
  const anon = f.client();
  assert.equal((await anon.req('/api/admin/overview')).status, 401);

  const staffClient = f.client();
  await staffClient.loginCompany(f.member);
  assert.equal((await staffClient.req('/api/admin/overview')).status, 403);

  const adminClient = f.client();
  await adminClient.loginCompany(f.admin);
  assert.equal((await adminClient.req('/api/admin/overview', { headers: { 'X-Synk-Demo': '1' } })).status, 403);

  // Company-only admin gets local snapshot + synk-login-required status
  const localOnly = await adminClient.req('/api/admin/overview');
  assert.equal(localOnly.status, 200);
  assert.equal(localOnly.data.centralStatus, 'synk-login-required');
  assert.equal(localOnly.data.central, null);
  assert.equal(localOnly.data.local.staff.total, 2);
  assert.equal(localOnly.data.local.staff.synkLinked, 1);
  // Interest display labels mapped to finalized brand names
  const labels = localOnly.data.local.preregistrations.byInterest.map(r => r.label);
  assert.ok(labels.includes('SYNK HANGUL 365'));
  assert.ok(labels.includes('SYNK LEVEL'));
  assert.ok(labels.includes('SYNK SOLIO'));
  // Deduplicated unique email count across products (1 email registered for both app-reserve and ai-manual-season1 = 1)
  assert.equal(localOnly.data.local.preregistrations.totalUniqueEmails, 1);

  // SYNK ID login merges central summary + local snapshot
  await adminClient.linkAndLoginSynk(f.admin);
  const full = await adminClient.req('/api/admin/overview');
  assert.equal(full.status, 200);
  assert.equal(full.data.centralStatus, 'ok');
  assert.equal(full.data.central.accounts.total, 42);
  assert.equal(full.data.central.dailySignups.length, 30);
  assert.equal(full.data.central.services.world.users, 20);
});

test('overview degrades gracefully when central returns 403 forbidden or 503 unavailable', async t => {
  for (const [status, code, expectedStatus] of [
    [403, 'DIRECTORY_FORBIDDEN', 'forbidden'],
    [503, 'OVERVIEW_UNAVAILABLE', 'unavailable'],
  ]) {
    const f = await fixture(t, {
      centralResponder: () => new Response(JSON.stringify({ ok: false, error: { code } }), { status, headers: { 'Content-Type': 'application/json' } }),
    });
    const c = f.client();
    await c.linkAndLoginSynk(f.admin);
    const res = await c.req('/api/admin/overview');
    assert.equal(res.status, 200);
    assert.equal(res.data.centralStatus, expectedStatus);
    assert.equal(res.data.central, null);
    assert.equal(res.data.local.staff.total, 2);
  }
});

test('member search and detail enrich workspace staff context and strip unexpected fields', async t => {
  const f = await fixture(t);
  const c = f.client();
  await c.loginCompany(f.admin);
  // Legacy company login without SYNK ID is refused
  const noSynk = await c.req('/api/admin/members/search', { body: { q: '' } });
  assert.equal(noSynk.status, 403);
  assert.equal(noSynk.data.code, 'SYNK_LOGIN_REQUIRED');

  await c.linkAndLoginSynk(f.admin);
  // Invalid filter rejected
  assert.equal((await c.req('/api/admin/members/search', { body: { service: 'invalid-service' } })).status, 400);
  assert.throws(() => parseMemberSearchRequest({ unexpected: 1 }), err => err.status === 400);

  const search = await c.req('/api/admin/members/search', { body: { service: 'all', entitlement: 'all', page: 1 } });
  assert.equal(search.status, 200);
  assert.equal(search.data.rows.length, 2);
  const jiwoo = search.data.rows.find(r => r.id === MEMBER_SYNK_ID);
  const minsu = search.data.rows.find(r => r.id === STAFF_SYNK_ID);
  assert.equal(jiwoo.workspace, null);
  assert.equal(minsu.workspace.companyUserId, f.member.id);
  assert.deepEqual(minsu.workspace.companies, ['PULSE']);

  const detail = await c.req('/api/admin/members/detail', { body: { synkUserId: MEMBER_SYNK_ID } });
  assert.equal(detail.status, 200);
  assert.equal(detail.data.account.name, '한지우');
  assert.equal(detail.data.unexpectedSecret, undefined);
  assert.equal(detail.data.logins[0].secretLeak, undefined);
  assert.equal(detail.data.sessions[0].tokenLeak, undefined);
  assert.equal(detail.data.local.bookOrdersCount, 0);
});

test('PULSE admin invites list, issue copyable link, revoke, and reject archived projects', async t => {
  const f = await fixture(t);
  const activeId = randomUUID();
  const archivedId = randomUUID();
  f.app.store.put('clientProjects', activeId, {
    id: activeId, title: '가을 캠페인 영상', clientName: '브랜드A', stage: 'producing', revision: 3,
    ownerId: f.admin.id, teamId: 'team-a', inviteHash: null, inviteRevision: 0, inviteExpiresAt: null,
    messages: [], history: [], deliverables: [], createdAt: new Date(f.now()).toISOString(), updatedAt: new Date(f.now()).toISOString(),
  });
  f.app.store.put('clientProjects', archivedId, {
    id: archivedId, title: '보관 프로젝트', clientName: '브랜드B', stage: 'archived', revision: 1,
    ownerId: f.admin.id, teamId: 'team-a', inviteHash: null, inviteRevision: 0, inviteExpiresAt: null,
    messages: [], history: [], deliverables: [], createdAt: new Date(f.now()).toISOString(), updatedAt: new Date(f.now()).toISOString(),
  });

  const c = f.client();
  await c.loginCompany(f.admin);
  const before = await c.req('/api/admin/invites/pulse');
  assert.equal(before.status, 200);
  assert.equal(before.data.counts.total, 2);
  assert.equal(before.data.counts.closed, 2);
  assert.ok(!JSON.stringify(before.data).includes('inviteHash'));

  // Issue new invite link
  const issued = await c.req(`/api/admin/invites/pulse/${activeId}/issue`, { body: { revision: 3 } });
  assert.equal(issued.status, 200);
  assert.match(issued.data.inviteUrl, /\/pulse-app\/#invite=/);
  assert.equal(issued.data.inviteRevision, 1);

  const afterIssue = await c.req('/api/admin/invites/pulse');
  assert.equal(afterIssue.data.counts.active, 1);
  const activeRow = afterIssue.data.rows.find(r => r.id === activeId);
  assert.equal(activeRow.inviteStatus, 'active');

  // Revoke invite link
  const revoked = await c.req(`/api/admin/invites/pulse/${activeId}/revoke`, { body: { revision: activeRow.revision } });
  assert.equal(revoked.status, 200);
  const afterRevoke = await c.req('/api/admin/invites/pulse');
  assert.equal(afterRevoke.data.counts.active, 0);

  // Archived project refuses issue
  const archivedRes = await c.req(`/api/admin/invites/pulse/${archivedId}/issue`, { body: { revision: 1 } });
  assert.equal(archivedRes.status, 409);
});

test('the offline academy class invite route is gone and never reaches the central server', async t => {
  const f = await fixture(t);
  const c = f.client();
  await c.linkAndLoginSynk(f.admin);

  // 오프라인 학원의 「SYNK LAB 반 초대」 칸은 2026-12-16에 학원과 함께 걷어 냈다.
  const before = f.centralCalls.length;
  const res = await c.req('/api/admin/invites/classroom?status=pending&page=1');
  assert.equal(res.status, 404);
  assert.equal(f.centralCalls.length, before);
});

test('access-codes enforces validation, 15-min reauth, and never stores plaintext code in company audit', async t => {
  const f = await fixture(t);
  const c = f.client();
  await c.linkAndLoginSynk(f.admin);

  // Validation unit checks
  assert.throws(() => parseAccessCodeRequest({ op: 'code.issue', service: 'world', tier: 'beta', maxUses: 1, expiresInDays: 7, grantDays: null, requestId: randomUUID(), confirm: true }), err => err.status === 400);
  assert.throws(() => parseAccessCodeRequest({ op: 'code.issue', service: 'solio', tier: 'beta', maxUses: 1, expiresInDays: 7, grantDays: 30, requestId: randomUUID(), confirm: false }), err => err.code === 'CONFIRM_REQUIRED');

  // Read works even before browser interactive login
  const list = await c.req('/api/admin/access-codes', { body: { op: 'codes.list', service: 'all', tier: 'all', status: 'all', page: 1 } });
  assert.equal(list.status, 200);
  assert.equal(list.data.rows[0].codeMask, 'SLIO-••••-••••-••••-ABCD');

  // Strict response shape checks (GA5/GA6/A5)
  assert.throws(() => readOverviewResponse('directory', 200, { ok: true, op: 'directory', total: 1, rows: [null] }), err => err.status === 503);
  assert.throws(() => readAccessCodeResponse('code.issue', 200, { ok: true, op: 'code.issue' }), err => err.status === 503 && err.code === 'ACCESS_CODES_UNCONFIRMED');

  // Exchange-only session is blocked on writes until interactive browser login
  const preInteractive = await c.req('/api/admin/access-codes', {
    body: { op: 'code.issue', service: 'solio', tier: 'beta', label: 'VIP 초대', maxUses: 5, expiresInDays: 14, grantDays: 30, requestId: randomUUID(), confirm: true },
  });
  assert.equal(preInteractive.status, 409);
  assert.equal(preInteractive.data.code, 'REAUTH_REQUIRED');

  // Fresh interactive browser SYNK session (< 15 min) can issue
  await c.interactiveSynkLogin();
  const reqId = randomUUID();
  const issued = await c.req('/api/admin/access-codes', {
    body: { op: 'code.issue', service: 'solio', tier: 'beta', label: 'VIP 초대', maxUses: 5, expiresInDays: 14, grantDays: 30, requestId: reqId, confirm: true },
  });
  assert.equal(issued.status, 200);
  assert.equal(issued.data.code, 'SLIO-ABCD-EFGH-JKLM-2345');

  // Repeating same requestId deduplicates company audit rows (GA2/A4)
  const retrySame = await c.req('/api/admin/access-codes', {
    body: { op: 'code.issue', service: 'solio', tier: 'beta', label: 'VIP 초대', maxUses: 5, expiresInDays: 14, grantDays: 30, requestId: reqId, confirm: true },
  });
  assert.equal(retrySame.status, 200);
  assert.equal(f.app.store.all('audit').filter(a => a.action === 'admin-access-code-issue' && a.requestId === reqId).length, 1);

  // Plaintext code must NEVER appear in company audit log
  const audits = f.app.store.all('audit');
  const issueAudit = audits.find(a => a.action === 'admin-access-code-issue');
  assert.ok(issueAudit, 'company audit records code issuance');
  assert.ok(!JSON.stringify(audits).includes('SLIO-ABCD-EFGH-JKLM-2345'), 'plaintext access code never written to audit');

  // Revoke works with cascade flag
  const revoked = await c.req('/api/admin/access-codes', {
    body: { op: 'code.revoke', codeId: CODE_ID, reason: '오발급 취소', revokeGrantedEntitlements: true, requestId: randomUUID(), confirm: true },
  });
  assert.equal(revoked.status, 200);
  assert.equal(revoked.data.revokedEntitlementCount, 2);

  // After 16 minutes, write requires reauth (409 REAUTH_REQUIRED), read still works
  f.advance(16 * 60_000);
  const staleIssue = await c.req('/api/admin/access-codes', {
    body: { op: 'code.issue', service: 'solio', tier: 'beta', label: '만료 테스트', maxUses: 1, expiresInDays: 7, grantDays: 7, requestId: randomUUID(), confirm: true },
  });
  assert.equal(staleIssue.status, 409);
  assert.equal(staleIssue.data.code, 'REAUTH_REQUIRED');

  const listAfterStale = await c.req('/api/admin/access-codes', { body: { op: 'codes.list', page: 1 } });
  assert.equal(listAfterStale.status, 200);
});

// 12-16 화면 다시 고리 2 FA1: 걷어 낸 학원만 골랐던 대기 초대는 목록에서 쓸 수 없음으로 보이지만 저장은 대기 중이라 같은 사람의 새 초대를 막는다.
// 관리자가 그 초대를 취소하면 같은 이메일로 남은 회사 초대를 다시 만들 수 있다.
test('a pending invitation of the removed academy can be cancelled so the same person can be invited again', async t => {
  const f = await fixture(t);
  const c = f.client();
  await c.loginCompany(f.admin);
  const body = { id: 'old-lab-pending', email: 'old-lab@example.test', name: '지난 학원 초대', role: 'member', teamId: null, workspaceProfile: { version: 1, memberships: [{ company: 'LAB', role: 'teacher' }], duties: [] }, invitedBy: f.admin.id };
  const code = f.app.store.mint('invite', null, body, 3 * 24 * 60), token = f.app.store.readToken(code, 'invite');
  f.app.store.put('workspaceInvites', body.id, { ...body, status: 'pending', tokenHash: hash(code), createdAt: new Date().toISOString(), expiresAt: token.expiresAt });
  const listed = (await c.req('/api/workspace-invites')).data.invites.find(row => row.id === body.id);
  assert.equal(listed.status, 'retired'); assert.equal(listed.onlyRetiredCompanies, true);
  const again = { email: body.email, name: '다시 초대', role: 'member', teamId: 'team-a', workspaceProfile: { memberships: [{ company: 'PULSE', role: 'producer' }], duties: [] } };
  assert.equal((await c.req('/api/members/invite', { body: again })).status, 409, 'the stored pending invitation still holds the address');
  assert.equal((await c.req('/api/workspace-invites/' + body.id + '/revoke', { body: {} })).status, 200);
  assert.equal((await c.req('/api/members/invite', { body: again })).status, 201);
  const after = (await c.req('/api/workspace-invites')).data.invites;
  assert.equal(after.find(row => row.id === body.id).status, 'revoked');
  assert.ok(after.some(row => row.email === body.email && row.status === 'pending'));
});

test('workspace-access list includes duties and /api/join rejects case-insensitive duplicate email with 409', async t => {
  const f = await fixture(t);
  const c = f.client();
  await c.loginCompany(f.admin);

  // Invite with duties
  const invRes = await c.req('/api/members/invite', {
    body: {
      email: 'newstaff@example.test',
      name: '신규 크루',
      role: 'member',
      teamId: 'team-a',
      workspaceProfile: {
        memberships: [{ company: 'PULSE', role: 'producer' }],
        duties: ['social', 'pages'],
      },
    },
  });
  assert.equal(invRes.status, 201);
  const listed = await c.req('/api/workspace-invites');
  assert.equal(listed.status, 200);
  const pending = listed.data.invites.find(i => i.email === 'newstaff@example.test');
  assert.deepEqual(pending.duties, ['social', 'pages']);

  // Now create a conflicting user with uppercase variant before invite is accepted
  f.app.store.createUser({ name: '먼저 가입된 직원', email: 'NEWSTAFF@example.test', password: PASSWORD, role: 'member', teamId: 'team-a' });

  const anon = f.client();
  const joinRes = await anon.req('/api/join', {
    body: { token: invRes.data.code, name: '중복 가입 시도', password: 'synthetic-join-password-123' },
  });
  assert.equal(joinRes.status, 409);
  assert.match(joinRes.data.error, /이미 등록된 이메일/);
});

test('admin-hub screen renders all 5 tabs, 30-day SVG chart, XSS-safe drawer, inline staff revoke, and passes Docker/static checks', async t => {
  // Static + Docker allowlist check
  for (const rel of ['admin-hub.mjs', 'public/admin-hub.js']) await access(new URL(rel, here));
  const html = await readFile(new URL('public/index.html', here), 'utf8');
  assert.ok(html.includes('<script src="/admin-hub.js"></script>'));
  assert.ok(html.indexOf('/admin-hub.js') < html.indexOf('/app.js'));
  const docker = await readFile(new URL('Dockerfile', here), 'utf8');
  assert.ok(docker.includes('engagement/company/*.mjs'));
  assert.ok(docker.includes('engagement/company/public'));

  const f = await fixture(t);
  const asset = await fetch(`${f.base}/admin-hub.js`);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('content-type') || '', /text\/javascript/);

  // VM screen test
  const escapeHtml = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const modals = [], notices = [], listeners = new Map();
  const state = {
    user: { id: 'admin-1', role: 'admin', name: '대표' },
    synkUserId: ADMIN_SYNK_ID,
    tab: 'admin',
    data: {
      permissions: { manageAdmins: true },
      teams: [{ id: 'team-a', name: '프로덕트팀', active: true }],
      members: [],
      workspaceInvites: [{ id: 'inv-1', email: 'crew@example.test', name: '초대 크루', role: 'member', teamId: 'team-a', status: 'pending', expiresAt: '2026-12-20T00:00:00.000Z', memberships: [{ company: 'PULSE', role: 'producer' }], duties: ['social'] }],
    },
  };
  const ctx = vm.createContext({
    state, console, Intl, URL, URLSearchParams, Date, Math, JSON, Promise, setTimeout, clearTimeout, crypto: globalThis.crypto,
    document: { addEventListener: (k, fn) => { if (!listeners.has(k)) listeners.set(k, []); listeners.get(k).push(fn); }, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, body: {} },
    escape: escapeHtml, icon: () => '', number: v => String(v), roleLabel: r => r === 'admin' ? '관리자' : '실무자',
    isAdmin: () => true, isDemoMode: () => false,
    companyAuthSnapshot: () => ({ userId: 'admin-1' }), companyAuthCurrent: s => s?.userId === 'admin-1',
    modal: (title, subtitle, body) => modals.push({ title, subtitle, body }),
    closeModal: () => modals.push({ closed: true }),
    notify: msg => notices.push(msg),
    api: async () => ({}),
    loadState: async () => {},
    fetch: async () => ({ ok: true, json: async () => ({ reauthNeeded: false }) }),
    location: { origin: 'http://127.0.0.1:4191', assign: () => {} },
    navigator: { clipboard: { writeText: async () => {} } },
  });
  ctx.globalThis = ctx;
  vm.runInContext(readFileSync(new URL('./public/admin-workspace.js', here), 'utf8'), ctx);
  vm.runInContext(readFileSync(new URL('./public/admin-hub.js', here), 'utf8'), ctx);

  // 회사 권한 코드는 거르기 칸과 같은 이름으로 보인다(2026-12-15 부서 이름). 이름표에 없는 값은 그대로 둔다
  assert.equal(vm.runInContext("['SHIFT','PULSE','PATH','모르는 값'].map(adminCompanyName).join(' / ')", ctx), 'ACADEMY (AI 강의) / PULSE (광고 제작) / LIFE (유학 상담) / 모르는 값');
  assert.match(vm.runInContext('adminInviteMembershipSummary(state.data.workspaceInvites[0])', ctx), /<span class="admin-chip company">PULSE \(광고 제작\) producer<\/span>/);
  // 걷어 낸 학원만 골랐던 초대는 「전사 공통 초대」가 아니라 운영을 마친 회사의 초대로, 상태는 쓸 수 없음으로 보이고,
  // 같은 사람을 다시 초대할 수 있게 취소 단추는 남는다(12-16 핵심 검수 GA1, 화면 다시 고리 2 FA1).
  const retiredInvite = { id: 'inv-lab', email: 'old-lab@example.test', name: '지난 학원 초대', role: 'member', teamId: null, status: 'retired', onlyRetiredCompanies: true, createdAt: '2026-12-15T00:00:00.000Z', expiresAt: '2026-12-18T00:00:00.000Z', memberships: [], duties: [] };
  const retiredSummary = vm.runInContext(`adminInviteMembershipSummary(${JSON.stringify(retiredInvite)})`, ctx);
  assert.match(retiredSummary, /운영을 마친 회사/); assert.doesNotMatch(retiredSummary, /전사 공통 초대/);
  vm.runInContext(`globalThis.__adminData = adminState.data; adminState.data = { invitations: [${JSON.stringify(retiredInvite)}], invitationHistoryLimit: 100 };`, ctx);
  const retiredPanel = vm.runInContext('adminInvitationsPanelMarkup([])', ctx);
  vm.runInContext('adminState.data = globalThis.__adminData;', ctx);
  assert.match(retiredPanel, /쓸 수 없음/);
  assert.match(retiredPanel, /data-hub-action="revoke-staff-invite" data-id="inv-lab"/);

  // Seed overview + members + detail (with XSS payload)
  const summary = sampleCentralSummary();
  const local = {
    staff: { total: 5, active: 4, inactive: 1, admins: 1, synkLinked: 3, pendingInvites: 1 },
    pulse: { total: 4, activeProjects: 3, active: 2, expired: 1, closed: 1 },
    books: { total: 6, paid: 4, reserved: 1, pending: 1, refunded: 0, revenueByCurrency: { KRW: 120000, USD: 0, MNT: 0 } },
    preregistrations: { totalUniqueEmails: 30, byInterest: [{ key: 'mongle', label: 'SYNK HANGUL 365', uniqueEmails: 15, records: 16 }], aiManualSeason1: { uniqueEmails: 10, records: 10 }, products: [] },
  };
  vm.runInContext(`adminHub.overview.data = ${JSON.stringify({ central: summary, local, centralStatus: 'ok', synkConnected: true })};`, ctx);

  // 1. Overview section (zero inline style attributes for CSP)
  const overviewHtml = vm.runInContext('adminHubPage()', ctx);
  assert.match(overviewHtml, /SYNK 전체 회원 현황과 서비스별 구독, 초대 코드, 직원 운영을 한곳에서 관리합니다\./);
  assert.ok(!/style="/.test(overviewHtml), 'overview renders zero inline style attributes');
  assert.match(overviewHtml, /전체 계기판/);
  assert.match(overviewHtml, /회원 계기판/);
  assert.match(overviewHtml, /초대 · 코드 센터/);
  assert.match(overviewHtml, /직원 · 권한 관리/);
  assert.doesNotMatch(overviewHtml, /반 관리|반 초대|SYNK LAB|재학생/);
  assert.match(overviewHtml, /운영 · 감사/);
  assert.match(overviewHtml, /<svg[^>]+hub-chart-svg/);
  assert.match(overviewHtml, /<svg[^>]+hub-bar-svg/);
  assert.match(overviewHtml, /SYNK LEVEL/);
  assert.match(overviewHtml, /SYNK HANGUL 365/);

  // 2. Members section + XSS-safe detail drawer
  const xssDetail = {
    ...sampleMemberDetail(),
    account: { ...sampleMemberDetail().account, name: '<script>alert(1)</script>' },
    local: { workspace: null, bookOrdersCount: 2 },
  };
  vm.runInContext(`adminHub.section='members';adminHub.members.data=${JSON.stringify({ total: 2, page: 1, pageSize: 25, rows: sampleDirectoryRows() })};adminHub.members.drawerId='${MEMBER_SYNK_ID}';adminHub.members.detail=${JSON.stringify(xssDetail)};`, ctx);
  const membersHtml = vm.runInContext('adminHubPage()', ctx);
  assert.match(membersHtml, /hub-drawer/);
  assert.match(membersHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.ok(!membersHtml.includes('<script>alert(1)</script>'));
  assert.match(membersHtml, /이용 권한 관리/);

  // 3. Invites section — staff subtab has inline '초대 취소' button
  const pendingInvite = { id: 'inv-1', email: 'crew@example.test', name: '초대 크루', role: 'member', teamId: 'team-a', status: 'pending', expiresAt: '2026-12-20T00:00:00.000Z', memberships: [{ company: 'PULSE', role: 'producer' }], duties: ['social'] };
  vm.runInContext(`adminHub.section='invites';adminHub.invites.tab='staff';adminState.loading=false;adminState.data={members:[],invitations:${JSON.stringify([pendingInvite])},invitationsLimit:100};`, ctx);
  const invitesStaffHtml = vm.runInContext('adminHubPage()', ctx);
  assert.match(invitesStaffHtml, /초대 취소/);
  assert.match(invitesStaffHtml, /data-hub-action="revoke-staff-invite"/);
});
