'use strict';
// Gemini(네온) 예약 회차에만 주는 명령 허락 규칙과, 허락 거절로 끊긴 회차를 같은 대화에서 잇는 길을 본다. 진짜 agy는 부르지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 허락 = require('../tools/클로드예약/lib/네온허락.js');

const 작업 = path.join(os.tmpdir(), 'synk-slot-1');
const 예약본 = path.join(os.tmpdir(), 'ops', 'SYNK-appsscript');
const 설정 = 허락.회차설정({ cwd: 작업, 뿌리들: [예약본] });
const 판정 = (줄) => 허락.판정(설정, 줄);
const 슬래시 = (p) => p.replace(/\\/g, '/');

test('우리 도구, 브라우저, 작업 폴더 Git은 묻지 않고 돈다', () => {
  for (const 줄 of [
    'node tools/회고뽑기.js 대기',
    'node tools/path자료/원문대조.mjs 확정 --같음 --판단 "C:/Users/a b/판단_17.json" --실행',
    "node 'tools/오리진성과보고.mjs' --작업 261213-MARKETING-mn",
    `node "${슬래시(예약본)}/tools/작업실예약.js" 상태 "docs/마케팅/LAB_x" --캐시`,
    `node ${작업}${path.sep}tools${path.sep}예약큐.js --일수 7 2>&1 | Select-Object -Last 20`,
    'python -I -X utf8 tools/최종확인묶음.py --out "a b"',
    'ego-browser nodejs -e "await import(\'file:///C:/Users/x/th-post.mjs\')"',
    'Get-Date; git status --short; git log origin/master -3 --oneline',
    'git add docs/a.md\ngit commit -m "기록: 100% 두 줄 #1 @유호"',
    'git add -A; git commit -q -F .tmp/글.txt',
    'git log origin/master -n 3 --format="%h %s" -- "docs/가 나"; git show --stat --format= HEAD~1',
    'Write-Output "---"; Get-Date -Format "yyyy-MM-dd HH:mm"; echo 끝',
    'node tools/예약큐.js --일수 7 | Select-String -Pattern "걸린|바뀜"',
    'Get-Content .tmp/단계.mjs -Raw | ego-browser nodejs',
    'git diff origin/master..HEAD --stat -- docs tools/a.js .github ./docs/a.md *.md; git show HEAD~1:docs/a.md; git show "HEAD:docs/가 나.md"; git log -n5 HEAD^ .',
    'git add docs/push.md; git commit -F .tmp/글.txt', 'git commit -m "git push --force 차단 규칙 보강"', `git commit -F "${슬래시(작업)}/.tmp/글.txt"`,
    `node tools/a.js --글="가 나" '--나=#1' ""`,
    'git fetch origin master; node tools/예약사본.js 넘기기 --실행;',
    'node tools/lib/LAB이야기관문.js docs/x; Write-Output "GATE=$LASTEXITCODE"',
    'Get-Content -Raw -Encoding UTF8 ".tmp/질문.md" | node tools/codex계정.js exec -s read-only -',
  ]) assert.equal(판정(줄), '허락', 줄);
});

test('다른 명령을 섞거나 조립한 줄은 허락 목록에 들지 않는다', () => {
  for (const 줄 of [
    'Remove-Item -Recurse -Force docs',
    'node tools/예약큐.js; Remove-Item a',
    'node tools/예약큐.js & calc',
    'node tools/예약큐.js | Out-File C:/x',
    'node tools/예약큐.js > C:/x',
    'node tools/예약큐.js $(Remove-Item a)',
    'node tools/예약큐.js "$(Remove-Item a)"',
    'node tools/예약큐.js (Remove-Item a)',
    'node tools/예약큐.js `\nRemove-Item a',
    'node tools/예약큐.js\nRemove-Item a',
    'node tools/예약큐.js “; Remove-Item a; ”',
    'node tools/예약큐.js "가”; Remove-Item a; “나"',
    '$x="tools/a.js"; node $x',
    'node -e "require(\'fs\')"',
    'node tools/../밖.js', 'node tools/.숨김/a.js', 'node C:/남의/tools/a.js', 'node mytools/a.js', 'node tools/a.json',
    'git push origin master', 'git reset --hard', 'git checkout HEAD -- .', 'git clean -fd', 'git -C C:/다른곳 commit -m x', 'git -c core.pager=x log',
    'git fetch --upload-pack=x origin', 'gitk', 'claude -p 안녕',
    // PowerShell은 #부터 줄 끝까지를 주석으로, --% 뒤를 글 그대로 읽어 따옴표가 열리지 않는다. 다음 줄이 명령이 된다.
    "git status # '\nRemove-Item a\n# '", 'echo # "\nRemove-Item a\n# "', 'git status --% "\nRemove-Item a\n# "',
    'git commit -m "첫 줄\n둘째 줄"',
    // 변수 펼치기와 이어 붙인 변수 이름
    "Write-Output '--short' -OutVariable opts; git status @opts", 'git status @opts', 'echo "$LASTEXITCODEsuffix"', 'echo $LASTEXITCODEsuffix',
    // 작업 폴더 밖에 쓰거나 밖을 읽는 길, 프로그램을 돌리는 옵션, 커밋 검사를 건너뛰는 옵션
    'git diff --output=../probe.txt HEAD~1 HEAD', 'git diff "--output=../probe.txt"', 'git log --ext-diff', 'git show --textconv HEAD', 'git add -f 비밀.txt', 'git commit -n -m x', 'git commit --no-verify -m x', 'git commit --amend',
    'Get-Content -Raw C:/Windows/win.ini | node tools/예약큐.js', 'Get-Content -Raw ../../probe.txt | node tools/예약큐.js', 'Get-Content .env | node tools/예약큐.js',
    // 따옴표 밖 쉼표는 PowerShell에서 배열이 되어 경로와 인자가 둘로 갈린다
    'Get-Content -Raw README.md,../probe.txt | node tools/예약큐.js', 'git diff README.md,--output=x', 'git log --format=%h,--output=x',
    'git commit -F ../probe.txt', 'git commit --file="../probe.txt"', 'git commit -F C:/x/probe.txt', 'git diff README.md ../probe.txt', 'git diff README.md ..', 'git diff README.md ./../probe.txt',
    'git diff README.md "docs/../../probe.txt"', 'git diff README.md C:/probe.txt', 'git diff README.md "C:probe.txt"', 'git diff README.md ~/probe.txt', 'git diff a /probe.txt', 'git diff a \\\\server\\x',
    // 큰 글자와 작은 글자의 뜻이 다른 옵션
    'python -x utf8 tools/최종확인묶음.py', 'python -i tools/최종확인묶음.py', 'git status -C x', 'git commit -N -m "x"', 'git commit -m "기록" -n 1', 'git add -n 1',
    // 커밋 글은 이번 작업 사본의 파일만
    `git commit -F "${슬래시(예약본)}/README.md"`,
    // 조각을 이어 붙여 옵션 이름을 숨기기, 유니코드 빈칸, 긴 줄표, 짧은 이름, 흐름 이름
    "node tools/sns-발행.js a --승''인 b", 'node tools/sns-발행.js a --승"인" b', 'python tools/probe.txt\u00A0skip.py', 'node tools/a.js \u2013x', 'node tools/SNS~1.js', 'node tools/a.txt:b.js',
    'git status;; ; Remove-Item a', 'node tools/예약큐.js | Select-String -Path C:/x -Pattern a',
  ]) assert.equal(판정(줄), '확인', 줄);
});

test('유호님 몫인 승인과 배포는 우리 도구라도 막는다', () => {
  for (const 줄 of [
    'node tools/sns-발행.js 계획.json --승인 "묶음"', 'node tools/sns-발행.js --공개 abc',
    'node tools/공개.js 올리기 a.html --허용 a.html', 'node tools/deploy-security-check.js --push', 'clasp push --force',
    'node tools/크레딧실행.js x', 'git push --force origin master', 'git push origin master -f', 'git push -uf origin master', 'git push origin +master:master', 'git "push" origin master --force', 'git -C C:/x push -f origin a', 'git status; git push --force',
    // Windows는 파일 이름의 대소문자를 가리지 않는다
    'node tools/SNS-발행.js 계획.json --승인 "묶음"', 'node tools/SNS-발행.js --공개 abc', 'node tools/DEPLOY-security-check.js --push', 'Clasp Push',
  ]) assert.equal(판정(줄), '막음', 줄);
  assert.equal(판정('node tools/공개.js 올리기 a.html --실행'), '허락');
});

test('규칙은 Go 정규식으로 쓸 수 있고 명령줄에 실을 만큼 짧다', () => {
  const 글 = JSON.stringify(설정);
  assert.doesNotMatch(글, /\(\?[=!<]/); // 앞뒤보기는 Go에 없다
  assert.ok(글.length < 24_000, `${글.length}자`);
  assert.ok(설정.permissions.allow.includes(`read_file(${path.join(작업, '.git')})`));
  assert.ok(!설정.permissions.allow.some((x) => /^(?:command\((?:\*|node|regex:\.\*)\)|(?:read|write)_file\(\*\))$/.test(x)));
});

const ID = '12345678-1111-2222-3333-012345678901';
async function 회차(차례들, { 거절 = [], account = { 까닭: '시험' }, recheck, budget = 180_000 } = {}) {
  const { run } = require('../tools/클로드예약/lib/네온.js');
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'neon-allow-'));
  const old = process.env.SYNK_AGY_SETTINGS;
  process.env.SYNK_AGY_SETTINGS = path.join(방, 'settings.json');
  const 보냄 = [];
  try {
    const code = await run({ prompt: '처음 지시', cwd: 방, budget, account, recheck, receive: async (o) => {
      const n = 보냄.length;
      const 값 = (이름) => o.args[o.args.indexOf(이름) + 1];
      보냄.push({ mode: 값('--mode'), 설정: JSON.parse(값('--settings')), 대화: o.args.includes('--conversation') ? 값('--conversation') : null, 글: JSON.parse(o.input).message.content, 기록: 값('--log-file'), env: o.env });
      fs.writeFileSync(값('--log-file'), 거절.includes(n) ? 'Print mode: soft-denying tool confirmation "Bash" at step 3' : '');
      return { init: { model: 'gemini-4-neon-high', cwd: 방 }, result: { status: 'SUCCESS', conversation_id: ID, num_turns: n + 1, response: 차례들[n] }, 닫기: async () => {} };
    } });
    return { code, 보냄 };
  } finally {
    if (old === undefined) delete process.env.SYNK_AGY_SETTINGS; else process.env.SYNK_AGY_SETTINGS = old;
    fs.rmSync(방, { recursive: true, force: true });
  }
}

test('허락 거절로 끊기면 처음 지시를 다시 보내지 않고 같은 대화에서 남은 일을 잇는다', async () => {
  const { code, 보냄 } = await 회차(['', '하던 일 조금', '보고\nSYNK_RESULT=done'], { 거절: [0, 1] });
  assert.equal(code, 0);
  assert.deepEqual(보냄.map((x) => x.mode), ['auto', 'auto', 'auto']);
  assert.deepEqual(보냄.map((x) => x.대화), [null, ID, ID]);
  assert.equal(보냄.filter((x) => x.글.includes('처음 지시') && x.글 !== 허락.이어가기).length, 1);
  assert.equal(보냄[1].글, 허락.이어가기);
  for (const x of 보냄) { assert.ok(x.설정.permissions.allow.length && x.설정.permissions.deny.length); assert.equal(fs.existsSync(x.기록), false); }
});

test('거절이 되풀이되면 열 번까지만 잇고 결과만 묻고 끝낸다', async () => {
  const { code, 보냄 } = await 회차([...Array(10).fill(''), '하던 일 조금', '요약\nSYNK_RESULT=blocked'], { 거절: [...Array(11).keys()] });
  assert.equal(code, 1);
  assert.equal(보냄.length, 12);
  assert.equal(보냄[11].mode, 'plan');
});

test('거절이 아닌 빈 답은 예전처럼 결과만 묻고, 표식 없는 보고는 잇지 않는다', async () => {
  const 빈답 = await 회차(['', '요약\nSYNK_RESULT=done']);
  assert.deepEqual([빈답.code, ...빈답.보냄.map((x) => x.mode)], [0, 'auto', 'plan']);
  const 표식없음 = await 회차(['다 했습니다']);
  assert.deepEqual([표식없음.code, 표식없음.보냄.length], [1, 1]);
  const 막힘 = await 회차(['SYNK_RESULT=blocked'], { 거절: [0] });
  assert.deepEqual([막힘.code, 막힘.보냄.length], [1, 1]);
});

test('고른 뒤 로그인 파일이 바뀌면 같은 계정인지 다시 보고, 확인되지 않으면 보내지 않는다', async () => {
  const accounts = require('../tools/lib/agy계정.js');
  const 원래 = { 토큰표: accounts.토큰표, 계정맞음: accounts.계정맞음, 로그계정: accounts.로그계정, 기억지우기: accounts.기억지우기 };
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'neon-home-'));
  let 지움 = 0;
  Object.assign(accounts, { 토큰표: () => '새표', 계정맞음: () => true, 로그계정: () => null, 기억지우기: () => { 지움++; } });
  try {
    let 봄 = 0;
    const 됨 = await 회차(['SYNK_RESULT=done'], { account: { 집, 까닭: '시험', 확인토큰: '옛표' }, recheck: () => ({ 확인: ++봄 === 2 }) });
    assert.deepEqual([됨.code, 됨.보냄.length, 봄, 지움], [0, 1, 2, 0]);
    assert.deepEqual([됨.보냄[0].env.USERPROFILE, 됨.보냄[0].env.HOME, 됨.보냄[0].env.AGY_CLI_FORCE_FILE_TOKEN_STORAGE], [집, 집, '1']);
    assert.match(됨.보냄[0].env.NODE_OPTIONS, /원래홈\.js/);
    const 안됨 = await 회차(['SYNK_RESULT=done'], { account: { 집, 까닭: '시험', 확인토큰: '옛표' }, recheck: () => ({ 확인: false }) });
    assert.deepEqual([안됨.code, 안됨.보냄.length, 지움], [3, 0, 1]);
    // 확인하는 사이 파일이 또 바뀌면 바뀐 것을 다시 확인한 뒤에만 보낸다
    let 표 = 0; accounts.토큰표 = () => `표${Math.min(표++, 3)}`;
    const 또바뀜 = { 집, 까닭: '시험', 확인토큰: '옛표' };
    let 다시 = 0;
    assert.equal((await 회차(['SYNK_RESULT=done'], { account: 또바뀜, recheck: () => { 다시++; return { 확인: true }; } })).code, 0);
    assert.deepEqual([또바뀜.확인토큰, 다시], ['표3', 3]);
    accounts.토큰표 = () => '새표';
    // 확인이 오래 걸리면 남은 시간을 그 뒤에 재어 마감 뒤에 새로 시작하지 않는다
    const 늦음 = await 회차(['SYNK_RESULT=done'], { budget: 1100, account: { 집, 까닭: '시험', 확인토큰: '옛표' }, recheck: () => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200); return { 확인: true }; } });
    assert.deepEqual([늦음.code, 늦음.보냄.length], [124, 0]);
    let 늦게봄 = 0;
    const 늦은실패 = await 회차(['SYNK_RESULT=done'], { budget: 1100, account: { 집, 까닭: '시험', 확인토큰: '옛표' }, recheck: () => { 늦게봄++; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1200); return { 확인: false }; } });
    assert.deepEqual([늦은실패.code, 늦은실패.보냄.length, 늦게봄], [3, 0, 1]);
    let 준시간 = 0;
    const 진짜확인 = require('node:child_process').spawnSync;
    require('node:child_process').spawnSync = (_b, _a, o) => { 준시간 = o.timeout; return {}; };
    try { await 회차(['SYNK_RESULT=done'], { budget: 5000, account: { 집, 까닭: '시험', 확인토큰: '옛표' }, recheck: (_a, { 실행 }) => { 실행('agy', [], { timeout: 60_000 }); return { 확인: true }; } }); }
    finally { require('node:child_process').spawnSync = 진짜확인; }
    assert.ok(준시간 >= 1000 && 준시간 <= 5000, String(준시간));
    const 그대로 = await 회차(['SYNK_RESULT=done'], { account: { 집, 까닭: '시험', 확인토큰: '새표' }, recheck: () => { throw new Error('다시 볼 일이 없다'); } });
    assert.equal(그대로.code, 0);
  } finally { Object.assign(accounts, 원래); fs.rmSync(집, { recursive: true, force: true }); }
});

test('계정 폴더 로그인은 agy만 쓰고, 회차가 부른 git과 우리 도구는 원래 홈을 쓴다', () => {
  const { 씌우기 } = require('../tools/클로드예약/lib/원래홈.js');
  const { spawnSync } = require('node:child_process');
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), '네온 홈-'));
  const [홈, 집, 시험홈] = ['사용자', '계정', '시험'].map((이름) => path.join(방, 이름));
  for (const 폴더 of [홈, 집, 시험홈]) fs.mkdirSync(폴더);
  fs.writeFileSync(path.join(홈, '.gitconfig'), '[user]\n\tname = 원래 이름\n');
  const 바탕 = Object.fromEntries(Object.entries(process.env).filter(([이름]) => !/^(?:HOME|USERPROFILE|NODE_OPTIONS|GIT_.*|AGY_.*)$/i.test(이름)));
  // 도구가 본 홈, 도구가 띄운 프로그램이 받은 홈, 남은 흔적
  const 도구 = `const 본것 = () => [require('os').homedir(), process.env.HOME ?? null];
    const 손자 = require('child_process').spawnSync(process.execPath, ['-p', 'JSON.stringify([require("os").homedir(), process.env.HOME ?? null])'], { encoding: 'utf8' });
    console.log(JSON.stringify([본것(), JSON.parse(손자.stdout), Object.keys(process.env).filter((k) => /^(?:NODE_OPTIONS|GIT_|AGY_|SYNK_NEON)/.test(k))]));`;
  const 돌림 = (env) => { const r = spawnSync(process.execPath, ['-e', 도구], { env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
  try {
    const 원래 = { ...바탕, USERPROFILE: 홈, HOME: 홈 };
    const 계정환경 = require('../desktop/src/agy-file-login.cjs').fileEnv(집);
    const env = 씌우기(원래, 계정환경);
    assert.deepEqual([env.USERPROFILE, env.HOME], [집, 집]);
    assert.deepEqual(돌림(env), [[홈, 홈], [홈, 홈], []]);
    assert.equal(spawnSync('git', ['config', '--global', 'user.name'], { env, encoding: 'utf8' }).stdout.trim(), '원래 이름');
    assert.ok(env.GIT_SSH_COMMAND.includes(슬래시(path.join(홈, '.ssh', 'known_hosts'))));
    // 시험이 일부러 준 홈은 사용자 홈으로 되돌리지 않는다
    assert.deepEqual(돌림({ ...env, USERPROFILE: 시험홈, HOME: 시험홈 }).slice(0, 2), [[시험홈, 시험홈], [시험홈, 시험홈]]);
    // 원래 없던 HOME은 남기지 않고, 원래 있던 옵션은 살린다
    const 없던 = 씌우기({ ...바탕, USERPROFILE: 홈, NODE_OPTIONS: '--no-warnings' }, 계정환경);
    if (process.platform === 'win32') assert.deepEqual(돌림(없던), [[홈, null], [홈, null], ['NODE_OPTIONS']]);
    // 이 PC의 기본 로그인은 홈을 바꾸지 않으니 아무것도 더하지 않는다
    assert.deepEqual(씌우기(원래, {}), 원래);
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});

test('도구를 부를 수 있는 사본은 예약 코드가 든 사본과 그 작업 사본의 공용 작업본이다', () => {
  const { 도구뿌리들 } = require('../tools/클로드예약/lib/네온.js');
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'neon-root-'));
  try {
    const gitdir = path.join(방, '공용', '.git', 'worktrees', 'slot');
    fs.mkdirSync(gitdir, { recursive: true }); fs.writeFileSync(path.join(gitdir, 'commondir'), '../..\n');
    const 사본 = path.join(방, 'slot'); fs.mkdirSync(사본); fs.writeFileSync(path.join(사본, '.git'), `gitdir: ${gitdir}\n`);
    assert.deepEqual(도구뿌리들(사본), [path.resolve(__dirname, '..'), path.join(방, '공용')]);
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
});
