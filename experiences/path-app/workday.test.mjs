import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CLAIM_KEY, accountGone, createWorkdayController } from './workday-app.mjs';
import { CHECK_URL, WORKDAY_PHOTOS, WORKDAY_TRACKS } from './workday-ui.mjs';
import { TRACK_IDS } from './career-ladder.mjs';
import { HANDOFF_KEY, HANDOFF_MS, KEEP_LIMITS, makeHandoff, readWorkdayDocument } from '../path-vr/workday/engine/record-shape.mjs';
import { SAMPLE_RECORD } from '../path-vr/workday/sample-record.mjs';

// PATH 「일터 체험 기록」: 남기기 · 다시 보기 · 확인 주소. 설계 experiences/path-vr/workday/docs/계정기록_설계.md.
const NOW = Date.parse('2026-12-04T03:00:00.000Z'), DAY = 86400000;
const FORM = { name: '', hard: '', decision: '', reasons: {}, ladder: {} };
const note = (record = SAMPLE_RECORD, at = NOW) => JSON.stringify(makeHandoff({ record, form: FORM }, at));
const turn = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((resolve) => setImmediate(resolve)); };
const fault = (code) => Object.assign(new Error(code), { code });

/** 배포된 서버(SYNK-talk synk-path-workday.js)의 답 꼴만 따르는 작은 흉내. 계정마다 따로 남는다. */
function makeServer() {
  const rows = new Map(), asked = [];
  let count = 0, refuse = null, gate = null;
  return {
    asked, rows,
    refuseNext(code) { refuse = code; },
    /** 다음 물음 하나의 답만 늦춘다. action을 주면 그 동작의 답만. */
    hold(action = '') { let open; gate = { action, done: new Promise((resolve) => { open = resolve; }) }; return open; },
    async handle(body, owner) {
      asked.push(JSON.parse(JSON.stringify({ owner, ...body })));
      const wait = gate && (!gate.action || gate.action === body.action) ? gate.done : null;
      if (wait) gate = null;
      const reply = answer(body, owner);
      if (wait) await wait;
      return reply;
    },
  };
  function answer(body, owner) {
    const row = rows.get(owner) || { doc: null, shares: [] };
    rows.set(owner, row);
    const reply = (extra = {}) => structuredClone({ ok: true, state: readWorkdayDocument(row.doc), shares: row.shares, ...extra });
    if (refuse) { const code = refuse; refuse = null; throw fault(code); }
    if (body.action === 'workday_keep') {
      if (!row.doc && !body.consent) throw fault('WORKDAY_CONSENT_REQUIRED');
      const record = structuredClone(body.record), twin = row.doc?.records.find((entry) => entry.id === record.serial);
      if (twin && !body.as_new) { if (JSON.stringify(twin.record) !== JSON.stringify(record)) throw fault('WORKDAY_RECORD_EXISTS'); return reply({ kept: { id: twin.id } }); }
      if (body.as_new) record.serial = 'PW-20261204-NEWAAA';
      row.doc ||= { v: 1, consent: { ...body.consent, at: new Date(NOW).toISOString() }, records: [] };
      row.doc.records.push({ id: record.serial, keptAt: new Date(NOW).toISOString(), ref: String(++count).padStart(32, '0'), record });
      return reply({ kept: { id: record.serial } });
    }
    if (body.action === 'workday_remove_all') { row.doc = null; row.shares = []; }
    if (body.action === 'workday_remove') { row.doc.records = row.doc.records.filter((entry) => entry.id !== body.record_id); row.shares = row.shares.filter((item) => item.recordId !== body.record_id); if (!row.doc.records.length) row.doc = null; }
    if (body.action === 'workday_share_on') row.shares = [...row.shares.filter((item) => item.recordId !== body.record_id), { recordId: body.record_id, code: 'H4NW8C2K7MQX', until: new Date(NOW + body.days * DAY).toISOString() }];
    if (body.action === 'workday_share_off') row.shares = row.shares.filter((item) => item.recordId !== body.record_id);
    return reply();
  }
}

/**
 * 앱과 같은 차례(맞추기 → 갈 쪽 정하기 → 그리기)로 조정자를 돌린다. tab을 이어 주면 같은 탭에서 앱을 다시 연 것이다.
 * checking: 로그인하지 않은 채 계정을 확인하는 중('restoring')이거나 확인하지 못한 상태('error'). 로그아웃인지는 앱과 같이 accountGone이 가른다:
 *   확인하는 중과 잠깐 끊긴 연결(accountError의 retryable)은 로그아웃이 아니고, 계정 엔진이 저장된 로그인을 지운 오류는 로그아웃이다.
 */
function make({ left = note(), owner = 'a', open = true, server = makeServer(), tab = new Map(left ? [[HANDOFF_KEY, left]] : []) } = {}) {
  const app = { server, tab, page: 'today', lang: 'ko', now: NOW, owner, yes: true, said: [], copied: [], files: [], ladders: [], statusAsked: 0, drawn: 0 };
  const status = () => ({ signedIn: Boolean(app.owner), accountId: app.owner, accountStatus: app.owner ? 'signed-in' : app.checking || 'signed-out', accountError: app.owner ? null : app.accountError || null });
  const render = () => { app.drawn++; ctl.sync(); const place = ctl.place(app.page); if (place !== app.page) app.page = place || 'today'; };
  const go = (page) => { if (app.page !== page) ctl.leave(app.page); app.page = page; render(); };
  const ctl = createWorkdayController({
    root: { querySelector: () => null, addEventListener() {} },
    storage: { getItem: (key) => tab.get(key) ?? null, setItem: (key, value) => tab.set(key, value), removeItem: (key) => tab.delete(key) },
    session: {
      status,
      workday: (body) => server.handle(body, app.owner), workdayStatus: async () => { app.statusAsked++; return open; }, retry: async () => {},
    },
    render, go,
    say: (text) => app.said.push(text), page: () => app.page, lang: () => app.lang, confirm: () => app.yes, now: () => app.now, signedOut: () => accountGone(status()),
    signOut: async () => { render(); await (app.slowOut || turn(1)); if (app.stays) return; app.owner = null; render(); },
    copy: async (text) => { app.copied.push(text); }, openLadder: (track) => app.ladders.push(track),
    file: async (record, options) => ({ record, options }), save: (file) => app.files.push(file),
  });
  const pick = (action, value, checked = true) => ctl.change({ id: '', value, checked, dataset: { action } });
  return Object.assign(app, { ctl, render, go, pick, actions: ctl.actions, sent: (action) => server.asked.filter((body) => body.action === action) });
}
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const enabled = (html, id) => { const tag = html.match(new RegExp(`<button[^>]* id="${id}"[^>]*>`))?.[0]; assert.ok(tag, id + ' is on the page'); return !tag.includes(' disabled'); };

test('일터 사진은 일터 체험 쪽이 쓰는 사진과 같고, 이어지는 비자 길은 「일자리까지 남은 칸」에 있다', () => {
  const { jobs } = JSON.parse(readFileSync(new URL('../path-vr/workday/jobs/index.json', import.meta.url), 'utf8'));
  assert.deepEqual(WORKDAY_PHOTOS, Object.fromEntries(jobs.map((job) => [job.id, job.poster])));
  for (const [job, track] of Object.entries(WORKDAY_TRACKS)) { assert.ok(jobs.some((entry) => entry.id === job)); assert.ok(TRACK_IDS.includes(track)); }
});

test('처음 남기기: 로그인 전에는 로그인부터, 로그인하면 나이를 고른 뒤에만 동의와 함께 한 번 보낸다', async () => {
  const app = make({ owner: null });
  app.render();
  assert.equal(app.page, 'wdKeep', '넘어온 기록이 있으면 남기기 쪽이 먼저다');
  assert.match(text(app.ctl.keepPage()), /로그인하고 남기기/);
  assert.equal(app.server.asked.length, 0, '로그인 전에는 서버에 아무것도 묻지 않는다');
  app.owner = 'a'; app.render(); await turn();
  assert.equal(enabled(app.ctl.keepPage(), 'wd-keep'), false);
  // 어느 계정에 남는지는 단추 위에, 계정 바꾸기는 남기기 바로 옆의 둘째 단추다.
  const asks = app.ctl.keepPage();
  assert.match(asks, /id="wd-who"[\s\S]*<div class="wd-acts"><button[^>]* id="wd-keep"[^>]*>[^<]*<\/button><button type="button" class="wd-btn line" id="wd-switch"/);
  assert.match(asks, /id="wd-keep"[^>]* aria-describedby="wd-who wd-why"/);
  app.pick('wdAge', 'under14');
  assert.equal(enabled(app.ctl.keepPage(), 'wd-keep'), false); assert.match(text(app.ctl.keepPage()), /만 14세 미만은 계정에 남길 수 없어요/);
  app.pick('wdAge', 'teen');
  assert.equal(enabled(app.ctl.keepPage(), 'wd-keep'), false, '보호자 확인 전에는 남기지 않는다');
  app.pick('wdGuardian', '', true);
  assert.equal(enabled(app.ctl.keepPage(), 'wd-keep'), true);
  await app.actions.wdKeep(); await turn();
  assert.deepEqual(app.sent('workday_keep'), [{ owner: 'a', action: 'workday_keep', record: JSON.parse(JSON.stringify(SAMPLE_RECORD)), consent: { v: 1, age: 'teen', guardian: true, lang: 'ko' } }]);
  assert.equal(app.page, 'workday'); assert.equal(app.tab.has(HANDOFF_KEY), false, '남긴 뒤에는 이 탭의 쪽지를 지운다');
  assert.match(text(app.ctl.recordsPage()), /내 계정에 남겼어요.*1장을 남겼어요.*요양보호사의 하루/);
  assert.match(text(app.ctl.cardHtml()), /일터 체험 기록 1장/); assert.match(text(app.ctl.settingsHtml()), /모두 지우기/);
});

test('두 번째부터는 나이를 다시 묻지 않고 동의를 보내지 않는다. 같은 번호에 다른 내용이면 새 기록으로 남길지 묻는다', async () => {
  const server = makeServer(), first = make({ server });
  first.render(); await turn(); first.pick('wdAge', 'adult'); await first.actions.wdKeep();
  const app = make({ server, left: note({ ...SAMPLE_RECORD, reflection: { ...SAMPLE_RECORD.reflection, hard: '다시 적은 글' } }) });
  app.render(); await turn();
  const page = app.ctl.keepPage();
  assert.doesNotMatch(page, /wd-age/); assert.match(text(page), /지금까지 1장을 남겼어요/); assert.equal(enabled(page, 'wd-keep'), true);
  await app.actions.wdKeep();
  assert.match(app.ctl.keepPage(), /<dialog[^>]* id="wd-twin"/); assert.equal(app.tab.has(HANDOFF_KEY), true, '물음 앞에서는 쪽지가 남아 있다');
  await app.actions.wdKeepNew(); await turn();
  const last = app.sent('workday_keep').at(-1);
  assert.equal(last.as_new, true); assert.equal(Object.hasOwn(last, 'consent'), false);
  assert.match(text(app.ctl.recordsPage()), /2장을 남겼어요/);
});

test('60분이 지난 쪽지는 보내지 않고 다시 누를 곳을 알려 준다', async () => {
  const late = make({ left: note(SAMPLE_RECORD, NOW - HANDOFF_MS - 1) });
  late.render(); await turn();
  assert.equal(late.page, 'wdKeep'); assert.match(late.ctl.keepPage(), /play\.html\?job=care-home/); assert.equal(late.tab.has(HANDOFF_KEY), false);
  const app = make(); app.render(); await turn(); app.pick('wdAge', 'adult'); app.now = NOW + HANDOFF_MS + 1;
  await app.actions.wdKeep();
  assert.equal(app.sent('workday_keep').length, 0, '쪽을 열어 둔 사이에 지나도 보내지 않는다'); assert.match(text(app.ctl.keepPage()), /시간이 지나/);
  const open = make(); open.render(); await turn();
  assert.match(open.ctl.keepPage(), new RegExp(SAMPLE_RECORD.name));
  open.now = NOW + HANDOFF_MS + 1; open.render();
  assert.match(text(open.ctl.keepPage()), /시간이 지나/); assert.equal(open.tab.size, 0, '누르지 않아도 그릴 때 이름이 든 기록을 걷는다');
});

test('이 탭에서 이미 치워진 쪽지는 시간이 지났다고 하지 않는다', async () => {
  const app = make(); app.render(); await turn(); app.pick('wdAge', 'adult');
  // 일터 체험으로 돌아갔다가 뒤로 가기로 되살아난 남기기 쪽: 쪽지는 일터 체험 쪽이 이미 가져갔다.
  app.tab.delete(HANDOFF_KEY);
  await app.actions.wdKeep();
  assert.equal(app.sent('workday_keep').length, 0);
  assert.doesNotMatch(text(app.ctl.keepPage()), /시간이 지나/); assert.match(text(app.ctl.keepPage()), /이 탭에 없어요.*「나」/);
});

test('뒤로 가기로 되살아난 남기기 쪽에서는 보이는 기록만 보낸다: 그사이 새 기록이 왔으면 그것으로 바꿔 보이고 다시 누르게 한다', async () => {
  const app = make(); app.render(); await turn(); app.pick('wdAge', 'adult');
  // 남기지 않고 돌아가 일터 체험에서 이름을 고쳐 다시 넘긴 뒤, 뒤로 가기로 앞의 남기기 쪽이 되살아났다.
  app.now = NOW + 120000; app.tab.set(HANDOFF_KEY, note({ ...SAMPLE_RECORD, name: '레 반 안' }, NOW + 60000));
  await app.actions.wdKeep();
  assert.equal(app.sent('workday_keep').length, 0, '보이던 것과 다른 기록은 보내지 않는다');
  const page = text(app.ctl.keepPage());
  assert.match(page, /레 반 안/); assert.doesNotMatch(page, /응우옌 티 마이/); assert.match(page, /더 새로 넘긴 기록/);
  await app.actions.wdKeep();
  assert.deepEqual(app.sent('workday_keep').map((body) => body.record.name), ['레 반 안']);
});

test('계정을 확인하는 중이거나 연결이 끊겨 확인하지 못한 동안에는 쪽지를 두고 로그인을 준다. 서버가 로그인을 취소했으면 로그아웃처럼 지운다', async () => {
  const app = make(); app.render(); await turn();
  // 같은 탭을 다시 열었다: 저장된 로그인을 확인하는 중이다.
  app.owner = null; app.checking = 'restoring'; app.render();
  assert.equal(app.page, 'wdKeep'); assert.equal(app.tab.has(HANDOFF_KEY), true, '확인하는 중에는 지우지 않는다');
  assert.match(text(app.ctl.keepPage()), /계정을 확인하고 있어요/);
  app.checking = 'error'; app.accountError = { code: 'NETWORK', retryable: true }; app.render();
  assert.equal(app.tab.has(HANDOFF_KEY), true, '연결이 끊겨 확인하지 못한 것은 로그아웃이 아니다(계정 엔진이 로그인을 남겨 둔다)');
  const lost = app.ctl.keepPage();
  assert.match(text(lost), /계정을 확인하지 못했어요.*로그인하고 남기기/); assert.match(lost, /id="wd-signin" data-action="accountSignIn"/); assert.doesNotMatch(lost, /wd-retry/);
  // 같은 계정으로 다시 들어오면 이어서 남긴다.
  app.checking = null; app.accountError = null; app.owner = 'a'; app.render(); await turn(); app.pick('wdAge', 'adult'); await app.actions.wdKeep();
  assert.equal(app.server.rows.get('a').doc.records.length, 1);
  // 확인이 끝나 로그아웃으로 판명되면 그때 지운다.
  const out = make(); out.render(); await turn();
  out.owner = null; out.checking = 'error'; out.accountError = { code: 'NETWORK', retryable: true }; out.render();
  assert.equal(out.tab.has(HANDOFF_KEY), true);
  out.checking = null; out.accountError = null; out.render();
  assert.equal(out.tab.has(HANDOFF_KEY), false); assert.match(text(out.ctl.keepPage()), /남기던 기록을 지웠어요/);
  // 서버가 로그인을 취소했으면 계정 엔진이 저장된 로그인을 지우고 error를 낸다. 로그아웃과 같아 이름이 든 기록을 두지 않는다.
  for (const code of ['SESSION_REVOKED', 'AUTH_REQUIRED']) {
    const revoked = make(); revoked.render(); await turn();
    revoked.owner = null; revoked.checking = 'error'; revoked.accountError = { code, retryable: false }; revoked.render();
    assert.equal(revoked.tab.size, 0, code);
    const page = text(revoked.ctl.keepPage());
    assert.match(page, /남기던 기록을 지웠어요/); assert.doesNotMatch(page, /응우옌|계정을 확인하지 못했어요/);
  }
});

test('앱은 계정 엔진이 로그인을 지운 오류를 로그아웃으로 본다. 잠깐 끊긴 연결만 로그인이 남은 것이다', () => {
  const gone = (accountStatus, accountError = null) => accountGone({ accountStatus, accountError });
  assert.equal(gone('signed-out'), true); assert.equal(gone('unconfigured'), true);
  for (const state of ['signed-in', 'restoring', 'signing-in']) assert.equal(gone(state), false, state);
  assert.equal(gone('error', { code: 'NETWORK', retryable: true }), false, '연결 오류에는 계정 엔진이 로그인을 남겨 둔다');
  for (const code of ['SESSION_REVOKED', 'AUTH_REQUIRED', 'AUTH_SESSION_MISSING', 'ACCOUNT_CHANGED']) assert.equal(gone('error', { code, retryable: true }), true, code);
  assert.equal(gone('error', { code: 'CARE_CLIENT_UPDATE_REQUIRED', retryable: false }), true, '다시 할 수 없는 오류에는 로그인을 지운다');
  assert.equal(gone('error'), true);
  // 앱이 일터 체험 조정자에 주는 판정이 이것이다(다른 조정자의 판정은 그대로다).
  const app = readFileSync(new URL('./app.mjs', import.meta.url), 'utf8');
  assert.match(app, /const workdayCtl = createWorkdayController\(\{[^]*?signedOut: \(\) => studySettled && accountGone\(session\.status\(\)\),/);
});

test('첫 동의는 고른 나이와 보호자 칸 그대로 보내고, 단추를 거치지 않고 불려도 그 둘이 맞지 않으면 보내지 않는다', async () => {
  const app = make(); app.render(); await turn();
  await app.actions.wdKeep();
  app.pick('wdAge', 'teen'); await app.actions.wdKeep();
  assert.equal(app.sent('workday_keep').length, 0);
  app.pick('wdGuardian', '', true); await app.actions.wdKeep();
  assert.deepEqual(app.sent('workday_keep').map((body) => body.consent), [{ v: 1, age: 'teen', guardian: true, lang: 'ko' }]);
});

test('스위치가 꺼져 있으면 남기기를 권하지 않고, 이미 남긴 기록은 「나」에서 보고 지울 수 있다', async () => {
  const server = makeServer(), before = make({ server });
  before.render(); await turn(); before.pick('wdAge', 'adult'); await before.actions.wdKeep();
  const app = make({ server, left: null, open: false }), seen = server.asked.length;
  app.render(); await turn(); app.render(); await turn();
  assert.equal(app.statusAsked, 1, '스위치는 한 번만 묻는다'); assert.equal(server.asked.length, seen, '닫혀 있으면 오늘 화면에서 목록을 묻지 않는다');
  assert.match(text(app.ctl.cardHtml()), /한국 일터의 하루 겪어 보기/); assert.equal(app.ctl.settingsHtml(), '');
  app.page = 'profile'; app.render(); await turn();
  assert.match(text(app.ctl.settingsHtml()), /1장을 남겼어요/);
  app.actions.wdOpen(); await turn();
  assert.doesNotMatch(app.ctl.recordsPage(), /id="wd-setup"/, '닫혀 있으면 새 확인 주소를 켜는 단추가 없다');
  app.yes = false; await app.actions.wdClear(); assert.equal(app.sent('workday_remove_all').length, 0, '그만두면 지우지 않는다');
  app.yes = true; await app.actions.wdClear(); await turn();
  assert.equal(app.sent('workday_remove_all').length, 1); assert.equal(app.ctl.settingsHtml(), '');
  const closed = make({ open: false, server: makeServer() }); closed.server.refuseNext('PATH_WORKDAY_UNAVAILABLE'); closed.render(); await turn();
  assert.match(text(closed.ctl.keepPage()), /지금은 계정에 남길 수 없어요.*PDF로 받아 두세요/); assert.doesNotMatch(closed.ctl.keepPage(), /id="wd-keep"/);
});

test('확인 주소: 성인 확인을 눌러야 켜지고, 고른 기간과 그 장의 표식을 보내며, 주소를 그대로 복사한다', async () => {
  const app = make();
  app.render(); await turn(); app.pick('wdAge', 'adult'); await app.actions.wdKeep(); await turn();
  app.actions.wdSetup();
  assert.equal(enabled(app.ctl.recordsPage(), 'wd-on'), false); await app.actions.wdShareOn(); assert.equal(app.sent('workday_share_on').length, 0);
  app.pick('wdDays', '7'); app.pick('wdAdult', '', true);
  assert.match(text(app.ctl.recordsPage()), /2026년 12월 11일까지 열려요/);
  await app.actions.wdShareOn(); await turn();
  const entry = app.server.rows.get('a').doc.records[0];
  assert.deepEqual(app.sent('workday_share_on'), [{ owner: 'a', action: 'workday_share_on', record_id: entry.id, ref: entry.ref, days: 7, adult: true }]);
  await app.actions.wdCopy();
  assert.deepEqual(app.copied, [CHECK_URL + 'H4NW8C2K7MQX']); assert.match(text(app.ctl.recordsPage()), /12월 11일까지 열림/);
  app.now = NOW + 8 * DAY; await app.actions.wdCopy();
  assert.equal(app.copied.length, 1, '기간이 지난 주소는 복사하지 않는다'); assert.match(text(app.ctl.recordsPage()), /확인 주소 꺼짐.*기간이 끝나 주소가 닫혔어요/);
  await app.actions.wdPdf(); assert.equal(app.files[0].record.serial, entry.id); assert.equal(app.files[0].options.keptAt, entry.keptAt);
  app.actions.wdLadder(); assert.deepEqual(app.ladders, ['care-e72']);
});

test('다른 곳에서 바뀐 기록이면 목록을 새로 부르고, 가득 차면 지난 기록을 지우라고 알려 준다', async () => {
  const app = make();
  app.render(); await turn(); app.pick('wdAge', 'adult'); await app.actions.wdKeep(); await turn();
  app.server.rows.get('a').doc = null; app.server.refuseNext('WORKDAY_RECORD_NOT_FOUND');
  app.actions.wdSetup(); app.pick('wdAdult', '', true); await app.actions.wdShareOn(); await turn();
  assert.equal(app.sent('workday_list').length, 2); assert.match(text(app.ctl.recordsPage()), /남긴 기록이 없어요/);
  const full = make(); full.render(); await turn(); full.pick('wdAge', 'adult'); full.server.refuseNext('WORKDAY_RECORDS_FULL'); await full.actions.wdKeep();
  assert.match(text(full.ctl.keepPage()), new RegExp(`${KEEP_LIMITS.records}장을 모두 남겼어요`)); assert.equal(full.tab.has(HANDOFF_KEY), true);
});

test('가득 차서 지난 기록을 지우고 나면 남기던 기록으로 돌아갈 단추가 그 쪽에 있다', async () => {
  const server = makeServer(), before = make({ server });
  before.render(); await turn(); before.pick('wdAge', 'adult'); await before.actions.wdKeep();
  const app = make({ server, left: note({ ...SAMPLE_RECORD, serial: 'PW-20261204-NEXT22' }) });
  app.render(); await turn(); server.refuseNext('WORKDAY_RECORDS_FULL'); await app.actions.wdKeep();
  app.actions.wdSee(); assert.equal(app.page, 'workday'); assert.match(app.ctl.recordsPage(), /id="wd-resume"/);
  await app.actions.wdRemove(); assert.match(app.ctl.recordsPage(), /id="wd-resume"/, '모두 지워도 남는다');
  app.actions.wdResume(); await turn(); assert.equal(app.page, 'wdKeep'); app.pick('wdAge', 'adult'); await app.actions.wdKeep();
  assert.equal(server.rows.get('a').doc.records[0].id, 'PW-20261204-NEXT22'); assert.doesNotMatch(app.ctl.recordsPage(), /id="wd-resume"/);
});

test('답을 기다리는 동안 화면을 옮기거나 다시 눌러도 같은 요청이 두 번 나가지 않고, 새 목록도 묻지 않는다', async () => {
  const app = make(), { server } = app;
  app.render(); await turn(); app.pick('wdAge', 'adult');
  let release = server.hold(), going = app.actions.wdKeep();
  app.go('today'); app.actions.wdResume(); await app.actions.wdKeep(); assert.equal(enabled(app.ctl.keepPage(), 'wd-keep'), false);
  app.go('today'); release(); await going;
  assert.equal(app.sent('workday_keep').length, 1); assert.equal(app.page, 'today', '다른 쪽으로 간 사람을 끌고 오지 않는다'); assert.match(text(app.ctl.cardHtml()), /일터 체험 기록 1장/);
  app.actions.wdOpen(); await turn();
  const lists = app.sent('workday_list').length, id = server.rows.get('a').doc.records[0].id;
  release = server.hold(); going = app.actions.wdRemove();
  app.actions.wdPick({ id: '', dataset: { id } }); await app.actions.wdRemove(); app.actions.wdOpen(); await turn();
  assert.equal(app.sent('workday_remove').length, 1); assert.equal(app.sent('workday_list').length, lists); assert.equal(enabled(app.ctl.recordsPage(), 'wd-remove'), false);
  release(); await going;
  assert.match(text(app.ctl.recordsPage()), /남긴 기록이 없어요/);
});

test('「나」에서 모두 지우기가 안 되면 그 자리에 까닭을 적는다', async () => {
  const app = make(); app.render(); await turn(); app.pick('wdAge', 'adult'); await app.actions.wdKeep();
  app.go('profile'); app.server.refuseNext('NETWORK'); await app.actions.wdClear();
  assert.match(text(app.ctl.settingsHtml()), /1장을 남겼어요.*끝내지 못했어요/);
  app.go('today'); app.go('profile'); assert.doesNotMatch(text(app.ctl.settingsHtml()), /끝내지 못했어요/);
});

test('아무것도 누르지 않아도 60분이 지나면 이름이 든 기록을 걷는다. 다른 쪽에 있으면 그 쪽은 다시 그리지 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const pass = (app) => { app.now = NOW + HANDOFF_MS + 1000; t.mock.timers.tick(HANDOFF_MS + 1000); };
  const open = make(); open.render(); await turn(); pass(open);
  assert.equal(open.tab.size, 0); assert.match(text(open.ctl.keepPage()), /시간이 지나/);
  const away = make(); away.render(); await turn(); away.go('today'); await turn();
  assert.match(text(away.ctl.cardHtml()), /남기던 일터 체험 기록이 있어요/);
  const drawn = away.drawn; pass(away);
  assert.equal(away.tab.size, 0); assert.equal(away.drawn, drawn); assert.doesNotMatch(text(away.ctl.cardHtml()), /남기던/);
});

test('계정 바꾸기를 눌러야만 남기던 기록이 다음에 로그인하는 계정으로 넘어간다', async () => {
  const server = makeServer(), app = make({ server });
  app.render(); await turn(); app.pick('wdAge', 'adult');
  // 서버가 거절한 뒤에도 바꿀 수 있다.
  server.refuseNext('WORKDAY_CONSENT_REQUIRED'); await app.actions.wdKeep();
  await app.actions.wdSwitch();
  assert.equal(app.page, 'wdKeep'); assert.match(text(app.ctl.keepPage()), /로그인하고 남기기/);
  app.owner = 'b'; app.render(); await turn(); app.pick('wdAge', 'adult'); await app.actions.wdKeep();
  assert.equal(server.rows.get('b').doc.records.length, 1); assert.equal(server.rows.get('a').doc, null);
  // 로그아웃을 기다리는 사이에 다른 쪽으로 가도 넘길 기록은 그대로 다음 계정에 간다.
  let out; const slow = make({ server: makeServer() }); slow.render(); await turn();
  slow.slowOut = new Promise((resolve) => { out = resolve; });
  const switching = slow.actions.wdSwitch(); slow.go('today'); out(); await switching;
  assert.equal(slow.tab.has(HANDOFF_KEY), true); assert.match(text(slow.ctl.cardHtml()), /남기던 일터 체험 기록이 있어요/);
  slow.owner = 'b'; slow.render(); await turn(); slow.actions.wdResume(); slow.pick('wdAge', 'adult'); await slow.actions.wdKeep();
  assert.equal(slow.server.rows.get('b').doc.records.length, 1);
  // 로그아웃을 그만두면 그대로 지금 계정의 것이다.
  const stays = make({ server: makeServer() }); stays.render(); await turn(); stays.stays = true; await stays.actions.wdSwitch();
  assert.doesNotMatch(text(stays.ctl.keepPage()), /아까 로그아웃한/, '로그아웃하지 않았으면 놓아준 적이 없다');
  stays.owner = null; stays.render(); stays.owner = 'b'; stays.render(); await turn();
  assert.equal(stays.page, 'today'); assert.equal(stays.tab.size, 0);
});

test('계정 바꾸기 뒤 같은 계정이 곧바로 돌아오면 그렇다고 알리고 SYNK ID에서 로그아웃하는 길을 준다', async () => {
  const server = makeServer(), app = make({ server });
  app.render(); await turn(); await app.actions.wdSwitch();
  assert.match(text(app.ctl.keepPage()), /로그인하고 남기기/);
  // 이 브라우저의 SYNK ID가 a로 로그인돼 있어, 로그인을 누르자마자 같은 탭에 a로 돌아왔다.
  const back = make({ server, tab: app.tab }); back.render(); await turn();
  assert.equal(back.page, 'wdKeep');
  const page = back.ctl.keepPage();
  assert.match(text(page), /아까 로그아웃한 계정으로 다시 들어왔어요/); assert.match(page, /href="https:\/\/synk\.im\/id\/" target="_blank"/);
  // SYNK ID에서 로그아웃하고 다시 바꿔 다른 계정으로 들어오면 알리지 않고, 그 계정에 남긴다.
  await back.actions.wdSwitch();
  const other = make({ server, tab: app.tab, owner: 'b' }); other.render(); await turn();
  assert.equal(other.page, 'wdKeep'); assert.doesNotMatch(text(other.ctl.keepPage()), /아까 로그아웃한/);
  other.pick('wdAge', 'adult'); await other.actions.wdKeep();
  assert.equal(server.rows.get('b').doc.records.length, 1); assert.equal(server.rows.get('a').doc, null);
});

test('계정 바꾸기 뒤 같은 계정으로 돌아온 알림은 목록이 오기 전에 새로 고쳐도 남고, 남기면 걷힌다', async () => {
  const server = makeServer(), app = make({ server });
  app.render(); await turn(); await app.actions.wdSwitch();
  // a로 곧바로 돌아왔는데, 목록의 답이 오기 전에 화면을 새로 고쳤다.
  const release = server.hold('workday_list');
  make({ server, tab: app.tab }).render(); await turn();
  const again = make({ server, tab: app.tab }); again.render(); await turn();
  assert.equal(again.page, 'wdKeep');
  assert.match(text(again.ctl.keepPage()), /아까 로그아웃한 계정으로 다시 들어왔어요/);
  again.pick('wdAge', 'adult'); await again.actions.wdKeep();
  assert.equal(again.tab.size, 0, '남기면 쪽지와 두 표식을 함께 걷는다');
  release();
});

test('로그아웃으로 들고 있던 기록을 놓아도, 그사이 이 탭에 새로 넘어온 기록은 지우지 않는다', async () => {
  const server = makeServer(), app = make({ server, left: note(SAMPLE_RECORD, NOW - 120000) });
  app.render(); await turn();
  // a가 앞의 남기기 쪽을 보는 사이(뒤로 가기로 되살아난 쪽) 일터 체험이 이 탭에 새 기록을 넘겼고, 그 쪽에서 로그아웃했다.
  const fresh = note({ ...SAMPLE_RECORD, name: '레 반 안' });
  app.tab.set(HANDOFF_KEY, fresh);
  app.owner = null; app.render();
  assert.equal(app.tab.get(HANDOFF_KEY), fresh, '새 기록은 아직 주인이 없어 그대로 둔다');
  assert.equal(app.tab.has(CLAIM_KEY), false, '놓은 기록의 주인 표식만 걷는다');
  // 그 쪽은 이 탭의 기록(주인이 아직 없는 새 기록)을 로그인 전 화면처럼 보인다. 앞의 기록은 이 탭에 없으니 보이지 않는다.
  const page = text(app.ctl.keepPage());
  assert.match(page, /레 반 안/); assert.doesNotMatch(page, /응우옌/); assert.match(page, /로그인/);
  // 그 탭에서 다음에 로그인한 사람이 새 기록을 남긴다.
  const next = make({ server, tab: app.tab, owner: 'b' }); next.render(); await turn();
  assert.equal(next.page, 'wdKeep'); assert.match(text(next.ctl.keepPage()), /레 반 안/);
  next.pick('wdAge', 'adult'); await next.actions.wdKeep();
  assert.deepEqual(server.rows.get('b').doc.records.map((entry) => entry.record.name), ['레 반 안']);
  // 「로그인 전 임시 자료 초기화」는 새 기록까지 모두 지운다.
  const wipe = make({ left: note(SAMPLE_RECORD, NOW - 120000) }); wipe.render(); await turn();
  wipe.tab.set(HANDOFF_KEY, fresh); wipe.ctl.clearNote();
  assert.equal(wipe.tab.size, 0);
});

test('뒤로 가기로 되살아난 옛 쪽은 이 탭의 새 기록에 맞춘다: 새 기록의 주인 표식을 덮어쓰지 않고, 로그아웃하면 그 기록도 걷는다', async () => {
  // 서버가 로그인을 취소해 계정 엔진이 로그인을 지운 것도 로그아웃과 같다.
  for (const revoked of [false, true]) {
    const server = makeServer();
    // a가 남기기 쪽(옛 쪽)을 열어 둔 채 일터 체험을 다시 했고, 새 기록이 이 탭으로 넘어와 새로 연 쪽에서 a가 보았다.
    const old = make({ server, left: note(SAMPLE_RECORD, NOW - 120000) }); old.render(); await turn();
    const fresh = note({ ...SAMPLE_RECORD, name: '레 반 안' });
    old.tab.set(HANDOFF_KEY, fresh);
    const opened = make({ server, tab: old.tab }); opened.render(); await turn();
    assert.equal(old.tab.get(CLAIM_KEY), `${NOW} a`);
    // 뒤로 가기로 옛 쪽이 되살아나 다시 그렸다. 새 기록의 주인은 그대로 a이고, 옛 쪽도 새 기록을 보인다.
    old.render();
    assert.equal(old.tab.get(CLAIM_KEY), `${NOW} a`, '옛 기록으로 주인 표식을 덮어쓰지 않는다');
    assert.match(text(old.ctl.keepPage()), /레 반 안/); assert.doesNotMatch(text(old.ctl.keepPage()), /응우옌/);
    if (revoked) { old.checking = 'error'; old.accountError = { code: 'SESSION_REVOKED', retryable: false }; }
    old.owner = null; old.render();
    assert.equal(old.tab.size, 0, 'a의 새 기록과 표식을 모두 걷는다');
    const page = text(old.ctl.keepPage());
    assert.match(page, /남기던 기록을 지웠어요/); assert.doesNotMatch(page, /응우옌|레 반 안/);
    // 그 탭에서 다음에 로그인한 b에게는 a의 기록이 남지 않는다.
    const next = make({ server, tab: old.tab, owner: 'b' }); next.render(); await turn();
    assert.equal(next.page, 'today'); assert.doesNotMatch(text(next.ctl.cardHtml()), /남기던/);
    assert.equal(server.asked.filter((body) => body.action === 'workday_keep').length, 0);
  }
});

test('남기기 답을 기다리는 사이 이 탭에 새 기록이 넘어와도 보낸 기록만 남기고, 새 기록과 그 주인 표식은 탭에 둔다', async () => {
  const server = makeServer(), app = make({ server, left: note(SAMPLE_RECORD, NOW - 120000) });
  app.render(); await turn(); app.pick('wdAge', 'adult');
  const release = server.hold('workday_keep'), going = app.actions.wdKeep();
  // 답을 기다리는 사이 일터 체험이 이 탭에 새 기록을 넘겼고, 새로 연 쪽에서 a가 보았다. 그 뒤 앞의 쪽을 다시 그렸다.
  const fresh = note({ ...SAMPLE_RECORD, name: '레 반 안' });
  app.tab.set(HANDOFF_KEY, fresh);
  const opened = make({ server, tab: app.tab }); opened.render(); await turn();
  app.render();
  assert.match(text(app.ctl.keepPage()), /응우옌 티 마이/, '보내는 동안에는 보낸 기록을 그대로 보인다');
  assert.equal(app.tab.get(CLAIM_KEY), `${NOW} a`, '보낸 기록으로 새 기록의 주인 표식을 덮어쓰지 않는다');
  release(); await going; await turn();
  assert.deepEqual(server.rows.get('a').doc.records.map((entry) => entry.record.name), ['응우옌 티 마이']);
  assert.equal(app.tab.get(HANDOFF_KEY), fresh, '보내지 않은 새 기록은 지우지 않는다');
  assert.equal(app.tab.get(CLAIM_KEY), `${NOW} a`, '새 기록의 주인은 그대로 a다');
});

test('로그인한 채 연 기록은 그 계정의 것이다: 같은 탭에서 다른 계정으로 로그인하면 보이지 않고, 같은 계정이면 이어진다', async () => {
  const server = makeServer(), app = make({ server });
  app.render(); await turn();
  const again = make({ server, tab: new Map(app.tab) }); again.render(); await turn();
  assert.equal(again.page, 'wdKeep', '로그인 왕복을 지난 같은 사람은 이어서 남긴다');
  const other = make({ server, tab: app.tab, owner: 'b' }); other.render(); await turn();
  assert.equal(other.page, 'today'); assert.equal(app.tab.size, 0); assert.doesNotMatch(other.ctl.cardHtml(), /남기던/);
  // 새로고침 없이 바뀌는 길: 답을 기다리는 사이에 로그아웃하고 다른 계정으로 들어온다.
  const live = make({ server }); live.render(); await turn(); live.pick('wdAge', 'adult');
  const release = server.hold(), going = live.actions.wdKeep();
  live.owner = null; live.render(); live.owner = 'b'; live.render(); await turn(); release(); await going; await turn();
  assert.equal(live.page, 'today'); assert.equal(live.tab.size, 0); assert.equal(server.rows.get('b').doc, null); assert.equal(live.ctl.settingsHtml(), '');
  // 남기기 쪽을 보던 채 로그인이 끊기거나 계정 메뉴로 로그아웃하면, 이름이 든 기록을 로그아웃한 화면에 두지 않는다.
  const lapse = make({ server }); lapse.render(); await turn();
  assert.equal(lapse.page, 'wdKeep'); assert.match(text(lapse.ctl.keepPage()), /응우옌 티 마이/);
  lapse.owner = null; lapse.render();
  // 그 자리에 이름 없이 지웠다고 알리고 그 일터로 돌아가는 길을 준다(체험에서 바로 온 사람은 PATH 첫 설정 전이라 오늘 화면 카드를 못 본다).
  assert.equal(lapse.page, 'wdKeep'); assert.equal(lapse.tab.size, 0);
  const dropped = lapse.ctl.keepPage();
  assert.match(text(dropped), /남기던 기록을 지웠어요/); assert.doesNotMatch(text(dropped), /응우옌/); assert.match(dropped, /href="\.\.\/workday\/play\.html\?job=care-home"/);
  // 다음에 로그인하는 사람에게는 남지 않는다.
  lapse.owner = 'b'; lapse.render(); await turn();
  assert.equal(lapse.page, 'today'); assert.doesNotMatch(text(lapse.ctl.cardHtml()), /남기던/);
  // 다른 쪽에 가 있는 사이 로그아웃하면 그 쪽을 흔들지 않고, 오늘 화면 카드가 이름 없이 알린다.
  const away = make({ server }); away.render(); await turn(); away.go('today');
  assert.match(text(away.ctl.cardHtml()), /남기던 일터 체험 기록이 있어요/);
  away.owner = null; away.render();
  assert.equal(away.page, 'today'); assert.equal(away.tab.size, 0);
  assert.match(text(away.ctl.cardHtml()), /남기던 일터 체험 기록을 지웠어요/); assert.doesNotMatch(text(away.ctl.cardHtml()), /응우옌/); assert.match(away.ctl.cardHtml(), /href="\.\.\/workday\/play\.html\?job=care-home"/);
  away.owner = 'b'; away.render(); await turn();
  assert.doesNotMatch(text(away.ctl.cardHtml()), /지웠어요/);
});

test('계정이 바뀌면 앞사람의 기록과 남기던 쪽지가 남지 않고, 늦게 온 답도 버린다', async () => {
  const app = make();
  app.render(); await turn(); app.pick('wdAge', 'adult'); await app.actions.wdKeep(); await turn();
  const release = app.server.hold(); app.actions.wdOpen();
  app.owner = 'b'; app.render(); await turn(); release(); await turn();
  assert.doesNotMatch(app.ctl.recordsPage(), /요양보호사의 하루/); assert.equal(app.ctl.settingsHtml(), '');
  // 앞사람의 요청이 실패해 목록을 다시 부르는 사이에 계정이 바뀌면, 새 계정이 고르던 것과 화면을 건드리지 않는다.
  const two = makeServer();
  for (const owner of ['a', 'b']) { const each = make({ server: two, owner }); each.render(); await turn(); each.pick('wdAge', 'adult'); await each.actions.wdKeep(); }
  const late = make({ server: two, left: null }); late.render(); await turn(); late.actions.wdOpen(); await turn();
  two.refuseNext('WORKDAY_RECORD_NOT_FOUND'); const slow = two.hold('workday_list'), removing = late.actions.wdRemove(); await turn();
  late.owner = 'b'; late.render(); await turn(); late.actions.wdOpen(); await turn(); late.actions.wdSetup(); late.pick('wdAdult', '', true);
  slow(); await removing; await turn();
  assert.equal(enabled(late.ctl.recordsPage(), 'wd-on'), true); assert.doesNotMatch(late.ctl.recordsPage(), /id="wd-error"/);
  const held = make(); held.render(); await turn();
  held.page = 'wdKeep'; held.ctl.leave('wdKeep'); held.page = 'today'; held.render();
  assert.equal(held.page, 'today', '남기지 않고 간 사람을 되돌리지 않는다'); assert.match(text(held.ctl.cardHtml()), /남기던 일터 체험 기록이 있어요/);
  held.actions.wdResume(); assert.equal(held.page, 'wdKeep');
  held.ctl.leave('wdKeep'); held.page = 'today'; held.owner = 'b'; held.render();
  assert.equal(held.tab.has(HANDOFF_KEY), false); assert.doesNotMatch(text(held.ctl.cardHtml()), /남기던/);
});

test('적은 글은 글로만 보이고, 영어 화면에서는 기록 종이와 일터 이름만 한국어다', async () => {
  const typed = '<img src=x onerror=alert(1)>';
  const app = make({ left: note({ ...SAMPLE_RECORD, name: typed }) });
  app.lang = 'en'; app.render(); await turn(); app.pick('wdAge', 'adult');
  const korean = (html) => text(html.replace(/<article class="paper"[\s\S]*?<\/article>/g, '').replace(/<b lang="ko">[^<]*<\/b>/g, '')).match(/[가-힣]+/g);
  const pages = [app.ctl.keepPage()];
  await app.actions.wdKeep(); await turn(); pages.push(app.ctl.recordsPage(), app.ctl.cardHtml(), app.ctl.settingsHtml());
  app.actions.wdSetup(); pages.push(app.ctl.recordsPage()); app.pick('wdAdult', '', true); await app.actions.wdShareOn(); await turn(); pages.push(app.ctl.recordsPage());
  for (const html of pages) { assert.equal(korean(html), null); assert.doesNotMatch(html, /<img src=x/); assert.doesNotMatch(html, / style="/, '공개 앱은 줄 안 꾸밈을 막는다'); }
});
