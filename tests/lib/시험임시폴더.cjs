'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// 화면 시험에는 원격 실행기와 사내 도구를 불러오지 않는다. 일꾼 시험이 등록한 폴더의
// 식별값만 읽어서, 그 폴더가 그대로 있고 실제로 별도 드라이브일 때 사용한다.
function 등록경로(local, temp, io = fs) {
  const win = path.win32;
  try {
    const saved = JSON.parse(io.readFileSync(win.join(local, 'synk', 'isolated-test-root.json'), 'utf8'));
    const p = saved.dir;
    if (saved.version !== 1 || typeof p !== 'string' || !/^[a-z]:\\/i.test(p) || win.dirname(p) === p ||
        win.parse(p).root.toLowerCase() === win.parse(temp).root.toLowerCase() ||
        io.realpathSync.native(p) !== p) return null;
    const rel = win.relative(path.resolve(__dirname, '../..'), p);
    if (!win.isAbsolute(rel) && !rel.startsWith('..\\')) return null;
    const dir = io.lstatSync(p, { bigint: true });
    if (!dir.isDirectory() || dir.isSymbolicLink() || !dir.ino || String(dir.dev) !== saved.dev ||
        String(dir.ino) !== saved.ino || String(dir.birthtimeNs) !== saved.birthtimeNs) return null;
    const space = io.statfsSync(p);
    return space.bavail * space.bsize >= 12 * 1024 ** 3 ? p : null;
  } catch { return null; }
}

// 등록한 별도 SSD만 쓴다. 사용자 지정 TEMP와 파일시스템 자체를 확인하는 시험은 그대로 둔다.
function 전용폴더(prefix, env = process.env, temp = os.tmpdir(), platform = process.platform) {
  if (platform !== 'win32' || !env.LOCALAPPDATA) return null;
  if (/^(?:0|false|off|끔)$/i.test(String(env.SYNK_LOAD_GUARD ?? '').trim())) return null;
  const rel = path.win32.relative(path.win32.join(env.LOCALAPPDATA, 'Temp'), temp);
  if (rel && !/^synk-local-qa-[a-z0-9]{6}$/i.test(rel)) return null;
  const parent = module.exports.등록경로(env.LOCALAPPDATA, temp);
  if (!parent) return null;
  try { return fs.mkdtempSync(path.join(parent, prefix)); }
  catch { return null; } // 확인 직후에도 여유 공간이나 쓰기 권한이 달라질 수 있다.
}

// 설치되지 않은 브라우저를 시도하면 Playwright가 빈 폴더만 남기기도 한다.
// 이 실행의 바로 아래에서만 빈 폴더를 지운다. 파일과 실패 자료는 건드리지 않는다.
function 빈폴더정리(dir) {
  if (!fs.lstatSync(dir).isDirectory() || fs.realpathSync.native(dir) !== dir) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && /^(?:playwright_chromiumdev_profile|playwright-artifacts)-[a-z0-9]{6}$/i.test(entry.name)) {
      fs.rmdirSync(path.join(dir, entry.name));
    }
  }
  fs.rmdirSync(dir);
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
    try { 빈폴더정리(dir); }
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
module.exports = { 등록경로, 전용폴더, withBrowserTemp, 빈폴더정리 };
