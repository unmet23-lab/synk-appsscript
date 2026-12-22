'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
const {
  isRegularFile,
  defaultHiddenRunExe,
  resolveHiddenRunAction,
} = require('../tools/lib/숨김실행찾기.cjs');
const { 설치경로 } = require('../tools/hidden-run/install.cjs');
const conditionalQaGithub = require('../tools/conditional-qa/github.cjs');
const conditionalQaInstall = require('../tools/conditional-qa/install.cjs');
const abandonedBrowser = require('../tools/버려진화면스크립트.js');
const ciRed = require('../tools/ci빨간불.js');
const contestStall = require('../tools/공모멈춤감시.js');
const claudeMigrate = require('../tools/클로드예약/이관.js');

const PS1_FILES = [
  'tools/lib/숨김실행찾기.ps1',
  'tools/아침점검설치.ps1',
  'tools/서버자동화/받기예약.ps1',
  'tools/수집서버/받기예약.ps1',
  'tools/자동화서버/받기예약.ps1',
  'tools/복원/GCS백업예약설치.ps1',
  'tools/라디오제작/자동예약.ps1',
  'tools/영업자동화/예약설치.ps1',
  'tools/클로드예약/예약설치.ps1',
  'tools/sns댓글소통/틱톡예약설치.ps1',
  'tools/티스토리세션예약설치.ps1',
  'tools/판본뜻복구설치.ps1',
  'tools/돈장부예약/install-task.ps1',
  'tools/운영사본/예약옮기기.ps1',
  'tools/academy-cohort/daily-schedule.ps1',
  'tools/academy-cohort/notice-schedule.ps1',
  'tools/솔리오마케팅/매일등록.ps1',
];

const CARD_FILES = [
  'tools/숨김실행.py',
  'tools/돈장부.js',
  'tools/lib/돈장부카드보고.js',
  'tools/lib/카드거래대조.js',
  'tools/lib/카드자료읽기.js',
  'tools/lib/카드자료읽기.py',
  'tools/lib/backup-primitives.cjs',
  'docs/_ops/돈장부.json',
  'desktop/src/card-currency.cjs',
  'desktop/src/card-reconcile.cjs',
];

function mkTmp(t, prefix = 'hidden-run-inst-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }));
  return dir;
}

const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;

const mockScheduledTrigger = `function global:Invoke-MockTrigger { param([switch]$Daily, [switch]$Weekly, [DayOfWeek[]]$DaysOfWeek, [datetime]$At)
  if ($Daily -eq $Weekly -or ($Weekly -and !$DaysOfWeek)) { throw 'Invalid trigger' }
  [pscustomobject]@{ At = $At; DaysOfWeek = $DaysOfWeek }
}
Set-Alias -Name 'New-ScheduledTaskTrigger' -Value 'Invoke-MockTrigger' -Scope Global -Force`;

function runPsEncoded(shell, script, env = process.env) {
  const wrapped = [
    '$ErrorActionPreference = "Stop"',
    '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
    '$OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
    script,
  ].join('\n');
  const encoded = Buffer.from(wrapped, 'utf16le').toString('base64');
  const args = shell === 'powershell.exe'
    ? ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded]
    : ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded];
  return spawnSync(shell, args, { encoding: 'utf8', env, windowsHide: true, timeout: 90_000 });
}

function hasOpenpyxlPython() {
  const r = spawnSync('python.exe', ['-B', '-c', 'from openpyxl import Workbook, load_workbook'], {
    encoding: 'utf8', windowsHide: true, timeout: 15_000,
  });
  return !r.error && r.status === 0;
}

function findRealRustExe() {
  const candidates = [
    path.join(REPO, 'tools', 'hidden-run', 'target', 'release', 'synk-hidden-run.exe'),
    설치경로(),
  ];
  for (const c of candidates) {
    if (isRegularFile(c)) return c;
  }
  return null;
}

function createIsolatedOpsEnv(t, { useRealRustExe = false } = {}) {
  const dir = mkTmp(t, 'hidden-run-iso-');
  const localAppData = path.join(dir, 'LocalAppData');
  const ops = path.join(localAppData, 'synk', 'ops', 'SYNK-appsscript');
  const rustExe = path.join(localAppData, 'SYNK', 'hidden-run', 'synk-hidden-run.exe');
  const pyw = path.join(localAppData, 'Python', 'pythoncore-3.14-64', 'pythonw.exe');
  const commonGit = path.join(dir, 'main', '.git');
  const mainRepo = path.join(dir, 'main');

  fs.mkdirSync(path.dirname(rustExe), { recursive: true });
  const realExe = useRealRustExe ? findRealRustExe() : null;
  if (realExe) {
    fs.copyFileSync(realExe, rustExe);
  } else {
    fs.writeFileSync(rustExe, 'fake-rust-exe');
  }
  fs.mkdirSync(path.dirname(pyw), { recursive: true });
  fs.writeFileSync(pyw, 'fake-pyw');
  fs.mkdirSync(commonGit, { recursive: true });
  fs.writeFileSync(path.join(commonGit, 'synk-ops-path'), `${ops}\n`);

  const dummyRelFiles = [
    'tools/아침점검.js',
    'tools/서버자동화/받기.cjs',
    'tools/수집서버/받기.cjs',
    'tools/자동화서버/받기.cjs',
    'tools/복원/GCS백업.mjs',
    'tools/라디오제작/자동실행.mjs',
    'tools/영업자동화/cli.mjs',
    'tools/클로드예약/실행.js',
    'tools/sns댓글소통/틱톡소통.js',
    'tools/티스토리세션유지.js',
    'tools/운영사본.js',
  ];
  for (const rel of dummyRelFiles) {
    const dest = path.join(ops, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, '// dummy\n');
  }
  const catalogSrc = path.join(REPO, 'tools', '클로드예약', '목록.json');
  const catalogDst = path.join(ops, 'tools', '클로드예약', '목록.json');
  fs.mkdirSync(path.dirname(catalogDst), { recursive: true });
  fs.copyFileSync(catalogSrc, catalogDst);

  for (const rel of CARD_FILES) {
    const src = path.join(REPO, rel);
    const dst = path.join(ops, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }

  return { dir, localAppData, ops, rustExe, pyw, commonGit, mainRepo, hasRealRustExe: Boolean(realExe) };
}

test('숨김실행찾기.cjs: Rust 우선 · LEGACY 폴백 · 부재 폴백 · repoRoot 끝 역슬래시 정규화(A4) · 인자 보존', (t) => {
  const dir = mkTmp(t);
  const localApp = path.join(dir, 'LocalAppData');
  const repoRoot = path.join(dir, '운영 사본', 'SYNK-appsscript');
  const scriptPath = path.join(repoRoot, 'tools', '아침점검.js');
  const pythonw = path.join(dir, 'py', 'pythonw.exe');
  const rustExe = defaultHiddenRunExe({ LOCALAPPDATA: localApp });
  fs.mkdirSync(path.dirname(rustExe), { recursive: true });
  fs.writeFileSync(rustExe, 'fake-exe');

  // 1) synk-hidden-run.exe 존재 시 Rust 런처 우선
  const rRust = resolveHiddenRunAction({
    repoRoot,
    scriptPath,
    limitSeconds: 840,
    scriptArgs: '--알림 --대상 "한글 인자"',
    pythonwPath: pythonw,
    env: { LOCALAPPDATA: localApp },
  });
  assert.equal(rRust.mode, 'rust');
  assert.equal(rRust.execute, rustExe);
  assert.equal(rRust.arguments, `--한도 840 "${scriptPath}" --알림 --대상 "한글 인자"`);

  // 2) SYNK_HIDDEN_RUN_LEGACY=1 시 숨김실행.py 폴백 (+ repoRoot 끝 역슬래시 정규화 허용 A4)
  const rLegacy = resolveHiddenRunAction({
    repoRoot: `${repoRoot}${path.sep}`,
    scriptPath,
    limitSeconds: 840,
    scriptArgs: '--알림 --대상 "한글 인자"',
    pythonwPath: pythonw,
    env: { LOCALAPPDATA: localApp, SYNK_HIDDEN_RUN_LEGACY: '1' },
  });
  assert.equal(rLegacy.mode, 'python');
  assert.equal(rLegacy.execute, pythonw);
  assert.equal(
    rLegacy.arguments,
    `-X utf8 -B "${path.join(repoRoot, 'tools', '숨김실행.py')}" --한도 840 "${scriptPath}" --알림 --대상 "한글 인자"`
  );

  // 3) 바이너리 부재 시 숨김실행.py 폴백 (+ --한도 생략)
  const rMissing = resolveHiddenRunAction({
    repoRoot,
    scriptPath,
    pythonwPath: pythonw,
    hiddenRunExe: path.join(dir, 'missing', 'synk-hidden-run.exe'),
    env: {},
  });
  assert.equal(rMissing.mode, 'python');
  assert.equal(rMissing.execute, pythonw);
  assert.equal(rMissing.arguments, `-X utf8 -B "${path.join(repoRoot, 'tools', '숨김실행.py')}" "${scriptPath}"`);

  // 4) 디렉터리는 실행 파일로 인정하지 않는다
  const dirAsExe = path.join(dir, 'dir-as-exe');
  fs.mkdirSync(dirAsExe);
  assert.equal(isRegularFile(dirAsExe), false);
  const rDir = resolveHiddenRunAction({ repoRoot, scriptPath, pythonwPath: pythonw, hiddenRunExe: dirAsExe, env: {} });
  assert.equal(rDir.mode, 'python');

  // 5) 심볼릭 링크는 제외한다(권한이 있는 환경에서만 생성 검증)
  const linkPath = path.join(dir, 'link-hidden-run.exe');
  let symlinkCreated = false;
  try {
    fs.symlinkSync(rustExe, linkPath, 'file');
    symlinkCreated = true;
  } catch { /* Windows 비관리자 개발자 모드 미사용 환경에서는 건너뜀 */ }
  if (symlinkCreated) {
    assert.equal(isRegularFile(linkPath), false, '심볼릭 링크는 실행 파일로 선택하지 않는다');
    const rLink = resolveHiddenRunAction({ repoRoot, scriptPath, pythonwPath: pythonw, hiddenRunExe: linkPath, env: {} });
    assert.equal(rLink.mode, 'python');
  }

  // 6) 위험한 따옴표/줄바꿈/끝 역슬래시 scriptPath/음수 한도 거부
  assert.throws(() => resolveHiddenRunAction({ repoRoot, scriptPath: 'bad"path.js' }), /따옴표/);
  assert.throws(() => resolveHiddenRunAction({ repoRoot, scriptPath: 'C:\\bad\\dir\\' }), /역슬래시/);
  assert.throws(() => resolveHiddenRunAction({ repoRoot, scriptPath, limitSeconds: -5 }), /양의 정수/);
});

test('숨김실행찾기.ps1: StrictMode에서 Rust/LEGACY/부재 · -NodePath · -EnvVars · RustArguments · 검증 오류 확인', (t) => {
  if (process.platform !== 'win32') { t.skip('Windows 전용'); return; }
  const dir = mkTmp(t);
  const localApp = path.join(dir, 'LocalAppData');
  const repoRoot = path.join(dir, '운영 사본', 'SYNK-appsscript');
  const scriptPath = path.join(repoRoot, 'tools', '수집서버', '받기.cjs');
  const pythonw = path.join(dir, 'py', 'pythonw.exe');
  const customNode = path.join(dir, 'nvm', 'node.exe');
  const rustExe = path.join(localApp, 'SYNK', 'hidden-run', 'synk-hidden-run.exe');
  fs.mkdirSync(path.dirname(rustExe), { recursive: true });
  fs.writeFileSync(rustExe, 'fake-exe');

  const helper = path.join(REPO, 'tools', 'lib', '숨김실행찾기.ps1');
  const ps = `
Set-StrictMode -Version Latest
. ${psQuote(helper)}
$env:LOCALAPPDATA = ${psQuote(localApp)}
$env:SYNK_HIDDEN_RUN_LEGACY = '0'
$rustFull = Resolve-SynkHiddenRunAction -RepoRoot ${psQuote(repoRoot)} -ScriptPath ${psQuote(scriptPath)} -LimitSeconds 900 -ScriptArgs '--실행 --대상 "한글 값"' -PythonwPath ${psQuote(pythonw)} -NodePath ${psQuote(customNode)} -EnvVars @('SYNK_PYTHON=C:\\py\\python.exe', 'SYNK_MODE=ok')
$rustNoLimit = Resolve-SynkHiddenRunAction -RepoRoot ${psQuote(repoRoot)} -ScriptPath ${psQuote(scriptPath)} -PythonwPath ${psQuote(pythonw)}
$env:SYNK_HIDDEN_RUN_LEGACY = '1'
$legacyEnv = Resolve-SynkHiddenRunAction -RepoRoot ${psQuote(repoRoot)} -ScriptPath ${psQuote(scriptPath)} -LimitSeconds 900 -ScriptArgs '--실행 --대상 "한글 값"' -PythonwPath ${psQuote(pythonw)} -NodePath ${psQuote(customNode)} -EnvVars @('SYNK_PYTHON=C:\\py\\python.exe')
$env:SYNK_HIDDEN_RUN_LEGACY = '0'
$missingExe = Resolve-SynkHiddenRunAction -RepoRoot ${psQuote(repoRoot)} -ScriptPath ${psQuote(scriptPath)} -LimitSeconds 300 -PythonwPath ${psQuote(pythonw)} -HiddenRunExe ${psQuote(path.join(dir, 'nope.exe'))}

$badNodeErr = $null
try { [void](Resolve-SynkHiddenRunAction -RepoRoot ${psQuote(repoRoot)} -ScriptPath ${psQuote(scriptPath)} -NodePath 'C:\\bad"node.exe') } catch { $badNodeErr = $_.Exception.Message }
$badEnvErr = $null
try { [void](Resolve-SynkHiddenRunAction -RepoRoot ${psQuote(repoRoot)} -ScriptPath ${psQuote(scriptPath)} -EnvVars @('NO_EQUALS')) } catch { $badEnvErr = $_.Exception.Message }
$badEnvKeyErr = $null
try { [void](Resolve-SynkHiddenRunAction -RepoRoot ${psQuote(repoRoot)} -ScriptPath ${psQuote(scriptPath)} -EnvVars @('=onlyval')) } catch { $badEnvKeyErr = $_.Exception.Message }
$badEnvQuoteErr = $null
try { [void](Resolve-SynkHiddenRunAction -RepoRoot ${psQuote(repoRoot)} -ScriptPath ${psQuote(scriptPath)} -EnvVars @('A=b"c')) } catch { $badEnvQuoteErr = $_.Exception.Message }

$out = [ordered]@{
  rustFull = $rustFull
  rustNoLimit = $rustNoLimit
  legacyEnv = $legacyEnv
  missingExe = $missingExe
  badNodeErr = $badNodeErr
  badEnvErr = $badEnvErr
  badEnvKeyErr = $badEnvKeyErr
  badEnvQuoteErr = $badEnvQuoteErr
}
Write-Output ('@@JSON@@' + ($out | ConvertTo-Json -Depth 5 -Compress))
`;
  const r = runPsEncoded('powershell.exe', ps);
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  const line = r.stdout.split(/\r?\n/).find((l) => l.startsWith('@@JSON@@'));
  assert.ok(line, r.stdout);
  const data = JSON.parse(line.slice('@@JSON@@'.length));

  assert.equal(data.rustFull.Mode, 'rust');
  assert.equal(data.rustFull.Execute, rustExe);
  const expectedFullArgs = `--노드 "${customNode}" --환경 "SYNK_PYTHON=C:\\py\\python.exe" --환경 "SYNK_MODE=ok" --한도 900 "${scriptPath}" --실행 --대상 "한글 값"`;
  assert.equal(data.rustFull.Arguments, expectedFullArgs);
  assert.equal(data.rustFull.RustArguments, expectedFullArgs);

  assert.equal(data.rustNoLimit.Mode, 'rust');
  assert.equal(data.rustNoLimit.Arguments, `"${scriptPath}"`);
  assert.equal(data.rustNoLimit.RustArguments, `"${scriptPath}"`);

  const legacyPy = path.join(repoRoot, 'tools', '숨김실행.py');
  assert.equal(data.legacyEnv.Mode, 'python');
  assert.equal(data.legacyEnv.Execute, pythonw);
  assert.equal(data.legacyEnv.Arguments, `-X utf8 -B "${legacyPy}" --한도 900 "${scriptPath}" --실행 --대상 "한글 값"`);
  assert.equal(
    data.legacyEnv.RustArguments,
    `--노드 "${customNode}" --환경 "SYNK_PYTHON=C:\\py\\python.exe" --한도 900 "${scriptPath}" --실행 --대상 "한글 값"`
  );

  assert.equal(data.missingExe.Mode, 'python');
  assert.equal(data.missingExe.Execute, pythonw);
  assert.equal(data.missingExe.Arguments, `-X utf8 -B "${legacyPy}" --한도 300 "${scriptPath}"`);
  assert.equal(data.missingExe.RustArguments, `--한도 300 "${scriptPath}"`);

  assert.match(String(data.badNodeErr), /따옴표/);
  assert.match(String(data.badEnvErr), /KEY=VALUE/);
  assert.match(String(data.badEnvKeyErr), /KEY=VALUE/);
  assert.match(String(data.badEnvQuoteErr), /따옴표/);
});

test('PowerShell AST 구문 검사: 신규·수정한 모든 .ps1 파일 오류 0건', (t) => {
  if (process.platform !== 'win32') { t.skip('Windows 전용'); return; }
  const listExpr = PS1_FILES.map((f) => psQuote(path.join(REPO, f))).join(', ');
  const ps = `
$files = @(${listExpr})
$results = foreach ($f in $files) {
  $tokens = $null; $errors = $null
  [void][System.Management.Automation.Language.Parser]::ParseFile($f, [ref]$tokens, [ref]$errors)
  [ordered]@{ file = $f; count = $(if ($errors) { $errors.Count } else { 0 }); messages = @($errors | ForEach-Object { $_.Message }) }
}
Write-Output ('@@JSON@@' + (@($results) | ConvertTo-Json -Depth 4 -Compress))
`;
  const r = runPsEncoded('powershell.exe', ps);
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  const line = r.stdout.split(/\r?\n/).find((l) => l.startsWith('@@JSON@@'));
  assert.ok(line, r.stdout);
  const items = JSON.parse(line.slice('@@JSON@@'.length));
  assert.equal(items.length, PS1_FILES.length);
  for (const item of items) {
    assert.equal(item.count, 0, `AST 구문 오류(${item.file}): ${item.messages.join('; ')}`);
  }
});

test('JS 예약 설치기 · 진입 스크립트 검증(GA6) · 끝 역슬래시 정규화(A4) · 이관.js Win32 파서 및 --뿌리 검증(GB1 · GB2)', (t) => {
  const dir = mkTmp(t);
  const fakeExe = path.join(dir, 'synk-hidden-run.exe');
  const pythonw = path.join(dir, 'pythonw.exe');
  const ops = path.join(dir, 'ops');
  const state = path.join(dir, 'state');
  fs.writeFileSync(fakeExe, 'exe');
  fs.writeFileSync(pythonw, 'pyw');
  for (const rel of ['tools/숨김실행.py', 'tools/conditional-qa/worker.cjs', 'tools/클로드예약/실행.js']) {
    const f = path.join(ops, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, '');
  }
  fs.mkdirSync(state, { recursive: true });
  fs.writeFileSync(path.join(state, 'owner.json'), JSON.stringify({ version: 1, purpose: 'synk-conditional-qa', state }));
  fs.writeFileSync(path.join(state, 'config.json'), JSON.stringify({ version: 1, repo: conditionalQaGithub.REPO, state, root: path.join(state, 'workspace', 'SYNK-appsscript') }));

  // 1) conditional-qa/install.cjs + A4 끝 역슬래시 정규화 & 드라이브 루트 거절
  const qaRust = conditionalQaInstall.plan({ state: `${state}${path.sep}`, ops: `${ops}${path.sep}`, pythonw, hiddenRunExe: fakeExe, env: {} });
  assert.equal(qaRust.mode, 'rust');
  assert.equal(qaRust.execute, fakeExe);
  assert.equal(qaRust.ops, ops);
  assert.equal(qaRust.state, state);
  assert.ok(qaRust.script.includes(`-Execute '${fakeExe}'`));
  assert.doesNotMatch(qaRust.args, /숨김실행\.py/);

  if (process.platform === 'win32') {
    assert.throws(() => conditionalQaInstall.plan({ state: 'C:\\', ops, pythonw, hiddenRunExe: fakeExe, env: {} }), /Use absolute Windows paths/);
    assert.throws(() => conditionalQaInstall.plan({ state, ops: 'C:\\', pythonw, hiddenRunExe: fakeExe, env: {} }), /Use absolute Windows paths/);
  }

  const qaLegacy = conditionalQaInstall.plan({ state, ops, pythonw, hiddenRunExe: fakeExe, env: { SYNK_HIDDEN_RUN_LEGACY: '1' } });
  assert.equal(qaLegacy.mode, 'python');
  assert.equal(qaLegacy.execute, pythonw);
  assert.match(qaLegacy.args, /숨김실행\.py/);

  // 2) 버려진화면스크립트.js
  const fakeRepo = path.join(dir, 'repo');
  fs.mkdirSync(path.join(fakeRepo, '.git'), { recursive: true });
  fs.writeFileSync(path.join(fakeRepo, '.git', 'synk-ops-path'), `${ops}\n`);
  const abRust = abandonedBrowser.설치계획({ 뿌리: fakeRepo, 실행기: fakeExe, env: {} });
  assert.equal(abRust.모드, 'rust');
  assert.equal(abRust.실행, fakeExe);
  assert.match(abRust.인자, /^--한도 1200 ".*버려진화면스크립트\.js" --실행$/);

  const abLegacy = abandonedBrowser.설치계획({ 뿌리: fakeRepo, 실행기: fakeExe, 파이썬: pythonw, env: { SYNK_HIDDEN_RUN_LEGACY: '1' } });
  assert.equal(abLegacy.모드, 'python');
  assert.equal(abLegacy.실행, pythonw);
  assert.match(abLegacy.인자, /숨김실행\.py" --한도 1200/);

  // 3) ci빨간불.js + GA6 진입 스크립트/숨김실행.py 부재 시 PowerShell 미호출 & 종료 코드 1
  const fakeSh = (_cmd, args) => {
    if (args.includes('--git-common-dir')) return { ok: true, out: `${path.join(fakeRepo, '.git')}\n` };
    return { ok: true, out: '' };
  };
  const ciRust = ciRed.예약명령({ sh: fakeSh, 실행기: fakeExe, env: {} });
  assert.equal(ciRust.공용, ops);
  assert.equal(ciRust.모드, 'rust');
  assert.equal(ciRust.실행, fakeExe);
  assert.match(ciRust.인자, /^".*ci빨간불\.js" --알림$/);
  let ciSpawned = 0;
  assert.equal(ciRed.예약등록실행(true, { 명령: ciRust, 실행기호출: () => { ciSpawned++; return { status: 0, stdout: '' }; } }), 1, '진입 스크립트(ci빨간불.js) 없으면 등록 중단');
  assert.equal(ciSpawned, 0);

  const ciMissing = ciRed.예약명령({ sh: fakeSh, 실행기: path.join(dir, 'none.exe'), 파이썬: pythonw, env: {} });
  assert.equal(ciMissing.모드, 'python');
  assert.equal(ciMissing.실행, pythonw);
  assert.match(ciMissing.인자, /숨김실행\.py"/);
  // 진입 스크립트는 있으나 숨김실행.py가 없으면 Python 모드 중단
  const ciPyNoHidden = { ...ciMissing, 스크립트: runnerPath(ops), 런처: path.join(dir, 'no-hidden.py') };
  assert.equal(ciRed.예약등록실행(true, { 명령: ciPyNoHidden, 실행기호출: () => { ciSpawned++; return { status: 0, stdout: '' }; } }), 1);
  assert.equal(ciSpawned, 0);

  // 4) 공모멈춤감시.js + GA6 진입 스크립트/숨김실행.py 부재 시 중단
  const csRust = contestStall.예약명령(new Date(2026, 10, 29, 12, 50), { 실행기: fakeExe, env: {} });
  assert.equal(csRust.모드, 'rust');
  assert.equal(csRust.실행, fakeExe);
  assert.match(csRust.인자, /^--한도 600 ".*공모멈춤감시\.js" --알림회차$/);
  let csSpawned = 0;
  const csMissingEntry = { ...csRust, 스크립트: path.join(dir, 'missing-공모멈춤감시.js') };
  assert.equal(contestStall.예약등록(true, { 명령: csMissingEntry, 실행기호출: () => { csSpawned++; return { status: 0, stdout: '' }; } }), 1);
  assert.equal(csSpawned, 0);
  const csMissingHidden = { ...csRust, 모드: 'python', 실행: pythonw, 스크립트: runnerPath(ops), 런처: path.join(dir, 'missing-숨김실행.py') };
  assert.equal(contestStall.예약등록(true, { 명령: csMissingHidden, 실행기호출: () => { csSpawned++; return { status: 0, stdout: '' }; } }), 1);
  assert.equal(csSpawned, 0);

  const csLegacy = contestStall.예약명령(new Date(2026, 10, 29, 12, 50), { 실행기: fakeExe, 파이썬: pythonw, env: { SYNK_HIDDEN_RUN_LEGACY: '1' } });
  assert.equal(csLegacy.모드, 'python');
  assert.equal(csLegacy.실행, pythonw);
  assert.match(csLegacy.인자, /숨김실행\.py" --한도 600/);

  // 5) 클로드예약/이관.js actionRunsTask 엄격 Rust 옵션 파싱(GB1 · GB2)
  const runner = runnerPath(ops);
  const realNode = process.execPath;
  const missingRootDir = path.join(dir, 'deleted-root-dir');
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --한도 7200 "${runner}" origin-build-shift`, 'origin-build-shift'), true);
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --노드 "${realNode}" --환경 "SYNK_A=1" --뿌리 "${ops}" --한도 14400 "${runner}" origin-build-shift`, 'origin-build-shift'), true);
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --노드 node --환경 "EMPTY_VAL=" "${runner}" origin-build-shift`, 'origin-build-shift'), true);
  // GB1: --뿌리가 삭제된 폴더이거나 파일이면 거절
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --뿌리 "${missingRootDir}" "${runner}" origin-build-shift`, 'origin-build-shift'), false);
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --뿌리 "${fakeExe}" "${runner}" origin-build-shift`, 'origin-build-shift'), false);
  // GB2: Win32 CommandLineToArgvW 닫는 따옴표 앞 단일 역슬래시("C:\repo\") 및 미닫힌 따옴표 거절
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --뿌리 "${ops}\\" --한도 7200 "${runner}" origin-build-shift`, 'origin-build-shift'), false);
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --한도 7200 "${runner} origin-build-shift`, 'origin-build-shift'), false);
  // 잘못된 옵션 · 범위 초과 · 없는 노드 · 알 수 없는 플래그 · 잘못된 id 모두 거절
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --한도 invalid "${runner}" origin-build-shift`, 'origin-build-shift'), false);
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --한도 -5 "${runner}" origin-build-shift`, 'origin-build-shift'), false);
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --한도 18446744073709551616 "${runner}" origin-build-shift`, 'origin-build-shift'), false);
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --unknown 1 "${runner}" origin-build-shift`, 'origin-build-shift'), false);
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --노드 "${path.join(dir, 'missing', 'node.exe')}" "${runner}" origin-build-shift`, 'origin-build-shift'), false);
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --환경 "NOEQUALS" "${runner}" origin-build-shift`, 'origin-build-shift'), false);
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --환경 "=emptykey" "${runner}" origin-build-shift`, 'origin-build-shift'), false);
  assert.equal(claudeMigrate.actionRunsTask(`"${fakeExe}" --한도 14400 "${runner}" origin-build-shift`, 'origin-build-enter'), false);
  assert.equal(claudeMigrate.actionRunsTask(`"${path.join(dir, 'gone', 'synk-hidden-run.exe')}" --한도 14400 "${runner}" origin-build-shift`, 'origin-build-shift'), false);
});

function runnerPath(ops) {
  return path.join(ops, 'tools', '클로드예약', '실행.js');
}

test('소유 판정 호환(GA2 · GA3 · GA9): 수집서버 · 라디오제작 · 영업자동화 스크립트 검증', async (t) => {
  if (process.platform !== 'win32') { t.skip('Windows 전용'); return; }

  await t.test('수집서버/받기예약.ps1 (pwsh): Rust · 레거시 Python 모두 인정하고 변조 인자 거절', (st) => {
    const dir = mkTmp(st);
    const localApp = path.join(dir, 'local');
    const ops = path.join(dir, 'ops');
    const rustExe = path.join(localApp, 'SYNK', 'hidden-run', 'synk-hidden-run.exe');
    fs.mkdirSync(path.dirname(rustExe), { recursive: true });
    fs.writeFileSync(rustExe, 'fake-exe');

    const collectScript = path.join(REPO, 'tools', '수집서버', '받기예약.ps1');
    const collectPs = `
. ${psQuote(collectScript)}
$exp = Get-ExpectedAction -Ops ${psQuote(ops)} -LocalAppData ${psQuote(localApp)}
$rustTask = [pscustomobject]@{ TaskPath = $taskFolder; TaskName = $name; Description = $description; Actions = @([pscustomobject]@{ Execute = $exp.Execute; Arguments = (Get-TaskArguments $exp); WorkingDirectory = $exp.WorkingDirectory }) }
$pyTask = [pscustomobject]@{ TaskPath = $taskFolder; TaskName = $name; Description = $description; Actions = @([pscustomobject]@{ Execute = $exp.PythonExecute; Arguments = ('-X utf8 -B "{0}" "{1}"' -f $exp.Runner, $exp.Worker); WorkingDirectory = $exp.WorkingDirectory }) }
$badTask = [pscustomobject]@{ TaskPath = $taskFolder; TaskName = $name; Description = $description; Actions = @([pscustomobject]@{ Execute = $exp.Execute; Arguments = ('"{0}" --extra' -f $exp.Worker); WorkingDirectory = $exp.WorkingDirectory }) }
$evilExeTask = [pscustomobject]@{ TaskPath = $taskFolder; TaskName = $name; Description = $description; Actions = @([pscustomobject]@{ Execute = 'C:\\evil\\synk-hidden-run.exe'; Arguments = (Get-TaskArguments $exp); WorkingDirectory = $exp.WorkingDirectory }) }
Write-Output ('@@JSON@@' + ([ordered]@{ mode = $exp.Mode; rustOwned = [bool](Test-OwnedTask $rustTask $exp); pyOwned = [bool](Test-OwnedTask $pyTask $exp); badOwned = [bool](Test-OwnedTask $badTask $exp); evilOwned = [bool](Test-OwnedTask $evilExeTask $exp) } | ConvertTo-Json -Compress))
`;
    const rc = runPsEncoded('pwsh.exe', collectPs);
    if (rc.error?.code === 'ENOENT') { st.skip('pwsh.exe가 없어 건너뜀'); return; }
    assert.equal(rc.status, 0, `${rc.stdout}\n${rc.stderr}`);
    const obj = JSON.parse(rc.stdout.split(/\r?\n/).find((l) => l.startsWith('@@JSON@@')).slice('@@JSON@@'.length));
    assert.deepEqual(obj, { mode: 'rust', rustOwned: true, pyOwned: true, badOwned: false, evilOwned: false });
  });

  await t.test('라디오제작/자동예약.ps1 (pwsh): Rust · 레거시 Python 모두 인정하고 변조 인자 거절', (st) => {
    const dir = mkTmp(st);
    const localApp = path.join(dir, 'local');
    const ops = path.join(dir, 'ops');
    const rustExe = path.join(localApp, 'SYNK', 'hidden-run', 'synk-hidden-run.exe');
    fs.mkdirSync(path.dirname(rustExe), { recursive: true });
    fs.writeFileSync(rustExe, 'fake-exe');

    const radioScript = path.join(REPO, 'tools', '라디오제작', '자동예약.ps1');
    const radioPs = `
. ${psQuote(radioScript)}
$exp = Get-ExpectedAction -Ops ${psQuote(ops)} -LocalAppData ${psQuote(localApp)}
$rustTask = [pscustomobject]@{ TaskPath = $taskFolder; TaskName = $name; Description = $description; Actions = @([pscustomobject]@{ Execute = $exp.Execute; Arguments = (Get-TaskArguments $exp); WorkingDirectory = $exp.WorkingDirectory }) }
$pyTask = [pscustomobject]@{ TaskPath = $taskFolder; TaskName = $name; Description = $description; Actions = @([pscustomobject]@{ Execute = $exp.PythonExecute; Arguments = ('-X utf8 -B "{0}" --한도 9600 "{1}"' -f $exp.Runner, $exp.Worker); WorkingDirectory = $exp.WorkingDirectory }) }
$badTask = [pscustomobject]@{ TaskPath = $taskFolder; TaskName = $name; Description = $description; Actions = @([pscustomobject]@{ Execute = $exp.Execute; Arguments = ('--한도 999 "{0}"' -f $exp.Worker); WorkingDirectory = $exp.WorkingDirectory }) }
$evilExeTask = [pscustomobject]@{ TaskPath = $taskFolder; TaskName = $name; Description = $description; Actions = @([pscustomobject]@{ Execute = 'C:\\evil\\synk-hidden-run.exe'; Arguments = (Get-TaskArguments $exp); WorkingDirectory = $exp.WorkingDirectory }) }
Write-Output ('@@JSON@@' + ([ordered]@{ mode = $exp.Mode; rustOwned = [bool](Test-OwnedTask $rustTask $exp); pyOwned = [bool](Test-OwnedTask $pyTask $exp); badOwned = [bool](Test-OwnedTask $badTask $exp); evilOwned = [bool](Test-OwnedTask $evilExeTask $exp) } | ConvertTo-Json -Compress))
`;
    const rr = runPsEncoded('pwsh.exe', radioPs);
    if (rr.error?.code === 'ENOENT') { st.skip('pwsh.exe가 없어 건너뜀'); return; }
    assert.equal(rr.status, 0, `${rr.stdout}\n${rr.stderr}`);
    const obj = JSON.parse(rr.stdout.split(/\r?\n/).find((l) => l.startsWith('@@JSON@@')).slice('@@JSON@@'.length));
    assert.deepEqual(obj, { mode: 'rust', rustOwned: true, pyOwned: true, badOwned: false, evilOwned: false });
  });

  await t.test('영업자동화/예약설치.ps1 (GA2 · GA3): 설치 경로 + node.exe + 정확한 3인자 + WorkingDirectory만 인정', (st) => {
    const dir = mkTmp(st);
    const localApp = path.join(dir, 'local');
    const ops = path.join(dir, 'ops');
    const installedExe = path.join(localApp, 'SYNK', 'hidden-run', 'synk-hidden-run.exe');
    const fakeOutsideExe = path.join(dir, 'evil', 'synk-hidden-run.exe');
    const cliPath = path.join(ops, 'tools', '영업자동화', 'cli.mjs');
    const realNodePath = path.join(dir, 'nvm', 'node.exe');
    fs.mkdirSync(path.dirname(realNodePath), { recursive: true });
    fs.writeFileSync(realNodePath, 'node');

    const salesSrc = fs.readFileSync(path.join(REPO, 'tools', '영업자동화', '예약설치.ps1'), 'utf8').replace(/^\uFEFF/, '');
    const slice = salesSrc.slice(salesSrc.indexOf('function ConvertTo-NormalPath'), salesSrc.indexOf('if ($existing) {'));
    const salesPs = `
$env:LOCALAPPDATA = ${psQuote(localApp)}
$ops = ${psQuote(ops)}
$launcher = Join-Path $ops 'tools/숨김실행.py'
$script = Join-Path $ops 'tools/영업자동화/cli.mjs'
${slice}
$goodTask = [pscustomobject]@{ Actions = @([pscustomobject]@{ Execute = ${psQuote(installedExe)}; Arguments = ${psQuote(`--한도 1800 "${cliPath}" 동기화 --실행`)}; WorkingDirectory = ${psQuote(ops)} }) }
$badWdTask = [pscustomobject]@{ Actions = @([pscustomobject]@{ Execute = ${psQuote(installedExe)}; Arguments = ${psQuote(`--한도 1800 "${cliPath}" 동기화 --실행`)}; WorkingDirectory = 'C:\\other\\dir' }) }
$out = [ordered]@{
  okInstalled = [bool](Test-OurActionLine ${psQuote(installedExe)} ${psQuote(`--한도 1800 "${cliPath}" 동기화 --실행`)})
  okWithNode = [bool](Test-OurActionLine ${psQuote(installedExe)} ${psQuote(`--노드 "${realNodePath}" --한도 1800 "${cliPath}" 동기화 --실행`)})
  okCaseSlash = [bool](Test-OurActionLine ${psQuote(installedExe.replace(/\\/g, '/').toUpperCase())} ${psQuote(`--한도 1800 "${cliPath.replace(/\\/g, '/')}" 동기화 --실행`)})
  rejectOutside = [bool](Test-OurActionLine ${psQuote(fakeOutsideExe)} ${psQuote(`--한도 1800 "${cliPath}" 동기화 --실행`)})
  rejectNonNode = [bool](Test-OurActionLine ${psQuote(installedExe)} ${psQuote(`--노드 "C:\\Windows\\System32\\where.exe" --한도 1800 "${cliPath}" 동기화 --실행`)})
  rejectMissingNode = [bool](Test-OurActionLine ${psQuote(installedExe)} ${psQuote(`--노드 "Z:\\no-node-install\\node.exe" --한도 1800 "${cliPath}" 동기화 --실행`)})
  rejectEnvFlag = [bool](Test-OurActionLine ${psQuote(installedExe)} ${psQuote(`--환경 "X=1" --한도 1800 "${cliPath}" 동기화 --실행`)})
  rejectExtraArg = [bool](Test-OurActionLine ${psQuote(installedExe)} ${psQuote(`--한도 1800 "${cliPath}" 동기화 --실행 --pdf`)})
  rejectDupLimit = [bool](Test-OurActionLine ${psQuote(installedExe)} ${psQuote(`--한도 1800 --한도 900 "${cliPath}" 동기화 --실행`)})
  rejectEvilScript = [bool](Test-OurActionLine ${psQuote(installedExe)} ${psQuote(`C:/evil.js "${cliPath}" 동기화 --실행`)})
  okTaskWd = [bool](Test-OurAction $goodTask)
  rejectBadWd = [bool](Test-OurAction $badWdTask)
}
Write-Output ('@@JSON@@' + ($out | ConvertTo-Json -Compress))
`;
    const rs = runPsEncoded('powershell.exe', salesPs);
    assert.equal(rs.status, 0, `${rs.stdout}\n${rs.stderr}`);
    const salesRes = JSON.parse(rs.stdout.split(/\r?\n/).find((l) => l.startsWith('@@JSON@@')).slice('@@JSON@@'.length));
    assert.deepEqual(salesRes, {
      okInstalled: true,
      okWithNode: true,
      okCaseSlash: true,
      rejectOutside: false,
      rejectNonNode: false,
      rejectMissingNode: false,
      rejectEnvFlag: false,
      rejectExtraArg: false,
      rejectDupLimit: false,
      rejectEvilScript: false,
      okTaskWd: true,
      rejectBadWd: false,
    });
  });
});

test('격리된 전체 .ps1 dry-run(A3 · A5 · GA1 · GA7 · GA9 · CA3): 호스트 무의존 10개 Rust 전환 양방향 + 3개 detached 유지 검증', async (t) => {
  if (process.platform !== 'win32') { t.skip('Windows 전용'); return; }
  const iso = createIsolatedOpsEnv(t);

  // 호스트 pythonw.exe · 라이브 작업 스케줄러 · git을 모두 격리 차단하는 래퍼
  const buildHarness = (scriptPath, extraArgs, commonGit, { mockPythonwNull = true } = {}) => `
${mockScheduledTrigger}
function global:Invoke-MockGetTask { return $null }
function global:Invoke-MockGit { $global:LASTEXITCODE = 0; ${psQuote(commonGit)} }
function global:Invoke-MockForbidden { throw 'Live ScheduledTasks mutation forbidden in dry-run test' }
${mockPythonwNull ? `
function global:Invoke-MockGetCommand {
  param([string]$Name, [string]$CommandType, [switch]$All, [string]$ErrorAction)
  if ($Name -ieq 'pythonw.exe') { return $null }
  Microsoft.PowerShell.Core\\Get-Command @PSBoundParameters
}
Set-Alias -Name 'Get-Command' -Value 'Invoke-MockGetCommand' -Scope Global -Force
` : ''}
Set-Alias -Name 'Get-ScheduledTask' -Value 'Invoke-MockGetTask' -Scope Global -Force
Set-Alias -Name 'git' -Value 'Invoke-MockGit' -Scope Global -Force
foreach ($n in 'Register-ScheduledTask', 'Set-ScheduledTask', 'Unregister-ScheduledTask') {
  Set-Alias -Name $n -Value 'Invoke-MockForbidden' -Scope Global -Force
}
$items = @(& ${psQuote(scriptPath)} ${extraArgs})
foreach ($item in $items) {
  if ($item -is [System.Collections.IDictionary]) {
    Write-Output ($item | ConvertTo-Json -Depth 4 -Compress)
  } else {
    Write-Output $item
  }
}
`;

  const ps51CommonTargets = [
    { rel: 'tools/아침점검설치.ps1', args: '-DryRun' },
    { rel: 'tools/서버자동화/받기예약.ps1', args: '' },
    { rel: 'tools/복원/GCS백업예약설치.ps1', args: '' },
    { rel: 'tools/클로드예약/예약설치.ps1', args: '-DryRun' },
    { rel: 'tools/sns댓글소통/틱톡예약설치.ps1', args: '-DryRun' },
    { rel: 'tools/판본뜻복구설치.ps1', args: '-DryRun' },
  ];

  await t.test('PS 5.1 공용 전환 설치기 6종 전수 dry-run (Rust=0 및 LEGACY=1, 격리 iso.pyw 사용 확인)', () => {
    for (const mode of ['0', '1']) {
      const env = { ...process.env, LOCALAPPDATA: iso.localAppData, SYNK_HIDDEN_RUN_LEGACY: mode };
      for (const item of ps51CommonTargets) {
        const scriptFull = path.join(REPO, item.rel);
        const r = runPsEncoded('powershell.exe', buildHarness(scriptFull, item.args, iso.commonGit), env);
        assert.equal(r.status, 0, `[mode=${mode}] ${item.rel} 실패:\n${r.stdout}\n${r.stderr}`);
        if (mode === '0') {
          assert.ok(r.stdout.includes(iso.rustExe), `[mode=0] ${item.rel} 출력에 격리 synk-hidden-run.exe가 없다:\n${r.stdout}`);
          assert.doesNotMatch(r.stdout, /숨김실행\.py/, `[mode=0] ${item.rel} 출력에 숨김실행.py가 섞였다:\n${r.stdout}`);
        } else {
          assert.ok(r.stdout.includes(iso.pyw), `[mode=1] ${item.rel} 출력이 호스트가 아닌 격리 iso.pyw를 써야 한다:\n${r.stdout}`);
          assert.match(r.stdout, /숨김실행\.py/, `[mode=1] ${item.rel} 출력에 숨김실행.py가 없다:\n${r.stdout}`);
          assert.doesNotMatch(r.stdout, /synk-hidden-run\.exe/i, `[mode=1] ${item.rel} 출력에 synk-hidden-run.exe가 섞였다:\n${r.stdout}`);
        }
      }
    }
  });

  await t.test('영업자동화/예약설치.ps1 독립 dry-run (KST 전용 · Rust=0 및 LEGACY=1)', (st) => {
    if (new Date().getTimezoneOffset() !== -540) { st.skip('한국 표준시(UTC+9) 환경 전용'); return; }
    const scriptFull = path.join(REPO, 'tools/영업자동화/예약설치.ps1');
    for (const mode of ['0', '1']) {
      const env = { ...process.env, LOCALAPPDATA: iso.localAppData, SYNK_HIDDEN_RUN_LEGACY: mode };
      const r = runPsEncoded('powershell.exe', buildHarness(scriptFull, '', iso.commonGit), env);
      assert.equal(r.status, 0, `[mode=${mode}] 영업자동화 실패:\n${r.stdout}\n${r.stderr}`);
      if (mode === '0') {
        assert.ok(r.stdout.includes(iso.rustExe), r.stdout);
        assert.doesNotMatch(r.stdout, /숨김실행\.py/);
      } else {
        assert.ok(r.stdout.includes(iso.pyw), r.stdout);
        assert.match(r.stdout, /숨김실행\.py/);
        assert.doesNotMatch(r.stdout, /synk-hidden-run\.exe/i);
      }
    }
  });

  await t.test('돈장부예약/install-task.ps1 독립 dry-run (실제 synk-hidden-run.exe --환경 전달 · LEGACY=1)', (st) => {
    if (!hasOpenpyxlPython()) { st.skip('openpyxl이 설치된 python.exe가 없음'); return; }
    const cardIso = createIsolatedOpsEnv(st, { useRealRustExe: true });
    if (!cardIso.hasRealRustExe) { st.skip('빌드된 synk-hidden-run.exe가 없음'); return; }
    const scriptFull = path.join(REPO, 'tools/돈장부예약/install-task.ps1');
    for (const mode of ['0', '1']) {
      const env = { ...process.env, LOCALAPPDATA: cardIso.localAppData, SYNK_HIDDEN_RUN_LEGACY: mode };
      const r = runPsEncoded('powershell.exe', buildHarness(scriptFull, '', cardIso.commonGit, { mockPythonwNull: false }), env);
      assert.equal(r.status, 0, `[mode=${mode}] 돈장부 실패:\n${r.stdout}\n${r.stderr}`);
      if (mode === '0') {
        assert.ok(r.stdout.includes(cardIso.rustExe), r.stdout);
        assert.match(r.stdout, /--환경 "SYNK_PYTHON=.*python\.exe"/i, r.stdout);
      } else {
        assert.match(r.stdout, /숨김실행\.py/, r.stdout);
        assert.doesNotMatch(r.stdout, /synk-hidden-run\.exe/i, r.stdout);
      }
    }
  });

  await t.test('pwsh 전환 설치기 2종 전수 dry-run (수집서버 · 라디오제작, Rust=0 및 LEGACY=1)', (st) => {
    const probePwsh = spawnSync('pwsh.exe', ['-NoProfile', '-Command', '1'], { windowsHide: true });
    if (probePwsh.error?.code === 'ENOENT') { st.skip('pwsh.exe가 없어 건너뜀'); return; }
    const pwshTargets = [
      { rel: 'tools/수집서버/받기예약.ps1', args: '' },
      { rel: 'tools/라디오제작/자동예약.ps1', args: '' },
    ];
    for (const mode of ['0', '1']) {
      const env = { ...process.env, LOCALAPPDATA: iso.localAppData, SYNK_HIDDEN_RUN_LEGACY: mode };
      for (const item of pwshTargets) {
        const scriptFull = path.join(REPO, item.rel);
        const r = runPsEncoded('pwsh.exe', buildHarness(scriptFull, item.args, iso.commonGit), env);
        assert.equal(r.status, 0, `[mode=${mode}] ${item.rel} 실패:\n${r.stdout}\n${r.stderr}`);
        const normalizedOut = r.stdout.replace(/\\\\/g, '\\');
        if (mode === '0') {
          assert.ok(normalizedOut.includes(iso.rustExe), `[mode=0] ${item.rel} 출력에 격리 synk-hidden-run.exe가 없다:\n${r.stdout}`);
          assert.doesNotMatch(normalizedOut, /숨김실행\.py/, `[mode=0] ${item.rel} 출력에 숨김실행.py가 섞였다:\n${r.stdout}`);
        } else {
          assert.ok(normalizedOut.includes(iso.pyw), `[mode=1] ${item.rel} 출력에 격리 iso.pyw가 없다:\n${r.stdout}`);
          assert.match(normalizedOut, /숨김실행\.py/, `[mode=1] ${item.rel} 출력에 숨김실행.py가 없다:\n${r.stdout}`);
          assert.doesNotMatch(normalizedOut, /synk-hidden-run\.exe/i, `[mode=1] ${item.rel} 출력에 synk-hidden-run.exe가 섞였다:\n${r.stdout}`);
        }
      }
    }
  });

  await t.test('detached 자식 유지 대상 3종(자동화서버 · 티스토리 · 운영사본, GA1): synk-hidden-run.exe 존재 시에도 숨김실행.py 유지', (st) => {
    const env = { ...process.env, LOCALAPPDATA: iso.localAppData, SYNK_HIDDEN_RUN_LEGACY: '0' };
    for (const item of [
      { rel: 'tools/자동화서버/받기예약.ps1', args: '' },
      { rel: 'tools/티스토리세션예약설치.ps1', args: '-DryRun' },
    ]) {
      const scriptFull = path.join(REPO, item.rel);
      const r = runPsEncoded('powershell.exe', buildHarness(scriptFull, item.args, iso.commonGit, { mockPythonwNull: false }), env);
      assert.equal(r.status, 0, `[detached-legacy] ${item.rel} 실패:\n${r.stdout}\n${r.stderr}`);
      assert.match(r.stdout, /pythonw\.exe/i, `${item.rel} 출력에 pythonw.exe가 없다:\n${r.stdout}`);
      assert.match(r.stdout, /숨김실행\.py/, `${item.rel} 출력에 숨김실행.py가 없다:\n${r.stdout}`);
      assert.doesNotMatch(r.stdout, /synk-hidden-run\.exe/i, `${item.rel}은 synk-hidden-run.exe를 쓰면 안 된다:\n${r.stdout}`);
    }
    const probePwsh = spawnSync('pwsh.exe', ['-NoProfile', '-Command', '1'], { windowsHide: true });
    if (probePwsh.error?.code === 'ENOENT') { st.skip('pwsh.exe가 없어 운영사본 확인 건너뜀'); return; }
    const opsMigrate = path.join(REPO, 'tools/운영사본/예약옮기기.ps1');
    const rOps = runPsEncoded('pwsh.exe', buildHarness(opsMigrate, '', iso.commonGit), env);
    assert.equal(rOps.status, 0, `운영사본/예약옮기기.ps1 실패:\n${rOps.stdout}\n${rOps.stderr}`);
    assert.ok(rOps.stdout.includes(iso.pyw), rOps.stdout);
    assert.match(rOps.stdout, /숨김실행\.py/, rOps.stdout);
    assert.doesNotMatch(rOps.stdout, /synk-hidden-run\.exe/i, rOps.stdout);
  });
});

test('회귀 GA2 · GA5 · A1 · CA1 · CA2 · GA4: 돈장부예약 구판 런처 폴백 · pythonw 부재 통과 · 구조적 Rust 소유 판정', (t) => {
  if (process.platform !== 'win32') { t.skip('Windows 전용'); return; }
  if (!hasOpenpyxlPython()) { t.skip('openpyxl이 설치된 python.exe가 없음'); return; }
  const scriptFull = path.join(REPO, 'tools', '돈장부예약', 'install-task.ps1');

  // 1) GA2: 구판/미지원 synk-hidden-run.exe(가짜 비실행 파일)일 때 pythonw 부트스트랩으로 안전 폴백
  const oldIso = createIsolatedOpsEnv(t, { useRealRustExe: false });
  const rFallback = runPsEncoded('powershell.exe', `
function global:Invoke-MockGetTask { return $null }
Set-Alias -Name 'Get-ScheduledTask' -Value 'Invoke-MockGetTask' -Scope Global -Force
& ${psQuote(scriptFull)}
`, { ...process.env, LOCALAPPDATA: oldIso.localAppData, SYNK_HIDDEN_RUN_LEGACY: '0' });
  assert.equal(rFallback.status, 0, `구판 런처 폴백 실패:\n${rFallback.stdout}\n${rFallback.stderr}`);
  assert.match(rFallback.stdout, /pythonw\.exe/i, rFallback.stdout);
  assert.match(rFallback.stdout, /숨김실행\.py/, rFallback.stdout);
  assert.doesNotMatch(rFallback.stdout, /synk-hidden-run\.exe/i, rFallback.stdout);

  // 2) 실제 synk-hidden-run.exe가 있으면 pythonw.exe 부재 시에도 통과 + PATH 전용 --노드 + 완화 소유 판정(GA5)
  const realIso = createIsolatedOpsEnv(t, { useRealRustExe: true });
  if (!realIso.hasRealRustExe) { t.skip('빌드된 synk-hidden-run.exe가 없음'); return; }
  const env = { ...process.env, LOCALAPPDATA: realIso.localAppData, SYNK_HIDDEN_RUN_LEGACY: '0' };

  const psNoPyw = `
$null = Remove-Item -LiteralPath ${psQuote(realIso.pyw)} -Force -ErrorAction SilentlyContinue
function global:Invoke-MockGetTask { return $null }
function global:Invoke-MockGetCommand {
  param([string]$Name, [string]$CommandType, [switch]$All, [string]$ErrorAction)
  if ($Name -ieq 'pythonw.exe') { return $null }
  Microsoft.PowerShell.Core\\Get-Command @PSBoundParameters
}
Set-Alias -Name 'Get-ScheduledTask' -Value 'Invoke-MockGetTask' -Scope Global -Force
Set-Alias -Name 'Get-Command' -Value 'Invoke-MockGetCommand' -Scope Global -Force
& ${psQuote(scriptFull)}
`;
  const r1 = runPsEncoded('powershell.exe', psNoPyw, env);
  assert.equal(r1.status, 0, `${r1.stdout}\n${r1.stderr}`);
  assert.ok(r1.stdout.includes(realIso.rustExe), r1.stdout);
  assert.match(r1.stdout, /--환경 "SYNK_PYTHON=.*python\.exe"/i, r1.stdout);

  // PATH-only node + 구조적 Rust 소유 판정(다른 --노드 경로 · 다른 SYNK_PYTHON 경로 허용, where.exe 거절)
  const customNode = path.join(realIso.dir, 'custom-nvm', 'node.exe');
  fs.mkdirSync(path.dirname(customNode), { recursive: true });
  try { fs.linkSync(process.execPath, customNode); } catch { fs.copyFileSync(process.execPath, customNode); }
  const psOwnedAndNode = `
$global:FakeTask = $null
function global:Invoke-MockGetTask { return $global:FakeTask }
function global:Invoke-MockGetCommand {
  param([string]$Name, [string]$CommandType, [switch]$All, [string]$ErrorAction)
  if ($Name -ieq 'pythonw.exe') { return $null }
  if ($Name -ieq 'node.exe') { return [pscustomobject]@{ Source = ${psQuote(customNode)} } }
  Microsoft.PowerShell.Core\\Get-Command @PSBoundParameters
}
function global:Invoke-MockTestPath {
  param([string]$LiteralPath, [string]$PathType)
  if ($LiteralPath -ieq 'C:\\Program Files\\nodejs\\node.exe') { return $false }
  Microsoft.PowerShell.Management\\Test-Path @PSBoundParameters
}
Set-Alias -Name 'Get-ScheduledTask' -Value 'Invoke-MockGetTask' -Scope Global -Force
Set-Alias -Name 'Get-Command' -Value 'Invoke-MockGetCommand' -Scope Global -Force
Set-Alias -Name 'Test-Path' -Value 'Invoke-MockTestPath' -Scope Global -Force
$id = [Security.Principal.WindowsIdentity]::GetCurrent()
$readerPath = Join-Path ${psQuote(realIso.ops)} 'tools/돈장부.js'
# 기존 작업의 --노드와 SYNK_PYTHON이 이전 경로여도 구조가 유효하면 본인 작업으로 인정(GA5)
$global:FakeTask = [pscustomobject]@{
  Description = '[synk-managed: local-card-reconciliation v1]'
  Principal = [pscustomobject]@{ UserId = $id.User.Value }
  Actions = @([pscustomobject]@{
    Execute = ${psQuote(realIso.rustExe.toLowerCase().replace(/\\/g, '/'))}
    Arguments = ('--노드 "D:\\old-nvm\\node.exe" --환경 "SYNK_PYTHON=C:\\OldPy\\python.exe" --한도 600 "{0}" --카드대조 --저장' -f $readerPath.ToLowerInvariant().Replace('\\', '/'))
    WorkingDirectory = ${psQuote(realIso.ops.toLowerCase())}
  })
}
$okOut = (& ${psQuote(scriptFull)}) -join "\`n"
# 잘못된 --노드 where.exe는 거절
$global:FakeTask.Actions[0].Arguments = ('--노드 "C:\\Windows\\System32\\where.exe" "{0}" --카드대조 --저장' -f $readerPath)
$badNodeErr = $null
try { & ${psQuote(scriptFull)} | Out-Null } catch { $badNodeErr = $_.Exception.Message }
# 외부 경로 가짜 synk-hidden-run.exe 거절
$global:FakeTask.Actions[0].Execute = 'C:\\evil\\synk-hidden-run.exe'
$global:FakeTask.Actions[0].Arguments = ('"{0}" --카드대조 --저장' -f $readerPath)
$evilExeErr = $null
try { & ${psQuote(scriptFull)} | Out-Null } catch { $evilExeErr = $_.Exception.Message }
Write-Output ('@@JSON@@' + ([ordered]@{ okOut = $okOut; badNodeErr = $badNodeErr; evilExeErr = $evilExeErr } | ConvertTo-Json -Compress))
`;
  const r2 = runPsEncoded('powershell.exe', psOwnedAndNode, env);
  assert.equal(r2.status, 0, `${r2.stdout}\n${r2.stderr}`);
  const res2 = JSON.parse(r2.stdout.split(/\r?\n/).find((l) => l.startsWith('@@JSON@@')).slice('@@JSON@@'.length));
  assert.ok(res2.okOut.includes(`--노드 "${customNode}"`), res2.okOut);
  assert.match(res2.okOut, /--환경 "SYNK_PYTHON=.*python\.exe"/i, res2.okOut);
  assert.match(String(res2.badNodeErr), /Another task already uses this name/);
  assert.match(String(res2.evilExeErr), /Another task already uses this name/);
});

test('회귀 GA4: 아침점검설치.ps1 -DryRun -Remove는 Unregister-ScheduledTask를 호출하지 않고 미리보기만 출력한다', (t) => {
  if (process.platform !== 'win32') { t.skip('Windows 전용'); return; }
  const scriptFull = path.join(REPO, 'tools', '아침점검설치.ps1');
  const ps = `
$global:UnregCalled = 0
function global:Invoke-MockGetTask { return [pscustomobject]@{ TaskName = 'SYNK 아침 점검' } }
function global:Invoke-MockUnreg { $global:UnregCalled++ }
Set-Alias -Name 'Get-ScheduledTask' -Value 'Invoke-MockGetTask' -Scope Global -Force
Set-Alias -Name 'Unregister-ScheduledTask' -Value 'Invoke-MockUnreg' -Scope Global -Force
$out = (& ${psQuote(scriptFull)} -DryRun -Remove) -join "\`n"
Write-Output ('@@JSON@@' + ([ordered]@{ out = $out; unregCalled = $global:UnregCalled } | ConvertTo-Json -Compress))
`;
  const r = runPsEncoded('powershell.exe', ps);
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  const res = JSON.parse(r.stdout.split(/\r?\n/).find((l) => l.startsWith('@@JSON@@')).slice('@@JSON@@'.length));
  assert.equal(res.unregCalled, 0);
  assert.match(res.out, /\[DryRun\] Would remove: SYNK 아침 점검/);
});

test('회귀 GA1 · GA3 · GA8 · A3: 운영사본/예약옮기기.ps1은 숨김실행.py 유지 · 기존 액션 실출력 · -Apply 전 실행기 부재 시 무변경 중단', (t) => {
  if (process.platform !== 'win32') { t.skip('Windows 전용'); return; }
  const probePwsh = spawnSync('pwsh.exe', ['-NoProfile', '-Command', '1'], { windowsHide: true });
  if (probePwsh.error?.code === 'ENOENT') { t.skip('pwsh.exe가 없어 건너뜀'); return; }

  const iso = createIsolatedOpsEnv(t);
  const scriptFull = path.join(REPO, 'tools', '운영사본', '예약옮기기.ps1');

  // 1) GA8/A3: 이미 등록된 SYNK 운영 사본 갱신이 있으면 실제 등록된 액션을 그대로 출력
  const customExe = 'C:\\legacy-py\\pythonw.exe';
  const customArgs = `-X utf8 -B "${path.join(iso.ops, 'tools', '숨김실행.py')}" --한도 900 "${path.join(iso.ops, 'tools', '운영사본.js')}" 갱신 --실행`;
  const psPreview = `
function global:Invoke-MockGit { $global:LASTEXITCODE = 0; ${psQuote(iso.commonGit)} }
function global:Invoke-MockGetTask {
  param([string]$TaskName, [string]$ErrorAction)
  if ($TaskName -eq 'SYNK 운영 사본 갱신') {
    return [pscustomobject]@{
      TaskName = $TaskName; TaskPath = '\\'; State = 'Ready'
      Actions = @([pscustomobject]@{ Execute = ${psQuote(customExe)}; Arguments = ${psQuote(customArgs)}; WorkingDirectory = ${psQuote(iso.ops)} })
    }
  }
  return $null
}
Set-Alias -Name 'git' -Value 'Invoke-MockGit' -Scope Global -Force
Set-Alias -Name 'Get-ScheduledTask' -Value 'Invoke-MockGetTask' -Scope Global -Force
& ${psQuote(scriptFull)}
`;
  const r1 = runPsEncoded('pwsh.exe', psPreview, { ...process.env, LOCALAPPDATA: iso.localAppData, SYNK_HIDDEN_RUN_LEGACY: '0' });
  assert.equal(r1.status, 0, `${r1.stdout}\n${r1.stderr}`);
  assert.ok(r1.stdout.includes(`이미 있음 (${customExe} ${customArgs})`), r1.stdout);
  assert.doesNotMatch(r1.stdout, /synk-hidden-run\.exe/i);

  // 2) GA3: -Apply 시 신규 갱신 작업의 숨김실행.py가 없으면 기존 예약 · 볼트 설정을 단 하나도 바꾸기 전에 throw
  const vaultDir = path.join(path.dirname(iso.mainRepo), 'SYNK_원본창고');
  const vaultFile = path.join(vaultDir, 'backup-health-config.json');
  fs.mkdirSync(vaultDir, { recursive: true });
  const mainToolsEscaped = (path.join(iso.mainRepo, 'tools') + '\\').replace(/\\/g, '\\\\');
  const originalVaultText = `{"onedrive":"${mainToolsEscaped}a.js","github":"${mainToolsEscaped}b.js"}\n`;
  fs.writeFileSync(vaultFile, originalVaultText, 'utf8');
  fs.rmSync(path.join(iso.ops, 'tools', '숨김실행.py'), { force: true });

  const psApplyFail = `
$global:Mutated = 0
function global:Invoke-MockGit { $global:LASTEXITCODE = 0; ${psQuote(iso.commonGit)} }
function global:Invoke-MockGetTask {
  param([string]$TaskName, [string]$ErrorAction)
  if ($TaskName -eq 'SYNK CI 빨간불 알림') {
    return [pscustomobject]@{
      TaskName = $TaskName; TaskPath = '\\'; State = 'Ready'
      Actions = @([pscustomobject]@{ Execute = 'C:\\py\\pythonw.exe'; Arguments = ${psQuote(`"${path.join(iso.mainRepo, 'tools', 'ci빨간불.js')}"`)}; WorkingDirectory = ${psQuote(iso.mainRepo)} })
    }
  }
  return $null
}
function global:Invoke-MockMutate { $global:Mutated++ }
Set-Alias -Name 'git' -Value 'Invoke-MockGit' -Scope Global -Force
Set-Alias -Name 'Get-ScheduledTask' -Value 'Invoke-MockGetTask' -Scope Global -Force
foreach ($n in 'Export-ScheduledTask', 'Set-ScheduledTask', 'Register-ScheduledTask') {
  Set-Alias -Name $n -Value 'Invoke-MockMutate' -Scope Global -Force
}
$errMsg = $null
try { & ${psQuote(scriptFull)} -Apply | Out-Null } catch { $errMsg = $_.Exception.Message }
Write-Output ('@@JSON@@' + ([ordered]@{ err = $errMsg; mutated = $global:Mutated } | ConvertTo-Json -Compress))
`;
  const r2 = runPsEncoded('pwsh.exe', psApplyFail, { ...process.env, LOCALAPPDATA: iso.localAppData, SYNK_HIDDEN_RUN_LEGACY: '0' });
  assert.equal(r2.status, 0, `${r2.stdout}\n${r2.stderr}`);
  const res2 = JSON.parse(r2.stdout.split(/\r?\n/).find((l) => l.startsWith('@@JSON@@')).slice('@@JSON@@'.length));
  assert.match(String(res2.err), /아무것도 바꾸지 않았다/);
  assert.equal(res2.mutated, 0);
  assert.equal(fs.readFileSync(vaultFile, 'utf8'), originalVaultText);
});

test('회귀 GA5 · GB5 · GB4 · A3: 틱톡 · 클로드예약 conhost 기본 node 통과 · conhost PATH 우선순위 · Rust PATH 전용 --노드(호스트 무의존)', (t) => {
  if (process.platform !== 'win32') { t.skip('Windows 전용'); return; }
  const iso = createIsolatedOpsEnv(t);
  const stateDir = path.join(iso.dir, 'claude-state');
  fs.mkdirSync(stateDir, { recursive: true });
  const defaultWinNode = 'C:\\Program Files\\nodejs\\node.exe';
  const customNode = path.join(iso.dir, 'nvm', 'node.exe');
  fs.mkdirSync(path.dirname(customNode), { recursive: true });
  fs.writeFileSync(customNode, 'fake-node');

  const scripts = [
    { rel: 'tools/sns댓글소통/틱톡예약설치.ps1', applyArgs: `-Apply -RepoRoot ${psQuote(iso.ops)}`, dryArgs: `-DryRun -RepoRoot ${psQuote(iso.ops)}` },
    { rel: 'tools/클로드예약/예약설치.ps1', applyArgs: `-Apply -Only session-retro -RepoRoot ${psQuote(iso.ops)}`, dryArgs: `-DryRun -Only session-retro -RepoRoot ${psQuote(iso.ops)}` },
  ];

  // 1) GA5: conhost 폴백에서 PATH가 비고 기본 node만 있을 때 Test-Path 모킹으로 호스트 무의존 통과 검증
  for (const s of scripts) {
    const scriptFull = path.join(REPO, s.rel);
    const psConhostDefault = `
$global:CapturedActions = @()
function global:Invoke-MockGetTask { return $null }
function global:Invoke-MockGetCommand {
  param([string]$Name, [string]$CommandType, [switch]$All, [string]$ErrorAction)
  if ($Name -ieq 'pythonw.exe' -or $Name -ieq 'node.exe') { return $null }
  Microsoft.PowerShell.Core\\Get-Command @PSBoundParameters
}
function global:Invoke-MockTestPath {
  param([string]$LiteralPath, [string]$PathType)
  if ($LiteralPath -ieq 'C:\\Program Files\\nodejs\\node.exe') { return $true }
  Microsoft.PowerShell.Management\\Test-Path @PSBoundParameters
}
function global:Invoke-MockAction {
  param([string]$Execute, [string]$Argument, [string]$WorkingDirectory)
  $obj = [ordered]@{ Execute = $Execute; Argument = $Argument; WorkingDirectory = $WorkingDirectory }
  $global:CapturedActions += $obj
  return $obj
}
function global:Invoke-MockNoop { return [pscustomobject]@{} }
Set-Alias -Name 'Get-ScheduledTask' -Value 'Invoke-MockGetTask' -Scope Global -Force
Set-Alias -Name 'Get-Command' -Value 'Invoke-MockGetCommand' -Scope Global -Force
Set-Alias -Name 'Test-Path' -Value 'Invoke-MockTestPath' -Scope Global -Force
Set-Alias -Name 'New-ScheduledTaskAction' -Value 'Invoke-MockAction' -Scope Global -Force
foreach ($n in 'New-ScheduledTaskTrigger', 'New-ScheduledTaskPrincipal', 'New-ScheduledTaskSettingsSet', 'New-ScheduledTask', 'Register-ScheduledTask', 'Unregister-ScheduledTask') {
  Set-Alias -Name $n -Value 'Invoke-MockNoop' -Scope Global -Force
}
$null = Remove-Item -LiteralPath ${psQuote(iso.pyw)} -Force -ErrorAction SilentlyContinue
& ${psQuote(scriptFull)} ${s.applyArgs} | Out-Null
Write-Output ('@@JSON@@' + (ConvertTo-Json -InputObject @($global:CapturedActions) -Depth 4 -Compress))
`;
    const r = runPsEncoded('powershell.exe', psConhostDefault, {
      ...process.env,
      LOCALAPPDATA: iso.localAppData,
      SYNK_HIDDEN_RUN_LEGACY: '1',
      SYNK_CLAUDE_SCHED_DIR: stateDir,
    });
    assert.equal(r.status, 0, `[conhost default] ${s.rel} 실패:\n${r.stdout}\n${r.stderr}`);
    const parsed = JSON.parse(r.stdout.split(/\r?\n/).find((l) => l.startsWith('@@JSON@@')).slice('@@JSON@@'.length));
    const actions = Array.isArray(parsed) ? parsed : [parsed];
    assert.equal(actions.length, 1);
    assert.match(actions[0].Execute, /conhost\.exe$/i);
    assert.ok(actions[0].Argument.includes(`--headless "${defaultWinNode}"`), actions[0].Argument);
  }

  // 2) GB5: conhost 폴백에서 기본 node와 PATH customNode가 모두 있을 때 PATH 우선순위 유지
  for (const s of scripts) {
    const scriptFull = path.join(REPO, s.rel);
    const psConhostPathFirst = `
${mockScheduledTrigger}
function global:Invoke-MockGetTask { return $null }
function global:Invoke-MockGetCommand {
  param([string]$Name, [string]$CommandType, [switch]$All, [string]$ErrorAction)
  if ($Name -ieq 'pythonw.exe') { return $null }
  if ($Name -ieq 'node.exe') { return [pscustomobject]@{ Source = ${psQuote(customNode)} } }
  Microsoft.PowerShell.Core\\Get-Command @PSBoundParameters
}
function global:Invoke-MockTestPath {
  param([string]$LiteralPath, [string]$PathType)
  if ($LiteralPath -ieq 'C:\\Program Files\\nodejs\\node.exe') { return $true }
  Microsoft.PowerShell.Management\\Test-Path @PSBoundParameters
}
Set-Alias -Name 'Get-ScheduledTask' -Value 'Invoke-MockGetTask' -Scope Global -Force
Set-Alias -Name 'Get-Command' -Value 'Invoke-MockGetCommand' -Scope Global -Force
Set-Alias -Name 'Test-Path' -Value 'Invoke-MockTestPath' -Scope Global -Force
$null = Remove-Item -LiteralPath ${psQuote(iso.pyw)} -Force -ErrorAction SilentlyContinue
& ${psQuote(scriptFull)} ${s.dryArgs}
`;
    const r = runPsEncoded('powershell.exe', psConhostPathFirst, {
      ...process.env,
      LOCALAPPDATA: iso.localAppData,
      SYNK_HIDDEN_RUN_LEGACY: '1',
      SYNK_CLAUDE_SCHED_DIR: stateDir,
    });
    assert.equal(r.status, 0, `[conhost PATH-first] ${s.rel} 실패:\n${r.stdout}\n${r.stderr}`);
    assert.ok(r.stdout.includes(`--headless "${customNode}"`), `${s.rel} conhost가 PATH node를 우선하지 않음:\n${r.stdout}`);
  }

  // 3) GB4: Rust 모드에서 기본 node가 없고 PATH 전용 node만 있을 때 --노드 "<path>" 전달
  for (const s of scripts) {
    const scriptFull = path.join(REPO, s.rel);
    const psRustNode = `
${mockScheduledTrigger}
function global:Invoke-MockGetTask { return $null }
function global:Invoke-MockGetCommand {
  param([string]$Name, [string]$CommandType, [switch]$All, [string]$ErrorAction)
  if ($Name -ieq 'node.exe') { return [pscustomobject]@{ Source = ${psQuote(customNode)} } }
  Microsoft.PowerShell.Core\\Get-Command @PSBoundParameters
}
function global:Invoke-MockTestPath {
  param([string]$LiteralPath, [string]$PathType)
  if ($LiteralPath -ieq 'C:\\Program Files\\nodejs\\node.exe') { return $false }
  Microsoft.PowerShell.Management\\Test-Path @PSBoundParameters
}
Set-Alias -Name 'Get-ScheduledTask' -Value 'Invoke-MockGetTask' -Scope Global -Force
Set-Alias -Name 'Get-Command' -Value 'Invoke-MockGetCommand' -Scope Global -Force
Set-Alias -Name 'Test-Path' -Value 'Invoke-MockTestPath' -Scope Global -Force
& ${psQuote(scriptFull)} ${s.dryArgs}
`;
    const r = runPsEncoded('powershell.exe', psRustNode, {
      ...process.env,
      LOCALAPPDATA: iso.localAppData,
      SYNK_HIDDEN_RUN_LEGACY: '0',
      SYNK_CLAUDE_SCHED_DIR: stateDir,
    });
    assert.equal(r.status, 0, `[rust PATH-node] ${s.rel} 실패:\n${r.stdout}\n${r.stderr}`);
    assert.ok(r.stdout.includes(iso.rustExe), r.stdout);
    assert.ok(r.stdout.includes(`--노드 "${customNode}"`), `${s.rel} 출력에 --노드가 없다:\n${r.stdout}`);
  }
});

test('회귀 B3 · GB3 · GB4 · GB6 · CB1 · CB2 · CB5: 판본뜻복구설치.ps1 SID 대조 · PATH 전용 --노드 · 롤백 소유 판정', (t) => {
  if (process.platform !== 'win32') { t.skip('Windows 전용'); return; }
  const dir = mkTmp(t);
  const localApp = path.join(dir, 'LocalAppData');
  const rustExe = path.join(localApp, 'SYNK', 'hidden-run', 'synk-hidden-run.exe');
  fs.mkdirSync(path.dirname(rustExe), { recursive: true });
  fs.writeFileSync(rustExe, 'fake-rust');
  const customNode = path.join(dir, 'nvm', 'node.exe');
  fs.mkdirSync(path.dirname(customNode), { recursive: true });
  fs.writeFileSync(customNode, 'fake-node');
  const scriptFull = path.join(REPO, 'tools', '판본뜻복구설치.ps1');

  // 1) 롤백 소유 판정 + SYSTEM SID(S-1-5-18) 거절 + 구조적 Rust 옵션(--노드/--뿌리) 검증
  const psOwned = `
$env:LOCALAPPDATA = ${psQuote(localApp)}
$env:SYNK_HIDDEN_RUN_LEGACY = '1'
. ${psQuote(scriptFull)}
$altExe = $expectedRustExe.ToLowerInvariant().Replace('\\', '/')
$altWorker = $worker.ToLowerInvariant().Replace('\\', '/')
$altLauncher = $launcher.ToLowerInvariant().Replace('\\', '/')
$altPyw = $pythonw.ToLowerInvariant().Replace('\\', '/')
$altRepo = $repo.ToLowerInvariant().Replace('\\', '/')
$curSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value

$ownedRustTask = [pscustomobject]@{
  Principal = [pscustomobject]@{ UserId = $curSid }
  Actions = @([pscustomobject]@{ Execute = $altExe; Arguments = ('--노드 "D:\\nvm\\node.exe" --뿌리 "{0}" --한도 14400 "{1}" 예약' -f $altRepo, $altWorker) })
}
$systemSidTask = [pscustomobject]@{
  Principal = [pscustomobject]@{ UserId = 'S-1-5-18' }
  Actions = @([pscustomobject]@{ Execute = $expectedRustExe; Arguments = $expectedRustArguments })
}

$out = [ordered]@{
  mode = $resolved.Mode
  rustArgsPresent = [bool]($expectedRustArguments -and $expectedRustArguments.Contains('--한도 14400'))
  rustRollbackOwned = [bool](Test-RecoveryActionOwned -ActExecute $altExe -ActArguments ('--한도 14400 "{0}" 예약' -f $altWorker) -ExpectedRustExe $expectedRustExe -ExpectedRustArgs $expectedRustArguments -ExpectedPythonw $pythonw -ExpectedLauncher $launcher -ExpectedWorker $worker -ExpectedRepoRoot $repo)
  rustStructuralTaskOwned = [bool](Test-RecoveryTaskOwned -Task $ownedRustTask -CurrentSid $curSid -ExpectedRustExe $expectedRustExe -ExpectedRustArgs $expectedRustArguments -ExpectedPythonw $pythonw -ExpectedLauncher $launcher -ExpectedWorker $worker -ExpectedRepoRoot $repo)
  rejectSystemSid = [bool](Test-RecoveryTaskOwned -Task $systemSidTask -CurrentSid $curSid -ExpectedRustExe $expectedRustExe -ExpectedRustArgs $expectedRustArguments -ExpectedPythonw $pythonw -ExpectedLauncher $launcher -ExpectedWorker $worker -ExpectedRepoRoot $repo)
  rejectWhereNode = [bool](Test-RecoveryActionOwned -ActExecute $expectedRustExe -ActArguments ('--노드 "C:\\Windows\\System32\\where.exe" --한도 14400 "{0}" 예약' -f $worker) -ExpectedRustExe $expectedRustExe -ExpectedRustArgs $expectedRustArguments -ExpectedPythonw $pythonw -ExpectedLauncher $launcher -ExpectedWorker $worker -ExpectedRepoRoot $repo)
  legacyCaseOwned = [bool](Test-RecoveryActionOwned -ActExecute $altPyw -ActArguments ('-X utf8 -B "{0}" --한도 14400 "{1}" 예약' -f $altLauncher, $altWorker) -ExpectedRustExe $expectedRustExe -ExpectedRustArgs $expectedRustArguments -ExpectedPythonw $pythonw -ExpectedLauncher $launcher -ExpectedWorker $worker -ExpectedRepoRoot $repo)
  rejectWrongFlagCase = [bool](Test-RecoveryActionOwned -ActExecute $pythonw -ActArguments ('-x utf8 -b "{0}" --한도 14400 "{1}" 예약' -f $launcher, $worker) -ExpectedRustExe $expectedRustExe -ExpectedRustArgs $expectedRustArguments -ExpectedPythonw $pythonw -ExpectedLauncher $launcher -ExpectedWorker $worker -ExpectedRepoRoot $repo)
  rejectWrongRustExe = [bool](Test-RecoveryActionOwned -ActExecute 'C:\\evil\\synk-hidden-run.exe' -ActArguments $expectedRustArguments -ExpectedRustExe $expectedRustExe -ExpectedRustArgs $expectedRustArguments -ExpectedPythonw $pythonw -ExpectedLauncher $launcher -ExpectedWorker $worker -ExpectedRepoRoot $repo)
  rejectExtraArg = [bool](Test-RecoveryActionOwned -ActExecute $expectedRustExe -ActArguments ('--한도 14400 "{0}" 예약 --extra' -f $worker) -ExpectedRustExe $expectedRustExe -ExpectedRustArgs $expectedRustArguments -ExpectedPythonw $pythonw -ExpectedLauncher $launcher -ExpectedWorker $worker -ExpectedRepoRoot $repo)
}
Write-Output ('@@JSON@@' + ($out | ConvertTo-Json -Compress))
`;
  const r1 = runPsEncoded('powershell.exe', psOwned);
  assert.equal(r1.status, 0, `${r1.stdout}\n${r1.stderr}`);
  const res1 = JSON.parse(r1.stdout.split(/\r?\n/).find((l) => l.startsWith('@@JSON@@')).slice('@@JSON@@'.length));
  assert.deepEqual(res1, {
    mode: 'python',
    rustArgsPresent: true,
    rustRollbackOwned: true,
    rustStructuralTaskOwned: true,
    rejectSystemSid: false,
    rejectWhereNode: false,
    legacyCaseOwned: true,
    rejectWrongFlagCase: false,
    rejectWrongRustExe: false,
    rejectExtraArg: false,
  });

  // 2) GB4: 기본 node 없고 PATH 전용 node만 있을 때 dry-run이 --노드 "<customNode>" 포함
  const psPathNode = `
function global:Invoke-MockGetCommand {
  param([string]$Name, [string]$CommandType, [switch]$All, [string]$ErrorAction)
  if ($Name -ieq 'node.exe') { return [pscustomobject]@{ Source = ${psQuote(customNode)} } }
  Microsoft.PowerShell.Core\\Get-Command @PSBoundParameters
}
function global:Invoke-MockTestPath {
  param([string]$LiteralPath, [string]$PathType)
  if ($LiteralPath -ieq 'C:\\Program Files\\nodejs\\node.exe') { return $false }
  Microsoft.PowerShell.Management\\Test-Path @PSBoundParameters
}
Set-Alias -Name 'Get-Command' -Value 'Invoke-MockGetCommand' -Scope Global -Force
Set-Alias -Name 'Test-Path' -Value 'Invoke-MockTestPath' -Scope Global -Force
& ${psQuote(scriptFull)} -DryRun
`;
  const r2 = runPsEncoded('powershell.exe', psPathNode, { ...process.env, LOCALAPPDATA: localApp, SYNK_HIDDEN_RUN_LEGACY: '0' });
  assert.equal(r2.status, 0, `${r2.stdout}\n${r2.stderr}`);
  assert.ok(r2.stdout.includes(rustExe), r2.stdout);
  assert.ok(r2.stdout.includes(`--노드 "${customNode}"`), r2.stdout);
});

test('회귀 r2 P1 5건(GA1·GA2·GA3·GA7·GA8): WorkingDirectory 기준 해석 · 디렉터리 거절 · 미존재 --노드 거절 · 동반 python.exe · 숨김실행.py Node 확인', (t) => {
  if (process.platform !== 'win32') { t.skip('Windows 전용'); return; }
  const dir = mkTmp(t, 'synk-r2-p1-');

  // 1) GA1/Q7: 이관.js가 예약의 WorkingDirectory 기준으로 상대 --뿌리 해석(process.cwd 무관)
  const fakeExe = path.join(dir, 'synk-hidden-run.exe');
  const workA = path.join(dir, 'work-a');
  const workB = path.join(dir, 'work-b');
  const subTests = path.join(workA, 'tests');
  const runner = path.join(workA, '실행.js');
  fs.mkdirSync(subTests, { recursive: true });
  fs.mkdirSync(workB, { recursive: true });
  fs.writeFileSync(fakeExe, 'exe');
  fs.writeFileSync(runner, '// runner');
  const relCmd = `"${fakeExe}" --뿌리 "tests" "${runner}" origin-build-shift`;
  assert.equal(claudeMigrate.actionRunsTask({ command: relCmd, workingDirectory: workA }, 'origin-build-shift'), true);
  assert.equal(claudeMigrate.actionRunsTask({ command: relCmd, workingDirectory: workB }, 'origin-build-shift'), false);
  assert.equal(claudeMigrate.actionRunsTask({ command: relCmd, workingDirectory: '' }, 'origin-build-shift'), false);
  const chkOk = claudeMigrate.checkScheduledTasks({
    tasks: [{ id: 'origin-build-shift', taskName: 'SYNK 클로드예약 origin-build-shift' }],
    list: [{ name: 'SYNK 클로드예약 origin-build-shift', state: 'Ready', actions: [{ command: relCmd, workingDirectory: workA }] }],
  });
  assert.equal(chkOk.missing.length, 0);

  // 2) GA8/Q6: ci빨간불 · 공모멈춤감시가 실행기/스크립트/런처 자리에 디렉터리가 있으면 거절
  const fakeDir = path.join(dir, 'as-dir');
  fs.mkdirSync(fakeDir, { recursive: true });
  let spawned = 0;
  const fakeSpawn = () => { spawned++; return { status: 0, stdout: 'Ready', stderr: '' }; };
  assert.equal(ciRed.예약등록실행(true, { 명령: { 모드: 'rust', 실행: fakeDir, 스크립트: runner, 런처: fakeExe, 인자: '', 공용: dir, ps: 'ok' }, 실행기호출: fakeSpawn }), 1);
  assert.equal(ciRed.예약등록실행(true, { 명령: { 모드: 'rust', 실행: fakeExe, 스크립트: fakeDir, 런처: fakeExe, 인자: '', 공용: dir, ps: 'ok' }, 실행기호출: fakeSpawn }), 1);
  assert.equal(ciRed.예약등록실행(true, { 명령: { 모드: 'python', 실행: fakeExe, 스크립트: runner, 런처: fakeDir, 인자: '', 공용: dir, ps: 'ok' }, 실행기호출: fakeSpawn }), 1);
  assert.equal(contestStall.예약등록(true, { 명령: { 모드: 'rust', 실행: fakeDir, 스크립트: runner, 런처: fakeExe, 인자: '', 자리: dir, 시작글: '2026-12-09 00:05', ps: 'ok' }, 실행기호출: fakeSpawn }), 1);
  assert.equal(contestStall.예약등록(true, { 명령: { 모드: 'rust', 실행: fakeExe, 스크립트: fakeDir, 런처: fakeExe, 인자: '', 자리: dir, 시작글: '2026-12-09 00:05', ps: 'ok' }, 실행기호출: fakeSpawn }), 1);
  assert.equal(contestStall.예약등록(true, { 명령: { 모드: 'python', 실행: fakeExe, 스크립트: runner, 런처: fakeDir, 인자: '', 자리: dir, 시작글: '2026-12-09 00:05', ps: 'ok' }, 실행기호출: fakeSpawn }), 1);
  assert.equal(spawned, 0);

  // 3) GA7/Q3: 영업자동화/예약설치.ps1이 미존재 --노드 경로 거절 · 실존 --노드 허용
  const iso = createIsolatedOpsEnv(t);
  const existingNode = path.join(dir, 'real-node', 'node.exe');
  fs.mkdirSync(path.dirname(existingNode), { recursive: true });
  fs.writeFileSync(existingNode, 'node');
  const salesScript = path.join(REPO, 'tools', '영업자동화', '예약설치.ps1');
  const opsCli = path.join(iso.ops, 'tools', '영업자동화', 'cli.mjs');
  for (const [nodeArg, expectOk] of [
    ['Z:\\no-node-install\\node.exe', false],
    [existingNode, true],
  ]) {
    const psSales = `
$cur = [Security.Principal.WindowsIdentity]::GetCurrent().Name
function global:Invoke-MockGetTask {
  param([string]$TaskPath, [string]$TaskName, [string]$ErrorAction)
  return [pscustomobject]@{
    TaskName = $TaskName
    Description = '[synk-managed: sales-followup v1]'
    Author = $cur
    Principal = [pscustomobject]@{ UserId = $cur }
    Actions = @([pscustomobject]@{
      Execute = ${psQuote(iso.rustExe)}
      Arguments = ('--노드 "{0}" --한도 1500 "{1}" 동기화 --실행' -f ${psQuote(nodeArg)}, ${psQuote(opsCli)})
      WorkingDirectory = ${psQuote(iso.ops)}
    })
  }
}
Set-Alias -Name 'Get-ScheduledTask' -Value 'Invoke-MockGetTask' -Scope Global -Force
& ${psQuote(salesScript)}
`;
    const rSales = runPsEncoded('powershell.exe', psSales, { ...process.env, LOCALAPPDATA: iso.localAppData, SYNK_HIDDEN_RUN_LEGACY: '0' });
    if (expectOk) assert.equal(rSales.status, 0, `${rSales.stdout}\n${rSales.stderr}`);
    else assert.notEqual(rSales.status, 0, `미존재 --노드가 통과하면 안 됨:\n${rSales.stdout}`);
  }

  // 4) GA2/Q2: 돈장부예약/install-task.ps1 폴백 시 동반 python.exe 없는 pythonw.exe이면 등록 전 중단
  const orphanDir = path.join(dir, 'pyw-only');
  const consoleDir = path.join(dir, 'py-only');
  fs.mkdirSync(orphanDir, { recursive: true });
  fs.mkdirSync(consoleDir, { recursive: true });
  const orphanPyw = path.join(orphanDir, 'pythonw.exe');
  const separatePy = path.join(consoleDir, 'python.exe');
  fs.writeFileSync(orphanPyw, 'pyw');
  fs.writeFileSync(separatePy, 'py');
  const cardScript = path.join(REPO, 'tools', '돈장부예약', 'install-task.ps1');
  const psCard = `
function global:Invoke-MockGetTask { return $null }
function global:Invoke-MockGetCommand {
  param([string]$Name, [string]$CommandType, [switch]$All, [string]$ErrorAction)
  if ($Name -ieq 'pythonw.exe') { return [pscustomobject]@{ Source = ${psQuote(orphanPyw)} } }
  if ($Name -ieq 'python.exe') { return [pscustomobject]@{ Source = ${psQuote(separatePy)} } }
  Microsoft.PowerShell.Core\\Get-Command @PSBoundParameters
}
Set-Alias -Name 'Get-ScheduledTask' -Value 'Invoke-MockGetTask' -Scope Global -Force
Set-Alias -Name 'Get-Command' -Value 'Invoke-MockGetCommand' -Scope Global -Force
& ${psQuote(cardScript)}
`;
  const rCard = runPsEncoded('powershell.exe', psCard, { ...process.env, LOCALAPPDATA: iso.localAppData, SYNK_HIDDEN_RUN_LEGACY: '1' });
  assert.notEqual(rCard.status, 0, `동반 python.exe 없는 pythonw 폴백이 통과하면 안 됨:\n${rCard.stdout}`);
  assert.match(rCard.stderr + rCard.stdout, /companion python\.exe/i);

  // 5) GA3: 운영사본/예약옮기기.ps1 -Apply에서 숨김실행.py 고정 Node가 없으면 사전 중단(무변경)
  const probePwsh = spawnSync('pwsh.exe', ['-NoProfile', '-Command', '1'], { windowsHide: true });
  if (probePwsh.error?.code !== 'ENOENT') {
    const opsScript = path.join(REPO, 'tools', '운영사본', '예약옮기기.ps1');
    const psOps = `
function global:Invoke-MockGit { $global:LASTEXITCODE = 0; ${psQuote(iso.commonGit)} }
Set-Alias -Name 'git' -Value 'Invoke-MockGit' -Scope Global -Force
function global:Invoke-MockGetTask { return $null }
function global:Invoke-MockTestPath {
  param([string]$LiteralPath, [string]$PathType)
  if ($LiteralPath -ieq 'C:\\Program Files\\nodejs\\node.exe') { return $false }
  Microsoft.PowerShell.Management\\Test-Path @PSBoundParameters
}
Set-Alias -Name 'Get-ScheduledTask' -Value 'Invoke-MockGetTask' -Scope Global -Force
Set-Alias -Name 'Test-Path' -Value 'Invoke-MockTestPath' -Scope Global -Force
& ${psQuote(opsScript)} -Apply
`;
    const rOps = runPsEncoded('pwsh.exe', psOps, { ...process.env, LOCALAPPDATA: iso.localAppData, SYNK_HIDDEN_RUN_LEGACY: '0' });
    assert.notEqual(rOps.status, 0, `고정 Node 부재 시 -Apply가 통과하면 안 됨:\n${rOps.stdout}`);
    assert.match(rOps.stderr + rOps.stdout, /Node가 없다|아무것도 바꾸지 않았다/);
  }
});
