#!/usr/bin/env node
'use strict';
/* 관련시험 — push 전에 바꾼 경로를 실제로 읽는 시험만 골라 돌린다 (2026-10-21). 바로올리기가 --실행 때 부른다.
 *
 *   node tools/관련시험.js <경로…>                       고른 시험과 까닭만 보인다
 *   node tools/관련시험.js <경로…> --돌리기              고른 시험을 돌린다(하나라도 깨지면 종료 1)
 *   node tools/관련시험.js 지도 --trace <기록 폴더> --out <파일>   읽기 기록으로 지도를 만든다(syntax-check.yml이 run마다)
 *   node tools/관련시험.js 지도받기                      최신 master CI의 지도를 받아 둔다(바로올리기는 6시간마다 저절로)
 *
 * 왜 있나: 10-21 master CI를 50회 연속 빨갛게 한 커밋은 시험을 한 번도 안 돌리고 올라갔다. 루트 시험 전체는 이 PC에서 5~10분이라
 *   push마다 돌리기 어렵다. 그런데 깨진 시험(지면폰트 ⑦)은 파일 이름을 부르지 않고 «추적 HTML 전부»를 훑는 자라서, 이름으로 고르면
 *   놓친다. 그래서 CI가 시험마다 실제로 읽은 파일(tools/ci읽기기록.cjs)을 지도로 남기고, 그 지도로 고른다.
 *
 * 고르는 법(넓게 — 몇 초 더 도는 편이 CI에서 깨지는 것보다 싸다):
 *   ① 바꾼 경로가 CI가 도는 시험 파일이면 그 시험.
 *   ② 지도: 그 시험(과 그 시험이 띄운 자식)이 바꾼 파일을 읽거나 쟀거나, 그 파일이 든 폴더를 나열했거나, `git ls-files`의 무늬에 걸리면.
 *   ③ 시험에 적힌 경로와 파일 이름을 대조한다. 다른 이름의 일부와 흔한 이름 단독 표기는 제외한다.
 *      시험에서 시작하는 상대 모듈 참조도 따라가므로 도우미를 거치는 시험은 읽기 지도가 없어도 고른다.
 *      읽기 지도가 아는 시험은 문서(.md)를 지도의 「읽음」으로만 고른다(12-22, 고르기의 적기만함).
 *      ②의 폴더 나열과 무늬는 파일이 새로 생기거나 없어진 때만 본다(12-22, 고르기의 내용만).
 *      기록 전용 경로(트랙·결정·현장노트 …)는 글로 고르지 않는다(10-22). 내커밋·바로올리기·짝검사 시험은 트랙 경로를 가짜 저장소의
 *      파일 이름으로만 적는데도 트랙을 같이 올리는 push마다 이 규칙에 붙었고, PC가 바쁠 때 내커밋·바로올리기는 각 11분 남짓 걸렸다
 *      (현장노트 시험_화면확인).
 *      그 경로는 ② 지도의 「읽음」과, 지도가 모르는 시험(지도를 못 받았거나 지도 뒤에 생긴 시험)이면 records-check.yml이 도는
 *      시험으로 고른다 — 기록 전용 경로를 실제로 읽는 시험은 그 목록에 있어야 CI가 초록이다(읽기 대조 ②, tools/ci읽기대조.cjs).
 *   ④ 조건부 등록부(11-12): tools/conditional-qa/cases.json에 적힌 시험 파일 · 그 폴더 · conditional-qa.yml을 바꾸면 등록을 보는
 *      tests/conditional-qa.test.cjs를 같이 고른다. ①~③의 후보에는 syntax-check와 ci넓은시험의 모든 묶음이 들어가며,
 *      이 규칙은 조건부 등록의 연결을 추가한다 — PC에만 있는 도구로 도는 시험을 등록 없이 넣은 push가 세 번(11-09 · 11-10 · 11-11)
 *      syntax-check를 20 · 31 · 33회 빨갛게 했다.
 *   고른 시험 가운데 몇 단계 건너서만 이어진 것은 결과의 「간접」에 따로 적는다(12-19, 간접시험). 바로올리기는 push 전에 간접을 빼고 push 뒤 GitHub에
 *   맡긴다 — 핵심 경로를 바꿨거나 GitHub에 맡길 수 없으면 다 돈다(tools/lib/올리기전좁히기.cjs). 이 도구를 손으로 부르면 고른 시험을 모두 돈다.
 *   기록 전용 경로만 바꾼 push는 고르지 않는다 — CI도 그 push에는 무거운 검사를 안 띄운다(records-check가 돈다).
 *   성긴(sparse) 사본이 규칙으로 받지 않은 워크플로 파일은 색인의 판으로 읽는다(12-01, 아래 흐름글) — 그전에는 .github 없는 작은 사본이
 *   트랙 한 줄에도 넓게 골라, 그 사본에 없는 파일로 깨지고 --시험건너뜀으로 올라갔다(현장노트 git_줄끝_잠금 11-14).
 * 돌리기: 시험 파일마다 node --test --test-reporter=tap을 따로 돌린다(tools/lib/관련시험몰이.cjs — 11-26). 한도에 끊겨도 끝난 파일의 판정은
 *   그 실행기의 종료 코드와 온전한 TAP이다. 워크트리에서는 CI=1이다(git 밖 로컬 자료를 읽는 시험이 건너뛴다 — 현장노트 시험_화면확인).
 *   공용 작업본에서는 주지 않는다. 이번 push로 처음 들어가는 파일은 SYNK_새파일로 넘긴다(git ls-files로 훑는 시험이 보게, 10-22).
 *   한 PC에서 동시에 도는 관련 시험은 자리 파일로 둘까지다(아래 「자리」 — 기다린 시간은 30분 한도에 안 든다, 10-22).
 *   원천과 짝 파일(생성물·사본)이 어긋난 push는 이 시험이 아니라 tools/짝검사.js가 먼저 막는다(CI의 시험 밖 단계까지).
 * 깨진 시험이 공용 작업본의 남의 미커밋을 읽었나: 바로올리기가 지도로 가르고, 지도에 없는 시험은 불러오는파일(그 시험과 require·import로
 *   닿는 모듈)로 본다(10-31 — 그전에는 다 읽는다고 봐서 처음 넣은 시험이 깨진 채 올라갔다).
 * 지도는 공용 git 폴더 안(<git-common-dir>/synk-관련시험/지도.json)에 두어 저장소에는 안 들어간다. 경로는 모두 저장소 기준이다.
 */
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');

const { checkSyntax } = require('./lib/cortex-syntax.cjs');
const { tap실패, 까닭줄수 } = require('./lib/tap실패.js');
const { runNativeCommandSync, nativeResult } = require('./lib/cortex-native-bridge.cjs');

const 무거운 = '.github/workflows/syntax-check.yml';
const 기록흐름 = '.github/workflows/records-check.yml';
const 등록부 = 'tools/conditional-qa/cases.json';
const 등록시험 = 'tests/conditional-qa.test.cjs';
const 등록흐름 = '.github/workflows/conditional-qa.yml';
const 지도이름 = 'test-read-map';
const 지도파일이름 = 'test-read-map.json';
const 받기간격ms = 6 * 3600e3;
const 받기쉼ms = 30 * 60e3; // 받기에 실패하면(아직 artifact가 없거나 gh가 안 되면) 이만큼은 다시 묻지 않는다
const 받기전체ms = 120e3; // 실행 목록을 받은 뒤 지도 내려받기 전체에 쓰는 시간 상한
const 문서끝 = /\.(?:md|css|html|txt)$/i;
const 흔한이름 = new Set(['index.html', 'index.js', 'index.mjs', 'index.cjs', 'README.md', 'package.json', 'package-lock.json', 'main.js', 'app.js', 'app.mjs',
  'core.mjs', 'SKILL.md', 'style.css', 'styles.css', 'config.json', 'server.mjs', '기획.md', '준비.json', '게시결과.json', '성과.json', 'manifest.json', '.gitignore',
  'paused.json', '목록.json', '상태.json', '결과.json', '기록.jsonl', '설계.md', 'settings.json', 'docs.json', 'policy.json', 'cases.json',
  // 편마다의 검사 장부(12-17) — 바로올리기가 편을 올릴 때 함께 싣는다. 시험은 이 이름을 임시 편의 장부로만 적어, 이름으로 고르면 무관한
  // 최종본검사 시험(영상을 굽는 51건)까지 제작 push마다 끌려온다. 실제 장부를 읽는 시험은 지도(읽음 · 폴더 나열 · git 무늬)가 고른다.
  '검사이력.jsonl']);
const 흔한폴더 = new Set(['src', 'lib', 'bin', 'tests', 'test', 'assets', 'public', 'dist', 'utils', 'kit', 'js', 'css', 'qa', 'scripts', 'docs']);
const 변수분리허용 = new Set(['app.mjs', 'core.mjs', 'SKILL.md']);

const 상대 = (full, root) => {
  const rel = path.relative(root, full);
  if (rel === '') return '.';
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
};
const 뺄경로 = (rel) => rel === '.git' || rel.startsWith('.git/') || /(^|\/)node_modules(\/|$)/.test(rel);

function git(root, args, timeout = 30000) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 256 << 20, timeout });
  return r.status === 0 ? String(r.stdout) : null;
}

/** 성긴(sparse) 사본이 규칙으로 받지 않은 경로인가 — 셋이 다 맞을 때만 그렇다(12-01 GPT GA2): sparse-checkout이 켜져 있고,
 *  색인에서 skip-worktree이고, 그 경로가 sparse 규칙 밖이다. 손으로 `update-index --skip-worktree`만 건 파일은 아니다.
 *  규칙을 묻는 `sparse-checkout check-rules`(git 2.41부터)를 못 부르면 모르는 것이니 아니라고 본다. */
function 성긴사본이뺀(root, rel) {
  if ((git(root, ['config', '--bool', 'core.sparseCheckout'], 10000) || '').trim() !== 'true') return false;
  if (!/^S /m.test(git(root, ['ls-files', '-t', '--', rel], 10000) || '')) return false;
  const r = spawnSync('git', ['-c', 'core.quotepath=false', 'sparse-checkout', 'check-rules'],
    { cwd: root, input: `${rel}\n`, encoding: 'utf8', windowsHide: true, timeout: 10000 });
  return r.status === 0 && !String(r.stdout).split(/\r?\n/).includes(rel);
}

/** 워크플로 글 — 작업본에 있으면 그 파일이고, 성긴(sparse) 사본이 규칙으로 받지 않은 파일이면 색인의 판이다(12-01).
 *  HEAD가 아니라 색인을 읽는다 — 그 사본에서 `git add`한 워크플로 변경을 놓치지 않게(GPT GA1). 고치지 않은 사본은 색인이 HEAD와 같다.
 *  작업본에서 지운 파일은 되살리지 않는다 — 못 읽은 것으로 던져 부르는 쪽이 예전처럼 넓게 고른다. */
function 흐름글(root, rel) {
  try { return fs.readFileSync(path.join(root, rel), 'utf8'); } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    if (!성긴사본이뺀(root, rel)) throw e;
    const 글 = git(root, ['show', `:${rel}`], 10000);
    if (글 === null) throw e;
    return 글;
  }
}

/** syntax-check.yml이 `node --test`에 넘기는 시험 무늬(tests/*.test.js 꼴) — 못 읽으면 tests/*.test.js. */
function CI시험무늬(root) {
  let yaml = '';
  try { yaml = 흐름글(root, 무거운); } catch { /* 아래 기본 */ }
  const 무늬 = [...new Set([...yaml.matchAll(/node --test[^\n]*/g)].flatMap((m) => [...m[0].matchAll(/tests\/\*\.test\.[a-z]+/g)].map((x) => x[0])))];
  return 무늬.length ? 무늬 : ['tests/*.test.js'];
}
const 무늬식 = (무늬) => new RegExp('^' + 무늬.replace(/[.+^$()|\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$');

/** 확장자·제품 목록을 복제하지 않고 넓은 CI 실행기의 실제 묶음 판정과 합친다. */
function CI시험판정(root) {
  const 식들 = CI시험무늬(root).map(무늬식);
  const 넓은 = Object.values(require('./ci넓은시험.js').묶음들);
  return (p) => !뺄경로(p) && !p.split('/').some((part) => part === '..' || part === '.') &&
    (식들.some((식) => 식.test(p)) || 넓은.some((맞음) => 맞음(p)));
}
function 시험파일있나(root, p) {
  try { return fs.statSync(path.join(root, p)).isFile(); } catch { return false; }
}

/** git이 추적하는 파일들. 못 읽으면 던진다 — 빈 목록을 주면 고르기가 바꾼 시험 말고는 하나도 못 고르고 「없음」으로 끝나 시험 없이 올라간다
 *  (12-10 아주 바쁜 PC에서 30초를 넘겨 실제로 0개가 나왔다). 그래서 이 한 번은 더 오래 기다린다(한가할 때 1초 남짓).
 *  던지는 오류의 고치는법은 바로올리기가 멈춘 까닭 아래에 그대로 보인다. */
function 추적목록(root, 부르기 = spawnSync) {
  const 한도 = 120000;
  const r = 부르기('git', ['-c', 'core.quotepath=false', 'ls-files', '-z'], { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 256 << 20, timeout: 한도 });
  if (r.status === 0) return String(r.stdout).split('\0').filter(Boolean);
  const 늦음 = r.error?.code === 'ETIMEDOUT';
  const 까닭 = 늦음 ? `git ls-files가 ${한도 / 1000}초 안에 답하지 않았다` : `git ls-files 실패: ${String(r.stderr || r.error?.message || '').trim().split(/\r?\n/)[0] || `종료 ${r.status}`}`;
  throw Object.assign(new Error(`git이 추적하는 파일 목록을 읽지 못했다(${까닭})`), { 고치는법: [늦음
    ? 'PC가 아주 바빠 git이 늦었다. 덜 바쁠 때 같은 명령을 다시 돌린다'
    : `${root}에서 git ls-files가 되게 git 오류부터 고치고 같은 명령을 다시 돌린다`] });
}
/** CI가 도는 시험 파일 — 추적되고 지금 디스크에 있는 것. */
function CI시험목록(root, 맞음 = CI시험판정(root), 추적 = 추적목록(root)) {
  const 후보 = 추적.filter(p => 맞음(p));
  const 수 = new Map(), 목록 = new Map();
  for (const p of 후보) {
    const dir = path.posix.dirname(p);
    수.set(dir, (수.get(dir) || 0) + 1);
  }
  for (const [dir, count] of 수) {
    if (count < 16) continue;
    try {
      const 항목 = fs.readdirSync(path.join(root, dir), { withFileTypes: true });
      목록.set(dir, new Set(항목.filter(e => e.isFile()).map(e => e.name)));
    } catch { /* 폴더를 나열할 수 없으면 개별로 확인한다. */ }
  }
  // 심볼릭 링크, 대소문자 차이, 희소 사본에서 빠진 파일은 직접 확인한다.
  return 후보.filter(p => 목록.get(path.posix.dirname(p))?.has(path.posix.basename(p)) || 시험파일있나(root, p));
}

/** 조건부 등록부에 적힌 시험 파일들 — 등록부를 못 읽으면 null(그 파일로는 고르지 않는다). */
function 등록부파일들(root) {
  try { return new Set(JSON.parse(fs.readFileSync(path.join(root, 등록부), 'utf8')).cases.map((row) => row.file)); } catch { return null; }
}

/** 경로 하나가 기록 전용인가를 가르는 함수 — 그 경로만 바꾼 push가 무거운 검사를 안 띄우면(syntax-check.yml paths-ignore)
 *  기록 전용이다(ci읽기대조.cjs와 같은 판정). 목록을 못 읽으면 모두 기록 밖으로 본다(넓게 고른다).
 *  글: 작업본 대신 볼 syntax-check.yml의 글(올릴 커밋의 것). */
function 기록경로판정(root, 글 = null) {
  try {
    const { 푸시필터, 걸리나 } = require('./원격ci.js');
    const 필터 = 푸시필터(글 ?? 흐름글(root, 무거운));
    return (p) => 걸리나(필터, [p]) === false;
  } catch { return () => false; }
}

/** 기록 전용 경로뿐인가 — syntax-check.yml의 paths-ignore에 모두 걸리면 CI도 무거운 검사를 안 띄운다. */
function 기록전용인가(root, 바뀐, 글 = null) {
  return 바뀐.length > 0 && 바뀐.every(기록경로판정(root, 글));
}

/** records-check.yml이 도는 시험 — 기록 전용 경로를 실제로 읽는 시험은 모두 여기 있어야 한다(CI 읽기 대조 ②가 그 목록을 같은 식으로 읽는다). */
function 기록시험목록(root) {
  try {
    const { 시험목록 } = require('./ci읽기대조.cjs');
    return 시험목록(흐름글(root, 기록흐름));
  } catch { return []; }
}

// ── 지도 만들기(CI) ────────────────────────────────────────────────────────────

/** git ls-files 자식의 무늬(전부 훑으면 '*'). 저장소 밖에서 돈 git은 뺀다. */
function git무늬(spawn, root) {
  const 이름 = path.basename(String(spawn.command || '')).replace(/\.exe$/i, '');
  const args = spawn.args || [];
  if (이름 !== 'git' || !args.includes('ls-files')) return [];
  let cwd = spawn.cwd;
  for (let i = 0; i < args.length; i++) if (args[i] === '-C' && args[i + 1]) cwd = path.resolve(cwd || root, args[++i]);
  if (!cwd || 상대(cwd, root) === null) return [];
  if ([spawn.gitDir, spawn.gitWorkTree].some((p) => p && 상대(p, root) === null)) return [];
  const 앞 = 상대(cwd, root);
  const k = args.indexOf('--');
  const 뒤 = (k >= 0 ? args.slice(k + 1) : args.slice(args.indexOf('ls-files') + 1).filter((a) => !a.startsWith('-')));
  if (!뒤.length) return [앞 === '.' ? '*' : `${앞}/*`];
  // `.`·`dir/.`·`dir/`은 그 폴더 전부다 — 저장소 맨 위면 '*'(아르곤 10-22 P2)
  return 뒤.map((a) => {
    const 붙인 = (앞 === '.' ? a : `${앞}/${a}`).replace(/^\.\//, '').replace(/\/\.?$/, '');
    return 붙인 === '.' || 붙인 === '' ? '*' : 붙인;
  });
}

/** 기록들(ci읽기기록 json들)을 시험 파일별 {읽음, 폴더, 무늬}로 묶는다. 추적 파일·추적 파일이 든 폴더만 남긴다. */
function 지도만들기(기록들, root, 추적들) {
  const { 주인별, 인자경로 } = require('./ci읽기대조.cjs');
  const 추적 = new Set(추적들);
  const 폴더들 = new Set(['.']);
  for (const p of 추적) for (let d = path.posix.dirname(p); d !== '.' && !폴더들.has(d); d = path.posix.dirname(d)) 폴더들.add(d);
  const 시험 = {};
  for (const [주인, 목록] of 주인별(기록들, root)) {
    if (주인.startsWith('단계:')) continue;
    const 읽음 = new Set(), 폴더 = new Set(), 무늬 = new Set();
    for (const r of 목록) {
      for (const [p, 종류] of r.reads || []) {
        const rel = 상대(p, root);
        if (!rel || 뺄경로(rel)) continue;
        if (종류.includes('dir') && 폴더들.has(rel)) 폴더.add(rel);
        if (종류.some((k) => k !== 'dir') && 추적.has(rel)) 읽음.add(rel);
      }
      for (const s of r.spawns || []) {
        for (const rel of 인자경로(s, root)) if (추적.has(rel)) 읽음.add(rel);
        for (const m of git무늬(s, root)) 무늬.add(m);
      }
    }
    읽음.delete(주인);
    시험[주인] = { 읽음: [...읽음].sort(), 폴더: [...폴더].sort(), 무늬: [...무늬].sort() };
  }
  return 시험;
}

function 기록읽기(폴더) {
  const 결과 = [];
  for (const 이름 of fs.readdirSync(폴더)) {
    if (!이름.endsWith('.json')) continue;
    try { 결과.push(JSON.parse(fs.readFileSync(path.join(폴더, 이름), 'utf8'))); } catch { /* 깨진 기록은 건너뛴다 */ }
  }
  return 결과;
}

// ── 지도 받기·읽기(로컬) ───────────────────────────────────────────────────────

function 지도자리(root) {
  const g = git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir'], 10000);
  return g ? path.join(g.trim(), 'synk-관련시험') : null;
}

function 쓸지도인가(지도) {
  if (!지도 || typeof 지도 !== 'object' || Array.isArray(지도)) return false;
  const { 시험 } = 지도;
  if (!시험 || typeof 시험 !== 'object' || Array.isArray(시험)) return false;
  const 원형 = Object.getPrototypeOf(시험);
  return (원형 === Object.prototype || 원형 === null) && Object.keys(시험).length > 0;
}

/** 최신 master syntax-check run에서 지도 artifact를 받는다. GitHub 원격이 아니거나 gh가 안 되면 null.
 * 시험 단계 전에 멈춘 실행의 빈 지도가 온전한 지도를 덮지 않도록 건너뛴다.
 * 목록 조회와 별도로 내려받기는 한 번에 최대 60초, 전체 120초로 제한한다. */
function 지도받기(root, { gh = null, 시계 = Date.now } = {}) {
  const 자리 = 지도자리(root);
  if (!자리) return null;
  const 원격 = (git(root, ['remote', 'get-url', 'origin'], 10000) || '').trim().match(/github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i);
  if (!원격) return null;
  const repo = `${원격[1]}/${원격[2]}`;
  const 부르기 = gh || ((args, timeout) => {
    const r = spawnSync('gh', args, { cwd: root, encoding: 'utf8', windowsHide: true, timeout });
    return r.status === 0 ? String(r.stdout) : null;
  });
  const 목록 = 부르기(['run', 'list', '--repo', repo, '--workflow', 'syntax-check.yml', '--branch', 'master', '--status', 'completed', '--limit', '10', '--json', 'databaseId,headSha,createdAt'], 20000);
  let runs = [];
  try { runs = JSON.parse(목록 || '[]'); } catch { return null; }
  const 마감 = 시계() + 받기전체ms;
  for (const run of runs) {
    const 남은시간 = 마감 - 시계();
    if (남은시간 <= 0) break;
    const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-관련시험-'));
    try {
      if (부르기(['run', 'download', String(run.databaseId), '--repo', repo, '--name', 지도이름, '--dir', 임시], Math.min(60000, 남은시간)) === null) continue;
      const 받은 = path.join(임시, 지도파일이름);
      if (!fs.existsSync(받은)) continue;
      const 지도 = JSON.parse(fs.readFileSync(받은, 'utf8'));
      if (!쓸지도인가(지도)) continue;
      fs.mkdirSync(자리, { recursive: true });
      const 값 = { ...지도, run: run.databaseId, sha: run.headSha, 받은때: new Date().toISOString() };
      // 여러 세션이 같은 공용 git 폴더에 쓴다 — 임시 이름이 겹치지 않게
      const 임시파일 = path.join(자리, `지도.json.${process.pid}.${Date.now()}.tmp`);
      fs.writeFileSync(임시파일, JSON.stringify(값));
      fs.renameSync(임시파일, path.join(자리, '지도.json'));
      return 값;
    } catch { /* 다음 run */ } finally { fs.rmSync(임시, { recursive: true, force: true }); }
  }
  return null;
}

/** 받아 둔 지도(없거나 6시간 넘었으면 한 번 받아 본다). 못 구하면 null. */
function 지도읽기(root, { 받기 = true, 지금ms = Date.now(), gh = null } = {}) {
  const 자리 = 지도자리(root);
  let 지도 = null;
  try { 지도 = 자리 && JSON.parse(fs.readFileSync(path.join(자리, '지도.json'), 'utf8')); } catch { 지도 = null; }
  if (!쓸지도인가(지도)) 지도 = null;
  if (받기 && 자리 && (!지도 || 지금ms - Date.parse(지도.받은때) > 받기간격ms)) {
    const 쉼파일 = path.join(자리, '받기실패.txt');
    let 쉼 = 0;
    try { 쉼 = Date.parse(fs.readFileSync(쉼파일, 'utf8').trim()) || 0; } catch { 쉼 = 0; }
    if (지금ms - 쉼 >= 받기쉼ms) {
      const 받은 = 지도받기(root, { gh });
      if (받은) { 지도 = 받은; fs.rmSync(쉼파일, { force: true }); }
      else { try { fs.mkdirSync(자리, { recursive: true }); fs.writeFileSync(쉼파일, new Date(지금ms).toISOString()); } catch { /* 다음에 다시 */ } }
    }
  }
  return 지도;
}

// ── 고르기 ────────────────────────────────────────────────────────────────────

/** git pathspec → 식. 와일드카드가 없으면 그 파일이거나 그 폴더 아래 전부다(`git ls-files -- tests`는 tests/ 아래 모두). */
function git무늬식(무늬) {
  if (무늬 === '*') return /^/;
  const 글 = 무늬.replace(/\/+$/, '');
  const 식 = 글.replace(/[.+^$()|\\[\]{}]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return /[*?]/.test(글) ? new RegExp(`^${식}$`) : new RegExp(`^${식}(?:/.*)?$`);
}

/** 지도의 한 시험 칸이 이 경로를 읽나 — 읽은 파일 · 나열한 폴더(새 파일) · git 무늬. 까닭 글을 돌려주고, 아니면 null. */
function 읽나(칸, p) {
  if (!칸) return null;
  if ((칸.읽음 || []).includes(p)) return `읽음: ${p}`;
  const 위 = path.posix.dirname(p);
  if ((칸.폴더 || []).includes(위)) return `폴더 나열: ${위}`;
  const 걸린 = (칸.무늬 || []).find((m) => git무늬식(m).test(p));
  return 걸린 ? `git 무늬 ${걸린}: ${p}` : null;
}

// 마침표·붙임표·밑줄도 파일 이름에 들어간다. 예를 들어 foo.test.mjs는 test.mjs의 참조가 아니다.
const 이름문자 = '[\\p{L}\\p{M}\\p{N}_.-]';
const 식문자 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const 온이름 = (s) => new RegExp(`(?<!${이름문자})${식문자(s)}(?!${이름문자})`, 'u');
const 조각사이 = "(?:\\/|['\"`]\\s*,\\s*['\"`])";
function 글판정(p) {
  const 이름 = path.posix.basename(p);
  const 경로식 = p.includes('/') || !흔한이름.has(이름) ? 온이름(p) : null;
  const 세그 = p.split('/');
  // 전체 경로 세그먼트를 슬래시 또는 path.join 문자열 구분자로 이어 매칭해 다른 앞 폴더(other/feature/README.md) 오탐을 막는다.
  const 조각경로식 = 세그.length >= 2
    ? new RegExp(`(?<!${이름문자})${세그.map(식문자).join(조각사이)}(?!${이름문자})`, 'u')
    : null;
  // app.mjs · core.mjs · SKILL.md는 dir 변수를 거쳐 path.join(dir, 'SKILL.md')로 나눠 읽는 시험도 놓치지 않게 부모 폴더와 파일명 동시 출현을 본다.
  let 분리부모식 = null;
  let 분리이름식 = null;
  if (변수분리허용.has(이름) && 세그.length >= 2) {
    // SKILL.md는 바로 위 폴더(qa 등 짧은 이름 포함) 자체가 스킬 이름이므로 그대로 쓰고, app.mjs · core.mjs는 src 같은 공용 폴더를 건너뛴다.
    const 특유부모 = 이름 === 'SKILL.md'
      ? 세그[세그.length - 2]
      : [...세그.slice(0, -1)].reverse().find((s) => s.length >= 4 && !흔한폴더.has(s) && !s.startsWith('.'));
    if (특유부모 && !특유부모.startsWith('.')) {
      분리부모식 = 특유부모.length < 4
        ? new RegExp(`['"\`/]${식문자(특유부모)}['"\`/]`, 'u')
        : 온이름(특유부모);
      분리이름식 = 온이름(이름);
    }
  }
  const 이름식 = !흔한이름.has(이름) && 온이름(이름);
  const 확장자 = path.posix.extname(이름).toLowerCase();
  const 줄기 = path.posix.parse(이름).name;
  // ESM(.mjs)은 확장자 없는 import가 불가하므로 3~4자 한글 일반어('보내기' 등)는 경로 구분자(/) 또는 '+ .mjs' 문자열 조합일 때만 잡고, 영문 6자 이상과 5자 이상 한글은 기존대로 유지한다.
  const 짧은한글mjs = 확장자 === '.mjs' && /[가-힣]/.test(줄기) && 줄기.length >= 3 && 줄기.length < 5;
  // 문서와 화면 파일은 확장자를 빼고 부르지 않는다. profile.css를 고치면 주소 '/profile'을 적은 서버 시험이 붙었다(12-22).
  const 줄기식 = 이름식 && !문서끝.test(이름) && (짧은한글mjs
    ? new RegExp(`(?:\\/${식문자(줄기)}(?=['"\`/]|\\.[${"'\"`"}])|['"\`/]${식문자(줄기)}['"\`]\\s*\\+\\s*['"\`]\\.mjs['"\`])`, 'u')
    : (줄기.length >= (/[가-힣]/.test(줄기) ? 3 : 6)
      && new RegExp("['\"`/]" + 식문자(줄기) + "(?=['\"`/]|\\.[${'\"`])")));
  return (글, 모듈밖, 의존) => {
    if (경로식 && 경로식.test(글) && (의존?.has(p) || 경로식.test(모듈밖()))) return `글에 경로: ${p}`;
    if (조각경로식 && 조각경로식.test(글) && (의존?.has(p) || 조각경로식.test(모듈밖()))) return `글에 경로: ${p}`;
    if (분리부모식 && 분리이름식 && 분리부모식.test(글) && 분리이름식.test(글)) {
      const 밖 = 모듈밖();
      if (분리부모식.test(밖) && 분리이름식.test(밖)) return `글에 경로: ${p}`;
    }
    const 이름있나 = (본문) => (이름식 && 이름식.test(본문)) || (줄기식 && 줄기식.test(본문));
    if (이름있나(글) && 이름있나(모듈밖())) return `글에 이름: ${이름}`;
    return null;
  };
}

/** 고른 시험 가운데 바꾼 파일과 몇 단계 건너서만 이어진 시험(12-19) → 정렬한 [시험 파일]. 여기 없는 시험은 바꾼 파일과 직접 이어진 시험이다.
 *  직접: 바꾼 시험 자신 · 등록부와 기록 시험 · 바꾼 코드를 가장 적게 거쳐 부르는 층의 시험 · 시험 글에 그 경로가 적혔거나(조각으로 적은 것도) 저장소에
 *  하나뿐인 파일 이름이 적힌 시험 · 지도에서 그 파일의 폴더를 나열했거나 git 무늬로 훑은 시험(10-21에 50회 빨갛게 한 지면폰트 ⑦이 이 갈래다) · 모듈로 닿지
 *  않는데 그 파일을 읽은 시험 · 지도에서 그 자료(json 따위)를 읽었거나, 코드를 읽었고 글에 그 이름도 적힌 시험 · GitHub에 준비물이 없어 이 PC에서만 도는 시험.
 *  간접: 그 밖의 것 — 여러 모듈을 거쳐 닿는 시험(지도의 코드 「읽음」도 모듈로 닿으면 불러오기 기록이다 — 글에 이름 없이 도우미가 준 경로로
 *  소스를 읽는 시험도 여기 든다, GitHub가 본다)과, 편마다 있는 흔한 파일 이름
 *  (오마주.json · 컷표.json 따위)이 글에 적혔을 뿐인 시험. 못 읽은 시험은 직접으로 둔다. push 전에 간접을 뺄지는 tools/lib/올리기전좁히기.cjs가 정한다. */
function 간접시험(root, { 시험, 시험들, 직접, 경로들, 원천, 판정들, 모듈, 참조자, 파일들, 지도 }) {
  const 남음 = new Set(시험.filter((t) => !직접.has(t) && !이PC전용인가(t)));
  const 닿음 = new Map(); // 바꾼 모듈 → 그것에 (몇 단계든) 닿는 파일
  for (const p of 모듈) {
    const 본 = new Set([p]);
    let 층 = [p], 찾음 = false;
    while (층.length) {
      if (!찾음) for (const x of 층) if (x !== p && 시험들.has(x)) { 찾음 = true; 남음.delete(x); } // 바꾼 것이 시험이면 그것을 부르는 시험부터 센다
      층 = [...new Set(층.flatMap((x) => [...(참조자.get(x) || [])]))].filter((x) => !본.has(x));
      for (const x of 층) 본.add(x);
    }
    닿음.set(p, 본);
  }
  if (지도) {
    for (const t of 남음) {
      const 칸 = 지도.시험[t];
      if (칸 && 경로들.some((p) => 읽나({ 폴더: 칸.폴더, 무늬: 칸.무늬 }, p)
        || ((칸.읽음 || []).includes(p) && (!따라갈끝.test(p) || !닿음.get(p)?.has(t))))) 남음.delete(t);
    }
  }
  if (!남음.size) return [];
  const 이름수 = new Map();
  for (const p of 파일들) { const 이름 = path.posix.basename(p); 이름수.set(이름, (이름수.get(이름) || 0) + 1); }
  const 볼 = 원천.map((p, i) => ({ p, 줄기: path.posix.parse(p).name, 판정: 판정들[i], 하나뿐: 이름수.get(path.posix.basename(p)) === 1,
    폴더들: p.includes('/') ? path.posix.dirname(p).split('/') : [] }));
  for (const t of 남음) {
    let 글;
    try { 글 = fs.readFileSync(path.join(root, t), 'utf8').replace(/\\+/g, '/'); } catch { 남음.delete(t); continue; }
    let 조각들;
    const 적힘 = 볼.some((x) => {
      if (!글.includes(x.줄기)) return false;
      if (글.includes(path.posix.basename(x.p)) && 지도?.시험[t]?.읽음?.includes(x.p)) return true; // index.js 같은 흔한 이름도 읽은 기록이 있으면 그 파일이다
      const 왜 = x.판정(글, () => 글);
      if (!왜) return false;
      if (x.하나뿐 || 왜.startsWith('글에 경로') || 지도?.시험[t]?.읽음?.includes(x.p)) return true;
      // 흔한 이름이라도 폴더 이름이 저마다 글 조각으로 있으면(path.join) 경로가 적힌 것으로 본다. 시험과 함께 있는 윗폴더는 __dirname이 대신한다
      const 시험폴더 = path.posix.dirname(t).split('/');
      let 겹침 = 0;
      while (겹침 < x.폴더들.length && x.폴더들[겹침] === 시험폴더[겹침]) 겹침 += 1;
      조각들 ??= new Set(글.split(/['"`/]/));
      return x.폴더들.slice(겹침).every((d) => 조각들.has(d));
    });
    if (적힘) 남음.delete(t);
  }
  return [...남음].sort();
}

/** 바꾼 경로(저장소 기준) → { 시험: [파일…], 까닭: {파일: 까닭}, 가까운: {바꾼 코드: [시험…]}, 간접: [몇 단계 건너 이어진 시험…], 기록전용,
 *  지도: 'run 번호'|null }. 돌리지는 않는다. */
function 고르기({ root, 바뀐, 지도 = undefined, 받기 = true }) {
  const 경로들 = [...new Set(바뀐.map((p) => String(p).replace(/\\/g, '/').replace(/^\.\//, '')))].filter(Boolean);
  if (기록전용인가(root, 경로들)) return { 시험: [], 까닭: {}, 기록전용: true, 지도: null };
  const 쓸지도 = 지도 === undefined ? 지도읽기(root, { 받기 }) : 지도;
  // 같은 push로 처음 올리는 시험 파일은 아직 추적되지 않는다 — CI 무늬에 맞고 디스크에 있으면 시험으로 센다.
  const 맞음 = CI시험판정(root);
  const 새시험 = 경로들.filter((p) => 맞음(p) && 시험파일있나(root, p));
  const 추적 = 추적목록(root);
  const 시험들 = new Set([...CI시험목록(root, 맞음, 추적), ...새시험]);
  const 까닭 = {};
  const 고름 = (t, 왜) => { if (!까닭[t]) 까닭[t] = 왜; };
  for (const p of 새시험) 고름(p, '바꾼 시험');
  const 직접 = new Set(새시험); // 까닭만으로 직접인 시험(간접시험)
  // ④ 조건부 등록부가 보는 파일(머리 주석) — 직접 변경 외의 등록 연결도 고른다.
  if (fs.existsSync(path.join(root, 등록시험))) {
    const 등록 = 등록부파일들(root);
    const 걸린 = 경로들.find((p) => p === 등록시험 || p === 등록흐름 || p.startsWith('tools/conditional-qa/') || (등록 && 등록.has(p)));
    if (걸린) { 고름(등록시험, `조건부 등록부가 보는 파일: ${걸린}`); 직접.add(등록시험); }
  }
  if (쓸지도) {
    // 폴더 나열과 git 무늬는 파일이 생기거나 없어질 때만 달라진다. 지도를 만든 커밋에 있었고 지금도 있는 파일의 내용만 바뀌었으면 「읽음」으로만 본다(12-22).
    // 그전에는 폴더를 나열만 하는 시험이 그 안의 문서를 고칠 때마다 붙었다. 지도의 커밋을 모르면 예전처럼 모두 본다.
    const 그때목록 = 쓸지도.sha && 경로들.length ? git(root, ['ls-tree', '-r', '--name-only', '-z', 쓸지도.sha, '--', ...경로들.slice(0, 200)]) : null;
    const 그때있던 = new Set((그때목록 || '').split('\0'));
    const 내용만 = new Set(경로들.filter((p) => 그때있던.has(p) && 추적.includes(p) && 시험파일있나(root, p)));
    for (const t of 시험들) {
      const 칸 = 쓸지도.시험[t];
      if (!칸) continue;
      for (const p of 경로들) {
        const 왜 = 읽나(내용만.has(p) ? { 읽음: 칸.읽음 } : 칸, p);
        if (왜) { 고름(t, 왜); break; }
      }
    }
  }
  // 기록 전용 경로는 글로 고르지 않는다(머리 주석 ③). 지도가 모르는 시험은 records-check.yml 목록으로 덮는다.
  const 기록인가 = 기록경로판정(root);
  const 기록경로들 = 경로들.filter(기록인가);
  if (기록경로들.length) {
    for (const t of 기록시험목록(root)) {
      if (시험들.has(t) && !(쓸지도 && 쓸지도.시험[t])) { 고름(t, `기록 시험(records-check.yml)·지도에 없음: ${기록경로들[0]}`); 직접.add(t); }
    }
  }
  const 원천 = 경로들.filter((p) => !기록인가(p));
  const 판정들 = 원천.map(글판정);
  // 문서는 읽기 기록이 있는 시험이면 그 기록만 믿는다(12-22). 가짜 저장소의 파일 이름으로 문서 경로를 적었을 뿐인 시험이 문서를 고칠 때마다 붙었다.
  // 지도 뒤에 바뀐 시험은 예전처럼 글로도 고른다. .md는 경로와 이름 모두, 화면 파일은 이름만 같을 때 뺀다.
  const 지도뒤바뀜 = 쓸지도?.sha && 원천.some((p) => 문서끝.test(p)) ? git(root, ['-c', 'core.quotepath=false', 'diff', '--name-only', '-z', 쓸지도.sha, '--', ...new Set([...시험들].map((t) => t.split('/')[0]))]) : null;
  const 바뀐시험 = 지도뒤바뀜 === null ? null : new Set(지도뒤바뀜.split('\0'));
  const 적기만함 = (t, p, 왜) => Boolean(바뀐시험 && 쓸지도.시험[t] && !바뀐시험.has(t) && 문서끝.test(p) && (/\.md$/i.test(p) || 왜.startsWith('글에 이름')));
  const 모듈 = 원천.filter((p) => 모듈끝.test(p));
  const 파일들 = new Set([...추적, ...경로들]);
  const graphFiles = 모듈.length ? [...파일들].filter(p => 모듈끝.test(p)) : [];
  const graph = (tests, visited = [], helpers = false) => runNativeCommandSync({
    cmd: 'import-graph', workspaceRoot: path.resolve(root), timeoutMs: 120_000,
    payload: { tests, files: graphFiles, changed: 원천, visited, helpers },
    jsFallback: () => null,
  });
  const frame = graph([...시험들]);
  const native = nativeResult(frame);
  const 캐시 = 모듈.length ? 구문캐시(root) : null;
  const parseFailure = messages => {
    const errors = messages.map(e => e.replace(/ \(byte \d+\)$/, '')).sort();
    // Never declare a clean selection when a dependency could not be parsed.
    for (const t of 시험들) 까닭[t] = errors[0];
    return nativeResult({ meta: frame.meta, result: { ok: false, code: 'PARSE_ERROR', errors,
      시험: Object.keys(까닭).sort(), 까닭, 기록전용: false, 지도: 쓸지도 ? 쓸지도.run || '로컬' : null } });
  };
  if (native?.errors?.length) return parseFailure(native.errors);
  const syntaxErrors = [];
  const 참조자 = new Map();
  const 읽을파일 = new Set(시험들);
  // 같은 도우미를 여러 시험이 부르더라도 소스는 한 번만 읽는다. Set 순회 중 추가한 모듈도 방문한다.
  for (const rel of 읽을파일) {
    const 시험인가 = 시험들.has(rel);
    if (native && !모듈.length && 까닭[rel]) continue;
    let row = native?.rows[rel];
    let 글;
    // 구판은 testDeps를 보내지 않는다. 본문 후보나 미해결 경로가 있으면 기존 JS 판정을 유지한다.
    const 본문필요 = 시험인가 && !까닭[rel] && row?.hits?.length !== 0;
    const 의존확정 = 시험인가 ? (row?.complete && Array.isArray(row.testDeps)) || Array.isArray(row?.testClues) : row?.complete;
    if (!row || 본문필요 || (모듈.length && !의존확정)) {
      try { 글 = fs.readFileSync(path.join(root, rel), 'utf8'); } catch { continue; }
    }
    const 확정경로 = [];
    // Node resolves package.json, file: URLs and path.join arguments. These
    // can introduce more dependencies beyond the native relative closure.
    if (native && (!row || (글 !== undefined && row.hash !== 지문(글)))) {
      // Batch the rest of this frontier, including their transitive imports.
      const extra = nativeResult(graph([...읽을파일].filter(p => p === rel || !native.rows[p]),
        Object.keys(native.rows).filter(p => p !== rel), !시험인가));
      if (extra?.errors?.length) return parseFailure(extra.errors);
      if (extra) Object.assign(native.rows, extra.rows);
      row = extra?.rows[rel];
      if (row && row.hash !== 지문(글)) throw Error('CORTEX_SOURCE_CHANGED');
    }
    if (!row) {
      try { checkSyntax(rel, 글); }
      catch (e) {
        if (e.code !== 'PARSE_ERROR') throw e;
        syntaxErrors.push(e.message);
        continue;
      }
    }
    let 의존 = null;
    if (모듈.length) {
      if (글 === undefined && !row.testClues) {
        의존 = new Set(시험인가 ? row.testDeps : row.edges);
        캐시?.읽기(rel.endsWith('.cjs') ? 'script' : 'module', 글, row.refs, row.hash);
      } else {
        의존 = 글속모듈(root, rel, 글, 시험인가, { 파일들, 확정경로, 캐시, refs: row?.refs,
          hash: row?.hash, 단서: 글 === undefined ? row.testClues : undefined });
        if (글 === undefined) for (const dep of row.edges) 의존.add(dep);
      }
    }
    if (시험인가 && !까닭[rel] && 글 !== undefined) {
      const 경로글 = 글.replace(/\\+/g, '/');
      let 나머지;
      const 모듈밖 = () => 나머지 ??= (확정경로.length ? 참조밖(글, 확정경로).replace(/\\+/g, '/') : 경로글);
      for (const i of row ? row.hits : 판정들.keys()) {
        const 왜 = 판정들[i](경로글, 모듈밖, 의존);
        if (왜 && !적기만함(rel, 원천[i], 왜)) { 고름(rel, 왜); break; }
      }
    }
    if (!의존) continue;
    for (const dep of 의존) {
      if (!참조자.has(dep)) 참조자.set(dep, new Set());
      참조자.get(dep).add(rel);
      if (따라갈끝.test(dep)) 읽을파일.add(dep);
    }
  }
  if (syntaxErrors.length) return parseFailure(syntaxErrors);
  const 영향 = new Map(모듈.map((p) => [p, p]));
  캐시?.저장();
  for (const [rel, 원인] of 영향) {
    if (시험들.has(rel)) 고름(rel, `모듈 참조: ${원인}`);
    for (const 부모 of 참조자.get(rel) || []) if (!영향.has(부모)) 영향.set(부모, 원인);
  }
  // 바꾼 코드마다 그것을 가장 적게 거쳐 부르는 시험들(바꾼 시험이면 자기 자신). 이름이 같은 시험이 있으면 그것만 둔다 — 돌리기가 바꾼 코드의
  // 윈도우 갈래를 이 시험으로 이 PC에서 본다(이PC몫, 12-15).
  const 가까운 = {};
  for (const p of 모듈.filter((x) => 따라갈끝.test(x))) {
    const 본 = new Set([p]);
    let 층 = [p], 걸린 = 시험들.has(p) ? [p] : [];
    while (!걸린.length && 층.length) {
      층 = [...new Set(층.flatMap((x) => [...(참조자.get(x) || [])]))].filter((x) => !본.has(x));
      for (const x of 층) 본.add(x);
      걸린 = 층.filter((x) => 시험들.has(x)).sort();
    }
    const 닮은 = 걸린.filter((t) => path.posix.basename(t).startsWith(path.posix.parse(p).name));
    if (걸린.length) 가까운[p] = 닮은.length ? 닮은 : 걸린;
  }
  const 시험 = Object.keys(까닭).sort();
  let 간접 = [];
  try { 간접 = 간접시험(root, { 시험, 시험들, 직접, 경로들, 원천, 판정들, 모듈, 참조자, 파일들, 지도: 쓸지도 }); } catch { /* 못 가르면 모두 직접으로 둔다 — 고른 시험은 그대로 돈다 */ }
  return nativeResult({ meta: frame.meta, result: { 시험, 까닭, 가까운, 간접, 기록전용: false, 지도: 쓸지도 ? 쓸지도.run || '로컬' : null } });
}

// ── 불러오는 파일(지도에 없는 시험, 2026-10-31) ─────────────────────────────────────
// 바로올리기는 공용 작업본에서 깨진 시험이 남의 미커밋을 읽었을 수 있으면 막지 않는다(git-publish-core.cjs 남의미커밋섞임).
// 지도에 없는 시험(이번 push로 처음 넣은 시험 · 지도 뒤에 생긴 시험 · 지도를 못 받았을 때)을 「남의 미커밋을 다 읽는다」로 치자
// 10-30 공용 작업본에서 처음 넣은 시험이 깨진 채 올라갔다(840a50cad, 현장노트 시험_화면확인). 그런 시험은 이것으로 본다 —
// 그 시험 파일에서 시작해 require·require.resolve·import·import()·export from의 './'·'../' 경로를 끝까지 따라간다.
// 시험 파일에서만 도구를 부르는 다른 꼴도 센다: './'·'../'로 시작하는 글자, path.join·path.resolve의 글자 조각(__dirname·import.meta가
// 있으면 그 파일 폴더, 없으면 저장소 기준 — REPO·ROOT·루트), 저장소 기준 경로 글자('tools/x.js'). 도구 글의 같은 꼴은 대개 자료 목록
// (짝검사 표·Atlas 사본 목록)이라, 따라가면 반응리포트 시험 하나가 349개로 불어 공용 작업본의 남의 미커밋(experiences 코드 수백 개)과
// 늘 겹친다(10-31 실측 — 이 규칙이면 47개). 모듈(.js·.cjs·.mjs)과 .json만 센다 — 트랙·결정 같은 문서를 세면 늘 「읽는다」가 된다.
// fs로 읽는 자료·문서는 못 본다. 저장소 밖·node_modules·.git은 뺀다.
const 모듈끝 = /\.(?:[cm]?[jt]s|[jt]sx|json)$/i;
const 따라갈끝 = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const 글자 = /(['"`])([^'"`\n$]*)\1/g;
const 구문사이 = String.raw`(?:\s|/\*(?:[^*]|\*(?!/))*\*/|//[^\r\n]*(?=[\r\n]|$))*`;
const 모듈꼴 = new RegExp(String.raw`(?:\b(?:require(?:\.resolve)?|import)${구문사이}\(${구문사이}|\b(?:from|import)${구문사이})(['"\`])(\.\.?(/[^'"\`\r\n]*)?)\1`, 'g');

/** Node처럼 모듈 파일을 찾는다 — 그 파일 · 끝 붙이기 · 폴더의 index. 저장소 기준 경로, 못 찾았거나 뺄 곳이면 null. */
function 모듈찾기(root, 전체, 파일들, 의존) {
  const rel = 상대(전체, root);
  if (!rel || 뺄경로(rel)) return null;
  const 있음 = (p) => 파일들 ? 파일들.has(p) : 시험파일있나(root, p);
  const 파일 = (p) => [p, p + '.js', p + '.json'].find(f => 모듈끝.test(f) && 있음(f));
  const 바로 = 파일(rel);
  if (바로) return 바로;
  const 설명 = path.posix.join(rel, 'package.json');
  if (있음(설명)) {
    의존?.add(설명);
    try {
      const { main } = JSON.parse(fs.readFileSync(path.join(root, 설명), 'utf8'));
      if (typeof main === 'string' && main) {
        const 입구 = 상대(path.resolve(root, rel, main), root);
        if (입구 && !뺄경로(입구)) {
          const 대상 = 파일(입구) || 파일(path.posix.join(입구, 'index'));
          if (대상) return 대상;
        }
      }
    } catch { /* 지웠거나 읽을 수 없는 설명도 이 시험의 입력이다. */ }
  }
  return 파일(path.posix.join(rel, 'index')) || [rel + '.cjs', rel + '.mjs',
    ...['.cjs', '.mjs'].map(끝 => path.posix.join(rel, 'index' + 끝))].find(있음) || null;
}

// 실제로 해석한 정적 import/export의 경로만 이름 비교에서 제외한다.
function 참조밖(글, 경로들) {
  let 끝 = 0, 결과 = '';
  for (const source of 경로들.sort((a, b) => a.start - b.start)) {
    결과 += 글.slice(끝, source.start) + ' ';
    끝 = source.end;
  }
  return 결과 + 글.slice(끝);
}

const 지문 = (s) => createHash('sha256').update(s).digest('hex');

// 파서가 찾은 문자열과 위치만 재사용한다. 경로 해석·package.json·CI 지도는 매번 현재 판을 본다.
function 구문캐시(root) {
  const 자리 = 지도자리(root);
  if (!자리) return null;
  let 판;
  try { 판 = 지문(구문참조.toString() + 모듈꼴.source + require('acorn').version); } catch { return null; }
  const 파일 = path.join(자리, '구문참조.json');
  let 이전 = {}, 새로읽음 = false;
  try {
    const raw = fs.readFileSync(파일, 'utf8');
    if (raw.slice(0, 64) === 지문(raw.slice(65))) {
      const 값 = JSON.parse(raw.slice(65));
      if (값.판 === 판 && 값.항목) 이전 = 값.항목;
    }
  } catch { /* 없거나 손상된 캐시는 다시 만든다. */ }
  const 항목 = {};
  return {
    읽기(모드, 글, refs, hash = 지문(글)) {
      const 키 = 모드 + hash;
      if (refs) {
        if (!이전[키]) 새로읽음 = true;
        return 항목[키] = refs;
      }
      if (항목[키]) return 항목[키];
      if (Array.isArray(이전[키])) return 항목[키] = 이전[키];
      새로읽음 = true;
      return 항목[키] = 구문참조(모드, 글);
    },
    저장() {
      if (!새로읽음) return;
      const 임시 = 파일 + '.' + process.pid + '.' + Date.now() + '.tmp';
      try {
        const raw = JSON.stringify({ 판, 항목 });
        fs.mkdirSync(자리, {recursive:true});
        fs.writeFileSync(임시, 지문(raw) + '\n' + raw);
        fs.renameSync(임시, 파일);
      } catch { /* 캐시를 쓸 수 없어도 이번 선택은 완성됐다. */ }
      finally { try { fs.unlinkSync(임시); } catch { /* 이미 옮긴 파일 */ } }
    },
  };
}

// 문자열 안의 키워드와 실제 호출을 구분한다. 파서가 없거나 작성 중인 파일이면
// 상대 경로의 글 단서를 보존하고 import 경로를 가리지 않는다.
function 구문참조(모드, 글) {
  const 참조 = [];
  if (!/['"`][.\\]/.test(글)) return 참조;
  const 후보 = new Set();
  const 후보넣기 = s => { if (typeof s === 'string' && /^\.\.?(?:\/|$)/.test(s)) 후보.add(s); };
  let 트리;
  try {
    트리 = require('acorn').parse(글, {ecmaVersion: 'latest', sourceType: 모드, allowReturnOutsideFunction: true});
  } catch {
    for (const [, , s] of 글.matchAll(모듈꼴)) 참조.push({s, esm:false});
    for (const [, q, s] of 글.matchAll(/(['"`])(\.\.?(?:\/[^'"`\r\n]*)?)\1/g)) {
      if (q !== '`' || !s.includes('${')) 후보넣기(s);
    }
  }
  const 남은 = 트리 ? [트리] : [];
  while (남은.length) {
    const n = 남은.pop();
    if (n.type === 'Literal') 후보넣기(n.value);
    if (n.type === 'TemplateLiteral' && !n.expressions.length) 후보넣기(n.quasis[0].value.cooked);
    const 정적 = n.type === 'ImportDeclaration' || n.type === 'ExportNamedDeclaration' || n.type === 'ExportAllDeclaration';
    const esm = 정적 || n.type === 'ImportExpression';
    let 값;
    if (esm) 값 = n.source;
    else if (n.type === 'CallExpression') {
      const c = n.callee;
      const 메서드 = c.computed ? c.property?.value : c.property?.name;
      if (c.name === 'require' || (c.object?.name === 'require' && 메서드 === 'resolve') || (c.object?.name === 'module' && 메서드 === 'require')) 값 = n.arguments[0];
    }
    if (값) {
      const s = 값.type === 'TemplateLiteral' && !값.expressions.length ? 값.quasis[0].value.cooked : 값.value;
      if (typeof s === 'string' && /^\.\.?(?:\/|$)/.test(s)) {
        // createRequire로 기준 폴더가 달라질 수 있는 require()는 마스킹하지 않고, 현재 모듈 기준이 보장되는 ESM(import/export/import())만 가린다.
        참조.push(esm ? {s, esm, start:값.start, end:값.end} : {s, esm});
      }
    }
    for (const key of Object.keys(n)) {
      const child = n[key];
      if (Array.isArray(child)) { for (const item of child) if (item?.type) 남은.push(item); }
      else if (child?.type) 남은.push(child);
    }
  }
  // 어떤 함수나 별칭에 전달되는지 모르는 리터럴은 시험 선택에만 보수적으로 쓴다.
  // 실패한 시험을 남의 미커밋 탓으로 판단할 때에는 확인된 참조만 사용한다.
  for (const s of 후보) 참조.push({s, 후보:true});
  return 참조;
}

/** 모듈 글 하나가 부르는 저장소 안 모듈 경로들 — 모듈 꼴, 시험 파일이면 위 다른 꼴까지. */
function 글속모듈(root, rel, 글, 시험인가, { 파일들, 확정경로, 캐시, refs, hash, 단서 } = {}) {
  const 폴더 = path.dirname(path.join(root, rel));
  const 찾음 = new Set();
  const 넣기 = (전체) => { const r = 모듈찾기(root, 전체, 파일들, 찾음); if (r) 찾음.add(r); return r; };
  const 모드 = rel.endsWith('.cjs') ? 'script' : 'module';
  const 참조들 = 캐시 ? 캐시.읽기(모드, 글, refs, hash) : refs ?? 구문참조(모드, 글);
  for (const 참조 of 참조들) {
    if (참조.후보 && !파일들) continue;
    const {s, esm} = 참조;
    let 전체 = path.resolve(폴더, s);
    if (esm && /[%?#]/.test(s)) {
      try { 전체 = fileURLToPath(new URL(s, pathToFileURL(path.join(root, rel)))); } catch { /* 경로 단서도 확인한다. */ }
    }
    if (넣기(전체) && 참조.start !== undefined) 확정경로?.push(참조);
  }
  if (!시험인가) {
    // 고르기(파일들 있음)에서만 모듈 안 __dirname · import.meta.dirname 기준 순수 리터럴 path.join/resolve 모듈 조합을 따른다(변수 인자가 섞이면 건너뛴다).
    if (파일들) {
      for (const [, 인자] of 글.matchAll(/(?:\bpath\.)?\b(?:join|resolve)\(\s*(?:__dirname|import\.meta\.dirname)\s*,([^()]{1,200})\)/g)) {
        const 항목 = 인자.split(',').map((s) => s.trim()).filter((s, i, a) => s || i < a.length - 1);
        if (!항목.length || !항목.every((s) => /^(['"`])[^'"`\n$,]*\1$/.test(s))) continue;
        const 조각 = 항목.map((s) => s.slice(1, -1));
        if (조각.length && 따라갈끝.test(조각.at(-1))) 넣기(path.resolve(폴더, ...조각));
      }
    }
    return 찾음;
  }
  if (단서) {
    for (const [지역, 조각] of 단서) 넣기(path.resolve(지역 ? 폴더 : root, ...조각));
    return 찾음;
  }
  for (const [, , s] of 글.matchAll(글자)) {
    if (/^\.\.?\//.test(s)) 넣기(path.resolve(폴더, s));
    else if (/^[^/:\s][^:\s]*\/[^:\s]*\.(?:[cm]?[jt]s|[jt]sx|json)$/i.test(s)) 넣기(path.resolve(root, s));
  }
  for (const [, 인자] of 글.matchAll(/\b(?:join|resolve)\(((?:[^()]|\([^()]*\))*)\)/g)) {
    const 조각 = [...인자.matchAll(글자)].map((x) => x[2]);
    if (조각.length) 넣기(path.resolve(/__dirname|import\.meta/.test(인자) ? 폴더 : root, ...조각));
  }
  return 찾음;
}

/** 시험 하나가 불러오는 저장소 파일(그 시험 포함, 저장소 기준 경로의 Set). 한도를 넘으면 null — 모르니 다 읽는다고 본다. */
function 불러오는파일(root, 시험, { 한도 = 5000, 캐시 = null } = {}) {
  const 처음 = String(시험).replace(/\\/g, '/');
  const 본 = new Set();
  const 남은 = [처음];
  while (남은.length) {
    const rel = 남은.pop();
    if (본.has(rel)) continue;
    if (본.size >= 한도) return null;
    본.add(rel);
    if (!따라갈끝.test(rel)) continue;
    let 글;
    try { 글 = fs.readFileSync(path.join(root, rel), 'utf8'); } catch { continue; }
    for (const 다음 of 글속모듈(root, rel, 글, rel === 처음, { 캐시 })) if (!본.has(다음)) 남은.push(다음);
  }
  return 본;
}

/** 한 번에 여러 시험을 볼 때 같은 글은 한 번만 파싱한다. 모듈 위치와 package.json은 매번 현재 파일에서 확인한다. */
function 불러오는파일찾기(root) {
  const 항목 = new Map();
  const 캐시 = {
    읽기(모드, 글) {
      const 키 = 모드 + 지문(글);
      if (!항목.has(키)) 항목.set(키, 구문참조(모드, 글));
      return 항목.get(키);
    },
  };
  return (시험) => 불러오는파일(root, 시험, { 캐시 });
}

// ── 돌리기 ────────────────────────────────────────────────────────────────────

/** TAP 요약과 깨진 잎 시험(「부모 › 잎」 이름·위치·시험이 찍은 → 안내 · 깨진 까닭 몇 줄) — tools/lib/tap실패.js. root 기준으로 위치를 줄인다. */
function tap읽기(글, root = null) {
  const r = tap실패(글, { root });
  return { 시험: r.시험, 통과: r.통과, 실패수: r.실패수, 취소: r.취소, 실패: r.실패.map((x) => ({ 이름: x.시험, 위치: x.위치, 파일: x.파일,
    ...(x.안내 && x.안내.length ? { 안내: x.안내 } : {}), ...(x.까닭 && x.까닭.length ? { 까닭: x.까닭 } : {}) })) };
}

// ── 깨진 파일의 TAP 남기기(12-17) ─────────────────────────────────────────────
// 몰이의 TAP 폴더(%TEMP%\synk-관련시험-*)는 판정 뒤 지운다. 깨진 까닭을 다시 보려면 같은 시험을 따로 몇 번씩 돌려 짐작해야 했다
// (12-17 S390). 그래서 깨진 파일의 TAP만 <뿌리>/.tmp/관련시험-실패-<시각>-<임의>/에 베껴 두고 실패 항목에 그 자리(TAP자리)를 붙인다.
// 이번 판에 새로 만든 폴더 안에 새 파일만 쓴다. 있던 파일과 폴더는 고치지도 지우지도 않는다. 한 폴더에 모으고 사흘 지난 것을 스스로
// 치우던 첫 판은 정션이나 하드 링크 너머의 파일까지 지우거나 덮는 길이 검수 회차마다 나왔다(GPT GA1, 다시 GA1 · GA2, Fable 설계 검토).
// 치우는 일은 이미 있는 정리가 맡는다 — 공용 작업본에서는 이레 넘게 조용한 .tmp 맨 위 폴더를 정리 대기로 옮기고(tools/tmp자동정리.js),
// 워크트리의 .tmp는 그 워크트리를 치울 때 함께 간다. 판마다 맨 위에 폴더를 따로 두는 까닭이다(한 폴더에 모으면 늘 새것이라 옮겨지지 않는다).
// 살아 있는 문서(트랙 · 관문 한 장 · AGENTS · 운영 원칙)에 이 폴더를 별표 무늬(.tmp/관련시험-실패-*)로 적으면 모두 지킬 것이 되어 쌓인다.
const 두자리 = (n) => String(n).padStart(2, '0');
const 시각글 = (d) => `${d.getFullYear()}${두자리(d.getMonth() + 1)}${두자리(d.getDate())}-${두자리(d.getHours())}${두자리(d.getMinutes())}${두자리(d.getSeconds())}`;

/** 판정의 실패에 든 시험 파일마다 몰이 폴더의 <번호>.tap을 남기고, 그 파일의 실패 항목에 TAP자리(절대 경로)를 붙인 판정을 돌려준다.
 *  남기지 못하면 받은 판정을 그대로 돌려준다. 시험: 몰이에 준 시험 목록(번호 = 차례). 뿌리: 남길 저장소(격리 사본에서 돈 판은 원본 저장소).
 *  지금: 시각(시험이 고정한다). */
function 실패TAP남기기(판정, { 뿌리, 시험, 폴더, 지금 = Date.now() }) {
  if (!뿌리 || !폴더) return 판정;
  const TAP = (파일) => path.join(폴더, `${시험.indexOf(파일)}.tap`);
  const 남길 = [...new Set((판정.실패 || []).map((x) => x.파일))].filter((파일) => 시험.includes(파일) && fs.existsSync(TAP(파일)));
  if (!남길.length) return 판정;
  const 자리 = new Map();
  try {
    // .tmp 한 칸만 만든다(recursive 없이) — 뿌리가 없으면 뿌리까지 새로 만들지 않고 남기지 않는다(Fable 설계 검토)
    const 임시 = path.join(path.resolve(뿌리), '.tmp');
    try { fs.mkdirSync(임시); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    const 남길곳 = fs.mkdtempSync(path.join(임시, `관련시험-실패-${시각글(new Date(지금))}-`));
    // 저장소의 .gitignore에 .tmp/가 없어도(시험의 임시 저장소 · 옛 사본) git이 남긴 TAP을 미추적 파일로 보지 않게 한다
    fs.writeFileSync(path.join(남길곳, '.gitignore'), '*\n', { flag: 'wx' });
    for (const 파일 of 남길) {
      // 몰이 번호를 앞에 붙인다 — tests/a/b.test.js와 tests/a__b.test.js는 / 를 바꾸면 이름이 같아진다(GPT GA3)
      const 사본 = path.join(남길곳, `${시험.indexOf(파일)}-${파일.replace(/[\\/:]/g, '__')}.tap`);
      try { fs.copyFileSync(TAP(파일), 사본, fs.constants.COPYFILE_EXCL); 자리.set(파일, 사본); } catch { /* 못 베낀 파일만 자리 없이 둔다 */ }
    }
  } catch { /* .tmp나 새 폴더를 만들지 못했다 — 까닭은 실패 항목에 있다 */ }
  if (!자리.size) return 판정;
  return { ...판정, 실패: 판정.실패.map((x) => (자리.has(x.파일) ? { ...x, TAP자리: 자리.get(x.파일) } : x)) };
}

/** 실패 항목 하나의 화면 줄 — ✗ 이름(위치), 그 아래 깨진 까닭(까닭읽기가 고른 줄 모두 — 다섯 줄까지)과 시험이 찍은 → 안내(최대 2줄).
 *  까닭은 더 자르지 않는다. 까닭읽기가 줄 수를 맞추며 지킨 진단 줄(부하 판정)이 화면에서 빠지지 않게(GPT GA4). 바로올리기 · 명령줄이 같이 쓴다. */
function 실패글(f, 들여 = '    ') {
  return [`${들여}✗ ${f.이름}${f.위치 ? ` (${f.위치})` : ''}`,
    ...(f.까닭 || []).slice(0, 까닭줄수).map((l) => `${들여}  ${l}`),
    ...(f.안내 || []).slice(0, 2).map((l) => `${들여}  → ${l}`)];
}

/** 보인 실패들의 남긴 TAP 자리 줄 — 같은 파일은 한 번만, 셋까지. */
function 남긴TAP글(실패, 들여 = '    ') {
  const 자리 = [...new Set((실패 || []).map((f) => f.TAP자리).filter(Boolean))];
  return 자리.slice(0, 3).map((p) => `${들여}남긴 TAP: ${p}`).concat(자리.length > 3 ? [`${들여}… 그 밖에 TAP ${자리.length - 3}개`] : []);
}

/** Node가 실행한 범위의 완료 여부다. 요약은 stdout 주석과 섞이지 않도록 마지막 루트 계획 뒤에서만 읽는다. */
function 보고서판정(글) {
  const 줄들 = typeof 글 === 'string' ? 글.split('\n') : [];
  // LF 완결 여부를 먼저 보존한다. CR만 남은 꼬리를 빈 줄로 바꾸면 안 된다.
  const 꼬리 = 줄들.at(-1) || '';
  if (!꼬리) 줄들.pop();
  const 완결줄수 = 줄들.length - (꼬리 ? 1 : 0);
  for (let i = 0; i < 완결줄수; i++) if (줄들[i].endsWith('\r')) 줄들[i] = 줄들[i].slice(0, -1);
  const 완결줄 = 줄들.slice(0, 완결줄수);
  const 지시어 = l => / # (?:SKIP|TODO)(?: |$)/.test(l);
  const 본문결과 = [];
  let 진단들여쓰기 = null;
  for (const 줄 of 완결줄) {
    if (진단들여쓰기 !== null) {
      if (줄 === ' '.repeat(진단들여쓰기) + '...') 진단들여쓰기 = null;
      continue;
    }
    const 진단시작 = 줄.match(/^( +)---$/);
    if (진단시작) { 진단들여쓰기 = 진단시작[1].length; continue; }
    if (/^ *(?:not ok|ok) \d+(?: |$)/.test(줄)) 본문결과.push(줄);
  }
  const 루트결과 = 본문결과.filter(l => /^(?:not ok|ok) \d+(?: |$)/.test(l));
  const 본통과 = 루트결과.filter(l => l.startsWith('ok ') && !지시어(l)).length;
  const 본실패 = 본문결과.filter(l => /^ *not ok \d+(?: |$)/.test(l) && !지시어(l)).length;
  let 마지막본문 = 줄들.length - 1;
  while (마지막본문 >= 0 && 줄들[마지막본문].startsWith('#')) 마지막본문--;
  const 계획글 = 줄들[마지막본문]?.match(/^1\.\.(\d+)$/);
  const 계획 = 계획글 ? Number(계획글[1]) : null;
  const 키 = { tests: '시험', pass: '통과', fail: '실패수', cancelled: '취소', skipped: '건너뜀', todo: '할일', suites: '묶음', duration_ms: '시간' };
  const 요약 = {}, 본키 = new Set();
  let 꼴맞음 = Boolean(계획글), 실패취소단서 = false, 명시적오류 = Boolean(계획글) && (!Number.isSafeInteger(계획) || 계획 < 1);
  if (계획글) for (const 줄 of 줄들.slice(마지막본문 + 1)) {
    const m = 줄.match(/^# ([a-z_]+) (.*)$/);
    if (!m || !Object.hasOwn(키, m[1])) continue;
    const 숫자 = m[1] === 'duration_ms' ? /^\d+(?:\.\d+)?$/ : /^\d+$/;
    const 값 = Number(m[2]);
    const 유효 = 숫자.test(m[2]) && Number.isFinite(값) && (m[1] === 'duration_ms' || Number.isSafeInteger(값));
    if ((m[1] === 'fail' || m[1] === 'cancelled') && 유효 && 값 > 0) 실패취소단서 = true;
    if (본키.has(m[1]) || !유효) { 꼴맞음 = false; 명시적오류 = true; }
    본키.add(m[1]); 요약[키[m[1]]] = 유효 ? 값 : null;
  }
  if (계획글 && 진단들여쓰기 !== null) 명시적오류 = true;
  const 완료 = 꼴맞음 && 진단들여쓰기 === null && Number.isSafeInteger(계획) && 계획 > 0 && 루트결과.length > 0 &&
    ['tests', 'pass', 'fail', 'cancelled', 'duration_ms'].every(k => 본키.has(k)) && /^# duration_ms \d+(?:\.\d+)?$/.test(줄들.at(-1) || '');
  const 상태 = 완료 ? '완료' : !꼬리 && !명시적오류 && 본통과 + 본실패 > 0 ? '중간' : '미확인';
  return { 상태, 계획, 본통과, 본실패, 실패취소단서,
    요약: 완료 ? { 시험: 요약.시험, 통과: 요약.통과, 실패수: 요약.실패수, 취소: 요약.취소, 건너뜀: 요약.건너뜀 ?? null, 할일: 요약.할일 ?? null } : null,
    까닭: 상태 === '미확인' ? (꼬리 ? 'TAP 마지막 줄이 끝나지 않았다' : 'TAP에 확인한 시험 결과가 없다') : 완료 ? null : 'TAP 완료 요약이 없다(잘렸거나 Node 출력이 바뀌었다)' };
}

function 셈더하기(합계, 요약) {
  for (const k of ['시험', '통과', '실패수', '취소', '건너뜀', '할일']) {
    합계[k] = 합계[k] === null || 요약[k] === null ? null : 합계[k] + 요약[k];
  }
}

/** 몰이 장부(tools/lib/관련시험몰이.cjs)와 파일별 TAP으로 판정한다 → 돌리기 결과(초 · 자리는 돌리기가 붙인다).
 *  끝난 파일: 그 실행기의 종료 코드와 TAP이 Node의 판정이다(Node의 실패 셈을 흉내 내지 않는다). 종료 0이고 TAP이 완료 요약까지 깨끗할 때만 통과다.
 *  한도에 끊긴 때 돌던 파일: TAP에 이미 찍힌 실패가 있으면 깨짐, 없으면 「끝까지 못 봄」이다. 끝나지 않은 시험은 깨진 시험이 아니다.
 *  끊긴 실행은 끝까지 통과한 파일이나 돌던 파일 TAP의 통과 줄이 하나도 없으면 확인한 것이 없어 막는다(TAP오류 — 10-22 규칙 그대로).
 *  돌던 파일 TAP의 끝나지 않은 마지막 줄도 막는다(11-15 GPT — 미완결 꼬리는 근거가 아니다). 실패의 파일은 늘 그 시험 파일이다.
 *  tap: 번호 → TAP 글(없으면 null). 몰이: 몰이를 띄운 spawnSync 결과.
 *  파일별셈(파일, 셈): 완료 요약이 있는 파일마다 부른다. 셈.깨끗 — 종료 0에 온전한 TAP으로 실패 없이 끝났다(한판돌리기가 파일마다 믿는 근거, 12-15),
 *  셈.이름만 — 고른 이름의 시험만 돌았다(관련시험몰이.cjs 무늬). */
function 몰이판정({ 장부글, tap, 시험, root = null, 몰이 = {}, 한도ms = 15 * 60e3, 파일별셈 }) {
  const 합계 = { 시험: 0, 통과: 0, 실패수: 0, 취소: 0, 건너뜀: 0, 할일: 0, 실패: [] };
  const 상태 = 시험.map(() => ({ 시작: false, 끝: null }));
  let 장부오류 = null, 끊김 = false, 끝 = false;
  const 줄들 = typeof 장부글 === 'string' ? 장부글.split('\n') : null;
  if (!줄들) 장부오류 = '몰이 장부가 없다';
  else if (줄들.pop() !== '') 장부오류 = '몰이 장부의 마지막 줄이 끝나지 않았다';
  else {
    const 읽기 = (줄) => { try { const 값 = JSON.parse(줄); return 값 && typeof 값 === 'object' && !Array.isArray(값) ? 값 : null; } catch { return null; } };
    const 머리 = 읽기(줄들.shift() ?? '');
    if (머리?.몰이판 !== 1 || 머리.수 !== 시험.length) 장부오류 = '몰이 장부의 머리 줄이 없다';
    for (const 줄 of 장부오류 ? [] : 줄들) {
      const 값 = 읽기(줄);
      if (!값) { 장부오류 = '몰이 장부에 읽을 수 없는 줄이 있다'; break; }
      // 몰이는 끊김 뒤에 끝만 적고, 끝 뒤에는 아무것도 적지 않는다(3회차 GPT GA7).
      if (끝 || 끊김 && 값.끝 !== true) { 장부오류 = '몰이 장부의 줄이 차례에 맞지 않는다'; break; }
      if (값.끊김 === true) { 끊김 = true; continue; }
      if (값.끝 === true) { 끝 = true; continue; }
      const 칸 = Number.isSafeInteger(값.번호) && 값.번호 >= 0 && 값.번호 < 시험.length ? 상태[값.번호] : null;
      if (칸 && 값.시작 === true && !칸.시작) { 칸.시작 = true; continue; }
      if (칸 && 칸.시작 && !칸.끝 && (Object.hasOwn(값, '종료') || Object.hasOwn(값, '오류'))) { 칸.끝 = 값; continue; }
      장부오류 = '몰이 장부의 줄이 차례에 맞지 않는다'; break;
    }
  }
  const 못봄 = { 돌던중: 0, 안돌림: 0 }, 까닭들 = [];
  // 끝까지 끝난 파일(장부에 종료 · 신호가 적혔고 TAP을 읽었다) — 그 파일의 읽기 기록은 온전하다. 희소 기록 확정은 이 파일만 한다(12-07 설계 검토 P1-②).
  const 끝난 = new Set();
  let 확인 = 0, 꼬리 = null, 읽기오류 = null;
  if (!장부오류) for (const [번호, 파일] of 시험.entries()) {
    const 칸 = 상태[번호];
    if (!칸.시작) { 못봄.안돌림++; continue; }
    const 띄움오류 = 칸.끝 && Object.hasOwn(칸.끝, '오류');
    // TAP 읽기: 없으면 null, 그 밖의 오류는 던진다. 끝난 파일의 TAP이 없거나 어느 파일이든 읽다 오류가 나면 믿을 수 없다(3회차 GPT GA2).
    let 글 = null, 읽기글 = null;
    if (!띄움오류) { try { 글 = tap(번호); } catch (e) { 읽기글 = `TAP을 읽지 못했다 (${e?.code || e?.message || e})`; } }
    if (!읽기글 && 칸.끝 && !띄움오류 && 글 === null) 읽기글 = 'TAP이 없다';
    if (읽기글) 읽기오류 ??= `${파일} ${읽기글}`;
    const P = 보고서판정(글);
    const 깨끗 = P.상태 === '완료' && P.요약.실패수 === 0 && P.요약.취소 === 0 && P.본실패 === 0;
    const 잘끝남 = 깨끗 && Boolean(칸.끝) && 칸.끝.종료 === 0 && !칸.끝.신호;
    if (P.요약) {
      셈더하기(합계, P.요약);
      파일별셈?.(파일, { ...P.요약, 깨끗: 잘끝남, 이름만: 칸.끝?.이름만 === true });
    }
    const 깨짐 = (까닭) => {
      const 본 = P.본실패 > 0 ? tap읽기(글, root).실패.map((x) => ({ ...x, 파일 })) : [];
      if (본.length) { 합계.실패.push(...본); return; }
      // TAP에 실패 줄이 하나도 없이 지어낸 항목은 기록없음이다 — 공용 작업본 면제가 면제하지 않는다(Fable 면제 설계 검토).
      // 실패 줄은 있는데 공통 파서가 이름을 못 뽑은 때(이름에 든 \# TODO 따위)는 TAP에 찍힌 실패라 표시하지 않는다(4회차 GPT GA1).
      합계.실패.push({ 이름: `${파일} (${까닭})`, 위치: 파일, 파일, ...(P.본실패 > 0 ? {} : { 기록없음: true }) });
      까닭들.push(`${파일} ${까닭}`);
    };
    if (칸.끝) {
      if (!띄움오류 && !읽기글) 끝난.add(파일);
      if (띄움오류) 깨짐(`띄우지 못함 ${칸.끝.오류}`);
      // 찾는 판만으로 끝난 파일(빼고 돌기, 몰이의 찾기만)은 시험을 하나도 돌지 않았다 — 끝난 파일이지만 확인한 시험 결과로 세지 않는다(새 사슬 1회차 GPT GB1)
      else if (잘끝남) { if (!칸.끝.찾기만) 확인++; }
      else 깨짐(칸.끝.신호 ? `신호 ${칸.끝.신호}` : 칸.끝.종료 !== 0 ? `종료 ${칸.끝.종료}` : 읽기글 || P.까닭 || 'TAP에 실패나 취소가 있다');
      continue;
    }
    // 끊긴 때 돌던 파일 — LF로 끝나지 않은 TAP은 실패가 보였어도 믿을 수 없다(3회차 GPT GA4). 이미 찍힌 실패와 요약 줄의 실패 · 취소 단서는
    // 완료 요약이 다 나오기 전이라도 깨짐이다(3회차 GPT GA3).
    if (typeof 글 === 'string' && 글 && !글.endsWith('\n')) 꼬리 ??= `${파일} TAP 마지막 줄이 끝나지 않았다`;
    if (P.본실패 > 0 || P.실패취소단서 || P.상태 === '완료' && !깨끗) { 깨짐('끊기기 전에 깨짐'); continue; }
    확인 += P.본통과;
    못봄.돌던중++;
  }
  const 시간넘김 = 끊김 || 몰이.error?.code === 'ETIMEDOUT';
  const 남음 = 못봄.돌던중 + 못봄.안돌림;
  const 한도글 = 한도ms >= 60e3 ? `${Math.round(한도ms / 60e3)}분` : `${Math.round(한도ms / 1000)}초`;
  const 몰이까닭 = 시간넘김 ? `${한도글} 안에 끝나지 않았다`
    : 몰이.error ? `관련 시험 몰이 실행 실패 (${몰이.error.code || 몰이.error.message})`
    : !장부오류 && (!끝 || 남음) ? `관련 시험 몰이가 끝나지 않고 죽었다 (${몰이.signal ? `신호 ${몰이.signal}` : `종료 ${몰이.status}`}${String(몰이.stderr || '').trim() ? `: ${String(몰이.stderr).trim().split('\n')[0].slice(0, 200)}` : ''})`
    : null;
  const TAP오류 = 장부오류 || 읽기오류 || 꼬리 || (시간넘김 && !합계.실패.length && 확인 === 0 ? '한도 안에 확인한 시험 결과가 없다' : null);
  const 이유 = [몰이까닭, TAP오류, ...까닭들.slice(0, 3), 까닭들.length > 3 ? `그 밖에 ${까닭들.length - 3}개` : null,
    남음 ? `끝까지 못 본 파일 ${남음}개(돌던 중 ${못봄.돌던중} · 안 돌림 ${못봄.안돌림})` : null].filter(Boolean).join(' · ');
  const 통과함 = !시간넘김 && !장부오류 && !몰이.error && 끝 && !남음 && !합계.실패.length;
  return { ...합계, 통과함, ...(시간넘김 ? { 시간넘김: true } : {}), ...(TAP오류 ? { TAP오류 } : {}), ...(이유 ? { 이유 } : {}), ...(남음 ? { 못봄 } : {}),
    ...(process.env.SYNK_SOLIO_PC_ORDER && 끊김 && 끝 && !몰이.error && !몰이.signal && 몰이.status === 0
      ? { 한도종료: true } : {}),
    끝난시험: 장부오류 ? [] : [...끝난].sort() };
}

// ── 자리(한 PC에서 동시에 도는 push 전 관련 시험 수, 2026-10-22) ─────────────────────────────
// 10-22 13시 여러 세션의 push 전 관련 시험이 한꺼번에 돌아 CPU 100%·`--test` 프로세스 29개가 되자 모두 15분 한도에 걸렸다
// (시험 내용이 아니라 동시에 도는 양 탓). 공용 git 폴더(<git-common-dir>/synk-관련시험/자리/ — 이 저장소 워크트리 모두가 같이 본다)에
// 자리를 쥔 프로세스만 표(<시각>-<pid>-<임의>.lock)를 두고, 표가 수만큼 있으면 기다린다. 기다린 시간은 30분 한도에 안 든다
// (자리를 잡은 뒤에 시계를 켠다). 「주인이 없거나 멈춘 표 치우기 → 표 세기 → 내 표 두기」는 짧은 전체 잠금(.고르는중 폴더 — mkdir가
// 원자적이다) 안에서만 한다 — 버려진 자리를 둘이 같이 보고 하나가 지운 뒤 새로 잡은 남의 자리를 다른 하나가 또 지우거나(아르곤 10-22 P1),
// 같은 밀리초에 뽑은 표끼리 순서가 뒤바뀌어 자리가 넘치는 일이 없다. 표 이름도 하나뿐이라 치울 때 그 이름만 지운다.
// 자리를 쥔 표는 그대로 두어 60분(한도의 두 배)이 지나면 멈춘 것으로 본다. 고르다 죽은 프로세스의 전체 잠금은 10초 뒤 치운다.
// 자리 수는 SYNK_관련시험_자리(기본 2, 「끔」이면 안 잡는다), 파일 수는 아래 한판돌리기에서 정한다.
// 일꾼 서버가 거의 다 본 판의 가벼운 몫(이PC몫)은 <자리>/가벼운 폴더의 줄 하나에 따로 선다 — 시험 몇 개짜리가 15분짜리 묶음 뒤에서
// 598초를 기다리다 push가 멈췄다(12-15). 줄이 하나라 이 줄에서 함께 도는 파일은 모두 합쳐 넷까지다.
const 기본자리 = 2;
const 가벼운자리 = '가벼운';
const 이PC한도ms = 30 * 60e3; // 자리 줄에 서는 이 PC 몫 한 묶음의 실행 한도(12-19 유호님 허락, 그전 15분)
// 줄에 서지 않는 판(자리: false · 끔)은 그대로 15분이다 — 운영 사본의 장부 올리기는 갱신 잠금을 쥔 채 돌고(운영사본.js 운영시험), 서버와의 대조는
// 바깥이 17분에 끊으며(일꾼시험.js PC커밋시험), 줄 밖에서 도는 판은 두 묶음 위에 얹히는 짐이다.
const 줄밖한도ms = 15 * 60e3;
const 기본한도 = (자리) => (자리 === false || process.env.SYNK_관련시험_자리 === '끔' ? 줄밖한도ms : 이PC한도ms);
const 줄한도ms = 60 * 60e3; // 자리 줄을 기다리는 한도(12-19 유호님 허락, 그전 30분). 순서대로를 부르는 두 자리가 늘 넘겨 그 머리의 기본값은 쓰이지 않는다
const 자리낡음ms = 이PC한도ms * 2; // 이보다 오래 그대로인 표는 주인이 멈춘 것이다
const 고르는중 = '.고르는중';
const 잠깐 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const 표식 = /^\d{15}-(\d+)-[0-9a-z]+\.lock$/;

function 살아있나(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

// Windows는 남이 막 지우는 폴더 자리에 mkdir를 하면 EEXIST가 아니라 EPERM을 낸다(지워지는 중인 이름은 손잡이가 다 닫힐 때까지 못 쓴다).
// 11-13 · 11-19에 여러 세션이 함께 자리를 고르다 이 EPERM으로 올리기가 죽었다(재현: 아홉 프로세스 5초에 2,439번, 가장 길게 0.03초).
// 그래서 이 셋은 잠깐 쉬고 다시 한다. 진짜 권한 문제는 한 번도 안 풀리니, 이 오류만 연달아 난 시간이 한도를 넘으면 그 오류를 던진다.
const 잠금잠깐막힘 = new Set(['EPERM', 'EACCES', 'EBUSY']);
const 잠금막힘한도ms = 30e3;
const 단조ms = () => Number(process.hrtime.bigint() / 1000000n); // 시스템 시각을 맞춰도 안 뛰는 시계 — 한도는 이것으로 센다

/** 짧은 전체 잠금 — 쥐고 있는 동안만 표를 치우고 센다. 풀기 함수를 돌려준다. 막힘한도ms는 시험이 준다. */
function 잠그기(폴더, { 막힘한도ms = 잠금막힘한도ms } = {}) {
  const 잠금 = path.join(폴더, 고르는중);
  let 막힌때 = null; // 잠깐 막힘 오류가 연달아 나기 시작한 때 — 잠금이 보이면(EEXIST) 처음부터 다시 센다
  for (;;) {
    try {
      fs.mkdirSync(잠금);
      return () => { try { fs.rmdirSync(잠금); } catch { /* 이미 없다 */ } };
    } catch (e) {
      if (e.code === 'EEXIST') {
        막힌때 = null;
        try { if (Date.now() - fs.statSync(잠금).mtimeMs > 10e3) fs.rmdirSync(잠금); } catch { /* 그새 풀렸다 */ }
      } else if (잠금잠깐막힘.has(e.code)) {
        if (막힌때 === null) 막힌때 = 단조ms();
        else if (단조ms() - 막힌때 >= 막힘한도ms) throw e;
      } else throw e;
      잠깐(20);
    }
  }
}

/** 자리 하나를 잡는다 → { 번호(먼저 쥔 수), 수, 기다린초, 놓기() }. 기다림ms 안에 못 잡으면 번호 null(자리 없이 돈다 — 막지는 않는다).
 *  전체 잠금을 끝내 못 만들면(막힘한도ms 동안 권한 오류만 났다) 그 오류를 던진다 — 막힘한도ms는 시험만 준다. */
function 자리잡기(폴더, { 수 = 기본자리, 기다림ms = 줄한도ms, 간격ms = 2000, 막힘한도ms = 잠금막힘한도ms } = {}) {
  const 시작 = Date.now();
  const 초 = () => Math.round((Date.now() - 시작) / 1000);
  fs.mkdirSync(폴더, { recursive: true });
  for (;;) {
    let 내자리 = null, 쥔수 = 0;
    const 풀기 = 잠그기(폴더, { 막힘한도ms });
    try {
      const 지금 = Date.now();
      for (const 이름 of fs.readdirSync(폴더)) {
        const m = 표식.exec(이름);
        if (!m) continue;
        let 수정ms;
        try { 수정ms = fs.statSync(path.join(폴더, 이름)).mtimeMs; } catch { continue; } // 그새 놓은 표
        if (!살아있나(Number(m[1])) || 지금 - 수정ms > 자리낡음ms) { try { fs.rmSync(path.join(폴더, 이름), { force: true }); } catch { /* 다음 바퀴 */ } continue; }
        쥔수++;
      }
      if (쥔수 < 수) {
        내자리 = path.join(폴더, `${String(지금).padStart(15, '0')}-${process.pid}-${Math.random().toString(36).slice(2, 8) || '0'}.lock`);
        fs.writeFileSync(내자리, '', { flag: 'wx' });
      }
    } finally { 풀기(); }
    if (내자리) {
      const 놓을곳 = 내자리;
      return { 번호: 쥔수, 수, 기다린초: 초(), 놓기: () => { try { fs.rmSync(놓을곳, { force: true }); } catch { /* 이미 없다 */ } } };
    }
    if (Date.now() - 시작 >= 기다림ms) return { 번호: null, 수, 기다린초: 초(), 놓기: () => {} };
    잠깐(Math.max(10, 간격ms)); // 0이면 CPU를 헛돈다
  }
}

/** 자리 설정 — 시험이 폴더·수·기다림·간격을 준다(0도 그 값 그대로). SYNK_관련시험_자리=끔이면 null(안 잡는다). */
function 자리설정(root, 자리, env = process.env) {
  if (자리 === false || env.SYNK_관련시험_자리 === '끔') return null;
  const 준 = 자리 || {};
  const 폴더 = 준.폴더 || (지도자리(root) && path.join(지도자리(root), '자리'));
  if (!폴더) return null;
  const 수 = Number(준.수 || env.SYNK_관련시험_자리) || 기본자리;
  const 값 = (v) => (Number.isFinite(v) && v >= 0 ? v : undefined);
  return { 폴더, 수: Math.max(1, Math.floor(수)),
    ...(값(준.기다림ms) !== undefined ? { 기다림ms: 준.기다림ms } : {}), ...(값(준.간격ms) !== undefined ? { 간격ms: 준.간격ms } : {}) };
}

// 로컬 node --test를 시작할 때만 기존 Windows 대기열에 합류한다.
// 상위 시험이 이미 자리를 쥔 하위 시험은 다시 줄을 서면 서로 기다리게 된다.
function 개발시험자리({ root, 시험, env = process.env, 한도ms = 0 }, 실행) {
  if (process.platform !== 'win32' || !시험.length || process.env.NODE_TEST_CONTEXT ||
      env.NODE_TEST_CONTEXT || require('./lib/ego차례.js').가드꺼짐(env)) return 실행();
  const 설정 = 자리설정(root, { 기다림ms: 줄한도ms }, env);
  if (!설정) return 실행();
  const 공유 = !env.SYNK_관련시험_자리 && require('./lib/관련시험몰이.cjs').로컬상한(env) === 4;
  // 입력이 패턴이면 실제 파일이 더 많을 수 있다.
  const 파일수 = 시험.some(f => /[*?\[\]{}]/.test(f)) ? 4 : 시험.length;
  const 잡음 = require('./lib/관련시험줄.cjs').순서대로(설정.폴더,
    { ...설정, 공유, 파일수, 한도ms }, { 잠그기, 살아있나, 잠깐, 단조ms, 표식, 자리낡음ms });
  try { return 실행(); } finally { 잡음.놓기(); }
}

/** 새파일: 이번 push로 처음 들어가는 경로 — SYNK_새파일(JSON 배열)로 넘긴다. push 전 작업본에서는 아직 추적 밖이라
 *  git ls-files로 훑는 시험이 못 본다(10-21 지면폰트 ⑦ 빨강 두 번이 모두 새 지면이었다 — tests/_git밖.js 이번push새파일).
 *  자리: 위 「자리」 — 시험이 { 폴더, 수, 기다림ms, 간격ms }를 주거나 false로 끈다(끄면 실행 한도가 15분이다, 기본한도). 결과의 자리 = { 번호, 수, 기다린초 }. */
const 몰이파일 = path.join(__dirname, 'lib', '관련시험몰이.cjs');

/** 일꾼: tools/일꾼시험.js 준비()가 돌려준 것({ 실행, 한도ms }). 주면 일꾼 서버에서 먼저 돈다(2026-11-26).
 *  기준: 일꾼은 관문을 일꾼 이전(이 PC 작업본으로 한 번)보다 약하게 만들지 않는다(Fable 설계 검토 일꾼몰이).
 *  서버도 같은 몰이(tools/lib/관련시험몰이.cjs)로 파일마다 따로 돌고, 판정은 이 PC와 같은 몰이판정이다. 그래서 파일마다 가린다(12-15 — 그전에는
 *  하나만 깨져도 고른 시험 전부를, 통과해도 파일의 82%를 이 PC가 다시 돌아 바쁜 날 15분 한도에 걸렸다).
 *  서버가 깨끗이 끝낸 파일(종료 0 · 온전한 TAP) → 서버 결과를 쓰고, 서버가 못 본 시험만 이 PC에서 이름으로 돈다(이PC몫). 거기서 깨지면 깨짐이고,
 *    한도 안에 끝까지 못 봤으면 깨진 것이 있든 없든 면제없음을 붙여 멈춘다 — 서버도 CI도 못 보기 때문이다(유호님 12-04 「막도록 고치기」).
 *  서버가 깨뜨렸거나 끝내지 못한 파일 → 그 파일을 이 PC에서 파일째 다시 돌려 그 결과를 쓴다(리눅스에서만 깨진 것으로 막지 않는다). 다만 서버 TAP에
 *    실제 실패가 찍힌 파일은 이 PC가 끝까지 통과해야만 올린다 — 결과에 면제없음을 붙여 시간 넘김 주의도, 공용 작업본의 남의 미커밋 면제도 쓰지 않게
 *    한다(git-publish-core, 일꾼몰이-3 GA1 · GA6 · GA8).
 *  서버 몰이가 종료 0과 장부 끝 줄로 끝나지 않았거나 장부를 못 읽으면 그 판을 믿지 않고 고른 시험 전부를 이 PC에서 돈다(일꾼으로).
 *  일꾼에서 시험이 안 돌았으면(되돌림) 다시 돌 만할 때 한 번 더 일꾼으로 돌고(다시돌만한가), 그래도 안 되면 이 PC에서 돈다. 다만 고른 파일이
 *    이 PC가 한도 안에 다 돌 수 있는 수(이PC감당수)를 넘으면 시작하지 않고 미리멈춤 결과를 낸다(12-18). 일꾼못씀(준비가 다시 해 볼 만한 까닭으로
 *    못 씀)을 주면 같은 기준으로 가른다. 결과의 일꾼 = { 결과, 초, 건너뜀, 이PC, 깨진시험, 느린코드, 안읽어뺌, 다시 } 또는 { 결과: '못 씀', 까닭, 다시 } —
 *    다시는 한 번 더 돌게 한 첫 판의 되돌림 까닭이다.
 *  가까운: 고르기가 낸 { 바꾼 코드: [가장 가까운 시험] } — 바꾼 코드의 윈도우 갈래를 이 PC에서 본다(이PC몫).
 *  바뀐: 고르기에 준 바꾼 경로 — 서버가 남긴 읽기 기록으로 그 경로를 읽은 시험만 이 PC에서 본다(이PC몫 · 바뀐것읽은시험). 없으면 좁히지 않는다.
 *  push가 거절돼 다시 쌓은 판은 여기서 다시 돌지 않는다 — git-publish-core가 첫 판의 결과로 올린다(일꾼 이전과 같다).
 *  다만 CI 희소 읽기 판정은 다시 쌓은 커밋의 워크플로로 다시 한다(희소다시판정, 12-07 GA1).
 *  머리: 실제로 올릴 커밋. 주면(없으면 일꾼.머리) 희소 규칙 · 조건부 등록부 · 추적 목록을 작업본이 아니라 그 커밋에서 읽는다(12-07 GA1).
 *  희소기록받기(자료): 희소 판정 재료를 직접 받는 콜백 — 중간 래퍼(운영사본.운영시험 따위)가 결과를 { ...r }로 펼쳐 기호 칸을 잃어도
 *  git-publish-core가 재료를 놓치지 않게 한다(12-07 GA4).
 *  측정바탕: 이 PC 작업본에서 돈 시험이 실제로 잰 커밋(git-publish-core의 만든.C — B 위의 내 변경). 주면 그 시험의 측정커밋을 이것으로 적어,
 *    작업본이 origin보다 뒤처진 첫 판에서도 만든.C와 올릴 커밋 사이에 바뀐 파일에 걸린 시험을 오래됨으로 가른다(12-07 설계 검토 P1-①).
 *  격리커밋: 참이면 root가 머리 커밋을 그대로 꺼낸 격리 사본이다(일꾼시험.격리희소시험) — 이 PC에서 돈 시험도 머리에서 잰 것으로 적고,
 *    끝까지 끝난 시험은 확정커밋에 올린다(12-07 3차 GA1).
 *  추가환경: 시험 프로세스 환경에 더할 값(격리 사본의 모듈 경계 NODE_OPTIONS 따위). NODE_OPTIONS는 이어 붙인다.
 *  실패TAP뿌리: 이 PC에서 깨진 파일의 TAP을 남길 저장소(없으면 root) — 격리 사본은 끝나면 지우므로 원본 저장소를 준다(실패TAP남기기, 12-17). */
function 돌리기(옵션) {
  const { root, 시험, 새파일 = [], 머리 = null, 일꾼 = null, 희소기록받기 = null, 측정바탕 = null, 격리커밋 = false } = 옵션;
  const 기준커밋 = 머리 || (일꾼 && typeof 일꾼.머리 === 'string' && 일꾼.머리) || null;
  if (!시험.length || process.env.SYNK_희소읽기 === '끔') return 한판돌리기({ ...옵션, 읽기: null });
  let 폴더 = null;
  try { 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-희소읽기-')); } catch (e) {
    // 기록 자리가 없으면 시험만 돌고, 못 본 것은 이유에 남긴다(막지 않는다 — CI가 다시 본다)
    const r = 한판돌리기({ ...옵션, 읽기: null });
    const 못봄글 = `CI 희소 읽기 못 봄(막지 않음): 읽기 기록 임시 폴더를 못 만들었다(${(e && (e.code || e.message)) || e})`;
    return { ...r, 이유: [r.이유, 못봄글].filter(Boolean).join(' · ') };
  }
  const 읽기 = { 폴더, 서버: null };
  try {
    // 파일별 셈을 재료에 남긴다 — 재실행 결과를 합칠 때 다시 돈 파일의 앞 셈을 빼는 데 쓴다(12-07 설계 검토 P2-④)
    const 파일셈 = {};
    const 바깥셈 = 옵션.파일별셈;
    const 셈받기 = (파일, 셈) => { 파일셈[파일] = { 시험: 셈.시험, 통과: 셈.통과 }; if (typeof 바깥셈 === 'function') 바깥셈(파일, 셈); };
    const r = 한판돌리기({ ...옵션, 읽기, 파일별셈: 셈받기 });
    // 시작하지 않고 멈춘 판(미리멈춤판)은 읽은 것이 없다 — 희소 판정을 붙이면 git-publish-core가 그 시험들을 재실행 대상으로 다시 돌러 간다(12-18)
    if (r && r.미리멈춤) return r;
    return 희소붙이기(r, { root, 시험, 새파일, 읽기, 커밋: 기준커밋, 희소기록받기, 측정바탕, 격리커밋, 파일셈 });
  } finally {
    try { fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* 임시 폴더라 다음 정리에 맡긴다 */ }
  }
}

/** 결과에 붙여 두는 희소 판정 재료(열거되지 않는 기호 칸) — JSON에는 나오지 않고, push가 거절돼 다시 쌓으면
 *  git-publish-core가 이것으로 새 커밋 기준 판정을 다시 한다(희소다시판정, 12-07 GA1).
 *  재료(자료): { 원본, 읽음, 인자, 직접읽음, 서버읽음, 서버인자, 확정읽음, 확정인자, 모름, 로컬모름, 측정커밋, 서버커밋, 확정커밋, 오래됨, 재실행대상, 파일셈, 커밋 }.
 *  측정커밋 · 서버커밋: 시험마다 그 기록을 어느 커밋에서 쟀나 · 일꾼 서버가 어느 커밋에서 읽음을 보냈나(12-07 GA2).
 *  확정커밋 · 확정읽음 · 확정인자: 깨끗한 커밋 그대로(일꾼 서버 · 격리 사본)에서 끝까지 끝난 시험과 그 읽기 — 희소합치기는 이것으로만 기록을 갈아 끼우고,
 *    이 읽기로 걸린 실패는 면제없음이다(12-07 3차 GA1 · 설계 검토 P1-②).
 *  오래됨: 읽기 기록이 낡아 버린 시험 전부(영속) — 확정 재실행 말고는 빠지지 않는다. 재실행대상: 그 가운데 올릴 커밋의 CI 워크플로가 실제로 도는 시험(12-07 3차 GA3). */
const 희소기록표 = Symbol('SYNK_희소기록');

/** CI가 받지 않는 파일을 읽었나(12-07, tools/lib/희소읽기.cjs) — 이 PC에서 돈 시험의 읽기 기록과 일꾼 서버가 보낸 시험별 읽음을 합쳐,
 *  시험마다 그 시험이 도는 워크플로(syntax-check · wide-tests · conditional-qa)의 sparse-checkout에 댄다. 걸리면 그 시험을 실패로 더해
 *  올리기를 막는다. 판정을 못 했으면(워크플로를 못 읽음 · git이 낡음 · 서버가 읽음을 안 보냄 · 이 PC 기록이 빔) 이유에 적기만 한다 — CI가 다시 본다.
 *  커밋: 실제로 올릴 커밋 — 주면 워크플로 · 등록부를 그 커밋에서 읽고, 시험이 연 파일이 그 커밋에 없으면 짚는다(GA1). */
function 희소붙이기(r, { root, 시험, 새파일, 읽기, 커밋 = null, 희소기록받기 = null, 측정바탕 = null, 격리커밋 = false, 파일셈 = {} }) {
  const 희소 = require('./lib/희소읽기.cjs');
  let 로컬;
  try {
    로컬 = 희소.시험읽음({ root, 시험, 폴더: 읽기.폴더, 커밋, 더할추적: 새파일, 직접도: true });
  } catch (e) {
    return 희소결과(r, { 걸림: [], 못봄: [`읽기 기록을 묶지 못했다(${e.message})`] }, false);
  }
  const 읽음 = { ...로컬.읽음 }, 인자 = { ...로컬.인자 }, 직접읽음 = { ...(로컬.직접읽음 || {}) }, 서버읽음 = {}, 서버인자 = {}, 모름 = [];
  const 합치기 = (표, t, 목록) => { if (Array.isArray(목록) && 목록.length) 표[t] = [...new Set([...(표[t] || []), ...목록])].sort(); };
  // 이름만 돈 시험의 읽기는 일부다 — 서버가 그 시험의 읽음을 안 보냈으면 본 것으로 치지 않는다(12-15)
  const 로컬본 = new Set(로컬.본.filter((t) => !읽기.이름만?.has(t)));
  const 서버 = 읽기.서버 ? 읽기.서버.읽음 : null;
  const 서버본 = new Set(서버 && Array.isArray(서버.본) ? 서버.본 : []);
  if (읽기.서버) {
    for (const t of 읽기.서버.시험) {
      if (서버본.has(t)) {
        합치기(읽음, t, 서버.읽음?.[t]); 합치기(인자, t, 서버.인자?.[t]);
        합치기(서버읽음, t, 서버.읽음?.[t]); 합치기(서버인자, t, 서버.인자?.[t]);
      } else if (!로컬본.has(t)) 모름.push(t);
    }
  }
  // 이 PC에서 돌았는데 읽기 기록이 비거나 빠진 시험(12-07 GA3) — 서버 쪽 누락(모름)과 겹치지 않게 따로 적는다
  const 서버모름집합 = new Set(모름);
  const 고른 = 시험.map((t) => String(t).replace(/\\/g, '/'));
  const 로컬모름 = 고른.filter((t) => !서버본.has(t) && !로컬본.has(t) && !서버모름집합.has(t));
  // 측정커밋: 일꾼 서버 · 격리 사본은 올릴 커밋 그대로 돈다. 이 PC 작업본은 측정바탕(만든.C)을 잰 것이다(12-07 설계 검토 P1-①).
  const 측정커밋 = 커밋 ? Object.fromEntries(고른.map((t) => [t, 서버본.has(t) || 격리커밋 ? 커밋 : 측정바탕 || 커밋])) : {};
  const 서버커밋 = 커밋 ? Object.fromEntries([...서버본].filter((t) => 고른.includes(t)).map((t) => [t, 커밋])) : {};
  // 끝까지 끝난 시험만 확정한다(12-07 설계 검토 P1-②) — 한도에 끊긴 시험의 읽기는 일부뿐이다. 끝난시험이 없는 옛 꼴 결과는 끊기지 않았을 때만 고른 시험 전부로 본다.
  const 끝난집합 = Array.isArray(r.끝난시험) ? new Set(r.끝난시험) : new Set(r.시간넘김 ? [] : 고른);
  const 서버끝난 = new Set(읽기.서버 && Array.isArray(읽기.서버.끝난시험) ? 읽기.서버.끝난시험 : []);
  const 확정커밋 = {}, 확정읽음 = {}, 확정인자 = {};
  if (커밋) {
    for (const t of 고른) {
      const 서버확정 = Boolean(읽기.서버) && 서버본.has(t) && 서버끝난.has(t);
      const 격리확정 = 격리커밋 && 로컬본.has(t) && 끝난집합.has(t);
      if (!서버확정 && !격리확정) continue;
      확정커밋[t] = 커밋;
      if (서버확정) { 합치기(확정읽음, t, 서버.읽음?.[t]); 합치기(확정인자, t, 서버.인자?.[t]); }
      if (격리확정) { 합치기(확정읽음, t, 로컬.읽음[t]); 합치기(확정인자, t, 로컬.인자[t]); }
    }
  }
  const 자료 = { 원본: r, 읽음, 인자, 직접읽음, 서버읽음, 서버인자, 확정읽음, 확정인자, 모름, 로컬모름, 측정커밋, 서버커밋, 확정커밋, 오래됨: [], 파일셈, 커밋 };
  return 희소적용(자료, { root, 커밋, 희소기록받기 });
}

/** push가 거절돼 새 커밋 위에 다시 쌓았을 때 — 첫 판의 읽기 기록을 새 커밋의 워크플로 · 등록부 · 추적 목록에 다시 댄다(12-07 GA1).
 *  다시 쌓는 사이 시험 · 그 시험이 읽거나 불러오는 파일이 바뀐 시험은 낡은 기록을 쓰지 않고 오래됨(못봄)으로 돌린다(12-07 GA2) —
 *  부르는 쪽이 새 커밋에서 그 시험만 다시 돌려 희소합치기로 갈아 끼운 뒤 다시 판정할 수 있다. */
function 희소다시판정(자료, { root, 커밋, 희소기록받기 = null }) {
  return 희소적용(자료, { root, 커밋, 희소기록받기 });
}

/** 시험별 재료 칸 — 희소합치기가 시험 하나의 기록을 통째로 갈아 끼운다. */
const 시험별칸 = ['읽음', '인자', '직접읽음', '서버읽음', '서버인자', '확정읽음', '확정인자', '측정커밋', '서버커밋', '확정커밋'];

/** 앞 재료(앞자료)의 오래됨 시험만 새 커밋에서 다시 돈 재료(새자료)로 갈아 끼운다(12-07 GA2). 새 커밋 그대로(일꾼 서버 · 격리 사본) 끝까지 끝나
 *  확정커밋이 그 커밋인 시험만 갈아 끼우고 오래됨에서 뺀다 — 오래됨에서 빠지는 길은 이것 하나다(12-07 3차 GA3). 이 PC 작업본에서만 돈 시험 ·
 *  한도에 끊겨 끝나지 않은 시험은 갈아 끼우지 않고 오래됨으로 남긴다(못봄, 설계 검토 P1-②). */
function 희소합치기(앞자료, 새자료, 대상 = null) {
  const 낡은 = new Set(앞자료.오래됨 || []);
  const 후보 = new Set(Array.isArray(대상) ? 대상 : 낡은);
  const 새커밋 = 새자료 && 새자료.커밋;
  const 바꿈 = new Set([...후보].filter((t) => 새커밋 && 새자료.확정커밋?.[t] === 새커밋));
  const 결과 = { ...앞자료 };
  for (const 칸 of 시험별칸) {
    const 표 = { ...(앞자료[칸] || {}) };
    for (const t of 바꿈) {
      delete 표[t];
      if (새자료[칸] && Object.hasOwn(새자료[칸], t)) 표[t] = 새자료[칸][t];
    }
    결과[칸] = 표;
  }
  for (const 칸 of ['모름', '로컬모름']) {
    결과[칸] = [...(앞자료[칸] || []).filter((t) => !바꿈.has(t)), ...(새자료[칸] || []).filter((t) => 바꿈.has(t))];
  }
  결과.오래됨 = [...낡은].filter((t) => !바꿈.has(t)).sort();
  // 파일별 셈 — 다시 돈 시험 파일은 새 셈으로 바꾼다(원본 합치기가 쓴다)
  const 새셈 = (새자료 && 새자료.파일셈) || {};
  결과.파일셈 = { ...(앞자료.파일셈 || {}) };
  for (const t of 후보) { delete 결과.파일셈[t]; if (Object.hasOwn(새셈, t)) 결과.파일셈[t] = 새셈[t]; }
  return 결과;
}

/** 모은 읽기(자료)를 커밋(없으면 작업본)의 희소 규칙에 대어 원본 결과에 붙인다. */
function 희소적용(자료, { root, 커밋 = null, 희소기록받기 = null }) {
  const 희소 = require('./lib/희소읽기.cjs');
  const 원본 = 자료.원본;
  let 판, 확정 = false;
  // 오래됨은 영속 집합이다 — 아래 어느 길(이른 반환 · 예외)로 빠져도 앞 재료의 오래됨을 줄이지 않는다(12-07 3차 GA3).
  let 새자료 = { ...자료, 커밋, 오래됨: [...new Set(자료.오래됨 || [])].sort(), 재실행대상: [] };
  try {
    let { 읽음 = {}, 인자 = {}, 직접읽음 = {}, 서버읽음 = {}, 서버인자 = {}, 측정커밋 = {}, 서버커밋 = {} } = 자료;
    // 옛 꼴 재료(확정커밋 없음)는 서버 기록을 확정으로 본다
    let 확정커밋 = 자료.확정커밋 || 서버커밋, 확정읽음 = 자료.확정읽음 || 서버읽음, 확정인자 = 자료.확정인자 || 서버인자;
    const 덧못봄 = [];
    // 다시 쌓는 사이 시험이나 그 시험이 읽은 · 불러오는 파일이 바뀌었으면 그 시험의 기록은 낡았다 — 새 커밋 규칙에 대지 않는다(12-07 GA2)
    const 오래됨 = new Set(자료.오래됨 || []);
    if (커밋) {
      const 앞커밋별 = new Map();
      for (const [t, 앞] of Object.entries(측정커밋)) {
        if (!앞 || 앞 === 커밋) continue;
        if (!앞커밋별.has(앞)) 앞커밋별.set(앞, []);
        앞커밋별.get(앞).push(t);
      }
      let 찾기 = null;
      for (const [앞, 시험들] of 앞커밋별) {
        let 바뀐;
        try { 바뀐 = new Set(희소.커밋바뀐파일(root, 앞, 커밋)); } catch (e) {
          for (const t of 시험들) 오래됨.add(t);
          덧못봄.push(e.message);
          continue;
        }
        if (!바뀐.size) continue;
        if (!찾기) 찾기 = 불러오는파일찾기(root);
        for (const t of 시험들) {
          let 이어진 = null;
          try { 이어진 = 찾기(t); } catch { /* 모르면 읽기 기록만으로 가른다 */ }
          const 볼것 = [t, ...(읽음[t] || []), ...(인자[t] || []), ...(직접읽음[t] || []), ...(서버읽음[t] || []), ...(서버인자[t] || []), ...(이어진 || [])];
          if (볼것.some((p) => 바뀐.has(p))) 오래됨.add(t);
        }
      }
      if (오래됨.size) {
        const 빼기 = (표) => Object.fromEntries(Object.entries(표 || {}).filter(([t]) => !오래됨.has(t)));
        읽음 = 빼기(읽음); 인자 = 빼기(인자); 직접읽음 = 빼기(직접읽음); 서버읽음 = 빼기(서버읽음); 서버인자 = 빼기(서버인자);
        측정커밋 = 빼기(측정커밋); 서버커밋 = 빼기(서버커밋); 확정커밋 = 빼기(확정커밋); 확정읽음 = 빼기(확정읽음); 확정인자 = 빼기(확정인자);
      }
    }
    // 다음 판정(다시 쌓기 한 번 더)에서도 낡은 기록을 쓰지 않게 뺀 채로 넘긴다. 오래됨은 낡은 시험 전부(영속)이고,
    // 이번 커밋의 워크플로가 실제로 도는 것만 재실행대상으로 따로 낸다(12-07 3차 GA3 — 지금 CI 목록에서 빠진 시험도 표시를 잃지 않는다)
    새자료 = { ...자료, 읽음, 인자, 직접읽음, 서버읽음, 서버인자, 확정읽음, 확정인자, 측정커밋, 서버커밋, 확정커밋, 커밋, 오래됨: [...오래됨].sort(), 재실행대상: [] };
    // 다시 쌓는 사이 원격에서 지워진 파일을 새 커밋 기준으로 짚지 않게, 그 커밋에 있는 파일만 댄다(직접읽음은 거르지 않는다 — 커밋에 없는 파일을 가르는 몫이다)
    let 커밋파일 = null;
    if (커밋) {
      try { 커밋파일 = new Set(희소.커밋추적목록(root, 커밋)); } catch (e) {
        덧못봄.push(`커밋 ${String(커밋).slice(0, 10)}의 파일 목록을 못 읽어 커밋에 없는 파일 · 지운 파일을 가르지 못했다(${e.message})`);
      }
    }
    if (커밋파일 && 자료.커밋 !== 커밋) {
      const 거르기 = (표) => Object.fromEntries(Object.entries(표 || {}).map(([t, 목록]) => [t, 목록.filter((p) => 커밋파일.has(p))]).filter(([, 목록]) => 목록.length));
      읽음 = 거르기(읽음); 인자 = 거르기(인자); 서버읽음 = 거르기(서버읽음); 서버인자 = 거르기(서버인자);
    }
    const 읽기함수 = 커밋 ? 희소.커밋파일읽기(root, 커밋) : (rel) => 흐름글(root, rel);
    판 = 희소.희소판정({ root, 읽음, 인자, 직접읽음, 커밋파일, 모름: 자료.모름 || [], 로컬모름: 자료.로컬모름 || [], 오래됨: [...오래됨].sort(),
      흐름글읽기: 읽기함수, 파일읽기: 읽기함수 });
    // 오래됨은 영속으로 두고(원격이 그 시험을 되살리면 다시 잡는다), 재실행대상은 올릴 커밋에 실제로 있는 시험 파일만(12-07 4차 GA1)
    새자료.재실행대상 = 커밋파일 ? (판.오래됨 || []).filter((t) => 커밋파일.has(t)) : (판.오래됨 || []);
    if (덧못봄.length) 판 = { ...판, 못봄: [...판.못봄, ...덧못봄] };
    // 일꾼 서버나 격리 사본이 바로 이 커밋에서 끝까지 돌며 실제로 읽었고, 이 커밋의 희소 규칙이 뺀 파일이면 확정된 실패다 — 공용 작업본의 남의 미커밋 탓일 수 없다(GA2 · 3차 GA1).
    // 앞 커밋에서 잰 기록을 다시 댄 것(서버커밋이 이 커밋이 아님)은 확정하지 않는다(12-07 GA2) · 커밋에 없는 파일은 이 PC 기록이라 확정하지 않는다.
    if (커밋 && 판.걸림.length) {
      const 자식명령 = new Set(희소.흐름들.filter((x) => x.자식명령).map((x) => x.이름));
      // 시험없음은 워크플로 · 등록부와 파일 목록을 둘 다 올릴 커밋에서 읽어 가른 것이라 늘 확정이다(12-07 5차 GA1)
      확정 = 판.걸림.some((x) => x.시험없음) || 판.걸림.some((x) => !x.커밋없음 && !x.시험없음 && 확정커밋[x.시험] === 커밋
        && x.파일들.some((f) => (확정읽음[x.시험] || []).includes(f) || (자식명령.has(x.흐름) && (확정인자[x.시험] || []).includes(f))));
    }
  } catch (e) {
    판 = { 걸림: [], 못봄: [`읽기 기록을 묶지 못했다(${e.message})`] };
  }
  const 결과 = 희소결과(원본, 판, 확정);
  Object.defineProperty(결과, 희소기록표, { value: 새자료, enumerable: false });
  if (typeof 희소기록받기 === 'function') 희소기록받기(새자료);
  return 결과;
}

function 희소결과(r, 판, 확정) {
  const 희소 = require('./lib/희소읽기.cjs');
  const 못봄글 = 판.못봄.length ? `CI 희소 읽기 못 봄(막지 않음): ${판.못봄.join(' · ')}` : null;
  if (!판.걸림.length) return 못봄글 ? { ...r, 이유: [r.이유, 못봄글].filter(Boolean).join(' · ') } : { ...r };
  const 보기 = (x) => `${x.파일들.slice(0, 3).join(', ')}${x.파일들.length > 3 ? ` 외 ${x.파일들.length - 3}개` : ''}`;
  const 실패 = 판.걸림.map((x) => ({ 이름: x.시험없음 ? `${x.시험} (${x.흐름} CI에 직접 적힌 시험이 올릴 커밋에서 지워짐)`
    : x.커밋없음 ? `${x.시험} (올릴 커밋에 없는 파일을 읽음: ${보기(x)})` : `${x.시험} (${x.흐름} CI가 받지 않는 파일을 읽음: ${보기(x)})`, 위치: x.시험, 파일: x.시험 }));
  const 걸림글 = 판.걸림.slice(0, 2).map(희소.걸림글).join(' · ') + (판.걸림.length > 2 ? ` · 그 밖에 ${판.걸림.length - 2}건` : '');
  return { ...r, 통과함: false, 시험: (r.시험 || 0) + 실패.length, 실패수: (r.실패수 || 0) + 실패.length, 실패: [...(r.실패 || []), ...실패],
    이유: [걸림글, r.이유, 못봄글].filter(Boolean).join(' · '), 희소: 판, ...(r.면제없음 || 확정 ? { 면제없음: true } : {}) };
}

/** 공용 꾸러미 빌림(tools/lib/공용꾸러미빌림.cjs)을 한판돌리기 안에서만 부른다 — 맨 위에서 부르다 그 파일이 없으면 이 도구 전체가 불러지지 않고,
 *  git-publish-core의 있으면()은 그것을 「관련 시험 도구 없음」으로 보아 관련 시험을 건너뛴다. 없거나 던지면 null(빌리지 않고 전처럼 돈다). */
function 꾸러미빌림() { try { return require('./lib/공용꾸러미빌림.cjs'); } catch { return null; } }

// 이 PC의 파일별 시험 시간 장부(12-19) — 공용 git 폴더의 synk-관련시험/ 아래라 이 저장소의 워크트리 모두가 같이 읽고 쓴다. 몰이가 파일 전체 판의 시간과
// 한도에 끊긴 판의 시간을 남기고(tools/lib/관련시험몰이.cjs 시간남기기), 다음 이 PC 판이 그것으로 앞 묶음의 차례를 정한다(차례정하기).
const 시간장부이름 = '이PC시간.json';
/** 요약 줄에 붙이는 띄운 차례 — 앞 묶음의 차례를 왜 바꿨고 무엇을 맨 앞에 띄웠나, 시간을 재는 시험을 혼자 두지 않았나 */
const 띄움글 = ({ 차례바꿈: 바꿈, 선행함께 }) => {
  const 말 = [바꿈 ? `${바꿈.까닭 === '앞끊김' ? '지난번 한도에 끊긴 파일' : '오래 걸리는 파일'}부터 띄움: ${(바꿈.앞 || [])[0] || '?'}` : null,
    선행함께 ? 'PC가 바빠 시간을 재는 시험도 다른 시험과 함께 띄움' : null].filter(Boolean);
  return 말.length ? `(${말.join(', ')})` : '';
};

/** 앞수: 시험 앞쪽의 묶음 크기(이PC몫의 꼭 볼 것과 서버가 깨뜨린 것). 서버초: { 파일: 서버에서 그 파일에 걸린 초 } — 앞 묶음을 다시 세울 때 이 PC에서
 *  잰 시간이 없는 파일의 예상이다(끝내지 못한 파일의 Infinity는 빼서 모르는 파일로 둔다). 시간장부: 그 장부 자리(주지 않으면 공용 git 폴더, null이면
 *  쓰지도 읽지도 않는다). 받은 차례로는 앞 묶음이 한도 안에 못 끝날 것으로 보일 때만 앞 묶음을 다시 세워 일 파일의 앞차례로 싣고 결과에 차례바꿈을
 *  남긴다. 일꾼 갈래는 차례를 바꾼 판이 한도에 끊기면 무엇이 끊겼든 멈춘다(12-19, Fable 설계 검토).
 *  부하재기: 이 PC의 부하를 한 번 재는 함수(기본 tests/_부하판정.cjs machineLoad) — 시험이 한가함과 바쁨을 고정할 때만 준다(선행함께할까). */
function 한판돌리기({ root, 시험, 워크트리 = false, 새파일 = [], 자리 = undefined, 한도ms = 기본한도(자리), 일꾼 = null, 가까운 = null, 바뀐 = null, 무늬 = null, 빼고 = null, 가벼움 = false, 파일별셈, 읽기 = null, 추가환경 = null, 격리커밋 = false,
  머리 = null, 올릴바탕 = null, 올릴가지 = null, 올릴원격 = null, 윈도우CI덮음 = null, 실패TAP뿌리 = null, 일꾼못씀 = null, 앞수 = 0, 서버초 = null, 시간장부 = undefined, 부하재기 = undefined }) {
  if (!시험.length) return { 통과함: true, 시험: 0, 통과: 0, 실패수: 0, 실패: [], 초: 0 };
  const 감당환경 = 추가환경 && typeof 추가환경 === 'object' ? { ...process.env, ...추가환경 } : process.env;
  if (일꾼 && typeof 일꾼.실행 === 'function') {
    const 여기서 = (목록, 셈받기, 덧 = {}) => 한판돌리기({ root, 시험: 목록, ...덧, 워크트리, 한도ms, 새파일, 자리, 파일별셈: 셈받기, 읽기, 추가환경, 격리커밋, 실패TAP뿌리, 시간장부, 부하재기 });
    const 서버셈 = new Map(), PC셈 = new Map();
    const 한번 = () => {
      const 시작 = Date.now();
      let 답;
      try { 답 = 일꾼으로({ root, 시험, 새파일, 한도ms, 일꾼, 파일별셈: (파일, 셈) => 서버셈.set(파일, 셈), 읽기 }); } catch (e) { 답 = { 되돌림: `일꾼 오류 — ${e.message}`, 던짐: true }; }
      return { 답, 초: Math.round((Date.now() - 시작) / 1000) };
    };
    let { 답, 초: 쓴초 } = 한번();
    // 일꾼이 되돌았으면 다시 돌 만할 때 한 번 더 일꾼으로 돈다(위 다시한도초, 12-18). 실행은 둘째 판에 꾸러미를 새로 올린다(일꾼시험.js 판마다꾸러미).
    let 다시 = null, 첫초 = 0;
    if (답.되돌림 && 다시돌만한가(답, 쓴초)) {
      다시 = 답.되돌림;
      첫초 = 쓴초;
      서버셈.clear();
      const 둘째 = 한번();
      답 = 둘째.답;
      쓴초 += 둘째.초;
    }
    if (답.되돌림) {
      const 표 = { 결과: '못 씀', 까닭: 답.되돌림, ...(다시 ? { 다시 } : {}) };
      // 고른 파일이 모두 이 PC 몫이다 — 한도 안에 다 돌 수 없으면 자리를 기다리지도 않고 멈춘다(미리멈춤판)
      const 멈춤 = 미리멈춤판(시험.length, { 한도ms, 초: 쓴초, env: 감당환경 });
      if (멈춤) return { ...멈춤, 일꾼: 표 };
      return { ...여기서(시험, 파일별셈), 일꾼: 표 };
    }
    const { 서버봄, ...받은원격 } = 답;
    // 한 번 더 돌아 된 판의 초에는 되돌았던 첫 판의 초도 든다 — push가 그만큼 기다렸다
    const 원격 = 다시 ? { ...받은원격, 초: (받은원격.초 || 0) + 첫초 } : 받은원격;
    let 몫 = 이PC몫(root, 시험, 원격, 서버봄, 가까운, 바뀐);
    // 이 PC 몫이 남았을 때만, 이번 push(바탕 위 올릴 커밋 · 올릴 가지)에 실제로 뜨는 GitHub 윈도우 CI가 파일째 도는 시험을 센다(12-17, tools/lib/윈도우CI덮음.cjs)
    let 창 = null;
    if (몫.차례.length && 머리 && 올릴바탕 && 올릴가지) {
      const 덮음 = (윈도우CI덮음 || require('./lib/윈도우CI덮음.cjs').덮음계산)({ root, 머리, 앞: 올릴바탕, 가지: 올릴가지, 원격: 올릴원격 || 'origin' });
      if (덮음.파일?.size) 몫 = 이PC몫(root, 시험, 원격, 서버봄, 가까운, 바뀐, 덮음);
      // 뺀: 이 PC가 돌지 않은 파일 — git-publish-core가 push 바로 앞에서 실제로 올릴 커밋의 push도 그 파일을 덮는지 다시 센다(덮음확인)
      const 뺀 = 몫.윈도우CI.파일;
      창 = { 파일: 뺀.length, 흐름: (덮음.흐름 || []).filter((x) => x.뜸).map((x) => x.흐름),
        ...(뺀.length ? { 뺀: [...뺀] } : {}), ...(덮음.모름 ? { 모름: 덮음.모름 } : {}) };
    }
    const 표 = { 결과: 판정글(원격), 초: 원격.초, ...(원격.건너뜀 ? { 건너뜀: 원격.건너뜀 } : {}),
      ...(원격.통과함 ? {} : { 깨진시험: 원격.실패.slice(0, 5).map((x) => x.이름) }), ...(몫.느린코드.length ? { 느린코드: 몫.느린코드 } : {}),
      ...(몫.안읽어뺌.length ? { 안읽어뺌: 몫.안읽어뺌.length } : {}), ...(창 ? { 윈도우CI: 창 } : {}), ...(다시 ? { 다시 } : {}) };
    // 최종 결과에 쓴 파일별 셈을 바깥(돌리기의 셈받기)에 알린다 — 재실행 원본합치기가 앞 셈을 뺄 수 있게(12-07 4차 GA3)
    const 합계 = { 시험: 0, 통과: 0, 실패수: 0, 취소: 0, 건너뜀: 0, 할일: 0 };
    const 세기 = (쓸셈) => { for (const 파일 of 시험) { const 셈 = 쓸셈(파일); if (셈) { 셈더하기(합계, 셈); 파일별셈?.(파일, 셈); } } };
    if (!몫.차례.length) { 세기((파일) => 서버셈.get(파일)); return { ...원격, 일꾼: 표 }; }
    // 솔리오 자동 갱신에서만 순서를 조정한다. 파일, 이름 무늬와 판정은 그대로다.
    const 순서 = process.env.SYNK_SOLIO_PC_ORDER;
    const 차례 = 순서 ? require('./lib/solio-pc-order.cjs').order(몫, 서버봄.초, 순서) : 몫.차례;
    // 그 갱신이 세운 차례는 다시 세우지 않는다 — 앞수를 주지 않으면 차례정하기가 돌지 않아, 갱신이 읽는 멈춤 이유 글(solio-index-refresh.cjs refusal)도 그대로다
    const 여기 = 여기서(차례, (파일, 셈) => PC셈.set(파일, 셈), { 무늬: 몫.무늬, 빼고: 몫.빼고, 가벼움: 몫.가벼움, ...(순서 ? {} : { 앞수: 몫.앞수, 서버초: 서버봄.초 }) });
    if (읽기) 읽기.이름만 = new Set([...PC셈].filter(([, 셈]) => 셈.이름만).map(([파일]) => 파일));
    // 끝난시험: 서버에서 끝난 것과 이 PC에서 끝난 것(12-07 설계 검토 P1-②)
    const 덧 = { 초: 원격.초 + 여기.초, 끝난시험: [...new Set([...(원격.끝난시험 || []), ...(여기.끝난시험 || [])])].sort(),
      // 솔리오 자동 갱신은 결과 글을 글자까지 맞춰 읽는다(solio-index-refresh.cjs refusal) — 띄운 차례는 칸으로만 남긴다
      일꾼: { ...표, 이PC: { 파일: 몫.차례.length, 결과: `${판정글(여기)}${순서 ? '' : 띄움글(여기)}`, 초: 여기.초,
        ...(여기.차례바꿈 ? { 차례바꿈: 여기.차례바꿈 } : {}), ...(여기.선행함께 ? { 선행함께: true } : {}) } } };
    if (여기.통과함) {
      // 서버가 깨끗이 끝낸 파일은 서버 셈, 나머지는 이 PC 셈이다 — 두 곳에서 본 파일을 두 번 세지 않는다. 빼고 돌다 숨은 시험이 나와 파일 전체를 돈
      // 파일은 이 PC 셈이다 — 서버에 없던 윈도우 시험의 셈이 빠지지 않게(새 사슬 1회차 GPT GB3)
      const 숨은판 = (파일) => Object.hasOwn(몫.빼고, 파일) && PC셈.has(파일) && !PC셈.get(파일).이름만;
      세기((파일) => (서버봄.깨끗.has(파일) && !숨은판(파일) ? 서버셈 : PC셈).get(파일));
      return { ...여기, ...합계, ...덧 };
    }
    // 이 PC가 파일째 돈 파일은 실패를 확인한 이 PC 셈, 이름만 돌았거나 서버에서만 본 파일은 서버 셈이다
    세기((파일) => (PC셈.has(파일) && !PC셈.get(파일).이름만 ? PC셈.get(파일) : 서버봄.깨끗.has(파일) ? 서버셈.get(파일) : null));
    // 서버 TAP에 실제 실패가 찍힌 파일을 이 PC가 파일째 통과로 뒤집지 못했으면 그 실패를 결과에도 넣는다 — 요약이 「시간 넘김 · 0개 깨짐」으로
    // 보이지 않게(일꾼몰이-4 GA1)
    const 못뒤집음 = 원격.실패.filter((x) => !x.기록없음 && !PC셈.get(x.파일)?.깨끗);
    // 꼭 볼 파일은 서버도 CI도 못 본다. 한도에 끊겨 못 본 것이 남았으면 깨진 것이 없어도, 하나가 깨졌어도 시간 넘김 주의나 남의 미커밋 면제로
    // 올리지 않고 멈춘다(GPT 검수 origin-261202-전체-worker-lean-slots-a GA1 · -b GA2, 유호님 12-04 「막도록 고치기」).
    const 꼭남음 = 여기.시간넘김 ? [...몫.꼭].filter((파일) => !(여기.끝난시험 || []).includes(파일)) : []; // 못 본 것만 센다(GPT GA12)
    // 앞 묶음을 다시 세워 돈 판(12-19)은 한도에 끊기면 무엇이 끊겼든 멈춘다 — 앞 묶음을 더 돌게 하면 뒤 묶음이 늦게 시작해, 받은 차례였다면 한도 안에
    // 잡았을 뒤 묶음의 실패가 끊김 주의로 바뀔 수 있다. 차례를 바꿔 올라가는 판은 고른 파일이 모두 끝까지 돈 판뿐이다(Fable 설계 검토).
    const 차례끊김 = Boolean(여기.차례바꿈 && 여기.시간넘김);
    const 이유 = [
      못뒤집음.length ? `서버에서 깨진 시험(${못뒤집음.slice(0, 3).map((x) => x.이름).join(', ')}${못뒤집음.length > 3 ? ' …' : ''})을 이 PC가 끝까지 통과로 뒤집지 못했다` : null,
      꼭남음.length ? `이 PC에서만 볼 수 있는 파일 ${꼭남음.length}개를 끝까지 못 봤다(서버도 CI도 못 보는 파일이다 — PC가 덜 바쁠 때 다시 올린다)` : null,
      차례끊김 ? '먼저 볼 파일의 차례를 바꿔 띄운 판이 한도 안에 다 끝나지 않았다(차례를 바꾼 판은 끊긴 파일을 시간 넘김 주의로 넘기지 않는다 — PC가 덜 바쁠 때 다시 올린다)' : null,
      여기.이유].filter(Boolean).join(' · ');
    // 요약 없이 죽은 파일과 이름만 돌다 깨진 시험은 위 셈에 서버 셈으로 들었다 — 깨진 수가 이 PC가 찍은 실패보다 작지 않게 한다(GPT GA11 · 카본 A3)
    return { ...여기, ...합계, 시험: 합계.시험 + 못뒤집음.length, 실패수: Math.max(합계.실패수, 여기.실패.length) + 못뒤집음.length, 실패: [...못뒤집음, ...여기.실패], ...덧,
      ...(순서 && 여기.한도종료 && 꼭남음.length && 원격.통과함 && 시간만넘김(여기) ? { 미완료PC: 꼭남음 } : {}),
      ...(못뒤집음.length || 꼭남음.length || 차례끊김 ? { 면제없음: true } : {}), ...(이유 ? { 이유 } : {}) };
  }
  // 일꾼을 다시 해 볼 만한 까닭으로 못 써(git-publish-core가 준비의 못씀을 일꾼못씀으로 넘긴다 — 서버를 못 켬 · 멎음 · 꾸러미 올리기 실패)
  // 고른 파일이 모두 이 PC 몫인데 한도 안에 다 돌 수 없으면, 자리를 기다리지 않고 멈춘다(12-18 미리멈춤판). 다 돌 수 있으면 전처럼 이 PC에서 돈다.
  if (일꾼못씀) {
    const 멈춤 = 미리멈춤판(시험.length, { 한도ms, env: 감당환경 });
    if (멈춤) return { ...멈춤, 일꾼: { 결과: '못 씀', 까닭: String(일꾼못씀) } };
  }
  const env = { ...process.env };
  // node --test 안에서 부르면(시험·훅) 부모 실행기의 표시가 따라와 자식이 TAP 파일 대신 부모에게 결과를 보낸다 — 0건으로 읽힌다.
  delete env.NODE_TEST_CONTEXT;
  delete env.SYNK_SOLIO_PC_ORDER; // 바깥 게시의 순서 지정은 자식 시험에 물려주지 않는다.
  // 바깥 판(이 판을 시험 속에서 부른 관련 시험)이 건 공용 꾸러미 빌림은 벗기고, 아래에서 이 판의 뿌리로 다시 정한다
  const 빌림 = 꾸러미빌림();
  if (빌림) { try { 빌림.벗기기(env); } catch { /* 그대로 둔다 */ } }
  if (워크트리) env.CI = '1';
  // 격리 사본(일꾼시험.격리희소시험)에서는 시험 속 git이 바깥 저장소를 가리키지 않게 저장소 지정 GIT_* 를 뺀다(훅에서 부른 경우)
  if (격리커밋) for (const k of Object.keys(env)) if (/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|PREFIX|NAMESPACE)$/i.test(k)) delete env[k];
  // 추가환경(격리 사본의 모듈 경계 따위) — NODE_OPTIONS는 이어 붙여 아래 읽기 기록기와 함께 산다
  if (추가환경 && typeof 추가환경 === 'object') {
    for (const [k, v] of Object.entries(추가환경)) {
      if (v === undefined || v === null) continue;
      env[k] = k === 'NODE_OPTIONS' ? [env.NODE_OPTIONS, String(v)].filter(Boolean).join(' ') : String(v);
    }
  }
  // 워크트리에 하위 꾸러미(백업 엔진과 옛 백업)의 node_modules가 없으면 그 꾸러미 안 파일만 공용 작업본의 node_modules를 빌려 찾는다(12-18,
  // tools/lib/공용꾸러미빌림.cjs — 정션을 만들지 않는다). 격리 사본은 커밋 그대로 npm ci하고 모듈 경계를 거므로 빌리지 않는다.
  // 판정이 던지면 빌리지 않고 전처럼 돈다 — 엔진 시험이 예전처럼 깨질 뿐 덜 돌지는 않는다.
  if (빌림 && !격리커밋) { try { Object.assign(env, 빌림.빌림환경({ root, 시험, env }) || {}); } catch { /* 빌리지 않는다 */ } }
  if (새파일.length) env.SYNK_새파일 = JSON.stringify(새파일);
  // CI가 시험마다 붙이는 읽기 기록(tools/ci읽기기록.cjs)을 이 PC에서도 붙인다 — 돌리기가 CI 희소 체크아웃 밖 읽기를 가른다(12-07).
  if (읽기 && 읽기.폴더) Object.assign(env, require('./lib/희소읽기.cjs').기록환경(읽기.폴더, env.NODE_OPTIONS));
  // 한 번에 도는 시험 파일 수 — 기본(CPU-1)이면 자리 둘이 함께 돌 때 CPU를 넘겨 서로 느려진다(현장노트 시험_화면확인 동시 실행).
  // Windows에서는 두 묶음이 각자 영상 검사와 빌드를 띄워도 화면에 쓸 여유가 남도록 묶음당 네 파일까지만 연다.
  // 미리멈춤판의 이PC감당수도 이 셈을 쓴다(이PC동시)
  const 동시 = 이PC동시(env);
  const 설정 = 자리설정(root, 자리);
  if (설정 && 가벼움) Object.assign(설정, { 폴더: path.join(설정.폴더, 가벼운자리), 수: 1 });
  let 잡음 = null, 시작 = process.hrtime.bigint();
  const 경과ms = () => Number((process.hrtime.bigint() - 시작) / 1000000n);
  let 폴더 = null, 판정, 차례 = null, 함께 = false;
  try {
    폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-관련시험-'));
    // 시험이 NODE_TEST_CONTEXT를 지워도 WAL 사용량은 이 실행의 임시 폴더에만 남긴다.
    env.SYNK_CORTEX_TELEMETRY_DIR ||= path.join(폴더, 'wal-telemetry');
    if (설정 && process.platform === 'win32' && 설정.기다림ms === undefined && !require('./lib/ego차례.js').가드꺼짐(env)) {
      const 공유 = 동시 === 4 && !자리?.수 && !env.SYNK_관련시험_자리;
      설정.기다림ms = 줄한도ms;
      잡음 = require('./lib/관련시험줄.cjs').순서대로(설정.폴더,
        { ...설정, 공유, 작업폴더: 폴더, 파일수: 시험.length, 한도ms },
        { 잠그기, 살아있나, 잠깐, 단조ms, 표식, 자리낡음ms });
    } else if (설정) 잡음 = 자리잡기(설정.폴더, 설정);
    시작 = process.hrtime.bigint();
    const 번호로 = (표) => Object.fromEntries(시험.flatMap((파일, 번호) => (표[파일] ? [[번호, 표[파일]]] : [])));
    // 띄우는 차례의 재료(12-19) — 서버초는 0초도 남기고, 끝내지 못한 Infinity는 JSON에 못 실으니 빼서 모르는 파일로 둔다
    const 초번호로 = (표) => Object.fromEntries(시험.flatMap((파일, 번호) => (Object.hasOwn(표, 파일) && Number.isFinite(표[파일]) && 표[파일] >= 0 ? [[번호, 표[파일]]] : [])));
    const 장부자리 = 시간장부 === undefined ? (() => { const d = 지도자리(root); return d ? path.join(d, 시간장부이름) : null; })() : 시간장부;
    const 일 = { 시험, 동시, 한도ms, 폴더, 고정: ['--test', '--test-timeout=120000', '--test-reporter=tap'],
      ...(무늬 ? { 무늬: 번호로(무늬) } : {}), ...(빼고 ? { 빼고: 번호로(빼고) } : {}),
      ...(Number.isSafeInteger(앞수) && 앞수 > 0 ? { 앞수 } : {}), ...(서버초 && typeof 서버초 === 'object' ? { 서버초: 초번호로(서버초) } : {}),
      ...(typeof 장부자리 === 'string' && 장부자리 ? { 시간장부: 장부자리 } : {}) };
    // 이 PC가 이미 바쁘면 시간을 재는 두 시험을 맨 먼저 띄우되 혼자 두지 않는다(12-19, 선행함께할까) — 자리를 얻은 지금 재고, 못 재거나 던지면 전처럼
    // 하나씩 혼자 먼저 돈다. 아래 차례정하기는 이것을 보지 않아 차례와 멈춤이 같고, 같은 차례에서 늦게 시작하게 되는 파일이 없다.
    try { 함께 = require(몰이파일).선행함께할까(일, { env, 재기: 부하재기 }) === true; } catch { 함께 = false; }
    if (함께) 일.선행함께 = true;
    // 받은 차례로는 앞 묶음이 한도 안에 못 끝날 것으로 보일 때만 앞 묶음을 다시 세운다(12-19, Fable 설계 검토) — 몰이와 같은 동시 수와 선행으로 이 PC
    // 장부를 흉내 낸다. 장부를 못 읽거나 던지면 바꾸지 않는다(바탕과 같은 길).
    if (일.앞수 && 일.시간장부) {
      try { const 몰이모듈 = require(몰이파일); 차례 = 몰이모듈.차례정하기(일, 몰이모듈.시간읽기(일.시간장부), { env }); } catch { 차례 = null; }
      if (차례) 일.앞차례 = 차례.앞차례;
    }
    fs.writeFileSync(path.join(폴더, '일.json'), JSON.stringify(일));
    // 몰이가 한도에 끊고 장부를 맺는다. 몰이 자신이 멈추면 30초 뒤 여기서 끝낸다(그때도 시간 넘김으로 본다).
    const 몰이 = spawnSync(process.execPath, [몰이파일, path.join(폴더, '일.json')],
      { cwd: root, env, encoding: 'utf8', windowsHide: true, timeout: 한도ms > 0 ? 한도ms + 30e3 : 0, maxBuffer: 64 << 20 });
    let 장부글 = null;
    try { 장부글 = fs.readFileSync(path.join(폴더, '장부.jsonl'), 'utf8'); } catch { /* 몰이판정이 「몰이 장부가 없다」로 본다 */ }
    const tap = (번호) => { try { return fs.readFileSync(path.join(폴더, `${번호}.tap`), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
    판정 = 몰이판정({ 장부글, tap, 시험, root, 몰이, 한도ms, 파일별셈 });
    // 깨진 파일의 TAP은 아래에서 폴더를 지우기 전에 .tmp/관련시험-실패-<시각>/에 베껴 둔다(12-17). 남기다 무엇이 던져져도 판정은 그대로다 —
    // 이 try 밖으로 새면 위 판정이 아래의 「관련 시험 준비 실패」로 바뀐다(Fable 설계 검토).
    try { 판정 = 실패TAP남기기(판정, { 뿌리: 실패TAP뿌리 || root, 시험, 폴더 }); } catch { /* 판정 그대로 */ }
  } catch (error) {
    const 까닭 = `관련 시험 준비 실패 (${error.code || error.message})`;
    판정 = { 시험: 0, 통과: 0, 실패수: 0, 취소: 0, 건너뜀: 0, 할일: 0, 실패: [], 통과함: false, TAP오류: 까닭, 이유: 까닭, ...(!잡음 && 설정 ? { 면제없음: true } : {}) };
  } finally {
    if (잡음) 잡음.놓기();
    if (폴더) {
      try { fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
      catch (error) { console.error(`관련 시험 임시 폴더 정리 실패 (${error.code || 'UNKNOWN'})`); }
    }
  }
  return { ...판정, 초: Math.round(경과ms() / 1000), ...(잡음 ? { 자리: { 번호: 잡음.번호, 수: 잡음.수, 기다린초: 잡음.기다린초 } } : {}),
    ...(차례 ? { 차례바꿈: { 까닭: 차례.까닭, 앞: 차례.앞차례.slice(0, 3).map((번호) => 시험[번호]), 받은끝초: Math.round(차례.받은끝초), 바꾼끝초: Math.round(차례.바꾼끝초) } } : {}),
    ...(함께 ? { 선행함께: true } : {}) };
}

/** 서버에 없는 준비물에 기대는 시험 파일 — 그 파일과 그 파일이 불러오는 파일 전부(tests/ 도우미 · 도구)의 글에 이 무늬가 있으면 그렇다고 본다.
 *  도구의 process.platform 윈도우 갈래도 서버(리눅스)에서는 돌지 않는다(Fable 설계 검토 일꾼몰이 — tools/git잠금.js ↔ tests/git잠금.test.js).
 *  못 읽으면 기댄다고 본다(이 PC에서 한 번 더 도는 쪽이 안전하다). */
// 낱말은 서버못본시험.cjs의 ③ 바닥(닿는시험)과 한 상수를 같이 쓴다 — 예전 규칙과 바닥이 따로 놀지 않게(12-16 Fable 설계 검토 안 D).
const { 환경무늬 } = require('./lib/서버못본시험.cjs');
// 이 시험들은 서버에 전용 준비물이 없으면 실패한다. 서버에는 Chrome이 없다.
// tests/검사이력.test.js(서버에 영상 TypeScript와 영상기준이 없던 12-03)와 tests/예약사본.test.js(리눅스가 쓰는 폴더 옮기기를 허용해 깨지던 12-14)는
// 서버로 옮겼다. 서버가 준비물을 갖추고 시험에 리눅스 갈래가 생겨, 12-15 서버에서 두 파일 57건 가운데 54건이 통과하고 3건(파이썬 없음)을 건너뛰었다.
// 건너뛴 셋은 이 PC가 이름으로 돌고, tools/예약사본.js의 윈도우 폴더 잠금 갈래는 그 도구를 바꿀 때 이름이 같은 가까운 시험으로 이 PC가 본다(이PC몫).
// WORLD 저장 시험 셋은 맨 위에서 형제 저장소의 SYNK-talk/tests/lib/play-fixture.js를 require한다. 서버의 ~/slot/SYNK-talk에는
// node_modules만 있어 파일째 1번 줄에서 깨졌다(12-05 캠퍼스 카페 push, 서버 0/3).
// 학교 화면 브라우저 시험은 Playwright 모듈만 있으면 돌다가 브라우저를 못 띄워 29건이 3초 만에 모두 깨진다(12-05, master에서도 0/29). 그때마다 이 PC가 고른 시험 전부를 다시 돌다 15분 한도에 걸려 학교 화면 올리기가 막혔다.
const 이PC전용 = new Set(['tests/hermes-synk-validation-data.test.cjs', 'tests/operations-home-automation-browser.test.cjs',
  'experiences/synk-world-app/qa/daily-tutor-store.test.mjs', 'experiences/synk-world-app/qa/life-progress-store.test.mjs', 'experiences/synk-world-app/qa/tutor-selection-store.test.mjs',
  // 실제 자격 보호 모듈(SYNK-talk/lib/자격증명.js)을 시험 등록 전에 읽는다.
  'tests/synk-id-provision-guard.test.cjs', 'experiences/school-front/school.browser.test.mjs',
  // 홈 시작 단추 기다림도 Playwright로 Chrome을 띄운다. 서버에는 Chrome이 없어 master에서도 0/4로 깨졌다(12-15).
  'experiences/brand-opening/qa/home-tutor-wait.test.mjs']);
const 이PC전용인가 = (파일) => 이PC전용.has(path.posix.normalize(파일.replace(/\\/g, '/')));
function 환경시험(root, 시험) {
  // 같은 묶음의 의존성은 한 번씩만 읽고, PC 조건이 확인되면 더 내려가지 않는다.
  // 호출 밖으로 보관하지 않는다. 시험의 문자열 경로 추적은 일반 모듈과 다르다.
  const 모듈 = new Map(), 입구 = new Map(), 읽은시점 = new Map();
  function 시점(p) {
    const st = fs.statSync(path.join(root,p), { bigint:true });
    return [st.dev,st.ino,st.size,st.mtimeNs,st.ctimeNs].join('/');
  }
  function 정보(p, 처음) {
    const 표 = 처음 ? 입구 : 모듈;
    if (!표.has(p)) {
      try {
        if (!읽은시점.has(p)) 읽은시점.set(p, 시점(p));
        const 글 = fs.readFileSync(path.join(root, p), 'utf8');
        표.set(p, 환경무늬.test(글) ? null : 따라갈끝.test(p) ? 글속모듈(root, p, 글, 처음) : []);
      } catch { 표.set(p, null); }
    }
    return 표.get(p);
  }
  const 판정 = 시험.filter((t) => {
    if (이PC전용인가(t)) return true;
    const 시작 = String(t).replace(/\\/g, '/'), 본 = new Set(), 남은 = [시작];
    while (남은.length) {
      const p = 남은.pop();
      if (본.has(p)) continue;
      if (본.size >= 5000) return true;
      본.add(p);
      const 다음 = 정보(p, p === 시작);
      if (다음 === null) return true;
      for (const q of 다음) if (!본.has(q)) 남은.push(q);
    }
    return false;
  });
  // 읽는 사이에 분기가 다른 파일로 옮겨 갔을 수 있다. 변경 감지 시 묶음 전체를 PC에서 확인한다.
  for (const [p, 전] of 읽은시점) {
    try { if (시점(p) !== 전) return 시험.slice(); } catch { return 시험.slice(); }
  }
  return 판정;
}
/** 이 PC가 봐야 할 파일 — 이 PC 작업본의 환경시험, 서버가 그 커밋에서 셈한 환경시험(원격.서버환경), 서버에서 건너뛴 시험이 있는 파일
 *  (원격.건너뛴파일). 고른 시험 안에서, 고른 차례대로. push 판(이PC몫)에서는 서버가 못 본 시험의 셈을 보내지 않았을 때만 쓰는 예전 규칙이다(12-15). */
function 이PC볼파일(root, 시험, 원격) {
  const 볼 = new Set([...환경시험(root, 시험), ...(원격.서버환경 || []), ...(원격.건너뛴파일 || [])]);
  return 시험.filter((p) => 볼.has(p));
}

// 바꾼 코드마다 이 PC에서도 볼 가까운 시험 수와, 서버에서 그보다 오래 걸렸으면 고르지 않는 초. 서버에서 24초인 tests/GPT워커.test.js가
// 바쁜 이 PC에서 13분을 넘겼다(12-15) — 그런 파일은 하나로 15분 한도를 다 쓴다. 15초면 실제 push 83건의 바꾼 코드 열에 아홉이 든다.
const 가까운수 = 3, 가까운초 = 15;
// 가벼운 몫의 파일 수 — 실제 push 83건 가운데 75건의 이 PC 몫이 16개 이하다(12개면 70건). 나머지는 여느 묶음처럼 줄을 선다.
const 가벼운수 = 16;

// 일꾼이 되돌았을 때(12-18). 12-18 05:23 회차는 서버가 3분 만에 SSH 접속을 끊어(「Timeout, client not responding」) 고른 528개가 모두
// 이 PC 몫이 됐고, 자리를 11분 기다린 뒤 끝날 수 없는 15분 한도로 가다 손으로 끊겼다. 12-03~18에 일꾼이 빠진 회차 가운데 이 PC 몫이 136개 이상인 판은
// 한 번도 한도 안에 끝나지 않았다(10번 가운데 10번). 그래서 ① 다시 돌 만한 되돌림이면 새 꾸러미로 한 번 더 일꾼에서 돌고,
// ② 그래도 못 쓰면 이 PC가 한도 안에 다 돌 수 있는 판만 이 PC에서 돌고, 넘으면 자리를 기다리기 전에 멈춘다(미리멈춤판).
// 다시 돌지 않는 것: 같은 커밋이면 또 같을 까닭(커밋 꾸러미가 다름 203, 시험 · 파일 · 몰이가 커밋에 없음 207~209, 일 파일 210,
// 서버 임시 파일 수 부족 213), SSH 한도를 다 씀(ETIMEDOUT) · 응답이 너무 큼(ENOBUFS), 다시 올리기 실패, 일꾼이 던짐, 첫 판이 다시한도초를 넘김.
const 다시한도초 = 600;
const 다시안돔 = /일꾼 준비 실패 (?:203|207|208|209|210|213)\b|\((?:ETIMEDOUT|ENOBUFS)\)|꾸러미를 다시 올리지 못했다/;
// 바쁜 이 PC(동시 4)에서 시험 파일 하나가 혼자 쓰는 초 — 12-18 솔리오 거래 업무 회차에서 끝난 37개가 290초, 42개가 406초였다(파일당 31~39초).
// 한가할 때(CPU 23%)는 183개가 435초(파일당 10초)였지만, 일꾼이 빠지는 때는 대개 PC도 바쁘다.
const 파일당초 = 30;
// 실행 한도가 30분이 된 뒤에도(12-19) 감당은 15분어치까지만 센다. 일꾼 없이 이 PC가 다 도는 판은 한도에 끊기면 서버도 CI도 못 보는 시험이 남았는지
// 가리지 않고 시간 넘김 주의로 올라간다 — 전에는 시작하지 않고 멈추던 크기가 늘어난 한도로 돌다가 그렇게 새지 않게 한다(GPT 검수 GB1).
const 감당한도ms = 15 * 60e3;

/** 일꾼의 되돌림을 한 번 더 일꾼으로 돌 만한가 — 답: 일꾼으로의 답(던졌으면 던짐: true), 초: 그 판에 걸린 초. */
function 다시돌만한가(답, 초) {
  return Boolean(답 && typeof 답.되돌림 === 'string' && !답.던짐 && !다시안돔.test(답.되돌림) && Number.isFinite(초) && 초 <= 다시한도초);
}

/** 이 PC 판의 동시 파일 수 — 한판돌리기의 이 PC 판과 같은 셈(Windows는 묶음당 넷까지, CPU의 1/3, 적어도 둘). */
function 이PC동시(env = process.env, platform = process.platform, 코어 = os.availableParallelism ? os.availableParallelism() : os.cpus().length) {
  return Math.min(require('./lib/관련시험몰이.cjs').로컬상한(env, platform), Math.max(2, Math.floor(코어 / 3)));
}

/** 이 PC가 한도 안에 다 돌 수 있다고 보는 시험 파일 수 = 한도초(15분까지, 감당한도ms) × 동시 ÷ 파일당초(동시 4면 120개). 한도가 없으면 끝이 없다. */
function 이PC감당수({ 한도ms = 15 * 60e3, env = process.env, platform = process.platform, 코어 } = {}) {
  if (!(한도ms > 0)) return Infinity;
  return Math.floor((Math.min(한도ms, 감당한도ms) / 1000) * 이PC동시(env, platform, 코어) / 파일당초);
}

/** 일꾼 서버를 못 써 고른 파일이 모두 이 PC 몫이 됐을 때, 이 PC가 한도 안에 다 돌 수 없으면 시작하지 않고 멈춘 결과, 다 돌 수 있으면 null(12-18).
 *  자리 줄을 서기 전에 가른다. 돈 시험이 없으니 깨진 것이 없어도 시간 넘김 주의나 남의 미커밋 면제로 올리지 않는다(면제없음) —
 *  git-publish-core가 까닭과 할 일을 적어 멈추고, 바로올리기가 「시작 안 함」으로 보인다. 초: 일꾼에 쓴 초. */
function 미리멈춤판(수, { 한도ms = 15 * 60e3, 초 = 0, env = process.env } = {}) {
  const 감당 = 이PC감당수({ 한도ms, env });
  if (수 <= 감당) return null;
  const 한도분 = Math.round(한도ms / 60e3);
  return { 시험: 0, 통과: 0, 실패수: 0, 취소: 0, 건너뜀: 0, 할일: 0, 실패: [], 통과함: false, 면제없음: true, 초,
    미리멈춤: { 파일: 수, 감당, 한도분 },
    이유: `일꾼 서버 없이 이 PC가 ${한도분}분 안에 돌 수 있는 파일은 ${감당}개쯤인데 ${수}개라 시작하지 않았다` };
}

/** 일꾼 서버가 돈 판에서 이 PC가 볼 것(12-15) → { 차례: [파일], 앞수(차례 앞쪽의 꼭 볼 것과 서버가 깨뜨린 것의 수, 12-19), 무늬: { 파일: [시험 이름 무늬] }(없으면 파일 전체),
 *  빼고: { 파일: { 뺄, 볼 } }(무늬가 없는 파일 가운데 뺄 무늬에 걸리는 시험을 빼고 도는 것 — 볼은 꼭 나와야 할 이름 무늬, 12-17), 꼭: Set,
 *  느린코드: [경로], 가벼움, 안읽어뺌: [파일] }.
 *  서버봄의 돈({ 파일: 서버에서 몸이 돈 이름의 무늬 })은 일꾼으로가 서버 TAP에서 짓는다. 서버 TAP만으로는 모르는 시험이 더 있을 수 있는 파일
 *  (서버못본시험.cjs 더있을수있나)만 들고, 무늬를 못 지은 파일과 node:test 훅이 있는 파일(훅있나 — 찾는 판이 훅을 대신 못 본다)은 null이나
 *  빈 글로 든다(파일 전체를 돈다).
 *  꼭: 서버도 CI도 못 보는 파일 — 이 PC가 끝까지 못 보면 멈춘다.
 *  가벼움: 파일이 몇 안 되고, 이름만 돌거나 빼고 돌거나 서버에서 빨랐던 파일뿐이다 — 따로 선 줄에서 돈다(위 「자리」).
 *  · 이 PC 전용 파일, 서버가 깨뜨렸거나 끝내지 못한 파일은 전체를 돈다. 뒤의 것은 서버가 못 본 시험이 있거나 예전 규칙(이PC볼파일)에 들면 꼭이다 —
 *    한도에 끊긴 파일은 건너뜀이 TAP에 찍히기 전에 멈췄을 수 있다.
 *  · 서버가 깨끗이 끝낸 파일은 서버가 못 본 시험만 돈다 — 서버 TAP의 건너뜀과, 리눅스라서 말없이 지나간 확인이나 예전 규칙의 낱말에 닿는 시험
 *    (서버가 그 커밋에서 셈한 못본 — 서버못본시험.cjs의 ②와 ③).
 *    서버가 그 셈을 보내지 않았으면(옛 커밋 · 셈 실패) 예전 규칙(이PC볼파일)대로 파일 전체를 돈다.
 *    그 가운데 바꾼 경로를 서버에서 읽지 않은 파일은 서버에서 몸이 돈 시험을 돌지 않는다(바뀐것읽은시험) — 시험 글에 경로가 적혔을 뿐인 파일의
 *    윈도우 확인은 이번 변경과 상관없다. 바뀐 경로나 서버 읽기 기록이 없으면 좁히지 않는다. 몸이 돌지 않은 시험에는 그 기록이 증거가 못 되므로
 *    그것은 돈다 — 서버에서 건너뛴 이름(Fable 설계 검토 12-16 — 그 흉내도 되살린 파일을 이름만 도는 파일로 셌다)과, 맨 위 갈래 안에서만 등록해
 *    리눅스 TAP에 흔적이 없는 시험이다(12-17). 뒤의 것이 있을 수 있는 파일은 서버 TAP에 찍힌 이름(몸이 돈 것과 건너뛴 것)을 모두 빼고 돌아
 *    찾고(빼고), 하나라도 나오면 몰이가 파일 전체를 다시 돈다. 안 나오면 건너뛴 이름만 이름으로 돈다. 두 무늬를 한 명령줄에 못 실으면 처음부터
 *    파일 전체다. 둘 다 없는 파일은 안읽어뺌에 적는다.
 *  · 도구의 윈도우 갈래도 서버에서는 돌지 않는다(Fable 설계 검토 일꾼몰이 — tools/git잠금.js ↔ tests/git잠금.test.js). 바꾼 코드마다 가장 가까운 시험
 *    가운데 예전 규칙에 드는 것을 서버에서 빨랐던 차례로 셋까지 전체로 돈다. 빠른 것이 없으면 느려도 하나는 꼭 돈다 — 바꾼 도구와 이름이 꼭 같은
 *    시험을 먼저, 없으면 서버에서 가장 빨랐던 것이다. 그 갈래는 서버도 CI도 못 보므로 건너뛰면 아무도 안 본다(유호님 12-04 「막도록 고치기」).
 *    그런 코드는 느린코드에 적어 알린다(실제 push 83건 가운데 9건이 서버 21~216초짜리 파일 하나를 더 돈다).
 *    리눅스에서는 그 경로를 읽지 않고 윈도우에서만 읽는 시험은 위의 좁히기가 빼므로, 이 셋이 그 갈래를 본다.
 *  · 덮음(tools/lib/윈도우CI덮음.cjs): 이번 push에서 실제로 뜨는 GitHub 윈도우 CI(.github/workflows/windows-stage.yml)가 파일째 건너뜀 없이 도는 시험 — 그 CI가 보면
 *    이 PC가 안 봐도 된다(12-17). 서버가 깨끗이 끝낸 파일(전용 빼고)만 빼고, 가까운 시험으로 골랐거나 이름 몇 개만 돌 파일이어도 뺀다(CI가 파일째
 *    돈다). 찾는 판으로 빼고 돌 파일도 뺀다 — CI가 윈도우에서 파일째 돌아 맨 위 윈도우 갈래에만 등록한 시험까지 보므로, 그 파일의 빼고 줄도
 *    함께 지운다(12-18). 뺀 파일은 꼭에서도 빼고 윈도우CI.파일에 적는다. 가까운 시험이 모두 느려 하나를 고른 코드는 그 시험이 빠지면 느린코드에서도 빼고
 *    (CI가 그 갈래를 본다), 서버에서 읽지 않아 뺀 파일(안읽어뺌)과 겹치지 않게 센다. 서버가 깨뜨렸거나 끝내지 못한 파일은 이 PC가 예전처럼
 *    파일째 돈다(서버 실패를 뒤집거나 확인한다). */
function 이PC몫(root, 시험, 원격, { 깨끗, 건너뜀, 못본, 초, 읽음 = null, 돈 = null }, 가까운, 바뀐 = null, 덮음 = null) {
  const { 묶기, 빼고실을수있나 } = require('./lib/서버못본시험.cjs');
  const 전용 = new Set(원격.이PC전용 || []), 깨진 = new Set(원격.실패.filter((x) => !x.기록없음).map((x) => x.파일));
  // 예전 규칙(이PC볼파일 — 이 PC와 서버의 환경시험, 서버에서 건너뛴 파일)으로 가를 파일. 서버가 못 본 시험의 셈을 보내지 않았으면 전부이고, 보냈으면
  // 서버가 깨끗이 끝내지 못한 파일이다 — 깨졌거나 한도에 끊긴 파일은 건너뜀이 TAP에 찍히기 전에 멈췄을 수 있다(GPT GA2 · GA3 · 카본 A1).
  const 넓은 = (p) => !못본 || !깨끗.has(p);
  const 넓게 = new Set(이PC볼파일(root, 시험.filter(넓은), 원격));
  const 볼 = new Map(), 꼭 = new Set(), 느린코드 = []; // 볼: 파일 → [이름 무늬] · 전체면 null
  // 파일 → { 뺄: 서버에서 몸이 돈 이름의 무늬, 볼: 서버가 건너뛴 이름 무늬(찾는 판에서 함께 빼고, 숨은 시험이 없으면 이름으로 돈다) } — 볼이 null인
  // 파일 가운데 빼고 도는 것
  const 빼고 = new Map();
  const 상관 = 못본 ? 바뀐것읽은시험(root, 시험, 읽음, 바뀐) : null, 뺀 = [];
  for (const p of 시험) {
    const 칸들 = [건너뜀[p], 못본?.[p]].filter(Boolean);
    const 안본시험 = 칸들.length > 0 || 넓게.has(p);
    if (안본시험 && 상관 && 깨끗.has(p) && !전용.has(p) && !상관.has(p)) {
      // 바꾼 경로를 서버에서 읽지 않았다 — 몸이 돈 이름은 그 기록으로 빼고, 몸이 안 돈 시험만 돈다(Fable 설계 검토 12-16). 몸이 안 돈 시험은
      // 서버 TAP에 건너뜀으로 찍힌 것과, 윈도우에서만 등록해 TAP에 흔적이 없는 것이다(12-17). 뒤의 것이 있을 수 있는 파일은 꼴을 가르지 않고
      // 서버 TAP에 찍힌 이름을 다 빼고 돌아 찾는다(몰이의 찾는 판). 무늬를 못 지었거나 건너뛴 이름과 함께 한 명령줄에 못 실으면 파일 전체다.
      const 건 = 건너뜀[p];
      if (못본[p]?.전체 || (돈 && Object.hasOwn(돈, p))) {
        꼭.add(p); 볼.set(p, null);
        if (돈?.[p] && !건?.전체 && 빼고실을수있나(돈[p], 건?.무늬)) 빼고.set(p, { 뺄: 돈[p], 볼: 건?.무늬 || [] });
        continue;
      }
      if (!건) { 뺀.push(p); continue; }
      꼭.add(p); 볼.set(p, 건.전체 ? null : 묶기(건.무늬, '').무늬 || null); continue;
    }
    if (전용.has(p) || 안본시험) 꼭.add(p);
    if (!깨끗.has(p) || 넓게.has(p)) 볼.set(p, null);
    // 서버 TAP만으로는 모르는 시험이 더 있을 수 있는 파일(돈에 든 파일)은 이름으로 좁히지 않는다 — 이름 돌기는 숨은 시험을 돌지 않고, 훅은 앞 시험 없이
    // 돈다. 읽기 기록이 없거나 바꾼 경로를 읽은 파일도 그렇다(새 사슬 1회차 GPT GB2)
    else if (안본시험) 볼.set(p, 칸들.some((x) => x.전체) || (돈 && Object.hasOwn(돈, p)) ? null : 묶기(칸들.flatMap((x) => x.무늬), '').무늬 || null);
  }
  // 가까운 시험은 예전 규칙에 드는 것만 고른다 — 서버 환경시험만이 아니라 이 PC의 환경시험과 서버에서 건너뛴 파일도(GPT GA4). 서버가 환경시험을 못 셌으면 모두 든다.
  const 가까운목록 = 못본 ? Object.entries(가까운 || {}) : [], 느린고름 = new Map(); // 느린고름: 느린코드 → 고른 시험
  const 예전 = 원격.서버환경 ? new Set(이PC볼파일(root, [...new Set(가까운목록.flatMap(([, 후보]) => 후보))].filter((t) => 깨끗.has(t)), 원격)) : null;
  for (const [코드, 후보] of 가까운목록) {
    const 쓸 = 후보.filter((t) => 깨끗.has(t) && (!예전 || 예전.has(t)));
    let 고름 = 쓸.filter((t) => 초[t] <= 가까운초).sort((a, b) => 초[a] - 초[b]).slice(0, 가까운수);
    // 모두 느리면 하나는 본다 — 이름이 꼭 같은 시험(tools/예약사본.js → tests/예약사본.test.js)을 앞에 둔다. 앞부분만 같은 시험(예약사본_남겨둔사본)이
    // 조금 빨랐다고 그것을 고르면 윈도우 폴더 잠금을 보는 시험이 빠진다(GPT 2차 GA1). 바꾼 것이 시험이면 그 시험 자신이 후보다.
    if (!고름.length && 쓸.length) {
      const 맨이름 = (p) => path.posix.basename(p).replace(/(?:\.test)?\.[^./]+$/i, ''), 이름 = 맨이름(코드), 같은이름 = (t) => 맨이름(t) === 이름;
      고름 = [...쓸].sort((a, b) => (같은이름(b) - 같은이름(a)) || 초[a] - 초[b]).slice(0, 1);
      느린코드.push(코드);
      느린고름.set(코드, 고름[0]);
    }
    for (const t of 고름) { 볼.set(t, null); 꼭.add(t); 빼고.delete(t); }
  }
  // 이번 push에 뜨는 윈도우 CI가 파일째 도는 시험은 이 PC가 돌지 않는다(12-17). 서버가 깨끗이 끝낸 파일만 — 나머지는 서버 실패를 이 PC가 확인한다
  const 윈도우CI = { 파일: [] };
  if (덮음 && 덮음.파일?.size) {
    for (const p of [...볼.keys()]) {
      if (!깨끗.has(p) || 전용.has(p) || !덮음.파일.has(p)) continue;
      볼.delete(p); 꼭.delete(p); 빼고.delete(p); 윈도우CI.파일.push(p);
    }
  }
  const 덮인 = new Set(윈도우CI.파일);
  const 앞 = (p) => 꼭.has(p) || 깨진.has(p); // 못 보면 멈출 것부터 돈다
  const 볼파일 = 시험.filter((p) => 볼.has(p)), 앞들 = 볼파일.filter(앞);
  // 빼고 도는 파일은 이름만 도는 파일처럼 가볍게 센다 — 둘 다 불러오기와 훅에 서버가 못 본 시험만 더한다. 파일째로 세면 실제 push 83건의 흉내에서
  // 가벼운 줄에 서는 판이 52건에서 48건으로 준다(12-17)
  // 앞수: 차례의 앞 묶음 크기 — 받은 차례로는 이 앞 묶음이 한도 안에 못 끝날 것으로 보일 때만 그 안의 차례를 다시 세운다(관련시험몰이.cjs 차례정하기, 12-19)
  return { 차례: [...앞들, ...볼파일.filter((p) => !앞(p))], 앞수: 앞들.length, 무늬: Object.fromEntries([...볼].filter(([, 무늬]) => 무늬)),
    빼고: Object.fromEntries(빼고), 꼭, 느린코드: 느린코드.filter((코드) => !덮인.has(느린고름.get(코드))),
    가벼움: 볼파일.length <= 가벼운수 && 볼파일.every((p) => 볼.get(p) || 빼고.has(p) || 초[p] <= 가까운초), 안읽어뺌: 뺀.filter((p) => !볼.has(p) && !덮인.has(p)), 윈도우CI };
}

/** 바꾼 경로를 서버에서 실제로 읽은 시험(12-15) → Set. 가를 수 없으면 null — 모두 상관있다고 본다.
 *  기록: 서버가 그 커밋에서 남긴 시험별 읽기 기록 { 읽음, 인자, 본 }(tools/lib/희소읽기.cjs 시험읽음) — 시험과 그 자식 프로세스가 연 추적 파일
 *  (불러온 모듈 포함)과 자식 명령에 건넨 추적 파일이다. 폴더 나열 · 추적 밖 파일 · 지운 파일은 들지 않는다.
 *  · 기록이 없는 시험, 바꾼 시험 자신, 기록에 바꾼 경로가 있는 시험은 상관있다.
 *  · 이번 판의 어느 서버 시험도 읽지 않은 바꾼 경로(지운 파일, 윈도우에서만 읽는 파일, Node 밖 프로세스가 불러오는 파일 따위)는
 *    지금 고르는 규칙(고르기)으로 그 경로에 이어지는 시험을 상관있다고 본다. 고르기가 실패하면(추적 목록을 못 읽은 때도)
 *    null이다. */
function 바뀐것읽은시험(root, 시험, 기록, 바뀐) {
  const 표 = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
  if (!표(기록) || !표(기록.읽음) || !표(기록.인자) || !Array.isArray(기록.본) || !Array.isArray(바뀐) || !바뀐.length) return null;
  const 바뀐들 = new Set(바뀐.map((p) => path.posix.normalize(String(p).replace(/\\/g, '/'))));
  const 칸 = (모음, t) => (Object.hasOwn(모음, t) && Array.isArray(모음[t]) ? 모음[t] : []);
  const 열린 = (t) => [...칸(기록.읽음, t), ...칸(기록.인자, t)];
  const 본 = new Set(기록.본), 읽힘 = new Set(시험.flatMap(열린));
  const 모르는 = [...바뀐들].filter((p) => !읽힘.has(p));
  let 이어진 = new Set();
  if (모르는.length) {
    try { 이어진 = new Set(고르기({ root, 바뀐: 모르는, 받기: false }).시험); } catch { return null; }
  }
  return new Set(시험.filter((t) => !본.has(t) || 바뀐들.has(t) || 이어진.has(t) || 열린(t).some((p) => 바뀐들.has(p))));
}

const 판정글 = (r) => (r.통과함 ? '통과' : 시간만넘김(r) ? '시간 넘김' : '깨짐');

/** 몰이 장부가 끝 줄({"끝":true})로 끝났나. 몰이판정이 끝 줄 뒤의 줄은 따로 막는다. */
function 장부끝(글) {
  if (typeof 글 !== 'string' || !글.endsWith('\n')) return false;
  try { return JSON.parse(글.slice(0, -1).split('\n').pop()).끝 === true; } catch { return false; }
}
/** TAP에 건너뛴 시험이 있나 — 완료 요약의 skipped, 요약이 없으면 # SKIP 지시어 줄. */
function 건너뜀있나(글) {
  const P = 보고서판정(글);
  return Boolean(P.요약 && P.요약.건너뜀 > 0) || /^ *ok \d+\b.* # SKIP\b/m.test(글);
}

/** 일꾼에서 한 판 — 서버의 몰이 장부와 파일별 TAP을 이 PC와 같은 몰이판정으로 가른다. 시험이 안 돌았으면 { 되돌림 }.
 *  서버는 자기 한도(기본 5분, 50파일 이상은 최대 10분)로 끊는다 — 시간 넘김 까닭도 그 한도로 쓴다.
 *  몰이는 장부 끝 줄을 쓰고 종료 0으로 끝난다. 그 밖의 종료 · 신호나 끝 줄 없는 장부면 판정이 통과여도 통과로 치지 않는다(일꾼몰이 GPT GA1 · GA2).
 *  결과에 더하는 것: 건너뛴파일(서버에서 건너뛴 시험이 있는 파일), 서버환경(서버가 그 커밋에서 셈한 환경시험, 못 셈이면 null),
 *  서버봄 = { 깨끗(서버가 깨끗이 끝낸 파일 — 몰이가 제대로 끝나지 않았으면 빈다), 건너뜀 · 못본({ 파일: { 무늬 } | { 전체 } } — 서버 TAP의 건너뜀 ·
 *  말없이 지나간 시험, 못본은 서버가 셈해 보내지 않았으면 null), 초({ 파일: 서버에서 걸린 초 }), 읽음(서버의 시험별 읽기 기록 · 없으면 null),
 *  돈({ 파일: 서버에서 몸이 돈 이름의 무늬 | '' | null } — 서버 TAP만으로는 모르는 시험이 더 있을 수 있는 파일만) } — 이PC몫이 쓴다. */
function 일꾼으로({ root, 시험, 새파일, 한도ms, 일꾼, 파일별셈, 읽기 = null }) {
  const 이PC = [], 서버시험 = [];
  for (const 파일 of 시험) {
    if (이PC전용인가(파일)) 이PC.push(파일);
    else 서버시험.push(파일);
  }
  const 상한 = 서버시험.length >= 50 && Number.isFinite(일꾼.대형한도ms) && 일꾼.대형한도ms > 0
    ? 일꾼.대형한도ms : 일꾼.한도ms;
  const 쓴한도 = Number.isFinite(상한) && 상한 > 0 ? Math.min(한도ms, 상한) : 한도ms;
  const 분기 = 이PC.length ? { 이PC전용: 이PC } : {};
  const 원격 = 일꾼.실행({ 시험: 서버시험, ...분기, 새파일, 한도ms: 쓴한도, 희소읽기: Boolean(읽기) });
  if (원격.되돌림) return 원격;
  // 서버가 그 커밋의 tools/lib/희소읽기.cjs로 묶은 시험별 읽음(12-07). 없으면 null — 돌리기가 그 시험들을 못 봄으로 적는다.
  if (읽기) 읽기.서버 = { 시험: 서버시험, 읽음: 원격.읽음 || null, 끝난시험: [] };
  const tap = (번호) => (Object.hasOwn(원격.taps || {}, String(번호)) ? 원격.taps[String(번호)] : null);
  const 몰이 = 원격.몰이 || {};
  const 깨끗 = new Set();
  const 판정 = 몰이판정({ 장부글: 원격.장부글, tap, 시험: 서버시험, root, 몰이, 한도ms: 쓴한도,
    파일별셈: (파일, 셈) => { if (셈.깨끗) 깨끗.add(파일); 파일별셈?.(파일, 셈); } });
  // 서버에서 끝까지 끝난 시험 — 희소붙이기가 이것만 확정한다(12-07 설계 검토 P1-②)
  if (읽기) 읽기.서버.끝난시험 = 판정.끝난시험 || [];
  const 건너뛴파일 = 서버시험.filter((p, i) => { const g = tap(i); return typeof g === 'string' && 건너뜀있나(g); });
  const 못본시험 = require('./lib/서버못본시험.cjs');
  const 서버봄 = { 깨끗, 건너뜀: {}, 못본: 원격.못본 || null, 초: {}, 읽음: 원격.읽음 || null, 돈: {} };
  for (const [i, p] of 서버시험.entries()) {
    const 글 = tap(i), 건너뛴 = 못본시험.건너뛴시험(글);
    if (건너뛴) 서버봄.건너뜀[p] = 건너뛴;
    서버봄.초[p] = 못본시험.tap초(글) ?? Infinity;
    // 서버에 흔적이 없는 시험이 있을 수 있는 파일은 서버에서 몸이 돈 이름을 빼고 돌아 본다(이PC몫의 빼고, 12-17). node:test 훅이 있는 파일은
    // 찾는 판의 통과가 파일의 통과를 대신하지 못해 무늬를 비운다 — 파일 전체를 돈다(3회차 GPT GA1 · GA2). 글로 못 짚은 훅은 찾는 판에 실린
    // 훅 지켜봄이 보고 몰이가 파일 전체로 넘긴다(관련시험몰이.cjs, 4회차 GPT)
    const 못 = 서버봄.못본?.[p];
    if (typeof 글 === 'string' && 못 && 못본시험.더있을수있나(못, 글, 건너뛴)) 서버봄.돈[p] = 못본시험.훅있나(root, p) ? null : 못본시험.돈시험무늬(글, p);
  }
  const 결과 = { ...판정, ...분기, 초: 원격.초, 서버환경: Array.isArray(원격.환경) ? 원격.환경 : null, ...(건너뛴파일.length ? { 건너뛴파일 } : {}), 서버봄 };
  const 끝줄 = 장부끝(원격.장부글);
  if (몰이.status !== 0 || 몰이.error || 몰이.signal || !끝줄) {
    const 까닭 = `서버 몰이가 제대로 끝나지 않았다(${몰이.error ? 몰이.error.code || 몰이.error.message : 몰이.signal ? `신호 ${몰이.signal}` : `종료 ${몰이.status}`}${끝줄 ? '' : ' · 장부 끝 줄 없음'})`;
    return { ...결과, 통과함: false, 이유: [판정.이유, 까닭].filter(Boolean).join(' · '), 서버봄: { ...서버봄, 깨끗: new Set() } };
  }
  return 결과;
}

/** 한도만 넘기고 그때까지 깨진 시험은 없었나(돌리기 결과). 바로올리기는 이때 막지 않고 주의만 남긴다(10-22).
 *  끊긴 실행의 실패에는 먼저 끝난 파일의 실패와 돌던 파일 TAP에 이미 찍힌 실패가 든다. 확인한 것이 없으면 TAP오류에 까닭이 남는다(11-26). */
function 시간만넘김(r) {
  return Boolean(r && r.시간넘김 && !r.TAP오류 && r.실패수 === 0 && r.취소 === 0 && !(r.실패 || []).length);
}

/** 결과 줄에 붙일 자리 글 — 기다렸거나 못 잡았을 때만. */
function 자리글(자리) {
  if (!자리) return '';
  if (자리.번호 === null) return ` · 자리 ${자리.수}개가 ${자리.기다린초}초 동안 안 비어 자리 없이 돌았다`;
  return 자리.기다린초 ? ` · 자리 기다림 ${자리.기다린초}초` : '';
}

// ── 명령줄 ──────────────────────────────────────────────────────────────────

function main(argv = process.argv.slice(2)) {
  const root = path.resolve(__dirname, '..');
  const 값 = (이름) => { const i = argv.indexOf(이름); return i >= 0 ? argv[i + 1] : null; };
  if (argv[0] === '지도') {
    const trace = 값('--trace'), out = 값('--out');
    const 저장소 = path.resolve(값('--root') || root);
    if (!trace || !out) { console.error('사용: node tools/관련시험.js 지도 --trace <기록 폴더> --out <파일> [--root <저장소>]'); return 2; }
    const 추적들 = (git(저장소, ['-c', 'core.quotepath=false', 'ls-files', '-z']) || '').split('\0').filter(Boolean);
    const 시험 = 지도만들기(기록읽기(trace), 저장소, 추적들);
    if (!쓸지도인가({ 시험 })) {
      console.log('지도: 시험 0개 — 읽기 기록에 시험이 없다(시험 단계가 돌지 않은 실행). 빈 지도는 쓰지 않는다');
      return 0;
    }
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, JSON.stringify({ 판: 1, 만든때: new Date().toISOString(), 시험 }));
    console.log(`지도: 시험 ${Object.keys(시험).length}개 · ${(fs.statSync(out).size / 1024).toFixed(0)}KB → ${out}`);
    return 0;
  }
  if (argv[0] === '지도받기') {
    const 지도 = 지도받기(root);
    console.log(지도 ? `받음: run ${지도.run} · 시험 ${Object.keys(지도.시험).length}개` : '못 받았다(GitHub 원격·gh 인증·artifact를 본다)');
    return 지도 ? 0 : 1;
  }
  const 경로들 = argv.filter((a) => !a.startsWith('--'));
  if (!경로들.length) { console.error('사용: node tools/관련시험.js <경로…> [--돌리기]'); return 2; }
  const 고름 = 고르기({ root, 바뀐: 경로들.map((p) => 상대(path.resolve(p), root) || p) });
  if (고름.code === 'PARSE_ERROR') { console.error(고름.errors.join('\n')); return 2; }
  if (고름.기록전용) { console.log('기록 전용 경로뿐이다 — 고를 시험 없음(CI도 records-check만 돈다)'); return 0; }
  console.log(`관련 시험 ${고름.시험.length}개(지도 ${고름.지도 || '없음 — 글로만 골랐다'})`);
  for (const t of 고름.시험) console.log(`  ${t} — ${고름.까닭[t]}`);
  if (!argv.includes('--돌리기')) return 0;
  const 서버시험 = require('./일꾼시험.js').개발자동시험(root, 고름.시험);
  if (서버시험) {
    process.stdout.write(서버시험.stdout);
    return 서버시험.status;
  }
  const g = git(root, ['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir']);
  const [gd, cd] = (g || '').trim().split('\n');
  const r = 돌리기({ root, 시험: 고름.시험, 워크트리: Boolean(gd && cd && path.resolve(gd) !== path.resolve(cd)) });
  console.log(`${r.통과함 ? '통과' : 시간만넘김(r) ? '시간 넘김' : '깨짐'} — ${r.시간넘김 ? '끝까지 못 봄' : `${r.통과}/${r.시험}`} · ${r.초}초${자리글(r.자리)}${r.이유 ? ` · ${r.이유}` : ''}`);
  for (const x of r.실패) for (const 줄 of 실패글(x, '  ')) console.log(줄);
  for (const 줄 of 남긴TAP글(r.실패, '  ')) console.log(줄);
  return r.통과함 ? 0 : 1;
}

if (require.main === module) process.exitCode = main();

module.exports = { 고르기, 추적목록, 돌리기, 개발시험자리, 희소기록표, 희소다시판정, 희소합치기, 일꾼으로, 바뀐것읽은시험, 환경시험, 이PC볼파일, 이PC몫, 시간만넘김,
  다시돌만한가, 이PC동시, 이PC감당수, 미리멈춤판, 자리잡기, 자리글, 실패글, 남긴TAP글, 실패TAP남기기, 지도만들기, 쓸지도인가, 지도읽기, 지도받기, 기록전용인가, 기록경로판정, 기록시험목록, CI시험목록, CI시험무늬, tap읽기, 보고서판정, 몰이판정, git무늬, git무늬식, 읽나, 불러오는파일, 불러오는파일찾기, 지도이름, 지도파일이름 };
