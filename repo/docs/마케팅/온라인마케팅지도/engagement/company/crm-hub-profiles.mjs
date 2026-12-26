import { hasWorkspaceFeature } from './workspace-access.mjs';
import {
  CRM_KINDS, TAG_NEW_LIMIT, plain, ownMeta, tagMap, strArray, uniqStr, normalizeScopedMeta,
  scopedMetaUnion, mergeTagSets, emptyBrandKit, brandKitsFromRaw, pickActiveBrandKitEntry,
  pruneWithdrawnBrandKits,
} from './crm-hub-values.mjs';

export function createCrmProfiles({ store, pathCases, canReadScoped, canReadNote, canReadTag }) {
  // ── 휴면 태그 코호트(dormantTagCohorts · A2/A3/GA8/GA10) ─────────────────────
  // 모든 참조가 떨어져 활성 스코프가 0이 된 태그는 tags/tagScopes에 두지 않고 [{ tag, refs: { projects, pathCases } }]로 따로 격리한다.
  // 그래야 같은 고객에 남은 다른 팀이 동명 태그를 새로 붙여도 떼어 둔 참조와 섞이지 않는다(내부 필드 — 응답에는 절대 싣지 않는다).
  function normalizeTagCohorts(list) {
    const out = [], seen = new Set();
    for (const c of Array.isArray(list) ? list : []) {
      if (!plain(c) || typeof c.tag !== 'string' || !c.tag) continue;
      const refs = { projects: uniqStr(c.refs?.projects), pathCases: uniqStr(c.refs?.pathCases) };
      if (!refs.projects.length && !refs.pathCases.length) continue;
      const sig = JSON.stringify([c.tag, [...refs.projects].sort(), [...refs.pathCases].sort()]);
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push({ tag: c.tag, refs });
    }
    return out;
  }

  const cohortFromDetached = (tag, det) => ({
    tag,
    refs: { projects: uniqStr(det?.projects), pathCases: uniqStr(det?.pathCases) },
  });

  // 코호트 참조 중 돌아온(active) ID는 열람 참조 · 스코프로, 아직 안 돌아온 ID는 _detachedRefs로 둔 태그 메타
  function cohortMeta(refs, active = null) {
    const matched = {
      projects: refs.projects.filter(id => !active || active.projects.has(id)),
      pathCases: refs.pathCases.filter(id => !active || active.pathCases.has(id)),
    };
    const remain = {
      projects: refs.projects.filter(id => !matched.projects.includes(id)),
      pathCases: refs.pathCases.filter(id => !matched.pathCases.includes(id)),
    };
    if (!matched.projects.length && !matched.pathCases.length) return null;
    return {
      scopes: [...(matched.projects.length ? ['clients'] : []), ...(matched.pathCases.length ? ['path'] : [])],
      refs: matched,
      ...(remain.projects.length || remain.pathCases.length ? { _detachedRefs: remain } : {}),
    };
  }

  // 되살린 태그 메타 묶음(tags · tagScopes)에 하나를 더한다(같은 태그는 합집합)
  function addRevivedTag(acc, tag, meta) {
    if (Object.hasOwn(acc.tagScopes, tag)) acc.tagScopes[tag] = scopedMetaUnion(acc.tagScopes[tag], meta);
    else {
      acc.tags.push(tag);
      acc.tagScopes[tag] = meta;
    }
  }

  // 저장 프로필 문서 모양(평문 이메일은 저장하지 않는다)
  function profileOut(key, d, at) {
    const dormantTagCohorts = normalizeTagCohorts(d.dormantTagCohorts);
    return {
      schemaVersion: 2,
      key,
      displayName: d.displayName || '',
      tags: Array.isArray(d.tags) ? d.tags : [],
      tagScopes: d.tagScopes && typeof d.tagScopes === 'object' ? d.tagScopes : {},
      notes: Array.isArray(d.notes) ? d.notes : [],
      // 브랜드 킷 단일 정본(R3): 권한 범위별 [{ id, brandKit, scope }] 배열(개수 제한 없음). 구 brandKit · brandKitScope · brandKitAlternates는 쓰지 않는다(이중 정본 금지).
      // 응답에는 싣지 않고 호출자 시점의 투영(visibleBrandKit)만 싣는다
      brandKits: Array.isArray(d.brandKits) ? d.brandKits : [],
      // 휴면 태그 코호트는 비어 있지 않을 때만 저장한다(내부 필드 — 응답 미노출)
      ...(dormantTagCohorts.length ? { dormantTagCohorts } : {}),
      revision: Number.isSafeInteger(d.revision) ? d.revision : 0,
      createdAt: d.createdAt || at,
      updatedAt: d.updatedAt || at,
    };
  }

  const REF_FIELDS = [['projects', 'clients'], ['pathCases', 'path']];

  // 분리 때 떼어 둔 참조(_detachedRefs) 중 지금 이 고객에 다시 묶인 프로젝트 · PATH 상담만 열람 참조로 되돌리고 그 스코프를 되살린다.
  // 불변식상 _detachedRefs[field]의 ID는 모두 그 스코프를 가졌던 항목에서 떼어 낸 것이라 권한을 새로 만들어 내지 않는다.
  function restoreDetachedMeta(meta, active) {
    const n = normalizeScopedMeta(meta);
    if (!n._detachedRefs) return meta;
    // 스코프가 없는 구 메타에는 떼어 둔 참조가 생길 수 없다(생겼다면 fail-closed로 그대로 둔다)
    if (!Array.isArray(n.scopes)) return meta;
    const next = { ...n, scopes: [...n.scopes], refs: { projects: [...n.refs.projects], pathCases: [...n.refs.pathCases] } };
    const remain = { projects: [], pathCases: [] };
    let changed = false;
    for (const [field, scope] of REF_FIELDS) {
      for (const id of n._detachedRefs[field]) {
        if (!active[field].has(id)) { remain[field].push(id); continue; }
        changed = true;
        if (!next.refs[field].includes(id)) next.refs[field].push(id);
        if (!next.scopes.includes(scope)) next.scopes.push(scope);
      }
    }
    if (!changed) return meta;
    if (remain.projects.length || remain.pathCases.length) next._detachedRefs = remain;
    else delete next._detachedRefs;
    return next;
  }

  function restoreDetachedDoc(doc, active) {
    let changed = false;
    const notes = doc.notes.map(note => {
      const next = restoreDetachedMeta(note, active);
      if (next !== note) changed = true;
      return next;
    });
    let tagScopes = tagMap();
    for (const [t, meta] of Object.entries(doc.tagScopes || {})) {
      const next = restoreDetachedMeta(meta, active);
      if (next !== meta) changed = true;
      tagScopes[t] = next;
    }
    // 휴면 태그 코호트: 참조 하나라도 돌아왔으면 코호트에서 빼서 활성 태그로 되살린다(안 돌아온 참조는 _detachedRefs로)
    let tags = [...(doc.tags || [])];
    const dormantTagCohorts = [];
    const revived = { tags: [], tagScopes: tagMap() };
    for (const cohort of normalizeTagCohorts(doc.dormantTagCohorts)) {
      const meta = cohortMeta(cohort.refs, active);
      if (!meta) { dormantTagCohorts.push(cohort); continue; }
      changed = true;
      addRevivedTag(revived, cohort.tag, meta);
    }
    if (revived.tags.length) {
      const mergedTags = mergeTagSets({ tags, tagScopes }, revived);
      tags = mergedTags.tags;
      tagScopes = mergedTags.tagScopes;
    }
    // 브랜드 킷도 메모 · 태그와 같은 규칙으로 동의 · 철회 엔트리 모두 복원한다(범위 없는 구판 킷은 그대로)
    const brandKits = (doc.brandKits || []).map(entry => {
      if (!plain(entry?.scope)) return entry;
      const next = restoreDetachedMeta(entry.scope, active);
      if (next === entry.scope) return entry;
      changed = true;
      return { ...entry, scope: next };
    });
    return { changed, notes, tags, tagScopes, brandKits, dormantTagCohorts };
  }

  const metaHasDetached = meta => plain(meta) && plain(meta._detachedRefs)
    && (strArray(meta._detachedRefs.projects).length > 0 || strArray(meta._detachedRefs.pathCases).length > 0);
  const docHasDetached = doc => (doc.notes || []).some(metaHasDetached)
    || Object.values(doc.tagScopes || {}).some(metaHasDetached)
    || (doc.brandKits || []).some(e => metaHasDetached(e?.scope))
    || normalizeTagCohorts(doc.dormantTagCohorts).length > 0;

  // ── 교차 프로필 휴면 코호트 재합류(R3 A4/GA9) ───────────────────────────────
  // 공유 메모 · 태그 · 브랜드 킷의 참조 엔티티가 차례로 서로 다른 고객으로 갈라지면 원래 고객에는 scopes: [] + _detachedRefs뿐인 휴면 항목이 남는다.
  // 떼어 둔 엔티티가 나중에 한 고객(destId)에 모두 모이면(병합 · 이동 어느 쪽이든) 그 휴면 항목을 destId로 옮기며 원래 스코프 · 참조를 되살린다.
  // 순수 휴면 항목만 대상이다(관리자 스코프 · 살아 있는 참조가 남은 항목은 건드리지 않는다).
  function dormantCohortOf(meta) {
    if (!plain(meta)) return null;
    const n = normalizeScopedMeta(meta);
    if (!Array.isArray(n.scopes) || n.scopes.length !== 0 || n.refs.projects.length || n.refs.pathCases.length) return null;
    const detP = n._detachedRefs?.projects || [], detC = n._detachedRefs?.pathCases || [];
    if (detP.length + detC.length === 0) return null;
    return { n, detP, detC };
  }

  function canReadBrandKitEntry(user, entry, visibleIds) {
    if (!plain(entry)) return false;
    // 구판 · 무범위 킷: fail-closed(관리자만)
    if (entry.scope === null || entry.scope === undefined) return user.role === 'admin';
    if (!plain(entry.scope)) return false;
    // 휴면 킷(모든 참조가 분리되어 복원 대기): 관리자 포함 화면에서 숨긴다(canReadTag와 같은 규칙)
    if (Array.isArray(entry.scope.scopes) && entry.scope.scopes.length === 0) return false;
    return canReadScoped(user, entry.scope.scopes, entry.scope.refs, visibleIds);
  }

  // 호출자 시점의 브랜드 킷 투영: 읽을 수 있는 엔트리 중 (철회 재판정 뒤) 활성 동의 킷, 없으면 읽을 수 있는 철회 중 최신 철회 시각만 담은 빈 킷.
  // 활성 동의 킷에는 엔트리 id를 실어 화면이 저장 · 철회 대상을 1:1로 고정하게 한다(GA2/GA3). 빈 킷에는 id가 없다
  function visibleBrandKit(user, brandKits, visibleIds) {
    const readable = (brandKits || []).filter(entry => canReadBrandKitEntry(user, entry, visibleIds));
    // A1/GA1 안전망: 저장본에 철회가 덮는 더 이른 동의가 남아 있어도 화면에는 보이지 않게 한다
    const effective = pruneWithdrawnBrandKits(readable);
    const chosen = pickActiveBrandKitEntry(effective);
    if (chosen) return { ...chosen.brandKit, id: chosen.id, colors: [...chosen.brandKit.colors] };
    const latestWithdrawnAt = effective
      .map(entry => entry.brandKit?.withdrawnAt || '')
      .filter(Boolean)
      .map(String)
      .sort()
      .at(-1) || null;
    return emptyBrandKit(latestWithdrawnAt);
  }

  function profileDocFromRaw(key, raw) {
    if (!raw || typeof raw !== 'object' || raw.mergedInto) {
      return {
        key,
        displayName: '',
        tags: [],
        tagScopes: {},
        notes: [],
        brandKits: [],
        dormantTagCohorts: [],
        revision: 0,
        createdAt: null,
        updatedAt: null,
      };
    }
    return {
      key,
      displayName: String(raw.displayName || ''),
      tags: Array.isArray(raw.tags) ? raw.tags : [],
      tagScopes: raw.tagScopes && typeof raw.tagScopes === 'object' && !Array.isArray(raw.tagScopes) ? raw.tagScopes : {},
      notes: Array.isArray(raw.notes) ? raw.notes : [],
      brandKits: brandKitsFromRaw(raw, key),
      dormantTagCohorts: normalizeTagCohorts(raw.dormantTagCohorts),
      revision: Number.isSafeInteger(raw.revision) ? raw.revision : 0,
      createdAt: raw.createdAt || null,
      updatedAt: raw.updatedAt || null,
    };
  }

  function readProfileDoc(key) {
    return profileDocFromRaw(key, store.get(CRM_KINDS.profiles, key));
  }

  // 같은 note.id의 사본 둘(예: 배분 · 분리로 고객별로 좁혀진 사본)을 하나로 합친다.
  // 본문은 더 최근에 고친 쪽(updatedAt) 또는 먼저 있던 쪽, 스코프 · 참조 · 떼어 둔 참조는 합집합, 철회(withdrawnAt)는 어느 쪽이든 보존한다.
  function mergeSameNote(prev, note) {
    const union = scopedMetaUnion(prev, note);
    const newer = note.updatedAt && (!prev.updatedAt || String(note.updatedAt) > String(prev.updatedAt)) ? note : prev;
    const out = { ...newer, refs: union.refs };
    if (union.scopes === undefined) delete out.scopes;
    else out.scopes = union.scopes;
    if (union._detachedRefs) out._detachedRefs = union._detachedRefs;
    else delete out._detachedRefs;
    const withdrawnAt = [prev.withdrawnAt, note.withdrawnAt].filter(Boolean).map(String).sort().at(-1);
    if (withdrawnAt) out.withdrawnAt = withdrawnAt;
    return out;
  }

  // note.id가 있는 메모는 같은 ID끼리 합집합 병합, ID 없는 구 메모는 at:text 기준으로 중복만 거른다(구 동작 유지)
  function mergeNotesUnique(lists) {
    const seen = new Set();
    const byId = new Map();
    const out = [];
    for (const list of lists) {
      for (const note of list || []) {
        if (!note || typeof note !== 'object') continue;
        if (typeof note.id === 'string' && note.id) {
          if (byId.has(note.id)) {
            const i = byId.get(note.id);
            out[i] = mergeSameNote(out[i], note);
            continue;
          }
          byId.set(note.id, out.length);
          out.push(note);
          continue;
        }
        const id = `${note.at || ''}:${note.text || ''}`;
        if (seen.has(id)) continue;
        seen.add(id);
        out.push(note);
      }
    }
    out.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    return out;
  }

  function updateScopedTags(user, currentTags, currentTagScopes, submittedTags, scopes, refs, visibleIds, currentCohorts = []) {
    const dormantTagCohorts = [...(currentCohorts || [])];
    if (submittedTags === null) return { tags: [...currentTags], tagScopes: tagMap(currentTagScopes), dormantTagCohorts };
    const nextTagScopes = tagMap(currentTagScopes);
    // A2: 호출자에게 이미 보이는 기존 태그는 개수와 무관하게 유지하고, 새로 더하는 태그만 20개로 제한한다(병합된 40개 태그가 저장 한 번에 잘리지 않게)
    const existingVisible = new Set(currentTags.filter(t => canReadTag(user, t, currentTagScopes || {}, visibleIds)));
    let added = 0;
    const limitedSubmitted = submittedTags.filter(t => {
      if (existingVisible.has(t)) return true;
      if (added >= TAG_NEW_LIMIT) return false;
      added++;
      return true;
    });
    const submittedSet = new Set(limitedSubmitted);
    const keptExisting = [];
    for (const t of currentTags) {
      // 호출자가 못 보는 태그와 휴면 태그(scopes: [] + 떼어 둔 참조)는 그대로 보존한다
      if (!canReadTag(user, t, nextTagScopes, visibleIds)) {
        keptExisting.push(t);
        continue;
      }
      if (submittedSet.has(t)) continue;
      // 호출자가 가시 태그를 목록에서 뺐을 때: 관리자는 완전 제거, 비관리자는 본인 스코프·가시 참조만 차감해 타 도메인 동명 태그를 보존
      if (user.role === 'admin') {
        delete nextTagScopes[t];
        continue;
      }
      if (!ownMeta(nextTagScopes, t)) continue;
      const prev = normalizeScopedMeta(nextTagScopes[t]);
      const remProjects = prev.refs.projects.filter(id => !visibleIds?.projects?.has(id));
      const remCases = prev.refs.pathCases.filter(id => !visibleIds?.pathCases?.has(id));
      const remScopes = (prev.scopes || []).filter(sc => {
        if (sc === 'clients' && hasWorkspaceFeature(user, 'clients')) return remProjects.length > 0;
        if (sc === 'path' && Boolean(pathCases?.roleOf?.(user))) return remCases.length > 0;
        return true;
      });
      const hasDetached = Boolean(prev._detachedRefs?.projects?.length || prev._detachedRefs?.pathCases?.length);
      if (remScopes.length > 0) {
        nextTagScopes[t] = normalizeScopedMeta({ ...prev, scopes: remScopes, refs: { projects: remProjects, pathCases: remCases } });
        keptExisting.push(t);
      } else {
        // 활성 스코프가 모두 빠지면 활성 태그에서 지우고, 떼어 둔 참조는 휴면 태그 코호트로 격리한다(A2/A3/GA8/GA10)
        if (hasDetached) dormantTagCohorts.push(cohortFromDetached(t, prev._detachedRefs));
        delete nextTagScopes[t];
      }
    }
    // 호출자에게 숨겨진 기존 태그(keptExisting)는 밀려나지 않게 그대로 둔다
    const nextTags = [...new Set([...keptExisting, ...limitedSubmitted])];
    for (const t of limitedSubmitted) {
      const prev = ownMeta(nextTagScopes, t);
      const legacyDormant = prev ? dormantCohortOf(prev) : null;
      if (!prev || legacyDormant) {
        // 구 문서의 tagScopes 안 순수 휴면 태그와 같은 이름을 새로 붙이면 휴면 쪽을 코호트로 격리하고 새 태그는 호출자 범위로만 만든다
        if (legacyDormant) dormantTagCohorts.push(cohortFromDetached(t, legacyDormant.n._detachedRefs));
        nextTagScopes[t] = { scopes: [...scopes], refs: { projects: [...refs.projects], pathCases: [...refs.pathCases] } };
      } else if (!canReadTag(user, t, { [t]: prev }, visibleIds)) {
        // 호출자에게 숨겨져 있던 동명 태그를 새로 추가한 경우에만 호출자 스코프·참조를 병합(기존 가시 태그 범위는 불필요하게 넓히지 않음)
        nextTagScopes[t] = scopedMetaUnion(prev, { scopes, refs });
      }
    }
    const keptSet = new Set(nextTags);
    for (const k of Object.keys(nextTagScopes)) {
      if (!keptSet.has(k)) delete nextTagScopes[k];
    }
    return { tags: nextTags, tagScopes: nextTagScopes, dormantTagCohorts };
  }

  // 메모 · 태그 메타의 내부 속성(_detachedRefs 등 _로 시작)은 응답에 싣지 않는다
  // GA4: 비관리자에게는 메모 참조(refs)를 호출자가 볼 수 있는 프로젝트 · PATH 상담 ID로만 좁혀 보낸다(다른 팀 프로젝트 ID 노출 금지)
  function publicNote(note, user = null, visibleIds = null) {
    const out = Object.fromEntries(Object.entries(note).filter(([k]) => !k.startsWith('_')));
    if (user && user.role !== 'admin' && plain(out.refs)) {
      out.refs = {
        projects: strArray(out.refs.projects).filter(id => Boolean(visibleIds?.projects?.has(id))),
        pathCases: strArray(out.refs.pathCases).filter(id => Boolean(visibleIds?.pathCases?.has(id))),
      };
    }
    return out;
  }

  function toPublicProfile(doc, user, visibleIds) {
    // 저장 프로필 이메일은 다른 권한 영역의 엔티티에서 왔을 수 있어 저장 응답에 싣지 않는다
    const {
      tagScopes: _ts, linkedProjectIds: _lp, mergedInto: _mi, schemaVersion: _sv, email: _em,
      brandKit: _bk, brandKits: _bks, brandKitScope: _bkScope, brandKitAlternates: _bka, dormantTagCohorts: _dtc, ...rest
    } = doc;
    const pub = Object.fromEntries(Object.entries(rest).filter(([k]) => !k.startsWith('_')));
    return {
      ...pub,
      // 저장 정본(brandKits)은 싣지 않고 호출자 시점의 투영만 싣는다
      brandKit: visibleBrandKit(user, profileDocFromRaw(doc.key, doc).brandKits, visibleIds),
      tags: (doc.tags || []).filter(t => canReadTag(user, t, doc.tagScopes, visibleIds)),
      notes: (doc.notes || []).filter(n => canReadNote(user, n, visibleIds)).map(n => publicNote(n, user, visibleIds)),
    };
  }

  return {
    normalizeTagCohorts, cohortFromDetached, cohortMeta, addRevivedTag, profileOut, restoreDetachedDoc,
    metaHasDetached, docHasDetached, dormantCohortOf, canReadBrandKitEntry, visibleBrandKit,
    profileDocFromRaw, readProfileDoc, mergeNotesUnique, updateScopedTags, publicNote, toPublicProfile,
  };
}
