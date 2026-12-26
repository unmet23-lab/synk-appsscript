// 증빙 끊기 갈래의 화면(2026-12-24): 「오늘」의 줄 셋(세금계산서 끊기, 현금영수증 끊기, 못 받은 돈 여쭙기)과 장부의 판 「세금계산서」, 장부에서 적는 칸. DOM이 없다. 접점은 solio-tax-part.mjs, 본체 쪽 짝은 src/solio-bill.cjs다.
// 기한과 세율, 기준 금액은 모두 본체(src/solio-bill-find.cjs)가 정한다. 여기서는 받은 값(s.parts.bill)을 글로 옮기기만 한다.
// 세금계산서와 현금영수증을 끊는 일은 사장님이 하신다. 화면은 대신 끊었다고 말하지 않는다. 화면 글에는 가운뎃점과 줄표를 쓰지 않는다.
import { num, won, dayKo, dayIn, gap, amountOf, tail } from './solio-tax-today.mjs';

const man = n => `${num(n / 1e4)}만 원`, str = v => (typeof v === 'string' ? v : ''), first = l => l.reduce((m, v) => (!m || v < m ? v : m), '');
const no3 = n => str(n).replace(/^(\d{3})(\d{2})(\d{5})$/, '$1-$2-$3');
/* 한 줄이나 판에 보이는 만큼. 조각 안의 단추는 한 자리에 예순 개까지라(solio-today-list.mjs의 BLOCK_ACTS_MAX) 다른 물음이 많으면 그만큼 덜 보인다 */
const LIST = 20, SIDE = 6, ROOM = 58;

/* ── ① 세금계산서 끊기 ── */
/* 비어 있거나 홈택스의 칸보다 길어서 엑셀을 만들 수 없는 것. 같은 거래처와 우리 가게는 한 번만 말한다. 거래처를 적으셨다가 되돌리셨으면 그 세금계산서에서 거래처를 다시 고르시게 한다 */
const NAMES = { name: ['상호', 35], boss: ['대표자 이름', 15], item: ['품목', 50] }, MINE = { myNo: ['사업자번호'], myName: NAMES.name, myBoss: NAMES.boss };
const lackText = (w, k) => (k === 'no' ? '사업자번호가 맞지 않습니다.' : k === 'same' ? '사업자번호가 우리 가게와 같습니다.' : str(w[k]).trim() ? `${NAMES[k][0]}${tail(NAMES[k][0], '이', '가')} 깁니다. 홈택스에는 한글 ${NAMES[k][1]}자까지 적을 수 있습니다.` : `${NAMES[k][0]}${tail(NAMES[k][0], '이', '가')} 비어 있습니다. 홈택스에 꼭 적어야 하는 칸입니다.`);
/* 우리 가게의 칸은 모자란 것만 말한다. 홈택스 파일에서 번호를 알았으면 상호와 이름만, 그 번호가 맞지 않으면 번호만 모자라기도 하다 */
function mineLack(w) {
  const l = w.lack.filter(k => MINE[k]).map(k => MINE[k]), [one, ...rest] = l.map(([n]) => n), what = one + (rest.length ? `와 ${rest.join(', ')}` : ''), need = what + tail(what, '을', '를'), long = l.filter(([, max]) => max).map(([n, max], i) => `${n}${tail(n, '은', '는')} ${i ? '' : '한글 '}${max}자`).join(', ');
  return { text: `세금계산서에 적힐 우리 가게의 ${need} 알려 주세요. 한 번만 적으시면 됩니다.${long ? ` ${long}까지입니다.` : ''}`, why: `${need} 적어 주세요.`, form: 'me', id: '', blank: true };
}
function lackOf(p, today) {
  const out = new Map();
  for (const w of p.wait) for (const k of w.lack) {
    const mine = k.startsWith('my'), lost = !mine && k !== 'item' && !p.whos.some(q => q.id === w.who), key = mine ? 'my' : k === 'item' ? 'item:' + w.id : lost ? 'lost:' + w.id : w.who;
    if (!out.has(key)) out.set(key, lost ? { text: `${dayIn(w.date, today)} 자 ${won(w.g)}의 거래처가 지워졌습니다. 다시 골라 주세요.`, why: '거래처가 지워졌습니다. 다시 골라 주세요.', form: 'bill', id: w.id, blank: false } : mine ? mineLack(w) : { text: `「${w.name || '거래처'}」의 ${lackText(w, k)}`, why: lackText(w, k), form: k === 'item' ? 'bill' : 'who', id: k === 'item' ? w.id : w.who, blank: k in NAMES && !str(w[k]).trim() });
  }
  return [...out.values()];
}
/* 적어 두신 것을 가른다. todo: 끊으실 것, able: 그 가운데 엑셀에 담는 것, hand: 옮겨 적으시는 면세 계산서, barred: 끊을 수 없는 것, late: 기한이 지난 것 */
function kindsOf(p) {
  const todo = p.wait.filter(w => w.kind !== 'none'), hand = todo.filter(w => w.kind === 'free'), able = todo.filter(w => w.kind !== 'free'), free = todo.length ? !able.length : p.can === 'free';
  return { todo, able, hand, barred: p.wait.filter(w => w.kind === 'none'), late: todo.filter(w => w.late), free, word: free ? '계산서' : '세금계산서' };
}
/* 기한이 지난 것이 있을 때의 말. 몇 건인지와 가산세를 나눠 준다 */
function lateText(late, { rule, paper }) {
  const { one, two } = rule.bill, more = paper !== 'corp' && late.every(w => w.kind === 'free') ? ` 지난해 매출이 ${man(rule.small)}에 못 미치거나 올해 문을 여셨으면 붙지 않습니다.` : '';
  return late.some(w => w.late === one) ? [`기한이 지난 것이 ${late.length}건 있습니다.`, `${dayKo(first(late.filter(w => w.late === one).map(w => w.last)))}까지 끊으시면 가산세가 공급가액의 ${one}%이고, 그 뒤에는 ${two}%입니다.${more}`] : [`기한이 많이 지난 것이 ${late.length}건 있습니다.`, `끊지 않은 것으로 보아 가산세가 공급가액의 ${two}% 붙습니다.${more}`];
}
const barText = (barred, { rule }) => `${[...new Set(barred.map(w => w.base + '년'))].sort().join('과 ')} 매출이 ${man(rule.simple)}보다 적다고 하셔서 ${barred.length}건은 세금계산서를 끊을 수 없습니다. 지우시고 손님께는 현금영수증을 끊어 주세요.`;
/* 간이과세자의 한 해 매출(base)로 가르는 일 */
const spanOf = base => `${Number(base) + 1}년 7월부터 ${Number(base) + 2}년 6월까지 간이과세자로 하신 일에`;
function billRow(s, x) {
  const p = s.parts.bill, { act, inner, open } = x, { wait, miss, firms, rule } = p, n = wait.length;
  if (!n && !miss.length && !firms.length) return null;
  // 한 번에 「끊었어요」 하시는 것(batch)은 본체와 같게 고른다
  const { todo, able, hand, barred, late, free, word } = kindsOf(p), batch = able.length ? able : hand;
  const dues = [...todo, ...firms].filter(w => !w.late).map(w => w.by), by = first(dues), days = by ? gap(s.today, by) : 99, lack = lackOf(p, s.today), blank = lack.every(l => l.blank), base = p.asks || barred[0]?.base || '';
  const blocks = [], acts = [], side = (id, label, kind, tax) => { acts.push(inner(id, label, kind, tax, { on: false })); return id; }, write = (id, label, form, key) => side(id, label, 'open', { ui: 'book', form, id: key });
  // 하나뿐인 일은 아래의 큰 단추가 맡는다. 그 줄에 같은 단추를 또 두지 않는다
  const lone = todo.length === 1, only = !todo.length && !miss.length && firms.length === 1;

  if (late.length) blocks.push({ t: 'say', strong: true, text: lateText(late, p).join(' ') });
  const alerts = [
    ...lack.slice(0, SIDE).map((l, i) => ({ text: l.text, act: write('lack' + i, '적기', l.form, l.id) })),
    ...todo.filter(w => w.twin).slice(0, SIDE).map((w, i) => ({ text: `「${w.name}」에 ${dayIn(w.twin.date, s.today)} 날짜로 끊으신 같은 금액의 ${word}가 홈택스 자료에 있습니다. 같은 것이면 눌러 주세요.`, act: side('twin' + i, '이미 끊었어요', 'do', { do: 'same', id: w.id, row: w.twin.id }) })),
    ...(p.stale ? [{ text: '엑셀을 만드신 뒤에 적으신 것이 바뀌었습니다. 엑셀을 다시 만들어 올려 주세요.' }] : []),
    ...(able.length && p.file?.extra ? [{ text: `만들어 둔 엑셀에는 이미 끊었다고 하신 ${p.file.extra}건도 들어 있습니다. 아직 올리지 않으셨으면 엑셀을 다시 만들어 주세요.` }] : []),
    ...(able.length && hand.length ? [{ text: `면세사업자이시던 때의 계산서 ${hand.length}건은 엑셀에 담기지 않습니다. 홈택스에서 따로 끊으시고 그 줄의 「끊었어요」를 눌러 주세요.` }] : []),
    ...(barred.length ? [{ text: barText(barred, p) }] : []),
    ...(p.asks ? [{ text: `간이과세자는 ${p.asks}년 매출이 ${man(rule.simple)} 이상일 때만 세금계산서를 끊을 수 있습니다. 그보다 적으셨거나 그 뒤에 문을 여셨으면 현금영수증을 끊으시면 됩니다.` }] : [])];
  if (alerts.length) blocks.push({ t: 'alerts', rows: alerts });
  if (base) { blocks.push({ t: 'choice', show: true, label: `${base}년 매출이 ${man(rule.simple)} 이상이었나요`, acts: ['simple.a', 'simple.b'] }); acts.push(inner('simple.a', '네, 넘었습니다', 'do', { do: 'rule', base, on: true }, { on: false }), inner('simple.b', '아닙니다', 'do', { do: 'rule', base, on: false }, { on: !p.asks })); }

  if (n) {
    // 채우거나 고르실 것이 있는 것부터 보인다
    const list = Math.min(LIST, Math.floor((ROOM - acts.length - 2 * (Math.min(miss.length, SIDE) + Math.min(firms.length, SIDE))) / 2)), odd = w => (w.lack.length || w.twin || w.kind === 'none' ? 0 : 1);
    blocks.push({ t: 'picks', rows: [...wait].sort((v, w) => odd(v) - odd(w)).slice(0, list).map((w, i) => ({ title: w.name || '거래처', text: num(w.g), done: false, why: `${dayIn(w.date, s.today)} ${w.item}`,
      gain: w.kind === 'none' ? '세금계산서를 끊을 수 없는 날짜입니다.' : w.late ? '기한이 지났습니다.' : w.got ? `돈은 ${dayIn(w.got, s.today)}에 들어왔습니다.` : '',
      a: write(`w${i}.a`, '고치기', 'bill', w.id), b: w.kind === 'none' ? side(`w${i}.b`, '지우기', 'do', { do: 'drop', id: w.id }) : lone ? '' : side(`w${i}.b`, '끊었어요', 'do', { do: 'sent', mark: p.mark, id: w.id }) })) });
    if (n > list) blocks.push({ t: 'say', text: `여기 보이는 ${list}건 말고 ${n - list}건이 더 있습니다.${free ? '' : ' 엑셀에는 모두 담습니다.'}` });
  }
  if (batch.length) {
    const all = k => won(batch.reduce((t, w) => t + w[k], 0));
    blocks.push({ t: 'table', rows: [...(free ? [] : [['공급가액', all('supply')], ['세액', all('vat')]]), ['합계', all('g'), true]] });
    if (free || p.file) {
      blocks.push({ t: 'say', text: free ? '홈택스에 로그인하시고 「계산서, 영수증, 카드」의 전자(세금)계산서 발급에서 전자계산서로 들어가 아래 값을 옮겨 적으시면 됩니다.' : `홈택스에 로그인하시고 「계산서, 영수증, 카드」의 전자(세금)계산서 발급에서 일괄발급으로 들어가 엑셀을 올려 주세요. 한 번 서명하실 때 ${rule.once}건까지 끊깁니다. 올라가지 않으면 아래 값을 옮겨 적으셔도 됩니다.` });
      blocks.push({ t: 'sheet', label: '홈택스에 적을 값', head: [p.day, '사업자번호', '상호', '대표자', '품목', '공급가액', ...(free ? [] : ['세액']), '영수나 청구'], rows: batch.slice(0, rule.once).map(w => [w.date, no3(w.no), w.name, w.boss, w.item, num(w.supply), ...(free ? [] : [num(w.vat)]), w.claim === '01' ? '영수' : '청구']) });
    }
  }
  if (miss.length) {
    blocks.push({ t: 'say', strong: true, text: '끊었다고 하셨는데 그 뒤에 넣으신 홈택스 자료에 없는 것입니다.' });
    blocks.push({ t: 'picks', rows: miss.slice(0, SIDE).map((m, i) => ({ title: m.name || '거래처', text: num(m.g), done: false, why: `${dayIn(m.date, s.today)} 날짜로 적으셨습니다.`, gain: m.other ? `홈택스에는 같은 금액이 ${dayIn(m.other.date, s.today)} 날짜로 있습니다.` : m.upto ? `넣으신 홈택스 자료에는 ${dayIn(m.upto, s.today)} 것까지 들어 있습니다.` : '',
      a: m.other ? side(`m${i}.a`, '그것이 맞아요', 'do', { do: 'same', id: m.id, row: m.other.id }) : side(`m${i}.a`, '끊은 것이 맞아요', 'do', { do: 'miss', id: m.id, ok: true }), b: side(`m${i}.b`, '아직 안 끊었어요', 'do', { do: 'miss', id: m.id, ok: false }) })) });
  }
  if (firms.length) {
    blocks.push({ t: 'say', strong: true, text: `회사에서 들어온 돈인데 ${word}를 찾지 못한 것입니다.${firms.length > SIDE ? ` ${firms.length}건 가운데 ${SIDE}건을 먼저 보입니다.` : ''}` });
    if (firms.some(f => !f.sure)) blocks.push({ t: 'say', text: '그 무렵의 홈택스 매출 자료가 모두 있지 않아, 앞서 끊으신 것의 돈일 수도 있습니다. 이미 끊으셨으면 그 자료를 넣어 주세요.' });
    blocks.push({ t: 'picks', rows: firms.slice(0, SIDE).map((f, i) => ({ title: f.name, text: num(f.g), done: false, why: `${f.whole ? `${dayIn(f.date, s.today)}에 들어온 ${won(f.whole)}에서 세금계산서보다 더 보내신 돈입니다.` : `${dayIn(f.date, s.today)}에 들어왔습니다.`} ${f.late ? `끊을 기한은 지났고, 지금 끊으시면 가산세가 ${f.late}%입니다.` : `${dayKo(f.by)}까지 끊으시면 됩니다.`}`,
      gain: '', a: only ? '' : write(`f${i}.a`, `${word} 적기`, 'bill', 'from:' + f.id), b: side(`f${i}.b`, '넘기기', 'do', { do: 'pass', id: f.id, g: f.g }) })) });
  }

  const go = { go: true }, many = able.length && hand.length ? `엑셀에 든 ${able.length}건 끊었어요` : batch.length > 1 ? '모두 끊었어요' : '끊었어요', sent = more => act('sent', many, 'do', { do: 'sent', mark: p.mark }, { ends: true, ...more }), add = open('more', n ? '하나 더 적기' : `${word} 적기`, { form: 'bill' }), file = (label, more) => act('file', label, 'do', { do: 'file', mark: p.mark }, more);
  const main = !todo.length ? (miss.length ? [x.hometax('홈택스에서 확인하기')] : firms.length ? [open('first', firms.length > 1 ? '맨 위의 것부터 적기' : `${word} 적기`, { form: 'bill', id: 'from:' + firms[0].id }, go)] : []) : lack.length ? [open('fill', blank ? '빈칸 채우기' : '바로잡기', { form: lack[0].form, id: lack[0].id }, go), sent(), add]
    : free ? [x.hometax('홈택스 열기', go), sent(), add]
    : p.file ? [sent(go), file(p.file.extra ? '엑셀 다시 만들기' : '폴더와 홈택스 다시 열기'), add] : [file('엑셀 만들고 홈택스 열기', go), sent(), add];
  // 이번 달에 적으신 것은 다음 달이 되어야 급해진다. 오늘 적으신 것과 달이 넘어간 것, 여쭐 것은 바로 보인다
  const now = !!(late.length || miss.length || barred.length || wait.some(w => w.fresh) || [...todo, ...firms].some(w => w.date.slice(0, 7) < s.today.slice(0, 7)));
  const title = todo.length ? `${word} ${todo.length}건 끊기` : barred.length ? `끊을 수 없는 세금계산서 ${barred.length}건 정리하기` : miss.length ? `홈택스에 없는 ${word} ${miss.length}건 확인하기` : `${word}가 없는 회사 입금 ${firms.length}건 보기`;
  const line = todo.length ? (late.length ? `기한이 지난 것이 ${late.length}건 있습니다.` : `${dayKo(first(todo.map(w => w.by)))}까지입니다.${lack.length ? (blank ? ` 빈칸 ${lack.length}개를 먼저 채워 주세요.` : ` 먼저 바로잡으실 곳이 ${lack.length}군데 있습니다.`) : p.file ? ' 엑셀은 만들어 두었습니다.' : free ? '' : ' 홈택스에 올릴 엑셀을 만들어 드립니다.'}`) : barred.length ? '간이과세자가 세금계산서를 끊을 수 없는 기간입니다.' : miss.length ? '끊었다고 하셨는데 홈택스 자료에 없습니다.' : firms.some(f => f.late) ? `기한이 지난 것이 ${firms.filter(f => f.late).length}건 있습니다.` : `${dayKo(by)}까지 끊으시면 됩니다.`;
  return x.item('list', { band: now ? 'now' : 'week', rank: late.length ? 36 : days <= 3 ? 37 : now ? 184 : 784, title, line, fp: [p.mark, ...miss.map(m => m.id), ...firms.map(f => f.id)],
    lead: !todo.length ? '' : lack.length ? `${blank ? '빈칸만 채우시면' : '아래에 적힌 것만 바로잡으시면'} 홈택스에 그대로 올릴 엑셀을 만들어 드립니다.` : free ? '면세사업자의 계산서는 홈택스에서 직접 끊으시면 됩니다. 적으실 값을 아래에 모아 두었습니다.' : p.file ? `「${p.file.name}」${p.file.n > 1 ? `부터 파일 ${p.file.n}개를` : ' 파일을'} 홈택스에 올려 끊으셨으면 「${many}」를 눌러 주세요.` : '적어 두신 것을 홈택스 일괄발급에 그대로 올릴 엑셀로 만들고, 그 폴더와 홈택스를 열어 드립니다. 끊는 일은 홈택스에서 사장님이 하십니다.',
    blocks, note: !todo.length ? '' : p.paper ? `${p.paper === 'corp' ? '법인은' : `${p.paper}년 매출이 ${man(rule.paper)} 이상이라`} 종이로 끊으시면 가산세가 붙습니다. 홈택스에서 끊어 주세요.` : `나중에 홈택스에서 받은 매출 ${word} 파일을 넣으시면 솔리오가 맞춰 보고 확인해 드립니다.`, acts: [...main, ...acts] });
}

/* ── ② 현금영수증 끊기 ── */
function cashRow(s, x) {
  const p = s.parts.bill, { cash: c, rule } = p, { act, inner } = x, n = c.now.length;
  if (c.must === 'no' || (!n && !c.old.n)) return null;
  const acts = [], day = d => (d === s.today ? '오늘' : dayKo(d)), side = (id, label, tax) => { acts.push(inner(id, label, 'do', tax, { on: false })); return id; };
  const rows = (n ? c.now : c.old.list).slice(0, LIST).map((w, i) => {
    const got = `${dayIn(w.date, s.today)}에 받으셨습니다.`;
    return { title: w.name, text: num(w.g), done: false, a: side(`c${i}.a`, '끊었어요', { do: 'cash', id: w.id, g: w.g, ans: 'done' }), b: side(`c${i}.b`, '매출이 아니에요', { do: 'cash', id: w.id, g: w.g, ans: 'own' }),
      why: !n ? got : s.today <= w.by ? `${got} ${day(w.by)}까지 끊으시면 됩니다.` : `${got} ${rule.days}일이 지났습니다. ${day(w.half)}까지 끊으시면 가산세가 ${rule.late}%로 줄어듭니다.`, gain: w.whole ? `가까운 날에 받으신 것까지 더하면 ${won(w.whole)}입니다. 한 건의 값이면 끊으셔야 합니다.` : '' };
  });
  const blocks = [], rest = (n || c.old.n) - rows.length, sure = c.must === 'yes';
  if (!sure) blocks.push({ t: 'choice', show: true, label: c.word ? `${c.word} 업종으로 보고 알려 드립니다. 맞으신가요?` : '사진과 영상 촬영, 학원, 병원, 피부와 손톱 관리, 숙박, 인테리어, 옷 대여처럼 나라가 정한 업종이신가요? 아니시면 손님이 달라고 하실 때만 끊으시면 됩니다.', acts: [side('must.a', '맞습니다', { do: 'rule', must: 'yes' }), side('must.b', '아닙니다', { do: 'rule', must: 'no' })] });
  blocks.push({ t: 'picks', rows });
  if (rest > 0) blocks.push({ t: 'say', text: `여기 보이는 ${rows.length}건 말고 ${rest}건이 더 있습니다. 정하시는 대로 이어서 보입니다.` });
  if (n) blocks.push({ t: 'table', rows: [['손님 번호를 모르실 때 쓰는 번호', rule.number], ...(c.old.n ? [['그보다 앞서 받으신 것', `${c.old.n}건, ${won(c.old.sum)}`]] : [])] });
  const note = `${c.upto ? `현금영수증 자료는 ${dayKo(c.upto)}까지 있습니다. 그 뒤에` : '현금영수증 자료가 아직 없습니다.'} 이미 끊으셨으면 「끊었어요」를 눌러 주세요. ${sure ? '' : '나라가 정한 업종이면 '}받은 날부터 ${rule.half}일이 지났을 때 그 금액의 ${rule.never}%가 가산세로 붙습니다.`;
  if (!n) return x.item('cash', { band: 'week', rank: 786, title: `현금영수증을 찾지 못한 입금 ${c.old.n}건 살펴보기`, line: `모두 ${won(c.old.sum)}입니다.`, fp: c.old.list.map(w => w.id), lead: '가게 매출이라고 답하신 입금 가운데 카드와 현금영수증, 세금계산서 자료에 없는 것입니다.', blocks, note,
    acts: [act('old', '지난 것은 넘기기', 'do', { do: 'old', mark: c.old.mark }, { ends: true }), ...acts] });
  const by = first(c.now.map(w => w.by)), late = by < s.today;
  return x.item('cash', { rank: late ? 36 : gap(s.today, by) <= 1 ? 38 : 183, title: `현금영수증 ${n}건 끊기`, line: late ? `기한이 지난 것이 있습니다. 받은 날부터 ${rule.half}일 안에 끊으시면 가산세가 줄어듭니다.` : `가장 급한 것은 ${day(by)}까지입니다.`, fp: c.now.map(w => w.id),
    lead: `통장에 들어왔는데 카드와 현금영수증, 세금계산서 자료에서 찾지 못한 돈입니다. ${sure ? '' : '나라가 정한 업종은 '}${man(rule.min)}부터 손님이 말씀하지 않으셔도 받은 날부터 ${rule.days}일 안에 끊어야 합니다. 카드 단말기나 홈택스에서 끊으시면 됩니다.`, blocks, note,
    acts: [x.hometax('홈택스 열기', { go: true }), act('number', '번호 복사', 'copy', { ui: 'number', text: rule.number }), ...acts] });
}

/* ── ③ 못 받은 돈 여쭙기 ── */
const total = (l, f) => l.reduce((t, x) => t + f(x), 0), gotOf = o => total(o.list, b => total(b.parts, q => q.g)), allOf = o => total(o.list, b => b.g);
/* 거래처에 보낼 글. 이미 보내셨을 수도 있어 재촉하지 않고 여쭙는다 */
export function askText(o, shop, today = '') {
  const days = [...new Set(o.list.map(b => dayIn(b.date, today)))], got = gotOf(o), all = allOf(o), n = o.list.length, word = o.list[0].word;
  const when = days.length > 3 ? `${days[0]}부터 ${days.at(-1)}까지` : `${days.join(', ')} 자로`, what = `${when} 끊어 드린 ${word} ${n > 1 ? `${n}장, 모두 ` : ''}${won(all)}`;
  const body = got && Math.abs(all - got - o.left) <= 1000 ? `${what} 가운데 ${won(got)}은 잘 받았습니다. 남은 ${won(o.left)}은 언제쯤 보내 주실 수 있는지 여쭙니다.` : all === o.left ? `${what}이 아직 통장에 보이지 않아 여쭙니다.` : `${when} 끊어 드린 ${word}에서 남은 ${won(o.left)}이 아직 통장에 보이지 않아 여쭙니다.`;
  return `안녕하세요${shop ? `, ${shop}입니다` : ''}.\n${body}\n이미 보내셨으면 보내신 날을 알려 주세요. 제가 다시 살펴보겠습니다. 아직이시면 편하신 날을 알려 주시면 됩니다.\n감사합니다.`;
}
function dueRow(s, ui, x, o, i) {
  const p = s.parts.bill, { act } = x, day = d => dayIn(d, s.today), key = x.field('say', o.mark), text = ui.fields?.[key] ?? askText(o, p.shop.name, s.today), got = gotOf(o), cut = allOf(o) - got - o.left, one = o.list.length === 1 ? o.list[0] : null, bills = one ? `${day(one.date)} 자 ${one.word}` : `끊으신 ${o.list[0].word} ${o.list.length}장`, paid = what => ({ do: 'paid', key: o.key, mark: o.mark, what });
  const rows = o.list.slice(0, SIDE).flatMap(b => [[`${day(b.date)} 자 ${b.word}`, won(b.g)], ...b.parts.slice(0, SIDE).map(q => [`${day(q.date)}에 들어온 돈`, won(q.g)]), [b.said ? '받기로 한 날' : '한 달이 된 날', day(b.due)]]);
  return x.item('due-' + o.key, { rank: 191 + i / 1000, title: `${o.name}에서 못 받은 ${won(o.left)} 여쭙기`, line: `${bills}${got ? `에서 ${won(got)}만 들어왔습니다` : '의 입금이 통장에 없습니다'}. ${day(p.upto)}까지의 자료로 보았습니다.`, fp: [o.mark],
    lead: '이미 보내셨을 수도 있으니, 재촉하지 않고 여쭙는 글로 준비했습니다.',
    blocks: [{ t: 'table', rows: [...rows, ...(cut > 1000 ? [['취소하거나 깎아 드린 돈', won(cut)]] : []), ['남은 돈', won(o.left), true]] }, { t: 'fields', id: 'say', one: true, fields: [{ key, label: '보낼 글', side: '고쳐 쓰셔도 됩니다', value: text, max: 600, multi: true }] }],
    note: `${day(o.since)}부터의 통장 자료로 보았습니다. 그 앞이나 다른 통장, 현금으로 받으셨으면 「받았어요」를 눌러 주세요.`,
    acts: [act('copy', s.talk ? '복사하고 카카오톡 열기' : '글 복사', 'copy', { ui: 'talk', text }, { go: true, disabled: !text.trim() }), act('got', '받았어요', 'do', paid('got'), { ends: true }), act('later', '일주일 뒤에 다시', 'do', paid('later'), { ends: true }), act('stop', '그만 알리기', 'do', paid('stop'), { ends: true })] });
}

function rows(s, ui, x) {
  const p = s?.parts?.bill;
  // 못 받은 돈의 줄을 몇 곳까지 세울지는, 손으로 적으신 것과 같은 줄을 뺀 뒤에 solio-tax-once.mjs가 정한다
  return !p ? [] : [billRow(s, x), cashRow(s, x), ...p.owed.map((o, i) => dueRow(s, ui, x, o, i))].filter(Boolean);
}

/* ── 장부의 판 ── */
/* 못 받은 돈 모두. 일주일 뒤로 미루신 것도 아직 못 받은 돈이라 함께 센다. 「내 가게」의 「가게 돈」에 서는 수와 판에 서는 수가 여기서 같아진다 */
function dueOf(p) {
  const list = [...p.owed, ...p.later], bills = list.flatMap(o => o.list);
  return { list, n: bills.length, g: total(list, o => o.left), word: bills.length && bills.every(b => b.word === '계산서') ? '계산서' : '세금계산서' };
}
const shop = s => { const p = s.parts?.bill, due = p && dueOf(p); return due?.n ? [{ k: 'owed', text: `${due.word} ${due.n}건 ${won(due.g)}` }] : []; };
/* 판의 첫 글. 지금 하실 일 하나만 말한다. → [머리말, 이어지는 말] */
function headOf(s, p, { todo, barred, late, word }, due, lack) {
  const n = todo.length, by = first(todo.map(w => w.by)), ask = p.asks ? `간이과세자는 ${p.asks}년 매출이 ${man(p.rule.simple)} 이상일 때만 세금계산서를 끊을 수 있습니다. 아래 「기준」에서 먼저 답해 주세요.` : '';
  return late.length ? [late.length < n ? `${word} ${n}건 가운데 ${late.length}건은 기한이 지났습니다` : `${word} ${n}건의 기한이 지났습니다`, [lateText(late, p)[1], ask].filter(Boolean).join(' ')]
    : n ? [`${word} ${n}건을 ${by === s.today ? '오늘' : dayKo(by)}까지 끊어 주세요`, ask || !lack.length ? ask : `${lack.every(l => l.blank) ? `빈칸 ${lack.length}개를 먼저 채워` : `${lack.length}군데를 먼저 바로잡아`} 주세요. 아래에 점으로 표시해 두었습니다.`]
    : barred.length ? [`끊을 수 없는 세금계산서가 ${barred.length}건 있습니다`, barText(barred, p)]
    : p.miss.length ? [`홈택스 자료에 없는 ${word}가 ${p.miss.length}건 있습니다`, '끊었다고 하신 것입니다. 끊으신 것이 맞는지 봐 주세요.']
    : p.firms.length ? [`${word}가 없는 회사 입금이 ${p.firms.length}건 있습니다`, ask]
    : due.n ? [`아직 못 받은 돈이 ${won(due.g)} 있습니다`, '여쭙는 글은 「오늘」에 준비해 두었습니다.']
    : [`지금 끊을 ${word}가 없습니다`, p.whos.length ? '새로 하신 일이 있으면 거래처를 고르고 금액만 적어 주세요.' : '거래처는 처음 한 번만 적으시면 됩니다. 다음부터는 고르고 금액만 적으시면 됩니다.'];
}
/* 목록마다 스무 줄까지 보이고 넘는 것은 넘겨 본다. 단추가 모두 room개를 넘을 때만 단추가 많은 목록부터, 같으면 아래의 것부터 줄인다. 넘기는 단추 둘도 함께 센다 */
function sizesOf(lists, room) {
  const size = lists.map(l => Math.min(LIST, l.of.length)), cost = () => lists.map((l, i) => size[i] * l.each + (l.of.length > size[i] ? 2 : 0));
  for (let c = cost(); total(c, n => n) > room; c = cost()) size[c.lastIndexOf(Math.max(...c))]--;
  return size;
}
function page(s, ui, x) {
  const p = s.parts?.bill;
  // 세금계산서를 끊으신 적도, 기준을 답하신 적도 없는 가게에는 세우지 않는다. 첫 장은 장부의 「적기」에서 적으신다
  if (!p || !(p.whos.length || p.names.length || p.wait.length || p.sent.length || p.miss.length || p.firms.length || p.owed.length || p.later.length || ['yes', 'no'].includes(p.cash.must) || p.years.some(y => y.told))) return null;
  const kinds = kindsOf(p), { todo, barred, free, word } = kinds, { rule, cash } = p, due = dueOf(p), lack = lackOf(p, s.today), [head, lead] = headOf(s, p, kinds, due, lack), acts = [];
  const day = d => dayIn(d, s.today);
  const put = (id, label, kind, tax, more) => { acts.push(x.inner(id, label, kind, tax, more)); return id; }, write = (id, label, form, key = '') => put(id, label, 'open', { ui: 'book', form, id: key }), key = (name, id) => `${name}.${x.hash(id)}`, why = (form, id = '') => lack.find(l => l.form === form && l.id === id)?.why || '';

  // 엑셀을 만들고 끊는 일은 「오늘」의 그 줄에서 이어진다
  const tell = [todo.length ? (free ? '홈택스에 옮겨 적으실 값을 「오늘」에 모아 두었습니다.' : p.file ? '만들어 둔 엑셀을 올리고 끊으시는 일은 「오늘」에서 이어집니다.' : '홈택스에 올릴 엑셀을 만들고 끊으시는 일은 「오늘」에서 이어집니다.') : '', !p.firms.length ? '' : p.wait.length || p.miss.length ? `회사에서 들어온 돈 가운데 ${word}를 찾지 못한 것도 ${p.firms.length}건, ${won(total(p.firms, f => f.g))} 있습니다.` : `모두 ${won(total(p.firms, f => f.g))}입니다. 하나씩 적거나 넘기시는 일은 「오늘」에서 이어집니다.`].filter(Boolean);
  const alerts = tell.map((text, i) => (i ? { text } : { text, act: put('today', todo.length ? '오늘에서 끊기' : '오늘에서 보기', 'open', { ui: 'go', row: x.row('list') }) }));
  const YES = { yes: '맞습니다', no: '아닙니다' }, mine = [p.shop.name, no3(p.shop.no), p.shop.boss].filter(Boolean).join(', '), rules = [
    { name: '현금영수증을 꼭 끊는 업종', text: YES[cash.must] || '답하지 않음', acts: [write('must', '바꾸기', 'rule')], line: cash.must === 'yes' ? `${man(rule.min)}부터는 받은 날부터 ${rule.days}일 안에 끊으시도록 알려 드립니다.` : cash.must === 'no' ? '손님이 달라고 하실 때만 끊으시면 되어 기한을 알리지 않습니다.' : cash.word ? `${cash.word} 업종으로 보고 기한을 알려 드리고 있습니다.` : '꼭 끊는 업종으로 보고 기한을 알려 드리고 있습니다.' },
    // 답이 필요한 해마다 한 줄이다. 오늘의 해 하나뿐이면 언제의 일에 쓰는지는 말하지 않는다
    ...p.years.map(y => ({ name: `${y.base}년 매출 ${man(rule.simple)} 이상`, text: YES[y.told] || '답하지 않음', alert: y.ask, acts: [write('simple' + y.base, '바꾸기', 'rule', y.base)], line: `${p.years.length > 1 || y.base !== p.simple?.base ? `${spanOf(y.base)} 씁니다. ` : ''}${y.told === 'yes' ? '세금계산서를 끊으실 수 있습니다.' : y.told ? '세금계산서 대신 현금영수증을 끊으시면 됩니다.' : y.base === p.simple?.base && p.can === 'tax' ? '장부에 있는 자료로 보아 세금계산서를 끊으실 수 있습니다.' : '이보다 적으셨으면 세금계산서를 끊을 수 없습니다.'}` })),
    { name: `${word}에 적힐 우리 가게`, text: '', alert: !!why('me'), acts: [write('me', whole(p) ? '고치기' : '적기', 'me')], line: why('me') || mine || '아직 적지 않으셨습니다.' }];

  const odd = w => !!(why('bill', w.id) || w.twin || w.kind === 'none'), lists = {
    // 그 줄에서 고치시거나 고르실 것부터 보인다. 거래처나 우리 가게의 빈칸은 그 줄에 점이 선다
    wait: { of: [...p.wait].sort((v, w) => odd(w) - odd(v)), each: barred.length ? 2 : 1, unit: '건', draw(w) {
      const off = why('bill', w.id) || (w.kind === 'none' ? '세금계산서를 끊을 수 없는 날짜입니다.' : w.twin ? `${day(w.twin.date)} 날짜로 끊으신 같은 금액이 홈택스 자료에 있습니다.` : w.late ? `기한인 ${day(w.by)}이 지났습니다.` : '');
      return { k: day(w.date), name: w.name || '거래처', line: [w.item && `${w.item}.`, off || `${w.by === s.today ? '오늘' : dayKo(w.by)}까지 끊으시면 됩니다.`].filter(Boolean).join(' '), text: won(w.g), alert: !!off, acts: [write(key('w', w.id), '고치기', 'bill', w.id), ...(w.kind === 'none' ? [put(key('d', w.id), '지우기', 'do', { do: 'drop', id: w.id })] : [])] };
    } },
    due: { of: due.list, each: 1, unit: '곳', draw(o) {
      const n = o.list.length, [b] = o.list, got = gotOf(o), said = o.list.filter(q => q.said), days = o.list.map(q => q.date).sort();
      const when = n === 1 ? `${day(b.date)}에 끊으셨고 ${b.said ? `${dayKo(b.due)}에 받기로 하셨습니다.` : '한 달이 지났습니다.'}` : `${days[0] === days.at(-1) ? `${day(days[0])}에` : `${day(days[0])}부터 ${day(days.at(-1))}까지`} ${n}장을 끊으셨고 ${said.length ? `${dayKo(first(said.map(q => q.due)))}${said.length > 1 ? '부터' : '에'} 받기로 하셨습니다.` : '모두 한 달이 지났습니다.'}`;
      return { name: o.name, line: `${when}${got ? ` ${won(got)}은 들어왔습니다.` : ''}${o.until ? ` ${dayKo(o.until)}에 다시 알려 드립니다.` : ''}`, text: won(o.left), dim: !!o.until, acts: [put(key('o', o.key + o.mark), '받았어요', 'do', { do: 'paid', key: o.key, mark: o.mark, what: 'got' })] };
    } },
    sent: { of: [...p.miss.map(m => ({ ...m, miss: true })), ...p.sent], each: p.miss.length ? 2 : 1, unit: '건', draw(m) {
      const back = () => put(key('n', m.id), '안 끊었어요', 'do', { do: 'miss', id: m.id, ok: false });
      return { k: day(m.date), name: m.name || '거래처', text: won(m.g), alert: !!m.miss, line: !m.miss ? (m.sure ? '자료에는 없어도 끊은 것이 맞다고 하셨습니다.' : `${day(m.on)}에 끊었다고 하셨습니다.`) : m.other ? `홈택스에는 같은 금액이 ${day(m.other.date)} 날짜로 있습니다.` : `넣으신 홈택스 자료에 없습니다.${m.upto ? ` 자료는 ${day(m.upto)} 것까지입니다.` : ''}`,
        acts: [...(m.miss ? [m.other ? put(key('y', m.id), '그것이 맞아요', 'do', { do: 'same', id: m.id, row: m.other.id }) : put(key('y', m.id), '끊은 것이 맞아요', 'do', { do: 'miss', id: m.id, ok: true })] : []), back()] };
    } },
    who: { of: [...p.whos].sort((v, w) => !!why('who', w.id) - !!why('who', v.id)), each: 1, unit: '곳', draw(w) { const off = why('who', w.id); return { name: w.name || '거래처', line: off || [no3(w.no), w.boss].filter(Boolean).join(', '), text: '', alert: !!off, acts: [write(key('q', w.id), '고치기', 'who', w.id)] }; } },
  };
  const names = Object.keys(lists), size = sizesOf(names.map(n => lists[n]), ROOM - acts.length);
  const rowsOf = what => {
    const l = lists[what], n = l.of.length, m = size[names.indexOf(what)], end = Math.max(0, Math.ceil(n / m) - 1), at = Math.min(ui.mem.at?.[what] || 0, end), go = (id, label, to) => put(`${what}-${id}`, label, 'do', { ui: 'turn', what, at: Math.max(0, Math.min(end, to)) }, { disabled: to < 0 || to > end });
    return [...l.of.slice(at * m, (at + 1) * m).map(l.draw), ...(end ? [{ name: `${n}${l.unit} 가운데 ${at * m + 1}번째부터 ${Math.min(n, (at + 1) * m)}번째까지`, line: '', text: '', acts: [go('back', '이전', at - 1), go('next', '다음', at + 1)] }] : [])].map(r => ({ k: '', ...r }));
  };
  const list = (what, title, side) => (lists[what].of.length ? { t: 'list', title, side, rows: rowsOf(what) } : null);
  const rest = [p.soon.n && ['아직 받을 때가 안 된 돈', `${p.soon.n}건, ${won(p.soon.g)}`], p.blind.n && ['통장 자료가 모자라 받았는지 모르는 돈', `${p.blind.n}건, ${won(p.blind.g)}`]].filter(Boolean);
  return { label: '세금계산서', head, lead, blocks: [alerts.length ? { t: 'alerts', rows: alerts } : null,
    list('wait', barred.length ? '적어 두신 세금계산서' : `끊을 ${word}`, `${p.wait.length}건, ${won(total(p.wait, w => w.g))}`),
    list('due', '못 받은 돈', `${due.word} ${due.n}건, ${won(due.g)}`), rest.length ? { t: 'table', rows: rest } : null, due.n ? { t: 'say', text: `${dayKo(p.upto)}까지의 통장 자료로 보았습니다. 다른 통장이나 현금으로 받으셨으면 「받았어요」를 눌러 주세요.` } : null,
    list('sent', `홈택스 자료에 아직 없는 ${word}`, `${p.miss.length + p.sent.length}건`), p.sent.length ? { t: 'say', text: `홈택스에서 받은 매출 ${word} 파일을 넣으시면 맞춰 보고 여기서 내립니다.` } : null,
    list('who', '거래처', `${p.whos.length}곳`), p.names.length ? { t: 'say', text: `홈택스 자료에 있는 ${p.whos.length ? '다른 ' : ''}거래처도 ${word}를 적으실 때 고르실 수 있습니다.` } : null,
    { t: 'list', title: '기준', side: '', rows: rules }].filter(Boolean),
    note: `${word}와 현금영수증을 끊는 일은 홈택스에서 사장님이 하십니다. 솔리오는 기한을 알리고 올릴 것을 준비해 드립니다.`,
    acts: [x.open('add', `${word} 적기`, { form: 'bill' }, { go: p.can !== 'none' }), x.open('who', '거래처 적기', { form: 'who' }), ...(p.blind.n || p.sent.length ? [x.files('파일 고르기', { quiet: true })] : []), ...acts] };
}

/* ── 장부에서 적는 칸 ── */
/* 본체가 이 갈래의 값을 주지 못했을 때도 장부의 「적기」는 열린다. 그때는 아는 거래처 없이 새로 적으시게 한다 */
const BARE = { day: '', can: 'tax', shop: { no: '', name: '', boss: '' }, fixed: false, whos: [], names: [], wait: [], firms: [], added: true, simple: null, years: [], cash: { must: '' } }, seat = s => s.parts?.bill || BARE;
/* 세금계산서에 적힐 우리 가게를 모두 아는가 */
const whole = p => !!(p.shop.no && p.shop.name && p.shop.boss);
const NO = { key: 'no', label: '사업자번호', hint: '123-45-67890', max: 14, num: true }, NAME = { key: 'name', label: '상호', hint: '달빛상사', max: 35 }, BOSS = { key: 'boss', label: '대표자 이름', hint: '홍길동', max: 15 }, MAIL = { key: 'mail', label: '메일 (비워 두셔도 됩니다)', hint: 'name@example.com', max: 40 };
/* 적으시는 금액에서 가른 공급가액과 세액. 본체의 split과 같은 셈이고, 시험이 둘을 견준다 */
export const splitOf = (g, { added = true, free = false } = {}) => { const vat = free ? 0 : added ? Math.round(g / 11) : Math.floor(g / 10); return { supply: added && !free ? g - vat : g, vat }; };
/* 답하셨으면 그 답이 골라져 있고, 아직이면 솔리오가 스스로 보고 있다고 말한다 */
const askField = (key, label, told, [yes, no]) => ({ key, label, options: [...(told ? [] : [['', '아직 답하지 않았습니다']]), ['yes', yes], ['no', no]], value: told });
const simpleField = (p, { base, told }) => askField('simple', `${base}년 매출이 ${man(p.rule.simple)} 이상이었나요`, told, ['네, 넘었습니다', '아닙니다']);
const bill = {
  label: '세금계산서 적기',
  /* id: 고치실 세금계산서의 열쇠거나, 그 돈으로 받으신 회사 입금(from:<거래>). 여신 사이에 끊으셨거나 지우신 것이면 null이라 칸이 열리지 않는다 */
  form(s, v, id) {
    const p = seat(s), dep = p.firms.find(f => 'from:' + f.id === id), was = p.wait.find(w => w.id === id), word = p.can === 'free' ? '계산서' : '세금계산서';
    if (id && !dep && !was) return null;
    if (p.can === 'none' && !id) return { title: '세금계산서 적기', go: '바꾸기', lead: `${p.simple.base}년 매출이 ${man(p.rule.simple)}보다 적다고 하셔서 지금은 세금계산서를 끊을 수 없습니다. 손님께는 현금영수증을 끊어 주시면 됩니다. 답이 바뀌었으면 고쳐 주세요.`, fields: [simpleField(p, p.simple)] };
    const job = was ? [{ key: 'job', label: '할 일', options: [['save', '고쳐 적기'], ['drop', `이 ${word} 지우기`]], value: 'save' }] : [];
    if (was && v.job === 'drop') return { title: `${word} 지우기`, go: '지우기', lead: `「${was.name}」에 끊으려던 ${won(was.g)}입니다. 지우신 뒤에도 되돌리실 수 있습니다.`, fields: job };
    // 고르실 거래처: 적어 두신 곳이 먼저고, 홈택스 자료에서 안 곳이 뒤다. 회사 입금에서 여셨는데 어느 거래처인지 모르면 새로 적으시게 한다
    const known = [...p.whos.map(w => [w.id, w.name]), ...p.names.map(w => ['no:' + w.no, w.name])], pick = (was && p.whos.some(w => w.id === was.who) ? was.who : '') || dep?.who || (dep?.no ? 'no:' + dep.no : '') || (known.length === 1 && !dep && !was ? known[0][0] : '');
    if (pick && !known.some(([k]) => k === pick)) known.unshift([pick, dep.name]);
    const who = known.some(([k]) => k === v.who) || v.who === 'new' ? v.who : pick || (dep || !known.length ? 'new' : ''), met = p.whos.find(w => w.id === who) || p.names.find(w => 'no:' + w.no === who), claim = str(v.claim) || (was ? was.said : dep ? '01' : '02');
    return { title: `${word} ${was ? '고치기' : '적기'}`, go: was ? '고쳐 적기' : '오늘 목록에 올리기', lead: `${dep ? `${dayKo(dep.date)}에 「${dep.name}」에서 들어온 돈의 ${word}입니다. ` : ''}${who === 'new' ? '거래처는 처음 한 번만 적으시면 다음부터는 고르기만 하시면 됩니다.' : '거래처를 고르고 금액만 적으시면 됩니다.'}`,
      tell: x => { const g = amountOf(x.g), { supply, vat } = splitOf(g, { added: x.added !== 'out' }); return !g || word === '계산서' ? '' : `공급가액 ${won(supply)}, 세액 ${won(vat)}, 모두 ${won(supply + vat)}입니다.`; },
      fields: [...job, ...(known.length ? [{ key: 'who', label: '거래처', options: [...(pick ? [] : [['', '고르기']]), ...known, ['new', '새 거래처']], value: who }] : []), ...(who === 'new' ? [NO, { ...NAME, value: dep && !dep.no ? dep.name : '' }, BOSS, MAIL] : []),
        { key: 'date', label: `일을 마치신 날${p.day ? ` (${p.day})` : ''}`, date: true, value: was?.date || dep?.date || p.on || s.today, max: s.today },
        { key: 'item', label: '무슨 일인가요', hint: met?.item ? `비우시면 「${met.item}」` : '제품 촬영', max: 50, value: was?.item || '' },
        { key: 'g', label: '금액', hint: '550,000', max: 14, num: true, unit: '원', value: was ? num(was.added ? was.g : was.supply) : dep ? num(dep.g) : '' },
        ...(word === '계산서' ? [] : [{ key: 'added', label: '부가세', options: [['in', '부가세까지 든 금액입니다'], ['out', '부가세를 더해 받습니다']], value: (was ? was.added : dep || p.added) ? 'in' : 'out' }]),
        { key: 'claim', label: '돈은 받으셨나요', options: [['02', '아직입니다 (청구)'], ['01', '받았습니다 (영수)']], value: claim },
        ...(claim === '01' ? [] : [{ key: 'due', label: '받기로 한 날 (비워 두셔도 됩니다)', date: true, value: was?.due || '', max: '2099-12-31' }])] };
  },
  take(v, s, id) {
    if ('simple' in v) return v.simple === 'yes' ? { do: 'rule', base: seat(s).simple.base, on: true } : { fail: '지금 답으로는 세금계산서를 끊을 수 없습니다. 답이 그대로면 「그만두기」를 눌러 주세요.' };
    if (v.job === 'drop') return { do: 'drop', id };
    const from = id.startsWith('from:') ? id.slice(5) : '', fresh = !('who' in v) || v.who === 'new', g = amountOf(v.g), due = str(v.due);
    if (!fresh && !str(v.who)) return { fail: '거래처를 골라 주세요.' };
    if (!str(v.date)) return { fail: '일을 마치신 날을 골라 주세요.' };
    if (!g) return { fail: '금액을 숫자로 적어 주세요.' };
    return { do: 'put', ...(from ? { from } : id ? { id } : {}), ...(fresh ? { no: str(v.no), name: str(v.name), boss: str(v.boss), mail: str(v.mail) } : { who: v.who }), date: v.date, item: str(v.item), g, added: v.added !== 'out', claim: v.claim === '01' ? '01' : '02', ...(due ? { due } : {}) };
  },
};
/* 거래처와 우리 가게, 기준은 새로 적는 일이 아니라 장부의 「적기」에 이름(label)을 두지 않는다. 판과 오늘 목록의 단추에서 열린다 */
const who = {
  form(s, v, id) {
    const w = seat(s).whos.find(q => q.id === id);
    if (id && !w) return null;
    return { title: w ? '거래처 고치기' : '거래처 적기', go: w ? '고쳐 적기' : '적어 두기', lead: w ? '바꾸실 칸만 고치시면 됩니다.' : '한 번 적어 두시면 세금계산서를 적으실 때 고르기만 하시면 됩니다.', fields: [NO, NAME, BOSS, MAIL].map(k => (w ? { ...k, value: k.key === 'no' ? no3(w.no) : str(w[k.key]) } : k)) };
  },
  take: (v, s, id) => ({ do: 'who', ...(id ? { id } : {}), no: str(v.no), name: str(v.name), boss: str(v.boss), mail: str(v.mail) }),
};
/* 세금계산서에 적힐 우리 가게. 홈택스 자료에서 번호를 알았으면 번호는 묻지 않는다. 그 번호가 맞지 않으면 본체가 모르는 것으로 두어(fixed) 여기서 여쭌다 */
const me = {
  form(s) { const p = seat(s), had = whole(p); return { title: had ? '우리 가게 고치기' : '우리 가게 적기', go: had ? '고쳐 적기' : '적어 두기', lead: `세금계산서에 우리 가게로 적히는 칸입니다. 사업자등록증에 적힌 그대로 ${had ? '고쳐' : '한 번만 적어'} 주세요.`, fields: [...(p.fixed ? [] : [{ ...NO, value: no3(p.shop.no) }]), { ...NAME, hint: '달빛사진관', value: p.shop.name }, { ...BOSS, value: p.shop.boss }] }; },
  take: v => ({ do: 'me', no: str(v.no), name: str(v.name), boss: str(v.boss) }),
};
/* 「오늘」에서 답해 주신 것을 나중에 바꾸는 칸. 누르신 줄의 것만 여쭌다. id: 간이과세자의 매출을 물을 해이고, 없으면 현금영수증의 업종이다 */
const rule = {
  form(s, v, id) {
    const p = seat(s), y = p.years.find(q => q.base === id);
    if (id && !y) return null;
    if (y) return { title: '기준 바꾸기', go: '바꾸기', lead: `${spanOf(id)} 세금계산서를 끊으실 수 있는지가 이 답으로 정해집니다. 바꾸시면 「오늘」에 알려 드리는 것도 함께 바뀝니다.`, fields: [simpleField(p, y)] };
    return { title: '기준 바꾸기', go: '바꾸기', lead: '바꾸시면 「오늘」에 알려 드리는 것도 함께 바뀝니다. 답하지 않으시면 끊어야 하는 것으로 보고 알려 드립니다.', fields: [askField('must', '현금영수증을 꼭 끊는 업종인가요', ['yes', 'no'].includes(p.cash.must) ? p.cash.must : '', ['네, 맞습니다', '아닙니다'])] };
  },
  take: (v, s, id) => (!str(id ? v.simple : v.must) ? { fail: '바꾸실 답을 골라 주세요.' } : { do: 'rule', ...(id ? { base: id, on: v.simple === 'yes' } : { must: v.must }) }),
};

/* ── 누르신 뒤의 말 ── */
const say = {
  who: p => (p.id ? '거래처를 고쳤습니다.' : '거래처를 적었습니다.'),
  put: (p, r) => (r.again ? '적어 두었습니다. 같은 거래처에 같은 날, 같은 금액으로 적으신 것이 또 있으니 두 번 적으신 것은 아닌지 봐 주세요.' : r.twin ? '오늘 목록에 올렸습니다. 홈택스 자료에 같은 것이 있으니 한 번 봐 주세요.' : p.id ? '고쳐 적었습니다.' : '오늘 목록에 올렸습니다.'),
  drop: () => '세금계산서를 지웠습니다.',
  /* 이어서 하실 일은 단추 아래에 남긴다 */
  file(p, r) {
    const name = `「${r.file}」${r.files > 1 ? `부터 파일 ${r.files}개` : ''}`, where = r.opened ? `${name}가 든 폴더를 열었습니다.` : `폴더는 열지 못했습니다. ${name}는 장부의 내보내기 폴더에 있습니다.`;
    return { ...(r.again ? {} : { say: `엑셀에 ${r.n}건을 담았습니다.` }), note: `${where} ${r.web ? '홈택스에 로그인하시고 일괄발급에 올려 주세요.' : '브라우저는 열지 못했습니다. 주소창에 hometax.go.kr을 직접 적어 주세요.'}` };
  },
  sent: (p, r) => `${r.n}건을 끊은 것으로 적었습니다. 홈택스 자료가 오면 맞춰 보겠습니다.`, miss: p => (p.ok ? '끊은 것으로 두었습니다.' : '끊을 목록에 다시 올렸습니다.'), same: () => '홈택스 자료에 있는 것과 이었습니다.',
  cash: (p, r) => (p.ans === 'done' ? '현금영수증을 끊은 것으로 적었습니다.' : r.told ? '매출이 아닌 돈으로 적었습니다.' : '현금영수증 목록에서 뺐습니다. 장부에서도 매출이 아닌 돈으로 바꿔 주시면 세금에서 빠집니다.'), pass: () => '이 입금은 이제 말하지 않습니다.', old: () => '지난 입금은 이제 말하지 않습니다.',
  paid: p => (p.what === 'got' ? '받으신 것으로 적었습니다.' : { say: p.what === 'later' ? '일주일 뒤에 다시 알려 드립니다.' : '이 돈은 이제 말하지 않습니다.', pass: true }), me: () => '우리 가게를 적었습니다.',
  rule: p => (p.must === 'yes' ? '꼭 끊어야 하는 업종으로 적었습니다.' : p.must ? '이제 현금영수증 기한은 말하지 않습니다. 장부의 「세금계산서」에서 다시 켜실 수 있습니다.' : p.on ? '세금계산서를 끊으실 수 있는 것으로 적었습니다.' : '세금계산서 대신 현금영수증을 끊으시는 것으로 적었습니다.'),
};

/* ── 화면에서만 하는 일 ── */
const ui = {
  number: async (s, p, live, k) => { k.copy(p.text); return { ok: true, copied: true, note: '번호를 복사했습니다.' }; },
  talk: async (s, p, live, k) => k.talk(p.text),
  /* 판의 긴 목록을 넘겨 본다 */
  turn: async (s, p) => { s.ui.mem.at = { ...s.ui.mem.at, [p.what]: p.at }; return { ok: true }; },
};

/* 장부에서 이 갈래가 세운 줄을 고르셨을 때. 끊었다고 하셨고 홈택스 자료에 아직 없는 세금계산서다 */
function told(r, s, x) {
  const p = s.parts?.bill, id = r.refs[0];
  return p && id ? { text: p.miss.some(m => m.id === id) ? '끊었다고 하신 것인데 홈택스 자료에는 없습니다. 장부에는 매출로 세어 두었습니다.' : '끊었다고 하신 것입니다. 홈택스 매출 자료가 오면 맞춰 보고 그 자료로 바꿉니다.', acts: [x.act('unsent', '아직 안 끊었어요', 'do', { do: 'miss', id, ok: false })] } : null;
}

export const part = { key: 'bill', name: '적어 두신 세금계산서', rows, say, pass: ['drop', 'pass', 'old'], ui, forms: { bill, who, me, rule }, page, told, shop };
