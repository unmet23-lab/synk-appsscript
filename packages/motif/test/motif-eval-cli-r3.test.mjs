// 선검증 CLI 3회차 검수 회귀(GA36 숫자 인수 엄격 파싱 · GA37 같은 파일 덮어쓰기 차단 · GE1 · E1 · E2 · GE2 · B5)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../../../tools/모티프선검증.mjs', import.meta.url));
const run = (cwd, args, env = {}) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', cwd, env: { ...process.env, ...env } });
// B5: Windows 일반 권한(개발자 모드 꺼짐)에서는 symlinkSync가 EPERM을 던진다 — 그때는 링크 소검증만 건너뛴다
const trySymlink = (target, link) => {
  try { symlinkSync(target, link); return true; } catch (error) {
    if (error?.code === 'EPERM' || error?.code === 'EACCES') return false;
    throw error;
  }
};

test('GA36: --과업수 · --씨앗 뒤에 숫자가 없거나 정수가 아니면 종료 코드 2(합성점검만 돌고 끝나지 않는다)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'motif-cli-num-'));
  try {
    for (const args of [
      ['--합성점검', '--씨앗', '--채점'],
      ['--합성점검', '--씨앗'],
      ['--합성점검', '--씨앗', 'abc'],
      ['--합성점검', '--씨앗', '1.5'],
      ['--합성점검', '--과업수', '--씨앗', '3'],
      ['--합성점검', '--과업수', '1e3'],
    ]) {
      const r = run(dir, args);
      assert.equal(r.status, 2, `${args.join(' ')} → ${r.status} ${r.stdout}`);
      assert.doesNotMatch(r.stdout, /합성점검 결과/);
    }
    const ok = run(dir, ['--합성점검', '--씨앗', '20261207']);
    assert.equal(ok.status, 0, ok.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('GA37: 심볼릭 링크 · (Windows/macOS) 대소문자만 다른 출력 경로가 입력 원본과 같은 파일이면 덮어쓰기 전에 종료 코드 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'motif-cli-same-'));
  try {
    const input = join(dir, '참가자.json');
    const original = '{"count":12}\n';
    writeFileSync(input, original, 'utf8');
    const link = join(dir, 'link.json');
    if (trySymlink(input, link)) {
      const viaLink = run(dir, ['--계획표', input, '--출력', link]);
      assert.equal(viaLink.status, 2, viaLink.stderr);
      assert.match(viaLink.stderr, /덮어쓰기 거부/);
      assert.equal(readFileSync(input, 'utf8'), original, '심볼릭 링크로 원본이 덮이지 않는다');
    }
    for (const platform of ['win32', 'darwin']) {
      const upper = run(dir, ['--계획표', input, '--출력', join(dir, '참가자.JSON')], { SYNK_MOTIF_CLI_PLATFORM: platform });
      assert.equal(upper.status, 2, `${platform}: ${upper.stderr}`);
      assert.match(upper.stderr, /덮어쓰기 거부/);
      assert.equal(readFileSync(input, 'utf8'), original);
    }
    // 대소문자를 구분하는 파일 시스템(Linux)에서는 다른 파일이므로 허용
    if (process.platform === 'linux') {
      const linux = run(dir, ['--계획표', input, '--출력', join(dir, '참가자.JSON')]);
      assert.equal(linux.status, 0, linux.stderr);
      assert.equal(readFileSync(input, 'utf8'), original);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('GE1: --출력이 입력과 무관한 다른 파일을 가리키는 심볼릭 링크여도 종료 코드 2로 거절하고 링크 대상은 그대로 둔다', t => {
  const dir = mkdtempSync(join(tmpdir(), 'motif-cli-link-'));
  try {
    const input = join(dir, '참가자.json');
    writeFileSync(input, '{"count":12}\n', 'utf8');
    const victim = join(dir, 'victim.txt');
    writeFileSync(victim, 'keep\n', 'utf8');
    const link = join(dir, 'out.json');
    if (!trySymlink(victim, link)) { t.skip('symlink 권한 없음(EPERM)'); return; }
    for (const args of [['--계획표', input, '--출력', link], ['--합성점검', '--출력', link]]) {
      const r = run(dir, args);
      assert.equal(r.status, 2, `${args.join(' ')}: ${r.stderr}`);
      assert.match(r.stderr, /심볼릭 링크/);
      assert.equal(readFileSync(victim, 'utf8'), 'keep\n', '링크 너머 파일이 덮이지 않는다');
      assert.ok(lstatSync(link).isSymbolicLink(), '링크 자체도 바꾸지 않는다');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('GE1: 정상 --출력은 임시 파일 없이 원자 교체로 기존 파일을 갱신한다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'motif-cli-atomic-'));
  try {
    const input = join(dir, '참가자.json');
    writeFileSync(input, '{"count":12}\n', 'utf8');
    const out = join(dir, 'plan.json');
    writeFileSync(out, 'old\n', 'utf8');
    const r = run(dir, ['--계획표', input, '--출력', out]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(readFileSync(out, 'utf8')).validation.ok, true);
    assert.deepEqual(readdirSync(dir).sort(), ['plan.json', '참가자.json'].sort(), '임시 파일이 남지 않는다');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('E1: --합성점검 --출력은 결과 JSON을 파일에 기록하고, 지원하지 않는 선택지 조합은 종료 코드 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'motif-cli-e1-'));
  try {
    const out = join(dir, 'self.json');
    const ok = run(dir, ['--합성점검', '--출력', out]);
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /합성점검 결과: 통과/);
    const saved = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(saved.ok, true);
    assert.ok(Array.isArray(saved.counterexamples) && saved.counterexamples.length > 0);
    const result = join(dir, 'result.json');
    writeFileSync(result, '{}\n', 'utf8');
    for (const args of [
      ['--합성점검', '--과업수', '5'],
      ['--채점', result, '--과업수', '5'],
      ['--채점', result, '--씨앗', '3'],
    ]) {
      const r = run(dir, args);
      assert.equal(r.status, 2, `${args.join(' ')} → ${r.status} ${r.stderr}`);
      assert.match(r.stderr, /지원하지 않습니다/);
      assert.doesNotMatch(r.stdout, /합성점검 결과/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('E2: --출력 쓰기 실패(없는 폴더 ENOENT · 폴더 경로 EISDIR)는 예외 스택 대신 stderr 안내 + 종료 코드 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'motif-cli-e2-'));
  try {
    const input = join(dir, '참가자.json');
    writeFileSync(input, '{"count":12}\n', 'utf8');
    const asDir = join(dir, 'outdir');
    mkdirSync(asDir);
    for (const out of [join(dir, 'missing', 'plan.json'), asDir]) {
      for (const args of [['--계획표', input, '--출력', out], ['--합성점검', '--출력', out]]) {
        const r = run(dir, args);
        assert.equal(r.status, 2, `${args.join(' ')} → ${r.status} ${r.stderr}`);
        assert.match(r.stderr, /--출력/);
        assert.doesNotMatch(r.stderr, /at .*\.mjs:\d+/, '처리되지 않은 예외 스택이 아니다');
      }
    }
    assert.equal(existsSync(join(dir, 'missing')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('GE2: 파이프로 받은 표준 출력은 끝까지 흘러간다(process.exit로 잘리지 않음)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'motif-cli-ge2-'));
  try {
    const input = join(dir, '참가자.json');
    writeFileSync(input, JSON.stringify({ count: 60 }), 'utf8');
    const r = run(dir, ['--계획표', input]);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.length > 65536, `큰 출력 ${r.stdout.length}바이트`);
    assert.equal(JSON.parse(r.stdout).validation.ok, true, 'JSON이 잘리지 않는다');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ── r5 GA3 · GA5 · GA6: 전용 CLI 직접 실행 + POSIX 출력 파일은 신규 · 기존 0600 · 기존 0640 모두 0600 소유자 전용으로 안전 교체 ──

test('r5 GA3: 심볼릭 링크로 CLI를 실행해도 main()을 건너뛰지 않고 정상 동작하며, 경로 비교 가드가 없다', t => {
  const cliSource = readFileSync(cli, 'utf8');
  assert.doesNotMatch(cliSource, /isMain|fileURLToPath\s*\(\s*import\.meta\.url\s*\)/, '심볼릭 링크 교체 시 건너뛸 수 있는 경로 비교 가드가 없다');
  const dir = mkdtempSync(join(tmpdir(), 'motif-cli-sym-'));
  try {
    const linkCli = join(dir, 'run-motif-eval.mjs');
    if (!trySymlink(cli, linkCli)) { t.skip('symlink 권한 없음(EPERM)'); return; }
    const r = spawnSync(process.execPath, [linkCli, '--합성점검'], { encoding: 'utf8', cwd: dir });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /합성점검 결과: 통과/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('r5 GA5 · GA6 (POSIX): 신규 · 기존 0600 · 기존 0640 출력 파일 모두 --출력 원자 교체 뒤 소유자 전용 0600으로 제한된다', { skip: process.platform === 'win32' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'motif-cli-mode-'));
  try {
    const input = join(dir, 'participants.json');
    writeFileSync(input, '{"count":12}\n', 'utf8');
    const out = join(dir, 'plan.json');
    // 신규 생성 → 0600
    let r = run(dir, ['--계획표', input, '--출력', out]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(statSync(out).mode & 0o777, 0o600, '신규 파일은 0600');
    // 기존 0600 갱신 → 0600 유지
    chmodSync(out, 0o600);
    r = run(dir, ['--계획표', input, '--출력', out]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(statSync(out).mode & 0o777, 0o600, '기존 0600 유지');
    // 기존 0640 갱신 → 그룹 읽기 비트 복원 없이 0600으로 제한(setgid · 기본 ACL 노출 차단)
    chmodSync(out, 0o640);
    r = run(dir, ['--계획표', input, '--출력', out]);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(statSync(out).mode & 0o777, 0o600, '기존 0640도 0600으로 제한');
    assert.deepEqual(readdirSync(dir).filter(n => n.endsWith('.tmp')), [], '임시 파일이 남지 않는다');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
