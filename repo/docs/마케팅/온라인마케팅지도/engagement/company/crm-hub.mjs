import { hasWorkspaceFeature } from './workspace-access.mjs';
import { fail, ownMeta } from './crm-hub-values.mjs';

import { createCrmProfiles } from './crm-hub-profiles.mjs';
import { createCrmLinks } from './crm-hub-links.mjs';
import { createCrmCustomers } from './crm-hub-customers.mjs';
import { createCrmReminders } from './crm-hub-reminders.mjs';
import { createCrmActions } from './crm-hub-actions.mjs';

export { CRM_KINDS, customerKeyFor } from './crm-hub-values.mjs';

// 통합 고객관리(CRM Hub · 2026-12-07):
// - 이메일 · SYNK ID · 프로젝트 기준으로 한 사람 360도 고객 카드(사장님 사다리 / 학생 여정)와 타임라인을 묶는다.
// - 권한 경계를 엄격히 지킨다: 홈페이지 문의는 관리자, PULSE 프로젝트는 clients 권한 범위, PATH 상담은 pathCases.list(user)가 허용한 범위만 읽는다.
// - 모든 저장은 기존 documents 테이블의 새 kind(crmCustomerProfiles, crmEntityLinks, crmIdentityIndex, crmInquiryMeta, crmReminderDismissals, crmProjectPerformanceShares)를 쓰며 SQL 스키마를 바꾸지 않는다.
// - 고객 1차 키는 불변 crm:<uuid>다(운영 최초 스키마). email: · synk: · proj: · inq: 키는 읽기 조회로만 받고, 쓰기는 crm:<uuid>만 받는다.
export function createCrmHubService({
  store,
  clientProjects = null,
  websiteInquiries = null,
  pathCases = null,
  companyWork = null,
  pulseMail = null,
  pulseMarketing = null,
  postPerformance = null,
  opsApprovals = null,
  clock = () => new Date().toISOString(),
  audit = () => {},
  log = line => console.error(line),
} = {}) {
  if (!store) throw new TypeError('store is required');
  // 계산 실패를 운영 기록에 한 줄로 남긴다. 문의 글이나 메일이 섞이지 않게 오류 이름과 코드만 적는다
  const logFailure = (tag, error) => { try { log(`${tag} ${String(error?.code || error?.name || 'Error').slice(0, 80)}`); } catch {} };

  function nowIso() {
    const iso = clock();
    if (typeof iso !== 'string' || !Number.isFinite(Date.parse(iso))) throw fail('서버 시각을 확인하지 못했어요.', 500);
    return new Date(iso).toISOString();
  }

  function liveUser(actor, { write = false } = {}) {
    const live = actor?.id ? store.get('users', actor.id) : null;
    if (!live || live.active !== true) throw fail('먼저 회사 계정으로 로그인해 주세요.', 401, 'AUTH_REQUIRED');
    if (write && live.role === 'viewer') throw fail('보기 전용 계정은 내용을 바꿀 수 없어요.', 403, 'FORBIDDEN');
    return live;
  }

  function canAccessCrm(user) {
    if (!user || user.active !== true) return false;
    return user.role === 'admin'
      || hasWorkspaceFeature(user, 'clients')
      || hasWorkspaceFeature(user, 'path')
      || hasWorkspaceFeature(user, 'lectures');
  }

  function requireCrm(actor, opts = {}) {
    const user = liveUser(actor, opts);
    if (!canAccessCrm(user)) throw fail('고객 관리 권한이 있는 계정만 열 수 있어요.', 403, 'CRM_FORBIDDEN');
    return user;
  }

  // 답장이 필요 없는 관심 등록(사전예약 「대기만」)은 응답 대기 · 긴급 · 지연으로 세지 않는다(2026-12-12 유호님 「응, 고쳐줘」).
  // 「문의 접수」의 관심 등록 집계에서만 센다. 메모가 있거나 다시 낸 등록(사람이 읽을 등록)과 검토 중으로 옮긴 줄은 그대로 센다.
  const waitlistOnlyInquiry = row => row?.status === 'new' && row?.registration?.waitlistOnly === true;

  function safeInquiries(user) {
    if (!websiteInquiries || user.role !== 'admin') return [];
    try {
      const ws = websiteInquiries.workspace(user);
      return Array.isArray(ws?.items) ? ws.items.filter(row => row && row.classification?.isTest !== true) : [];
    } catch { return []; }
  }

  function safeProjects(user) {
    if (!clientProjects || !hasWorkspaceFeature(user, 'clients')) return [];
    try {
      const ws = clientProjects.workspace(user);
      return Array.isArray(ws?.projects) ? ws.projects : [];
    } catch { return []; }
  }

  function safePathCases(user) {
    if (!pathCases) return [];
    try {
      if (!pathCases.roleOf?.(user)) return [];
      const data = pathCases.list(user);
      return Array.isArray(data?.items) ? data.items : [];
    } catch { return []; }
  }

  // 한 번의 응답 안에서 문의 · 프로젝트 · 상담 원본을 한 번씩만 읽어 나눠 쓴다(문의 복호화와 프로젝트 화면 계산이 무겁다).
  // 긴급 대기는 열린 사무실마다 60초마다 불리고 리마인더 · 고객 기록이 같은 원본을 다시 읽으므로 그 호출에서 하나를 만들어 넘긴다. 넘겨받은 목록은 고치지 않는다
  function sourceReader(user) {
    const memo = new Map();
    const once = (key, read) => () => {
      if (!memo.has(key)) memo.set(key, read(user));
      return memo.get(key);
    };
    return { inquiries: once('inquiries', safeInquiries), projects: once('projects', safeProjects), pathCases: once('pathCases', safePathCases) };
  }

  function safeCompanyWork(user, company) {
    if (!companyWork) return [];
    const feature = company === 'PATH' ? 'path' : 'lectures';
    if (!hasWorkspaceFeature(user, feature)) return [];
    try {
      const ws = companyWork.workspace(user, company);
      return Array.isArray(ws?.items) ? ws.items : [];
    } catch { return []; }
  }

  function canReadScoped(user, scopes, refs, visibleIds = null) {
    if (user.role === 'admin') return true;
    const list = Array.isArray(scopes) && scopes.length ? scopes : null;
    // 스코프가 없는 기존(레거시) 메모는 안전한 쪽으로 닫아 관리자만 열람
    if (!list) return false;
    if (list.includes('clients') && hasWorkspaceFeature(user, 'clients')) {
      const refProjects = Array.isArray(refs?.projects) ? refs.projects : [];
      if (!refProjects.length) return true;
      if (visibleIds?.projects && refProjects.some(id => visibleIds.projects.has(id))) return true;
    }
    if (list.includes('path') && Boolean(pathCases?.roleOf?.(user))) {
      const refCases = Array.isArray(refs?.pathCases) ? refs.pathCases : [];
      if (!refCases.length) return true;
      if (visibleIds?.pathCases && refCases.some(id => visibleIds.pathCases.has(id))) return true;
    }
    return false;
  }

  function canReadNote(user, note, visibleIds = null) {
    if (!note || typeof note !== 'object') return false;
    return canReadScoped(user, note.scopes, note.refs, visibleIds);
  }

  function canReadTag(user, tag, tagScopes, visibleIds = null) {
    const meta = ownMeta(tagScopes, tag) || null;
    // 모든 참조가 분리되어 복원 대기 중인 휴면 태그(scopes: [])는 재병합 전까지 관리자 포함 화면에서 숨긴다
    if (meta && Array.isArray(meta.scopes) && meta.scopes.length === 0) return false;
    if (user.role === 'admin') return true;
    if (!meta) return true;
    return canReadScoped(user, meta.scopes, meta.refs, visibleIds);
  }

  function noteScopesFor(user, visible) {
    const scopes = [];
    if (visible?.projects?.length && (user.role === 'admin' || hasWorkspaceFeature(user, 'clients'))) scopes.push('clients');
    if (visible?.pathCases?.length && (user.role === 'admin' || Boolean(pathCases?.roleOf?.(user)))) scopes.push('path');
    if (visible?.inquiries?.length && user.role === 'admin') scopes.push('admin');
    if (!scopes.length) {
      if (user.role === 'admin') scopes.push('admin');
      else if (hasWorkspaceFeature(user, 'clients')) scopes.push('clients');
      else if (Boolean(pathCases?.roleOf?.(user))) scopes.push('path');
    }
    return scopes;
  }

  function noteRefsFor(visible) {
    return {
      projects: [...new Set((visible?.projects || []).map(p => p.id).filter(Boolean))],
      pathCases: [...new Set((visible?.pathCases || []).map(c => c.id).filter(Boolean))],
    };
  }

  // 저장 참조는 스코프에 결속한다('clients'가 없으면 projects, 'path'가 없으면 pathCases를 비운다)
  function scopedRefsFor(scopes, refs) {
    return {
      projects: scopes.includes('clients') ? [...refs.projects] : [],
      pathCases: scopes.includes('path') ? [...refs.pathCases] : [],
    };
  }

  const access = {
    nowIso, logFailure, liveUser, canAccessCrm, requireCrm, waitlistOnlyInquiry, sourceReader,
    canReadNote, canReadTag, noteScopesFor, noteRefsFor, scopedRefsFor,
  };
  const profiles = createCrmProfiles({ store, pathCases, canReadScoped, canReadNote, canReadTag });
  const links = createCrmLinks({ store, nowIso, profiles });
  const { onProjectStored, syncAllEntities, resolveCustomerId } = links;
  const customers = createCrmCustomers({ store, audit, access, profiles, links });
  const { listCustomers, getCustomer, addCustomerNote, saveBrandKit, readInquiryMeta, buildCustomerRecords } = customers;
  const { listReminders, dismissReminder, urgentQueue, replyCards } = createCrmReminders({
    store, audit, access, buildCustomerRecords,
  });
  const {
    replyCard, sendInquiryReply, convertInquiry, performancePreview, sharePerformanceReport, clipMessengerMessage, assist,
  } = createCrmActions({
    store, clientProjects, websiteInquiries, companyWork, pulseMail, pulseMarketing, postPerformance,
    audit, nowIso, liveUser, resolveCustomerId, readInquiryMeta, addCustomerNote, replyCards, opsApprovals, logFailure,
  });

  // 기동 시 현존 엔티티 바인딩(이미 맞춰진 저장소에서는 쓰기 0건). 최소 목업 저장소에서 실패해도 첫 조회 · 저장 훅이 다시 맞춘다.
  try { syncAllEntities(); } catch { /* 다음 조회 때 다시 맞춘다 */ }

  return {
    listCustomers,
    getCustomer,
    addCustomerNote,
    saveBrandKit,
    listReminders,
    dismissReminder,
    urgentQueue,
    replyCard,
    sendInquiryReply,
    convertInquiry,
    performancePreview,
    sharePerformanceReport,
    clipMessengerMessage,
    assist,
    readInquiryMeta,
    onProjectStored,
    syncAllEntities,
    resolveCustomerId,
  };
}
