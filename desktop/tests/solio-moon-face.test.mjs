/* 저녁달의 화면 셈(2026-12-25): 한 말을 나누는 규칙, 약속을 앉히는 창구, 답장 글. 이름은 모두 지어낸 것이다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { read, oldOf, freeOn, letter, clock, josa, call, atOf, iso, minuteOf } from '../renderer/solio-moon/read.mjs';
import { createMoonPort } from '../renderer/solio-moon/host.mjs';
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
  assert.equal(josa('서울', '으로', '로'), '서울로'); assert.equal(josa('미팅', '이', '가'), '미팅이'); assert.equal(call('한빛 유치원'), '한빛 유치원');
});
test('달의 결: 말한 만큼만 새겨지고, 빈 글은 곧은 선이다', () => {
  const flat = cut(syllables(''), 0).row; assert.equal(flat.length, WIDE); assert.ok(flat.every(v => v === 128));
  const a = carve('오늘 좋았다', 0), b = carve('오늘 좋았다. 손님이 많았고 케이크가 다 나갔다', 0); assert.ok(a.row.some(v => v !== 128)); assert.ok(b.len > a.len);
});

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
  assert.equal((await f.port.put({ title: '어제 일', start: at(21, 600) }, { exact: true })).code, 'PAST'); assert.equal((await f.port.put({ title: '오늘 아침 일', start: at(22, 540) })).ok, true, '오늘이면 남은 빈 시각에 앉힌다');
  await f.port.drop('a'); assert.ok(!f.port.events().some(e => e.id === 'a')); await f.port.back('a'); assert.ok(f.port.events().some(e => e.id === 'a'));
});
test('창구: 마이크가 막히면 까닭을, 복사가 안 되면 안 됐다고 답한다', async () => {
  const f = seat([]); assert.deepEqual(await f.port.listen(), { ok: false, code: 'MIC_OFF' }); assert.equal((await f.port.copy('글')).ok, true); assert.equal((await f.port.copy('')).ok, false);
});
