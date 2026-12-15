// SYNK Shield 1단계 코어 시험(설계 6.1절). N-API 실바이너리 + CLI + JS 폴백 세 경로로 돌린다.
// node --test tests/synk-shield-core.test.mjs  (먼저 node tools/check-shield-gates.mjs 또는 cargo build --release로 native/를 채운다)
// - 관문은 SYNK_SHIELD_NATIVE_DIR(스테이징 폴더)를 넘겨 갓 빌드한 바이너리로 돌린다.
// - Windows에서 네이티브 바이너리가 없으면 건너뛰지 않고 실패한다(SYNK_SHIELD_ALLOW_FALLBACK_TEST=1일 때만 폴백 시험만 돈다).
//   네이티브 시험은 조건부로 등록하므로 어떤 환경에서도 skipped는 0이다.
// - 기본 실행은 OS 클립보드를 덮어쓰지 않는다. 실제 클립보드 시험은 SYNK_SHIELD_LIVE_CLIPBOARD_TEST=1일 때만 추가로 등록한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHIELD = path.join(ROOT, 'experiences', 'synk-shield');
const NATIVE_DIR = process.env.SYNK_SHIELD_NATIVE_DIR ? path.resolve(process.env.SYNK_SHIELD_NATIVE_DIR) : path.join(SHIELD, 'native');
const NODE_PATH = path.join(NATIVE_DIR, 'shield-win-x64.node');
const SHA_PATH = path.join(NATIVE_DIR, 'shield-win-x64.sha256');
const WIN = process.platform === 'win32';
const CLI = WIN ? [path.join(NATIVE_DIR, 'synk-shield-cli.exe'), ...(process.env.SYNK_SHIELD_NATIVE_DIR ? [] : [path.join(SHIELD, 'target', 'release', 'synk-shield-cli.exe')])].find(p => fs.existsSync(p)) : null;
const HAVE_NATIVE = WIN && fs.existsSync(NODE_PATH);
const ALLOW_FALLBACK = process.env.SYNK_SHIELD_ALLOW_FALLBACK_TEST === '1';
const LIVE_CLIPBOARD = process.env.SYNK_SHIELD_LIVE_CLIPBOARD_TEST === '1';
/* 네이티브 시험은 바이너리가 있을 때만 등록한다(건너뜀 0) */
const nativeTest = HAVE_NATIVE ? test : () => {};
const nativeCliTest = HAVE_NATIVE && CLI ? test : () => {};
const cliTest = WIN && CLI ? test : () => {};

test('Windows 기본 실행에는 네이티브 .node · .sha256 · CLI가 있어야 한다(없으면 건너뛰지 않고 실패)', () => {
  if (!WIN || ALLOW_FALLBACK) return;
  assert.ok(fs.existsSync(NODE_PATH), `네이티브 바이너리 없음: ${NODE_PATH}`);
  assert.ok(fs.existsSync(SHA_PATH), `해시 핀 없음: ${SHA_PATH}`);
  assert.ok(CLI, 'synk-shield-cli.exe 없음');
});

// 애드온은 이 프로세스 안에서 실행되는 코드다. 불러오기 전에 해시 핀과 실제 바이너리가 같은지 먼저 본다(불일치 · 핀 없음이면 불러오지 않고 멈춘다)
if (HAVE_NATIVE) {
  const pin = fs.existsSync(SHA_PATH) ? fs.readFileSync(SHA_PATH, 'utf8').trim().split(/\s+/)[0] : '(없음)';
  const actual = crypto.createHash('sha256').update(fs.readFileSync(NODE_PATH)).digest('hex');
  assert.equal(actual, pin, `네이티브 애드온 해시가 핀과 다름: ${NODE_PATH}`);
}
const addon = HAVE_NATIVE ? require(NODE_PATH) : null;
const run = req => JSON.parse(addon.run(JSON.stringify(req)));
const runPii = req => addon.runPiiAsync(JSON.stringify(req)).then(JSON.parse);
const runScan = req => addon.runScanAsync(JSON.stringify(req)).then(JSON.parse);
const runCli = (args, { input } = {}) => {
  const r = spawnSync(CLI, args, { input, encoding: 'utf8', timeout: 120_000, windowsHide: true });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};
// CLI 호출은 정상 요청이면 종료 코드 0이어야 한다(CLI는 응답 ok === true일 때만 0으로 끝난다)
const cliJson = req => {
  const r = runCli(['run', '--json-file', writeTmpJson(req)]);
  assert.equal(r.status, 0, `CLI ${req.op} 종료 코드 ${r.status}: ${String(r.stdout).slice(0, 300)} ${String(r.stderr).slice(0, 300)}`);
  return JSON.parse(r.stdout);
};
// anonymize 응답의 ok 표지는 JS 정본(solio-mentor-model) 결과에 없으므로 패리티 비교에서 뺀다
const withoutOk = ({ ok, ...rest }) => rest;
/* 렌더러 · 바깥으로 나가는 값의 모든 문자열(키 포함, 깊이 무관)을 훑어 로컬 경로가 하나도 없는지 본다.
   슬래시 방향 · 대소문자 · 겹친 역슬래시(JSON 이스케이프) · 장경로 접두를 정규화하므로 JSON.stringify 대조처럼 이스케이프 때문에 놓치지 않는다 */
function assertNoPathLeak(value, secrets, label) {
  const norm = s => String(s).replace(/\//g, '\\').replace(/\\+/g, '\\').toLowerCase();
  // 끝에 \를 붙여 경계를 둔다(…\t12가 …\t123에 걸리지 않게). 값 쪽도 끝에 \를 붙여 경로 자체로 끝나는 문자열도 잡는다
  const needles = secrets.filter(Boolean).map(s => `${norm(path.resolve(s)).replace(/\\$/, '')}\\`);
  const seen = new Set();
  let strings = 0;
  const walk = (v, at) => {
    if (typeof v === 'string') {
      strings++;
      const n = `${norm(v)}\\`;
      for (const k of needles) assert.ok(!n.includes(k), `${label}: ${at}에 로컬 경로 노출 (${v.slice(0, 200)})`);
      return;
    }
    if (!v || typeof v !== 'object' || seen.has(v)) return;
    seen.add(v);
    for (const [k, x] of Object.entries(v)) { walk(k, `${at}[키 ${k}]`); walk(x, `${at}.${k}`); }
  };
  walk(value, label);
  return strings;
}
const fallback = await import(pathToFileURL(path.join(SHIELD, 'js', 'shield-pii-fallback.mjs')));
const gates = await import(pathToFileURL(path.join(ROOT, 'tools', 'check-shield-gates.mjs')));
const model = await import(pathToFileURL(path.join(ROOT, 'desktop', 'renderer', 'solio-mentor-model.mjs')));
const bridgeMod = require(path.join(SHIELD, 'js', 'shield-bridge.cjs'));
const updaterMod = require(path.join(SHIELD, 'js', 'shield-updater.cjs'));

// 임시 폴더: C:(os.tmpdir)와 D:(작업본 target 아래, git 무시) 두 볼륨
// 작업본이 %TEMP%와 같은 드라이브(C: 하나뿐인 기기)면 쓰기 가능한 다른 고정 드라이브를 찾고, 없으면 같은 볼륨으로 돈다(CROSS_VOLUME=false).
const volRoot = p => path.parse(path.resolve(p)).root.toLowerCase();
const TMP_C = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-shield-test-'));
fs.mkdirSync(path.join(SHIELD, 'target'), { recursive: true });
let otherVolumeBase = null;
function pickOtherVolumeBase() {
  const shieldTarget = path.join(SHIELD, 'target');
  if (!WIN || volRoot(shieldTarget) !== volRoot(TMP_C)) return shieldTarget;
  for (const letter of 'DEFGHIJKLMNOPQRSTUVWXYZ') {
    const root = `${letter}:\\`;
    if (root.toLowerCase() === volRoot(TMP_C)) continue;
    try {
      if (!fs.statSync(root).isDirectory()) continue;
      const base = path.join(root, '.synk-shield-test');
      fs.mkdirSync(base, { recursive: true });
      fs.accessSync(base, fs.constants.W_OK);
      otherVolumeBase = base;
      return base;
    } catch { /* 빈 이동식 드라이브 · 쓰기 금지 드라이브는 넘어간다 */ }
  }
  return shieldTarget;
}
const TMP_D = fs.mkdtempSync(path.join(pickOtherVolumeBase(), 'test-tmp-'));
const CROSS_VOLUME = volRoot(TMP_D) !== volRoot(TMP_C);
if (WIN && !CROSS_VOLUME) console.log(`# 단일 볼륨 기기: 타 볼륨 격리 시험을 같은 볼륨(${volRoot(TMP_C)})으로 돈다`);
let seq = 0;
const tmp = (base = TMP_C) => { const d = path.join(base, `t${++seq}`); fs.mkdirSync(d, { recursive: true }); return d; };
function writeTmpJson(obj) { const p = path.join(TMP_C, `req-${++seq}.json`); fs.writeFileSync(p, JSON.stringify(obj)); return p; }
test.after(() => {
  for (const d of [TMP_C, TMP_D]) fs.rmSync(d, { recursive: true, force: true });
  if (otherVolumeBase) try { fs.rmdirSync(otherVolumeBase); } catch { /* 다른 실행이 쓰는 중이면 남긴다 */ }
});

// pwsh → Node → Windows PowerShell 5.1 순서일 때 7의 모듈 경로가 남으면 Get-Acl을 불러오지 못한다.
// 호출한 셸과 다른 자식은 그대로 두고 powershell.exe가 자신의 기본 모듈 경로를 구성하게 한다.
const windowsPowerShellEnv = () => Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/^PSModulePath$/i.test(name))
);
const ps = (cmd, input) => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { env: windowsPowerShellEnv(), encoding: 'utf8', windowsHide: true, ...(input === undefined ? {} : { input }) }).trim();
/* 사용자 클립보드 원문은 명령줄에 싣지 않는다(명령줄은 다른 프로세스 · 감사 기록에 남는다). 표준 입출력으로만, 인코딩 · 앞뒤 빈칸이 바뀌지 않게 base64로 주고받는다 */
const PS_STDIN_TEXT = '$t = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()))';
const PS_STDOUT_TEXT = '[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes([string]$t))';
const psText = { send: t => Buffer.from(String(t), 'utf16le').toString('base64'), read: s => Buffer.from(s, 'base64').toString('utf16le') };
const sddlOf = p => ps(`(Get-Acl -LiteralPath '${p.replace(/'/g, "''")}').Sddl`);
const daclPart = s => (s.match(/D:.*$/) || [''])[0];

// EICAR: 저장소 · 바이너리에 원문을 두지 않고 시험 때 메모리에서만 조립한다
const eicar = () => Buffer.from([0x58, 0x35, 0x4f, 0x21, 0x50, 0x25, 0x40, 0x41, 0x50, 0x5b, 0x34, 0x5c, 0x50, 0x5a, 0x58, 0x35, 0x34, 0x28, 0x50, 0x5e, 0x29, 0x37, 0x43, 0x43, 0x29, 0x37, 0x7d, 0x24])
  .toString('latin1') + ['EICAR', 'STANDARD', 'ANTIVIRUS', 'TEST', 'FILE!$H+H*'].join('-');

// ───────────── 1. 시그니처 엔진 ─────────────
nativeTest('EICAR 메모리 런타임 조립을 N-API와 CLI 모두 100% 탐지', () => {
  const b64 = Buffer.from(eicar(), 'latin1').toString('base64');
  assert.equal(eicar().length, 68);
  const r = run({ op: 'scan-buffer', dataB64: b64, name: 'eicar.com' });
  assert.equal(r.status, 'danger');
  assert.equal(r.rules[0].rule, 'SYNK_EICAR_Test_File');
  // 조각으로 나눠 보내도 메모리에서 이어 붙여 탐지
  const half = Buffer.from(eicar(), 'latin1');
  const parts = [half.subarray(0, 30), half.subarray(30)].map(x => x.toString('base64'));
  assert.equal(run({ op: 'scan-buffer', parts, name: 'x' }).status, 'danger');
  const c = cliJson({ op: 'scan-buffer', dataB64: b64, name: 'eicar.com' });
  assert.equal(c.status, 'danger');
});

function benignPe(i) {
  const b = Buffer.alloc(4096 + i * 13);
  b.write('MZ', 0, 'latin1'); b.writeUInt32LE(0x80, 0x3c); b.write('PE\0\0', 0x80, 'latin1'); b.writeUInt16LE(0x8664, 0x84);
  b.write('This program cannot be run in DOS mode.', 0x40, 'latin1');
  const words = ['KERNEL32.dll', 'GetProcAddress', 'LoadLibraryW', 'CreateFileW', 'ReadFile', 'WriteFile', 'CloseHandle', 'user32.dll', 'MessageBoxW', 'Copyright SYNK', `build-${i}`, 'VS_VERSION_INFO', 'ProductName', 'FileDescription'];
  let at = 0x200;
  for (let k = 0; k < 40; k++) { const w = words[(k * 7 + i) % words.length]; b.write(w, at, 'latin1'); at += w.length + 3; }
  for (let k = at; k < b.length; k++) b[k] = (k * 31 + i * 17) & 0xff;
  return b;
}
const BENIGN_SCRIPTS = [
  ['ps1', i => `# 백업 스크립트 ${i}\nGet-ChildItem -Path $env:USERPROFILE\\Documents -Recurse | Where-Object { $_.Length -gt 1MB } | Select-Object FullName, Length\nWrite-Host "done ${i}"\n`],
  ['bat', i => `@echo off\r\nrem 정리 ${i}\r\nrobocopy C:\\Work D:\\Backup /MIR /R:1 /W:1\r\necho finished ${i}\r\n`],
  ['cmd', i => `@echo off\r\ncd /d %~dp0\r\nnpm install && npm run build\r\necho build ${i}\r\n`],
  ['js', i => `// 도구 ${i}\nconst fs = require('fs');\nconst list = fs.readdirSync('.');\nconsole.log(list.length, ${i});\nmodule.exports = { list };\n`],
  ['vbs', i => `' 알림 ${i}\nDim msg\nmsg = "작업 ${i} 완료"\nWScript.Echo msg\n`],
];

nativeTest('고정 정상 표본 200개(합성 PE 100 + 스크립트 100) + 솔리오 데스크톱 소스 오탐 0', () => {
  const dir = tmp();
  for (let i = 0; i < 100; i++) fs.writeFileSync(path.join(dir, `app${i}.exe`), benignPe(i));
  for (let i = 0; i < 100; i++) { const [ext, f] = BENIGN_SCRIPTS[i % BENIGN_SCRIPTS.length]; fs.writeFileSync(path.join(dir, `s${i}.${ext}`), f(i)); }
  const r = run({ op: 'scan-path', path: dir });
  assert.equal(r.ok, true);
  assert.equal(r.summary.scanned, 200);
  assert.equal(r.summary.danger + r.summary.caution, 0, JSON.stringify(r.items.filter(x => x.status !== 'ok').slice(0, 3)));
  for (const sub of ['src', 'renderer']) {
    const s = run({ op: 'scan-path', path: path.join(ROOT, 'desktop', sub), allFiles: true, maxFiles: 5000 });
    assert.equal(s.ok, true);
    assert.equal(s.summary.danger + s.summary.caution, 0, `desktop/${sub}: ` + JSON.stringify(s.items.filter(x => x.status === 'danger' || x.status === 'caution').map(x => [x.name, x.rules]).slice(0, 5)));
  }
});

nativeTest('새 규칙 컴파일 실패 시 기존 규칙 유지(BUNDLE_COMPILE_FAILED), 성공 시에만 교체', () => {
  const before = run({ op: 'version' });
  const bad = run({ op: 'rules-set', text: 'rule Broken { strings: $a = "x" condition: $missing }' });
  assert.equal(bad.ok, false);
  assert.equal(bad.error, 'BUNDLE_COMPILE_FAILED');
  assert.equal(run({ op: 'version' }).rulesSha256, before.rulesSha256);
  const good = run({ op: 'rules-set', text: 'rule SYNK_TEST_MARKER { meta: severity = "danger" strings: $m = "SYNK-SHIELD-TEST-MARKER-7F3A" condition: $m }' });
  assert.equal(good.ok, true);
  assert.equal(good.rules, before.rules + 1);
  assert.equal(run({ op: 'scan-buffer', dataB64: Buffer.from('xx SYNK-SHIELD-TEST-MARKER-7F3A yy').toString('base64') }).status, 'danger');
  run({ op: 'rules-reset' });
  assert.equal(run({ op: 'version' }).rulesSha256, before.rulesSha256);
});

// ───────────── 2. 압축 · 대용량 · 경로 ─────────────
function zip(entries) {
  const locals = [], centrals = [];
  let off = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name);
    const raw = e.data;
    const comp = e.method === 8 ? zlib.deflateRawSync(raw) : raw;
    const crc = zlib.crc32 ? zlib.crc32(raw) : 0;
    const usize = e.fakeSize ?? raw.length;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(e.flags || 0, 6); lh.writeUInt16LE(e.method || 0, 8);
    lh.writeUInt32LE(crc >>> 0, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(usize, 22); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(e.flags || 0, 8); ch.writeUInt16LE(e.method || 0, 10);
    ch.writeUInt32LE(crc >>> 0, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(usize, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, name, comp);
    centrals.push(ch, name);
    off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

nativeTest('ZIP_BOMB_SUSPECT와 ARCHIVE_LIMIT 분리, 암호 압축은 확인하지 못함, 압축 안 규칙 검사', () => {
  const scanZip = buf => run({ op: 'scan-buffer', dataB64: buf.toString('base64'), name: 'a.zip' });
  const bomb = zip([{ name: 'zeros.bin', data: Buffer.alloc(20 * 1024 * 1024), method: 8 }]);
  const rb = scanZip(bomb);
  assert.equal(rb.code, 'ZIP_BOMB_SUSPECT');
  assert.equal(rb.status, 'caution');
  // 적힌 크기를 속인 폭탄(실제로 더 풀림)
  const liar = zip([{ name: 'liar.bin', data: Buffer.alloc(2 * 1024 * 1024, 7), method: 8, fakeSize: 1000 }]);
  assert.equal(scanZip(liar).code, 'ZIP_BOMB_SUSPECT');
  // 중첩 3단 → ARCHIVE_LIMIT(확인하지 못함)
  let inner = zip([{ name: 'leaf.txt', data: Buffer.from('hello') }]);
  for (let i = 0; i < 3; i++) inner = zip([{ name: `n${i}.zip`, data: inner }]);
  const rn = scanZip(inner);
  assert.equal(rn.code, 'ARCHIVE_LIMIT');
  assert.equal(rn.status, 'unknown');
  // 누적 64 MiB 초과(압축비는 낮아 폭탄은 아님) → ARCHIVE_LIMIT
  const hexText = Buffer.from(crypto.randomBytes(12 * 1024 * 1024).toString('hex'));
  const mid = path.join(tmp(), 'mid.zip');
  fs.writeFileSync(mid, zip([0, 1, 2].map(i => ({ name: `h${i}.txt`, data: hexText, method: 8 }))));
  assert.ok(fs.statSync(mid).size < 64 * 1024 * 1024);
  const rmid = run({ op: 'scan-path', path: mid });
  assert.equal(rmid.items[0].code, 'ARCHIVE_LIMIT');
  assert.equal(rmid.items[0].status, 'unknown');
  // 암호 걸린 항목
  assert.equal(scanZip(zip([{ name: 'secret.txt', data: Buffer.from('x'), flags: 1 }])).status, 'unknown');
  // 압축 안 내용도 규칙 검사(시험 표식 규칙)
  run({ op: 'rules-set', text: 'rule SYNK_TEST_ZIP_MARKER { meta: severity = "danger" strings: $m = "SYNK-ZIP-INNER-MARKER-91" condition: $m }' });
  const rz = scanZip(zip([{ name: 'a/b.txt', data: Buffer.from('xx SYNK-ZIP-INNER-MARKER-91'), method: 8 }]));
  assert.equal(rz.status, 'danger');
  assert.equal(rz.rules[0].inner, 'a/b.txt');
  run({ op: 'rules-reset' });
});

nativeTest('64 MiB 초과는 부분 검사(SIZE_LIMIT) + mtimeNs · 중간 청크 해시 식별자, 바뀌면 FILE_CHANGED', () => {
  const dir = tmp(TMP_D);
  const f = path.join(dir, 'huge.exe');
  fs.writeFileSync(f, Buffer.alloc(1024, 1));
  fs.truncateSync(f, 65 * 1024 * 1024 + 123);
  const r = run({ op: 'scan-path', path: f });
  const it = r.items[0];
  assert.equal(it.code, 'SIZE_LIMIT');
  assert.equal(it.status, 'unknown');
  for (const k of ['headSha256', 'mid25Sha256', 'mid50Sha256', 'mid75Sha256', 'tailSha256', 'mtimeNs']) assert.ok(it.identity[k], k);
  const fd = fs.openSync(f, 'r+');
  fs.writeSync(fd, Buffer.from([9]), 0, 1, Math.floor((65 * 1024 * 1024 + 123) / 100 * 50) + 10);
  fs.closeSync(fd);
  const vroot = tmp();
  const q = run({ op: 'quarantine', vaultRoot: vroot, member: 'mt', compartment: 'c1', path: f, expectIdentity: it.identity });
  assert.equal(q.error, 'FILE_CHANGED');
  assert.ok(fs.existsSync(f));
});

nativeTest('전 조상 정션 · UNC · 장치 · 예약 이름은 UNSAFE_PATH, 하위 정션은 건너뛰어 확인하지 못함', () => {
  const base = tmp();
  const real = path.join(base, 'real'); fs.mkdirSync(real);
  fs.writeFileSync(path.join(real, 'a.ps1'), 'Write-Host hi');
  const j = path.join(base, 'junction');
  execFileSync('cmd.exe', ['/d', '/c', 'mklink', '/J', j, real], { windowsHide: true });
  assert.equal(run({ op: 'scan-path', path: j }).error, 'UNSAFE_PATH');
  assert.equal(run({ op: 'scan-path', path: path.join(j, 'a.ps1') }).error, 'UNSAFE_PATH', '조상 구성 요소가 정션');
  for (const p of ['\\\\server\\share\\x.exe', '\\\\?\\UNC\\server\\share', '\\\\.\\PhysicalDrive0', path.join(base, 'NUL'), path.join(base, 'con.txt'), `${path.join(real, 'a.ps1')}:Zone.Identifier`]) {
    assert.equal(run({ op: 'scan-path', path: p }).error, 'UNSAFE_PATH', p);
  }
  // 폴더 재귀 중 하위 정션(pnpm node_modules 꼴)
  const proj = path.join(base, 'proj'); fs.mkdirSync(path.join(proj, 'node_modules'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'run.cmd'), '@echo hi');
  execFileSync('cmd.exe', ['/d', '/c', 'mklink', '/J', path.join(proj, 'node_modules', 'linked'), real], { windowsHide: true });
  const r = run({ op: 'scan-path', path: proj });
  assert.equal(r.ok, true);
  assert.equal(r.summary.skippedLinks, 1);
  assert.ok(r.items.some(x => x.code === 'REPARSE_SKIPPED' && x.status === 'unknown'));
  assert.ok(!r.items.some(x => x.name === 'a.ps1'), '정션 안으로 들어가지 않는다');
});

function holdExclusive(file, ms, share = 'None') {
  const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `$f=[IO.File]::Open('${file.replace(/'/g, "''")}','Open','Read','${share}'); [Console]::Out.WriteLine('locked'); Start-Sleep -Milliseconds ${ms}; $f.Close()`], { env: windowsPowerShellEnv(), windowsHide: true });
  p.done = new Promise(res => p.on('exit', res));
  return new Promise((res, rej) => { p.stdout.on('data', d => { if (String(d).includes('locked')) res(p); }); p.on('error', rej); });
}

nativeTest('공유 위반 백오프 재시도 성공 / 끝내 잠기면 ACCESS_UNAVAILABLE / 클라우드 자리표시는 0회 열기', async () => {
  const dir = tmp();
  const f = path.join(dir, 'setup.exe'); fs.writeFileSync(f, benignPe(1));
  let p = await holdExclusive(f, 900);
  let t0 = Date.now();
  let r = await runScan({ op: 'scan-path', path: f, backoffMs: [500, 1000, 2000] });
  assert.equal(r.items[0].status, 'ok');
  assert.ok(Date.now() - t0 >= 400, '백오프로 기다렸다');
  await p.done;
  p = await holdExclusive(f, 4000);
  r = await runScan({ op: 'scan-path', path: f, backoffMs: [50, 50] });
  assert.equal(r.items[0].code, 'ACCESS_UNAVAILABLE');
  // 자리표시(OFFLINE) 속성: 배타 잠금 중에도 열지 않으므로 공유 위반이 아니라 자리표시로 즉시 분류된다
  const ph = path.join(dir, 'cloud.exe'); fs.writeFileSync(ph, benignPe(2));
  execFileSync('attrib.exe', ['+O', ph], { windowsHide: true });
  const p2 = await holdExclusive(ph, 3000);
  t0 = Date.now();
  r = await runScan({ op: 'scan-path', path: ph, backoffMs: [2000, 2000] });
  assert.equal(r.items[0].code, 'ONEDRIVE_PLACEHOLDER');
  assert.ok(Date.now() - t0 < 1500);
  const folder = await runScan({ op: 'scan-path', path: dir, backoffMs: [2000] });
  assert.ok(folder.items.some(x => x.name === 'cloud.exe' && x.code === 'ONEDRIVE_PLACEHOLDER'));
  p.kill(); p2.kill();
});

// ───────────── 3. 격리 금고 ─────────────
function makeVictim(dir, name = 'report.exe', content = 'SYNK vault sample ' + crypto.randomBytes(8).toString('hex')) {
  const f = path.join(dir, name);
  fs.writeFileSync(f, content);
  fs.writeFileSync(`${f}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=https://example.com/report.exe\r\n');
  fs.writeFileSync(`${f}:synk.extra`, crypto.randomBytes(100 * 1024));
  execFileSync('icacls.exe', [f, '/grant', '*S-1-5-19:(R)'], { windowsHide: true });
  return { f, content, sddl: sddlOf(f), zone: fs.readFileSync(`${f}:Zone.Identifier`), extra: fs.readFileSync(`${f}:synk.extra`) };
}

nativeTest('격리↔복원: 바이트 · 원본 DACL · 모든 이름 있는 ADS 일치, 타 볼륨(D:→C: 금고), 평문 메타 비노출', () => {
  const vroot = tmp(TMP_C);
  const src = tmp(TMP_D);
  // 실제 타 볼륨: 작업본(D:) ↔ %TEMP%(C:) 금고. 단일 볼륨 기기에서는 같은 볼륨 경로로 같은 보존 조건을 본다
  if (CROSS_VOLUME) assert.notEqual(volRoot(src), volRoot(vroot), `원본과 금고가 같은 드라이브다: ${src} / ${vroot}`);
  else assert.equal(volRoot(src), volRoot(vroot));
  const v = makeVictim(src);
  const scan = run({ op: 'scan-path', path: v.f });
  const q = run({ op: 'quarantine', vaultRoot: vroot, member: 'mA', compartment: 'c1', path: v.f, expectIdentity: scan.items[0].identity, rule: 'SYNK_TEST' });
  assert.equal(q.ok, true, JSON.stringify(q));
  assert.equal(q.adsCount, 2);
  assert.ok(!fs.existsSync(v.f));
  const box = path.join(vroot, 'quarantine', 'm-mA', 'c1', `${q.id}.synkq`);
  const raw = fs.readFileSync(box);
  for (const needle of [path.basename(v.f), 'report', 'ZoneTransfer', v.content.slice(0, 20), 'S-1-5-19', 'SYNK_TEST']) assert.equal(raw.includes(Buffer.from(needle)), false, `평문 노출: ${needle}`);
  assert.equal(fs.existsSync(path.join(vroot, 'quarantine', 'journal', `${q.id}.json`)), false);
  const list = run({ op: 'vault-list', vaultRoot: vroot, member: 'mA', compartment: 'c1' });
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0].name, 'report.exe');
  const r = run({ op: 'restore', vaultRoot: vroot, member: 'mA', compartment: 'c1', id: q.id });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(fs.readFileSync(v.f, 'utf8'), v.content);
  assert.deepEqual(fs.readFileSync(`${v.f}:Zone.Identifier`), v.zone);
  assert.deepEqual(fs.readFileSync(`${v.f}:synk.extra`), v.extra);
  assert.equal(daclPart(sddlOf(v.f)), daclPart(v.sddl));
  assert.ok(sddlOf(v.f).includes('S-1-5-19') || sddlOf(v.f).includes(';LS)'), '명시 ACE 보존');
  assert.equal(fs.existsSync(box), false);
  assert.ok(!fs.readdirSync(src).some(n => n.startsWith('.synk-restore-')));
  // 복원 직후 다운로드 감시 1회 제외(정규화 경로, FileId, fullSha256)
  assert.equal(run({ op: 'exclusion-take', path: v.f, fileId: r.fileId, sha256: r.fullSha256 }).excluded, true);
  assert.equal(run({ op: 'exclusion-take', path: v.f, fileId: r.fileId, sha256: r.fullSha256 }).excluded, false, '1회만');
});

nativeTest('복원 충돌: ReplaceIfExists=false → RESTORE_CONFLICT, rename-copy · 다른 폴더(pickId) 탈출구', () => {
  const vroot = tmp(), src = tmp(TMP_D), other = tmp(TMP_C);
  const v = makeVictim(src, 'dup.exe');
  const q = run({ op: 'quarantine', vaultRoot: vroot, member: 'mB', compartment: 'c1', path: v.f });
  fs.writeFileSync(v.f, 'someone else');
  const c = run({ op: 'restore', vaultRoot: vroot, member: 'mB', compartment: 'c1', id: q.id });
  assert.equal(c.error, 'RESTORE_CONFLICT');
  assert.equal(fs.readFileSync(v.f, 'utf8'), 'someone else', '덮어쓰지 않는다');
  const rc = run({ op: 'restore', vaultRoot: vroot, member: 'mB', compartment: 'c1', id: q.id, conflictMode: 'rename-copy' });
  assert.equal(rc.ok, true, JSON.stringify(rc));
  assert.equal(rc.renamed, true);
  const plain = p => path.resolve(String(p).replace(/^\\\\\?\\/, '')).toLowerCase();
  assert.notEqual(plain(rc.restoredTo), plain(v.f), '이름을 바꿔 복원해야 한다');
  assert.equal(path.dirname(plain(rc.restoredTo)), plain(src), '같은 폴더에 다른 이름으로');
  assert.equal(fs.readFileSync(rc.restoredTo, 'utf8'), v.content);
  // 원래 자리에 먼저 있던 충돌 파일은 rename-copy 뒤에도 내용 그대로 남는다
  assert.equal(fs.readFileSync(v.f, 'utf8'), 'someone else', 'rename-copy가 기존 충돌 파일을 덮어썼다');
  assert.ok(!fs.readdirSync(src).some(n => n.startsWith('.synk-restore-')), '복원 임시 파일이 남았다');
  const v2 = makeVictim(src, 'moved.exe');
  const q2 = run({ op: 'quarantine', vaultRoot: vroot, member: 'mB', compartment: 'c1', path: v2.f });
  fs.rmSync(src, { recursive: true, force: true });
  assert.equal(run({ op: 'restore', vaultRoot: vroot, member: 'mB', compartment: 'c1', id: q2.id }).error, 'RESTORE_CONFLICT');
  const r2 = run({ op: 'restore', vaultRoot: vroot, member: 'mB', compartment: 'c1', id: q2.id, targetDir: other });
  assert.equal(r2.ok, true);
  assert.equal(fs.readFileSync(path.join(other, 'moved.exe'), 'utf8'), v2.content);
});

/* 별도 프로세스에서 네이티브 요청 하나를 돌리고, 결과를 쓴 뒤 그 자리에서 강제 종료한다(정리 코드 없이 죽는다) */
const CHILD = `
const fs = require('node:fs');
const [mod, reqFile, outFile, kill] = process.argv.slice(1);
const addon = require(mod);
const out = addon.run(fs.readFileSync(reqFile, 'utf8'));
fs.writeFileSync(outFile, out);
if (kill === 'kill') process.kill(process.pid, 'SIGKILL');
`;
function inChild(req, { kill = false } = {}) {
  const reqFile = writeTmpJson(req);
  const outFile = path.join(TMP_C, `out-${++seq}.json`);
  const r = spawnSync(process.execPath, ['-e', CHILD, NODE_PATH, reqFile, outFile, kill ? 'kill' : 'exit'], { encoding: 'utf8', timeout: 120_000, windowsHide: true });
  assert.ok(fs.existsSync(outFile), `자식 프로세스 결과 없음: ${r.stderr}`);
  if (kill) assert.notEqual(r.status, 0, '자식이 정상 종료했다(강제 종료가 아님)');
  return { out: JSON.parse(fs.readFileSync(outFile, 'utf8')), pid: r.pid };
}
const sameVictim = (v, label) => {
  assert.equal(fs.readFileSync(v.f, 'utf8'), v.content, `${label}: 바이트`);
  assert.deepEqual(fs.readFileSync(`${v.f}:Zone.Identifier`), v.zone, `${label}: Zone.Identifier ADS`);
  assert.deepEqual(fs.readFileSync(`${v.f}:synk.extra`), v.extra, `${label}: 이름 있는 ADS`);
  assert.equal(daclPart(sddlOf(v.f)), daclPart(v.sddl), `${label}: DACL`);
};

/* 배포 .node에는 시험용 강제 실패 훅(testCrashAt)이 없다 — 저널 단계별 비정상 종료 회수(renaming 롤백 · committed 4중 일치 정리 ·
   새 파일 보존 · ADS 변경 보존)는 Rust cargo test(test-hooks 기능)가 검증한다. 여기서는 배포 바이너리로 정상 vault-recover 경로만 본다. */
nativeTest('vault-recover 정상 경로(배포 .node): 별도 프로세스가 격리 · 복원 직후 정리 없이 죽어도 새 프로세스 recover는 회수할 저널 0 · 완료 결과 유지 · 복원 바이트 · ADS · DACL 일치 · .op 잔존 정리', async () => {
  const vroot = tmp(TMP_C), src = tmp(TMP_D);
  const q = (f, extra = {}) => ({ op: 'quarantine', vaultRoot: vroot, member: 'mC', compartment: 'c1', path: f, ...extra });
  const recover = () => {
    const r = inChild({ op: 'vault-recover', vaultRoot: vroot }).out;
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual(r.journals, [], `회수할 격리 저널이 남았다: ${JSON.stringify(r)}`);
    assert.deepEqual(r.restores || [], [], `회수할 복원 저널이 남았다: ${JSON.stringify(r)}`);
    return r;
  };
  const box = path.join(vroot, 'quarantine', 'm-mC', 'c1');
  // 아직 금고가 없는 자리: 아무것도 만들지 않고 빈 보고
  recover();
  assert.equal(fs.existsSync(box), false, '빈 recover가 칸 폴더를 만들었다');
  // 격리 직후 프로세스 강제 종료(배포본은 testCrashAt을 무시하고 끝까지 격리한다) → 저널 0 · 격리본 1 · 원본 없음
  const a = makeVictim(src, 'a.exe');
  const qa = inChild(q(a.f, { testCrashAt: 'committed' }), { kill: true }).out;
  assert.notEqual(qa.error, 'TEST_CRASH', '배포 .node에 시험 훅이 살아 있다');
  assert.equal(qa.ok, true, JSON.stringify(qa));
  assert.ok(!fs.existsSync(a.f));
  assert.equal(fs.existsSync(path.join(vroot, 'quarantine', 'journal', `${qa.id}.json`)), false, '완료된 격리의 저널이 남았다');
  recover();
  assert.equal(fs.readdirSync(box).filter(n => n.endsWith('.synkq')).length, 1, 'recover가 완료된 격리본을 건드렸다');
  // 그사이 원래 자리에 생긴 새 파일은 recover가 건드리지 않는다
  fs.writeFileSync(a.f, 'brand new file');
  recover();
  assert.equal(fs.readFileSync(a.f, 'utf8'), 'brand new file');
  fs.rmSync(a.f, { force: true });
  // 복원 직후 프로세스 강제 종료 → recover 할 일 0, 바이트 · ADS · DACL 일치, 복원 임시 파일 없음
  const list = run({ op: 'vault-list', vaultRoot: vroot, member: 'mC', compartment: 'c1' });
  const item = list.items.find(x => x.name === 'a.exe');
  assert.ok(item, JSON.stringify(list));
  const ra = inChild({ op: 'restore', vaultRoot: vroot, member: 'mC', compartment: 'c1', id: item.id }, { kill: true }).out;
  assert.equal(ra.ok, true, JSON.stringify(ra));
  recover();
  sameVictim(a, '복원 직후 강제 종료 뒤 recover');
  assert.ok(!fs.readdirSync(src).some(n => n.startsWith('.synk-restore-')), '복원 임시 파일이 남았다');
  assert.equal(fs.readdirSync(box).filter(n => n.endsWith('.synkq')).length, 0, '복원한 격리본이 남았다');
  // 정상 종료 프로세스의 격리 · recover · 복원 왕복(testCrashAt: 'renaming'도 배포본에서는 무시)
  const b = makeVictim(src, 'b.exe');
  const qb = inChild(q(b.f, { testCrashAt: 'renaming' })).out;
  assert.equal(qb.ok, true, JSON.stringify(qb));
  recover();
  const rb = inChild({ op: 'restore', vaultRoot: vroot, member: 'mC', compartment: 'c1', id: qb.id }).out;
  assert.equal(rb.ok, true, JSON.stringify(rb));
  sameVictim(b, '정상 왕복');
  recover();
  // 죽은 프로세스가 남긴 진행 표식(.op)은 통째 삭제 잠금이 회수하고, 판독 불가 표식은 진행 중으로 보고 기다린다
  const ops = path.join(vroot, 'quarantine', 'quarantine.ops');
  fs.mkdirSync(ops, { recursive: true });
  const dead = inChild({ op: 'version' }).pid;
  fs.writeFileSync(path.join(ops, 'dead.op'), JSON.stringify({ pid: dead }));
  assert.equal(await bridgeMod.withQuarantineLock(path.join(vroot, 'quarantine'), async () => 'ran', { timeoutMs: 5000 }), 'ran');
  assert.equal(fs.existsSync(path.join(ops, 'dead.op')), false, '죽은 프로세스 표식이 남았다');
  fs.writeFileSync(path.join(ops, 'torn.op'), '{"pi');
  await assert.rejects(bridgeMod.withQuarantineLock(path.join(vroot, 'quarantine'), async () => 'ran', { timeoutMs: 300 }), e => e.code === 'QUARANTINE_LOCKED');
  assert.ok(fs.existsSync(path.join(ops, 'torn.op')), '판독 불가 표식을 지웠다');
  fs.rmSync(path.join(ops, 'torn.op'));
});

nativeCliTest('하드 링크 경고 · 사용 중 실행 파일 QUARANTINE_DELETE_FAILED · 열쇠 손상 VAULT_KEY_UNAVAILABLE(덮어쓰기 0)', async () => {
  const vroot = tmp(), src = tmp(TMP_D);
  const h = makeVictim(src, 'linked.exe');
  fs.linkSync(h.f, path.join(src, 'linked-copy.exe'));
  const w = run({ op: 'quarantine', vaultRoot: vroot, member: 'mD', compartment: 'c1', path: h.f });
  assert.equal(w.error, 'HARD_LINK_WARNING');
  assert.ok(fs.existsSync(h.f));
  assert.equal(run({ op: 'quarantine', vaultRoot: vroot, member: 'mD', compartment: 'c1', path: h.f, ackHardLink: true }).ok, true);
  // 실행 중인 exe(이미지 매핑) → 원본 삭제 실패 → 임시 .synkq 정리
  const exe = path.join(src, 'busy.exe');
  fs.copyFileSync(CLI, exe);
  const child = spawn(exe, ['run', '--stdin'], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
  await new Promise(r => setTimeout(r, 400));
  const busy = run({ op: 'quarantine', vaultRoot: vroot, member: 'mD', compartment: 'c1', path: exe });
  child.stdin.end('{"op":"version"}');
  await new Promise(r => child.on('exit', r));
  assert.equal(busy.error, 'QUARANTINE_DELETE_FAILED');
  assert.ok(fs.existsSync(exe));
  assert.equal(fs.readdirSync(path.join(vroot, 'quarantine', 'm-mD', 'c1')).length, 1, '실패한 격리본은 남지 않는다');
  // 열쇠 손상: 새 열쇠로 조용히 덮어쓰지 않는다
  const keyPath = path.join(vroot, 'quarantine', 'vault.key.dpapi');
  fs.writeFileSync(keyPath, Buffer.from('corrupted-key-blob'));
  const list = run({ op: 'vault-list', vaultRoot: vroot, member: 'mD', compartment: 'c1' });
  assert.equal(list.error, 'VAULT_KEY_UNAVAILABLE');
  const v2 = makeVictim(src, 'after.exe');
  assert.equal(run({ op: 'quarantine', vaultRoot: vroot, member: 'mD', compartment: 'c1', path: v2.f }).error, 'VAULT_KEY_UNAVAILABLE');
  assert.equal(fs.readFileSync(keyPath, 'utf8'), 'corrupted-key-blob');
  assert.ok(fs.existsSync(v2.f));
});

nativeTest('quarantine.lock 직렬화: 순수 JS wipeMember · wipeCompartment, 잠금 중 새 격리 차단', async () => {
  const local = tmp(), userData = tmp(), src = tmp(TMP_D);
  const vroot = path.join(local, 'SYNK', 'Shield');
  fs.mkdirSync(vroot, { recursive: true });
  const a = makeVictim(src, 'w1.exe'), b = makeVictim(src, 'w2.exe'), c = makeVictim(src, 'w3.exe');
  assert.equal(run({ op: 'quarantine', vaultRoot: vroot, member: 'mW', compartment: 'c1', path: a.f }).ok, true);
  assert.equal(run({ op: 'quarantine', vaultRoot: vroot, member: 'mW', compartment: 'c2', path: b.f }).ok, true);
  fs.mkdirSync(path.join(userData, 'Shield', 'm-mW', 'c1'), { recursive: true });
  // 잠금을 쥔 동안 새 격리는 QUARANTINE_LOCKED
  let during;
  const r1 = await bridgeMod.withQuarantineLock(path.join(vroot, 'quarantine'), async () => {
    during = run({ op: 'quarantine', vaultRoot: vroot, member: 'mW', compartment: 'c1', path: c.f });
    return 'held';
  });
  assert.equal(r1, 'held');
  assert.equal(during.error, 'QUARANTINE_LOCKED');
  assert.ok(fs.existsSync(c.f));
  const wc = await bridgeMod.wipeData({ userData, localAppData: local, memberHash: 'mW', compartmentId: 'c1' });
  assert.deepEqual(wc, { ok: true, removedQuarantined: 1 });
  assert.equal(fs.existsSync(path.join(vroot, 'quarantine', 'm-mW', 'c1')), false);
  assert.equal(fs.existsSync(path.join(userData, 'Shield', 'm-mW', 'c1')), false);
  assert.equal(run({ op: 'vault-list', vaultRoot: vroot, member: 'mW', compartment: 'c1' }).otherCompartments, 1, '다른 칸 참고 건수');
  // 빈 칸 이름 · 범위 없음은 회원 전체 삭제로 번지지 않고 거부된다
  for (const bad of [{ compartmentId: '' }, {}, { compartmentId: 'c2', wholeMember: true }]) {
    await assert.rejects(bridgeMod.wipeData({ userData, localAppData: local, memberHash: 'mW', ...bad }), e => e.code === 'INVALID_ARGUMENT', JSON.stringify(bad));
  }
  assert.equal(run({ op: 'vault-list', vaultRoot: vroot, member: 'mW', compartment: 'c2' }).items.length, 1, '거부된 호출이 지웠다');
  const wm = await bridgeMod.wipeData({ userData, localAppData: local, memberHash: 'mW', wholeMember: true });
  assert.equal(wm.removedQuarantined, 1);
  assert.equal(fs.existsSync(path.join(vroot, 'quarantine', 'm-mW')), false);
  await assert.rejects(bridgeMod.wipeData({ userData, localAppData: local, memberHash: '../x', wholeMember: true }));
  // 잠금 파일은 빈 채로 생기지 않는다(고유 임시 파일 → 원자 링크), 끝나면 본인 것만 지운다
  assert.equal(fs.existsSync(path.join(vroot, 'quarantine', 'quarantine.lock')), false);
});

// ───────────── 4. 개인정보 ─────────────
const corpus = JSON.parse(fs.readFileSync(path.join(SHIELD, 'tests', 'fixtures', 'pii-parity-corpus.json'), 'utf8'));
const canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(q => [q, x[q]])) : x));

nativeTest('solio-mentor-model.mjs 9종 시험 말뭉치 100% 패리티(Rust N-API · CLI = JS 정본)', () => {
  assert.ok(corpus.length >= 80);
  let n = 0;
  for (const c of corpus) {
    const js = model.anonymize(c);
    const want = { packet: js.packet, title: js.title, question: js.question, detections: js.detections.map(d => ({ id: d.id, kind: d.kind, label: d.label, original: d.original, token: d.token, count: d.count })) };
    assert.equal(canon(withoutOk(run({ op: 'anonymize', ...c }))), canon(want), c.text.slice(0, 80));
    n++;
  }
  assert.equal(n, corpus.length);
  const cli = cliJson({ op: 'anonymize', ...corpus[0] });
  assert.equal(cli.packet, model.anonymize(corpus[0]).packet);
  assert.equal(canon(withoutOk(cli)), canon(withoutOk(run({ op: 'anonymize', ...corpus[0] }))));
});

// 신규 100건(키는 실행 중에 무작위로 만들어 저장소에 진짜 꼴 비밀키를 남기지 않는다)
const rnd = (alpha, n) => Array.from(crypto.randomBytes(n), b => alpha[b % alpha.length]).join('');
const AN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const pad = (n, w) => String(n).padStart(w, '0');
function rrnWith(yy, mm, dd, g, valid) {
  const d = [...pad(yy, 2), ...pad(mm, 2), ...pad(dd, 2), String(g), ...pad(crypto.randomInt(0, 100000), 5)].map(Number);
  const w = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  const s = d.reduce((a, x, i) => a + x * w[i], 0);
  const c = valid ? (11 - (s % 11)) % 10 : ((11 - (s % 11)) % 10 + 1) % 10;
  return d.join('') + c;
}
const withCheck = (body, fn) => { for (let c = 0; c < 10; c++) if (fn([...body + c].map(Number))) return body + c; throw new Error('no check'); };
function luhnNum(prefix, len) { const body = prefix + rnd('0123456789', len - prefix.length - 1); return withCheck(body, fallback.luhn); }
function bizNum() { for (;;) { const b = String(crypto.randomInt(101, 999)) + pad(crypto.randomInt(1, 99), 2) + pad(crypto.randomInt(0, 9999), 4); try { return withCheck(b, fallback.bizno); } catch {} } }
/* 앞 여섯 자리가 날짜이고 일곱째가 1~8이면 주민 · 외국인등록번호로도 읽혀 종류가 모호하다(가려지기는 한다). 종류까지 견주는 표본에서는 다시 뽑는다 */
function corpNum() { for (;;) { const c = withCheck(rnd('0123456789', 12), fallback.corpno); if (!/^\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[1-8]/.test(c)) return c; } }
const fmt = (s, groups, sep = '-') => { let at = 0; return groups.map(g => s.slice(at, (at += g))).join(sep); };
function newSamples() {
  const out = [];
  for (let i = 0; i < 10; i++) { const r = rrnWith(70 + i, 1 + i, 10 + i, i % 2 ? 1 : 2, true); out.push([i < 5 ? `신청인 주민번호는 ${fmt(r, [6, 7])} 입니다` : `본인 확인 ${r} 제출`, 'rrn', i < 5 ? fmt(r, [6, 7]) : r]); }
  for (let i = 0; i < 10; i++) { const r = rrnWith(i + 1, 10 + (i % 3), 1 + i, i % 2 ? 3 : 4, false); out.push([`2020년 10월 이후 발급 ${fmt(r, [6, 7])} 확인`, 'rrn', fmt(r, [6, 7])]); }
  for (let i = 0; i < 5; i++) { const r = rrnWith(85 + i, 3 + i, 5 + i, 5 + (i % 4), true); out.push([`외국인등록번호 ${fmt(r, [6, 7])} 등록 완료`, 'frn', fmt(r, [6, 7])]); }
  for (let i = 0; i < 10; i++) { const b = bizNum(); out.push([i < 5 ? `거래처 ${fmt(b, [3, 2, 5])} 로 계산서 발행` : `공급자 ${b} 세금계산서`, 'bizno', i < 5 ? fmt(b, [3, 2, 5]) : b]); }
  for (let i = 0; i < 5; i++) { const c = corpNum(); out.push([`법인 ${fmt(c, [6, 7])} 등기 사항`, 'corpno', fmt(c, [6, 7])]); }
  const cards = [['4', 16, [4, 4, 4, 4]], ['5', 16, [4, 4, 4, 4]], ['37', 15, [4, 6, 5]], ['4', 16, [16]], ['53', 16, [4, 4, 4, 4]], ['6011', 16, [4, 4, 4, 4]], ['4', 16, [4, 4, 4, 4]], ['51', 16, [16]], ['34', 15, [4, 6, 5]], ['4', 13, [13]]];
  cards.forEach(([p, len, g], i) => { let n; do n = luhnNum(p === '5' ? '5' + (1 + (i % 5)) : p, len); while (!fallback.cardIin([...n].map(Number))); const s = fmt(n, g, i % 2 ? ' ' : '-'); out.push([`결제 카드 ${s} 로 승인`, 'card', s]); });
  const banks = ['국민은행', '신한', '우리은행', '하나', '농협'];
  for (let i = 0; i < 10; i++) { const acct = `${rnd('0123456789', 3)}-${rnd('0123456789', 2)}-${rnd('0123456789', 6)}`; out.push([i < 5 ? `${banks[i]} ${acct} 로 입금` : `계좌번호: ${acct}`, 'account', acct]); }
  const phones = ['010-1234-5678', '010 9876 5432', '01055556666', '02-555-1234', '031-123-4567', '+82 10-2222-3333', '(02) 345-6789', '070-1234-5678', '051.555.1234', '+1 415-555-0100'];
  phones.forEach(p => out.push([`연락 ${p} 주세요`, 'phone', p]));
  ['kim.minsu@example.com', 'a_b-c@sub.example.co.kr', 'ceo@solio.example.org', 'x+tag@mail.example.net', 'Lee.J@Example.com'].forEach(e => out.push([`메일 ${e} 로 회신`, 'email', e]));
  ['서울특별시 강남구 테헤란로 123', '경기도 성남시 분당구 판교역로 235', '부산광역시 해운대구 우동 1408', '인천 연수구 송도동 24-5', '대전광역시 유성구 대학로 99'].forEach(a => out.push([`사무실은 ${a} 입니다`, 'address', a]));
  const keys = [
    'sk-proj-' + rnd(AN, 40), 'sk-' + rnd(AN, 48), 'sk-ant-api03-' + rnd(AN, 60), 'AKIA' + rnd('ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', 16), `aws_secret_access_key = ${rnd(AN, 40)}`,
    'ghp_' + rnd(AN, 36), 'github_pat_' + rnd(AN, 70), 'glpat-' + rnd(AN, 20), `xoxb-${rnd('0123456789', 12)}-${rnd(AN, 24)}`, `https://hooks.slack.com/services/T${rnd('ABCDEFGHJK0123456789', 8)}/B${rnd('ABCDEFGHJK0123456789', 8)}/${rnd(AN, 24)}`,
    'sk_live_' + rnd(AN, 24), 'AIza' + rnd(AN, 35), 'hf_' + rnd(AN, 34), 'npm_' + rnd(AN, 36), `SG.${rnd(AN, 22)}.${rnd(AN, 43)}`,
    'SK' + rnd('0123456789abcdef', 32), `${rnd('123456789', 9)}:AA${rnd(AN, 33)}`, `https://discord.com/api/webhooks/${rnd('0123456789', 18)}/${rnd(AN, 68)}`, '-----BEG' + 'IN OPENSSH PRIV' + 'ATE KEY-----', `eyJ${rnd(AN, 20)}.eyJ${rnd(AN, 30)}.${rnd(AN, 32)}`,
  ];
  keys.forEach(k => out.push([`설정 값 ${k} 사용`, 'secret', k.startsWith('aws_secret') ? k.split('= ')[1] : k]));
  return out;
}
// 설계 6.1절 자유 글 오탐 표본: 주문번호 · 운송장 번호 · sk-telecom · mask-icon · task-list 각 10건 = 50건
const FREE_TEXT = [
  '주문번호 2026120912345678 배송 시작', '주문번호 2025110100000123 결제 완료', '주문 1234567890123456 취소', '쿠팡 주문번호 20261209-000123-45 확인', '주문번호: 2026-1209-1234-5678',
  '네이버페이 주문번호 2026120915304411', '11번가 주문 202612091234567890 접수', '배민 주문 B1209-3344-5566', '주문번호 2024073100998877 교환 접수', '스마트스토어 주문번호 2026120988776655',
  '운송장 6089012345678 조회', '운송장 번호 5532 1234 5678 확인', 'CJ대한통운 6312 3456 7890', '우체국 택배 1234-5678-9012-3 도착', '한진택배 운송장 4102 2345 6789',
  '롯데택배 2324-5566-7788', '로젠 운송장 3214567890 배송 중', 'CJ 송장 630012345678', '우체국 등기 6050123456789 수령', 'EMS EE123456789KR 발송',
  'sk-telecom 요금제 변경', 'SK텔레콤 sk-telecom-5g-plan 안내', 'sk-telecom-mobile-app-store-account 로그인 안내', 'https://www.sk-telecom.example/plan', 'sk-telecom_billing_2026 보고서',
  '고객센터 sk-telecom-cs-0001 문의', 'sk-telecom-business-solutions-team 소개', 'package name com.sk-telecom.tworld', 'SK-Telecom 5G 커버리지', 'sk-telecom-roaming-2026-winter-promo',
  '<link rel="mask-icon" href="/safari-pinned-tab.svg" color="#000">', 'mask-icon 아이콘을 교체했다', '.mask-icon { mask-image: url(icon.svg); }', 'mask-icon-2x.png 파일', 'apple mask-icon color 설정',
  '<link rel="mask-icon" href="https://cdn.example.com/mask-icon-1234567890abcdef.svg">', 'mask-icon:hover 상태', 'mask-icon 크기 16x16', 'mask-icon-safari-pinned-tab 이름', 'favicon과 mask-icon 둘 다 넣기',
  '- [ ] task-list 항목 정리', 'task-list-item 클래스 스타일', 'GitHub task-list 체크박스', '.contains-task-list { padding: 0 }', 'task-list-2026-12-09.md 파일',
  'task-list 확장 설치', 'ul.task-list > li.task-list-item', 'task-list-plugin-v3.1.4 업데이트', 'task-list 완료 비율 80%', 'markdown-it-task-lists 설정',
];
// 오탐 범주 밖 일반 문장: 9종은 정본과 같은 결과여야 하므로(패리티) Rust · JS 일치만 본다
const GENERAL_TEXT = [
  '버전 v1.2.3 배포', '2026-12-09 회의록', '오후 3시 30분 시작', '가격 1,234,000원', 'ISBN 978-89-6077-104-3 도서', '좌표 37.5665, 126.9780',
  '사번 20231234 입사', '대표 메뉴는 그래놀라입니다', '고객사 확보가 목표입니다', '담당자 미정입니다', 'apiKey: YOUR_API_KEY_HERE', '해시 9f86d081884c7d65 일부',
];

nativeTest('신규 100건 PII · 비밀키 100% 탐지 + 자유 글 50건 오탐 0 (N-API · CLI · JS 폴백)', async () => {
  const samples = newSamples();
  assert.equal(samples.length, 100);
  assert.equal(FREE_TEXT.length, 50);
  const count = s => samples.filter(x => x[1] === s).length;
  assert.deepEqual([count('rrn'), count('frn'), count('bizno'), count('corpno'), count('card'), count('account'), count('phone'), count('email'), count('address'), count('secret')], [20, 5, 10, 5, 10, 10, 10, 5, 5, 20]);
  for (const [text, kind, value] of samples) {
    const n = await runPii({ op: 'pii-mask', text, mode: 'gateway' });
    assert.ok(n.ok && !n.masked.includes(value), `native miss ${kind}: ${text}`);
    sentinelReplaced('native', n.masked, text, kind, value);
    run({ op: 'pii-clear', handle: n.handle });
    const j = fallback.run({ op: 'pii-mask', text, mode: 'gateway' });
    assert.ok(j.ok && !j.masked.includes(value), `js miss ${kind}: ${text}`);
    sentinelReplaced('js', j.masked, text, kind, value);
    fallback.run({ op: 'pii-clear', handle: j.handle });
  }
  for (const text of FREE_TEXT) {
    assert.equal(run({ op: 'pii-detect', text }).count, 0, `native FP: ${text} ${JSON.stringify(run({ op: 'pii-detect', text }).found)}`);
    assert.equal(fallback.run({ op: 'pii-detect', text }).count, 0, `js FP: ${text}`);
  }
  let inherited = 0;
  for (const text of GENERAL_TEXT) {
    const n = run({ op: 'pii-detect', text }), j = fallback.run({ op: 'pii-detect', text });
    assert.deepEqual(n.found, j.found, text);
    inherited += n.count;
  }
  console.log(`# 일반 문장 ${GENERAL_TEXT.length}건 중 정본 9종 규칙과 같이 잡힌 자리 ${inherited}건`);
  // 대표 표본 하나는 CLI로도
  assert.ok(cliJson({ op: 'pii-detect', text: samples[0][0] }).count >= 1);
});

/* 기대 민감값 전체가 해당 종류 센티넬로 바뀌고 앞뒤 문장은 보존된다(은행명 같은 앞쪽 맥락 6자까지는 함께 가릴 수 있다) */
const SENTINEL = /⟪PII_[0-9a-f]{8}:([^:⟫]+):\d+⟫/g;
function sentinelReplaced(who, masked, text, kind, value) {
  const at = text.indexOf(value);
  assert.ok(at >= 0, `표본에 값이 없다: ${text}`);
  const pre = text.slice(0, at), suf = text.slice(at + value.length);
  const labels = [...masked.matchAll(SENTINEL)].map(m => m[1]);
  const parts = masked.split(/⟪PII_[0-9a-f]{8}:[^:⟫]+:\d+⟫/);
  assert.ok(labels.includes(fallback.label(kind)), `${who} ${kind}: 센티넬 종류 ${labels.join(',')} ≠ ${fallback.label(kind)} (${masked})`);
  assert.equal(parts[parts.length - 1], suf, `${who} ${kind}: 뒤 문장 (${masked})`);
  assert.ok(pre.startsWith(parts[0]) && pre.length - parts[0].length <= 6, `${who} ${kind}: 앞 문장 (${masked})`);
}

nativeCliTest('CLI 전체 패리티: 말뭉치 anonymize · 양성 100건 · 자유 글 음성 50건 · 일반 문장이 N-API 정본과 같다', () => {
  for (const c of corpus) assert.equal(canon(cliJson({ op: 'anonymize', ...c })), canon(run({ op: 'anonymize', ...c })), `CLI anonymize: ${c.text.slice(0, 60)}`);
  for (const text of [...newSamples().map(x => x[0]), ...FREE_TEXT, ...GENERAL_TEXT]) {
    const c = cliJson({ op: 'pii-detect', text }), n = run({ op: 'pii-detect', text });
    assert.equal(c.ok, true, text);
    assert.deepEqual([c.count, c.found], [n.count, n.found], `CLI pii-detect: ${text}`);
  }
  for (const text of FREE_TEXT) assert.equal(cliJson({ op: 'pii-detect', text }).count, 0, `CLI FP: ${text}`);
});

nativeTest('Rust 엔진과 JS 폴백의 가린 글이 넌스만 빼고 같다(말뭉치 + 신규 표본)', () => {
  const norm = s => s.replace(/⟪PII_[0-9a-f]{8}:/g, '⟪PII_N:');
  const texts = [...corpus.map(c => c.text).filter(t => t.length < 5000), ...newSamples().map(x => x[0]), ...FREE_TEXT, ...GENERAL_TEXT];
  for (const t of texts) {
    const n = run({ op: 'pii-mask', text: t, mode: 'gateway' });
    const j = fallback.run({ op: 'pii-mask', text: t, mode: 'gateway' });
    assert.equal(norm(n.masked), norm(j.masked), t.slice(0, 100));
    run({ op: 'pii-clear', handle: n.handle });
    fallback.run({ op: 'pii-clear', handle: j.handle });
  }
});

for (const [engineName, E] of [['N-API', { run: q => run(q) }], ['JS 폴백', fallback]]) {
  (engineName === 'N-API' ? nativeTest : test)(`게이트웨이 3모드 · 활성 넌스 보존 · 모르는 넌스 EGRESS_UNMASK_FAILED · 풀 분리 (${engineName})`, () => {
    const m = E.run({ op: 'pii-mask', text: '대표자: 홍길동, 연락처 010-1234-5678, 메일 hong@example.com', mode: 'gateway' });
    const toks = m.masked.match(/⟪PII_[0-9a-f]{8}:[^⟫]+⟫/g);
    assert.equal(toks.length, 3);
    // gateway: 순서 · 반복 · 생략 허용
    const g = E.run({ op: 'pii-unmask', mode: 'gateway', handle: m.handle, text: `${toks[2]} / ${toks[0]} ${toks[0]}` });
    assert.equal(g.text, 'hong@example.com / 홍길동 홍길동');
    assert.equal(E.run({ op: 'pii-unmask', mode: 'gateway', handle: m.handle, text: '⟪PII_deadbeef:연락처:1⟫' }).error, 'EGRESS_UNMASK_FAILED');
    assert.equal(E.run({ op: 'pii-unmask', mode: 'gateway', handle: m.handle, text: `${toks[0]} ⟪PII_${m.nonce}:연락` }).error, 'EGRESS_UNMASK_FAILED');
    // 다중 턴: 1회차 센티넬 보존 + 2회차 새 넌스, 둘 다 복원
    const m2 = E.run({ op: 'pii-mask', mode: 'gateway', handle: m.handle, text: `${toks[1]} 번호로 김민수님 메일 kim@example.com` });
    assert.equal(m2.preserved, 1);
    assert.notEqual(m2.nonce, m.nonce);
    const u2 = E.run({ op: 'pii-unmask', mode: 'gateway', handle: m.handle, text: m2.masked });
    assert.ok(u2.text.startsWith('010-1234-5678') && u2.text.includes('kim@example.com'));
    // 위조 센티넬은 이스케이프 후 원복
    const spoof = E.run({ op: 'pii-mask', mode: 'gateway', text: '⟪PII_00000000:연락처:1⟫ 가짜' });
    assert.equal(spoof.escaped, 1);
    assert.equal(E.run({ op: 'pii-unmask', mode: 'gateway', handle: spoof.handle, text: spoof.masked }).text, '⟪PII_00000000:연락처:1⟫ 가짜');
    assert.equal(E.run({ op: 'pii-clear', handle: m.handle }).cleared, true);
    assert.equal(E.run({ op: 'pii-unmask', mode: 'gateway', handle: m.handle, text: toks[0] }).error, 'EGRESS_UNMASK_FAILED');
    // strict: 조각별 토큰 차례 검증, 어긋나면 원문 조각 폴백
    const segs = ['연락처 010-1111-2222', '메일 x@y.example.com 과 010-3333-4444'];
    const s = E.run({ op: 'pii-mask', mode: 'strict', segments: segs });
    const swapped = s.segments[1].replace(/(⟪[^⟫]+⟫)(.*)(⟪[^⟫]+⟫)/, '$3$2$1');
    const su = E.run({ op: 'pii-unmask', mode: 'strict', handle: s.handle, segments: [s.segments[0], swapped] });
    assert.deepEqual(su.segments, ['연락처 010-1111-2222', segs[1]]);
    assert.deepEqual(su.fallbackSegments, [1]);
    // clipboard: 칸별 풀 격리, 모르는 센티넬은 그대로 두고 건수 안내
    const c1 = E.run({ op: 'pii-mask', mode: 'clipboard', member: 'm1', compartment: 'c1', text: '연락처 010-5555-6666' });
    const other = E.run({ op: 'pii-unmask', mode: 'clipboard', member: 'm1', compartment: 'c2', text: c1.masked });
    assert.equal(other.restoredCount, 0);
    assert.equal(other.unknownCount, 1);
    const own = E.run({ op: 'pii-unmask', mode: 'clipboard', member: 'm1', compartment: 'c1', text: `${c1.masked} ⟪PII_deadbeef:카드:9⟫` });
    assert.equal(own.restoredCount, 1);
    assert.equal(own.unknownCount, 1);
    // 클립보드 풀만 비우기: 게이트웨이 불간섭
    const gw = E.run({ op: 'pii-mask', mode: 'gateway', text: '연락처 010-7777-8888' });
    E.run({ op: 'pii-clear', scope: 'clipboard', member: 'm1', compartment: 'c1' });
    assert.equal(E.run({ op: 'pii-unmask', mode: 'clipboard', member: 'm1', compartment: 'c1', text: c1.masked }).restoredCount, 0);
    assert.equal(E.run({ op: 'pii-unmask', mode: 'gateway', handle: gw.handle, text: gw.masked }).text, '연락처 010-7777-8888');
    // TTL: 15분, 만료 2분 전 1회만 연장
    E.run({ op: 'pii-mask', mode: 'clipboard', member: 'm1', compartment: 'c3', text: '010-1212-3434' });  // 공개허용: PII 시험용 가상 번호
    const ttl = E.run({ op: 'pii-ttl', member: 'm1', compartment: 'c3' });
    assert.ok(ttl.active && ttl.leftMs > 14 * 60 * 1000 && ttl.leftMs <= 15 * 60 * 1000, JSON.stringify(ttl));
    assert.equal(E.run({ op: 'pii-extend', member: 'm1', compartment: 'c3' }).error, 'TOO_EARLY_TO_EXTEND');
    // 시험용 만료 조작 명령은 run 입구로 닿지 않는다(배포본 닫힌 실패)
    assert.equal(E.run({ op: 'pii-test-expire', member: 'm1', compartment: 'c3', leftMs: 60_000 }).error, 'UNKNOWN_OP');
    if (E === fallback) {
      // 만료 2분 전 1회 연장은 JS 시험 훅으로(네이티브 상세는 cargo test가 검증)
      assert.equal(fallback.testHooks.setClipboardLeft('m1', 'c3', 60_000), true);
      assert.ok(E.run({ op: 'pii-extend', member: 'm1', compartment: 'c3' }).leftMs > 15 * 60 * 1000);
      assert.equal(E.run({ op: 'pii-extend', member: 'm1', compartment: 'c3' }).error, 'ALREADY_EXTENDED');
      assert.equal(fallback.testHooks.timerArmed(), true, '유휴 만료 타이머 예약');
    }
    // AUTH_CHANGED: 두 풀 모두 소거
    const all = E.run({ op: 'pii-clear', scope: 'all' });
    assert.ok(all.clearedGateway >= 1 && all.clearedClipboard >= 1);
    assert.deepEqual([E.run({ op: 'pii-pools' }).gateway, E.run({ op: 'pii-pools' }).clipboard], [0, 0]);
  });
}

nativeTest('성능: 1층 PII 4KB 한국어 텍스트 < 5ms (N-API 동기 호출 중앙값)', () => {
  const unit = '대표자: 홍길동 연락처 010-1234-5678 주소: 서울특별시 강남구 테헤란로 123 메일 kim@example.com 오늘 회의는 3시에 시작합니다. 카드 4111-1111-1111-1111 결제. ';
  let text = '';
  while (Buffer.byteLength(text) < 4096) text += unit;
  while (Buffer.byteLength(text) > 4096) text = text.slice(0, -1);
  assert.ok(Buffer.byteLength(text) <= 4096 && Buffer.byteLength(text) > 4000);
  for (let i = 0; i < 5; i++) assert.equal(run({ op: 'pii-detect', text }).ok, true);
  const SECRETS = ['010-1234-5678', 'kim@example.com', '4111-1111-1111-1111'];
  const times = [];
  for (let i = 0; i < 50; i++) {
    const t = process.hrtime.bigint();
    const m = run({ op: 'pii-mask', text, mode: 'gateway' });
    times.push(Number(process.hrtime.bigint() - t) / 1e6);
    // 매 반복 성공 · 실제 치환 확인(시간 측정 밖에서) — 실패 응답이 빨라서 통과하는 일이 없게
    assert.equal(m.ok, true, `반복 ${i}: ${JSON.stringify(m).slice(0, 300)}`);
    assert.equal(typeof m.masked, 'string', `반복 ${i}: masked 없음`);
    assert.ok(m.masked.includes('⟪PII_'), `반복 ${i}: 센티넬 없음`);
    for (const v of SECRETS) assert.ok(!m.masked.includes(v), `반복 ${i}: ${v} 미치환`);
    assert.equal(run({ op: 'pii-clear', handle: m.handle }).cleared, true, `반복 ${i}: 풀 비우기 실패`);
  }
  times.sort((a, b) => a - b);
  const median = times[25];
  console.log(`# PII 4KB mask median ${median.toFixed(3)} ms, p95 ${times[47].toFixed(3)} ms`);
  fs.writeFileSync(path.join(TMP_C, '..', 'synk-shield-pii-perf.json'), JSON.stringify({ bytes: Buffer.byteLength(text), medianMs: median, p95Ms: times[47] }));
  assert.ok(median < 5, `median ${median}ms`);
});

nativeTest('배포 .node 클립보드 · PII 공개 API(비파괴) + 시험용 명령 부재(닫힌 실패 UNKNOWN_OP) + 금고 testCrashAt 훅 부재', () => {
  // 배포 릴리스 빌드에는 OS 클립보드를 쓰거나 만료를 조작하는 시험 명령이 없어야 한다(보안 단언)
  for (const op of ['clipboard-test-set', 'clipboard-test-read', 'pii-test-expire']) {
    const r = run({ op, text: 'x', marker: 'none', member: 'mK', compartment: 'c1', leftMs: 1 });
    assert.equal(r.ok, false, op);
    assert.equal(r.error, 'UNKNOWN_OP', op);
  }
  // 금고 강제 실패 훅(testCrashAt)도 릴리스에서 빠져 있어야 한다: 넘겨도 TEST_CRASH 없이 평소대로 격리된다
  const vroot = tmp(), src = tmp();
  for (const at of ['renaming', 'committed']) {
    const v = makeVictim(src, `hook-${at}.exe`);
    const r = run({ op: 'quarantine', vaultRoot: vroot, member: 'mK', compartment: 'c1', path: v.f, testCrashAt: at });
    assert.notEqual(r.error, 'TEST_CRASH', `testCrashAt=${at}: 배포 .node에 시험 훅이 살아 있다`);
    assert.equal(r.ok, true, `testCrashAt=${at}: ${JSON.stringify(r)}`);
    assert.ok(!fs.existsSync(v.f), `testCrashAt=${at}: 원본이 남았다`);
    assert.equal(fs.existsSync(path.join(vroot, 'quarantine', 'journal', `${r.id}.json`)), false, `testCrashAt=${at}: 저널이 남았다`);
  }
  assert.equal(run({ op: 'vault-list', vaultRoot: vroot, member: 'mK', compartment: 'c1' }).items.length, 2);
  // 바이너리 안에도 시험 훅 표지 문자열이 없어야 한다(코드가 컴파일에서 빠졌는지)
  const bin = fs.readFileSync(NODE_PATH);
  for (const marker of ['TEST_CRASH', 'testCrashAt']) assert.equal(bin.includes(Buffer.from(marker)), false, `배포 .node에 ${marker} 문자열이 남았다`);
  // 읽기 전용 상태 조회: 클립보드 내용을 바꾸지 않는다
  const i = run({ op: 'clipboard-inspect' });
  assert.equal(i.ok, true, JSON.stringify(i));
  assert.ok(Number.isInteger(i.seq) && Number.isInteger(i.count));
  assert.equal(run({ op: 'clipboard-inspect' }).seq, i.seq, '조회가 클립보드 순번을 바꿨다');
  // 클립보드 풀 공개 API: 가림 → 같은 칸만 복원 → 비우기 → TTL
  const m = run({ op: 'pii-mask', mode: 'clipboard', member: 'mK', compartment: 'c1', text: '대표자: 홍길동, 연락처 010-2468-1357' });  // 공개허용: PII 시험용 가상 번호
  assert.ok(m.ok && !m.masked.includes('010-2468-1357'));  // 공개허용: PII 시험용 가상 번호
  assert.equal(run({ op: 'pii-unmask', mode: 'clipboard', member: 'mK', compartment: 'c2', text: m.masked }).restoredCount, 0, '다른 칸 풀로 복원');
  assert.equal(run({ op: 'pii-unmask', mode: 'clipboard', member: 'mK', compartment: 'c1', text: m.masked }).text, '대표자: 홍길동, 연락처 010-2468-1357');  // 공개허용: PII 시험용 가상 번호
  assert.equal(run({ op: 'pii-ttl', member: 'mK', compartment: 'c1' }).active, true);
  assert.equal(run({ op: 'pii-clear', scope: 'clipboard', member: 'mK', compartment: 'c1' }).cleared, true);
  assert.equal(run({ op: 'pii-ttl', member: 'mK', compartment: 'c1' }).active, false);
  assert.equal(run({ op: 'pii-unmask', mode: 'clipboard', member: 'mK', compartment: 'c1', text: m.masked }).restoredCount, 0);
  // 가드 끄기는 켜지 않은 상태에서도 정상 응답, 이벤트 조회는 읽기 전용
  assert.equal(run({ op: 'clipboard-guard', on: false }).ok, true);
  assert.equal(run({ op: 'clipboard-poll' }).ok, true);
});

nativeTest('실제 클립보드 시험의 원문 전달 통로: 표준 입출력으로만 오가고 한글 · 빈칸 · 따옴표가 그대로다(클립보드는 건드리지 않음)', () => {
  const t = "  연락처 '작은' \"큰\" $env:PATH `백틱`\r\n둘째 줄\t끝 ";
  assert.equal(psText.read(ps(`${PS_STDIN_TEXT}; ${PS_STDOUT_TEXT}`, psText.send(t))), t);
  const src = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8');
  const marker = 'Set-Clipboard ' + '-Value ';
  assert.deepEqual(src.split(marker).slice(1).map(x => x.slice(0, 2)), ['$t'], '클립보드 원문을 명령줄 인자로 넘기는 곳이 있다');
});

/* 실제 OS 클립보드 덮어쓰기 시험: SYNK_SHIELD_LIVE_CLIPBOARD_TEST=1일 때만 등록한다(기본 실행은 사용자 클립보드를 건드리지 않는다) */
if (HAVE_NATIVE && LIVE_CLIPBOARD) {
  test('실제 클립보드(선택 실행): 가림 · 기록 제외 표식 · 직접 복원 뒤 원래 텍스트로 안전 복원', () => {
    const before = run({ op: 'clipboard-inspect' });
    // 비밀번호 관리자 표식이 있거나 텍스트가 아닌 내용(그림 · 파일)이면 손대지 않고 멈춘다
    assert.equal(before.skip, null, '보호 표식이 있는 클립보드라 시험을 멈췄다');
    const kinds = ps("Add-Type -AssemblyName System.Windows.Forms; $d=[Windows.Forms.Clipboard]::GetDataObject(); if ($d) { ($d.GetFormats() -join ',') } else { '' }");
    assert.ok(!/Bitmap|FileDrop|PNG|DeviceIndependentBitmap/i.test(kinds), `텍스트가 아닌 클립보드(${kinds})라 시험을 멈췄다`);
    const getText = () => psText.read(ps(`$t = Get-Clipboard -Raw; ${PS_STDOUT_TEXT}`));
    const saved = getText();
    const setText = t => ps(`${PS_STDIN_TEXT}; Set-Clipboard -Value $t`, psText.send(t));
    try {
      const text = '대표자: 홍길동, 연락처 010-2468-1357';  // 공개허용: PII 시험용 가상 번호
      setText(text);
      const i = run({ op: 'clipboard-inspect' });
      assert.ok(i.count >= 1, JSON.stringify(i));
      setText(text + ' 추가');
      assert.equal(run({ op: 'clipboard-mask', seq: i.seq, member: 'mK', compartment: 'c1' }).error, 'CLIPBOARD_CHANGED');
      setText(text);
      const m = run({ op: 'clipboard-mask', seq: run({ op: 'clipboard-inspect' }).seq, member: 'mK', compartment: 'c1' });
      assert.equal(m.ok, true, JSON.stringify(m));
      const after = getText();
      assert.ok(!after.includes('010-2468-1357') && after.includes('⟪PII_'));  // 공개허용: PII 시험용 가상 번호
      assert.equal(run({ op: 'clipboard-restore', member: 'mK', compartment: 'c2' }).restoredCount, 0);
      assert.ok(run({ op: 'clipboard-restore', member: 'mK', compartment: 'c1' }).restoredCount >= 1);
      assert.equal(getText(), text);
    } finally {
      run({ op: 'pii-clear', scope: 'clipboard', member: 'mK', compartment: 'c1' });
      if (saved) setText(saved);
    }
  });
}

// ───────────── 5. URL ─────────────
nativeTest('1단계 URL 기본 안전 규칙: Rust와 JS 폴백 판정 일치 + 대표 판정', () => {
  const urls = ['https://www.naver.com/news', 'https://m.kakaobank.com', 'javascript:alert(1)', 'data:text/html,hi', 'https://user:pw@example.com', 'https://naver.com@evil.example',
    'http://192.168.0.1/admin', 'http://10.0.0.5', 'http://[::1]/', 'http://2130706433/', 'http://0x7f.0.0.1/', 'http://localhost:3000', 'https://nav3r.com/login', 'https://naver.com.secure-login.xyz/',
    'https://bit.ly/abc', 'https://me2.do/xyz', 'https://xn--80ak6aa92e.com', 'https://example.com:8443/', 'https://kakao-help.top/', 'https://gooogle.com', 'https://paypa1.com', 'https://github.com/synk',
    'http://example.com', 'https://аpple.com', 'https://kbstar-login.click', 'ftp://files.example.com', 'https://www.gov.kr', 'https://coupang.com.event-win.icu', 'https://toss.im', 'not a url at all',
    // 자격 증명 가림(비웹 스킴 · 해석 실패 · 안쪽 주소), 전각 · 한중일 점 호스트, 깨진 IPv4
    'postgresql://admin:S3cret@db.example:5432/app', 'jdbc:mysql://root:S3cret@db/x', 'https://user:S3cret@exa mple.com/', 'https://user:S3/cr?et#x@example.com/', 'redis://:S3/cret@cache.example', 'user:S3cret@example.com/x',
    'view-source:https://user:S3cret@example.com', 'https://example.com/?next=https://user:S3cret@evil.example/', 'https://user:S3cret＠example.com/', 'mailto:help@example.com', 'https://[::1]/@x',
    'http://ｌｏｃａｌｈｏｓｔ/', 'http://127。0。0。1/', 'http://127．0．0．1/', 'http://127｡0｡0｡1/', 'https://ｎav3r.com/', 'https://naver。com。evil.xyz/', 'https://www。naver。com/', 'https://a／b.com/',
    'https://192.168.1.09', 'https://08/', 'https://example.09/', 'https://256.1.1.1/', 'https://1.2.3.4.5/'];
  const n = run({ op: 'check-urls', urls }).results;
  const j = fallback.checkUrls(urls).results;
  assert.deepEqual(n.map(x => [x.url, x.verdict, x.reasons]), j.map(x => [x.url, x.verdict, x.reasons]));
  assert.equal(n.length, urls.length);
  // 결과 url 필드는 자격 증명을 가릴 수 있으므로(https://***@…) 원래 URL이 아니라 순서(색인)로 짝짓는다
  const v = Object.fromEntries(urls.map((u, i) => [u, n[i].verdict]));
  assert.ok(!n[urls.indexOf('https://user:pw@example.com')].url.includes('user:pw'), '결과에 URL 자격 증명이 그대로 남았다');
  assert.ok(!JSON.stringify(n).includes('S3') && !JSON.stringify(n).includes('cret'), '판정 사유와 상관없이 비밀번호가 결과에 남지 않는다');
  for (const u of ['http://ｌｏｃａｌｈｏｓｔ/', 'http://127。0。0。1/', 'https://ｎav3r.com/', 'https://192.168.1.09', 'https://08/']) assert.equal(v[u], 'block', u);
  for (const bad of [['https://naver.com', null], [1], [{}]]) assert.equal(run({ op: 'check-urls', urls: bad }).error, 'INVALID_ARGUMENT');
  for (const u of ['https://www.naver.com/news', 'https://m.kakaobank.com', 'https://github.com/synk', 'https://toss.im', 'https://www.gov.kr']) assert.equal(v[u], 'safe', u);
  for (const u of ['javascript:alert(1)', 'https://user:pw@example.com', 'https://naver.com@evil.example', 'http://192.168.0.1/admin', 'http://2130706433/', 'https://nav3r.com/login', 'https://naver.com.secure-login.xyz/', 'https://gooogle.com', 'https://аpple.com', 'https://coupang.com.event-win.icu']) assert.equal(v[u], 'block', u);
  for (const u of ['https://bit.ly/abc', 'https://example.com:8443/', 'http://example.com', 'https://kakao-help.top/', 'https://xn--80ak6aa92e.com']) assert.equal(v[u], 'caution', u);
});

// ───────────── 6. 브리지 · IPC · 폴백 · 닫힌 실패 ─────────────
const DESIGN_CHANNELS = ['synk:shield-snapshot', 'synk:shield-scan-host', 'synk:shield-scan-path', 'synk:shield-scan-mcp', 'synk:shield-approve-mcp-pin', 'synk:shield-pii-mask', 'synk:shield-pii-unmask', 'synk:shield-pii-clear', 'synk:shield-quarantine-act', 'synk:shield-config-and-bundles'];

test('마스터 G1: 요청 IPC 정확히 10개 + 알림 2개, 등록 명세와 일치, 로그인 회원 전용 · 닫힌 인자', async () => {
  assert.deepEqual([...bridgeMod.REQUEST_CHANNELS], DESIGN_CHANNELS);
  assert.deepEqual([...bridgeMod.ALERT_CHANNELS], ['synk:shield-progress', 'synk:shield-alert']);
  const manifest = require(path.join(SHIELD, 'js', 'shield.manifest.cjs'));
  assert.equal(manifest.id, 'shield');
  assert.equal(manifest.menuKey, 'pc');
  assert.deepEqual([...manifest.ipc.channels], DESIGN_CHANNELS);
  for (const k of ['checkUrls', 'piiMask', 'piiUnmask']) assert.equal(typeof manifest.provides[k], 'function');
  assert.equal(typeof manifest.wipeMember, 'function');
  assert.equal(typeof manifest.wipeCompartment, 'function');
  // 설계서 5.2절 표의 채널 이름과도 대조
  const design = fs.readFileSync(path.join(ROOT, 'docs', 'SHIFT', '신규5종_20261209', 'WaveB_SYNK_Shield_초기설계_20261209.md'), 'utf8');
  const table = [...design.matchAll(/^\| \d+ \| `(synk:shield-[a-z-]+)` \|/gm)].map(m => m[1]);
  assert.deepEqual(table, DESIGN_CHANNELS);
  const registered = [];
  let account = null;
  const b = bridgeMod.createShieldBridge({ ipcMain: { handle: c => registered.push(c) }, getAccount: () => account, platform: 'darwin', loadFallback: undefined, paths: { userData: tmp(), localAppData: tmp() } });
  assert.deepEqual(b.register(), DESIGN_CHANNELS);
  // 10개 요청 계약 + 데이터 변경 없는 보조 채널(Windows 보안 열기) 하나
  assert.deepEqual([...bridgeMod.AUX_CHANNELS], ['synk:shield-open-windows-security']);
  assert.deepEqual(registered, [...DESIGN_CHANNELS, ...bridgeMod.AUX_CHANNELS]);
  assert.equal((await b.handlers['synk:shield-snapshot']({}, {})).error, 'LOGIN_REQUIRED');
  account = { memberHash: 'mI', compartmentId: 'c1' };
  assert.equal((await b.handlers['synk:shield-snapshot']({}, { compartmentId: 'evil' })).error, 'INVALID_ARGUMENT', '렌더러가 칸을 보낼 수 없다');
  assert.equal((await b.handlers['synk:shield-pii-mask']({}, { text: 'x'.repeat(200 * 1024 + 1), mode: 'preview' })).error, 'INVALID_ARGUMENT');
  assert.equal((await b.handlers['synk:shield-scan-path']({}, { action: 'start', path: 'C:\\x' })).error, 'INVALID_ARGUMENT', '렌더러 경로 문자열 수신 0');
});

test('macOS · 개발 빌드: JS 폴백 3모드 + checkUrls, 「기본 가림으로 동작 중」 · 트레이 「보호 꺼짐」', async () => {
  const b = bridgeMod.createShieldBridge({ getAccount: () => ({ memberHash: 'mF', compartmentId: 'c1' }), platform: 'darwin', paths: { userData: tmp(), localAppData: tmp() } });
  const info = await b.engineInfo();
  assert.equal(info.mode, 'fallback');
  assert.equal(info.tray, '보호 꺼짐');
  const snap = await b.handlers['synk:shield-snapshot']({}, {});
  assert.equal(snap.engine.notice, '기본 가림으로 동작 중');
  const m = await b.provides.piiEngine.mask('연락처 010-1234-5678', { mode: 'gateway' });
  assert.ok(m.masked.includes('⟪PII_'));
  assert.equal((await b.provides.piiEngine.unmask(m.handle, m.masked)).text, '연락처 010-1234-5678');
  await assert.rejects(b.provides.piiEngine.unmask(m.handle, '⟪PII_deadbeef:연락처:1⟫'), e => e.code === 'EGRESS_UNMASK_FAILED');
  assert.equal((await b.provides.checkUrls(['https://nav3r.com'])).results[0].verdict, 'block');
  const prev = await b.handlers['synk:shield-pii-mask']({}, { text: '메일 a@example.com', mode: 'preview' });
  assert.equal((await b.handlers['synk:shield-pii-unmask']({}, { text: prev.masked })).text, '메일 a@example.com');
  await b.handlers['synk:shield-pii-clear']({}, {});
  assert.equal((await b.handlers['synk:shield-pii-unmask']({}, { text: prev.masked })).restoredCount, 0);
});

nativeTest('Windows 배포본: .node · .sha256 누락 · 불일치는 폴백 없이 EGRESS_GUARD_DOWN, SYNK_SHIELD_NATIVE=0 무시, 실행 중 오류도 폴백 0', async () => {
  const dir = tmp();
  const mod = path.join(dir, 'shield-win-x64.node'), sha = path.join(dir, 'shield-win-x64.sha256');
  const mk = extra => bridgeMod.createShieldBridge({ getAccount: () => ({ memberHash: 'mP', compartmentId: 'c1' }), platform: 'win32', packaged: true, env: { SYNK_SHIELD_NATIVE: '0' }, native: { modulePath: mod, shaPath: sha, ...extra }, paths: { userData: tmp(), localAppData: tmp() } });
  // 누락
  let b = mk();
  assert.equal((await b.engineInfo()).mode, 'down');
  await assert.rejects(b.provides.piiEngine.mask('010-1234-5678'), e => e.code === 'EGRESS_GUARD_DOWN');
  assert.equal((await b.provides.checkUrls(['https://a.com'])).error, 'EGRESS_GUARD_DOWN');
  const snap = await b.handlers['synk:shield-snapshot']({}, {});
  assert.equal(snap.engine.notice, bridgeMod.COPY.integrity);
  assert.equal(snap.protection.tray, '보호 꺼짐');
  // 불일치(백신 오탐 격리 · 변조)
  fs.copyFileSync(NODE_PATH, mod);
  fs.writeFileSync(sha, '0'.repeat(64));
  b = mk();
  assert.equal((await b.engineInfo()).mode, 'down');
  await assert.rejects(b.provides.piiEngine.mask('010-1234-5678'), e => e.code === 'EGRESS_GUARD_DOWN');
  // 정상 핀
  fs.copyFileSync(SHA_PATH, sha);
  b = mk();
  assert.equal((await b.engineInfo()).mode, 'native', 'SYNK_SHIELD_NATIVE=0은 배포본에서 무시');
  const ok = await b.provides.piiEngine.mask('연락처 010-1234-5678');
  assert.ok(ok.masked.includes('⟪PII_'));
  // 실행 중 엔진 오류 → 다른 엔진으로 바꿔 타지 않음
  const broken = { run: () => '{"ok":true}', runScanAsync: async () => '{}', runPiiAsync: async () => { throw new Error('boom'); } };
  b = mk({ loader: () => broken });
  await assert.rejects(b.provides.piiEngine.mask('010-1234-5678'), e => e.code === 'EGRESS_GUARD_DOWN');
  const slow = { ...broken, runPiiAsync: () => new Promise(() => {}) };
  b = mk({ loader: () => slow });
  await assert.rejects(b.provides.piiEngine.mask('010-1234-5678'), e => e.code === 'EGRESS_GUARD_DOWN');
});

nativeTest('IPC 9 전 동작 호스트 확인 · 1회용 pickId(5분) · 세대 번호 · AUTH_CHANGED 두 풀 소거', async () => {
  const local = tmp(), userData = tmp(), src = tmp(TMP_D);
  let clock = Date.now();
  const confirms = [];
  let answer = false;
  let picked = null;
  const alerts = [];
  const ipcRules = path.join(tmp(), 'yara-core.bundle');
  fs.writeFileSync(ipcRules, 'rule SYNK_TEST_IPC { meta: severity = "danger" strings: $m = "SYNK-IPC-MARKER-55" condition: $m }');
  let account = { memberHash: 'mQ', compartmentId: 'c1' };
  const b = bridgeMod.createShieldBridge({
    getAccount: () => account, platform: 'win32', packaged: true, native: { modulePath: NODE_PATH, shaPath: SHA_PATH },
    paths: { userData, localAppData: local }, now: () => clock, confirm: async x => { confirms.push(x.kind); return answer; }, pickPath: async () => picked,
    // 브리지는 검증한 사본 엔진을 쓰므로 시험 규칙도 업데이터 yara-core 번들 경로로 넣는다(번들 → 엔진 규칙 연결 확인)
    updater: { payloadPath: id => (id === 'yara-core' ? ipcRules : null), status: () => ({}) },
    send: (c, p) => alerts.push([c, p]),
  });
  const f = path.join(src, 'bad.cmd');
  fs.writeFileSync(f, '@echo SYNK-IPC-MARKER-55');
  picked = f;
  const p = await b.handlers['synk:shield-scan-path']({}, { action: 'pick', kind: 'file' });
  assert.ok(p.pickId && p.name === 'bad.cmd', JSON.stringify(p));
  // 렌더러로 가는 값은 모든 문자열(키 포함)을 재귀로 훑어 원본 폴더 · 금고 루트 경로가 하나도 없어야 한다
  const leakRoots = [src, local, userData];
  assertNoPathLeak(p, leakRoots, 'pick 응답');
  const s = await b.handlers['synk:shield-scan-path']({}, { action: 'start', pickId: p.pickId, mode: 'yara' });
  assert.equal(s.ok, true);
  assertNoPathLeak(s, leakRoots, 'scan start 응답');
  assert.equal((await b.handlers['synk:shield-scan-path']({}, { action: 'start', pickId: p.pickId, mode: 'yara' })).error, 'PICK_EXPIRED', '1회용');
  await b.waitScans();
  const done = alerts.find(([c, x]) => c === 'synk:shield-progress' && x.scanId === s.scanId)[1];
  const finding = done.findings.find(x => x.status === 'danger');
  assert.ok(finding, JSON.stringify(done).slice(0, 300));
  assert.ok(assertNoPathLeak(done, leakRoots, 'scan done 진행 알림') > 0, '진행 알림에 문자열이 하나도 없다');
  // 확인 거절 → 아무것도 하지 않음
  answer = false;
  assert.equal((await b.handlers['synk:shield-quarantine-act']({}, { action: 'quarantine', targetId: finding.findingId })).error, 'CANCELLED');
  assert.ok(fs.existsSync(f));
  answer = true;
  const q = await b.handlers['synk:shield-quarantine-act']({}, { action: 'quarantine', targetId: finding.findingId });
  assert.equal(q.ok, true);
  assert.ok(!fs.existsSync(f));
  answer = false;
  assert.equal((await b.handlers['synk:shield-quarantine-act']({}, { action: 'restore', targetId: q.id })).error, 'CANCELLED');
  assert.equal((await b.handlers['synk:shield-quarantine-act']({}, { action: 'delete', targetId: q.id })).error, 'CANCELLED');
  answer = true;
  const r = await b.handlers['synk:shield-quarantine-act']({}, { action: 'restore', targetId: q.id });
  assert.equal(r.ok, true);
  assert.deepEqual(confirms.filter(k => ['quarantine', 'restore', 'delete'].includes(k)), ['quarantine', 'quarantine', 'restore', 'delete', 'restore']);
  assertNoPathLeak(q, leakRoots, 'quarantine-act 격리 응답');
  assertNoPathLeak(r, leakRoots, 'quarantine-act 복원 응답');
  // pickId 5분 만료
  picked = src;
  const p2 = await b.handlers['synk:shield-scan-path']({}, { action: 'pick', kind: 'dir' });
  clock += 5 * 60 * 1000 + 1;
  assert.equal((await b.handlers['synk:shield-scan-path']({}, { action: 'start', pickId: p2.pickId })).error, 'PICK_EXPIRED');
  // 확인하지 못함 닫기
  const unknownF = (await b.handlers['synk:shield-snapshot']({}, {})).findings;
  assert.ok(Array.isArray(unknownF));
  // AUTH_CHANGED: 두 풀 모두 소거 + 렌더러 초기화 알림 + 이전 세대 결과 폐기
  await b.provides.piiEngine.mask('연락처 010-9999-0000');
  await b.handlers['synk:shield-pii-mask']({}, { text: '연락처 010-9999-0001', mode: 'preview' });  // 공개허용: PII 시험용 가상 번호
  assert.ok((await b.diagnostics.pools()).gateway >= 1);
  const hostScan = await b.handlers['synk:shield-scan-host']({}, { includeBrowserExt: false });
  await b.lifecycle.accountChanged();
  await b.waitScans();
  const pools = await b.diagnostics.pools();
  assert.deepEqual([pools.gateway, pools.clipboard], [0, 0]);
  assert.ok(alerts.some(([c, x]) => c === 'synk:shield-alert' && x.code === 'AUTH_CHANGED'));
  assert.ok(!alerts.some(([c, x]) => c === 'synk:shield-progress' && x.scanId === hostScan.scanId), '전환 뒤 도착한 결과는 버린다');
  // 이 시험 동안 렌더러로 보낸 모든 알림 전체에도 로컬 경로가 없어야 한다
  assertNoPathLeak(alerts, leakRoots, '렌더러 알림 전체');
  run({ op: 'rules-reset' });
});

nativeTest('신호등 4상태: 확인하지 못함은 절대 초록 아님, 닫으면 해제, 주의 · 위험 우선, BUNDLE_STALE은 주의', () => {
  const lvl = (items, bundleStale = false) => run({ op: 'signal', items, bundleStale }).level;
  assert.equal(lvl([{ status: 'ok' }, { status: 'unknown' }]), 'unknown');
  assert.notEqual(run({ op: 'signal', items: [{ status: 'unknown' }] }).color, '#16A34A');
  assert.equal(lvl([{ status: 'unknown', dismissed: true }]), 'safe');
  assert.equal(lvl([{ status: 'mystery' }]), 'unknown');
  assert.equal(lvl([{ status: 'caution' }, { status: 'unknown' }]), 'caution');
  assert.equal(lvl([{ status: 'danger' }, { status: 'caution' }]), 'danger');
  assert.equal(lvl([{ status: 'ok' }], true), 'caution');
});

nativeTest('PC 통합 감사: 등록 백신 조회 + 비활성 브라우저 확장 제외 + pc-audit 병합 < 4초', async () => {
  const ud = tmp();
  const prof = path.join(ud, 'Default');
  const mkExt = (id, ver, manifest) => { const d = path.join(prof, 'Extensions', id, ver); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'manifest.json'), JSON.stringify(manifest)); };
  mkExt('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '1.0.0_0', { name: 'Active Risky', version: '1.0.0', permissions: ['cookies', 'webRequest'], host_permissions: ['<all_urls>'] });
  mkExt('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', '2.0.0_0', { name: 'Disabled Risky', version: '2.0.0', permissions: ['cookies', 'debugger'], host_permissions: ['<all_urls>'] });
  mkExt('cccccccccccccccccccccccccccccccc', '3.1_0', { name: '__MSG_appName__', default_locale: 'en', version: '3.1', permissions: ['storage'] });
  fs.mkdirSync(path.join(prof, 'Extensions', 'cccccccccccccccccccccccccccccccc', '3.1_0', '_locales', 'ko'), { recursive: true });
  fs.writeFileSync(path.join(prof, 'Extensions', 'cccccccccccccccccccccccccccccccc', '3.1_0', '_locales', 'ko', 'messages.json'), JSON.stringify({ appName: { message: '메모 도우미' } }));
  fs.writeFileSync(path.join(prof, 'Preferences'), JSON.stringify({ extensions: { settings: { aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa: { state: 1 }, bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb: { state: 0 } } } }));
  fs.writeFileSync(path.join(prof, 'Secure Preferences'), JSON.stringify({ extensions: { settings: { cccccccccccccccccccccccccccccccc: { disable_reasons: [] } } } }));
  const t0 = Date.now();
  const r = await runScan({ op: 'host-scan', roots: [{ browser: 'Chrome', userData: ud }], pcAudit: { checks: [{ id: 'firewall', status: 'ok' }, { id: 'bitlocker', status: 'warn' }] } });
  const ms = Date.now() - t0;
  assert.equal(r.ok, true);
  assert.ok(ms < 4000, `${ms}ms`);
  const ext = r.items.filter(i => i.kind === 'browser-extension');
  assert.deepEqual(ext.map(e => e.name).sort(), ['Active Risky', '메모 도우미']);
  assert.equal(ext.find(e => e.name === 'Active Risky').status, 'caution');
  assert.ok(r.items.some(i => i.kind === 'antivirus'), '보안 센터 등록 백신 행');
  assert.equal(r.items.find(i => i.id === 'bitlocker').status, 'caution');
  assert.equal(r.signal.level, 'caution');
});

nativeTest('브라우저 확장: 접근 거부(ACL)로 열거하지 못한 프로필 루트 · 프로필은 사라지지 않고 「확인하지 못함」으로 남고, roots가 배열이 아니면 거절', async () => {
  const ud = tmp();
  const prof = path.join(ud, 'Default');
  fs.mkdirSync(prof);
  fs.writeFileSync(path.join(prof, 'Preferences'), '{}');
  const scan = () => run({ op: 'host-browser-ext', roots: [{ browser: 'Chrome', userData: ud }] }).extensions.map(e => [e.status, e.code, e.reason, e.profile]);
  // Everyone(S-1-1-0)에 목록 읽기(RD)만 잠깐 거부한다
  const denied = dir => {
    execFileSync('icacls.exe', [dir, '/deny', '*S-1-1-0:(RD)'], { windowsHide: true });
    try { return scan(); } finally { execFileSync('icacls.exe', [dir, '/remove:d', '*S-1-1-0'], { windowsHide: true }); }
  };
  assert.deepEqual(scan(), []);
  assert.deepEqual(denied(prof), [['unknown', 'EXTENSION_UNINSPECTABLE', 'PROFILE_UNREADABLE', 'Default']]);
  assert.deepEqual(denied(ud), [['unknown', 'EXTENSION_UNINSPECTABLE', 'PROFILE_ROOT_UNREADABLE', null]]);
  assert.deepEqual(scan(), []);
  for (const op of ['host-browser-ext', 'host-scan']) assert.equal((await runScan({ op, roots: { browser: 'Chrome', userData: ud } })).error, 'INVALID_ARGUMENT', op);
});

nativeTest('스캔 풀(2)과 PII 풀(8) 격리: 스캔 풀이 가득 차도 가림은 바로 돈다', async () => {
  const dir = tmp();
  const files = [0, 1, 2].map(i => { const f = path.join(dir, `held${i}.exe`); fs.writeFileSync(f, benignPe(i)); return f; });
  const holds = await Promise.all(files.slice(0, 2).map(f => holdExclusive(f, 2500)));
  const slow = files.slice(0, 2).map(f => runScan({ op: 'scan-path', path: f, backoffMs: [1500, 1500] }));
  await new Promise(r => setTimeout(r, 100));
  const third = await runScan({ op: 'scan-path', path: files[2] });
  assert.equal(third.error, 'busy', '스캔 풀 동시 2 상한');
  const t0 = Date.now();
  const piis = await Promise.all(Array.from({ length: 8 }, (_, i) => runPii({ op: 'pii-detect', text: `연락처 010-1000-${pad(i, 4)}` })));
  assert.ok(piis.every(x => x.ok && x.count === 1));
  assert.ok(Date.now() - t0 < 1000, 'PII 풀은 스캔에 막히지 않는다');
  await Promise.all(slow);
  holds.forEach(h => h.kill());
});

// ───────────── 7. 번들 업데이터 ─────────────
nativeTest('번들: Ed25519 서명 · 종류 바꿔치기 · 만료 · 다운그레이드 · ALREADY_UP_TO_DATE · 컴파일 실패 유지 · 동시 갱신 역전 · 노후', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const dir = tmp();
  let clock = Date.parse('2026-12-09T00:00:00Z');
  const compile = async (_id, buf) => run({ op: 'rules-compile', text: buf.toString('utf8') });
  const u = updaterMod.createUpdater({ dir, publicKeys: [publicKey.export({ type: 'spki', format: 'pem' })], now: () => clock, compile });
  const make = (bundleId, version, payload, expiresAt = '2027-01-08T00:00:00Z') => {
    const buf = Buffer.from(payload);
    const m = { bundleId, version, expiresAt, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
    m.signature = crypto.sign(null, updaterMod.signedMessage(m), privateKey).toString('base64');
    return [m, buf];
  };
  const rule = n => `rule SYNK_BUNDLE_${n} { strings: $a = "bundle-${n}-marker" condition: $a }`;
  let [m, p] = make('yara-core', '2026.12.9', rule(1));
  assert.equal((await u.apply('yara-core', m, p)).code, 'UPDATED');
  assert.equal((await u.apply('yara-core', m, p)).code, 'ALREADY_UP_TO_DATE');
  // 서명 불일치(내용 변조)
  const [m2, p2] = make('yara-core', '2026.12.10', rule(2));
  assert.equal((await u.apply('yara-core', m2, Buffer.from(rule(2) + ' '))).error, 'SIGNATURE_INVALID');
  // 다른 키 서명
  const other = crypto.generateKeyPairSync('ed25519').privateKey;
  assert.equal((await u.apply('yara-core', { ...m2, signature: crypto.sign(null, updaterMod.signedMessage(m2), other).toString('base64') }, p2)).error, 'SIGNATURE_INVALID');
  // 종류 바꿔치기: osv-index로 서명된 번들을 yara-core로, 또는 bundleId만 고쳐 쓰기
  const [mo, po] = make('osv-index', '2026.12.10', '{"schema":1,"entries":[]}');
  assert.equal((await u.apply('yara-core', mo, po)).error, 'SIGNATURE_INVALID');
  assert.equal((await u.apply('yara-core', { ...mo, bundleId: 'yara-core' }, po)).error, 'SIGNATURE_INVALID');
  // 다운그레이드
  const [md, pd] = make('yara-core', '2026.12.8', rule(3));
  assert.equal((await u.apply('yara-core', md, pd)).error, 'BUNDLE_DOWNGRADE');
  // 만료
  const [me, pe] = make('yara-core', '2026.12.11', rule(4), '2026-12-01T00:00:00Z');
  assert.equal((await u.apply('yara-core', me, pe)).error, 'BUNDLE_EXPIRED');
  // 컴파일 실패 → 기존 번들 유지
  const before = fs.readFileSync(u.payloadPath('yara-core'), 'utf8');
  const [mc, pc] = make('yara-core', '2026.12.12', 'rule Broken { condition: $nope }');
  assert.equal((await u.apply('yara-core', mc, pc)).error, 'BUNDLE_COMPILE_FAILED');
  assert.equal(fs.readFileSync(u.payloadPath('yara-core'), 'utf8'), before);
  assert.equal(u.status()['yara-core'].version, '2026.12.9');
  assert.ok(!fs.readdirSync(dir).some(n => n.endsWith('.tmp')));
  // 동시 갱신 역전: 잠금 안에서 다시 읽으므로 최종은 높은 버전
  const [a1, b1] = make('yara-core', '2026.12.20', rule(5));
  const [a2, b2] = make('yara-core', '2026.12.21', rule(6));
  const res = await Promise.all([u.apply('yara-core', a2, b2), u.apply('yara-core', a1, b1)]);
  assert.equal(u.status()['yara-core'].version, '2026.12.21');
  assert.ok(res.some(r => r.error === 'BUNDLE_DOWNGRADE') || res.every(r => r.ok));
  // 노후(BUNDLE_STALE): 오프라인으로 만료일이 지나면 stale
  clock = Date.parse('2027-02-01T00:00:00Z');
  assert.equal(u.status()['yara-core'].stale, true);
  // 내장 기본 번들이 더 새로우면 내장 채택
  const u2 = updaterMod.createUpdater({ dir, publicKeys: [publicKey.export({ type: 'spki', format: 'pem' })], now: () => clock, compile, builtin: { 'yara-core': { version: '2027.1.1', expiresAt: '2027-03-01T00:00:00Z' } } });
  assert.equal(u2.status()['yara-core'].source, 'builtin');
});

// ───────────── 10. 여러 줄 PEM 개인키 본문 · 꼬리글 유출 회귀 ─────────────
// 머리 · 꼬리 줄은 런타임에 조립한다(저장소에 PEM 머리 리터럴을 두지 않는다)
const pemLine = kind => ['-----', kind, ' RSA ', 'PRIVATE', ' KEY', '-----'].join('');
function pemFixture() {
  const body = crypto.randomBytes(48 * 6).toString('base64').match(/.{1,64}/g);
  const block = [pemLine('BEGIN'), ...body, pemLine('END')].join('\n');
  // 본문 줄에서 32자 이상 조각, 꼬리 줄 전체를 유출 표지로 쓴다
  const needles = [...body.map(l => l.slice(0, 32)).filter(n => n.length >= 32), pemLine('END')];
  return { body, block, needles };
}
function pemCases() {
  const { body, block, needles } = pemFixture();
  const once = JSON.stringify({ key: block });
  return [
    ['여러 줄 원문', `설정 메모\n${block}\n끝 문장`, needles, '끝 문장'],
    ['JSON 한 번 직렬화(\\n 이스케이프)', `요청 본문 ${once} 끝`, needles, ' 끝'],
    ['JSON 이중 직렬화(\\\\n 이스케이프)', `로그 ${JSON.stringify(once)} 끝`, needles, ' 끝'],
    ['END 없이 JSON 닫는 따옴표로 끝남', `{"key":"${[pemLine('BEGIN'), ...body].join('\\n')}"}`, needles.slice(0, -1), null],
  ];
}
function assertPemMasked(who, label, masked, needles, tail) {
  for (const n of needles) assert.equal(masked.includes(n), false, `${who} ${label}: 본문 · 꼬리 유출 ${n.slice(0, 12)}… (${masked.slice(0, 200)})`);
  // 본문 Base64 조각(24자 이상 연속)도 남지 않아야 한다
  assert.equal(/[A-Za-z0-9+/]{24,}={0,2}/.test(masked.replace(/⟪PII_[0-9a-f]{8}:[^⟫]+⟫/g, '')), false, `${who} ${label}: Base64 꼬리 잔존 (${masked.slice(0, 200)})`);
  if (tail !== null) assert.ok(masked.endsWith(tail), `${who} ${label}: 뒤 문장 보존 (${masked.slice(-60)})`);
}
for (const [who, E] of [['JS 폴백', { run: q => fallback.run(q) }], ['N-API', { run: q => run(q) }], ['CLI', { run: q => cliJson(q) }]]) {
  const t = who === 'JS 폴백' ? test : who === 'N-API' ? nativeTest : nativeCliTest;
  t(`여러 줄 PEM 개인키: 본문과 꼬리글이 남지 않는다 (${who})`, () => {
    for (const [label, text, needles, tail] of pemCases()) {
      const m = E.run({ op: 'pii-mask', text, mode: 'gateway' });
      assert.equal(m.ok !== false, true, `${who} ${label}: ${JSON.stringify(m).slice(0, 200)}`);
      assertPemMasked(who, label, m.masked, needles, tail);
      if (m.handle && who !== 'CLI') E.run({ op: 'pii-clear', handle: m.handle });
    }
  });
}

// ───────────── 11. 관문 스크립트 자체 회귀(deny.toml · PE 가져오기 · Node 시험 환경 · native 교체 롤백) ─────────────

test('관문 deny.toml 대체 검사: 금지 크레이트 누락 · @버전 · wrappers · 예외 라이선스 밖이면 실패', () => {
  const real = fs.readFileSync(path.join(SHIELD, 'deny.toml'), 'utf8');
  const meta = { packages: [] };
  const ok = gates.denyFallbackCheck(meta, real);
  assert.deepEqual(ok.forbiddenCratesNotInDenyToml, []);
  const drop = real.replace(/^\s*\{ crate = "mio",.*\r?\n/m, '');
  assert.notEqual(drop, real);
  assert.throws(() => gates.denyFallbackCheck(meta, drop), /금지 크레이트 빠짐: mio/);
  assert.throws(() => gates.denyFallbackCheck(meta, real.replace('{ crate = "mio",', '{ crate = "mio@0.8",')), /@버전 축소/);
  assert.throws(() => gates.denyFallbackCheck(meta, real.replace('{ crate = "h2", reason', '{ crate = "h2", wrappers = ["tonic"], reason')), /wrappers 예외/);
  const exc = real.replace('[licenses.private]','exceptions = [{ crate = "foo", allow = ["GPL-3.0"] }]\n[licenses.private]');
  assert.throws(() => gates.denyFallbackCheck(meta, exc), /licenses\.exceptions\(foo\) 허용 밖 라이선스: GPL-3\.0/);
});

test('관문: 이번 빌드 산출물 두 개가 메시지에 없으면 실패 · 시험 전 소스 지문 대조 · 무시된 Rust 시험 · 개별 self-test 실패 · 관찰 출력 모양', () => {
  const art = (name, kind, files, executable = null) => JSON.stringify({ reason: 'compiler-artifact', target: { name, kind: [kind] }, filenames: files, executable });
  const dll = art('shield_napi', 'cdylib', ['D:\\t\\shield_napi.dll', 'D:\\t\\shield_napi.lib']), exe = art('synk-shield-cli', 'bin', ['D:\\t\\synk-shield-cli.exe'], 'D:\\t\\synk-shield-cli.exe');
  assert.deepEqual(gates.artifactsFromMessages([dll, 'noise', exe].join('\n')), { dll: 'D:\\t\\shield_napi.dll', cli: 'D:\\t\\synk-shield-cli.exe' });
  assert.throws(() => gates.artifactsFromMessages(dll), /synk-shield-cli\.exe/);
  assert.throws(() => gates.artifactsFromMessages(exe), /shield_napi\.dll/);
  assert.throws(() => gates.artifactsFromMessages(''), /이전 target\/release 파일은 쓰지 않습니다/);
  const fp = (hash, files) => ({ hash, files });
  gates.assertSameSource(fp('a', []), fp('a', []));
  assert.throws(() => gates.assertSameSource(fp('a', [{ path: 'x.rs', sha256: '1' }]), fp('b', [{ path: 'x.rs', sha256: '2' }])), /시험 시작 뒤 소스가 바뀜\(x\.rs\)/);
  const line = (p, f, i) => `test result: ok. ${p} passed; ${f} failed; ${i} ignored; 0 measured; 0 filtered out; finished in 0.01s`;
  assert.deepEqual(gates.cargoTestProblems(gates.cargoTestSummary([line(3, 0, 0), line(0, 0, 0)].join('\r\n'))), []);
  assert.match(gates.cargoTestProblems(gates.cargoTestSummary([line(3, 0, 0), line(2, 0, 1)].join('\n'))).join(), /무시된 시험 1건/);
  assert.equal(gates.cargoTestProblems(gates.cargoTestSummary('')).length, 1, '요약이 없으면 통과가 아니다');
  const checks = [{ name: 'a', ok: true }, { name: 'b', ok: true }];
  assert.deepEqual(gates.selfTestProblems({ ok: true, checks }), []);
  for (const bad of [{ ok: true, checks: [...checks, { name: 'c', ok: false }] }, { ok: true, checks: [{ name: 'c' }] }, { ok: true, checks: [{ name: 'c', ok: 'true' }] }, { ok: true, checks: [] }, { ok: true }, { ok: false, checks }, { ok: true, checks, partial: true }, null]) {
    assert.ok(gates.selfTestProblems(bad).length, JSON.stringify(bad));
  }
  assert.deepEqual(gates.parseObservation('warn\r\n0|0|41|\r\n'), { tcp: 0, udp: 0, modules: 41, forbiddenModules: [] });
  assert.deepEqual(gates.parseObservation('0|1|41|winhttp.dll,dnsapi.dll').forbiddenModules, ['winhttp.dll', 'dnsapi.dll']);
  for (const bad of ['0|0|41', '0|0', '', '0|0|41||', 'x|0|41|', '0|0|0|', '0|0|41|오류 났음']) assert.throws(() => gates.parseObservation(bad), undefined, JSON.stringify(bad));
});

test('관문: 링크를 거쳐 실행해도 직접 실행으로 보고, 작업 공간 밖 경로 의존 · 쉼표 빠진 deny.toml 배열을 거부한다', () => {
  const self = path.join(ROOT, 'tools', 'check-shield-gates.mjs'), url = pathToFileURL(self).href;
  const link = path.join(tmp(), 'tools');
  fs.symlinkSync(path.join(ROOT, 'tools'), link, 'junction');
  assert.equal(gates.isDirectRun(self, url), true);
  assert.equal(gates.isDirectRun(path.join(link, 'check-shield-gates.mjs'), url), true);
  assert.equal(gates.isDirectRun(fileURLToPath(import.meta.url), url), false);
  assert.equal(gates.isDirectRun(undefined, url), false);
  // 링크만 지운다(대상 tools는 그대로). Windows 정션은 rmdir로, 다른 곳의 심볼릭 링크는 unlink로 지운다 — 리눅스에서 rmdir은 ENOTDIR이다.
  if (process.platform === 'win32') fs.rmdirSync(link); else fs.unlinkSync(link);
  const pkg = (id, source) => ({ id, name: id, version: '1.0.0', source, manifest_path: `D:\\${id}\\Cargo.toml`, license: 'MIT', dependencies: [] });
  const meta = { workspace_members: ['in'], packages: [pkg('in', null), pkg('out', null), pkg('reg', 'registry+https://github.com/rust-lang/crates.io-index')] };
  assert.deepEqual(gates.outsidePathPackages(meta).map(p => p.id), ['out']);
  const real = fs.readFileSync(path.join(SHIELD, 'deny.toml'), 'utf8');
  assert.throws(() => gates.denyFallbackCheck(meta, real), /작업 공간 밖 경로 의존: out/);
  gates.denyFallbackCheck({ ...meta, packages: meta.packages.filter(p => p.id !== 'out') }, real);
  assert.deepEqual(gates.parseDenyToml('a = ["x", "y",]\nb = { c = 1, d = ["z"] }\ne = []\n'), { a: ['x', 'y'], b: { c: 1, d: ['z'] }, e: [] });
  for (const bad of ['a = ["x" "y"]', 'a = [, "x"]', 'a = ["x",, "y"]', 'a = { b = 1 c = 2 }', 'a = ["x"']) assert.throws(() => gates.parseDenyToml(bad), undefined, bad);
});

nativeTest('CLI --hold: 요청 한 줄을 실행해 결과를 낸 뒤 표준 입력이 닫힐 때까지 살아 있다', async () => {
  const child = spawn(CLI, ['run', '--stdin', '--hold'], { stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const exited = new Promise(r => child.on('close', r));
  const first = new Promise(r => child.stdout.once('data', r));
  child.stdin.write('{"op":"pools"}\n');
  assert.equal(JSON.parse(String(await first)).ok, true);
  await new Promise(r => setTimeout(r, 200));
  assert.equal(child.exitCode, null, '관찰할 틈 없이 끝났다');
  child.stdin.end();
  assert.equal(await exited, 0);
});

nativeTest('개인정보 새 경계(문장 끝 주민번호 · 탭 칸 이름 목록 · JSON 탈출 PEM)와 strict 강제 · 회원별 비우기: Rust와 JS 폴백 일치', () => {
  const norm = s => s.replace(/⟪PII_[0-9a-f]{8}:/g, '⟪PII_N:');
  const B = ['-----BEGIN ', 'PRIVATE KEY-----'].join(''), E = ['-----END ', 'PRIVATE KEY-----'].join('');
  const body = `${'AbCdEfGh12'.repeat(5)}\\/${'ZyXwVu98'.repeat(2)}`;
  const cases = [
    ['주민등록번호: 900101 1234567.', ['1234567']],  // 공개허용: PII 시험용 가상 번호
    ['주민등록번호: 900101 1234567.5 배', []],  // 공개허용: PII 시험용 가상 번호
    ['공동대표\t김민수, 박지훈', ['김민수', '박지훈']],
    ['담당자 \t 김민수, 박지훈, 이서연', ['김민수', '박지훈', '이서연']],
    [`{"key":"${B}\\n${body}\\n${body}\\n${E}"}`, ['AbCdEfGh12', 'ZyXwVu98']],
    [`{"key":"${B}\\n${body}\\n${body}"}`, ['AbCdEfGh12', 'ZyXwVu98']],
  ];
  for (const [text, gone] of cases) {
    const a = run({ op: 'pii-mask', text, mode: 'gateway' }), b = fallback.run({ op: 'pii-mask', text, mode: 'gateway' });
    assert.equal(norm(a.masked), norm(b.masked), text.slice(0, 40));
    for (const g of gone) assert.ok(!a.masked.includes(g), `${g} 잔존: ${a.masked}`);
    assert.equal(run({ op: 'pii-unmask', mode: 'gateway', handle: a.handle, text: a.masked }).text, text);
  }
  for (const E2 of [{ run }, fallback]) {
    const m = E2.run({ op: 'pii-mask', mode: 'strict', segments: ['연락처 010-1111-2222', '메일 a@b.example.com'] });
    const un = q => E2.run({ op: 'pii-unmask', handle: m.handle, callId: m.callId, ...q });
    assert.deepEqual(un({ segments: [m.segments[1], m.segments[0]] }).fallbackSegments, [0, 1], '모드를 빼면 strict가 풀렸다');
    assert.equal(un({ segments: [m.segments[0]] }).error, 'EGRESS_UNMASK_FAILED');
    assert.equal(un({ segments: [m.segments[1]], segment: 1 }).error, 'EGRESS_UNMASK_FAILED');
    for (const [member, compartment] of [['mx', 'c1'], ['mx', 'c2'], ['my', 'c1']]) E2.run({ op: 'pii-mask', mode: 'clipboard', member, compartment, text: '연락처 010-1234-5678' });
    assert.equal(E2.run({ op: 'pii-clear', scope: 'member', member: 'mx' }).cleared, 2);
    assert.equal(E2.run({ op: 'pii-ttl', member: 'my', compartment: 'c1' }).active, true);
    assert.equal(E2.run({ op: 'pii-clear', scope: 'member' }).error, 'INVALID_ARGUMENT');
    E2.run({ op: 'pii-clear', scope: 'all' });
  }
});

test('관문 Node 시험: 폴백 허용 스위치를 자식에 넘기지 않고 Windows 성능 지표가 없거나 5ms 이상이면 실패', () => {
  const env = gates.nodeTestEnv({ PATH: 'x', SYNK_SHIELD_ALLOW_FALLBACK_TEST: '1', synk_shield_allow_fallback_test: '1' }, 'D:\\stage');
  assert.equal(Object.keys(env).some(k => k.toUpperCase() === 'SYNK_SHIELD_ALLOW_FALLBACK_TEST'), false);
  assert.equal(env.SYNK_SHIELD_NATIVE_DIR, 'D:\\stage');
  const base = { tests: 3, pass: 3, fail: 0, skipped: 0, todo: 0, cancelled: 0 };
  assert.deepEqual(gates.nodeTestProblems({ ...base, pii4kbMedianMs: 1.2 }, 0, 'win32'), []);
  assert.match(gates.nodeTestProblems({ ...base, pii4kbMedianMs: null }, 0, 'win32').join(), /성능 지표 없음/);
  assert.match(gates.nodeTestProblems({ ...base, pii4kbMedianMs: 5 }, 0, 'win32').join(), /5ms 미만/);
  assert.deepEqual(gates.nodeTestProblems({ ...base, pii4kbMedianMs: null }, 0, 'linux'), []);
});

// 최소 PE32+ 한 구역(.idata) 이미지: 가져오기 설명자 하나(ws2_32.dll)
function tinyPe({ oft = 0x1080, ft = 0x10c0, thunkNames = ['closesocket'], importSize = 40, delay = null } = {}) {
  const buf = Buffer.alloc(0x400);
  buf.writeUInt16LE(0x5a4d, 0);
  buf.writeUInt32LE(0x40, 0x3c);
  buf.writeUInt32LE(0x00004550, 0x40);
  const coff = 0x44, opt = coff + 20, optSize = 240;
  buf.writeUInt16LE(0x8664, coff);
  buf.writeUInt16LE(1, coff + 2);
  buf.writeUInt16LE(optSize, coff + 16);
  buf.writeUInt16LE(0x20b, opt);
  buf.writeUInt32LE(16, opt + 108);
  buf.writeUInt32LE(0x1000, opt + 112 + 8);
  buf.writeUInt32LE(importSize, opt + 112 + 12);
  if (delay) {
    buf.writeUInt32LE(delay.rva, opt + 112 + 13 * 8);
    buf.writeUInt32LE(delay.size, opt + 112 + 13 * 8 + 4);
    // 지연 설명자: DLL 이름만 있고 INT(이름 표) RVA는 delay.intRva(기본 0)
    buf.writeUInt32LE(0x1100, delay.rva - 0x1000 + 0x200 + 4);
    buf.writeUInt32LE(delay.intRva || 0, delay.rva - 0x1000 + 0x200 + 16);
  }
  const sec = opt + optSize;
  buf.write('.idata', sec, 'latin1');
  buf.writeUInt32LE(0x200, sec + 8);   // VirtualSize
  buf.writeUInt32LE(0x1000, sec + 12); // VirtualAddress
  buf.writeUInt32LE(0x200, sec + 16);  // SizeOfRawData
  buf.writeUInt32LE(0x200, sec + 20);  // PointerToRawData
  const raw = rva => rva - 0x1000 + 0x200;
  buf.writeUInt32LE(oft, raw(0x1000));
  buf.writeUInt32LE(0x1100, raw(0x1000) + 12);
  buf.writeUInt32LE(ft, raw(0x1000) + 16);
  buf.write('ws2_32.dll\0', raw(0x1100), 'latin1');
  thunkNames.forEach((n, i) => {
    const hint = 0x1140 + i * 0x20;
    buf.write(`\0\0${n}\0`, raw(hint), 'latin1');
    for (const t of [oft, ft]) if (t) buf.writeUInt32LE(hint, raw(t) + i * 8);
  });
  return buf;
}

test('관문 PE 가져오기 파서: thunk RVA 0 · 빈 심볼 목록 · 디렉터리 구역 넘침은 닫힌 실패', () => {
  const okPe = gates.parsePeImports(tinyPe());
  assert.deepEqual(okPe.dlls.map(d => [d.dll, d.symbols.map(s => s.name)]), [['ws2_32.dll', ['closesocket']]]);
  assert.throws(() => gates.parsePeImports(tinyPe({ oft: 0, ft: 0 })), /thunk RVA 0/);
  assert.throws(() => gates.parsePeImports(tinyPe({ thunkNames: [] })), /심볼 목록이 비어/);
  assert.throws(() => gates.parsePeImports(tinyPe({ importSize: 0x400 })), /구역 경계를 넘음/);
  assert.throws(() => gates.parsePeImports(tinyPe({ oft: 0x11f8, thunkNames: [] })), /구역 경계를 넘음|비어/);
  assert.throws(() => gates.parsePeImports(tinyPe({ delay: { rva: 0x1180, size: 64 } })), /thunk RVA 0/);
  assert.throws(() => gates.parsePeImports(tinyPe({ delay: { rva: 0x11e8, size: 64 } })), /Delay-Load.*구역 경계를 넘음/);
});

test('관문 native 교체: 중간 rename이 실패하면 바이너리와 해시 핀을 원래 쌍으로 되돌린다', () => {
  const dir = tmp(), src = tmp();
  const names = ['a.node', 'a.sha256', 'b.exe'];
  for (const n of names) { fs.writeFileSync(path.join(dir, n), `old-${n}`); fs.writeFileSync(path.join(src, n), `new-${n}`); }
  const plan = names.map(n => [path.join(src, n), dir, n]);
  let calls = 0;
  const flaky = (a, b) => { if (++calls === names.length + 2) throw new Error('주입한 rename 실패'); fs.renameSync(a, b); };
  assert.throws(() => gates.commitReplace(plan, { rename: flaky }), /원래 파일로 되돌림.*주입한 rename 실패/);
  for (const n of names) assert.equal(fs.readFileSync(path.join(dir, n), 'utf8'), `old-${n}`, n);
  assert.deepEqual(fs.readdirSync(dir).sort(), [...names].sort(), '임시 · 백업 파일이 남지 않는다');
  gates.commitReplace(plan);
  for (const n of names) assert.equal(fs.readFileSync(path.join(dir, n), 'utf8'), `new-${n}`, n);
  assert.deepEqual(fs.readdirSync(dir).sort(), [...names].sort());
});

// 비웹 // 스킴 · 인접 카드 · 비밀키 경계: Rust 정본과 JS 폴백 판정 일치
nativeTest('비웹 // 스킴 · 인접 카드: Rust와 JS 폴백 판정 일치', () => {
  const pw = 'p' + 'w';
  const urls = [`postgres://user:${pw}@10.0.0.1/db`, `sftp://user:${pw}@192.168.0.5/x`, `redis://:${pw}@127.0.0.1:6379/0`, 'ssh://0x7f.1/', 'smb://127.0.0.08/share',
    'mongodb://db.internal/app', 'ssh://[::1]/', `redis://user:${pw}@/0`, 'foo:///path', 'sftp://files.example.com/x', 'ssh://evil.example\\@10.0.0.1/', 'file://server/share',
    'ldap://192.168.1.1:389/', 'smb://nav3r.com/x', 'mailto:help@example.com', 'http://192.168.1.09/'];
  const n = run({ op: 'check-urls', urls }).results, j = fallback.checkUrls(urls).results;
  assert.deepEqual(n.map(x => [x.url, x.verdict, x.reasons]), j.map(x => [x.url, x.verdict, x.reasons]));
  for (const i of [0, 1, 2]) for (const want of ['CREDENTIALS_IN_URL', 'PRIVATE_NETWORK', 'UNUSUAL_SCHEME']) assert.ok(n[i].reasons.includes(want), `${urls[i]} ${want}`);
  assert.ok(!JSON.stringify(n).includes(`:${pw}@`));
  assert.ok(n[4].reasons.includes('URL_UNPARSEABLE'));
  assert.equal(n[15].verdict, 'block');
  assert.deepEqual([n[8].verdict, n[9].verdict, n[11].reasons], ['caution', 'caution', ['DANGEROUS_SCHEME']]);
  for (const t of ['4532 0151 1283 0366 4111-1111-1111-1111', '4532-0151-1283-0366 4111 1111 1111 1111']) {
    const req = { op: 'pii-mask', text: t, mode: 'gateway', member: 'm1', compartment: 'c1' };
    assert.equal(run(req).count, 2, t);
    assert.equal(fallback.run(req).count, 2, t);
    assert.deepEqual(fallback.findChecksum(t).filter(h => h.kind === 'card').map(h => [h.start, h.end]), [[0, 19], [20, 39]]);
  }
});

nativeTest('비밀키 경계 · 긴 토큰 · 이중 직렬화 PEM: Rust와 JS 폴백 가린 글 일치', () => {
  const norm = s => s.replace(/⟪PII_[0-9a-f]{8}:/g, '⟪PII_N:');
  const B = '-----BEGIN ' + 'PRIVATE KEY-----', E = '-----END ' + 'PRIVATE KEY-----', R = '-----BEGIN ' + 'RSA PRIVATE KEY-----';
  const b64 = k => crypto.randomBytes(k).toString('base64').slice(0, k), tok = k => crypto.randomBytes(k).toString('base64url').slice(0, k);
  const L = [b64(64), b64(64), b64(40)];
  const cases = [
    JSON.stringify(JSON.stringify({ k: `${B}\n${L.join('\n')}\n${E}\n` })), JSON.stringify(JSON.stringify({ k: `${B}\r\n${L.join('\r\n')}\r\n` })),
    `{"k":"${B}\\\\n${L[0]}\\\\n${L[1]}\\\\n${L[2]}"}`, `${B}\n${L[0]}\nthanks for the help, bye`,
    `${R}\nProc-Type: 4,ENCRYPTED\nComment: user@example.com\n\n${L[0]}\n${L[1]}"}, next`, `${B} ${L[0]}" end`,
    `api_key=${tok(300)}9 trailing`, `"access_token": "${tok(1100)}7a"`, `aws_secret_access_key = ${b64(40)}`, `aws_secret_access_key = ${b64(44)}`,
    `"\\napi_key=${tok(40)}9"`, `client_secret: ${tok(160)}.${tok(30)}1`,
  ];
  for (const t of cases) {
    const req = { op: 'pii-mask', text: t, mode: 'gateway', member: 'm1', compartment: 'c1' };
    const a = norm(run(req).masked), b = norm(fallback.run(req).masked);
    assert.equal(a, b, t.slice(0, 80));
    for (const l of L) if (t.includes(l)) assert.ok(!a.includes(l.slice(0, 24)), `PEM 본문 잔존: ${t.slice(0, 60)}`);
  }
});

// ───────────── 8. MCP · 비밀키 · CVE(조각) ─────────────
const { registerMcpVulnTests } = await import(pathToFileURL(path.join(SHIELD, 'tests', 'mcp-vuln-cases.mjs')));
if (HAVE_NATIVE && CLI) registerMcpVulnTests({ test, assert, run, runCli, tmp: () => tmp(), cliPath: CLI });

// ───────────── 9. Zero-Cloud 실행 증거 ─────────────
cliTest('synk-shield-cli self-test 전 기능 통과 + 네트워크 DLL 미적재', () => {
  const out = runCli(['self-test']);
  assert.equal(out.status, 0, `self-test 종료 코드 ${out.status}: ${String(out.stderr).slice(0, 300)}`);
  const r = JSON.parse(out.stdout);
  assert.equal(r.ok, true, JSON.stringify(r.checks.filter(c => !c.ok)));
  assert.ok(r.checks.length >= 12);
  assert.deepEqual(r.networkModulesAfter, []);
});
