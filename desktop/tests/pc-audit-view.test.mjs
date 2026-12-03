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
