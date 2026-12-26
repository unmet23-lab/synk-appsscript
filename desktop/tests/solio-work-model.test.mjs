/* 「가게 업무」의 셈과 글(renderer/solio-work-model.mjs). 본체의 답을 줄과 단추로 옮길 때 빠지거나 어긋나는 것이 없는지 본다.
   마지막 시험은 실제 본체에 주문을 만들어 걸음마다 화면이 세운 단추를 눌러 보고, 거절되는 단추가 하나도 없는지 확인한다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as M from '../renderer/solio-work-model.mjs';
import * as S from '../renderer/solio-work-sums.mjs';
const need = createRequire(import.meta.url);
const today = '2026-12-22', day = 86400000, now = new Date(2026, 11, 22, 9).getTime();
const row = (step, over = {}) => ({ key: over.id || step, id: step, own: true, version: 1, step, item: '딸기 케이크 1호', count: 1, amount: 42000, date: '2026-12-24', time: '15:00', paid: null, due: '', can: [], confirmed: ['late', 'today', 'paid', 'due', 'booked', 'done'].includes(step), source: '직접 접수', code: '', ...over });
const work = (rows, extra = {}) => M.readWork({ daily: { ledger: { today, rows, external: extra.external || [], customers: extra.customers || [] }, ...extra.daily }, orders: extra.orders || [], ...extra.model });
const lineOf = (r, w = work([r])) => { const l = M.orderLine(M.rowOf(w, r.id) || r, today); return [l.title, l.sub, l.right, l.note, l.tone].join(' | '); };

test('자료가 덜 와도 멈추지 않고 빈 방으로 읽는다', () => {
  for (const m of [undefined, null, {}, { daily: null }, { daily: { ledger: {} }, orders: 'x' }]) {
    const w = M.readWork(m);
    assert.deepEqual([w.rows, w.orders, w.finance.rows, w.routine.jobs, w.setup.saved.prices, w.prep.jobs], [[], [], [], [], [], []]);
    assert.deepEqual(M.orderGroups(w), []);
    assert.deepEqual([M.peopleOf(w), M.callsOf(w), M.moneyGroups(w).map(g => g.rows.map(r => r.id).join(' '))], [[], [], ['cash goal profit', 'trend', 'price trial rush']], '처음 쓰는 가게에는 돌아볼 줄을 미리 세우지 않는다');
    assert.deepEqual(M.routineGroups(w), []);
  }
});
test('날과 금액은 가게 사장님이 쓰는 말로 적는다', () => {
  assert.deepEqual(['2026-12-21', today, '2026-12-23', '2026-12-24', '2027-01-03', ''].map(d => M.dayKo(d, today)), ['어제', '오늘', '내일', '12월 24일 목요일', '2027년 1월 3일 일요일', '날짜 없음']);
  assert.deepEqual([M.onDay(today, today), M.onDay('2026-12-19', today)], ['오늘', '12월 19일 토요일에']);
  assert.deepEqual(['42,000원', ' 42000 ', '４２，０００', '-3,000', '', '만원', '1.5', null].map(M.numOf), [42000, 42000, 42000, -3000, null, null, null, null]);
  assert.deepEqual([M.josa('케이크', '을/를'), M.josa('수량', '을/를'), M.josa('딸기 케이크 1호', '으로/로'), M.josa('12월 20일', '으로/로'), M.josa('15:00', '으로/로'), M.josa('14:30', '으로/로'), M.josa('3건', '으로/로'), M.josa('급행료 20%', '을/를'), M.josa('생크림 500g', '을/를'), M.josa('우유 2L', '을/를'), M.josa('딸기 1.5kg', '으로/로'), M.josa('시럽 300ml', '으로/로')], ['케이크를', '수량을', '딸기 케이크 1호로', '12월 20일로', '15:00로', '14:30으로', '3건으로', '급행료 20%를', '생크림 500g을', '우유 2L를', '딸기 1.5kg으로', '시럽 300ml로'], '정각은 「시」로, 나머지는 「분」으로, 무게와 부피는 「그램」과 「리터」로 읽는다');
  assert.deepEqual([M.monthShift('2026-12', 1), M.monthShift('2026-01', -1), M.monthKo('2026-12', today), M.monthKo('2025-12', today)], ['2027-01', '2025-12', '12월', '2025년 12월']);
});
test('주문은 네 묶음으로 서고, 줄에는 지금 할 일과 남은 돈이 보인다', () => {
  const sentAt = now - day;
  const rows = [row('done', { id: 'd', date: '2026-12-20', done: '2026-12-19', paid: 42000, delivered: true }), row('wait', { id: 'w', sentAt }), row('booked', { id: 'b2', date: '2026-12-26', paid: 42000 }), row('booked', { id: 'b1', paid: 20000, code: '단골 A' }),
    row('unsent', { id: 'u' }), row('today', { id: 't', date: today, paid: 20000 }), row('late', { id: 'l', date: '2026-12-20' }), row('off', { id: 'o', refunded: 10000 }), row('over', { id: 'v', date: '2026-12-21' })];
  const w = work(rows, { external: [{ id: 'M1', step: 'today', item: '치즈 케이크', date: today, time: '11:00', amount: 39000, balance: 9000, source: '견적 비서' }] });
  const groups = M.orderGroups(w);
  assert.deepEqual(groups.map(g => `${g.title}: ${g.rows.map(r => r.key).join(' ')}`), ['지금 할 일: l x:M1 t u', '건넬 예정: b1 b2', '기다리는 중: w', '지난 주문: o v d']);
  assert.deepEqual(groups.flatMap(g => g.rows).map(r => { const l = M.orderLine(r, today); return [l.sub, l.right, l.note, l.tone].join(' | '); }), [
    '12월 20일 일요일 15:00, 건넸는지 적기 | 42,000원 | 받은 돈 안 적음 | bad',
    '오늘 11:00 건네기, 견적 비서 | 39,000원 | 남은 9,000원 | ask',
    '오늘 15:00 건네기 | 42,000원 | 남은 22,000원 | ask',
    '견적 보내기, 12월 24일 목요일 15:00 | 42,000원 |  | ask',
    '12월 24일 목요일 15:00, 단골 A | 42,000원 | 남은 22,000원 | ',
    '12월 26일 토요일 15:00 | 42,000원 | 다 받음 | ',
    '12월 24일 목요일 15:00, 어제 보냄 | 42,000원 |  | ',
    '12월 24일 목요일 15:00, 취소 | 42,000원 | 10,000원 돌려드림 | ',
    '어제 15:00, 답할 기한 지남 | 42,000원 |  | ',
    '12월 19일 건넴 | 42,000원 | 다 받음 | '], '건넨 주문은 받기로 한 날이 아니라 실제로 건넨 날로 보인다');
  assert.deepEqual(M.totalsOf(M.allRows(w)), { owed: 42000 + 9000 + 22000 + 22000, owedCount: 4, quiet: 0 }, '취소하거나 건넨 주문과 아직 확정하지 않은 견적은 받을 돈이 아니다');
  assert.deepEqual(M.orderGroups(w, { filter: 'owed' }).flatMap(g => g.rows.map(r => r.key)), ['l', 'x:M1', 't', 'b1']);
  assert.deepEqual([M.orderGroups(w, { q: '단골a' }), M.orderGroups(w, { q: '12월 26일' }), M.orderGroups(w, { q: '치즈' }), M.orderGroups(w, { q: '없는 말' })].map(gs => gs.flatMap(g => g.rows.map(r => r.key)).join(' ')), ['b1', 'b2', 'x:M1', '']);
  assert.equal(M.orderName(row('wait', { count: 3 })), '딸기 케이크 1호 3개');
});
test('받는 날을 앞둔 주문은 지금 할 일에 서고 확인 글부터 권한다. 답이 오면 확인, 바꾸기, 취소가 그 자리에 있다', () => {
  const can = Object.values(M.NEEDS), see = (over, how) => {
    const w = work([row('booked', { id: 'e', date: '2026-12-23', time: '14:00', paid: 20000, eve: 'ask', draft: '확인 글', can, ...over })]), r = M.rowOf(w, 'e'), p = M.orderPlan(r, w, how), l = M.orderLine(r, today), say = xs => xs.map(b => b.label);
    return { p, line: [M.groupOf(r), l.sub, l.tone], said: [p.kicker, p.lead], go: p.go?.label, side: say(p.side), answer: say(p.answer), more: say(p.more), when: M.orderTable(r, w)[0] };
  };
  const ask = see({}), sent = see({}, { copied: true });
  assert.deepEqual(ask.line, ['now', '확인 글 보내기, 내일 14:00', 'ask']);
  assert.deepEqual(ask.said, ['내일 건넬 주문', '내일 14:00에 건넬 주문입니다. 약속을 잊지 않으시게 아래 글을 보내 주세요.']);
  assert.deepEqual([ask.go, ask.side, ask.answer, ask.p.draft], ['확인 글 복사', ['이미 확인했어요', '받은 돈 적기'], ['바꿔 달래요', '취소해 달래요'], { label: '보낼 확인 글', text: '확인 글' }]);
  assert.deepEqual([sent.go, sent.side[0]], ['확인했어요', '글 다시 복사'], '복사한 뒤에는 확인했는지를 묻는다');
  assert.ok(ask.more.includes('미리 건넸어요') && !ask.more.includes('조건 바꾸기'), ask.more.join(', '));
  // 확인한 주문은 건넬 예정으로 돌아가고, 확인했다는 것이 남는다
  const done = see({ eve: 'done', draft: '', paid: 42000 });
  assert.deepEqual([done.line, done.said[1], done.p.draft, done.answer, done.when], [['booked', '내일 14:00', ''], '약속을 한 번 더 확인한 주문입니다. 돈은 다 받으셨습니다. 받는 날에 건네면 됩니다.', null, ['바꿔 달래요', '취소해 달래요'], ['받는 날', '내일 14:00, 손님과 확인함']]);
  // 받은 돈을 적을 주문은 돈이 먼저고 확인 글은 「더 하기」에 있다
  const paid = see({ step: 'paid', paid: null });
  assert.deepEqual([paid.line, paid.go, paid.more.filter(x => /확인/.test(x))], [['now', '받은 돈 적기, 내일 14:00', 'ask'], '42,000원 다 받았어요', ['확인 글 복사', '약속을 확인했어요']]);
  assert.match(see({ paid: null }).said[1], /받은 돈을 적으면 남은 금액도 글에 들어갑니다\.$/);
  const none = see({ eve: '', draft: '' });
  assert.deepEqual([none.line, none.answer, none.when[1]], [['booked', '내일 14:00', ''], [], '내일 14:00']);
  // 지금 할 일 안에서는 받은 돈을 적는 일 다음이고, 답이 없는 견적보다 먼저다
  const w = work([row('unsent', { id: 'u' }), row('quiet', { id: 'q' }), row('booked', { id: 'e', paid: 0, eve: 'ask' }), row('paid', { id: 'p' }), row('booked', { id: 'b', paid: 0 })]);
  assert.deepEqual(M.orderGroups(w).map(g => `${g.key}: ${g.rows.map(r => r.id).join(' ')}`), ['now: p e q u', 'booked: b']);
});
test('건넨 뒤에 남은 돈: 받을 날이 남았으면 기다리는 줄로, 그날이 됐거나 안 정했으면 지금 할 일로 선다', () => {
  const gave = { delivered: true, confirmed: true, date: '2026-12-20', done: '2026-12-21', paid: 20000 }, can = Object.values(M.NEEDS), jobs = [{ id: 'g', draft: '남은 금액을 여쭙니다.', checked: [] }];
  const see = (step, over) => { const w = work([row(step, { id: 'g', ...gave, can, ...over })], { daily: { growth: { jobs } } }), r = M.rowOf(w, 'g'), p = M.orderPlan(r, w); return { w, r, p, group: M.groupOf(r), line: M.orderLine(r, today).sub, said: [p.kicker, p.lead], go: p.go?.label, side: p.side.map(b => b.label) }; };
  const wait = see('owing', { due: '2026-12-26' });
  assert.deepEqual([wait.group, wait.line, ...wait.said, wait.go, wait.side], ['wait', '12월 26일 받기로 함, 어제 건넴', '돈을 기다리는 주문', '어제 건넨 주문입니다. 남은 22,000원은 12월 26일 토요일에 받기로 했습니다.', '22,000원 받았어요', ['일부만 받았어요', '받을 날 바꾸기']]);
  assert.deepEqual(wait.p.draft, { label: '남은 돈을 알려 드릴 글', text: '남은 금액을 여쭙니다.', side: true });
  const none = see('due', { due: '' });
  assert.deepEqual([none.group, none.line, ...none.said, none.side.at(-1)], ['now', '남은 돈 확인하기, 어제 건넴', '돈을 덜 받은 주문', '어제 건넨 주문입니다. 남은 22,000원을 아직 받지 못했습니다.', '받을 날 정하기']);
  assert.deepEqual(see('paid', { paid: null }).said, ['건넨 주문', '어제 건넨 주문인데 받은 돈을 아직 적지 않았습니다.']);
  assert.deepEqual(M.orderTable(wait.r, wait.w).slice(0, 5), [['받는 날', '12월 20일 일요일 15:00'], ['건넨 날', '어제'], ['금액', '42,000원'], ['받은 돈', '20,000원'], ['남은 돈', '22,000원, 12월 26일 토요일에 받기로 함']]);
  assert.equal(M.totalsOf([wait.r, none.r]).owed, 44000, '건넨 뒤에 남은 돈도 받을 돈이다');
});
test('늦은 주문은 약속한 날로, 오늘 건넬 주문은 오늘로 적고, 돈과 건넨 것을 따로도 적을 수 있다', () => {
  const can = Object.values(M.NEEDS), see = (step, over) => { const w = work([row(step, { can, ...over })]), r = M.allRows(w)[0], p = M.orderPlan(r, w); return { r, p, all: [p.go, ...p.side].filter(Boolean).map(b => `${b.label} ${JSON.stringify(M.ASK[b.act] && b.act !== 'payPart' ? M.ASK[b.act](r, b) : '')}`), more: p.more.map(b => b.label) }; };
  assert.deepEqual(see('late', { date: '2026-12-20', paid: 20000 }).all, ['남은 22,000원 받고 12월 20일에 건넸어요 {"op":"deliver","date":"2026-12-20","rest":true}', '건네기만 했어요 {"op":"deliver","date":"2026-12-20"}', '돈만 받았어요 ""']);
  assert.ok(see('late', { date: '2026-12-20' }).more.includes('다른 날 건넸어요'));
  assert.deepEqual(see('late', { date: '2026-12-21', paid: 42000 }).all, ['어제 건넸어요 {"op":"deliver","date":"2026-12-21"}']);
  assert.deepEqual(see('today', { date: today }).all.slice(0, 2), ['42,000원 받고 건넸어요 {"op":"deliver","date":"2026-12-22","rest":true}', '건네기만 했어요 {"op":"deliver","date":"2026-12-22"}']);
  const ready = see('booked', { paid: 42000 });
  assert.deepEqual([ready.p.go, ready.p.side.map(b => b.label)], [null, ['미리 건넸어요']], '받는 날까지 누를 것이 없으면 노란 단추를 세우지 않는다');
  const r = row('due', { delivered: true, paid: 0, due: today });
  assert.deepEqual([M.ASK.unpaid({ ...r, delivered: false, paid: null }, { due: '' }), M.ASK.unpaid(r, { due: '' })], [{ op: 'payment', paid: 0, due: '' }, { op: 'correct', paid: 0, due: '', reason: '받을 날 정함' }], '건넨 뒤의 고침은 까닭을 남긴다');
});
test('메일로 답이 온 견적은 손님의 글을 보이고, 물은 것이 있으면 답장할 글도 함께 두며, 들은 대로 바로 적을 수 있다', () => {
  const see = over => { const w = work([row('heard', { sentAt: now - day, mail: true, answered: true, reply: '주차 되나요?', draft: '가게 앞에 대시면 됩니다.', can: Object.values(M.NEEDS), ...over })]), r = M.allRows(w)[0]; return { w, r, p: M.orderPlan(r, w) }; }, { w, r, p } = see();
  assert.deepEqual([M.groupOf(r), M.orderLine(r, today).sub, p.go, p.reply, p.draft, p.answer.map(b => b.label)], ['now', '답 확인하기, 12월 24일 목요일 15:00', null, '주차 되나요?', { label: '답장으로 쓸 글', text: '가게 앞에 대시면 됩니다.', side: true }, ['이대로 하겠대요', '바꿔 달래요', '안 하겠대요', '확인 주소에서 온 답 붙여 넣기']]);
  assert.equal(see({ draft: '' }).p.draft, null);
  assert.match(see({ shared: 1 }).p.lead, /^보낸 견적에 메일로 답이 왔습니다/);
  assert.match(see({ shared: 2 }).p.lead, /견적을 2건 보낸 손님의 답입니다\. 어느 견적의 답인지/);
  assert.deepEqual(M.orderTable(r, w).find(x => x[0] === '보낸 날'), ['보낸 날', '어제, 메일로 보냄']);
});
test('건네기 전에 챙길 것: 시작할 때와 재료를 말하고, 시작할 때가 지났으면 그렇게 말한다', () => {
  const see = (over = {}, at = now, order = {}) => { const w = work([row('booked', { id: 'b', paid: 42000, can: ['step'], ...order })], { daily: { growth: { jobs: [{ id: 'b', start: '2026-12-24 11:00', materials: ['밀가루 0.4 kg'], checked: [], done: '', ...over }] } } }), r = M.rowOf(w, 'b'); return { p: M.readyPlan(r, w, at), line: M.orderLine(r, today).sub }; };
  assert.deepEqual(see(), { p: { start: '12월 24일 목요일 11:00부터 준비하면 됩니다.', materials: ['밀가루 0.4kg'], checked: [] }, line: '12월 24일 목요일 15:00' });
  assert.deepEqual(see({ materials: ['생크림 1500 g', '박력분 1호 12 봉', '달걀 30 개'] }).p.materials, ['생크림 1,500g', '박력분 1호 12봉', '달걀 30개']);
  assert.equal(see({ start: `${today} 08:30` }).p.start, '오늘 08:30에 시작할 일입니다. 아직이면 지금 시작해 주세요.');
  assert.deepEqual([see({ start: null }).p.start, see({ checked: ['제작'] }).p.start, see({ checked: ['제작'] }).line], ['', '', '12월 24일 목요일 15:00, 다 만듦']);
  assert.deepEqual([see({}, now, { can: [] }).p, see({ id: '다른 주문' }).p, see({}, now, { step: 'late' }).p], [null, null, null], '적을 수 없는 주문에는 누를 칸을 세우지 않는다');
  assert.equal(M.sayDays('지난 주문은 2026-12-08입니다. 재계약 2027-01-03', today), '지난 주문은 12월 8일입니다. 재계약 2027년 1월 3일');
  assert.equal(M.clockOf(new Date(2026, 11, 22, 9, 5)), '09:05');
});
test('받은 돈과 건넨 기록은 최근 것부터, 들어온 날과 적은 날이 다르면 둘 다 보인다', () => {
  const at = now, old = now - 2 * day, r = { history: [{ op: 'payment', before: null, after: 0, at: old, date: '2026-12-20', reason: '' }, { op: 'deposit', before: 0, after: 20000, at, date: '2026-12-21', reason: '' }, { op: 'deposit', before: 20000, after: 42000, at, date: today, reason: '' }, { op: 'deliver', before: null, after: '2026-12-21', at, date: '2026-12-21', reason: '' },
    { op: 'correct', before: 42000, after: 40000, at, date: today, reason: '잘못 적음' }, { op: 'correct', before: 40000, after: 40000, at, date: today, reason: '받을 날 정함' }, { op: 'correctDate', before: '2026-12-21', after: '2026-12-20', at, date: '2026-12-20', reason: '날짜를 잘못 적음' }] };
  assert.deepEqual(M.historyOf(r, today), [['오늘', '건넨 날을 어제에서 12월 20일로 고침, 날짜를 잘못 적음'], ['오늘', '받을 날을 고침, 받을 날 정함'], ['오늘', '받은 돈을 42,000원에서 40,000원으로 고침, 잘못 적음'], ['어제', '건넴, 오늘 적음'], ['오늘', '22,000원 받음'], ['어제', '20,000원 받음, 오늘 적음'], ['12월 20일', '아직 못 받음']]);
});
test('든 비용은 빈칸을 0으로 세고, 적기 전에 남는 돈을 보인다. 셈은 본체와 한 원도 다르지 않다', () => {
  const growth = need('../src/solio-daily-growth.cjs'), f = { material: '8,000', minutes: '50', revision: '', hour: '13,333', extra: '1500' }, p = M.costPreview(f, 42000);
  assert.deepEqual([p.text, p.value], ['모두 20,611원 들었고, 21,389원 남습니다. 쓴 시간으로 나누면 한 시간에 39,000원입니다.', { material: 8000, minutes: 50, revision: 0, consult: 0, travel: 0, hour: 13333, extra: 1500 }]);
  const data = { orders: [{ id: 'a', version: 1, confirmed: true }], daily: {} };
  growth.modify({ today }, data, { op: 'cost', id: 'a', version: 1, ...p.value });
  assert.equal(data.daily.records.a.expense.total, 42000 - p.left);
  assert.match(M.costPreview({ ...f, consult: '30', travel: '40' }, 42000).text, new RegExp(`한 시간에 ${need('../src/solio-daily-advisor.cjs').hourly(42000, { ...p.value, consult: 30, travel: 40 }).toLocaleString('ko-KR')}원입니다`), '상담과 이동 시간까지 나눈 값도 본체와 같다');
  assert.deepEqual([M.costPreview({ hour: '12000' }, 1), M.costPreview({ material: '-1' }, 1).ok, M.costPreview({ material: '만원' }, 1).ok, M.costPreview({ material: '50000' }, 42000).text, M.costPreview({ minutes: '30' }, 42000).text],
    [{ ok: false, text: '' }, false, false, '모두 50,000원 들었고, 8,000원 모자랍니다.', '모두 0원 들었고, 42,000원 남습니다. 쓴 시간으로 나누면 한 시간에 84,000원입니다. 한 시간 품값을 적으면 걸린 시간도 비용으로 셈합니다.']);
});
test('돈 탭의 줄은 볼 것이 생겼을 때만 서고, 셈하지 못할 때는 무엇을 적으면 되는지 말한다', () => {
  const week = (a, b, actions = []) => ({ last: { start: '2026-12-14', end: '2026-12-20', count: a, sales: a * 42000, received: 0 }, prior: { start: '2026-12-07', end: '2026-12-13', count: b, sales: 0, received: 0 }, actions });
  const rate = (name, over) => ({ name, total: 4, won: 3, waiting: 0, closed: 4, rate: 75, ...over }), goal = over => ({ month: '2026-12', net: 1000000, fixed: 300000, unit: 20000, explicit: null, avg: 20000, missing: 0, profit: 400000, gap: 600000, needed: 30, ...over });
  const see = growth => Object.fromEntries(M.moneyGroups(work([], { daily: { growth } })).flatMap(g => g.rows).map(r => [r.id, [r.sub, r.right, r.note].filter(Boolean).join(' | ')]));
  const full = see({ week: week(3, 2), bands: [rate('10만 원 미만'), rate('50만 원 이상', { won: 0, closed: 1, rate: 0 })], bestOffer: rate('10만 원 미만'), goal: goal(), plans: [{ title: '포장', usage: '' }, { title: '월세', usage: '사용 중' }] });
  assert.deepEqual([full.week, full.rate, full.goal, full.fixed], ['지난주에 3건 건넸고, 그 앞 주보다 1건 많습니다 | 126,000원', '10만 원 미만 견적이 가장 잘 이루어집니다 | 60%', '주문 30건이 더 필요합니다 | 400,000원 | 목표 1,000,000원', '아직 필요한지 볼 것 1건']);
  assert.deepEqual(Object.keys(see({ week: week(0, 0) })), ['cash', 'goal', 'profit', 'trend', 'price', 'trial', 'rush']);
  // 건넨 주문이 없어도 돌려드린 돈이 있던 주는 보인다
  const gave = week(0, 0);
  gave.last.back = 50000;
  assert.equal(see({ week: gave }).week, '지난주에는 건넨 주문 없이 50,000원을 돌려드렸습니다');
  // 그 앞 주에 건넨 주문이 있어도 지난주에 있던 일은 환불이다
  gave.prior.count = 2;
  assert.equal(see({ week: gave }).week, '지난주에는 건넨 주문 없이 50,000원을 돌려드렸습니다');
  assert.deepEqual([week(2, 2), week(1, 3), week(0, 0)].map(M.weekSay), ['지난주에 2건 건넸고, 그 앞 주와 같습니다', '지난주에 1건 건넸고, 그 앞 주보다 2건 적습니다', '지난 두 주에는 건넨 주문이 없습니다']);
  assert.deepEqual([goal({ needed: 0 }), goal({ missing: 2, profit: null, needed: null }), goal({ needed: null, unit: null }), goal({ needed: null, unit: -100 }), null].map(M.goalSay),
    ['이번 달 목표를 채웠습니다', '비용을 적지 않은 주문이 2건 있어 셈하지 못했습니다', '이번 달에 건넨 주문이 아직 없어, 한 건에 얼마가 남는지 적어 주셔야 합니다', '한 건에 남는 돈이 없어 셈하지 못했습니다', '한 달에 남기고 싶은 돈을 적으면 주문이 몇 건 더 필요한지 셈합니다']);
  assert.deepEqual([M.offersOf({ conditions: [rate('10만 원 미만, 기본')], bands: [rate('10만 원 미만')] })[0].name, M.offersOf({ conditions: [rate('10만 원 미만, 급행')], bands: [] })[0].name], ['10만 원 미만', '10만 원 미만 급행'], '급행 견적이 있을 때만 나눠 본다');
  assert.deepEqual(M.bestSay({ conditions: [rate('10만 원 미만, 급행')], bestOffer: rate('10만 원 미만, 기본'), bestChannel: rate('인스타그램') }), ['10만 원 미만 보통 견적이 가장 잘 이루어집니다', '인스타그램에서 오신 손님이 가장 많이 맡기십니다']);
  assert.deepEqual([rate('가'), rate('가', { closed: 0, waiting: 2 }), rate('가', { waiting: 1 })].map(M.rateSay), ['4건 가운데 3건 확정, 75%', '2건 답 기다리는 중', '4건 가운데 3건 확정, 75%, 1건 답 기다리는 중']);
  assert.deepEqual([M.fixedSay({ series: 3, last: '2026-12-05', duplicate: [] }, today), M.fixedSay({ series: 1, last: '2026-12-05', duplicate: ['2026-12'] }, today), M.fixedSay({ duplicate: ['2025-12', '2026-12'] }, today)], ['3개월 연속, 지난번 12월 5일', '지난번 12월 5일, 12월에 두 번 이상 나감', '2025년 12월, 12월에 두 번 이상 나감'], '한 달 나간 돈을 「1개월 연속」이라 하지 않는다');
  assert.deepEqual([{ id: 'a' }, { id: 'a', section: '비용' }, { id: null, section: '고객' }, { section: '고정비' }].map(M.actionTo), [{ do: 'to', tab: 'orders', id: 'a' }, { do: 'to', tab: 'orders', id: 'a', open: 'cost' }, { do: 'to', tab: 'data', id: 'people' }, { do: 'to', tab: 'money', id: 'fixed' }]);
});
test('손님은 본체가 정한 차례대로 서고, 연락해 볼 손님의 수가 자료 탭에 보인다', () => {
  const w = work([], { customers: [{ code: '가', memo: '견과류를 못 드심', count: 3 }, { code: '나', memo: '', count: 0 }], daily: { growth: { people: [{ code: '가', count: 3, last: '2026-12-02', next: '2026-12-28', profit: 38000, alerts: [], call: { why: '까닭', short: '짧게', draft: '글' } }] } } });
  assert.deepEqual(M.peopleOf(w).map(p => [p.code, p.memo, M.personSay(p, today)]), [['가', '견과류를 못 드심', '주문 3건, 지난 주문 12월 2일, 다음 주문은 12월 28일쯤, 38,000원 남음'], ['나', '', '아직 주문 없음']]);
  assert.equal(M.tabCounts({ ...w, ready: true }, { cards: [] }).data, 1);
});
test('QR은 둘레를 비우고, 이어진 칸을 한 번에 그린다', () => {
  assert.equal(M.qrPath(['110', '001']), 'M4 4h2v1h-2zM6 5h1v1h-1z');
  assert.equal(M.qrPath(null), '');
});
test('같은 번호의 견적 비서 주문과 가게 주문을 섞지 않는다', () => {
  const w = work([row('wait', { id: 'M1' })], { external: [{ id: 'M1', step: 'today', item: '치즈', date: today, time: '11:00', amount: 1, balance: null, source: '견적 비서' }] });
  assert.deepEqual([M.rowOf(w, 'M1').own, M.rowOf(w, 'x:M1').own], [true, false]);
});
test('받은 돈은 합계가 어떻게 바뀌는지 적기 전에 보인다', () => {
  const r = row('booked', { paid: 20000 });
  assert.deepEqual(['', '  ', '단골 01', 'Kim_2-1', '새 손님'].map(n => M.nameSay(n, [])), ['', '', '', '', ''], '본체가 받는 이름은 막지 않는다');
  assert.deepEqual([22000, 5000, 22001, 0, null].map(n => { const p = M.payPreview(r, n); return `${p.ok} ${p.text}`; }), ['true 받은 돈 20,000원에서 42,000원으로, 남은 돈 없음', 'true 받은 돈 20,000원에서 25,000원으로, 남은 돈 17,000원', 'false 받을 돈은 22,000원까지입니다.', 'false 받은 금액을 적어 주세요.', 'false 받은 금액을 적어 주세요.']);
});
test('문의를 읽어도 손으로 적은 칸은 지키고, 못 읽은 칸은 옛 값으로 몰래 채우지 않는다', () => {
  const old = { item: '딸기 케이크 1호', price: 42000, count: 1, date: '2026-12-24', time: '15:00', source: '직접 접수' };
  const v = M.quoteFrom(old), note = { stop: false, change: true, counts: [2, 3], fields: { item: '', price: null, count: null, date: '2026-12-26', time: '' } };
  const next = M.applyParse(v, note);
  assert.deepEqual(M.QUOTE_FIELDS.map(k => next[k]), ['', '', '', '2026-12-26', ''], '모호한 수량과 말하지 않은 조건은 비워 두고 사장님이 정한다');
  assert.deepEqual(M.QUOTE_FIELDS.map(k => M.applyParse({ ...v, touched: { price: true } }, note)[k]), ['', '42000', '', '2026-12-26', '']);
  assert.equal(M.applyParse(v, { stop: true, fields: {} }), v, '취소로 보이는 글은 칸을 건드리지 않는다');
  assert.equal(M.applyParse({ ...v, date: ' ', touched: { date: true } }, note).date, '2026-12-26', '손으로 지워 빈 칸은 글에서 읽은 값으로 채운다');
  assert.equal(M.quoteMiss(next), '품목, 가격, 수량, 시각을 적어 주세요.');
  // 조건을 바꾸는 글은 말한 것만 바꾼다. 글을 고쳐 다시 읽으면 앞에 읽은 값은 지금 조건으로 돌아온다
  const kept = M.applyParse({ ...v, count: '9' }, { stop: false, change: true, counts: [], fields: { date: '2026-12-26' } }, v);
  assert.deepEqual(M.QUOTE_FIELDS.map(k => kept[k]), ['딸기 케이크 1호', '42000', '1', '2026-12-26', '15:00']);
  assert.deepEqual([{ fields: { count: 3 } }, { fields: {}, counts: [2, 3] }, { fields: { time: '16:00' }, unsure: true }].map(n => M.readWords(n, today, { change: true })),
    ['3개로 바꿔 적었습니다.', '바뀐 조건을 찾지 못했습니다. 아래 칸에서 직접 고쳐 주세요. 수량이 2개, 3개로 여럿 적혀 있어 그대로 두었습니다.', '16:00로 바꿔 적었습니다. 애매한 말이 있으니 받은 글과 견주어 봐 주세요.']);
  assert.equal(M.readWords({ fields: {}, counts: [3], unread: ['count'], unsure: true }, today, { change: true, lines: true }), '바뀐 조건을 찾지 못했습니다. 아래 칸에서 직접 고쳐 주세요. 품목이 여럿인 주문이라 품목과 수량, 가격은 아래에서 직접 고쳐 주세요.');
  assert.equal(M.readWords({ fields: { time: '17:00' }, counts: [1], unread: [] }, today, { change: true, lines: true }), '17:00로 바꿔 적었습니다.', '바꾸자고 하지 않은 수량과 가격은 고치라고 하지 않는다');
  // 손으로 적은 값을 지켰으면 바꿔 적었다고 하지 않는다. 글과 같은 값일 때만 따로 말하지 않는다
  const typed = { ...v, count: '3', price: '42,000', date: '2026-12-26', touched: { count: true, price: true, date: true } }, said = fields => { const n = { fields, counts: [], unread: [] }; return M.readWords(n, today, { change: true, stay: M.stayOf(typed, n) }); };
  assert.deepEqual([{ count: 2, price: 42000, date: '2026-12-26' }, { count: 2 }, { count: 3 }, { count: 2, price: 39000, time: '16:00' }].map(said),
    ['한 개 42,000원, 12월 26일 토요일로 바꿔 적었습니다. 수량은 직접 적으신 값을 그대로 두었습니다.', '가격, 수량, 날짜는 직접 적으신 값을 그대로 두었습니다.', '3개로 바꿔 적었습니다. 가격, 날짜는 직접 적으신 값을 그대로 두었습니다.', '16:00로 바꿔 적었습니다. 가격, 수량, 날짜는 직접 적으신 값을 그대로 두었습니다.']);
  // 지킨 칸만 있는 글에서도 읽지 못한 다른 칸을 짚는다. 글에서 아무것도 못 찾았으면 지킨 칸이 있어도 그렇게 말한다
  assert.equal(M.readWords({ fields: { time: '14:00' }, unread: ['date'] }, today, { change: true, stay: ['time'] }), '시각은 직접 적으신 값을 그대로 두었습니다. 날짜는 읽지 못했으니 아래에서 직접 고쳐 주세요.');
  assert.equal(M.readWords({ fields: {}, unread: ['time'] }, today, { change: true, stay: ['time'] }), '시각은 직접 적으신 값을 그대로 두었습니다.');
  assert.equal(M.readWords({ fields: {} }, today, { change: true, stay: ['price'] }), '바뀐 조건을 찾지 못했습니다. 아래 칸에서 직접 고쳐 주세요. 가격은 직접 적으신 값을 그대로 두었습니다.');
  assert.equal(M.readWords({ fields: {} }, today, { stay: ['price'] }), '품목이나 날짜를 찾지 못했습니다. 가격은 직접 적으신 값을 그대로 두었습니다.');
  // 글에는 있는데 읽지 못한 값은 어느 칸인지 짚어 말한다. 앞에서 이미 말한 수량은 두 번 말하지 않는다
  const half = (note, o) => M.readWords({ unsure: true, ...note }, today, { change: true, ...o });
  assert.equal(half({ fields: { count: 2 }, unread: ['date', 'time'] }), '2개로 바꿔 적었습니다. 날짜, 시각은 읽지 못했으니 아래에서 직접 고쳐 주세요.');
  assert.equal(half({ fields: { date: '2026-12-26' }, counts: [2, 3], unread: ['count', 'price'] }), '12월 26일 토요일로 바꿔 적었습니다. 수량이 2개, 3개로 여럿 적혀 있어 그대로 두었습니다. 가격은 읽지 못했으니 아래에서 직접 고쳐 주세요.');
  assert.equal(half({ fields: { date: '2026-12-26' }, unread: ['item'] }), '12월 26일 토요일로 바꿔 적었습니다. 품목은 읽지 못했으니 아래에서 직접 고쳐 주세요.');
  assert.equal(half({ fields: { date: '2026-12-26' }, counts: [3], unread: ['item', 'price'] }, { lines: true }), '12월 26일 토요일로 바꿔 적었습니다. 품목이 여럿인 주문이라 품목과 수량, 가격은 아래에서 직접 고쳐 주세요.');
  assert.equal(M.readWords({ fields: { item: '딸기 케이크 1호', count: 2, date: '2026-12-24', time: '15:00' } }, today), '딸기 케이크 1호, 2개, 12월 24일 목요일, 15:00로 읽었습니다.');
});
test('급행료는 새 견적에서 급행을 골랐을 때만 넣고, 손으로 적은 비율과 옛 주문은 덮지 않는다', () => {
  const w = work([], { model: { catalog: [{ item: '딸기 케이크 1호', price: 42000 }], rules: [{ item: '딸기 케이크 1호', rate: 20 }] } }), v = { ...M.blankQuote(), item: '딸기케이크 1호', price: '42000' };
  assert.equal(M.rushOf(w, v, false).rate, '');
  assert.deepEqual(M.rushOf(w, { ...v, rush: true }, false), { rate: '20', note: '딸기 케이크 1호에 정해 둔 급행료 20%를 넣었습니다.' });
  assert.equal(M.rushOf(w, { ...v, rush: true, rate: '35', manualRate: true }, false).rate, '35');
  assert.equal(M.rushOf(w, { ...v, rush: true, rate: '10' }, true).rate, '10');
  assert.equal(M.quoteInput({ ...v, rate: '30' }, null).rate, 0, '급행을 고르지 않으면 적어 둔 비율을 보내지 않는다');
  assert.equal(M.quoteTotal({ ...v, count: '2', rush: true, rate: '20' }), 100800);
});
test('품목과 비용을 더한 견적은 본체와 한 원도 다르지 않게 셈하고, 빈칸과 겹친 이름은 그 줄을 짚어 말한다', () => {
  const orders = need('../src/solio-studio-orders.cjs'), store = { orders: [], rules: [], daily: {} }, ctx = { today, nowHHmm: '09:00', state: {}, tables: {}, canon: {} };
  const line = (item, price, count, fee = false) => ({ ...M.blankLine(fee), item, price: String(price), count: String(count) }), v = over => ({ ...M.blankQuote(), item: '쿠키', price: '3,333', count: '7', date: '2026-12-26', time: '14:00', ...over });
  for (const over of [{}, { extras: [line('마카롱', 2500, 3)] }, { extras: [line('마카롱', 2777, 3), line('배송비', 4000, 1, true)], rush: true, rate: '13' }, { extras: [line('포장', 1500, 2, true)], rush: true, rate: '100' }]) {
    const o = orders.preview(ctx, store, { ...M.quoteInput(v(over), null) }).order;
    assert.equal(M.quoteTotal(v(over)), o.amount);
    assert.equal(M.unitsOf(v(over)), o.count, '비용은 만들 수량에 넣지 않는다');
    assert.deepEqual([M.draftOf(v(over)).amount, !!M.draftOf(v(over)).lines], [o.amount, !!o.lines]);
    if (o.lines) assert.equal(M.billOf(o).reduce((n, x) => n + M.numOf(x[1]), 0), o.amount, '줄마다 적은 금액을 더하면 합계다');
    assert.deepEqual(M.quoteInput(M.quoteFrom(o), null), M.quoteInput(v(over), null), '만든 견적을 다시 열면 적은 그대로다');
  }
  assert.equal(M.quoteTotal(v({ extras: [line('배송비', '', 1, true)] })), null);
  assert.deepEqual([[line('', 1000, 1)], [line('', 1000, 1, true)], [line('배송비', '', 1, true)], [line('마카롱', 1000, 0)], [line('마카롱', 'x', 1)], [line(' 쿠 키', 1000, 1)], [line('마카롱', 1000, 1)]].map(extras => { const x = M.missOf(v({ extras })); return [x.at, x.text].join(': '); }),
    ['x0.item: 더한 품목의 이름을 적거나 그 줄을 빼 주세요.', 'x0.item: 더한 비용의 이름을 적거나 그 줄을 빼 주세요.', 'x0.price: 「배송비」 줄의 금액을 1 이상인 숫자로 적어 주세요.', 'x0.count: 「마카롱」 줄의 수량을 1 이상인 숫자로 적어 주세요.', 'x0.price: 「마카롱」 줄의 가격을 1 이상인 숫자로 적어 주세요.', 'x0.item: 「쿠 키」 줄이 둘입니다. 한 줄에 합쳐 주세요.', ': ']);
  const w = work([], { model: { catalog: [{ item: '쿠키', price: 3000 }, { item: '마카롱', price: 2500 }, { item: '배송비', price: 1 }] } });
  assert.deepEqual(M.offList(w, v({ extras: [line('마카롱', 2500, 1), line('배송비', 4000, 1, true)] })), [{ at: 'price', item: '쿠키', price: 3333, listed: 3000 }], '비용은 가격표와 견주지 않는다');
  assert.equal(M.quoteText(orders.preview(ctx, store, M.quoteInput(v({ extras: [line('마카롱', 2500, 2), line('배송비', 4000, 1, true)], rush: true, rate: '10', terms: '예약금 5,000원' }), null)).order, 'https://synk.im/x'),
    '안녕하세요, 문의 주셔서 감사합니다.\n2026년 12월 26일 토요일 오후 2시에 아래 내용으로 가능합니다. 금액은 모두 35,164원입니다.\n쿠키 7개 23,331원\n마카롱 2개 5,000원\n배송비 4,000원\n급행료 10% 2,833원\n예약금 5,000원\n아래 주소에서 내용을 확인하고 답해 주세요.\nhttps://synk.im/x');
});
test('바꾸는 조건은 달라진 것만 앞뒤로 보이고, 품목이 여럿이면 줄마다 견준다', () => {
  const o = over => ({ item: '쿠키', count: 5, price: 3000, amount: 15000, date: '2026-12-24', time: '14:00', terms: '', rate: 0, ...over }), box = o({ amount: 24000, lines: [{ item: '쿠키', count: 5, price: 3000 }, { item: '마카롱', count: 2, price: 2500 }, { item: '배송비', count: 1, price: 4000, fee: true }] });
  assert.deepEqual(M.changeTable(o(), o({ count: 8, amount: 24000, date: '2026-12-26', terms: '덜 달게\n상자 포장' }), today), [['받는 날', '12월 24일 목요일에서 12월 26일 토요일로'], ['수량', '5개에서 8개로'], ['조건', '덜 달게 상자 포장'], ['금액', '15,000원에서 24,000원으로, 9,000원 늘어남']]);
  assert.deepEqual(M.changeTable(o(), box, today), [['마카롱', '2개 5,000원 더함'], ['배송비', '4,000원 더함'], ['금액', '15,000원에서 24,000원으로, 9,000원 늘어남']]);
  assert.deepEqual(M.changeTable(box, o({ lines: [{ item: '쿠키', count: 4, price: 3000 }, { item: '마카롱', count: 2, price: 2500 }, { item: '추가 수정', count: 2, price: 1000, fee: true, automatic: true }], amount: 19000, rate: 0 }), today), [['쿠키', '5개 15,000원에서 4개 12,000원으로'], ['배송비', '4,000원 뺌'], ['추가 수정', '2번 2,000원 더함'], ['금액', '24,000원에서 19,000원으로, 5,000원 줄어듦']]);
  assert.deepEqual(M.changeTable(o({ terms: '예약금' }), o({ rate: 20, amount: 18000 }), today), [['급행료', '20% 더함'], ['조건', '없앰'], ['금액', '15,000원에서 18,000원으로, 3,000원 늘어남']]);
  assert.deepEqual([M.orderName({ item: '쿠키', count: 7, kinds: 2 }), M.orderName(box), M.orderName({ item: '쿠키 외 2가지', count: 9, lines: [{ item: '쿠키' }, { item: '빵' }, { item: '떡' }] }), M.orderName({ item: '쿠키', count: 3, kinds: 1 })], ['쿠키 외 1가지', '쿠키 외 1가지', '쿠키 외 2가지', '쿠키 3개']);
  const history = [{ op: 'deposit', before: 0, after: 5000, at: now - day, date: '2026-12-21', reason: '' }], changes = [{ at: now, before: { ...o(), version: 1 }, after: { ...o({ count: 8, amount: 24000, terms: '덜 달게' }), version: 2 } }];
  assert.deepEqual(M.historyOf({ history, changes }, today), [['오늘', '조건을 바꿈, 수량 5개에서 8개로, 적어 둔 조건 고침, 금액 15,000원에서 24,000원으로'], ['어제', '5,000원 받음']]);
});
test('나눠 받기는 본체와 같은 금액으로 나누고, 날이 된 회차만 그 이름으로 부른다', () => {
  const flow = need('../src/solio-studio-flow.cjs'), r = row('booked', { amount: 1000001, paid: 0, can: Object.values(M.NEEDS), payments: [] }), f = { ...M.planStart(r, today), three: true, midOn: '2026-12-23' }, p = M.planOf(r, f);
  assert.deepEqual(p.plan, [{ rate: 30, date: today }, { rate: 40, date: '2026-12-23' }, { rate: 30, date: '2026-12-24' }]);
  const told = (over, record) => flow.installments({ amount: over.amount, confirmed: true }, { plan: p.plan, paid: 0, ...record }).map(x => `${x.label} ${M.won(x.amount)}`).join(', ');
  assert.equal(p.text, told(r, {}), '끝수까지 본체와 같다');
  const returns = [{ amount: 100001 }], less = row('booked', { amount: 900000, paid: 200000, can: Object.values(M.NEEDS), payments: [], returns });
  assert.equal(M.planOf(less, f).text, told({ amount: 1000001 }, { net: 900000, paid: 200000, returns }), '돌려드린 돈이 있어도 본체와 같다');
  assert.deepEqual([M.planOf(less, f).back, p.back], [100001, 0], '받은 돈도 돌려드리기 전으로 말한다');
  // 다 받아 닫은 계약금은 받을 날만 옮기거나 잔금을 둘로 나눠도 그대로고, 비율을 바꾸면 새로 나눈다. 저장한 본체도 같은 금액이다
  const order = { amount: 1200000, confirmed: true }, was = { paid: 300000, plan: [{ rate: 30, date: today, amount: 300000 }, { rate: 70, date: '2026-12-24' }] }, up = row('booked', { ...order, paid: 300000, can: Object.values(M.NEEDS), payments: flow.installments(order, was) });
  for (const [change, text] of [[{ lastOn: '2026-12-28' }, '계약금 300,000원, 잔금 900,000원'], [{ three: true, mid: '30', midOn: '2026-12-23' }, '계약금 300,000원, 중도금 360,000원, 잔금 540,000원'], [{ first: '50' }, '계약금 600,000원, 잔금 600,000원']]) {
    const next = M.planOf(up, { ...M.planStart(up, today), ...change });
    assert.deepEqual([next.text, flow.installments(order, { ...was, plan: flow.replan(was, next.plan) }).map(x => `${x.label} ${M.won(x.amount)}`).join(', ')], [text, text]);
  }
  assert.deepEqual([{ ...f, first: '70' }, { ...f, first: '0' }, { ...f, midOn: '' }, { ...f, midOn: '2026-12-30' }, { ...f, three: false, first: '100' }].map(x => M.planOf(r, x)).map(x => [x.ok, x.text].join(' ')), ['false 비율은 1% 이상이고, 잔금이 남게 적어 주세요.', 'false 비율은 1% 이상이고, 잔금이 남게 적어 주세요.', 'false 받을 날을 모두 정해 주세요.', 'false 받을 날은 이른 것부터 적어 주세요.', 'false 비율은 1% 이상이고, 잔금이 남게 적어 주세요.']);
  const payments = [{ label: '계약금', rate: 30, date: today, amount: 300000, left: 300000 }, { label: '잔금', rate: 70, date: '2026-12-24', amount: 700000, left: 700000 }], due = row('due', { amount: 1000000, paid: 0, due: today, claim: { label: '계약금', amount: 300000, date: today }, payments, can: Object.values(M.NEEDS) }), w = work([due]), own = M.rowOf(w, 'due'), plan = M.orderPlan(own, w);
  assert.deepEqual([M.orderLine(own, today).sub, plan.lead, plan.go.label, plan.go.add, plan.side.map(b => b.label)], ['계약금 확인하기, 12월 24일 목요일 15:00', '오늘 받기로 한 계약금이 300,000원 있습니다.', '계약금 300,000원 받았어요', 300000, ['다르게 받았어요', '받을 날 바꾸기']]);
  assert.equal(plan.side[1].act, 'plan', '회차가 있으면 받을 날도 회차에서 바꾼다');
  const full = M.orderPlan(M.rowOf(work([{ ...due, rework: { free: 1, price: 10000, used: 2, corrections: [] } }]), 'due'), w);
  assert.deepEqual([full.side.map(b => b.label), full.more[0].label], [['다르게 받았어요', '추가 수정비 10,000원 견적에 넣기'], '받을 날 바꾸기'], '곁에는 둘까지만 서고 넘친 것은 「더 하기」의 맨 위로 간다');
  assert.deepEqual(M.orderTable(own, w).filter(x => /%$|남은/.test(x[0])), [['남은 돈', '1,000,000원'], ['계약금 30%', '300,000원, 오늘 받기로 함'], ['잔금 70%', '700,000원, 12월 24일 목요일에 받기로 함']]);
  // 금액이 바뀌기 전에 다 받은 회차를 그대로 두면 나머지도 처음 정한 비율이 아니므로, 비율은 빼고 돈만 보인다
  assert.deepEqual(M.orderTable({ ...own, payments: [{ ...own.payments[0], left: 0, closed: true }, { ...own.payments[1], amount: 900000, left: 900000 }] }, w).filter(x => /^계약금|^잔금/.test(x[0])), [['계약금', '300,000원, 받음'], ['잔금', '900,000원, 12월 24일 목요일에 받기로 함']]);
  assert.deepEqual([M.planStart(due, today).three, M.planStart(due, today).first, M.planStart(due, today).lastOn], [false, '30', '2026-12-24'], '고칠 때는 적어 둔 회차에서 연다');
});
test('조건을 바꾸는 주문은 앞 약속을 그대로 두고, 바꾼 조건과 답할 단추를 함께 보인다', () => {
  const o = { id: 'a', version: 1, item: '쿠키', count: 5, price: 3000, amount: 15000, date: '2026-12-24', time: '14:00', terms: '', rate: 0, expires: now, pending: { version: 2, item: '쿠키', count: 8, price: 3000, amount: 24000, date: '2026-12-24', time: '14:00', terms: '예약금 5,000원', rate: 0, expires: now + day } };
  const see = (step, over = {}, amend = {}) => { const r = row(step, { id: 'a', item: '쿠키', count: 5, amount: 15000, paid: 5000, confirmed: true, can: ['copy', 'answer', 'edit', 'drop', 'deposit', 'correct', 'cost', 'link'], amend: { version: 2, amount: 24000, payAsk: true, payFirst: true, ...amend }, ...over }), w = work([r], { orders: [o] }), own = M.rowOf(w, 'a'); return { own, w, line: M.orderLine(own, today).sub, group: M.groupOf(own), p: M.orderPlan(own, w), copied: M.orderPlan(own, w, { copied: true }) }; };
  const hold = see('hold');
  assert.deepEqual([hold.group, hold.line, hold.p.go.label, hold.p.answer.map(b => b.act).join(' '), hold.p.payAsk, hold.p.terms], ['booked', '12월 24일 목요일 15:00, 바꾼 조건의 답 기다림', '바꾼 견적 글 복사', 'agree edit drop reply', true, '예약금 5,000원']);
  assert.deepEqual(hold.p.change, { rows: [['수량', '5개에서 8개로'], ['조건', '예약금 5,000원'], ['금액', '15,000원에서 24,000원으로, 9,000원 늘어남'], ['바꾸면 남을 돈', '19,000원'], ['답할 기한', '내일']], copy: null });
  assert.deepEqual([hold.copied.go, hold.copied.change.copy.act], [null, 'copyQuote'], '글을 복사했으면 노란 단추는 답으로 옮겨 간다');
  assert.match(hold.p.draft.text, /^바뀐 내용으로 다시 보내 드립니다\.\n12월 24일 목요일 오후 2시에 쿠키 8개 가능합니다\. 금액은 모두 24,000원입니다\.\n예약금 5,000원\n이미 주신 5,000원을 빼면 19,000원이 남습니다\.$/);
  const mailed = see('hold', {}, { mail: true });
  assert.deepEqual([mailed.p.go, mailed.p.lead], [null, '바꾼 견적을 메일로 보냈습니다. 손님이 답하기 전까지 지금 약속은 그대로입니다. 답이 오면 아래에서 눌러 주세요.']);
  assert.deepEqual([see('due', { due: today }).p.go.act, see('due', { due: today }).p.answer.length, see('due', { due: today }).p.change.copy.label], ['pay', 4, '글 복사'], '받을 돈이 먼저여도 바꾼 조건의 답을 적을 수 있다');
  const past = see('amend', { can: ['copy', 'answer', 'edit', 'drop'] }), gone = see('amend', { can: ['edit', 'drop'] }), again = see('amend', { can: ['edit', 'drop'] }, { change: '9개로 해 주세요' }), mail = see('amend', { hears: 'T1', can: ['answer', 'edit', 'drop'] }, { reply: '좋아요', answered: true, shared: 1 });
  assert.deepEqual([past, gone, again, mail].map(x => [x.group, x.line.split(',')[0], x.p.go?.label || '', x.p.side.map(b => b.label).join(), x.p.answer.length, x.p.reply].join('|')), ['now|바꾼 조건 정하기|||4|', 'now|바꾼 조건 정하기|조건 다시 바꾸기|앞 약속 그대로 두기|0|', 'now|바꾼 조건 정하기|조건 다시 바꾸기|앞 약속 그대로 두기|0|', 'now|바꾼 조건 정하기|||4|좋아요']);
  assert.match(again.p.lead, /^손님이 바꾼 조건도 다르게/);
  // 정하기 전이라도 받을 날이 된 돈은 말하고, 들어온 돈을 적는 단추를 곁에 세운다. 받을 날이 아니면 「더 하기」에 둔다
  const label = b => b.label, cash = money => see('amend', { can: ['answer', 'edit', 'drop', 'deposit'], money, due: today }).p;
  assert.deepEqual([cash('due').side.map(label), / 남은 10,000원도 받을 날이 됐습니다\.$/.test(cash('due').lead)], [['받은 돈 적기'], true]);
  assert.match(cash('paid').lead, / 받은 돈도 아직 적지 않았습니다\.$/);
  assert.deepEqual([cash('').side.map(label), cash('').more.map(label).includes('받은 돈 적기'), /받을 날|받은 돈도/.test(cash('').lead)], [[], true, false]);
});
test('지난 주문은 최근 서른 건만 세우고, 찾거나 더 보기를 누르면 모두 보인다', () => {
  const w = work(Array.from({ length: 42 }, (_, i) => row('done', { id: `d${i}`, done: M.addDay('2026-10-01', i), item: i === 3 ? '옛 품목' : '쿠키', delivered: true, paid: 42000 }))), past = o => M.orderGroups(w, o).at(-1);
  assert.deepEqual([past().rows.length, past().hide, past().rows[0].key], [30, 12, 'd41']);
  assert.deepEqual([past({ past: true }).rows.length, past({ past: true }).hide, past({ q: '옛 품목' }).rows.map(r => r.key).join()], [42, 0, 'd3']);
});
test('살 재료와 거래 명세의 달, 가격 제안은 본체의 답에서 필요한 것만 세운다', () => {
  const item = over => ({ name: '밀가루', need: '3kg', have: '1kg', short: '2kg', buy: '4kg', packs: 2, cost: '8,000원', order: { qty: '4', unit: 'kg' }, ...over }), see = stock => M.buyPlan(work([], { daily: { growth: { stock } } }));
  assert.deepEqual(see({ items: [item({ name: '설탕', short: '', have: '5kg', order: null }), item()], missing: [], total: '8,000원', draft: '글' }), { short: 1, total: '8,000원', draft: '글', missing: [], need: [{ name: '밀가루', say: '1kg 있음, 3kg 필요', buy: '4kg 사기 (2묶음, 8,000원)', order: { qty: '4', unit: 'kg' } }], rows: [['설탕', '5kg 있음, 3kg 필요']], coming: [] });
  assert.deepEqual(see({ items: [item({ buy: '', packs: 0, cost: null, order: null })], missing: ['밀가루의 값을 확인해 주세요.'], total: null, draft: '' }), { short: 1, total: '', draft: '', missing: ['밀가루의 값을 확인해 주세요.'], need: [{ name: '밀가루', say: '1kg 있음, 3kg 필요', buy: '2kg 모자람', order: null }], rows: [], coming: [] });
  assert.deepEqual(see({ items: [item({ name: '생크림', need: '1500g', have: '500g', coming: '300g', short: '700g', buy: '1000g', cost: '12,000원' })], missing: [], total: '12,000원', draft: '' }).need.map(x => [x.say, x.buy]), [['500g 있음, 300g 오는 중, 1,500g 필요', '1,000g 사기 (2묶음, 12,000원)']]);
  assert.deepEqual(see({ items: [], missing: ['쿠키에 드는 재료가 재료표에 없습니다.'], total: null, draft: '' }).missing, [], '재료표를 쓰지 않는 가게에 빠진 것을 늘어놓지 않는다');
  // 주문한 재료는 상태마다 다르게 말하고, 오기로 한 날이 지났거나 재고표에 안 옮긴 것만 확인할 것으로 선다
  const bought = (state, over) => ({ ref: state, item: '생크림', unit: 'g', qty: '1000', eta: '2026-12-23', date: '2026-12-20', state, ...over }), coming = see({ items: [], purchases: [bought('ordered'), bought('shipping', { eta: '2026-12-21' }), bought('received', { received: today }), bought('posted', { received: '2026-12-21' }), bought('cancelled')] }).coming;
  assert.deepEqual(coming.map(x => `${x.title}: ${x.say}, ${x.ask ? '확인' : ''}${x.open ? '' : '끝'}`).sort(), ['생크림 1,000g: 12월 20일 주문하고 취소함, 끝', '생크림 1,000g: 어제 오기로 했는데 아직 받지 않음, 확인', '생크림 1,000g: 내일 오기로 함, ', '생크림 1,000g: 어제 받음, 끝', '생크림 1,000g: 오늘 받음, 재고표에 아직 안 적음, 확인'].sort());
  const gave = (id, done, code) => row('done', { id, done, code, delivered: true, paid: 42000 });
  assert.deepEqual(M.billMonths(work([gave('a', '2026-11-03', '가'), gave('b', '2026-12-01', '가'), gave('c', '2026-12-09', '가'), gave('d', '2026-10-09', '나'), row('off', { id: 'e', done: '2026-09-01', code: '가', delivered: true })]), '가'), ['2026-12', '2026-11']);
  const line = pricing => M.moneyGroups(work([], { daily: { growth: { pricing: { items: pricing } } } })).flatMap(g => g.rows).find(r => r.id === 'price');
  assert.deepEqual([line([{ next: 3150, tone: '' }, { next: null, tone: 'bad' }, { next: null, tone: '' }]), line([{ next: null, tone: '' }])].map(r => [r.sub, r.tone]), [['가격을 다시 볼 품목 2개', 'ask'], ['가격을 바꾸면 얼마가 남는지 봅니다', '']]);
});
test('그냥 해 드리는 횟수를 넘긴 수정은 비용을 말하고, 견적에 넣을 단추를 세운다', () => {
  const rework = over => ({ free: 2, price: 10000, used: 3, corrections: [], ...over }), see = (k, over = {}) => { const w = work([row('booked', { paid: 42000, can: ['revision', 'edit', 'deliver'], rework: k, ...over })]), r = M.allRows(w)[0]; return [M.orderPlan(r, w).side.map(b => b.label).join(), M.orderTable(r, w).find(x => x[0] === '고친 횟수')?.[1], M.billedOf(r).amount]; };
  assert.deepEqual([see(rework()), see(rework({ used: 2 })), see(rework({ used: 4 }), { billed: 1 }), see(rework(), { billed: 1 }), see(null)], [['미리 건넸어요,추가 수정비 10,000원 견적에 넣기', '3번, 추가로 고친 1번은 10,000원', 10000], ['미리 건넸어요', '2번, 2번까지 그냥 해 드림', 0], ['미리 건넸어요,추가 수정비 10,000원 견적에 넣기', '4번, 추가로 고친 2번은 20,000원', 20000], ['미리 건넸어요', '3번, 추가로 고친 1번은 10,000원', 10000], ['미리 건넸어요', undefined, 0]]);
});
test('일부만 건넨 것은 품목마다 남은 수량 안에서만 적고, 막히는 까닭을 먼저 말한다', () => {
  const r = { ...row('booked'), date: '2026-12-24', time: '15:00', parts: [], returns: [], goods: [{ item: '쿠키', count: 5, price: 3000, left: 5 }, { item: '마카롱', count: 2, price: 2500, left: 2 }] }, f = over => ({ ...S.partStart(r, today), ...over }), say = over => { const p = S.partOf(r, f(over), today); return p.ok ? p.value : p.text; };
  assert.deepEqual(S.partStart(r, today), { on: today, next: '2026-12-24', time: '15:00' });
  assert.deepEqual(S.partStart({ ...r, date: '2026-12-20', goods: [{ count: 2, left: 2 }] }, today), { on: today, next: '2026-12-23', time: '15:00', q0: '1' }, '둘 가운데 하나면 하나를 채워 두고, 지난 약속이면 내일로 둔다');
  assert.deepEqual([say(), say({ q0: '6' }), say({ q0: '가' }), say({ q0: '5', q1: '2' }), say({ q0: '2', on: '2026-12-23' }), say({ q0: '2', next: '2026-12-21' }), say({ q0: '2', time: '' })],
    ['이번에 건넨 수량을 적으면 남은 수량을 셈해 드립니다.', '「쿠키」는 5개까지 적을 수 있습니다.', '건넨 수량은 숫자로만 적어 주세요.', '남은 것을 모두 건네셨으면 일부가 아니라 모두 건넨 것으로 적어 주세요.', '건넨 날은 오늘까지로 적어 주세요.', '남은 것을 건넬 날과 시각을 오늘이나 그 뒤로 적어 주세요.', '남은 것을 건넬 날과 시각을 오늘이나 그 뒤로 적어 주세요.']);
  assert.equal(S.partOf(r, f({ q0: '5', q1: '2' }), today, '「다 건넸어요」를').text, '남은 것을 모두 건네셨으면 이 칸을 닫고 「다 건넸어요」를 눌러 주세요.');
  assert.deepEqual(say({ q0: '2', q1: '2' }), { date: today, qty: [2, 2], nextDate: '2026-12-24', nextTime: '15:00' });
  const again = { ...r, parts: [{ date: '2026-12-21', qty: [2, 2] }], goods: [{ item: '쿠키', count: 5, price: 3000, left: 3 }, { item: '마카롱', count: 2, price: 2500, left: 0 }] };
  assert.equal(S.partOf(again, { ...S.partStart(again, today), q0: '1', on: '2026-12-20' }, today).text, '앞서 어제 일부를 건넸습니다. 그날부터 오늘 사이로 적어 주세요.');
  assert.deepEqual([S.handFrom(again), S.handFrom({ parts: [{ date: '2026-12-19' }, { date: '2026-12-21' }] }, true), S.handFrom(r)], ['2026-12-21', '2026-12-19', '']);
});
test('남은 것을 끝내거나 환불하거나 취소할 때, 적기 전에 돈이 어떻게 되는지 말한다', () => {
  const o = { rate: 10, lines: [{ item: '쿠키', count: 5, price: 3000 }, { item: '배송비', count: 1, price: 4000, fee: true }] }, r = { ...row('booked'), amount: 20500, paid: 20500, parts: [{ date: '2026-12-21', qty: [2] }], returns: [], history: [{ op: 'deposit', before: null, after: 20500, date: '2026-12-21', at: now }], goods: [{ item: '쿠키', count: 5, price: 3000, left: 3 }], returnable: [{ item: '쿠키', price: 3300, qty: 2 }] };
  const start = S.restStart(r, o), rest = over => { const p = S.restPlan(r, { ...start, ...over }); return [p.ok, p.text, p.value?.refund]; };
  assert.equal(start.amount, '10600', '건넨 두 개의 값에 급행료와 배송비를 더한 것이다');
  assert.deepEqual([rest(), rest({ back: true }), rest({ amount: '20500' }), rest({ amount: '20501' }), rest({ back: true, why: ' ' })], [[false, '받은 20,500원 가운데 9,900원을 돌려드려야 합니다.', 9900], [true, '받은 20,500원 가운데 9,900원을 돌려드려야 합니다.', 9900], [true, '더 받거나 돌려드릴 돈이 없습니다.', 0], [false, '0원에서 20,500원 사이로 적어 주세요.', undefined], [false, '받은 20,500원 가운데 9,900원을 돌려드려야 합니다.', 9900]]);
  assert.equal(S.restPlan({ ...r, paid: 5000 }, start).text, '받은 돈을 빼면 받을 돈이 5,600원 남습니다.');
  const back = (over, base) => { const p = S.backPlan(r, o, { ...S.backStart(r, today), ...over }, today, base); return p.ok ? p.value : [p.text, p.amount]; };
  assert.deepEqual(back(), { item: '쿠키', qty: 1, amount: 3300, date: today, reason: '손님과 이야기함' }, '급행료까지 한 개 값을 채워 둔다');
  assert.deepEqual([back({ qty: '3' }), back({ qty: '2', own: true, amount: '6,601' }), back({ on: '2026-12-20' }), back({ on: '2026-12-21' }, today), back({ why: '' })],
    [['1개에서 2개 사이로 적어 주세요.', '9900'], ['돌려드린 돈은 1원에서 6,600원 사이로 적어 주세요.', '6,601'], ['돌려드린 날은 어제부터 오늘 사이로 적어 주세요.', '3300'], ['돌려드린 날은 오늘로 적어 주세요.', '3300'], ['까닭을 적어 주세요.', '3300']]);
  // 나눠 환불해도 본체와 같은 값까지 적는다. 앞서 덜 돌려드린 만큼은 그대로 끝난 일이라 이번 한도에 더하지 않는다
  const five = { ...r, amount: 3310, paid: 3310, goods: [{ item: '쿠키', count: 5, price: 1004, left: 0 }], returnable: [{ item: '쿠키', price: 1104, qty: 3 }], returns: [{ item: '쿠키', qty: 1, amount: 1104, date: today }, { item: '쿠키', qty: 1, amount: 1000, date: today }] }, some = over => { const p = S.backPlan(five, o, { ...S.backStart(five, today), ...over }, today); return [p.amount, p.cap]; };
  assert.deepEqual([some(), some({ qty: '3' })], [['1104', 1104], ['3310', 3310]]);
  const two = { ...r, done: today, parts: [{ date: '2026-12-20', qty: [1, 0] }, { date: today, qty: [0, 1] }], history: [], returns: [], goods: [{ item: '쿠키', count: 1, price: 3000, left: 0 }, { item: '액자', count: 1, price: 9000, left: 0 }], returnable: [{ item: '쿠키', price: 3300, qty: 1 }, { item: '액자', price: 9900, qty: 1 }] };
  assert.deepEqual(['쿠키', '액자'].map(item => S.backPlan(two, o, { ...S.backStart(two, today), item }, today).since), ['2026-12-20', today], '그 물건을 건넨 날부터 적는다');
  // 고를 수 없는 날과 값은 까닭을 읽을 수 있는 말로 알린다
  assert.equal(S.backPlan({ ...two, history: [] }, o, { ...S.backStart(two, today), on: '2026-12-01' }, today).text, '돌려드린 날은 12월 20일 일요일부터 오늘 사이로 적어 주세요.');
  assert.equal(S.paidSay('2026-12-01', '2026-12-19', today), '받은 날은 12월 19일 토요일부터 오늘 사이로 적어 주세요.');
  // 받은 돈이 없다고 적은 것은 돈이 오간 것이 아니다. 받은 돈을 0원으로 고친 것은 그날 돈이 바뀐 것이다
  const paidOn = (...rows) => S.paidFrom([{ history: rows.map(([before, after, date]) => ({ op: 'payment', before, after, date })) }], today);
  assert.deepEqual([paidOn([null, 0, today]), paidOn([null, 0, today], [0, 5000, '2026-12-19']), paidOn([5000, 0, today])], ['', '2026-12-19', today]);
  const gift = { ...two, goods: [{ item: '쿠키', count: 1, price: 0, left: 0 }, two.goods[1]], returnable: [{ item: '쿠키', price: 0, qty: 1 }] };
  assert.equal(S.backPlan(gift, o, S.backStart(gift, today), today).text, '「쿠키」는 돌려드릴 돈이 없습니다.', '그냥 드린 것은 0원까지 적으라고 하지 않는다');
  const loss = (f, kept) => { const p = S.lossOf({ spent: '', saved: '', ...f }, kept); return p.ok ? p.left : p.text; }, risk = need('../src/solio-daily-fulfillment.cjs').risk;
  for (const [spent, recovered, kept] of [[30000, 5000, 10000], [8000, 0, 10000], [10000, 0, 10000], [5000, 5000, 0]]) assert.equal(Math.max(0, -loss({ spent: String(spent), saved: String(recovered) }, kept)), risk({ spent, recovered }, kept).loss, '손해는 본체의 셈과 같다');
  assert.deepEqual([loss({}, 0), loss({ spent: '100', saved: '200' }, 0), loss({ spent: 'x' }, 0)], ['재료비나 외주비처럼 이미 쓴 돈을 적으면 취소한 뒤 얼마가 남는지 셈합니다.', '돌려받을 수 있는 돈이 이미 쓴 돈보다 많습니다.', '금액은 숫자로만 적어 주세요.']);
  // 손해면 어떻게 해야 손해가 없는지 말한다. 받은 돈으로 모자라면 모자란다고 한다
  assert.deepEqual([[42000, 20000], [30000, 1000], [20000, 10000], [20000, 0]].map(([paid, back]) => S.lossOf({ spent: '30,000', saved: '' }, paid, back).text.split(' 참고로만')[0]),
    ['8,000원 손해입니다. 12,000원까지만 돌려드리면 손해가 없습니다.', '1,000원 손해입니다. 돌려드리지 않으면 손해가 없습니다.', '20,000원 손해입니다. 받은 돈이 이미 쓴 돈보다 10,000원 적어서, 돌려드리지 않아도 손해가 납니다.', '10,000원 손해입니다. 받은 돈이 이미 쓴 돈보다 10,000원 적어서, 돌려드리지 않아도 손해가 납니다.']);
});
test('한 번에 받은 돈은 받을 날이 이른 주문부터 채우고, 합계가 맞을 때만 적는다', () => {
  const own = (id, amount, paid, due, over) => row(paid === null ? 'paid' : 'due', { id, amount, paid, due, date: due || '2026-12-24', confirmed: true, code: '회사 간식', can: ['deposit'], ...over }), w = work([own('b', 50000, 20000, '2026-12-28'), own('a', 30000, 0, '2026-12-23'), own('c', 40000, null, '2026-12-30'), own('z', 10000, 0, '2026-12-23', { code: '딴 손님' }), own('y', 9000, 9000, '', { step: 'booked', can: [] })]), [g, ...others] = M.owedBy(w);
  assert.deepEqual([g.code, g.rows.map(x => `${x.id} ${x.limit} ${x.unknown}`), g.sum, others.length], ['회사 간식', ['a 30000 false', 'b 30000 false', 'c 40000 true'], 100000, 0], '받을 주문이 둘 이상인 손님만 서고, 받을 날이 이른 차례다');
  const f = over => ({ code: g.code, on: today, sure: false, ...S.shareOut(g, M.numOf(over.amount)), ...over }), say = (over, base) => { const p = S.sharePlan(g, f(over), today, base); return p.ok ? p.value : p.text; };
  assert.deepEqual(S.shareOut(g, 45000), { 's:a': '30000', 's:b': '15000', 's:c': '' });
  assert.deepEqual(say({ amount: '45,000' }), { code: '회사 간식', amount: 45000, date: today, verifiedEmpty: false, allocations: [{ id: 'a', version: 1, amount: 30000 }, { id: 'b', version: 1, amount: 15000 }] });
  assert.deepEqual([say({ amount: '' }), say({ amount: '20000' }), say({ amount: '100001' }), say({ amount: '45000', 's:b': '10000' }), say({ amount: '45000', 's:b': '30000' }), say({ amount: '45000', 's:a': '40000', 's:b': '5000' }), say({ amount: '45000', on: '2026-12-20' }, '2026-12-21')],
    ['받은 돈을 적으면 받을 날이 이른 주문부터 저절로 채웁니다.', '한 주문의 돈이면 그 주문에서 「받은 돈 적기」를 눌러 주세요.', '이 손님께 받을 돈은 모두 100,000원입니다.', '나눈 돈이 40,000원입니다. 5,000원이 더 남아 있습니다.', '나눈 돈이 60,000원으로, 받은 돈보다 15,000원 많습니다.', '받을 돈보다 많이 나눈 주문이 있습니다. 그 주문은 30,000원까지입니다.', '받은 날은 어제부터 오늘 사이로 적어 주세요.']);
  const all = S.sharePlan(g, f({ amount: '100000' }), today);
  assert.deepEqual([all.ok, all.unknown, all.text, S.sharePlan(g, f({ amount: '100000', sure: true }), today).ok], [false, true, '주문 3건에 나눠 적습니다. 이 손님께 받을 돈이 모두 끝납니다.', true], '받은 돈을 적지 않은 주문이 섞이면 앞서 받은 돈이 없는지 확인한 뒤에만 적는다');
});
test('새 글에서 읽은 품목이 앞 품목과 다르면 깎아 주기를 풀고, 같은 품목이면 그대로 둔다', () => {
  const on = { ...M.blankQuote(), item: '딸기 케이크 1호', price: '42000', cut: true, cutMin: '10', cutPrice: '30000' }, read = (v, item) => { const x = M.applyParse(v, { fields: { item, count: 12 } }); return [x.item, x.cut, x.cutMin, x.cutPrice]; };
  assert.deepEqual([read(on, '치즈 케이크 1호'), read(on, '딸기케이크 1호'), read({ ...on, item: '' }, '치즈 케이크 1호'), read(on, '')], [['치즈 케이크 1호', false, '', ''], ['딸기케이크 1호', true, '10', '30000'], ['치즈 케이크 1호', true, '10', '30000'], ['', true, '10', '30000']]);
});
test('바꾼 날을 고르면 어제까지와 그 앞의 같은 길이를 견주고, 견줄 수 있다고 한 것은 본체도 받는다', () => {
  const sold = days => days.map(done => ({ item: '쿠키', done, amount: 3000, count: 1, cost: null })), p = (on, days = ['2026-12-19', '2026-12-21']) => S.trialPlan(sold(days), '쿠키', on, '2026-12-22');
  assert.deepEqual(p('2026-12-20'), { ok: true, value: { a: '2026-12-18', b: '2026-12-19', c: '2026-12-20', d: '2026-12-21' }, table: [['바꾸기 전 2일', '12월 18일 금요일부터 12월 19일 토요일까지, 건넨 주문 1건'], ['바꾼 뒤 2일', '12월 20일 일요일부터 어제까지, 건넨 주문 1건']] });
  assert.deepEqual([p('2026-12-21').text, p('2026-12-20', ['2026-12-19']).text, p('2026-12-20', []).text, p('2026-12-22').text, p('2025-12-20').text, p('').text],
    ['바꾸기 전에 건넨 주문이 없어 아직 견줄 수 없습니다. 바꾼 날을 다시 골라 주세요.', '바꾼 뒤에 건넨 주문이 없어 아직 견줄 수 없습니다.', '두 기간에 건넨 주문이 없어 아직 견줄 수 없습니다. 바꾼 날을 다시 골라 주세요.',
      '바꾼 날은 지난 1년 가운데 어제까지로 골라 주세요.', '바꾼 날은 지난 1년 가운데 어제까지로 골라 주세요.', '바꾼 날을 골라 주세요.']);
  const { experiment } = need('../src/solio-daily-finance.cjs'), rows = sold(['2025-12-30', '2026-01-02', '2026-02-20', '2026-02-27', '2026-03-05']), at = '2026-03-10';
  let some = 0;
  for (let on = '2026-01-02'; on < '2026-03-15'; on = M.addDay(on, 1)) {
    const x = S.trialPlan(rows, '쿠키', on, at), run = () => experiment(rows, { title: '가격 올림', item: '쿠키', ...x.value }, at);
    if (x.ok) { some++; assert.doesNotThrow(run, on); } else assert.throws(run, on);
  }
  assert.ok(some > 20);
});
test('얼마 남는지 보기와 많이 사면 깎아 주기는 본체의 셈과 한 원도 다르지 않다', () => {
  const { forecast } = need('../src/solio-daily-fulfillment.cjs'), orders = need('../src/solio-studio-orders.cjs'), store = { orders: [], rules: [], daily: {} }, ctx = { today, nowHHmm: '09:00', state: {}, tables: {}, canon: {} };
  for (const [cost, minutes, hour, amount] of [[12000, 50, 12345, 42000], [0, 7, 9860, 1000], [50000, 120, 15000, 42000], [41999, 1, 1, 42000]]) {
    const a = S.keepPlan({ cost: String(cost), minutes: String(minutes), hour: String(hour) }, amount), b = forecast({ cost, minutes, hour }, amount);
    assert.deepEqual([a.left, a.need, a.hourly], [b.margin, b.target, b.hourly]);
  }
  const rows = (f, amount) => S.keepPlan(f, amount).rows?.map(x => x.join(' ').trim());
  assert.deepEqual([rows({ cost: '12,000' }, 42000), rows({ cost: '50000', minutes: '60', hour: '10000' }, 42000), rows({ spent: '9000', saved: '4000', cost: '1000' }, 42000)], [['비용을 빼고 남는 돈 30,000원'], ['모자라는 돈 8,000원 bad', '품값까지 받으려면 60,000원, 지금보다 18,000원 더 bad'], ['이미 써서 돌려받지 못하는 돈 5,000원', '비용을 빼고 남는 돈 36,000원']]);
  assert.deepEqual([{}, { cost: '-1' }, { spent: '100', saved: '101' }].map(f => S.keepPlan(f, 1000).text), ['들어갈 비용과 걸릴 시간을 적으면 얼마가 남는지 보여 드립니다.', '숫자로만 적어 주세요. 없으면 비워 두면 됩니다.', '돌려받을 수 있는 돈이 이미 쓴 돈보다 많습니다.']);
  // 깎아 주기: 정한 수량을 넘기면 깎은 값, 못 넘기면 원래 값으로 셈한다. 만든 견적을 다시 열어도 적은 그대로다
  const v = over => ({ ...M.blankQuote(), item: '쿠키', price: '3,000', count: '10', date: '2026-12-26', time: '14:00', cut: true, cutMin: '10', cutPrice: '2,500', ...over });
  for (const over of [{}, { count: '9' }, { count: '12', rush: true, rate: '20' }, { extras: [{ ...M.blankLine(true), item: '배송비', price: '4000', count: '1' }] }]) {
    const o = orders.preview(ctx, store, M.quoteInput(v(over), null)).order;
    assert.deepEqual([M.quoteTotal(v(over)), { item: '쿠키', ...M.draftOf(v(over)).tier }], [o.amount, o.tier]);
    assert.deepEqual(M.quoteInput(M.quoteFrom(o), null), M.quoteInput(v(over), null));
    assert.match(M.quoteText(o, 'https://synk.im/x'), over.count === '9' ? /10개부터는 한 개에 2,500원으로 해 드립니다\./ : /10개부터 깎아 드리는 가격으로 셈했습니다\./);
  }
  const old = orders.preview(ctx, store, M.quoteInput(v(), null)).order;
  assert.equal(M.quoteInput({ ...M.quoteFrom(old), cut: false }, old).tier, null, '깎아 주기를 풀면 본체에도 풀었다고 보낸다');
  assert.deepEqual([[{ cutMin: '1' }, 'cutMin'], [{ cutPrice: '3000' }, 'cutPrice'], [{ cutPrice: '' }, 'cutPrice'], [{ price: '0' }, 'price'], [{ price: '없음' }, 'price']].map(([over, at]) => M.missOf(v(over)).at === at), [true, true, true, true, true]);
  assert.equal(M.quoteTotal(v({ price: '0' })), null, '한 개 가격을 잘못 적었으면 깎은 가격으로 셈해 보이지 않는다');
  // 지난번 비용은 이번 수량에 맞춰 낸다
  const w = work([row('done', { id: 'd', count: 2, kinds: 1, delivered: true, expense: { material: 7000, extra: 1000, minutes: 60, revision: 0, consult: 10, travel: null, hour: 12000 } })], { orders: [{ id: 'd', item: '딸기 케이크 1호' }] });
  assert.deepEqual([S.pastCost(w, '딸기케이크 1호', 3), S.pastCost(w, '쿠키', 1), S.pastCost(w, '딸기 케이크 1호', null)], [{ cost: '12000', minutes: '105', hour: '12000' }, null, null]);
});
test('월말 정산은 처음 돈이 오간 달부터 이번 달까지, 거래 명세는 건넨 달만 고른다', () => {
  const w = work([row('done', { id: 'a', code: '가', done: '2026-10-03', delivered: true, history: [{ date: '2026-09-30', before: 0, after: 1000 }] }), row('booked', { id: 'b', code: '나', history: [{ date: '2026-12-02', before: 0, after: 1000 }] })]), see = code => S.billKinds(w, code).map(x => `${x[1]} ${x[2].join(' ')}`);
  assert.deepEqual([see('가'), see('나'), see('다')], [['거래 명세 2026-10', '월말 정산 2026-12 2026-11 2026-10 2026-09'], ['월말 정산 2026-12'], []]);
  assert.deepEqual([S.roomSay(null), S.roomSay({ bytes: 200, limit: 220, raw: 10, rawLimit: 100, near: true })], [{ near: false, say: '' }, { near: true, say: '장부 자리는 91% 쓰고 있습니다.' }]);
  assert.match(S.refOf('R', today, Date.parse('2026-12-22T01:02:03Z')), /^R-1222-[A-Z0-9]{6}$/);
});
test('자주 하는 일은 오늘 할 일부터 서고, 보고서 이름에서 고르지 않은 조건을 뺀다', () => {
  const job = (id, next, over) => ({ id, title: id, next, every: 7, steps: ['가', '나', '다'], checked: [0], ...over });
  const w = work([], { daily: { routine: { jobs: [job('발주', today), job('정리', '2026-12-25'), job('쉼', today, { paused: true })] } }, model: { training: { list: [{ id: 'l', title: '주문 / 접수 / 전체 / 품목별 수량 높은 순', day: 1, enabled: true, status: '2026-12-21 보고서 준비 완료' }] } } });
  assert.deepEqual(M.routineGroups(w, [{ id: 'r', name: '월말 묶음', kinds: ['tax', 'faq'] }]).map(g => `${g.title}: ${g.rows.map(r => `${r.title} (${r.sub})`).join(' ')}`),
    ['오늘 할 일: 발주 (3단계 가운데 1단계 마침)', '다음 차례: 정리 (12월 25일 금요일, 매주)', '매주 만드는 보고서: 주문, 접수, 품목별 수량 높은 순 (월요일, 이번 주 보고서 준비됨)', '한 번에 저장하는 버튼: 월말 묶음 (정산, 반복 질문)', '쉬는 일: 쉼 (쉬는 중)']);
});
test('오늘 줄로 올린 주문 카드는 자료의 확인할 것에 다시 서지 않는다', () => {
  const data = { cards: [{ id: 'day-hand-20261222', kind: 'delivery', title: '오늘 건넬 주문', detail: '', open: { tab: 'orders', id: 'a' } }, { id: 'tax-1', kind: 'tax', title: '12월 증빙 3건 대조', detail: '미확인 1행, 중복 의심 0행' }, { id: 'z', kind: 'new', title: '처음 보는 점검', detail: '가\n나' }] };
  const g = M.cardGroups(data);
  assert.deepEqual([g.count, g.groups.map(x => `${x.title}: ${x.rows.map(r => r.title)}`)], [2, ['정산: 12월 증빙 1건 확인하기', '그 밖의 확인: 처음 보는 점검']]);
  assert.deepEqual(M.cardGroups(data, 'tax').groups.map(x => x.key), ['tax']);
});
test('거르던 종류의 일을 다 끝내면 나머지를 모두 보이고, 그 종류가 다시 생기면 고른 대로 거른다', () => {
  const tax = { id: 'tax-1', kind: 'tax', title: '12월 증빙 3건 대조', detail: '미확인 1행, 중복 의심 0행' }, wait = { id: 'w1', kind: 'new', title: '처음 보는 점검', detail: '가' };
  const seen = cards => { const g = M.cardGroups({ cards }, 'tax'); return [g.kind, g.groups.map(x => x.key).join(' '), g.count]; };
  assert.deepEqual([seen([tax, wait]), seen([wait]), seen([tax])], [['tax', 'tax', 2], ['', 'new', 1], ['tax', 'tax', 1]]);
});
test('건넨 날을 적지 않은 옛 기록도 「날짜 없음에 건넨 주문」이라고 말하지 않는다', () => {
  for (const over of [{ step: 'paid', paid: null }, { step: 'due', paid: 10000 }, { step: 'due', paid: 10000, due: today }, { step: 'owing', paid: 10000, due: '2026-12-29' }]) {
    const r = row(over.step, { delivered: true, done: '', can: Object.values(M.NEEDS), ...over }), w = work([r]), own = M.rowOf(w, r.id), p = M.orderPlan(own, w);
    assert.match(p.lead, /^이미 건넨 주문(입니다\.|인데)/);
    assert.doesNotMatch(JSON.stringify([p.lead, M.orderLine(own, today), M.orderTable(own, w)]), /날짜 없음/);
  }
  assert.deepEqual(M.historyOf({ history: [{ op: 'correctDate', at: now, date: today, before: '', after: '2026-12-20' }, { op: 'correctDate', at: now, date: today, before: '2026-12-20', after: '2026-12-19' }] }, today).map(x => x[1]), ['건넨 날을 12월 20일에서 12월 19일로 고침', '건넨 날을 12월 20일로 적음']);
});
test('바깥에서 온 주문의 돈은 이름과 값이 서로 맞는다', () => {
  const words = over => M.moneyRow(M.allRows(work([], { external: [{ id: 'e', step: 'booked', item: '케이크', amount: 90000, balance: 70000, date: '2026-12-26', time: '12:00', source: '메일', ...over }] }))[0]);
  assert.deepEqual([{}, { balance: 0 }, { step: 'off', refunded: 20000 }, { balance: null }, { step: 'off' }].map(words), [['남은 돈', '70,000원'], ['받은 돈', '다 받음'], ['돌려드린 돈', '20,000원'], null, null]);
});
test('한 개와 1원, 급행료 100%까지는 받고, 받지 않는 까닭은 맞는 숫자로 말한다', () => {
  const say = over => M.quoteMiss({ item: '스티커', price: '1', count: '1', date: today, time: '15:00', rush: false, rate: '', ...over });
  assert.deepEqual([say(), say({ rush: true, rate: '100' }), say({ price: '0' }), say({ count: '0' }), say({ rush: true, rate: '101' }), say({ rush: true, rate: '0' })],
    ['', '', '가격과 수량은 1 이상인 숫자로 적어 주세요.', '가격과 수량은 1 이상인 숫자로 적어 주세요.', '급행료를 1에서 100 사이로 적어 주세요.', '급행료를 1에서 100 사이로 적어 주세요.']);
});
test('보내자마자 답이 온 견적에도 보낸 뒤와 같은 답 단추가 서고, 본체가 받지 않는 것은 서지 않는다', () => {
  const said = over => { const r = row('unsent', { can: ['copy', 'sent', 'answer', 'edit', 'cancel'], payAsk: true, payFirst: true, ...over }), w = work([r], { orders: [{ id: r.id, terms: '예약금 10,000원 입금 뒤 제작' }] }), p = M.orderPlan(M.rowOf(w, r.id), w); return [p.answer.length, p.said.map(x => x.act).join(' '), p.payAsk, p.payFirst, p.terms]; };
  assert.deepEqual(said(), [0, 'agree edit decline reply', true, true, '예약금 10,000원 입금 뒤 제작']);
  assert.deepEqual(said({ can: ['copy', 'sent', 'edit'], payFirst: false }), [0, 'edit', true, false, '예약금 10,000원 입금 뒤 제작']);
});
test('화면 글에 가운뎃점과 줄표, 주문 번호가 없다', () => {
  const id = 'a1234567890abcde', steps = ['late', 'today', 'change', 'heard', 'amend', 'hold', 'due', 'paid', 'quiet', 'unsent', 'booked', 'wait', 'owing', 'over', 'done', 'off'];
  const order = { id, version: 1, item: '머그컵', count: 2, price: 15000, amount: 30000, date: '2026-12-24', time: '15:00', terms: '예약금 10,000원', expires: now + day, pending: { version: 2, item: '머그컵', count: 3, price: 15000, amount: 45000, date: '2026-12-26', time: '15:00', terms: '', expires: now + day } };
  for (const step of steps) for (const paid of [null, 0, 10000, 30000]) for (const over of step === 'owing' || ['due', 'paid'].includes(step) ? [{ delivered: true, confirmed: true, done: '2026-12-21', due: '2026-12-26' }, { delivered: true, confirmed: true, done: '2026-12-21', due: step === 'owing' ? today : '' }, {}] : [{}]) {
    const r = row(step, { id, amount: 30000, paid, sentAt: now - 3 * day, can: Object.values(M.NEEDS), due: '2026-12-22', draft: '안녕하세요', ...(['amend', 'hold'].includes(step) ? { amend: { version: 2, amount: 45000, mail: false } } : {}), history: [{ op: 'deposit', before: null, after: 10000, at: now, date: today }], ...over }), w = work([r], { orders: [order], daily: { finance: { rows: [{ id, cost: 12000 }] } } }), p = M.orderPlan(M.rowOf(w, id), w);
    const text = JSON.stringify([M.orderLine(M.rowOf(w, id), today), M.orderTable(M.rowOf(w, id), w), M.historyOf(r, today), p.kicker, p.title, p.lead, p.why, p.change, p.go?.label, [...p.side, ...p.more, ...p.answer].map(x => x.label)]);
    assert.doesNotMatch(text, /[·—]|undefined|null원|NaN/, step);
    assert.doesNotMatch(JSON.stringify([p.title, p.lead, M.orderTable(M.rowOf(w, id), w)]), new RegExp(id));
    assert.ok(p.kicker && p.lead, step);
  }
});
test('실제 본체의 걸음마다 화면이 세운 단추는 하나도 거절되지 않고, 노란 단추를 따라가면 견적이 건넨 주문이 된다', async () => {
  const service = need('../src/solio-studio-service.cjs'), { makeLink } = need('../src/solio-studio-confirm.cjs'), { createHash } = need('node:crypto'), yes = { approved: true };
  // 화면이 부르는 저장 길을 그대로 지난다. 시각과 가게의 오늘은 함께 앞으로만 흐르고, 다시 내는 견적은 늘 사흘 뒤 날짜다
  const run = (f, cmd, value) => service.handle({ current: { ctx: f.ctx, data: { revision: '1' } }, doc: f.doc, now: f.at, payload: { cmd, value }, guard() {}, verify: async () => {}, save: async () => {}, exportMobile: async () => 'C:/a.html' });
  const go = (f, to) => { const days = f.days = Math.max(f.days || 0, to); f.at = now + days * day; f.ctx.today = M.addDay(today, days); };
  const read = f => { const w = M.readWork(service.view(f.ctx, f.doc, f.at)), r = M.allRows(w)[0]; return { w, r, o: r && M.orderOf(w, r.id) }; };
  const key = r => ({ id: r.id, version: r.version }), asked = r => ({ id: r.id, version: r.amend?.version ?? r.version }), book = (f, input) => run(f, 'daily', { section: 'ledger', input: { ...input, ...yes } }), grow = (f, input) => run(f, 'daily', { section: 'growth', input });
  // 낮 12시로 둔다. 받는 날 하루 앞의 확인 글이 그때부터 선다
  const make = async () => { const f = { doc: {}, at: now, ctx: { today, nowHHmm: '12:00', state: {}, tables: {}, canon: {} } }; await run(f, 'issue', { ...M.quoteInput({ ...M.blankQuote(), item: '머그컵', price: '15000', count: '2', date: '2026-12-24', time: '14:00' }, null), ...yes, checkedDifference: '', replace: false }); await book(f, { op: 'customer', code: '단골', memo: '', edit: false }); return f; };
  // 메일로 보냈고 메일로 답이 온 견적
  const heard = async () => { const f = await make(), o = Object.values(f.doc.studio.shops)[0].orders[0]; o.issuedAt = now - 3 * day; f.ctx.sentLinks = new Map([[makeLink(o), { time: now - 3 * day + 1000, answered: true, reply: '이대로 부탁드립니다.', jobs: [], all: [] }]]); return f; };
  const answer = o => `솔리오 조건 확인 ${o.id} ${o.version}판\n${createHash('sha256').update(makeLink(o).split('#')[1]).digest('hex').slice(0, 32)}`, next = (f, not) => [1, 2].map(n => M.addDay(f.ctx.today, n)).find(d => d !== not);
  // 화면이 보내는 값 그대로 본체에 적는다
  const ask = (act, form) => (f, b, { r }) => book(f, { ...key(r), ...M.ASK[act](r, form ? form(f, r, b) : b) });
  const later = (act, form) => (f, b, { r, o }) => book(f, { ...key(r), ...S.ASK_MORE[act](r, form(f, r, o), { today: f.ctx.today, o, base: '' }) }), code = (kind, f) => S.refOf(kind, f.ctx.today, f.at + (f.turn = (f.turn || 0) + 1));
  const issue = (f, v, o, more) => run(f, 'issue', { ...M.quoteInput({ ...v, count: String(M.numOf(v.count) + 1), date: M.addDay(f.ctx.today, 3) }, o), ...yes, checkedDifference: '', ...more });
  const press = {
    copyQuote: async (f, b, { r }) => assert.ok((await run(f, 'link', asked(r))).link), copyFollow: (f, b, { r }) => assert.ok(r.draft), copyEve: (f, b, { r }) => assert.ok(r.draft), sent: ask('sent'), follow: ask('follow'), eve: ask('eve'),
    agree: (f, b, { r }) => run(f, 'accept', { ...asked(r), manual: true, ...yes }), answer: (f, b, x) => press.agree(f, b, x), reply: (f, b, { r, w }) => run(f, 'accept', { ...asked(r), reply: answer(M.askedOf(r, w)), ...yes }),
    edit: (f, b, { o }) => issue(f, M.quoteFrom(o.pending || o), o, { replace: !!o.confirmed, ...(o.confirmed ? { amend: true, ...(o.pending ? { over: o.pending.version } : {}) } : {}) }), drop: (f, b, { r }) => run(f, 'remove', { ...asked(r), discard: true, ...yes }), again: (f, b, { r, o }) => issue(f, M.quoteFrom(o), null, { replace: false, repeat: key(r) }),
    decline: ask('decline'), cancel: ask('cancel', () => ({ back: '0' })), pay: ask('pay'), payPart: ask('payPart', f => ({ add: '1,000', on: f.ctx.today, due: M.addDay(f.ctx.today, 1) })), unpaid: ask('unpaid', (f, r) => ({ due: next(f, r.due) })), fix: ask('fix', (f, r) => ({ paid: String([5000, 4000, 0].find(n => n <= r.amount && n !== r.paid)), why: '잘못 적음' })), plan: ask('plan', (f, r) => M.planStart(r, f.ctx.today)),
    deliver: ask('deliver'), handOnly: ask('handOnly'), hand: ask('hand', f => ({ on: f.ctx.today, rest: false })), fixDate: (f, b, x) => { const on = [-1, 1].map(n => M.addDay(x.r.done, n)).find(d => d >= S.handFrom(x.r, true) && d <= f.ctx.today); return on && ask('fixDate', () => ({ on, why: '날짜를 잘못 적음' }))(f, b, x); }, cost: (f, b, { r }) => grow(f, { ...key(r), op: 'cost', ...M.costPreview({ material: '3000', minutes: '20', hour: '12000' }, 30000).value }), memo: (f, b, { r }) => book(f, { ...key(r), op: 'link', code: '단골' }),
    partly: later('partly', (f, r) => ({ ...S.partStart(r, f.ctx.today), [`q${r.goods.findIndex(g => g.left)}`]: '1' })), restOff: later('restOff', (f, r, o) => ({ ...S.restStart(r, o), back: true })), giveBack: later('giveBack', (f, r) => ({ ...S.backStart(r, f.ctx.today), ref: code('R', f) })),
    revision: (f, b, { r }) => grow(f, { ...key(r), op: 'revision', ...(r.rework ? { add: true, used: r.rework.used } : { free: 0, price: 10000 }) }), delay: (f, b, { r }) => grow(f, { ...key(r), op: 'delay', minutes: 60 }), bill: (f, b, { r, w }) => grow(f, { op: 'statement', code: r.code, month: M.billMonths(w, r.code)[0] }),
    phone: (f, b, { r }) => run(f, 'daily', { section: 'mobile', input: { ...key(r), op: 'export', ...yes } }), remove: (f, b, { r, o }) => run(f, 'remove', { ...key(r), confirmed: !!r.confirmed, change: !!o.change, ...yes }),
  };
  const plan = f => { const x = read(f); return x.r ? { ...x, step: `${x.r.step}${x.r.delivered && x.r.step !== 'done' ? '(건넨 뒤)' : ''}`, ...M.orderPlan(x.r, x.w, { copied: f.copied }) } : null; };
  // 갈림길마다 상태를 베껴 모든 단추를 눌러 보고, 새로 만난 걸음은 더 따라간다
  const pressed = new Set(), steps = new Set(), seen = new Set(), grown = new Set(), texts = new Set();
  let front = [await make(), await heard()];
  for (let depth = 0; depth < 6 && front.length; depth++) {
    const ahead = [];
    for (const from of front) for (const days of [0, 1, 2, 3, 7]) {
      // 같은 처지에서 날을 보내 보는 일은 한 번이면 된다
      if (days && from.known) break;
      const at = structuredClone(from);
      go(at, days);
      const p = plan(at), { r, o } = p || {};
      if (!p) continue;
      steps.add(p.step);
      if (p.draft) { assert.ok(p.draft.text.trim(), `${p.step}의 「${p.draft.label}」`); texts.add(p.draft.label); }
      // 받은 돈은 얼마인지가 아니라 처지(안 적음, 0원, 일부, 전부)로 묶는다. 바꾸는 중이면 어느 걸음에서든 그 처지만 더 본다
      const paid = r.paid === null ? '' : r.paid === 0 ? 0 : r.paid < r.amount ? 'part' : 'all';
      // 일부를 건넸거나 환불한 주문은 그 처지로만 묶는다. 앞서 지나온 길마다 되풀이하지 않는다
      const pieces = [r.parts.length > 0, !!r.closed, r.returns.length > 0];
      const state = JSON.stringify(pieces.some(Boolean) ? [p.step, paid, !!r.delivered, !!r.payments.length, r.returnable.length > 0, r.eve, ...pieces] : [p.step, r.eve, !!r.confirmed, paid, !!r.due, !!r.code, !!r.sentAt, r.follow || '', !!r.delivered, !!r.expense, !!at.ctx.sentLinks, at.days, !!r.amend, !!r.payments.length, r.rework ? M.billedOf(r).count - (r.billed || 0) > 0 : null]);
      if (!days) { from.known = grown.has(state); grown.add(state); }
      if (seen.has(state)) continue;
      seen.add(state);
      for (const b of [p.go, ...p.side, ...p.more, ...p.answer, p.change?.copy].filter(Boolean)) {
        const f = structuredClone(at);
        assert.ok(Object.hasOwn(M.NEEDS, b.act), b.act);
        await assert.doesNotReject(async () => press[b.act](f, b, p), `${p.step}에서 「${b.label}」`);
        pressed.add(b.act);
        // 새 견적은 다른 주문이고, 지운 주문은 따라갈 것이 없다
        if (!['again', 'remove', 'copyQuote', 'copyFollow', 'copyEve', 'delay', 'bill', 'phone'].includes(b.act)) ahead.push(f);
      }
    }
    front = ahead;
  }
  assert.deepEqual([...pressed, 'together'].sort(), Object.keys(M.NEEDS).sort(), '모든 단추를 한 번은 눌러 보았다. 한 번에 받은 돈은 같은 손님의 주문이 둘 이상일 때만 서서 따로 본다');
  assert.deepEqual([...texts].sort(), ['남은 돈을 알려 드릴 글', '남은 돈을 여쭐 글', '다시 연락할 글', '보낼 견적 글', '보낼 확인 글'], '세운 글은 비어 있지 않다');
  assert.deepEqual([...steps].sort(), ['amend', 'booked', 'done', 'due', 'due(건넨 뒤)', 'heard', 'hold', 'late', 'off', 'over', 'owing(건넨 뒤)', 'paid', 'paid(건넨 뒤)', 'quiet', 'today', 'unsent', 'wait'], '바꿔 달라는 주문은 회신 글로만 생긴다');
  const walk = async (f, stops, first = null) => {
    const said = [];
    for (let i = 0; i < 14 && plan(f).step !== 'done'; i++) {
      const p = plan(f), b = (i === 0 && first && [...p.side, ...p.more].find(x => x.act === first)) || p.go || p.answer[0] || p.side[0];
      said.push(b.label);
      await press[b.act](f, b, p);
      f.copied = b.act === 'copyQuote';
      if (stops?.includes(b.act)) break;
    }
    return said;
  };
  const f = await make();
  assert.deepEqual(await walk(f, ['pay']), ['견적 글 복사', '보냈어요', '이대로 하겠대요', '30,000원 다 받았어요']);
  assert.deepEqual(await walk(f, ['payPart'], 'edit'), ['조건 바꾸기', '바꾼 견적 글 복사', '이대로 하겠대요', '받은 돈 적기'], '확정한 주문의 조건을 바꿔도 노란 단추를 따라가면 늘어난 돈을 받는 데까지 이어진다');
  const g = await make();
  assert.deepEqual(await walk(g), ['견적 글 복사', '보냈어요', '이대로 하겠대요', '30,000원 다 받았어요', '미리 건넸어요']);
});
