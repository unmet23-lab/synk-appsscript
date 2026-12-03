// 개발부 「안 쓰는 코드 정리」 작업 화면의 줄 자료와 방(office-harness-clean-model.mjs · office-harness-clean-room.mjs). DOM 없이 본다.
// 검증 명령은 preload의 고정 허용 목록에서만 고르고, 폴더 경로와 명령 글은 보내지 않는다. 원본은 지우지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CLEAN_CHECKS, CLEAN_TABS, cleanSteps, cleanVerifyRows, shortSha, CLEAN_CODE_SAY } from '../renderer/office-harness-clean-model.mjs';
import { createHarnessCleanRoom } from '../renderer/office-harness-clean-room.mjs';
import { officeRoom } from '../renderer/office-room.mjs';

const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
const SCAN = { counts: { orphan: 2, 'test-only': 3, dynamic: 1, reachable: 40, config: 5 },
  orphans: [{ path: 'src/old/a.js', sha256: SHA, evidence: [] }, { path: 'src/old/b.js', sha256: SHA, evidence: [{ path: 'package.json', line: 4, reason: '스크립트에 없음' }] }], uncertainties: 2, issues: 0 };
const SNAP = (patch = {}) => ({ ok: true, feature: 'harness-clean', departmentId: 'ddev', progress: null, folderName: 'shop', source: 'department', checks: CLEAN_CHECKS.map(c => c[0]),
  busy: false, scan: SCAN, verified: null, canChoose: true, canSave: true, rootId: 'cccccccccccccccc', ...patch });

function harness(answers = {}, first = SNAP()) {
  const calls = [];
  let snap = first;
  const api = {
    featureSnapshot: () => Promise.resolve(snap),
    featureAction: (f, d, action, args) => { calls.push([action, args]); const a = answers[action]; const r = typeof a === 'function' ? a(args) : a ?? { ok: true }; if (r?.next) snap = r.next; return Promise.resolve(r); },
  };
  const room = createHarnessCleanRoom({ api });
  return { room, calls, set: s => { snap = s; } };
}
const flush = () => new Promise(r => setTimeout(r, 0));

test('고정 허용 목록은 preload와 같고, 분류 탭은 다섯이다', () => {
  const preload = fs.readFileSync(new URL('../src/preload.cjs', import.meta.url), 'utf8');
  const listed = /const OFFICE_CLEAN_CHECKS=\[([^\]]+)\]/.exec(preload)[1].split(',').map(s => s.trim().replace(/'/g, ''));
  assert.deepEqual(CLEAN_CHECKS.map(c => c[0]), listed);
  assert.deepEqual(CLEAN_TABS.map(t => t[1]), ['어디서도 안 씀', '시험에서만 씀', '확실하지 않아 보호', '사용 중', '설정이라 보호']);
  assert.equal(shortSha(SHA), 'a1b2c3d4');
  assert.equal(shortSha('nope'), '');
});

test('세 단계와 검증 결과 표', () => {
  assert.deepEqual(cleanSteps({}).map(s => s.state), ['now', 'next', 'next']);
  assert.deepEqual(cleanSteps({ scanned: true }).map(s => s.state), ['done', 'now', 'next']);
  assert.deepEqual(cleanSteps({ scanned: true, failed: true }).map(s => s.state), ['done', 'fail', 'next']);
  assert.deepEqual(cleanSteps({ scanned: true, verified: true, saved: true }).map(s => s.state), ['done', 'done', 'done']);
  assert.deepEqual(cleanVerifyRows({ checks: [{ phase: 'baseline', index: 0, passed: true }, { phase: 'cleaned', index: 0, passed: false }] }, ['npm-test', 'npm-build']),
    [{ id: 'npm-test', label: 'npm test', baseline: 'pass', cleaned: 'fail' }, { id: 'npm-build', label: 'npm run build', baseline: 'skip', cleaned: 'skip' }]);
});

test('부서 줄: 개발부에 「안 쓰는 코드 정리」 기능 줄이 선다', () => {
  const v = officeRoom({ ok: true, available: true, state: { sessions: [] }, assignments: {}, settings: {}, roots: {}, pc: null,
    departments: [{ id: 'ddev', name: '개발부', folder: 'C:\\d' }], tasking: { tasks: [] } }, {}, Date.now());
  assert.ok(v.rows[0].more.some(m => m[6] === 'feature' && m[1] === '안 쓰는 코드 정리' && m[4] === 'harness-clean'));
});

test('방: 검사 전에는 부서 폴더 검사 · 폴더 고르기, scan은 source 이름만 보낸다', async () => {
  const h = harness({ scan: { ok: true, folderName: 'shop', counts: SCAN.counts, next: SNAP() } }, SNAP({ scan: null }));
  h.room.open('ddev'); await flush();
  const start = h.room.scene(null, { deptName: '개발부' });
  assert.equal(start.stage, 'start');
  assert.deepEqual(start.steps.map(s => s.state), ['now', 'next', 'next']);
  await h.room.handle({ act: 'hcl-choose' });
  assert.deepEqual(h.calls[0], ['scan', { source: 'choose' }]);
  assert.equal(h.room.scene(null, {}).live, 'shop 폴더를 검사했습니다. 어디서도 쓰지 않는 파일 2개를 찾았습니다.');
  const cancel = harness({ scan: { ok: false, code: 'CANCELLED' } }, SNAP({ scan: null }));
  cancel.room.open('ddev'); await flush();
  await cancel.room.handle({ act: 'hcl-rescan' });
  assert.deepEqual(cancel.calls[0], ['scan', { source: 'department' }]);
  assert.equal(cancel.room.scene(null, {}).live, '', '고르기 창을 닫으면 아무 말도 남기지 않는다');
});

test('방: 고아만 체크하고, 다른 분류는 읽기 전용 셈과 보호 근거만 보인다', async () => {
  const h = harness();
  h.room.open('ddev'); await flush();
  let sc = h.room.scene(null, {});
  assert.equal(sc.stage, 'result');
  assert.deepEqual(sc.items.map(i => [i.path, i.sha, i.ticked]), [['src/old/a.js', 'a1b2c3d4', false], ['src/old/b.js', 'a1b2c3d4', false]]);
  assert.equal(sc.detail.path, 'src/old/a.js');
  assert.equal(sc.uncertain, 2);
  await h.room.handle({ act: 'hcl-tick', arg: 'src/old/b.js' });
  await h.room.handle({ act: 'hcl-tick', arg: '../etc/passwd' });
  sc = h.room.scene(null, {});
  assert.equal(sc.ticked, 1);
  await h.room.handle({ act: 'hcl-all' });
  assert.equal(h.room.scene(null, {}).ticked, 2);
  await h.room.handle({ act: 'hcl-tab', arg: 'dynamic' });
  sc = h.room.scene(null, {});
  assert.equal(sc.tab, 'dynamic');
  assert.equal(sc.tabs.find(t => t.key === 'dynamic').count, 1);
  await h.room.handle({ act: 'hcl-next' });
  assert.equal(h.room.scene(null, {}).detail.path, 'src/old/b.js');
});

test('방: 검증은 고른 경로와 허용 목록 이름만 보내고, 모두 통과하면 저장 단추, 실패면 원본 그대로라고 말한다', async () => {
  const passed = { ok: true, passed: true, reason: null, files: 1, checks: [{ phase: 'baseline', index: 0, passed: true }, { phase: 'cleaned', index: 0, passed: true }, { phase: 'baseline', index: 1, passed: true }, { phase: 'cleaned', index: 1, passed: true }] };
  const h = harness({ verify: { ...passed, next: SNAP({ verified: { passed: true, files: 1, at: 1 } }) }, 'save-patch': { ok: true, name: 'unused-code-cleanup.patch', rollbackName: 'unused-code-cleanup.rollback.json' } });
  h.room.open('ddev'); await flush();
  await h.room.handle({ act: 'hcl-verify' });
  assert.equal(h.calls.length, 0, '고른 파일이 없으면 보내지 않는다');
  assert.equal(h.room.scene(null, {}).live, '지워 볼 파일을 하나 이상 골라 주세요.');
  await h.room.handle({ act: 'hcl-tick', arg: 'src/old/a.js' });
  await h.room.handle({ act: 'hcl-check', arg: 'npm-build' });
  await h.room.handle({ act: 'hcl-check', arg: 'rm -rf /' });
  await h.room.handle({ act: 'hcl-verify' });
  assert.deepEqual(h.calls[0], ['verify', { paths: ['src/old/a.js'], checks: ['npm-test', 'npm-build'] }]);
  let sc = h.room.scene(null, {});
  assert.equal(sc.result.passed, true);
  assert.deepEqual(sc.result.rows.map(r => [r.label, r.baseline, r.cleaned]), [['npm test', 'pass', 'pass'], ['npm run build', 'pass', 'pass']]);
  assert.equal(sc.verified, true);
  assert.deepEqual(sc.steps.map(s => s.state), ['done', 'done', 'now']);
  await h.room.handle({ act: 'hcl-save' });
  assert.deepEqual(h.calls[1], ['save-patch', { paths: ['src/old/a.js'], rootId: 'cccccccccccccccc' }], '검증한 파일 목록과 폴더 표를 함께 보낸다');
  sc = h.room.scene(null, {});
  assert.deepEqual(sc.saved, { name: 'unused-code-cleanup.patch', rollbackName: 'unused-code-cleanup.rollback.json' });
  assert.match(sc.live, /원본 파일은 지우지 않았습니다/);
  const bad = harness({ verify: { ok: true, passed: false, reason: 'VERIFY_FAILED', files: 0, checks: [{ phase: 'baseline', index: 0, passed: true }, { phase: 'cleaned', index: 0, passed: false }] } });
  bad.room.open('ddev'); await flush();
  await bad.room.handle({ act: 'hcl-tick', arg: 'src/old/a.js' });
  await bad.room.handle({ act: 'hcl-verify' });
  sc = bad.room.scene(null, {});
  assert.equal(sc.result.passed, false);
  assert.equal(sc.verified, false);
  assert.equal(sc.live, '복사본에서 통과하지 못한 명령이 있습니다. 원본은 그대로입니다.');
  assert.deepEqual(sc.steps.map(s => s.state), ['done', 'fail', 'next']);
});

test('방: 검증 명령은 하나 이상 남고, 본체 거절은 손님 말로 바꾼다', async () => {
  const h = harness({ verify: { ok: false, code: 'NOT_ORPHAN' } });
  h.room.open('ddev'); await flush();
  await h.room.handle({ act: 'hcl-check', arg: 'npm-test' });
  assert.equal(h.room.scene(null, {}).live, '검증 명령을 하나 이상 골라 주세요.');
  assert.deepEqual(h.room.scene(null, {}).checks.filter(c => c.on).map(c => c.id), ['npm-test']);
  await h.room.handle({ act: 'hcl-tick', arg: 'src/old/a.js' });
  await h.room.handle({ act: 'hcl-verify' });
  assert.equal(h.room.scene(null, {}).live, CLEAN_CODE_SAY.NOT_ORPHAN);
  const err = harness({}, { ok: false, code: 'NOT_ALLOWED' });
  err.room.open('ddev'); await flush();
  assert.equal(err.room.scene(null, {}).stage, 'error');
});

const PASSED = { ok: true, passed: true, reason: null, files: 1, checks: [{ phase: 'baseline', index: 0, passed: true }, { phase: 'cleaned', index: 0, passed: true }] };

test('방: 검증 뒤 체크를 바꾸면 저장을 막고 다시 검증하게 하며, 되돌리면 다시 저장할 수 있다 (B2-P1-1)', async () => {
  const h = harness({ verify: { ...PASSED, paths: ['src/old/a.js'], next: SNAP({ verified: { passed: true, files: 1, paths: ['src/old/a.js'], at: 1 } }) }, 'save-patch': { ok: true, name: 'x.patch', rollbackName: 'x.rollback.json' } });
  h.room.open('ddev'); await flush();
  await h.room.handle({ act: 'hcl-tick', arg: 'src/old/a.js' });
  await h.room.handle({ act: 'hcl-verify' });
  let sc = h.room.scene(null, {});
  assert.deepEqual([sc.verified, sc.stale, sc.verifiedFiles], [true, false, 1]);
  await h.room.handle({ act: 'hcl-tick', arg: 'src/old/b.js' });
  sc = h.room.scene(null, {});
  assert.deepEqual([sc.verified, sc.stale], [false, true], '선택이 달라지면 검증이 지난 것이다');
  await h.room.handle({ act: 'hcl-save' });
  assert.equal(h.calls.filter(c => c[0] === 'save-patch').length, 0, '지난 검증으로는 저장을 보내지 않는다');
  assert.equal(h.room.scene(null, {}).live, CLEAN_CODE_SAY.VERIFY_STALE);
  await h.room.handle({ act: 'hcl-tick', arg: 'src/old/b.js' });
  assert.equal(h.room.scene(null, {}).verified, true, '검증한 목록으로 되돌리면 다시 저장할 수 있다');
  await h.room.handle({ act: 'hcl-save' });
  assert.deepEqual(h.calls.at(-1), ['save-patch', { paths: ['src/old/a.js'], rootId: 'cccccccccccccccc' }]);
  const stale = harness({ verify: { ...PASSED, paths: ['src/old/a.js'] }, 'save-patch': { ok: false, code: 'VERIFY_STALE' } });
  stale.room.open('ddev'); await flush();
  await stale.room.handle({ act: 'hcl-tick', arg: 'src/old/a.js' });
  await stale.room.handle({ act: 'hcl-verify' });
  await stale.room.handle({ act: 'hcl-save' });
  assert.equal(stale.room.scene(null, {}).live, CLEAN_CODE_SAY.VERIFY_STALE, '본체 거절도 평범한 말로');
  assert.doesNotMatch(CLEAN_CODE_SAY.UNSAFE_PATH + CLEAN_CODE_SAY.VERIFY_STALE, /[·—]|심볼릭|symlink/i);
});

test('방: 본체가 검증한 목록이 있는 판을 다시 열면 그 목록으로 체크를 되살려 저장할 수 있다', async () => {
  const h = harness({ 'save-patch': { ok: true, name: 'x.patch', rollbackName: 'x.rollback.json' } }, SNAP({ verified: { passed: true, files: 1, paths: ['src/old/b.js'], at: 1 } }));
  h.room.open('ddev'); await flush();
  const sc = h.room.scene(null, {});
  assert.deepEqual([sc.verified, sc.ticked], [true, 1]);
  await h.room.handle({ act: 'hcl-save' });
  assert.deepEqual(h.calls[0], ['save-patch', { paths: ['src/old/b.js'], rootId: 'cccccccccccccccc' }]);
});

test('방: 검사한 폴더가 바뀌면 체크, 상세, 검증을 모두 비운다 (B2-P1-2)', async () => {
  const other = SNAP({ rootId: 'bbbbbbbbbbbbbbbb', folderName: 'other', scan: { ...SCAN } });
  const h = harness({ verify: { ...PASSED, paths: ['src/old/a.js'], next: SNAP({ rootId: 'aaaaaaaaaaaaaaaa', verified: { passed: true, files: 1, paths: ['src/old/a.js'], at: 1 } }) },
    scan: { ok: true, folderName: 'other', rootId: 'bbbbbbbbbbbbbbbb', counts: SCAN.counts, next: other } }, SNAP({ rootId: 'aaaaaaaaaaaaaaaa' }));
  h.room.open('ddev'); await flush();
  await h.room.handle({ act: 'hcl-tick', arg: 'src/old/a.js' });
  await h.room.handle({ act: 'hcl-pick', arg: 'src/old/b.js' });
  await h.room.handle({ act: 'hcl-verify' });
  assert.equal(h.room.scene(null, {}).verified, true);
  await h.room.handle({ act: 'hcl-choose' });
  const sc = h.room.scene(null, {});
  assert.deepEqual([sc.ticked, sc.verified, sc.stale, sc.result, sc.detail.path], [0, false, false, null, 'src/old/a.js'], '같은 상대 경로여도 앞 폴더의 체크가 넘어가지 않는다');
  await h.room.handle({ act: 'hcl-save' });
  assert.equal(h.calls.filter(c => c[0] === 'save-patch').length, 0);
});

test('방: 본체가 일하는 중인 판을 다시 열면 끝날 때까지 다시 읽고, 닫으면 타이머를 멈춘다 (B2-P1-3)', async () => {
  const timers = new Map(); let seq = 0, reads = 0;
  let snap = SNAP({ scan: null, busy: true });
  const api = { featureSnapshot: () => { reads++; return Promise.resolve(snap); }, featureAction: () => Promise.resolve({ ok: true }) };
  const room = createHarnessCleanRoom({ api, setTimer: (fn, ms) => { const id = ++seq; timers.set(id, [fn, ms]); return id; }, clearTimer: id => timers.delete(id) });
  room.open('ddev'); await flush();
  assert.equal(room.scene(null, {}).stage, 'run');
  assert.equal(timers.size, 1);
  room.scene(null, {});
  assert.equal(timers.size, 1, '그릴 때마다 타이머를 더 만들지 않는다');
  snap = SNAP();
  const [[id, [fn, ms]]] = [...timers]; timers.delete(id); fn(); await flush();
  assert.equal(ms, 1500);
  assert.equal(reads, 2);
  assert.equal(room.scene(null, {}).stage, 'result', '끝난 결과가 저절로 선다');
  assert.equal(timers.size, 0, '끝나면 더 읽지 않는다');
  snap = SNAP({ busy: true, scan: null });
  room.open('ddev'); await flush(); room.scene(null, {});
  assert.equal(timers.size, 1);
  room.close();
  assert.equal(timers.size, 0, '닫으면 멈춘다');
  room.open('ddev'); await flush(); room.scene(null, {});
  room.reset();
  assert.equal(timers.size, 0, '계정이 바뀌면 멈춘다');
  room.open('ddev'); await flush(); room.scene(null, {});
  room.dispose();
  assert.equal(timers.size, 0);
});

test('그리기: 통과하면 저장이 유일한 흰 알약으로 요약 바로 아래 서고, 파일 이름과 폴더를 나누며, 보는 행과 체크한 행이 다르다', async () => {
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createHarnessCleanView } = await import('../renderer/office-harness-clean-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const h = harness({ verify: { ...PASSED, paths: ['src/old/a.js'], next: SNAP({ verified: { passed: true, files: 1, paths: ['src/old/a.js'], at: 1 } }) } });
  h.room.open('ddev'); await flush();
  const view = createHarnessCleanView(host, () => {}, document);
  view.render(h.room.scene(null, {}));
  let pills = [...host.querySelectorAll('.oss-pill')];
  assert.deepEqual(pills.map(b => b.textContent), ['복사본에서 안전하게 검증하기'], '검증 전에는 검증이 주 행동');
  const first = host.querySelector('.hcl-row');
  assert.equal(first.querySelector('.hcl-fname').textContent, 'a.js');
  assert.equal(first.querySelector('.hcl-dir').textContent, 'src/old/');
  await h.room.handle({ act: 'hcl-tick', arg: 'src/old/a.js' });
  await h.room.handle({ act: 'hcl-pick', arg: 'src/old/b.js' });
  await h.room.handle({ act: 'hcl-verify' });
  view.render(h.room.scene(null, {}));
  pills = [...host.querySelectorAll('.oss-pill')];
  assert.deepEqual(pills.map(b => b.textContent), ['정리 파일과 되돌리기 백업 저장'], '흰 알약은 하나');
  const detail = host.querySelector('.hcl-detail');
  assert.ok(detail.firstChild.classList.contains('hcl-save'), '검증 요약과 저장이 상세 맨 위');
  assert.match(detail.firstChild.textContent, /모든 명령이 통과/);
  assert.ok([...host.querySelectorAll('.oss-ghost')].some(b => b.textContent === '다시 검증하기'));
  const rows = [...host.querySelectorAll('.hcl-row')];
  assert.deepEqual(rows.map(r => [r.classList.contains('on'), r.classList.contains('cur')]), [[true, false], [false, true]]);
  const text = host.textContent;
  assert.doesNotMatch(text, /[·—]|고아|SHA-256|패치와 복구/);
  assert.match(text, /파일 확인 번호/);
  assert.doesNotMatch(text, /검증 지문/);
});

test('세 단계 줄은 좁은 폭에서도 세 칸 한 줄이다', () => {
  const css = fs.readFileSync(new URL('../renderer/office-harness-clean.css', import.meta.url), 'utf8');
  assert.match(css, /\.hcl-steps\{[^}]*grid-template-columns:repeat\(3,1fr\)/);
  assert.match(css, /\.hcl-row\.cur\{[^}]*box-shadow:inset 2px 0 0 var\(--gold\)\}/);
  assert.match(css, /\.hcl-item\[aria-current="true"\]::before\{content:none\}/, '안쪽 항목의 두 번째 선은 끈다');
});

test('방: 검증한 명령 묶음이 바뀌면 저장을 막고 다시 검증하게 한다 (R2B2-P1-1)', async () => {
  const h = harness({ verify: { ...PASSED, paths: ['src/old/a.js'], next: SNAP({ verified: { passed: true, files: 1, paths: ['src/old/a.js'], checks: ['npm-test'], at: 1 } }) }, 'save-patch': { ok: true, name: 'x.patch', rollbackName: 'x.rollback.json' } });
  h.room.open('ddev'); await flush();
  await h.room.handle({ act: 'hcl-tick', arg: 'src/old/a.js' });
  await h.room.handle({ act: 'hcl-verify' });
  assert.equal(h.room.scene(null, {}).verified, true);
  await h.room.handle({ act: 'hcl-check', arg: 'npm-build' });
  let sc = h.room.scene(null, {});
  assert.deepEqual([sc.verified, sc.stale, sc.staleWhy], [false, true, 'checks'], 'npm test 통과 뒤 빌드를 더하면 지난 검증이다');
  await h.room.handle({ act: 'hcl-save' });
  assert.equal(h.calls.filter(c => c[0] === 'save-patch').length, 0);
  assert.equal(h.room.scene(null, {}).live, CLEAN_CODE_SAY.VERIFY_STALE);
  await h.room.handle({ act: 'hcl-check', arg: 'npm-build' });
  sc = h.room.scene(null, {});
  assert.deepEqual([sc.verified, sc.stale], [true, false], '검증한 명령으로 되돌리면 다시 저장할 수 있다');
  // 다시 연 판은 본체가 검증한 명령도 되살린다
  const back = harness({}, SNAP({ verified: { passed: true, files: 1, paths: ['src/old/b.js'], checks: ['npm-build', 'node-test'], rootId: 'cccccccccccccccc', at: 1 } }));
  back.room.open('ddev'); await flush();
  sc = back.room.scene(null, {});
  assert.deepEqual(sc.checks.filter(c => c.on).map(c => c.id), ['npm-build', 'node-test']);
  assert.equal(sc.verified, true);
});

test('방: 늦게 돌아온 앞 검증의 답은 뒤 검증의 결과와 경로를 덮지 않는다 (R2B2-P1-2)', async () => {
  const calls = [], gates = [];
  let snap = SNAP();
  const api = {
    featureSnapshot: () => { const n = calls.length; return n === 1 ? new Promise(r => gates.push(() => r(snap))) : Promise.resolve(snap); },
    featureAction: (_f, _d, action, args) => { calls.push([action, args]); return Promise.resolve({ ...PASSED, paths: [...args.paths] }); },
  };
  const room = createHarnessCleanRoom({ api });
  room.open('ddev'); await flush();
  await room.handle({ act: 'hcl-tick', arg: 'src/old/a.js' });
  // A 검증: 답은 왔지만 뒤따르는 다시 읽기가 멈춰 있다
  const a = room.handle({ act: 'hcl-verify' });
  await flush();
  assert.equal(gates.length, 1, 'A의 다시 읽기가 걸려 있다');
  await room.handle({ act: 'hcl-tick', arg: 'src/old/b.js' });
  // B 검증이 시작되고 끝난다
  await room.handle({ act: 'hcl-verify' });
  assert.deepEqual(calls.map(c => c[1].paths), [['src/old/a.js'], ['src/old/a.js', 'src/old/b.js']]);
  gates[0](); await a; await flush();
  const sc = room.scene(null, {});
  assert.equal(sc.verified, true);
  assert.equal(sc.stale, false, 'A의 늦은 후처리가 B의 검증 경로를 덮지 않았다');
  assert.equal(sc.verifiedFiles, 2);
});

test('방: 결과가 있는 판에서 본체가 검증 중이면 진행 중으로 그리고 단추를 잠그며, 끝나면 반영한다 (R2B2-P2-2)', async () => {
  const timers = new Map(); let seq = 0;
  let snap = SNAP({ busy: true });
  const acts = [];
  const api = { featureSnapshot: () => Promise.resolve(snap), featureAction: (_f, _d, action) => { acts.push(action); return Promise.resolve({ ok: true }); } };
  const room = createHarnessCleanRoom({ api, setTimer: (fn, ms) => { const id = ++seq; timers.set(id, [fn, ms]); return id; }, clearTimer: id => timers.delete(id) });
  room.open('ddev'); await flush();
  let sc = room.scene(null, {});
  assert.deepEqual([sc.stage, sc.busy], ['result', 'remote']);
  assert.equal(timers.size, 1, '끝날 때까지 다시 읽는다');
  await room.handle({ act: 'hcl-tick', arg: 'src/old/a.js' });
  await room.handle({ act: 'hcl-verify' });
  await room.handle({ act: 'hcl-rescan' });
  assert.deepEqual(acts, [], '본체가 일하는 동안 새 일을 보내지 않는다');
  const { createMiniWindow } = await import('./fixtures/mini-dom.mjs');
  const { createHarnessCleanView } = await import('../renderer/office-harness-clean-view.mjs');
  const { document } = createMiniWindow(), host = document.createElement('div');
  document.body.append(host);
  const view = createHarnessCleanView(host, () => {}, document);
  view.render(room.scene(null, {}));
  for (const act of ['hcl-verify', 'hcl-rescan', 'hcl-choose', 'hcl-check']) assert.ok([...host.querySelectorAll(`[data-fx-act="${act}"]`)].every(b => b.disabled), act + ' 잠김');
  assert.match(host.textContent, /이어 하고 있습니다/);
  snap = SNAP({ verified: { passed: true, files: 1, paths: ['src/old/a.js'], checks: ['npm-test'], rootId: 'cccccccccccccccc', at: 1 } });
  const [[id, [fn]]] = [...timers]; timers.delete(id); fn(); await flush();
  sc = room.scene(null, {});
  assert.deepEqual([sc.busy, sc.verified], [null, true], '끝난 결과가 저절로 선다');
  assert.equal(timers.size, 0);
});
