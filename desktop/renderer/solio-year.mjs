/* 솔리오 장부의 한 해 세금과 통장 앞일을 짓는다(2026-12-24). 본체의 짝은 src/solio-year.cjs, 갈래의 꼴은 solio-tax-part.mjs의 머리말에 있다. DOM이 없다.
   「장부」의 판에는 앞으로 한 해에 낼 것과 올해 낸 것, 앞으로 석 달의 통장이 선다. 「오늘」에는 뗀 세금, 나눠 내신 종합소득세의 나머지, 미리 내는 부가세, 사업장 현황신고, 통장이 모자라는 날을 세운다.
   부가세 신고와 4대보험료, 직원의 지급명세서와 근로내용 확인신고서는 이미 그 줄이 있어 판에만 보이고 여기서 단추를 달지 않는다. 5월과 11월의 종합소득세도 그 갈래(solio-income.mjs)가 적으므로 그쪽의 판과 칸을 열어 드린다.
   금액은 모두 예상이다. 금액을 적으셨거나 통장에서 낸 것이 보일 때만 원 단위로 말하고, 나머지는 「약」을 붙인다. */
import { FILE_KO, monthsKo } from './solio-tax-today.mjs';

const yearOf = s => s?.parts?.year || null;
/* 「약 40만 원」에서 「약」을 뗀다. 「40만 원쯤」처럼 다른 말로 어림할 때 쓴다 */
const bare = text => text.replace(/^약 /, '');
/* 막대에 쓰는 금액. 앞날의 돈을 원 단위까지 적으면 정해진 것처럼 보여 만 원에서 자른다 */
const man = (x, n) => (Math.abs(n) >= 10000 ? `${x.num(Math.abs(n) / 1e4)}만 원` : x.won(Math.abs(n)));
/* 통장의 잔액 한 마디 */
const balance = (x, n) => (n < 0 ? `${bare(x.about(-n))} 모자람` : x.about(n));
const same = (a, b) => a.slice(0, 7) === b.slice(0, 7);
/* 고지서를 받아 내는 것 */
const BILLED = ['pre', 'corpvat', 'mid'], billed = v => BILLED.includes(v.type) && v.act === 'pay';

/* 기한까지 남은 날의 말 */
function leftOf(x, today, date) {
  const n = x.gap(today, date);
  return { n, meta: n < 0 ? '기한 지남' : n ? `${n}일 남음` : '오늘까지', line: n < 0 ? `${x.dayIn(date, today)} 기한이 지났습니다` : n ? `${x.dayKo(date)}까지, ${n}일 남았습니다` : `오늘 ${x.dayKo(date)}까지입니다` };
}
/* 낼 금액의 말 */
const amountOn = (x, v) => (v.act === 'file' || v.g === 0 ? '신고만' : v.g === null ? '아직 모름' : v.sure ? x.won(v.g) : x.about(v.g));
/* 고치지 않고 「냈어요」라고 하시면 적힐 금액이고, 칸에 미리 적어 두는 금액이다(본체의 paid와 같은 셈). 통장에서 일부만 보였으면(part) 고지서나 신고서의 금액을 아는 것은 그 금액이고, 아니면 통장에서 본 만큼이다 */
const paidOf = v => (v.part && !v.sure ? v.part.g : (v.g || 0) + (v.part?.g || 0));
/* 통장 자료가 그 일을 내실 수 있던 때를 모두 덮는가. 덮지 않으면 내지 않으셨다고 말하지 않는다. 기한 날에 받은 파일에는 그날 낸 것이 아직 없을 수 있다 */
const seenBy = (y, v) => !!y.bank && y.bank.from <= v.open && y.bank.to > v.date;
/* 낼 돈 없이 신고만 하는 것 */
const filing = v => v.act === 'file' || v.act === 'both' && v.g === 0;
/* 통장에서 일부만 보인 것에 붙는 말. 이것이 전부였는지는 사장님만 아신다 */
const partSay = (v, short = false) => (short ? '일부만 나간 것이 보입니다.' : `${v.why} 이미 다 내셨으면 적어 주세요.`);
/* 기한이 지났는데 다 낸 것이 보이지 않는 것에 붙는 말. short는 한 줄에 다 보이는 목록의 말이다 */
const lateSay = (y, v, short = false) => (v.part ? partSay(v, short) : filing(v) ? '신고 기한이 지났습니다. 이미 신고하셨으면 적어 주세요.' : v.filed ? '신고했다고 적으셨는데, 통장에 낸 것은 보이지 않습니다. 내셨으면 적어 주세요.' : !seenBy(y, v) ? (short ? '그때의 통장 자료가 없습니다.' : '그때의 통장 자료가 없어 내셨는지 모릅니다. 내셨으면 적어 주세요.') : y.payer ? (short ? '통장에 낸 것이 보이지 않습니다.' : '기한이 지났는데 통장에 낸 것이 보이지 않습니다. 내셨으면 적어 주세요.') : short ? '통장에 세금 낸 줄이 없습니다.' : '넣으신 통장에는 세금을 낸 줄이 없습니다. 다른 통장이나 카드로 내셨으면 적어 주세요.');

/* ── 오늘: 뗀 세금 ── */
/* 직원 급여와 프리랜서 보수에서 뗀 세금은 신고서 한 장으로 내므로 한 줄에 함께 세운다. 기한 이레 전부터 서고, 밀린 것이 여럿이면 가장 오래된 것 하나만 세운다. 적으시면 다음 것이 선다.
   v.hold는 본체가 준다(solio-year-hold.cjs의 faceOf). state: new 아직 안 냈다, fix 냈다고 적으신 뒤에 금액이 달라졌다, gone 적으신 뒤에 모두 거두셨다. rest: 통장에서 나간 만큼만 냈다고 적으셔서 나머지가 남았다. v.ask.rest: 여쭌 돈이 이 세금이 맞아도 남는 금액 */
const CODE = { A01: '간이세액(A01)', A03: '일용근로(A03)', A25: '사업소득(A25)' };
/* 냈다고 적는 단추의 글과 부탁. 보신 금액을 함께 보내, 그 사이에 달라졌으면 본체가 적지 않는다 */
const toldOn = v => { const { state, tax } = v.hold, g = tax[0] + tax[1]; return [v.ask ? '냈어요' : state === 'gone' ? '고쳤어요' : state === 'fix' ? '고쳐 신고했어요' : v.part ? '다 냈어요' : g ? '냈어요' : '신고했어요', { do: 'paid', key: v.key, g }]; };
const COUNT = ['', '한', '두', '석', '넉', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'], moreSay = (v, n) => `기한이 지난 원천세가 ${v.key.includes('H') ? `${n}건` : `${COUNT[n] || n} 달 치`} 더 있습니다. 이것을 적으시면 다음 것을 보여 드립니다.`;
function holdRow(s, x, y, v, more) {
  const h = v.hold, k = v.key.slice(5), half = k.includes('H'), [first, last] = !half ? [k, k] : k.endsWith('H1') ? ['01', '06'].map(m => `${k.slice(0, 4)}-${m}`) : ['07', '12'].map(m => `${k.slice(0, 4)}-${m}`), near = half ? x.halfWord(k) : `${x.monthOf(k)}월`, word = x.monthIn(last, s.today).replace(/\d+월$/, near), monthKo = m => `${m.slice(0, 4)}년 ${x.monthOf(m)}월`;
  const [a, b] = h.owe, need = a + b, all = h.tax[0] + h.tax[1], fresh = h.state === 'new', t = leftOf(x, s.today, v.date), late = t.n < 0, day = x.dayIn(v.date, s.today), blind = late && fresh && need > 0 && !v.part && !v.ask && !seenBy(y, v);
  const sides = [['crew', '직원', '급여'], ['free', '프리랜서', '보수']].filter(([w]) => h[w]), sent = sides.map(([w, who, what]) => `${who}${h[w].n ? ` ${h[w].n}명` : ''}에게 보낸 ${what} ${x.won(h[w].pay)}`).join('과 '), paper = h.free && !half && y.dues.find(d => d.key === 'paper-' + k);
  // 급여를 아직 보냈다고 적지 않으신 분들. 급여 갈래는 몇 달이 밀렸든 한 분에 한 줄을 준다. 해를 넘겨 이미 드린 것으로 센 것은 뺀다
  const unsent = h.state === 'gone' ? [] : [...new Set((s.parts.wage?.pays || []).filter(p => p.day && p.day.slice(0, 7) <= last && !h.waits.includes(p.month)).map(p => p.name))], town = fresh && !a && b > 0, some = v.part || town ? `${a && b ? '나머지' : a ? '소득세' : '지방소득세'}가 남았습니다.` : '', [label, run] = toldOn(v), works = [...new Set(h.rows.map(r => r.work))], when = works.length > 1;
  // 목록의 설명(line)은 남은 날과 나란히 한 줄에 서므로 스무 자 안팎으로 짧게 적는다. 자세한 것은 lead에 있다
  // 신고서 표. 일한 달이 다르면 신고서도 한 장씩이라 표를 달마다 나누고 그 달을 위에 적는다. 칸을 하나 더 세우면 가장 좁은 창에서 끝 칸이 잘린다
  const sheet = (l, name) => ({ t: 'sheet', label: name, head: ['적을 칸', '인원', '총지급액', '소득세', '지방소득세'], rows: l.map(r => [CODE[r.code], `${r.n}명`, x.num(r.pay), x.num(r.a), x.num(r.b)]) }), sheets = when ? works.flatMap(m => { const name = `${monthKo(m)}에 일한 몫의 신고서`; return [{ t: 'say', strong: true, text: name }, sheet(h.rows.filter(r => r.work === m), name)]; }) : works.length ? [sheet(h.rows, '원천세 신고서')] : [];
  const page = blind ? x.files('통장 파일 넣기', { go: false }) : x.open('year', '한 해 세금 보기', { page: true }), told = x.act('paid', label, 'do', run, { ends: true, go: !!v.ask });
  const rows = (v.ask ? [[`${x.dayKo(v.ask.date)}에 나간 금액`, x.won(v.ask.g)], v.part && ['그 밖에 통장에서 나간 금액', x.won(v.part.g)], h.was && ['이미 냈다고 적으신 금액', x.won(h.was)], [`${v.part || h.was ? '더 ' : ''}낼 금액`, x.won(need)], v.ask.rest && ['아직 안 낸 금액', x.won(v.ask.rest), true]] : [...(fresh ? [a && ['홈택스에서 낼 소득세', x.won(a)], b && ['위택스에서 낼 지방소득세', x.won(b)]] : [h.state === 'fix' && ['새로 적을 세금', x.won(all)]]), v.part && ['통장에서 이미 나간 금액', x.won(v.part.g)], h.was && ['이미 냈다고 적으신 금액', x.won(h.was)],
    ...(fresh ? [] : [a && ['홈택스에서 더 낼 소득세', x.won(a), true], b && ['위택스에서 더 낼 지방소득세', x.won(b), true], h.state === 'fix' && h.was > all && ['앞서 더 내신 금액', x.won(h.was - all), true]]), paper && ['간이지급명세서 내는 날', `${x.dayKo(paper.date)}까지`]]).filter(Boolean);
  const alerts = [more && moreSay(v, more), h.was && fresh && !town && '신고서는 한 장입니다. 앞서 낸 것만 신고하셨으면, 아래 표대로 고쳐 신고해 주세요.', unsent.length && `${unsent.length > 2 ? `${unsent[0]}님 등 ${unsent.length}명` : unsent.join('님과 ') + '님'}의 급여를 아직 보냈다고 적지 않으셨습니다. ${word}에 보내셨으면 먼저 적어 주세요. 그 급여에서 뗀 세금도 함께 냅니다.`,
    h.waits.length && '아직 보내지 않으신 급여도 들어 있습니다. 해를 넘긴 급여는 11월분까지는 12월 31일에, 12월분은 2월 마지막 날에 드린 것으로 보고 세금을 냅니다.', h.yearly && '2월에는 지난해 연말정산으로 더 떼거나 돌려드린 세금도 신고서의 연말정산(A04) 칸에 함께 적습니다. 솔리오는 연말정산을 계산하지 않아 여기에는 들어 있지 않습니다.',
    h.quits && '그만두신 분의 한 해 세금을 정산해 더 떼거나 돌려드린 금액은 들어 있지 않습니다. 신고서의 중도퇴사(A02) 칸에 따로 적어 주세요.', half && h.free && '프리랜서의 간이지급명세서는 반기마다가 아니라 달마다 냅니다.'].filter(Boolean);
  return x.item(v.key, { rank: late && (need || fresh) ? 36 : 185, meta: t.meta, fp: [v.key, h.state, a, b, late, v.ask?.g || 0],
    title: v.ask ? `${word} 원천세, 내셨나요` : h.state === 'gone' ? `${word} 원천세 고치기` : h.state === 'fix' ? `${word} 원천세 고쳐 신고하기` : need ? `${late ? word + '에 ' : ''}뗀 세금 ${x.won(need)} 내기` : `${word} 원천세 신고하기`,
    line: v.ask ? `${x.dayKo(v.ask.date)}에 ${x.won(v.ask.g)}이 나갔습니다.` : !fresh ? (h.rest ? '내신 금액과 장부로 센 금액이 다릅니다.' : `${v.why.split('. ')[0]}.`) : late ? some || `${day} 기한이 지났습니다.` : `${some || (need ? `${near}에 뗀 세금입니다.` : '낼 세금은 없습니다.')} ${day}까지입니다.`,
    lead: v.ask || !fresh ? v.why : v.part ? partSay(v) : `${town ? '소득세는 내셨고, 위택스에서 낼 지방소득세가 남았습니다.' : `${word}에 ${sent}에서${need ? ' 떼어 둔 돈입니다.' : '는 뗀 세금이 없습니다. 그래도 홈택스에 신고는 하셔야 합니다.'}`} ${late ? `${lateSay(y, v)} 아직이면 오늘 ${need ? '내시는' : '하시는'} 편이 낫습니다.` : `${day}까지 ${need ? '냅니다' : '하시면 됩니다'}.`}`,
    blocks: [rows.length ? { t: 'table', rows } : null, alerts.length ? { t: 'alerts', rows: alerts.map(text => ({ text })) } : null, ...sheets,
      h.state === 'gone' ? { t: 'say', text: '내신 적이 없거나 이미 고치셨으면 「고쳤어요」만 눌러 주세요.' } : h.rest && !v.ask ? { t: 'say', text: `이미 고쳐 신고하셨거나 내신 금액이 맞으면 「${label}」만 눌러 주세요.` } : null],
    note: [!fresh ? '신고서의 귀속연월과 지급연월은 처음 신고하신 대로 적습니다.' : !half && works[0] === k && !when ? `신고서의 귀속연월과 지급연월에는 ${monthKo(k)}을 적습니다.` : `신고서의 귀속연월에는 ${half ? monthKo(first) + '을' : when ? '일한 달을' : monthKo(works[0]) + '을'}, 지급연월에는 ${monthKo(last)}을 적습니다.`, fresh && !half && when && '일한 달이 다르면 신고서를 한 장씩 나눠 냅니다.', !half && h.free && '프리랜서가 일한 달은 보낸 달로 두었으니, 다르면 고쳐 적어 주세요.',
      a && b ? '홈택스에서 내신 뒤, 위택스에서 지방소득세를 따로 냅니다.' : !fresh && !need && h.was ? '위택스의 지방소득세도 함께 고쳐 주세요.' : ''].filter(Boolean).join(' '),
    acts: v.ask ? [told, x.act('not', '다른 돈이에요', 'do', { do: 'not', key: v.key }), x.hometax('홈택스 열기'), page] : [town ? null : x.hometax('홈택스 열기', { go: true }), b || !fresh && h.was ? x.wetax('위택스 열기', { go: town }) : null, told, page].filter(Boolean) });
}

/* ── 오늘: 나눠 내신 종합소득세의 나머지 ── */
/* 소득세가 1천만 원을, 지방소득세가 100만 원을 넘으면 나머지를 두 달 뒤까지 낼 수 있다. 신고하신 뒤에는 종합소득세 갈래가 다음 해를 보이므로 그 날은 여기서 챙긴다. 두 세금의 기한이 같아 한 줄에 묶고, 기한 이레 전부터 세운다.
   rest: 나머지가 남았다. 신고하신 금액을 아는 것은 적으실 때까지, 예상이면 한 달 반까지 둔다. maybe: 통장에서 예상의 절반쯤이 나갔는데 그것이 전부였는지 모른다. two: 신고하신 금액이 나눠 낼 만큼인데 내신 것이 보이지 않는다. 한 번에 다 내신 분이 더 많으니 보름까지만 여쭙는다 → {kind, list} 또는 null */
function restOf(s, x, y) {
  const pair = y.dues.filter(v => ['income', 'local'].includes(v.type) && !onToday(s, v)), near = (date, days) => { const n = x.gap(s.today, date); return n <= 7 && n >= -days; }, oneYear = l => l.filter(v => v.key.slice(-4) === l[0].key.slice(-4));
  const left = oneYear(pair.filter(v => v.was && !v.done && near(v.date, v.sure ? 400 : 45))), two = oneYear(pair.filter(v => v.two && v.sure && near(v.two.date, 15)));
  return left.length ? { kind: left.every(v => v.maybe) ? 'maybe' : 'rest', list: left } : two[0]?.type === 'income' ? { kind: 'two', list: two } : null;
}
function restRow(s, x, y, { kind, list }) {
  const [v] = list, two = kind === 'two', asks = kind !== 'rest', year = v.key.slice(-4), of = type => list.find(w => w.type === type), a = of('income'), b = of('local'), sum = f => list.reduce((n, w) => n + f(w), 0), rest = w => (two ? w.two.rest : w.g), had = w => (two ? w.two.first : w.part.g), sure = list.every(w => w.sure), say = sure ? x.won : x.about;
  const date = two ? v.two.date : v.date, t = leftOf(x, s.today, date), late = t.n < 0, day = x.dayKo(date), name = a ? '종합소득세' : '지방소득세', keys = { key: v.key, ...(list[1] ? { also: list[1].key } : {}) }, blind = !seenBy(y, v);
  const told = x.act('paid', '다 냈어요', 'do', { do: 'paid', ...keys }, { ends: true }), page = x.open('year', '한 해 세금 보기', { page: true }), bank = blind && (late || two) ? x.files('통장 파일 넣기', { go: false }) : null, fix = !sure && (asks || !bank) ? x.open('fix', '신고한 금액 적기', { form: 'income.filed', id: year }, asks ? { go: true, quiet: false } : {}) : null, both = a && b ? '소득세와 지방소득세' : a ? '소득세' : '지방소득세';
  const rows = two ? [[`신고하신 ${both}`, x.won(sum(w => w.two.first + w.two.rest))], [`${x.dayKo(v.date)}까지 먼저 낼 금액`, x.won(sum(had))], [`${day}까지 낼 나머지`, x.won(sum(rest)), true]]
    : [a && [asks ? '나눠 내셨으면 남은 소득세' : '홈택스에서 낼 소득세', say(rest(a))], b && [asks ? '나눠 내셨으면 남은 지방소득세' : '위택스에서 낼 지방소득세', say(rest(b))], [`이미 내신 ${both}`, (list.every(w => w.sure || !w.first) ? x.won : x.about)(sum(had))]].filter(Boolean);
  return x.item('rest-' + year, { rank: asks ? 187 : late ? 36 : 185, meta: asks && late ? '' : t.meta, fp: [v.key, kind, late, ...list.map(rest)],
    title: asks ? `${name}를 나눠 내셨나요` : `${name} 나머지 ${say(sum(rest))} 내기`, line: asks ? `나눠 내셨으면 ${day}까지${late ? '였습니다' : '입니다'}.` : late ? `${day} 기한이 지났습니다.` : `${day}까지입니다. 먼저 내고 남은 돈입니다.`,
    lead: two ? `소득세가 1천만 원을 넘으면 두 번에 나눠 낼 수 있습니다. 나눠 내셨으면 나머지는 ${day}까지${late ? '였습니다' : '입니다'}. 내신 것이 통장 자료에 없어 여쭙니다.` : asks ? `${x.dayKo(v.part.date)}까지 나간 ${a ? '소득세' : '지방소득세'} ${x.won(v.part.g)}은 예상한 금액의 절반쯤입니다. 나눠 내신 것인지 한 번에 다 내신 것인지 몰라 여쭙니다. 다 내신 것이면 「다 냈어요」를 눌러 주세요.` : `${a && b ? '소득세는 ' : ''}${late ? partSay(v) : v.why}`,
    blocks: [{ t: 'table', rows }],
    note: [two ? (b ? '「나눠 냈어요」를 누르시면 지방소득세도 나눠 내신 것으로 적습니다. 지방소득세는 한 번에 내셨으면 「한 해 세금」에서 「다 냈어요」를 눌러 주세요.' : '') : a && b ? '홈택스에서 내신 뒤, 위택스에서 지방소득세를 따로 냅니다.' : '', fix ? '신고하신 금액을 적어 주시면 나머지를 그 금액으로 셉니다.' : '', two ? '' : '통장 파일에 낸 것이 보이면 저절로 적습니다.'].filter(Boolean).join(' '),
    acts: (two ? [x.act('split', '나눠 냈어요', 'do', { do: 'split', ...keys }, { go: true }), told, bank, page] : asks ? [fix, told, a ? x.hometax('홈택스 열기') : x.wetax('위택스 열기'), page] : [a && x.hometax('홈택스 열기', { go: true }), b && x.wetax('위택스 열기', { go: !a }), told, bank || fix || page]).filter(Boolean) });
}

/* ── 오늘: 미리 내는 부가세 ── */
/* 고지서가 오는 달의 첫날부터 선다. 열흘까지는 고지서가 아직 오는 중이라 접어 둔다. 기한이 지나도 낸 것이 보이지 않으면 한 달 반까지 여쭙고, 그 돈을 빼는 부가세를 신고하는 달에 한 번 더 여쭙는다 */
const askLate = (x, s, v) => v.type === 'pre' && (x.gap(v.date, s.today) <= 45 || ['01', '07'].includes(s.today.slice(5, 7)) && Number(s.today.slice(8)) <= 27 && x.gap(v.date, s.today) <= 200);
function preRow(s, ui, x, y, v) {
  const m = x.monthOf(v.date), t = leftOf(x, s.today, v.date), late = t.n < 0, field = x.field('g', v.key), typed = ui.fields[field], had = paidOf(v), g = typed === undefined ? had : x.amountOf(typed), next = m === 4 ? 7 : 1, page = x.open('year', '한 해 세금 보기', { page: true });
  if (v.act === 'both') return x.item(v.key, { rank: 184, title: `${m}월 부가세 예정신고 하기`, line: `${x.dayKo(v.date)}까지 신고하고 냅니다.`, meta: t.meta, fp: [v.key], lead: v.why, blocks: [{ t: 'say', strong: true, text: `${t.line}.` }],
    note: '내신 금액은 통장 파일에 보이면 저절로 적습니다.', acts: [x.hometax('홈택스 열기', { go: true }), x.act('paid', '신고했어요', 'do', { do: 'paid', key: v.key }, { ends: true }), page] });
  const wait = !late && s.today.slice(8) <= '10' && !v.noted, name = `${m}월에 미리 낼 부가세`, asked = `${m}월 부가세 고지서, 내셨나요`;
  return x.item(v.key, { band: wait ? 'week' : 'now', rank: late ? 37 : 184, title: late ? asked : v.g ? `${name} ${v.noted ? x.won(v.g) : x.about(v.g)}` : `${name} 확인하기`,
    line: late ? lateSay(y, v, true) : wait ? `${m}월 10일까지 고지서가 옵니다.` : `고지서로 냅니다. ${x.dayKo(v.date)}까지입니다.`, meta: t.meta, fp: [v.key, late], head: late ? asked : name,
    lead: late ? `${lateSay(y, v)} ${next}월에 낼 부가세에서 그만큼 뺍니다.` : v.why,
    blocks: [v.g ? { t: 'big', id: 'pre', n: v.g, unit: '원', lines: [t.line, v.part ? '통장에서 나간 만큼을 뺀 나머지입니다' : v.noted ? '고지서에 적힌 금액입니다' : '장부로 계산한 예상 금액입니다'] } : { t: 'say', strong: true, text: `${t.line}.` },
      { t: 'fields', id: v.key, one: true, fields: [{ key: field, label: '고지서에 적힌 금액', side: had ? '다르면 고쳐 주세요' : '', value: typed ?? (had ? x.num(had) : ''), hint: '1,080,000', max: 14, num: true, unit: '원' }] }],
    note: late ? '국세청이 「예정고지」라고 적어 보낸 고지서입니다. 통장 파일에 낸 것이 보이면 저절로 적습니다.' : `여기서 낸 만큼 ${next}월에 낼 부가세가 줄어듭니다. 통장 파일에 낸 것이 보이면 저절로 적습니다.`,
    acts: [late ? null : x.hometax('홈택스 열기', { go: true }), x.act('paid', '냈어요', 'do', { ui: 'paid', key: v.key, next }, { ends: true, go: late, disabled: !g }), x.act('none', '고지서가 안 왔어요', 'do', { do: 'none', key: v.key, on: true }, { ends: true }), late && !seenBy(y, v) ? x.files('통장 파일 넣기', { go: false }) : null, page].filter(Boolean) });
}

/* ── 오늘: 면세사업자의 사업장 현황신고 ── */
/* 옮겨 적으실 숫자에 빠진 것이 있으면 표보다 앞에서 말한다. f.gaps는 본체의 solio-tax-reach.cjs가 준 것이다. 달이 다 가기 전에 받은 파일에는 그 뒤에 파신 것이 없다. 통째로 빈 달은 miss가 말하되, 이미 「그 뒤」라고 말한 달은 되풀이하지 않는다. 면세사업자가 끊는 것은 세금계산서가 아니라 계산서다 → 화면의 말들 */
const SELLS = ['io', 'card', 'cash', 'bank'], NAMED = { ...FILE_KO, io: '매출 계산서' }, kindsKo = (x, kinds) => { const n = kinds.map(k => NAMED[k]); return n.length < 2 ? n[0] : `${n.slice(0, -1).join(', ')}${x.tail(n.at(-2), '과', '와')} ${n.at(-1)}`; };
function lackOf(x, f) {
  const { late = null, torn = [], thin = [], wait = '' } = f.gaps || {}, each = l => l.map(g => `${monthsKo(g.months)} ${kindsKo(x, g.kinds)}`).join(', '), end = l => NAMED[l.at(-1).kinds.at(-1)], once = '겹치는 거래는 한 번만 셉니다.', upload = `${x.monthOf(f.to)}월 카드 자료는 ${x.dayKo(wait || f.to)}쯤 홈택스에 올라옵니다. 그 뒤에 한 번에 받아 넣으시면 됩니다.`;
  const miss = f.miss.filter(m => !late?.all || m < late.day.slice(0, 7)).map(m => `${x.monthOf(m)}월`);
  return [late && `${late.all ? '넣어 주신 자료는' : `${kindsKo(x, late.kinds)}${x.tail(end([late]), '은', '는')}`} ${x.dayKo(late.day)}에 받으신 것까지라 그 뒤에 ${late.kinds.some(k => SELLS.includes(k)) ? '파신' : '사신'} 것이 빠져 있습니다. ${wait ? upload : `${x.dayKo(f.to)}까지로 다시 받아 넣어 주세요.`} ${once}`,
    thin.length && `${each(thin)}${x.tail(end(thin), '이', '가')} 장부에 없습니다. ${wait && !late ? upload : '그달의 파일을 받아 넣어 주세요.'}`, torn.length && `${each(torn)}${x.tail(end(torn), '은', '는')} 달이 다 가기 전에 받으신 것뿐이라 남은 날의 거래가 장부에 없습니다. 그달을 말일까지로 다시 받아 넣어 주세요.${late ? '' : ` ${once}`}`,
    miss.length && `${miss.length > 4 ? `${miss[0]}을 비롯한 ${miss.length}달` : miss.join(', ')} 자료가 장부에 없습니다. 그달의 파일도 넣으시면 더해 드립니다.`].filter(Boolean);
}
function shopRow(s, ui, x, y, v) {
  // 빠진 것이 있으면 홈택스보다 그것을 넣으시는 일이 먼저다. 카드 자료가 아직 올라오지 않았으면(wait) 그날까지 줄을 내려 두시는 단추가 먼저다. 그날이 되면 지문(fp)이 바뀌어 다시 선다
  const f = y.form, t = leftOf(x, s.today, v.date), done = ui.mem.cells || [], lack = lackOf(x, f), hole = f.gaps?.sure === true, wait = hole && f.gaps.wait ? f.gaps.wait : '', put = hole && !wait, first = put ? x.files('파일 넣기') : wait ? { ...x.later(`${x.dayKo(wait)}에 다시 보기`), go: true, said: `${x.dayKo(wait)}에 다시 올려 드립니다.` } : null, cells = [...f.sold.map(([name, g]) => ({ name, x: '판 돈', g })), { name: '판 돈을 모두 더하면', x: '', g: f.all, sum: true }, ...f.bought.map(([name, g]) => ({ name, x: '산 돈', g }))];
  return x.item(v.key, { rank: t.n < 0 ? 36 : 35, title: '사업장 현황신고 하기', line: t.n < 0 ? `${x.dayKo(v.date)} 기한이 지났습니다.` : wait ? `카드 자료는 ${x.dayKo(wait)}쯤 올라옵니다.` : hole ? '빠진 자료부터 넣어 주세요.' : `${x.dayKo(v.date)}까지이고, 낼 세금은 없습니다.`, meta: t.meta, fp: [v.key, f.all, ...(hole ? [wait ? 'wait' : 'gone'] : [])], head: `${f.year}년 사업장 현황신고`,
    lead: '부가세를 내지 않는 면세사업자가 한 해 동안 판 금액을 홈택스에 적어 내는 신고입니다. 낼 세금은 없고, 이 신고를 보고 5월 종합소득세가 정해집니다.',
    blocks: [{ t: 'big', id: 'shop', n: f.all, unit: '원', lines: [hole ? `지금 장부에 있는 ${f.year}년 매출입니다` : `${f.year}년에 판 금액입니다`, t.line] }, lack.length ? { t: 'alerts', rows: lack.map((text, i) => ({ text, ...(wait && !i ? { act: 'files' } : {}) })) } : null,
      { t: 'cells', title: '홈택스에 옮겨 적을 숫자', side: '단추를 누르면 금액이 복사됩니다', cols: ['받은 방법과 증빙', '', '금액'], rows: cells.map((c, i) => ({ name: c.name, x: c.x, y: x.num(c.g), sum: c.sum === true, act: 'cell.' + i, done: done.includes(i) })) }],
    note: '홈택스가 미리 채워 둔 숫자와 다르면, 내시기 전에 장부에서 그 거래부터 확인해 주세요.',
    acts: [first, x.hometax(done.length ? '홈택스 다시 열기' : '홈택스 열기', { go: !hole }), x.act('paid', '신고했어요', 'do', { do: 'paid', key: v.key }, { ends: true }), x.book({}, { from: f.from, to: f.to }), wait ? x.files('파일 넣기', { block: true, quiet: true }) : lack.length && !hole ? x.files('파일 더 넣기', { go: false }) : null, ...cells.map((c, i) => x.inner('cell.' + i, `${c.name} 복사`, 'copy', { ui: 'cell', i, text: String(c.g) }))].filter(Boolean) });
}

/* ── 통장 앞일 ── */
/* 어느 잔액에서 셌는가. 매출 관리의 「예상 잔액」은 손으로 적으신 잔액으로 센 것이라, 여기서는 통장 파일의 것이라고 말한다 */
const fileOf = (x, c) => `통장 파일의 ${x.dayKo(c.at)} 잔액`;
/* 그날(until)까지 들고 날 돈의 이름. 셋부터는 둘만 적고 몇인지 말한다. sale은 달마다 한 곳에서 들어오던 돈이고, 받기로 한 돈이 그 자리를 대신한 달은 0원이다 */
function namesOf(c, type, until, unit = '가지') { const l = [...new Set(c.items.filter(i => i.type === type && i.date <= until && (type !== 'sale' || i.g > 0)).sort((a, b) => Math.abs(b.g) - Math.abs(a.g)).map(i => i.name))]; return l.length > 2 ? `${l.slice(0, 2).join(', ')} 등 ${l.length}${unit}` : l.join(', '); }
/* 지금 잔액에서 더하고 뺀 막대. sums는 본체가 센 합이고 나간 돈은 음수다. until: 그날까지 */
function flow(x, y, sums, until) {
  const c = y.cash, names = type => namesOf(c, type, until), who = namesOf(c, 'sale', until, '곳'), day = `하루 ${bare(x.about(c.sale.day))}`;
  const steps = [['들어올 매출', !who ? `${day}으로 적게 잡았습니다` : c.sale.day ? `${who}, 그 밖에 ${day}` : `달마다 들어오던 ${who}`, sums.sale], ['받기로 한 돈', names('owed'), sums.owed], ['달마다 나가는 돈', names('monthly'), sums.monthly], ['그 밖에 쓰는 돈', `한 달 ${bare(x.about(c.rest))}쯤 쓰셨습니다`, sums.rest], ['적어 두신 나갈 돈', names('plan'), sums.plan], ['다가올 세금', names('tax'), sums.tax]].filter(([, , n]) => Math.abs(n) >= 1);
  let at = c.start, peak = Math.max(1, at); for (const [, , n] of steps) peak = Math.max(peak, at += n);
  const cent = n => Math.round(n * 100) / 100, W = n => cent(Math.max(0, Math.min(1, n / peak)) * 100); at = c.start;
  const rows = [{ name: '지금 통장에 있는 돈', line: `${fileOf(x, c)}${c.accounts.length > 1 ? `, 계좌 ${c.accounts.length}개` : ''}`, from: 0, width: W(at), text: `${at < 0 ? '-' : ''}${man(x, at)}` },
    ...steps.map(([name, line, n]) => { const was = at; at += n; const from = W(Math.min(was, at)); return { name, line, from, width: Math.max(.4, cent(W(Math.max(was, at)) - from)), text: `${n < 0 ? '-' : '+'}${man(x, n)}` }; })];
  rows.push({ sum: true, name: `${x.dayKo(until)}에 ${at < 0 ? '모자라는' : '남는'} 돈`, line: '', from: 0, width: W(at), n: Math.round(Math.abs(at) / 1e4), unit: '만 원' });
  return { t: 'bars', rows };
}
/* 들어올 매출을 무엇으로 잡았는가. 달마다 한 곳에서 들어오던 돈은 하루 평균에 들어 있지 않다. 받기로 한 돈을 따로 더했으면(cut) 그만큼 하루 평균에서 뺀 것이다 */
function soldOf(x, c) { const who = namesOf(c, 'sale', c.until, '곳'), by = `최근 ${c.sale.by}일의 하루 평균으로`, month = `한 달 ${bare(x.about(c.sale.month))}입니다`; return `들어올 매출은 ${!who ? (c.sale.day ? `${by} ${month}` : '따로 잡지 않았습니다') : c.sale.day ? `달마다 들어오던 ${who}의 돈과, 그 밖의 매출을 ${by} 잡은 ${month}` : `달마다 들어오던 ${who}의 돈만 잡았습니다`}.${c.sale.cut ? ' 받기로 한 돈은 평소에 이체로 받으시던 매출의 일부로 보고 그만큼 뺐습니다.' : ''} 더 버시면 그만큼 남습니다.`; }
/* 어떻게 세었는지와 넣지 못한 것 */
const toldOf = (x, c) => ({ t: 'say', text: [soldOf(x, c),
  c.late.n && `받을 날이 지났거나 정해지지 않은 ${c.late.n}건, ${x.won(c.late.g)}은 들어올 돈에 넣지 않았습니다.`,
  c.unsent.n && `월급날이 지났는데 보냈다고 적지 않으신 급여 ${c.unsent.n}건, ${x.won(c.unsent.g)}은 오늘 나갈 돈으로 뺐습니다. 이미 보내셨으면 「급여」에 적어 주세요.`,
  c.away.length && `${c.away.join(', ')}${x.tail(c.away.at(-1), '은', '는')} 보내신 것이 통장 파일에 보이지 않아 빼지 않았습니다. 다른 통장에서 보내시면 그 통장의 파일도 넣어 주세요.`,
  c.hand.length && `이미 나간 것으로 적혀 있는 ${[...new Set(c.hand.map(v => v.name))].join(', ')}${x.tail(c.hand.at(-1).name, '은', '는')} 통장 파일에 아직 보이지 않아 잔액에서 뺐습니다. 카드나 다른 통장으로 내셨으면 그만큼 더 남습니다.`,
  c.blank.length && `${[...new Set(c.blank)].join(', ')}${x.tail(c.blank.at(-1), '은', '는')} 금액을 아직 몰라 빼지 않았습니다.`,
  c.minus && '마이너스 통장은 한도를 몰라, 모자라는 날을 따로 알려 드리지 않습니다.'].filter(Boolean).join(' ') });
const NEED = {
  none: () => ['앞으로 석 달의 통장도 계산해 드립니다', '은행에서 받은 거래내역 파일을 넣으시면, 다가올 세금과 달마다 나가는 돈을 빼고 통장에 얼마가 남는지 석 달 앞까지 보입니다.'],
  short: (x, c) => ['통장 자료가 조금 더 있어야 합니다', `지금은 ${c.days}일치입니다. 한 달 치가 넘으면 앞으로 석 달을 계산합니다. 지난 석 달을 한 번에 받아 넣으시면 더 정확합니다.`],
  old: (x, c) => [`통장 자료가 ${x.dayKo(c.at)}까지입니다`, `${c.n > 1 ? '자주 쓰시는 계좌 가운데 하나가 그날 뒤로 비어 있습니다. ' : ''}그 뒤에 오간 돈을 몰라 지금 잔액을 말씀드리지 않습니다. 오늘까지의 거래내역을 넣으시면 앞으로 석 달을 계산합니다.`],
  left: () => ['통장 파일에서 마지막 잔액을 찾지 못했습니다', '은행에서 받으실 때 거래 후 잔액이 함께 나오는 거래내역으로 받아 넣어 주세요.'],
  doubt: () => ['통장에서 읽은 금액부터 확인해 주세요', '「오늘」의 파일 줄에서 읽은 금액이 맞다고 하시면 앞으로 석 달을 바로 계산합니다.'],
};
function cashBlocks(s, x, y) {
  const c = y.cash;
  if (!c.ok) { const [head, text] = (NEED[c.need] || NEED.none)(x, c); return [{ t: 'say', strong: true, text: head }, { t: 'say', text }]; }
  // 지금보다 줄어드는 날이 있을 때만 그날을 크게 적는다
  const bad = c.short || c.tight, end = c.months.at(-1).to, low = bad ? { date: bad.date, left: -bad.g } : c.lowest, minus = low.left < 0, day = x.dayKo(low.date);
  const month = m => { const tax = -m.tax, got = m.sale + m.owed, out = tax - m.monthly - m.plan - m.rest, n = v => `${bare(x.about(v))}쯤`; return `${got < 1 && out < 1 ? '들어올 돈도 나갈 돈도 없습니다' : `${got < 1 ? '들어올 돈은 없고' : `${n(got)} 들어오고`} ${out < 1 ? '나갈 돈은 없습니다' : `${n(out)} 나갑니다`}`}.${tax > 0 ? ` 그 가운데 세금이 ${bare(x.about(tax))}입니다.` : ''}`; };
  return [{ t: 'list', title: '앞으로 석 달의 통장', side: minus ? `${fileOf(x, c)}부터 셉니다` : '모자라는 날은 없습니다', rows: c.months.map(m => ({ k: '', name: x.dayKo(m.to), line: month(m), text: balance(x, m.left), alert: m.left < 0 })) },
    minus || low.left < c.start * .97 ? { t: 'big', id: 'low', n: Math.round(Math.abs(low.left) / 1e4), unit: minus ? '만 원쯤 모자랍니다' : '만 원', lines: minus ? [`${day} 무렵입니다`, c.short ? '매출을 넉넉하게 잡아도 모자랍니다' : '매출을 적게 잡았을 때입니다. 더 버시면 모자라지 않을 수 있습니다'] : [`${day}에 가장 적게 남습니다`] } : null,
    flow(x, y, c.sums, end), toldOf(x, c)];
}
/* 아직 채우는 기간의 부가세는 그 기간의 끝까지 버실 것을 어림한 금액으로 뺀다. 「오늘」의 부가세 줄은 지금까지의 자료로만 센 금액이라, 나란히 서면 다른 까닭을 적는다 */
const stretch = (y, i) => { const v = i.type === 'tax' && y.dues.find(d => d.key === i.key); return v && v.now !== undefined && v.span ? `이대로 ${v.span.endsWith('H1') ? 6 : 12}월 말까지 버시면 내실 금액입니다` : ''; };
/* 통장이 모자라는 날. 같은 모자람을 보셨다고 하셨으면 세우지 않는다(본체의 fold) */
function shortRow(s, x, y) {
  const c = y.cash, w = c.short, day = x.dayKo(w.date), much = `${bare(x.about(w.g))}쯤`, big = c.items.filter(i => i.g < 0 && i.date <= w.date).sort((a, b) => a.g - b.g).slice(0, 6).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return x.item('short', { rank: 183, title: `${day} 무렵 통장이 ${much} 모자랍니다`, line: `${fileOf(x, c)}으로 계산했습니다.`, meta: `${x.gap(s.today, w.date)}일 뒤`, fp: ['short', w.date.slice(0, 7)], head: `${day} 무렵 통장이 ${much} 모자랍니다`,
    lead: '다가올 세금과 달마다 나가는 돈을 빼면 그 무렵 잔액이 0원 아래로 내려갑니다. 먼저 받을 돈이나 날짜를 옮길 수 있는 돈이 있으면 지금이 알맞은 때입니다.',
    blocks: [flow(x, y, w.sums, w.date), big.length ? { t: 'list', title: '그날까지 나갈 큰돈', side: '', rows: big.map(i => ({ k: x.dayKo(i.date), name: i.name, line: stretch(y, i), text: i.type === 'tax' ? x.about(-i.g) : x.won(-i.g) })) } : null, toldOf(x, c)],
    note: '모두 예상입니다. 새 통장 파일을 넣으시면 다시 계산합니다.', acts: [x.open('year', '석 달 앞까지 보기', { page: true }, { go: true, quiet: false }), x.act('seen', '확인했어요', 'do', { do: 'seen', date: w.date, g: w.g }, { ends: true }), x.open('add', '나갈 돈 적기', { form: 'add' })] });
}

/* ── 장부의 판 ── */
/* 달마다 되풀이되는 것은 석 번이 넘으면 한 줄로 접는다 */
const MANY = { hold: '원천세', ins: '4대보험료', paper: '지급명세서', work: '근로내용 확인신고서' };
/* 종합소득세 갈래가 적는 것: 5월의 종합소득세와 지방소득세, 11월의 중간예납 */
const YEARLY = ['income', 'local', 'mid'], incomeOf = s => s.parts?.income || null;
/* 종합소득세 갈래의 판이 그해의 신고를 보이고 있는가 */
const inBook = (s, v) => { const d = incomeOf(s); return d?.on === true && d.stage !== 'plan' && v.key.endsWith('-' + d.year); };
/* 「오늘」에 그 세금의 줄이 서 있는가. 기한이 지난 뒤에 그 종합소득세가 통장에서 나간 것이 보이면, 그 갈래는 줄을 내리고 신고하신 금액을 판에서만 여쭙는다(solio-income.mjs의 paidOf) */
function onToday(s, v) { const d = incomeOf(s); return v.type === 'vat' ? s.filing?.key === v.span : v.type === 'mid' ? !!d?.pre && v.key === 'mid-' + d.pre.year : YEARLY.includes(v.type) && inBook(s, v) && !(d.stage === 'late' && yearOf(s).dues.some(w => w.key === 'income-' + d.year && (w.part || w.bank && w.done))); }
/* 이 갈래가 단추를 다는가. 다른 갈래의 줄이 「오늘」에 서는 것은 거기서 적으셔야 두 곳이 어긋나지 않는다. 종합소득세는 신고했다고 적으신 뒤에 그 돈을 냈는지만 여기서 여쭙는다 */
const ours = (s, v) => !(v.type === 'ins' || v.staff || v.type === 'vat' && onToday(s, v) || YEARLY.includes(v.type) && incomeOf(s) && !v.filed);
/* 종합소득세 갈래가 다음 해로 넘어가, 신고하셨는지를 더는 여쭙지 않는 지난 5월의 것 */
const missed = (s, v) => ['income', 'local'].includes(v.type) && !!v.late && !v.filed && !!incomeOf(s) && !inBook(s, v);
/* 종합소득세 갈래에 적게 하는 단추: 그해의 판, 신고했다고 적기, 11월에 낸 금액을 적는 칸. 11월에 나간 「국세」가 중간예납이었는지는 그쪽의 판에서 고르신다 */
function incomeActs(s, v, put) {
  const d = incomeOf(s); if (!d || !YEARLY.includes(v.type)) return [];
  if (v.ask) return [put('see.' + v.key, '종합소득세 보기', 'open', { ui: 'book', page: 'income' })];
  if (missed(s, v)) return [put('filed.' + v.key, '신고했어요', 'do', { do: 'income.filed', year: v.key.slice(-4) })];
  if (v.type === 'income' && (v.part || d.on && v.key === 'income-' + d.year)) return [put('see.' + v.key, '종합소득세 보기', 'open', { ui: 'book', page: 'income' })];
  return v.type === 'mid' && !v.done && s.today >= v.open && v.key === 'mid-' + (d.pre?.year || (d.on ? d.year : '')) ? [put('nov.' + v.key, '낸 금액 적기', 'open', { ui: 'book', form: 'income.paid' })] : [];
}
/* 나눠 내실 수 있는 세금에 붙는 말. 기한이 지나기 전에는 얼마씩인지, 지난 뒤에는 나눠 내셨으면 적으시라는 말이다 */
const twoSay = (x, v) => { const say = v.sure ? x.won : x.about; return v.done || v.late ? `두 번에 나눠 내셨으면 「나눠 냈어요」를 눌러 주세요. 나머지 ${say(v.two.rest)}을 ${x.dayKo(v.two.date)}까지 낼 돈으로 세웁니다.` : `나눠 내시면 ${x.dayKo(v.date)}까지 ${say(v.two.first)}, ${x.dayKo(v.two.date)}까지 ${say(v.two.rest)}입니다.`; };
function dueRows(s, x, y, put) {
  // 기한이 지난 뗀 세금은 「오늘」의 줄처럼 가장 오래된 것 하나만 세운다. 다른 것은 넷까지 보인다. 많으면 달마다 내는 지급명세서부터 뺀다. 지방소득세만 남고 그해의 종합소득세가 빠지면 종합소득세를 세운다. 둘은 거기서 한 번에 적으신다. 이 갈래가 단추를 달지 않는 것은 「오늘」의 그 줄에서 적으신다
  const until = String(Number(s.today.slice(0, 4)) + 1) + s.today.slice(4), gone = y.dues.filter(v => v.late && !v.done), behind = gone.filter(v => v.type === 'hold'), over = gone.filter(v => v.type !== 'hold'), kept = over.filter(v => over.length < 5 || !['paper', 'work'].includes(v.type)), four = kept.slice(-4), late = [...behind.slice(0, 1), ...four.map(v => v.type === 'local' && kept.find(w => !four.includes(w) && w.key === v.key.replace('local', 'income')) || v)].sort((v, w) => (v.date < w.date ? -1 : v.date > w.date ? 1 : 0));
  const where = v => (v.type === 'hold' ? [v.ask || v.hold.state !== 'new' ? v.why : lateSay(y, v), behind.length > 1 && moreSay(v, behind.length - 1)].filter(Boolean).join(' ') : missed(s, v) ? `${v.part ? v.why : '신고 기한이 지났습니다.'} 이미 신고하셨으면 적어 주세요.` : ours(s, v) ? [lateSay(y, v), v.two && twoSay(x, v)].filter(Boolean).join(' ') : lateSay(y, v).replace('적어 주세요', `${YEARLY.includes(v.type) && !onToday(s, v) ? '「종합소득세」에' : '「오늘」에서'} 적어 주세요`)), ahead = y.dues.filter(v => !v.done && v.date >= s.today && v.date < until);
  const acts = v => {
    if (!ours(s, v)) return incomeActs(s, v, put);
    // 잘못 누르셨는데 나머지가 남은 달은 끝난 것에 서지 않으니 여기서 지우신다
    const split = () => v.two && put('split.' + v.key, '나눠 냈어요', 'do', { do: 'split', key: v.key });
    if (v.type === 'hold') return [...(s.today < v.open ? [] : [put('paid.' + v.key, toldOn(v)[0], 'do', toldOn(v)[1]), v.ask && put('not.' + v.key, '다른 돈이에요', 'do', { do: 'not', key: v.key })]), v.hand && put('unpay.' + v.key, '적은 것 지우기', 'do', { do: 'unpay', key: v.key })];
    if (v.part) return [put('paid.' + v.key, '다 냈어요', 'do', { do: 'paid', key: v.key }), ...(billed(v) ? [put('bill.' + v.key, v.noted ? '금액 고치기' : '금액 적기', 'open', { ui: 'book', page: true, form: 'bill', id: v.key })] : []), v.first && put('unpay.' + v.key, '적은 것 지우기', 'do', { do: 'unpay', key: v.key })];
    // 고지서의 금액을 모르는 것은 금액부터 적으셔야 다음 부가세에서 그만큼 뺀다
    if (v.late) return [billed(v) && !paidOf(v) ? put('bill.' + v.key, '금액 적기', 'open', { ui: 'book', page: true, form: 'bill', id: v.key }) : put('paid.' + v.key, filing(v) ? '신고했어요' : '냈어요', 'do', { do: 'paid', key: v.key }), ...(billed(v) ? [put('none.' + v.key, '안 왔어요', 'do', { do: 'none', key: v.key, on: true })] : []), split()];
    if (s.today < v.open) return [];
    return billed(v) ? [put('bill.' + v.key, v.noted ? '금액 고치기' : '금액 적기', 'open', { ui: 'book', page: true, form: 'bill', id: v.key })] : v.type === 'vat' ? [] : [put('paid.' + v.key, filing(v) ? '신고했어요' : '냈어요', 'do', { do: 'paid', key: v.key }), split()];
  };
  // 해를 넘긴 원천세는 이름에도 연도를 붙인다. 5월에 「10월 원천세」라고만 하면 올 10월로 읽힌다
  const nameIn = v => (v.type === 'hold' ? v.name.replace(/^\d+월/, () => x.monthIn(v.key.slice(5), s.today)) : v.name);
  return { late, ahead, rows: [...late, ...ahead].map(v => ({ k: x.dayIn(v.date, s.today), name: nameIn(v), line: v.ask && v.type !== 'hold' ? v.why : v.late ? where(v) : v.part && !v.ask && ours(s, v) ? partSay(v) : onToday(s, v) ? `${v.why} 「오늘」에 ${v.type === 'mid' ? '내기' : '신고하기'} 줄이 서 있습니다.` : v.was ? `${v.why} 신고하신 금액을 「종합소득세」에 적어 주시면 그 금액으로 셉니다.` : v.two ? `${v.why} ${twoSay(x, v)}` : v.why, text: amountOn(x, v), alert: v.late === true && !v.ask && (filing(v) || seenBy(y, v) && y.payer), dim: !v.late && v.g === null && v.act !== 'file', acts: acts(v) })) };
}
function doneRows(s, x, y, put) {
  const day = v => v.paid?.date || v.date, all = y.dues.filter(v => v.done && day(v).slice(0, 4) === s.today.slice(0, 4)).sort((a, b) => (day(a) < day(b) ? -1 : day(a) > day(b) ? 1 : 0)), fold = Object.keys(MANY).filter(t => all.filter(v => v.type === t).length > 3), last = all.findLast(v => v.type === 'hold' && v.hand), inFold = v => fold.includes(v.type) && v !== last, money = l => l.reduce((n, v) => n + (v.g || 0), 0), said = l => (money(l) ? (l.every(v => v.sure || !v.g) ? x.won : x.about)(money(l)) : '');
  // 접힌 줄에는 단추가 없다. 마지막에 적으신 원천세는 잘못 누르셨을 때 지우시게 따로 세운다. 해가 바뀐 뒤에 적으신 지난해의 원천세도 그래서 세우고, 올해 낸 돈에는 넣지 않는다
  const old = y.dues.filter(v => v.type === 'hold' && v.done && v.hand && day(v).slice(0, 4) < s.today.slice(0, 4)).map(v => ({ k: x.dayKo(day(v)), name: v.name, line: `지난해에 ${v.g ? '냈다고' : '신고했다고'} 적으셨습니다.`, text: v.g ? x.won(v.g) : '신고함', done: true, acts: [put('unpay.' + v.key, '지우기', 'do', { do: 'unpay', key: v.key })] }));
  const rows = all.filter(v => !inFold(v)).map(v => ({ k: v.undated ? '' : x.dayKo(day(v)), name: v.name, line: v.none ? '고지서가 오지 않았다고 하셨습니다.' : v.bank ? '통장에서 낸 것을 보았습니다.' : v.filed && !(v.hand && v.g) || filing(v) && (v.hand || v.type === 'hold') ? `신고했다고 적으셨습니다.${v.two ? ` ${twoSay(x, v)}` : ''}` : v.act === 'file' ? '' : '냈다고 적으셨습니다.', text: v.none ? '없음' : v.act === 'file' || v.g === 0 ? '신고함' : v.g === null ? '금액 모름' : v.sure ? x.won(v.g) : x.about(v.g), done: true,
    acts: v.none ? [put('none.' + v.key, '왔어요', 'do', { do: 'none', key: v.key, on: false })] : v.hand ? [put('unpay.' + v.key, '지우기', 'do', { do: 'unpay', key: v.key })] : v.bank && !v.lock ? [put('not.' + v.key, '다른 돈이에요', 'do', { do: 'not', key: v.key })] : v.two ? [put('split.' + v.key, '나눠 냈어요', 'do', { do: 'split', key: v.key })] : [] }));
  for (const t of fold) { const l = all.filter(v => v.type === t && inFold(v)); rows.push({ k: '', name: `${MANY[t]} ${l.length}번`, line: `${x.monthOf(day(l[0]))}월부터 ${x.monthOf(day(l.at(-1)))}월까지`, text: said(l) || '신고함', done: true }); }
  return { rows: [...old, ...rows], sum: said(all) };
}
function outRows(s, x, y, put) {
  const c = y.cash, found = c.ok ? [...c.monthly].sort((a, b) => a.day - b.day) : [], day = n => (n > 30 ? '말일' : `${n}일`), named = m => (m.cat && m.cat !== '그 밖에' && !m.name.includes(m.cat) ? `${m.cat}, ` : ''), twin = a => { const t = c.ok && c.twins.find(t => t.id === a.id); return t ? `${t.crew ? '「급여」에 적으신' : '통장에서 찾은'} ${t.crew && t.name === '급여' ? '것과' : `「${t.name}」${x.tail(t.name, '과', '와')}`} 같은 돈으로 보고 한 번만 뺍니다.` : ''; };
  // 직원 급여는 「급여」에 적으신 것이라 거기서 고치신다
  return [...found.map((m, i) => ({ k: day(m.day), name: m.name, line: m.crew ? `「급여」에 적으신 금액입니다. 다음 월급날은 ${x.dayKo(m.next)}입니다.` : `${named(m)}${x.dayKo(m.last)}에 나갔습니다.`, text: x.won(m.g), acts: m.crew ? [] : [put('stop.' + i, '이제 안 나가요', 'do', { do: 'stop', key: m.key })] })),
    ...y.adds.filter(a => a.every || a.date >= s.today).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map((a, i) => ({ k: a.every ? day(Number(a.date.slice(8))) : x.dayKo(a.date), name: a.name, line: twin(a) || (a.every ? '달마다 나간다고 적으셨습니다.' : '한 번 나간다고 적으셨습니다.'), text: x.won(a.g), acts: [put('edit.' + i, '고치기', 'open', { ui: 'book', page: true, form: 'add', id: a.id }), put('drop.' + i, '지우기', 'do', { do: 'drop', id: a.id })] })),
    ...(c.ok ? c.stopped : []).map((m, i) => ({ k: '', name: m.name, line: '이제 안 나간다고 하셨습니다.', text: x.won(m.g), dim: true, acts: [put('back.' + i, '다시 넣기', 'do', { do: 'back', key: m.key })] }))];
}
/* 판의 첫 글: 다음에 나갈 돈. 같은 날에 낼 것이 여럿이면 더해서 말한다(5월의 종합소득세와 지방소득세, 10일의 원천세와 4대보험료). 세금이 아닌 보험료가 섞이면 「낼 돈」이라고 한다 */
function headOf(x, ahead) {
  const pays = ahead.filter(v => v.act !== 'file' && v.g !== 0), day = pays[0]?.date, l = pays.filter(v => v.date === day), known = l.filter(v => v.g), g = known.reduce((n, v) => n + v.g, 0); if (!l.length) return '앞으로 한 해에 낼 세금';
  const what = `다음에 낼 ${l.some(v => v.type === 'ins') ? '돈' : '세금'}은`, names = l.length > 2 ? `${l[0].name} 등 ${l.length}가지` : l.length > 1 ? `${l[0].name}${x.tail(l[0].name, '과', '와')} ${l[1].name}` : l[0].name;
  return g ? `${what} ${x.dayKo(day)}, ${known.length < l.length ? '금액을 아는 것만 ' : ''}${known.every(v => v.sure) ? x.won(g) : x.about(g)}입니다` : `${what} ${names}, ${x.dayKo(day)}까지입니다`;
}
function page(s, ui, x) {
  const y = yearOf(s); if (!y) return null;
  // 조각 안의 단추는 예순 개까지다. 넘으면 그 줄은 단추 없이 선다
  const inside = [], put = (id, label, kind, run, more) => { if (inside.length >= 56) return ''; inside.push(x.inner(id, label, kind, run, more)); return id; }, tidy = rows => rows.map(r => ({ ...r, acts: (r.acts || []).filter(Boolean) }));
  const { late, ahead, rows } = dueRows(s, x, y, put), next = ahead.find(v => v.act !== 'file' && v.g !== 0), sum = ahead.reduce((n, v) => n + (v.g || 0), 0), blank = ahead.some(v => v.g === null), outs = outRows(s, x, y, put), paid = doneRows(s, x, y, put), c = y.cash;
  const half = y.dues.some(v => v.type === 'hold') || !!y.half;
  return { label: '한 해 세금', head: headOf(x, ahead),
    lead: s.kind.corp ? '12월에 결산하는 법인의 날짜로 세웠습니다. 부가세 말고는 금액을 세지 않으니 세무사님과 함께 봐 주세요.' : s.kind.known ? '장부로 계산한 예상 금액입니다. 통장 파일에 낸 것이 보이면 저절로 냈다고 적습니다.' : '과세 유형을 아직 고르지 않으셔서 일반과세자로 계산했습니다. 「내 가게」에서 고르시면 날짜와 금액을 바로 다시 세웁니다.',
    blocks: [rows.length ? { t: 'list', title: '앞으로 한 해', side: sum ? `${blank ? '금액을 아는 것만 ' : ''}${x.about(sum)}` : '', rows: tidy(rows) } : null, ...cashBlocks(s, x, y),
      outs.length ? { t: 'list', title: '앞으로 나갈 돈', side: c.ok && c.monthly.length ? '통장에서 찾은 것과 적어 두신 것' : '', rows: tidy(outs) } : null, paid.rows.length ? { t: 'list', title: `${s.today.slice(0, 4)}년에 낸 세금`, side: paid.sum, rows: tidy(paid.rows) } : null,
      half ? { t: 'choice', show: true, label: '뗀 세금을 언제 내시나요. 반기마다 내시려면 세무서의 승인이 있어야 합니다.', acts: [put('half.m', '달마다 내요', 'do', { do: 'half', on: false }, { on: !y.half }), put('half.h', '반기마다 내요', 'do', { do: 'half', on: true }, { on: !!y.half })].filter(Boolean) } : null].filter(Boolean),
    note: '모두 예상 금액입니다. 실제로 낼 금액은 신고서와 고지서에서 정해집니다.',
    acts: [c.ok ? null : c.need === 'doubt' ? null : x.files('통장 파일 고르기', { go: true }), x.open('add', '나갈 돈 적기', { form: 'add' }), late.length || !next || !same(next.date, s.today) ? null : x.hometax('홈택스 열기'), ...inside].filter(Boolean) };
}

/* ── 적는 칸 ── */
const forms = x => ({
  add: { label: '나갈 돈 적기',
    form(s, v, id) {
      const was = yearOf(s)?.adds.find(a => a.id === id), every = (v.every ?? (was?.every ? 'every' : 'once')) === 'every';
      if (id && !was) return null;
      return { title: was ? '나갈 돈 고치기' : '나갈 돈 적기', lead: '통장 파일에 아직 없는 돈을 적어 두시면, 앞으로 석 달의 통장에서 그날 뺍니다.', go: was ? '고치기' : '적어 두기',
        fields: [{ key: 'name', label: '어디에 나가나요', hint: '새 의자 잔금', max: 40, value: was?.name || '' }, { key: 'g', label: '금액', hint: '300,000', max: 14, num: true, unit: '원', value: was ? x.num(was.g) : '' },
          { key: 'every', label: '달마다 나가나요', options: [['once', '한 번만 나가요'], ['every', '달마다 나가요']], value: was?.every ? 'every' : 'once' }, { key: 'date', label: every ? '언제부터 나가나요' : '언제 나가나요', date: true, value: was?.date || s.today, max: `${Number(s.today.slice(0, 4)) + 2}-12-31` }] };
    },
    take(v, s, id) {
      const name = String(v.name || '').trim(), g = x.amountOf(v.g), date = String(v.date || '');
      return !name ? { fail: '어디에 나가는 돈인지 적어 주세요.' } : !g ? { fail: '금액을 숫자로 적어 주세요.' } : !/^20\d\d-\d\d-\d\d$/.test(date) ? { fail: '날짜를 골라 주세요.' } : { do: 'add', ...(id ? { id } : {}), name, g, date, every: v.every === 'every' };
    } },
  bill: {
    form(s, v, id) {
      const d = yearOf(s)?.dues.find(q => q.key === id); if (!d) return null;
      return { title: '고지서 금액 적기', lead: `${x.dayKo(d.date)}까지 낼 ${d.name}입니다. 고지서에 적힌 금액을 그대로 적어 주세요.`, go: '적어 두기', fields: [{ key: 'g', label: '고지서에 적힌 금액', hint: '1,080,000', max: 14, num: true, unit: '원', value: paidOf(d) ? x.num(paidOf(d)) : '' }, { key: 'paid', label: '벌써 내셨나요', options: [['no', '아직이에요'], ['yes', '냈어요']], value: 'no' }] };
    },
    take(v, s, id) { const g = x.amountOf(v.g); return g ? { do: v.paid === 'yes' ? 'paid' : 'note', key: id, g } : { fail: '금액을 숫자로 적어 주세요.' }; } },
});

/* 칸과 알림의 글 도구. 접점이 주는 x와 같은 셈이고, 적는 칸(forms)에는 x가 오지 않아 여기 둔다 */
const num = n => Math.round(Number(n) || 0).toLocaleString('ko-KR'), dayKo = d => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const amountOf = v => { const t = String(v ?? '').replace(/[\s,원₩]/g, ''); return /^\d{1,11}$/.test(t) && Number(t) <= 1e10 ? Number(t) : 0; };
/* ── 앱의 다른 자리가 같은 숫자를 말하게 ── 장부와 내 가게, 가게 업무가 쓴다 */
/* 내 가게의 「예상 잔액」에 설 말(part.shop). 통장 파일로 셀 수 있을 때만 준다. null이면 손으로 적으신 잔액으로 센 것이 선다 */
export function cashWord(s) {
  const c = yearOf(s)?.cash; if (!c?.ok) return null;
  const end = c.months.at(-1), bad = c.short || c.tight, won = n => `${n < 0 ? '-' : ''}${num(Math.abs(n) / 1e4)}만 원`;
  return { short: !!c.short, text: c.short ? `${dayKo(bad.date)} 무렵 ${won(bad.g)}쯤 모자람` : bad ? `${dayKo(bad.date)} 무렵 빠듯함` : `${dayKo(end.to)}에 ${won(end.left)}쯤, 모자라는 날 없음` };
}
const obj = (x, w) => `「${w}」${x.tail(w, '을', '를')}`, paidSay = (x, r) => r.rest ? `${r.name}로 ${x.won(r.got)}을 냈다고 적었습니다. 나머지 ${x.won(r.rest)}은 낼 돈으로 남겼습니다.` : `${r.name}${x.tail(r.name, '을', '를')} ${r.fixed ? '고쳐 신고했다고' : r.file ? '신고했다고' : '냈다고'} 적었습니다.`;

export const part = {
  key: 'year', name: '한 해 세금',
  rows(s, ui, x) {
    const y = yearOf(s); if (!y) return [];
    const pre = y.dues.filter(v => ['pre', 'corpvat'].includes(v.type) && !v.done && (v.late ? askLate(x, s, v) : s.today >= v.open)).at(-1), shop = y.form && y.dues.find(v => v.key === y.form.key), holds = y.dues.filter(v => v.type === 'hold' && !v.done), behind = holds.filter(v => v.late), soon = holds.find(v => !v.late && x.gap(s.today, v.date) <= 7), rest = restOf(s, x, y);
    return [behind.length && holdRow(s, x, y, behind[0], behind.length - 1), soon && holdRow(s, x, y, soon, 0), rest && restRow(s, x, y, rest), shop && shopRow(s, ui, x, y, shop), y.cash.ok && y.cash.short && !y.fold && shortRow(s, x, y), pre && preRow(s, ui, x, y, pre)].filter(Boolean);
  },
  page,
  shop(s) { const w = cashWord(s); return w ? [{ k: 'cash', ...w }] : []; },
  forms: forms({ num, dayKo, amountOf }),
  ui: {
    /* 칸에 적으신 금액으로 냈다고 적는다. 고치지 않으셨으면 보이는 금액이다 */
    async paid(s, p, live, k) {
      const field = k.x.field('g', p.key), typed = s.ui.fields[field], g = typed === undefined ? 0 : amountOf(typed);
      if (typed !== undefined && !g) return { ok: false, note: '고지서에 적힌 금액을 숫자로 적어 주세요.' };
      const r = await k.ask({ do: 'paid', key: p.key, ...(g ? { g } : {}) });
      if (!r) return null;
      if (r.ok !== true) return k.fail(r);
      delete s.ui.fields[field];
      return { ok: true, say: `냈다고 적었습니다. ${p.next}월에 낼 부가세에서 뺍니다.`, undo: k.undo(r) };
    },
    async cell(s, p, live, k) { k.copy(p.text); s.ui.mem.cells = [...new Set([...(s.ui.mem.cells || []), p.i])]; return { ok: true, say: '금액을 복사했습니다. 홈택스의 그 칸에 붙여 넣으세요.' }; },
  },
  say: {
    paid: (p, r, x) => paidSay(x, r), split: (p, r, x) => { const say = r.sure ? x.won : x.about; return `먼저 낼 ${say(r.got)}을 냈다고 적고, 나머지 ${say(r.rest)}을 ${x.dayKo(r.date)}까지 낼 돈으로 세웠습니다.`; }, unpay: () => '냈다고 적은 것을 지웠습니다.', note: (p, r) => `${r.name} 금액을 고지서대로 맞췄습니다.`, none: (p, r) => (r.on ? '고지서가 오지 않은 것으로 적었습니다.' : '다시 낼 것으로 세웠습니다.'), not: () => '다른 돈으로 보고, 다시 낼 것으로 세웠습니다.',
    add: (p, r, x) => `${obj(x, r.name)} 나갈 돈에 적었습니다.${r.like ? ` 통장에서 찾은 「${r.like}」${x.tail(r.like, '과', '와')} 금액과 날이 비슷합니다. 같은 돈이면 적으신 것을 지워 주세요.` : ''}`, drop: (p, r, x) => `${obj(x, r.name)} 지웠습니다.`, stop: (p, r, x) => `${obj(x, r.name)} 앞으로는 빼지 않습니다. 통장에서 또 나가면 다시 뺍니다.`, back: (p, r, x) => `${obj(x, r.name)} 다시 나갈 돈에 넣었습니다.`,
    half: (p, r) => `${Number(r.from.slice(5))}월에 주신 돈부터 ${p.on ? '반기' : '달'}마다 내는 날짜로 세웠습니다.`, seen: () => '금액이 많이 늘거나 날짜가 당겨지면 다시 알려 드립니다.',
  },
  pass: ['split', 'unpay', 'note', 'none', 'not', 'add', 'drop', 'stop', 'back', 'half', 'seen'],
  told: (r, s, x) => ({ text: '미리 내셨다고 적으신 부가세입니다. 통장 파일에서 보이면 그 줄로 바뀝니다.', acts: [x.open('year', '한 해 세금 보기', { page: true })] }),
};
