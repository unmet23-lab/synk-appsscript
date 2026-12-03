// 「솔리오 없이 이어 하기」 창(renderer/solio-export-*.mjs)과 앱 안의 입구
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiniWindow } from './fixtures/mini-dom.mjs';
import { codeSay, exportScene, exportSettingsRow, SECTIONS, toggleTool } from '../renderer/solio-export-model.mjs';
import { mountSolioExport } from '../renderer/solio-export-view.mjs';

const KEYS = SECTIONS.map(s => s[0]);
const PREVIEW = { ok: true, targets: {}, maskedCount: 1, sections: SECTIONS.map(([key, title]) => ({ key, title, count: 2, text: key === 'departments' ? '<img src=x onerror=alert(1)> [REDACTED]' : '' })) };
const DONE = { ok: true, folderName: '내 프로젝트', files: ['AGENTS.md', 'export-manifest.json'], verified: true, maskedCount: 1 };
const settle = async () => { for (let i = 0; i < 12; i++) await new Promise(r => setImmediate(r)); };

function harness(t, answers = {}) {
  const { document, window } = createMiniWindow(), calls = [], make = document.createElement.bind(document);
  // 작은 DOM에는 dialog의 여닫기가 없다
  document.createElement = tag => { const n = make(tag); if (tag === 'dialog') { n.showModal = () => { n.open = true; }; n.close = () => { n.open = false; }; } return n; };
  const call = (name, fallback) => (...a) => { calls.push([name, ...a]); const v = answers[name] ?? fallback; return Promise.resolve(typeof v === 'function' ? v(...a) : v); };
  let closed = 0;
  const view = mountSolioExport({ doc: document, api: { preview: call('preview', PREVIEW), exportBundle: call('exportBundle', DONE), openLastFolder: call('openLastFolder', { ok: true }) }, onClose: () => { closed += 1; } });
  t.after(() => { view.dispose(); assert.deepEqual(window.__errors, []); });
  const dialog = () => document.querySelector('dialog'), find = (act, arg = '') => dialog().querySelector(`[data-fx-act="${act}"][data-fx-arg="${arg}"]`);
  return { view, calls, dialog, find, closed: () => closed, press: async (act, arg) => { const b = find(act, arg); assert.ok(b && !b.disabled, `${act} ${arg || ''}`); b.click(); await settle(); } };
}

test('한 폴더에는 한 꼴: 다른 꼴을 누르면 옮겨 가고, 하나는 늘 남는다', () => {
  assert.deepEqual(toggleTool(['claude'], 'codex'), ['codex']);
  assert.deepEqual(toggleTool(['codex'], 'cursor'), ['codex', 'cursor']);
  assert.deepEqual(toggleTool(['codex', 'cursor'], 'codex'), ['cursor']);
  assert.deepEqual(toggleTool(['cursor'], 'cursor'), ['cursor']);
  assert.deepEqual(toggleTool(['codex', 'cursor'], 'claude'), ['claude']);
  assert.match(codeSay({ code: 'ONE_LAYOUT' }), /폴더를 나눠/);
  assert.match(codeSay({ code: 'MARKER_CONFLICT', backups: ['AGENTS.md.bak'] }), /AGENTS\.md\.bak/);
});

test('고르고 내보내면 본체의 계약 그대로 부르고, 영수증과 폴더 열기를 보인다', async t => {
  const h = harness(t);
  assert.equal(h.view.open(), true); await settle();
  assert.match(h.dialog().textContent, /지금 AI 설정을 다른 도구용 파일로 내보냅니다\./);
  assert.match(h.dialog().textContent, /솔리오를 지워도 Claude Code나 Codex에서 지금 규칙 그대로 이어서 일할 수 있습니다\./);
  assert.match(h.dialog().querySelector('.sx-acts .sx-privacy').textContent, /^API 키와 로그인 정보는 자동으로 가려서 저장합니다\.$/);
  assert.deepEqual([...h.dialog().querySelectorAll('[data-fx-act="tool"]')].map(b => b.textContent), ['Claude Code', 'Codex', 'Cursor', 'Windsurf'], '탭에는 도구 이름만 둔다');
  assert.match(h.dialog().querySelector('.sx-files').textContent, /CLAUDE\.md/);
  assert.doesNotMatch(h.dialog().textContent.replace(PREVIEW.sections[1].text, ''), /REDACTED|[·—]/);
  for (const [, title] of SECTIONS) assert.ok(h.dialog().textContent.includes(title));
  await h.press('tool', 'codex'); await h.press('tool', 'cursor'); await h.press('section', 'folders');
  assert.match(h.dialog().querySelector('.sx-files').textContent, /AGENTS\.md/, '아래 한 줄 안내가 만들 파일 이름을 말한다');
  assert.equal(h.dialog().querySelectorAll('.sx-pill').length, 1, '꽉 찬 단추는 하나다');
  await h.press('run');
  assert.deepEqual(h.calls.at(-1), ['exportBundle', { targets: ['codex', 'cursor'], sections: KEYS.filter(k => k !== 'folders') }]);
  assert.match(h.dialog().textContent, /내 프로젝트 폴더/);
  assert.match(h.dialog().textContent, /AGENTS\.mdCodex, Cursor/);
  await h.press('open');
  assert.deepEqual(h.calls.at(-1), ['openLastFolder']);
  await h.press('close');
  assert.deepEqual([h.view.isOpen(), h.closed(), h.dialog().textContent], [false, 1, '']);
});

test('미리보기는 글로만 넣는다', async t => {
  const h = harness(t);
  h.view.open(); await settle();
  await h.press('peek', 'departments');
  assert.equal(h.dialog().querySelector('img'), null);
  assert.match(h.dialog().querySelector('pre').textContent, /<img src=x/);
});

test('실패와 취소는 고른 것을 그대로 두고, 검증에 실패하면 폴더 열기를 두지 않는다', async t => {
  const h = harness(t, { exportBundle: { ok: false, code: 'CANCELLED' } });
  h.view.open(); await settle();
  await h.press('tool', 'windsurf'); await h.press('run');
  assert.match(h.dialog().textContent, /폴더를 고르지 않아/);
  assert.equal(h.find('tool', 'windsurf').getAttribute('aria-pressed'), 'true');
  const bad = harness(t, { exportBundle: { ...DONE, verified: false } });
  bad.view.open(); await settle(); await bad.press('run');
  assert.equal(bad.find('open'), null);
  assert.match(bad.dialog().textContent, /검증을 통과하지 못했습니다/);
});

test('닫힌 뒤(계정 바뀜)에 온 답은 그리지 않는다', async t => {
  let release;
  const h = harness(t, { preview: () => new Promise(r => { release = r; }) });
  h.view.open();
  h.view.close();
  release(PREVIEW); await settle();
  assert.equal(h.dialog().textContent, '');
});

test('창을 연 채 최대화하면 복제한 창 단추의 data-maximized가 원본을 따라가고, 닫거나 버리면 지켜보기를 끊는다', async t => {
  const { document, window } = createMiniWindow(), make = document.createElement.bind(document);
  document.createElement = tag => { const n = make(tag); if (tag === 'dialog') { n.showModal = () => { n.open = true; }; n.close = () => { n.open = false; }; } return n; };
  const watched = [];
  window.MutationObserver = class { constructor(cb) { this.cb = cb; this.on = false; watched.push(this); } observe(target, opts) { this.target = target; this.opts = opts; this.on = true; } disconnect() { this.on = false; } };
  const root = make('div'); root.id = 'portal-entry';
  const bar = make('div'); bar.className = 'portal-window-actions';
  const max = make('button'); max.setAttribute('data-window', 'maximize'); max.setAttribute('data-maximized', 'false');
  Object.defineProperty(max, 'offsetWidth', { get: () => 40 });
  max.cloneNode = () => { const c = make('button'); c.setAttribute('data-window', 'maximize'); c.setAttribute('data-maximized', max.getAttribute('data-maximized')); return c; };
  bar.append(max); root.append(bar); document.body.append(root);
  const view = mountSolioExport({ doc: document, api: { preview: async () => PREVIEW } });
  t.after(() => view.dispose());
  assert.equal(view.open(), true); await settle();
  const copy = document.querySelector('dialog .sx-win button');
  assert.ok(copy);
  assert.equal(watched.length, 1);
  assert.deepEqual(watched[0].opts.attributeFilter, ['data-maximized', 'aria-label']);
  max.setAttribute('data-maximized', 'true'); watched[0].cb([]);
  assert.equal(copy.getAttribute('data-maximized'), 'true');
  max.setAttribute('data-maximized', 'false'); watched[0].cb([]);
  assert.equal(copy.getAttribute('data-maximized'), 'false');
  view.close();
  assert.equal(watched[0].on, false, '닫으면 끊는다');
  view.open(); await settle();
  assert.equal(watched.at(-1).on, true);
  view.dispose();
  assert.equal(watched.every(w => !w.on), true, '버리면 모두 끊는다');
  assert.deepEqual(window.__errors, []);
});

test('선택 탭과 내용 보기: 흰 알약은 내보내기 하나, 탭은 어둠 표면, 내용 보기는 또렷하다', () => {
  const css = fs.readFileSync(new URL('../renderer/solio-export.css', import.meta.url), 'utf8');
  assert.match(css, /\.oss-track button\[aria-pressed="true"\]\{background:rgba\(243,241,236,\.16\);color:var\(--paper\);box-shadow:inset 0 0 0 1px rgba\(243,241,236,\.28\)\}/);
  assert.match(css, /\.sx-link\{[^}]*color:rgba\(243,241,236,\.78\)/);
  assert.match(css, /\.sx-acts\{[^}]*border-top:1px solid var\(--hair\)/);
});

test('내보낼 항목이 없으면 누를 수 없다', () => {
  assert.equal(exportScene({ preview: PREVIEW, sections: [] }).can, false);
  assert.equal(exportScene({ preview: PREVIEW }).can, true);
  assert.deepEqual(exportSettingsRow().more[1], ['acts', [['내보내기 창 열기', 'export-open', '', '']]]);
});

test('launcher가 두 다리를 넘기고, index.html이 두 겉을 잇는다', () => {
  const read = name => fs.readFileSync(new URL('../renderer/' + name, import.meta.url), 'utf8'), launcher = read('launcher.mjs'), html = read('index.html');
  for (const name of ['solioExport', 'pcAudit']) assert.ok(launcher.includes(`${name}:bridge?.${name}||null`), name);
  for (const name of ['solio-export', 'pc-audit']) assert.ok(html.includes(`href="./${name}.css"`), name);
});

test('내보내는 중에도 내용 보기와 접기는 동작한다(R2B1-P1)', async t => {
  let release;
  const h = harness(t, { exportBundle: () => new Promise(r => { release = r; }) });
  h.view.open(); await settle();
  h.find('run').click(); await settle();
  assert.equal(h.find('run').disabled, true);
  const peek = h.find('peek', 'departments');
  assert.equal(peek.disabled, false);
  await h.press('peek', 'departments');
  assert.ok(h.dialog().querySelector('pre'), '내보내는 중에 펼쳐진다');
  await h.press('peek', 'departments');
  assert.equal(h.dialog().querySelector('pre'), null, '접힌다');
  assert.equal(h.find('section', 'folders').disabled, true, '고르기는 잠긴 채다');
  release(DONE); await settle();
  assert.match(h.dialog().textContent, /내보냈습니다/);
});

test('쓰기 실패 안내는 아래 고정 줄의 단추 바로 위에 보인다(R2B1-P2-2)', async t => {
  const h = harness(t, { exportBundle: { ok: false, code: 'EXPORT_FAILED' } });
  h.view.open(); await settle();
  for (const [key] of SECTIONS) await h.press('peek', key);
  await h.press('run');
  const tell = h.dialog().querySelector('.sx-acts .oss-tell');
  assert.ok(tell, '안내 자리가 고정 줄 안에 있다');
  assert.match(tell.textContent, /파일을 쓰지 못했습니다/);
  assert.equal(tell.hidden, false);
  const css = fs.readFileSync(new URL('../renderer/solio-export.css', import.meta.url), 'utf8');
  assert.match(css, /\.oss-then\{[^}]*15px[^}]*color:var\(--soft\)/, '보조 문장은 제목보다 작은 보조 크기다');
});
