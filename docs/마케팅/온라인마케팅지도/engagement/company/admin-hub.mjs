// SYNK 통합 관리자 계기판 · 초대 · 이용권 코드 센터 서버 모듈(설계 관리자_통합계기판_설계_20261208.md 5절).
//  · 중앙 synk-account(admin-member-overview · admin-access-codes) 요청/응답 화이트리스트 검증
//  · 회사 로컬 스냅숏(Workspace 직원 · PULSE 프로젝트 초대 · 도서 주문 · 사전예약) 집계
//  · 중앙 회원 목록/상세에 로컬 Workspace 직원 연결 · 도서 주문 정보 보강
import { summarizeWebsiteRegistrations, websiteInquiryRegistration } from './website-inquiry-registration.mjs';
import { workspaceAccess } from './workspace-access.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONTROL = /[\u0000-\u001f\u007f]/;
const CODE = /^[A-Z][A-Z0-9_]{1,63}$/;
export const ACCESS_CODE_DAILY_LIMIT = 100;

export const OVERVIEW_OPS = Object.freeze({
  summary: { write: false },
  directory: { write: false },
  'member.detail': { write: false },
  'classroom.invites': { write: false },
});

export const ACCESS_CODE_OPS = Object.freeze({
  'codes.list': { write: false },
  'code.issue': { write: true },
  'code.revoke': { write: true },
  'code.redemptions': { write: false },
});

const ACCESS_CODE_MESSAGES = Object.freeze({
  INVALID_ACCESS_CODE_REQUEST: '이용권 코드 요청 내용을 확인해 주세요.',
  CONFIRM_REQUIRED: '확인 창에서 직접 확인해 주세요.',
  AUTH_REQUIRED: 'SYNK ID 로그인이 만료되었습니다. 다시 로그인해 주세요.',
  REAUTH_REQUIRED: '코드 발급과 취소는 15분 안에 SYNK ID로 다시 로그인한 세션에서만 진행할 수 있습니다.',
  ACCESS_CODES_FORBIDDEN: '이 SYNK ID에는 이용권 코드를 관리할 권한이 없습니다.',
  DIRECTORY_FORBIDDEN: '이 SYNK ID에는 전사 회원 계기판을 열람할 권한이 없습니다.',
  PRODUCT_FORBIDDEN: 'SYNK ID 권한을 확인해 주세요.',
  SYNK_LOGIN_REQUIRED: 'SYNK ID로 로그인했을 때만 이용할 수 있습니다.',
  CODE_NOT_FOUND: '해당 이용권 코드를 찾지 못했습니다.',
  REQUEST_CONFLICT: '같은 요청 번호로 다른 내용이 이미 처리되었습니다. 창을 닫고 다시 시도해 주세요.',
  DAILY_LIMIT: '오늘 발급할 수 있는 코드 횟수(100건)를 모두 사용했습니다.',
  CONTRACT_UNSUPPORTED: '회사 서버와 SYNK ID 서버의 판이 맞지 않습니다.',
  ACCESS_CODES_UNAVAILABLE: '중앙 이용권 코드 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.',
  ACCESS_CODES_UNCONFIRMED: '반영 여부를 확인하지 못했습니다. 「다시 확인」을 눌러 같은 요청으로 결과를 확인해 주세요.',
  OVERVIEW_UNAVAILABLE: '중앙 회원 서버와 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.',
  ACCOUNT_NOT_FOUND: '해당 SYNK ID 회원을 찾지 못했습니다.',
});

export function hubError(status, code, { retryable = false, message = null, details = null } = {}) {
  const safeCode = CODE.test(code || '') ? code : 'HUB_UNAVAILABLE';
  const err = new Error(message || ACCESS_CODE_MESSAGES[safeCode] || '요청을 처리하지 못했습니다.');
  err.hub = true;
  err.status = status;
  err.code = safeCode;
  if (retryable) err.retryable = true;
  if (details) err.details = details;
  return err;
}

const isObj = v => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const isText = (v, max) => typeof v === 'string' && v.length <= max && !CONTROL.test(v);
const isInt = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max;
const isUuid = v => typeof v === 'string' && UUID.test(v);

export function parseMemberSearchRequest(input) {
  if (!isObj(input)) throw hubError(400, 'INVALID_OVERVIEW_REQUEST', { message: '회원 검색 조건을 확인해 주세요.' });
  const allowed = ['q', 'status', 'service', 'entitlement', 'period', 'page'];
  if (Object.keys(input).some(k => !allowed.includes(k))) throw hubError(400, 'INVALID_OVERVIEW_REQUEST', { message: '회원 검색 조건을 확인해 주세요.' });
  const q = input.q === undefined ? '' : input.q;
  const status = input.status || 'all';
  const service = input.service || 'all';
  const entitlement = input.entitlement || 'all';
  const period = input.period || 'all';
  const page = input.page === undefined ? 1 : input.page;
  if (!isText(q, 160)
    || !['all', 'active', 'disabled', 'deletion-requested'].includes(status)
    || !['all', 'world', 'mongle', 'solio', 'path', 'lab'].includes(service)
    || !['all', 'subscribed', 'paid', 'vip', 'beta', 'granted', 'free'].includes(entitlement)
    || !['all', '7d', '30d'].includes(period)
    || !isInt(page, 1, 10_000)) {
    throw hubError(400, 'INVALID_OVERVIEW_REQUEST', { message: '회원 검색 조건을 확인해 주세요.' });
  }
  return { q: q.trim(), status, service, entitlement, period, page };
}

export function parseMemberDetailRequest(input) {
  if (!isObj(input) || Object.keys(input).some(k => k !== 'synkUserId') || !isUuid(input.synkUserId)) {
    throw hubError(400, 'INVALID_OVERVIEW_REQUEST', { message: '조회할 회원 ID를 확인해 주세요.' });
  }
  return { synkUserId: input.synkUserId.toLowerCase() };
}

export function parseClassroomInvitesQuery(searchParams) {
  for (const key of searchParams.keys()) {
    if (!['status', 'page'].includes(key) || searchParams.getAll(key).length !== 1) {
      throw hubError(400, 'INVALID_OVERVIEW_REQUEST', { message: '조회 조건을 확인해 주세요.' });
    }
  }
  const status = searchParams.get('status') || 'all';
  const pageRaw = searchParams.get('page');
  const page = pageRaw === null ? 1 : Number(pageRaw);
  if (!['all', 'pending', 'claimed', 'revoked', 'expired'].includes(status) || !isInt(page, 1, 1000)) {
    throw hubError(400, 'INVALID_OVERVIEW_REQUEST', { message: '조회 조건을 확인해 주세요.' });
  }
  return { status, page };
}

export function parseAccessCodeRequest(input) {
  if (!isObj(input) || typeof input.op !== 'string' || !Object.hasOwn(ACCESS_CODE_OPS, input.op)) {
    throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST');
  }
  const op = input.op;
  const write = ACCESS_CODE_OPS[op].write;
  if (op === 'codes.list') {
    const allowed = ['op', 'service', 'tier', 'status', 'q', 'page'];
    if (Object.keys(input).some(k => !allowed.includes(k))) throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST');
    const service = input.service || 'all', tier = input.tier || 'all', status = input.status || 'all', q = input.q || '', page = input.page ?? 1;
    if (!['all', 'solio', 'world', 'mongle', 'path'].includes(service) || !['all', 'beta', 'vip'].includes(tier)
      || !['all', 'active', 'exhausted', 'expired', 'revoked'].includes(status) || !isText(q, 80) || !isInt(page, 1, 1000)) {
      throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST');
    }
    return { op, write, payload: { service, tier, status, q: q.trim(), page } };
  }
  if (op === 'code.redemptions') {
    const allowed = ['op', 'codeId', 'page'];
    if (Object.keys(input).some(k => !allowed.includes(k)) || !isUuid(input.codeId)) throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST');
    const page = input.page ?? 1;
    if (!isInt(page, 1, 1000)) throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST');
    return { op, write, payload: { codeId: input.codeId.toLowerCase(), page } };
  }
  if (op === 'code.issue') {
    const allowed = ['op', 'service', 'tier', 'label', 'maxUses', 'expiresInDays', 'grantDays', 'requestId', 'confirm'];
    if (Object.keys(input).some(k => !allowed.includes(k))) throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST');
    if (input.confirm !== true) throw hubError(400, 'CONFIRM_REQUIRED');
    if (!isUuid(input.requestId)) throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST');
    const { service, tier, label = '', maxUses, expiresInDays } = input;
    const grantDays = input.grantDays === '' || input.grantDays === undefined ? null : input.grantDays;
    if (!['solio', 'world', 'mongle', 'path'].includes(service) || !['beta', 'vip'].includes(tier)
      || !isText(label, 120) || !isInt(maxUses, 1, 500) || !isInt(expiresInDays, 1, 365)) {
      throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST');
    }
    const maxGrant = (service === 'world' && tier === 'beta') ? 180 : 365;
    if (service === 'world' && tier === 'beta' && grantDays === null) {
      throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST', { message: '나의 서울 드라마 베타(연습 더하기)는 1~180일 안에서 부여 기간을 지정해야 합니다.' });
    }
    if (grantDays !== null && !isInt(grantDays, 1, maxGrant)) {
      throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST', { message: `부여 이용권 기간은 1~${maxGrant}일 사이로 입력해 주세요.` });
    }
    return { op, write, payload: { service, tier, label: label.trim(), maxUses, expiresInDays, grantDays, requestId: input.requestId.toLowerCase(), confirm: true } };
  }
  if (op === 'code.revoke') {
    const allowed = ['op', 'codeId', 'reason', 'revokeGrantedEntitlements', 'requestId', 'confirm'];
    if (Object.keys(input).some(k => !allowed.includes(k))) throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST');
    if (input.confirm !== true) throw hubError(400, 'CONFIRM_REQUIRED');
    if (!isUuid(input.requestId) || !isUuid(input.codeId)) throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST');
    const reason = input.reason == null ? null : input.reason;
    if (reason !== null && !isText(reason, 160)) throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST');
    const revokeGrantedEntitlements = input.revokeGrantedEntitlements === true;
    return {
      op, write,
      payload: {
        codeId: input.codeId.toLowerCase(),
        reason: reason ? reason.trim() : null,
        revokeGrantedEntitlements,
        requestId: input.requestId.toLowerCase(),
        confirm: true,
      },
    };
  }
  throw hubError(400, 'INVALID_ACCESS_CODE_REQUEST');
}

const safeNum = v => Number.isFinite(Number(v)) ? Number(v) : 0;
const safeIso = v => typeof v === 'string' && v.length <= 40 ? v : null;
const safeStr = (v, max = 200) => typeof v === 'string' ? v.slice(0, max) : '';

function pickAccessCodeItem(raw) {
  if (!isObj(raw) || !isUuid(raw.codeId) || typeof raw.codeMask !== 'string' || typeof raw.service !== 'string' || typeof raw.tier !== 'string') return null;
  return {
    codeId: raw.codeId.toLowerCase(),
    codeMask: safeStr(raw.codeMask, 40),
    service: raw.service,
    tier: raw.tier,
    product: safeStr(raw.product, 40),
    capability: safeStr(raw.capability, 80),
    label: safeStr(raw.label, 120),
    maxUses: safeNum(raw.maxUses),
    usedCount: safeNum(raw.usedCount),
    grantDays: raw.grantDays == null ? null : safeNum(raw.grantDays),
    status: safeStr(raw.status, 24),
    expiresAt: safeIso(raw.expiresAt),
    createdAt: safeIso(raw.createdAt),
    revokedAt: safeIso(raw.revokedAt),
    revokeReason: raw.revokeReason == null ? null : safeStr(raw.revokeReason, 160),
    activeEntitlementCount: safeNum(raw.activeEntitlementCount),
  };
}

export function readOverviewResponse(op, status, data) {
  if (!isObj(data)) throw hubError(503, 'OVERVIEW_UNAVAILABLE', { retryable: true });
  if (status < 200 || status >= 300 || data.ok !== true) {
    const code = isObj(data.error) && CODE.test(data.error.code || '') ? data.error.code : 'OVERVIEW_UNAVAILABLE';
    const mappedStatus = code === 'DIRECTORY_FORBIDDEN' || code === 'PRODUCT_FORBIDDEN' ? 403
      : code === 'AUTH_REQUIRED' ? 401
      : code === 'ACCOUNT_NOT_FOUND' ? 404
      : status >= 400 && status < 500 ? status : 503;
    throw hubError(mappedStatus, code, { retryable: mappedStatus === 503 });
  }
  if (data.op !== op) throw hubError(503, 'OVERVIEW_UNAVAILABLE', { retryable: true });
  if (op === 'summary') {
    if (!isObj(data.accounts) || !Array.isArray(data.dailySignups) || !isObj(data.services) || !isObj(data.entitlements) || !isObj(data.accessCodes)) {
      throw hubError(503, 'OVERVIEW_UNAVAILABLE', { retryable: true });
    }
    const pickSvc = s => isObj(s) ? { users: safeNum(s.users), activeEntitlements: safeNum(s.activeEntitlements), recent7d: safeNum(s.recent7d) } : { users: 0, activeEntitlements: 0, recent7d: 0 };
    const lab = isObj(data.services.lab) ? {
      classesActive: safeNum(data.services.lab.classesActive),
      learnersActive: safeNum(data.services.lab.learnersActive),
      teachersActive: safeNum(data.services.lab.teachersActive),
      pendingInvites: safeNum(data.services.lab.pendingInvites),
    } : { classesActive: 0, learnersActive: 0, teachersActive: 0, pendingInvites: 0 };
    const rawBySource = isObj(data.entitlements.bySource) ? data.entitlements.bySource : {};
    const bySource = {
      billing: safeNum(rawBySource.billing),
      'access-code': safeNum(rawBySource['access-code']),
      'workspace-admin': safeNum(rawBySource['workspace-admin']),
      manual: safeNum(rawBySource.manual),
      'learning-check': safeNum(rawBySource['learning-check']),
      other: safeNum(rawBySource.other),
    };
    return {
      asOf: safeIso(data.asOf),
      accounts: {
        total: safeNum(data.accounts.total),
        active: safeNum(data.accounts.active),
        disabled: safeNum(data.accounts.disabled),
        deletionRequested: safeNum(data.accounts.deletionRequested),
        new7d: safeNum(data.accounts.new7d),
        new30d: safeNum(data.accounts.new30d),
        active7d: safeNum(data.accounts.active7d),
        active30d: safeNum(data.accounts.active30d),
      },
      dailySignups: data.dailySignups
        .filter(d => isObj(d) && typeof d.date === 'string' && ((typeof d.count === 'number' && Number.isFinite(d.count)) || (typeof d.count === 'string' && d.count.trim() !== '' && Number.isFinite(Number(d.count)))))
        .map(d => ({ date: safeStr(d.date, 20), count: safeNum(d.count) })),
      services: {
        world: pickSvc(data.services.world),
        mongle: pickSvc(data.services.mongle),
        solio: pickSvc(data.services.solio),
        path: pickSvc(data.services.path),
        lab,
      },
      entitlements: {
        totalActive: safeNum(data.entitlements.totalActive),
        activeUsers: safeNum(data.entitlements.activeUsers),
        bySource,
      },
      accessCodes: {
        total: safeNum(data.accessCodes.total),
        active: safeNum(data.accessCodes.active),
        exhausted: safeNum(data.accessCodes.exhausted),
        expired: safeNum(data.accessCodes.expired),
        revoked: safeNum(data.accessCodes.revoked),
        totalRedemptions: safeNum(data.accessCodes.totalRedemptions),
      },
    };
  }
  if (op === 'directory') {
    if (!Number.isSafeInteger(data.total) || !Array.isArray(data.rows)) throw hubError(503, 'OVERVIEW_UNAVAILABLE', { retryable: true });
    const rows = [];
    for (const r of data.rows) {
      if (!isObj(r) || !isUuid(r.id)) throw hubError(503, 'OVERVIEW_UNAVAILABLE', { retryable: true });
      const activeEntitlements = Array.isArray(r.activeEntitlements)
        ? r.activeEntitlements.filter(isObj).map(e => ({
          product: safeStr(e.product, 40),
          capability: safeStr(e.capability, 80),
          source: safeStr(e.source, 40),
          validUntil: safeIso(e.validUntil),
        }))
        : [];
      rows.push({
        id: r.id.toLowerCase(),
        name: safeStr(r.name, 120),
        loginId: safeStr(r.loginId, 254),
        status: safeStr(r.status, 32),
        createdAt: safeIso(r.createdAt),
        lastSeenAt: safeIso(r.lastSeenAt),
        services: Array.isArray(r.services) ? r.services.filter(s => ['world', 'mongle', 'solio', 'path', 'lab'].includes(s)) : [],
        subscriptionState: ['paid', 'vip', 'beta', 'granted', 'free'].includes(r.subscriptionState) ? r.subscriptionState : 'free',
        activeEntitlements,
        classCount: safeNum(r.classCount),
      });
    }
    return { total: data.total, page: safeNum(data.page || 1), pageSize: safeNum(data.pageSize || 25), rows };
  }
  if (op === 'member.detail') {
    if (!isObj(data.account) || !isUuid(data.account.id) || !Array.isArray(data.logins) || !Array.isArray(data.sessions) || !isObj(data.services) || !Array.isArray(data.entitlements)) {
      throw hubError(503, 'OVERVIEW_UNAVAILABLE', { retryable: true });
    }
    const sv = data.services;
    const lab = isObj(sv.lab) ? {
      classes: Array.isArray(sv.lab.classes) ? sv.lab.classes.filter(isObj).map(c => ({
        classId: safeStr(c.classId, 40), classKey: safeStr(c.classKey, 64), displayName: safeStr(c.displayName, 120),
        studentCode: c.studentCode == null ? null : safeStr(c.studentCode, 40), active: c.active === true, enrolledAt: safeIso(c.enrolledAt),
      })) : [],
      teacherClasses: Array.isArray(sv.lab.teacherClasses) ? sv.lab.teacherClasses.filter(isObj).map(c => ({
        classId: safeStr(c.classId, 40), classKey: safeStr(c.classKey, 64), displayName: safeStr(c.displayName, 120),
        role: safeStr(c.role, 32), active: c.active === true,
      })) : [],
    } : { classes: [], teacherClasses: [] };
    return {
      account: {
        id: data.account.id.toLowerCase(),
        name: safeStr(data.account.name, 120),
        status: safeStr(data.account.status, 32),
        createdAt: safeIso(data.account.createdAt),
        onboardingPurpose: data.account.onboardingPurpose == null ? null : safeStr(data.account.onboardingPurpose, 64),
      },
      logins: data.logins.filter(isObj).map(l => ({ email: safeStr(l.email, 254), name: safeStr(l.name, 120), createdAt: safeIso(l.createdAt) })),
      sessions: data.sessions.filter(isObj).map(s => ({ product: safeStr(s.product, 40), lastSeenAt: safeIso(s.lastSeenAt), active: s.active === true })),
      services: {
        world: isObj(sv.world) ? { active: sv.world.active === true, runs: safeNum(sv.world.runs), townEntered: sv.world.townEntered === true } : { active: false, runs: 0, townEntered: false },
        mongle: isObj(sv.mongle) ? { active: sv.mongle.active === true, learningEvents: safeNum(sv.mongle.learningEvents) } : { active: false, learningEvents: 0 },
        solio: isObj(sv.solio) ? { active: sv.solio.active === true, posts: safeNum(sv.solio.posts), comments: safeNum(sv.solio.comments) } : { active: false, posts: 0, comments: 0 },
        path: isObj(sv.path) ? { active: sv.path.active === true, resources: Array.isArray(sv.path.resources) ? sv.path.resources.filter(r => typeof r === 'string').slice(0, 20) : [] } : { active: false, resources: [] },
        lab,
      },
      entitlements: data.entitlements.filter(isObj).map(e => ({
        id: safeStr(e.id, 64), product: safeStr(e.product, 40), capability: safeStr(e.capability, 80),
        source: safeStr(e.source, 40), validFrom: safeIso(e.validFrom), validUntil: safeIso(e.validUntil),
        revokedAt: safeIso(e.revokedAt), active: e.active === true,
      })),
      accessCodeRedemptions: Array.isArray(data.accessCodeRedemptions)
        ? data.accessCodeRedemptions.filter(isObj).map(r => ({
          redemptionId: safeStr(r.redemptionId, 64), codeId: safeStr(r.codeId, 64),
          service: safeStr(r.service, 24), tier: safeStr(r.tier, 16),
          codeMask: safeStr(r.codeMask, 40), label: safeStr(r.label, 120),
          redeemedAt: safeIso(r.redeemedAt), validUntil: safeIso(r.validUntil),
          entitlementRevokedAt: safeIso(r.entitlementRevokedAt),
        }))
        : [],
    };
  }
  if (op === 'classroom.invites') {
    if (!Number.isSafeInteger(data.total) || !isObj(data.counts) || !Array.isArray(data.rows)) throw hubError(503, 'OVERVIEW_UNAVAILABLE', { retryable: true });
    const rows = data.rows.map(r => {
      if (!isObj(r)) throw hubError(503, 'OVERVIEW_UNAVAILABLE', { retryable: true });
      return {
        id: safeStr(r.inviteId || r.id, 64),
        classId: safeStr(r.classId, 64),
        classKey: safeStr(r.classKey, 64),
        className: safeStr(r.className, 120),
        studentCode: safeStr(r.studentCode, 40),
        learnerName: safeStr(r.learnerName, 120),
        status: safeStr(r.status, 24),
        createdAt: safeIso(r.createdAt),
        expiresAt: safeIso(r.expiresAt),
        claimedAt: safeIso(r.claimedAt),
        revokedAt: safeIso(r.revokedAt),
      };
    });
    return {
      total: data.total,
      counts: {
        total: safeNum(data.counts.total ?? data.total),
        pending: safeNum(data.counts.pending),
        claimed: safeNum(data.counts.claimed),
        revoked: safeNum(data.counts.revoked),
        expired: safeNum(data.counts.expired),
      },
      page: safeNum(data.page || 1),
      pageSize: safeNum(data.pageSize || 25),
      rows,
    };
  }
  throw hubError(503, 'OVERVIEW_UNAVAILABLE', { retryable: true });
}

export function readAccessCodeResponse(op, status, data) {
  const unavailCode = ACCESS_CODE_OPS[op]?.write ? 'ACCESS_CODES_UNCONFIRMED' : 'ACCESS_CODES_UNAVAILABLE';
  if (!isObj(data)) throw hubError(503, unavailCode, { retryable: true });
  if (status < 200 || status >= 300 || data.ok !== true) {
    const code = isObj(data.error) && CODE.test(data.error.code || '') ? data.error.code : unavailCode;
    const mappedStatus = code === 'REAUTH_REQUIRED' ? 409
      : code === 'ACCESS_CODES_FORBIDDEN' || code === 'PRODUCT_FORBIDDEN' ? 403
      : code === 'AUTH_REQUIRED' ? 401
      : code === 'DAILY_LIMIT' ? 429
      : code === 'CODE_NOT_FOUND' ? 404
      : code === 'REQUEST_CONFLICT' ? 409
      : status >= 400 && status < 500 ? status : 503;
    throw hubError(mappedStatus, mappedStatus === 503 ? unavailCode : code, { retryable: mappedStatus === 503 });
  }
  if (data.op !== op) throw hubError(503, unavailCode, { retryable: true });
  if (op === 'codes.list') {
    if (!Number.isSafeInteger(data.total) || !isObj(data.counts) || !Array.isArray(data.rows)) throw hubError(503, 'ACCESS_CODES_UNAVAILABLE', { retryable: true });
    const rows = data.rows.map(pickAccessCodeItem);
    if (rows.some(r => !r)) throw hubError(503, 'ACCESS_CODES_UNAVAILABLE', { retryable: true });
    return {
      ok: true, op,
      total: data.total,
      counts: {
        active: safeNum(data.counts.active),
        exhausted: safeNum(data.counts.exhausted),
        expired: safeNum(data.counts.expired),
        revoked: safeNum(data.counts.revoked),
      },
      page: safeNum(data.page || 1),
      pageSize: safeNum(data.pageSize || 25),
      rows,
    };
  }
  if (op === 'code.issue') {
    const item = pickAccessCodeItem(data.item);
    const outcome = ['applied', 'duplicate'].includes(data.outcome) ? data.outcome : null;
    if (!item || !outcome) throw hubError(503, unavailCode, { retryable: true });
    const code = data.code == null ? null : (typeof data.code === 'string' && data.code.length <= 64 ? data.code : null);
    if (outcome === 'applied' && !code) throw hubError(503, unavailCode, { retryable: true });
    return {
      ok: true, op,
      requestId: isUuid(data.requestId) ? data.requestId.toLowerCase() : null,
      outcome,
      ...(data.replayed === true ? { replayed: true } : {}),
      code,
      codeMask: item.codeMask,
      item,
    };
  }
  if (op === 'code.revoke') {
    const item = pickAccessCodeItem(data.item);
    const outcome = ['applied', 'duplicate'].includes(data.outcome) ? data.outcome : null;
    if (!item || !outcome) throw hubError(503, unavailCode, { retryable: true });
    return {
      ok: true, op,
      requestId: isUuid(data.requestId) ? data.requestId.toLowerCase() : null,
      outcome,
      ...(data.replayed === true ? { replayed: true } : {}),
      item,
      revokedEntitlementCount: safeNum(data.revokedEntitlementCount),
      alreadyRevokedEntitlementCount: safeNum(data.alreadyRevokedEntitlementCount),
    };
  }
  if (op === 'code.redemptions') {
    if (!Number.isSafeInteger(data.total) || !Array.isArray(data.rows)) throw hubError(503, 'ACCESS_CODES_UNAVAILABLE', { retryable: true });
    const rows = data.rows.map(r => {
      if (!isObj(r) || !isUuid(r.synkUserId)) throw hubError(503, 'ACCESS_CODES_UNAVAILABLE', { retryable: true });
      return {
        redemptionId: safeStr(r.redemptionId, 64),
        synkUserId: r.synkUserId.toLowerCase(),
        name: safeStr(r.name, 120),
        loginId: r.loginId == null ? null : safeStr(r.loginId, 254),
        redeemedAt: safeIso(r.redeemedAt),
        validUntil: safeIso(r.validUntil),
        entitlementActive: r.entitlementActive === true,
        entitlementRevokedAt: safeIso(r.entitlementRevokedAt),
      };
    });
    return {
      ok: true, op,
      codeId: isUuid(data.codeId) ? data.codeId.toLowerCase() : null,
      codeMask: safeStr(data.codeMask, 40),
      total: data.total,
      page: safeNum(data.page || 1),
      pageSize: safeNum(data.pageSize || 25),
      rows,
    };
  }
  throw hubError(503, unavailCode, { retryable: true });
}

const INTEREST_DISPLAY_MAP = Object.freeze({
  '몽글 앱': { key: 'mongle', label: '몽글의 하루' },
  'SYNK WORLD': { key: 'world', label: '나의 서울 드라마' },
  '솔리오': { key: 'solio', label: 'SYNK SOLIO' },
});
const APP_RESERVE_INTEREST_RE = /^(?:\(안 고름\)|(?:몽글 앱|SYNK WORLD|솔리오|한국어|유학|취업)(?: · (?:몽글 앱|SYNK WORLD|솔리오|한국어|유학|취업))*)$/;

// 구판 website-inquiry-registration.mjs(interests 미제공)에서도 앱별 사전예약 관심 집계를 동일 규칙으로 계산한다.
function fallbackAppReserveInterests(inquiries) {
  const tallies = new Map(['몽글 앱', 'SYNK WORLD', '솔리오'].map(label => [label, { label, records: 0, emails: new Set() }]));
  for (const item of inquiries || []) {
    if (item?.status === 'closed') continue;
    const reg = websiteInquiryRegistration(item);
    if (!reg || reg.productId !== 'app-reserve') continue;
    const email = String(item?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) continue;
    const lines = String(item?.message || '').split(/\r?\n/).slice(1);
    let picked = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      if (line.startsWith('궁금한 점:')) break;
      if (line.startsWith('관심:')) {
        const value = line.slice(3).trim();
        if (APP_RESERVE_INTEREST_RE.test(value)) picked = value.split(' · ');
        break;
      }
    }
    for (const label of new Set(picked)) {
      const row = tallies.get(label) || { label, records: 0, emails: new Set() };
      row.records++;
      row.emails.add(email);
      tallies.set(label, row);
    }
  }
  return [...tallies.values()].map(({ label, records, emails }) => ({ label, records, uniqueEmails: emails.size }));
}

export function readPulseInvites(store, clock = () => new Date().toISOString()) {
  const nowMs = Date.parse(clock());
  const users = new Map(store.all('users').map(u => [u.id, u]));
  const projects = store.all('clientProjects');
  const rows = projects.map(p => {
    const expired = Boolean(p.inviteHash && p.inviteExpiresAt && Date.parse(p.inviteExpiresAt) <= nowMs);
    const inviteStatus = p.stage === 'archived' || !p.inviteHash ? 'closed' : expired ? 'expired' : 'active';
    const owner = p.ownerId ? users.get(p.ownerId) : null;
    return {
      id: p.id,
      title: p.title || '이름 없는 프로젝트',
      clientName: p.clientName || '',
      stage: p.stage || 'received',
      revision: Number(p.revision || 0),
      ownerId: p.ownerId || null,
      ownerName: owner?.name || '',
      inviteStatus,
      inviteExpiresAt: p.inviteExpiresAt || null,
      inviteRevision: Number(p.inviteRevision || 0),
      updatedAt: p.updatedAt || p.createdAt || null,
    };
  }).sort((a, b) => {
    const order = { active: 0, expired: 1, closed: 2 };
    return (order[a.inviteStatus] - order[b.inviteStatus]) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  });
  const counts = {
    total: rows.length,
    activeProjects: rows.filter(r => r.stage !== 'archived').length,
    active: rows.filter(r => r.inviteStatus === 'active').length,
    expired: rows.filter(r => r.inviteStatus === 'expired').length,
    closed: rows.filter(r => r.inviteStatus === 'closed').length,
  };
  return { counts, rows };
}

export function readCompanyAdminSnapshot({ store, clock = () => new Date().toISOString(), books = null, workspaceProfiles = null, actor = null }) {
  const nowIso = clock();
  const users = store.all('users');
  const synkLinks = store.db.prepare('SELECT synk_user_id, company_user_id FROM synk_identity_links').all();
  const invites = workspaceProfiles && actor ? workspaceProfiles.list(actor) : [];
  const pendingStaffInvites = invites.filter(i => i.status === 'pending').length;

  const staff = {
    total: users.length,
    active: users.filter(u => u.active).length,
    inactive: users.filter(u => !u.active).length,
    admins: users.filter(u => u.active && u.role === 'admin').length,
    synkLinked: synkLinks.length,
    pendingInvites: pendingStaffInvites,
  };

  const pulse = readPulseInvites(store, clock);

  let bookSummary = { total: 0, paid: 0, reserved: 0, pending: 0, refunded: 0, revenueByCurrency: { KRW: 0, USD: 0, MNT: 0 } };
  if (books && typeof books.adminList === 'function') {
    const list = books.adminList({ now: nowIso });
    const orders = list?.orders || [];
    const revenue = { KRW: 0, USD: 0, MNT: 0 };
    for (const o of orders) {
      if (o.status === 'PAID') {
        const cur = o.currency || 'KRW';
        revenue[cur] = (revenue[cur] || 0) + Number(o.paidAmount || o.amount || 0);
      }
    }
    bookSummary = {
      total: orders.length,
      paid: orders.filter(o => o.status === 'PAID').length,
      reserved: orders.filter(o => o.status === 'RESERVED').length,
      pending: orders.filter(o => o.status === 'PENDING_PAYMENT').length,
      refunded: orders.filter(o => o.status === 'REFUNDED').length,
      revenueByCurrency: revenue,
    };
  }

  const inquiries = store.all('websiteInquiries');
  const regSummary = summarizeWebsiteRegistrations(inquiries);
  const products = regSummary?.products || [];
  const appReserve = products.find(p => p.id === 'app-reserve');
  const bookPre = products.find(p => p.id === 'ai-manual-season1');
  const rawInterests = Array.isArray(appReserve?.interests) ? appReserve.interests : fallbackAppReserveInterests(inquiries);
  const interests = rawInterests.map(item => {
    const mapped = INTEREST_DISPLAY_MAP[item.label] || { key: item.label, label: item.label };
    return { key: mapped.key, label: mapped.label, uniqueEmails: item.uniqueEmails, records: item.records };
  });
  // 상품 간 중복 이메일을 제거한 전사 고유 이메일 수(GA3 · CA3 · A3)
  const uniqueAll = new Set();
  for (const item of inquiries) {
    if (item?.status === 'closed') continue;
    if (!websiteInquiryRegistration(item)) continue;
    const email = String(item.email || '').trim().toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) uniqueAll.add(email);
  }
  const totalUniqueEmails = uniqueAll.size;

  return {
    asOf: nowIso,
    staff,
    pulse: pulse.counts,
    books: bookSummary,
    preregistrations: {
      totalUniqueEmails,
      byInterest: interests,
      aiManualSeason1: bookPre ? { uniqueEmails: bookPre.uniqueEmails, records: bookPre.records } : { uniqueEmails: 0, records: 0 },
      products: products.map(p => ({ id: p.id, label: p.label, uniqueEmails: p.uniqueEmails, records: p.records })),
    },
  };
}

export function enrichDirectoryRows(store, rows) {
  const links = store.db.prepare('SELECT synk_user_id, company_user_id FROM synk_identity_links').all();
  const bySynk = new Map(links.map(l => [String(l.synk_user_id).toLowerCase(), l.company_user_id]));
  const users = new Map(store.all('users').map(u => [u.id, u]));
  return (rows || []).map(row => {
    const companyUserId = bySynk.get(String(row.id || '').toLowerCase()) || null;
    const staffUser = companyUserId ? users.get(companyUserId) : null;
    const access = staffUser ? workspaceAccess(staffUser) : null;
    return {
      ...row,
      workspace: staffUser ? {
        companyUserId: staffUser.id,
        role: staffUser.role,
        active: staffUser.active === true,
        companies: access?.companies || [],
      } : null,
    };
  });
}

export function readLocalMemberContext(store, books, synkUserId, clock = () => new Date().toISOString()) {
  const normalized = String(synkUserId || '').toLowerCase();
  const link = store.db.prepare('SELECT company_user_id, linked_at FROM synk_identity_links WHERE lower(synk_user_id)=?').get(normalized);
  const staffUser = link ? store.get('users', link.company_user_id) : null;
  const access = staffUser ? workspaceAccess(staffUser) : null;
  let bookOrdersCount = 0;
  let bookOrdersUnavailable = false;
  if (books && typeof books.library === 'function') {
    try {
      const lib = books.library(normalized, { now: clock() });
      bookOrdersCount = Array.isArray(lib?.orders) ? lib.orders.length : 0;
    } catch {
      bookOrdersCount = null;
      bookOrdersUnavailable = true;
    }
  }
  return {
    workspace: staffUser ? {
      companyUserId: staffUser.id,
      name: staffUser.name,
      email: staffUser.email,
      role: staffUser.role,
      active: staffUser.active === true,
      companies: access?.companies || [],
      linkedAt: link.linked_at || null,
    } : null,
    bookOrdersCount,
    bookOrdersUnavailable,
  };
}
