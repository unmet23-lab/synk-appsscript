// SYNK Proof 한국어 AI 말투(슬롭) 18개 규칙
// - 세그먼트(sid)마다 탐지하고, 고칠 수 있는 규칙은 결정적인 로컬 제안 문장을 만든다.
// - 제안은 사실을 바꾸지 않는 표현만 쓴다(방향 서술어, 숫자를 새로 넣지 않는다). 그래도 finisher-engine이 fact-lock으로 한 번 더 대조한다.
// - 정규식은 모두 선형이다.

/** @typedef {{ id:string, re:RegExp, fix?:(s:string)=>string }} SlopRule */

const OPENER_RE = /^(?:결론적으로|요약하자면|요약하면|정리하자면|종합하면|종합적으로|궁극적으로|결국)(?:[ \t]?,[ \t]*|[ \t]+)/;
const IMPORTANT_RE = /([가-힣]{1,12})하는 것이 (?:매우 |무엇보다 |가장 |특히 )?(?:중요합니다|중요하다|필수적입니다|핵심입니다)(?=[.!]?["'”’)]*\s*$)/;
const REGARDING_RE = /에 있어서(?:의[ \t]|[ \t](?=(?:매우[ \t]|가장[ \t]|무엇보다[ \t]|특히[ \t])?(?:중요|핵심|필수|큰[ \t]|가장|무엇보다)))/;
const SYCOPHANT_RE = /^(?:좋은 질문입니다|훌륭한 질문입니다|물론입니다)(?:[.!]+|(?=[ \t]|$))[ \t]*/;
const JOURNEY_RE = /여정을[ \t]?걸어[ \t]?(?:왔|온|오)|(?:성장|혁신|변화|도전|발전|배움|창업)(?:의)?[ \t]?여정(?!표)/;
const CAN_SAY_RE = /(?<!아니|그|이)(?:이라고|라고) 할 수 있습니다/;
const LETS_SEE_RE = /(?:살펴|알아)보도록 하겠습니다|(?:지금부터|이제부터|함께)[ \t][^.!?]{0,40}?(?:살펴|알아)보겠습니다/;

/* 받침 없는 말로 바꿀 때 뒤 조사를 맞춘다(패러다임의 전환을 → 큰 변화를) */
const VOWEL_JOSA = Object.freeze({ 을: '를', 이: '가', 은: '는', 과: '와', 으로: '로' });
/* ㄹ 받침 말(새 길)은 으로만 로로 바꾼다 */
const RIEUL_JOSA = Object.freeze({ 으로: '로' });
const josaFor = (table) => (j) => (j && table[j]) || j || '';
const HORIZON = [
  [/새로운 지평(으로|을|이(?![다며고었])|은|과)?/g, '새 길', josaFor(RIEUL_JOSA)],
  [/한 단계 더 나아가/g, '더 나아가', josaFor({})],
  [/패러다임의 전환(으로|을|이(?![다며고었])|은|과)?/g, '큰 변화', josaFor(VOWEL_JOSA)],
  [/게임 체인저(로|를|가|는|와)?/g, '판을 바꾸는 사례', josaFor({})],
];

/** @type {SlopRule[]} */
export const SLOP_RULES = Object.freeze([
  // 뒤에 쉼표나 빈칸이 올 때만(결국에는, 결국은, 결론적으로는은 건드리지 않는다)
  { id: 'opener', re: OPENER_RE, fix: (s) => s.replace(OPENER_RE, '') },
  // 문장 끝 종결형에만(중요하다고, 중요하다며 같은 인용, 연결형은 그대로)
  { id: 'important', re: IMPORTANT_RE, fix: (s) => s.replace(IMPORTANT_RE, '$1해야 합니다') },
  { id: 'diverse', re: /다양한\s/, fix: (s) => s.replace(/다양한\s/g, '여러 ') },
  { id: 'innovative', re: /(?:혁신적인|획기적인|혁명적인)\s/, fix: (s) => s.replace(/(?:혁신적인|획기적인|혁명적인)\s/g, '새로운 ') },
  // 시너지 효과, 시너지효과를 한 번에 바꾼다(협업 효과효과 중복 없음)
  { id: 'synergy', re: /시너지/, fix: (s) => s.replace(/시너지[ \t]*효과/g, '협업 효과').replace(/시너지/g, '협업 효과') },
  // 가능성 뜻은 남긴다(줄일 수 있을 것으로 보입니다 → 줄일 수 있습니다)
  { id: 'hedge', re: /수 있을 것으로 (?:보입니다|예상됩니다|기대됩니다)/,
    fix: (s) => s.replace(/ 수 있을 것으로 (?:보입니다|예상됩니다|기대됩니다)/g, ' 수 있습니다') },
  { id: 'not-only', re: /([가-힣])뿐만 아니라/, fix: (s) => s.replace(/([가-힣])뿐만 아니라/g, '$1에 더해') },
  // 번역투만(~에 있어서의, ~에 있어서 중요한). 판교에 있어, 사무실에 있어서 같은 존재, 상태 표현은 그대로
  { id: 'regarding', re: REGARDING_RE,
    fix: (s) => s.replace(/에 있어서의[ \t]/g, '에서의 ').replace(new RegExp(REGARDING_RE.source, 'g'), '에서 ') },
  // 문장 첫머리나 단독 문장일 때만(환불이 가능한 것은 물론입니다는 그대로)
  { id: 'sycophant', re: SYCOPHANT_RE, fix: (s) => s.replace(SYCOPHANT_RE, '') },
  // 상투적인 여정만(여정표, 3박 4일 여정은 그대로). 걸어 왔다는 「과정을 거쳐 왔다」로(함께 중복, 혼자 걸은 문장 모두 자연스럽게)
  { id: 'journey', re: JOURNEY_RE,
    fix: (s) => s.replace(/여정을[ \t]?걸어[ \t]?(왔|온|오)/g, '과정을 거쳐 $1').replace(/(성장|혁신|변화|도전|발전|배움|창업)(의)?([ \t]?)여정(?!표)/g, '$1$2$3과정') },
  { id: 'horizon', re: /새로운 지평|한 단계 더 나아가|패러다임의 전환|게임 체인저/,
    fix: (s) => HORIZON.reduce((acc, [re, to, adapt]) => acc.replace(re, (m, j) => to + adapt(j)), s) },
  // 명사 + (이)라고 할 수 있습니다만(아니라고, 그렇다고, 가능하다고 같은 인용 발화는 그대로)
  { id: 'can-say', re: CAN_SAY_RE, fix: (s) => s.replace(new RegExp(CAN_SAY_RE.source, 'g'), '입니다') },
  // 숫자, 시각 범위(09:00―18:00)는 물결표로, 나머지 줄표는 쉼표로
  { id: 'em-dash', re: /\s?[—―]\s?/, fix: (s) => s.replace(/(\d)[ \t]?[—―][ \t]?(?=\d)/g, '$1~').replace(/\s?[—―]\s?/g, ', ') },
  { id: 'through-this', re: /이를 통해\s?,?\s*/, fix: (s) => s.replace(/이를 통해\s?,?\s*/g, '이렇게 ') },
  { id: 'by-doing', re: /함으로써/, fix: (s) => s.replace(/함으로써/g, '해서') },
  // 약속 뜻은 남긴다: 살펴보도록 하겠습니다 → 살펴보겠습니다, 「지금부터, 함께」 서론만 걷는다
  { id: 'lets-see', re: LETS_SEE_RE,
    fix: (s) => s.replace(/(살펴|알아)보도록 하겠습니다/g, '$1보겠습니다').replace(/(?:지금부터|이제부터|함께)[ \t](?=[^.!?]{0,40}?(?:살펴|알아)보겠습니다)/g, '') },
  { id: 'essential', re: /(?:필수적인|핵심적인|중추적인)\s/,
    fix: (s) => s.replace(/필수적인\s/g, '꼭 필요한 ').replace(/핵심적인\s/g, '핵심 ').replace(/중추적인\s/g, '중심 ') },
  { id: 'double-passive', re: /되어지(?:ㅂ니다|ㄴ|는|고|며|게|다)|되어집니다|되어진/,
    fix: (s) => s.replace(/되어집니다/g, '됩니다').replace(/되어진/g, '된').replace(/되어지는/g, '되는').replace(/되어지고/g, '되고').replace(/되어지며/g, '되며').replace(/되어지게/g, '되게').replace(/되어지다/g, '되다') },
]);

export const SLOP_RULE_COUNT = SLOP_RULES.length;

/* 따옴표 안(고유명사, 제품명: "혁신적인 하루")은 어떤 규칙도 건드리지 않는다. 사용자 영역 글자 자리표로 잠시 바꿔 둔다.
 * 곧은 작은따옴표는 연도 줄임('24년, '25년)과 겹치므로 여는 따옴표 뒤가 「두 자리 숫자 + 년」이거나 닫는 따옴표 앞이 빈칸이면 인용으로 보지 않는다('10가지 다양한 맛'은 인용) */
const QUOTED_RE = /"[^"\n]{1,40}"|“[^”\n]{1,40}”|'(?!\d{2}년)[^'\n]{1,40}(?<!\s)'|‘[^’\n]{1,40}’|「[^」\n]{1,40}」|『[^』\n]{1,40}』/g;
const HOLD_OPEN = '\uE000';
const HOLD_CLOSE = '\uE001';
const HOLD_RE = /\uE000([\uE100-\uF8FF])\uE001/g;
function protectQuotes(text) {
  const kept = [];
  if (/[\uE000\uE001]/.test(text)) return { text, kept }; // 원문에 자리표 글자가 있으면 보호를 건너뛴다(충돌 방지)
  const out = text.replace(QUOTED_RE, (m) => {
    if (kept.length >= 0x17ff) return m;
    kept.push(m);
    return HOLD_OPEN + String.fromCharCode(0xe100 + kept.length - 1) + HOLD_CLOSE;
  });
  return { text: out, kept };
}
const restoreQuotes = (text, kept) => (kept.length ? text.replace(HOLD_RE, (m, c) => kept[c.charCodeAt(0) - 0xe100] ?? m) : text);

const tidy = (s) => s.replace(/[ \t]{2,}/g, ' ').replace(/\s+([.,!?])/g, '$1').replace(/^[,.!?\s]+$/, '').trim();

/** 18개 규칙을 한 번 차례로 적용한다(따옴표 안 보호, 앞 규칙이 고친 결과를 이어서 검사) */
function applyRulesOnce(src) {
  const { text, kept } = protectQuotes(src);
  const ruleIds = [];
  const phrases = [];
  let next = text;
  for (const rule of SLOP_RULES) {
    const m = rule.re.exec(next);
    if (!m) continue;
    ruleIds.push(rule.id);
    phrases.push(restoreQuotes(m[0], kept).trim().replace(/[,.!]+$/, ''));
    if (rule.fix) next = rule.fix(next);
  }
  return { ruleIds, phrases, next: restoreQuotes(tidy(next), kept) };
}

export const NORMALIZE_MAX_PASSES = 5;

/**
 * 슬롭 정규화 단일 정본: 18개 규칙의 fix를 더 이상 바뀌지 않을 때까지(최대 5회) 적용한 문장.
 * fact-lock 2겹(결합 앵커, 절 방향, 날짜 앵커)은 원문과 고친 문장 양쪽에 이 함수를 똑같이 거쳐 대조한다.
 * 그래서 로컬 슬롭 제안은 정규화본이 원문과 언제나 같고(오탐 롤백 0건), 사실을 바꾼 제안은 정규화본에서도 다르다.
 * 따옴표 안은 바꾸지 않는다.
 */
export function normalizeSlopText(text) {
  let cur = String(text ?? '');
  for (let i = 0; i < NORMALIZE_MAX_PASSES; i++) {
    const { next } = applyRulesOnce(cur);
    if (next === cur) break;
    cur = next;
  }
  return cur;
}

/**
 * 문장 하나를 검사한다. 규칙은 앞 규칙이 고친 결과를 이어서 검사한다(겹친 규칙이 서로 덮어쓰지 않는다).
 * 따옴표 안의 표기(고유명사, 제품명)는 탐지도 치환도 하지 않는다.
 * 문장 전체가 상투어뿐이면(좋은 질문입니다!) suggestion은 빈 글, removal은 true다(문장 삭제 제안).
 * @returns {{ ruleIds:string[], phrases:string[], suggestion:string|null, removal:boolean }}
 */
export function detectSlop(text) {
  const src = String(text ?? '');
  const { ruleIds, phrases, next } = applyRulesOnce(src);
  const removal = ruleIds.length > 0 && next === '' && src.trim() !== '';
  const suggestion = removal ? '' : ruleIds.length && next && next !== src ? next : null;
  return { ruleIds, phrases: phrases.filter(Boolean), suggestion, removal };
}

/** 세그먼트 배열 전체 검사: 걸린 문장만 돌려준다 */
export function scanSegments(segments) {
  const out = [];
  for (const seg of segments || []) {
    const r = detectSlop(seg.text);
    if (r.ruleIds.length) out.push({ sid: seg.sid, ...r });
  }
  return out;
}
