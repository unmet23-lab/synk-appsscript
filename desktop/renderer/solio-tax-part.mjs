/* 솔리오 장부에 붙는 갈래의 화면 쪽 접점(2026-12-24). 본체 쪽 짝은 src/solio-tax-part.cjs다. DOM이 없다.
   갈래 하나는 renderer/solio-<갈래>.mjs의 `export const part = {…}`이고, 아래 PARTS에 올리면 「오늘」의 줄과 「장부」에 선다. 새 탭과 새 봇은 만들지 않는다.
   단추를 누른 뒤의 일, 되돌리기, 계정 확인, 그리기는 장부가 그대로 맡는다. 한 갈래가 던지면 그 갈래의 그 자리만 빠진다.

   ── 갈래 하나의 꼴. key 말고는 쓰는 것만 적는다 ──
   key     본체의 갈래와 같은 이름
   name    장부의 「들어온 곳」에 설 이름(「종이 영수증」)
   rows    (s, ui, x) => [줄]. 「오늘」의 줄. s는 본체의 요약 판이고 s.parts.<갈래>가 제 snap이 준 값이다. 아직 없으면 undefined이니 빈 목록을 준다
   say     {동작: (p, r, x) => 글 또는 답}. 동작이 된 뒤의 말. p는 단추에 적은 부탁(p.tell은 본체로 가지 않고 여기에만 온다), r은 본체의 답
   pass    [동작]. 넘기거나 거둔 것. 끝낸 일로 함께 기뻐하지 않는다
   ui      {이름: async (s, p, live, k) => 답}. 화면에서만 하는 일. 단추에 {ui: '이름', …}로 적는다. 여기서 s는 {snap, ui}다
   fields  {이름: (값, s, 나머지) => 부탁 또는 null}. 고르시는 대로 바로 본체에 보낼 칸. 부탁에 tell: true를 함께 적으면 된 뒤에 say의 말과 되돌리기를 알림으로 세운다. 적지 않은 칸은 ui.fields에 글로만 남는다. 칸의 열쇠는 x.field('이름', '나머지')로 짓는다
   forms   {이름: {label, form(s, v, id), take(값, s, id)}}. 장부 오른쪽에서 적는 칸. label은 장부의 「적기」에 설 이름이고, 없으면 거기에는 서지 않는다
           form → {title, lead, go, stop, fields: [{key, label, hint, min, max, value, num, unit, date, options: [[값, 글]]}], tell: 값 => 글}. stop은 적지 않고 닫는 단추의 이름(없으면 「그만두기」)이고, min은 날짜 칸의 가장 이른 날(없으면 2015년 첫날)이다. v는 손대신 칸의 글만 담는다(처음이면 {}). 손대지 않으신 칸은 없으니 v.칸 ?? 지금 값으로 본다. id는 고치는 것의 열쇠(새로 적으시면 '')다.
           고르는 칸이나 날짜를 바꾸시면 form을 다시 부르니 v를 보고 칸을 더하고 빼도 되고, 그 고르신 것을 value로 주어도 된다. 손대신 칸을 가리느라 한 번 그릴 때 여러 번 부르니 form은 셈만 하고 아무것도 바꾸지 않는다. 적으신 글은 칸의 key를 따라 남고(가려진 칸의 글도 다시 보일 때까지), 손대지 않으신 칸은 form이 지금 주는 value를 따른다. 같은 칸을 다른 곳에서 다시 여셔도 적으시던 글이 남는다. 칸을 열어 두신 동안 「오늘」에서 정하신 것이 저장하실 때 되돌아가지 않는다. 고르신 사람마다 다른 값으로 채우려면 key를 다르게 짓는다(pay-<id>)
           tell은 적으시는 동안 칸 아래에 설 셈 한 줄이다
           take → 부탁({do: '동작', …}) 또는 {fail: '까닭'}. 다 되면 칸을 닫고, page가 있는 갈래면 그 판을 연다
           form 대신 run에 부탁을 적으면 칸을 열지 않고 바로 그 일을 한다(「영수증 넣기」)
   page    (s, ui, x) => {label, head, lead, blocks, note, acts} 또는 null. 장부 가운데에 서는 판 하나. 오늘 줄의 자세히와 같은 조각(solio-today-list.mjs의 BLOCK_KINDS)으로 짓는다. 단추는 넷까지 두고 조각 안의 단추는 따로 센다
   told    (r, s, x) => {text, acts} 또는 null. 이 갈래가 더한 거래를 고르셨을 때 「들어온 곳」에 설 말과 단추. r.refs는 이 갈래가 본체에서 준 열쇠(id)들이다
   shop    (s, x) => [{k, label, text, dim}]. 내 가게의 「가게 돈」에 서는 줄. 「보기」를 누르시면 이 갈래의 판이 열린다. 자리가 정해진 것이 둘이고 거기에는 label을 적지 않는다.
           'owed'는 「지금 받을 돈」에 글을 보태고, 'cash'는 「예상 잔액」에 선다(short: 모자라는 날이 있는가)
   drops   {ext: ['jpg', 'png'], row: '이름'}. 창에 놓은 파일 가운데 이 갈래가 맡는 것과 그때 펼칠 줄. ext는 본체의 drops와 같아야 한다.
           놓으시면 say를 거치지 않고 그 줄이 바로 펼쳐진다. 그래서 rows는 ui.given이나 ui.failed가 있으면 늘 그 줄을 세워, 읽고 있다거나 왜 받지 못했는지를 말한다

   답      {ok, say, note, undo, row, copied, pass}. say는 알림 한 줄, note는 단추 아래에 남는 글, row는 이어서 펼칠 오늘 줄의 열쇠(x.row('이름')). 장부의 판에서 누르셨으면 오늘 목록의 그 줄로 간다. 안 되었으면 {ok: false, note}. 계정이 바뀌었으면 null
   ui      {fields, mem, given}. fields['tax:<갈래>:…']는 칸에 적으신 글, mem은 ui의 일들이 마음대로 쓰는 자리(계정이 바뀌면 비워진다).
           given은 놓으신 파일 가운데 아직 본체의 답을 기다리는 수, failed는 놓으신 파일을 본체가 받지 못한 까닭이다(다시 놓으시면 비워진다)
   x       item(이름, {band: 'now' | 'week', rank, title, line, meta, fp, head, lead, blocks, note, acts}) → 줄. 열쇠는 「ops:tax-<갈래>-<이름>」이고, fp의 값이 바뀌면 넘겨 두신 줄이 다시 선다.
             rank는 작을수록 위다. 기한이 지난 것 36, 이번에 낼 것 185, 정하실 것 187, 알려 드리는 것 188~189
           act(id, 글, 'do' | 'open' | 'copy', 부탁, {go, ends, disabled}) → 단추. go는 지금 누를 노란 단추로 한 자리에 하나뿐이고, ends는 누르면 줄이 끝나는 것이다. 부탁의 이름에는 갈래를 적지 않는다
           inner(…, {on}) → 조각 안의 단추. later(글) → 나중에 하기. hometax, wetax(글, 더) → 그 누리집. book(더, {from, to}) → 장부 보기. files(글, 더) → 파일 고르기
           open(id, 글, {page: true} 또는 {form: '이름', id, v}, 더) → 장부에서 이 갈래의 판이나 적는 칸을 연다
           row, field, hash, num, won, about, dayKo, monthOf, gap, amountOf, toward, tail, halfWord, SAFE. 지난 날과 달을 말할 때는 dayIn(날, s.today), monthIn(달, s.today): 오래된 것에는 연도가 붙는다
   k       ask(부탁) → 본체의 답(계정이 바뀌었으면 null), fail(답), undo(답) → 답에 실을 되돌리기, copy(글), talk(글) → 복사하고 카카오톡을 앞으로 꺼낸 뒤의 답, x */
import { hashText, safeKey, validateItem } from './solio-today-list.mjs';
import { part as receipt } from './solio-receipt.mjs';
import { part as wage } from './solio-wage.mjs';
import { part as bill } from './solio-bill.mjs';
import { part as income } from './solio-income.mjs';
import { part as year } from './solio-year.mjs';
import { act, inner, item, bookAct, pickFiles, SAFE, num, won, about, dayKo, dayIn, monthIn, monthOf, gap, amountOf, toward, tail, halfWord } from './solio-tax-today.mjs';

/* 붙어 있는 갈래. 「장부」의 볼 것과 「적기」는 이 차례로 선다 */
export const PARTS = Object.freeze([receipt, wage, bill, income, year]);

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = v => (typeof v === 'string' ? v : '');
/* 장부의 것이라 갈래의 이름을 붙이지 않는 부탁과, 장부의 칸과 줄이 쓰는 이름이라 갈래가 쓸 수 없는 열쇠 */
const OURS = Object.freeze({ do: ['hometax', 'wetax'], ui: ['book', 'go'] }), KEPT = Object.freeze(['map', 'rate', 'born', 'pay', 'sent', 'say', 'mail', 'files', 'asks', 'vat', 'file', 'due']);

/* 갈래가 적은 부탁에 갈래의 이름을 붙인다. {do: 'paid'} → {do: 'wage.paid'} */
export function named(key, tax) {
  if (!isObj(tax)) return tax;
  const kind = str(tax.ui) ? 'ui' : 'do', name = str(tax[kind]);
  if (tax.ui === 'book') return { ...tax, ...(tax.page === true ? { page: key } : {}), ...(str(tax.form) && !tax.form.includes('.') ? { form: `${key}.${tax.form}` } : {}) };
  return !name || name.includes('.') || OURS[kind].includes(name) ? tax : { ...tax, [kind]: `${key}.${name}` };
}

function toolsOf({ key }) {
  const mine = make => (id, label, kind, tax, more) => make(id, label, kind, named(key, tax), more), rowOf = name => `tax-${key}-${safeKey(name)}`;
  const web = (site, word) => (label = `${word} 열기`, more = {}) => act(site, label, 'open', { do: site }, more);
  return Object.freeze({
    item: (name, o) => item(rowOf(name), o), act: mine(act), inner: mine(inner), row: name => 'ops:' + rowOf(name), field: (name, rest = '') => `tax:${key}:${name}${rest ? ':' + rest : ''}`,
    later: (label = '나중에 하기') => ({ ...act('later', label, 'skip', null, { ends: true, undo: true }), run: { ledger: 'skip' } }),
    hometax: web('hometax', '홈택스'), wetax: web('wetax', '위택스'), book: bookAct, files: pickFiles,
    open: (id, label, to = {}, more = {}) => act(id, label, 'open', named(key, { ui: 'book', ...to }), { quiet: true, ...more }),
    hash: hashText, num, won, about, dayKo, dayIn, monthIn, monthOf, gap, amountOf, toward, tail, halfWord, SAFE,
  });
}

/* 판이나 거래에 선 것을 그릴 꼴로. acts에는 부탁(run)을 싣지 않는다 */
const drawn = (id, v, note, going) => ({ id, kind: 'work', k: '', kn: '', head: v.head, lead: v.lead || '', blocks: v.blocks.filter(Boolean), note: note ? note.text : v.note || '', fail: note?.fail === true,
  acts: v.acts.filter(Boolean).map(a => { const mine = `${id}:${a.id}`, busy = going.includes(mine); return { id: mine, label: a.label, kind: a.kind, go: a.go === true, off: busy || a.disabled === true, busy, consent: null, ...(a.block === true ? { block: true, on: a.on === true } : {}) }; }) });
/* 판이 조각의 계약을 지키는가. 시험이 쓴다 */
export const validatePage = v => (str(v?.label) && str(v?.head) ? validateItem(item('tax-page', { rank: 1, title: v.label, head: v.head, lead: v.lead, blocks: v.blocks || [], note: v.note, acts: (v.acts || []).filter(Boolean) })) : ['이름과 머리말']);

/* 갈래들을 장부의 조정기에 잇는다. u: 조정기가 쥔 화면의 값(fields, mem, given) */
export function createFront(parts = PARTS) {
  const keys = parts.map(p => p.key), tools = new Map(parts.map(p => [p.key, toolsOf(p)])), faults = new Map();
  if (new Set(keys).size !== keys.length || keys.some(k => !/^[a-z]{2,12}$/.test(k) || KEPT.includes(k))) throw Error('PART_KEY');
  const safely = (p, what, work, none) => { const at = `${p.key}.${what}`; try { const v = work(); faults.delete(at); return v ?? none; } catch (e) { faults.set(at, e); return none; } };
  const uiOf = (p, u) => ({ fields: u.fields, mem: (u.mem[p.key] ||= {}), given: u.given[p.key] || 0, failed: u.failed[p.key] || '' });
  /* 「갈래.이름」 → {part, what}. 붙어 있지 않은 갈래면 null */
  const of = name => { const [key, what, ...more] = str(name).split('.'), part = parts.find(p => p.key === key); return part && what && !more.length ? { part, what } : null; };
  const nameOf = key => parts.find(p => p.key === key)?.name || '';
  const extOf = name => /\.([a-z0-9]{1,8})$/i.exec(str(name))?.[1].toLowerCase() || '';
  return {
    of, uiOf, toolsOf: key => tools.get(key), faults: () => new Map(faults), fault: (p, what, e) => { faults.set(`${p.key}.${what}`, e); }, part: key => parts.find(p => p.key === key) || null, nameOf,
    rows: (s, u) => parts.flatMap(p => (p.rows ? safely(p, 'rows', () => p.rows(s, uiOf(p, u), tools.get(p.key)).filter(Boolean), []) : [])),
    /* 동작이 된 뒤의 말. 글이면 알림이다 */
    say: ({ part: p, what }, ask, r) => { const v = safely(p, `say.${what}`, () => p.say?.[what]?.(ask, r, tools.get(p.key)), ''); return { ok: true, ...(isObj(v) ? v : { say: str(v) }), ...(p.pass?.includes(what) ? { pass: true } : {}) }; },
    /* 고르시는 대로 보낼 칸이면 그 부탁, 아니면 null */
    choose: (p, name, value, s, rest) => (typeof p.fields?.[name] === 'function' ? named(p.key, safely(p, `fields.${name}`, () => p.fields[name](value, s, rest), null)) : null),
    /* 판들. 줄 것이 없는 갈래는 볼 것에도 서지 않는다 */
    pages: (s, u) => parts.flatMap(p => { const v = p.page ? safely(p, 'page', () => p.page(s, uiOf(p, u), tools.get(p.key)), null) : null; return v ? [{ key: p.key, label: v.label, view: v }] : []; }),
    /* 「적기」에 설 것 */
    tools: () => parts.flatMap(p => Object.entries(p.forms || {}).filter(([, f]) => f.label).map(([k, f]) => ({ kind: `${p.key}.${k}`, label: f.label, run: isObj(f.run) }))),
    form: ({ part: p, what }, s, { v, id }) => safely(p, `forms.${what}`, () => p.forms[what].form(s, v || {}, id), null),
    take: ({ part: p, what }, values, s, id) => { const v = safely(p, `take.${what}`, () => p.forms[what].take(values, s, id), null); return !v ? { fail: '적으신 것을 읽지 못했습니다. 다시 적어 주세요.' } : str(v.fail) ? { fail: v.fail } : { input: named(p.key, v) }; },
    /* 갈래가 더한 거래에 설 말과 단추. 한 거래에 두 갈래의 것이 들 수 있다 */
    told: (r, s) => [...new Set([r.part, ...r.raws.map(x => x.part)].filter(Boolean))].flatMap(key => {
      const p = parts.find(x => x.key === key); if (!p?.told) return [];
      const v = safely(p, 'told', () => p.told({ ...r, refs: [...(r.part === key ? [r.ref] : []), ...r.raws.filter(x => x.part === key).map(x => x.ref)] }, s, tools.get(key)), null); return v ? [{ text: str(v.text), acts: (v.acts || []).filter(Boolean) }] : [];
    }),
    drawn,
    /* 내 가게의 「가게 돈」에 서는 줄. page는 누르시면 열 판이다 */
    shop: s => parts.flatMap(p => (p.shop ? safely(p, 'shop', () => p.shop(s, tools.get(p.key)).filter(Boolean), []).map(r => ({ ...r, page: p.key })) : [])),
    /* 셀 때 빠진 갈래의 이름. 본체가 그 갈래의 거래를 읽지 못했으면 금액이 달라지니 그렇다고 말한다 */
    lost: s => [...new Set((s?.broken || []).filter(x => /\.(?:lines|spends)$/.test(x)).map(x => nameOf(x.split('.')[0])).filter(Boolean))],
    takes: name => parts.some(p => p.drops?.ext.includes(extOf(name))),
    /* 놓은 파일을 맡는 갈래마다 나눈다. → {given: {갈래: 수}, rest: 장부가 읽을 수, row: 갈래의 것만 놓았을 때 펼칠 줄} */
    share(names) {
      const given = {}; let rest = 0;
      for (const n of names) { const p = parts.find(x => x.drops?.ext.includes(extOf(n))); if (p) given[p.key] = (given[p.key] || 0) + 1; else rest++; }
      const first = parts.find(p => given[p.key]); return { given, rest, row: !rest && first ? tools.get(first.key).row(first.drops.row) : '' };
    },
  };
}
