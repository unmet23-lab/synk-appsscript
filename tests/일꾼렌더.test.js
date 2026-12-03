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
  const ok = 렌더.인자파싱(['docs/편', '--컴포지션', 'MainComp', '--출력', 'out.mp4', '--동시', '24']);
  assert.equal(ok.컴포지션, 'MainComp');
  assert.equal(ok.동시, 24);
  assert.equal(렌더.인자파싱(['--점검', '--json']).점검, true);
  assert.throws(() => 렌더.인자파싱([]), /지정해 주세요/);
  assert.throws(() => 렌더.인자파싱(['docs/편', '--컴포지션', 'Main;id', '--출력', 'a.mp4']), /형식이 올바르지 않다/);
  assert.throws(() => 렌더.인자파싱(['docs/편', '--컴포지션', 'Main', '--출력', 'a.mp4', '--동시', '64']), /1~32/);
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
