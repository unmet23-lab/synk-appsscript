// 개발부 「오픈소스」 작업 화면의 줄 자료와 방(office-oss-model.mjs · office-oss-room.mjs). DOM 없이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ossLine, ossStage, ossSummary, ossNumbers, ossHotNumber, ossTags, ossStatus, ossSteps, ossFailLine, ossCollectLine, ossNoticeLine, ossStep, attachesOss, ossPlanLine, ossFieldNote, ossTodoItems } from '../renderer/office-oss-model.mjs';
import { createOssRoom } from '../renderer/office-oss-room.mjs';
import { createOfficeRoom } from '../renderer/office-room.mjs';

const card = (id, extra = {}) => ({ id, name: id.replace(/^gh:|^hf:model:/, ''), url: 'https://github.com/' + id.slice(3), source: 'github', where: id + ' 쓰는 곳', how: '이렇게 쓴다.', gain: '빨라진다', effort: '하', risks: ['설치'],
  quote: 'This tool cleans noisy recordings before publishing them', license: { name: 'MIT', label: '상업 이용 됨', says: 'MIT · GitHub에 적힌 코드 라이선스' },
  numbers: { stars: 12849, weekStars: 3016, pushed: '2026-11-30', ageDays: 310 }, heavyGb: null, owner: 'ok', plan: 'ok', planWhy: '', ...extra });
const READ_ID = '20261201T020000Z-0f8e2b44-1c5d-4c5e-9d7b-1a2b3c4d0001';
const snapWith = (over = {}) => ({ ok: true, broken: false, notice: null, unseen: true, progress: null, last: null,
  list: { about: { work: '쇼핑몰', make: '비누', tools: '엑셀' }, level: 2, hidden: [], noticed: true },
  read: { id: READ_ID, at: Date.parse('2026-12-01T02:20:00Z'), level: 2, providers: ['claude'], summary: '', collected: {}, filteredLine: '모으면서 2개를 걸렀습니다.',
    filtered: [{ id: 'gh:bad/aimbot', reason: '거름 낱말: 게임 치트' }], hot: [{ id: 'gh:a/hot', name: 'a/hot', what: '영상 도구', why: '뜬다', source: 'github', numbers: { stars: 10, weekStars: 5 } }],
    fit: [card('gh:a/one'), card('gh:b/two', { plan: 'young', numbers: { stars: 3, ageDays: 12 } }), card('gh:c/three', { heavyGb: 24 })], dropped: [] }, ...over });

function fakeApi(snap) {
  const calls = [];
  return { calls, snap,
    featureSnapshot: async (f, d) => { calls.push(['snap', f, d]); return JSON.parse(JSON.stringify(snap)); },
    featureAction: async (f, d, action, args) => { calls.push([action, args]); return action === 'scan' && !snap.list.noticed && !args.confirm ? { ok: false, code: 'NOTICE' } : { ok: true }; } };
}
const tick = () => new Promise(r => setTimeout(r, 0));
async function opened(snap) {
  const api = fakeApi(snap), room = createOssRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open('dev01'); await tick(); await tick();
  return { api, room };
}

test('부서 줄: 개발부에만 붙고, 업무 상태마다 한 줄과 오른쪽 말이 있다', () => {
  assert.equal(attachesOss({ name: '개발부' }), true);
  assert.equal(attachesOss({ name: '기획부' }), false);
  assert.deepEqual(ossLine(null), { line: '우리 일에 쓸 만한 오픈소스를 골라 드립니다', when: '시작' });
  assert.equal(ossLine({ status: 'running' }).when, '조사 중');
  const done = ossLine({ status: 'completed', answer: '우리 일에 쓸 만한 것이 셋 있습니다. 하나는 이 PC에서 무겁습니다.', updatedAt: Date.parse('2026-12-01T02:20:00Z'), featureAlert: true });
  assert.equal(done.line, '우리 일에 쓸 만한 것이 셋 있습니다');
  assert.match(done.when, /^\d\d:\d\d 조사$/);
  assert.equal(done.alert, true);
  assert.equal(ossLine({ status: 'failed' }).when, '열어 보기');
});

test('화면 고르기: 읽는 중 · 깨짐 · 조사 중 · 시작 전 · 결과 · 새로 없음', () => {
  assert.equal(ossStage(null, null), 'loading');
  assert.equal(ossStage({ ok: false }, null), 'error');
  assert.equal(ossStage({ ok: true, broken: true }, null), 'broken');
  assert.equal(ossStage(snapWith(), { status: 'running' }), 'run');
  assert.equal(ossStage(snapWith({ read: null }), null), 'start');
  assert.equal(ossStage(snapWith(), null, { settings: true }), 'start');
  assert.equal(ossStage(snapWith(), null), 'result');
  const s = snapWith(); s.list.hidden = s.read.fit.map(c => c.id);
  assert.equal(ossStage(s, null), 'none');
});

test('맨 위 문장과 숫자 · 꼬리표 · 상태는 코드가 모은 칸에서만 온다', () => {
  const r = snapWith().read;
  assert.deepEqual(ossSummary(r, new Set(), '개발부'), ['우리 일에 쓸 만한 것이 셋 있습니다. 하나는 이 PC에서 무겁습니다.', '맨 위 것부터 읽고, 쓸 만하면 개발부에 계획을 맡기세요.']);
  assert.equal(ossSummary(r)[1], '맨 위 것부터 읽고, 쓸 만하면 이 부서에 계획을 맡기세요.');
  assert.equal(ossSummary(r, new Set(r.fit.map(c => c.id)))[0], '권한 것을 모두 관심 없음으로 접었습니다.');
  assert.equal(ossSummary({ ...r, fit: [] })[0], '이번에는 새로 권할 것이 없습니다.');
  assert.deepEqual(ossNumbers(r.fit[0]), ['★ 12,849', '이번 주 +3,016', '올림 11-30']);
  assert.deepEqual(ossNumbers(r.fit[1]), ['★ 3', '만든 지 12일']);
  assert.deepEqual(ossTags(r.fit[2]).map(t => t.text), ['상업 이용 됨', '이 PC에서 무거움', '들어가는 일 · 한나절']);
  assert.deepEqual(ossStatus(r.fit[1]), { text: '만든 지 12일', can: false });
  assert.deepEqual(ossStatus(r.fit[0], { hidden: true }), { text: '관심 없음', can: false });
});

test('조사 중 다섯 칸은 지난 칸 · 지금 칸 · 남은 칸이고, 지금 칸은 본체 제목을 쓴다', () => {
  const s = ossSteps({ part: 4, total: 5, title: 'README 2/5' }, 2);
  assert.deepEqual(s.map(x => x.state), ['done', 'done', 'done', 'now', '']);
  assert.equal(s[3].text, 'README 2/5');
  assert.equal(ossSteps({ part: 1 }, 1).length, 3);
  assert.equal(ossFailLine({ last: { status: 'failed', reason: 'COLLECT', proxy: true, at: Date.parse('2026-12-01T02:20:00Z') } }).endsWith('이 PC는 프록시를 거쳐 인터넷에 나가 읽지 못했습니다.'), true);
});

test('J K는 목록 끝에서 멈춘다', () => {
  const fit = snapWith().read.fit;
  assert.equal(ossStep(fit, 'gh:a/one', 1), 'gh:b/two');
  assert.equal(ossStep(fit, 'gh:a/one', -1), 'gh:a/one');
  assert.equal(ossStep(fit, 'gh:c/three', 1), 'gh:c/three');
});

test('방: 결과를 열면 첫 카드를 고르고 봤음을 한 번 적으며, J로 옮긴다', async () => {
  const { api, room } = await opened(snapWith());
  let sc = room.scene(null, { deptName: '개발부' });
  assert.equal(sc.kind, 'oss');
  assert.equal(sc.stage, 'result');
  assert.equal(sc.card.id, 'gh:a/one');
  assert.deepEqual(sc.items.map(i => i.status.text), ['맡길 수 있음', '만든 지 12일', '맡길 수 있음']);
  await tick();
  assert.equal(api.calls.filter(c => c[0] === 'seen').length, 1);
  room.scene(null, { deptName: '개발부' });
  assert.equal(api.calls.filter(c => c[0] === 'seen').length, 1);
  await room.handle({ act: 'oss-next' });
  assert.equal(room.scene(null, {}).card.id, 'gh:b/two');
});

test('방: 계획 맡기기는 확인 칸에서 고친 「어디에」를 보내고, 막힌 카드는 칸을 열지 않는다', async () => {
  const { api, room } = await opened(snapWith());
  await room.handle({ act: 'oss-plan-open', arg: 'gh:b/two' });
  assert.equal(room.scene(null, {}).dialog, undefined);
  await room.handle({ act: 'oss-plan-open', arg: 'gh:a/one' });
  assert.equal(room.scene(null, {}).dialog.where, 'gh:a/one 쓰는 곳');
  await room.handle({ act: 'oss-plan-send', fields: { 'plan-where': '상품 영상 편집' } });
  assert.deepEqual(api.calls.find(c => c[0] === 'plan'), ['plan', { provider: 'claude', repo: 'gh:a/one', where: '상품 영상 편집' }]);
  const sc = room.scene(null, {});
  assert.equal(sc.dialog, undefined);
  assert.equal(sc.card.planned, true);
});

test('방: 시작 화면의 「지금 조사」는 바뀐 우리 일을 먼저 저장하고, 안내를 본 뒤라 확인을 함께 보낸다', async () => {
  const { api, room } = await opened(snapWith({ read: null, list: { about: { work: '', make: '', tools: '' }, level: 2, hidden: [], noticed: false } }));
  assert.equal(room.scene(null, {}).stage, 'start');
  await room.handle({ act: 'oss-scan', arg: 'notice', fields: { 'about-work': '', 'about-make': '', 'about-tools': '' } });
  assert.equal(api.calls.some(c => c[0] === 'scan'), false);
  await room.handle({ act: 'oss-scan', arg: 'notice', fields: { 'about-work': '온라인 쇼핑몰', 'about-make': '', 'about-tools': '' } });
  const acts = api.calls.filter(c => c[0] !== 'snap');
  assert.deepEqual(acts[0], ['about-save', { work: '온라인 쇼핑몰', make: '', tools: '' }]);
  assert.deepEqual(acts[1], ['scan', { provider: 'claude', confirm: true }]);
});

test('방: 닫은 뒤 늦게 온 스냅숏은 버린다', async () => {
  let release;
  const api = { featureSnapshot: () => new Promise(r => { release = r; }), featureAction: async () => ({ ok: true }) };
  const room = createOssRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open('dev01');
  room.close();
  release(snapWith());
  await tick();
  assert.equal(room.departmentId, null);
});

test('뜨는 것의 대표 숫자는 늘어난 별 · 별 · 내려받기 · 좋아요 가운데 하나이고 날짜가 아니다(카본 A2)', () => {
  assert.equal(ossHotNumber({ source: 'github', numbers: { stars: 12, weekStars: 5, dayStars: 2 } }), '이번 주 +5');
  assert.equal(ossHotNumber({ source: 'github', numbers: { stars: 12, dayStars: 2, pushed: '2026-11-30' } }), '오늘 +2');
  assert.equal(ossHotNumber({ source: 'github', numbers: { stars: 1234, pushed: '2026-11-30', ageDays: 3 } }), '★ 1,234');
  assert.equal(ossHotNumber({ source: 'hf-model', numbers: { likes: 7, created: '2026-11-14' } }), '♥ 7');
  assert.equal(ossHotNumber({ source: 'hf-space', numbers: { likes: 7, downloads: 900 } }), '내려받기 900');
});

test('맨 위 문장은 여덟 · 아홉 · 열도 말로 세고, 무거운 수도 비지 않는다(카본 A5)', () => {
  const fit = Array.from({ length: 8 }, (_, i) => card('gh:a/n' + i, { heavyGb: i < 7 ? 30 : null }));
  assert.equal(ossSummary({ fit })[0], '우리 일에 쓸 만한 것이 여덟 있습니다. 일곱은 이 PC에서 무겁습니다.');
  const many = Array.from({ length: 12 }, (_, i) => card('gh:a/m' + i, { heavyGb: i < 11 ? 30 : null }));
  assert.equal(ossSummary({ fit: many })[0], '우리 일에 쓸 만한 것이 12개 있습니다. 11개는 이 PC에서 무겁습니다.');
});

test('방: 조사가 폴링 사이에 끝나도 업무가 바뀌면 본체를 다시 읽어 새 결과를 보인다(카본 A1)', async () => {
  const snap = snapWith({ read: null, progress: null });
  const { api, room } = await opened(snap);
  const snaps = () => api.calls.filter(c => c[0] === 'snap').length;
  room.scene({ id: 't1', status: 'queued', updatedAt: 1 }, {});
  const before = snaps();
  // 대기열에서 바로 끝났다. 본체에는 새 결과가 있다
  snap.read = snapWith().read;
  assert.equal(room.scene({ id: 't1', status: 'completed', updatedAt: 2 }, {}).stage, 'start');
  await tick(); await tick();
  assert.equal(snaps(), before + 1);
  assert.equal(room.scene({ id: 't1', status: 'completed', updatedAt: 2 }, {}).stage, 'result');
  await tick();
  assert.equal(snaps(), before + 1);
});

test('방: 본체 읽기가 거부되면 읽지 못했다는 화면으로 간다(카본 A3)', async () => {
  const api = { featureSnapshot: () => Promise.reject(new Error('STORAGE')), featureAction: async () => ({ ok: true }) };
  const room = createOssRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open('dev01'); await tick(); await tick();
  assert.equal(room.scene(null, {}).stage, 'error');
});

test('방: 저장 뒤 다시 읽는 사이에 방을 닫으면 조사를 보내지 않는다(카본 A4)', async () => {
  const snap = snapWith({ read: null });
  let hold = null;
  const calls = [];
  const api = {
    featureSnapshot: () => hold ? new Promise(r => { const h = hold; hold = null; h.push(() => r(JSON.parse(JSON.stringify(snap)))); }) : Promise.resolve(JSON.parse(JSON.stringify(snap))),
    featureAction: async (f, d, action, args) => { calls.push([action, d]); return { ok: true }; },
  };
  const room = createOssRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open('dev01'); await tick(); await tick();
  const waiting = [];
  hold = waiting;
  const p = room.handle({ act: 'oss-scan', arg: 'notice', fields: { 'about-work': '온라인 쇼핑몰', 'about-make': '', 'about-tools': '' } });
  await tick(); await tick();
  room.close();
  room.open('dev02'); await tick();
  waiting.forEach(f => f());
  await p;
  assert.deepEqual(calls.map(c => c[0]), ['about-save']);
});

test('로그인 · 한도 · 도구 없음으로 멈춘 조사는 부서 줄과 화면이 까닭을 말한다(Fable F3)', () => {
  const at = Date.parse('2026-12-01T03:00:00Z');
  assert.deepEqual(ossLine({ status: 'failed', reason: 'LOGIN', provider: 'codex' }), { line: 'Codex에 로그인하면 조사합니다', when: '로그인 필요' });
  assert.equal(ossLine({ status: 'failed', reason: 'LIMIT' }).when, '구독 한도');
  const snap = snapWith();
  assert.match(ossFailLine(snap, { status: 'failed', reason: 'LOGIN', provider: 'claude', updatedAt: at }), /· Claude Code에 로그인하면 조사합니다\.$/);
  assert.match(ossFailLine(snap, { status: 'failed', reason: 'NO_CLI', provider: 'codex', updatedAt: at }), /Codex를 찾지 못했거나/);
  assert.match(ossFailLine(snap, { status: 'interrupted', updatedAt: at }), /중간에 멈췄습니다/);
  // 그 뒤에 새 결과가 있으면 지난 실패는 말하지 않는다
  assert.equal(ossFailLine(snap, { status: 'failed', reason: 'LOGIN', updatedAt: snap.read.at - 1 }), '');
  // 본체가 실패를 기록한 조사는 업무가 「완료」로 끝나고, 화면은 기록의 글을 쓴다
  const rec = { ...snap, last: { status: 'failed', reason: 'COLLECT', at: at - 5000 } };
  assert.match(ossFailLine(rec, { status: 'completed', updatedAt: at }), /GitHub와 허깅페이스에 닿지 못했습니다/);
  // 기록 없이 모르는 까닭으로 멈춘 업무도 한 줄을 쓴다(Fable FA2)
  assert.match(ossFailLine({ ok: true, last: null, read: null }, { status: 'failed', reason: 'PROVIDER', updatedAt: at }), /이번에는 조사하지 못했습니다\. 잠시 뒤 다시 눌러 주세요\.$/);
});

test('덜 읽은 조사와 기록 다시 시작은 맨 위 문장 아래 한 줄로 알린다(Fable F4)', () => {
  const until = Date.parse('2026-12-01T05:20:00Z');
  assert.match(ossCollectLine({ collected: { githubLimited: true, limitedUntil: until } }), /^GitHub가 한 시간 몫을 다 써서 \d\d:\d\d까지 허깅페이스와 뜨는 목록만 봤습니다\.$/);
  assert.equal(ossCollectLine({ collected: { githubLimited: true, limitedUntil: null } }), 'GitHub 한도로 이번에는 GitHub 저장소를 권하지 못했습니다.');
  assert.equal(ossCollectLine({ collected: { missed: ['GitHub 새 저장소'] } }), 'GitHub 새 저장소는 이번에 읽지 못했습니다.');
  assert.equal(ossCollectLine({ collected: { missed: ['허깅페이스 Space', 'GitHub 뜨는 목록(주간)'] } }), '허깅페이스 Space, GitHub 뜨는 목록(주간)은 이번에 읽지 못했습니다.');
  assert.equal(ossCollectLine({ collected: { missed: [] } }), '');
  assert.match(ossNoticeLine({ notice: 'state-reset' }), /다시 보일 수 있습니다/);
});

test('방: 결과 장면에 덜 읽은 줄과 접은 카드 목록이 실린다(Fable F4 · F5)', async () => {
  const s = snapWith();
  s.read.collected = { missed: ['GitHub 새 저장소'] };
  s.list.hidden = s.read.fit.map(c => c.id);
  const { room } = await opened(s);
  const sc = room.scene(null, {});
  assert.equal(sc.stage, 'none');
  assert.deepEqual(sc.notes, ['GitHub 새 저장소는 이번에 읽지 못했습니다.']);
  assert.deepEqual(sc.hiddenItems.map(h => h.id), ['gh:a/one', 'gh:b/two', 'gh:c/three']);
});

test('방: 조사관을 바꿔도 적던 우리 일이 남는다(Fable F2)', async () => {
  const { room } = await opened(snapWith({ read: null, list: { about: { work: '', make: '', tools: '' }, level: 2, hidden: [], noticed: false } }));
  await room.handle({ act: 'oss-provider', arg: 'codex', fields: { 'about-work': '온라인 쇼핑몰', 'about-make': '비누', 'about-tools': '' } });
  const sc = room.scene(null, {});
  assert.equal(sc.provider, 'codex');
  assert.deepEqual(sc.about, { work: '온라인 쇼핑몰', make: '비누', tools: '' });
});

test('방: 읽은 판이 있으면 한 번 실패한 다시 읽기는 버리고 그 판을 둔다(Fable F7)', async () => {
  const s = snapWith({ progress: { part: 2, total: 5, title: '거릅니다' } });
  let fail = false;
  const api = { featureSnapshot: async () => (fail ? { ok: false } : JSON.parse(JSON.stringify(s))), featureAction: async () => ({ ok: true }) };
  const room = createOssRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open('dev01'); await tick(); await tick();
  assert.equal(room.scene({ id: 't', status: 'running', updatedAt: 1 }, {}).stage, 'run');
  fail = true;
  await room.handle({ act: 'oss-level', arg: '1', fields: {} });
  assert.equal(room.scene({ id: 't', status: 'running', updatedAt: 1 }, {}).stage, 'run');
});

test('방: 다시 읽기가 세 번 이어서 실패하면 읽지 못했다는 화면으로 간다(Fable FA3)', async () => {
  const s = snapWith({ progress: { part: 2, total: 5, title: '거릅니다' } });
  let fail = false;
  const api = { featureSnapshot: async () => (fail ? { ok: false } : JSON.parse(JSON.stringify(s))), featureAction: async () => ({ ok: true }) };
  const room = createOssRoom({ api, setTimer: () => 0, clearTimer: () => {} });
  room.open('dev01'); await tick(); await tick();
  fail = true;
  const task = { id: 't', status: 'running', updatedAt: 1 };
  for (const n of [2, 3]) { await room.handle({ act: 'oss-level', arg: '1', fields: {} }); assert.equal(room.scene({ ...task, updatedAt: 1 }, {}).stage, 'run', n + '번째'); }
  await room.handle({ act: 'oss-level', arg: '1', fields: {} });
  assert.equal(room.scene(task, {}).stage, 'error');
});

test('방: 화면 안의 동작은 앞의 안내를 지운다(Fable FA1)', async () => {
  const { room } = await opened(snapWith());
  await room.handle({ act: 'oss-hide', arg: 'gh:b/two' });
  assert.match(room.scene(null, {}).live, /관심 없음으로 접었습니다/);
  await room.handle({ act: 'oss-plan-open', arg: 'gh:a/one' });
  assert.equal(room.scene(null, {}).live, '');
  await room.handle({ act: 'oss-plan-send', fields: { 'plan-where': '' } });
  assert.match(room.scene(null, {}).live, /한 줄 적어 주세요/);
  await room.handle({ act: 'oss-plan-close' });
  assert.equal(room.scene(null, {}).live, '');
});

test('방: 화면 글은 사무실 판의 부서 이름을 쓴다. 이름을 바꾼 부서도 그 이름이다(Fable 최종 F1, oss-used-screen)', async () => {
  const { room } = await opened(snapWith());
  assert.equal(room.scene(null, { deptName: '마케팅부' }).say[1], '맨 위 것부터 읽고, 쓸 만하면 마케팅부에 계획을 맡기세요.');
  await room.handle({ act: 'oss-plan-open', arg: 'gh:a/one' });
  await room.handle({ act: 'oss-plan-send', fields: { 'plan-where': '상품 영상 편집' } });
  assert.equal(room.scene(null, { deptName: '마케팅부' }).live, '마케팅부에 계획을 맡겼습니다. 답은 AI 직원의 업무 카드에 옵니다.');
});

test('부서 줄: 한 번 쓴 부서는 이름을 바꿔도 「오픈소스」 줄이 남고, 사업계획서는 이름으로만 선다', async () => {
  const { officeRoom } = await import('../renderer/office-room.mjs');
  const snap = used => ({ ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null,
    departments: [{ id: 'dev01', name: '마케팅부', folder: 'C:\\work\\mk' }, { id: 'dev02', name: '개발부', folder: 'C:\\work\\dev' }, { id: 'plan01', name: '영업부', folder: 'C:\\work\\sales' }],
    tasking: { tasks: [], ...(used ? { used } : {}) } });
  // 이 시험은 오픈소스 · 사업계획서 줄만 본다. 마케팅부 「경쟁사」 · 개발부 「안 쓰는 코드 정리」(화면 연결 12-03)는 office-competitors-room · office-harness-clean-room 시험이 본다
  const features = (view, id) => view.rows.find(r => r.key === 'd:' + id).more.filter(m => m[6] === 'feature' && ['오픈소스', '사업계획서'].includes(m[1])).map(m => m[1]);
  const before = officeRoom(snap(null), {}, Date.now());
  assert.deepEqual(features(before, 'dev01'), []);
  assert.deepEqual(features(before, 'dev02'), ['오픈소스']);
  const after = officeRoom(snap(['bizplan/plan01', 'oss/dev01', 7, 'oss/']), {}, Date.now());
  assert.deepEqual(features(after, 'dev01'), ['오픈소스']);
  assert.deepEqual(features(after, 'dev02'), ['오픈소스']);
  assert.deepEqual(features(after, 'plan01'), []);
});

/* ── 둘째 판: 사업계획서에서 우리 일 가져오기(설계 8.1절). 계획서 글은 지어낸 것이다 ── */
const PLAN_ID = '20261202T010000Z-7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d0001';
const PLAN_ABOUT = { work: '꽃마중은 동네 꽃집의 남은 꽃을 저녁에 배달합니다.', make: '저녁 꽃 묶음을 팝니다.', tools: 'Flutter, Firebase' };
const planOk = (over = {}) => ({ state: 'ok', readId: PLAN_ID, at: new Date(2026, 11, 2, 10, 0).getTime(), name: '꽃마중_사업계획서.hwpx', place: 'oneclick', about: { ...PLAN_ABOUT },
  from: { work: { kind: 'label', label: '아이템 개요' }, make: { kind: 'body' }, tools: { kind: 'tools' } }, ...over });
const startSnap = (plan, about = PLAN_ABOUT, own = { work: false, make: false, tools: false }) => snapWith({ read: null, unseen: false, plan, list: { about: { ...about }, own, level: 2, hidden: [], noticed: false } });

test('둘째 판: 세 칸 위의 한 줄은 계획서 상태마다 다르고, 계획서가 없을 때만 넣는 길을 둔다', () => {
  assert.deepEqual(ossPlanLine(planOk()), { text: '12월 2일에 읽은 사업계획서 「꽃마중_사업계획서.hwpx」에서 우리 일을 가져옵니다. 고친 칸은 계획서가 바뀌어도 그대로 둡니다.', go: false });
  assert.equal(ossPlanLine(planOk({ state: 'empty' })).text, '12월 2일에 읽은 사업계획서 「꽃마중_사업계획서.hwpx」에서 우리 일을 찾지 못했습니다. 세 칸을 직접 적어 주세요.');
  assert.deepEqual(ossPlanLine({ state: 'failed' }), { text: '사업계획서 읽은 결과를 열지 못했습니다. 세 칸을 직접 적어 주세요.', go: false });
  assert.deepEqual(ossPlanLine({ state: 'none' }), { text: '사업계획서를 넣으면 세 칸을 채워 드립니다. 직접 적어도 됩니다.', go: true });
  assert.equal(ossPlanLine(null).go, true);
  // 긴 파일 이름은 40자에서 자르고, 날짜를 모르면 날짜를 빼고 쓴다
  assert.equal(ossPlanLine(planOk({ name: '가'.repeat(60), at: null })).text.startsWith('사업계획서 「' + '가'.repeat(39) + '…」에서'), true);
});

test('둘째 판: 칸 아래 한 줄 — 가져옴(어디서) · 직접 고침(되돌리기) · 직접 적음 · 계획서에 없음, 계획서가 없으면 없음', () => {
  const p = planOk();
  assert.deepEqual(ossFieldNote('work', PLAN_ABOUT.work, p), { kind: 'plan', text: '계획서의 「아이템 개요」에서 가져왔습니다.', revert: false });
  assert.equal(ossFieldNote('work', '  ' + PLAN_ABOUT.work.replace(' ', '\n') + ' ', p).kind, 'plan', '띄어쓰기와 줄바꿈 차이는 같은 글로 본다');
  assert.equal(ossFieldNote('make', PLAN_ABOUT.make, p).text, '계획서 본문에서 가져왔습니다.');
  assert.equal(ossFieldNote('tools', PLAN_ABOUT.tools, p).text, '계획서에 나온 도구 이름을 모았습니다.');
  assert.equal(ossFieldNote('work', '아침 꽃', planOk({ about: { ...PLAN_ABOUT, work: '아침 꽃' }, from: { work: { kind: 'title' } } })).text, '계획서 제목에서 가져왔습니다.');
  assert.deepEqual(ossFieldNote('work', '꽃 배달을 합니다', p), { kind: 'own', text: '직접 고친 글입니다. 계획서가 바뀌어도 그대로 둡니다.', revert: true });
  const noTools = planOk({ about: { ...PLAN_ABOUT, tools: '' } });
  assert.deepEqual(ossFieldNote('tools', '', noTools), { kind: 'none', text: '계획서에서 찾지 못했습니다.', revert: false });
  assert.deepEqual(ossFieldNote('tools', '엑셀', noTools), { kind: 'own', text: '직접 적은 글입니다.', revert: false });
  for (const state of ['none', 'empty', 'failed']) assert.equal(ossFieldNote('work', 'x', { state }), null);
  assert.equal(ossFieldNote('price', 'x', p), null);
});

test('둘째 판 방: 계획서로 채운 시작 화면, 고친 칸 되돌리기, 저장에는 본 계획서 id가 붙는다', async () => {
  const { api, room } = await opened(startSnap(planOk()));
  let sc = room.scene(null, { deptName: '개발부' });
  assert.equal(sc.stage, 'start');
  assert.deepEqual(sc.about, PLAN_ABOUT);
  assert.deepEqual(sc.say, ['사업계획서에서 우리 일을 채웠습니다.', '맞는지 보고 「지금 조사」를 누르면 쓸 만한 오픈소스를 골라 드립니다.']);
  assert.equal(sc.planLine.go, false);
  assert.deepEqual(Object.values(sc.fieldNotes).map(n => n.kind), ['plan', 'plan', 'plan']);
  assert.ok(!JSON.stringify(sc).includes('readId'), '화면 장면에는 읽은 결과 id를 싣지 않는다');
  // work를 고쳐 저장 → 본 계획서 id와 함께 보낸다
  const fields = { 'about-work': '꽃 배달을 합니다', 'about-make': PLAN_ABOUT.make, 'about-tools': PLAN_ABOUT.tools };
  await room.handle({ act: 'oss-about-save', fields });
  assert.deepEqual(api.calls.find(c => c[0] === 'about-save')[1], { work: '꽃 배달을 합니다', make: PLAN_ABOUT.make, tools: PLAN_ABOUT.tools, id: PLAN_ID });
  sc = room.scene(null, { deptName: '개발부' });
  assert.equal(sc.fieldNotes.work.kind, 'own'); assert.equal(sc.fieldNotes.work.revert, true);
  // 되돌리기는 화면 안에서 그 칸만 계획서 글로 바꾼다(본체에 보내지 않는다)
  const n = api.calls.length;
  await room.handle({ act: 'oss-from-plan', arg: 'work', fields });
  sc = room.scene(null, { deptName: '개발부' });
  assert.equal(sc.about.work, PLAN_ABOUT.work); assert.equal(sc.fieldNotes.work.kind, 'plan'); assert.equal(api.calls.length, n);
  await room.handle({ act: 'oss-from-plan', arg: 'price', fields });
  assert.equal(room.scene(null, {}).about.work, '꽃 배달을 합니다', '모르는 칸 이름이면 받은 칸 그대로');
});

test('둘째 판 방: 계획서 글 그대로면 「지금 조사」 전에 저장하지 않고, 계획서가 없으면 id 없이 저장한다', async () => {
  const a = await opened(startSnap(planOk()));
  await a.room.handle({ act: 'oss-scan', arg: 'notice', fields: { 'about-work': PLAN_ABOUT.work, 'about-make': PLAN_ABOUT.make, 'about-tools': PLAN_ABOUT.tools } });
  assert.deepEqual(a.api.calls.filter(c => c[0] !== 'snap').map(c => c[0]), ['scan']);
  const b = await opened(startSnap({ state: 'none', readId: null, about: { work: '', make: '', tools: '' }, from: {} }, { work: '', make: '', tools: '' }));
  const sc = b.room.scene(null, {});
  assert.equal(sc.planLine.go, true); assert.deepEqual(sc.fieldNotes, { work: null, make: null, tools: null });
  assert.deepEqual(sc.say[0], '우리 일을 적으면 쓸 만한 오픈소스를 골라 드립니다.');
  await b.room.handle({ act: 'oss-scan', arg: 'notice', fields: { 'about-work': '꽃집', 'about-make': '', 'about-tools': '' } });
  assert.deepEqual(b.api.calls.find(c => c[0] === 'about-save')[1], { work: '꽃집', make: '', tools: '' });
});

test('둘째 판 방: 「사업계획서 넣기」는 실제로 고친 칸만 저장하고(바뀐 것이 있을 때), 방 열기는 솔리오에 맡긴다(GPT 검수 GA1)', async () => {
  const none = { state: 'none', readId: null, about: { work: '', make: '', tools: '' }, from: {} };
  const a = await opened(startSnap(none, { work: '', make: '', tools: '' }));
  assert.equal(await a.room.handle({ act: 'oss-plan-go', fields: { 'about-work': '', 'about-make': '', 'about-tools': '' } }), true);
  assert.deepEqual(a.api.calls.filter(c => c[0] !== 'snap'), [], '바뀐 것이 없으면 보내지 않는다');
  await a.room.handle({ act: 'oss-plan-go', fields: { 'about-work': '꽃집을 합니다', 'about-make': '', 'about-tools': '' } });
  await tick();
  // 손대지 않은 make · tools는 보내지 않아, 그사이 읽기가 끝난 첫 사업계획서의 값을 빈 손님 입력으로 덮어쓰지 않는다
  assert.deepEqual(a.api.calls.find(c => c[0] === 'about-save')[1], { work: '꽃집을 합니다' });
});

test('사무실 연결: 「사업계획서 넣기」(oss-plan-go)가 사무실 방을 지나 오픈소스 방에 닿아 고친 칸만 저장하고, 열린 시장 수요 방의 mkt-plan-go도 안전하다(12-06 QA oss 8 · CA1)', async () => {
  const none = { state: 'none', readId: null, about: { work: '', make: '', tools: '' }, from: {} };
  const api = fakeApi(startSnap(none, { work: '', make: '', tools: '' }));
  const snap = { ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null, departments: [{ id: 'dev01', name: '개발부', folder: 'C:\\shop' }], tasking: { tasks: [] } };
  let changes = 0;
  const office = createOfficeRoom({ api, snapshot: () => snap, changed: () => { changes += 1; } });
  await office.handle({ act: 'feature-open', key: 'd:dev01', arg: 'oss' }); await tick(); await tick();
  assert.equal(office.scene(snap, Date.now()).feature?.kind, 'oss');
  const chBeforeOss = changes;
  assert.equal(await office.handle({ act: 'oss-plan-go', key: 'd:dev01', fields: { 'about-work': '꽃집을 합니다', 'about-make': '', 'about-tools': '' } }), true);
  await tick();
  assert.equal(changes, chBeforeOss, 'oss-plan-go는 방을 다시 그리지 않아 솔리오가 사업계획서 방을 여는 흐름을 끊지 않는다(Fable CA3)');
  assert.deepEqual(api.calls.find(c => c[0] === 'about-save')?.[1], { work: '꽃집을 합니다' });
  // 시장 수요 방을 실제로 연 상태에서 mkt-plan-go가 room.handle을 지나도 저장 · 재렌더 없이 처리한 것으로 끝난다(Fable CA1 · CA3)
  const callsBeforeMkt = api.calls.length;
  await office.handle({ act: 'feature-open', key: 'd:dev01', arg: 'market-demand' }); await tick();
  assert.equal(office.scene(snap, Date.now()).feature?.kind, 'market-demand');
  const chBeforeMkt = changes;
  assert.equal(await office.handle({ act: 'mkt-plan-go', key: 'd:dev01' }), true);
  await tick();
  assert.equal(changes, chBeforeMkt, '시장 수요 방 mkt-plan-go는 방을 다시 그리지 않는다');
  assert.deepEqual(api.calls.slice(callsBeforeMkt).filter(c => c[0] !== 'snap'), [], '시장 수요 방 mkt-plan-go는 저장 동작을 보내지 않는다');
});

test('둘째 판 방: 그사이 새 계획서를 읽으면 손대지 않은 칸만 새 글로 바뀐다', async () => {
  const { api, room } = await opened(startSnap(planOk()));
  // 손님이 work를 고쳐 화면에 둔 채(저장 전) 다른 동작으로 칸을 넘겼다
  await room.handle({ act: 'oss-provider', arg: 'codex', fields: { 'about-work': '꽃 배달을 합니다', 'about-make': PLAN_ABOUT.make, 'about-tools': PLAN_ABOUT.tools } });
  const next = { work: '꽃마중은 꽃과 디저트를 함께 배달합니다.', make: '저녁 상자를 팝니다.', tools: 'Flutter, Supabase' };
  api.snap.plan = planOk({ readId: PLAN_ID.replace('0001', '0002'), about: next }); api.snap.list.about = { ...next };
  await room.handle({ act: 'oss-level', arg: '1', fields: { 'about-work': '꽃 배달을 합니다', 'about-make': PLAN_ABOUT.make, 'about-tools': PLAN_ABOUT.tools } });
  const sc = room.scene(null, {});
  assert.deepEqual(sc.about, { ...next, work: '꽃 배달을 합니다' });
});

test('둘째 판 할 일: 깨짐 · 우리 일 비었음 · 조사 실패 · 맡기기를 기다리는 새 결과, 조사 중에는 없음', () => {
  const NOW = Date.parse('2026-12-03T00:00:00Z');
  const base = (over = {}) => ({ ...snapWith(), departmentId: 'dev01', plan: planOk(), ...over });
  const go = { id: 'open', kind: 'go', run: { prog: 'office', office: { act: 'feature-open', key: 'd:dev01', arg: 'oss' } } };
  // 새 결과: 셋 가운데 둘(a/one, c/three)이 맡길 수 있다
  const items = ossTodoItems(base(), NOW);
  assert.equal(items.length, 1);
  assert.deepEqual(items[0], { key: 'oss:dev01:read:' + READ_ID, src: 'oss', where: '오픈소스', since: Date.parse('2026-12-01T02:20:00Z'),
    say: '조사관이 고른 오픈소스 가운데 둘이 계획 맡기기를 기다립니다.', then: '모두 셋을 골랐습니다. 맨 위 것부터 읽고 쓸 만하면 계획을 맡기세요.',
    todo: '쓸 만한 오픈소스 읽어 보기', todoLine: '조사관이 고른 오픈소스 가운데 둘이 계획 맡기기를 기다립니다. 모두 셋을 골랐습니다. 맨 위 것부터 읽고 쓸 만하면 계획을 맡기세요.',
    acts: [{ ...go, label: '오픈소스에서 보기' }, { id: 'done', label: '봤어요', kind: 'mark' }] });
  // 관심 없음으로 접은 것은 세지 않는다. 맡길 것이 없으면 고른 수만 말한다
  const s1 = base(); s1.list.hidden = ['gh:a/one', 'gh:c/three'];
  assert.equal(ossTodoItems(s1, NOW)[0].say, '조사관이 우리 일에 쓸 만한 오픈소스를 하나 골랐습니다.');
  s1.list.hidden.push('gh:b/two');
  assert.deepEqual(ossTodoItems(s1, NOW), [], '모두 접었으면 할 일이 아니다');
  assert.deepEqual(ossTodoItems(base({ unseen: false }), NOW), [], '본 결과는 할 일이 아니다');
  assert.deepEqual(ossTodoItems(base({ progress: { part: 2 } }), NOW), [], '조사 중에는 없다');
  assert.deepEqual(ossTodoItems({ ok: false }, NOW), []); assert.deepEqual(ossTodoItems(null, NOW), []);
  // 깨진 설정
  assert.deepEqual(ossTodoItems(base({ broken: true }), NOW).map(x => [x.key, x.acts.map(a => a.id)]), [['oss:dev01:broken', ['open']]]);
  // 조사 실패(가장 새 성공보다 뒤): 모으지 못함(프록시) · 시간 넘김 · 조사관 답 없음
  const fail = ossTodoItems(base({ unseen: false, last: { id: 'f1', at: NOW - 60e3, status: 'failed', reason: 'COLLECT', proxy: true } }), NOW);
  assert.deepEqual(fail.map(x => [x.key, x.then, x.since]), [['oss:dev01:fail:f1', '이 PC는 프록시를 거쳐 인터넷에 나가 읽지 못했습니다. 「지금 조사」를 다시 눌러 주세요.', NOW - 60e3]]);
  assert.deepEqual(ossTodoItems(base({ unseen: false, last: { id: 'f2', at: NOW + 60e3, status: 'failed', reason: 'AI' } }), NOW)[0].since, null, '앞날의 시각은 쓰지 않는다');
  // 우리 일이 비었고 계획서도 없다: 계획서를 넣는 길을 함께 둔다
  const empty = base({ read: null, unseen: false, plan: { state: 'none' }, last: { id: 'f3', at: NOW - 1e3, status: 'failed', reason: 'ABOUT_EMPTY' } });
  empty.list = { ...empty.list, about: { work: '', make: '', tools: '' } };
  const e = ossTodoItems(empty, NOW);
  assert.deepEqual(e.map(x => [x.key, x.say, x.acts.map(a => [a.id, a.label])]), [['oss:dev01:about', '오픈소스 조사관이 우리 일을 몰라 고르지 못합니다.', [['open', '우리 일 적기'], ['plan', '사업계획서 넣기']]]]);
  assert.deepEqual(e[0].acts[1].run, { bizplan: {} });
  // 계획서는 읽었지만 세 칸을 못 찾았으면 적어 달라고만 한다
  assert.equal(ossTodoItems({ ...empty, plan: { state: 'empty' } }, NOW)[0].then, '무슨 일을 하는지 세 칸 가운데 한 칸 이상 적어 주세요.');
  // 조사를 맡긴 적도 안내를 본 적도 없는 부서는 조르지 않는다
  assert.deepEqual(ossTodoItems({ ...empty, last: null, list: { ...empty.list, noticed: false } }, NOW), []);
});

test('둘째 판 방: 친 칸 하나만 되돌려도 장면이 바뀌어 화면이 다시 그려진다(카본 A2)', async () => {
  const { room } = await opened(startSnap(planOk()));
  const before = room.scene(null, { deptName: '개발부' });
  // 화면은 칠 때 다시 짓지 않는다. 방 상태는 그대로이고 칸에만 고친 글이 있다
  const fields = { 'about-work': '꽃 배달을 합니다', 'about-make': PLAN_ABOUT.make, 'about-tools': PLAN_ABOUT.tools };
  await room.handle({ act: 'oss-from-plan', arg: 'work', fields });
  const after = room.scene(null, { deptName: '개발부' });
  assert.deepEqual(after.about, before.about, '되돌린 뒤 세 칸은 처음 그린 글과 같다');
  const sig = sc => { const { live, ...rest } = sc; return JSON.stringify(rest); };
  assert.notEqual(sig(after), sig(before), '그래도 장면이 달라 화면이 칸을 계획서 글로 다시 그린다');
  await room.handle({ act: 'oss-from-plan', arg: 'work', fields });
  assert.notEqual(sig(room.scene(null, { deptName: '개발부' })), sig(after), '두 번째 되돌리기도 다시 그린다');
});

test('둘째 판 할 일: 하나만 골랐으면 「가운데 · 모두 · 맨 위 것부터」를 쓰지 않는다(카본 A3)', () => {
  const NOW = Date.parse('2026-12-03T00:00:00Z');
  const one = hidden => { const s = { ...snapWith(), departmentId: 'dev01', plan: planOk() }; s.list.hidden = hidden; return ossTodoItems(s, NOW)[0]; };
  const can = one(['gh:b/two', 'gh:c/three']);
  assert.equal(can.say, '조사관이 고른 오픈소스 하나가 계획 맡기기를 기다립니다.');
  assert.equal(can.then, '읽어 보고 쓸 만하면 계획을 맡기세요.');
  // 둘 다 맡길 수 있으면 같은 수를 두 번 말하지 않는다(12-03 첫 화면 카드)
  const both = one(['gh:b/two']);
  assert.equal(both.say, '조사관이 고른 오픈소스 둘이 계획 맡기기를 기다립니다.');
  assert.equal(both.then, '맨 위 것부터 읽고 쓸 만하면 계획을 맡기세요.');
  const cannot = one(['gh:a/one', 'gh:c/three']);
  assert.equal(cannot.say, '조사관이 우리 일에 쓸 만한 오픈소스를 하나 골랐습니다.');
  assert.equal(cannot.then, '읽어 보세요. 이번에는 바로 맡길 수 없습니다.');
});

/* ── 12-16 원문 열기: 결과 번호와 카드 번호만 보내고, 본체가 GitHub와 허깅페이스 페이지인지 보고 기본 브라우저로 연다 ── */
test('원문 열기: 결과 번호와 카드 번호만 보내고, 단추는 GitHub와 허깅페이스의 https 주소에만 선다', async () => {
  const { api, room } = await opened(snapWith());
  assert.equal(room.scene(null, { deptName: '개발부' }).card.canOpen, true);
  await room.handle({ act: 'oss-open', arg: 'gh:a/one' });
  assert.deepEqual(api.calls.filter(c => c[0] === 'open'), [['open', { id: READ_ID, repo: 'gh:a/one' }]]);
  assert.equal(room.scene(null, {}).live, '원문을 브라우저에서 열었습니다.');
  await room.handle({ act: 'oss-open', arg: 'gh:none/such' });
  assert.equal(api.calls.filter(c => c[0] === 'open').length, 1, '결과에 없는 카드는 보내지 않는다');
  // 다른 곳의 주소와 http 주소에는 단추를 세우지 않는다(본체가 열지 않는다)
  for (const url of ['https://gitlab.com/a/one', 'http://github.com/a/one', 'https://github.com.evil.example/a', 'javascript:alert(1)']) {
    const other = await opened(snapWith({ read: { ...snapWith().read, fit: [card('gh:a/one', { url })] } }));
    assert.equal(other.room.scene(null, { deptName: '개발부' }).card.canOpen, false, url);
    await other.room.handle({ act: 'oss-open', arg: 'gh:a/one' });
    assert.equal(other.api.calls.filter(c => c[0] === 'open').length, 0, url);
  }
  const hf = await opened(snapWith({ read: { ...snapWith().read, fit: [card('hf:space:lab/voice-demo', { url: 'https://huggingface.co/spaces/lab/voice-demo' })] } }));
  assert.equal(hf.room.scene(null, { deptName: '개발부' }).card.canOpen, true);
});

test('원문 열기: 화면에는 바깥 링크(a) 대신 원문 열기 단추가 서고, 누르면 그 카드 번호를 보낸다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createOssView } = await import('../renderer/office-oss-view.mjs');
  const { OSS_CODE_SAY } = await import('../renderer/office-oss-model.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const { room } = await opened(snapWith());
  const sent = [];
  const view = createOssView(host, p => sent.push(p), document);
  view.render(room.scene(null, { deptName: '개발부' }));
  assert.equal(host.querySelectorAll('a').length, 0, '앱 창이 열지 않는 바깥 링크가 없다');
  const b = host.querySelector('[data-oss-act="oss-open"]');
  assert.ok(b, '원문 열기 단추');
  assert.equal(b.getAttribute('data-oss-arg'), 'gh:a/one');
  b.click();
  assert.deepEqual(sent.map(p => [p.act, p.arg]), [['oss-open', 'gh:a/one']]);
  for (const code of ['OFF_SOURCE', 'OPEN_FAILED']) assert.ok(OSS_CODE_SAY[code] && !/[·—]/.test(OSS_CODE_SAY[code]), code);
});

test('원문 열기(Opus 대체 검수 F1, Fable 다시 검수 FA1): 여는 동안 화면을 잠그지 않아 누른 단추에 초점이 남고, 결과는 카드의 단추 줄 바로 아래에 보인다. 여는 중에 누른 다른 원문은 보내지 않고 그 자리에 기다려 달라고 알린다', async () => {
  // 실제 창(Chromium)에는 CSS.escape가 있다. 다시 지을 때 초점 자리를 찾는 데 쓰므로 이 시험 안에서만 같은 꼴을 두고 되돌린다
  const hadCss = Object.hasOwn(globalThis, 'CSS'), oldCss = globalThis.CSS;
  globalThis.CSS = { escape: v => String(v).replace(/["\\]/g, '\\$&') };
  try {
    const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
    const { createOssView } = await import('../renderer/office-oss-view.mjs');
    const { OSS_CODE_SAY } = await import('../renderer/office-oss-model.mjs');
    const { document } = createMiniWindow(), host = document.createElement('div');
    document.body.append(host);
    const calls = [], waits = [];
    let view = null, room = null, mid = null;
    const scene = () => room.scene(null, { deptName: '개발부' });
    const api = { featureSnapshot: async () => JSON.parse(JSON.stringify(snapWith())), featureAction: (f, d, action, args) => {
      calls.push([action, args]);
      if (action !== 'open') return Promise.resolve({ ok: true });
      const b = document.activeElement;
      mid = { busy: scene().busy, focus: b?.getAttribute?.('data-oss-act') || null, off: !!b?.disabled };
      return new Promise(r => waits.push(r));
    } };
    room = createOssRoom({ api, changed: () => view?.render(scene()), setTimer: () => 0, clearTimer: () => {} });
    view = createOssView(host, p => room.handle(p), document);
    room.open('dev01'); await tick(); await tick();
    const b = host.querySelector('[data-oss-act="oss-open"]');
    b.focus(); b.click(); await tick();
    assert.deepEqual(mid, { busy: null, focus: 'oss-open', off: false }, '여는 동안 장면이 잠기지 않아 단추와 초점이 그대로다');
    b.click(); await tick();
    assert.equal(calls.filter(c => c[0] === 'open').length, 1, '거듭 누르면 앞의 답을 기다린다');
    // 여는 중에 다른 카드로 옮겨 그 원문을 누르면 보내지 않고 그 카드의 단추 줄 아래에 기다려 달라는 글을 둔다(Fable 다시 검수 FA1)
    const { LINK_WAIT_SAY } = await import('../renderer/source-link-model.mjs');
    const first = b.getAttribute('data-oss-arg'), second = snapWith().read.fit.map(c => c.id).find(id => id !== first);
    const openBtn = id => `[data-oss-act="oss-open"][data-oss-arg="${id}"]`;
    await room.handle({ act: 'oss-pick', arg: second }); await tick();
    host.querySelector(openBtn(second)).focus(); host.querySelector(openBtn(second)).click(); await tick();
    assert.equal(calls.filter(c => c[0] === 'open').length, 1, '다른 원문은 앞의 답 전에는 보내지 않는다');
    const hold = host.querySelector('[data-oss-live="near"]');
    assert.equal(hold?.textContent, LINK_WAIT_SAY);
    assert.equal(hold.previousElementSibling, host.querySelector('.oss-detail .oss-acts'), '누른 카드의 단추 줄 바로 아래다');
    assert.equal(document.activeElement, host.querySelector(openBtn(second)));
    // 앞의 카드로 돌아온 뒤 답이 온다
    await room.handle({ act: 'oss-pick', arg: first }); await tick();
    host.querySelector(openBtn(first)).focus();
    waits.shift()({ ok: false, code: 'OPEN_FAILED' }); await tick(); await tick();
    const near = host.querySelector('[data-oss-live="near"]');
    assert.ok(near && !near.hidden);
    assert.equal(near.textContent, OSS_CODE_SAY.OPEN_FAILED);
    assert.equal(near.previousElementSibling, host.querySelector('.oss-detail .oss-acts'), '카드의 단추 줄 바로 아래다');
    assert.equal([...host.querySelectorAll('[data-oss-live]')].filter(p => !p.hidden).length, 1);
    assert.equal(document.activeElement, host.querySelector('[data-oss-act="oss-open"]'), '답이 온 뒤에도 누른 단추에 초점이 남는다');
  } finally { if (hadCss) globalThis.CSS = oldCss; else delete globalThis.CSS; }
});

test('일을 시키는 단추(공용 틀과 같은 초점 지킴, 12-17): 「저장만」은 저장하는 동안 잠기고, 그동안 초점은 제목에 맡기되 보던 자리를 굴리지 않으며, 저장이 끝나면 누른 단추로 돌아온다', async t => {
  // 실제 창(Chromium)에는 CSS.escape가 있다. 다시 지을 때 초점 자리를 찾는 데 쓰므로 이 시험 안에서만 같은 꼴을 두고 되돌린다
  const hadCss = Object.hasOwn(globalThis, 'CSS'), oldCss = globalThis.CSS;
  globalThis.CSS = { escape: v => String(v).replace(/["\\]/g, '\\$&') };
  t.after(() => { if (hadCss) globalThis.CSS = oldCss; else delete globalThis.CSS; });
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createOssView } = await import('../renderer/office-oss-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  // 초점 자리는 짧은 이름으로 견주고, 화면 코드가 굴리지 말라(preventScroll) 하지 않고 준 초점을 적는다
  const name = n => (n?.dataset?.ossHead != null ? '제목' : n?.dataset?.ossAct || n?.dataset?.ossF || n?.localName);
  const proto = Object.getPrototypeOf(host), focus = proto.focus, rolled = [];
  proto.focus = function (opts) { if (opts?.preventScroll !== true) rolled.push(name(this)); return focus.call(this, opts); };
  t.after(() => { proto.focus = focus; });
  const waits = [];
  let view = null, room = null;
  const scene = () => room.scene(null, { deptName: '개발부' });
  const api = { featureSnapshot: async () => JSON.parse(JSON.stringify(snapWith({ read: null }))),
    featureAction: (f, d, action) => (action === 'about-save' ? new Promise(r => waits.push(r)) : Promise.resolve({ ok: true })) };
  room = createOssRoom({ api, changed: () => view?.render(scene()), setTimer: () => 0, clearTimer: () => {} });
  view = createOssView(host, p => room.handle(p), document);
  room.open('dev01'); await tick(); await tick();
  const q = s => host.querySelector(s), at = () => name(document.activeElement), SAVE = '[data-oss-act="oss-about-save"]';
  assert.equal(scene().stage, 'start');
  q(SAVE).focus(); rolled.length = 0; q(SAVE).click(); await tick();
  assert.equal(waits.length, 1, '우리 일을 저장하라고 보냈다');
  assert.equal(q(SAVE).disabled, true, '저장하는 동안 단추가 잠긴다');
  assert.equal(at(), '제목', '잠긴 동안 초점은 화면 밖으로 빠지지 않고 제목에 맡긴다');
  waits.shift()({ ok: true }); await tick(); await tick();
  assert.equal(q(SAVE).disabled, false);
  assert.equal(at(), 'oss-about-save', '저장이 끝나면 누른 단추로 돌아온다');
  assert.deepEqual(rolled, [], '맡기고 돌려놓는 동안 한 번도 보던 자리를 굴리지 않는다');
});

test('일을 시키는 단추(Fable F1): 「우리 일 · 단계」에서 누른 「지금 조사」를 기다린 끝에 결과 화면이 서도, 위 줄의 같은 「지금 조사」로 초점이 가지 않는다', async t => {
  const hadCss = Object.hasOwn(globalThis, 'CSS'), oldCss = globalThis.CSS;
  globalThis.CSS = { escape: v => String(v).replace(/["\\]/g, '\\$&') };
  t.after(() => { if (hadCss) globalThis.CSS = oldCss; else delete globalThis.CSS; });
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createOssView } = await import('../renderer/office-oss-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const proto = Object.getPrototypeOf(host), focus = proto.focus, rolled = [];
  proto.focus = function (opts) { if (opts?.preventScroll !== true) rolled.push(this.dataset?.ossAct || this.localName); return focus.call(this, opts); };
  t.after(() => { proto.focus = focus; });
  const waits = [];
  let view = null, room = null;
  const scene = () => room.scene(null, { deptName: '개발부' });
  const api = { featureSnapshot: async () => JSON.parse(JSON.stringify(snapWith())),
    featureAction: (f, d, action) => (action === 'scan' ? new Promise(r => waits.push(r)) : Promise.resolve({ ok: true })) };
  room = createOssRoom({ api, changed: () => view?.render(scene()), setTimer: () => 0, clearTimer: () => {} });
  view = createOssView(host, p => room.handle(p), document);
  room.open('dev01'); await tick(); await tick();
  const q = s => host.querySelector(s), SCAN = '[data-oss-act="oss-scan"]', TOP = '.oss-top ' + SCAN;
  assert.equal(scene().stage, 'result');
  assert.ok(q(TOP), '결과 화면의 위 줄에 「지금 조사」가 있다');
  q('[data-oss-act="oss-settings"]').click(); await tick(); await tick();
  assert.equal(scene().stage, 'start', '우리 일 · 단계를 열었다');
  const scan = [...host.querySelectorAll(SCAN)].find(b => !b.closest('.oss-top'));
  assert.ok(scan && !q(TOP), '시작 화면에서는 몸통에만 「지금 조사」가 있다');
  scan.focus(); rolled.length = 0; scan.click(); await tick();
  assert.equal(waits.length, 1, '조사를 맡겼다');
  assert.equal(document.activeElement?.dataset?.ossHead != null, true, '맡기는 동안 초점은 제목에 맡긴다');
  waits.shift()({ ok: true }); await tick(); await tick();
  assert.equal(scene().stage, 'result', '결과 화면으로 돌아왔다');
  assert.ok(q(TOP), '위 줄에 같은 열쇠의 「지금 조사」가 다시 섰다');
  assert.equal(document.activeElement?.closest?.('.oss-top'), null, 'Enter 한 번에 조사가 또 나가지 않게 위 줄의 「지금 조사」로 초점을 옮기지 않는다');
  assert.ok(host.contains(document.activeElement), '초점은 화면 밖으로 빠지지 않는다');
  assert.deepEqual(rolled, [], '보던 자리를 굴리지 않는다');
});

test('일을 시키는 단추(맡기기 칸, 12-17): 칸 안의 「맡기기」가 잠긴 동안 초점은 inert인 뒤 화면이 아니라 칸의 제목에 맡기고, 실패해 풀리면 그 단추로, 맡겨서 칸이 닫히면 고른 줄로 간다', async t => {
  const hadCss = Object.hasOwn(globalThis, 'CSS'), oldCss = globalThis.CSS;
  globalThis.CSS = { escape: v => String(v).replace(/["\\]/g, '\\$&') };
  t.after(() => { if (hadCss) globalThis.CSS = oldCss; else delete globalThis.CSS; });
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createOssView } = await import('../renderer/office-oss-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const name = n => (n?.dataset?.ossHead != null ? '제목' : n?.dataset?.ossAct || n?.dataset?.ossF || (n?.id ? '#' + n.id : n?.localName));
  const proto = Object.getPrototypeOf(host), focus = proto.focus, rolled = [];
  proto.focus = function (opts) { if (opts?.preventScroll !== true) rolled.push(name(this)); return focus.call(this, opts); };
  t.after(() => { proto.focus = focus; });
  const waits = [];
  let view = null, room = null;
  const scene = () => room.scene(null, { deptName: '개발부' });
  const api = { featureSnapshot: async () => JSON.parse(JSON.stringify(snapWith())),
    featureAction: (f, d, action) => (action === 'plan' ? new Promise(r => waits.push(r)) : Promise.resolve({ ok: true })) };
  room = createOssRoom({ api, changed: () => view?.render(scene()), setTimer: () => 0, clearTimer: () => {} });
  view = createOssView(host, p => room.handle(p), document);
  room.open('dev01'); await tick(); await tick();
  const q = s => host.querySelector(s), at = () => name(document.activeElement);
  const OPEN = '[data-oss-act="oss-plan-open"][data-oss-arg="gh:a/one"]', SEND = '[data-oss-act="oss-plan-send"]';
  q(OPEN).focus(); q(OPEN).click(); await tick();
  assert.ok(q('.oss-dlg'), '맡기기 칸이 열렸다');
  q(SEND).focus(); rolled.length = 0; q(SEND).click(); await tick();
  assert.equal(waits.length, 1, '계획을 맡기라고 보냈다');
  assert.equal(q(SEND).disabled, true, '맡기는 동안 단추가 잠긴다');
  assert.equal(at(), '#oss-dlg-h', '뒤 화면은 inert이니 칸의 제목에 맡긴다. 초점이 화면 밖으로 빠지지 않는다');
  waits.shift()({ ok: false }); await tick(); await tick();
  assert.ok(q('.oss-dlg'), '실패하면 칸이 그대로다');
  assert.equal(at(), 'oss-plan-send', '실패해 풀리면 누른 단추로 돌아온다');
  assert.deepEqual(rolled, [], '맡기고 돌려놓는 동안 굴리지 않는다');
  q(SEND).click(); await tick();
  assert.equal(at(), '#oss-dlg-h');
  waits.shift()({ ok: true }); await tick(); await tick();
  assert.equal(q('.oss-dlg'), null, '맡기면 칸이 닫힌다');
  assert.equal(q(OPEN), null, '맡긴 카드에는 맡기기 단추가 없다');
  assert.equal(at(), 'oss-pick', '칸이 닫히면 원래 짜임대로 고른 줄로 간다(그 카드의 맡기기 단추가 없을 때)');
  // 고른 줄이 보던 자리 밖(위)에 있어도 칸이 닫히며 그 줄로 화면을 굴리지 않는다(카본 A3)
  assert.deepEqual(rolled, [], '맡겨서 칸이 닫힐 때도 보던 자리를 굴리지 않는다');
});

test('계획서 글로 되돌리기(Fable F4, 카본 A1): 실제 창처럼 CSS.escape가 있어도, 누르면 사라지는 그 단추 대신 되돌린 칸으로 초점이 가고 화면을 굴리지 않는다', async t => {
  const hadCss = Object.hasOwn(globalThis, 'CSS'), oldCss = globalThis.CSS;
  globalThis.CSS = { escape: v => String(v).replace(/["\\]/g, '\\$&') };
  t.after(() => { if (hadCss) globalThis.CSS = oldCss; else delete globalThis.CSS; });
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createOssView } = await import('../renderer/office-oss-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const name = n => (n?.dataset?.ossHead != null ? '제목' : n?.dataset?.ossAct || n?.dataset?.ossF || n?.localName);
  const proto = Object.getPrototypeOf(host), focus = proto.focus, rolled = [];
  proto.focus = function (opts) { if (opts?.preventScroll !== true) rolled.push(name(this)); return focus.call(this, opts); };
  t.after(() => { proto.focus = focus; });
  // 손님이 「무슨 일을 하시나요」 칸을 고쳐 두어 계획서 글과 다르다. 그 칸 아래에 「계획서 글로 되돌리기」가 선다
  const api = fakeApi(startSnap(planOk(), { ...PLAN_ABOUT, work: '꽃 배달을 합니다' }, { work: true, make: false, tools: false }));
  let view = null;
  const room = createOssRoom({ api, changed: () => view?.render(room.scene(null, { deptName: '개발부' })), setTimer: () => 0, clearTimer: () => {} });
  view = createOssView(host, p => room.handle(p), document);
  room.open('dev01'); await tick(); await tick();
  const BACK = '[data-oss-act="oss-from-plan"][data-oss-arg="work"]', WORK = '[data-oss-f="about-work"]';
  assert.ok(host.querySelector(BACK), '고친 칸 아래에 되돌리기 단추가 선다');
  host.querySelector(BACK).focus(); rolled.length = 0;
  host.querySelector(BACK).click(); await tick();
  assert.equal(host.querySelector(WORK).value, PLAN_ABOUT.work, '칸이 계획서 글로 돌아갔다');
  assert.equal(host.querySelector(BACK), null, '되돌린 칸에는 되돌리기 단추가 없다');
  assert.equal(name(document.activeElement), 'about-work', '초점은 맨 위 문장이 아니라 되돌린 칸이다');
  assert.deepEqual(rolled, [], '굴리지 않는다');
});

test('맡기기 칸의 결과 글 자리(12-17): 글이 없어도 한 줄 자리를 지켜, 실패 글이 생겨도 가운데 맞춘 칸이 커지지 않아 「맡기기」가 움직이지 않는다', async t => {
  const hadCss = Object.hasOwn(globalThis, 'CSS'), oldCss = globalThis.CSS;
  globalThis.CSS = { escape: v => String(v).replace(/["\\]/g, '\\$&') };
  t.after(() => { if (hadCss) globalThis.CSS = oldCss; else delete globalThis.CSS; });
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createOssView } = await import('../renderer/office-oss-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const waits = [];
  let view = null, room = null;
  const api = { featureSnapshot: async () => JSON.parse(JSON.stringify(snapWith())),
    featureAction: (f, d, action) => (action === 'plan' ? new Promise(r => waits.push(r)) : Promise.resolve({ ok: true })) };
  room = createOssRoom({ api, changed: () => view?.render(room.scene(null, { deptName: '개발부' })), setTimer: () => 0, clearTimer: () => {} });
  view = createOssView(host, p => room.handle(p), document);
  room.open('dev01'); await tick(); await tick();
  const q = s => host.querySelector(s), spot = () => q('.oss-dlg [data-oss-live]');
  const outside = () => [...host.querySelectorAll('[data-oss-live]')].filter(p => !p.closest('.oss-dlg'));
  q('[data-oss-act="oss-plan-open"][data-oss-arg="gh:a/one"]').click(); await tick();
  assert.ok(spot(), '칸 안에 결과 글 자리가 있다');
  assert.equal(spot().hidden, false, '글이 없어도 자리를 지킨다. 숨겨 두면 글이 생길 때 칸이 커져 단추가 내려간다');
  assert.equal(spot().textContent, '');
  assert.equal(spot().hasAttribute('data-oss-keep'), true, '한 줄 높이를 지키는 자리라고 CSS에 알린다');
  assert.ok(outside().every(p => p.hidden), '칸 밖의 결과 글 자리는 글이 없으면 그대로 숨는다');
  q('[data-oss-act="oss-plan-send"]').click(); await tick();
  assert.equal(waits.length, 1, '계획을 맡기라고 보냈다');
  waits.shift()({ ok: false }); await tick(); await tick();
  assert.ok(q('.oss-dlg'), '실패하면 칸이 그대로다');
  assert.equal(spot().textContent, '하지 못했습니다. 잠시 뒤 다시 해 주세요.', '실패 글은 지켜 둔 그 자리에 선다');
  assert.equal(spot().hidden, false);
  assert.ok(outside().every(p => p.hidden && !p.textContent), '글은 칸 안 한 자리에만 선다');
  q('[data-oss-act="oss-plan-send"]').click(); await tick();
  assert.equal(spot().textContent, '', '다시 맡기는 동안 앞의 실패 글을 지운다');
  assert.equal(spot().hidden, false, '글을 지워도 자리는 그대로다');
  waits.shift()({ ok: true }); await tick(); await tick();
  assert.equal(q('.oss-dlg'), null, '맡기면 칸이 닫힌다');
  assert.equal(outside().filter(p => !p.hidden).length, 1, '맡겼다는 글은 화면의 자리에 선다');
});
