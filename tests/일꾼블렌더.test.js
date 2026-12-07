'use strict';
// 일꾼 블렌더(12-07): 32코어 원격 Blender 헤드리스 CPU 렌더 — 인자 검사 · 퀄리티 동일성 가드(주 버전 · CYCLES만) · 셸 인젝션 차단 · 로컬 대체.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');
const 블 = require('../tools/일꾼블렌더.js');

const 기본 = ['--폴더', 'scene', '--블렌드', 'a.blend', '--회수', 'out/frame.png', '--출력', 'C:/tmp/frame.png'];

test('인자파싱: 기본 스레드 32 · 프레임 꼴 · 스크립트 추가 인자 · 환경 변수 로컬대체', () => {
  const o = 블.인자파싱([...기본, '--프레임', '1..48', '--스크립트', 'tools/set.py', '--', '--mode', "it's"], {});
  assert.equal(o.스레드, 32);
  assert.deepEqual(o.프레임, { 시작: 1, 끝: 48 });
  assert.equal(o.스크립트, 'tools/set.py');
  assert.deepEqual(o.추가인자, ['--mode', "it's"]);
  assert.equal(o.로컬대체, false);
  assert.equal(블.인자파싱(기본, { SYNK_원격블렌더_로컬대체: '1' }).로컬대체, true);
  assert.deepEqual(블.인자파싱([...기본, '--프레임', '7'], {}).프레임, { 하나: 7 });
  assert.equal(블.인자파싱([...기본, '--엔진', 'cycles'], {}).엔진, 'CYCLES');
  assert.equal(블.인자파싱([...기본, '--엔진', 'eevee'], {}).엔진, 'BLENDER_EEVEE');
  assert.equal(블.인자파싱(['--점검', '--json'], {}).점검, true);
});

test('인자파싱: 경로 순회 · 절대 경로 · 널 바이트 · 잘못된 값은 모두 거부한다', () => {
  const 거부 = (argv, re) => assert.throws(() => 블.인자파싱(argv, {}), re, argv.join(' '));
  거부(['--폴더', 's', '--블렌드', '../a.blend', '--회수', 'o.png', '--출력', 'x'], /경로 순회|허용되지 않는/);
  거부(['--폴더', 's', '--블렌드', '/etc/a.blend', '--회수', 'o.png', '--출력', 'x'], /허용되지 않는/);
  거부(['--폴더', 's', '--블렌드', 'C:/a.blend', '--회수', 'o.png', '--출력', 'x'], /허용되지 않는/);
  거부(['--폴더', 's', '--블렌드', 'a.blend', '--회수', 'out/../../x', '--출력', 'x'], /경로 순회/);
  거부(['--폴더', 's', '--블렌드', 'a\0.blend', '--회수', 'o.png', '--출력', 'x'], /경로 순회|잘못된/);
  거부(['--폴더', 's', '--블렌드', 'a.txt', '--회수', 'o.png', '--출력', 'x'], /\.blend 파일/);
  거부(['--폴더', 's', '--스크립트', 'a.sh', '--회수', 'o.png', '--출력', 'x'], /\.py 파일/);
  거부(['--폴더', 's', '--회수', 'o.png', '--출력', 'x'], /--블렌드 또는 --스크립트/);
  거부(['--폴더', 's', '--블렌드', 'a.blend'], /--회수/);
  거부([...기본, '--스레드', '33'], /1~32/);
  거부([...기본, '--스레드', '0'], /1~32/);
  거부([...기본, '--프레임', '9..3'], /S ≤ E/);
  거부([...기본, '--프레임', '1;rm'], /N 또는 S\.\.E/);
  거부([...기본, '--엔진', 'CYCLES;rm -rf'], /형식/);
  거부([...기본, '--모름'], /알 수 없는 인자/);
  거부([...기본, '--', 'a\0b'], /널 바이트/);
  거부(['--블렌드', 'a.blend'], /--폴더/);
});

test('엔진원격허용여부 · 버전호환여부: CYCLES만 원격 · 주 버전(5.2)이 같아야 호환', () => {
  assert.equal(블.엔진원격허용여부('CYCLES'), true);
  assert.equal(블.엔진원격허용여부('cycles'), true);
  assert.equal(블.엔진원격허용여부(null), true, '안 주면 렌더 직전 가드가 본다');
  for (const e of ['BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT', 'EEVEE', 'BLENDER_WORKBENCH']) assert.equal(블.엔진원격허용여부(e), false, e);
  assert.equal(블.버전읽기('Blender 5.2.3 LTS\n\tbuild date: 2026-10-22'), '5.2.3');
  assert.equal(블.버전읽기('Blender 4.3'), '4.3');
  assert.equal(블.버전읽기('bash: blender: not found'), null);
  assert.equal(블.버전호환여부('5.2.3', '5.2.0'), true);
  assert.equal(블.버전호환여부('5.2', '5.2.3'), true);
  assert.equal(블.버전호환여부('5.2.3', '4.3.2'), false);
  assert.equal(블.버전호환여부('5.2.3', '5.20.1'), false);
  assert.equal(블.버전호환여부('5.2.3', null), false);
  assert.equal(블.버전호환여부(null, '5.2.3'), false);
  assert.equal(블.기준주버전, '5.2');
});

test('블렌더원격명령짓기: -b --factory-startup [blend] [-E] -t --python-exit-code 1 선제가드 [-P] 가드 [-s -e -a] [-- 추가] 순서 · 모든 값은 홑따옴표로 감싼다', () => {
  const s = 블.블렌더원격명령짓기({ 작업ID: 'b-1-abc', 블렌드: 'scenes/my scene.blend', 스크립트: 'tools/set.py', 엔진: 'CYCLES', 스레드: 32,
    프레임: { 시작: 1, 끝: 48 }, 추가인자: ["it's; rm -rf ~", '$(reboot)'], 회수: 'out/frames' });
  const 줄 = s.split('\n').find((l) => l.startsWith('"$BL" '));
  assert.ok(줄, s);
  assert.ok(줄.startsWith(`"$BL" '-b' '--factory-startup' 'scenes/my scene.blend' '-E' 'CYCLES' '-t' '32' '--python-exit-code' '1' '--python-expr' `), 줄);
  assert.ok(줄.includes(` '-P' 'tools/set.py' '--python-expr' `), 줄);
  assert.ok(줄.includes(`'-s' '1' '-e' '48' '-a' '--' 'it'\\''s; rm -rf ~' '$(reboot)' </dev/null`), 줄);
  assert.ok(s.includes('JOB_DIR=~/blender-jobs/b-1-abc'));
  assert.ok(s.includes('BL=/opt/synk-worker/blender/blender; [ -x "$BL" ] || BL=$(command -v blender || true)'));
  assert.ok(s.includes("R='out/frames'"));
  assert.ok(s.includes('if [ -L "$R" ]; then'), '회수 자리가 링크면 멈춘다');
  assert.ok(s.includes('zstd -T0 -q -c > "$JOB_DIR/_result.tar.zst"'));
  assert.ok(s.includes(`exit ${블.엔진거절코드}`));
  assert.ok(블.엔진가드식.includes("(e=='CYCLES') or"));
  // 단일 프레임
  const 하나 = 블.블렌더원격명령짓기({ 작업ID: 'b-2', 블렌드: 'a.blend', 프레임: { 하나: 7 }, 회수: 'o.png' });
  assert.match(하나, /'--python-expr' '[^\n]*' '-f' '7' <\/dev\/null/);
  assert.ok(!하나.includes("'-E'"), '엔진을 안 주면 -E를 넣지 않고 가드에 맡긴다');
  // 거부
  assert.throws(() => 블.블렌더원격명령짓기({ 작업ID: 'b-3', 블렌드: 'a.blend', 엔진: 'BLENDER_EEVEE', 회수: 'o.png' }), /CYCLES만 허용/);
  assert.throws(() => 블.블렌더원격명령짓기({ 작업ID: '../x', 블렌드: 'a.blend', 회수: 'o.png' }), /작업 ID/);
  assert.throws(() => 블.블렌더원격명령짓기({ 작업ID: 'b-4', 블렌드: 'a.blend', 회수: '../o.png' }), /경로 순회/);
});

test('원격 명령 스크립트는 bash 문법이 맞고, 가짜 blender로 돌리면 파일 회수 표식 · 엔진 거절 86을 낸다', (t) => {
  const bash후보 = process.platform === 'win32'
    ? ['C:/Program Files/Git/bin/bash.exe', 'C:/Program Files/Git/usr/bin/bash.exe', 'bash']
    : ['bash'];
  const bash경로 = bash후보.find((b) => b === 'bash' || fs.existsSync(b)) || 'bash';
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), '일꾼블렌더-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  const 길답 = spawnSync(bash경로, ['-c', 'cd "$1" && pwd', '-', 집.replaceAll('\\', '/')], { encoding: 'utf8', windowsHide: true });
  const 길 = (길답.stdout || '').trim();
  if (길답.error || 길답.status !== 0 || !길) { t.skip('bash 없음'); return; }
  fs.mkdirSync(path.join(집, 'blender-jobs', 'b-9'), { recursive: true });
  const 가짜 = (엔진) => [
    `mkdir -p ${길}/bin; cat > ${길}/bin/blender <<'B'`,
    '#!/bin/bash',
    'for a in "$@"; do echo "ARG[$a]"; done',
    `if printf '%s\\n' "$@" | grep -q python-expr; then echo "@@ENGINE ${엔진}"; [ "${엔진}" = CYCLES ] || { echo "@@ENGINE_REFUSED ${엔진}"; exit 86; }; fi`,
    'mkdir -p out; printf png > out/o.png',
    'B',
    `chmod +x ${길}/bin/blender`,
  ].join('\n');
  const 돌기 = (엔진) => {
    const s = 블.블렌더원격명령짓기({ 작업ID: 'b-9', 블렌드: 'a.blend', 회수: 'out/o.png', 프레임: { 하나: 1 }, 추가인자: ['x y'] })
      .replace('JOB_DIR=~/blender-jobs', `JOB_DIR=${길}/blender-jobs`).replace(/^for d in [^\n]*\n/m, '')
      .replace('BL=/opt/synk-worker/blender/blender;', `BL=${길}/bin/blender;`);
    return spawnSync(bash경로, ['-s'], { input: `${가짜(엔진)}\n${s}`, encoding: 'utf8', windowsHide: true });
  };
  assert.equal(spawnSync(bash경로, ['-n', '-s'], { input: 블.블렌더원격명령짓기({ 작업ID: 'b-9', 블렌드: 'a.blend', 회수: 'o' }), encoding: 'utf8', windowsHide: true }).status, 0);
  const 됨 = 돌기('CYCLES');
  assert.equal(됨.status, 0, 됨.stderr);
  assert.match(됨.stdout, /^@@BLEND_OK FILE [a-f0-9]{64} 3$/m);
  const 로그 = fs.readFileSync(path.join(집, 'blender-jobs', 'b-9', '_blender.log'), 'utf8');
  assert.ok(로그.includes('ARG[x y]'), '추가 인자가 한 덩어리로 넘어가야 한다');
  assert.ok(로그.includes('ARG[--factory-startup]'));
  const 거절 = 돌기('BLENDER_EEVEE_NEXT');
  assert.equal(거절.status, 86, 거절.stderr);
  assert.match(거절.stdout, /^@@ENGINE_REFUSED BLENDER_EEVEE_NEXT$/m);
});

test('로컬블렌더찾기: SYNK_BLENDER_BIN → 기본 설치 자리 → PATH 순서, 지정한 파일이 없으면 넘어가지 않고 멈춘다', () => {
  const 있는것 = new Set(['D:/b/blender.exe', 블.로컬기본경로]);
  const 있나 = (p) => 있는것.has(p);
  assert.equal(블.로컬블렌더찾기({ env: { SYNK_BLENDER_BIN: 'D:/b/blender.exe' }, 있나, PATH찾기: () => 'P' }), 'D:/b/blender.exe');
  assert.throws(() => 블.로컬블렌더찾기({ env: { SYNK_BLENDER_BIN: 'D:/없음.exe' }, 있나, PATH찾기: () => 'P' }), /SYNK_BLENDER_BIN/);
  assert.equal(블.로컬블렌더찾기({ env: {}, 있나, PATH찾기: () => 'P' }), 블.로컬기본경로);
  assert.equal(블.로컬블렌더찾기({ env: {}, 있나: () => false, PATH찾기: () => 'E:/path/blender.exe' }), 'E:/path/blender.exe');
  assert.equal(블.로컬블렌더찾기({ env: {}, 있나: () => false, PATH찾기: () => null }), null);
  assert.equal(블.로컬기본경로, 'C:/Program Files/Blender Foundation/Blender 5.2/blender.exe');
});

test('로컬tar: Windows는 System32의 tar.exe(bsdtar)를, 없거나 다른 OS면 PATH의 tar를 쓴다', () => {
  assert.equal(블.로컬tar({ 플랫폼: 'linux' }), 'tar');
  assert.equal(블.로컬tar({ 플랫폼: 'win32', env: { SystemRoot: 'C:/Windows' }, 있나: () => true }), 'C:\\Windows\\System32\\tar.exe');
  assert.equal(블.로컬tar({ 플랫폼: 'win32', env: {}, 있나: () => false }), 'tar');
});

test('원격 정리 · 버린 작업 치우기는 blender-jobs 뿌리만 다루고 render-jobs를 건드리지 않는다', () => {
  const c = 블.원격정리명령('b-5-aa');
  assert.ok(c.startsWith('d=~/blender-jobs/b-5-aa;'), c);
  assert.ok(!c.includes('render-jobs'));
  const d = 블.버린작업치우기줄('b-5-aa');
  assert.ok(d.startsWith('for d in ~/blender-jobs/*;'), d);
  assert.ok(!d.includes('render-jobs'));
  assert.throws(() => 블.원격정리명령('../x'), /작업 ID/);
});

test('실행: EEVEE를 원격으로 지정하면 --로컬대체 없이는 서버를 부르지 않고 거절한다 · 꺼진 원격은 --로컬대체 없이 멈춘다', async (t) => {
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), '일꾼블렌더-실행-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  fs.writeFileSync(path.join(집, 'a.blend'), 'BLENDER');
  const argv = ['--폴더', 집, '--블렌드', 'a.blend', '--회수', 'o.png', '--출력', path.join(집, 'got.png')];
  await assert.rejects(블.실행([...argv, '--엔진', 'BLENDER_EEVEE'], {}), /CYCLES만 허용한다.*--로컬대체/);
  await assert.rejects(블.실행(argv, { SYNK_원격블렌더: '끔', SYNK_BLENDER_BIN: '' }), /원격 렌더를 쓸 수 없다\(SYNK_원격블렌더=끔\)/);
  await assert.rejects(블.실행([...argv, '--블렌드', 'none.blend'], {}), /작업 폴더 안에 없다/);
});

test('실행 --로컬대체: 원격이 꺼져 있으면 이 PC의 Blender(가짜)로 같은 인자를 넘기고 결과 파일을 출력 자리로 원자 교체한다', async (t) => {
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), '일꾼블렌더-대체-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  fs.writeFileSync(path.join(집, 'a.blend'), 'BLENDER');
  // 가짜 blender: node <가짜 스크립트> 꼴로 돌려 받은 인자를 결과 파일에 적는다.
  const 가짜 = path.join(집, 'fake-blender.cjs');
  fs.writeFileSync(가짜, "const fs=require('fs');fs.mkdirSync('out',{recursive:true});fs.writeFileSync('out/o.png',JSON.stringify(process.argv.slice(2)));");
  const 옵션 = 블.인자파싱(['--폴더', 집, '--블렌드', 'a.blend', '--회수', 'out/o.png', '--출력', path.join(집, 'res', 'got.png'), '--엔진', 'BLENDER_EEVEE', '--프레임', '3', '--로컬대체'], {});
  const 출력 = [];
  const 로그 = console.log;
  console.log = (x) => 출력.push(x);
  try {
    assert.equal(블.로컬대체실행(옵션, 집, '시험', { 로컬bin: process.execPath, 앞인자: [가짜] }), 0);
  } finally { console.log = 로그; }
  const got = JSON.parse(fs.readFileSync(path.join(집, 'res', 'got.png'), 'utf8'));
  assert.deepEqual(got, ['-b', '--factory-startup', 'a.blend', '-E', 'BLENDER_EEVEE', '-t', '32', '-f', '3']);
  assert.ok(!got.includes('--python-expr'), '로컬은 엔진 가드를 끼우지 않는다');
  assert.match(출력.join('\n'), /"worker": "local-fallback"/);
});

test('묶음풀어교체: tar+zstd 묶음을 임시 폴더에 다 푼 뒤에만 출력 폴더를 바꾸고, 옛 폴더는 치운다', async (t) => {
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), '일꾼블렌더-묶음-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  const 원본 = path.join(집, 'src');
  fs.mkdirSync(원본);
  fs.writeFileSync(path.join(원본, 'f0001.png'), 'one');
  fs.writeFileSync(path.join(원본, 'f0002.png'), 'two');
  const tarFile = path.join(집, 'r.tar');
  const r = spawnSync(블.로컬tar(), ['-cf', tarFile, '-C', 원본, '.'], { encoding: 'utf8' });
  if (r.status !== 0) { t.skip(`tar 없음: ${r.stderr}`); return; }
  const 묶음 = path.join(집, 'r.tar.zst');
  fs.writeFileSync(묶음, zlib.zstdCompressSync(fs.readFileSync(tarFile)));
  const 출력 = path.join(집, 'frames');
  fs.mkdirSync(출력);
  fs.writeFileSync(path.join(출력, 'stale.png'), 'old');
  assert.equal(await 블.묶음풀어교체(묶음, 출력), path.resolve(출력));
  assert.deepEqual(fs.readdirSync(출력).sort(), ['f0001.png', 'f0002.png']);
  assert.equal(fs.readFileSync(path.join(출력, 'f0002.png'), 'utf8'), 'two');
  assert.deepEqual(fs.readdirSync(집).filter((n) => /\.(tmp|old)\./.test(n)), [], '임시 · 옛 폴더가 남았다');
  // 깨진 묶음이면 옛 출력이 그대로 남는다
  fs.writeFileSync(묶음, Buffer.from('not zstd'));
  await assert.rejects(블.묶음풀어교체(묶음, 출력));
  assert.deepEqual(fs.readdirSync(출력).sort(), ['f0001.png', 'f0002.png']);
  assert.deepEqual(fs.readdirSync(집).filter((n) => /\.(tmp|old)\./.test(n)), [], '깨진 zstd 뒤 임시 폴더 · 임시 tar가 남았다');
  // zstd는 멀쩡하나 속이 tar가 아니면 tar 단계에서 거부하고 옛 출력 · 임시 흔적을 남기지 않는다
  fs.writeFileSync(묶음, zlib.zstdCompressSync(Buffer.from('not a tar archive')));
  await assert.rejects(블.묶음풀어교체(묶음, 출력), /tar 풀기 실패/);
  assert.deepEqual(fs.readdirSync(출력).sort(), ['f0001.png', 'f0002.png']);
  assert.equal(fs.readFileSync(path.join(출력, 'f0001.png'), 'utf8'), 'one');
  assert.deepEqual(fs.readdirSync(집).filter((n) => /\.(tmp|old)\./.test(n)), [], '깨진 tar 뒤 임시 폴더 · 임시 tar가 남았다');
});

/* ───────── 교차 검수 지적(P2 5건) 보강 ───────── */

test('블렌더인자짓기: 파이썬을 돌리면 --python-exit-code 1을 -P · --python-expr보다 앞에 넣는다(원격 · 로컬 공통)', () => {
  const 원격 = 블.블렌더인자짓기({ 블렌드: 'a.blend', 스크립트: 's.py', 가드: true });
  const i = 원격.indexOf('--python-exit-code');
  assert.ok(i > 0 && 원격[i + 1] === '1', 원격.join(' '));
  assert.ok(i < 원격.indexOf('-P') && i < 원격.indexOf('--python-expr'));
  const 로컬 = 블.블렌더인자짓기({ 블렌드: 'a.blend', 스크립트: 's.py', 가드: false });
  assert.deepEqual(로컬.slice(로컬.indexOf('--python-exit-code'), 로컬.indexOf('--python-exit-code') + 4), ['--python-exit-code', '1', '-P', 's.py']);
  assert.ok(!로컬.includes('--python-expr'));
  // 파이썬이 없으면 넣지 않는다
  assert.ok(!블.블렌더인자짓기({ 블렌드: 'a.blend' }).includes('--python-exit-code'));
  assert.ok(블.블렌더인자짓기({ 블렌드: 'a.blend', 가드: true }).includes('--python-exit-code'));
});

test('블렌더인자짓기: 가드는 -P 앞에 render_pre 선제 가드(persistent), -P 뒤에 보조 가드를 둔다', () => {
  const a = 블.블렌더인자짓기({ 블렌드: 'a.blend', 스크립트: 's.py', 가드: true });
  const 식들 = a.flatMap((x, k) => (x === '--python-expr' ? [k] : []));
  assert.equal(식들.length, 2);
  const p = a.indexOf('-P');
  assert.ok(식들[0] < p && 식들[1] > p, a.join(' '));
  assert.equal(a[식들[0] + 1], 블.선제엔진가드식);
  assert.equal(a[식들[1] + 1], 블.엔진가드식);
  assert.match(블.선제엔진가드식, /render_pre\.append/);
  assert.match(블.선제엔진가드식, /persistent\(/);
  assert.match(블.선제엔진가드식, /@@ENGINE_REFUSED/);
  assert.ok(블.선제엔진가드식.includes(`os._exit(${블.엔진거절코드})`));
  assert.ok(!블.선제엔진가드식.includes('\n'), '한 줄이어야 원격 명령 줄이 깨지지 않는다');
});

test('전송목록 · 전송tar인자: 회수 이름은 최상위에서만 빼고 하위 textures/out은 보낸다', (t) => {
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), '일꾼블렌더-전송-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  for (const f of ['a.blend', 'out/old.png', 'textures/out/wood.png', '.git/HEAD', 'node_modules/x/i.js', 'sub/out.png']) {
    fs.mkdirSync(path.dirname(path.join(집, f)), { recursive: true });
    fs.writeFileSync(path.join(집, f), 'x');
  }
  assert.deepEqual(블.전송목록(집, 'out'), ['./a.blend', './sub', './textures']);
  assert.deepEqual(블.전송목록(집, 'sub/out.png'), ['./a.blend', './out', './sub', './textures'], '여러 칸 회수는 보내고 원격에서 지운다');
  const 인자 = 블.전송tar인자(집, 'out');
  assert.ok(!인자.some((x) => /exclude=\.\/out/.test(x)), '회수는 --exclude로 빼지 않는다');
  assert.deepEqual(인자.slice(인자.indexOf('--')), ['--', './a.blend', './sub', './textures']);
  // 실제 tar로 묶어 하위 textures/out이 들어가는지 본다
  const tarFile = path.join(os.tmpdir(), `일꾼블렌더-전송-${process.pid}.tar`);
  t.after(() => fs.rmSync(tarFile, { force: true }));
  const r = spawnSync(블.로컬tar(), 인자.map((x) => (x === '-' && 인자[인자.indexOf(x) - 1] === '-cf' ? tarFile : x)), { encoding: 'utf8' });
  if (r.status !== 0) { t.skip(`tar 없음: ${r.stderr}`); return; }
  const 목록 = spawnSync(블.로컬tar(), ['-tf', tarFile], { encoding: 'utf8' }).stdout.split(/\r?\n/).map((x) => x.replace(/^\.\//, '').replace(/\/$/, ''));
  assert.ok(목록.includes('textures/out/wood.png'), 목록.join(','));
  assert.ok(!목록.includes('out/old.png'), 목록.join(','));
  // 회수 자리만 있으면 빈 묶음 대신 멈춘다
  const 빈 = fs.mkdtempSync(path.join(os.tmpdir(), '일꾼블렌더-빈-'));
  t.after(() => fs.rmSync(빈, { recursive: true, force: true }));
  fs.mkdirSync(path.join(빈, 'out'));
  assert.throws(() => 블.전송tar인자(빈, 'out'), /보낼 항목이 없다/);
});

test('원격받기줄 · 원격 명령: 풀자마자 · 렌더 전에 회수 자리(중첩 포함)의 옛 결과를 지운다', () => {
  const 받기 = 블.원격받기줄('b-7-aa', 'sub/out.png');
  assert.equal(받기, "mkdir -p ~/blender-jobs/b-7-aa && tar -xf - -m -C ~/blender-jobs/b-7-aa && cd ~/blender-jobs/b-7-aa && rm -rf -- 'sub/out.png'");
  assert.throws(() => 블.원격받기줄('../x', 'o.png'), /작업 ID/);
  assert.throws(() => 블.원격받기줄('b-7', '../o.png'), /경로 순회/);
  const s = 블.블렌더원격명령짓기({ 작업ID: 'b-7', 블렌드: 'a.blend', 회수: 'sub/out.png' });
  const 지움 = s.indexOf("rm -rf -- 'sub/out.png'");
  assert.ok(지움 > 0 && 지움 < s.indexOf('"$BL" '), s);
});

test('로컬대체실행: 렌더가 결과를 만들지 않으면 옛 결과를 새 결과로 오인하지 않고 실패하며 옛 결과를 되돌린다', async (t) => {
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), '일꾼블렌더-옛결과-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  fs.writeFileSync(path.join(집, 'a.blend'), 'BLENDER');
  fs.mkdirSync(path.join(집, 'out'));
  fs.writeFileSync(path.join(집, 'out', 'o.png'), 'OLD');
  const 아무것도안함 = path.join(집, 'noop.cjs');
  fs.writeFileSync(아무것도안함, '');
  const 실패함 = path.join(집, 'fail.cjs');
  fs.writeFileSync(실패함, "require('fs').writeFileSync('out/o.png','PARTIAL');process.exit(3);");
  const 출력 = path.join(집, 'res', 'got.png');
  const 옵션 = 블.인자파싱(['--폴더', 집, '--블렌드', 'a.blend', '--회수', 'out/o.png', '--출력', 출력, '--로컬대체'], {});
  assert.throws(() => 블.로컬대체실행(옵션, 집, '시험', { 로컬bin: process.execPath, 앞인자: [아무것도안함] }), /로컬 렌더 결과가 없다/);
  assert.equal(fs.readFileSync(path.join(집, 'out', 'o.png'), 'utf8'), 'OLD', '옛 결과를 되돌린다');
  assert.equal(fs.existsSync(출력), false, '옛 결과를 출력으로 내보내지 않는다');
  assert.throws(() => 블.로컬대체실행(옵션, 집, '시험', { 로컬bin: process.execPath, 앞인자: [실패함] }), /렌더 실패\(종료 3\)/);
  assert.equal(fs.readFileSync(path.join(집, 'out', 'o.png'), 'utf8'), 'OLD');
  assert.deepEqual(fs.readdirSync(path.join(집, 'out')), ['o.png'], '.stale 임시 자리가 남지 않는다');
  // 성공하면 새 결과를 내고 옛 결과 임시 자리는 지운다
  const 새로 = path.join(집, 'new.cjs');
  fs.writeFileSync(새로, "require('fs').writeFileSync('out/o.png','NEW');");
  const 로그 = console.log; console.log = () => {};
  try { assert.equal(블.로컬대체실행(옵션, 집, '시험', { 로컬bin: process.execPath, 앞인자: [새로] }), 0); } finally { console.log = 로그; }
  assert.equal(fs.readFileSync(출력, 'utf8'), 'NEW');
  assert.deepEqual(fs.readdirSync(path.join(집, 'out')), ['o.png']);
});

test('폴더원자교체: 새 폴더를 넣고 옛 폴더를 지우며, 두 번째 이름 바꾸기가 실패하면 옛 폴더를 되돌린다', (t) => {
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), '일꾼블렌더-교체-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  const 대상 = path.join(집, 'frames'), 임시 = path.join(집, 'frames.tmp');
  fs.mkdirSync(대상); fs.writeFileSync(path.join(대상, 'old.png'), 'old');
  fs.mkdirSync(임시); fs.writeFileSync(path.join(임시, 'new.png'), 'new');
  // 두 번째 rename(임시 → 대상)만 실패시킨다
  let n = 0;
  const rename = (a, b) => { n++; if (n === 2) throw Object.assign(new Error('EPERM 시험'), { code: 'EPERM' }); return fs.renameSync(a, b); };
  assert.throws(() => 블.폴더원자교체(임시, 대상, { rename }), /EPERM 시험/);
  assert.deepEqual(fs.readdirSync(대상), ['old.png'], '옛 폴더가 원래 자리로 돌아온다');
  assert.deepEqual(fs.readdirSync(집).sort(), ['frames', 'frames.tmp'], '.old 자리가 남지 않는다');
  assert.equal(블.폴더원자교체(임시, 대상), path.resolve(대상));
  assert.deepEqual(fs.readdirSync(대상), ['new.png']);
  assert.deepEqual(fs.readdirSync(집), ['frames']);
  // 대상이 없을 때도 넣는다
  const 새임시 = path.join(집, 'n.tmp'); fs.mkdirSync(새임시);
  블.폴더원자교체(새임시, path.join(집, 'n'));
  assert.ok(fs.existsSync(path.join(집, 'n')));
});

test('원격정리명령 · 버린작업치우기줄: 뿌리 치환이 안 되면(일꾼렌더 형식 변경) 예외를 던진다', () => {
  const 렌더 = require('../tools/일꾼렌더.js');
  const 원래정리 = 렌더.원격정리명령, 원래치우기 = 렌더.버린작업치우기줄;
  try {
    렌더.원격정리명령 = (id) => `dir=~/render-jobs/${id}; rm -rf "$dir"`;
    assert.throws(() => 블.원격정리명령('b-1-aa'), /blender-jobs로 바꾸지 못했다/);
    렌더.버린작업치우기줄 = () => 'for x in /srv/jobs/*; do :; done';
    assert.throws(() => 블.버린작업치우기줄('b-1-aa'), /blender-jobs로 바꾸지 못했다/);
  } finally { 렌더.원격정리명령 = 원래정리; 렌더.버린작업치우기줄 = 원래치우기; }
  assert.ok(블.원격정리명령('b-1-aa').startsWith('d=~/blender-jobs/b-1-aa;'));
});

test('직접실행인가: 링크를 거쳐 띄워도 realpath로 같은 파일이면 참이다', (t) => {
  const 진짜 = require.resolve('../tools/일꾼블렌더.js');
  assert.equal(블.직접실행인가(진짜, 진짜), true);
  assert.equal(블.직접실행인가(undefined, 진짜), false);
  assert.equal(블.직접실행인가(path.join(path.dirname(진짜), '없음.js'), 진짜), false);
  const 집 = fs.mkdtempSync(path.join(os.tmpdir(), '일꾼블렌더-링크-'));
  t.after(() => fs.rmSync(집, { recursive: true, force: true }));
  const 링크 = path.join(집, 'tools');
  try { fs.symlinkSync(path.dirname(진짜), 링크, process.platform === 'win32' ? 'junction' : 'dir'); } catch (e) { t.skip(`링크를 만들 수 없음: ${e.code}`); return; }
  assert.equal(블.직접실행인가(path.join(링크, '일꾼블렌더.js'), 진짜), true);
});
