'use strict';
// 일꾼시험 — 서버를 부르지 않는 부분만 본다: 쓸 수 있나의 판단과 ssh 응답 읽기(11-26).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const 일꾼 = require('../tools/일꾼시험.js');

function 가짜저장소(t, url) {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-일꾼시험-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q', '-b', 'master'], { cwd: 폴더 });
  execFileSync('git', ['remote', 'add', 'origin', url], { cwd: 폴더 });
  return 폴더;
}

test('PC 시험은 끝난 주인의 하루 지난 사본만 회수하고 활성 사본, 교체된 경로와 원본은 보존한다', (t) => {
  const root = fs.realpathSync(가짜저장소(t, 'https://example.invalid/lease.git'));
  const tmp = path.join(root, '.tmp');
  const 앞판 = execFileSync(process.execPath, ['-e', `
    const { PC사본빌리기 } = require(process.argv[1]);
    console.log(JSON.stringify(Array.from({length: 4}, () => PC사본빌리기(process.argv[2]).사본)));`,
    require.resolve('../tools/일꾼시험.js'), root], { encoding: 'utf8' });
  const [오래, 최근, 바꾼것, 연결] = JSON.parse(앞판);
  const 활성 = 일꾼.PC사본빌리기(root);
  const 원본 = path.join(root, '보존');
  fs.mkdirSync(원본);
  fs.writeFileSync(path.join(원본, 'a'), '원본');
  fs.rmdirSync(연결);
  fs.symlinkSync(원본, 연결, 'junction');
  fs.renameSync(바꾼것, 바꾼것 + '-옮김');
  fs.mkdirSync(바꾼것);
  const 표없음 = path.join(tmp, 'worker-pc-Abc123');
  fs.mkdirSync(표없음);
  const 전날 = new Date(Date.now() - 25 * 60 * 60e3);
  for (const p of [오래, 바꾼것, 연결, 활성.사본]) fs.utimesSync(p + '.owner.json', 전날, 전날);
  const 다음 = 일꾼.PC사본빌리기(root);
  assert.ok(!fs.existsSync(오래) && !fs.existsSync(오래 + '.owner.json'));
  for (const p of [최근, 바꾼것, 활성.사본, 연결, 표없음]) assert.ok(fs.existsSync(p), p);
  assert.equal(fs.readFileSync(path.join(원본, 'a'), 'utf8'), '원본');
  for (const 실행 of [활성, 다음]) {
    실행.반납();
    assert.ok(!fs.existsSync(실행.사본) && !fs.existsSync(실행.사본 + '.owner.json'));
  }
});

test('PC 커밋 시험은 임시 사본을 못 지워도 얻은 결과와 원래 오류를 그대로 내고 경고만 남긴다', (t) => {
  const root = fs.realpathSync(가짜저장소(t, 'https://example.invalid/release.git'));
  const 쓰기 = (이름, 글) => {
    fs.mkdirSync(path.dirname(path.join(root, 이름)), { recursive: true });
    fs.writeFileSync(path.join(root, 이름), 글);
  };
  쓰기('tools/lib/일꾼자리희소.txt', '/*\n');
  쓰기('tools/관련시험.js', "exports.돌리기 = ({시험}) => { if (시험[0] === '깨짐') throw Error('시험 실행기 오류'); return {통과함: true, 시험}; };\n");
  const g = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', stdio: 'pipe', windowsHide: true }).trim();
  g('add', '-A');
  g('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture');
  const 머리 = g('rev-parse', 'HEAD');
  const 원래지우기 = fs.rmSync, 원래경고 = process.stderr.write;
  const 경고 = [];
  // Windows에서 백신이나 색인기가 사본을 잡고 있을 때처럼 반납의 지우기만 EBUSY로 실패시킨다.
  fs.rmSync = function (p, ...나머지) {
    if (/[\\/]worker-pc-[a-zA-Z0-9]{6}$/.test(String(p))) throw Object.assign(Error('resource busy or locked'), { code: 'EBUSY' });
    return 원래지우기.call(this, p, ...나머지);
  };
  process.stderr.write = function (s, ...나머지) {
    if (String(s).startsWith('[일꾼] 경고: PC 시험 임시 사본')) { 경고.push(String(s)); return true; }
    return 원래경고.call(this, s, ...나머지);
  };
  try {
    assert.deepEqual(일꾼.PC커밋시험(root, 머리, ['tests/a.test.js']), { 통과함: true, 시험: ['tests/a.test.js'] });
    assert.throws(() => 일꾼.PC커밋시험(root, 머리, ['깨짐']), (e) => /^PC 시험 실행 실패 — /.test(e.message) && e.code === undefined);
  } finally {
    fs.rmSync = 원래지우기;
    process.stderr.write = 원래경고;
  }
  assert.equal(경고.length, 2);
  for (const 줄 of 경고) assert.match(줄, /^\[일꾼\] 경고: PC 시험 임시 사본을 치우지 못했다 \(.+worker-pc-\w{6}\) — EBUSY\n$/);
  const 남은 = fs.readdirSync(path.join(root, '.tmp')).filter((이름) => /^worker-pc-[a-zA-Z0-9]{6}$/.test(이름));
  assert.equal(남은.length, 2);
  for (const 이름 of 남은) assert.ok(fs.existsSync(path.join(root, '.tmp', 이름 + '.owner.json')), '소유 표식이 남아 하루 뒤 다음 실행이 회수한다');
});

test('일꾼 자리 희소 규칙은 tests 밖 시험이 여는 회사 PULSE 그림, 맞춤도구 그림, 브랜드킷 SVG를 실제 희소 checkout에서 남긴다', (t) => {
  // gitignore식 check-ignore는 부모 폴더 제외를 먼저 따르므로, 자리와 같은 sparse-checkout --no-cone으로 확인한다.
  const 원본 = path.join(__dirname, '..');
  const 추적 = (무늬) => execFileSync('git', ['-C', 원본, 'ls-files', '-z', '--', 무늬], { encoding: 'utf8', windowsHide: true }).split('\0').filter(Boolean);
  const 회사그림 = 'docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/assets/request/';
  const 남길것 = [
    `${회사그림}model-scene-f02.webp`,
    추적(`${회사그림}sheet-dodam-*.webp`)[0],
    추적('docs/마케팅/맞춤도구/assets/*.webp')[0],
    'docs/홍보물/마케팅실행_20260909/브랜드킷/SYNK-Paper-정밀.svg',
  ];
  for (const p of 남길것) assert.ok(p && 추적(p).length === 1, `저장소가 추적하는 파일이어야 한다: ${p}`);
  const 뺄것 = ['docs/마케팅/온라인마케팅지도/engagement/다른곳/x.webp', 'docs/홍보물/마케팅실행_20260909/브랜드킷/배치용/x.svg', '영상/x.mp4'];
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-worker-sparse-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const git = (args, input) => execFileSync('git', ['-C', 폴더, ...args], { encoding: 'utf8', input, stdio: 'pipe', windowsHide: true });
  git(['init', '-q']);
  for (const p of [...남길것, ...뺄것]) {
    fs.mkdirSync(path.dirname(path.join(폴더, p)), { recursive: true });
    fs.writeFileSync(path.join(폴더, p), p);
  }
  git(['add', '-f', '.']);
  git(['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture']);
  const 규칙 = fs.readFileSync(path.join(원본, 'tools/lib/일꾼자리희소.txt'), 'utf8').replace(/\r\n/g, '\n');
  git(['sparse-checkout', 'set', '--no-cone', '--stdin'], 규칙);
  for (const p of 남길것) assert.ok(fs.existsSync(path.join(폴더, p)), `희소 규칙이 남겨야 한다: ${p}`);
  for (const p of 뺄것) assert.ok(!fs.existsSync(path.join(폴더, p)), `희소 규칙이 빼야 한다: ${p}`);
});

test('꾸러미 올리기는 git과 시험이 없을 때 두 시간이 지난 tmp_pack 일반 파일만 치운다', (t) => {
  const 홈 = 가짜저장소(t, 'https://example.invalid/worker.git');
  const GNU도구 = spawnSync('git', ['-c', 'alias.worker-shell=!sh -s', 'worker-shell'], {
    cwd: 홈, input: 'for cmd in find df date; do "$cmd" --version | grep -q GNU || exit 1; done\n',
  });
  if (GNU도구.status !== 0) return t.skip('일꾼 올리기 셸에는 GNU find, df, date가 필요하다');
  const 저장소 = path.join(홈, 'repo');
  execFileSync('git', ['init', '-q', 저장소]);
  const 묶음 = path.join(저장소, '.git', 'objects', 'pack');
  fs.mkdirSync(path.join(홈, 'jobs'));
  fs.mkdirSync(path.join(홈, 'slot'));
  const 과거 = new Date(Date.now() - 121 * 60_000);
  const 최근 = new Date(Date.now() - 119 * 60_000);
  const 임시 = path.join(묶음, 'tmp_pack_old');
  const 신생 = path.join(묶음, 'tmp_pack_new');
  const 정식 = path.join(묶음, 'pack-keep.pack');
  const 하위 = path.join(묶음, 'tmp_pack_dir');
  fs.mkdirSync(하위);
  const 안쪽 = path.join(하위, 'tmp_pack_nested');
  for (const f of [임시, 신생, 정식, 안쪽]) {
    fs.writeFileSync(f, '유지할 내용');
    fs.utimesSync(f, 과거, f === 신생 ? 최근 : 과거);
  }
  fs.utimesSync(하위, 과거, 과거);
  const 작업 = '1700000000000-1-aaaaaa';
  const 도구폴더 = path.join(홈, 'bin');
  fs.mkdirSync(도구폴더);
  fs.writeFileSync(path.join(도구폴더, 'ps'), '#!/bin/sh\nprintf "%s\\n" "$WORKER_TEST_PROCESSES"\nexit "$PS_STATUS"\n', { mode: 0o755 });
  // git의 셸에서 운영 명령을 그대로 돈다. flock과 ps의 응답만 바꾼다.
  const 올리기 = (목록, 잠금 = 0, 조회상태 = 0, 실제공유잠금 = false, 임대미지원 = process.platform !== 'linux') => {
    const 입력 = `export HOME="$PWD"
export PATH="$HOME/bin:$PATH"
${실제공유잠금 ? 'exec 5>>"$HOME/slot/.maintenance.lock"; flock -s 5 || exit 1' : `flock() { [ "$2" != "${잠금}" ]; }`}
${임대미지원 ? 'python3() { return 1; }' : ''}
printf 'bundle' | (${일꾼.올리기명령(작업)})
`;
    const p = spawnSync('git', ['-c', 'alias.worker-shell=!sh -s', 'worker-shell'], {
      cwd: 홈, input: 입력, encoding: 'utf8', env: { ...process.env, WORKER_TEST_PROCESSES: 목록, PS_STATUS: String(조회상태) },
    });
    assert.equal(p.status, 0, p.stderr);
    assert.match(p.stdout, /^@@free-bytes \d+$/m);
    assert.equal(fs.readFileSync(path.join(홈, 'jobs', 작업 + '.bundle'), 'utf8'), 'bundle');
  };
  for (const 상태 of [['S sshd sshd', 6], ['S sshd sshd', 7], ['S git git fetch'], ['D git-pack-object git-pack-objects'],
    ['T git git gc'], ['Sl node node --test a.js'], ['Sl node-MainThread node tests/direct.test.cjs'], ['Sl node-MainThread node --test a.js'], ['Sl MainThread /usr/local/bin/node --test a.js'], ['R node node tools/lib/관련시험몰이.cjs'], ['', 0, 2]]) {
    올리기(...상태);
    assert.ok(fs.existsSync(임시), '잠긴 자리, 실행 중인 git이나 시험, 확인 오류면 오래된 파일도 남긴다');
  }
  if (process.platform === 'linux') {
    올리기('S sshd sshd', 0, 0, true);
    assert.ok(fs.existsSync(임시), '준비나 시험이 공유 잠금을 쥔 동안에는 ps에 git이 아직 없어도 보존한다');
  }
  const 지난꾸러미 = path.join(홈, 'jobs', '1699999999999-2-bbbbbb.bundle');
  const 지난참조 = 'refs/synk-worker/1699999999999-2-bbbbbb';
  const 객체 = execFileSync('git', ['-C', 저장소, 'hash-object', '-w', '--stdin'], { input: '이전 작업', encoding: 'utf8' }).trim();
  execFileSync('git', ['-C', 저장소, 'update-ref', 지난참조, 객체]);
  fs.writeFileSync(지난꾸러미, '이전 작업');
  fs.utimesSync(지난꾸러미, 과거, 과거);
  올리기('S sshd sshd', 0, 0, false, true);
  assert.ok(fs.existsSync(임시) && !fs.existsSync(지난꾸러미), '임대가 없어도 유휴 상태면 이전 작업의 꾸러미는 정리한다');
  assert.equal(spawnSync('git', ['-C', 저장소, 'show-ref', '--verify', '--quiet', 지난참조]).status, 1);
  올리기('Z git [git] <defunct>\nS sshd sshd');
  assert.equal(fs.existsSync(임시), process.platform !== 'linux', '리눅스는 오래된 파일을 지우고 임대를 쓸 수 없는 호스트는 보존한다');
  for (const f of [신생, 정식, 하위, 안쪽]) assert.ok(fs.existsSync(f), f);
  if (process.platform === 'linux') {
    // 디스크가 가득 차 팩 폴더 안의 보관 이름만 남았어도 다음 올리기가 정리 도구를 불러 원래 이름으로 되돌린다(GA2).
    fs.unlinkSync(신생);
    const 보관 = path.join(묶음, '.synk-worker-pack-full-tmp_pack_full');
    fs.writeFileSync(보관, '가득 찬 디스크에서 옮긴 팩');
    올리기('S sshd sshd');
    assert.equal(fs.readFileSync(path.join(묶음, 'tmp_pack_full'), 'utf8'), '가득 찬 디스크에서 옮긴 팩');
    assert.ok(!fs.existsSync(보관), '팩 폴더 안의 보관 이름을 남기지 않는다');
  }
  const 시험셸 = fs.readFileSync(path.join(__dirname, '../tools/일꾼/시험.sh'), 'utf8').replace(/\r\n/g, '\n');
  const 대기만료 = spawnSync('git', ['-c', 'alias.worker-bash=!bash -s', 'worker-bash'], {
    cwd: 홈, input: 'export HOME="$PWD"\nflock() { return 1; }\n' + 시험셸,
    env: { ...process.env, JOB: 작업 }, encoding: 'utf8',
  });
  assert.equal(대기만료.status, 0, 대기만료.stderr);
  assert.match(대기만료.stdout, /^@@결과 204$/m);
  assert.ok(!fs.existsSync(path.join(홈, 'jobs', 작업 + '.bundle')), '공유 잠금을 얻지 못한 작업도 자기 꾸러미를 반납한다');
});

test('꾸러미 올리기 명령은 Windows ssh가 자르는 8KB보다 짧고, 압축해 넣은 정리 도구를 풀면 임시묶음.py와 바이트까지 같다', () => {
  // 이 명령은 ssh의 인자로 간다. Windows ssh는 원격 명령을 약 8,192바이트에서 잘라 bash -c가 「unexpected EOF」로 깨진다(12-03 실측).
  const 명령 = 일꾼.올리기명령('1234567890123-1-abcdef');
  const 길이 = Buffer.byteLength(명령, 'utf8');
  assert.ok(길이 < 8000, `올리기 명령이 ${길이}바이트다(UTF-8) — 8,000 아래여야 Windows ssh가 자르지 않는다`);
  const 넣음 = /python3 -c 'import base64,zlib;exec\(zlib\.decompress\(base64\.b64decode\("([A-Za-z0-9+\/=]+)"\)\)\)' "\$HOME\/repo\/\.git" "\$idle" /.exec(명령);
  assert.ok(넣음, '정리 도구를 압축해 넣고 지금처럼 저장소와 유휴 확인을 인자로 준다');
  assert.equal(명령.split('python3 ').length, 2, '정리 도구는 한 번만 부른다');
  const 원문 = fs.readFileSync(path.join(__dirname, '../tools/일꾼/임시묶음.py'), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(zlib.inflateSync(Buffer.from(넣음[1], 'base64')).equals(Buffer.from(원문, 'utf8')), '풀어 낸 코드가 임시묶음.py(줄끝 \\n)와 다르다');
});

test('임시 팩 정리는 실제 git fetch와 경합하거나 다른 프로세스가 연 파일을 보존한다', {
  skip: process.platform !== 'linux' && 'Linux 커널의 파일 임대가 필요하다',
}, () => {
  const r = spawnSync('python3', ['-B', path.join(__dirname, 'fixtures/worker-pack-race.py')], {
    encoding: 'utf8', timeout: 30000, windowsHide: true,
  });
  assert.equal(r.status, 0, r.error?.message || r.stderr);
});

test('올리기 응답은 여유가 5GB 미만이면 성공과 실패 모두에 한 줄 경고한다', () => {
  const 보관 = '[일꾼] 임시 팩 복구 대기. 원래 이름 사용 중, 보관 위치 /tmp/fixture';
  const 경고들 = [];
  assert.equal(일꾼.올리기응답({ status: 0, stderr: '기타 출력\n' + 보관 }, (s) => 경고들.push(s)), null);
  assert.deepEqual(경고들, [보관]);
  const 긴보관 = 보관 + 'x'.repeat(180);
  const 실패경고 = [];
  const 실패 = 일꾼.올리기응답({ status: 1, stderr: 긴보관 + '\ndisk full' }, (s) => 실패경고.push(s));
  assert.equal(실패.못씀, '꾸러미를 못 올렸다 — disk full');
  assert.deepEqual(실패경고, [긴보관]);
  for (const status of [0, 1]) {
    for (const [출력, 줄수] of [['@@free-bytes 0', 1], ['@@free-bytes 4999999999', 1], ['@@free-bytes 5000000000', 0], ['', 0]]) {
      const 줄 = [];
      const r = 일꾼.올리기응답({ status, stdout: Buffer.from(출력 + '\n'), stderr: 'disk full' }, (s) => 줄.push(s));
      assert.equal(줄.length, 줄수);
      if (줄수) assert.match(줄[0], /^\[일꾼\] 경고: [^\r\n]*5GB 미만[^\r\n]*$/);
      if (status) assert.match(r.못씀, /disk full/);
      else assert.equal(r, null);
    }
  }
});

test('자리마다 시험 커밋의 희소 규칙을 적용하고 지운 자리만 같은 규칙으로 복구한다', (t) => {
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-worker-slot-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const repo = path.join(폴더, 'repo');
  fs.mkdirSync(repo);
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', windowsHide: true }).trim();
  const 커밋 = () => {
    git('add', '-f', '.');
    git('-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'fixture');
    return git('rev-parse', 'HEAD');
  };
  git('init', '-q');
  fs.mkdirSync(path.join(repo, 'tools/lib'), { recursive: true });
  for (const 이름 of ['자료.png', '필요.png']) fs.writeFileSync(path.join(repo, 이름), 이름);
  const 옛판 = 커밋();
  const 규칙경로 = 'tools/lib/일꾼자리희소.txt';
  const 기본규칙 = '/*\n!*.png\n';
  fs.writeFileSync(path.join(repo, 규칙경로), 기본규칙 + '/필요.png\n');
  const 새판 = 커밋();
  const 함수 = fs.readFileSync(path.join(__dirname, '../tools/일꾼/자리.sh'), 'utf8').replace(/\r\n/g, '\n');
  const 셸 = (입력, 환경) => spawnSync('git', ['-c', 'alias.worker-bash=!bash -s', 'worker-bash'], {
    cwd: repo, input: 'cd .. || exit 1\n' + 입력, encoding: 'utf8', windowsHide: true,
    env: { ...process.env, ...환경 },
  });
  const 실행 = (rev, slot, 상태 = 0) => {
    const p = 셸(함수 + '\n자리맞추기 "$PWD/repo" "$PWD/$SLOT" "$REV"\n',
      { REV: rev, SLOT: slot, LEGACY_SPARSE_B64: Buffer.from(기본규칙).toString('base64') });
    assert.equal(p.status, 상태, p.stderr);
  };
  const 있다 = (이름) => fs.existsSync(path.join(폴더, '0', 이름));
  실행(옛판, '0');
  assert.ok(!있다('필요.png') && !있다('자료.png'), '구판에도 전달한 희소 규칙을 쓴다');
  실행(새판, '0');
  assert.ok(있다('필요.png') && !있다('자료.png'), '커밋이 다시 포함한 파일을 꺼낸다');
  실행(새판, '1');
  for (const slot of ['0', '1']) fs.rmSync(path.join(폴더, slot), { recursive: true });
  실행(새판, '0');
  assert.ok(있다('필요.png') && !있다('자료.png'), '남은 등록을 복구해도 같은 규칙이다');
  assert.match(git('worktree', 'list', '--porcelain'), /worktree [^\n]+\/1\n/, '다른 자리의 등록은 남는다');
  실행(옛판, '0');
  assert.ok(!있다('필요.png') && !있다('자료.png'), '구판으로 돌아와도 큰 파일을 꺼내지 않는다');
  fs.renameSync(path.join(폴더, '0'), path.join(폴더, '2'));
  실행(새판, '2');
  assert.ok(fs.existsSync(path.join(폴더, '2', '필요.png')), '자리를 옮겨 뒤쪽 등록만 끊겼어도 복구한다');
  fs.mkdirSync(path.join(폴더, '0'));
  fs.copyFileSync(path.join(폴더, '2', '.git'), path.join(폴더, '0', '.git'));
  실행(옛판, '0', 1);
  fs.unlinkSync(path.join(폴더, '0', '.git'));
  fs.linkSync(path.join(폴더, '2', '.git'), path.join(폴더, '0', '.git'));
  실행(옛판, '0', 1);
  assert.equal(git('-C', path.join(폴더, '2'), 'rev-parse', 'HEAD'), 새판, '하드링크도 다른 자리의 HEAD를 바꾸지 못한다');
  실행(새판, '2');
  assert.ok(fs.existsSync(path.join(폴더, '2', '필요.png')), '아직 있는 자리의 등록은 빼앗지 않는다');

  const 준비 = fs.readFileSync(path.join(__dirname, '../tools/일꾼/준비.sh'), 'utf8').replace(/\r\n/g, '\n');
  const 읽기 = /# 4\).*?\n([\s\S]+?)\n# 시험\(시험\.sh\)/.exec(준비)?.[1];
  assert.ok(읽기);
  git('update-ref', 'refs/remotes/origin/master', 새판);
  const 실패 = 셸('set -euo pipefail\nexport HOME="$PWD"\n' +
    'git() { if [ "$3" = ls-tree ]; then return 42; fi; command git "$@"; }\n' + 읽기 + '\n');
  assert.equal(실패.status, 42, 실패.stderr);
  assert.doesNotMatch(실패.stderr, /도우미가 없어/, '트리 조회 오류를 구판으로 처리하지 않는다');
  fs.unlinkSync(path.join(repo, 규칙경로));
  fs.mkdirSync(path.join(repo, '.github/workflows'), { recursive: true });
  fs.writeFileSync(path.join(repo, '.github/workflows/wide-tests.yml'), '  sparse-checkout: |\n    /*\n    !*.png\n');
  const 구판 = 커밋();
  git('update-ref', 'refs/remotes/origin/master', 구판);
  fs.mkdirSync(path.join(폴더, 'slot'));
  const 자리설치 = /# 4\).*?\n([\s\S]+?)\n# 5\)/.exec(준비)?.[1];
  assert.ok(자리설치);
  const 구판준비 = (상태 = 0, 목록 = 'S bash bash') => {
    const r = 셸('set -euo pipefail\nexport HOME="$PWD"\n' +
      'flock() { :; }\nps() { printf "%s\\n" "$TASKS"; }\n' + 자리설치 + '\n', { TASKS: 목록 });
    assert.equal(r.status, 상태, r.stderr);
    return r.stderr;
  };
  const 자리0 = path.join(폴더, 'slot/0'), 자리1 = path.join(폴더, 'slot/1'), 자리2 = path.join(폴더, 'slot/2');
  for (const d of [자리0, 자리1]) git('worktree', 'add', '-q', '--no-checkout', '--detach', d, 구판);
  // 0번은 등록 직후, 1번은 자기 규칙만 쓰고 활성화하기 전에 끊겼다.
  const 기존규칙 = git('-C', 자리1, 'rev-parse', '--path-format=absolute', '--git-path', 'info/sparse-checkout');
  fs.mkdirSync(path.dirname(기존규칙), { recursive: true });
  fs.writeFileSync(기존규칙, '/*\n!/필요.png\n');
  const 끊긴잠금 = git('-C', 자리0, 'rev-parse', '--path-format=absolute', '--git-path', 'info/sparse-checkout.lock');
  fs.mkdirSync(path.dirname(끊긴잠금), { recursive: true });
  fs.writeFileSync(끊긴잠금, '중단된 쓰기');
  for (const 목록 of ['S bash bash', 'R git git sparse-checkout set']) {
    assert.match(구판준비(1, 목록), /자리 0 준비 실패.*Git 잠금 파일.*sparse-checkout\.lock/);
    assert.equal(fs.readFileSync(끊긴잠금, 'utf8'), '중단된 쓰기');
  }
  fs.unlinkSync(끊긴잠금); // 시험이 직접 만든 잠금을 풀어 평범한 재시도도 확인한다.
  구판준비();
  assert.equal(fs.readFileSync(기존규칙, 'utf8'), '/*\n!/필요.png\n');
  for (const n of ['0', '1', '2']) {
    assert.deepEqual(fs.readdirSync(path.join(폴더, 'slot', n)), ['.git'], '구판의 새 자리는 등록하고 꺼내지 않는다');
  }
  git('-C', 자리0, 'checkout', '-q', '-f', '--detach', 구판);
  assert.ok(fs.existsSync(path.join(자리0, '.github/workflows/wide-tests.yml')) && !fs.existsSync(path.join(자리0, '자료.png')), '중단됐던 자리에서 구판 CLI가 희소 checkout한다');
  git('-C', 자리0, 'sparse-checkout', 'add', '/필요.png');
  // 0번은 색인까지 있고 1번은 규칙만 활성화됐다. 두 자리의 잠금은 다음 자리 준비를 막지 않는다.
  const 준비된잠금 = [끊긴잠금, 기존규칙 + '.lock'];
  for (const lock of 준비된잠금) fs.writeFileSync(lock, '기존 Git 잠금');
  git('worktree', 'remove', '--force', 자리2);
  구판준비();
  assert.deepEqual(fs.readdirSync(자리2), ['.git'], '잠긴 자리를 지나 지운 다음 자리도 준비한다');
  for (const lock of 준비된잠금) assert.equal(fs.readFileSync(lock, 'utf8'), '기존 Git 잠금');
  assert.ok(fs.existsSync(path.join(자리0, '필요.png')), '이미 쓰던 자리는 구판 준비를 다시 해도 규칙을 보존한다');
  git('-C', 자리1, 'checkout', '-q', '-f', '--detach', 구판);
  assert.ok(fs.existsSync(path.join(자리1, '자료.png')) && !fs.existsSync(path.join(자리1, '필요.png')), '준비 중에 쓴 기존 규칙을 보존하고 활성화한다');
  fs.unlinkSync(path.join(자리2, '.git'));
  fs.mkdirSync(path.join(자리2, '.git'));
  assert.match(구판준비(1), /자리 2 준비 실패.*\.git이 작업본 등록 파일이 아니다/);
  fs.rmdirSync(path.join(자리2, '.git'));
  const 남의저장소 = path.join(폴더, 'foreign');
  git('clone', '-q', '--no-checkout', repo, 남의저장소);
  git('-C', 남의저장소, 'worktree', 'add', '-q', '--no-checkout', '--detach', 자리2, 'HEAD');
  assert.match(구판준비(1), /자리 2 준비 실패.*공용 저장소의 작업본 등록과 일치하지 않는다/);
  fs.unlinkSync(path.join(자리2, '.git'));
  fs.linkSync(path.join(자리1, '.git'), path.join(자리2, '.git'));
  assert.match(구판준비(1), /자리 2 준비 실패.*gitdir 역참조가 이 자리를 가리키지 않는다/);
  assert.ok(fs.existsSync(path.join(자리1, '자료.png')) && !fs.existsSync(path.join(자리1, '필요.png')), '다른 자리에 잘못 연결된 구판 등록은 손대지 않는다');
});

test('못쓰는까닭 — SYNK_일꾼=끔이거나 origin이 GitHub의 이 저장소가 아니면 쓰지 않는다(다른 호스트의 같은 이름도)', (t) => {
  const 옛 = process.env.SYNK_일꾼;
  t.after(() => { if (옛 === undefined) delete process.env.SYNK_일꾼; else process.env.SYNK_일꾼 = 옛; });
  const 남 = 가짜저장소(t, 'https://example.invalid/other.git');
  process.env.SYNK_일꾼 = '끔';
  assert.equal(일꾼.못쓰는까닭(남), 'SYNK_일꾼=끔');
  delete process.env.SYNK_일꾼;
  assert.match(일꾼.못쓰는까닭(남), /열쇠가 없다|GitHub의 이 저장소가 아니다/);
  for (const url of ['https://github.com/unmet23-lab/synk-appsscript.git', 'https://github.com/unmet23-lab/synk-appsscript', 'git@github.com:unmet23-lab/synk-appsscript.git',
    'ssh://git@github.com/unmet23-lab/synk-appsscript.git']) assert.equal(일꾼.우리저장소인가(url), true, url);
  for (const url of ['https://example.invalid/unmet23-lab/synk-appsscript.git', 'git@example.invalid:unmet23-lab/synk-appsscript.git',
    'https://github.com/someone/synk-appsscript.git', 'https://github.com/unmet23-lab/synk-appsscript-fork.git', 'C:/tmp/unmet23-lab/synk-appsscript.git', '']) assert.equal(일꾼.우리저장소인가(url), false, url);
});

test('응답읽기 — 「@@결과 N」 뒤는 장부 · TAP을 담은 gzip base64 한 줄과 끝 표 「@@끝」뿐이다 · 124만 시간 넘김 · SSH 실패 · 꼴이 다름 · 200번대는 되돌림', () => {
  const 자료 = (값) => zlib.gzipSync(Buffer.from(JSON.stringify(값))).toString('base64');
  const 장부 = '{"몰이판":1,"수":1}\n{"번호":0,"시작":true}\n{"번호":0,"종료":0,"신호":null}\n{"끝":true}\n';
  const taps = { 0: 'TAP version 13\nok 1 - a\n' };
  const 실 = 자료({ 장부, taps });
  const 판 = (stdout, 덧 = {}) => 일꾼.응답읽기({ stdout, stderr: '', status: 0, ...덧 }, 3);
  assert.deepEqual(판(`@@결과 0\n${실}\n@@끝\n`), { 몰이: { status: 0, signal: null }, 장부글: 장부, taps, 환경: null, 초: 3 }, '환경이 없으면 null(못 셈)');
  assert.deepEqual(판(`@@결과 0\n${자료({ 장부, taps, 환경: ['tests/a.test.js'] })}\n@@끝\n`).환경, ['tests/a.test.js']);
  assert.deepEqual(판(`@@결과 1\r\n${실}\r\n@@끝\r\n`).몰이, { status: 1, signal: null });
  assert.equal(판(`@@결과 0\n${자료({ 장부: null, taps: {} })}\n@@끝\n`).장부글, null, '장부가 없으면 null이다 — 몰이판정이 막는다');
  assert.deepEqual(판(`@@결과 124\n${실}\n@@끝\n`).몰이, { status: null, error: { code: 'ETIMEDOUT' } });
  assert.deepEqual(판(`@@결과 137\n${실}\n@@끝\n`).몰이, { status: 137, signal: null }, '137(SIGKILL)은 시간 넘김이 아니다 — 메모리 부족일 수 있어 몰이판정에 맡긴다');
  assert.match(판('@@결과 202\n@@끝\n', { stderr: '[일꾼] 꾸러미 받기 실패\n' }).되돌림, /준비 실패 202 — \[일꾼\] 꾸러미 받기 실패/);
  assert.match(판(`@@결과 0\n${실}\n@@끝\n`, { stderr: 'Connection reset', status: 255 }).되돌림, /끝까지 가지 않았다\(ssh 255\) — Connection reset/,
    '결과 줄이 있어도 SSH가 끊겼으면 되돌린다');
  assert.match(판('ok 1 - 가짜\n', { error: { code: 'ETIMEDOUT' }, status: null }).되돌림, /끝까지 가지 않았다\(ETIMEDOUT\)/);
  assert.match(판(`앞 기록 @@결과 0\n${실}\n@@끝\n`).되돌림, /결과 줄이 없다/, '줄 첫머리의 표만 읽는다');
  for (const [이름, 글] of [['끝 표 없음', `@@결과 0\n${실}\n`], ['자료 줄 없음', '@@결과 0\n@@끝\n'], ['끝 표 뒤에 덧붙은 줄', `@@결과 0\n${실}\n@@끝\n더\n`],
    ['자료 두 줄', `@@결과 0\n${실}\n${실}\n@@끝\n`]]) assert.match(판(글).되돌림, /자료 한 줄과 끝 표로 끝나지 않았다/, 이름);
  assert.match(판('@@결과 0\n!!!\n@@끝\n').되돌림, /자료를 읽지 못했다/);
  assert.match(판(`@@결과 0\n${Buffer.from(JSON.stringify({ 장부, taps })).toString('base64')}\n@@끝\n`).되돌림, /자료를 읽지 못했다/, '압축하지 않은 자료는 받지 않는다');
  for (const 값 of [{ 장부: 3, taps: {} }, { 장부 }, { 장부, taps: null }, null, { 장부, taps, 환경: 'tests/a.test.js' }, { 장부, taps, 환경: [1] }]) assert.match(판(`@@결과 0\n${자료(값)}\n@@끝\n`).되돌림, /꼴이 다르다/, JSON.stringify(값));
});

test('시험.sh 결과 싸기 — 장부 · TAP · 환경을 gzip해 응답읽기가 읽는 한 줄로 · 상한 없이 큰 판도 보낸다(일꾼몰이-8 GA3 · -9 GA1)', (t) => {
  // 시험.sh의 finish 안 node 글을 그대로 꺼내 돈다(서버를 부르지 않고 같은 코드를 본다)
  const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', '일꾼', '시험.sh'), 'utf8').replace(/\r\n/g, '\n');
  const m = /finish\(\) \{[\s\S]*?node -e '\n([\s\S]*?)\n    ' "\$jd" "\$ntests" "\$d"/.exec(글);
  assert.ok(m, 'finish의 node 글을 찾는다');
  const 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-일꾼싸기-'));
  t.after(() => fs.rmSync(폴더, { recursive: true, force: true }));
  const 자리 = '/home/runner/slot/1';
  const 장부 = '{"몰이판":1,"수":2}\n{"끝":true}\n';
  fs.writeFileSync(path.join(폴더, '장부.jsonl'), 장부);
  fs.writeFileSync(path.join(폴더, '0.tap'), `TAP version 13\nok 1 - a # ${자리}/tests/a.test.js\n`);
  fs.writeFileSync(path.join(폴더, '환경.json'), JSON.stringify(['tests/b.test.js']));
  const 싸기 = () => spawnSync(process.execPath, ['-e', m[1], 폴더, '2', 자리], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const p = 싸기();
  assert.equal(p.status, 0, p.stderr);
  const r = 일꾼.응답읽기({ stdout: `@@결과 0\n${p.stdout}@@끝\n`, stderr: '', status: 0 }, 1);
  assert.deepEqual(r, { 몰이: { status: 0, signal: null }, 장부글: 장부, taps: { 0: 'TAP version 13\nok 1 - a # tests/a.test.js\n' }, 환경: ['tests/b.test.js'], 초: 1 }, '서버 자리 경로는 지운다 · 없는 TAP(1번)은 빠진다');
  // 압축이 안 되는 큰 TAP도 버리지 않고 보낸다 — 서버에서 본 실패를 잃지 않게(일꾼몰이-9 GA1)
  const 큰글 = `TAP version 13
not ok 1 - 깨짐
# ${crypto.randomBytes(5 << 20).toString('base64')}
`;
  fs.writeFileSync(path.join(폴더, '1.tap'), 큰글);
  const 큰 = 싸기();
  assert.equal(큰.status, 0, 큰.stderr);
  assert.equal(일꾼.응답읽기({ stdout: `@@결과 1
${큰.stdout}@@끝
`, stderr: '', status: 0 }, 1).taps[1], 큰글);
});

test('시험.sh는 PC 전용 파일만 받으면 빈 자리에서 설치 없이 장부를 쓰고, 서버 시험이 있으면 설치한다', (t) => {
  const 홈 = 가짜저장소(t, 'https://example.invalid/worker.git');
  for (const 경로 of ['slot', 'jobs', '판/tools/lib', '판/tests']) fs.mkdirSync(path.join(홈, 경로), { recursive: true });
  fs.copyFileSync(require.resolve('../tools/lib/관련시험몰이.cjs'), path.join(홈, '판/tools/lib/관련시험몰이.cjs'));
  fs.writeFileSync(path.join(홈, '판/package-lock.json'), '{}');
  fs.writeFileSync(path.join(홈, '판/tests/pc.test.js'), 'throw Error("PC에서만 실행");');
  fs.writeFileSync(path.join(홈, '판/tests/server.test.js'), 'require("node:test")("서버 시험", () => require("../node_modules/환경.cjs"));');
  fs.writeFileSync(path.join(홈, '판/tools/관련시험.js'), 'exports.환경시험 = require("../node_modules/환경.cjs");');

  const 셸 = fs.readFileSync(path.join(__dirname, '..', 'tools', '일꾼', '시험.sh'), 'utf8').replace(/\r\n/g, '\n');
  function 실행(서버, PC) {
    const 준비 = `
export HOME="$PWD"
unset NODE_TEST_CONTEXT
JOB=검증 HEAD_SHA=abc CONC=1 LIMIT=60
TESTS_B64=${Buffer.from(서버.join('\n')).toString('base64')} PC_TESTS_B64=${Buffer.from(PC.join('\n')).toString('base64')}
git() { if [ "$3" = rev-parse ]; then echo "$HEAD_SHA"; fi; }
flock() { return 0; }
pgrep() { return 0; }
timeout() { shift; "$@"; }
자리맞추기() { [ -d "$2" ] || cp -R "$HOME/판" "$2"; }
sha256sum() { echo hash >> "$HOME/호출"; command sha256sum "$@"; }
npm() {
  echo "$1" >> "$HOME/호출"
  mkdir -p node_modules && echo 'module.exports = (_root, tests) => tests;' > node_modules/환경.cjs
}
`;
    const 결과 = spawnSync('git', ['-c', 'alias.worker-bash=!bash -s', 'worker-bash'], { cwd: 홈, input: 준비 + 셸, encoding: 'utf8' });
    assert.equal(결과.status, 0, 결과.stderr);
    return 일꾼.응답읽기(결과, 1);
  }
  const pc = ['tests/pc.test.js'];
  assert.match(실행([], ['tests/없는.test.js']).되돌림, /208/);
  const 빈 = 실행([], pc);
  assert.equal(빈.몰이?.status, 0, JSON.stringify(빈));
  assert.deepEqual(빈.장부글.trim().split('\n').map((줄) => JSON.parse(줄)), [{ 몰이판: 1, 수: 0 }, { 끝: true }]);
  assert.deepEqual(빈.taps, {});
  assert.deepEqual(빈.환경, []);
  assert.equal(fs.existsSync(path.join(홈, '호출')), false);
  const 서버 = ['tests/server.test.js'];
  const 혼합 = 실행(서버, pc);
  assert.equal(혼합.몰이?.status, 0, JSON.stringify(혼합));
  assert.deepEqual(Object.keys(혼합.taps), ['0'], 혼합.장부글);
  assert.match(혼합.taps[0], /ok 1 - 서버 시험/);
  assert.deepEqual(혼합.환경, 서버);
  assert.deepEqual(fs.readFileSync(path.join(홈, '호출'), 'utf8').trim().split('\n'), ['hash', 'ci', 'install']);
});
