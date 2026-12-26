// 솔리오 「처음 안내」(docs/디자인/솔리오_12월_20261201/README.md 원클릭 기준 3, renderer/solio-firstrun.mjs).
// 장면(단계 · 글 · 고르는 줄 · 「이대로 시작」이 할 일)과, 컨트롤러가 첫 화면 카드 더미 맨 앞에 그 한 장을 세우고 끝내는 흐름을 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FIRSTRUN_KEY, FIRSTRUN_PLAN_KEY, FIRSTRUN_ASK_KEY, firstrunMemoRead, firstrunMemoAfter, firstrunPlanOf, firstrunTeamPick, firstrunBackupOf, firstrunPcStep, firstrunScene, firstrunTodoItems, firstrunSettingsRow } from '../renderer/solio-firstrun.mjs';
import { createOrbFaceController, SOLIO_TODO_KEY } from '../renderer/orb-face.mjs';
import { solioBackupView } from '../renderer/solio-backup-model.mjs';

const G = 1024 ** 3;
const ACCOUNT = '20000000-0000-4000-8000-000000000002';
/* 이 PC에 계정마다 적은 끝낸 일의 수(끝낸 일은 알림에 보인다. 일감 겹창 오른쪽의 끝낸 일 칸은 한 목록 판 2에서 걷었다) */
const finN = storage => (JSON.parse(storage.getItem(SOLIO_TODO_KEY + ACCOUNT) || 'null')?.fin || []).length;
const pcOf = (over = {}) => ({ ok: true, available: true, reading: false, changed: [], profile: { readAt: new Date().toISOString(), cpu: { cores: 16 }, mem: { totalGb: 31.7, freeGb: 12 },
  drives: { shown: [{ letter: 'C', size: 953 * G, free: 118 * G }, { letter: 'D', size: 1907 * G, free: 299 * G }], hidden: [], unread: 0, removable: 0, network: 0 },
  power: { laptop: true, battery: true }, tools: { claude: { installed: true, signedIn: true }, codex: { installed: true, signedIn: true }, gemini: { installed: false, signedIn: false } }, ...over } });
const toolsPc = tools => pcOf({ tools });
const bizEmpty = (left = 3) => ({ ok: true, consent: null, free: { limit: 3, used: 3 - left, left }, busy: null, pending: null, notice: null, saved: null, view: null });
const backupStart = { ok: true, available: true, view: 'no-engine', feed: { state: 'ready' } };
/* 장면 안의 모든 글. 화면 글에 가운뎃점 · 줄표 · 「Claude Code」가 들지 않는지 본다(AGENTS.md 「글쓰기」 4, 12-01 결정) */
const strings = v => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.entries(v).filter(([k]) => !['src', 'id', 'img'].includes(k)).flatMap(([, x]) => strings(x)) : []);
const clean = sc => { for (const s of strings(sc)) { assert.ok(!/[·—]/.test(s), '가운뎃점 · 줄표 없이: ' + s); assert.ok(!s.includes('Claude Code'), '「Claude Code」 없이: ' + s); } };

test('the memo is read only in its own shape; anything broken counts as not done yet', () => {
  assert.equal(firstrunMemoRead(null), null);
  assert.equal(firstrunMemoRead('{oops'), null);
  assert.equal(firstrunMemoRead({ v: 2, at: 5 }), null);
  assert.equal(firstrunMemoRead({ v: 1, at: 0 }), null);
  assert.deepEqual(firstrunMemoRead(JSON.stringify({ v: 1, at: 7, plan: 'none', team: 'gpt', backup: 'later' })), { v: 1, at: 7, plan: 'none', team: 'gpt', backup: 'later' });
  assert.deepEqual(firstrunMemoRead({ v: 1, at: 7, plan: 'x', team: 'gemini', backup: 'y' }), { v: 1, at: 7, plan: 'skip', team: null, backup: null });
});

test('the team follows the AI programs this PC is signed in to (presence only), and never names 「Claude Code」', () => {
  assert.equal(firstrunTeamPick(toolsPc({ claude: { installed: true, signedIn: true }, codex: { installed: true, signedIn: true } })).team, 'claude', '둘 다면 팀장 Claude(6판 추천받기와 같다)');
  const gpt = firstrunTeamPick(toolsPc({ claude: { installed: true, signedIn: false }, codex: { installed: true, signedIn: true } }));
  assert.deepEqual([gpt.team, gpt.why], ['gpt', '이 PC에는 GPT(Codex)만 로그인되어 있어 팀장을 GPT로 정했습니다. Claude도 로그인하면 함께 일합니다.']);
  assert.equal(firstrunTeamPick(toolsPc({ claude: { installed: true, signedIn: true }, codex: { installed: false, signedIn: false } })).why, '이 PC에는 Claude만 로그인되어 있어 팀장을 Claude로 정했습니다.');
  assert.match(firstrunTeamPick(toolsPc({ claude: { installed: false, signedIn: false }, codex: { installed: false, signedIn: false } })).why, /설치하고 로그인하면 일을 시작합니다\.$/);
  assert.deepEqual(firstrunTeamPick(null), { team: 'claude', known: false, pair: false, why: '이 PC의 AI 프로그램을 찾고 있습니다.' });
  assert.equal(firstrunTeamPick({ ok: false }).why, '이 PC의 AI 프로그램을 읽지 못해 팀장 Claude로 두었습니다.');
});

test('the plan step follows the one-click plan room: none, received, judging, judged; no room means no step', () => {
  assert.equal(firstrunPlanOf(null), null);
  assert.equal(firstrunPlanOf({ ok: false, code: 'LAUNCHER_ONLY' }), null);
  assert.deepEqual(firstrunPlanOf(bizEmpty()), { state: 'none', name: '', free: 3 });
  assert.equal(firstrunPlanOf({ ...bizEmpty(), pending: { plan: { name: '계획.docx' } } }).state, 'pending');
  assert.equal(firstrunPlanOf({ ...bizEmpty(), busy: { plan: { name: '계획.docx' } } }).name, '계획.docx');
  assert.equal(firstrunPlanOf({ ...bizEmpty(), view: { read: { status: 'ok', id: 'r1', plan: { name: '계획.md' } } } }).state, 'read');
});

test('this PC: numbers with the reason beside them, and the 「그래서」 lines only for features open to this member', () => {
  const owner = firstrunPcStep(pcOf(), { office: true, backup: true });
  assert.equal(owner.value, '논리 코어 16개, 메모리 32GB 노트북입니다.');
  assert.equal(owner.note, '드라이브 둘(C: 953GB, D: 1.9TB)을 씁니다. 그래서 AI 직원은 여덟까지 함께 일합니다. 논리 코어와 메모리를 보고 정했습니다.', '「그래서」는 하나만(카드가 한 화면에 들게), 사무실이 먼저');
  assert.equal(firstrunPcStep(pcOf(), { backup: true }).note, '드라이브 둘(C: 953GB, D: 1.9TB)을 씁니다. 그래서 원클릭 판에는 드라이브 둘이 모두 보입니다.');
  assert.equal(firstrunPcStep(pcOf({ drives: { shown: [{ letter: 'C', size: 953 * G, free: 400 * G }], hidden: [] } }), { backup: true }).note, '드라이브 하나(C: 953GB)를 씁니다. 노트북이라 배터리가 30% 아래면 업무 백업을 쉽니다.');
  assert.match(firstrunPcStep(pcOf({ mem: { totalGb: 7.8 } }), { office: true }).note, /그래서 AI 직원은 둘까지 함께 일합니다. 메모리 8GB를 보고 정했습니다./, '적은 쪽이 수를 정한다');
  assert.equal(firstrunPcStep(pcOf(), { office: true, officeCap: 3 }).note, '드라이브 둘(C: 953GB, D: 1.9TB)을 씁니다. AI 직원은 직접 정한 셋까지 함께 일합니다.');
  const member = firstrunPcStep(pcOf(), {});
  assert.equal(member.note, '드라이브 둘(C: 953GB, D: 1.9TB)을 씁니다.', '맞춰 주는 기능이 없는 회원에게는 잰 값만(밖으로 보내지 않는다는 말은 마치는 줄의 작은 글 한 곳에)');
  const tight = firstrunPcStep(pcOf({ drives: { shown: [{ letter: 'C', size: 238 * G, free: 9 * G }, { letter: 'D', size: 1907 * G, free: 900 * G }], hidden: [] } }), {});
  assert.match(tight.note, /C:가 거의 찼습니다\. 새 프로젝트와 다운로드는 D:에 두면 덜 찹니다\./);
  assert.deepEqual(pickOf(firstrunPcStep(null, {}, true), ['value', 'act', 'busy']), { value: '이 PC의 사양을 읽고 있습니다.', act: null, busy: true });
  assert.equal(firstrunPcStep({ ok: false }, {}).value, '이 PC의 사양을 읽지 못했습니다.');
  assert.equal(firstrunPcStep({ ok: true, available: false }, {}).value, '이 PC는 아직 진단하지 않습니다.');
});
const pickOf = (o, ks) => Object.fromEntries(ks.map(k => [k, o?.[k]]));

test('a plain member sees two steps (the plan and this PC); no 바꾸기 when there is nothing to choose', () => {
  const sc = firstrunScene({ plan: bizEmpty(), pc: pcOf(), features: {} });
  assert.deepEqual(sc.steps.map(s => [s.no, s.id]), [['01', 'plan'], ['02', 'pc']]);
  assert.equal(sc.steps[0].value, '계획서를 이 카드에 놓으면 심사위원 둘이 읽고 고칠 곳을 짚어 줍니다.');
  assert.equal(sc.steps[0].note, '무료 심사가 3번 남았습니다. 지금 없으면 넘어가도 됩니다. 오늘 할 일에 남겨 둡니다.');
  assert.deepEqual(sc.steps[0].act, { id: 'plan-pick', label: '파일 고르기' });
  assert.deepEqual([sc.main.label, sc.change, sc.drop], ['이대로 시작', null, true]);
  assert.deepEqual(firstrunScene({ plan: bizEmpty(), pc: null, pcOn: false, features: {} }).steps.map(s => s.id), ['plan'], '진단 다리가 없는 판에는 이 PC 단계가 없다');
  assert.equal(sc.then, '추천대로 채워 두었습니다. 「이대로 시작」을 누르면 이대로 씁니다.');
  assert.deepEqual(sc.apply, { plan: 'skip', team: null, backup: null, backupArg: null });
  clean(sc);
  // 놓거나 고른 파일을 본체가 읽는 동안: 단추는 자리를 지키되 누를 수 없고, 더 놓지 않는다
  const reading = firstrunScene({ plan: bizEmpty(), planReading: true, pc: pcOf(), features: {} });
  assert.deepEqual(pickOf(reading.steps[0], ['value', 'note', 'act', 'busy']), { value: '계획서를 읽고 있습니다.', note: '다 읽으면 AI 심사로 넘어갑니다.', act: { id: 'plan-pick', label: '파일 고르기', off: true }, busy: true });
  assert.equal(reading.drop, false);
  clean(reading);
});

test('where office tasks run (the dev build), the AI team stands with its scene; the owner’s backup protection is the one feature to turn on', () => {
  const backup = solioBackupView(backupStart, Date.now());
  const sc = firstrunScene({ plan: bizEmpty(), tasking: true, pc: toolsPc({ claude: { installed: true, signedIn: false }, codex: { installed: true, signedIn: true } }), features: { backup: true, office: true }, backup, backupRaw: backupStart });
  assert.deepEqual(sc.steps.map(s => s.id), ['plan', 'team', 'pc', 'turn']);
  const team = sc.steps[1];
  assert.deepEqual([team.value, team.img.src, team.pick], ['팀장 GPT', '/assets/solio/team-gpt.jpg', null], '한쪽만 로그인됐으면 값도 그 직원만 말한다(Fable F3)');
  assert.equal(firstrunScene({ plan: null, tasking: true, pc: toolsPc({ claude: { installed: true, signedIn: true }, codex: { installed: true, signedIn: true } }), features: {} }).steps[0].value, '팀장 Claude, 함께 일하는 GPT');
  assert.deepEqual([sc.steps[3].value, sc.steps[3].note], ['업무 폴더 보호를 시작합니다.', '백업 부품을 깔고, Windows 확인 한 번 뒤 Google 계정으로 이어 갑니다.']);
  assert.equal(sc.fine, '업무 폴더 보호도 함께 시작합니다. Windows가 한 번 물으면 「예」를 눌러 주세요. 이 PC의 값은 밖으로 보내지 않습니다.', '「이대로 시작」 옆 작은 글이 켜지는 것을 먼저 말하고, 밖으로 보내지 않는다는 말도 남는다(Fable F2 · FA1)');
  assert.deepEqual(sc.change, { id: 'change', label: '바꾸기', open: false });
  assert.equal(sc.then, '추천대로 채워 두었습니다. 다르게 고르고 싶은 것만 「바꾸기」에서 바꾸세요.');
  assert.deepEqual(sc.apply, { plan: 'skip', team: 'gpt', backup: 'on', backupArg: 'protect' });
  clean(sc);
  // 바꾸기: 고르는 줄은 젤리 알약 하나씩이고 추천이 표시된다. 고른 것이 값과 할 일을 바꾼다
  const open = firstrunScene({ plan: bizEmpty(), tasking: true, pc: toolsPc({ claude: { installed: true, signedIn: false }, codex: { installed: true, signedIn: true } }), features: { backup: true }, backup, backupRaw: backupStart, change: true, choice: { team: 'claude', backup: 'later' } });
  assert.deepEqual(open.steps[1].pick.options.map(o => [o.id, o.on, o.rec]), [['team:claude', true, false], ['team:gpt', false, true]]);
  assert.equal(open.steps[1].note, '추천은 팀장 GPT입니다. 이 PC에는 GPT(Codex)만 로그인되어 있어 팀장을 GPT로 정했습니다. Claude도 로그인하면 함께 일합니다.');
  assert.equal(open.fine, '이 PC의 값은 밖으로 보내지 않습니다. 설정의 「처음 안내」에서 다시 열 수 있습니다.', '「나중에」면 보호 말이 없다');
  assert.deepEqual(open.steps[3].pick.options.map(o => [o.label, o.on]), [['지금 시작', false], ['나중에', true]]);
  assert.deepEqual([open.steps[3].value, open.change.label, open.apply.backup, open.apply.backupArg], ['업무 폴더 보호는 나중에 시작합니다.', '접기', 'later', null]);
  clean(open);
  // 설정에서 다시 열면 앞서 고른 값에서 시작한다(「나중에」를 골랐으면 「이대로 시작」이 켜지 않는다, 검수 A2)
  const memo = { v: 1, at: 5, plan: 'skip', team: 'claude', backup: 'later' };
  const reopen = firstrunScene({ plan: bizEmpty(), tasking: true, pc: toolsPc({ codex: { installed: true, signedIn: true } }), features: { backup: true }, backup, backupRaw: backupStart, memo });
  assert.deepEqual([reopen.apply.team, reopen.apply.backup, reopen.apply.backupArg], ['claude', 'later', null]);
});

test('a card reopened from settings says so, and has 닫기 that neither writes nor turns anything on', () => {
  const sc = firstrunScene({ reopen: true, plan: bizEmpty(), pc: pcOf(), features: {} });
  assert.deepEqual([sc.tag, sc.say, sc.then, sc.close], ['설정에서 다시 열었습니다', '맞춰 둔 값을 다시 봅니다.', '「이대로 시작」을 누르면 이대로 씁니다. 보기만 하셨다면 「닫기」를 누르세요.', { id: 'close', label: '닫기' }]);
  assert.equal(firstrunScene({ plan: bizEmpty(), pc: pcOf(), features: {} }).close, null, '처음 들어온 회원의 카드에는 닫기가 없다');
  clean(sc);
});

test('backup protection is offered only before it starts (not while it runs or once it guards)', () => {
  assert.equal(firstrunBackupOf(solioBackupView({ ok: true, available: true, view: 'status', status: { state: 'safe', folders: 3 } }, Date.now()), {}), null);
  assert.equal(firstrunBackupOf(solioBackupView({ ok: true, available: false }, Date.now()), {}), null);
  assert.equal(firstrunBackupOf(solioBackupView({ ...backupStart, feed: { state: 'missing' } }, Date.now()), backupStart), null, '설치 파일이 없으면 켤 수 없다');
  assert.equal(firstrunScene({ plan: null, pc: pcOf(), features: { backup: false }, backup: solioBackupView(backupStart, Date.now()), backupRaw: backupStart }).steps.some(s => s.id === 'turn'), false, '원클릭을 볼 계정이 아니면 켜는 단계가 없다');
});

test('a skipped plan stands in 한 번에 처리 until a plan goes in; 「계획서가 없어요」 keeps it away', () => {
  const memo = { v: 1, at: 1000, plan: 'skip', team: null, backup: null };
  const [item] = firstrunTodoItems({ memo, plan: bizEmpty(2) });
  assert.deepEqual(pickOf(item, ['key', 'src', 'where', 'say', 'then', 'done']), { key: FIRSTRUN_PLAN_KEY, src: 'bizplan', where: '사업계획서', say: '사업계획서를 아직 넣지 않았습니다.', then: '계획서를 놓으면 심사위원 둘이 읽고 고칠 곳을 짚어 줍니다. 무료 심사가 2번 남았습니다.', done: '사업계획서를 넣었습니다.' });
  assert.deepEqual(item.acts.map(a => [a.label, a.kind]), [['사업계획서 넣기', 'go'], ['계획서가 없어요', 'do']]);
  assert.deepEqual(firstrunTodoItems({ memo: null, plan: bizEmpty() }), [], '마치기 전에는 없다');
  assert.equal(firstrunTodoItems({ memo: { ...memo, plan: 'given' }, plan: bizEmpty() }).length, 1, '넣은 것으로 적었어도 판에 계획서가 없으면 선다(거절되거나 방에서 뺐다)');
  assert.deepEqual(firstrunTodoItems({ memo: { ...memo, plan: 'none' }, plan: bizEmpty() }), []);
  assert.deepEqual(firstrunTodoItems({ memo, plan: { ...bizEmpty(), busy: { plan: { name: 'a.md' } } } }), [], '심사 중이면 넣은 것이다');
  assert.deepEqual(firstrunTodoItems({ memo, plan: { ok: false, code: 'NOT_AVAILABLE' } }), []);
});

test('the memo after start keeps what this build did not ask, and a reopened card keeps 「계획서가 없어요」', () => {
  assert.deepEqual(firstrunMemoAfter({ plan: 'skip', team: null, backup: null }, { v: 1, at: 1, plan: 'skip', team: 'gpt', backup: 'later' }, 9), { v: 1, at: 9, plan: 'skip', team: 'gpt', backup: 'later' });
  assert.equal(firstrunMemoAfter({ plan: 'skip' }, { v: 1, at: 1, plan: 'none' }, 9).plan, 'none');
  assert.equal(firstrunMemoAfter({ plan: 'skip' }, null, 9, { given: true }).plan, 'given');
});

test('the settings row reopens the card and says when it was done', () => {
  const row = firstrunSettingsRow({ v: 1, at: new Date(2026, 11, 2, 11).getTime() });
  assert.deepEqual([row.key, row.nm, row.mid], ['firstrun', '처음 안내', '12월 2일에 마쳤습니다']);
  assert.deepEqual(row.more.find(m => m[0] === 'acts')[1], [['처음 안내 다시 열기', 'firstrun-open', '', '']]);
  assert.equal(firstrunSettingsRow(null).mid, '아직 마치지 않았습니다');
  clean(row);
});

test('the card ships its stylesheet, keeps every rule under #portal-entry, and the team scenes are the approved pictures byte for byte', () => {
  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('./solio-firstrun.css') > html.indexOf('./solio-lobby.css'), '로비 겉 뒤에 싣는다');
  // @media · @keyframes의 머리를 먼저 벗겨, 그 안의 첫 규칙까지 선택자를 본다(검수 B1)
  const raw = fs.readFileSync(new URL('../renderer/solio-firstrun.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const heads = (raw.match(/@(media|supports|keyframes)[^{]*\{/g) || []).length;
  const sels = raw.replace(/@(media|supports|keyframes)[^{]*\{/g, '').split('}').map(r => r.trim()).filter(r => r.includes('{')).map(r => r.slice(0, r.indexOf('{')).trim());
  assert.equal(sels.length, (raw.match(/\{/g) || []).length - heads, '@media 안의 첫 규칙까지 모든 규칙을 읽었다');
  for (const sel of sels) {
    if (!sel || /^(from|to|\d+%)$/.test(sel)) continue;
    for (const one of sel.split(',')) assert.ok(/^(html\[data-motion="reduced"\] )?#portal-entry/.test(one.trim()), one.trim());
  }
  const manifest = JSON.parse(fs.readFileSync(new URL('../assets/solio/sources.json', import.meta.url), 'utf8'));
  const root = new URL('../../', import.meta.url);
  for (const a of manifest.assets) assert.ok(fs.readFileSync(new URL('../assets/solio/' + a.name, import.meta.url)).equals(fs.readFileSync(new URL(a.source, root))), a.name);
});

/* ── 컨트롤러 흐름: 기록용 가짜 화면으로 처음 들어온 회원의 첫 화면을 본다 ── */
const tick = () => new Promise(resolve => setImmediate(resolve));
const pause = () => new Promise(resolve => setTimeout(resolve, 2));
async function settle(n = 20) { for (let i = 0; i < n; i++) { await tick(); if (i % 3 === 2) await pause(); } }
function memoryStorage(initial = {}) { const map = new Map(Object.entries(initial)); return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k), map }; }
function fakeView() {
  const view = { scenes: [], render(s) { view.scenes.push(s); }, intro: () => Promise.resolve(), hurryIntro() {}, move: () => Promise.resolve(), dive: () => Promise.resolve(), arrive: () => Promise.resolve(),
    getInviteValue: () => '', setInviteValue() {}, isHidden: () => false, prefersReducedMotion: () => false, emitState() {}, dispose() {}, copyText: async () => true, last: () => view.scenes.at(-1) };
  return view;
}
/* answer: 판. take: 놓거나 고른 파일을 본체가 어떻게 답할지(받음 · 거절 · 창 닫음). hold: 답을 붙잡아 두는 약속(읽는 동안의 카드를 본다) */
/* 화면이 놓은 파일을 받는 꼴(FileList). 배열이 아니라서 그대로 건네면 앱의 다리(contextBridge)에서 빈 값이 된다 */
const dropped = (...files) => ({ length: files.length, ...files, item: i => files[i] || null, [Symbol.iterator]: () => files[Symbol.iterator]() });
function bizFake(answer, { take = 'ok', hold = null } = {}) {
  const calls = [], listeners = new Set();
  let current = answer;
  const reply = async name => {
    if (hold) await hold;
    if (take === 'cancel') return { ok: false, code: 'CANCELLED' };
    if (take === 'refuse') { current = { ...current, notice: { code: 'PLAN_FORMAT' } }; return { ok: false, code: 'PLAN_FORMAT' }; }
    current = { ...current, pending: { plan: { name } } }; return { ok: true, ask: 'consent' };
  };
  return { calls, set: v => { current = v; for (const fn of listeners) fn({ type: 'changed' }); },
    api: { snapshot: async () => { calls.push('snapshot'); return current; }, act: async a => { calls.push('act:' + a); return a === 'pick' ? reply('고른 계획.docx') : { ok: true }; }, dropFiles: async files => { if (!Array.isArray(files)) { calls.push('drop:빈 값'); return { ok: false, code: 'PLAN_FORMAT' }; } calls.push('drop:' + files.length); return reply(files[0].name); }, onChanged: fn => { listeners.add(fn); return () => listeners.delete(fn); } } };
}
/* open: 들어온 뒤 오늘의 「처음 안내 시작하기」를 눌러 안내를 연다. 이미 마친 회원의 시험은 열지 않는다 */
async function enter(t, { storage = memoryStorage(), office = null, backup = null, biz = bizFake(bizEmpty()), pc = pcOf(), rooms = {}, prefs = null, extra = {}, open = true } = {}) {
  const view = fakeView(), pcCalls = [];
  const opts = {
    ...(prefs ? { solioPrefs: prefs } : {}), ...extra,
    initialState: { status: 'restoring' }, onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onEnterDefault: () => ({ ok: true }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    solioBizplan: biz.api, office: office ? { snapshot: async () => office, watch: async () => ({ ok: true }), seen: async () => ({ ok: true }), onChanged: () => () => {} } : undefined,
    solioBackup: backup ? { snapshot: async () => backup.snap, start: async arg => { backup.started.push(arg); return { ok: true }; }, open: async () => ({ ok: true }), onChanged: () => () => {} } : undefined,
    rooms: { pcProfile: { snapshot: async () => { pcCalls.push('snapshot'); return pc; }, again: async () => pc, seen: async () => ({ ok: true }), openStorage: async () => ({ ok: true }) }, ...rooms },
  };
  const face = createOrbFaceController({ view, options: opts, env: { storage, setTimeout: (fn) => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} } });
  t.after(() => face.dispose());
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  await settle(30);
  // 오늘의 점검이 미리 읽은 PC 사양 호출은 비우고, 처음 안내를 연 뒤만 잰다
  pcCalls.length = 0;
  const h = { face, view, storage, biz, pcCalls, todo: () => view.last().room?.todo, list: () => view.last().room?.today, rows: () => Object.values(view.last().room?.today?.bands || {}).flatMap(b => b.rows) };
  if (open) await begin(h);
  return h;
}
/* 오늘의 처음 할 일 줄에서 처음 안내를 연다(한 목록 설계 3-7) */
async function begin(h) {
  assert.equal(h.face.handle('today-list', { act: 'c', id: 'act:setup:firstrun:start' }), true);
  await settle(20);
}
const PLAN_ROW = 'queue:' + FIRSTRUN_PLAN_KEY, ASK_ROW = 'queue:' + FIRSTRUN_ASK_KEY;
const has = (h, id) => h.rows().some(r => r.id === id);

test('a first-time member: the guide opens from 오늘; 이대로 시작 remembers it and goes back to 오늘, where the skipped plan is the next thing to do', async t => {
  const h = await enter(t);
  const fr = h.todo().firstrun;
  assert.ok(fr, '오늘의 「처음 안내 시작하기」가 처음 안내를 연다');
  assert.deepEqual(fr.next, [], '뒤에 겹치는 다음 카드는 없다. 남은 일은 오늘에 서 있다');
  assert.deepEqual(fr.steps.map(s => s.id), ['plan', 'pc']);
  assert.equal(fr.steps[1].value, '논리 코어 16개, 메모리 32GB 노트북입니다.');
  assert.deepEqual(h.pcCalls, ['snapshot'], '내 PC 진단 값은 한 번 읽는다');
  const flash = h.todo().flash;
  assert.equal(h.face.handle('firstrun', 'start'), true);
  await settle();
  const s = h.view.last();
  assert.deepEqual([h.todo().firstrun, h.todo().open, s.room.prog, s.focus], [null, false, 'oneclick', 'oneclick'], '마치면 겹창을 닫고 오늘의 머리 글로 돌아온다(Enter가 다음 일까지 하지 않게)');
  const memo = JSON.parse(h.storage.getItem(FIRSTRUN_KEY + ACCOUNT));
  assert.deepEqual([memo.v, memo.plan, memo.team, memo.backup], [1, 'skip', null, null]);
  assert.deepEqual([h.rows().map(r => [r.id, r.title]), h.list().detail.id], [[[PLAN_ROW, '사업계획서 심사받기']], PLAN_ROW], '넘긴 계획서가 오늘의 처음 할 일로 서고 골라져 있다');
  assert.deepEqual(h.list().detail.acts.map(a => [a.label, a.go]), [['사업계획서 넣기', true], ['계획서가 없어요', false], ['오늘은 넘기기', false]]);
  assert.ok(h.todo().flash > flash, '구가 한 번 웃는다');
  // 「계획서가 없어요」: 다시 세우지 않고, 넣은 것으로 세지 않는다
  const from = h.view.scenes.length;
  assert.equal(h.face.handle('today-list', { act: 'c', id: `act:${PLAN_ROW}:none` }), true);
  await settle();
  assert.equal(JSON.parse(h.storage.getItem(FIRSTRUN_KEY + ACCOUNT)).plan, 'none');
  assert.deepEqual(h.rows(), []);
  assert.ok(h.view.scenes.slice(from).some(x => x.room.today.toast?.text === '계획서 없이 시작합니다. 나중에 내 가게의 AI 심사에서 넣을 수 있습니다.'), '어디서 다시 넣는지 알림이 말한다');
});

test('after the guide the list starts from its first row, not from the row next to the guide, and 알림 keeps one read line that Solio was set up', async t => {
  const snap = { ok: true, seq: 1, checking: false, check: { at: Date.now() }, rows: [{ id: 'relog', service: 'claude', source: 'auto', kind: 'weekly', state: 'needs-login', email: 'home@example.com', label: 'Claude' }] };
  const h = await enter(t, { extra: { subscriptions: { snapshot: async () => snap, list: async () => snap, check: async () => snap, onChanged: () => () => {} } }, open: false });
  assert.deepEqual(h.rows().map(r => r.id), ['setup:firstrun', 'queue:login:relog']);
  await begin(h);
  assert.equal(h.face.handle('firstrun', 'start'), true);
  await settle();
  assert.deepEqual([h.rows().map(r => r.id), h.list().sel, h.list().detail.id], [[PLAN_ROW, 'queue:login:relog'], PLAN_ROW, PLAN_ROW], '새로 선 목록의 맨 위 일부터 본다');
  assert.equal(h.view.last().room.inbox.count, 0, '마친 일은 새 알림으로 세지 않는다');
  h.face.handle('inbox', 'toggle');
  await settle();
  const line = h.view.last().room.inbox.groups.flatMap(g => g.rows).find(r => r.where === '처음 안내');
  assert.deepEqual([line?.say, line?.fresh, line?.act], ['솔리오를 이 PC에 맞춰 두었습니다.', false, null]);
});

test('a member who finished it never sees it again on this PC; the settings row reopens it over 오늘', async t => {
  const storage = memoryStorage({ [FIRSTRUN_KEY + ACCOUNT]: JSON.stringify({ v: 1, at: Date.now() - 864e5, plan: 'none', team: null, backup: null }) });
  const h = await enter(t, { storage, open: false });
  assert.deepEqual([h.todo().firstrun, has(h, 'setup:firstrun')], [null, false]);
  assert.deepEqual(h.pcCalls, [], '마친 회원에게는 PC 값을 따로 읽지 않는다');
  h.face.handle('foot', 'settings');
  await settle();
  const rows = h.view.last().rooms.settings.rows.map(r => r.key);
  assert.equal(rows[rows.indexOf('pc') + 1], 'firstrun', '「이 PC」 줄 다음에 선다');
  const read = h.pcCalls.length; // 설정 방의 「이 PC」 줄이 읽은 것
  h.face.handle('room', { room: 'settings', key: 'firstrun', act: 'firstrun-open', arg: '', fields: {} });
  await settle();
  const s = h.view.last();
  assert.deepEqual([s.aside, s.focus, !!s.room.todo.firstrun, s.room.todo.open], [null, 'firstrun', true, true]);
  assert.equal(h.pcCalls.length, read + 1, '다시 열면 진단 값을 새로 읽는다(그사이 설치하거나 다시 쟀을 수 있다)');
  h.face.handle('firstrun', 'start');
  await settle();
  assert.equal(JSON.parse(h.storage.getItem(FIRSTRUN_KEY + ACCOUNT)).plan, 'none', '다시 열어 마쳐도 「계획서가 없어요」는 남는다');
  assert.equal(h.todo().firstrun, null);
});

for (const mark of ['skip', 'given']) test(`a reopened card (plan ${mark}) closes with 닫기 or Esc and writes nothing; picking a file there does not count the plan line as done before it arrives`, async t => {
  const at = Date.now() - 864e5;
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  const storage = memoryStorage({ [FIRSTRUN_KEY + ACCOUNT]: JSON.stringify({ v: 1, at, plan: mark, team: null, backup: null }) });
  const h = await enter(t, { storage, biz: bizFake(bizEmpty(), { take: 'cancel', hold }), open: false });
  assert.ok(has(h, PLAN_ROW), '넘긴 계획서가 오늘에 서 있다');
  const reopen = async () => {
    h.face.handle('foot', 'settings');
    await settle();
    h.face.handle('room', { room: 'settings', key: 'firstrun', act: 'firstrun-open', arg: '', fields: {} });
    await settle();
  };
  await reopen();
  assert.deepEqual([h.todo().firstrun.tag, h.todo().firstrun.close.label], ['설정에서 다시 열었습니다', '닫기']);
  assert.equal(h.face.handle('firstrun', 'close'), true);
  await settle();
  assert.deepEqual([h.todo().firstrun, h.todo().open, has(h, PLAN_ROW), h.view.last().focus], [null, false, true, 'oneclick'], '닫으면 오늘이다');
  assert.equal(JSON.parse(storage.getItem(FIRSTRUN_KEY + ACCOUNT)).at, at, '닫기는 적지 않는다');
  await reopen();
  assert.equal(h.face.handle('escape'), true, 'Esc도 다시 연 카드를 내린다');
  await settle();
  assert.equal(h.todo().firstrun, null);
  // 다시 열고 「파일 고르기」: 답이 오기 전에도, 창을 닫은 뒤에도 끝낸 일과 구의 웃음이 그대로다(Fable F1)
  await reopen();
  const done = finN(storage), flash = h.todo().flash;
  h.face.handle('firstrun', 'plan-pick');
  await settle();
  assert.deepEqual([finN(storage), h.todo().flash], [done, flash], '받기 전에는 넣은 것으로 세지 않는다');
  release();
  await settle();
  assert.deepEqual([finN(storage), h.todo().flash, !!h.todo().firstrun], [done, flash, true], '창을 닫으면 아무것도 세지 않고 카드에 남는다');
  assert.equal(h.face.handle('escape'), true);
  await settle();
  assert.ok(has(h, PLAN_ROW), '넘긴 계획서 줄은 오늘에 그대로 있다');
});

for (const mark of ['skip', 'given']) test(`a reopened card (plan ${mark}) whose file is refused goes to the plan room and still counts nothing as done (Fable FA2)`, async t => {
  const storage = memoryStorage({ [FIRSTRUN_KEY + ACCOUNT]: JSON.stringify({ v: 1, at: Date.now() - 864e5, plan: mark, team: null, backup: null }) });
  const h = await enter(t, { storage, biz: bizFake(bizEmpty(), { take: 'refuse' }), open: false });
  h.face.handle('foot', 'settings');
  await settle();
  h.face.handle('room', { room: 'settings', key: 'firstrun', act: 'firstrun-open', arg: '', fields: {} });
  await settle();
  const done = finN(storage), flash = h.todo().flash;
  h.face.handle('firstrun-drop', [{ name: 'photo.png' }]);
  await settle();
  assert.equal(h.view.last().room.prog, 'bizplan', '못 받은 까닭은 사업계획서 방이 보인다');
  assert.deepEqual([finN(storage), h.todo().flash], [done, flash]);
  h.face.handle('bizplan-back');
  await settle();
  assert.deepEqual([finN(storage), !!h.todo().firstrun], [done, true], '돌아오면 카드가 그대로다');
  assert.equal(h.face.handle('escape'), true);
  await settle();
  assert.ok(has(h, PLAN_ROW), '넘긴 줄도 그대로다');
});

test('a first-time member who drops a plan and presses 이대로 시작 while it is read: the plan room opens when the answer comes, and 오늘 then asks for the next step only', async t => {
  for (const take of ['ok', 'refuse']) {
    let release;
    const hold = new Promise(resolve => { release = resolve; });
    const h = await enter(t, { biz: bizFake(bizEmpty(), { take, hold }) });
    h.face.handle('firstrun-drop', [{ name: take === 'ok' ? 'plan.docx' : 'photo.png' }]);
    await settle();
    h.face.handle('firstrun', 'start');
    await settle();
    assert.equal(JSON.parse(h.storage.getItem(FIRSTRUN_KEY + ACCOUNT)).plan, 'given');
    assert.deepEqual([h.view.last().room.prog, h.todo().open, has(h, PLAN_ROW)], ['oneclick', false, true], '받기 전에는 넣은 것으로 보지 않는다');
    release();
    await settle();
    assert.equal(h.view.last().room.prog, 'bizplan', take + ': 답이 오면 AI 심사로 간다');
    h.face.handle('place', 'oneclick');
    await settle();
    if (take === 'ok') {
      assert.deepEqual(h.rows().map(r => [r.id, r.title, r.line]), [[ASK_ROW, '사업계획서 심사 시작하기', '「plan.docx」 파일을 받았습니다.']], '받은 계획서를 다시 넣으라고 하지 않는다');
      assert.deepEqual(h.list().detail.acts.map(a => [a.label, a.go]), [['AI 심사 열기', true], ['오늘은 넘기기', false]]);
      // 심사가 도는 동안에는 할 일이 아니다
      h.biz.set({ ...bizEmpty(), busy: { at: Date.now(), stage: 'read', plan: { name: 'plan.docx' } } });
      await settle(30);
      assert.deepEqual(h.rows(), []);
    } else assert.deepEqual(h.rows().map(r => r.id), [PLAN_ROW], '거절되면 넘긴 줄이 그대로 남는다');
  }
  // 그사이 다른 방으로 갔으면 끌고 가지 않는다
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  const h = await enter(t, { biz: bizFake(bizEmpty(), { hold }) });
  h.face.handle('firstrun-drop', [{ name: 'plan.docx' }]); await settle();
  h.face.handle('firstrun', 'start'); await settle();
  h.face.handle('place', 'more'); await settle();
  release(); await settle();
  assert.equal(h.view.last().room.prog, 'more');
});

test('the owner in the dev build: AI team and backup protection; 바꾸기 picks change what start does, and the default starts protection like the card', async t => {
  const office = { ok: true, available: true, state: { sessions: {} }, departments: [], assignments: {}, settings: { manualCap: null }, roots: { claude: [], codex: [], added: [] }, hooks: { on: false, available: false }, tasking: { tasks: [] } };
  const backup = { snap: backupStart, started: [] };
  const h = await enter(t, { office, backup });
  let fr = h.todo().firstrun;
  assert.deepEqual(fr.steps.map(s => s.id), ['plan', 'team', 'pc', 'turn']);
  assert.match(fr.steps[2].note, /그래서 AI 직원은 여덟까지 함께 일합니다\./);
  h.face.handle('firstrun', 'change');
  await settle();
  fr = h.todo().firstrun;
  assert.deepEqual([fr.change.label, !!fr.steps[1].pick, !!fr.steps[3].pick], ['접기', true, true]);
  h.face.handle('firstrun', 'team:gpt');
  h.face.handle('firstrun', 'backup:later');
  await settle();
  assert.equal(h.todo().firstrun.steps[1].value, '팀장 GPT, 함께 일하는 Claude');
  assert.equal(h.face.handle('escape'), true, 'Esc는 바꾸기만 접는다');
  await settle();
  assert.equal(h.todo().firstrun.change.open, false);
  h.face.handle('firstrun', 'start');
  await settle();
  const memo = JSON.parse(h.storage.getItem(FIRSTRUN_KEY + ACCOUNT));
  assert.deepEqual([memo.team, memo.backup], ['gpt', 'later']);
  assert.deepEqual(backup.started, [], '나중에를 골랐으면 켜지 않는다');
  // 설정에서 다시 열어 그대로 마쳐도 「나중에」가 남는다(검수 A2)
  h.face.handle('foot', 'settings');
  await settle();
  h.face.handle('room', { room: 'settings', key: 'firstrun', act: 'firstrun-open', arg: '', fields: {} });
  await settle();
  assert.equal(h.todo().firstrun.steps.find(x => x.id === 'turn').value, '업무 폴더 보호는 나중에 시작합니다.');
  h.face.handle('firstrun', 'start');
  await settle();
  assert.deepEqual(backup.started, [], '다시 마쳐도 켜지 않는다');

  const again = await enter(t, { office, backup: { snap: backupStart, started: [] } });
  again.face.handle('firstrun', 'start');
  await settle();
  assert.equal(JSON.parse(again.storage.getItem(FIRSTRUN_KEY + ACCOUNT)).team, 'claude', '둘 다 로그인된 PC는 팀장 Claude');
});

test('the default start turns protection on through the same call as the card', async t => {
  const office = { ok: true, available: true, state: { sessions: {} }, departments: [], assignments: {}, settings: { manualCap: null }, roots: { claude: [], codex: [], added: [] }, hooks: { on: false, available: false }, tasking: { tasks: [] } };
  const backup = { snap: backupStart, started: [] };
  const h = await enter(t, { office, backup });
  h.face.handle('firstrun', 'start');
  await settle();
  assert.deepEqual(backup.started, ['protect']);
});

test('dropping a plan: the step reads it, then the one-click plan room opens; the card is not finished until 이대로 시작, so nothing else turns on', async t => {
  let release;
  const hold = new Promise(resolve => { release = resolve; });
  const office = { ok: true, available: true, state: { sessions: {} }, departments: [], assignments: {}, settings: { manualCap: null }, roots: { claude: [], codex: [], added: [] }, hooks: { on: false, available: false }, tasking: { tasks: [] } };
  const backup = { snap: backupStart, started: [] };
  const biz = bizFake(bizEmpty(), { hold });
  const h = await enter(t, { biz, office, backup });
  assert.equal(h.face.handle('firstrun-drop', null), false, '파일이 없으면 받지 않는다');
  assert.equal(h.face.handle('firstrun-drop', dropped({ name: 'plan.docx' })), true);
  await settle();
  // 본체가 읽는 동안: 카드에 남아 「읽고 있습니다」, 더 놓거나 고르지 않는다
  assert.deepEqual([h.view.last().room.prog === 'bizplan', h.todo().firstrun.steps[0].value, h.todo().firstrun.steps[0].act.off], [false, '계획서를 읽고 있습니다.', true]);
  assert.equal(h.face.handle('firstrun', 'plan-pick'), false);
  release();
  await settle();
  const s = h.view.last();
  assert.deepEqual([s.room.prog, s.room.bizplan.open, s.focus], ['bizplan', true, 'bizplan']);
  assert.ok(biz.calls.includes('drop:1'));
  assert.equal(h.storage.getItem(FIRSTRUN_KEY + ACCOUNT), null, '놓기만으로는 처음 안내를 마치지 않는다');
  assert.deepEqual(backup.started, [], '「파일 고르기」나 놓기로 보호가 켜지지 않는다(검수 A1)');
  // 방에서 돌아오면 카드가 다시 서고 계획서 단계는 받은 상태다. 「이대로 시작」이 넣은 것으로 적는다
  h.face.handle('bizplan-back');
  await settle();
  const fr = h.todo().firstrun;
  assert.deepEqual([fr.steps[0].value, fr.steps[0].act.id], ['「plan.docx」 파일을 받았습니다.', 'plan-open']);
  h.face.handle('firstrun', 'start');
  await settle();
  assert.equal(JSON.parse(h.storage.getItem(FIRSTRUN_KEY + ACCOUNT)).plan, 'given');
  assert.deepEqual([has(h, PLAN_ROW), has(h, ASK_ROW)], [false, true], '받은 계획서는 넘긴 줄로 서지 않고 확인을 기다리는 줄로 선다');
});

test('a refused file still opens the plan room (it says why there), and coming back the card is unchanged', async t => {
  const biz = bizFake(bizEmpty(), { take: 'refuse' });
  const h = await enter(t, { biz });
  h.face.handle('firstrun-drop', [{ name: 'photo.png' }]);
  await settle();
  assert.equal(h.view.last().room.prog, 'bizplan');
  h.face.handle('bizplan-back');
  await settle();
  const fr = h.todo().firstrun;
  assert.deepEqual([fr.steps[0].act.id, fr.steps[0].act.off, fr.drop], ['plan-pick', undefined, true]);
});

test('파일 고르기 asks the main side to pick and opens the plan room with what came in; closing the picker stays on the card', async t => {
  const biz = bizFake(bizEmpty());
  const h = await enter(t, { biz });
  h.face.handle('firstrun', 'plan-pick');
  await settle();
  assert.ok(biz.calls.includes('act:pick'));
  assert.equal(h.view.last().room.prog, 'bizplan');
  const shut = await enter(t, { biz: bizFake(bizEmpty(), { take: 'cancel' }) });
  shut.face.handle('firstrun', 'plan-pick');
  await settle();
  assert.notEqual(shut.view.last().room.prog, 'bizplan', '고르기 창을 닫으면 방을 열지 않는다');
  assert.deepEqual([!!shut.todo().firstrun, shut.todo().firstrun.steps[0].act.off], [true, undefined]);
});

test('「자세히」 opens 내 PC 진단 and coming back stands the card again', async t => {
  const h = await enter(t);
  assert.equal(h.face.handle('firstrun', 'pc-more'), true);
  await settle();
  assert.equal(h.view.last().aside, 'pc');
  const read = h.pcCalls.length; // 진단 판이 읽은 것까지
  h.face.handle('aside-back');
  await settle();
  assert.deepEqual([h.view.last().aside, !!h.todo().firstrun], [null, true]);
  assert.equal(h.pcCalls.length, read + 1, '돌아오면 다시 잰 값을 읽는다(검수 A3)');
});

test('what waits while the guide is up stands in 오늘 once it is done', async t => {
  const office = { ok: true, available: true, state: { sessions: {} }, departments: [], assignments: {}, settings: { manualCap: null }, roots: { claude: [], codex: [], added: [] }, hooks: { on: false, available: false }, tasking: { tasks: [] } };
  const h = await enter(t, { office, backup: { snap: backupStart, started: [] } });
  assert.deepEqual([h.todo().firstrun.next, h.todo().count > 0], [[], true], '줄에 일이 있어도 안내 뒤에 겹치지 않는다');
  h.face.handle('firstrun', 'start');
  await settle();
  const queued = h.rows().filter(r => r.id.startsWith('queue:'));
  assert.deepEqual([queued[0].id, queued.length, h.todo().count], [PLAN_ROW, 2, 2], queued.map(r => r.title).join(', '));
});

test('another account on the same PC gets its own card', async t => {
  const storage = memoryStorage({ [FIRSTRUN_KEY + '60000000-0000-4000-8000-000000000006']: JSON.stringify({ v: 1, at: 5, plan: 'skip' }) });
  const h = await enter(t, { storage });
  assert.ok(h.todo().firstrun, '다른 계정이 마친 것은 이 계정의 것이 아니다');
  assert.equal(storage.getItem(SOLIO_TODO_KEY + ACCOUNT), null);
});

/* ── 12-04 1차 검수 회귀: 회원 설정과 「이대로 시작」 ── */
const PREFS = (patch = {}) => ({ reportStyle: 'brief', permissionMode: 'confirm', tutorialCompletedAt: null, featureTutorialsSeen: [], updatedAt: null, ...patch });
const later = () => { let give; const p = new Promise(r => { give = r; }); return { p, give }; };
function prefsFake(over = {}) {
  const calls = [];
  return { calls, snapshot: async () => { calls.push('snapshot'); return { ok: true, preferences: PREFS() }; },
    completeTutorial: async picked => { calls.push(['completeTutorial', picked]); return { ok: true, preferences: PREFS({ ...picked, tutorialCompletedAt: 9 }) }; },
    markFeatureSeen: async id => { calls.push(['mark', id]); return { ok: true, preferences: PREFS({ tutorialCompletedAt: 9, featureTutorialsSeen: [id] }) }; }, onChanged: () => () => {}, ...over };
}

test('N2-P1-2: 회원 설정을 읽는 동안 「이대로 시작」을 막고, 도착하면 한 번만 마친다', async t => {
  const d = later(), prefs = prefsFake({ snapshot: () => d.p });
  const h = await enter(t, { prefs });
  let fr = h.todo().firstrun;
  assert.deepEqual([fr.main.off, fr.then, fr.steps[0].value], [true, '설정을 불러오는 중입니다.', '설정을 불러오는 중입니다.']);
  clean(fr);
  h.face.handle('firstrun', 'start'); await settle();
  assert.ok(h.todo().firstrun, '아직 닫히지 않는다');
  assert.equal(h.storage.getItem(FIRSTRUN_KEY + ACCOUNT), null);
  d.give({ ok: true, preferences: PREFS() }); await settle();
  fr = h.todo().firstrun;
  assert.equal(fr.main.off, undefined);
  assert.deepEqual(fr.steps.slice(0, 2).map(s => s.id), ['style', 'perm']);
  h.face.handle('firstrun', 'start'); await settle();
  assert.equal(h.todo().firstrun, null);
  assert.equal(prefs.calls.filter(c => c[0] === 'completeTutorial').length, 1);
});

test('N2-P1-2: 회원 설정을 읽지 못하면 카드 안에서 다시 불러온다', async t => {
  let ok = false;
  const prefs = prefsFake({ snapshot: async () => (ok ? { ok: true, preferences: PREFS() } : { ok: false, code: 'STORAGE' }) });
  const h = await enter(t, { prefs });
  assert.deepEqual([h.todo().firstrun.steps[0].act.label, h.todo().firstrun.main.off], ['다시 불러오기', true]);
  ok = true;
  assert.equal(h.face.handle('firstrun', 'prefs-retry'), true); await settle();
  assert.equal(h.todo().firstrun.steps[0].id, 'style');
});

test('N2-P1-3: 저장을 먼저 기다리고, 실패하면 고른 값과 까닭을 남긴 채 카드를 닫지 않는다', async t => {
  const answers = [{ ok: false, code: 'STORAGE' }];
  const prefs = prefsFake();
  const good = prefs.completeTutorial;
  prefs.completeTutorial = async p => (answers.length ? (prefs.calls.push(['completeTutorial', p]), answers.shift()) : good(p));
  const h = await enter(t, { prefs });
  h.face.handle('firstrun', 'style:detailed'); h.face.handle('firstrun', 'perm:readonly'); await settle();
  h.face.handle('firstrun', 'start');
  assert.deepEqual([h.todo().firstrun.main.label, h.todo().firstrun.main.off], ['저장하는 중', true]);
  await settle();
  const fr = h.todo().firstrun;
  assert.equal(fr.error, '저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
  assert.deepEqual([fr.apply.reportStyle, fr.apply.permissionMode], ['detailed', 'readonly']);
  assert.equal(h.storage.getItem(FIRSTRUN_KEY + ACCOUNT), null, '저장이 안 됐으면 마친 것으로 적지 않는다');
  h.face.handle('firstrun', 'start'); await settle();
  assert.equal(h.todo().firstrun, null);
  assert.ok(h.storage.getItem(FIRSTRUN_KEY + ACCOUNT));
  assert.deepEqual(prefs.calls.filter(c => c[0] === 'completeTutorial').map(c => c[1]), [1, 2].map(() => ({ reportStyle: 'detailed', permissionMode: 'readonly' })));
});

test('N2-P1-3: 카드 화면에 오류 한 줄이 서고 막힌 단추는 aria-disabled다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { firstrunNodes } = await import('../renderer/solio-firstrun-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  host.append(...firstrunNodes(document, firstrunScene({ pcOn: false, prefs: PREFS(), error: '저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요.', saving: true })));
  assert.equal(host.querySelector('.fr-err').getAttribute('role'), 'alert');
  assert.equal(host.querySelector('[data-fr-main]').getAttribute('aria-disabled'), 'true');
});

test('N2-P0-1: 「이대로 시작」을 누른 뒤 계정이 바뀌면 앞 회원의 저장 답이 새 회원의 카드와 설정을 건드리지 않는다', async t => {
  const d = later(), OTHER = '60000000-0000-4000-8000-000000000006';
  const prefs = prefsFake({ completeTutorial: () => d.p });
  const h = await enter(t, { prefs });
  h.face.handle('firstrun', 'style:detailed');
  h.face.handle('firstrun', 'start'); await settle(3);
  h.face.setState({ status: 'signed-in', accountKey: OTHER, generation: 2 }); await settle(40);
  await begin(h);
  d.give({ ok: true, preferences: PREFS({ reportStyle: 'detailed', tutorialCompletedAt: 9 }) }); await settle();
  assert.equal(h.storage.getItem(FIRSTRUN_KEY + ACCOUNT), null);
  assert.equal(h.storage.getItem(FIRSTRUN_KEY + OTHER), null);
  const fr = h.todo()?.firstrun;
  assert.ok(fr, '새 회원의 카드는 그대로 선다');
  assert.deepEqual([fr.apply.reportStyle, fr.main.off], ['brief', undefined]);
});

test('390px: 고르는 줄은 560px 아래에서 두 줄로 접히고 옮겨 다니는 알약을 숨긴다', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-firstrun.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const part = css.slice(css.indexOf('@media (max-width:560px)'));
  assert.match(part, /\.fr-pick\{display:flex;flex-wrap:wrap;border-radius:16px;gap:4px;width:100%;box-sizing:border-box\}/);
  assert.match(part, /\.fr-jelly\{display:none\}/);
});

/* ── 12-04 2차 검수 회귀 ── */
test('R2-N2-P2-1: 마친 때를 적는 길이 없는 본체에서도 마친 카드가 다시 서지 않는다', async t => {
  const prefs = prefsFake({ completeTutorial: undefined, update: async p => ({ ok: true, preferences: PREFS(p) }) });
  const h = await enter(t, { prefs });
  h.face.handle('firstrun', 'start'); await settle();
  assert.ok(h.storage.getItem(FIRSTRUN_KEY + ACCOUNT));
  assert.equal(h.todo()?.firstrun ?? null, null);
  const again = await enter(t, { prefs, storage: h.storage, open: false });
  assert.deepEqual([again.todo()?.firstrun ?? null, has(again, 'setup:firstrun')], [null, false], '앱을 다시 켜도 서지 않는다');
});

test('R2-N2-P2-2: 저장하는 동안 고르는 칸과 「바꾸기」를 잠근다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { firstrunNodes } = await import('../renderer/solio-firstrun-view.mjs');
  const { document } = createMiniWindow();
  for (const saving of [true, false]) {
    const host = document.createElement('div');
    host.append(...firstrunNodes(document, firstrunScene({ pcOn: false, tasking: true, reopen: true, prefs: PREFS(), saving })));
    const all = [...host.querySelectorAll('[role="radio"]'), host.querySelector('.fr-change'), host.querySelector('.fr-close')];
    assert.ok(all.length > 6);
    for (const b of all) assert.deepEqual([b.disabled, b.getAttribute('aria-disabled')], saving ? [true, 'true'] : [false, null]);
  }
});

/* ── 12-06 로비 리디자인: 계획서 놓는 자리와 마치는 줄 ── */
test('K47: 계획서를 놓을 수 있을 때 계획서 단계는 점선 상자 하나에 그림, 안내, 「파일 고르기」를 함께 세우고, 읽는 동안에는 상자 없이 단추만 남는다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { firstrunNodes, FIRSTRUN_DROP } = await import('../renderer/solio-firstrun-view.mjs');
  const { document } = createMiniWindow();
  const host = document.createElement('div');
  host.append(...firstrunNodes(document, firstrunScene({ plan: bizEmpty(), pc: pcOf(), features: {} })));
  const plan = host.querySelector('[data-step="plan"]'), drop = plan.querySelector('[data-fr-drop]');
  assert.ok(plan.className.includes('has-drop'));
  assert.ok(drop, '놓는 자리가 선다');
  assert.equal(drop.querySelector('.fr-drop-ic').getAttribute('aria-hidden'), 'true');
  assert.equal(drop.querySelector('.fr-drop-t').textContent, FIRSTRUN_DROP.say + FIRSTRUN_DROP.kinds);
  const pick = drop.querySelector('[data-orb-arg="plan-pick"]');
  assert.ok(pick, '「파일 고르기」는 상자 안에 있다');
  assert.equal(pick.getAttribute('aria-label'), '사업계획서 파일 고르기');
  assert.equal(plan.querySelectorAll('[data-orb-arg="plan-pick"]').length, 1, '단추는 하나뿐이다');
  for (const w of Object.values(FIRSTRUN_DROP)) assert.ok(!/[·—]/.test(w), w);
  // 안내한 형식은 판별기가 실제로 받는 것이고, 받지 않는 옛 워드(.doc)를 약속하지 않는다(GPT 검수 GA5)
  assert.equal(FIRSTRUN_DROP.kinds, 'HWP, HWPX, DOCX, PDF 파일을 읽습니다');
  const { createRequire } = await import('node:module');
  const { PLAN_EXTENSIONS } = createRequire(import.meta.url)('../src/office-feature-bizplan.cjs');
  for (const ext of ['.hwp', '.hwpx', '.docx', '.pdf']) assert.ok(PLAN_EXTENSIONS.includes(ext), ext);
  assert.ok(!PLAN_EXTENSIONS.includes('.doc'));
  assert.ok(!/워드|\bDOC\b/.test(FIRSTRUN_DROP.kinds));
  // 다른 단계에는 놓는 자리가 없다
  assert.equal(host.querySelector('[data-step="pc"] [data-fr-drop]'), null);
  // 읽는 동안: 상자 없이 단추만(누를 수 없다)
  const busy = document.createElement('div');
  busy.append(...firstrunNodes(document, firstrunScene({ plan: bizEmpty(), planReading: true, pc: pcOf(), features: {} })));
  assert.equal(busy.querySelector('[data-fr-drop]'), null);
  assert.equal(busy.querySelector('[data-step="plan"] > [data-orb-arg="plan-pick"]').getAttribute('aria-disabled'), 'true');
});

test('12-06: 마치는 줄은 1px 선과 16px 여백으로 단계와 나뉘고, 창 아래에 남을 때도 카드와 같은 불투명 면이라 아래 글이 비치지 않으며, 크림색이나 노랑을 칠하지 않는다', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-firstrun.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(plain, /#portal-entry \.fr-acts\{[^}]*margin:18px -36px -26px;padding:16px 36px 24px;border-top:1px solid var\(--lobby-hair\);[^}]*background:var\(--lobby-card\)\}/);
  assert.ok(plain.includes('#portal-entry .orb-stage[data-lobby="todo"] .fr-acts{position:sticky;bottom:-56px;z-index:2}'));
  assert.ok(!/linear-gradient\(rgba\(255,250,233/.test(plain), '반투명 띠는 없다');
  assert.ok(!/255,250,233|FED027|90,64,0/i.test(plain), '노랑 위 크림색과 노란 그림자를 하드코딩하지 않는다');
  const lobby = fs.readFileSync(new URL('../renderer/solio-lobby.css', import.meta.url), 'utf8');
  assert.ok(lobby.includes('--lobby-card:#FFFFFF;') && lobby.includes('--lobby-card:#141417;'), '두 테마 모두 불투명 카드 면이 있다');
  assert.ok(plain.includes('#portal-entry .fr.dragging .fr-drop{border-style:solid;border-color:var(--lobby-ink)'), '끌어 올리면 놓는 자리가 또렷해진다');
  assert.ok(plain.includes('#portal-entry .fr-drop{display:flex;align-items:center;gap:14px;margin:12px 0 2px;padding:12px 14px 12px 16px;border:1px dashed'));
});

/* ── Fable 최종 검수 F1: 원클릭 첫 화면에서도 처음 안내를 찾을 수 있다 ── */
test('Fable F1 (2026-12-13 오늘): a new member landing on 오늘 sees 「처음 안내 시작하기」 as the thing to do now; it opens the guide and goes once the guide is done', async t => {
  const view = fakeView(), storage = memoryStorage();
  const face = createOrbFaceController({ view, options: {
    initialState: { status: 'restoring' }, onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onEnterDefault: () => ({ ok: true }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }),
    solioBizplan: bizFake(bizEmpty()).api, rooms: { pcProfile: { snapshot: async () => pcOf(), again: async () => pcOf(), seen: async () => ({ ok: true }), openStorage: async () => ({ ok: true }) } },
  }, env: { storage, setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} } });
  t.after(() => face.dispose());
  await settle();
  face.setState({ status: 'signed-in', accountKey: ACCOUNT, generation: 1 });
  await settle(30);
  // 처음 들어온 회원의 첫 화면은 오늘이고, 처음 안내가 처음 할 일의 골라진 줄이다(한 목록 설계 3-3 ⑤)
  let room = view.last().room;
  assert.deepEqual([room.prog, room.seg], ['oneclick', null], '첫 화면은 오늘');
  const go = room.today.controls.filter(c => c.go);
  assert.deepEqual([room.today.detail.id, go.map(c => [c.id, c.label])], ['setup:firstrun', [['act:setup:firstrun:start', '처음 안내 시작하기']]], '노란 단추는 처음 안내 하나뿐이다');
  assert.equal(face.handle('today-list', { act: 'c', id: go[0].id }), true);
  await settle(20);
  room = view.last().room;
  assert.ok(room.todo.firstrun, '누르면 곧바로 처음 안내가 열린다');
  assert.deepEqual(room.place, { place: 'oneclick', room: 'todo' }, '카드는 오늘의 자세히다');
  assert.equal(face.handle('firstrun', 'start'), true);
  await settle(20);
  room = view.last().room;
  assert.deepEqual([room.prog, room.todo.open, room.place], ['oneclick', false, { place: 'oneclick', room: null }], '마치면 오늘이다');
  assert.ok(!Object.values(room.today.bands).flatMap(b => b.rows).some(r => r.id === 'setup:firstrun'), '마친 뒤에는 그 줄이 없다');
});
