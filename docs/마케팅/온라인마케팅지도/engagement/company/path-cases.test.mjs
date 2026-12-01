import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { Store } from './store.mjs';
import { recordWorkspaceOwner } from './workspace-owner.mjs';
import { createPathCases, PATH_CASE_KINDS, PATH_CASE_LIMITS } from './path-cases.mjs';
import { ticketPayload, briefHashInput, CASE_CONSENT_VERSION } from '../../../../../experiences/path-app/ask-shape.mjs';

// 시험 자료는 모두 지어낸 것이다(실제 학생 대화 아님).
const KEY = 'synthetic-path-case-ticket-key-0123456789abcdef';
const LIVENESS_KEY = 'synthetic-account-liveness-key-0123456789abcdef';
const DAY = 86400000;
const brief = (o = {}) => ({ situation: '몽골에서 고등학교를 마쳤고 전북대 학부 2027년 3월 입학을 준비해요.', wants: '원서 서류를 함께 준비해 주세요.',
  ai_done: [{ text: '전북대 학부의 한국어 조건을 안내했어요.', cites: ['prog-jbnu-ug'] }], open: ['추천서를 누구에게 받을지 정하지 못했어요.'],
  tasks: [{ do: '원서 서류 목록을 학생과 함께 확인하기', why: '학생 사정에 맞춘 판단이 필요해요.', by: '2027-01-15' }, { do: '추천서 받을 사람 정하기', why: '사람이 학생과 이야기해야 해요.', by: null }], ...o });

function fixture(t, { env: extraEnv = {}, start = '2026-11-27T01:00:00.000Z', fetchImpl, translator = null } = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'synk-path-cases-'));
  const store = new Store(directory);
  let stamp = Date.parse(start);
  const env = { PATH_CASES_ENABLED: 'true', PATH_CASE_TICKET_KEY: KEY, PATH_CASES_ALLOW: '*', ...extraEnv };
  const urgentCalls = [], ownerAlerts = [], changes = [];
  const make = (name, role, memberships) => { const row = store.createUser({ name, email: name + '@path.example.test', role }); const next = { ...row, ...(memberships ? { workspaceProfile: { version: 1, memberships, duties: [], revision: 1 } } : {}) }; store.put('users', row.id, next); return next; };
  const users = {
    owner: make('주인', 'admin'), admin: make('다른관리자', 'admin'),
    counselor: make('상담1', 'member', [{ company: 'PATH', role: 'counselor' }]), counselor2: make('상담2', 'member', [{ company: 'PATH', role: 'counselor' }]),
    manager: make('책임자', 'manager', [{ company: 'PATH', role: 'manager' }]), operations: make('운영', 'member', [{ company: 'PATH', role: 'operations' }]),
    viewer: make('보기', 'viewer', [{ company: 'PATH', role: 'counselor' }]),
  };
  recordWorkspaceOwner(store, users.owner, { at: start, setBy: 'test' });
  const cases = createPathCases({ store, env, clock: () => new Date(stamp).toISOString(), fetchImpl, translator,
    onUrgent: (row, target) => urgentCalls.push({ id: row.id, target }), ownerAlert: text => ownerAlerts.push(text), onChange: ids => changes.push(ids) });
  t.after(() => { store.close(); assert.equal(dirname(resolve(directory)), resolve(tmpdir())); assert.ok(basename(directory).startsWith('synk-path-cases-')); rmSync(directory, { recursive: true, force: true }); });
  const student = (id = randomUUID()) => ({ synkUserId: id, subject: randomUUID(), name: '지어낸 학생' });
  function ticketFor(who, briefKo, o = {}, deadline = '2027-01-15') {
    const t = { sub: who.synkUserId, kind: 'act', exp: stamp + 9 * 60000, nonce: randomUUID(), brief_hash: createHash('sha256').update(briefHashInput(briefKo, deadline)).digest('hex'), ...o };
    return { ...t, sig: createHmac('sha256', KEY).update(ticketPayload(t)).digest('base64url') };
  }
  function handoff(who, o = {}) {
    const briefKo = o.brief_ko || brief(), ticket = o.ticket || ticketFor(who, briefKo, o.ticketFields || {});
    return { mode: 'handoff', request_id: o.request_id || randomUUID(), lang: o.lang || 'mn', consent: CASE_CONSENT_VERSION, ticket, brief_ko: o.sendBrief || briefKo,
      brief_student: brief({ situation: 'Монголд сургуулиа төгссөн.', wants: 'Бичиг баримтаа хамт бэлдээрэй.' }), deadline: '2027-01-15', edits: o.edits || [], note: null, ...(o.extra || {}) };
  }
  const urgent = (o = {}) => ({ mode: 'urgent', request_id: randomUUID(), lang: 'mn', consent: CASE_CONSENT_VERSION, age: 'adult', guardian: false, last: null, ...o });
  const teen = (o = {}) => ({ mode: 'teen', request_id: randomUUID(), lang: 'mn', consent: CASE_CONSENT_VERSION, age: 'teen', guardian: true, kind: 'act', note: 'Сургуульд орох талаар асуумаар байна.', ...o });
  return { store, cases, env, users, student, ticketFor, handoff, urgent, teen, urgentCalls, ownerAlerts, changes, advance: ms => { stamp += ms; }, now: () => stamp };
}
const code = c => error => error.code === c;

test('증표: 맞는 증표만 받고 위조 · 만료 · 재사용 · 계정 불일치 · 요약 해시 불일치 · 열쇠 없음은 거절한다', t => {
  const f = fixture(t), s = f.student();
  const forged = f.handoff(s); forged.ticket.sig = forged.ticket.sig.slice(0, -2) + (forged.ticket.sig.endsWith('AA') ? 'BB' : 'AA');
  assert.throws(() => f.cases.studentCreate(s, forged), code('CASE_TICKET_FORGED'));
  const otherKey = f.handoff(s); const t2 = { ...otherKey.ticket }; delete t2.sig; otherKey.ticket.sig = createHmac('sha256', 'another-key-that-is-long-enough-000000').update(ticketPayload(t2)).digest('base64url');
  assert.throws(() => f.cases.studentCreate(s, otherKey), code('CASE_TICKET_FORGED'));
  assert.throws(() => f.cases.studentCreate(s, f.handoff(s, { ticketFields: { exp: f.now() - 1000 } })), code('CASE_TICKET_EXPIRED'));
  assert.throws(() => f.cases.studentCreate(s, f.handoff(f.student())), code('CASE_TICKET_ACCOUNT'));
  const changed = f.handoff(s); changed.brief_ko = brief({ wants: '장학금을 꼭 받게 해 주세요.' });
  assert.throws(() => f.cases.studentCreate(s, changed), code('CASE_TICKET_BRIEF'));
  assert.equal(f.store.count(PATH_CASE_KINDS.cases), 0);
  const good = f.handoff(s), made = f.cases.studentCreate(s, good);
  assert.equal(made.status, 201); assert.equal(made.body.case.status, 'new'); assert.equal(made.body.case.kind, 'act');
  // 같은 증표를 다른 요청 번호로 다시 내면 nonce가 막는다.
  assert.throws(() => f.cases.studentCreate(s, { ...good, request_id: randomUUID() }), code('CASE_TICKET_USED'));
  // 로그인 주체(sub)로 서명한 증표도 같은 토큰의 것이면 받는다.
  const s2 = f.student(), bySubject = f.handoff(s2, { ticketFields: { sub: s2.subject } });
  assert.equal(f.cases.studentCreate(s2, bySubject).status, 201);
  delete f.env.PATH_CASE_TICKET_KEY;
  assert.throws(() => f.cases.studentCreate(f.student(), f.handoff(f.student())), error => error.status === 503 || error.code === 'CASE_TICKET_NOT_CONFIGURED');
});

test('권한: PATH 상담 담당 · 책임자 · 회사 주인만, 담당은 자기 건만. operations · 다른 관리자 · viewer는 거절', t => {
  const f = fixture(t), s = f.student(), made = f.cases.studentCreate(s, f.handoff(s)).body.case;
  for (const name of ['operations', 'admin', 'viewer']) {
    assert.throws(() => f.cases.list(f.users[name]), error => error.status === 403, name);
    assert.throws(() => f.cases.detail(f.users[name], made.id), error => error.status === 403, name);
    assert.deepEqual(f.cases.today(f.users[name]), [], name);
  }
  // 기본 담당은 회사 주인.
  assert.equal(f.cases.list(f.users.owner).items[0].assigneeId, f.users.owner.id);
  assert.equal(f.cases.list(f.users.counselor).items.length, 0);
  assert.throws(() => f.cases.detail(f.users.counselor, made.id), error => error.status === 404);
  const rev = f.cases.list(f.users.manager).items[0].revision;
  assert.throws(() => f.cases.assign(f.users.counselor, made.id, { revision: rev, assigneeId: f.users.counselor.id }), error => error.status === 403);
  assert.throws(() => f.cases.assign(f.users.manager, made.id, { revision: rev, assigneeId: f.users.operations.id }), code('CASE_ASSIGNEE'));
  const assigned = f.cases.assign(f.users.manager, made.id, { revision: rev, assigneeId: f.users.counselor.id }).case;
  assert.equal(assigned.assigneeId, f.users.counselor.id);
  assert.equal(f.cases.list(f.users.counselor).items.length, 1);
  assert.equal(f.cases.list(f.users.counselor2).items.length, 0);
  assert.throws(() => f.cases.assign(f.users.counselor, made.id, { revision: assigned.revision, assigneeId: f.users.counselor2.id }), error => error.status === 403);
  // 담당이 열면 보는 중, 연 기록은 건 밖에 남는다.
  const opened = f.cases.detail(f.users.counselor, made.id).case;
  assert.equal(opened.status, 'reviewing');
  assert.equal(f.store.all(PATH_CASE_KINDS.views).filter(row => row.caseId === made.id && row.userId === f.users.counselor.id).length, 1);
  // 지우기는 회사 주인만.
  assert.throws(() => f.cases.eraseCheck(f.users.manager, made.id, { revision: opened.revision }), error => error.status === 403);
  // 담당자가 PATH 소속에서 빠지면 열린 건은 회사 주인에게.
  f.store.put('users', f.users.counselor.id, { ...f.store.get('users', f.users.counselor.id), workspaceProfile: { version: 1, memberships: [{ company: 'PATH', role: 'operations' }], duties: [], revision: 2 } });
  assert.equal(f.cases.list(f.users.owner).items[0].assigneeId, f.users.owner.id);
  // 목록 읽기는 저장을 바꾸지 않는다. 담당 돌려놓기는 보관 정리가 한다.
  f.cases.maintain();
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, made.id).assigneeId, f.users.owner.id);
});

test('스위치가 꺼지면 새 건 · 새 글은 막고 읽기 · 지우기 · 정리는 된다. 허용 목록이 있으면 그 계정만 새 건', t => {
  const f = fixture(t), s = f.student(), made = f.cases.studentCreate(s, f.handoff(s)).body.case;
  f.env.PATH_CASES_ENABLED = 'TRUE';
  assert.deepEqual(f.cases.status(), { open: false });
  assert.throws(() => f.cases.studentCreate(f.student(), f.urgent()), code('PATH_CASES_CLOSED'));
  assert.throws(() => f.cases.studentMessage(s, made.id, { request_id: randomUUID(), text: 'Сайн байна уу' }), code('PATH_CASES_CLOSED'));
  assert.equal(f.cases.studentList(s).cases.length, 1);
  assert.equal(f.cases.studentRead(s, made.id).case.id, made.id);
  f.cases.maintain();
  assert.deepEqual(f.cases.studentDelete(s, made.id), { ok: true, deleted: true, id: made.id, purge: 'pending' });
  assert.equal(f.cases.studentList(s).cases.length, 0);
  assert.equal(f.store.get(PATH_CASE_KINDS.tombstones, made.id).reason, 'student');
  f.env.PATH_CASES_ENABLED = 'true';
  const allowed = f.student(); f.env.PATH_CASES_ALLOW = allowed.synkUserId + ', ' + randomUUID();
  assert.throws(() => f.cases.studentCreate(f.student(), f.urgent()), code('PATH_CASES_NOT_ALLOWED'));
  assert.equal(f.cases.studentCreate(allowed, f.urgent()).status, 201);
});

test('열린 건은 하나: 급함은 열린 건에 표시를 올리고 바로 알린다. 모델이 못 본 글은 「위험 확인 필요」로 알린다', t => {
  const f = fixture(t), s = f.student(), made = f.cases.studentCreate(s, f.handoff(s)).body.case;
  assert.equal(f.urgentCalls.length, 0);
  assert.throws(() => f.cases.studentCreate(s, f.teen()), code('CASE_OPEN_EXISTS'));
  const merged = f.cases.studentCreate(s, f.urgent({ last: 'Намайг зодсон, айж байна.' }));
  assert.equal(merged.status, 200); assert.equal(merged.body.merged, true); assert.equal(merged.body.case.id, made.id); assert.equal(merged.body.case.urgent, true);
  assert.equal(f.store.count(PATH_CASE_KINDS.cases), 1);
  assert.deepEqual(f.urgentCalls, [{ id: made.id, target: f.users.owner.id }]);
  const alerts = f.cases.notifications(f.users.owner);
  assert.equal(alerts.length, 1); assert.equal(alerts[0].title, 'PATH 급함 상담'); assert.equal(alerts[0].text, ''); assert.match(alerts[0].href, new RegExp(made.id));
  assert.doesNotMatch(JSON.stringify(alerts), /зодсон|원서/);
  assert.deepEqual(f.cases.notifications(f.users.operations), []);
  // 목록 맨 위는 급함.
  const s2 = f.student(); f.cases.studentCreate(s2, f.handoff(s2, { brief_ko: brief({ tasks: [{ do: '서류 보기', why: '사람 판단', by: '2026-12-01' }] }) }));
  assert.equal(f.cases.list(f.users.owner).items[0].id, made.id);
  // 새 급함 건(열린 건 없음)과, 번역기가 없을 때(모델이 위험 여부를 못 봄) 열린 건에 쓴 글.
  const s3 = f.student(), fresh = f.cases.studentCreate(s3, f.urgent()).body.case;
  assert.equal(fresh.kind, 'urgent'); assert.equal(fresh.urgent, true);
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, fresh.id).urgentWhy, 'danger');
  const s4 = f.student(), calm = f.cases.studentCreate(s4, f.teen()).body.case;
  // 낱말로 짐작하지 않는다: 평범한 메모도 「위험 확인 필요」로 사람이 읽게 한다. 학생 화면에는 급함으로 보이지 않는다.
  assert.equal(calm.urgent, false);
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, calm.id).urgentWhy, 'unchecked');
  const calls = f.urgentCalls.length;
  f.cases.studentMessage(s4, calm.id, { request_id: randomUUID(), text: 'Thank you, see you tomorrow.' });
  assert.equal(f.urgentCalls.length, calls + 1);
  assert.equal(f.cases.list(f.users.owner).items.find(row => row.id === calm.id).urgentWhy, 'unchecked');
  assert.ok(f.cases.notifications(f.users.owner).some(row => row.href.endsWith(calm.id) && row.title === 'PATH 위험 확인 필요'));
  assert.equal(f.cases.studentList(s4).cases[0].urgent, false);
  // 상세를 열면 그 사람의 급함 알림은 읽음.
  f.cases.detail(f.users.owner, made.id);
  assert.equal(f.cases.notifications(f.users.owner).find(row => row.href.endsWith(made.id)).unread, false);
});

test('갈래별 주간 횟수: stuck은 한 사람 주 1번, 증표 없는 급함 · 14~17세는 하루 3번 · 주 5번', t => {
  const f = fixture(t), s = f.student();
  const close = id => { const rev = f.store.get(PATH_CASE_KINDS.cases, id).revision; f.cases.close(f.users.owner, id, { revision: rev }); };
  const first = f.cases.studentCreate(s, f.handoff(s, { ticketFields: { kind: 'stuck' } })).body.case;
  assert.equal(first.kind, 'stuck'); close(first.id);
  assert.throws(() => f.cases.studentCreate(s, f.handoff(s, { ticketFields: { kind: 'stuck' } })), code('CASE_LIMIT'));
  f.advance(7 * DAY + 1000);
  close(f.cases.studentCreate(s, f.handoff(s, { ticketFields: { kind: 'stuck' } })).body.case.id);
  const t2 = f.student();
  for (let i = 0; i < PATH_CASE_LIMITS.noTicketDaily; i++) close(f.cases.studentCreate(t2, f.urgent()).body.case.id);
  assert.throws(() => f.cases.studentCreate(t2, f.urgent()), code('CASE_LIMIT'));
  assert.throws(() => f.cases.studentCreate(t2, f.teen()), code('CASE_LIMIT'));
  f.advance(DAY + 1000);
  for (let i = 0; i < 2; i++) close(f.cases.studentCreate(t2, f.teen()).body.case.id);
  assert.throws(() => f.cases.studentCreate(t2, f.urgent()), code('CASE_LIMIT'), '주 5번');
});

test('중복: 같은 요청 번호의 건 · 글은 한 번만. 글 1,000자 · 건당 글 100개, 한도에서도 직원 답 하나와 끝내기는 된다', t => {
  const f = fixture(t), s = f.student(), body = f.handoff(s);
  const made = f.cases.studentCreate(s, body).body.case;
  const again = f.cases.studentCreate(s, body);
  assert.equal(again.body.duplicate, true); assert.equal(again.body.case.id, made.id); assert.equal(f.store.count(PATH_CASE_KINDS.cases), 1);
  const request = randomUUID();
  f.cases.studentMessage(s, made.id, { request_id: request, text: 'Баярлалаа, хүлээж байна.' });
  f.cases.studentMessage(s, made.id, { request_id: request, text: 'Баярлалаа, хүлээж байна.' });
  assert.equal(f.cases.studentList(s).cases[0].messages.length, 1);
  assert.throws(() => f.cases.studentMessage(s, made.id, { request_id: randomUUID(), text: 'ㄱ'.repeat(1001) }), code('CASE_BAD_MESSAGE'));
  assert.throws(() => f.cases.studentMessage(f.student(), made.id, { request_id: randomUUID(), text: '남의 건' }), error => error.status === 404);
  // 학생 글의 번호는 서버가 다시 가린다.
  f.cases.studentMessage(s, made.id, { request_id: randomUUID(), text: '여권 E1234567 입니다' });
  assert.doesNotMatch(JSON.stringify(f.cases.studentList(s)), /E1234567/);
  for (let i = 2; i < PATH_CASE_LIMITS.messages; i++) f.cases.studentMessage(s, made.id, { request_id: randomUUID(), text: '글 ' + i });
  assert.throws(() => f.cases.studentMessage(s, made.id, { request_id: randomUUID(), text: '하나 더' }), code('CASE_FULL'));
  let rev = f.store.get(PATH_CASE_KINDS.cases, made.id).revision;
  const replied = f.cases.reply(f.users.owner, made.id, { revision: rev, request_id: randomUUID(), text: '서류 목록을 보내 드릴게요.', textStudent: 'Бичиг баримтын жагсаалт илгээнэ.' }).case;
  assert.equal(replied.status, 'answered');
  assert.throws(() => f.cases.reply(f.users.owner, made.id, { revision: replied.revision, request_id: randomUUID(), text: '하나 더' }), code('CASE_FULL'));
  assert.equal(f.cases.close(f.users.owner, made.id, { revision: replied.revision }).case.status, 'closed');
  const view = f.cases.studentList(s).cases[0];
  assert.equal(view.messages.at(-1).text, 'Бичиг баримтын жагсаалт илгээнэ.'); assert.equal(view.unread, 1);
});

test('상태 전이: 새 상담 → 보는 중 → 답 보냄 → 학생 새 글이면 보는 중 → 끝남. 끝난 건에는 글을 받지 않는다', t => {
  const f = fixture(t), s = f.student(), made = f.cases.studentCreate(s, f.handoff(s)).body.case;
  let c = f.cases.detail(f.users.owner, made.id).case; assert.equal(c.status, 'reviewing');
  c = f.cases.reply(f.users.owner, made.id, { revision: c.revision, request_id: randomUUID(), text: '확인했어요.' }).case; assert.equal(c.status, 'answered');
  f.cases.studentRead(s, made.id);
  assert.equal(f.cases.studentList(s).cases[0].unread, 0);
  f.cases.studentMessage(s, made.id, { request_id: randomUUID(), text: 'Асуулт байна.' });
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, made.id).status, 'reviewing');
  c = f.cases.detail(f.users.owner, made.id).case;
  assert.throws(() => f.cases.close(f.users.owner, made.id, { revision: c.revision - 1 }), code('CASE_REVISION'));
  c = f.cases.close(f.users.owner, made.id, { revision: c.revision }).case;
  assert.throws(() => f.cases.studentMessage(s, made.id, { request_id: randomUUID(), text: '더' }), code('CASE_CLOSED'));
  // 다시 연결하면 새 건.
  assert.equal(f.cases.studentCreate(s, f.handoff(s)).status, 201);
});

test('오늘 할 일: 할 일 글을 싣지 않고 「PATH 상담 할 일 · 기한 · 건 링크」만, 담당자에게만', t => {
  const f = fixture(t), s = f.student(), made = f.cases.studentCreate(s, f.handoff(s)).body.case;
  const rows = f.cases.today(f.users.owner);
  assert.equal(rows.length, 2);
  for (const row of rows) { assert.equal(row.title, 'PATH 상담 할 일'); assert.equal(row.href, '/?tab=workroom&section=tools&tool=path-cases&caseId=' + made.id); }
  assert.equal(rows[0].date, '2027-01-15'); assert.equal(rows[1].date, '2027-01-15');
  assert.doesNotMatch(JSON.stringify(rows), /원서|추천서|사정|몽골/);
  assert.deepEqual(f.cases.today(f.users.manager), [], '책임자라도 자기 담당 건만');
  // 할 일을 다 하면 끝내기를 묻는 줄 하나.
  let c = f.cases.detail(f.users.owner, made.id).case;
  for (const task of c.tasks) c = f.cases.task(f.users.owner, made.id, { revision: c.revision, action: 'done', taskId: task.id, note: '학생과 통화함' }).case;
  assert.deepEqual(f.cases.today(f.users.owner).map(row => row.title), ['PATH 상담 끝내기 확인']);
  c = f.cases.task(f.users.owner, made.id, { revision: c.revision, action: 'add', do: '비자 서류 안내 링크 보내기' }).case;
  assert.equal(c.tasks.length, 3);
  c = f.cases.task(f.users.owner, made.id, { revision: c.revision, action: 'remove', taskId: c.tasks[2].id }).case;
  assert.equal(c.tasks.length, 2);
  assert.equal(f.store.count('companyWork'), 0, '할 일을 companyWork에 복사하지 않는다');
});

test('보관 정리: 끝난 건은 76일에 알림 표시, 90일에 지움(내용 없는 줄 1년), 180일 쓰지 않은 열린 건은 끝냄', t => {
  const f = fixture(t), s = f.student(), made = f.cases.studentCreate(s, f.handoff(s)).body.case;
  const idleStudent = f.student(), idle = f.cases.studentCreate(idleStudent, f.urgent()).body.case;
  const rev = f.store.get(PATH_CASE_KINDS.cases, made.id).revision;
  f.cases.close(f.users.owner, made.id, { revision: rev });
  f.advance(75 * DAY); f.cases.maintain();
  assert.equal(f.cases.studentList(s).cases[0].delete_soon, false);
  f.advance(1 * DAY + 1000); f.cases.maintain();
  assert.equal(f.cases.studentList(s).cases[0].delete_soon, true);
  f.advance(14 * DAY); f.cases.maintain();
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, made.id), null);
  const stone = f.store.get(PATH_CASE_KINDS.tombstones, made.id);
  assert.deepEqual(Object.keys(stone).sort(), ['closedDay', 'createdDay', 'erasedAt', 'id', 'kind', 'purged', 'reason', 'taskCount']);
  assert.equal(stone.taskCount, 2); assert.equal(stone.kind, 'act'); assert.equal(stone.reason, 'retention');
  // 급함 건은 학생이 확인(목록 읽기)해도 직원이 아무도 쓰지 않으면 180일에 끝낸다(updatedAt 기준).
  assert.equal(f.cases.studentList(idleStudent).cases[0].id, idle.id);
  f.advance(90 * DAY + 1000); f.cases.maintain();
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, idle.id).status, 'closed');
  f.advance(366 * DAY); f.cases.maintain();
  assert.equal(f.store.get(PATH_CASE_KINDS.tombstones, made.id), null);
});

test('계정 정리: 서명한 머리말로 묻고, gone은 지우고 leaving은 숨기고, 모름 · 실패는 두고, 한 번에 gone이 많으면 멈춘다', async t => {
  let answer = {}, failNext = false; const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const time = init.headers['X-Synk-Liveness-Time'], bodyHash = createHash('sha256').update(init.body).digest('hex');
    assert.equal(init.headers['X-Synk-Liveness-Signature'], createHmac('sha256', LIVENESS_KEY).update(['path-liveness.v1', time, bodyHash].join('\u001F')).digest('base64url'));
    assert.equal(init.headers.Authorization, 'Bearer sb_publishable_synthetic_talk_anon'); assert.equal(init.headers.apikey, 'sb_publishable_synthetic_talk_anon');
    const { action, ids } = JSON.parse(init.body); assert.equal(action, 'account-liveness'); assert.ok(ids.length <= 100);
    if (failNext) return new Response('{}', { status: 502 });
    return Response.json({ results: Object.fromEntries(ids.filter(id => answer[id]).map(id => [id, answer[id]])) });
  };
  const f = fixture(t, { env: { ACCOUNT_LIVENESS_KEY: LIVENESS_KEY, SYNK_TALK_ANON_KEY: 'sb_publishable_synthetic_talk_anon', PATH_ACCOUNT_LIVENESS_URL: 'https://talk.example.test/functions/v1/synk-account' }, fetchImpl });
  const students = Array.from({ length: 10 }, () => f.student());
  const made = students.map(s => f.cases.studentCreate(s, f.urgent()).body.case);
  assert.deepEqual(await f.cases.liveness(), { asked: 0, gone: 0, leaving: 0, present: 0 }, '24시간 안에 학생이 확인한 건은 묻지 않는다');
  f.advance(DAY + 1000);
  // 대량 gone: 3명 → 멈춤, 아무것도 지우지 않음, 관리자 알림.
  answer = Object.fromEntries(students.slice(0, 3).map(s => [s.synkUserId, 'gone']));
  const stopped = await f.cases.liveness();
  assert.equal(stopped.stopped, true); assert.equal(f.store.count(PATH_CASE_KINDS.cases), 10); assert.equal(f.ownerAlerts.length, 1);
  assert.equal(f.store.get('settings', 'pathCaseState').livenessStatus, 'stopped');
  assert.deepEqual(await f.cases.liveness(), { skipped: 'not-due' });
  // 실패하면 아무것도 바꾸지 않는다.
  f.advance(DAY + 1000); failNext = true;
  assert.equal((await f.cases.liveness()).failed, true); assert.equal(f.store.count(PATH_CASE_KINDS.cases), 10);
  // gone 1(10% · 3건 미만) · leaving 1 · present 7 · 모름 1.
  f.advance(DAY + 1000); failNext = false;
  answer = { [students[0].synkUserId]: 'gone', [students[1].synkUserId]: 'leaving', ...Object.fromEntries(students.slice(2, 9).map(s => [s.synkUserId, 'present'])) };
  const done = await f.cases.liveness();
  assert.deepEqual(done, { asked: 10, gone: 1, leaving: 1, present: 7 });
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, made[0].id), null); assert.equal(f.store.get(PATH_CASE_KINDS.tombstones, made[0].id).reason, 'account-gone');
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, made[1].id).hidden, true);
  assert.ok(!f.cases.list(f.users.manager).items.some(row => row.id === made[1].id), 'leaving 건은 직원 목록에서 숨긴다');
  assert.equal(f.cases.list(f.users.owner).items.find(row => row.id === made[1].id)?.hidden, true, '회사 주인은 숨긴 건을 보고 지울 수 있다');
  assert.ok(f.store.get(PATH_CASE_KINDS.cases, made[9].id), '모르는 계정은 지우지 않는다');
  assert.ok(calls.every(call => call.url === 'https://talk.example.test/functions/v1/synk-account'));
  // 학생이 다시 오면 숨김이 풀린다.
  f.cases.studentList(students[1]);
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, made[1].id).hidden, false);
});

test('두 단계 지우기: 회사 주인의 확인 번호가 있어야 지우고, 다시 불러도 같은 답', t => {
  const f = fixture(t), s = f.student(), made = f.cases.studentCreate(s, f.handoff(s)).body.case;
  const rev = f.store.get(PATH_CASE_KINDS.cases, made.id).revision;
  const check = f.cases.eraseCheck(f.users.owner, made.id, { revision: rev }).erasure;
  const altered = check.token.slice(0, -1) + (check.token.endsWith('a') ? 'b' : 'a');
  assert.throws(() => f.cases.erase(f.users.owner, made.id, { revision: rev, token: altered }), code('CASE_ERASE_CONFIRM'));
  f.advance(11 * 60000);
  assert.throws(() => f.cases.erase(f.users.owner, made.id, { revision: rev, token: check.token }), code('CASE_ERASE_CONFIRM'));
  const fresh = f.cases.eraseCheck(f.users.owner, made.id, { revision: rev }).erasure;
  assert.equal(f.cases.erase(f.users.owner, made.id, { revision: rev, token: fresh.token }).erased.id, made.id);
  assert.deepEqual(f.cases.erase(f.users.owner, made.id, { revision: rev, token: fresh.token }).erased, { id: made.id, repeated: true, purge: 'pending' });
  assert.equal(f.cases.studentList(s).cases.length, 0);
  // 정리 상태는 건마다 표식으로 본다: 시계가 멈춰 있어도(같은 밀리초) 자른 뒤에는 done, 그 뒤에 지운 건은 pending.
  f.cases.maintain();
  assert.equal(f.cases.erase(f.users.owner, made.id, { revision: rev, token: fresh.token }).erased.purge, 'done');
  const u = f.student(), other = f.cases.studentCreate(u, f.handoff(u)).body.case, rev2 = f.store.get(PATH_CASE_KINDS.cases, other.id).revision;
  const token2 = f.cases.eraseCheck(f.users.owner, other.id, { revision: rev2 }).erasure.token;
  f.cases.erase(f.users.owner, other.id, { revision: rev2, token: token2 });
  assert.equal(f.cases.erase(f.users.owner, other.id, { revision: rev2, token: token2 }).erased.purge, 'pending');
  assert.equal(f.cases.erase(f.users.owner, made.id, { revision: rev, token: fresh.token }).erased.purge, 'done');
  // purged 칸이 없는 지운 줄(앞 판이 남긴 줄)은 다음 자르기 전까지 pending이다.
  const old = { ...f.store.get(PATH_CASE_KINDS.tombstones, made.id) }; delete old.purged;
  f.store.put(PATH_CASE_KINDS.tombstones, made.id, old);
  assert.equal(f.cases.erase(f.users.owner, made.id, { revision: rev, token: fresh.token }).erased.purge, 'pending');
  f.cases.maintain();
  assert.equal(f.cases.erase(f.users.owner, made.id, { revision: rev, token: fresh.token }).erased.purge, 'done');
});

test('번역: 학생 글은 한국어 번역을 덧붙이고, 번역이 없으면 원문만 둔다', async t => {
  const seen = [];
  const translator = { configured: () => true, translate: async (texts, { to }) => { seen.push({ texts, to }); return texts.map(text => '[번역] ' + text); } };
  const f = fixture(t, { translator }), s = f.student();
  const made = f.cases.studentCreate(s, f.teen()).body.case;
  f.cases.studentMessage(s, made.id, { request_id: randomUUID(), text: 'Сайн байна уу?' });
  await f.cases.waitForIdle();
  const c = f.cases.detail(f.users.owner, made.id).case;
  assert.equal(c.noteKo, '[번역] Сургуульд орох талаар асуумаар байна.');
  assert.equal(c.messages[0].text, 'Сайн байна уу?'); assert.equal(c.messages[0].textKo, '[번역] Сайн байна уу?');
  assert.deepEqual((await f.cases.translateDraft(f.users.owner, made.id, { text: '서류를 확인했어요.' })), { text: '[번역] 서류를 확인했어요.', lang: 'mn' });
  assert.equal(seen.at(-1).to, 'mn');
  const g = fixture(t), s2 = g.student(), plain = g.cases.studentCreate(s2, g.teen()).body.case;
  await g.cases.waitForIdle();
  assert.equal(g.cases.detail(g.users.owner, plain.id).case.noteKo, null);
});

test('검수 고침(11-27): 허용 목록 · 기한 · 학생이 뺀 할 일 · 급함 알림 넘기기 · 접수 줄 · 한도 찬 급함 글', t => {
  // 허용 목록에 SYNK ID 꼴이 아닌 값이 하나라도 있으면 아무도 받지 않는다.
  const f = fixture(t, { env: { PATH_CASES_ALLOW: 'not-a-uuid' } }), s = f.student();
  assert.throws(() => f.cases.studentCreate(s, f.handoff(s)), code('PATH_CASES_NOT_ALLOWED'));
  f.env.PATH_CASES_ALLOW = s.synkUserId + ', typo';
  assert.throws(() => f.cases.studentCreate(s, f.handoff(s)), code('PATH_CASES_NOT_ALLOWED'));
  // 비우거나 빼면 아무도 받지 않는다. '*'이면 모두에게 연다.
  f.env.PATH_CASES_ALLOW = '';
  assert.throws(() => f.cases.studentCreate(s, f.handoff(s)), code('PATH_CASES_NOT_ALLOWED'));
  delete f.env.PATH_CASES_ALLOW;
  assert.throws(() => f.cases.studentCreate(s, f.handoff(s)), code('PATH_CASES_NOT_ALLOWED'));
  f.env.PATH_CASES_ALLOW = '*';
  // 증표는 기한까지 묶는다: 기한을 바꿔 보내면 거절한다.
  const moved = f.handoff(s); moved.deadline = '2027-01-14';
  assert.throws(() => f.cases.studentCreate(s, moved), code('CASE_TICKET_BRIEF'));
  // 학생이 첫 할 일을 빼면 직원 상세와 남은 할 일에서 빠진다.
  const made = f.cases.studentCreate(s, f.handoff(s, { edits: [{ field: 'task', index: 0, text: '', text_ko: null }] }));
  const id = made.body.case.id;
  const d = f.cases.detail(f.users.owner, id).case;
  assert.equal(d.tasks.length, brief().tasks.length - 1);
  // 접수 줄에는 SYNK ID를 그대로 두지 않는다.
  assert.ok(f.store.all(PATH_CASE_KINDS.intake).every(row => row.synkUserId !== s.synkUserId));
  // 급함 건을 다른 담당에게 넘기면 새 담당이 급함 알림을 받고, 볼 수 없게 된 사람의 알림은 보이지 않는다.
  const u = f.student(), urgentCase = f.cases.studentCreate(u, f.urgent()).body.case;
  const before = f.cases.detail(f.users.owner, urgentCase.id).case;
  f.cases.assign(f.users.owner, urgentCase.id, { revision: before.revision, assigneeId: f.users.counselor.id });
  assert.ok(f.cases.notifications(f.users.counselor).some(n => n.href.includes(urgentCase.id)));
  assert.equal(f.cases.notifications(f.users.counselor2).length, 0);
  // 지운 건은 접수 줄과 잇지 않는다.
  f.cases.studentDelete(s, id);
  assert.ok(f.store.all(PATH_CASE_KINDS.intake).every(row => row.caseId !== id));
});

test('검수 고침(11-27 ws-d): 한도 찬 건의 급함 글 · 상태의 허용 목록 · 지운 요청 번호는 학생별 · 상세 GET도 연 기록', t => {
  const f = fixture(t), s = f.student();
  // 글이 한도에 닿고 마지막이 직원 답이어도, 급함으로 고른 마지막 글은 버리지 않고 잇고 직원은 다시 답할 수 있다.
  const made = f.cases.studentCreate(s, f.handoff(s)).body.case;
  for (let i = 0; i < PATH_CASE_LIMITS.messages; i++) f.cases.studentMessage(s, made.id, { request_id: randomUUID(), text: '글 ' + i });
  let rev = f.store.get(PATH_CASE_KINDS.cases, made.id).revision;
  f.cases.reply(f.users.owner, made.id, { revision: rev, request_id: randomUUID(), text: '확인했어요.', textStudent: 'Хүлээн авлаа.' });
  const raised = f.cases.studentCreate(s, f.urgent({ last: 'Тусламж хэрэгтэй байна' }));
  assert.equal(raised.body.merged, true);
  const after = f.cases.studentList(s).cases[0].messages;
  assert.equal(after.at(-1).text, 'Тусламж хэрэгтэй байна');
  rev = f.store.get(PATH_CASE_KINDS.cases, made.id).revision;
  assert.equal(f.cases.reply(f.users.owner, made.id, { revision: rev, request_id: randomUUID(), text: '지금 연락할게요.', textStudent: 'Одоо холбогдоно.' }).case.status, 'answered');
  // 허용 목록이 비면 상태도 닫힘, 학생 목록의 open은 그 계정이 목록에 있을 때만.
  f.env.PATH_CASES_ALLOW = '';
  assert.equal(f.cases.status().open, false);
  f.env.PATH_CASES_ALLOW = s.synkUserId;
  assert.equal(f.cases.status().open, true);
  assert.equal(f.cases.studentList(s).open, true);
  assert.equal(f.cases.studentList(f.student()).open, false);
  f.env.PATH_CASES_ALLOW = '*';
  // 지운 요청 번호는 그 학생에게만 「지운 상담」이다. 다른 학생이 같은 번호를 보내도 막지 않는다.
  const a = f.student(), b = f.student(), rid = randomUUID();
  const ca = f.cases.studentCreate(a, f.handoff(a, { request_id: rid })).body.case;
  f.cases.studentDelete(a, ca.id);
  assert.throws(() => f.cases.studentCreate(a, f.handoff(a, { request_id: rid })), code('CASE_GONE'));
  assert.equal(f.cases.studentCreate(b, f.handoff(b, { request_id: rid })).status, 201);
  // 상세 GET(peek)은 상태를 바꾸지 않지만 누가 열었는지는 남긴다.
  const views = f.store.count(PATH_CASE_KINDS.views);
  f.cases.peek(f.users.owner, made.id);
  assert.equal(f.store.count(PATH_CASE_KINDS.views), views + 1);
});

test('위험 확인 필요: 알림은 일마다 하나이고 만든 까닭을 지키며, 읽지 않은 급함 알림이 먼저다. 목록 · 할 일에서 급함과 나뉜다', async t => {
  // 번역기가 없다(모델이 못 본다): 메모 · 글은 「위험 확인 필요」로 올라간다.
  const f = fixture(t), s = f.student();
  const calm = f.cases.studentCreate(s, f.teen({ note: '서류를 다 냈어요' })).body.case;
  for (let i = 0; i < 3; i++) f.cases.studentMessage(s, calm.id, { request_id: randomUUID(), text: '감사합니다 ' + i });
  const mine = () => f.cases.notifications(f.users.owner).filter(row => row.href.endsWith(calm.id));
  assert.equal(mine().length, 4, '메모 하나와 글 셋 — 알림은 일마다 하나');
  assert.ok(mine().every(row => row.title === 'PATH 위험 확인 필요' && row.unread));
  assert.equal(new Set(mine().map(row => row.id)).size, 4);
  const listed = f.cases.list(f.users.owner).items.find(row => row.id === calm.id);
  assert.deepEqual([listed.urgent, listed.needsCheck, listed.urgentWhy], [false, true, 'unchecked']);
  // 학생이 고른 급함 건은 급함으로 알리고, 목록 · 할 일에서 「위험 확인 필요」보다 앞이다.
  const u = f.student(), hot = f.cases.studentCreate(u, f.urgent()).body.case;
  const items = f.cases.list(f.users.owner).items.map(row => row.id);
  assert.ok(items.indexOf(hot.id) >= 0 && items.indexOf(calm.id) >= 0 && items.indexOf(hot.id) < items.indexOf(calm.id));
  const todo = f.cases.today(f.users.owner), at = id => todo.findIndex(row => row.caseId === id);
  assert.ok(at(hot.id) >= 0 && at(calm.id) >= 0 && at(hot.id) < at(calm.id));
  assert.equal(todo[at(hot.id)].urgent, true); assert.equal(todo[at(calm.id)].needsCheck, true);
  // 직원이 받아 둔 확인 필요 알림을 읽어도, 그 뒤에 온 급함 알림은 따로 읽지 않은 채 남는다. 옛 알림의 제목도 그대로다.
  const seen = mine().map(row => row.id);
  // 까닭 칸이 없는 옛 알림은 급함이다(그때는 모든 알림이 급함 알림이었다). 건이 아직 「위험 확인 필요」일 때 봐서, 건의 까닭을 읽지 않는지 확인한다.
  const legacy = f.store.get(PATH_CASE_KINDS.alerts, seen[0].slice('path-case:'.length));
  const copy = { ...legacy }; delete copy.why; f.store.put(PATH_CASE_KINDS.alerts, legacy.id, copy);
  assert.equal(f.cases.list(f.users.owner).items.find(row => row.id === calm.id).urgentWhy, 'unchecked');
  assert.equal(mine().find(row => row.id === seen[0]).title, 'PATH 급함 상담');
  f.store.put(PATH_CASE_KINDS.alerts, legacy.id, legacy);
  const merged = f.cases.studentCreate(s, f.urgent()).body.case;
  assert.equal(merged.id, calm.id);
  assert.equal(f.cases.list(f.users.owner).items.find(row => row.id === calm.id).urgentWhy, 'danger');
  for (const id of seen) f.cases.readAlert(f.users.owner, id);
  const read = mine().filter(row => seen.includes(row.id));
  assert.equal(read.length, seen.length);
  assert.ok(read.every(row => row.title === 'PATH 위험 확인 필요' && !row.unread));
  const fresh = mine().filter(row => !seen.includes(row.id));
  assert.equal(fresh.length, 1); assert.deepEqual([fresh[0].title, fresh[0].unread], ['PATH 급함 상담', true]);
  // 「위험 확인 필요」 알림이 55개 쌓여도 읽지 않은 급함 알림은 50개 안에 남는다.
  for (let i = 0; i < 55; i++) { const w = f.student(); f.cases.studentCreate(w, f.teen({ note: '평범한 메모 ' + i })); }
  const top = f.cases.notifications(f.users.owner), unread = top.filter(row => row.unread);
  assert.ok(unread.length > 50, '읽지 않은 알림은 50개를 넘어도 모두 남는다');
  assert.equal(top.length, unread.length, '읽은 알림은 50개를 넘으면 더하지 않는다');
  assert.ok(top.findIndex(row => !row.unread) === -1 || top.findIndex(row => !row.unread) >= unread.length);
  assert.equal(top[0].title, 'PATH 급함 상담');
  assert.ok(top.some(row => row.href.endsWith(hot.id) && row.title === 'PATH 급함 상담' && row.unread));
  assert.ok(top.some(row => row.href.endsWith(calm.id) && row.title === 'PATH 급함 상담' && row.unread));
});

test('급함 판정: 학생 글의 위험은 번역 때 모델이 뜻으로 보고, 모델이 답하지 못하면 「위험 확인 필요」로 올린다', async t => {
  // 모델이 위험이라 하면 급함을 올리고, 아니라 하면 위험 낱말이 있어도 올리지 않는다.
  const said = new Map([['간호사한테 예방주사 맞았어요', false], ['Тусламж хэрэгтэй, намайг айлгаж байна', true]]);
  const translator = { configured: () => true, translate: async (texts, { judge }) => (judge ? { translations: texts.map(x => '[번역] ' + x), danger: texts.map(x => said.get(x) === true) } : texts) };
  const f = fixture(t, { translator }), s = f.student();
  const quiet = f.cases.studentCreate(s, f.teen({ note: '간호사한테 예방주사 맞았어요' })).body.case;
  await f.cases.waitForIdle();
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, quiet.id).urgent, false);
  assert.equal(f.urgentCalls.length, 0);
  f.cases.studentMessage(s, quiet.id, { request_id: randomUUID(), text: 'Тусламж хэрэгтэй, намайг айлгаж байна' });
  await f.cases.waitForIdle();
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, quiet.id).urgent, true);
  assert.equal(f.urgentCalls.length, 1);
  // 모델이 답하지 못하면(null) 낱말로 짐작하지 않고 「위험 확인 필요」로 올린다(평범한 글도).
  const down = { configured: () => true, translate: async () => null };
  const g = fixture(t, { translator: down }), u = g.student();
  const plainNote = g.cases.studentCreate(u, g.teen({ note: '간호사한테 예방주사 맞았어요' })).body.case;
  assert.equal(g.store.get(PATH_CASE_KINDS.cases, plainNote.id).urgent, false, '모델 판정을 기다린다');
  await g.cases.waitForIdle();
  assert.equal(g.store.get(PATH_CASE_KINDS.cases, plainNote.id).urgent, true);
  assert.equal(g.store.get(PATH_CASE_KINDS.cases, plainNote.id).urgentWhy, 'unchecked');
  assert.equal(g.urgentCalls.length, 1);
  // 번역기가 없으면 받을 때 바로 「위험 확인 필요」로 올린다.
  const h = fixture(t), v = h.student();
  const made = h.cases.studentCreate(v, h.teen({ note: '오늘 서류를 다 냈어요' })).body.case;
  assert.equal(h.store.get(PATH_CASE_KINDS.cases, made.id).urgentWhy, 'unchecked');
  assert.equal(h.urgentCalls.length, 1);
  // 뒤에 모델이 위험이라고 보면 까닭은 danger로 바뀌고, danger는 unchecked로 내려가지 않는다.
  const flip = { configured: () => true, translate: async (texts, { judge }) => (judge ? { translations: texts, danger: texts.map(() => true) } : texts) };
  const k = fixture(t, { translator: flip }), w = k.student();
  const hot = k.cases.studentCreate(w, k.teen({ note: 'Тусламж хэрэгтэй' })).body.case;
  await k.cases.waitForIdle();
  assert.equal(k.store.get(PATH_CASE_KINDS.cases, hot.id).urgentWhy, 'danger');
  assert.equal(k.cases.studentList(w).cases[0].urgent, true);
});

test('지운 급함 상담도 하루 · 주 횟수에 든다(서버 메모리에만 7일, 지나면 버림)', t => {
  const f = fixture(t), s = f.student();
  for (let i = 0; i < 3; i++) { const c = f.cases.studentCreate(s, f.urgent()).body.case; f.cases.studentDelete(s, c.id); }
  assert.throws(() => f.cases.studentCreate(s, f.urgent()), code('CASE_LIMIT'));
  // 지운 건의 접수 줄은 저장소에 없다.
  assert.equal(f.store.count(PATH_CASE_KINDS.intake), 0);
  // 7일이 지나면 다시 보낼 수 있다(보관 정리가 메모리도 비운다).
  f.advance(8 * DAY); f.cases.maintain();
  assert.equal(f.cases.studentCreate(s, f.urgent()).status, 201);
});

test('학생이 지운 건을 다시 지우면(8일 안) 정리가 끝났는지 알려 준다. 남의 건 번호로는 아무것도 알 수 없다', t => {
  const f = fixture(t), s = f.student();
  const c = f.cases.studentCreate(s, f.handoff(s)).body.case;
  assert.equal(f.cases.studentDelete(s, c.id).purge, 'pending');
  assert.deepEqual(f.cases.studentDelete(s, c.id), { ok: true, deleted: true, id: c.id, repeated: true, purge: 'pending' });
  f.advance(60000); f.cases.maintain();
  assert.equal(f.cases.studentDelete(s, c.id).purge, 'done');
  assert.throws(() => f.cases.studentDelete(f.student(), c.id), error => error.status === 404);
});

test('지운 건 표식은 학생이 지울 때만 · 지운 시각 없이, 판정 대기 글은 보관 정리 때 위험 낱말로 본다', t => {
  const f = fixture(t), s = f.student();
  const c = f.cases.studentCreate(s, f.handoff(s)).body.case;
  f.cases.studentDelete(s, c.id);
  const marks = f.store.all(PATH_CASE_KINDS.nonces).filter(n => n.nonce.startsWith('erased-owner:'));
  assert.equal(marks.length, 1); assert.equal('erasedAt' in marks[0], false); assert.equal(marks[0].exp % DAY, 0); assert.ok(marks[0].exp <= f.now() + 8 * DAY, '8일을 넘지 않는다');
  // 주인이 지운 건에는 표식을 두지 않는다.
  const u = f.student(), d = f.cases.studentCreate(u, f.handoff(u)).body.case;
  const token = f.cases.eraseCheck(f.users.owner, d.id, { revision: f.store.get(PATH_CASE_KINDS.cases, d.id).revision }).erasure.token;
  f.cases.erase(f.users.owner, d.id, { revision: f.store.get(PATH_CASE_KINDS.cases, d.id).revision, token });
  assert.equal(f.store.all(PATH_CASE_KINDS.nonces).filter(n => n.nonce.startsWith('erased-owner:')).length, 1);
  // 모델 판정을 받기로 한 메모가 줄에 오르지 못하고(판정 대기로 남고) 보관 정리를 만나면 위험 낱말로 본다.
  let n = 0;
  const flaky = { configured: () => ++n <= 1, translate: async () => null };
  const g = fixture(t, { translator: flaky }), v = g.student();
  const made = g.cases.studentCreate(v, g.teen({ note: '집에서 아빠한테 맞았어요' })).body.case;
  assert.equal(g.store.get(PATH_CASE_KINDS.cases, made.id).urgent, false);
  g.cases.maintain();
  assert.equal(g.store.get(PATH_CASE_KINDS.cases, made.id).urgent, true);
  assert.equal(g.urgentCalls.length, 1);
  g.cases.maintain();
  assert.equal(g.urgentCalls.length, 1, '한 번만 본다');
});

test('판정 전에 직원이 끝낸 건이어도 위험이면 급함을 올리고, 한국어 글도 모델이 뜻으로 본다', async t => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const sent = [];
  const translator = { configured: () => true, translate: async (texts, o) => { sent.push({ texts, judge: o.judge }); await gate; return { translations: texts, danger: texts.map(() => true) }; } };
  const f = fixture(t, { translator }), s = f.student();
  const made = f.cases.studentCreate(s, f.teen({ note: 'Тусламж хэрэгтэй байна' })).body.case;
  f.cases.close(f.users.owner, made.id, { revision: f.store.get(PATH_CASE_KINDS.cases, made.id).revision });
  release(); await f.cases.waitForIdle();
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, made.id).urgent, true);
  assert.equal(f.urgentCalls.length, 1);
  // 한국어 메모도 판정 부르기에 실린다(동의 문구가 알린 대로). 위험 낱말로 바로 올리지 않고 모델의 답으로 올린다.
  const before = sent.length, u = f.student();
  const ko = f.cases.studentCreate(u, f.teen({ lang: 'ko', note: '집에서 아빠한테 맞았어요' })).body.case;
  assert.equal(ko.urgent, false);
  await f.cases.waitForIdle();
  assert.equal(sent.slice(before).filter(x => x.judge).length, 1);
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, ko.id).urgent, true);
});


test('계정 정리가 기다리는 동안 한 상담에서 학생을 다시 확인하면 같은 계정의 모든 상담을 보전한다', async t => {
  let respond;
  const env = { ACCOUNT_LIVENESS_KEY: LIVENESS_KEY, PATH_ACCOUNT_LIVENESS_URL: 'https://central.example.test/liveness' };
  const f = fixture(t, { env, fetchImpl: () => new Promise(resolve => { respond = resolve; }) });
  const student = f.student(), first = f.cases.studentCreate(student, f.handoff(student)).body.case;
  f.cases.close(f.users.owner, first.id, { revision: f.store.get(PATH_CASE_KINDS.cases, first.id).revision });
  const current = f.cases.studentCreate(student, f.urgent()).body.case;
  f.advance(2 * DAY);
  for (const status of ['leaving', 'gone']) {
    const check = f.cases.liveness({ force: true });
    f.cases.studentRead(student, current.id);
    respond(Response.json({ results: { [student.synkUserId]: status } }));
    await check;
    for (const id of [first.id, current.id]) {
      const row = f.store.get(PATH_CASE_KINDS.cases, id);
      assert.ok(row, '다른 상담의 중앙 응답으로 계정의 기록을 지우지 않는다');
      assert.equal(row.hidden, false, '같은 계정의 최근 확인을 다른 상담에도 적용한다');
    }
    f.advance(2 * DAY);
  }
});

test('판정 실행이 끝나는 순간에 접수한 다음 글도 한 번 판정하고 대기 표시를 지운다', async t => {
  let completeFirst;
  const calls = [];
  const translator = { configured: () => true, translate: texts => {
    calls.push(...texts);
    if (calls.length === 1) return new Promise(resolve => { completeFirst = resolve; });
    return Promise.resolve({ translations: texts, danger: [true] });
  } };
  const f = fixture(t, { translator }), student = f.student();
  const row = f.cases.studentCreate(student, f.handoff(student)).body.case;
  const send = text => f.cases.studentMessage(student, row.id, { request_id: randomUUID(), text });
  send('첫 질문');
  completeFirst({ translations: ['첫 질문'], danger: [false] });
  queueMicrotask(() => send('둘째 질문'));
  await f.cases.waitForIdle();
  assert.deepEqual(calls, ['첫 질문', '둘째 질문']);
  const stored = f.store.get(PATH_CASE_KINDS.cases, row.id);
  assert.equal(stored.urgentWhy, 'danger');
  assert.ok(f.store.decrypt(stored.payload).messages.every(message => !message.judgePending));
});

test('급함 건의 담당자 소속이 바뀌면 새 담당의 미읽음에 한 번만 보인다', t => {
  const f = fixture(t), counselor = f.users.counselor;
  f.cases.configure(f.users.owner, { defaultAssigneeId: counselor.id });
  f.cases.studentCreate(f.student(), f.urgent());
  assert.equal(f.cases.notifications(counselor).length, 1);
  f.store.put('users', counselor.id, { ...counselor, workspaceProfile: { ...counselor.workspaceProfile, memberships: [] } });
  assert.equal(f.cases.maintain().reassigned, 1);
  assert.equal(f.cases.maintain().reassigned, 0);
  assert.deepEqual(f.cases.notifications(counselor), []);
  assert.deepEqual(f.cases.notifications(f.users.owner).map(row => [row.title, row.unread]), [['PATH 급함 상담', true]]);
});

test('최대 30개인 할 일에서 하나를 지우면 새 할 일을 넣을 수 있다', t => {
  const f = fixture(t), made = f.cases.studentCreate(f.student(), f.urgent()).body.case;
  let c = f.cases.detail(f.users.owner, made.id).case;
  const task = action => { c = f.cases.task(f.users.owner, made.id, { revision: c.revision, ...action }).case; };
  while (c.tasks.length < 30) task({ action: 'add', do: '준비 확인' });
  assert.throws(() => task({ action: 'add', do: '초과' }), code('CASE_BAD_TASK'));
  const removed = c.tasks[0].id;
  task({ action: 'done', taskId: removed, note: '기존 완료 메모' });
  task({ action: 'remove', taskId: removed });
  task({ action: 'add', do: '새 확인' });
  assert.equal(c.tasks.length, 30);
  assert.ok(!c.tasks.some(item => item.id === removed));
  assert.equal(c.tasks.at(-1).do, '새 확인');
  const body = f.store.decrypt(f.store.get(PATH_CASE_KINDS.cases, made.id).payload);
  const history = body.tasks.find(item => item.id === removed);
  assert.ok(history?.removed);
  assert.deepEqual([history.done, history.note], [true, '기존 완료 메모']);
});

test('같은 밀리초에 직원이 보낸 새 답은 학생이 다시 읽을 때까지 미읽음으로 남는다', t => {
  const f = fixture(t), student = f.student(), row = f.cases.studentCreate(student, f.handoff(student)).body.case;
  const reply = text => f.cases.reply(f.users.owner, row.id, { revision: f.store.get(PATH_CASE_KINDS.cases, row.id).revision, request_id: randomUUID(), text });
  reply('첫 답');
  assert.equal(f.cases.studentRead(student, row.id).case.unread, 0);
  reply('둘째 답');
  assert.equal(f.cases.studentList(student).cases[0].unread, 1);
  assert.equal(f.cases.studentRead(student, row.id).case.unread, 0);
});

test('중앙의 탈퇴 세 건은 기다리는 동안 한 학생이 돌아와도 전부 중단하고 관리자에게 알린다', async t => {
  let respond;
  const env = { ACCOUNT_LIVENESS_KEY: LIVENESS_KEY, PATH_ACCOUNT_LIVENESS_URL: 'https://central.example.test/liveness' };
  const f = fixture(t, { env, fetchImpl: () => new Promise(resolve => { respond = resolve; }) });
  const cases = Array.from({ length: 3 }, () => {
    const student = f.student();
    return { student, id: f.cases.studentCreate(student, f.urgent()).body.case.id };
  });
  f.advance(2 * DAY);
  const checking = f.cases.liveness();
  f.cases.studentRead(cases[0].student, cases[0].id);
  respond(Response.json({ results: Object.fromEntries(cases.map(({ student }) => [student.synkUserId, 'gone'])) }));
  const result = await checking;
  assert.deepEqual([result.stopped, result.gone, f.ownerAlerts.length], [true, 3, 1]);
  assert.ok(cases.every(({ id }) => f.store.get(PATH_CASE_KINDS.cases, id)));
});

test('최근에 읽은 다른 상담이 있어도 같은 학생의 오래된 숨김 상담은 중앙 확인으로 복구한다', async t => {
  let response = 'leaving';
  const env = { ACCOUNT_LIVENESS_KEY: LIVENESS_KEY, PATH_ACCOUNT_LIVENESS_URL: 'https://central.example.test/liveness' };
  const f = fixture(t, { env, fetchImpl: async (_url, options) => Response.json({
    results: Object.fromEntries(JSON.parse(options.body).ids.map(id => [id, response]))
  }) });
  const student = f.student(), closed = f.cases.studentCreate(student, f.handoff(student)).body.case;
  f.cases.close(f.users.owner, closed.id, { revision: f.store.get(PATH_CASE_KINDS.cases, closed.id).revision });
  const active = f.cases.studentCreate(student, f.urgent()).body.case;
  f.advance(2 * DAY);
  await f.cases.liveness();
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, closed.id).hidden, true);
  f.cases.studentRead(student, active.id);
  response = 'present';
  await f.cases.liveness({ force: true });
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, closed.id).hidden, false);
});


test('학생이 확인한 상담을 대기 중 지워도 그 회차의 중앙 답으로 다른 상담까지 지우지 않는다', async t => {
  let respond;
  const env = { ACCOUNT_LIVENESS_KEY: LIVENESS_KEY, PATH_ACCOUNT_LIVENESS_URL: 'https://central.example.test/liveness' };
  const f = fixture(t, { env, fetchImpl: () => new Promise(resolve => { respond = resolve; }) });
  const student = f.student(), closed = f.cases.studentCreate(student, f.handoff(student)).body.case;
  f.cases.close(f.users.owner, closed.id, { revision: f.store.get(PATH_CASE_KINDS.cases, closed.id).revision });
  const active = f.cases.studentCreate(student, f.urgent()).body.case;
  f.advance(2 * DAY);
  const check = f.cases.liveness();
  f.cases.studentRead(student, active.id);
  f.cases.studentDelete(student, active.id);
  const gone = () => Response.json({ results: { [student.synkUserId]: 'gone' } });
  respond(gone()); await check;
  assert.ok(f.store.get(PATH_CASE_KINDS.cases, closed.id));
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, active.id), null);
  f.advance(2 * DAY);
  const next = f.cases.liveness();
  respond(gone()); await next;
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, closed.id), null);
});


test('숨김 복구를 위해 최근 활동 계정을 물을 때 중앙의 부정 또는 누락 응답은 현재 상담을 바꾸지 않는다', async t => {
  for (const response of ['leaving', 'gone', undefined, 'present']) {
    let status = 'leaving';
    const env = { ACCOUNT_LIVENESS_KEY: LIVENESS_KEY, PATH_ACCOUNT_LIVENESS_URL: 'https://central.example.test/liveness' };
    const f = fixture(t, { env, fetchImpl: async (_url, options) => Response.json({
      results: Object.fromEntries(JSON.parse(options.body).ids.flatMap(id => status ? [[id, status]] : []))
    }) });
    const student = f.student(), closed = f.cases.studentCreate(student, f.handoff(student)).body.case;
    f.cases.close(f.users.owner, closed.id, { revision: f.store.get(PATH_CASE_KINDS.cases, closed.id).revision });
    const active = f.cases.studentCreate(student, f.urgent()).body.case;
    f.advance(2 * DAY);
    await f.cases.liveness();
    f.cases.studentRead(student, active.id);
    f.advance(1);
    status = response;
    const result = await f.cases.liveness({ force: true });
    assert.equal(result.asked, 1);
    assert.equal(f.store.get(PATH_CASE_KINDS.cases, active.id)?.hidden, false, String(response));
    assert.equal(f.store.get(PATH_CASE_KINDS.cases, closed.id)?.hidden, response !== 'present', String(response));
  }
});


test('조회 전에 지운 상담의 학생 확인 기록을 따로 남기지 않고 다음 중앙 응답을 적용한다', async t => {
  const env = { ACCOUNT_LIVENESS_KEY: LIVENESS_KEY, PATH_ACCOUNT_LIVENESS_URL: 'https://central.example.test/liveness' };
  const f = fixture(t, { env, fetchImpl: async (_url, options) => Response.json({
    results: Object.fromEntries(JSON.parse(options.body).ids.map(id => [id, 'gone']))
  }) });
  const student = f.student(), closed = f.cases.studentCreate(student, f.handoff(student)).body.case;
  f.cases.close(f.users.owner, closed.id, { revision: f.store.get(PATH_CASE_KINDS.cases, closed.id).revision });
  const active = f.cases.studentCreate(student, f.urgent()).body.case;
  f.advance(2 * DAY);
  f.cases.studentRead(student, active.id);
  f.cases.studentDelete(student, active.id);
  f.advance(1);
  assert.equal((await f.cases.liveness()).gone, 1);
  assert.equal(f.store.get(PATH_CASE_KINDS.cases, closed.id), null);
});
