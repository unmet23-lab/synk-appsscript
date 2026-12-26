/* 솔리오 장부의 종이 영수증(2026-12-24). 본체 쪽 짝은 src/solio-receipt.cjs, 장부에 붙는 접점은 solio-tax-part.mjs다. DOM이 없다.
   「오늘」에 줄 하나(check)가 선다: 사진 받는 중, 읽는 중, 한 장씩 확인하기, 또렷하게 읽은 것 한 번에 확인하기, 받지 못한 사진 알리기.
   사진과 읽은 값을 나란히 보이고, 솔리오가 자신 없는 칸에만 「확인해 주세요」를 붙인다. 장부에 어떻게 적히는지는 누르시기 전에 한 줄로 말한다.
   솔리오가 또렷하게 읽은 것은 한 장씩 여쭙지 않고 마지막에 목록으로 보여 한 번에 끝내시게 한다. 화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
const NAME = '종이 영수증', EXT = ['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp'];
/* 본체의 PAYS(solio-receipt-tax.cjs)와 같은 열쇠. [열쇠, 고르는 칸의 글, 목록에 설 짧은 이름] */
export const PAY = Object.freeze([['card', '카드 영수증', '카드 영수증'], ['proof', '현금영수증, 지출증빙용', '현금영수증'], ['home', '현금영수증, 소득공제용', '현금영수증'], ['plain', '간이영수증, 현금으로 냄', '간이영수증'], ['sent', '간이영수증, 계좌로 보냄', '간이영수증'], ['bill', '종이 세금계산서', '세금계산서'], ['note', '종이 계산서, 면세', '계산서']]);
/* 고르는 칸의 열쇠. 돈을 돌려받은 전표도 종류와 한 칸에서 고르신다. 본체에는 종류와 취소를 나눠 보낸다 */
const BACK = '-back', KINDS = [...PAY.map(([k, label]) => [k, label]), ['card' + BACK, '카드 취소, 돌려받은 돈'], ['proof' + BACK, '현금영수증 취소, 돌려받은 돈'], ['bill' + BACK, '세금계산서 취소, 돌려받은 돈']], split = kind => ({ pay: kind.replace(BACK, ''), back: kind.endsWith(BACK) });
const SELLER = [['', '일반 가게'], ['simple', '간이과세 가게'], ['free', '면세 가게']];
const kindKo = pay => PAY.find(([k]) => k === pay)?.[2] || '영수증', isNote = pay => pay === 'bill' || pay === 'note', hasVat = pay => pay === 'card' || pay === 'proof' || pay === 'bill', hasCat = pay => pay === 'plain' || pay === 'sent' || pay === 'home';
const FAIL = {
  HEIC: '이 컴퓨터가 아이폰 사진(HEIC)을 열지 못했습니다. 아이폰 설정의 카메라, 포맷에서 「높은 호환성」을 고르시면 다음 사진부터 바로 읽습니다.', IMAGE: '사진 파일을 열지 못했습니다. 망가진 파일일 수 있습니다.',
  UNREAD: '사진에서 글자를 읽지 못했습니다.', LOST: '보관해 둔 사진을 찾지 못했습니다.', BLIND: '이 컴퓨터에서는 사진의 글자를 읽지 못합니다.',
};
const WHY = { IMAGE: '사진이 아니거나 열 수 없는 파일입니다. jpg, png, heic, webp 사진만 받습니다.', BIG: '40MB가 넘는 사진입니다. 크기를 줄여 다시 넣어 주세요.', OPEN: '파일을 열지 못했습니다. 다른 곳에 복사한 뒤 다시 넣어 주세요.', FULL: '사진을 보관하지 못했습니다. 저장 공간을 비우고 다시 넣어 주세요.', MANY: '한 번에 100장까지 받습니다. 나머지는 이어서 넣어 주세요.' };
const RECOUNT = '날짜를 고치셔서 장부를 다시 셉니다. 어떻게 적었는지는 누르시면 바로 말씀드립니다.', HOME = '사진은 이 컴퓨터 안에서만 읽고 밖으로 보내지 않습니다.', NOTVAT = '미용실, 목욕탕, 영화관, 병원처럼 카드로 내도 부가세를 빼 주지 않는 곳', TREAT = '접대에 쓰신 돈이면 장부에서 그 거래의 분류를 「접대」로 바꿔 주세요. 그래야 부가세를 빼지 않습니다.', CASH = '현금으로 돌려받으신 것은 장부에 따로 적지 않습니다. 앞서 넣으신 영수증을 고치거나 빼 주세요.';

const two = n => String(n).padStart(2, '0'), dayLong = d => `${Number(d.slice(0, 4))}년 ${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
/* 적으신 날짜. 「2026-09-03」, 「26.9.3」, 「9월 3일」, 「20260903」을 알아듣는다. 해를 적지 않으셨으면 오늘에서 가장 가까운 지난 날로 본다. 2월 29일은 몇 해 앞일 수 있다. 모르면 '' */
export function dayOf(text, today) {
  const t = String(text ?? '').trim(), all = /^(20\d\d|\d\d)(\d\d)(\d\d)$/.exec(t) || /^(20\d\d|\d\d)\s*[^\d\s]\s*(\d{1,2})\s*[^\d\s]\s*(\d{1,2})\s*[.일]?$/.exec(t), short = all ? null : /^(\d{1,2})\s*[^\d\s]\s*(\d{1,2})\s*[.일]?$/.exec(t); if (!all && !short) return '';
  const real = (y, m, d) => { const s = `${y}-${two(m)}-${two(d)}`, at = Date.parse(s + 'T00:00:00Z'); return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === s ? s : ''; };
  if (all) return real(all[1].length === 2 ? '20' + all[1] : all[1], all[2], all[3]);
  for (let y = Number(today.slice(0, 4)), n = 0; n <= 8; n++) { const s = real(y - n, short[1], short[2]); if (s && s <= today) return s; } return '';
}
/* 칸의 열쇠. 덮은 횟수(turn)를 붙여, 그만두거나 빼신 장을 다시 펼치면 적다 마신 글이 아니라 장부의 값이 선다 */
const slot = now => now.id + (now.turn ? ':' + now.turn : ''), idOf = rest => rest.split(':')[0], ROW = 'ops:tax-receipt-check';
/* 칸에 지금 서 있는 글. 고치신 것이 있으면 그것이고, 없으면 솔리오가 읽은 값이다 */
const shown = (now, ui, x) => { const { v } = now, put = (name, was) => String(ui.fields[x.field(name, slot(now))] ?? was ?? ''), kind = put('pay', v.pay + (v.back ? BACK : '')); return { kind, ...split(kind), date: put('date', v.date), name: put('name', v.name), no: put('no', v.no ? v.no.replace(/^(\d{3})(\d\d)(\d{5})$/, '$1-$2-$3') : ''), g: put('g', v.g ? x.num(v.g) : ''), vat: put('vat', v.vat === undefined ? '' : x.num(v.vat)), free: put('free', v.free ? x.num(v.free) : ''), cat: put('cat', v.cat), seller: put('seller', v.seller) }; };
/* 칸의 글을 본체의 값으로 읽은 것. 본체가 찾아 둔 같은 거래와 셈은 본체가 본 값으로 한 것이라, 그 값을 고치시면(moved) 더는 맞지 않는다. 다시 찾는 일은 누르신 뒤에 본체가 한다. vat: 비어 있으면 undefined(적혀 있지 않은 것), 0원이라고 적으셨으면 0이다. freed: 면세 금액이 달라졌는가, dated: 날짜가 달라졌는가, other: 날짜나 합계가 달라졌는가, renamed: 이름이 달라졌는가 */
function heard(now, t, x, today) {
  const { v } = now, date = dayOf(t.date, today), name = t.name.replace(/\s+/g, ' ').trim(), no = t.no.replace(/[\s-]/g, ''), g = x.amountOf(t.g), dated = date !== (v.date || ''), other = dated || g !== (v.g || 0), renamed = name !== (v.name || '');
  return { date, name, no, g, vat: t.vat.trim() ? x.amountOf(t.vat) : undefined, freed: x.amountOf(t.free) !== (v.free || 0), dated, other, renamed, moved: other || renamed || no !== (v.no || '') };
}
/* 칸의 글 → 본체로 보낼 부탁. 고치실 곳이 있으면 {fail} */
export function wants(now, ui, x, today) {
  const t = shown(now, ui, x), { date, name, no, g } = heard(now, t, x, today), vat = t.vat.trim(), free = ui.fields[x.field('free', slot(now))] === undefined ? null : t.free.trim(), zero = v => /^0+\s*원?$/.test(v);
  if (!date) return { fail: t.date.trim() ? '날짜를 2026-09-03처럼 적어 주세요.' : '날짜를 적어 주세요.' };
  if (!name) return { fail: '산 곳의 이름을 적어 주세요.' };
  if (no && !/^\d{10}$/.test(no)) return { fail: '사업자번호는 숫자 열 자리입니다. 적혀 있지 않으면 비워 두시면 됩니다.' };
  if (!g) return { fail: '합계를 숫자로 적어 주세요.' };
  if (hasVat(t.pay) && vat && !x.amountOf(vat) && !zero(vat)) return { fail: '부가세를 숫자로 적어 주세요. 따로 적혀 있지 않으면 비워 두시면 됩니다.' };
  if (hasVat(t.pay) && free && !x.amountOf(free) && !zero(free)) return { fail: '면세로 산 금액을 숫자로 적어 주세요. 없으면 비워 두시면 됩니다.' };
  return { id: now.id, date, name: name.slice(0, 60), no, g, pay: t.pay, ...(hasVat(t.pay) && vat ? { vat: x.amountOf(vat) } : {}), ...(hasVat(t.pay) && free !== null ? { free: x.amountOf(free) } : {}), ...((hasCat(t.pay) || now.cats) && t.cat ? { cat: t.cat } : {}), ...(now.seller ? { seller: t.seller } : {}), ...(t.back || now.v.back ? { back: t.back } : {}) };
}

/* ── 한 장 확인하기 ── */
function fieldsOf(now, ui, x) {
  const t = shown(now, ui, x), known = !now.fail && !now.blank && !now.again, mark = (k, none = '읽지 못했습니다') => (!known || now.sure[k] ? {} : { side: t[k] ? '확인해 주세요' : none }), field = (name, label, more) => ({ key: x.field(name, slot(now)), label, value: t[name], max: 60, ...more }), pick = list => list.map(([value, label]) => ({ value, label }));
  return [
    field('pay', '영수증 종류', { value: t.kind, options: pick(KINDS.some(([k]) => k === t.kind) ? KINDS : [...KINDS, [t.kind, '돌려받은 돈의 영수증']]), ...mark('pay') }),
    field('date', '산 날', { max: 20, hint: '2026-09-03', ...(now.dated ? { side: '읽지 못해 사진을 찍은 날로 채웠습니다' } : mark('date')) }),
    field('name', '산 곳', { hint: '영수증에 적힌 가게 이름', ...mark('name') }),
    field('no', '산 곳의 사업자번호', { max: 14, hint: '적혀 있지 않으면 비워 두세요', ...(hasCat(t.pay) && !t.no ? {} : mark('no')) }),
    field('g', '합계', { max: 14, num: true, unit: '원', ...mark('g') }),
    ...(hasVat(t.pay) ? [field('vat', '그 가운데 부가세', { max: 14, num: true, unit: '원', hint: '없으면 비워 두세요', ...mark('vat', '적혀 있는지 봐 주세요') })] : []),
    ...(hasVat(t.pay) && now.v.free ? [field('free', '그 가운데 면세로 산 금액', { max: 14, num: true, unit: '원', hint: '없으면 비워 두세요', ...mark('free') })] : []),
    ...(hasCat(t.pay) || now.cats ? [field('cat', '무엇을 사셨나요', { options: pick((now.cats || [t.cat]).map(c => [c, c])) })] : []),
    ...(now.seller ? [field('seller', '산 곳은 어떤 가게인가요', { options: pick(SELLER) })] : []),
  ];
}
/* 본체의 말에 적으신 금액을 넣는다. {vat}나 {g}가 든 말은 부가세를 빼 준다는 말이다 */
const fill = (text, { vat, g }, x) => text.replace('{vat}', x.won(vat || 0)).replace('{g}', x.won(g || 0));
/* 돌려받은 전표. 앞서 산 것에서 뺀 부가세가 있으면 도로 더하고, 전표에 부가세가 적혀 있지 않으면 어떻게 보는지 말한다. 뺀 적이 있는지는 본체가 장부를 세워 보고 안다(now.flat). 칸을 고치셨으면 앞서 산 것이 달라질 수 있어 단정하지 않는다 */
function backLine(now, t, h) {
  const only = '돌려받은 돈이라, 앞서 적은 지출을 그만큼 도로 덜어 냅니다.', loose = h.moved || (h.freed && h.vat === undefined);
  if (!hasVat(t.pay) || h.vat === 0 || now.flat === 'shop' || (!loose && now.flat?.[h.vat === undefined ? 0 : 1])) return only;
  return `${loose ? `${only} 앞서 뺀 부가세가 있으면 그것도 도로 더합니다.` : '돌려받은 돈이라, 앞서 적은 지출과 부가세를 그만큼 도로 덜어 냅니다.'}${h.vat === undefined ? ' 부가세가 적혀 있지 않아 합계의 11분의 1로 봅니다. 면세로 사신 것이면 부가세 칸에 0을 적어 주세요.' : ''}`;
}
/* 이대로 누르시면 장부에 어떻게 되는가. 고치지 않으셨으면 본체가 미리 세어 본 것(say, look)을 그대로 말하고, 고치셨으면 미리 받은 말(here, ways, tiers) 가운데 적으신 값에 맞는 것을 고른다. 날짜에 따라 달라지는 것(shifts)이면 날짜를 고치셨을 때 단정하지 않는다. t: 칸의 글, h: heard의 답, own: 우리 가게가 준 영수증인가 */
function fateLine(now, t, h, own, x) {
  if (!h.g || own || (!h.moved && (filed(now) || now.dup || now.paid?.kind === 'ii' || (now.twin && !now.twin.swap && !now.again)))) return '';
  if (t.back && hasCat(t.pay)) return CASH;
  const named = h.renamed ? 1 : 0, same = !h.moved && h.vat === now.v.vat, say = (same ? now.say : hasVat(t.pay) || t.pay === 'note' ? ((!h.moved && now.here) || now.ways?.[named])?.[h.vat ? (h.no ? 2 : 1) : 0] : now.tiers?.say[named][h.g > now.tiers.at ? 1 : 0]) || '', told = fill(say, h, x);
  const text = t.back ? backLine(now, t, h) : h.dated && now.shifts ? RECOUNT : `${told}${told !== say && (h.renamed ? t.pay !== 'bill' : now.look) ? ` ${NOTVAT}이면 부가세 칸을 비워 주세요.` : ''}`;
  return text && h.moved ? `${text} 같은 거래가 이미 있으면 새로 적지 않고 한 건으로 셉니다.` : text;
}
/* 카드 내역이나 계산서에 있는 거래와 한 건인가. 통장에서 나간 돈은 증빙이 아니라 영수증을 장부에 적는다 */
const filed = now => !!now.met && now.met.kind !== 'bank', PLACE = { biz: '카드와 현금영수증 내역', ii: '받은 세금계산서' };
const sameLine = ({ met }, x) => `${met.kind === 'bank' ? `통장에서 ${x.dayKo(met.date)} ${met.name} 앞으로 나간 돈과` : `${PLACE[met.kind]}에 있는 ${x.dayKo(met.date)} ${met.name} 거래와`} ${met.sure === false ? '같아 보이지만 날짜나 이름이 조금 달라 확실하지 않습니다. 같은 거래가 맞는지 봐 주세요. 그대로 두시면' : '같아 보입니다.'} ${met.kind === 'bank' ? '두 번 세지 않고' : '새로 적지 않고'} 한 건으로 셉니다.`;
/* 장부가 스스로 한 건으로 묶는 것. 계산서의 대금을 카드나 계좌로 내신 것이거나, 카드로 내신 것의 계산서다. mine: 앞서 넣으신 다른 영수증인가 */
function paidLine({ paid }, x) {
  const at = `${x.dayKo(paid.date)} ${paid.name}`, one = '두 번 세지 않고 한 건으로 셉니다.';
  if (paid.kind === 'ii') return `${paid.mine ? `앞서 넣으신 ${at} 종이 계산서` : `${PLACE.ii}에 있는 ${at} 거래`}의 대금을 내신 영수증 같습니다. ${one} 부가세는 그 계산서대로 셉니다.`;
  return `${paid.kind === 'bank' ? `통장에서 ${at} 앞으로 나간 돈으로` : paid.mine ? `앞서 넣으신 ${at} 영수증으로` : `${PLACE.biz}에 있는 ${at} 결제로`} 내신 것 같습니다. ${one}`;
}
/* 앞서 넣으신 같은 거래의 영수증. 종류가 다르면 그 종류를 말한다. 이미 적은 것을 고치시는 중이면 빼시라고 하지 않는다 */
function twinLine({ twin, again, dup }, unlike, x) {
  const at = `${x.dayKo(twin.date)} ${twin.name || '같은 날'} ${x.won(twin.g)}`;
  if (again) return dup ? `${at} 영수증과 같은 거래로 보입니다. 이대로 고치시면 그 영수증으로 한 번만 셉니다.` : `같은 거래의 ${at} 영수증도 넣으셨습니다. 두 번 세지 않습니다.`;
  return unlike ? `${at} ${kindKo(twin.pay)}${isNote(twin.pay) ? '를' : '을'} 이미 넣으셨습니다. 같은 거래면 이 사진은 빼 주세요.` : `${at} 영수증을 이미 넣으셨습니다. 같은 영수증이면 이 사진은 빼 주세요.`;
}
/* 새 영수증이 자리를 넘겨받아 따로 서게 된 영수증 */
const outLine = (out, x) => `그 거래와 한 건으로 세던 ${x.dayKo(out.date)} ${out.name} ${x.won(out.g)} 영수증은 이제 따로 셉니다.`;
const handLine = (hand, x, tail) => `장부에 직접 적으신 ${x.dayKo(hand.date)} ${hand.name} ${x.won(hand.g)}과 금액이 같습니다. 같은 거래면 ${tail}`;
/* 놓으신 사진을 본체가 받지 못한 까닭. 다음에 놓으실 때까지 남아 있어, 확인하실 것을 가리지 않고 그 위에 한 줄로 말한다 */
const failLine = ui => (ui.failed ? { text: `놓으신 사진을 받지 못했습니다. ${ui.failed}` } : null);
const badBlock = (last, x) => (last?.bad?.length ? { t: 'files', title: '받지 못한 사진', side: `${x.num(last.bad.length)}장`, rows: last.bad.map(f => ({ name: f.name || '이름 없는 파일', text: WHY[f.why] || WHY.OPEN, bad: true })) } : null);
const againBlock = (last, x) => (last?.same?.length ? { t: 'list', title: '이미 넣으신 사진', side: `${x.num(last.same.length)}장`, rows: last.same.slice(0, 20).map(s => (s.date ? { k: x.dayKo(s.date), name: s.name, line: s.file, text: x.won(s.g), done: true } : { k: '', name: s.file || '영수증 사진', line: '맞는지 여쭙고 있습니다', text: '' })) } : null);

function cardRow(r, ui, x, today) {
  const { now } = r, many = r.wait > 1, t = shown(now, ui, x), h = heard(now, t, x, today), own = now.own && !h.no, first = now.twin && !now.twin.swap && !h.moved ? 'twin' : own ? 'own' : t.back && hasCat(t.pay) && !now.again ? 'cash' : '', unlike = !!now.twin && kindKo(now.twin.pay) !== kindKo(t.pay), bad = now.fail || (now.blank ? 'BLANK' : ''), blocks = [];
  const pic = !!now.src, photo = { t: 'photo', id: 'receipt:' + now.id, src: now.src || '', alt: now.src ? `영수증 사진 ${now.file}` : bad === 'LOST' ? '사진이 없습니다' : '이 사진은 여기서 보여 드리지 못합니다. 폴더를 열어 보면서 적어 주세요.', fields: fieldsOf(now, ui, x), ...(pic ? { act: 'show' } : {}) };
  const alerts = [failLine(ui)].filter(Boolean), inner = [...(pic ? [x.inner('show', '사진이 든 폴더 열기', 'do', { do: 'show', id: now.id })] : [])], tell = (text, act) => { if (act) inner.push(act); alerts.push({ text, ...(act ? { act: act.id } : {}) }); };
  if (first === 'twin') tell(twinLine(now, unlike, x));
  if (now.twin?.swap && !h.moved) tell(`같은 거래의 ${kindKo(now.twin.pay)}을 이미 넣으셨습니다. 맞다고 하시면 이 ${kindKo(t.pay)}${isNote(t.pay) ? '로' : '으로'} 바꿔 적고 한 건으로 셉니다.`, x.inner('two', '다른 거래의 영수증입니다', 'do', { do: 'two', id: now.id }));
  if (own) tell('우리 가게의 사업자번호가 적힌 영수증입니다. 손님께 드린 영수증이면 지출이 아니니 빼 주세요.');
  if (now.met && !h.moved) tell(sameLine(now, x), x.inner('apart', '다른 거래입니다', 'do', { do: 'apart', id: now.id }));
  if (now.paid && !h.moved) tell(paidLine(now, x));
  if (now.out && !h.moved) tell(outLine(now.out, x));
  if (filed(now) && now.treat && !h.moved) tell(now.treat === 'hand' ? TREAT : '접대에 쓰신 돈이라 그 거래의 부가세는 빼지 않습니다.');
  if (now.whole && h.g === now.v.g) tell(`영수증의 합계는 ${x.won(now.whole)}인데 포인트나 현금을 함께 쓰셨습니다. ${now.v.pay === 'card' ? `카드로 내신 ${x.won(now.v.g)}만 적습니다. 카드 내역의 금액과 같아야 두 번 세지 않습니다.` : `실제로 내신 ${x.won(now.v.g)}만 적습니다.`}`);
  if (now.hand && !h.other) tell(handLine(now.hand, x, '이 영수증을 적은 뒤 직접 적으신 것을 장부에서 지워 주세요.'));
  const fate = fateLine(now, t, h, own, x), waits = r.reading ? r.reading.of - r.reading.n : 0;
  blocks.push(photo, fate ? { t: 'say', text: fate } : null, alerts.length ? { t: 'alerts', rows: alerts } : null, badBlock(r.last, x));
  const lead = bad ? `${bad === 'BLANK' ? '영수증의 글자를 찾지 못했습니다.' : FAIL[bad]} ${bad === 'BLIND' && r.lang ? 'Windows 설정의 시간 및 언어에서 한국어 언어 팩을 넣으시면 다음부터 읽습니다. ' : ''}사진을 보면서 적어 주세요.${bad === 'BLANK' ? ' 영수증이 아니면 사진을 지우시면 됩니다.' : ''}`
    : now.again ? '고칠 칸만 바꾸고 눌러 주세요. 그 전까지 장부는 그대로입니다.' : first === 'twin' ? (unlike ? '같은 거래의 영수증을 이미 넣으신 것 같습니다.' : '같은 영수증을 두 번 찍으신 것 같습니다.') : first === 'own' ? '산 영수증인지 먼저 봐 주세요.' : first === 'cash' ? '돈을 돌려받으신 것이 맞는지 봐 주세요. 산 영수증이면 영수증 종류를 바꿔 주세요.' : `사진과 나란히 보고 틀린 칸만 고쳐 주세요.${r.clear && !now.easy ? ` 또렷하게 읽은 ${x.num(r.clear)}장은 마지막에 한 번에 보여 드립니다.` : ''}`;
  const done = (label, go) => x.act('ok', label, 'do', { ui: 'ok', id: now.id }, { go }), out = (label, tell, go) => x.act('no', label, 'do', { do: 'no', id: now.id, tell }, { go });
  const acts = now.again ? [done('이대로 고치기', true), x.act('erase', now.kept ? '영수증 빼기' : '장부에서 빼기', 'do', { do: 'erase', id: now.id }), x.act('next', '그만두기', 'do', { do: 'next', id: now.id })]
    : first === 'twin' ? [out(unlike ? '같은 거래이니 빼기' : '같은 영수증이니 빼기', unlike ? 'photo' : 'twin', true), x.act('two', unlike ? '다른 거래입니다' : '다른 영수증입니다', 'do', { do: 'two', id: now.id })]
      : first === 'own' ? [out('손님께 드린 영수증입니다', 'own', true), done('산 영수증이 맞습니다', false)]
        : first === 'cash' ? [out('적지 않고 빼기', 'cash', true)]
          : [done(bad ? '이렇게 적기' : '네, 맞습니다', true), bad ? out('사진 지우기', 'photo', false) : out('가게 지출이 아닙니다', '', false)];
  // 사진을 보이지 못하면 폴더를 여는 단추가 밖에 선다. 넷까지라 그때는 뒤로 미루기를 뺀다
  if (!pic && bad !== 'LOST') acts.push(x.act('show', '사진이 든 폴더 열기', 'open', { do: 'show', id: now.id })); else if (now.more) acts.push(x.act('next', '이 장은 뒤로', 'do', { do: 'next', id: now.id }));
  if (!now.again) acts.push(x.later());
  return x.item('check', { rank: 187, title: now.again ? '영수증 고치기' : `읽은 영수증 ${x.num(r.wait)}장 확인하기`, line: now.v.name ? `${now.v.name}${now.v.g ? ` ${x.won(now.v.g)}` : ''}` : now.file, meta: ui.given ? `${x.num(ui.given)}장 받는 중` : waits ? `${x.num(waits)}장 읽는 중` : '', fp: ['check', now.again ? now.id : '', r.wait],
    head: bad ? '사진을 보면서 적어 주세요' : now.again ? '영수증을 고칩니다' : first === 'cash' ? '현금으로 돌려받으신 영수증입니다' : first ? '이 영수증은 빼는 것이 맞아 보입니다' : many ? '읽은 값이 맞는지 봐 주세요' : '읽은 영수증이 맞나요', lead, blocks, note: now.again || bad ? '' : HOME, acts: [...acts.slice(0, 4), ...inner] });
}
/* ── 또렷하게 읽은 것 한 번에 확인하기 ── */
function sureRow(r, ui, x) {
  const list = r.sure, sum = list.reduce((a, s) => a + s.g, 0), more = r.clear - list.length;
  return x.item('check', { rank: 187, title: `읽은 영수증 ${x.num(r.wait)}장 확인하기`, line: `${list[0].name} 등 ${x.won(sum)}`, fp: ['check', '', r.wait], head: `또렷하게 읽은 영수증 ${x.num(list.length)}장입니다`,
    lead: '날짜와 금액이 맞는지 한 번만 봐 주세요. 맞다고 하시면 모두 장부에 적습니다.',
    blocks: [ui.failed ? { t: 'alerts', rows: [failLine(ui)] } : null, { t: 'list', title: '읽은 영수증', side: `모두 ${x.won(sum)}`, rows: list.map(s => ({ k: x.dayKo(s.date), name: s.name, line: `${kindKo(s.pay)}${s.vat ? `, 부가세 ${x.won(s.vat)}` : ''}${s.met ? `, ${s.met === 'ii' ? PLACE.ii : '카드 내역'}에 있어 한 건으로 셉니다` : ''}`, text: x.won(s.g) })) },
      list.some(s => s.look) ? { t: 'say', text: `${NOTVAT}이 있으면 「한 장씩 보기」에서 그 장의 부가세 칸을 비워 주세요.` } : null, more > 0 ? { t: 'say', text: `나머지 ${x.num(more)}장은 이어서 보여 드립니다.` } : null, badBlock(r.last, x)], note: HOME,
    acts: [x.act('all', '네, 모두 맞습니다', 'do', { do: 'okAll', ids: list.map(s => s.id) }, { go: true }), x.act('each', '한 장씩 보기', 'do', { do: 'each' }), x.later()] });
}
/* ── 받는 중, 읽는 중, 받지 못함 ── */
function waitRow(r, ui, x) {
  const { reading, last } = r || {}, given = ui.given;
  if (given) return x.item('check', { rank: 187, title: '영수증 사진을 받고 있습니다', line: '다른 일을 하셔도 됩니다.', meta: `${x.num(given)}장`, fp: ['given'], head: '영수증 사진 받는 중', lead: '사진을 이 컴퓨터의 장부에 보관하고 있습니다.', blocks: [], note: HOME, acts: [] });
  if (reading) return x.item('check', { rank: 187, title: '영수증 사진을 읽고 있습니다', line: '다른 일을 하셔도 됩니다.', meta: `${x.num(Math.min(reading.of, reading.n + 1))} / ${x.num(reading.of)}`, fp: ['reading'], head: '영수증 사진 읽는 중', lead: '날짜와 가게, 합계, 부가세를 읽고 있습니다. 다 읽으면 맞는지 한 번만 여쭙겠습니다.', blocks: [againBlock(last, x), badBlock(last, x)], note: HOME, acts: [] });
  if (ui.failed) return x.item('check', { rank: 187, title: '영수증 사진을 받지 못했습니다', line: ui.failed, fp: ['failed', ui.failed], head: '영수증 사진을 받지 못했습니다', lead: ui.failed, blocks: [], note: HOME, acts: [x.act('pick', '사진 다시 고르기', 'do', { do: 'pick' }, { go: true }), x.later()] });
  if (!last) return null;
  const same = last.same.length, bad = last.bad.length;
  return x.item('check', { rank: 187, title: bad ? `받지 못한 사진 ${x.num(bad)}장` : '이미 넣으신 영수증입니다', line: bad ? last.bad[0].name : last.same[0].name || last.same[0].file, fp: ['last', same, bad, last.bad[0]?.name || ''], head: bad ? '받지 못한 사진이 있습니다' : '이미 넣으신 영수증입니다',
    lead: same ? '같은 사진은 한 번만 받습니다. 장부는 그대로입니다.' : '', blocks: [againBlock(last, x), badBlock(last, x)], acts: [x.act('seen', '확인했어요', 'do', { do: 'seen' }, { go: true, ends: true }), x.act('pick', '다른 사진 고르기', 'do', { do: 'pick' })] });
}
function rows(s, ui, x) {
  const r = s.parts?.receipt;
  // 놓으신 사진을 받는 중이면 그 줄부터 세운다. 다만 확인하시던 장이 있으면 그 자리를 빼앗지 않고, 받는 중이라거나 받지 못했다고 그 장에서 말한다
  if (r?.now) return [cardRow(r, ui, x, s.today)];
  if (r?.sure?.length && !ui.given) return [sureRow(r, ui, x)];
  return [waitRow(r, ui, x)];
}

/* ── 장부의 판 ── */
function page(s, ui, x) {
  const r = s.parts?.receipt; if (!r || !(r.total || r.wait || r.reading)) return null;
  const all = Object.keys(r.years).sort(), year = all.includes(s.today.slice(0, 4)) ? s.today.slice(0, 4) : all.at(-1), y = r.years[year], inner = [], alerts = [], rest = all.filter(k => k !== year);
  const waits = r.wait + (r.reading ? r.reading.of - r.reading.n : 0), tell = (text, act) => { if (act) inner.push(act); alerts.push({ text, ...(act ? { act: act.id } : {}) }); };
  if (r.wait) tell(`맞는지 확인하실 영수증이 ${x.num(r.wait)}장 있습니다. 확인하시기 전에는 장부에 세지 않습니다.`, x.inner('goto', '확인하기', 'open', { ui: 'go', row: x.row('check') }));
  if (y?.over.n) tell(`한 번에 3만 원이 넘는 간이영수증이 ${x.num(y.over.n)}장, ${x.won(y.over.g)}입니다. 종합소득세를 낼 때 가산세 ${x.won(y.fine)}이 붙을 수 있습니다.`);
  if (y?.own.n) tell(`개인 돈으로 정하신 영수증 ${x.num(y.own.n)}장, ${x.won(y.own.g)}은 가게 비용으로 세지 않았습니다.`);
  if (y?.treat.n) tell(`3만 원이 넘는 접대 간이영수증 ${x.num(y.treat.n)}장, ${x.won(y.treat.g)}은 비용이 되지 않아 장부에 세지 않았습니다.`);
  if (r.met.hand) tell(`접대라고 하신 영수증 ${x.num(r.met.hand)}장이 이미 있는 거래와 한 건입니다. ${TREAT}`);
  const list = (which, name, label, what) => {
    const { n, from = 0, rows } = r[which], end = from + rows.length, out = rows.map((v, i) => { const a = x.inner(`${name}-${i}`, label, 'do', { do: name, id: v.id }); inner.push(a); return { k: x.dayKo(v.date), name: v.name, line: what(v), text: x.won(v.g), act: a.id }; });
    // 많으면 스무 장씩 넘겨 보신다
    if (n > rows.length) { const a = x.inner(`more-${which}`, end < n ? '다음 것 보기' : '처음부터 보기', 'do', { do: 'more', list: which }); inner.push(a); out.push({ k: '', name: `${x.num(n)}장 가운데 ${x.num(from + 1)}번째부터 ${x.num(end)}번째까지입니다`, line: '', text: '', act: a.id }); }
    return out;
  };
  return { label: NAME, head: y ? `${year}년에 넣은 영수증` : '종이 영수증',
    lead: y ? '종이 영수증에서 장부에 적은 것입니다. 카드 내역이나 계산서에 이미 있는 거래는 따로 세지 않습니다.' : waits ? '확인하신 영수증부터 장부에 적습니다.' : '장부에 따로 적은 영수증은 없습니다. 넣으신 영수증은 모두 이미 있는 거래와 한 건으로 셌습니다.',
    blocks: [
      y ? { t: 'sums', rows: [{ name: '영수증', text: x.num(y.n), unit: '장' }, { name: '합계', text: x.num(y.g), unit: '원' }, ...(y.vat ? [{ name: '낼 부가세에서 뺀 금액', text: x.num(y.vat), unit: '원' }] : []), ...(y.plain.n ? [{ name: '그 가운데 간이영수증', text: x.num(y.plain.g), unit: '원' }] : [])] } : null,
      alerts.length ? { t: 'alerts', rows: alerts } : null,
      r.met.n ? { t: 'list', title: '이미 있는 거래와 한 건으로 센 영수증', side: `${x.num(r.met.n)}장`, rows: list('met', 'apart', '다른 거래입니다', v => (v.kind === 'bank' ? '통장에서 나간 돈과 한 건입니다' : `${v.kind === 'ii' ? '받은 세금계산서에 있습니다' : '카드와 현금영수증 내역에 있습니다'}${{ self: ', 접대라 부가세는 빼지 않습니다', hand: ', 분류를 접대로 바꿔 주세요' }[v.treat] || ''}`)) } : null,
      r.dup.n ? { t: 'list', title: '두 번 넣으신 것 같아 한 번만 센 영수증', side: `${x.num(r.dup.n)}장`, rows: list('dup', 'two', '다른 영수증입니다', v => kindKo(v.pay)) } : null,
      r.none?.n ? { t: 'list', title: '비용이 되지 않아 세지 않은 접대 영수증', side: `${x.num(r.none.n)}장`, rows: list('none', 'see', '고치기', v => `${kindKo(v.pay)}, 카드나 지출증빙 현금영수증이 있어야 비용이 됩니다`) } : null,
      rest.length ? { t: 'table', rows: rest.reverse().map(k => [`${k}년`, `${x.num(r.years[k].n)}장, ${x.won(r.years[k].g)}`]) } : null,
    ].filter(Boolean),
    note: `${y ? `${year}년 영수증은 종이 원본을 ${dayLong(y.keep)}까지 두세요. 사진만으로는 종이를 대신하지 못합니다. ` : ''}${HOME}`,
    acts: [x.act('pick', '영수증 사진 넣기', 'do', { do: 'pick' }, { go: true }), x.act('paste', '복사한 그림 넣기', 'do', { do: 'paste' }), ...inner] };
}
/* 장부에서 영수증으로 적은 거래를 고르셨을 때 */
function told(r, s, x) {
  const id = r.refs[0]; if (!id) return null;
  const { says, treats, hands } = s.parts?.receipt || {}, more = hands?.includes(id) ? TREAT : says?.[id], treat = treats?.includes(id), ours = r.part === 'receipt' || r.raws?.[0]?.part === 'receipt' || !r.raws?.length;
  return { text: treat ? '카드와 현금영수증 내역에 있는 거래입니다. 종이 영수증에서 접대라고 하셔서 부가세를 빼지 않습니다.' : `${ours ? '종이 영수증을 보고 적은 거래입니다.' : '종이 영수증도 넣으신 거래입니다. 두 번 세지 않고 한 건으로 셌습니다.'}${more ? ` ${more}` : ''}`, acts: [x.act('see', '영수증 고치기', 'do', { do: 'see', id }), x.act('show', '사진이 든 폴더 열기', 'open', { do: 'show', id }), x.act('erase', treat || r.raws?.some(v => v.ref !== id) ? '영수증 빼기' : '장부에서 빼기', 'do', { do: 'erase', id })] };
}

/* ── 누르신 뒤 ── */
const LATER = '사진은 앱을 다시 켤 때 지웁니다.';
function okSaid(r, x) {
  const out = r.out ? ` ${outLine(r.out, x)}` : '';
  if (r.as === 'dup') return `같은 영수증이 이미 있어 한 번만 셌습니다.${r.treat === 'hand' ? ` ${TREAT}` : ''}`;
  if (r.as === 'met') return `이미 있는 거래라 한 건으로 셌습니다.${r.treat === 'hand' ? ` ${TREAT}` : r.treat ? ' 접대에 쓰신 돈이라 그 거래의 부가세는 빼지 않습니다.' : ''}${out}`;
  if (r.back) return `돌려받은 돈으로 장부에 적었습니다.${r.say ? ` ${r.say}` : ''}`;
  const more = `${out}${r.hand ? ` ${handLine(r.hand, x, '직접 적으신 것을 장부에서 지워 주세요.')}` : ''}`, paid = { bank: ' 통장에서 나간 돈과 한 건으로 셌습니다.', biz: ' 카드로 내신 결제와 한 건으로 셌습니다.', ii: ' 계산서와 한 건으로 셌습니다.' }[r.paid] || '';
  if (r.as === 'none') return `사진은 보관했고, 비용이 되지 않는 접대라 장부에는 세지 않았습니다.${more}`;
  return `${r.again ? '고친 값으로 장부에 다시 적었습니다.' : '장부에 적었습니다.'}${r.swap ? ' 앞서 넣으신 같은 거래의 영수증 대신 이것으로 셉니다.' : ''}${paid}${r.ask ? ' 부가세를 뺄 수 있는지는 「모르는 거래 정하기」에서 한 번 여쭙겠습니다.' : r.say ? ` ${fill(r.say, r, x)}` : ''}${more}`;
}
const got = (p, r) => (r.none ? { say: '' } : { say: r.n ? `영수증 사진 ${r.n}장을 받았습니다. 읽고 나서 맞는지 여쭙겠습니다.` : '', row: ROW });
const say = {
  pick: got, paste: got, okAll: (p, r) => `영수증 ${r.n}장을 장부에 적었습니다.${r.left ? ` ${r.left}장은 그 사이에 바뀌어 남겨 두었습니다.` : ''}`,
  no: p => (p.tell === 'twin' ? `같은 영수증을 뺐습니다. ${LATER}` : p.tell === 'photo' || p.tell === 'cash' ? `영수증을 뺐습니다. ${LATER}` : `장부에 적지 않습니다. ${LATER}`),
  // 카드 내역이나 계산서에 있는 거래와 통장에서 나간 돈은 영수증을 빼도 장부에 남는다
  erase: (p, r) => (r.kept === 'none' ? `영수증을 뺐습니다. ${LATER}` : r.kept ? `영수증을 뺐습니다. ${r.kept === 'twin' ? '같은 거래의 다른 영수증이 있어 그 거래는' : r.kept === 'bank' ? '통장에서 나간 그 돈은' : `${PLACE[r.kept]}에 있는 거래는`} 장부에 그대로 있습니다.${r.treat ? ' 접대라고 하신 표시도 함께 빠졌습니다.' : ''} ${LATER}` : `장부에서 뺐습니다. ${LATER}`),
  apart: () => '다른 거래로 따로 셉니다.', two: () => '다른 영수증으로 두었습니다.', show: (p, r) => (r.opened ? { say: '사진이 든 폴더를 열었습니다.' } : { ok: false, note: '사진이 든 폴더를 열지 못했습니다. 다시 눌러 주세요.' }), see: () => ({ say: '', row: ROW }),
};
const ui = {
  /* 맞습니다. 칸에 서 있는 글을 모아 보내고, 다 적었으면 그 장의 글을 비운다 */
  async ok(s, p, live, k) {
    const now = s.snap?.parts?.receipt?.now; if (!now || now.id !== p.id) return { ok: false, note: '그 사이에 목록이 바뀌었습니다. 다시 확인해 주세요.' };
    const { fail, ...input } = wants(now, s.ui, k.x, s.snap.today); if (fail) return { ok: false, note: fail };
    const r = await k.ask({ do: 'ok', ...input }); if (!r) return null;
    if (r.ok !== true) return k.fail(r);
    for (const key of Object.keys(s.ui.fields)) if (key.startsWith('tax:receipt:') && key.split(':')[3] === p.id) delete s.ui.fields[key];
    return { ok: true, say: okSaid(r, k.x), undo: k.undo(r) };
  },
};
const sort = name => (value, s, rest) => ({ do: 'sort', id: idOf(rest), [name]: value });

export const part = Object.freeze({
  key: 'receipt', name: NAME, rows, page, told, say, ui, pass: ['pick', 'paste', 'sort', 'no', 'erase', 'apart', 'two', 'show', 'see', 'next', 'each', 'more', 'seen'],
  fields: { pay: (value, s, rest) => ({ do: 'sort', id: idOf(rest), ...split(value) }), cat: sort('cat'), seller: sort('seller') }, forms: { add: { label: '영수증 넣기', run: { do: 'pick' } } }, drops: { ext: EXT, row: 'check' },
});
