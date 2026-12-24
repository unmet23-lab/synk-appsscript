'use strict';
// 실제 git·파일·검수 증거·고정 버전 내용 대조를 사용하고 clasp 프로세스만 모의로 막는다.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const cp = require('node:child_process');
const { 검수증거, 다시증거 } = require('./lib/검수증명.js');
const 실제 = require('../tools/deploy-security-check.js');

for (const k of Object.keys(process.env)) if (/^GIT_/.test(k)) delete process.env[k];
Object.assign(process.env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(os.tmpdir(), 'synk-reviewed-deploy-no-global'),
  SYNK_LOCK_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'synk-reviewed-deploy-locks-')), // 실제 배포 잠금을 건드리지 않는다
  GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 'fixture', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'test@example.invalid' });

async function 시나리오(t, 옵션 = {}) {
  const temp = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'synk-reviewed-deploy-test-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true, maxRetries: 5 }));
  const root = path.join(temp, 'repo');
  fs.mkdirSync(root);
  const 파일 = { 'Code.js': 옵션.코드 ?? 'function doGet() { return "ok"; }\n', 'appsscript.json': '{"timeZone":"Asia/Seoul"}\n',
    '.clasp.json': '{"scriptId":"fixture-script","rootDir":"","scriptExtensions":[".js"]}\n',
    '.claspignore': '**/*\n!Code.js\n!appsscript.json\n' };
  for (const [p, b] of Object.entries(파일)) fs.writeFileSync(path.join(root, p), b);
  const git = args => cp.execFileSync('git', ['-C', root, '-c', 'core.autocrlf=false', ...args], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  git(['init', '-q', '-b', 'master']); git(['add', '-A']); git(['commit', '-q', '-m', 'fixture']);
  git(['update-ref', 'refs/remotes/origin/master', 'HEAD']);
  const 바탕 = git(['rev-parse', 'HEAD']).trim();
  const 후보 = 실제.후보쓰기(path.join(temp, 'candidate'), 실제.배포후보읽기(root));
  const 검수 = await 검수증거({ 저장소: root, 바탕, 배포후보: 후보, 폴더: path.join(temp, 'review') });
  const calls = [], snapshots = new Set(), versions = new Map();
  let remote = null, currentVersion = 7, countLists = 0;
  const run = (bin, args, opts) => {
    if (bin === 'git') {
      if (args[0] === 'fetch') {
        if (옵션.받기실패) throw new Error('fixture fetch failed');
        if (옵션.새원격) {
          const old = fs.readFileSync(path.join(root, 'Code.js'));
          fs.writeFileSync(path.join(root, 'Code.js'), '더 새 원격 코드\n');
          git(['add', 'Code.js']); git(['commit', '-qm', 'remote change']); git(['update-ref', 'refs/remotes/origin/master', 'HEAD']);
          fs.writeFileSync(path.join(root, 'Code.js'), old);
        }
        return Buffer.from('');
      }
      if (opts.cwd !== root && ['log', 'rev-list'].includes(args[0])) return '';
      return cp.execFileSync(bin, args, opts);
    }
    calls.push({ args, cwd: opts.cwd });
    assert.equal(opts.windowsHide, true);
    const cmd = ['deployments', 'push', 'versions', 'version', 'pull', 'deploy'].find(x => args.includes(x));
    assert.ok(cmd, `모의에 없는 외부 호출 ${args.join(' ')}`);
    if (cmd === 'deployments') {
      countLists++;
      return JSON.stringify([{ deploymentId: 'existing-deployment', versionNumber: 옵션.배포경합 && countLists > 1 ? 8 : currentVersion, ...(옵션.지금설명 && { description: 옵션.지금설명 }) },
        ...(옵션.임시배포 ? [{ deploymentId: 'leftover', versionNumber: 3, description: 'temp runner' }] : [])]);
    }
    if (cmd === 'versions') return JSON.stringify([{ versionNumber: 7, description: '지금' }, { versionNumber: 6, description: 'TEMP 원격 확인' }, { versionNumber: 5, description: '앞 공개' }]);
    if (cmd === 'push') {
      snapshots.add(opts.cwd);
      assert.notEqual(opts.cwd, root);
      if (옵션.전송중변조) fs.writeFileSync(path.join(opts.cwd, 'Code.js'), '전송 중 바뀐 snapshot\n');
      remote = Object.fromEntries(['Code.js', 'appsscript.json'].map(p => [p, fs.readFileSync(path.join(opts.cwd, p))]));
      if (옵션.작업본변경) fs.writeFileSync(path.join(root, 'Code.js'), '작업본은 push 뒤 바뀜\n');
      return 'pushed';
    }
    if (cmd === 'version') {
      const data = { ...remote };
      if (옵션.버전경합) data['Code.js'] = Buffer.from('다른 작업의 HEAD\n');
      if (옵션.매니페스트경합) data['appsscript.json'] = Buffer.from('{}\n');
      if (옵션.남은파일) data['removed.js'] = Buffer.from('원격 잔존\n');
      versions.set('11', data);
      return JSON.stringify({ versionNumber: 11 });
    }
    if (cmd === 'pull') {
      const n = args[args.indexOf('--versionNumber') + 1];
      assert.equal(n, '11', '현재 HEAD가 아니라 만들어 둔 불변 버전을 읽는다');
      for (const [p, b] of Object.entries(versions.get(n))) fs.writeFileSync(path.join(opts.cwd, p), b);
      return 'pulled';
    }
    assert.equal(args[args.indexOf('-i') + 1], 'existing-deployment');
    const 갈 = 옵션.되돌릴 ?? 11;
    assert.equal(args[args.indexOf('--versionNumber') + 1], String(갈));
    currentVersion = 옵션.사후불일치 ? 8 : 갈;
    return JSON.stringify({ deploymentId: 'existing-deployment', versionNumber: 갈 });
  };
  const load = (rel, fsImpl = fs) => {
    const entry = path.resolve(__dirname, '..', rel), req = createRequire(entry), module = { exports: {} };
    new Function('require', 'module', '__dirname', fs.readFileSync(entry, 'utf8').replace(/^#![^\r\n]*/, ''))(
      id => id === 'child_process' ? { execFileSync: run } : id === 'fs' ? fsImpl : id === './배포판점검.js' ? load('tools/배포판점검.js') : req(id), module, path.dirname(entry));
    return module.exports;
  };
  const fakeFs = 옵션.복사변조 ? { ...fs, writeFileSync(p, b, ...args) {
    return fs.writeFileSync(p, String(p).includes('synk-reviewed-deploy-') && !String(p).startsWith(temp) && path.basename(p) === 'Code.js' ? '복사 중 변조\n' : b, ...args);
  } } : fs;
  const 도구 = load('tools/deploy-security-check.js', fakeFs);
  t.after(() => { for (const p of snapshots) assert.equal(fs.existsSync(p), false, '스냅샷이 남지 않는다'); });
  return { root, 검수, 후보, calls, 도구, git, args: { root, 검수, deployment: 'existing-deployment', description: '검수 반영 "설명" & 그대로' } };
}

test('Apps Script: snapshot push → 불변 버전 내용 대조 → 정확한 버전으로 기존 ID 갱신', async t => {
  const f = await 시나리오(t, { 작업본변경: true });
  const r = await f.도구.검수반영(f.args);
  assert.equal(r.통과, true);
  assert.equal(r.versionNumber, 11);
  assert.deepEqual(f.calls.map(x => ['deployments', 'push', 'version', 'pull', 'deploy'].find(k => x.args.includes(k))),
    ['deployments', 'push', 'version', 'pull', 'deployments', 'deploy', 'deployments']);
  assert.match(fs.readFileSync(path.join(f.root, 'Code.js'), 'utf8'), /작업본은 push 뒤/);
  // 새 버전의 설명에 그때 나가 있던 버전이 남는다. 되돌리기(tools/되돌리기.js)가 이 번호로 돌아갈 곳을 안다
  assert.match(f.calls.find((x) => x.args.includes('version')).args.find((a) => a.includes('#prev:')), /^검수 반영 "설명" & 그대로 #prev:7 #fp:[0-9a-f]{8}$/);
});

test('Apps Script: 버전 설명에는 이번에 본 앞 버전만 적는다', async t => {
  const f = await 시나리오(t);
  await f.도구.검수반영({ ...f.args, description: '앞 설명을 옮겨 적음 #prev:3 #fp:0a1b2c3d (다시)' });
  assert.match(f.calls.find((x) => x.args.includes('version')).args.find((a) => a.includes('#prev:')), /^앞 설명을 옮겨 적음 \(다시\) #prev:7 #fp:[0-9a-f]{8}$/);
});

test('Apps Script: 되돌리기는 준비할 때 본 버전이 아직 나가 있을 때만 앞 버전으로 바꾼다', async t => {
  const f = await 시나리오(t, { 되돌릴: 5 });
  const 줄 = { root: f.root, 되돌림: '5', 지금: '7', deployment: 'existing-deployment', description: '되돌림: @7 "급함" & 그대로' };
  for (const 틀림 of [{ 지금: undefined }, { 되돌림: '7' }, { deployment: 'a b' }, { description: '' }]) assert.throws(() => f.도구.되돌림반영({ ...줄, ...틀림 }), /모두 필요하다/);
  assert.equal(f.calls.length, 0);
  assert.throws(() => f.도구.되돌림반영({ ...줄, 지금: '6' }), /준비할 때는 @6이었는데 지금 웹앱은 @7이다/);
  assert.throws(() => f.도구.되돌림반영({ ...줄, 되돌림: '6' }), /돌아갈 수 있는 버전이 아니다: @6\(원격 확인용 임시 버전\)/);
  assert.throws(() => f.도구.되돌림반영({ ...줄, 되돌림: '4' }), /돌아갈 수 있는 버전이 아니다: @4\(없는 번호\)/);
  await assert.rejects(f.도구.main(['--후보', 'x', '--되돌림', '5', '--지금', '7']), /하나만 준다/);
  await assert.rejects(f.도구.main(['--push', '--지금', '7']), /--지금은 --되돌림과 함께 쓴다/);
  assert.equal(f.calls.some(x => x.args.includes('deploy')), false);
  assert.deepEqual(f.도구.되돌림반영(줄), { versionNumber: 5 });
  assert.ok(f.calls.at(-2).args.includes('되돌림: @7 "급함" & 그대로'));
  const 머리말없이 = await 시나리오(t, { 되돌릴: 5 });
  머리말없이.도구.되돌림반영({ ...줄, root: 머리말없이.root, description: '급해서' });
  assert.ok(머리말없이.calls.at(-2).args.includes('되돌림: 급해서'), '다음 배포가 알아보게 머리말은 늘 붙는다');
  const 어긋남 = await 시나리오(t, { 되돌릴: 5, 사후불일치: true });
  assert.throws(() => 어긋남.도구.되돌림반영({ ...줄, root: 어긋남.root }), /@5인지 확인하지 못했다/);
});

test('Apps Script: 되돌려 둔 웹앱에는 그 문제를 고친 코드라고 말한 배포만 나간다', async t => {
  const f = await 시나리오(t, { 지금설명: '되돌림: @8에서 @7로 #fp:0a1b2c3d' });
  await assert.rejects(f.도구.검수반영(f.args), /@7로 되돌려 둔 상태라 반영하지 않았다.*--되돌림풀기 7을 붙인다/);
  await assert.rejects(f.도구.검수반영({ ...f.args, 되돌림풀기: '8' }), /@7로 되돌려 둔 상태라/, '그사이 다른 버전으로 또 되돌린 것은 풀지 않는다');
  assert.equal(f.calls.some(x => x.args.includes('push')), false, '예약이 쓰는 최신 코드도 바꾸지 않는다');
  assert.equal((await f.도구.검수반영({ ...f.args, 되돌림풀기: '@7' })).versionNumber, 11);
  await assert.rejects(f.도구.검수반영({ ...f.args, 되돌림풀기: '7', description: '#prev:3 되돌림: 급한 고침' }), /「되돌림:」으로 시작하지 않는다/, '새로 낸 판이 되돌려 둔 상태로 읽히지 않는다');
  const 이미 = await 시나리오(t);
  await assert.rejects(이미.도구.검수반영({ ...이미.args, 되돌림풀기: '7' }), /되돌려 둔 상태가 아닌데\(@7\)/, '그사이 다른 세션이 고쳐서 낸 것을 못 보고 덮지 않는다');
  assert.equal(이미.calls.some(x => x.args.includes('push')), false);
  await assert.rejects(f.도구.main(['--후보', 'x', '--되돌림풀기', '7']), /--되돌림풀기는 --push와 함께 쓴다/);
  await assert.rejects(f.도구.main(['--push', '--되돌림풀기']), /값 없음: --되돌림풀기/);
});

test('Apps Script: 배포와 되돌리기는 한 번에 하나씩 한다. 다른 세션이 다른 사본에서 하고 있어도 끝날 때까지 기다린다', async t => {
  const f = await 시나리오(t, { 되돌릴: 5 }), 사본 = await 시나리오(t), 끝표시 = path.join(path.dirname(f.root), 'done');
  const 다른세션 = cp.spawn(process.execPath, ['-e', `const [도구, root, 끝표시] = process.argv.slice(1); const 잠금 = require(도구).배포잠금(root); console.log('잡음');
    setTimeout(() => { require('node:fs').writeFileSync(끝표시, ''); 잠금.풀기(); }, 1500);`, path.resolve(__dirname, '../tools/deploy-security-check.js'), 사본.root, 끝표시], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  await new Promise((됨, 안됨) => { 다른세션.stdout.once('data', 됨); 다른세션.once('exit', (n) => 안됨(new Error(`잠금을 못 잡고 끝났다: ${n}`))); });
  assert.equal(fs.existsSync(끝표시), false);
  assert.deepEqual(f.도구.되돌림반영({ root: f.root, 되돌림: '5', 지금: '7', deployment: 'existing-deployment', description: '되돌림' }), { versionNumber: 5 });
  assert.equal(fs.existsSync(끝표시), true, '다른 세션이 끝낸 뒤에 시작했다');
});

for (const [이름, 옵션, 메시지] of [
  ['snapshot 복사 변조', { 복사변조: true }, /snapshot 작성 뒤/],
  ['snapshot 전송 중 변조', { 전송중변조: true }, /버전 생성 중 검수 snapshot/],
  ['버전 생성 사이 다른 HEAD', { 버전경합: true }, /고정 버전 원문/],
  ['고정 버전 manifest 변경', { 매니페스트경합: true }, /고정 버전 원문/],
  ['삭제한 원격 파일 잔존', { 남은파일: true }, /고정 버전 원문/],
  ['다른 deployment 갱신', { 배포경합: true }, /다른 작업이/],
  ['임시 runner 배포 잔존', { 임시배포: true }, /임시 runner/],
  ['새 origin의 관련 파일 변경', { 새원격: true }, /origin\/master와 다르다/],
  ['origin fetch 실패', { 받기실패: true }, /fetch failed/],
]) test(`Apps Script: ${이름}이면 기존 deployment를 갱신하지 않는다`, async t => {
  const f = await 시나리오(t, 옵션);
  await assert.rejects(f.도구.검수반영(f.args), 메시지);
  assert.equal(f.calls.some(x => x.args.includes('deploy')), false);
  if (옵션.복사변조) assert.equal(f.calls.length, 0, 'snapshot 변조는 clasp 호출 전에 차단한다');
});

test('Apps Script: 깨 본 기록이 없어도 나가고, 확인된 흠을 고치지 않은 파일이 그대로 나가려 하면 원격 호출 전에 멈춘다', async t => {
  const f = await 시나리오(t);
  const 집 = path.join(path.dirname(f.root), '깨보기');
  const 앞 = process.env.SYNK_REVIEW_HOME;
  process.env.SYNK_REVIEW_HOME = 집;
  t.after(() => { if (앞 === undefined) delete process.env.SYNK_REVIEW_HOME; else process.env.SYNK_REVIEW_HOME = 앞; });
  const 입력 = { ...f.args, 검수: undefined };
  const 지금 = new Date().toISOString();
  const 기록 = (끝) => { fs.mkdirSync(path.join(집, 'gas-order'), { recursive: true }); fs.writeFileSync(path.join(집, 'gas-order', '기록.json'), JSON.stringify({ 이름: 'gas-order', 만든때: 지금, 파일들: ['Code.js'],
    회차: [{ 때: 지금, 끝, 눈들: [] }], 지적: [{ 번호: 1, 제목: '주문이 두 번 들어간다', 곳: 'Code.js:1', 판정: '이번에깨짐', 얼마나: '가끔', 상태: '열림' }] })); };
  기록(f.git(['rev-parse', 'HEAD']).trim());
  await assert.rejects(f.도구.검수반영(입력), /주문이 두 번 들어간다[\s\S]*검수\.mjs 깨보기 gas-order/);
  assert.equal(f.calls.length, 0);
  // 그 뒤 파일을 고쳤으면 막지 않는다. 깨보기를 다시 쳤는지까지 배포 도구가 따지지는 않는다
  고친뒤(f);
  const r = await f.도구.검수반영({ ...입력, 검수없이: '글자만 고침' });
  assert.equal(r.통과, true);
  assert.equal(r.검수줄, '깨보기 gas-order 닫지 않고 나감. 글자만 고침', '닫지 않은 검수가 있으면 그 이름을 커밋 글에 남긴다');
});

test('Apps Script: ID 누락·후보 변경·rootDir 탈출은 원격 호출 전에 차단한다', async t => {
  const f = await 시나리오(t);
  await assert.rejects(f.도구.검수반영({ ...f.args, deployment: undefined }), /--deployment/);
  fs.writeFileSync(path.join(f.root, 'Code.js'), '검수 뒤 바뀜\n');
  await assert.rejects(f.도구.검수반영(f.args), /후보와 현재/);
  fs.writeFileSync(path.join(f.root, '.clasp.json'), '{"scriptId":"fixture-script","rootDir":".."}');
  await assert.rejects(f.도구.검수반영(f.args), /rootDir/);
  assert.equal(f.calls.length, 0);
});

test('Apps Script: 검수한 파일과 origin 내용·모드가 다르면 원격 호출 전에 차단한다', async t => {
  const f = await 시나리오(t);
  const old = fs.readFileSync(path.join(f.root, 'Code.js'));
  fs.writeFileSync(path.join(f.root, 'Code.js'), 'origin의 다른 내용\n');
  f.git(['add', 'Code.js']); f.git(['commit', '-qm', 'origin change']); f.git(['update-ref', 'refs/remotes/origin/master', 'HEAD']);
  fs.writeFileSync(path.join(f.root, 'Code.js'), old);
  await assert.rejects(f.도구.검수반영(f.args), /origin\/master와 다르다/);
  f.git(['add', 'Code.js']); f.git(['commit', '-qm', 'restore']); f.git(['update-ref', 'refs/remotes/origin/master', 'HEAD']);
  f.git(['update-index', '--chmod=+x', 'Code.js']);
  await assert.rejects(f.도구.검수반영(f.args), /파일 모드/);
  assert.equal(f.calls.length, 0);
});

// 2026-10-24 다섯 가지 ⑤: 검수 뒤 고친 diff만 다시 본 사슬의 끝 후보 = 지금 배포 파일이면 반영한다
const 고친뒤 = f => {
  fs.writeFileSync(path.join(f.root, 'Code.js'), 'function doGet() { return "fixed"; }\n');
  f.git(['add', 'Code.js']); f.git(['commit', '-qm', 'fix']); f.git(['update-ref', 'refs/remotes/origin/master', 'HEAD']);
  return 실제.후보쓰기(path.join(path.dirname(f.root), 'candidate-2'), 실제.배포후보읽기(f.root));
};
test('Apps Script: 검수 뒤 고친 diff만 다시 본 사슬이면 끝 후보로 반영한다', async t => {
  const f = await 시나리오(t);
  const 새후보 = 고친뒤(f);
  await assert.rejects(f.도구.검수반영(f.args), /후보와 현재 배포 파일·설정이 다르다 — 바뀐 부분만 다시 검수한다: .*다시 <새 이름> --앞 review/);
  assert.equal(f.calls.length, 0, '처음 검수 증거만으로는 원격을 부르지 않는다');
  const 다시 = await 다시증거({ 앞: f.검수, 저장소: f.root, 배포후보: 새후보, 폴더: path.join(path.dirname(f.root), 'review-2') });
  const 글 = fs.readFileSync(path.join(다시, '묶음-A.txt'), 'utf8');
  assert.match(글, /배포 후보 Code\.js/); assert.match(글, /\+function doGet\(\) \{ return "fixed"; \}/);
  const r = await f.도구.검수반영({ ...f.args, 검수: 다시 });
  assert.equal(r.통과, true); assert.deepEqual(r.사슬, ['review', 'review-2']);
  assert.ok(f.calls.some(x => x.args.includes('deploy')));
});

test('Apps Script: 다시 검수 사슬이 끊기거나 끝 후보 뒤에 바뀌면 원격 호출 전에 막는다', async t => {
  const f = await 시나리오(t);
  const 새후보 = 고친뒤(f), 뿌리 = path.dirname(f.root);
  const 다시 = await 다시증거({ 앞: f.검수, 저장소: f.root, 배포후보: 새후보, 폴더: path.join(뿌리, 'review-2') });
  // 고친 판을 처음부터 검수한 다른 묶음을 앞으로 대면 해시가 이어지지 않는다
  const 남 = await 검수증거({ 저장소: f.root, 바탕: f.git(['rev-list', '--max-parents=0', 'HEAD']).trim(), 배포후보: 새후보, 폴더: path.join(뿌리, 'review-other') });
  const 목록파일 = path.join(다시, '묶음.json'), 목록 = JSON.parse(fs.readFileSync(목록파일, 'utf8'));
  fs.writeFileSync(목록파일, JSON.stringify({ ...목록, 앞: { 이름: 'review-other', 폴더: 남 } }));
  await assert.rejects(f.도구.검수반영({ ...f.args, 검수: 다시 }), /review-2: 앞 review-other의 검수한 후보와 해시로 이어지지 않는다/);
  fs.writeFileSync(목록파일, JSON.stringify(목록));
  // 사슬 끝 후보 뒤에 다시 고치면 막는다
  fs.writeFileSync(path.join(f.root, 'Code.js'), 'function doGet() { return "again"; }\n');
  f.git(['add', 'Code.js']); f.git(['commit', '-qm', 'again']); f.git(['update-ref', 'refs/remotes/origin/master', 'HEAD']);
  await assert.rejects(f.도구.검수반영({ ...f.args, 검수: 다시 }), /검수 뒤 파일 변경: Code\.js|후보와 현재 배포 파일/);
  assert.equal(f.calls.length, 0);
});

// 2026-11-12 합침 고리: 검수 뒤 남의 커밋만 사슬의 소스 파일에 합쳐진 판은 검수자를 다시 부르지 않고 다시 --합침만으로 잇고 반영한다.
// 라이브로 나가는 Apps Script 후보 바이트가 바뀐 판은 합침만으로 잇지 않는다(Fable 설계 검토 P1 — 그 바이트는 검수자가 읽어야 한다)
test('Apps Script: 남의 커밋이 사슬의 소스만 바꾼 판은 다시 --합침만(검수자 없음)으로 잇고 반영한다 — 후보 바이트가 바뀌거나 손 고침이 섞이면 거절한다', async t => {
  const 줄 = (바꿈 = {}) => Array.from({ length: 12 }, (_, i) => 바꿈[i] ?? `const v${i} = ${i};`).join('\n') + '\n';
  const f = await 시나리오(t, { 코드: `function doGet() { return "ok"; }\n${줄()}` });
  const 뿌리 = path.dirname(f.root), 코드 = path.join(f.root, 'Code.js'), 메모 = path.join(f.root, 'notes.md');
  const 도구 = await import(require('node:url').pathToFileURL(path.resolve(__dirname, '../tools/검수묶음.mjs')));
  const 올림 = (표, 말) => { for (const [p, v] of Object.entries(표)) fs.writeFileSync(path.join(f.root, p), v); f.git(['add', '-A']); f.git(['commit', '-qm', 말]); f.git(['update-ref', 'refs/remotes/origin/master', 'HEAD']); };
  const 메모판 = (바꿈 = {}) => Array.from({ length: 12 }, (_, i) => 바꿈[i] ?? `- 메모 ${i}`).join('\n') + '\n';
  // 이 세션 고침(검수 받음): Code.js 2번째 줄과 메모 — 올리고 다시 검수
  올림({ 'Code.js': `function doGet() { return "ok"; }\n${줄({ 2: 'const v2 = "이 세션";' })}`, 'notes.md': 메모판({ 1: '- 이 세션 메모' }) }, '이 세션 고침');
  const 다시 = await 다시증거({ 앞: f.검수, 저장소: f.root, 배포후보: 실제.후보쓰기(path.join(뿌리, 'candidate-2'), 실제.배포후보읽기(f.root)), 폴더: path.join(뿌리, 'review-2') });
  // 남의 커밋: 메모의 다른 줄만 — Code.js · 후보는 그대로다. 그대로는 사슬의 소스 바이트가 달라 막힌다
  올림({ 'notes.md': 메모판({ 1: '- 이 세션 메모', 9: '- 남의 메모' }) }, '남의 고침');
  await assert.rejects(f.도구.검수반영({ ...f.args, 검수: 다시 }), /검수 뒤 파일 변경: notes\.md.*--앞 review-2/);
  const 합 = await 도구.다시하기({ 이름: 'review-3', 폴더: path.join(뿌리, 'review-3'), 앞: 다시, 저장소: f.root, 합침만: true });
  assert.deepEqual(합.목록.검수자들, []); assert.equal(합.목록.합침.모양, '앞 판 그대로');
  assert.deepEqual(합.목록.바뀐경로, { 소스: ['notes.md'], 후보: [] });
  assert.equal(fs.readdirSync(합.폴더).some(n => /^(?:GPT|아르곤|Claude|Fable)-|^묶음-/.test(n)), false, '검수자를 부르지 않았다');
  const r = await f.도구.검수반영({ ...f.args, 검수: 합.폴더 });
  assert.equal(r.통과, true); assert.deepEqual(r.사슬, ['review', 'review-2', 'review-3']);
  assert.ok(f.calls.some(x => x.args.includes('deploy')));
  // 손 고침 한 줄: 메모를 작업본에서 고치면 합침만이 거절한다
  fs.writeFileSync(메모, 메모판({ 1: '- 이 세션 메모', 9: '- 남의 메모', 5: '- 몰래' }));
  await assert.rejects(도구.다시하기({ 이름: 'review-4', 폴더: path.join(뿌리, 'review-4'), 앞: 합.폴더, 저장소: f.root, 합침만: true }),
    /합침만으로 잇지 못한다 — 지금 판이 origin 판과 다르다\(손 고침[^)]*\): notes\.md/);
  fs.writeFileSync(메모, 메모판({ 1: '- 이 세션 메모', 9: '- 남의 메모' }));
  // 남의 커밋이 Code.js(라이브 후보)를 바꾸면 깨끗한 합침이어도 합침만으로 잇지 않는다
  올림({ 'Code.js': `function doGet() { return "ok"; }\n${줄({ 2: 'const v2 = "이 세션";', 10: 'const v10 = "남";' })}` }, '남의 Code.js 고침');
  const 후보5 = 실제.후보쓰기(path.join(뿌리, 'candidate-5'), 실제.배포후보읽기(f.root));
  await assert.rejects(도구.다시하기({ 이름: 'review-5', 폴더: path.join(뿌리, 'review-5'), 앞: 합.폴더, 저장소: f.root, 합침만: true, 배포후보: 후보5 }),
    /배포 후보\(apps-script\) 바이트가 바뀐 판은 합침만으로 잇지 않는다/);
  // 후보를 새로 짓지 않고(앞 고리 후보 그대로) 합침만을 해도 — 확인은 지나도 배포 도구가 후보 불일치로 막을 헛고리라 먼저 거절한다(Fable 다시 검토 P3)
  await assert.rejects(도구.다시하기({ 이름: 'review-6', 폴더: path.join(뿌리, 'review-6'), 앞: 합.폴더, 저장소: f.root, 합침만: true }),
    /배포 후보\(apps-script\)를 짓는 파일\(Code\.js\)이 바뀌었는데 후보는 앞 고리 그대로다/);
  assert.equal(fs.existsSync(path.join(뿌리, 'review-6')), false);
  await assert.rejects(f.도구.검수반영({ ...f.args, 검수: 합.폴더 }), /검수 뒤 파일 변경: Code\.js|후보와 현재 배포 파일/);
});

test('Apps Script: 무관한 HEAD 변화는 검수와 후보 일치를 깨지 않는다', async t => {
  const f = await 시나리오(t);
  fs.writeFileSync(path.join(f.root, 'unrelated.txt'), '다른 작업\n');
  f.git(['add', 'unrelated.txt']); f.git(['commit', '-qm', 'unrelated']); f.git(['update-ref', 'refs/remotes/origin/master', 'HEAD']);
  assert.equal((await f.도구.검수반영(f.args)).통과, true);
});

test('Apps Script: allowlist 아래 연결 폴더로 밖의 파일을 읽지 않는다', async t => {
  const f = await 시나리오(t);
  const outside = path.join(path.dirname(f.root), 'outside');
  fs.mkdirSync(outside); fs.writeFileSync(path.join(outside, 'hidden.js'), 'outside\n');
  fs.symlinkSync(outside, path.join(f.root, 'nested'), 'junction');
  fs.appendFileSync(path.join(f.root, '.claspignore'), '!nested/hidden.js\n');
  assert.throws(() => f.도구.배포후보읽기(f.root), /연결 폴더/);
  assert.equal(f.calls.length, 0);
});

test('Apps Script: nested .gs도 배포 표면 검사 범위에 포함한다', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-reviewed-surface-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'nested'));
  fs.writeFileSync(path.join(root, '.claspignore'), '**/*\n!appsscript.json\n!nested/Code.gs\n');
  fs.writeFileSync(path.join(root, 'appsscript.json'), '{}');
  fs.writeFileSync(path.join(root, 'nested', 'Code.gs'), 'function doGet() { sheet.deleteRow(1); }');
  assert.match(실제.checkCode(root).join('\n'), /nested\/Code\.gs.*파괴적 연산/);
});

test('Apps Script: 사후 ID 버전 불일치는 완료라고 하지 않는다', async t => {
  const f = await 시나리오(t, { 사후불일치: true });
  await assert.rejects(f.도구.검수반영(f.args), /갱신 후.*확인하지 못했다.*deployment 갱신/);
});
