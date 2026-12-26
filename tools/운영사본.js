#!/usr/bin/env node
'use strict';
/**
 * 운영 사본 — Windows 예약 작업과 헤르메스 감시가 실행하는 작업본. origin/master만 따라가고 아무도 여기서 고치지 않는다(2026-10-22).
 *
 * 공용 작업본(Documents/SYNK-appsscript)은 여러 세션이 고치는 곳이라 거기서 코드를 실행하면 ① origin에 올린 고침이 공용 작업본이
 * 따라가기 전까지 운영에 안 들어가고(10-22 오후 77커밋 뒤) ② 세션이 고치다 만 코드가 그대로 실린다(헤르메스 감시는 계약 파일을
 * 저장만 해도 멈춘다). 그래서 예약 작업·헤르메스 감시는 이 사본의 코드를 실행하고, 백업할 저장소 같은 데이터 대상은 공용 작업본을
 * 그대로 쓴다.
 *
 *   node tools/운영사본.js                     상태(경로·HEAD·origin과의 차이·마지막 갱신)
 *   node tools/운영사본.js 만들기 [--실행]      %LOCALAPPDATA%\synk\ops\SYNK-appsscript에 분리된 HEAD 워크트리로 만든다(가볍게·node_modules 연결)
 *   node tools/운영사본.js 갱신 [--실행]        남은 장부 올리기 → origin/master로 따라가기 → 헤르메스 감시 계약 다시 잡기 → 상태 기록
 *   공통: --json · --저장소 <폴더>(이 저장소의 어느 작업본이든)
 *
 * 찾기 — 공용 git 폴더의 synk-ops-path 한 줄(운영 사본 절대 경로). 어느 작업본에서든 git rev-parse --git-common-dir로 찾는다.
 * 갱신 — tools/바로올리기.js가 push한 뒤(같은 프로세스)와 Windows 예약 「SYNK 운영 사본 갱신」(30분마다)이 부른다.
 *   1. 잠금(상태 폴더의 갱신.lock — 10분 넘었거나 주인 프로세스가 없으면 주인 없는 잠금).
 *      따라가기가 끊기거나 늦은 쪽이 되돌려 HEAD와 인덱스가 갈라진 자국은 누가 고친 내용이 없을 때만 HEAD를 맞춰 먼저 푼다.
 *      파일을 옮기던 도중에 죽어 두 판이 섞였으면(상태 폴더의 따라가기중.json이 남아 있다) 옮겨진 파일을 앞 판으로 돌린 뒤 평소대로 따라간다(12-26).
 *   2. 추적 파일이 바뀌어 있으면: 운영 도구가 기록을 쓰는 자리(기록자리 — 장부·편 기록·팁 카드)는 쓰는 중일 수 있어 막지 않고,
 *      그 가운데 도구가 올리려다 못 올린 것(남은장부.json)만 Git 코어로 다시 올린다. 그 밖의 파일이 바뀌었으면 「누가 운영 사본을 고쳤다」로 보고
 *      따라가지 않는다. 처음 본 시각을 상태에 남기고 헤르메스 감시가 30분 넘게 이어지면 알린다(못 올린 기록은 6시간).
 *   3. tools/lib/git-publish-core.cjs 따라가기로 origin/master에 맞춘다(이 사본에만 있는 커밋이 있으면 멈춘다). 줄 단위로 못 합친 기록(게시결과 ·
 *      판정 파생물)은 tools/운영사본/기록합치기.js로 합치고 남은장부에 적어 다음 회차에 올린다(11-29). 못 올린 기록은 막힌 경로만 남기고 올린다.
 *   4. 헤르메스 감시 계약(install-automation.cjs --확인)이 이 사본 파일과 다르면 --apply로 다시 잡는다. 헤르메스 쪽 파일이 바뀐 것
 *      (헤르메스 판 올림)은 다시 잡지 않는다 — 감시가 「호환 확인 필요」로 멈춰 사람이 보게 둔다.
 *   5. 상태 폴더의 상태.json에 남긴다. 헤르메스 감시(tools/hermes-synk/overview.cjs)가 읽는다.
 * 상태 폴더: %LOCALAPPDATA%\synk\ops(시험은 SYNK_운영사본_상태).
 * 지우기: node_modules는 공용 작업본으로 가는 junction이다 — 통째로 지우기 전에 링크부터 끊는다(현장노트 git_줄끝_잠금 「junction이 든 워크트리」).
 * 시험: node --test tests/운영사본.test.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { randomUUID } = require('crypto');
const { spawnSync } = require('child_process');

const { git도구, 원격받기, 조상인가, 멈춤, 사용법오류, 잠깐, 날차이읽기, 블롭읽기, 장부꼴, 잠금기다리기 } = require('./lib/git-commit-core.cjs');
const 깃잠금 = require('./git잠금.js');

const 가리킴파일 = 'synk-ops-path';
/** 운영 사본에서도 빼는 큰 미디어 폴더 — tools/바로올리기.js 가볍게와 같은 목록(예약 작업은 읽지 않는다) */
const 뺄폴더 = ['docs/캐릭터', 'docs/홍보물', 'docs/라디오'];
/**
 * 운영 도구가 기록을 쓰고 곧바로 올리는 자리(장부·편 기록·게시 성과·팁 카드). 여기 바뀐 파일은 쓰는 중일 수 있어 따라가기를 막지 않고
 * (따라가기가 3방향으로 지킨다) 올리지도 않는다 — 쓴 도구가 올린다. 이 밖의 파일이 바뀌었으면 누가 운영 사본을 고친 것으로 본다.
 */
const 기록자리 = ['docs/_ops/', 'docs/마케팅/', 'docs/참고카드/'];
/** 갱신 잠금을 주인 없는 것으로 보는 나이 — 예약 「SYNK 운영 사본 갱신」의 실행 한도(20분)보다 길어야 살아 있는 갱신을 빼앗지 않는다 */
const 잠금한도ms = 25 * 60_000;
const 기본상태폴더 = () => process.env.SYNK_운영사본_상태
  || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'ops');

// 프로세스가 시작할 때의 실제 LOCALAPPDATA — 시험이 그 변수를 임시 폴더로 바꿔도 운영 기본 시안 상태 경로를 알아보게(GC1)
const 시작로컬앱 = process.env.LOCALAPPDATA;

const 기록자리인가 = (경로) => 기록자리.some((p) => 경로.startsWith(p));
/** 예약이 줄을 덧붙이기만 하는 기록 */
const 장부인가 = (경로) => 기록자리인가(경로) && 장부꼴.test(경로);
/** 예약이 쓰는 글 기록 — 같은 자리의 그림 · 영상(며칠 치면 몇 GB)과 달리 한꺼번에 읽어도 된다 */
const 글기록인가 = (경로) => 기록자리인가(경로) && /\.(?:jsonl?|md|csv|tsv|txt)$/i.test(경로);

function 같은곳(가, 나) {
  if (!가 || !나) return false;
  const 풀기 = (p) => {
    let q;
    try { q = fs.realpathSync.native(p); } catch { q = path.resolve(p); }
    return process.platform === 'win32' ? q.toLowerCase() : q;
  };
  return 풀기(가) === 풀기(나);
}

/** 폴더가 OS 임시 폴더 아래인가(시험이 만든 운영 사본) */
function 임시폴더안(폴더) {
  if (!폴더) return false;
  const 풀기 = (p) => { let q; try { q = fs.realpathSync.native(p); } catch { q = path.resolve(p); } return process.platform === 'win32' ? q.toLowerCase() : q; };
  const r = path.relative(풀기(os.tmpdir()), 풀기(폴더));
  return !(r === '..' || r.startsWith(`..${path.sep}`) || path.isAbsolute(r));
}

/** 이 저장소의 어느 작업본에서든 → {공용git, 공용작업본, 운영사본(없으면 null), 지금(이 작업본 뿌리)} */
function 찾기(시작 = __dirname) {
  const git = git도구(시작);
  const [공용git, 뿌리] = git.글(['rev-parse', '--path-format=absolute', '--git-common-dir', '--show-toplevel']).split('\n');
  const 공용 = path.resolve(공용git);
  let 운영 = null;
  try { 운영 = fs.readFileSync(path.join(공용, 가리킴파일), 'utf8').trim() || null; }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  return {
    공용git: 공용,
    공용작업본: path.basename(공용).toLowerCase() === '.git' ? path.dirname(공용) : null,
    운영사본: 운영 ? path.resolve(운영) : null,
    지금: path.resolve(뿌리),
  };
}

/** 이 폴더가 운영 사본인가. 저장소 밖·가리킴 없음이면 false */
function 운영사본인가(폴더 = process.cwd()) {
  try { const f = 찾기(폴더); return 같은곳(f.지금, f.운영사본); } catch { return false; }
}

function 워크트리목록(git) {
  const 목록 = [];
  let 지금 = null;
  for (const 줄 of git.글(['worktree', 'list', '--porcelain']).split('\n')) {
    if (줄.startsWith('worktree ')) { 지금 = { 경로: path.resolve(줄.slice(9)) }; 목록.push(지금); }
    else if (지금 && 줄.startsWith('HEAD ')) 지금.머리 = 줄.slice(5);
    else if (지금 && 줄 === 'detached') 지금.분리 = true;
  }
  return 목록;
}

/** status -z 출력 → 경로들. 이름 바꿈·복사는 다음 칸이 옛 경로라 건너뛴다 */
function 상태경로들(출력) {
  const 칸 = 출력.toString('utf8').split('\0');
  const 경로들 = [];
  for (let i = 0; i < 칸.length; i++) {
    if (!칸[i]) continue;
    경로들.push(칸[i].slice(3));
    if (칸[i][0] === 'R' || 칸[i][0] === 'C') i++;
  }
  return 경로들;
}

/** 추적 파일 가운데 바뀐 경로(스테이징 포함). 미추적·무시 파일(로그·출력)은 보지 않는다 */
function 바뀐경로(git) {
  return 상태경로들(git(['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--untracked-files=no', '--ignore-submodules=all']));
}

/** 기록자리에서 바뀐 것과 새로 생긴 것 — 처음 쓰는 기록(첫 등록의 편 기록·새 카드)은 미추적 새 파일이다 */
function 기록바뀜(git) {
  return 상태경로들(git(['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignore-submodules=all', '--',
    ...기록자리.map((p) => p.replace(/\/$/, ''))]));
}

/** 작업본의 그 경로 → { 크기(파일이 아니면 -1), 때 }. 없으면 null */
function 파일꼴(git, p) {
  try { const st = fs.lstatSync(path.join(git.저장소, p)); return { 크기: st.isFile() ? st.size : -1, 때: st.mtimeMs }; }
  catch (e) { if (['ENOENT', 'ENOTDIR'].includes(e.code)) return null; throw e; }
}

/**
 * 작업본 파일이 어느 blob과 같은지 → 경로마다 { 판: 그 파일의 blob 이름들(git add가 만들 것 · 바이트 그대로), 크기, 때 }. 없는 파일은 빠진다.
 * 둘 다 보는 까닭 — 속성으로 줄끝을 바꿔 꺼내는 파일은 앞의 것만, CRLF가 그대로 든 blob은 뒤의 것만 맞는다
 */
function 파일판들(git, 경로들) {
  const 결과 = new Map(), 파일 = [];
  for (const p of 경로들) {
    const 꼴 = 파일꼴(git, p);
    if (!꼴) continue;
    결과.set(p, { 판: new Set(), ...꼴 });
    if (꼴.크기 >= 0) 파일.push(p);
  }
  for (const 덧 of 파일.length ? [[], ['--no-filters']] : []) {
    git.글(['hash-object', ...덧, '--stdin-paths'], { input: `${파일.join('\n')}\n` }).split('\n').forEach((sha, i) => 결과.get(파일[i]).판.add(sha));
  }
  return 결과;
}

/**
 * 경로들 가운데 작업본 내용이 커밋 O의 판과 다른 것. 따라가기가 중간에 끊긴 자국(Windows가 연 파일 하나로 read-tree가 128로 멈추면 HEAD·인덱스는
 * 옛 판인데 다른 파일은 이미 새 판으로 써져 있다)은 origin 판과 같아 여기서 빠진다 — 다음 따라가기가 3방향(작업본 = origin 판)으로 맞춘다.
 * 이 저장소는 diff.autoRefreshIndex=false라 git의 차이에는 내용이 같고 시각만 바뀐 파일도 「M」으로 나온다(12-26) — 그것만 내용을 견줘 뺀다.
 * 작업본 내용이 같아도 인덱스가 HEAD와도 O와도 다르면(스테이징만 했거나 인덱스에서만 지웠다) 누가 고친 것이다 — 따라가기는 인덱스를 두 판 가운데 하나로만 둔다
 */
function 판과다른(git, O, 경로들) {
  if (!경로들.length) return [];
  const 다름 = new Map();
  // 경로를 인자로 주지 않는다 — 끊긴 자국이 수백 개면 Windows 명령 길이를 넘는다. 합치다 만 경로는 두 줄로 나온다
  for (const x of 날차이읽기(git(['diff-index', '--no-renames', '--no-abbrev', '-z', O, '--']))) {
    다름.set(x.경로, !다름.has(x.경로) && x.상태 === 'M' && x.옛모드 === x.새모드 ? x.옛 : null);
  }
  const 판 = 파일판들(git, 경로들.filter((p) => 다름.get(p)));
  const [머리와, O와] = ['HEAD', O].map((v) => new Set(인덱스다름(git, v)));
  return 경로들.filter((p) => (머리와.has(p) && O와.has(p)) || (다름.has(p) && !판.get(p)?.판.has(다름.get(p))));
}

/** 인덱스가 커밋 v와 다른 경로들 */
function 인덱스다름(git, v) {
  return git(['diff-index', '--cached', '--name-only', '--no-renames', '-z', v, '--']).toString('utf8').split('\0').filter(Boolean);
}

/**
 * 올리기가 경로마다의 문제(origin 위에 얹지 못함 · 줄 검사 · 용량 · 공개 검사)로 멈췄고, 문제가 준 경로 가운데 일부에만 있으면 그 경로들. 아니면 null.
 * 문제에 경로가 없거나(검사를 돌리지 못함) 모든 경로가 걸렸으면 나눠 올릴 것이 없다
 */
function 얹지못한경로(r, 경로들) {
  if (!r || r.결과 !== '멈춤' || !Array.isArray(r.문제) || !r.문제.length) return null;
  const 걸린 = [...new Set(r.문제.map((x) => x && x.경로))];
  if (걸린.some((p) => !p || !경로들.includes(p)) || 걸린.length >= 경로들.length) return null;
  return 걸린;
}

const 최근ms = 10 * 60_000;
function 최근에씀(파일) {
  try { return Date.now() - fs.statSync(파일).mtimeMs < 최근ms; } catch { return false; }
}

// ── 상태 ────────────────────────────────────────────────────────────────────

function 상태읽기(상태폴더 = 기본상태폴더()) {
  try { return JSON.parse(fs.readFileSync(path.join(상태폴더, '상태.json'), 'utf8')); } catch { return null; }
}

/**
 * 임시 파일에 다 쓰고 바꾼다 → 바꿨나. Windows는 읽는 쪽(헤르메스 감시)이 열고 있으면 바꾸기를 잠깐 거절해 몇 번 다시 한다.
 * 그대로인가를 주면 바꾸기 바로 앞마다 묻고, 아니면(그사이 누가 썼다) 바꾸지 않는다
 */
function 바꿔쓰기(파일, 글, 그대로인가 = null) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.tmp`;
  fs.writeFileSync(임시, 글);
  for (let 차례 = 0; ; 차례++) {
    if (그대로인가 && !그대로인가()) { fs.rmSync(임시, { force: true }); return false; }
    try { fs.renameSync(임시, 파일); return true; } catch (e) {
      if (차례 >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) { try { fs.rmSync(임시, { force: true }); } catch {} throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 * (차례 + 1));
    }
  }
}

/** 헤르메스 감시가 읽는 칸은 영어 이름(schemaVersion·state …), 사람이 읽는 까닭은 reason */
function 상태쓰기(상태폴더, 값) {
  바꿔쓰기(path.join(상태폴더, '상태.json'), `${JSON.stringify({ schemaVersion: 1, ...값 }, null, 2)}\n`);
}

/** 운영 사본에서 도구가 올리려다 못 올린 기록 경로 → {시각, 이유}. 갱신이 다음 회차에 다시 올린다 */
function 남은장부읽기(상태폴더 = 기본상태폴더()) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(상태폴더, '남은장부.json'), 'utf8'));
    return v && typeof v.paths === 'object' && v.paths ? v.paths : {};
  } catch { return {}; }
}

function 남은장부쓰기(상태폴더, 목록) {
  바꿔쓰기(path.join(상태폴더, '남은장부.json'), `${JSON.stringify({ paths: 목록 }, null, 2)}\n`);
}

/** 여러 도구가 같이 고치는 목록이라 짧은 잠금 안에서 읽고·고치고·쓴다 — 나중 쓰기가 앞선 항목을 지우지 않게. 잠금을 못 잡으면(6초) 그래도 쓴다. 그래서 잠금 안에서 git처럼 오래 걸리는 일을 하지 않는다 */
function 남은장부고치기(상태폴더, 바꾸기) {
  let 잠금 = null;
  for (let 차례 = 0; 차례 < 40 && !잠금; 차례++) {
    잠금 = 잠그기(상태폴더, '남은장부.lock', 60_000);
    if (!잠금) 잠깐(50 * ((차례 % 5) + 1));
  }
  try {
    const 목록 = 남은장부읽기(상태폴더);
    const 새 = 바꾸기(목록) || 목록;
    남은장부쓰기(상태폴더, 새);
    return 새;
  } finally {
    if (잠금) 잠금.풀기();
  }
}

/** 적은 뒤에 다른 도구가 다시 적지 않은 항목인가 — 적을 때마다 새 표를 단다. 옛 판이 적은 항목은 표가 없어 그대로라고 보지 않는다 */
const 그대로 = (지금, 앞) => Boolean(지금?.표) && 지금.표 === 앞?.표;
/** 옛 판이 적은 항목에 표를 단다(목록 잠금 안). 그 뒤에 옛 판이 다시 적으면 표가 없어져 「그대로」가 아니다 */
function 표달기(목록) {
  for (const p of Object.keys(목록)) if (!목록[p]?.표) 목록[p] = { ...목록[p], 표: randomUUID() };
  return 목록;
}

/**
 * 장부올리기·참고카드_커밋(운영 사본)이 부른다 — 올렸으면 그 경로를 지우고, 못 올렸으면 남긴다. 적은 뒤의 목록을 돌려준다.
 * 앞(올리기 전의 목록)을 주면, 올렸어도 그 뒤에 다시 적힌 항목은 남긴다. 올리는 동안 다른 도구가 같은 기록에 덧붙이면 그 도구는 잠금에 막혀 목록에 적고
 * 끝나는데, 먼저 올린 쪽이 그 항목을 지우면 덧붙은 줄은 아무도 올리지 않는다. 남긴 항목의 기록이 이미 올라갔으면 다음 갱신이 지운다.
 */
function 남은장부적기(경로들, 결과, 상태폴더 = 기본상태폴더(), 앞 = null) {
  const 됨 = ['올림', '올릴 것 없음'].includes(결과?.결과);
  return 남은장부고치기(상태폴더, (지금) => {
    for (const p of 경로들) {
      if (!됨) 지금[p] = { 시각: 지금[p]?.시각 || new Date().toISOString(), 이유: String(결과?.이유 || 결과?.결과 || '').slice(0, 300), 표: randomUUID() };
      else if (!앞 || 그대로(지금[p], 앞[p])) delete 지금[p];
    }
    return 지금;
  });
}

// ── 합친 기록 대기 · 보류(11-29) ─────────────────────────────────────────────
// 따라가기가 기록 합치기로 합친 판은 작업본을 옮기기 전에 대기 목록(합친기록대기.json)에 적는다. 갱신은 시작할 때와 따라간 직후에
// 대기 목록을 맞춘다. 작업본이 합친 판이면 남은장부에 적어 올리고, 아니면(쓰기 전에 끊김 · 그사이 다른 도구가 다시 씀) 아무것도 다시 쓰지 않고
// 합친 판 · 원래 판을 보류 폴더에 두고 합친기록보류.json에 적는다. 갱신은 그 목록에 경로가 남은 동안 「합친 기록 보류」 멈춤을 남긴다.
// 자동으로 쓰는 것은 따라가기 자신의 「그사이 바뀌지 않았을 때만 쓴다」 한 번뿐이다(셋째 GPT 검수 뒤 줄인 설계 — 되살리기 · 다시 합치기 · 옮겨 쓰기 없음).
// 두 목록은 갱신 잠금 안에서만 쓴다. 목록 파일이 깨졌으면 고치지도 옮기지도 않고 던진다 — 갱신이 「실패」로 남기고 감시가 알린다.
const 평범한묶음 = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const 보류파일 = (상태폴더) => path.join(상태폴더, '합친기록보류.json');
const 대기파일 = (상태폴더) => path.join(상태폴더, '합친기록대기.json');

/** 목록 파일 → 경로 → 항목. 없으면 빈 목록. 있는데 못 읽거나 paths가 칸 묶음이 아니면 던진다(GPT 다시 검수 GA3 · GA4 · GA5) */
function 목록읽기(파일) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch (e) { if (e && e.code === 'ENOENT') return {}; throw e; }
  let v;
  try { v = JSON.parse(글); } catch (e) { throw new Error(`${path.basename(파일)}을 읽지 못했다(${e.message}) — 고치거나, 다 처리했으면 지운다`); }
  if (!v || !평범한묶음(v.paths)) throw new Error(`${path.basename(파일)}의 paths가 칸 묶음이 아니다 — 고치거나, 다 처리했으면 지운다`);
  return v.paths;
}
function 목록쓰기(파일, 목록) {
  if (!Object.keys(목록).length) { fs.rmSync(파일, { force: true }); return; }
  바꿔쓰기(파일, `${JSON.stringify({ paths: 목록 }, null, 2)}\n`);
}

/** 사람이 합칠 때까지 남긴 합친 기록 — 경로 → {자리, 원래자리, 대기항목, 까닭, 시각, 앞판들[]}. 깨진 목록은 풀린 것으로 보지 않는다(GPT 검수 GA8) */
function 합친기록보류읽기(상태폴더 = 기본상태폴더()) {
  try { return 목록읽기(보류파일(상태폴더)); } catch (e) { return { '(합친기록보류.json을 읽지 못함)': { 자리: 보류파일(상태폴더), 까닭: e.message } }; }
}

/**
 * 보류에 더한다. 합친 판 · 원래 판은 보류 폴더에 둔다. 깨진 목록이면 던진다.
 * 같은 경로가 이미 보류면 앞 항목을 칸 하나 빼지 않고 통째로 앞판들에 쌓는다 — 다시 보류해도 앞 판의 sha · 자리를 잃지 않게(GPT 검수 GA7 · 다섯째 GA1)
 */
function 보류에넣기(상태폴더, 항목들) {
  const 보류 = 목록읽기(보류파일(상태폴더));
  const 때 = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '');
  const 두기 = (경로, 버퍼, 꼬리) => {
    if (!버퍼) return null;
    const 자리 = path.join(상태폴더, '합친기록보류', 때, ...`${경로}${꼬리}`.split('/'));
    fs.mkdirSync(path.dirname(자리), { recursive: true });
    fs.writeFileSync(자리, 버퍼);
    return 자리;
  };
  for (const x of 항목들) {
    const 앞 = Object.prototype.hasOwnProperty.call(보류, x.경로) ? 보류[x.경로] : undefined;
    let 앞판들 = [];
    if (앞 !== undefined) {
      if (평범한묶음(앞)) {
        const { 앞판들: 더앞, ...그판 } = 앞;
        앞판들 = [...(Array.isArray(더앞) ? 더앞 : 더앞 === undefined ? [] : [더앞]), 그판];
      } else 앞판들 = [앞];
    }
    보류[x.경로] = {
      자리: 두기(x.경로, x.합친판, ''), 원래자리: 두기(x.경로, x.전판, '.원래'), 까닭: String(x.까닭).slice(0, 300), 시각: new Date().toISOString(),
      // 대기 목록에서 빼기 전에 그 항목 값(합친 판 · 원래 판 sha, B · T)을 그대로 남긴다 — 꼴이 틀린 항목도 sha를 잃지 않게(넷째 GPT 검수 GA1)
      ...(x.대기항목 !== undefined ? { 대기항목: x.대기항목 } : {}),
      ...(앞판들.length ? { 앞판들 } : {}),
    };
  }
  목록쓰기(보류파일(상태폴더), 보류);
}

/** 따라가기 콜백 — 작업본을 옮기기 전에 대기 목록과 남은장부에 적는다. 던지면 따라가기가 아무것도 옮기지 않는다 */
function 합친기록대기적기(상태폴더, 항목들, { B, T }) {
  // 남은장부 먼저 — 대기 목록까지 적은 뒤 남은장부에서 실패하면 일어나지 않은 따라가기의 대기 항목이 남는다
  남은장부적기(항목들.map((x) => x.경로), { 결과: '멈춤', 이유: '따라가며 origin 판과 합친 기록 — 다음 갱신이 올린다' }, 상태폴더);
  const 대기 = 목록읽기(대기파일(상태폴더));
  for (const x of 항목들) 대기[x.경로] = { sha: x.sha, 전sha: x.전sha || null, B: B || null, T: T || null, ...(x.둠 ? { 둠: true } : {}), 시각: new Date().toISOString() };
  목록쓰기(대기파일(상태폴더), 대기);
}

/**
 * 대기 목록을 맞춘다 — 갱신 잠금 안에서, 갱신을 시작할 때(앞 회차가 끊겼으면)와 따라간 직후에 부른다. 아무것도 다시 쓰지 않는다.
 * 작업본이 합친 판이면 남은장부에 적는다(콜백의 적기가 실패했어도 올라가게, GPT 다시 검수 GA1). 그 밖은 보류로 넘긴다.
 * 한 경로의 오류는 그 경로의 보류로 남기고 나머지를 잇는다(GPT 다시 검수 GA2). 보류에 적은 뒤에야 대기 목록에서 뺀다.
 */
function 합친기록맞추기(git, 운영사본, 상태폴더) {
  const 대기 = 목록읽기(대기파일(상태폴더));
  const 경로들 = Object.keys(대기);
  if (!경로들.length) return { 씀: [], 보류: [] };
  const 읽기 = (파일) => { try { return fs.readFileSync(파일); } catch { return null; } };
  const 판 = (sha) => { try { return sha ? git(['cat-file', 'blob', sha]) : null; } catch { return null; } };
  let 머리 = null;
  try { 머리 = git.글(['rev-parse', '--verify', 'HEAD^{commit}']); } catch { /* 모르면 아래에서 보류 */ }
  const 씀 = [], 못씀 = [];
  for (const p of 경로들) {
    const e = 대기[p];
    let 합친판 = null, 전판 = null;
    try {
      if (!평범한묶음(e) || !e.sha) { 못씀.push({ 경로: p, 까닭: '대기 항목의 꼴이 틀렸다(합친 판 blob이 없다)' }); continue; }
      합친판 = 판(e.sha);
      전판 = 판(e.전sha);
      if (!합친판) { 못씀.push({ 경로: p, 전판, 까닭: `합친 판 blob(${e.sha})을 읽지 못했다` }); continue; }
      const 지금 = 읽기(path.join(운영사본, p));
      if (지금 && 지금.equals(합친판)) { 씀.push(p); continue; }
      // HEAD가 아직 바탕이면 따라가기가 되돌아갔거나 끊겼다. 작업본에서 떼지 않은 기록(둠)은 그사이 도구가 다시 썼어도 제 일을 한 것이고, 떼는 옛 따라가기가 적은 것은
      // 원래 판 그대로일 때만 일어난 일이 없다 — 뺀다(다음 따라가기가 지금 글로 다시 합친다)
      if (머리 && e.B && 머리 === e.B && 지금 && (e.둠 || (전판 && 지금.equals(전판)))) continue;
      못씀.push({ 경로: p, 합친판, 전판, 까닭: !지금 ? '작업본에 파일이 없다'
        : '따라가기가 합친 판을 쓰지 못했거나(끊김 · 쓰기 실패) 그사이 다른 도구가 이 기록을 다시 썼다 — 덮지 않았다' });
    } catch (err) {
      못씀.push({ 경로: p, 합친판, 전판, 까닭: `맞추다 오류 — ${(err && err.message) || err}` });
    }
  }
  for (const x of 못씀) x.대기항목 = 대기[x.경로];
  if (씀.length) 남은장부적기(씀, { 결과: '멈춤', 이유: '따라가며 origin 판과 합친 기록 — 다음 갱신이 올린다' }, 상태폴더);
  if (못씀.length) 보류에넣기(상태폴더, 못씀);
  const 남김 = 목록읽기(대기파일(상태폴더));
  for (const p of 경로들) if (JSON.stringify(남김[p]) === JSON.stringify(대기[p])) delete 남김[p];
  목록쓰기(대기파일(상태폴더), 남김);
  return { 씀, 보류: 못씀.map((x) => x.경로) };
}

/** 잠금 파일(wx). 주인 프로세스가 없거나 한도보다 오래됐으면 주인 없는 잠금으로 치운다. 풀기는 제가 잡은 잠금(표)일 때만 지운다 */
function 잠그기(상태폴더, 이름 = '갱신.lock', 한도 = 잠금한도ms, 종료까지 = false) {
  fs.mkdirSync(상태폴더, { recursive: true });
  const 파일 = path.join(상태폴더, 이름);
  const 표 = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  for (let 차례 = 0; 차례 < 2; 차례++) {
    try {
      const fd = fs.openSync(파일, 'wx');
      fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, 시각: new Date().toISOString(), 표, ...(종료까지 ? { 종료까지: true } : {}) }));
      fs.closeSync(fd);
      return {
        풀기: () => {
          try { if (JSON.parse(fs.readFileSync(파일, 'utf8')).표 === 표) fs.rmSync(파일, { force: true }); } catch {}
        },
      };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let 주인 = null;
      try { 주인 = JSON.parse(fs.readFileSync(파일, 'utf8')); } catch {}
      let 나이 = 0;
      try { 나이 = Date.now() - (Date.parse(주인?.시각) || fs.statSync(파일).mtimeMs); } catch { continue; }   // 그새 풀렸다
      let 살아있음 = false;
      try { if (Number.isSafeInteger(주인?.pid)) { process.kill(주인.pid, 0); 살아있음 = true; } } catch {}
      if (살아있음 && (주인.종료까지 || 나이 < 한도)) return null;
      if (!주인 && 나이 < 5_000) return null;           // 막 만들어 아직 쓰는 중인 잠금
      fs.rmSync(파일, { force: true });                // 주인 없는 잠금
    }
  }
  return null;
}

// ── 헤르메스 감시 계약 ────────────────────────────────────────────────────────

/** 저절로 다시 잡지 않는 계약 파일 — 감시 검사기·발송기 자체와, 헤르메스에 따로 설치하는 플러그인(install.cjs가 복사한다) */
const 사람몫 = (이름) => /^tools\/hermes-synk\/(automation\.py|plugin\/)/.test(이름) || 이름 === '설치된 감시 스크립트';

/**
 * install-automation.cjs --확인 답 → 할 일. {결과:'적용'}이면 --apply로 다시 잡는다. 헤르메스 판 올림·감시 검사기·플러그인 변경은 사람 몫,
 * 바로 전(30분 안)에 다시 잡았는데 같은 어긋남이면 되풀이하지 않는다 — 경로 꼴 차이 같은 것으로 5분마다 cron을 고치지 않게.
 */
function 헤르메스판단(판, { 실행 = false, 직전 = null, 지금 = Date.now() } = {}) {
  if (typeof 판?.inSync !== 'boolean' || typeof 판.nativeChanged !== 'boolean' || !Array.isArray(판.differs)) {
    return { 결과: '실패', 이유: '계약 대조 답의 모양이 다르다 — 운영 사본의 install-automation.cjs 판을 본다' };
  }
  if (판.inSync) return { 결과: '맞음' };
  if (판.nativeChanged) return { 결과: '판바뀜', 이유: '헤르메스 쪽 파일이 바뀌어(판 올림) 다시 잡지 않았다 — 호환을 보고 install-automation.cjs --apply', 다름: 판.differs };
  const 사람 = 판.differs.filter(사람몫);
  if (사람.length) {
    return { 결과: '사람 확인', 다름: 판.differs,
      이유: `감시 검사기·플러그인이 바뀌어(${사람.join(', ')}) 저절로 다시 잡지 않았다 — 바꾼 세션이 확인하고 node tools/hermes-synk/install-automation.cjs --apply(플러그인은 install.cjs --apply와 게이트웨이 다시 켜기도)` };
  }
  if (직전?.lastApplyAt && 지금 - Date.parse(직전.lastApplyAt) < 30 * 60_000 && JSON.stringify(직전.lastApplyDiffers || []) === JSON.stringify(판.differs)) {
    return { 결과: '실패', 이유: '방금 다시 잡았는데도 계약이 맞지 않는다 — install-automation.cjs --확인으로 본다', 다름: 판.differs };
  }
  if (!실행) return { 결과: '다시 잡을 것', 다름: 판.differs };
  return { 결과: '적용', 다름: 판.differs };
}

/**
 * 운영 사본의 install-automation.cjs로 감시 계약을 대조하고, 이 사본 판과 다르면 다시 잡는다.
 * 옵션.헤르메스: 시험용 대역 (운영사본, 실행) → 결과. 직전: 상태.json의 지난 hermes 칸(되풀이 막기).
 * 헤르메스 감시가 꺼졌으면(표지 파일 또는 cron synk-three-flows 비활성/없음) 계약 대조를 건너뛴다.
 */
function 헤르메스맞추기(운영사본, { 실행 = false, 헤르메스, 직전 = null, 표지파일, 예약파일 } = {}) {
  if (헤르메스) return 헤르메스(운영사본, 실행);
  if (process.env.NODE_TEST_CONTEXT && !process.env.SYNK_운영사본_헤르메스) return { 결과: '건너뜀', 이유: '시험 안' };
  const 로컬 = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const 꺼짐표지 = 표지파일 || path.join(로컬, 'synk', 'hermes-monitor-off');
  if (fs.existsSync(꺼짐표지)) return { 결과: '건너뜀', 이유: '아침 점검으로 전환해 헤르메스 감시 꺼짐' };
  const 크론파일 = 예약파일 || path.join(로컬, 'hermes', 'cron', 'jobs.json');
  try {
    if (fs.existsSync(크론파일)) {
      const jobs = JSON.parse(fs.readFileSync(크론파일, 'utf8'))?.jobs || [];
      const 감시 = jobs.find((j) => j?.name === 'synk-three-flows');
      if (!감시 || 감시.enabled === false) {
        return { 결과: '건너뜀', 이유: '아침 점검으로 전환해 헤르메스 감시 꺼짐' };
      }
    }
  } catch { /* 크론 파일을 못 읽으면 기존 대조 흐름을 따른다 */ }
  const 설치기 = path.join(운영사본, 'tools', 'hermes-synk', 'install-automation.cjs');
  if (!fs.existsSync(설치기)) return { 결과: '건너뜀', 이유: '설치기가 없다' };
  const 부르기 = (인자) => spawnSync(process.execPath, [설치기, ...인자], { cwd: 운영사본, encoding: 'utf8', windowsHide: true, timeout: 150_000 });
  const 확인 = 부르기(['--확인']);
  let 판;
  try { 판 = JSON.parse(확인.stdout); } catch { return { 결과: '실패', 이유: `계약 대조를 못 읽었다 — ${String(확인.stderr || 확인.stdout || 확인.error || '').trim().slice(0, 200)}` }; }
  const 판단 = 헤르메스판단(판, { 실행, 직전 });
  if (판단.결과 !== '적용') return 판단;
  const 적용 = 부르기(['--apply']);
  if (적용.status !== 0) return { 결과: '실패', 이유: `다시 잡지 못했다 — ${String(적용.stderr || 적용.error || '').trim().slice(0, 200)}`, 다름: 판.differs };
  return { 결과: '다시 잡음', 다름: 판.differs };
}

// ── 명령 ────────────────────────────────────────────────────────────────────

/** 옵션: 저장소 · 경로 · 실행 · 상태폴더 */
async function 만들기(옵션 = {}) {
  const f = 찾기(옵션.저장소 || process.cwd());
  if (!f.공용작업본) throw new 멈춤('공용 git 폴더가 작업본 안의 .git이 아니다');
  const 상태폴더 = 옵션.상태폴더 || 기본상태폴더();
  const 목표 = path.resolve(옵션.경로 || f.운영사본 || path.join(상태폴더, 'SYNK-appsscript'));
  const git = git도구(f.공용작업본);
  const 있는것 = 워크트리목록(git).find((w) => 같은곳(w.경로, 목표));
  if (있는것 && 같은곳(f.운영사본, 목표)) return { 결과: '이미 있음', 경로: 목표, 머리: 있는것.머리 };
  if (있는것 && !f.운영사본 && 있는것.분리) {
    // 되돌리기(예약옮기기.ps1 -Restore)가 가리킴만 지우고 남긴 운영 사본 — 다시 가리키고 갱신이 origin에 맞춘다
    if (!옵션.실행) return { 결과: '미리 보기', 경로: 목표, 이유: '남아 있는 운영 사본을 다시 가리킨다' };
    fs.writeFileSync(path.join(f.공용git, 가리킴파일), `${목표}\n`);
    return { 결과: '다시 가리킴', 경로: 목표, 머리: 있는것.머리 };
  }
  if (있는것) throw new 멈춤(`${목표}는 이미 다른 용도의 워크트리다`);
  if (fs.existsSync(목표)) throw new 멈춤(`${목표}에 이미 폴더가 있다 — 비우거나 --경로로 다른 곳을 준다`);
  if (git.돌리기(['config', '--bool', '--get', 'extensions.worktreeConfig'], { 허용: null }).stdout.toString().trim() !== 'true') {
    throw new 멈춤('extensions.worktreeConfig가 꺼져 있다 — 운영 사본만의 설정(줄끝·sparse)이 공용 .git/config에 들어간다. git config extensions.worktreeConfig true 뒤 다시');
  }
  const O = 원격받기(git, 'origin', 'master');
  const 무늬 = ['/*', ...뺄폴더.map((p) => `!/${p}/`)];
  const 공용모듈 = path.join(f.공용작업본, 'node_modules');
  const 계획 = { 경로: 목표, 바탕: O, 뺄폴더, 연결: fs.existsSync(공용모듈) ? 공용모듈 : null };
  if (!옵션.실행) return { 결과: '미리 보기', ...계획 };
  fs.mkdirSync(path.dirname(목표), { recursive: true });
  git(['worktree', 'add', '--no-checkout', '--detach', 목표, O]);
  const g = git도구(목표);
  // 아무도 고치지 않는 사본이라 바이트 그대로 꺼낸다 — core.autocrlf=true면 CRLF가 든 blob이 유령 수정으로 보여 갱신이 멈춘다.
  // extensions.worktreeConfig가 꺼져 있으면 --worktree가 공용 설정에 써 버리므로 위(계획 전)에서 막았다
  g(['config', '--worktree', 'core.autocrlf', 'false']);
  // 빈 인덱스에서 무늬부터 걸고 꺼낸다 — 뺄 폴더를 한 번도 쓰지 않는다
  g(['sparse-checkout', 'set', '--no-cone', '--stdin'], { input: `${무늬.join('\n')}\n` });
  g(['read-tree', '-m', '-u', 'HEAD']);
  if (계획.연결) fs.symlinkSync(계획.연결, path.join(목표, 'node_modules'), 'junction');
  const 남음 = 바뀐경로(g);
  if (남음.length) throw new 멈춤(`만든 뒤 바뀐 파일이 보인다(${남음.slice(0, 3).join(', ')}) — 줄끝 설정을 확인한다`);
  fs.writeFileSync(path.join(f.공용git, 가리킴파일), `${목표}\n`);
  상태쓰기(상태폴더, { checkedAt: new Date().toISOString(), state: 'ok', head: O, origin: O, behind: 0, reason: '만듦' });
  return { 결과: '만듦', ...계획, 머리: g.글(['rev-parse', 'HEAD']) };
}

/**
 * 따라가기가 read-tree 뒤 HEAD를 옮기기 전에 끊겼으면(시간 한도로 죽음) 인덱스·작업본은 새 판, HEAD는 옛 판이라 모든 파일이 고친 것으로
 * 보인다. 인덱스가 B..O 사이 어느 커밋의 트리와 똑같으면 HEAD만 그 커밋으로 옮긴다(CAS). 아니면 아무것도 하지 않는다 → 옮긴 커밋 또는 null
 */
function 끊긴따라가기마무리(git, B, O) {
  if (B === O || git.돌리기(['diff-index', '--cached', '--quiet', B, '--'], { 허용: [0, 1] }).status === 0) return null;
  const w = git.돌리기(['write-tree'], { 허용: null });
  if (w.status !== 0) return null;
  const 트리 = String(w.stdout).trim();
  const 맞음 = git.글(['log', '--format=%H %T', '--max-count=500', `${B}..${O}`]).split('\n').filter(Boolean)
    .map((l) => l.split(' ')).find(([, t]) => t === 트리);
  if (!맞음) return null;
  git(['update-ref', '--no-deref', '-m', '운영 사본: 끊긴 따라가기 마무리', 'HEAD', 맞음[0], B]);
  return 맞음[0];
}

/**
 * 끊긴따라가기마무리의 거울. 같은 사본을 둘이 동시에 따라가다 늦은 쪽이 앞 판으로 되돌리면(11-04 예약 갱신 × 장부 올림) HEAD는 새 판인데 인덱스 · 작업본은
 * 앞 판이라 모든 파일이 고친 것으로 보이고 스스로 못 푼다. 기록자리 밖의 인덱스 · 작업본이 HEAD 바로 앞 판(HEAD@{1})과 똑같으면 누가 고친 내용이 없는 것이니
 * HEAD만 그 판으로 돌리고(CAS) 이번 회차 따라가기가 잇는다. 아니면 아무것도 하지 않는다 → 옮긴 커밋 또는 null
 */
function 되돌아간따라가기맞추기(git, B) {
  const 인덱스와다름 = (판) => git(['diff', '--cached', '--name-only', '-z', '--no-renames', 판]).toString('utf8').split('\0').filter(Boolean);
  // 기록자리만 HEAD와 다르면 되돌린 자국이 아니다 — 보통 따라가기가 3방향으로 지킨다
  if (!인덱스와다름(B).some((p) => !기록자리인가(p))) return null;
  const 앞 = String(git.돌리기(['rev-parse', '-q', '--verify', 'HEAD@{1}^{commit}'], { 허용: null }).stdout).trim();
  if (!앞 || 앞 === B || !조상인가(git, 앞, B)) return null;
  // 작업본 쪽은 status로 본다 — diff.autoRefreshIndex=false라 diff --name-only는 시각만 바뀐 파일도 내놓는다
  const 작업본다름 = git(['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=no', '--ignore-submodules=all'])
    .toString('utf8').split('\0').filter((줄) => 줄 && 줄[1] !== ' ').map((줄) => 줄.slice(3));
  if ([...인덱스와다름(앞), ...작업본다름].some((p) => !기록자리인가(p))) return null;
  git(['update-ref', '--no-deref', '-m', '운영 사본: 되돌아간 따라가기 맞춤', 'HEAD', 앞, B]);
  return 앞;
}

// ── 도중에 죽은 따라가기(12-26) ───────────────────────────────────────────────
// 따라가기의 read-tree가 도중에 죽으면 HEAD · 인덱스는 앞 판(B)인데 작업본 파일은 일부만 새 판(T)이고 0바이트 index.lock이 남는다. 그사이 origin이
// 더 나아가면 옮겨진 파일이 모두 「고친 파일」로 보여 다음 회차부터 멈추고, 사람이 손으로 풀 때까지 예약들이 두 판이 섞인 코드로 돌았다(12-16 · 12-20 ·
// 12-24 · 12-25). 그래서 따라가기는 작업본 파일을 건드리기 직전에 B · T를 상태 폴더에 적고 다 옮기면 지운다. 표시가 남아 있으면 갱신이 먼저 B 판으로
// 돌리고 평소대로 따라간다. 갱신 잠금 안에서만 쓴다. 섞인 사본에서 도는 코드라 이 파일이 시작할 때 이미 불러온 모듈만 부른다.
// 예약들은 이 잠금 없이 기록을 읽고 쓴다. 그래서 겹친 파일과 장부(.jsonl)는 작업본에서 떼지 않고 HEAD를 옮긴 뒤 결과를 한 번 쓰며(git-publish-core.cjs 떼지않을판들),
// 여기서도 견준 뒤에 다시 쓰인 파일은 바꾸지 않는다.
const 옮김파일 = (상태폴더) => path.join(상태폴더, '따라가기중.json');

/** 견준 뒤 아무도 다시 쓰지 않았나 — 앞은 견줄 때의 파일꼴(파일이 없었으면 빈 값) */
function 안바뀜(저장소, p, 앞) {
  const 꼴 = 파일꼴({ 저장소 }, p);
  return 앞 ? 꼴?.크기 === 앞.크기 && 꼴.때 === 앞.때 : !꼴;
}

/**
 * 작업본에서 떼지 않은 파일 p를 원래 판에서 결과로 바꾼다(null이면 파일이 없는 것) → 이제 결과인가.
 * 장부에 그사이 덧붙은 줄은 결과 뒤에 잇는다. 그 밖에 누가 고쳐 쓴 것이면 덮지 않고 false
 */
function 결과놓기(저장소, p, 원래, 결과) {
  const 자리 = path.join(저장소, p);
  for (let 차례 = 0; 차례 < 5; 차례++) {
    const 앞 = 파일꼴({ 저장소 }, p), 지금 = 앞?.크기 >= 0 ? fs.readFileSync(자리) : null;
    if (!결과) return !앞;
    // 장부에 줄만 늘면 되는 때는 바꾸지 않고 끝에 잇는다 — 바로 그 순간에 예약이 덧붙인 줄도 남는다
    if (장부인가(p) && 원래 && 지금?.length >= 원래.length && 결과.subarray(0, 지금.length).equals(지금)) {
      if (지금.length < 결과.length) fs.appendFileSync(자리, 결과.subarray(지금.length));
      return true;
    }
    // 결과가 원래 판의 앞부분일 수도 있다(origin이 끝 줄을 지웠다) — 더 길게 맞는 것이 지금 놓인 판이다
    const 밑 = [결과, 원래].filter((판) => 판 && 지금?.subarray(0, 판.length).equals(판)).sort((가, 나) => 나.length - 가.length)[0];
    if (지금?.length > 밑?.length && !장부인가(p)) return false;                 // 장부가 아닌 글에 무엇이 더 있으면 누가 고쳐 쓴 것이다
    if (밑 === 결과) return true;
    if (원래 ? !밑 : 앞) return false;
    const 덧붙은 = 밑 ? 지금.subarray(밑.length) : Buffer.alloc(0);
    const 이은 = Buffer.concat([결과, Buffer.from(덧붙은.length && 결과.length && 결과.at(-1) !== 10 ? '\n' : ''), 덧붙은]);
    if (바꿔쓰기(자리, 이은, () => 안바뀜(저장소, p, 앞))) return true;
  }
  throw new Error(`예약이 ${p}에 이어서 더 적고 있다`);
}

/** 따라가기에 넘기는 표시(git-publish-core.cjs 따라가기실행이 부른다). 앞 표시가 남아 있으면 던진다 — 덮으면 그 자국을 풀 단서를 잃는다 */
function 옮김표시(상태폴더 = 기본상태폴더()) {
  const 파일 = 옮김파일(상태폴더);
  return {
    적기(값) {
      if (fs.existsSync(파일)) throw new Error('앞 따라가기가 끊긴 자국을 아직 풀지 않았다. 다음 갱신이 푼다');
      바꿔쓰기(파일, `${JSON.stringify({ 시각: new Date().toISOString(), ...값 }, null, 2)}\n`);
    },
    지우기() { fs.rmSync(파일, { force: true }); },
    장부인가, 놓기: 결과놓기,
  };
}

/**
 * 남은 표시를 푼다 → null(표시가 없거나 손댈 것이 없다) | { 판: 지금 HEAD } | { 못함: 까닭 }(표시를 남겨 다음 회차가 다시 한다).
 * HEAD가 B면 — B와 T 사이에 바뀐 파일 가운데 T 판과 같은 것과 쓰다 만 것(0바이트이거나 없는 파일 — git은 옛 파일을 지우고 새로 만들어 쓴다)만 B 판으로
 *   돌린다. B와도 T와도 다른 파일은 누가 고친 것이라 손대지 않고 갱신의 「고친 파일」에 맡긴다. 떼지 않은 파일(둠)은 작업본에 그대로 있어 인덱스만 돌린다.
 * HEAD가 T면(인덱스까지 T여서 HEAD만 남았던 것도 옮긴 뒤 여기로 온다) — 겹친 파일의 결과만 덜 쓴 것이라 그것을 마저 쓴다. 끊기지 않은 따라가기도 덜 쓴 것이 있으면 표시를
 *   남기니 여기서 잇는다. 그사이 도구가 고쳐 쓴 파일은 덮지 않고 원래 판 · 결과를 보류에 둔다(기록 합치기로 합친 것은 대기 목록이 맡는다 — 합친기록맞추기).
 */
function 끊긴따라가기풀기(git, 상태폴더, { 잠금살피기 = () => 깃잠금.살피기(git.저장소), 잠금기다림ms = 20_000, 시험고리 = {} } = {}) {
  const 파일 = 옮김파일(상태폴더);
  try {
    let 표시 = null;
    try { 표시 = JSON.parse(fs.readFileSync(파일, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; if (e.code) throw e; }
    const 커밋 = (v) => (typeof v === 'string' && v ? String(git.돌리기(['rev-parse', '-q', '--verify', `${v}^{commit}`], { 허용: null }).stdout).trim() : '');
    const B = 커밋(표시?.B), T = 커밋(표시?.T), 처음 = 커밋('HEAD');
    // 꼴이 깨진 표시이거나 그 뒤에 누가 HEAD를 옮겼으면(손으로 푼 사본) 할 일이 없다
    if (!B || !T || ![B, T].includes(처음)) { fs.rmSync(파일, { force: true }); return null; }
    const 잠금 = 잠금기다리기({ 잠금살피기, 잠깐 }, 잠금기다림ms);
    if (!잠금.풀림) return { 못함: 잠금.이유 };
    const 자리 = (p) => path.join(git.저장소, p);
    const 그대로 = (p, 앞) => 안바뀜(git.저장소, p, 앞);
    /** T가 새로 넣은 파일과, 그래서 비게 된 폴더를 지운다(git처럼) — 폴더가 남으면 앞 판에서 파일이던 자리를 막는다 */
    const 빈폴더치우기 = (파일) => {
      for (let 폴더 = path.dirname(파일); ; 폴더 = path.dirname(폴더)) {
        try { fs.rmdirSync(폴더); } catch (e) { if (e.code !== 'ENOENT') return true; }   // 비지 않은 폴더에서 멈춘다. 아직 만들지 않은 폴더는 그 위를 본다
      }
    };
    const 치우기 = (파일) => { fs.rmSync(파일, { force: true }); return 빈폴더치우기(파일); };
    const 겹친 = Array.isArray(표시.고침) ? 표시.고침 : [];
    const 차이 = new Map(날차이읽기(git(['diff-tree', '-r', '--no-renames', '--no-abbrev', '-z', B, T])).map((x) => [x.경로, x]));
    /** 따라가기가 남긴 모양인가 — 'B'(앞 판 그대로) · '자국'(T 판, 쓰다 만 빈 파일, 없는 파일) · '고침'(누가 썼다) */
    const 모양 = (p, 지금) => {
      const { 옛, 새 } = 차이.get(p) || {};
      if (!지금) return 옛 ? '자국' : 'B';
      if (지금.판.has(옛)) return 'B';
      return 지금.판.has(새) || (지금.크기 === 0 && 차이.has(p)) ? '자국' : '고침';
    };
    let 머리 = 처음, 손댐 = 0;
    const T와다름 = new Set(처음 === B ? 인덱스다름(git, T) : []);
    // read-tree는 파일을 다 옮긴 뒤 인덱스를 한 번에 바꾼다. 바뀐 경로의 인덱스가 모두 T면 HEAD만 남은 것이다
    if (처음 === B && ![...차이.keys()].some((p) => T와다름.has(p))) {
      git(['update-ref', '--no-deref', '-m', '운영 사본: 끊긴 따라가기 마무리', 'HEAD', T, B]);
      머리 = T; 손댐++;
    }
    if (머리 === B) {
      // 인덱스가 T 판인 것은 따라가기가 먼저 맞춰 둔 것이거나(둠) 앞 판으로 돌아가다 만 것이고, B와도 T와도 다른 것은 누가 올려 둔 것이다
      const B와다름 = 인덱스다름(git, B), 앞선 = B와다름.filter((p) => 차이.has(p) && !T와다름.has(p)).map((p) => 차이.get(p));
      if (앞선.length) {
        git(['update-index', '-z', '--index-info'], { input: 앞선.map((x) => `${x.옛 ? `${x.옛모드} ${x.옛}` : `0 ${'0'.repeat(40)}`}\t${x.경로}\0`).join('') });
        손댐++;
      }
      const 뺄것 = new Set([...겹친.map((x) => x.경로), ...B와다름.filter((p) => T와다름.has(p))]);
      // sparse로 뺀 큰 미디어 폴더의 파일은 작업본에 없는 것이 맞다
      for (const 줄 of git(['ls-files', '-v', '-z']).toString('utf8').split('\0')) if (/^s/i.test(줄)) 뺄것.add(줄.slice(2));
      const 볼것 = [...차이.values()].filter((x) => !뺄것.has(x.경로)).sort((가, 나) => Boolean(가.옛) - Boolean(나.옛));   // T가 새로 넣은 것부터 치운다
      const 판 = 파일판들(git, 볼것.map((x) => x.경로));
      // 글 기록은 앞 판을 미리 읽어 두고 그대로인지 본 바로 다음에 바꾼다 — checkout에 맡기면 git이 뜨는 사이 예약이 쓴 것까지 덮는다
      const 글판 = 블롭읽기(git, new Map(), 볼것.filter((x) => x.옛 && 글기록인가(x.경로) && 모양(x.경로, 판.get(x.경로)) === '자국').map((x) => x.옛));
      시험고리.견준뒤?.();
      const 돌릴 = new Set();
      for (const { 경로: p, 옛 } of 볼것) {
        const 앞 = 판.get(p), 꼴 = 모양(p, 앞);
        if (꼴 === 'B' && !옛) 빈폴더치우기(자리(p));                           // 아직 안 쓴 새 파일 — 먼저 만들어 둔 빈 폴더만 있을 수 있다
        if (꼴 !== '자국' || !그대로(p, 앞)) continue;
        if (!옛) 치우기(자리(p));
        else if (!글기록인가(p)) 돌릴.add(p);
        else if (!바꿔쓰기(자리(p), 글판.get(옛), () => 그대로(p, 앞))) continue;
        손댐++;
      }
      // 앞 판의 자리에 새 폴더가 서 있었거나, 치운 새 파일이 앞 판과 대소문자만 다른 이름이면(Windows) 앞 판도 지금 없다 — 없는 것까지 돌린다
      for (const x of 볼것) if (x.옛 && !fs.existsSync(자리(x.경로))) 돌릴.add(x.경로);
      const 아직그대로 = [...돌릴].filter((p) => !파일꼴(git, p) || 그대로(p, 판.get(p)));   // 위에서 다른 파일을 바꾸는 사이 다시 쓰인 것은 둔다
      if (아직그대로.length) git(['--literal-pathspecs', 'checkout', B, '--pathspec-from-file=-', '--pathspec-file-nul'], { input: `${아직그대로.join('\0')}\0` });
    }
    const 판들 = 블롭읽기(git, new Map(), 겹친.flatMap((x) => [x.원래, x.결과])), 읽기 = (sha) => (sha ? 판들.get(sha) : null);
    const 보류 = [];
    for (const x of 겹친) {
      if (x.둠 && 머리 === B) continue;                                         // 떼지 않은 파일이다 — 그사이 다시 쓰였어도 도구가 제 일을 한 것이다
      const p = x.경로, 원래 = 읽기(x.원래), 결과 = 읽기(x.결과), 쓸판 = 머리 === T ? 결과 : 원래;
      let 놓음 = 결과놓기(git.저장소, p, 원래, 쓸판);
      if (!놓음 && !x.둠) {
        // 잠시 앞 판으로 돌려 두거나 비켜 둔 것이다 — 그 자국이 남아 있으면 그 자리에 놓는다
        const 앞 = 파일판들(git, [p]).get(p);
        놓음 = 모양(p, 앞) !== '고침' && (쓸판 ? 바꿔쓰기(자리(p), 쓸판, () => 그대로(p, 앞)) : 그대로(p, 앞) && 치우기(자리(p)));
      }
      if (놓음) 손댐++;
      else if (!x.합침) 보류.push({ 경로: p, 합친판: 결과, 전판: 원래, 까닭: '따라가기가 이 기록을 옮기는 사이 도구가 고쳐 썼다 — 덮지 않았다' });
    }
    if (보류.length) 보류에넣기(상태폴더, 보류);
    fs.rmSync(파일, { force: true });
    return 손댐 ? { 판: 머리 } : null;
  } catch (e) {
    return { 못함: e.이유 || e.message };
  }
}

/** 운영 사본의 잠금을 쥔 바로올리기가 일하기 전에 부른다 — 두 판이 섞인 채로 올리거나 따라가지 않게 → 못 풀었으면 까닭, 아니면 null */
function 먼저풀기(저장소, 옵션 = {}) {
  const 상태폴더 = 기본상태폴더(), r = 끊긴따라가기풀기(git도구(저장소), 상태폴더, 옵션), 이전 = r?.판 && 상태읽기(상태폴더);
  if (이전) { try { 상태쓰기(상태폴더, { ...이전, finishedInterruptedFollow: r.판, finishedInterruptedAt: new Date().toISOString() }); } catch {} }   // 알림용이라 못 적어도 잇는다
  return r?.못함 || null;
}

/**
 * 옵션: 저장소 · 실행 · 상태폴더 · 받지않음(방금 push해 origin 추적 가지가 최신일 때) · 헤르메스(시험 대역) · 부른곳 · 잠금살피기 · 잠금기다림ms(시험)
 * → {결과:'같음'|'따라감'|'멈춤'|'실패'|'바쁨'|'없음'|'미리 보기', …}. 상태.json도 같은 내용으로 쓴다(미리 보기·바쁨·없음은 안 씀).
 */
async function 갱신(옵션 = {}) {
  const 상태폴더 = 옵션.상태폴더 || 기본상태폴더();
  let f;
  try { f = 찾기(옵션.저장소 || __dirname); } catch (e) { return { 결과: '없음', 이유: e.이유 || e.message }; }
  if (!f.운영사본) return { 결과: '없음', 이유: '운영 사본이 아직 없다 — node tools/운영사본.js 만들기 --실행' };
  const 지금 = new Date().toISOString();
  const 이전 = 상태읽기(상태폴더);
  const 남기기 = (값) => {
    if (!옵션.실행) return 값;
    const 멈춤값 = 값.결과 === '멈춤' || 값.결과 === '실패';
    // 멈춘 채로 이어지면 처음 멈춘 시각을 이어 간다 — 감시가 30분 넘게 이어진 것만 알린다. 12-12 전에는 까닭이 바뀔 때마다(「기록 쓰는 중」 ↔
    // 「겹친다」) 다시 0이 되어, 운영 사본이 12-11부터 따라가지 못하는데도 30분 경보가 거의 울리지 않았다. 까닭별 시각은 reasonSince에 둔다.
    const 이어서 = 멈춤값 && 이전 && ['stopped', 'failed'].includes(이전.state);
    const 같은까닭 = 이어서 && 이전.reasonKey === 값.까닭;
    // 안올림을 모르는 회차(fetch 실패 같은 예외)는 지난 목록·처음 본 시각을 이어 간다 — 6시간 알림 시계가 다시 0이 되지 않게
    const 안올림 = 값.안올림 || 이전?.unpushed || [];
    // 처음 본 때는 경로마다 잇는다. 앞 기록이 올라가고 다른 기록이 남으면 그 시각을 물려받지 않는다(11-26, 03:42에 남은 기록 11개가 11-23부터로 적혔다)
    const 처음본 = 값.안올림 && 값.안올림.map((p) => [p, (이전?.unpushedFirst ? 이전.unpushedFirst[p] : 이전?.unpushed?.includes(p) && 이전.unpushedSince) || 지금])
      .sort((가, 나) => (가[1] < 나[1] ? -1 : 가[1] > 나[1] ? 1 : 0));
    const 헤 = 값.헤르메스;
    상태쓰기(상태폴더, {
      checkedAt: 지금, state: 멈춤값 ? (값.결과 === '멈춤' ? 'stopped' : 'failed') : 'ok',
      head: 값.머리 || null, origin: 값.origin || null, behind: Number.isSafeInteger(값.뒤짐) ? 값.뒤짐 : null,
      stoppedSince: 멈춤값 ? (이어서 && 이전.stoppedSince ? 이전.stoppedSince : 지금) : null,
      reasonSince: 멈춤값 ? (같은까닭 && (이전.reasonSince || 이전.stoppedSince) ? (이전.reasonSince || 이전.stoppedSince) : 지금) : null,
      reasonKey: 멈춤값 ? 값.까닭 : null, reason: 값.이유 || null, paths: (값.걸림 || []).slice(0, 10),
      // 운영 도구가 쓰고 아직 origin에 없는 기록 — 6시간 넘게 남으면 감시가 알린다
      unpushedSince: 처음본 ? 처음본[0]?.[1] || null : 안올림.length ? (이전?.unpushedSince || 지금) : null, unpushed: 안올림.slice(0, 50),
      unpushedFirst: 처음본 ? Object.fromEntries(처음본.slice(0, 300)) : 이전?.unpushedFirst,   // 경로마다 적기 전의 상태면 없는 채로 둔다(빈 값은 「처음 봄」으로 읽힌다)
      // 마지막으로 실제로 다시 잡은 때·어긋남은 다음 회차의 되풀이 막기가 본다 — 제한·실패 결과로 덮지 않고 이어 간다
      hermes: 헤 ? { result: 헤.결과, reason: 헤.이유 || null, at: 지금, differs: (헤.다름 || []).slice(0, 30),
        lastApplyAt: 헤.결과 === '다시 잡음' ? 지금 : (이전?.hermes?.lastApplyAt || null),
        lastApplyDiffers: 헤.결과 === '다시 잡음' ? (헤.다름 || []).slice(0, 30) : (이전?.hermes?.lastApplyDiffers || []) }
        : (이전?.hermes || null),
      caller: 옵션.부른곳 || null,
      // 끊긴 따라가기를 스스로 푼 마지막 회차 — 예약 갱신은 로그가 없어 다음 회차가 덮으면 있었던 일도 안 보인다. 새로 풀 때까지 이어 간다
      finishedInterruptedFollow: 값.마무리 || 이전?.finishedInterruptedFollow, finishedInterruptedAt: 값.마무리 ? 지금 : 이전?.finishedInterruptedAt,
    });
    return 값;
  };
  if (!fs.existsSync(f.운영사본)) return 남기기({ 결과: '실패', 까닭: '폴더 없음', 이유: `운영 사본 폴더가 없다(${f.운영사본})` });
  const 잠금 = 옵션.실행 ? 잠그기(상태폴더) : { 풀기() {} };
  if (!잠금) return { 결과: '바쁨', 이유: '다른 갱신이 돌고 있다' };
  let 마무리 = null;
  try {
    const git = git도구(f.운영사본);
    const 추적판 = () => git.글(['rev-parse', '--verify', 'refs/remotes/origin/master^{commit}']);
    let B = git.글(['rev-parse', '--verify', 'HEAD^{commit}']);
    const 처음 = B;
    const 끊긴것풀기 = () => { const r = 끊긴따라가기풀기(git, 상태폴더, 옵션); if (r?.판) 마무리 = B = r.판; return r?.못함 || null; };
    const 못풂 = 옵션.실행 ? 끊긴것풀기() : null;   // 받기 전에 — 네트워크가 끊긴 동안에도 예약들이 두 판이 섞인 코드로 돌지 않게
    let O = 옵션.받지않음 ? 추적판() : 원격받기(git, 'origin', 'master');
    const 뒤짐 = () => Number(git.글(['rev-list', '--count', `${B}..${O}`]));
    // 두 판이 섞인 채로는 아무것도 하지 않는다. 안올림은 넘기지 않는다 — 새 판으로 써진 기록까지 못 올린 기록으로 센다
    const 섞인채멈춤 = (못함) => 남기기({ 결과: '멈춤', 까닭: '따라가기', 이유: `도중에 끊긴 따라가기를 아직 풀지 못했다 — ${못함}`, 머리: B, origin: O, 뒤짐: 뒤짐(), 마무리 });
    if (못풂) return 섞인채멈춤(못풂);
    if (옵션.실행 && 조상인가(git, B, O)) {
      const 옮김 = 끊긴따라가기마무리(git, B, O) || 되돌아간따라가기맞추기(git, B);
      if (옮김) 마무리 = B = 옮김;
    }
    // 앞 회차가 합친 판을 쓰기 전에 끊겼으면 먼저 쓴다(대기 목록) — 아래 기록 · 남은장부가 그 판을 본다
    if (옵션.실행) 합친기록맞추기(git, f.운영사본, 상태폴더);
    // 텔레그램 시안 승인 수신(12-05) — 예약 「SYNK 운영 사본 갱신」 회차에서만(바로올리기 · 게시성과가 부르면 부른곳이 있다).
    // 대기 · 최근 결정이 없으면 네트워크 0회(12-18부터 운영 기본 state는 봇 대화방 게시물 링크 접수 때문에 매 회차 getUpdates 한 번). 받은 판정은 고르심기록.jsonl에 쓰고 남은장부에 적으므로 바로 아래 다시 올리기가 같은 회차에 push한다.
    // 무슨 일이 나도 갱신을 막지 않는다(하드 마감 15초) — 시험 자리 판정 · 도구 로드 · 대기 확인 · 수신 전체를 한 try에 넣는다(CC1)
    let 시안승인 = null;
    let 승인도구 = null;   // 수신을 실제로 부를 수 있었던 회차에만 채운다 — 아래 장부 push 뒤 확정알림을 이 회차에서만 부른다(GA9)
    if (옵션.실행 && !옵션.부른곳) {
      try {
        // 시험 자리(node --test 자식이거나 운영 사본이 임시 폴더 아래)에서는 시험용 SYNK_PREVIEW_APPROVAL_STATE 또는
        // SYNK_TELEGRAM_ACTIONS_STATE를 줬을 때만 받는다 — 시험 파일을 node로 바로 돌려도 실제 봇 토큰 · 기본 상태로 운영 텔레그램 수신이 돌지 않게(교차 검수 CB2).
        // 텔레그램 액션(act:)도 같은 getUpdates 한 번에 받는다(설계 2.2 CA8) — 대기있음은 시안 대기 || 액션 대기를 본다
        const 시험자리 = Boolean(process.env.NODE_TEST_CONTEXT) || 임시폴더안(f.운영사본);
        const 시험상태 = process.env.SYNK_PREVIEW_APPROVAL_STATE;
        const 시험액션상태 = process.env.SYNK_TELEGRAM_ACTIONS_STATE;
        if (!시험자리 || 시험상태 || 시험액션상태) {
          const 도구 = require('./시안승인.js');
          const 액션도구 = require('./lib/텔레그램액션.js');
          // 운영 기본 상태는 이 모듈 · 시안승인 모듈을 불러온 때의 LOCALAPPDATA와 사용자 기본 폴더 기준으로 본다(GA11).
          // 지금 환경의 기본 경로는 빼다 — 시험은 시험용 LOCALAPPDATA 아래 기본 경로로 운영 판을 흉내 내고(예약받기는 별도 state를 거절, GB1),
          // 로드 뒤 LOCALAPPDATA를 바꿔 운영 설정을 물려받는 구성은 바로 아래 격리망검사가 막는다
          const 운영기본상태들 = [도구.기본상태경로({ LOCALAPPDATA: 시작로컬앱 }), ...도구.로드때운영상태경로들()];
          const 운영액션상태들 = [액션도구.기본상태경로({ LOCALAPPDATA: 시작로컬앱 }), ...액션도구.로드때운영상태경로들()];
          // 시험 자리에서는 실제로 쓰일 경로(명시하지 않았으면 지금 환경의 기본 경로)를 본다 — 하나만 명시해도 다른 하나가 운영 기본으로 새지 않게
          const 쓸시안상태 = 도구.상태경로(process.env);
          const 쓸액션상태 = 액션도구.상태경로(process.env);
          if (시험자리 && 운영기본상태들.some((p) => 도구.같은실경로(쓸시안상태, p))) {
            // 시험 자리에서 그 변수가 운영 기본 상태(정션 · 링크로 같은 곳 포함)를 가리키면 절대 받지 않는다(GC1 · GA11)
            시안승인 = { ok: true, skipped: true, 이유: '시험 자리 — SYNK_PREVIEW_APPROVAL_STATE가 운영 기본 상태라 받지 않는다' };
          } else if (시험자리 && !액션도구.꺼짐인가(process.env) && 운영액션상태들.some((p) => 도구.같은실경로(쓸액션상태, p))) {
            // 텔레그램 액션 state도 같다 — 시험 자리에서 운영 액션 state를 읽거나 쓰지 않는다(CA6)
            시안승인 = { ok: true, skipped: true, 이유: '시험 자리 — SYNK_TELEGRAM_ACTIONS_STATE가 운영 기본 상태라 받지 않는다' };
          } else if (시험자리 && (도구.격리망검사({ 격리: true }, process.env) || 액션도구.격리망검사({ 격리: true }, process.env))) {
            // 시험 자리인데 지금 봇 토큰이 운영 봇(모듈 로드 때 붙잡은 토큰 포함)과 같거나 별도 시험 토큰이 없다 — 운영 큐를 먹지 않게(GA11).
            // 액션 쪽 검사도 함께 본다(GC2) — 기본 설정 파일 없이 SYNK_TELEGRAM_ENV · 환경변수 토큰으로만 운영 봇을 쓰는 구성의 임시 사본도 막는다
            시안승인 = { ok: true, skipped: true, 이유: '시험 자리 — 운영 봇 토큰이라 받지 않는다' };
          } else if (!도구.대기있음({ env: process.env })) {
            // 받을 시안(대기 · 최근 7일 결정)도 액션(sending · pending)도 없거나 꺼져 있으면 추가 git fetch도 텔레그램도 부르지 않는다(GA5 · CA8)
            const 끔 = !도구.시안켬(process.env) && 액션도구.꺼짐인가(process.env);
            시안승인 = { ok: true, skipped: true, 이유: 끔 ? 'SYNK_PREVIEW_APPROVAL_ENABLED=off' : '대기 없음' };
          } else {
            // 원격 장부를 미리 읽어 넘기지 않는다 — 예약받기가 getUpdates로 처리할 새 결정이 있을 때만, 판정 직전에
            // 결정 건마다 이 사본에서 git fetch --no-tags --refmap= origin 뒤 전용 참조(refs/synk/preview-approval/master) 장부를 읽어
            // 최신 PC 결정과 대조한다(GC4 · GA5 · GA12)
            시안승인 = await 도구.예약받기({ 시간제한ms: 15000, 저장소: f.운영사본, 운영상태폴더: 상태폴더 });
            if (시안승인 && 시안승인.코드 !== 2) 승인도구 = 도구;
          }
        }
      } catch (e) { 시안승인 = { ok: false, error: String(e?.message || e).slice(0, 200) }; }
    }
    // 워크스페이스 운영 승인함 동기화(12-07) — 예약 회차에서만, 비차단(10초 안, 실패해도 갱신을 막지 않는다).
    // 워크스페이스에서 내린 시안 결정은 이 사본 장부에 쓰고 남은장부에 적으므로 바로 아래 다시 올리기가 같은 회차에 push한다.
    // 새로 반영한 릴스 DM · 서버 패치 · 영업 팔로업 결정은 그 실행기를 detached로 한 번 띄운다. 시험 자리 · 임시 사본에서는 부르지 않는다
    let 워크스페이스 = null;
    const 워크스페이스허용 = 옵션.실행 && !옵션.부른곳
      && (!(Boolean(process.env.NODE_TEST_CONTEXT) || 임시폴더안(f.운영사본)) || process.env.SYNK_OPS_APPROVAL_SYNC_ALLOW_TEST === '1');
    // 워크스페이스 덧붙임 동기화(조종석) — 10초 비차단, 운영 상태 폴더 아래 자기 상태 파일(ws-cockpit-sync.json)을 쓴다. 오리진 현황판은 작업본 전용이다(GB1)
    const 덧동기 = async (모듈, 더 = {}) => {
      try {
        return await require(모듈).비차단동기화({ 시간제한ms: 10_000, dryRun: false, repoRoot: f.운영사본, 운영상태폴더: 상태폴더, ...더 });
      } catch (e) { return { ok: false, error: String(e?.message || e).slice(0, 200) }; }
    };
    if (워크스페이스허용) {
      try {
        워크스페이스 = await require('./lib/워크스페이스승인동기.js').비차단동기화({
          시간제한ms: 10_000, dryRun: false, 트리거: true, repoRoot: f.운영사본, 시안저장소: f.운영사본, 운영상태폴더: 상태폴더,
        });
      } catch (e) { 워크스페이스 = { ok: false, error: String(e?.message || e).slice(0, 200) }; }
      // AI 연료통 · 서버 조종석(기능 5) 동기화도 같은 회차에 붙인다 — 10초 비차단, 무슨 일이 나도(모듈 없음 · 예외 · 시간 초과) 갱신을 막지 않고
      // 결과만 워크스페이스 결과 객체에 남긴다. 10초 안에서는 명령을 받지 않고(명령받기: false → pullCommands:false) 판과 밀린 결과만 올린다 —
      // worker-wake 같은 긴 명령이 10초 마감에 잘리지 않게, 받은 명령은 잠금을 푼 뒤 띄우는 명령 전용 뒤 프로세스(5분 마감)가 실행한다(카본 C1 · GPT GD2)
      const 조종석 = await 덧동기('./lib/워크스페이스조종석동기.js', { 명령받기: false, 뒤로명령기동: true });
      if (!워크스페이스 || typeof 워크스페이스 !== 'object') 워크스페이스 = { ok: false, error: String(워크스페이스 ?? '결과 없음').slice(0, 200) };
      워크스페이스.조종석 = 조종석;
    }
    // 목록을 git 상태보다 먼저 읽는다 — 도구는 기록을 쓴 다음 목록에 적으므로, 이 목록에 있는 항목의 변화는 아래 기록에 보인다
    let 남은 = 남은장부읽기(상태폴더);
    if (옵션.실행 && Object.values(남은).some((x) => !x?.표)) 남은 = 남은장부고치기(상태폴더, 표달기);
    const 기록 = 기록바뀜(git);
    const 남의것 = 판과다른(git, O, 바뀐경로(git).filter((p) => !기록자리인가(p)));
    if (남의것.length) {
      return 남기기({ 결과: '멈춤', 까닭: '고친 파일', 걸림: 남의것, 머리: B, origin: O, 뒤짐: 뒤짐(), 안올림: 기록, 마무리,
        이유: `운영 사본에서 고친 파일이 ${남의것.length}개 있어 따라가지 않았다 — 운영 사본은 고치지 않는다. 고칠 것은 작업본에서 올리고 여기는 git -C "${f.운영사본}" checkout -- <파일>로 되돌린다` });
    }
    // 운영 도구가 올리려다 못 올린 기록만 다시 올린다. 쓰는 중일 수 있는 다른 기록은 건드리지 않는다(쓴 도구가 올린다)
    // 깨끗해진 것(누가 올림)은 지운다. 그사이 다시 적힌 항목은 남긴다(다음 회차가 본다)
    const 깨끗 = Object.keys(남은).filter((p) => !기록.includes(p));
    if (옵션.실행 && 깨끗.length) 남은 = 남은장부적기(깨끗, { 결과: '올릴 것 없음' }, 상태폴더, 남은);
    const 다시올릴 = 기록.filter((p) => 남은[p]);
    let 장부 = null;
    if (다시올릴.length && 옵션.실행) {
      // 이미 운영 사본 잠금을 소유한다. Git 코어만 불러 후속 운영 갱신의 재진입을 없앤다.
      const 올리기 = async (경로들) => {
        try { return await require('./lib/git-publish-core.cjs').올리기({ 저장소: f.운영사본, 경로들, 메시지: 'chore(장부): 운영 사본에서 못 올렸던 기록', 실행: true, 공용안따라감: true, 관련시험돌리기: 운영시험, 격리재실행: false, 옮김표시: 옮김표시(상태폴더) }); }
        catch (e) { return { 결과: '실패', 이유: e.이유 || e.message }; }
      };
      let r = require('./lib/ledger-publish-policy.cjs').holdResult(process.env, true) || await 올리기(다시올릴);
      // 몇 경로만 origin 위에 못 얹었으면 그 경로는 남기고 나머지를 올린다 — 11-27 23시 게시결과 세 파일 때문에 판정 기록 300여 줄이 47시간 묶였다
      const 막힌 = 얹지못한경로(r, 다시올릴);
      if (막힌) {
        남은장부적기(막힌, r, 상태폴더, 남은);
        const 앞 = r;
        r = await 올리기(다시올릴.filter((p) => !막힌.includes(p)));
        장부 = { 결과: r.결과, 이유: r.이유 || null, 남김: 막힌, 남긴까닭: 앞.이유 || null };
        남은장부적기(다시올릴.filter((p) => !막힌.includes(p)), r, 상태폴더, 남은);
      } else {
        장부 = { 결과: r.결과, 이유: r.이유 || null };
        남은장부적기(다시올릴, r, 상태폴더, 남은);
      }
      // 올렸으면 그 커밋이 새 origin이고 이 사본도 이미 그리로 따라갔다. 옮기다 멈췄으면 앞 판으로 돌린 뒤 잇는다
      const 못함 = 끊긴것풀기();
      B = git.글(['rev-parse', '--verify', 'HEAD^{commit}']);
      O = 추적판();
      if (못함) return 섞인채멈춤(못함);
    }
    // 시안 승인 확인 답장(GA9) — 고르심 장부가 origin에 오른 직후(이번에 올렸거나, 고칠 것도 남은장부도 없어 이미 올라가 있음)에만
    // 최종 장부를 보고 보낸다. 확인 답장과 최종 집계가 어긋나지 않게. 무슨 일이 나도 갱신을 막지 않는다
    if (승인도구 && 시안승인 && 승인도구.시안켬(process.env)) {
      const 고르심장부 = 'docs/_ops/고르심기록.jsonl';
      const 이번에올림 = Boolean(장부 && 장부.결과 === '올림' && 다시올릴.includes(고르심장부) && !(장부.남김 || []).includes(고르심장부));
      const 이미올라감 = !다시올릴.includes(고르심장부) && !기록.includes(고르심장부) && !남은[고르심장부];
      if (이번에올림 || 이미올라감) {
        // 장부가 origin에 오른 직후라 운영 사본 장부의 내 기록도 확인으로 본다(게시완료확인 — final2 GC4)
        try { 시안승인.확정 = await 승인도구.확정알림({ 저장소: f.운영사본, 시간제한ms: 5000, 게시완료확인: true }); }
        catch (e) { 시안승인.확정 = { ok: false, error: String(e?.message || e).slice(0, 200) }; }
      }
    }
    // 워크스페이스 시안 결정의 원격 확인(PC GA5) — 고르심 장부가 origin에 오른 뒤, 원격 장부에 ws:<decisionId> 행이 보이는
    // 결정만 closed로 올리고, 올린 것이 있으면 한 번 더 동기화해 워크스페이스 화면을 「완료」로 바꾼다. 무슨 일이 나도 갱신을 막지 않는다
    if (워크스페이스허용) {
      const 고르심장부 = 'docs/_ops/고르심기록.jsonl';
      const 이번에올림 = Boolean(장부 && 장부.결과 === '올림' && 다시올릴.includes(고르심장부) && !(장부.남김 || []).includes(고르심장부));
      const 이미올라감 = !다시올릴.includes(고르심장부) && !기록.includes(고르심장부) && !남은[고르심장부];
      if (이번에올림 || 이미올라감) {
        try {
          const 확정 = require('./시안승인.js').워크스페이스게시확정({ 저장소: f.운영사본, 운영상태폴더: 상태폴더 });
          if (워크스페이스 && typeof 워크스페이스 === 'object') 워크스페이스.게시확정 = 확정;
          if (확정.승격?.length) {
            // 시안 장부를 올리는 사이 새로 승인된 릴스 · 패치 · 영업 결정도 이 마감 동기화가 받으면 곧바로 실행기를 띄운다(PC R2 GA2)
            const 다시 = await require('./lib/워크스페이스승인동기.js').비차단동기화({
              시간제한ms: 10_000, dryRun: false, 트리거: true, repoRoot: f.운영사본, 시안저장소: f.운영사본, 운영상태폴더: 상태폴더,
            });
            if (워크스페이스 && typeof 워크스페이스 === 'object') 워크스페이스.다시동기 = 다시;
          }
        } catch (e) { if (워크스페이스 && typeof 워크스페이스 === 'object') 워크스페이스.게시확정 = { ok: false, error: String(e?.message || e).slice(0, 200) }; }
      }
    }
    if (!조상인가(git, B, O)) {
      return 남기기({ 결과: '멈춤', 까닭: '갈라짐', 이유: '운영 사본 HEAD가 origin/master의 조상이 아니다(이 사본에서 커밋했거나 origin이 되감겼다) — 따라가지 않았다', 머리: B, origin: O, 뒤짐: 뒤짐(), 안올림: 기록바뀜(git), 마무리 });
    }
    let 따라 = null;
    if (B !== O) {
      if (!옵션.실행) return { 결과: '미리 보기', 머리: B, origin: O, 뒤짐: 뒤짐(), 기록바뀜: 기록 };
      // 예약 작업이 기록을 쓰는 중이면(10분 안에 바뀐 기록 파일이 못 올린 목록 밖에 있음) 이번 회차는 따라가지 않는다 — 앞 판을 읽어 둔 도구가
      // 그것을 고쳐 쓰며 새로 합친 판을 덮지 않게. 쓴 도구가 올리면 그 push 뒤 갱신이 바로 따라간다
      const 쓰는중 = 기록바뀜(git).filter((p) => !남은장부읽기(상태폴더)[p] && 최근에씀(path.join(f.운영사본, p)));
      if (쓰는중.length) {
        return 남기기({ 결과: '멈춤', 까닭: '기록 쓰는 중', 걸림: 쓰는중, 머리: B, origin: O, 뒤짐: 뒤짐(), 안올림: 기록바뀜(git), 마무리,
          이유: `예약 작업이 기록을 쓰는 중이라(10분 안에 바뀐 파일 ${쓰는중.length}개) 이번 회차는 따라가지 않았다 — 그 도구가 올리면 바로 따라간다` });
      }
      // 줄 단위로 못 합친 기록(게시결과 · 판정 파생물)은 기록의 모양대로 합친다(11-29 — 겹침 하나로 47시간 멈췄다). 규칙이 없는 파일이면 지금처럼 멈춘다
      // 합친 기록은 origin 판과 다르니 다음 회차가 올린다(쓴 도구는 다시 쓰기 전까지 올리지 않는다). 따라가기가 작업본을 옮기기 전에
      // 남은장부와 대기 목록(합친 판 · 원래 판 blob · B · T)에 적는다. 적지 못하면 따라가기는 아무것도 옮기지 않는다
      따라 = await require('./lib/git-publish-core.cjs').따라가기({ 저장소: f.운영사본, 실행: true, 기록합치기: require('./운영사본/기록합치기.js').합치기,
        합친경로먼저: (항목들, 판들) => 합친기록대기적기(상태폴더, 항목들, 판들), 옮김표시: 옮김표시(상태폴더),
        ...(옵션.시험고리 ? { 시험고리: 옵션.시험고리 } : {}) });   // 시험고리: 시험만 준다(따라가기 쓰기 직전의 틈을 흉내)
      if (따라.결과 !== '따라감' && 따라.결과 !== '이미 최신') {
        // 옮기다 멈췄으면(Windows가 연 파일로 read-tree가 128) 섞인 채로 다음 회차를 기다리지 않고 바로 돌린다
        const 못함 = 끊긴것풀기();
        return 남기기({ 결과: '멈춤', 까닭: '따라가기', 이유: `따라가지 못했다 — ${따라.결과}${따라.이유 ? `: ${따라.이유}` : ''}${못함 ? ` / 옮기던 파일을 앞 판으로 돌리지도 못했다: ${못함}` : ''}`, 걸림: (따라.걸림 || []).map((x) => x.경로 || x.커밋), 머리: B, origin: O, 뒤짐: 뒤짐(), 안올림: 기록바뀜(git), 마무리 });
      }
      // 결과를 다 쓰지 못했으면(예약이 그 파일을 잡고 있거나 먼저 고쳐 썼다) 표시가 남아 있다 — 바로 마저 푼다
      const 덜씀 = 끊긴것풀기();
      if (덜씀) return 섞인채멈춤(덜씀);
      if (따라.T && 마무리 === 따라.T) 따라.주의 = null;
      // 합친 판을 쓰지 못한 기록(쓰기 실패 · 그사이 다른 도구가 다시 씀)은 다시 쓰지 않고 보류로 넘긴다
      합친기록맞추기(git, f.운영사본, 상태폴더);
    }
    const 머리 = git.글(['rev-parse', '--verify', 'HEAD^{commit}']);
    // 오리진 직통 지시창 · 현황판(기능 3)은 운영 사본에서 부르지 않는다(GB1). 운영 사본의 docs/오리진은 기록자리가 아니고 작업본의 미push
    // 설계 · 결재보다 뒤처진 판이라, 여기서 스냅샷을 올리면 최신 현황판을 옛 판으로 덮는다. 카드 올림과 지시 · 결재 받기는 결정을 반영하는
    // 작업본의 tools/오리진워크스페이스동기.js --실행 전용이다. 운영 사본은 워크스페이스승인동기 · 워크스페이스조종석동기만 돌린다
    const 헤르메스 = 헤르메스맞추기(f.운영사본, { 실행: 옵션.실행, 헤르메스: 옵션.헤르메스, 직전: 이전?.hermes });
    const 값 = { 결과: 머리 === 처음 ? '같음' : '따라감', 머리, origin: O, 뒤짐: Number(git.글(['rev-list', '--count', `${머리}..${O}`])), 헤르메스, 안올림: 기록바뀜(git), 마무리, ...(장부 ? { 장부 } : {}), ...(시안승인 ? { 시안승인 } : {}), ...(워크스페이스 ? { 워크스페이스 } : {}) };
    if (따라 && 따라.주의) 값.주의 = 따라.주의;
    if (헤르메스.결과 === '실패') return 남기기({ ...값, 결과: '실패', 까닭: '헤르메스', 이유: 헤르메스.이유 });
    // 다시 합치지도 못한 기록이 있으면 사람이 합칠 때까지 멈춤으로 남긴다(따라가기 · 올리기는 그대로 한다) — 감시가 30분 뒤 알린다
    const 보류 = 합친기록보류읽기(상태폴더);
    if (Object.keys(보류).length) {
      return 남기기({ ...값, 결과: '멈춤', 까닭: '합친 기록 보류', 걸림: Object.keys(보류),
        이유: `따라가며 합친 기록 ${Object.keys(보류).length}개를 그사이 도구가 다시 써서 쓰지 못했다 — 합친 판은 ${path.join(상태폴더, '합친기록보류')}에 있다. 지금 파일과 손으로 합친 뒤 ${path.join(상태폴더, '합친기록보류.json')}에서 그 경로를 지운다` });
    }
    return 남기기(값);
  } catch (e) {
    return 남기기({ 결과: '실패', 까닭: '오류', 이유: e.이유 || e.message, 마무리 });
  } finally {
    잠금.풀기();
  }
}

/**
 * tools/바로올리기.js가 push·따라가기 뒤에 부른다. 운영 사본에서 돈 것이면(장부 push) 이미 따라갔으니 헤르메스 계약만 맞추고,
 * 다른 작업본에서 올린 것이면 운영 사본을 갱신한다. 운영 사본이 없으면 null.
 */
async function 밀린뒤(저장소, { 받지않음 = true } = {}) {
  let f;
  try { f = 찾기(저장소); } catch { return null; }
  if (!f.운영사본) return null;
  if (같은곳(f.지금, f.운영사본)) {
    // 이미 따라갔으니 갱신은 헤르메스 계약만 맞추고 상태에 남긴다. 갱신 안에서 부른 것(못 올린 기록 다시 올리기)이면 잠금이 있어 「바쁨」 —
    // 바깥 갱신이 이어서 맞춘다
    const r = await 갱신({ 저장소, 실행: true, 받지않음, 부른곳: '바로올리기(운영 사본)' });
    return { 결과: '운영 사본', 갱신: r.결과, ...(r.헤르메스 ? { 헤르메스: r.헤르메스 } : {}) };
  }
  return 갱신({ 저장소, 실행: true, 받지않음, 부른곳: '바로올리기' });
}

async function 상태(옵션 = {}) {
  const 상태폴더 = 옵션.상태폴더 || 기본상태폴더();
  const f = 찾기(옵션.저장소 || process.cwd());
  const 기록 = 상태읽기(상태폴더);
  if (!f.운영사본) return { 결과: '없음', 이유: '운영 사본이 아직 없다 — node tools/운영사본.js 만들기 --실행', 공용작업본: f.공용작업본 };
  const r = { 결과: '있음', 경로: f.운영사본, 공용작업본: f.공용작업본, 기록 };
  try {
    const git = git도구(f.운영사본);
    r.머리 = git.글(['rev-parse', 'HEAD']);
    r.origin = git.글(['rev-parse', 'refs/remotes/origin/master']);
    r.뒤짐 = Number(git.글(['rev-list', '--count', `${r.머리}..${r.origin}`]));
    r.바뀜 = 바뀐경로(git);
    r.옮기는중 = fs.existsSync(옮김파일(상태폴더));
  } catch (e) { r.결과 = '못 읽음'; r.이유 = e.이유 || e.message; }
  return r;
}

// ── 명령줄 ──────────────────────────────────────────────────────────────────

const 사용법 = `사용법
  node tools/운영사본.js [상태] [--json]
  node tools/운영사본.js 만들기 [--경로 <폴더>] [--실행] [--json]
  node tools/운영사본.js 갱신 [--실행] [--json]
  공통: --저장소 <폴더>. 기본은 미리 보기다. 자세한 설명은 파일 머리.`;

function 인자읽기(argv) {
  const 옵션 = { 명령: '상태' };
  const 남은 = [...argv];
  if (남은[0] && !남은[0].startsWith('--')) 옵션.명령 = 남은.shift();
  if (!['상태', '만들기', '갱신'].includes(옵션.명령)) throw new 사용법오류(`모르는 명령: ${옵션.명령}`);
  while (남은.length) {
    const a = 남은.shift();
    if (a === '--실행') 옵션.실행 = true;
    else if (a === '--json') 옵션.json = true;
    else if (a === '--저장소' || a === '--경로') {
      const v = 남은.shift();
      if (!v) throw new 사용법오류(`${a} 뒤에 폴더가 없다`);
      옵션[a.slice(2)] = path.resolve(v);
    } else if (a === '-h' || a === '--help') 옵션.도움말 = true;
    else throw new 사용법오류(`모르는 인자: ${a}`);
  }
  return 옵션;
}

const 짧게 = (sha) => (sha ? String(sha).slice(0, 9) : '-');

function 글로(r) {
  const 줄 = [`[${r.결과}]${r.이유 ? ` ${r.이유}` : ''}`];
  if (r.경로) 줄.push(`운영 사본: ${r.경로}`);
  if (r.머리 || r.origin) 줄.push(`HEAD ${짧게(r.머리)} · origin ${짧게(r.origin)}${Number.isSafeInteger(r.뒤짐) ? ` · ${r.뒤짐}커밋 뒤` : ''}`);
  if (r.뺄폴더) 줄.push(`뺄 폴더: ${r.뺄폴더.join(' · ')}${r.연결 ? ` · node_modules → ${r.연결}` : ''}`);
  if (r.옮기는중) 줄.push('따라가는 중이거나 도중에 끊겼다. 끊긴 것이면 다음 갱신이 스스로 푼다(손으로 풀지 않는다)');
  if (r.마무리) 줄.push(`도중에 끊긴 따라가기를 ${짧게(r.마무리)} 판으로 맞췄다`);
  for (const p of (r.걸림 || r.바뀜 || []).slice(0, 10)) 줄.push(`  - ${p}`);
  if (r.장부) 줄.push(`남은 장부: ${r.장부.결과}${r.장부.이유 ? ` — ${r.장부.이유}` : ''}`);
  if (r.헤르메스) 줄.push(`헤르메스 감시 계약: ${r.헤르메스.결과}${r.헤르메스.이유 ? ` — ${r.헤르메스.이유}` : ''}`);
  if (r.기록) 줄.push(`마지막 갱신: ${r.기록.checkedAt} · ${r.기록.state}${r.기록.reason ? ` — ${r.기록.reason}` : ''}`);
  if (r.기록?.finishedInterruptedAt) 줄.push(`도중에 끊긴 따라가기를 스스로 푼 마지막 때: ${r.기록.finishedInterruptedAt}`);
  if (r.시안승인 && !r.시안승인.skipped) 줄.push(`시안 승인 수신: ${r.시안승인.ok ? `${(r.시안승인.처리 || []).length}건` : `실패 — ${r.시안승인.error || r.시안승인.code || ''}`}${r.시안승인.busy ? ' (다른 받기가 도는 중)' : ''}`);
  if (r.주의) 줄.push(`주의: ${r.주의}`);
  if (r.결과 === '미리 보기') 줄.push('--실행을 붙이면 한다.');
  return 줄.join('\n');
}

async function main(argv = process.argv.slice(2)) {
  let 옵션;
  try { 옵션 = 인자읽기(argv); } catch (e) {
    if (!(e instanceof 사용법오류)) throw e;
    console.error(`${e.message}\n${사용법}`);
    return 2;
  }
  if (옵션.도움말) { console.log(사용법); return 0; }
  let r;
  try {
    r = 옵션.명령 === '만들기' ? await 만들기(옵션) : 옵션.명령 === '갱신' ? await 갱신(옵션) : await 상태(옵션);
  } catch (e) {
    r = { 결과: e instanceof 멈춤 ? '멈춤' : '실패', 이유: e.이유 || e.message };
  }
  console.log(옵션.json ? JSON.stringify(r, null, 2) : 글로(r));
  return ['같음', '따라감', '만듦', '이미 있음', '있음', '미리 보기', '바쁨'].includes(r.결과) ? 0 : 1;
}

// 직접 올릴 때의 관련 시험은 예약 갱신의 20분 한도를 넘길 수 있다.
function 올리기잠그기() { return 잠그기(기본상태폴더(), '갱신.lock', 잠금한도ms, true); }

/**
 * 운영 사본에서 올릴 때의 관련 시험(git-publish-core 올리기의 관련시험돌리기). 운영 사본 잠금을 쥔 채 돌아 그동안 갱신이 모두 「바쁨」이고, 세션의 push 뒤
 * 갱신이면 그 세션의 올리기 명령도 기다린다. 그래서 시험 자리는 2분까지만 기다리고, 없으면 올리지 않고 멈춘다. 기록은 「못 올린 기록」에 남아 다음
 * 갱신이 다시 올린다. 시험 자체의 한도와 판정은 그대로다.
 * 11-13~11-26 감시 초안 「운영 사본 갱신이 멈춤」 29건 가운데 20건이 운영 사본에서 올린 커밋으로 끝난 빈틈(7~143분)이었다.
 */
function 운영시험(입력, { 시험 = require('./관련시험.js'), 기다림ms = 2 * 60_000 } = {}) {
  if (process.env.SYNK_관련시험_자리 === '끔') return 시험.돌리기(입력);
  const 수 = Number(process.env.SYNK_관련시험_자리) || 0;   // 자리 수를 읽는 법은 관련시험.js 자리설정과 같다
  const 자리 = 시험.자리잡기(path.join(찾기(입력.root).공용git, 'synk-관련시험', '자리'), { 수: 수 ? Math.max(1, Math.floor(수)) : undefined, 기다림ms });
  if (자리.번호 === null) throw new 멈춤('관련 시험 자리가 차 있다 — 파일을 보존하고 다음 회차에 다시 한다');
  try {
    const r = 시험.돌리기({ ...입력, 자리: false });
    const out = { ...r, 자리: { 번호: 자리.번호, 수: 자리.수, 기다린초: 자리.기다린초 } };
    // 펼치기는 열거되지 않는 기호 칸(희소 판정 재료)을 옮기지 않는다 — 함께 옮겨 push 재시도의 희소 재판정이 돌게 한다(12-07 GA4)
    if (시험.희소기록표 && r && r[시험.희소기록표]) Object.defineProperty(out, 시험.희소기록표, { value: r[시험.희소기록표], enumerable: false });
    return out;
  } finally { 자리.놓기(); }
}

module.exports = { 찾기, 운영사본인가, 만들기, 갱신, 밀린뒤, 상태, 헤르메스맞추기, 기록자리인가, 남은장부읽기, 남은장부적기, 잠그기, 올리기잠그기, 운영시험, 옮김표시, 먼저풀기, 상태읽기, 같은곳, 인자읽기, main, 가리킴파일, 뺄폴더, 사람몫, 헤르메스판단, 합친기록보류읽기, 임시폴더안 };

if (require.main === module) main().then((code) => { process.exitCode = code; });
