/* 영문 무료 1장 광고 진단서. 이 브라우저에서만 계산한다(바깥 요청, 이메일, 연락처 수집이 없다).
   같은 입력이면 늘 같은 결과다. 서버의 한국어 진단(/pulse/api/free-audit)은 부르지 않는다.
   주의 표현은 단정이 아니라 다시 볼 자리로 알린다. 구형 사파리에서도 열리도록 뒤돌아보기 정규식을 쓰지 않는다. */
import { COPY, MEMO_LABELS } from './data.mjs?v=1';

const T = COPY.audit;
export const AUDIT_LIMITS = { name: 60, text: 4000 };
export const AUDIT_DISCLAIMER = T.disclaimer;
export const AUDIT_NONE_LINE = T.none;
export const AUDIT_INDUSTRIES = ['beauty', 'food', 'living', 'fashion', 'app', 'place', 'brand'];
export const HOOK_LABELS = { empathy: 'Empathy Hook', visual: 'Visual Impact Hook', twist: 'Curiosity Twist Hook' };
/** 메일 주소 전체(제목, 본문 포함) 길이 상한 */
export const MAILTO_URL_MAX = 1800;

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
/** 글자 단위로 자르고 짝 잃은 서로게이트를 버린다(주소 인코딩이 멈추지 않게) */
const cut = (value, max) => Array.from(value).filter((ch) => !/^[\ud800-\udfff]$/.test(ch)).slice(0, max).join('');
const clean = (value, max) => (typeof value === 'string' ? cut(value.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim(), max).trim() : '');
const cleanLines = (value, max) => (typeof value === 'string' ? cut(value.replace(/\r\n?/g, '\n').replace(CONTROL, ' ').trim(), max).trim() : '');

/* [찾는 꼴, 이름, 까닭, 바꿔 쓸 방향] */
const COMMON_RISKS = [
  [/(?:\bno\.?\s?|#\s?)1(?![\d,.]*\d)|\bnumber\s+one\b|\bbest\b(?!\s+(?:before|by|served|enjoyed|if\s+used|when\s+used|regards|wishes))/i, 'No.1 or best', 'Ranking and superlative claims need an objective source with the survey body and date.', 'Say what customers actually do, such as ordering again.'],
  [/\bworld(?:['’]s|s)?[\s-]+(?:very\s+)?first\b|\bfirst\s+in\s+the\s+world\b/i, 'World\'s first', 'First-in-the-world claims are often challenged even when they are true.', 'Show the specific difference in a scene.'],
  [/\b100\s?(?:%|percent\b)/i, '100%', 'Absolute numbers can mislead viewers unless they describe a verified fact.', 'State the exact fact you can prove, such as a certified material ratio.'],
  [/\bguarantee(?:d|s)?\b/i, 'Guaranteed', 'A guarantee must state its conditions and evidence together.', 'Show a real usage scene in place of a promise.'],
  [/\b(?:zero|no|without(?:\s+any)?)\s+side[\s-]?effects?\b|\bside[\s-]?effect[\s-]?free\b/i, 'Zero side effects', 'Claims of no side effects are hard to support in advertising.', 'Show the ingredients or the making process as they are.'],
];
const INDUSTRY_RISKS = {
  beauty: [
    [/\b(?:cures?|cured|curing|treats?|treated|treating|treatments?\s+for|heals?|healed|healing)\b/i, 'Cure, treat, or heal', 'Cosmetics cannot be advertised as treating a medical condition.', 'Describe how it feels on skin, such as smooth or hydrated.'],
    [/\bregenerat\w*(?:\s+\w+){0,3}\s+cells?\b|\bcells?[\s-](?:regenerat|renew)\w*/i, 'Regenerate cells', 'Cell regeneration wording can read as a medical claim.', 'Show the texture and finish at the moment of use.'],
    [/\b(?:acne|eczema|atopic|dermatitis)\b/i, 'Skin condition names', 'Naming a skin condition can make a cosmetic look like medicine.', 'Describe the everyday skin feel in place of the condition.'],
    [/\b(?:dermatologist|doctor)s?[\s-](?:recommended|approved)\b|\brecommended\s+by\s+(?:dermatologists?|doctors?)\b/i, 'Dermatologist recommended', 'Expert endorsements need verifiable evidence and may be restricted.', 'Quote only test results you can document.'],
  ],
  food: [
    [/\bprevent(?:s|ing)?\s+(?:\w+\s+){0,3}(?:diseases?|illness(?:es)?|cancer|diabetes|infections?)\b|\bdisease\s+prevention\b/i, 'Prevent disease', 'Food and supplements cannot be advertised as preventing disease.', 'Show the taste, texture, and eating moment.'],
    [/\b(?:cures?|curing)\b/i, 'Cure', 'Food and supplements cannot be advertised as curing a condition.', 'Use only the approved function wording for your product.'],
    [/\bweight[\s-]?loss\b|\b(?:lose|losing|loses)\s+weight\b/i, 'Weight loss', 'Weight loss claims on food can be treated as exaggerated advertising.', 'Describe how it fits into a light meal.'],
    [/\bburn(?:s|ing)?\s+(?:\w+\s+){0,2}fat\b|\bfat[\s-]?burn(?:ing|er)\b/i, 'Burn fat', 'Fat burning claims need approved functional evidence.', 'Show the ingredients and how it is made.'],
    [/\bdetox(?:es|ing|ify|ifying|ifies)?\b/i, 'Detox', 'Detox claims need supporting evidence before use.', 'Lead with flavor and the moment of drinking or eating.'],
    [/\b(?:doctor|physician|expert|pharmacist)s?[\s-](?:recommended|approved)\b|\brecommended\s+by\s+(?:doctors?|physicians?|experts?|pharmacists?)\b/i, 'Doctor recommended', 'Expert endorsements of food and supplements are restricted in Korea.', 'Use a real eating scene and your approved wording.'],
  ],
  living: [
    [/\b(?:anti[\s-]?(?:bacterial|microbial|viral|fungal)|germ[\s-]?free|steriliz\w*|sanitiz\w*|disinfect\w*)\b|\b(?:kills?|eliminates?|removes?|reduces?|effective\s+against|protects?\s+against)\b[^.;!?\n]{0,45}\b(?:germs?|bacteria|virus(?:es)?|microbes?|pathogens?)\b|\b99(?:\.\d+)?\s?%[^.;!?\n]{0,45}\b(?:germs?|bacteria|virus(?:es)?|microbes?|pathogens?)\b|\b(?:germs?|bacteria|virus(?:es)?|microbes?|pathogens?)\b[^.;!?\n]{0,45}\b99(?:\.\d+)?\s?%/i, '99.9% antibacterial', 'Antibacterial figures must be shown with the test report and conditions.', 'Add the test conditions as a caption or show the usage scene.'],
    [/\bnon[\s-]?toxic\b/i, 'Non-toxic', 'Non-toxic wording is easily misread even with evidence.', 'Name the exact substance you left out.'],
    [/\beco[\s-]?friendly\b/i, 'Eco-friendly', 'Environmental claims need a specific basis.', 'Show the material or packaging that makes the difference.'],
  ],
  fashion: [
    [/\b(?:luxury|designer)\s+(?:replicas?|dupes?)\b|\breplicas?\b/i, 'Luxury replica', 'Wording that borrows another brand can raise trademark issues.', 'Show your own fabric and stitching up close.'],
    [/\blowest\s+prices?\b|\bcheapest\b/i, 'Lowest price', 'Lowest price claims need a clear comparison basis.', 'Show the outfit in a real situation in place of price.'],
  ],
  app: [
    [/\bguaranteed\s+(?:\w+\s+)?(?:profits?|returns?|income|earnings)\b|\b(?:profits?|returns?|income)\s+guaranteed\b/i, 'Guaranteed profit', 'Guaranteed profit wording can fall under financial advertising rules.', 'Show the real screen while the feature is used.'],
    [/\bfree\s+forever\b|\bforever\s+free\b|\blifetime\s+free\b/i, 'Free forever', 'Free offers must state the period and paid conversion terms.', 'Caption exactly what is included for free.'],
    [/(?:#\s?1|\bno\.?\s?1|\bnumber\s+one)\s+(?:\w+\s+)?app\b/i, '#1 app', 'App rankings need the store name and date.', 'Show someone using the app in place of a ranking.'],
  ],
  place: [
    [/(?:#\s?1|\bno\.?\s?1|\bnumber\s+one)\s+(?:\w+\s+)?(?:restaurant|cafe|bar|store|shop)\b/i, '#1 restaurant', 'Venue rankings need a source and date.', 'Show the moment your signature item is served.'],
    [/\boriginal\b(?!\s+(?:logo|photo|file))/i, 'Original', 'Claiming to be the original can be challenged without proof.', 'Tell the opening year or story you can document.'],
    [/\bmichelin\b/i, 'Michelin', 'Outside ratings must state the exact title and year awarded.', 'Caption the award exactly as it was given.'],
  ],
  brand: [
    [/\bindustry(?:['’]s)?\s+(?:#\s?1|no\.?\s?1|number\s+one)(?!\w)|(?:#\s?1|\bno\.?\s?1|\bnumber\s+one)\s+in\s+(?:the|our)\s+industry\b/i, 'Industry #1', 'Industry rankings need a source and date.', 'Show the standard your team keeps in a scene.'],
    [/\bofficial(?:ly)?\s+(?:certified|certification)\b/i, 'Officially certified', 'Official status must name the certifying body.', 'Show the certificate name and year exactly.'],
  ],
};
/* 업종마다 첫 3초에 꺼낼 고민, 보여 줄 장면, 뒤집을 생각 */
const HOOK_SEEDS = {
  beauty: { pain: 'My makeup never makes it past the afternoon', show: 'the texture at the moment it touches skin', myth: 'gentle means it will not last' },
  food: { pain: 'It is dinner time again and I still have no idea what to eat', show: 'steam rising from the very first bite', myth: 'quick food cannot taste good' },
  living: { pain: 'I do this chore every day and it never gets easier', show: 'before and after side by side in one frame', myth: 'good tools are always expensive' },
  fashion: { pain: 'Ten minutes in front of the closet and nothing feels right', show: 'the fabric moving with every step', myth: 'comfortable clothes never look sharp' },
  app: { pain: 'My list keeps growing and the day keeps shrinking', show: 'the one tap that finishes the job on screen', myth: 'a new app takes too long to learn' },
  place: { pain: 'It is the weekend and we still cannot decide where to go', show: 'the view the moment the door opens', myth: 'there is nothing good nearby' },
  brand: { pain: 'They all look the same, so how do I choose', show: 'the one standard your brand never skips', myth: 'every company says the same thing' },
};
const STRENGTH_DEFAULTS = {
  beauty: ['You can show the texture up close at the moment of use.', 'One time of day, such as morning or before going out, gives the story a clear setting.', 'The package and color can carry the first frame.'],
  food: ['Sound and steam at the first bite can carry the taste.', 'One eating moment, such as a solo meal or a late snack, builds empathy fast.', 'Ingredients and the making process fit a short scene well.'],
  living: ['Before and after can sit side by side in a single frame.', 'You can show the moment the work gets easier.', 'A real home setting shows where it belongs.'],
  fashion: ['Walking and sitting show the fit without words.', 'A close look at the fabric shows how it is made.', 'One item styled several ways makes a strong sequence.'],
  app: ['One screen recording can show the core feature.', 'The friction before and the ease after make a clear contrast.', 'The time from opening the app to finishing the task can be shown on screen.'],
  place: ['The first step through the door sets the atmosphere.', 'The moment your signature item is served makes a strong scene.', 'The route and time of day can become the story.'],
  brand: ['One standard your brand keeps can become a scene.', 'The same model and color across ads make you easier to remember.', 'The closing frame can settle on your logo and one line.'],
};
const BENEFIT = /\b(?:eas(?:y|ier|ily)|simpl[ey]|quick(?:ly)?|fast(?:er)?|light(?:ly|weight)?|soft(?:er)?|smooth|hydrat\w+|crispy?|crunchy|chewy|fresh(?:ly)?|handmade|hand-?crafted|organic|low[\s-]sugar|additive[\s-]free|whole|natural|clean|rich|gentle|sturdy|durable|portable|foldable|washable|compact|custom|daily|every\s?(?:day|morning)|same[\s-]day|sav(?:es?|ed|ing)|automatic(?:ally)?|one[\s-](?:tap|click|step)|local(?:ly)?)\b|\d+(?:\.\d+)?\s?(?:g|kg|ml|l|oz|lb|pcs?|pieces?|packs?|layers?|hours?|hrs?|minutes?|mins?|seconds?|days?|years?|kinds?|types?|colors?|sizes?|cm|mm|inch(?:es)?|%)/i;

/** 고지(not intended to ...) 절은 표현 점검에서 뺀다. but, yet 같은 접속사나 and 뒤에 새 주장이 시작되는 자리에서 멈춰 그 주장은 남긴다 */
const stripDisclaimerClauses = (text) => String(text || '').replace(
  /\bnot\s+intended\s+to\b[^.;!?\n]*?(?=(?:,\s*)?\b(?:but|yet|however|though|although)\b|,\s*\band\b(?!\s+(?:diagnose|treat|cure|prevent|mitigate)\b)|\band\s+(?:it|this|these|the|we|our|helps?|supports?|promotes?|burns?|loses?|reduces?|boosts?|gives?|delivers?|provides?)\b|[.;!?\n]|$)/gi,
  ' '
);
const DISCLAIMER = /\bnot\s+intended\s+to\b/i;
/** 사용상 주의, 보관, 고지 문장은 장점이 아니므로 강점과 훅 후보에서 뺀다. 문장 앞머리 라벨과 보관과 주의 명령문은 구조로 거른다 */
const SAFETY_BOILERPLATE = /^\s*(?:(?:warnings?|caution|notice|storage|directions)\s*:|store\s+(?:below|above|under|at|in|away|out|between)\b|keep\s+(?:out\s+of\s+reach|away\s+from|refrigerated|frozen|sealed|dry|cool|in|at|below|above|under|between)\b|refrigerate\b|avoid\s+contact\b|discontinue\s+use\b|do\s+not\s+(?:exceed|ingest|swallow|freeze|use|store|apply|refreeze)\b|consult\s+(?:a|your)\s+(?:doctor|physician|healthcare|pharmacist)\b|for\s+external\s+use\s+only\b)|\b(?:keep\s+out\s+of\s+reach|out\s+of\s+reach\s+of\s+children|for\s+external\s+use\s+only|avoid\s+contact\s+with\s+(?:eyes|skin)|discontinue\s+use|refrigerate\s+after\s+opening|consult\s+(?:a|your)\s+(?:doctor|physician|healthcare|pharmacist))\b/i;
/** 줄이 바뀌며 끊긴 고지(is 다음 줄 not intended to)를 한 문장으로 잇는다(앞 토막만 강점으로 남지 않게) */
const joinDisclaimer = (text) => text.replace(/\bnot\s+intended\s+to\b/g, 'not intended to').replace(/\s*\n\s*(?=not intended to\b)/g, ' ');

const splitSentences = (text) => String(text || '')
  .replace(/([.!?\u2026])[ \t\u00a0]+/g, '$1\n')
  .split(/\n+|\s*[\u2022\u00b7|]\s*|\s+\/\s+/)
  .map((item) => clean(item.replace(/^\s*(?:[-*]|\d+[.)])\s+/, ''), 141))
  .filter((item) => item.length >= 8 && item.length <= 140);

const rulesOf = (industry) => [...(INDUSTRY_RISKS[industry] || []), ...COMMON_RISKS];

function risksIn(text, industry) {
  const out = [];
  for (const [pattern, word, why, suggest] of rulesOf(industry)) {
    const match = text.match(pattern);
    if (!match) continue;
    const found = clean(match[0], 40);
    // 업종 표현(guaranteed profit, #1 app)이 이미 잡은 낱말을 공통 표현으로 되풀이하지 않는다
    if (out.some((r) => r.found.toLowerCase().includes(found.toLowerCase()))) continue;
    out.push({ word, found, why, suggest });
    if (out.length >= 5) break;
  }
  return out;
}

function strengthsIn(text, industry) {
  const scored = [];
  for (const sentence of splitSentences(joinDisclaimer(text))) {
    if (DISCLAIMER.test(sentence) || SAFETY_BOILERPLATE.test(sentence)) continue;
    if (rulesOf(industry).some(([pattern]) => pattern.test(sentence))) continue;
    let score = 0;
    if (BENEFIT.test(sentence)) score += 3;
    if (/\d/.test(sentence)) score += 1;
    if (score > 0 && sentence.length >= 20 && sentence.length <= 100) score += 1;
    if (/\?$/.test(sentence)) score -= 2;
    if (score > 0 && !scored.some((item) => item.text === sentence)) scored.push({ text: sentence, score });
  }
  const found = scored.sort((a, b) => b.score - a.score).slice(0, 3).map((item) => item.text);
  const list = [...found];
  for (const line of STRENGTH_DEFAULTS[industry] || STRENGTH_DEFAULTS.brand) {
    if (list.length >= 3) break;
    if (!list.includes(line)) list.push(line);
  }
  return { list, first: found[0] || '' };
}

/** 첫 3초 세 갈래. 자막 인용은 손님 글에서 뽑은 짧은 문장일 때만 얹는다 */
function hooksFor(name, industry, first) {
  const seed = HOOK_SEEDS[industry] || HOOK_SEEDS.brand;
  // 바깥 따옴표를 먼저 벗겨야 자막이 ""…"" 이나 ?"." 로 겹치지 않는다
  const point = first.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim().replace(/[.!…]+$/, '').trim();
  const caption = /\?$/.test(point) ? `"${point}"` : `"${point}."`;
  return [
    { type: 'empathy', line: `Open on one relatable line, "${seed.pain}," then bring in ${name}.` },
    { type: 'visual', line: `Fill the first frame with ${seed.show}, no words, ${point && point.length <= 60 ? `then caption it ${caption}` : `and reveal ${name} at the close.`}` },
    { type: 'twist', line: `Start with "Think ${seed.myth}? Give it 3 seconds," then answer with ${name}.` },
  ];
}

/* bag 낱말 하나는 "120g per bag" 같은 포장 단위라 넣지 않고, 들고 다니는 가방 이름만 본다 */
const FASHION_WORD = /\b(?:clothes|clothing|apparel|dress(?:es)?|coats?|pants|trousers|t-?shirts?|shirts?|shoes?|sneakers|handbags?|tote\s+bags?|shoulder\s+bags?|crossbody\s+bags?|backpacks?|purses?|wallets?|fashion|jackets?|knitwear|sweaters?|skirts?|leggings|jeans|blouses?|hoodies?|sweatshirts?)\b/i;

/** 고른 갈래와 업종(그리고 적은 글)으로 점검할 업종을 정한다. Other 제품이 옷이나 신발, 가방이면 패션으로 본다 */
export function auditIndustryOf(pick = {}, text = '') {
  if (pick.cat === 'space') return 'place';
  if (pick.cat === 'app') return 'app';
  if (pick.cat === 'product') {
    if (['food', 'beauty', 'living'].includes(pick.ind)) return pick.ind;
    if (FASHION_WORD.test(String(text || ''))) return 'fashion';
  }
  return 'brand';
}

/** 진단서 칸 정리와 검사. 문제가 있으면 { ok: false, field, message }, 아니면 { ok: true, form } */
export function checkAuditForm(raw = {}) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const productName = clean(r.productName, AUDIT_LIMITS.name);
  const productText = cleanLines(r.productText, AUDIT_LIMITS.text);
  if (!productName) return { ok: false, field: 'productName', message: T.needName };
  if (!productText) return { ok: false, field: 'productText', message: T.needText };
  return { ok: true, form: { productName, productText } };
}

/** 진단서 한 장(순수 함수) */
export function buildAudit({ productName = '', productText = '' } = {}, pick = {}) {
  const name = clean(productName, AUDIT_LIMITS.name);
  const text = cleanLines(productText, AUDIT_LIMITS.text);
  const cleaned = `${name}\n${text}`;
  const industry = auditIndustryOf(pick, cleaned);
  const risks = risksIn(stripDisclaimerClauses(cleaned), industry);
  const { list: strengths, first } = strengthsIn(text, industry);
  const hooks = hooksFor(name || 'your product', industry, first);
  const summary = risks.length
    ? `${strengths.length} strengths, ${risks.length} ad ${risks.length === 1 ? 'claim' : 'claims'} to double-check, and ${hooks.length} opening hooks.`
    : `${strengths.length} strengths and ${hooks.length} opening hooks. ${AUDIT_NONE_LINE}`;
  return { version: 1, productName: name, industry, strengths, risks, hooks, summary, disclaimer: AUDIT_DISCLAIMER };
}

/** 진단서 칸의 처음 값 */
export function freshAuditState() {
  return { draft: { productName: '', productText: '' }, result: null, error: null };
}

/** 갈래나 업종이 바뀌면 받은 진단서와 오류를 지운다. 적던 칸은 그대로 둔다 */
export function auditAfterPick(audit, before = {}, after = {}) {
  if (before.cat === after.cat && before.ind === after.ind) return { audit, reset: false };
  return { audit: { ...audit, result: null, error: null }, reset: true };
}

export const auditTitle = (audit) => (audit.productName ? `${T.heading}: ${audit.productName}` : T.heading);

/** 찾은 말이 이름표와 다를 때만 함께 보인다 */
export const showFound = (risk) => Boolean(risk.found) && risk.found.toLowerCase() !== risk.word.toLowerCase();

/** 주의 표현 칸의 글 줄 */
export function auditRiskLines(audit) {
  if (!audit.risks.length) return [`- ${AUDIT_NONE_LINE}`];
  return audit.risks.map((r) => `- ${r.word}${showFound(r) ? ` (${T.found} ${r.found})` : ''}: ${r.why} ${r.suggest}`);
}

/** 복사해 쓰는 진단서 글 */
export function auditText(audit) {
  return [
    auditTitle(audit),
    audit.summary,
    '',
    T.strengths,
    ...audit.strengths.map((s, i) => `${i + 1}. ${s}`),
    '',
    T.risks,
    ...auditRiskLines(audit),
    '',
    T.hooks,
    ...audit.hooks.map((h) => `- ${HOOK_LABELS[h.type]}: ${h.line}`),
    '',
    audit.disclaimer,
  ].join('\n');
}

const enc = (s) => encodeURIComponent(s.replace(/\n/g, '\r\n'));

/** 진단서를 실은 문의 메일 주소. 전체 길이가 MAILTO_URL_MAX를 넘으면 뒤에서부터 줄 단위로 줄이고 줄였다고 밝힌다 */
export function auditMailHref(audit, r = null) {
  const L = MEMO_LABELS;
  const lines = [
    ...(r ? [`${L.main}: ${r.main.name}`, `${L.price}: ${r.main.price} (${L.alt}: ${r.alt.name}, ${r.alt.price})`, ''] : []),
    ...auditText(audit).split('\n'),
  ];
  const prefix = `mailto:hello@synk.im?subject=${enc(audit.productName ? `${T.mailSubject}: ${audit.productName}` : T.mailSubject)}&body=`;
  const full = prefix + enc(lines.join('\n'));
  if (full.length <= MAILTO_URL_MAX) return full;
  const clipped = () => prefix + enc(`${lines.join('\n').trimEnd()}\n\n${T.shortened}`);
  while (lines.length && clipped().length > MAILTO_URL_MAX) lines.pop();
  return clipped();
}
