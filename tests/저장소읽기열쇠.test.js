const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const 들임 = (p) => import(pathToFileURL(path.join(__dirname, '..', p)).href);
const 호스트 = ['ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIexample'];

test('서버마다 정한 사용자만 열쇠를 읽고, 비밀 짝은 화면에 나오지 않는다', async () => {
  const m = await 들임('tools/저장소읽기열쇠.mjs');
  for (const s of Object.values(m.서버들)) {
    const 글 = m.달기글(s, 호스트);
    assert.match(글, /chmod 640 \/etc\/synk-repo-key\/id_ed25519\n/);
    assert.equal(글.trimEnd().split('\n').at(-1), 'cat /etc/synk-repo-key/id_ed25519.pub');
    assert.doesNotMatch(글, /(cat|base64|tee) [^\n]*id_ed25519(?!\.pub)/);
    assert.ok(s.사용자.every((u) => !/agent|claude/.test(u)), 'Claude가 도는 사용자에게는 주지 않는다');
  }
  assert.throws(() => m.달기글(m.서버들.일꾼, []), /호스트 열쇠/);
  assert.throws(() => m.달기글(m.서버들.일꾼, ["ssh-ed25519 AAAA'; rm -rf /"]), /호스트 열쇠/);
});

test('서버의 git은 이 저장소의 https 주소만 열쇠 길로 바꾼다', async (t) => {
  const m = await 들임('tools/저장소읽기열쇠.mjs');
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-repo-key-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  const 설정 = path.join(집, 'gitconfig');
  const git = (...a) => spawnSync('git', a, { cwd: 집, encoding: 'utf8', windowsHide: true, env: { ...process.env, GIT_CONFIG_GLOBAL: 설정, GIT_CONFIG_NOSYSTEM: '1' } });
  // 달기 글이 실제로 쓰는 두 줄을 그대로 돌린다
  const 줄들 = [...m.달기글(m.서버들.일꾼, 호스트).matchAll(/run git config --global --replace-all (?:'([^']+)'|(\S+)) '([^']+)'/g)].map((x) => [x[1] || x[2], x[3]]);
  assert.equal(줄들.length, 2);
  for (const [k, v] of 줄들) assert.equal(git('config', '--global', '--replace-all', k, v).status, 0);
  const 길 = (url) => git('ls-remote', '--get-url', url).stdout.trim();
  assert.equal(길(m.https주소), m.ssh주소);
  assert.equal(길('https://github.com/unmet23-lab/synk-policy.git'), 'https://github.com/unmet23-lab/synk-policy.git');
  assert.equal(git('config', '--global', 'core.sshCommand').stdout.trim(), m.ssh명령);
});

test('자동화 서버의 git은 열쇠가 달린 때만 고정한 접속 명령을 쓴다', async () => {
  const m = await 들임('tools/저장소읽기열쇠.mjs'), 공 = await 들임('tools/자동화서버/lib/공통.mjs');
  assert.deepEqual(공.저장소접속(() => false), {});
  assert.deepEqual(공.저장소접속((p) => p === `${m.자리}/id_ed25519`), { GIT_SSH_COMMAND: m.ssh명령 }, '두 파일의 명령이 같다');
});
