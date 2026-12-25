/* 「가게 업무」 자료 탭(2026-12-22). 업무 폴더, 가격표와 예약과 재고, 손님, 그리고 그 자료에서 찾아낸 「확인할 것」을 한 목록에 세운다.
   확인할 것 카드는 본체 solio-ops-*.cjs가 만든 것이고, 오늘 목록과 같은 셈(readOps)으로 읽는다 */
import { h, T, btn, field, tick, para, rowTable, sub, linkRow, headOf, draftBox, acts, listRow, listGroup } from './solio-work-kit.mjs';
import { addDay, buyPlan, callsOf, cardGroups, cardPlan, dayKo, josa, monthKo, monthShift, nameSay, num, numOf, orderName, peopleOf, personSay, qty, sayDays, whenKo, won } from './solio-work-model.mjs';
import { billKinds, refOf, roomSay } from './solio-work-sums.mjs';
import { hoursActs, hoursLine, hoursView } from './solio-work-hours.mjs';

import { libraryBox, closeBox, recordActs } from './solio-work-records.mjs';
import { supplyBox, supplyActions } from './solio-work-supply.mjs';

const SETS = Object.freeze({
  prices: { name: '가격표', unit: '개', id: r => r.item, keys: '품목, 단가', hint: '딸기 케이크 1호 42,000원', lead: '적어 두면 문의를 읽을 때 품목과 가격을 저절로 채웁니다.', mend: '한 줄에 상품 하나만 두고, 「쿠키: 2,500원」처럼 이름 뒤에 쌍점을 찍어 다시 읽어 주세요.', line: r => [r.item, won(r.price)] },
  bookings: { name: '예약', unit: '건', id: r => r.id, keys: '예약번호, 품목, 날짜, 시각, 수량, 금액', hint: 'R01, 딸기 케이크 1호, 2027-02-03, 15:00, 1, 42000', lead: '다른 곳에서 이미 받은 예약입니다. 넣어 두면 같은 시각에 겹쳐 받지 않습니다.', line: (r, t) => [`${orderName(r)}, ${whenKo(r, t)}`, r.amount == null ? '' : won(r.amount)] },
  stock: { name: '재고', unit: '가지', id: r => r.재료, keys: '재료, 현재고, 단위', hint: '크림, 500, g', lead: '내일 준비할 때 모자란 재료를 알려 드립니다.', line: r => [r.재료, `${r.현재고}${r.단위}`] },
});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/* 이름이 같은 줄. 본체도 띄어쓰기와 대소문자를 빼고 견준다 */
const plain = s => s.normalize('NFKC').toLowerCase().replace(/\s/g, '');
/* 0.6.38까지는 「미니소반 ₩12,500」을 첫 쉼표에서 잘라 「미니소반 ₩12」 500원으로 저장했다. 옛 줄이 새로 읽은 값의 쉼표 자리에서 잘린 것인지 본다. 「케이크 1」 35,000원은 「케이크」 135,000원에서 잘린 것이 아니다 */
const tornFrom = (r, old) => {
  const [head, ...rest] = num(r.price).split(','), item = old.item.trim();
  return rest.length > 0 && num(old.price) === rest.join(',') && item.endsWith(head) && plain(item.slice(0, -head.length).replace(/[\s·=|/₩\\→⇒–—.-]+$/, '')) === plain(r.item);
};
const cardOf = (c, key) => (c.data?.cards || []).find(x => `card:${x.id}` === key && !x.open);

/* ── 목록 ── */
const awayName = w => (w.elsewhere.some(x => x.count) ? '다른 폴더에 적은 주문' : '다른 폴더에 적은 기록');
export function dataList(c) {
  const { w, data, s } = c, calls = callsOf(w).length, saved = w.setup.saved, months = monthKo(data?.month, w.today), g = cardGroups(data, s.kind, c.now()), away = w.elsewhere.reduce((n, x) => n + (x.count || 0), 0);
  const buy = buyPlan(w), lack = buy.short, late = buy.coming.filter(x => x.ask).length, room = roomSay(w.usage);
  const row = (id, title, line, extra = {}) => listRow({ id, title, sub: line, right: '', ...extra }, c.sel === id);
  const amount = k => (k === 'prices' ? saved.prices.length + w.setup.known.length : k === 'stock' ? (w.setup.stock.length || saved.stock.length) : saved.bookings.length);
  const sets = Object.entries(SETS).map(([k, x]) => row(k, x.name, k === 'stock' && lack ? `모자란 재료 ${num(lack)}가지` : k === 'stock' && late ? `주문한 재료 ${num(late)}건 확인` : amount(k) ? `${num(amount(k))}${x.unit}` : '아직 없음', { tone: k === 'stock' && (lack || late) || w.setup.candidates[k]?.some(r => !saved[k].some(y => same(r, y))) ? 'ask' : '' }));
  return [
    listGroup('mine', '가게 자료', [
      row('folder', '업무 폴더', data?.source ? data.source : '연결하지 않음'),
      sets[0], row('hours', '영업시간', hoursLine(w.hours), { tone: w.hours.say || !w.hours.saved && w.hours.open ? 'ask' : '' }), ...sets.slice(1),
      row('people', '손님', peopleOf(w).length ? `${num(peopleOf(w).length)}명${calls ? `, 연락해 볼 손님 ${num(calls)}명` : ''}` : '아직 없음', { tone: calls ? 'ask' : '' }),
      row('backup', '장부 사본', room.near ? '장부 자리가 거의 찼습니다' : '고칠 때마다 이 PC에 남겨 둡니다', { tone: room.near ? 'ask' : '' }),
      w.elsewhere.length ? row('elsewhere', awayName(w), away ? `${num(away)}건` : '주문 말고 다른 기록') : null,
    ].filter(Boolean), { count: false }),
    h('section', { key: 'g:bar', cls: 'bar' }, h('h3', null, '확인할 것', g.count ? h('span', { cls: 'nm' }, String(g.count)) : null), g.kinds.length > 1 ? h('select', { 'data-f': 's|kind', value: g.kind, 'aria-label': '종류로 거르기' }, h('option', { key: 'all', value: '' }, '모든 종류'), g.kinds.map(([k, name, n]) => h('option', { key: k, value: k }, `${name} ${n}`))) : null,
      months ? h('span', { cls: 'mon' }, btn('', { do: 'month', by: -1 }, { small: true, text: true, icon: 'back', say: '앞 달', key: 'm-' }), h('span', null, T(months)), btn('', { do: 'month', by: 1 }, { small: true, text: true, icon: 'right', say: '다음 달', key: 'm+', off: !data?.asOf || data.month >= data.asOf.slice(0, 7) })) : null),
    g.groups.map(x => listGroup(`k:${x.key}`, g.groups.length > 1 ? x.title : '', x.rows.map(r => listRow(r, c.sel === r.id)))),
    !g.count ? h('p', { key: 'none', cls: 'none' }, data?.source ? '이 달에 확인할 것이 없습니다.' : '업무 폴더를 연결하면 정산과 납품, 빈자리에서 확인할 것을 찾아 드립니다.') : null,
  ];
}
export const dataFirst = c => (!c.data?.source ? 'folder' : cardGroups(c.data, c.s.kind, c.now()).groups[0]?.rows[0]?.id || 'folder');
export const dataHas = (c, key) => key === 'folder' || key === 'hours' || key === 'people' || key === 'backup' || Object.hasOwn(SETS, key) || (key === 'elsewhere' && c.w.elsewhere.length > 0) || !!cardOf(c, key);

/* ── 자세히 ── */
export function dataDetail(c) {
  if (Object.hasOwn(SETS, c.sel)) return setView(c, c.sel);
  const card = cardOf(c, c.sel);
  return card ? cardBody(c, card) : VIEWS[c.sel]?.(c) || null;
}
/* 카드 한 장. 주문 탭의 바깥 주문과 자주 하는 일의 보고서도 이것으로 그린다 */
export function cardBody(c, card, { bare = false, calm = false } = {}) {
  const p = cardPlan(card, c.now()), go = calm ? '' : p.draft ? 'copy' : p.save ? 'save' : '';
  return [
    bare ? null : headOf(p.kicker, p.title, p.lead),
    p.draft || p.save ? h('div', { key: 'cdo', cls: 'do' }, p.draft ? btn('글 복사', { do: 'copyText', text: p.draft.text, ok: `${josa(p.draft.label, '을/를')} 복사했습니다.` }, { go: go === 'copy', key: 'go:copy' }) : null, p.save ? btn(p.save, { do: 'cardSave', id: card.id }, { go: go === 'save', key: 'go:save' }) : null) : null,
    p.choices.length ? h('section', { key: 'cch', cls: 'ans' }, h('h3', { cls: 'sec' }, '확인하셨으면 눌러 주세요'), h('div', { cls: 'do' }, p.choices.map(x => btn(x.label, { do: 'cardPick', id: card.id, choice: x.id }, { key: `c:${x.id}` })))) : null,
    p.draft ? draftBox(p.draft) : null, rowTable(p.table), p.preview ? draftBox(p.preview) : null,
    p.facts.length ? [sub('확인한 내용'), h('ul', { key: 'facts', cls: 'facts' }, p.facts.map((x, i) => h('li', { key: `${i}` }, T(x))))] : null, para(p.tip, 'tip'),
    p.blocked && !p.choices.length && !p.draft ? para('자료를 채우고 다시 읽으면 이어서 처리할 수 있습니다.', 'tip') : null, p.save ? para(c.data?.source ? '업무 폴더 안의 새 폴더에 저장합니다. 손님께 저절로 보내지 않습니다.' : '저장할 곳을 물어봅니다. 손님께 저절로 보내지 않습니다.', 'tip') : null,
  ];
}
const VIEWS = {
  hours: hoursView,
  folder(c) {
    const d = c.data || {}, on = !!d.source, notes = d.notices || [];
    return [headOf('자료', on ? d.source : '업무 폴더', on ? '이 폴더의 사업자료 파일을 읽어 정산과 납품, 빈자리에서 확인할 것을 찾습니다. 원본은 고치지 않습니다.' : '폴더 하나만 정해 두면 엑셀 표에서 확인할 것을 찾고, 만든 파일도 그 안에 모아 둡니다. 폴더 없이도 주문과 돈은 그대로 쓸 수 있습니다.'),
      on ? acts(btn('폴더 열기', { do: 'folder', run: 'open' }, { go: true, key: 'go:open' }), btn('다시 읽기', { do: 'refresh' }, { key: 'b:again' }), btn('다른 폴더로 바꾸기', { do: 'folder', run: 'connect' }, { key: 'b:other' }), c.s.sure === 'folder' ? h('span', { key: 'q', cls: 'qs' }, btn('연결 끊기', { do: 'folder', run: 'disconnect' }, { cls: 'bad', key: 'y' }), btn('그대로 두기', { do: 'sure', id: '' }, { text: true, key: 'n' })) : btn('연결 끊기', { do: 'sure', id: 'folder' }, { text: true, key: 'a' }))
        : acts(btn('새 업무 폴더 만들기', { do: 'folder', run: 'setup' }, { go: true, key: 'go:setup' }), btn('쓰던 폴더 고르기', { do: 'folder', run: 'connect' }, { key: 'b:pick' })),
      c.s.sure === 'folder' ? para('적어 둔 주문과 돈은 그대로 남습니다. 파일도 지워지지 않습니다.', 'tip') : null,
      notes.length ? [sub('자료에서 알려 드릴 것'), h('ul', { key: 'notes', cls: 'facts' }, notes.map((x, i) => h('li', { key: `${i}` }, T(x))))] : null];
  },
  /* 손님마다 지난 주문과 다시 올 때, 메모를 보인다. 지금 연락해 볼 손님은 까닭과 보낼 글까지 맨 위에 하나씩 세운다 */
  people(c) {
    const t = c.w.today, all = peopleOf(c.w), calls = all.filter(p => p.call), f = c.form('d:people', people), now = calls.find(p => p.code === f.call) || calls[0], one = all.find(p => p.code === f.edit), open = !all.length || c.panel === 'person', bill = c.panel === 'bill' && all.find(p => p.code === f.bill), calm = open || bill, copied = now && c.s.copied === `call:${now.code}`;
    const edit = p => (c.s.sure === `p:${p.code}` ? h('span', { key: 'q', cls: 'qs' }, btn('정말 지우기', { do: 'personDrop', code: p.code }, { small: true, cls: 'bad', key: 'y' }), btn('그대로 두기', { do: 'sure', id: '' }, { small: true, text: true, key: 'n' })) : h('span', { key: 'e', cls: 'qs' }, billKinds(c.w, p.code).length ? btn('거래 명세', { do: 'personBill', code: p.code }, { small: true, text: true, key: 'b' }) : null, btn('고치기', { do: 'personOpen', code: p.code }, { small: true, text: true, key: 'o' }), btn('지우기', { do: 'sure', id: `p:${p.code}` }, { small: true, text: true, key: 'd' })));
    return [headOf('자료', '손님', calls.length ? `지금 연락해 볼 손님이 ${num(calls.length)}명 있습니다.` : '주문마다 손님을 적어 두면 지난 주문과 메모, 다시 올 때를 함께 보여 드립니다. 이 PC에만 남고 손님께는 보이지 않습니다.'),
      open ? personPanel(personForm(c, one), one, all.length, c.w.customers) : bill ? h('section', { key: `b:${bill.code}`, cls: 'pan', 'data-pan': 'bill' }, billBox(c, bill.code)) : null,
      now ? h('section', { key: `c:${now.code}`, cls: 'pan' }, h('h3', { cls: 'sec' }, T(`${now.code} 손님`)), para(sayDays(now.call.why, t)), now.memo ? para(now.memo, 'tip') : null, draftBox({ label: '보낼 글', text: now.call.draft }),
        acts(copied ? btn('연락했어요', { do: 'personAsked', code: now.code }, { go: !calm, key: 'go:asked' }) : btn('보낼 글 복사', { do: 'personCopy', code: now.code }, { go: !calm, key: 'go:copy' }), copied ? btn('글 다시 복사', { do: 'personCopy', code: now.code }, { key: 'b:copy' }) : btn('연락했어요', { do: 'personAsked', code: now.code }, { key: 'b:asked' }), btn('한 달 뒤에 다시 보기', { do: 'personAsked', code: now.code, later: true }, { text: true, key: 'b:later' }))) : null,
      calls.length > 1 ? h('section', { key: 'calls' }, sub('연락해 볼 다른 손님'), calls.filter(p => p !== now).map(p => linkRow(p.code, p.code, sayDays(p.call.short, t), { do: 'personCall', code: p.code }))) : null,
      all.length ? h('section', { key: 'ps', cls: 'evs' }, h('div', { cls: 'ln' }, sub(T(`손님 ${num(all.length)}명`)), btn('손님 더하기', { do: 'personOpen', code: '' }, { small: true, text: true, icon: 'plus', key: 'b:add' })),
        all.map(p => h('div', { key: p.code, cls: 'ev' }, h('span', null, T(p.code), [p.memo, personSay(p, t), p.bare ? `비용과 시간을 적지 않은 주문 ${num(p.bare)}건은 셈에서 뺐습니다` : '', p.alerts.join(', ')].filter(Boolean).map((x, i) => h('small', { key: `${i}` }, T(x)))), edit(p)))) : null];
  },
  /* 장부 사본. 볼 때마다 본체에서 목록을 새로 받는다. 되돌리면 무엇이 달라지는지 말한 뒤 한 번 더 묻는다 */
  backup(c) {
    const f = backupForm(c), t = c.w.today, room = roomSay(c.w.usage), list = f.list || [], stamp = x => { const d = new Date(x.date), two = n => String(n).padStart(2, '0'); return `${dayKo(`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, t)} ${two(d.getHours())}:${two(d.getMinutes())}`; };
    if (f.of !== c.data?.revision && !f.busy) c.later('d:backup', 1, () => backupRead(c));
    return [headOf('자료', '장부 사본', '주문과 돈을 고칠 때마다 바로 앞의 장부를 이 PC에 저절로 남겨 둡니다. 잘못 고쳤으면 그때로 되돌릴 수 있습니다.'),
      room.near ? h('section', { key: 'near', cls: 'warn' }, para('장부 자리가 거의 찼습니다. 끝난 주문 가운데 필요 없는 기록을 지우거나, 돈 탭의 「지난 기록 정리」를 눌러 주세요.')) : null,
      acts(btn('지금 사본 만들기', { do: 'backupNow' }, { go: !c.s.sure, key: 'go:backup' })),
      f.said ? [para(f.said, 'tip bad'), acts(btn('사본 다시 찾기', { do: 'backupAgain' }, { off: f.busy, key: 'b:again' }))] : null,
      f.list ? h('section', { key: 'list', cls: 'evs' }, sub('남겨 둔 사본'), list.length ? list.map(x => (c.s.sure === `b:${x.id}`
        ? h('div', { key: x.id, cls: 'warn' }, para(`${stamp(x)}의 장부로 되돌릴까요?`), para('그 뒤에 적은 주문과 받은 돈, 휴대폰에서 적은 답은 사라집니다. 답을 기다리던 견적은 주소를 새로 만들어 다시 보내야 합니다. 되돌리기 바로 앞의 장부도 사본으로 남겨 둡니다.', 'tip'), acts(btn('이때로 되돌리기', { do: 'backupBack', id: x.id, digest: x.digest }, { cls: 'bad', key: 'y' }), btn('그대로 두기', { do: 'sure', id: '' }, { text: true, key: 'n' })))
        : h('div', { key: x.id, cls: 'ev' }, h('span', null, T(stamp(x)), h('small', null, T(`${BACK[x.why] || x.why}, 주문 ${num(x.count)}건`))), btn('되돌리기', { do: 'sure', id: `b:${x.id}` }, { small: true, text: true, key: 'b' })))) : para('아직 남겨 둔 사본이 없습니다. 주문이나 돈을 처음 고칠 때부터 남깁니다.', 'tip')) : f.said ? null : para('사본을 찾고 있습니다.', 'tip'),
      libraryBox(c),
      room.say ? para(room.say, 'tip') : null, para('이 PC를 잃어버리거나 고장 나면 사본도 함께 사라집니다.', 'tip')];
  },
  elsewhere(c) {
    return [headOf('자료', awayName(c.w), '업무 폴더를 바꾸면 적어 둔 것도 폴더마다 따로 보입니다. 그 폴더를 다시 연결하면 그대로 나옵니다.'), rowTable(c.w.elsewhere.map((x, i) => [`다른 폴더 ${i + 1}`, x.count ? `주문 ${num(x.count)}건` : '주문 없이 돈, 손님이나 재료 기록만 있음'])),
      c.w.elsewhere.some(x => x.bring) ? acts(c.w.elsewhere.map((x, i) => [x, i + 1]).filter(([x]) => x.bring).map(([x, n], i) => btn(c.w.elsewhere.length > 1 ? `다른 폴더 ${n}의 기록 옮겨 오기` : '이 폴더로 옮겨 오기', { do: 'bring', id: x.key }, { go: !i, key: `go:${x.key}` }))) : para('지금 폴더에 이미 적어 둔 것이 있어 옮겨 올 수 없습니다. 섞이지 않게 한 폴더씩 봅니다.', 'tip')];
  },
};
/* 손님 한 분께 보낼 한 달의 글. 거래 명세와 월말 정산 가운데 고른다. 주문의 「더 하기」와 손님 목록이 같은 것을 연다.
   열 때마다 새로 셈하고, 다 셈하기 전이나 빠진 기록이 있어 합계를 내지 못했으면 복사하지 못한다 */
const billForm = (c, code) => c.form(`bill:${code}`, () => ({ kind: '', month: '', of: '', text: '', whole: true, said: '' }));
const billNow = (c, code, f) => { const kinds = billKinds(c.w, code), kind = kinds.find(x => x[0] === f.kind) || kinds[0]; return { kinds, kind, month: kind?.[2].includes(f.month) ? f.month : kind?.[2][0] || '' }; };
export function billBox(c, code) {
  const n = `bill:${code}`, f = billForm(c, code), { kinds, kind, month } = billNow(c, code, f), close = btn('닫기', { do: 'closePanel' }, { text: true, key: 'b:close' });
  if (!kind) return [para('이 손님의 이름으로 건넨 주문이 없습니다.'), acts(close)];
  const [id, name, months] = kind, fresh = !!f.text && f.of === `${id} ${month}`;
  return [h('h3', { cls: 'sec' }, T(`${code} 손님의 ${name}`)), kinds.length > 1 || months.length > 1 ? h('div', { cls: 'fs' }, kinds.length > 1 ? field(`${n}|kind`, '어떤 글인가요', id, { options: kinds }) : null, months.length > 1 ? field(`${n}|month`, id === 'statement' ? '건넨 달' : '정산할 달', month, { options: months.map(m => [m, monthKo(m, c.w.today)]) }) : null) : null,
    f.said ? para(f.said, 'tip bad') : fresh ? draftBox({ label: f.whole ? '보낼 글' : '아직 보낼 수 없습니다', text: f.text }) : para(`${josa(name, '을/를')} 만들고 있습니다.`, 'tip'), fresh && !f.whole ? para('적힌 주문에 받은 돈과 받은 날을 적으면 합계까지 셈합니다.', 'tip') : null,
    fresh && id === 'monthEnd' ? closeBox(c,code,month,f.report) : null,
    acts(btn(`${name} 복사`, { do: 'copyText', text: f.text, ok: `${josa(name, '을/를')} 복사했습니다. 손님께 보내 주세요.` }, { go: true, off: !fresh || !f.whole, key: 'go:bill' }), f.said ? btn('다시 만들기', { do: 'billAgain', code }, { key: 'b:again' }) : null, close)];
}
export async function billRead(c, code, open = '') {
  const f = billForm(c, code);
  if (open) f.month = open;
  const { kind, month } = billNow(c, code, f);
  Object.assign(f, { of: '', said: '' });
  c.draw();
  if (!kind) return;
  const of = `${kind[0]} ${month}`, still = () => { const now = billNow(c, code, f); return c.forms[`bill:${code}`] === f && `${now.kind?.[0]} ${now.month}` === of; };
  await c.quiet(async () => {
    try {
      const { response } = await (kind[0] === 'monthEnd' ? c.daily('ledger', { op: 'monthEnd', code, month }) : c.daily('growth', { op: 'statement', code, month }));
      if (still()) Object.assign(f, { of, text: response.text, whole: response.complete !== false, report: response });
    } catch (e) { if (!e.message) throw e; if (still()) f.said = e.message; }
  });
}
/* 장부 사본의 목록. 장부가 바뀌면(revision) 사본도 늘어나니 새로 받는다 */
const BACK = Object.freeze({ '변경 직전': '고치기 바로 앞', '직접 저장': '직접 만든 사본', '복원 직전': '되돌리기 바로 앞' });
const backupForm = c => c.form('d:backup', () => ({ list: null, of: '', busy: false, said: '' }));
async function backupRead(c) {
  const f = backupForm(c), of = c.data?.revision;
  if (f.busy || f.of === of) return;
  f.busy = true;
  await c.quiet(async () => {
    try { const { response } = await c.daily('ledger', { op: 'backups' }); Object.assign(f, { list: response.snapshots, of, said: '' }); } catch (e) { if (!e.message) throw e; Object.assign(f, { of, said: e.message }); } finally { f.busy = false; }
  });
}
/* 손님 자리에서 지금 보는 것. 적던 글은 손님마다 따로 쥐어, 다른 손님을 열어 보고 와도 남는다 */
const people = () => ({ edit: '', call: '', bill: '' });
const personAt = one => `d:person:${one?.code || ''}`;
const personForm = (c, one) => c.form(personAt(one), () => ({ code: '', memo: one?.memo || '', issues: one?.issues ? String(one.issues) : '', renewal: one?.renewal || '' }));
const countOf = s => (String(s).trim() ? numOf(s) : 0);
function personPanel(f, one, any, people) {
  const say = one ? '' : nameSay(f.code, people);
  const issues = countOf(f.issues), fine = issues !== null && issues >= 0 && issues <= 999, changed = one && (f.memo.trim() !== one.memo || issues !== (one.issues || 0) || f.renewal !== (one.renewal || ''));
  return h('section', { key: 'pf', cls: 'pan', 'data-pan': 'person' }, one ? h('h3', { cls: 'sec' }, T(`${one.code} 손님`)) : null, h('div', { cls: 'fs' }, one ? null : field(`${personAt(one)}|code`, '알아볼 이름', f.code, { max: 28, hint: '단골 01' }), field(`${personAt(one)}|memo`, '메모', f.memo, { max: 300, wide: true, hint: '견과류를 못 드심' }),
    one ? [field(`${personAt(one)}|issues`, '불만을 말씀하신 일', f.issues, { num: true, unit: '번', max: 3 }), field(`${personAt(one)}|renewal`, '재계약하기로 한 날', f.renewal, { type: 'date', note: '그날이 되면 연락할 글과 함께 알려 드립니다.' })] : null),
  acts(btn(one ? '손님 고치기' : '손님 더하기', { do: 'personSave' }, { go: true, off: one ? !changed || !fine : !f.code.trim() || !!say, key: 'go:person' }), any ? btn('닫기', { do: 'closePanel' }, { text: true, key: 'b:close' }) : null), para(say || '전화번호 같은 연락처는 적지 않습니다.', say ? 'tip bad' : 'tip'));
}
/* 확정한 주문을 만들기에 모자란 재료와, 이미 주문해 둔 재료. 재료표가 있는 가게에만 선다.
   주문한 것은 준비하는 날까지 오는 양만 살 양에서 빼고, 받으면 재고표에 옮겨 적기 전까지 앱이 더해서 셈한다 */
function buyBox(c) {
  const p = buyPlan(c.w), t = c.w.today, f = c.panel === 'buy' ? c.forms[`d:buy:${c.s.buy}`] : null, coming = p.coming.filter(x => x.open), past = p.coming.filter(x => !x.open).slice(0, 5);
  if (!p.need.length && !p.rows.length && !p.coming.length) return null;
  const small = (label, act, o = {}) => btn(label, act, { small: true, ...o }), ref = x => x.ref;
  const doing = x => (c.s.sure === `got:${ref(x)}` ? h('span', { key: 'q', cls: 'qs' }, small('적었어요', { do: 'buyStep', op: 'receive', ref: ref(x), posted: true }, { key: 'y' }), small('아직이요', { do: 'buyStep', op: 'receive', ref: ref(x), posted: false }, { key: 'l' }), small('닫기', { do: 'sure', id: '' }, { text: true, key: 'n' }))
    : c.s.sure === `void:${ref(x)}` ? h('span', { key: 'v', cls: 'qs' }, small('정말 취소하기', { do: 'buyStep', op: 'voidBuy', ref: ref(x) }, { cls: 'bad', key: 'y' }), small('그대로 두기', { do: 'sure', id: '' }, { text: true, key: 'n' }))
      : x.state === 'received' ? small('재고표에 적었어요', { do: 'buyStep', op: 'reconcile', ref: ref(x) }, { key: 'b' })
        : h('span', { key: 'e', cls: 'qs' }, x.batches?.length ? null : small('받았어요', { do: 'sure', id: `got:${ref(x)}` }, { key: 'g' }), x.state === 'ordered' ? small('보냈대요', { do: 'buyStep', op: 'ship', ref: ref(x) }, { text: true, key: 's' }) : null, small('취소', { do: 'sure', id: `void:${ref(x)}` }, { text: true, key: 'c' })));
  // 준비하는 날보다 늦게 오는 재료는 그 주문에 쓰지 못한다. 적기 전에 말한다
  const tardy = (x, eta) => { const day = (c.w.growth.stock.risks || []).filter(r => r.name === x.name && r.date < eta).map(r => r.date).sort()[0]; return day ? para(`${dayKo(day, t)} 준비할 주문에는 늦습니다. 더 일찍 받을 수 있는지 확인해 주세요.`, 'tip bad') : null; };
  const order = x => h('section', { key: `o:${x.name}`, cls: 'pan', 'data-pan': 'buy' }, h('h3', { cls: 'sec' }, T(`${x.name} 주문한 것으로 적기`)), h('div', { cls: 'fs' }, field(`d:buy:${x.name}|qty`, '주문한 양', f.qty, { unit: f.unit, max: 12 }), field(`d:buy:${x.name}|eta`, '받기로 한 날', f.eta, { type: 'date', min: t })), tardy(x, f.eta),
    acts(btn('주문했다고 적기', { do: 'buySave' }, { go: true, off: !AMOUNT.test(f.qty.replaceAll(',', '').trim()) || !Number(f.qty.replaceAll(',', '')) || !f.eta || f.eta < t, key: 'go:buy' }), btn('닫기', { do: 'closePanel' }, { text: true, key: 'b:close' })));
  return [h('section', { key: 'buy', cls: 'evs' }, sub(T(p.short ? `사야 할 재료 ${num(p.short)}가지${p.total ? `, 모두 ${p.total}` : ''}` : '받아 둔 주문에 모자란 재료가 없습니다')),
    p.need.map(x => [h('div', { key: x.name, cls: 'ev bad' }, h('span', null, T(x.name), h('small', null, T(x.buy)), h('small', null, T(x.say))), x.order ? small('주문했어요', { do: 'buyOpen', name: x.name }, { expanded: f?.name === x.name, key: 'b' }) : null), f?.name === x.name ? order(x) : null]), p.rows.length ? rowTable(p.rows) : null,
    p.missing.length ? h('ul', { key: 'miss', cls: 'facts' }, p.missing.map((x, i) => h('li', { key: `${i}` }, T(x)))) : null, p.draft ? draftBox({ label: '거래처에 보낼 글', text: p.draft }, { do: 'copyText', text: p.draft, ok: '글을 복사했습니다. 거래처에 보내 주세요.' }) : null),
  coming.length ? h('section', { key: 'come', cls: 'evs' }, sub('주문한 재료'), coming.map(x => h('div', { key: ref(x), cls: `ev${x.late ? ' bad' : ''}` }, h('span', null, T(x.title), h('small', null, T(c.s.sure === `got:${ref(x)}` ? '받은 만큼 재고표에도 적으셨나요? 아직이면 앱이 더해서 셈합니다.' : x.say))), doing(x)))) : null,
  supplyBox(c),
  past.length ? [sub('지난 재료 주문'), rowTable(past.map(x => [x.title, x.say]))] : null];
}
const AMOUNT = /^\d{1,9}(?:\.\d{1,6})?$/;
/* 가격표, 예약, 재고. 붙여 넣어 읽고, 체크한 것만 저장한다 */
const setForm = (c, k) => c.form(`d:${k}`, () => ({ text: '', said: '', bad: false, rows: [...c.w.setup.saved[k].map(r => ({ r, on: true })), ...(c.w.setup.candidates[k] || []).filter(r => !c.w.setup.saved[k].some(x => same(x, r))).map(r => ({ r, on: false }))] }));
function setView(c, k) {
  const x = SETS[k], f = setForm(c, k), on = f.rows.filter(y => y.on), saved = c.w.setup.saved[k], dirty = on.length !== saved.length || on.some(y => !saved.some(z => same(z, y.r))), known = k === 'prices' ? c.w.setup.known : k === 'stock' ? c.w.setup.stock : [], typed = !!f.text.trim(), calm = k === 'stock' && (c.panel === 'lot' || c.panel === 'buy' && buyPlan(c.w).need.some(y => y.order && y.name === c.s.buy));
  return [headOf('자료', x.name, x.lead), k === 'stock' ? buyBox(c) : null,
    h('section', { key: 'in', cls: 'pan' }, field(`d:${k}|text`, '엑셀에서 복사하거나 한 줄에 하나씩 적기', f.text, { rows: 4, max: 16000, wide: true, hint: x.hint, note: `차례는 ${x.keys}입니다.` }), acts(btn('읽기', { do: 'setRead', kind: k }, { go: !calm && (typed || !dirty), off: !typed, key: 'go:read' }), k === 'prices' ? btn('가격표 사진 고르기', { do: 'pickFile', for: 'prices' }, { key: 'b:photo' }) : null), f.said ? para(f.said, f.bad ? 'tip bad' : 'tip') : null),
    f.rows.length ? h('section', { key: 'rows', cls: 'cks' }, h('div', { cls: 'ln' }, h('h3', { cls: 'sec' }, T(`${num(f.rows.length)}${x.unit} 가운데 ${num(on.length)}${x.unit} 고름`)), btn(on.length === f.rows.length ? '모두 빼기' : '모두 고르기', { do: 'setAll', kind: k, on: on.length !== f.rows.length }, { small: true, text: true })),
      f.rows.map((y, i) => { const [a, b] = x.line(y.r, c.w.today); return tick(`d:${k}|#${i}`, [a, b].filter(Boolean).join(', '), y.on); })) : null,
    dirty ? acts(btn(`고른 ${josa(`${num(on.length)}${x.unit}`, '으로/로')} 저장`, { do: 'setSave', kind: k }, { go: !calm && !typed, key: 'go:save' }), btn('처음대로', { do: 'setBack', kind: k }, { text: true, key: 'b:back' })) : null,
    known.length ? [sub(k === 'prices' ? '사업계획서에 있는 가격' : '업무 폴더에 있는 재고'), rowTable(known.map(r => x.line(r, c.w.today))), para(k === 'prices' ? '사업계획서의 가격은 내 가게 정보에서 고칩니다.' : '재고는 업무 폴더의 표가 먼저입니다.', 'tip')] : null,
    c.w.setup.notices.length ? h('ul', { key: 'notes', cls: 'facts' }, c.w.setup.notices.map((t, i) => h('li', { key: `${i}` }, T(t)))) : null];
}

/* ── 누른 일 ── */
export const cardActs = {
  cardPick: (c, a) => c.run(() => c.ops('choose', { id: a.id, choice: a.choice }, { look: cardLook(a.id, c) }), '저장했습니다.'),
  cardSave: (c, a) => c.run(async () => { const { data } = await c.ops('export', { id: a.id }, { look: cardLook(a.id, c) }); c.toast(data?.message || '파일로 저장했습니다.'); }, ''),
};
const cardLook = (id, c) => d => { const x = (d?.cards || []).find(y => y.id === id); return x ? cardPlan(x, c.now()).look : null; };
/* 되돌리면 적던 칸의 주문이 없거나 판이 달라졌을 수 있다. 새로 받은 문의만 남긴다 */
const backTo = c => { for (const k of Object.keys(c.forms)) if (k !== 'q:new') c.drop(k); };
export const dataActs = {
  ...hoursActs, ...recordActs, ...supplyActions,
  ...cardActs,
  backupNow: c => c.run(async () => { await c.daily('ledger', { op: 'backupNow' }); c.drop('d:backup'); }, '지금 장부를 사본으로 남겼습니다.'),
  backupBack: async (c, a) => { if (await c.run(() => c.daily('ledger', { op: 'restore', snapshot: a.id, digest: a.digest, approved: true }), '장부를 되돌렸습니다. 답을 기다리던 견적은 다시 만들어 보내 주세요.')) { c.s.sure = ''; backTo(c); c.draw(); } },
  backupAgain: c => { Object.assign(backupForm(c), { of: '', said: '' }); return backupRead(c); },
  buyOpen: (c, a) => {
    const x = buyPlan(c.w).need.find(y => y.name === a.name), at = `d:buy:${a.name}`;
    if ((c.panel === 'buy' && c.s.buy === a.name) || !x?.order) { c.open(''); return; }
    c.renew(at); c.form(at, () => ({ name: x.name, qty: x.order.qty, unit: x.order.unit, eta: addDay(c.w.today, 1), ref: refOf('B', c.w.today, c.now()) }));
    c.s.buy = a.name; c.open('buy');
  },
  buySave: async c => {
    const at = `d:buy:${c.s.buy}`, f = c.forms[at], count = f.qty.replaceAll(',', '').trim();
    const late = c.w.growth.stock.risks?.some(r => r.name === f.name && r.date < f.eta);
    const notice = late ? '준비일보다 늦게 도착합니다. 거래처에 일정을 확인해 주세요.' : '올 때까지 살 재료에서 뺍니다.';
    if (await c.run(() => c.daily('ledger', { op: 'buy', item: f.name, unit: f.unit, qty: count, ref: f.ref, eta: f.eta, approved: true }), `${josa(`${f.name} ${qty(count + f.unit)}`, '을/를')} 주문한 것으로 적었습니다. ${notice}`)) { c.drop(at); c.open(''); }
  },
  buyStep: async (c, a) => {
    const say = a.op === 'ship' ? '거래처가 보낸 것으로 적었습니다.' : a.op === 'voidBuy' ? '재료 주문을 취소한 것으로 적었습니다.' : a.op === 'reconcile' ? '이제 재고표에 적힌 양만 봅니다.' : a.posted ? '받은 것으로 적었습니다.' : '받은 만큼 재고에 더해 셈합니다. 재고표에 옮겨 적은 뒤 다시 눌러 주세요.';
    if (await c.run(() => c.daily('ledger', { op: a.op, ref: a.ref, approved: true, ...(a.op === 'receive' ? { posted: a.posted } : {}) }, { look: w => w.growth.stock.purchases.find(x => x.ref === a.ref) }), say)) { c.s.sure = ''; c.draw(); }
  },
  billAgain: (c, a) => billRead(c, a.code),
  month: (c, a) => c.run(() => c.ops('month', { month: monthShift(c.data?.month, a.by) }), ''),
  refresh: c => c.run(() => c.reload(), '자료를 다시 읽었습니다.'),
  folder: (c, a) => c.run(async () => { const { data } = await c.ops(a.run); c.s.sure = ''; c.toast(data?.message || (a.run === 'open' ? '폴더를 열었습니다.' : '저장했습니다.')); }, ''),
  bring: (c, a) => c.run(() => c.studio('bring', { key: a.id, approved: true }), '적어 둔 것을 이 폴더로 옮겨 왔습니다.'),
  personOpen: (c, a) => { const one = peopleOf(c.w).find(x => x.code === a.code); c.renew(personAt(one)); c.form('d:people', people).edit = one?.code || ''; c.open('person'); },
  personSave: async c => {
    const one = peopleOf(c.w).find(x => x.code === c.forms['d:people'].edit), f = personForm(c, one), code = one?.code || f.code.trim(), issues = countOf(f.issues), memo = f.memo.trim();
    if (await c.run(async () => {
      if (one && (issues !== (one.issues || 0) || f.renewal !== (one.renewal || ''))) await c.daily('growth', { op: 'retention', code, issues, renewal: f.renewal });
      if (!one || memo !== one.memo) await c.daily('ledger', { op: 'customer', code, memo, edit: !!one });
    }, one ? '손님 정보를 고쳤습니다.' : '손님을 더했습니다.')) { c.drop(personAt(one)); c.open(''); }
  },
  personBill: async (c, a) => { c.form('d:people', people).bill = a.code; c.open('bill'); await billRead(c, a.code); if (c.panel === 'bill') c.showPanel('bill'); },
  personCall: (c, a) => { c.form('d:people', people).call = a.code; c.draw(); },
  personCopy: async (c, a) => { const p = callsOf(c.w).find(x => x.code === a.code); if (p && await c.copy(p.call.draft)) { c.s.copied = `call:${a.code}`; c.draw(); } },
  personAsked: (c, a) => c.run(() => c.daily('growth', { op: 'asked', code: a.code, approved: true }), a.later ? '한 달 뒤에 다시 알려 드립니다.' : '연락했다고 적었습니다. 한 달 동안은 다시 권하지 않습니다.'),
  personDrop: async (c, a) => { if (await c.run(() => c.daily('ledger', { op: 'forget', code: a.code, approved: true }), '메모와 손님 표시를 지웠습니다. 주문은 그대로입니다.')) { const f = c.form('d:people', people); c.drop(personAt(a)); c.drop(`bill:${a.code}`); c.s.sure = ''; if ([f.edit, f.bill][['person', 'bill'].indexOf(c.panel)] === a.code) c.open(''); else c.draw(); } },
  setRead: (c, a) => readSet(c, a.kind),
  setAll: (c, a) => { for (const y of setForm(c, a.kind).rows) y.on = a.on; c.draw(); },
  setBack: (c, a) => { c.drop(`d:${a.kind}`); c.draw(); },
  setSave: async (c, a) => {
    const s = c.w.setup.saved, f = setForm(c, a.kind), rows = f.rows.filter(y => y.on).map(y => y.r), next = { prices: s.prices, bookings: s.bookings, stock: s.stock, [a.kind]: rows };
    if (await c.run(() => c.daily('setup', { op: 'apply', industry: s.industry, ...next, approved: true }, { look: w => w.setup.saved }), `${SETS[a.kind].name} ${josa(`${num(rows.length)}${SETS[a.kind].unit}`, '을/를')} 저장했습니다.`)) {
      // 아직 읽지 않았거나 읽지 못한 줄은 적던 칸에 그대로 남긴다
      c.drop(`d:${a.kind}`);
      if (f.text.trim()) Object.assign(setForm(c, a.kind), { text: f.text, bad: f.bad, said: f.bad ? '읽지 못한 줄은 남겨 두었습니다. 고쳐서 다시 읽어 주세요.' : '' });
      c.draw();
    }
  },
};
async function readSet(c, kind) {
  const f = setForm(c, kind), text = f.text;
  await c.run(async () => {
    const { response } = await c.daily('setup', { op: 'preview', kind, text });
    const added = response.rows.filter(r => !f.rows.some(y => same(y.r, r))), name = r => plain(SETS[kind].id(r));
    // 재고처럼 날마다 고쳐 적는 것은 새로 읽은 줄이 앞의 줄을 대신한다. 둘 다 두면 이름이 겹쳐 저장되지 않는다
    const miscut = y => kind === 'prices' && !response.rows.some(r => same(r, y.r)) && response.rows.some(r => tornFrom(r, y.r));
    const rest = f.rows.filter(y => !miscut(y) && !added.some(r => name(r) === name(y.r))), swapped = f.rows.length - rest.length;
    f.rows = [...rest, ...added.map(r => ({ r, on: true }))];
    for (const y of f.rows) if (response.rows.some(r => same(r, y.r))) y.on = true;
    f.bad = response.errors.length > 0;
    f.said = `${num(response.rows.length)}줄을 읽었습니다.${swapped ? ` 이미 있던 ${josa(`${num(swapped)}${SETS[kind].unit}`, '은/는')} 새로 읽은 값으로 바꿨습니다.` : ''}${f.bad ? ` ${response.errors.map(num).join(', ')}번째 줄은 읽지 못했습니다. ${SETS[kind].mend || '고쳐서 다시 읽어 주세요.'}` : ' 맞는지 보고 저장해 주세요.'}`;
    // 읽는 동안 더 적은 글은 지우지 않고, 읽은 글 가운데 못 읽은 줄만 앞에 남긴다
    const left = f.bad ? text.normalize('NFKC').split(/\r?\n/).filter((_, i) => response.errors.includes(i + 1)).join('\n') : '';
    f.text = f.text === text ? left : [left, f.text.startsWith(text) ? f.text.slice(text.length).replace(/^\r?\n/, '') : f.text].filter(Boolean).join('\n');
  }, '');
}
export function recordField(c, form, name) {
  if (name !== 'sure' && (form.startsWith('lot:') || form.startsWith('close:'))) c.forms[form].sure = false;
}
export function dataField(c, form, name, value) {
  recordField(c, form, name);
  if (form.startsWith('bill:')) return void billRead(c, form.slice(5));
  const m = /^d:(prices|bookings|stock)$/.exec(form);
  if (!m) return;
  if (name[0] === '#') { const y = c.forms[form].rows[Number(name.slice(1))]; if (y) y.on = value; delete c.forms[form][name]; } else c.forms[form].said = '';
}
/* 가격표 사진. 읽은 글을 칸에 넣고, 확인한 뒤 읽게 한다 */
export async function dataFile(c, kind, file) {
  if (kind !== 'prices') return false;
  const f = setForm(c, 'prices');
  await c.run(async () => {
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 6 * 1024 * 1024) throw Error('6MB 이하의 PNG나 JPG 그림을 골라 주세요.');
    const { response } = await c.studio('capture', { image: await c.base64(file) }), own = f.text.trim();
    // 먼저 적어 둔 글은 지우지 않고 그 아래에 잇는다
    f.text = own ? `${own}\n${response.text}` : response.text;
    f.bad = false;
    f.said = '사진에서 읽은 글입니다. 틀린 글자를 고친 뒤 읽기를 눌러 주세요.';
  }, '');
  return true;
}
