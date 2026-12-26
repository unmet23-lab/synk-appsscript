/* 「가게 업무」의 새 견적과 조건 바꾸기(2026-12-22). 받은 문의를 붙여 넣으면 칸을 채우고, 단추 하나로 견적을 만든다.
   읽은 값은 사장님이 확인하는 것이다. 손으로 고친 칸은 다시 읽어도 덮지 않고, 읽지 못한 칸은 비워 두며, 취소나 변경으로 보이는 글로는 새 견적을 만들지 않는다.
   확정한 주문의 조건을 바꿀 때는 지금 약속을 그대로 둔 채 바꾼 견적을 만들고, 손님이 답하면 그때 바뀐다.
   이 값으로 받으면 얼마가 남는지는 누를 때만 셈해 보이고, 견적과 장부에는 적지 않는다(2026-12-24) */
import { h, T, btn, field, tick, para, linkRow, rowTable, headOf, draftBox, acts } from './solio-work-kit.mjs';
import { NO_CUT, apartWords, applyParse, billedOf, blankLine, blankQuote, catalogOf, changeTable, dayKo, draftOf, editable, josa, feeOf, likeWords, LINES, missOf, nameLine, num, numOf, offList, orderLine, orderName, orderOf, owned, ownDay, perOf, plusWords, quoteFrom, quoteInput, quoteTotal, readWords, rowOf, rushOf, sheetBits, slotText, stayOf, stepWords, toldBy, unitsOf, whenKo, won, QUOTE_FIELDS } from './solio-work-model.mjs';
import { keepPlan, pastCost } from './solio-work-sums.mjs';
import { askNote, dayPrice } from './solio-ask-read.mjs';
import { hoursFields, saveHours } from './solio-work-hours.mjs';

/* 지난 주문으로 만드는 새 견적과 정기 견적은 서로 다른 초안이다. 회차는 입력 칸이 아닌 초안의 이름에 둔다. */
export const QUOTE_SOURCE = /^(edit|again|monthly:(\d{4}-\d{2})):/;
const formOf = c => `q:${c.sel}`;
const sourceOf = form => form.startsWith('q:') ? QUOTE_SOURCE.exec(form.slice(2)) : null;
const monthOf = form => sourceOf(form)?.[2] || '';
function pickOf(c, form, edit) {
  const from = sourceOf(form);
  return from && (from[1] === 'edit') === edit ? orderOf(c.w, form.slice(2 + from[0].length)) : null;
}
const oldOf = (c, form = formOf(c)) => pickOf(c, form, true), againOf = (c, form = formOf(c)) => pickOf(c, form, false);
// 새 문의의 글과 손으로 정한 가격은 두고, 앞 가게가 자동으로 채운 가격과 비용은 넘기지 않는다.
export function leaveShop(f) {
  f.ask = f.slots = f.why = null;
  if (f.note) f.note = { ...f.note, week: null, varies: null, sheet: '', rough: false, loose: false, like: '' };
  f.auto = null;
  if (f.price !== f.directPrice) f.price = '';
  for (const line of f.extras || []) if (!line.own) line.price = '';
  for (const k of ['cost', 'minutes', 'hour']) if (!f.mine?.[k]) f[k] = '';
  f.keep = false;
}
export function hasNewQuote(c) {
  const f = c.forms['q:new'];
  return !!f && !!(c.typed('q:new') || f.mine || f.text || f.item || f.photo || f.busy || f.past || f.note);
}
const verOf = o => (o ? `${o.version}:${o.pending?.version || ''}` : '');
/* 바꾸는 중이던 조건이 있으면 거기에서 이어 고친다. 같은 조건으로 다시 만들 때는 받는 날만 비운다 */
const begin = (old, again) => (old ? quoteFrom(old.pending || old) : again ? { ...quoteFrom(again), date: '', source: '직접 접수' } : blankQuote());
const start = (old, again) => () => ({ ...begin(old, again), base: verOf(old), note: null, lock: '', said: '', miss: '', ask: null, slots: null, keep: false, spent: '', saved: '', busy: 0, photo: '', shot: '', asNew: false });
const isText = o => o === '직접 접수';
/* 손으로 고친 칸의 이름을 적어 둔다 */
const mark = (f, ...names) => { f.mine = { ...f.mine, ...Object.fromEntries(names.map(k => [k, true])) }; };
/* 다시 읽어도 덮지 않을 칸 */
const hold = (f, names) => { mark(f, ...names); f.touched = { ...f.touched, ...Object.fromEntries(names.filter(k => QUOTE_FIELDS.includes(k)).map(k => [k, true])) }; };
/* 고치는 사이에 그 주문의 조건이 바뀌었으면, 지금 조건을 바탕으로 손으로 고친 것과 글에서 읽은 것만 다시 얹는다. 적던 것을 버리지 않는다 */
function rebase(c, form) {
  const f = c.forms[form], old = oldOf(c, form);
  if (!old || !f || f.base === verOf(old)) return false;
  const was = begin(old), mine = Object.fromEntries(Object.keys(f.mine || {}).map(k => [k, f[k]]));
  Object.assign(f, was, { base: verOf(old), text: f.text, touched: f.touched, more: f.more || was.more, ask: null, miss: '', slots: null }, mine);
  if (f.note) Object.assign(f, applyParse(f, f.note, was));
  return true;
}
/* 확정한 주문의 새 금액이 이미 받은 돈보다 적으면 그 차이. 손님이 승낙하면 돌려드려야 한다 */
const backOf = (c, old, amount) => { const paid = old?.confirmed ? rowOf(c.w, old.id)?.paid : null; return amount && paid > amount ? paid - amount : 0; };

export function quoteView(c) {
  const per = item => perOf(c.w, item);
  const id = formOf(c), old = oldOf(c), again = againOf(c), f = c.form(id, start(old, again)), rush = rushOf(c.w, f, !!old), v = { ...f, rate: rush.rate }, billed = billedOf(old && rowOf(c.w, old.id)), total = quoteTotal(v, billed.amount), shut = f.lock === 'stop' || f.lock === 'change', held = shut || !!f.sent;
  const miss = missOf(v), diff = old && !miss.text ? changeTable(old, draftOf(v, billed), c.w.today) : [], back = miss.text ? 0 : backOf(c, old, total), same = !!old?.confirmed && !old.pending && !miss.text && !diff.length, off = new Map(offList(c.w, v).map(x => [x.at, `가격표에는 ${won(x.listed)}`])), fees = c.w.fees.filter(x => x.price), goods = c.w.catalog.filter(x => !feeOf(c.w, x.item)), both = [...goods, ...fees], dict = goods.length ? 'wk-items' : '';
  // 적어 두신 가격표는 가격이 비었거나, 찾아 넣었거나, 손으로 적은 동안 품목 아래에 보인다. 만들기 전에 값이 맞는지 여쭐 때는 그 물음 곁(askBox)에 보인다
  const paper = !shut && !f.ask?.sheet && (!f.price || f.note?.loose || f.touched?.price) ? f.note?.sheet : '';
  const [kicker, title, lead] = old ? ['조건 바꾸기', orderName(old), !old.confirmed ? '새 견적을 만들면 앞서 보낸 주소로는 더 답할 수 없습니다. 바뀐 견적을 다시 보내 주세요.' : `손님이 답하기 전까지 지금 약속은 그대로입니다. ${old.pending ? '답을 기다리던 조건에서 이어 고칩니다. 새로 만들면 앞서 보낸 주소로는 더 답할 수 없습니다.' : '바꿀 것만 고치면 보낼 글을 만들어 드립니다.'}`]
    : f.past ? ['새 견적', '지난 주문 조건으로 새 견적', '품목과 단가, 조건만 옮겨 적었습니다. 지난 입금과 손님 답은 옮기지 않았습니다.']
    : again && monthOf(id) ? [Number(monthOf(id).slice(-2)) + '월 정기 견적', orderName(again), '받는 날과 조건을 확인해 주세요. 견적을 만들면 이 회차의 준비가 끝나고, 손님이 확인하면 예약됩니다.']
    : again ? ['같은 조건으로 새 견적', orderName(again), '지난 주문의 조건을 옮겨 적었습니다. 받는 날을 정하고 달라진 것만 고쳐 주세요.'] : ['새 견적', '받은 문의를 붙여 넣어 주세요', '카톡이나 문자, 캡처 그림을 넣으면 아래 칸을 채웁니다. 직접 적어도 됩니다.'];
  return [
    headOf(kicker, title, lead),
    h('section', { key: 'ask', cls: 'from' }, field(`${id}|text`, old ? '바꿔 달라는 글' : '받은 문의', f.text, { rows: 3, wide: true, max: 12000, off: !!f.sent, hint: old ? '손님이 바꿔 달라고 한 글이 있으면 붙여 넣으세요' : again ? '손님이 보낸 글이 있으면 붙여 넣으세요' : '손님이 보낸 부분만 붙여 넣으세요' }),
      f.photo ? h('img', { src: f.photo, alt: '넣은 캡처 그림' }) : null,
      h('div', { cls: 'ln' }, h('span', { cls: 'tip', 'aria-live': 'polite' }, T(f.busy ? '읽고 있습니다.' : f.said || '글과 그림은 저장하지 않습니다.')), btn('그림 고르기', { do: 'pickFile', for: 'quote' }, { text: true }))),
    f.past && !old && !again ? h('section', { key: 'past', cls: 'warn' }, para('지난 거래의 가격과 조건이 남아 있습니다. 지금 가격이 맞는지 보고 받는 날과 시각을 새로 정해 주세요.'),
      rowTable([['지난 거래', `${dayKo(f.past.date, c.w.today)}, 최종 ${won(f.past.amount)}`], ...(f.past.code ? [['지난 손님', `${f.past.code}, 새 주문에는 다시 연결해 주세요`]] : []), ...(f.rush ? [['남은 급행료', `${f.rate}%`]] : []), ...(f.cut ? [['남은 수량 할인', `${f.cutMin}개부터 ${won(numOf(f.cutPrice))}`]] : []), ...(f.terms.trim() ? [['남은 조건', f.terms.trim().replace(/\s*\n\s*/g, ' ')]] : [])])) : null,
    f.lock === 'stop' ? h('section', { key: 'stop', cls: 'warn' }, para('취소나 거절로 보이는 글입니다. 새 견적을 만들기 전에 손님께 먼저 확인해 주세요.'), acts(btn('글을 비우고 직접 적기', { do: 'clearText' }))) : null,
    f.lock === 'change' ? h('section', { key: 'chg', cls: 'warn' }, para(`이미 받은 주문을 바꿔 달라는 글로 보입니다. ${editable(c.w).length ? '어느 주문인가요?' : '여기에 적어 둔 주문 가운데 바꿀 수 있는 것이 없습니다.'}`),
      editable(c.w).map(r => { const l = orderLine(r, c.w.today); return h('button', { type: 'button', key: `e:${r.id}`, cls: 'lk', act: { do: 'pickOrder', id: r.id } }, h('span', null, T(l.title)), h('span', null, T(whenKo(r, c.w.today)))); }), btn('새 주문이 맞아요', { do: 'asNew' }, { text: true })) : null,
    h('fieldset', { key: 'fs', cls: 'fs deal what', disabled: held },
      field(`${id}|item`, '품목', f.item, { max: 48, list: dict, note: !dict && !f.note?.sheet ? '가격표를 넣어 두면 가격이 저절로 들어갑니다.' : '' }),
      field(`${id}|price`, `한 ${per(f.item)} 가격`, f.price, { num: true, unit: '원', max: 13, note: (f.why?.price === f.price && f.why.text) || off.get('price') || (f.past && f.price === f.past.price ? '지난 주문의 가격입니다.' : '') }), field(`${id}|count`, '수량', f.count, { num: true, unit: per(f.item), max: 3 })),
    paperBox(paper, f.item),
    f.extras.map((x, i) => lineOf(`${id}|x${i}`, x, i, x.fee && !x.auto ? (fees.length ? 'wk-fees' : '') : both.length ? 'wk-lines' : '', off, held, per(x.item))),
    h('fieldset', { key: 'fw', cls: 'fs deal', disabled: held }, field(`${id}|date`, '받는 날', f.date, { type: 'date', min: c.w.today }), field(`${id}|time`, '시각', f.time, { type: 'time' }),
      tick(`${id}|rush`, '급행 주문', f.rush), f.rush ? field(`${id}|rate`, '급행료', rush.rate, { num: true, unit: '%', max: 3, note: rush.note }) : null),
    [['wk-items', goods], ['wk-lines', both], ['wk-fees', fees]].map(([key, rows]) => h('datalist', { key, id: key }, rows.map(x => h('option', { key: x.item, value: x.item }, won(x.price))))),
    f.slots ? slotBox(c, f) : null,
    shut ? null : h('div', { key: 'mo', cls: 'mo' }, f.extras.length < LINES ? [btn('품목 더하기', { do: 'addLine' }, { text: true, icon: 'plus', key: 'b:line' }), btn('비용 더하기', { do: 'addLine', fee: true }, { text: true, icon: 'plus', key: 'b:fee' })] : null,
      f.slots ? null : btn('되는 시간 보기', { do: 'showSlots' }, { text: true, icon: 'down', key: 'b:slots' }), total && !f.keep ? btn('얼마 남는지 보기', { do: 'showKeep' }, { text: true, icon: 'down', key: 'b:keep' }) : null, f.more ? null : btn('할인, 조건, 시안 더 적기', { do: 'moreFields' }, { text: true, icon: 'down', key: 'b:more' })),
    f.keep && total && !shut ? keepBox(id, f, total, old) : null,
    !f.more ? null : h('fieldset', { key: 'mf', cls: 'fs', disabled: held },
      tick(`${id}|cut`, '많이 사시면 깎아 드리기', f.cut), f.cut ? [field(`${id}|cutMin`, '몇 개부터', f.cutMin, { num: true, unit: per(f.item), max: 3 }), field(`${id}|cutPrice`, `깎은 한 ${per(f.item)} 가격`, f.cutPrice, { num: true, unit: '원', max: 13, note: f.item ? `「${f.item.trim()}」에만 들어갑니다.` : '' })] : null,
      field(`${id}|terms`, '손님께 보일 조건', f.terms, { rows: 2, wide: true, max: 180, hint: '예약금 10,000원 입금 뒤 제작', note: '주소를 받은 사람은 누구나 볼 수 있습니다. 연락처는 적지 않습니다.' }), field(`${id}|image`, '시안 그림 주소', f.image, { max: 240, wide: true, hint: 'https://' }),
      field(`${id}|leadMinutes`, '준비에 걸리는 시간', f.leadMinutes, { num: true, unit: '분', max: 5, hint: '가게 기준' }), old ? null : field(`${id}|source`, '온 곳', f.source, { options: [...new Set(['직접 접수', '카톡 캡처', '대화 입력', '메일', f.source])].map(x => [x, x]) })),
    diff.length ? h('section', { key: 'was', cls: 'was' }, h('h3', { cls: 'sec' }, '바뀌는 것'), rowTable(back ? [...diff, ['돌려드릴 돈', `${won(back)}, 손님이 승낙한 뒤에`, 'bad']] : diff)) : null,
    billed.count && !shut ? para(`그냥 해 드리는 횟수를 넘긴 수정 ${num(billed.count)}번, ${won(billed.amount)}을 함께 넣습니다.`, 'tip') : null,
    f.ask ? askBox(c, f, per(f.item), total) : null,
    f.miss ? para(f.miss, 'tip bad') : null,
    h('div', { key: 'go', cls: 'do sum' }, total ? h('span', { cls: 'tot' }, '합계 ', T(won(total))) : null, btn(old ? '바뀐 견적 만들기' : '견적 만들기', { do: 'makeQuote' }, { go: !f.ask && !shut && !(f.slots && !f.slots.list), off: shut || f.busy || same, key: 'go:make' }), old ? btn('바꾸지 않기', { do: 'dropQuote' }, { text: true }) : again ? btn('만들지 않기', { do: 'dropQuote' }, { text: true }) : hasNewQuote(c) ? btn('모두 비우기', { do: 'dropQuote' }, { text: true }) : null),
  ];
}
/* 이 값으로 받으면 얼마가 남나. 같은 품목을 건넬 때 적은 비용이 있으면 먼저 채워 둔다. 셈해 볼 뿐이고 견적에는 들어가지 않는다 */
function keepBox(id, f, total, old) {
  const p = keepPlan(f, total), won1 = (k, label) => field(`${id}|${k}`, label, f[k], { num: true, unit: '원', max: 13 });
  return h('section', { key: 'keep', cls: 'pan', 'data-pan': 'keep' }, h('h3', { cls: 'sec' }, '얼마 남는지 보기'), h('div', { cls: 'fs' }, old?.confirmed ? [won1('spent', '이미 쓴 돈'), won1('saved', '그중 돌려받을 수 있는 돈')] : null, won1('cost', old?.confirmed ? '앞으로 더 들 비용' : '재료비처럼 들어갈 비용'), field(`${id}|minutes`, '걸리는 시간', f.minutes, { num: true, unit: '분', max: 6 }), won1('hour', '한 시간 품값')),
    p.ok ? rowTable(p.rows) : para(p.text, p.soft ? 'tip' : 'tip bad'), para('셈해 볼 뿐이고 견적과 장부에는 적지 않습니다.', 'tip'), acts(btn('닫기', { do: 'hideKeep' }, { text: true, key: 'b:unkeep' })));
}
/* 더한 품목이나 비용 한 줄. 비용은 이름과 금액이면 된다. 품목으로 더하면서 가격표의 더하는 돈을 골랐으면 비용으로 바꾸고 그 까닭을 말한다 */
const lineOf = (at, x, i, list, off, shut, per) => h('fieldset', { key: `x${i}`, cls: `fs deal what xl${x.fee && !x.many ? ' one' : ''}`, disabled: shut },
  field(`${at}.item`, x.fee ? '비용' : '품목', x.item, { max: 48, list, hint: x.fee ? '배송비' : '', note: x.auto ? '더하는 돈이라 만드는 수량에는 세지 않습니다.' : '' }), field(`${at}.price`, x.fee && !x.many ? '금액' : `한 ${per} 가격`, x.price, { num: true, unit: '원', max: 13, note: off.get(`x${i}.price`) || '' }),
  x.fee && !x.many ? null : field(`${at}.count`, '수량', x.count, { num: true, unit: per, max: 3 }), btn('빼기', { do: 'dropLine', i }, { text: true, key: `x:${i}`, say: `${x.item || (x.fee ? '비용' : '품목')} 빼기` }));
/* 되는 시간: 본체가 영업시간과 준비시간, 하루 수량, 이미 잡힌 주문을 보고 앞으로 열나흘에서 찾는다. 영업시간을 아직 적지 않았으면 그 자리에서 적고, 저장하면 바로 찾는다 */
function slotBox(c, f) {
  const x = f.slots, close = btn('닫기', { do: 'hideSlots' }, { text: true, key: 'b:hide' }), { saved, say } = c.w.hours;
  // 영업시간은 적어 두었는데 다른 줄이 걸려 못 찾으면 적을 칸을 다시 내지 않고 까닭만 말한다
  if (!x.list && saved && say) return h('section', { key: 'slots', cls: 'pan', 'data-pan': 'slots' }, h('h3', { cls: 'sec' }, '되는 시간을 찾지 못했습니다'), para(say, 'tip bad'), acts(close));
  if (!x.list) return h('section', { key: 'slots', cls: 'pan', 'data-pan': 'slots' }, h('h3', { cls: 'sec' }, saved ? '준비에 걸리는 시간을 골라 주세요' : '영업시간을 한 번만 적어 주세요'), para(saved ? '고르고 저장하면 되는 시간을 바로 찾아 드립니다.' : '적어 두면 이미 잡힌 주문까지 보고 되는 시간을 바로 찾아 드립니다. 나중에 자료 탭의 「영업시간」에서 고칠 수 있습니다.'), hoursFields(c, 'slotHours', close));
  return h('section', { key: 'slots', cls: 'pan', 'data-pan': 'slots' }, h('h3', { cls: 'sec' }, T(`${num(x.count)}개를 받을 수 있는 시간`)),
    x.list.length ? h('div', { key: 'sl' }, x.list.map(s => linkRow(`${s.date}${s.time}`, `${dayKo(s.date, c.w.today)} ${s.time}`, s.booked ? `이미 ${num(s.booked)}개 잡힘` : '아직 비어 있음', { do: 'takeSlot', date: s.date, time: s.time }))) : para(x.month ? '해당 달에는 되는 시간이 없습니다. 수량이나 날짜를 다시 확인해 주세요.' : '앞으로 두 주 안에는 되는 시간이 없습니다. 수량을 나누어 받을 수 있는지 봐 주세요.'),
    acts(btn('영업시간 고치기', { do: 'to', tab: 'data', id: 'hours' }, { text: true, key: 'b:hours' }), close));
}
/* 적어 두신 글 그대로의 가격표. 지금 품목이 적힌 줄은 굵게 */
const paperBox = (text, item) => !text ? null : h('section', { key: 'sheet', cls: 'dr paper' }, h('h3', { cls: 'sec' }, '적어 두신 가격표'), h('div', { cls: 'txt' }, sheetBits(text, item).map(([t, bold], i) => h(bold ? 'b' : 'span', { key: `s${i}` }, t))));
/* 만들기 전에 정할 것: 그 시각이 안 되거나, 가격표와 다를 때 */
function askBox(c, f, per, total) {
  const a = f.ask, slot = a.options[0], [one, two] = a.off, draft = slotText(a.options, a.draft, { today: c.w.today, first: !formOf(c).startsWith('q:edit:') });
  // 가격표의 값이 함께 있는 줄은 표와 물음으로 보인다. 나머지 말(「받는 날에는 붙지 않는 비용입니다」)도 빠뜨리지 않고 그 아래에 둔다
  const rest = one ? a.warning.split('\n').filter(s => !/(?:등록 단가 [\d,]+원과 다릅니다|받는 날의 (?:가격은 「.*」 [\d,]+원|상품은 「.*」)입니다)\.$/.test(s)).join(' ') : '';
  // 금액은 맞고 이름만 다른 날의 상품인가
  const name = !!one && a.off.every(x => x.price === x.listed);
  // 가격표대로 고쳤는데 깎아 드리는 가격이나 급행료가 함께 걸려 있다(listPrice)
  if (a.redo) return h('section', { key: 'redo', cls: 'warn', 'data-pan': 'ask' }, para(['가격표대로 고쳤습니다.', f.cut ? `${num(f.cutMin)}${per}부터 깎아 드리는 가격은 ${won(numOf(f.cutPrice))} 그대로입니다.` : '', a.redo.from !== a.redo.to ? `급행료는 ${a.redo.from || 0}%에서 ${a.redo.to}%로 바뀌었습니다.` : '', `합계 ${won(total)}으로 만들까요?`].filter(Boolean).join(' ')),
    acts(btn('이대로 만들기', { do: 'makeSure' }, { go: true, key: 'go:redo' }), btn(f.cut ? '깎은 가격 고치기' : '급행료 고치기', { do: 'fixRedo', at: f.cut ? 'cutPrice' : 'rate' }, { key: 'b:redo' })));
  if (!a.reason) return h('section', { key: 'sure', cls: 'warn', 'data-pan': 'ask' }, one && !two ? para(name ? `받는 날의 상품은 가격표의 「${one.from}」입니다. 지금 적힌 「${one.item}」 그대로 만들까요?` : one.from ? `받는 날의 ${f.extras.length ? `「${one.item}」 ` : ''}가격은 가격표의 「${one.from}」 ${won(one.listed)}입니다. 지금 적힌 ${won(one.price)}이 맞나요?` : `가격표에는 ${f.extras.length ? `${josa(one.item, '이/가')} ` : ''}${won(one.listed)}으로 적혀 있습니다. 이 금액이 맞나요?`) : !one ? para(`${a.warning.replaceAll('\n', ' ')} 이대로 만들까요?`) : [para(name ? '받는 날의 상품과 이름이 다른 품목이 있습니다. 이대로 만들까요?' : '가격표와 다른 가격이 있습니다. 이 금액이 맞나요?'), rowTable(a.off.map(x => [x.item, x.price === x.listed ? `받는 날의 상품 「${x.from}」` : `${x.from ? `받는 날의 가격 「${x.from}」` : '가격표'} ${won(x.listed)}, 적은 값 ${won(x.price)}`]))],
    para(rest), paperBox(a.sheet, f.item), acts(btn(name ? '이대로 만들기' : '이 금액으로 만들기', { do: 'makeSure' }, { go: true, key: 'go:sure' }), one ? btn('가격표대로 고치기', { do: 'listPrice' }) : null));
  return h('section', { key: 'slot', cls: 'warn', 'data-pan': 'ask' }, para(a.reason),
    a.agree.length ? [para('이미 약속하셨거나 맞출 수 있으면 이대로 만드셔도 됩니다.'), acts(btn('이대로 만들기', { do: 'makeAnyway' }, { key: 'b:anyway' }))] : null,
    a.options.length ? [h('h3', { cls: 'sec' }, '이때는 됩니다'), acts(a.options.map((o, i) => btn(`${dayKo(o.date, c.w.today)} ${o.time}`, { do: 'useSlot', date: o.date, time: o.time }, { go: !i, key: `s:${o.date}${o.time}` })))] : null,
    slot && a.others.length ? [h('h3', { cls: 'sec' }, `${dayKo(slot.date, c.w.today)} ${slot.time}에 다른 품목으로`), acts(a.others.map(o => btn(`${o.item} ${won(o.price)}`, { do: 'useItem', item: o.item, price: o.price, date: slot.date, time: slot.time }, { key: `i:${o.item}` })))] : null,
    draft ? draftBox({ label: '손님께 물어볼 글', text: draft }, { do: 'copyText', text: draft, ok: '손님께 물어볼 글을 복사했습니다.' }) : null);
}

/* ── 읽기 ── late: 앞서 고친 것보다 나중에 온 손님의 말이라, 말한 칸은 손으로 고친 칸이라도 새로 읽는다 */
async function read(c, form, late = false) {
  const f = c.forms[form];
  if (!f || !f.text.trim()) return;
  const text = f.text, old = oldOf(c, form), again = againOf(c, form), from = old || again;
  f.busy++;
  c.draw();
  try {
    // 어느 주문의 글인지 알면 말한 것만 바꿔 읽는다(「2개 더」는 지금 수량에 더한 것이다)
    const { response } = await c.studio('parse', from ? { text, id: from.id, version: from.version, ...(monthOf(form) ? { cycleDate: f.cycleDate } : {}) } : { text });
    if (c.forms[form] !== f || f.text !== text) return;
    // 새로 만드는 견적은 「오늘」의 받은 문의와 똑같이 「토요일 4시」와 품목까지 짐작해 채운다. 이미 한 약속을 바꾸는 글은 또렷이 읽은 것만 넣는다
    const keep = QUOTE_FIELDS.filter(k => owned(f, k));
    let note = old ? response : askNote(text, response, c.w.today, { again: !!again, shot: text === f.shot, keep, cycle: monthOf(form) ? f.cycleDate : '', day: owned(f, 'date') && f.date >= c.w.today ? f.date : '' });
    f.slots = null;
    f.lock = note.stop ? 'stop' : note.change && !from && !f.asNew ? 'change' : '';
    // 적었다가 지운 칸은 손으로 적은 칸이 아니다. 표시를 걷어, 지금 채우는 값을 다음 글이 바꿀 수 있게 한다
    f.touched = Object.fromEntries(keep.filter(k => !late || !toldBy(note).includes(k)).map(k => [k, true]));
    // 품목을 손으로 적어 두셨으면 가격도 그 품목의 것이다. 가격표에 없는 이름이면 글에서 찾은 가격을 쓴다
    const held = !note.stop && owned(f, 'item') && !owned(f, 'price'), own = held ? ownDay(c.w, f.item, note, owned(f, 'date') && f.date >= c.w.today ? f.date : '') : null;
    if (own) note = { ...note, like: '', apart: false, week: own.week || null, fields: { ...note.fields, price: Number(own.price) || null } };
    else if (held && note.week) note = { ...note, week: { ...note.week, base: { ...note.week.base, item: f.item }, way: true, mine: true } };
    f.note = note;
    // 다 읽지 못한 가격표에서 찾아 넣은 가격은 그 품목의 것이다. 글을 지우신 뒤에도 품목과 함께 움직인다
    f.auto = note.loose ? { item: note.heard?.item, price: String(note.heard?.price || ''), like: note.like } : note.stop ? f.auto : null;
    f.why = own && { price: own.price, text: whyOf(own) };
    const stay = stayOf(f, note);
    const base = from && begin(old, again);
    if (base && monthOf(form) && f.cycleDate) base.date = f.cycleDate;
    Object.assign(f, applyParse(f, note, base));
    f.said = note.stop ? '' : readWords(own ? { ...note, plus: false } : note, c.w.today, { change: !!from, lines: !!from && !!(from.pending || from).lines, stay });
  } catch (e) {
    if (c.forms[form] !== f || f.text !== text || !e.message) return;
    f.lock = '';
    f.said = e.message;
  } finally {
    f.busy--;
    c.draw();
  }
}
/* 바꿔 달라는 답을 받은 주문: 손님의 말을 문의 칸에 넣고 읽어 둔 채로 조건 바꾸기를 연다. 이 글도 저장하지 않는다.
   앞서 고치던 것이 있으면 버리지 않는다. 손님이 이번에 말한 칸만 새로 읽은 값으로 바꾸고 나머지는 적던 그대로 둔다 */
export async function quoteEdit(c, id, text) {
  const form = `q:edit:${id}`;
  c.pick(`edit:${id}`);
  const old = oldOf(c, form);
  if (!old) return;
  rebase(c, form);
  const f = c.form(form, start(old)), was = begin(old);
  hold(f, QUOTE_FIELDS.filter(k => f[k] !== was[k]));
  c.dropPhoto(f);
  Object.assign(f, { text, shot: '', note: null, ask: null, miss: '' });
  await read(c, form, true);
}
/* 늦어질 때 고른 다른 시각을 넣은 채로 조건 바꾸기를 연다. 손님이 답하기 전까지 지금 약속은 그대로다 */
export function quoteMove(c, id, date, time) {
  c.pick(`edit:${id}`);
  rebase(c, formOf(c));
  fields(c, { date, time });
  c.draw();
}
export async function quoteImage(c, form, file) {
  const f = c.forms[form];
  if (!f) return;
  if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 6 * 1024 * 1024) { f.said = '6MB 이하의 PNG나 JPG 그림을 넣어 주세요.'; c.draw(); return; }
  c.dropPhoto(f);
  f.photo = c.photo(file);
  // 앞 그림에서 읽은 글은 새 그림의 글로 바꾸고, 손으로 적은 글은 읽기 전에 적었든 읽는 동안 적었든 그대로 두고 그 아래에 잇는다
  Object.assign(f, { text: f.text === f.shot ? '' : f.text, shot: '', note: null, lock: '', ask: null, miss: '', source: isText(f.source) ? '카톡 캡처' : f.source });
  f.busy++;
  c.draw();
  const mine = f.photo;
  try {
    const image = await c.base64(file), { response } = await c.studio('capture', { image });
    if (c.forms[form] !== f || f.photo !== mine) return;
    const own = f.text.trim();
    f.text = own ? `${own}\n${response.text}` : response.text;
    f.shot = own ? '' : f.text;
    await read(c, form);
  } catch (e) {
    if (c.forms[form] !== f || f.photo !== mine || !e.message) return;
    f.lock = f.text.trim() ? 'stale' : '';
    f.said = '그림에서 글을 읽지 못했습니다. 그림을 보면서 아래 칸에 적어 주세요.';
  } finally {
    f.busy--;
    c.draw();
  }
}
/* 저절로 고른 가격을 넣는다. 그 까닭은 가격 바로 아래에 적고, 위의 읽은 내용에 남은 앞 가격 이야기는 걷는다. 품목까지 바뀌면 읽은 내용을 통째로 걷는다 */
const plain = v => String(v ?? '').normalize('NFKC').replace(/\s/g, '').toLowerCase();
const whyOf = x => likeWords(x?.like) || apartWords(x?.apart) || plusWords(x?.plus) || stepWords(x?.steps);
const reprice = (f, to, item = f.item) => Object.assign(f, { said: item === f.item ? (f.said || '').replace(whyOf(f.note), '').trim() : '', item, price: to.price, why: { price: to.price, text: whyOf(to) } });
/* 받는 날을 고치면 요일마다 따로 적은 값도 그날의 것으로 바꾼다. 가격을 손으로 고친 뒤에는 그대로 두고, 품목을 손으로 적으셨으면 이름은 두고 가격만 바꾼다 */
function onDay(c, f) {
  const week = f.note?.week, to = (f.touched?.item && !week?.mine) || f.touched?.price || !(f.date >= c.w.today) ? null : dayPrice(week, f.date);
  if (to && (to.item !== f.item || to.price !== f.price)) reprice(f, to, to.item);
}
export function quoteField(c, form, name, value, fast) {
  const f = c.forms[form];
  if (!f) return;
  f.ask = null;
  f.miss = '';
  const [, i, part] = /^x(\d)\.(item|price|count)$/.exec(name) || [];
  if (part) {
    delete f[name];
    const x = f.extras[i];
    if (!x) return;
    x[part] = value;
    mark(f, 'extras');
    if (part === 'price') x.own = true;
    if (part === 'count') f.slots = null;
    if (part === 'item') { const was = x.fee; Object.assign(x, nameLine(c.w, x, value)); if (x.fee !== was) f.slots = null; }
    return;
  }
  if (name === 'count') f.slots = null;
  if (name === 'price') f.directPrice = value;
  if (name === 'text') {
    f.note = null;
    f.asNew = false;
    f.lock = value.trim() ? 'stale' : '';
    f.said = '';
    if (value.trim() && isText(f.source)) f.source = '대화 입력';
    c.later(`read:${form}`, fast ? 0 : 700, () => read(c, form));
  }
  if (QUOTE_FIELDS.includes(name)) f.touched = { ...f.touched, [name]: true };
  mark(f, name, ...(name === 'rush' || name === 'rate' ? ['manualRate'] : []));
  if (name === 'date') onDay(c, f);
  if (name === 'item' && !f.touched.price) {
    const own = ownDay(c.w, value, f.note, owned(f, 'date') && f.date >= c.w.today ? f.date : '');
    if (f.note) f.note = { ...f.note, week: own?.week || null };
    // 찾아 넣은 가격(f.auto)은 품목을 고치시면 비우고, 읽은 이름으로 되돌리시면 되살린다. 되돌린 품목은 손으로 적은 것이 아니라 읽은 것이다
    const back = !own && f.auto && plain(value) === plain(f.auto.item), auto = !own && f.auto ? { price: '', like: '', ...(back ? { price: f.auto.price, like: f.auto.like } : {}) } : null;
    if (back) f.touched = { ...f.touched, item: false };
    if (own || auto) { reprice(f, own || auto); mark(f, 'price'); }
  }
  // 급행료를 지우면 지운 채로 둔다. 정해 둔 급행료는 급행을 다시 고르거나 품목을 바꿀 때 다시 넣는다
  if (name === 'rate') f.manualRate = true;
  if ((name === 'rush' || name === 'item') && !String(f.rate).trim()) f.manualRate = false;
}

/* ── 만들기 ──
   sure는 가격표와 다른 것을 보고도 맞다고 하신 말이고, agreed는 그 날과 시각에 걸리는 것(준비시간, 쉬는 날, 영업시간, 한도)을 알고도 그때 하기로 하신 것이다 */
async function make(c, sure = null, agreed = []) {
  const form = formOf(c), old = oldOf(c), again = againOf(c), f = c.forms[form];
  if (!f || f.busy) return;
  if (f.lock === 'stale') { c.later(`read:${form}`, 0, () => {}); await read(c, form); if (!f.lock) c.say(f.note ? '읽은 내용을 확인하고 다시 눌러 주세요.' : f.said, f.note ? '' : 'bad'); return; }
  if (f.lock) return;
  if (rebase(c, form)) { c.say('그사이 이 주문이 바뀌어, 적으신 것을 지금 조건에 옮겨 적었습니다. 확인하고 다시 눌러 주세요.', 'bad'); return; }
  const v = { ...f, rate: rushOf(c.w, f, !!old).rate };
  const miss = missOf(v);
  f.miss = miss.text;
  if (f.miss) { c.draw(); c.focusField(`${form}|${miss.at}`); return; }
  const month = monthOf(form) || old?.sourceMonth;
  if (month && v.date.slice(0, 7) !== month) {
    f.miss = '정기 견적은 해당 달 안에서 날짜를 골라 주세요. 다른 달의 주문은 「같은 조건으로 새 견적」에서 만들 수 있습니다.';
    c.draw(); c.focusField(`${form}|date`); return;
  }
  const input = quoteInput(v, old), sent = JSON.stringify(input);
  if (again) input.repeat = { id: again.id, version: again.version, month: monthOf(form) };
  if (agreed.length) input.agreed = agreed;
  await c.run(async () => {
    const { response: o } = await c.studio('preview', input);
    if (c.forms[form] !== f) return;
    f.ask = null;
    // 답을 기다리는 사이에 칸을 고치거나 새 글을 붙이셨으면 앞의 값으로 여쭙거나 만들지 않는다. 3개로 여쭌 것에 8개가 넘어가거나, 고치기 전의 견적이 나간다
    if (f.lock || JSON.stringify(quoteInput({ ...f, rate: rushOf(c.w, f, !!old).rate }, old)) !== sent) { c.say('그사이 고치신 칸이 있어 만들지 않았습니다. 확인하고 다시 눌러 주세요.', 'bad'); return; }
    // 본체는 깎아 드리는 조건만 있어도 확인을 청한다(priceWarning). 방금 사장님이 정한 것이라, 가격표와 맞지 않는 말(asks)이 있을 때만 여쭙는다
    if (o.reason || (o.asks && sure !== o.asks)) { f.ask = { reason: o.reason, agree: o.agree || [], agreed, options: o.options || [], others: o.others || [], draft: o.draft, warning: o.asks, sheet: o.reason ? '' : o.sheet, off: offList(c.w, v, o.day) }; return; }
    const before = new Set(c.w.orders.map(x => x.id));
    // 확정한 주문이면 약속을 그대로 두고 바꾼 견적만 만든다. 답을 기다리던 것이 있으면 어느 것을 갈아 끼우는지 함께 보낸다
    const kind = old?.confirmed ? { replace: true, amend: true, ...(old.pending ? { over: old.pending.version } : {}), ...(backOf(c, old, o.order.amount) ? { reviewExcess: backOf(c, old, o.order.amount) } : {}) } : { replace: false };
    // 저장하는 동안에는 칸을 잠근다. 그사이 고친 것은 견적에 들어가지 못한 채 칸과 함께 사라진다
    f.sent = true;
    c.draw();
    try { await c.studio('issue', { ...input, approved: true, checkedDifference: o.priceWarning, ...kind }); } finally { f.sent = false; }
    c.drop(form);
    const change = old && c.w.orders.find(x => x.id === old.id)?.pending;
    c.s.made = change ? `${old.id}:${change.version}` : '';
    c.pick(old?.id || c.w.orders.find(x => !before.has(x.id))?.id || '');
    c.toast(old ? '바뀐 견적을 만들었습니다. 글을 복사해 보내 주세요.' : '견적을 만들었습니다. 글을 복사해 손님께 보내 주세요.');
  }, '');
  // 만들기 전에 여쭐 것은 적던 칸 아래에 선다. 화면 밖에 숨지 않게 그 자리로 데려간다
  if (f.ask) c.focusPanel('ask');
}
const fields = (c, v) => { const f = c.form(formOf(c), start(oldOf(c), againOf(c))); if (f) { Object.assign(f, v, { ask: null, miss: '' }); hold(f, Object.keys(v).filter(k => k !== 'slots')); if (v.date) onDay(c, f); } };
export const quoteActs = {
  newQuote: c => { c.tab('orders'); c.pick('new'); c.focusField('q:new|text'); },
  // 메일로 온 답을 보고 누르면 그 글을 읽어 둔 채로 연다. 고치던 것이 있으면 그대로 이어 적는다
  edit: (c, a) => {
    const r = rowOf(c.w, a.key || c.sel), text = r?.hears ? r.amend?.reply || r.reply : '';
    if (!r?.own) return;
    if (text && !c.forms[`q:edit:${r.id}`]) return quoteEdit(c, r.id, text);
    rebase(c, `q:edit:${r.id}`);
    c.pick(`edit:${r.id}`);
  },
  again: (c, a) => { const r = rowOf(c.w, a.key || c.sel); if (r?.own) { c.pick(`again:${r.id}`); c.focusField(`q:again:${r.id}|date`); } },
  addLine: (c, a) => { const f = c.forms[formOf(c)]; if (f.extras.length >= LINES) return; f.extras = [...f.extras, blankLine(!!a.fee)]; mark(f, 'extras'); f.ask = f.slots = null; c.draw(); c.focusField(`${formOf(c)}|x${f.extras.length - 1}.item`); },
  dropLine: (c, a) => { const f = c.forms[formOf(c)]; f.extras = f.extras.filter((x, i) => i !== a.i); mark(f, 'extras'); f.ask = f.slots = null; f.miss = ''; c.draw(); },
  makeQuote: c => make(c),
  makeSure: c => { const a = c.forms[formOf(c)]?.ask; return make(c, a?.warning ?? '', a?.agreed); },
  makeAnyway: c => { const a = c.forms[formOf(c)]?.ask; return make(c, null, [...(a?.agreed || []), ...(a?.agree || [])]); },
  listPrice: c => {
    const f = c.forms[formOf(c)], a = f.ask, rate = () => rushOf(c.w, f, !!oldOf(c)).rate, from = rate();
    for (const x of a?.off || []) { const v = { price: String(x.listed), ...(x.dated ? { item: x.from } : {}) }; if (x.at === 'price') fields(c, v); else Object.assign(f.extras[x.at[1]], v); }
    // 깎아 드리는 가격과 급행료는 앞의 상품에서 정해진 것이라, 상품이 바뀌었으면 고친 합계를 보여 드리고 만든다. 채울 칸이 남았으면 만들기가 짚어 준다
    const to = rate();
    if ((f.cut && a?.off.some(x => x.at === 'price') || to !== from) && !missOf({ ...f, rate: to }).text) { f.ask = { ...a, redo: { from, to }, warning: '', sheet: '', off: [] }; c.draw(); return c.focusPanel('ask'); }
    f.ask = null;
    return make(c, null, a?.agreed);
  },
  fixRedo: (c, a) => { c.forms[formOf(c)].ask = null; c.draw(); c.focusField(`${formOf(c)}|${a.at}`); },
  // 그날의 값이 따로 있어 가격이 바뀌었으면 바로 만들지 않고 먼저 보시게 한다
  useSlot: (c, a) => {
    const form = formOf(c), was = c.forms[form]?.price;
    fields(c, { date: a.date, time: a.time });
    const f = c.forms[form];
    if (f.price === was || !f.price) return make(c);
    c.say(`${(f.why?.price === f.price && f.why.text) || '고르신 날의 가격으로 바꿔 넣었습니다.'} 맞으면 「견적 만들기」를 눌러 주세요.`);
    c.focusField(`${form}|price`);
  },
  // 다른 품목으로 바꾸면 앞 품목의 시안과 조건, 깎아 주기는 맞지 않으므로 비운다
  useItem: (c, a) => { fields(c, { item: a.item, price: String(a.price), date: a.date, time: a.time, image: '', terms: '', ...NO_CUT }); return make(c); },
  showSlots: async c => {
    const f = c.forms[formOf(c)], n = unitsOf(f), count = n > 0 && n < 1000 ? n : 1;
    const month = monthOf(formOf(c)) || oldOf(c)?.sourceMonth || '';
    if (!c.w.growth.offer) { f.slots = {}; c.draw(); } else if (!await c.run(async () => { const { response } = await c.daily('growth', { op: 'slots', count, month }); f.slots = { ...response, count, month }; }, '')) return;
    c.focusPanel('slots');
    // 준비에 걸리는 시간만 빠졌으면 고를 칸으로 바로 간다
    if (!f.slots.list && c.w.hours.saved) c.focusField('d:hours|lead');
  },
  slotHours: async c => { if (await saveHours(c)) await quoteActs.showSlots(c); },
  showKeep: c => {
    const form = formOf(c), f = c.forms[form], old = oldOf(c), past = pastCost(c.w, f.item, numOf(f.count));
    f.keep = true;
    // 손으로 적은 값이 없을 때만 지난번 비용을 채운다
    if (past && !['cost', 'minutes', 'hour'].some(k => String(f[k]).trim())) Object.assign(f, old?.confirmed ? { minutes: past.minutes, hour: past.hour } : past);
    c.draw();
    c.focusPanel('keep');
  },
  hideKeep: c => { c.forms[formOf(c)].keep = false; c.draw(); },
  takeSlot: (c, a) => { fields(c, { date: a.date, time: a.time, slots: null }); c.draw(); },
  hideSlots: c => { c.forms[formOf(c)].slots = null; c.draw(); },
  moreFields: c => { c.forms[formOf(c)].more = true; c.draw(); c.focusField(`${formOf(c)}|cut`); },
  clearText: c => { const f = c.forms[formOf(c)]; c.dropPhoto(f); Object.assign(f, { text: '', note: null, lock: '', said: '' }); c.draw(); c.focusField(`${formOf(c)}|item`); },
  asNew: c => { const f = c.forms[formOf(c)]; f.asNew = true; f.lock = ''; f.said = '새 주문으로 이어 적습니다. 채워진 칸이 맞는지 보고 빈칸을 적어 주세요.'; c.draw(); c.focusField(`${formOf(c)}|item`); },
  /* 바꿔 달라는 글을 그 주문으로 옮겨, 지금 조건에서 말한 것만 바꿔 읽는다 */
  pickOrder: (c, a) => { const text = c.forms['q:new']?.text || ''; c.drop('q:new'); return quoteEdit(c, a.id, text); },
  dropQuote: c => { const form = formOf(c), old = oldOf(c) || againOf(c); c.drop(form); if (old) c.pick(old.id); else { c.draw(); c.focusField('q:new|text'); } },
};
