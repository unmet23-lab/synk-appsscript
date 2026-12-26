import { randomUUID } from 'node:crypto';
import { hasWorkspaceFeature, workspaceAccess } from './workspace-access.mjs';
import { PATH_CASE_KINDS } from './path-cases.mjs';
import { recordOwnershipChange } from './organization.mjs';

// 워크스페이스 통합 운영 서비스 (2026-12-07):
// 1) 전사 통합 검색 (Ctrl+K, 권한별 ACL 엄격 필터링)
// 2) 직원 업무량 조회 · 부재 일괄 인수인계 · 복귀 원복 (단일 트랜잭션 + 감사 기록)
// 3) 직원용 하루 마감 10초 요약
// 4) 관리자 통합 운영 현황(자동화 · 워크플로우 · 시스템 건강 1장 요약)

export const OPS_KINDS = Object.freeze({
  handoffs: 'memberHandoffs',
  absences: 'memberAbsences',
  ledger: 'workspaceOwnershipLedger',
});

const HOUR_MS = 3600000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const CTRL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const fail = (message, status = 400, code = 'OPS_ERROR') => Object.assign(new Error(message), { status, code });
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const kstDay = iso => {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms + 9 * HOUR_MS).toISOString().slice(0, 10) : '';
};

export function createWorkspaceOpsService({
  store,
  crmHub = null,
  clientProjects = null,
  websiteInquiries = null,
  pathCases = null,
  companyWork = null,
  membersFor = () => [],
  channelsFor = () => [],
  readAutomationHealth = null,
  workflowBoardRead = null,
  rsiHealthRead = null,
  clock = () => new Date().toISOString(),
  audit = () => {},
} = {}) {
  if (!store) throw new TypeError('store is required');

  function nowIso() {
    const iso = clock();
    if (typeof iso !== 'string' || !Number.isFinite(Date.parse(iso))) throw fail('서버 시각을 확인하지 못했어요.', 500);
    return new Date(iso).toISOString();
  }

  function liveUser(actor, { write = false } = {}) {
    const live = actor?.id ? store.get('users', actor.id) : null;
    if (!live || live.active !== true) throw fail('먼저 회사 계정으로 로그인해 주세요.', 401, 'AUTH_REQUIRED');
    if (write && live.role === 'viewer') throw fail('보기 전용 계정은 바꿀 수 없어요.', 403, 'FORBIDDEN');
    return live;
  }

  // 인계 적용 범위 전체. 범위 기록(scopes)이 없는 미검증 구형 인계는 작성자의 현재 권한으로 이관·추론하지 않는다(검수 R5 GA1·GA6) —
  // 작성자 권한이 인계 뒤 바뀌면 복귀 가능 여부가 어긋나므로, restoreHandoff가 관리자에게만 전체 범위 복귀를 허용한다(fail-closed).
  const ALL_HANDOFF_SCOPES = Object.freeze(['projects', 'pathCases', 'companyWork', 'channels']);

  function canManageHandoff(actor, target) {
    if (!actor || !target) return false;
    if (actor.role === 'admin') return true;
    if (actor.role === 'manager' && actor.teamId && actor.teamId === target.teamId && target.role !== 'admin') return true;
    return false;
  }

  function absenceOf(userId) {
    const doc = store.get(OPS_KINDS.absences, userId);
    return doc && doc.active === true ? doc : null;
  }

  function viewerDomainPerms(viewer) {
    if (!viewer) {
      return { canSeeProjects: false, canSeePath: false, canSeePathWork: false, canSeeShiftWork: false, canSeeCompanyWork: false, canSeeChannels: false };
    }
    const canSeePathWork = hasWorkspaceFeature(viewer, 'path');
    const canSeeShiftWork = hasWorkspaceFeature(viewer, 'lectures');
    return {
      canSeeProjects: hasWorkspaceFeature(viewer, 'clients'),
      canSeePath: Boolean(pathCases?.roleOf?.(viewer)),
      canSeePathWork,
      canSeeShiftWork,
      canSeeCompanyWork: canSeePathWork || canSeeShiftWork,
      canSeeChannels: hasWorkspaceFeature(viewer, 'social') || hasWorkspaceFeature(viewer, 'pages'),
    };
  }

  function sanitizeAbsence(row, { includeReason = false, canSeeProjects = false, canSeePath = false, canSeePathWork = false, canSeeShiftWork = false, canSeeCompanyWork = false, canSeeChannels = false } = {}) {
    if (!row || row.active !== true) return null;
    const rawCounts = row.counts || {};
    const pathWorkCount = Number(rawCounts.companyWorkPath || 0);
    const shiftWorkCount = Number(rawCounts.companyWorkShift || 0);
    const hasSplitWork = Object.hasOwn(rawCounts, 'companyWorkPath') || Object.hasOwn(rawCounts, 'companyWorkShift');
    const companyWorkCount = hasSplitWork
      ? ((canSeePathWork ? pathWorkCount : 0) + (canSeeShiftWork ? shiftWorkCount : 0))
      // 구 형식(미분리) 합계는 PATH·SHIFT 일정을 모두 볼 수 있을 때만 보여 준다(검수 GE6) — 한쪽 권한만으로 다른 회사 일정 수가 섞여 보이지 않게.
      : (canSeePathWork && canSeeShiftWork ? Number(rawCounts.companyWork || 0) : 0);
    const counts = {
      projects: canSeeProjects ? Number(rawCounts.projects || 0) : 0,
      pathCases: canSeePath ? Number(rawCounts.pathCases || 0) : 0,
      companyWork: companyWorkCount,
      channels: canSeeChannels ? Number(rawCounts.channels || 0) : 0,
    };
    const out = {
      userId: row.userId,
      active: true,
      backupUserId: row.backupUserId,
      backupUserName: row.backupUserName || row.backupName || '',
      backupName: row.backupUserName || row.backupName || '',
      returnDate: row.returnDate || '',
      handoffId: row.handoffId || '',
      counts,
      startedAt: row.startedAt || '',
    };
    if (includeReason) out.reason = row.reason || '';
    return out;
  }

  function sanitizeHandoff(record, { includeReason = true, canSeeProjects = false, canSeePath = false, canSeePathWork = false, canSeeShiftWork = false, canSeeCompanyWork = false, canSeeChannels = false, visibleProjectIds = null, visiblePathCaseIds = null, visibleChannelIds = null } = {}) {
    if (!record) return null;
    // 기록 단위 열람 범위(검수 GE2): 도메인 권한이 있어도 호출자가 볼 수 없는 타 팀 항목 ID는 내려보내지 않는다. null이면 전체(관리자).
    const seesProject = id => visibleProjectIds === null || visibleProjectIds.has(id);
    const seesPathCase = id => visiblePathCaseIds === null || visiblePathCaseIds.has(id);
    const seesChannel = id => visibleChannelIds === null || visibleChannelIds.has(id);
    const pickKeys = (obj, keep) => Object.fromEntries(Object.entries(obj || {}).filter(([key]) => keep(key)));
    const allowPathW = canSeePathWork || (!canSeeShiftWork && canSeeCompanyWork);
    const allowShiftW = canSeeShiftWork || (!canSeePathWork && canSeeCompanyWork);
    const srcMoved = record.moved || {};
    const companyMap = srcMoved.companyWorkCompanies || {};
    const allowedWorkIds = (srcMoved.companyWork || []).filter(wid => {
      const comp = companyMap[wid] || store.get('companyWork', wid)?.company || '';
      if (comp === 'PATH') return allowPathW;
      if (comp === 'SHIFT') return allowShiftW;
      return allowPathW && allowShiftW;
    });
    const moved = {
      projects: canSeeProjects ? (srcMoved.projects || []).filter(seesProject) : [],
      pathCases: canSeePath ? (srcMoved.pathCases || []).filter(seesPathCase) : [],
      companyWork: allowedWorkIds,
      channels: canSeeChannels ? (srcMoved.channels || []).filter(c => seesChannel(c?.id)).map(c => ({ ...c })) : [],
      clearedReviewers: canSeeProjects ? pickKeys(srcMoved.clearedReviewers, seesProject) : {},
      projectPrevTeamIds: canSeeProjects ? pickKeys(srcMoved.projectPrevTeamIds, seesProject) : {},
    };
    const rawRestored = record.restoredCounts;
    const restoredWorkCount = rawRestored
      ? (Object.hasOwn(rawRestored, 'companyWorkPath') || Object.hasOwn(rawRestored, 'companyWorkShift')
          ? ((allowPathW ? Number(rawRestored.companyWorkPath || 0) : 0) + (allowShiftW ? Number(rawRestored.companyWorkShift || 0) : 0))
          : (allowPathW && allowShiftW ? Number(rawRestored.companyWork || 0) : 0))
      : 0;
    const restoredCounts = rawRestored
      ? {
          projects: canSeeProjects ? Number(rawRestored.projects || 0) : 0,
          pathCases: canSeePath ? Number(rawRestored.pathCases || 0) : 0,
          companyWork: restoredWorkCount,
          channels: canSeeChannels ? Number(rawRestored.channels || 0) : 0,
        }
      : undefined;
    const movedTotal = moved.projects.length + moved.pathCases.length + moved.companyWork.length + moved.channels.length;
    const restoredTotal = restoredCounts
      ? (restoredCounts.projects + restoredCounts.pathCases + restoredCounts.companyWork + restoredCounts.channels)
      : undefined;
    const { reason: rawReason, ...rest } = record;
    return {
      ...rest,
      ...(includeReason ? { reason: rawReason || '' } : {}),
      moved,
      movedTotal,
      ...(restoredCounts ? { restoredCounts, restoredTotal } : {}),
    };
  }

  function listAbsences(viewer = null) {
    const perms = viewerDomainPerms(viewer);
    const out = {};
    for (const row of store.all(OPS_KINDS.absences)) {
      if (row && row.active === true && row.userId) {
        out[row.userId] = sanitizeAbsence(row, { includeReason: false, ...perms });
      }
    }
    return out;
  }

  // 항목별 소유권 원장(workspaceOwnershipLedger): 그래프 역추적 대신 활성 위임 지분(delegations)과 채널 직접 소유자(directOwnerIds)를 직접 관리한다.
  function ledgerKey(kind, itemId) {
    return `${kind}:${itemId}`;
  }

  // 채널 담당 변경 이벤트(ownershipEvents, organization.mjs의 recordOwnershipChange가 남긴다)를 시간순으로 읽는다.
  function channelOwnershipEvents(channelId) {
    let rows;
    try { rows = store.all('ownershipEvents') || []; } catch { rows = []; }
    return rows
      .filter(e => e && e.channelId === channelId && Array.isArray(e.afterOwnerIds) && typeof e.id === 'string')
      .map((e, index) => ({ e, index, at: Date.parse(e.effectiveAt) }))
      .sort((a, b) => (Number.isFinite(a.at) ? a.at : 0) - (Number.isFinite(b.at) ? b.at : 0)
        || (Number.isSafeInteger(a.e.sequence) && Number.isSafeInteger(b.e.sequence) ? a.e.sequence - b.e.sequence : 0)
        || a.index - b.index)
      .map(row => row.e);
  }

  // 원장이 이미 반영한 이벤트 목록. 처음 만들 때는 그 시점까지의 이벤트가 현재 소유자에 이미 녹아 있다고 본다.
  // 재생 기록이 없던 옛 원장은 마지막 위임·복귀 시각 이후의 수동 변경만 아직 반영하지 않은 것으로 본다.
  function initialReconciledEventIds(channelId, delegations = [], { all = false } = {}) {
    const events = channelOwnershipEvents(channelId);
    if (all) return events.map(e => e.id);
    // 가장 이른 위임 생성 시각 이후의 이벤트는 모두 다시 재생한다(검수 GA12) — 최근 위임 1건 시각으로 자르면
    // 그 사이 회수·재지정 이벤트가 건너뛰어져 옛 위임이 만료되지 않는다. 위임별 적용 시각은 reconcileChannelLedger가 거른다.
    const stamps = delegations.map(d => Date.parse(d.createdAt || '')).filter(Number.isFinite);
    if (!stamps.length) return events.map(e => e.id);
    const cutoff = Math.min(...stamps);
    return events.filter(e => !(Date.parse(e.effectiveAt) > cutoff)).map(e => e.id);
  }

  function markChannelEventsReconciled(doc) {
    if (!doc || doc.kind !== 'channels') return doc;
    const seen = new Set(Array.isArray(doc.reconciledEventIds) ? doc.reconciledEventIds : []);
    for (const e of channelOwnershipEvents(doc.itemId)) seen.add(e.id);
    doc.reconciledEventIds = [...seen];
    return doc;
  }

  // 위임 d가 끝난 시각(복귀·만료). 활성이거나 종료 시각 기록이 없으면 Infinity.
  function delegationEndMs(d) {
    const endIso = d?.status === 'restored' ? d.restoredAt : d?.status === 'superseded' ? d.supersededAt : null;
    if (endIso === null) return Infinity;
    const ms = Date.parse(endIso || '');
    return Number.isFinite(ms) ? ms : Infinity;
  }

  // 이벤트 시각(eventMs)에 위임 d를 실제로 보유하고 있던 직원 ID(검수 R4 GA1·GA4·R5 GA2·GA5).
  // 각 홉 인계 기록의 시각·받는 사람으로 보유 타임라인을 만들고, 위임 시작 전이거나 이미 끝났으면 null을 돌려준다.
  // 같은 밀리초의 홉과 이벤트는 홉 인계가 남긴 채널 이벤트의 sequence와 재생 중인 이벤트의 sequence로 순서를 가린다.
  function holderAtEvent(d, eventMs, { eventSeq = null, channelEvents = null } = {}) {
    const createdMs = Date.parse(d?.createdAt || '');
    if (Number.isFinite(createdMs) && eventMs < createdMs) return null;
    const endMs = delegationEndMs(d);
    if (Number.isFinite(endMs) && eventMs >= endMs) return null;
    const hops = Array.isArray(d?.hops) && d.hops.length ? d.hops : (d?.handoffId ? [d.handoffId] : []);
    const timeline = [];
    hops.forEach((hid, i) => {
      const h = hid ? store.get(OPS_KINDS.handoffs, hid) : null;
      const atMs = i === 0
        ? (Number.isFinite(createdMs) ? createdMs : Date.parse(h?.createdAt || ''))
        : Date.parse(h?.createdAt || '');
      const holder = i === hops.length - 1 ? (d.currentHolderId || h?.toUserId || '') : (h?.toUserId || '');
      if (!Number.isFinite(atMs) || !holder) return;
      let seq = null;
      if (Array.isArray(channelEvents) && h) {
        const hit = channelEvents.find(e => e && Date.parse(e.effectiveAt) === atMs
          && Array.isArray(e.afterOwnerIds) && e.afterOwnerIds.includes(holder)
          && typeof e.reason === 'string' && e.reason.includes('부재 인계'));
        seq = hit && Number.isSafeInteger(hit.sequence) ? hit.sequence : null;
      }
      timeline.push({ atMs, holder, seq });
    });
    timeline.sort((a, b) => a.atMs - b.atMs
      || (Number.isSafeInteger(a.seq) && Number.isSafeInteger(b.seq) ? a.seq - b.seq : 0));
    if (!timeline.length) return d?.currentHolderId || null;
    if (eventMs < timeline[0].atMs) return null;
    let holder = null;
    for (const step of timeline) {
      let applies;
      if (step.atMs < eventMs) applies = true;
      else if (step.atMs === eventMs) {
        applies = Number.isSafeInteger(eventSeq) && Number.isSafeInteger(step.seq) ? step.seq <= eventSeq : true;
      } else applies = false;
      if (applies) holder = step.holder;
      else if (step.atMs > eventMs) break;
    }
    return holder;
  }

  function syncChannelOwners(doc, ownerIds, at, { eventAt = null, eventSeq = null, channelEvents = null } = {}) {
    const ownerSet = new Set(ownerIds || []);
    const eventMs = eventAt ? Date.parse(eventAt) : NaN;
    const hasEventMs = Number.isFinite(eventMs);
    // 이벤트 재생 시에는 그 이벤트 시각의 실제 홉 보유자를 기준으로 위임 만료를 판단한다(검수 GA12·R3 GA3·R4 GA1·GA4·R5 GA5) —
    // 연쇄 인계 중간의 옛 소유자 목록에는 지금 보유자가 없을 수 있고, 그 시점 보유자가 빠졌다면 위임은 그때 만료된다.
    const holderOf = d => (hasEventMs ? holderAtEvent(d, eventMs, { eventSeq, channelEvents }) : d.currentHolderId);
    for (const d of doc.delegations) {
      if (d.status !== 'active') continue;
      const expectedHolder = holderOf(d);
      if (expectedHolder && !ownerSet.has(expectedHolder)) {
        d.status = 'superseded';
        if (at) d.supersededAt = at;
      }
    }
    // 이벤트 재생 시에는 지금은 복귀·만료됐어도 그 이벤트 시각에 유효했던 위임의 보유자까지 위임 보유자로 본다(검수 R5 GA2) —
    // 그래야 당시 위임으로 들고 있던 사람이 직접 담당으로 잘못 편입되지 않는다. 방금 이 이벤트로 만료된 위임은 holderAtEvent가 null을 돌려 빠진다.
    const activeHolders = new Set(hasEventMs
      ? doc.delegations.map(d => holderAtEvent(d, eventMs, { eventSeq, channelEvents })).filter(Boolean)
      : doc.delegations.filter(d => d.status === 'active').map(d => d.currentHolderId).filter(Boolean));
    const nextDirect = doc.directOwnerIds.filter(id => ownerSet.has(id));
    for (const id of ownerIds || []) {
      if (!activeHolders.has(id) && !nextDirect.includes(id)) nextDirect.push(id);
    }
    doc.directOwnerIds = nextDirect;
  }

  function reconcileChannelLedger(doc, currentOwnerIds, at = null) {
    // 1) 수동 담당 변경 이벤트를 시간순으로 재생한다(검수 GE3): 회수(B 제거)는 그 시점에 위임을 만료시키고,
    //    다시 지정(B 추가)은 직접 담당으로 편입해, 나중의 복귀 원복이 새 직접 담당 권한을 빼앗지 않게 한다.
    //    재생 기록(reconciledEventIds)이 없는 임시 문서(레거시 재구성 중간 단계)는 재생하지 않는다.
    if (doc.kind === 'channels' && Array.isArray(doc.reconciledEventIds)) {
      const done = new Set(doc.reconciledEventIds);
      const events = channelOwnershipEvents(doc.itemId);
      for (const ev of events) {
        if (done.has(ev.id)) continue;
        syncChannelOwners(doc, ev.afterOwnerIds, ev.effectiveAt || at, {
          eventAt: ev.effectiveAt || null,
          eventSeq: Number.isSafeInteger(ev.sequence) ? ev.sequence : null,
          channelEvents: events,
        });
        done.add(ev.id);
      }
      doc.reconciledEventIds = [...done];
    }
    // 2) 이벤트 없이 채널 소유자를 직접 바꾼 경우도 현재 소유자와 한 번 더 맞춘다.
    syncChannelOwners(doc, currentOwnerIds, at);
    return doc;
  }

  // 인계·복귀가 바꾼 채널 소유자도 담당 변경 이벤트로 남겨(서버의 수동 변경과 같은 장부) 이후 수동 변경이 어긋나지 않게 하고,
  // 자기 자신이 만든 이벤트는 원장에서 다시 재생하지 않도록 처리 완료로 표시한다.
  function recordChannelOwnerChange(user, before, after, at, reason) {
    try {
      recordOwnershipChange(store, before, after, { actorId: user.id, at, reason });
    } catch { /* 옛 기록과 어긋난 채널은 이벤트 없이 진행한다(현재 소유자 동기화가 대신 맞춘다) */ }
    const doc = store.get(OPS_KINDS.ledger, ledgerKey('channels', before.id));
    if (doc && typeof doc === 'object') store.put(OPS_KINDS.ledger, doc.key || ledgerKey('channels', before.id), markChannelEventsReconciled({ ...doc, kind: 'channels', itemId: doc.itemId || before.id }));
  }

  function applyTransferToLedgerDoc(doc, { handoffId, fromUserId, toUserId, at, currentOwnerIds = null }) {
    if (doc.kind === 'channels') {
      reconcileChannelLedger(doc, currentOwnerIds || [], at);
      const carried = doc.delegations.filter(d => d.status === 'active' && d.currentHolderId === fromUserId);
      for (const d of carried) {
        d.currentHolderId = toUserId;
        d.hops.push(handoffId);
      }
      const hadDirect = doc.directOwnerIds.includes(fromUserId);
      if (hadDirect) {
        doc.directOwnerIds = doc.directOwnerIds.filter(id => id !== fromUserId);
        doc.delegations.push({ handoffId, rootOwnerId: fromUserId, currentHolderId: toUserId, hops: [handoffId], status: 'active', createdAt: at });
      } else if (!carried.length) {
        doc.delegations.push({ handoffId, rootOwnerId: fromUserId, currentHolderId: toUserId, hops: [handoffId], status: 'active', createdAt: at });
      }
      const nextOwners = [...new Set([...doc.directOwnerIds, ...doc.delegations.filter(d => d.status === 'active').map(d => d.currentHolderId)])];
      return { doc, nextOwners, backupWasAlreadyDirect: doc.directOwnerIds.includes(toUserId) };
    }
    // 단일 소유 항목: 현재 실제 소유자(fromUserId)와 다른 보유자에 걸려 있던 옛 활성 위임은 수동 재배정으로 끊긴 것이므로 만료 처리한다.
    for (const d of doc.delegations) {
      if (d.status === 'active' && d.currentHolderId !== fromUserId) {
        d.status = 'superseded';
        if (at) d.supersededAt = at;
      }
    }
    const carried = doc.delegations.filter(d => d.status === 'active' && d.currentHolderId === fromUserId);
    if (carried.length) {
      for (const d of carried) {
        d.currentHolderId = toUserId;
        d.hops.push(handoffId);
      }
    } else {
      doc.delegations.push({ handoffId, rootOwnerId: fromUserId, currentHolderId: toUserId, hops: [handoffId], status: 'active', createdAt: at });
    }
    return { doc };
  }

  // 원장 도입 전 생성된 기존 미복원 인계(active/closed_without_restore) 기록이 있으면 시간순으로 원장을 복원해 호환성을 보장한다.
  function hydrateLedgerFromLegacyHandoffs(kind, itemId, currentOwnerIds = null, at = null) {
    const key = ledgerKey(kind, itemId);
    const matchingHandoffs = store.all(OPS_KINDS.handoffs)
      .filter(h => {
        if (!h || (h.status !== 'active' && h.status !== 'closed_without_restore')) return false;
        const list = h.moved?.[kind] || [];
        return kind === 'channels' ? list.some(c => c.id === itemId) : list.includes(itemId);
      })
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id || '').localeCompare(String(b.id || '')));

    let initialDirect = Array.isArray(currentOwnerIds) ? [...currentOwnerIds] : [];
    if (kind === 'channels' && matchingHandoffs.length > 0) {
      const firstInfo = (matchingHandoffs[0].moved?.channels || []).find(c => c.id === itemId);
      if (Array.isArray(firstInfo?.previousOwnerIds) && firstInfo.previousOwnerIds.length) {
        initialDirect = [...firstInfo.previousOwnerIds];
      }
    }
    const doc = { key, kind, itemId, directOwnerIds: initialDirect, delegations: [] };
    for (const h of matchingHandoffs) {
      const chInfo = kind === 'channels' ? (h.moved?.channels || []).find(c => c.id === itemId) : null;
      const stepOwners = kind === 'channels'
        ? (Array.isArray(chInfo?.previousOwnerIds) && chInfo.previousOwnerIds.length ? chInfo.previousOwnerIds : [...new Set([...doc.directOwnerIds, ...doc.delegations.filter(d => d.status === 'active').map(d => d.currentHolderId)])])
        : null;
      applyTransferToLedgerDoc(doc, {
        handoffId: h.id,
        fromUserId: h.fromUserId,
        toUserId: h.toUserId,
        at: h.createdAt || '',
        currentOwnerIds: stepOwners,
      });
    }
    if (kind === 'channels') doc.reconciledEventIds = initialReconciledEventIds(itemId, doc.delegations, { all: matchingHandoffs.length === 0 });
    if (kind === 'channels' && Array.isArray(currentOwnerIds)) {
      reconcileChannelLedger(doc, currentOwnerIds, at);
    }
    return doc;
  }

  function buildHydratedLedger(kind, itemId, currentOwnerIds = null, at = null) {
    const key = ledgerKey(kind, itemId);
    const raw = store.get(OPS_KINDS.ledger, key);
    if (raw && typeof raw === 'object') {
      const delegations = Array.isArray(raw.delegations)
        ? raw.delegations.map(d => ({ ...d, hops: Array.isArray(d.hops) ? [...d.hops] : [] }))
        : [];
      const seenHandoffIds = new Set(delegations.flatMap(d => [d.handoffId, ...d.hops]));
      const missingHandoffs = store.all(OPS_KINDS.handoffs)
        .filter(h => {
          if (!h || (h.status !== 'active' && h.status !== 'closed_without_restore') || seenHandoffIds.has(h.id)) return false;
          const list = h.moved?.[kind] || [];
          return kind === 'channels' ? list.some(c => c.id === itemId) : list.includes(itemId);
        })
        .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id || '').localeCompare(String(b.id || '')));

      if (missingHandoffs.length > 0) {
        // 기존 원장(raw.delegations·directOwnerIds)의 활성·복귀·만료 위임은 그대로 보존하고, 누락된 배포 전 레거시 인계만 병합 연결한다.
        const legacyDoc = { key, kind, itemId, directOwnerIds: [], delegations: [] };
        if (kind === 'channels') {
          const firstInfo = (missingHandoffs[0].moved?.channels || []).find(c => c.id === itemId);
          if (Array.isArray(firstInfo?.previousOwnerIds)) legacyDoc.directOwnerIds = [...firstInfo.previousOwnerIds];
        }
        for (const h of missingHandoffs) {
          const chInfo = kind === 'channels' ? (h.moved?.channels || []).find(c => c.id === itemId) : null;
          applyTransferToLedgerDoc(legacyDoc, {
            handoffId: h.id,
            fromUserId: h.fromUserId,
            toUserId: h.toUserId,
            at: h.createdAt || '',
            currentOwnerIds: kind === 'channels' ? (chInfo?.previousOwnerIds || []) : null,
          });
        }
        const rawDelegations = delegations.map(d => ({ ...d, hops: [...d.hops] }));
        const consumedRawIndices = new Set();
        const addedDelegations = [];
        const tempOnlyLegacyHolders = new Set();
        for (const ld of legacyDoc.delegations) {
          if (ld.status !== 'active') {
            addedDelegations.push(ld);
            continue;
          }
          let downstreamIdx = -1;
          for (let i = 0; i < rawDelegations.length; i++) {
            const rd = rawDelegations[i];
            if (rd.rootOwnerId !== ld.currentHolderId || rd.status === 'restored') continue;
            if (String(rd.createdAt || '') < String(ld.createdAt || '')) continue;
            if (downstreamIdx < 0 || String(rd.createdAt || '').localeCompare(String(rawDelegations[downstreamIdx].createdAt || '')) < 0) {
              downstreamIdx = i;
            }
          }
          if (downstreamIdx >= 0) {
            const rd = rawDelegations[downstreamIdx];
            addedDelegations.push({
              ...ld,
              currentHolderId: rd.currentHolderId,
              hops: [...ld.hops, ...rd.hops],
              status: rd.status,
              ...(rd.supersededAt ? { supersededAt: rd.supersededAt } : {}),
            });
            const isLegacyDirect = kind === 'channels' && legacyDoc.directOwnerIds.includes(ld.currentHolderId);
            if (rd.status === 'active' && !isLegacyDirect) {
              consumedRawIndices.add(downstreamIdx);
            }
          } else {
            addedDelegations.push(ld);
            if (kind === 'channels' && !legacyDoc.directOwnerIds.includes(ld.currentHolderId)) {
              tempOnlyLegacyHolders.add(ld.currentHolderId);
            }
          }
        }
        const mergedDelegations = [
          ...rawDelegations.filter((_, idx) => !consumedRawIndices.has(idx)),
          ...addedDelegations,
        ];
        const baseDirectOwners = Array.isArray(raw.directOwnerIds)
          ? raw.directOwnerIds.filter(id => !tempOnlyLegacyHolders.has(id))
          : (Array.isArray(currentOwnerIds) ? currentOwnerIds.filter(id => !tempOnlyLegacyHolders.has(id)) : []);
        const merged = {
          key,
          kind,
          itemId,
          directOwnerIds: baseDirectOwners,
          delegations: mergedDelegations,
          ...(kind === 'channels' ? { reconciledEventIds: Array.isArray(raw.reconciledEventIds) ? [...raw.reconciledEventIds] : initialReconciledEventIds(itemId, mergedDelegations) } : {}),
        };
        if (kind === 'channels' && Array.isArray(currentOwnerIds)) {
          reconcileChannelLedger(merged, currentOwnerIds, at);
        }
        return merged;
      }
      const doc = {
        key,
        kind,
        itemId,
        directOwnerIds: Array.isArray(raw.directOwnerIds) ? [...raw.directOwnerIds] : (Array.isArray(currentOwnerIds) ? [...currentOwnerIds] : []),
        delegations,
        ...(kind === 'channels' ? { reconciledEventIds: Array.isArray(raw.reconciledEventIds) ? [...raw.reconciledEventIds] : initialReconciledEventIds(itemId, delegations) } : {}),
      };
      if (kind === 'channels' && Array.isArray(currentOwnerIds)) reconcileChannelLedger(doc, currentOwnerIds, at);
      return doc;
    }
    return hydrateLedgerFromLegacyHandoffs(kind, itemId, currentOwnerIds, at);
  }

  function recordLedgerTransfer(kind, itemId, { handoffId, fromUserId, toUserId, at, currentOwnerIds = null }) {
    const doc = buildHydratedLedger(kind, itemId, currentOwnerIds, at);
    const res = applyTransferToLedgerDoc(doc, { handoffId, fromUserId, toUserId, at, currentOwnerIds });
    store.put(OPS_KINDS.ledger, doc.key, doc);
    return res;
  }

  // 사전 권한·자격 검사와 실제 복귀 트랜잭션이 100% 동일한 보유자 판정을 공유한다.
  function resolveHandoffHolder(kind, itemId, handoffId, currentOwnerIds = null) {
    const doc = buildHydratedLedger(kind, itemId, currentOwnerIds);
    const matching = doc.delegations.filter(d => d.status === 'active' && (d.handoffId === handoffId || d.hops.includes(handoffId)));
    if (!matching.length) return { holderId: null, matching: [], doc };
    return { holderId: matching[0].currentHolderId, matching, doc };
  }

  // 1) 전사 통합 검색 (Ctrl+K)
  function globalSearch(actor, { q = '', kind = 'all', limit = 40 } = {}) {
    const user = liveUser(actor);
    const query = String(q || '').trim().toLowerCase();
    const maxTotal = Math.min(60, Math.max(5, Number(limit) || 40));
    const perKind = 8;
    const allowKind = target => kind === 'all' || kind === target;
    const results = [];

    if (!query) return { query: '', items: [], counts: {} };

    // 고객
    if (allowKind('customer') && crmHub) {
      try {
        const res = crmHub.listCustomers(user, { q: query });
        for (const row of (res.items || []).slice(0, perKind)) {
          results.push({
            kind: 'customer',
            id: row.key,
            title: row.displayName,
            subtitle: [row.email, row.brandKit?.brandName, row.waitingSince ? `${row.waitingHours}시간 대기` : ''].filter(Boolean).join(', '),
            badge: row.journey?.track === 'business' ? '사장님 사다리' : row.journey?.track === 'student' ? '학생 여정' : '일반 여정',
            href: '/?tab=crm&section=customers&customer=' + encodeURIComponent(row.key),
          });
        }
      } catch { /* 권한 없음 무시 */ }
    }

    // 프로젝트
    if (allowKind('project') && clientProjects && hasWorkspaceFeature(user, 'clients')) {
      try {
        const ws = clientProjects.workspace(user);
        const matched = (ws.projects || []).filter(p =>
          [p.title, p.customerName, p.receiptId, p.ownerName, p.summary].filter(Boolean).join(' ').toLowerCase().includes(query),
        ).slice(0, perKind);
        for (const p of matched) {
          results.push({
            kind: 'project',
            id: p.id,
            title: p.title,
            subtitle: [p.customerName, p.ownerName ? '담당 ' + p.ownerName : '', p.dueDate ? '전달일 ' + p.dueDate : ''].filter(Boolean).join(', '),
            badge: ws.stages?.[p.stage] || p.stage,
            href: '/?tab=crm&section=projects&project=' + encodeURIComponent(p.id),
          });
        }
      } catch { /* 권한 없음 무시 */ }
    }

    // 홈페이지 문의 · 솔리오 피드백 (관리자만)
    if (allowKind('inquiry') && websiteInquiries && user.role === 'admin') {
      try {
        const ws = websiteInquiries.workspace(user);
        const matched = (ws.items || []).filter(row =>
          row.classification?.isTest !== true
          && [row.email, row.type, row.classification?.label, row.message, row.accountId].filter(Boolean).join(' ').toLowerCase().includes(query),
        ).slice(0, perKind);
        for (const row of matched) {
          results.push({
            kind: 'inquiry',
            id: row.id,
            title: row.classification?.label || row.type || '고객 문의',
            subtitle: [row.email || row.accountId, String(row.message || '').slice(0, 60)].filter(Boolean).join(', '),
            badge: ({ new: '새 문의', reviewing: '검토 중', replied: '답변 완료', closed: '종결' })[row.status] || row.status,
            href: '/?tab=crm&section=inquiries&inquiryId=' + encodeURIComponent(row.id),
          });
        }
      } catch { /* 무시 */ }
    }

    // PATH 상담함 · 정착 일정 / SHIFT 강의 일정 분리
    if (allowKind('path')) {
      if (pathCases && pathCases.roleOf?.(user)) {
        try {
          const data = pathCases.list(user);
          const matched = (data.items || []).filter(c =>
            [c.wants, c.assigneeName, c.kind, c.deadline].filter(Boolean).join(' ').toLowerCase().includes(query),
          ).slice(0, perKind);
          for (const c of matched) {
            results.push({
              kind: 'path',
              id: c.id,
              title: c.wants || '유학 정착 상담',
              subtitle: [c.deadline ? '기한 ' + c.deadline : '', c.assigneeName ? '담당 ' + c.assigneeName : ''].filter(Boolean).join(', '),
              badge: c.urgent ? '긴급 상담' : '유학 상담',
              href: '/?tab=crm&section=path&caseId=' + encodeURIComponent(c.id),
            });
          }
        } catch { /* 무시 */ }
      }
      if (companyWork && hasWorkspaceFeature(user, 'path')) {
        try {
          const ws = companyWork.workspace(user, 'PATH');
          const matched = (ws.items || []).filter(item =>
            [item.title, item.note, item.ownerName, item.date].filter(Boolean).join(' ').toLowerCase().includes(query),
          ).slice(0, 4);
          for (const item of matched) {
            results.push({
              kind: 'path',
              id: item.id,
              title: item.title,
              subtitle: [item.date || '일정 미정', item.ownerName].filter(Boolean).join(', '),
              badge: '정착 일정',
              href: '/?tab=crm&section=path&workId=' + encodeURIComponent(item.id),
            });
          }
        } catch { /* 무시 */ }
      }
    }
    if (allowKind('lecture') && companyWork && hasWorkspaceFeature(user, 'lectures')) {
      try {
        const ws = companyWork.workspace(user, 'SHIFT');
        const matched = (ws.items || []).filter(item =>
          [item.title, item.note, item.ownerName, item.date].filter(Boolean).join(' ').toLowerCase().includes(query),
        ).slice(0, perKind);
        for (const item of matched) {
          results.push({
            kind: 'lecture',
            id: item.id,
            title: item.title,
            subtitle: [item.date || '일정 미정', item.ownerName].filter(Boolean).join(', '),
            badge: '강의 일정',
            href: '/?tab=lectures&workId=' + encodeURIComponent(item.id),
          });
        }
      } catch { /* 무시 */ }
    }

    // 사람 (동료)
    if (allowKind('member')) {
      try {
        const members = membersFor(user) || [];
        const matched = members.filter(m =>
          [m.name, m.email, m.organization?.jobTitle, m.organization?.responsibilities, ...(m.organization?.brands || [])].filter(Boolean).join(' ').toLowerCase().includes(query),
        ).slice(0, perKind);
        for (const m of matched) {
          const abs = absenceOf(m.id);
          results.push({
            kind: 'member',
            id: m.id,
            title: m.name || '직원',
            subtitle: [m.organization?.jobTitle || '', abs ? `부재 중 (대리 ${abs.backupUserName})` : ''].filter(Boolean).join(', '),
            badge: m.active === false ? '이용 중지' : '사람',
            href: '/?tab=members&memberId=' + encodeURIComponent(m.id),
          });
        }
      } catch { /* 무시 */ }
    }

    // 채널
    if (allowKind('channel') && hasWorkspaceFeature(user, 'social')) {
      try {
        const channels = channelsFor(user) || [];
        const matched = channels.filter(c =>
          [c.name, c.handle, c.platform, c.canonicalUrl].filter(Boolean).join(' ').toLowerCase().includes(query),
        ).slice(0, perKind);
        for (const c of matched) {
          results.push({
            kind: 'channel',
            id: c.id,
            title: c.name || c.handle || c.platform,
            subtitle: `${c.platform || ''} ${c.handle || ''}`.trim(),
            badge: 'SNS 채널',
            href: '/?tab=social&section=accounts',
          });
        }
      } catch { /* 무시 */ }
    }

    // 회사 안내(오프라인 학원 문서) 갈래는 2026-12-16에 학원과 함께 걷어 냈다.

    const sliced = results.slice(0, maxTotal);
    const counts = {};
    for (const item of sliced) counts[item.kind] = (counts[item.kind] || 0) + 1;
    return { query, items: sliced, counts };
  }

  // 2) 직원 업무량 조회 & 부재 일괄 인수인계 / 복귀 원복
  // 호출자가 기록 단위로 볼 수 있는 프로젝트·상담·채널 ID. 관리자는 null(전체). 도메인 권한이 없으면 빈 집합.
  function visibleRecordSets(user, { channelFeature = 'any' } = {}) {
    if (user.role === 'admin') return { visibleProjectIds: null, visiblePathCaseIds: null, visibleChannelIds: null };
    const safeIds = read => { try { return new Set((read() || []).map(row => row?.id).filter(Boolean)); } catch { return new Set(); } };
    const canChannels = channelFeature === 'pages'
      ? hasWorkspaceFeature(user, 'pages')
      : hasWorkspaceFeature(user, 'social') || hasWorkspaceFeature(user, 'pages');
    return {
      visibleProjectIds: hasWorkspaceFeature(user, 'clients') && clientProjects ? safeIds(() => clientProjects.workspace(user)?.projects) : new Set(),
      visiblePathCaseIds: pathCases?.roleOf?.(user) ? safeIds(() => pathCases.list(user)?.items) : new Set(),
      visibleChannelIds: canChannels ? safeIds(() => channelsFor(user)) : new Set(),
    };
  }

  // 상담 기한은 암호화된 본문 안에 있어 원본 문서에서는 읽히지 않는다(검수 GE7) — 상담 서비스가 복호화한 목록에서 가져온다.
  function pathCaseDeadlines(user) {
    const out = new Map();
    if (!pathCases?.roleOf?.(user)) return out;
    try {
      for (const c of pathCases.list(user)?.items || []) if (c?.id) out.set(c.id, c.deadline || '');
    } catch { /* 기한 없이 보여 준다 */ }
    return out;
  }

  function rawMemberWorkload(targetId) {
    const projects = store.all('clientProjects')
      .filter(p => p && p.stage !== 'archived' && p.ownerId === targetId)
      .map(p => ({ id: p.id, title: p.title, customerName: p.customerName, stage: p.stage, dueDate: p.dueDate || '' }));

    const pathCasesList = store.all(PATH_CASE_KINDS.cases)
      .filter(c => c && c.status !== 'closed' && c.assigneeId === targetId)
      .map(c => ({ id: c.id, status: c.status, urgent: Boolean(c.urgent), deadline: '' }));

    const companyWorkList = store.all('companyWork')
      .filter(w => w && w.status === 'open' && w.ownerId === targetId)
      .map(w => ({ id: w.id, company: w.company, title: w.title, date: w.date || '' }));

    const channels = store.all('channels')
      .filter(c => c && c.active !== false && Array.isArray(c.ownerIds) && c.ownerIds.includes(targetId))
      .map(c => ({ id: c.id, name: c.name || c.handle || c.platform, platform: c.platform }));

    return { projects, pathCases: pathCasesList, companyWork: companyWorkList, channels };
  }

  function memberWorkload(actor, targetId) {
    const user = liveUser(actor);
    const target = store.get('users', targetId);
    if (!target) throw fail('직원을 찾지 못했어요.', 404);
    if (user.id !== target.id && !canManageHandoff(user, target)) {
      throw fail('이 직원의 업무량을 조회할 권한이 없어요.', 403, 'FORBIDDEN');
    }

    const raw = rawMemberWorkload(target.id);
    const canSeeProjects = hasWorkspaceFeature(user, 'clients');
    const canSeePath = Boolean(pathCases?.roleOf?.(user));
    const canSeePathWork = hasWorkspaceFeature(user, 'path');
    const canSeeLectures = hasWorkspaceFeature(user, 'lectures');
    const canSeeChannels = hasWorkspaceFeature(user, 'social') || hasWorkspaceFeature(user, 'pages');

    // 기록 단위 열람 범위로 한 번 더 거른다(검수 GE2): 같은 팀 매니저라도 볼 수 없는 타 팀 프로젝트·상담·채널은 빼고 보여 준다.
    const visible = visibleRecordSets(user);
    const sees = (set, id) => set === null || set.has(id);
    const deadlines = canSeePath ? pathCaseDeadlines(user) : new Map();
    const projects = canSeeProjects ? raw.projects.filter(p => sees(visible.visibleProjectIds, p.id)) : [];
    const openPathCases = canSeePath
      ? raw.pathCases.filter(c => sees(visible.visiblePathCaseIds, c.id)).map(c => ({ ...c, deadline: deadlines.get(c.id) || '' }))
      : [];
    const openCompanyWork = raw.companyWork.filter(w => (w.company === 'PATH' && canSeePathWork) || (w.company === 'SHIFT' && canSeeLectures));
    const channels = canSeeChannels ? raw.channels.filter(c => sees(visible.visibleChannelIds, c.id)) : [];

    const viewerPerms = {
      canSeeProjects,
      canSeePath,
      canSeePathWork,
      canSeeShiftWork: canSeeLectures,
      canSeeCompanyWork: canSeePathWork || canSeeLectures,
      canSeeChannels,
    };
    const rawAbsence = absenceOf(target.id);
    const activeAbsence = sanitizeAbsence(rawAbsence, { includeReason: true, ...viewerPerms });
    const rawHandoff = rawAbsence?.handoffId ? store.get(OPS_KINDS.handoffs, rawAbsence.handoffId) : null;
    const handoffView = { ...viewerPerms, ...visible };
    const activeHandoff = sanitizeHandoff(rawHandoff, handoffView);
    // 부재 합계도 기록 단위 열람 범위로 다시 센다(검수 GA11) — 2건 중 1건만 보이는 매니저에게 합계가 2건으로 보이지 않게.
    if (activeAbsence && user.role !== 'admin') {
      const sameHandoff = activeHandoff && activeHandoff.id === rawAbsence.handoffId;
      activeAbsence.counts = {
        ...activeAbsence.counts,
        projects: sameHandoff ? activeHandoff.moved.projects.length : 0,
        pathCases: sameHandoff ? activeHandoff.moved.pathCases.length : 0,
        channels: sameHandoff ? activeHandoff.moved.channels.length : 0,
      };
    }
    const recentHandoffs = store.all(OPS_KINDS.handoffs)
      .filter(h => h && h.fromUserId === target.id)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 5)
      .map(h => sanitizeHandoff(h, handoffView));

    return {
      member: { id: target.id, name: target.name, role: target.role, active: target.active !== false, workspaceAccess: workspaceAccess(target) },
      canHandoff: canManageHandoff(user, target),
      counts: {
        projects: projects.length,
        pathCases: openPathCases.length,
        companyWork: openCompanyWork.length,
        channels: channels.length,
        total: projects.length + openPathCases.length + openCompanyWork.length + channels.length,
      },
      items: { projects, pathCases: openPathCases, companyWork: openCompanyWork, channels },
      absence: activeAbsence,
      activeHandoff,
      recentHandoffs,
    };
  }

  function handoffMember(actor, targetId, input = {}) {
    const user = liveUser(actor, { write: true });
    const target = store.get('users', targetId);
    if (!target) throw fail('인계할 직원을 찾지 못했어요.', 404);
    if (!canManageHandoff(user, target)) throw fail('일괄 인수인계 권한이 없어요.', 403, 'FORBIDDEN');
    if (!plain(input)) throw fail('인수인계 정보를 확인해 주세요.');

    const toUserId = String(input.toUserId || input.backupUserId || '').trim();
    if (!toUserId || toUserId === target.id) throw fail('업무를 넘겨받을 다른 동료를 골라 주세요.');
    const backup = store.get('users', toUserId);
    if (!backup || backup.active !== true || backup.role === 'viewer') {
      throw fail('활성 상태의 실무 동료만 대리 담당자로 지정할 수 있어요.');
    }
    if (user.role !== 'admin' && backup.teamId !== user.teamId) {
      throw fail('팀 관리자는 같은 팀 소속 동료에게만 업무를 인계할 수 있어요.', 403, 'FORBIDDEN');
    }
    if (absenceOf(backup.id)) {
      throw fail(`${backup.name}님은 현재 부재 중이어서 대리 담당자로 지정할 수 없어요.`, 409, 'BACKUP_ABSENT');
    }

    const validScopes = ['projects', 'pathCases', 'companyWork', 'channels'];
    let scopes;
    if (input.scopes === undefined) {
      scopes = validScopes;
    } else {
      if (!Array.isArray(input.scopes)) throw fail('인계할 업무 범위를 목록 형태로 보내 주세요.');
      scopes = [...new Set(input.scopes.filter(s => validScopes.includes(s)))];
    }
    if (!scopes.length) throw fail('인계할 업무 범위를 하나 이상 골라 주세요.');

    const returnDate = typeof input.returnDate === 'string' ? input.returnDate.trim() : '';
    if (returnDate && !DAY_RE.test(returnDate)) throw fail('복귀 예정일 형식을 확인해 주세요.');
    const reason = typeof input.reason === 'string' ? input.reason.trim().slice(0, 200) : '';
    if (CTRL_RE.test(reason)) throw fail('부재 사유 문자를 확인해 주세요.');

    const at = nowIso();
    const handoffId = randomUUID();
    if (absenceOf(target.id)) {
      throw fail('이미 부재 인계가 진행 중인 직원이에요. 먼저 복귀 원복을 완료한 뒤 다시 인계해 주세요.', 409, 'ALREADY_ABSENT');
    }

    // 호출자(actor)와 대리인(backup)의 도메인·기록 단위 권한 사전 검사 (권한 없는 범위·타 팀 프로젝트 우회 변경 차단)
    const raw = rawMemberWorkload(target.id);
    const canMoveProjects = hasWorkspaceFeature(user, 'clients');
    const canMovePath = Boolean(pathCases?.roleOf?.(user));
    const canMovePathWork = hasWorkspaceFeature(user, 'path');
    const canMoveShiftWork = hasWorkspaceFeature(user, 'lectures');
    const canMoveChannels = hasWorkspaceFeature(user, 'pages');

    const visibleProjectIds = user.role === 'admin'
      ? null
      : (canMoveProjects && clientProjects ? new Set((clientProjects.workspace(user)?.projects || []).map(p => p.id)) : new Set());
    const visiblePathCaseIds = user.role === 'admin'
      ? null
      : (canMovePath && pathCases ? new Set((pathCases.list(user)?.items || []).map(c => c.id)) : new Set());
    const visibleChannelIds = user.role === 'admin'
      ? null
      : (canMoveChannels ? new Set((channelsFor(user) || []).map(c => c.id)) : new Set());

    const allowedProjects = canMoveProjects
      ? raw.projects.filter(p => visibleProjectIds === null || visibleProjectIds.has(p.id))
      : [];
    const hiddenProjectCount = canMoveProjects ? (raw.projects.length - allowedProjects.length) : 0;
    const allowedPathCases = canMovePath
      ? raw.pathCases.filter(c => visiblePathCaseIds === null || visiblePathCaseIds.has(c.id))
      : [];
    const hiddenPathCaseCount = canMovePath ? (raw.pathCases.length - allowedPathCases.length) : 0;
    const allowedCompanyWork = raw.companyWork.filter(w => (w.company === 'PATH' && canMovePathWork) || (w.company === 'SHIFT' && canMoveShiftWork));
    const blockedCompanyWork = raw.companyWork.filter(w => !((w.company === 'PATH' && canMovePathWork) || (w.company === 'SHIFT' && canMoveShiftWork)));
    const allowedChannels = canMoveChannels
      ? raw.channels.filter(c => visibleChannelIds === null || visibleChannelIds.has(c.id))
      : [];

    const permittedScopes = scopes.filter(s => {
      if (s === 'projects') return canMoveProjects;
      if (s === 'pathCases') return canMovePath;
      if (s === 'companyWork') return canMovePathWork || canMoveShiftWork;
      if (s === 'channels') return canMoveChannels;
      return false;
    });
    if (!permittedScopes.length) {
      throw fail('요청한 업무 범위를 인계할 도메인 권한이 없어요.', 403, 'FORBIDDEN');
    }

    const warnings = [];
    const skippedScopes = [];
    // 권한 없는 범위는 항목이 있든 없든 똑같이 건너뛰고 같은 안내를 준다(검수 GE5) — 응답 차이로 다른 도메인 항목의 존재를 알 수 없게.
    const denyOrSkip = (scope, msg, warnMsg) => {
      if (scopes.length === 1) throw fail(msg, 403, 'FORBIDDEN');
      skippedScopes.push(scope);
      warnings.push(warnMsg);
    };
    if (scopes.includes('projects') && !canMoveProjects) {
      denyOrSkip('projects', '광고 프로젝트를 인계하려면 고객 프로젝트 관리 권한이 필요해요.', '권한이 없는 광고 프로젝트 범위는 건너뛰었어요.');
    } else if (scopes.includes('projects') && hiddenProjectCount > 0) {
      warnings.push(`열람 권한 밖 타 팀 광고 프로젝트 ${hiddenProjectCount}건은 건너뛰었어요.`);
    }
    if (scopes.includes('pathCases') && !canMovePath) {
      denyOrSkip('pathCases', '유학 정착 상담을 인계하려면 LIFE 유학 상담 권한이 필요해요.', '열람 권한이 없는 유학 정착 상담 범위는 건너뛰었어요. LIFE 유학 상담 권한이 있는 담당자나 관리자가 별도로 확인해 주세요.');
    } else if (scopes.includes('pathCases') && hiddenPathCaseCount > 0) {
      warnings.push(`열람 권한 밖 유학 정착 상담 ${hiddenPathCaseCount}건은 건너뛰었어요.`);
    }
    if (scopes.includes('companyWork') && !canMovePathWork && !canMoveShiftWork) {
      denyOrSkip('companyWork', '회사 업무 일정을 인계할 도메인 권한이 없어요.', '권한이 없는 회사 업무 일정 항목은 건너뛰었어요.');
    } else if (scopes.includes('companyWork') && !(canMovePathWork && canMoveShiftWork)) {
      warnings.push('권한이 없는 회사 업무 일정 항목은 건너뛰었어요.');
    }
    if (scopes.includes('channels') && !canMoveChannels) {
      denyOrSkip('channels', 'SNS 채널을 인계하려면 채널 관리 권한이 필요해요.', '권한이 없는 SNS 채널 범위는 건너뛰었어요.');
    }

    if (scopes.includes('projects') && allowedProjects.length > 0 && !hasWorkspaceFeature(backup, 'clients')) {
      throw fail(`${backup.name}님에게 고객 프로젝트 관리 권한이 없어 광고 프로젝트를 넘길 수 없어요.`);
    }
    if (scopes.includes('pathCases') && allowedPathCases.length > 0 && !(pathCases?.roleOf?.(backup))) {
      throw fail(`${backup.name}님에게 LIFE 유학 상담 권한이 없어 유학 상담을 넘길 수 없어요.`);
    }
    if (scopes.includes('companyWork') && allowedCompanyWork.length > 0) {
      const needsPath = allowedCompanyWork.some(w => w.company === 'PATH');
      const needsShift = allowedCompanyWork.some(w => w.company === 'SHIFT');
      if (needsPath && !hasWorkspaceFeature(backup, 'path')) throw fail(`${backup.name}님에게 LIFE 유학 상담 일정 권한이 없어요.`);
      if (needsShift && !hasWorkspaceFeature(backup, 'lectures')) throw fail(`${backup.name}님에게 ACADEMY AI 강의 일정 권한이 없어요.`);
    }
    if (scopes.includes('channels') && allowedChannels.length > 0 && !hasWorkspaceFeature(backup, 'pages')) {
      throw fail(`${backup.name}님에게 페이지 및 채널 관리 권한이 없어 SNS 채널을 넘길 수 없어요.`);
    }

    const allowedProjectIdSet = new Set(allowedProjects.map(p => p.id));
    const allowedPathIdSet = new Set(allowedPathCases.map(c => c.id));
    const allowedChannelIdSet = new Set(allowedChannels.map(c => c.id));

    const receipt = store.transaction(() => {
      const moved = { projects: [], pathCases: [], companyWork: [], companyWorkCompanies: {}, channels: [], clearedReviewers: {}, projectPrevTeamIds: {} };

      if (scopes.includes('projects') && canMoveProjects) {
        for (const p of store.all('clientProjects')) {
          if (!p || p.stage === 'archived' || p.ownerId !== target.id || !allowedProjectIdSet.has(p.id)) continue;
          const nextReviewer = p.reviewerId === backup.id ? null : (p.reviewerId || null);
          if (p.reviewerId === backup.id) moved.clearedReviewers[p.id] = backup.id;
          moved.projectPrevTeamIds[p.id] = p.teamId ?? null;
          const next = {
            ...p,
            ownerId: backup.id,
            reviewerId: nextReviewer,
            teamId: backup.teamId || p.teamId || null,
            revision: (Number(p.revision) || 0) + 1,
            updatedAt: at,
            history: [...(Array.isArray(p.history) ? p.history : []), { id: randomUUID(), action: `부재 인계 (${target.name} → ${backup.name})`, actor: user.id, at }].slice(-300),
          };
          store.put('clientProjects', p.id, next);
          recordLedgerTransfer('projects', p.id, { handoffId, fromUserId: target.id, toUserId: backup.id, at });
          moved.projects.push(p.id);
        }
      }

      if (scopes.includes('pathCases') && canMovePath) {
        for (const c of store.all(PATH_CASE_KINDS.cases)) {
          if (!c || c.status === 'closed' || c.assigneeId !== target.id || !allowedPathIdSet.has(c.id)) continue;
          store.put(PATH_CASE_KINDS.cases, c.id, {
            ...c,
            assigneeId: backup.id,
            revision: (Number(c.revision) || 0) + 1,
            updatedAt: at,
          });
          recordLedgerTransfer('pathCases', c.id, { handoffId, fromUserId: target.id, toUserId: backup.id, at });
          moved.pathCases.push(c.id);
        }
      }

      let movedPathWorkCount = 0;
      let movedShiftWorkCount = 0;
      if (scopes.includes('companyWork')) {
        for (const w of store.all('companyWork')) {
          if (!w || w.status !== 'open' || w.ownerId !== target.id) continue;
          if (!((w.company === 'PATH' && canMovePathWork) || (w.company === 'SHIFT' && canMoveShiftWork))) continue;
          store.put('companyWork', w.id, {
            ...w,
            ownerId: backup.id,
            revision: (Number(w.revision) || 0) + 1,
            updatedAt: at,
          });
          recordLedgerTransfer('companyWork', w.id, { handoffId, fromUserId: target.id, toUserId: backup.id, at });
          moved.companyWork.push(w.id);
          moved.companyWorkCompanies[w.id] = w.company;
          if (w.company === 'PATH') movedPathWorkCount++;
          else if (w.company === 'SHIFT') movedShiftWorkCount++;
        }
      }

      if (scopes.includes('channels') && canMoveChannels) {
        for (const ch of store.all('channels')) {
          if (!ch || ch.active === false || !Array.isArray(ch.ownerIds) || !ch.ownerIds.includes(target.id) || !allowedChannelIdSet.has(ch.id)) continue;
          const { nextOwners, backupWasAlreadyDirect } = recordLedgerTransfer('channels', ch.id, {
            handoffId,
            fromUserId: target.id,
            toUserId: backup.id,
            at,
            currentOwnerIds: ch.ownerIds,
          });
          const updatedChannel = { ...ch, ownerIds: nextOwners, updatedAt: at };
          store.put('channels', ch.id, updatedChannel);
          recordChannelOwnerChange(user, ch, updatedChannel, at, `부재 인계 (${target.name || '직원'} → ${backup.name || '대리인'})`);
          moved.channels.push({ id: ch.id, previousOwnerIds: [...ch.ownerIds], backupWasAlreadyOwner: backupWasAlreadyDirect });
        }
      }

      const record = {
        id: handoffId,
        status: 'active',
        fromUserId: target.id,
        fromUserName: target.name || '직원',
        toUserId: backup.id,
        toUserName: backup.name || '대리인',
        actorId: user.id,
        // 실제로 다룬 범위만 남긴다(권한 없어 건너뛴 범위 제외) — 복귀 때 이 범위로 권한을 일관되게 판단한다(검수 GA13).
        scopes: scopes.filter(s => !skippedScopes.includes(s)),
        requestedScopes: scopes,
        skippedScopes: [...skippedScopes],
        returnDate,
        reason,
        moved,
        movedTotal: moved.projects.length + moved.pathCases.length + moved.companyWork.length + moved.channels.length,
        createdAt: at,
        restoredAt: null,
      };
      store.put(OPS_KINDS.handoffs, handoffId, record);
      store.put(OPS_KINDS.absences, target.id, {
        userId: target.id,
        active: true,
        backupUserId: backup.id,
        backupUserName: backup.name || '대리인',
        backupName: backup.name || '대리인',
        returnDate,
        reason,
        handoffId,
        counts: {
          projects: moved.projects.length,
          pathCases: moved.pathCases.length,
          companyWork: moved.companyWork.length,
          companyWorkPath: movedPathWorkCount,
          companyWorkShift: movedShiftWorkCount,
          channels: moved.channels.length,
        },
        startedAt: at,
      });
      return record;
    });

    // 감사 기록 실패가 이미 커밋된 인계를 500으로 바꾸지 않게 격리한다(검수 GE10).
    try { audit(user, 'member-bulk-handoff', target.id, { toUserId: backup.id, handoffId, movedTotal: receipt.movedTotal }); } catch (err) { console.error('[workspace-ops] audit failed:', err?.message || err); /* 감사 실패 격리 — 응답 성공은 유지 */ }
    const safeReceipt = sanitizeHandoff(receipt, viewerDomainPerms(user));
    return { ok: true, handoff: safeReceipt, movedTotal: safeReceipt.movedTotal, warnings, skippedScopes };
  }

  function restoreHandoff(actor, targetId, input = {}) {
    const user = liveUser(actor, { write: true });
    const target = store.get('users', targetId);
    if (!target) throw fail('직원을 찾지 못했어요.', 404);
    if (!canManageHandoff(user, target)) throw fail('복귀 원복 권한이 없어요.', 403, 'FORBIDDEN');
    const absence = absenceOf(target.id);
    const requestedHandoffId = typeof input?.handoffId === 'string' ? input.handoffId.trim() : '';
    // 화면에 보이던 인계와 지금 활성 인계가 다르거나 이미 끝났으면 거절한다(검수 GC1) — 다른 관리자가 그사이 바꾼 인계를 잘못 되돌리지 않게.
    if (requestedHandoffId && (!absence || (absence.handoffId && absence.handoffId !== requestedHandoffId))) {
      throw fail('화면에 보이던 부재 인계가 그사이 바뀌었거나 이미 끝났어요. 새로고침한 뒤 다시 확인해 주세요.', 409, 'HANDOFF_CHANGED');
    }
    const handoffId = String(requestedHandoffId || absence?.handoffId || '').trim();
    if (!handoffId) throw fail('되돌릴 활성 인계 기록이 없어요.', 404);
    const record = store.get(OPS_KINDS.handoffs, handoffId);
    if (!record || record.fromUserId !== target.id || record.status !== 'active') {
      throw fail('이미 복귀 처리되었거나 유효하지 않은 인계 기록이에요.', 409);
    }
    // 부재 상태만 해제는 담당을 전혀 건드리지 않으므로 기록 단위 권한 검사보다 먼저 처리한다(검수 GA1) —
    // 그사이 타 팀으로 넘어간 항목이 남아 있어도 부재 표시만은 풀 수 있게. 관리 권한·인계 ID 검사는 위에서 이미 끝났다.
    if (input?.releaseAbsenceOnly === true) {
      const at = nowIso();
      const closed = store.transaction(() => {
        const next = {
          ...record,
          status: 'closed_without_restore',
          restoredAt: at,
          restoredBy: user.id,
          restoredCounts: { projects: 0, pathCases: 0, companyWork: 0, companyWorkPath: 0, companyWorkShift: 0, channels: 0 },
          restoredTotal: 0,
        };
        store.put(OPS_KINDS.handoffs, handoffId, next);
        store.put(OPS_KINDS.absences, target.id, { userId: target.id, active: false, restoredAt: at, handoffId });
        return next;
      });
      try { audit(user, 'member-absence-released-without-restore', target.id, { handoffId }); } catch (err) { console.error('[workspace-ops] audit failed:', err?.message || err); /* 감사 실패 격리 — 응답 성공은 유지 */ }
      // 응답도 업무량 조회와 같은 기록 단위 열람 범위로 거른다(검수 R3 GA1) — 타 팀으로 넘어간 권한 밖 항목 ID가 새지 않게.
      const safeClosed = sanitizeHandoff(closed, { ...viewerDomainPerms(user), ...visibleRecordSets(user) });
      return { ok: true, releasedOnly: true, handoff: safeClosed, restoredTotal: 0 };
    }

    const movedPathCases = Array.isArray(record.moved?.pathCases) ? record.moved.pathCases : [];
    const canRestorePath = Boolean(pathCases?.roleOf?.(user));

    const remainingProjects = (record.moved?.projects || []).filter(pid => {
      const p = store.get('clientProjects', pid);
      if (!p || p.stage === 'archived') return false;
      const { holderId } = resolveHandoffHolder('projects', pid, handoffId);
      return Boolean(holderId) && p.ownerId === holderId;
    });
    const remainingPathCases = movedPathCases.filter(cid => {
      const c = store.get(PATH_CASE_KINDS.cases, cid);
      if (!c || c.status === 'closed') return false;
      const { holderId } = resolveHandoffHolder('pathCases', cid, handoffId);
      return Boolean(holderId) && c.assigneeId === holderId;
    });
    const remainingWorkRows = (record.moved?.companyWork || [])
      .map(wid => store.get('companyWork', wid))
      .filter(w => {
        if (!w || w.status !== 'open') return false;
        const { holderId } = resolveHandoffHolder('companyWork', w.id, handoffId);
        return Boolean(holderId) && w.ownerId === holderId;
      });
    const remainingChannels = (record.moved?.channels || []).filter(chInfo => {
      const ch = store.get('channels', chInfo.id);
      if (!ch || ch.active === false || !Array.isArray(ch.ownerIds)) return false;
      const { holderId } = resolveHandoffHolder('channels', chInfo.id, handoffId, ch.ownerIds);
      return Boolean(holderId) && ch.ownerIds.includes(holderId);
    });

    // 권한 밖 범위가 남아 있으면 어떤 도메인인지 드러내지 않고 같은 말로 거절한다(검수 GE5).
    const restoreForbidden = () => fail('권한이 없는 업무 범위가 포함된 인계는 복귀 처리할 수 없어요.', 403, 'FORBIDDEN');
    // 인계 기록이 원래 다룬 범위(record.scopes)에 호출자 권한 밖 도메인이 있으면, 지금 남은 항목 유무와 관계없이 늘 같은 403으로 거절한다(검수 GA13) —
    // 남은 상담·프로젝트 유무가 403/200 차이로 새어 나가지 않게. 범위 기록이 없는 옛 인계는 실제로 옮긴 목록으로 범위를 정한다.
    const canRestoreProjects = hasWorkspaceFeature(user, 'clients');
    const canRestorePathWork = hasWorkspaceFeature(user, 'path');
    const canRestoreShiftWork = hasWorkspaceFeature(user, 'lectures');
    const canRestoreChannels = hasWorkspaceFeature(user, 'pages');
    const canRestoreScope = s => (s === 'projects' ? canRestoreProjects
      : s === 'pathCases' ? canRestorePath
        : s === 'companyWork' ? (canRestorePathWork || canRestoreShiftWork)
          : s === 'channels' ? canRestoreChannels : false);
    let recordScopes;
    if (!Array.isArray(record.scopes)) {
      // 범위 기록이 아예 없는 미검증 구형 기록은 숨은 항목 유무로 추론하면 오라클이 생기고,
      // 작성자의 현재 권한으로 추론하면 권한 변동에 어긋난다(검수 R3 GA12·R5 GA1·GA6).
      // 따라서 관리자에게만 전체 범위 복귀를 허용하고 비관리자는 숨은 항목 유무와 무관하게 늘 같은 403으로 닫는다(fail-closed).
      if (user.role !== 'admin') throw restoreForbidden();
      recordScopes = [...ALL_HANDOFF_SCOPES];
    } else if (!Array.isArray(record.requestedScopes)) {
      // 이전 판 스키마(scopes에 요청 원문만 있고 requestedScopes가 없는 인계, 검수 R3 GA2·R4 GA2):
      // 기록된 범위를 호출자가 모두 다룰 수 있으면 작성자와 무관하게 그대로 다룬다.
      // 만든 본인은 당시 자기 권한 밖 범위를 건너뛰었음이 보장되므로 자기 권한 범위만 다룬다. 그 밖은 늘 같은 403.
      if (user.role === 'admin' || record.scopes.every(canRestoreScope)) recordScopes = record.scopes;
      else if (record.actorId && record.actorId === user.id) recordScopes = record.scopes.filter(canRestoreScope);
      else throw restoreForbidden();
    } else {
      // 새 인계: scopes에 실제 적용 범위만 있다. 건너뛴 범위 기록이 있으면 한 번 더 뺀다.
      const skipped = Array.isArray(record.skippedScopes) ? record.skippedScopes : [];
      recordScopes = record.scopes.filter(s => !skipped.includes(s));
    }
    if (recordScopes.some(s => !canRestoreScope(s))) throw restoreForbidden();
    // 회사 일정은 인계 당시 옮긴 목록(현재 상태가 아닌 고정 기록)의 회사 구분으로 판단한다.
    const movedWorkCompanies = (record.moved?.companyWork || []).map(wid => record.moved?.companyWorkCompanies?.[wid] || store.get('companyWork', wid)?.company || '');
    if (movedWorkCompanies.includes('PATH') && !canRestorePathWork) throw restoreForbidden();
    if (movedWorkCompanies.includes('SHIFT') && !canRestoreShiftWork) throw restoreForbidden();
    if (remainingProjects.length > 0 && !hasWorkspaceFeature(user, 'clients')) throw restoreForbidden();
    if (remainingPathCases.length > 0 && !canRestorePath) throw restoreForbidden();
    if (remainingWorkRows.some(w => w.company === 'PATH') && !hasWorkspaceFeature(user, 'path')) throw restoreForbidden();
    if (remainingWorkRows.some(w => w.company === 'SHIFT') && !hasWorkspaceFeature(user, 'lectures')) throw restoreForbidden();
    if (remainingChannels.length > 0 && !hasWorkspaceFeature(user, 'pages')) throw restoreForbidden();
    // 비관리자는 인계 때와 같은 기록 단위 열람 범위 안의 항목만 되돌릴 수 있다(검수 GE1) — 그사이 타 팀으로 옮겨진 항목이 섞여 있으면 거절.
    if (user.role !== 'admin' && (remainingProjects.length || remainingPathCases.length || remainingChannels.length)) {
      const visible = visibleRecordSets(user, { channelFeature: 'pages' });
      const outside = remainingProjects.some(pid => !visible.visibleProjectIds.has(pid))
        || remainingPathCases.some(cid => !visible.visiblePathCaseIds.has(cid))
        || remainingChannels.some(c => !visible.visibleChannelIds.has(c.id));
      if (outside) throw restoreForbidden();
    }

    const at = nowIso();
    // 복귀 대상 직원의 현재 활성 상태·역할·실제 남은 역이관 대상 범위별 권한 검증 (비활성·권한 회수 계정으로 소유권 역이관 차단)
    const targetBlockedReasons = [];
    const hasAnyRemaining = remainingProjects.length + remainingPathCases.length + remainingWorkRows.length + remainingChannels.length > 0;
    if (target.active !== true || target.role === 'viewer') {
      targetBlockedReasons.push('이용 중지되었거나 보기 전용 계정이에요.');
    } else if (hasAnyRemaining) {
      if (remainingProjects.length > 0 && !hasWorkspaceFeature(target, 'clients')) {
        targetBlockedReasons.push('광고 프로젝트 관리 권한이 없어요.');
      }
      if (remainingPathCases.length > 0 && !pathCases?.roleOf?.(target)) {
        targetBlockedReasons.push('LIFE 유학 상담 권한이 없어요.');
      }
      if (remainingWorkRows.some(w => w.company === 'PATH') && !hasWorkspaceFeature(target, 'path')) {
        targetBlockedReasons.push('LIFE 유학 상담 일정 권한이 없어요.');
      }
      if (remainingWorkRows.some(w => w.company === 'SHIFT') && !hasWorkspaceFeature(target, 'lectures')) {
        targetBlockedReasons.push('ACADEMY AI 강의 일정 권한이 없어요.');
      }
      if (remainingChannels.length > 0 && !hasWorkspaceFeature(target, 'pages')) {
        targetBlockedReasons.push('SNS 채널 관리 권한이 없어요.');
      }
    }
    if (targetBlockedReasons.length > 0) {
      throw fail(`복귀 대상 직원의 상태나 권한 때문에 담당을 자동으로 되돌릴 수 없어요(${targetBlockedReasons.join(' ')}). 권한을 복구하거나 부재 상태만 해제해 주세요.`, 409, 'TARGET_INELIGIBLE');
    }

    const restored = store.transaction(() => {
      const dirtyDownstream = new Map();

      function detachHopsForItem(hopIds, kindKey, itemId) {
        for (const hid of hopIds) {
          if (hid === handoffId) continue;
          const base = dirtyDownstream.get(hid) || store.get(OPS_KINDS.handoffs, hid);
          if (!base) continue;
          const rec = {
            ...base,
            moved: {
              ...base.moved,
              projects: [...(base.moved?.projects || [])],
              pathCases: [...(base.moved?.pathCases || [])],
              companyWork: [...(base.moved?.companyWork || [])],
              companyWorkCompanies: { ...(base.moved?.companyWorkCompanies || {}) },
              channels: [...(base.moved?.channels || [])],
              clearedReviewers: { ...(base.moved?.clearedReviewers || {}) },
              projectPrevTeamIds: { ...(base.moved?.projectPrevTeamIds || {}) },
            },
          };
          if (kindKey === 'channels') {
            rec.moved.channels = rec.moved.channels.filter(c => c.id !== itemId);
          } else {
            rec.moved[kindKey] = rec.moved[kindKey].filter(id => id !== itemId);
            if (kindKey === 'projects') {
              delete rec.moved.clearedReviewers[itemId];
              delete rec.moved.projectPrevTeamIds[itemId];
            }
            if (kindKey === 'companyWork') {
              delete rec.moved.companyWorkCompanies[itemId];
            }
          }
          rec.movedTotal = rec.moved.projects.length + rec.moved.pathCases.length + rec.moved.companyWork.length + rec.moved.channels.length;
          dirtyDownstream.set(rec.id, rec);
        }
      }

      // 실제 소유자 일치(actualOwner === holderId)를 확인한 경우에만 원장을 갱신·저장한다 (사전 검사와 100% 일치).
      function settleSingleItemLedgerIfOwnerMatches(kindKey, itemId, actualOwnerId) {
        const { holderId, matching, doc } = resolveHandoffHolder(kindKey, itemId, handoffId);
        if (!holderId || actualOwnerId !== holderId) return null;
        const removedHopIds = new Set();
        for (const d of matching) {
          const idx = d.hops.lastIndexOf(handoffId);
          const tail = idx >= 0 ? d.hops.slice(idx + 1) : [];
          for (const h of tail) removedHopIds.add(h);
          if (d.handoffId === handoffId) {
            d.status = 'restored';
            d.restoredAt = at;
          } else {
            d.currentHolderId = target.id;
            d.hops = idx >= 0 ? d.hops.slice(0, idx) : d.hops;
          }
        }
        store.put(OPS_KINDS.ledger, doc.key, doc);
        const stillUsedHops = new Set(doc.delegations.filter(d => d.status === 'active').flatMap(d => d.hops));
        const detachable = [...removedHopIds].filter(h => !stillUsedHops.has(h));
        return { holderId, downstreamHopIds: detachable };
      }

      const counts = { projects: 0, pathCases: 0, companyWork: 0, companyWorkPath: 0, companyWorkShift: 0, channels: 0 };
      const allowedRestoreProjects = new Set(remainingProjects);
      const allowedRestorePathCases = new Set(remainingPathCases);
      const allowedRestoreWorkIds = new Set(remainingWorkRows.map(w => w.id));
      const allowedRestoreChannelIds = new Set(remainingChannels.map(c => c.id));

      for (const pid of record.moved?.projects || []) {
        if (!allowedRestoreProjects.has(pid)) continue;
        const p = store.get('clientProjects', pid);
        if (!p || p.stage === 'archived') continue;
        const settled = settleSingleItemLedgerIfOwnerMatches('projects', pid, p.ownerId);
        if (!settled) continue;
        const { downstreamHopIds } = settled;
        const hopRecords = [record, ...downstreamHopIds.map(id => store.get(OPS_KINDS.handoffs, id)).filter(Boolean)];
        const clearedInChain = hopRecords.map(h => h.moved?.clearedReviewers?.[pid]).find(Boolean) || null;
        // 비활성·보기 전용·프로젝트 권한 회수된 검토자는 되살리지 않는다(검수 GE4).
        const clearedReviewer = clearedInChain ? store.get('users', clearedInChain) : null;
        const reviewerRestorable = Boolean(clearedReviewer && clearedReviewer.active === true && clearedReviewer.role !== 'viewer' && hasWorkspaceFeature(clearedReviewer, 'clients'));
        const restoredReviewer = !p.reviewerId && clearedInChain && reviewerRestorable ? clearedInChain : (p.reviewerId || null);
        const restoredTeamId = Object.hasOwn(record.moved?.projectPrevTeamIds || {}, pid)
          ? record.moved.projectPrevTeamIds[pid]
          : (target.teamId || p.teamId || null);
        store.put('clientProjects', pid, {
          ...p,
          ownerId: target.id,
          reviewerId: restoredReviewer === target.id ? null : restoredReviewer,
          teamId: restoredTeamId,
          revision: (Number(p.revision) || 0) + 1,
          updatedAt: at,
          history: [...(Array.isArray(p.history) ? p.history : []), { id: randomUUID(), action: `부재 복귀 원복 (${record.toUserName} → ${target.name})`, actor: user.id, at }].slice(-300),
        });
        detachHopsForItem(downstreamHopIds, 'projects', pid);
        counts.projects++;
      }
      for (const cid of movedPathCases) {
        if (!allowedRestorePathCases.has(cid)) continue;
        const c = store.get(PATH_CASE_KINDS.cases, cid);
        if (!c || c.status === 'closed') continue;
        const settled = settleSingleItemLedgerIfOwnerMatches('pathCases', cid, c.assigneeId);
        if (!settled) continue;
        store.put(PATH_CASE_KINDS.cases, cid, { ...c, assigneeId: target.id, revision: (Number(c.revision) || 0) + 1, updatedAt: at });
        detachHopsForItem(settled.downstreamHopIds, 'pathCases', cid);
        counts.pathCases++;
      }
      for (const wid of record.moved?.companyWork || []) {
        if (!allowedRestoreWorkIds.has(wid)) continue;
        const w = store.get('companyWork', wid);
        if (!w || w.status !== 'open') continue;
        const settled = settleSingleItemLedgerIfOwnerMatches('companyWork', wid, w.ownerId);
        if (!settled) continue;
        store.put('companyWork', wid, { ...w, ownerId: target.id, revision: (Number(w.revision) || 0) + 1, updatedAt: at });
        detachHopsForItem(settled.downstreamHopIds, 'companyWork', wid);
        counts.companyWork++;
        if (w.company === 'PATH') counts.companyWorkPath++;
        else if (w.company === 'SHIFT') counts.companyWorkShift++;
      }
      for (const chInfo of record.moved?.channels || []) {
        if (!allowedRestoreChannelIds.has(chInfo.id)) continue;
        const ch = store.get('channels', chInfo.id);
        if (!ch || ch.active === false || !Array.isArray(ch.ownerIds)) continue;
        const { holderId, matching, doc } = resolveHandoffHolder('channels', chInfo.id, handoffId, ch.ownerIds);
        if (!holderId || !ch.ownerIds.includes(holderId)) continue;
        const removedHopIds = new Set();
        for (const d of matching) {
          const idx = d.hops.lastIndexOf(handoffId);
          const tail = idx >= 0 ? d.hops.slice(idx + 1) : [];
          for (const h of tail) removedHopIds.add(h);
          if (d.handoffId === handoffId) {
            d.status = 'restored';
            d.restoredAt = at;
            if (!doc.directOwnerIds.includes(target.id)) doc.directOwnerIds.push(target.id);
          } else {
            d.currentHolderId = target.id;
            d.hops = idx >= 0 ? d.hops.slice(0, idx) : d.hops;
          }
        }
        store.put(OPS_KINDS.ledger, doc.key, doc);
        const activeDelegations = doc.delegations.filter(d => d.status === 'active');
        const nextOwners = [...new Set([...doc.directOwnerIds, ...activeDelegations.map(d => d.currentHolderId)])];
        if (!nextOwners.includes(target.id)) nextOwners.push(target.id);
        const updatedChannel = { ...ch, ownerIds: nextOwners, updatedAt: at };
        store.put('channels', chInfo.id, updatedChannel);
        recordChannelOwnerChange(user, ch, updatedChannel, at, `부재 복귀 원복 (${record.toUserName || '대리인'} → ${target.name || '직원'})`);
        const stillUsedHops = new Set(activeDelegations.flatMap(d => d.hops));
        const detachable = [...removedHopIds].filter(h => !stillUsedHops.has(h));
        detachHopsForItem(detachable, 'channels', chInfo.id);
        counts.channels++;
      }
      for (const updatedDown of dirtyDownstream.values()) {
        store.put(OPS_KINDS.handoffs, updatedDown.id, updatedDown);
        const downAbs = store.get(OPS_KINDS.absences, updatedDown.fromUserId);
        if (downAbs && downAbs.active === true && downAbs.handoffId === updatedDown.id) {
          const compMap = updatedDown.moved.companyWorkCompanies || {};
          let pCount = 0, sCount = 0;
          for (const wid of updatedDown.moved.companyWork) {
            const c = compMap[wid] || store.get('companyWork', wid)?.company;
            if (c === 'PATH') pCount++;
            else if (c === 'SHIFT') sCount++;
          }
          store.put(OPS_KINDS.absences, updatedDown.fromUserId, {
            ...downAbs,
            counts: {
              projects: updatedDown.moved.projects.length,
              pathCases: updatedDown.moved.pathCases.length,
              companyWork: updatedDown.moved.companyWork.length,
              companyWorkPath: pCount,
              companyWorkShift: sCount,
              channels: updatedDown.moved.channels.length,
            },
          });
        }
      }
      const restoredTotal = counts.projects + counts.pathCases + counts.companyWork + counts.channels;
      const next = { ...record, status: 'restored', restoredAt: at, restoredBy: user.id, restoredCounts: counts, restoredTotal };
      store.put(OPS_KINDS.handoffs, handoffId, next);
      store.put(OPS_KINDS.absences, target.id, { userId: target.id, active: false, restoredAt: at, handoffId });
      return next;
    });
    try { audit(user, 'member-handoff-restored', target.id, { handoffId, restoredTotal: restored.restoredTotal }); } catch (err) { console.error('[workspace-ops] audit failed:', err?.message || err); /* 감사 실패 격리 — 응답 성공은 유지 */ }
    const safeRestored = sanitizeHandoff(restored, viewerDomainPerms(user));
    return { ok: true, handoff: safeRestored, restoredTotal: safeRestored.restoredTotal };
  }

  // 3) 하루 마감 10초 요약
  function dailyWrapup(actor) {
    const user = liveUser(actor);
    const now = nowIso(), today = kstDay(now);
    const isToday = iso => Boolean(iso) && kstDay(iso) === today;

    const doneItems = [];
    // 오늘 업데이트·응대한 프로젝트
    if (clientProjects && hasWorkspaceFeature(user, 'clients')) {
      try {
        for (const p of clientProjects.workspace(user).projects || []) {
          const todayHist = (p.history || []).filter(h => h.actor === user.id && isToday(h.at) && !String(h.action || '').startsWith('부재 '));
          const todayMsgs = (p.messages || []).filter(m => m.author === 'staff' && m.authorId === user.id && isToday(m.at));
          if (todayHist.length || todayMsgs.length) {
            doneItems.push({ kind: 'project', title: p.title, detail: `프로젝트 업데이트 ${todayHist.length + todayMsgs.length}건`, href: '/?tab=crm&section=projects&project=' + encodeURIComponent(p.id) });
          }
        }
      } catch { /* 무시 */ }
    }

    // 오늘 처리한 문의 (관리자 본인 처리 건)
    if (websiteInquiries && user.role === 'admin') {
      try {
        for (const row of websiteInquiries.workspace(user).items || []) {
          if (row.classification?.isTest) continue;
          const actorMatch = row.updatedBy ? row.updatedBy === user.id : (!row.ownerId || row.ownerId === user.id);
          const doneAt = row.status === 'replied' ? (row.repliedAt || row.updatedAt) : (row.closedAt || row.updatedAt);
          if (['replied', 'closed'].includes(row.status) && actorMatch && isToday(doneAt)) {
            doneItems.push({ kind: 'inquiry', title: row.classification?.label || row.type || '문의', detail: row.status === 'replied' ? '답변 완료' : '종결', href: '/?tab=crm&section=inquiries&inquiryId=' + encodeURIComponent(row.id) });
          }
        }
      } catch { /* 무시 */ }
    }

    // 오늘 처리한 PATH 상담 (본인 담당 · 실제 답장/종료 시각 기준, 단순 인계 updatedAt 제외)
    if (pathCases && pathCases.roleOf?.(user)) {
      try {
        const personId = id => (typeof id === 'string' && id && id !== 'staff' && id !== 'student' && id !== 'system' ? id : '');
        // 답장·종료자 ID가 없는 상담은 그 행동이 일어난 시점에 실제로 담당하던 사람에게 귀속한다(검수 GE8·GA14).
        // 원장의 위임 이력 전체(활성·복귀·만료)를 구간 [createdAt, restoredAt || supersededAt || ∞)로 펼쳐 시각과 대조한다.
        // 위임 구간 밖이면 직접 재배정 시각(assignedAt)·최종 수정 시각(updatedAt)으로 행동 당시 담당자를 확정하고,
        // 확정할 수 없으면 자동 집계에서 뺀다(검수 R4 GA3·GA5·GA6) — 답변 뒤 재배정된 사람에게 오집계하지 않게.
        const holderAt = (c, iso) => {
          const t = Date.parse(iso || '');
          if (!Number.isFinite(t)) return '';
          // 1) 위임 원장의 모든 홉 구간(활성·복귀·만료)을 [createdAt, restoredAt || supersededAt || ∞)로 펼친다.
          const doc = store.get(OPS_KINDS.ledger, ledgerKey('pathCases', c.id));
          const delegations = (Array.isArray(doc?.delegations) ? doc.delegations : []).filter(d => d && Number.isFinite(Date.parse(d.createdAt || '')));
          const segments = [];
          for (const d of delegations) {
            const start = Date.parse(d.createdAt);
            const endIso = d.status === 'restored' ? d.restoredAt : d.status === 'superseded' ? d.supersededAt : null;
            const end = endIso && Number.isFinite(Date.parse(endIso)) ? Date.parse(endIso) : Infinity;
            // 연쇄 인계(hops)는 각 인계 기록의 시각·받는 사람으로 구간을 나눈다. 기록이 없으면 현재 보유자로 본다.
            const hops = (Array.isArray(d.hops) && d.hops.length ? d.hops : [d.handoffId])
              .map((hid, i) => {
                const h = hid ? store.get(OPS_KINDS.handoffs, hid) : null;
                const at = i === 0 ? start : Date.parse(h?.createdAt || '');
                return { at, holder: h?.toUserId || '' };
              })
              .filter(hop => Number.isFinite(hop.at));
            const lastIdx = hops.length - 1;
            hops.forEach((hop, i) => {
              const segEnd = i < lastIdx ? Math.min(hops[i + 1].at, end) : end;
              const holder = i === lastIdx ? (d.currentHolderId || hop.holder) : (hop.holder || d.currentHolderId);
              if (hop.at < segEnd) segments.push({ start: hop.at, end: segEnd, holder, rootOwnerId: d.rootOwnerId, status: d.status });
            });
          }
          const covering = segments.filter(seg => seg.start <= t && t < seg.end).sort((x, y) => y.start - x.start);
          const ended = segments.filter(seg => seg.end <= t).sort((x, y) => y.end - x.end)[0] || null;
          // 2) 명시적 재배정 이력: 행동 시각 직전(before)·직후(after) 항목.
          let before = null, after = null;
          if (Array.isArray(c.assignmentHistory)) {
            const history = c.assignmentHistory
              .map(row => ({ at: Date.parse(row?.at || ''), assigneeId: row?.assigneeId || '', fromAssigneeId: row?.fromAssigneeId || '' }))
              .filter(row => Number.isFinite(row.at))
              .sort((x, y) => x.at - y.at);
            const prior = history.filter(row => row.at <= t);
            before = prior.length ? prior[prior.length - 1] : null;
            after = history.find(row => row.at > t) || null;
          }
          const updatedMs = Date.parse(c.updatedAt || '');
          const modifiedAfterAction = Number.isFinite(updatedMs) && updatedMs > t;
          // 우선순위 1) 대리 기간 중의 행동은 그 구간 보유자로 확정한다. 단, 위임 도중 더 늦게 일어난 명시적 재배정이 있으면 그것을 따른다.
          if (covering.length) {
            if (before && before.at > covering[0].start) return before.assigneeId || '';
            return covering[0].holder || '';
          }
          // 우선순위 2) 명시적 재배정 이력으로 확정한다(검수 R5 GA3·GA7).
          if (Array.isArray(c.assignmentHistory)) {
            if (before && (!ended || before.at >= ended.end)) return before.assigneeId || '';
            // 직전 이력이 없거나 그 뒤 위임이 끝났어도, 행동과 다음 재배정 사이에 위임 시작·종료가 끼지 않았다면
            // 그 재배정 직전 담당자(fromAssigneeId)가 행동 당시 담당자다.
            if (after && after.fromAssigneeId
              && !segments.some(seg => (t < seg.start && seg.start < after.at) || (t < seg.end && seg.end < after.at))) {
              return after.fromAssigneeId;
            }
            if (before && ended?.status === 'restored' && ended.end > before.at) {
              return c.assigneeId === ended.rootOwnerId && !modifiedAfterAction ? (ended.rootOwnerId || '') : '';
            }
          }
          // 우선순위 3) 재배정 시각·최종 수정 시각으로 확정할 수 있을 때만 귀속하고, 추정으로 오집계하지 않는다(검수 R5 GA4·GA8·GA9).
          const assignedMs = Date.parse(c.assignedAt || '');
          const assignedAtValid = Number.isFinite(assignedMs);
          const stableAfterAction = Number.isFinite(updatedMs) && updatedMs <= t;
          if (!segments.length) {
            // 배정 시각·수정 시각이 모두 행동 이전으로 확인될 때만 지금 담당자로 확정한다. 그 밖(구형 미확정 상담)은 자동 집계에서 뺀다.
            return assignedAtValid && assignedMs <= t && stableAfterAction ? (c.assigneeId || '') : '';
          }
          const earliest = [...segments].sort((x, y) => x.start - y.start)[0];
          if (t < earliest.start) {
            if (assignedAtValid && assignedMs > t) return '';
            return earliest.rootOwnerId || '';
          }
          if (ended) {
            // 원복 뒤 배정되고 그 뒤 행동, 이후 변동 없음 → 지금 담당자로 확정.
            if (assignedAtValid && assignedMs >= ended.end) {
              return assignedMs <= t && stableAfterAction ? (c.assigneeId || '') : '';
            }
            // 배정 시각이 없거나 위임 종료 전의 옛 배정 시각이면, 원복 뒤 변동 없이 원래 소유자로 남은 경우만 확정한다.
            return ended.status === 'restored' && c.assigneeId === ended.rootOwnerId && !modifiedAfterAction ? (ended.rootOwnerId || '') : '';
          }
          return '';
        };
        for (const c of pathCases.list(user).items || []) {
          const replier = personId(c.lastReplyBy), closer = personId(c.closedBy);
          const doneAt = c.status === 'answered' ? (c.answeredAt || c.lastReplyAt || '') : (c.closedAt || '');
          const isMine = c.status === 'answered'
            ? (replier ? replier === user.id : holderAt(c, c.lastReplyAt || c.answeredAt) === user.id)
            : (closer ? closer === user.id : holderAt(c, c.closedAt || c.updatedAt) === user.id);
          if (['answered', 'closed'].includes(c.status) && isMine && isToday(doneAt)) {
            doneItems.push({ kind: 'path', title: c.wants || '유학 정착 상담', detail: c.status === 'answered' ? '학생 답장 완료' : '상담 종료', href: '/?tab=crm&section=path&caseId=' + encodeURIComponent(c.id) });
          }
        }
      } catch { /* 무시 */ }
    }

    // 오늘 완료한 PATH/SHIFT 일정
    if (companyWork) {
      for (const co of ['PATH', 'SHIFT']) {
        if (!hasWorkspaceFeature(user, co === 'PATH' ? 'path' : 'lectures')) continue;
        try {
          for (const w of companyWork.workspace(user, co).items || []) {
            if (w.ownerId === user.id && w.status === 'done' && isToday(w.updatedAt)) {
              doneItems.push({ kind: 'schedule', title: w.title, detail: `${co === 'PATH' ? '정착' : '강의'} 일정 완료`, href: co === 'PATH' ? '/?tab=crm&section=path' : '/?tab=lectures' });
            }
          }
        } catch { /* 무시 */ }
      }
    }

    // 내일 / 이어서 할 최우선 3건
    const nextPriorities = [];
    if (crmHub) {
      try {
        const urgent = crmHub.urgentQueue(user).items || [];
        for (const item of urgent.slice(0, 3)) {
          nextPriorities.push({ title: item.title, detail: item.waitingHours ? `${item.waitingHours}시간 대기` : (item.dueDate || '우선 확인'), href: item.href });
        }
      } catch { /* 무시 */ }
    }
    if (nextPriorities.length < 3 && companyWork) {
      try {
        const mine = companyWork.mine(user).items || [];
        for (const row of mine) {
          if (nextPriorities.length >= 3) break;
          nextPriorities.push({ title: row.title, detail: row.date || '예정 일정', href: row.href });
        }
      } catch { /* 무시 */ }
    }

    const lines = [
      `[${today} 하루 마감 요약 - ${user.name || '담당자'}]`,
      '',
      `오늘 처리한 일 (${doneItems.length}건)`,
      ...(doneItems.length ? doneItems.slice(0, 8).map(item => `- ${item.title} (${item.detail})`) : ['- 시스템에 기록된 완료 건이 아직 없어요.']),
      '',
      `내일 먼저 이어 할 일 (${nextPriorities.length}건)`,
      ...(nextPriorities.length ? nextPriorities.map((item, i) => `${i + 1}. ${item.title} (${item.detail})`) : ['- 긴급하게 대기 중인 일이 없어요.']),
    ];

    return {
      date: today,
      userName: user.name || '담당자',
      doneCount: doneItems.length,
      doneItems: doneItems.slice(0, 20),
      nextPriorities,
      summaryText: lines.join('\n'),
      generatedAt: now,
    };
  }

  // 4) 관리자 통합 운영 현황 요약 (자동화 · 워크플로우 · 시스템 건강)
  function opsHealthSummary(actor) {
    const user = liveUser(actor);
    if (user.role !== 'admin') throw fail('통합 운영 현황은 회사 관리자만 볼 수 있어요.', 403, 'FORBIDDEN');
    const now = nowIso();
    const alerts = [];
    const cards = [];
    let problemCount = 0;
    let pendingCount = 0;

    // 자동화 상태
    if (typeof readAutomationHealth === 'function') {
      try {
        const ah = readAutomationHealth(user);
        const issues = Array.isArray(ah?.issues) ? ah.issues : [];
        const manual = Array.isArray(ah?.manual) ? ah.manual : [];
        problemCount += issues.length;
        const autoSubText = issues.length
          ? (manual.length ? `자동화 오류 ${issues.length}건, 직접 확인 ${manual.length}건` : `자동화 이상 ${issues.length}건 확인 필요`)
          : (manual.length ? `직접 확인 ${manual.length}건` : '멈춘 자동화 없음');
        cards.push({
          id: 'automation',
          title: '작업실 자동화',
          status: issues.length ? 'alert' : manual.length ? 'warn' : 'ok',
          metricLabel: '조치 필요',
          metricValue: issues.length,
          subText: autoSubText,
        });
        for (const issue of issues.slice(0, 6)) {
          alerts.push({ source: 'automation', tone: 'alert', title: issue.title || '자동화 오류', detail: issue.text || issue.statusLabel || '', section: 'automation' });
        }
      } catch (err) {
        problemCount += 1;
        cards.push({ id: 'automation', title: '작업실 자동화', status: 'alert', metricLabel: '조회 오류', metricValue: 1, subText: '상태를 읽지 못했어요' });
        alerts.push({ source: 'automation', tone: 'alert', title: '작업실 자동화 상태를 불러오지 못했어요', detail: String(err?.message || '점검 중 오류가 발생했어요.').slice(0, 180), section: 'automation' });
      }
    }

    // 워크플로우 계기판
    if (typeof workflowBoardRead === 'function') {
      try {
        const wf = workflowBoardRead(user);
        const snap = wf?.hasSnapshot ? wf.snapshot : null;
        const flows = Array.isArray(snap?.workflows) ? snap.workflows : [];
        const attn = flows.filter(f => f.status === 'attention');
        pendingCount += attn.length;
        cards.push({
          id: 'workflows',
          title: '자동화 워크플로우',
          status: !snap ? 'off' : attn.length ? 'warn' : 'ok',
          metricLabel: '확인 필요',
          metricValue: attn.length,
          subText: snap ? `전체 ${flows.length}개 중 가동 ${flows.filter(f => f.status === 'active' || f.status === 'running').length}개` : '스냅샷 아직 없음',
        });
        for (const item of attn.slice(0, 5)) {
          alerts.push({ source: 'workflows', tone: 'warn', title: item.name || item.id || '워크플로우 확인 필요', detail: item.note || item.reason || '', section: 'workflows' });
        }
      } catch (err) {
        problemCount += 1;
        cards.push({ id: 'workflows', title: '자동화 워크플로우', status: 'alert', metricLabel: '조회 오류', metricValue: 1, subText: '계기판을 읽지 못했어요' });
        alerts.push({ source: 'workflows', tone: 'alert', title: '워크플로우 계기판을 불러오지 못했어요', detail: String(err?.message || '점검 중 오류가 발생했어요.').slice(0, 180), section: 'workflows' });
      }
    }

    // 시스템 건강 (RSI)
    if (typeof rsiHealthRead === 'function') {
      try {
        const rsi = rsiHealthRead(user);
        const proposals = Array.isArray(rsi?.proposals) ? rsi.proposals.filter(p => !p.decision) : [];
        pendingCount += proposals.length;
        cards.push({
          id: 'rsi',
          title: '시스템 건강 및 제안',
          // 아직 한 번도 받지 못한 판은 정상으로 세지 않는다(검수 GE9).
          status: !rsi?.receivedAt ? 'off' : proposals.length ? 'warn' : 'ok',
          metricLabel: '승인 대기',
          metricValue: proposals.length,
          subText: rsi?.receivedAt ? '최신 판 수신됨' : '아직 수신된 판 없음',
        });
        for (const prop of proposals.slice(0, 5)) {
          alerts.push({ source: 'rsi', tone: 'warn', title: prop.title || '재설계 제안', detail: prop.gain || prop.question || prop.summary || '', section: 'rsi' });
        }
      } catch (err) {
        problemCount += 1;
        cards.push({ id: 'rsi', title: '시스템 건강 및 제안', status: 'alert', metricLabel: '조회 오류', metricValue: 1, subText: '시스템 건강을 읽지 못했어요' });
        alerts.push({ source: 'rsi', tone: 'alert', title: '시스템 건강 상태를 불러오지 못했어요', detail: String(err?.message || '점검 중 오류가 발생했어요.').slice(0, 180), section: 'rsi' });
      }
    }

    return {
      generatedAt: now,
      problemCount,
      pendingCount,
      healthyCount: cards.filter(c => c.status === 'ok').length,
      alerts,
      cards,
    };
  }

  return {
    globalSearch,
    memberWorkload,
    handoffMember,
    restoreHandoff,
    dailyWrapup,
    opsHealthSummary,
    listAbsences,
  };
}
