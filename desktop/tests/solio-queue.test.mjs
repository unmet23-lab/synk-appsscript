// 솔리오 「한 번에 처리」의 순위 규칙과 할 일 모으기(docs/디자인/솔리오_한번에처리_20261124/README.md 3절 · 4절). 자료는 모두 합성이다.
// 공개 저장소라 이름과 메일은 지어낸 것만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solioQueue, solioQueueTier, solioQueueMemoPrune, solioTodoItems, solioTodoAiSay, solioTodoMoved, quoteAddress, QUEUE_TIER, QUEUE_LATER_MS, QUEUE_FAILED_MS, BACKUP_UPDATE_KEY } from '../renderer/solio-queue.mjs';
import { solioBackupView } from '../renderer/solio-backup-model.mjs';
import { officeState, officeReduce } from '../renderer/office-model.mjs';

const H = 3600e3, D = 24 * H;
const NOW = new Date(2026, 10, 24, 15, 0).getTime(); // 2026-11-24(화) 15:00
const keys = r => r.queue.map(i => i.key);

test('the four tiers (워크스페이스 13절): outside and due today, waiting on me, due today, then the rest', () => {
  assert.equal(solioQueueTier({ outside: true, dueAt: NOW + 8 * H }, NOW), QUEUE_TIER.outsideToday); // 오늘 23:00
  assert.equal(solioQueueTier({ outside: true, dueAt: NOW - 2 * D }, NOW), QUEUE_TIER.outsideToday, '지난 기한도 오늘 기한으로 센다');
  assert.equal(solioQueueTier({ outside: true, dueAt: NOW + 9 * H }, NOW), QUEUE_TIER.waitingOnMe, '내일 0시 기한은 오늘이 아니다');
  assert.equal(solioQueueTier({ outside: true }, NOW), QUEUE_TIER.waitingOnMe, '기한 없는 고객 일은 ②');
  assert.equal(solioQueueTier({ waiting: true, dueAt: NOW + H }, NOW), QUEUE_TIER.waitingOnMe);
  assert.equal(solioQueueTier({ dueAt: NOW + 8 * H }, NOW), QUEUE_TIER.dueToday);
  assert.equal(solioQueueTier({ dueAt: NOW - 3 * D }, NOW), QUEUE_TIER.dueToday);
  assert.equal(solioQueueTier({ dueAt: NOW + 9 * H }, NOW), QUEUE_TIER.rest, '내일 기한은 ④');
  assert.equal(solioQueueTier({}, NOW), QUEUE_TIER.rest);
});

test('inside a tier: the earlier deadline first, then the oldest, then the key; the card says why in Solio words', () => {
  const r = solioQueue([
    { key: 'rest-new', since: NOW - H },
    { key: 'rest-due', dueAt: NOW + 40 * H, since: NOW - 10 * 60e3 },
    { key: 'wait-new', waiting: true, since: NOW - 5 * 60e3 },
    { key: 'rest-old', since: NOW - 3 * D },
    { key: 'today-late', outside: true, dueAt: NOW + 6 * H },
    { key: 'wait-old', waiting: true, since: NOW - 2 * H },
    { key: 'wait-due', waiting: true, dueAt: NOW + 5 * D, since: NOW - 60e3 },
    { key: 'due-late', dueAt: NOW + 2 * H },
    { key: 'due-past', dueAt: NOW - 2 * H },
    { key: 'today-past', outside: true, dueAt: NOW - H },
    { key: 'cust', outside: true, since: NOW - 30 * H },
    { key: 'rest-b' }, { key: 'rest-a' },
  ], NOW);
  assert.deepEqual(keys(r), ['today-past', 'today-late', 'wait-due', 'cust', 'wait-old', 'wait-new', 'due-past', 'due-late', 'rest-due', 'rest-old', 'rest-new', 'rest-a', 'rest-b']);
  const why = Object.fromEntries(r.queue.map(i => [i.key, i.why]));
  assert.deepEqual([why['today-past'], why['today-late'], why.cust, why['wait-old'], why['due-past'], why['due-late'], why['rest-old']],
    ['기한이 지나 고객이 기다립니다', '고객이 오늘까지 기다립니다', '고객이 기다립니다', '내 결정을 기다립니다', '기한이 지났습니다', '오늘까지입니다', '']);
  assert.deepEqual(r.queue.map(i => i.obj).slice(0, 2), ['today-past', 'today-late'], '열쇠 꼴이 아니면 대상은 열쇠 그대로다');
});

test('AI work stays out of the line, later holds an item for three hours, done items never come back, duplicates count once', () => {
  const items = [{ key: 'a', waiting: true, since: NOW - H }, { key: 'ai', ai: true, src: 'office' }, { key: 'b' }, { key: 'c' }, { key: 'a', since: 0 }];
  const r = solioQueue(items, NOW, { later: { b: NOW - H }, done: { c: NOW - D } });
  assert.deepEqual(keys(r), ['a']);
  assert.deepEqual(r.ai.map(i => i.key), ['ai']);
  assert.deepEqual(r.later.map(i => [i.key, i.back]), [['b', NOW - H + QUEUE_LATER_MS]]);
  assert.deepEqual(r.past, ['c'], '끝냈다고 적었지만 자료에는 남은 일은 열쇠로 알려 준다');
  assert.deepEqual(keys(solioQueue(items, NOW + 2 * H + 1, { later: { b: NOW - H } })), ['a', 'b', 'c'], '세 시간이 지나면 미룬 일이 다시 선다');
  assert.equal(r.queue[0].since, NOW - H, '같은 열쇠는 처음 것만 센다');
});

test('the memo keeps only live later marks and done marks younger than thirty days', () => {
  const m = solioQueueMemoPrune({ later: { a: NOW - H, b: NOW - 4 * H, c: NOW + H, d: 'x' }, done: { e: NOW - 29 * D, f: NOW - 31 * D } }, NOW);
  assert.deepEqual(m, { later: { a: NOW - H }, done: { e: NOW - 29 * D }, fin: [] });
  assert.deepEqual(solioQueueMemoPrune(null, NOW), { later: {}, done: {}, fin: [] });
  // 오늘에서 사람이 끝낸 일은 알림이 보이는 이레 안의 것만, 많아야 마흔 줄 남긴다(한 목록 설계 3-7)
  const fin = solioQueueMemoPrune({ fin: [{ key: 'a', at: NOW - H, where: '구독', say: '다시 로그인했습니다.' }, { key: 'old', at: NOW - 7 * D, say: '오래된 일' }, { key: 'week', at: NOW - 6 * D, say: '엿새 전 일' }, { key: 'b', at: NOW + H, say: '앞선 시각' }, { key: 'c', at: NOW - 60e3, say: ' ' }, 'x'] }, NOW).fin;
  assert.deepEqual(fin, [{ key: 'a', at: NOW - H, where: '구독', say: '다시 로그인했습니다.' }, { key: 'week', at: NOW - 6 * D, where: '', say: '엿새 전 일' }]);
  const many = Array.from({ length: 50 }, (_, i) => ({ key: 'k' + i, at: NOW - (50 - i) * 60e3, say: i + '번째' }));
  assert.deepEqual(solioQueueMemoPrune({ fin: many }, NOW).fin.map(f => f.key), many.slice(-40).map(f => f.key), '늦은 마흔 줄만 남는다');
});

/* 사무실 판(본체 office.snapshot의 꼴). 맡긴 일만 있고 세션은 없다(지금 실제 앱처럼) */
const office = tasks => ({ ok: true, available: true, state: { sessions: {} }, departments: [{ id: 'dq', name: '견적부' }], assignments: {}, tasking: { tasks } });
const task = extra => ({ id: 't' + Math.random().toString(16).slice(2, 8), provider: 'codex', status: 'completed', reason: '', prompt: '견적 문의 정리', createdAt: new Date(NOW - 2 * H).toISOString(), updatedAt: new Date(NOW - H).toISOString(), departmentName: '견적부', ...extra });

test('office tasks: a quote draft is a customer waiting, terminal and paused tasks wait on me, running tasks are AI work', () => {
  const draft = task({ id: 'q1', quoteSource: { parentId: 'p1', subject: '12월 행사 촬영 견적', from: '"한가람" <gaeram@example.com>', date: new Date(NOW - 26 * H).toISOString() }, quoteOutcome: 'draft', answer: '안녕하세요. 견적을 보내 드립니다.' });
  const term = task({ id: 'q2', provider: 'claude', status: 'terminal', canOpenTerminal: true, prompt: '랜딩 페이지 고치기\n둘째 줄', updatedAt: new Date(NOW - 3 * H).toISOString() });
  const paused = task({ id: 'q3', status: 'paused', prompt: '주간 보고 쓰기' });
  const running = task({ id: 'q4', status: 'running' });
  const queued = task({ id: 'q5', status: 'queued' });
  const done = task({ id: 'q6', status: 'completed', answer: '끝났습니다.' });
  const items = solioTodoItems({ office: office([draft, term, paused, running, queued, done]) }, NOW);
  const r = solioQueue(items, NOW);
  assert.deepEqual(keys(r), ['quote:q1', 'task:q2:terminal', 'task:q3:paused'], '고객이 26시간 기다린 초안이 먼저다');
  assert.deepEqual(r.queue.map(i => [i.obj, i.why]), [['task:q1', '고객이 기다립니다'], ['task:q2', '내 결정을 기다립니다'], ['task:q3', '내 결정을 기다립니다']]);
  assert.deepEqual(r.ai.map(i => i.obj), ['task:q4', 'task:q5'], 'AI 일에도 대상이 붙는다(멈춘 일을 다시 시작하면 같은 대상이 AI 쪽으로 간다)');
  assert.deepEqual(r.ai.map(i => i.key), ['task:q4', 'task:q5']);
  const [q, t, p] = r.queue;
  assert.equal(q.say, '한가람님의 견적 문의에 보낼 답장 초안이 있습니다.');
  // 「메일에 넣어 열기」(솔리오 첫 화면 12-02): 받는 사람을 읽은 초안은 메일 창이 꽉 찬 단추다. 누르기 전에 나가는 것 한 줄이 선다
  assert.equal(q.then, '「12월 행사 촬영 견적」 답장입니다. 메일 프로그램에 넣어 보내 주세요.');
  assert.equal(q.out, 'gaeram@example.com 앞으로 답장 한 통이 나갑니다. 첨부는 없고, 보내기는 메일 프로그램에서 누릅니다.');
  // 배달이나 쉬는 날 영업을 한다고 쓴 초안의 안내는 다른 글과 섞지 않고 제 칸으로 넘긴다
  const noted = solioQueue(solioTodoItems({ office: office([{ ...draft, quoteNote: '가게 사정과 맞는지 보고 보내 주세요.' }]) }, NOW), NOW).queue[0];
  assert.deepEqual([q.caution, noted.caution, noted.then], ['', '가게 사정과 맞는지 보고 보내 주세요.', q.then]);
  assert.deepEqual(q.acts.map(a => [a.id, a.kind]), [['mail', 'mail'], ['copy', 'copy'], ['sent', 'mark'], ['go', 'go']]);
  assert.deepEqual(q.acts[0].run, { task: { id: 'q1', kind: 'mailDraft' }, copy: '안녕하세요. 견적을 보내 드립니다.' }, '본체에는 맡긴 일 번호만 간다');
  assert.equal(q.acts[1].run.copy, '안녕하세요. 견적을 보내 드립니다.');
  assert.equal(q.done, '한가람님께 견적 답장을 보냈습니다.', '줄에서 빠지면 「오늘 솔리오가 끝낸 일」에 남는 한 줄');
  assert.equal(t.done, '「랜딩 페이지 고치기」 일의 터미널 확인을 마쳤습니다.');
  assert.equal(p.done, '「주간 보고 쓰기」 일을 다시 시작했습니다.');
  // 주소를 읽지 못한 문의는 지금처럼 복사가 꽉 찬 단추이고 나가는 것 줄도 없다. 「%」가 든 주소는 받지 않는다
  for (const from of ['한가람', '<not an address>', 'a%3Fcc%3Dx@example.com']) {
    const [only] = solioQueue(solioTodoItems({ office: office([task({ id: 'q9', quoteSource: { parentId: 'p9', subject: '견적', from }, quoteOutcome: 'draft', answer: '초안' })]) }, NOW), NOW).queue;
    assert.deepEqual([only.acts.map(a => a.id), only.out], [['copy', 'sent', 'go'], ''], from);
  }
  assert.equal(quoteAddress({ from: 'buyer@example.com' }), 'buyer@example.com');
  assert.equal(t.say, '「랜딩 페이지 고치기」 일을 맡은 Claude Code 직원이 공식 터미널에서 확인을 기다립니다.');
  assert.deepEqual(t.acts[0], { id: 'terminal', label: '터미널 열기', kind: 'open', run: { task: { id: 'q2', kind: 'terminal' } } });
  assert.equal(p.say, '「주간 보고 쓰기」 일이 멈춰 있습니다.');
  assert.deepEqual(p.acts[0].run, { task: { id: 'q3', kind: 'resume' } });
  assert.equal(solioTodoAiSay(r.ai), 'AI 직원 둘이 일하고 있습니다.');
});

test('office tasks: Codex terminal results follow the office card split, and paused or stopped quote work stays a customer wait', () => {
  const member = task({ id: 'm1', status: 'interrupted', reason: 'MEMBER_RESULT', viaTerminal: true });
  const manualStop = task({ id: 'm2', status: 'interrupted', reason: 'MANUAL_RESULT', viaTerminal: true });
  const manualTerm = task({ id: 'm3', status: 'terminal', reason: 'MANUAL_RESULT', viaTerminal: true, canOpenTerminal: true });
  const legacy = task({ id: 'm4', status: 'interrupted', reason: 'UNCONFIRMED', viaTerminal: true });
  const quote = { parentId: 'p2', subject: '촬영 견적', from: '<buyer@example.com>', date: new Date(NOW - 5 * H).toISOString() };
  const qPaused = task({ id: 'm5', status: 'paused', quoteSource: quote });
  const qStopped = task({ id: 'm6', status: 'interrupted', reason: 'NO_ANSWER', quoteSource: quote });
  const qCancelled = task({ id: 'm7', status: 'interrupted', reason: 'CANCELLED', quoteSource: quote });
  const r = solioQueue(solioTodoItems({ office: office([member, manualStop, manualTerm, legacy, qPaused, qStopped, qCancelled]) }, NOW), NOW);
  assert.deepEqual(keys(r).sort(), ['quote-paused:m5', 'quote-stopped:m6', 'task:m2:manual', 'task:m3:manual'].sort(), '직원이 끝낸 일과 옛 기록은 할 일이 아니다');
  const by = Object.fromEntries(r.queue.map(i => [i.key, i]));
  assert.equal(by['task:m2:manual'].say, '「견적 문의 정리」 일의 답을 직접 붙여 넣어 보관해야 합니다.', '중단된 수기 보관도 「끝내지 못했습니다」가 아니다');
  assert.deepEqual(by['task:m3:manual'].acts.map(a => a.kind), ['go']);
  assert.equal(by['quote-paused:m5'].say, 'buyer@example.com님의 견적 답장 일이 멈춰 있습니다.');
  assert.deepEqual(by['quote-paused:m5'].acts[0], { id: 'resume', label: '다시 시작', kind: 'do', run: { task: { id: 'm5', kind: 'resume' } } });
  assert.deepEqual([by['quote-paused:m5'].obj, by['quote-stopped:m6'].obj], ['task:m5', 'task:m6']);
  assert.deepEqual(r.queue.filter(i => i.key.startsWith('quote')).map(i => i.why), ['고객이 기다립니다', '고객이 기다립니다']);
  assert.deepEqual(by['quote-stopped:m6'].acts.map(a => a.kind), ['go']);
});

test('office tasks: mailbox choice and search review wait on me and go to the office; only recent failures count; cancelled never', () => {
  const choose = task({ id: 'c1', status: 'failed', reason: 'MAIL_CHOOSE' });
  const review = task({ id: 'c2', status: 'failed', reason: 'MAIL_REVIEW', mailSearch: true });
  const recent = task({ id: 'c3', status: 'failed', reason: 'NO_ANSWER', updatedAt: new Date(NOW - 5 * H).toISOString() });
  const stale = task({ id: 'c4', status: 'interrupted', updatedAt: new Date(NOW - QUEUE_FAILED_MS - H).toISOString() });
  const cancelled = task({ id: 'c5', status: 'failed', reason: 'CANCELLED' });
  const terminalNoOpen = task({ id: 'c6', status: 'terminal', canOpenTerminal: false });
  const r = solioQueue(solioTodoItems({ office: office([choose, review, recent, stale, cancelled, terminalNoOpen]) }, NOW), NOW);
  assert.deepEqual(keys(r).sort(), ['task:c1:choose', 'task:c2:review', 'task:c3:failed', 'task:c6:terminal'].sort());
  const by = k => r.queue.find(i => i.key === k);
  assert.deepEqual(by('task:c1:choose').acts.map(a => [a.kind, a.run]), [['go', { prog: 'office', officeTask: 'c1' }]]);
  assert.equal(by('task:c3:failed').tier, QUEUE_TIER.rest);
  assert.equal(by('task:c1:choose').tier, QUEUE_TIER.waitingOnMe);
  assert.deepEqual(by('task:c6:terminal').acts.map(a => a.id), ['go'], '터미널을 열 수 없으면 사무실로 간다');
});

test('줄에서 빠진 맡긴 일과 계정은 정말 다음으로 넘어갔을 때만 끝낸 것이다. 취소했거나 지웠거나 실패한 채면 아니다', () => {
  const task = (status, more = {}) => ({ office: { tasking: { tasks: [{ id: 'q1', provider: 'claude', status, reason: '', ...more }] } } }), moved = data => solioTodoMoved('task:q1', data);
  for (const s of ['queued', 'running', 'terminal', 'completed']) assert.equal(moved(task(s)), true, s);
  for (const [s, reason] of [['interrupted', 'CANCELLED'], ['interrupted', 'RESTART'], ['failed', 'LIMIT'], ['paused', '']]) assert.equal(moved(task(s, { reason })), false, s + reason);
  assert.equal(moved(task('interrupted', { provider: 'codex', viaTerminal: true, reason: 'MEMBER_RESULT' })), true, '붙여 넣어 보관한 답');
  for (const data of [{}, { office: null }, { office: { tasking: { tasks: [] } } }, { office: { tasking: { tasks: [null, { id: 'q2', status: 'running' }] } } }]) assert.equal(moved(data), false, '지운 일');
  const acct = state => solioTodoMoved('acct:claude', { subs: { rows: state ? [{ id: 'claude', state }] : [] } });
  assert.deepEqual(['ok', 'needs-login', 'elsewhere', ''].map(acct), [true, false, false, false]);
  assert.deepEqual(['backup', 'staff:s1', 'bizplan:r1:k'].map(o => solioTodoMoved(o)), [true, true, true]);
});

test('office sessions with hook news: an approval question waits on me, a finished turn is seen in place, a working session is AI work', () => {
  const M = 60e3, hook = (id, event, at, extra = {}) => ({ kind: 'hook', event, sessionId: id, cwd: 'C:\\qa\\shop', tool: 'claude', at, ...extra });
  let st = officeState();
  for (const e of [
    hook('s-ask', 'SessionStart', NOW - 30 * M), hook('s-ask', 'PostToolUse', NOW - 20 * M, { toolName: 'Bash' }), hook('s-ask', 'Notification', NOW - 4 * M, { notificationType: 'permission_prompt' }),
    hook('s-done', 'SessionStart', NOW - 30 * M), hook('s-done', 'PostToolUse', NOW - 25 * M, { toolName: 'Edit' }), hook('s-done', 'Stop', NOW - 2 * M),
    hook('s-work', 'SessionStart', NOW - 10 * M), hook('s-work', 'PostToolUse', NOW - 20e3, { toolName: 'Read' }),
  ]) st = officeReduce(st, e, { departments: [] });
  const snap = { ...office([]), state: st };
  const r = solioQueue(solioTodoItems({ office: snap }, NOW), NOW);
  assert.deepEqual(keys(r), ['ask:s-ask', 'done:s-done']);
  assert.deepEqual(r.ai.map(i => i.key), ['staff:s-work']);
  // 승인을 기다리는 직원의 글은 모두 짧은 이름으로 말한다. 끝낸 뒤 알림에 남는 글에도 제품 이름이 서지 않는다(카본 화면 검수 D1)
  assert.deepEqual([r.queue[0].say, r.queue[0].done, r.queue[0].wait], ['shop 폴더의 Claude 직원이 승인을 기다립니다.', 'shop 폴더의 Claude 직원 승인을 마쳤습니다.', 'Claude 창에서 승인하면 이 일은 목록에서 빠집니다.']);
  assert.equal(r.queue[0].since, NOW - 4 * M);
  assert.deepEqual(r.queue[1].acts, [{ id: 'seen', label: '확인했어요', kind: 'do', run: { office: { room: 'solio-office', act: 'row-fold', key: 'lobby' } } }]);
});

test('every card the person has to handle carries the name of the thing to do for the 오늘 list (todo, todoLine), and no product name of the tool in it', () => {
  const q = { parentId: 'p', subject: '액자 견적', from: '한지민 <jimin@example.com>', date: new Date(NOW - H).toISOString() };
  const tasks = [
    task({ id: 'held', quoteSource: q, quoteOutcome: 'held' }), task({ id: 'retry', quoteSource: q, status: 'failed', canRetry: true }), task({ id: 'paused-q', quoteSource: q, status: 'paused' }), task({ id: 'stop-q', quoteSource: q, status: 'interrupted' }),
    ...[['term', 'terminal', ''], ['pause', 'paused', ''], ['choose', 'failed', 'MAIL_CHOOSE'], ['review', 'failed', 'MAIL_REVIEW'], ['fail', 'failed', '']].map(([id, status, reason]) => task({ id, status, reason, prompt: '주간 보고 쓰기' })),
  ];
  const subs = { rows: [{ id: 's1', source: 'auto', service: 'claude', state: 'needs-login' }, { id: 's2', source: 'auto', service: 'gpt', state: 'error' }, { id: 's3', source: 'auto', service: 'claude', state: 'ok', loginUntil: NOW + 20 * H }, { id: 's4', source: 'auto', service: 'claude', state: 'ok', loginUntil: NOW - H }] };
  const cards = solioTodoItems({ office: office(tasks), subs }, NOW).filter(c => !c.ai && !c.key.startsWith('quote:'));
  assert.deepEqual(cards.map(c => c.key).sort(), ['login:s1', 'quote-held:held', 'quote-paused:paused-q', 'quote-retry:retry', 'quote-stopped:stop-q', 'read:s2', 'task:choose:choose', 'task:fail:failed', 'task:pause:paused', 'task:review:review', 'task:term:terminal', 'until:s3', 'until:s4']);
  for (const c of cards) {
    assert.match(c.todo || '', /기$/, c.key);
    assert.ok(c.todo.length <= 60, c.todo);
    assert.doesNotMatch(`${c.todo} ${c.todoLine || ''}`, /Claude Code|[·—]/, c.key);
  }
  const by = Object.fromEntries(cards.map(c => [c.key, c]));
  assert.equal(by['task:fail:failed'].todo, '「주간 보고 쓰기」 다시 맡기기');
  assert.match(by['task:fail:failed'].todoLine, /^일을 끝내지 못했습니다\./, '제목에서 빠진 까닭은 둘째 줄이 말한다');
  assert.match(by['until:s3'].todoLine, /에 끝납니다\. 그 전에 다시 로그인하면 끊기지 않습니다\.$/);
  assert.match(by['until:s4'].todoLine, /^로그인 기한이 지났습니다\./);
});

test('subscriptions: sign in again, unreadable accounts and a login deadline soon, Gemini included (11-26); other-PC rows never', () => {
  const row = (id, extra) => ({ id, service: 'claude', source: 'auto', label: 'Claude', kind: 'weekly', state: 'ok', email: id + '@example.com', live: { readAt: NOW - 10 * 60e3 }, ...extra });
  const subs = { rows: [
    row('relog', { state: 'needs-login' }),
    row('broken', { service: 'gpt', label: 'GPT', state: 'error' }),
    row('soon', { loginUntil: NOW + 20 * H }),
    row('today', { loginUntil: NOW + 3 * H }),
    row('past', { loginUntil: NOW - H }),
    row('later', { loginUntil: NOW + 10 * D }),
    row('gem', { service: 'gemini', state: 'needs-login' }),
    row('away', { state: 'elsewhere' }),
    { id: 'manual', source: 'manual', label: 'Midjourney', state: 'needs-login' },
  ] };
  const r = solioQueue(solioTodoItems({ subs }, NOW), NOW);
  // 오늘 끝나거나 지난 기한은 ③, 내일 기한은 ④에서 기한이 있는 일이라 앞에 선다. 같은 때에 읽은 두 계정은 열쇠 차례
  assert.deepEqual(keys(r), ['until:past', 'until:today', 'until:soon', 'login:gem', 'login:relog', 'read:broken']);
  assert.deepEqual(r.queue.map(i => [i.tier, i.why]), [[3, '기한이 지났습니다'], [3, '오늘까지입니다'], [4, ''], [4, ''], [4, ''], [4, '']], '지난 기한의 머리 줄이 본문과 어긋나지 않는다(카본 A5)');
  assert.equal(r.queue[0].say, 'Claude past 계정의 로그인 기한이 지났습니다.');
  assert.equal(r.queue[2].say, 'Claude soon 계정의 로그인 기한이 내일 오전 11시에 끝납니다.');
  assert.equal(r.queue[3].say, 'Gemini gem 계정에 다시 로그인해야 합니다.');
  assert.equal(r.queue[5].say, 'Codex broken 계정의 남은 양을 읽지 못했습니다.');
  assert.equal(r.queue[4].say, 'Claude relog 계정에 다시 로그인해야 합니다.');
  assert.deepEqual(r.queue.map(i => i.obj), ['acct:past', 'acct:today', 'acct:soon', 'acct:gem', 'acct:relog', 'acct:broken'], '상태가 바뀌어도 대상은 계정 하나다');
  assert.deepEqual(r.queue[4].acts, [{ id: 'go', label: '계정 관리 열기', kind: 'go', run: { aside: 'manage' } }]);
});

test('subscriptions: login, read and until cards carry svc, the key of that one subscription row, and the ai check row puts the same key on its relogin and error cells (오늘 한 목록 3-3 ①)', async () => {
  const { buildOneclickCockpit, whyLine, whyWord } = await import('../renderer/solio-oneclick-hub.mjs');
  const row = (id, extra) => ({ id, service: 'claude', source: 'auto', label: 'Claude', kind: 'weekly', state: 'ok', email: id + '@example.com', live: { readAt: NOW - 10 * 60e3 }, ...extra });
  const weekly = left => ({ readAt: NOW - 10 * 60e3, weekly: { usedPercent: 100 - left, resetsAt: NOW + D } });
  const subs = { rows: [
    row('c1', { state: 'needs-login' }), row('c2', { state: 'needs-login' }),
    row('g1', { service: 'gpt', label: 'GPT', state: 'error' }),
    // 다른 판보다 오래 묵은 계정은 03 줄이 못 읽음으로 세지만 일감(read:)은 서지 않는다
    row('g2', { service: 'gpt', label: 'GPT', live: { readAt: NOW - 2 * D } }),
    // 같은 서비스에 쓸 수 있는 계정이 있으면 03 줄은 재로그인을 말하지 않는다. 일감은 그대로 선다
    row('m1', { service: 'gemini', state: 'needs-login' }), row('m2', { service: 'gemini', live: weekly(70) }),
    row('u1', { service: 'gemini', loginUntil: NOW + 3 * H, live: weekly(60) }),
  ], check: { at: NOW - 5 * 60e3 } };
  const cards = solioTodoItems({ subs }, NOW);
  assert.deepEqual(cards.map(c => [c.key, c.svc]), [['login:c1', 'c1'], ['login:c2', 'c2'], ['read:g1', 'g1'], ['login:m1', 'm1'], ['until:u1', 'u1']]);
  const q = solioQueue(cards, NOW);
  assert.deepEqual(q.queue.map(c => [c.key, c.svc]).sort(), [['login:c1', 'c1'], ['login:c2', 'c2'], ['login:m1', 'm1'], ['read:g1', 'g1'], ['until:u1', 'u1']], '대기열에 올라도 svc가 남는다');
  const ai = buildOneclickCockpit({ now: NOW, subs }).rows.find(r => r.key === 'ai');
  assert.deepEqual([ai.tone, ai.word, ai.line], ['warn', '재로그인', 'Claude, Codex, Gemini 연결, Claude 다시 로그인 필요, 확인 5분 전']);
  assert.deepEqual(ai.why.filter(w => w.svc !== undefined).map(w => [w.c, w.svc]), [['relogin', 'c1'], ['relogin', 'c2'], ['error', 'g1'], ['error', 'g2']]);
  // 일감의 svc와 점검 줄 칸의 svc가 같아서, 일감이 선 계정의 칸만 정확히 빠진다(solio-today-list.mjs keptWhy와 같은 거름)
  const held = (prefix, svc) => q.queue.some(c => c.key.startsWith(prefix) && c.svc === svc);
  for (const w of ai.why.filter(x => x.c === 'relogin')) assert.ok(held('login:', w.svc), w.svc);
  const kept = ai.why.filter(w => !((w.c === 'relogin' && held('login:', w.svc)) || (w.c === 'error' && held('read:', w.svc))));
  assert.deepEqual(kept.filter(w => w.svc !== undefined).map(w => w.svc), ['g2'], '일감이 없는 계정의 못 읽음만 남는다');
  assert.deepEqual([whyLine('ai', kept), whyWord('ai', kept)], ['Claude, Codex, Gemini 연결, 확인 5분 전', '확인 필요']);
  // 그 계정도 새로 읽히면 남은 경고가 없어 점검 줄을 세우지 않는다
  const fresh = { ...subs, rows: subs.rows.map(r => (r.id === 'g2' ? { ...r, live: weekly(50) } : r)) };
  const ai2 = buildOneclickCockpit({ now: NOW, subs: fresh }).rows.find(r => r.key === 'ai');
  const q2 = solioQueue(solioTodoItems({ subs: fresh }, NOW), NOW);
  const held2 = (prefix, svc) => q2.queue.some(c => c.key.startsWith(prefix) && c.svc === svc);
  assert.equal(whyLine('ai', ai2.why.filter(w => !((w.c === 'relogin' && held2('login:', w.svc)) || (w.c === 'error' && held2('read:', w.svc))))), '');
});

test('backup: setup and attention are one-click items that open their screen; protected and installing are not', () => {
  const base = { ok: true, available: true };
  const setup = { ...base, view: 'no-engine', feed: { state: 'ready' } };
  const items = solioTodoItems({ backup: solioBackupView(setup, NOW), backupRaw: setup }, NOW);
  assert.equal(items.length, 1);
  assert.equal(items[0].key, 'backup:시작 전');
  assert.equal(items[0].say, '이 PC의 업무 파일은 아직 백업하지 않고 있습니다.');
  assert.deepEqual(items[0].acts.map(a => [a.label, a.kind, a.run.backup]), [['보호 시작', 'open', ['backup-start', 'protect']], ['이 PC로 옮겨 오기', 'open', ['backup-start', 'move']]]);
  const paused = { ...base, view: 'status', status: { state: 'paused', writtenAt: new Date(NOW - H).toISOString() } };
  const p = solioTodoItems({ backup: solioBackupView(paused, NOW), backupRaw: paused }, NOW);
  // 「다시 켜기」가 아니라 그 화면을 여는 이름이다. 켜는 것은 그 화면의 「지금 다시 시작」이다(Fable workbackup-solio-one-ui-20261127 F5)
  assert.deepEqual(p.map(i => [i.key, i.acts[0].label, i.since]), [['backup:멈춤', '백업 상태 보기', NOW - H]]);
  const safe = { ...base, view: 'status', status: { state: 'safe', folders: 3 } };
  assert.deepEqual(solioTodoItems({ backup: solioBackupView(safe, NOW), backupRaw: safe }, NOW), []);
  const admin = { ...base, view: 'no-engine', install: { phase: 'admin' } };
  const a = solioTodoItems({ backup: solioBackupView(admin, NOW), backupRaw: admin }, NOW);
  assert.deepEqual(a.map(i => [i.key, i.waiting, i.acts.length]), [['backup:admin', true, 0]], '관리자 확인은 사람이 「예」를 눌러야 이어진다');
  const busy = { ...base, view: 'no-engine', install: { phase: 'download', progress: 40 } };
  const b = solioTodoItems({ backup: solioBackupView(busy, NOW), backupRaw: busy }, NOW);
  assert.deepEqual(b.map(i => [i.key, i.ai]), [['backup:busy', true]]);
  assert.equal(solioTodoAiSay(b), '백업 부품을 깔고 있습니다.');
  assert.equal(solioTodoAiSay([{ src: 'backup', ai: true, install: false }]), '원클릭이 백업하고 있습니다.', '설치가 아닌 백업 중에는 설치라고 하지 않는다');
});

test('backup: the AI line names the job the engine is doing; the paused and off words name the button that is there (Fable workbackup-solio-one-ui-20261127 F4 · F5)', () => {
  const base = { ok: true, available: true, view: 'status' };
  const doing = stage => { const raw = { ...base, status: { state: 'safe', folders: 3, job: { stage, percent: 10 } } }; return solioTodoAiSay(solioTodoItems({ backup: solioBackupView(raw, NOW), backupRaw: raw }, NOW).filter(i => i.ai)); };
  assert.equal(doing('restore'), '원클릭이 파일을 되살리고 있습니다.');
  assert.equal(doing('move'), '원클릭이 옮겨 오고 있습니다.');
  assert.equal(doing('proof'), '원클릭이 되살리기를 확인하고 있습니다.');
  assert.equal(doing('backup'), '원클릭이 백업하고 있습니다.');
  assert.equal(doing('something-new'), '원클릭이 일하고 있습니다.');
  for (const state of ['paused', 'off']) {
    const v = solioBackupView({ ...base, status: { state, writtenAt: new Date(NOW - H).toISOString() } }, NOW);
    assert.equal(v.acts[0].label, '백업 상태 보기', state);
    assert.match(v.then, /「백업 상태 보기」에서 「(지금 다시 시작|자동 백업 켜기)」/, state);
    assert.doesNotMatch(v.then, /「다시 켜기」|「켜기」/, state);
  }
  // 주의 낱말의 이름은 방 안 화면의 길 이름과 같다
  const att = solioBackupView({ ...base, status: { state: 'attention', attention: ['folders', 'signin', 'space'], writtenAt: new Date(NOW - H).toISOString() } }, NOW);
  assert.match(att.say, /확인할 일이 있습니다: 지키는 폴더, Google 계정, 공간\./);
  assert.equal(att.acts[0].label, '지키는 폴더 보기');
});

test('backup: with the room screen open (or left open in another room) the to-do still counts from the board state, not the path', () => {
  const base = { ok: true, available: true, view: 'status' };
  const paused = { ...base, status: { state: 'paused', writtenAt: new Date(NOW - H).toISOString() }, room: { open: true, topic: 'status', host: 'ready', code: null, ui: 'ok', ready: true } };
  const scene = solioBackupView(paused, NOW);
  assert.ok(scene.door, 'the room shows only the path');
  assert.deepEqual(solioTodoItems({ backup: scene, backupRaw: paused }, NOW).map(i => [i.key, i.acts[0].label]), [['backup:멈춤', '백업 상태 보기']]);
  // 여는 중(준비 전)에는 길이 busy여도 백업 중이라고 하지 않는다
  const opening = { ...base, status: { state: 'safe', folders: 3 }, room: { open: true, topic: 'restore', host: 'starting', code: null, ui: 'none', ready: false } };
  assert.equal(solioBackupView(opening, NOW).busy, true);
  const items = solioTodoItems({ backup: solioBackupView(opening, NOW), backupRaw: opening }, NOW);
  assert.deepEqual(items, []);
  assert.equal(solioTodoAiSay(items.filter(i => i.ai)), '');
  // 백업이 정말 도는 중이면 방 안 화면을 열어 두어도 AI 줄 하나다
  const running = { ...opening, status: { state: 'safe', folders: 3, job: { stage: 'backup', percent: 30 } } };
  assert.deepEqual(solioTodoItems({ backup: solioBackupView(running, NOW), backupRaw: running }, NOW).map(i => [i.key, i.install]), [['backup:busy', false]]);
});

test('no separate backup update card (2026-12-07 통합 업데이트): a new or failed backup version stays out of 오늘 할 일; only the AI line while it installs', () => {
  const base = { ok: true, available: true, view: 'status', status: { state: 'safe', folders: 3, writer: true }, engine: { installed: true, version: '0.8.0', host: true } };
  const card = raw => solioTodoItems({ backup: solioBackupView(raw, NOW), backupRaw: raw }, NOW);
  assert.deepEqual(card({ ...base, update: { available: '0.8.1', current: '0.8.0', phase: 'idle', code: null } }), [], 'no 백업 부품 새 판 card');
  for (const code of ['RUN_ACTIVE', 'UPDATE_START', 'UPDATE_FAILED']) assert.deepEqual(card({ ...base, update: { available: '0.8.1', phase: 'error', code } }), [], code);
  assert.ok(!card({ ...base, update: { available: '0.8.1', current: '0.8.0', phase: 'idle' } }).some(i => i.key === BACKUP_UPDATE_KEY));
  assert.deepEqual(card({ ...base, update: { available: '0.8.1', phase: 'installing' } }).map(i => [i.key, i.ai, i.install]), [['backup:busy', true, true]], 'while it goes up there is only the AI line');
  assert.deepEqual(card({ ...base, update: { available: null, phase: 'idle' } }), []);
  // 엔진이 업데이트만 짚었으면(attention: update · 알 수 없는 미래 낱말 포함) 「확인 필요」 카드도 세우지 않는다. 다른 알려진 낱말이 함께면 그대로 선다(v4 A5)
  const onlyUpdate = { ...base, status: { ...base.status, attention: ['update'] }, update: { available: '0.8.1', current: '0.8.0', phase: 'idle' } };
  assert.deepEqual(card(onlyUpdate), []);
  assert.deepEqual(card({ ...base, status: { ...base.status, attention: ['update', 'future-unknown-topic'] } }), [], 'unknown topic filtered consistently with knownTopics');
  assert.deepEqual(card({ ...base, status: { ...base.status, attention: ['update', 'space'] } }).map(i => i.key), ['backup:확인 필요']);
  // v3 A2: attention=['update'] + proofFailed keeps proofFailed text and backup-open primary button in both safe and attention states
  for (const state of ['safe', 'attention']) {
    const raw = { ...base, status: { ...base.status, state, attention: ['update'], proof: { result: 'failed' } } };
    const scene = solioBackupView(raw, NOW);
    assert.deepEqual([scene.acts[0].label, scene.acts[0].act, scene.acts[0].arg], ['백업 상태 보기', 'backup-open', 'status'], state);
    assert.match(scene.then, /되살리기 증명 결과/, state);
    const items = card(raw);
    assert.equal(items.length, 1, state);
    assert.deepEqual([items[0].key, items[0].acts[0].label, items[0].acts[0].id], ['backup:확인 필요', '백업 상태 보기', 'backup-open:status'], state);
  }
});

