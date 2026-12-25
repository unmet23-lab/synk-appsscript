// 오늘의 포스터: 오늘 찍은 문장 가운데 내가 고른 하나. 내가 찍은 말은 굵고 크게, 나머지는 가늘게 서서 줄마다 너비를 꽉 채운다. 그림이 아니라 문장만 남기고 볼 때 다시 짠다.
import { fileAt } from './files.mjs';
import { inkLine } from './paper.mjs';
import { setLine } from './setting.mjs';
import STARS from './stars.json';
import { FACE, widthOf } from './stage.mjs';
import { dots } from './view.mjs';

export const PAGE = [346, 392];                                        // 벽에 걸 때와 그림으로 남길 때의 바탕 크기
const THIN = FACE.replace('800', '300'), HELD = /\[\[\s*(.*?)\s*\]\]/, CUT = /[“”‘’"'「」『』(),:;·~]/, PIECE = /^(이다|이며|에 비해|에게|으로)$/;
export const hotOf = (ko) => HELD.exec(ko)?.[1] ?? '', plainOf = (ko) => ko.replace(/\[\[|\]\]/g, '');
export const planOf = (ko, W = PAGE[0], H = PAGE[1]) => setLine(ko, W, H, (text, hot) => widthOf(text, hot ? FACE : THIN));

/** 한 줄을 굵은 말과 가는 말의 토막으로 읽는 차례대로 나눈다. 답: [{ hot, bits, x, y, w, px, tall, glue }]. glue면 앞 토막에 붙은 말이다 */
export function runsOf(row) {
  const runs = []; for (const b of row.bits) { const was = runs.at(-1); if (was?.hot === b.hot) was.bits.push(b); else runs.push({ hot: b.hot, bits: [b], glue: runs.length > 0 && !b.gap }); }
  return runs.map((r) => { const x = r.bits[0].x, last = r.bits.at(-1); return { ...r, x, y: row.y, px: row.px, tall: row.tall, w: last.x + widthOf(last.text, last.hot ? FACE : THIN) * row.px - x }; });
}
/** 낱말마다의 자리를 읽는 차례대로 편다. 내가 찍은 말은 몇 낱말이든 한 토막이다. 같은 문장이면 판의 크기가 달라도 차례와 수가 같아서, 작은 판의 낱말이 큰 판의 제자리로 옮겨 갈 수 있다 */
export const piecesOf = (plan) => plan.rows.flatMap((row) => runsOf(row).flatMap((r) => (r.hot ? [r] : r.bits.map((b, i) => ({ ...runsOf({ ...row, bits: [b] })[0], glue: i ? !b.gap : r.glue })))));
/** 토막 하나를 찍는다. grow는 그림으로 남길 때 키우는 배율 */
export function print(run, { grow = 1, ...opts } = {}) {
  const el = inkLine(run.bits.map((b) => ({ ...b, x: (b.x - run.x) * grow, font: b.hot ? FACE : THIN })), run.px * grow, run.w * grow, run.tall * grow, opts); el.glue = run.glue; Object.assign(el.style, { left: `${run.x}px`, top: `${run.y}px` }); return el;
}
/** 포스터 한 장을 상자에 바로 찍는다 */
export function fill(box, ko) { const { rows } = planOf(ko, box.clientWidth, box.clientHeight); box.append(...rows.flatMap(runsOf).map((r) => print(r))); return box; }

const starred = (id) => { const [unit, ...rest] = (id ?? '').split('-'); return Array.isArray(STARS[unit]) && STARS[unit].includes(rest.join('-')); };
/** 오늘 찍은 문장 가운데 포스터로 세울 만한 것. 걸어 두고 싶은 문장, 짧은 문장, 뜻대로 움직이는 말이 먼저다. 답은 많아야 most개이고 말과 몸짓이 서로 다르다 */
export function offers(lines, acts, { seed = 1, most = 3 } = {}) {
  const good = []; lines.forEach((line, i) => {
    const text = plainOf(line.ko), hot = hotOf(line.ko), n = [...text.replace(/\s/g, '')].length; if (!hot || n < 7 || n > 24 || [...hot].length > 9 || CUT.test(text) || (text.match(/[.?!](?=\s|$)/g) ?? []).length > 1) return;
    const [act] = acts(line)[0]; good.push({ ...line, hot, act, bad: planOf(line.ko).bad - (starred(line.id) ? 40 : 0) + (act === 'hop' ? 12 : 0) + (PIECE.test(hot) ? 12 : 0) + (seed * 31 + i * 17) % 7 });
  });
  const out = []; for (const x of good.sort((a, b) => a.bad - b.bad)) if (out.length < most && !out.some((y) => y.hot === x.hot || y.act === x.act || y.ko === x.ko)) out.push(x); return out;
}

/** 포스터 한 장을 캔버스 하나에 그린다. 너비 X, 높이는 4 대 5. meta({ day, n })가 있으면 위에 날짜와 며칠째인지, 아래에 이름과 주소를 찍는다 */
export function paint(ko, { X = 1080, meta = null, grain = null } = {}) {
  const [W, H] = PAGE, s = X / 1080, Y = Math.round(X * 1.25), side = 84 * s, k = (X - side * 2) / W, down = (Y - H * k) / 2, own = dots(), c = document.createElement('canvas'); c.width = X; c.height = Y; const x = c.getContext('2d');
  x.fillStyle = '#f6f6f4'; x.fillRect(0, 0, X, Y); if (grain) { x.fillStyle = x.createPattern(grain, 'repeat'); x.fillRect(0, 0, X, Y); }
  if (meta) { const say = (text, at, y, align, weight) => { x.font = `${weight} ${30 * s}px 'Level Inter','Level SUIT',sans-serif`; x.textAlign = align; x.fillStyle = '#0a0a0a'; x.fillText(text, at, y * s); }; say(meta.day, side, 98, 'left', 600); say(meta.n, X - side, 98, 'right', 800); say('SYNK LEVEL', side, 1276, 'left', 800); say('synk.im/level', X - side, 1276, 'right', 600); }
  for (const run of planOf(ko).rows.flatMap(runsOf)) { const grow = k / own, el = print(run, { grow }), pad = run.px * .10 * k; x.drawImage(el.querySelector('canvas'), side + run.x * k - pad, down + run.y * k - pad); }
  return c;
}
/** 포스터를 그림 한 장(1080×1350)으로 남긴다. 휴대폰은 나누기 창을, 컴퓨터는 내려받기를 연다 */
export async function save(ko, { day, n, title }) {
  const img = new Image(); img.src = fileAt('/art/grain.webp'); await img.decode().catch(() => {});
  const blob = await new Promise((r) => { paint(ko, { meta: { day, n }, grain: img.width ? img : null }).toBlob(r, 'image/png'); }), file = new File([blob], `synk-level-${new Date().toISOString().slice(0, 10)}.png`, { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title }); return blob; } catch (e) { if (e?.name === 'AbortError') return blob; } } // 스스로 닫았으면 그대로 두고, 나누기가 안 되는 자리면 내려받는다
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return blob;
}
