// 미리 서울 — 말한 대로 나온다 (2026-12-15)
//
// 손님이 놓은 낱말 조각의 차례를 주문으로 읽어, 카운터에 무엇이 몇 개 놓일지 낸다.
// 정답과 견주지 않는다. 말이 되면 다른 것을 시켜도 그대로 나오고, 말이 되지 않으면 점원이 「네?」 하고 되묻는다.
//   말 := 묶음 (그리고? 묶음)* 주세요
//   묶음 := 이거 | (아이스 | 따뜻한)? 물건 (한 | 두 | 세 | 네  잔 | 개 · 하나 | 둘 | 셋 | 넷)?
// 잔으로 센 빵과 케이크는 정말 잔에 담겨 나온다. 잔으로 세지 않는 것(버거, 빨대)을 잔으로 세면 말이 되지 않는다.

// 주문에 쓰는 낱말 조각. 여기 없는 조각이 끼면 주문이 아니다
export const PARTS = Object.freeze({
  이거: { k: 'this' },
  아이스: { k: 'temp', v: 'ice' }, 따뜻한: { k: 'temp', v: 'hot' },
  아메리카노: { k: 'item', id: 'ame', cup: true, temps: true }, 라테: { k: 'item', id: 'latte', cup: true, temps: true }, 커피: { k: 'item', id: 'ame', cup: true, temps: true },
  아아: { k: 'item', id: 'ame', cup: true, fixed: 'ice' },
  물: { k: 'item', id: 'water', cup: true, temps: 'hot' }, 콜라: { k: 'item', id: 'cola', cup: true }, 주스: { k: 'item', id: 'straw', cup: true },
  '딸기 주스': { k: 'item', id: 'straw', cup: true }, '망고 주스': { k: 'item', id: 'mango', cup: true }, '키위 주스': { k: 'item', id: 'kiwi', cup: true },
  빵: { k: 'item', id: 'bread' }, 소금빵: { k: 'item', id: 'bread' }, 크림빵: { k: 'item', id: 'cream' },
  케이크: { k: 'item', id: 'cake' }, '딸기 케이크': { k: 'item', id: 'cake' }, '초코 케이크': { k: 'item', id: 'choco' }, '치즈 케이크': { k: 'item', id: 'cheese' },
  버거: { k: 'item', id: 'burger' }, 샌드위치: { k: 'item', id: 'sandwich' },
  빨대: { k: 'item', id: 'tube' }, 휴지: { k: 'item', id: 'napkin' }, 영수증: { k: 'item', id: 'slip' },
  한: { k: 'num', n: 1 }, 두: { k: 'num', n: 2 }, 세: { k: 'num', n: 3 }, 네: { k: 'num', n: 4 },
  하나: { k: 'count', n: 1 }, 둘: { k: 'count', n: 2 }, 셋: { k: 'count', n: 3 }, 넷: { k: 'count', n: 4 },
  잔: { k: 'unit', u: 'cup' }, 개: { k: 'unit', u: 'piece' },
  '한 잔': { k: 'count', n: 1, u: 'cup' }, '두 잔': { k: 'count', n: 2, u: 'cup' }, '세 잔': { k: 'count', n: 3, u: 'cup' }, '네 잔': { k: 'count', n: 4, u: 'cup' },
  '한 개': { k: 'count', n: 1, u: 'piece' }, '두 개': { k: 'count', n: 2, u: 'piece' }, '세 개': { k: 'count', n: 3, u: 'piece' }, '네 개': { k: 'count', n: 4, u: 'piece' },
  그리고: { k: 'and' },
  주세요: { k: 'give' },
});
// 잔으로 세면 잔에 담기는 것
const IN_CUP = { bread: 'breadcup', cream: 'breadcup', cake: 'cakecup', choco: 'cakecup', cheese: 'cakecup' };
// 카운터에 놓을 그림의 이름(assets/img/ob-<이름>.webp)
export const objectOf = (id, temp) => (id === 'ame' || id === 'latte' ? `${temp === 'ice' ? 'ice' : 'hot'}${id}` : id);

// 조각의 차례 → { items: [{ ob, n, odd }] } 또는 { why: 'empty' | 'give' | 'order' | 'unit' | 'thing' | 'iced' | 'hot' }. point는 「이거」가 가리키는 물건
// temps: true면 아이스와 따뜻한을 다 고르고, 'hot'이면 따뜻한만 고른다(따뜻한 물). 이 가게가 그렇게 내지 않는 것이면 iced나 hot으로 알린다
export function readOrder(tiles, { point = null } = {}) {
  if (!tiles.length) return { why: 'empty' };
  const ps = tiles.map((x) => PARTS[x]);
  if (ps.some((p) => !p)) return { why: 'thing' };
  if (ps.at(-1).k !== 'give') return { why: 'give' };
  if (ps.filter((p) => p.k === 'give').length > 1) return { why: 'order' };
  const items = [];
  let i = 0;
  const end = ps.length - 1;
  if (end === 0) return { why: 'thing' };
  while (i < end) {
    if (ps[i].k === 'and') { if (i === 0 || i === end - 1) return { why: 'order' }; i += 1; } // 「그리고」는 두 묶음 사이에만 온다
    let temp = null;
    if (ps[i].k === 'temp') { temp = ps[i].v; i += 1; }
    const p = ps[i];
    if (!p || (p.k !== 'item' && p.k !== 'this')) return { why: i < end && ['num', 'count', 'unit'].includes(p?.k) ? 'order' : 'thing' };
    i += 1;
    let n = 1, u = null;
    if (ps[i]?.k === 'num') { if (ps[i + 1]?.k !== 'unit') return { why: 'unit' }; n = ps[i].n; u = ps[i + 1].u; i += 2; } else if (ps[i]?.k === 'count') { n = ps[i].n; u = ps[i].u ?? null; i += 1; } else if (ps[i]?.k === 'unit') return { why: 'unit' };
    // 아이스 이거는 차례가 틀렸고, 아이스 빵, 아이스 주스처럼 온도를 고르지 않는 것에 온도를 붙이면 그 까닭을 알린다
    if (temp && p.temps !== true && p.temps !== temp) return { why: p.k === 'this' ? 'order' : temp === 'ice' ? 'iced' : 'hot' };
    if (p.k === 'this') { if (!point) return { why: 'thing' }; items.push({ ob: point, n, odd: false }); continue; }
    if (u === 'cup' && !p.cup && !IN_CUP[p.id]) return { why: 'unit' }; // 버거 두 잔, 빨대 한 잔
    const id = p.id, odd = u === 'cup' && Boolean(IN_CUP[id]);
    // 잔에 담은 것은 본래 물건(of)의 값을 받는다(street-days.mjs totalOf)
    items.push(odd ? { ob: IN_CUP[id], n, odd, of: id } : { ob: objectOf(id, p.fixed ?? temp), n, odd });
  }
  return { items: merge(items) };
}
// 같은 것은 한 줄로 모은다(잔에 담은 빵과 크림빵은 값이 달라 따로 둔다)
export function merge(items) {
  const out = [];
  for (const x of items) { const had = out.find((y) => y.ob === x.ob && y.of === x.of); if (had) had.n += x.n; else out.push({ ...x }); }
  return out;
}
// 소리로 이어 낼 토막: 묶음마다 끊고 「그리고」는 따로 둔다. 「주세요」는 마지막 묶음에 붙는다(「콜라 하나」 + 「버거 하나 주세요」, 「물」 + 「빵 주세요」)
export function groupsOf(tiles) {
  const out = [];
  tiles.forEach((x, i) => {
    const p = PARTS[x], prev = PARTS[tiles[i - 1]];
    const head = p?.k === 'and' || prev?.k === 'and' || p?.k === 'temp' || ((p?.k === 'item' || p?.k === 'this') && prev?.k !== 'temp');
    if (!out.length || (head && p?.k !== 'give')) out.push([x]); else out.at(-1).push(x);
  });
  return out;
}
export const sameItems = (a, b) => {
  const key = (list) => merge(list).map((x) => `${x.ob}:${x.n}`).sort().join('|');
  return key(a) === key(b);
};
