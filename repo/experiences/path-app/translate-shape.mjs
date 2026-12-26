// PATH 「서류 번역 초안」의 꼴. 순수 자료와 함수만 둔다:
// 브라우저(앱)와 서버 번들(SYNK-talk synk-path)이 같은 바이트로 요청 몸 · 모델 출력 · 답을 검사한다.
// 학생 서류의 글은 어디에도 저장하지 않는다. 이 파일은 글을 받아 검사하고 가리고 견주기만 한다.

/** 번역 초안을 만들 수 있는 서류 종류(첫 판은 졸업 · 성적증명서만). docs-data.mjs의 서류 줄이 `translate`로 가리킨다. */
export const TRANSLATE_KINDS = Object.freeze(['grad', 'transcript']);
export const TRANSLATE_PROMPT_VERSION = 'path-translate-v1';
/** 동의 문장의 판. 화면의 번역 동의 문장을 바꾸면 올린다. 서버는 이 판만 받는다. */
export const TRANSLATE_CONSENT_VERSION = 1;
export const TRANSLATE_LANGS = Object.freeze(['ko', 'en', 'mn']);
/** 나이: adult 만 18세 이상, teen 만 14~17세(보호자 확인을 더 받는다). 만 14세 미만은 앱이 보내지 않는다. */
export const TRANSLATE_AGES = Object.freeze(['adult', 'teen']);
export const MAX_LINES = 80;
export const MAX_LINE_CHARS = 300;
export const MAX_TOTAL_CHARS = 4000;
export const MIN_TOTAL_CHARS = 20;
export const MIN_CYRILLIC_SHARE = 0.4;
export const MAX_OUT_CHARS = 1200;
/** 번역 모델이 줄에 다는 표시. name은 판정과 상관없이 「여권 영문 철자로 맞추세요」를 늘 붙인다. */
export const FLAGS = Object.freeze(['name', 'school', 'grade', 'term', 'none']);
export const VERDICTS = Object.freeze(['same', 'differs', 'unsure']);
export const REASONS = Object.freeze(['meaning', 'missing', 'added', 'term', 'none']);
export const STATUSES = Object.freeze(['done', 'refused', 'limit', 'busy', 'unavailable', 'done_before']);
export const MAX_REQUEST_BYTES = 64 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const fault = (code) => Object.assign(new Error(code), { code });
// 평범한 객체(JSON에서 온 것). 다른 실행 영역(iframe · vm)에서 만든 객체도 받도록 원형의 원형이 null인지로 본다.
const plain = (v) => { if (v === null || typeof v !== 'object' || Array.isArray(v)) return false; const p = Object.getPrototypeOf(v); return p === null || Object.getPrototypeOf(p) === null; };
const exactKeys = (v, keys) => plain(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
const chars = (s) => [...s].length;
// 줄에 남기지 않는 글자: 제어 문자, 폭 없는 글자, 양방향 덮어쓰기, 소프트 하이픈 · 결합 연결자 · 변형 선택자 · 채움 글자 · 태그 문자.
// 화면에 안 보이는 글자로 지시를 숨기거나 번호를 쪼개 가리기를 피하지 못하게 한다(u 플래그로 쓴다).
export const HIDDEN_SRC = '[\\u0000-\\u001F\\u007F-\\u009F\\u00AD\\u034F\\u061C\\u115F\\u1160\\u17B4\\u17B5\\u180B-\\u180F\\u200B-\\u200F\\u202A-\\u202E\\u2060-\\u2069\\u3164\\uFE00-\\uFE0F\\uFEFF\\uFFA0\\u{E0000}-\\u{E0FFF}]';
const hasHidden = (s) => new RegExp(HIDDEN_SRC, 'u').test(s);
/** 전각 숫자 · 라틴 글자를 반각으로(「АБ１２３４５６７８」). 위 첨자 같은 다른 숫자 꼴은 바꾸지 않는다. */
export const halfWidth = (s) => String(s).replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
// 탭 · 세로 탭 · 쪽 넘김은 지우지 않고 빈칸으로 바꾼다(표의 칸 사이). 붙여 넣은 글과 모델 출력에 똑같이 쓴다.
const cellSpaces = (s) => s.replace(/[\t\v\f]+/g, ' ');

/* ── 등록번호 가리기 ── 설계 검토 path-mask-boundary-20261130(Fable 5.2)의 증거 표를 따른다. 판정은 translate.test.mjs의 「약속 표: 가리기」가
 * 네 등급으로 고정한다. 필수 가림(어기면 번호가 샌다) · 필수 그대로(어기면 금액 · 날짜 · 해 · 점수가 사라진다) · 허용(반대 판정도 흠이 아니다) ·
 * 한계(모양으로 못 가른다).
 * 몽골 주민등록번호(регистрийн дугаар): 글자 두 자 + 숫자 여덟 자. 앞 여섯 자는 생년월일(2000년 뒤에 태어나면 달 + 20)이다.
 * 키릴 대소문자와 Ө · Ү · Ё, 글자 인식이 내는 모양이 같은 라틴 글자를 받는다.
 * - 가리기 전에 숨은 글자를 지우고 전각 숫자를 반각으로 본다. 탭 · 세로 탭 · 쪽 넘김은 빈칸으로 보고 찾는다(앱의 두 경로도 가리기 전에 빈칸으로
 *   바꾼다). 찾은 자리만 가리므로 탭은 그대로 남는다.
 * - 증거는 셋이다.
 *   낱말: 등록번호 낱말(регистр… · registr… · 등록번호 · РД · PД · RD, 뒤에 「дугаар · number · no」 한 낱말까지, 또는 「дугаар」 한 낱말)이
 *   글자 둘 바로 앞이나 윗줄 끝에 있다.
 *   생년월일 꼴: 달 01~12 · 21~32, 날 01~31.
 *   날짜 꼴: 19 · 20으로 시작하는 올바른 YYYYMMDD. 그 번호라면 주인이 1919~1920년생이나 2019~2020년생이라 유학 지원자가 아니다.
 * 한 줄
 * - 붙은 꼴(글자 둘 + 빈칸 없는 기호 셋까지 + 숫자 여덟): 늘 가린다(「АБ01010123」 · 「АБ:01010123」).
 * - 대문자 둘 + 빈칸 + 숫자 여덟: 가린다. 낱말이 없고 날짜 꼴이면 그대로다(「Бат УБ 20191130」).
 * - 그 밖(소문자 · 섞인 글자 + 빈칸, 띄어 쓴 글자 · 숫자): 낱말이 있거나, 생년월일 꼴이고 날짜 꼴이 아닐 때 가린다
 *   (「нь 12000000」 · 「нь 20250301」은 그대로다).
 * - 탭이 그대로 온 글(직접 부른 때)에서는 낱말이 없으면 글자와 첫 숫자가 같은 칸에 있어야 한다(「Нэр\tУБ\t99121234」의 도시 칸과 전화 칸은
 *   잇지 않고, 「АБ0101\t 0123」은 가린다). 앱의 두 경로는 가리기 전에 탭을 빈칸으로 바꾸므로 그 글은 빈칸 꼴의 판정을 따른다.
 * - 번호 하나를 가린 뒤에야 경계가 생기는 번호가 있어(「АБ01010123ВГ02020234」) 새로 찾은 것이 없을 때까지 되풀이한다.
 * - 앞에 글자 · 숫자가 붙으면 번호로 보지 않는다. 한글 같은 다른 글자 뒤와 붙여 쓴 꼬리표 РД · PД · RD 뒤(「РДАБ…」)는 가린다.
 *   소문자 뒤에 붙은 대문자 둘 + 숫자 여덟(생년월일 꼴)도 가린다(「НэрАБ01010123УБ」, PDF 복사가 빈칸을 떨어뜨린 꼴). 모두 대문자인 낱말 속은 그대로다.
 * - 등록번호 낱말(「дугаар」 한 낱말은 아님) 뒤의 생년월일 꼴 숫자 여덟은 글자가 없어도 가린다(「Регистр 96031511」).
 * - 뒤는 숫자만 막는다. 조사 · 어미 · 글자 · 위 첨자가 붙어도 가린다. 숫자가 여덟 자를 넘으면 번호가 아니다.
 * 여러 줄(표를 칸마다 줄로 복사한 글, 대화의 줄바꿈): 한 줄이 글자 둘(+ 숫자 몇 자)로 끝나고 다음 줄이 나머지 숫자로 시작해 숫자가 모두 여덟 자이고
 * 생년월일 꼴이면 숫자 조각을 가린다. 갈린 조각은 저마다 따로 되돌린다.
 * - 낱말이 있으면: 글자의 대소문자와 사이 기호를 가리지 않고, 「ОН」도 번호 글자이며, 해 구문이어도 잇는다. 다음 줄 숫자 앞의 기호 셋까지,
 *   띄어 쓴 숫자, 숫자뿐인 줄 세 줄까지, 빈 줄을 받는다(「Регистр: УБ」 / 「(9603 1511)」, 「Регистрийн дугаар」 / 「АБ」 / 「0101」 / 「0123」).
 * - 같은 줄 앞쪽에 등록번호 낱말(「дугаар」 한 낱말은 아님)이 있고 줄 끝이 글자 둘이면, 사이에 낱말이 끼어도 다음 줄 숫자 여덟과 잇는다
 *   (「рд нь уб」 / 「96031511」). 날짜 꼴이면 잇지 않는다.
 * - 낱말이 없으면 다음 줄 하나만 보고 셋만 잇는다: 대문자 둘이 숫자에 붙어 줄 끝에 있는 꼴(「АБ0103」 / 「1512」, 「Утас: УБ」 / 「99112233」),
 *   글자 둘 + 빈칸 없는 기호 + 숫자뿐인 줄(「АБ:0101」 / 「0123」), 글자 둘뿐인 줄(대문자 둘이면 기호가 붙어도 「(УБ)」 · 「УБ:」, 그 밖은 빈칸 · 줄표만
 *   「аб」). 이은 숫자가 날짜 꼴이거나 다음 줄이 해 구문(「2012 онд …」, 해 낱말 뒤 「:」은 새 칸의 표제라 아님)이면 잇지 않고, 「он」은 번호 글자가 아니다.
 * - 자리표 괄호 ⟦ ⟧ 안에 쓴 번호도 가린다(자리표 ⟦R1⟧은 글자 둘 + 숫자 여덟 꼴이 아니라 겹치지 않는다).
 * 자리표는 언어에 매이지 않는 번호 토큰(⟦R1⟧ …)이다. ⟦R0⟧은 서버가 찾은 번호(되돌릴 값이 없다). */
const RD_LETTER = '[А-ЯЁӨҮа-яёөүABCEHKMOPTXYaceopxy]';
const RD_UPPER = '[А-ЯЁӨҮABCEHKMOPTXY]';
const RD_BEFORE = '(?:(?<![\\p{Script=Cyrillic}\\p{Script=Latin}\\d])|(?<=(?<![\\p{Script=Cyrillic}\\p{Script=Latin}])(?:РД|PД|RD)))';
const RD_SEP = '[^\\p{L}\\p{N}⟦⟧]{0,3}';
const RD_SEP_GLUED = '[^\\p{L}\\p{N}⟦⟧\\s]{0,3}';
// 한 줄의 후보: 글자 둘(사이 빈칸 · 점 하나) + 기호 셋까지 + 숫자 여덟(사이 빈칸 · 줄표 셋까지). 가릴지는 maskEach가 증거로 정한다.
const RD_CANDIDATE = `${RD_BEFORE}(${RD_LETTER}[ .]?${RD_LETTER})(${RD_SEP})(\\d(?:[ \\u00A0\\p{Pd}]{0,3}\\d){7})(?!\\d)`;
// 소문자 뒤에 붙은 대문자 둘 + 숫자 여덟.
const RD_AFTER_LOWER = `(?<=\\p{Ll})(${RD_UPPER}{2})(\\d{8})(?!\\d)`;
// 등록번호 낱말(「дугаар」 한 낱말은 아님)과 표제 뒷말.
const RD_KEY = '(?:регистр\\p{L}*|registr\\p{L}*|등록번호(?:는|은|가|이|란)?|(?<![\\p{L}])(?:рд|pд|rd)(?![\\p{L}]))';
const RD_TAIL_WORD = '(?:дугаар(?:ын|ыг|аа)?|numbers?|nos?)(?![\\p{L}])';
const RD_HEAD_OPEN = `[ \\u00A0(\\[«"“‘']`;
// 등록번호 낱말 + 기호 다섯까지 + 숫자 여덟(글자가 빠진 번호).
const RD_KEY_DIGITS = `(${RD_KEY}(?:${RD_HEAD_OPEN}+${RD_TAIL_WORD})?[^\\p{L}\\p{N}⟦⟧]{0,5})(\\d{8})(?!\\d)`;
const RD_UPPER_RE = new RegExp(`^${RD_UPPER}{2}$`, 'u');
const candidateRe = () => new RegExp(RD_CANDIDATE, 'gu');
const afterLowerRe = () => new RegExp(RD_AFTER_LOWER, 'gu');
const keyDigitsRe = () => new RegExp(RD_KEY_DIGITS, 'giu');
const birthLike = (d) => { const m = Number(d.slice(2, 4)), day = Number(d.slice(4, 6)); return ((m >= 1 && m <= 12) || (m >= 21 && m <= 32)) && day >= 1 && day <= 31; };
/** 19 · 20으로 시작하는 올바른 YYYYMMDD(붙여 쓴 날짜)인가. */
export const dateLike = (d) => {
  if (!/^(?:19|20)\d{6}$/.test(d)) return false;
  const y = Number(d.slice(0, 4)), m = Number(d.slice(4, 6)), day = Number(d.slice(6, 8));
  return m >= 1 && m <= 12 && day >= 1 && day <= new Date(Date.UTC(y, m, 0)).getUTCDate();
};
const onlyDigits = (s) => s.replace(/\D/g, '');
const onlyLetters = (s) => s.replace(/[ .]/g, '');
// 글이 등록번호 낱말(또는 「дугаар」 한 낱말)과 글자 아닌 것으로 끝나는가. 등록번호 낱말과 뒷말 사이에는 빈칸 · 여는 괄호 · 따옴표만 받는다
// (「Registration: 2026-11-30」 / 「No: аб0103」은 값이 든 다른 칸이다). 「no · number」는 낱말 경계까지 본다(「Notes」는 아니다).
// 「дугаар」 한 낱말은 앞에 다른 낱말이 없거나 「миний」 같은 소유 대명사만 있을 때다(「Хүсэлтийн дугаар」 · 「Дипломын дугаар」는 다른 번호).
const RD_OWN_NUMBER = '(?:(?<=(?:^|[^\\p{L}])(?:миний|таны|чиний|түүний|бидний|манай)[\\p{Zs}]+)|(?<![\\p{L}][\\p{Zs}]*))дугаар(?:ын|ыг|аа)?';
const RD_NAMED_END = new RegExp(`(?:${RD_KEY}|${RD_OWN_NUMBER})(?:${RD_HEAD_OPEN}+${RD_TAIL_WORD})?[^\\p{L}]*$`, 'iu');
// 그 줄의 글자 둘 앞이 표제 뒷말 한 낱말과 글자 아닌 것뿐인가(윗줄 표제와 이어 읽을 수 있는가).
const NAMED_CONT = new RegExp(`^(?:${RD_HEAD_OPEN}*${RD_TAIL_WORD})?[^\\p{L}]*$`, 'iu');
const namedBefore = (head, above) => RD_NAMED_END.test(head) || (NAMED_CONT.test(head) && RD_NAMED_END.test(`${above} ${head}`));
// 줄 끝의 글자 둘. 낱말이 있을 때: 대소문자 모두, 기호 셋까지, 띄어 쓴 숫자 일곱 자까지.
const SPLIT_TAIL_NAMED = new RegExp(`${RD_BEFORE}(${RD_LETTER}{2})${RD_SEP}((?:\\d(?:[ \\u00A0\\p{Pd}]?\\d){0,6})?)([ \\u00A0]*)$`, 'u');
// 같은 줄 앞쪽에 등록번호 낱말이 있고 줄 끝이 글자 둘인 꼴.
// 낱말과 줄 끝 글자 둘 사이에 필드 경계(쉼표 · 쌍반점 · 세로줄)가 있으면 다른 칸이라 잇지 않는다(「Регистрийн дугаар: —, Сургалтын төлбөр нь」).
// 줄 끝 글자 둘 뒤에는 빈칸 · 쌍점 · 줄표만 받고, 질문 끝말(уу · үү · юу · вэ · бэ …)은 번호 글자가 아니다(「Регистрийн дугаар мөн үү?」).
const SPLIT_TAIL_KEYLINE = new RegExp(`${RD_KEY}[^,;|]*?${RD_BEFORE}(${RD_LETTER}{2})()([ \\u00A0:\\p{Pd})\\]]{0,3})$`, 'iu');
const QUESTION_END = /^(?:уу|үү|юу|юү|вэ|бэ)$/iu;
// 낱말이 없을 때: 대문자 둘이 숫자에 붙어 줄 끝, 글자 둘 + 빈칸 없는 기호 + 숫자뿐인 줄, 대문자 둘뿐인 줄(기호), 글자 둘뿐인 줄(빈칸 · 줄표).
const SPLIT_TAIL_BARE = new RegExp(`${RD_BEFORE}(${RD_UPPER}{2})(\\d{0,7})([ \\u00A0]*)$`, 'u');
const SPLIT_TAIL_ALONE_DIGITS = new RegExp(`^[^\\p{L}\\p{N}⟦⟧]{0,3}(${RD_LETTER}{2})${RD_SEP_GLUED}(\\d{1,7})([ \\u00A0]*)$`, 'u');
const SPLIT_TAIL_ALONE_UPPER = new RegExp(`^[^\\p{L}\\p{N}⟦⟧]{0,3}(${RD_UPPER}{2})()([^\\p{L}\\p{N}⟦⟧]{0,3})$`, 'u');
const SPLIT_TAIL_ALONE = new RegExp(`^[ \\u00A0]*(${RD_LETTER}{2})()([ \\u00A0\\p{Pd}]{0,3})$`, 'u');
const YEAR_LETTERS = /^он$/iu;
// 해 꼴 숫자 뒤에 빈칸과 해 낱말이 오고 그 뒤가 「:」(새 칸의 표제)가 아닌가.
const YEAR_PHRASE = /^[ \u00A0]+он(?:ы[гхн]?|д|оос|оор|той|тай)?(?![\p{L}])(?![ \u00A0]*[:：])/iu;
// 다음 줄의 숫자 조각. 낱말이 있으면 앞의 기호 셋까지와 띄어 쓴 숫자를 받는다.
const HEAD_BARE = /^([ \u00A0]*)(\d{1,8})(?!\d)/;
const HEAD_NAMED = /^([^\p{L}\p{N}⟦⟧]{0,3})(\d(?:[ \u00A0\p{Pd}]?\d){0,7})(?!\d)/u;
const hiddenAll = () => new RegExp(HIDDEN_SRC, 'gu');
/** 띄어 쓴 숫자 raw에서 앞의 n자리만 읽는다. n자리째 바로 뒤가 숫자이면(이어 쓴 숫자의 가운데) 자르지 않고 null, n자리보다 짧으면 그대로. */
const fitDigits = (raw, n) => {
  for (let k = 0, c = 0; k < raw.length; k++) if (/\d/.test(raw[k]) && ++c === n) return /\d/.test(raw[k + 1] ?? '') ? null : raw.slice(0, k + 1);
  return raw;
};
/** 가리기에 쓰는 줄: kept는 숨은 글자를 지우고(탭 · 세로 탭 · 쪽 넘김은 남김) 전각을 반각으로 바꾼 글, q는 그 탭들과 모든 가로 공백(U+00A0 · U+202F …)을
 * 빈칸으로 바꾼 같은 길이의 글. */
function maskView(line) {
  const kept = halfWidth(String(line).replace(hiddenAll(), (c) => (/[\t\v\f]/.test(c) ? c : '')));
  return { kept, q: kept.replace(/[\t\v\f\p{Zs}]/gu, ' '), changed: false };
}
/** v의 [s, e) 자리를 rep로 바꾼다(q와 kept 함께). */
function swapAt(v, s, e, rep) {
  v.q = v.q.slice(0, s) + rep + v.q.slice(e);
  v.kept = v.kept.slice(0, s) + rep + v.kept.slice(e);
  v.changed = true;
}
/** v.q에서 re를 앞에서부터 겹치지 않게 찾아, decide(m)가 [바꿀 자리의 시작 칸 수, 글]을 내면 그 자리를 바꾼다(null이면 그대로). */
function swapAll(v, re, decide) {
  const hits = [];
  for (const m of v.q.matchAll(re)) {
    const r = decide(m);
    if (r) hits.push([m.index + r[0], m.index + m[0].length, r[1]]);
  }
  for (const [s, e, rep] of [...hits].reverse()) swapAt(v, s, e, rep);
  return hits.length;
}
/** 번호를 찾아 hit(글자, 숫자, 원문 조각)로, 줄로 갈린 번호의 숫자 조각은 part(조각)로 바꾼다. 찾은 것이 없으면 줄을 그대로 돌려준다. */
function maskEach(lines, hit, part) {
  const views = lines.map(maskView);
  views.forEach((v, i) => {
    const above = i > 0 ? views[i - 1].q : '';
    const named = (at) => namedBefore(v.q.slice(0, at), above);
    const original = (m) => v.kept.slice(m.index, m.index + m[0].length);
    // 가릴 때마다 새 경계가 생길 수 있어(「АБ…​ВГ…​АБ…​ВГ…」) 새로 찾은 것이 없을 때까지 되풀이한다. 한 번에 하나 이상 가리므로 줄 길이를 넘지 않는다.
    for (let k = 0; k <= v.q.length; k++) {
      const found = swapAll(v, candidateRe(), (m) => {
        const [, letters, sep, digits] = m, l = onlyLetters(letters), d = onlyDigits(digits);
        const glued = l === letters && d === digits, isNamed = named(m.index);
        const take = () => [0, hit(l, d, original(m))];
        if (!isNamed && /[\t\v\f]/.test(v.kept.slice(m.index, m.index + letters.length + sep.length + 1))) return null;
        if (glued && !/\s/u.test(sep)) return take();
        if (glued && RD_UPPER_RE.test(l)) return isNamed || !dateLike(d) ? take() : null;
        return isNamed || (birthLike(d) && !dateLike(d)) ? take() : null;
      })
        + swapAll(v, afterLowerRe(), (m) => (birthLike(m[2]) ? [0, hit(m[1], m[2], original(m))] : null))
        // 글자 없는 숫자는 날짜 꼴이면 남긴다(「Registration 20250315–20250415」).
        // 글자 없는 숫자는 날짜 구간(줄표 · 물결 뒤에 날짜 하나 더)일 때만 남긴다(「Registration 20250315–20250415」). 「Регистрийн дугаар: 20250315」 ·
        // 「… 20250315 — баталгаажсан」은 가린다.
        + swapAll(v, keyDigitsRe(), (m) => (birthLike(m[2]) && !(dateLike(m[2]) && dateLike(/^[ \u00A0]*[\p{Pd}~][ \u00A0]*(\d{8})(?!\d)/u.exec(v.q.slice(m.index + m[0].length))?.[1] ?? ''))
          ? [m[1].length, hit('', m[2], m[2])] : null));
      if (!found) break;
    }
  });
  for (let i = 0; i + 1 < views.length; i++) {
    const v = views[i], here = v.q, above = i > 0 ? views[i - 1].q : '';
    let kind = 'named', tail = SPLIT_TAIL_NAMED.exec(here);
    if (!tail || !namedBefore(here.slice(0, tail.index), above)) {
      kind = 'keyline';
      tail = SPLIT_TAIL_KEYLINE.exec(here);
      if (tail && QUESTION_END.test(tail[1])) tail = null;
      if (!tail) {
        kind = 'bare';
        tail = SPLIT_TAIL_BARE.exec(here) || SPLIT_TAIL_ALONE_DIGITS.exec(here) || SPLIT_TAIL_ALONE_UPPER.exec(here) || SPLIT_TAIL_ALONE.exec(here);
      }
    }
    if (!tail || (kind === 'bare' && YEAR_LETTERS.test(tail[1]))) continue;
    const tailDigits = onlyDigits(tail[2]), need = 8 - tailDigits.length, pieces = [];
    let got = 0;
    // 다음 줄들의 숫자 조각. 낱말이 있으면 빈 줄을 건너뛰고 숫자뿐인 줄을 세 줄까지 잇는다.
    for (let j = i + 1, seen = 0; j < views.length && got < need; j++) {
      const q = views[j].q;
      if (!q.trim()) { if (kind !== 'bare') continue; break; }
      if (++seen > (kind === 'named' ? 3 : 1)) break;
      const m = (kind === 'named' ? HEAD_NAMED : HEAD_BARE).exec(q);
      // 낱말이 있을 때 띄어 쓴 숫자는 남은 자릿수만큼만 읽는다(뒤의 다른 숫자 칸 「1511 1500 төгрөг」을 붙이지 않게).
      const raw = !m ? null : kind === 'named' ? fitDigits(m[2], need - got) : m[2];
      if (!raw) break;
      const to = m[1].length + raw.length, digits = onlyDigits(raw);
      pieces.push({ j, from: m[1].length, to, digits });
      got += digits.length;
      if (got >= need || q.slice(to).trim()) break;
    }
    if (got !== need) continue;
    const all = tailDigits + pieces.map((p) => p.digits).join('');
    if (!birthLike(all)) continue;
    if (kind !== 'named' && dateLike(all)) continue;
    if (kind === 'bare') {
      const p = pieces[0];
      if (/^(?:19|20)\d{2}$/.test(p.digits) && YEAR_PHRASE.test(views[p.j].q.slice(p.to))) continue;
    }
    // 되돌릴 값은 원문에 쓴 그대로의 조각이다(「9603-1511」의 줄표).
    if (tailDigits) { const end = here.length - tail[3].length, at = end - tail[2].length; swapAt(v, at, end, part(v.kept.slice(at, end))); }
    for (const p of pieces) swapAt(views[p.j], p.from, p.to, part(views[p.j].kept.slice(p.from, p.to)));
  }
  return views.map((v, i) => (v.changed ? v.kept : String(lines[i])));
}
const TOKEN_RE = () => /⟦R(\d{1,3})⟧/g;
export const token = (n) => `⟦R${n}⟧`;
export const SERVER_TOKEN = token(0);
// 모양이 같은 라틴 글자를 키릴로 바꿔 같은 번호를 하나로 센다(Y는 Ү와 У 둘 다일 수 있어 У로 둔다).
const LATIN_TO_CYR = { A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х', Y: 'У' };
const canonRd = (letters, digits) => [...letters.toUpperCase()].map((c) => LATIN_TO_CYR[c] || c).join('') + digits;

/** 자리표 괄호(⟦ ⟧)는 원문에 있을 수 없다. 학생 글에 이미 있으면 보통 대괄호로 바꿔, 새로 붙인 자리표와 겹치거나 다른 줄의 번호로 되돌려지지 않게 한다. */
const plainBrackets = (line) => String(line).replace(/⟦/g, '[').replace(/⟧/g, ']');
/** 보내기 전에 등록번호를 ⟦R1⟧, ⟦R2⟧ … 로 바꾼다. 같은 번호는 같은 토큰이다. slots[n-1]이 원문에 적힌 그대로의 값이다. */
export function maskLines(lines) {
  const keys = [], slots = [];
  const masked = maskEach(lines.map(plainBrackets), (letters, digits, whole) => {
    const key = canonRd(letters, digits);
    let n = keys.indexOf(key) + 1;
    if (!n) { keys.push(key); slots.push(whole); n = keys.length; }
    return token(n);
  }, (piece) => { keys.push(null); slots.push(piece); return token(keys.length); });
  return { lines: masked, slots };
}
/** 서버의 다시 가리기: 앱이 놓친 번호를 ⟦R0⟧로 바꾼다. */
export const serverMask = (lines) => maskEach(lines, () => SERVER_TOKEN, () => SERVER_TOKEN);
/** 줄 안의 토큰 모음(정렬). */
export const tokensOf = (text) => [...String(text ?? '').matchAll(TOKEN_RE())].map((m) => m[0]).sort();
/** 모델 출력의 줄과 원문 줄의 토큰이 같은 차례로 같은가. 두 사람의 번호가 뒤바뀐 줄(「학생 ⟦R2⟧, 보호자 ⟦R1⟧」)은 되돌리지 않는다.
 * 옮기며 차례가 바뀐 줄도 되돌리지 않고 「가린 번호」로 보인다(지나치게 막는 쪽). */
const tokenRow = (text) => [...String(text ?? '').matchAll(TOKEN_RE())].map((m) => m[0]);
export const sameTokens = (a, b) => { const x = tokenRow(a), y = tokenRow(b); return x.length === y.length && x.every((t, i) => t === y[i]); };
/** 토큰을 원래 값으로 되돌린다. ⟦R0⟧과 모르는 번호는 hidden(화면 언어의 「가린 번호」)으로 둔다. */
export function restoreTokens(text, slots, hidden) {
  return String(text ?? '').replace(TOKEN_RE(), (whole, n) => {
    const i = Number(n) - 1;
    return i >= 0 && i < slots.length ? slots[i] : hidden;
  });
}

/* ── 숫자 대조 ── 원문의 몽골어 서수 · 로마 숫자를 숫자로 바꾼 뒤, 두 글의 숫자가 같은지 본다.
 * 약속(설계 검토 path-shapes-company-20261130): 알아보는 꼴에서는 바뀐 숫자를 놓치지 않는다. 글자만으로 못 가르는 꼴은 한계로 적고
 * 모델 대조(번역 초안의 역번역 대조, 물어보기의 VET_EDIT)에 맡긴다. 쓰는 곳마다 어느 쪽으로 틀릴지가 다르다.
 * - 번역 초안(`sameNumbers`, 서류): 다르면 줄에 경고만 붙는다. 지나치게 알리는 쪽을 받아들인다. 같은 숫자의 개수까지 본다.
 * - 물어보기(`digitSet` · `numberReadings`, 대화): 학생 글을 막는 곳이 있다. 막는 규칙은 ask-shape.mjs가 따로 정한다.
 * 꼴마다 읽는 값과 「놓침 없음 / 지나친 알림 / 한계」는 translate.test.mjs의 약속 표가 고정한다. */
const MN_UNIT_ORDINALS = [
  ['нэгдүгээр', 1], ['хоёрдугаар', 2], ['гуравдугаар', 3], ['дөрөвдүгээр', 4], ['тавдугаар', 5], ['зургаадугаар', 6], ['зургадугаар', 6],
  ['долоодугаар', 7], ['долдугаар', 7], ['наймдугаар', 8], ['есдүгээр', 9]
];
const MN_TENS = { арван: 10, хорин: 20, гучин: 30, дөчин: 40, тавин: 50, жаран: 60, далан: 70, наян: 80, ерэн: 90 };
const MN_TEN_ORDINALS = [['аравдугаар', 10], ['хорьдугаар', 20], ['гучдугаар', 30]];
const MN_COMPOUND_RE = new RegExp(`(${Object.keys(MN_TENS).join('|')})\\s+(${MN_UNIT_ORDINALS.map(([w]) => w).join('|')})`, 'gu');
const ROMAN = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10, XI: 11, XII: 12 };
const ROMAN_NAMES = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const ROMAN_ALT = 'XII|XI|IX|X|VIII|VII|VI|IV|V|III|II|I';
// 로마 숫자는 대문자만 센다. 앞에 라틴 · 키릴 글자나 숫자가 붙어 있으면, 뒤에 라틴 글자나 숫자가 붙어 있으면 로마 숫자가 아니다.
// 뒤의 한글 조사 · 키릴 어미는 막지 않는다(「TOPIK II에」, 「II-р」).
const ROMAN_RE = new RegExp(`(?<![\\p{Script=Latin}\\p{Script=Cyrillic}\\p{N}])(${ROMAN_ALT})(?![\\p{Script=Latin}\\p{N}])`, 'gu');
const ROMAN_WORD = new RegExp(`^(?:${ROMAN_ALT})$`);
// 로마 숫자 글자(\u2160~\u216B, \u2170~\u217B)는 라틴 글자로, 로마 숫자 첫 글자로 쓴 키릴 Х(「ХII анги」)는 라틴 X로 맞춘다.
const romanLetters = (s) => s.replace(/[\u2160-\u216B\u2170-\u217B]/g, (c) => ROMAN_NAMES[(c.charCodeAt(0) - 0x2160) % 16])
  .replace(/(?<![\p{L}\p{N}])Х(?=[IVX]{1,3}(?![\p{Script=Latin}\p{N}]))/gu, 'X')
  // 혼자 선 키릴 Х 뒤에 빈칸을 두고 학년 · 과정 낱말이 오면 10이다(「Х анги」 · 「Х ангид」 · 「Х-Р АНГИ」 = 10학년, 「Ханги」는 지명).
  .replace(/(?<![\p{L}\p{N}])Х(?=(?:-[рР])?\s+(?:[аА][нН][гГ][иИ]|[кК][уУ][рР][сС]))/gu, 'X');
// 혼자 선 「I」: 서류에서는 늘 숫자다(번역 원문은 몽골어 서류라 영어의 「나」가 나올 자리가 없다).
// 대화에서는 아래일 때만 숫자다. 그 밖(「I have」 · 「I've」 · 「what should I do」)은 영어의 「나」로 보고 세지 않는다.
// - 앞 낱말이 키릴 · 한글 · 숫자로 끝나거나, 대문자로만 된 라틴 낱말(TOPIK)이거나, 열쇠 낱말(level · grade …)이다.
// - 뒤 낱말이 키릴 · 한글 · 숫자로 시작하거나 다른 로마 숫자다.
// 앞 낱말은 문장을 넘어 보지 않는다(「… about TOPIK. I've …」). 뒤에 축약(I'm · I've · I'll · I'd)이 오면 서류에서도 「나」다.
const KEY_WORDS = new Set(['topik', 'level', 'grade', 'class', 'type', 'part', 'stage', 'year', 'semester', 'term', 'course']);
const CONTRACTION = /^['’](?:m|ve|ll|d)(?![\p{L}])/iu;
function talkNumeral(head, tail) {
  const prev = /([\p{L}\p{N}]+)[\s\-–:(]*$/u.exec(head)?.[1] || '';
  const next = /^[\s\-–.:)]*([\p{L}\p{N}]+)/u.exec(tail)?.[1] || '';
  if (/[\p{Script=Cyrillic}\p{Script=Hangul}\p{N}]$/u.test(prev) || /^[A-Z]{2,}$/.test(prev) || KEY_WORDS.has(prev.toLowerCase())) return true;
  return /^[\p{Script=Cyrillic}\p{Script=Hangul}\p{N}]/u.test(next) || ROMAN_WORD.test(next);
}
const pronounI = (head, tail, doc) => CONTRACTION.test(tail) || (!doc && !talkNumeral(head, tail));
const romanize = (s, doc) => s.replace(ROMAN_RE, (m, r, at, all) => (m === 'I' && pronounI(all.slice(0, at), all.slice(at + 1), doc) ? m : ` ${ROMAN[m]} `));
function numberize(text, doc) {
  let s = romanize(romanLetters(halfWidth(String(text ?? '').replace(TOKEN_RE(), ' '))), doc).toLowerCase();
  // 「хорин гуравдугаар」(스물셋째)처럼 십 단위 + 서수를 먼저 합친다. 그 밖의 수 낱말은 숫자 대조에서 보지 않는다.
  s = s.replace(MN_COMPOUND_RE, (m, tens, unit) => ` ${MN_TENS[tens] + MN_UNIT_ORDINALS.find(([w]) => w === unit)[1]} `);
  for (const [word, n] of [...MN_TEN_ORDINALS, ...MN_UNIT_ORDINALS]) s = s.split(word).join(` ${n} `);
  return s;
}
// 숫자 줄(점 · 쉼표로 이은 숫자)을 이 차례로 읽는다.
// 1. 점 · 쉼표가 없으면 앞 0을 지운 한 수.
// 2. 날짜 꼴(해.달[.날], 날.달.해)이면 조각마다 앞 0을 지운 수들(번역의 「2024년 6월 15일」과 같게).
// 3. 점과 쉼표가 섞였으면 천 단위 + 소수(「1,234.5」) 한 수, 아니면 쉼표에서 나눠 조각마다 다시 읽는다(「3.05,4.5」).
// 4. 쉼표만 있고 뒤 조각이 모두 세 자리면 천 단위로 이은 한 수(「1,000,000」).
// 5. 쉼표만 둘 넘게 있으면 목록(「85,90,95」).
// 6. 그 밖은 쓴 그대로 한 수: 쉼표를 점으로, 맨 앞 조각의 앞 0만 지운다. 소수부 끝 0은 지우지 않는다(3.00 ≠ 3.0 — 지나치게 알리는 쪽).
const noLead = (d) => d.replace(/^0+(?=\d)/, '');
const YMD = /^(?:19|20)\d{2}\.(?:0?[1-9]|1[0-2])(?:\.(?:0?[1-9]|[12]\d|3[01]))?$/;
const DMY = /^(?:0?[1-9]|[12]\d|3[01])\.(?:0?[1-9]|1[0-2])\.(?:19|20)\d{2}$/;
function readRun(run) {
  if (!/[.,]/.test(run)) return [noLead(run)];
  if (YMD.test(run) || DMY.test(run)) return run.split('.').map(noLead);
  if (run.includes('.') && run.includes(',')) {
    const m = /^(\d{1,3}(?:,\d{3})+)(\.\d+)$/.exec(run);
    return m ? [noLead(m[1].replace(/,/g, '')) + m[2]] : run.split(',').flatMap(readRun);
  }
  if (/^\d{1,3}(?:,\d{3})+$/.test(run)) return [noLead(run.replace(/,/g, ''))];
  const parts = run.split(/[.,]/);
  if (!run.includes('.') && parts.length > 2) return parts.map(noLead);
  return [[noLead(parts[0]), ...parts.slice(1)].join('.')];
}
// 서류에서는 수 앞의 빼기 부호도 센다(「−3.5」 ≠ 「+3.5」).
// - 빼기 기호 −(U+2212)는 늘 부호다(「зөрүү−3.5」, 「2026<탭>−3.5」).
// - 줄표 -는 바로 앞이 글자 · 숫자가 아닐 때(글 머리 · 빈칸 · 괄호 · 쌍점 …) 부호다(「D-2」 · 「2024-06」은 아니다). 다만 빈칸을 건너뛴 앞 글자가
//   숫자이면 범위로 본다(「3 - 5」, 「2026 -3.5」는 한계: 범위와 못 가른다).
// - 날짜 읽기가 지운 자리(DATE_GAP) 바로 뒤의 줄표 · 물결은 날짜 범위다(「2026.03.07-2026.03.09」, 「9월 10-11일」).
const SIGNED_RE = /(?<sign>−|(?<![\p{L}\p{N}])-)?(?<run>\d+(?:[.,]\d+)*)/gu;
const runsOf = (s, doc) => [...s.matchAll(SIGNED_RE)].flatMap((m) => {
  const head = s.slice(0, m.index);
  const range = new RegExp(`[${DATE_GAP}]\\s*$`).test(head) || (m.groups.sign === '-' && /\d[ \u00A0]*$/.test(head));
  const sign = m.groups.sign && !range ? '-' : '';
  return readRun(m.groups.run).map((n) => (doc && sign ? `-${n}` : n));
});
// 빈칸 · 작은따옴표로 묶은 천 단위(「5 000 000」, 「1'000」)는 이어 읽기를 하나 더 만든다. 따로 읽기와 이어 읽기 가운데 하나가 맞으면 같다.
const SPACED_THOUSANDS = /(?<![\d.,])\d{1,3}(?:[ \u00A0\u202F'’]\d{3})+(?![\d.,]|[ \u00A0\u202F'’]\d)/g;
/** 글의 숫자 읽기들: [따로 읽기] 또는 [따로 읽기, 이어 읽기]. doc이면 서류(혼자 선 I는 늘 숫자). */
export function numberReadings(text, { doc = false } = {}) { return readingsOfPlain(numberize(text, doc), doc); }
function readingsOfPlain(s, doc) {
  const joined = s.replace(SPACED_THOUSANDS, (m) => m.replace(/[ \u00A0\u202F'’]/g, ''));
  return joined === s ? [runsOf(s, doc)] : [runsOf(s, doc), runsOf(joined, doc)];
}
/** 대화 글의 숫자 모음(두 읽기를 합친 것). */
export function digitSet(text) {
  return new Set(numberReadings(text).flat());
}
const tally = (list) => list.reduce((m, d) => m.set(d, (m.get(d) || 0) + 1), new Map());
const sameTally = (x, y) => { const a = tally(x), b = tally(y); return a.size === b.size && [...a].every(([d, n]) => b.get(d) === n); };
/** 번역 초안의 줄: 원문과 초안의 숫자가 개수까지 같은가(두 읽기 가운데 같은 쪽끼리 하나가 맞으면 같다).
 * 양쪽에서 날짜를 읽었으면 달 · 날 목록이 같아야 하고(달 · 날이 바뀐 초안을 잡는다), 해와 남은 숫자를 맞댄다.
 * 한쪽만 날짜를 읽었으면 날짜를 빼지 않고 숫자 전체를 맞댄다. */
export function sameNumbers(source, draft) {
  const sa = numberize(source, true), sb = numberize(draft, true);
  const pa = dateParts(sa), pb = dateParts(sb), both = pa.dates.length > 0 && pb.dates.length > 0;
  if (both && [...pa.dates].sort().join(',') !== [...pb.dates].sort().join(',')) return false;
  const a = readingsOfPlain(both ? pa.rest : sa, true), b = readingsOfPlain(both ? pb.rest : sb, true);
  return sameTally(a[0], b[0]) || sameTally(a.at(-1), b.at(-1));
}

/* 날짜 읽기: 달 · 날(MM-DD) 목록. 숫자 모음만 보면 3월 7일과 7월 3일이 같아 보인다. 해는 남은 숫자로 맞댄다.
 * 번역 초안(서류)과 물어보기의 고친 줄 옮기기가 같은 읽기를 쓴다.
 * 2027-03-07 · 2027.3.7, 07.03.2027(날.달.해, 점만 — 빗금은 달 · 날 차례가 나라마다 달라 날짜로 읽지 않는다), 3월 7일,
 * 3-р сарын 7 · 3 сарын 7, March 7 · 7 March · Mar. 7 · Sept 7(영어 달 이름과 줄임). */
const pad2 = (n) => String(n).padStart(2, '0');
/** 날짜 읽기가 지운 자리. 숫자 · 글자 · 빈칸이 아닌 사설 영역 글자(U+E000)다. */
const DATE_GAP = '\uE000';
const MON_EN = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
const MON_KEYS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monIdx = (w) => MON_KEYS.indexOf(String(w).slice(0, 3).toLowerCase()) + 1;
/** 달 · 날을 글 순서 목록으로 읽고, 읽은 달 · 날 숫자를 지운 글을 함께 돌려준다(해는 남긴다). */
export function dateParts(text) {
  let s = String(text ?? '');
  const found = [];
  const add = (at, m, d) => { m = Number(m); d = Number(d); if (m >= 1 && m <= 12 && d >= 1 && d <= 31) { found.push({ at, v: `${pad2(m)}-${pad2(d)}` }); return true; } return false; };
  // 읽은 자리는 DATE_GAP으로 지운다(빈칸과 달리 그 뒤의 줄표를 빼기 부호로 읽지 않게, runsOf).
  const take = (re, pick) => { s = s.replace(re, (...g) => { const at = g.at(-2); return add(at, ...pick(g)) ? DATE_GAP.repeat(g[0].length) : g[0]; }); };
  take(/(?<=\d{4})[-./](\d{1,2})[-./](\d{1,2})(?!\d)/g, (g) => [g[1], g[2]]);
  take(/(?<![\d.])(\d{1,2})\.(\d{1,2})\.(?=(?:19|20)\d{2}(?!\d))/g, (g) => [g[2], g[1]]);
  take(/(?<!\d)(\d{1,2})\s*월\s*(\d{1,2})\s*일/g, (g) => [g[1], g[2]]);
  // 「9월 10~11일」 · 「9월 10-11일」은 시작 날을 날짜로, 끝 날은 남은 숫자로 둔다(「9 сарын 10–11」과 같게).
  take(/(?<!\d)(\d{1,2})\s*월\s*(\d{1,2})(?=\s*[~～–—-]\s*\d{1,2}\s*일)/g, (g) => [g[1], g[2]]);
  take(/(?<!\d)(\d{1,2})(?:\s*-?\s*р)?\s*сарын\s*(\d{1,2})(?!\d)/giu, (g) => [g[1], g[2]]);
  // 영어 날짜 뒤의 「, 2027」은 해로 떼어 따로 둔다(뒤의 「,500」과 한 수로 읽지 않게). 해는 남은 숫자로 맞댄다.
  s = s.replace(new RegExp(`\\b${MON_EN}(\\s+\\d{1,2}(?:st|nd|rd|th)?),\\s*((?:19|20)\\d{2})(?=[,\\s]|\\.(?!\\d)|$)`, 'gi'), (all, m, d, y) => `${m}${d} ${y} `);
  s = s.replace(new RegExp(`(?<!\\d)(\\d{1,2}(?:st|nd|rd|th)?(?:\\s+of)?\\s+${MON_EN})\\s+((?:19|20)\\d{2})(?=[,\\s]|\\.(?!\\d)|$)`, 'gi'), (all, dm, mm, y) => `${dm} ${y} `);
  take(new RegExp(`\\b${MON_EN}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d)`, 'gi'), (g) => [monIdx(g[1]), g[2]]);
  take(new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+of)?\\s+${MON_EN}(?![a-z])`, 'gi'), (g) => [monIdx(g[2]), g[1]]);
  return { dates: found.sort((p, q) => p.at - q.at).map((x) => x.v), rest: s };
}

/** 역번역 전에 초안에서 괄호 속 키릴 원문(이름 원문 같은)을 뺀다 — 제미나이가 베껴 이름이 「같음」으로 보이지 않게. */
export const stripOriginals = (text) => String(text ?? '').replace(/\s*[(（][^()（）]*\p{Script=Cyrillic}[^()（）]*[)）]/gu, '').trim();

/* ── 붙여 넣기 ── */
/** 붙여 넣은 글을 줄 배열로. 빈 줄은 뺀다. 한도를 넘거나 몽골어가 아니면 { error }(던지지 않는다 — 화면이 안내한다). */
export function splitPasted(text) {
  const raw = String(text ?? '').normalize('NFC').replace(/\r\n?/g, '\n');
  // 탭 · 세로 탭 · 쪽 넘김은 칸 사이 빈칸이다(성적표 표를 복사하면 칸이 탭으로 온다). 지우면 「72」와 「96」이 「7296」으로 붙는다.
  // 숨은 글자를 지운 뒤 다시 NFC로 맞춘다(글자와 결합 부호 사이에 폭 없는 글자가 끼어 있던 PDF 글).
  // 전각 숫자 · 라틴 글자는 반각으로 바꾼다(가리기와 숫자 대조가 같은 꼴을 보게).
  const lines = raw.split('\n').map((l) => halfWidth(cellSpaces(l).replace(hiddenAll(), '')).replace(/\s+/g, ' ').trim().normalize('NFC')).filter(Boolean);
  if (!lines.length) return { error: 'empty', lines: [] };
  if (lines.length > MAX_LINES) return { error: 'lines', lines };
  // 길이와 언어는 서버가 받는 꼴(등록번호를 가린 줄)로 잰다. 여기서 통과한 글이 서버에서 400이 되지 않게.
  const sent = maskLines(lines).lines;
  if (sent.some((l) => chars(l) > MAX_LINE_CHARS)) return { error: 'line', lines };
  const total = sent.reduce((n, l) => n + chars(l), 0);
  if (total > MAX_TOTAL_CHARS) return { error: 'total', lines };
  if (total < MIN_TOTAL_CHARS) return { error: 'short', lines };
  if (!mongolianEnough(sent)) return { error: 'language', lines };
  return { error: null, lines };
}
/** 글자(토큰 밖) 가운데 키릴의 몫이 40% 이상인가. 번역 창구를 일반 모델 창구로 쓰는 것을 줄인다. */
export function mongolianEnough(lines) {
  const text = lines.join(' ').replace(TOKEN_RE(), ' ');
  const letters = text.match(/\p{L}/gu) || [];
  const cyr = text.match(/\p{Script=Cyrillic}/gu) || [];
  return letters.length > 0 && cyr.length / letters.length >= MIN_CYRILLIC_SHARE;
}

/* ── 요청 몸 ── 앱은 보내기 전에, 서버는 받은 뒤에 같은 함수로 본다. 정한 꼴과 다르면 code를 단 오류를 던진다. */
export function checkLines(lines, bad) {
  if (!Array.isArray(lines) || !lines.length || lines.length > MAX_LINES) bad();
  let total = 0;
  for (const line of lines) {
    if (typeof line !== 'string' || !line || line !== line.trim() || line !== line.normalize('NFC') || line !== halfWidth(line) || /\s{2,}|\n/.test(line) || hasHidden(line)) bad();
    const n = chars(line);
    if (n > MAX_LINE_CHARS) bad();
    total += n;
  }
  if (total > MAX_TOTAL_CHARS || total < MIN_TOTAL_CHARS) bad();
}
export function validateTranslateRequest(body) {
  const bad = () => { throw fault('INVALID_TRANSLATE_REQUEST'); };
  const check = plain(body) && body.action === 'check';
  if (!exactKeys(body, check ? ['action', 'request_id', 'kind', 'lines', 'drafts', 'consent'] : ['action', 'request_id', 'kind', 'lines', 'consent'])) bad();
  if (!['translate', 'check'].includes(body.action)) bad();
  if (typeof body.request_id !== 'string' || !UUID_RE.test(body.request_id)) bad();
  if (!TRANSLATE_KINDS.includes(body.kind)) bad();
  const c = body.consent;
  if (!exactKeys(c, ['v', 'age', 'guardian', 'lang']) || c.v !== TRANSLATE_CONSENT_VERSION || !TRANSLATE_AGES.includes(c.age)
    || c.guardian !== (c.age === 'teen') || !TRANSLATE_LANGS.includes(c.lang)) bad();
  checkLines(body.lines, bad);
  if (!mongolianEnough(body.lines)) throw fault('NOT_MONGOLIAN');
  if (check) {
    if (!Array.isArray(body.drafts) || body.drafts.length !== body.lines.length) bad();
    for (const d of body.drafts) if (typeof d !== 'string' || !d.trim() || chars(d) > MAX_OUT_CHARS || hasHidden(d) || /\n/.test(d)) bad();
  }
  return { action: body.action, request_id: body.request_id.toLowerCase(), kind: body.kind, lines: [...body.lines],
    ...(check ? { drafts: [...body.drafts] } : {}), consent: { v: c.v, age: c.age, guardian: c.guardian, lang: c.lang } };
}

/* ── 모델 출력 ── 서버가 모델의 구조화 출력을 검사한다. 어긋나면 null(고쳐 부르지 않고 실패로 닫는다). */
// 길이 상한: 몽골어 → 한국어는 원문의 4배(최소 40자), 한국어 → 몽골어 역번역은 초안의 8배(최소 80자. 한글 한 자가 키릴 몇 자로 늘어난다).
const outLimit = (source) => Math.min(MAX_OUT_CHARS, Math.max(40, chars(source) * 4));
const backLimit = (draft) => Math.min(MAX_OUT_CHARS, Math.max(80, chars(draft) * 8));
function sameIndexes(list, n) { return Array.isArray(list) && list.length === n && list.every((l, i) => plain(l) && l.i === i); }
export function checkTranslationOutput(out, sources) {
  if (!plain(out) || !sameIndexes(out.lines, sources.length)) return null;
  const lines = [];
  for (const [i, l] of out.lines.entries()) {
    if (!exactKeys(l, ['i', 'ko', 'flag']) || typeof l.ko !== 'string') return null;
    const ko = cellSpaces(l.ko).trim();
    if (!ko || chars(ko) > outLimit(sources[i]) || /\n/.test(ko) || hasHidden(ko) || !FLAGS.includes(l.flag)) return null;
    lines.push({ i, ko, flag: l.flag });
  }
  return lines;
}
export function checkBackOutput(out, drafts) {
  if (!plain(out) || !sameIndexes(out.lines, drafts.length)) return null;
  const lines = [];
  for (const [i, l] of out.lines.entries()) {
    if (!exactKeys(l, ['i', 'mn']) || typeof l.mn !== 'string') return null;
    const mn = cellSpaces(l.mn).trim();
    if (!mn || chars(mn) > backLimit(drafts[i]) || /\n/.test(mn) || hasHidden(mn)) return null;
    lines.push({ i, mn });
  }
  return lines;
}
export function checkCompareOutput(out, n) {
  if (!plain(out) || !sameIndexes(out.lines, n)) return null;
  const lines = [];
  for (const [i, l] of out.lines.entries()) {
    if (!exactKeys(l, ['i', 'verdict', 'reason']) || !VERDICTS.includes(l.verdict) || !REASONS.includes(l.reason)) return null;
    lines.push({ i, verdict: l.verdict, reason: l.verdict === 'same' ? 'none' : l.reason });
  }
  return lines;
}

/* ── 답 ── 앱이 받은 뒤에 본다. status가 done이 아니면 lines는 빈 배열이다. */
function replyHead(data, action, bad) {
  if (!plain(data) || data.ok !== true || data.scope !== 'synk-path' || data.action !== action || typeof data.prompt !== 'string' || !STATUSES.includes(data.status)
    || !(data.remaining === null || (Number.isSafeInteger(data.remaining) && data.remaining >= 0)) || !Array.isArray(data.lines)) bad();
  if (data.status !== 'done' && data.lines.length) bad();
}
export function validateTranslateReply(data, count) {
  const bad = () => { throw fault('INVALID_TRANSLATE_REPLY'); };
  replyHead(data, 'translate', bad);
  if (data.status === 'done' && data.lines.length !== count) bad();
  const lines = data.lines.map((l, i) => {
    if (!exactKeys(l, ['i', 'ko', 'flag']) || l.i !== i || typeof l.ko !== 'string' || !l.ko || chars(l.ko) > MAX_OUT_CHARS || !FLAGS.includes(l.flag)) bad();
    return { i, ko: l.ko, flag: l.flag };
  });
  return { status: data.status, remaining: data.remaining, prompt: data.prompt, lines };
}
export function validateCheckReply(data, count) {
  const bad = () => { throw fault('INVALID_TRANSLATE_REPLY'); };
  replyHead(data, 'check', bad);
  if (data.status === 'done' && (data.lines.length !== count || typeof data.compared !== 'boolean')) bad();
  const compared = data.status === 'done' && data.compared === true;
  const lines = data.lines.map((l, i) => {
    if (!exactKeys(l, ['i', 'back', 'verdict', 'reason']) || l.i !== i || typeof l.back !== 'string' || !l.back || chars(l.back) > MAX_OUT_CHARS
      || !VERDICTS.includes(l.verdict) || !REASONS.includes(l.reason)) bad();
    // 대조를 못 한 답의 줄 판정(unsure)은 화면에 걸린 줄로 세지 않는다.
    return { i, back: l.back, verdict: compared ? l.verdict : 'same', reason: compared ? l.reason : 'none' };
  });
  return { status: data.status, remaining: data.remaining, prompt: data.prompt, compared, lines };
}

/**
 * 화면에 보일 줄. source는 보낸(가린) 원문 줄, drafts는 번역 답의 줄, checks는 대조 답의 줄(없으면 null), slots는 maskLines의 값.
 * 까닭: numbers(숫자가 다름) · id(등록번호 토큰이 어긋나 되돌리지 않음) · name · term(번역 모델 표시) · differs · unsure(대조).
 */
export function draftRows(source, drafts, checks, slots, hidden) {
  return drafts.map((d, i) => {
    const idOk = sameTokens(source[i], d.ko);
    const reasons = [];
    if (!idOk) reasons.push('id');
    if (!sameNumbers(source[i], d.ko)) reasons.push('numbers');
    if (d.flag === 'name') reasons.push('name');
    else if (d.flag !== 'none') reasons.push('term');
    const c = checks ? checks[i] : null;
    if (c && c.verdict !== 'same') reasons.push(c.verdict);
    return {
      i, source: restoreTokens(source[i], slots, hidden),
      ko: idOk ? restoreTokens(d.ko, slots, hidden) : restoreTokens(d.ko, [], hidden),
      back: c ? restoreTokens(c.back, sameTokens(source[i], c.back) ? slots : [], hidden) : null,
      flag: d.flag, verdict: c ? c.verdict : null, reason: c ? c.reason : null, reasons
    };
  });
}
