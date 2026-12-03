// 기획부 「공모전 조사관」(유료 1, 12-04) 작업 화면의 줄 자료와 방(office-contests-model.mjs · office-contests-room.mjs). DOM 없이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as M from '../renderer/office-contests-model.mjs';
import { createContestsRoom } from '../renderer/office-contests-room.mjs';
import { officeRoom } from '../renderer/office-room.mjs';

const NOW = Date.UTC(2026, 11, 4, 3, 0, 0); // 서울 12월 4일 정오
const READ_ID = '20261204T030000Z-7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d0001';
const ID = n => String(n).repeat(16).slice(0, 16);
const PICKS = [
  { id: ID('a'), title: '청년 창업 지원사업', url: 'https://k.example/a', deadline: '2026-12-09', organizer: '중소벤처기업부', amount: '최대 5천만 원', fit: 92, why: '온라인 판매 초기 기업에 맞습니다.', eligibility: ['창업 3년 이내'], checklist: ['사업자 등록증'], pros: [], cons: [],
    criteria: [{ name: '시장성', tip: '재구매율 근거를 넣습니다.' }], strategy: '반려 시장 성장세를 앞에 둡니다.', schedule: [{ when: '12월 6일', task: '계획서 초안' }], draft: '초안 요약' },
  { id: ID('b'), title: '지역 소상공인 공모', url: 'https://k.example/b', deadline: '2026-12-20', organizer: '시청', amount: '', scale: '3천만 원', fit: 71, why: '지역 판로에 맞습니다.' },
  { id: ID('c'), title: '수출 바우처', url: 'https://k.example/c', deadline: '2027-02-01', organizer: '', amount: '', fit: 40, why: '' },
];
const SNAP = (patch = {}) => ({ ok: true, feature: 'contests', departmentId: 'plan01', departmentName: '기획부', broken: false,
  list: { about: { work: '', target: '', strength: '' }, effective: { work: '반려 간식', target: '30대', strength: '국내산' }, level: 2, levelName: '꼼꼼히 비교', sources: [{ id: 'a1b2c3d4e5f6', label: '공고 피드', url: 'https://feed.example/rss' }], hidden: [] },
  plan: { ready: true, industry: ['반려 간식'], targetCustomers: ['30대'], differentiators: ['국내산'], products: [] },
  levels: [{ level: 1, name: '빠른 탐색' }, { level: 2, name: '꼼꼼히 비교' }, { level: 3, name: '심층 전략' }],
  sourcesReady: true, read: { id: READ_ID, at: NOW, level: 3, status: 'ok', summary: '', candidates: 9, sources: 1, missed: [], picks: PICKS.map(p => ({ ...p, hidden: false })) },
  last: null, unseen: true, running: false, ...patch });

function harness(answers = {}, first = SNAP()) {
  const calls = [];
  let snap = first;
  const api = {
    featureSnapshot: (f, d) => { calls.push(['snap', f, d]); return Promise.resolve(snap); },
    featureAction: (f, d, action, args) => { calls.push([action, args]); const a = answers[action]; return Promise.resolve(typeof a === 'function' ? a(args) : a ?? { ok: true }); },
    submitTask: input => { calls.push(['submitTask', input]); const a = answers.submitTask; return Promise.resolve(typeof a === 'function' ? a(input) : a ?? { ok: true }); },
  };
  let n = 0;
  const room = createContestsRoom({ api, changed: () => { n += 1; }, now: () => NOW, makeId: () => '11111111-2222-4333-8444-555555555555', setTimer: () => 0, clearTimer: () => {} });
  return { room, calls, set: s => { snap = s; }, redraws: () => n };
}
const flush = () => new Promise(r => setTimeout(r, 0));

test('모델: D-day 꼬리표는 7일 이하 붉음, 21일 이하 금빛, 지난 마감은 「마감」', () => {
  assert.deepEqual(M.contestDday('2026-12-09', NOW), { days: 5, label: 'D-5', tone: 'block', sort: 5 });
  assert.equal(M.contestDday('2026-12-20', NOW).tone, 'gold');
  assert.equal(M.contestDday('2027-02-01', NOW).tone, '');
  assert.equal(M.contestDday('2026-12-04', NOW).label, '오늘 마감');
  assert.equal(M.contestDday('2026-12-01', NOW).label, '마감');
  assert.equal(M.contestDday(null, NOW).label, '');
});

test('모델: 탭은 맞는 공모전(60점 이상) · 전체 공고 · 숨긴 공고로 나누고 적합 점수 차례다', () => {
  const s = SNAP();
  assert.deepEqual(M.contestItems(s, 'fit', NOW).map(i => i.fit), [92, 71]);
  assert.deepEqual(M.contestItems(s, 'all', NOW).map(i => i.fit), [92, 71, 40]);
  const hid = SNAP({ read: { ...s.read, picks: s.read.picks.map(p => ({ ...p, hidden: p.id === ID('a') })) } });
  assert.deepEqual(M.contestCounts(hid, NOW), { fit: 1, all: 2, hidden: 1 });
  assert.equal(M.contestItems(s, 'all', NOW)[1].scale, '3천만 원', '지원 규모는 scale이 먼저, 없으면 amount');
  assert.deepEqual(M.contestsHeadline(s, { now: NOW }), ['우리 사업에 맞는 공모전 2건을 찾았습니다.', '이 가운데 1건은 일주일 안에 마감합니다.']);
});

test('모델: 출처가 없으면 출처 안내, 결과가 없으면 다시 찾기 안내, 오류 문구는 평범한 말이다', () => {
  assert.equal(M.contestsStage(SNAP({ sourcesReady: false })), 'start');
  assert.equal(M.contestsHeadline(SNAP({ sourcesReady: false }))[0], '공고 출처를 연결하면 사업계획서에 맞는 공모전을 찾아 드립니다.');
  assert.equal(M.contestsStage(SNAP({ read: null })), 'ready');
  assert.equal(M.contestsStage(SNAP({ read: { ...SNAP().read, picks: [] } })), 'empty');
  assert.equal(M.contestsStage(SNAP({ running: true })), 'running');
  assert.equal(M.contestsStage(SNAP({ list: { ...SNAP().list, effective: { work: '', target: '', strength: '' } } })), 'about');
  assert.match(M.contestsCodeSay('NO_SOURCES'), /공고 출처/);
  assert.equal(M.contestSourceOk('http://a.example'), false);
  assert.equal(M.contestSourceOk('https://a.example/rss'), true);
});

test('부서 줄: 기획부와 한 번 쓴 부서에만 「공모전 조사관」 기능 줄이 서고, 직원 규칙 줄은 규칙 다리가 있을 때 모든 부서에 선다', () => {
  const snap = used => ({ ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null,
    departments: [{ id: 'plan01', name: '기획부', folder: 'C:\p' }, { id: 'mkt001', name: '마케팅부', folder: 'C:\m' }], tasking: { tasks: [], ...(used ? { used } : {}) } });
  const names = (v, id) => v.rows.find(r => r.key === 'd:' + id).more.filter(m => m[6] === 'feature').map(m => [m[1], m[4]]);
  assert.ok(names(officeRoom(snap(null), {}, NOW), 'plan01').some(([n, k]) => n === '공모전 조사관' && k === 'contests'));
  assert.ok(!names(officeRoom(snap(null), {}, NOW), 'mkt001').some(([n]) => n === '공모전 조사관'));
  assert.ok(names(officeRoom(snap(['contests/mkt001']), {}, NOW), 'mkt001').some(([n]) => n === '공모전 조사관'));
  assert.ok(!names(officeRoom(snap(null), {}, NOW), 'mkt001').some(([n]) => n === '직원 특징과 규칙'), '규칙 다리가 없으면 서지 않는다');
  assert.deepEqual(names(officeRoom(snap(null), { rules: true }, NOW), 'mkt001').filter(([n]) => n === '직원 특징과 규칙'), [['직원 특징과 규칙', 'employee-rules']]);
});

test('방: 1 · 2 · 3단계는 한 번 누르면 바로 바뀌고 그 단계의 설명이 따라온다', async () => {
  const h = harness();
  h.room.open('plan01'); await flush();
  let sc = h.room.scene(null);
  assert.equal(sc.level, 2);
  assert.match(sc.levelDesc, /자격/);
  const p = h.room.handle({ act: 'ct-level', arg: '3' });
  assert.equal(h.room.scene(null).level, 3, '답이 오기 전에도 고른 단계가 먼저 보인다');
  await p;
  assert.deepEqual(h.calls.find(c => c[0] === 'level'), ['level', { level: 3 }]);
  sc = h.room.scene(null);
  assert.match(sc.levelDesc, /심사 기준/);
  assert.deepEqual(sc.levels.map(l => l.label), ['1단계 빠른 탐색', '2단계 꼼꼼히 비교', '3단계 심층 전략']);
  // 실패하면 원래 단계로 돌아간다
  const bad = harness({ level: { ok: false, code: 'VALUE' } });
  bad.room.open('plan01'); await flush();
  await bad.room.handle({ act: 'ct-level', arg: '1' });
  assert.equal(bad.room.scene(null).level, 2);
});

test('방: 결과 목록, 상세의 1px 표 자료, 3단계 공략과 일정, 숨기기와 봤음', async () => {
  const h = harness();
  h.room.open('plan01'); await flush();
  const sc = h.room.scene(null);
  assert.equal(sc.stage, 'list');
  assert.deepEqual(sc.items.map(i => [i.dday, i.tone, i.fit]), [['D-5', 'block', 92], ['D-16', 'gold', 71]]);
  assert.equal(sc.detail.organizer, '중소벤처기업부');
  assert.equal(sc.detail.scale, '최대 5천만 원');
  assert.equal(sc.detail.level, 3);
  assert.equal(sc.detail.criteria[0].name, '시장성');
  assert.equal(sc.detail.schedule[0].when, '12월 6일');
  assert.deepEqual(h.calls.find(c => c[0] === 'seen'), ['seen', { readId: READ_ID }], '맞는 공모전을 보이면 봤음을 한 번 보낸다');
  h.room.scene(null);
  assert.equal(h.calls.filter(c => c[0] === 'seen').length, 1);
  await h.room.handle({ act: 'ct-next' });
  assert.equal(h.room.scene(null).detail.id, ID('b'));
  await h.room.handle({ act: 'ct-hide', arg: ID('b') });
  assert.deepEqual(h.calls.find(c => c[0] === 'hide'), ['hide', { contestId: ID('b') }]);
  await h.room.handle({ act: 'ct-tab', arg: 'hidden' });
  assert.equal(h.room.scene(null).tab, 'hidden');
  await h.room.handle({ act: 'ct-unhide', arg: ID('b') });
  assert.deepEqual(h.calls.find(c => c[0] === 'unhide'), ['unhide', { contestId: ID('b') }]);
  await h.room.handle({ act: 'ct-hide', arg: 'not-an-id' });
  assert.equal(h.calls.filter(c => c[0] === 'hide').length, 1, '번호 꼴이 아니면 보내지 않는다');
});

test('방: 출처 추가는 https 공개 주소만, 출처 빼기와 사업 요약 저장은 preload 꼴 그대로 보낸다', async () => {
  const h = harness({ 'source-add': { ok: true, source: { id: 'ffffffffffff' } } }, SNAP({ sourcesReady: false, list: { ...SNAP().list, sources: [] }, read: null }));
  h.room.open('plan01'); await flush();
  let sc = h.room.scene(null);
  assert.equal(sc.stage, 'start');
  assert.equal(sc.settingsOpen, true, '출처가 없으면 서랍이 열린 채다');
  assert.equal(sc.settings.first, true);
  await h.room.handle({ act: 'ct-source-add', fields: { 'ct-url': 'http://insecure.example', 'ct-label': '' } });
  assert.equal(h.calls.filter(c => c[0] === 'source-add').length, 0);
  assert.match(h.room.scene(null).live, /https/);
  await h.room.handle({ act: 'ct-source-add', fields: { 'ct-url': ' https://feed.example/rss ', 'ct-label': '공고 피드' } });
  assert.deepEqual(h.calls.find(c => c[0] === 'source-add'), ['source-add', { url: 'https://feed.example/rss', label: '공고 피드' }]);
  await h.room.handle({ act: 'ct-source-remove', arg: 'a1b2c3d4e5f6' });
  assert.deepEqual(h.calls.find(c => c[0] === 'source-remove'), ['source-remove', { id: 'a1b2c3d4e5f6' }]);
  await h.room.handle({ act: 'ct-about-save', fields: { 'ct-work': '반려 간식', 'ct-target': '30대', 'ct-strength': '국내산' } });
  assert.deepEqual(h.calls.find(c => c[0] === 'about-save'), ['about-save', { work: '반려 간식', target: '30대', strength: '국내산' }]);
  sc = h.room.scene(null);
  assert.deepEqual(sc.settings.about, { work: '반려 간식', target: '30대', strength: '국내산' }, '사업계획서에서 읽은 값으로 채운다');
});

test('방: 「기획부에 지원 준비 맡기기」는 prepare 초안을 펼치고 확인하면 기획부 일감(submitTask)으로 넘긴다', async () => {
  const draft = { readId: READ_ID, contestId: ID('a'), title: '청년 창업 지원사업', url: 'https://k.example/a', deadline: '2026-12-09', level: 3, text: '공모전 「청년 창업 지원사업」에 지원할 준비를 맡깁니다.' };
  const h = harness({ prepare: { ok: true, draft, draftToken: 'x' } });
  h.room.open('plan01'); await flush();
  await h.room.handle({ act: 'ct-prepare', arg: ID('a') });
  assert.deepEqual(h.calls.find(c => c[0] === 'prepare'), ['prepare', { readId: READ_ID, contestId: ID('a') }]);
  let sc = h.room.scene(null);
  assert.equal(sc.detail.handoff.text, draft.text);
  assert.equal(sc.detail.draftSummary, '초안 요약', '3단계 지원서 요약과 맡길 초안은 따로 간다');
  await h.room.handle({ act: 'ct-handoff', fields: { 'ct-draft': draft.text + '\n마감 사흘 전까지 초안을 주세요.' } });
  const sent = h.calls.find(c => c[0] === 'submitTask')[1];
  assert.deepEqual(sent, { id: '11111111-2222-4333-8444-555555555555', provider: 'claude', departmentId: 'plan01', prompt: draft.text + '\n마감 사흘 전까지 초안을 주세요.' });
  sc = h.room.scene(null);
  assert.equal(sc.detail.handoff, null);
  assert.match(sc.live, /기획부에 지원 준비를 맡겼습니다/);
});

test('방: 출처 없음(NO_SOURCES)과 결과 없음은 평범한 말로 알리고 찾아보기를 보낸다', async () => {
  const h = harness({ scan: { ok: false, code: 'NO_SOURCES' } }, SNAP({ read: null }));
  h.room.open('plan01'); await flush();
  assert.equal(h.room.scene(null).stage, 'ready');
  await h.room.handle({ act: 'ct-scan' });
  assert.deepEqual(h.calls.find(c => c[0] === 'scan'), ['scan', {}]);
  assert.equal(h.room.scene(null).live, '공고 출처를 먼저 넣어 주세요.');
});

test('경합: 방을 닫거나 다른 부서로 옮긴 뒤 늦게 온 판과 초안은 화면을 덮지 못한다', async () => {
  let release;
  const slow = new Promise(r => { release = r; });
  const calls = [];
  const api = {
    featureSnapshot: (f, d) => { calls.push(d); return d === 'plan01' && calls.length === 1 ? slow.then(() => SNAP()) : Promise.resolve(SNAP({ departmentId: d, read: null })); },
    featureAction: () => Promise.resolve({ ok: true }),
  };
  const room = createContestsRoom({ api, now: () => NOW, setTimer: () => 0, clearTimer: () => {} });
  room.open('plan01');
  room.close();
  room.open('plan02');
  await flush();
  release(); await flush();
  assert.equal(room.departmentId, 'plan02');
  assert.equal(room.scene(null).stage, 'ready', '앞 방의 늦은 판(결과 있음)이 새 방을 덮지 않는다');
  // 초안 답이 오는 사이 방을 닫으면 버린다
  let give;
  const late = new Promise(r => { give = r; });
  const api2 = { featureSnapshot: () => Promise.resolve(SNAP()), featureAction: (f, d, a) => (a === 'prepare' ? late : Promise.resolve({ ok: true })) };
  const r2 = createContestsRoom({ api: api2, now: () => NOW, setTimer: () => 0, clearTimer: () => {} });
  r2.open('plan01'); await flush();
  const p = r2.handle({ act: 'ct-prepare', arg: ID('a') });
  r2.close(); r2.open('plan01'); await flush();
  give({ ok: true, draft: { contestId: ID('a'), text: '늦은 초안' } }); await p; await flush();
  assert.equal(r2.scene(null).detail.handoff, null);
});

test('화면 문구: 가운뎃점과 줄표, 개발자 말을 쓰지 않고 글은 textContent로만 넣는다', async () => {
  const h = harness();
  h.room.open('plan01'); await flush();
  const text = JSON.stringify([h.room.scene(null), M.CONTEST_LEVELS, ['NO_SOURCES', 'COLLECT', 'AI', 'BUSY', 'LIMIT'].map(M.contestsCodeSay)]);
  for (const bad of ['·', '—', 'JSON', '프롬프트', '토큰', '노드', '파서']) assert.ok(!text.includes(bad), bad);
  const view = fs.readFileSync(new URL('../renderer/office-contests-view.mjs', import.meta.url), 'utf8');
  assert.ok(!/innerHTML/.test(view));
  assert.match(view, /J는 아래로, K는 위로 목록을 옮깁니다/);
  assert.equal((view.match(/'oss-pill'/g) || []).length >= 1, true);
  const css = fs.readFileSync(new URL('../renderer/office-contests.css', import.meta.url), 'utf8');
  assert.match(css, /grid-template-columns:340px minmax\(0,1fr\)/);
  assert.match(css, /background:rgba\(243,241,236,\.16\);color:var\(--paper\);box-shadow:inset 0 0 0 1px rgba\(243,241,236,\.32\)/);
  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  assert.match(html, /office-contests\.css/);
  const face = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(face, /<div class="biz-host oss-host fx-host" data-off-contests hidden><\/div>/);
  assert.match(face, /\['contests', '\[data-off-contests\]', createContestsView\]/);
});

/* ── 12-04 1차 검수 회귀 ── */
async function contestsView(h) {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createContestsView } = await import('../renderer/office-contests-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const view = createContestsView(host, p => h.room.handle(p), document);
  return { host, draw: () => view.render(h.room.scene(null)) };
}

test('N3-P1-5: 로그인이나 권한이 거절되면 유예 없이 앞 결과와 초안을 비운다. 일시 실패는 앞 결과를 둔다', async () => {
  for (const code of ['NOT_ALLOWED', 'AUTH_CHANGED', 'SIGN_IN_REQUIRED', 'FORBIDDEN']) {
    const h = harness({ prepare: { ok: true, draft: { contestId: ID('a'), text: '초안' } } });
    h.room.open('plan01'); await flush();
    await h.room.handle({ act: 'ct-prepare', arg: ID('a') });
    assert.equal(h.room.scene(null).detail.handoff.text, '초안');
    h.set({ ok: false, code });
    await h.room.reload();
    const sc = h.room.scene(null);
    assert.equal(sc.stage, 'error', code);
    assert.equal(sc.detail, undefined);
    assert.equal(sc.say[1], M.contestsCodeSay(code));
    h.set(SNAP());
    await h.room.reload();
    assert.equal(h.room.scene(null).detail.handoff, null, '앞 초안이 되살아나지 않는다');
  }
  const h = harness();
  h.room.open('plan01'); await flush();
  h.set({ ok: false });
  await h.room.reload();
  assert.equal(h.room.scene(null).stage, 'list');
});

test('N3-P1-6: 앞 결과가 있어도 최근 다시 찾기의 실패 이유와 앞 결과를 찾은 때를 보인다', async () => {
  const snap = SNAP({ last: { id: 'x', at: NOW + 1, status: 'failed', reason: 'COLLECT' } });
  assert.match(M.contestsRecentFail(snap), /^최근 다시 찾기는 공고를 읽지 못해 지난 결과를 보여 드립니다\. 12월 4일 오후 12시에 찾은 결과입니다\./);
  assert.match(M.contestsRecentFail(SNAP({ last: { status: 'failed', reason: 'SOURCES_FAILED' } })), /등록한 공고 출처를 모두 읽지 못해/);
  assert.equal(M.contestsRecentFail(SNAP()), '');
  assert.equal(M.contestsCodeSay('SOURCES_FAILED'), '등록한 공고 출처를 모두 읽지 못했습니다. 출처 주소나 인터넷 연결을 확인해 주세요.');
  assert.match(M.contestsHeadline(SNAP({ read: null, last: { status: 'failed', reason: 'SOURCES_FAILED' } }))[1], /등록한 공고 출처를 모두 읽지 못했습니다/);
  const h = harness({}, snap);
  h.room.open('plan01'); await flush();
  const v = await contestsView(h); v.draw();
  assert.match(v.host.querySelector('.ct-recent').textContent, /최근 다시 찾기는/);
  assert.ok(v.host.querySelector('.ct-item'), '앞 결과도 함께 보인다');
});

test('N3-P1-7: 첫 출처를 넣어도 설정 화면이 닫히지 않고, 쓰던 사업 요약은 남고 출처 칸만 빈다', async () => {
  const empty = SNAP({ sourcesReady: false, list: { ...SNAP().list, sources: [] }, read: null });
  const h = harness({ 'source-add': () => { h.set(SNAP({ read: null })); return { ok: true }; } }, empty);
  h.room.open('plan01'); await flush();
  const v = await contestsView(h); v.draw();
  const f = k => v.host.querySelector(`[data-fx-f="${k}"]`);
  f('ct-url').value = 'https://feed.example/rss'; f('ct-label').value = '피드'; f('ct-work').value = '쓰던 업종'; f('ct-target').value = '쓰던 고객'; f('ct-strength').value = '쓰던 차별점';
  const fields = Object.fromEntries(['ct-url', 'ct-label', 'ct-work', 'ct-target', 'ct-strength'].map(k => [k, f(k).value]));
  const p = h.room.handle({ act: 'ct-source-add', fields });
  v.draw();
  f('ct-strength').value = '기다리는 동안 더 쓴 차별점';
  await p; v.draw();
  const sc = h.room.scene(null);
  assert.equal(sc.stage, 'ready');
  assert.equal(sc.settingsOpen, true);
  assert.deepEqual(sc.settings.about, { work: '쓰던 업종', target: '쓰던 고객', strength: '쓰던 차별점' });
  assert.deepEqual([f('ct-url').value, f('ct-label').value], ['', '']);
  assert.deepEqual([f('ct-work').value, f('ct-strength').value], ['쓰던 업종', '기다리는 동안 더 쓴 차별점']);
});

test('N3-P1-8: 일주일 안 마감 수는 맞는 공모전(60점 이상)에서만 센다', () => {
  const s = SNAP();
  s.read.picks[2].deadline = '2026-12-06'; // 40점 공고
  assert.equal(M.contestsHeadline(s, { now: NOW })[1], '이 가운데 1건은 일주일 안에 마감합니다.');
});

test('N3-P2-1: 3단계 결과에 지원서 초안 요약만 있어도 보인다', async () => {
  const s = SNAP();
  Object.assign(s.read.picks[0], { criteria: [], strategy: '', schedule: [], draft: '요약만 있다' });
  const h = harness({}, s);
  h.room.open('plan01'); await flush();
  const v = await contestsView(h); v.draw();
  assert.match(v.host.querySelector('.ct-draftsum').textContent, /요약만 있다/);
});

test('N3-P2-2: 봤음 기록이 실패하면 다음에 다시 보내고, 성공한 뒤에는 보내지 않는다', async () => {
  let ok = false;
  const h = harness({ seen: () => ({ ok }) });
  h.room.open('plan01'); await flush();
  const n = () => h.calls.filter(c => c[0] === 'seen').length;
  h.room.scene(null); h.room.scene(null);
  assert.equal(n(), 1, '답을 기다리는 동안 겹쳐 보내지 않는다');
  await flush();
  ok = true;
  h.room.scene(null); await flush();
  assert.equal(n(), 2);
  h.room.scene(null); await flush();
  assert.equal(n(), 2);
});

test('미학: 분류는 밑줄 탭, 마감 꼬리표는 같은 폭이다', async () => {
  const h = harness();
  h.room.open('plan01'); await flush();
  const v = await contestsView(h); v.draw();
  assert.ok(v.host.querySelector('.oss-track.ct-tabs'));
  assert.ok(v.host.querySelector('.ct-levels .oss-track') && !v.host.querySelector('.ct-levels .ct-tabs'));
  const css = fs.readFileSync(new URL('../renderer/office-contests.css', import.meta.url), 'utf8');
  assert.match(css, /\.ct-dday\{[^}]*justify-content:center;min-width:56px;box-sizing:border-box/);
  assert.match(css, /\.ct-tabs button\[aria-pressed="true"\]\{border-bottom:2px solid var\(--paper\)/);
});

/* ── 12-04 2차 검수 회귀 ── */
test('R2-N3-P1-6: 동작이나 맡기기가 로그인 · 권한으로 거절되면 다시 읽지 않고 앞 결과와 초안을 바로 비운다', async () => {
  for (const code of ['NOT_ALLOWED', 'AUTH_CHANGED', 'SIGN_IN_REQUIRED', 'FORBIDDEN']) for (const how of ['hide', 'submitTask', 'seen']) {
    const h = harness({ prepare: { ok: true, draft: { contestId: ID('a'), text: '초안' } }, [how]: { ok: false, code } });
    h.room.open('plan01'); await flush();
    if (how !== 'seen') await h.room.handle({ act: 'ct-prepare', arg: ID('a') });
    const snaps = () => h.calls.filter(c => c[0] === 'snap').length, before = snaps();
    if (how === 'hide') await h.room.handle({ act: 'ct-hide', arg: ID('a') });
    else if (how === 'submitTask') await h.room.handle({ act: 'ct-handoff', fields: { 'ct-draft': '초안' } });
    else { h.room.scene(null); await flush(); }
    assert.equal(snaps(), before, '재조회를 건너뛴다');
    const sc = h.room.scene(null);
    assert.deepEqual([sc.stage, sc.detail, sc.busy], ['error', undefined, null], code + how);
    h.set(SNAP()); await h.room.reload();
    assert.equal(h.room.scene(null).detail.handoff, null);
  }
});

test('R2-N3-P1-7: 출처 목록을 읽지 못한 화면에는 「결과로 돌아가기」가 없다', async () => {
  for (const [broken, want] of [[true, false], [false, true]]) {
    const h = harness({}, SNAP({ broken }));
    h.room.open('plan01'); await flush();
    if (!broken) await h.room.handle({ act: 'ct-settings' });
    const v = await contestsView(h); v.draw();
    assert.ok(v.host.querySelector('.ct-settings'));
    assert.equal(v.host.textContent.includes('결과로 돌아가기'), want);
  }
});

test('R2-N3-P2-1: 맡기는 동안 준비 글을 잠그고, 실패하면 풀린다', async () => {
  let give;
  const h = harness({ prepare: { ok: true, draft: { contestId: ID('a'), text: '초안' } }, submitTask: () => new Promise(r => { give = r; }) });
  h.room.open('plan01'); await flush();
  await h.room.handle({ act: 'ct-prepare', arg: ID('a') });
  const v = await contestsView(h); v.draw();
  const t = () => v.host.querySelector('[data-fx-f="ct-draft"]');
  assert.ok(!t().readOnly);
  const p = h.room.handle({ act: 'ct-handoff', fields: { 'ct-draft': '고친 초안' } }); v.draw();
  assert.equal(t().readOnly, true);
  give({ ok: false, code: 'STORAGE' }); await p; v.draw();
  assert.ok(!t().readOnly);
});

test('R2-N3-P2-6: 살핀 공고 수에는 숨긴 공고도 든다', () => {
  const say = picks => M.contestsHeadline(SNAP({ read: { ...SNAP().read, picks } }), { now: NOW })[0];
  assert.equal(say([{ ...PICKS[0], hidden: true }]), '공고 1건을 살폈고, 모두 숨겨 두었습니다.');
  assert.equal(say([{ ...PICKS[0], hidden: true }, { ...PICKS[2], hidden: false }]), '공고 2건을 살폈고, 맞는 공모전은 모두 숨겨 두었습니다.');
  assert.equal(say([{ ...PICKS[2], hidden: false }]), '공고 1건을 살폈지만 적합 60점을 넘는 공모전은 없었습니다.');
});

test('R2-N3-P2-7: 마감한 공고는 진행 중 공고 뒤에, 최근 마감한 것부터 선다', () => {
  const item = (title, deadline) => ({ id: title, title, fit: 80, deadline });
  const s = SNAP({ read: { ...SNAP().read, picks: [item('오래전', '2026-11-01'), item('어제', '2026-12-03'), item('나중', '2027-03-01')] } });
  assert.deepEqual(M.contestItems(s, 'all', NOW).map(i => i.title), ['나중', '어제', '오래전']);
});
