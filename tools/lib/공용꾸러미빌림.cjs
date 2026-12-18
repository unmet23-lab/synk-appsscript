'use strict';
/* 공용 꾸러미 빌림 — 워크트리에서 도는 관련 시험이 하위 꾸러미 전용 의존성을 공용 작업본에서 빌려 찾게 한다(2026-12-18).
 *
 * 왜: 백업 엔진(experiences/solo-backup-rust/engine)과 옛 백업(experiences/solo-backup)은 제 package.json(tar-stream · jose)과 제 node_modules를
 *   쓴다. 워크트리의 뿌리 의존성은 워크트리들 바깥에 둔 공용 연결(D:\SYNK-worktrees\SYNK-appsscript\node_modules)로 위로 걸어 풀리지만, 두 꾸러미의
 *   의존성은 공용 작업본의 그 폴더 안에만 있다. 그래서 새 워크트리에서 엔진 시험이 관련 시험으로 뽑히면 「Cannot find module 'tar-stream'」
 *   (jose는 ERR_MODULE_NOT_FOUND)으로 깨져 push가 멈췄다(12-18 세 번). 손 고침은 워크트리 안에 정션을 잇는 것이었지만, 정션이 든 워크트리를
 *   통째로 지우면 공용 node_modules까지 지워질 수 있다(현장노트 git 「junction이 든 워크트리」).
 *   12-19부터 새 Atlas 엔진(packages/atlas)의 ts-fsrs도 같은 길로 빌린다. 엔진 원천을 경로로 부르는 WORLD 새 길 · 게임 시험이 새 사본에서
 *   「Cannot find package 'ts-fsrs'」로 깨졌다(11-15부터, 현장노트 git 「ts-fsrs」 절). 같은 날 desktop(Electron 꾸러미)도 더했다. 앱 워크트리에서
 *   desktop 원천을 바꾼 올리기의 시험이 「Cannot find module '@electron/asar'」로 깨졌다(12-18 두 번, 아래 빌릴꾸러미).
 * 어떻게: 워크트리에는 아무것도 만들지 않는다. 그 판의 시험 자식에 미리 읽기 훅(공용꾸러미빌림훅.cjs)을 NODE_OPTIONS로 걸어, 그 꾸러미 폴더
 *   안 파일이 꾸러미 이름으로 모듈을 찾을 때만 공용 작업본의 같은 꾸러미 node_modules를 꾸러미의 node_modules 바로 다음 자리에 더한다. 정션이
 *   있었다면 찾았을 바로 그 자리이고(require와 import 모두), 상대 경로 파일과 꾸러미 밖 파일의 찾기는 그대로다.
 * 언제: 뿌리가 공용 작업본이 아닌 사본(워크트리 · 예약 사본)이고, 사본에 그 꾸러미의 package.json은 있는데 node_modules가 아예 없고(정션이든
 *   실제 폴더든 있으면 손대지 않는다), 공용 작업본에는 그 node_modules 폴더가 있고, 고른 시험 가운데 그 꾸러미를 쓰는 시험이 있을 때만.
 *   격리 사본(관련시험 격리커밋)은 커밋 그대로 npm ci하고 모듈 경계를 거므로 관련시험.js가 부르지 않는다.
 *   빌린 판은 공용 작업본에 깔린 판을 쓴다. 꾸러미의 package-lock.json을 바꾸는 push는 그 워크트리의 꾸러미 폴더에서 npm ci로 실제 폴더를 깔면
 *   빌리지 않고 그 판으로 돈다(CI는 늘 그 폴더에서 npm ci한다).
 */
const fs = require('node:fs');
const path = require('node:path');
const { 공용작업본 } = require('./공용작업본.js');

/** 빌릴 꾸러미 — 꾸러미: 제 package.json과 node_modules가 있는 폴더 · 묶음: 그 꾸러미를 쓰는 시험이 사는 폴더 · 표시: 이 글을 적은 시험도 그 꾸러미를
 *  쓴다고 본다(없으면 묶음 폴더 이름 — desktop 시험이 엔진 파일을 path.join으로 부른다). 두 백업 꾸러미는 tar-stream · jose를 제 node_modules에만
 *  두고, CI도 그 폴더에서 따로 npm ci한다(conditional-qa · wide-tests). 엔진 파일을 바꾸면 옛 백업(experiences/solo-backup)의 시험도 같이 뽑힌다.
 *  새 Atlas 엔진(packages/atlas)은 ts-fsrs를 제 node_modules에만 두고 CI wide-tests의 experiences 묶음이 그 폴더에서 npm ci한다. 폴더 이름 atlas는
 *  얼린 옛 엔진(atlas/)만 부르는 시험 수백 개에도 적혀 있어, 엔진 원천을 경로로 부르는 시험에 든 'packages/atlas'로 가린다.
 *  desktop(12-19)은 electron · @electron/asar · @electron/fuses · plist · resedit 따위를 제 node_modules에만 둔다. 빌리면 require('electron')이 공용
 *  작업본에 깔린 Electron 실행 파일 자리를 돌려주고(정션 때와 같은 판), 시험이 띄운 Electron 본 프로세스도 NODE_OPTIONS로 이 훅을 받아 desktop 안
 *  파일이 같은 자리에서 찾는다. 표시 없이 묶음 이름으로 가리므로 글에 desktop을 적은 desktop 밖 시험(12-19에 150개)이 든 판에도 훅이 붙는다. 훅은
 *  desktop 폴더 안 파일의 찾기만 바꾸므로 그 판의 다른 찾기는 그대로이고, path.join으로 desktop 파일을 부르는 뿌리 시험도 함께 빌린다.
 *  이 빌림은 Node의 모듈 찾기만 바꾼다. esbuild 같은 묶음 도구는 제 방식으로 node_modules를 찾으므로 빌림으로 살지 않는다 — experiences/synk-account는
 *  정션으로 이으면 esbuild가 사본 밖 모듈을 거절해(PLATFORM_DEPENDENCY_OUTSIDE_SNAPSHOT, 현장노트 git 11-27) 그 폴더에서 npm ci한다. Atlas 엔진을
 *  esbuild로 묶는 길(packages/atlas/tools/build.mjs, WORLD 앱 서버의 local-atlas.mjs)도 ts-fsrs를 못 찾는다(서버는 엔진 없이 뜬다). esbuild는 뿌리
 *  꾸러미라 desktop 안에서도 전처럼 뿌리 것을 찾고, desktop의 findEsbuild(build-renderer-bundle)는 찾은 esbuild가 그 자리 제 node_modules 안에
 *  있어야 받으므로 빌림으로 바뀌지 않는다.
 *  다른 꾸러미(tools/공모최종조립 · 영상 따위)는 그 시험이 사본에서 모듈을 못 찾아 깨지는 것을 보고, 빌림으로 사는지 시험으로 확인한 뒤에 더한다. */
const 빌릴꾸러미 = Object.freeze([
  Object.freeze({ 꾸러미: 'experiences/solo-backup-rust/engine', 묶음: 'experiences/solo-backup-rust' }),
  Object.freeze({ 꾸러미: 'experiences/solo-backup', 묶음: 'experiences/solo-backup' }),
  Object.freeze({ 꾸러미: 'packages/atlas', 묶음: 'packages/atlas', 표시: 'packages/atlas' }),
  Object.freeze({ 꾸러미: 'desktop', 묶음: 'desktop' }),
]);
const 환경이름 = 'SYNK_공용꾸러미빌림';
const 훅파일 = path.join(__dirname, '공용꾸러미빌림훅.cjs');
const 훅인자 = `--require "${훅파일.split(path.sep).join('/')}"`;
// 바깥 판이 건 훅 — 어느 사본의 도구가 건 것이든 벗긴다
const 훅인자무늬 = /\s*--require[= ]"[^"]*공용꾸러미빌림훅\.cjs"/g;
const 글한도 = 2 << 20;

// 모듈 찾기는 실제 경로로 한다(Node의 realpathSync와 같은 판)
const 실제경로 = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const 쪼갠경로 = (뿌리, rel) => path.join(뿌리, ...String(rel).split('/'));

/** 이 뿌리에서 빌릴 꾸러미 → [{ 꾸러미, 묶음, 표시, 내, 공용 }]. 내 · 공용은 사본과 공용 작업본의 꾸러미 폴더(실제 경로)다. */
function 빌림짝(root, { 공용 = 공용작업본(root), 꾸러미들 = 빌릴꾸러미 } = {}) {
  const 뿌리 = 실제경로(root), 메인 = 실제경로(공용);
  if (path.relative(뿌리, 메인) === '') return [];
  const 짝 = [];
  for (const x of 꾸러미들) {
    const 내 = 쪼갠경로(뿌리, x.꾸러미), 공용꾸러미 = 쪼갠경로(메인, x.꾸러미);
    if (!fs.existsSync(path.join(내, 'package.json'))) continue;
    // 정션 · 링크 · 실제 폴더 · 파일 무엇이든 있으면 Node의 찾기에 맡긴다 — 없을 때(ENOENT)만 빌린다
    try { fs.lstatSync(path.join(내, 'node_modules')); continue; } catch (e) { if (!e || e.code !== 'ENOENT') continue; }
    let st;
    try { st = fs.statSync(path.join(공용꾸러미, 'node_modules')); } catch { continue; }
    if (!st.isDirectory()) continue;
    const 내실제 = 실제경로(내), 공용실제 = 실제경로(공용꾸러미);
    // 사본의 꾸러미 폴더가 공용 작업본 그 자체(거울 사본의 정션 폴더)면 빌릴 것이 없다
    if (path.relative(내실제, 공용실제) === '') continue;
    짝.push({ 꾸러미: x.꾸러미, 묶음: x.묶음, 표시: x.표시, 내: 내실제, 공용: 공용실제 });
  }
  return 짝;
}

/** 고른 시험 가운데 이 묶음을 쓰는 시험이 있나 — 묶음 안의 시험이거나, 시험 글에 표시(없으면 묶음 이름, 예: solo-backup-rust)가 있다. */
function 쓰나(root, 시험, 묶음, 표시) {
  const 목록 = (시험 || []).map((t) => String(t).replace(/\\/g, '/').replace(/^\.\//, ''));
  if (목록.some((t) => t === 묶음 || t.startsWith(`${묶음}/`))) return true;
  const 이름 = 표시 || path.posix.basename(묶음);
  for (const t of 목록) {
    try {
      const p = 쪼갠경로(root, t);
      if (fs.statSync(p).size > 글한도) continue;
      if (fs.readFileSync(p, 'utf8').includes(이름)) return true;
    } catch { /* 못 읽는 시험은 건너뛴다 — 돌 때 그 시험이 깨진다 */ }
  }
  return false;
}

/** 바깥 판(이 판을 시험 속에서 부른 관련 시험)이 건 빌림을 벗긴다 — 받은 env를 고쳐 돌려준다. 이 판의 빌림은 이 판의 뿌리로 다시 정한다. */
function 벗기기(env) {
  delete env[환경이름];
  if (typeof env.NODE_OPTIONS === 'string') {
    const 앞 = env.NODE_OPTIONS.trim(), 남음 = env.NODE_OPTIONS.replace(훅인자무늬, '').trim();
    if (남음 !== 앞) { if (남음) env.NODE_OPTIONS = 남음; else delete env.NODE_OPTIONS; }
  }
  return env;
}

/** 관련 시험 자식에 더할 환경 → { SYNK_공용꾸러미빌림, NODE_OPTIONS } 또는 빌릴 것이 없으면 null. NODE_OPTIONS는 받은 env의 값 뒤에 훅을 붙인 값이다. */
function 빌림환경({ root, 시험 = [], env = process.env, 공용, 꾸러미들 } = {}) {
  const 짝 = 빌림짝(root, { ...(공용 ? { 공용 } : {}), ...(꾸러미들 ? { 꾸러미들 } : {}) }).filter((x) => 쓰나(root, 시험, x.묶음, x.표시));
  if (!짝.length) return null;
  return {
    [환경이름]: JSON.stringify(짝.map((x) => [x.내, x.공용])),
    NODE_OPTIONS: [env.NODE_OPTIONS, 훅인자].filter(Boolean).join(' '),
  };
}

module.exports = { 빌릴꾸러미, 환경이름, 훅파일, 훅인자, 빌림짝, 쓰나, 벗기기, 빌림환경 };
