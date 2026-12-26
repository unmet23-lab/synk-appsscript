import {
  CRM_KINDS, plain, ownMeta, tagMap, uniqStr, normalizeScopedMeta, mergeTagSets, resolveMergedBrandKits,
  pruneWithdrawnBrandKits,
} from './crm-hub-values.mjs';

export function createCrmMerges({ store, profiles, activeProfileRaw, linkedIdsOf, isCustomerId, bumpCount, bumpOwnerIdent }) {
  const {
    readProfileDoc, docHasDetached, restoreDetachedDoc, profileOut, dormantCohortOf,
    normalizeTagCohorts, profileDocFromRaw, addRevivedTag, cohortMeta, mergeNotesUnique,
    cohortFromDetached,
  } = profiles;

  // 이미 있는 고객에 엔티티가 합류했을 때 그 고객 문서의 떼어 둔 참조를 복구하고(자기 문서가 있을 때만),
  // 다른 고객에 휴면으로 남은 코호트(A4/GA9)는 자기 문서 유무와 무관하게 이 고객으로 재합류시킨다
  function restoreDetachedOn(ctx, customerId, at) {
    if (activeProfileRaw(customerId)) {
      const doc = readProfileDoc(customerId);
      if (docHasDetached(doc)) {
        const restored = restoreDetachedDoc(doc, linkedIdsOf(ctx, [customerId]));
        // A1/GA1: 복원으로 범위가 되살아난 철회가 덮는 더 이른 동의를 즉시 다시 판정한다(복원 변화가 없어도 철회 정리로 줄면 저장)
        const brandKits = pruneWithdrawnBrandKits(restored.brandKits);
        if (restored.changed || brandKits.length !== restored.brandKits.length) {
          store.put(CRM_KINDS.profiles, customerId, profileOut(customerId, {
            ...doc,
            notes: restored.notes,
            tags: restored.tags,
            tagScopes: restored.tagScopes,
            dormantTagCohorts: restored.dormantTagCohorts,
            brandKits,
            revision: doc.revision + 1,
            updatedAt: at,
          }, at));
          if (ctx) ctx.dormantCohortKeys = null;
        }
      }
    }
    reuniteDormantCohorts(ctx, customerId, at);
  }

  function canReuniteDormant(meta, destIds) {
    const d = dormantCohortOf(meta);
    if (!d) return null;
    if (!d.detP.every(id => destIds.projects.has(id)) || !d.detC.every(id => destIds.pathCases.has(id))) return null;
    const { _detachedRefs: _d, ...rest } = d.n;
    return {
      ...rest,
      scopes: [...(d.detP.length ? ['clients'] : []), ...(d.detC.length ? ['path'] : [])],
      refs: { projects: [...d.detP], pathCases: [...d.detC] },
    };
  }

  const docHasDormantCohort = doc => (doc.notes || []).some(n => Boolean(dormantCohortOf(n)))
    || normalizeTagCohorts(doc.dormantTagCohorts).length > 0
    || Object.values(doc.tagScopes || {}).some(m => Boolean(dormantCohortOf(m)))
    || (doc.brandKits || []).some(e => Boolean(dormantCohortOf(e?.scope)));

  // 휴면 코호트를 가진 활성 프로필 키 목록(한 동기화 ctx 안에서 캐시 — 프로필을 바꾸는 병합 · 분리 · 복원 · 재합류가 무효화한다)
  function dormantCohortKeys(ctx) {
    if (ctx.dormantCohortKeys) return ctx.dormantCohortKeys;
    const keys = new Set();
    for (const raw of store.all(CRM_KINDS.profiles)) {
      if (!raw || typeof raw !== 'object' || raw.mergedInto || !isCustomerId(raw.key)) continue;
      if (docHasDormantCohort(profileDocFromRaw(raw.key, raw))) keys.add(raw.key);
    }
    ctx.dormantCohortKeys = keys;
    return keys;
  }

  function reuniteDormantCohorts(ctx, destId, at) {
    if (!ctx || !isCustomerId(destId)) return;
    const candidates = [...dormantCohortKeys(ctx)].filter(k => k !== destId);
    if (!candidates.length) return;
    const destIds = linkedIdsOf(ctx, [destId]);
    if (destIds.projects.size === 0 && destIds.pathCases.size === 0) return;
    const reunitedNotes = [], reunitedKits = [];
    const reunited = { tags: [], tagScopes: tagMap() };
    let wrote = false;
    for (const key of candidates) {
      if (!activeProfileRaw(key)) continue;
      const other = readProfileDoc(key);
      let moved = false;
      const keptNotes = [];
      for (const note of other.notes) {
        const restored = canReuniteDormant(note, destIds);
        if (restored) { reunitedNotes.push(restored); moved = true; } else keptNotes.push(note);
      }
      const keptTags = [], keptTagScopes = tagMap();
      // 하위 호환: 구 문서의 tagScopes 안 순수 휴면(scopes: []) 태그
      for (const t of other.tags) {
        const meta = ownMeta(other.tagScopes, t);
        const restored = meta ? canReuniteDormant(meta, destIds) : null;
        if (restored) {
          addRevivedTag(reunited, t, restored);
          moved = true;
          continue;
        }
        keptTags.push(t);
        if (meta) keptTagScopes[t] = meta;
      }
      // 격리된 휴면 태그 코호트: 떼어 둔 참조가 모두 destId에 모였을 때만 활성 태그로 되살려 옮긴다
      const keptCohorts = [];
      for (const cohort of other.dormantTagCohorts) {
        const all = cohort.refs.projects.every(id => destIds.projects.has(id)) && cohort.refs.pathCases.every(id => destIds.pathCases.has(id));
        if (!all) { keptCohorts.push(cohort); continue; }
        addRevivedTag(reunited, cohort.tag, cohortMeta(cohort.refs));
        moved = true;
      }
      const keptKits = [];
      for (const entry of other.brandKits) {
        const restored = plain(entry.scope) ? canReuniteDormant(entry.scope, destIds) : null;
        if (restored) { reunitedKits.push({ ...entry, scope: restored }); moved = true; } else keptKits.push(entry);
      }
      if (!moved) continue;
      wrote = true;
      store.put(CRM_KINDS.profiles, other.key, profileOut(other.key, {
        ...other,
        notes: keptNotes,
        tags: keptTags,
        tagScopes: keptTagScopes,
        dormantTagCohorts: keptCohorts,
        brandKits: keptKits,
        revision: other.revision + 1,
        updatedAt: at,
      }, at));
    }
    if (wrote) ctx.dormantCohortKeys = null;
    if (!reunitedNotes.length && !reunited.tags.length && !reunitedKits.length) return;
    const destRaw = activeProfileRaw(destId);
    const dest = readProfileDoc(destId);
    const merged = mergeTagSets(dest, reunited);
    store.put(CRM_KINDS.profiles, destId, profileOut(destId, {
      ...dest,
      notes: mergeNotesUnique([dest.notes, reunitedNotes]),
      tags: merged.tags,
      tagScopes: merged.tagScopes,
      brandKits: reunitedKits.length ? resolveMergedBrandKits(dest, [{ brandKits: reunitedKits }]) : dest.brandKits,
      revision: destRaw ? dest.revision + 1 : 1,
      createdAt: dest.createdAt || at,
      updatedAt: at,
    }, at));
  }

  // fromId 고객을 toId로 병합하고 fromId에는 리디렉션 툼스톤을 남긴다(메모 scopes/refs, 태그 스코프, withdrawnAt 툼스톤 존중).
  // 병합이 일어나면 내용이 늘지 않아도 revision을 올려 병합 전 revision을 든 낡은 화면의 저장을 409로 막는다.
  function mergeCustomerInto(fromId, toId, at, ctx = null) {
    if (!fromId || !toId || fromId === toId) return;
    // 양쪽 모두 프로필 문서가 없어도 toId 문서를 revision 1 이상으로 남겨, 병합 전 화면의 revision: 0 저장을 409로 막는다
    {
      const from = readProfileDoc(fromId), to = readProfileDoc(toId);
      const merged = mergeTagSets(to, from);
      let notes = mergeNotesUnique([to.notes, from.notes]);
      let tags = merged.tags;
      let tagScopes = merged.tagScopes;
      let brandKits = resolveMergedBrandKits(to, [from]);
      // 양쪽 휴면 태그 코호트는 중복을 걸러 합친다
      let dormantTagCohorts = normalizeTagCohorts([...to.dormantTagCohorts, ...from.dormantTagCohorts]);
      if (ctx) {
        const restored = restoreDetachedDoc({ notes, tags, tagScopes, brandKits, dormantTagCohorts }, linkedIdsOf(ctx, [toId, fromId]));
        notes = restored.notes;
        tags = restored.tags;
        tagScopes = restored.tagScopes;
        dormantTagCohorts = restored.dormantTagCohorts;
        // A1/GA1: 복원으로 범위가 되살아난 철회가 덮는 더 이른 동의를 다시 판정한다
        brandKits = pruneWithdrawnBrandKits(restored.brandKits);
      }
      // 병합 결과는 스코프 결속 불변식으로 정규화해 저장한다(예: 관리자 전용 메모 · 태그의 refs는 비운다)
      notes = notes.map(n => (plain(n) ? normalizeScopedMeta(n) : n));
      tagScopes = Object.assign(Object.create(null), Object.fromEntries(Object.entries(tagScopes).map(([t, meta]) => [t, plain(meta) ? normalizeScopedMeta(meta) : meta])));
      store.put(CRM_KINDS.profiles, toId, profileOut(toId, {
        ...to,
        displayName: to.displayName || from.displayName || '',
        notes,
        tags,
        tagScopes,
        dormantTagCohorts,
        brandKits,
        revision: Math.max(to.revision, from.revision) + 1,
        createdAt: to.createdAt || from.createdAt || at,
        updatedAt: at,
      }, at));
    }
    // 경로 압축: fromId를 가리키던 기존 툼스톤도 곧바로 toId를 가리키게 한다
    for (const doc of store.all(CRM_KINDS.profiles)) {
      if (doc && typeof doc.key === 'string' && doc.key !== fromId && doc.mergedInto === fromId) {
        store.put(CRM_KINDS.profiles, doc.key, { ...doc, mergedInto: toId, updatedAt: at });
      }
    }
    store.put(CRM_KINDS.profiles, fromId, { key: fromId, mergedInto: toId, updatedAt: at });
    if (ctx) {
      const moved = ctx.customerEntityCounts.get(fromId) || 0;
      ctx.customerEntityCounts.delete(fromId);
      bumpCount(ctx.customerEntityCounts, toId, moved);
      for (const k of [...(ctx.ownerIdents.get(fromId) || [])]) {
        const n = ctx.linkedIdentCounts.get(fromId + '\n' + k) || 0;
        bumpOwnerIdent(ctx, fromId, k, -n);
        bumpOwnerIdent(ctx, toId, k, n);
      }
      // GA6: 휴면 코호트 캐시는 통째로 비우지 않고 증분 갱신한다(fromId는 툼스톤, toId는 병합 결과로 다시 판정)
      if (ctx.dormantCohortKeys) {
        ctx.dormantCohortKeys.delete(fromId);
        if (docHasDormantCohort(readProfileDoc(toId))) ctx.dormantCohortKeys.add(toId);
        else ctx.dormantCohortKeys.delete(toId);
      }
      // A4/GA9: fromId 툼스톤을 쓴 뒤, 다른 고객에 휴면으로 남은 코호트가 병합 결과(toId)에 모두 모였으면 재합류시킨다
      reuniteDormantCohorts(ctx, toId, at);
    }
  }

  // 엔티티 종류별 참조 필드: 프로젝트는 refs.projects + 'clients', PATH 상담은 refs.pathCases + 'path'
  const refFieldOf = ent => (ent.entityType === 'project' ? ['projects', 'clients', 'pathCases'] : ent.entityType === 'path' ? ['pathCases', 'path', 'projects'] : null);

  // 이 엔티티만 참조하는 메모 · 태그 · 브랜드 킷이면 통째로 옮긴다. 원래 공유였던(떼어 둔 참조가 있는) 항목은 떼어 둔 동료가 모두 이미 목적지 고객에
  // 모여 있을 때만(코호트 재합류, A1) 떼어 둔 참조를 되살린 사본으로 옮긴다. 그 밖에는 옮기지 않는다(떼어 둔 엔티티가 돌아오면 이 고객에서 복원돼야 한다).
  function movesWithCohort(meta, field, otherField, entityId, destIds) {
    const n = normalizeScopedMeta(meta);
    const own = n.refs[field], other = n.refs[otherField];
    const scopes = n.scopes || [];
    if (!(own.length === 1 && own[0] === entityId && !other.length && !scopes.includes('admin'))) return { move: false };
    if (!n._detachedRefs) return { move: true, restored: meta };
    const det = n._detachedRefs;
    if (det[otherField].length === 0 && det[field].every(id => Boolean(destIds?.[field]?.has(id)))) {
      const { _detachedRefs: _d, ...rest } = n;
      return { move: true, restored: { ...rest, refs: { ...n.refs, [field]: uniqStr([entityId, ...det[field]]) } } };
    }
    return { move: false };
  }

  // 마지막 참조가 빠질 때 해당 스코프까지 떼지 않으면 빈 참조가 전체 와일드카드로 열리는 누출이 생긴다.
  // 떼어 낸 ID는 비공개 복원 메타(_detachedRefs)에만 남긴다(열람 판정은 이 메타를 보지 않는다).
  // 정규화 뒤 참조에 없는 ID(그 스코프가 없던 관리자 전용 항목 등)는 떼지도 기록하지도 않는다(재병합 권한 승격 원천 차단).
  function withoutEntityRef(meta, field, scope, entityId) {
    const n = normalizeScopedMeta(meta);
    const prevRefs = n.refs[field];
    if (!prevRefs.includes(entityId)) return meta;
    const nextRefs = prevRefs.filter(id => id !== entityId);
    const nextScopes = prevRefs.length > 0 && nextRefs.length === 0 ? n.scopes.filter(sc => sc !== scope) : [...n.scopes];
    const detached = {
      projects: [...(n._detachedRefs?.projects || [])],
      pathCases: [...(n._detachedRefs?.pathCases || [])],
    };
    if (!detached[field].includes(entityId)) detached[field].push(entityId);
    return { ...n, scopes: nextScopes, refs: { ...n.refs, [field]: nextRefs }, _detachedRefs: detached };
  }

  // 공유 고객에서 갈라지는 프로젝트 · PATH 상담의 전용 메모·태그·브랜드 킷만 새 고객으로 옮기고, 공유 항목에서는 그 참조를 뗀다
  function splitEntityData(currentId, destId, ent, at, ctx = null) {
    const fields = refFieldOf(ent);
    if (!fields || !activeProfileRaw(currentId)) return;
    const [field, scope, otherField] = fields;
    const entityId = ent.entityId;
    const cur = readProfileDoc(currentId);
    // 목적지 고객에 이미 묶인 프로젝트 · PATH 상담(이 엔티티 포함) — 코호트 재합류 판정용
    const destIds = ctx ? linkedIdsOf(ctx, [destId]) : { projects: new Set(), pathCases: new Set() };
    const keptNotes = [], movedNotes = [];
    let curChanged = false;
    for (const note of cur.notes) {
      if (!normalizeScopedMeta(note).refs[field].includes(entityId)) { keptNotes.push(note); continue; }
      curChanged = true;
      const m = movesWithCohort(note, field, otherField, entityId, destIds);
      if (m.move) movedNotes.push(m.restored);
      else keptNotes.push(withoutEntityRef(note, field, scope, entityId));
    }
    const keptTags = [], movedTags = [], keptTagScopes = tagMap(), movedTagScopes = tagMap();
    const keptDormantTagCohorts = [...cur.dormantTagCohorts];
    for (const t of cur.tags) {
      const meta = ownMeta(cur.tagScopes, t);
      if (!meta || !normalizeScopedMeta(meta).refs[field].includes(entityId)) {
        keptTags.push(t);
        if (meta) keptTagScopes[t] = meta;
        continue;
      }
      curChanged = true;
      const m = movesWithCohort(meta, field, otherField, entityId, destIds);
      if (m.move) {
        movedTags.push(t);
        movedTagScopes[t] = m.restored;
      } else {
        // 모든 스코프가 떨어지면 활성 태그에서 빼고, 떼어 둔 참조가 있으면 휴면 태그 코호트로 격리 보존한다
        // (A2/A3/GA8/GA10: 같은 고객에 남은 팀이 동명 태그를 새로 붙여도 떼어 둔 참조와 섞이지 않게 — 재병합 · 재합류 때 되살린다)
        const stripped = withoutEntityRef(meta, field, scope, entityId);
        const hasDetached = Boolean(stripped._detachedRefs?.projects?.length || stripped._detachedRefs?.pathCases?.length);
        if (Array.isArray(stripped.scopes) && stripped.scopes.length === 0) {
          if (hasDetached) keptDormantTagCohorts.push(cohortFromDetached(t, stripped._detachedRefs));
        } else {
          keptTags.push(t);
          keptTagScopes[t] = stripped;
        }
      }
    }
    // 브랜드 킷(R3): 동의 · 철회 엔트리 모두 메모 · 태그와 같은 규칙 — 이 엔티티 전용(또는 코호트 재합류) 엔트리는 목적지로 옮기고,
    // 공유 엔트리는 권한 범위에서 이 엔티티 참조만 떼어 휴면으로라도 보존한다(재병합 · 재합류 때 복원). 범위 없는 구판 킷(scope: null)은 옮기지 않는다
    const touches = sc => plain(sc) && normalizeScopedMeta(sc).refs[field].includes(entityId);
    const keptKits = [], movedKits = [];
    for (const entry of cur.brandKits) {
      if (!plain(entry.scope) || !touches(entry.scope)) { keptKits.push(entry); continue; }
      curChanged = true;
      const m = movesWithCohort(entry.scope, field, otherField, entityId, destIds);
      if (m.move) { movedKits.push({ ...entry, scope: m.restored }); continue; }
      const stripped = withoutEntityRef(entry.scope, field, scope, entityId);
      const hasDetached = Boolean(stripped._detachedRefs?.projects?.length || stripped._detachedRefs?.pathCases?.length);
      if (!Array.isArray(stripped.scopes) || stripped.scopes.length > 0 || hasDetached) keptKits.push({ ...entry, scope: stripped });
    }
    if (!curChanged) return;
    store.put(CRM_KINDS.profiles, currentId, profileOut(currentId, {
      ...cur,
      notes: keptNotes,
      tags: keptTags,
      tagScopes: keptTagScopes,
      dormantTagCohorts: keptDormantTagCohorts,
      brandKits: keptKits,
      revision: cur.revision + 1,
      updatedAt: at,
    }, at));
    if (ctx) ctx.dormantCohortKeys = null;
    if (!movedNotes.length && !movedTags.length && !movedKits.length) return;
    const destRaw = activeProfileRaw(destId);
    const dest = readProfileDoc(destId);
    const { tags, tagScopes } = mergeTagSets(dest, { tags: movedTags, tagScopes: movedTagScopes });
    store.put(CRM_KINDS.profiles, destId, profileOut(destId, {
      ...dest,
      notes: mergeNotesUnique([dest.notes, movedNotes]),
      tags,
      tagScopes,
      brandKits: movedKits.length ? resolveMergedBrandKits(dest, [{ brandKits: movedKits }]) : dest.brandKits,
      revision: destRaw ? dest.revision + 1 : 1,
      createdAt: dest.createdAt || at,
      updatedAt: at,
    }, at));
  }

  return { restoreDetachedOn, mergeCustomerInto, splitEntityData };
}
