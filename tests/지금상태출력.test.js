'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const hook = path.resolve(__dirname, '../tools/지금상태.js');
const startup = 'SessionStart';
const submit = 'UserPromptSubmit';
const timestamp = '2020-01-01T03:00:00Z';

test('실제 훅 CLI가 시작·압축·새 말과 무출력 조건에서 기존 표준출력을 한 글자까지 보존한다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-context-output-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const repo = path.join(dir, 'SYNK-appsscript');
  const state = path.join(dir, 'state');
  const transcript = path.join(dir, 'session.jsonl');
  const fetchHead = path.join(repo, '.git', 'FETCH_HEAD');
  const file = 'experiences/sample/README.md';
  const track = 'docs/_ops/트랙.md';
  const decisions = 'docs/_ops/결정.md';
  const env = {
    ...process.env, SYNK_지금상태뿌리: repo, SYNK_지금상태폴더: state,
    SYNK_지금상태_간격분: '10', SYNK_지금상태_받은때검사: '1',
    GIT_CONFIG_GLOBAL: path.join(dir, 'empty-gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
  };
  function git(args, date) {
    return execFileSync('git', ['-C', repo, ...args], {
      env: { ...env, GIT_AUTHOR_DATE: date || timestamp, GIT_COMMITTER_DATE: date || timestamp },
      encoding: 'utf8', windowsHide: true,
    }).trim();
  }
  function write(relative, text) {
    const target = path.join(repo, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  }
  function run(event, id, extra = {}) {
    const input = JSON.stringify({ session_id: id, hook_event_name: event, transcript_path: transcript, cwd: repo, ...extra });
    return execFileSync(process.execPath, [hook], { env, input, encoding: 'utf8', windowsHide: true, timeout: 30000 });
  }
  const expected = (event, lines) => JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: lines.join('\n') } });
  const decisionHeader = '| 날짜 | 성격 | 결정 | 근거 |\n|---|---|---|---|\n';
  const decision = '결과를 새 문서에 빠짐없이 기록하기로 정했다.';
  write(file, '처음\n');
  write(track, '# 트랙\n');
  write(decisions, decisionHeader);
  git(['init', '-q', '-b', 'master']);
  git(['add', '.']);
  git(['commit', '-q', '-m', '바탕'], '2020-01-01T00:00:00Z');
  write(file, '바뀜\n');
  write(track, '# 트랙\n## 1. 유호님 차례\n- **표본 확인:** [설명](../../experiences/sample/README.md). 남은 일: 결과 확인.\n');
  write(decisions, decisionHeader + '| 2020-01-02 | 확정 | [표본] ' + decision + ' | [설명](../../experiences/sample/README.md) |\n');
  git(['add', '.']);
  git(['commit', '-q', '-m', '결과 기록'], '2020-01-02T00:00:00Z');
  const head = git(['rev-parse', 'HEAD']).slice(0, 9);
  fs.writeFileSync(fetchHead, '');
  const append = (row) => fs.appendFileSync(transcript, JSON.stringify(row) + '\n');
  append({ type: 'user', timestamp, message: { content: '진행해' } });
  assert.equal(run(startup, 'empty', { source: 'resume' }), '', '일할 곳이 없는 세션');
  assert.equal(run(submit, 'empty', { prompt: '이어서' }), '', '10분 간격 안의 새 말');
  append({ type: 'assistant', timestamp, cwd: repo, message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: file } }] } });

  // 같은 입력을 속도 개선 전 훅에 넣어 받은 stdout. 시험 때 만든 판 번호만 채운다.
  const firstLines = [
    '〔지금 상태〕 이 세션이 고치던 곳(experiences/sample)의 지금 기록이다(tools/지금상태.js, origin ' + head + ' · 01-02 09:00). 설계 문서의 일정표 · 여쭐 것 표나 압축 요약보다 이것이 새것이다. 남은 일이나 유호님 차례를 말하기 전에 이것과 맞춘다. 사실 확인에만 쓰고 아래 기록의 압축 표기나 조어를 대화 · 문서 말투로 옮겨 쓰지 않는다.',
    '유호님 차례(트랙 1절) — 이 곳으로 적힌 것은 이 1줄이다:',
    '· 트랙.md:3 표본 확인 · 남은 일: 결과 확인.',
  ];
  const decisionLine = '· 01-02 [표본] 결과를 새 문서에 빠짐없이 기록하기로 정했다. (결정.md:3)';
  const lastLines = [
    '이 곳에 올라온 커밋 1개, 최근: ' + head + ' 01-02 09:00 결과 기록',
    '줄 전체: node tools/기록찾기.js --줄 docs/_ops/트랙.md:3',
  ];
  const full = expected(startup, [
    ...firstLines, '세션 시작 뒤 생긴 결정 행 1개(이 세션이 쓴 것 포함):', decisionLine, ...lastLines,
  ]);
  assert.equal(run(startup, 'empty', { source: 'startup' }), full, '처음 기록을 읽은 뒤 편집이 추가된 세션');
  assert.equal(run(submit, 'prompt', { prompt: '이어서' }), expected(submit, [
    ...firstLines, '마지막으로 넣은 뒤 생긴 결정 행 1개(이 세션이 쓴 것 포함):', decisionLine, ...lastLines,
  ]));
  append({ type: 'user', timestamp, message: { content: decision } });
  assert.equal(run(startup, 'empty', { source: 'resume' }), expected(startup, [...firstLines, ...lastLines]), '재개 때 문맥에서 본 결정 제외');
  assert.equal(run(startup, 'empty', { source: 'compact' }), full, '압축 뒤에는 결정도 복원');
  assert.equal(run(submit, 'empty', { prompt: '이어서' }), '');
  assert.equal(run(startup, 'clear', { source: 'clear' }), '');
  fs.writeFileSync(transcript, '');
  const stale = new Date('2020-01-03T01:20:00Z');
  fs.utimesSync(fetchHead, stale, stale);
  assert.equal(run(startup, 'stale-empty', { source: 'resume' }), expected(startup, [
    '〔지금 상태〕 운영 사본이 01-03 10:20 뒤로 origin을 따라가지 못해 이 세션 일의 지금 기록을 넣지 못했다. 남은 일이나 유호님 차례를 말하기 전에 node tools/기록찾기.js <일 이름>으로 직접 본다.',
  ]));
});
