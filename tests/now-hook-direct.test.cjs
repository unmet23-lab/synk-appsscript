'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');

const installer = require('../tools/now-hook-bench/install.cjs');
const nodeHook = path.resolve(__dirname, '../tools/지금상태.js');
const { releasePath } = require('../tools/lib/cargo-artifact.cjs');
const installed = installer.설치경로();
const exePath = fs.existsSync(installed) ? installed : releasePath(path.resolve(__dirname, '../tools/now-hook-bench'), 'synk-now-hook-bench' + (process.platform === 'win32' ? '.exe' : ''));
const HAS_BIN = fs.existsSync(exePath);
const NEED_BIN = { skip: !HAS_BIN && (Boolean(process.env.CI) || process.platform !== 'win32') && 'CI/비Windows 환경(로컬 빌드 네이티브 바이너리 전용)' };

function makeFixtureRepo(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'now-hook-direct-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));
  const repo = path.join(tmp, 'SYNK-appsscript');
  const nodeState = path.join(tmp, 'node-state');
  const rustState = path.join(tmp, 'rust-state');
  const transcript = path.join(tmp, 'session.jsonl');
  fs.mkdirSync(repo, { recursive: true });
  const baseEnv = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/^(GIT_|SYNK_|NODE_OPTIONS$|NODE_TEST_CONTEXT$)/i.test(k))
  );
  Object.assign(baseEnv, {
    GIT_CONFIG_GLOBAL: path.join(tmp, 'empty-gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@example.invalid',
  });
  const git = (args, date = '2026-12-01T00:00:00Z') =>
    execFileSync('git', ['-C', repo, ...args], {
      env: { ...baseEnv, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
      encoding: 'utf8',
      windowsHide: true,
    }).trim();
  const write = (rel, text) => {
    const p = path.join(repo, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, text);
  };
  const header = '| 날짜 | 성격 | 결정 | 근거 |\n|---|---|---|---|\n';
  write('docs/_ops/결정.md', header);
  write('docs/_ops/트랙.md', '# 트랙\n');
  write('experiences/sample/README.md', 'v1\n');
  git(['init', '-q', '-b', 'master'], '2026-12-01T00:00:00Z');
  git(['add', '-A'], '2026-12-01T00:00:00Z');
  git(['commit', '-q', '-m', 'init'], '2026-12-01T00:00:00Z');

  write('experiences/sample/README.md', 'v2\n');
  write('docs/_ops/트랙.md', '# 트랙\n## 1. 유호님 차례\n- **직결 테스트 작업:** [안내](../../experiences/sample/README.md). 남은 일: 실측 확인.\n');
  write('docs/_ops/결정.md', header + '| 2026-12-02 | 확정 | [직결 테스트] Rust 직결 모드를 검증한다. | [안내](../../experiences/sample/README.md) |\n');
  git(['add', '-A'], '2026-12-02T03:00:00Z');
  git(['commit', '-q', '-m', '직결 변경'], '2026-12-02T03:00:00Z');
  const fetchHead = path.join(repo, '.git', 'FETCH_HEAD');
  fs.writeFileSync(fetchHead, '');

  const started = '2026-12-01T08:00:00.000Z';
  fs.writeFileSync(transcript, [
    JSON.stringify({ type: 'user', timestamp: started, message: { content: '시작' } }),
    JSON.stringify({ type: 'assistant', timestamp: started, cwd: repo, message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: 'experiences/sample/README.md' } }] } }),
  ].join('\n') + '\n');

  return { tmp, repo, nodeState, rustState, transcript, fetchHead, baseEnv };
}

test('now-hook --hook-mode: 빠른 종료 경로(깨진 JSON · 4MiB 초과 · SYNK 밖 · clear · 10분 억제)', NEED_BIN, (t) => {
  const { tmp, repo, rustState, transcript, baseEnv } = makeFixtureRepo(t);
  const now = '2026-12-02T10:00:00.000Z';
  const env = { ...baseEnv, SYNK_지금상태뿌리: repo, SYNK_지금상태폴더: rustState, SYNK_지금상태_받은때검사: '0', SYNK_지금상태_간격분: '10' };
  const runHook = (input, at = now) => spawnSync(exePath, ['--hook-mode', '--now', at], {
    input: typeof input === 'string' ? input : JSON.stringify(input),
    env,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15_000,
  });

  // 1. 깨진 JSON / null / 빈 입력 / 4MiB 초과 / SYNK 밖 / clear
  for (const bad of ['', '{broken', 'null', 'a'.repeat(4 * 1024 * 1024 + 16),
    { cwd: tmp, session_id: 's0', transcript_path: transcript, hook_event_name: 'SessionStart', source: 'resume' },
    { cwd: repo, session_id: '', transcript_path: transcript, hook_event_name: 'SessionStart', source: 'resume' },
    { cwd: repo, session_id: 's0', transcript_path: transcript, hook_event_name: 'SessionStart', source: 'clear' }]) {
    const r = runHook(bad);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
  }
  assert.equal(fs.existsSync(path.join(rustState, '기록.jsonl')), false, '빠른 종료 경로는 상태·로그를 만들지 않는다');

  // 2. 최초 SessionStart compact -> 문맥 주입 + 상태 저장 + 기록.jsonl 기록
  const r1 = runHook({ cwd: repo, session_id: 'fast-1', transcript_path: transcript, hook_event_name: 'SessionStart', source: 'compact' });
  assert.equal(r1.status, 0);
  const parsed = JSON.parse(r1.stdout);
  assert.equal(parsed.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(parsed.hookSpecificOutput.additionalContext, /직결 테스트 작업/);
  const logLines1 = fs.readFileSync(path.join(rustState, '기록.jsonl'), 'utf8').trim().split('\n');
  assert.equal(logLines1.length, 1);
  assert.equal(JSON.parse(logLines1[0]).엔진, 'rust');
  assert.equal(JSON.parse(logLines1[0]).까닭, '넣음');

  // 3. 3분 뒤 일반 UserPromptSubmit -> 10분 억제로 즉시 종료(기록.jsonl 늘지 않음)
  const r2 = runHook({ cwd: repo, session_id: 'fast-1', transcript_path: transcript, hook_event_name: 'UserPromptSubmit', prompt: '계속 진행해줘' }, '2026-12-02T10:03:00.000Z');
  assert.equal(r2.status, 0);
  assert.equal(r2.stdout, '');
  const logLines2 = fs.readFileSync(path.join(rustState, '기록.jsonl'), 'utf8').trim().split('\n');
  assert.equal(logLines2.length, 1, '10분 억제 경로는 기록.jsonl도 쓰지 않고 즉시 끝난다');

  // 4. 3분 뒤 남은 일 질문이지만 30분(다시넣기간격) 이내 -> 여전히 억제
  const r3 = runHook({ cwd: repo, session_id: 'fast-1', transcript_path: transcript, hook_event_name: 'UserPromptSubmit', prompt: '남은 일은?' }, '2026-12-02T10:03:30.000Z');
  assert.equal(r3.status, 0);
  assert.equal(r3.stdout, '');

  // 5. 본때는 2분 전이지만 넣은때가 35분 전이면 남은 일 질문이 10분 억제를 뚫고 재주입
  const statePath = path.join(rustState, 'fast-1.json');
  const st = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  st.본때 = '2026-12-02T10:33:00.000Z';
  fs.writeFileSync(statePath, JSON.stringify(st));
  const r4 = runHook({ cwd: repo, session_id: 'fast-1', transcript_path: transcript, hook_event_name: 'UserPromptSubmit', prompt: '남은 일은?' }, '2026-12-02T10:35:00.000Z');
  assert.equal(r4.status, 0);
  const p4 = JSON.parse(r4.stdout);
  assert.equal(p4.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
  assert.match(p4.hookSpecificOutput.additionalContext, /직결 테스트 작업/);
});

test('now-hook --hook-mode: Node 훅과 바이트 단위 100% 패리티(압축 · 낡은 사본 · graft 폴백 · ENGINE=node)', NEED_BIN, (t) => {
  const { tmp, repo, nodeState, rustState, transcript, fetchHead, baseEnv } = makeFixtureRepo(t);
  const now = '2026-12-02T12:00:00.000Z';
  const clock = path.join(tmp, 'clock.cjs');
  fs.writeFileSync(clock, `Date.now = () => ${Date.parse(now)};\n`);
  const fresh = new Date(now);
  fs.utimesSync(fetchHead, fresh, fresh);

  const payload = JSON.stringify({ cwd: repo, session_id: 'parity-1', transcript_path: transcript, hook_event_name: 'SessionStart', source: 'compact' });
  const nodeOut = spawnSync(process.execPath, ['--require', clock, nodeHook], {
    input: payload,
    env: { ...baseEnv, SYNK_지금상태뿌리: repo, SYNK_지금상태폴더: nodeState, SYNK_지금상태_받은때검사: '1', SYNK_NOW_HOOK_ENGINE: 'node' },
    windowsHide: true,
    timeout: 15_000,
  });
  const rustOut = spawnSync(exePath, ['--hook-mode', '--now', now], {
    input: payload,
    env: { ...baseEnv, SYNK_지금상태뿌리: repo, SYNK_지금상태폴더: rustState, SYNK_지금상태_받은때검사: '1' },
    windowsHide: true,
    timeout: 15_000,
  });
  assert.equal(nodeOut.status, 0);
  assert.equal(rustOut.status, 0);
  assert.ok(rustOut.stdout.equals(nodeOut.stdout), 'Rust --hook-mode stdout이 Node와 바이트 단위로 같다');

  // 낡은 FETCH_HEAD 패리티
  const stale = new Date('2026-12-02T10:00:00.000Z');
  fs.utimesSync(fetchHead, stale, stale);
  const stalePayload = JSON.stringify({ cwd: repo, session_id: 'stale-1', transcript_path: transcript, hook_event_name: 'SessionStart', source: 'resume' });
  const nodeStale = spawnSync(process.execPath, ['--require', clock, nodeHook], {
    input: stalePayload,
    env: { ...baseEnv, SYNK_지금상태뿌리: repo, SYNK_지금상태폴더: nodeState, SYNK_지금상태_받은때검사: '1', SYNK_NOW_HOOK_ENGINE: 'node' },
    windowsHide: true,
  });
  const rustStale = spawnSync(exePath, ['--hook-mode', '--now', now], {
    input: stalePayload,
    env: { ...baseEnv, SYNK_지금상태뿌리: repo, SYNK_지금상태폴더: rustState, SYNK_지금상태_받은때검사: '1' },
    windowsHide: true,
  });
  assert.ok(rustStale.stdout.equals(nodeStale.stdout), '낡은 사본 경고 출력이 바이트 단위로 같다');

  // 미지원 Git 환경(GIT_GRAFT_FILE) -> 자동으로 Node tools/지금상태.js 폴백
  const grafts = path.join(tmp, 'grafts');
  fs.writeFileSync(grafts, '# test graft\n');
  const graftPayload = JSON.stringify({ cwd: repo, session_id: 'graft-1', transcript_path: transcript, hook_event_name: 'SessionStart', source: 'compact' });
  const graftRun = spawnSync(exePath, ['--hook-mode'], {
    input: graftPayload,
    env: {
      ...baseEnv,
      SYNK_지금상태뿌리: repo,
      SYNK_지금상태폴더: rustState,
      SYNK_지금상태_받은때검사: '0',
      GIT_GRAFT_FILE: grafts,
      SYNK_NOW_HOOK_FALLBACK_NODE: process.execPath,
      SYNK_NOW_HOOK_FALLBACK_SCRIPT: nodeHook,
    },
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15_000,
  });
  assert.equal(graftRun.status, 0);
  assert.match(JSON.parse(graftRun.stdout).hookSpecificOutput.additionalContext, /직결 테스트 작업/);

  // SYNK_NOW_HOOK_ENGINE=node 강제 폴백
  const forceNode = spawnSync(exePath, ['--hook-mode'], {
    input: JSON.stringify({ cwd: repo, session_id: 'force-node-1', transcript_path: transcript, hook_event_name: 'SessionStart', source: 'compact' }),
    env: {
      ...baseEnv,
      SYNK_지금상태뿌리: repo,
      SYNK_지금상태폴더: rustState,
      SYNK_지금상태_받은때검사: '0',
      SYNK_NOW_HOOK_ENGINE: 'node',
      SYNK_NOW_HOOK_FALLBACK_NODE: process.execPath,
      SYNK_NOW_HOOK_FALLBACK_SCRIPT: nodeHook,
    },
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15_000,
  });
  assert.equal(forceNode.status, 0);
  assert.match(JSON.parse(forceNode.stdout).hookSpecificOutput.additionalContext, /직결 테스트 작업/);
});

test('install.cjs 훅전환: 백업 생성 · 지금상태 항목만 원자 교체 · 다른 훅 무손상 · 멱등성', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'now-hook-settings-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const targetExe = HAS_BIN ? exePath : path.join(tmp, 'synk-now-hook');
  if (!HAS_BIN) fs.writeFileSync(targetExe, 'dummy');
  const settingsPath = path.join(tmp, 'settings.json');
  const sample = {
    env: { FOO: 'bar' },
    hooks: {
      PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: '"C:/tool.exe"', timeout: 10 }] }],
      SessionStart: [
        { matcher: 'compact', hooks: [{ type: 'command', command: '"node" "압축뒤입구.js"', timeout: 30 }] },
        { hooks: [{ type: 'command', command: 'C:/Program Files/nodejs/node.exe', args: ['C:/ops/tools/지금상태.js'], timeout: 15 }] },
      ],
      UserPromptSubmit: [
        { hooks: [{ type: 'command', command: 'C:/Program Files/nodejs/node.exe', args: ['C:/ops/tools/지금상태.js'], timeout: 15 }] },
      ],
    },
    autoMode: { allow: ['$defaults'] },
  };
  fs.writeFileSync(settingsPath, JSON.stringify(sample, null, 2) + '\n');

  const res1 = installer.훅전환({ 설정: settingsPath, 실행파일: targetExe });
  assert.equal(res1.바뀜, true);
  assert.ok(res1.backupPath && fs.existsSync(res1.backupPath), '백업 파일이 생성된다');
  assert.equal(fs.readFileSync(res1.backupPath, 'utf8'), JSON.stringify(sample, null, 2) + '\n');

  const after = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  const expectedCmd = `"${targetExe.replace(/\\/g, '/')}" --hook-mode`;
  assert.equal(after.hooks.SessionStart[1].hooks[0].command, expectedCmd);
  assert.equal('args' in after.hooks.SessionStart[1].hooks[0], false);
  assert.equal(after.hooks.UserPromptSubmit[0].hooks[0].command, expectedCmd);
  assert.equal('args' in after.hooks.UserPromptSubmit[0].hooks[0], false);
  assert.deepEqual(after.hooks.PreToolUse, sample.hooks.PreToolUse);
  assert.deepEqual(after.hooks.SessionStart[0], sample.hooks.SessionStart[0]);
  assert.deepEqual(after.autoMode, sample.autoMode);

  // 두 번째 실행은 멱등(바뀜=false, 추가 백업 없음)
  const res2 = installer.훅전환({ 설정: settingsPath, 실행파일: targetExe });
  assert.equal(res2.바뀜, false);
  assert.equal(res2.backupPath, null);
});
