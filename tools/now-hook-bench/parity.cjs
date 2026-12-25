'use strict';

// node tools/now-hook-bench/parity.cjs --binary <실행 파일>
// 한 임시 저장소와 같은 JSONL을 읽되 논리 상태와 캐시는 구현마다 별도 폴더에 둔다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--binary')) throw Error('사용법: node parity.cjs [--binary 실행파일]');
const binary = path.resolve(args[1] || require('../lib/cargo-artifact.cjs').releasePath(__dirname, 'synk-now-hook-bench' + (process.platform === 'win32' ? '.exe' : '')));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const binarySha256 = sha256(fs.readFileSync(binary));
const nodeHook = path.join(__dirname, '..', '지금상태.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-hook-parity-'));
const repo = path.join(tmp, 'SYNK-appsscript');
const nodeState = path.join(tmp, 'node-state');
const launcherState = path.join(tmp, 'launcher-state');
const rustRoot = path.join(tmp, 'rust-state');
const rustState = path.join(rustRoot, 'rust-prototype');
const transcript = path.join(tmp, 'session.jsonl');
const clock = path.join(tmp, 'clock.cjs');
const fetchHead = path.join(repo, '.git', 'FETCH_HEAD');
const started = '2020-01-01T08:00:00.000Z';
const now = '2020-01-04T12:00:00.000Z';
const rootDate = '2020-01-01T00:00:00Z';
const START = 'SessionStart';
const ASK = 'UserPromptSubmit';
const track = 'docs/_ops/트랙.md';
const waiting = 'docs/_ops/보관/트랙_기다림.md';
const decisions = 'docs/_ops/결정.md';
const first = 'experiences/한글';
const second = 'experiences/다음';
const filepath = place => place + '/README.md';
const text = '다음 단계의 기준을 결정 문서에 기록한다.';
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(GIT_|SYNK_|NODE_OPTIONS$|NODE_TEST_CONTEXT$)/i.test(key)));
Object.assign(env, {
  GIT_CONFIG_GLOBAL: path.join(tmp, 'empty-gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
  SYNK_지금상태뿌리: repo, SYNK_지금상태폴더: nodeState, SYNK_지금상태_간격분: '10', SYNK_지금상태_받은때검사: '1',
});
const results = [];
function git(args, date = rootDate) {
  const gitEnv = { ...env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
  return execFileSync('git', ['-C', repo, ...args], { env: gitEnv, encoding: 'utf8', windowsHide: true, timeout: 30000 }).trim();
}
function write(relative, value) {
  const p = path.join(repo, relative);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, value);
}
function commit(subject, date) {
  git(['add', '-A']);
  git(['commit', '-q', '-m', subject], date);
  return git(['rev-parse', 'HEAD']);
}
function makeHistory() {
  git(['init', '-q', '-b', 'main']);
  git(['config', 'core.autocrlf', 'false']);
  git(['config', 'core.hooksPath', path.join(tmp, 'empty-hooks')]);
  const table = '| 날짜 | 성격 | 결정 | 근거 |\n|---|---|---|---|\n';
  write(track, '# 트랙\n');
  const older = '| 2020-01-01 | 확정 | [앞선 표본] 하루 두 번 올린다. | [설명](../../' + filepath(first) + ') |\n';
  write(decisions, table + older);
  write(filepath(first), '바탕\n');
  write(filepath(second), '바탕\n');
  const base = commit('바탕', rootDate);
  git(['checkout', '-q', '-b', 'side']);
  write(first + '/side.md', '분기 내용\n');
  commit('갈래의 변경', '2020-01-02T08:00:00Z');
  git(['checkout', '-q', 'main']);
  write(filepath(first), '본문 변경\n');
  write(track, '# 트랙\n## 1. 유호님 차례\n- **한글 표본:** [기록](../../' + filepath(first) + '). 남은 일: 한글 확인.\n' +
    '- **다음 표본:** [기록](../../' + filepath(second) + '). 남은 일: 다음 확인.\n');
  // Every way a track row names its title: bold text, a link label after a date, or the first sentence.
  const link = label => '[' + label + '](../../../' + filepath(first) + ')';
  write(waiting, ['# 트랙, 기다리는 일', '- **기다림 표본:** ' + link('기록') + '. 남은 일: 답을 받는다.',
    '- 2020-01-02 ' + link('날짜 뒤 링크') + ' (시험) 새로 짰다. 남은 일: 둘째 확인.',
    '- 1월 2일 **' + link('굵은 링크') + '** 새로 짰다. 끝난 일: 시안. 남은 일: 셋째 확인.',
    '- [ ] 2020-01-02 21시 회차 0.6.31에서 ' + link('편') + '을 냈다. 남은 일: 넷째 확인.',
    '  - 곁줄 ' + link('숨음') + '. 남은 일: 다섯째 확인.', ''].join('\n'));
  write(decisions, table +
    '| 2020-01-02 | 확정 | [한글 표본] ' + text + ' | [설명](../../' + filepath(first) + ') |\n' +
    '| 2020-01-02 | 확정 | [바깥 연구 · 검토] 외부 결과를 보관한다. | [별도](../../experiences/밖/a.md) |\n' +
    '| 2020-01-02 | 확정 | [검수 규칙 · 공통] 문서를 먼저 확인한다. | 근거 |\n' +
    '| 2020-01-02 | 확정 | [2020-01-03 결정으로 바뀜] [바뀐 표본] 하루 한 번 올린다. | [설명](../../' + filepath(first) + ') |\n' +
    older.replace('[앞선', '[2020-01-02 결정으로 바뀜] [앞선'));
  const main = commit('본줄의 변경', '2020-01-02T09:00:00Z');
  git(['merge', '-q', '--no-ff', '-m', '두 갈래 합침', 'side'], '2020-01-03T00:00:00Z');
  return { base, main, merged: git(['rev-parse', 'HEAD']) };
}

const user = content => ({ type: 'user', timestamp: started, message: { content } });
const edit = place => ({ type: 'assistant', timestamp: started, cwd: repo,
  message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: filepath(place) } }] } });
const rows = (...list) => list.map(row => JSON.stringify(row) + '\n').join('');
function seed(id, state) {
  for (const dir of [nodeState, rustState, launcherState]) fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify(state));
}
function logicalState(dir, id) {
  const p = path.join(dir, id + '.json');
  if (!fs.existsSync(p)) return null;
  const state = JSON.parse(fs.readFileSync(p, 'utf8'));
  return Object.fromEntries(['본때', '본판', '기록크기', '넣은때', '밖넣은때', '곳들', '보류판']
    .map(key => [key, state[key] ?? (key === '곳들' || key === '보류판' ? [] : null)]));
}
function logs(dir) {
  const filename = path.join(dir, '기록.jsonl');
  return fs.existsSync(filename) ? fs.readFileSync(filename, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
}
function compare(label, id, event, extra, { include = [], exclude = [], empty = false, at = now,
  directRejected = false, fault = '', fallback = null, extraEnv = {} } = {}) {
  const input = Buffer.from(JSON.stringify({ cwd: repo, session_id: id, transcript_path: transcript, hook_event_name: event, ...extra }));
  const options = { env: { ...env, ...extraEnv, PARITY_TIME_MS: String(Date.parse(at)) }, cwd: tmp, input, windowsHide: true, timeout: 30000 };
  const oldNodeLogs = logs(nodeState).length, oldLauncherLogs = logs(launcherState).length;
  const flags = ['--require', clock, nodeHook];
  const expected = execFileSync(process.execPath, flags, { ...options, env: { ...options.env, SYNK_NOW_HOOK_ENGINE: 'node' } });
  const referenceLogs = logs(nodeState).slice(oldNodeLogs);
  const rendered = expected.length ? JSON.parse(expected).hookSpecificOutput.additionalContext : '';
  assert.equal(!expected.length, empty, label + '의 기준 출력 유무');
  for (const s of include) assert.ok(rendered.includes(s), label + '의 기준 출력에 필요한 글: ' + s + '\n' + rendered);
  for (const s of exclude) assert.ok(!rendered.includes(s), label + '의 기준 출력에서 빠져야 하는 글: ' + s);
  const result = { label, bytes: expected.length, sha256: sha256(expected) };
  try {
    const runDirect = () => execFileSync(binary, ['--repo', repo, '--state-dir', rustRoot, '--now', at],
      { ...options, stdio: ['pipe', 'pipe', 'pipe'] });
    const referenceState = logicalState(nodeState, id);
    if (directRejected) {
      assert.throws(runDirect, e => e.status === 1 && e.stdout.length === 0, '지원하지 않는 이력은 출력을 남기기 전에 Node에 넘긴다');
      result.direct = 'rejected';
    } else {
      const actual = runDirect();
      assert.ok(actual.equals(expected), 'Rust stdout SHA-256 ' + sha256(actual) + ', Node ' + sha256(expected));
      assert.deepEqual(logicalState(rustState, id), referenceState, 'Rust 논리 상태');
      result.direct = 'matched';
    }
    const actual = execFileSync(process.execPath, flags, { ...options, env: { ...options.env, SYNK_NOW_HOOK_BINARY: binary,
      SYNK_지금상태폴더: launcherState, PARITY_WORKER_FAULT: fault } });
    assert.ok(actual.equals(expected), '등록 훅 stdout SHA-256 ' + sha256(actual) + ', Node ' + sha256(expected));
    assert.deepEqual(logicalState(launcherState, id), referenceState, '등록 훅 논리 상태');
    const observed = logs(launcherState).slice(oldLauncherLogs);
    assert.equal(observed.length, referenceLogs.length, '한 회차의 로그 수');
    assert.ok(observed.length <= 1);
    if (observed.length) {
      const [row] = observed;
      assert.equal(row.Rust폴백 ?? null, fallback);
      if (!fallback) assert.equal(row.엔진, 'rust', '표준출력 일치가 Node 폴백으로 가려지지 않는다');
      assert.equal(row.git시간초과 ?? 0, fault === 'timeout-status' ? 1 : 0);
      for (const field of ['까닭', '글자', '수', '곳']) assert.deepEqual(row[field], referenceLogs[0][field], field);
      result.launcher = fallback || 'rust';
    } else {
      assert.equal(fallback, null);
      result.launcher = 'skipped';
    }
  } catch (error) { result.error = String(error.stderr?.toString() || error.message).slice(0, 900); }
  results.push(result);
}
function touched(date) {
  const t = new Date(date);
  fs.writeFileSync(fetchHead, '');
  fs.utimesSync(fetchHead, t, t);
}
try {
  for (const dir of [repo, nodeState, rustState, launcherState]) fs.mkdirSync(dir, { recursive: true });
  // The Rust unit test blocks one native Git operation for five seconds. At the process
  // boundary, discard a real proposal to reproduce its timeout status or a broken pipe.
  fs.writeFileSync(clock, `Date.now = () => Number(process.env.PARITY_TIME_MS);
if (process.env.PARITY_WORKER_FAULT) {
  const cp = require('node:child_process');
  const fault = process.env.PARITY_WORKER_FAULT;
  const exec = cp.execFileSync;
  cp.execFileSync = function(command, args, options) {
    if (fault === 'double-timeout' && command === 'git' && args[2] === 'log')
      throw Object.assign(new Error('fixture git log timeout'), { code: 'ETIMEDOUT' });
    return exec(command, args, options);
  };
  const spawn = cp.spawnSync;
  cp.spawnSync = function(command, args, options) {
    const child = spawn(command, args, options);
    if (command !== process.env.SYNK_NOW_HOOK_BINARY || child.status !== 0) return child;
    if (fault === 'launcher-timeout') return { ...child, status: null, stdout: '', error: { code: 'ETIMEDOUT' } };
    return fault === 'timeout-status' || fault === 'double-timeout'
      ? { ...child, status: 124, stdout: '' } : { ...child, stdout: '{' };
  };
}
`);
  const { base, main, merged } = makeHistory();
  touched(now);
  fs.writeFileSync(transcript, rows(user('시작')));
  compare('고친 곳 없음', 'empty', START, { source: 'resume' }, { empty: true });
  compare('세션 밖', 'outside', START, { source: 'resume', cwd: tmp }, { empty: true });
  fs.appendFileSync(transcript, rows(edit(first)));
  compare('곳 생김·분기 뒤 병합', 'empty', START, { source: 'startup' }, { include: ['갈래의 변경', '본줄의 변경', '보관/트랙_기다림.md:2 기다림 표본',
    '보관/트랙_기다림.md:3 날짜 뒤 링크 · 남은 일: 둘째 확인', '보관/트랙_기다림.md:4 굵은 링크 · 끝난 것: 시안 · 남은 일: 셋째 확인',
    '보관/트랙_기다림.md:5 21시 회차 0.6.31에서 편을 냈다 · 남은 일: 넷째 확인', text, '[바뀐 표본] 하루 한 번 올린다. (뒤 결정으로 바뀜, 결정.md:'], exclude: ['두 갈래 합침', '앞선 표본', '다섯째 확인'] });
  compare('간격 안 일반 질문', 'empty', ASK, { prompt: '이어서' }, { empty: true });
  compare('선택 필드가 null인 새 말', 'null-fields', ASK, { source: null, prompt: null }, { include: [text] });
  compare('간격 안 최근 주입 뒤 특별 질문', 'empty', ASK, { prompt: '남은 일은?' }, { empty: true });
  compare('clear', 'empty', START, { source: 'clear' }, { empty: true });
  fs.appendFileSync(transcript, rows(user(text)));
  compare('재개·기존 결정 중복 제외', 'resume', START, { source: 'resume' }, { include: ['한글 확인'], exclude: [text] });
  compare('압축·같은 결정 다시 주입', 'resume', START, { source: 'compact' }, { include: ['한글 확인', text] });
  const older = { 본때: '2020-01-04T11:59:00.000Z', 넣은때: '2020-01-04T11:29:00.000Z', 본판: merged,
    기록크기: fs.statSync(transcript).size, 곳들: [first], 밖넣은때: started };
  seed('pending', older);
  compare('간격 안 남은 일 질문', 'pending', ASK, { prompt: '남은 일은?' }, { include: ['한글 확인'], exclude: [text] });
  seed('wide', older);
  compare('간격 안 판단 질문·바깥 결정', 'wide', ASK, { prompt: '다른 세션도 포함해서 판단해줘' }, { include: ['바깥 연구', '검수 규칙'] });
  seed('release', older);
  compare('간격 안 다음 배포 질문', 'release', ASK, { prompt: '다음 PC판은?' }, { include: ['한글 확인'] });
  seed('rules', older);
  compare('간격 안 옛 규칙 질문', 'rules', ASK, { prompt: '옛 규칙이야?' }, { include: ['바깥 연구', '검수 규칙'] });
  const latin = 'experiences/Atlas';
  fs.writeFileSync(transcript, rows(user('시작'), edit(latin), edit(first), edit(second)));
  compare('한글·영문 점수 동점 순서', 'ties', START, { source: 'startup' }, { include: [[second, first, latin].join(' · ')] });
  const decomposed = first.normalize('NFD');
  fs.writeFileSync(transcript, rows(user('시작'), edit(decomposed), edit(first)));
  compare('한글 조합만 다른 동점은 처음 나온 순서', 'canonical', START, { source: 'startup' }, { include: [decomposed + ' · ' + first] });
  fs.writeFileSync(transcript, rows(user('시작'), edit(first)));
  compare('교체 전', 'replace', START, { source: 'resume' }, { include: ['한글 확인'] });
  fs.renameSync(transcript, transcript + '.old');
  fs.writeFileSync(transcript, rows(user('시작'), edit(second)));
  compare('같은 길이 파일 교체', 'replace', START, { source: 'resume' }, { include: ['다음 확인'], exclude: ['한글 확인'] });
  fs.writeFileSync(transcript, rows(user('시작'), edit(first)));
  compare('같은 길이 제자리 덮어쓰기', 'replace', START, { source: 'resume' }, { include: ['한글 확인'], exclude: ['다음 확인'] });
  git(['checkout', '-q', '--detach', main]);
  compare('병합 전 첫 부모 이력', 'linear', START, { source: 'startup' }, { include: ['본줄의 변경'], exclude: ['갈래의 변경'] });
  git(['checkout', '-q', '--detach', merged]);
  seed('deferred', { ...older, 본때: started, 넣은때: started, 기록크기: fs.statSync(transcript).size });
  fs.writeFileSync(transcript, rows(user('빈 자리')));
  git(['checkout', '-q', '--detach', base]);
  compare('빈 회차에서 판 변경 보류', 'deferred', ASK, { prompt: '이어서' }, { empty: true });
  git(['checkout', '-q', '--detach', merged]);
  const later = '2020-01-04T12:11:00.000Z';
  compare('빈 회차에서 판 되돌림', 'deferred', ASK, { prompt: '이어서' }, { empty: true, at: later });
  fs.writeFileSync(transcript, rows(user('시작'), edit(first)));
  compare('고칠 곳 복귀 뒤 보류판 해소', 'deferred', ASK, { prompt: '이어서' }, { include: ['한글 확인', text], at: '2020-01-04T12:22:00.000Z' });
  const editBytes = Buffer.from(rows(edit(second)));
  const split = editBytes.indexOf(Buffer.from('다음')) + 1;
  fs.writeFileSync(transcript, rows(user('시작')));
  fs.appendFileSync(transcript, editBytes.subarray(0, split));
  compare('한글 문자 중간에서 끊긴 마지막 줄', 'partial', START, { source: 'resume' }, { empty: true });
  fs.appendFileSync(transcript, editBytes.subarray(split));
  compare('덧붙여 완성된 마지막 편집 줄', 'partial', START, { source: 'resume' }, { include: ['다음 확인'] });
  const entrance = '새 운영 원칙의 해당 조항을 확인한 뒤 작업을 시작한다.';
  write('AGENTS.md', '# 안내\n' + entrance + '\n');
  commit('입구 문서만 변경', '2020-01-03T12:00:00Z');
  fs.writeFileSync(transcript, rows(user('시작'), edit(first)));
  seed('entry', { 본판: merged, 본때: started, 넣은때: '2020-01-03T09:00:00.000Z',
    기록크기: fs.statSync(transcript).size, 곳들: [first] });
  compare('일반 질문에서 입구 문서만 변경', 'entry', ASK, { prompt: '계속해' }, { include: [entrance, 'AGENTS.md'] });
  fs.appendFileSync(transcript, rows(user(entrance)));
  compare('재개할 때 이미 본 입구 문장 제외', 'entry', START, { source: 'resume' }, { include: [text], exclude: [entrance] });
  fs.writeFileSync(transcript, rows(user('시작'), edit(first)));
  for (const [fault, fallback] of [['truncated-reply', 'invalid-reply'], ['timeout-status', 'exit-124'], ['launcher-timeout', 'ETIMEDOUT']]) {
    compare('Rust 응답 폐기 후 같은 입력으로 Node 복구 ' + fault, fault, START, { source: 'resume' },
      { fault, fallback, include: [text] });
    compare('폴백 뒤 상태로 간격 안 중복 주입 방지 ' + fault, fault, ASK, { prompt: '계속해' }, { empty: true });
  }
  // The first failure selects Node. When Node's Git lookup also times out, only 본때
  // moves so an ordinary follow-up waits out the 10-minute interval instead of paying the
  // timeout again, while every context field stays for a re-asked question to restore.
  const retry = 'double-timeout', request = { prompt: '남은 일은?' };
  const before = { 본판: base, 본때: started, 넣은때: started, 밖넣은때: started, 곳들: [first],
    기록크기: fs.statSync(transcript).size };
  seed(retry, before);
  const savedFile = path.join(launcherState, retry + '.json');
  const oldRetryLogs = logs(launcherState).length;
  const bytes = execFileSync(process.execPath, ['--require', clock, nodeHook], {
    input: JSON.stringify({ cwd: repo, session_id: retry, transcript_path: transcript, hook_event_name: ASK, ...request }),
    env: { ...env, PARITY_TIME_MS: String(Date.parse(now)), SYNK_NOW_HOOK_BINARY: binary,
      SYNK_지금상태폴더: launcherState, PARITY_WORKER_FAULT: retry }, cwd: tmp, windowsHide: true, timeout: 30000,
  });
  assert.equal(bytes.length, 0, '두 번째 시간 초과 후 부분 문맥을 게시하지 않는다');
  const after = JSON.parse(fs.readFileSync(savedFile, 'utf8'));
  assert.deepEqual(after, { ...before, 본때: now }, '본때만 지금으로 옮기고 넣은때 · 본판 · 기록크기 · 곳들 · 밖넣은때는 보존한다');
  const retryLogs = logs(launcherState).slice(oldRetryLogs);
  assert.equal(retryLogs.length, 1, '시간 초과 회차는 한 줄만 남긴다');
  const [interrupted] = retryLogs;
  assert.equal(interrupted.Rust폴백, 'exit-124');
  assert.equal(interrupted.git시간초과, 2);
  assert.equal(interrupted.폴백Git중단, 'log');
  results.push({ label: 'Rust와 Node Git 조회가 모두 시간 초과면 본때만 갱신하고 문맥 필드 보존', bytes: 0, sha256: sha256(bytes), launcher: 'exit-124' });
  // Give the reference engines the same saved state so every engine is compared from it.
  seed(retry, after);
  const soon = '2020-01-04T12:05:00.000Z';
  compare('두 번 시간 초과 뒤 일반 입력은 10분 간격으로 쉼', retry, ASK, { prompt: '계속해' },
    { empty: true, at: soon, fault: retry });
  assert.equal(logs(launcherState).length, oldRetryLogs + 1, '간격 안 일반 입력은 Rust와 Git을 다시 띄우지 않는다');
  assert.deepEqual(JSON.parse(fs.readFileSync(savedFile, 'utf8')), after, '간격 안 일반 입력은 상태를 바꾸지 않는다');
  compare('두 번 시간 초과 뒤 다시 묻는 질문은 간격을 건너뛰어 전체 문맥 복원', retry, ASK, request,
    { include: [text], at: soon });
  const overrides = path.join(tmp, 'git-overrides');
  fs.mkdirSync(overrides, { recursive: true });
  fs.writeFileSync(path.join(overrides, 'grafts'), '# fixture\n');
  fs.writeFileSync(path.join(overrides, 'shallow'), '');
  for (const [name, file] of [['GIT_GRAFT_FILE', 'grafts'], ['GIT_SHALLOW_FILE', 'shallow']])
    compare(name + ' 환경에서 실제 Node 폴백', 'env-' + file, START, { source: 'resume' },
      { directRejected: true, fallback: 'exit-1', include: [text], extraEnv: { [name]: path.join(overrides, file) } });
  const grafts = path.join(repo, '.git', 'info', 'grafts');
  fs.writeFileSync(grafts, '# fixture\n');
  compare('graft 저장소에서 실제 Node 폴백', 'grafted', START, { source: 'resume' },
    { directRejected: true, fallback: 'exit-1', include: [text] });
  fs.unlinkSync(grafts);
  touched('2020-01-04T11:00:00Z');
  fs.writeFileSync(transcript, rows(user('시작')));
  compare('낡은 사본·곳 없음', 'stale', START, { source: 'resume' }, { include: ['origin을 따라가지 못해'] });
  const failures = results.filter(r => r.mismatch || r.stateMismatch || r.error);
  assert.equal(sha256(fs.readFileSync(binary)), binarySha256, '검증 도중 실행 파일이 바뀌었습니다.');
  console.log(JSON.stringify({ binarySha256, cases: results.length, passed: results.length - failures.length, results }, null, 2));
  if (failures.length) process.exitCode = 1;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
