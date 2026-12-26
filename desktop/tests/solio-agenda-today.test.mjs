// 「오늘」의 일정 카드에서 바로 답하기(2026-12-26). 진짜 일정 본체(src/solio-agenda.cjs)와 진짜 조정기 둘(renderer/orb-face/ops-agenda.mjs, renderer/solio-today-list-ctl.mjs)을 이어,
// 카드의 단추가 일정에 적히고 줄이 걷히며 되돌리면 돌아오는 것까지 본다. 이름은 모두 지어낸 것이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAgenda } from '../src/solio-agenda.cjs';
import { wallTime } from '../src/solio-agenda-clock.cjs';
import { installOpsAgenda } from '../renderer/orb-face/ops-agenda.mjs';
import { createTodayListCtl } from '../renderer/solio-today-list-ctl.mjs';
import { COPY_GUARD_MS } from '../renderer/solio-today-list.mjs';

const zone = 'Asia/Seoul', on = (d, h) => wallTime(d, h, zone);
async function rig(t, more = [], from = ['2027-01-13', '10:00']) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-agenda-today-')), kept = new Map();
  const h = { now: on(...from), broken: false, busy: 0, copied: [], finished: [], passed: 0, scene: null };
  const service = createAgenda({ userData, zone, now: () => h.now, safeStorage: { isEncryptionAvailable: () => true, encryptString: v => Buffer.from(v), decryptString: v => v.toString() },
    getAuthState: () => ({ signedIn: true, account: { synk_user_id: 'alice' }, sessionGeneration: 1 }) });
  t.after(() => { service.close(); fs.rmSync(userData, { recursive: true, force: true }); });
  /* 다른 자리(저녁달, 일정 방)가 막 다른 약속을 적은 순간 */
  const elsewhere = async () => { const l = await service.invoke({ action: 'list', compartment: 'company' }); await service.invoke({ action: 'save', compartment: 'company', session: l.session, revision: l.revision, title: '크림 발주', start: on('2027-01-20', '09:00'), minutes: 60, before: 0, after: 0, notes: '' }); };
  const agenda = async v => { if (h.broken) return { ok: false, code: 'STORAGE' }; if (h.busy && ['step', 'result'].includes(v.action)) { h.busy -= 1; await elsewhere(); } return service.invoke(v); };
  const core = { options: { solioChief: { agenda } }, setTimer: (f, ms) => setTimeout(f, ms), machine: { read: () => ({ accountKey: 'a1' }) },
    memberShown: () => true, clientMode: () => 'app', space: 'solio', disposed: false, sol: { account: 'a1' }, view: { copyText: async x => h.copied.push(x) > 0 }, render: () => h.draw?.() };
  installOpsAgenda(core);
  const ctl = createTodayListCtl({ now: () => h.now, store: { get: k => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); return true; } }, setTimer: () => 0, clearTimer() {}, account: () => 'a1', render: () => h.draw(),
    run: { agenda: (p, still) => core.agendaAct(p, still), finished: x => { h.finished.push(x.how); }, passed: () => { h.passed += 1; }, undone() {} } });
  h.draw = () => (h.scene = ctl.scene({ queue: { queue: [], later: [], agenda: core.agendaRows, state: 'ready' }, now: h.now }));
  h.rows = () => { h.draw(); return h.scene.bands.now.rows.map(r => r.title); };
  h.until = async (f, why) => { for (let i = 0; i < 600; i++) { if (f()) return; await new Promise(r => setTimeout(r, 5)); } assert.fail(`${why}: ${JSON.stringify([h.rows(), h.scene.toast, h.scene.detail?.note])}`); };
  h.go = async (d, time) => { h.now = on(d, time); core.agendaStatus = 'idle'; core.requestAgendaToday?.(true); core.refreshAgendaToday(); await new Promise(r => setTimeout(r, 30)); await h.until(() => core.agendaStatus === 'ready', '일정 읽기'); };
  h.press = id => { h.draw(); const a = h.scene.detail.acts.find(x => x.id.endsWith(':' + id)); assert.ok(a, id + ' 단추가 없다'); assert.equal(ctl.handle({ act: 'c', id: 'act:' + a.id }), true); };
  h.undo = () => ctl.handle({ act: 'c', id: 'undo' });
  h.off = () => { h.draw(); return ctl.tally('a1').off; };
  h.pick = title => { h.draw(); ctl.select(h.scene.bands.now.rows.find(r => r.title === title).id); h.draw(); };
  h.event = async () => (await service.invoke({ action: 'list', compartment: 'company' })).events.find(e => e.title === '다온상점 미팅');
  for (const [title, d, time] of [...more, ['다온상점 미팅', '2027-01-14', '15:00']]) {
    const l = await service.invoke({ action: 'list', compartment: 'company' });
    const s = await service.invoke({ action: 'save', compartment: 'company', session: l.session, revision: l.revision, title, start: on(d, time), minutes: 60, before: 0, after: 0, notes: '' });
    assert.equal(s.ok, true, JSON.stringify(s));
  }
  return h;
}

test('준비는 「챙겼어요」 한 번으로 일정에 적히고 다음 준비가 선다. 되돌리면 앞 준비로 돌아온다', async t => {
  const h = await rig(t);
  await h.go('2027-01-13', '10:30');
  assert.deepEqual(h.rows(), ['다온상점 미팅 준비하기']);
  assert.equal(h.scene.detail.lead, '내일 오후 3시 약속입니다. 오늘 상담 내용을 정리해 두면 됩니다.');
  h.press('ready');
  await h.until(() => /제안과 견적/.test(h.scene.detail?.lead), '다음 준비');
  assert.deepEqual([h.scene.toast, h.finished, (await h.event()).steps.map(x => x.done)], [{ text: '챙긴 것으로 적었습니다.', undo: true }, [''], [true, false, false]]);
  assert.equal(h.undo(), true);
  await h.until(() => /상담 내용/.test(h.scene.detail?.lead), '되돌린 준비');
  assert.deepEqual((await h.event()).steps.map(x => x.done), [false, false, false]);
  h.busy = 1; h.press('ready');
  await h.until(() => /제안과 견적/.test(h.scene.detail?.lead), '누르는 순간 다른 약속이 적혀도 한 번 더 읽어 적는다');
  assert.deepEqual((await h.event()).steps.map(x => x.done), [true, false, false]);
});

test('끝난 미팅은 카드에서 답한다. 자료를 보내기로 했으면 보낼 글이 서고, 복사하고 보냈다고 하면 끝난다', async t => {
  const h = await rig(t);
  await h.go('2027-01-14', '16:30');
  assert.deepEqual([h.rows(), h.scene.detail.lead], [['다온상점 미팅 결과 적기'], '오늘 오후 3시 약속이었습니다. 어떻게 끝났나요?']);
  h.press('asked');
  await h.until(() => h.rows().includes('다온상점 미팅 자료 보내기'), '보낼 글');
  assert.match(h.scene.detail.draft.text, /^안녕하세요\. 1월 14일 미팅에서 요청하신 자료를 전달드립니다\./);
  h.press('copy');
  await h.until(() => /복사했습니다/.test(JSON.stringify(h.scene.detail)), '복사');
  assert.equal(h.copied[0], h.scene.detail.draft.text);
  h.now += COPY_GUARD_MS + 1; h.draw();
  assert.equal(h.scene.detail.acts.find(a => a.go).label, '보냈어요');
  h.press('sent');
  await h.until(() => !h.rows().length, '끝난 뒤');
  assert.deepEqual([h.finished, (await h.event()).result], [['', 'sent'], 'completed']);
  assert.equal(h.undo(), true);
  await h.until(() => h.rows().includes('다온상점 미팅 자료 보내기'), '되돌린 뒤');
  assert.equal((await h.event()).result, 'requested');
});

test('거절하신 것은 기뻐하지 않고 조용히 넘어가며 되돌릴 수 있다. 적지 못했으면 줄은 그대로 남아 까닭을 말한다', async t => {
  const h = await rig(t);
  await h.go('2027-01-14', '16:30');
  h.broken = true; h.press('done');
  await h.until(() => /일정에 적지 못했습니다/.test(JSON.stringify(h.scene.detail)), '적지 못한 까닭');
  assert.deepEqual([h.rows(), (await h.event()).result], [['다온상점 미팅 결과 적기'], 'pending']);
  h.broken = false;
  h.press('no');
  await h.until(() => !h.rows().length, '거절 뒤');
  const e = await h.event();
  assert.deepEqual([h.finished, h.passed, e.declined, e.result], [[], 1, true, 'declined']);
  assert.equal(h.undo(), true);
  await h.until(() => h.rows().length === 1, '되돌린 뒤');
  assert.deepEqual([(await h.event()).declined, h.rows()], [false, ['다온상점 미팅 결과 적기']]);
});
test('넘긴 카드는 자리를 차지하지 않아 뒤에 있던 일이 이어서 서고, 확인한 약속은 넘긴 일로 세지 않는다', async t => {
  const h = await rig(t, [['가온 상담', '2027-01-12', '10:00'], ['나래 미팅', '2027-01-12', '14:00'], ['크림 발주', '2027-01-13', '17:00']], ['2027-01-11', '09:00']);
  await h.go('2027-01-13', '10:00');
  assert.deepEqual(h.rows(), ['크림 발주', '나래 미팅 결과 적기', '가온 상담 결과 적기']);
  h.press('seen'); assert.equal(h.off(), 0);
  assert.deepEqual(h.rows(), ['나래 미팅 결과 적기', '가온 상담 결과 적기', '다온상점 미팅 준비하기']);
  h.press('skip'); h.press('skip'); assert.equal(h.off(), 2);
  assert.deepEqual(h.rows(), ['다온상점 미팅 준비하기']);
});

test('목록에서 답을 되돌리면 그 줄이 다시 펼쳐진다', async t => {
  for (const id of ['done', 'no']) {
    const h = await rig(t, [['가온 상담', '2027-01-14', '10:00']]);
    await h.go('2027-01-14', '11:30');
    h.pick('가온 상담 결과 적기'); h.press(id);
    await h.until(() => h.rows().length === 1, '끝냄');
    assert.equal(h.undo(), true);
    await h.until(() => h.rows().length === 2, '되돌림');
    assert.equal(h.scene.detail.head, '가온 상담 결과 적기', id);
  }
});
