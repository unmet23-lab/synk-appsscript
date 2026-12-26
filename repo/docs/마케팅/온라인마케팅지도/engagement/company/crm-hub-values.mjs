import { createHash, randomUUID } from 'node:crypto';

export const CRM_KINDS = Object.freeze({
  profiles: 'crmCustomerProfiles',
  entityLinks: 'crmEntityLinks',
  identityIndex: 'crmIdentityIndex',
  inquiryMeta: 'crmInquiryMeta',
  reminderDismissals: 'crmReminderDismissals',
  performanceShares: 'crmProjectPerformanceShares',
});

const HOUR_MS = 3600000;
const DAY_MS = 86400000;
const CTRL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const SINGLE_LINE_BLOCKED = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
// 메모 저장의 태그 목록: 이미 보이는 태그는 개수 제한 없이 그대로 다시 보낼 수 있고(무손실 · 사전 절단 없음), 새로 더하는 태그만 한 번에 20개까지
const TAG_NEW_LIMIT = 20;
const HEX_COLOR_RE = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i;
const CRM_UUID_SRC = 'crm:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CRM_ID_RE = new RegExp('^' + CRM_UUID_SRC + '$');
const CUSTOMER_KEY_RE = new RegExp('^(?:' + CRM_UUID_SRC + '|email:[a-f0-9]{24}|synk:[a-z0-9-]{8,64}|proj:[a-f0-9-]{36}|inq:[a-z0-9_-]{4,80}|name:[a-f0-9]{24})$', 'i');

const fail = (message, status = 400, code = 'CRM_ERROR') => Object.assign(new Error(message), { status, code });
const sha256 = value => createHash('sha256').update(String(value ?? '')).digest('hex');
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
// GA5: 태그 이름이 toString · constructor · valueOf · __proto__여도 프로토타입 속성을 메타로 오인하지 않게 자기 속성만 읽고, 태그 키 맵은 프로토타입 없는 객체로 만든다
const ownMeta = (obj, key) => (obj && typeof obj === 'object' && Object.hasOwn(obj, key) ? obj[key] : undefined);
const tagMap = (src = null) => Object.assign(Object.create(null), src && typeof src === 'object' ? src : {});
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

// 문의를 받은 곳 이름. 고객 기록 타임라인과 사무실 긴급 대기가 같은 말을 쓴다
function inquiryChannelOf(row) {
  return row?.source === 'solio-app' ? '솔리오 피드백' : '홈페이지 문의';
}

// 긴 글을 max 글자 단위(UTF-16)에서 자르되 이모지 같은 짝 글자를 반으로 가르지 않는다
function clipText(value, max) {
  const text = String(value ?? '');
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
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

const strArray = value => (Array.isArray(value) ? value.filter(v => typeof v === 'string') : []);

const uniqStr = value => [...new Set(strArray(value))];

// 스코프 결속 참조 불변식: refs.projects는 'clients' 스코프가 있을 때만, refs.pathCases는 'path' 스코프가 있을 때만 비지 않는다.
// _detachedRefs.projects는 'clients' 스코프에서, _detachedRefs.pathCases는 'path' 스코프에서 떼어 낸 ID만 담는 단순 배열이다.
// scopes가 없는(undefined) 구 메모는 관리자 전용으로 그대로 둔다(참조는 비운다).
function normalizeScopedMeta(meta) {
  const src = plain(meta) ? meta : {};
  const scopes = Array.isArray(src.scopes) ? uniqStr(src.scopes) : undefined;
  const hasClients = Boolean(scopes && scopes.includes('clients'));
  const hasPath = Boolean(scopes && scopes.includes('path'));
  const out = {
    ...src,
    refs: {
      projects: hasClients ? uniqStr(src.refs?.projects) : [],
      pathCases: hasPath ? uniqStr(src.refs?.pathCases) : [],
    },
  };
  if (scopes === undefined) delete out.scopes;
  else out.scopes = scopes;
  const det = { projects: uniqStr(src._detachedRefs?.projects), pathCases: uniqStr(src._detachedRefs?.pathCases) };
  if (det.projects.length || det.pathCases.length) out._detachedRefs = det;
  else delete out._detachedRefs;
  return out;
}

// 양쪽을 먼저 정규화한 뒤 스코프 · 참조 · 떼어 둔 참조를 합집합으로 합친다(양쪽 모두 스코프가 없던 구 메타는 스코프 없음 그대로 — 관리자 전용 유지)
function scopedMetaUnion(a, b) {
  const na = normalizeScopedMeta(a), nb = normalizeScopedMeta(b);
  const scopes = na.scopes === undefined && nb.scopes === undefined
    ? undefined
    : uniqStr([...(na.scopes || []), ...(nb.scopes || [])]);
  const out = {
    ...(scopes !== undefined ? { scopes } : {}),
    refs: {
      projects: uniqStr([...na.refs.projects, ...nb.refs.projects]),
      pathCases: uniqStr([...na.refs.pathCases, ...nb.refs.pathCases]),
    },
  };
  const det = {
    projects: uniqStr([...(na._detachedRefs?.projects || []), ...(nb._detachedRefs?.projects || [])]),
    pathCases: uniqStr([...(na._detachedRefs?.pathCases || []), ...(nb._detachedRefs?.pathCases || [])]),
  };
  if (det.projects.length || det.pathCases.length) out._detachedRefs = det;
  return out;
}

// 동명 태그는 양쪽 스코프·참조를 합집합으로 보존한다(어느 한쪽이 스코프 없는 공개 태그면 공개로 유지). 병합에서는 개수를 자르지 않는다.
function mergeTagSets(base, donor) {
  const tags = [...new Set([...(base.tags || []), ...(donor.tags || [])])];
  const tagScopes = tagMap();
  for (const t of tags) {
    const inBase = (base.tags || []).includes(t), inDonor = (donor.tags || []).includes(t);
    const metaBase = inBase ? ownMeta(base.tagScopes, t) || null : undefined;
    const metaDonor = inDonor ? ownMeta(donor.tagScopes, t) || null : undefined;
    if (inBase && inDonor) {
      if (metaBase && metaDonor) tagScopes[t] = scopedMetaUnion(metaBase, metaDonor);
    } else {
      const meta = inBase ? metaBase : metaDonor;
      if (meta) tagScopes[t] = normalizeScopedMeta(meta);
    }
  }
  return { tags, tagScopes };
}

// ── 브랜드 킷 단일 정본(R3 · brandKits) ─────────────────────────────────────────
// 저장 정본은 개수 제한 없는 권한 범위별 배열 brandKits: [{ id, brandKit, scope }]다(대표 슬롯 · 전역 철회 시각 · 개수 절단 없음).
//  - scope === null: 범위를 모르는 구판 킷 — fail-closed로 관리자만 본다
//  - scope.scopes === []: 모든 참조가 떨어져 복원 대기 중인 휴면 킷 — 관리자 포함 화면에서 숨기고 재병합 · 재합류 때 되살린다
//  - 철회 엔트리(consented: false + withdrawnAt)는 같은 범위(withdrawalScopeCovers)의 더 이른 동의만 무효화한다(다른 팀 킷은 건드리지 않는다)
function emptyBrandKit(withdrawnAt = null) {
  return { consented: false, consentedAt: null, withdrawnAt, brandName: '', logoUrl: '', colors: [], mascotNote: '', toneNote: '' };
}

function brandKitOf(kit) {
  return {
    consented: kit?.consented === true,
    consentedAt: kit?.consentedAt || null,
    withdrawnAt: kit?.withdrawnAt || null,
    brandName: String(kit?.brandName || ''),
    logoUrl: String(kit?.logoUrl || ''),
    colors: Array.isArray(kit?.colors) ? kit.colors.filter(c => typeof c === 'string') : [],
    mascotNote: String(kit?.mascotNote || ''),
    toneNote: String(kit?.toneNote || ''),
  };
}

// 동의도 철회도 아닌 빈 엔트리는 버린다(의미 없는 자리 차지 방지)
function normalizeBrandKitEntry(entry, fallbackId) {
  if (!plain(entry) || !plain(entry.brandKit)) return null;
  const brandKit = brandKitOf(entry.brandKit);
  if (brandKit.consented !== true && !brandKit.withdrawnAt) return null;
  return {
    id: typeof entry.id === 'string' && entry.id ? entry.id.slice(0, 160) : fallbackId,
    brandKit,
    scope: plain(entry.scope) ? normalizeScopedMeta(entry.scope) : null,
  };
}

// 저장 문서에서 brandKits를 읽는다. brandKits가 없는 구판 문서(brandKit · brandKitScope · brandKitAlternates)는 읽을 때만 변환한다.
// 구판 ID는 고객 키를 붙여 결정적으로 만든다(서로 다른 고객의 구판 킷이 병합 때 같은 ID로 뭉개지지 않게)
function brandKitsFromRaw(raw, key) {
  if (Array.isArray(raw?.brandKits)) {
    return raw.brandKits.map((entry, i) => normalizeBrandKitEntry(entry, `brand-kit:${key}:${i}`)).filter(Boolean);
  }
  const out = [];
  if (raw?.brandKit?.consented === true || raw?.brandKit?.withdrawnAt) {
    const main = normalizeBrandKitEntry({ id: 'legacy-brand-kit:' + key, brandKit: raw.brandKit, scope: raw.brandKitScope }, 'legacy-brand-kit:' + key);
    if (main) out.push(main);
  }
  if (Array.isArray(raw?.brandKitAlternates)) {
    raw.brandKitAlternates.forEach((alt, i) => {
      if (!plain(alt)) return;
      const id = `legacy-brand-kit-alt:${key}:${i}`;
      const entry = normalizeBrandKitEntry({ id, brandKit: alt.brandKit, scope: alt.brandKitScope }, id);
      if (entry) out.push(entry);
    });
  }
  return out;
}

// 동의 엔트리 중 가장 늦게 동의한 1개(동률이면 배열 앞쪽 — 병합 기준 고객 우선으로 결정적)
function pickActiveBrandKitEntry(entries) {
  let chosen = null;
  for (const entry of entries || []) {
    if (entry?.brandKit?.consented !== true) continue;
    if (!chosen || String(entry.brandKit.consentedAt || '') > String(chosen.brandKit.consentedAt || '')) chosen = entry;
  }
  return chosen;
}

// 철회 범위가 동의 킷 범위를 덮는가(비대칭): 관리자 철회는 전사 적용(범위 없는 구판 철회는 아무것도 덮지 않음), 비관리자 철회는 같은 스코프의 겹치는 참조에만 적용한다.
// 비관리자 철회는 범위 없는 구판(관리자 전용) 킷이나 다른 팀 프로젝트의 킷을 절대 무효화하지 못한다(A1/A5).
function withdrawalScopeCovers(wScope, cScope) {
  // 범위가 없는 구판 철회(scope: null)는 소속 팀을 알 수 없으므로 병합 시 다른 엔트리를 임의로 무효화하지 않는다(GA7/GA9/GA11).
  // 같은 고객의 동일 구판 ID끼리는 mergeSameBrandKit이 이미 시각 비교로 처리한다.
  if (wScope === null || wScope === undefined || !plain(wScope)) return false;
  const nw = normalizeScopedMeta(wScope);
  if (!Array.isArray(nw.scopes) || nw.scopes.length === 0) return false;
  if (nw.scopes.includes('admin')) return true;
  if (cScope === null || cScope === undefined || !plain(cScope)) return false;
  const nc = normalizeScopedMeta(cScope);
  if (!Array.isArray(nc.scopes) || nc.scopes.length === 0) return false;
  if (nw.scopes.includes('clients') && nc.scopes.includes('clients')) {
    if (nw.refs.projects.some(id => nc.refs.projects.includes(id))) return true;
    if (!nw.refs.projects.length && !nc.refs.projects.length) return true;
  }
  if (nw.scopes.includes('path') && nc.scopes.includes('path')) {
    if (nw.refs.pathCases.some(id => nc.refs.pathCases.includes(id))) return true;
    if (!nw.refs.pathCases.length && !nc.refs.pathCases.length) return true;
  }
  return false;
}

function withdrawalAppliesTo(w, c) {
  if (!(w?.brandKit?.consented !== true && Boolean(w?.brandKit?.withdrawnAt))) return false;
  if (c?.brandKit?.consented !== true) return false;
  if (c.brandKit.consentedAt && String(c.brandKit.consentedAt) > String(w.brandKit.withdrawnAt)) return false;
  return withdrawalScopeCovers(w.scope, c.scope);
}

// 같은 ID 엔트리 사본 둘을 합친다: 범위는 한쪽이라도 구판(null)이면 null(관리자 전용 — 넓히지 않음), 아니면 합집합.
// 내용은 동의 · 철회 시각이 더 늦은 쪽, 동률이면 철회 쪽
function mergeSameBrandKit(a, b) {
  const stamp = e => String(e.brandKit.consentedAt || e.brandKit.withdrawnAt || '');
  const ta = stamp(a), tb = stamp(b);
  let brandKit;
  if (ta !== tb) brandKit = ta > tb ? a.brandKit : b.brandKit;
  else brandKit = a.brandKit.consented !== true ? a.brandKit : b.brandKit;
  const scope = a.scope === null || b.scope === null ? null : normalizeScopedMeta(scopedMetaUnion(a.scope, b.scope));
  return { id: a.id, brandKit, scope };
}

// 병합 결과 brandKits: 모든 엔트리를 모으고(같은 ID는 합침) 같은 범위 철회가 덮는 더 이른 동의만 뺀다. 개수 절단 없음(GA5)
function resolveMergedBrandKits(baseDoc, donorDocs) {
  const byId = new Map();
  const order = [];
  for (const doc of [baseDoc, ...(donorDocs || [])]) {
    for (const raw of doc?.brandKits || []) {
      const entry = normalizeBrandKitEntry(raw, 'brand-kit:' + randomUUID());
      if (!entry) continue;
      if (byId.has(entry.id)) byId.set(entry.id, mergeSameBrandKit(byId.get(entry.id), entry));
      else {
        byId.set(entry.id, entry);
        order.push(entry.id);
      }
    }
  }
  return pruneWithdrawnBrandKits(order.map(id => byId.get(id)));
}

// 같은 범위 철회가 덮는 더 이른 동의를 뺀다(병합 · 복원 직후 재판정과 화면 투영 안전망에 공통으로 쓴다)
function pruneWithdrawnBrandKits(entries) {
  const list = entries || [];
  const withdrawals = list.filter(entry => entry.brandKit?.consented !== true && Boolean(entry.brandKit?.withdrawnAt));
  if (!withdrawals.length) return list;
  return list.filter(entry => !withdrawals.some(w => withdrawalAppliesTo(w, entry)));
}

const scopeSignature = scope => {
  if (!plain(scope)) return 'null';
  const n = normalizeScopedMeta(scope);
  return JSON.stringify([n.scopes === undefined ? null : [...n.scopes].sort(), [...n.refs.projects].sort(), [...n.refs.pathCases].sort()]);
};

export {
  DAY_MS, TAG_NEW_LIMIT, HEX_COLOR_RE, CRM_ID_RE, CUSTOMER_KEY_RE, fail, sha256, plain, ownMeta, tagMap,
  kstDay, cleanText, oneLine, safeHttpsUrl, normalizeEmail, extractEmail, hoursSince, daysUntil,
  inquiryRoomOf, inquiryCustomerName, inquiryChannelOf, clipText, buildReminderDrafts, strArray,
  uniqStr, normalizeScopedMeta, scopedMetaUnion, mergeTagSets, emptyBrandKit, brandKitsFromRaw,
  pickActiveBrandKitEntry, withdrawalScopeCovers, resolveMergedBrandKits, pruneWithdrawnBrandKits,
  scopeSignature,
};
