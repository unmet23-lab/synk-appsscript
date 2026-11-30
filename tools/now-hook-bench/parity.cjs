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
const target = process.env.CARGO_TARGET_DIR || path.join(__dirname, 'target');
const binary = path.resolve(args[1] || path.join(target, 'release', 'synk-now-hook-bench' + (process.platform === 'win32' ? '.exe' : '')));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const binarySha256 = sha256(fs.readFileSync(binary));
const nodeHook = path.join(__dirname, '..', '지금상태.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-hook-parity-'));
const repo = path.join(tmp, 'SYNK-appsscript');
const nodeState = path.join(tmp, 'node-state');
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
  write(decisions, table);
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
  write(decisions, table +
    '| 2020-01-02 | 확정 | [한글 표본] ' + text + ' | [설명](../../' + filepath(first) + ') |\n' +
    '| 2020-01-02 | 확정 | [바깥 연구 · 검토] 외부 결과를 보관한다. | [별도](../../experiences/밖/a.md) |\n' +
    '| 2020-01-02 | 확정 | [검수 규칙 · 공통] 문서를 먼저 확인한다. | 근거 |\n');
  const main = commit('본줄의 변경', '2020-01-02T09:00:00Z');
  git(['merge', '-q', '--no-ff', '-m', '두 갈래 합침', 'side'], '2020-01-03T00:00:00Z');
  return { base, main, merged: git(['rev-parse', 'HEAD']) };
}

const user = content => ({ type: 'user', timestamp: started, message: { content } });
const edit = place => ({ type: 'assistant', timestamp: started, cwd: repo,
  message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: filepath(place) } }] } });
const rows = (...list) => list.map(row => JSON.stringify(row) + '\n').join('');
function seed(id, state) {
  for (const dir of [nodeState, rustState]) fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify(state));
}
function logicalState(dir, id) {
  const p = path.join(dir, id + '.json');
  if (!fs.existsSync(p)) return null;
  const state = JSON.parse(fs.readFileSync(p, 'utf8'));
  return Object.fromEntries(['본때', '본판', '기록크기', '넣은때', '밖넣은때', '곳들', '보류판']
    .map(key => [key, state[key] ?? (key === '곳들' || key === '보류판' ? [] : null)]));
}
function compare(label, id, event, extra, { include = [], exclude = [], empty = false, at = now } = {}) {
  const input = Buffer.from(JSON.stringify({ cwd: repo, session_id: id, transcript_path: transcript, hook_event_name: event, ...extra }));
  const options = { env: { ...env, PARITY_TIME_MS: String(Date.parse(at)) }, cwd: tmp, input, windowsHide: true, timeout: 30000 };
  const expected = execFileSync(process.execPath, ['--require', clock, nodeHook], options);
  const rendered = expected.length ? JSON.parse(expected).hookSpecificOutput.additionalContext : '';
  assert.equal(!expected.length, empty, label + '의 기준 출력 유무');
  for (const s of include) assert.ok(rendered.includes(s), label + '의 기준 출력에 필요한 글: ' + s + '\n' + rendered);
  for (const s of exclude) assert.ok(!rendered.includes(s), label + '의 기준 출력에서 빠져야 하는 글: ' + s);
  const result = { label, bytes: expected.length, sha256: sha256(expected) };
  try {
    const actual = execFileSync(binary, ['--repo', repo, '--state-dir', rustRoot, '--now', at], options);
    if (!actual.equals(expected)) {
      let pos = 0;
      while (pos < Math.min(actual.length, expected.length) && actual[pos] === expected[pos]) pos++;
      const sample = b => b.subarray(Math.max(0, pos - 16), pos + 100).toString('utf8');
      result.mismatch = { byte: pos, node: sample(expected), rust: sample(actual), rustBytes: actual.length };
    }
    const node = logicalState(nodeState, id), rust = logicalState(rustState, id);
    if (JSON.stringify(node) !== JSON.stringify(rust)) result.stateMismatch = { node, rust };
  } catch (error) { result.error = String(error.stderr || error.message).slice(0, 500); }
  results.push(result);
}
function touched(date) {
  const t = new Date(date);
  fs.writeFileSync(fetchHead, '');
  fs.utimesSync(fetchHead, t, t);
}
try {
  for (const dir of [repo, nodeState, rustState]) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(clock, "Date.now = () => Number(process.env.PARITY_TIME_MS);\n");
  const { base, main, merged } = makeHistory();
  touched(now);
  fs.writeFileSync(transcript, rows(user('시작')));
  compare('고친 곳 없음', 'empty', START, { source: 'resume' }, { empty: true });
  compare('세션 밖', 'outside', START, { source: 'resume', cwd: tmp }, { empty: true });
  fs.appendFileSync(transcript, rows(edit(first)));
  compare('곳 생김·분기 뒤 병합', 'empty', START, { source: 'startup' }, { include: ['갈래의 변경', '본줄의 변경', text], exclude: ['두 갈래 합침'] });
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
