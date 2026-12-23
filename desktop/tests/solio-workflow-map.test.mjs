// 솔리오 유료 9(12-04) 「AI 협업 흐름」 지도(solio-workflow-map-model.mjs)와 워크플로우 방 연결. DOM 없이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from './fixtures/orb-face-source.mjs';
import { createRequire } from 'node:module';
import { WF_COLUMNS, WF_NODE_NAMES, WF_MODEL_STRENGTH, wfMapScene, wfHeadline, createWorkflowMap } from '../renderer/solio-workflow-map-model.mjs';

const require = createRequire(import.meta.url);
const { WORKFLOW_MODELS, WORKFLOW_NODES, WORKFLOW_PRESETS, warningsFor, presetOf } = require('../src/solio-workflow-config.cjs');
const flush = () => new Promise(r => setTimeout(r, 0));

/* 본체와 같은 계산으로 판을 짓는다 */
function view(assignments, connected = { claude: true, gpt: true, gemini: false }) {
  return { ok: true, models: WORKFLOW_MODELS.map(m => ({ ...m })), nodes: WORKFLOW_NODES.map(n => ({ ...n, model: assignments[n.id] })),
    presets: WORKFLOW_PRESETS.map(p => ({ id: p.id, name: p.name, assignments: { ...p.assignments } })), assignments: { ...assignments },
    preset: presetOf(assignments), connected, warnings: warningsFor(assignments, connected), updatedAt: null };
}
const DEFAULT = Object.fromEntries(WORKFLOW_NODES.map(n => [n.id, n.defaultModel]));
function bridge(start = DEFAULT, connected) {
  let a = { ...start };
  const calls = [], listeners = [];
  const api = {
    snapshot: () => { calls.push(['snapshot']); return Promise.resolve(view(a, connected)); },
    setAssignment: input => { calls.push(['setAssignment', input]); a = { ...a, [input.nodeId]: input.modelId }; return Promise.resolve(view(a, connected)); },
    applyPreset: id => { calls.push(['applyPreset', id]); a = { ...WORKFLOW_PRESETS.find(p => p.id === id).assignments }; return Promise.resolve(view(a, connected)); },
    reset: () => { calls.push(['reset']); a = { ...DEFAULT }; return Promise.resolve(view(a, connected)); },
    onChanged: fn => { listeners.push(fn); return () => listeners.splice(listeners.indexOf(fn), 1); },
  };
  return { api, calls, listeners };
}

test('지도: 3열(기획과 작성 → 검수 시스템 → 수집 시스템)에 여섯 단계 카드가 담당 모델 · 회사 · 연결 · 예비 모델과 함께 선다', () => {
  const sc = wfMapScene(view(DEFAULT), { sel: 'reviewPrimary' });
  assert.deepEqual(sc.columns.map(c => [c.title, c.cards.map(k => k.id)]), [['기획과 작성', ['writer']], ['검수 시스템', ['reviewPrimary', 'reviewFinal']], ['수집 시스템', ['collectDesign', 'collectOss', 'collectContests']]]);
  const writer = sc.columns[0].cards[0];
  assert.deepEqual([writer.name, writer.model, writer.vendor, writer.conn, writer.fallback], ['작성과 구현', 'Claude Opus 5.6', 'Anthropic', '연결됨', 'GPT 6.3 Astra']);
  assert.equal(sc.columns[1].cards[0].sel, true);
  assert.equal(sc.columns[2].cards[1].name, 'GitHub와 허깅페이스 수집');
  assert.equal(sc.columns[2].cards[1].conn, '미연결', 'Gemini 구독이 없으면 미연결');
  assert.deepEqual(sc.presets.map(p => [p.label, p.on]), [['솔리오 추천', true], ['속도 절약', false], ['Claude 중심', false], ['GPT 중심', false]]);
  assert.equal(sc.picker.title, '1차 교차 검수 담당 모델 고르기');
  assert.equal(sc.picker.models.length, 8);
  assert.deepEqual(sc.picker.models.find(m => m.on).id, 'gpt-6.3-astra-xhigh');
  assert.equal(sc.picker.models.find(m => m.id === 'gpt-6.3-astra').strength, '일반 구현과 웹 조사에 강합니다');
  assert.equal(sc.picker.models.find(m => m.id === 'gpt-6.3-astra-xhigh').strength, '독립 교차 검수와 정밀 구조 점검에 강합니다');
  assert.equal(sc.picker.models.find(m => m.on).name, 'GPT 6.3 Astra XHigh');
  assert.equal(sc.picker.models.some(m => m.id === 'gpt-6.2-astra' || m.id === 'gpt-6.2-sol-max'), false);
  assert.equal(Object.hasOwn(WF_MODEL_STRENGTH, 'gpt-6.2-sol-max'), false);
  assert.deepEqual(Object.keys(WF_MODEL_STRENGTH).sort(), sc.picker.models.map(m => m.id).sort(), 'every catalog model has its own strength line');
  assert.deepEqual(Object.keys(sc.picker.models[0]).sort(), ['conn', 'id', 'name', 'on', 'strength', 'tier', 'vendor']);
  assert.equal(WF_COLUMNS.length, 3);
});

test('경고: 작성과 1차 검수가 같은 회사면 결론 문장이 바로 말하고 두 카드에 붉은 표시가 붙는다', () => {
  const same = view({ ...DEFAULT, reviewPrimary: 'claude-fable-5-2' });
  const sc = wfMapScene(same, {});
  assert.equal(sc.say[0], '작성과 1차 검수가 같은 회사 모델로 묶여 있습니다.');
  assert.equal(sc.columns[0].cards[0].warn, '작성과 같은 회사');
  assert.equal(sc.columns[1].cards[0].warn, '작성과 같은 회사');
  assert.equal(sc.columns[1].cards[1].warn, '');
  assert.ok(sc.warnings[0].includes('다른 회사 모델로 검수하면'));
  assert.equal(wfHeadline(view(DEFAULT, { claude: true, gpt: true, gemini: true }))[0], '지금 AI 협업 흐름과 담당 모델입니다.');
});

test('미연결 안내: 고른 회사 구독이 없으면 그 단계 수를 알리고, 연결을 모르면 말하지 않는다', () => {
  const sc = wfMapScene(view(DEFAULT, { claude: true, gpt: true, gemini: false }), {});
  assert.match(sc.say[1], /^1단계는 고른 모델의 구독이 아직 연결되지 않았습니다/);
  assert.ok(sc.warnings.some(w => w.includes('GitHub와 허깅페이스 수집')));
  const unknown = wfMapScene(view(DEFAULT, null), {});
  assert.equal(unknown.warnings.length, 0);
  assert.equal(unknown.columns[0].cards[0].conn, '');
});

test('1클릭 모델 바꾸기: 단계를 고르고 모델을 한 번 누르면 setAssignment가 가고 지도와 경고가 곧바로 바뀐다', async () => {
  const b = bridge();
  let n = 0;
  const m = createWorkflowMap({ api: b.api, changed: () => { n += 1; } });
  m.sync('acct-a'); await flush();
  assert.equal(m.scene().stage, 'ready');
  await m.handle('wf-node', 'reviewPrimary');
  await m.handle('wf-model', 'claude-haiku-5-5');
  assert.deepEqual(b.calls.find(c => c[0] === 'setAssignment'), ['setAssignment', { nodeId: 'reviewPrimary', modelId: 'claude-haiku-5-5' }]);
  let sc = m.scene();
  assert.equal(sc.columns[1].cards[0].model, 'Claude Haiku 5.5');
  assert.equal(sc.say[0], '작성과 1차 검수가 같은 회사 모델로 묶여 있습니다.', '경고가 실시간으로 선다');
  assert.equal(sc.live, '1차 교차 검수를 Claude Haiku 5.5에게 맡겼습니다.');
  await m.handle('wf-model', 'claude-haiku-5-5');
  assert.equal(b.calls.filter(c => c[0] === 'setAssignment').length, 1, '이미 고른 모델은 다시 보내지 않는다');
  await m.handle('wf-model', 'no-such-model');
  assert.equal(b.calls.filter(c => c[0] === 'setAssignment').length, 1);
  await m.handle('wf-node', 'collectContests');
  sc = m.scene();
  assert.equal(sc.picker.title, '공모전과 지원사업 수집 담당 모델 고르기');
  assert.ok(n > 0);
});

test('프리셋: 한 번 누르면 여섯 단계가 함께 바뀌고, 기본값 되돌리기는 솔리오 추천으로 돌아간다', async () => {
  const b = bridge();
  const m = createWorkflowMap({ api: b.api });
  m.sync('acct-a'); await flush();
  await m.handle('wf-preset', 'speed_saving');
  assert.deepEqual(b.calls.find(c => c[0] === 'applyPreset'), ['applyPreset', 'speed_saving']);
  let sc = m.scene();
  assert.ok(sc.presets.find(p => p.id === 'speed_saving').on);
  assert.deepEqual(sc.columns.flatMap(c => c.cards.map(k => k.model)), ['Claude Haiku 5.5', 'GPT 6 Luna', 'Claude Haiku 5.5', 'GPT 6 Luna', 'GPT 6 Luna', 'GPT 6 Luna']);
  await m.handle('wf-preset', 'not-a-preset');
  assert.equal(b.calls.filter(c => c[0] === 'applyPreset').length, 1);
  await m.handle('wf-reset');
  sc = m.scene();
  assert.ok(sc.presets.find(p => p.id === 'solio_recommended').on);
  assert.equal(sc.live, '솔리오 기본값으로 되돌렸습니다.');
});

test('세대 가드: 계정이 바뀌거나 로그아웃한 뒤 늦게 온 판과 저장 답은 지도를 덮지 못한다', async () => {
  let give;
  const late = new Promise(r => { give = r; });
  const calls = [];
  const api = {
    snapshot: () => Promise.resolve(view(DEFAULT)),
    setAssignment: input => { calls.push(input); return late; },
  };
  const m = createWorkflowMap({ api });
  m.sync('acct-a'); await flush();
  const p = m.handle('wf-model', 'gemini-4-neon');
  m.sync('acct-b');
  give(view({ ...DEFAULT, reviewPrimary: 'gemini-4-neon' }));
  assert.equal(await p, false);
  await flush();
  assert.equal(m.scene().columns[1].cards[0].model, 'GPT 6.3 Astra XHigh', '앞 계정의 저장 답이 새 계정의 지도를 바꾸지 않는다');
  m.sync(null);
  assert.equal(m.scene().stage, 'loading');
  assert.equal(await m.handle('wf-model', 'gemini-4-neon'), false, '로그아웃 뒤에는 보내지 않는다');
  // 저장 실패는 평범한 말로 알린다
  const bad = createWorkflowMap({ api: { snapshot: () => Promise.resolve(view(DEFAULT)), setAssignment: () => Promise.resolve({ ok: false, code: 'AUTH_CHANGED' }) } });
  bad.sync('acct-a'); await flush();
  await bad.handle('wf-model', 'gemini-4-neon');
  assert.equal(bad.scene().error, '로그인이 바뀌어 저장하지 않았습니다.');
  const b = bridge();
  const d = createWorkflowMap({ api: b.api });
  d.sync('acct-a'); await flush();
  d.dispose();
  assert.equal(b.listeners.length, 0, 'dispose가 바뀜 알림 듣기를 푼다');
});

test('화면 문구와 연결: 가운뎃점 · 줄표 · 개발자 말이 없고, 워크플로우 방에 지도 자리와 두 탭, 계기판 숨김이 이어진다', () => {
  const sc = wfMapScene(view({ ...DEFAULT, reviewPrimary: 'claude-fable-5-2' }), {});
  const text = JSON.stringify([sc, WF_NODE_NAMES]);
  for (const bad of ['·', '—', 'JSON', '프롬프트', '토큰', '노드', '파서']) assert.ok(!text.includes(bad), bad);
  const face = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  // 2026-12-07: 지도 자리 바로 앞에 AI 도구 연결 상태 줄 자리가 서고, 지도 화면이 그 자리를 탭 줄 아래로 옮긴다
  assert.match(face, /data-room="solio-workflows" hidden>\r?\n\s*<section data-runtime-bar="workflows" hidden><\/section>\r?\n\s*<section data-solio-workflow-map hidden><\/section>/);
  assert.ok(face.includes(`topSlot: $('[data-runtime-bar="workflows"]')`), '지도 화면이 AI 도구 줄 자리를 받는다');
  assert.match(face, /mountWorkflowMap\(\$\('\[data-solio-workflow-map\]'\)/);
  const view2 = fs.readFileSync(new URL('../renderer/solio-workflow-map-view.mjs', import.meta.url), 'utf8');
  assert.match(view2, /\['협업 지도와 모델 설정', 'map'\], \['예약 작업 계기판', 'board'\]/);
  assert.ok(!/innerHTML/.test(view2));
  const ctl = fs.readFileSync(new URL('../renderer/orb-face.mjs', import.meta.url), 'utf8');
  assert.match(ctl, /scene\.room\.workflows\.tab !== 'map'/, '지도 탭이면 계기판 자리를 숨긴다(place shown:false)');
  assert.match(ctl, /case 'workflow-map': return workflowMapAct\(payload\);/);
  const css = fs.readFileSync(new URL('../renderer/solio-workflow-map.css', import.meta.url), 'utf8');
  assert.match(css, /\.wfm-card\.sel\{border-color:var\(--gold\)/);
  const html = fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8');
  assert.match(html, /solio-workflow-map\.css/);
});

test('얼굴: 계기판과 지도가 함께 있으면 지도 탭이 먼저이고, 계기판 탭으로 옮기면 계기판 자리가 다시 선다', async t => {
  const { createOrbFaceController, ORB_RETURNING_KEY } = await import('../renderer/orb-face.mjs');
  const scenes = [], placed = [];
  const view = new Proxy({ scenes, top: 104, bottom: 0 }, { get: (o, k) => (k in o ? o[k] : k === 'render' ? sc => { scenes.push(sc); } : k === 'workflowBoardTop' ? () => o.top : k === 'workflowBoardBottom' ? () => 0
    : k === 'getInviteValue' ? () => '' : k === 'isHidden' || k === 'prefersReducedMotion' ? () => false : ['intro', 'move', 'dive', 'arrive'].includes(k) ? () => Promise.resolve() : () => {}) });
  const store = new Map([[ORB_RETURNING_KEY, '1']]);
  const storage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const ok = () => ({ ok: true });
  const b = bridge();
  const options = { initialState: { status: 'restoring' }, solioWorkflow: b.api,
    workflowBoard: { snapshot: async () => ({ ok: true, available: true, ready: true, summary: null, scannedAt: null }), place: async p => { placed.push(p); return { ok: true }; } },
    onSignIn: ok, onSignUp: ok, onCancelSignIn: ok, onRetry: ok, onSwitchAccount: ok, onEnterDefault: ok, onSelectWorkspace: ok, onRetryWorkspace: ok, onInvite: ok, onCancelInvite: ok, onOpenLegacy: ok, onSignOut: ok,
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onOpenSpace: dest => ({ ok: true, destination: dest }) };
  const env = { storage, setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} };
  const f = createOrbFaceController({ view, options, env });
  t.after(() => f.dispose());
  const settle = async (n = 20) => { for (let i = 0; i < n; i++) { await new Promise(setImmediate); if (i % 3 === 2) await new Promise(r => setTimeout(r, 2)); } };
  await settle();
  f.setState({ status: 'signed-in', accountKey: 'acct-owner', generation: 1 });
  await settle(30);
  assert.equal(f.handle('prog', 'workflows'), true);
  await settle();
  const wf = () => scenes.at(-1).room.workflows;
  assert.equal(wf().tab, 'map');
  assert.equal(wf().tabs, true);
  assert.equal(wf().map.stage, 'ready');
  assert.ok(placed.every(p => p.shown === false), '지도 탭에서는 계기판을 띄우지 않는다');
  assert.equal(f.handle('workflow-map', { act: 'wf-tab', arg: 'board' }), true);
  await settle();
  assert.equal(wf().tab, 'board');
  assert.deepEqual(placed.at(-1), { shown: true, top: 104 });
  f.handle('workflow-map', { act: 'wf-tab', arg: 'map' });
  await settle();
  assert.deepEqual(placed.at(-1), { shown: false, top: 0 });
  f.handle('workflow-map', { act: 'wf-model', arg: 'gemini-4-neon' });
  await settle();
  assert.deepEqual(b.calls.find(c => c[0] === 'setAssignment'), ['setAssignment', { nodeId: 'reviewPrimary', modelId: 'gemini-4-neon' }]);
  assert.equal(wf().map.columns[1].cards[0].model, 'Gemini 4 Neon');
  // 점검실 04는 지도가 서는 계정에서 지도 탭을 연다. 계기판 탭을 보던 중이어도 지도 탭으로 바꿔 AI 도구 연결 상태 줄이 바로 보인다(GPT 검수 GA8 · GB13)
  const row04 = scenes.at(-1).room.cockpit.rows.find(r => r.key === 'runtime');
  assert.deepEqual(row04.open, { kind: 'room', key: 'workflows', tab: 'map' });
  f.handle('workflow-map', { act: 'wf-tab', arg: 'board' }); await settle();
  assert.equal(wf().tab, 'board');
  f.handle('prog', 'oneclick'); await settle();
  assert.equal(f.handle('oneclick-run', row04.open), true); await settle();
  assert.deepEqual([scenes.at(-1).room.prog, wf().tab], ['workflows', 'map']);
});

test('얼굴: Ctrl+K 팔레트나 커뮤니티 방이 서 있는 동안 계기판 네이티브 화면을 내리고, 닫히면 곧바로 제자리로 돌린다(GPT 검수 GA3)', async t => {
  const { createOrbFaceController, ORB_RETURNING_KEY } = await import('../renderer/orb-face.mjs');
  const scenes = [], placed = [];
  const view = new Proxy({ scenes, top: 104, covered: false }, { get: (o, k) => (k in o ? o[k] : k === 'render' ? sc => { scenes.push(sc); } : k === 'workflowBoardTop' ? () => o.top : k === 'workflowBoardBottom' ? () => 0
    : k === 'coversNative' ? () => o.covered : k === 'getInviteValue' ? () => '' : k === 'isHidden' || k === 'prefersReducedMotion' ? () => false : ['intro', 'move', 'dive', 'arrive'].includes(k) ? () => Promise.resolve() : () => {}) });
  const store = new Map([[ORB_RETURNING_KEY, '1']]);
  const storage = { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const ok = () => ({ ok: true });
  const b = bridge();
  const options = { initialState: { status: 'restoring' }, solioWorkflow: b.api,
    workflowBoard: { snapshot: async () => ({ ok: true, available: true, ready: true, summary: null, scannedAt: null }), place: async p => { placed.push(p); return { ok: true }; } },
    onSignIn: ok, onSignUp: ok, onCancelSignIn: ok, onRetry: ok, onSwitchAccount: ok, onEnterDefault: ok, onSelectWorkspace: ok, onRetryWorkspace: ok, onInvite: ok, onCancelInvite: ok, onOpenLegacy: ok, onSignOut: ok,
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onOpenSpace: dest => ({ ok: true, destination: dest }) };
  const env = { storage, setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} };
  const f = createOrbFaceController({ view, options, env });
  t.after(() => f.dispose());
  const settle = async (n = 20) => { for (let i = 0; i < n; i++) { await new Promise(setImmediate); if (i % 3 === 2) await new Promise(r => setTimeout(r, 2)); } };
  await settle();
  f.setState({ status: 'signed-in', accountKey: 'acct-owner', generation: 1 });
  await settle(30);
  f.handle('prog', 'workflows'); await settle();
  f.handle('workflow-map', { act: 'wf-tab', arg: 'board' }); await settle();
  assert.deepEqual(placed.at(-1), { shown: true, top: 104 });
  // 팔레트가 열렸다고 화면이 알린다
  view.covered = true;
  assert.equal(f.handle('native-cover', true), true);
  await settle();
  assert.deepEqual(placed.at(-1), { shown: false, top: 0 }, '팔레트 위에 계기판이 그려지지 않는다');
  // 열린 동안 다시 그려도 내린 채다
  f.handle('workflow-board-place'); await settle();
  assert.deepEqual(placed.at(-1), { shown: false, top: 0 });
  view.covered = false;
  f.handle('native-cover', false); await settle();
  assert.deepEqual(placed.at(-1), { shown: true, top: 104 }, '닫히면 곧바로 되돌아온다');
  const v = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(v, /onToggle: open => \{ if \(!disposed\) onAction\('native-cover', open\); \}/, '팔레트가 열고 닫을 때 알린다');
  assert.match(v, /coversNative: \(\) => pkView\.isOpen\(\) \|\| cmRoom\.isOpen\(\)/);
  const ctl = fs.readFileSync(new URL('../renderer/orb-face.mjs', import.meta.url), 'utf8');
  assert.equal((ctl.match(/!talkAs && !overlayAs && !nativeCovered\(\)/g) || []).length, 2, '백업 엔진 화면과 계기판 둘 다 내린다');
});

/* ── 12-04 1차 검수 회귀 ── */
const defer = () => { let give; const p = new Promise(r => { give = r; }); return { p, give }; };

test('N2-P1-7: 첫 조회가 실패하면 다시 불러오기가 있고, 방에 다시 들어오거나 다시 맞출 때 되살아난다(끝없이 되풀이하지 않는다)', async () => {
  let ok = false, n = 0;
  const m = createWorkflowMap({ api: { snapshot: () => { n += 1; return Promise.resolve(ok ? view(DEFAULT) : { ok: false, code: 'STORAGE' }); } } });
  m.sync('a'); await flush();
  assert.equal(m.scene().stage, 'error');
  assert.deepEqual(m.scene().retry, { label: '다시 불러오기', off: false });
  for (let i = 0; i < 6; i++) { m.sync('a'); await flush(); }
  assert.equal(n, 2, '그릴 때마다 다시 부탁하지 않고 한 번만 되풀이한다');
  await m.handle('wf-retry'); await flush();
  assert.equal(n, 3);
  ok = true;
  assert.equal(m.reloadIfFailed(), true); await flush();
  assert.equal(m.scene().stage, 'ready');
  assert.equal(m.reloadIfFailed(), false);
  const ctl = fs.readFileSync(new URL('../renderer/orb-face.mjs', import.meta.url), 'utf8');
  assert.equal(ctl.match(/wfMap\.reloadIfFailed\?\.\(\)/g).length, 2, '방에 들어오는 두 길 모두');
});

test('N2-P1-8: 저장하는 동안 온 바뀜 알림은 저장이 끝난 뒤(성공이든 실패든) 다시 읽는다', async () => {
  for (const good of [true, false]) {
    const d = defer(), b = bridge();
    b.api.setAssignment = () => d.p;
    const m = createWorkflowMap({ api: b.api });
    m.sync('a'); await flush();
    const p = m.handle('wf-model', 'gemini-4-neon');
    b.listeners.forEach(f => f()); await flush();
    assert.equal(b.calls.length, 1, '저장 중에는 읽지 않는다');
    d.give(good ? view({ ...DEFAULT, reviewPrimary: 'gemini-4-neon' }) : { ok: false, code: 'STORAGE' }); await p; await flush();
    assert.equal(b.calls.filter(c => c[0] === 'snapshot').length, 2);
  }
});

async function mapView(send = () => {}) {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { mountWorkflowMap } = await import('../renderer/solio-workflow-map-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const v = mountWorkflowMap(host, { doc: document, send });
  const draw = (snap, ui = {}) => v.render({ tabs: true, tab: 'map', map: wfMapScene(snap, ui), tour: null });
  return { document, host, v, draw, key: k => [...host.querySelectorAll('[data-wf-act]')].find(b => `${b.dataset.wfAct}|${b.dataset.wfArg}` === k) };
}

test('N2-P1-7: 오류 화면의 다시 불러오기 단추가 wf-retry를 보낸다', async () => {
  const sent = [];
  const s = await mapView(p => sent.push(p));
  s.draw({ ok: false, code: 'STORAGE' });
  s.key('wf-retry|').click();
  assert.deepEqual(sent, [{ act: 'wf-retry', arg: '' }]);
});

test('N2-P2-1: 모델을 누른 단추가 저장하는 동안 막혀도 풀리면 초점이 그 단추로 돌아온다. 사람이 옮겼으면 그대로 둔다', async () => {
  const s = await mapView();
  s.draw(view(DEFAULT));
  s.key('wf-model|gemini-4-neon').focus();
  s.draw(view(DEFAULT), { busy: 'setAssignment' });
  assert.equal(s.key('wf-model|gemini-4-neon').disabled, true);
  s.draw(view({ ...DEFAULT, reviewPrimary: 'gemini-4-neon' }));
  assert.equal(s.document.activeElement, s.key('wf-model|gemini-4-neon'));
  s.draw(view(DEFAULT), { busy: 'setAssignment' });
  s.key('wf-node|writer').focus();
  s.draw(view(DEFAULT));
  assert.equal(s.document.activeElement, s.key('wf-node|writer'));
});

test('N2-P2-3: 두 탭은 늘 한 줄이고, 계기판은 탭 줄 아래끝에서 시작하되 160px을 넘지 않는다', async () => {
  const { workflowBoardTopUnder } = await import('../renderer/orb-face-view.mjs');
  assert.equal(workflowBoardTopUnder(null, 100), null);
  assert.equal(workflowBoardTopUnder(80, 0), 80);
  assert.equal(workflowBoardTopUnder(80, 131.2), 132);
  assert.equal(workflowBoardTopUnder(120, 400), 160);
  const css = fs.readFileSync(new URL('../renderer/solio-workflow-map.css', import.meta.url), 'utf8');
  assert.match(css, /\.wfm-tabs\{[^}]*flex-wrap:nowrap;overflow-x:auto/);
  assert.ok(!/\.wfm-tabs[^{}]*\{[^}]*flex-wrap:wrap/.test(css));
  assert.match(css, /wf-tabs-on\{top:var\(--wf-top,76px\)/);
});

test('N2-P2-4 · 미학: 예비 모델 이름, 미연결은 카드 아래 한 번, 구독 방 열기는 한 번, 구성마다 한 줄 설명', async () => {
  const s = await mapView();
  s.draw(view(DEFAULT, { claude: true, gpt: true, gemini: false }));
  assert.equal(s.host.querySelector('.wfm-fbk').textContent, '예비 모델');
  assert.equal(s.host.querySelector('.wfm-cwarn'), null, '미연결은 카드 위 경고로 겹쳐 쓰지 않는다');
  assert.equal(s.key('wf-node|collectOss').textContent.match(/미연결/g).length, 1);
  assert.ok(s.key('wf-node|collectOss').textContent.includes('구독 미연결'));
  const go = [...s.host.querySelectorAll('.wfm-subs')];
  assert.equal(go.length, 1);
  assert.deepEqual([go[0].textContent, go[0].dataset.orbAct, go[0].dataset.orbArg], ['구독 방 열기 ›', 'room-go', 'subs']);
  s.draw(view({ ...DEFAULT, reviewPrimary: 'claude-fable-5-2' }, null));
  assert.equal(s.host.querySelector('.wfm-subs'), null, '같은 회사 경고에는 구독 단추가 없다');
  assert.equal(s.host.querySelector('.wfm-presay').textContent, '직접 고른 모델 구성입니다.');
  for (const p of WORKFLOW_PRESETS) {
    const say = wfMapScene(view(p.assignments), {}).presetSay;
    assert.notEqual(say, '직접 고른 모델 구성입니다.', p.id);
    assert.ok(!/[·—]/.test(say));
  }
});

/* 얼굴을 붙여 계정 전환과 허용되지 않는 계정을 본다 */
async function wfFace(t, api, { board = true } = {}) {
  const { createOrbFaceController, ORB_RETURNING_KEY } = await import('../renderer/orb-face.mjs');
  const scenes = [];
  const fv = new Proxy({}, { get: (o, k) => (k === 'render' ? sc => { scenes.push(sc); } : k === 'workflowBoardTop' ? () => 104 : k === 'workflowBoardBottom' ? () => 0 : k === 'getInviteValue' ? () => '' : k === 'isHidden' || k === 'prefersReducedMotion' ? () => false
    : ['intro', 'move', 'dive', 'arrive'].includes(k) ? () => Promise.resolve() : () => {}) });
  const store = new Map([[ORB_RETURNING_KEY, '1']]), ok = () => ({ ok: true });
  const options = { initialState: { status: 'restoring' }, solioWorkflow: api, workflowBoard: { snapshot: async () => ({ ok: true, available: board, ready: true, summary: null, scannedAt: null }), place: async () => ({ ok: true }) },
    onSignIn: ok, onSignUp: ok, onCancelSignIn: ok, onRetry: ok, onSwitchAccount: ok, onEnterDefault: ok, onSelectWorkspace: ok, onRetryWorkspace: ok, onInvite: ok, onCancelInvite: ok, onOpenLegacy: ok, onSignOut: ok,
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onOpenSpace: dest => ({ ok: true, destination: dest }) };
  const f = createOrbFaceController({ view: fv, options, env: { storage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }, setTimeout: fn => setTimeout(fn, 0), clearTimeout: id => clearTimeout(id), setInterval: () => 0, clearInterval: () => {} } });
  t.after(() => f.dispose());
  const settle = async (n = 30) => { for (let i = 0; i < n; i++) { await new Promise(setImmediate); if (i % 3 === 2) await new Promise(r => setTimeout(r, 2)); } };
  await settle();
  f.setState({ status: 'signed-in', accountKey: 'acct-a', generation: 1 });
  await settle();
  return { f, scenes, settle, wf: () => scenes.at(-1).room?.workflows };
}

test('N2-P1-6: 다른 계정으로 바로 바뀌면 앞 계정이 고른 계기판 탭을 잊는다', async t => {
  const h = await wfFace(t, bridge().api);
  h.f.handle('prog', 'workflows'); await h.settle(9);
  h.f.handle('workflow-map', { act: 'wf-tab', arg: 'board' }); await h.settle(9);
  assert.equal(h.wf().tab, 'board');
  h.f.setState({ status: 'signed-in', accountKey: 'acct-b', generation: 2 }); await h.settle(60);
  assert.equal(h.wf()?.tab, 'map');
});

test('N2-P1-6: 허용되지 않는 계정에는 지도도 빈 오브제도 서지 않는다(첫 답이 오기 전에도)', async t => {
  const h = await wfFace(t, { snapshot: () => Promise.resolve({ ok: false, code: 'NOT_ALLOWED' }) }, { board: false });
  assert.equal(h.wf().visible, false);
  assert.ok(h.scenes.every(s => !s.room?.workflows?.visible));
  assert.ok(!h.scenes.at(-1).room.programs.some(p => p.key === 'workflows'));
  const d = defer();
  const slow = await wfFace(t, { snapshot: () => d.p }, { board: false });
  assert.equal(slow.wf().visible, false);
  d.give(view(DEFAULT)); await slow.settle();
  assert.equal(slow.wf().visible, true);
});

test('R2-N2-P2-4 · P2-5: 모델 단추 이름에 연결 상태가 들고, 저장 오류는 구성 단추 바로 아래에도 선다', async () => {
  const s = await mapView();
  s.draw(view(DEFAULT, { claude: true, gpt: true, gemini: false }), { error: '저장하지 못했습니다.' });
  assert.match(s.key('wf-model|gemini-4-neon').getAttribute('aria-label'), /, 구독 미연결$/);
  assert.match(s.key('wf-model|claude-fable-5-2').getAttribute('aria-label'), /, 연결됨$/);
  const kids = s.host.querySelector('.wfm').children, at = kids.findIndex ? kids : [...kids];
  const i = at.findIndex(n => n.classList.contains('wfm-presets'));
  assert.equal(at[i + 1].getAttribute('role'), 'alert');
  assert.equal(at[i + 1].textContent, '저장하지 못했습니다.');
  s.draw(view(DEFAULT));
  assert.equal(s.host.querySelector('.wfm-live.bad'), null);
});

/* ── AI 도구 연결 상태 줄(2026-12-07 설계 0절 P1-11): 협업 흐름의 탭 줄 아래와 구독과 정산 맨 위 ── */
const RT_TOOLS = [
  { id: 'claude', label: 'Claude', version: '2.1.3', status: 'ok', authState: 'ok' },
  { id: 'codex', label: 'Codex', version: '0.60.1', status: 'warn', authState: 'needs-login' },
  { id: 'gemini', label: 'Gemini', version: null, status: 'unknown', reason: 'TIMEOUT' },
  { id: 'node', label: 'Node.js', version: '22.11.0', status: 'ok' },
  { id: 'git', label: 'Git', version: null, status: 'missing' },
];
const rtSnap = (tools, checked = true) => ({ ok: true, aiRuntime: { status: tools.length ? 'warn' : 'idle', tools }, pcHygiene: null, checkedAt: { aiRuntime: checked ? Date.now() - 120000 : null, pcHygiene: null }, running: [] });

async function barView(answers = {}) {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { mountRuntimeBar } = await import('../renderer/solio-workflow-map-view.mjs');
  const { document, window } = createMiniWindow(), host = document.createElement('section');
  document.body.append(host);
  const calls = [];
  const call = (name, fallback) => (...a) => { calls.push([name, ...a]); const v = answers[name] ?? fallback; return Promise.resolve(typeof v === 'function' ? v(...a) : v); };
  const api = { snapshot: call('snapshot', rtSnap([], false)), run: call('run', rtSnap(RT_TOOLS)), onChanged: () => () => {} };
  const bar = mountRuntimeBar(host, api, { doc: document });
  return { document, window, host, bar, calls };
}

test('AI 도구 연결 상태 줄: 다섯 도구의 이름 · 판 · 정상/미설치/재로그인 필요/확인 못함을 한 줄에 보이고, 다시 확인은 ai-runtime만 잰다', async () => {
  const s = await barView({ snapshot: rtSnap(RT_TOOLS) });
  assert.equal(s.host.hidden, true, '회원을 받기 전에는 숨는다');
  await s.bar.show('acct-1'); await flush();
  assert.equal(s.host.hidden, false);
  assert.equal(s.host.getAttribute('aria-label'), 'AI 도구 연결 상태');
  assert.equal(s.host.querySelector('.rtb-h').textContent, 'AI 도구 연결 상태');
  const items = [...s.host.querySelectorAll('.rtb-item')].map(li => [li.dataset.status, li.querySelector('.rtb-n').textContent, li.querySelector('.rtb-v')?.textContent || '', li.querySelector('.rtb-w').textContent]);
  assert.deepEqual(items, [['ok', 'Claude', '2.1.3', '정상'], ['warn', 'Codex', '0.60.1', '재로그인 필요'], ['unknown', 'Gemini', '', '확인 못함'], ['ok', 'Node.js', '22.11.0', '정상'], ['missing', 'Git', '', '미설치']]);
  assert.match(s.host.querySelector('.rtb-say').textContent, /^AI 도구 5개 가운데 3개를 확인해 주세요, 확인 2분 전$/);
  const again = s.host.querySelector('.rtb-again');
  assert.equal(again.textContent, '다시 확인');
  again.click(); await flush();
  assert.deepEqual(s.calls.filter(c => c[0] === 'run'), [['run', { scope: 'ai-runtime' }]]);
  assert.doesNotMatch(s.host.textContent, /[·—]|Claude Code/);
  s.bar.show(null); await flush();
  assert.equal(s.host.hidden, true, '로그아웃하면 비우고 숨는다');
  assert.equal(s.host.querySelectorAll('.rtb-item').length, 0);
  s.bar.dispose();
  assert.deepEqual(s.window.__errors || [], []);
});

test('AI 도구 연결 상태 줄: 한 번도 재지 않았으면 「지금 확인」을 두고 도구를 지어내지 않으며, 실패하면 그렇게 말한다', async () => {
  const s = await barView({ run: { ok: false, code: 'SIGN_IN_REQUIRED' } });
  await s.bar.show('acct-1'); await flush();
  assert.equal(s.host.querySelector('.rtb-say').textContent, 'AI 도구를 아직 확인하지 않았습니다');
  assert.equal(s.host.querySelector('.rtb-again').textContent, '지금 확인');
  assert.equal(s.host.querySelector('.rtb-list').hidden, true);
  s.host.querySelector('.rtb-again').click(); await flush();
  assert.equal(s.host.querySelector('.rtb-say').textContent, 'AI 도구를 확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
  s.bar.dispose();
});

test('AI 도구 연결 상태 줄: 본체가 앞 판을 붙여 ok:false(INSPECT_FAILED)로 답해도 실패 문구를 띄운다(GPT 검수 GB17)', async () => {
  const s = await barView({ snapshot: rtSnap(RT_TOOLS), run: { ...rtSnap(RT_TOOLS), ok: false, code: 'INSPECT_FAILED' } });
  await s.bar.show('acct-1'); await flush();
  s.host.querySelector('.rtb-again').click(); await flush();
  assert.equal(s.host.querySelector('.rtb-say').textContent, 'AI 도구를 확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요.');
  assert.equal(s.host.querySelectorAll('.rtb-item').length, 5, '앞 판의 도구 줄은 그대로 남는다');
  s.bar.dispose();
});

test('AI 도구 연결 상태 줄: 좁은 창(640px 아래)에서는 줄을 바꿔 다시 확인이 잘리지 않고, 방은 줄의 실제 높이(--rt-h) 아래에서 시작한다(GPT 검수 GB16)', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-workflow-map.css', import.meta.url), 'utf8');
  const narrow = css.slice(css.indexOf('@media (max-width:640px)'));
  assert.ok(narrow.length > 0 && css.includes('@media (max-width:640px)'));
  assert.match(narrow, /#portal-entry \.rtb\{flex-wrap:wrap;white-space:normal;row-gap:6px\}/);
  assert.match(narrow, /#portal-entry \.rtb-list\{flex-wrap:wrap;gap:4px 12px\}/);
  assert.match(narrow, /var\(--rt-h,38px\)/);
  const view = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(view, /setProperty\('--rt-h'/, '화면이 줄의 실제 높이를 넘긴다');
});

test('협업 흐름 지도: topSlot(AI 도구 줄)은 탭 줄 바로 아래에 서고, 계기판 탭에서는 접힌다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { mountWorkflowMap } = await import('../renderer/solio-workflow-map-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div'), slot = document.createElement('section');
  document.body.append(host);
  const v = mountWorkflowMap(host, { doc: document, topSlot: slot });
  v.render({ tabs: true, tab: 'map', map: wfMapScene(view(DEFAULT), {}), tour: null });
  assert.deepEqual([...host.children].map(n => n.className.split(' ')[0] || n.tagName.toLowerCase()), ['wfm-tabs', 'section', 'wfm-tour', 'wfm']);
  assert.equal(host.children[1], slot);
  assert.equal(slot.classList.contains('wfm-slot-off'), false);
  v.render({ tabs: true, tab: 'board', map: wfMapScene(view(DEFAULT), {}), tour: null });
  assert.equal(slot.classList.contains('wfm-slot-off'), true, '계기판 탭에서는 계기판이 탭 줄 바로 아래에 서게 접는다');
  const css = fs.readFileSync(new URL('../renderer/solio-workflow-map.css', import.meta.url), 'utf8');
  assert.ok(css.includes('#portal-entry .rtb[hidden],#portal-entry .rtb.wfm-slot-off{display:none}'));
  assert.match(css, /#portal-entry \.rtb\{[^}]*border-top:1px solid rgba\(var\(--rt-ink-rgb\),\.10\);border-bottom:1px solid rgba\(var\(--rt-ink-rgb\),\.10\)/, '위아래 1px 헤어라인 한 줄');
  assert.ok(!/border-radius:(1[2-9]|2\d)px/.test(css.slice(css.indexOf('#portal-entry .rtb{'))), '카드 상자 없음');
  v.dispose();
});
