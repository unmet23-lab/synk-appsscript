'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// 등록한 별도 SSD만 쓴다. 사용자 지정 TEMP와 파일시스템 자체를 확인하는 시험은 그대로 둔다.
function 전용폴더(prefix, env = process.env, temp = os.tmpdir(), platform = process.platform) {
  if (platform !== 'win32' || !env.LOCALAPPDATA) return null;
  const rel = path.win32.relative(path.win32.join(env.LOCALAPPDATA, 'Temp'), temp);
  if (rel && !/^synk-local-qa-[a-z0-9]{6}$/i.test(rel)) return null;
  const { 격리전용부모 } = require('../../tools/일꾼시험.js');
  const parent = 격리전용부모(path.resolve(__dirname, '../..'), env);
  if (!parent) return null;
  try { return fs.mkdtempSync(path.join(parent, prefix)); }
  catch { return null; } // 확인 직후에도 여유 공간이나 쓰기 권한이 달라질 수 있다.
}

// Playwright가 프로필을 만드는 곳은 브라우저가 아닌 부모 Node의 os.tmpdir()이다.
// 파일별로 분리된 node --test 자식에서 시작할 때만 바꾸고, 프로필 생성과 정리는 Playwright에 맡긴다.
async function withBrowserTemp(launch) {
  if (process.env.NODE_TEST_CONTEXT !== 'child-v8') return launch();
  const dir = 전용폴더('synk-browser-');
  if (!dir) return launch();
  // 브라우저 자체에는 원래 환경을 준다. Edge의 cv_debug.log 등도 원래 위치를 유지한다.
  const original = { ...process.env };
  const { TEMP, TMP } = process.env; // Windows 환경 변수 이름은 대소문자를 구분하지 않는다.
  process.once('exit', () => {
    try { fs.rmdirSync(dir); } // 실패 자료나 열린 파일이 남은 폴더는 지우지 않는다.
    catch (e) { if (e.code !== 'ENOENT') console.warn('브라우저 시험 임시 폴더 보존', dir, e.code); }
  });
  try {
    process.env.TEMP = process.env.TMP = dir;
    return await launch(original);
  } finally {
    for (const [key, value] of Object.entries({ TEMP, TMP })) {
      if (process.env[key] !== dir) continue;
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
module.exports = { 전용폴더, withBrowserTemp };
