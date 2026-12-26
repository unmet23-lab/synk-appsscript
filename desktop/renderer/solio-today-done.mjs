/* 다른 방에 다녀온 사이에 오늘 카드의 가게 일을 정말 끝냈는지 본다(2026-12-24). DOM이 없다.
   카드가 없어지는 까닭은 여럿이다: 끝냈거나, 취소했거나, 지웠거나, 날짜를 옮겼거나, 손님의 답이 왔다.
   그래서 없어진 것만으로 끝냈다고 하지 않는다. 본체가 장부에서 센 셈(src/solio-daily-marks.cjs의 did)이 그 일에서 늘었을 때만 끝낸 것이다 */
import { safeKey } from './solio-today-list.mjs';
import { workPack } from './solio-today-work.mjs';
import { opsBot } from './solio-office-model.mjs';
import { orderName } from './solio-work-model.mjs';

const str = v => (typeof v === 'string' ? v : '');
const list = v => (Array.isArray(v) ? v : []);
/* 카드의 이름마다, 그 일이 끝났다고 볼 셈. 앞의 것이 카드가 부탁한 일이고 뒤의 것은 다른 길로 끝낸 것이다(답이 없던 견적을 확정했다).
   여기에 없는 카드(이번 주에 챙길 손님)는 끝냈는지 장부가 모른다 */
const ENDS = Object.freeze({ hand: ['hand', 'money'], money: ['money'], eve: ['eve', 'book', 'hand'], quiet: ['quiet', 'book', 'send'], send: ['send', 'book'], change: ['send', 'book'], reply: ['book', 'send'], job: ['job'], cash: ['cash'] });
/* 셈마다 무엇을 했다고 말할지(solio-today-deck.mjs의 how) */
const HOW = Object.freeze({ hand: 'hand', money: 'paid', book: 'book', send: 'sent', quiet: 'again', eve: 'eve' });

/* 지금 카드에 서 있는 가게 일들: 열쇠 → { item: 줄, id: 주문이나 일의 번호, name: 카드의 이름, who: 부르는 이름, bot }.
   열쇠는 오늘 목록에서 그 일의 임자(owner)와 같다. 한 장이 여러 주문을 묶었으면 주문마다 하나씩이다 */
export function shopJobs(data) {
  const out = new Map();
  for (const c of list(data?.cards)) {
    const name = /^day-([a-z]+)-/.exec(str(c?.id))?.[1] || '';
    if (!Object.hasOwn(ENDS, name)) continue;
    const item = 'ops:' + safeKey(c.id), bot = opsBot(str(c.kind), c.id) || 'guard', put = (id, who) => { if (id) out.set(`${item}:${safeKey(id)}`, { item, id, name, who, bot }); };
    const jobs = workPack(c, data.asOf)?.jobs;
    // 건넬 일은 다른 방에서 일부만 건넸을 수도 있어 개수 없이 부른다
    if (jobs) { for (const j of jobs) put(j.key, name === 'hand' ? orderName({ ...c.jobs.find(x => x?.id === j.key), count: 1 }) : j.who); continue; }
    // 다른 방에서만 하는 일은 카드의 글에서 품목을 읽는다. 둘째 줄부터 여섯까지 「품목  때」다
    const rows = name === 'cash' ? [] : str(c.detail).split('\n').slice(1, 7), ids = list(c.ids).map(str).filter(Boolean);
    (ids.length ? ids : [str(c.open?.id)]).forEach((id, i) => put(id, str(rows[i]).split('  ')[0]));
  }
  return out;
}

/* 앞 장면의 판(was)과 지금 판(next)을 견준다. 판은 { id: 어느 가게인지, day: 오늘, jobs: shopJobs, did: 셈 }이다.
   done은 카드에서 없어졌고 그사이에 셈이 늘어난 일들이고, back은 카드에 다시 섰고 셈이 줄어든 일(다른 방에서 되돌렸다)의 열쇠다.
   told는 이 화면에서 이미 끝냈다고 적은 일의 열쇠다. 그 일의 셈을 다른 일의 것으로 다시 세지 않는다.
   가게나 날이 바뀌었으면 셈의 뜻이 달라 견주지 않는다 */
export function doneSince(was, next, told = new Set()) {
  if (!was || !next || was === next || was.id !== next.id || was.day !== next.day) return { done: [], back: [] };
  const n = (b, kind, id) => b.did[`${kind}:${id}`] || 0, used = new Set(), by = new Map(), left = [...was.jobs].filter(([key]) => !next.jobs.has(key));
  // 카드마다 부탁한 일부터 모두 맞춘 뒤, 남은 셈을 다른 길로 끝낸 일에 맞춘다. 셈 하나를 두 일에 쓰지 않는다
  for (let i = 0; i < 3; i++) for (const [key, j] of left) {
    const kind = ENDS[j.name][i], at = `${kind}:${j.id}`;
    // 셈이 아예 없어진 것은 취소했거나 지웠거나 되돌린 것이다. 바로잡아 음수이던 돈이 없어진 것을 늘었다고 보지 않는다
    if (!kind || by.has(key) || (i && told.has(key)) || used.has(at) || !Object.hasOwn(next.did, at) || n(next, kind, j.id) <= n(was, kind, j.id)) continue;
    used.add(at); by.set(key, kind);
  }
  return { done: left.filter(([key]) => by.has(key) && !told.has(key)).map(([key, j]) => ({ key, ...j, how: HOW[by.get(key)] || '' })),
    back: [...next.jobs].filter(([key, j]) => !was.jobs.has(key) && ENDS[j.name].some(k => n(next, k, j.id) < n(was, k, j.id))).map(([key]) => key) };
}
