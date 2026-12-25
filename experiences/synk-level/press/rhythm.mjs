// 되살리기 물음의 차례를 섞어 손짓의 리듬을 만든다(순수 셈). 뜻 고르기 여덟, 빈칸 여덟, 쓰기 여덟이 줄줄이 이어지면 손이 심심해진다.
// 같은 꼴은 되도록 둘까지만 이어지고, 같은 말의 물음은 쉬운 꼴(뜻)부터 어려운 꼴(쓰기)로 멀찍이 떨어져 나온다. 같은 물음 모음이면 언제나 같은 차례다.
const RANK = { mean: 0, pick: 1, type: 2 }, TRIES = 15000;
const wordOf = (s) => `${s.q.id.slice(0, 3)}/${s.q.item ?? s.q.id}`, rank = (s) => RANK[s.q.kind];
/** 물음의 id들에서 나온 씨앗으로 늘 같은 수를 낸다 */
function dice(text) { let a = 0x811c9dc5; for (const c of text) a = Math.imul(a ^ c.codePointAt(0), 0x01000193); return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** 놓인 차례가 얼마나 거슬리는가. 작을수록 좋다. ranks와 words는 자리마다의 꼴과 말의 번호 */
function strain(ranks, words, many) {
  let bad = 0, run = 0; const at = new Int8Array(many).fill(-1), last = new Int8Array(many), n = ranks.length;
  for (let i = 0; i < n; i += 1) {
    const r = ranks[i], w = words[i]; run = i && r === ranks[i - 1] ? run + 1 : 1; if (run > 2) bad += 6 * (run - 2);
    if (at[w] >= 0) { if (r < last[w]) bad += 60 + 6 * (last[w] - r) * n; const gap = i - at[w]; if (gap < 3) bad += 24; else if (gap < 6) bad += 2 * (6 - gap); }
    at[w] = i; last[w] = r; bad += r === 0 ? i / n * .16 : r === 2 ? (1 - i / n) * .16 : 0; // 쉬운 꼴은 조금 앞에, 쓰기는 조금 뒤에
  }
  return bad + (ranks[0] === 1 ? 0 : 1.6) + (ranks[n - 1] === 2 ? 0 : 1.6); // 빈칸 고르기가 문을 열고 쓰기가 닫는다
}
export function mixed(steps) {
  if (steps.length < 9 || !steps.every((s) => s.recall && s.q.kind in RANK)) return steps;
  const roll = dice(steps.map((s) => s.q.id).join()), names = [...new Set(steps.map(wordOf))], n = steps.length, order = steps.map((_, i) => i), ranks = Int8Array.from(steps, rank), words = Int8Array.from(steps, (s) => names.indexOf(wordOf(s)));
  const swap = (a, b) => { for (const list of [order, ranks, words]) { const x = list[a]; list[a] = list[b]; list[b] = x; } };
  let now = strain(ranks, words, names.length), least = now, best = [...order];
  // 두 자리를 바꿔 보고 나아지면 둔다. 처음에는 조금 나빠지는 것도 받아 막다른 길에서 빠져나온다
  for (let t = 0; t < TRIES; t += 1) {
    const a = Math.floor(roll() * n), b = Math.floor(roll() * n), heat = 9 * (1 - (t % (TRIES / 3)) / (TRIES / 3)) ** 2 + .02; if (a === b) continue; // 세 번 달구었다 식힌다
    swap(a, b); const next = strain(ranks, words, names.length);
    if (next <= now || roll() < Math.exp((now - next) / heat)) { now = next; if (now < least) { least = now; best = [...order]; } } else swap(a, b);
  }
  return best.map((i) => steps[i]);
}
