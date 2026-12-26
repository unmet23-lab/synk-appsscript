// 그리지 않고 세기만 하는 그래픽 칩. 화면 없이 무대를 돌려, 한 장에 몇 번 부르고 세모를 몇 개 그리는지 잰다.
//   node experiences/synk-rally/qa/blank.mjs [hangul|level] [씨앗, 여럿이면 1-6이나 2,5] [폭x높이]
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** 부르는 것은 모두 받아 주고 아무 일도 하지 않는다. 이름(대문자)은 그 이름을 값으로 준다 */
export function chip() {
  const make = () => ({}), own = { getExtension: () => null, getProgramParameter: (_, k) => (k === 'ACTIVE_UNIFORMS' ? 0 : true), getUniformBlockIndex: () => 'INVALID_INDEX', isContextLost: () => false, getSyncParameter: () => 'SIGNALED', getError: () => 0 };
  return new Proxy(own, { get: (o, k) => (k in o ? o[k] : typeof k === 'string' && /^[A-Z][A-Z0-9_]*$/.test(k) ? k : typeof k === 'string' && k.startsWith('create') ? make : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
}
const pen = () => new Proxy({ measureText: (t) => ({ width: String(t).length * 40 }), getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
/** 화면이 없는 곳에서 무대 코드가 찾는 것들. 그림은 펼치지 않으니 파일도 열지 않는다(GitHub의 시험 자리에는 그림이 없다). 되돌리는 손잡이를 준다 */
export function pretend() {
  const was = {}, put = { fetch: async (u) => new Response(/\.webp$/.test(u) ? '' : readFileSync(fileURLToPath(u))), createImageBitmap: async () => ({ width: 1024, height: 1024, close() {} }), OffscreenCanvas: class { constructor(w, h) { this.width = w; this.height = h; this.pen = pen(); } getContext() { return this.pen; } async convertToBlob() { return new Blob([]); } } };
  for (const k in put) { was[k] = globalThis[k]; globalThis[k] = put[k]; } return () => { for (const k in was) globalThis[k] = was[k]; };
}
/** 옷 한 벌의 무대를 세운다 */
export async function set(K, { w = 390, h = 844 } = {}) { const gl = chip(), view = await K.stage({ getContext: () => gl, parentElement: null }, { art: await K.art() }); view.resize(w, h, 2); const late = await (await K.art()).later(); while (late && !view.join(late)); return view; }

/** 한 바퀴를 돌며 가장 많이 부른 장과 가장 많이 그린 장을 찾는다. 두 번째 바퀴에는 지난번의 내가 함께 달린다. only를 주면 그 구간([몇째 바퀴, 어디서, 어디까지])만 그린다 */
export async function lap(K, view, { deck = null, seed = 1, rung = 0, bot = 'know', laps = 2, fps = 30, only = null } = {}) {
  const { start, step, TICK } = await import('../sim.mjs'), { robot } = await import('../robots.mjs'), keep = { seed, rung }, top = { calls: 0, tris: 0, over: 0, drawn: 0 }, road = K.road(deck, keep);
  for (let n = 0; n < laps; n++) {
    const g = start(road, { hand: K.HAND.normal }), team = K.crew(road, g, keep), drive = robot(bot, seed), trail = []; view.build(road); let events = [];
    for (let t = 0; !g.done && t < 400; t += 1 / fps) {
      for (let k = 0; k < 120 / fps; k++) { step(g, drive(g)); events.push(...g.events); team?.step(g, TICK, events); if (g.t * 2 >= trail.length) trail.push([g.s, g.x]); }
      if (only && !only.some(([m, a, b]) => m === n && g.s > a && g.s < b)) { events = []; continue; } const q = view.draw(g, 1 / fps, { events, friends: team }); events = []; top.drawn++; if (q.calls > 40 || q.tris > 75000) top.over++;
      if (q.calls > top.calls) Object.assign(top, { calls: q.calls, callsAt: [n, Math.round(g.s)] }); if (q.tris > top.tris) Object.assign(top, { tris: q.tris, trisAt: [n, Math.round(g.s)] });
    }
    Object.assign(keep, { ghost: trail, time: g.t, at: road.id ?? `${seed}.${rung}`, mean: (road.finish - road.begin) / g.t });
  }
  return top;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [skin = 'hangul', many = '1-3', size = '390x844'] = process.argv.slice(2), [w, h] = size.split('x').map(Number), seeds = many.split(',').flatMap((q) => { const [a, b = a] = q.split('-').map(Number); return Array.from({ length: b - a + 1 }, (_, i) => a + i); }); pretend(); const K = await import(skin === 'level' ? '../level/skin.mjs' : '../skin.mjs'), view = await set(K, { w, h }), rows = [];
  for (const seed of seeds) for (const rung of skin === 'level' ? [0] : [0, 1, 2]) for (const bot of ['know', 'guess']) rows.push([seed, rung, bot, await lap(K, view, { seed, rung, bot })]);
  for (const k of ['calls', 'tris']) { rows.sort((a, b) => b[3][k] - a[3][k]); console.log(k, rows.slice(0, 5).map(([s, r, b, q]) => `씨앗 ${s} 단 ${r} ${b}: ${q[k]} (${q[`${k}At`]})`).join(' · ')); }
  console.log('한도를 넘은 장', rows.reduce((a, r) => a + r[3].over, 0));
}
