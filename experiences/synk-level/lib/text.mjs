// 풀이를 문장으로 나누고, 읽은 글에서 답의 근거가 되는 토막을 짚는다(순수 셈).
const OPEN = '「(“‘«', SHUT = '」)”’»';
/** 글을 문장으로 나눈다. 「」, 괄호, 따옴표 안의 마침표에서는 나누지 않는다. 낱말 안의 ’(it’s)는 닫는 따옴표로 보지 않는다 */
export function sentencesIn(text) {
  const out = [];
  let from = 0, deep = 0, quote = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (OPEN.includes(c)) deep += 1;
    else if (SHUT.includes(c)) { if (c !== '’' || !/\p{L}/u.test(text[i + 1] ?? '')) deep = Math.max(0, deep - 1); }
    else if (c === '"') quote = !quote;
    else if ('.?!'.includes(c) && !deep && !quote && /\s/.test(text[i + 1] ?? '')) { out.push(text.slice(from, i + 1).trim()); from = i + 1; }
  }
  const rest = text.slice(from).trim();
  if (rest) out.push(rest);
  return out;
}
/** 원고의 「」 안이 낱말이나 문형인가(문장을 통째로 옮긴 긴 것이 아닌가). 줄 갈림을 막는 보이지 않는 글자는 세지 않는다 */
export const isTerm = (word) => [...word.replaceAll('\u2060', '')].length <= 18;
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
/** 글을 [토막, 근거인지]로 나눈다. proofs는 글에 그대로 있는 토막들이고, 이 글에 없는 것은 건너뛴다 */
const placesOf = (text, proofs) => proofs.map((p) => [text.indexOf(p), text.indexOf(p) + p.length]).filter(([at]) => at >= 0);
export const lit = (text, proofs = []) => cut(text, placesOf(text, proofs));
/**
 * 답한 뒤에 크게 세울 문장: 근거가 든 문장과 그 바로 앞뒤 한 문장. 이 글에 근거가 없으면 null이다.
 * 답: 차례대로 [{ on: 근거가 든 문장인지, parts: [[토막, 근거인지]] }]. 이어진 문장은 한 덩이로 잇는다
 */
export function citesOf(text, proofs = []) {
  const spans = placesOf(text, proofs), meets = ([a, b], [from, to]) => a < to && b > from, out = [];
  if (!spans.length) return null;
  let at = 0;
  const all = sentencesIn(text).map((x) => { const from = text.indexOf(x, at); at = from + x.length; return [from, at]; }), held = all.map((x) => spans.some((p) => meets(p, x)));
  all.forEach((x, i) => {
    if (!held[i] && !held[i - 1] && !held[i + 1]) return;
    const last = out.at(-1);
    if (last?.i === i - 1 && last.on === held[i]) { last.to = x[1]; last.i = i; } else out.push({ on: held[i], from: x[0], to: x[1], i });
  });
  return out.map(({ on, from, to }) => ({ on, parts: cut(text.slice(from, to), spans.filter((p) => meets(p, [from, to])).map(([a, b]) => [Math.max(a, from) - from, Math.min(b, to) - from])) }));
}
