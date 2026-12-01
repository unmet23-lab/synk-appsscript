import test from 'node:test';
import assert from 'node:assert/strict';
import { createCareController } from './care-app.mjs';
import { CARE_TEXT_VERSION, readClasses, readCare, knowsText, consentCurrent, consentBody, withdrawBody, checkinBody, checkinLanded, consentLanded, careErrorKind } from './care-shape.mjs';

// 정착 동행 3조각 「주간 안부」 — 설계 docs/디자인/PATH_정착동행_20261130/안부_설계.md, 중앙 약속 v1.4.
const REV = 'a'.repeat(32), REV2 = 'b'.repeat(32);
const care = (patch = {}) => ({ ok: true, week: '2026-11-30', textVersions: [CARE_TEXT_VERSION], consentRevision: REV,
  consent: { checkin: { version: CARE_TEXT_VERSION, agreedAt: 'x', under18: false }, mind: null, work: null }, answer: null, history: [], ...patch });

/* ── 꼴 ── */

test('반 목록: 내가 학생인 반만, 깨진 줄과 겹친 반은 버린다', () => {
  assert.equal(readClasses({ ok: false }), null);
  assert.equal(readClasses({ ok: true }), null);
  assert.deepEqual(readClasses({ ok: true, classes: [
    { id: 'c1', name: ' 울란바토르\n1반 ', role: 'learner' }, { id: 'c2', name: '교사 반', role: 'staff' }, { id: 'c1', name: '겹침', role: 'learner' },
    { id: 'c 3', role: 'learner' }, { id: 7, role: 'learner' }, null, { id: 'c4', role: 'learner' }] }),
  [{ id: 'c1', name: '울란바토르 1반' }, { id: 'c4', name: '' }]);
});

test('안부 읽기: 꼭 있어야 할 칸이 틀리면 null, 모르는 칸은 버리고 틀린 값은 null', () => {
  assert.equal(readCare(care(), 'c1').week, '2026-11-30');
  for (const bad of [{ week: '2026-12-01' }, { week: '2026-02-30' }, { consentRevision: 'xyz' }, { consentRevision: REV.toUpperCase() }, { textVersions: 'care-v1' }, { ok: false }]) assert.equal(readCare(care(bad), 'c1'), null, JSON.stringify(bad));
  assert.equal(readCare(care(), 'c 1'), null, '반 표시가 틀리면 쓰지 않는다');
  const c = readCare(care({ secret: 'x', consent: { checkin: { version: CARE_TEXT_VERSION, under18: true }, mind: { version: CARE_TEXT_VERSION }, work: { version: 'w' } },
    answer: { week: '2026-11-30', study: 'hard', money: 'meh', mind: 'good', revision: 2 } }), 'c1');
  assert.equal(c.secret, undefined); assert.equal(c.consent.work, undefined);
  assert.deepEqual(c.consent, { checkin: { version: CARE_TEXT_VERSION, under18: true }, mind: { version: CARE_TEXT_VERSION, under18: false } });
  assert.equal(c.answer, null, '값이 틀린 답은 버린다');
  assert.equal(readCare(care({ answer: { week: '2026-11-23', study: 'good', money: 'good', revision: 1 } }), 'c1').answer, null, '다른 주의 답은 이번 주 답이 아니다');
  assert.equal(readCare(care({ consent: { checkin: null, mind: { version: CARE_TEXT_VERSION } } }), 'c1').consent.mind, null, '안부 동의 없이 몸과 마음 동의만 있을 수 없다');
  const m = readCare(care({ answer: { week: '2026-11-30', study: 'good', money: 'mid', mind: 'hard', revision: 1 } }), 'c1');
  assert.equal(m.answer.mind, null, '몸과 마음 동의가 없으면 그 답은 보이지 않는다');
});

test('지난 답: 이번 주를 빼고 최근 먼저, 같은 주는 하나, 8개까지', () => {
  const weeks = ['2026-11-23', '2026-11-30', '2026-11-16', '2026-11-23', '2026-11-18', ...Array.from({ length: 10 }, (_, i) => `2026-0${(i % 9) + 1}-0${1 + (i % 2) * 6}`)];
  const c = readCare(care({ history: weeks.map((week) => ({ week, study: 'mid', money: 'good', mind: 'x' })) }), 'c1');
  assert.ok(c.history.length <= 8);
  assert.equal(c.history[0].week, '2026-11-23'); assert.equal(c.history[1].week, '2026-11-16');
  assert.ok(c.history.every((h) => h.week < '2026-11-30' && new Date(`${h.week}T00:00:00Z`).getUTCDay() === 1 && h.mind === null));
  assert.equal(new Set(c.history.map((h) => h.week)).size, c.history.length);
});

test('글 판: 앱이 아는 판을 중앙이 받아야 입구가 있고, 옛 판 동의는 다시 받는다', () => {
  assert.equal(knowsText(readCare(care(), 'c1')), true);
  assert.equal(knowsText(readCare(care({ textVersions: ['care-v2'] }), 'c1')), false);
  assert.equal(consentCurrent({ version: 'care-v0', under18: false }), false);
  assert.equal(consentCurrent(null), false);
});

/* ── 보낼 몸 ── */

test('동의 몸: 범위 · 나이 · 보호자, 14세 미만은 받지 않는다', () => {
  const none = readCare(care({ consent: { checkin: null, mind: null } }), 'c1');
  assert.deepEqual(consentBody({ scopes: ['mind', 'checkin'], age: 'adult', care: none }), { action: 'consent', scopes: ['checkin', 'mind'], textVersion: CARE_TEXT_VERSION, under18: false, guardianAck: false, consentRevision: REV });
  assert.throws(() => consentBody({ scopes: ['checkin'], age: 'under14', guardian: true, care: none }), /age/);
  assert.throws(() => consentBody({ scopes: ['checkin'], age: 'teen', care: none }), /guardian/);
  assert.deepEqual(consentBody({ scopes: ['checkin'], age: 'teen', guardian: true, care: none }).guardianAck, true);
  assert.throws(() => consentBody({ scopes: ['mind'], age: 'adult', care: none }), /scopes/, '안부 동의 없이 몸과 마음만은 안 된다');
  assert.throws(() => consentBody({ scopes: ['work'], age: 'adult', care: none }), /scopes/);
  assert.throws(() => consentBody({ scopes: [], age: 'adult', care: none }), /scopes/);
  const yes = readCare(care(), 'c1');
  assert.deepEqual(consentBody({ scopes: ['mind'], age: 'adult', care: yes }).scopes, ['mind'], '안부 동의가 있으면 몸과 마음을 나중에 켠다');
  const minor = readCare(care({ consent: { checkin: { version: CARE_TEXT_VERSION, under18: true }, mind: null } }), 'c1');
  assert.throws(() => consentBody({ scopes: ['mind'], age: 'adult', care: minor }), /guardian/, '한 번 18세 미만으로 동의했으면 다음에도 보호자 확인');
  assert.deepEqual(consentBody({ scopes: ['mind'], age: 'adult', guardian: true, care: minor }), { action: 'consent', scopes: ['mind'], textVersion: CARE_TEXT_VERSION, under18: false, guardianAck: true, consentRevision: REV });
});

test('거두기 몸과 안부 몸: 판 두 개를 함께 보내고, 몸과 마음은 동의가 있을 때만', () => {
  const c = readCare(care(), 'c1');
  assert.deepEqual(withdrawBody({ scopes: ['checkin'], care: c }), { action: 'withdraw', scopes: ['checkin'], consentRevision: REV });
  assert.throws(() => withdrawBody({ scopes: ['work'], care: c }));
  assert.deepEqual(checkinBody({ pick: { study: 'hard', money: 'good', mind: 'hard' }, care: c, lang: 'mn' }),
    { action: 'checkin', week: '2026-11-30', study: 'hard', money: 'good', mind: null, lang: 'ko', consentRevision: REV, baseRevision: 0 });
  const both = readCare(care({ consent: { checkin: { version: CARE_TEXT_VERSION }, mind: { version: CARE_TEXT_VERSION } }, answer: { week: '2026-11-30', study: 'good', money: 'good', mind: null, revision: 3 } }), 'c1');
  const body = checkinBody({ pick: { study: 'mid', money: 'mid', mind: 'hard' }, care: both, lang: 'en' });
  assert.equal(body.mind, 'hard'); assert.equal(body.baseRevision, 3); assert.equal(body.lang, 'en');
  assert.equal(checkinBody({ pick: { study: 'mid', money: 'mid' }, care: both, lang: 'ko' }).mind, null, '몸과 마음은 비워 보낼 수 있다');
  assert.throws(() => checkinBody({ pick: { study: 'mid' }, care: both }), /pick/);
  assert.throws(() => checkinBody({ pick: { study: 'mid', money: 'mid' }, care: readCare(care({ consent: { checkin: null } }), 'c1') }), /consent/);
  assert.throws(() => checkinBody({ pick: { study: 'mid', money: 'mid' }, care: readCare(care({ consent: { checkin: { version: 'care-v0' } } }), 'c1') }), /consent/, '옛 판 동의로는 보내지 않는다');
});

test('응답을 못 받은 쓰기가 저장됐는지: 칸이 같고 판이 하나 높을 때만', () => {
  const body = { action: 'checkin', week: '2026-11-30', study: 'hard', money: 'good', mind: null, baseRevision: 1 };
  const fresh = (answer) => readCare(care({ answer }), 'c1');
  assert.equal(checkinLanded(body, fresh({ week: '2026-11-30', study: 'hard', money: 'good', revision: 2 })), true);
  assert.equal(checkinLanded(body, fresh({ week: '2026-11-30', study: 'hard', money: 'good', revision: 3 })), false, '그사이 다른 기기가 또 고쳤다');
  assert.equal(checkinLanded(body, fresh({ week: '2026-11-30', study: 'mid', money: 'good', revision: 2 })), false);
  assert.equal(checkinLanded(body, fresh(null)), false);
  const c = { action: 'consent', scopes: ['checkin', 'mind'] };
  assert.equal(consentLanded(c, readCare(care({ consent: { checkin: { version: CARE_TEXT_VERSION }, mind: { version: CARE_TEXT_VERSION } } }), 'c1')), true);
  assert.equal(consentLanded(c, readCare(care(), 'c1')), false);
  assert.equal(consentLanded({ action: 'withdraw', scopes: ['checkin'] }, readCare(care({ consent: { checkin: null, mind: null } }), 'c1')), true);
  assert.equal(consentLanded({ action: 'withdraw', scopes: ['mind'] }, readCare(care(), 'c1')), true);
});

test('오류 갈래: 숨김 · 다시 읽기 · 동의 · 보호자 · 새 주 · 틀린 몸 · 다시 시도', () => {
  const kind = (code, status) => careErrorKind({ code, status });
  for (const code of ['CARE_UNAVAILABLE', 'CARE_NOT_SHARED', 'PRODUCT_FORBIDDEN', 'OAUTH_CLIENT_UNREGISTERED', 'AUTH_REQUIRED', 'CLASSROOM_AUTH', 'ACCOUNT_CHANGED']) assert.equal(kind(code), 'hide', code);
  assert.equal(kind('CONSENT_STALE', 409), 'stale'); assert.equal(kind('CHECKIN_STALE', 409), 'stale');
  assert.equal(kind('CONSENT_REQUIRED', 409), 'consent'); assert.equal(kind('GUARDIAN_REQUIRED', 400), 'guardian');
  assert.equal(kind('WEEK_CLOSED', 400), 'week'); assert.equal(kind('INVALID_CARE', 400), 'invalid');
  assert.equal(kind('NETWORK'), 'retry'); assert.equal(kind('BUSY', 429), 'retry'); assert.equal(kind(undefined, 503), 'retry');
  assert.equal(kind('SOMETHING', 404), 'hide'); assert.equal(careErrorKind(null), 'retry');
});

/* ── 조정자: 가짜 중앙(약속 v1.4 꼴)으로 동작을 본다 ── */

const tick = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const strip = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
function fakeCentral({ classes = [{ id: 'c1', name: '1반', role: 'learner' }], state = care({ consent: { checkin: null, mind: null } }), fail = {} } = {}) {
  const c = { calls: [], state: structuredClone(state), fail: { ...fail }, rev: 1 };
  const err = (code, status) => Object.assign(new Error(code), { code, status });
  function apply(body) {
    const s = c.state;
    if (body.consentRevision !== s.consentRevision) throw err('CONSENT_STALE', 409);
    if (body.action === 'consent') { for (const k of body.scopes) s.consent[k] = { version: body.textVersion, under18: body.under18 }; s.consentRevision = (++c.rev).toString(16).padStart(32, '0'); }
    if (body.action === 'withdraw') { for (const k of body.scopes) s.consent[k] = null; if (body.scopes.includes('checkin')) { s.consent.mind = null; s.answer = null; } s.consentRevision = (++c.rev).toString(16).padStart(32, '0'); }
    if (body.action === 'checkin') {
      if (body.baseRevision !== (s.answer ? s.answer.revision : 0)) throw err('CHECKIN_STALE', 409);
      if (body.week !== s.week) throw err('WEEK_CLOSED', 400);
      s.answer = { week: body.week, study: body.study, money: body.money, mind: body.mind, revision: (s.answer ? s.answer.revision : 0) + 1 };
    }
  }
  c.classroom = async (method, route, { classId, body } = {}) => {
    c.calls.push({ method, route, classId, body });
    const f = c.fail[`${method} ${route}`];
    if (f) { if (f.once) delete c.fail[`${method} ${route}`]; if (f.after) apply(body); throw err(f.code, f.status); }
    if (route === 'classes') return { ok: true, classes };
    if (method === 'GET') return structuredClone(c.state);
    apply(body);
    return structuredClone(c.state);
  };
  return c;
}
function careHarness({ central = fakeCentral(), accountId = 'acct-1', eligible = true, confirm = () => true } = {}) {
  const h = { accountId, eligible, page: 'today', said: [], renders: 0, focused: null, central, nowMs: new Date('2026-12-01T12:00:00+09:00').getTime() };
  const root = { querySelector: (sel) => (sel.startsWith('#') ? { id: sel.slice(1), disabled: false, focus() { h.focused = sel.slice(1); } } : null) };
  h.ctl = createCareController({
    root, session: { status: () => ({ signedIn: !!h.accountId, accountId: h.accountId }), classroom: (...a) => h.central.classroom(...a) },
    render: () => { h.renders++; }, go: (p) => { h.page = p; }, say: (m) => h.said.push(m), lang: () => 'ko', confirm, now: () => h.nowMs, eligible: () => h.eligible,
  });
  h.pick = (row, value) => h.ctl.change({ dataset: { action: 'carePick', row }, value, id: `cr-${row}-${value}` });
  h.check = (action, checked = true) => h.ctl.change({ dataset: { action }, checked, id: action });
  h.age = (value) => h.ctl.change({ dataset: { action: 'careAge' }, value, id: `cr-age-${value}` });
  return h;
}
const posts = (h) => h.central.calls.filter((c) => c.method === 'POST');

test('조정자: 스위치 꺼짐 · 공유 꺼짐 · 수업 거절 · 반 없음 · 모르는 글 판이면 입구도 쪽도 없고, 다시 부르지 않는다', async () => {
  const cases = [
    { fail: { 'GET care': { code: 'CARE_UNAVAILABLE', status: 404 } } }, { fail: { 'GET care': { code: 'CARE_NOT_SHARED', status: 403 } } },
    { fail: { 'GET classes': { code: 'PRODUCT_FORBIDDEN', status: 403 } } }, { fail: { 'GET classes': { code: 'AUTH_REQUIRED', status: 401 } } },
    { classes: [] }, { classes: [{ id: 'c1', role: 'staff' }] }, { state: care({ textVersions: ['care-v2'] }) },
  ];
  for (const opt of cases) {
    const h = careHarness({ central: fakeCentral(opt) });
    h.ctl.sync(); await tick();
    assert.equal(h.ctl.open(), false, JSON.stringify(opt)); assert.equal(h.ctl.cardHtml(), '');
    const n = h.central.calls.length;
    h.ctl.sync(); h.ctl.sync(); await tick();
    assert.equal(h.central.calls.length, n, '숨긴 뒤에는 다시 부르지 않는다');
    h.ctl.actions.careOpen(); assert.equal(h.page, 'today');
  }
});

test('조정자: 손님 · 다른 주 카드에게는 중앙을 부르지 않는다', async () => {
  const guest = careHarness({ accountId: null }); guest.ctl.sync(); await tick();
  assert.equal(guest.central.calls.length, 0);
  const other = careHarness({ eligible: false }); other.ctl.sync(); await tick();
  assert.equal(other.central.calls.length, 0);
});

test('조정자: 동의 → 이번 주 보내기 → 고치기. 14세 미만은 못 하고 14~17세는 보호자 확인이 있어야 한다', async () => {
  const h = careHarness();
  h.ctl.sync(); await tick();
  assert.equal(h.ctl.open(), true);
  assert.ok(strip(h.ctl.cardHtml()).includes('주간 안부를 시작해요'));
  h.ctl.actions.careOpen(); await tick();
  assert.equal(h.page, 'care');
  let page = h.ctl.page();
  assert.ok(/id="cr-consent-go"[^>]*disabled/.test(page), '나이를 고르기 전에는 눌리지 않는다');
  assert.ok(strip(page).includes('나이를 고르면 시작할 수 있어요'));
  h.age('under14'); h.check('careAgree');
  assert.ok(strip(h.ctl.page()).includes('만 14세 미만은 주간 안부를 쓸 수 없어요'));
  h.ctl.actions.careConsent(); await tick();
  assert.equal(posts(h).length, 0);
  h.age('teen');
  assert.ok(h.ctl.page().includes('id="cr-guardian"'));
  h.ctl.actions.careConsent(); await tick();
  assert.equal(posts(h).length, 0, '보호자 확인 없이는 보내지 않는다');
  h.check('careGuardian'); h.check('careMindOn');
  h.ctl.actions.careConsent(); await tick();
  const consent = posts(h)[0].body;
  assert.deepEqual([consent.scopes, consent.under18, consent.guardianAck], [['checkin', 'mind'], true, true]);
  page = h.ctl.page();
  assert.ok(page.includes('name="cr-mind"'), '몸과 마음 줄이 생긴다');
  assert.ok(/id="cr-send"[^>]*disabled/.test(page));
  h.pick('study', 'hard'); h.pick('money', 'good');
  h.ctl.actions.careSend(); await tick();
  const sent = posts(h)[1].body;
  assert.deepEqual([sent.study, sent.money, sent.mind, sent.baseRevision], ['hard', 'good', null, 0]);
  assert.ok(strip(h.ctl.page()).includes('이번 주 안부를 보냈어요'));
  assert.ok(h.said.includes('이번 주 안부를 보냈어요.'));
  h.ctl.actions.careEdit();
  assert.ok(/id="cr-study-hard"[^>]*checked/.test(h.ctl.page()), '고치기는 보낸 답을 고른 채로 연다');
  h.pick('money', 'mid'); h.ctl.actions.careSend(); await tick();
  assert.equal(h.central.state.answer.revision, 2); assert.equal(h.central.state.answer.money, 'mid');
});

test('조정자: 다른 기기에서 바뀌면 다시 읽고 고른 칸을 남긴다. 응답을 못 받은 뒤에는 먼저 읽어 저장됐는지 본다', async () => {
  const h = careHarness({ central: fakeCentral({ state: care() }) });
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  h.central.state.answer = { week: '2026-11-30', study: 'good', money: 'good', mind: null, revision: 1 };
  h.pick('study', 'mid'); h.pick('money', 'hard');
  h.ctl.actions.careSend(); await tick();
  assert.ok(strip(h.ctl.page()).includes('다른 기기에서 바뀌었어요'));
  h.ctl.actions.careEdit();
  h.pick('study', 'mid'); h.pick('money', 'hard');
  h.central.fail['POST care'] = { code: 'NETWORK', once: true, after: true };
  h.ctl.actions.careSend(); await tick();
  assert.ok(strip(h.ctl.page()).includes('보내지 못했어요'));
  assert.ok(h.ctl.page().includes('다시 보내기'));
  const before = posts(h).length;
  h.ctl.actions.careSend(); await tick();
  assert.equal(posts(h).length, before, '이미 저장됐으면 다시 보내지 않는다');
  assert.ok(strip(h.ctl.page()).includes('이번 주 안부를 보냈어요'));
  assert.equal(h.central.state.answer.revision, 2);
});

test('조정자: 주가 바뀌었으면 고른 칸을 지우고 알린다. 그만하기는 확인을 받는다', async () => {
  const h = careHarness({ central: fakeCentral({ state: care() }) });
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  h.central.state.week = '2026-12-07';
  h.pick('study', 'mid'); h.pick('money', 'mid');
  h.ctl.actions.careSend(); await tick();
  assert.ok(strip(h.ctl.page()).includes('새 주가 시작됐어요'));
  assert.ok(!/name="cr-(study|money)"[^>]*checked/.test(h.ctl.page()), '지난 주의 고른 칸은 지운다');
  const no = careHarness({ central: fakeCentral({ state: care() }), confirm: () => false });
  no.ctl.sync(); await tick(); no.ctl.actions.careOpen(); await tick();
  no.ctl.actions.careStop({ dataset: { scope: 'checkin' } }); await tick();
  assert.equal(posts(no).length, 0);
  h.ctl.actions.careStop({ dataset: { scope: 'checkin' } }); await tick();
  assert.equal(h.central.state.consent.checkin, null);
  assert.ok(h.said.some((m) => m.includes('그만했어요')));
});

test('조정자: 계정이 바뀌면 메모리를 비우고 늦게 온 앞 계정의 응답은 버린다', async () => {
  let release = null;
  const central = fakeCentral({ state: care() }), real = central.classroom;
  const h = careHarness({ central });
  // 앞 계정(acct-1)의 안부 읽기는 늦게 오고, 새 계정(acct-2)은 반이 없다.
  central.classroom = async (...a) => {
    if (h.accountId === 'acct-2' && a[1] === 'classes') return { ok: true, classes: [] };
    if (a[1] === 'care' && !release) await new Promise((r) => { release = r; });
    return real(...a);
  };
  h.ctl.sync(); await tick();
  assert.ok(release, '앞 계정의 안부 읽기가 걸려 있다');
  h.accountId = 'acct-2'; h.ctl.sync(); await tick();
  release(); await tick();
  assert.equal(h.ctl.open(), false, '늦게 온 앞 계정의 응답을 쓰지 않는다');
  assert.equal(h.ctl.cardHtml(), '');
});

test('쪽 글: 판정하는 말 · 경고색이 없고, 답과 상관없이 같은 글과 긴급 연락처가 늘 있다', async () => {
  const h = careHarness({ central: fakeCentral({ state: care({ consent: { checkin: { version: CARE_TEXT_VERSION }, mind: { version: CARE_TEXT_VERSION } }, answer: { week: '2026-11-30', study: 'hard', money: 'hard', mind: 'hard', revision: 1 }, history: [{ week: '2026-11-23', study: 'hard', money: 'mid', mind: 'hard' }] }) }) });
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  const page = h.ctl.page(), text = strip(page);
  // 긴급 연락처의 설명(「범죄 · 위험 신고」)은 판정이 아니라 번호의 쓰임이라 빼고 잰다.
  const own = page.replace(/<details class="cr-sos"[\s\S]*?<\/details>/, '');
  for (const bad of ['위험', '주의', '경고', '심각', 'data-tone="over"', 'data-tone="soon"', ' style=']) assert.ok(!own.includes(bad), bad);
  assert.ok(text.includes('담당 선생님이 보고 필요하면 연락해요. 바로 보지는 않아요.'));
  assert.ok(page.includes('href="tel:112"') && page.includes('href="tel:109"'));
  assert.ok(text.includes('11월 23일 주'));
  const consent = careHarness(); consent.ctl.sync(); await tick(); consent.ctl.actions.careOpen(); await tick();
  assert.ok(consent.ctl.page().includes('href="tel:112"'), '동의 전에도 긴급 연락처가 있다');
  assert.ok(!/undefined|NaN|\[object/.test(page + consent.ctl.page()));
});

/* ── 카본 화면 검수(path-care-screen-20261201)에서 고친 것 ── */

test('반이 둘: 처음에는 안부가 열린 반을 고르고, 안 열린 반으로 바꿔도 쪽은 닫히지 않으며 돌아갈 수 있다', async () => {
  const two = [{ id: 'c1', name: '1반', role: 'learner' }, { id: 'c2', name: '2반', role: 'learner' }];
  const central = fakeCentral({ classes: two, state: care() }), real = central.classroom;
  central.classroom = async (method, route, opts) => { if (route === 'care' && opts.classId === 'c1') throw Object.assign(new Error('x'), { code: 'CARE_NOT_SHARED', status: 403 }); return real(method, route, opts); };
  const h = careHarness({ central });
  h.ctl.sync(); await tick();
  assert.equal(h.ctl.open(), true, '1반은 닫혔어도 2반이 열렸다');
  h.ctl.actions.careOpen(); await tick();
  assert.ok(h.ctl.page().includes('<option value="c2" selected>'));
  h.ctl.change({ dataset: { action: 'careClass' }, value: 'c1', id: 'cr-class' }); await tick();
  assert.equal(h.ctl.open(), true, '쪽은 닫지 않는다');
  const page = h.ctl.page();
  assert.ok(strip(page).includes('이 반은 아직 안부가 열리지 않았어요') && page.includes('id="cr-class"'), '알리고 반 고르기를 남긴다');
  assert.equal(h.focused, 'cr-class');
  h.ctl.change({ dataset: { action: 'careClass' }, value: 'c2', id: 'cr-class' }); await tick();
  assert.ok(strip(h.ctl.page()).includes('이번 주는 어때요?'), '열린 반으로 돌아간다');
  const none = careHarness({ central: Object.assign(fakeCentral({ classes: two }), { classroom: async (m, route) => { if (route === 'classes') return { ok: true, classes: two }; throw Object.assign(new Error('x'), { code: 'CARE_NOT_SHARED', status: 403 }); } }) });
  none.ctl.sync(); await tick();
  assert.equal(none.ctl.open(), false, '열린 반이 하나도 없으면 숨긴다');
});

test('다시 보내기: 응답을 못 받은 뒤 칸을 바꿨으면 바꾼 값을 보낸다', async () => {
  const h = careHarness({ central: fakeCentral({ state: care() }) });
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  h.pick('study', 'good'); h.pick('money', 'good');
  h.central.fail['POST care'] = { code: 'NETWORK', once: true, after: true };
  h.ctl.actions.careSend(); await tick();
  assert.ok(h.ctl.page().includes('다시 보내기'));
  h.pick('money', 'hard');
  h.ctl.actions.careSend(); await tick();
  assert.equal(h.central.state.answer.money, 'hard', '바꾼 값이 저장된다');
  assert.equal(h.central.state.answer.revision, 2);
});

test('보낸 뒤 그만하기가 실패하면 그 화면에 오류가 보인다. 몸과 마음 칸은 비울 수 있다', async () => {
  const state = care({ consent: { checkin: { version: CARE_TEXT_VERSION }, mind: { version: CARE_TEXT_VERSION } }, answer: { week: '2026-11-30', study: 'good', money: 'good', mind: 'hard', revision: 1 } });
  const h = careHarness({ central: fakeCentral({ state }) });
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  h.central.fail['POST care'] = { code: 'NETWORK', once: true };
  h.ctl.actions.careStop({ dataset: { scope: 'mind' } }); await tick();
  const page = h.ctl.page();
  assert.ok(page.includes('id="cr-error"') && strip(page).includes('보내지 못했어요'), '보낸 뒤 화면에도 오류가 있다');
  assert.ok(!page.includes('다시 보내기'), '그만하기 실패는 안부 다시 보내기로 바뀌지 않는다');
  h.ctl.actions.careEdit();
  assert.ok(h.ctl.page().includes('id="cr-mind-clear"'));
  h.ctl.actions.careMindClear();
  assert.ok(!/name="cr-mind"[^>]*checked/.test(h.ctl.page()));
  h.ctl.actions.careSend(); await tick();
  assert.equal(h.central.state.answer.mind, null, '몸과 마음을 비워 보냈다');
});

test('쪽 글: 날짜는 앞자리 0 없이, 초점을 받는 제목, 펼침 표시, 몸과 마음만 켜는 동의의 설명과 그만두기', async () => {
  const h = careHarness({ central: fakeCentral({ state: care({ week: '2026-12-07', consent: { checkin: { version: CARE_TEXT_VERSION } }, history: [{ week: '2026-11-02', study: 'good', money: 'good' }] }) }) });
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  let text = strip(h.ctl.page());
  assert.ok(text.includes('12월 7일에 시작한 주예요') && text.includes('11월 2일 주'), text);
  assert.ok(h.ctl.page().includes('id="cr-week-h" tabindex="-1"'));
  assert.ok(h.ctl.page().includes('class="cr-sos-ic"'));
  h.ctl.actions.careMindStart();
  const page = h.ctl.page(); text = strip(page);
  assert.ok(page.includes('id="cr-consent-h" tabindex="-1"'));
  assert.ok(text.includes('몸과 마음 안부도 할까요?') && text.includes('몸과 마음이 어떤지도'), '제목과 설명이 맞는다');
  assert.ok(page.includes('id="cr-mind-cancel"'));
  h.ctl.actions.careMindCancel();
  assert.ok(strip(h.ctl.page()).includes('이번 주는 어때요?'));
});

/* ── Fable 최종 검수(path-care-screen-20261201)에서 고친 것 ── */

test('기기 시계와 중앙의 주가 달라도 다시 읽기는 한 번뿐이다(F1)', async () => {
  const h = careHarness({ central: fakeCentral({ state: care() }) });
  h.nowMs = new Date('2026-12-07T00:05:00+09:00').getTime(); // 기기는 새 주, 중앙은 아직 11-30
  h.ctl.sync(); await tick();
  const first = h.central.calls.length;
  for (let i = 0; i < 6; i++) { h.ctl.sync(); await tick(); }
  assert.equal(h.central.calls.length, first, '같은 기기 주 안에서는 다시 부르지 않는다');
  h.nowMs = new Date('2026-12-14T00:05:00+09:00').getTime();
  h.ctl.sync(); await tick(); h.ctl.sync(); h.ctl.sync(); await tick();
  assert.equal(h.central.calls.length, first + 2, '기기 주가 바뀌면 한 번(반 목록 · 안부) 다시 읽는다');
});

test('안 열린 반을 본 뒤 오늘로 가도 입구가 남고, 들어오면 열렸던 반으로 돌아간다(F2)', async () => {
  const two = [{ id: 'c1', name: '1반', role: 'learner' }, { id: 'c2', name: '2반', role: 'learner' }];
  const central = fakeCentral({ classes: two, state: care() }), real = central.classroom;
  central.classroom = async (method, route, opts) => { if (route === 'care' && opts.classId === 'c2') throw Object.assign(new Error('x'), { code: 'CARE_NOT_SHARED', status: 403 }); return real(method, route, opts); };
  const h = careHarness({ central });
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  h.ctl.change({ dataset: { action: 'careClass' }, value: 'c2', id: 'cr-class' }); await tick();
  assert.ok(strip(h.ctl.page()).includes('이 반은 아직 안부가 열리지 않았어요'));
  h.page = 'today';
  assert.ok(h.ctl.cardHtml().includes('id="cr-entry"'), '오늘 화면에 입구가 남는다');
  h.ctl.actions.careOpen(); await tick();
  assert.equal(h.page, 'care');
  assert.ok(h.ctl.page().includes('<option value="c1" selected>') && strip(h.ctl.page()).includes('이번 주는 어때요?'));
});

test('첫 읽기가 실패하면 잠시 뒤 다시 읽고, 읽기 실패 쪽에는 다시 읽기 단추가 있다(F3)', async () => {
  const h = careHarness({ central: fakeCentral({ state: care(), fail: { 'GET care': { code: 'BUSY', status: 503, once: true } } }) });
  h.ctl.sync(); await tick();
  assert.equal(h.ctl.cardHtml(), '');
  const n = h.central.calls.length;
  h.ctl.sync(); h.ctl.sync(); await tick();
  assert.equal(h.central.calls.length, n, '곧바로 두드리지 않는다');
  h.nowMs += 61000;
  h.ctl.sync(); await tick();
  assert.ok(h.ctl.cardHtml().includes('id="cr-entry"'), '잠시 뒤 다시 읽어 입구가 생긴다');
  // 반을 바꾸다 읽기에 실패하면 다시 읽기 단추가 보이고, 곧바로 두드리지 않으며, 단추를 누르면 그 반을 다시 읽는다(검수 FA3).
  const two = [{ id: 'c1', name: '1반', role: 'learner' }, { id: 'c2', name: '2반', role: 'learner' }];
  const p = careHarness({ central: fakeCentral({ classes: two, state: care() }) });
  p.ctl.sync(); await tick(); p.ctl.actions.careOpen(); await tick();
  p.central.fail['GET care'] = { code: 'BUSY', status: 503, once: true };
  p.ctl.change({ dataset: { action: 'careClass' }, value: 'c2', id: 'cr-class' }); await tick();
  assert.ok(p.ctl.open());
  assert.ok(p.ctl.page().includes('id="cr-reload"'), '읽기 실패 쪽에 다시 읽기 단추가 있다');
  const m = p.central.calls.length;
  for (let i = 0; i < 5; i++) { p.ctl.sync(); await tick(); }
  assert.equal(p.central.calls.length, m, '그릴 때마다 다시 부르지 않는다');
  p.ctl.actions.careReload(); await tick();
  assert.ok(!p.ctl.page().includes('id="cr-reload"'));
  assert.ok(p.ctl.page().includes('<option value="c2" selected>') && strip(p.ctl.page()).includes('이번 주는 어때요?'), '고른 반을 다시 읽었다');
  assert.equal(p.central.calls.filter((c) => c.route === 'care' && c.classId === 'c2').length, 2);
});

test('보내는 중에 다른 읽기가 끼어들어도 「보내는 중」에 갇히지 않는다(F4)', async () => {
  let release = null;
  const central = fakeCentral({ state: care() }), real = central.classroom;
  const h = careHarness({ central });
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  central.classroom = async (method, route, opts) => { if (method === 'POST' && !release) await new Promise((r) => { release = r; }); return real(method, route, opts); };
  h.pick('study', 'good'); h.pick('money', 'good');
  h.ctl.actions.careSend(); await tick();
  assert.ok(h.ctl.page().includes('보내는 중'));
  h.nowMs = new Date('2026-12-08T09:00:00+09:00').getTime();
  h.ctl.sync(); await tick();
  release(); await tick();
  assert.ok(!h.ctl.page().includes('보내는 중'), '보내기 단추가 풀린다');
});

test('동의 화면도 알림 글을 보이고, 긴급 연락처는 다시 그려도 펼친 채 남는다(F5 · F6)', async () => {
  const h = careHarness({ central: fakeCentral({ state: care() }) });
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  assert.ok(h.ctl.page().includes('data-fold="cr-sos"'));
  h.central.state.consent.checkin = null;
  h.central.state.consentRevision = 'c'.repeat(32);
  h.pick('study', 'good'); h.pick('money', 'good');
  h.central.fail['POST care'] = { code: 'CONSENT_REQUIRED', status: 409, once: true };
  h.ctl.actions.careSend(); await tick();
  const page = h.ctl.page();
  assert.ok(page.includes('id="cr-consent-go"') && strip(page).includes('동의가 바뀌어 다시 동의가 필요해요'), '동의 화면에 알림이 보인다');
});

test('반이 둘일 때 쓰기에서 한 반의 공유가 꺼지면 그 반만 닫고 다른 반은 남는다(F7)', async () => {
  const two = [{ id: 'c1', name: '1반', role: 'learner' }, { id: 'c2', name: '2반', role: 'learner' }];
  const h = careHarness({ central: fakeCentral({ classes: two, state: care() }) });
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  h.central.fail['POST care'] = { code: 'CARE_NOT_SHARED', status: 403, once: true };
  h.pick('study', 'good'); h.pick('money', 'good');
  h.ctl.actions.careSend(); await tick();
  assert.equal(h.ctl.open(), true);
  assert.equal(h.page, 'care');
  assert.ok(strip(h.ctl.page()).includes('이 반은 아직 안부가 열리지 않았어요') && h.ctl.page().includes('id="cr-class"'));
  const one = careHarness({ central: fakeCentral({ state: care() }) });
  one.ctl.sync(); await tick(); one.ctl.actions.careOpen(); await tick();
  one.central.fail['POST care'] = { code: 'CARE_NOT_SHARED', status: 403, once: true };
  one.pick('study', 'good'); one.pick('money', 'good');
  one.ctl.actions.careSend(); await tick();
  assert.equal(one.ctl.open(), false, '반이 하나면 숨긴다');
});

/* ── 다시 검수(path-care-screen-20261201-r2)의 후속 ── */

const twoClasses = [{ id: 'c1', name: '1반', role: 'learner' }, { id: 'c2', name: '2반', role: 'learner' }];
/** c1 · c2 가운데 closed에 든 반은 CARE_NOT_SHARED로 답하는 가짜 중앙. */
function closingCentral(state) {
  const central = fakeCentral({ classes: twoClasses, state }), real = central.classroom;
  central.closed = new Set();
  central.classroom = async (method, route, opts = {}) => {
    if (route === 'care' && central.closed.has(opts.classId)) { central.calls.push({ method, route, classId: opts.classId }); throw Object.assign(new Error('x'), { code: 'CARE_NOT_SHARED', status: 403 }); }
    return real(method, route, opts);
  };
  return central;
}
const sent = { week: '2026-11-30', study: 'hard', money: 'good', mind: null, revision: 1 };

test('입구가 든 반이 닫히면 옛 안부를 버리고 열린 다른 반으로 입구를 잇는다(FA1)', async () => {
  const h = careHarness({ central: closingCentral(care({ answer: sent })) });
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  h.ctl.actions.careEdit(); h.pick('study', 'mid');
  h.central.closed.add('c1');
  h.central.state.answer = null;
  h.ctl.actions.careSend(); await tick();
  assert.ok(strip(h.ctl.page()).includes('이 반은 아직 안부가 열리지 않았어요'));
  h.page = 'today';
  const card = strip(h.ctl.cardHtml());
  assert.ok(card.includes('이번 주 안부를 보내 주세요') && !card.includes('보냈어요'), '닫힌 반의 옛 안부를 입구에 남기지 않는다');
  h.ctl.actions.careOpen(); await tick();
  assert.equal(h.page, 'care');
  assert.ok(h.ctl.page().includes('<option value="c2" selected>'), '열린 반으로 들어간다');

  const none = careHarness({ central: closingCentral(care({ answer: sent })) });
  none.ctl.sync(); await tick(); none.ctl.actions.careOpen(); await tick();
  none.ctl.actions.careEdit(); none.pick('study', 'mid');
  none.central.closed.add('c1'); none.central.closed.add('c2');
  none.ctl.actions.careSend(); await tick();
  none.page = 'today';
  assert.equal(none.ctl.cardHtml(), '', '열린 반이 없으면 입구를 두지 않는다');
  assert.ok(none.ctl.page().includes('id="cr-class"'), '쪽에는 반 고르기가 남는다');
});

test('안 열린 반을 본 채 주가 바뀌면 입구가 든 반을 다시 읽는다(FA2)', async () => {
  const h = careHarness({ central: closingCentral(care({ answer: sent })) });
  h.central.closed.add('c2');
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  h.ctl.change({ dataset: { action: 'careClass' }, value: 'c2', id: 'cr-class' }); await tick();
  h.page = 'today';
  assert.ok(strip(h.ctl.cardHtml()).includes('이번 주 안부를 보냈어요'));
  h.nowMs = new Date('2026-12-08T09:00:00+09:00').getTime();
  h.central.state.week = '2026-12-07'; h.central.state.answer = null;
  h.central.fail['GET care'] = { code: 'BUSY', status: 503, once: true };
  assert.equal(h.ctl.weekChanged(), true);
  h.ctl.sync(); await tick();
  assert.ok(strip(h.ctl.cardHtml()).includes('이번 주 안부를 보냈어요'), '실패하면 앞서 읽은 입구를 둔다');
  const n = h.central.calls.length;
  h.ctl.sync(); h.ctl.sync(); await tick();
  assert.equal(h.central.calls.length, n, '곧바로 두드리지 않는다');
  h.nowMs += 61000;
  h.ctl.sync(); await tick();
  assert.ok(strip(h.ctl.cardHtml()).includes('이번 주 안부를 보내 주세요'), '새 주의 안부로 바뀐다');
  assert.equal(h.ctl.weekChanged(), false);
  h.ctl.sync(); await tick();
  assert.equal(h.central.calls.length, n + 1, '한 번만 다시 읽는다');
  h.ctl.actions.careOpen(); await tick();
  assert.ok(h.ctl.page().includes('<option value="c1" selected>'));
});

/* ── 카본 검수(path-care-screen-20261202)에서 고친 것 ── */

test('다른 열린 반을 찾다 일시 오류가 나면 잠시 뒤 다시 찾는다(A1)', async () => {
  const h = careHarness({ central: closingCentral(care({ answer: sent })) });
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  h.ctl.actions.careEdit(); h.pick('study', 'mid');
  h.central.closed.add('c1'); h.central.state.answer = null;
  const real = h.central.classroom; let busy = true;
  h.central.classroom = async (method, route, opts = {}) => {
    if (busy && route === 'care' && opts.classId === 'c2') { busy = false; throw Object.assign(new Error('x'), { code: 'BUSY', status: 503 }); }
    return real(method, route, opts);
  };
  h.ctl.actions.careSend(); await tick();
  h.page = 'today';
  assert.equal(h.ctl.cardHtml(), '', '찾지 못하는 동안 옛 안부를 두지 않는다');
  h.ctl.sync(); await tick();
  assert.equal(h.ctl.cardHtml(), '', '곧바로 두드리지 않는다');
  h.nowMs += 61000;
  h.ctl.sync(); await tick();
  assert.ok(strip(h.ctl.cardHtml()).includes('이번 주 안부를 보내 주세요'), '잠시 뒤 열린 반을 찾아 입구를 잇는다');
});

test('읽기 실패 화면에 머문 채 주가 바뀌어도 입구가 든 반을 다시 읽는다(A2)', async () => {
  const h = careHarness({ central: closingCentral(care({ answer: sent })) });
  h.ctl.sync(); await tick(); h.ctl.actions.careOpen(); await tick();
  h.central.fail['GET care'] = { code: 'BUSY', status: 503, once: true };
  h.ctl.change({ dataset: { action: 'careClass' }, value: 'c2', id: 'cr-class' }); await tick();
  assert.ok(h.ctl.page().includes('id="cr-reload"'));
  h.page = 'today';
  h.nowMs = new Date('2026-12-08T09:00:00+09:00').getTime();
  h.central.state.week = '2026-12-07'; h.central.state.answer = null;
  h.ctl.sync(); await tick();
  assert.ok(strip(h.ctl.cardHtml()).includes('이번 주 안부를 보내 주세요'), '입구가 새 주로 바뀐다');
  h.ctl.sync(); await tick();
  assert.ok(h.ctl.page().includes('<option value="c2" selected>') && !h.ctl.page().includes('id="cr-reload"'), '그다음 고른 반도 다시 읽는다');
});
