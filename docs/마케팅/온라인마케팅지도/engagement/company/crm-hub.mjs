import { createHash, randomUUID } from 'node:crypto';
import { hasWorkspaceFeature } from './workspace-access.mjs';

// 통합 고객관리(CRM Hub · 2026-12-07):
// - 이메일 · SYNK ID · 프로젝트 기준으로 한 사람 360도 고객 카드(사장님 사다리 / 학생 여정)와 타임라인을 묶는다.
// - 권한 경계를 엄격히 지킨다: 홈페이지 문의는 관리자, PULSE 프로젝트는 clients 권한 범위, PATH 상담은 pathCases.list(user)가 허용한 범위만 읽는다.
// - 모든 저장은 기존 documents 테이블의 새 kind(crmCustomerProfiles, crmInquiryMeta, crmReminderDismissals, crmProjectPerformanceShares)를 쓰며 SQL 스키마를 바꾸지 않는다.

export const CRM_KINDS = Object.freeze({
  profiles: 'crmCustomerProfiles',
  projectLinks: 'crmProjectProfileLinks',
  inquiryMeta: 'crmInquiryMeta',
  reminderDismissals: 'crmReminderDismissals',
  performanceShares: 'crmProjectPerformanceShares',
});

const HOUR_MS = 3600000;
const DAY_MS = 86400000;
const CTRL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const SINGLE_LINE_BLOCKED = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const HEX_COLOR_RE = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i;
const CUSTOMER_KEY_RE = /^(?:email:[a-f0-9]{24}|synk:[a-z0-9-]{8,64}|proj:[a-f0-9-]{36}|inq:[a-z0-9_-]{4,80}|name:[a-f0-9]{24})$/i;

const fail = (message, status = 400, code = 'CRM_ERROR') => Object.assign(new Error(message), { status, code });
const sha256 = value => createHash('sha256').update(String(value ?? '')).digest('hex');
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const kstDay = iso => {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms + 9 * HOUR_MS).toISOString().slice(0, 10) : '';
};

function cleanText(value, max, label, required = false) {
  if (typeof value !== 'string' || CTRL_RE.test(value)) throw fail(`${label} 내용을 다시 확인해 주세요.`);
  const out = value.trim();
  if (required && !out) throw fail(`${label} 내용을 입력해 주세요.`);
  if ([...out].length > max) throw fail(`${label} 내용은 ${max}자 이하로 입력해 주세요.`);
  return out;
}

function oneLine(value, max = 300) {
  return String(value ?? '').replace(SINGLE_LINE_BLOCKED, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
}

function safeHttpsUrl(value, label = '주소') {
  if (!value) return '';
  if (typeof value !== 'string') throw fail(`${label} 형식을 확인해 주세요.`);
  const trimmed = value.trim();
  if (!trimmed) return '';
  let parsed;
  try { parsed = new URL(trimmed); } catch { throw fail(`${label}는 https로 시작하는 주소를 입력해 주세요.`); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw fail(`${label}는 https로 시작하는 주소를 입력해 주세요.`);
  if (parsed.href.length > 1000) throw fail(`${label}가 너무 깁니다.`);
  return parsed.href;
}

function normalizeEmail(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim().toLowerCase();
  return EMAIL_RE.test(trimmed) ? trimmed : '';
}

function extractEmail(value) {
  if (typeof value !== 'string') return '';
  const direct = normalizeEmail(value);
  if (direct) return direct;
  const cleaned = value.replace(/mailto:/gi, ' ');
  const match = cleaned.match(/[a-z0-9._%+-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+/i);
  return match ? normalizeEmail(match[0]) : '';
}

export function customerKeyFor({ email = '', synkUserId = '', projectId = '', inquiryId = '', name = '' } = {}) {
  const cleanEmail = normalizeEmail(email);
  if (cleanEmail) return 'email:' + sha256(cleanEmail).slice(0, 24);
  const cleanSynk = typeof synkUserId === 'string' && /^[a-z0-9-]{8,64}$/i.test(synkUserId.trim()) ? synkUserId.trim().toLowerCase() : '';
  if (cleanSynk) return 'synk:' + cleanSynk;
  if (projectId && /^[a-f0-9-]{36}$/i.test(projectId)) return 'proj:' + projectId.toLowerCase();
  if (inquiryId && /^[a-z0-9_-]{4,80}$/i.test(inquiryId)) return 'inq:' + inquiryId;
  const cleanName = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (cleanName) return 'name:' + sha256(cleanName).slice(0, 24);
  return '';
}

function hoursSince(iso, nowMs) {
  const at = Date.parse(iso || '');
  if (!Number.isFinite(at)) return 0;
  return Math.max(0, Math.floor((nowMs - at) / HOUR_MS));
}

function daysUntil(dayStr, todayStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayStr || '') || !/^\d{4}-\d{2}-\d{2}$/.test(todayStr || '')) return null;
  const a = Date.parse(dayStr + 'T00:00:00Z'), b = Date.parse(todayStr + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((a - b) / DAY_MS);
}

function inquiryRoomOf(row) {
  const cat = String(row?.classification?.category || '');
  if (cat === 'lab') return 'lab';
  if (cat === 'path-career') return 'path';
  if (cat === 'pulse') return 'pulse';
  if (cat.startsWith('shift') || row?.source === 'solio-app') return 'shift';
  return 'desk';
}

function inquiryCustomerName(row) {
  if (row?.source === 'solio-app') return '솔리오 사용자 ' + String(row.accountId || '').slice(0, 8);
  const realName = oneLine(row?.name || '', 80);
  if (realName) return realName;
  const email = normalizeEmail(row?.email || '');
  if (email) return email.split('@')[0];
  return '문의 고객';
}

function buildReminderDrafts({ kind, customerName, title, dueDate, waitingHours }) {
  const realName = oneLine(customerName || '', 60);
  const koGreet = realName ? `안녕하세요 ${realName}님,` : '안녕하세요,';
  const enGreet = realName ? `Hello ${realName},` : 'Hello,';
  const mnGreet = realName ? `Сайн байна уу, ${realName}.` : 'Сайн байна уу.';
  const item = title || '진행 중인 건';
  if (kind === 'pulse_preview_idle') {
    return {
      ko: `${koGreet} SYNK 마케팅 제작팀입니다. 보내 드린 「${item}」 시안은 편하게 보셨을까요? 수정하고 싶은 부분이나 마음에 드신 부분을 짧게 알려 주시면 바로 반영해 드리겠습니다.`,
      en: `${enGreet} this is the SYNK production team. Have you had a chance to review the draft for "${item}"? Let us know any edits or approval notes and we will apply them right away.`,
      mn: `${mnGreet} SYNK продакшны баг байна. "${item}" төслийн урьдчилсан хувилбарыг үзэж амжсан уу? Засах зүйл эсвэл батлах саналаа богинохон бичээд өгвөл бид шууд тусгаад явъя.`,
    };
  }
  if (kind === 'pulse_followup_due') {
    return {
      ko: `${koGreet} SYNK 담당자입니다. 「${item}」 진행 상황 확인 및 다음 단계 안내차 연락드렸습니다. 편하신 시간에 회신 주시면 일정에 맞춰 바로 진행하겠습니다.`,
      en: `${enGreet} checking in from SYNK regarding "${item}". Whenever it is convenient, please share your thoughts so we can keep everything moving on schedule.`,
      mn: `${mnGreet} SYNK-ийн хариуцсан ажилтан байна. "${item}" ажлын явцыг шалгаж дараагийн алхмаа тохирохоор холбогдлоо. Завтай үедээ хариу өгнө үү.`,
    };
  }
  if (kind === 'path_deadline_soon') {
    const dueNote = dueDate ? ` (${dueDate} 마감 예정)` : '';
    return {
      ko: `${koGreet} SYNK 라이프 유학 정착 상담팀입니다. 「${item}」 관련 일정${dueNote}이 다가오고 있어 서류나 준비 상태를 함께 확인하려고 연락드렸습니다. 막히는 부분이 있으면 편하게 답장해 주세요.`,
      en: `${enGreet} this is the SYNK Life study and settlement support team. The upcoming deadline${dueDate ? ` (${dueDate})` : ''} for "${item}" is approaching. Please reply if you need help checking documents or next steps.`,
      mn: `${mnGreet} SYNK Life суралцах болон суурьших зөвлөх баг байна. "${item}" ажлын хугацаа${dueDate ? ` (${dueDate})` : ''} дөхөж байгаа тул бичиг баримт, бэлтгэлээ хамт шалгая. Хүндрэлтэй зүйл байвал чөлөөтэй хариу бичээрэй.`,
    };
  }
  return {
    ko: `${koGreet} SYNK입니다. 남겨 주신 「${item}」 문의가 ${waitingHours >= 24 ? '하루 넘게 ' : ''}확인 중이라 먼저 인사드립니다. 담당자가 내용을 검토하고 있으며 곧 상세한 안내를 드리겠습니다.`,
    en: `${enGreet} thank you for contacting SYNK regarding "${item}". Our team is reviewing your request and will share a detailed response shortly.`,
    mn: `${mnGreet} SYNK-д хандсанд баярлалаа. Таны "${item}" хүсэлтийг манай баг нягталж байгаа бөгөөд удахгүй дэлгэрэнгүй хариу өгнө.`,
  };
}

export function createCrmHubService({
  store,
  clientProjects = null,
  websiteInquiries = null,
  pathCases = null,
  companyWork = null,
  pulseMail = null,
  pulseMarketing = null,
  postPerformance = null,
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
    if (write && live.role === 'viewer') throw fail('보기 전용 계정은 내용을 바꿀 수 없어요.', 403, 'FORBIDDEN');
    return live;
  }

  function canAccessCrm(user) {
    if (!user || user.active !== true) return false;
    return user.role === 'admin'
      || hasWorkspaceFeature(user, 'clients')
      || hasWorkspaceFeature(user, 'path')
      || hasWorkspaceFeature(user, 'teaching')
      || hasWorkspaceFeature(user, 'lectures');
  }

  function requireCrm(actor, opts = {}) {
    const user = liveUser(actor, opts);
    if (!canAccessCrm(user)) throw fail('고객 관리 권한이 있는 계정만 열 수 있어요.', 403, 'CRM_FORBIDDEN');
    return user;
  }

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
    if (user.role === 'admin') return true;
    const meta = tagScopes && typeof tagScopes === 'object' ? tagScopes[tag] : null;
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

  function projectKeyOf(proj) {
    if (!proj) return '';
    const reqEmail = extractEmail(proj.contact || proj.studio?.request?.contact?.email || proj.studio?.request?.answers?.email || '');
    return customerKeyFor({ email: reqEmail, projectId: proj.id, name: proj.customerName });
  }

  function allProjectIdsForKey(canonicalKey) {
    if (!canonicalKey) return [];
    const ids = [];
    for (const proj of store.all('clientProjects')) {
      if (proj?.id && projectKeyOf(proj) === canonicalKey) ids.push(proj.id);
    }
    return ids;
  }

  // 열람자 권한 필터를 거치지 않은 전역 저장소 기준으로 키가 다른 고객(문의·다른 프로젝트·PATH 상담)에서 살아 있는지 확인
  function isKeyGloballyActive(candidateKey, ignoreProjectIds = []) {
    if (!candidateKey || candidateKey.startsWith('proj:')) return false;
    const ignored = new Set(ignoreProjectIds);
    for (const proj of store.all('clientProjects')) {
      if (!proj || ignored.has(proj.id)) continue;
      if (projectKeyOf(proj) === candidateKey) return true;
    }
    for (const row of store.all('websiteInquiries')) {
      if (!row) continue;
      try {
        const data = row.payload ? store.decrypt(row.payload) : row;
        const email = normalizeEmail(data?.email || '');
        const k = customerKeyFor({ email, inquiryId: row.id });
        if (k === candidateKey) return true;
      } catch { /* 복호화 불가 테스트 행 무시 */ }
    }
    for (const c of store.all('pathCases')) {
      if (!c) continue;
      const k = customerKeyFor({ synkUserId: c.synkUserId || c.id, inquiryId: c.id });
      if (k === candidateKey) return true;
    }
    return false;
  }

  function findUnlinkedProfileKeysForProject(projectId, currentKey) {
    if (store.get(CRM_KINDS.projectLinks, projectId)?.profileKey === currentKey) return [];
    const matches = [];
    for (const raw of store.all(CRM_KINDS.profiles)) {
      if (!raw || !raw.key || raw.key === currentKey) continue;
      const linked = Array.isArray(raw.linkedProjectIds) && raw.linkedProjectIds.includes(projectId);
      const referenced = Array.isArray(raw.notes) && raw.notes.some(n => Array.isArray(n?.refs?.projects) && n.refs.projects.includes(projectId));
      if (linked || referenced) matches.push(raw.key);
    }
    return matches;
  }

  function hasUnmergedProfileForProject(projectId, targetKey) {
    const existingLink = store.get(CRM_KINDS.projectLinks, projectId);
    if (existingLink?.profileKey && existingLink.profileKey !== targetKey) return true;
    const projKey = 'proj:' + String(projectId || '').toLowerCase();
    if (projKey !== targetKey && store.get(CRM_KINDS.profiles, projKey)) return true;
    return findUnlinkedProfileKeysForProject(projectId, targetKey).length > 0;
  }

  // 배포 전 기존 프로젝트-프로필 연결을 서비스 초기화 시 1회 보충(다른 미이관 프로필이 있는 프로젝트는 덮어쓰지 않음)
  try {
    const at = nowIso();
    for (const proj of store.all('clientProjects')) {
      if (!proj?.id || store.get(CRM_KINDS.projectLinks, proj.id)) continue;
      const key = projectKeyOf(proj);
      if (key && store.get(CRM_KINDS.profiles, key) && !hasUnmergedProfileForProject(proj.id, key)) {
        store.put(CRM_KINDS.projectLinks, proj.id, { projectId: proj.id, profileKey: key, updatedAt: at });
      }
    }
  } catch { /* 초기 빈 저장소나 최소 목업 무시 */ }

  function legacyProfileStillNeededByOther(lk, migratedProjectIds, allLinks) {
    const migratedSet = new Set(migratedProjectIds);
    const linkMap = new Map(allLinks.filter(l => l && l.projectId).map(l => [l.projectId, l.profileKey]));
    const projectNeedsLegacy = pid => {
      if (!pid || migratedSet.has(pid)) return false;
      const proj = store.get('clientProjects', pid);
      if (!proj) return false;
      const curKey = projectKeyOf(proj);
      return linkMap.get(pid) !== curKey;
    };
    if (allLinks.some(l => l && l.profileKey === lk && projectNeedsLegacy(l.projectId))) return true;
    const lkDoc = store.get(CRM_KINDS.profiles, lk);
    if (lkDoc && typeof lkDoc === 'object') {
      if (Array.isArray(lkDoc.linkedProjectIds) && lkDoc.linkedProjectIds.some(projectNeedsLegacy)) return true;
      if (Array.isArray(lkDoc.notes) && lkDoc.notes.some(n => Array.isArray(n?.refs?.projects) && n.refs.projects.some(projectNeedsLegacy))) return true;
    }
    return isKeyGloballyActive(lk, migratedProjectIds);
  }

  function updateScopedTags(user, currentTags, currentTagScopes, submittedTags, scopes, refs, visibleIds) {
    if (submittedTags === null) return { tags: [...currentTags], tagScopes: { ...(currentTagScopes || {}) } };
    const nextTagScopes = { ...(currentTagScopes || {}) };
    const submittedSet = new Set(submittedTags);
    const keptExisting = [];
    for (const t of currentTags) {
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
      const prev = nextTagScopes[t];
      if (!prev) continue;
      const remProjects = (prev.refs?.projects || []).filter(id => !visibleIds?.projects?.has(id));
      const remCases = (prev.refs?.pathCases || []).filter(id => !visibleIds?.pathCases?.has(id));
      const remScopes = (prev.scopes || []).filter(sc => {
        if (sc === 'clients' && hasWorkspaceFeature(user, 'clients')) return remProjects.length > 0;
        if (sc === 'path' && Boolean(pathCases?.roleOf?.(user))) return remCases.length > 0;
        return true;
      });
      if (remScopes.length > 0) {
        nextTagScopes[t] = { scopes: remScopes, refs: { projects: remProjects, pathCases: remCases } };
        keptExisting.push(t);
      } else {
        delete nextTagScopes[t];
      }
    }
    const nextTags = [...new Set([...keptExisting, ...submittedTags])].slice(0, 20);
    for (const t of submittedTags) {
      const prev = nextTagScopes[t];
      if (!prev) {
        nextTagScopes[t] = { scopes: [...scopes], refs: { projects: [...refs.projects], pathCases: [...refs.pathCases] } };
      } else if (!canReadTag(user, t, { [t]: prev }, visibleIds)) {
        // 호출자에게 숨겨져 있던 동명 태그를 새로 추가한 경우에만 호출자 스코프·참조를 병합(기존 가시 태그 범위는 불필요하게 넓히지 않음)
        nextTagScopes[t] = {
          scopes: [...new Set([...(prev.scopes || []), ...scopes])],
          refs: {
            projects: [...new Set([...(prev.refs?.projects || []), ...refs.projects])],
            pathCases: [...new Set([...(prev.refs?.pathCases || []), ...refs.pathCases])],
          },
        };
      }
    }
    const keptSet = new Set(nextTags);
    for (const k of Object.keys(nextTagScopes)) {
      if (!keptSet.has(k)) delete nextTagScopes[k];
    }
    return { tags: nextTags, tagScopes: nextTagScopes };
  }

  function toPublicProfile(doc, user, visibleIds) {
    const { tagScopes: _ts, linkedProjectIds: _lp, ...pub } = doc;
    return {
      ...pub,
      tags: (doc.tags || []).filter(t => canReadTag(user, t, doc.tagScopes, visibleIds)),
      notes: (doc.notes || []).filter(n => canReadNote(user, n, visibleIds)),
    };
  }

  function resolveMergedBrandKit(baseKit, donorDocs) {
    const kits = [baseKit, ...donorDocs.map(d => d.brandKit)].filter(Boolean);
    const latestWithdrawnAt = kits
      .map(k => k.withdrawnAt || '')
      .filter(Boolean)
      .sort()
      .at(-1) || null;
    if (baseKit?.consented) {
      if (!latestWithdrawnAt || (baseKit.consentedAt && baseKit.consentedAt > latestWithdrawnAt)) {
        return baseKit;
      }
    }
    const donor = donorDocs
      .filter(d => d.brandKit?.consented && (!latestWithdrawnAt || (d.brandKit.consentedAt && d.brandKit.consentedAt > latestWithdrawnAt)))
      .sort((a, b) => String(b.brandKit.consentedAt || b.updatedAt || '').localeCompare(String(a.brandKit.consentedAt || a.updatedAt || '')))[0];
    if (donor) return donor.brandKit;
    return {
      consented: false,
      consentedAt: null,
      withdrawnAt: latestWithdrawnAt,
      brandName: '',
      logoUrl: '',
      colors: [],
      mascotNote: '',
      toneNote: '',
    };
  }

  function readProfileDoc(key) {
    const raw = store.get(CRM_KINDS.profiles, key);
    if (!raw || typeof raw !== 'object') {
      return {
        key,
        displayName: '',
        email: '',
        tags: [],
        tagScopes: {},
        notes: [],
        linkedProjectIds: [],
        brandKit: { consented: false, consentedAt: null, withdrawnAt: null, brandName: '', logoUrl: '', colors: [], mascotNote: '', toneNote: '' },
        revision: 0,
        updatedAt: null,
      };
    }
    return {
      key,
      displayName: String(raw.displayName || ''),
      email: String(raw.email || ''),
      tags: Array.isArray(raw.tags) ? raw.tags : [],
      tagScopes: raw.tagScopes && typeof raw.tagScopes === 'object' && !Array.isArray(raw.tagScopes) ? raw.tagScopes : {},
      notes: Array.isArray(raw.notes) ? raw.notes : [],
      linkedProjectIds: Array.isArray(raw.linkedProjectIds) ? raw.linkedProjectIds : [],
      brandKit: {
        consented: raw.brandKit?.consented === true,
        consentedAt: raw.brandKit?.consentedAt || null,
        withdrawnAt: raw.brandKit?.withdrawnAt || null,
        brandName: String(raw.brandKit?.brandName || ''),
        logoUrl: String(raw.brandKit?.logoUrl || ''),
        colors: Array.isArray(raw.brandKit?.colors) ? raw.brandKit.colors : [],
        mascotNote: String(raw.brandKit?.mascotNote || ''),
        toneNote: String(raw.brandKit?.toneNote || ''),
      },
      revision: Number.isSafeInteger(raw.revision) ? raw.revision : 0,
      updatedAt: raw.updatedAt || null,
    };
  }

  function mergeNotesUnique(lists) {
    const seen = new Set();
    const out = [];
    for (const list of lists) {
      for (const note of list || []) {
        if (!note || typeof note !== 'object') continue;
        const id = note.id || `${note.at || ''}:${note.text || ''}`;
        if (seen.has(id)) continue;
        seen.add(id);
        out.push(note);
      }
    }
    out.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
    return out;
  }

  function readInquiryMeta(id) {
    const doc = store.get(CRM_KINDS.inquiryMeta, id);
    return doc && typeof doc === 'object' ? doc : null;
  }

  function buildCustomerRecords(user) {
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
          _legacyKeys: [],
          _rawNotes: [...stored.notes],
          _rawTags: [...stored.tags],
          _tagScopes: { ...stored.tagScopes },
          email: stored.email || seed.email || '',
          synkUserId: seed.synkUserId || '',
          tags: [],
          notes: [],
          brandKit: stored.brandKit,
          revision: stored.revision,
          inquiries: [],
          projects: [],
          pathCases: [],
          schedules: [],
          timeline: [],
          waitingSince: null,
          lastActivityAt: stored.updatedAt || '',
        };
        map.set(key, entry);
      } else {
        if (!entry.email && seed.email) entry.email = seed.email;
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

    // 1) 홈페이지 문의 · 솔리오 피드백
    for (const row of safeInquiries(user)) {
      const email = normalizeEmail(row.email || '');
      const key = customerKeyFor({ email, inquiryId: row.id });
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
        source: item.source === 'solio' ? '솔리오 피드백' : '홈페이지 문의',
        kind: 'inquiry',
        at: row.createdAt || '',
        title: item.label,
        summary: item.summary,
        status: item.status,
        href: item.href,
      });
      bumpActivity(entry, row.updatedAt || row.createdAt);
      if (['new', 'reviewing'].includes(row.status)) bumpWaiting(entry, row.createdAt);
    }

    // 2) PULSE / 마케팅 프로젝트
    for (const proj of safeProjects(user)) {
      const reqEmail = extractEmail(proj.contact || proj.studio?.request?.contact?.email || proj.studio?.request?.answers?.email || '');
      const key = customerKeyFor({ email: reqEmail, projectId: proj.id, name: proj.customerName });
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
        summary: `${proj.stage} 단계 · 담당 ${proj.ownerName || '미지정'}${proj.dueDate ? ' · 전달일 ' + proj.dueDate : ''}`,
        status: proj.stage,
        href,
      });
      bumpActivity(entry, proj.updatedAt || proj.createdAt);
      if (proj.stage !== 'archived' && openMsgs.length) {
        const oldest = openMsgs.map(m => m.at).filter(Boolean).sort()[0];
        bumpWaiting(entry, oldest || proj.updatedAt);
      }
    }

    // 3) PATH 유학 · 정착 상담함 (권한자만)
    for (const c of safePathCases(user)) {
      const key = customerKeyFor({ synkUserId: c.synkUserId || c.id, inquiryId: c.id });
      const entry = ensure(key, { displayName: c.wants ? c.wants.slice(0, 32) : '유학 정착 상담 학생', synkUserId: c.synkUserId || '' });
      if (!entry) continue;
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
        source: '라이프 유학 상담',
        kind: 'path_case',
        at: c.updatedAt || c.createdAt || '',
        title: c.wants || '유학 정착 상담',
        summary: `상태 ${c.status}${c.deadline ? ' · 기한 ' + c.deadline : ''}`,
        status: c.status,
        href,
      });
      bumpActivity(entry, c.updatedAt || c.createdAt);
      if (c.status !== 'closed' && (c.status === 'new' || c.waiting || c.urgent || c.needsCheck)) {
        bumpWaiting(entry, c.updatedAt || c.createdAt);
      }
    }

    // 3.5) 프로젝트 연락처 추가·수정으로 키가 바뀐 경우 기존 proj:<id> 및 전역 고아 이전 링크·참조 프로필을 안전 승계 병합
    for (const entry of map.values()) {
      if (!entry.projects.length) continue;
      const entryProjectIds = entry.projects.map(p => p.id).filter(Boolean);
      const candidateKeys = new Set();
      for (const proj of entry.projects) {
        const projKey = 'proj:' + String(proj.id || '').toLowerCase();
        if (projKey !== entry.key && store.get(CRM_KINDS.profiles, projKey)) {
          candidateKeys.add(projKey);
        }
        const link = store.get(CRM_KINDS.projectLinks, proj.id);
        if (
          link?.profileKey
          && link.profileKey !== entry.key
          && store.get(CRM_KINDS.profiles, link.profileKey)
          && !isKeyGloballyActive(link.profileKey, entryProjectIds)
        ) {
          candidateKeys.add(link.profileKey);
        }
        for (const backKey of findUnlinkedProfileKeysForProject(proj.id, entry.key)) {
          if (backKey.startsWith('proj:') || !isKeyGloballyActive(backKey, entryProjectIds)) {
            candidateKeys.add(backKey);
          }
        }
      }
      if (!candidateKeys.size) continue;
      const legacyDocs = [...candidateKeys].map(k => readProfileDoc(k));
      entry._legacyKeys = [...candidateKeys];
      entry._rawNotes = mergeNotesUnique([entry._rawNotes, ...legacyDocs.map(d => d.notes)]);
      entry._rawTags = [...new Set([...entry._rawTags, ...legacyDocs.flatMap(d => d.tags)])].slice(0, 20);
      for (const d of legacyDocs) {
        Object.assign(entry._tagScopes, d.tagScopes || {});
        if (!entry._storedDisplayName && d.displayName) entry._storedDisplayName = d.displayName;
        bumpActivity(entry, d.updatedAt);
      }
      entry.brandKit = resolveMergedBrandKit(entry.brandKit, legacyDocs);
    }

    // 4) 기록 단위 권한으로 메모·태그 필터링, 시드 순서 무관 대표 이름 확정, 타임라인 및 SYNK 여정 계산
    const records = [];
    for (const entry of map.values()) {
      const visibleIds = {
        projects: new Set(entry.projects.map(p => p.id)),
        pathCases: new Set(entry.pathCases.map(c => c.id)),
      };
      entry.notes = entry._rawNotes.filter(n => canReadNote(user, n, visibleIds));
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
          { id: 'academy', label: 'SHIFT AI 교육', done: entry.inquiries.some(i => ['shift-lecture', 'shift-agency'].includes(i.category)) },
          { id: 'solio', label: 'SHIFT 솔리오', done: entry.inquiries.some(i => i.source === 'solio' || i.category === 'shift-automation') },
          { id: 'marketing', label: '엔터 마케팅 광고', done: entry.projects.length > 0 },
        ];
      } else if (hasStudentSignal) {
        track = 'student';
        stages = [
          { id: 'korean', label: '한국어 교육', done: entry.inquiries.some(i => i.category === 'lab') },
          { id: 'path', label: '라이프 유학 상담', done: entry.pathCases.length > 0 || entry.inquiries.some(i => i.category === 'path-career') },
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
      items: filtered.map(toPublicCustomer),
      canWrite: user.role !== 'viewer',
    };
  }

  function requireVisibleCustomer(user, key) {
    if (!CUSTOMER_KEY_RE.test(String(key || ''))) throw fail('고객 식별자가 올바르지 않아요.', 400);
    const records = buildCustomerRecords(user);
    const keyLower = String(key).toLowerCase();
    const found = records.find(row => row.key === key)
      || records.find(row => (row._legacyKeys || []).includes(key) || (row.projects || []).some(p => ('proj:' + String(p.id || '').toLowerCase()) === keyLower));
    if (!found) throw fail('해당 고객 정보를 찾을 수 없거나 열람 권한이 없어요.', 404, 'NOT_FOUND');
    return found;
  }

  function toPublicCustomer(record) {
    const {
      _storedDisplayName: _sd,
      _seedNames: _sn,
      _legacyKeys: _l,
      _rawNotes: _rn,
      _rawTags: _rt,
      _tagScopes: _ts,
      ...pub
    } = record;
    return pub;
  }

  function getCustomer(actor, key) {
    const user = requireCrm(actor);
    const found = requireVisibleCustomer(user, key);
    return { customer: toPublicCustomer(found), canWrite: user.role !== 'viewer' };
  }

  function mergeLegacyDocsIntoCanonical(canonicalKey, legacyKeys, baseDoc, ignoreProjectIds = []) {
    const safeLegacy = (legacyKeys || []).filter(k =>
      k
      && k !== canonicalKey
      && store.get(CRM_KINDS.profiles, k)
      && (k.startsWith('proj:') || !isKeyGloballyActive(k, ignoreProjectIds)),
    );
    if (!safeLegacy.length) return { merged: baseDoc, migratedKeys: [] };
    const docs = safeLegacy.map(k => readProfileDoc(k));
    const notes = mergeNotesUnique([baseDoc.notes, ...docs.map(d => d.notes)]);
    const tags = [...new Set([...baseDoc.tags, ...docs.flatMap(d => d.tags)])].slice(0, 20);
    const tagScopes = { ...baseDoc.tagScopes };
    for (const d of docs) Object.assign(tagScopes, d.tagScopes || {});
    const linkedProjectIds = [...new Set([...(baseDoc.linkedProjectIds || []), ...docs.flatMap(d => d.linkedProjectIds || [])])];
    const brandKit = resolveMergedBrandKit(baseDoc.brandKit, docs);
    const displayName = baseDoc.displayName || docs.map(d => d.displayName).find(Boolean) || '';
    return {
      merged: { ...baseDoc, displayName, tags, tagScopes, notes, linkedProjectIds, brandKit },
      migratedKeys: safeLegacy,
    };
  }

  function addCustomerNote(actor, key, input = {}) {
    const user = requireCrm(actor, { write: true });
    const visible = requireVisibleCustomer(user, key);
    const canonicalKey = visible.key;
    const legacyKeys = Array.isArray(visible._legacyKeys) ? visible._legacyKeys : [];
    if (!plain(input)) throw fail('메모 입력을 확인해 주세요.');
    const text = cleanText(input.text, 2000, '메모', true);
    const tags = input.tags !== undefined
      ? (Array.isArray(input.tags) ? [...new Set(input.tags.map(t => cleanText(String(t || ''), 24, '태그')).filter(Boolean))].slice(0, 20) : (() => { throw fail('태그는 목록 형태로 보내 주세요.'); })())
      : null;
    const displayName = input.displayName !== undefined ? cleanText(String(input.displayName || ''), 80, '고객 이름') : null;
    const at = nowIso();
    const scopes = noteScopesFor(user, visible);
    const refs = noteRefsFor(visible);
    const visibleIds = { projects: new Set(refs.projects), pathCases: new Set(refs.pathCases) };
    const projectIds = refs.projects;
    const saved = store.transaction(() => {
      const rawCurrent = readProfileDoc(canonicalKey);
      if (input.revision !== undefined && input.revision !== rawCurrent.revision) {
        throw fail('그사이 다른 담당자가 고객 정보를 수정했어요. 새로고침 후 다시 저장해 주세요.', 409, 'CONFLICT');
      }
      const { merged: current, migratedKeys } = mergeLegacyDocsIntoCanonical(canonicalKey, legacyKeys, rawCurrent, projectIds);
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
      const { tags: nextTags, tagScopes: nextTagScopes } = updateScopedTags(
        user,
        current.tags,
        current.tagScopes,
        tags,
        scopes,
        refs,
        visibleIds,
      );
      // 호출자 가시 프로젝트(병합 완료)와, 아직 다른 미이관 프로필이 없는 동일 키 전역 프로젝트만 안전하게 링크 보충
      const safeExtraProjectIds = allProjectIdsForKey(canonicalKey).filter(
        pid => !projectIds.includes(pid) && !store.get(CRM_KINDS.projectLinks, pid) && !hasUnmergedProfileForProject(pid, canonicalKey),
      );
      const safeLinkProjectIds = [...new Set([...projectIds, ...safeExtraProjectIds])];
      const next = {
        ...current,
        ...(displayName ? { displayName } : {}),
        tags: nextTags,
        tagScopes: nextTagScopes,
        linkedProjectIds: [...new Set([...(current.linkedProjectIds || []), ...safeLinkProjectIds])],
        notes: [note, ...current.notes],
        revision: rawCurrent.revision + 1,
        updatedAt: at,
      };
      store.put(CRM_KINDS.profiles, canonicalKey, next);
      for (const pid of safeLinkProjectIds) store.put(CRM_KINDS.projectLinks, pid, { projectId: pid, profileKey: canonicalKey, updatedAt: at });
      const allLinks = store.all(CRM_KINDS.projectLinks);
      for (const lk of migratedKeys) {
        if (!legacyProfileStillNeededByOther(lk, projectIds, allLinks)) store.remove(CRM_KINDS.profiles, lk);
      }
      return {
        profile: toPublicProfile(next, user, visibleIds),
        note,
      };
    });
    audit(user, 'crm-customer-note-added', canonicalKey);
    return saved;
  }

  function saveBrandKit(actor, key, input = {}) {
    const user = requireCrm(actor, { write: true });
    const visible = requireVisibleCustomer(user, key);
    const canonicalKey = visible.key;
    const legacyKeys = Array.isArray(visible._legacyKeys) ? visible._legacyKeys : [];
    if (!plain(input)) throw fail('브랜드 키트 입력을 확인해 주세요.');
    const consented = input.consented === true;
    const brandName = cleanText(String(input.brandName || ''), 80, '브랜드 이름');
    const logoUrl = safeHttpsUrl(input.logoUrl || '', '로고 주소');
    const colorsRaw = Array.isArray(input.colors) ? input.colors : [];
    const colors = [...new Set(colorsRaw.map(c => String(c || '').trim().toUpperCase()).filter(c => HEX_COLOR_RE.test(c)))].slice(0, 6);
    const mascotNote = cleanText(String(input.mascotNote || ''), 400, '마스코트 메모');
    const toneNote = cleanText(String(input.toneNote || ''), 400, '말투 메모');
    const at = nowIso();
    const hasAssetInput = Boolean(brandName || logoUrl || colors.length || mascotNote || toneNote);
    const refs = noteRefsFor(visible);
    const visibleIds = { projects: new Set(refs.projects), pathCases: new Set(refs.pathCases) };
    const projectIds = refs.projects;
    const saved = store.transaction(() => {
      const rawCurrent = readProfileDoc(canonicalKey);
      if (input.revision !== undefined && input.revision !== rawCurrent.revision) {
        throw fail('그사이 다른 담당자가 브랜드 키트를 수정했어요. 새로고침 후 다시 저장해 주세요.', 409, 'CONFLICT');
      }
      const { merged: current, migratedKeys } = mergeLegacyDocsIntoCanonical(canonicalKey, legacyKeys, rawCurrent, projectIds);
      if (!consented && !current.brandKit?.consented && hasAssetInput) {
        throw fail('브랜드 자료를 저장하려면 먼저 고객 활용 동의 확인을 체크해 주세요.', 400, 'CONSENT_REQUIRED');
      }
      const safeExtraProjectIds = allProjectIdsForKey(canonicalKey).filter(
        pid => !projectIds.includes(pid) && !store.get(CRM_KINDS.projectLinks, pid) && !hasUnmergedProfileForProject(pid, canonicalKey),
      );
      const safeLinkProjectIds = [...new Set([...projectIds, ...safeExtraProjectIds])];
      const next = {
        ...current,
        linkedProjectIds: [...new Set([...(current.linkedProjectIds || []), ...safeLinkProjectIds])],
        brandKit: consented
          ? {
              consented: true,
              consentedAt: current.brandKit.consentedAt || at,
              withdrawnAt: null,
              brandName,
              logoUrl,
              colors,
              mascotNote,
              toneNote,
            }
          : {
              consented: false,
              consentedAt: null,
              withdrawnAt: at,
              brandName: '',
              logoUrl: '',
              colors: [],
              mascotNote: '',
              toneNote: '',
            },
        revision: rawCurrent.revision + 1,
        updatedAt: at,
      };
      store.put(CRM_KINDS.profiles, canonicalKey, next);
      for (const pid of safeLinkProjectIds) store.put(CRM_KINDS.projectLinks, pid, { projectId: pid, profileKey: canonicalKey, updatedAt: at });
      const allLinks = store.all(CRM_KINDS.projectLinks);
      for (const lk of migratedKeys) {
        if (!legacyProfileStillNeededByOther(lk, projectIds, allLinks)) store.remove(CRM_KINDS.profiles, lk);
      }
      return toPublicProfile(next, user, visibleIds);
    });
    audit(user, 'crm-brand-kit-saved', canonicalKey);
    return { profile: saved, brandKit: saved.brandKit };
  }

  function buildReminders(user, { includeDismissed = false } = {}) {
    const now = nowIso(), nowMs = Date.parse(now), today = kstDay(now);
    const list = [];
    const dismissalOf = id => store.get(CRM_KINDS.reminderDismissals, user.id + ':' + id);
    const isDismissed = id => {
      const d = dismissalOf(id);
      if (!d) return false;
      if (d.until && d.until > now) return true;
      return d.done === true;
    };

    // 1) PULSE 시안 72시간+ 무응답 / 다음 연락일 도래
    for (const proj of safeProjects(user)) {
      if (proj.stage === 'archived') continue;
      const latestPreview = (proj.versions || []).filter(v => v.kind === 'preview').at(-1);
      const previewAtMs = latestPreview?.createdAt ? Date.parse(latestPreview.createdAt) : NaN;
      const customerRespondedAfterPreview = Number.isFinite(previewAtMs) && (proj.messages || []).some(m => {
        if (m.author !== 'customer') return false;
        const msgMs = Date.parse(m.at || '');
        return Number.isFinite(msgMs) && msgMs >= previewAtMs;
      });
      if (proj.stage !== 'delivered' && latestPreview && !latestPreview.approvedAt && latestPreview.createdAt && !customerRespondedAfterPreview) {
        const waitH = hoursSince(latestPreview.createdAt, nowMs);
        if (waitH >= 72) {
          const id = `pulse-preview:${proj.id}:${latestPreview.id || 'latest'}`;
          if (includeDismissed || !isDismissed(id)) {
            list.push({
              id,
              projectId: proj.id,
              kind: 'pulse_preview_idle',
              room: 'pulse',
              priority: waitH >= 120 ? 0 : 1,
              title: `${proj.title} 시안 확인 안내`,
              customerName: proj.customerName || '고객',
              reason: `시안을 올린 지 ${Math.floor(waitH / 24)}일(${waitH}시간)째 고객 응답이 없어요.`,
              waitingSince: latestPreview.createdAt,
              waitingHours: waitH,
              dueDate: proj.dueDate || '',
              recommendedLang: proj.locale === 'en' ? 'en' : 'ko',
              drafts: buildReminderDrafts({ kind: 'pulse_preview_idle', customerName: proj.customerName, title: proj.title, waitingHours: waitH }),
              href: '/?tab=crm&section=projects&project=' + encodeURIComponent(proj.id),
            });
          }
        }
      }
      if (proj.nextContactDate && proj.nextContactDate <= today) {
        const id = `pulse-followup:${proj.id}:${proj.nextContactDate}`;
        const diff = daysUntil(proj.nextContactDate, today);
        if (includeDismissed || !isDismissed(id)) {
          list.push({
            id,
            projectId: proj.id,
            kind: 'pulse_followup_due',
            room: 'pulse',
            priority: diff !== null && diff < 0 ? 0 : 1,
            title: `${proj.title} 약속된 후속 연락`,
            customerName: proj.customerName || '고객',
            reason: diff !== null && diff < 0 ? `다음 연락일이 ${-diff}일 지났어요.` : '오늘 고객에게 연락하기로 잡힌 날이에요.',
            waitingSince: proj.nextContactDate + 'T00:00:00+09:00',
            waitingHours: hoursSince(proj.nextContactDate + 'T00:00:00+09:00', nowMs),
            dueDate: proj.nextContactDate,
            recommendedLang: proj.locale === 'en' ? 'en' : 'ko',
            drafts: buildReminderDrafts({ kind: 'pulse_followup_due', customerName: proj.customerName, title: proj.title }),
            href: '/?tab=crm&section=projects&project=' + encodeURIComponent(proj.id) + '&followUp=1',
          });
        }
      }
    }

    // 2) 홈페이지 문의 24시간+ 미답변
    for (const row of safeInquiries(user)) {
      if (!['new', 'reviewing'].includes(row.status)) continue;
      const waitH = hoursSince(row.createdAt, nowMs);
      if (waitH < 24) continue;
      const id = `inquiry-overdue:${row.id}`;
      if (!includeDismissed && isDismissed(id)) continue;
      const who = inquiryCustomerName(row);
      const label = row.classification?.label || row.type || '고객 문의';
      list.push({
        id,
        kind: 'inquiry_overdue',
        room: inquiryRoomOf(row),
        priority: waitH >= 48 ? 0 : 1,
        title: `${label} 답변 지연`,
        customerName: who,
        reason: `문의 접수 후 ${waitH}시간째 답변이 나가지 않았어요.`,
        waitingSince: row.createdAt,
        waitingHours: waitH,
        dueDate: '',
        recommendedLang: 'ko',
        drafts: buildReminderDrafts({ kind: 'inquiry_overdue', customerName: who, title: label, waitingHours: waitH }),
        href: '/?tab=crm&section=inquiries&inquiryId=' + encodeURIComponent(row.id),
      });
    }

    // 3) PATH 유학 상담 마감 D-7 또는 48시간+ 대기
    for (const c of safePathCases(user)) {
      if (c.status === 'closed') continue;
      const left = daysUntil(c.deadline, today);
      const waitH = hoursSince(c.updatedAt || c.createdAt, nowMs);
      const nearDeadline = left !== null && left <= 7;
      const idle = waitH >= 48 && c.status !== 'answered';
      if (!nearDeadline && !idle) continue;
      const id = `path-reminder:${c.id}:${c.deadline || 'wait'}`;
      if (!includeDismissed && isDismissed(id)) continue;
      const lang = ['ko', 'mn', 'en'].includes(c.lang) ? c.lang : 'ko';
      const reason = nearDeadline
        ? (left < 0 ? `유학 정착 기한이 ${-left}일 지났어요.` : left === 0 ? '유학 정착 기한이 오늘이에요.' : `유학 정착 기한이 ${left}일 남았어요.`)
        : `상담 접수 후 ${waitH}시간째 기다리고 있어요.`;
      list.push({
        id,
        caseId: c.id,
        kind: 'path_deadline_soon',
        room: 'path',
        priority: c.urgent || (left !== null && left <= 2) ? 0 : 1,
        title: c.wants ? c.wants.slice(0, 60) : '유학 정착 상담 확인',
        customerName: '유학 상담 학생',
        reason,
        waitingSince: c.updatedAt || c.createdAt,
        waitingHours: waitH,
        dueDate: c.deadline || '',
        recommendedLang: lang,
        drafts: buildReminderDrafts({ kind: 'path_deadline_soon', customerName: '', title: c.wants || '유학 정착 준비', dueDate: c.deadline }),
        href: '/?tab=crm&section=path&caseId=' + encodeURIComponent(c.id),
      });
    }

    list.sort((a, b) => a.priority - b.priority || b.waitingHours - a.waitingHours || a.id.localeCompare(b.id));
    return list;
  }

  function listReminders(actor) {
    const user = requireCrm(actor);
    const items = buildReminders(user);
    return { items, total: items.length, generatedAt: nowIso() };
  }

  function dismissReminder(actor, id, input = {}) {
    const user = requireCrm(actor, { write: true });
    const cleanId = cleanText(String(id || ''), 160, '리마인더 ID', true);
    const snoozeDays = input?.snoozeDays === undefined ? 3 : Number(input.snoozeDays);
    if (![0, 1, 3, 7].includes(snoozeDays)) throw fail('다시 알림 기간은 1일, 3일, 7일 또는 완료(0) 중에서 골라 주세요.');
    const at = nowIso();
    const until = snoozeDays > 0 ? new Date(Date.parse(at) + snoozeDays * DAY_MS).toISOString() : null;
    const record = { id: cleanId, userId: user.id, done: snoozeDays === 0, until, at };
    store.put(CRM_KINDS.reminderDismissals, user.id + ':' + cleanId, record);
    audit(user, 'crm-reminder-dismissed', cleanId);
    return { ok: true, dismissal: record };
  }

  function urgentQueue(actor) {
    const user = liveUser(actor);
    const now = nowIso(), nowMs = Date.parse(now);
    const items = [];

    // 1) 홈페이지 신규·검토중 문의 / 솔리오 앱 피드백 (관리자)
    for (const row of safeInquiries(user)) {
      if (!['new', 'reviewing'].includes(row.status)) continue;
      const waitH = hoursSince(row.createdAt, nowMs);
      const isSolio = row.source === 'solio-app';
      const label = row.classification?.label || row.type || '고객 문의';
      items.push({
        id: 'crm-inq:' + row.id,
        kind: 'inquiry',
        room: inquiryRoomOf(row),
        priority: row.status === 'new' && waitH >= 24 ? 0 : row.status === 'new' ? 1 : 2,
        title: `${isSolio ? '[솔리오] ' : ''}${label}`,
        customerName: inquiryCustomerName(row),
        summary: String(row.message || '').slice(0, 180),
        waitingSince: row.createdAt,
        waitingHours: waitH,
        dueDate: '',
        href: '/?tab=crm&section=inquiries&inquiryId=' + encodeURIComponent(row.id),
        draftReply: row.replyDraft || '',
      });
    }

    // 2) PATH 급함 · 위험확인 · 새 상담 (PATH 권한자)
    const queuedPathIds = new Set();
    for (const c of safePathCases(user)) {
      if (c.status === 'closed') continue;
      if (!c.urgent && !c.needsCheck && c.status !== 'new' && !c.waiting) continue;
      queuedPathIds.add(c.id);
      const waitH = hoursSince(c.updatedAt || c.createdAt, nowMs);
      items.push({
        id: 'crm-path:' + c.id,
        kind: 'path_case',
        room: 'path',
        priority: c.urgent || c.needsCheck ? 0 : 1,
        title: c.urgent ? `[긴급] ${c.wants || '유학 정착 상담'}` : (c.wants || '새 유학 정착 상담'),
        customerName: '유학 상담 학생',
        summary: c.needsCheck ? '위험 여부 직접 확인이 필요한 학생 상담이에요.' : '학생이 상담사의 답변을 기다리고 있어요.',
        waitingSince: c.updatedAt || c.createdAt,
        waitingHours: waitH,
        dueDate: c.deadline || '',
        href: '/?tab=crm&section=path&caseId=' + encodeURIComponent(c.id),
        draftReply: '',
      });
    }

    // 3) 방치 · 마감 리마인더 (문의 지연 및 이미 오른 유학 상담과 중복되는 건 제외)
    for (const r of buildReminders(user)) {
      if (r.kind === 'inquiry_overdue') continue;
      if (r.kind === 'path_deadline_soon' && r.caseId && queuedPathIds.has(r.caseId)) continue;
      items.push({
        id: 'crm-rem:' + r.id,
        reminderId: r.id,
        kind: 'reminder',
        room: r.room,
        priority: r.priority,
        title: r.title,
        customerName: r.customerName,
        summary: r.reason,
        waitingSince: r.waitingSince,
        waitingHours: r.waitingHours,
        dueDate: r.dueDate,
        href: r.href,
        draftReply: r.drafts?.[r.recommendedLang || 'ko'] || '',
        recommendedLang: r.recommendedLang || 'ko',
        drafts: r.drafts,
      });
    }

    items.sort((a, b) => a.priority - b.priority || b.waitingHours - a.waitingHours || a.id.localeCompare(b.id));
    return { items, total: items.length, generatedAt: now };
  }

  async function sendInquiryReply(actor, inquiryId, input = {}, context = {}) {
    const user = liveUser(actor, { write: true });
    if (user.role !== 'admin') throw fail('홈페이지 문의 메일 발송은 회사 관리자만 할 수 있어요.', 403, 'FORBIDDEN');
    if (!websiteInquiries) throw fail('문의 접수 서비스가 연결되어 있지 않아요.', 503);
    if (!plain(input) || input.confirmSend !== true) throw fail('실제 메일을 보내기 전에 발송 확인을 체크해 주세요.');
    if (/[\r\n]/.test(String(input.subject || ''))) throw fail('메일 제목에는 줄바꿈을 넣을 수 없어요.');
    const subject = oneLine(cleanText(input.subject, 200, '메일 제목', true), 200);
    const body = cleanText(input.body, 6000, '답변 내용', true);
    const detail = websiteInquiries.get(user, inquiryId);
    const row = detail?.item || detail;
    if (!row) throw fail('해당 문의를 찾지 못했어요.', 404);
    const recipientEmail = normalizeEmail(row.email || '');
    if (row.source === 'solio-app' || !recipientEmail) {
      throw fail('이 문의에는 회신할 이메일 주소가 없어 메일로 보낼 수 없어요.', 400, 'NO_EMAIL');
    }
    if (input.revision !== undefined && input.revision !== row.revision) {
      throw fail('그사이 다른 창에서 문의 내용이 바뀌었어요. 새로 불러온 뒤 다시 보내 주세요.', 409, 'CONFLICT');
    }
    const [mailLocal, mailDomain] = recipientEmail.split('@');
    const mailtoUrl = `mailto:${encodeURIComponent(mailLocal)}@${encodeURIComponent(mailDomain)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    if (!pulseMail || typeof pulseMail.sendDirect !== 'function' || !pulseMail.active?.()) {
      return {
        ok: false,
        relayOff: true,
        mailtoUrl,
        message: '메일 중계가 아직 켜져 있지 않아요. 초안을 복사하거나 기본 메일 앱으로 보내 주세요.',
      };
    }
    const key = 'inquiry-reply:' + inquiryId + ':' + sha256(subject + '\0' + body).slice(0, 12);
    const verdict = await pulseMail.sendDirect({ key, to: recipientEmail, subject, body });
    if (verdict?.kind === 'off') {
      return {
        ok: false,
        relayOff: true,
        mailtoUrl,
        message: '메일 중계가 꺼져 있어 직접 보내지 못했어요. 초안을 복사하거나 기본 메일 앱으로 보내 주세요.',
      };
    }
    if (!['sent', 'duplicate'].includes(verdict?.kind)) {
      throw fail('메일 중계 전송에 실패했어요. 잠시 후 다시 시도하거나 직접 메일 앱으로 보내 주세요.', 502, 'MAIL_SEND_FAILED');
    }
    const sentAt = nowIso();
    const prevMeta = readInquiryMeta(inquiryId) || { id: inquiryId };
    store.put(CRM_KINDS.inquiryMeta, inquiryId, {
      ...prevMeta,
      replySentAt: sentAt,
      replyDelivery: 'relay',
      replySubject: subject.slice(0, 120),
      updatedAt: sentAt,
    });
    audit(user, 'website-inquiry-reply-sent', inquiryId);
    let updated = null;
    let statusSyncPending = false;
    try {
      updated = websiteInquiries.update(user, inquiryId, {
        revision: row.revision,
        status: 'replied',
        replyDraft: body,
      }, context);
    } catch {
      // 동시 수정 충돌(409)이나 갱신 오류 시 다른 담당자의 변경을 덮어쓰지 않고 발송 완료 사실만 안전하게 알린다
      statusSyncPending = true;
    }
    return {
      ok: true,
      relayOff: false,
      sentAt,
      ...(statusSyncPending ? { statusSyncPending: true } : {}),
      item: updated?.item || row,
      message: statusSyncPending
        ? '고객에게 답변 메일은 보냈지만 그사이 다른 담당자가 문의를 수정해 상태는 덮어쓰지 않았어요. 새로고침 후 확인해 주세요.'
        : '고객에게 답변 메일을 보냈고 상태를 답변 완료로 바꿨어요.',
    };
  }

  function convertInquiry(actor, inquiryId, input = {}, context = {}) {
    const user = liveUser(actor, { write: true });
    if (user.role !== 'admin') throw fail('문의 전환은 회사 관리자만 할 수 있어요.', 403, 'FORBIDDEN');
    if (!websiteInquiries) throw fail('문의 접수 서비스가 연결되어 있지 않아요.', 503);
    if (!plain(input)) throw fail('전환 정보를 확인해 주세요.');
    const target = input.target;
    if (!['pulse_project', 'path_work', 'shift_work'].includes(target)) {
      throw fail('전환할 대상을 광고 프로젝트, 유학 상담, 강의 일정 중에서 골라 주세요.');
    }
    const detail = websiteInquiries.get(user, inquiryId);
    const row = detail?.item || detail;
    if (!row) throw fail('해당 문의를 찾지 못했어요.', 404);
    const prevMeta = readInquiryMeta(inquiryId);
    const existingConversion = prevMeta?.conversions?.[target] || (prevMeta?.convertedTo?.target === target ? prevMeta.convertedTo : null);
    if (existingConversion) {
      return { alreadyConverted: true, convertedTo: existingConversion };
    }

    const at = nowIso();
    const defaultTitle = cleanText(
      String(input.title || `${inquiryCustomerName(row)} ${row.classification?.label || '문의'}`),
      120,
      '제목',
      true,
    );
    const customerName = cleanText(String(input.customerName || inquiryCustomerName(row)), 80, '고객 이름', true);
    const summaryText = String(row.message || '').slice(0, 1200);
    let convertedTo;

    if (target === 'pulse_project') {
      if (!clientProjects) throw fail('고객 프로젝트 서비스가 연결되어 있지 않아요.', 503);
      const created = clientProjects.save(user, {
        title: defaultTitle,
        customerName,
        contact: row.email || '',
        ownerId: input.ownerId || user.id,
        dueDate: typeof input.dueDate === 'string' ? input.dueDate : '',
        summary: summaryText.slice(0, 500),
        internalNotes: `[홈페이지 문의 전환 ${kstDay(at)}]\n이메일: ${row.email || '없음'}\n문의 유형: ${row.type || ''}\n원문:\n${summaryText}`,
      });
      const projectId = created.project.id;
      convertedTo = {
        target,
        id: projectId,
        title: created.project.title,
        href: '/?tab=crm&section=projects&project=' + encodeURIComponent(projectId),
        at,
      };
    } else {
      if (!companyWork) throw fail('회사 업무 서비스가 연결되어 있지 않아요.', 503);
      const company = target === 'path_work' ? 'PATH' : 'SHIFT';
      const saved = companyWork.save(user, company, null, {
        title: defaultTitle,
        date: typeof input.dueDate === 'string' ? input.dueDate : '',
        status: 'open',
        note: `[문의 전환 ${kstDay(at)}] ${row.email || ''}\n${summaryText}`.slice(0, 1900),
      });
      const workId = saved.item.id;
      convertedTo = {
        target,
        id: workId,
        title: saved.item.title,
        href: company === 'PATH'
          ? '/?tab=crm&section=path&workId=' + encodeURIComponent(workId)
          : '/?tab=lectures&workId=' + encodeURIComponent(workId),
        at,
      };
    }

    store.put(CRM_KINDS.inquiryMeta, inquiryId, {
      ...(prevMeta || { id: inquiryId }),
      convertedTo,
      conversions: { ...(prevMeta?.conversions || {}), [target]: convertedTo },
      updatedAt: at,
    });
    if (row.status === 'new') {
      try {
        websiteInquiries.update(user, inquiryId, { revision: row.revision, status: 'reviewing', replyDraft: row.replyDraft || '' }, context);
      } catch { /* 이미 바뀐 상태면 그대로 둔다 */ }
    }
    audit(user, 'website-inquiry-converted', inquiryId);
    return { alreadyConverted: false, convertedTo };
  }

  function performancePreview(actor, projectId) {
    const user = liveUser(actor);
    if (!clientProjects) throw fail('프로젝트 서비스가 연결되어 있지 않아요.', 503);
    const row = clientProjects.project(user, projectId, false);
    const now = nowIso();
    const prevShare = store.get(CRM_KINDS.performanceShares, row.id) || null;
    let views = 0, likes = 0, comments = 0, shares = 0, matchedPosts = 0;
    if (postPerformance && typeof postPerformance.observations === 'function') {
      try {
        const obs = postPerformance.observations(user)?.entries || [];
        for (const item of obs) {
          const linkedById = Boolean(item?.projectId && item.projectId === row.id);
          const linkedByReceipt = Boolean(row.receiptId && item?.receiptId && item.receiptId === row.receiptId);
          if (linkedById || linkedByReceipt) {
            matchedPosts++;
            views += Number(item.views || 0) || 0;
            likes += Number(item.likes || 0) || 0;
            comments += Number(item.comments || 0) || 0;
            shares += Number(item.shares || 0) || 0;
          }
        }
      } catch { /* 관측이 없어도 수동 입력으로 공유 가능 */ }
    }
    return {
      project: { id: row.id, title: row.title, customerName: row.customerName, stage: row.stage, deliveredAt: row.deliveredAt || row.updatedAt || null },
      observed: { matchedPosts, views, reactions: likes + comments + shares, likes, comments, shares },
      lastShared: prevShare,
      suggested: {
        title: oneLine(`${row.title} 성과 요약`, 80),
        headline: oneLine(`${row.customerName || '고객'}님 영상 납품 후 성과를 한 장으로 정리했어요`, 160),
        periodDays: 14,
        views,
        reactions: likes + comments + shares,
        inquiries: prevShare?.inquiries ?? 0,
        orders: prevShare?.orders ?? 0,
        nextActions: ['반응이 좋았던 초반 장면을 후속 숏폼에도 이어서 활용해요', '유입이 많았던 채널에 고정 게시물과 문의 링크를 유지해요'],
      },
      generatedAt: now,
    };
  }

  function sharePerformanceReport(actor, projectId, input = {}) {
    const user = liveUser(actor, { write: true });
    if (!clientProjects || !pulseMarketing) throw fail('성과 공유 서비스가 연결되어 있지 않아요.', 503);
    const row = clientProjects.project(user, projectId, true);
    if (!plain(input)) throw fail('성과 공유 입력을 확인해 주세요.');
    const now = nowIso(), nowMs = Date.parse(now);
    const rawPeriod = input.periodDays === '' || input.periodDays === null || input.periodDays === undefined ? NaN : Number(input.periodDays);
    const periodDays = Math.min(90, Math.max(1, Number.isFinite(rawPeriod) ? Math.round(rawPeriod) : 14));
    const fromIso = new Date(nowMs - periodDays * DAY_MS).toISOString();
    const toIso = now;
    const safeMetric = val => {
      const n = val === '' || val === null || val === undefined ? 0 : Number(val);
      return Number.isFinite(n) && n > 0 ? Math.min(1e9, Math.round(n)) : 0;
    };
    const views = safeMetric(input.views);
    const reactions = safeMetric(input.reactions);
    const inquiries = safeMetric(input.inquiries);
    const orders = safeMetric(input.orders);
    const title = oneLine(input.title || `${row.title} 성과 요약`, 80);
    const headline = oneLine(input.headline || `최근 ${periodDays}일간 조회 ${views.toLocaleString('ko-KR')}회, 문의 ${inquiries.toLocaleString('ko-KR')}건이 확인됐어요`, 160);
    if (!title || !headline) throw fail('제목과 핵심 한 줄을 입력해 주세요.');

    const rawHighlights = Array.isArray(input.highlights) ? input.highlights : (typeof input.highlights === 'string' ? input.highlights.split(/\r?\n/) : []);
    const highlights = rawHighlights
      .map(line => oneLine(line, 550))
      .filter(Boolean)
      .slice(0, 4);
    const metricSummary = oneLine(
      `집계 기간 최근 ${periodDays}일 기준 조회수 ${views.toLocaleString('ko-KR')}회, 좋아요 및 반응 ${reactions.toLocaleString('ko-KR')}건, 유입 문의 ${inquiries.toLocaleString('ko-KR')}건, 확인된 주문 ${orders.toLocaleString('ko-KR')}건입니다.`,
      580,
    );
    const body = [metricSummary, ...highlights].slice(0, 6);
    const rawNextActions = Array.isArray(input.nextActions) ? input.nextActions : (typeof input.nextActions === 'string' ? input.nextActions.split(/\r?\n/) : []);
    const nextActions = rawNextActions
      .map(line => oneLine(line, 155))
      .filter(Boolean)
      .slice(0, 3);
    const runId = 'perf-' + kstDay(now).replace(/-/g, '') + '-' + randomUUID().slice(0, 6);

    const saved = pulseMarketing.save(user, row.id, {
      report: {
        kind: 'memo',
        version: 1,
        runId,
        title,
        measuredAt: { from: fromIso, to: toIso },
        notes: [oneLine(`담당자 ${user.name || 'SYNK'} 공유`, 200)],
        headline,
        body,
        nextActions,
      },
    });
    const shareRecord = {
      projectId: row.id,
      runId,
      title,
      headline,
      periodDays,
      views,
      reactions,
      inquiries,
      orders,
      sharedAt: now,
      sharedBy: user.id,
      sharedByName: user.name || '담당자',
    };
    store.put(CRM_KINDS.performanceShares, row.id, shareRecord);
    audit(user, 'crm-performance-report-shared', row.id);
    return { ok: true, report: saved.head, share: shareRecord, visibleInLounge: saved.visible };
  }

  function clipMessengerMessage(actor, input = {}) {
    const user = liveUser(actor, { write: true });
    if (!plain(input)) throw fail('붙일 대화 정보를 확인해 주세요.');
    const targetType = input.targetType;
    if (!['project', 'customer'].includes(targetType)) throw fail('붙일 대상은 프로젝트 또는 고객 중에서 골라 주세요.');
    const messageText = cleanText(input.messageText, 1200, '메시지 내용', true);
    const channelName = cleanText(String(input.channelName || '메신저'), 80, '대화방');
    const authorName = cleanText(String(input.authorName || user.name || '동료'), 60, '작성자');
    const at = nowIso();
    const stamp = kstDay(at);
    const clipLine = `[메신저 클립 ${stamp} ${channelName} / ${authorName}] ${messageText}`;

    if (targetType === 'project') {
      if (!clientProjects) throw fail('프로젝트 서비스가 연결되어 있지 않아요.', 503);
      const projectId = cleanText(String(input.targetId || ''), 64, '프로젝트 ID', true);
      const row = clientProjects.project(user, projectId, true);
      const nextNotes = [row.internalNotes || '', clipLine].filter(Boolean).join('\n\n');
      if (nextNotes.length > 2950) {
        throw fail('프로젝트 내부 메모가 가득 차서 더 붙일 수 없어요. 기존 메모를 정리하거나 통합 고객 메모로 붙여 주세요.', 400, 'NOTES_FULL');
      }
      const updated = clientProjects.save(user, {
        revision: row.revision,
        title: row.title,
        customerName: row.customerName,
        contact: row.contact || '',
        ownerId: row.ownerId,
        reviewerId: row.reviewerId || '',
        stage: row.stage,
        dueDate: row.dueDate || '',
        nextContactDate: row.nextContactDate || '',
        nextStep: row.nextStep || '',
        summary: row.summary || '',
        terms: row.terms || '',
        internalNotes: nextNotes,
      }, row.id);
      audit(user, 'crm-messenger-clipped-project', row.id);
      return {
        ok: true,
        targetType: 'project',
        targetId: row.id,
        href: '/?tab=crm&section=projects&project=' + encodeURIComponent(row.id) + '&note=1',
        project: updated.project,
      };
    }

    const customerKey = cleanText(String(input.targetId || ''), 120, '고객 ID', true);
    const href = input.channelId && input.messageId
      ? `/?tab=messenger&channelId=${encodeURIComponent(String(input.channelId))}&messageId=${encodeURIComponent(String(input.messageId))}`
      : '';
    const saved = addCustomerNote(user, customerKey, { text: clipLine, fromMessenger: true, href });
    return {
      ok: true,
      targetType: 'customer',
      targetId: customerKey,
      href: '/?tab=crm&section=customers&customer=' + encodeURIComponent(customerKey),
      note: saved.note,
    };
  }

  function assist(actor, input = {}) {
    const user = liveUser(actor, { write: true });
    if (!plain(input)) throw fail('도우미 요청을 확인해 주세요.');
    const mode = input.mode;
    if (!['polish', 'translate', 'summarize'].includes(mode)) throw fail('도우미 모드를 확인해 주세요.');
    const lang = ['ko', 'mn', 'en'].includes(input.lang) ? input.lang : 'ko';
    const tone = ['polite', 'warm', 'concise'].includes(input.tone) ? input.tone : 'polite';

    if (mode === 'summarize') {
      const messages = Array.isArray(input.messages) ? input.messages.slice(-30) : [];
      const rawText = typeof input.text === 'string' ? input.text.trim() : '';
      if (!messages.length && !rawText) throw fail('요약할 대화나 본문이 비어 있어요.');
      const normalized = messages.length
        ? messages.map(m => ({ author: String(m?.author || '고객'), text: String(m?.text || '').replace(/\s+/g, ' ').trim() })).filter(m => m.text)
        : rawText.split(/\n+/).map(line => ({ author: '원문', text: line.trim() })).filter(m => m.text);
      const first = normalized[0]?.text || '';
      const lastCustomer = [...normalized].reverse().find(m => /고객|student|customer|문의/i.test(m.author))?.text || normalized.at(-1)?.text || '';
      const questionLike = normalized.find(m => /[?？]|요청|수정|문의|알려|가능|언제|비용|견적|비자|서류/.test(m.text))?.text || lastCustomer;
      const lines = [
        `1. 현재 상황: ${first.slice(0, 110)}${first.length > 110 ? '…' : ''}`,
        `2. 핵심 요청: ${questionLike.slice(0, 110)}${questionLike.length > 110 ? '…' : ''}`,
        `3. 다음 할 일: 최근 전달 내용(${lastCustomer.slice(0, 70)}${lastCustomer.length > 70 ? '…' : ''})을 확인하고 기한과 담당자를 맞춰 회신해 주세요.`,
      ];
      return { mode, lines, result: lines.join('\n'), note: '기록된 원문을 바탕으로 정리한 3줄 요약이에요.' };
    }

    const source = cleanText(input.text, 4000, '초안 내용', true);
    const cleaned = source.replace(/\s*·\s*/g, ', ').replace(/\s*—\s*/g, ', ').replace(/\n{3,}/g, '\n\n').trim();

    if (mode === 'polish') {
      if (lang === 'en') {
        const opener = tone === 'warm' ? 'Hello! Thank you for reaching out to SYNK.' : 'Hello, this is SYNK.';
        const closer = tone === 'concise' ? 'Please let us know if anything else is needed.' : 'Please feel free to reply anytime if you have additional questions or edits.';
        return { mode, lang, tone, result: `${opener}\n\n${cleaned}\n\n${closer}`, note: '영문 고객 응대 어조로 다듬은 초안이에요.' };
      }
      if (lang === 'mn') {
        const opener = 'Сайн байна уу, SYNK баг байна.';
        const closer = 'Асуух зүйл эсвэл нэмэлт санал байвал чөлөөтэй хариу бичээрэй.';
        return { mode, lang, tone, result: `${opener}\n\n${cleaned}\n\n${closer}`, note: '몽골어 인사말과 마무리로 정돈한 초안이에요. 본문 현지어는 발송 전 한 번 확인해 주세요.' };
      }
      const hasGreeting = /^(안녕|반갑|감사)/.test(cleaned);
      const hasClosing = /(감사합니다|부탁드립니다|알려 주세요|회신|연락 주세요)[.!?]?$/.test(cleaned);
      const opener = hasGreeting ? '' : (tone === 'warm' ? '안녕하세요, SYNK입니다. 소중한 의견 남겨 주셔서 감사합니다.\n\n' : tone === 'concise' ? '안녕하세요, SYNK 담당자입니다.\n\n' : '안녕하세요, SYNK입니다.\n\n');
      const closer = hasClosing ? '' : (tone === 'concise' ? '\n\n확인 후 편하게 회신 부탁드립니다.' : '\n\n추가로 궁금하시거나 조정하고 싶은 부분이 있으시면 언제든 편하게 말씀해 주세요. 감사합니다.');
      return { mode, lang, tone, result: `${opener}${cleaned}${closer}`, note: '담백하고 정중한 한국어 고객 응대 문안으로 다듬었어요.' };
    }

    // translate mode: 정직한 구조화 초안 제공 (유료 외부 API 임의 호출 금지)
    if (lang === 'en') {
      return {
        mode,
        lang,
        result: `Hello, this is SYNK.\n\nThank you for your message. Here is our update:\n${cleaned}\n\nPlease let us know if you have any questions or would like any adjustments.`,
        note: '영문 안내 틀에 원문을 넣은 초안이에요. 본문 세부 표현은 발송 전 영문으로 다듬어 주세요.',
        needsReview: true,
      };
    }
    if (lang === 'mn') {
      return {
        mode,
        lang,
        result: `Сайн байна уу, SYNK баг байна.\n\nТаны хүсэлтийн дагуу дараах мэдээллийг хүргэж байна:\n${cleaned}\n\nНэмэлт асуулт байвал чөлөөтэй хариу бичээрэй.`,
        note: '몽골어 안내 틀에 원문을 넣은 초안이에요. PATH 상담함의 전용 번역 버튼이나 현지어 검수 후 발송해 주세요.',
        needsReview: true,
      };
    }
    return {
      mode,
      lang: 'ko',
      result: `안녕하세요, SYNK입니다.\n\n${cleaned}\n\n확인 후 편하신 시간에 답변 부탁드립니다.`,
      note: '한국어 안내 초안이에요.',
      needsReview: false,
    };
  }

  return {
    listCustomers,
    getCustomer,
    addCustomerNote,
    saveBrandKit,
    listReminders,
    dismissReminder,
    urgentQueue,
    sendInquiryReply,
    convertInquiry,
    performancePreview,
    sharePerformanceReport,
    clipMessengerMessage,
    assist,
    readInquiryMeta,
  };
}
