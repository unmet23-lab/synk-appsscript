'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const 렌더 = require('../tools/일꾼렌더.js');

test('셸따옴은 싱글쿼트·메타문자 인젝션을 완전히 무력화한다', () => {
  assert.equal(렌더.셸따옴("hello'world"), "'hello'\\''world'");
  assert.equal(렌더.셸따옴('$(rm -rf /)'), "'$(rm -rf /)'");
});

test('안전상대경로는 경로 순회와 절대 경로를 차단한다', () => {
  assert.equal(렌더.안전상대경로('out/final.mp4'), 'out/final.mp4');
  assert.equal(렌더.안전상대경로('out\\sub\\video.mp4'), 'out/sub/video.mp4');
  assert.throws(() => 렌더.안전상대경로('../secret.txt'), /경로 순회/);
  assert.throws(() => 렌더.안전상대경로('/etc/passwd'), /허용되지 않는/);
  assert.throws(() => 렌더.안전상대경로('C:\\Windows\\win.ini'), /허용되지 않는/);
});

test('패키지호환여부는 Remotion 의존성과 빌드용 devDependencies 일치 여부를 정확히 판정한다', () => {
  const 캐시 = { dependencies: { remotion: '4.0.535', '@remotion/cli': '4.0.535', react: '19.2.3' } };
  assert.equal(렌더.패키지호환여부({
    dependencies: { remotion: '4.0.535', react: '^19.2.3' },
    devDependencies: { typescript: '5.9.3', '@types/react': '19.2.7', eslint: '9.39.5' },
  }, 캐시), true);
  assert.equal(렌더.패키지호환여부({
    dependencies: { remotion: '4.0.535' },
    devDependencies: { '@remotion/tailwind': '4.0.535' },
  }, 캐시), false);
  assert.equal(렌더.패키지호환여부({ dependencies: { remotion: '4.0.534' } }, 캐시), false);
  assert.equal(렌더.패키지호환여부({ dependencies: { remotion: '4.0.535', 'extra-pkg': '1.0.0' } }, 캐시), false);
  assert.equal(렌더.패키지호환여부({ dependencies: {} }, 캐시), false);
});

test('인자파싱은 필수 옵션·동시성 범위·컴포지션 ID 형식을 검증한다', () => {
  const ok = 렌더.인자파싱(['docs/편', '--컴포지션', 'MainComp', '--출력', 'out.mp4', '--동시', '12']);
  assert.equal(ok.컴포지션, 'MainComp');
  assert.equal(ok.동시, 12);
  assert.equal(렌더.인자파싱(['--점검', '--json']).점검, true);
  assert.throws(() => 렌더.인자파싱([]), /지정해 주세요/);
  assert.throws(() => 렌더.인자파싱(['docs/편', '--컴포지션', 'Main;id', '--출력', 'a.mp4']), /형식이 올바르지 않다/);
  assert.throws(() => 렌더.인자파싱(['docs/편', '--컴포지션', 'Main', '--출력', 'a.mp4', '--동시', '17']), /1~16/);
  assert.throws(() => 렌더.인자파싱(['docs/편', '--명령', 'echo hi', '--회수', 'out/a.mp4']), /--출력/);
});

test('원격렌더스크립트짓기는 캐시 링크·CPU 렌더 플래그·활성 PID 보호·줄바꿈 주석 안전 cmd를 생성한다', () => {
  const s = 렌더.원격렌더스크립트짓기({
    작업ID: 'r-1234-abcdef',
    모드: 'render',
    컴포지션: 'Main',
    동시: 16,
    캐시사용: true,
    props파일: '_worker_props.json',
  });
  assert.match(s, /touch "\$JOB_DIR"/);
  assert.match(s, /\.active\.pid/);
  assert.match(s, /ln -s ~\/remotion-cache\/node_modules node_modules/);
  assert.match(s, /export SYNK_RENDER_CPU=1/);
  assert.match(s, /--browser-executable='\/usr\/bin\/chromium'/);
  assert.match(s, /--concurrency=16/);
  assert.match(s, /--props='_worker_props\.json' <\/dev\/null/);
  assert.match(s, /@@RENDER_OK \$SHA \$BYTES/);

  const cmdScript = 렌더.원격렌더스크립트짓기({
    작업ID: 'r-5678-fedcba',
    모드: 'cmd',
    커스텀명령: 'ffmpeg -i in.mp4 out.mp4 # 변환 주석',
    회수상대경로: 'out.mp4',
  });
  assert.match(cmdScript, /\(\nffmpeg -i in\.mp4 out\.mp4 # 변환 주석\n\) <\/dev\/null/);
  assert.match(cmdScript, /@@RENDER_OK \$SHA \$BYTES/);
});

test('전송제외목록은 render 모드에서 최상위 출력 mp4를 제외하고, cmd 모드에서는 회수 대상 파일만 제외해 입력 영상을 보존한다', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-render-test-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  fs.writeFileSync(path.join(tmp, 'old.mp4'), 'x');
  fs.writeFileSync(path.join(tmp, 'out.mp4'), 'z');
  fs.mkdirSync(path.join(tmp, 'public', 'vid'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'public', 'vid', 'cut1.mp4'), 'y');
  const exclRender = 렌더.전송제외목록(tmp, { 모드: 'render' });
  assert.ok(exclRender.includes('--exclude=node_modules'));
  assert.ok(exclRender.includes('--exclude=./old.mp4'));
  assert.ok(!exclRender.some((x) => x.includes('cut1.mp4')));

  const exclCmd = 렌더.전송제외목록(tmp, { 모드: 'cmd', 회수상대경로: 'out.mp4' });
  assert.ok(!exclCmd.includes('--exclude=./old.mp4'));
  assert.ok(exclCmd.includes('--exclude=./out.mp4'));
});

function 환경(t, 값들) {
  for (const [k, v] of Object.entries(값들)) {
    const 옛 = process.env[k];
    if (v === null) delete process.env[k]; else process.env[k] = v;
    t.after(() => { if (옛 === undefined) delete process.env[k]; else process.env[k] = 옛; });
  }
}
function 임시폴더(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-render-fb-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  return tmp;
}
function 가짜프로젝트(tmp, 몸) {
  const 편 = path.join(tmp, '편');
  const cli = path.join(편, 'remotion', 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
  fs.mkdirSync(path.dirname(cli), { recursive: true });
  fs.writeFileSync(path.join(편, 'remotion', 'package.json'), '{}');
  fs.writeFileSync(cli, 몸);
  return { 편, 프로젝트: path.join(편, 'remotion'), cli };
}

test('--오디오비트레이트: 꼴이 맞는 값만 받고 render 명령에만 붙는다', () => {
  const 기본 = ['편', '--컴포지션', 'Main', '--출력', 'a.mp4'];
  for (const v of ['384k', '192K', '1M', '10M']) assert.equal(렌더.인자파싱([...기본, '--오디오비트레이트', v]).오디오비트레이트, v);
  for (const v of ['384', '3k', '99999k', '384k;id', '$(id)', '384k\n', '']) {
    assert.throws(() => 렌더.인자파싱([...기본, '--오디오비트레이트', v]), /오디오비트레이트 형식/, JSON.stringify(v));
  }
  const 입력 = { 작업ID: 'r-1234-abcdef', 모드: 'render', 컴포지션: 'Main', 동시: 16, 캐시사용: true };
  assert.match(렌더.원격렌더스크립트짓기({ ...입력, 오디오비트레이트: '384k' }), / --concurrency=16 --audio-bitrate='384k' <\/dev\/null/);
  assert.match(렌더.원격렌더스크립트짓기(입력), / --concurrency=16 <\/dev\/null/);
  assert.doesNotMatch(렌더.원격렌더스크립트짓기(입력), /audio-bitrate/);
  assert.doesNotMatch(렌더.원격렌더스크립트짓기({ ...입력, 모드: 'list', 오디오비트레이트: '384k' }), /audio-bitrate/);
  assert.throws(() => 렌더.원격렌더스크립트짓기({ ...입력, 오디오비트레이트: "1'; id" }), /형식/);
});

test('--로컬대체는 플래그와 환경 변수로 켠다', (t) => {
  환경(t, { SYNK_원격렌더_로컬대체: null });
  const 기본 = ['편', '--컴포지션', 'Main', '--출력', 'a.mp4'];
  assert.equal(렌더.인자파싱(기본).로컬대체, false);
  assert.equal(렌더.인자파싱([...기본, '--로컬대체']).로컬대체, true);
  process.env.SYNK_원격렌더_로컬대체 = '1';
  assert.equal(렌더.인자파싱(기본).로컬대체, true);
});

test('원격비활성까닭: 끔 환경 변수 · 열쇠 없음이면 까닭, 아니면 null', (t) => {
  const 집 = 임시폴더(t);
  환경(t, { SYNK_일꾼: null, SYNK_원격렌더: null, USERPROFILE: 집, HOME: 집 });
  assert.match(렌더.원격비활성까닭(), /synk_worker/);
  fs.mkdirSync(path.join(집, '.ssh'));
  fs.writeFileSync(path.join(집, '.ssh', 'synk_worker'), 'x');
  assert.equal(렌더.원격비활성까닭(), null);
  process.env.SYNK_원격렌더 = '끔';
  assert.equal(렌더.원격비활성까닭(), 'SYNK_원격렌더=끔');
  process.env.SYNK_일꾼 = '끔';
  assert.equal(렌더.원격비활성까닭(), 'SYNK_일꾼=끔');
});

test('로컬대체명령짓기: 셸 없이 node로 remotion-cli.js를 부르고, 없으면 던진다', (t) => {
  const tmp = 임시폴더(t);
  const { 프로젝트, cli } = 가짜프로젝트(tmp, '');
  const r = 렌더.로컬대체명령짓기({ 프로젝트폴더: 프로젝트, 컴포지션: 'Main', 출력: path.join(tmp, 'a b.mp4'), 오디오비트레이트: '384k', props: '{"a":1}' });
  assert.deepEqual(r, { cmd: process.execPath, args: [cli, 'render', 'Main', path.join(tmp, 'a b.mp4'), '--audio-bitrate=384k', '--props={"a":1}'], cwd: 프로젝트 });
  assert.deepEqual(렌더.로컬대체명령짓기({ 프로젝트폴더: 프로젝트, 컴포지션: 'Main', 출력: 'a.mp4' }).args.slice(1), ['render', 'Main', path.resolve('a.mp4')]);
  assert.throws(() => 렌더.로컬대체명령짓기({ 프로젝트폴더: 프로젝트, 컴포지션: '--x', 출력: 'a.mp4' }), /컴포지션 ID/);
  assert.throws(() => 렌더.로컬대체명령짓기({ 프로젝트폴더: tmp, 컴포지션: 'Main', 출력: 'a.mp4' }), /로컬 Remotion을 찾지 못했다/);
});

test('실행 --로컬대체: 서버를 못 쓰면 이 PC에서 렌더해 원자 교체하고, 실패하면 옛 출력을 지킨다', async (t) => {
  const tmp = 임시폴더(t);
  환경(t, { SYNK_일꾼: '끔', SYNK_원격렌더_로컬대체: null });
  const { 편, cli } = 가짜프로젝트(tmp, "require('fs').writeFileSync(process.argv[4], 'NEW');");
  const 출력 = path.join(tmp, 'out', 'v.mp4');
  const 줄들 = [];
  t.mock.method(console, 'log', (s) => 줄들.push(s));
  assert.equal(await 렌더.실행([편, '--컴포지션', 'Main', '--출력', 출력, '--로컬대체']), 0);
  const 보고 = JSON.parse(줄들[0]);
  assert.equal(보고.worker, 'local-fallback');
  assert.equal(보고.fallbackReason, 'SYNK_일꾼=끔');
  assert.equal(보고.bytes, 3);
  assert.equal(보고.sha256, require('node:crypto').createHash('sha256').update('NEW').digest('hex'));
  assert.equal(fs.readFileSync(출력, 'utf8'), 'NEW');
  fs.writeFileSync(cli, "require('fs').writeFileSync(process.argv[4], 'HALF'); process.exit(3);");
  await assert.rejects(렌더.실행([편, '--컴포지션', 'Main', '--출력', 출력, '--로컬대체']), /종료 3/);
  assert.equal(fs.readFileSync(출력, 'utf8'), 'NEW');
  assert.deepEqual(fs.readdirSync(path.dirname(출력)), ['v.mp4'], '임시 파일을 남기지 않는다');
});

test('실행: 원격 실패는 --로컬대체일 때만 이 PC로 넘긴다', async (t) => {
  const 집 = 임시폴더(t);
  fs.mkdirSync(path.join(집, '.ssh'));
  fs.writeFileSync(path.join(집, '.ssh', 'synk_worker'), 'x');
  환경(t, { SYNK_일꾼: null, SYNK_원격렌더: null, SYNK_원격렌더_로컬대체: null, USERPROFILE: 집, HOME: 집 });
  t.mock.method(require('../tools/일꾼서버.js'), '주소얻기', async () => { throw new Error('스팟 자리 없음'); });
  const { 편 } = 가짜프로젝트(집, "require('fs').writeFileSync(process.argv[4], 'NEW');");
  const 줄들 = [];
  t.mock.method(console, 'log', (s) => 줄들.push(s));
  const 인자 = [편, '--컴포지션', 'Main', '--출력', path.join(집, 'v.mp4')];
  await assert.rejects(렌더.실행(인자), /스팟 자리 없음/);
  assert.equal(await 렌더.실행([...인자, '--로컬대체']), 0);
  assert.equal(JSON.parse(줄들[0]).fallbackReason, '스팟 자리 없음');
});

test('원격정리명령: 남은 작업의 세션을 멈춘 뒤 폴더를 지우고, 자기 세션은 두고, 나쁜 작업 ID는 거부한다', (t) => {
  const s = 렌더.원격정리명령('r-1-abc');
  assert.match(s, /^d=~\/render-jobs\/r-1-abc; /);
  assert.ok(s.indexOf('pkill -KILL -s "$s"') < s.indexOf('rm -rf "$d"'));
  for (const id of ['', undefined, '../x', 'a;id', 'a b']) assert.throws(() => 렌더.원격정리명령(id), /작업 ID/);

  const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';
  if (!fs.existsSync(bash)) return t.skip('bash 없음');
  // ps · pkill만 가짜로 바꾸고, 살아 있는 진짜 프로세스의 /proc 시작 시각과 견준다(Git Bash도 /proc이 있다).
  // 정리 앞의 표식 파일과 /proc 시작 시각, 정리 뒤의 시작 시각을 표준 오류로 남겨, 깨진 판에서 어느 조건이 어긋났는지 보이게 한다
  // (12-18 윈도우 CI에서 「시작 시각이 같으면 멈춘다」가 한 번 빈 출력으로 깨졌는데 이 PC에서는 재현되지 않았다). 세션은 위의 가짜 ps가
  // 정하는 값이라 남기지 않는다.
  let 진단 = '';
  const 시작시각읽기 = '$(sed "s/^.*) //" /proc/$W/stat 2>/dev/null | awk \'{print $20}\')';
  const 정리앞진단 = `DM=$(cat ~/render-jobs/r-1-abc/.active.pid 2>/dev/null); DA=${시작시각읽기}`;
  const 진단줄 = `printf '진단 W=[%s] T=[%s] 표식=[%s] 정리앞시작=[%s] 정리뒤시작=[%s]\\n' "$W" "$T" "$DM" "$DA" "${시작시각읽기}" >&2`;
  const 돌림 = (작업세션, 표식) => {
    const 집 = 임시폴더(t);
    const 일 = path.join(집, 'render-jobs', 'r-1-abc');
    fs.mkdirSync(일, { recursive: true });
    const 앞 = [
      'sleep 60 >/dev/null 2>&1 & W=$!',
      'T=$(sed "s/^.*) //" /proc/$W/stat | awk \'{print $20}\')',
      '[ -n "$T" ] || { kill $W; exit 9; }',
      표식 ? `printf '%s\\n' "${표식}" > ~/render-jobs/r-1-abc/.active.pid` : ':',
      `ps() { if [ "$4" = "$W" ]; then echo " ${작업세션}"; else echo " 99"; fi; }`,
      'pkill() { echo "PKILL $*"; }',
    ].join('\n');
    const r = require('node:child_process').spawnSync(bash, ['-c', `${앞}\n${정리앞진단}\n${s}\n${진단줄}\nkill $W`], { env: { ...process.env, HOME: 집.replace(/\\/g, '/') }, encoding: 'utf8', windowsHide: true, timeout: 60000 });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.existsSync(일), false, '작업 폴더를 지운다');
    진단 = String(r.stderr || '').trim();
    return r.stdout.trim();
  };
  assert.equal(돌림('77', '$W $T'), 'PKILL -KILL -s 77', `시작 시각이 같으면 멈춘다 · ${진단}`);
  assert.equal(돌림('77', '$W 1$T'), '', '시작 시각이 다름(PID 재할당)');
  assert.equal(돌림('77', '$W'), '', '시작 시각 없음');
  assert.equal(돌림('77', '$W x'), '', '시작 시각 꼴이 틀림');
  assert.equal(돌림('77', '99999999 $T'), '', '이미 끝난 작업');
  assert.equal(돌림('99', '$W $T'), '', '자기 세션');
  assert.equal(돌림('1', '$W $T'), '', '세션 1');
  assert.equal(돌림('', '$W $T'), '', '세션을 못 읽음');
  assert.equal(돌림('77', null), '', '표식 없음');
});

test('활성표식줄 · 버린작업치우기줄: 표식은 「PID 시작시각」이고, 두 칸 표식이라도 산 작업은 지우지 않는다', (t) => {
  const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';
  if (!fs.existsSync(bash)) return t.skip('bash 없음');
  const 집 = 임시폴더(t);
  for (const d of ['r-me', 'r-live', 'r-dead']) fs.mkdirSync(path.join(집, 'render-jobs', d), { recursive: true });
  const 글 = [
    'set -euo pipefail', 'JOB_DIR=~/render-jobs/r-live', 렌더.활성표식줄,
    'printf "99999999 1\\n" > ~/render-jobs/r-dead/.active.pid',
    'find() { echo old; }', // 모두 6시간 지난 것으로 친다
    렌더.버린작업치우기줄('r-me'),
    'cat ~/render-jobs/r-live/.active.pid', 'echo "$$ $(awk \'{print $22}\' /proc/$$/stat)"',
  ].join('\n');
  const r = require('node:child_process').spawnSync(bash, ['-s'], { input: 글, env: { ...process.env, HOME: 집.replace(/\\/g, '/') }, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const [적힘, 기대] = r.stdout.trim().split('\n');
  assert.match(적힘, /^\d+ \d+$/);
  assert.equal(적힘, 기대);
  assert.deepEqual(fs.readdirSync(path.join(집, 'render-jobs')).sort(), ['r-live', 'r-me']);
});

test('로컬대체실행: 시간이 넘으면 멈추고, 옛 출력을 지키며 임시 파일을 남기지 않는다', (t) => {
  const tmp = 임시폴더(t);
  const { 프로젝트 } = 가짜프로젝트(tmp, "require('fs').writeFileSync(process.argv[4], 'HALF'); setInterval(() => {}, 1000);");
  const 출력 = path.join(tmp, 'out', 'v.mp4');
  fs.mkdirSync(path.dirname(출력));
  fs.writeFileSync(출력, 'OLD');
  t.mock.method(process.stderr, 'write', () => true);
  assert.throws(() => 렌더.로컬대체실행({ 컴포지션: 'Main', 출력, 타임아웃ms: 1500 }, 프로젝트, '시험'), /시간 초과\(2초\)/);
  assert.equal(fs.readFileSync(출력, 'utf8'), 'OLD');
  assert.deepEqual(fs.readdirSync(path.dirname(출력)), ['v.mp4']);
});

test('실행: 원격 렌더가 실패해도 활성 세션까지 정리하고, --유지면 두며, 스크립트는 신호를 받으면 끝난다', async (t) => {
  환경(t, { SYNK_원격렌더_로컬대체: null, SYNK_일꾼: null, SYNK_원격렌더: null });
  const 집 = 임시폴더(t);
  const { 편 } = 가짜프로젝트(집, '');
  t.mock.method(require('../tools/일꾼서버.js'), '주소얻기', async () => '주소');
  const { EventEmitter } = require('node:events');
  const { PassThrough } = require('node:stream');
  const cp = require('node:child_process');
  const 명령들 = [];
  t.mock.method(cp, 'spawn', () => {
    const p = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill() {} });
    setImmediate(() => p.emit('close', 0));
    return p;
  });
  t.mock.method(cp, 'spawnSync', (cmd, args) => { 명령들.push(args.at(-1)); return { status: args.at(-1) === 'bash -s' ? 255 : 0, stdout: '', stderr: '' }; });
  t.mock.method(console, 'error', () => {});
  // spawn을 모듈 읽을 때 떼어 쓰므로 새로 읽는다.
  const 길 = require.resolve('../tools/일꾼렌더.js');
  const 옛 = require.cache[길];
  delete require.cache[길];
  t.after(() => { require.cache[길] = 옛; });
  const 새 = require(길);
  const 인자 = [편, '--컴포지션', 'Main', '--출력', path.join(집, 'v.mp4')];
  await assert.rejects(새.실행(인자), /종료 255/);
  assert.match(명령들.at(-1), /^d=~\/render-jobs\/r-[0-9]+-[0-9a-f]{6}; .*pkill -KILL -s "\$s".*rm -rf "\$d"$/);
  await assert.rejects(새.실행([...인자, '--유지']), /종료 255/);
  assert.equal(명령들.at(-1), 'bash -s');
  const s = 렌더.원격렌더스크립트짓기({ 작업ID: 'r-1-abc', 모드: 'list', 캐시사용: true });
  assert.match(s, /\.active\.pid"' EXIT\n/);
  assert.match(s, /trap 'exit 143' INT TERM/);
});
