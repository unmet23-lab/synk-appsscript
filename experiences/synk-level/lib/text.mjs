// 풀이를 문장으로 나누고, 읽은 글에서 답의 근거가 되는 토막을 짚는다(순수 셈).
const OPEN = '「(“‘«', SHUT = '」)”’»';
const LETTER = /[\p{sc=Latin}\p{sc=Cyrillic}]/u;
/** 글을 문장으로 나눈다. 「」, 괄호, 따옴표 안의 마침표에서는 나누지 않는다. 로마자나 키릴 낱말 안의 ’(it’s)는 닫는 따옴표로 보지 않는다. 한글은 ’ 뒤에 조사가 바로 붙는다(‘늦어서’로) */
export function sentencesIn(text) {
  const out = [];
  let from = 0, deep = 0, quote = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (OPEN.includes(c)) deep += 1;
    else if (SHUT.includes(c)) { if (c !== '’' || !LETTER.test(text[i - 1] ?? '') || !LETTER.test(text[i + 1] ?? '')) deep = Math.max(0, deep - 1); }
    else if (c === '"') quote = !quote;
    else if ('.?!'.includes(c) && !deep && !quote && /\s/.test(text[i + 1] ?? '')) { out.push(text.slice(from, i + 1).trim()); from = i + 1; }
  }
  const rest = text.slice(from).trim();
  if (rest) out.push(rest);
  return out;
}
/**
 * 부호 뒤의 빈칸에서 글을 나눈다. 부호는 앞 토막에 남는다. mark는 부호를 괄호로 묶은 정규식이다(/([.?!])\s+/g).
 * 뒤돌아보는 정규식 하나로 될 일이지만, iOS 16.4보다 낮은 사파리는 그 글자만 보고도 앱 전체를 멈춰 빈 화면을 남긴다. 그래서 이 앱에서는 쓰지 않는다(tools/build-synk-level.mjs가 막는다)
 */
export const splitAfter = (text, mark) => text.replace(mark, '$1\0').split('\0');
/** 시험지의 빈 괄호를 말이 들어갈 만큼 벌린다. 원고에 빈칸이 여럿 있어도 화면은 하나로 줄여 버린다. 물음 글이 따로 없는 문항이면 그대로 돌려준다 */
export const openBlanks = (text) => text?.replace(/\([ \u00a0]+\)/g, `(${'\u00a0'.repeat(9)})`);
/** 원고의 「」 안이 낱말이나 문형인가(문장을 통째로 옮긴 것이 아닌가). 짧아도 마침표나 물음표로 끝나면 문장이다. 줄 갈림을 막는 보이지 않는 글자는 세지 않는다 */
export const isTerm = (word) => [...word.replaceAll('\u2060', '')].length <= 18 && !/[.?!]$/.test(word);
/** 원고의 「」를 화면의 따옴표로 바꾼다. 낱말이나 문형은 ‘ ’, 문장을 통째로 옮긴 것은 “ ” */
export const quoted = (text) => text.replace(/「([^」]*)」/g, (_, word) => (isTerm(word) ? `‘${word}’` : `“${word}”`));
/**
 * 답한 뒤에 보일 까닭. no는 보기마다의 까닭(그 말의 글)이고 'why'는 풀이의 둘째 문장부터가 그 보기의 까닭이라는 뜻이다.
 * 답: { first: 답이 맞는 까닭, then: 이어지는 풀이, mine: 내가 고른 보기의 까닭 }. 틀린 답은 저마다 까닭이 하나씩만 서게 한다
 */
export function reasonsOf(why, no = null, pick = null) {
  const [first, ...rest] = sentencesIn(why), own = pick === null ? null : no?.[pick] ?? null;
  return { first, then: own && no.includes('why') ? [] : rest, mine: own === 'why' ? rest.join(' ') : own };
}
/** 글을 [토막, 짚은 곳인지]로 나눈다. spans는 [시작, 끝]이고 앞의 것과 겹치면 건너뛴다 */
export function cut(text, spans = []) {
  const out = [];
  let at = 0;
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    if (from < at) continue;
    if (from > at) out.push([text.slice(at, from), false]);
    out.push([text.slice(from, to), true]);
    at = to;
  }
  if (at < text.length) out.push([text.slice(at), false]);
  return out;
}
/** 「50%로」처럼 %에 말이 붙은 토막의 자리. %와 한글 사이에서는 줄이 갈린다. 빈칸 없이 길게 쓴 글까지 묶으면 칸을 넘치니 열여섯 자까지만 본다 */
export const knotsIn = (text) => [...text.matchAll(/\S*\d%[가-힣]\S*|(?:^|\s)((?:한|두|세|네|몇) (?:사람|명|가지|개|번|곳|건|잔|시|주)[가-힣]*)/g)]
  .map((m) => [m.index + m[0].length - (m[1] ?? m[0]).length, m.index + m[0].length]).filter(([from, to]) => to - from <= 16);
/** 근거의 자리들. proofs는 글에 그대로 있는 토막들이고, 이 글에 없는 것은 건너뛴다 */
const placesOf = (text, proofs) => proofs.map((p) => [text.indexOf(p), text.indexOf(p) + p.length]).filter(([at]) => at >= 0);
/** 글을 차례대로 나눈다. 근거가 든 문장은 [[토막, 근거인지]…]이고, 그 밖의 글은 글자열 그대로다 */
export function nearOf(text, proofs = []) {
  const spans = placesOf(text, proofs), out = [];
  let at = 0, done = 0;
  for (const x of sentencesIn(text)) {
    const from = text.indexOf(x, at), to = at = from + x.length, held = spans.filter(([a, b]) => a < to && b > from);
    if (!held.length) continue;
    if (from > done) out.push(text.slice(done, from));
    out.push(cut(x, held.map(([a, b]) => [Math.max(a, from) - from, Math.min(b, to) - from])));
    done = to;
  }
  return done < text.length ? [...out, text.slice(done)] : out;
}
/** 짚은 말에 빈칸 없이 붙은 앞뒤 글자(따옴표, 조사, 마침표)를 그 말과 한 덩어리로 묶는다. 줄이 그 사이에서 갈리면 다음 줄이 「’로」로 시작한다. parts는 [토막, 짚은 곳인지]이고, 답은 글자열과 [앞, 짚은 말, 뒤]의 차례다 */
export function bundled(parts) {
  const out = [];
  let lead = '';
  parts.forEach(([part, on], i) => {
    if (on) { out.push([lead, part, '']); lead = ''; return; }
    let rest = part;
    if (parts[i - 1]?.[1]) { const [tail] = /^[^ ]*/.exec(rest); out.at(-1)[2] = tail; rest = rest.slice(tail.length); }
    if (parts[i + 1]?.[1]) { [lead] = /[^ ]*$/.exec(rest); rest = rest.slice(0, rest.length - lead.length); }
    if (rest) out.push(rest);
  });
  return out;
}
/** 답한 뒤에 크게 세울 문장: 근거가 든 문장들. 이 글에 근거가 없으면 빈 배열이다 */
export const citesOf = (text, proofs) => nearOf(text, proofs).filter(Array.isArray);
