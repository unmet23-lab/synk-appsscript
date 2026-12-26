/* 저녁달의 화면 셈(2026-12-25): 한 말을 나누는 규칙, 약속을 앉히는 창구, 답장 글. 이름은 모두 지어낸 것이다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { read, oldOf, twinOf, leftOf, namesOf, tired, freeOn, letter, clock, josa, call, atOf, iso, minuteOf } from '../renderer/solio-moon/read.mjs';
import { createMoonPort } from '../renderer/solio-moon/host.mjs';
import { heard } from '../renderer/solio-moon/heard.mjs';
import { openMic } from '../renderer/solio-moon/mic.mjs';
import { waiting } from '../renderer/solio-moon/moon.mjs';
import { createNight } from '../renderer/solio-moon/night.mjs';
import { syllables, cut, carve, WIDE } from '../renderer/solio-moon/globe.mjs';

const today = new Date(2026, 11, 22);   // 화요일
const parts = (t, names = []) => read(t, { today, names }).map(p => [p.kind, p.who, p.to && p.kind === 'cal' ? iso(p.to) : '', p.at === null ? '' : clock(p.at), p.title ?? '']);
test('한 말을 약속, 손님 이야기, 하루로 나눈다', () => {
  assert.deepEqual(parts('다온상점 사장님이 금요일 말고 다음 주 화요일에 보재. 단가는 좀 깎아 달라 하고. 오늘 진짜 힘들었다.', ['다온상점']), [['cal', '다온상점', '2026-12-29', '', '다온상점 미팅'], ['note', '다온상점', '', '', ''], ['day', '', '', '', '']]);
  assert.deepEqual(parts('내일 세 시에 병원 가야 해'), [['cal', '', '2026-12-23', '오후 3시', '병원']]);
  assert.deepEqual(parts('다음 주 수요일 오후 두 시 반에 한빛 유치원 원장님 미팅 잡았다'), [['cal', '한빛 유치원', '2026-12-30', '오후 2시 30분', '한빛 유치원 미팅']]);
  assert.deepEqual(parts('1월 3일에 촬영 있어'), [['cal', '', '2027-01-03', '', '촬영']]);
});
test('지난 일과 하루 이야기는 약속으로 잡지 않는다', () => {
  for (const t of ['어제 3시에 만난 분이 다시 연락했다', '금요일에 온 손님이 케이크를 두 개 샀다', '월요일은 쉬고 싶다', '손님이 열 명 왔다. 두 시간 동안 줄을 섰다', '오늘 상담을 세 번 했다', '크리스마스라 하루 종일 바빴다']) assert.ok(read(t, { today }).every(p => p.kind !== 'cal'), t);
});
test('옮기자는 말은 그 이름의 약속을 찾고, 새 약속은 찾지 않는다', () => {
  const ev = [{ id: 'a', title: '다온상점 미팅', start: atOf(new Date(2026, 11, 25), 840) }, { id: 'b', title: '이지은 찾아가기', start: atOf(new Date(2026, 11, 26), 660) }];
  const one = (t, n = ['다온상점', '이지은']) => read(t, { today, names: n })[0];
  assert.equal(oldOf(one('다온상점이 금요일 말고 다음 주 화요일에 보재'), ev)?.id, 'a');
  assert.equal(oldOf(one('이지은 님 약속을 일요일로 옮겼다'), ev)?.id, 'b');
  assert.equal(oldOf(one('이지은 님이 다음 주 월요일에도 오신대'), ev), null);
  assert.equal(oldOf(one('내일 3시에 병원 가야 해'), ev), null);
});
test('빈 시각은 바라던 시각에서 가까운 것부터다', () => {
  const d = new Date(2026, 11, 26), ev = [{ id: 'a', start: atOf(d, 660), minutes: 60, before: 0, after: 0 }];
  assert.deepEqual(freeOn(ev, d, 660, 60).slice(0, 3).map(clock), ['오전 10시', '오후 12시', '오전 9시 30분']); assert.ok(freeOn(ev, d, 660, 60, 'a').includes(630));
});
test('답장은 정해진 것만 말하고, 바라던 시각을 못 드렸으면 여쭙는다', () => {
  const start = atOf(new Date(2026, 11, 29), 840);
  assert.equal(letter({ who: '다온상점', title: '다온상점 미팅', start, moved: true, note: '단가는 깎아 달라' }), '다온상점, 안녕하세요. 약속은 12월 29일 화요일 오후 2시로 옮겨 두었습니다. 그때 뵙겠습니다. 말씀하신 금액은 그날 자료로 함께 말씀드리겠습니다.');
  assert.match(letter({ who: '이지은', title: '이지은 찾아가기', start, moved: false, asked: 660 }), /^이지은 님, .*오전 11시에는 먼저 잡힌 약속이 있어 12월 29일 화요일 오후 2시로 비워 두었습니다\. 괜찮으실까요\?$/);
  assert.match(letter({ who: '이지은', title: '이지은 상담', start, moved: false, guess: true }), /오후 2시는 어떠실까요\?/);
  assert.equal(josa('서울', '으로', '로'), '서울로'); assert.equal(josa('미팅', '이', '가'), '미팅이'); assert.equal(call('한빛 유치원'), '한빛 유치원');
});
test('달의 결: 말한 만큼만 새겨지고, 빈 글은 곧은 선이다', () => {
  const flat = cut(syllables(''), 0).row; assert.equal(flat.length, WIDE); assert.ok(flat.every(v => v === 128));
  const a = carve('오늘 좋았다', 0), b = carve('오늘 좋았다. 손님이 많았고 케이크가 다 나갔다', 0); assert.ok(a.row.some(v => v !== 128)); assert.ok(b.len > a.len);
});

/* 검수에서 잘못 읽히던 말(2026-12-25). 한 줄이 한 말이고, 뒤는 잡혀야 할 약속(날 시각 이름)이다 */
const says = (t, names = ['다온상점', '이지은', '한빛 유치원']) => read(t, { today, names }).filter(p => p.kind === 'cal').map(p => `${p.to ? iso(p.to).slice(5) : '그날'} ${p.at === null ? '-' : clock(p.at)} ${p.title}`);
test('없다는 말, 취소, 날씨, 지난 일, 어림은 약속으로 잡지 않는다', () => {
  for (const t of ['내일은 약속이 없다', '토요일 미팅은 취소됐다', '금요일에는 이지은 님이 못 오신대', '내일 비가 온대', '금요일에 예약한 케이크가 다 나갔다', '내일 예약이 많다', '금요일에 주문이 많을 것 같다', '이지은 님이 토요일에 올 수도 있대', '내일은 시간이 있다', '매주 월요일 10시에 배달 온대', '수요일 3시 회의하고 회식했다', '다음 주 월요일은 쉰다', '12월 1일에 촬영한 거 입금해야 해']) assert.deepEqual(says(t), [], t);
});
test('날짜와 시각을 말하는 여러 말투를 알아듣는다', () => {
  for (const [t, ...want] of [
    ['내일모레 두시반에 치과', '12-24 오후 2시 30분 치과'], ['3일 뒤에 납품해야 해', '12-25 - 납품'], ['일주일 뒤에 상담 있어', '12-29 - 상담'], ['12/28 3시 미팅', '12-28 오후 3시 미팅'], ['토요일에 결혼식이 있다', '12-26 - 결혼식'],
    ['다음 달 3일 2시에 계약', '01-03 오후 2시 계약'], ['다음 주 금요일 저녁 7시 반에 모임', '01-01 오후 7시 30분 모임'], ['내일 아침 8시에 배달', '12-23 오전 8시 배달'], ['내일 8시에 배달', '12-23 오전 8시 배달'], ['내일 3시에 배달', '12-23 오후 3시 배달'], ['내일 7시에 회식 있어', '12-23 오후 7시 회식'], ['오늘 밤 12시까지 신청서 내야 해', '12-22 오후 11시 59분 신청서'], ['내일 두 시에서 네 시 사이에 배송 온대', '12-23 오후 2시 배송'],
    ['내일 3시 병원 잊지 말고 가야 해', '12-23 오후 3시 병원'], ['재고가 없어서 내일 3시에 크림 발주해야 해', '12-23 오후 3시 크림 발주'], ['이지은 님이 내일 3시에 온다고 했다', '12-23 오후 3시 이지은 방문'], ['친구랑 내일 저녁 먹기로 했다', '12-23 - 친구랑 저녁'],
  ]) assert.deepEqual(says(t), want, t);
  assert.equal(read('토요일 오전에 이지은 님 오신대', { today, names: ['이지은'] })[0].about, 600);
});
test('한 문장에 든 약속 둘을 나누고, 토씨나 흔한 말을 손님 이름으로 삼지 않는다', () => {
  assert.deepEqual(says('내일 오전 10시에 은행 갔다가 오후 2시에 다온상점 미팅'), ['12-23 오전 10시 은행', '12-23 오후 2시 다온상점 미팅']);
  assert.deepEqual(says('금요일 3시에 다온상점 미팅이고 월요일 2시에 이지은 님 상담'), ['12-25 오후 3시 다온상점 미팅', '12-28 오후 2시 이지은 상담']);
  assert.deepEqual(says('이지은 님 예약 취소하고 박서준 님 금요일 3시로 잡았다'), ['12-25 오후 3시 박서준 약속']);
  for (const t of ['세 시에 손님이 많았다', '토요일에 손님이 오신대', '내일 3시에 예약한 손님이 온대', '단체 손님이 내일 3시에 온대']) assert.ok(read(t, { today }).every(p => !p.who), t);
});
test('옮길 약속은 말한 날의 것을 먼저 고르고, 이미 있는 약속과 없어진 약속을 알아본다', () => {
  const ev = [['a', '다온상점 미팅', 25, 840], ['b', '다온상점 미팅', 29, 600], ['c', '이지은 찾아가기', 26, 660]].map(([id, title, d, m]) => ({ id, title, start: atOf(new Date(2026, 11, d), m) })), one = t => read(t, { today, names: ['다온상점', '이지은'] }).find(p => p.kind === 'cal' || p.off);
  assert.equal(oldOf(one('다온상점 미팅 화요일에서 목요일로 미뤘다'), ev).id, 'b'); assert.equal(oldOf(one('다온상점 사장님이 금요일 미팅을 4시로 미루재'), ev).id, 'a');
  assert.equal(twinOf(one('이지은 님이 토요일 11시에 케이크 찾으러 오신대'), ev).id, 'c'); assert.equal(twinOf(one('이지은 님이 토요일 3시에 오신대'), ev), null);
  assert.equal(leftOf(one('이지은 님 토요일 예약 취소됐다'), ev).id, 'c');
  assert.deepEqual(namesOf([...ev, { title: '크림 발주' }, { title: '월세 입금' }]), ['다온상점', '이지은']);
});
test('지친 하루는 지쳤다고 하신 때만이다', () => { assert.deepEqual(['햄버거 세트가 열 개 나갔다', '하나도 안 힘들었다', '힘들지 않았다', '오늘 진짜 힘들었다', '너무 버거웠다'].map(tired), [false, false, false, true, true]); });

/* 일정 본체의 답을 흉내 낸 창구. 겹침과 판 바뀜만 진짜처럼 답한다 */
function desk(events) {
  let revision = 1; const log = [], stale = { next: false }, hit = (v, id) => events.some(e => !e.cancelled && e.id !== id && e.start < v.start + v.minutes * 6e4 && v.start < e.start + e.minutes * 6e4);
  const answer = x => ({ ok: true, session: 's', revision, events: events.map(e => ({ ...e })), ...x });
  const agenda = async v => {
    log.push(v.action); if (v.action === 'list') return answer(); if (v.revision !== revision || stale.next) { stale.next = false; return { ok: false, code: 'STALE' }; }
    if (v.action === 'preview') return answer({ preview: { conflict: hit(v, v.id) } });
    if (v.action === 'save') { if (hit(v, v.id)) return { ok: false, code: 'CONFLICT' }; revision++; let e = events.find(x => x.id === v.id); if (!e) events.push(e = { id: `n${events.length}` }); Object.assign(e, { title: v.title, start: v.start, minutes: v.minutes, before: v.before, after: v.after, notes: v.notes }); return answer({ id: e.id }); }
    if (v.action === 'cancel' || v.action === 'restore') { revision++; events.find(e => e.id === v.id).cancelled = v.action === 'cancel'; return answer({ id: v.id }); }
    throw Error(v.action);
  };
  return { agenda, log, stale };
}
const at = (d, m) => atOf(new Date(2026, 11, d), m), ev = (id, title, d, m) => ({ id, title, start: at(d, m), minutes: 60, before: 0, after: 0, notes: '' });
const seat = events => { const d = desk(events); let told = 0; const port = createMoonPort({ moon: { open: async () => ({ ok: true, today: '2026-12-22', days: [], letters: [], tonight: [], mic: true }), arm: async () => ({ ok: true }) }, chief: { agenda: d.agenda }, copy: async t => t !== '', changed: () => { told++; }, now: () => at(22, 1170), mic: async () => { throw Object.assign(Error('x'), { name: 'NotAllowedError' }); } }); return { ...d, port, told: () => told }; };
test('창구: 비어 있으면 그 시각에, 차 있으면 가까운 빈 시각에 앉히고 까닭을 준다', async () => {
  const f = seat([ev('a', '한빛 유치원 배달', 26, 660)]); assert.equal((await f.port.open()).events.length, 1);
  const free = await f.port.put({ title: '병원', start: at(23, 900) }); assert.equal(free.hit, null); assert.equal(free.event.start, at(23, 900)); assert.equal(f.told(), 1);
  const busy = await f.port.put({ title: '이지은 찾아가기', start: at(26, 660) }); assert.equal(busy.hit.title, '한빛 유치원 배달'); assert.equal(minuteOf(new Date(busy.event.start)), 600);
  const exact = await f.port.put({ ...ev('', '손으로 민 약속', 26, 660), id: undefined }, { exact: true }); assert.equal(exact.code, 'CONFLICT'); assert.equal(exact.hit.title, '한빛 유치원 배달');
});
test('창구: 다른 화면이 그새 고쳤으면 다시 읽고 잇고, 지난 때에는 앉히지 않는다', async () => {
  const f = seat([ev('a', '다온상점 미팅', 25, 840)]); await f.port.open(); f.stale.next = true;
  const r = await f.port.put({ ...ev('a', '다온상점 미팅', 29, 840) }, { exact: true }); assert.equal(r.ok, true); assert.equal(f.port.events()[0].start, at(29, 840));
  assert.equal((await f.port.put({ title: '어제 일', start: at(21, 600) }, { exact: true })).code, 'PAST'); assert.equal((await f.port.put({ title: '오늘 아침 일', start: at(22, 540) })).code, 'PAST', '지난 시각을 남은 시각으로 몰래 바꾸지 않는다');
  await f.port.drop('a'); assert.ok(!f.port.events().some(e => e.id === 'a')); await f.port.back('a'); assert.ok(f.port.events().some(e => e.id === 'a'));
});
test('창구: 마이크가 막히면 까닭을, 복사가 안 되면 안 됐다고 답한다', async () => {
  const f = seat([]); assert.deepEqual(await f.port.listen(), { ok: false, code: 'MIC_OFF' }); assert.equal((await f.port.copy('글')).ok, true); assert.equal((await f.port.copy('')).ok, false);
});

/* 적는 차례(night.mjs)만 돌린다. 화면은 없고, 막을 때는 fail에 코드를 넣는다 */
async function night(events = [], { kept = [], said = '' } = {}) {
  const f = seat(events), days = new Map(said ? [['2026-12-22', said]] : []); let fail = [], tonight = kept;
  f.port.write = async v => { const code = fail.shift(); if (code) return { ok: false, code }; days.set(v.day, v.say); tonight = v.letters; return { ok: true }; };
  const S = { today, diary: new Map(days), before: said, kept, did: [], events: (await f.port.open()).events, blind: false }, N = createNight(S, f.port), book = () => f.port.events().map(e => `${iso(new Date(e.start)).slice(5)} ${clock(minuteOf(new Date(e.start)))} ${e.title}`);
  return { ...f, S, N, book, tonight: () => tonight, say: () => days.get('2026-12-22'), fail: (...c) => { fail = c; } };
}
test('이미 잡힌 약속을 다시 말해도 하나로 남고, 시각만 옮기자는 말은 그 약속을 옮긴다', async () => {
  const f = await night([ev('a', '이지은 찾아가기', 26, 660), ev('b', '다온상점 미팅', 25, 840)]);
  const r = await f.N.settle('이지은 님이 토요일 11시에 케이크 찾으러 오신대. 다온상점 사장님이 미팅을 4시로 미루재'); assert.equal(r.seats[0].twin, true); assert.deepEqual(f.book(), ['12-26 오전 11시 이지은 찾아가기', '12-25 오후 4시 다온상점 미팅']);
});
test('답장만 못 적었으면 답장만 다시 적고, 약속은 하나다', async () => {
  const f = await night(); f.fail(null, 'STORAGE'); const r = await f.N.settle('이지은 님이 토요일 11시에 케이크 찾으러 오신대'); assert.equal(r.late, true); assert.equal((await f.N.write()).ok, true);
  assert.deepEqual(f.book(), ['12-26 오전 11시 이지은 찾아가기']); assert.deepEqual(f.tonight().map(l => [l.who, l.asked, l.guess]), [['이지은', 660, false]]);
});
test('한 말을 고치면 앞 약속을 되돌리고 새로 잡으며, 글을 못 적었으면 앞 약속도 그대로다', async () => {
  const f = await night([ev('a', '다온상점 미팅', 25, 840)]); await f.N.settle('다온상점 미팅을 월요일로 미뤘다. 내일 3시에 병원 가야 해'); assert.deepEqual(f.book(), ['12-28 오후 2시 다온상점 미팅', '12-23 오후 3시 병원']);
  const redo = { did: f.S.did }; f.fail('STORAGE'); assert.equal((await f.N.settle('내일 4시에 병원 가야 해', redo)).ok, false); assert.deepEqual(f.book(), ['12-28 오후 2시 다온상점 미팅', '12-23 오후 3시 병원']);
  assert.equal((await f.N.settle('내일 4시에 병원 가야 해', redo)).ok, true); assert.deepEqual(f.book(), ['12-25 오후 2시 다온상점 미팅', '12-23 오후 4시 병원']);
});
test('못 잡은 약속과 없던 일이 된 약속을 알리고, 일의 이름이나 병원에는 답장을 짓지 않는다', async () => {
  const f = await night([ev('a', '크림 발주', 24, 840), ev('b', '병원', 23, 900), ev('c', '이지은 찾아가기', 26, 660)]);
  const r = await f.N.settle('오늘 3시에 다온상점 사장님 미팅 있어. 다음 주 수요일 3시에 크림 발주해야 해. 금요일 3시에도 병원 가야 해. 이지은 님 토요일 예약 취소됐다'); assert.deepEqual(r.missed.map(m => m.code), ['PAST']); assert.equal(r.left.id, 'c'); assert.deepEqual(f.tonight(), []);
});
test('앞서 맡긴 답장에 새로 들은 말을 보태고, 지운 약속의 답장은 뺀다', async () => {
  const kept = [{ id: 'a', who: '이지은', note: '', asked: 660, moved: false, guess: false }], f = await night([ev('a', '이지은 찾아가기', 26, 660)], { kept, said: '이지은 님이 토요일 11시에 오신대.' });
  await f.N.settle('이지은 님은 견과류 알레르기가 있대'); assert.match(f.tonight()[0].note, /알레르기/); assert.equal(f.tonight()[0].asked, 660); assert.match(f.say(), /오신대\. 이지은 님은/);
  await f.port.drop('a'); f.S.events = f.port.events(); assert.deepEqual(f.N.letters(), []); await f.port.back('a'); f.S.events = f.port.events(); assert.equal(f.N.letters().length, 1);
});
test('창구: 닫힌 뒤에는 일정에 손대지 않는다', async () => { const f = seat([]); await f.port.open(); f.port.stop(); assert.equal((await f.port.put({ title: '병원', start: at(23, 900) })).code, 'AUTH_CHANGED'); });
/* ── 두 번째 검수에서 나온 것(12-25) ── */
test('묻는 말, 정하지 않은 말, 하지 말라는 말은 약속이 아니고, 걱정하지 말라는 말은 약속을 지우지 않는다', () => {
  for (const t of ['내일 3시에 상담 가능할까요?', '내일 4시 예약할 수 있냐고 물어보셨어', '모레 10시에 미팅할지는 아직 미정이야', '내일 3시 예약 잡지 마', '내일은 예약 없이 자유 입장', '내일 3시 이지은 님 예약 지워 줘']) assert.ok(!parts(t).some(p => p[0] === 'cal'), t);
  for (const [t, title] of [['내일 3시 미팅이니까 걱정하지 마', '미팅'], ['내일 3시 미팅 잊지 마', '미팅'], ['내일 3시에 상담 가능하냐고 하셔서 된다고 했어', '상담'], ['내일 3시까지 간판 바꿔야 해', '간판 바꾸기'], ['내일 3시에 우유 납품이 들어온대', '우유 납품']]) assert.deepEqual(parts(t), [['cal', '', '2026-12-23', '오후 3시', title]], t);
});
test('해를 말하면 그 해로 읽는다', () => {
  assert.equal(parts('2027년 12월 26일 오전 10시 계약')[0][2], '2027-12-26'); assert.equal(parts('26년 12월 30일 3시 계약')[0][2], '2026-12-30'); assert.equal(parts('2025년 12월 26일 오전 10시 계약')[0][0], 'day');
});
test('오는 이가 바뀌면 앞 손님의 약속이 아니다', () => {
  assert.deepEqual(parts('내일 3시에 김하늘 님 상담. 모레 2시에 택배가 온대').map(p => [p[1], p[4]]), [['김하늘', '김하늘 상담'], ['', '택배 도착']]);
  assert.deepEqual(parts('내일 3시에 김하늘 님 상담. 모레 2시에 엄마가 오신대').map(p => [p[1], p[4]]), [['김하늘', '김하늘 상담'], ['', '엄마 방문']]);
});
test('종류만 같은 일, 이름이 겹치는 가게, 날이 다른 약속은 같은 것으로 보지 않는다', () => {
  const list = [ev('a', '우유 납품', 23, 600), ev('b', '새한빛상사 미팅', 23, 600), ev('c', '김하늘 상담', 29, 900)], one = (t, names = []) => read(t, { today, names })[0];
  assert.equal(twinOf(one('내일 10시 밀가루 납품'), list), null); assert.equal(twinOf(one('내일 10시 우유 납품'), list).id, 'a'); assert.equal(oldOf(one('내일 밀가루 납품을 4시로 옮겨 줘'), list), null);
  assert.equal(oldOf(one('한빛상사 사장님 내일 미팅을 4시로 옮겨 줘', ['새한빛상사']), list), null); assert.equal(oldOf(one('김하늘 님 내일 3시에서 5시로 옮겨 줘', ['김하늘']), list), null); assert.equal(oldOf(one('김하늘 님 상담을 모레로 옮겨 줘', ['김하늘']), list).id, 'c');
});
test('창구: 바꾼 칸만 가장 새 약속에 얹고, 같은 칸을 다른 창이 고쳤으면 덮지 않는다', async () => {
  const list = [ev('a', '김하늘 상담', 23, 780)], f = seat(list); await f.port.open(); const old = f.port.events()[0]; list[0].notes = '주문 40개'; f.stale.next = true;
  assert.equal((await f.port.put({ ...old, start: at(23, 900) }, { exact: true })).event.notes, '주문 40개'); list[0].start = at(24, 600); f.stale.next = true;
  assert.equal((await f.port.put({ id: 'a', start: at(23, 960) }, { exact: true })).code, 'STALE'); assert.equal(list[0].start, at(24, 600));
});
test('있던 메모는 자르지 않고, 고치면 우리가 더한 줄만 뺀다', async () => {
  const list = [{ ...ev('a', '김하늘 상담', 23, 780), notes: `선결제 완료 ${'가'.repeat(1900)}` }], f = await night(list), had = list[0].notes; await f.N.settle('김하늘 님이 할인 부탁하셨다'); assert.ok(list[0].notes.startsWith(had) && /할인/.test(list[0].notes));
  await f.N.settle('오늘은 맑았다', { said: '김하늘 님이 할인 부탁하셨다', did: f.S.did }); assert.equal(list[0].notes, had);
});
test('앞 약속을 못 치우면 새로 잡지 않고, 다시 하면 하나만 남는다', async () => {
  const f = await night(), said = '내일 오후 3시에 김하늘 님 상담'; await f.N.settle(said); const redo = { said, did: f.S.did }, drop = f.port.drop; f.port.drop = async () => ({ ok: false, code: 'STORAGE' });
  assert.equal((await f.N.settle('내일 오후 5시에 김하늘 님 상담', redo)).ok, false); assert.deepEqual(f.book(), ['12-23 오후 3시 김하늘 상담']); assert.equal(f.say(), said); assert.equal(f.tonight().length, 1);
  f.port.drop = drop; assert.equal((await f.N.settle('내일 오후 5시에 김하늘 님 상담', redo)).ok, true); assert.deepEqual(f.book(), ['12-23 오후 5시 김하늘 상담']);
});
test('앱이 고른 시각은 날만 옮겨도 여쭙고, 손님이 말하면 정해진다. 취소된 약속에는 답장을 보내지 않는다', async () => {
  const again = async f => { f.S.kept = f.tonight(); f.S.before = f.say(); f.S.did = []; }, f = await night(); await f.N.settle('김하늘 님 내일 상담'); assert.equal(f.tonight()[0].guess, true); await again(f);
  await f.N.settle('김하늘 님 상담을 모레로 옮겨 줘'); assert.equal(f.tonight()[0].guess, true); await again(f); await f.N.settle('김하늘 님 모레 오후 2시 상담'); assert.equal(f.tonight()[0].guess, false); await again(f);
  const r = await f.N.settle('김하늘 님 모레 예약 취소됐다'); assert.equal(r.left.title, '김하늘 상담'); assert.deepEqual(f.tonight(), []);
});
test('옮기자는 옛 날에 약속이 없으면 다른 날의 것을 끌어오지 않고 새로 잡았다고 알린다', async () => {
  const f = await night([ev('a', '김하늘 상담', 29, 900)]); await f.N.settle('김하늘 님 상담을 내일에서 모레로 옮겨 줘'); assert.deepEqual(f.book().length, 2); assert.equal(iso(f.S.did[0].anew), '2026-12-23');
});
test('녹음을 준비하다 어긋나면 켠 마이크를 끈다', async () => {
  for (const bad of ['AudioContext', 'MediaRecorder']) {
    let live = true; const boom = class { constructor() { throw Error(bad); } }, node = { connect() {} };
    const win = { navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() { live = false; } }] }) } }, MediaRecorder: boom, AudioContext: bad === 'AudioContext' ? boom : class { createAnalyser() { return {}; } createMediaStreamSource() { return node; } close() {} } };
    await assert.rejects(openMic(win)); assert.equal(live, false, bad);
  }
});
test('성을 빼고 부른 손님도 그 약속을 찾고, 성만 부른 분은 성까지 적는다', () => {
  const list = [ev('a', '이지은 상담', 23, 900)], one = read('지은 님 내일 3시에서 5시로 옮겨 줘', { today, names: ['이지은'] })[0]; assert.equal(oldOf(one, list).id, 'a'); assert.equal(twinOf(read('내일 지은 님 3시 상담', { today })[0], list).id, 'a');
  assert.equal(parts('김 사장님이 내일 오신대')[0][4], '김 사장님 방문');
});
/* 아래 글은 12-26에 진짜 받아쓰기(whisper.cpp 1.9.6, small-q5_1)가 적은 그대로다 */
test('받아 적은 글: 일정에 있는 이름으로 바로잡고, 모르는 이름은 들은 대로 둔다', () => {
  const names = ['한빛 유치원', '다온상점', '이지은', '김하늘'];
  assert.equal(heard('다운 상점 미팅 취소됐어.', names), '다온상점 미팅 취소됐어.');
  assert.equal(heard('한 및 유치원 배달을 내시로 옮겨줘.', names), '한빛 유치원 배달을 네 시로 옮겨줘.');
  assert.equal(heard('이지훈 님이 내일 말고 토요일 11시에 온대.', names), '이지은 님이 내일 말고 토요일 11시에 온대.');
  for (const t of ['내일 3시에 이지훈 님 상담 있어.', '내일 3시에 이지훈 님 상담 취소됐어.']) assert.equal(heard(t, [...names, '이지훈']), t);
  for (const t of ['내일 3시에 이지훈 님 상담 있어.', '하늘이 맑았다.', '내일 상점가에 간다.', '새한빛 유치원에서 전화가 왔다.']) assert.equal(heard(t, names), t);
  assert.equal(heard('다운상점 미팅 취소됐어.'), '다운상점 미팅 취소됐어.');
  /* 있던 약속을 두고 하는 말이면 두 소리까지 다른 이름도 그 이름이다. 새로 잡는 말이면 들은 대로 둔다 */
  assert.equal(heard('다음 상점 사장님이 금요일 말고 다음 주 화요일에 보제', names), '다온상점 사장님이 금요일 말고 다음 주 화요일에 보재');
  assert.equal(heard('내일 다음 상점 미팅 있어', names), '내일 다음 상점 미팅 있어');
});
test('받아 적은 글: 이어 말한 문장을 나누고, 소리가 같은 말끝과 시각을 바로잡는다', () => {
  const names = ['한빛 유치원', '다온상점', '이지은', '김하늘'], after = t => parts(heard(t, names), names);
  assert.deepEqual(after('다운상점 사장님이 금요일 말고 다음 주 화요일에 보제 단가는 좀 깎아달라 하고 오늘 진짜 힘들었다'), [['cal', '다온상점', '2026-12-29', '', '다온상점 미팅'], ['note', '다온상점', '', '', ''], ['day', '', '', '', '']]);
  assert.deepEqual(after('내일 2시에 치과 가야 해 밀가루 주문도 넣어야 하고'), [['cal', '', '2026-12-23', '오후 2시', '치과'], ['day', '', '', '', '']]);
  assert.deepEqual(after('김하늘 님 상담을 목요일 2시로 옮겨서 견과류 알러지가 있대'), [['cal', '김하늘', '2026-12-24', '오후 2시', '김하늘 상담'], ['note', '김하늘', '', '', '']]);
  assert.deepEqual(after('수요일 오후 내 시판에 이지은님 케이크 찾으러 온대. 초는 8개 넣어 달래.')[0], ['cal', '이지은', '2026-12-23', '오후 4시 30분', '이지은 찾아가기']);
  assert.deepEqual(after('김하늘 님 상담을 목요일 2시로 옮겨서 견과류 알러지 있대 오늘 힘들었어').map(p => p[0]), ['cal', 'note', 'day']);
  assert.equal(after('한빛 유치원 원장님이 다음 주 금요일로 미루제 인원도 20명으로 늘었대')[0][2], '2027-01-01');
  for (const t of ['내일 케이크를 만들어야 해서 일찍 나왔다', '손님이 있어 보여서 기다렸다', '오늘은 다 했다 하고 문을 닫았다', '내 시간이 없었다', '문을 닫아야 해', '오늘 차 한대 빌려야 해', '축하제 준비', '손님이 왔다 갔다 했다', '있다 없다 말이 많았다']) assert.equal(heard(t), t);
});
test('받아 적은 글: 다른 약속이나 물건을 바꾸는 말은 새 손님의 이름을 건드리지 않고, 비슷한 이름이 둘이면 가까운 쪽만 고른다', () => {
  const names = ['한빛 유치원', '다온상점', '이지은', '김하늘'];
  for (const t of ['다온상점 미팅 취소됐어 내일 3시에 이지훈 님 상담 있어', '내일 3시에 이지훈 님 상담 있어 한빛 유치원 배달은 취소됐어', '내일 이지훈 님이 딸기 대신 초코 케이크 찾으러 온대', '이지훈 님은 내일 4시에 견과류 말고 과일 넣은 케이크 찾으러 온대', '내일 한별 유치원 배달 있어', '이지훈 님이 과일 대신 초코 케이크를 찾으러 온대', '내일 3시 이지훈 님 상담 있어, 다온상점 미팅은 취소됐어']) { const s = heard(t, names); assert.ok(/이지훈|한별/.test(s) && !/이지은/.test(s), s); }
  for (const two of [['이지훈', '이지은'], ['이지은', '이지훈']]) assert.equal(heard('내일 3시 이지윤 님 상담을 5시로 옮겨 줘', two), '내일 3시 이지은 님 상담을 5시로 옮겨 줘');
  assert.equal(heard('내일 3시 다운 상점 미팅을 5시로 옮겨 줘', ['다온상점', '다온 상점']).replace(/ /g, ''), '내일3시다온상점미팅을5시로옮겨줘');
  /* 두 이름과 똑같이 가까우면 가릴 수 없으니 들은 대로 둔다 */
  assert.equal(heard('이지안 님 상담을 5시로 옮겨 줘', ['이지은', '이지완']), '이지안 님 상담을 5시로 옮겨 줘');
});
test('받아 적은 글: 정하지 않은 일과 바로 취소한 일을 약속으로 만들지 않는다', () => {
  const names = ['이지은', '김하늘'], cal = t => read(heard(t, names), { today, names }).filter(p => p.kind === 'cal').length;
  for (const t of ['내일 이지은 님 상담을 3시로 옮겨서 될지 모르겠어', '이지은 님 상담을 목요일로 미뤄서 괜찮을지 모르겠어', '내일 이지은 님 상담을 3시로 옮겨서 진행할 수 있을까?', '내일 3시에 상담 예약했다 취소했어', '목요일 2시에 병원 예약했다 바로 취소했어', '내일 11시에 상담 예약했다 취소됐어', '내일 3시 김하늘 님 상담 예약했어 못 간대', '내일 3시 김하늘 님 상담 예약했어 안 할 거래', '내일 이지은 님 상담을 3시로 옮겨서 만날 수도 있대', '내일 3시에 상담을 하재 근데 아직 미정이야', '내일 3시에 이지은 님이 오신대요 확정은 아니래요']) assert.equal(cal(t), 0, t);
  for (const t of ['내일 이지은 님 상담을 3시로 옮겼어', '이지은 님 상담을 목요일 2시로 옮겨서 견과류 알러지가 있대', '내일 3시에 상담 예약했다', '내일 3시에 상담 예약했다 오늘은 힘들었어']) assert.equal(cal(t), 1, t);
  assert.equal(heard('내일 2시에 치과 예약했어 못 가면 어떡하지'), '내일 2시에 치과 예약했어. 못 가면 어떡하지');
});
test('사장님 본인이나 식구의 알러지는 앞 손님에게 붙지 않는다', () => {
  const who = t => read('내일 3시 이지은 님 상담 있어. ' + t, { today, names: ['이지은'] }).filter(p => p.kind === 'note').length;
  for (const t of ['나는 꽃가루 알러지가 있어.', '저는 우유 알러지가 있어요.', '우리 아이는 계란 알러지가 있어.', '우리 직원은 복숭아 알러지가 있어.']) assert.equal(who(t), 0, t);
  for (const t of ['다른 손님은 견과류 알러지가 있대.', '다음 손님은 우유 알러지가 있어.', '다른 분은 땅콩 알러지가 있대.']) assert.equal(who(t), 0, t);
  for (const t of ['견과류 알러지가 있대.', '이지은 님은 우유 알러지가 있대.', '이지은 님이 우리 직원한테 알레르기가 있다고 말했대.', '우리 직원이 이지은 님의 견과류 알레르기를 알려 줬어.', '나도 몰랐는데 견과류 알러지가 있대.']) assert.equal(who(t), 1, t);
});
test('답장: 알러지가 없다는 말에는 챙기겠다고 쓰지 않는다', () => {
  const says = note => /알레르기도 꼭/.test(letter({ who: '이지은', title: '이지은 상담', start: at(23, 900), note }));
  for (const t of ['우유 알러지 없대', '알러지가 전혀 없대', '음식 알러지 없이 다 드신대', '계란 알러지가 아니래', '알러지 있냐고 물었더니 없대']) assert.equal(says(t), false, t);
  for (const t of ['우유 알러지가 있대', '우유 알러지는 없고 견과류 알러지가 있대', '알러지가 있어서 우유 없이 해 달래']) assert.equal(says(t), true, t);
});
test('창구: 받아 적은 글은 일정의 이름으로 다듬어 건넨다', async () => {
  const d = desk([ev('a', '다온상점 미팅', 25, 840)]), moon = { open: async () => ({ ok: true, today: '2026-12-22', days: [], letters: [], tonight: [], mic: true }) }; let r = { ok: true, text: '다운 상점 미팅 취소됐어' };
  const port = createMoonPort({ moon: { ...moon, hear: async () => r }, chief: { agenda: d.agenda }, copy: async () => true, now: () => at(22, 1170) }); await port.open();
  assert.deepEqual(await port.hear(new ArrayBuffer(2)), { ok: true, text: '다온상점 미팅 취소됐어' }); r = { ok: false, code: 'VOICE_EMPTY' }; assert.deepEqual(await port.hear(new ArrayBuffer(2)), r);
});
test('받아쓰기 파일을 다 받으면 받아 적는 중이라고 바꿔 알린다', () => {
  const lines = []; let was = '';
  for (const s of [{ state: 'ready', percent: 0 }, { state: 'getting', percent: 0 }, { state: 'getting', percent: 99 }, { state: 'writing', percent: 99 }, { state: 'writing', percent: 99 }, { state: 'idle', percent: 0 }]) { const w = waiting(s, was); if (w) { was = s.state; lines.push([w.words?.flat().join('') ?? '', w.act]); } }
  assert.deepEqual(lines, [['처음 한 번만 받아쓰기를 준비하고 있어요.', '0%'], ['', '99%'], ['받아 적고 있어요.', '']]);
  assert.equal(waiting({ state: 'writing', percent: 0 }, ''), null);    // 이미 받아 둔 뒤에는 처음 글 그대로다
});
/* 2026-12-26 다른 눈의 검수: 「김대표 만나기로 했어」가 「김대표」로만 적혀 무슨 약속인지 알 수 없고, 상담 준비도 붙지 않았다 */
test('만나기로 한 말은 누구를 만나는지 읽히는 이름이 된다. 일로 만나는 분은 미팅, 나머지는 만나기다', () => {
  const title = say => read(say, { today: new Date(2027, 0, 13, 20, 0) }).find(p => p.kind === 'cal')?.title;
  assert.deepEqual(['내일 두 시에 김대표 만나기로 했어', '내일 두 시에 김 대표님 만나기로 했어', '내일 네 시에 인테리어 업체랑 만나기로 했어', '내일 네 시에 거래처 만나', '내일 열 시에 세무사 만나기', '김대표가 내일 두 시에 보재', '김대표가 내일 두 시에 만나재', '내일 열한 시에 은행 담당자 만나기로 했어', '김대표한테 내일 두 시에 만나자고 했어', '김대표님이 내일 두 시에 보자고 하셨어', '김대표랑 내일 두 시에 보기로 했어', '내일 두 시에 김대표 만날 예정이야'].map(title),
    ['김대표 미팅', '김 대표님 미팅', '인테리어 업체 미팅', '거래처 미팅', '세무사 미팅', '김대표 미팅', '김대표 미팅', '은행 담당자 미팅', '김대표 미팅', '김대표님 미팅', '김대표 미팅', '김대표 미팅']);
  assert.deepEqual(['내일 저녁 일곱 시에 친구 만나기로 했어', '내일 두 시에 민수랑 만나', '내일 세 시에 강남역에서 만나기로 했어', '모레 두 시에 사촌 언니 만나서 밥 먹기로 했어', '내일 세 시에 형 만나기로 했어', '내일 두 시에 유진이 만나기로 했어', '내일 두 시에 사진작가 만나기로 했어', '내일 두 시에 예비신랑 만나기로 했어', '내일 세 시에 형이랑 만나', '친구랑 내일 일곱 시에 보기로 했어'].map(title),
    ['친구 만나기', '민수 만나기', '강남역에서 만나기', '사촌 언니 만나기', '형 만나기', '유진 만나기', '사진작가 만나기', '예비신랑 만나기', '형 만나기', '친구 만나기']);
  assert.deepEqual(['내일 두 시에 만나기로 했어', '다음 주 화요일에 한번 보자고 하네', '금요일 세 시에 다온상점 사장님 만나기로 했어', '내일 두 시에 거래처랑 미팅', '내일 두 시에 영화 보기로 했어', '친구가 내일 일곱 시에 불꽃놀이 보재', '친구가 내일 일곱 시에 영화를 보재'].map(title), ['미팅', '미팅', '다온상점 미팅', '거래처랑 미팅', '영화', '친구가 불꽃놀이', '친구가 영화를']);
  // 이름 앞에 다른 말이 끼거나 이름을 뒤에 말해도, 일로 부르는 이름이 든 업체여도, 「만난다」로 맺어도 만나는 분의 이름이 남는다
  assert.deepEqual(['내일 두 시에 잠깐 김대표 만나기로 했어', '내일 두 시에 다시 거래처 만나기로 했어', '김대표가 내일 두 시에 잠깐 보재', '내일 두 시에 만나기로 했어 김대표랑', '금요일 세 시에 만나기로 했어 인테리어 업체랑', '내일 두 시에 만나서 김대표랑 점심 먹기로 했어', '내일 두 시에 납품 업체랑 만나기로 했어', '내일 두 시에 촬영 실장 만나기로 했어', '내일 두 시에 김대표 만난다', '내일 두 시에 거래처 만납니다'].map(title),
    ['김대표 미팅', '거래처 미팅', '김대표 미팅', '김대표 미팅', '인테리어 업체 미팅', '김대표 미팅', '납품 업체 미팅', '촬영 실장 미팅', '김대표 미팅', '거래처 미팅']);
  assert.deepEqual(['내일 두 시에 잠깐 민수 만나기로 했어', '내일 두 시에 같이 일하는 언니 만나기로 했어', '내일 두 시에 만나기로 했어 민수랑', '내일 두 시에 만나서 밥이랑 술 먹기로 했어', '내일 두 시에 김대표 만나서 계약하기로 했어', '내일 두 시에 배달 기사 만나기로 했어'].map(title), ['민수 만나기', '일하는 언니 만나기', '민수 만나기', '미팅', '김대표 만나서 계약', '배달 기사']);
  // 옮기거나 바꿨다는 말 뒤에 붙인 이름도 남는다. 이름이 지워지면 그날의 다른 미팅이 대신 옮겨진다
  assert.deepEqual(['내일 만나기로 한 거 네 시로 옮겼어 김대표랑', '내일 만나기로 한 거 네 시로 바꿨어 거래처와.', '내일 만나기로 한 거 네 시로 미뤘어 김대표하고', '내일 두 시에 만날 거야 김대표랑', '내일 만나기로 한 거 네 시로 옮겼어'].map(title), ['김대표 미팅', '거래처 미팅', '김대표 미팅', '김대표 미팅', '미팅']);
  // 「김대표 미팅」에서 이름을 배워, 나중에 하신 말을 그 약속으로 알아듣는다
  assert.deepEqual(namesOf([{ title: '김대표 미팅' }, { title: '친구 만나기' }]), ['김대표']);
});
