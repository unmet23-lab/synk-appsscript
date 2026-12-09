/* 영문 60초 진단: 고른 네 가지로 1순위, 2순위 경로와 영문 실물 준비서 1장, 이어받기 전송 묶음을 결정적으로 만든다.
   추천 판정(recommendLadder)은 한국어 experiences/boss-diagnosis/core.mjs와 같은 규칙이다(core.test.mjs가 256조합을 대조).
   네트워크와 화면에 기대지 않는 순수 함수만 둔다(오프라인에서도 같은 결과). */
import {
  STORE_KEY, QUESTIONS, PATHS, LADDER, HANDOFF_FIELDS, REASONS, SECOND_REASONS, DELIVERABLE_TITLES, ROLE_WORDS,
  ACADEMY_DAYS, ACADEMY_METRICS, ACADEMY_PROMPT_TASKS, SHIFT_TARGETS, SHIFT_VOICE, SHIFT_SETUP, SHIFT_MASCOT_BRIEF,
  PRODUCTS, BUDGET_NOTES, MARKETING_MATERIALS, MARKETING_FUNNEL, MARKETING_14_DAYS, FIT_CAT, FIT_PLACE, FIT_BUDGET, FIT_BUDGET_BY_ROLE,
  SOURCE_SERVICE, CONSENT_VERSION, HANDOFF_DAYS, HANDOFF_TARGETS,
} from './data.mjs?v=2';

export const KEYS = QUESTIONS.map((q) => q.key);
const listOf = (key) => QUESTIONS.find((q) => q.key === key)?.list || [];
export const labelOf = (key, id) => listOf(key).find((o) => o.id === id)?.label || '';

/** 모르는 값은 버리고 네 칸만 남긴다 */
export function cleanPick(raw) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const key of KEYS) out[key] = listOf(key).some((o) => o.id === p[key]) ? p[key] : null;
  return out;
}

export const isComplete = (pick) => KEYS.every((k) => Boolean(pick && pick[k]));

/** 첫 빈 칸의 순번(0~3), 다 골랐으면 4 */
export const firstOpenStep = (pick) => { const i = KEYS.findIndex((k) => !pick?.[k]); return i < 0 ? KEYS.length : i; };

/* ── 추천 ── */

const CHOSEN = { learn: ['academy', 'chosenLearn'], diy: ['shift', 'chosenDiy'], delegate: ['marketing', 'chosenDelegate'] };

/** 「추천받기」일 때의 1순위: 병목 × 예산 × 업종 */
function autoPrimary({ role, bottleneck, budget }) {
  if (bottleneck === 'skill') return ['academy', 'skill'];
  if (bottleneck === 'workflow') return role === 'org' && budget === 'high' ? ['academy', 'orgWorkflow'] : ['shift', 'workflow'];
  if (bottleneck === 'ad') {
    if (budget === 'zero') return ['shift', 'adLow'];
    return budget === 'undecided' ? ['marketing', 'adUndecided'] : ['marketing', 'adPaid'];
  }
  // growth
  if (budget === 'high') return ['marketing', 'growthHigh'];
  if (role === 'org') return ['academy', 'growthOrg'];
  return budget === 'undecided' ? ['shift', 'growthUndecided'] : ['shift', 'growthLow'];
}

/** 병목이 가리키는 경로(2순위 고를 때 쓴다) */
function pathOfBottleneck({ bottleneck, budget }) {
  if (bottleneck === 'skill') return 'academy';
  if (bottleneck === 'workflow') return 'shift';
  if (bottleneck === 'ad') return budget === 'zero' ? 'shift' : 'marketing';
  return budget === 'high' ? 'marketing' : 'shift';
}

/** 1순위가 정해진 뒤의 2순위: 병목이 다른 경로를 가리키면 그쪽, 같으면 사다리 이웃 */
function secondOf(primary, pick) {
  const byNeed = pathOfBottleneck(pick);
  if (byNeed !== primary) return byNeed;
  if (primary === 'academy') return 'shift';
  if (primary === 'shift') return pick.budget === 'zero' ? 'academy' : 'marketing';
  return 'shift';
}

/** 결정적 1순위, 2순위 추천과 까닭. 다 고르지 않았으면 null */
export function recommendLadder(raw) {
  const pick = cleanPick(raw);
  if (!isComplete(pick)) return null;
  const [primary, reasonKey] = CHOSEN[pick.mode] || autoPrimary(pick);
  const secondary = secondOf(primary, pick);
  const p = PATHS[primary];
  return {
    pick,
    primary,
    secondary,
    reasonKey,
    reason: REASONS[reasonKey],
    secondReason: SECOND_REASONS[secondary],
    badge: p.badge,
    title: p.title,
    desc: p.desc,
    cta: p.cta,
    sub: p.sub,
    secondLabel: PATHS[secondary].short,
    nextStep: p.nextStep,
    ladder: LADDER.map((s) => ({ ...s, rank: s.id === primary ? 1 : s.id === secondary ? 2 : 3 })),
  };
}

/* ── 실물 준비서 ── */

/** /studio/fit/이 그대로 받는 고른 값(그쪽 칸 이름). 네 칸(업종, 병목, 예산)으로 늘 cat, place, budget 셋을 채운다 */
export function fitPickOf(pick) {
  const p = pick || {};
  return {
    cat: FIT_CAT[p.role] || null,
    place: FIT_PLACE[p.bottleneck] || null,
    budget: FIT_BUDGET_BY_ROLE[p.budget]?.[p.role] || FIT_BUDGET[p.budget] || 'unknown',
  };
}

const FIT_BIG_BUDGETS = ['b59', 'b149', 'b250'];

/**
 * /studio/fit/ 추천 결정표(studio-fit core.mjs의 decide)를 같은 규칙으로 옮긴 것. 화면이 따로 떠도 같은 값이 나오도록
 * 테스트가 studio-fit의 recommend()와 256개 조합 전부를 대조한다.
 */
export function fitDecide({ cat, place, budget } = {}) {
  const prod = cat === 'product';
  let main; let alt;
  if (budget !== 'unknown') {
    if (budget === 'b99') { if (prod) { main = 'photo'; alt = 's15'; } else { main = 's15'; alt = 'd30'; } }
    else if (budget === 'b29') { main = 's15'; alt = prod ? 'photo' : 'd30'; }
    else if (budget === 'b59') { main = 'd30'; alt = 's15'; }
    else if (budget === 'b149') { main = 'p60'; alt = 'd30'; }
    else { main = 'corp'; alt = 'p60'; }
    if (place === 'photo' && FIT_BIG_BUDGETS.includes(budget) && prod) alt = 'photo';
  } else if (place === 'photo') {
    if (prod) { main = 'photo'; alt = 's15'; } else { main = 's15'; alt = 'd30'; }
  } else if (place === 'short') { main = 's15'; alt = prod ? 'photo' : 'd30'; }
  else if (place === 'wide') { if (cat === 'brand') { main = 'corp'; alt = 'p60'; } else { main = 'd30'; alt = 's15'; } }
  else if (cat === 'brand') { main = 'corp'; alt = 'p60'; }
  else { main = 'p60'; alt = 'd30'; }
  return { main, alt };
}

/** 광고 상품과 대안: 이어받은 뒤 /studio/fit/이 보여 줄 1순위, 대안과 똑같다(fitPickOf → fitDecide) */
export function marketingPlan(pick) {
  const { main, alt } = fitDecide(fitPickOf(pick));
  return { main: { code: main, ...PRODUCTS[main] }, alt: { code: alt, ...PRODUCTS[alt] }, note: BUDGET_NOTES[pick?.budget] || BUDGET_NOTES.undecided };
}

function academySections(pick) {
  const t = ACADEMY_PROMPT_TASKS[pick.bottleneck];
  const prompt = [
    `You are the hands-on operator of a ${ROLE_WORDS[pick.role]}. Using the materials below, create ${t.task}.`,
    'Materials: (paste the source text here)',
    `Output shape: ${t.shape}`,
    'Review criteria: Do not write anything untrue or exaggerated. Mark anything not in the materials as "[Needs check]".',
    'Last line: briefly list 3 places a person should revise.',
  ];
  return [
    { heading: 'Day 1 to Day 7 Action Checklist', items: ACADEMY_DAYS[pick.bottleneck].map((x, i) => `Day ${i + 1}: ${x}`), checklist: true },
    { heading: 'Metrics to Track', items: ACADEMY_METRICS },
    { heading: 'First Automation Prompt, Ready to Paste', items: prompt, block: true },
  ];
}

function shiftSections(pick) {
  return [
    { heading: `First 3 Automation Targets for Your ${ROLE_WORDS[pick.role].replace(/\b\w/g, (c) => c.toUpperCase())}`, items: SHIFT_TARGETS[pick.role] },
    { heading: 'SOLIO Install and Connection Check', items: SHIFT_SETUP, checklist: true },
    { heading: 'SYNK Motif Voice Routine', items: SHIFT_VOICE },
    { heading: 'Store Mascot Short-Form Brief', items: SHIFT_MASCOT_BRIEF },
  ];
}

function marketingSections(pick) {
  const plan = marketingPlan(pick);
  return [
    { heading: 'Recommended Package and Estimated List Price', items: [`Recommended: ${plan.main.name}, ${plan.main.price}`, `Alternative: ${plan.alt.name}, ${plan.alt.price}`, plan.note], plain: true },
    { heading: '3 Essential Materials', items: MARKETING_MATERIALS[pick.role], checklist: true },
    { heading: 'Conversion Funnel Checklist', items: MARKETING_FUNNEL, checklist: true },
    { heading: 'First 14 Days Conversion Checklist', items: MARKETING_14_DAYS, checklist: true },
  ];
}

const SECTION_BUILDERS = { academy: academySections, shift: shiftSections, marketing: marketingSections };

/** 실물 준비서 1장: 구조화 객체와 복사용 글. result는 recommendLadder 결과(또는 고른 값) */
export function buildDeliverable(result) {
  const r = result?.primary ? result : recommendLadder(result);
  if (!r) return null;
  const { pick } = r;
  const sections = SECTION_BUILDERS[r.primary](pick);
  const facts = [
    ['Business type', labelOf('role', pick.role)],
    ['Main bottleneck', labelOf('bottleneck', pick.bottleneck)],
    ['Working style', labelOf('mode', pick.mode)],
    ['Budget range', labelOf('budget', pick.budget)],
    ['Recommended path', `${PATHS[r.primary].short}, then ${PATHS[r.secondary].short}`],
  ];
  const title = DELIVERABLE_TITLES[r.primary];
  const lines = [title, '', ...facts.map(([k, v]) => `${k}: ${v}`)];
  for (const s of sections) {
    lines.push('', s.heading);
    s.items.forEach((x, i) => lines.push(s.block || s.plain ? x : s.checklist ? `[ ] ${x}` : `${i + 1}. ${x}`));
  }
  lines.push('', `Next step: ${PATHS[r.primary].nextLabel} (synk.im${PATHS[r.primary].cta.href})`);
  return { kind: r.primary, title, facts, sections, text: lines.join('\n') };
}

/* ── 이어받기 전송 묶음 ── */

/** 키 순서와 상관없이 같은 내용이면 같은 글(서버 canonicalJson과 같은 규칙) */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  return JSON.stringify(value === undefined ? null : value);
}

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
  const out = [];
  for (let i = 0; i < str.length; i += 1) {
    let c = str.codePointAt(i);
    if (c > 0xffff) i += 1;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** 동기식 순수 JS SHA-256(crypto.subtle이 없는 브라우저, 앱 안 브라우저에서도 같은 값) */
export function sha256Hex(input) {
  const msg = typeof input === 'string' ? utf8Bytes(input) : Uint8Array.from(input);
  const bitLen = msg.length * 8;
  const total = ((msg.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[msg.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(total - 8, Math.floor(bitLen / 0x100000000));
  view.setUint32(total - 4, bitLen >>> 0);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < total; off += 64) {
    for (let t = 0; t < 16; t += 1) W[t] = view.getUint32(off + t * 4);
    for (let t = 16; t < 64; t += 1) {
      const s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
      const s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let t = 0; t < 64; t += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K256[t] + W[t]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return [...H].map((x) => x.toString(16).padStart(8, '0')).join('');
}

/**
 * 다음 화면 주소. 코드와 고른 값은 HTTP 요청 주소(?)에 절대 싣지 않는다(첫 요청, Referer로 새지 않게).
 * 코드가 있으면 세 경로 모두 코드를 실제로 꺼내 쓰는 화면(/en/studio/fit/, /ai/, /shift/solio/)에 주소 조각(#handoff=)으로만 넘긴다.
 * 코드가 없으면 아카데미와 SHIFT는 영문 안내 화면을 열고, 마케팅은 영문 견적 화면 /en/studio/fit/을 연다.
 */
export function nextUrlOf(result, handoffCode = '') {
  const primary = PATHS[result?.primary] ? result.primary : 'shift';
  if (handoffCode) return `${HANDOFF_TARGETS[primary]}#handoff=${encodeURIComponent(handoffCode)}`;
  if (primary === 'marketing') return HANDOFF_TARGETS.marketing;
  return PATHS[primary].cta.href;
}

/** 상담 메일에 싣는 준비서 요약의 최대 글자 수(코드 포인트 기준)와 mailto 주소 최대 길이(Windows/Outlook 안전선) */
export const MAIL_SUMMARY_MAX = 1200;
export const MAILTO_URL_MAX = 1900;
const MAIL_CUT_TAIL = '(Shortened here: please copy the full brief from the screen and paste it in)';

/** 긴 글을 max 글자 안으로 줄 단위에서 자른다(서로게이트 쌍을 가르지 않는다) */
export function clipText(text, max = MAIL_SUMMARY_MAX) {
  const chars = Array.from(String(text || ''));
  if (chars.length <= max) return chars.join('');
  const tailLen = Array.from(MAIL_CUT_TAIL).length;
  if (max <= tailLen) return Array.from(MAIL_CUT_TAIL).slice(0, Math.max(0, max)).join('');
  const room = max - tailLen - 1;
  let head = chars.slice(0, room).join('');
  const nl = head.lastIndexOf('\n');
  if (nl > room / 2) head = head.slice(0, nl);
  return `${head.replace(/\s+$/, '')}\n${MAIL_CUT_TAIL}`;
}

/**
 * 준비서로 상담 메일 쓰기(mailto). 이름, 연락처 같은 개인정보는 싣지 않고, 업종, 핵심 병목, 예산, 추천 경로와
 * 준비서 요약, 활성 서버 이어받기 코드(SYNK- 코드만)를 담아 본문 글자 수(MAIL_SUMMARY_MAX)와
 * 인코딩된 전체 mailto 주소 길이(MAILTO_URL_MAX, 1,900자 이하)를 모두 안전 범위 안으로 맞춘다.
 */
export function deliverableMailHref(result, deliverable, handoffCode = '') {
  const r = result?.primary ? result : recommendLadder(result);
  if (!r) return 'mailto:hello@synk.im';
  const d = deliverable && deliverable.kind === r.primary ? deliverable : buildDeliverable(r);
  const { pick } = r;
  const lines = [
    `Business type: ${labelOf('role', pick.role)}`,
    `Main bottleneck: ${labelOf('bottleneck', pick.bottleneck)}`,
    `Budget range: ${labelOf('budget', pick.budget)}`,
    `Recommended path: ${PATHS[r.primary].short}, then ${PATHS[r.secondary].short}`,
  ];
  const code = typeof handoffCode === 'string' && CODE_RE.test(handoffCode) ? handoffCode : '';
  if (code) lines.push(`Handoff code: ${code}`);
  const summary = [d.title];
  for (const sec of d.sections) {
    summary.push('', sec.heading);
    sec.items.forEach((x, i) => summary.push(sec.block || sec.plain ? x : sec.checklist ? `[ ] ${x}` : `${i + 1}. ${x}`));
  }
  const subject = `60s Diagnosis consultation: ${PATHS[r.primary].short}`;
  const prefix = `mailto:hello@synk.im?subject=${encodeURIComponent(subject)}&body=`;
  const head = [...lines, '', 'Brief summary'].join('\n');
  const fullSummary = summary.join('\n');
  const build = (limit) => {
    const clipped = limit >= Array.from(fullSummary).length ? fullSummary : clipText(fullSummary, limit);
    const body = `${head}\n${clipped}`.replace(/\n/g, '\r\n');
    return `${prefix}${encodeURIComponent(body)}`;
  };
  let hi = Math.min(Array.from(fullSummary).length, Math.max(0, MAIL_SUMMARY_MAX - Array.from(head).length - 1));
  if (build(hi).length <= MAILTO_URL_MAX) return build(hi);
  // 한글은 UTF-8 퍼센트 인코딩 시 최대 9바이트이므로 이진 탐색으로 1,900자 안의 최대 요약 길이를 찾는다
  let lo = Array.from(MAIL_CUT_TAIL).length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (build(mid).length <= MAILTO_URL_MAX) lo = mid;
    else hi = mid - 1;
  }
  const url = build(lo);
  if (url.length <= MAILTO_URL_MAX) return url;
  // 극단 조합에서도 1,900자를 넘지 않도록 머리글과 안내 한 줄만 남긴다
  const fallback = `${head}\n${d.title}\n${MAIL_CUT_TAIL}`.replace(/\n/g, '\r\n');
  return `${prefix}${encodeURIComponent(fallback)}`;
}

/** 전송 묶음: 보낼 칸(allowedFields)만 담고, 서버와 같은 규칙으로 snapshotHash를 계산한다 */
export function buildHandoffPayload(result) {
  const r = result?.primary ? result : recommendLadder(result);
  if (!r) return null;
  const p = PATHS[r.primary];
  const payload = {
    role: r.pick.role,
    bottleneck: r.pick.bottleneck,
    mode: r.pick.mode,
    budget: r.pick.budget,
    path: r.primary,
    nextStep: p.nextStep,
  };
  const allowedFields = HANDOFF_FIELDS.map((f) => f.key);
  const preview = HANDOFF_FIELDS.map((f) => ({
    key: f.key,
    label: f.label,
    value: f.key === 'path' ? p.short : f.key === 'nextStep' ? p.nextLabel : labelOf(f.key, payload[f.key]),
  }));
  return {
    allowedFields,
    payload,
    preview,
    snapshotHash: sha256Hex(canonicalJson(payload)),
    sourceService: SOURCE_SERVICE,
    targetService: p.target,
    purpose: p.purpose,
    consentVersion: CONSENT_VERSION,
    fitPick: r.primary === 'marketing' ? fitPickOf(r.pick) : null,
  };
}

/** 같은 고른 값 + 같은 시도 번호면 같은 요청 번호(다시 눌러도 코드가 두 번 생기지 않는다) */
export const idempotencyKeyOf = (snapshotHash, nonce) => `bd_${String(snapshotHash).slice(0, 32)}_${String(nonce).replace(/[^a-zA-Z0-9]/g, '').slice(0, 16) || '0'}`;

export const expiresAtOf = (fromIso) => new Date(Date.parse(fromIso) + HANDOFF_DAYS * 86400000).toISOString();

/* ── 저장 ── */

const isStorage = (s) => s && typeof s.getItem === 'function' && typeof s.setItem === 'function';

function probe(getter, key) {
  try {
    const s = typeof getter === 'function' ? getter() : getter;
    if (!isStorage(s)) return null;
    const k = `${key}.probe`;
    s.setItem(k, '1');
    s.removeItem(k);
    return s;
  } catch { return null; }
}

/**
 * 새 시도 번호(요청 번호 꼬리). 발급 중단, 만료 코드 폐기, 철회, 코드 사용 때마다 바꿔
 * 이미 끝난 요청 번호(idempotencyKey)를 다시 쓰지 않게 한다.
 */
export function newNonce() {
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') {
    const b = c.getRandomValues(new Uint8Array(8));
    return [...b].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 16);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
}

/** 동의 체크는 늘 꺼진 채로 시작한다(저장하지도 되살리지도 않는다) */
export function freshState() {
  return { pick: cleanPick(null), step: 0, screen: 'pick', consent: false, nonce: '', handoff: null, orphans: [] };
}

/**
 * 철회가 끝난 뒤의 상태: 답변, 코드, 동의, 화면을 모두 처음으로 돌리고, 아직 거두지 못한 철회 대기 목록만 남긴다.
 * 새 시도 번호를 써서 철회한 코드의 요청 번호를 다시 쓰지 않는다.
 */
export function withdrawnState(state) {
  return { ...freshState(), nonce: newNonce(), orphans: Array.isArray(state?.orphans) ? state.orphans : [] };
}

const CODE_RE = /^SYNK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const HEX64_RE = /^[a-f0-9]{64}$/i;
const LOCAL_RE = /^LOCAL-[A-F0-9]{1,12}$/;
const IDEM_RE = /^[a-zA-Z0-9_-]{8,128}$/;
const nowMs = (clock) => {
  const v = typeof clock === 'function' ? clock() : clock;
  const t = typeof v === 'number' ? v : Date.parse(v || '');
  return Number.isFinite(t) ? t : Date.now();
};
/** 만료 시각이 지났거나 읽을 수 없으면 true */
const expired = (iso, now) => { const t = Date.parse(iso || ''); return !Number.isFinite(t) || t <= now; };

function cleanHandoff(h, now) {
  if (!h || typeof h !== 'object') return null;
  if (h.mode === 'server' && CODE_RE.test(h.handoffCode || '')) {
    if (expired(h.expiresAt, now)) return null;
    return {
      mode: 'server', handoffCode: h.handoffCode, withdrawToken: HEX64_RE.test(h.withdrawToken || '') ? h.withdrawToken : '',
      expiresAt: String(h.expiresAt), consentId: String(h.consentId || ''), snapshotHash: String(h.snapshotHash || ''),
      savedAt: String(h.savedAt || ''), cleared: h.cleared === true, used: h.used === true,
    };
  }
  if (h.mode === 'local-fallback' && LOCAL_RE.test(h.localToken || '')) {
    const expiresAt = String(h.expiresAt || (Number.isFinite(Date.parse(h.savedAt || '')) ? expiresAtOf(h.savedAt) : ''));
    if (expired(expiresAt, now)) return null;
    return {
      mode: 'local-fallback', localToken: h.localToken, savedAt: String(h.savedAt || ''), expiresAt, snapshotHash: String(h.snapshotHash || ''),
      recoveryKey: IDEM_RE.test(h.recoveryKey || '') ? h.recoveryKey : '', cleared: h.cleared === true, used: h.used === true,
    };
  }
  return null;
}

/** 철회 대기 목록의 최대 길이(만료되지 않은 항목은 이 안에서 버리지 않는다) */
export const ORPHAN_LIMIT = 50;

/** 철회 대기 항목 하나를 믿을 수 있는 모양으로. 코드 + 철회 토큰, 또는 코드를 아직 모르는 멱등 복구 값 */
function cleanOrphan(o, now) {
  if (!o || typeof o !== 'object' || expired(o.expiresAt, now)) return null;
  if (CODE_RE.test(o.handoffCode || '') && HEX64_RE.test(o.withdrawToken || '')) {
    return { handoffCode: o.handoffCode, withdrawToken: o.withdrawToken, expiresAt: String(o.expiresAt) };
  }
  const pr = o.pendingRecovery;
  if (pr && typeof pr === 'object' && IDEM_RE.test(pr.idempotencyKey || '') && pr.requestBody && typeof pr.requestBody === 'object'
    && !Array.isArray(pr.requestBody)) {
    return {
      pendingRecovery: { idempotencyKey: pr.idempotencyKey, requestBody: { ...pr.requestBody, idempotencyKey: pr.idempotencyKey } },
      expiresAt: String(o.expiresAt),
    };
  }
  return null;
}

/** 철회 대기 항목을 가려내는 열쇠(같은 코드, 같은 요청 번호면 하나로 본다) */
export const orphanKey = (o) => (o?.handoffCode ? `code:${o.handoffCode}` : `idem:${o?.pendingRecovery?.idempotencyKey || ''}`);

/**
 * 서버에 남았을지 모르는 이전 코드(다시 고르기, 발급 중단, 응답 유실 때 철회하지 못한 것).
 * 만료된 항목만 정리하고, 같은 열쇠는 하나로 합치며, 최근 ORPHAN_LIMIT건까지 남긴다.
 */
export function cleanOrphans(list, now = Date.now()) {
  if (!Array.isArray(list)) return [];
  const seen = new Map();
  for (const raw of list) {
    const o = cleanOrphan(raw, nowMs(now));
    if (o) { const k = orphanKey(o); seen.delete(k); seen.set(k, o); }
  }
  return [...seen.values()].slice(-ORPHAN_LIMIT);
}

/** 철회 대기 목록에 하나를 더한다(만료 정리, 중복 합치기, 상한 포함) */
export const addOrphan = (list, entry, now = Date.now()) => cleanOrphans([...(Array.isArray(list) ? list : []), entry], now);

/** 철회가 확인된 항목을 목록에서 뺀다 */
export const dropOrphan = (list, entry) => (Array.isArray(list) ? list.filter((x) => orphanKey(x) !== orphanKey(entry)) : []);

/**
 * 저장된 상태를 믿을 수 있는 모양으로 되살린다.
 * 고른 값이 바뀌었거나 기한이 지난 코드는 버리고, 동의 체크는 되살리지 않으며, 깨진 step은 물음 범위 안으로 맞춘다.
 */
export function restoreState(saved, clock = null) {
  const base = freshState();
  if (!saved || typeof saved !== 'object') return base;
  const now = nowMs(clock);
  const pick = cleanPick(saved.pick);
  const done = isComplete(pick);
  const last = KEYS.length - 1;
  const open = Math.min(firstOpenStep(pick), last);
  const raw = Number.isInteger(saved.step) ? saved.step : open;
  const step = Math.min(Math.max(raw, 0), open, last);
  let handoff = done ? cleanHandoff(saved.handoff, now) : null;
  if (handoff?.snapshotHash && handoff.snapshotHash !== buildHandoffPayload(pick)?.snapshotHash) handoff = null;
  const savedNonce = typeof saved.nonce === 'string' ? saved.nonce.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16) : '';
  // 저장된 코드를 버렸으면(만료, 고른 값 바뀜, 깨짐) 그 요청 번호도 버린다: 같은 번호로 다시 받으면 끝난 기록이 돌아온다
  const dropped = Boolean(saved.handoff) && !handoff;
  return {
    pick,
    step,
    screen: saved.screen === 'result' && done ? 'result' : 'pick',
    consent: false,
    nonce: dropped ? newNonce() : savedNonce,
    handoff,
    orphans: cleanOrphans(saved.orphans, now),
  };
}

/** 저장할 때도 동의 체크는 빼고 쓴다 */
const persistable = (state) => ({ ...state, consent: false });

/**
 * 진행 상태 저장. 첫 저장소(localStorage)가 막히면 둘째(sessionStorage), 둘 다 막히면 메모리에만 둔다.
 * kind: 'local' | 'session' | 'memory', persistent: 화면을 닫아도 남는지(메모리면 false).
 */
export function makeStore(getStorage, key = STORE_KEY, getFallback = null, clock = null) {
  const first = probe(getStorage, key);
  const second = first ? null : (getFallback ? probe(getFallback, key) : null);
  const storage = first || second;
  let kind = first ? 'local' : second ? 'session' : 'memory';
  let memory = null;
  let ok = Boolean(storage);
  return {
    get ok() { return ok; },
    get kind() { return kind; },
    get persistent() { return ok; },
    get storage() { return ok ? storage : null; },
    load() {
      if (ok) {
        try {
          const saved = JSON.parse(storage.getItem(key) || 'null');
          if (saved) return restoreState(saved, clock);
        } catch { /* 깨진 기록은 새로 시작 */ }
      }
      if (!memory) return freshState();
      const back = restoreState(JSON.parse(memory), clock);
      return back;
    },
    save(state) {
      memory = JSON.stringify(persistable(state));
      if (!ok) return false;
      try { storage.setItem(key, memory); return true; } catch { ok = false; kind = 'memory'; return false; }
    },
    clear() {
      memory = null;
      if (ok) { try { storage.removeItem(key); } catch { /* 지우지 못해도 화면은 이어 간다 */ } }
    },
  };
}

export { QUESTIONS, PATHS, LADDER, HANDOFF_FIELDS };
