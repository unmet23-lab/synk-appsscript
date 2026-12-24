'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const 도우미 = require.resolve('../tools/lib/공용임시.js');
const { 공용임시 } = require(도우미);

test('임시 폴더를 딴 곳으로 돌린 창에서도 예약과 같은 자리를 준다', () => {
  const 딴곳 = path.join(os.tmpdir(), '딴-임시');
  const 몸 = "console.log(JSON.stringify([require('node:os').tmpdir(), require(process.argv[1]).공용임시()]))";
  const [창임시, 함께] = JSON.parse(execFileSync(process.execPath, ['-e', 몸, 도우미],
    { env: { ...process.env, TEMP: 딴곳, TMP: 딴곳, TMPDIR: 딴곳 }, encoding: 'utf8', windowsHide: true }));
  assert.equal(창임시, 딴곳);
  assert.equal(함께, process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA, 'Temp') : 딴곳);
});

test('LOCALAPPDATA가 없으면 지금 임시 폴더를 준다', () => {
  assert.equal(공용임시({}), os.tmpdir());
});

test('창 안팎이 함께 보는 잠금은 os.tmpdir()에 두지 않는다', () => {
  const 잠금 = /os\.tmpdir\(\),\s*(?:'synk-(?:naver-clip\.lock|agy-inflight|reels-dm-locks|gate-locks|finish-locks|' \+ app)|`(?:yt-loc-|synk-수요스캔-))/;
  assert.match("path.join(os.tmpdir(), 'synk-' + app + '-start.lock.sqlite')", 잠금);
  assert.match('path.join(os.tmpdir(), `yt-loc-${id}.lock`)', 잠금);
  for (const f of ['네이버클립/lib/설정.js', '티스토리세션유지.js', 'lib/브라우저시작.cjs', 'lib/agy계정.js', '릴스DM자동연결.js', 'lib/릴스DM폴더준비.js',
    'lib/sns-adapters/youtube.cjs', '수요스캔/스캔.js', '관문본보기.js', 'vfx/마감레일.mjs']) {
    const 글 = fs.readFileSync(path.join(__dirname, '..', 'tools', ...f.split('/')), 'utf8');
    assert.doesNotMatch(글, 잠금, f);
    assert.match(글, /공용임시\(\)/, f);
  }
});
