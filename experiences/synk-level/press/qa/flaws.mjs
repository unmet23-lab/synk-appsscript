// 지금 화면의 흠을 세는 셈. 쪽 안에서 돈다(page.evaluate에 그대로 넘긴다). sweep.mjs와 after.mjs가 함께 쓴다
export function flawsOf() {
  const s = press.paper.now, box = s.querySelector('.in, .lines'), edge = press.stage.st.goal, flaws = [], step = press.steps()[press.at()];
  if (box && !/s-(read|write|wall|essay|models|fix)/.test(s.className) && box.scrollHeight - box.clientHeight > 3) flaws.push(`밀어야 보임 ${box.scrollHeight - box.clientHeight}`);
  for (const el of s.querySelectorAll('p, h1, h2, b, span:not(.slot):not(.print):not(.vh), button, li, dd, dt, td, th')) { if (!el.offsetWidth || el.closest('.print, .vh, .aside')) continue; if (el.scrollWidth - el.clientWidth > 2 && getComputedStyle(el).display !== 'inline') flaws.push(`옆으로 넘침 ${el.className || el.tagName} ${el.scrollWidth - el.clientWidth}`); const q = el.getBoundingClientRect(); if (q.right > innerWidth + 1 || q.left < -1) flaws.push(`화면 밖 ${el.className || el.tagName}`); }
  const pads = press.deck.pads.filter((p) => !p.hit.hidden); for (const p of pads) { if (p.px < 15.5) flaws.push(`글자가 작음 「${p.word}」 ${p.px.toFixed(1)}`); if (p.home.x - p.w / 2 < 2 || p.home.x + p.w / 2 > press.view.w - 2) flaws.push(`젤리가 잘림 「${p.word}」`); if (p.home.y + .8 * p.u > press.view.h || p.home.y - .95 * p.u < edge) flaws.push(`젤리가 잉크판을 벗어남 「${p.word}」 ${Math.round(p.home.y - .95 * p.u - edge)}`); }
  const plate = s.querySelector('.plate[data-on]'); if (plate && getComputedStyle(plate).display !== 'none' && Number(getComputedStyle(plate).opacity) < .9) flaws.push('사진이 안 보임');
  const line = s.querySelector('h1.line'); if (line && box) { const fs = parseFloat(getComputedStyle(line).fontSize), n = Math.round(line.offsetHeight / (fs * 1.53)); if (n > 5) flaws.push(`물음이 ${n}줄`); const range = document.createRange(); range.selectNodeContents(line); const rects = [...range.getClientRects()].filter((q) => q.width > 1).map((q) => ({ left: q.left / press.view.k, right: q.right / press.view.k, bottom: q.bottom / press.view.k })), low = Math.max(...rects.map((q) => q.bottom)), last = rects.filter((q) => q.bottom > low - fs * .7), from = Math.min(...last.map((q) => q.left)), to = Math.max(...last.map((q) => q.right)); if (n > 1 && to - from < fs * 1.7) flaws.push(`끝줄에 한두 글자 ${Math.round(to - from)}px`); }
  return { many: press.steps().length, way: step?.way, answer: step?.q?.answer, accept: step?.q?.accept, flaws: [...new Set(flaws)] };
}
/** 조립 물음에서 어미 i를 톡 눌러 붙이고 꼴이 다 바뀔 때까지 기다린다. 쪽 안에서 돈다 */
export async function snapOn(i) {
  const { deck, hand } = press, word = press.steps()[press.at()].q.options[i], e = deck.pads.find((p) => p.role === 'end' && p.i === i), t0 = performance.now();
  if (e) { hand.touch(e, e.x.x, e.y.x); deck.choose(e, null); }
  while (!(deck.pads[0]?.role === 'both' && deck.pads[0].word === word)) { if (performance.now() - t0 > 5000) throw new Error(`안 붙음 「${word}」 지금 「${deck.pads[0]?.word}」`); await new Promise((r) => { setTimeout(r, 30); }); }
}
/** 붙여 둔 말을 톡 눌러 찍는다 */
export function stampOn() { const { deck, hand } = press, p = deck.pads[0]; hand.touch(p, p.x.x, p.y.x); deck.choose(p, null); }
/** 새 문형 카드에서 아래의 말 가운데 붙는 말(yes)이나 못 붙는 말의 차례. 없으면 -1 */
export function wordOf(yes) { const [base] = press.steps()[press.at()].join; return press.deck.pads.findIndex((p, i) => i > 0 && (p.item.word === base) === yes); }
