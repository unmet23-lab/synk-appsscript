// SYNK HANGUL 365 — 엔진이 고르는 걸음이 차례를 도는 길 (2026-12-17)
//
// 기록 약속 개정안 5-4: docs/디자인/몽글앱_1년설계_20261207/기록약속_개정안_20261209.md
// 한글 한 주의 아침 길(week-steps.mjs morning)과 거리 날의 아침 길(street-steps.mjs recall)이 함께 쓴다. 돌아온 날도 이 둘을 부른다.
//   - 엔진이 고른 판(pick의 engine이 참)에서는 맞힌 문항만 후보에서 빼고, 놓친 문항은 남겨 엔진의 「다시」가 고르게 한다.
//   - 엔진 없는 길(engine이 거짓, 늘 첫 후보를 낸다)에서는 낸 문항을 모두 빼서 같은 문항이 곧바로 되풀이되지 않게 한다.
//   - 정해진 차례 뒤에도 놓친 것이 남았으면 놓친 것만 후보로 넘겨 extra 차례까지 더 낸다. 엔진 없는 길은 놓친 차례대로 한 번씩 낸다.
//   - 엔진이 낼 것이 없다고 하면(pick이 null) 걸음을 거기서 끝낸다.
// 그래서 한 걸음이 내는 문항은 차례 수에 extra를 더한 수를 넘지 않는다. 엔진이 놓친 문항을 거듭 고르면 후보가 차례 수보다 적어도 차례마다 하나씩
// 내므로, lib/bank.mjs의 판 길이도 후보 수가 아니라 차례 수에 extra를 더해 센다. 이 파일은 간격이나 약점 규칙을 두지 않는다.

// bags: 후보 바구니들(엔진 문항 배열). order: 차례마다 고를 바구니 번호. 고를 바구니가 비었으면 남은 다른 바구니에서 고르고, 모두 비면 멈춘다.
// pick(candidates) → { item, engine } | null. meet(item, { k, again, extra }) → Promise<boolean>: k번째로 내고 맞혔는지 돌려준다.
//   again은 이 걸음에서 이미 낸 문항을 다시 내는지, extra는 정해진 차례 뒤의 다시 만나기인지다.
// → { shown: 낸 수, ended: 엔진이 낼 것이 없다고 해서 끝났는지 }
export async function walkPicks({ bags, order, pick, meet, extra = 2 }) {
  const left = bags.map((b) => [...b]), missed = new Map(), met = new Set();
  let k = 0;
  for (const at of order) {
    const bag = left[at]?.length ? left[at] : left.find((b) => b.length);
    if (!bag) break;
    const got = pick(bag);
    if (!got) return { shown: k, ended: true };
    const key = got.item.itemKey, i = bag.findIndex((x) => x.itemKey === key), item = bag[i] ?? got.item;
    const good = await meet(item, { k, again: met.has(key), extra: false });
    k += 1; met.add(key);
    if (good) missed.delete(key); else missed.set(key, item);
    if ((good || !got.engine) && i >= 0) bag.splice(i, 1);
  }
  for (let j = 0; j < extra && missed.size; j += 1) {
    const got = pick([...missed.values()]);
    if (!got) return { shown: k, ended: true };
    const key = got.item.itemKey, item = missed.get(key) ?? got.item;
    const good = await meet(item, { k, again: true, extra: true });
    k += 1;
    if (good || !got.engine) missed.delete(key);
  }
  return { shown: k, ended: false };
}
