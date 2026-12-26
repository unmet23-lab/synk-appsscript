import { randomUUID } from 'node:crypto';
import { CLIENT_STAGES } from './client-projects.mjs';
import {
  CRM_KINDS, HEX_COLOR_RE, CRM_ID_RE, CUSTOMER_KEY_RE, fail, plain, cleanText, safeHttpsUrl,
  normalizeEmail, hoursSince, inquiryCustomerName, inquiryChannelOf, normalizeScopedMeta, emptyBrandKit,
  pickActiveBrandKitEntry, withdrawalScopeCovers, pruneWithdrawnBrandKits, scopeSignature,
} from './crm-hub-values.mjs';

export function createCrmCustomers({ store, audit, access, profiles, links }) {
  const {
    sourceReader, nowIso, waitlistOnlyInquiry, canReadNote, canReadTag, requireCrm, noteScopesFor,
    noteRefsFor, scopedRefsFor,
  } = access;
  const {
    readProfileDoc, visibleBrandKit, publicNote, updateScopedTags, profileOut, toPublicProfile,
    canReadBrandKitEntry, metaHasDetached,
  } = profiles;
  const {
    isCustomerId, resolveCustomerId, syncAllEntities, emailIdentity, projectEmail, pathEntity,
    runAtomic,
  } = links;

  function readInquiryMeta(id) {
    const doc = store.get(CRM_KINDS.inquiryMeta, id);
    return doc && typeof doc === 'object' ? doc : null;
  }

  function customerIdOf(entityKey) {
    const link = store.get(CRM_KINDS.entityLinks, entityKey);
    return link && link.dormant !== true && isCustomerId(link.customerId) ? resolveCustomerId(link.customerId) : '';
  }

  // src: sourceReader(user). 긴급 대기처럼 같은 응답에서 원본을 이미 읽은 쪽이 넘기면 다시 읽지 않는다(동기화는 원본을 바꾸지 않는다)
  function buildCustomerRecords(user, src = sourceReader(user)) {
    // 저장 훅을 거치지 않고 바뀐 엔티티(직접 store.put, 파기, 은퇴)도 먼저 반영한다(바뀐 것이 없으면 쓰기 0건)
    syncAllEntities();
    const now = nowIso(), nowMs = Date.parse(now);
    const map = new Map();
    const ensure = (key, seed = {}) => {
      if (!key) return null;
      let entry = map.get(key);
      if (!entry) {
        const stored = readProfileDoc(key);
        entry = {
          key,
          displayName: '',
          _storedDisplayName: stored.displayName || '',
          _seedNames: [],
          _rawNotes: [...stored.notes],
          _rawTags: [...stored.tags],
          _tagScopes: { ...stored.tagScopes },
          // 고객 이메일은 호출자가 볼 수 있는 엔티티(문의·프로젝트)에서 온 값만 채운다(저장 프로필 이메일은 노출하지 않음)
          email: seed.email || '',
          synkUserId: seed.synkUserId || '',
          tags: [],
          notes: [],
          // 저장 정본(권한 범위별 브랜드 킷 전체). 4단계에서 호출자 시점으로 투영한 brandKit만 응답 · 검색 · 대표 이름에 쓴다
          brandKit: null,
          _brandKits: [...stored.brandKits],
          // 호출자가 볼 수 있는 엔티티에서 온 이메일 식별자(email: 키 조회용)
          _emailIdents: new Set(seed.email ? [emailIdentity(seed.email)] : []),
          // 호출자가 볼 수 있는 PATH 상담의 SYNK ID 식별자(synk: 키 조회용)
          _synkIdents: new Set(),
          revision: stored.revision,
          inquiries: [],
          projects: [],
          pathCases: [],
          schedules: [],
          timeline: [],
          waitingSince: null,
          lastActivityAt: stored.updatedAt || '',
          // 사무실 긴급 대기의 고객 요약만 쓴다(밑줄 칸이라 고객 기록 응답에는 실리지 않는다): 문의 · 프로젝트 · 상담이 처음 생긴 때, 가장 최근에 만든 프로젝트의 담당
          _firstAt: '',
          _latestProject: null,
        };
        map.set(key, entry);
      } else {
        if (!entry.email && seed.email) entry.email = seed.email;
        if (seed.email) entry._emailIdents.add(emailIdentity(seed.email));
        if (!entry.synkUserId && seed.synkUserId) entry.synkUserId = seed.synkUserId;
      }
      if (seed.displayName) {
        entry._seedNames.push({ name: seed.displayName, email: seed.email || entry.email || '' });
      }
      return entry;
    };

    const bumpActivity = (entry, at) => {
      if (at && (!entry.lastActivityAt || at > entry.lastActivityAt)) entry.lastActivityAt = at;
    };
    const bumpWaiting = (entry, at) => {
      if (at && (!entry.waitingSince || at < entry.waitingSince)) entry.waitingSince = at;
    };
    const bumpFirst = (entry, at) => {
      const ms = Date.parse(at || '');
      if (Number.isFinite(ms) && (!entry._firstAt || ms < Date.parse(entry._firstAt))) entry._firstAt = new Date(ms).toISOString();
    };

    // 1) 홈페이지 문의 · 솔리오 피드백
    for (const row of src.inquiries()) {
      const email = normalizeEmail(row.email || '');
      const key = customerIdOf('inquiry:' + row.id);
      const entry = ensure(key, { displayName: inquiryCustomerName(row), email });
      if (!entry) continue;
      const meta = readInquiryMeta(row.id);
      const item = {
        id: row.id,
        source: row.source === 'solio-app' ? 'solio' : 'website',
        category: row.classification?.category || 'other',
        label: row.classification?.label || row.type || '문의',
        status: row.status || 'new',
        createdAt: row.createdAt,
        summary: String(row.message || '').slice(0, 180),
        convertedTo: meta?.convertedTo || null,
        replySentAt: meta?.replySentAt || null,
        href: '/?tab=crm&section=inquiries&inquiryId=' + encodeURIComponent(row.id),
      };
      entry.inquiries.push(item);
      entry.timeline.push({
        id: 'inq:' + row.id,
        source: inquiryChannelOf(row),
        kind: 'inquiry',
        at: row.createdAt || '',
        title: item.label,
        summary: item.summary,
        status: item.status,
        href: item.href,
      });
      bumpActivity(entry, row.updatedAt || row.createdAt);
      bumpFirst(entry, row.createdAt);
      if (['new', 'reviewing'].includes(row.status) && !waitlistOnlyInquiry(row)) bumpWaiting(entry, row.createdAt);
    }

    // 2) PULSE / 마케팅 프로젝트
    for (const proj of src.projects()) {
      // 보존 기한이 지나 지운 의뢰(익명화)는 고객 카드에 묶지 않는다
      if (proj.studio?.request?.retiredAt) continue;
      const reqEmail = projectEmail(proj);
      const key = customerIdOf('project:' + proj.id);
      const entry = ensure(key, { displayName: proj.customerName || proj.title, email: reqEmail });
      if (!entry) continue;
      const openMsgs = (proj.messages || []).filter(m => m.author === 'customer' && !m.resolved && m.action !== 'approve');
      const href = '/?tab=crm&section=projects&project=' + encodeURIComponent(proj.id);
      entry.projects.push({
        id: proj.id,
        title: proj.title,
        stage: proj.stage,
        dueDate: proj.dueDate || '',
        nextContactDate: proj.nextContactDate || '',
        ownerName: proj.ownerName || '',
        openCustomerRequests: openMsgs.length,
        updatedAt: proj.updatedAt || proj.createdAt || '',
        href,
      });
      entry.timeline.push({
        id: 'proj:' + proj.id,
        source: '마케팅 프로젝트',
        kind: 'project',
        at: proj.updatedAt || proj.createdAt || '',
        title: proj.title,
        // 저장 코드(producing) 대신 프로젝트 화면과 같은 단계 이름(제작)을 적는다. 모르는 값은 확인할 것으로 보인다(2026-12-15)
        summary: `${Object.hasOwn(CLIENT_STAGES, proj.stage) ? CLIENT_STAGES[proj.stage] + ' 단계' : '단계 확인 필요'} · 담당 ${proj.ownerName || '미지정'}${proj.dueDate ? ' · 전달일 ' + proj.dueDate : ''}`,
        status: proj.stage,
        href,
      });
      bumpActivity(entry, proj.updatedAt || proj.createdAt);
      bumpFirst(entry, proj.createdAt || proj.updatedAt);
      // 가장 최근에 만든 프로젝트(만든 때가 같으면 먼저 본 쪽, 곧 최근에 바뀐 쪽)의 담당
      const startedMs = Date.parse(proj.createdAt || proj.updatedAt || '');
      const latest = entry._latestProject;
      if (!latest || (Number.isFinite(startedMs) && (!Number.isFinite(latest.ms) || startedMs > latest.ms))) {
        entry._latestProject = { ms: startedMs, ownerName: proj.ownerName || '' };
      }
      if (proj.stage !== 'archived' && openMsgs.length) {
        const oldest = openMsgs.map(m => m.at).filter(Boolean).sort()[0];
        bumpWaiting(entry, oldest || proj.updatedAt);
      }
    }

    // 3) PATH 유학 · 정착 상담함 (권한자만)
    for (const c of src.pathCases()) {
      const key = customerIdOf('path:' + c.id);
      const entry = ensure(key, { displayName: c.wants ? c.wants.slice(0, 32) : '유학 정착 상담 학생', synkUserId: c.synkUserId || '' });
      if (!entry) continue;
      const synkIdent = pathEntity(store.get('pathCases', c.id) || c)?.identKey || '';
      if (synkIdent) entry._synkIdents.add(synkIdent);
      const href = '/?tab=crm&section=path&caseId=' + encodeURIComponent(c.id);
      entry.pathCases.push({
        id: c.id,
        kind: c.kind,
        status: c.status,
        urgent: Boolean(c.urgent),
        needsCheck: Boolean(c.needsCheck),
        deadline: c.deadline || '',
        lang: c.lang || 'ko',
        wants: c.wants || '',
        updatedAt: c.updatedAt || c.createdAt || '',
        href,
      });
      entry.timeline.push({
        id: 'path:' + c.id,
        source: 'LIFE 유학 상담',
        kind: 'path_case',
        at: c.updatedAt || c.createdAt || '',
        title: c.wants || '유학 정착 상담',
        summary: `상태 ${c.status}${c.deadline ? ' · 기한 ' + c.deadline : ''}`,
        status: c.status,
        href,
      });
      bumpActivity(entry, c.updatedAt || c.createdAt);
      bumpFirst(entry, c.createdAt || c.updatedAt);
      if (c.status !== 'closed' && (c.status === 'new' || c.waiting || c.urgent || c.needsCheck)) {
        bumpWaiting(entry, c.updatedAt || c.createdAt);
      }
    }

    // 4) 기록 단위 권한으로 메모·태그 필터링, 시드 순서 무관 대표 이름 확정, 타임라인 및 SYNK 여정 계산
    const records = [];
    for (const entry of map.values()) {
      const visibleIds = {
        projects: new Set(entry.projects.map(p => p.id)),
        pathCases: new Set(entry.pathCases.map(c => c.id)),
      };
      entry._visibleIds = visibleIds;
      entry.notes = entry._rawNotes.filter(n => canReadNote(user, n, visibleIds));
      // GA2/R3: 호출자가 읽을 수 있는 권한 범위의 브랜드 킷만 투영한다(대표 이름 폴백 · 검색도 이 투영만 쓴다)
      entry.brandKit = visibleBrandKit(user, entry._brandKits, visibleIds);
      entry.tags = entry._rawTags.filter(t => canReadTag(user, t, entry._tagScopes, visibleIds));
      const isGenericName = (name, email) => {
        const prefix = String(email || entry.email || '').split('@')[0];
        return !name || name === '문의 고객' || (prefix && name === prefix);
      };
      const realSeedName = entry._seedNames.find(s => !isGenericName(s.name, s.email))?.name || '';
      const genericSeedName = entry._seedNames.find(s => Boolean(s.name))?.name || '';
      const brandName = entry.brandKit?.consented && entry.brandKit?.brandName ? entry.brandKit.brandName : '';
      entry.displayName = entry._storedDisplayName || realSeedName || brandName || genericSeedName || entry.email || '이름 없는 고객';
      for (const note of entry.notes) {
        entry.timeline.push({
          id: 'note:' + note.id,
          source: note.fromMessenger ? '메신저 클립' : '직원 메모',
          kind: 'note',
          at: note.at || '',
          title: note.authorName || '담당자',
          summary: note.text,
          status: 'note',
          href: note.href || '',
        });
        bumpActivity(entry, note.at);
      }
      entry.timeline.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));

      const hasStudentSignal = entry.pathCases.length > 0
        || entry.inquiries.some(i => ['lab', 'path-career'].includes(i.category));
      const hasBusinessSignal = entry.projects.length > 0
        || entry.inquiries.some(i => i.source === 'solio' || ['pulse', 'shift-lecture', 'shift-agency', 'shift-automation', 'shift-business'].includes(i.category));

      let track = 'general';
      let stages = [];
      if (hasBusinessSignal && !hasStudentSignal) {
        track = 'business';
        stages = [
          { id: 'inquiry', label: '문의 접수', done: entry.inquiries.length > 0 },
          { id: 'academy', label: 'ACADEMY AI 교육', done: entry.inquiries.some(i => ['shift-lecture', 'shift-agency'].includes(i.category)) },
          { id: 'solio', label: 'PRODUCTS 솔리오', done: entry.inquiries.some(i => i.source === 'solio' || i.category === 'shift-automation') },
          { id: 'marketing', label: 'PULSE 광고', done: entry.projects.length > 0 },
        ];
      } else if (hasStudentSignal) {
        track = 'student';
        // 오프라인 학원의 「한국어 교육」 단계는 12-16에 걷었다(최종 검수 F1). 학생 여정은 LIFE 유학 상담부터 시작한다.
        stages = [
          { id: 'path', label: 'LIFE 유학 상담', done: entry.pathCases.length > 0 || entry.inquiries.some(i => i.category === 'path-career') },
          { id: 'settle', label: '상담 답변 완료', done: entry.pathCases.some(c => c.status === 'answered' || c.status === 'closed') },
        ];
      } else {
        stages = [{ id: 'contact', label: '일반 고객', done: true }];
      }

      const waitingHours = entry.waitingSince ? hoursSince(entry.waitingSince, nowMs) : 0;
      records.push({
        ...entry,
        displayName: entry.displayName || entry.email || '이름 없는 고객',
        journey: { track, stages },
        waitingHours,
        counts: {
          inquiries: entry.inquiries.length,
          projects: entry.projects.length,
          pathCases: entry.pathCases.length,
          notes: entry.notes.length,
        },
      });
    }

    records.sort((a, b) => {
      const aw = a.waitingSince ? 0 : 1, bw = b.waitingSince ? 0 : 1;
      if (aw !== bw) return aw - bw;
      if (a.waitingSince && b.waitingSince) return String(a.waitingSince).localeCompare(String(b.waitingSince));
      return String(b.lastActivityAt || '').localeCompare(String(a.lastActivityAt || ''));
    });
    return records;
  }

  function listCustomers(actor, { q = '', track = 'all', waiting = false } = {}) {
    const user = requireCrm(actor);
    const query = String(q || '').trim().toLowerCase();
    const all = buildCustomerRecords(user);
    const filtered = all.filter(row => {
      if (track !== 'all' && row.journey.track !== track) return false;
      if (waiting && !row.waitingSince) return false;
      if (!query) return true;
      const hay = [
        row.displayName,
        row.email,
        row.brandKit?.brandName,
        ...(row.tags || []),
        ...(row.notes || []).map(n => n.text),
        ...(row.projects || []).map(p => p.title),
        ...(row.inquiries || []).map(i => i.label + ' ' + i.summary),
        ...(row.pathCases || []).map(c => c.wants),
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(query);
    });
    return {
      total: all.length,
      waitingTotal: all.filter(r => Boolean(r.waitingSince)).length,
      items: filtered.map(row => toPublicCustomer(row, user)),
      canWrite: user.role !== 'viewer',
    };
  }

  function requireVisibleCustomer(user, rawKey, { write = false } = {}) {
    const key = String(rawKey || '');
    if (!CUSTOMER_KEY_RE.test(key)) throw fail('고객 식별자가 올바르지 않아요.', 400);
    // 쓰기는 정규 불변 키(crm:<uuid>)만 받는다(구 파생 키의 재할당 충돌 · 권한 오라클이 구조적으로 생기지 않게)
    if (write && !CRM_ID_RE.test(key.toLowerCase())) throw fail('고객 정보를 저장할 때는 정규 고객 식별자(crm:<uuid>)를 사용해 주세요.', 400);
    // 동기화(buildCustomerRecords) 뒤에 해소해야 방금 병합 · 분리된 고객도 정규 UUID로 찾는다
    const records = buildCustomerRecords(user);
    const lower = key.toLowerCase();
    const id = key.slice(key.indexOf(':') + 1), idLower = id.toLowerCase();
    let found = null;
    // GA3: 파생 키(email: · synk: · proj: · inq:)는 전역 색인 · 링크가 아니라 호출자 권한으로 이미 걸러진 records 안에서만 찾는다
    // (권한 밖 문의 · 프로젝트 · 상담의 존재 여부가 응답 차이로 새지 않게). crm:<uuid>는 리디렉션 툼스톤을 따라간 뒤 같은 목록에서 찾는다.
    if (lower.startsWith('crm:')) {
      const targetId = resolveCustomerId(lower);
      found = records.find(r => r.key === targetId);
    } else if (lower.startsWith('email:')) {
      found = records.find(r => r._emailIdents?.has(lower) || (r.email && emailIdentity(r.email) === lower));
    } else if (lower.startsWith('proj:')) {
      found = records.find(r => r.projects.some(p => p.id === id))
        || records.find(r => r.projects.some(p => String(p.id).toLowerCase() === idLower));
    } else if (lower.startsWith('inq:')) {
      // GA8(R3): 같은 원본 ID의 홈페이지 문의와 PATH 상담이 서로 다른 고객에 있으면 홈페이지 문의를 우선한다(대소문자 무관 폴백도 같은 순서)
      found = records.find(r => r.inquiries.some(i => i.id === id))
        || records.find(r => r.pathCases.some(c => c.id === id))
        || records.find(r => r.inquiries.some(i => String(i.id).toLowerCase() === idLower))
        || records.find(r => r.pathCases.some(c => String(c.id).toLowerCase() === idLower));
    } else if (lower.startsWith('synk:')) {
      found = records.find(r => r._synkIdents?.has(lower) || (r.synkUserId && ('synk:' + String(r.synkUserId).toLowerCase()) === lower))
        || records.find(r => r.pathCases.some(c => c.id === id))
        || records.find(r => r.pathCases.some(c => String(c.id).toLowerCase() === idLower));
    }
    if (!found) throw fail('해당 고객 정보를 찾을 수 없거나 열람 권한이 없어요.', 404, 'NOT_FOUND');
    return found;
  }

  function toPublicCustomer(record, user = null) {
    const {
      _storedDisplayName: _sd,
      _seedNames: _sn,
      _rawNotes: _rn,
      _rawTags: _rt,
      _tagScopes: _ts,
      ...rest
    } = record;
    const { tagScopes: _t2, linkedProjectIds: _lp, mergedInto: _mi, brandKits: _bk2, brandKitScope: _bks, brandKitAlternates: _bka, dormantTagCohorts: _dtc, ...pub } = rest;
    const out = Object.fromEntries(Object.entries(pub).filter(([k]) => !k.startsWith('_')));
    if (Array.isArray(out.notes)) out.notes = out.notes.map(n => publicNote(n, user, record._visibleIds || null));
    return out;
  }

  function getCustomer(actor, key) {
    const user = requireCrm(actor);
    const found = requireVisibleCustomer(user, key);
    return { customer: toPublicCustomer(found, user), canWrite: user.role !== 'viewer' };
  }

  // 쓰기 키는 정규 불변 키(crm:<uuid>)만 받는다(순수 형식 검증 — 권한 · 존재 확인은 트랜잭션 안에서)
  function assertWriteKey(key) {
    const raw = String(key || '');
    if (!CUSTOMER_KEY_RE.test(raw)) throw fail('고객 식별자가 올바르지 않아요.', 400);
    if (!CRM_ID_RE.test(raw.toLowerCase())) throw fail('고객 정보를 저장할 때는 정규 고객 식별자(crm:<uuid>)를 사용해 주세요.', 400);
  }

  // GA13(R3): 권한 · 가시 고객 확인을 저장과 같은 원자 구간 안에서 한다(조회와 저장 사이에 이관 · 권한 변경 · 병합이 끼어들 수 없게).
  // 반드시 runAtomic 안에서 부른다.
  function writableCustomerInTx(actor, key) {
    const user = requireCrm(actor, { write: true });
    const rawLower = String(key || '').toLowerCase();
    const records = buildCustomerRecords(user);
    const resolved = resolveCustomerId(rawLower);
    const visible = records.find(r => r.key === resolved);
    // 권한 밖 · 이관됨 · 존재하지 않음은 모두 같은 404(병합 여부 오라클 없음)
    if (!visible) throw fail('해당 고객 정보를 찾을 수 없거나 열람 권한이 없어요.', 404, 'NOT_FOUND');
    // 병합 툼스톤 키로 온 쓰기는 툼스톤을 덮지 않고 막는다(r2 GA7)
    if (resolved !== rawLower) throw fail('그사이 고객 정보가 다른 고객과 병합되었어요. 새로고침한 뒤 다시 저장해 주세요.', 409, 'CONFLICT');
    const scopes = noteScopesFor(user, visible);
    const visibleRefs = noteRefsFor(visible);
    const refs = scopedRefsFor(scopes, visibleRefs);
    const visibleIds = { projects: new Set(visibleRefs.projects), pathCases: new Set(visibleRefs.pathCases) };
    return { user, canonicalKey: visible.key, scopes, refs, visibleIds };
  }

  function addCustomerNote(actor, key, input = {}) {
    // 인증(401) · CRM 쓰기 권한(403)을 입력 형식 검증(400)보다 먼저 확인하고, 트랜잭션 안에서도 최신 권한을 다시 검증한다(GA13)
    requireCrm(actor, { write: true });
    assertWriteKey(key);
    if (!plain(input)) throw fail('메모 입력을 확인해 주세요.');
    const text = cleanText(input.text, 2000, '메모', true);
    // GA10/GA12(R3): 사전 절단 없음 — 이미 보이는 태그는 개수와 무관하게 보존하고 새 태그만 updateScopedTags가 20개로 제한한다
    const tags = input.tags !== undefined
      ? (Array.isArray(input.tags) ? [...new Set(input.tags.map(t => cleanText(String(t || ''), 24, '태그')).filter(Boolean))] : (() => { throw fail('태그는 목록 형태로 보내 주세요.'); })())
      : null;
    const displayName = input.displayName !== undefined ? cleanText(String(input.displayName || ''), 80, '고객 이름') : null;
    let auditUser = null, auditKey = '';
    const saved = runAtomic(() => {
      const { user, canonicalKey, scopes, refs, visibleIds } = writableCustomerInTx(actor, key);
      auditUser = user;
      auditKey = canonicalKey;
      const at = nowIso();
      const current = readProfileDoc(canonicalKey);
      if (input.revision !== undefined && input.revision !== current.revision) {
        throw fail('그사이 다른 담당자가 고객 정보를 수정했어요. 새로고침 후 다시 저장해 주세요.', 409, 'CONFLICT');
      }
      const note = {
        id: randomUUID(),
        text,
        authorId: user.id,
        authorName: user.name || '담당자',
        scopes,
        refs,
        at,
        ...(input.fromMessenger ? { fromMessenger: true } : {}),
        ...(typeof input.href === 'string' && input.href.startsWith('/?') ? { href: input.href.slice(0, 400) } : {}),
      };
      const { tags: nextTags, tagScopes: nextTagScopes, dormantTagCohorts: nextCohorts } = updateScopedTags(
        user,
        current.tags,
        current.tagScopes,
        tags,
        scopes,
        refs,
        visibleIds,
        current.dormantTagCohorts,
      );
      const next = profileOut(canonicalKey, {
        ...current,
        ...(displayName ? { displayName } : {}),
        tags: nextTags,
        tagScopes: nextTagScopes,
        dormantTagCohorts: nextCohorts,
        notes: [note, ...current.notes],
        revision: current.revision + 1,
        createdAt: current.createdAt || at,
        updatedAt: at,
      }, at);
      store.put(CRM_KINDS.profiles, canonicalKey, next);
      return {
        profile: toPublicProfile(next, user, visibleIds),
        note: publicNote(note, user, visibleIds),
      };
    });
    audit(auditUser, 'crm-customer-note-added', auditKey);
    return saved;
  }

  // 브랜드 킷 저장(R3): 호출자가 읽을 수 있는 엔트리만 고치거나 철회하고, 읽을 수 없는 다른 팀 엔트리는 하나도 건드리지 않는다.
  //  - 동의 저장: 읽을 수 있는 동의 킷이 있으면 그 자리 내용만 갱신(범위는 넓히지 않음 — GA1), 없으면 호출자 범위로 새 엔트리 추가(403 없음 — A2)
  //  - 철회: 화면에 표시된 대상(brandKitId) 동의 킷 1개만 철회 툼스톤으로 바꾸고 범위는 유지(GA2/GA3), 없으면 호출자 범위 철회 기록을 남긴다
  function saveBrandKit(actor, key, input = {}) {
    // 인증(401) · CRM 쓰기 권한(403)을 입력 형식 검증(400)보다 먼저 확인하고, 트랜잭션 안에서도 최신 권한을 다시 검증한다(GA13)
    requireCrm(actor, { write: true });
    assertWriteKey(key);
    if (!plain(input)) throw fail('브랜드 키트 입력을 확인해 주세요.');
    const consented = input.consented === true;
    const brandName = cleanText(String(input.brandName || ''), 80, '브랜드 이름');
    const logoUrl = safeHttpsUrl(input.logoUrl || '', '로고 주소');
    const colorsRaw = Array.isArray(input.colors) ? input.colors : [];
    const colors = [...new Set(colorsRaw.map(c => String(c || '').trim().toUpperCase()).filter(c => HEX_COLOR_RE.test(c)))].slice(0, 6);
    const mascotNote = cleanText(String(input.mascotNote || ''), 400, '마스코트 메모');
    const toneNote = cleanText(String(input.toneNote || ''), 400, '말투 메모');
    const hasAssetInput = Boolean(brandName || logoUrl || colors.length || mascotNote || toneNote);
    // GA2/GA3: 화면이 표시하던 브랜드 킷 id(빈 양식이면 '')
    const hasBrandKitId = typeof input.brandKitId === 'string';
    const requestedKitId = hasBrandKitId ? input.brandKitId.trim() : null;
    let auditUser = null, auditKey = '';
    const saved = runAtomic(() => {
      const { user, canonicalKey, scopes, refs, visibleIds } = writableCustomerInTx(actor, key);
      auditUser = user;
      auditKey = canonicalKey;
      const at = nowIso();
      const current = readProfileDoc(canonicalKey);
      if (input.revision !== undefined && input.revision !== current.revision) {
        throw fail('그사이 다른 담당자가 브랜드 키트를 수정했어요. 새로고침 후 다시 저장해 주세요.', 409, 'CONFLICT');
      }
      const callerScope = { scopes: [...scopes], refs: { projects: [...refs.projects], pathCases: [...refs.pathCases] } };
      const readable = current.brandKits.filter(entry => canReadBrandKitEntry(user, entry, visibleIds));
      // 화면 투영(visibleBrandKit)과 같은 기준: 철회 재판정 뒤 살아 있는 읽을 수 있는 동의 킷
      const readableConsented = pruneWithdrawnBrandKits(readable).filter(entry => entry.brandKit.consented === true);
      const assets = { brandName, logoUrl, colors, mascotNote, toneNote };
      // GA2/GA3: 화면이 보낸 brandKitId로 저장 · 철회 대상을 1:1로 고정한다(그사이 대상이 바뀌면 409). brandKitId 없는 직접 API 호출은 최신 동의 킷(하위 호환)
      let target;
      if (hasBrandKitId && requestedKitId) {
        target = readableConsented.find(entry => entry.id === requestedKitId) || null;
        if (!target) throw fail('그사이 표시되던 브랜드 킷이 바뀌었어요. 새로고침한 뒤 다시 저장해 주세요.', 409, 'CONFLICT');
      } else if (hasBrandKitId) {
        if (readableConsented.length > 0) throw fail('그사이 표시할 브랜드 킷이 추가되었어요. 새로고침한 뒤 다시 저장해 주세요.', 409, 'CONFLICT');
        target = null;
      } else {
        target = pickActiveBrandKitEntry(readableConsented);
      }
      let brandKits;
      if (consented) {
        if (target) {
          // 대상 1개만 내용 갱신(범위는 그대로 — GA1)
          brandKits = current.brandKits.map(entry => (entry === target
            ? { ...entry, brandKit: { consented: true, consentedAt: target.brandKit.consentedAt || at, withdrawnAt: null, ...assets } }
            : entry));
        } else {
          // GA4: 호출자가 볼 수 있던 옛 철회 기록에서는 호출자 참조만 뗀다(관리자 철회 · 타 팀 공유 참조 · 떼어 둔 참조(_detachedRefs)는 보존)
          const readableSet = new Set(readable);
          const stripCallerFromWithdrawal = entry => {
            if (entry.brandKit.consented === true) return entry;
            if (entry.scope === null) return user.role === 'admin' ? null : entry;
            if (!withdrawalScopeCovers(entry.scope, callerScope) || !plain(entry.scope)) return entry;
            const ns = normalizeScopedMeta(entry.scope);
            if (user.role === 'admin') {
              if (!metaHasDetached(ns)) return null;
              return { ...entry, scope: normalizeScopedMeta({ ...ns, scopes: [], refs: { projects: [], pathCases: [] } }) };
            }
            if (!Array.isArray(ns.scopes) || ns.scopes.includes('admin')) return entry;
            const projects = ns.refs.projects.filter(id => !visibleIds?.projects?.has(id));
            const pathCaseIds = ns.refs.pathCases.filter(id => !visibleIds?.pathCases?.has(id));
            const remScopes = ns.scopes.filter(sc => {
              if (sc === 'clients') return projects.length > 0;
              if (sc === 'path') return pathCaseIds.length > 0;
              return true;
            });
            if (!remScopes.length && !metaHasDetached(ns)) return null;
            return { ...entry, scope: normalizeScopedMeta({ ...ns, scopes: remScopes, refs: { projects, pathCases: pathCaseIds } }) };
          };
          brandKits = [
            ...current.brandKits.map(entry => (readableSet.has(entry) ? stripCallerFromWithdrawal(entry) : entry)).filter(Boolean),
            { id: randomUUID(), brandKit: { consented: true, consentedAt: at, withdrawnAt: null, ...assets }, scope: callerScope },
          ];
        }
      } else {
        if (!target && hasAssetInput) {
          throw fail('브랜드 자료를 저장하려면 먼저 고객 활용 동의 확인을 체크해 주세요.', 400, 'CONSENT_REQUIRED');
        }
        if (target) {
          // GA2: 화면에 표시된 대상 1개만 철회한다(표시되지 않던 다른 프로젝트의 동의 킷은 비우지 않는다)
          brandKits = current.brandKits.map(entry => (entry === target ? { ...entry, brandKit: emptyBrandKit(at) } : entry));
        } else {
          const sig = scopeSignature(callerScope);
          const same = readable.find(entry => entry.brandKit.consented !== true && !metaHasDetached(entry.scope) && scopeSignature(entry.scope) === sig);
          brandKits = same
            ? current.brandKits.map(entry => (entry === same ? { ...entry, brandKit: emptyBrandKit(at) } : entry))
            : [...current.brandKits, { id: randomUUID(), brandKit: emptyBrandKit(at), scope: callerScope }];
        }
      }
      const next = profileOut(canonicalKey, {
        ...current,
        brandKits,
        revision: current.revision + 1,
        createdAt: current.createdAt || at,
        updatedAt: at,
      }, at);
      store.put(CRM_KINDS.profiles, canonicalKey, next);
      return toPublicProfile(next, user, visibleIds);
    });
    audit(auditUser, 'crm-brand-kit-saved', auditKey);
    return { profile: saved, brandKit: saved.brandKit };
  }

  return {
    readInquiryMeta, buildCustomerRecords, listCustomers, getCustomer, addCustomerNote, saveBrandKit,
  };
}
