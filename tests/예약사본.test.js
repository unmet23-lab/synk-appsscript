/* 예약 사본 — 앱 예약 작업 워크트리의 git 밖 결과물을 공용 작업본으로 넘기고, 지워도 되는지 본다.
 * 임시 bare 원격(origin) · 공용 작업본(메인) · 세션 워크트리(.claude/worktrees/sched-…)로 잰다. 실제 저장소·원격·전역 git 설정은 건드리지 않는다. */
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const REPO = path.resolve(__dirname, '..');
for (const k of Object.keys(process.env)) if (/^GIT_/.test(k)) delete process.env[k];
Object.assign(process.env, {
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-sched-test-no-global-config'),
  GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: '시험', GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_NAME: '시험', GIT_COMMITTER_EMAIL: 'test@example.invalid',
});

const 도구 = require(path.join(REPO, 'tools', '예약사본.js'));

const 깃 = (폴더) => (...args) => execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: 폴더, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
function 쓰기(폴더, 경로, 내용) {
  const 파일 = path.join(폴더, 경로);
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  fs.writeFileSync(파일, 내용);
  return 파일;
}

/** origin · 메인 · 예약 워크트리 하나. 편 폴더의 remotion/out과 게시/*.mp4는 .gitignore 대상 */
function 판() {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-sched-'));
  const 원격 = path.join(뿌리, 'origin.git');
  const 메인 = path.join(뿌리, 'main');
  깃(뿌리)('init', '-q', '--bare', '-b', 'master', 원격);
  깃(뿌리)('clone', '-q', 원격, 메인);
  // node_modules에 빗금을 붙이지 않는다 — 빗금 꼴은 폴더에만 맞아 Linux의 심볼릭 링크가 무시 대상에서 빠진다(Windows junction은 폴더로 보인다)
  쓰기(메인, '.gitignore', 'out/\n*.mp4\nnode_modules\n.tmp/\n');
  쓰기(메인, 'docs/마케팅/편A/기획.md', '기획\n');
  쓰기(메인, 'node_modules/표지/index.js', 'module.exports = 1;\n');
  const g = 깃(메인);
  g('add', '-A'); g('commit', '-q', '-m', '처음'); g('push', '-q', 'origin', 'master');
  const 사본 = path.join(메인, '.claude', 'worktrees', 'sched-synk-daily-lab-1103-0700');
  g('worktree', 'add', '-q', '-b', 'sched', 사본, 'origin/master');
  return { 뿌리, 원격, 메인, 사본, 치우기: () => fs.rmSync(뿌리, { recursive: true, force: true }) };
}

test('넘기기 — 편 폴더의 git 밖 영상을 공용 작업본 같은 경로로 복사하고, 미리 보기는 아무것도 안 만든다', () => {
  const t = 판();
  try {
    쓰기(t.사본, 'docs/마케팅/편A/remotion/out/b1_v1.mp4', '렌더');
    const 원본 = 쓰기(t.사본, 'docs/마케팅/편A/게시/b1_master.mp4', '최종본');
    const 시각 = new Date(Date.now() - 60_000); fs.utimesSync(원본, 시각, 시각);
    const 미리 = 도구.넘기기({ 저장소: t.사본 });
    assert.equal(미리.결과, '미리 보기');
    assert.deepEqual(미리.셈, { 복사: 2 });
    assert.equal(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/게시/b1_master.mp4')), false);

    const r = 도구.넘기기({ 저장소: t.사본, 실행: true });
    assert.deepEqual(r.셈, { 복사: 2 });
    const 공용쪽 = path.join(t.메인, 'docs/마케팅/편A/게시/b1_master.mp4');
    assert.equal(fs.readFileSync(공용쪽, 'utf8'), '최종본');
    assert.equal(fs.statSync(공용쪽).nlink, 1, '하드링크가 아니라 따로 있는 파일');
    assert.ok(Math.abs(fs.statSync(공용쪽).mtimeMs - 시각.getTime()) < 2000, '수정 시각을 지킨다 — 검사 기록 대조가 산다');

    // 원본 자리에 그대로 다시 써도 공용 쪽은 다음 넘기기 전까지 그대로다
    assert.deepEqual(도구.넘기기({ 저장소: t.사본, 실행: true }).셈, { 같음: 2 });
    fs.writeFileSync(원본, '다시 렌더한 최종본');
    assert.equal(fs.readFileSync(공용쪽, 'utf8'), '최종본', '렌더 중인 원본이 공용 자리에 비치지 않는다');
    const 뒤 = new Date(Date.now() + 5000); fs.utimesSync(원본, 뒤, 뒤);
    assert.deepEqual(도구.넘기기({ 저장소: t.사본, 실행: true }).셈, { 바꿈: 1, 같음: 1 });
    assert.equal(fs.readFileSync(공용쪽, 'utf8'), '다시 렌더한 최종본');
  } finally { t.치우기(); }
});

test('넘기기 — 공용 쪽이 더 새것이면 덮지 않고 알린다', () => {
  const t = 판();
  try {
    const 원본 = 쓰기(t.사본, 'docs/마케팅/편A/게시/b1_master.mp4', '옛 판');
    const 공용쪽 = 쓰기(t.메인, 'docs/마케팅/편A/게시/b1_master.mp4', '공용에서 고친 판');
    const 앞 = new Date(Date.now() - 60_000); fs.utimesSync(원본, 앞, 앞);
    const r = 도구.넘기기({ 저장소: t.사본, 실행: true });
    assert.deepEqual(r.공용이더새것, ['docs/마케팅/편A/게시/b1_master.mp4']);
    assert.equal(fs.readFileSync(공용쪽, 'utf8'), '공용에서 고친 판');
  } finally { t.치우기(); }
});

test('넘기기 — 크기 · 수정 시각이 같아도 내용이 다르면 「같음」으로 보지 않고, 끝이 남은 것으로 잡는다', () => {
  const t = 판();
  try {
    const 원본 = 쓰기(t.사본, 'docs/마케팅/편A/게시/b1_master.mp4', 'NEW');
    const 공용쪽 = 쓰기(t.메인, 'docs/마케팅/편A/게시/b1_master.mp4', 'OLD');
    const 때 = new Date(Date.now() - 60_000);
    fs.utimesSync(원본, 때, 때); fs.utimesSync(공용쪽, 때, 때);
    const r = 도구.끝({ 저장소: t.사본, 실행: true });
    assert.equal(r.결과, '남은 것 있음');
    assert.ok(r.남은것.some((x) => x.includes('공용 쪽이 더 새것')), JSON.stringify(r.남은것));
    assert.equal(fs.readFileSync(공용쪽, 'utf8'), 'OLD');
    // 내용까지 같으면 같은 파일이다
    fs.writeFileSync(공용쪽, 'NEW'); fs.utimesSync(공용쪽, 때, 때);
    assert.equal(도구.끝({ 저장소: t.사본, 실행: true }).결과, '지워도 됨');
  } finally { t.치우기(); }
});

test('넘기기 — 판단한 뒤 공용 쪽이 더 새 판으로 바뀌면 덮지 않는다 · 임시 파일을 남기지 않는다', () => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-sched-one-'));
  try {
    const 원본 = 쓰기(뿌리, '원본.mp4', '두 번째');
    const 대상 = 쓰기(뿌리, '공용.mp4', '첫 번째');
    const 앞 = new Date(Date.now() - 120_000), 가운데 = new Date(Date.now() - 60_000);
    fs.utimesSync(대상, 앞, 앞); fs.utimesSync(원본, 가운데, 가운데);
    const 결과 = 도구.하나넘기기(원본, 대상, true, { 검사뒤: () => { fs.writeFileSync(대상, '세 번째'); } });
    assert.equal(결과, '공용이 더 새것');
    assert.equal(fs.readFileSync(대상, 'utf8'), '세 번째');
    assert.deepEqual(fs.readdirSync(뿌리).sort(), ['공용.mp4', '원본.mp4']);
    // 그새 바뀌지 않으면 정상으로 바꾼다
    fs.utimesSync(대상, 앞, 앞);
    assert.equal(도구.하나넘기기(원본, 대상, true), '바꿈');
    assert.equal(fs.readFileSync(대상, 'utf8'), '두 번째');
  } finally { fs.rmSync(뿌리, { recursive: true, force: true }); }
});

test('넘기기 — 워크트리 안을 가리키는 링크는 공용 쪽 같은 자리로, 밖을 가리키는 링크는 그대로', () => {
  const t = 판();
  try {
    fs.mkdirSync(path.join(t.사본, 'docs/마케팅/편A/assets'), { recursive: true });
    fs.mkdirSync(path.join(t.메인, 'docs/마케팅/편A/assets'), { recursive: true });
    fs.mkdirSync(path.join(t.사본, 'docs/마케팅/편A/remotion'), { recursive: true });
    // .gitignore가 잡는 링크 이름으로
    fs.symlinkSync(path.join(t.사본, 'docs/마케팅/편A/assets'), path.join(t.사본, 'docs/마케팅/편A/remotion/node_modules'), 'junction');
    const r = 도구.넘기기({ 저장소: t.사본, 실행: true });
    assert.equal(path.resolve(r.링크[0].대상), path.join(t.메인, 'docs/마케팅/편A/assets'));
    assert.equal(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/remotion/node_modules')), true);
  } finally { t.치우기(); }
});

test('끝 — docs/마케팅 밖에 남긴 결과물은 「남은 것」, .tmp · 빌드 결과는 버리는 것으로 본다', () => {
  const t = 판();
  try {
    쓰기(t.사본, 'out/master.mp4', '최종 영상');
    쓰기(t.사본, 'out/master.gif', '최종 움직이는 그림');
    쓰기(t.사본, '.tmp/시험/장면.png', '버려도 되는 그림');
    쓰기(t.사본, 'out/기록.txt', '결과물이 아닌 것');
    const r = 도구.끝({ 저장소: t.사본, 실행: true });
    assert.equal(r.결과, '남은 것 있음');
    assert.deepEqual(r.남은것, ['docs/마케팅 밖 git 밖 결과물 out/master.gif', 'docs/마케팅 밖 git 밖 결과물 out/master.mp4']);
    assert.match(r.보존안내, /앞판_/, '남은 결과물을 어떻게 보존하는지 알린다');
  } finally { t.치우기(); }
});

test('끝 — docs/마케팅 밖 결과물도 공용 작업본에 바이트가 같은 사본(같은 자리 · 앞판_ 보존 폴더)이 있으면 남은 것으로 세지 않는다(11-17 재사용 사본)', () => {
  const t = 판();
  try {
    const 남은것 = () => 도구.끝({ 저장소: t.사본, 실행: true }).남은것;
    // 공용 쪽 다른 판은 사본 쪽보다 먼저 쓴 것으로 둔다 — 공용 쪽이 나중에 쓴 판이면 「버림」이다(아래 「저절로 지워」 시험)
    const 옛판으로 = (파일) => { const 옛날 = new Date(Date.now() - 60 * 60_000); fs.utimesSync(파일, 옛날, 옛날); };
    // ① 같은 자리에 같은 바이트
    쓰기(t.사본, 'out/캡처/push/browser/a.png', '화면 A 첫판');
    쓰기(t.메인, 'out/캡처/push/browser/a.png', '화면 A 첫판');
    assert.deepEqual(남은것(), []);
    assert.equal(도구.끝({ 저장소: t.사본, 실행: true }).보존안내, null);
    // ② 같은 자리에 다른 판(크기까지 같아도) — 남은 것
    옛판으로(쓰기(t.메인, 'out/캡처/push/browser/a.png', '화면 A 둘판'));
    assert.equal(fs.statSync(path.join(t.메인, 'out/캡처/push/browser/a.png')).size, fs.statSync(path.join(t.사본, 'out/캡처/push/browser/a.png')).size);
    assert.deepEqual(남은것(), ['docs/마케팅 밖 git 밖 결과물 out/캡처/push/browser/a.png']);
    // ③ 위 폴더 안 「앞판_…」 보존 폴더에 같은 짜임으로 복사해 두면 세지 않는다 — 사본 쪽은 지우지 않는다
    쓰기(t.메인, 'out/캡처/push/앞판_사본_20261116/browser/a.png', '화면 A 첫판');
    assert.deepEqual(남은것(), []);
    assert.ok(fs.existsSync(path.join(t.사본, 'out/캡처/push/browser/a.png')), '사본 쪽은 그대로');
    // ④ 옆 「<폴더>_앞판_…」 꼴도 본다
    쓰기(t.사본, 'out/캡처/speak/browser/b.png', '화면 B 첫판');
    옛판으로(쓰기(t.메인, 'out/캡처/speak/browser/b.png', '화면 B 둘판'));
    assert.deepEqual(남은것(), ['docs/마케팅 밖 git 밖 결과물 out/캡처/speak/browser/b.png']);
    쓰기(t.메인, 'out/캡처/speak/browser_앞판_20261117-0123/b.png', '화면 B 첫판');
    assert.deepEqual(남은것(), []);
    // ⑤ 보존 폴더에 크기만 같은 다른 바이트면 세고, 이름 꼴이 아니면(「앞판」이 앞에 없음) 보존으로 안 본다
    쓰기(t.사본, 'out/캡처/speak/browser/c.png', '화면 C 첫판');
    쓰기(t.메인, 'out/캡처/speak/browser_앞판_20261117-0123/c.png', '화면 C 둘판');
    assert.equal(fs.statSync(path.join(t.메인, 'out/캡처/speak/browser_앞판_20261117-0123/c.png')).size, fs.statSync(path.join(t.사본, 'out/캡처/speak/browser/c.png')).size);
    쓰기(t.메인, 'out/캡처/speak/옛판/browser/c.png', '화면 C 첫판');
    assert.deepEqual(남은것(), ['docs/마케팅 밖 git 밖 결과물 out/캡처/speak/browser/c.png']);
    // ⑥ 보존 폴더가 이 사본 안을 가리키는 링크면 사본 자신이라 보존으로 안 본다
    fs.symlinkSync(path.join(t.사본, 'out/캡처/speak'), path.join(t.메인, 'out/캡처/speak/앞판_링크'), 'junction');
    assert.deepEqual(남은것(), ['docs/마케팅 밖 git 밖 결과물 out/캡처/speak/browser/c.png']);
    // ⑦ 「..qa」처럼 점 둘로 시작하는 이름의 폴더도 사본 안이다 — 공용 쪽 같은 자리가 그 폴더를 가리키는 링크면 보존으로 안 본다(11-17 GPT GA1)
    //   사본 뿌리 바로 아래여야 사본에서 본 상대 경로가 「..qa\…」로 시작한다(*.mp4는 어디서나 git 밖)
    쓰기(t.사본, '..qa/d.mp4', '화면 D 첫판');
    fs.symlinkSync(path.join(t.사본, '..qa'), path.join(t.메인, '..qa'), 'junction');
    assert.deepEqual(남은것(), ['docs/마케팅 밖 git 밖 결과물 ..qa/d.mp4', 'docs/마케팅 밖 git 밖 결과물 out/캡처/speak/browser/c.png']);
    // 같은 파일을 두 번 세지 않는다
    assert.equal(new Set(남은것()).size, 남은것().length);
  } finally { t.치우기(); }
});

test('끝 — 편 폴더의 파이썬 캐시(__pycache__)는 넘기지 않고, 공용 쪽이 더 새것이어도 남은 것으로 보지 않는다', () => {
  const t = 판();
  try {
    쓰기(t.메인, '.git/info/exclude', '__pycache__/\n');
    const 원본 = 쓰기(t.사본, 'docs/마케팅/편A/도구/__pycache__/재기.cpython-314.pyc', '옛 캐시');
    const 공용쪽 = 쓰기(t.메인, 'docs/마케팅/편A/도구/__pycache__/재기.cpython-314.pyc', '새 캐시');
    const 앞 = new Date(Date.now() - 60_000); fs.utimesSync(원본, 앞, 앞);
    쓰기(t.사본, 'docs/마케팅/편A/게시/b1_master.mp4', '최종본');
    const 미리 = 도구.넘기기({ 저장소: t.사본 });
    assert.deepEqual(미리.셈, { 복사: 1 }, '캐시는 세지 않고 영상만 넘긴다');
    const r = 도구.끝({ 저장소: t.사본, 실행: true });
    assert.equal(r.결과, '지워도 됨');
    assert.deepEqual(r.남은것, []);
    assert.equal(fs.readFileSync(공용쪽, 'utf8'), '새 캐시', '공용 쪽 캐시는 건드리지 않는다');
  } finally { t.치우기(); }
});

test('끝 — 공용 작업본 같은 자리에 나중에 쓴 판이 있거나 시험이 다시 만드는 qa 그림이면 「버림」으로 세고 「지워도 됨」이다(11-19 유호님 「저절로 지워」)', () => {
  const t = 판();
  try {
    쓰기(t.메인, '.git/info/exclude', '**/qa/**/*.png\n**/qa2/**/*.png\n');
    // 시험이 찍는 폴더를 적은 시험 파일 — 추적되어야 한다(올려 둔다)
    쓰기(t.사본, 'experiences/앱/qa/캡처.test.mjs', "const out = path.join(root, 'experiences/앱/qa/push/browser');\nconst 짧은 = 'qa/짧게/browser';\n");
    깃(t.사본)('add', '-A'); 깃(t.사본)('commit', '-q', '-m', '시험 파일'); 깃(t.사본)('push', '-q', 'origin', 'HEAD:master');
    // 파일 시각은 몇 ms 단위로 묶이기도 한다(Linux) — 앞뒤 쓰기를 띄운다
    const 잠깐 = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    // 공용 쪽 판은 30분 넘게 그대로여야 다 쓴 판으로 본다 — 「지금」을 31분 뒤로 준다
    const 끝본 = (지금 = Date.now() + 31 * 60_000) => 도구.끝({ 저장소: t.사본, 실행: true, 지금 });
    const 버림경로 = (r) => r.버림.map((x) => x.경로);
    const 판본 = 'docs/마케팅/편A/게시/판본/video.mp4';

    // ① docs/마케팅 — 공용 쪽 판을 사본 판보다 나중에 썼으면 덮지 않고 버림이다. 공용 쪽은 그대로
    쓰기(t.사본, 판본, '사본의 옛 판');
    잠깐();
    const 공용판 = 쓰기(t.메인, 판본, '공용의 새 판');
    let r = 끝본();
    assert.equal(r.결과, '지워도 됨', JSON.stringify(r.남은것));
    assert.deepEqual(r.버림, [{ 경로: 판본, 까닭: '공용 작업본 같은 자리에 더 새 판이 있음' }]);
    assert.equal(fs.readFileSync(공용판, 'utf8'), '공용의 새 판');
    assert.ok(r.넘김.공용이더새것.includes(판본), '넘기기는 그대로 「공용이 더 새것」으로 센다');
    // 공용 쪽을 쓴 지 30분이 안 됐으면(굽는 중일 수 있다) 남은 것이다
    r = 끝본(Date.now());
    assert.deepEqual(r.남은것, [`공용 쪽이 더 새것이라 안 넘김 ${판본}`]);
    // 공용 쪽이 0바이트면(굽다 죽은 판) 남은 것이다
    fs.writeFileSync(공용판, '');
    assert.deepEqual(끝본().남은것, [`공용 쪽이 더 새것이라 안 넘김 ${판본}`]);
    fs.writeFileSync(공용판, '공용의 새 판');

    // ② 사본 쪽에 새 내용을 쓰고 수정 시각만 옛날로 되돌렸으면(ctime이 그때로 바뀐다) 버리지 않고 남은 것이다
    잠깐();
    const 사본판 = 쓰기(t.사본, 판본, '사본에서 다시 고친 판');
    const 옛날 = new Date(Date.now() - 60 * 60_000); fs.utimesSync(사본판, 옛날, 옛날);
    r = 끝본();
    assert.equal(r.결과, '남은 것 있음');
    assert.deepEqual(r.남은것, [`공용 쪽이 더 새것이라 안 넘김 ${판본}`]);
    assert.deepEqual(r.버림, []);
    // 시각이 같으면 어느 쪽이 새것인지 몰라 남긴다 — 사본 쪽 수정 시각을 ctime보다 뒤로 두고 공용 쪽을 그 시각에 맞춘다
    const 뒤 = new Date(Math.trunc(Date.now() / 1000) * 1000 + 60 * 60_000);
    fs.utimesSync(사본판, 뒤, 뒤); fs.utimesSync(공용판, 뒤, 뒤);
    const 그뒤 = 뒤.getTime() + 31 * 60_000;
    assert.deepEqual(끝본(그뒤).남은것, [`공용 쪽이 더 새것이라 안 넘김 ${판본}`]);
    const 뒤뒤 = new Date(뒤.getTime() + 1000); fs.utimesSync(공용판, 뒤뒤, 뒤뒤);
    assert.deepEqual(버림경로(끝본(그뒤 + 1000)), [판본], '1초라도 늦으면 버림');
    fs.rmSync(사본판);

    // ③ docs/마케팅 밖 결과물 — 공용 쪽 같은 자리가 나중에 쓴 판이면 버림, 사본 쪽이 나중이면 남은 것
    쓰기(t.사본, 'out/master.mp4', '사본의 옛 영상');
    잠깐();
    쓰기(t.메인, 'out/master.mp4', '공용의 새 영상');
    잠깐();
    쓰기(t.메인, 'out/later.mp4', '공용의 옛 영상');
    잠깐();
    쓰기(t.사본, 'out/later.mp4', '사본의 새 영상');
    r = 끝본();
    assert.deepEqual(r.남은것, ['docs/마케팅 밖 git 밖 결과물 out/later.mp4']);
    assert.deepEqual(버림경로(r), ['out/master.mp4']);
    fs.rmSync(path.join(t.사본, 'out/later.mp4'));

    // ④ qa 시험이 적은 폴더의 그림은 버림 — 사본 쪽이 더 새것이어도, 공용 쪽에 없어도 시험이 다시 만든다
    쓰기(t.메인, 'experiences/앱/qa/push/browser/a.png', '공용의 옛 화면');
    잠깐();
    쓰기(t.사본, 'experiences/앱/qa/push/browser/a.png', '사본의 새 화면');
    쓰기(t.사본, 'experiences/앱/qa/push/browser/b.png', '공용에 없는 화면');
    쓰기(t.사본, 'experiences/앱/qa/짧게/browser/c.png', '「qa/…」 꼴로 적힌 폴더의 화면');
    // 적힌 폴더의 위 폴더 · 이름 앞부분만 같은 폴더는 그 시험이 찍는 자리가 아니다(11-19 Fable 재검수 P1)
    쓰기(t.사본, 'experiences/앱/qa/push/설계도.png', '손으로 그린 설계도');
    쓰기(t.사본, 'experiences/앱/qa/push/brow/y.png', '이름 앞부분만 같은 폴더의 손 캡처');
    // 시험이 적지 않은 qa 폴더 · 날짜별 점검 증빙(docs/_ops/qa) · 폴더 이름이 정확히 qa가 아님 · 그림이 아님은 남은 것
    쓰기(t.메인, 'experiences/앱/qa/다른/c.png', '공용의 옛 화면');
    쓰기(t.메인, 'docs/_ops/qa/점검-20261101/home.png', '공용의 옛 증빙');
    쓰기(t.메인, 'experiences/앱/qa2/push/browser/c.png', '공용의 옛 화면');
    쓰기(t.메인, 'experiences/앱/qa/push/browser/d.mp4', '공용의 옛 녹화');
    잠깐();
    쓰기(t.사본, 'experiences/앱/qa/다른/c.png', '사본의 새 화면');
    쓰기(t.사본, 'docs/_ops/qa/점검-20261101/home.png', '사본의 새 증빙');
    쓰기(t.사본, 'experiences/앱/qa2/push/browser/c.png', '사본의 새 화면');
    쓰기(t.사본, 'experiences/앱/qa/push/browser/d.mp4', '사본의 새 녹화');
    r = 끝본();
    assert.deepEqual(r.남은것, [
      'docs/마케팅 밖 git 밖 결과물 docs/_ops/qa/점검-20261101/home.png',
      'docs/마케팅 밖 git 밖 결과물 experiences/앱/qa/push/brow/y.png',
      'docs/마케팅 밖 git 밖 결과물 experiences/앱/qa/push/browser/d.mp4',
      'docs/마케팅 밖 git 밖 결과물 experiences/앱/qa/push/설계도.png',
      'docs/마케팅 밖 git 밖 결과물 experiences/앱/qa/다른/c.png',
      'docs/마케팅 밖 git 밖 결과물 experiences/앱/qa2/push/browser/c.png',
    ]);
    const 시험버림 = r.버림.filter((x) => x.까닭 === '시험이 다시 만드는 qa 화면 그림').map((x) => x.경로);
    assert.deepEqual(시험버림, ['experiences/앱/qa/push/browser/a.png', 'experiences/앱/qa/push/browser/b.png', 'experiences/앱/qa/짧게/browser/c.png']);
    for (const p of ['docs/_ops/qa/점검-20261101/home.png', 'experiences/앱/qa/다른/c.png', 'experiences/앱/qa/push/설계도.png', 'experiences/앱/qa/push/brow/y.png', 'experiences/앱/qa2/push/browser/c.png', 'experiences/앱/qa/push/browser/d.mp4']) fs.rmSync(path.join(t.사본, p));

    // ⑤ 공용 쪽 같은 자리가 링크를 따라 공용 작업본 밖(이 사본 안 · 다른 사본)으로 가면 그 판을 더 새 판으로 치지 않는다
    쓰기(t.사본, 'out/링크안/e.mp4', '사본의 옛 영상');
    fs.utimesSync(path.join(t.사본, 'out/링크안/e.mp4'), 옛날, 옛날);
    잠깐();
    쓰기(t.사본, 'out/다른곳/e.mp4', '사본 안 다른 자리의 새 영상');
    fs.symlinkSync(path.join(t.사본, 'out/다른곳'), path.join(t.메인, 'out/링크안'), 'junction');
    쓰기(t.사본, 'out/남의사본/g.mp4', '사본의 옛 영상');
    fs.utimesSync(path.join(t.사본, 'out/남의사본/g.mp4'), 옛날, 옛날);
    잠깐();
    쓰기(t.뿌리, 'wt-root/남의/폴더/g.mp4', '다른 사본의 새 영상');
    fs.symlinkSync(path.join(t.뿌리, 'wt-root/남의/폴더'), path.join(t.메인, 'out/남의사본'), 'junction');
    r = 끝본();
    assert.deepEqual(r.남은것, [
      'docs/마케팅 밖 git 밖 결과물 out/남의사본/g.mp4',
      'docs/마케팅 밖 git 밖 결과물 out/다른곳/e.mp4',
      'docs/마케팅 밖 git 밖 결과물 out/링크안/e.mp4',
    ]);
    fs.unlinkSync(path.join(t.메인, 'out/링크안')); fs.unlinkSync(path.join(t.메인, 'out/남의사본'));
    for (const p of ['out/링크안', 'out/다른곳', 'out/남의사본']) fs.rmSync(path.join(t.사본, p), { recursive: true });

    // ⑥ 출력에 버림 줄을 남은 것과 따로 보인다(명령줄은 지금 시각이라 공용 쪽을 막 쓴 out/master.mp4는 빼 둔다)
    fs.rmSync(path.join(t.사본, 'out/master.mp4'));
    const 찍음 = [];
    const 원래 = console.log;
    console.log = (글) => 찍음.push(String(글));
    let 코드;
    try { 코드 = 도구.main(['끝', '--저장소', t.사본, '--실행']); } finally { console.log = 원래; }
    assert.equal(코드, 0, 찍음.join('\n'));
    assert.match(찍음.join('\n'), /버림\(사본 쪽을 지워도 잃지 않음\): experiences\/앱\/qa\/push\/browser\/a\.png — 시험이 다시 만드는/);
    assert.doesNotMatch(찍음.join('\n'), /남음:/);
  } finally { t.치우기(); }
});

test('넘기기 — 옆 이름을 먼저 차지한 쪽만 넘기고, 다른 쪽은 「열려 있음」, 남의 옆 이름은 오래돼도 지우지 않는다', () => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-sched-side-'));
  try {
    const 원본 = 쓰기(뿌리, '원본.mp4', '새 판');
    const 대상 = 쓰기(뿌리, '공용.mp4', '옛 판');
    const 앞 = new Date(Date.now() - 60_000); fs.utimesSync(대상, 앞, 앞);
    const 옆 = 쓰기(뿌리, '공용.mp4.예약사본', '다른 회차가 복사 중');
    assert.equal(도구.하나넘기기(원본, 대상, true), '열려 있음');
    assert.equal(fs.readFileSync(대상, 'utf8'), '옛 판');
    assert.equal(fs.readFileSync(옆, 'utf8'), '다른 회차가 복사 중', '남의 옆 이름을 지우지 않는다');
    fs.rmSync(옆);
    assert.equal(도구.하나넘기기(원본, 대상, true), '바꿈', '옆 이름이 비면 넘긴다');
    assert.equal(fs.readFileSync(대상, 'utf8'), '새 판');
  } finally { fs.rmSync(뿌리, { recursive: true, force: true }); }
});

test('넘기기 — 바꿔 끼운 뒤에는 옆 이름 자리를 지우지 않는다(다음 회차가 이미 차지했을 수 있다)', () => {
  const 뿌리 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-sched-owner-'));
  const 원래 = fs.renameSync;
  try {
    const 원본 = 쓰기(뿌리, '원본.mp4', 'BBBB');
    const 대상 = path.join(뿌리, '공용.mp4');
    const 옆 = `${대상}.예약사본`;
    // 바꿔 끼운 바로 그 순간 다른 회차가 옆 이름을 차지한다
    fs.renameSync = (가, 나) => { 원래(가, 나); if (나 === 대상) fs.writeFileSync(옆, '다음 회차의 복사본'); };
    assert.equal(도구.하나넘기기(원본, 대상, true), '복사');
    assert.equal(fs.readFileSync(옆, 'utf8'), '다음 회차의 복사본');
    assert.equal(fs.readFileSync(대상, 'utf8'), 'BBBB');
  } finally { fs.renameSync = 원래; fs.rmSync(뿌리, { recursive: true, force: true }); }
});

test('넘기기 — 검사받지 않은 영상에 검사받은 시각을 달아 주지 않는다(검사 뒤 같은 크기로 바꾼 영상)', () => {
  const t = 판();
  try {
    const 검사때 = new Date(Math.trunc(Date.now() / 1000) * 1000 - 600_000);
    const 바꾼때 = new Date(Math.trunc(Date.now() / 1000) * 1000 - 60_000);
    쓰기(t.사본, 'docs/마케팅/편A/게시/준비.json', JSON.stringify({ 검사: { 파일: [{ 경로: '게시/b1_master.mp4', 바이트: 4, 수정: 검사때.toISOString() }] } }));
    const 원본 = 쓰기(t.사본, 'docs/마케팅/편A/게시/b1_master.mp4', 'BBBB');
    const 공용쪽 = 쓰기(t.메인, 'docs/마케팅/편A/게시/b1_master.mp4', 'AAAA');
    fs.utimesSync(공용쪽, 검사때, 검사때); fs.utimesSync(원본, 바꾼때, 바꾼때);
    assert.deepEqual(도구.넘기기({ 저장소: t.사본, 실행: true }).셈, { 바꿈: 1 });
    assert.equal(fs.statSync(공용쪽).mtime.toISOString(), 바꾼때.toISOString());
    assert.deepEqual(도구.넘기기({ 저장소: t.사본, 실행: true }).셈, { 같음: 1 });
    assert.equal(fs.statSync(공용쪽).mtime.toISOString(), 바꾼때.toISOString(), '기록 시각으로 되돌리면 검사받지 않은 BBBB가 관문을 통과한다');
  } finally { t.치우기(); }
});

test('넘기기 — 내용이 같으면 공용 쪽 시각은 검사 기록이 이 원본을 검사한 것일 때만 맞춘다', () => {
  const t = 판();
  try {
    const 원본 = 쓰기(t.사본, 'docs/마케팅/편A/게시/b1_master.mp4', '같은 내용');
    const 공용쪽 = 쓰기(t.메인, 'docs/마케팅/편A/게시/b1_master.mp4', '같은 내용');
    const 옛날 = new Date(Math.trunc(Date.now() / 1000) * 1000 - 600_000);
    const 새로 = new Date(Math.trunc(Date.now() / 1000) * 1000 - 60_000);
    fs.utimesSync(공용쪽, 옛날, 옛날); fs.utimesSync(원본, 새로, 새로);
    // 검사 기록이 없으면(공용 영상을 복사해 왔을 뿐) 공용 쪽 시각을 건드리지 않는다
    assert.deepEqual(도구.넘기기({ 저장소: t.사본, 실행: true }).셈, { 같음: 1 });
    assert.equal(fs.statSync(공용쪽).mtime.toISOString(), 옛날.toISOString());
    // 기록이 옛 시각이면 그대로 — 복사해 온 사본이 큐의 「검사 뒤 바뀜」을 부르지 않는다
    const 준비 = (수정) => 쓰기(t.사본, 'docs/마케팅/편A/게시/준비.json', JSON.stringify({ 검사: { 파일: [{ 경로: '게시/b1_master.mp4', 바이트: 13, 수정 }] } }));
    준비(옛날.toISOString());
    도구.넘기기({ 저장소: t.사본, 실행: true });
    assert.equal(fs.statSync(공용쪽).mtime.toISOString(), 옛날.toISOString());
    // 같은 내용을 다시 굽고 다시 검사했으면 기록의 새 시각에 맞춘다
    준비(새로.toISOString());
    assert.deepEqual(도구.넘기기({ 저장소: t.사본 }).셈, { 같음: 1 });
    assert.equal(fs.statSync(공용쪽).mtime.toISOString(), 옛날.toISOString(), '미리 보기는 건드리지 않는다');
    도구.넘기기({ 저장소: t.사본, 실행: true });
    assert.equal(fs.statSync(공용쪽).mtime.toISOString(), 새로.toISOString());
  } finally { t.치우기(); }
});

test('끝 — 파일 종류가 바뀐 것(T)도 미커밋으로 잡는다', () => {
  const t = 판();
  try {
    const 파일 = path.join(t.사본, 'docs/마케팅/편A/기획.md');
    fs.rmSync(파일);
    fs.symlinkSync(path.join(t.메인, 'docs/마케팅/편A/기획.md'), 파일, 'file');
    const r = 도구.끝({ 저장소: t.사본, 실행: true });
    assert.equal(r.결과, '남은 것 있음', JSON.stringify(r.남은것));
    assert.ok(r.남은것.includes('미커밋 docs/마케팅/편A/기획.md'), JSON.stringify(r.남은것));
  } catch (e) {
    if (e.code === 'EPERM') return; // 이 PC에서 파일 심볼릭 링크 권한이 없으면 건너뛴다
    throw e;
  } finally { t.치우기(); }
});

test('공용 작업본에서 부르면 멈춘다', () => {
  const t = 판();
  try { assert.throws(() => 도구.넘기기({ 저장소: t.메인 }), /공용 작업본에서는/); }
  finally { t.치우기(); }
});

test('끝 — 링크(junction)는 공용 쪽에 만들어 두고 워크트리 안 링크만 끊는다, 공용 node_modules는 그대로', () => {
  const t = 판();
  try {
    쓰기(t.사본, 'docs/마케팅/편A/게시/b1_master.mp4', '최종본');
    const 링크 = path.join(t.사본, 'docs/마케팅/편A/remotion/node_modules');
    fs.mkdirSync(path.dirname(링크), { recursive: true });
    fs.symlinkSync(path.join(t.메인, 'node_modules'), 링크, 'junction');

    const r = 도구.끝({ 저장소: t.사본, 실행: true });
    assert.equal(r.결과, '지워도 됨', JSON.stringify(r.남은것));
    assert.deepEqual(r.끊은링크, ['docs/마케팅/편A/remotion/node_modules']);
    assert.equal(fs.existsSync(링크), false);
    assert.ok(fs.existsSync(path.join(t.메인, 'node_modules/표지/index.js')), '링크 대상은 남는다');
    assert.ok(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/remotion/node_modules/표지/index.js')), '공용 쪽에 같은 링크를 만든다');
    assert.equal(fs.readFileSync(path.join(t.메인, 'docs/마케팅/편A/게시/b1_master.mp4'), 'utf8'), '최종본');
  } finally { t.치우기(); }
});

test('끝 — 미커밋 · origin에 없는 커밋이 있으면 「남은 것 있음」(종료 1)', () => {
  const t = 판();
  try {
    쓰기(t.사본, 'docs/마케팅/편A/기획.md', '고친 기획\n');
    let r = 도구.끝({ 저장소: t.사본, 실행: true });
    assert.equal(r.결과, '남은 것 있음');
    assert.ok(r.남은것.some((x) => x === '미커밋 docs/마케팅/편A/기획.md'));

    const g = 깃(t.사본);
    g('commit', '-q', '-am', '기획 고침');
    r = 도구.끝({ 저장소: t.사본, 실행: true });
    assert.ok(r.남은것.some((x) => x.startsWith('origin에 없는 커밋')), JSON.stringify(r.남은것));

    g('push', '-q', 'origin', 'HEAD:master');
    r = 도구.끝({ 저장소: t.사본, 실행: true });
    assert.equal(r.결과, '지워도 됨', JSON.stringify(r.남은것));
    assert.equal(도구.main(['끝', '--저장소', t.사본, '--실행', '--json']), 0);
  } finally { t.치우기(); }
});

test('끝 — 남은 것이 있으면 링크를 끊지 않는다(고쳐 올리려면 node_modules가 있어야 한다)', () => {
  const t = 판();
  try {
    const 링크 = path.join(t.사본, 'node_modules');
    fs.symlinkSync(path.join(t.메인, 'node_modules'), 링크, 'junction');
    쓰기(t.사본, 'docs/마케팅/편A/기획.md', '고친 기획\n');
    const r = 도구.끝({ 저장소: t.사본, 실행: true });
    assert.equal(r.결과, '남은 것 있음');
    assert.deepEqual(r.끊은링크, []);
    assert.ok(fs.lstatSync(링크).isSymbolicLink());
  } finally { t.치우기(); }
});

test('남은사본 — 이름이 sched-<작업>-<MMDD>-<HHmm>인 다른 예약 워크트리만 보고, --실행이면 그 영상을 넘기고 지우지 않는다', () => {
  const t = 판();
  try {
    const 멈춘판 = 쓰기(t.사본, 'docs/마케팅/편A/게시/b1_master.mp4', '멈춘 회차의 최종본');
    쓰기(t.사본, 'docs/마케팅/편A/게시/b1_쓰는중.mp4', '렌더 중');
    쓰기(t.사본, 'docs/마케팅/편A/기획.md', '반쯤 고친 기획\n');
    const 옛날 = new Date(Date.now() - 31 * 60_000); fs.utimesSync(멈춘판, 옛날, 옛날);
    const 남 = path.join(t.메인, '.claude', 'worktrees', 'quirky-name-1234');
    깃(t.메인)('worktree', 'add', '-q', '-b', 'other', 남, 'origin/master');
    const 미리 = 도구.남은사본({ 저장소: t.메인 });
    assert.deepEqual(미리.사본.map((s) => s.이름), ['sched-synk-daily-lab-1103-0700']);
    assert.deepEqual(미리.사본[0].넘김.셈, { 복사: 1, '쓰는 중': 1 });
    assert.deepEqual(미리.사본[0].미커밋목록, ['docs/마케팅/편A/기획.md'], '이어 받을 파일을 보여 준다');
    assert.equal(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/게시/b1_master.mp4')), false);
    도구.남은사본({ 저장소: t.메인, 실행: true });
    assert.equal(fs.readFileSync(path.join(t.메인, 'docs/마케팅/편A/게시/b1_master.mp4'), 'utf8'), '멈춘 회차의 최종본');
    assert.equal(fs.existsSync(path.join(t.메인, 'docs/마케팅/편A/게시/b1_쓰는중.mp4')), false, '최근 30분 안에 쓴 파일은 도는 회차 것일 수 있어 넘기지 않는다');
    assert.ok(fs.existsSync(t.사본), '지우지 않는다');
    // 자기 자신은 남은 사본으로 세지 않는다
    assert.deepEqual(도구.남은사본({ 저장소: t.사본 }).사본, []);
  } finally { t.치우기(); }
});

test('들기 — 뿌리 node_modules를 공용 작업본에 잇고 남은 사본을 보인다', () => {
  const t = 판();
  try {
    const 다른 = path.join(t.메인, '.claude', 'worktrees', 'sched-synk-daily-threads-1030-2052');
    깃(t.메인)('worktree', 'add', '-q', '-b', 'b', 다른, 'origin/master');
    쓰기(다른, 'docs/마케팅/편A/기획.md', '반쯤 고친 기획\n');
    const 미리 = 도구.들기({ 저장소: t.사본 });
    assert.equal(미리.node_modules, '이을 것');
    assert.equal(fs.existsSync(path.join(t.사본, 'node_modules')), false);
    const r = 도구.들기({ 저장소: t.사본, 실행: true });
    assert.equal(r.node_modules, '이음');
    assert.ok(fs.lstatSync(path.join(t.사본, 'node_modules')).isSymbolicLink());
    assert.ok(fs.existsSync(path.join(t.사본, 'node_modules/표지/index.js')));
    assert.deepEqual(r.남은사본.사본.map((s) => s.이름), ['sched-synk-daily-threads-1030-2052']);
    assert.ok(fs.existsSync(다른), '남은 사본을 지우지 않는다');
    assert.equal(도구.들기({ 저장소: t.사본, 실행: true }).node_modules, '있음');
  } finally { t.치우기(); }
});

test('들기 — 재사용 사본에 앞 회차가 남긴 옛 판은 공용 작업본의 더 늦은 판으로 맞추고, 사본 쪽이 새것이거나 공용 쪽을 막 썼으면 손대지 않는다(12-06)', () => {
  const t = 판();
  try {
    // 파일 시각은 몇 ms 단위로 묶이기도 한다(Linux) — 앞뒤 쓰기를 띄운다
    const 잠깐 = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    const 옛 = 'docs/마케팅/편A/게시/b1_master.mp4', 새 = 'docs/마케팅/편A/remotion/out/r2.mp4';
    // 앞 회차가 남긴 옛 판 — 그 뒤 다른 회차가 공용 작업본에서 고쳐 구웠다
    const 사본옛 = 쓰기(t.사본, 옛, '12-04 옛 판');
    잠깐();
    const 공용새 = 쓰기(t.메인, 옛, '12-06 고친 판');
    // 사본 쪽이 더 늦은 판 — 이 회차 몫이라 그대로다
    쓰기(t.메인, 새, '공용의 옛 렌더');
    잠깐();
    쓰기(t.사본, 새, '사본의 새 렌더');
    // 공용 쪽만 같은 내용으로 다시 쓰여 시각이 늦은 판 — 헛복사하지 않는다
    const 같은 = 'docs/마케팅/편A/게시/표지.mp4';
    쓰기(t.사본, 같은, '같은 내용');
    잠깐();
    쓰기(t.메인, 같은, '같은 내용');
    const 같은시각 = fs.statSync(path.join(t.사본, 같은)).mtimeMs;
    const 그뒤 = Date.now() + 31 * 60_000;

    const 미리 = 도구.들기({ 저장소: t.사본, 지금: 그뒤 });
    assert.deepEqual(미리.옛판, { 맞춤: [옛], 못함: [] });
    assert.equal(fs.readFileSync(사본옛, 'utf8'), '12-04 옛 판', '미리 보기는 손대지 않는다');
    // 공용 쪽을 쓴 지 30분이 안 됐으면 굽는 중일 수 있어 그대로 둔다
    assert.deepEqual(도구.들기({ 저장소: t.사본, 실행: true }).옛판.맞춤, []);
    assert.equal(fs.readFileSync(사본옛, 'utf8'), '12-04 옛 판');

    const r = 도구.들기({ 저장소: t.사본, 실행: true, 지금: 그뒤 });
    assert.deepEqual(r.옛판, { 맞춤: [옛], 못함: [] });
    assert.equal(fs.readFileSync(사본옛, 'utf8'), '12-06 고친 판');
    assert.equal(Math.trunc(fs.statSync(사본옛).mtimeMs), Math.trunc(fs.statSync(공용새).mtimeMs), '수정 시각을 공용 판 그대로 단다 — 검사 기록 대조가 맞는다');
    assert.equal(fs.readFileSync(path.join(t.사본, 새), 'utf8'), '사본의 새 렌더', '사본 쪽이 새것이면 그대로');
    assert.equal(fs.readFileSync(path.join(t.메인, 새), 'utf8'), '공용의 옛 렌더', '들기는 공용 쪽을 쓰지 않는다');
    assert.equal(fs.statSync(path.join(t.사본, 같은)).mtimeMs, 같은시각, '내용이 같으면 손대지 않는다');
    assert.deepEqual(fs.readdirSync(path.dirname(사본옛)).filter((n) => n.includes('공용판')), [], '옆 이름을 남기지 않는다');
    assert.equal(깃(t.사본)('status', '--porcelain').trim(), '', '작업본에 새 줄이 생기지 않는다');
    // 다시 들어도 맞출 것이 없고, 끝은 그 파일을 같은 판으로 센다
    assert.deepEqual(도구.들기({ 저장소: t.사본, 실행: true, 지금: 그뒤 }).옛판.맞춤, []);
    const 끝 = 도구.끝({ 저장소: t.사본, 실행: true, 지금: 그뒤 });
    assert.ok(!끝.넘김.공용이더새것.includes(옛), JSON.stringify(끝.넘김));
    assert.ok(!끝.버림.some((x) => x.경로 === 옛), JSON.stringify(끝.버림));
  } finally { t.치우기(); }
});

/** 사본 자리(저장소 밖). 시험 뿌리 안이라 함께 지워진다 */
const 사본자리 = (t) => path.join(t.뿌리, 'wt-root', 'SYNK-appsscript');
/** 앱이 사본 자리에 만든 회차 사본 — 이름이 마구잡이고 가지가 claude/… */
function 앱사본(t, 이름 = 'quirky-name-1234') {
  const 폴더 = path.join(사본자리(t), 이름);
  깃(t.메인)('worktree', 'add', '-q', '-b', `claude/${이름}`, 폴더, 'origin/master');
  return 폴더;
}

test('들기 — 앱 사본에 회차 표시를 남기고 그것은 올라가지 않으며, 남은사본은 표시가 있는 앱 사본만 본다', () => {
  const t = 판();
  try {
    const 자리 = 사본자리(t);
    const 회차 = 앱사본(t, 'quirky-run-1111');
    const 사람세션 = 앱사본(t, 'quirky-human-2222');
    const 미리 = 도구.들기({ 저장소: 회차, 자리 });
    assert.equal(미리.앱사본, true);
    assert.deepEqual(도구.남은사본({ 저장소: t.메인, 자리 }).사본.map((s) => s.이름), ['sched-synk-daily-lab-1103-0700'], '미리 보기는 표시를 남기지 않는다');

    const r = 도구.들기({ 저장소: 회차, 자리, 실행: true });
    assert.equal(r.node_modules, '이음');
    assert.equal(깃(회차)('status', '--porcelain').trim(), '', '표시는 작업본에 안 보인다');
    쓰기(회차, 'docs/마케팅/편A/기획.md', '반쯤 고친 기획\n');
    const 남은 = 도구.남은사본({ 저장소: t.메인, 자리 }).사본;
    assert.deepEqual(남은.map((s) => s.이름).sort(), ['quirky-run-1111', 'sched-synk-daily-lab-1103-0700']);
    assert.deepEqual(남은.find((s) => s.이름 === 'quirky-run-1111').미커밋편, ['docs/마케팅/편A'], '다음 회차가 이어 받을 편을 찾는다');
    assert.ok(fs.existsSync(사람세션));
    // 자기 자신은 빠진다
    assert.deepEqual(도구.남은사본({ 저장소: 회차, 자리 }).사본.map((s) => s.이름), ['sched-synk-daily-lab-1103-0700']);
    // 이름으로 든 사본에는 표시를 남기지 않는다 — 이름으로 찾는다
    assert.equal(도구.들기({ 저장소: t.사본, 자리, 실행: true }).앱사본, false);
    const 그폴더 = path.resolve(t.사본, 깃(t.사본)('rev-parse', '--git-dir').trim());
    assert.equal(fs.existsSync(path.join(그폴더, 'synk-sched-run')), false);
    // 표시 없는 다른 이름은 .claude/worktrees에 있어도 안 본다
    const 남 = path.join(t.메인, '.claude', 'worktrees', 'quirky-name-5555');
    깃(t.메인)('worktree', 'add', '-q', '-b', 'other', 남, 'origin/master');
    assert.ok(!도구.남은사본({ 저장소: t.메인, 자리 }).사본.some((s) => s.이름 === 'quirky-name-5555'));
    // 자리를 다르게 주면 그 자리의 sched- 이름을 안 본다
    깃(t.메인)('worktree', 'add', '-q', '-b', 'sched-b', path.join(자리, 'sched-synk-daily-lab-1110-0711'), 'origin/master');
    assert.ok(도구.남은사본({ 저장소: t.메인, 자리 }).사본.some((s) => s.이름 === 'sched-synk-daily-lab-1110-0711'));
    assert.ok(!도구.남은사본({ 저장소: t.메인, 자리: path.join(t.뿌리, 'wt-other') }).사본.some((s) => s.이름 === 'sched-synk-daily-lab-1110-0711'));
  } finally { t.치우기(); }
});

test('남은사본 — 끝이 버림만 남기고 「지워도 됨」이었던 앱 사본은 그 뒤로 그대로면 건너뛴다', () => {
  const t = 판();
  try {
    쓰기(t.메인, '.git/info/exclude', '**/qa/**/*.png\n');
    쓰기(t.메인, 'experiences/앱/qa/캡처.test.mjs', "const out = 'experiences/앱/qa/push/browser';\n");
    깃(t.메인)('add', '-A'); 깃(t.메인)('commit', '-q', '-m', '시험 파일'); 깃(t.메인)('push', '-q', 'origin', 'master');
    const 자리 = 사본자리(t);
    const 회차 = 앱사본(t);
    const 잠깐 = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    도구.들기({ 저장소: 회차, 자리, 실행: true });
    쓰기(회차, 'docs/마케팅/편A/게시/video.mp4', '사본의 옛 판');
    잠깐();
    쓰기(t.메인, 'docs/마케팅/편A/게시/video.mp4', '공용의 새 판');
    쓰기(회차, 'experiences/앱/qa/push/browser/a.png', '사본의 화면');
    const r = 도구.끝({ 저장소: 회차, 자리, 실행: true, 지금: Date.now() + 31 * 60_000 });
    assert.equal(r.결과, '지워도 됨', JSON.stringify(r.남은것));
    assert.deepEqual(r.버림.map((x) => x.경로), ['docs/마케팅/편A/게시/video.mp4', 'experiences/앱/qa/push/browser/a.png']);
    잠깐();
    assert.ok(!도구.남은사본({ 저장소: t.메인, 자리 }).사본.some((s) => s.이름 === path.basename(회차)), '끝난 뒤 그대로면 건너뛴다');
  } finally { t.치우기(); }
});

test('남은사본 — 끝난 앱 사본은 그 뒤로 그대로일 때만 건너뛰고, 옮겨 온 파일 · 시각을 되돌린 덮어쓰기 · 폴더째 옮김 · 미커밋 · 안 올린 커밋 · 다시 들기가 있으면 다시 본다', () => {
  const t = 판();
  try {
    const 자리 = 사본자리(t);
    const 회차 = 앱사본(t);
    // 파일 시각은 몇 ms 단위로 묶이기도 한다(Linux) — 끝과 다음 손질 사이를 띄운다
    const 잠깐 = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40);
    const 끝냄 = () => { const r = 도구.끝({ 저장소: 회차, 자리, 실행: true }); assert.equal(r.결과, '지워도 됨', JSON.stringify(r.남은것)); 잠깐(); };
    const 그사본 = () => 도구.남은사본({ 저장소: t.메인, 자리 }).사본.find((s) => s.이름 === path.basename(회차));
    const 보임 = () => Boolean(그사본());
    const 표시파일 = () => path.resolve(회차, 깃(회차)('rev-parse', '--git-dir').trim(), 'synk-sched-run');
    도구.들기({ 저장소: 회차, 자리, 실행: true });
    const 옛판 = 쓰기(회차, 'docs/마케팅/편A/게시/옛판.mp4', '끝나기 전 영상');
    끝냄();
    assert.equal(보임(), false, '끝난 뒤 그대로면 건너뛴다');
    assert.equal(도구.남은사본({ 저장소: t.메인, 자리 }).끝난그대로, 1, '건너뛴 수를 알린다');
    assert.equal(fs.readFileSync(path.join(t.메인, 'docs/마케팅/편A/게시/옛판.mp4'), 'utf8'), '끝나기 전 영상', '끝이 이미 넘겼다');

    // ① 끝난 뒤, 그보다 먼저 만든 바깥 영상을 옮겨 온다 — mtime은 옛날 그대로지만 경로가 새로 생긴다(GPT 2회차 GA1의 재현)
    const 바깥 = 쓰기(t.뿌리, 'outside/새판.mp4', '옮겨 온 영상');
    const 옛날 = new Date(Date.now() - 3 * 60 * 60_000);
    fs.utimesSync(바깥, 옛날, 옛날);
    fs.renameSync(바깥, path.join(회차, 'docs/마케팅/편A/게시/새판.mp4'));
    assert.equal(보임(), true, '옮겨 온 파일이 있으면 다시 본다');
    도구.남은사본({ 저장소: t.메인, 자리, 실행: true });
    assert.equal(fs.readFileSync(path.join(t.메인, 'docs/마케팅/편A/게시/새판.mp4'), 'utf8'), '옮겨 온 영상', '앱이 사본을 지우기 전에 공용 쪽으로 넘긴다');
    끝냄();
    assert.equal(보임(), false, '다시 끝내면 다시 건너뛴다');

    // ② 같은 크기로 덮어쓰고 시각을 똑같이 되돌린다 — 크기 · mtime은 같지만 ctime이 바뀐다(Date는 1ms 아래를 잘라 정각으로 맞춰 둔다)
    const 정각 = new Date(Math.trunc(Date.now() / 1000) * 1000 - 120_000);
    fs.utimesSync(옛판, 정각, 정각);
    끝냄();
    const 앞 = fs.statSync(옛판);
    fs.writeFileSync(옛판, '끝나기 뒤 영상');
    fs.utimesSync(옛판, 정각, 정각);
    assert.equal(fs.statSync(옛판).size, 앞.size);
    assert.equal(fs.statSync(옛판).mtimeMs, 앞.mtimeMs);
    assert.equal(보임(), true, '크기 · mtime이 같아도 다시 본다');
    // 남은사본은 30분 안에 쓴 파일을 건드리지 않는다 — 덮지 않고 알리는지는 끝으로 본다
    const 끝본 = 도구.끝({ 저장소: 회차, 자리, 실행: true });
    assert.equal(끝본.결과, '남은 것 있음');
    assert.ok(끝본.남은것.some((x) => x.startsWith('공용 쪽이 더 새것이라 안 넘김 docs/마케팅/편A/게시/옛판.mp4')), JSON.stringify(끝본.남은것));
    fs.writeFileSync(옛판, '끝나기 전 영상');
    끝냄();
    assert.equal(보임(), false);

    // ③ 폴더째 옮겨 온 영상 — 안의 파일 ctime은 그대로여도 경로가 새로 생긴다
    쓰기(t.뿌리, 'outside2/장면/a.mp4', '장면 영상');
    fs.renameSync(path.join(t.뿌리, 'outside2', '장면'), path.join(회차, 'docs/마케팅/편A/장면'));
    assert.equal(보임(), true, '폴더째 옮겨 온 파일도 다시 본다');
    fs.rmSync(path.join(회차, 'docs/마케팅/편A/장면'), { recursive: true, force: true });

    // ④ 미커밋 · 안 올린 커밋 — 올리면 다시 끝난 것이다
    쓰기(회차, 'docs/마케팅/편A/기획.md', '다시 고친 기획\n');
    assert.equal(보임(), true, '미커밋이 생기면 다시 본다');
    깃(회차)('commit', '-q', '-am', '다시 고침');
    assert.equal(보임(), true, '안 올린 커밋이 있으면 다시 본다');
    깃(회차)('push', '-q', 'origin', 'HEAD:master');
    깃(회차)('fetch', '-q', 'origin');
    assert.equal(보임(), false, '올리면 다시 끝난 것이다');

    // ⑤ 끝이 남은 것을 보면 끝난 모습을 새로 적지 않는다
    const 앞표시 = fs.readFileSync(표시파일(), 'utf8');
    쓰기(회차, 'docs/마케팅/편A/기획.md', '또 고친 기획\n');
    assert.equal(도구.끝({ 저장소: 회차, 자리, 실행: true }).결과, '남은 것 있음');
    assert.equal(fs.readFileSync(표시파일(), 'utf8'), 앞표시);
    assert.equal(보임(), true);
    깃(회차)('checkout', '--', 'docs/마케팅/편A/기획.md');
    assert.equal(보임(), false);

    // ⑥ 다시 들기를 부르면 끝난 모습을 지운다 — 이 세션이 일을 다시 이었다
    도구.들기({ 저장소: 회차, 자리, 실행: true });
    assert.equal(보임(), true, '다시 들면 다시 본다');
    끝냄();
    assert.equal(보임(), false);

    // ⑦ 표시가 망가졌으면 끝난 사본으로 안 본다 — 건너뛰어 잃지 않게
    fs.writeFileSync(표시파일(), '{망가짐');
    assert.equal(보임(), true);
    fs.writeFileSync(표시파일(), 'null\n');
    assert.equal(보임(), true);
    // 옛 형식 표시(ISO 글자 · 「끝남 <ms>」)는 회차 사본으로는 보되 끝난 사본으로는 안 본다
    for (const 옛표시 of [`${new Date().toISOString()}\n`, `끝남 ${Date.now()}\n`]) {
      fs.writeFileSync(표시파일(), 옛표시);
      assert.equal(보임(), true, 옛표시);
    }

    // ⑧ 끝난 뒤 docs/마케팅 밖에 결과물이 생기면 끝이 다시 봐도 「지워도 됨」이 아니다 — 건너뛰지 않는다
    도구.들기({ 저장소: 회차, 자리, 실행: true });
    끝냄();
    assert.equal(보임(), false);
    쓰기(회차, 'out/master.mp4', '밖 결과물');
    assert.equal(보임(), true, 'docs/마케팅 밖 결과물이 생기면 다시 본다');

    // ⑨ 그 결과물을 공용 작업본 보존 폴더에 같은 바이트로 두면 끝이 「지워도 됨」이고, 그 뒤로 그대로면 건너뛴다(사본 쪽은 지우지 않는다)
    쓰기(t.메인, 'out/앞판_20261117/master.mp4', '밖 결과물');
    끝냄();
    assert.equal(보임(), false, '공용에 보존된 밖 결과물은 남은 것이 아니다');
    assert.ok(fs.existsSync(path.join(회차, 'out/master.mp4')));
    fs.writeFileSync(path.join(t.메인, 'out/앞판_20261117/master.mp4'), '다른 바이트');
    assert.equal(보임(), true, '보존본이 달라지면 다시 본다');
  } finally { t.치우기(); }
});

test('끝 — 이름으로 든 사본은 ExitWorktree remove를, 앱 사본은 할 일 없음을 안내한다', (ctx) => {
  const t = 판();
  const 찍음 = [];
  ctx.mock.method(console, 'log', (글) => 찍음.push(String(글)));
  try {
    const 자리 = 사본자리(t);
    const 회차 = 앱사본(t);
    도구.들기({ 저장소: 회차, 자리, 실행: true });
    assert.equal(도구.끝({ 저장소: 회차, 자리 }).다음, null, '미리 보기는 지우라고 안내하지 않는다');
    assert.equal(도구.남은사본({ 저장소: t.메인, 자리 }).사본.length, 2, '미리 보기는 표시를 지우지 않는다');

    쓰기(회차, 'docs/마케팅/편A/기획.md', '고친 기획\n');
    let r = 도구.끝({ 저장소: 회차, 자리, 실행: true });
    assert.equal(r.결과, '남은 것 있음');
    assert.equal(r.다음, null);
    assert.equal(도구.남은사본({ 저장소: t.메인, 자리 }).사본.length, 2, '남은 것이 있으면 다음 회차가 찾게 표시를 둔다');
    assert.ok(fs.lstatSync(path.join(회차, 'node_modules')).isSymbolicLink(), '남은 것이 있으면 링크도 그대로');

    깃(회차)('checkout', '--', 'docs/마케팅/편A/기획.md');
    r = 도구.끝({ 저장소: 회차, 자리, 실행: true });
    assert.equal(r.결과, '지워도 됨', JSON.stringify(r.남은것));
    assert.match(r.다음, /더 할 일 없다/);
    assert.doesNotMatch(r.다음, /ExitWorktree/);
    assert.deepEqual(r.끊은링크, ['node_modules'], '앱이 지우기 전에 링크를 끊어 둔다');
    assert.ok(fs.existsSync(path.join(t.메인, 'node_modules/표지/index.js')), '링크 대상은 남는다');
    assert.ok(fs.existsSync(회차), '앱 사본을 지우지 않는다');
    assert.deepEqual(도구.남은사본({ 저장소: t.메인, 자리 }).사본.map((s) => s.이름), ['sched-synk-daily-lab-1103-0700'], '끝난 회차는 남은 사본으로 보지 않는다');

    assert.match(도구.끝({ 저장소: t.사본, 자리, 실행: true }).다음, /ExitWorktree remove\(discard_changes: true\)/);
    assert.equal(도구.main(['끝', '--저장소', t.사본, '--실행']), 0);
    assert.match(찍음.join('\n'), /ExitWorktree remove\(discard_changes: true\)/);
    // sched- 이름이어도 .claude/worktrees 밖이면 ExitWorktree가 지우는 사본이 아니다
    const 밖 = path.join(자리, 'sched-synk-daily-lab-1109-2303');
    깃(t.메인)('worktree', 'add', '-q', '-b', 'old-d', 밖, 'origin/master');
    assert.match(도구.끝({ 저장소: 밖, 자리, 실행: true }).다음, /더 할 일 없다/);
  } finally { t.치우기(); }
});

test('들기 — 사본 자리의 앱 사본이면 옆 링크를 맞추고, 형제가 공용 옆에 있으면 ../형제가 닿으며, 다른 곳을 가리키는 링크는 손대지 않는다', () => {
  const t = 판();
  try {
    쓰기(t.뿌리, 'SYNK-talk/lib/표지.js', 'module.exports = 2;\n');
    const 자리 = 사본자리(t);
    const 회차 = 앱사본(t);
    const 상태 = (r) => Object.fromEntries(r.옆링크.map((l) => [l.이름, l.상태]));
    assert.deepEqual(상태(도구.들기({ 저장소: 회차, 자리 })), { node_modules: '만들 것', 'SYNK-talk': '만들 것', 'SYNK-worktrees': '대상 없음' });
    assert.equal(fs.existsSync(path.join(자리, 'node_modules')), false, '미리 보기는 만들지 않는다');
    assert.deepEqual(상태(도구.들기({ 저장소: 회차, 자리, 실행: true })), { node_modules: '만듦', 'SYNK-talk': '만듦', 'SYNK-worktrees': '대상 없음' });
    assert.ok(fs.existsSync(path.join(회차, '..', 'SYNK-talk', 'lib', '표지.js')));
    assert.ok(fs.existsSync(path.join(자리, 'node_modules/표지/index.js')), '위로 걸어 찾는 길이 공용 node_modules에 닿는다');
    assert.deepEqual(상태(도구.들기({ 저장소: 회차, 자리, 실행: true })), { node_modules: '있음', 'SYNK-talk': '있음', 'SYNK-worktrees': '대상 없음' });

    const 낯선 = path.join(t.뿌리, 'elsewhere');
    fs.mkdirSync(낯선);
    fs.unlinkSync(path.join(자리, 'SYNK-talk'));
    fs.symlinkSync(낯선, path.join(자리, 'SYNK-talk'), 'junction');
    const r = 도구.들기({ 저장소: 회차, 자리, 실행: true });
    assert.match(상태(r)['SYNK-talk'], /다른 곳을 가리킴/);
    assert.equal(path.resolve(자리, fs.readlinkSync(path.join(자리, 'SYNK-talk'))), 낯선, '남의 링크를 고치지 않는다');
    assert.equal(r.결과, '들어옴', '회차를 막지 않는다');
    // 사본 자리 밖이면 옆 링크를 만들지 않는다
    assert.deepEqual(도구.들기({ 저장소: t.사본, 자리, 실행: true }).옆링크, []);
  } finally { t.치우기(); }
});

test('인자 — 손으로 사본을 만들고 지우는 명령은 없다(EnterWorktree path는 사람 없는 회차에서 막힌다)', () => {
  assert.throws(() => 도구.인자읽기(['만들기', 'sched-x-1110-0711', '--실행']), /모르는 인자/);
  assert.throws(() => 도구.인자읽기(['치우기', 'sched-x-1110-0711']), /모르는 인자/);
  assert.equal(도구.만들기, undefined);
  assert.equal(도구.치우기, undefined);
});

test('인자 — 모르는 명령 · 인자는 멈춘다', () => {
  assert.throws(() => 도구.인자읽기([]), /명령/);
  assert.throws(() => 도구.인자읽기(['끝', '--모두']), /모르는 인자/);
  assert.deepEqual(도구.인자읽기(['끝', '--실행']), { 명령: '끝', 실행: true, json: false, 저장소: null });
  assert.ok(도구.예약이름.test('sched-synk-daily-publish-1103-1400'));
  assert.ok(!도구.예약이름.test('sched-worktree-move'));
});

// ── 12-04 비영상 오리진 C: 사본 자동 가볍게 ──────────────────────────────────

/** 판()에 큰 미디어 자리(docs/캐릭터 · docs/마케팅 그림)를 올리고, 이름을 준 예약 사본을 하나 더 만든다 */
function 미디어판() {
  const t = 판();
  쓰기(t.메인, 'docs/캐릭터/정본/몽글.png', '그림');
  쓰기(t.메인, 'docs/라디오/1화.mp3', '소리');
  쓰기(t.메인, 'docs/마케팅/편A/장면/s1.png', '장면');
  const g = 깃(t.메인);
  g('add', '-A'); g('commit', '-q', '-m', '미디어'); g('push', '-q', 'origin', 'master');
  t.예약사본 = (이름) => {
    const 폴더 = path.join(t.메인, '.claude', 'worktrees', 이름);
    g('worktree', 'add', '-q', '-b', 이름, 폴더, 'origin/master');
    return 폴더;
  };
  return t;
}
const 가볍게켜짐 = (폴더) => { try { return 깃(폴더)('config', '--get', 'core.sparseCheckout').trim(); } catch { return ''; } };
const 영상예약이름 = ['sched-synk-daily-lab-1204-0700', 'sched-synk-daily-synkbrief-1204-0700', 'sched-synk-daily-yuhobuilds-1204-0700', 'sched-synk-sns-final-check-1204-0700'];
const 표식있나 = (폴더) => fs.existsSync(path.join(깃(폴더)('rev-parse', '--absolute-git-dir').trim(), 'synk-light-done'));
const 사본설정 = (폴더) => { try { return 깃(폴더)('config', '--worktree', '--get', 'core.sparseCheckout').trim(); } catch { return ''; } };
const 참값 = (값) => /^(?:true|yes|on|1)$/i.test(String(값 || '').trim());
function 끔없이(f) {
  const 앞 = process.env.SYNK_LIGHT_OFF;
  delete process.env.SYNK_LIGHT_OFF;
  try { return f(); } finally { if (앞 !== undefined) process.env.SYNK_LIGHT_OFF = 앞; }
}

test('비영상오리진인가 — .claude/worktrees의 sched-origin-plan|chief|build · session-retro만, 영상 예약 · D: 앱 사본은 아니다', () => {
  const C = path.join('C:', 'x', 'SYNK-appsscript', '.claude', 'worktrees');
  for (const 이름 of ['sched-origin-plan-1204-0520', 'sched-origin-chief-1204-0600', 'sched-origin-build-1204-0700', 'sched-session-retro-1204-2300'])
    assert.ok(도구.비영상오리진인가(path.join(C, 이름)), 이름);
  for (const 이름 of [...영상예약이름, 'sched-origin-1204-0520', 'sched-origin-plan-x-1204-0520'])
    assert.ok(!도구.비영상오리진인가(path.join(C, 이름)), 이름);
  assert.ok(!도구.비영상오리진인가(path.join('D:', 'SYNK-worktrees', 'SYNK-appsscript', 'sched-origin-plan-1204-0520')), 'D: 앱 사본');
  assert.ok(도구.비영상오리진인가(`${path.join(C, 'sched-origin-plan-1204-0520')}${path.sep}`), '메인 없이도 끝 빗금을 맞춘다');
  assert.ok(도구.비영상오리진인가(`${path.join(C, 'sched-origin-plan-1204-0520')}/`), '끝 / 빗금');
});

test('비영상오리진인가(폴더, 메인) — 승인된 공용 작업본의 .claude/worktrees 바로 아래만, 다른 자리의 같은 이름 · 영상 예약 사본은 아니다', () => {
  const 메인 = path.resolve(path.join('C:', 'Users', 'a', 'Documents', 'SYNK-appsscript'));
  const 자리 = path.join(메인, '.claude', 'worktrees');
  for (const 이름 of ['sched-origin-plan-1204-0520', 'sched-origin-chief-1204-0600', 'sched-origin-build-1204-0700', 'sched-session-retro-1204-2300']) {
    assert.ok(도구.비영상오리진인가(path.join(자리, 이름), 메인), 이름);
    assert.ok(도구.비영상오리진인가(`${path.join(자리, 이름)}${path.sep}`, 메인), `${이름} 끝 빗금`);
  }
  assert.ok(도구.비영상오리진인가(path.join(자리, 'sched-origin-plan-1204-0520'), 메인.toUpperCase()), '대소문자만 다른 같은 공용 작업본');
  for (const 남 of ['D:/manual/.claude/worktrees/sched-origin-plan-1204-0520', 'C:/manual/.claude/worktrees/sched-origin-plan-1204-0520',
    path.join(메인, 'sub', '.claude', 'worktrees', 'sched-origin-plan-1204-0520')])
    assert.equal(도구.비영상오리진인가(남, 메인), false, 남);
  for (const 이름 of 영상예약이름) assert.equal(도구.비영상오리진인가(path.join(자리, 이름), 메인), false, 이름);
  assert.equal(도구.비영상오리진인가(path.join(자리, 'sched-origin-plan-1204-0520', 'docs'), 메인), false, '사본 안쪽 폴더');
});

test('들기 — 비영상 오리진 C: 사본은 미리 보기에서 빼지 않고, --실행이면 가볍게 해 미디어 폴더를 빼며, 다시 부르면 「이미 가볍게 함」', () => 끔없이(() => {
  const t = 미디어판();
  try {
    for (const 이름 of ['sched-origin-plan-1204-0520', 'sched-origin-build-1204-0700', 'sched-origin-chief-1204-0600', 'sched-session-retro-1204-2300']) {
      const 사본 = t.예약사본(이름);
      const 미리 = 도구.들기({ 저장소: 사본 });
      assert.equal(미리.가볍게.결과, '미리 보기', 이름);
      assert.equal(가볍게켜짐(사본), '', '미리 보기는 sparse를 켜지 않는다');
      assert.equal(표식있나(사본), false, '미리 보기는 표식을 쓰지 않는다');
      assert.ok(fs.existsSync(path.join(사본, 'docs/캐릭터/정본/몽글.png')));

      const r = 도구.들기({ 저장소: 사본, 실행: true });
      assert.equal(r.결과, '들어옴');
      assert.equal(r.가볍게.결과, '가볍게 함', 이름);
      assert.equal(r.가볍게.파일, 3, '캐릭터 · 라디오 · 마케팅 그림 셋');
      assert.equal(가볍게켜짐(사본), 'true');
      assert.equal(fs.existsSync(path.join(사본, 'docs/캐릭터/정본/몽글.png')), false, '캐릭터를 뺀다');
      assert.equal(fs.existsSync(path.join(사본, 'docs/라디오/1화.mp3')), false, '라디오를 뺀다');
      assert.equal(fs.existsSync(path.join(사본, 'docs/마케팅/편A/장면/s1.png')), false, '마케팅 그림을 뺀다');
      assert.ok(fs.existsSync(path.join(사본, 'docs/마케팅/편A/기획.md')), '문서는 남긴다');
      assert.equal(가볍게켜짐(t.메인), '', '공용 작업본은 그대로');
      assert.ok(fs.existsSync(path.join(t.메인, 'docs/캐릭터/정본/몽글.png')), '공용 작업본 미디어는 그대로');

      assert.equal(도구.들기({ 저장소: 사본, 실행: true }).가볍게.결과, '이미 가볍게 함');
    }
  } finally { t.치우기(); }
}));

test('들기 — SYNK_LIGHT_OFF면 비영상 오리진 사본도 「끔」으로 건너뛴다', () => {
  const t = 미디어판();
  const 앞 = process.env.SYNK_LIGHT_OFF;
  process.env.SYNK_LIGHT_OFF = '1';
  try {
    const 사본 = t.예약사본('sched-origin-plan-1204-0520');
    const r = 도구.들기({ 저장소: 사본, 실행: true });
    assert.deepEqual(r.가볍게, { 결과: '끔' });
    assert.equal(가볍게켜짐(사본), '');
    assert.ok(fs.existsSync(path.join(사본, 'docs/캐릭터/정본/몽글.png')));
  } finally {
    if (앞 === undefined) delete process.env.SYNK_LIGHT_OFF; else process.env.SYNK_LIGHT_OFF = 앞;
    t.치우기();
  }
});

test('들기 — 영상 예약 사본과 D: 앱 사본은 가볍게 하지 않는다(11-04)', () => 끔없이(() => {
  const t = 미디어판();
  try {
    let 불림 = 0;
    const 가볍게실행 = () => { 불림++; return { 결과: '가볍게 함' }; };
    for (const 이름 of 영상예약이름) {
      const 영상 = t.예약사본(이름);
      const r = 도구.들기({ 저장소: 영상, 실행: true, 가볍게실행 });
      assert.equal(r.가볍게, undefined, 이름);
      assert.equal(가볍게켜짐(영상), '');
      assert.ok(fs.existsSync(path.join(영상, 'docs/캐릭터/정본/몽글.png')));
    }

    // 공용 작업본 밖 다른 자리의 .claude/worktrees에 같은 이름으로 만든 수동 사본도 손대지 않는다(Astra P1 #1)
    const 수동 = path.join(t.뿌리, 'manual', '.claude', 'worktrees', 'sched-origin-plan-1204-0520');
    깃(t.메인)('worktree', 'add', '-q', '-b', 'manual/origin', 수동, 'origin/master');
    const m = 도구.들기({ 저장소: 수동, 실행: true, 가볍게실행 });
    assert.equal(m.가볍게, undefined, '수동 자리 사본');
    assert.ok(fs.existsSync(path.join(수동, 'docs/캐릭터/정본/몽글.png')));

    const 자리 = 사본자리(t);
    const 앱 = path.join(자리, 'sched-origin-plan-1204-0520');   // 이름이 같아도 .claude/worktrees 밖이면 앱 사본
    깃(t.메인)('worktree', 'add', '-q', '-b', 'claude/app', 앱, 'origin/master');
    const a = 도구.들기({ 저장소: 앱, 자리, 실행: true, 가볍게실행 });
    assert.equal(a.가볍게, undefined);
    assert.equal(a.앱사본, true);
    assert.equal(가볍게켜짐(앱), '');
    assert.equal(불림, 0, '가볍게를 부르지 않는다');
  } finally { t.치우기(); }
}));

test('들기 — 가볍게가 미커밋 미디어로 멈추거나 도구가 던져도 들기는 정상으로 끝난다', () => 끔없이(() => {
  const t = 미디어판();
  try {
    const 사본 = t.예약사본('sched-origin-build-1204-0700');
    쓰기(사본, 'docs/캐릭터/정본/새그림.png', '아직 안 올린 그림');
    const r = 도구.들기({ 저장소: 사본, 실행: true });
    assert.equal(r.결과, '들어옴');
    assert.equal(r.가볍게.결과, '멈춤');
    assert.match(r.가볍게.이유, /커밋하지 않은/);
    assert.equal(가볍게켜짐(사본), '');
    assert.ok(fs.existsSync(path.join(사본, 'docs/캐릭터/정본/새그림.png')), '미커밋 파일을 잃지 않는다');

    const 던짐 = 도구.들기({ 저장소: 사본, 실행: true, 가볍게실행: () => { throw new Error('도구 없음'); } });
    assert.equal(던짐.결과, '들어옴');
    assert.equal(던짐.가볍게.결과, '멈춤');
    assert.match(던짐.가볍게.이유, /도구 없음/);
  } finally { t.치우기(); }
}));

// ── 12-04 교차 검수 반영(Astra · Fable) ──────────────────────────────────────

test('들기 — 운영처럼 공용 .git/config에 core.sparseCheckout=true가 있어도 새 사본을 「이미 가볍게 함」으로 오판하지 않고 실제로 뺀다(Astra P1 #2)', () => 끔없이(() => {
  const t = 미디어판();
  try {
    깃(t.메인)('config', 'core.sparseCheckout', 'true');
    깃(t.메인)('config', 'extensions.worktreeConfig', 'true');
    const 사본 = t.예약사본('sched-origin-plan-1204-0520');
    assert.equal(가볍게켜짐(사본), 'true', '공용 설정이 새 사본에도 비친다');
    assert.equal(사본설정(사본), '', '사본 전용 설정은 없다');
    assert.equal(fs.existsSync(path.join(깃(사본)('rev-parse', '--absolute-git-dir').trim(), 'info', 'sparse-checkout')), false);
    assert.ok(fs.existsSync(path.join(사본, 'docs/캐릭터/정본/몽글.png')), '새 사본은 미디어 전체를 갖고 있다');

    const r = 도구.들기({ 저장소: 사본, 실행: true });
    assert.equal(r.가볍게.결과, '가볍게 함', JSON.stringify(r.가볍게));
    assert.equal(r.가볍게.파일, 3);
    assert.equal(fs.existsSync(path.join(사본, 'docs/캐릭터/정본/몽글.png')), false);
    assert.equal(fs.existsSync(path.join(사본, 'docs/라디오/1화.mp3')), false);
    assert.ok(fs.existsSync(path.join(사본, 'docs/마케팅/편A/기획.md')));
    assert.equal(사본설정(사본), 'true', '사본 전용 설정에 걸린다');
    assert.equal(표식있나(사본), true, '실행 뒤 표식을 남긴다');
    assert.ok(fs.existsSync(path.join(t.메인, 'docs/캐릭터/정본/몽글.png')), '공용 작업본 미디어는 그대로');
  } finally { t.치우기(); }
}));

test('들기 — 사본 전용 설정이 YES · 1이고 sparse 무늬에 규칙이 있으면 「이미 가볍게 함」, 무늬가 주석뿐이면 다시 건다(Fable P2 #1)', () => 끔없이(() => {
  const t = 미디어판();
  try {
    깃(t.메인)('config', 'extensions.worktreeConfig', 'true');
    let 불림 = 0;
    const 가볍게실행 = () => { 불림++; return { 결과: '멈춤', 이유: '시험' }; };
    const 무늬쓰기 = (사본, 글) => {
      const 파일 = path.resolve(사본, 깃(사본)('rev-parse', '--git-path', 'info/sparse-checkout').trim());
      fs.mkdirSync(path.dirname(파일), { recursive: true });
      fs.writeFileSync(파일, 글);
    };
    for (const [값, 이름] of [['YES', 'sched-origin-chief-1204-0600'], ['1', 'sched-origin-chief-1204-0601']]) {
      const 사본 = t.예약사본(이름);
      무늬쓰기(사본, '# 되살린 사본\n/*\n');
      깃(사본)('config', '--worktree', 'core.sparseCheckout', 값);
      const r = 도구.들기({ 저장소: 사본, 실행: true, 가볍게실행 });
      assert.equal(r.가볍게.결과, '이미 가볍게 함', 값);
      assert.ok(fs.existsSync(path.join(사본, 'docs/캐릭터/정본/몽글.png')), `${값}: 되살린 폴더를 유지한다`);
      assert.equal(표식있나(사본), true, `${값}: 들기 --실행이 synk-light-done 표식을 남긴다(Fable P3 #3)`);

      // 바로올리기 가볍게 --되살림도 YES · 1을 켜짐으로 읽어 실제로 되살린다(Astra P2 #2)
      const 바로 = (...a) => JSON.parse(execFileSync(process.execPath, [path.join(REPO, 'tools', '바로올리기.js'), '가볍게', '--되살림', ...a, '--json'], { cwd: 사본, encoding: 'utf8' }));
      const 미리 = 바로();
      assert.equal(미리.결과, '미리 보기', `${값}: ${JSON.stringify(미리)}`);
      assert.match(미리.할일, /sparse-checkout disable/);
      const 되 = 바로('--실행');
      assert.equal(되.결과, '되살림', `${값}: ${JSON.stringify(되)}`);
      assert.notEqual(되.이유, '이미 전체 작업본이다', 값);
      assert.match(되.할일, /sparse-checkout disable/);
      assert.ok(!참값(사본설정(사본)), `${값}: 되살림 뒤 sparse가 꺼진다`);
    }
    assert.equal(불림, 0, '가볍게를 다시 부르지 않는다');

    const 빈무늬 = t.예약사본('sched-origin-chief-1204-0602');
    무늬쓰기(빈무늬, '# 주석만\n\n');
    깃(빈무늬)('config', '--worktree', 'core.sparseCheckout', 'true');
    assert.equal(도구.들기({ 저장소: 빈무늬, 실행: true, 가볍게실행 }).가볍게.결과, '멈춤');
    assert.equal(불림, 1, '규칙 없는 무늬는 가볍게 한 것으로 보지 않는다');
    assert.equal(표식있나(빈무늬), false, '가볍게 함이 아니면 표식을 쓰지 않는다');
  } finally { t.치우기(); }
}));

test('들기 — 가볍게 뒤 「가볍게 --되살림 --실행」으로 다 꺼내도 synk-light-done 표식으로 다시 빼지 않는다(Astra P2 #1)', () => 끔없이(() => {
  const t = 미디어판();
  try {
    const 사본 = t.예약사본('sched-session-retro-1204-2300');
    assert.equal(도구.들기({ 저장소: 사본, 실행: true }).가볍게.결과, '가볍게 함');
    assert.equal(표식있나(사본), true);
    assert.equal(fs.existsSync(path.join(사본, 'docs/캐릭터/정본/몽글.png')), false);

    const 되 = execFileSync(process.execPath, [path.join(REPO, 'tools', '바로올리기.js'), '가볍게', '--되살림', '--실행', '--json'], { cwd: 사본, encoding: 'utf8' });
    assert.equal(JSON.parse(되).결과, '되살림', 되);
    assert.ok(fs.existsSync(path.join(사본, 'docs/캐릭터/정본/몽글.png')), '되살림으로 전체가 돌아왔다');

    const 다시 = 도구.들기({ 저장소: 사본, 실행: true });
    assert.equal(다시.가볍게.결과, '이미 가볍게 함');
    assert.ok(fs.existsSync(path.join(사본, 'docs/캐릭터/정본/몽글.png')), '압축 · 재개 뒤 들기가 다시 빼지 않는다');
    assert.ok(fs.existsSync(path.join(사본, 'docs/라디오/1화.mp3')));
  } finally { t.치우기(); }
}));

test('들기 — 가볍게가 시간 한도를 넘기면 기다리지 않고 「멈춤 · 가볍게 시간 초과」로 끝난다(Astra P1 #3)', () => 끔없이(() => {
  const t = 미디어판();
  try {
    const 사본 = t.예약사본('sched-origin-build-1204-0700');
    const 느림 = 쓰기(t.뿌리, '느린가볍게.js', 'setTimeout(() => {}, 30000);\n');
    const 시작 = Date.now();
    const r = 도구.들기({ 저장소: 사본, 실행: true, 가볍게도구: 느림, 가볍게시간한도: 500 });
    assert.ok(Date.now() - 시작 < 20000, '한도에서 끊는다');
    assert.equal(r.결과, '들어옴');
    assert.deepEqual(r.가볍게, { 결과: '멈춤', 이유: '가볍게 시간 초과' });
    assert.equal(표식있나(사본), false);
    assert.ok(fs.existsSync(path.join(사본, 'docs/캐릭터/정본/몽글.png')));
  } finally { t.치우기(); }
}));

test('가볍게응답읽기 — 앞뒤 로그가 섞인 stdout에서도 결과 JSON을 찾고, JSON이 없으면 null(Astra P2 #2 · Fable P3 #1)', () => {
  const 읽기 = 도구.가볍게응답읽기;
  assert.deepEqual(읽기('{"결과":"가볍게 함","파일":3}'), { 결과: '가볍게 함', 파일: 3 });
  assert.deepEqual(읽기('progress\n{"결과":"가볍게 함","파일":3}\n'), { 결과: '가볍게 함', 파일: 3 });
  assert.deepEqual(읽기('progress\r\n{"결과":"가볍게 함"}\r\ndone\r\n'), { 결과: '가볍게 함' });
  assert.deepEqual(읽기('시작\n{\n  "결과": "멈춤",\n  "이유": "x"\n}\n끝\n'), { 결과: '멈춤', 이유: 'x' });
  for (const 깨짐 of ['', 'progress only', '{깨짐', '{"다른":1}', '[1,2]', '"결과"']) assert.equal(읽기(깨짐), null, 깨짐);
  // 문자열 안의 중괄호 · 따옴표 이스케이프, 닫히지 않은 로그 { 뒤의 결과
  assert.deepEqual(읽기('로그 {"x": 1}\n{"결과":"멈춤","이유":"a } b \\" { c"}\n끝'), { 결과: '멈춤', 이유: 'a } b " { c' });
  assert.deepEqual(읽기('progress {깨짐\n{"결과":"가볍게 함"}\n'), { 결과: '가볍게 함' });
  // 여러 줄 JSON에서 줄 첫 칸에 온 내부 객체 { 는 바깥 덩어리를 버리지 않는다
  assert.deepEqual(읽기('progress\n{"결과":"멈춤","상세":\n{"결과":"가볍게 함"}\n}\ndone'), { 결과: '멈춤', 상세: { 결과: '가볍게 함' } });
});

test('가볍게응답읽기 — 결과 JSON 앞뒤에 progress 2,000줄이 붙어도 선형 시간(100ms 이내)에 읽는다(Astra P2 #3)', () => {
  const 로그 = Array.from({ length: 2000 }, (_, i) => `progress ${i}/2000 {step} "x"`).join('\n');
  const 결과 = JSON.stringify({ 결과: '가볍게 함', 파일: 3, 바이트: 30 }, null, 2);
  for (const 글 of [`${결과}\n${로그}\n`, `${로그}\n${결과}\n`, `${로그}\n${결과}\n${로그}\n`]) {
    도구.가볍게응답읽기(글);   // 데우기
    const 시작 = process.hrtime.bigint();
    const j = 도구.가볍게응답읽기(글);
    const ms = Number(process.hrtime.bigint() - 시작) / 1e6;
    assert.deepEqual(j, { 결과: '가볍게 함', 파일: 3, 바이트: 30 });
    assert.ok(ms < 100, `${ms.toFixed(1)}ms`);
  }
});

test('가볍게응답읽기 — 결과 JSON 뒤에 {"step":0} JSON 로그가 2,000줄 붙어도 결과를 잃지 않고 100ms 이내에 읽는다(Astra P2 #1 3차 · Fable P3 #2)', () => {
  for (const 줄수 of [10, 11, 2000]) {
    const 글 = `{"결과":"가볍게 함"}\n${Array.from({ length: 줄수 }, () => '{"step":0}').join('\n')}\n`;
    도구.가볍게응답읽기(글);   // 데우기
    const 시작 = process.hrtime.bigint();
    const j = 도구.가볍게응답읽기(글);
    const ms = Number(process.hrtime.bigint() - 시작) / 1e6;
    assert.deepEqual(j, { 결과: '가볍게 함' }, `${줄수}줄`);
    assert.ok(ms < 100, `${줄수}줄 ${ms.toFixed(1)}ms`);
  }
  // 결과 JSON이 여럿이면 맨 뒤의 것
  assert.deepEqual(도구.가볍게응답읽기('{"결과":"멈춤"}\n{"step":0}\n{"결과":"가볍게 함"}\n{"step":1}\n'), { 결과: '가볍게 함' });
});

test('들기 — 가볍게 stdout에 로그가 섞여도 「가볍게 함」으로 읽고, JSON이 없는 깨진 stdout은 「멈춤」', () => 끔없이(() => {
  const t = 미디어판();
  try {
    const 섞임 = 쓰기(t.뿌리, '섞인가볍게.js', 'process.stdout.write(\'progress\\n{"결과":"가볍게 함","파일":3}\\n\');\n');
    const 사본 = t.예약사본('sched-origin-plan-1204-0520');
    const r = 도구.들기({ 저장소: 사본, 실행: true, 가볍게도구: 섞임 });
    assert.equal(r.가볍게.결과, '가볍게 함', JSON.stringify(r.가볍게));
    assert.equal(r.가볍게.파일, 3);

    const 깨짐 = 쓰기(t.뿌리, '깨진가볍게.js', 'process.stdout.write(\'progress\\n{깨짐\\n\'); process.exitCode = 1;\n');
    const 사본2 = t.예약사본('sched-origin-plan-1204-0521');
    const b = 도구.들기({ 저장소: 사본2, 실행: true, 가볍게도구: 깨짐 });
    assert.equal(b.결과, '들어옴');
    assert.equal(b.가볍게.결과, '멈춤');
    assert.match(b.가볍게.이유, /가볍게 결과를 읽지 못했다\(종료 1\)/);
    assert.equal(표식있나(사본2), false);
  } finally { t.치우기(); }
}));

test('main 들기 — 글 출력에 「가볍게:」 줄이 있다', () => 끔없이(() => {
  const t = 미디어판();
  const 앞 = console.log;
  try {
    const 사본 = t.예약사본('sched-origin-plan-1204-0520');
    const 줄들 = [];
    console.log = (...a) => { 줄들.push(a.join(' ')); };
    try { 도구.main(['들기', '--저장소', 사본]); } finally { console.log = 앞; }
    assert.match(줄들.join('\n'), /^가볍게: 미리 보기 \(파일 3개\)$/m, 줄들.join('\n'));
    assert.ok(fs.existsSync(path.join(사본, 'docs/캐릭터/정본/몽글.png')), '미리 보기는 빼지 않는다');
  } finally { console.log = 앞; t.치우기(); }
}));

// ── 치우기(12-13 C: 공간): 끝을 거치지 못한 옛 예약 사본 ─────────────────────────────────

const 두자리 = (n) => String(n).padStart(2, '0');
/** 예약 사본 이름 — 시각은 ms에서 만든다(시험이 날짜에 기대지 않게, GPT GA13) */
const 예약이름at = (작업, ms) => { const d = new Date(ms); return `sched-${작업}-${두자리(d.getMonth() + 1)}${두자리(d.getDate())}-${두자리(d.getHours())}${두자리(d.getMinutes())}`; };
const 관리폴더 = (자리) => path.resolve(자리, /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(path.join(자리, '.git'), 'utf8'))[1]);

test('치우기 — 만들다 멈춘 사본(locked initializing)은 3시간, 그 밖은 24시간 뒤 깨끗할 때만 치우고, 커밋 · git 밖 파일 · 사람 잠금 · 등록과 다른 저장소는 둔다', () => {
  const t = 판();
  try {
    const g = 깃(t.메인);
    g('worktree', 'remove', '--force', t.사본);   // 판()의 사본 이름은 날짜가 박혀 있어 이 시험에서는 뺀다
    const 방 = path.join(t.메인, '.claude', 'worktrees');
    const 지금 = Date.now();
    const 이름 = (작업) => 예약이름at(작업, 지금 - 60 * 60_000);
    const 만들기 = (작업, 가지 = `worktree-${이름(작업)}`) => { const 자리 = path.join(방, 이름(작업)); g('worktree', 'add', '-q', '-b', 가지, 자리, 'origin/master'); return 자리; };
    const 멈춤 = 만들기('origin-build');
    fs.writeFileSync(path.join(관리폴더(멈춤), 'locked'), 'initializing');
    const 깨끗 = 만들기('origin-plan');
    const 밖 = path.join(t.뿌리, '공용모듈');
    쓰기(밖, 'index.js', '지키기\n');
    fs.symlinkSync(밖, path.join(깨끗, 'node_modules'), 'junction');
    const 손가지 = 만들기('synk-sns-final-check', '손가지');
    const 남음 = 만들기('origin-chief');
    쓰기(남음, '.tmp/결과.json', '{}');
    const 앞섬 = 만들기('session-retro');
    쓰기(앞섬, '새.md', '새\n');
    깃(앞섬)('add', '-A'); 깃(앞섬)('commit', '-q', '-m', '올리지 않음');
    const 사람잠금 = 만들기('synk-daily-lab');
    g('worktree', 'lock', '--reason', '손으로 보는 중', 사람잠금);
    // 사람이 initializing으로 시작하는 까닭을 적어 잠근 사본(GA7)
    const 비슷한잠금 = 만들기('synk-daily-sns');
    g('worktree', 'lock', '--reason', 'initializing manual review', 비슷한잠금);
    // 등록된 사본을 옮기고 그 자리에 다른 저장소를 둔 것(GA6) — 그 저장소는 깨끗하고 HEAD가 그 origin에 있다
    const 옮김 = 만들기('origin-dash');
    fs.renameSync(옮김, path.join(t.뿌리, '옮긴 사본'));
    깃(t.뿌리)('clone', '-q', t.원격, 옮김);
    const 껍데기 = path.join(방, 예약이름at('origin-plan', 지금 - 59 * 60_000));
    fs.mkdirSync(껍데기);
    fs.writeFileSync(path.join(껍데기, '.git'), `gitdir: ${path.join(t.메인, '.git', 'worktrees', '없는-관리')}\n`);
    const 미리 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금: 지금 + 5 * 60 * 60_000 });
    assert.equal(미리.결과, '미리 보기');
    assert.deepEqual(미리.치움.map((x) => x.이름), [path.basename(멈춤)]);
    assert.ok(fs.existsSync(멈춤), '미리 보기는 지우지 않는다');

    // 5시간 뒤: 만들다 멈춘 사본만(3시간 한도). 나머지는 24시간이 안 됐다
    const 다섯 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금: 지금 + 5 * 60 * 60_000, 실행: true });
    assert.deepEqual([다섯.치움.map((x) => x.이름), 다섯.오류], [[path.basename(멈춤)], []]);
    assert.ok(!fs.existsSync(멈춤));
    assert.doesNotMatch(g('worktree', 'list', '--porcelain'), new RegExp(path.basename(멈춤)), '등록도 거둔다(prune 없이)');
    assert.deepEqual(다섯.가지, [`worktree-${path.basename(멈춤)}`], 'origin에 다 든 기본 가지도 지운다');
    assert.ok(fs.existsSync(껍데기), '껍데기도 24시간 전에는 둔다');

    // 이틀 뒤: 깨끗한 사본 둘과 껍데기를 거두고, 정션 너머는 그대로다. 이 도구가 짓지 않은 가지(손가지)는 둔다
    const 이틀 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금: 지금 + 48 * 60 * 60_000, 실행: true });
    assert.deepEqual([이틀.치움.map((x) => x.이름).sort(), 이틀.껍데기.map((x) => x.이름), 이틀.오류], [[path.basename(깨끗), path.basename(손가지)].sort(), [path.basename(껍데기)], []]);
    assert.deepEqual(이틀.가지, [`worktree-${path.basename(깨끗)}`]);
    assert.ok(!fs.existsSync(깨끗) && !fs.existsSync(껍데기) && !fs.existsSync(손가지));
    assert.ok(g('branch', '--list', '손가지').trim(), '이 도구가 짓지 않은 가지는 지우지 않는다');
    assert.equal(fs.readFileSync(path.join(밖, 'index.js'), 'utf8'), '지키기\n', '정션 너머 원본은 그대로');
    const 둠 = Object.fromEntries(이틀.둠.map((x) => [x.이름, x.까닭]));
    assert.match(둠[path.basename(남음)], /git 밖 파일/);
    assert.match(둠[path.basename(앞섬)], /origin에 없는 커밋/);
    assert.match(둠[path.basename(사람잠금)], /잠가 둠/);
    assert.match(둠[path.basename(비슷한잠금)], /잠가 둠/);
    assert.match(둠[path.basename(옮김)], /gitdir 파일이 아니다/);
    for (const p of [남음, 앞섬, 사람잠금, 비슷한잠금, path.join(옮김, '.git')]) assert.ok(fs.existsSync(p));
  } finally { t.치우기(); }
});

test('치우기 — 옮긴 뒤 다시 봐 그 사이 생긴 파일이 있으면 제자리로 되돌리고 잠금도 되돌리며, 확인 전에 멈춘 폴더는 되돌리기만 하고 확인 뒤 멈춘 폴더만 마저 지운다(GPT GA2 · r2 GA1 · GA6 · r3 GA2 · GA3)', () => {
  const t = 판();
  try {
    const g = 깃(t.메인);
    g('worktree', 'remove', '--force', t.사본);
    const 방 = path.join(t.메인, '.claude', 'worktrees');
    const 지금 = Date.now();
    const 만들기 = (작업) => { const 자리 = path.join(방, 예약이름at(작업, 지금 - 60 * 60_000)); g('worktree', 'add', '-q', '-b', `worktree-${path.basename(자리)}`, 자리, 'origin/master'); return 자리; };
    const 멈춤 = 만들기('origin-build');
    fs.writeFileSync(path.join(관리폴더(멈춤), 'locked'), 'initializing');
    const 새결과 = path.join(멈춤, '방금 만든 결과.md');
    const r = 도구.옛예약사본치우기({ 저장소: t.메인, 지금: 지금 + 5 * 60 * 60_000, 실행: true, 치우기직전: (자리) => fs.writeFileSync(path.join(자리, '방금 만든 결과.md'), '잃으면 안 됨\n') });
    assert.deepEqual(r.치움, []);
    assert.match(r.오류[0].까닭, /치우기 직전에 파일이 생겼다/);
    assert.equal(fs.readFileSync(새결과, 'utf8'), '잃으면 안 됨\n', '제자리로 되돌렸다');
    assert.deepEqual(fs.readdirSync(방).filter((n) => n.includes('.치우는중-') || n.includes('.지울것-')), [], '옮긴 이름이 남지 않는다');
    assert.equal(fs.readFileSync(path.join(관리폴더(멈춤), 'locked'), 'utf8').trim(), 'initializing', '푼 잠금을 되돌린다');

    // 안에서 쓰는 프로세스가 있는 사본(산 세션)은 옮기기가 거절되고, 공용 node_modules 정션도 끊지 않는다(Fable 설계 검토)
    fs.rmSync(새결과);
    const 밖 = path.join(t.뿌리, '공용모듈');
    쓰기(밖, 'index.js', '지키기\n');
    fs.symlinkSync(밖, path.join(멈춤, 'node_modules'), 'junction');
    const 산 = require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { cwd: 멈춤, stdio: 'ignore' });
    try {
      const 산세션 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금: 지금 + 5 * 60 * 60_000, 실행: true });
      assert.deepEqual(산세션.치움, []);
      assert.match(산세션.오류.map((x) => x.까닭).join(' / '), /쓰는 손이 있어 옮기지 못함/);
      assert.ok(fs.lstatSync(path.join(멈춤, 'node_modules')).isSymbolicLink(), '산 세션의 정션은 그대로다');
    } finally { 산.kill(); }
    for (let i = 0; i < 50 && 산.exitCode === null && 산.signalCode === null; i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    if (process.platform === 'linux') {
      // 확인과 이동 사이에 다른 작업이 하위 폴더를 열어도 이동 후 다시 확인하고 복구한다.
      let fd;
      try {
        const 뒤늦게열림 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금: 지금 + 5 * 60 * 60_000, 실행: true,
          치우기직전: (자리) => { fd = fs.openSync(path.join(자리, 'docs'), 'r'); } });
        assert.notEqual(fd, undefined, '옮기기 직전 파일을 여는 단계까지 도달했다');
        assert.deepEqual(뒤늦게열림.치움, []);
        assert.match(뒤늦게열림.오류[0].까닭, /쓰는 손이 있어 옮기지 못함/);
        assert.ok(fs.lstatSync(path.join(멈춤, 'node_modules')).isSymbolicLink());
        assert.equal(fs.readFileSync(path.join(관리폴더(멈춤), 'locked'), 'utf8').trim(), 'initializing');
      } finally { if (fd !== undefined) fs.closeSync(fd); }
    }
    fs.unlinkSync(path.join(멈춤, 'node_modules'));
    쓰기(멈춤, '방금 만든 결과.md', '잃으면 안 됨\n');

    // 사람이 git rm으로 지움을 올려 둔 사본은 미커밋 작업이라 둔다(r2 GA1)
    fs.rmSync(새결과);
    깃(멈춤)('rm', '-q', 'docs/마케팅/편A/기획.md');
    const 지움둠 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금: 지금 + 5 * 60 * 60_000, 실행: true });
    assert.deepEqual(지움둠.치움, []);
    assert.match(지움둠.둠.find((x) => x.이름 === path.basename(멈춤)).까닭, /미커밋/);
    깃(멈춤)('reset', '-q', '--hard');

    // 이제 깨끗하다 — 옮겨서 지운다
    const 뒤 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금: 지금 + 5 * 60 * 60_000, 실행: true });
    assert.deepEqual([뒤.치움.map((x) => x.이름), 뒤.오류], [[path.basename(멈춤)], []]);
    assert.ok(!fs.existsSync(멈춤));
    assert.deepEqual(fs.readdirSync(방).filter((n) => n.includes('.치우는중-') || n.includes('.지울것-')), []);
    assert.doesNotMatch(g('worktree', 'list', '--porcelain'), new RegExp(path.basename(멈춤)), '등록도 거둔다');

    // 옮긴 뒤 확인 전에 멈춘 폴더(치우는중)는 나이와 상관없이 지우지 않는다. 원래 자리가 비었으면 되돌리기만 한다
    const 확인전 = 만들기('origin-plan');
    const 확인전이름 = `${path.basename(확인전)}.치우는중-999`;
    쓰기(확인전, '옮긴 뒤 생긴 결과.md', '잃으면 안 됨\n');
    fs.renameSync(확인전, path.join(방, 확인전이름));
    const 미리 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금 });
    assert.deepEqual([미리.치움, 미리.둠.find((x) => x.이름 === 확인전이름)?.까닭], [[], '옮긴 뒤 확인 전에 멈춤 — 실행하면 원래 자리로 되돌린다']);
    const 되돌림 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금, 실행: true });
    assert.deepEqual([되돌림.치움, 되돌림.오류], [[], []]);
    assert.equal(fs.readFileSync(path.join(확인전, '옮긴 뒤 생긴 결과.md'), 'utf8'), '잃으면 안 됨\n', '원래 자리로 돌아왔다');
    // 원래 자리가 그새 다시 쓰였으면 되돌리지도 지우지도 않는다
    fs.renameSync(확인전, path.join(방, 확인전이름));
    fs.mkdirSync(확인전);
    const 막힘 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금, 실행: true });
    assert.match(막힘.오류.map((x) => x.까닭).join(' / '), /원래 자리가 다시 쓰였다/);
    assert.ok(fs.existsSync(path.join(방, 확인전이름, '옮긴 뒤 생긴 결과.md')));
    fs.rmdirSync(확인전);
    fs.renameSync(path.join(방, 확인전이름), 확인전);

    // 확인을 거친 뒤 멈춘 폴더(지울것)는 등록부터 거두고 마저 지운다. 원래 자리에 그새 무엇이 생겼으면 등록도 폴더도 손대지 않는다
    const 확인뒤 = 만들기('origin-chief');
    const 확인뒤이름 = `${path.basename(확인뒤)}.지울것-999`;
    fs.renameSync(확인뒤, path.join(방, 확인뒤이름));
    fs.mkdirSync(확인뒤);
    const 다시씀 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금, 실행: true });
    assert.match(다시씀.오류.map((x) => x.까닭).join(' / '), /등록을 거두지 않음 — 원래 자리에 그새 무엇이 생겼다/);
    assert.ok(fs.existsSync(path.join(방, 확인뒤이름)) && fs.existsSync(확인뒤));
    fs.rmdirSync(확인뒤);
    // 관리 폴더를 옮긴 바로 그 사이에 원래 자리가 다시 생기면(같은 자리 · 같은 id로 다시 만든 사본) 관리 폴더를 제자리로 되돌리고 아무것도 지우지 않는다(r4 GA1)
    const 관리자리 = 관리폴더(path.join(방, 확인뒤이름));
    const 사이 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금, 실행: true, 관리옮긴뒤: (원래) => fs.mkdirSync(원래) });
    assert.match(사이.오류.map((x) => x.까닭).join(' / '), /관리 폴더를 옮긴 사이 원래 자리나 등록이 바뀌었다 — 제자리로 되돌렸다/);
    assert.ok(fs.existsSync(path.join(관리자리, 'HEAD')) && fs.existsSync(path.join(방, 확인뒤이름)), '관리 폴더도 지울것 폴더도 그대로다');
    fs.rmdirSync(확인뒤);
    const 미리2 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금 });
    assert.deepEqual(미리2.치움.map((x) => [x.이름, x.미리]), [[확인뒤이름, true]]);
    if (process.platform === 'linux') {
      const fd = fs.openSync(path.join(방, 확인뒤이름, '.git'), 'r');
      try {
        const 보존 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금, 실행: true });
        assert.deepEqual(보존.치움, []);
        assert.match(보존.오류[0].까닭, /사본 사용 중/);
        assert.ok(fs.existsSync(path.join(관리자리, 'HEAD')) && fs.existsSync(path.join(방, 확인뒤이름, '.git')));
      } finally { fs.closeSync(fd); }
    }
    const 마저 = 도구.옛예약사본치우기({ 저장소: t.메인, 지금, 실행: true });
    assert.deepEqual([마저.치움.map((x) => x.이름), 마저.오류], [[확인뒤이름], []]);
    assert.ok(!fs.existsSync(path.join(방, 확인뒤이름)));
    assert.doesNotMatch(g('worktree', 'list', '--porcelain'), new RegExp(path.basename(확인뒤)), '등록도 거둔다');
    assert.deepEqual([마저.가지, g('branch', '--list', `worktree-${path.basename(확인뒤)}`).trim()], [[`worktree-${path.basename(확인뒤)}`], ''], 'origin에 다 든 기본 가지도 지운다(Fable 설계 검토)');
    assert.match(g('worktree', 'list', '--porcelain'), new RegExp(path.basename(확인전)), '되돌린 사본의 등록은 그대로다');
  } finally { t.치우기(); }
});

test('치우기 — 열어 둔 껍데기와 등록 파일을 지우지 않는다', () => {
  const t = 판();
  try {
    const 지금 = Date.now();
    const 자리 = path.join(t.메인, '.claude', 'worktrees', 예약이름at('origin-plan', 지금 - 60 * 60_000));
    const 글 = 'gitdir: ' + path.join(t.메인, '.git', 'worktrees', '없는-관리') + '\n';
    const 파일 = 쓰기(자리, '.git', 글);
    const 실행 = () => 도구.옛예약사본치우기({ 저장소: t.메인, 지금: 지금 + 48 * 60 * 60_000, 실행: true });
    if (process.platform === 'linux') {
      const fd = fs.openSync(파일, 'r');
      try {
        const 보존 = 실행();
        assert.deepEqual(보존.껍데기, []);
        assert.ok(보존.오류.some(x => x.폴더 === 자리 && /사본 사용 중/.test(x.까닭)));
        assert.equal(fs.readFileSync(파일, 'utf8'), 글);
      } finally { fs.closeSync(fd); }
    }
    assert.deepEqual(실행().껍데기.map(x => x.이름), [path.basename(자리)]);
    assert.ok(!fs.existsSync(자리));
  } finally { t.치우기(); }
});

test('치우기 — 들기가 띄우는 자식은 옛 예약 사본이 보일 때만 뜨고 치우기 --실행 --저장소 <들기를 부른 사본>을 부른다(GPT GA10)', () => {
  const t = 판();
  try {
    const 부름 = [];
    const 가짜 = (exe, args, o) => { 부름.push({ exe, args, o }); return { pid: 1, unref() {} }; };
    const 방 = path.join(t.메인, '.claude', 'worktrees');
    fs.rmSync(t.사본, { recursive: true, force: true });   // 날짜가 박힌 판()의 사본 이름은 빼고, 시각을 아는 이름만 둔다
    const 지금 = Date.now();
    assert.equal(도구.치우기띄우기(t.사본, t.메인, 지금, 가짜), null, '옛 예약 사본이 없으면 띄우지 않는다');
    const 옛 = path.join(방, 예약이름at('origin-plan', 지금 - 5 * 60 * 60_000));
    fs.mkdirSync(옛);
    const 나 = path.join(방, 예약이름at('origin-build', 지금));
    const 띄움 = 도구.치우기띄우기(나, t.메인, 지금, 가짜);
    assert.equal(띄움.띄움, true);
    assert.deepEqual(부름[0].args.slice(1), ['치우기', '--실행', '--json', '--저장소', 나], '들기를 부른 사본을 넘겨 자식이 그 사본을 「지금 이 사본」으로 뺀다');
    assert.equal(부름[0].o.detached, true);
    assert.ok(fs.readFileSync(띄움.로그, 'utf8').includes('치우기 기동'));
    assert.equal(도구.치우기띄우기(나, t.메인, 지금, 가짜), null, '한 시간 안에 띄웠으면 다시 띄우지 않는다 — 둘 까닭이 있는 사본을 회차마다 훑지 않는다');
    assert.equal(도구.치우기띄우기(나, t.메인, 지금 + 2 * 60 * 60_000, 가짜).띄움, true);
    fs.rmSync(옛, { recursive: true, force: true });
    assert.equal(도구.치우기띄우기(나, t.메인, 지금 + 4 * 60 * 60_000, 가짜), null);
    assert.equal(부름.length, 2);
  } finally { t.치우기(); }
});
