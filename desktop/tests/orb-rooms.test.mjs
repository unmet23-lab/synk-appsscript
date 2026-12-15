// 솔리오 안쪽 방(2단계 둘째 조각)의 상태와 동작 시험. 설계: docs/디자인/플랫폼_클라이언트_검정구_20261116/2단계_둘째조각_구현설계.md 4절 · 8절 · 12.1절.
// 가짜 구독 다리로 부른 것을 적고, 두 번 누르기의 막이(0.6초 · 10초), 묶음과 초점 요청, 저장, 로그인 단계, 계정이 바뀐 뒤 늦은 답 버리기를 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrbRooms, ROOM_TIMING, ASIDE_ROOMS, ROOM_BUSY_SAY, CREDIT_READING_SAY, CREDIT_LOGIN_FIRST_SAY, UNIFIED_BK_TIMEOUT_MS, UNIFIED_BK_READ_TIMEOUT_MS, UNIFIED_SAY } from '../renderer/orb-rooms.mjs';
import { CODE_SAY } from '../renderer/solio-rooms.mjs';
import { tokenDay } from '../renderer/subscriptions-tokens.mjs';

const NOW = new Date(2026, 10, 18, 10, 0).getTime(), D = 864e5;
const weekly = (id, service, extra = {}) => ({ id, service, source: 'auto', label: service, kind: 'weekly', state: 'ok', plan: 'pro', email: id + '@example.com', folder: true, live: { readAt: NOW - 60e3, weekly: { usedPercent: 20, resetsAt: NOW + D } }, ...extra });
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness({ rows = [weekly('c', 'claude', { price: 290000, billDay: 9 }), weekly('t', 'typecast', { kind: 'credit', keyHint: 'a41c', email: null })], answers = {}, open = true } = {}) {
  let clock = NOW, snap = { ok: true, seq: 1, rows, check: { at: NOW - 60e3 }, tools: { claude: { installed: true } }, login: null, usage: { accounts: {} }, settings: {} };
  const calls = [], timers = [], pending = new Map();
  let timerId = 0;
  const answer = (name, fallback) => (...args) => { calls.push([name, ...args]); const a = answers[name]; return typeof a === 'function' ? a(...args) : a ?? fallback(...args); };
  const next = mutate => { snap = { ...snap, seq: snap.seq + 1 }; mutate?.(snap); return snap; };
  const subs = {
    save: answer('save', patch => next(s => { if (patch.remove) s.rows = s.rows.filter(r => r.id !== patch.remove); if (patch.row) s.rows = s.rows.map(r => (r.id === patch.row.id ? { ...r, ...patch.row } : r)); if (patch.add) s.rows = [...s.rows, { id: 'm1', source: 'manual', ...patch.add }]; })),
    check: answer('check', () => next()),
    snapshot: answer('snapshot', () => next()),
    login: answer('login', () => ({ ok: true, id: 'l1' })),
    cancel: answer('cancel', () => ({ ok: true })),
    useExisting: answer('useExisting', () => ({ ok: true, snapshot: next() })),
    install: answer('install', () => ({ ok: true })),
    help: answer('help', () => ({ ok: true })),
    connectKey: answer('connectKey', () => ({ ok: true, snapshot: next() })),
    submitCode: answer('submitCode', () => ({ ok: true })),
    openLoginUrl: answer('openLoginUrl', () => ({ ok: true })),
  };
  let changes = 0, accepted = 0, rereads = 0;
  const copied = [];
  const rooms = createOrbRooms({
    subs,
    now: () => clock,
    // 타이머는 콜백을 맡아 두고, 시계를 넘기면(advance) 닿은 것을 돌린다. 지우면 돌지 않는다(화면 검수 E1)
    setTimer: (fn, ms) => { timers.push(ms); const id = ++timerId; pending.set(id, { fn, at: clock + ms }); return id; },
    clearTimer: id => { pending.delete(id); },
    snapshot: () => snap,
    accept: value => { accepted++; snap = value; rooms.observe(value); },
    reread: () => { rereads++; },
    copyText: text => { copied.push(text); return Promise.resolve(true); },
    changed: () => { changes++; },
  });
  rooms.observe(snap);
  const room = () => rooms.scene({ aside: 'manage' }).manage;
  const line = key => room().rows.find(r => r.key === key);
  const live = key => line(key).more.at(-1)[1];
  const press = (key, act, arg = '', fields = {}) => rooms.handle({ room: 'manage', key, act, arg, fields });
  // 컨트롤러처럼 방을 연 채로 시험한다(로그인 끝 알림은 계정 관리 방이 열려 있을 때만 쓴다, 검수 B)
  if (open) rooms.open('manage');
  const advance = ms => {
    clock += ms;
    for (const [id, t] of [...pending].sort((a, b) => a[1].at - b[1].at)) if (t.at <= clock && pending.has(id)) { pending.delete(id); t.fn(); }
  };
  return { rooms, calls, timers, copied, room, line, live, press, advance, setSnap: fn => { snap = fn(snap); }, get snap() { return snap; }, get pending() { return pending.size; }, get changes() { return changes; }, get accepted() { return accepted; }, get rereads() { return rereads; } };
}
const removeLabel = (h, key) => h.line(key).more.filter(x => x[0] === 'acts').flatMap(x => x[1]).find(a => a[1] === 'remove');

test('official credit buttons send the account printed on the button and keep a failed read separate from a manual confirmation', async () => {
  const row=weekly('studio','gemini'), h=harness({rows:[row],answers:{save:{ok:false,code:'CREDIT_WRONG_ACCOUNT'}}});
  const key='a:'+row.id, arg=JSON.stringify([row.email,row.plan]);
  const actions=h.line(key).more.filter(part=>part[0]==='acts').flatMap(part=>part[1]);
  // 「이번 달 Flow 사용량 읽기」는 고칠 때까지 세우지 않는다(GPT solio-subs-agy-be-20261126 A5). 혜택 연결 확인만 있다
  assert.equal(actions.find(button=>button[1]==='read-credit-flow'),undefined);
  const read=actions.find(button=>button[1]==='read-credit-api');
  assert.equal(read[2],arg);
  await h.press(key,read[1],read[2]);
  assert.deepEqual(h.calls.filter(c=>c[0]==='save'),[['save',{creditRead:{kind:'api',id:row.id,email:row.email,plan:row.plan}}]]);
  assert.match(h.live(key),/계정|이메일/);
  await h.press(key,'save-flow-usage',arg,{flowFrom:'2026-11-01',flowTo:'2026-11-18',flowUsed:'0'});
  assert.deepEqual(h.calls.filter(c=>c[0]==='save').at(-1),['save',{creditCheck:{kind:'flow',id:row.id,email:row.email,plan:row.plan,from:'2026-11-01',to:'2026-11-18',used:0}}]);
});

test('the rooms opened from the fan are listed, and the guard values are the reviewed ones (설계 검토 D1)', () => {
  assert.deepEqual(ASIDE_ROOMS, ['manage', 'account', 'settings', 'pc']);
  // updateSettle: 업데이트 확인이 「확인 중」으로 먼저 답한 뒤 끝을 기다리는 한도. 한 번에 점검의 04 단계 끝 시간(10초)보다 짧다(GPT 검수 GA2)
  assert.deepEqual(ROOM_TIMING, { armGuard: 600, armExpire: 10000, account: 15000, tokLive: 60000, tokPaint: 1000, updateSettle: 8000 });
});

test('「지우기」 asks first; a second press within 0.6 s is ignored, after that it removes', async () => {
  const h = harness();
  await h.press('a:c', 'remove');
  assert.deepEqual(removeLabel(h, 'a:c').slice(0, 1), ['한 번 더 누르면 지웁니다']);
  assert.match(h.live('a:c'), /되돌릴 수 없습니다/);
  assert.ok(h.timers.includes(ROOM_TIMING.armExpire), 'a timer takes the question back');
  h.advance(300);
  await h.press('a:c', 'remove');
  assert.ok(!h.calls.some(c => c[0] === 'save'), 'a double click does not remove');
  assert.equal(removeLabel(h, 'a:c')[0], '한 번 더 누르면 지웁니다', 'and the question stays');
  h.advance(400);
  await h.press('a:c', 'remove');
  assert.deepEqual(h.calls.find(c => c[0] === 'save')[1], { remove: 'c' });
  assert.equal(h.line('a:c'), undefined);
  assert.equal(h.room().foot, 'Claude c 계정 줄을 지웠습니다.');
  assert.equal(h.room().focus.say, true, 'focus goes to the first sentence, which now counts one fewer');
});

test('the question goes after 10 s, when the hand or focus leaves, on another button, and on close', async () => {
  const h = harness();
  await h.press('a:c', 'remove');
  h.advance(ROOM_TIMING.armExpire);
  assert.equal(removeLabel(h, 'a:c')[0], '지우기', 'ten seconds later the question is gone');
  await h.press('a:c', 'remove');
  h.advance(ROOM_TIMING.armExpire);
  await h.press('a:c', 'remove');
  assert.ok(!h.calls.some(c => c[0] === 'save'), 'a press after the question expired only asks again');
  await h.press('a:c', 'disarm');
  assert.equal(removeLabel(h, 'a:c')[0], '지우기');
  await h.press('a:c', 'remove');
  await h.press('a:c', 'grp', 'cost');
  assert.equal(removeLabel(h, 'a:c')[0], '지우기', 'another button takes the question back');
  await h.press('a:c', 'remove');
  h.rooms.close();
  assert.equal(removeLabel(h, 'a:c')[0], '지우기');
});

test('the question’s timer itself takes it back after 10 s and asks for a redraw; every other way out cancels that timer (화면 검수 E1)', async () => {
  const h = harness();
  await h.press('a:c', 'remove');
  assert.equal(h.pending, 1);
  const before = h.changes;
  h.advance(ROOM_TIMING.armExpire);
  assert.equal(h.pending, 0, 'the timer ran');
  assert.equal(h.changes, before + 1, 'and asked for a redraw while nothing else happened');
  assert.equal(removeLabel(h, 'a:c')[0], '지우기');
  const ways = { disarm: () => h.press('a:c', 'disarm'), 'another button': () => h.press('a:c', 'grp', 'cost'), close: () => h.rooms.close(), reset: () => h.rooms.reset() };
  for (const [name, leave] of Object.entries(ways)) {
    h.rooms.open('manage');
    await h.press('a:c', 'remove');
    assert.equal(h.pending, 1, name + ': asked');
    await leave();
    assert.equal(h.pending, 0, name + ': the earlier timer is cancelled');
  }
});

test('the question survives a fresh scene, because it lives in the room state and not in the view', async () => {
  const h = harness();
  await h.press('a:c', 'remove');
  h.setSnap(s => ({ ...s, seq: s.seq + 1, rows: s.rows.map(r => ({ ...r, live: { ...r.live, weekly: { ...r.live.weekly, usedPercent: 40 } } })) }));
  h.advance(1000);
  assert.equal(removeLabel(h, 'a:c')[0], '한 번 더 누르면 지웁니다');
  assert.match(h.line('a:c').mid, /한도 60% 남음/, 'the scene itself was new');
});

test('a group opens and closes from its button; saving closes it, notes 「저장했습니다.」 and asks for focus on that button', async () => {
  const h = harness();
  await h.press('a:c', 'grp', 'cost');
  assert.equal(h.line('a:c').more.find(x => x[0] === 'grp' && x[1] === 'cost')[3], false);
  assert.deepEqual([h.room().focus.key, h.room().focus.grp], ['a:c', 'cost'], 'opening asks to focus the first field');
  await h.press('a:c', 'save-cost', '', { price: '300,000', currency: 'KRW', billDay: '40', cycle: '' });
  assert.equal(h.live('a:c'), '결제일은 1부터 31 사이로 넣어 주세요.');
  assert.ok(!h.calls.some(c => c[0] === 'save'));
  await h.press('a:c', 'save-cost', '', { price: '300,000', currency: 'KRW', billDay: '7', cycle: '', note: '' });
  assert.deepEqual(h.calls.find(c => c[0] === 'save')[1], { row: { id: 'c', price: 300000, currency: 'KRW', billDay: 7, note: '', cycle: null } });
  assert.equal(h.live('a:c'), '저장했습니다.');
  assert.equal(h.line('a:c').more.find(x => x[0] === 'grp' && x[1] === 'cost')[3], true);
  assert.deepEqual([h.room().focus.act, h.room().focus.arg], ['grp', 'cost']);
  assert.equal(h.line('a:c').val, '월 300,000원');
});

test('saving API and Flow credits leaves the billing day alone and only says 「저장했습니다.」 (12-03)', async () => {
  // 결제일이 빈 월 결제 계정이어도 만료 날짜 · 다시 차는 날짜를 결제일로 옮기지 않는다(실측으로 2~9일씩 어긋났다)
  const h = harness({ rows: [weekly('c', 'claude', { plan: 'max20x', price: 290000 }), weekly('g', 'gemini', { plan: 'ultra_20x' })] });
  await h.press('a:c', 'save-api', '', { apiCredit: '50', apiDate: '2026-11-23' });
  assert.deepEqual(h.calls.filter(c => c[0] === 'save').at(-1)[1], { row: { id: 'c', apiCredit: 50, apiCreditUntil: new Date(2026, 10, 23).getTime() } });
  assert.equal(h.live('a:c'), '저장했습니다.');
  assert.equal(h.snap.rows.find(r => r.id === 'c').billDay, undefined);
  assert.equal(h.line('a:c').when, '결제일 없음');
  await h.press('a:g', 'save-flow', '', { flowCredit: '1200', flowDate: '2026-11-21', flowTime: '' });
  assert.deepEqual(h.calls.filter(c => c[0] === 'save').at(-1)[1], { row: { id: 'g', flowCredit: 1200, flowCreditUntil: new Date(2026, 10, 21, 23, 59).getTime() } });
  assert.equal(h.live('a:g'), '저장했습니다.');
  assert.equal(h.snap.rows.find(r => r.id === 'g').billDay, undefined);
  for (const call of h.calls.filter(c => c[0] === 'save')) assert.equal('billDay' in call[1].row, false);
});

test('a refused save keeps the group open and says the reason in words', async () => {
  const h = harness({ answers: { save: () => ({ ok: false, code: 'BOARD_BUSY' }) } });
  await h.press('a:c', 'grp', 'cost');
  await h.press('a:c', 'save-cost', '', { price: '1' });
  assert.equal(h.live('a:c'), '다른 프로그램이 구독 관리 파일을 잠깐 쓰고 있습니다. 잠시 뒤 다시 해 주세요.');
  assert.equal(h.line('a:c').more.find(x => x[0] === 'grp' && x[1] === 'cost')[3], false);
});

test('one thing at a time: a second action while one is out is not sent', async () => {
  let release;
  const h = harness({ answers: { check: () => new Promise(resolve => { release = resolve; }) } });
  h.setSnap(s => ({ ...s, rows: s.rows.map(r => (r.id === 'c' ? { ...r, state: 'error' } : r)) }));
  const first = h.press('a:c', 'reread-one');
  assert.match(h.line('a:c').more.filter(x => x[0] === 'acts').flatMap(x => x[1]).find(a => a[1] === 'reread-one')[3], /off/);
  await h.press('a:c', 'reread-one');
  assert.equal(h.calls.filter(c => c[0] === 'check').length, 1);
  release({ ...h.snap, seq: 9 });
  await first;
  assert.equal(h.accepted, 1);
});

test('「1장 썼습니다」 saves one fewer pass, then reads that account alone again', async () => {
  const h = harness({ rows: [weekly('c', 'claude', { passCount: 2, passUntil: NOW + 3 * D })] });
  await h.press('a:c', 'pass-used');
  assert.deepEqual(h.calls.map(c => [c[0], c[1]]), [['save', { row: { id: 'c', passCount: 1 } }], ['check', ['c']]]);
  assert.equal(h.live('a:c'), '초기화권을 1장 줄였습니다. 1장 남았습니다.');
});

test('adding Claude: the e-mail is checked, the login starts, and a finished login folds the add line', async () => {
  const h = harness();
  await h.press('add', 'add-pick', 'claude');
  await h.press('add', 'login', 'claude', { email: 'qa@' });
  assert.equal(h.live('add'), '이메일 형식을 확인해 주세요.');
  await h.press('add', 'login', 'claude', { email: 'qa@example.com' });
  assert.deepEqual(h.calls.at(-1), ['login', 'claude', { email: 'qa@example.com' }], '「계정 더하기」 names no row to replace');
  h.rooms.observe({ ...h.snap, login: { id: 'l1', service: 'claude', stage: 'browser', needsCode: true, url: 'https://example.com/a' } });
  h.setSnap(s => ({ ...s, login: { id: 'l1', service: 'claude', stage: 'browser', needsCode: true, url: 'https://example.com/a' } }));
  await h.press('add', 'code', '', { code: 'short' });
  assert.equal(h.live('add'), '코드를 끝까지 붙여 넣어 주세요.');
  await h.press('add', 'code', '', { code: 'QACODE1234' });
  assert.deepEqual(h.calls.at(-1), ['submitCode', 'l1', 'QACODE1234']);
  await h.press('add', 'console-login', 'claude');
  assert.deepEqual(h.calls.at(-1), ['login', 'claude', { email: 'qa@example.com', console: true }], 'the black window keeps the e-mail and names no row to replace');
  await h.press('add', 'copy-url');
  assert.deepEqual(h.copied, ['https://example.com/a']);
  h.setSnap(s => ({ ...s, login: { id: 'l1', service: 'claude', stage: 'done' } }));
  h.rooms.observe(h.snap);
  assert.equal(h.room().closing.key, 'add');
  assert.equal(h.room().foot, 'Claude 새 계정 줄을 더했습니다. 요금과 결제일은 그 줄을 열어 고칩니다.');
  assert.equal(h.line('add').more[0][3], '', 'the add line is back to choosing');
});

test('a cancelled login says so in the line that started it; a login that ended before the room was seen says nothing', async () => {
  const h = harness();
  h.rooms.reset();
  h.rooms.open('manage');
  h.rooms.observe({ ...h.snap, login: { id: 'old', service: 'gpt', stage: 'done' } });
  assert.equal(h.room().foot, '로그인 정보와 사용량은 이 PC 밖으로 나가지 않습니다.');
  h.rooms.observe({ ...h.snap, login: { id: 'l2', service: 'gpt', stage: 'browser' } });
  h.rooms.observe({ ...h.snap, login: { id: 'l2', service: 'gpt', stage: 'cancelled' } });
  assert.equal(h.live('add'), '로그인을 취소했습니다.');
  // 계정 줄의 「다시 로그인」에서 시작한 로그인이 취소되면 그 계정 줄에 쓴다. 「계정 더하기」에는 쓰지 않는다(화면 검수 E5)
  const r = harness();
  await r.press('a:c', 'relogin');
  r.setSnap(s => ({ ...s, login: { id: 'l3', service: 'claude', stage: 'browser' } }));
  r.rooms.observe(r.snap);
  r.setSnap(s => ({ ...s, login: { ...s.login, stage: 'cancelled' } }));
  r.rooms.observe(r.snap);
  assert.deepEqual([r.live('a:c'), r.live('add')], ['로그인을 취소했습니다.', '']);
});

test('「다시 로그인」 runs the login inside that account line with its own e-mail; Typecast asks for a new key there', async () => {
  const h = harness();
  await h.press('a:c', 'relogin');
  assert.deepEqual(h.calls.at(-1), ['login', 'claude', { email: 'c@example.com', replace: 'c' }]);
  h.setSnap(s => ({ ...s, login: { id: 'l1', service: 'claude', stage: 'browser', url: 'https://example.com/a' } }));
  h.rooms.observe(h.snap);
  assert.ok(h.line('a:c').more.some(x => x[0] === 'row' && x[1] === '로그인' && /브라우저에서 로그인을 마쳐 주세요/.test(x[2])));
  h.setSnap(s => ({ ...s, login: { ...s.login, stage: 'done' } }));
  h.rooms.observe(h.snap);
  assert.equal(h.live('a:c'), '다시 연결했습니다. 바로 한 번 읽습니다.');
  await h.press('a:t', 'relogin');
  assert.equal(h.calls.filter(c => c[0] === 'login').length, 1, 'Typecast does not start a login');
  assert.deepEqual([h.room().focus.key, h.room().focus.field], ['a:t', 'key']);
  await h.press('a:t', 'key', 'typecast', { key: 'tc-key' });
  assert.deepEqual(h.calls.at(-1), ['connectKey', 'typecast', 'tc-key', { replace: 't' }]);
});

test('the black window asked from an account line keeps that line and its e-mail, even after the room was closed', async () => {
  const h = harness({ rows: [weekly('c', 'claude'), weekly('d', 'claude')] });
  await h.press('a:c', 'relogin');
  h.setSnap(s => ({ ...s, login: { id: 'l1', service: 'claude', stage: 'browser', needsCode: true, url: 'https://example.com/a' } }));
  h.rooms.observe(h.snap);
  h.rooms.close();
  h.rooms.open('manage');
  await h.press('a:c', 'console-login', 'claude');
  assert.deepEqual(h.calls.at(-1), ['login', 'claude', { email: 'c@example.com', replace: 'c', console: true }]);
  h.setSnap(s => ({ ...s, login: { id: 'l2', service: 'claude', stage: 'console', needsCode: false, url: null, console: true } }));
  h.rooms.observe(h.snap);
  const black = key => h.line(key).more.some(x => x[0] === 'row' && /검은 창이 열렸습니다/.test(x[2]));
  assert.deepEqual([black('a:c'), black('a:d'), black('add')], [true, false, false]);
  assert.equal(h.live('a:c'), '', 'nothing says the login was cancelled');
  h.setSnap(s => ({ ...s, login: { ...s.login, stage: 'done' } }));
  h.rooms.observe(h.snap);
  assert.equal(h.live('a:c'), '다시 연결했습니다. 바로 한 번 읽습니다.');
});

test('the line’s own e-mail and mark are used even when another e-mail was typed last', async () => {
  const h = harness();
  await h.press('add', 'add-pick', 'claude');
  await h.press('add', 'login', 'claude', { email: 'other@example.com' });
  await h.press('a:c', 'console-login', 'claude');
  assert.deepEqual(h.calls.at(-1), ['login', 'claude', { email: 'c@example.com', replace: 'c', console: true }]);
  h.setSnap(s => ({ ...s, login: { id: 'l2', service: 'claude', stage: 'console', console: true } }));
  h.rooms.observe(h.snap);
  assert.ok(h.line('a:c').more.some(x => x[0] === 'row' && /검은 창이 열렸습니다/.test(x[2])), 'the line is marked again');
});

test('install, recheck, copy and help', async () => {
  const h = harness({ answers: { help: () => ({ ok: false, code: 'OPEN_FAILED' }) } });
  await h.press('add', 'add-pick', 'gpt');
  await h.press('add', 'install', 'gpt');
  assert.equal(h.live('add'), 'Codex 설치 창을 열었습니다. 끝날 때까지 창을 닫지 말고 기다린 뒤 「다시 확인」을 눌러 주세요.');
  assert.ok(h.line('add').more.some(x => x[0] === 'acts' && x[1].some(a => a[1] === 'recheck-tools')));
  await h.press('add', 'recheck-tools', 'gpt');
  assert.deepEqual(h.calls.at(-1), ['snapshot', { refreshTools: true }]);
  assert.equal(h.live('add'), '아직 설치를 찾지 못했습니다. 설치가 끝난 뒤 다시 확인해 주세요.');
  await h.press('add', 'tool-copy', 'gpt');
  assert.match(h.copied.at(-1), /chatgpt\.com\/codex\/install\.ps1/);
  assert.equal(h.live('add'), '명령을 복사했습니다. PowerShell에 붙여 넣어 주세요.');
  await h.press('add', 'help', 'claude-plans');
  assert.equal(h.live('add'), '브라우저를 열지 못했습니다. 잠시 뒤 다시 해 주세요.');
});

test('another subscription is added with the picked kind, or the kind its name suggests', async () => {
  const h = harness();
  await h.press('add', 'add-pick', 'other');
  await h.press('add', 'manual-add', '', { label: '' });
  assert.equal(h.live('add'), '서비스 이름을 넣어 주세요.');
  await h.press('add', 'manual-add', '', { label: 'Suno', price: '10', currency: 'USD', billDay: '3' });
  assert.equal(h.calls.at(-1)[1].add.kind, 'credit');
  assert.equal(h.room().foot, 'Suno를 넣었습니다. 요금과 결제일은 그 줄을 열어 고칩니다.');
  await h.press('add', 'add-pick', 'other');
  await h.press('add', 'kind-pick', 'weekly');
  await h.press('add', 'manual-add', '', { label: 'Suno', resetDay: '1', resetTime: '09:00' });
  assert.deepEqual([h.calls.at(-1)[1].add.kind, h.calls.at(-1)[1].add.resetDay], ['weekly', 1]);
});

test('the cost line saves the dollar rate and the tip reaction, and 「모두 다시 읽기」 asks the controller to read', async () => {
  const h = harness();
  await h.rooms.handle({ room: 'solio', key: 'cost', act: 'rate-save', fields: { usdKrw: '0' } });
  assert.equal(h.rooms.costRow().more.at(-1)[1], '1달러가 몇 원인지 숫자로 넣어 주세요.');
  await h.rooms.handle({ room: 'solio', key: 'cost', act: 'rate-save', fields: { usdKrw: '1,450' } });
  assert.deepEqual(h.calls.at(-1), ['save', { settings: { usdKrw: 1450 } }]);
  await h.rooms.handle({ room: 'solio', key: 'cost', act: 'tip', arg: 'annual:claude|stop' });
  assert.deepEqual(h.calls.at(-1), ['save', { tip: { key: 'annual:claude', action: 'stop' } }]);
  await h.press('', 'reread-all');
  assert.equal(h.rereads, 1);
});

test('opening the room asks to open the account to fix, a subscription’s first account, or 「계정 더하기」', () => {
  const h = harness({ rows: [weekly('a', 'claude'), weekly('b', 'gpt')] });
  h.rooms.open('manage', { svc: 'gpt' });
  assert.equal(h.room().opening.key, 'a:b');
  h.rooms.open('manage');
  assert.equal(h.room().opening, null);
  const empty = harness({ rows: [] });
  empty.rooms.open('manage');
  assert.equal(empty.room().opening.key, 'add');
  assert.equal(h.rooms.scene({ aside: null }), null);
  // 읽지 못한 계정이 있으면 그 줄을 먼저 연다. 다른 구독 줄에서 열어도 그렇다(화면 검수 E6)
  const fix = harness({ rows: [weekly('a', 'claude'), weekly('b', 'gpt', { state: 'error' })] });
  fix.rooms.open('manage');
  assert.equal(fix.room().opening.key, 'a:b', 'the account to fix opens first');
  fix.rooms.open('manage', { svc: 'claude' });
  assert.equal(fix.room().opening.key, 'a:b', 'even from another subscription’s line');
});

test('after the account changes (reset), a late answer is dropped', async () => {
  let release;
  const h = harness({ answers: { save: () => new Promise(resolve => { release = resolve; }) } });
  await h.press('a:c', 'grp', 'cost');
  const pending = h.press('a:c', 'save-cost', '', { price: '1' });
  h.rooms.reset();
  release({ ok: true, rows: [] });
  await pending;
  await tick();
  assert.equal(h.accepted, 0);
  assert.equal(h.line('a:c').more.find(x => x[0] === 'grp' && x[1] === 'cost')[3], true, 'the reset also closed the group');
});

/* ── 둘째 묶음: 모델별 토큰 줄(설계 3.4, 설계 검토 D8)과 내 계정 방(설계 5.4, 8.3) ── */
function tokHarness({ state = { ok: true, enabled: false, epoch: 1, seq: 1 }, answers = {} } = {}) {
  let clock = NOW, tok = state, listen = null, unsubs = 0;
  const calls = [], ticks = [], cleared = [];
  const answer = (name, fallback) => (...args) => { calls.push([name, ...args]); const a = answers[name]; return Promise.resolve(typeof a === 'function' ? a(...args) : a ?? fallback(...args)); };
  const bump = patch => (tok = { ...tok, seq: tok.seq + 1, ...patch });
  const subs = {
    tokens: answer('tokens', () => tok),
    tokensScan: answer('tokensScan', options => (options?.force ? bump({ scanning: true }) : tok)),
    tokensEnable: answer('tokensEnable', on => bump(on ? { enabled: true, scanning: true, scannedAt: null } : { enabled: false, scanning: false })),
    tokensLive: answer('tokensLive', on => bump({ live: on })),
    onTokens: fn => { listen = fn; return () => { unsubs++; listen = null; }; },
  };
  let changes = 0;
  // 1분 틱은 콜백을 맡아 두고 beat()로 한 번 돌린다. 지운 틱은 돌지 않는다(화면 검수 E2)
  const beating = new Map();
  const rooms = createOrbRooms({ subs, now: () => clock, setTimer: () => 0, clearTimer: () => {}, setTick: (fn, ms) => { ticks.push(ms); beating.set(ticks.length, fn); return ticks.length; }, clearTick: id => { cleared.push(id); beating.delete(id); }, changed: () => { changes++; } });
  const press = (act, arg = '') => rooms.handle({ room: 'solio', key: 'tok', act, arg });
  const row = () => rooms.tokRow();
  const acts = () => row().more.filter(x => x[0] === 'acts').flatMap(x => x[1]);
  return { rooms, calls, ticks, cleared, press, row, acts, names: () => calls.map(c => c[0]), push: v => listen?.(v), beat: () => { for (const fn of [...beating.values()]) fn(); }, advance: ms => { clock += ms; }, get unsubs() { return unsubs; }, get changes() { return changes; }, get state() { return tok; } };
}
const settle = async (n = 6) => { for (let i = 0; i < n; i++) await tick(); };

test('tokens are read once after entering, notifications are taken in order, and a reset stops listening', async () => {
  const h = tokHarness();
  assert.equal(h.row(), null, 'no line before anything is read');
  h.rooms.tokStart(); h.rooms.tokStart();
  h.rooms.tokLoad(); h.rooms.tokLoad();
  await settle();
  assert.deepEqual(h.names(), ['tokens'], 'read once');
  assert.equal(h.row().mid, '꺼져 있습니다');
  h.push({ ok: true, enabled: true, epoch: 1, seq: 9, scannedAt: NOW - 60e3, cells: [] });
  assert.equal(h.row().mid, '지난 7일 동안 센 응답이 없습니다');
  h.push({ ok: true, enabled: false, epoch: 1, seq: 3 });
  assert.equal(h.row().mid, '지난 7일 동안 센 응답이 없습니다', 'an older state does not cover a newer one');
  h.rooms.reset();
  assert.equal(h.unsubs, 1);
  assert.equal(h.row(), null);
  h.rooms.tokLoad();
  await settle();
  assert.equal(h.names().filter(n => n === 'tokens').length, 2, 'the next account reads again');
});

test('a refused first read is not counted, so the next chance reads again', async () => {
  let refuse = true;
  const h = tokHarness({ answers: { tokens: () => (refuse ? { ok: false, code: 'SIGN_IN_REQUIRED' } : { ok: true, enabled: false, epoch: 1, seq: 1 }) } });
  h.rooms.tokLoad(); await settle();
  assert.equal(h.row(), null);
  refuse = false;
  h.rooms.tokLoad(); await settle();
  assert.equal(h.row().mid, '꺼져 있습니다');
});

// 11-20부터 구독 방 맨 위 「지금 출력」이 늘 보이므로 줄이 열렸는지와 상관없이 방이 보이는 동안 부탁한다(솔리오 구독 비서 설계 3.3)
test('live counting is asked while the room is seen, renewed each minute, and dropped when the room goes; the last ten minutes start over each time (솔리오 구독 비서 3.3 · D8)', async () => {
  const h = tokHarness({ state: { ok: true, enabled: true, epoch: 1, seq: 1, scannedAt: NOW - 60e3, cells: [] } });
  h.rooms.tokLoad(); await settle();
  // 「지금 출력」이 보이지 않으면(구독이 없거나 자료를 읽기 전) 토큰 줄이 닫힌 동안 부탁하지 않는다(화면 검수 A10)
  h.rooms.syncLive(true, false);
  assert.ok(!h.names().includes('tokensLive'), 'nothing shows the count, nothing is asked');
  h.rooms.syncLive(true, true);
  await settle();
  assert.deepEqual(h.calls.filter(c => c[0] !== 'tokens').map(c => [c[0], c[1]]), [['tokensScan', { force: false }], ['tokensLive', true]], 'a room showing 「지금 출력」 asks at once, the token line closed or not');
  assert.deepEqual(h.ticks, [ROOM_TIMING.tokLive]);
  assert.equal(h.rooms.tokLive().state, 'on');
  h.rooms.syncLive(true, true);
  assert.equal(h.names().filter(n => n === 'tokensLive').length, 1, 'the same state asks nothing more');
  // 1분 틱을 실제로 돌리면 오래된 셈을 다시 세 달라고 하고 실시간 부탁을 잇는다(화면 검수 E2)
  let n0 = h.calls.length;
  h.beat(); await settle();
  assert.deepEqual(h.calls.slice(n0).map(c => [c[0], c[1]]), [['tokensScan', { force: false }], ['tokensLive', true]], 'each minute renews the live request');
  h.rooms.syncLive(false);
  await settle();
  assert.deepEqual(h.calls.at(-1).slice(0, 2), ['tokensLive', false]);
  assert.deepEqual(h.cleared, [1]);
  n0 = h.calls.length;
  h.beat(); await settle();
  assert.equal(h.calls.length, n0, 'a cleared tick does not run');
  const off = tokHarness();
  off.rooms.tokLoad(); await settle();
  off.rooms.syncLive(true, true);
  assert.ok(!off.names().includes('tokensLive'), 'a switched-off count asks nothing');
  assert.equal(off.rooms.tokLive()?.state, 'off');
  // 맨 위 「켜기」의 결과 글은 접힌 토큰 줄만이 아니라 지금 출력 줄에도 나온다(Fable 최종 F6)
  await off.press('tok-on');
  assert.match(off.rooms.tokLive().small, /켰습니다/);
});

test('switching tokens on says it may take minutes; the range and 「모두 보기」 stay in memory', async () => {
  const h = tokHarness();
  h.rooms.tokStart(); h.rooms.tokLoad(); await settle();
  await h.press('tok-on');
  assert.deepEqual(h.calls.find(c => c[0] === 'tokensEnable').slice(1), [true]);
  assert.equal(h.row().mid, '처음 세는 중입니다');
  assert.equal(h.row().more.at(-1)[1], '켰습니다. 기록이 많으면 처음 세는 데 몇 분 걸립니다.');
  // 오늘 쓴 모델 여덟 개. 처음에는 여섯 개만 보이고 「모두 보기」가 선다(화면 검수 E7)
  const cells = Array.from({ length: 8 }, (_, i) => [tokenDay(NOW), 'gpt', 'gpt-6.' + i, 10, 9 + i, 0, 0, 0, 1]);
  const legacyRanges = Array.from({ length: 9 }, (_, i) => [tokenDay(NOW), 'old-model-' + i, 7, 12]);
  h.push({ ...h.state, seq: 50, scanning: false, scannedAt: NOW, cells, legacyRanges });
  const visibleRanges = () => h.row().more.filter(([kind, line]) => kind === 'note' && line.includes('출력 7~12토큰')).length;
  const gauges = () => h.row().more.filter(x => x[0] === 'gauge').length;
  await h.press('tok-range', 'today');
  assert.equal(h.row().more.find(x => x[0] === 'pick')[3], 'today');
  await h.press('tok-range', 'year');
  assert.equal(h.row().more.find(x => x[0] === 'pick')[3], 'today', 'an unknown range is ignored');
  assert.equal(gauges(), 6);
  assert.ok(h.acts().some(a => a[1] === 'tok-all' && a[0] === '모델 8개 모두 보기'));
  assert.equal(visibleRanges(), 6);
  const restoreAction = h.acts().find(a => a[0] === '기록 9건 모두 보기')[1];
  await h.press('tok-all');
  assert.deepEqual([gauges(), visibleRanges()], [8, 6], 'expanding models keeps the first six restored ranges');
  await h.press(restoreAction);
  assert.deepEqual([gauges(), visibleRanges()], [8, 9]);
  await h.press('tok-all');
  assert.deepEqual([gauges(), visibleRanges()], [6, 9], 'collapsing models keeps restored ranges expanded');
  await h.press(restoreAction);
  assert.deepEqual([gauges(), visibleRanges()], [6, 6]);
  await h.press('tok-all');
  h.rooms.close();
  assert.equal(h.row().more.find(x => x[0] === 'pick')[3], 'today', 'closing a room keeps the range while the app runs');
  assert.deepEqual([gauges(), h.acts().find(a => a[1] === 'tok-all')[0]], [8, '여섯 개만 보기'], 'and keeps 「모두 보기」');
  await h.press('tok-scan');
  assert.deepEqual(h.calls.find(c => c[0] === 'tokensScan').slice(1), [{ force: true }]);
  assert.equal(h.row().more.at(-1)[1], '기록 파일을 다시 세고 있습니다.');
});

test('switching tokens off asks twice with the guard, and a failed delete keeps it on with the reason', async () => {
  const h = tokHarness({ state: { ok: true, enabled: true, epoch: 1, seq: 1, scannedAt: NOW - 60e3, cells: [] } });
  h.rooms.tokLoad(); await settle();
  await h.press('tok-off');
  assert.equal(h.acts().find(a => a[1] === 'tok-off')[0], '한 번 더 누르면 끄고 지웁니다');
  h.advance(200);
  await h.press('tok-off');
  assert.ok(!h.names().includes('tokensEnable'), 'a double click does not switch off');
  h.advance(500);
  await h.press('tok-off');
  assert.deepEqual(h.calls.find(c => c[0] === 'tokensEnable').slice(1), [false]);
  assert.equal(h.row().mid, '꺼져 있습니다');
  assert.equal(h.row().more.at(-1)[1], '모델별 토큰을 끄고 모은 숫자를 지웠습니다.');
  const bad = tokHarness({ state: { ok: true, enabled: true, epoch: 1, seq: 1, scannedAt: NOW - 60e3, cells: [] }, answers: { tokensEnable: { ok: false, code: 'DELETE_FAILED' } } });
  bad.rooms.tokLoad(); await settle();
  await bad.press('tok-off'); bad.advance(700); await bad.press('tok-off');
  assert.notEqual(bad.row().mid, '꺼져 있습니다');
  assert.equal(bad.row().more.at(-1)[1], CODE_SAY.DELETE_FAILED);
});

const AID = '11111111-1111-4111-8111-111111111111';
const accView = (extra = {}) => ({ ok: true, account: { synk_user_id: AID, status: 'active', profile: { display_name: '합성 회원', locale: 'ko', time_zone: 'Asia/Seoul' }, profile_revision: 3 },
  memberships: [], learning: { enabled: false, revision: 2 }, capabilities: { learningSync: true },
  sessions: [{ id: 's-now', product: 'platform', current: true, last_seen: new Date(NOW).toISOString() }, { id: 's-phone', product: 'world', label: '휴대폰', last_seen: new Date(NOW - 864e5).toISOString() }], dataRequests: [], ...extra });
const accWho = () => ({ ok: true, email: 'member@example.com', createdAt: '2026-03-02T00:00:00Z', identities: [{ provider: 'email' }] });
function accHarness({ answers = {}, leave = true } = {}) {
  let clock = NOW, data = accView();
  const calls = [], hooks = { opened: 0, changed: 0, old: 0, out: 0, leave: 0, all: 0 };
  const reply = (op, params) => { calls.push([op, params]); const a = answers[op]; return Promise.resolve(typeof a === 'function' ? a(params) : a ?? (op === 'accountView' ? data : op === 'identity' ? accWho() : { ok: true })); };
  const account = {
    request: reply,
    identity: () => reply('identity'),
    security: section => { calls.push(['security', section]); return Promise.resolve(answers.security ?? { ok: true }); },
    securityOpened: () => { hooks.opened++; },
    changed: () => { hooks.changed++; },
    signedOutAll: () => { hooks.all++; },
  };
  let changes = 0;
  const rooms = createOrbRooms({ account, now: () => clock, setTimer: () => 0, clearTimer: () => {}, setTick: () => 0, clearTick: () => {}, changed: () => { changes++; },
    confirmLeave: () => { hooks.leave++; return Promise.resolve(leave); }, signOut: () => { hooks.out++; }, openOld: () => { hooks.old++; }, randomId: () => 'req-1' });
  const room = () => rooms.scene({ aside: 'account', name: '', accountKey: AID }).account;
  const line = key => room().rows.find(r => r.key === key);
  const live = key => line(key).more.at(-1)[1];
  const press = (key, act, arg = '', fields = {}) => rooms.handle({ room: 'account', key, act, arg, fields });
  return { rooms, calls, hooks, room, line, live, press, ops: () => calls.map(c => c[0]), setData: v => { data = v; }, advance: ms => { clock += ms; }, get changes() { return changes; } };
}

test('opening 내 계정 reads the account and the identity together, and shows the number while it waits', async () => {
  let release;
  const h = accHarness({ answers: { accountView: () => new Promise(r => { release = r; }) } });
  h.rooms.open('account');
  assert.equal(h.room().say, '계정 정보를 불러오고 있습니다.');
  assert.equal(h.room().foot, '문의할 때 쓰는 계정 번호 ' + AID);
  await settle();
  release(accView());
  await settle();
  assert.deepEqual(h.ops().sort(), ['accountView', 'identity']);
  assert.equal(h.room().say, '합성 회원 님으로 로그인했습니다.');
  assert.equal(h.line('login').when, 'member@example.com');
});

test('a failed read says why and 「다시 불러오기」 reads again', async () => {
  let fail = true;
  const h = accHarness({ answers: { accountView: () => (fail ? { ok: false, error: { code: 'SERVICE_UNAVAILABLE', retryable: true } } : accView()) } });
  h.rooms.open('account'); await settle();
  assert.deepEqual([h.room().say, h.room().then, h.room().act[1]], ['계정 정보를 불러오지 못했습니다.', '계정 서버에 닿지 못했습니다. 인터넷 연결을 확인한 뒤 다시 해 주세요.', 'retry']);
  fail = false;
  await h.press('', 'retry'); await settle();
  assert.equal(h.room().say, '합성 회원 님으로 로그인했습니다.');
});

test('the name is checked by the old rules, saved with the profile it keeps, and a conflict reads again and says so', async () => {
  const h = accHarness();
  h.rooms.open('account'); await settle();
  await h.press('name', 'name-save', '', { name: '  ' });
  assert.equal(h.live('name'), '이름을 넣어 주세요.');
  await h.press('name', 'name-save', '', { name: '가'.repeat(61) });
  assert.equal(h.live('name'), '이름은 60자 안으로 적어 주세요.');
  await h.press('name', 'name-save', '', { name: '합성 회원' });
  assert.equal(h.live('name'), '지금 이름과 같습니다.');
  await h.press('name', 'name-save', '', { name: '새 이름' }); await settle();
  assert.deepEqual(h.calls.find(c => c[0] === 'updateProfile')[1], { profile: { display_name: '새 이름', locale: 'ko', time_zone: 'Asia/Seoul' }, expected_profile_revision: 3 });
  assert.equal(h.live('name'), '이름을 바꿨습니다. SYNK 앱마다 다음에 열 때 새 이름이 보입니다.');
  assert.equal(h.ops().filter(o => o === 'accountView').length, 2, 'a change reads the account again quietly');
  const c = accHarness({ answers: { updateProfile: { ok: false, error: { code: 'PROFILE_CONFLICT' } } } });
  c.rooms.open('account'); await settle();
  await c.press('name', 'name-save', '', { name: '다른 이름' }); await settle();
  assert.equal(c.live('name'), '다른 곳에서 먼저 이름을 바꿨습니다. 지금 이름을 확인한 뒤 다시 저장해 주세요.');
  assert.equal(c.ops().filter(o => o === 'accountView').length, 2, 'a conflict reads again');
  const old = accHarness();
  old.setData(accView({ account: { ...accView().account, profile_revision: undefined } }));
  old.rooms.open('account'); await settle();
  await old.press('name', 'name-save', '', { name: '새 이름' });
  assert.equal(old.live('name'), '이 계정 서버 판에서는 여기서 이름을 바꿀 수 없습니다.');
  assert.ok(!old.ops().includes('updateProfile'));
});

test('「로그인과 보안」 opens in the browser and is remembered for the sign-in hint; a failure says where to go', async () => {
  const h = accHarness();
  h.rooms.open('account'); await settle();
  await h.press('login', 'security', 'password'); await settle();
  assert.deepEqual(h.calls.find(c => c[0] === 'security'), ['security', 'password']);
  assert.equal(h.hooks.opened, 1);
  assert.equal(h.live('login'), '기본 브라우저에서 SYNK ID의 「로그인과 보안」을 열었습니다. 비밀번호를 바꾸면 이 PC 앱도 로그아웃됩니다.');
  const bad = accHarness({ answers: { security: { ok: false } } });
  bad.rooms.open('account'); await settle();
  await bad.press('login', 'security', 'email'); await settle();
  assert.equal(bad.live('login'), '브라우저를 열지 못했습니다. synk.im/id에서 로그인한 뒤 「로그인과 보안」을 열어 주세요.');
  assert.equal(bad.hooks.opened, 0);
});

test('one place is signed out at once; signing out everywhere asks twice and then checks unsaved writing (설계 검토 D1)', async () => {
  const h = accHarness();
  h.rooms.open('account'); await settle();
  await h.press('places', 'revoke', 's-phone'); await settle();
  assert.deepEqual(h.calls.find(c => c[0] === 'revokeSession')[1], { session_id: 's-phone' });
  assert.equal(h.live('places'), '그 기기의 로그인을 끝냈습니다.');
  await h.press('places', 'revoke-all');
  assert.equal(h.line('places').more.filter(x => x[0] === 'acts').flatMap(x => x[1]).find(a => a[1] === 'revoke-all')[0], '한 번 더 누르면 모두 로그아웃합니다');
  h.advance(300); await h.press('places', 'revoke-all'); await settle();
  assert.equal(h.hooks.leave, 0, 'a press inside 0.6 s is not taken');
  h.advance(400); await h.press('places', 'revoke-all'); await settle();
  assert.equal(h.hooks.leave, 1, 'the second press checks unsaved writing first');
  assert.ok(h.ops().includes('revokeAll'));
  assert.equal(h.hooks.all, 1);
  const kept = accHarness({ leave: false });
  kept.rooms.open('account'); await settle();
  await kept.press('places', 'revoke-all'); kept.advance(700); await kept.press('places', 'revoke-all'); await settle();
  assert.equal(kept.hooks.leave, 1);
  assert.ok(!kept.ops().includes('revokeAll'), 'going back to save sends nothing');
});

test('learning, the old screen for records, and the room’s sign-out', async () => {
  const h = accHarness();
  h.rooms.open('account'); await settle();
  await h.press('data', 'learning'); await settle();
  assert.deepEqual(h.calls.find(c => c[0] === 'setLearning')[1], { enabled: true, expected_revision: 2 });
  assert.equal(h.live('data'), '학습 기록 연결을 켰습니다.');
  assert.equal(h.hooks.changed, 1, 'the launcher reads the account again');
  await h.press('data', 'export');
  await h.press('data', 'town');
  assert.equal(h.hooks.old, 2, 'both open the old account screen (설계 검토 D4)');
  await h.press('', 'sign-out');
  assert.equal(h.hooks.out, 1);
  const locked = accHarness();
  locked.setData(accView({ capabilities: {} }));
  locked.rooms.open('account'); await settle();
  await locked.press('data', 'learning');
  assert.ok(!locked.ops().includes('setLearning'), 'a switch that cannot be turned on sends nothing');
});

test('the deletion request opens a confirm group: focus goes to the question, a press within 0.6 s is ignored, and a retry keeps the same request id (설계 8.3)', async () => {
  let fails = 1;
  const h = accHarness({ answers: { requestDeletion: () => (fails-- > 0 ? { ok: false, error: { code: 'NETWORK' } } : { ok: true, request: { due_at: new Date(2026, 10, 25, 10, 0).toISOString() } }) } });
  h.rooms.open('account'); await settle();
  await h.press('del', 'delete-send');
  assert.ok(!h.ops().includes('requestDeletion'), 'nothing is sent before the group is open');
  await h.press('del', 'delete-ask');
  assert.ok(h.line('del').more.some(x => x[0] === 'confirm'));
  assert.deepEqual([h.room().focus.key, h.room().focus.ask], ['del', true]);
  h.advance(300); await h.press('del', 'delete-send');
  assert.ok(!h.ops().includes('requestDeletion'), 'a double click right after opening sends nothing');
  h.advance(400); await h.press('del', 'delete-send'); await settle();
  assert.equal(h.live('del'), '계정 서버에 닿지 못했습니다. 인터넷 연결을 확인한 뒤 다시 해 주세요.');
  assert.ok(h.line('del').more.some(x => x[0] === 'confirm'), 'a failure keeps the group open');
  await h.press('del', 'delete-send'); await settle();
  const ids = h.calls.filter(c => c[0] === 'requestDeletion').map(c => c[1].request_id);
  assert.deepEqual(ids, ['req-1', 'req-1'], 'the same request id is sent again');
  assert.equal(h.live('del'), '삭제 요청을 받았습니다. 11월 25일 10:00까지는 이 자리에서 취소할 수 있습니다.');
  assert.equal(h.hooks.changed, 1);
});

test('「그만두기」, folding the line and closing the room fold the confirm group; a cancelled request says learning stays off', async () => {
  const h = accHarness();
  h.rooms.open('account'); await settle();
  await h.press('del', 'delete-ask');
  await h.press('del', 'delete-keep');
  assert.ok(!h.line('del').more.some(x => x[0] === 'confirm'));
  assert.deepEqual([h.room().focus.key, h.room().focus.act], ['del', 'delete-ask']);
  await h.press('del', 'delete-ask');
  await h.press('del', 'row-fold');
  assert.ok(!h.line('del').more.some(x => x[0] === 'confirm'), 'folding the row folds the group');
  await h.press('del', 'delete-ask');
  h.rooms.close(); h.rooms.open('account'); await settle();
  assert.ok(!h.line('del').more.some(x => x[0] === 'confirm'), 'closing the room folds it');
  h.setData(accView({ account: { ...accView().account, status: 'deletion-requested' }, dataRequests: [{ kind: 'delete', status: 'pending', request_id: 'r9', due_at: new Date(NOW + 7 * 864e5).toISOString() }] }));
  h.rooms.close(); h.rooms.open('account'); await settle();
  await h.press('del', 'delete-cancel'); await settle();
  assert.deepEqual(h.calls.find(c => c[0] === 'cancelDeletion')[1], { request_id: 'r9' });
  assert.equal(h.live('del'), '삭제 요청을 취소했습니다. 학습 기록 연결은 꺼 둔 채입니다.');
});

test('when the launcher says the account changed, a late answer for the old account is dropped and an open room reads again', async () => {
  let release;
  const h = accHarness({ answers: { accountView: () => new Promise(r => { release = r; }) } });
  h.rooms.open('account');
  await settle();
  const first = release;
  h.rooms.accountChanged();
  await settle();
  first(accView({ account: { ...accView().account, profile: { display_name: '옛 계정 이름' } } }));
  await settle();
  assert.notEqual(h.room().say, '옛 계정 이름 님으로 로그인했습니다.');
  release(accView()); await settle();
  assert.equal(h.room().say, '합성 회원 님으로 로그인했습니다.', 'the open room read the new account');
  h.rooms.reset();
  assert.equal(h.room().say, '계정 정보를 불러오고 있습니다.', 'a reset drops what was shown');
});

/* ── 셋째 묶음: 설정 방(설계 6.4, 설계 검토 D7 · D9)과 구독 줄의 팁(D7) ── */
function setHarness({ currentTheme = null, desktop = { ok: true, preferences: { closeToTray: true, launchAtLogin: false, startHidden: false, globalShortcut: '', zoomFactor: 1 }, capabilities: { launchAtLogin: true, globalShortcut: true, tray: true } }, drafts = { ok: true, available: true, enabled: false }, update = { state: 'current', currentVersion: '0.4.97' }, answers = {}, confirm = true, rows = [weekly('c', 'claude', { passCount: 1, passUntil: NOW + 2 * D })], member = true, care = null, themes = null, today = null } = {}) {
  let careNow = care, clock = NOW, desk = desktop, draft = drafts, up = update, notices = { banners: true, mutedUntil: 0, schedule: false, start: '22:00', end: '08:00', weekdays: false };
  let snap = { ok: true, seq: 1, rows, check: { at: NOW - 60e3 }, usage: { accounts: {} }, settings: {}, tools: {}, login: null };
  const calls = [], listeners = { desktop: null, drafts: null, updates: null }, offs = [];
  const answer = (name, fallback) => (...args) => { calls.push([name, ...args]); const a = answers[name]; return Promise.resolve(typeof a === 'function' ? a(...args) : a ?? fallback(...args)); };
  const listen = name => fn => { listeners[name] = fn; return () => { offs.push(name); listeners[name] = null; }; };
  const pc = {
    desktop: { get: answer('desktop.get', () => desk), update: answer('desktop.update', patch => (desk = { ...desk, preferences: { ...desk.preferences, ...patch } })), onChange: listen('desktop') },
    drafts: { status: answer('drafts.status', () => draft), set: answer('drafts.set', on => (draft = { ...draft, enabled: on })), onChange: listen('drafts') },
    notices: { get: () => ({ ...notices }), set: patch => { calls.push(['notices.set', patch]); notices = { ...notices, ...patch }; return { ...notices }; } },
    updates: { status: answer('updates.status', () => up), check: answer('updates.check', () => (up = { ...up, state: 'checking' })), download: answer('updates.download', () => (up = { ...up, state: 'downloading', progress: 0 })), install: answer('updates.install', () => (up = { ...up, state: 'opening' })), confirmInstall: answer('confirmInstall', () => confirm), onChange: listen('updates') },
    environment: () => ({ platform: 'win32', version: '0.4.97', mode: 'development' }),
    copyDiagnostics: answer('copyDiagnostics', () => true),
    ...(care ? { care: { status: answer('care.status', () => careNow), configure: answer('care.configure', ({ enabled }) => (careNow = { ...careNow, enabled })) } } : {}),
    ...(today ? { todaySchedule: today } : {}),
  };
  const subs = { save: answer('save', patch => (snap = { ...snap, seq: snap.seq + 1, settings: { ...snap.settings, ...(patch.settings || {}), ...(patch.tip ? { tips: { [patch.tip.key]: { until: clock + 28 * D, stops: 1 } } } : {}) } })) };
  let changes = 0;
  const rooms = createOrbRooms({ subs, pc, now: () => clock, setTimer: () => 0, clearTimer: () => {}, snapshot: () => snap, accept: v => { snap = v; }, changed: () => { changes++; }, ...(themes ? { onThemeChange: t => themes.push(t) } : {}), ...(currentTheme ? { currentTheme } : {}) });
  const room = () => rooms.scene({ aside: 'settings', member }).settings;
  const line = key => room().rows.find(r => r.key === key);
  const live = key => line(key).more.find(x => x[0] === 'live')[1];
  const press = (key, act, arg = '', fields = {}) => rooms.handle({ room: 'settings', key, act, arg, fields });
  return { rooms, calls, offs, listeners, room, line, live, press, names: () => calls.map(c => c[0]), setUp: v => { up = v; }, setDesk: v => { desk = v; }, setDraft: v => { draft = v; }, get notices() { return notices; }, get snap() { return snap; }, advance: ms => { clock += ms; } };
}

test('the settings room reads its bridges when it opens, follows their notices while open, and stops listening when it closes (설계 6.4)', async () => {
  const h = setHarness();
  assert.equal(h.rooms.scene({ aside: null }), null);
  h.rooms.open('settings');
  await settle();
  assert.deepEqual(h.names().sort(), ['desktop.get', 'drafts.status', 'updates.status']);
  assert.equal(h.room().say, '이 PC의 SYNK는 최신 판입니다.');
  assert.deepEqual(h.room().rows.map(r => r.key), ['update', 'start', 'key', 'view', 'notice', 'draft']);
  h.listeners.updates({ state: 'available', currentVersion: '0.4.97', latestVersion: '0.4.98' });
  assert.equal(h.room().say, '새 판(v0.4.98)이 나왔습니다.');
  h.listeners.desktop({ ok: true, preferences: { closeToTray: false, launchAtLogin: true, startHidden: false, globalShortcut: '', zoomFactor: 1.5 }, capabilities: { launchAtLogin: true, globalShortcut: true, tray: true } });
  assert.deepEqual([h.room().then, h.line('view').mid], ['컴퓨터를 켜면 창과 함께 켜집니다.', '크기 150%'], 'a change made elsewhere (keyboard zoom, the tray) shows at once');
  h.setDraft({ ok: true, available: true, enabled: true });
  h.listeners.drafts();
  await settle();
  assert.equal(h.line('draft').val, '켜짐', 'a draft change notice reads the state again');
  h.rooms.close();
  assert.deepEqual(h.offs.sort(), ['desktop', 'drafts', 'updates']);
  assert.equal(h.rooms.scene({ aside: 'settings', member: true }).settings.say, '설정을 불러오고 있습니다.', 'closed, the room forgets what it read and says it is reading until the update state comes (화면 검수)');
});

test('pressing a start-up switch sends the flipped value; 트레이로 시작 is refused while 자동 시작 is off; a failure says so in the line', async () => {
  const h = setHarness({ answers: { 'desktop.update': patch => (patch.launchAtLogin === true ? { ok: false, code: 'STARTUP_UNAVAILABLE' } : { ok: true, preferences: { closeToTray: true, launchAtLogin: false, startHidden: false, globalShortcut: '', zoomFactor: 1, ...patch }, capabilities: { launchAtLogin: true, globalShortcut: true, tray: true } }) } });
  h.rooms.open('settings'); await settle();
  await h.press('start', 'pref', 'startHidden');
  assert.ok(!h.names().includes('desktop.update'), '트레이로 시작 waits for 자동 시작');
  await h.press('start', 'pref', 'closeToTray');
  assert.deepEqual(h.calls.find(c => c[0] === 'desktop.update')[1], { closeToTray: false });
  assert.equal(h.line('start').mid, '자동 시작 안 함 · 닫으면 끔');
  await h.press('start', 'pref', 'launchAtLogin');
  assert.equal(h.live('start'), '설정을 적용하지 못했습니다. 잠시 뒤 다시 해 주세요.');
  await h.press('start', 'pref', 'nope');
  assert.equal(h.calls.filter(c => c[0] === 'desktop.update').length, 2, 'an unknown field is not sent');
});

test('the sound switch in the screen line sends the flipped value and the line then says sound is off (2026-11-20)', async () => {
  const h = setHarness({ desktop: { ok: true, preferences: { closeToTray: true, launchAtLogin: false, startHidden: false, globalShortcut: '', zoomFactor: 1, uiSound: true }, capabilities: { launchAtLogin: true, globalShortcut: true, tray: true } } });
  h.rooms.open('settings'); await settle();
  await h.press('view', 'pref', 'uiSound');
  assert.deepEqual(h.calls.find(c => c[0] === 'desktop.update')[1], { uiSound: false });
  assert.equal(h.line('view').mid, '크기 100% · 효과음 꺼짐');
  await h.press('view', 'pref', 'uiSound');
  assert.deepEqual(h.calls.filter(c => c[0] === 'desktop.update').at(-1)[1], { uiSound: true });
  assert.equal(h.line('view').mid, '크기 100%');
});

test('the screen theme pick paints the screen at once, saves day, night or system, and refuses any other word (솔리오_로비리디자인_20261206, 다크 기본 12-06 최종)', async () => {
  const themes = [], h = setHarness({ themes, desktop: { ok: true, preferences: { closeToTray: true, launchAtLogin: false, startHidden: false, globalShortcut: '', zoomFactor: 1, uiSound: true, theme: 'day' }, capabilities: { launchAtLogin: true, globalShortcut: true, tray: true } } });
  h.rooms.open('settings'); await settle();
  const pick = () => h.line('view').more.find(x => x[0] === 'pick' && x[5] === 'theme');
  assert.deepEqual([pick()[1], pick()[2], pick()[3], h.line('view').mid], ['화면 테마', [['다크', 'night'], ['라이트', 'day'], ['시스템', 'system']], 'day', '크기 100%, 라이트 테마']);
  await h.press('view', 'theme', 'night');
  assert.deepEqual([themes, h.calls.filter(c => c[0] === 'desktop.update').at(-1)[1], pick()[3], h.line('view').mid], [['night'], { theme: 'night' }, 'night', '크기 100%'], 'the default dark theme keeps the old line');
  await h.press('view', 'theme', 'system');
  assert.deepEqual([themes.at(-1), pick()[3], h.line('view').mid], ['system', 'system', '크기 100%, 시스템 테마']);
  const sent = h.calls.filter(c => c[0] === 'desktop.update').length;
  for (const bad of ['dark', 'light', '', 'neon']) await h.press('view', 'theme', bad);
  assert.equal(h.calls.filter(c => c[0] === 'desktop.update').length, sent, 'only the three words are sent');
  assert.equal(themes.length, 2, 'and only they repaint the screen');
  await h.press('view', 'theme', 'system');
  assert.equal(h.calls.filter(c => c[0] === 'desktop.update').length, sent, 'the same value is not saved again');
  await h.press('view', 'theme', 'day');
  assert.deepEqual([themes.at(-1), h.line('view').mid], ['day', '크기 100%, 라이트 테마']);
});

test('an app that has not saved a theme yet (no solio-theme.json) shows the dark choice already painted on this PC, and picking it saves it once (GPT 검수 GC4)', async () => {
  const themes = [], h = setHarness({ themes, currentTheme: () => 'night' });
  h.rooms.open('settings'); await settle();
  const pick = () => h.line('view').more.find(x => x[0] === 'pick' && x[5] === 'theme');
  assert.deepEqual([pick()[3], h.line('view').mid], ['night', '크기 100%'], '다크는 기본이라 줄 글을 바꾸지 않는다');
  assert.equal(h.calls.filter(c => c[0] === 'desktop.update').length, 0, 'opening the room saves nothing');
  await h.press('view', 'theme', 'night');
  assert.deepEqual(h.calls.filter(c => c[0] === 'desktop.update').at(-1)[1], { theme: 'night' });
});

test('the anywhere shortcut is checked before it is sent, a taken one is named, and switching it off clears it (설계 검토 D9)', async () => {
  const h = setHarness({ answers: { 'desktop.update': patch => (patch.globalShortcut === 'Ctrl+Alt+K' ? { ok: false, code: 'SHORTCUT_UNAVAILABLE' } : { ok: true, preferences: { closeToTray: true, launchAtLogin: false, startHidden: false, zoomFactor: 1, globalShortcut: patch.globalShortcut }, capabilities: { launchAtLogin: true, globalShortcut: true, tray: true } }) } });
  h.rooms.open('settings'); await settle();
  await h.press('key', 'shortcut-apply', '', { shortcut: 'Shift+S' });
  assert.equal(h.live('key'), '단축키 모양을 알아보지 못했습니다. 예: Ctrl+Alt+S');
  await h.press('key', 'shortcut-apply', '', { shortcut: 'ctrl+alt+k' });
  assert.equal(h.live('key'), '다른 앱이 쓰는 단축키입니다. 다른 조합을 골라 주세요.');
  await h.press('key', 'shortcut-apply', '', { shortcut: 'Ctrl+Alt+S' });
  assert.deepEqual([h.calls.filter(c => c[0] === 'desktop.update').at(-1)[1], h.live('key'), h.line('key').val], [{ globalShortcut: 'Ctrl+Alt+S' }, '단축키를 바꿨습니다.', 'Ctrl+Alt+S']);
  await h.press('key', 'shortcut-apply', '', { shortcut: 'Ctrl+Alt+S' });
  assert.equal(h.live('key'), '지금 쓰는 단축키와 같습니다.');
  await h.press('key', 'shortcut-off');
  assert.deepEqual([h.calls.filter(c => c[0] === 'desktop.update').at(-1)[1], h.live('key')], [{ globalShortcut: '' }, '단축키를 껐습니다.']);
  await h.press('view', 'zoom', '1.25');
  await h.press('view', 'zoom', '3');
  assert.deepEqual(h.calls.filter(c => c[0] === 'desktop.update').slice(-1)[0][1], { zoomFactor: 1.25 }, 'only the listed sizes are sent');
});

test('updates follow the old rules: a check, a download, and an install that asks about unsaved writing first (설계 6.3)', async () => {
  const h = setHarness({ update: { state: 'available', currentVersion: '0.4.97', latestVersion: '0.4.98' } });
  h.rooms.open('settings'); await settle();
  await h.press('update', 'update-install');
  assert.ok(!h.names().includes('updates.install'), 'nothing to install before it is ready');
  await h.press('update', 'update-download');
  assert.deepEqual([h.names().includes('updates.download'), h.room().say], [true, '새 판을 받고 있습니다.']);
  await h.press('update', 'update-check');
  assert.ok(!h.names().includes('updates.check'), 'no check while downloading');
  h.listeners.updates({ state: 'ready', currentVersion: '0.4.97', latestVersion: '0.4.98' });
  await h.press('update', 'update-install');
  assert.deepEqual(h.names().filter(n => n === 'confirmInstall' || n === 'updates.install'), ['confirmInstall', 'updates.install']);
  assert.equal(h.room().say, '업데이트를 준비하고 있습니다.');
  const kept = setHarness({ update: { state: 'ready', latestVersion: '0.4.98' }, confirm: false });
  kept.rooms.open('settings'); await settle();
  await kept.press('update', 'update-install');
  assert.deepEqual(kept.names().filter(n => n === 'confirmInstall' || n === 'updates.install'), ['confirmInstall'], 'going back to save installs nothing');
  let release;
  const moved = setHarness({ update: { state: 'ready', latestVersion: '0.4.98' }, answers: { confirmInstall: () => new Promise(r => { release = r; }) } });
  moved.rooms.open('settings'); await settle();
  const pending = moved.press('update', 'update-install');
  await settle();
  moved.listeners.updates({ state: 'available', latestVersion: '0.4.99' });
  release(true);
  await pending;
  assert.ok(!moved.names().includes('updates.install'), 'a new state during the question cancels the install');
  // 묻는 사이 더 새 판(0.4.99)까지 받아 준비됐어도, 묻지 않은 판은 설치하지 않는다(화면 검수 E4)
  let release2;
  const newer = setHarness({ update: { state: 'ready', latestVersion: '0.4.98' }, answers: { confirmInstall: () => new Promise(r => { release2 = r; }) } });
  newer.rooms.open('settings'); await settle();
  const asking = newer.press('update', 'update-install');
  await settle();
  newer.listeners.updates({ state: 'ready', latestVersion: '0.4.99' });
  release2(true);
  await asking;
  assert.deepEqual(newer.names().filter(n => n === 'confirmInstall' || n === 'updates.install'), ['confirmInstall'], 'a newer ready version is not installed on the old answer');
  // 자동 업데이트 판은 본체가 설치한다. 방은 묻지도 설치하지도 않고, 설치 단추도 두지 않는다(화면 검수 E3)
  const auto = setHarness({ update: { state: 'ready', automatic: true, latestVersion: '0.4.98' } });
  auto.rooms.open('settings'); await settle();
  await auto.press('update', 'update-install');
  assert.deepEqual(auto.names().filter(n => n === 'confirmInstall' || n === 'updates.install'), [], 'an automatic install is the main process’s job');
  assert.ok(!auto.line('update').more.some(x => x[0] === 'acts' && x[1].some(a => a[1] === 'update-install')), 'and there is no install button');
  const failed = setHarness({ answers: { 'updates.check': () => ({ ok: false, code: 'UPDATE_NETWORK_FAILED' }) } });
  failed.rooms.open('settings'); await settle();
  await failed.press('update', 'update-check');
  assert.equal(failed.room().say, '새 판을 받지 못했습니다.');
});

test('notices go through the convenience channel: banner and quiet switches, quiet hours, and a rest that says until when (설계 6.4)', async () => {
  const h = setHarness();
  h.rooms.open('settings'); await settle();
  await h.press('notice', 'notice', 'banners');
  assert.deepEqual(h.calls.filter(c => c[0] === 'notices.set').at(-1)[1], { banners: false });
  // 조용한 시간 스위치도 같은 통로로 켜고 끈다(화면 검수 E8)
  const quiet = () => h.line('notice').more.find(x => x[0] === 'tog' && x[6] === 'schedule')[3];
  await h.press('notice', 'notice', 'schedule');
  assert.deepEqual([h.calls.filter(c => c[0] === 'notices.set').at(-1)[1], quiet()], [{ schedule: true }, true]);
  await h.press('notice', 'notice', 'schedule');
  assert.deepEqual([h.calls.filter(c => c[0] === 'notices.set').at(-1)[1], quiet()], [{ schedule: false }, false]);
  await h.press('notice', 'grp', 'quiet');
  await h.press('notice', 'quiet-save', '', { quietStart: '7시', quietEnd: '08:00' });
  assert.equal(h.live('notice'), '시각은 22:00처럼 넣어 주세요.');
  await h.press('notice', 'quiet-save', '', { quietStart: '23:30', quietEnd: '7:00', quietDays: 'weekdays' });
  assert.deepEqual(h.calls.filter(c => c[0] === 'notices.set').at(-1)[1], { start: '23:30', end: '07:00', weekdays: true });
  assert.equal(h.live('notice'), '저장했습니다. 조용한 시간을 켜면 이 시각에 배너를 띄우지 않습니다.');
  assert.equal(h.line('notice').more.find(x => x[0] === 'grp')[3], true, 'saving folds the fields');
  assert.deepEqual(h.room().focus.act, 'grp', 'and focus goes back to 「시각 고치기」');
  await h.press('notice', 'rest', '30');
  assert.deepEqual([h.notices.mutedUntil, h.live('notice'), h.line('notice').mid], [NOW + 30 * 60e3, '10:30까지 배너를 띄우지 않습니다.', '10:30까지 배너를 띄우지 않습니다']);
  assert.equal(h.line('notice').more.find(x => x[1] === '잠시 쉬기')[3], '30');
  await h.press('notice', 'rest', '0');
  assert.deepEqual([h.notices.mutedUntil, h.live('notice')], [0, '배너를 다시 띄웁니다.']);
  await h.press('notice', 'rest', 'toString');
  assert.equal(h.calls.filter(c => c[0] === 'notices.set').length, 6, 'an unknown rest is not saved');
});

test('오늘 점검 줄: 회원에게 켬과 시각을 보이고, 끄고 켜기와 시각 저장은 조정기의 다리로 간다(메뉴 정리 2단계 2절)', async () => {
  let cur = { on: true, time: '09:00', last: '마지막 점검 오늘 오전 9:02' };
  const sets = [];
  const today = { read: () => cur, set: patch => { sets.push(patch); cur = { ...cur, ...patch }; return { ok: true, on: cur.on, time: cur.time }; } };
  const h = setHarness({ today });
  h.rooms.open('settings'); await settle();
  assert.deepEqual(h.room().rows.map(r => r.key), ['update', 'today', 'start', 'key', 'view', 'notice', 'draft']);
  assert.deepEqual([h.line('today').nm, h.line('today').mid, h.line('today').when], ['오늘 점검', '매일 오전 9시', '마지막 점검 오늘 오전 9:02']);
  await h.press('today', 'today');
  assert.deepEqual([sets.at(-1), h.line('today').mid, h.live('today')], [{ on: false }, '꺼짐', '매일 저절로 점검을 껐습니다. 직접 점검은 그대로 할 수 있습니다.']);
  await h.press('today', 'grp', 'time');
  assert.equal(h.line('today').more.find(x => x[0] === 'grp')[3], false, 'the time field opens');
  await h.press('today', 'today-save', '', { todayTime: '7시' });
  assert.deepEqual([h.live('today'), sets.length], ['시각을 09:30처럼 적어 주세요.', 1], 'a wrong time is not saved');
  await h.press('today', 'today-save', '', { todayTime: '07:30' });
  assert.deepEqual([sets.at(-1), h.live('today')], [{ time: '07:30' }, '시각을 오전 7시 30분으로 바꿨습니다. 매일 저절로 점검을 켜면 이 시각에 점검합니다.']);
  assert.equal(h.line('today').more.find(x => x[0] === 'grp')[3], true, 'saving folds the field');
  await h.press('today', 'today');
  assert.deepEqual([sets.at(-1), h.line('today').mid, h.live('today')], [{ on: true }, '매일 오전 7시 30분', '매일 오전 7시 30분에 저절로 점검합니다.']);
  // 밤 11시는 「밤 11시」로 말하고, 입력 칸의 보기는 24시간으로 23:00이다(오늘 한 목록 설계 5-3)
  await h.press('today', 'today-save', '', { todayTime: '23:00' });
  assert.deepEqual([sets.at(-1), h.line('today').mid, h.live('today')], [{ time: '23:00' }, '매일 밤 11시', '매일 밤 11시에 저절로 점검합니다.']);
  assert.equal(h.line('today').more.find(x => x[0] === 'grp')[2].find(x => x[0] === 'fld')[3], '24시간으로 적습니다. 예: 23:00');
  // 손님이거나 조정기가 다리를 주지 않으면 줄이 없다
  assert.ok(!setHarness({ today, member: false }).room().rows.some(r => r.key === 'today'));
  const none = setHarness();
  none.rooms.open('settings'); await settle();
  assert.ok(!none.room().rows.some(r => r.key === 'today'));
});

test('the tip switch saves settings.tipsOff like the old board, and a member’s draft switch goes through the bridge (설계 검토 D7)', async () => {
  const h = setHarness();
  h.rooms.open('settings'); await settle();
  assert.equal(h.line('notice').more.find(x => x[0] === 'tog' && x[4] === 'tips')[3], true, 'the room is drawn before anything is pressed');
  await h.press('notice', 'tips');
  assert.deepEqual(h.calls.find(c => c[0] === 'save')[1], { settings: { tipsOff: true } });
  assert.equal(h.live('notice'), '구독 팁을 껐습니다. 구독 줄과 요금 줄에 팁을 띄우지 않습니다.');
  assert.equal(h.rooms.subTips().size, 0, 'and the subscription rows lose their tips');
  await h.press('notice', 'tips');
  assert.deepEqual([h.calls.filter(c => c[0] === 'save').at(-1)[1], h.live('notice')], [{ settings: { tipsOff: false } }, '구독 팁을 켰습니다.']);
  await h.press('draft', 'draft');
  assert.deepEqual([h.calls.find(c => c[0] === 'drafts.set')[1], h.line('draft').val], [true, '켜짐']);
  const fail = setHarness({ answers: { 'drafts.set': () => ({ ok: false }) } });
  fail.rooms.open('settings'); await settle(); fail.room();
  await fail.press('draft', 'draft');
  assert.equal(fail.live('draft'), '쓰던 글 되살리기를 바꾸지 못했습니다. 로그인 상태와 PC 저장 공간을 봐 주세요.');
  const guest = setHarness({ member: false });
  guest.rooms.open('settings'); await settle(); guest.room();
  await guest.press('draft', 'draft');
  await guest.press('notice', 'tips');
  assert.ok(!guest.names().includes('drafts.set') && !guest.names().includes('save'), 'a guest’s locked switches send nothing, even with encrypted storage on this PC');
  assert.ok(!guest.line('notice').more.some(x => x[0] === 'tog' && x[4] === 'tips'), 'a guest has no tip switch');
});

test('the problem report copies through the bridge and the bottom line says what was copied, or that it failed', async () => {
  const h = setHarness();
  h.rooms.open('settings'); await settle();
  assert.equal(h.room().foot, 'SYNK Platform 0.4.97 · 시험판 · Windows');
  await h.press('', 'diag-copy');
  assert.equal(h.room().foot, '버전과 연결 상태만 복사했습니다. 이름, 글, 파일 경로는 넣지 않았습니다.');
  const fail = setHarness({ answers: { copyDiagnostics: () => false } });
  fail.rooms.open('settings'); await settle();
  await fail.press('', 'diag-copy');
  assert.equal(fail.room().foot, '복사하지 못했습니다. 앱 창을 한 번 누른 뒤 다시 해 주세요.');
  h.rooms.close(); h.rooms.open('settings');
  assert.equal(h.room().foot, 'SYNK Platform 0.4.97 · 시험판 · Windows', 'the note goes when the room closes');
});

test('a tip reaction in a subscription row saves like the old board and keeps the tip with the line after it', async () => {
  const h = setHarness();
  const tip = h.rooms.subTips().get('claude');
  assert.equal(tip.key, 'pass:claude');
  await h.rooms.handle({ room: 'solio', key: 'svc:claude', act: 'tip', arg: 'pass:claude|stop' });
  assert.deepEqual(h.calls.find(c => c[0] === 'save')[1], { tip: { key: 'pass:claude', action: 'stop' } });
  const after = h.rooms.subTips().get('claude');
  assert.deepEqual([after.done, after.live], [true, '이 종류의 팁은 4주 동안 쉽니다.']);
  h.rooms.open('settings'); h.rooms.close();
  assert.equal(h.rooms.subTips().get('claude').live, '이 종류의 팁은 4주 동안 쉽니다.', 'opening and closing a room keeps the line of the subscription row');
  h.rooms.reset();
  assert.equal(h.rooms.subTips().size, 0, 'another account forgets the answer, so the resting tip is gone');
});

/* ── 2단계 둘째 조각 화면 검수 B의 고침 ── */
test('a Typecast key put in 「계정 더하기」 adds a new account even after 「다시 로그인」 was pressed on another Typecast line', async () => {
  const h = harness();
  await h.press('a:t', 'relogin');
  await h.press('add', 'add-pick', 'typecast');
  await h.press('add', 'key', 'typecast', { key: 'tc-new' });
  assert.deepEqual(h.calls.at(-1), ['connectKey', 'typecast', 'tc-new', {}], 'no replace from the earlier relogin');
  await h.press('a:t', 'key', 'typecast', { key: 'tc-old' });
  assert.deepEqual(h.calls.at(-1), ['connectKey', 'typecast', 'tc-old', { replace: 't' }], 'a key put in a line replaces that line');
});

test('a reset while live counting is on does not let the old account refill the token line', async () => {
  const h = tokHarness({ state: { ok: true, enabled: true, epoch: 1, seq: 1, scannedAt: NOW - 60e3, cells: [] } });
  h.rooms.tokLoad(); await settle();
  await h.press('row-open'); h.rooms.syncLive(true); await settle();
  const fresh = tokHarness().rooms.tokRow();
  h.rooms.reset(); await settle();
  assert.equal(h.names().filter(n => n === 'tokensLive').length, 2, 'the live request is still dropped');
  assert.deepEqual(h.rooms.tokRow(), fresh, 'the line is back to the state before any read');
});

test('a pass used just before the account changes does not accept the old account’s reread', async () => {
  let release;
  const h = harness({ rows: [weekly('c', 'claude', { passCount: 2, passUntil: NOW + 3 * D })], answers: { check: () => new Promise(r => { release = r; }) } });
  const pressing = h.press('a:c', 'pass-used');
  await tick(); await tick();
  const before = h.accepted;
  h.rooms.reset();
  release({ ...h.snap, seq: 99 });
  await pressing;
  assert.equal(h.accepted, before);
});

test('signing out everywhere while the account is being read again says to wait instead of asking (검수 B)', async () => {
  let release = null;
  const h = accHarness({ answers: { accountView: () => (release ? new Promise(r => { const go = release; release = null; go(r); }) : accView()) } });
  h.rooms.open('account'); await settle();
  h.rooms.close();
  let finish;
  release = r => { finish = r; };
  h.rooms.open('account'); await tick();
  await h.press('places', 'revoke-all');
  assert.equal(h.live('places'), ROOM_BUSY_SAY);
  assert.equal(h.rooms.armed(), null, 'no question while it cannot be sent');
  finish(accView()); await settle();
  await h.press('places', 'revoke-all'); h.advance(700); await h.press('places', 'revoke-all'); await settle();
  assert.ok(h.ops().includes('revokeAll'));
});

test('the unsaved-writing check holds the room busy, so nothing else starts while it is open', async () => {
  let release;
  const h = accHarness({ leave: new Promise(r => { release = r; }) });
  h.rooms.open('account'); await settle();
  await h.press('places', 'revoke-all'); h.advance(700);
  const going = h.press('places', 'revoke-all');
  await tick();
  await h.press('name', 'name-save', '', { name: '새 이름' });
  assert.ok(!h.ops().includes('updateProfile'), 'the name is not saved while the check is open');
  release(true);
  await going; await settle();
  assert.ok(h.ops().includes('revokeAll'));
});

test('an account change during the draft switch keeps the old failure out of the new settings room', async () => {
  let release;
  const h = setHarness({ answers: { 'drafts.set': () => new Promise(r => { release = r; }) } });
  h.rooms.open('settings'); await settle();
  h.rooms.scene({ aside: 'settings', member: true });
  const pressing = h.press('draft', 'draft');
  await tick();
  h.rooms.accountChanged();
  release({ ok: false });
  await pressing; await settle();
  assert.equal(h.live('draft'), '');
});

test('an account change takes the PLEASURE notice word away and keeps the banner word', async () => {
  // 카본 검수 C1: 계정이 바뀐 뒤에도 앞 계정의 플레저 PC 알림 말이 알림 줄에 남았다
  const care = { ok: true, available: true, signedIn: true, enabled: false };
  const h = setHarness({ care, answers: { 'care.configure': ({ enabled }) => ({ ...care, enabled }) } });
  h.rooms.open('settings'); await settle();
  h.rooms.scene({ aside: 'settings', member: true });
  await h.press('notice', 'care'); await settle();
  assert.equal(h.live('notice'), '플레저 PC 알림을 켰습니다.');
  h.rooms.accountChanged(); await settle();
  assert.equal(h.live('notice'), '', 'the old account’s word is gone');
  await h.press('notice', 'notice', 'banners'); await settle();
  const banner = h.live('notice');
  h.rooms.accountChanged(); await settle();
  assert.equal(h.live('notice'), banner, 'a PC setting word stays');
});

test('a login that ends while another room is open does not write into that room’s foot', () => {
  const h = harness();
  h.rooms.observe({ ...h.snap, login: { id: 'l9', service: 'gpt', stage: 'browser' } });
  h.rooms.open('settings');
  h.rooms.observe({ ...h.snap, login: { id: 'l9', service: 'gpt', stage: 'done' } });
  h.rooms.open('manage');
  assert.equal(h.room().foot, '로그인 정보와 사용량은 이 PC 밖으로 나가지 않습니다.');
});

/* ── 2단계 둘째 조각 최종 검수의 고침 ── */
test('a press refused because another job is out says so in its own line, but not in the line whose own job is out', async () => {
  let release;
  const h = harness({ rows: [weekly('c', 'claude', { state: 'error' }), weekly('g', 'gpt')], answers: { check: () => new Promise(r => { release = r; }) } });
  const first = h.press('a:c', 'reread-one');
  await h.press('a:g', 'grp', 'cost');
  await h.press('a:g', 'save-cost', '', { price: '1' });
  assert.ok(!h.calls.some(c => c[0] === 'save'), 'nothing is sent while another job is out');
  assert.equal(h.live('a:g'), ROOM_BUSY_SAY);
  await h.press('a:c', 'reread-one');
  assert.notEqual(h.live('a:c'), ROOM_BUSY_SAY, 'the line whose own job is out stays quiet');
  release({ ...h.snap, seq: 9 });
  await first;
});

test('the settings room says it is reading until the update state comes, then says the state', async () => {
  let release;
  const h = setHarness({ answers: { 'updates.status': () => new Promise(r => { release = r; }) } });
  h.rooms.open('settings'); await tick();
  assert.equal(h.room().say, '설정을 불러오고 있습니다.');
  assert.ok(!h.room().rows.some(r => r.key === 'update'), 'no update line claims anything yet');
  release({ state: 'current', currentVersion: '0.4.97' }); await settle();
  assert.equal(h.room().say, '이 PC의 SYNK는 최신 판입니다.');
});

test('coming back to 내 계정 from the old screen reads the account again quietly', async () => {
  const h = accHarness();
  h.rooms.open('account'); await settle();
  const reads = h.ops().filter(o => o === 'accountView').length;
  h.rooms.reloadAccount(); await settle();
  assert.equal(h.ops().filter(o => o === 'accountView').length, reads + 1);
  assert.ok(h.room().rows.length > 0, 'the shown account stays while it reads');
  h.rooms.close(); h.rooms.reloadAccount(); await settle();
  assert.equal(h.ops().filter(o => o === 'accountView').length, reads + 1, 'nothing is read when the room is not open');
});

/* ── 다시 검수(FA1 · FA3)의 고침 ── */
test('a Typecast key put in 「계정 더하기」 while another line’s browser login runs keeps that line’s login steps', async () => {
  const h = harness();
  await h.press('a:c', 'relogin');
  h.setSnap(s => ({ ...s, login: { id: 'l1', service: 'claude', stage: 'browser', url: 'https://example.com/a' } }));
  h.rooms.observe(h.snap);
  await h.press('add', 'add-pick', 'typecast');
  await h.press('add', 'key', 'typecast', { key: 'tc-new' });
  assert.ok(h.line('a:c').more.some(x => x[0] === 'row' && x[1] === '로그인'), 'the Claude line still shows its login steps');
  h.setSnap(s => ({ ...s, login: { ...s.login, stage: 'done' } }));
  h.rooms.observe(h.snap);
  assert.equal(h.live('a:c'), '다시 연결했습니다. 바로 한 번 읽습니다.', 'the finished login is told in the line that started it');
});

test('a late draft answer from the account before does not lift the new account’s draft request', async () => {
  const pending = [];
  const h = setHarness({ answers: { 'drafts.set': () => new Promise(r => { pending.push(r); }) } });
  h.rooms.open('settings'); await settle();
  h.rooms.scene({ aside: 'settings', member: true });
  const first = h.press('draft', 'draft'); await tick();
  h.rooms.accountChanged(); await settle();
  h.rooms.scene({ aside: 'settings', member: true });
  const second = h.press('draft', 'draft'); await tick();
  pending[0]({ ok: true, available: true, enabled: true }); await first; await settle();
  await h.press('notice', 'quiet-save', '', { start: '23:00', end: '07:00' });
  assert.ok(h.rooms.scene({ aside: 'settings', member: true }).settings.rows.find(r => r.key === 'draft').more.some(x => x[0] === 'tog' && String(x[5] || '').includes('off')), 'the new request still holds its switch');
  pending.at(-1)?.({ ok: true, available: true, enabled: true }); await second;
});

// 12-03 유호님 「"공식 화면에서 연결 확인" 이거 눌러도 응답이 없어」
test('「공식 화면에서 연결 확인」 says at once that it is reading, shows the result or the reason, and asks a logged-out account to log in again first', async () => {
  let finish;
  const row = weekly('home', 'claude'), key = 'a:' + row.id;
  const h = harness({ rows: [row], answers: { save: () => new Promise(resolve => { finish = resolve; }) } });
  const btn = () => h.line(key).more.filter(x => x[0] === 'acts').flatMap(x => x[1]).find(a => a[1] === 'read-credit-api');
  assert.equal(btn()[0], '공식 화면에서 연결 확인');
  const pressed = h.press(key, 'read-credit-api', btn()[2]);
  await tick();
  assert.equal(h.live(key), CREDIT_READING_SAY, 'the line says it is reading right away');
  assert.equal(btn()[0], '공식 화면 확인 중');
  assert.equal(btn()[3], 'off');
  finish({ ok: false, code: 'CREDIT_SIGN_IN' });
  await pressed;
  assert.match(h.live(key), /로그인이 필요합니다/, 'a failure leaves its reason on the line');
  assert.equal(btn()[0], '공식 화면에서 연결 확인');

  const out = weekly('gone', 'claude', { state: 'needs-login' }), k2 = 'a:' + out.id;
  const h2 = harness({ rows: [out] });
  const b2 = h2.line(k2).more.filter(x => x[0] === 'acts').flatMap(x => x[1]);
  assert.ok(b2.some(a => a[1] === 'relogin'), 'the logged-out account keeps 「다시 로그인」');
  await h2.press(k2, 'read-credit-api', b2.find(a => a[1] === 'read-credit-api')[2]);
  assert.equal(h2.calls.filter(c => c[0] === 'save').length, 0, 'no browser is opened for a logged-out account');
  assert.equal(h2.live(k2), CREDIT_LOGIN_FIRST_SAY);
  await h2.press(k2, 'relogin');
  assert.deepEqual(h2.calls.find(c => c[0] === 'login'), ['login', 'claude', { email: out.email, replace: 'gone' }], '「다시 로그인」 starts the Claude login with that account');
});

/* 원클릭 콕핏 04 단계의 업데이트 다시 확인(GPT 검수 GA2): 확인이 「확인 중」으로 먼저 답하면 바뀜 알림의 끝을 기다린다 */
function updateRooms({ first = { state: 'checking', currentVersion: '0.6.2' } } = {}) {
  const listeners = new Set(), pending = new Map();
  let id = 0, cur = { state: 'current', currentVersion: '0.6.2' };
  const updates = {
    status: async () => cur,
    check: async () => { cur = first; return cur; },
    onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
  };
  const rooms = createOrbRooms({ pc: { updates }, setTimer: (fn, ms) => { const k = ++id; pending.set(k, { fn, ms }); return k; }, clearTimer: k => { pending.delete(k); } });
  const emit = v => { cur = v; for (const fn of [...listeners]) fn(v); };
  const fire = ms => { for (const [k, t] of [...pending]) if (t.ms === ms) { pending.delete(k); t.fn(); } };
  return { rooms, emit, fire, listeners, pending };
}
const flushAsync = async () => { for (let i = 0; i < 10; i++) await new Promise(r => setImmediate(r)); };

test('refreshUpdate waits past 「확인 중」 for the late notice and returns the final state (GPT 검수 GA2)', async () => {
  const u = updateRooms();
  let got = null;
  const p = u.rooms.refreshUpdate().then(v => { got = v; });
  await flushAsync();
  assert.equal(got, null, '확인 중인 채로 답하지 않는다');
  assert.ok(u.listeners.size >= 1, '바뀜 알림을 듣는다');
  assert.ok([...u.pending.values()].some(t => t.ms === ROOM_TIMING.updateSettle), '안전한 끝 시간을 건다');
  u.emit({ state: 'available', currentVersion: '0.6.2', latestVersion: '0.6.3' });
  await p;
  assert.equal(got.state, 'available');
  assert.equal(u.rooms.updateSnapshot().latestVersion, '0.6.3');
  assert.equal(u.listeners.size, 0, '기다림이 끝나면 듣기를 뗀다');
  assert.ok(![...u.pending.values()].some(t => t.ms === ROOM_TIMING.updateSettle), '끝 시간도 지운다');
});

test('refreshUpdate gives up after updateSettle and on reset, still saying 확인 중 or nothing (GPT 검수 GA2)', async () => {
  const slow = updateRooms();
  let got;
  const p = slow.rooms.refreshUpdate().then(v => { got = v; });
  await flushAsync();
  slow.fire(ROOM_TIMING.updateSettle);
  await p;
  assert.equal(got.state, 'checking', '끝 시간이 지나면 지금 판(확인 중)을 그대로 돌려준다');
  assert.equal(slow.listeners.size, 0);
  const gone = updateRooms();
  let after = 'pending';
  const q = gone.rooms.refreshUpdate().then(v => { after = v; });
  await flushAsync();
  gone.rooms.reset();
  await q;
  assert.equal(after, null, '계정이 바뀌면 앞 계정의 판을 돌려주지 않는다');
  // 처음부터 최신이면 기다리지 않는다
  const fast = updateRooms({ first: { state: 'current', currentVersion: '0.6.2' } });
  assert.equal((await fast.rooms.refreshUpdate()).state, 'current');
  assert.equal(fast.pending.size, 0);
});

/* ── GPT 6.2 2차 교차 검수(solio-oneclick-cockpit-20261206-r2) 회귀 시험 ── */
test('GA3: a late answer to the first status read never undoes a newer 「새 판」 notice (lite.rev)', async () => {
  const listeners = new Set();
  let answer = null;
  const updates = {
    status: () => new Promise(r => { answer = r; }),
    check: async () => ({ state: 'current', currentVersion: '0.6.2' }),
    onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
  };
  const rooms = createOrbRooms({ pc: { updates } });
  rooms.warmCockpit();
  await flushAsync();
  assert.ok(answer, '처음 상태 조회를 보냈다');
  // 알림이 먼저 오고(새 판), 앞서 보낸 조회의 답(최신)이 나중에 온다
  for (const fn of [...listeners]) fn({ state: 'available', currentVersion: '0.6.2', latestVersion: '0.6.3' });
  assert.equal(rooms.updateSnapshot().state, 'available');
  answer({ state: 'current', currentVersion: '0.6.2' });
  await flushAsync();
  assert.equal(rooms.updateSnapshot().state, 'available', '늦은 「최신」 답이 새 판 안내를 덮지 않는다');
  assert.equal(rooms.updateSnapshot().latestVersion, '0.6.3');
});

test('GA4: an update check that answers ok:false or throws is recorded as 확인 실패, not the old 최신', async () => {
  for (const [what, check] of [
    ['ok:false', async () => ({ ok: false, code: 'UPDATE_UNAVAILABLE' })],
    ['throws', async () => { throw new Error('ipc gone'); }],
    ['no state', async () => ({ ok: true })],
  ]) {
    const updates = { status: async () => ({ state: 'current', currentVersion: '0.6.2' }), check, onChange: () => () => {} };
    const rooms = createOrbRooms({ pc: { updates } });
    rooms.warmCockpit();
    await flushAsync();
    assert.equal(rooms.updateSnapshot().state, 'current', what + ': 처음 판은 최신');
    const got = await rooms.refreshUpdate();
    assert.equal(got.state, 'error', what);
    assert.equal(got.code, 'UPDATE_UNAVAILABLE', what);
    assert.equal(got.currentVersion, '0.6.2', what + ': 지금 판 번호는 남긴다');
    assert.equal(rooms.updateSnapshot().state, 'error', what + ': 콕핏이 읽는 판도 실패다');
  }
});

test('Fable P2-1: one update board for the cockpit; a status read in settings is not counted as a finished check, a notice is', async () => {
  const listeners = new Set();
  const updates = {
    status: async () => ({ state: 'current', currentVersion: '0.6.2' }),
    check: async () => { throw new Error('ipc gone'); },
    onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
  };
  const rooms = createOrbRooms({ pc: { updates } });
  rooms.warmCockpit();
  await flushAsync();
  assert.equal(rooms.updateVerified(), 0, '처음 상태 조회는 확인이 아니다');
  const failed = await rooms.refreshUpdate();
  assert.equal(failed.state, 'error');
  assert.equal(rooms.updateVerified(), 0);
  rooms.open('settings');
  await flushAsync();
  assert.equal(rooms.updateSnapshot().state, 'current', '설정은 본체의 판을 보인다');
  assert.equal(rooms.updateVerified(), 0, '설정을 열 때 읽은 옛 판은 확인으로 세지 않는다');
  rooms.close();
  await flushAsync();
  assert.equal(rooms.updateSnapshot().state, 'current', '설정을 닫아도 콕핏은 같은 판을 본다(판 하나)');
  for (const fn of [...listeners]) fn({ state: 'current', currentVersion: '0.6.2' });
  assert.ok(rooms.updateVerified() > 0, '본체의 알림은 확인을 마친 답이다');
});

/* ── GPT 6.2 4차 교차 검수 회귀 시험 ── */
test('r4 GA2: after sign-out the old update board is dropped, so signing back in reads the main process status again', async () => {
  const listeners = new Set();
  let cur = { state: 'current', currentVersion: '0.6.2' }, reads = 0;
  const updates = {
    status: async () => { reads += 1; return cur; },
    check: async () => cur,
    onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
  };
  const rooms = createOrbRooms({ pc: { updates } });
  rooms.warmCockpit();
  await flushAsync();
  assert.equal(rooms.updateSnapshot().state, 'current');
  // 로그아웃: 듣기를 떼고, 그동안 본체가 새 판을 찾는다(알림은 아무도 듣지 않는다)
  rooms.reset();
  assert.equal(listeners.size, 0);
  assert.equal(rooms.updateSnapshot(), null, '앞 판을 남기지 않는다');
  cur = { state: 'available', currentVersion: '0.6.2', latestVersion: '0.6.3' };
  rooms.warmCockpit();
  await flushAsync();
  assert.equal(reads, 2, '다시 들어오면 본체의 상태를 새로 읽는다');
  assert.equal(rooms.updateSnapshot().state, 'available');
  assert.equal(rooms.updateSnapshot().latestVersion, '0.6.3');
});

test('r4 GA2: a status read still in flight at sign-out does not block the fresh read after signing back in', async () => {
  let answer = null, reads = 0;
  const updates = {
    status: () => { reads += 1; if (reads === 1) return new Promise(r => { answer = r; }); return Promise.resolve({ state: 'available', currentVersion: '0.6.2', latestVersion: '0.6.3' }); },
    check: async () => ({ state: 'current', currentVersion: '0.6.2' }),
    onChange: () => () => {},
  };
  const rooms = createOrbRooms({ pc: { updates } });
  rooms.warmCockpit();
  await flushAsync();
  rooms.reset();
  rooms.warmCockpit();
  await flushAsync();
  assert.equal(reads, 2);
  answer({ state: 'current', currentVersion: '0.6.2' });
  await flushAsync();
  assert.equal(rooms.updateSnapshot().state, 'available', '로그아웃 전 조회의 늦은 답이 새 판을 덮지 않는다');
});

/* ── Fable 최종 검수 F2: ok:false와 함께 온 유효한 상태는 확인 실패로 덮지 않는다 ── */
test('Fable F2: an update check answering ok:false with a live state (disabled, downloading) keeps that state instead of 확인 실패', async () => {
  for (const [answer, want] of [
    [{ ok: false, state: 'disabled' }, 'disabled'],
    [{ ok: false, code: 'UPDATE_BUSY', state: 'downloading' }, 'downloading'],
  ]) {
    // 본체는 확인 뒤 상태 조회에도 같은 상태(꺼짐 · 받는 중)를 답한다
    let cur = { state: 'current', currentVersion: '0.6.2' };
    const updates = { status: async () => cur, check: async () => { cur = { state: answer.state, currentVersion: '0.6.2' }; return answer; }, onChange: () => () => {} };
    const rooms = createOrbRooms({ pc: { updates } });
    rooms.warmCockpit();
    await flushAsync();
    assert.equal(rooms.updateSnapshot().state, 'current');
    const got = await rooms.refreshUpdate();
    assert.equal(got.state, want, JSON.stringify(answer));
    assert.equal(rooms.updateSnapshot().state, want, JSON.stringify(answer) + ': 콕핏이 읽는 판도 같은 상태');
  }
});

/* ── 설정 → 업데이트의 자동 백업 엔진 업데이트(2026-12-06) ── */
const BAK = (update = {}) => ({ ok: true, available: true, engine: { installed: true, version: '0.9.0' }, feed: { state: 'available', version: '0.9.1' }, update: { available: '0.9.1', current: '0.9.0', phase: 'idle', code: null, ...update } });
function bakRooms({ update = { state: 'current', currentVersion: '0.5.37' }, backupUpdate, backupRefresh, backupRefreshing, updates: given, backup = BAK() } = {}) {
  const calls = [];
  const updates = given === null ? null : given || { status: () => { calls.push('updates.status'); return Promise.resolve(update); }, check: () => { calls.push('updates.check'); return Promise.resolve({ ...update, state: 'current' }); }, download: () => Promise.resolve(update), install: () => Promise.resolve(update) };
  let changes = 0, bk = backup;
  // getBackup: 한 번에 업데이트가 누른 때의 판과 자동 백업의 끝을 보는 지금 계정의 스냅숏(orb-face.mjs reads.backup)
  const pc = { ...(updates ? { updates } : {}), getBackup: () => bk, ...(backupUpdate ? { backupUpdate: (...a) => { calls.push('backupUpdate'); return backupUpdate(...a); } } : {}), ...(backupRefresh ? { backupRefresh: (...a) => { calls.push('backupRefresh'); return backupRefresh(...a); } } : {}), ...(backupRefreshing ? { backupRefreshing } : {}) };
  // 한 번에 업데이트의 10분 안전 시계가 시험 프로세스를 붙잡지 않게 unref한다
  const rooms = createOrbRooms({ pc, changed: () => { changes++; }, setTimer: (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; } });
  const room = (b = bk) => rooms.scene({ aside: 'settings', member: true, backup: b }).settings;
  const row = b => room(b).rows.find(r => r.key === 'update');
  const live = b => row(b).more.find(x => x[0] === 'live')[1];
  const press = act => rooms.handle({ room: 'settings', key: 'update', act, arg: '', fields: {} });
  const setBk = v => { bk = v; rooms.observeBackup(v); };
  return { rooms, calls, room, row, live, press, setBk, get changes() { return changes; } };
}
const actsOf = row => row.more.filter(x => x[0] === 'acts').flatMap(x => x[1]);
const btn = (row, act) => actsOf(row).find(a => a[1] === act);

test('settings room: the single update button runs the backup bridge once, says why it failed, and clears on success', async () => {
  const ok = bakRooms({ backupUpdate: () => Promise.resolve({ ok: true, code: null, notice: '' }) });
  ok.rooms.open('settings'); await settle();
  assert.deepEqual(btn(ok.row(), 'update-all').slice(0, 2), ['지금 업데이트', 'update-all'], 'the scene passes the backup snapshot through');
  assert.equal(ok.room().say, '새 판(자동 백업 v0.9.1)이 나왔습니다.');
  await ok.press('update-all'); await settle();
  assert.deepEqual(ok.calls.filter(c => c === 'backupUpdate'), ['backupUpdate']);
  assert.equal(ok.rooms.unifiedUpdating(), true, 'it waits for the engine to report the new version');
  assert.equal(btn(ok.row(), 'update-all'), undefined, 'no update button while it runs');
  assert.equal(ok.row().mid, '업데이트를 설치하고 있습니다');
  // 엔진이 아직 0.9.0이면(피드는 0.9.1) 끝이 아니다
  ok.setBk(BAK({ phase: 'done', current: '0.9.1', available: null }));
  assert.equal(ok.rooms.unifiedUpdating(), true, 'not done while the engine still reports the old version');
  ok.setBk(BK_DONE());
  assert.equal(ok.rooms.unifiedUpdating(), false, 'done once the engine reports it');
  assert.equal(ok.live(), '');
  const no = bakRooms({ backupUpdate: () => Promise.resolve({ ok: false, code: 'BUSY', notice: '다른 일을 마치는 중입니다.' }) });
  no.rooms.open('settings'); await settle();
  await no.press('update-all'); await settle();
  assert.equal(no.live(), '다른 일을 마치는 중입니다.');
  assert.equal(no.rooms.unifiedUpdating(), false);
  assert.equal(btn(no.row(), 'update-all')[3], '', 'the button is back on afterwards');
  const plain = bakRooms({ backupUpdate: () => Promise.reject(new Error('x')) });
  plain.rooms.open('settings'); await settle();
  await plain.press('update-all'); await settle();
  assert.equal(plain.live(), '자동 백업 업데이트를 시작하지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
  // 다리가 없으면 아무 일도 하지 않는다
  const none = bakRooms();
  none.rooms.open('settings'); await settle();
  assert.equal(await none.press('update-all'), true);
  assert.equal(none.live(), '');
  assert.equal(none.rooms.unifiedUpdating(), false);
});

test('settings room: a second press while the backup update runs is refused, a reset drops the late answer, and a closed room keeps going', async () => {
  let release;
  const h = bakRooms({ backupUpdate: () => new Promise(r => { release = r; }) });
  h.rooms.open('settings'); await settle();
  await h.press('update-all');
  await settle();
  assert.equal(btn(h.row(), 'update-check')[3], 'off', 'the check button is off while it runs');
  await h.press('update-all');
  await h.press('update-check');
  assert.deepEqual(h.calls.filter(c => c === 'backupUpdate' || c === 'updates.check'), ['backupUpdate'], 'no second call while one runs');
  release({ ok: true });
  await settle();
  assert.equal(h.live(), '');
  // 계정이 바뀌면(reset) 늦은 실패 답이 새 계정의 방에 남지 않는다
  let late;
  const r = bakRooms({ backupUpdate: () => new Promise(res => { late = res; }) });
  r.rooms.open('settings'); await settle();
  await r.press('update-all');
  await settle();
  r.rooms.reset();
  assert.equal(r.rooms.unifiedUpdating(), false, 'reset drops the run at once');
  r.rooms.open('settings'); await settle();
  late({ ok: false, notice: '앞 계정의 실패' });
  await settle();
  assert.equal(r.live(), '', 'the old account answer is dropped');
  assert.notEqual(btn(r.row(), 'update-all')[3], 'off', 'and the new room is not locked');
  // 방을 닫았다 다시 열어도 한 번에 업데이트는 이어지고, 늦은 실패는 다시 연 방에 알린다
  let later;
  const c = bakRooms({ backupUpdate: () => new Promise(res => { later = res; }) });
  c.rooms.open('settings'); await settle();
  await c.press('update-all');
  await settle();
  c.rooms.close();
  assert.equal(c.rooms.unifiedUpdating(), true, 'closing settings does not stop it');
  c.rooms.open('settings'); await settle();
  assert.equal(btn(c.row(), 'update-all'), undefined, 'the reopened room still shows it running');
  later({ ok: false, notice: '닫힌 방의 실패' });
  await settle();
  assert.equal(c.live(), '닫힌 방의 실패');
  assert.equal(c.rooms.unifiedUpdating(), false);
});

test('settings room: 「지금 확인」 also refreshes the backup feed, even when the PC updater is disabled or missing', async () => {
  const h = bakRooms({ backupRefresh: () => Promise.resolve(null) });
  h.rooms.open('settings'); await settle();
  await h.press('update-check');
  assert.ok(h.calls.includes('updates.check') && h.calls.includes('backupRefresh'), 'both are asked');
  // 백업 새로 읽기가 실패해도 PC 앱 확인은 깨지지 않는다
  const bad = bakRooms({ backupRefresh: () => Promise.reject(new Error('down')) });
  bad.rooms.open('settings'); await settle();
  await bad.press('update-check');
  assert.equal(bad.room().say !== undefined && bad.calls.includes('updates.check'), true);
  // PC 앱 업데이터가 꺼져 있어도 백업을 다시 읽고, 읽는 동안 잠근다(GA8: 실제 backupUpdate 다리를 넘겨 잠금을 검증)
  let release;
  const off = bakRooms({ update: { state: 'disabled' }, backupRefresh: () => new Promise(r => { release = r; }), backupUpdate: () => Promise.resolve({ ok: true }) });
  off.rooms.open('settings'); await settle();
  assert.ok(btn(off.row(), 'update-check'), 'the check button stays for the backup');
  const going = off.press('update-check');
  await settle();
  assert.equal(btn(off.row(), 'update-check')[3], 'off');
  await off.press('update-all');
  assert.ok(!off.calls.includes('backupUpdate'), 'blocked while update-check holds the busy lock');
  release(null);
  await going;
  assert.deepEqual(off.calls.filter(c => c === 'backupRefresh' || c === 'updates.check'), ['backupRefresh']);
  assert.notEqual(btn(off.row(), 'update-check')[3], 'off', 'unlocked afterwards');
  await off.press('update-all'); await settle();
  assert.ok(off.calls.includes('backupUpdate'), 'works once the lock lifts');
  // 업데이터 다리가 아예 없어도 같다
  const missing = bakRooms({ updates: null, backupRefresh: () => Promise.resolve(null) });
  missing.rooms.open('settings'); await settle();
  await missing.press('update-check');
  assert.deepEqual(missing.calls, ['backupRefresh']);
  // 다리가 없으면 예전처럼 아무것도 하지 않는다
  const plain = bakRooms({ update: { state: 'disabled' } });
  plain.rooms.open('settings'); await settle();
  await plain.press('update-check');
  assert.ok(!plain.calls.includes('updates.check'));
});

test('settings room (r1 GA4 · CA2 · r2 GA1): a slow backupRefresh locks every update that carries the backup, but never the PC-app-only update', async () => {
  const calls = [];
  let updateState = { state: 'current', currentVersion: '0.5.37' };
  const updates = {
    status: () => Promise.resolve(updateState),
    check: () => { calls.push('updates.check'); updateState = { state: 'available', currentVersion: '0.5.37', latestVersion: '0.5.38' }; return Promise.resolve(updateState); },
    download: () => { calls.push('updates.download'); return Promise.resolve({ state: 'downloading', currentVersion: '0.5.37', latestVersion: '0.5.38', progress: 10 }); },
    install: () => Promise.resolve({}),
    confirmInstall: () => Promise.resolve(true),
    onChange: () => () => {},
  };
  let releaseBackup;
  const h = bakRooms({
    updates,
    backupRefresh: () => { calls.push('backupRefresh'); return new Promise(r => { releaseBackup = r; }); },
    backupUpdate: () => { calls.push('backupUpdate'); return Promise.resolve({ ok: true }); },
  });
  h.rooms.open('settings'); await settle();
  await h.press('update-check');
  assert.ok(calls.includes('updates.check') && calls.includes('backupRefresh'), 'both started');
  // r2 GA1: 캐시된 옛 판(0.9.1)이 낀 「한 번에 업데이트」는 새 피드가 올 때까지 잠겨 있어야 한다
  assert.deepEqual(btn(h.row(), 'update-all').slice(0, 2), ['한 번에 업데이트', 'update-all']);
  assert.equal(btn(h.row(), 'update-all')[3], 'off', 'the combined button stays disabled until backupRefresh settles');
  await h.press('update-all'); await settle();
  assert.ok(!calls.includes('backupUpdate') && !calls.includes('updates.download'), 'update-all is refused while backupRefresh is in flight');
  // r3 GA2 · CA1: 응답 전에 설정을 닫았다 다시 열어도 잠금은 풀리지 않는다
  h.rooms.close();
  h.rooms.open('settings'); await settle();
  assert.equal(btn(h.row(), 'update-all')[3], 'off', 'stays disabled across settings close and reopen');
  await h.press('update-all'); await settle();
  assert.ok(!calls.includes('backupUpdate'), 'stays refused after reopening settings');
  releaseBackup?.(null);
  await settle();
  assert.notEqual(btn(h.row(), 'update-all')[3], 'off', 'unlocks once backupRefresh settles');
  await h.press('update-all'); await settle();
  assert.ok(calls.includes('backupUpdate') && calls.includes('updates.download'), 'both start together after backupRefresh settles');
  // PC 앱만 새 판이면 느린 백업 피드가 PC 앱 업데이트를 막지 않는다(r1 GA4)
  let releaseApp;
  const app = bakRooms({ updates, backup: BAK({ available: null }), backupRefresh: () => { calls.push('appRefresh'); return new Promise(r => { releaseApp = r; }); }, backupUpdate: () => { calls.push('appOnlyBackup'); return Promise.resolve({ ok: true }); } });
  app.setBk({ ...BAK({ available: null }), feed: { state: 'available', version: '0.9.0' } });
  app.rooms.open('settings'); await settle();
  const before = calls.filter(c => c === 'updates.download').length;
  await app.press('update-check');
  assert.equal(btn(app.row(), 'update-all')[0], '지금 업데이트');
  assert.equal(btn(app.row(), 'update-all')[3], '', 'PC app update stays enabled while backupRefresh is still pending');
  await app.press('update-all'); await settle();
  assert.equal(calls.filter(c => c === 'updates.download').length, before + 1, 'PC app download still works immediately');
  assert.ok(!calls.includes('appOnlyBackup'), 'and the backup is not touched');
  releaseApp?.(null);
  // 계정 전환(reset) 시 진행 중이던 잠금은 즉시 초기화된다(단독 폴백)
  let releaseOther;
  const r = bakRooms({
    updates,
    backupRefresh: () => new Promise(res => { releaseOther = res; }),
    backupUpdate: () => { calls.push('afterResetUpdate'); return Promise.resolve({ ok: true }); },
  });
  r.rooms.open('settings'); await settle();
  await r.press('update-check');
  r.rooms.reset();
  r.rooms.open('settings'); await settle();
  await r.press('update-all'); await settle();
  assert.ok(calls.includes('afterResetUpdate'), 'reset clears local fallback lock for the next account');
  releaseOther?.(null);
  // r4 GA1 · GA2: 주입된 backupRefreshing을 진실 원천으로 쓰면 reset() 뒤에도 주입 값이 참이면 잠금을 유지한다
  let externalLock = false;
  let releaseInjected;
  const inj = bakRooms({
    updates,
    backupRefresh: () => { externalLock = true; return new Promise(res => { releaseInjected = () => { externalLock = false; res(null); }; }); },
    backupRefreshing: () => externalLock,
    backupUpdate: () => { calls.push('injectedUpdate'); return Promise.resolve({ ok: true }); },
  });
  inj.rooms.open('settings'); await settle();
  await inj.press('update-check');
  inj.rooms.reset();
  inj.rooms.open('settings'); await settle();
  assert.equal(btn(inj.row(), 'update-all')[3], 'off', 'injected source-of-truth stays locked across rooms.reset');
  await inj.press('update-all'); await settle();
  assert.ok(!calls.includes('injectedUpdate'), 'blocked while injected backupRefreshing is true');
  releaseInjected();
  await settle();
  assert.notEqual(btn(inj.row(), 'update-all')[3], 'off', 'unlocks when injected source-of-truth clears');
  await inj.press('update-all'); await settle();
  assert.ok(calls.includes('injectedUpdate'));
});

/* ── 한 번에 업데이트(2026-12-07): PC 앱과 자동 백업을 한 단추로, 설정 방을 닫아도 이어서 ── */
const APP_NEW = { state: 'available', currentVersion: '0.5.37', latestVersion: '0.5.38' };
const BK_CUR = () => ({ ...BAK({ available: null }), feed: { state: 'available', version: '0.9.0' } });
const BK_RUN = () => BAK({ phase: 'running' });
const BK_DONE = () => ({ ...BAK({ phase: 'done', current: '0.9.1', available: null }), engine: { installed: true, version: '0.9.1' } });
// Windows 설치기가 엔진을 .old로 바꾸는 사이의 판: 엔진이 잠시 없다고 읽힌다
const BK_GONE = () => ({ ok: true, available: true, engine: { installed: false, version: null }, feed: { state: 'available', version: '0.9.1' }, update: { available: '0.9.1', current: '0.9.0', phase: 'idle', code: null } });
function uniRooms({ app = APP_NEW, bk = BAK(), platform = 'win32', confirm = true, bkResult = () => Promise.resolve({ ok: true }), download = null, refreshing = null, now = () => NOW, readBackup = null } = {}) {
  const calls = [], listeners = new Set(), timers = [];
  let appState = { ...app }, bkState = bk, confirmAnswer = confirm;
  const emit = patch => { appState = { ...appState, ...patch }; for (const fn of [...listeners]) fn({ ...appState }); };
  const updates = {
    status: () => Promise.resolve({ ...appState }),
    check: () => { calls.push('check'); return Promise.resolve({ ...appState }); },
    download: () => { calls.push('download'); if (download) return download(emit); emit({ state: 'downloading', progress: 10 }); return Promise.resolve({ ...appState }); },
    install: () => { calls.push('install'); emit({ state: 'opening' }); return Promise.resolve({ ...appState }); },
    confirmInstall: () => { calls.push('confirmInstall'); return Promise.resolve(confirmAnswer); },
    onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
  };
  const pc = { updates, environment: () => ({ platform, version: '0.5.37' }), backupUpdate: () => { calls.push('backupUpdate'); return bkResult(); }, getBackup: () => bkState, ...(refreshing ? { backupRefreshing: refreshing } : {}), ...(readBackup ? { readBackup: () => { calls.push('readBackup'); return readBackup(); } } : {}) };
  const setTimer = (fn, ms) => { const t = { fn, ms, cleared: false }; timers.push(t); return t; };
  const clearTimer = t => { if (t) t.cleared = true; };
  const rooms = createOrbRooms({ pc, changed: () => {}, setTimer, clearTimer, now });
  const setBk = v => { bkState = v; rooms.observeBackup(v); };
  const row = () => rooms.scene({ aside: 'settings', member: true, backup: bkState }).settings.rows.find(r => r.key === 'update');
  const say = () => row().more.find(x => x[0] === 'say')[1];
  const live = () => row().more.find(x => x[0] === 'live')[1];
  const press = act => rooms.handle({ room: 'settings', key: 'update', act, arg: '', fields: {} });
  const fire = ms => { for (const t of timers.filter(x => x.ms === ms && !x.cleared)) { t.cleared = true; t.fn(); } };
  return { rooms, calls, emit, setBk, row, say, live, press, fire, timers, listeners, setConfirm: v => { confirmAnswer = v; }, get app() { return appState; } };
}

test('한 번에 업데이트 (both): the PC app download and the backup install start together, then confirmInstall → install once both finish', async () => {
  const h = uniRooms();
  h.rooms.open('settings'); await settle();
  assert.deepEqual(btn(h.row(), 'update-all').slice(0, 2), ['한 번에 업데이트', 'update-all']);
  await h.press('update-all'); await settle();
  assert.deepEqual(h.calls.filter(c => ['backupUpdate', 'download'].includes(c)).sort(), ['backupUpdate', 'download'], 'both started at once');
  assert.equal(h.rooms.unifiedUpdating(), true);
  assert.equal(h.say(), '자동 백업(v0.9.1)을 설치하면서 솔리오(v0.5.38)를 받고 있습니다(10%). Windows 확인 창이 뜨면 「예」를 눌러 주세요.');
  h.setBk(BK_RUN());
  h.emit({ state: 'ready', progress: 100 }); await settle();
  assert.ok(!h.calls.includes('confirmInstall'), 'waits for the backup before closing the app');
  assert.equal(h.say(), '솔리오(v0.5.38) 준비를 마쳤습니다. 자동 백업(v0.9.1) 설치가 끝나면 바로 솔리오를 업데이트하고 다시 엽니다.');
  h.setBk(BK_DONE()); await settle();
  assert.deepEqual(h.calls.filter(c => ['confirmInstall', 'install'].includes(c)), ['confirmInstall', 'install'], 'drafts are checked, then the app installs');
  assert.equal(h.app.state, 'opening');
  assert.equal(h.say(), '솔리오 업데이트를 시작합니다. 앱이 잠시 닫힌 뒤 최신 판으로 다시 열립니다.');
  // 백업이 먼저 끝나고 PC 앱을 받는 중이면 그 사실을 말한다
  const b = uniRooms();
  b.rooms.open('settings'); await settle();
  await b.press('update-all'); await settle();
  b.setBk(BK_DONE()); await settle();
  b.emit({ state: 'downloading', progress: 55 });
  assert.equal(b.say(), '자동 백업을 최신 판으로 올렸습니다. 솔리오(v0.5.38)를 다 받으면 자동으로 설치하고 다시 엽니다(55%).');
  assert.ok(!b.calls.includes('confirmInstall'));
  b.emit({ state: 'ready', progress: 100 }); await settle();
  assert.deepEqual(b.calls.filter(c => ['confirmInstall', 'install'].includes(c)), ['confirmInstall', 'install']);
});

test('한 번에 업데이트 (both): a transient installed:false while Windows swaps the engine (.old) is neither done nor failed', async () => {
  const h = uniRooms();
  h.rooms.open('settings'); await settle();
  await h.press('update-all'); await settle();
  h.emit({ state: 'ready' }); await settle();
  h.setBk(BK_RUN());
  h.setBk(BK_GONE()); await settle();
  assert.equal(h.rooms.unifiedUpdating(), true, 'still waiting');
  assert.ok(!h.calls.includes('confirmInstall'), 'not taken as done');
  assert.equal(h.live(), '', 'not taken as a failure');
  h.setBk(BK_GONE()); await settle();
  // 설치기가 끝나 새 엔진이 다시 읽히면(phase가 idle로 남아도 판이 새것이면) 끝이다
  h.setBk({ ...BAK({ phase: 'idle', available: '0.9.1' }), engine: { installed: true, version: '0.9.1' } }); await settle();
  assert.deepEqual(h.calls.filter(c => ['confirmInstall', 'install'].includes(c)), ['confirmInstall', 'install']);
});

test('한 번에 업데이트 (both): a refused Windows check or a running backup never closes the app and offers recovery', async () => {
  // 본체는 설치를 시작했지만 Windows 확인을 거절해 error로 끝난 때
  const h = uniRooms();
  h.rooms.open('settings'); await settle();
  await h.press('update-all'); await settle();
  h.setBk(BK_RUN());
  h.setBk(BAK({ phase: 'error', code: 'UPDATE_START' })); await settle();
  assert.equal(h.rooms.unifiedUpdating(), true, 'waits for the app download too');
  h.emit({ state: 'ready' }); await settle();
  assert.equal(h.rooms.unifiedUpdating(), false);
  assert.ok(!h.calls.includes('confirmInstall') && !h.calls.includes('install'), 'the app is not closed');
  assert.equal(h.say(), 'Windows 관리자 확인을 받지 못해 자동 백업은 보류했습니다. 「다시 함께 업데이트」를 누르거나, 솔리오만 먼저 설치할 수 있습니다.');
  assert.deepEqual(actsOf(h.row()).map(a => [a[0], a[1]]), [['지금 확인', 'update-check'], ['다시 함께 업데이트', 'update-all'], ['솔리오만 먼저 설치', 'update-install']]);
  // 「솔리오만 먼저 설치」는 쓰던 글 확인 뒤 설치한다
  await h.press('update-install'); await settle();
  assert.deepEqual(h.calls.filter(c => ['confirmInstall', 'install'].includes(c)), ['confirmInstall', 'install']);
  // 백업이 돌고 있어 본체가 바로 거절한 때(RUN_ACTIVE)도 앱을 끄지 않고 그 까닭을 알린다
  const r = uniRooms({ bkResult: () => Promise.resolve({ ok: false, code: 'RUN_ACTIVE', notice: '지금 백업이 돌고 있습니다. 끝난 뒤 다시 눌러 주세요.' }) });
  r.rooms.open('settings'); await settle();
  await r.press('update-all'); await settle();
  r.emit({ state: 'ready' }); await settle();
  assert.equal(r.rooms.unifiedUpdating(), false);
  assert.ok(!r.calls.includes('install') && !r.calls.includes('confirmInstall'));
  assert.equal(r.live(), '지금 백업이 돌고 있습니다. 끝난 뒤 다시 눌러 주세요.');
  // 다시 누른 때 앞 실패(error)가 남은 판이 먼저 와도 이번 실패로 보지 않는다
  const again = uniRooms({ app: { ...APP_NEW, state: 'ready' }, bk: BAK({ phase: 'error', code: 'UPDATE_START' }) });
  again.rooms.open('settings'); await settle();
  assert.equal(btn(again.row(), 'update-all')[0], '다시 함께 업데이트');
  await again.press('update-all'); await settle();
  again.setBk(BAK({ phase: 'error', code: 'UPDATE_START' })); await settle();
  assert.equal(again.rooms.unifiedUpdating(), true, 'the stale error does not end the retry');
  again.setBk(BK_RUN()); again.setBk(BK_DONE()); await settle();
  assert.deepEqual(again.calls.filter(c => ['confirmInstall', 'install'].includes(c)), ['confirmInstall', 'install']);
  assert.ok(!again.calls.includes('download'), 'a ready app is not downloaded again');
});

test('한 번에 업데이트 (both): the backup done but the app download failed says so and does not install', async () => {
  const h = uniRooms({ download: emit => { emit({ state: 'downloading', progress: 5 }); return Promise.resolve({ ok: false, code: 'UPDATE_NETWORK_FAILED' }); } });
  h.rooms.open('settings'); await settle();
  await h.press('update-all'); await settle();
  h.setBk(BK_DONE()); await settle();
  assert.equal(h.rooms.unifiedUpdating(), false);
  assert.equal(h.live(), '자동 백업은 최신 판으로 올렸지만 솔리오 설치 파일을 받지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  assert.ok(!h.calls.includes('install'));
});

test('한 번에 업데이트 (both): closing settings and opening it again keeps the run and still chains the install', async () => {
  const h = uniRooms();
  h.rooms.open('settings'); await settle();
  await h.press('update-all'); await settle();
  h.rooms.close();
  assert.equal(h.rooms.unifiedUpdating(), true);
  assert.ok(h.listeners.size >= 1, 'something still listens to the PC app updater while settings is closed');
  h.emit({ state: 'ready' }); await settle();
  h.rooms.open('settings'); await settle();
  assert.equal(h.say(), '솔리오(v0.5.38) 준비를 마쳤습니다. 자동 백업(v0.9.1) 설치가 끝나면 바로 솔리오를 업데이트하고 다시 엽니다.');
  assert.equal(h.row().mid, '솔리오와 자동 백업을 함께 업데이트하고 있습니다');
  h.rooms.close();
  h.setBk(BK_RUN()); h.setBk(BK_DONE()); await settle();
  assert.deepEqual(h.calls.filter(c => ['confirmInstall', 'install'].includes(c)), ['confirmInstall', 'install'], 'the install chains even with settings closed');
  // 쓰던 글 확인에서 돌아가면 함께 업데이트를 풀고 이어서 하라고 알린다
  const d = uniRooms({ confirm: false });
  d.rooms.open('settings'); await settle();
  await d.press('update-all'); await settle();
  d.emit({ state: 'ready' }); d.setBk(BK_DONE()); await settle();
  assert.equal(d.rooms.unifiedUpdating(), false);
  assert.ok(!d.calls.includes('install'));
  assert.equal(d.live(), '자동 백업은 최신 판으로 올렸습니다. 쓰던 글을 저장한 뒤 솔리오 설치를 이어서 진행해 주세요.');
});

test('한 번에 업데이트 (both): accountChanged or reset cancels at once, so the old account never installs in the new one', async () => {
  for (const how of ['accountChanged', 'reset']) {
    const h = uniRooms();
    h.rooms.open('settings'); await settle();
    await h.press('update-all'); await settle();
    const timer = h.timers.find(t => t.ms === UNIFIED_BK_TIMEOUT_MS);
    assert.ok(timer, how + ': a 10 minute safety timer runs');
    h.rooms[how]();
    assert.equal(h.rooms.unifiedUpdating(), false, how);
    assert.equal(timer.cleared, true, how + ': the timer is cleared');
    h.emit({ state: 'ready' }); h.setBk(BK_RUN()); h.setBk(BK_DONE()); await settle();
    assert.ok(!h.calls.includes('confirmInstall') && !h.calls.includes('install'), how + ': nothing installs afterwards');
  }
});

test('한 번에 업데이트 (backup): the 10 minute safety timer frees the row and says the end was not confirmed', async () => {
  const h = uniRooms({ app: { state: 'current', currentVersion: '0.5.37' } });
  h.rooms.open('settings'); await settle();
  assert.equal(btn(h.row(), 'update-all')[0], '지금 업데이트');
  await h.press('update-all'); await settle();
  assert.deepEqual(h.calls.filter(c => c === 'backupUpdate' || c === 'download'), ['backupUpdate'], 'only the backup');
  h.fire(UNIFIED_BK_TIMEOUT_MS); await settle();
  assert.equal(h.rooms.unifiedUpdating(), false);
  assert.equal(h.live(), '자동 백업 설치 완료를 확인하지 못했습니다. 잠시 뒤 다시 확인해 주세요.');
});

test('한 번에 업데이트 (app, Windows): one click downloads, checks drafts and installs; a cancelled draft check says what to do', async () => {
  const h = uniRooms({ bk: BK_CUR() });
  h.rooms.open('settings'); await settle();
  assert.deepEqual(btn(h.row(), 'update-all').slice(0, 2), ['지금 업데이트', 'update-all']);
  await h.press('update-all'); await settle();
  assert.deepEqual(h.calls.filter(c => c === 'download' || c === 'backupUpdate'), ['download'], 'the backup is not touched');
  assert.equal(h.say(), '새 판(v0.5.38)을 받고 있습니다(10%). 다 받으면 쓰던 글을 확인한 뒤 자동으로 바꾸고 다시 엽니다.');
  h.emit({ state: 'ready' }); await settle();
  assert.deepEqual(h.calls.filter(c => ['download', 'confirmInstall', 'install'].includes(c)), ['download', 'confirmInstall', 'install']);
  // 받아 둔 판이면 바로 확인하고 설치한다(「앱 끄고 설치」)
  const ready = uniRooms({ app: { ...APP_NEW, state: 'ready' }, bk: BK_CUR() });
  ready.rooms.open('settings'); await settle();
  assert.equal(btn(ready.row(), 'update-all')[0], '앱 끄고 설치');
  await ready.press('update-all'); await settle();
  assert.deepEqual(ready.calls.filter(c => ['download', 'confirmInstall', 'install'].includes(c)), ['confirmInstall', 'install']);
  // 쓰던 글 확인에서 돌아가면 설치하지 않고 알린다
  const d = uniRooms({ bk: BK_CUR(), confirm: false });
  d.rooms.open('settings'); await settle();
  await d.press('update-all'); await settle();
  d.emit({ state: 'ready' }); await settle();
  assert.ok(!d.calls.includes('install'));
  assert.equal(d.rooms.unifiedUpdating(), false);
  assert.equal(d.live(), '쓰던 글을 저장한 뒤 다시 설치해 주세요.');
  assert.equal(btn(d.row(), 'update-all')[0], '앱 끄고 설치', 'the install button is back');
});

test('한 번에 업데이트 (app, macOS): it only downloads, then offers 설치 파일 열기', async () => {
  const h = uniRooms({ platform: 'darwin', bk: null });
  h.rooms.open('settings'); await settle();
  assert.deepEqual(btn(h.row(), 'update-all').slice(0, 2), ['지금 받기', 'update-all']);
  await h.press('update-all'); await settle();
  h.emit({ state: 'ready' }); await settle();
  assert.deepEqual(h.calls.filter(c => ['download', 'confirmInstall', 'install', 'backupUpdate'].includes(c)), ['download']);
  assert.equal(h.rooms.unifiedUpdating(), false);
  assert.deepEqual(btn(h.row(), 'update-install').slice(0, 2), ['설치 파일 열기', 'update-install']);
});

test('한 번에 업데이트: while the backup feed is refreshing, both and backup-only are refused but PC-app-only goes', async () => {
  const both = uniRooms({ refreshing: () => true });
  both.rooms.open('settings'); await settle();
  assert.equal(btn(both.row(), 'update-all')[3], 'off');
  await both.press('update-all'); await settle();
  assert.deepEqual(both.calls.filter(c => c === 'download' || c === 'backupUpdate'), []);
  assert.equal(both.rooms.unifiedUpdating(), false);
  const bko = uniRooms({ app: { state: 'current', currentVersion: '0.5.37' }, refreshing: () => true });
  bko.rooms.open('settings'); await settle();
  assert.equal(btn(bko.row(), 'update-all')[3], 'off');
  await bko.press('update-all'); await settle();
  assert.ok(!bko.calls.includes('backupUpdate'));
  const app = uniRooms({ bk: BK_CUR(), refreshing: () => true });
  app.rooms.open('settings'); await settle();
  assert.equal(btn(app.row(), 'update-all')[3], '');
  await app.press('update-all'); await settle();
  assert.ok(app.calls.includes('download') && !app.calls.includes('backupUpdate'));
});

test('한 번에 업데이트 (경계 · 카본 A4 · A5 · A6 · A7): auto-ready backup runs, idle/download-false failures settle cleanly with recovery, and 15s same-error retry settles', async () => {
  // A4: Windows automatic ready still allows update-all to update backup first
  const auto = uniRooms({ app: { ...APP_NEW, state: 'ready', automatic: true } });
  auto.rooms.open('settings'); await settle();
  assert.equal(btn(auto.row(), 'update-all')[0], '자동 백업 먼저 업데이트');
  await auto.press('update-all'); await settle();
  assert.equal(auto.rooms.unifiedMode(), 'backup');
  assert.ok(auto.calls.includes('backupUpdate') && !auto.calls.includes('download'));
  auto.setBk(BK_DONE()); await settle();
  assert.equal(auto.rooms.unifiedUpdating(), false);
  // A5: backup falling back from running -> idle with fresh still set shows note and recovery buttons
  const idleFail = uniRooms({ app: { ...APP_NEW, state: 'ready' } });
  idleFail.rooms.open('settings'); await settle();
  await idleFail.press('update-all'); await settle();
  idleFail.setBk(BK_RUN());
  idleFail.setBk(BAK({ phase: 'idle', available: '0.9.1' })); await settle();
  assert.equal(idleFail.rooms.unifiedUpdating(), false);
  assert.equal(idleFail.live(), '자동 백업 업데이트를 마치지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
  assert.deepEqual(actsOf(idleFail.row()).map(a => [a[0], a[1]]), [['지금 확인', 'update-check'], ['다시 함께 업데이트', 'update-all'], ['솔리오만 먼저 설치', 'update-install']]);
  // A6 · v3 A3: u.download() returning { ok: false, state: 'available' } settles immediately AND leaves a visible failure notice
  const dlFail = uniRooms({ bk: BK_CUR(), download: () => Promise.resolve({ ok: false, state: 'available', currentVersion: '0.5.37', latestVersion: '0.5.38', code: 'UPDATE_BUSY' }) });
  dlFail.rooms.open('settings'); await settle();
  await dlFail.press('update-all'); await settle();
  assert.equal(dlFail.rooms.unifiedUpdating(), false, 'ok:false with state=available must not hang');
  assert.equal(dlFail.live(), UNIFIED_SAY.appOnlyFailed, 'v3 A3: non-error download failure still shows failure notice');
  // v3 A4: when backup fails immediately during both, unified exposes bkFailed=true and unifiedMode() narrows to app while Solio downloads
  const bkFailBoth = uniRooms({ bkResult: () => Promise.resolve({ ok: false, notice: '지금 백업이 돌고 있습니다.' }), download: () => Promise.resolve({ state: 'downloading', progress: 30, currentVersion: '0.5.37', latestVersion: '0.5.38' }) });
  bkFailBoth.rooms.open('settings'); await settle();
  await bkFailBoth.press('update-all'); await settle();
  assert.equal(bkFailBoth.rooms.unifiedUpdating(), true);
  assert.equal(bkFailBoth.rooms.unifiedMode(), 'app', 'v3 A4: unifiedMode reflects only Solio still running');
  const dlSay = bkFailBoth.row().more.find(x => x[0] === 'say')[1];
  assert.ok(!dlSay.includes('Windows 확인 창') && dlSay.includes('솔리오(v0.5.38)를 받고 있습니다(30%)'), dlSay);
  // A7: retry failing with a new error code or after 15s grace settles without 10-minute hang
  let clock = 1000;
  const retry = uniRooms({ app: { ...APP_NEW, state: 'ready' }, bk: BAK({ phase: 'error', code: 'UPDATE_START' }), now: () => clock });
  retry.rooms.open('settings'); await settle();
  await retry.press('update-all'); await settle();
  clock += 16000;
  retry.setBk(BAK({ phase: 'error', code: 'UPDATE_START' })); await settle();
  assert.equal(retry.rooms.unifiedUpdating(), false, 'same error code after 15s grace settles retry');
  assert.ok(!retry.calls.includes('install'));
  const cur = uniRooms({ bk: BK_CUR() });
  cur.rooms.open('settings'); await settle();
  await cur.press('update-all'); await settle();
  cur.emit({ state: 'current', currentVersion: '0.5.38' }); await settle();
  assert.equal(cur.rooms.unifiedUpdating(), false, 'app turning current settles unified state cleanly');
  assert.ok(!cur.calls.includes('install'));
  // v4 A2 · Fable E: checking state refuses update-all so backup-only does not bypass app check
  const chk = uniRooms({ app: { state: 'checking', currentVersion: '0.5.37' }, bk: BAK() });
  chk.rooms.open('settings'); await settle();
  await chk.press('update-all'); await settle();
  assert.equal(chk.rooms.unifiedUpdating(), false);
  assert.deepEqual(chk.calls.filter(c => c === 'backupUpdate'), []);
  // Fable I: bkWorking blocks update-install so the app never closes mid-backup swap
  const bkRun = uniRooms({ app: { ...APP_NEW, state: 'ready' }, bk: BK_RUN() });
  bkRun.rooms.open('settings'); await settle();
  await bkRun.press('update-install'); await settle();
  assert.ok(!bkRun.calls.includes('install') && !bkRun.calls.includes('confirmInstall'));
  // v4 A4: when app download fails first during both, unifiedMode narrows to backup until backup finishes
  const appFailFirst = uniRooms({ download: () => Promise.resolve({ ok: false, state: 'error', code: 'UPDATE_NETWORK_FAILED' }) });
  appFailFirst.rooms.open('settings'); await settle();
  await appFailFirst.press('update-all'); await settle();
  assert.equal(appFailFirst.rooms.unifiedUpdating(), true);
  assert.equal(appFailFirst.rooms.unifiedMode(), 'backup');
  assert.match(appFailFirst.say(), /솔리오 설치 파일을 받지 못했습니다\. 먼저 진행 중인 자동 백업/);
  // Fable G: both failing sets bothFailed notice cleanly when bkNote is absent
  const bothFail = uniRooms({ download: () => Promise.resolve({ ok: false, state: 'error', code: 'UPDATE_NETWORK_FAILED' }) });
  bothFail.rooms.open('settings'); await settle();
  await bothFail.press('update-all'); await settle();
  bothFail.setBk(BAK({ phase: 'error', code: 'UPDATE_FAILED' })); await settle();
  assert.equal(bothFail.rooms.unifiedUpdating(), false);
  assert.equal(bothFail.live(), UNIFIED_SAY.bothFailed);
});

/* ── Fable solio-unified-update-v4-20261207 F2: 창을 숨긴 동안 끝난 자동 백업을 10분 시계가 실패로 보지 않는다 ── */
test('F2: when the 10 minute timer fires, one forced backup read that shows the new version finishes the run instead of a timeout', async () => {
  // both: 솔리오를 다 받은 뒤 시계가 돌면 강제 읽기의 완료 판으로 솔리오 설치까지 잇는다
  const both = uniRooms({ readBackup: () => Promise.resolve(BK_DONE()) });
  both.rooms.open('settings'); await settle();
  await both.press('update-all'); await settle();
  both.emit({ state: 'ready' }); await settle();
  assert.ok(!both.calls.includes('readBackup'), 'nothing is read before the timer');
  both.fire(UNIFIED_BK_TIMEOUT_MS); await settle();
  assert.deepEqual(both.calls.filter(c => c === 'readBackup'), ['readBackup'], 'read once');
  assert.deepEqual(both.calls.filter(c => ['confirmInstall', 'install'].includes(c)), ['confirmInstall', 'install'], 'goes on to install Solio');
  assert.notEqual(both.live(), UNIFIED_SAY.bkTimeout);
  // backup: 완료 판이면 빈 알림으로 끝낸다
  const bk = uniRooms({ app: { state: 'current', currentVersion: '0.5.37' }, readBackup: () => Promise.resolve(BK_DONE()) });
  bk.rooms.open('settings'); await settle();
  await bk.press('update-all'); await settle();
  bk.fire(UNIFIED_BK_TIMEOUT_MS); await settle();
  assert.equal(bk.rooms.unifiedUpdating(), false);
  assert.equal(bk.live(), '');
});

test('F2: a forced read that is still running or installing, empty, refused or throwing ends in the timeout notice as before', async () => {
  const answers = {
    running: () => Promise.resolve(BK_RUN()),
    installing: () => Promise.resolve(BAK({ phase: 'installing' })),
    null: () => Promise.resolve(null),
    refused: () => Promise.resolve({ ok: false }),
    throws: () => Promise.reject(new Error('read failed')),
    sync: () => { throw new Error('sync throw'); },
  };
  for (const [how, readBackup] of Object.entries(answers)) {
    const h = uniRooms({ app: { state: 'current', currentVersion: '0.5.37' }, readBackup });
    h.rooms.open('settings'); await settle();
    await h.press('update-all'); await settle();
    h.fire(UNIFIED_BK_TIMEOUT_MS); await settle();
    assert.deepEqual(h.calls.filter(c => c === 'readBackup'), ['readBackup'], how);
    assert.equal(h.rooms.unifiedUpdating(), false, how);
    assert.equal(h.live(), UNIFIED_SAY.bkTimeout, how);
  }
  // both에서도 같다. 자동 백업이 실패했으므로 솔리오를 끄지 않는다
  const b = uniRooms({ readBackup: () => Promise.resolve(BK_RUN()) });
  b.rooms.open('settings'); await settle();
  await b.press('update-all'); await settle();
  b.emit({ state: 'ready' }); await settle();
  b.fire(UNIFIED_BK_TIMEOUT_MS); await settle();
  assert.equal(b.rooms.unifiedUpdating(), false);
  assert.ok(!b.calls.includes('install') && !b.calls.includes('confirmInstall'));
  assert.equal(b.live(), UNIFIED_SAY.bkTimeout);
});

test('F2: a forced read answered after accountChanged or reset is dropped', async () => {
  for (const how of ['accountChanged', 'reset']) {
    let answer;
    const h = uniRooms({ readBackup: () => new Promise(r => { answer = r; }) });
    h.rooms.open('settings'); await settle();
    await h.press('update-all'); await settle();
    h.emit({ state: 'ready' }); await settle();
    h.fire(UNIFIED_BK_TIMEOUT_MS); await settle();
    assert.equal(typeof answer, 'function', how + ': the read is waiting');
    h.rooms[how]();
    answer(BK_DONE()); await settle();
    assert.equal(h.rooms.unifiedUpdating(), false, how);
    assert.ok(!h.calls.includes('confirmInstall') && !h.calls.includes('install'), how + ': nothing installs');
    if (how === 'reset') { h.rooms.open('settings'); await settle(); }
    assert.equal(h.live(), '', how + ': no timeout notice either');
  }
});

/* ── Fable solio-unified-update-v4-20261207 F3: 설정 방을 닫은 동안 끝난 통합 업데이트의 안내 글을 다시 열어도 본다 ── */
test('F3: a unified update that fails while settings is closed keeps its notice on reopen until the next check or update', async () => {
  // app: 받기가 available을 돌려줘 실패로 끝난 때(appOnlyFailed)
  let release;
  const a = uniRooms({ bk: BK_CUR(), download: () => new Promise(r => { release = () => r({ ...APP_NEW }); }) });
  a.rooms.open('settings'); await settle();
  await a.press('update-all'); await settle();
  a.rooms.close();
  release(); await settle();
  assert.equal(a.rooms.unifiedUpdating(), false);
  a.rooms.open('settings'); await settle();
  assert.equal(a.live(), UNIFIED_SAY.appOnlyFailed, 'the notice is back on reopen');
  a.rooms.close(); a.rooms.open('settings'); await settle();
  assert.equal(a.live(), UNIFIED_SAY.appOnlyFailed, 'and stays across another close and open');
  await a.press('update-check'); await settle();
  a.rooms.close(); a.rooms.open('settings'); await settle();
  assert.equal(a.live(), '', 'update-check clears it');

  // both: 10분 시계로 자동 백업 완료를 확인하지 못한 때(bkTimeout). 다음 「솔리오만 먼저 설치」가 지운다
  const t = uniRooms();
  t.rooms.open('settings'); await settle();
  await t.press('update-all'); await settle();
  t.rooms.close();
  t.emit({ state: 'ready' }); await settle();
  t.fire(UNIFIED_BK_TIMEOUT_MS); await settle();
  assert.equal(t.rooms.unifiedUpdating(), false);
  t.rooms.open('settings'); await settle();
  assert.equal(t.live(), UNIFIED_SAY.bkTimeout);
  t.rooms.close(); t.rooms.open('settings'); await settle();
  assert.equal(t.live(), UNIFIED_SAY.bkTimeout);
  await t.press('update-install'); await settle();
  assert.ok(t.calls.includes('install'));
  t.rooms.close(); t.rooms.open('settings'); await settle();
  assert.notEqual(t.live(), UNIFIED_SAY.bkTimeout, 'update-install clears it');

  // both: 자동 백업은 끝났지만 솔리오를 받지 못한 때(appFailed). 다음 한 번에 업데이트가 지운다
  let fail;
  const f = uniRooms({ download: () => new Promise(r => { fail = () => r({ ok: false, code: 'UPDATE_NETWORK_FAILED' }); }) });
  f.rooms.open('settings'); await settle();
  await f.press('update-all'); await settle();
  f.rooms.close();
  f.setBk(BK_DONE()); fail(); await settle();
  assert.equal(f.rooms.unifiedUpdating(), false);
  f.rooms.open('settings'); await settle();
  assert.equal(f.live(), UNIFIED_SAY.appFailed);
  f.rooms.close(); f.rooms.open('settings'); await settle();
  assert.equal(f.live(), UNIFIED_SAY.appFailed);
  await f.press('update-all'); await settle();
  f.rooms.close(); f.rooms.open('settings'); await settle();
  assert.notEqual(f.live(), UNIFIED_SAY.appFailed, 'update-all clears it');
});

test('F3: update-download and backup-engine-update also clear a kept notice', async () => {
  // update-download: 한 번에 업데이트가 실패로 끝난 뒤 솔리오만 따로 받는다
  let release;
  const d = uniRooms({ bk: BK_CUR(), download: () => new Promise(r => { release = () => r({ ...APP_NEW }); }) });
  d.rooms.open('settings'); await settle();
  await d.press('update-all'); await settle();
  d.rooms.close(); release(); await settle();
  d.rooms.open('settings'); await settle();
  assert.equal(d.live(), UNIFIED_SAY.appOnlyFailed);
  const pressed = d.press('update-download');
  assert.equal(d.live(), '', 'cleared as soon as the download starts');
  release(); await pressed; await settle();
  d.rooms.close(); d.rooms.open('settings'); await settle();
  assert.notEqual(d.live(), UNIFIED_SAY.appOnlyFailed, 'update-download clears it');
  // backup-engine-update: 자동 백업만 따로 올린다
  const b = uniRooms({ app: { state: 'current', currentVersion: '0.5.37' } });
  b.rooms.open('settings'); await settle();
  await b.press('update-all'); await settle();
  b.rooms.close();
  b.fire(UNIFIED_BK_TIMEOUT_MS); await settle();
  b.rooms.open('settings'); await settle();
  assert.equal(b.live(), UNIFIED_SAY.bkTimeout);
  await b.press('backup-engine-update'); await settle();
  b.rooms.close(); b.rooms.open('settings'); await settle();
  assert.equal(b.live(), '', 'backup-engine-update clears it');
});

test('F3: accountChanged and reset drop both the shown update notice and the kept one', async () => {
  for (const how of ['accountChanged', 'reset']) {
    const h = uniRooms({ app: { state: 'current', currentVersion: '0.5.37' } });
    h.rooms.open('settings'); await settle();
    await h.press('update-all'); await settle();
    h.fire(UNIFIED_BK_TIMEOUT_MS); await settle();
    assert.equal(h.live(), UNIFIED_SAY.bkTimeout, how);
    h.rooms[how]();
    if (how === 'accountChanged') assert.equal(h.live(), '', how + ': the open room loses it');
    h.rooms.close(); h.rooms.open('settings'); await settle();
    assert.equal(h.live(), '', how + ': and it does not come back on reopen');
  }
});

/* ── Fable 최종 검수 P2-1: 남겨 둔 안내의 원인이 저절로 풀리면 안내도 거둔다 ── */
test('P2-1: a kept bkTimeout notice goes away when the backup install finishes late, open or closed', async () => {
  // both, 설정 방이 열린 채: 늦은 완료 판이 오면 바로 지운다
  const t = uniRooms();
  t.rooms.open('settings'); await settle();
  await t.press('update-all'); await settle();
  t.emit({ state: 'ready' }); await settle();
  t.fire(UNIFIED_BK_TIMEOUT_MS); await settle();
  assert.equal(t.live(), UNIFIED_SAY.bkTimeout);
  t.setBk(BK_DONE()); await settle();
  assert.equal(t.live(), '', 'cleared in the open room');
  assert.ok(!t.say().includes('확인하지 못했'), 'say does not speak of the timeout either');
  t.rooms.close(); t.rooms.open('settings'); await settle();
  assert.equal(t.live(), '', 'and it does not come back on reopen');
  // backup, 설정 방이 닫힌 채: 다시 열면 없다
  const b = uniRooms({ app: { state: 'current', currentVersion: '0.5.37' } });
  b.rooms.open('settings'); await settle();
  await b.press('update-all'); await settle();
  b.rooms.close();
  b.fire(UNIFIED_BK_TIMEOUT_MS); await settle();
  b.setBk(BK_DONE()); await settle();
  b.rooms.open('settings'); await settle();
  assert.equal(b.live(), '');
});

test('P2-1: a kept app failure notice goes away when the app moves on by itself, but not on a later backup done', async () => {
  // app: appOnlyFailed 뒤 본체가 스스로 받아 둠(ready)
  let release;
  const a = uniRooms({ bk: BK_CUR(), download: () => new Promise(r => { release = () => r({ ...APP_NEW }); }) });
  a.rooms.open('settings'); await settle();
  await a.press('update-all'); await settle();
  a.rooms.close(); release(); await settle();
  a.rooms.open('settings'); await settle();
  assert.equal(a.live(), UNIFIED_SAY.appOnlyFailed);
  a.rooms.close();
  a.emit({ state: 'ready' }); await settle();
  a.rooms.open('settings'); await settle();
  assert.equal(a.live(), '', 'appOnlyFailed is gone once the app is ready');
  // both: 자동 백업은 끝났고 앱만 실패(appFailed). 백업 완료 판이 또 와도 남고, 앱이 최신이 되면 거둔다
  let fail;
  const f = uniRooms({ download: () => new Promise(r => { fail = () => r({ ok: false, code: 'UPDATE_NETWORK_FAILED' }); }) });
  f.rooms.open('settings'); await settle();
  await f.press('update-all'); await settle();
  f.rooms.close();
  f.setBk(BK_DONE()); fail(); await settle();
  f.setBk(BK_DONE()); await settle();
  f.rooms.open('settings'); await settle();
  assert.equal(f.live(), UNIFIED_SAY.appFailed, 'a backup done does not clear an app failure');
  f.setBk(BK_DONE()); await settle();
  assert.equal(f.live(), UNIFIED_SAY.appFailed, 'not even in the open room');
  f.rooms.close();
  f.emit({ state: 'current', latestVersion: '0.5.38', currentVersion: '0.5.38' }); await settle();
  f.rooms.open('settings'); await settle();
  assert.equal(f.live(), '', 'appFailed is gone once the app is current');
});

test('P2-1: a draft notice stays while the app is ready and goes once it opens or is current', async () => {
  // draftApp: 앱이 ready인 동안은 남고 opening이면 거둔다
  const d = uniRooms({ bk: BK_CUR(), confirm: false });
  d.rooms.open('settings'); await settle();
  await d.press('update-all'); await settle();
  d.emit({ state: 'ready' }); await settle();
  assert.equal(d.live(), UNIFIED_SAY.draftApp);
  d.rooms.close(); d.rooms.open('settings'); await settle();
  assert.equal(d.live(), UNIFIED_SAY.draftApp, 'kept while ready');
  d.rooms.close();
  d.emit({ state: 'opening' }); await settle();
  d.rooms.open('settings'); await settle();
  assert.equal(d.live(), '', 'gone once opening');
  // draftBoth: 백업 완료 판이 또 와도 남고, 앱이 최신이 되면 거둔다
  const b = uniRooms({ confirm: false });
  b.rooms.open('settings'); await settle();
  await b.press('update-all'); await settle();
  b.emit({ state: 'ready' }); b.setBk(BK_DONE()); await settle();
  assert.equal(b.rooms.unifiedUpdating(), false);
  assert.equal(b.live(), UNIFIED_SAY.draftBoth);
  b.rooms.close(); b.setBk(BK_DONE()); b.rooms.open('settings'); await settle();
  assert.equal(b.live(), UNIFIED_SAY.draftBoth, 'kept while ready and after another backup done');
  b.rooms.close();
  b.emit({ state: 'current', latestVersion: '0.5.38', currentVersion: '0.5.38' }); await settle();
  b.rooms.open('settings'); await settle();
  assert.equal(b.live(), '', 'gone once current');
});

/* ── Fable 최종 검수 P2-2: 10분 시계의 강제 읽기가 끝내 답하지 않아도 15초 뒤에 풀린다 ── */
test('P2-2: a forced read that never answers ends in the timeout notice after UNIFIED_BK_READ_TIMEOUT_MS', async () => {
  assert.equal(UNIFIED_BK_READ_TIMEOUT_MS, 15000);
  const h = uniRooms({ app: { state: 'current', currentVersion: '0.5.37' }, readBackup: () => new Promise(() => {}) });
  h.rooms.open('settings'); await settle();
  await h.press('update-all'); await settle();
  h.fire(UNIFIED_BK_TIMEOUT_MS); await settle();
  assert.deepEqual(h.calls.filter(c => c === 'readBackup'), ['readBackup']);
  assert.equal(h.rooms.unifiedUpdating(), true, 'still waiting for the forced read');
  h.fire(UNIFIED_BK_READ_TIMEOUT_MS); await settle();
  assert.equal(h.rooms.unifiedUpdating(), false);
  assert.equal(h.live(), UNIFIED_SAY.bkTimeout);
});

test('P2-2: accountChanged or reset before the read limit clears it, so a late fire changes nothing', async () => {
  for (const how of ['accountChanged', 'reset']) {
    const h = uniRooms({ readBackup: () => new Promise(() => {}) });
    h.rooms.open('settings'); await settle();
    await h.press('update-all'); await settle();
    h.emit({ state: 'ready' }); await settle();
    h.fire(UNIFIED_BK_TIMEOUT_MS); await settle();
    const rt = h.timers.find(t => t.ms === UNIFIED_BK_READ_TIMEOUT_MS);
    assert.ok(rt && !rt.cleared, how + ': the read limit is set');
    h.rooms[how]();
    assert.equal(rt.cleared, true, how + ': the read limit is cleared');
    rt.fn(); await settle();
    assert.equal(h.rooms.unifiedUpdating(), false, how);
    assert.ok(!h.calls.includes('confirmInstall') && !h.calls.includes('install'), how + ': nothing installs');
    if (how === 'reset') { h.rooms.open('settings'); await settle(); }
    assert.equal(h.live(), '', how + ': no timeout notice');
  }
});

/* ── 거절된 로그인 요청이 진행 중인 로그인의 줄 표시와 메일을 바꾸지 않는다(화면 검수 r1 A1) ── */
const busyLogin = { ok: false, code: 'LOGIN_BUSY' };
const waitingCode = (h, id = 'l1') => { h.setSnap(s => ({ ...s, login: { id, service: 'claude', stage: 'browser', needsCode: true, url: 'https://example.com/a' } })); h.rooms.observe(h.snap); };
const finish = (h, stage) => { h.setSnap(s => ({ ...s, login: { ...s.login, stage } })); h.rooms.observe(h.snap); };

test('a busy refusal from 「계정 더하기」 keeps the account line that is logging in again, and the other way round (화면 검수 r1 A1)', async () => {
  // 계정 줄 a:c의 다시 로그인이 도는 중에 「계정 더하기」의 로그인이 거절된다.
  let refuse = false;
  const h = harness({ rows: [weekly('c', 'claude'), weekly('d', 'claude')], answers: { login: () => (refuse ? busyLogin : { ok: true, id: 'l1' }) } });
  await h.press('a:c', 'relogin');
  waitingCode(h);
  refuse = true;
  await h.press('add', 'add-pick', 'claude');
  await h.press('add', 'login', 'claude', { email: 'qa@example.com' });
  assert.equal(h.live('add'), CODE_SAY.LOGIN_BUSY);
  // 계정 더하기의 검은 창은 계정 줄에서 넣은 메일을 그대로 쓴다(거절된 qa@example.com이 끼어들지 않았다)
  await h.press('add', 'console-login', 'claude');
  assert.deepEqual(h.calls.at(-1), ['login', 'claude', { email: 'c@example.com', console: true }]);
  finish(h, 'done');
  assert.equal(h.live('a:c'), '다시 연결했습니다. 바로 한 번 읽습니다.', 'the finished login still belongs to a:c');
  assert.notEqual(h.room().foot, 'Claude 새 계정 줄을 더했습니다. 요금과 결제일은 그 줄을 열어 고칩니다.');

  // 반대로 「계정 더하기」 로그인이 도는 중에 계정 줄의 다시 로그인 · 검은 창이 거절된다.
  refuse = false;
  const g = harness({ rows: [weekly('c', 'claude'), weekly('d', 'claude')], answers: { login: () => (refuse ? busyLogin : { ok: true, id: 'l1' }) } });
  await g.press('add', 'add-pick', 'claude');
  await g.press('add', 'login', 'claude', { email: 'qa@example.com' });
  waitingCode(g);
  refuse = true;
  await g.press('a:d', 'relogin');
  assert.equal(g.live('a:d'), CODE_SAY.LOGIN_BUSY);
  await g.press('a:c', 'console-login', 'claude');
  assert.equal(g.live('a:c'), CODE_SAY.LOGIN_BUSY);
  const waiting = key => g.line(key).more.some(x => x[0] === 'row' && x[1] === '로그인');
  assert.deepEqual([waiting('a:c'), waiting('a:d')], [false, false], 'no account line took over the add login');
  await g.press('add', 'console-login', 'claude');
  assert.deepEqual(g.calls.at(-1), ['login', 'claude', { email: 'qa@example.com', console: true }]);
  finish(g, 'done');
  assert.equal(g.room().foot, 'Claude 새 계정 줄을 더했습니다. 요금과 결제일은 그 줄을 열어 고칩니다.');
});

test('refusals for other lines and services leave the add login\'s e-mail for its black window (화면 검수 r1 A1)', async () => {
  const replies = [];
  const h = harness({ rows: [weekly('c', 'claude'), weekly('g', 'gpt')], answers: { login: () => replies.shift() ?? { ok: true, id: 'l1' } } });
  await h.press('add', 'add-pick', 'claude');
  await h.press('add', 'login', 'claude', { email: 'qa@example.com' });
  waitingCode(h);
  replies.push(busyLogin, { ok: false, code: 'TOOL_MISSING' }, busyLogin);
  await h.press('a:c', 'relogin');
  await h.press('add', 'login', 'gpt');
  assert.equal(h.live('add'), CODE_SAY.TOOL_MISSING);
  await h.press('a:g', 'relogin');
  await h.press('add', 'console-login', 'claude');
  assert.deepEqual(h.calls.at(-1), ['login', 'claude', { email: 'qa@example.com', console: true }]);
  // 진행 중인 로그인이 없을 때 거절되면 그 전 표시와 메일로 돌아간다
  const g = harness({ answers: { login: () => replies.shift() ?? { ok: true, id: 'l1' } } });
  await g.press('add', 'add-pick', 'claude');
  await g.press('add', 'login', 'claude', { email: 'qa@example.com' });
  replies.push(busyLogin);
  await g.press('a:c', 'relogin');
  assert.equal(g.live('a:c'), CODE_SAY.LOGIN_BUSY);
  await g.press('add', 'console-login', 'claude');
  assert.deepEqual(g.calls.at(-1), ['login', 'claude', { email: 'qa@example.com', console: true }]);
});

test('a black window request answered CANCELLED after the login it replaces finished keeps 「다시 연결했습니다」 (화면 검수 r1 A1)', async () => {
  let h;
  h = harness({ answers: { login: (svc, opts) => {
    if (!opts?.console) return { ok: true, id: 'l1' };
    // 검은 창을 여는 사이 코드 로그인이 끝났고, 본체는 새 창을 열지 않았다
    finish(h, 'done');
    return { ok: false, code: 'CANCELLED' };
  } } });
  await h.press('a:c', 'relogin');
  waitingCode(h);
  await h.press('a:c', 'console-login', 'claude');
  assert.equal(h.live('a:c'), '다시 연결했습니다. 바로 한 번 읽습니다.');
});
