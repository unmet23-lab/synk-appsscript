/* 솔리오 급여의 화면 가운데 직원 신고(2026-12-26). 본체 쪽 짝은 src/solio-wage-report.cjs이고, 갈래의 나머지는 solio-wage.mjs에 있다. DOM이 없다.
   「오늘」에 서는 줄은 일곱이다: 4대보험 가입 신고, 퇴사 신고, 한 달이 안 되게 일하신 분의 근로내용, 보험료 지원 신청, 신청한 지원의 답, 따로 돌려 드릴 보험료, 3월의 보수총액. 여러 분이면 저마다 한 줄로 모은다.
   신고하고 신청하는 일은 사람이 한다. 여기서는 신고서에 옮겨 적을 것과 기한만 보인다. 화면 글에는 가운뎃점과 줄표를 쓰지 않는다 */
import { won, dayKo, dayIn, monthIn, monthOf } from './solio-tax-today.mjs';

/* ── 급여 화면(solio-wage.mjs)과 함께 쓰는 말 ── */
export const yearKo = d => `${String(d).slice(0, 4)}년`;
export const timeKo = m => { const h = Math.floor(m / 60), r = m % 60; return h && r ? `${h}시간 ${r}분` : r ? `${r}분` : `${h}시간`; };
export const namesKo = l => l.slice(0, 3).map(p => p.name + '님').join(', ') + (l.length > 3 ? ` 등 ${l.length}명` : '');
/* 제목은 예순 자까지라 긴 이름은 줄인다 */
export const titled = (name, rest) => (name.length + rest.length > 60 ? name.slice(0, 59 - rest.length) + '…' : name) + rest;

const INS = { hi: '건강보험', np: '국민연금', ei: '고용보험' }, KS = Object.keys(INS), sumBy = (l, f) => l.reduce((n, v) => n + f(v), 0);
/* 신고서에 옮겨 적을 날과 달. 올해가 아니면 늘 해를 붙인다 */
const yearly = (d, today, text) => (d.slice(0, 4) === today.slice(0, 4) ? text : `${yearKo(d)} ${text}`), whole = (d, today) => yearly(d, today, dayKo(d)), wholeMonth = (m, today) => yearly(m, today, `${monthOf(m)}월`);
/* 보험의 이름들: 「건강보험과 국민연금」. 셋이 다 있으면 「4대보험」이다. 산재보험은 고용보험으로 신고하면 함께 된다 */
const insKo = ks => { const l = KS.filter(k => ks.includes(k)); return l.length === 3 ? '4대보험' : l.map(k => INS[k]).join('과 '); }, kindsOf = list => insKo(list.flatMap(p => p.list.map(v => v.k)));
const isLate = s => v => !v.old && v.due < s.today;
/* 기한의 형편. 솔리오에 적으시기 전에 지난 기한(old)은 늦었다고 하지 않는다. → {late: 지난 것, rank, line, mark}. mark는 줄의 지문(fp)에 넣는다. 「나중에 하기」로 넘기신 줄도 어느 한 분의 기한이 새로 사흘 안으로 오거나 지나면 다시 선다 */
function when(s, x, list, nameOf = l => insKo(l.map(v => v.k))) {
  const all = list.flatMap(p => p.list.map(v => ({ ...v, id: `${p.id} ${v.k || v.m} ${v.due}` }))), late = all.filter(isLate(s)), left = all.filter(v => v.due >= s.today), soon = left.filter(v => x.gap(s.today, v.due) <= 3);
  return { late, rank: late.length ? 36 : soon.length ? 37 : 186, line: late.length ? `${nameOf(late)} 신고 기한이 지났습니다.` : `${dayIn(left.map(v => v.due).sort()[0], s.today)}까지입니다.`, mark: [...late.map(v => 'late ' + v.id), ...soon.map(v => v.id)] };
}
/* 보험료 지원은 신청하신 달부터라, 넘기신 줄도 달이 바뀌기 이레 앞이면 다시 선다 */
const turnOf = today => new Date(Date.parse(today + 'T00:00:00Z') + 7 * 864e5).toISOString().slice(0, 7);
const LATE = '기한이 지났으니 오늘 내시는 편이 낫습니다.', ID = '주민등록번호는 솔리오에 적지 않으니 신고서에 직접 적어 주세요.', ONE = '누리집 한 곳에서 내시면 네 공단이 함께 받습니다.';
/* 보험마다의 날과 기한. 솔리오에 적으시기 전에 지난 기한이면 그렇다고 적는다 */
const datesOf = (s, title, word, list) => ({ t: 'cells', title, side: '', cols: ['보험', word, '신고 기한'], rows: list.map(v => ({ name: INS[v.k], x: whole(v.on, s.today), y: dueKo(s, v.due) })) });
const dueKo = (s, d) => (d < s.today ? `${whole(d, s.today)} 지남` : `${dayKo(d)}까지`), nearest = (s, p) => dueKo(s, p.list.filter(v => !v.old).map(v => v.due).sort()[0]);
/* 여러 분을 모은 줄의 한 분: 옮겨 적으실 것(cells) 뒤에 기한들을 적는다. 「건강보험은 10월 15일까지, 국민연금과 고용보험은 11월 16일까지」. 줄 오른쪽에는 가장 가까운 것만 서니 나머지를 놓치지 않으시게 한다. 기한이 하나뿐이면 오른쪽의 것으로 된다 */
function lineOf(s, p, cells) {
  const days = [...new Set(p.list.map(v => v.due))].sort(), dues = days.length < 2 ? [] : days.map(d => `${insKo(p.list.filter(v => v.due === d).map(v => v.k))}은 ${dueKo(s, d)}`);
  return [cells.join(', '), dues.join(', ')].filter(Boolean).join('. ');
}
/* 그런 기한(is)이 있는 보험. 여러 분이면 누가 무엇인지 나눠 말한다: 「김가람님은 4대보험, 이보라님은 건강보험」. 한 분이면 이름은 줄의 제목에 이미 있다 */
const whoKo = (list, is) => {
  const by = new Map(); for (const q of list) { const ins = insKo(q.list.filter(is).map(v => v.k)); if (ins) by.set(ins, [...(by.get(ins) || []), q]); }
  return [...by].map(([ins, l]) => (list.length < 2 ? ins : `${namesKo(l)}은 ${ins}`)).join(', ');
};
const lateRow = (s, list) => (list.some(q => q.list.some(isLate(s))) ? [{ text: `${whoKo(list, isLate(s))} 신고 ${LATE}` }] : []), oldRow = list => (list.some(q => q.list.some(v => v.old)) ? [{ text: `직원을 적으시기 전에 ${whoKo(list, v => v.old)} 신고 기한이 지났습니다. 이미 하셨으면 신고했다고만 눌러 주세요.` }] : []);
/* 줄 하나를 짓는 도구. 조각 안의 단추를 모은다 */
const kit = x => { const acts = []; return { acts, put: (...a) => { const v = x.inner(...a); acts.push(v); return v.id; } }; }, idsOf = list => list.map(p => p.id);
const site = (x, more = { go: true }) => x.act('social', '4대보험 누리집 열기', 'open', { do: 'social' }, more), done = (x, kind, list, label, more = {}) => x.act(more.id || 'done', label, 'do', { do: 'reported', kind, list: idsOf(list), ...(more.aid === undefined ? {} : { aid: more.aid }) }, { ends: true });
/* 여러 분을 한 줄로 모았을 때, 한 분만 신고하셨다고 적는 단추와 셋 가운데 일부에만 신고하시는 분의 보험 */
const each = (k, kind, p, i) => [k.put('one' + i, '신고했어요', 'do', { do: 'reported', kind, list: [p.id] })], only = p => (p.list.length < 3 ? [`${insKo(p.list.map(v => v.k))}만`] : []);

/* ── 4대보험 가입 신고 ── */
const HELP = '지난 한 해 동안 다른 곳에서 고용보험이나 국민연금에 들어 있던 분과, 재산이나 다른 소득이 많은 분은 받지 못합니다. 모르셔도 신청하시면 공단이 기록을 보고 정합니다.';
const gainRows = (list, staff) => [['사장님이 덜 내실 금액', `한 달에 예상 ${won(sumBy(list, p => p.gain.shop))}`], [staff, `한 달에 예상 ${won(sumBy(list, p => p.gain.staff))}`]], theirs = list => (list.length > 1 ? '직원들이 덜 낼 금액' : `${list[0].name}님이 덜 낼 금액`);
function joinRow(s, x, t) {
  const list = t.join, [p] = list, one = list.length < 2, k = kit(x), w = when(s, x, list), word = kindsOf(list), mine = list.filter(q => q.gain), gains = mine.length ? [...mine, ...t.aid] : [], ask = gains.length > 0 && !t.applied, rows = [...lateRow(s, list), ...oldRow(list)], choices = [], of = q => (one ? '' : `${q.name}님은 `);
  const three = list.filter(q => q.list.some(v => v.three)), grown = list.some(q => q.list.some(v => v.grown)), room = 60 - (one ? 0 : list.length);
  if (t.first) rows.push({ text: list.some(q => q.list.some(v => !v.grown && !v.three)) ? '직원을 처음 쓰시는 가게면 사업장부터 등록합니다. 누리집의 「사업장 업무」에서 성립신고를 내시면 되고, 첫 직원이 온 날부터 14일 안입니다.' : `${word}에 처음 드는 가게면 사업장부터 등록합니다. 누리집의 「사업장 업무」에서 성립신고를 내시면 됩니다.` });
  if (grown) rows.push({ text: `일하는 시간이나 보수가 늘어 ${whoKo(list, v => v.grown)}에 새로 들게 되셨습니다.` });
  if (three.length) rows.push({ text: `${one ? '' : namesKo(three) + '은 '}짧게 일하다 석 달을 채우셔서 처음 들어오신 날로 거슬러 고용보험에 듭니다. 신고하시기 전에 근로복지공단 1588-0075에 한 번 확인하세요.` });
  list.forEach((q, i) => {
    // 줄 하나의 조각 단추는 예순 개까지다. 여쭐 분이 그보다 많으면 앞의 분부터 여쭙는다
    const two = (id, why, label, sure) => { if (k.acts.length + sure.length > room) return; rows.push({ text: of(q) + why }); choices.push({ t: 'choice', show: true, label: of(q) + label, acts: sure.map(([key, say, on]) => k.put(`${key}${i}`, say, 'do', { do: id, id: q.id, on })) }); };
    const gray = ['np', 'hi'].filter(y => q.list.some(v => v.k === y)).map(y => INS[y]).join('과 ');
    if (q.asks.includes('enrolled')) two('enrolled', `한 주에 ${timeKo(q.week)}이면 한 달로는 60시간이 넘어, ${gray}에 들어야 하는지가 공단마다 갈릴 수 있습니다.`, `${gray}에 가입하실 분인가요`, [['in', '가입해요', true], ['out', '가입하지 않아요', false]]);
    if (q.asks.includes('long')) two('long', '한 주에 15시간보다 적게 일하셔서, 석 달 이상 일하실 때만 고용보험에 신고합니다.', '석 달 이상 일하실 분인가요', [['long', '석 달 이상', true], ['brief', '석 달보다 짧게', false]]);
  });
  const half = q => q.list.some(v => v.k === 'np' && !v.on.endsWith('-01')), onKo = q => { const days = [...new Set(q.list.map(v => v.on))]; return days.length < 2 ? `자격취득일 ${whole(days[0], s.today)}` : `자격취득일 ${days.map(d => `${insKo(q.list.filter(v => v.on === d).map(v => v.k))} ${whole(d, s.today)}`).join(', ')}`; };
  const support = !gains.length ? [] : t.applied ? [{ t: 'say', text: `보험료 지원은 이미 신청해 두셨습니다. ${one ? '이분도' : '새로 오신 분도'} 조건에 맞으면 공단이 함께 지원하니 따로 신청하지 않으셔도 됩니다.` }]
    : [{ t: 'table', title: '함께 신청하실 보험료 지원', side: one && gains.length < 2 ? '두루누리' : namesKo(gains), rows: gainRows(gains, theirs(gains)) }, { t: 'say', text: `신청한 달부터 서른여섯 달까지 나라에서 지원하고, 앞의 달 몫은 주지 않습니다. ${t.first ? '사업장을 처음 등록하실 때는 성립신고서의 지원 신청 칸에 표시하시고, 이미 등록하신 가게면 ' : ''}누리집의 「사업장 업무」에서 「두루누리보험료지원」을 고르시면 됩니다.` }, { t: 'say', text: HELP }];
  return x.item('join', { rank: w.rank, title: one ? titled(p.name, `님 ${word} 가입 신고하기`) : `직원 ${list.length}명 ${word} 가입 신고하기`, line: `${w.line}${ask && !w.late.length ? ' 보험료 지원도 함께 신청하세요.' : ''}`, fp: [...list.flatMap(q => [q.id, ...q.list.map(v => v.k + v.due)]), ...w.mark, ask ? turnOf(s.today) : ''],
    lead: `${word === '고용보험' ? '이번에는 고용보험에만 신고하시면 됩니다. 산재보험은 함께 신고한 것이 됩니다.' : `${list.every(q => q.list.every(v => v.grown)) ? `${word}에 새로 드시는 분을 신고합니다.` : `직원을 새로 쓰시${grown ? '거나 일하는 시간이 늘' : ''}면 4대보험에 신고합니다.`} ${ONE}`} 아래 것을 옮겨 적으시면 됩니다.`,
    blocks: [...(one ? [datesOf(s, '신고서에 적을 날', '자격취득일', p.list), { t: 'table', rows: [['월 보수', won(p.pay)], ['1주 소정근로시간', timeKo(p.week)], ...(half(p) ? [['국민연금 취득 월 납부', '희망하지 않음']] : [])] }]
      : [{ t: 'list', title: '신고서에 적을 것', side: `${list.length}명`, rows: list.map((q, i) => ({ name: q.name, line: lineOf(s, q, [onKo(q), `월 보수 ${won(q.pay)}`, `1주 ${timeKo(q.week)}`, ...only(q)]), text: nearest(s, q), acts: each(k, 'join', q, i) })) }, list.some(half) ? { t: 'say', text: '국민연금의 자격취득일이 1일이 아닌 분은 「취득 월 납부」를 「희망하지 않음」으로 적으시면 솔리오의 계산과 맞습니다.' } : null]), rows.length ? { t: 'alerts', rows } : null, ...choices, ...support],
    note: `${grown ? '' : '자격취득일은 들어오신 날입니다. '}${ID} 세무사님께 맡기셨으면 신고가 됐는지 여쭤보신 뒤에 눌러 주세요.`,
    acts: [site(x), ...(ask ? [done(x, 'join', list, '신고와 지원 신청을 했어요', { id: 'both', aid: true }), done(x, 'join', list, '신고만 했어요', { aid: false })] : [done(x, 'join', list, one ? '신고했어요' : '모두 신고했어요')]), x.later(), ...k.acts] });
}

/* ── 나라의 보험료 지원(두루누리) ── */
const APPLY = '누리집의 「사업장 업무」에서 「두루누리보험료지원」을 고르시면 됩니다. 막히시면 근로복지공단 1588-0075에 물어보실 수 있습니다.';
function aidRow(s, x, list) {
  const [p] = list, one = list.length < 2, k = kit(x);
  return x.item('aid', { rank: 186, title: one ? titled(p.name, '님 보험료 지원 신청하기') : `직원 ${list.length}명 보험료 지원 신청하기`, line: `받게 되면 사장님 몫이 한 달에 예상 ${won(sumBy(list, q => q.gain.shop))} 줄어듭니다.`, fp: [...idsOf(list), turnOf(s.today)],
    lead: '새로 쓰신 직원의 국민연금과 고용보험 보험료를 나라에서 서른여섯 달까지 지원합니다. 이름은 「두루누리 보험료 지원」입니다.',
    blocks: [one ? { t: 'table', rows: gainRows(list, theirs(list)) }
      : { t: 'list', title: '한 달에 덜 내는 예상 금액', side: `${list.length}명`, rows: list.map((q, i) => ({ name: q.name, line: `사장님 ${won(q.gain.shop)}, 직원 ${won(q.gain.staff)}`, text: '', acts: [k.put('not' + i, '대상이 아니에요', 'do', { do: 'aid', list: [q.id], on: false })] })) },
    { t: 'alerts', rows: [{ text: '앞의 달 몫은 거슬러 주지 않습니다. 이달 안에 신청하시면 이달 보험료부터 지원받습니다.' }, { text: HELP }] }, { t: 'say', text: APPLY }], note: '공단이 정하기 전까지 솔리오는 보험료를 다 떼는 것으로 계산합니다.',
    acts: [site(x), x.act('applied', one ? '신청했어요' : '모두 신청했어요', 'do', { do: 'aid', list: idsOf(list), on: true }, { ends: true }), ...(one ? [x.act('not', '대상이 아니에요', 'do', { do: 'aid', list: [p.id], on: false }, { ends: true })] : []), x.later(), ...k.acts] });
}
function answerRow(s, x, list) {
  const [p] = list, one = list.length < 2, k = kit(x), YES = '지원받게 됐어요', NO = '안 된대요', since = [...new Set(list.map(q => q.since))].sort().map(m => monthIn(m, s.today)).join(', ');
  return x.item('answer', { rank: 187, title: one ? titled(p.name, '님 보험료 지원, 정해졌나요') : `직원 ${list.length}명 보험료 지원, 정해졌나요`, line: `${since}에 신청하셨습니다.`, fp: idsOf(list),
    lead: '신청하신 지원이 정해져 공단이 알려 오는 때입니다. 받게 되면 고지서에 「두루누리지원금」이 적혀 나옵니다.',
    blocks: [one ? null : { t: 'list', title: '신청하신 분', side: `${list.length}명`, rows: list.map((q, i) => ({ name: q.name, line: `${monthIn(q.since, s.today)}에 신청`, text: '', acts: [k.put('yes' + i, YES, 'do', { do: 'aided', id: q.id, on: true }), k.put('no' + i, NO, 'do', { do: 'aided', id: q.id, on: false })] })) },
      { t: 'say', text: '받게 됐다고 눌러 주시면 급여와 보험료를 다시 계산합니다. 정해지기 전에 직원에게서 더 떼신 금액이 있으면 얼마를 돌려 드릴지도 알려 드립니다.' }], note: '',
    acts: [...(one ? [x.act('yes', YES, 'do', { do: 'aided', id: p.id, on: true }, { go: true, ends: true }), x.act('no', NO, 'do', { do: 'aided', id: p.id, on: false }, { ends: true })] : []), x.later('아직 몰라요'), site(x, {}), ...k.acts] });
}
/* 지원이 정해졌는데 더 보낼 급여가 없는 분. 앞의 급여에서 더 떼신 보험료를 다음 급여에 더할 수 없어 따로 돌려 드린다 */
function owedRow(s, x, list) {
  const [p] = list, one = list.length < 2, k = kit(x), all = won(sumBy(list, q => q.back)), from = q => `${q.months.map(m => monthIn(m, s.today)).join(', ')} 급여에서 더 떼신 보험료`;
  return x.item('owed', { rank: 186, title: one ? titled(p.name, '님께 더 뗀 보험료 돌려 드리기') : `직원 ${list.length}명께 더 뗀 보험료 돌려 드리기`, line: `돌려 드릴 돈은 ${all}입니다.`, fp: list.flatMap(q => [q.id, q.back]),
    lead: '보험료를 더 떼고 보내신 급여가 있습니다. 나라에서 지원받는 만큼은 직원에게 돌아가야 하는데, 더해 드릴 다음 급여가 없으니 따로 보내 주세요.',
    blocks: [one ? { t: 'table', title: from(p), rows: [...[['국민연금', p.np], ['고용보험', p.ei]].filter(([, n]) => n).map(([name, n]) => [name, won(n)]), [`${p.name}님께 돌려 드릴 돈`, won(p.back), true]] }
      : { t: 'list', title: '돌려 드릴 돈', side: `모두 ${all}`, rows: list.map((q, i) => ({ name: q.name, line: from(q), text: won(q.back), acts: [k.put('one' + i, '돌려 드렸어요', 'do', { do: 'repaid', list: [q.id] })] })) }],
    note: '고지서에 「두루누리지원금」이 적혀 나온 것을 보신 뒤에 보내셔도 됩니다. 돌려 드린 돈은 비용으로 적습니다.', acts: [x.act('done', one ? '돌려 드렸어요' : '모두 돌려 드렸어요', 'do', { do: 'repaid', list: idsOf(list) }, { go: true, ends: true }), x.later(), ...k.acts] });
}

/* ── 그만두신 분 ── */
/* 보수총액을 더한 달 수. 그해 가운데 솔리오에 적기 시작하셨으면 어느 급여부터인지도 함께 적는다. 그 앞의 급여는 솔리오가 몰라 표의 금액에 없다 */
const NO_PAY = '적힌 급여 없음', monthsOf = y => (y.months ? `${y.since ? `${monthOf(y.since)}월 급여부터 ` : ''}${y.months}개월` : NO_PAY);
/* 보수총액을 어떻게 더했는지. 표 바로 아래에 한 번에 적는다. list: [{id, name, months, since, guess}] */
function howKo(list, today, more = '') {
  const who = is => [...new Map(list.filter(is).map(y => [y.id, y])).values()], late = y => y.since && y.months, since = [...new Set(list.filter(late).map(y => y.since))].sort(), one = who(() => true).length < 2, none = who(y => !y.months);
  const text = [more, list.some(y => y.guess) ? '아직 보냈다고 적지 않으신 급여는 약속한 금액대로 더했습니다.' : '',
    since.length ? `솔리오에는 ${one || since.length < 2 && list.every(late) ? monthIn(since[0], today) : since.map(m => `${namesKo(who(y => late(y) && y.since === m))}은 ${monthIn(m, today)}`).join(', ')} 급여부터 적혀 있으니, 그 앞에 드린 급여가 있으면 보수총액과 달 수에 더해 주세요.` : '',
    none.length ? `${one ? '' : namesKo(none) + '은 '}그해에 드린 급여가 솔리오에 없으니 금액과 달 수를 직접 적어 주세요.` : ''].filter(Boolean).join(' ');
  return text ? { t: 'say', text } : null;
}
function quitRow(s, x, t) {
  const list = t.quit, [p] = list, one = list.length < 2, k = kit(x), w = when(s, x, list), word = kindsOf(list), rows = [...lateRow(s, list), ...oldRow(list)], tax = list.some(q => q.list.some(v => v.k === 'hi')), how = howKo(list.flatMap(q => q.years.map(y => ({ ...y, id: q.id, name: q.name }))), s.today, list.some(q => q.years.length > 1) ? '3월에 보수총액을 신고하기 전이라 지난해 보수도 함께 적습니다.' : '');
  // 다니시는 동안 시간이 줄면 국민연금과 건강보험에서 먼저 빠진다. 그때 신고하셨는지는 모른다
  for (const q of list.filter(q => q.thin)) rows.push({ text: `${one ? '' : `${q.name}님은 `}${monthIn(q.thin.on.slice(0, 7), s.today)}부터 일하는 시간이 줄어 ${insKo(q.thin.ks)}에서 먼저 빠지셨습니다. 그때 신고하지 않으셨으면 이번에 함께 신고해 주세요.` });
  const health = list.filter(q => q.years.length && !q.list.some(v => v.k === 'ei')); if (health.length) rows.push({ text: `${one ? '' : namesKo(health) + '은 '}고용보험에 들지 않으신 분이라 보수총액을 건강보험 칸에 적습니다.` });
  rows.push({ text: '상실 사유는 사실대로 골라 주세요. 스스로 그만두셨는지, 가게 사정인지에 따라 그분이 실업급여를 받을 수 있는지가 갈립니다.' }, { text: '그분이나 고용센터가 이직확인서를 달라고 하면 열흘 안에 내셔야 합니다.' });
  if (t.last && tax) rows.push({ text: '이제 남은 직원이 없으시면 건강보험에는 사업장 탈퇴도 14일 안에 신고합니다.' });
  const yearRows = q => q.years.flatMap(y => [[`${yearKo(y.year)} 보수총액`, y.months ? won(y.pay) : NO_PAY], ...(y.months ? [[`${yearKo(y.year)} 근무개월 수`, monthsOf(y)]] : [])]);
  return x.item('quit', { rank: w.rank, title: one ? titled(p.name, `님 ${word} 퇴사 신고하기`) : `직원 ${list.length}명 ${word} 퇴사 신고하기`, line: w.line, fp: [...list.flatMap(q => [q.id, q.end]), ...w.mark],
    lead: `그만두신 분을 신고하셔야 보험료가 더 나오지 않습니다. ${ONE}`,
    blocks: [...(one ? [datesOf(s, '신고서에 적을 날', '자격상실일', p.list.map(v => ({ ...v, on: p.lost }))), p.years.length ? { t: 'table', rows: yearRows(p) } : null]
      : [{ t: 'list', title: '신고서에 적을 것', side: `${list.length}명`, rows: list.map((q, i) => ({ name: q.name, line: lineOf(s, q, [`자격상실일 ${whole(q.lost, s.today)}`, ...q.years.map(y => `${yearKo(y.year)} 보수총액 ${y.months ? `${won(y.pay)}, ${monthsOf(y)}` : NO_PAY}`), ...only(q)]), text: nearest(s, q), acts: each(k, 'quit', q, i) })) }]), how, { t: 'alerts', rows }],
    note: `자격상실일은 그만두신 다음 날입니다. ${list.some(q => q.years.length) ? '보수총액에는 세금 없는 식대를 뺐습니다. ' : ''}${tax ? '건강보험료는 그만두신 해의 보수로 다시 계산하기 때문에 다음 고지서가 더 나오거나 덜 나올 수 있습니다. ' : ''}${ID}`, acts: [site(x), done(x, 'quit', list, one ? '신고했어요' : '모두 신고했어요'), ...(one ? [x.open('edit', '직원 정보 고치기', { form: 'staff', id: p.id })] : []), x.later(), ...k.acts] });
}
/* 처음부터 한 달보다 짧게 쓰신 분은 가입 신고를 하지 않고 근로내용 확인신고서로 알린다 */
function briefRow(s, x, list) {
  const [p] = list, one = list.length < 2, w = when(s, x, list, () => '근로내용'), old = list.some(q => q.list.some(v => v.old));
  return x.item('brief', { rank: w.rank, title: one ? titled(p.name, '님 근로내용 확인신고서 내기') : `근로내용 확인신고서 ${list.length}명 치 내기`, line: w.line, fp: [...list.flatMap(q => [q.id, q.end]), ...w.mark],
    lead: `한 달이 안 되게 일하신 분은 4대보험 가입 신고를 하지 않고 이 신고서로 알립니다. 고용산재보험 토탈서비스에 아래 표를 옮겨 적으시면 됩니다.${w.late.length ? ' ' + LATE : ''}`,
    blocks: [{ t: 'sheet', label: '근로내용 확인신고서', head: ['이름', '일한 달', '일한 날', '마지막 날', '보수', '신고 기한'], rows: list.flatMap(q => q.list.map(v => [q.name, wholeMonth(v.m, s.today), v.days ? `${v.days}일` : '없음', whole(v.to, s.today), won(v.pay), dueKo(s, v.due)])) }, { t: 'alerts', rows: [...(old ? [{ text: '직원을 적으시기 전에 지난 기한도 있습니다. 이미 내신 것이면 신고했다고만 눌러 주세요.' }] : []), { text: '한 달 넘게 쓰기로 하셨다가 일찍 그만두신 분이면 이 신고서가 아닙니다. 4대보험 누리집에서 가입과 퇴사를 함께 신고하세요.' }] }],
    note: '며칠에 일하셨는지와 주민등록번호는 솔리오에 적지 않으니 토탈서비스에서 직접 적어 주세요.', acts: [x.act('comwel', '토탈서비스 열기', 'open', { do: 'comwel' }, { go: true }), done(x, 'brief', list, '신고했어요'), site(x, {}), x.later()] });
}

/* ── 3월의 보수총액 ── */
function totalRow(s, x, t, helped) {
  const late = s.today > t.due, soon = !late && x.gap(s.today, t.due) <= 3, year = yearKo(t.year), none = !t.list.length && !t.daily, other = t.list.filter(p => p.other), rows = [];
  if (t.daily) rows.push({ text: '하루 일당으로 오신 분과 한 달이 안 되게 일하신 분은 모두 더해 일용근로자의 보수총액 칸에 적습니다.' });
  if (other.length) rows.push({ text: `${namesKo(other)}은 고용보험에 들지 않으신 분이라 「그 밖의 근로자」 칸에 적습니다.` });
  if (!none) rows.push({ text: '건강보험의 보수총액은 국세청에 급여 지급명세서를 내셨으면 따로 알리지 않으셔도 됩니다.' });
  rows.push({ text: late ? '기한을 넘기면 과태료가 나올 수 있습니다.' : '누리집에서 기한 안에 내시면 보험료가 최대 1만 원 줄고, 기한을 넘기면 과태료가 나올 수 있습니다.' });
  if (helped) rows.push({ text: `나라에서 보험료를 지원받는 가게는 ${late ? '신고하신 달의 고용보험료부터 다시 지원받습니다.' : '기한 안에 신고하셔야 고용보험료 지원이 끊기지 않습니다.'}` });
  return x.item('total', { rank: late ? 36 : soon ? 37 : 186, title: `${year} 보수총액 신고하기`, line: late ? `${dayIn(t.due, s.today)} 기한이 지났습니다.` : `${dayKo(t.due)}까지입니다.`, fp: [t.year, late ? 'late' : soon ? 'soon' : ''],
    lead: `한 해 동안 직원에게 드린 보수를 고용보험과 산재보험에 알립니다.${none ? '' : ' 고용산재보험 토탈서비스에 아래 표를 옮겨 적으시면 됩니다.'}${late ? ' ' + LATE : ''}`,
    blocks: [...(none ? [{ t: 'say', text: `${year}에 일하신 분이 모두 그만두셔서 적을 분이 없습니다. 그래도 신고서는 내셔야 하니, 토탈서비스에서 「대상근로자 없음」에 표시해 주세요. 가게의 고용보험과 산재보험을 이미 끝내셨으면 내지 않으셔도 됩니다.` }]
      : [{ t: 'sheet', label: `${year} 보수총액`, head: ['이름', '들어온 날', '일한 달', '보수총액'], rows: [...t.list.map(p => [p.name, `${yearKo(p.start)} ${dayKo(p.start)}`, monthsOf(p), p.months ? won(p.pay) : '']), ...(t.daily ? [[`일용근로자 ${t.daily.n}명`, '', '', won(t.daily.pay)]] : [])] }, howKo(t.list, s.today, t.left ? `이미 그만두신 ${t.left}명은 퇴사를 신고하실 때 적으시니 뺐습니다.` : '')]), { t: 'alerts', rows }],
    note: none ? '' : `보수총액에는 세금 없는 식대를 뺐습니다. ${ID}`, acts: [x.act('comwel', '토탈서비스 열기', 'open', { do: 'comwel' }, { go: true }), x.act('done', '신고했어요', 'do', { do: 'reported', kind: 'total', list: [t.year] }, { ends: true }), x.later()] });
}

export function reportRows(s, x) {
  const t = s.parts?.wage?.report; if (!t) return [];
  // 지원 신청은 가게가 한 번에 한다. 가입 신고 줄에서 여쭐 때는 앞서 신고하신 분도 거기에 모은다
  return [t.join.length && joinRow(s, x, t), t.quit.length && quitRow(s, x, t), t.brief.length && briefRow(s, x, t.brief), t.aid.length && !t.join.some(p => p.gain) && aidRow(s, x, t.aid), t.answer.length && answerRow(s, x, t.answer), t.owed.length && owedRow(s, x, t.owed), t.total && totalRow(s, x, t.total, t.applied)].filter(Boolean);
}

/* 동작이 된 뒤의 말. 좁은 화면의 알림은 두 줄까지라 짧게 말하고, 긴 이름은 줄이거나(short) 뺀다(brief). 방금 누르신 줄의 제목에 이름이 있다 */
const brief = (name, tail) => (name && name.length <= 5 ? name + tail : ''), short = name => { if (name.length <= 8) return name; const at = name.slice(0, 8).lastIndexOf(' '); return name.slice(0, at > 1 ? at : 7) + '…'; }, who = r => (r.n > 1 ? `${r.n}명` : `${short(r.name)}님`), WAIT = '정해질 때쯤 여쭙겠습니다.';
/* 지원이 정해져 돌려 드릴 돈. 다음 급여가 있으면 거기에 더해 두었다. 앞에서 누구인지 말하지 않았으면 이름(name)을 준다 */
export const backSay = (r, name = '') => (r.back ? `더 떼신 ${won(r.back)}은 ${r.month ? `${brief(name, '님 ')}${monthOf(r.month)}월 급여에 더했습니다.` : `${name && `${short(name)}님께 `}따로 돌려 드리세요.`}` : '');
export const reportSay = {
  reported: (p, r) => (p.kind === 'total' ? `${yearKo(p.list[0])} 보수총액을 신고했다고 적었습니다.` : p.kind === 'quit' ? `${who(r)}의 퇴사를 신고했다고 적었습니다.` : p.kind === 'brief' ? `${who(r)}의 근로내용을 신고했다고 적었습니다.`
    : !r.asked ? `${who(r)}의 가입을 신고했다고 적었습니다.` : `${r.n > 1 ? `${r.n}명의 ` : r.apart ? '' : brief(r.name, '님의 ')}가입 신고${r.auto ? '를 적었습니다. 지원은' : `와 ${r.apart ? `${r.asked}명의 ` : ''}지원 신청을 적었습니다.`} ${WAIT}`),
  aid: (p, r) => (p.on ? `${who(r)}의 보험료 지원 신청을 적었습니다. ${WAIT}` : { say: `${who(r)}은 보험료 지원을 받지 않는 것으로 적었습니다.`, pass: true }),
  aided: (p, r) => (p.on ? backSay(r, r.name) || `${short(r.name)}님을 지원받는 분으로 적었습니다.` : { say: `${short(r.name)}님은 지원 없이 계산합니다.`, pass: true }),
  repaid: (p, r) => `${who(r)}께 보험료 ${won(r.back)}을 돌려 드렸다고 적었습니다.`,
  social: (p, r) => (r.opened ? '' : { ok: false, note: '누리집을 열지 못했습니다. 브라우저에서 4대사회보험 정보연계센터를 찾아 열어 주세요.' }),
};
