// 학생이 쓴 글에서 기계가 확실히 알 수 있는 것만 본다(순수 셈): 글자 수, 꼭 들어갈 말, 문장 끝의 말투.
// 맞고 틀림은 매기지 않는다. 못 찾은 것은 「안 보여요」이지 「틀렸어요」가 아니다.
import { splitAfter } from './text.mjs';

const squeeze = (text) => String(text ?? '').normalize('NFC').replace(/\s+/g, '');
/** 글자 수. 토픽 답안지처럼 띄어쓰기를 한 칸으로 센다 */
export const lengthOf = (text) => [...String(text ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()].length;

/** 문장으로 나눈다. 소수점(4.5)과 줄 가운데의 점은 끝으로 보지 않는다 */
export const sentencesOf = (text) => splitAfter(String(text ?? '').normalize('NFC'), /([.!?…])\s+/gu).flatMap((s) => s.split(/\n+/)).map((s) => s.trim()).filter(Boolean);

const LETS = 'ᆸ시다'.normalize('NFD');                              // 「합시다, 만듭시다」의 끝소리
/** 문장 끝의 말투: yo 해요체, nida 합니다체, da 글에 쓰는 -다체. 이름으로 끝나거나 알 수 없으면 null */
export function endingOf(sentence) {
  const s = squeeze(sentence).replace(/[.!?…~)」”’"']+$/u, '');
  if ((/(니다|니까|시오)$/u.test(s) && !/아니다$/u.test(s)) || s.normalize('NFD').endsWith(LETS)) return 'nida';   // 「아니다」는 -다체다
  if (/[요죠]$/u.test(s)) return 'yo';
  return /다$/u.test(s) ? 'da' : null;
}

const STOP = /[.,!?…~)」”’"']+$/u;
const wordsOf = (all) => [...all.matchAll(/\S+/gu)].map((m) => [m.index, m.index + m[0].length, m[0]]);
/** 문장의 자리: [시작, 끝, 마지막 낱말이 시작하는 곳]의 배열 */
export function linesOf(text) {
  const all = String(text ?? ''), words = wordsOf(all), out = [];
  let from = words[0]?.[0];
  words.forEach(([start, to, w], i) => {
    if (!/[.!?…]$/u.test(w) && i < words.length - 1 && !/\n/.test(all.slice(to, words[i + 1][0]))) return;
    out.push([from, to, start]); from = words[i + 1]?.[0];
  });
  return out;
}
/**
 * 스스로 확인할 물음 하나가 글에서 보라는 곳. 답: [시작, 끝]의 배열(없으면 빈 배열).
 * see: 'first' 첫 문장 · 'last' 마지막 문장 · 'ends' 문장마다 마지막 낱말 · [번호] must의 그 말 · ['낱말', '~고', '칸이 있'] 그 말이 든 낱말, ~는 그것으로 끝나는 낱말, 빈칸이 들었으면 그 말로 시작해 낱말이 끝나는 데까지(칸이 있는, 칸이 있어서)
 */
export function spotsOf(text, see, { must = [] } = {}) {
  const all = String(text ?? ''), words = wordsOf(all), trim = ([from, to, w]) => [from, to - (STOP.exec(w)?.[0].length ?? 0)];
  if (!see || !words.length) return [];
  if (see === 'first' || see === 'last' || see === 'ends') {
    const lines = linesOf(all);
    return see === 'ends' ? lines.map(([, to, last]) => [last, to]) : [lines.at(see === 'first' ? 0 : -1).slice(0, 2)];
  }
  // 띄어쓰기가 달라도 찾는다: 빈칸을 뺀 글에서 찾아 그 말만 짚는다(「6건이었다」에서는 6건)
  const place = Array.from({ length: all.length }, (_, i) => i).filter((i) => !/\s/.test(all[i])), bare = place.map((i) => all[i]).join(''), out = [];
  const find = (word) => { const w = squeeze(word), at = bare.indexOf(w); if (at >= 0) out.push([place[at], place[at + w.length - 1] + 1]); return at >= 0; };
  for (const x of see) {
    if (typeof x === 'number') must[x]?.any.some(find);
    else if (x.startsWith('~')) words.map(trim).filter(([from, to]) => to - from > 1 && all.slice(from, to).endsWith(x.slice(1))).forEach((w) => out.push(w));
    else if (/\s/.test(x)) { if (find(x)) { const at = out.at(-1), last = words.find(([from, to]) => from < at[1] && at[1] <= to); at[1] = Math.max(at[1], trim(last)[1]); } }
    else {
      // 한 글자 말은 낱말의 처음이나 수 바로 뒤에서만 찾는다. 「위」가 「1위였다」는 짚고 「샌드위치가」는 짚지 않는다
      const one = /^\p{L}$/u.test(x) ? new RegExp(`(^|[^\\p{L}])${x}`, 'u') : null;
      for (const w of words) if (one ? one.test(w[2]) : w[2].includes(x)) out.push(trim(w));
    }
  }
  return out;
}

/** 앞 문장을 이어받는 말. 이 말로 시작하는 문장은 앞 문장 없이 읽으면 뜻이 달라진다 */
const LEANS = /^([그이](래서|리고|러|런|렇|에|는|것|와|로|처럼|때|후| )|하지만|반면|따라서|또|왜냐하면|한편)/u;
/**
 * 물음이 글의 한 대목만 보라고 할 때 그 대목: { from, to, near: 짚은 말이 든 문장의 [시작, 끝] }. 볼 곳이 없거나 문장이 절반 넘게 걸리면 null이고 글을 다 보인다.
 * 대목은 끊지 않는다. 사이의 문장을 빼면 「그래서」가 엉뚱한 문장을 이어받는다. 첫 문장이 이어받는 말로 시작하면 그 앞 문장부터 보인다
 */
export function passageOf(text, spots) {
  const lines = linesOf(text), hit = lines.map(([a, b]) => spots.some(([from, to]) => from >= a && to <= b)), near = lines.filter((_, i) => hit[i]).map(([a, b]) => [a, b]);
  if (!near.length || near.length * 2 > lines.length) return null;
  const first = hit.indexOf(true), head = first && LEANS.test(text.slice(near[0][0])) ? first - 1 : first;
  return { from: lines[head][0], to: near.at(-1)[1], near };
}

/**
 * task: { least, most, ending, must: [{ any: ['30개', '서른 개'] }] }. 없는 칸은 보지 않는다.
 * 답: { length: { n, ok }, must: [참 또는 거짓], ending: { ok, odd: [말투가 다른 문장] } }
 */
export function look(text, { least = 0, most = Infinity, ending = null, must = [] } = {}) {
  const n = lengthOf(text), bare = squeeze(text);
  const odd = ending ? sentencesOf(text).filter((s) => { const e = endingOf(s); return e !== null && e !== ending; }) : [];
  return {
    length: { n, ok: n >= least && n <= most },
    must: must.map(({ any }) => any.some((word) => bare.includes(squeeze(word)))),
    ending: { ok: odd.length === 0, odd },
  };
}
