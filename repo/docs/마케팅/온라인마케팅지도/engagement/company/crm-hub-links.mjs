import { randomUUID } from 'node:crypto';
import { CRM_KINDS, CRM_ID_RE, sha256, normalizeEmail, extractEmail } from './crm-hub-values.mjs';

import { createCrmMerges } from './crm-hub-merges.mjs';

export function createCrmLinks({ store, nowIso, profiles }) {
  // ── 불변 고객 UUID(crm:<uuid>) 식별 계층 ─────────────────────────────────────────
  // 모든 고객 카드는 바뀌지 않는 crm:<uuid>를 1차 키로 쓴다. 프로젝트 · 문의 · PATH 상담은 crmEntityLinks로 한 고객에 1:1로 묶이고,
  // 강한 식별자(email:<해시> · synk:<id>)는 crmIdentityIndex로 새 엔티티를 기존 고객에 붙일 때만 쓴다.
  // 이메일이 바뀌어도 고객 UUID는 유지되고(단독), 다른 고객과 같아지면 병합 + 리디렉션 툼스톤(mergedInto), 공유 고객에서 갈라지면 분리한다.
  // 프로필 문서에는 평문 이메일을 두지 않는다(익명화 은퇴 뒤에도 사본이 남지 않게). 이메일은 호출자가 볼 수 있는 원본 엔티티에서만 채운다.

  function runAtomic(fn) {
    if (store.db?.isTransaction === true) return fn();
    return store.transaction(fn);
  }

  const newCustomerId = () => 'crm:' + randomUUID().toLowerCase();
  const isCustomerId = id => typeof id === 'string' && CRM_ID_RE.test(id);

  // 리디렉션 툼스톤을 끝까지 따라간다(횟수 상한 없이 순환만 막는다)
  function resolveCustomerId(id) {
    let cur = typeof id === 'string' ? id : '';
    const seen = new Set();
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const doc = store.get(CRM_KINDS.profiles, cur);
      const next = doc && typeof doc === 'object' ? doc.mergedInto : null;
      if (!isCustomerId(next) || next === cur) break;
      cur = next;
    }
    return cur;
  }

  function activeProfileRaw(id) {
    const raw = id ? store.get(CRM_KINDS.profiles, id) : null;
    return raw && typeof raw === 'object' && !raw.mergedInto ? raw : null;
  }

  const emailIdentity = email => (email ? 'email:' + sha256(email).slice(0, 24) : '');
  const payloadHashOf = row => (typeof row?.payload === 'string' ? sha256(row.payload).slice(0, 16) : '');

  function projectEmail(proj) {
    if (!proj || proj.studio?.request?.retiredAt) return '';
    return extractEmail(proj.contact || proj.studio?.request?.contact?.email || proj.studio?.request?.answers?.email || '');
  }

  function projectEntity(proj) {
    if (!proj?.id || proj.studio?.request?.retiredAt) return null;
    const email = projectEmail(proj);
    return { entityKey: 'project:' + proj.id, entityType: 'project', entityId: proj.id, identKey: emailIdentity(email) };
  }

  // 원본 payload가 그대로면(해시 일치) 복호화하지 않고 마지막 식별자를 재사용한다. 복호화가 실패하면 이메일 삭제로 오판하지 않는다.
  // decryptCache(payloadHash -> identKey): 한 번의 동기화 안에서 같은 원본을 두 번 복호화하지 않는다
  function inquiryEntity(row, existingLink = null, decryptCache = null) {
    if (!row?.id || row.classification?.isTest === true) return null;
    const base = { entityKey: 'inquiry:' + row.id, entityType: 'inquiry', entityId: row.id };
    const payloadHash = payloadHashOf(row);
    if (payloadHash && existingLink && existingLink.payloadHash === payloadHash) {
      return { ...base, identKey: existingLink.lastIdentityKey || '', payloadHash };
    }
    if (payloadHash && decryptCache?.has(payloadHash)) return { ...base, identKey: decryptCache.get(payloadHash), payloadHash };
    let email = '';
    try {
      const data = row.payload ? store.decrypt(row.payload) : row;
      email = normalizeEmail(data?.email || '');
    } catch {
      return { ...base, identKey: null, unreadable: true, payloadHash: '', email: '' };
    }
    const identKey = emailIdentity(email);
    if (payloadHash && decryptCache) decryptCache.set(payloadHash, identKey);
    return { ...base, identKey, payloadHash };
  }

  function pathEntity(c) {
    if (!c?.id) return null;
    const synk = typeof c.synkUserId === 'string' && /^[a-z0-9-]{8,64}$/i.test(c.synkUserId.trim()) ? c.synkUserId.trim().toLowerCase() : '';
    return { entityKey: 'path:' + c.id, entityType: 'path', entityId: c.id, identKey: synk ? 'synk:' + synk : '' };
  }

  function collectEntities(links, decryptCache = null) {
    const entities = new Map();
    const add = ent => { if (ent && !entities.has(ent.entityKey)) entities.set(ent.entityKey, ent); };
    for (const proj of store.all('clientProjects')) add(projectEntity(proj));
    for (const row of store.all('websiteInquiries')) add(inquiryEntity(row, row?.id ? links.get('inquiry:' + row.id) || null : null, decryptCache));
    for (const c of store.all('pathCases')) add(pathEntity(c));
    return entities;
  }

  // 휴면 링크(dormant: 테스트로 분류돼 숨겨졌지만 원본이 남은 문의)는 활성 링크 · 개수 · 색인 판정에서 완전히 뺀다
  function loadLinks() {
    const links = new Map(), dormantLinks = new Map();
    for (const link of store.all(CRM_KINDS.entityLinks)) {
      if (!link?.entityKey || !isCustomerId(link.customerId)) continue;
      if (link.dormant === true) dormantLinks.set(link.entityKey, link);
      else links.set(link.entityKey, link);
    }
    return { links, dormantLinks };
  }

  // 휴면 링크 중 원본 문의가 아예 사라진 것(삭제)은 정리 대상이다
  const dormantGone = link => !link?.entityId || !store.get('websiteInquiries', link.entityId);

  // 복호화할 수 없는 문의는 마지막으로 확인한 식별자를 그대로 쓰는 것으로 본다
  const effectiveIdent = (ent, link) => (ent?.unreadable ? (link?.lastIdentityKey || '') : (ent?.identKey || ''));
  const bumpCount = (map, key, delta) => {
    if (!key) return;
    const next = (map.get(key) || 0) + delta;
    if (next > 0) map.set(key, next);
    else map.delete(key);
  };

  // override: 저장 훅이 막 저장한 행으로 엔티티 하나를 바꿔 끼운다(ent가 null이면 제거)
  function loadCtx(override = null, decryptCache = null) {
    const { links, dormantLinks } = loadLinks();
    const entities = collectEntities(links, decryptCache);
    if (override) {
      if (override.ent) entities.set(override.key, override.ent);
      else entities.delete(override.key);
    }
    const customerEntityCounts = new Map();
    // linkedIdentCounts(`${ownerId}\n${identKey}` -> 수): ownerId에 묶인 활성 엔티티 중 지금 identKey를 쓰는 수(O(1) 색인 생존 판정)
    // ownerIdents(ownerId -> Set<identKey>): 병합 때 카운터를 O(k)로 옮기기 위한 역참조
    const ctx = { entities, links, dormantLinks, customerEntityCounts, linkedIdentCounts: new Map(), ownerIdents: new Map() };
    for (const [key, ent] of entities) {
      const link = links.get(key) || null;
      if (!link) continue;
      const ownerId = resolveCustomerId(link.customerId);
      bumpCount(customerEntityCounts, ownerId, 1);
      bumpOwnerIdent(ctx, ownerId, effectiveIdent(ent, link), 1);
    }
    return ctx;
  }

  function bumpOwnerIdent(ctx, ownerId, identKey, delta) {
    if (!ownerId || !identKey || !delta) return;
    const key = ownerId + '\n' + identKey;
    bumpCount(ctx.linkedIdentCounts, key, delta);
    if (ctx.linkedIdentCounts.has(key)) {
      if (!ctx.ownerIdents.has(ownerId)) ctx.ownerIdents.set(ownerId, new Set());
      ctx.ownerIdents.get(ownerId).add(identKey);
      return;
    }
    const set = ctx.ownerIdents.get(ownerId);
    if (!set) return;
    set.delete(identKey);
    if (!set.size) ctx.ownerIdents.delete(ownerId);
  }

  // 병합 뒤 열람 참조 복구에 쓰는 고객별 활성 프로젝트 · PATH 상담 ID(병합 · 분리 때만 부르는 O(N) 경로)
  function linkedIdsOf(ctx, customerIds) {
    const ids = new Set(customerIds.filter(Boolean));
    const out = { projects: new Set(), pathCases: new Set() };
    for (const [key, link] of ctx.links) {
      const ent = ctx.entities.get(key);
      if (!ent || !ids.has(resolveCustomerId(link.customerId))) continue;
      if (ent.entityType === 'project') out.projects.add(ent.entityId);
      else if (ent.entityType === 'path') out.pathCases.add(ent.entityId);
    }
    return out;
  }

  function customerAlive(ctx, id) {
    if (!isCustomerId(id)) return false;
    return (ctx.customerEntityCounts.get(id) || 0) > 0 || Boolean(activeProfileRaw(id));
  }

  function indexTarget(ctx, identKey) {
    if (!identKey) return '';
    const idx = store.get(CRM_KINDS.identityIndex, identKey);
    if (!idx || !isCustomerId(idx.customerId)) return '';
    const id = resolveCustomerId(idx.customerId);
    return customerAlive(ctx, id) ? id : '';
  }

  function putIndex(identKey, customerId, at) {
    if (!identKey) return;
    const prev = store.get(CRM_KINDS.identityIndex, identKey);
    if (prev?.customerId === customerId) return;
    store.put(CRM_KINDS.identityIndex, identKey, { identityKey: identKey, customerId, updatedAt: at });
  }

  // ownerId에 묶인 활성 엔티티가 더는 쓰지 않는 구 식별자 색인만 정리한다(O(1) 카운터 판정, 엔티티 전체 순회 없음).
  // 미연결 엔티티는 색인을 붙잡지 못한다(삭제 · 테스트 분류된 엔티티의 구 색인이 새 고객을 가로채지 않게).
  // 다른 살아 있는 고객을 가리키는 색인은 건드리지 않는다.
  function dropIndexIfUnused(ctx, identKey, ownerId) {
    if (!identKey) return;
    const idx = store.get(CRM_KINDS.identityIndex, identKey);
    if (!idx) return;
    if (ownerId && (ctx.linkedIdentCounts.get(ownerId + '\n' + identKey) || 0) > 0) return;
    const pointsTo = resolveCustomerId(idx.customerId);
    if (ownerId && pointsTo !== ownerId && customerAlive(ctx, pointsTo)) return;
    store.remove(CRM_KINDS.identityIndex, identKey);
  }

  function putLink(ctx, ent, customerId, at) {
    const prev = ctx.links.get(ent.entityKey) || null;
    const link = {
      entityKey: ent.entityKey,
      entityType: ent.entityType,
      entityId: ent.entityId,
      customerId,
      lastIdentityKey: ent.identKey || '',
      ...(ent.entityType === 'inquiry' ? { payloadHash: ent.payloadHash || '' } : {}),
      updatedAt: at,
    };
    store.put(CRM_KINDS.entityLinks, ent.entityKey, link);
    ctx.dormantLinks?.delete(ent.entityKey);
    if (ctx.entities.has(ent.entityKey)) {
      const live = ctx.entities.get(ent.entityKey);
      if (prev) {
        const prevOwner = resolveCustomerId(prev.customerId);
        bumpCount(ctx.customerEntityCounts, prevOwner, -1);
        bumpOwnerIdent(ctx, prevOwner, effectiveIdent(live, prev), -1);
      }
      const nextOwner = resolveCustomerId(customerId);
      bumpCount(ctx.customerEntityCounts, nextOwner, 1);
      bumpOwnerIdent(ctx, nextOwner, effectiveIdent(live, link), 1);
    }
    ctx.links.set(ent.entityKey, link);
    return link;
  }

  // 예전 구조가 프로필에 남긴 평문 이메일 사본을 지운다(revision은 그대로: 사용자 내용 변경이 아님)
  function scrubProfileEmail(id) {
    const raw = activeProfileRaw(id);
    if (!raw || !raw.email) return;
    const { email: _email, ...rest } = raw;
    store.put(CRM_KINDS.profiles, id, rest);
  }

  const { mergeCustomerInto, restoreDetachedOn, splitEntityData } = createCrmMerges({
    store, profiles, activeProfileRaw, linkedIdsOf, isCustomerId, bumpCount, bumpOwnerIdent,
  });

  // dropIndex: false면 색인 정리는 호출자가 전체 상태를 본 뒤 staleIndexKeys로 한 번에 한다(조기 삭제 금지)
  function unlinkEntity(ctx, entityKey, link, { dropIndex = true } = {}) {
    // GA5: 원본이 남아 있는 문의(테스트로 분류돼 숨김)는 링크를 지우지 않고 휴면으로 남긴다 — 테스트 분류를 되돌리면 원래 고객 UUID · 메모 · 태그로 복귀한다.
    // 삭제된 문의 · 은퇴 프로젝트 · 파기된 PATH 상담은 링크를 지운다. 어느 쪽이든 활성 링크 · 색인에서는 즉시 빠진다.
    const liveInquiry = entityKey.startsWith('inquiry:') && link?.entityId && store.get('websiteInquiries', link.entityId);
    if (liveInquiry) {
      const dormant = { ...link, dormant: true, updatedAt: nowIso() };
      store.put(CRM_KINDS.entityLinks, entityKey, dormant);
      ctx.dormantLinks?.set(entityKey, dormant);
    } else {
      store.remove(CRM_KINDS.entityLinks, entityKey);
    }
    const ownerId = resolveCustomerId(link?.customerId);
    if (ctx.entities.has(entityKey)) {
      bumpCount(ctx.customerEntityCounts, ownerId, -1);
      bumpOwnerIdent(ctx, ownerId, effectiveIdent(ctx.entities.get(entityKey), link), -1);
    }
    ctx.links.delete(entityKey);
    if (dropIndex) dropIndexIfUnused(ctx, link?.lastIdentityKey || '', ownerId);
    scrubProfileEmail(ownerId);
  }

  function entityNeedsSync(ent, link) {
    if (!ent) return Boolean(link);
    if (!link) return true;
    // 복호화할 수 없는 문의는 기존 연결 · 마지막 식별자 · 색인을 그대로 둔다
    if (ent.unreadable === true) return false;
    if (resolveCustomerId(link.customerId) !== link.customerId) return true;
    if ((link.lastIdentityKey || '') !== ent.identKey) return true;
    if (ent.entityType === 'inquiry' && (link.payloadHash || '') !== (ent.payloadHash || '')) return true;
    return Boolean(ent.identKey) && !store.get(CRM_KINDS.identityIndex, ent.identKey);
  }

  // 엔티티 하나를 현재 강한 식별자에 맞춰 불변 고객 UUID에 다시 묶는다(호출자가 원자 구간을 연다)
  function syncEntity(ctx, entityKey, at) {
    const ent = ctx.entities.get(entityKey) || null;
    const link = ctx.links.get(entityKey) || null;
    if (!entityNeedsSync(ent, link)) return false;
    if (!ent) {
      unlinkEntity(ctx, entityKey, link);
      return true;
    }
    const identKey = ent.identKey || '';
    if (!link) {
      // GA5: 휴면 링크가 있으면(테스트 분류에서 복귀) 원래 고객으로 돌아간다.
      // 그사이 같은 식별자의 다른 고객(idxTarget)이 생겼으면, 원래 고객이 비어 있을 때만(단독 문의) 병합하고 동료 엔티티가 남아 있으면 합치지 않는다.
      const dormant = ctx.dormantLinks?.get(entityKey) || null;
      const dormantId = dormant && isCustomerId(dormant.customerId) ? resolveCustomerId(dormant.customerId) : '';
      const idxTarget = indexTarget(ctx, identKey);
      // A3/GA4(R3): 휴면 사이 원래 고객의 남은 동료가 다른 식별자로 바뀌었거나 다른 고객으로 병합됐으면 원래 고객으로 돌아가지 않는다.
      // 원래 고객이 비어 있거나(단독 문의) 지금도 같은 식별자를 쓰는 동료가 있을 때만 복귀한다
      const dormantCompatible = Boolean(dormantId) && (
        (ctx.customerEntityCounts.get(dormantId) || 0) === 0
        || (Boolean(identKey) && (ctx.linkedIdentCounts.get(dormantId + '\n' + identKey) || 0) > 0)
      );
      let customerId;
      if (dormantId && idxTarget && idxTarget !== dormantId) {
        if ((ctx.customerEntityCounts.get(dormantId) || 0) === 0) mergeCustomerInto(dormantId, idxTarget, at, ctx);
        customerId = idxTarget;
      } else {
        customerId = idxTarget || (dormantCompatible ? dormantId : '') || newCustomerId();
      }
      putLink(ctx, ent, customerId, at);
      putIndex(identKey, customerId, at);
      ctx.dormantLinks?.delete(entityKey);
      // A3: 기존 고객에 합류하면 떼어 둔 참조를 복구한다
      if (idxTarget || dormantCompatible) restoreDetachedOn(ctx, customerId, at);
      return true;
    }
    const prevIdentityKey = link.lastIdentityKey || '';
    const currentId = resolveCustomerId(link.customerId);
    if (prevIdentityKey === identKey) {
      // 식별자는 그대로인데 병합 리디렉션 해소 · 문의 원본 해시 갱신 · 색인 보충만 필요한 경우
      if (link.customerId !== currentId || (ent.entityType === 'inquiry' && (link.payloadHash || '') !== (ent.payloadHash || ''))) {
        putLink(ctx, ent, currentId, at);
      }
      putIndex(identKey, currentId, at);
      return true;
    }
    // 이 엔티티 자신도 currentId에 세어져 있으므로 1보다 크면 동료가 있다(O(1))
    const hasOtherOnCurrent = (ctx.customerEntityCounts.get(currentId) || 0) > 1;
    const targetId = indexTarget(ctx, identKey);
    if (!hasOtherOnCurrent) {
      if (!targetId || targetId === currentId) {
        // B1a: 단독 엔티티의 이메일 추가·오타 정정·비움 — 고객 UUID와 메모·태그·브랜드킷·revision 유지(평문 이메일은 프로필에 적지 않음)
        putLink(ctx, ent, currentId, at);
        scrubProfileEmail(currentId);
        dropIndexIfUnused(ctx, prevIdentityKey, currentId);
        putIndex(identKey, currentId, at);
      } else {
        // B1b: 단독 엔티티가 다른 기존 고객의 식별자와 같아짐 — currentId를 targetId로 원자 병합
        putLink(ctx, ent, targetId, at);
        mergeCustomerInto(currentId, targetId, at, ctx);
        dropIndexIfUnused(ctx, prevIdentityKey, targetId);
        putIndex(identKey, targetId, at);
      }
      return true;
    }
    // B2: 공유 고객에서 한 엔티티만 식별자가 달라짐 — 동료 엔티티는 currentId에 두고 이 엔티티만 분리
    const joinsExisting = Boolean(targetId && targetId !== currentId);
    const destId = joinsExisting ? targetId : newCustomerId();
    putLink(ctx, ent, destId, at);
    dropIndexIfUnused(ctx, prevIdentityKey, currentId);
    putIndex(identKey, destId, at);
    splitEntityData(currentId, destId, ent, at, ctx);
    if (joinsExisting) restoreDetachedOn(ctx, destId, at);
    return true;
  }

  // 2단계: 낡은 색인(맞교환 · 오타 정정 · 타 고객 이동 · 고아 프로필 · 삭제 엔티티 잔재)을 찾는다. 색인 (k -> owner)는 아래 둘 중 하나일 때만 유지한다
  //  - staying: owner에 묶인 활성 엔티티 중 지금 k를 쓰는 것이 있다
  //  - owner에 묶인 활성 엔티티가 k를 떠나는 중(lastIdentityKey === k, 지금 식별자는 다름)이고 같은 k를 쓰는 미연결 엔티티가 있다
  //    (3단계에서 그 미연결 동료가 원래 고객에 먼저 묶인다 — 저장 훅과 같은 귀속)
  //  그 밖(고객 UUID가 아닌 대상, 엔티티 0개 고아, 미연결 엔티티만 쓰는 식별자 등)은 모두 삭제한다
  function staleIndexKeys(ctx) {
    const staying = new Set(), activeLeavers = new Set(), unlinkedIdents = new Set();
    for (const [key, ent] of ctx.entities) {
      const link = ctx.links.get(key) || null;
      if (!link) {
        if (ent.identKey) unlinkedIdents.add(ent.identKey);
        continue;
      }
      const owner = resolveCustomerId(link.customerId);
      const ident = effectiveIdent(ent, link);
      if (ident) staying.add(owner + '\n' + ident);
      const last = link.lastIdentityKey || '';
      if (last && ident !== last) activeLeavers.add(owner + '\n' + last);
    }
    const out = [];
    for (const idx of store.all(CRM_KINDS.identityIndex)) {
      const k = idx?.identityKey;
      if (typeof k !== 'string' || !k) continue;
      if (!isCustomerId(idx.customerId)) { out.push(k); continue; }
      const owner = resolveCustomerId(idx.customerId);
      if (staying.has(owner + '\n' + k)) continue;
      if (activeLeavers.has(owner + '\n' + k) && unlinkedIdents.has(k)) continue;
      out.push(k);
    }
    return out;
  }

  function syncPending(ctx) {
    for (const [key, ent] of ctx.entities) if (entityNeedsSync(ent, ctx.links.get(key) || null)) return true;
    for (const key of ctx.links.keys()) if (!ctx.entities.has(key)) return true;
    for (const link of ctx.dormantLinks.values()) if (dormantGone(link)) return true;
    return staleIndexKeys(ctx).length > 0;
  }

  // 전체 엔티티를 동기화한다. 바뀐 것이 없으면 쓰기 0건(트랜잭션도 열지 않음)
  function syncAllEntities() {
    const decryptCache = new Map();
    if (!syncPending(loadCtx(null, decryptCache))) return 0;
    return runAtomic(() => {
      const ctx = loadCtx(null, decryptCache);
      const at = nowIso();
      let changed = 0;
      // 1단계: 사라진 · 은퇴한 · 테스트 분류된 엔티티의 링크만 푼다(색인은 여기서 지우지 않는다 — 2단계가 전체 상태를 보고 판정)
      for (const key of [...ctx.links.keys()]) {
        if (ctx.entities.has(key)) continue;
        unlinkEntity(ctx, key, ctx.links.get(key), { dropIndex: false });
        changed++;
      }
      // 원본 문의가 삭제된 휴면 링크는 지운다
      for (const [key, link] of [...ctx.dormantLinks]) {
        if (!dormantGone(link)) continue;
        store.remove(CRM_KINDS.entityLinks, key);
        ctx.dormantLinks.delete(key);
        changed++;
      }
      // 2단계: 낡은 색인 정리(A↔B 맞교환 · 타 고객 이동 · 고아 프로필이 새 엔티티를 가로채지 않게)
      for (const k of staleIndexKeys(ctx)) {
        store.remove(CRM_KINDS.identityIndex, k);
        changed++;
      }
      // 3단계: 미연결 엔티티를 먼저 묶는다(떠나는 엔티티의 미연결 동료가 원래 고객에 남는다 — 저장 훅과 같은 귀속)
      for (const key of [...ctx.entities.keys()]) if (!ctx.links.has(key) && syncEntity(ctx, key, at)) changed++;
      // 4단계: 기존 연결 엔티티의 식별자 변경 · 병합 · 분리
      for (const key of [...ctx.entities.keys()]) if (ctx.links.has(key) && syncEntity(ctx, key, at)) changed++;
      return changed;
    });
  }

  // clientProjects 저장 직후 같은 트랜잭션 안에서 부르는 동기 훅(실패해도 프로젝트 저장은 막지 않고 다음 동기화가 다시 맞춘다)
  function onProjectStored(row, _previous = null) {
    if (!row?.id) return;
    const entityKey = 'project:' + row.id;
    // GA1: 바깥 트랜잭션이 아직 열려 있으면(여러 프로젝트를 한 트랜잭션에 묶어 저장 중일 수 있음) 일반 저장은 조기 병합하지 않는다.
    // 커밋 뒤 clientProjects가 다시 부르거나 다음 조회의 syncAllEntities()가 맞교환까지 한 번에 맞춘다. 은퇴 해제(엔티티 없음)만 SAVEPOINT 안에서 즉시 푼다.
    if (store.db?.isTransaction === true && projectEntity(row) !== null) return;
    try {
      const quickLink = store.get(CRM_KINDS.entityLinks, entityKey);
      if (!entityNeedsSync(projectEntity(row), quickLink && isCustomerId(quickLink.customerId) ? quickLink : null)) return;
      const work = () => {
        const ent = projectEntity(row);
        const ctx = loadCtx({ key: entityKey, ent });
        const at = nowIso();
        const link = ctx.links.get(entityKey) || null;
        const prevIdentityKey = link?.lastIdentityKey || '';
        const newIdentKey = ent?.identKey || '';
        // 이 저장과 관련된 식별자 · 고객만 대상으로 삼는다(무관한 다른 고객 상태는 건드리지 않는다)
        const watchedIdents = new Set([prevIdentityKey, newIdentKey].filter(Boolean));
        const watchedOwners = new Set([
          link ? resolveCustomerId(link.customerId) : '',
          ...[...watchedIdents].map(k => {
            const idx = store.get(CRM_KINDS.identityIndex, k);
            return idx && isCustomerId(idx.customerId) ? resolveCustomerId(idx.customerId) : '';
          }),
        ].filter(Boolean));
        // 1) 대상 범위의 사라진(삭제 · 은퇴 · 테스트 분류) 엔티티 링크만 푼다(색인은 2단계가 전체 상태를 보고 판정 — 조기 삭제 금지)
        for (const [k, l] of [...ctx.links]) {
          if (ctx.entities.has(k)) continue;
          if (watchedOwners.has(resolveCustomerId(l.customerId)) || watchedIdents.has(l.lastIdentityKey || '')) unlinkEntity(ctx, k, l, { dropIndex: false });
        }
        // 2) 대상 식별자의 낡은 색인만 정리(전체 동기화와 같은 엄격 2조건)
        for (const k of staleIndexKeys(ctx)) {
          if (watchedIdents.has(k)) store.remove(CRM_KINDS.identityIndex, k);
        }
        // 3) 정리 뒤에도 이전 식별자 색인이 원래 고객을 가리킬 때만, 같은 이전 식별자를 쓰는 미연결 동료(예: 막 접수된 홈페이지 문의)를
        //    먼저 원래 고객에 묶어 단독으로 오판하지 않게 한다
        if (ent && link && prevIdentityKey && ent.identKey !== prevIdentityKey) {
          const currentId = resolveCustomerId(link.customerId);
          if (indexTarget(ctx, prevIdentityKey) === currentId) {
            for (const [key, other] of ctx.entities) {
              if (key !== entityKey && !ctx.links.has(key) && other.identKey === prevIdentityKey) syncEntity(ctx, key, at);
            }
          }
        }
        // 4) 이 엔티티 동기화
        syncEntity(ctx, entityKey, at);
      };
      if (store.db?.isTransaction === true && typeof store.db.exec === 'function') {
        store.db.exec('SAVEPOINT crm_hub_project_sync');
        try {
          work();
          store.db.exec('RELEASE crm_hub_project_sync');
        } catch (error) {
          store.db.exec('ROLLBACK TO crm_hub_project_sync');
          store.db.exec('RELEASE crm_hub_project_sync');
          throw error;
        }
      } else {
        runAtomic(work);
      }
    } catch { /* 고객 연결 동기화 실패는 다음 고객 목록 조회 때 다시 맞춘다 */ }
  }

  return {
    runAtomic, isCustomerId, resolveCustomerId, emailIdentity, projectEmail, pathEntity,
    syncAllEntities, onProjectStored,
  };
}
