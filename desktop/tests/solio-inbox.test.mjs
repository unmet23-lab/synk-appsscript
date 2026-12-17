// 솔리오 「알림함」(docs/디자인/솔리오_알림함_20261202/README.md, renderer/solio-inbox.mjs). 자료는 모두 합성이다.
// 실제로 일어나는 일만 고르는지, 할 일과 겹치지 않는지, 읽음과 기록(계정마다 이 PC), 컨트롤러가 여닫는 흐름을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { INBOX_KEY, INBOX_KEEP_MS, INBOX_MAX, INBOX_SHOWN, inboxMemoRead, inboxFacts, inboxStep, inboxRead, inboxRows, inboxScene } from '../renderer/solio-inbox.mjs';
import { inboxCount } from '../renderer/solio-inbox-view.mjs';
import { createOrbFaceController, SOLIO_TODO_KEY } from '../renderer/orb-face.mjs';
import { FIRSTRUN_KEY } from '../renderer/solio-firstrun.mjs';
import { solioBackupView } from '../renderer/solio-backup-model.mjs';

const MIN = 60e3, H = 3600e3, D = 24 * H;
const NOW = new Date(2026, 11, 2, 10, 12).getTime(); // 2026-12-02(수) 10:12
const iso = (ago, from = NOW) => new Date(from - ago).toISOString();
const row = (id, extra = {}) => ({ id, service: 'claude', source: 'auto', label: 'Claude', kind: 'weekly', state: 'ok', plan: 'max_20x', email: id + '@example.com', live: { readAt: NOW - 5 * MIN, weekly: { usedPercent: 30, resetsAt: NOW + 3 * D } }, ...extra });
const weekly = (used, resetsAt = NOW + 3 * D, session = null) => ({ live: { readAt: NOW - 5 * MIN, weekly: { usedPercent: used, resetsAt }, ...(session ? { session } : {}) } });
const subs = (rows, extra = {}) => ({ ok: true, seq: 1, checking: false, check: { at: NOW - 5 * MIN }, usage: { accounts: {} }, prices: null, rows, ...extra });
const task = extra => ({ provider: 'codex', status: 'completed', reason: '', prompt: '일', departmentName: '견적부', createdAt: iso(5 * H), updatedAt: iso(H), ...extra });
const office = (tasks, extra = {}) => ({ ok: true, available: true, departments: [], tasking: { tasks }, ...extra });
const read = (over = {}) => ({ id: 'read-1', at: NOW - 40 * MIN, status: 'ok', plan: { name: '창업계획서.docx', kind: 'docx' }, notes: [], items: [], empty: [], sections: [], ...over });
const CRIT = ['시장', '팀'];
const scores = { at: NOW - 38 * MIN, kind: 'read', status: 'ok', criteria: CRIT, rubric: [], sum: null, prev: null, judges: [{ id: 'opus', status: 'ok', name: '첫째', scores: CRIT.map((crit, i) => ({ crit, score: i ? 5 : 1, strong: '', why: '근거가 없습니다.' })) }] };
const biz = (over = {}) => ({ ok: true, consent: null, free: { limit: 3, used: 1, left: 2 }, busy: null, pending: null, notice: null, saved: null, view: null, ...over });
const memoAt = (base = NOW - 30 * D) => ({ ...inboxMemoRead(null, base), base });
const ALL = ['subs', 'bizplan', 'settings', 'backup', 'office'];
const rowsOf = (memo, facts, o = {}, now = NOW) => inboxRows({ memo, facts, rooms: ALL, ...o }, now);
const run = (data, { memo = memoAt(), now = NOW, ...o } = {}) => { const facts = inboxFacts(data, now), m = inboxStep(memo, facts, now); return { memo: m, facts, rows: rowsOf(m, facts, o, now) }; };
/* 화면에 나가는 글. 가운뎃점 · 줄표 · 안쪽 이름이 들지 않는다 */
const clean = rows => { for (const r of rows) for (const s of [r.say, r.more, r.where, r.act?.label || '', r.day]) { assert.ok(!/[·—]/.test(s), '가운뎃점 · 줄표 없이: ' + s); assert.ok(!/한 번에 처리|Claude Code|섭니다|일감/.test(s), '안쪽 말 없이: ' + s); } };

test('nothing happened, nothing is shown; broken or missing data never makes a line', () => {
  assert.deepEqual(run({}).rows, []);
  assert.deepEqual(run({ subs: { ok: false }, bizplan: { ok: false, code: 'NOT_ALLOWED' }, backup: { visible: false }, backupRaw: { available: false }, office: { ok: true, available: false } }).rows, []);
  assert.deepEqual(run({ subs: subs([row('work')]), bizplan: biz(), office: office([]) }).rows, [], '넉넉한 구독과 빈 방은 알릴 것이 없다');
});

test('subscriptions: the weekly limit only (never the 5-hour one), login and read failures, low credits, and all accounts stuck', () => {
  const data = { subs: subs([
    row('out', weekly(100)), row('low', weekly(92)),
    // 5시간 한도가 5% 남아도 주간이 넉넉하면 알리지 않는다. 초기화 때가 지난 어림 값도 알리지 않는다
    row('busy', weekly(20, NOW + 3 * D, { usedPercent: 95, resetsAt: NOW + H })), row('past', weekly(100, NOW - H)),
    row('relog', { state: 'needs-login' }), row('broken', { state: 'error' }), row('away', { state: 'elsewhere', ...weekly(100) }),
    { id: 'hf', service: 'higgsfield', source: 'auto', label: 'Higgsfield', kind: 'credit', state: 'ok', email: 'art@example.com', live: { readAt: NOW, credits: 1 } },
  ]) };
  const r = run(data).rows;
  assert.deepEqual(r.map(x => x.say).sort(), [
    'Claude broken 계정의 남은 양을 읽지 못했습니다.', 'Claude low 계정의 이번 주 한도가 8% 남았습니다.', 'Claude out 계정의 이번 주 한도를 다 썼습니다.',
    'Claude relog 계정의 로그인이 풀렸습니다.', 'Higgsfield art 계정의 크레딧이 거의 남지 않았습니다.',
  ].sort());
  const out = r.find(x => x.say.startsWith('Claude out'));
  assert.deepEqual([out.where, out.day, out.time, out.more, out.act], ['구독', '오늘', '10:12', '토요일 오전 10시 12분에 다시 열립니다.', { label: '구독 보기', room: 'subs', task: '' }]);
  assert.ok(r.every(x => x.fresh), '처음 본 때가 그 일의 때다');
  clean(r);
  const stuck = run({ subs: subs([row('a', weekly(40, NOW + 3 * D, { usedPercent: 100, resetsAt: NOW + 2 * H })), row('b', weekly(40, NOW + 3 * D, { usedPercent: 100, resetsAt: NOW + 5 * H }))]) }).rows;
  assert.deepEqual(stuck.map(x => [x.say, x.more]), [['Claude 계정이 모두 막혔습니다.', '오늘 오후 12시 12분에 Claude a 계정이 먼저 다시 열립니다.']]);
  assert.deepEqual(run({ subs: subs([row('solo', weekly(40, NOW + 3 * D, { usedPercent: 100, resetsAt: NOW + 2 * H }))]) }).rows.map(x => x.say), ['Claude solo 계정의 5시간 한도를 다 썼습니다.']);
});

test('one episode, one line: it is not written again while it lasts, a short gap joins it, and it says when it is over', () => {
  const bad = { subs: subs([row('relog', { state: 'needs-login' })]) }, ok = { subs: subs([row('relog')]) }, gone = { subs: { ok: false } };
  let m = run(bad).memo;
  assert.equal(inboxStep(m, inboxFacts(bad, NOW + MIN), NOW + MIN), m, '바뀐 것이 없으면 다시 쓰지 않는다');
  // 못 읽은 동안은 끝난 것이 아니다
  m = run(gone, { memo: m, now: NOW + 10 * MIN }).memo;
  assert.equal(m.log[0].end, null);
  // 아직 다시 읽지 않은 계정(unknown)도 끝난 것이 아니다
  m = run({ subs: subs([row('relog', { state: 'unknown' })]) }, { memo: m, now: NOW + 12 * MIN }).memo;
  assert.equal(m.log[0].end, null);
  let r = run(ok, { memo: m, now: NOW + 20 * MIN });
  assert.deepEqual(r.rows.map(x => [x.say, x.more]), [['Claude relog 계정의 로그인이 풀렸습니다.', '지금은 해결됐습니다.']]);
  // 여섯 시간 안에 다시 풀리면 같은 일로 잇는다
  r = run(bad, { memo: r.memo, now: NOW + 2 * H });
  assert.deepEqual(r.rows.map(x => [x.time, x.more]), [['10:12', '']]);
  // 그 뒤 하루 지나 다시 풀리면 새 줄이다
  r = run(ok, { memo: r.memo, now: NOW + 3 * H });
  r = run(bad, { memo: r.memo, now: NOW + 26 * H });
  assert.deepEqual(r.rows.map(x => [x.day, x.time]), [['오늘', '12:12'], ['어제', '10:12']]);
});

test('the account state is the one the 구독 room uses: an old read is a failed read, an unread account ends nothing, a service is free again once one account is, and a removed account takes its lines along', () => {
  // 이번 확인에서 읽지 못해 열두 시간이 넘은 값은 「못 읽음」이다. 옛 숫자로 한도를 말하지 않는다
  assert.deepEqual(run({ subs: subs([row('old', { live: { readAt: NOW - 20 * H, weekly: { usedPercent: 100, resetsAt: NOW + D } } })]) }).rows.map(x => x.say), ['Claude old 계정의 남은 양을 읽지 못했습니다.']);
  const first = run({ subs: subs([row('a', weekly(100))]) }).memo;
  const more = (rows, now = NOW + MIN) => run({ subs: subs(rows) }, { memo: first, now }).rows.map(x => x.more);
  // 값이 아직 없거나 이 PC에 로그인되어 있지 않게 된 계정은 풀린 것이 아니다
  assert.deepEqual(more([row('a', { live: null })]), ['토요일 오전 10시 12분에 다시 열립니다.']);
  assert.deepEqual(more([row('a', { state: 'elsewhere' })]), ['토요일 오전 10시 12분에 다시 열립니다.']);
  assert.deepEqual(more([row('a', weekly(50))]), ['주간 한도는 다시 열렸습니다.']);
  assert.deepEqual(more([row('b')]), [], '목록에서 지운 계정의 줄은 함께 사라진다');
  assert.deepEqual(more([]), [], '구독을 모두 지웠을 때도 같다');
  assert.deepEqual(run({ subs: subs([], { check: { at: null } }) }, { memo: first, now: NOW + MIN }).rows.length, 1, '앱이 켜져 처음 읽기 전의 빈 목록은 지운 것이 아니다');
  // 모두 막힌 서비스는 쓸 수 있는 계정이 하나라도 확인되어야 풀린 것이다
  const full = { usedPercent: 100, resetsAt: NOW + 2 * H }, two = run({ subs: subs([row('a', weekly(40, NOW + 3 * D, full)), row('b', weekly(40, NOW + 3 * D, full))]) }).memo;
  const stuck = rows => run({ subs: subs(rows) }, { memo: two, now: NOW + MIN }).rows.find(x => x.key.startsWith('stuck:')).more;
  assert.equal(stuck([row('a', weekly(40, NOW + 3 * D, full)), row('b', { state: 'error' })]), '오늘 오후 12시 12분에 Claude a 계정이 먼저 다시 열립니다.');
  assert.equal(stuck([row('a', weekly(100)), row('b', weekly(100))]), '오늘 오후 12시 12분에 Claude a 계정이 먼저 다시 열립니다.', '주간 한도까지 막힌 것은 풀린 것이 아니다');
  assert.equal(stuck([row('a', weekly(40)), row('b', { state: 'error' })]), '지금은 다시 쓸 수 있습니다.');
});

test('「8% 남았습니다」 turns into 「다 썼습니다」 in the same week, and the past week stays as it was', () => {
  let r = run({ subs: subs([row('work', weekly(92))]) });
  r = run({ subs: subs([row('work', weekly(100))]) }, { memo: r.memo, now: NOW + 2 * H });
  assert.deepEqual(r.rows.map(x => x.say), ['Claude work 계정의 이번 주 한도를 다 썼습니다.']);
  // 다음 주에 다시 8%가 되면 새 줄이고, 지난주의 「다 썼습니다」는 남되 지난 때를 앞으로 올 일처럼 말하지 않는다
  const later = NOW + 4 * D;
  r = run({ subs: subs([row('work', { live: { readAt: later, weekly: { usedPercent: 92, resetsAt: later + 6 * D } } })]) }, { memo: r.memo, now: later });
  assert.deepEqual(r.rows.map(x => [x.say, x.more]), [['Claude work 계정의 이번 주 한도가 8% 남았습니다.', '토요일 오전 10시 12분에 초기화됩니다.'], ['Claude work 계정의 이번 주 한도를 다 썼습니다.', '주간 한도는 다시 열렸습니다.']]);
});

test('the one-click plan: a finished review with its first sentence, a failed review kept after the notice is gone, and no line for refused files or a stopped review', () => {
  let r = run({ bizplan: biz({ view: { read: read(), scores, drafts: {} } }) });
  assert.deepEqual(r.rows.map(x => [x.key, x.time, x.where, x.say, x.act.label]), [['biz:read-1', '09:34', '사업계획서', '「창업계획서.docx」 심사가 끝났습니다.', 'AI 심사 보기']]);
  assert.match(r.rows[0].more, /^✕가 나온 항목이 하나이고, 가장 약한 항목은 시장입니다\.$/);
  clean(r.rows);
  assert.deepEqual(run({ bizplan: biz({ busy: { at: NOW }, view: { read: read(), scores, drafts: {} } }) }).rows, [], '심사 중에는 아직 끝난 것이 아니다');
  assert.deepEqual(run({ bizplan: biz({ view: { read: read(), scores: { ...scores, judges: [{ id: 'opus', status: 'failed' }] }, drafts: {} } }) }).rows, [], '심사위원이 답하지 못했으면 끝났다고 하지 않는다');
  for (const notice of [{ code: 'PLAN_LOCKED', names: ['a'] }, { code: 'PLAN_FORMAT' }, { code: 'FREE_TOO_LONG', chars: 90000 }, { code: 'NETWORK' }, { code: 'CANCELLED', counted: true }]) assert.deepEqual(run({ bizplan: biz({ notice }) }).rows, [], notice.code);
  r = run({ bizplan: biz({ notice: { code: 'NETWORK', counted: false } }) });
  assert.equal(r.rows[0].say, '사업계획서 심사를 마치지 못했습니다.');
  assert.match(r.rows[0].more, /무료 심사는 그대로/);
  clean(r.rows.map(x => ({ ...x, more: '' })));
  // 알림 줄을 닫거나 앱을 다시 켜 본체의 글이 사라져도 이 줄은 남는다
  const kept = run({ bizplan: biz() }, { memo: inboxMemoRead(JSON.stringify(r.memo), NOW + H), now: NOW + H });
  assert.match(kept.rows[0].more, /무료 심사는 그대로/);
  // 같은 까닭으로 또 실패하면 새 줄이다
  assert.equal(run({ bizplan: biz({ notice: { code: 'NETWORK', counted: false } }) }, { memo: kept.memo, now: NOW + 2 * H }).rows.length, 2);
});

test('backup: a failed restore check, a silent schedule, a removed part and a new version; what the person paused or turned off is not news', () => {
  const raw = (status, over = {}) => ({ ok: true, available: true, view: 'status', engine: { installed: true, version: '0.8.0', host: true }, status: { state: 'safe', folders: 3, lastBackupAt: iso(H), nextRunAt: iso(-H), writtenAt: iso(H), attention: [], ...status }, install: { phase: 'idle' }, ...over });
  const says = r => run({ backup: solioBackupView(r, NOW), backupRaw: r }).rows.map(x => x.say);
  assert.deepEqual(says(raw({})), []);
  assert.deepEqual(says(raw({ state: 'paused' })), []);
  assert.deepEqual(says(raw({ state: 'off' })), []);
  assert.deepEqual(says(raw({ state: 'attention', attention: ['space'] })), ['업무 백업에 확인할 일이 생겼습니다.']);
  assert.deepEqual(says(raw({ proof: { at: iso(2 * H), result: 'failed' } })), ['백업에서 파일을 되살려 보는 확인에 실패했습니다.'], '되살리기 실패는 한 줄뿐이다');
  assert.deepEqual(says(raw({ proof: { at: iso(2 * H), result: 'passed' } })), []);
  assert.deepEqual(says(raw({ nextRunAt: iso(3 * H) }, { view: 'checking' })), ['예정된 업무 백업의 소식이 2시간 넘게 없습니다.']);
  assert.deepEqual(says(raw({}, { view: 'engine-removed', feed: { state: 'available' }, status: null })), ['백업 부품이 지워져 업무 백업이 멈췄습니다.']);
  // 자동 백업 새 판은 할 일 카드가 아니라 설정 → 업데이트로 간다(2026-12-07 통합 업데이트)
  assert.deepEqual(says(raw({}, { update: { available: '0.8.2', phase: 'idle' } })), ['솔리오 자동 백업 새 판(0.8.2)이 나왔습니다.']);
  const up = raw({}, { update: { available: '0.8.2', phase: 'idle' } });
  const upRow = run({ backup: solioBackupView(up, NOW), backupRaw: up }, { queue: ['backup:update'] }).rows[0];
  assert.deepEqual([upRow.where, upRow.card, upRow.act], ['SYNK', false, { label: '업데이트 보기', room: 'settings', task: '' }], 'even an old queue key does not turn it into a card');
  // 확인할 일이 업데이트뿐이면 「확인할 일」 줄을 따로 세우지 않고 업데이트 알림 한 줄로 갈음한다. available이 비었으면 설정으로 가는 안내를 남긴다(v4 A5 · CA8 · Fable C)
  assert.deepEqual(says(raw({ attention: ['update'] }, { update: { available: '0.8.2', phase: 'idle' } })), ['솔리오 자동 백업 새 판(0.8.2)이 나왔습니다.']);
  assert.deepEqual(says(raw({ attention: ['update', 'future-unknown'] }, { update: { available: '0.8.2', phase: 'idle' } })), ['솔리오 자동 백업 새 판(0.8.2)이 나왔습니다.']);
  const noVerUpd = raw({ attention: ['update'] }, { update: { available: null, phase: 'idle' } });
  const noVerRow = run({ backup: solioBackupView(noVerUpd, NOW), backupRaw: noVerUpd }).rows[0];
  assert.deepEqual([noVerRow.say, noVerRow.card, noVerRow.act.room], ['솔리오 자동 백업 새 판을 확인할 수 있습니다.', false, 'settings']);
  assert.deepEqual(says(raw({ attention: ['update', 'space'] })), ['업무 백업에 확인할 일이 생겼습니다.'], 'other words still count');
  const r = raw({ proof: { at: iso(2 * H), result: 'failed' } });
  const rows = run({ backup: solioBackupView(r, NOW), backupRaw: r }, { queue: ['backup:확인 필요'] }).rows;
  assert.deepEqual([rows[0].time, rows[0].fresh, rows[0].act], ['08:12', false, { label: '할 일 보기', todo: 'backup:확인 필요' }], '카드가 서 있으면 그 카드로 가고 새 알림으로 세지 않는다');
});

test('office: failures with their own time and finished work from the day it ends, never a cancelled one', () => {
  const r = run({ office: office([
    task({ id: 'f1', status: 'failed', reason: 'PROVIDER', prompt: '주간 보고 쓰기', updatedAt: iso(2 * H) }),
    task({ id: 'q1', status: 'failed', reason: 'PROVIDER', canRetry: true, quoteSource: { subject: '촬영 견적', from: '한가람 <gaeram@example.com>' }, updatedAt: iso(3 * H) }),
    task({ id: 'c1', status: 'failed', reason: 'CANCELLED' }), task({ id: 'm1', status: 'failed', reason: 'MAIL_CHOOSE' }), task({ id: 'o1', status: 'failed', feature: 'oss', provider: 'claude', reason: 'LIMIT', updatedAt: iso(4 * H) }),
    task({ id: 'd1', prompt: '랜딩 페이지 고치기', provider: 'claude', departmentName: '개발부', answer: '버튼 색을 고쳤습니다.' }),
    task({ id: 'd2', prompt: '가격표 오타 찾기', provider: 'claude', departmentName: '개발부', answer: '두 곳을 고쳤습니다.', updatedAt: iso(20 * H) }),
    task({ id: 'old', prompt: '옛일', updatedAt: iso(9 * D) }),
  ]) }, { queue: ['task:f1:failed'] });
  // 첫 화면 오른쪽의 「오늘 솔리오가 끝낸 일」이 빠진 뒤로(한 목록) 오늘 끝난 일을 볼 곳이 여기뿐이다
  assert.deepEqual(r.rows.map(x => [x.day, x.time, x.where, x.say, x.more, x.act.label]), [
    ['오늘', '09:12', '개발부', '「랜딩 페이지 고치기」 일을 끝냈습니다.', '버튼 색을 고쳤습니다.', 'AI 직원 보기'],
    ['오늘', '08:12', '견적부', '「주간 보고 쓰기」 일을 끝내지 못했습니다.', '', '할 일 보기'],
    ['오늘', '07:12', '견적부', '한가람님의 견적 답장 초안을 쓰지 못했습니다.', '', 'AI 직원 보기'],
    ['오늘', '06:12', '조사관', '구독을 다 써서 다시 찰 때 조사합니다.', '', 'AI 직원 보기'],
    ['어제', '14:12', '개발부', '「가격표 오타 찾기」 일을 끝냈습니다.', '두 곳을 고쳤습니다.', 'AI 직원 보기'],
  ]);
  assert.deepEqual([r.rows[0].act.task, r.rows[4].act.task], ['d1', 'd2']);
  clean(r.rows);
  // 사무실을 볼 수 없는 계정이면 갈 곳이 없는 줄이다
  assert.equal(run({ office: office([task({ id: 'f1', status: 'failed' })]) }, { rooms: ['subs'] }).rows[0].act, null);
});

test('what the person finished on 오늘 and the daily check stand here from that day for a week, already read and leading nowhere', () => {
  const fin = [
    { key: 'quote:q1', at: NOW - 30 * MIN, where: '견적부', say: '한가람님께 견적 답장을 보냈습니다.' },
    { key: 'today:2026-12-01', at: NOW - 11 * H, where: '오늘 점검', say: '매일 점검을 마쳤습니다.' },
    { key: 'old', at: NOW - 8 * D, where: '구독', say: '여드레 전 일' }, { key: 'x', at: NOW - H, say: ' ' }, { key: 'y', say: '때가 없는 일' }, null,
  ];
  const r = run({ fin, office: office([task({ id: 'd1', prompt: '랜딩 페이지 고치기', provider: 'claude', departmentName: '개발부', updatedAt: iso(MIN) })]) });
  assert.deepEqual(r.rows.map(x => [x.day, x.time, x.where, x.say, x.fresh, x.act?.label ?? null]), [
    ['오늘', '10:11', '개발부', '「랜딩 페이지 고치기」 일을 끝냈습니다.', true, 'AI 직원 보기'],
    ['오늘', '09:42', '견적부', '한가람님께 견적 답장을 보냈습니다.', false, null],
    ['어제', '23:12', '오늘 점검', '매일 점검을 마쳤습니다.', false, null],
  ]);
  assert.equal(inboxScene({ rows: r.rows }).count, 1, '사람이 한 일은 새 알림으로 세지 않는다');
  clean(r.rows);
  assert.deepEqual(run({ fin: 'x' }).rows, []);
});

test('first day: what happened before is not new; only what comes after is, and reading it is remembered for this account only', () => {
  const data = { office: office([task({ id: 'd2', updatedAt: iso(20 * H) }), task({ id: 'f1', status: 'failed', updatedAt: iso(MIN) })]) };
  let r = run(data, { memo: inboxMemoRead(null, NOW - 5 * MIN) });
  assert.deepEqual(r.rows.map(x => x.fresh), [true, false]);
  const read2 = inboxRead(r.memo, r.rows.map(x => x.key), NOW);
  assert.equal(inboxRead(read2, r.rows.map(x => x.key), NOW), read2, '이미 읽었으면 다시 쓰지 않는다');
  assert.deepEqual(rowsOf(read2, r.facts).map(x => x.fresh), [false, false]);
});

test('the memo survives a round trip, drops broken parts, and keeps a week and sixty lines', () => {
  const r = run({ subs: subs([row('a', { state: 'needs-login' })]) });
  assert.deepEqual(inboxMemoRead(JSON.stringify(r.memo), NOW), r.memo);
  assert.deepEqual(inboxMemoRead('{oops', NOW), { v: 1, base: NOW, log: [], on: {}, read: {}, ver: '' });
  assert.deepEqual(inboxMemoRead({ v: 2, base: 1 }, NOW).log, []);
  assert.deepEqual(inboxMemoRead({ v: 1, base: 5, log: [null, { id: 'x' }, { id: 'y', key: 'k', say: ' ', at: 1 }], on: { k: 3 }, read: { a: 'x', b: 7 } }, 20), { v: 1, base: 5, log: [], on: {}, read: { b: 7 }, ver: '' });
  // 시계가 앞선 기록을 앞으로 올 일로 두지 않는다
  assert.equal(inboxMemoRead({ v: 1, base: NOW + D, log: [], on: {}, read: {} }, NOW).base, NOW);
  assert.deepEqual(rowsOf(r.memo, inboxFacts({}, NOW + INBOX_KEEP_MS + H), {}, NOW + INBOX_KEEP_MS + H), [], '일주일이 지나면 사라진다');
  const many = run({ office: office(Array.from({ length: 80 }, (_, i) => task({ id: 't' + i, status: 'failed', updatedAt: iso(i * MIN) }))) }).rows;
  assert.equal(many.length, INBOX_MAX);
});

test('a new app version leaves one line; the first version seen and an unknown one leave none', () => {
  let m = run({ version: '' }).memo;
  assert.equal(m.ver, '');
  m = run({ version: '0.5.22' }, { memo: m }).memo;
  assert.equal(m.log.length, 0);
  const r = run({ version: '0.5.23' }, { memo: m, now: NOW + H });
  assert.deepEqual(r.rows.map(x => [x.where, x.say, x.act.label]), [['SYNK', 'SYNK가 새 판 0.5.23으로 바뀌었습니다.', '업데이트 보기']]);
  assert.equal(run({ version: '' }, { memo: r.memo, now: NOW + 2 * H }).rows.length, 1);
});

test('the scene says how many are new and where the to-dos are, and covers empty, reading, failed and many', () => {
  const names = { office: '사무실', subs: '구독', backup: '업무 백업', bizplan: '사업계획서' };
  const r = run({ subs: subs([row('a', { state: 'needs-login' }), row('b', weekly(100))]) }).rows;
  let sc = inboxScene({ rows: r, open: true, todo: 2, load: { subs: 'ok' }, names });
  assert.deepEqual([sc.say, sc.then, sc.count, sc.groups.map(g => g.day), sc.fail, sc.busy, sc.hidden], ['새 알림이 2개 있습니다.', '할 일 2개는 오늘에 있습니다.', 2, ['오늘'], null, '', 0]);
  assert.deepEqual(inboxScene({ rows: r, open: false }), { open: false, count: 2 });
  assert.deepEqual(['새 알림은 없습니다.', '지난 7일의 알림을 모았습니다.'], (({ say, then }) => [say, then])(inboxScene({ rows: r.map(x => ({ ...x, fresh: false })), open: true, load: { subs: 'ok' }, names })));
  sc = inboxScene({ rows: [], open: true, load: { subs: 'ok', bizplan: 'ok' }, names });
  assert.deepEqual([sc.say, sc.then], ['아직 알림이 없습니다.', '구독 한도나 사업계획서 심사처럼 알려 드릴 일이 생기면 여기에 남깁니다.']);
  assert.deepEqual((({ say, then }) => [say, then])(inboxScene({ rows: [], open: true, load: { subs: 'checking' }, names })), ['알림을 확인하고 있습니다.', '']);
  sc = inboxScene({ rows: [], open: true, load: { subs: 'failed', bizplan: 'checking' }, names });
  assert.deepEqual([sc.say, sc.then, sc.fail], ['구독 소식을 불러오지 못했습니다.', '다시 불러오면 알림을 이어서 보여 드립니다.', { say: '', label: '다시 불러오기' }]);
  assert.deepEqual(inboxScene({ rows: r, open: true, load: { subs: 'failed', bizplan: 'failed' }, names }).fail.say, '구독과 사업계획서 소식을 불러오지 못했습니다.');
  assert.equal(inboxScene({ rows: r, open: true, load: { bizplan: 'checking' }, names }).busy, '새 소식을 확인하고 있습니다.');
  const many = run({ office: office(Array.from({ length: 33 }, (_, i) => task({ id: 't' + i, status: 'failed', updatedAt: iso(i * H) }))) }).rows;
  sc = inboxScene({ rows: many, open: true, load: {}, names });
  assert.deepEqual([sc.groups.reduce((n, g) => n + g.rows.length, 0), sc.hidden], [33, 0], '새 알림은 접지 않는다');
  const old = many.map((x, i) => ({ ...x, fresh: i < 3 }));
  sc = inboxScene({ rows: old, open: true, load: {}, names });
  assert.deepEqual([sc.groups.reduce((n, g) => n + g.rows.length, 0), sc.hidden], [INBOX_SHOWN, 13]);
  assert.equal(inboxScene({ rows: old, open: true, all: true, load: {}, names }).hidden, 0);
  assert.deepEqual([inboxCount(3), inboxCount(99), inboxCount(100)], ['3', '99', '99+']);
});

test('the inbox ships its stylesheet and keeps every rule under #portal-entry', () => {
  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('./solio-inbox.css') > html.indexOf('./solio-lobby.css'), '로비 겉 뒤에 싣는다');
  const raw = fs.readFileSync(new URL('../renderer/solio-inbox.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const sel of raw.replace(/@(media|supports|keyframes)[^{]*\{/g, '').split('}').map(x => x.trim()).filter(x => x.includes('{')).map(x => x.slice(0, x.indexOf('{')).trim())) {
    if (/^(from|to|\d+%)$/.test(sel)) continue;
    for (const one of sel.split(/,(?![^(]*\))/)) assert.ok(/^(html\[data-motion="reduced"\] )?#portal-entry/.test(one.trim()), one.trim());
  }
  assert.ok(!/text-decoration|border-bottom:1px solid (?!var\(--ib-line\))/.test(raw), '밑줄 장식을 두지 않는다');
});

/* ── 컨트롤러 흐름: 기록용 가짜 화면으로 회원의 알림함을 본다 ── */
const ACCOUNT = '20000000-0000-4000-8000-000000000002', OTHER = '20000000-0000-4000-8000-000000000003';
const tick = () => new Promise(resolve => setImmediate(resolve));
const pause = () => new Promise(resolve => setTimeout(resolve, 2));
async function settle(n = 20) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await pause(); } }
function memoryStorage(initial = {}) { const m = new Map(Object.entries(initial)); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), map: m }; }
function fakeView() {
  const view = { scenes: [], render(s) { view.scenes.push(s); }, intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(),
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => false, emitState() {}, dispose() {}, copyText: async () => true, last: () => view.scenes.at(-1) };
  return view;
}
const done = JSON.stringify({ v: 1, at: 1, plan: 'none', team: null, backup: null });
const store = (extra = {}) => memoryStorage({ [FIRSTRUN_KEY + ACCOUNT]: done, [FIRSTRUN_KEY + OTHER]: done, ...extra });
async function enter(t, { storage = store(), subsSnap = null, officeSnap = null, backup = null, plan = biz(), collect = null, version = '0.5.22' } = {}) {
  const view = fakeView(), places = [], chats = [], boards = [];
  const live = { plan, subs: subsSnap, office: officeSnap, collect };
  const listeners = new Set();
  const opts = {
    initialState: { status: 'restoring' }, onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onEnterDefault: () => ({ ok: true }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onOpenLegacy() {}, onCloseLegacy() {},
    subscriptions: { list: async () => live.subs || { ok: true, rows: [], check: { at: null } }, check: async () => live.subs || { ok: true, rows: [] }, snapshot: async () => live.subs, onChanged: () => () => {} },
    solioBizplan: { snapshot: async () => live.plan, act: async () => ({ ok: true }), dropFiles: async () => ({ ok: true }), onChanged: fn => { listeners.add(fn); return () => listeners.delete(fn); } },
    office: live.office ? { snapshot: async () => live.office, watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), ...(live.collect ? { collectSnapshot: async () => live.collect } : {}), onChanged: () => () => {} } : undefined,
    solioBackup: backup ? { snapshot: async () => backup, start: async () => ({ ok: true }), open: async () => ({ ok: true }), place: async p => { places.push(p); return { ok: true }; }, onChanged: () => () => {} } : undefined,
    rooms: { environment: () => ({ version: typeof version === 'function' ? version() : version }), notices: { get: () => ({ banners: true, schedule: false, mutedUntil: 0, start: '22:00', end: '08:00', weekdays: false }), set: p => p }, updates: null },
  };
  const face = createOrbFaceController({ view, options: opts, env: { storage, setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} } });
  t.after(() => face.dispose());
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  await settle(30);
  return { face, view, storage, places, chats, boards, live, changed: () => { for (const fn of listeners) fn({}); }, inbox: () => view.last().room?.inbox, memo: (a = ACCOUNT) => JSON.parse(storage.getItem(INBOX_KEY + a)) };
}
const t0 = Date.now();
const planDone = (over = {}) => biz({ view: { read: read({ at: t0 - MIN, ...over }), scores: { ...scores, at: t0 - 30e3 }, drafts: {} } });
const oldMemo = (extra = {}) => JSON.stringify({ v: 1, base: t0 - 3 * D, log: [], on: {}, read: {}, ver: '0.5.22', ...extra });

test('a member sees 「알림」 with the number of new lines; guests see none; opening covers the room, closing marks them read on this PC and puts the focus back', async t => {
  const h = await enter(t, { storage: store({ [INBOX_KEY + ACCOUNT]: oldMemo() }), plan: planDone() });
  assert.deepEqual(h.inbox(), { open: false, count: 1 });
  // 알림은 더 보기의 줄에서 연다. 새 알림 수는 그 줄의 글이 말한다(한 목록 설계 4-3)
  assert.equal(h.face.handle('place', 'more'), true); await settle();
  assert.equal(h.view.last().room.more.items.find(i => i.key === 'inbox').line, '새 알림 1건');
  assert.equal(h.face.handle('more', 'inbox'), true);
  await settle();
  let s = h.view.last();
  assert.deepEqual([s.focus, s.room.inbox.open, s.room.inbox.say, s.room.inbox.groups[0].rows[0].say, s.room.prog], ['inbox', true, '새 알림이 1개 있습니다.', '「창업계획서.docx」 심사가 끝났습니다.', 'more']);
  assert.deepEqual(h.memo().read, {}, '열려 있는 동안에는 새 알림 표시를 지우지 않는다');
  assert.equal(h.face.handle('escape'), true);
  await settle();
  s = h.view.last();
  assert.deepEqual([s.focus, s.room.inbox], ['more-row:inbox', { open: false, count: 0 }], '닫으면 연 줄로 돌아간다');
  assert.ok(h.memo().read['biz:read-1'] > 0);
  h.face.handle('inbox', 'toggle'); await settle();
  assert.equal(h.inbox().say, '새 알림은 없습니다.');
  h.face.handle('inbox', 'toggle'); await settle();
  assert.equal(h.inbox().open, false, '다시 누르면 닫힌다');
  // 다른 자리에서 찾기로 열었으면 닫을 때 머리의 지금 탭으로 간다
  h.face.handle('place', 'oneclick'); await settle();
  h.face.handle('inbox', 'toggle'); await settle(); h.face.handle('escape'); await settle();
  assert.equal(h.view.last().focus, 'place');
  // 연 채로 로그아웃하면 단추가 없고, 보고 있던 줄은 그 계정의 기록에 읽은 것으로 남는다
  h.live.plan = planDone({ id: 'read-9' }); h.changed(); await settle(30);
  assert.equal(h.inbox().count, 1);
  h.face.handle('inbox', 'toggle'); await settle();
  h.face.setState({ status: 'signed-out', accountKey: null, generation: 2 });
  await settle(30);
  assert.ok(!h.view.last().room?.inbox);
  assert.ok(h.memo().read['biz:read-9'] > 0);
  h.live.plan = biz();
  // 다른 계정으로 들어오면 그 계정의 기록을 새로 시작하고, 앞 계정의 알림함은 닫혀 있다
  h.face.setState({ status: 'signed-in', accountKey: OTHER, generation: 3 });
  await settle(30);
  assert.deepEqual(h.inbox(), { open: false, count: 0 });
  assert.deepEqual([h.memo(OTHER).read, h.memo(OTHER).log], [{}, []], '앞 계정의 줄과 읽음 표시가 넘어오지 않는다');
});

test('every way to another room closes it: the three places, an old key, the same room again, settings, the plan room; opening the fan only hides it', async t => {
  const h = await enter(t, { storage: store({ [INBOX_KEY + ACCOUNT]: oldMemo() }), plan: planDone(), officeSnap: office([]) });
  const open = async () => { if (!h.inbox().open) h.face.handle('inbox', 'toggle'); await settle(); assert.equal(h.inbox().open, true); };
  await open(); h.face.handle('place', 'oneclick'); await settle();
  assert.deepEqual([h.inbox().open, h.view.last().room.prog], [false, 'oneclick'], '오늘에서 오늘 탭을 다시 골라도 닫힌다(GPT 검수 GC8)');
  for (const key of ['more', 'setup', 'oneclick']) {
    await open(); assert.equal(h.face.handle('place', key), true); await settle();
    assert.deepEqual([h.inbox().open, h.view.last().room.place.place], [false, key]);
  }
  // 옛 일감 열쇠로 와도 오늘이고, 일감 겹창은 서지 않는다
  await open(); assert.equal(h.face.handle('room-go', 'todo'), true); await settle();
  assert.deepEqual([h.inbox().open, h.view.last().room.prog, h.view.last().room.todo.open], [false, 'oneclick', false]);
  await open(); h.face.handle('room-go', 'office'); await settle();
  assert.deepEqual([h.inbox().open, h.view.last().room.prog], [false, 'office']);
  await open(); h.face.handle('room-go', 'office'); await settle();
  assert.equal(h.inbox().open, false, '지금 있는 방을 다시 골라도 닫힌다');
  await open(); h.face.handle('room-go', 'bizplan'); await settle();
  assert.deepEqual([h.inbox().open, h.view.last().room.prog], [false, 'bizplan']);
  await open(); h.face.handle('foot', 'settings'); await settle();
  assert.deepEqual([h.inbox().open, h.view.last().aside], [false, 'settings']);
  // 곁방 위에서 열고 닫으면 그 방이 그대로 있다
  await open(); assert.equal(h.view.last().aside, 'settings');
  h.face.handle('escape'); await settle();
  assert.deepEqual([h.inbox().open, h.view.last().aside], [false, 'settings']);
  await open(); h.face.handle('open-switch'); await settle();
  assert.deepEqual([h.view.last().fan.open, h.inbox().open], [true, true], '펼침은 알림함을 닫지 않는다');
  h.face.handle('escape'); await settle();
  assert.deepEqual([h.view.last().fan.open, h.inbox().open], [false, true], 'Esc는 펼침부터 닫는다');
  // 처음 안내를 마친 계정에는 옛 일감 열쇠(todo-start)가 열 겹창이 없다(한 목록 판 2). 알림함은 그대로다
  assert.equal(h.face.handle('todo-start'), false); await settle();
  assert.deepEqual([h.inbox().open, h.view.last().room.todo.open], [true, false]);
  // 처음 안내가 남은 계정에서는 그 안내가 서며 알림함을 닫는다
  const g = await enter(t, { storage: memoryStorage({ [INBOX_KEY + ACCOUNT]: oldMemo() }), plan: planDone(), officeSnap: office([]) });
  g.face.handle('inbox', 'toggle'); await settle();
  assert.equal(g.inbox().open, true);
  assert.equal(g.face.handle('todo-start'), true); await settle();
  assert.deepEqual([g.inbox().open, g.view.last().room.todo.open], [false, true]);
});

test('a line that stands in 오늘 goes to that row and is not counted again, also before the first-time guide is done', async t => {
  const snap = () => office([
    task({ id: 'p1', provider: 'claude', status: 'paused', updatedAt: iso(H, t0) }),
    task({ id: 'f1', provider: 'claude', status: 'failed', reason: 'PROVIDER', prompt: '주간 보고 쓰기', updatedAt: iso(MIN, t0) }),
  ]);
  const h = await enter(t, { storage: store({ [INBOX_KEY + ACCOUNT]: oldMemo() }), officeSnap: snap() });
  const rows = Object.values(h.view.last().room.today.bands).flatMap(b => b.rows.map(r => r.id));
  assert.deepEqual([h.inbox().count, rows.filter(id => id.startsWith('queue:'))], [0, ['queue:task:p1:paused', 'queue:task:f1:failed']], '오늘에 서 있는 실패는 할 일 수에만 있다');
  assert.equal(h.view.last().room.today.sel, 'queue:task:p1:paused');
  h.face.handle('inbox', 'toggle'); await settle();
  const r = h.inbox().groups[0].rows[0];
  assert.deepEqual([r.card, r.fresh, r.act.label], [true, false, '할 일 보기']);
  assert.equal(h.inbox().then, `할 일 ${h.view.last().room.today.count}개는 오늘에 있습니다.`);
  assert.equal(h.view.last().room.today.count, rows.length);
  h.face.handle('inbox', 'row:' + r.key); await settle();
  const s = h.view.last();
  assert.deepEqual([s.room.inbox.open, s.room.prog, s.room.today.sel], [false, 'oneclick', 'queue:task:f1:failed']);
  // 처음 안내가 아직 남았어도 그 줄은 오늘에 함께 서 있다
  const g = await enter(t, { storage: memoryStorage({ [INBOX_KEY + ACCOUNT]: oldMemo() }), officeSnap: snap() });
  g.face.handle('place', 'more'); await settle(); g.face.handle('more', 'inbox'); await settle();
  const r2 = g.inbox().groups[0].rows[0];
  assert.deepEqual([r2.fresh, r2.act.label], [false, '할 일 보기']);
  g.face.handle('inbox', 'row:' + r2.key); await settle();
  const n = g.view.last();
  assert.deepEqual([n.room.prog, n.room.today.sel, n.room.todo.open], ['oneclick', 'queue:task:f1:failed', false]);
  // 없는 줄이나 닫힌 알림함의 누름은 아무 일도 하지 않는다
  assert.equal(g.face.handle('inbox', 'row:' + r2.key), false);
  assert.equal(g.face.handle('inbox', 'more'), false);
});

test('a reply finished on 오늘 is kept in 알림 without counting as new, and undoing it takes the line back', async t => {
  const quote = task({ id: 'q1', provider: 'codex', quoteSource: { parentId: 'm1', subject: '행사 촬영 견적', from: '한가람 <gaeram@example.com>', date: iso(3 * H, t0) }, quoteOutcome: 'draft', answer: '안녕하세요. 견적을 보내 드립니다.', updatedAt: iso(H, t0) });
  const h = await enter(t, { storage: store({ [INBOX_KEY + ACCOUNT]: oldMemo({ read: { 'task:q1': t0 - MIN } }) }), officeSnap: office([quote]) });
  const says = () => { h.face.handle('inbox', 'toggle'); const s = h.inbox(), rows = s.groups.flatMap(g => g.rows); h.face.handle('inbox', 'toggle'); return rows.map(r => [r.where, r.say, r.fresh, r.act?.label ?? null]); };
  const DRAFT = ['견적부', '한가람님의 견적 문의에 보낼 답장 초안을 썼습니다.', false];
  assert.deepEqual(says().map(r => r.slice(0, 3)), [DRAFT]);
  const press = () => h.face.handle('today-list', { act: 'c', id: h.view.last().room.today.controls.find(c => c.label === '보냈어요').id });
  const fin = () => JSON.parse(h.storage.getItem(SOLIO_TODO_KEY + ACCOUNT)).fin.length;
  // 잘못 눌러 되돌리면 알림의 그 줄도 빠진다
  assert.equal(press(), true);
  assert.equal(fin(), 1);
  assert.equal(h.face.handle('today-list', { act: 'c', id: 'undo' }), true); await settle();
  assert.deepEqual([fin(), says().map(r => r.slice(0, 3))], [0, [DRAFT]]);
  assert.equal(press(), true); await settle();
  assert.deepEqual([h.inbox().count, says().map(r => r.slice(0, 3))], [0, [['견적부', '한가람님께 견적 답장을 보냈습니다.', false], DRAFT]]);
  assert.equal(says()[0][3], null, '끝낸 일은 갈 곳이 없는 줄이다');
  assert.equal(fin(), 1);
});

test('what was already in front of the person is not new: what Solio gathered while 오늘 is up, and the open staff and plan rooms', async t => {
  const gathered = task({ id: 's1', provider: 'claude', departmentId: 'solio', feature: 'contests', featureCounted: true, updatedAt: new Date().toISOString() });
  const h = await enter(t, { storage: memoryStorage({ [INBOX_KEY + ACCOUNT]: oldMemo() }), officeSnap: office([task({ id: 'd1', provider: 'claude', updatedAt: new Date().toISOString() }), gathered]), collect: { ok: true } });
  assert.deepEqual([h.inbox().count, h.memo().read['task:d1'], h.memo().read['task:s1'] > 0], [1, undefined, true], '오늘 끝난 맡긴 일은 그날 새 알림이고, 솔리오가 모은 것은 오늘에 줄로 서서 알림으로 세지 않는다');
  // 처음 안내 창이 서 있는 동안에는 뒤의 방이 보이지 않으니 읽은 것이 아니다
  h.face.handle('todo-start'); await settle();
  assert.deepEqual([h.view.last().room.todo.open, h.memo().read['task:d1']], [true, undefined]);
  h.face.handle('escape'); await settle();
  h.face.handle('room-go', 'office'); await settle();
  assert.ok(h.memo().read['task:d1'] > 0, 'AI 직원 방이 새 결과를 제 표시로 보이므로 읽은 것이다');
  assert.equal(h.inbox().count, 0);
  h.face.handle('room-go', 'bizplan'); await settle();
  h.live.plan = planDone({ id: 'read-2' });
  h.changed(); await settle(30);
  assert.equal(h.inbox().count, 0, '그 방에서 보고 있던 결과다');
  assert.ok(h.memo().read['biz:read-2'] > 0);
  // 옛 화면이 앞을 가린 동안 끝난 것은 본 것이 아니다
  h.face.handle('foot', 'account'); await settle();
  assert.equal(h.view.last().mode, 'legacy');
  h.live.plan = planDone({ id: 'read-3' });
  h.changed(); await settle(30);
  assert.equal(h.memo().read['biz:read-3'], undefined);
});

test('「배너와 조용한 시간 설정」 opens the settings room at its 알림 row and comes back to the inbox; the backup screen steps aside while the inbox is up', async t => {
  const backup = { ok: true, available: true, view: 'status', engine: { installed: true, version: '0.8.0', host: true }, status: { state: 'safe', folders: 3, lastBackupAt: iso(H, t0), nextRunAt: iso(-H, t0), writtenAt: iso(H, t0), attention: [] }, install: { phase: 'idle' } };
  const h = await enter(t, { storage: store({ [INBOX_KEY + ACCOUNT]: oldMemo() }), backup });
  h.face.handle('inbox', 'toggle'); await settle();
  assert.equal(h.face.handle('inbox', 'settings'), true);
  await settle();
  let s = h.view.last();
  assert.deepEqual([s.aside, s.room.inbox.open, s.rooms.settings.focus?.key], ['settings', false, 'notice']);
  h.face.handle('aside-back'); await settle();
  s = h.view.last();
  assert.deepEqual([s.aside, s.room.inbox.open, s.room.prog, s.focus], [null, true, 'oneclick', 'inbox']);
  h.face.handle('escape'); await settle();
  // 설정 안에서 다른 곁방에 다녀와도 알림함으로 돌아온다
  h.face.handle('inbox', 'toggle'); await settle(); h.face.handle('inbox', 'settings'); await settle();
  h.face.handle('room', { room: 'settings', key: 'pc', act: 'pc-open', arg: '', fields: {} }); await settle();
  assert.equal(h.view.last().aside, 'pc');
  h.face.handle('aside-back'); await settle();
  assert.equal(h.view.last().aside, 'settings');
  h.face.handle('aside-back'); await settle();
  assert.deepEqual([h.view.last().aside, h.inbox().open], [null, true]);
  h.face.handle('escape'); await settle();
  // 설정을 그냥 열고 닫으면 알림함이 서지 않는다
  h.face.handle('foot', 'settings'); await settle(); h.face.handle('aside-back'); await settle();
  assert.equal(h.inbox().open, false);
  h.face.handle('room-go', 'backup'); await settle();
  assert.equal(h.places.at(-1)?.shown, true);
  h.face.handle('inbox', 'toggle'); await settle();
  assert.equal(h.places.at(-1)?.shown, false, '방 안 화면이 알림함을 덮지 않는다');
  h.face.handle('inbox', 'close'); await settle();
  assert.equal(h.places.at(-1)?.shown, true);
});

test('the first start writes when it began, so what happens while the app is closed is new next time', async t => {
  const h = await enter(t, {});
  assert.ok(Number.isFinite(h.memo().base));
  assert.equal(h.memo().ver, '0.5.22');
  const k = await enter(t, { storage: store({ [INBOX_KEY + ACCOUNT]: oldMemo() }), version: '0.5.23' });
  assert.deepEqual([k.inbox().count, k.memo().ver], [1, '0.5.23']);
  assert.equal(k.storage.getItem(INBOX_KEY + OTHER), null, '다른 계정의 기록은 건드리지 않는다');
  assert.ok(k.storage.getItem(SOLIO_TODO_KEY + ACCOUNT) === null || typeof k.storage.getItem(SOLIO_TODO_KEY + ACCOUNT) === 'string');
});

/* 사무실(2026-12-17 사무실 설계 4-4): 자세히에 서 있는 봇의 새 알림만 읽은 것이다. 새 판 알림은 점검 봇의 것이다(카본 검수 C1) */
test('the office reads only what the bot in its detail shows: a bot opened from elsewhere counts at once, the bot seen before does not, and a closed sheet on a narrow window reads nothing', async t => {
  const live = { version: '0.5.22' };
  const h = await enter(t, { storage: store({ [INBOX_KEY + ACCOUNT]: oldMemo() }), version: () => live.version });
  const sel = () => h.view.last().room?.more?.office?.sel;
  // 읽은 기록은 줄의 이름(열쇠@때)으로 적힌다
  const readOf = key => Object.entries(h.memo().read || {}).find(([id]) => id.startsWith(key + '@'))?.[1];
  // 사무실에서 점검 봇을 보고 내 가게로 간다
  assert.equal(h.face.handle('place', 'more'), true); await settle();
  assert.equal(h.face.handle('office', { act: 'c', id: 'bot:guard' }), true); await settle();
  assert.equal(sel(), 'guard');
  assert.equal(h.face.handle('place', 'setup'), true); await settle();
  // 그사이 새 판이 와서 점검 봇의 새 알림이 선다
  live.version = '0.5.23';
  h.changed(); await settle(30);
  assert.deepEqual([h.inbox().count, readOf('ver:0.5.23')], [1, undefined]);
  // 내 가게에서 기획 봇을 바로 연다. 앞서 본 점검 봇의 알림은 읽은 것이 아니다
  assert.equal(h.face.handle('shop', 'office:grant'), true); await settle();
  assert.equal(sel(), 'grant');
  assert.deepEqual([h.inbox().count, readOf('ver:0.5.23')], [1, undefined], '보지 않은 봇의 알림을 읽은 것으로 적지 않는다');
  // 점검 봇을 고르면 그 자리에서 읽은 것이다
  assert.equal(h.face.handle('office', { act: 'c', id: 'bot:guard' }), true); await settle();
  assert.equal(sel(), 'guard');
  assert.ok(readOf('ver:0.5.23') > 0);
  assert.equal(h.inbox().count, 0);
  // 좁은 판에서 덮개를 닫고 목록만 보는 동안 온 알림은 읽지 않는다. 덮개를 열면 읽는다
  assert.equal(h.face.handle('office', { act: 'size', narrow: true }), true); await settle();
  if (h.view.last().room.more.office.open) { h.face.handle('office', { act: 'key', key: 'esc' }); await settle(); }
  assert.equal(h.view.last().room.more.office.open, false);
  live.version = '0.5.24';
  h.changed(); await settle(30);
  assert.deepEqual([h.inbox().count, readOf('ver:0.5.24')], [1, undefined], '덮개가 닫힌 목록에서는 일지를 보지 않았다');
  assert.equal(h.face.handle('office', { act: 'c', id: 'bot:guard' }), true); await settle();
  assert.equal(h.view.last().room.more.office.open, true);
  assert.ok(readOf('ver:0.5.24') > 0);
});
