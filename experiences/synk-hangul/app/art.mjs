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

/** room: 양모 그림이 판에서 차지해도 되는 자리(MB). 넘으면 오래 안 그린 묶음부터 내려놓고, 다시 쓸 때 쥐고 있던 파일로 올린다 */
export async function createArt(draw, base = './art/', { room = 300 } = {}) {
  const map = await get(`${base}art.json`).then((r) => r.json()), sets = {}, plates = {}, shades = {}, wait = new Map(), files = new Map(), packs = new Map(), of = {}; let total = 0;
  for (const [n, s] of Object.entries(map.sheets)) for (const k of Object.keys(s.sets)) of[k] ??= n;
  const once = (key, make) => { if (!wait.has(key)) wait.set(key, make().catch((e) => { wait.delete(key); throw e; })); return wait.get(key); };
  const file = (name) => { let p = files.get(name); if (!p) { p = get(`${base}${name}.avif`).then((r) => r.blob()); p.catch(() => files.delete(name)); files.set(name, p); } return p; };
  const load = async (name, mip) => { const im = await decode(await file(name)), t = draw.upload(im, mip); im.close?.(); return t; };
  const drop = (name) => { const p = packs.get(name); if (!p) return; for (const k of Object.keys(map.sheets[name].sets)) if (sets[k]?.pack === p) delete sets[k]; for (const t of p.t) draw.free(t); packs.delete(name); wait.delete(`s/${name}`); total -= p.mb; };
  /** 방금 그렸거나 막 올린 것은 두어 둔다 */
  const trim = () => { if (total <= room) return; for (const [name, p] of [...packs].sort((a, b) => a[1].seen - b[1].seen)) { if (total <= room) return; if (!STAY.has(name) && draw.now - p.seen > 5) drop(name); } };
  const A = {
    map, sets, plates, shades, get total() { return total; }, get held() { return [...packs.keys()]; },
    sheet: (name) => {
      const p = packs.get(name); if (p) p.seen = draw.now;
      return once(`s/${name}`, async () => { const s = map.sheets[name], t = await Promise.all(['-c', '-s', '-t'].map((x) => load(name + x, true))), q = { seen: draw.now, mb: s.w * s.h * 12e-6, t }; packs.set(name, q); total += q.mb; for (const [k, v] of Object.entries(s.sets)) sets[k] = { ...v, c: t[0], s: t[1], t: t[2], w: s.w, h: s.h, n: v.f.length, pack: q }; trim(); return s; });      // 색은 반 크기, 빛은 두 장, 줄인 그림까지 한 칸에 열두 바이트
    },
    /** 파일만 미리 받아 둔다 */
    warm: (name) => Promise.all(['-c', '-s', '-t'].map((x) => file(name + x))),
    /** 이 그림이 곧 필요하다: 없으면 올린다 */
    want: (set) => { const n = of[set]; if (n) A.sheet(n).catch(() => {}); },
    plate: (name) => once(`p/${name}`, async () => { const [c, a, b, d] = await Promise.all(['-c', '-a', '-b', '-d'].map((x) => load(name + x, false))); plates[name] = { ...map.plates[name], c, a, b, d }; return plates[name]; }),
    /** 창의 꼴이 바뀌어 안 쓰게 된 골목은 내려놓는다 */
    unplate: (name) => { const p = plates[name]; if (!p) return; for (const k of 'cabd') draw.free(p[k]); delete plates[name]; wait.delete(`p/${name}`); },
    shade: (name) => once(`h/${name}`, async () => { const t = await load(name, false); shades[name] = { ...map.shades[name], t: t.t }; return shades[name]; }),
    /** 이 그림이 든 묶음의 이름 */
    where: (set) => of[set] ?? null,
  };
  return A;
}
