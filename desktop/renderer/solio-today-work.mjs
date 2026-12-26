/* 오늘 카드에서 바로 끝내는 가게 일(2026-12-23 유호님 「어렵거나 복잡한 기능들 최대한 압축하거나 자동화」). DOM이 없다.
   본체(src/solio-daily-brief.cjs)가 카드에 실어 준 주문과 정해 둔 일(jobs)을, 다른 방에 가지 않고 끝낼 수 있는 단추로 옮긴다.
   주문에서 지금 누를 것과 그 글은 가게 업무 방의 orderPlan이, 장부에 적을 값은 ASK가 정한다. 두 화면이 다른 단추와 다른 말을 내지 않게 규칙을 새로 짓지 않는다.
   금액이나 날을 더 적어야 하는 일(일부만 받음, 다른 날 건넴, 조건 바꾸기)은 그 방에서 한다. 여기서는 한 번 눌러 끝나는 것만 세운다.
   손님께 보내기와 돈을 받았다는 표시는 늘 사장님이 누른다. 이 모듈이 스스로 적는 것은 없다 */
import { ASK, claimOf, clockKo, countKo, dayKo, onDay, onShort, orderName, orderPlan, quoteText, readWork, restOf, won } from './solio-work-model.mjs';
import { KOR } from './solio-today-oneclick.mjs';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
const list = v => (Array.isArray(v) ? v : []);
export { clockKo };
/* 한 번 눌러 끝나는 일과, 끝낸 뒤의 알림. 나머지 단추(칸을 여는 것)는 세우지 않는다 */
const SAID = Object.freeze({
  deliver: (r, f) => (f.rest ? `${won(restOf(r))} 받고 건넸다고 적었습니다.` : '건넸다고 적었습니다.'),
  handOnly: r => `건넸다고 적었습니다. 받을 돈 ${won(restOf(r))}은 계속 챙겨 드립니다.`,
  pay: (r, f) => `${won(f.add)} 받았다고 적었습니다.`,
  sent: () => '보냈다고 적었습니다. 이틀 동안 답이 없으면 알려 드립니다.',
  follow: (r, f) => (f.result === 'done' ? '다시 연락했다고 적었습니다.' : '이 견적은 더 재촉하지 않습니다.'),
  eve: () => '약속을 확인했다고 적었습니다.',
});
const EVERY = Object.freeze({ 1: '매일', 7: '매주', 14: '2주마다', 28: '4주마다' });

/* 「내일 건넬 세 분께」. 건넬 날이 섞이면 「곧」이고, 같은 손님의 주문은 한 분으로 센다. 우리말로 셀 수 없게 많으면 「13분」이 시간으로 읽히지 않게 「손님 13명께」다 */
const soonKo = jobs => { const on = new Set(jobs.map(j => j.on)), n = new Set(jobs.map(j => j.by)).size; return `${on.size === 1 ? jobs[0].on : '곧'} 건넬 ${KOR[n] ? `${KOR[n]} 분께` : `손님 ${n}명께`}`; };
/* 카드의 종류마다: 여럿일 때의 제목과 설명, 다른 일을 부르는 이름. open은 그 주문을 여는 단추의 이름이다(없으면 본체가 준 이름) */
const PACKS = Object.freeze({
  hand: { many: n => `건넬 주문 ${n}건 챙기기`, lead: '건넨 것부터 하나씩 끝내면 됩니다.', more: '함께 건넬 주문', unit: '건' },
  money: { many: n => `받을 돈 ${n}건 확인하기`, lead: '통장에 들어온 것부터 끝내면 됩니다.', more: '함께 확인할 돈', unit: '건' },
  eve: { many: (n, jobs) => `${soonKo(jobs)} 확인 글 보내기`, lead: '글은 써 두었습니다. 하나씩 복사해 보내면 됩니다.', more: '함께 보낼 글', unit: '건', open: '바꾸거나 취소한대요' },
  quiet: { many: n => `답이 없는 견적 ${n}건 다시 연락하기`, lead: jobs => (jobs.every(j => j.draft) ? '글은 써 두었습니다. 하나씩 복사해 보내면 됩니다.' : '다시 연락할지 하나씩 정하면 됩니다.'), more: '함께 연락할 견적', unit: '건' },
  send: { many: n => `아직 안 보낸 견적 ${n}건 보내기`, lead: '글은 써 두었습니다. 하나씩 복사해 보내면 됩니다.', more: '함께 보낼 견적', unit: '건' },
  job: { many: n => `오늘 할 일 ${n}가지 끝내기`, lead: '마친 것부터 하나씩 끝내면 됩니다.', more: '함께 할 일', unit: '가지' },
});
const ONE = Object.freeze({
  hand: r => (r.step === 'late' ? '건넸는지 적기' : '오늘 건네기'), money: r => (r.step === 'due' ? `${claimOf(r).name || '남은 돈'} 확인하기` : '받은 돈 적기'),
  eve: () => '확인 글 보내기', quiet: () => '견적 다시 연락하기', send: () => '견적 보내기',
});

/* 받는 날과 시각. 시각을 모르는 예약이면 날만 말한다 */
const whenOf = (r, today) => clockKo([dayKo(r.date, today), str(r.time)].filter(Boolean).join(' '));
const openAct = (c, id) => ({ id: 'panel', label: str(c.label) || '자세히 보기', kind: 'open', run: { panel: true, open: { ...c.open, id } } });
const skipAct = Object.freeze({ id: 'skip', label: '오늘은 넘기기', kind: 'skip' });

function orderJob(c, name, j, today) {
  // 조건을 정하는 중인 주문도 받을 날이 된 돈은 돈 카드에 따로 선다(money). 조건은 다른 카드가 말하니 여기서는 앞 약속의 돈만 본다.
  // 돈을 적을 주문도 받는 날을 앞두면 확인 글 카드에 함께 선다. 돈은 돈 카드가 말하니 여기서는 건넬 약속만 본다
  const r = { ...j, item: str(j.item), key: j.id, own: j.out !== true, can: list(j.can), sentAt: j.sentAt || 0, ...(name === 'money' && str(j.money) ? { step: j.money } : name === 'eve' ? { step: 'booked', eve: 'ask' } : {}) };
  // 일부를 먼저 건넨 주문은 이번에 건넬 남은 수량으로 부른다
  const called = orderName(['hand', 'eve'].includes(name) && r.left > 0 ? { ...r, count: r.left } : r), base = { key: j.id, title: `${called} ${ONE[name](r)}`, who: called, when: '', lead: '', table: [], draft: null };
  // 견적 비서와 가져온 예약의 주문은 여기서 적지 않는다. 그 주문을 연다
  if (!r.own) return { ...base, mark: [r.date, r.time, r.amount], when: clockKo(r.time), table: [['받는 날', whenOf(r, today)]], acts: [openAct(c, `x:${j.id}`), skipAct] };
  // 방이 읽는 꼴(readWork)에 이 주문 하나만 담는다. 손으로 지으면 방의 셈이 새 칸을 읽기 시작할 때 이 카드만 멈춘다
  const p = orderPlan(r, readWork({ orders: [r], daily: { ledger: { today }, growth: { jobs: [{ id: r.id, draft: str(j.note) }] } } }));
  const send = b => ({ id: `${b.act}${b.result ? `-${b.result}` : ''}`, label: b.label, kind: 'do', ends: true, said: SAID[b.act](r, b), run: { work: { section: 'ledger', input: { id: r.id, version: r.version, approved: true, ...ASK[b.act](r, b) } } } });
  const copy = b => ({ id: 'copy', label: b.act === 'copyFollow' ? '글 복사' : b.label, kind: 'copy',
    run: { work: b.act === 'copyQuote' ? { quote: { id: r.id, version: r.version }, order: { item: r.item, count: r.count, ...(r.unit ? { unit: r.unit } : {}), date: r.date, time: r.time, amount: r.amount, rush: r.rush === true, rate: r.rate, terms: str(r.terms), lines: list(r.lines), tier: isObj(r.tier) ? r.tier : null }, today } : { text: str(r.draft) } } });
  const quick = [p.go, ...p.side].filter(Boolean).flatMap(b => (Object.hasOwn(SAID, b.act) ? [send(b)] : ['copyQuote', 'copyFollow', 'copyEve'].includes(b.act) ? [copy(b)] : []));
  // 남은 돈을 여쭐 글은 방에서 글 옆의 복사로 나간다. 여기서는 「더 하기」의 하나다
  if (p.draft?.side && p.draft.text) quick.push({ id: 'copy', label: '안내 글 복사', kind: 'copy', run: { work: { text: p.draft.text } } });
  // 방에서도 먼저 권하는 단추가 없는 일(보낼 글을 만들지 못한 손님)이면 주문부터 읽게 여는 단추를 앞에 둔다. 맨 앞이 큰 단추다
  const open = openAct(PACKS[name].open ? { ...c, label: PACKS[name].open } : c, j.id), acts = [...(p.go ? [...quick.slice(0, 3), open] : [open, ...quick.slice(0, 2)]), skipAct].slice(0, 4);
  // 나눠 받기로 한 주문은 오늘까지 받을 회차(계약금, 잔금)로 말하고, 일부를 먼저 건넨 주문은 남은 수량을 보인다
  const rest = restOf(r), claim = claimOf(r), late = name === 'hand' && r.step === 'late';
  const table = [['받는 날', whenOf(r, today)], ...(r.left > 0 ? [['남은 수량', countKo(r.left, r.kinds > 1 ? null : r)]] : []), ['금액', won(r.amount)]];
  if (name === 'money' && claim.name) table.push([claim.name, won(claim.amount)]);
  if (['hand', 'money', 'eve'].includes(name)) table.push(Number.isSafeInteger(r.paid) ? ['남은 돈', rest > 0 ? won(rest) : '없음'] : ['받은 돈', '아직 적지 않음']);
  if (str(r.terms)) table.push(['조건', r.terms.replace(/\s*\n\s*/g, ' ')]);
  // 조건이나 받을 돈이 바뀌면 다른 일이다. 오늘은 넘겼어도 다시 선다.
  // 같은 상품을 같은 시각에 받는 손님이 여럿일 수 있어, 확인 글은 적어 두신 손님 이름으로 누구께 보낼지 말한다. 손님께 가는 글에는 이름을 넣지 않는다
  const whom = name === 'eve' && str(j.code) ? `${str(j.code)} 손님께 ` : '';
  return { ...base, ...(name === 'eve' ? { on: onShort(r.date, today), by: str(j.code) || j.id } : {}), mark: [r.version, r.date, r.time, r.amount, r.left || 0, name === 'money' ? claim.amount : 0], when: name === 'hand' && !late ? clockKo(r.time) : name === 'money' ? won(claim.amount) : name === 'eve' ? whenOf(r, today) : dayKo(r.date, today), lead: whom + clockKo(p.lead), table,
    draft: p.draft?.text ? { text: p.draft.text, label: p.draft.label } : null, acts };
}
function routineJob(c, j, today) {
  const steps = list(j.steps).map(str), every = EVERY[j.every] || '';
  const table = steps.map((text, i) => [text, list(j.checked).includes(i) ? '마침' : '']);
  return { key: j.id, mark: [j.next, j.title, ...steps], title: `${str(j.title).slice(0, 40)} 끝내기`, who: str(j.title).slice(0, 40), when: every, lead: `${every ? `${every} 하는 일입니다. ` : ''}${steps.length > 1 ? '아래 일을 마쳤으면 눌러 주세요.' : '마쳤으면 눌러 주세요.'}`, table, draft: null,
    acts: [{ id: 'done', label: '다 했어요', kind: 'do', ends: true, said: '이번 차례를 끝냈습니다.', run: { work: { section: 'routine', input: { op: 'complete', all: true, id: j.id, next: j.next } } } }, openAct(c, j.id), skipAct] };
}
/* 본체의 카드 하나를 그 자리에서 끝낼 일들로 푼다. 풀 것이 없으면(다른 방에서만 되는 일이거나 앞 판의 본체다) null이고, 그때는 방을 여는 줄 하나로 선다 */
export function workPack(card, today) {
  const name = /^day-([a-z]+)-/.exec(str(card?.id))?.[1], pack = Object.hasOwn(PACKS, name || '') ? PACKS[name] : null, jobs = list(card?.jobs).filter(j => isObj(j) && str(j.id));
  if (!pack || !jobs.length || !isObj(card.open) || !/^\d{4}-\d{2}-\d{2}$/.test(str(today))) return null;
  const done = jobs.map(j => (name === 'job' ? routineJob(card, j, today) : orderJob(card, name, j, today)));
  return { name, ...pack, lead: typeof pack.lead === 'function' ? pack.lead(done) : pack.lead, jobs: done };
}

/* 누른 일을 본체에 보낸다. send(cmd, value)는 본체의 답({ ok, data, model, response })을 준다. copy(글)는 복사했는지다.
   돌려주는 것은 { ok, note, copied, say, undo, data }이고 data가 있으면 새로 읽은 가게 자료다 */
export async function runWork(w, { send, copy, text }) {
  const put = async t => (await copy(t) ? { ok: true, copied: true, note: text.copied } : { ok: false, note: text.copyFail });
  if (w.text) return put(w.text);
  // 손님이 답할 주소는 누를 때 본체가 새로 내준다
  if (w.quote) { const res = await send('link', { ...w.quote }); return res?.ok === true && res.response?.link ? put(quoteText(w.order, res.response.link, { today: w.today })) : { ok: false, res }; }
  const res = await send('daily', { section: w.section, input: { ...w.input } });
  if (res?.ok !== true || !isObj(res.data)) return { ok: false, res };
  if (w.back === true) return { ok: true, data: res.data };
  // 되돌리기 표는 본체가 쥐고 있다. 바로 앞에 적은 것이 이 일일 때만 돌릴 수 있다
  const held = res.model?.daily?.ledger?.undo, now = w.section === 'routine' ? list(res.model?.daily?.routine?.jobs).find(j => j.id === w.input.id) : null;
  return { ok: true, data: res.data, ...(now?.next ? { more: `다음은 ${onDay(now.next, res.data.asOf)} 챙겨 드립니다.` } : {}), undo: held?.token && held.id === w.input.id ? { section: 'ledger', input: { op: 'undo', token: held.token }, back: true } : null };
}
