// 그림을 받아 그래픽 판에 올린다. 색 값은 손대지 않고 그대로 읽는다.
// 파일은 한 번 받아 쥐고 있고(모두 6MB), 판에는 지금 쓰는 것만 올린다. 다 올리면 500MB가 넘어 휴대폰이 버티지 못한다.
/** 파일 하나를 받는다. 서버가 잠깐 실패한 답을 브라우저가 간직해 두었다가 다시 주기도 하니, 실패면 한 번은 간직한 것을 건너뛰고 서버에 바로 묻는다 */
export const get = async (url, how) => { let r = await fetch(url, how); if (!r.ok) r = await fetch(url, { ...how, cache: 'reload' }); if (!r.ok) throw new Error(`${url} ${r.status}`); return r; };
const decode = async (blob) => {
  if (globalThis.createImageBitmap) { try { return await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); } catch { /* 옛 기기는 아래로 */ } }
  const im = new Image(); im.src = URL.createObjectURL(blob); await im.decode(); URL.revokeObjectURL(im.src); return im;
};
/** 늘 올려 두는 묶음 */
const STAY = new Set(['hand', 'letters', 'mongle', 'bag', 'wisp', 'mouth', 'flower', 'tiles', 'icons', 'ui', 'lump', 'shadow']);

/** 첫 장부터 있어야 하는 묶음 */
const FIRST = new Set(['hand', 'letters', 'mongle', 'bag', 'wisp']);

/** room: 양모 그림이 판에서 차지해도 되는 자리(MB). 넘으면 오래 안 그린 묶음부터 내려놓고, 다시 쓸 때 쥐고 있던 파일로 올린다 */
export async function createArt(draw, base = './art/', { room = 300 } = {}) {
  const map = await get(`${base}art.json`).then((r) => r.json()), sets = {}, plates = {}, shades = {}, wait = new Map(), files = new Map(), packs = new Map(), of = {}; let total = 0;
  for (const [n, s] of Object.entries(map.sheets)) for (const k of Object.keys(s.sets)) of[k] ??= n;
  const once = (key, make) => { if (!wait.has(key)) wait.set(key, make().catch((e) => { wait.delete(key); throw e; })); return wait.get(key); };
  const file = (name) => { let p = files.get(name); if (!p) { p = get(`${base}${name}.avif`).then((r) => r.blob()); p.catch(() => files.delete(name)); files.set(name, p); } return p; };
  /** 골목이 쉬는 동안에는 판으로 가는 문을 닫는다. 그사이 온 그림은 문 앞에서 기다렸다가 깬 다음에 올라간다 */
  let gate = null, lift = null; const pass = async () => { while (gate) await gate; }, loose = new Set();
  const load = async (name, mip) => { const f = await file(name); await pass(); const im = await decode(f).catch((e) => { files.delete(name); throw e; }); await pass(); const t = draw.upload(im, mip); im.close?.(); loose.add(t); return t; };      // 깨진 파일은 버려야 다음에 새로 받는다
  /** 함께 쓰는 그림들을 올려 다 모이면 그 자리에서 건넨다(done). 몇 장만 올라온 채로 골목이 쉬었으면 그 몇 장은 깬 다음에 다시 올린다. 한 장이라도 못 받으면 올라온 것을 모두 내려놓고 실패를 알린다 */
  const bring = async (names, mip, done) => {
    let t = names.map(() => null); const here = (x) => x && !x.gone;
    while (!t.every(here)) { const got = await Promise.allSettled(names.map((n, i) => (here(t[i]) ? t[i] : load(n, mip)))), bad = got.find((r) => r.status === 'rejected'); t = got.map((r) => r.value ?? null); if (bad) { for (const x of t) if (here(x)) { loose.delete(x); draw.free(x); } throw bad.reason; } }
    for (const x of t) loose.delete(x); return done(t);
  };
  const drop = (name) => { const p = packs.get(name); if (!p) return; for (const k of Object.keys(map.sheets[name].sets)) if (sets[k]?.pack === p) delete sets[k]; for (const t of p.t) draw.free(t); packs.delete(name); wait.delete(`s/${name}`); total -= p.mb; };
  /** 방금 그렸거나 막 올린 것은 두어 둔다 */
  const trim = () => { if (total <= room) return; for (const [name, p] of [...packs].sort((a, b) => a[1].seen - b[1].seen)) { if (total <= room) return; if (!STAY.has(name) && draw.now - p.seen > 5) drop(name); } };
  const A = {
    map, sets, plates, shades, get total() { return total; }, get held() { return [...packs.keys()]; },
    sheet: (name) => {
      const p = packs.get(name); if (p) p.seen = draw.now;
      return once(`s/${name}`, () => bring(['-c', '-s', '-t'].map((x) => name + x), true, (t) => { const s = map.sheets[name], q = { seen: draw.now, mb: s.w * s.h * 12e-6, t }; packs.set(name, q); total += q.mb; for (const [k, v] of Object.entries(s.sets)) sets[k] = { ...v, c: t[0], s: t[1], t: t[2], w: s.w, h: s.h, n: v.f.length, pack: q }; trim(); return s; }));      // 색은 반 크기, 빛은 두 장, 줄인 그림까지 한 칸에 열두 바이트
    },
    /** 파일만 미리 받아 둔다 */
    warm: (name) => Promise.all(['-c', '-s', '-t'].map((x) => file(name + x))),
    /** 이 그림이 곧 필요하다: 없으면 올린다 */
    want: (set) => { const n = of[set]; if (n) A.sheet(n).catch(() => {}); },
    plate: (name) => once(`p/${name}`, () => bring(['-c', '-a', '-b', '-d'].map((x) => name + x), false, ([c, a, b, d]) => (plates[name] = { ...map.plates[name], c, a, b, d }))),
    /** 창의 꼴이 바뀌어 안 쓰게 된 골목은 내려놓는다 */
    unplate: (name) => { const p = plates[name]; if (!p) return; for (const k of 'cabd') draw.free(p[k]); delete plates[name]; wait.delete(`p/${name}`); },
    shade: (name) => once(`h/${name}`, () => bring([name], false, ([t]) => (shades[name] = { ...map.shades[name], t: t.t }))),
    /** 이 그림이 든 묶음의 이름 */
    where: (set) => of[set] ?? null,
    /** 놀이를 앉히기 직전: 지금 화면에 없는 묶음부터 내려, 두 판이 함께 있는 잠깐의 무게를 줄인다 */
    lean: (idle = 0.6) => { for (const [n, p] of [...packs]) if (!FIRST.has(n) && draw.now - p.seen > idle) drop(n); },
    /** 늘 올려 두는 묶음 가운데 내려간 것을 차례로 다시 올린다 */
    fill: async () => { for (const n of STAY) if (map.sheets[n] && !packs.has(n)) await A.sheet(n).catch(() => {}); },
    /** 판에 올린 것을 모두 내려놓는다. 파일은 쥐고 있어 깰 때 망을 다시 타지 않는다. 답: 마지막 장에 그려져 있던 묶음과 그늘 */
    rest: () => {
      gate = new Promise((r) => { lift = r; }); const seen = [...packs].filter(([, p]) => p.seen === draw.now).map(([n]) => n), dim = Object.keys(shades); for (const n of [...packs.keys()]) drop(n);
      for (const n of Object.keys(plates)) A.unplate(n); for (const n of dim) { draw.free(shades[n]); delete shades[n]; wait.delete(`h/${n}`); } for (const t of loose) { draw.free(t); t.gone = true; } loose.clear(); return { seen, dim };
    },
    /** 다시 올린다. 마지막 장에 있던 것이 다 올라오면 끝나고, 나머지는 뒤에서 이어 올린다 */
    wake: async ({ seen, dim }, plate) => { const open = lift; gate = lift = null; open?.(); await Promise.all([A.plate(plate), ...dim.map((n) => A.shade(n)), ...seen.map((n) => A.sheet(n))]); A.fill(); },
  };
  return A;
}
