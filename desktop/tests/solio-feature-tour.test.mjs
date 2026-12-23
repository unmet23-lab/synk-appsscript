// 솔리오 기본 6(12-04): 처음 안내의 보고 스타일 · 실행 권한 단계, 기능별 첫 진입 안내 한 장, 설정 방의 보고 스타일 · 실행 권한 줄. DOM 없이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from './fixtures/orb-face-source.mjs';
import { firstrunScene, firstrunPrefsSteps } from '../renderer/solio-firstrun.mjs';
import { FEATURE_TOURS, TOUR_FEATURES, REPORT_EXAMPLES, featureTourScene, createFeatureTourGate } from '../renderer/solio-feature-tour.mjs';
import { settingsRoom, solioPrefsRows } from '../renderer/solio-rooms.mjs';
import { createOrbRooms } from '../renderer/orb-rooms.mjs';

const flush = () => new Promise(r => setTimeout(r, 0));
const PREFS = (patch = {}) => ({ reportStyle: 'brief', permissionMode: 'confirm', tutorialCompletedAt: null, featureTutorialsSeen: [], updatedAt: null, ...patch });
function prefsApi(start = PREFS(), answers = {}) {
  let p = start;
  const calls = [];
  const listeners = [];
  const api = {
    snapshot: () => { calls.push(['snapshot']); return Promise.resolve({ ok: true, preferences: { ...p } }); },
    update: patch => { calls.push(['update', patch]); if (answers.update) return Promise.resolve(answers.update); p = { ...p, ...patch, updatedAt: 1 }; return Promise.resolve({ ok: true, preferences: { ...p } }); },
    completeTutorial: input => { calls.push(['completeTutorial', input]); p = { ...p, ...input, tutorialCompletedAt: 2 }; return Promise.resolve({ ok: true, preferences: { ...p } }); },
    markFeatureSeen: id => { calls.push(['markFeatureSeen', id]); if (answers.mark) return answers.mark(id); p = { ...p, featureTutorialsSeen: [...p.featureTutorialsSeen, id] }; return Promise.resolve({ ok: true, preferences: { ...p } }); },
    resetTutorials: () => { calls.push(['resetTutorials']); p = { ...p, tutorialCompletedAt: null, featureTutorialsSeen: [] }; return Promise.resolve({ ok: true, preferences: { ...p } }); },
    onChanged: fn => { listeners.push(fn); return () => listeners.splice(listeners.indexOf(fn), 1); },
  };
  return { api, calls, fire: () => listeners.forEach(f => f()), listeners, set: v => { p = v; } };
}

test('처음 안내: 회원 설정이 없으면(PC 앱 밖) 예전 카드 그대로다', () => {
  const sc = firstrunScene({ pcOn: false });
  assert.ok(!sc.steps.some(s => s.id === 'style' || s.id === 'perm'));
  assert.equal(sc.apply.reportStyle, undefined);
  assert.equal(sc.then, '추천대로 채워 두었습니다. 「이대로 시작」을 누르면 이대로 씁니다.');
});

test('처음 안내: PC 앱 본체가 회원 설정을 주면 보고 스타일과 실행 권한이 맨 앞에 늘 보이고 「이대로 시작」이 고른 값을 담는다', () => {
  const sc = firstrunScene({ pcOn: false, prefs: PREFS() });
  assert.deepEqual(sc.steps.slice(0, 2).map(s => [s.no, s.id, s.name]), [['01', 'style', '보고 스타일'], ['02', 'perm', '실행 권한']]);
  assert.deepEqual(sc.steps[0].pick.options.map(o => [o.label, o.on]), [['상세하게', false], ['간략하게', true], ['더 간략하게', false]]);
  assert.deepEqual(sc.steps[1].pick.options.map(o => o.label), ['보고만 받기', '실행 전 확인', '정한 범위 자동 실행']);
  assert.equal(sc.steps[0].note, '예시: ' + REPORT_EXAMPLES.brief);
  assert.match(sc.steps[1].note, /튜토리얼 이후에도 앱 설정에서 언제든 바꿀 수 있습니다/);
  assert.equal(sc.main.label, '이대로 시작');
  assert.match(sc.then, /보고 스타일과 실행 권한을 고른 뒤/);
  assert.deepEqual([sc.apply.reportStyle, sc.apply.permissionMode], ['brief', 'confirm']);
  // 고를 때마다 실제 보고 예시가 바뀐다
  const detailed = firstrunScene({ pcOn: false, prefs: PREFS(), choice: { reportStyle: 'detailed', permissionMode: 'readonly' } });
  assert.equal(detailed.steps[0].note, '예시: ' + REPORT_EXAMPLES.detailed);
  assert.notEqual(REPORT_EXAMPLES.detailed, REPORT_EXAMPLES.ultrabrief);
  assert.equal(firstrunScene({ pcOn: false, prefs: PREFS(), choice: { reportStyle: 'ultrabrief' } }).steps[0].note, '예시: ' + REPORT_EXAMPLES.ultrabrief);
  assert.deepEqual([detailed.apply.reportStyle, detailed.apply.permissionMode], ['detailed', 'readonly']);
  // 잘못된 값은 회원 설정이나 기본값으로 돌아간다
  assert.equal(firstrunPrefsSteps(PREFS({ reportStyle: 'x' }), { reportStyle: 'y' }).reportStyle, 'brief');
});

test('기능별 첫 진입 안내: 대상 기능 열하나마다 제목, 하는 일 한 문장, 번호 붙은 핵심 세 줄이 있다', () => {
  assert.deepEqual([...TOUR_FEATURES].sort(), ['auto-reply', 'branding', 'competitors', 'contests', 'employee-rules', 'export', 'harness-clean', 'homepage', 'market-demand', 'pc-audit', 'workflows'].sort());
  for (const id of TOUR_FEATURES) {
    const sc = featureTourScene(id, PREFS({ reportStyle: 'ultrabrief', permissionMode: 'auto_scoped' }));
    assert.equal(sc.points.length, 3, id);
    assert.deepEqual(sc.points.map(p => p.no), ['01', '02', '03']);
    assert.deepEqual(sc.prefs, [{ name: '보고 스타일', value: '더 간략하게' }, { name: '실행 권한', value: '정한 범위 자동 실행' }]);
    assert.equal(sc.note, '설정에서 언제든 바꿀 수 있습니다.');
    assert.equal(sc.main.label, '이해하고 시작하기');
    assert.ok(!('close' in sc) && !('skip' in sc), '건너뛰기 단추가 없다');
    const text = JSON.stringify(FEATURE_TOURS[id]);
    for (const bad of ['·', '—', 'JSON', '프롬프트', '토큰', '노드', '파서', 'SHA']) assert.ok(!text.includes(bad), `${id}: ${bad}`);
  }
  assert.equal(featureTourScene('oss'), null);
});

test('문지기: 처음 여는 기능이면 안내가 먼저 서고, 「이해하고 시작하기」가 저장되면 바로 본 화면이며 다시 서지 않는다', async () => {
  const h = prefsApi();
  let n = 0;
  const gate = createFeatureTourGate({ api: h.api, changed: () => { n += 1; } });
  assert.equal(gate.scene('contests'), null, '설정을 아직 모르면 막지 않는다');
  gate.sync('acct-a'); await flush();
  assert.equal(gate.needs('contests'), true);
  assert.equal(gate.scene('contests').title, '공모전 조사관');
  assert.equal(gate.scene('oss'), null, '안내가 없는 기능은 그대로 연다');
  const p = gate.complete('contests');
  assert.equal(gate.scene('contests').main.label, '저장하는 중');
  assert.equal(await p, true);
  assert.deepEqual(h.calls.find(c => c[0] === 'markFeatureSeen'), ['markFeatureSeen', 'contests']);
  assert.equal(gate.scene('contests'), null);
  assert.equal(await gate.complete('contests'), false, '이미 본 기능은 다시 보내지 않는다');
  assert.equal(h.calls.filter(c => c[0] === 'markFeatureSeen').length, 1);
  assert.equal(gate.needs('workflows'), true);
  assert.ok(n > 0);
});

test('문지기: 저장에 실패하면 안내가 남고 까닭을 알린다. 계정이 바뀌면 앞 계정의 늦은 답을 버린다', async () => {
  let give;
  const h = prefsApi(PREFS(), { mark: () => new Promise(r => { give = r; }) });
  const gate = createFeatureTourGate({ api: h.api });
  gate.sync('acct-a'); await flush();
  const p = gate.complete('workflows');
  gate.sync('acct-b');
  give({ ok: true, preferences: PREFS({ featureTutorialsSeen: ['workflows'] }) });
  assert.equal(await p, false);
  await flush();
  assert.equal(gate.needs('workflows'), true, '앞 계정의 답이 새 계정을 「봤음」으로 바꾸지 않는다');
  const bad = prefsApi(PREFS(), { mark: () => Promise.resolve({ ok: false, code: 'STORAGE' }) });
  const g2 = createFeatureTourGate({ api: bad.api });
  g2.sync('acct-a'); await flush();
  assert.equal(await g2.complete('export'), false);
  assert.match(g2.scene('export').error, /저장하지 못했습니다/);
  g2.sync(null);
  assert.equal(g2.prefs(), null, '로그아웃하면 회원 설정을 버린다');
  // 다른 곳에서 바뀌면 다시 읽는다
  const h3 = prefsApi(PREFS({ featureTutorialsSeen: ['pc-audit'] }));
  const g3 = createFeatureTourGate({ api: h3.api });
  g3.sync('acct-a'); await flush();
  assert.equal(g3.needs('pc-audit'), false);
  h3.set(PREFS());
  h3.fire(); await flush();
  assert.equal(g3.needs('pc-audit'), true);
  g3.dispose();
  assert.equal(h3.listeners.length, 0, 'dispose가 듣기를 푼다');
});

test('문지기: 본체가 모르는 기능(VALUE)이면 안내에 갇히지 않고 이번 로그인 동안만 넘어간다', async () => {
  const h = prefsApi(PREFS(), { mark: () => Promise.resolve({ ok: false, code: 'VALUE' }) });
  const gate = createFeatureTourGate({ api: h.api });
  gate.sync('acct-a'); await flush();
  assert.equal(gate.scene('auto-reply').title, '자동 답장 비서');
  assert.equal(await gate.complete('auto-reply'), true);
  await gate.reload();
  assert.equal(gate.needs('auto-reply'), false, '다시 읽어도 서지 않는다');
  gate.reset(); await flush();
  assert.equal(gate.needs('auto-reply'), true, '안내를 되돌리면 다시 선다');
});

test('설정 방: 회원 설정이 있을 때만 「보고 스타일과 실행 권한」 · 「기능별 처음 안내」 줄이 선다', () => {
  const without = settingsRoom({ env: {} }, {}, 0);
  assert.ok(!without.rows.some(r => r.key === 'prefs' || r.key === 'tours'), '예전 설정 방 그대로다');
  const rows = solioPrefsRows({ ok: true, preferences: PREFS({ reportStyle: 'detailed', featureTutorialsSeen: ['contests', 'workflows'] }) });
  assert.deepEqual(rows.map(r => r.key), ['prefs', 'tours']);
  assert.equal(rows[0].mid, '상세하게 보고, 실행 전 확인');
  assert.deepEqual(rows[0].more[0], ['pick', '보고 스타일', [['상세하게', 'detailed'], ['간략하게', 'brief'], ['더 간략하게', 'ultrabrief']], 'detailed', '', 'prefs-style']);
  assert.deepEqual(rows[0].more[2], ['pick', '실행 권한', [['보고만 받기', 'readonly'], ['실행 전 확인', 'confirm'], ['정한 범위 자동 실행', 'auto_scoped']], 'confirm', '', 'prefs-perm']);
  assert.equal(rows[1].mid, '기능 2개의 안내를 봤습니다');
  assert.deepEqual(rows[1].more.find(m => m[0] === 'acts')[1][0].slice(0, 2), ['기능별 처음 안내 다시 보기', 'prefs-tours-reset']);
  const withRows = settingsRoom({ env: {}, solioPrefs: { ok: true, preferences: PREFS() } }, {}, 0);
  assert.ok(withRows.rows.some(r => r.key === 'prefs') && withRows.rows.some(r => r.key === 'tours'));
  assert.equal(solioPrefsRows({ loading: true })[0].mid, '불러오는 중입니다');
  for (const r of rows) assert.ok(!JSON.stringify(r).includes('·') && !JSON.stringify(r).includes('—'));
});

test('설정 방: 보고 스타일과 실행 권한은 한 번 누르면 바로 저장되고, 「다시 보기」는 처음 안내를 모두 되돌린다', async () => {
  const h = prefsApi();
  let n = 0;
  const rooms = createOrbRooms({ pc: { solioPrefs: h.api }, changed: () => { n += 1; } });
  rooms.open('settings');
  rooms.scene({ aside: 'settings', member: true });
  await flush();
  let set = rooms.scene({ aside: 'settings', member: true }).settings;
  assert.equal(set.rows.find(r => r.key === 'prefs').mid, '간략하게 보고, 실행 전 확인');
  await rooms.handle({ key: 'prefs', act: 'prefs-style', arg: 'ultrabrief' });
  assert.deepEqual(h.calls.find(c => c[0] === 'update'), ['update', { reportStyle: 'ultrabrief' }]);
  await rooms.handle({ key: 'prefs', act: 'prefs-perm', arg: 'auto_scoped' });
  assert.deepEqual(h.calls.filter(c => c[0] === 'update').at(-1), ['update', { permissionMode: 'auto_scoped' }]);
  set = rooms.scene({ aside: 'settings', member: true }).settings;
  assert.equal(set.rows.find(r => r.key === 'prefs').mid, '더 간략하게 보고, 정한 범위 자동 실행');
  await rooms.handle({ key: 'prefs', act: 'prefs-style', arg: 'nope' });
  assert.equal(h.calls.filter(c => c[0] === 'update').length, 2, '정해진 값이 아니면 보내지 않는다');
  await rooms.handle({ key: 'tours', act: 'prefs-tours-reset', arg: '' });
  assert.ok(h.calls.some(c => c[0] === 'resetTutorials'));
  assert.ok(n > 0);
  // 손님(회원 아님)에게는 줄이 없다
  const guest = createOrbRooms({ pc: { solioPrefs: prefsApi().api } });
  guest.open('settings');
  assert.ok(!guest.scene({ aside: 'settings', member: false }).settings.rows.some(r => r.key === 'prefs'));
});

test('연결: 컨트롤러가 처음 안내에 회원 설정을 넘기고 「이대로 시작」이 completeTutorial로 저장하며, 런처가 세 다리를 넘긴다', () => {
  const ctl = fs.readFileSync(new URL('../renderer/orb-face.mjs', import.meta.url), 'utf8');
  assert.match(ctl, /prefsApi\.completeTutorial\(picked\)/);
  assert.ok(!/void Promise\.resolve\(\)\.then\(\(\) => prefsApi\.completeTutorial/.test(ctl), '저장을 기다리지 않고 닫는 길이 없다');
  assert.match(ctl, /firstrunScene\(\{ reopen: !!memo && fr\.open, prefs,/);
  assert.match(ctl, /what === 'style'/);
  assert.match(ctl, /createOfficeRoom\(\{ api: readApi\.office, rulesApi, tour,/);
  const launcher = fs.readFileSync(new URL('../renderer/launcher.mjs', import.meta.url), 'utf8');
  assert.match(launcher, /solioPrefs:bridge\?\.solioPrefs\|\|null,solioWorkflow:bridge\?\.solioWorkflow\|\|null,officeRules:bridge\?\.officeRules\|\|null/);
  const view = fs.readFileSync(new URL('../renderer/solio-feature-tour.mjs', import.meta.url), 'utf8');
  assert.ok(!/innerHTML/.test(view));
  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  assert.match(html, /solio-feature-tour\.css/);
  const face = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(face, /data-off-tour hidden/);
  // 사무실 밖의 두 기능: 내 PC 진단 판 위와 작업 지침 내보내기 창 앞
  assert.match(face, /<div class="ftour-host" data-pc-tour hidden><\/div><section data-pc-audit="pc" hidden><\/section>/);
  assert.match(face, /auditViews\.pc\.show\(asideOn\('pc'\) && !pcTour \? s\.billingOwner : null\);/);
  assert.match(ctl, /if \(kind === 'export' && tour\.needs\('export'\)\) \{ exportTourWant = true; render\(\); return; \}/);
  assert.match(ctl, /case 'feature-tour': return featureTourAct\(payload\);/);
  // 사무실 기능 화면은 office-room이 장면에 안내를 싣는다
  const office = fs.readFileSync(new URL('../renderer/office-room.mjs', import.meta.url), 'utf8');
  // 읽기 전용 설치판에 발송과 초안을 안내하는 기존 자동 답장 비서 설명을 띄우지 않는다.
  assert.match(office, /const tourScene = opened && tour && !\(mailBriefOnly && opened\.kind === REPLY_FEATURE\) \? tour\.scene\(opened\.kind\) : null;/);
  assert.match(office, /if \(p\.act === 'tour-done'\) \{ if \(tour\) await tour\.complete\(String\(p\.arg \|\| ''\)\); changed\(\); return true; \}/);
});

test('사무실 기능 화면: 처음 여는 기능이면 장면에 안내가 실리고, 「이해하고 시작하기」 뒤에는 본 화면만 남는다', async () => {
  const { createOfficeRoom } = await import('../renderer/office-room.mjs');
  const h = prefsApi();
  const gate = createFeatureTourGate({ api: h.api });
  gate.sync('acct-a'); await flush();
  const snap = { ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null,
    departments: [{ id: 'plan01', name: '기획부', folder: 'C:\p' }], tasking: { tasks: [] } };
  const api = { featureSnapshot: () => Promise.resolve({ ok: true, sourcesReady: false, list: { about: {}, effective: {}, level: 2, sources: [], hidden: [] }, plan: {}, read: null }), featureAction: () => Promise.resolve({ ok: true }) };
  const office = createOfficeRoom({ api, tour: gate, snapshot: () => snap });
  await office.handle({ act: 'feature-open', key: 'd:plan01', arg: 'contests' }); await flush();
  let f = office.scene(snap, Date.now()).feature;
  assert.equal(f.kind, 'contests');
  assert.equal(f.tour.title, '공모전 조사관');
  await office.handle({ act: 'tour-done', arg: 'contests' });
  f = office.scene(snap, Date.now()).feature;
  assert.equal(f.tour, undefined);
  assert.equal(f.stage, 'start');
});

test('같은 부서에서 자동 답장 안내는 일반 화면에만 뜨고 보고 전용 화면은 바로 열린다', async () => {
  const { createOfficeRoom } = await import('../renderer/office-room.mjs');
  for (const mailBriefOnly of [false, true]) {
    const snap = { ok: true, available: true, mailBriefOnly, state: { sessions: [] }, assignments: {}, settings: {}, roots: {},
      departments: [{ id: 'oper01', name: '운영부', compartment: 'company', folder: 'C:\\company' }], tasking: { tasks: [] } };
    const api = { async featureSnapshot() {
      return { ok: true, brief: { only: mailBriefOnly, providers: [], connected: false, on: false },
        list: { mail: { rules: [] }, sns: { rules: [], pages: [] } }, drafts: [], tones: [], pendingCount: 0 };
    } };
    const seen = [];
    const room = createOfficeRoom({ api, tour: { scene(kind) { seen.push(kind); return { kind }; } }, snapshot: () => snap });
    room.scene(snap, Date.now());
    assert.equal(room.openFeature('auto-reply', 'oper01', { strictDept: true }), true);
    await flush();
    const f = room.scene(snap, Date.now()).feature;
    assert.equal(f.kind, 'auto-reply');
    assert.equal(f.tour?.kind, mailBriefOnly ? undefined : 'auto-reply');
    assert.deepEqual(seen, mailBriefOnly ? [] : ['auto-reply']);
    if (mailBriefOnly) assert.equal(f.briefOpen, true);
    room.dispose?.();
  }
});

/* ── 12-04 1차 검수 회귀 ── */
test('N2-P0-1: 다른 계정을 위해 보낸 설정 저장 답은 지금 계정의 설정을 덮지 못한다', async () => {
  const gate = createFeatureTourGate({ api: prefsApi().api });
  gate.sync('acct-a'); await flush();
  gate.sync('acct-b'); await flush();
  assert.equal(gate.accept({ ok: true, preferences: PREFS({ reportStyle: 'detailed' }) }, 'acct-a'), false);
  assert.equal(gate.prefs().reportStyle, 'brief');
  assert.equal(gate.accept({ ok: true, preferences: PREFS({ reportStyle: 'detailed' }) }, 'acct-b'), true);
  assert.equal(gate.prefs().reportStyle, 'detailed');
  gate.sync(null);
  assert.equal(gate.accept({ ok: true, preferences: PREFS() }), false, '로그아웃한 뒤에는 받지 않는다');
});

test('N2-P1-4: 안내를 되돌린 뒤 늦게 온 markFeatureSeen 답은 안내를 다시 「봤음」으로 만들지 못한다', async () => {
  for (const how of ['reset', 'accept']) {
    let give;
    const h = prefsApi(PREFS(), { mark: () => new Promise(r => { give = r; }) });
    const gate = createFeatureTourGate({ api: h.api });
    gate.sync('acct-a'); await flush();
    const p = gate.complete('contests');
    if (how === 'reset') gate.reset(); else gate.accept({ ok: true, preferences: PREFS() }, 'acct-a', { reset: true });
    assert.equal(gate.scene('contests').main.off, false, '되돌린 안내는 바로 다시 누를 수 있다');
    give({ ok: true, preferences: PREFS({ featureTutorialsSeen: ['contests'] }) });
    assert.equal(await p, false);
    await flush();
    assert.equal(gate.needs('contests'), true, how);
  }
});

test('N2-P1-4: 설정 방의 「다시 보기」가 성공하면 문지기에 되돌림으로 알린다. 계정이 바뀐 뒤의 답은 알리지 않는다', async () => {
  const h = prefsApi(PREFS({ featureTutorialsSeen: ['contests'] }));
  const seen = [];
  let account = 'acct-a';
  const rooms = createOrbRooms({ pc: { solioPrefs: h.api }, tour: { accept: (...a) => seen.push(a) }, accountKey: () => account });
  rooms.open('settings'); rooms.scene({ aside: 'settings', member: true }); await flush();
  await rooms.handle({ key: 'tours', act: 'prefs-tours-reset', arg: '' });
  assert.equal(seen.length, 1);
  assert.deepEqual([seen[0][1], seen[0][2]], ['acct-a', { reset: true }]);
  const p = rooms.handle({ key: 'prefs', act: 'prefs-style', arg: 'detailed' });
  account = 'acct-b';
  await p;
  assert.equal(seen.length, 1);
});

test('N2-P1-5: 설정 방을 연 채 손님이 되었다가 다시 로그인하면 회원 설정을 다시 읽는다', async () => {
  const h = prefsApi();
  const rooms = createOrbRooms({ pc: { solioPrefs: h.api } });
  const mid = member => rooms.scene({ aside: 'settings', member }).settings.rows.find(r => r.key === 'prefs')?.mid;
  rooms.open('settings'); mid(true); await flush();
  assert.equal(mid(true), '간략하게 보고, 실행 전 확인');
  rooms.accountChanged(); await flush();
  assert.equal(mid(false), undefined);
  h.set(PREFS({ reportStyle: 'detailed' }));
  rooms.accountChanged();
  mid(true); await flush();
  assert.equal(mid(true), '상세하게 보고, 실행 전 확인');
});

test('N2-P2-2: 안내 자리가 함께 서도 제목 id가 겹치지 않고 자리 이름이 그 제목을 가리킨다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { mountFeatureTour } = await import('../renderer/solio-feature-tour.mjs');
  const { document } = createMiniWindow();
  const ids = ['contests', 'export'].map(id => {
    const host = document.createElement('div'); document.body.append(host);
    const v = mountFeatureTour(host, { doc: document });
    v.render(featureTourScene(id, PREFS()));
    const h = host.querySelector('[data-tour-head]');
    assert.match(h.id, /^ftour-title-\d+$/);
    assert.equal(host.querySelector('.ftour').getAttribute('aria-labelledby'), h.id);
    assert.equal(v.titleId, h.id);
    return h.id;
  });
  assert.notEqual(ids[0], ids[1]);
  const face = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(face, /exTourDlg\.setAttribute\('aria-labelledby', exTourView\.titleId\)/);
});

test('미학: 안내 세 줄마다 짧은 이름이 붙고 공모전 셋째 줄은 사무실 기획부를 말한다', () => {
  for (const id of TOUR_FEATURES) { const tags = featureTourScene(id, PREFS()).points.map(p => p.tag); assert.ok(tags.every(Boolean), id); assert.equal(new Set(tags).size, 3, id); }
  assert.equal(featureTourScene('contests', PREFS()).points[2].text, '마음에 드는 공모전은 AI 직원의 기획부에 지원 준비를 바로 맡길 수 있습니다.');
  const css = fs.readFileSync(new URL('../renderer/solio-feature-tour.css', import.meta.url), 'utf8');
  assert.match(css, /\.ftour-prefs dt\{color:rgba\(243,241,236,\.74\)\}/);
  assert.match(css, /\.ftour-prefs\{[^}]*padding-top:16px;border-top:1px solid var\(--hair\)/);
});

/* ── 12-04 2차 검수 회귀 ── */
test('R2-N2-P1-3: 두 안내의 저장 답이 거꾸로 와도 이미 본 안내가 다시 서지 않는다. 되돌린 뒤에는 합치지 않는다', async () => {
  const gives = {};
  const h = prefsApi(PREFS(), { mark: id => new Promise(r => { gives[id] = r; }) });
  const gate = createFeatureTourGate({ api: h.api });
  gate.sync('acct-a'); await flush();
  const a = gate.complete('contests'), b = gate.complete('workflows');
  gives.workflows({ ok: true, preferences: PREFS({ featureTutorialsSeen: ['contests', 'workflows'] }) }); await b;
  gives.contests({ ok: true, preferences: PREFS({ featureTutorialsSeen: ['contests'] }) }); await a;
  assert.deepEqual([gate.needs('contests'), gate.needs('workflows')], [false, false]);
  gate.accept({ ok: true, preferences: PREFS({ reportStyle: 'detailed' }) }, 'acct-a');
  assert.deepEqual([gate.needs('workflows'), gate.prefs().reportStyle], [false, 'detailed']);
  gate.accept({ ok: true, preferences: PREFS() }, 'acct-a', { reset: true });
  assert.deepEqual([gate.needs('contests'), gate.needs('workflows')], [true, true]);
});

test('R2-N2-P1-2: ensureLoaded는 읽기가 끝날 때까지 기다리고, 계정이 바뀌면 거짓이다', async () => {
  const gives = [];
  const gate = createFeatureTourGate({ api: { snapshot: () => new Promise(r => gives.push(r)) } });
  gate.sync('acct-a');
  const p = gate.ensureLoaded();
  gate.reload();
  gives[0]({ ok: true, preferences: PREFS() }); await flush();
  gives[1]({ ok: true, preferences: PREFS() });
  assert.equal(await p, true);
  assert.equal(gate.needs('export'), true);
  gate.sync('acct-b');
  const q = gate.ensureLoaded();
  gate.sync('acct-c'); gives[2]({ ok: true, preferences: PREFS() });
  assert.equal(await q, false);
});

test('R2-N2-P2-3: 초점을 쥔 안내가 사라지면 알리고, 얼굴은 진단 판의 제목으로 초점을 옮긴다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { mountFeatureTour } = await import('../renderer/solio-feature-tour.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const v = mountFeatureTour(host, { doc: document });
  v.render(featureTourScene('pc-audit', PREFS()));
  host.querySelector('.ftour-main').focus();
  v.render(featureTourScene('pc-audit', PREFS(), { busy: true }));
  assert.equal(document.activeElement, host.querySelector('[data-tour-head]'));
  assert.equal(v.render(null), true);
  v.render(featureTourScene('pc-audit', PREFS()));
  assert.equal(v.render(null), false, '초점이 밖에 있으면 옮기지 않는다');
  const face = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(face, /const pcTourLeft = pcTourView\.render\(pcTour\) === true && asideOn\('pc'\);/);
  assert.match(face, /applyFocus\(s\);\s+\/\/[^\n]*\s+if \(pcTourLeft\) \{[^\n]*\[data-aside-say\]/);
});
