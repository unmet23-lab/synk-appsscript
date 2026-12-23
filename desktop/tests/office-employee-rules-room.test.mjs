// 솔리오 유료 3(12-04) 「직원 특징과 규칙」 화면의 줄 자료와 방(office-employee-rules-model.mjs · office-employee-rules-room.mjs). DOM 없이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from './fixtures/orb-face-source.mjs';
import * as M from '../renderer/office-employee-rules-model.mjs';
import { createEmployeeRulesRoom } from '../renderer/office-employee-rules-room.mjs';
import { createOfficeRoom } from '../renderer/office-room.mjs';

const SHA_C = 'a'.repeat(64), SHA_A = 'b'.repeat(64);
const SNAP = (patch = {}) => ({ ok: true,
  department: { id: 'dev001', name: '개발부', tool: 'claude', role: '웹 가게를 고칩니다.', prohibitions: ['결제 코드를 건드리지 않는다', '배포하지 않는다', '고객 정보를 출력하지 않는다'], kind: 'folder', folderName: 'shop' },
  globalRules: { reportStyle: 'brief', permissionMode: 'confirm', chosen: true, guidanceLines: ['a', 'b'] },
  effectiveOrder: [],
  markdownFiles: [{ fileName: 'CLAUDE.md', exists: true, readable: true, content: '# 규칙\n', sha256: SHA_C, bytes: 1434, updatedAt: 1, symlinkBlocked: false, tooLarge: false },
    { fileName: 'AGENTS.md', exists: false, readable: false, content: null, sha256: null, bytes: 0, updatedAt: null, symlinkBlocked: false, tooLarge: false }],
  folderState: 'ok', ...patch });

function harness(answers = {}, first = SNAP()) {
  const calls = [];
  let snap = first;
  const api = {
    snapshot: id => { calls.push(['snapshot', id]); return Promise.resolve(typeof snap === 'function' ? snap(id) : snap); },
    saveDepartmentRules: input => { calls.push(['saveDepartmentRules', input]); const a = answers.saveDepartmentRules; return Promise.resolve(typeof a === 'function' ? a(input) : a ?? { ok: true }); },
    saveMarkdown: input => { calls.push(['saveMarkdown', input]); const a = answers.saveMarkdown; return Promise.resolve(typeof a === 'function' ? a(input) : a ?? { ok: true }); },
  };
  let n = 0;
  const room = createEmployeeRulesRoom({ api, changed: () => { n += 1; } });
  return { room, calls, set: s => { snap = s; }, redraws: () => n };
}
const flush = () => new Promise(r => setTimeout(r, 0));

test('모델: 적용 순서 01 공통 기준 → 02 이 부서 규칙 → 03 폴더 지침 파일과 파일 상태', () => {
  const layers = M.rulesLayers(SNAP());
  assert.deepEqual(layers.map(l => [l.no, l.title]), [['01', '공통 기준'], ['02', '이 부서 규칙'], ['03', '폴더 지침 파일']]);
  assert.deepEqual(layers[0].lines, ['보고 스타일 간략하게', '실행 권한 실행 전 확인']);
  assert.equal(layers[0].link, '앱 설정에서 바꾸기');
  assert.deepEqual(layers[1].lines, ['웹 가게를 고칩니다.', '금지 사항 3건']);
  assert.deepEqual(layers[2].files.map(f => [f.name, f.word]), [['CLAUDE.md', '적용 중, 1.4KB'], ['AGENTS.md', '파일 없음']]);
  assert.equal(M.mdState({ exists: true, symlinkBlocked: true }).word, '링크라 읽지 않음');
  assert.equal(M.sizeWord(820), '820B');
  assert.deepEqual(M.rulesHeadline(SNAP()), ['개발부 직원이 따르는 규칙입니다.', '공통 기준, 부서 규칙 4건, CLAUDE.md를 위에서 아래 순서로 적용합니다.']);
  assert.match(M.rulesHeadline(SNAP({ department: { ...SNAP().department, role: '', prohibitions: [] }, markdownFiles: [] }))[1], /^지금은 공통 기준을 적용합니다\.$/);
});

test('모델: 바뀜 판정, 금지 사항 더하기 한도와 겹침, 비밀값 모양', () => {
  const s = SNAP();
  assert.equal(M.rulesDirty(s, { role: s.department.role, bans: [...s.department.prohibitions] }), false);
  assert.equal(M.rulesDirty(s, { role: s.department.role, bans: [...s.department.prohibitions, ' '] }), false, '빈 줄은 바뀜이 아니다');
  assert.equal(M.rulesDirty(s, { role: '새 역할', bans: s.department.prohibitions }), true);
  assert.deepEqual(M.addBan(['a'], '  b '), { ok: true, list: ['a', 'b'] });
  assert.equal(M.addBan(['a'], 'a').same, true);
  assert.equal(M.addBan(Array.from({ length: 20 }, (_, i) => 'x' + i), 'y').code, 'LIMIT');
  assert.equal(M.addBan([], '').code, 'VALUE');
  assert.equal(M.looksSecret('키는 sk-ant-' + 'A'.repeat(24)), true);
  assert.equal(M.looksSecret('API 키를 쓰지 않는다'), false);
  assert.match(M.rulesCodeSay('CONFLICT'), /최신 내용을 다시 불러온 뒤/);
});

test('방: 역할과 금지 사항을 고치고 「부서 규칙 저장」은 바뀐 것이 있을 때만 보낸다', async () => {
  const h = harness();
  h.room.open('dev001'); await flush();
  let sc = h.room.scene();
  assert.equal(sc.stage, 'ready');
  assert.equal(sc.folderName, 'shop');
  assert.equal(sc.dirtyRules, false);
  await h.room.handle({ act: 'er-save-rules', fields: { 'er-role': sc.role.value, 'er-ban-0': sc.bans[0], 'er-ban-1': sc.bans[1], 'er-ban-2': sc.bans[2] } });
  assert.equal(h.calls.filter(c => c[0] === 'saveDepartmentRules').length, 0, '변경이 없으면 보내지 않는다');
  await h.room.handle({ act: 'er-ban-add', fields: { 'er-role': '웹 가게와 주문서를 고칩니다.', 'er-ban-0': sc.bans[0], 'er-ban-1': sc.bans[1], 'er-ban-2': sc.bans[2], 'er-ban-new': '가격을 바꾸지 않는다' } });
  sc = h.room.scene();
  assert.equal(sc.bans.length, 4);
  assert.equal(sc.role.value, '웹 가게와 주문서를 고칩니다.', '단추를 누를 때 함께 온 쓰던 글을 지킨다');
  assert.equal(sc.dirtyRules, true);
  await h.room.handle({ act: 'er-ban-remove', arg: '1', fields: { 'er-ban-0': sc.bans[0], 'er-ban-1': sc.bans[1], 'er-ban-2': sc.bans[2], 'er-ban-3': sc.bans[3] } });
  sc = h.room.scene();
  assert.deepEqual(sc.bans, ['결제 코드를 건드리지 않는다', '고객 정보를 출력하지 않는다', '가격을 바꾸지 않는다']);
  await h.room.handle({ act: 'er-save-rules', fields: { 'er-role': '웹 가게와 주문서를 고칩니다.', 'er-ban-0': sc.bans[0], 'er-ban-1': sc.bans[1], 'er-ban-2': sc.bans[2] } });
  assert.deepEqual(h.calls.find(c => c[0] === 'saveDepartmentRules'), ['saveDepartmentRules', { departmentId: 'dev001', role: '웹 가게와 주문서를 고칩니다.', prohibitions: ['결제 코드를 건드리지 않는다', '고객 정보를 출력하지 않는다', '가격을 바꾸지 않는다'] }]);
  assert.match(h.room.scene().live, /부서 규칙을 저장했습니다/);
});

test('방: 비밀값은 저장 전에 막고(SECRET_DETECTED), 본체가 막아도 붉은 안내로 알린다', async () => {
  const h = harness({ saveDepartmentRules: { ok: false, code: 'SECRET_DETECTED' } });
  h.room.open('dev001'); await flush();
  await h.room.handle({ act: 'er-save-rules', fields: { 'er-role': '키 sk-proj-' + 'Z'.repeat(30), 'er-ban-0': 'a' } });
  assert.equal(h.calls.filter(c => c[0] === 'saveDepartmentRules').length, 0);
  assert.equal(h.room.scene().error.code, 'SECRET_DETECTED');
  await h.room.handle({ act: 'er-save-rules', fields: { 'er-role': '다른 역할', 'er-ban-0': 'a' } });
  assert.equal(h.calls.filter(c => c[0] === 'saveDepartmentRules').length, 1);
  assert.equal(h.room.scene().error.code, 'SECRET_DETECTED');
});

test('방: MD 파일 전환 · 편집 · 저장은 처음 읽은 파일 확인 번호와 함께 가고, 없는 파일은 새로 만든다', async () => {
  const h = harness();
  h.room.open('dev001'); await flush();
  await h.room.handle({ act: 'er-tab', arg: 'md' });
  let sc = h.room.scene();
  assert.equal(sc.md.name, 'CLAUDE.md');
  assert.equal(sc.md.sha8, 'aaaaaaaa');
  assert.equal(sc.md.dirty, false);
  await h.room.handle({ act: 'er-file', arg: 'AGENTS.md', fields: { 'er-md': '# 규칙\n- 테스트를 먼저 돌린다\n' } });
  sc = h.room.scene();
  assert.equal(sc.md.name, 'AGENTS.md');
  assert.equal(sc.files.find(f => f.name === 'CLAUDE.md').edited, true, '다른 파일로 옮겨도 쓰던 글은 수정됨으로 남는다');
  assert.match(sc.md.note, /새로 만듭니다/);
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 에이전트 규칙\n' } });
  assert.deepEqual(h.calls.find(c => c[0] === 'saveMarkdown'), ['saveMarkdown', { departmentId: 'dev001', fileName: 'AGENTS.md', content: '# 에이전트 규칙\n', expectedSha256: null }]);
  await h.room.handle({ act: 'er-file', arg: 'CLAUDE.md' });
  assert.equal(h.room.scene().md.text, '# 규칙\n- 테스트를 먼저 돌린다\n');
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 규칙\n- 테스트를 먼저 돌린다\n' } });
  assert.deepEqual(h.calls.filter(c => c[0] === 'saveMarkdown').at(-1)[1].expectedSha256, SHA_C);
});

test('방: 외부 수정 충돌(CONFLICT)이면 쓰던 글을 두고 「최신 내용 다시 불러오기」를 주며, 누르면 지금 파일로 돌아간다', async () => {
  const h = harness({ saveMarkdown: { ok: false, code: 'CONFLICT' } });
  h.room.open('dev001'); await flush();
  await h.room.handle({ act: 'er-tab', arg: 'md' });
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 내 글\n' } });
  let sc = h.room.scene();
  assert.equal(sc.error.conflict, true);
  assert.equal(sc.md.text, '# 내 글\n');
  h.set(SNAP({ markdownFiles: [{ ...SNAP().markdownFiles[0], content: '# 남이 고친 글\n', sha256: SHA_A }, SNAP().markdownFiles[1]] }));
  await h.room.handle({ act: 'er-reload-md' });
  sc = h.room.scene();
  assert.equal(sc.error, null);
  assert.equal(sc.md.text, '# 남이 고친 글\n');
  assert.equal(sc.md.sha8, 'bbbbbbbb');
  assert.equal(sc.md.dirty, false);
  // 비밀값은 MD에서도 저장 전에 막는다
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': 'token ghp_' + 'a'.repeat(30) } });
  assert.equal(h.room.scene().error.code, 'SECRET_DETECTED');
  assert.equal(h.calls.filter(c => c[0] === 'saveMarkdown').length, 1);
  // 링크라 읽지 않는 파일은 고치지 않는다
  const l = harness({}, SNAP({ markdownFiles: [{ fileName: 'CLAUDE.md', exists: true, readable: false, symlinkBlocked: true, bytes: 10 }, SNAP().markdownFiles[1]] }));
  l.room.open('dev001'); await flush();
  await l.room.handle({ act: 'er-tab', arg: 'md' });
  assert.equal(l.room.scene().md.blocked, true);
  await l.room.handle({ act: 'er-save-md', fields: { 'er-md': 'x' } });
  assert.equal(l.calls.filter(c => c[0] === 'saveMarkdown').length, 0);
});

test('세대 가드: 다른 부서로 옮기거나 방을 닫은 뒤 늦게 온 판과 저장 답은 화면을 덮지 못한다', async () => {
  let give;
  const late = new Promise(r => { give = r; });
  const api = {
    snapshot: id => (id === 'dev001' ? late : Promise.resolve(SNAP({ department: { ...SNAP().department, id: 'mkt001', name: '마케팅부', folderName: 'mkt' } }))),
    saveDepartmentRules: () => Promise.resolve({ ok: true }), saveMarkdown: () => Promise.resolve({ ok: true }),
  };
  const room = createEmployeeRulesRoom({ api });
  room.open('dev001');
  room.open('mkt001'); await flush();
  give(SNAP()); await flush();
  assert.equal(room.scene().deptName, '마케팅부');
  let slow;
  const hold = new Promise(r => { slow = r; });
  const r2 = createEmployeeRulesRoom({ api: { snapshot: () => Promise.resolve(SNAP()), saveDepartmentRules: () => hold } });
  r2.open('dev001'); await flush();
  const p = r2.handle({ act: 'er-save-rules', fields: { 'er-role': '바뀐 역할' } });
  r2.close();
  slow({ ok: false, code: 'CONFLICT' }); await p;
  assert.equal(r2.departmentId, null);
  r2.open('dev001'); await flush();
  assert.equal(r2.scene().error, null, '닫기 전 요청의 답이 다시 연 방에 오류를 남기지 않는다');
});

test('사무실 연결: 「이 부서」 칸의 rules-open과 feature-open이 규칙 화면을 열고, ← 사무실로 닫는다', async () => {
  const snap = { ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null,
    departments: [{ id: 'dev001', name: '개발부', folder: 'C:\\shop' }], tasking: null };
  const rules = { snapshot: () => Promise.resolve(SNAP()), saveDepartmentRules: () => Promise.resolve({ ok: true }), saveMarkdown: () => Promise.resolve({ ok: true }) };
  const office = createOfficeRoom({ api: null, rulesApi: rules, snapshot: () => snap });
  const row = office.scene(snap, Date.now()).rows.find(r => r.key === 'd:dev001');
  assert.ok(row.more.some(m => m[0] === 'item' && m[1] === '직원 특징과 규칙' && m[4] === 'employee-rules'));
  await office.handle({ act: 'rules-open', arg: 'dev001' }); await flush();
  let sc = office.scene(snap, Date.now());
  assert.equal(sc.feature?.kind, 'employee-rules', '일 맡기기가 꺼진 판에서도 열린다');
  assert.equal(sc.feature.stage, 'ready');
  await office.handle({ act: 'er-close' });
  assert.equal(office.scene(snap, Date.now()).feature, undefined);
  await office.handle({ act: 'feature-open', key: 'd:dev001', arg: 'employee-rules' }); await flush();
  assert.equal(office.scene(snap, Date.now()).feature?.kind, 'employee-rules');
  // 규칙 다리가 없으면 줄도 화면도 없다
  const plain = createOfficeRoom({ api: null, snapshot: () => snap });
  assert.ok(!plain.scene(snap, Date.now()).rows.find(r => r.key === 'd:dev001').more.some(m => m[1] === '직원 특징과 규칙'));
  await plain.handle({ act: 'rules-open', arg: 'dev001' });
  assert.equal(plain.scene(snap, Date.now()).feature, undefined);
});

test('화면 문구와 연결: 가운뎃점 · 줄표 · 절대 경로 · 개발자 말을 쓰지 않고 글은 textContent로만 넣는다', async () => {
  const h = harness();
  h.room.open('dev001'); await flush();
  const text = JSON.stringify([h.room.scene(), M.rulesLayers(SNAP()), ['SECRET_DETECTED', 'CONFLICT', 'SYMLINK', 'TOO_LARGE'].map(M.rulesCodeSay)]);
  for (const bad of ['·', '—', 'SHA-256', 'JSON', '프롬프트', '토큰', '노드', '파서', 'C:\\\\']) assert.ok(!text.includes(bad), bad);
  const view = fs.readFileSync(new URL('../renderer/office-employee-rules-view.mjs', import.meta.url), 'utf8');
  assert.ok(!/innerHTML/.test(view));
  assert.match(view, /'부서 규칙 저장', 'er-save-rules', '', 'oss-pill'/);
  assert.match(view, /'지침 파일 저장', 'er-save-md', '', 'oss-pill'/);
  assert.match(view, /최신 내용 다시 불러오기/);
  assert.ok(!/파일 확인 번호|API 키|지침 파일\(MD\)/.test(view));
  assert.ok(!/API 키/.test(text));
  assert.match(view, /비밀번호나 로그인 키는 적지 마세요\./);
  assert.match(view, /dispose\(\) \{ host\.removeEventListener\('input', onInput\)/);
  const css = fs.readFileSync(new URL('../renderer/office-employee-rules.css', import.meta.url), 'utf8');
  assert.match(css, /grid-template-columns:340px minmax\(0,1fr\)/);
  assert.match(css, /font:400 14px\/1\.65/);
  const face = fs.readFileSync(new URL('../renderer/orb-face-view.mjs', import.meta.url), 'utf8');
  assert.match(face, /<div class="biz-host oss-host fx-host" data-off-rules hidden><\/div>/);
  assert.match(face, /\['employee-rules', '\[data-off-rules\]', createEmployeeRulesView\]/);
  assert.match(fs.readFileSync(new URL('../renderer/index.html', import.meta.url), 'utf8'), /office-employee-rules\.css/);
});

/* ── 12-04 1차 검수 회귀 ── */
const TOKEN = 'c'.repeat(64);
const MD = (patch = {}, more = {}) => SNAP({ folderToken: TOKEN, ...more, markdownFiles: [{ ...SNAP().markdownFiles[0], ...patch }, SNAP().markdownFiles[1]] });
const ban = sc => Object.fromEntries(sc.bans.map((b, i) => ['er-ban-' + i, b]));
const saves = (h, name) => h.calls.filter(c => c[0] === name).map(c => c[1]);
const deferred = () => { let give; const p = new Promise(r => { give = r; }); return { p, give }; };
async function rulesView(h) {
  const { createMiniWindow, MiniEvent } = await import('./fixtures/mini-dom.mjs');
  const { createEmployeeRulesView } = await import('../renderer/office-employee-rules-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const view = createEmployeeRulesView(host, p => { void h.room.handle(p); }, document);
  const f = k => host.querySelector(`[data-fx-f="${k}"]`);
  return { host, f, draw: () => view.render(h.room.scene()), type: (k, v) => { f(k).value = v; f(k).dispatchEvent(new MiniEvent('input', { bubbles: true })); } };
}

test('N3-P0-1: MD를 쓰는 중 밖에서 파일이 바뀌어도 처음 읽은 확인 번호와 폴더 번호로 저장한다(화면에 치기만 했어도)', async () => {
  const h = harness({ saveMarkdown: { ok: false, code: 'CONFLICT' } }, MD());
  h.room.open('dev001'); await flush();
  await h.room.handle({ act: 'er-tab', arg: 'md' });
  const v = await rulesView(h); v.draw();
  v.type('er-md', '# 쓰는 중\n'); // 단추를 누르지 않았다
  h.set(MD({ content: '# 남이 고침\n', sha256: SHA_A }, { folderToken: 'd'.repeat(64) }));
  h.room.changedOutside(); await flush(); v.draw();
  assert.equal(v.f('er-md').value, '# 쓰는 중\n');
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': v.f('er-md').value } });
  assert.deepEqual(saves(h, 'saveMarkdown'), [{ departmentId: 'dev001', fileName: 'CLAUDE.md', content: '# 쓰는 중\n', expectedSha256: SHA_C, expectedFolderToken: TOKEN }]);
  assert.equal(h.room.scene().error.conflict, true);
});

test('N3-P1-1: 손대지 않은 역할 · 금지 사항 · MD는 밖에서 바뀌면 새 값과 새 기준으로 바뀌고, 손댄 칸만 남는다', async () => {
  const h = harness({}, MD());
  h.room.open('dev001'); await flush();
  const v = await rulesView(h); v.draw();
  h.set(MD({ content: '# B판\n', sha256: SHA_A }, { department: { ...SNAP().department, role: 'B 역할', prohibitions: ['새 금지'] } }));
  h.room.changedOutside(); await flush(); v.draw();
  assert.equal(v.f('er-role').value, 'B 역할');
  assert.equal(v.f('er-ban-0').value, '새 금지');
  assert.equal(h.room.scene().dirtyRules, false);
  assert.deepEqual([h.room.scene().md.text, h.room.scene().md.dirty], ['# B판\n', false]);
  v.type('er-role', '내가 쓰는 역할');
  h.set(MD({}, { department: { ...SNAP().department, role: 'C 역할', prohibitions: ['C 금지'] } }));
  h.room.changedOutside(); await flush(); v.draw();
  assert.equal(v.f('er-role').value, '내가 쓰는 역할', '손댄 칸은 지킨다');
  assert.equal(v.f('er-ban-0').value, 'C 금지', '손대지 않은 칸은 새 값이다');
  await h.room.handle({ act: 'er-tab', arg: 'md' });
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 고침\n' } });
  assert.equal(saves(h, 'saveMarkdown')[0].expectedSha256, SHA_C, '손대지 않은 파일의 기준도 새 판을 따라간다');
});

test('N3-P1-2: 저장을 기다리는 동안 더 쓴 글은 남고, 다음 저장은 방금 저장한 판을 기준으로 한다', async () => {
  const d = deferred(), r = deferred();
  const h = harness({ saveMarkdown: () => d.p, saveDepartmentRules: () => r.p }, MD());
  h.room.open('dev001'); await flush();
  await h.room.handle({ act: 'er-tab', arg: 'md' });
  let p = h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 첫 저장\n' } });
  await h.room.handle({ act: 'er-input', arg: 'CLAUDE.md', fields: { 'er-md': '# 첫 저장\n더 씀\n' } });
  h.set(MD({ content: '# 첫 저장\n', sha256: SHA_A }));
  d.give({ ok: true, file: { sha256: SHA_A } }); await p;
  let sc = h.room.scene();
  assert.deepEqual([sc.md.text, sc.md.orig, sc.md.dirty, sc.md.sha8], ['# 첫 저장\n더 씀\n', '# 첫 저장\n', true, 'bbbbbbbb']);
  await h.room.handle({ act: 'er-tab', arg: 'role' });
  const bans = ban(h.room.scene());
  p = h.room.handle({ act: 'er-save-rules', fields: { 'er-role': '저장한 역할', ...bans } });
  await h.room.handle({ act: 'er-input', fields: { 'er-role': '저장한 역할 그리고 더', ...bans } });
  h.set(MD({ content: '# 첫 저장\n', sha256: SHA_A }, { department: { ...SNAP().department, role: '저장한 역할' } }));
  r.give({ ok: true }); await p;
  sc = h.room.scene();
  assert.deepEqual([sc.role.value, sc.role.base, sc.dirtyRules], ['저장한 역할 그리고 더', '저장한 역할', true]);
  assert.equal(sc.md.text, '# 첫 저장\n더 씀\n');
});

test('N3-P1-2: 저장 답에 확인 번호가 없어도 다시 읽은 판에서 기준을 잡고, 더 쓰지 않았으면 저장됨이 된다', async () => {
  const h = harness({}, MD());
  h.room.open('dev001'); await flush();
  await h.room.handle({ act: 'er-tab', arg: 'md' });
  h.set(MD({ content: '# 저장\n', sha256: SHA_A }));
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 저장\n' } });
  assert.deepEqual([h.room.scene().md.dirty, h.room.scene().md.sha8], [false, 'bbbbbbbb']);
});

test('N3-P1-3: 최신 내용을 불러오지 못하면 쓰던 글을 지우지 않고 까닭을 알린다', async () => {
  const h = harness({ saveMarkdown: { ok: false, code: 'CONFLICT' } }, MD());
  h.room.open('dev001'); await flush();
  await h.room.handle({ act: 'er-tab', arg: 'md' });
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 아까운 글\n' } });
  h.set({ ok: false, code: 'STORAGE' });
  await h.room.handle({ act: 'er-reload-md', fields: { 'er-md': '# 아까운 글\n' } });
  let sc = h.room.scene();
  assert.equal(sc.stage, 'ready');
  assert.equal(sc.md.text, '# 아까운 글\n');
  assert.match(sc.error.text, /불러오지 못했습니다/);
  assert.equal(sc.error.conflict, true, '다시 누를 수 있다');
  h.set(MD({ content: '# 최신\n', sha256: SHA_A }));
  await h.room.handle({ act: 'er-reload-md' });
  sc = h.room.scene();
  assert.deepEqual([sc.md.text, sc.error, sc.live], ['# 최신\n', null, '최신 내용을 다시 불러왔습니다.']);
});

test('N3-P1-4: CRLF 파일은 열기만 해서는 수정됨이 아니고, 저장할 때 줄바꿈을 되돌린다', async () => {
  const h = harness({}, MD({ content: '# 규칙\r\n- 하나\r\n' }));
  h.room.open('dev001'); await flush();
  await h.room.handle({ act: 'er-tab', arg: 'md' });
  const v = await rulesView(h); v.draw();
  assert.equal(v.f('er-md').value, '# 규칙\n- 하나\n');
  assert.equal(h.room.scene().md.dirty, false);
  assert.equal(v.host.querySelector('.er-dirty').textContent, '저장된 내용');
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 규칙\n- 하나\n' } });
  assert.equal(saves(h, 'saveMarkdown').length, 0);
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 규칙\n- 둘\n' } });
  assert.equal(saves(h, 'saveMarkdown')[0].content, '# 규칙\r\n- 둘\r\n');
});

test('N3-P2-3: 64KB는 UTF-8 바이트로 바로 재고, 넘으면 글은 두고 저장만 막는다', async () => {
  const h = harness({}, MD());
  h.room.open('dev001'); await flush();
  await h.room.handle({ act: 'er-tab', arg: 'md' });
  const v = await rulesView(h); v.draw();
  const big = '가'.repeat(21846); // 65,538바이트
  v.type('er-md', big);
  assert.equal(v.f('er-md').value.length, big.length);
  assert.equal(v.host.querySelector('[data-er-save="md"]').disabled, true);
  assert.equal(v.host.querySelector('[data-er-over]').hidden, false);
  assert.equal(v.host.querySelector('[data-er-over]').textContent, '파일 크기가 64KB를 넘었습니다. 조금 줄인 뒤 저장해 주세요.');
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': big } });
  assert.equal(saves(h, 'saveMarkdown').length, 0);
  assert.equal(h.room.scene().md.text.length, big.length);
  v.draw();
  v.type('er-md', '가'.repeat(21845)); // 65,535바이트
  assert.equal(v.host.querySelector('[data-er-save="md"]').disabled, false);
  assert.equal(M.mdBytes('a\nb', '\r\n'), 4, 'CRLF 파일은 실제로 쓰일 크기로 잰다');
});

test('N3-P2-4: 부서 폴더가 없거나 UTF-8이 아닌 파일이면 편집과 저장을 막고 까닭을 알린다', async () => {
  for (const [snap, re] of [[MD({ exists: false, readable: false }, { folderState: 'missing' }), /부서 폴더를 찾을 수 없어 지침 파일을 만들 수 없습니다/], [MD({ readable: false, content: null, sha256: null, encodingBlocked: true }), /UTF-8 형식이 아닌 파일이라 글자가 깨질 수 있어/]]) {
    const h = harness({}, snap);
    h.room.open('dev001'); await flush();
    await h.room.handle({ act: 'er-tab', arg: 'md' });
    const v = await rulesView(h); v.draw();
    assert.equal(h.room.scene().md.blocked, true);
    assert.match(h.room.scene().md.note, re);
    assert.equal(v.f('er-md').readOnly, true);
    await h.room.handle({ act: 'er-save-md', fields: { 'er-md': 'x' } });
    assert.equal(saves(h, 'saveMarkdown').length, 0);
  }
  assert.match(M.rulesCodeSay('ENCODING_UNSUPPORTED'), /여기서는 수정하지 않습니다/);
});

test('N3-P2-5: 부서 역할은 글자 수(이모지 하나는 한 글자)로 세고, 1000자를 넘으면 저장을 막는다', async () => {
  const h = harness();
  h.room.open('dev001'); await flush();
  const v = await rulesView(h); v.draw();
  assert.ok(!(v.f('er-role').maxLength > 0), '칸이 UTF-16 길이로 먼저 자르지 않는다');
  const fit = '😀'.repeat(1000), long = fit + '가';
  v.type('er-role', long);
  assert.equal(v.host.querySelector('[data-er-count]').textContent, '1001 / 1000자');
  assert.equal(v.host.querySelector('[data-er-save="rules"]').disabled, true);
  assert.equal(v.host.querySelector('[data-er-over]').hidden, false);
  await h.room.handle({ act: 'er-save-rules', fields: { 'er-role': long } });
  assert.equal(saves(h, 'saveDepartmentRules').length, 0);
  assert.equal(h.room.scene().role.value, long, '글은 자르지 않는다');
  v.draw();
  v.type('er-role', fit);
  assert.equal(v.host.querySelector('[data-er-save="rules"]').disabled, false);
  await h.room.handle({ act: 'er-save-rules', fields: { 'er-role': fit } });
  assert.equal(saves(h, 'saveDepartmentRules')[0].role, fit);
});

test('미학: 큰 갈래는 밑줄 탭, 파일 고르기만 알약이고 확인 번호는 화면에 없다', async () => {
  const h = harness({}, MD());
  h.room.open('dev001'); await flush();
  const v = await rulesView(h); v.draw();
  assert.equal(v.host.querySelector('.er-remove').textContent, '빼기');
  await h.room.handle({ act: 'er-tab', arg: 'md' }); v.draw();
  assert.ok(v.host.querySelector('.er-tabs') && v.host.querySelector('.er-switch'));
  assert.equal(v.host.querySelector('.er-mdmeta').textContent, '저장된 내용1.4KB');
  assert.ok(!v.host.textContent.includes('aaaaaaaa'));
  const css = fs.readFileSync(new URL('../renderer/office-employee-rules.css', import.meta.url), 'utf8');
  assert.match(css, /\.oss-pill\[disabled\][^{]*\{background:rgba\(243,241,236,\.12\);color:rgba\(243,241,236,\.52\)/);
});

/* ── 12-04 2차 검수 회귀 ── */
const AUTH_CODES = ['AUTH_CHANGED', 'NOT_ALLOWED', 'SIGN_IN_REQUIRED', 'FORBIDDEN'];
const openMd = async h => { h.room.open('dev001'); await flush(); await h.room.handle({ act: 'er-tab', arg: 'md' }); };

test('R2-N3-P1-1: 저장 중 다른 파일로 옮기면 충돌은 그 파일에만 남고, 다시 불러오기도 그 파일만 바꾼다', async () => {
  const d = deferred(), h = harness({ saveMarkdown: () => d.p }, MD());
  await openMd(h);
  const p = h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 내 글\n' } });
  await h.room.handle({ act: 'er-file', arg: 'AGENTS.md', fields: { 'er-md': '# 내 글\n' } });
  await h.room.handle({ act: 'er-input', arg: 'AGENTS.md', fields: { 'er-md': '# AGENTS 초안\n' } });
  d.give({ ok: false, code: 'CONFLICT' }); await p;
  assert.equal(h.room.scene().error, null, '옮겨 간 파일에는 충돌 안내가 없다');
  await h.room.handle({ act: 'er-reload-md', fields: { 'er-md': '# AGENTS 초안\n' } });
  assert.equal(h.room.scene().md.text, '# AGENTS 초안\n');
  h.set(MD({ content: '# 남의 글\n', sha256: SHA_A }));
  await h.room.handle({ act: 'er-file', arg: 'CLAUDE.md', fields: { 'er-md': '# AGENTS 초안\n' } });
  assert.deepEqual([h.room.scene().error.conflict, h.room.scene().error.file], [true, 'CLAUDE.md']);
  await h.room.handle({ act: 'er-file', arg: 'AGENTS.md' });
  await h.room.handle({ act: 'er-reload-md', arg: 'CLAUDE.md', fields: { 'er-md': '# AGENTS 초안\n' } });
  assert.equal(h.room.scene().md.text, '# AGENTS 초안\n');
  await h.room.handle({ act: 'er-file', arg: 'CLAUDE.md' });
  assert.deepEqual([h.room.scene().md.text, h.room.scene().error], ['# 남의 글\n', null]);
});

test('R2-N3-P1-2: 다시 불러온 파일을 읽을 수 없으면 초안을 지우지 않고 까닭을 알린다. 지워진 파일은 초안을 새 파일로 저장한다', async () => {
  for (const [bad, code] of [[{ tooLarge: true }, 'TOO_LARGE'], [{ symlinkBlocked: true }, 'SYMLINK'], [{ encodingBlocked: true }, 'ENCODING_UNSUPPORTED']]) {
    const h = harness({ saveMarkdown: { ok: false, code: 'CONFLICT' } }, MD());
    await openMd(h);
    await h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 아까운 글\n' } });
    h.set(MD({ readable: false, content: null, sha256: null, ...bad }));
    await h.room.handle({ act: 'er-reload-md', fields: { 'er-md': '# 아까운 글\n' } });
    const sc = h.room.scene();
    assert.deepEqual([sc.md.text, sc.error.code, sc.live], ['# 아까운 글\n', code, '']);
  }
  let answer = { ok: false, code: 'CONFLICT' };
  const h = harness({ saveMarkdown: () => answer }, MD());
  await openMd(h);
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 초안\n' } });
  h.set(MD({ exists: false, readable: false, content: null, sha256: null }));
  await h.room.handle({ act: 'er-reload-md', fields: { 'er-md': '# 초안\n' } });
  assert.deepEqual([h.room.scene().md.text, h.room.scene().error], ['# 초안\n', null]);
  answer = { ok: true, file: { sha256: SHA_A } };
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 초안\n' } });
  assert.equal(saves(h, 'saveMarkdown').at(-1).expectedSha256, null);
});

test('R2-N3-P1-3: 손대지 않은 금지 사항 줄은 밖의 최신값을 따르고, 고친 칸만 저장한다', async () => {
  const h = harness({}, SNAP({ department: { ...SNAP().department, prohibitions: ['가', '나'] } }));
  h.room.open('dev001'); await flush();
  await h.room.handle({ act: 'er-input', fields: { 'er-ban-0': '가 고침', 'er-ban-1': '나' } });
  h.set(SNAP({ department: { ...SNAP().department, role: '밖의 역할', prohibitions: ['가', '나 밖에서'] } }));
  h.room.changedOutside(); await flush();
  assert.deepEqual(h.room.scene().bans, ['가 고침', '나 밖에서']);
  assert.equal(h.room.scene().role.value, '밖의 역할');
  await h.room.handle({ act: 'er-save-rules', fields: {} });
  assert.deepEqual(saves(h, 'saveDepartmentRules'), [{ departmentId: 'dev001', prohibitions: ['가 고침', '나 밖에서'] }]);
  const rows = (...l) => l.map(([text, src]) => ({ text, src }));
  const merged = (...a) => M.mergeBans(...a).map(r => r.text);
  assert.deepEqual(merged(rows(['A!', 'A'], ['B', 'B']), ['A', 'B'], ['A', 'B', 'C']), ['A!', 'B', 'C'], '밖에서 더한 줄');
  assert.deepEqual(merged(rows(['A!', 'A'], ['B', 'B']), ['A', 'B'], ['A']), ['A!'], '밖에서 지운 줄');
  assert.deepEqual(merged(rows(['B', 'B'], ['새 줄', null]), ['A', 'B'], ['A', 'B2']), ['B2', '새 줄'], '내가 뺀 줄은 돌아오지 않는다');
  assert.deepEqual(merged(rows(['A!', 'A'], ['B', 'B']), ['A', 'B'], ['A2', 'B']), ['A!', 'B', 'A2'], '같은 줄을 둘 다 고치면 둘 다 남긴다');
});

test('R2-N3-P1-4: 저장 전에 떠난 조회가 저장 중에 와도 편집 자리를 바꾸지 않는다', async () => {
  const load = deferred(), save = deferred(), h = harness({ saveMarkdown: () => save.p }, MD());
  await openMd(h);
  h.set(() => load.p);
  const r = h.room.reload();
  const p = h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 저장\n' } });
  await h.room.handle({ act: 'er-input', arg: 'CLAUDE.md', fields: { 'er-md': '# 규칙\n' } });
  load.give(MD()); await r;
  h.set(MD({ content: '# 저장\n', sha256: SHA_A }));
  save.give({ ok: true, file: { sha256: SHA_A } }); await p;
  assert.deepEqual([h.room.scene().md.text, h.room.scene().md.orig, h.room.scene().md.dirty], ['# 규칙\n', '# 저장\n', true], '되돌린 글이 남는다');
});

test('R2-N3-P1-5: 저장이 로그인이나 권한으로 거절되면 앞 회원의 지침과 초안을 바로 비운다', async () => {
  for (const code of AUTH_CODES) for (const act of ['er-save-rules', 'er-save-md']) {
    const h = harness({ saveDepartmentRules: { ok: false, code }, saveMarkdown: { ok: false, code } }, MD());
    await openMd(h);
    const d = deferred(); h.set(() => d.p);
    const stale = h.room.reload();
    await h.room.handle({ act, fields: act === 'er-save-md' ? { 'er-md': '# 비밀 글\n' } : { 'er-role': '비밀 역할' } });
    d.give(MD()); await stale;
    const sc = h.room.scene();
    assert.equal(sc.stage, 'error', code);
    assert.equal(sc.say[1], M.rulesCodeSay(code));
    assert.ok(!JSON.stringify(sc).includes('비밀'));
    assert.equal(await h.room.handle({ act: 'er-ban-add', fields: { 'er-ban-new': 'x' } }), true);
  }
});

test('R2-N3-P2-2: 금지 사항은 모아 쓴 글자 수로 200자까지이고, 칸이 먼저 자르지 않는다', async () => {
  const h = harness();
  h.room.open('dev001'); await flush();
  const v = await rulesView(h); v.draw();
  assert.ok(!(v.f('er-ban-0').maxLength > 0) && !(v.f('er-ban-new').maxLength > 0));
  v.type('er-ban-0', '😀'.repeat(201));
  assert.equal(v.host.querySelector('[data-er-save="rules"]').disabled, true);
  assert.equal(v.host.querySelector('[data-er-ban-over]').hidden, false);
  await h.room.handle({ act: 'er-save-rules', fields: {} });
  assert.equal(h.room.scene().error.code, 'BAN_TOO_LONG');
  assert.equal(saves(h, 'saveDepartmentRules').length, 0);
  v.draw();
  v.type('er-ban-0', '가'.normalize('NFD').repeat(200));
  assert.equal(v.host.querySelector('[data-er-save="rules"]').disabled, false);
  assert.equal(M.addBan([], '😀'.repeat(200)).ok, true);
  assert.equal(M.addBan([], '😀'.repeat(201)).ok, false);
});

test('R2-N3-P2-3: 단독 CR 파일도 열기만 해서는 수정됨이 아니고 저장할 때 CR을 되돌린다', async () => {
  const h = harness({}, MD({ content: '# 규칙\r- 하나\r' }));
  await openMd(h);
  assert.deepEqual([h.room.scene().md.text, h.room.scene().md.eol], ['# 규칙\n- 하나\n', '\r']);
  const v = await rulesView(h); v.draw();
  assert.equal(v.host.querySelector('.er-dirty').textContent, '저장된 내용');
  await h.room.handle({ act: 'er-save-md', fields: { 'er-md': '# 규칙\n- 둘\n' } });
  assert.equal(saves(h, 'saveMarkdown')[0].content, '# 규칙\r- 둘\r');
});

test('R2-N3-P2-4 · P2-5: 쓰는 동안 파일 탭의 수정됨도 바뀌고, 없는 파일은 「새 파일」이다', async () => {
  const h = harness({}, MD());
  await openMd(h);
  const v = await rulesView(h); v.draw();
  const tab = n => [...v.host.querySelectorAll('[data-fx-act="er-file"]')].find(b => b.dataset.fxArg === n).textContent;
  v.type('er-md', '# 고침\n');
  assert.equal(tab('CLAUDE.md'), 'CLAUDE.md 수정됨');
  v.type('er-md', '# 규칙\n');
  assert.equal(tab('CLAUDE.md'), 'CLAUDE.md');
  await h.room.handle({ act: 'er-file', arg: 'AGENTS.md' }); v.draw();
  assert.equal(v.host.querySelector('.er-dirty').textContent, '새 파일');
  v.type('er-md', 'x');
  assert.equal(v.host.querySelector('.er-dirty').textContent, '수정됨');
});
