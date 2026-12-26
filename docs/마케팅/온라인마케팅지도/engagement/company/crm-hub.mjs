import { createHash, randomUUID } from 'node:crypto';
import { isWorkspaceOwner } from './workspace-owner.mjs';
import { checkBaseReply, checkQuoteText, editedMailHash, quoteBinding, quoteGrants, quoteClaims, quoteHash } from './inquiry-quote.mjs';
import { openInvitation, confirmInvitation } from './inquiry-acceptance.mjs';
import { quoteOutput } from './inquiry-quote-pdf.mjs';
import { inquirySendIssue, mailOutcome } from './pulse-mail.mjs';
import { isShopSheet, quoteKind, rightsRow } from './inquiry-routing.mjs';
import { hasWorkspaceFeature } from './workspace-access.mjs';
import { CLIENT_STAGES } from './client-projects.mjs';
import { DEPARTMENT_DRAFTS, FAQ_DRAFTS } from './cs-triage.mjs';

// 통합 고객관리(CRM Hub · 2026-12-07):
// - 이메일 · SYNK ID · 프로젝트 기준으로 한 사람 360도 고객 카드(사장님 사다리 / 학생 여정)와 타임라인을 묶는다.
// - 권한 경계를 엄격히 지킨다: 홈페이지 문의는 관리자, PULSE 프로젝트는 clients 권한 범위, PATH 상담은 pathCases.list(user)가 허용한 범위만 읽는다.
// - 모든 저장은 기존 documents 테이블의 새 kind(crmCustomerProfiles, crmEntityLinks, crmIdentityIndex, crmInquiryMeta, crmReminderDismissals, crmProjectPerformanceShares)를 쓰며 SQL 스키마를 바꾸지 않는다.
// - 고객 1차 키는 불변 crm:<uuid>다(운영 최초 스키마). email: · synk: · proj: · inq: 키는 읽기 조회로만 받고, 쓰기는 crm:<uuid>만 받는다.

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

// 첫 화면 답장 칸에 미리 넣는 글(2026-12-25): 사람이 고쳐 저장한 답장(saved), 승인함에 올라온 같은 손님의 초안(approval), 미리 정해 둔 기본 답장(basic) 차례다.
// 화면은 draftSource로 이름을 붙인다. 견적 카드(quote)는 금액과 PDF를 승인함에서 확인해야 나가므로 본문을 옮기지 않고 그쪽에 있다고만 알린다
const FIXED_DRAFTS = new Set([...Object.values(DEPARTMENT_DRAFTS), ...Object.values(FAQ_DRAFTS)]);
function replyDraftOf(row, card) {
  const text = row.replyDraft || '';
  // 이미 승인해 곧 나갈 답장이면 어느 글을 넣든 그것도 알린다(고칠 것이 없으면 여기서 또 쓸 까닭이 없다)
  const sending = card?.sending ? { draftSending: true } : {};
  if (row.draftEdited && text && text !== row.classification?.draft && !FIXED_DRAFTS.has(text)) return { draftReply: text, draftSource: 'saved', ...(card?.sending ? { draftAt: card.at } : {}), ...sending };
  if (!card) return { draftReply: text, draftSource: 'basic' };
  if (card.quote) return { draftReply: text, draftSource: 'quote', draftAt: card.at, ...sending };
  // 초안을 쓸 때 찾아 둔 「보내기 전에 확인할 것」과, 한 통으로 함께 답하는 이 분의 다른 문의도 싣는다. 화면은 보낼 때 이 카드와 문의들을 그대로 돌려준다
  const others = card.rows.filter((r) => r.id !== row.id);
  return { draftReply: card.body, draftSource: 'approval', draftSubject: card.subject, draftAt: card.at, draftCard: { id: card.id, fingerprint: card.fingerprint },
    ...(card.checks.length ? { draftChecks: card.checks } : {}), ...(others.length ? { draftRows: others } : {}), ...sending };
}

// 승인함의 답장 카드를 손님 문의와 잇는다. 카드에는 주소도 문의 번호도 없으므로, PC 도구가 카드를 올릴 때 잰 지문(tools/문의답장/핵심.mjs의 카드지문: 주소, 문의 번호들,
// 보낼 제목과 본문, 몇 번째 카드인지)을 이 서버의 문의로 다시 재어 똑같을 때만 쓴다. 다른 손님의 초안이나 달라진 글은 맞지 않아 기본 답장으로 남는다. 승인함은 읽기만 한다
const CARD_OPEN = ['pending', 'approved', 'executing'], CARD_TRIES = 200;
const CARD_PRINT = /^iq(?:3:([0-9a-f]{40})|4:([0-9a-f]{40}):[0-9a-f]{64})$/;
const CARD_MAIL = /(?:^|\n)보낼 제목\n([^\n]+)\n\n보낼 본문\n([\s\S]+?)\n\((?:본문 끝: 승인하면 여기까지 손님께 나가요|답장 본문 끝\. 최종 승인한 견적 명세와 PDF를 함께 보냅니다\.)\)(?:\n|$)/;
// 「보내기 전에 확인할 것」은 보낼 제목 바로 위에 한 줄에 하나씩, 줄마다 「- 」로 시작한다
const CARD_CHECK = /(?:^|\n)보내기 전에 확인할 것\n([\s\S]+?)\n\n보낼 제목\n/;
const checksOf = detail => (CARD_CHECK.exec(detail)?.[1] || '').split(/\n(?=- )/).map(line => line.replace(/^- /, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
const cardHash = text => createHash('sha256').update(text);
const shopSheet = row => isShopSheet(row.message);
function approvalDrafts(store, rows) {
  const out = new Map(), byEmail = new Map();
  const cards = (store.get('opsApprovals', 'latest')?.items || []).filter(item => item.kind === 'inquiry-reply' && CARD_OPEN.includes(item.status) && CARD_PRINT.test(item.fingerprint));
  if (!cards.length) return out;
  // PC 도구가 답할 문의로 묶는 것과 같은 거름: 기능 점검, 개인정보 요청, 답장하지 않는 사전예약을 뺀다
  for (const row of rows) {
    const email = String(row.email || '').trim().toLowerCase();
    if (email.includes('@') && ['consultation', 'vendor'].includes(row.routing?.kind)) byEmail.set(email, [...(byEmail.get(email) || []), row]);
  }
  // 오래된 카드부터 보아 나중에 다시 쓴 카드가 남는다
  for (const item of cards.sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const [, plain, quoted] = CARD_PRINT.exec(item.fingerprint), mail = CARD_MAIL.exec(item.detail), at = Date.parse(item.createdAt);
    const decided = store.get('opsApprovalDecisions', item.id);
    if (!mail || (decided?.decision === 'reject' && decided.fingerprint === item.fingerprint)) continue;
    const [, subject, body] = mail;
    const sending = item.status !== 'pending' || decided?.decision === 'approve' && decided.fingerprint === item.fingerprint;
    const groups = [...byEmail].flatMap(([email, all]) => {
      // 카드를 올릴 때 있던 문의만 모은다. 견적과 가게 한 장이 함께 온 분께는 PC 도구가 한쪽씩 답하니(핵심.mjs 묶기) 어느 쪽에 쓴 카드인지도 지문으로 가른다
      const seen = all.filter(row => Date.parse(row.importedAt || row.createdAt) <= at), kinds = [quoteKind, shopSheet];
      const sides = kinds.every(kind => seen.some(kind)) ? kinds.flatMap(kind => [seen.filter(row => !kind(row)), seen.filter(kind)]) : [seen];
      const ref = 'inq:' + cardHash(email).digest('hex').slice(0, 24);
      // 그 뒤에 손님이 글을 고쳤거나, 앞서 고친 글이 그 뒤에야 들어왔으면(editedAt) 옛 글에 쓴 초안이라 넣지 않는다
      return sides.filter(side => side.length && !side.some(row => [row.submittedAt || row.createdAt, row.editedAt].some(when => Date.parse(when) > at))).map(side => {
        const ids = side.map(row => row.id).sort();
        return { side, ids, head: cardHash(JSON.stringify({ ref, test: false, ids, subject, body }).slice(0, -1) + ',"n":') };
      });
    });
    // 몇 번째 카드인지는 적혀 있지 않다. 작은 번호부터 모든 손님과 견준다
    let found = null;
    for (let n = 1; n <= CARD_TRIES && !found; n += 1) found = groups.find(({ head }) => head.copy().update(n + '}').digest('hex').slice(0, 40) === (plain || quoted));
    if (!found) continue;
    // 앞 카드를 승인해 두었는데 다시 쓴 카드가 또 올라왔으면, 글은 나중 것을 넣되 곧 나간다는 표시는 남긴다
    const card = { id: item.id, fingerprint: item.fingerprint, subject, body, checks: checksOf(item.detail), rows: found.side.map(({ id, revision }) => ({ id, revision })), at: item.createdAt, quote: Boolean(quoted) };
    for (const id of found.ids) out.set(id, { ...card, sending: sending || Boolean(out.get(id)?.sending) });
  }
  return out;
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
              if (key !== entityKey && !ctx.links.has(key) && other.identKey === prevIdentityKey) putLink(ctx, other, currentId, at);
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

  function canReadBrandKitEntry(user, entry, visibleIds) {
    if (!plain(entry)) return false;
    // 구판 · 무범위 킷: fail-closed(관리자만)
    if (entry.scope === null || entry.scope === undefined) return user.role === 'admin';
    if (!plain(entry.scope)) return false;
    // 휴면 킷(모든 참조가 분리되어 복원 대기): 관리자 포함 화면에서 숨긴다(canReadTag와 같은 규칙)
    if (Array.isArray(entry.scope.scopes) && entry.scope.scopes.length === 0) return false;
    return canReadScoped(user, entry.scope.scopes, entry.scope.refs, visibleIds);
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

  const openInquiriesOf = src => src.inquiries().filter(row => ['new', 'reviewing'].includes(row.status) && !waitlistOnlyInquiry(row));
  // 승인함에 올라온 답장 초안(문의 번호 → 카드). 첫 화면의 답장 칸과 고쳐서 보내기(crm-hub-actions.mjs)가 같은 것을 본다
  const replyCards = (user, rows = openInquiriesOf(sourceReader(user))) => approvalDrafts(store, rows);

  function buildReminders(user, { includeDismissed = false, src = sourceReader(user) } = {}) {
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
    for (const proj of src.projects()) {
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
    for (const row of src.inquiries()) {
      if (!['new', 'reviewing'].includes(row.status) || waitlistOnlyInquiry(row)) continue;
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
    for (const c of src.pathCases()) {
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

  // 접수 자동 분류(cs-triage: 등급 · 부서 · 자주 묻는 질문)가 이 문의를 나눈 때. 문의 줄의 분류(classification)는 읽을 때마다 새로 계산해 시각이 없어 자동 분류 기록(csTriageMeta)의 시각을 쓴다.
  // 분류 결과가 바뀌어 다시 나눴으면 그때(reclassifiedAt), 아니면 처음 나눈 때(triagedAt). 기록이 없으면(솔리오 피드백, 자동 분류 전에 들어온 문의) ''
  function inquiryClassifiedAt(id, onError = null) {
    let meta = null;
    try { meta = store.get('csTriageMeta', id); } catch (error) { meta = null; onError?.(error); }
    for (const at of [meta?.reclassifiedAt, meta?.triagedAt]) {
      const ms = typeof at === 'string' ? Date.parse(at) : NaN;
      if (Number.isFinite(ms)) return new Date(ms).toISOString();
    }
    return '';
  }

  // 사무실 자세히 칸의 고객 요약. 합쳐진 고객 기록(buildCustomerRecords, 고객 관리의 고객 기록과 같은 권한 범위)에서 문의 수, 프로젝트 수,
  // 처음 함께한 날(문의 · 프로젝트 · 상담이 처음 생긴 날, 한국 날짜)부터 지난 날 수, 가장 최근에 만든 프로젝트의 담당, 이 문의를 뺀 최근 문의 · 프로젝트 5개(새것부터)를 문의 id별로 낸다.
  // 고객 기록 계산이 실패하면 운영 기록에 남기고 빈 표를 돌려(고객 요약 null) 긴급 대기는 그대로 연다.
  // 이력은 고객마다 타임라인을 한 번만 훑어 최근 문의 · 프로젝트 여섯 개를 잡아 두고, 문의마다 자기를 빼고 다섯을 쓴다(같은 고객 문의가 쌓여도 타임라인을 다시 훑지 않는다)
  function inquiryCustomerSummaries(user, src, inquiryIds, now) {
    const out = new Map();
    let records;
    try { records = buildCustomerRecords(user, src); } catch (error) { logFailure('SYNK_CRM_URGENT_CUSTOMER_SUMMARY_FAILED', error); return out; }
    const today = kstDay(now);
    for (const record of records) {
      let recent = null, base = null;
      for (const inquiry of record.inquiries) {
        if (!inquiryIds.has(inquiry.id)) continue;
        if (!recent) {
          recent = [];
          for (const entry of record.timeline) {
            if (entry.kind !== 'project' && entry.kind !== 'inquiry') continue;
            recent.push({ id: entry.id, row: { kind: entry.kind, title: String(entry.title || ''), date: kstDay(entry.at) } });
            if (recent.length === 6) break;
          }
          const firstDay = kstDay(record._firstAt);
          const since = firstDay ? daysUntil(today, firstDay) : null;
          base = {
            inquiries: record.inquiries.length,
            projects: record.projects.length,
            sinceDays: since === null ? null : Math.max(0, since),
            ownerName: record._latestProject?.ownerName || '',
          };
        }
        out.set(inquiry.id, {
          ...base,
          history: recent.filter(entry => entry.id !== 'inq:' + inquiry.id).slice(0, 5).map(entry => ({ ...entry.row })),
        });
      }
    }
    return out;
  }

  function urgentQueue(actor) {
    const user = liveUser(actor);
    const now = nowIso(), nowMs = Date.parse(now);
    const items = [];
    const src = sourceReader(user);
    // 문의 전문 · 메일 주소 · 고객 요약은 문의 자세히(websiteInquiries.get: 관리자만)와 고객 기록(requireCrm)을 둘 다 열 수 있는 사람에게만 싣는다.
    // 지금은 문의 줄이 관리자에게만 오르므로(safeInquiries) 문의 줄이 있으면 늘 참이다. 문의 줄을 다른 역할로 넓혀도 이 세 칸이 함께 넓어지지 않게 따로 본다
    const inquiryDetail = user.role === 'admin' && canAccessCrm(user);
    // 분류 기록을 못 읽으면 시각은 비우고 운영 기록에는 요청마다 한 번만 남긴다
    let triageLogged = false;
    const triageError = error => { if (triageLogged) return; triageLogged = true; logFailure('SYNK_CRM_URGENT_TRIAGE_META_FAILED', error); };
    const openInquiries = openInquiriesOf(src);
    // 고객 기록은 문의 줄이 있을 때만 한 번 계산해 문의 줄들이 나눠 쓴다
    const customers = inquiryDetail && openInquiries.length
      ? inquiryCustomerSummaries(user, src, new Set(openInquiries.map(row => row.id)), now)
      : null;
    // 승인함(관리자만 연다)에 올라온 답장 초안. 읽지 못하면 운영 기록에 남기고 기본 답장으로 연다
    let cards = new Map();
    if (inquiryDetail && openInquiries.length) {
      try { cards = replyCards(user, openInquiries); } catch (error) { logFailure('SYNK_CRM_URGENT_APPROVAL_DRAFT_FAILED', error); }
    }

    // 1) 홈페이지 신규·검토중 문의 / 솔리오 앱 피드백 (관리자)
    for (const row of openInquiries) {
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
        ...replyDraftOf(row, cards.get(row.id)),
        channel: inquiryChannelOf(row),
        inquiryType: row.classification?.label || row.type || '',
        classifiedAt: inquiryClassifiedAt(row.id, triageError),
        ...(inquiryDetail ? {
          email: oneLine(row.email || '', 320),
          message: clipText(row.message, 4000),
          customer: customers?.get(row.id) || null,
        } : {}),
      });
    }

    // 2) PATH 급함 · 위험확인 · 새 상담 (PATH 권한자)
    const queuedPathIds = new Set();
    for (const c of src.pathCases()) {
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
    for (const r of buildReminders(user, { src })) {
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
        draftSource: 'basic',
        recommendedLang: r.recommendedLang || 'ko',
        drafts: r.drafts,
      });
    }

    items.sort((a, b) => a.priority - b.priority || b.waitingHours - a.waitingHours || a.id.localeCompare(b.id));
    return { items, total: items.length, generatedAt: now };
  }

  // 같은 받는 분께 가는 문의 메일 보내기는 한 줄로 세운다. 앞 보내기가 발송 기록과 상태를 남긴 뒤에 다음 보내기가 문의 번호와 발송 기록을 다시 본다.
  // 문의 답장 자동화가 승인한 답장을 보내는 순간 담당자가 같은 분의 다른 문의로 직접 답장해 두 통이 나가지 않게 한다(2026-12-14 문의 답장 GD2)
  // 줄마다 중계에 닿았을 수 있는 보내기 수를 센다. 줄에서 기다리는 사이 앞 보내기가 중계에 닿았으면, 발송 기록 확인 값(expectSent)을 주지 않은
  // 보내기(담당자가 화면에서 직접 보내기)도 보내지 않고 409로 돌려보낸다. 자동 답장과 직접 보내기 가운데 어느 쪽이 먼저 줄에 서도 한 통만 나간다(12-14 문의 답장 11회차 GPT)
  const inquiryReplyLines = new Map();
  async function inOneLine(key, work) {
    const line = inquiryReplyLines.get(key) || { tail: Promise.resolve(), relayed: 0 };
    const before = line.tail;
    const relayedSeen = line.relayed;
    let release;
    const mine = new Promise((resolve) => { release = resolve; });
    const tail = before.then(() => mine);
    line.tail = tail;
    inquiryReplyLines.set(key, line);
    try {
      await before;
      return await work({
        relayedWhileWaiting: () => line.relayed !== relayedSeen,
        markRelayed: () => { line.relayed += 1; },
      });
    } finally {
      release();
      if (line.tail === tail) inquiryReplyLines.delete(key);
    }
  }
  // 그 문의의 마지막 발송 시각(ms). 기록이 없으면(값이 없거나 null이거나 빈 글) null이고, 기록은 있는데 읽을 수 없는 시각이면 undefined다.
  // 읽을 수 없는 기록을 「발송 없음」으로 보면 이미 나간 메일 위에 또 보낼 수 있어 견주기 전에 멈춘다(12회차 GPT)
  const replySentMs = (id) => {
    const at = readInquiryMeta(id)?.replySentAt;
    if (at === undefined || at === null || at === '') return null;
    const ms = typeof at === 'number' ? at : typeof at === 'string' && at.trim() ? Date.parse(at) : NaN;
    return Number.isFinite(ms) && Math.abs(ms) <= 8.64e15 ? ms : undefined;
  };
  // expectSent: { 문의 id: 그 문의의 마지막 발송 시각(ms) 또는 null }. 보내는 쪽이 마지막으로 읽은 그 분의 발송 기록이다. 하나라도 지금과 다르면
  // 그사이 그 분께 다른 메일이 나간 것이니 보내기 전에 409로 거절한다(값이 없으면 보지 않는다. 사람이 화면에서 보내는 길은 그대로다)
  // 꼴을 모두 본 뒤에 기록과 견준다. 잘못된 항목이 하나라도 있으면 앞 항목의 기록이 지금과 달라도 400이다. 시각은 Date가 나타낼 수 있는 범위만 받는다(11회차 GPT)
  const plausibleSentMs = (v) => v === null || (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 8.64e15);
  const okInquiryId = (id) => /^[A-Za-z0-9_.:-]{1,200}$/.test(id);
  // 두 확인 값(expectSent, expectRevisions)의 꼴은 받는 분의 줄에 서기 전에 모두 본다. 꼴이 틀린 요청은 줄을 차지하지 않고,
  // 줄 안의 견주기(409)가 다른 확인 값의 꼴 오류(400)를 가리지 않는다(12회차 GPT · 카본)
  function checkExpectShapes(input) {
    if (input.expectSent !== undefined) {
      const entries = plain(input.expectSent) ? Object.entries(input.expectSent) : null;
      if (!entries || entries.length > 100 || entries.some(([id, expected]) => !okInquiryId(id) || !plausibleSentMs(expected))) {
        throw fail('발송 기록 확인 값을 확인해 주세요.', 400, 'SYNK_INQUIRY_BAD_EXPECT_SENT');
      }
    }
    if (input.expectRevisions !== undefined) {
      const entries = plain(input.expectRevisions) ? Object.entries(input.expectRevisions) : null;
      if (!entries || entries.length > 100 || entries.some(([id, rev]) => !okInquiryId(id) || !Number.isSafeInteger(rev) || rev < 0)) {
        throw fail('함께 답하는 문의 확인 값을 확인해 주세요.', 400, 'SYNK_INQUIRY_BAD_EXPECT_REVISIONS');
      }
    }
    // card와 together: 사람이 창을 열 때 본 승인함 초안과, 그 초안이 함께 답하는 다른 문의들(번호와 그때의 revision). 보낸 뒤 이 목록만 답변 완료로 바꾼다
    const short = (v) => typeof v === 'string' && v.length > 0 && v.length <= 300;
    if ((input.card !== undefined && !(plain(input.card) && short(input.card.id) && short(input.card.fingerprint))) ||
        (input.together !== undefined && (!Array.isArray(input.together) || input.together.length > 100 ||
          input.together.some((r) => !plain(r) || typeof r.id !== 'string' || !okInquiryId(r.id) || !Number.isSafeInteger(r.revision) || r.revision < 0)))) {
      throw fail('함께 답하는 문의를 확인하지 못했어요. 창을 닫고 다시 열어 주세요.', 400, 'SYNK_INQUIRY_BAD_TOGETHER');
    }
  }
  // 사람이 화면에서 적은 제목과 글은 메일 중계가 받는 꼴로 맞춘다(pulse-mail-relay/relay.gs relayCheck_). 맞지 않는 글은 몇 번을 눌러도 나가지 않는다
  function relaySubject(raw) {
    const text = oneLine(cleanText(raw, 200, '메일 제목', true), 200);
    const subject = /^(?:\[SYNK\] |\[SYNK PULSE\]|〔SYNK PULSE〕)/.test(text) ? text : '[SYNK] ' + text.replace(/^\[SYNK\]/, '');
    if (subject.length > 150) throw fail('메일 제목은 150자 안으로 줄여 주세요.');
    return subject;
  }
  function relayBody(raw) {
    const body = cleanText(typeof raw === 'string' ? raw.replace(/\r\n?|[\v\f\u0085\u2028\u2029]/g, '\n').replace(/\t/g, ' ') : raw, Infinity, '답변 내용', true);
    if (body.length > 4000) throw fail('답장 글은 4,000자 안으로 줄여 주세요.');
    return body;
  }
  // 꼴은 checkExpectShapes가 줄에 서기 전에 봤다
  function checkExpectSent(expectSent) {
    if (expectSent === undefined) return;
    const entries = Object.entries(expectSent);
    if (entries.some(([id]) => replySentMs(id) === undefined)) {
      throw fail('이 분의 발송 기록을 읽지 못해 보내지 않았어요. 문의 접수에서 직접 확인해 주세요.', 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
    }
    if (entries.some(([id, expected]) => replySentMs(id) !== expected)) {
      throw fail('그사이 이 분께 다른 답장 메일이 나갔어요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_INQUIRY_SENT_MEANWHILE');
    }
  }
  // expectRevisions: { 문의 id: 보내는 쪽이 마지막으로 읽은 그 문의의 번호 }. 함께 답하는 그 분의 다른 문의가 그사이 고쳐졌거나(글, 상태) 없어졌거나
  // 다른 주소로 바뀌었으면 보내지 않고 409로 돌려보낸다. 보내는 쪽이 고친 글을 읽고 다시 쓰게 한다(값이 없으면 보지 않는다, 11회차 GPT)
  function checkExpectRevisions(user, expectRevisions, lineKey) {
    if (expectRevisions === undefined) return;
    for (const [id, rev] of Object.entries(expectRevisions)) {
      let other = null;
      try {
        const got = websiteInquiries.get(user, id);
        other = got?.item || got;
      } catch (error) {
        if (error?.status !== 404) throw error;
      }
      if (!other || other.revision !== rev || normalizeEmail(other.email || '') !== lineKey) {
        throw fail('함께 답하는 문의가 그사이 바뀌었어요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_INQUIRY_ROWS_CHANGED');
      }
    }
  }
  // 확인 값(expectSent)을 준 보내기는 그 분 주소의 모든 문의가 확인 값에 있어야 한다. 보내는 쪽이 마지막으로 읽은 뒤 들어왔거나 이 주소로 바뀐 문의가
  // 있으면, 그 문의에 사람이 먼저 답했을 수 있으니(발송 기록이 있으면 그사이 발송, 없으면 새 문의) 보내지 않고 409로 돌려보내 다시 읽게 한다.
  // 확인 값에 든 문의의 기록만 견주면 그 틈의 발송을 놓친다(13회차 GPT). 확인 값이 없는 보내기(화면의 직접 보내기)는 그대로다
  function checkNoUnseenRows(user, expectSent, lineKey) {
    if (expectSent === undefined) return;
    let items = null;
    try { items = websiteInquiries.workspace(user)?.items; } catch { items = null; }
    if (!Array.isArray(items)) throw fail('이 분의 문의 목록을 읽지 못해 보내지 않았어요. 문의 접수에서 직접 확인해 주세요.', 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
    const seen = new Set(Object.keys(expectSent));
    const unseen = items.filter((r) => r && normalizeEmail(r.email) === lineKey && !seen.has(String(r.id)));
    if (!unseen.length) return;
    const sent = unseen.map((r) => replySentMs(String(r.id)));
    if (sent.some((ms) => ms === undefined)) throw fail('이 분의 발송 기록을 읽지 못해 보내지 않았어요. 문의 접수에서 직접 확인해 주세요.', 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
    if (sent.some((ms) => ms !== null)) throw fail('그사이 이 분께 다른 답장 메일이 나갔어요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_INQUIRY_SENT_MEANWHILE');
    throw fail('그사이 이 분의 문의가 새로 들어왔어요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_INQUIRY_ROWS_CHANGED');
  }

  const changedQuote = () => fail('승인한 견적과 문의가 달라 발송을 중단했어요.', 409, 'SYNK_QUOTE_CHANGED');
  const claimId = id => quoteHash(['v1',id]);
  function readGrant(approval) {
    const grant = store.get(quoteGrants,approval.decisionId);
    if (!grant?.dispatchedAt || grant.startedAt || grant.decisionId!==approval.decisionId ||
        grant.fingerprint!==approval.fingerprint || !isWorkspaceOwner(store,{id:grant.decidedBy})) throw changedQuote();
    return grant;
  }
  async function prepareQuote(inquiryId,input,subject,body) {
    const a=input.quoteApproval;
    const fields=['quoteApproval','expectRevisions','expectSent','revision','confirmSend','subject','body'];
    if (!plain(a)||Object.keys(a).length!==3||!fields.every(k=>Object.hasOwn(input,k))||Object.keys(input).length!==fields.length||
        typeof a.decisionId!=='string'||!/^[a-f0-9-]{36}$/.test(a.decisionId)||typeof a.fingerprint!=='string'||
        !Array.isArray(a.rowIds)||!a.rowIds.includes(inquiryId)||a.rowIds.length>100||new Set(a.rowIds).size!==a.rowIds.length||
        a.rowIds.some(id=>typeof id!=='string'||!okInquiryId(id)||!Object.hasOwn(input.expectRevisions,id)||!Object.hasOwn(input.expectSent,id)))throw changedQuote();
    checkBaseReply(subject,body);
    const grant=readGrant(a);
    const out=await quoteOutput(a.fingerprint,grant.quote,grant.amounts);
    if(out.quoteProof!==grant.proof)throw changedQuote();
    // 승인함에서 답장 글을 고쳤으면 그 글이 나간다. 지문과 승인 증명은 PC가 보낸 처음 글(base)로 맞춘다
    const finalBody=(grant.reply??body)+'\n\n'+out.appendix;
    checkQuoteText(subject,finalBody);
    return {out,body:finalBody,base:body,reply:grant.reply};
  }

  // 마지막 비동기 작업(PDF 생성)을 마친 뒤 주소별 잠금 안에서 원문과 권한을 다시 읽고 발송을 기록한다.
  function startQuote(user,input,subject,address,prepared) {
    const a=input.quoteApproval;
    return store.transaction(()=>{
      const grant=readGrant(a);
      if (grant.proof!==prepared.out.quoteProof||grant.mailHash!==editedMailHash(quoteHash([subject,prepared.base]),prepared.reply))throw changedQuote();
      const rows=a.rowIds.map(id=>{
        const detail=websiteInquiries.get(user,id),r=detail?.item||detail;
        if (!r||r.id!==id||!['new','reviewing'].includes(r.status)||r.source==='solio-app'||r.classification?.isTest||
            r.classification?.category==='test'||r.salesPurpose?.suspected||['privacy','other'].includes(r.salesPurpose?.decision)||
            store.get(quoteClaims,claimId(id)))throw changedQuote();
        return r;
      });
      if(grant.quote.binding!==quoteBinding(address,subject,prepared.base,rows,Object.keys(input.expectSent)))throw changedQuote();
      const kinds=[];
      for(const r of rows){
        const kind=quoteKind(r);
        if(![true,'위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.'].includes(r.consent))throw changedQuote();
        if(kind)kinds.push(kind);
      }
      if(JSON.stringify(kinds)!==JSON.stringify(grant.quote.lines.map(l=>l.kind)))throw changedQuote();
      const startedAt=nowIso(),decisionId=grant.decisionId;
      const invite=openInvitation(store,{...grant,startedAt},rows,prepared.body);
      if(!invite)throw changedQuote();
      checkQuoteText(subject,invite.wire);
      for(const row of rows)store.put(quoteClaims,claimId(row.id),{decisionId,startedAt});
      store.put(quoteGrants,decisionId,{...grant,startedAt});
      return {...invite,key:'inquiry-quote:'+quoteHash([address,rows.map(r=>[r.id,r.revision]).sort()])};
    });
  }

  // 사람이 초안과 다른 답장을 따로 적어 둔 문의
  const ownDraft = (row, draft) => Boolean(row.draftEdited && row.replyDraft?.trim() && row.replyDraft !== row.classification?.draft && row.replyDraft !== draft);
  // 「이대로 보내기」(input.asIs)는 문의를 다시 열어 보지 않고 누른다. 초안을 올린 뒤 그 분 쪽에서 달라진 것이 있으면 그 까닭을 돌려준다(없으면 null, 2026-12-26).
  // PC 도구가 보내기 직전에 하던 확인(tools/문의답장/실행.mjs 결정회차)과 같은 잣대다: 지난 글까지 하나라도 권리 요청으로 보이거나, 문의가 더 들어왔거나, 다른 답장이 나갔거나,
  // 메일 기록 없이(전화나 다른 메일로) 답하고 다른 문의를 정리했거나, 보낼 문의에 사람이 따로 적어 둔 답장이 있다
  const NEWS = {
    unread: ['이 분의 지난 문의를 읽지 못했어요.', '문의 접수에서 직접 확인해 주세요.'],
    rights: ['이 분이 개인정보를 지워 달라거나 메일을 그만 보내라고 하신 글이 있어요.', '문의 접수에서 직접 확인해 주세요.'],
    newer: ['이 초안을 쓴 뒤 이 분이 문의를 더 남기셨어요.', '문의 접수에서 새 글을 읽고 고쳐서 보내시거나, 새 글까지 담은 초안을 기다려 주세요.'],
    replied: ['이 초안을 쓴 뒤 이 분께 다른 답장이 나갔어요.', '문의 접수에서 나간 답장을 먼저 확인해 주세요.'],
    handled: ['이 초안을 쓴 뒤 답변을 마치신 이 분의 다른 문의가 있어요.', '따로 답하셨는지 문의 접수에서 먼저 확인해 주세요.'],
    drafted: ['이 문의에 따로 적어 두신 답장이 있어요.', '문의 접수에서 그 글을 먼저 확인해 주세요.'],
  };
  function newsSince(user, { rows, at, body }, inquiry) {
    const lineKey = normalizeEmail(inquiry.email || '');
    let items = null;
    try { items = websiteInquiries.workspace(user)?.items; } catch { items = null; }
    if (!Array.isArray(items)) return NEWS.unread;
    const theirs = items.filter((r) => r && normalizeEmail(r.email || '') === lineKey), inCard = new Set(rows.map((r) => r.id)), since = Date.parse(at);
    const before = (time) => Date.parse(time) <= since;
    if (theirs.some(rightsRow)) return NEWS.rights;
    // 앞서 고쳤지만 뒤늦게 들어온 글(editedAt)도 초안을 쓸 때는 보지 못한 글이다
    if (theirs.some((r) => !inCard.has(r.id) && ['consultation', 'vendor'].includes(r.routing?.kind) && [r.importedAt || r.createdAt, r.submittedAt || r.createdAt, r.editedAt || at].some((when) => !before(when)))) return NEWS.newer;
    const sent = theirs.map((r) => replySentMs(r.id));
    if (sent.includes(undefined)) return NEWS.unread;
    if (sent.some((ms) => ms !== null && !(ms <= since))) return NEWS.replied;
    if (theirs.some((r) => !inCard.has(r.id) && ['replied', 'closed'].includes(r.status) && !before(r.updatedAt))) return NEWS.handled;
    return ownDraft(inquiry, body) ? NEWS.drafted : null;
  }
  // 승인함의 답장 초안을 고쳐서 보낼 창에 넣을 것(2026-12-25). 카드에는 주소도 문의 번호도 없어 지문으로 이은 문의를 함께 돌려준다.
  // 한 통으로 여러 건에 답하는 초안이면 PC 도구처럼 초안과 같은 말로 온 문의 가운데 따로 적어 둔 답장이 없는 가장 나중 것으로 보낸다.
  // 말이 다른 문의(캐스팅북이 넣어 준 영어 기본 문장)로 보내면 중계에 닿기 전에 멈춘다. 창은 이 카드와 나머지 문의들을 들고 있다가 보낼 때 돌려준다.
  // 앞서 누른 답장이 나갔는지 아직 모르면 그때의 문의로 다시 연다. 발송 번호에 문의 번호가 들어 있어, 그사이 다른 문의로 바뀌면 같은 글이 한 통 더 나간다
  function replyCard(actor, { id = '', fingerprint = '' } = {}) {
    const user = liveUser(actor);
    if (user.role !== 'admin') throw fail('답장 초안은 회사 관리자만 열 수 있어요.', 403, 'FORBIDDEN');
    const card = [...replyCards(user).values()].find((c) => c.id === id && c.fingerprint === fingerprint && !c.quote);
    if (!card) throw fail('이 초안을 쓴 뒤 문의가 바뀌었거나 이미 답한 문의예요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_REPLY_CARD_CHANGED');
    if (card.sending) throw fail('이미 보내기로 하신 답장이에요. 결정을 되돌린 뒤 고쳐 주세요.', 409, 'SYNK_REPLY_CARD_SENDING');
    const rows = card.rows.map(({ id: rowId }) => { const got = websiteInquiries.get(user, rowId); return got?.item || got; });
    rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
    const fits = rows.filter((row) => !inquirySendIssue(store, { key: `inquiry-reply:${row.id}:`, to: row.email, body: card.body }));
    const pressed = rows.find((row) => readInquiryMeta(row.id)?.replyUnsure?.key.startsWith(`inquiry-reply:${row.id}:`));
    const inquiry = pressed || fits.find((row) => !ownDraft(row, card.body)) || fits[0] || rows[0];
    const news = newsSince(user, card, inquiry);
    return { inquiry, subject: card.subject, body: card.body, checks: news ? [news[0] + ' 문의 접수에서 먼저 읽어 주세요.', ...card.checks] : card.checks, card: { id: card.id, fingerprint: card.fingerprint },
      together: rows.filter((row) => row !== inquiry).map(({ id: rowId, revision }) => ({ id: rowId, revision })) };
  }
  // 사람이 직접 답하는 문의에 승인함 초안이 올라와 있으면 그 카드. 찾지 못해도 답장은 보낸다
  function openCardOf(user, inquiryId) {
    try {
      const card = replyCards(user).get(inquiryId);
      return card && !card.quote ? card : null;
    } catch (error) { logFailure('SYNK_CRM_REPLY_CARD_FAILED', error); return null; }
  }

  // 중계로 보낸 답장의 발송 기록. 나갔는지 몰라 남겨 둔 표시(replyUnsure)는 이때 지운다
  function putReceipt(id, at, subject, key) {
    const { replyUnsure, ...meta } = readInquiryMeta(id) || {};
    store.put(CRM_KINDS.inquiryMeta, id, { ...meta, id, replySentAt: at, replyDelivery: 'relay', replySubject: subject.slice(0, 120), replyKey: key, updatedAt: at });
  }
  // 손님이 적은 물음의 지문. 글은 남기지 않고, 나갔는지 모르는 사이 물음이 바뀌었는지만 가른다
  const askedOf = (row) => sha256([row.type, row.message].join('\0')).slice(0, 12);
  // 그때 답 초안 칸에 있던 글의 지문. 나갔는지 모르는 사이 누가 새 답장을 적어 두었는지 가른다. 같은 글을 거듭 눌러도 처음 누른 때의 것을 둔다
  const draftOf = (row) => sha256(String(row.replyDraft || '')).slice(0, 12);
  function putUnsure(id, key, subject, now) {
    const { replyUnsure: before, ...meta } = readInquiryMeta(id) || {}, first = before?.key === key ? before : { at: nowIso(), ...now };
    store.put(CRM_KINDS.inquiryMeta, id, { ...meta, id, replyUnsure: { key, at: first.at, subject: subject.slice(0, 120), asked: first.asked, ...(first.draft ? { draft: first.draft } : {}) } });
  }
  // 그 메일로 남긴 표시를 지운다. 아직 모르는 채로 다시 남길 때는 이번에도 함께 답한 문의(but)의 것만 둔다
  function dropUnsure(key, but = []) {
    for (const { replyUnsure, ...meta } of store.all(CRM_KINDS.inquiryMeta)) if (replyUnsure?.key === key && !but.includes(meta.id)) store.put(CRM_KINDS.inquiryMeta, meta.id, meta);
  }
  // 중계의 답을 잃어 나갔는지 모르는 답장은 그 문의에 replyUnsure(열쇠, 때, 제목)로 남는다. 같은 글은 열쇠가 같아 다시 눌러도 한 통이지만, 다른 글이면 두 통이 될 수 있다
  // (고친 글이 나갔는지 모르는 채 승인함의 처음 초안을 승인하는 때). 그래서 이 분께 다른 글을 보내기 전에 중계에 묻는다. 나갔으면 그 문의를 답한 것으로 적고 멈추고,
  // 나가지 않았으면 표시를 지우고 보낸다. 아직 모르면 사람에게는 까닭을 알리고, PC가 보내는 답장은 중계가 꺼졌을 때처럼 나중에 다시 하게 한다(true)
  async function settleUnsure(user, lineKey, key, { byHand, asIs }, context) {
    const marks = new Map();
    for (const { id, replyUnsure: unsure } of store.all(CRM_KINDS.inquiryMeta)) {
      if (!unsure || unsure.key === key) continue;
      let row = null;
      try { const got = websiteInquiries.get(user, id); row = got?.item || got; } catch { continue; /* 지운 문의 */ }
      if (normalizeEmail(row?.email || '') === lineKey) marks.set(unsure.key, [...(marks.get(unsure.key) || []), { id, row, unsure }]);
    }
    // 한 통으로 여러 건에 답했으면 그 문의마다 같은 열쇠가 남아 있다
    for (const rows of marks.values()) {
      const { unsure } = rows[0], state = await pulseMail.sentState?.(unsure.key);
      if (state === 'sent') {
        for (const { id, row, unsure: { asked } } of rows) {
          putReceipt(id, unsure.at, unsure.subject, unsure.key);
          // 그사이 손님이 물음을 고쳤으면 나간 메일은 그 물음에 답한 것이 아니다. 발송 기록만 남기고 답할 문의로 둔다
          if (!['new', 'reviewing'].includes(row.status) || asked !== askedOf(row)) continue;
          try { websiteInquiries.update(user, id, { revision: row.revision, status: 'replied' }, context); } catch { /* 그사이 고쳐진 문의의 상태는 덮지 않는다 */ }
        }
        throw fail('앞서 누르신 답장이 이미 나갔어요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_INQUIRY_SENT_MEANWHILE');
      }
      // 보내다 끊긴 메일은 중계도 이레 동안 모른다고만 답한다. 담당자가 보낸 편지함을 보고 나면 다시 보낼 수 있게 한다.
      // 창을 열지 않고 누르는 「이대로 보내기」는 그러지 않는다. 중계가 발송 기록을 지울 만큼 지난 「나가지 않았다」도 믿지 않는다
      const passed = Date.parse(nowIso()) - Date.parse(unsure.at);
      if (asIs && (state === 'sending' || passed > RELAY_KEEPS)) throw fail(MAIL_CUT, 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
      const checked = byHand && state === 'sending' && passed > 10 * 60000;
      if (state !== 'none' && !checked) {
        if (!byHand) return true;
        throw fail('앞서 누르신 답장이 나갔는지 아직 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.', 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
      }
      dropUnsure(unsure.key);
    }
    return false;
  }

  async function sendInquiryReply(actor, inquiryId, input = {}, context = {}) {
    const user = liveUser(actor, { write: true });
    if (user.role !== 'admin') throw fail('홈페이지 문의 메일 발송은 회사 관리자만 할 수 있어요.', 403, 'FORBIDDEN');
    if (!websiteInquiries) throw fail('문의 접수 서비스가 연결되어 있지 않아요.', 503);
    if (!plain(input) || input.confirmSend !== true) throw fail('실제 메일을 보내기 전에 발송 확인을 체크해 주세요.');
    if (/[\r\n]/.test(String(input.subject || ''))) throw fail('메일 제목에는 줄바꿈을 넣을 수 없어요.');
    const quote=context.quoteReply===true;
    // PC 도구의 보내기는 발송 기록 확인 값을 늘 함께 준다. 값이 없으면 사람이 화면에서 직접 보내는 답장이다
    const byHand = !quote && input.expectSent === undefined;
    const subject = byHand ? relaySubject(input.subject) : oneLine(cleanText(input.subject, 200, '메일 제목', true), 200);
    const body = byHand ? relayBody(input.body) : cleanText(input.body, 6000, '답변 내용', true);
    checkExpectShapes(input);
    if(quote!==Object.hasOwn(input,'quoteApproval')||(!quote&&['quotePdf','quoteAmounts','quoteProof'].some(k=>Object.hasOwn(input,k))))throw changedQuote();
    const first = websiteInquiries.get(user, inquiryId);
    const firstRow = first?.item || first;
    if (!firstRow) throw fail('해당 문의를 찾지 못했어요.', 404);
    const lineKey = normalizeEmail(firstRow.email || '') || 'inquiry:' + inquiryId;
    // 번호를 주지 않는 보내기(화면의 직접 보내기)도 첫 읽기의 번호를 쥐고 줄 안에서 견준다. 줄을 기다린 사이 고쳐진 문의로 보내지 않게 한다(13회차 GPT)
    const seenRevision = input.revision !== undefined ? input.revision : firstRow.revision;
    // 값이 없으면 본문만 보내는 일반 경로와 견적 전용 경로를 교차하지 않는다.
    const prepared=quote?await prepareQuote(inquiryId,input,subject,body):null;
    return inOneLine(lineKey, (line) => sendInquiryReplyInLine(user, inquiryId, input, context,
      { subject, body:prepared?.body??body, lineKey, line, seenRevision, prepared, byHand }));
  }

  // 중계가 발송 기록을 지울 만큼(7일, relay.gs KEEP_MS. 하루 앞서 본다) 지나면 「나가지 않았다」를 믿을 수 없다
  const RELAY_KEEPS = 6 * 86400000;
  const MAIL_CUT = '메일을 보내던 중 끊겨 나갔는지 알 수 없어요. 회사 메일의 보낸 편지함을 확인해 주세요. 나가지 않았으면 10분 뒤에 글을 조금 고쳐 다시 보내 주세요.';
  // 받는 분의 줄에 선 뒤의 보내기. 줄을 기다린 사이 앞 보내기가 이 문의나 그 분의 다른 문의를 바꿨을 수 있어 문의를 다시 읽고 번호와 발송 기록을 본다
  async function sendInquiryReplyInLine(user, inquiryId, input, context, { subject, body, lineKey, line, seenRevision, prepared, byHand }) {
    if(prepared){
      context.authorize?.();
      if(liveUser(user,{write:true}).role!=='admin')throw changedQuote();
    }
    const replyKey = 'inquiry-reply:' + inquiryId + ':' + sha256(subject + '\0' + body).slice(0, 12);
    const asIs = byHand && input.asIs === true;
    // 중계에 묻는 동안 바뀐 것은 아래에서 다시 읽어 본다
    if (pulseMail?.active?.() && await settleUnsure(user, lineKey, prepared ? '' : replyKey, { byHand, asIs }, context)) return { ok: false, relayOff: true };
    // 나갔는지 모르게 된 답장을 다시 누른 것이면 그것부터 중계에 묻는다. 이미 나갔으면 다시 보내 달라고 하지 않고, 그사이 온 새 글과 상관없이 아래에서 나간 것으로 적는다.
    // 아직 모르면 「보내지 않았어요」라고 하지 않는다
    const lost = byHand ? readInquiryMeta(inquiryId)?.replyUnsure : null, repeat = lost?.key === replyKey;
    const pressed = repeat && pulseMail?.active?.() ? await pulseMail.sentState?.(replyKey) : 'none';
    const detail = websiteInquiries.get(user, inquiryId);
    const row = detail?.item || detail;
    if (!row) throw fail('해당 문의를 찾지 못했어요.', 404);
    const recipientEmail = normalizeEmail(row.email || '');
    // 줄을 기다린 사이 주소가 바뀌거나 지워진 문의와 번호가 바뀐 문의는 「보낼 주소 없음」(400)보다 먼저 「바뀜」(409)으로 돌려보내 보내는 쪽이 새로 읽게 한다(11회차 GPT)
    const sameAddress = (recipientEmail || 'inquiry:' + inquiryId) === lineKey;
    // 담당자가 답이 끊겨 그대로 한 번 더 누른 것이면 앞의 답장이 이미 나갔고, 문의 번호는 그 발송이 바꾼 것이다. 바뀐 문의라고 하면 새로 열어 또 쓰게 된다
    const before = byHand && sameAddress && seenRevision !== row.revision ? readInquiryMeta(inquiryId) : null;
    if (before?.replyKey === replyKey) {
      return { ok: true, relayOff: false, sentAt: before.replySentAt, item: row, message: '앞서 누르신 답장이 이미 나갔어요. 한 통 더 보내지 않았어요.' };
    }
    if (!sameAddress || seenRevision !== row.revision) {
      throw fail('그사이 다른 창에서 문의 내용이 바뀌었어요. 새로 불러온 뒤 다시 보내 주세요.', 409, 'CONFLICT');
    }
    if (row.source === 'solio-app' || !recipientEmail) {
      throw fail('이 문의에는 회신할 이메일 주소가 없어 메일로 보낼 수 없어요.', 400, 'NO_EMAIL');
    }
    // 창을 연 뒤 함께 답하는 다른 문의에 답장 메일이 나갔으면(자동 답장) 한 통을 더 보내지 않는다. 상태만 손으로 바꾼 문의는 그대로 두고 보낸다
    const sentMeanwhile = ({ id, revision }) => {
      try {
        const got = websiteInquiries.get(user, id), other = got?.item || got;
        return other?.status === 'replied' && other.revision !== revision && replySentMs(id) !== null;
      } catch { return false; /* 지운 문의 */ }
    };
    const waited = line.relayedWhileWaiting();
    if (waited || (byHand && (input.together || []).some(sentMeanwhile))) {
      throw fail(waited ? '그사이 이 분께 다른 답장 메일을 보냈거나 보내는 중이었어요. 새로 불러온 뒤 다시 확인해 주세요.'
        : '이 분의 다른 문의에 그사이 답장이 나갔어요. 나간 답장을 먼저 확인해 주세요. 그래도 보내시려면 「함께 답변 완료로 바꿀게요」를 끄고 다시 눌러 주세요.', 409, 'SYNK_INQUIRY_SENT_MEANWHILE');
    }
    checkExpectSent(input.expectSent);
    checkExpectRevisions(user, input.expectRevisions, lineKey);
    checkNoUnseenRows(user, input.expectSent, lineKey);
    // 중계가 꺼져 물을 수 없거나 발송 기록이 지워질 만큼 지났으면 다시 보내지도 PC에 넘기지도 않는다
    if (repeat && pressed !== 'sent' && (!pulseMail?.active?.() || Date.parse(nowIso()) - Date.parse(lost.at) > RELAY_KEEPS)) throw fail(MAIL_CUT, 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
    if(prepared&&(!pulseMail?.active?.()||typeof pulseMail.sendDirect!=='function'))return {ok:false,relayOff:true};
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
    // 이미 나간 답장과 똑같은 글은 중계가 두 번 보내지 않는다. 「한 통 더」를 고르고 누르셨으니 보냈다고 하지 않고 까닭을 알린다
    if (byHand && readInquiryMeta(inquiryId)?.replyKey === replyKey) {
      throw fail('이 문의에 이미 나간 답장과 똑같은 글이라 한 통 더 보내지 않았어요. 다시 보내시려면 글을 조금 고쳐 주세요.', 409, 'SYNK_INQUIRY_SAME_REPLY');
    }
    // 사람이 직접 보내는 답장이면 이 문의에 지금 이어진 초안을 먼저 찾아 둔다. 보내고 나면 문의 상태가 바뀌어 카드와 이어지지 않는다. PC가 보낸 카드는 PC가 스스로 끝낸다
    const linked = byHand ? openCardOf(user, inquiryId) : null;
    // 창을 열 때 본 문의들만 함께 답한 것으로 친다. 그 뒤에 온 문의는 이 글이 답하지 않았으니 새 문의로 남아 다음 초안을 받는다
    const shown = byHand ? input.card : undefined, sameCard = Boolean(shown && linked?.id === shown.id && linked.fingerprint === shown.fingerprint);
    if (asIs && pressed !== 'sent') {
      const news = sameCard ? newsSince(user, linked, row) : null;
      if (pressed !== 'none' && (news || !sameCard)) throw fail(pressed === 'sending' ? MAIL_CUT : '앞서 누르신 답장이 나갔는지 아직 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.', 409, 'SYNK_INQUIRY_SENT_UNREADABLE');
      if (news) throw fail('보내지 않았어요. ' + news.join(' '), 409, 'SYNK_REPLY_CARD_NEWS');
      if (!sameCard) throw fail('이 초안을 쓴 뒤 문의가 바뀌었거나 이미 답한 문의예요. 새로 불러온 뒤 다시 확인해 주세요.', 409, 'SYNK_REPLY_CARD_CHANGED');
    }
    const others = byHand ? (input.together || []).filter((r) => r.id !== inquiryId) : [];
    // 그사이 바뀐 문의와, 사람이 초안과 다른 답장을 따로 적어 둔 문의는 함께 답한 것으로 치지 않는다
    const joins = ({ id, revision }, draft) => {
      if (id === inquiryId) return false;
      try {
        const other = websiteInquiries.get(user, id), r = other?.item || other;
        return Boolean(r) && revision === r.revision && normalizeEmail(r.email) === recipientEmail && !ownDraft(r, draft);
      } catch { return false; /* 발송 이후 변경된 문의는 PC가 재조회해 대조한다. */ }
    };
    // PC가 보내는 답장은 함께 답한 문의를 PC가 옮긴다. 나갔는지 모르게 되면 그 문의들에도 표시가 있어야 하니 그 초안의 카드에서 찾는다
    const pcCard = byHand || prepared ? null : openCardOf(user, inquiryId), pcRows = pcCard?.body.trim() === body.trim() ? pcCard.rows : [];
    const joined = byHand ? others.filter((r) => joins(r, sameCard ? linked.body : undefined)).map((r) => r.id) : pcRows.filter((r) => joins(r, body)).map((r) => r.id);
    // 이 메일이 답하는 물음과 그때의 답 초안은 보내기 앞에 적어 둔다. 보내는 사이 손님이 고친 물음을 답한 것으로 치지 않고, 누가 새로 적은 답장을 덮지 않는다
    const asked = new Map((prepared ? input.quoteApproval.rowIds : [inquiryId, ...joined]).map((id) => { const got = websiteInquiries.get(user, id), r = got?.item || got; return [id, { asked: askedOf(r), draft: draftOf(r) }]; }));
    const mark = byHand ? readInquiryMeta(inquiryId)?.replyUnsure : null, again = mark?.key === replyKey ? mark : null;
    const invitation=prepared?startQuote(user,input,subject,recipientEmail,prepared):null;
    const key = invitation?.key ?? replyKey;
    let verdict;
    try {
      verdict = pressed === 'sent' ? { kind: 'sent', code: 'duplicate' } : await pulseMail.sendDirect({ key, to: recipientEmail, subject, body:invitation?.wire??body, ...(prepared?{quotePdf:prepared.out.pdf}:{}) });
      if(prepared&&['deferred','failed','off'].includes(verdict?.kind)){
        // 중계가 전송 시작 전 거절을 확인한 경우에만 점유를 푼다. 연결 유실과 전송 중단은 해제하지 않는다.
        store.transaction(()=>{
          const a=input.quoteApproval;
          for(const id of a.rowIds){
            if(store.get(quoteClaims,claimId(id))?.decisionId===a.decisionId)store.remove(quoteClaims,claimId(id));
          }
          const {startedAt,...grant}=store.get(quoteGrants,a.decisionId);
          store.put(quoteGrants,a.decisionId,grant);
        });
        return {ok:false,relayOff:true};
      }
      if(prepared&&(verdict?.kind!=='sent'||verdict.code==='duplicate')){
        // PC는 나갔는지 모르는 견적을 다시 보내지 않는다. 담당자가 이 문의에 직접 답할 때 중계에 먼저 물어 두 통이 되지 않게 표시를 남긴다
        for(const id of input.quoteApproval.rowIds)putUnsure(id,key,subject,asked.get(id));
        throw fail('발송 여부를 확인하기 전에는 다시 보내지 않습니다.',502,'SYNK_QUOTE_UNCONFIRMED');
      }
    } finally {
      // 중계가 꺼져 있던 경우만 빼고 중계에 닿았을 수 있는 보내기는 모두 센다. 이 줄에서 기다리던 다음 보내기가 이것을 보고 보내지 않는다
      if (verdict?.kind !== 'off') line.markRelayed();
    }
    if (verdict?.kind === 'off') {
      return {
        ok: false,
        relayOff: true,
        mailtoUrl,
        message: '메일 중계가 꺼져 있어 직접 보내지 못했어요. 초안을 복사하거나 기본 메일 앱으로 보내 주세요.',
      };
    }
    // 답을 잃었으면 이미 나갔는지 중계에 한 번 묻는다. 그래도 모르면 표시를 남기고 같은 글로만 다시 보내게 한다
    const unsure = !['sent', 'duplicate'].includes(verdict?.kind) && mailOutcome(verdict) === 'maybe';
    if (unsure && await pulseMail.sentState?.(key) !== 'sent') {
      // 함께 답한 문의에도 같은 표시를 남긴다. 나간 것으로 밝혀지면 함께 답변 완료가 되어, 이미 답한 문의에 또 답하지 않는다
      const ids = [inquiryId, ...joined];
      dropUnsure(key, ids);
      for (const id of ids) putUnsure(id, key, subject, asked.get(id));
      throw fail(verdict?.kind === 'unknown' ? MAIL_CUT
        : '메일이 나갔는지 확인하지 못했어요. 글을 고치지 말고 그대로 한 번 더 눌러 주세요. 이미 나간 메일은 다시 나가지 않아요.', 502, 'MAIL_SEND_UNCONFIRMED');
    }
    if (!unsure && !['sent', 'duplicate'].includes(verdict?.kind)) {
      // 답장 글의 말이 문의하신 분의 말과 다르면 중계에 닿기 전에 멈춘다(pulse-mail.mjs inquirySendIssue). 다시 눌러도 같으니 고칠 것을 말해 준다
      throw fail(verdict?.code === 'language-mismatch' ? '문의하신 분이 쓴 말과 답장 글의 말이 달라 보내지 않았어요. 같은 말로 고쳐 주세요.'
        : '메일 중계 전송에 실패했어요. 잠시 후 다시 시도하거나 직접 메일 앱으로 보내 주세요.', 502, 'MAIL_SEND_FAILED');
    }
    const sentAt = nowIso();
    const receipt = id => putReceipt(id, sentAt, subject, key);
    if(prepared){
      // 한 통이 덮는 개별 문의에 모두 같은 발송 증거를 남긴다. 상태 수정과 달리 PC가 끊겨도 이 기록은 남는다.
      store.transaction(()=>{
        confirmInvitation(store,invitation.link,sentAt);
        invitation.link.rowIds.forEach(receipt);
      });
    }else receipt(inquiryId);
    audit(user, 'website-inquiry-reply-sent', inquiryId);
    let updated = null;
    // 앞서 누른 것이 나갔는지 모르는 사이 손님이 물음을 고쳤으면 그때 나간 메일은 새 물음에 답한 것이 아니고, 다른 담당자가 새 답장을 적어 두었으면 그 글을 덮을 수 없다. 나간 사실만 남긴다
    let statusSyncPending = Boolean(again && (again.asked !== askedOf(row) && (unsure || verdict.code === 'duplicate') || again.draft && again.draft !== draftOf(row) && ownDraft(row, body)));
    if (!statusSyncPending) try {
      updated = websiteInquiries.update(user, inquiryId, {
        revision: row.revision,
        status: 'replied',
        replyDraft: body,
      }, context);
    } catch {
      // 동시 수정 충돌(409)이나 갱신 오류 시 다른 담당자의 변경을 덮어쓰지 않고 발송 완료 사실만 안전하게 알린다
      statusSyncPending = true;
    }
    // 한 통으로 함께 답한 다른 문의도 답변 완료로 옮긴다
    const moveTogether = (rows, draft) => rows.flatMap(({ id, revision }) => {
      if (!joins({ id, revision }, draft)) return [];
      try {
        const moved = websiteInquiries.update(user, id, { revision, status: 'replied', replyDraft: body }, context);
        return moved?.item?.status === 'replied' ? [{ id, revision: moved.item.revision }] : [];
      } catch { return []; }
    });
    const quoteMoved = prepared ? moveTogether(input.quoteApproval.rowIds.map((id) => ({ id, revision: input.expectRevisions[id] })), prepared.base) : [];
    const moved = moveTogether(others, sameCard ? linked.body : undefined);
    for (const { id } of moved) receipt(id);
    dropUnsure(key);
    // 직접 답한 초안은 승인함에서 닫는다. 창을 연 뒤 다시 올라온 초안은 그 안의 문의에 모두 답했을 때만 닫고, 답하지 않은 문의가 남았으면 PC가 다음 회차에 남은 문의로 새로 쓴다.
    // 닫지 못해도 메일은 이미 나갔고, 남은 카드를 승인해도 PC가 보내기 전에 답변 완료인 문의를 보고 멈춘다
    const answered = new Set([inquiryId, ...moved.map((r) => r.id)]);
    for (const card of [shown, !sameCard && linked?.rows.every((r) => answered.has(r.id)) ? linked : null].filter(Boolean)) {
      try { opsApprovals?.closeByHand?.(user, card); } catch (error) { logFailure('SYNK_CRM_REPLY_CARD_CLOSE_FAILED', error); }
    }
    const left = shown && linked && !sameCard ? linked.rows.filter((r) => r.id !== inquiryId && !others.some((o) => o.id === r.id)).length : 0;
    const togetherNote = (!others.length ? '' : moved.length === others.length ? ` 함께 답한 다른 문의 ${others.length}건도 답변 완료로 바꿨어요.`
      : ` 함께 답한 다른 문의 ${others.length}건 가운데 ${others.length - moved.length}건은 그사이 바뀌었거나 따로 적어 둔 답장이 있어 그대로 두었어요.`) +
      (left ? ` 이 분의 다른 문의 ${left}건은 답하지 않은 채 남아 있어요.` : '');
    return {
      ok: true,
      relayOff: false,
      ...(prepared?{quoteMoved,quoteReplyBody:body,...(prepared.reply?{quoteReplyText:prepared.reply}:{})}:{}),
      sentAt,
      ...(statusSyncPending ? { statusSyncPending: true } : {}),
      item: updated?.item || row,
      message: statusSyncPending
        ? '답변 메일은 나갔지만 그사이 문의가 바뀌어 상태와 적어 두신 글은 그대로 두었어요. 새로고침한 뒤 확인해 주세요.'
        : '고객에게 답변 메일을 보냈고 상태를 답변 완료로 바꿨어요.' + togetherNote,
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
    const readPostMetrics = item => {
      const cps = Array.isArray(item?.checkpoints)
        ? [...item.checkpoints].sort((a, b) => (Number(b?.hours || 0) - Number(a?.hours || 0)))
        : [];
      const pick = field => {
        for (const cp of cps) {
          const val = cp?.metrics?.[field];
          if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return val;
        }
        // 체크포인트에도 최상위에도 관측값이 없으면 0이 아니라 null(미관측) — 미관측 지표가 이전 공유 값을 0으로 덮지 않게
        const raw = item?.[field];
        if (raw === null || raw === undefined || raw === '') return null;
        const top = Number(raw);
        return Number.isFinite(top) && top >= 0 ? top : null;
      };
      return { views: pick('views'), likes: pick('likes'), comments: pick('comments'), shares: pick('shares') };
    };
    const linkedIds = new Set([row.id, row.receiptId, row.publicationPackageId].filter(Boolean));
    let views = 0, likes = 0, comments = 0, shares = 0, matchedPosts = 0;
    let hasObservedViews = false, hasObservedReactions = false;
    if (postPerformance && typeof postPerformance.observations === 'function') {
      try {
        const obs = postPerformance.observations(user)?.entries || [];
        for (const item of obs) {
          const linkedById = Boolean(item?.projectId && item.projectId === row.id);
          const linkedByReceipt = Boolean(row.receiptId && item?.receiptId && item.receiptId === row.receiptId);
          const linkedByPkg = Boolean(item?.publicationPackageId && linkedIds.has(item.publicationPackageId));
          if (linkedById || linkedByReceipt || linkedByPkg) {
            matchedPosts++;
            const m = readPostMetrics(item);
            if (m.views !== null) hasObservedViews = true;
            if (m.likes !== null || m.comments !== null || m.shares !== null) hasObservedReactions = true;
            views += m.views ?? 0;
            likes += m.likes ?? 0;
            comments += m.comments ?? 0;
            shares += m.shares ?? 0;
          }
        }
      } catch { /* 관측이 없어도 수동 입력으로 공유 가능 */ }
    }
    const observedReactions = likes + comments + shares;
    return {
      project: { id: row.id, title: row.title, customerName: row.customerName, stage: row.stage, deliveredAt: row.deliveredAt || row.updatedAt || null },
      observed: { matchedPosts, views, reactions: observedReactions, likes, comments, shares },
      lastShared: prevShare,
      suggested: {
        title: oneLine(`${row.title} 성과 요약`, 80),
        headline: oneLine(`${row.customerName || '고객'}님 영상 납품 후 성과를 한 장으로 정리했어요`, 160),
        periodDays: prevShare?.periodDays ?? 14,
        views: hasObservedViews ? views : (prevShare?.views ?? 0),
        reactions: hasObservedReactions ? observedReactions : (prevShare?.reactions ?? 0),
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
    // 메신저에 남은 구 UUID(병합 툼스톤) 링크는 지금의 정규 키로 풀어 넘긴다(권한 · 병합 경합 확인은 addCustomerNote 트랜잭션 안에서)
    const clipKey = CRM_ID_RE.test(customerKey.toLowerCase()) ? resolveCustomerId(customerKey.toLowerCase()) : customerKey;
    const saved = addCustomerNote(user, clipKey, { text: clipLine, fromMessenger: true, href });
    const canonicalKey = saved.profile.key;
    return {
      ok: true,
      targetType: 'customer',
      targetId: canonicalKey,
      href: '/?tab=crm&section=customers&customer=' + encodeURIComponent(canonicalKey),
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
