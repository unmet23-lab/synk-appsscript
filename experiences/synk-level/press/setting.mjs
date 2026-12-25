// 한 문장을 활판 포스터처럼 짠다. 줄마다 너비를 꽉 채우고, 내가 찍은 말은 굵고 크게, 나머지는 가늘게 선다. 화면을 모르니 시험에서도 그대로 돈다(글의 너비를 재는 법만 받는다).
export const SHAPE = .90, GAP = .25;                                   // 한글 한 줄의 눈에 보이는 높이, 낱말 사이(글자 크기의 배)
const HELD = /\[\[\s*(.*?)\s*\]\]/;

/** 「아기가 깨지 [[않도록]] 조용히」 → 낱말마다 [{ text, hot }]. 끝의 마침표는 뺀다 */
export function wordsOf(ko) {
  const words = [[]], add = (text, hot) => text.split(' ').forEach((x, i) => { if (i) words.push([]); if (x) words.at(-1).push({ text: x, hot }); });
  let rest = ko.replace(/[\u00a0\s]+/g, ' ').replace(/[\u2060\u200b]/g, '').trim().replace(/\.$/, ''); for (let m; (m = HELD.exec(rest)); rest = rest.slice(m.index + m[0].length)) { add(rest.slice(0, m.index), false); add(m[1], true); } add(rest, false);
  return words.filter((w) => w.length);
}
/** 줄을 어디서 나눌지 모두 견줘 고른다. wide(글, 굵은가) → 글자 크기 1일 때의 너비. 답: { rows: [{ bits: [{ text, hot, x, gap }], px, y, tall, width }], tall } */
export function setLine(ko, W, H, wide, { least = 27, air = 7 } = {}) {
  const words = wordsOf(ko), n = words.length, own = words.map((w) => w.reduce((s, b) => s + wide(b.text, b.hot), 0)), hot = words.map((w) => w.some((b) => b.hot)), long = words.map((w) => w.reduce((s, b) => s + [...b.text].length, 0)); let best = null;
  for (let mask = 0; mask < 1 << (n - 1); mask += 1) {
    const rows = []; let from = 0; for (let i = 0; i < n; i += 1) if (i === n - 1 || mask >> i & 1) { rows.push([from, i + 1]); from = i + 1; } if (rows.length > 7 || rows.some(([, b]) => b < n && hot[b - 1] && hot[b])) continue; // 내가 찍은 말은 두 줄로 나누지 않는다
    const px = rows.map(([a, b]) => Math.min(W / (own.slice(a, b).reduce((s, x) => s + x, 0) + GAP * (b - a - 1)), H * .5)), tall = px.reduce((s, x) => s + x * SHAPE, 0) + air * (rows.length - 1), fill = tall / H;
    const lit = rows.map(([a, b]) => hot.slice(a, b).some(Boolean)), top = Math.max(0, ...px.filter((_, i) => lit[i])), cold = Math.max(0, ...px.filter((_, i) => !lit[i])); let bad = fill > 1.09 ? 60 + (fill - 1) * 200 : fill > 1 ? (fill - 1) * 90 : (1 - fill) * 62;
    if (top) bad += Math.max(0, cold / top - 1) * 17; bad += Math.max(0, least - Math.min(...px)) * 2.2; for (let i = 1; i < px.length; i += 1) if (Math.abs(px[i] / px[i - 1] - 1) < .10) bad += 3.5;
    for (const [a, b] of rows) { if (b < n && long[b - 1] === 1) bad += 7; if (b - a === 1 && long[a] === 1) bad += 9; const mix = hot.slice(a, b); if (mix.some(Boolean)) bad += 3.4 * mix.filter((x) => !x).length; }
    if (!best || bad < best.bad) best = { bad, rows, px };
  }
  const plan = { rows: best.rows.map(([a, b], r) => { const px = best.px[r]; let x = 0; const bits = words.slice(a, b).flatMap((w, i) => { if (i) x += GAP * px; return w.map((bit, j) => { const at = x; x += wide(bit.text, bit.hot) * px; return { ...bit, x: at, gap: i > 0 && j === 0 }; }); }); return { bits, px, width: x, tall: px * SHAPE }; }) };
  const sum = plan.rows.reduce((s, r) => s + r.tall, 0), many = plan.rows.length - 1, k = Math.min(1, (H - air * many) / sum); if (k < 1) for (const r of plan.rows) { r.px *= k; r.tall *= k; r.width *= k; for (const b of r.bits) b.x *= k; }
  const gap = many ? Math.min(20, (H - sum * k) / many) : 0; plan.tall = sum * k + gap * many; let y = Math.max(0, (H - plan.tall) / 2); for (const r of plan.rows) { r.y = y; y += r.tall + gap; } plan.bad = best.bad; return plan;
}
