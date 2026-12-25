'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const installer = require('../tools/record-search/install.cjs');
const nodeTool = path.resolve(__dirname, '../tools/기록찾기.js');
const repoRoot = path.resolve(__dirname, '..');
const { releasePath } = require('../tools/lib/cargo-artifact.cjs');
const installed = installer.설치경로();
const exePath = fs.existsSync(installed) ? installed : releasePath(path.resolve(__dirname, '../tools/record-search'), 'synk-record-search' + (process.platform === 'win32' ? '.exe' : ''));
const HAS_BIN = fs.existsSync(exePath);
const NEED_BIN = { skip: !HAS_BIN && (Boolean(process.env.CI) || process.platform !== 'win32') && 'CI/비Windows 환경(로컬 빌드 네이티브 바이너리 전용)' };

function runBoth(args, envExtra = {}) {
  const envNode = { ...process.env, SYNK_기록뿌리: repoRoot, ...envExtra, SYNK_RECORD_SEARCH_ENGINE: 'node' };
  const envRust = { ...process.env, SYNK_기록뿌리: repoRoot, ...envExtra };
  const js = spawnSync(process.execPath, [nodeTool, ...args], { env: envNode, encoding: 'utf8', windowsHide: true, timeout: 30_000, maxBuffer: 32 * 1024 * 1024 });
  const rs = spawnSync(exePath, args, { env: envRust, encoding: 'utf8', windowsHide: true, timeout: 30_000, maxBuffer: 32 * 1024 * 1024 });
  return { js, rs };
}

// 깔린 실행 파일은 새 판을 합친 뒤에야 바뀐다. 그래서 아는 플래그 목록은 견주지 않는다(install.cjs가 깔기 전에 견준다).
const withoutFlagList = (r) => r.stderr.replace(/아는 것은 .* 뿐이다/, '');

test('record-search: 실제 저장소 전 경로 Node 100% 바이트 패리티', NEED_BIN, () => {
  const cases = [
    ['솔리오'],
    ['오리진', '검수'],
    ['--또는', '솔리오', '아틀라스'],
    ['--곳', '결정,트랙', '솔리오'],
    ['--곳', '관문', '훅'],
    ['--곳', '현장', 'ffmpeg'],
    ['--곳', '결정,트랙', '솔리오', '--json'],
    ['--모두', '--곳', '관문', '훅'],
    ['--줄', 'docs/_ops/결정.md:1', 'docs/_ops/트랙.md:1', '../밖.md:1', '형식틀림'],
    ['--메모점검'],
    ['--메모점검', '--json'],
    ['--없는플래그'],
    ['--곳', '없는곳', '솔리오'],
    [],
  ];
  for (const args of cases) {
    const { js, rs } = runBoth(args);
    assert.equal(rs.status, js.status, `exit code mismatch for ${JSON.stringify(args)}`);
    assert.equal(rs.stdout, js.stdout, `stdout mismatch for ${JSON.stringify(args)}`);
    assert.equal(withoutFlagList(rs), withoutFlagList(js), `stderr mismatch for ${JSON.stringify(args)}`);
  }
});

test('record-search: 백틱 안 파이프 · 24,000자 출력 한도 · 150자 절단 · 메모 점검 전 경계 패리티', NEED_BIN, (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'record-search-parity-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const write = (rel, text) => {
    const p = path.join(tmp, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  };
  const longText = '가나다라마바사아자차'.repeat(80);
  const manyDecisions = Array.from({ length: 300 }, (_, i) =>
    `| 2026-11-14 | 확정 | \`a|b\` 배포 ${i}번 😀 ${longText} | 근거 |`
  ).join('\n');
  write('docs/_ops/결정.md', `# 결정\n\n| 날짜 | 성격 | 결정 | 근거 |\n|---|---|---|---|\n${manyDecisions}\n`);
  write('docs/_ops/트랙.md', '# 트랙\n- 배포 확인 한 줄\n');
  write('docs/_ops/관문_자동화.md', '# 관문\n| 이름 | 하는 일 | 비고 |\n|---|---|---|\n| `x|y` 배포 관문 | `m|n` 점검 | 기타 |\n');
  write('docs/현장노트/셸.md', '# 셸\n\n## 배포 주의\n- 첫 배포 줄\n- 둘째 배포 줄\n');
  write('docs/현장카드/운영.json', JSON.stringify({
    카드: [
      { id: 'OP-1', 상태: '활성', 단계: ['배포'], 도구: ['git'], 제목: '배포 카드', 행동: '확인한다' },
      { id: 'OP-2', 상태: '은퇴', 단계: ['배포'], 도구: ['git'], 제목: '은퇴 카드', 행동: '제외' },
    ],
  }));
  write('tools/있는파일.js', '');

  const memoDir = path.join(tmp, '_memo');
  const writeMemo = (name, text) => write(path.join('_memo', name), text);
  writeMemo('MEMORY.md', '# 입구\n- [배포 규칙](deploy.md) — 설명\n- 이전은 [참고 목차](catalog.md)\n- [끊김](gone.md)\n- `[예시](orphan.md)`\n');
  writeMemo('catalog.md', '# 사례 색인\n- [보관 배포](old.md)\n~~~\n- [코드예](orphan.md)\n~~~\n');
  writeMemo('deploy.md', '도구 `tools/있는파일.js` 와 `tools/없는파일.js` 및 `docs/옛.md`(없다) 배포.\n');
  writeMemo('old.md', '예전 배포 자료.\n');
  writeMemo('orphan.md', '미등록 배포 메모.\n');

  const envExtra = { SYNK_기록뿌리: tmp, SYNK_MEMORY_DIR: memoDir };
  for (const args of [
    ['배포'],
    ['배포', '--모두'],
    ['배포', '--json'],
    ['--메모점검'],
    ['--메모점검', '--json'],
    ['--줄', 'docs/_ops/결정.md:5'],
  ]) {
    const { js, rs } = runBoth(args, envExtra);
    assert.equal(rs.status, js.status, `fixture exit mismatch: ${args.join(' ')}`);
    assert.equal(rs.stdout, js.stdout, `fixture stdout mismatch: ${args.join(' ')}`);
    assert.equal(rs.stderr, js.stderr, `fixture stderr mismatch: ${args.join(' ')}`);
  }

  // 200줄/25,000자 한도 초과 메모 점검 패리티
  const bigMemoDir = path.join(tmp, '_memo_big');
  const bigLines = ['# 입구', ...Array.from({ length: 205 }, (_, i) => `- [메모 ${i}](m${i}.md) — ${'가'.repeat(120)}`)].join('\n') + '\n';
  write(path.join('_memo_big', 'MEMORY.md'), bigLines);
  for (let i = 0; i < 205; i++) write(path.join('_memo_big', `m${i}.md`), '본문\n');
  for (const args of [['--메모점검'], ['--메모점검', '--json']]) {
    const { js, rs } = runBoth(args, { SYNK_기록뿌리: tmp, SYNK_MEMORY_DIR: bigMemoDir });
    assert.equal(rs.status, 1);
    assert.equal(rs.status, js.status);
    assert.equal(rs.stdout, js.stdout);
  }
});

test('record-search: --원문 Node 위임 및 tools/기록찾기.js 자동 위임', NEED_BIN, () => {
  // Rust 직접 호출 시 --원문은 Node로 위임되어 동일 출력
  const { js, rs } = runBoth(['--원문', 'docs/AI_운영원칙.md#비용과-권한']);
  assert.equal(js.status, 0);
  assert.equal(rs.status, js.status);
  assert.equal(rs.stdout, js.stdout);

  // tools/기록찾기.js 기본 실행(Rust 위임) vs SYNK_RECORD_SEARCH_ENGINE=node
  const byDefault = spawnSync(process.execPath, [nodeTool, '--곳', '결정', '솔리오'], {
    env: { ...process.env, SYNK_기록뿌리: repoRoot }, encoding: 'utf8', windowsHide: true, timeout: 30_000,
  });
  const byNode = spawnSync(process.execPath, [nodeTool, '--곳', '결정', '솔리오'], {
    env: { ...process.env, SYNK_기록뿌리: repoRoot, SYNK_RECORD_SEARCH_ENGINE: 'node' }, encoding: 'utf8', windowsHide: true, timeout: 30_000,
  });
  assert.equal(byDefault.status, 0);
  assert.equal(byDefault.stdout, byNode.stdout);
});

test('record-search: 바이너리 미설치·강제 Node 모드에서 tools/기록찾기.js 폴백이 동작한다', () => {
  const byNode = spawnSync(process.execPath, [nodeTool, '--곳', '결정', '솔리오'], {
    env: { ...process.env, SYNK_기록뿌리: repoRoot, SYNK_RECORD_SEARCH_ENGINE: 'node' }, encoding: 'utf8', windowsHide: true, timeout: 30_000,
  });
  const byBrokenBin = spawnSync(process.execPath, [nodeTool, '--곳', '결정', '솔리오'], {
    env: { ...process.env, SYNK_기록뿌리: repoRoot, SYNK_RECORD_SEARCH_BINARY: path.join(repoRoot, 'nonexistent-binary.exe') },
    encoding: 'utf8', windowsHide: true, timeout: 30_000,
  });
  assert.equal(byNode.status, 0);
  assert.equal(byBrokenBin.status, 0);
  assert.equal(byBrokenBin.stdout, byNode.stdout);
});
