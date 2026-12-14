// 솔리오 「내 PC 보안 · 시작 앱 진단」 구역(renderer/pc-audit-*.mjs)과, 앱의 방 안에서 서고 비워지는 것. 자료는 모두 지어낸 것이다
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { auditScene, startupGroup, startupSay } from '../renderer/pc-audit-model.mjs';
import { mountPcAudit } from '../renderer/pc-audit-view.mjs';

const CHECK = (id, status, reason) => ({ id, status, title: id, message: id + ' 값입니다.', ...(reason ? { reason } : {}) });
const SIX = [CHECK('firewall', 'ok'), CHECK('encryption', 'unknown', 'permission'), CHECK('updates', 'warn'), CHECK('ports', 'risk'), CHECK('screenLock', 'ok'), CHECK('sleep', 'ok')];
const ITEM = (id, patch = {}) => ({ id, source: 'run-user', name: id, publisher: '', signature: 'verified', pathState: 'present', status: 'ok', impact: 'medium', enabled: true, protected: false, reason: null, location: '작업 관리자 > 시작 앱 (현재 사용자)', message: '', ...patch });
const ITEMS = [ITEM('plain'), ITEM('guard', { protected: true, impact: 'protected' }), ITEM('steam', { impact: 'high' }), ITEM('nosign', { signature: 'unsigned', status: 'warn' }), ITEM('script', { status: 'unknown', reason: 'indirect-target' })];
const view = (checks = SIX, items = ITEMS) => ({ ok: true, platform: 'win32', security: { checks }, startup: { items, sources: [{ id: 'run-user', status: 'ok' }] }, report: null, checkedAt: {}, running: [] });
const EMPTY = { ok: true, platform: 'win32', security: null, startup: null, report: null, checkedAt: {}, running: [] };
const settle = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

function harness(t, answers = {}) {
  const { document, window } = createMiniWindow(), host = document.createElement('section'), calls = [];
  document.body.append(host);
  const call = (name, fallback) => (...a) => { calls.push([name, ...a]); const v = answers[name] ?? fallback; return Promise.resolve(typeof v === 'function' ? v(...a) : v); };
  const panel = mountPcAudit(host, { snapshot: call('snapshot', EMPTY), run: call('run', view()), openSetting: call('openSetting', { ok: true }), onChanged: () => () => {} });
  t.after(() => { panel.dispose(); assert.deepEqual(window.__errors, []); });
  const find = (act, arg = '') => host.querySelector(`[data-fx-act="${act}"][data-fx-arg="${arg}"]`);
  return { host, panel, calls, find, press: async (act, arg) => { const b = find(act, arg); assert.ok(b && !b.disabled, `${act} ${arg || ''}`); b.click(); await settle(); } };
}

test('판정 문장: 확인할 것을 세고, 확인하지 못한 것을 양호로 세지 않는다', () => {
  const sc = auditScene(view());
  assert.equal(sc.say, '확인할 보안 항목 2건이 있습니다.');
  assert.equal(sc.then, 'ports, updates를 먼저 확인해 보세요. 1건은 권한이나 응답 문제로 확인하지 못했습니다.');
  assert.deepEqual(sc.checks.map(c => c.id), ['ports', 'updates', 'encryption', 'firewall', 'screenLock', 'sleep']);
  assert.deepEqual(sc.checks.slice(1, 4).map(c => [c.word, c.tone]), [['확인 필요', 'block'], ['권한 필요', 'dim'], ['양호', 'paper']]);
  // 시작 프로그램 탭: 주의 필요 항목을 먼저 말한다. unknown 항목은 미확인으로 센다
  const su = auditScene(view(), { tab: 'startup' });
  assert.equal(su.say, '주의해서 볼 시작 프로그램 2건, 무거운 앱 1건입니다.');
  assert.match(su.then, /1건은 확인하지 못했습니다/);
  assert.equal(su.startupPrimary, true);
  assert.equal(auditScene(view([CHECK('firewall', 'ok')], [ITEM('plain')])).say, '확인한 보안 항목이 모두 양호합니다.');
  assert.equal(auditScene(view([CHECK('firewall', 'ok')], [ITEM('plain')]), { tab: 'startup' }).say, '확인한 시작 프로그램이 모두 양호합니다.');
  assert.equal(auditScene(view([CHECK('firewall', 'ok')], [ITEMS[3]]), { tab: 'startup' }).say, '주의해서 볼 시작 프로그램 1건입니다.');
  assert.equal(auditScene(view([CHECK('firewall', 'unknown')], [])).say, '확인하지 못한 보안 항목이 1건 있습니다.');
  assert.equal(auditScene({ ...view([CHECK('firewall', 'ok')]), startup: null }, { tab: 'startup' }).say, '시작 프로그램을 확인하지 못했습니다.');
  for (const s of [sc, su]) assert.doesNotMatch(s.say + s.then, /[·—]/);
});

test('B1-P1: 상태가 unknown인 시작 프로그램이 하나라도 있으면 모두 양호라고 말하지 않는다', () => {
  const odd = ITEM('odd', { status: 'unknown' });
  assert.equal(startupGroup(odd), 'normal');
  const sc = auditScene(view([CHECK('firewall', 'ok')], [ITEM('plain'), odd]), { tab: 'startup' });
  assert.equal(sc.say, '확인하지 못한 시작 프로그램이 1건 있습니다.');
  assert.doesNotMatch(auditScene(view([CHECK('firewall', 'ok')], [odd]), { tab: 'startup' }).say, /모두 양호/);
  assert.doesNotMatch(auditScene(view([CHECK('firewall', 'unknown')], [ITEM('plain')])).say, /모두 양호/);
});

test('무거운 앱 설명은 그룹 머리말 아래 한 번만, 행에는 만든 곳과 위치만 둔다', async t => {
  const heavyItems = [ITEM('Teams', { impact: 'high', publisher: 'Microsoft' }), ITEM('OneDrive', { impact: 'high', publisher: 'Microsoft' })];
  const h = harness(t, { run: view(SIX, heavyItems) });
  await h.panel.show('a'); await h.press('run'); await h.press('tab', 'startup');
  const text = h.host.textContent;
  assert.equal(text.split('로그인할 때 시간이 더 걸릴 수 있습니다').length - 1, 1);
  assert.equal(h.host.querySelectorAll('.pa-gnote').length, 1);
  assert.match(text, /Microsoft, 작업 관리자/);
  assert.doesNotMatch(text, /·/);
});

test('결과가 나오면 다시 진단은 선 단추, 시작 프로그램에 볼 것이 있으면 Windows 시작 앱 열기가 주 행동이다', async t => {
  const h = harness(t);
  await h.panel.show('a');
  assert.equal(h.find('run').className.includes('oss-pill'), true, '첫 진단은 주 행동');
  assert.match(h.find('run').textContent, /내 PC 보안과 시작 앱 진단하기/);
  await h.press('run');
  assert.equal(h.find('run').className.includes('oss-ghost'), true);
  assert.equal(h.find('run').textContent, '다시 진단하기');
  assert.equal(h.host.querySelectorAll('.oss-pill').length, 0, '보안 탭에는 흰 알약이 없다');
  assert.equal(h.host.querySelectorAll('.pa-check').length, 6);
  for (const row of h.host.querySelectorAll('.pa-check')) assert.equal(row.children.length, 3, '세 열이 매 행에 있다');
  await h.press('tab', 'startup');
  const pills = h.host.querySelectorAll('.oss-pill');
  assert.equal(pills.length, 1);
  assert.equal(pills[0].dataset.fxArg, 'startupapps');
});

test('시작 프로그램: 주의, 무거운 앱, 일반, 보호 순서이고 글은 합니다체다', () => {
  assert.deepEqual(ITEMS.map(startupGroup), ['normal', 'system', 'heavy', 'caution', 'caution']);
  assert.deepEqual(auditScene(view()).groups.map(g => [g.id, g.count]), [['caution', 2], ['heavy', 1], ['normal', 1], ['system', 1]]);
  for (const i of ITEMS) assert.doesNotMatch(startupSay(i), /[어아에해]요/);
});

test('진단을 누르면 전체를 한 번 부르고, 설정은 정해진 이름으로만 연다', async t => {
  const h = harness(t);
  await h.panel.show('a');
  assert.equal(h.find('tab', 'security'), null);
  await h.press('run');
  assert.deepEqual(h.calls.at(-1), ['run', { scope: 'all' }]);
  assert.equal(h.host.querySelectorAll('.pa-list .pa-row').length, 6);
  for (const key of ['firewall', 'windowsdefender', 'windowsupdate', 'lockscreen', 'powersleep', 'deviceencryption']) { await h.press('open', key); assert.deepEqual(h.calls.at(-1), ['openSetting', key]); }
  await h.press('tab', 'startup');
  assert.match(h.host.textContent, /작업 관리자 > 시작 앱/);
  await h.press('open', 'startupapps');
  await h.press('group', 'caution');
  assert.equal(h.find('group', 'caution').getAttribute('aria-expanded'), 'false');
});

test('한쪽만 실패하면 나머지 결과와 까닭을 함께 보인다', async t => {
  const h = harness(t, { run: { ...view(), startup: null, ok: false, code: 'AUDIT_FAILED' } });
  await h.panel.show('a'); await h.press('run');
  assert.match(h.host.textContent, /일부 항목을 진단하지 못했습니다/);
  assert.equal(h.host.querySelectorAll('.pa-list .pa-row').length, 6);
});

test('계정이 바뀌면 결과를 바로 비우고, 앞 계정의 늦은 결과를 버린다', async t => {
  let release;
  const h = harness(t, { run: () => new Promise(r => { release = r; }) });
  await h.panel.show('a'); await h.press('run');
  const next = h.panel.show('b');
  release(view()); await next; await settle();
  assert.equal(h.find('tab', 'security'), null);
  await h.panel.show(null);
  assert.deepEqual([h.host.hidden, h.host.children.length], [true, 0]);
});

test('앱 안: 내 PC 진단 방에 서고, 설정과 펼침에서 내보내기 창을 열며, 로그아웃하면 모두 비운다', async t => {
  const { window, document } = createMiniWindow(), make = document.createElement.bind(document);
  document.createElement = tag => { const n = make(tag); if (tag === 'dialog') { n.showModal = () => { n.open = true; }; n.close = () => { n.open = false; }; } return n; };
  globalThis.document = document; globalThis.window = window;
  const { mountOrbFace } = await import('../renderer/orb-face.mjs');
  const root = document.createElement('div');
  root.id = 'portal-entry';
  document.body.append(root);
  const face = mountOrbFace(root, {
    initialState: { status: 'restoring' }, getReducedMotion: () => true,
    onEnter: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onContinuePersonal: () => ({ ok: true, action: 'purpose', purposeMode: 'existing' }), onOpenSpace: dest => ({ ok: true, destination: dest }),
    pcAudit: { snapshot: async () => view(), run: async () => view(), openSetting: async () => ({ ok: true }) },
    solioExport: { preview: async () => ({ ok: true, sections: [] }) },
  });
  t.after(() => { face.dispose(); delete globalThis.document; delete globalThis.window; });
  const until = async (check, what) => { for (let i = 0; i < 800; i++) { if (check()) return; await new Promise(r => setTimeout(r, 3)); } assert.fail(what); };
  const shown = sel => { const n = root.querySelector(sel); return !n.hidden && n.children.length > 0; };
  face.setState({ status: 'signed-in', accountKey: '20000000-0000-4000-8000-000000000002', generation: 1 });
  await until(() => face.clientMode() === 'app' && root.querySelector('.orb-stage').dataset.ui === 'app', 'the app layer');
  face.handle('foot', 'settings'); await settle();
  face.handle('room', { room: 'settings', key: 'export', act: 'export-open', arg: '', fields: {} }); await settle();
  assert.equal(document.querySelector('dialog').open, true, '설정 방에서 연다');
  document.querySelector('dialog [data-fx-act="close"]').click(); await settle();
  face.handle('room', { room: 'settings', key: 'pc', act: 'pc-open', arg: '', fields: {} }); await settle();
  assert.ok(shown('[data-pc-audit="pc"]'), '내 PC 진단 방');
  assert.match(root.querySelector('[data-pc-audit="pc"]').textContent, /확인할 보안 항목 2건/);
  face.handle('aside-back'); face.handle('aside-back'); await settle();
  face.handle('room-go', 'export'); await settle();
  assert.equal(document.querySelector('dialog').open, true, '펼침에서 연다');
  face.setState({ status: 'signed-out', generation: 2 }); await settle(30);
  assert.equal(document.querySelector('dialog').open, false, '로그아웃하면 창을 닫는다');
  for (const sel of ['[data-pc-audit="pc"]', '[data-pc-audit="backup"]']) assert.equal(root.querySelector(sel).children.length, 0, sel);
  assert.deepEqual(window.__errors, []);
});

test('보안 행은 고정 세 열, 비활성 탭은 또렷하고 고른 탭은 어둠 표면이다', async () => {
  const fs = await import('node:fs');
  const css = fs.readFileSync(new URL('../renderer/pc-audit.css', import.meta.url), 'utf8');
  assert.match(css, /\.pa-row\.pa-check\{display:grid;grid-template-columns:minmax\(0,1fr\) 72px 156px/);
  assert.match(css, /\.pa \.oss-track button\{color:rgba\(243,241,236,\.74\)\}/);
  assert.match(css, /\.pa \.oss-track button\[aria-pressed="true"\]\{background:rgba\(243,241,236,\.16\)/);
  assert.match(css, /@media \(max-width:640px\)\{[^]*\.pa-row\.pa-check\{grid-template-columns:minmax\(0,1fr\) auto/);
});

test('다시 읽기가 성공하면 앞서 남은 실패 안내를 비우고, 확인 필요 행의 설정 단추는 한 단계 밝다(R2B1-P2-3)', async t => {
  const { document, window } = createMiniWindow(), host = document.createElement('section');
  document.body.append(host);
  let changed = null, answer = { ok: false, code: 'AUDIT_FAILED' };
  const panel = mountPcAudit(host, { snapshot: async () => answer, run: async () => view(), openSetting: async () => ({ ok: true }), onChanged: cb => { changed = cb; return () => {}; } });
  t.after(() => { panel.dispose(); assert.deepEqual(window.__errors, []); });
  await panel.show('a'); await settle();
  const tell = () => host.querySelector('[data-fx-live]');
  assert.match(tell().textContent, /진단하지 못했습니다/);
  answer = view();
  changed(); await settle();
  assert.equal(tell().textContent, '', '성공한 새 결과를 그리면 실패 안내가 남지 않는다');
  assert.equal(tell().hidden, true);
  const hot = [...host.querySelectorAll('.pa-open.pa-hot')].map(b => b.dataset.fxArg).sort();
  assert.deepEqual(hot, ['ports', 'updates'].map(id => ({ ports: 'windowsdefender', updates: 'windowsupdate' })[id]).sort());
  assert.equal(host.querySelector('[data-fx-arg="firewall"]').classList.contains('pa-hot'), false);
  const fs = await import('node:fs');
  const css = fs.readFileSync(new URL('../renderer/pc-audit.css', import.meta.url), 'utf8');
  assert.match(css, /\.pa-check \.pa-text b\{font-weight:600;color:var\(--paper\)\}/);
  assert.match(css, /\.pa-check \.pa-text p\{font-size:13\.5px;color:var\(--soft\)\}/);
  assert.match(css, /\.pa-open\.pa-hot\{border-color:rgba\(243,241,236,\.58\);color:var\(--paper\)\}/);
  assert.match(css, /\.pa-ch\{[^}]*color:rgba\(243,241,236,\.78\)/);
});

/* ── 비밀키 유출 위생과 AI 캐시(2026-12-07 점검실 01, 설계 0절 P1-6 · P1-7 · P1-12) ── */
const HY_MB = 1024 ** 2, HY_GB = 1024 ** 3;
const hySnap = (pcHygiene, checked = true) => ({ ok: true, aiRuntime: { status: 'idle', tools: [] }, pcHygiene, checkedAt: { aiRuntime: null, pcHygiene: checked ? Date.now() - 60000 : null }, running: [] });
function hyHarness(t, inspectAnswers = {}, { withInspect = true } = {}) {
  const { document, window } = createMiniWindow(), host = document.createElement('section'), calls = [];
  document.body.append(host);
  const call = (name, fallback) => (...a) => { calls.push([name, ...a]); const v = inspectAnswers[name] ?? fallback; return Promise.resolve(typeof v === 'function' ? v(...a) : v); };
  const inspect = { snapshot: call('snapshot', hySnap(null, false)), run: call('run', hySnap(null, false)), onChanged: () => () => {} };
  const api = { snapshot: async () => EMPTY, run: async () => view(), openSetting: async () => ({ ok: true }), onChanged: () => () => {} };
  const panel = mountPcAudit(host, api, withInspect ? { inspect } : {});
  t.after(() => { panel.dispose(); assert.deepEqual(window.__errors, []); });
  return { host, panel, calls, section: () => host.querySelector('.pa-hy') };
}

test('위생 구역: 등록한 작업 폴더가 없으면 「사무실에 연결된 작업 폴더가 없습니다」라고만 하고 양호라 하지 않는다', async t => {
  const h = hyHarness(t, { snapshot: hySnap({ secrets: { status: 'idle', reposChecked: 0, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: { totalBytes: 0, capped: false, items: [] } }) });
  await h.panel.show('a'); await settle();
  const s = h.section();
  assert.ok(s, '구역이 선다');
  assert.equal(s.querySelector('.pa-hy-h').textContent, '비밀키 유출 위생과 AI 캐시');
  assert.equal(s.querySelector('.pa-hy-say').textContent, 'AI 직원에 연결된 작업 폴더가 없습니다.');
  assert.doesNotMatch(s.textContent, /양호|찾지 못했습니다/);
  assert.match(s.textContent, /이 PC에 알려진 AI 캐시 폴더가 없습니다/);
});

test('위생 구역: 위험 파일은 저장소 이름, 상대 경로, 추적됨 · 스테이징됨 · 추적 안 됨을 보이고, 캐시는 MB · GB와 상한의 「이상」을 붙인다', async t => {
  const items = [
    { repoName: 'shop-site', file: '.env', kind: 'tracked', type: 'env' },
    { repoName: 'shop-site', file: 'keys/server.pem', kind: 'staged', type: 'key-file' },
    { repoName: 'blog', file: 'config/credentials.json', kind: 'untracked', type: 'credentials' },
  ];
  const caches = { totalBytes: 3.2 * HY_GB, capped: true, items: [{ id: 'hf', label: 'Hugging Face 모델', bytes: 2.9 * HY_GB, capped: true }, { id: 'npm', label: 'npm 캐시', bytes: 300 * HY_MB, capped: false }] };
  const h = hyHarness(t, { snapshot: hySnap({ secrets: { status: 'warn', reposChecked: 2, failedRepos: 0, riskCount: 4, items }, aiCaches: caches }) });
  await h.panel.show('a'); await settle();
  const s = h.section();
  assert.equal(s.querySelector('.pa-hy-say').textContent, '비밀키처럼 보이는 파일 4건이 저장소에 있습니다.');
  const rows = [...s.querySelectorAll('.pa-hy-list')[0].querySelectorAll('.pa-row')].map(li => [li.querySelector('b').textContent, li.querySelector('p').textContent, li.querySelector('.pa-word').textContent]);
  assert.deepEqual(rows, [['.env', 'shop-site 저장소, 환경 변수 파일', '추적됨'], ['keys/server.pem', 'shop-site 저장소, 인증서 키 파일', '스테이징됨'], ['config/credentials.json', 'blog 저장소, 자격 증명 파일', '추적 안 됨']]);
  assert.match(s.textContent, /그 밖에 1건이 더 있습니다/);
  const sizes = [...s.querySelectorAll('.pa-hy-size')].map(n => n.textContent);
  assert.deepEqual(sizes, ['2.9GB 이상', '300MB']);
  assert.match(s.textContent, /AI 캐시 합계 3\.2GB 이상/);
  assert.match(s.textContent, /지우거나 옮기지 않고 크기만 쟀습니다/);
  // 추적 중이거나 스테이징된 파일은 제외 목록만으로 빠지지 않는다고 분명히 말한다(GPT 검수 GA1)
  assert.match(s.textContent, /제외 목록\(\.gitignore\) 추가만으로 빠지지 않습니다/);
  assert.match(s.textContent, /추적에서 먼저 뺀 뒤/);
  assert.doesNotMatch(s.textContent, /[·—]|Claude Code/);
});

test('위생 구역: 추적 안 된 파일만 있으면 제외 목록 안내만 하고, 상한 크기는 내려 적으며, 저장소 확인 실패를 시간 초과로 단정하지 않는다(GPT 검수 GA1 · GA12 · GA13)', async t => {
  const items = [{ repoName: 'blog', file: '.env.local', kind: 'untracked', type: 'env' }];
  const caches = { totalBytes: 1.06 * HY_GB, capped: true, items: [{ id: 'hf', label: 'Hugging Face 모델', bytes: 1.06 * HY_GB, capped: true }, { id: 'npm', label: 'npm 캐시', bytes: 300.7 * HY_MB, capped: true }] };
  const h = hyHarness(t, { snapshot: hySnap({ secrets: { status: 'warn', reposChecked: 1, failedRepos: 0, riskCount: 1, items }, aiCaches: caches }) });
  await h.panel.show('a'); await settle();
  const s = h.section();
  assert.match(s.textContent, /저장소에 올라가지 않게 제외 목록\(\.gitignore\)에 넣으세요\./);
  assert.doesNotMatch(s.textContent, /추가만으로 빠지지 않습니다/);
  assert.deepEqual([...s.querySelectorAll('.pa-hy-size')].map(n => n.textContent), ['1.0GB 이상', '300MB 이상']);
  assert.match(s.textContent, /AI 캐시 합계 1\.0GB 이상/);
  const f = hyHarness(t, { snapshot: hySnap({ secrets: { status: 'unknown', reposChecked: 1, failedRepos: 2, riskCount: 0, items: [] }, aiCaches: null }) });
  await f.panel.show('a'); await settle();
  assert.match(f.section().textContent, /저장소 2곳을 확인하지 못했습니다\. 다시 점검해 주세요\./);
  assert.doesNotMatch(f.section().textContent, /시간 안에/);
});

test('위생 구역: 「다시 점검」은 본체에 pc-hygiene 범위만 묻고, 답이 오면 그 판으로 바꾼다. 진단 쪽 꽉 찬 단추는 하나뿐이다', async t => {
  const fresh = hySnap({ secrets: { status: 'ok', reposChecked: 3, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: { totalBytes: 50 * HY_MB, capped: false, items: [{ id: 'pip', label: 'pip 캐시', bytes: 50 * HY_MB }] } });
  const h = hyHarness(t, { run: fresh });
  await h.panel.show('a'); await settle();
  let s = h.section();
  assert.equal(s.querySelector('.pa-hy-say').textContent, '비밀키 파일과 AI 캐시를 아직 살피지 않았습니다.');
  const btn = s.querySelector('[data-fx-act="hy-run"]');
  assert.equal(btn.textContent, '지금 점검');
  assert.ok(btn.className.includes('oss-ghost'), '선 단추다');
  btn.click(); await settle();
  assert.deepEqual(h.calls.filter(c => c[0] === 'run'), [['run', { scope: 'pc-hygiene' }]]);
  s = h.section();
  assert.equal(s.querySelector('.pa-hy-say').textContent, '저장소 3곳에서 비밀키 파일을 찾지 못했습니다.');
  assert.equal(s.querySelector('[data-fx-act="hy-run"]').textContent, '다시 점검');
  assert.equal(h.host.querySelectorAll('.oss-pill').length, 1, '꽉 찬 단추는 진단하기 하나다');
});

test('위생 구역: 확인하지 못한 저장소는 확인 못함으로 말하고, inspect를 받지 않은 자리(업무 백업 방)에는 서지 않는다', async t => {
  const h = hyHarness(t, { snapshot: hySnap({ secrets: { status: 'unknown', reposChecked: 0, failedRepos: 2, riskCount: 0, items: [], reason: 'GIT_MISSING' }, aiCaches: null }) });
  await h.panel.show('a'); await settle();
  assert.equal(h.section().querySelector('.pa-hy-say').textContent, '일부 저장소를 확인하지 못했습니다.');
  assert.match(h.section().textContent, /Git을 찾지 못했습니다/);
  const plain = hyHarness(t, {}, { withInspect: false });
  await plain.panel.show('a'); await settle();
  assert.equal(plain.section(), null);
});

test('진단 다리가 없는 PC(hyOnly): 위생 구역이 .oss.pa의 첫 자식으로 서고, 겹친 위쪽 테두리와 여백을 지운다(F2)', async t => {
  const { document, window } = createMiniWindow(), host = document.createElement('section');
  document.body.append(host);
  const snap = hySnap({ secrets: { status: 'ok', reposChecked: 1, failedRepos: 0, riskCount: 0, items: [] }, aiCaches: null });
  const inspect = { snapshot: async () => snap, run: async () => snap, onChanged: () => () => {} };
  const panel = mountPcAudit(host, null, { inspect });
  t.after(() => { panel.dispose(); assert.deepEqual(window.__errors, []); });
  await panel.show('a'); await settle();
  const body = host.querySelector('.oss.pa');
  assert.ok(body, '몸통이 선다');
  const first = body.children[0];
  assert.ok(first && first.className.split(/\s+/).includes('pa-hy'), '위생 구역이 첫 자식이다');
  assert.equal(body.querySelector('[data-fx-act="run"]'), null, '진단 단추는 서지 않는다');
  const fs = await import('node:fs');
  const css = fs.readFileSync(new URL('../renderer/pc-audit.css', import.meta.url), 'utf8');
  assert.match(css, /#portal-entry \.pa \.pa-hy:first-child\{margin-top:0;padding-top:0;border-top:0\}/);
});
