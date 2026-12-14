'use strict';
// 새 워크트리 가볍게(tools/새워크트리가볍게.js + tools/git훅/post-checkout) — 실제 sh 훅을 임시 저장소에 깔고 git worktree add로 확인한다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const 도구경로 = path.join(__dirname, '..', 'tools', '새워크트리가볍게.js');
const 도구 = require(도구경로);

for (const k of Object.keys(process.env)) if (/^GIT_/.test(k)) delete process.env[k];
delete process.env.SYNK_LIGHT_OFF;
Object.assign(process.env, {
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-light-test-no-global-config'),
  GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid',
});

const 깃 = (폴더, ...args) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: 폴더, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
const 있나 = (폴더, p) => fs.existsSync(path.join(폴더, p));
const 상태 = (폴더) => 깃(폴더, 'status', '--porcelain=v1', '--untracked-files=all').split('\n').filter(Boolean);

function 쓰기(폴더, 경로, 내용) {
  const 파일 = path.join(폴더, 경로);
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(파일, 내용);
}

/** 공용 작업본 하나 — 큰 미디어 폴더 셋과 남길 파일, 훅이 부를 도구(이 저장소의 진짜 도구를 부르는 대리 파일). */
function 새판(t) {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-light-test-'));
  t.after(() => fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 }));
  const 공용 = path.join(뿌리, '공용');
  fs.mkdirSync(공용);
  깃(공용, 'init', '-q', '-b', 'master');
  깃(공용, 'config', 'core.autocrlf', 'false');
  깃(공용, 'config', 'extensions.worktreeConfig', 'true');
  쓰기(공용, 'docs/캐릭터/정본_4K/까몽.png', Buffer.alloc(10, 2));
  쓰기(공용, 'docs/홍보물/x.mp4', Buffer.alloc(10, 3));
  쓰기(공용, 'docs/라디오/y.mp3', Buffer.alloc(10, 4));
  쓰기(공용, 'docs/마케팅/LAB_가/표지.png', Buffer.alloc(10, 5));
  쓰기(공용, 'docs/마케팅/온라인마케팅지도/server.js', 'module.exports = 1;\n');
  쓰기(공용, 'docs/남길.md', '남김\n');
  쓰기(공용, '.gitignore', '/.claude/\n');
  쓰기(공용, 'tools/새워크트리가볍게.js', `require(${JSON.stringify(도구경로)}).main(process.argv.slice(2), { codexRoot: ${JSON.stringify(path.join(뿌리, 'SYNK-worktrees', 'codex'))}, claudeRoot: ${JSON.stringify(path.join(뿌리, 'SYNK-worktrees', 'SYNK-appsscript'))} }).then((c) => { process.exitCode = c; });\n`);
  깃(공용, 'add', '-A');
  깃(공용, 'commit', '-q', '-m', '바탕');
  const 판 = { 뿌리, 공용 };
  판.만들기 = (...args) => spawnSync(process.execPath, ['tools/새워크트리가볍게.js', '--만들기', ...args],
    { cwd: 공용, encoding: 'utf8' });
  /** git worktree add를 그대로 부르고 종료 코드·폴더를 돌려준다. */
  판.워크트리 = (자리, { 바탕 = 'master', env = {} } = {}) => {
    const 폴더 = path.isAbsolute(자리) ? 자리 : path.join(공용, 자리);
    const 가지 = `claude/${path.basename(path.dirname(폴더))}-${path.basename(폴더)}`;
    const r = spawnSync('git', ['worktree', 'add', '-q', '-b', 가지, 폴더, 바탕], { cwd: 공용, encoding: 'utf8', env: { ...process.env, ...env } });
    return { 폴더, status: r.status, stderr: r.stderr };
  };
  판.기록 = () => {
    try { return fs.readFileSync(path.join(공용, '.git', 도구.기록이름), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; }
  };
  return 판;
}

const 빠졌나 = (폴더) => ['docs/캐릭터/정본_4K/까몽.png', 'docs/홍보물/x.mp4', 'docs/라디오/y.mp3', 'docs/마케팅/LAB_가/표지.png'].every((p) => !있나(폴더, p));
const 다있나 = (폴더) => ['docs/캐릭터/정본_4K/까몽.png', 'docs/홍보물/x.mp4', 'docs/라디오/y.mp3', 'docs/마케팅/LAB_가/표지.png'].every((p) => 있나(폴더, p));

test('대상인가: 세션이 만든 워크트리 자리만(D: Codex 포함, D: Claude 제외)', () => {
  assert.equal(도구.대상인가('C:/Users/a/Documents/SYNK-appsscript/.claude/worktrees/gifted-ritchie-b43998'), true);
  assert.equal(도구.대상인가('C:\\Users\\a\\Documents\\SYNK-appsscript\\.claude\\worktrees\\x'), true);
  assert.equal(도구.대상인가('C:/Users/a/.codex/worktrees/booking-safety-20261031/SYNK-appsscript'), true);
  assert.equal(도구.대상인가('D:/SYNK-worktrees/codex/job-1'), true, 'D: Codex 납작 사본');
  assert.equal(도구.대상인가('D:\\SYNK-worktrees\\codex\\job-1\\SYNK-appsscript'), true, 'D: Codex 중첩 사본');
  assert.equal(도구.대상인가('D:/SYNK-worktrees/codex/job-1/inspect-product/'), true, 'D: Codex 특수 하위 사본');
  assert.equal(도구.대상인가('D:/SYNK-worktrees/SYNK-appsscript/sess-1'), false, 'D: Claude 세션 사본은 전체 유지');
  assert.equal(도구.대상인가('D:\\SYNK-worktrees\\SYNK-appsscript\\sess-1\\'), false, 'D: Claude 세션 사본 끝 빗금');
  assert.equal(도구.대상인가('D:/SYNK-worktrees/codex'), false, 'D: Codex 뿌리 폴더');
  assert.equal(도구.대상인가('D:/SYNK-worktrees/codex/job-1/sub/deeper'), false, '세 단 이상 깊은 경로');
  assert.equal(도구.대상인가('C:/Users/me/Documents/SYNK-worktrees/codex/manual-copy'), false, 'Documents 아래 수동 사본은 제외');
  assert.equal(도구.대상인가('C:/SYNK-worktrees/codex/manual-copy'), false, 'D:가 아닌 드라이브의 수동 사본은 제외(GPT final GA4)');
  assert.equal(도구.대상인가('D:/other/SYNK-worktrees/codex/manual-copy'), false, '드라이브 뿌리가 아닌 하위 경로는 제외');
  assert.equal(도구.D클로드사본인가('D:/SYNK-worktrees/SYNK-appsscript/sess-1'), true, 'D: Claude 사본만 자동 복원 대상');
  assert.equal(도구.D클로드사본인가('C:/SYNK-worktrees/SYNK-appsscript/manual-copy'), false, 'C: 수동 사본은 자동 복원하지 않는다(GPT final-r2 GA1)');
  assert.equal(도구.D클로드사본인가('D:/other/SYNK-worktrees/SYNK-appsscript/manual-copy'), false, '다른 상위 경로는 제외');
  assert.equal(도구.대상인가('C:/Users/a/Documents/SYNK-appsscript'), false, '공용 작업본');
  assert.equal(도구.대상인가('C:/Users/a/AppData/Local/SYNK/ops/SYNK-appsscript'), false, '운영 사본');
  assert.equal(도구.대상인가('C:/Users/a/AppData/Local/hermes/runtime/synk-tasks/synk-1/workspace'), false, '헤르메스 작업 폴더');
  assert.equal(도구.대상인가('C:/Users/a/Documents/SYNK-worktrees/company-analytics-read-20261018'), false, '손으로 만든 작업트리');
});

test('대상인가: .claude/worktrees 예약 사본은 비영상 오리진 넷만, 영상 예약 사본은 전체 유지(12-04, Astra P1 #4)', () => {
  const 자리 = 'C:/Users/a/Documents/SYNK-appsscript/.claude/worktrees';
  for (const 이름 of ['sched-origin-plan-1204-0520', 'sched-origin-chief-1204-0600', 'sched-origin-build-1204-0700', 'sched-session-retro-1204-2300']) {
    assert.equal(도구.대상인가(`${자리}/${이름}`), true, 이름);
    assert.equal(도구.대상인가(`${자리}/${이름}/`.replace(/\//g, '\\')), true, `${이름} 역빗금 · 끝 빗금`);
  }
  for (const 이름 of ['sched-synk-daily-lab-1204-0700', 'sched-synk-daily-synkbrief-1204-0700', 'sched-synk-daily-yuhobuilds-1204-0700', 'sched-synk-sns-final-check-1204-0700', 'sched-origin-plan-x-1204-0520']) {
    assert.equal(도구.대상인가(`${자리}/${이름}`), false, 이름);
    assert.equal(도구.대상인가(`${자리}\\${이름}\\`.replace(/\//g, '\\')), false, `${이름} 역빗금`);
  }
  // 예약 이름이 아닌 세션 사본 · GPT 사본은 이전과 같다
  assert.equal(도구.대상인가(`${자리}/gifted-ritchie-b43998`), true);
  assert.equal(도구.대상인가(`${자리}/sched-worktree-move`), true, '예약 꼴(MMDD-HHmm)이 아닌 이름');
  assert.equal(도구.대상인가('C:/Users/a/.codex/worktrees/sched-synk-daily-lab-1204-0700/SYNK-appsscript'), true, '.codex는 그대로');
});

test('훅: .claude/worktrees에 영상 예약 사본을 만들면 미디어가 그대로, 비영상 오리진 사본은 빠진다(12-04)', async (t) => {
  const 판 = 새판(t);
  assert.equal(도구.설치({ 저장소: 판.공용 }).결과, '깔았다');

  for (const 이름 of ['sched-synk-daily-lab-1204-0700', 'sched-synk-sns-final-check-1204-0700']) {
    const 영상 = 판.워크트리(`.claude/worktrees/${이름}`);
    assert.equal(영상.status, 0, 영상.stderr);
    assert.ok(다있나(영상.폴더), `${이름}: 영상 예약 사본은 전체 유지`);
    assert.deepEqual(상태(영상.폴더), []);
  }

  const 오리진 = 판.워크트리('.claude/worktrees/sched-origin-plan-1204-0520');
  assert.equal(오리진.status, 0, 오리진.stderr);
  assert.ok(빠졌나(오리진.폴더), '비영상 오리진 사본은 빠진다');
  assert.equal(fs.readFileSync(path.join(오리진.폴더, 'docs/남길.md'), 'utf8'), '남김\n');

  const 기록 = 판.기록();
  assert.deepEqual(기록.map((줄) => path.basename(줄.폴더)), ['sched-origin-plan-1204-0520'], JSON.stringify(기록));
  assert.equal(기록[0].결과, '가볍게 함');
});

test('대상인가(mainRoot): 승인된 공용 작업본의 .claude/worktrees 바로 아래 비영상 오리진 사본만, 수동 자리의 같은 이름은 아니다(Astra P1 #1 · Fable P3 #4)', () => {
  const mainRoot = 'C:/Users/a/Documents/SYNK-appsscript';
  const 이름 = 'sched-origin-plan-1204-0520';
  assert.equal(도구.대상인가(`${mainRoot}/.claude/worktrees/${이름}`, { mainRoot }), true, '승인된 자리');
  assert.equal(도구.대상인가(`${mainRoot}\\.claude\\worktrees\\${이름}\\`.replace(/\//g, '\\'), { mainRoot: mainRoot.toUpperCase() }), true, '역빗금 · 끝 빗금 · 대소문자');
  for (const 남 of [`C:/manual/.claude/worktrees/${이름}`, `D:/manual/.claude/worktrees/${이름}`, `${mainRoot}/sub/.claude/worktrees/${이름}`, `${mainRoot}/.claude/worktrees/${이름}/docs`])
    assert.equal(도구.대상인가(남, { mainRoot }), false, 남);
  assert.equal(도구.대상인가(`${mainRoot}/.claude/worktrees/sched-synk-daily-lab-1204-0700`, { mainRoot }), false, '영상 예약 사본은 mainRoot와 상관없이 제외');
  // sched-* 가 아닌 세션 사본 · GPT 사본은 mainRoot를 줘도 이전과 같다
  assert.equal(도구.대상인가('C:/elsewhere/.claude/worktrees/gifted-ritchie-b43998', { mainRoot }), true);
  assert.equal(도구.대상인가('C:/Users/a/.codex/worktrees/job/SYNK-appsscript', { mainRoot }), true);
  assert.equal(도구.대상인가('D:/SYNK-worktrees/codex/job-1', { mainRoot }), true);

  assert.equal(도구.영상예약사본인가(`${mainRoot}/.claude/worktrees/sched-synk-daily-lab-1204-0700`, { mainRoot }), true);
  assert.equal(도구.영상예약사본인가(`${mainRoot}/.claude/worktrees/sched-synk-sns-final-check-1204-0700`), true);
  assert.equal(도구.영상예약사본인가(`C:/manual/.claude/worktrees/sched-synk-daily-lab-1204-0700`, { mainRoot }), false, '다른 자리');
  assert.equal(도구.영상예약사본인가(`${mainRoot}/.claude/worktrees/${이름}`, { mainRoot }), false, '비영상 오리진');
  assert.equal(도구.영상예약사본인가(`${mainRoot}/.claude/worktrees/gifted-ritchie-b43998`, { mainRoot }), false, '예약 이름 아님');
});

test('대상인가 · 영상예약사본인가: 중첩된 .claude/worktrees 안의 예약 이름 수동 사본은 mainRoot가 있든 없든 false(Astra P1 #1 3차)', () => {
  const mainRoot = 'C:/Users/a/Documents/SYNK-appsscript';
  for (const 이름 of ['sched-origin-plan-1204-0520', 'sched-synk-daily-lab-1204-0700']) {
    const 중첩 = `${mainRoot}/.claude/worktrees/parent/.claude/worktrees/${이름}`;
    for (const 경로 of [중첩, `${중첩}/`.replace(/\//g, '\\')]) {
      assert.equal(도구.대상인가(경로), false, `대상인가 mainRoot 없음: ${경로}`);
      assert.equal(도구.대상인가(경로, { mainRoot }), false, `대상인가 mainRoot: ${경로}`);
      assert.equal(도구.영상예약사본인가(경로), false, `영상예약사본인가 mainRoot 없음: ${경로}`);
      assert.equal(도구.영상예약사본인가(경로, { mainRoot }), false, `영상예약사본인가 mainRoot: ${경로}`);
    }
    // <이름> 뒤 하위 폴더도 .claude/worktrees 매칭에서 빠진다
    assert.equal(도구.대상인가(`${mainRoot}/.claude/worktrees/${이름}/sub`), false, `${이름}/sub`);
    assert.equal(도구.영상예약사본인가(`${mainRoot}/.claude/worktrees/${이름}/sub`), false, `${이름}/sub`);
  }
  assert.equal(도구.대상인가(`${mainRoot}/.claude/worktrees/parent/.claude/worktrees/gifted-ritchie-b43998`), false, '중첩된 세션 이름도 제외');
  assert.equal(도구.대상인가(`${mainRoot}/.claude/worktrees/gifted-ritchie-b43998/sub`), false, '세션 사본 하위 폴더도 제외');
  assert.equal(도구.대상인가('C:/repo/.claude/worktrees/.claude/worktrees/manual'), false, '연달아 나오는 .claude/worktrees도 중첩으로 센다');
  // 바로 아래 승인 자리는 그대로
  assert.equal(도구.대상인가(`${mainRoot}/.claude/worktrees/sched-origin-plan-1204-0520`, { mainRoot }), true);
  assert.equal(도구.영상예약사본인가(`${mainRoot}/.claude/worktrees/sched-synk-daily-lab-1204-0700`, { mainRoot }), true);
});

test('훅: --git-common-dir 조회가 실패해 공용 작업본을 모르면 경량화 · 복원 없이 건너뛴다(fail-closed, Astra P1 #2 3차)', async (t) => {
  const 판 = 새판(t);
  도구.설치({ 저장소: 판.공용 });
  const 앞 = '0000000000000000000000000000000000000000';
  const 실패 = () => { throw new Error('git rev-parse --git-common-dir — 실패'); };

  // 승인 자리의 비영상 오리진 사본: 원래라면 경량화 대상
  const 오리진 = 판.워크트리('.claude/worktrees/sched-origin-plan-1204-0520', { env: { SYNK_LIGHT_OFF: '1' } });
  assert.equal(오리진.status, 0, 오리진.stderr);
  const r1 = await 도구.훅([앞, 'x', '1'], { cwd: 오리진.폴더, env: {}, 공용찾기: 실패 });
  assert.equal(r1.결과, '건너뜀', JSON.stringify(r1));
  assert.match(r1.이유, /공용 작업본을 찾지 못했다/);
  assert.ok(다있나(오리진.폴더), '경량화하지 않았다');

  // 경량 부모에서 파생돼 sparse 설정을 물려받은 영상 예약 사본: 원래라면 복원 대상
  const 부모 = 판.워크트리('.claude/worktrees/sparse-parent');
  assert.equal(부모.status, 0, 부모.stderr);
  assert.ok(빠졌나(부모.폴더), '부모는 경량');
  const 영상폴더 = path.join(판.공용, '.claude', 'worktrees', 'sched-synk-daily-lab-1204-0700');
  const w = spawnSync('git', ['worktree', 'add', '-q', '-b', 'sched-synk-daily-lab-1204-0700', 영상폴더, 'master'],
    { cwd: 부모.폴더, encoding: 'utf8', env: { ...process.env, SYNK_LIGHT_OFF: '1' } });
  assert.equal(w.status, 0, w.stderr);
  const 전 = 다있나(영상폴더);
  const r2 = await 도구.훅([앞, 'x', '1'], { cwd: 영상폴더, env: {}, 공용찾기: 실패 });
  assert.equal(r2.결과, '건너뜀', JSON.stringify(r2));
  assert.equal(다있나(영상폴더), 전, '복원도 하지 않았다(상태 그대로)');
  assert.ok(!판.기록().some((줄) => 줄.복원 || 줄.폴더 === 오리진.폴더), JSON.stringify(판.기록()));
});

test('훅: 수동 자리 .claude/worktrees의 비영상 오리진 이름 사본은 건드리지 않는다(Astra P1 #1)', async (t) => {
  const 판 = 새판(t);
  도구.설치({ 저장소: 판.공용 });
  const 수동 = 판.워크트리(path.join(판.뿌리, 'manual', '.claude', 'worktrees', 'sched-origin-plan-1204-0520'));
  assert.equal(수동.status, 0, 수동.stderr);
  assert.ok(다있나(수동.폴더), '수동 자리 사본은 전체 유지');
  assert.deepEqual(판.기록(), []);
});

test('훅: 경량 부모에서 파생된 영상 예약 사본도 자동으로 전체 복원한다(Astra P1 #2)', async (t) => {
  const 판 = 새판(t);
  도구.설치({ 저장소: 판.공용 });
  const 부모 = 판.워크트리('.claude/worktrees/sparse-parent');
  assert.equal(부모.status, 0, 부모.stderr);
  assert.ok(빠졌나(부모.폴더), '부모는 경량');

  const 영상폴더 = path.join(판.공용, '.claude', 'worktrees', 'sched-synk-daily-lab-1204-0700');
  const r = spawnSync('git', ['worktree', 'add', '-q', '-b', 'sched-synk-daily-lab-1204-0700', 영상폴더, 'master'], { cwd: 부모.폴더, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(다있나(영상폴더), '영상 예약 사본은 미디어 4개가 모두 있다');
  assert.deepEqual(상태(영상폴더), []);
  const 복원 = 판.기록().filter((줄) => 줄.복원);
  assert.equal(복원.length, 1, '훅이 복사된 sparse 설정을 보고 되살렸다');
  assert.ok(복원.every((줄) => 줄.복원 === '영상예약전체유지' && 줄.결과 === '되살림'), JSON.stringify(복원));
});

test('훅 → 되살림 → 첫 예약사본 들기: synk-light-done 표식 덕분에 복원한 미디어를 다시 빼지 않는다(Astra P2 #1)', async (t) => {
  const 판 = 새판(t);
  도구.설치({ 저장소: 판.공용 });
  const 오리진 = 판.워크트리('.claude/worktrees/sched-origin-chief-1204-0600');
  assert.equal(오리진.status, 0, 오리진.stderr);
  assert.ok(빠졌나(오리진.폴더), '생성 훅이 뺐다');
  const 깃폴더 = path.resolve(오리진.폴더, 깃(오리진.폴더, 'rev-parse', '--git-dir').trim());
  assert.ok(fs.existsSync(path.join(깃폴더, 도구.가볍게표식이름)), '훅이 표식을 남겼다');
  assert.equal(판.기록().at(-1).표식, true);

  const 되 = execFileSync(process.execPath, [path.join(__dirname, '..', 'tools', '바로올리기.js'), '가볍게', '--되살림', '--실행', '--json'], { cwd: 오리진.폴더, encoding: 'utf8' });
  assert.equal(JSON.parse(되).결과, '되살림', 되);
  assert.ok(다있나(오리진.폴더), '되살림으로 전체가 돌아왔다');

  const 예약사본 = require(path.join(__dirname, '..', 'tools', '예약사본.js'));
  const 들 = 예약사본.들기({ 저장소: 오리진.폴더, 실행: true, 자리: path.join(판.뿌리, '앱사본자리') });
  assert.equal(들.가볍게.결과, '이미 가볍게 함', JSON.stringify(들.가볍게));
  assert.ok(다있나(오리진.폴더), '첫 들기가 복원한 미디어를 다시 빼지 않는다');
});

test('훅: 세션 워크트리를 만들면 큰 미디어 폴더·파일이 빠지고 코드·문서와 D: Claude 사본은 그대로', async (t) => {
  const 판 = 새판(t);
  const 깔기 = 도구.설치({ 저장소: 판.공용 });
  assert.equal(깔기.결과, '깔았다', JSON.stringify(깔기));
  assert.ok(!fs.readFileSync(깔기.자리, 'utf8').includes('\r'), '깐 훅은 LF');
  assert.equal(도구.설치({ 저장소: 판.공용 }).결과, '이미 깔림');
  assert.equal(도구.상태({ 저장소: 판.공용 }).깔림, true);

  const 클 = 판.워크트리('.claude/worktrees/a');
  assert.equal(클.status, 0, 클.stderr);
  assert.ok(빠졌나(클.폴더), 'Claude 워크트리에서 미디어 빠짐');
  assert.equal(fs.readFileSync(path.join(클.폴더, 'docs/남길.md'), 'utf8'), '남김\n');
  assert.ok(있나(클.폴더, 'docs/마케팅/온라인마케팅지도/server.js'), '마케팅 안 서버 코드는 남음');
  assert.deepEqual(상태(클.폴더), []);
  assert.equal(깃(클.폴더, 'config', '--show-scope', '--get', 'core.sparseCheckout').split(/\s+/)[0], 'worktree', '그 워크트리 설정에만');
  assert.ok(다있나(판.공용), '공용 작업본은 그대로');

  const 지 = 판.워크트리(path.join(판.뿌리, '.codex', 'worktrees', 'b', 'SYNK-appsscript'));
  assert.equal(지.status, 0, 지.stderr);
  assert.ok(빠졌나(지.폴더), 'GPT 워크트리도 빠짐');

  const 디코 = 판.워크트리(path.join(판.뿌리, 'SYNK-worktrees', 'codex', 'job-1', 'SYNK-appsscript'));
  assert.equal(디코.status, 0, 디코.stderr);
  assert.ok(빠졌나(디코.폴더), 'D: Codex 워크트리도 자동 경량화');
  assert.ok(있나(디코.폴더, 'docs/마케팅/온라인마케팅지도/server.js'), 'D: Codex 사본에 서버 코드는 남음');
  assert.deepEqual(상태(디코.폴더), []);

  const 디클 = 판.워크트리(path.join(판.뿌리, 'SYNK-worktrees', 'SYNK-appsscript', 'sess-1'));
  assert.equal(디클.status, 0, 디클.stderr);
  assert.ok(다있나(디클.폴더), 'D: Claude 세션 사본은 제작 품질 때문에 전체 유지');

  // GPT final GA3: 경량화된 D: Codex 사본 안에서 D: Claude 사본을 만들어도 훅이 즉시 전체 복원한다
  const 디클2폴더 = path.join(판.뿌리, 'SYNK-worktrees', 'SYNK-appsscript', 'sess-from-sparse');
  const 디클2 = spawnSync('git', ['worktree', 'add', '-q', '-b', 'claude/sess-from-sparse', 디클2폴더, 'master'], { cwd: 디코.폴더, encoding: 'utf8' });
  assert.equal(디클2.status, 0, 디클2.stderr);
  assert.ok(다있나(디클2폴더), '경량 사본에서 파생된 D: Claude 사본도 전체 파일이 복원된다');
  assert.deepEqual(상태(디클2폴더), []);

  const 밖 = 판.워크트리(path.join(판.뿌리, 'SYNK-worktrees', 'c'));
  assert.equal(밖.status, 0, 밖.stderr);
  assert.ok(다있나(밖.폴더), '세션 자리가 아닌 워크트리는 그대로');

  const 수동 = 판.워크트리(path.join(판.뿌리, 'other', 'SYNK-worktrees', 'codex', 'manual-copy'));
  assert.equal(수동.status, 0, 수동.stderr);
  assert.ok(다있나(수동.폴더), '다른 상위 경로 아래 codex 이름 수동 사본은 그대로');

  const 기록 = 판.기록();
  const 가볍게기록 = 기록.filter((줄) => 줄.결과 === '가볍게 함');
  assert.equal(가볍게기록.length, 3, JSON.stringify(기록));
  assert.ok(가볍게기록.every((줄) => 줄.파일 === 4), JSON.stringify(기록));
});

test('훅: 끈 때 · 이미 있는 워크트리의 checkout · 도구가 깨진 판에서는 아무것도 하지 않고 git을 막지 않는다', async (t) => {
  const 판 = 새판(t);
  도구.설치({ 저장소: 판.공용 });

  const 끔 = 판.워크트리('.claude/worktrees/off', { env: { SYNK_LIGHT_OFF: '1' } });
  assert.equal(끔.status, 0, 끔.stderr);
  assert.ok(다있나(끔.폴더), 'SYNK_LIGHT_OFF면 그대로');
  깃(끔.폴더, 'checkout', '-q', '-b', 'claude/off-2');
  assert.ok(다있나(끔.폴더), '이미 있는 워크트리에서 가지를 바꿔도 그대로(새 워크트리 때만)');

  // 도구가 던지는 판에서 워크트리를 만들어도 git worktree add는 성공한다
  쓰기(판.공용, 'tools/새워크트리가볍게.js', "throw new Error('깨짐');\n");
  깃(판.공용, 'commit', '-q', '-am', '깨진 도구');
  const 깨 = 판.워크트리('.claude/worktrees/broken');
  assert.equal(깨.status, 0, 깨.stderr);
  assert.ok(다있나(깨.폴더));

  // 도구가 없는 옛 판에서도 그대로
  fs.rmSync(path.join(판.공용, 'tools/새워크트리가볍게.js'));
  깃(판.공용, 'commit', '-q', '-am', '도구 없음');
  const 옛 = 판.워크트리('.claude/worktrees/old');
  assert.equal(옛.status, 0, 옛.stderr);
  assert.ok(다있나(옛.폴더));
  assert.deepEqual(판.기록(), []);
});

test('훅: 경량 부모의 무늬를 물려받은 Codex와 비영상 오리진 사본은 다시 경량화하지 않는다', (t) => {
  const 판 = 새판(t);
  도구.설치({ 저장소: 판.공용 });
  const 부모 = 판.워크트리('.claude/worktrees/parent');
  assert.equal(부모.status, 0, 부모.stderr);
  assert.equal(판.기록()[0].결과, '가볍게 함');
  assert.ok(도구.이미가볍게인가(부모.폴더), '공통 가볍게()가 쓴 무늬와 일치');

  const 코덱스 = path.join(판.뿌리, 'SYNK-worktrees', 'codex', 'child');
  const 예약 = path.join(판.공용, '.claude', 'worktrees', 'sched-origin-plan-1215-0520');
  for (const 폴더 of [코덱스, 예약]) {
    깃(부모.폴더, 'worktree', 'add', '-q', '--detach', 폴더, 'HEAD');
    assert.ok(빠졌나(폴더));
    assert.deepEqual(상태(폴더), []);
    const 줄 = 판.기록().at(-1);
    assert.equal(path.resolve(줄.폴더), 폴더);
    assert.equal(줄.결과, '이미 가볍게 함');
    assert.equal(줄.표식, 폴더 === 예약 ? true : undefined);
    assert.equal(있나(깃(폴더, 'rev-parse', '--git-dir').trim(), 도구.가볍게표식이름), 폴더 === 예약);
  }
});

test('이미가볍게인가: 줄바꿈과 빈 줄만 무시하고 설정이나 무늬가 다르면 생략하지 않는다', (t) => {
  const { 공용 } = 새판(t);
  const 파일 = '.git/info/sparse-checkout';
  const 무늬 = 도구.예상무늬();
  깃(공용, 'config', '--worktree', 'core.sparseCheckout', 'true');
  assert.equal(도구.이미가볍게인가(공용), false, '파일 없음');
  쓰기(공용, 파일, 무늬.join('\r\n\r\n') + '\r\n');
  assert.equal(도구.이미가볍게인가(공용), true);
  for (const 변경 of [무늬.slice(1), [...무늬].reverse(), [...무늬, '/docs/홍보물/**'], ['/* ', ...무늬.slice(1)]]) {
    쓰기(공용, 파일, 변경.join('\n'));
    assert.equal(도구.이미가볍게인가(공용), false);
  }
  쓰기(공용, 파일, 무늬.join('\n'));
  깃(공용, 'config', '--worktree', 'core.sparseCheckout', 'false');
  assert.equal(도구.이미가볍게인가(공용), false);
});

test('--만들기: D: Codex 새 가지는 첫 checkout부터 미디어를 쓰지 않고 코드와 문서만 꺼낸다', (t) => {
  const 판 = 새판(t);
  도구.설치({ 저장소: 판.공용 });
  깃(판.공용, 'config', 'extensions.worktreeConfig', 'false');
  // 미디어를 전부 꺼냈다가 나중에 지우는 구현도 잡도록 checkout 필터에서 실패시킨다.
  쓰기(판.공용, '.git/info/attributes', '*.png filter=media\n*.mp4 filter=media\n*.mp3 filter=media\n');
  깃(판.공용, 'config', 'filter.media.smudge', 'node -e "process.exit(1)"');
  깃(판.공용, 'config', 'filter.media.required', 'true');
  const 폴더 = path.join(판.뿌리, 'SYNK-worktrees', 'codex', 'job-2', 'SYNK-appsscript');
  const r = 판.만들기(폴더, '-b', 'codex/new', 'master');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /가볍게 만듦/);
  assert.ok(빠졌나(폴더));
  assert.ok(있나(폴더, 'docs/마케팅/온라인마케팅지도/server.js'));
  assert.equal(fs.readFileSync(path.join(폴더, 'docs/남길.md'), 'utf8'), '남김\n');
  assert.equal(깃(폴더, 'branch', '--show-current').trim(), 'codex/new');
  assert.deepEqual(깃(폴더, 'config', '--show-scope', '--get', 'core.sparseCheckout').trim().split(/\s+/), ['worktree', 'true']);
  assert.ok(도구.이미가볍게인가(폴더));
  assert.deepEqual(상태(폴더), []);
  assert.ok(다있나(판.공용));
  assert.deepEqual(판.기록().map((줄) => 줄.결과), ['가볍게 만듦']);
});

test('--만들기: D: Claude는 전체를 꺼내고 --분리로 만든 오리진 예약 사본에만 표식을 남긴다', (t) => {
  const 판 = 새판(t);
  도구.설치({ 저장소: 판.공용 });
  const 전체 = path.join(판.뿌리, 'SYNK-worktrees', 'SYNK-appsscript', 'full');
  const r = 판.만들기(전체, '-b', 'claude/full');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /전체 만듦/);
  assert.ok(다있나(전체));
  assert.deepEqual(상태(전체), []);
  assert.equal(깃(전체, 'branch', '--show-current').trim(), 'claude/full');
  assert.deepEqual(판.기록(), []);

  const 경로 = '.claude/worktrees/sched-origin-chief-1215-0600';
  const 예약 = path.join(판.공용, 경로);
  const 분리 = 판.만들기(경로, '--분리', 'master');
  assert.equal(분리.status, 0, 분리.stderr);
  assert.equal(깃(예약, 'branch', '--show-current').trim(), '');
  assert.ok(빠졌나(예약));
  assert.deepEqual(상태(예약), []);
  assert.ok(있나(깃(예약, 'rev-parse', '--git-dir').trim(), 도구.가볍게표식이름));
  assert.equal(판.기록().at(-1).표식, true);
  assert.equal(판.기록().at(-1).결과, '가볍게 만듦');
});

test('만들기: 경량 부모에서 만든 수동 사본은 훅이 없어도 전체를 꺼낸다', (t) => {
  const 판 = 새판(t);
  const 부모 = 도구.만들기({ 저장소: 판.공용, 경로: '.claude/worktrees/parent' });
  assert.equal(부모.결과, '가볍게 만듦', 부모.이유);
  const 폴더 = path.join(판.뿌리, 'manual');
  const r = 도구.만들기({ 저장소: 부모.폴더, 경로: 폴더, 분리: true });
  assert.deepEqual(r, { 결과: '전체 만듦', 폴더 });
  assert.ok(다있나(폴더));
  assert.deepEqual(상태(폴더), []);
  assert.ok(빠졌나(부모.폴더));
});

test('--만들기: 잘못된 인자와 기존 경로는 종료 1로 알리고 기존 파일은 보존한다', (t) => {
  const 판 = 새판(t);
  const 경로 = '.claude/worktrees/taken';
  for (const args of [[], ['--분리'], [경로, '-b'], [경로, '--오타'], [경로, 'master', 'HEAD'], [경로, '-b', 'new', '--분리']]) {
    const r = 판.만들기(...args);
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /사용법: .*--만들기 <경로>/);
  }
  assert.ok(!있나(판.공용, 경로));
  쓰기(판.공용, 경로 + '/keep', '보존');
  const r = 판.만들기(경로, '--분리');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /git worktree add/);
  assert.equal(fs.readFileSync(path.join(판.공용, 경로, 'keep'), 'utf8'), '보존');
  assert.deepEqual(판.기록(), []);
});

test('만들기: 공용 위치를 모르면 시작하지 않고 checkout 실패 시 새 워크트리와 가지를 보존한다', (t) => {
  const 판 = 새판(t);
  const 경로 = '.claude/worktrees/unfinished';
  const 폴더 = path.join(판.공용, 경로);
  const 실패 = 도구.만들기({ 저장소: 판.공용, 경로, 공용찾기() { throw new Error('조회 실패'); } });
  assert.equal(실패.결과, '멈춤');
  assert.match(실패.이유, /조회 실패/);
  assert.ok(!fs.existsSync(폴더));

  쓰기(판.공용, '.git/info/attributes', '*.md filter=broken\n');
  깃(판.공용, 'config', 'filter.broken.smudge', 'node -e "process.exit(1)"');
  깃(판.공용, 'config', 'filter.broken.required', 'true');
  const r = 판.만들기(경로, '-b', 'unfinished');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /git checkout -q HEAD/);
  assert.ok(있나(폴더, '.git'));
  assert.equal(깃(폴더, 'branch', '--show-current').trim(), 'unfinished');
  assert.deepEqual(판.기록(), []);
  assert.ok(다있나(판.공용));
});

test('설치: 남의 post-checkout 훅은 덮지 않는다', (t) => {
  const 판 = 새판(t);
  const 자리 = path.join(판.공용, '.git', 'hooks', 'post-checkout');
  fs.writeFileSync(자리, '#!/bin/sh\necho 남의 훅\n');
  const r = 도구.설치({ 저장소: 판.공용 });
  assert.equal(r.결과, '멈춤', JSON.stringify(r));
  assert.equal(fs.readFileSync(자리, 'utf8'), '#!/bin/sh\necho 남의 훅\n');
});
