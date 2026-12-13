#!/usr/bin/env node
'use strict';
/**
 * .tmp 한 달 정리 목록 — 앱 예약 작업 synk-tmp-monthly-list(매달 1일 10:00)를 AI 없이 돌리는 판(2026-10-18).
 * 정해진 계산(14일 넘게 손대지 않은 폴더 찾기)이라 모델을 부르지 않는다(운영 원칙: 단순 확인은 AI 없는 조회·알림).
 * 결정의 정본은 docs/_ops/결정.md 「작업 방식 확정 · .tmp 운영」(10-17). 영구 삭제는 어떤 경우에도 하지 않는다.
 *
 * 10-21부터 앱 예약 작업이 이 도구로 목록을 만들고 옮긴다 — 예약은 보여 드리고 승인받는 대화만 맡는다.
 * 쓰는 법은 바로 아래 「쓰는법」이다(`--help`·`-h`로 찍힌다). 모르는 인자는 훑기 전에 쓰는 법을 찍고 2로 끝난다 —
 * 10-30 `--help`가 매달 예약과 같은 기본 길(기록 파일 → 텔레그램 보내기)로 흘러 전체 훑기가 시작된 뒤로(11-07).
 *
 * 후보: ① 14일 넘게 손대지 않은 폴더 ② 릴리스·후보 사본(이름에 -release·-candidate)은 갈래마다 새 판 둘만 남기고 옛 판은
 * 날짜와 상관없이(10-21 유호님 확정). 둘 다 최근·남는 폴더가 경로로 끌어 쓰면 빼고, 이름이 보존으로 시작하거나 _보존.txt가 있거나 .tmp 맨 위
 * _정리제외.txt에 이름이 있으면 뺀다(뒤의 둘은 그 폴더가 가리키는 옛 폴더도 남는다 — 10-29 회사 릴리스 계보). 그 파일의
 * 「#! 실측 계보 시작」~「#! 실측 계보 끝」 사이 이름은 남기되 그 폴더 안의 경로 언급은 따라가지 않는다 — 회사 릴리스 재무장이
 * 실제로 읽는 폴더를 tools/company-release/lineage.cjs로 잰 닫힌 목록이라, 기록 json의 출처 언급까지 따라가면 쓰지 않는
 * 후보 작업 폴더 수십 GB가 끝없이 남는다(10-30).
 * 참조는 상한 없이 끝까지 훑는다 — 상한을 주어 잘리면 목록을 비운다(10-30: 기본 상한 6만 파일이 .tmp 29만 파일의 2할만 봐서
 * 쓰는 계보가 후보로 샜다).
 * 마지막 수정이 노트북 이사 복사 날(10-15~17)인 폴더는 따로 묶어 이름 속 날짜와 같이 보인다.
 * 모음 폴더(.tmp/검수)는 통째로 남기고, 안의 묶음을 하나씩 잰다 — 기준 안의 묶음과 그 다시 검수 사슬의 앞 고리만 언급을 따라간다(11-07,
 * 아래 「모음뿌리」). 저장소의 추적 코드가 `.tmp/<이름>`으로 쓰는 폴더도 남기고 그 언급을 따라간다(11-07, 아래 「저장소참조」) — 다만 _정리제외.txt의
 * 「#! 저장소 언급 놓음」 절에 적은 이름은 저장소 파일의 언급만으로는 붙잡지 않는다(11-16, 아래 「제외읽기」). `.git` 안에서는 커밋 흔적의 시각만 마지막 수정으로 센다(11-16, 「훑기」).
 * 회사 가벼운 배포가 판마다 더하는 「# 가벼운 배포 판 N 부모 기록」 줄은 가장 새 두 판만 남김으로 읽고, 그보다 옛 판의 폴더는 배포 사슬(판 폴더 · 판 기록)의
 * 언급만으로는 붙잡지 않는다. 사슬 밖 작업 폴더나 저장소 코드가 가리키면 그대로 남긴다(12-13, 「제외읽기」).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const 쓰는법 = [
  '쓰는 법 — node tools/tmp정리목록.js [선택지]',
  '  (선택지 없음)                 목록을 만들어 output/크레딧작업/tmp정리목록/<날짜>.md 에 남기고 텔레그램으로 보낸다',
  '  --보내지않기                  보내지 않고 화면에 보인다(기록 파일은 남긴다). 후보가 30개 넘으면 묶어서',
  '  --보내지않기 --자세히         묶지 않고 하나씩',
  '  --json                        목록을 JSON으로 찍기만 한다(예약 작업이 읽는다)',
  '  --옮기기 a,b,c                유호님이 승인한 폴더만 C:\\Users\\q1212\\SYNK_정리대기\\<오늘>\\ 로 옮긴다',
  '  --옮기기 --묶음 릴리스옛판|이사복사|14일|전부   승인한 묶음을 통째로 옮긴다(여럿이면 쉼표)',
  '  --일수 N                      위에 붙여 「N일 넘게 손대지 않은」 기준으로 본다(기본 14 — 공간 정리 때 3)',
  '  --help, -h                    이 쓰는 법만 찍는다',
  '영구 삭제는 하지 않는다. 모르는 인자를 주면 아무것도 하지 않고 이 쓰는 법을 찍고 2로 끝난다.',
].join('\n');

const 저장소 = path.resolve(__dirname, '..');
const 기본 = {
  임시: path.join(저장소, '.tmp'),
  대기: path.join(os.homedir(), 'SYNK_정리대기'),
  기기: '83F5',
  일수: 14,
  남길판: 2, // 릴리스·후보 사본 갈래마다 남기는 새 판 수(10-21)
  // 10-15~17 노트북 이사 때 복사돼 마지막 수정 시각이 이 날짜로 바뀐 폴더가 많다 — 실제로는 더 오래된 것이라 따로 묶어 보인다.
  이사날: ['2026-10-15', '2026-10-16', '2026-10-17'],
  // 모음 폴더 — 묶음이 저마다 생기고 끝나는 .tmp 맨 위 폴더(아래 「모음뿌리」). 더하기 전에 그 묶음의 언급 경로를 누가 다시 여는지 먼저 본다.
  모음: ['검수'],
};

function 기기모델() {
  const r = spawnSync('powershell', ['-NoProfile', '-Command', '(Get-CimInstance Win32_ComputerSystem).Model'], { encoding: 'utf8', windowsHide: true });
  return String(r.stdout || '').trim();
}

/**
 * 링크(junction·심볼릭)는 따라 들어가지 않고, 가장 늦은 수정 시각·크기·파일 수를 모은다.
 * 훑는 사이 폴더가 사라졌으면 { 없음: true } — 세션 여럿이 쓰는 .tmp를 날마다 사람 없이 훑게 되면서(11-10 자동 정리) 예외로 통째 멈추지 않게 했다.
 * `.git` 폴더 안에서는 커밋 · 가지 이동이 남기는 파일(HEAD · ORIG_HEAD · MERGE_HEAD · COMMIT_EDITMSG · packed-refs · refs/ · logs/ 아래)의 시각만
 * 「마지막 수정」에 넣는다(크기 · 파일 수에는 모두 넣는다). 안쪽 저장소에서 `git status` 같은 읽기 명령만 돌려도 git이 `.git` 안에 잠금 파일을
 * 만들었다 지워 `.git` 폴더 시각이 바뀐다 — 11-15 17:37에 누가 `backend-release-recovery-20261027` 안 저장소 셋에서 git을 돌려 10-27 폴더가
 * 「최근 작업」이 되고, 그 언급을 따라 옛 폴더 13곳 3GB가 7일 더 남을 뻔했다(11-16). 오늘 커밋하면 refs · logs가 바뀌어 최근으로 남는다(GPT GA1).
 */
const git활동파일 = /^(?:HEAD|ORIG_HEAD|MERGE_HEAD|CHERRY_PICK_HEAD|REVERT_HEAD|COMMIT_EDITMSG|packed-refs|(?:refs|logs)\/.+)$/;
function 경로소실(e) {
  return e.code === 'ENOENT' || e.code === 'ENOTDIR';
}

function 참조실패(p, e, 회차) {
  if (!회차) return;
  if (경로소실(e)) 회차.사라진참조.add(p);
  else 회차.보호미확인 = true;
}

function 훑기(폴더, 누락확인 = false) {
  let 최신, 크기 = 0, 파일 = 0, 참조미확인 = false;
  const 읽기실패 = (e) => { if (누락확인 === true && !경로소실(e)) 참조미확인 = true; };
  try { 최신 = fs.lstatSync(폴더).mtimeMs; } catch (e) {
    읽기실패(e);
    return { 최신: 0, 크기: 0, 파일: 0, 없음: true, ...(참조미확인 ? { 참조미확인 } : {}) };
  }
  const 쌓기 = [[폴더, null]];   // [폴더, 들어 있는 .git 폴더(없으면 null)]
  while (쌓기.length) {
    const [지금, git뿌리] = 쌓기.pop();
    let 항목;
    try { 항목 = fs.readdirSync(지금, { withFileTypes: true }); } catch (e) { 읽기실패(e); continue; }
    for (const e of 항목) {
      const p = path.join(지금, e.name);
      let st;
      try { st = fs.lstatSync(p); } catch (e) { 읽기실패(e); continue; }
      const 이번git = git뿌리 || (e.name === '.git' && st.isDirectory() ? p : null);
      const 셈 = !이번git || (!st.isDirectory() && git활동파일.test(path.relative(이번git, p).split(path.sep).join('/')));
      if (셈 && st.mtimeMs > 최신) 최신 = st.mtimeMs;
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) 쌓기.push([p, 이번git]);
      else { 파일++; 크기 += st.size; }
    }
  }
  return { 최신, 크기, 파일, ...(참조미확인 ? { 참조미확인 } : {}) };
}

function 경로상태(p) {
  try {
    return fs.lstatSync(p, { bigint: true });
  } catch (e) {
    // null은 실폴더가 없는 것으로 확인한 경우다. 권한·공유 오류 등은 미확인으로 남긴다.
    if (경로소실(e)) return null;
    return undefined;
  }
}

function 실제폴더(p) {
  const st = 경로상태(p);
  return st && !st.isDirectory() ? null : st;
}

function 같은폴더(앞, 뒤) {
  return 앞 && 뒤 && 앞.dev === 뒤.dev && 앞.ino === 뒤.ino;
}

// 설정에서 명시한 .tmp만 정션일 수 있다. 링크 자체와 도착 폴더를 각각 식별한다.
function 임시루트상태(p) {
  const 자체 = 경로상태(p);
  if (!자체) return 자체;
  if (자체.isDirectory()) return { 자체 };
  if (!자체.isSymbolicLink()) return undefined;
  try {
    const 실경로 = fs.realpathSync.native(p);
    const 대상 = fs.statSync(p, { bigint: true });
    if (대상.isDirectory()) return { 자체, 실경로, 대상 };
  } catch { /* 끊겼거나 대상을 확인할 수 없는 정션 */ }
  return undefined;
}

function 같은임시루트(앞, 뒤) {
  if (앞 === null && 뒤 === null) return true;
  if (!앞 || !뒤 || !같은폴더(앞.자체, 뒤.자체) || 앞.실경로 !== 뒤.실경로) return false;
  return !앞.대상 || 같은폴더(앞.대상, 뒤.대상);
}

const 폴더번호없음 = '파일시스템이 폴더 번호를 제공하지 않아 선별한 폴더와 같은지 확인할 수 없다';
function 임시루트번호이유(상태) {
  return 상태?.자체.ino === 0n || 상태?.대상?.ino === 0n ? 폴더번호없음 : null;
}

// 표식은 존재 여부만 보호 근거다. 파일의 크기나 수정 시각은 판정을 바꾸지 않는다.
function 보호조회(p, 회차) {
  let st;
  try { st = fs.statSync(p, { bigint: true, throwIfNoEntry: false }); }
  catch (e) { if (!경로소실(e)) 회차.보호미확인 = true; }
  const 값 = Boolean(st);
  if (!회차.보호자료.has(p)) 회차.보호자료.set(p, 값);
  else if (회차.보호자료.get(p) !== 값) 회차.보호미확인 = true;
  return st;
}

function 파일판(st) {
  return st && [st.dev, st.ino, st.size, st.mtimeNs, st.ctimeNs].join('/');
}

function 검수앞(기록, 회차) {
  const st = 보호조회(기록, 회차);
  if (!st) return null;
  const 상태 = 파일판(st);
  const 처음 = 회차.앞고리.get(기록);
  if (처음?.상태 === 상태) return 처음.앞;
  let 앞 = null;
  try {
    const 원래 = JSON.parse(fs.readFileSync(기록, 'utf8').replace(/^\uFEFF/, '')).앞;
    if (원래) 앞 = { 이름: 원래.이름, 폴더: 원래.폴더 };
  } catch { 회차.보호미확인 = true; }
  if (!처음) 회차.앞고리.set(기록, { 상태, 앞 });
  else if (JSON.stringify(처음.앞) !== JSON.stringify(앞)) 회차.보호미확인 = true;
  return 앞;
}

// 예약에서 실제로 재는 폴더가 충분할 때만 Go를 한 번 부른다. 실패하면 같은 순서로 전부 다시 잰다.
function 묶음집계(경로들, 구간, 옵션, 회차) {
  // 명시한 루트가 junction이면 단건 훑기는 들어간다. 목록에서는 실제 폴더만 넘기고,
  // 기다리는 동안 링크·파일·다른 폴더로 교체된 자리는 정리 후보로 쓰지 않는다.
  const 앞 = 경로들.map(실제폴더);
  for (const p of 경로들) 회차.본폴더.add(p);
  const 대상 = 경로들.filter((_, i) => 앞[i]);
  let 결과 = null, 방식 = 'node';
  if (옵션.집계 === 'auto' && 대상.length >= 128 && !회차.루트정션) {
    방식 = 'node-fallback';
    // 파일 번호를 주지 않는 볼륨은 Go 결과를 경로에 다시 연결할 수 없어 기존 Node로 읽는다.
    if (!앞.some((st) => st?.ino === 0n)) {
      try {
        결과 = (옵션.묶음훑기 || require('./tmp-scan-go/batch.cjs').scanBatch)(대상, 앞.filter(Boolean));
      } catch { /* 도우미를 못 열거나 실행하지 못하면 Node로 읽는다 */ }
    }
    if (결과) 방식 = 'go';
  }
  if (!결과) 결과 = 대상.map((p) => 훑기(p, Boolean(옵션.집계 || 옵션.목록보호확인등록)));
  옵션.집계기록?.({ 구간, 폴더수: 대상.length, 방식 });
  let 자리 = 0;
  return 경로들.map((p, i) => {
    const 잰 = 앞[i] ? 결과[자리++] : null;
    const 뒤 = 경로상태(p);
    // 이 구간에는 열거할 때 실폴더였던 이름만 들어온다. 최종 검사까지 소실 이력을 남긴다.
    if (뒤 === null) 회차.사라짐.add(p);
    const 확인 = 잰 && !잰.없음 && 뒤?.isDirectory() && 같은폴더(앞[i], 뒤);
    회차.마지막.set(p, 확인 ? 뒤 : null);
    if (확인) {
      if (방식 === 'go') 회차.Go확정?.add(p);
      return 잰;
    }
    // 끝에 실제 폴더가 있으면 이 안의 참조를 놓쳤을 수 있다. 임시·검수에서는 회차 전체를 멈춘다.
    return { 최신: 0, 크기: 0, 파일: 0, 없음: true, 참조미확인: 뒤 !== null };
  });
}

function git정보(폴더) {
  if (!fs.existsSync(path.join(폴더, '.git'))) return null;
  const 실행 = (args) => spawnSync('git', ['--no-optional-locks', '-C', 폴더, ...args], { encoding: 'utf8', windowsHide: true });
  const 상태 = 실행(['status', '--porcelain']);
  const 안올림 = 실행(['rev-list', '--count', 'HEAD', '--not', '--remotes']);
  return {
    미커밋: 상태.status === 0 ? String(상태.stdout).split(/\r?\n/).filter(Boolean).length : null,
    안올린커밋: 안올림.status === 0 ? Number(String(안올림.stdout).trim()) : null,
  };
}

// 코드와 설정·기록 json만 본다. 문서·로그·소스 사본은 경로를 적어도 도구를 깨뜨리지 않고, 읽기만 오래 걸린다.
// 회사 릴리스 기록 json은 수십~수백 KB라 1MiB까지 보다가(10-29 — 64KB로 자르다 76KB 기록의 경로를 놓쳤다), 10-30 실측에서
// 512KB·1MiB 제한이 1,655개를 건너뛰어 32MiB로 올렸다. 그보다 큰 것(내장 꾸러미 .py 등 5개)은 건너뛰고 큰파일로 센다.
const 최대크기 = 32 * 1024 * 1024;
const 참조확장자 = new Set(['.cjs', '.mjs', '.js', '.py', '.ps1', '.sh', '.json']);
const 건너뛸폴더 = new Set(['node_modules', '.git', 'isolated-source', 'candidate', 'candidates', 'source', 'sources', 'snapshot', 'snapshots',
  'dist', 'build', 'out', 'payload', 'images', 'frames', 'media', 'renders', '__pycache__']);
// `../../옛폴더/…`·`.tmp/옛폴더/…`처럼 다른 .tmp 폴더를 가리키는 경로. 점으로 시작하는 이름(`..`)은 폴더 이름이 아니다.
// json 안의 Windows 경로는 역슬래시가 겹으로 적혀(`.tmp\\옛폴더\\…`) 구분자를 하나 이상으로 본다(10-29 회사 사슬 38이 놓친 꼴).
const 참조식 = /(?:(?:\.\.[\\/]+)+|\.tmp[\\/]+)([^.\\/'"`\s)\]][^\\/'"`\s)\]]*)/g;
// path.join(작업, '..', '옛폴더')처럼 따옴표 낱말로 잇는 앞 판(10-29).
const 이어붙인참조식 = /(['"`])\.\.\1\s*,\s*(['"`])([^.\\/'"`\s][^\\/'"`\s]*)\2/g;
// 저장소 코드가 쓰는 .tmp 폴더 — `.tmp/이름`·`.tmp\\이름` 꼴과 path.join(뿌리, '.tmp', …)처럼 따옴표 낱말로 잇는 꼴(11-07).
// 잇는 꼴은 같은 호출 안 `'.tmp',` 뒤의 따옴표 낱말을 모두 보고 그 첫 경로 조각을 이름으로 본다 —
// `path.join(REPO, '.tmp', DAILY ? 'daily-argon' : 'weekly-scan', 날)` · `path.join(뿌리, '.tmp', 'tool-cache/index.json')`(GPT 11-07).
// 파이썬 pathlib의 `/` 꼴도 같다 — `Path.cwd() / '.tmp' / '허깅페이스' / 날`, `Path(".tmp") / "x"`(11-08, tools/허깅페이스.py를 놓쳤다).
const 저장소참조식 = /\.tmp[\\/]+([^.\\/'"`\s)\]][^\\/'"`\s)\]]*)/g;
const 저장소이음식 = /(['"`])\.tmp\1\)?\s*[,/]([^)\n]{0,200})/g;
const 따옴표낱말 = /(['"`])([^'"`\n]*)\1/g;
const 이름꼴 = /^[^.\s$'"`][^\s'"`]*$/;

/**
 * 저장소의 추적 코드 · 설정 파일(git ls-files, 참조확장자, 건너뛸폴더 빼고)이 `.tmp/<이름>`으로 쓰는 후보를 모은다(이름 → 파일들).
 * 11-07: 옛 검수 묶음의 `내용/`이 저장소 코드 사본을 담고 있어, `.tmp/검수`를 통째로 따라갈 때는 그 사본이 도구 · 시험 · 체험 qa가
 * 쓰는 폴더(`.tmp/오마주` · `.tmp/낯선이시험` · `experiences/<체험>/qa`의 굽기 폴더 · 시험의 `.tmp/drama-scene-design`)를 대신 붙잡았다.
 * 묶음마다 재게 되면서 그 대리가 빠져 저장소 코드를 직접 본다(전에도 사흘 기준 10곳이 이렇게 샜다).
 * 저장소가 아니면(.git 없음 — 시험의 임시 폴더) 보지 않고, 저장소인데 목록을 못 얻으면 잘림으로 알린다(부르는 쪽이 목록을 비운다).
 */
function 저장소참조(저장소, 이름들, 회차) {
  const 찾은 = new Map(), 큰파일 = [];
  if (!fs.existsSync(path.join(저장소, '.git'))) return { 찾은, 큰파일, 본파일: null, 잘림: false };
  const r = spawnSync('git', ['--no-optional-locks', '-C', 저장소, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true });
  if (r.status !== 0) return { 찾은, 큰파일, 본파일: null, 잘림: true };
  let 본파일 = 0;
  for (const f of String(r.stdout).split('\0')) {
    if (!f || !참조확장자.has(path.extname(f).toLowerCase()) || f.split('/').some((s) => 건너뛸폴더.has(s))) continue;
    const p = path.join(저장소, f);
    let 글;
    try {
      const st = fs.statSync(p);
      if (st.size > 최대크기) { 큰파일.push(p); continue; }
      글 = fs.readFileSync(p, 'utf8');
    } catch (e) { 참조실패(p, e, 회차); continue; }   // sparse로 뺀 파일은 없다
    본파일++;
    if (!글.includes('.tmp')) continue;
    const 이은낱말 = [...글.matchAll(저장소이음식)].flatMap((m) => [...m[2].matchAll(따옴표낱말)].map((w) => w[2].split(/[\\/]+/)[0]))
      .filter((x) => 이름꼴.test(x));
    for (const 이름 of [...[...글.matchAll(저장소참조식)].map((m) => m[1]), ...이은낱말]) {
      if (!이름들.has(이름)) continue;
      if (!찾은.has(이름)) 찾은.set(이름, new Set());
      찾은.get(이름).add(f);
    }
  }
  return { 찾은, 큰파일, 본파일, 잘림: false };
}

// .tmp 맨 위의 이 파일에 적은 폴더(줄마다 이름 하나, # 뒤는 설명)는 _보존.txt처럼 남기고, 그 폴더가 가리키는 옛 폴더도 남긴다.
// 10-29 공간 정리가 회사 릴리스 계보를 옮겨 사슬 38 생성기가 MODULE_NOT_FOUND로 멈춘 뒤, 그 세션이 되돌린 폴더를 적었다.
// 「#! 실측 계보 시작」~「#! 실측 계보 끝」 사이 이름(닫힘)은 남기되 참조 따라가기의 뿌리로 쓰지 않는다. 같은 이름이 그 밖에도
// 적혀 있으면 따라가는 쪽이 이긴다. 옛 판 도구는 「#!」 줄을 설명으로 읽어 그 이름을 그냥 남기므로(따라가기 포함) 안전한 쪽이다.
// 「#! 저장소 언급 놓음 시작」~「#! 저장소 언급 놓음 끝」 사이 이름(놓음)은 남기지 않는다 — 저장소 추적 파일이 그 이름을 적었어도(아래 「저장소참조」)
// 그것만으로는 붙잡지 않는다. 검수 증거 json처럼 이름만 적은 기록이나, 끝난 편의 일회성 qa 스크립트가 적은 작업 폴더를 세션이 가려 적는다(11-16).
// 최근 작업 · 남는 폴더 · 살아 있는 문서가 가리키면 그대로 남는다. 같은 이름이 절 밖(남김 · 닫힘)에도 있으면 남기는 쪽이 이긴다.
// 옛 판 도구는 이 절의 이름을 평범한 줄로 읽어 남기므로(따라가기 포함) 이것도 안전한 쪽이다.
// 놓음 절은 「… 놓음 끝」 표식을 만나야 닫힌다. 그 표식 없이 파일이 끝나거나 다른 절 표식이 먼저 오면 그 절의 이름은 놓지 않고 평범한 줄처럼
// 남긴다 — 끝 줄을 빠뜨린 편집이 그 뒤 남김 줄까지 놓아 버리지 않게(남기는 쪽으로 틀린다, GPT GA2).
// 회사 서버 가벼운 배포(.tmp/company-release-light/올리기.cjs)는 판마다 「<판 폴더>  # 가벼운 배포 판 N 부모 기록(다음 판이 읽는다)」 줄을
// 더하고 빼지 않는다. 다음 판은 부모 한 판만 얕게 읽으므로, 이 꼴 줄 가운데 가장 새 판 M과 그 앞 판 M-1의 줄만 남김으로 읽는다(12-13 C: 공간).
// 그보다 옛 판 N의 줄은 남기지 않고, 그 줄 이름 앞의 「<앞말>N-」로 시작하는 폴더(그 판의 판 폴더 · carry 폴더)는 배포 사슬의 언급만으로는
// 붙잡지 않는다(지난판앞말) — 새 판이 앞 판을, 판 기록(runs · queue/done)이 모든 옛 판을 적어 줄만 걷어서는 하나도 풀리지 않았다.
// 사슬은 「<앞말>숫자-」 꼴 폴더(가벼운앞말)와 판 기록 폴더(가벼운판기록폴더)다. 그 밖의 최근 작업 · 남긴 폴더 · 저장소 코드가 가리키면 남긴다(12-13 GPT GA9).
// 같은 이름이 보통 줄 · 닫힘 절에 있거나 _보존.txt · 살아 있는 문서 · 최근 작업이면 그대로 남는다.
// 판 번호가 이름에 「N-」로 없으면 남기는 쪽으로 읽는다. 옛 판 도구와 tmp미디어보내기.py는 이 줄을 평범한 줄로 읽어 남기므로 안전한 쪽이다.
const 가벼운판표 = /#\s*가벼운 배포 판 (\d+) 부모 기록/;
// 가벼운 배포 도구가 판마다 모든 판 이름을 적는 기록 폴더 — 이 안의 언급은 지난 판을 붙잡지 않는다
const 가벼운판기록폴더 = new Set(['company-release-light', 'company-release-queue']);
const 제외파일 = '_정리제외.txt';
function 제외읽기(임시) {
  const 이름들 = new Set(), 닫힘 = new Set(), 따라감 = new Set(), 놓음 = new Set(), 지난판앞말 = new Set(), 가벼운앞말 = new Set();
  let 글;
  try { 글 = fs.readFileSync(path.join(임시, 제외파일), 'utf8'); } catch (e) { return { 이름들, 닫힘, 놓음, 지난판앞말, 가벼운앞말, 미확인: !경로소실(e) }; }
  let 절 = null, 미결 = [];
  const 가벼운 = [];
  const 남기기 = () => { for (const 이름 of 미결) { 이름들.add(이름); 따라감.add(이름); } 미결 = []; };
  for (const 줄 of 글.split(/\r?\n/)) {
    const 닫힘시작 = /^#!\s*실측 계보 시작/.test(줄), 닫힘끝 = /^#!\s*실측 계보 끝/.test(줄);
    const 놓음시작 = /^#!\s*저장소 언급 놓음 시작/.test(줄), 놓음끝 = /^#!\s*저장소 언급 놓음 끝/.test(줄);
    if (절 === '놓음' && (닫힘시작 || 닫힘끝 || 놓음시작)) 남기기();   // 끝 표식 없이 다른 절이 왔다
    if (닫힘시작) { 절 = '닫힘'; continue; }
    if (놓음시작) { 절 = '놓음'; continue; }
    if (놓음끝) { if (절 === '놓음') { for (const 이름 of 미결) 놓음.add(이름); 미결 = []; } 절 = null; continue; }
    if (닫힘끝) { 절 = null; continue; }
    const 이름 = 줄.replace(/#.*/, '').trim();
    if (!이름) continue;
    if (절 === '놓음') { 미결.push(이름); continue; }
    const 판표 = 절 === null && 가벼운판표.exec(줄);
    if (판표) { 가벼운.push({ 이름, 판: Number(판표[1]) }); continue; }
    이름들.add(이름);
    (절 === '닫힘' ? 닫힘 : 따라감).add(이름);
  }
  남기기();   // 파일 끝까지 놓음 끝 표식이 없었다
  const 새판 = 가벼운.reduce((m, x) => Math.max(m, x.판), -Infinity);
  for (const { 이름, 판 } of 가벼운) {
    const 앞말 = new RegExp(`^(.*\\D)${판}-`).exec(이름);
    if (앞말) 가벼운앞말.add(앞말[1]);
    if (앞말 && 판 < 새판 - 1) { 지난판앞말.add(`${앞말[1]}${판}-`); continue; }
    이름들.add(이름); 따라감.add(이름);
  }
  for (const 이름 of 따라감) 닫힘.delete(이름);
  for (const 이름 of 이름들) 놓음.delete(이름);
  return { 이름들, 닫힘, 놓음, 지난판앞말, 가벼운앞말 };
}

/** 지난 가벼운 배포 판의 폴더인가(위 제외읽기) — 배포 사슬의 언급만으로는 붙잡지 않는다. */
const 지난판인가 = (제외, 이름) => [...(제외.지난판앞말 || [])].some((앞) => 이름.startsWith(앞));
/** 가벼운 배포 사슬의 폴더인가 — 판 폴더 · carry(「<앞말>숫자-」)와 판 기록 폴더. 볼곳 이름은 모음 아래 경로일 수 있어 첫 조각으로 본다 */
function 사슬폴더인가(제외, 볼곳) {
  const 이름 = String(볼곳).split(/[\\/]/)[0];
  if (가벼운판기록폴더.has(이름)) return true;
  return [...(제외.가벼운앞말 || [])].some((앞) => 이름.startsWith(앞) && /^\d+-/.test(이름.slice(앞.length)));
}

/**
 * 주어진 폴더들의 코드·설정 파일에서 다른 .tmp 폴더를 가리키는 경로를 모은다(이름 → 가리킨 폴더들).
 * 10-19: 회사 서버 릴리스 도구가 10-11~14 폴더(서버 접속 고정 정보·도우미)를 경로로 끌어 써서,
 * 날짜만 보고 옮기면 최근 작업이 깨진다. 읽기만 한다. 기본은 상한 없이 끝까지 훑고(10-30 실측 .tmp 29만 파일 82초),
 * 상한을 주어 덜 훑었으면 결과에 잘림=true를 단다 — 놓친 참조로 쓰는 폴더가 후보가 되지 않게 부르는 쪽이 목록을 비운다.
 */
function 참조모으기(임시, 폴더들, 이름들, 상한 = { 폴더당: Infinity, 전체: Infinity }, 회차) {
  const 찾은 = new Map();
  let 전체 = 0, 잘림 = false;
  const 큰파일 = [];
  for (const 폴더 of 폴더들) {
    const 쌓기 = [path.resolve(임시, 폴더)];   // 모음 밖 사슬 고리는 `../…`나 다른 드라이브 경로로 온다
    let 본파일 = 0;
    while (쌓기.length && 본파일 < 상한.폴더당 && 전체 < 상한.전체) {
      const 지금 = 쌓기.pop();
      let 항목;
      try { 항목 = fs.readdirSync(지금, { withFileTypes: true }); } catch (e) {
        참조실패(지금, e, 회차);
        continue;
      }
      for (const e of 항목) {
        if (e.isSymbolicLink()) continue;
        const p = path.join(지금, e.name);
        if (e.isDirectory()) { if (!건너뛸폴더.has(e.name)) 쌓기.push(p); continue; }
        if (!참조확장자.has(path.extname(e.name).toLowerCase())) continue;
        let 글;
        try {
          const st = fs.statSync(p);
          if (st.size > 최대크기) { 큰파일.push(p); continue; }
          글 = fs.readFileSync(p, 'utf8');
        } catch (e) {
          참조실패(p, e, 회차);
          continue;
        }
        본파일++; 전체++;
        if (!글.includes('..') && !글.includes('.tmp')) continue;
        for (const 이름 of [...[...글.matchAll(참조식)].map((m) => m[1]), ...[...글.matchAll(이어붙인참조식)].map((m) => m[3])]) {
          if (이름 === 폴더 || !이름들.has(이름)) continue;
          if (!찾은.has(이름)) 찾은.set(이름, new Set());
          찾은.get(이름).add(폴더);
        }
      }
    }
    if (쌓기.length) 잘림 = true;
  }
  찾은.잘림 = 잘림;
  찾은.큰파일 = 큰파일;
  return 찾은;
}

/**
 * 모음 폴더 안의 묶음을 하나씩 재어, 언급을 따라갈 묶음(뿌리)을 고른다. 뿌리 이름은 임시 기준 상대 경로(`검수/<묶음>`)다.
 * 11-07: .tmp/검수(검수 묶음 1,425개)를 폴더 하나로 재면 묶음 하나만 새로워도 늘 「최근」이라, 몇 주 지난 묶음의 언급까지
 * 모두 뿌리가 됐다 — 회사 릴리스 옛 고리 38곳 4.59GiB를 붙잡은 주된 뿌리(옛 묶음의 검수 자료 · 내용 사본에 적힌 경로).
 * 묶음이 가리킨 .tmp 경로를 다시 여는 것은 검수확인(배포 관문 deploy-security-check --검수 · 공개.js --검수)과
 * 검수묶음.mjs 다시 --앞뿐이다. 둘 다 끝 고리에서 묶음.json의 「앞」을 따라 처음 검수까지 가며, 고리마다 설정의 배포후보
 * (후보.json과 그 파일 해시) · 사용자지정 권한 파일을 다시 읽는다 — 그래서 뿌리는 기준 안의 묶음 · _보존.txt 묶음과 그 사슬의
 * 앞 고리 전부다. 기준 밖 묶음은 남기되(모음 폴더는 후보가 아니다) 언급은 따라가지 않는다 — 그 묶음으로 다시 배포하거나
 * 다시를 이으려다 후보 폴더가 옮겨졌으면 관문이 「후보.json 없음」으로 멈추고, 정리 대기에서 되돌리면 된다.
 */
function 모음뿌리(임시, 모음, 기준, 지킬, 옵션, 회차) {
  const 방 = path.join(임시, 모음);
  const 최신 = new Map(), 잰것 = [];
  let 항목 = [], 열거미확인 = false;
  try { 항목 = fs.readdirSync(방, { withFileTypes: true }); } catch (e) { 열거미확인 = !경로소실(e); }
  const 폴더들 = [];
  for (const e of 항목) {
    if (e.isDirectory()) {
      폴더들.push(e);
      보호조회(path.join(방, e.name, '_보존.txt'), 회차);
    }
    else 회차.마지막.set(path.join(방, e.name), null);
  }
  const 집계 = 묶음집계(폴더들.map((e) => path.join(방, e.name)), `모음/${모음}`, 옵션, 회차);
  for (const [i, e] of 폴더들.entries()) {
    const 잰 = 집계[i];
    if (잰.없음) continue;
    최신.set(e.name, 잰.최신);
    잰것.push({ 이름: `${모음}/${e.name}`, 바이트: 잰.크기, 파일: 잰.파일, 마지막ms: 잰.최신 });   // 쌓인 양 재기 · 옛 묶음 고르기(tools/tmp자동정리.js)가 묶음마다 본다
  }
  const 최근 = [...최신].filter(([, t]) => t >= 기준).map(([이름]) => 이름);
  // 지킬(`<모음>/<묶음>` 이름) — 부르는 쪽이 남기라고 한 묶음(자동 정리: 살아 있는 문서가 가리키는 묶음)은 _보존.txt처럼 사슬의 뿌리가 된다.
  const 보존 = [...최신.keys()].filter((이름) => !최근.includes(이름) && (보호조회(path.join(방, 이름, '_보존.txt'), 회차) || 지킬.has(`${모음}/${이름}`)));
  const 키 = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
  // 앞 고리는 검수묶음.mjs 앞폴더()처럼 적힌 폴더(묶음.json이 있으면 — 모음 밖 · .tmp 밖이어도)를 열고, 이 모음에 같은 이름이
  // 있으면 그것도 따른다 — 도구는 둘 가운데 하나만 열지만 넓게 남기는 쪽으로 둘 다(11-07 GPT GA1: 모음 밖 고리에서 사슬이 끊겼다).
  const 앞폴더들 = (앞) => [
    ...(typeof 앞?.폴더 === 'string' && path.isAbsolute(앞.폴더) && 보호조회(path.join(앞.폴더, '묶음.json'), 회차) ? [앞.폴더] : []),
    ...(typeof 앞?.이름 === 'string' && 최신.has(앞.이름) ? [path.join(방, 앞.이름)] : []),
  ];
  const 시작 = [...최근, ...보존].map((이름) => path.join(방, 이름));
  const 본 = new Set(시작.map(키)), 고리 = [], 볼 = [...시작];
  while (볼.length) {
    const 폴더 = 볼.pop();
    if (!회차.마지막.has(폴더)) 회차.마지막.set(폴더, 실제폴더(폴더));
    const 기록 = path.join(폴더, '묶음.json');
    const 앞 = 검수앞(기록, 회차);
    for (const p of 앞폴더들(앞)) if (!본.has(키(p))) { 본.add(키(p)); 고리.push(p); 볼.push(p); }
  }
  // 뿌리는 임시 기준 상대 경로 — 모음 안은 `검수/<묶음>`, 모음 밖 고리는 `<맨 위 폴더>/…`나 `../…`(참조모으기가 임시에서 푼다)
  const 상대 = (p) => path.relative(임시, p).split(path.sep).join('/');
  return { 묶음: 최신.size, 최근: 최근.length, 보존: 보존.length, 앞고리: 고리.length, 뿌리: [...시작, ...고리].map(상대).sort(), 잰것,
    참조미확인: 열거미확인 || 집계.some((잰) => 잰.참조미확인) };
}

/* 릴리스·후보 사본의 갈래(10-21) — 「<갈래>-release…」·「<갈래>-candidate…」 이름 앞부분. 판은 이름 속 날짜와 -vN으로 가른다. */
function 갈래(이름) {
  const m = 이름.match(/^(.+?)[-_](release|candidate)(?=$|[-_.])/i);
  return m ? m[1].toLowerCase() : null;
}
function 이름날짜(이름) {
  const m = 이름.match(/(20\d{2})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}
function 판번호(이름) {
  const m = 이름.match(/[-_]v(\d+)(?=$|[-_.])/i);
  return m ? Number(m[1]) : 1;
}
/** 묶어 보일 때 쓰는 이름 앞말(첫 낱말). */
function 앞말(이름) { return 이름.split(/[-_]/)[0].toLowerCase() || 이름; }
function 지역날짜(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const 새판먼저 = (a, b) => (이름날짜(b.이름) || 지역날짜(b.잰것.최신)).localeCompare(이름날짜(a.이름) || 지역날짜(a.잰것.최신))
  || 판번호(b.이름) - 판번호(a.이름) || b.잰것.최신 - a.잰것.최신 || b.이름.localeCompare(a.이름);

function 목록만들기(옵션 = {}) {
  const { 임시, 대기, 일수, 남길판, 이사날, 모음 } = { ...기본, ...옵션 };
  const 지금 = 옵션.지금 || Date.now();
  const 기준 = 지금 - 일수 * 24 * 60 * 60 * 1000;
  let 후보 = [];
  const 최근 = [], 모음들 = [];
  let 오래된파일 = 0, 오래된파일크기 = 0;
  const 폴더들 = [];
  // 옵션.재기 — 후보가 아닌 폴더까지 모든 맨 위 폴더의 크기 · 마지막 시각을 「잰폴더」로 돌려준다(쌓인 양 재기, tools/tmp자동정리.js).
  // 남기는 폴더(보존 · _보존.txt · _정리제외.txt)는 평소 재지 않으므로 이때만 따로 잰다. 모음 폴더는 묶음마다 센다(모음뿌리).
  const 잰폴더 = [];
  const 잴폴더 = [];
  const 임시현재 = 임시루트상태(임시);
  const 임시원래 = Object.hasOwn(옵션, '임시시작상태') ? 옵션.임시시작상태 : 임시현재;
  const 임시일치 = 같은임시루트(임시원래, 임시현재);
  let 계량미확인 = !임시일치 || Boolean(임시루트번호이유(임시원래));
  const 회차 = { 마지막: new Map(), 본폴더: new Set(), 통계파일: new Set(), 사라짐: new Set(), 사라진참조: new Set(), 보호자료: new Map(), 앞고리: new Map(),
    보호미확인: !임시일치, 루트정션: Boolean(임시원래?.대상), Go확정: 옵션.집계경로기록 ? new Set() : null };
  보호조회(path.join(임시, 제외파일), 회차);
  const 제외 = 제외읽기(임시);
  // 옵션.지킬 — 부르는 쪽이 남기라고 한 이름(맨 위 폴더 · `<모음>/<묶음>`). _보존.txt처럼 남기고 그 폴더가 가리키는 폴더도 따라간다.
  const 지킬 = new Set(옵션.지킬 || []);
  let 맨위 = [];
  // 제외 파일의 상태 조회가 실패해도 원래 루트를 읽을 수 있으면 그 용량은 장부에 남긴다.
  if (임시원래 && 임시일치) {
    try { 맨위 = fs.readdirSync(임시, { withFileTypes: true }); } catch { 계량미확인 = true; 회차.보호미확인 = true; }
  }
  for (const e of 맨위) {
    const p = path.join(임시, e.name);
    let st;
    const 크기전용 = e.name.startsWith('보존') || 제외.닫힘.has(e.name);
    try { st = fs.lstatSync(p); } catch (오류) {
      if (!크기전용) {
        회차.마지막.set(p, null);
        if (e.isFile() && e.name !== 제외파일 && 경로소실(오류)) 회차.통계파일.add(p);
        else if (e.isDirectory() && 경로소실(오류)) 회차.사라짐.add(p);
        else 참조실패(p, 오류, 회차);
      }
      continue;
    }
    if (!st.isDirectory()) {
      if (e.isDirectory() && !크기전용) 회차.보호미확인 = true;
      if (!크기전용) 회차.마지막.set(p, null);
      if (!st.isSymbolicLink() && st.mtimeMs < 기준) { 오래된파일++; 오래된파일크기 += st.size; }
      continue;
    }
    // 이름이 보존으로 시작하면 세션에서 살린 유일한 사본이다. 후보에 넣지 않고 안의 언급도 따라가지 않는다(10-31 보존_작업트리 둘이 정리 대기에 섞임).
    if (e.name.startsWith('보존')) {
      if (옵션.재기) 잴폴더.push({ 이름: e.name, p, 재기만: true });
      continue;
    }
    const 표식 = !크기전용 && 보호조회(path.join(p, '_보존.txt'), 회차);
    if (제외.이름들.has(e.name) || 지킬.has(e.name) || 표식) {
      최근.push(e.name);
      // 통째로 따라가는 모음도 모음 밖에 있는 다시 검수 사슬 고리는 따로 잇는다(실측 계보 절의 닫힌 이름은 따라가지 않는다)
      if (모음.includes(e.name) && !제외.닫힘.has(e.name)) 모음들.push({ 이름: e.name, 통째: true, 원래: 실제폴더(p) });
      else {
        if (!크기전용) 회차.마지막.set(p, 실제폴더(p));
        if (옵션.재기) 잴폴더.push({ 이름: e.name, p, 재기만: true });
      }
      continue;
    }
    // 모음 폴더는 후보가 되지 않고, 뿌리는 묶음마다 고른다(위 _보존.txt · _정리제외.txt에 적으면 예전처럼 통째로 따라간다).
    if (모음.includes(e.name)) { 모음들.push({ 이름: e.name, 통째: false, 원래: 실제폴더(p) }); continue; }
    잴폴더.push({ 이름: e.name, p, 재기만: false });
  }
  const 집계 = 묶음집계(잴폴더.filter((f) => !f.재기만).map((f) => f.p), '임시', 옵션, 회차);
  let 집계자리 = 0;
  for (const { 이름, p, 재기만 } of 잴폴더) {
    if (재기만 && !실제폴더(p)) continue;
    const 잰것 = 재기만 ? 훑기(p) : 집계[집계자리++];
    if (잰것.없음) continue;
    if (!재기만) {
      // 다른 세션이 집계 중 보존 표시를 붙인 폴더도 그 참조와 함께 남긴다.
      if (보호조회(path.join(p, '_보존.txt'), 회차)) 최근.push(이름);
      else 폴더들.push({ 이름, p, 잰것 });
    }
    if (옵션.재기) 잰폴더.push({ 이름, 바이트: 잰것.크기, 마지막ms: 잰것.최신 });
  }
  // 릴리스·후보 사본은 갈래마다 새 판 둘만 남기고, 그보다 옛 판은 14일이 안 됐어도 후보로 보인다(10-21 유호님 확정).
  const 갈래별 = new Map();
  for (const f of 폴더들) { const g = 갈래(f.이름); if (g) (갈래별.get(g) || 갈래별.set(g, []).get(g)).push(f); }
  const 옛판 = new Set();
  for (const 판들 of 갈래별.values()) for (const f of 판들.sort(새판먼저).slice(남길판)) 옛판.add(f.이름);
  for (const f of 폴더들) {
    const 오래됨 = f.잰것.최신 < 기준;
    if (!오래됨 && !옛판.has(f.이름)) { 최근.push(f.이름); continue; }
    const g = 갈래(f.이름);
    후보.push({
      이름: f.이름, MB: +(f.잰것.크기 / 1048576).toFixed(1), 파일: f.잰것.파일, 마지막: new Date(f.잰것.최신).toISOString().slice(0, 10), 마지막ms: f.잰것.최신, git: git정보(f.p),
      까닭: [...(오래됨 ? ['14일'] : []), ...(옛판.has(f.이름) ? ['릴리스옛판'] : [])],
      갈래: g || 앞말(f.이름), 릴리스: Boolean(g), 이사복사: 이사날.includes(지역날짜(f.잰것.최신)), 이름날짜: 이름날짜(f.이름),
    });
  }
  // 최근·보존 폴더가 끌어 쓰는 옛 폴더는 남긴다. 남긴 폴더가 다시 가리키는 폴더도 따라가며 남긴다.
  // 실측 계보(닫힘)는 남기기만 하고 뿌리로 쓰지 않는다 — 그 폴더가 실제로 읽는 곳은 이미 같은 목록에 있다.
  const 참조로남김 = [];
  // 통째 모음은 모든 묶음이 뿌리라(폴더째 이미 최근에 있다) 모음 밖 사슬 고리만 더한다.
  const 모음본것 = [];
  let 모음바뀜 = false;
  for (const { 이름, 통째, 원래 } of 모음들) {
    const p = path.join(임시, 이름);
    // 부모가 junction으로 바뀌면 그 아래 실폴더도 저장소 밖일 수 있다.
    // 통째 보존 표시가 새로 생긴 회차도 참조를 잘못 판단하지 않도록 멈춘다.
    const 바뀜 = () => !같은폴더(원래, 실제폴더(p)) || (!통째 && 보호조회(path.join(p, '_보존.txt'), 회차));
    if (바뀜()) { 모음바뀜 = true; break; }
    회차.마지막.set(p, 원래);
    const m = 모음뿌리(임시, 이름, 통째 ? -Infinity : 기준, 지킬, 옵션, 회차);
    if (바뀜()) { 모음바뀜 = true; break; }
    모음본것.push({ 이름, 통째, ...m, 뿌리: 통째 ? m.뿌리.filter((x) => !x.startsWith(`${이름}/`)) : m.뿌리 });
  }
  let 볼곳 = [...최근.filter((이름) => !제외.닫힘.has(이름)), ...모음본것.flatMap((m) => m.뿌리)], 참조잘림 = false;
  const 큰파일 = [];
  // 저장소 코드가 .tmp/<이름>으로 쓰는 폴더도 남기고, 그 폴더가 가리키는 폴더도 따라간다(위 「저장소참조」).
  // 「저장소 언급 놓음」 절의 이름은 저장소 파일이 적었어도 붙잡지 않는다(위 제외읽기).
  const 저장소볼이름 = new Set(후보.map((c) => c.이름).filter((이름) => !제외.놓음.has(이름)));
  const 저장소본것 = 저장소볼이름.size ? 저장소참조(옵션.저장소 || path.dirname(임시), 저장소볼이름, 회차) : { 찾은: new Map(), 큰파일: [], 본파일: null, 잘림: false };
  회차.보호미확인 ||= Boolean(제외.미확인 || 모음바뀜 || 집계.some((잰) => 잰.참조미확인) || 모음본것.some((m) => m.참조미확인) || 저장소본것.잘림);
  참조잘림 = 회차.보호미확인;
  큰파일.push(...저장소본것.큰파일);
  for (const [이름, 파일들] of 저장소본것.찾은) {
    const 앞셋 = [...파일들].sort().slice(0, 3).map((f) => `저장소:${f}`);
    참조로남김.push({ 이름, 가리킨: 파일들.size > 3 ? [...앞셋, `저장소: 외 ${파일들.size - 3}곳`] : 앞셋 });
  }
  후보 = 후보.filter((c) => !저장소본것.찾은.has(c.이름));
  볼곳.push(...저장소본것.찾은.keys());
  while (!모음바뀜 && 볼곳.length && 후보.length) {
    const 찾은 = 참조모으기(임시, 볼곳, new Set(후보.map((c) => c.이름)), 옵션.상한, 회차);
    참조잘림 = 참조잘림 || 찾은.잘림;
    큰파일.push(...찾은.큰파일);
    // 지난 가벼운 배포 판의 폴더는 배포 사슬 밖의 폴더가 가리킬 때만 남긴다(새 판 → 앞 판 → … 사슬과 판 기록이 모두 적는다, 12-13 GPT GA9)
    for (const [이름, 가리킨] of [...찾은]) {
      if (!지난판인가(제외, 이름)) continue;
      const 밖 = [...가리킨].filter((폴더) => !사슬폴더인가(제외, 폴더));
      if (밖.length) 찾은.set(이름, new Set(밖)); else 찾은.delete(이름);
    }
    if (!찾은.size) break;
    for (const [이름, 가리킨] of 찾은) 참조로남김.push({ 이름, 가리킨: [...가리킨].sort() });
    후보 = 후보.filter((c) => !찾은.has(c.이름));
    볼곳 = [...찾은.keys()];
  }
  // 참조를 끝까지 못 훑었으면 남은 후보 가운데 쓰는 폴더가 섞였을 수 있다 — 아무것도 내놓지 않는다(옮기기도 이 목록을 쓴다).
  후보.sort((a, b) => b.MB - a.MB);
  참조로남김.sort((a, b) => a.이름.localeCompare(b.이름));
  let 대기폴더 = 0, 대기MB = 0;
  if (fs.existsSync(대기)) {
    for (const e of fs.readdirSync(대기, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      대기폴더++;
      대기MB += 훑기(path.join(대기, e.name)).크기 / 1048576;
    }
  }
  // 마지막 구간까지 끝난 시점에 앞에서 읽은 실폴더와 건너뛴 경로를 다시 확인한다.
  // 한 구간에서 사라졌던 이름이 다른 구간을 읽는 동안 돌아왔다면 그 안의 참조를 놓쳤을 수 있다.
  const 사라짐 = 회차.사라짐;
  const 독립후보 = new Set(후보.map((f) => path.join(임시, f.이름)));
  for (const m of 모음본것) {
    if (m.통째) continue;
    const 뿌리 = new Set(m.뿌리);
    for (const f of m.잰것) if (!뿌리.has(f.이름) && f.마지막ms < 기준) 독립후보.add(path.join(임시, f.이름));
  }
  function 릴리스승격() {
    if (!사라짐.size) return false;
    for (const 판들 of 갈래별.values()) {
      const 남은판 = 판들.filter((f) => !사라짐.has(f.p)).slice(0, 남길판);
      if (남은판.some((f) => 옛판.has(f.이름))) return true;
    }
    return false;
  }
  const 제외경로 = path.join(임시, 제외파일);
  // 옛 판이 있는 갈래만, 그 판의 유지 순위를 결정한 상위 폴더만 다시 조회한다.
  const 순위를지키는판 = [...갈래별.values()].filter((판들) => 판들.length > 남길판).flatMap((판들) => 판들.slice(0, 남길판));
  let 제외확정판;
  function 소실과순위확인(이번에옮김) {
    if (!같은임시루트(임시원래, 임시루트상태(임시))) { 계량미확인 = true; 회차.보호미확인 = true; }
    if (회차.보호미확인) return false;
    for (const f of 순위를지키는판) {
      if (이번에옮김?.has(f.이름)) continue;
      const 현재 = 경로상태(f.p);
      if (현재 === null) 사라짐.add(f.p);
      else if (!같은폴더(회차.마지막.get(f.p), 현재)) 회차.보호미확인 = true;
    }
    if (릴리스승격()) 회차.보호미확인 = true;
    if (!회차.보호미확인) for (const p of 사라짐) if (경로상태(p) !== null) { 회차.보호미확인 = true; break; }
    if (!회차.보호미확인) for (const p of 회차.사라진참조) if (경로상태(p) !== null) { 회차.보호미확인 = true; break; }
    return !회차.보호미확인;
  }
  // 첫 이동 뒤에는 표식 전체를 다시 읽지 않는다. 소실 이력·루트와 마지막으로 대조한 제외 파일 판은 매 작업에서 확인한다.
  function 소실보호확인(이번에옮김) {
    if (소실과순위확인(이번에옮김) && 파일판(보호조회(제외경로, 회차)) !== 제외확정판) 회차.보호미확인 = true;
    return !회차.보호미확인;
  }
  function 폴더상태확인(바뀐이름) {
    for (const [p, 기대] of 회차.마지막) {
      const 현재 = 경로상태(p);
      let 변경 = false;
      if (현재 === null) {
        if (기대) {
          사라짐.add(p);
          변경 = !독립후보.has(p);
        }
      } else if (사라짐.has(p)) 변경 = true;
      else if (현재?.isDirectory()) 변경 = !같은폴더(기대, 현재);
      else 변경 = !현재 || 기대 || 회차.본폴더.has(p) || (회차.통계파일.has(p) && !현재.isFile());
      if (변경) {
        회차.보호미확인 = true;
        바뀐이름?.add(path.relative(임시, p).split(path.sep).join('/'));
      }
    }
  }
  function 제외확인() {
    const 현재 = 제외읽기(임시);
    if (현재.미확인 || ['이름들', '닫힘', '놓음', '지난판앞말', '가벼운앞말'].some((k) => 제외[k].size !== 현재[k].size || [...제외[k]].some((이름) => !현재[k].has(이름)))) 회차.보호미확인 = true;
  }
  function 표식과앞고리확인() {
    for (const p of 회차.보호자료.keys()) 보호조회(p, 회차);
    for (const p of 회차.앞고리.keys()) 검수앞(p, 회차);
  }
  // 파일마다 확인 시점이 다르다. 표식은 존재 여부, 앞고리는 실제 연결, 제외는 적용하는 이름 집합을 대조한다.
  function 보호확인(빠진이름, 바뀐이름) {
    if (!같은임시루트(임시원래, 임시루트상태(임시))) { 계량미확인 = true; 회차.보호미확인 = true; return false; }
    if (!회차.보호미확인) {
      폴더상태확인(바뀐이름);
      const 앞 = 파일판(보호조회(제외경로, 회차));
      제외확인();
      표식과앞고리확인();
      // 표식·앞고리를 읽는 동안 편집된 제외 목록과, 그 내용을 읽는 동안 바뀐 표식·폴더를 양쪽에서 확인한다.
      if (!회차.보호미확인) {
        제외확인();
        표식과앞고리확인();
        폴더상태확인(바뀐이름);
      }
      소실과순위확인();
      제외확정판 = 파일판(보호조회(제외경로, 회차));
      if (앞 !== 제외확정판) 회차.보호미확인 = true;
    }
    if (빠진이름) for (const p of 사라짐) if (독립후보.has(p)) 빠진이름.add(path.relative(임시, p).split(path.sep).join('/'));
    return !회차.보호미확인;
  }
  // 실행은 마지막 확인에서 남은 행만 받는다. 이후 다시 나타난 이름을 새 후보로 취급하지 않는다.
  function 후보상태(이름, 읽기전수정ns) {
    const p = path.join(임시, 이름);
    if (!독립후보.has(p)) return '변경';
    if (!같은임시루트(임시원래, 임시루트상태(임시))) return '변경';
    const 부모 = path.dirname(p);
    if (path.dirname(이름) !== '.') {
      const 부모원래 = 회차.마지막.get(부모);
      if (!부모원래?.ino || !같은폴더(부모원래, 실제폴더(부모))) return '변경';
    }
    const 현재 = 경로상태(p), 기대 = 회차.마지막.get(p);
    if (현재 === null) {
      사라짐.add(p);
      return 릴리스승격() ? '변경' : '소실';
    }
    if (사라짐.has(p)) return '변경';
    return 기대?.ino && 현재?.isDirectory() && 같은폴더(기대, 현재)
      && (읽기전수정ns === undefined || 현재.mtimeNs === 읽기전수정ns) ? '동일' : '변경';
  }
  보호확인();
  // 파일 번호가 없는 볼륨에서는 같은 이름의 다른 폴더를 가려낼 수 없다. 예약의 미리보기·실행에 같은 이유를 준다.
  let 보호이유;
  if (옵션.집계 || 옵션.목록보호확인등록) {
    const 번호없는후보 = (p) => !사라짐.has(p) && (회차.마지막.get(p)?.ino === 0n || 회차.마지막.get(path.dirname(p))?.ino === 0n);
    보호이유 = 임시루트번호이유(임시원래) || ([...독립후보].some(번호없는후보) ? 폴더번호없음 : null);
    if (보호이유) {
      회차.보호미확인 = true;
    }
  }
  참조잘림 ||= 회차.보호미확인;
  const 남은행 = (f) => !사라짐.has(path.join(임시, f.이름));
  if (!참조잘림) {
    후보 = 후보.filter(남은행);
    if (회차.Go확정) for (const p of 회차.Go확정) if (!사라짐.has(p)) 옵션.집계경로기록(path.resolve(p));
    옵션.목록보호확인등록?.(보호확인, 후보상태, 소실보호확인);
  }
  else 후보 = [];
  // 릴리스 갈래마다 남긴 새 판(보이기용) — 옛 판을 고를 때 무엇이 남는지 같이 보인다.
  const 남긴판 = {};
  for (const [g, 판들] of 갈래별) if (판들.some((f) => 옛판.has(f.이름) && 후보.some((c) => c.이름 === f.이름))) 남긴판[g] = 판들.filter(남은행).slice(0, 남길판).map((f) => f.이름);
  return { 후보, 참조로남김, 남긴판, 오래된파일, 오래된파일MB: +(오래된파일크기 / 1048576).toFixed(1), 대기폴더, 대기MB: +대기MB.toFixed(1), 일수, 남길판, 이사날,
    모음: 모음본것.map((m) => (m.통째 ? { 이름: m.이름, 통째: true, 묶음: m.묶음, 밖고리: m.뿌리.length }
      : { 이름: m.이름, 묶음: m.묶음, 뿌리: m.뿌리.length, 최근: m.최근, 보존: m.보존, 앞고리: m.앞고리 })),
    저장소코드: 저장소본것.본파일, 저장소로남김: 저장소본것.찾은.size,
    참조잘림, ...(회차.보호미확인 ? { 보호변경: true } : {}), ...(보호이유 ? { 보호이유 } : {}), 큰파일: [...new Set(큰파일)].map((p) => path.relative(임시, p).split(path.sep).join('/')).sort(),
    // 재기를 켠 쪽(자동 정리)에는 묶음마다 잰 값과, 묶음마다 재는 모음의 「남길 묶음」(기준 안 · _보존 · 그 다시 검수 사슬의 앞 고리)도 준다.
    ...(옵션.재기 ? { ...(계량미확인 ? { 계량미확인: true } : {}), 잰폴더: [...잰폴더, ...모음본것.flatMap((m) => m.잰것)].filter(남은행),
      모음남길: 모음본것.filter((m) => !m.통째).map((m) => ({ 이름: m.이름, 뿌리: m.뿌리 })), 통째모음: 모음본것.filter((m) => m.통째).map((m) => m.이름) } : {}) };
}

/** 고르기 묶음 셋 — 릴리스 옛 판 · 이사 복사 시각 · 14일(과 전부). 이름 목록을 돌려준다. */
const 묶음고르기 = { 릴리스옛판: (c) => c.까닭.includes('릴리스옛판'), 이사복사: (c) => c.이사복사 && !c.릴리스, '14일': (c) => c.까닭.includes('14일'), 전부: () => true };
function 묶음(목록, 이름) {
  const 고르기 = Object.hasOwn(묶음고르기, 이름) ? 묶음고르기[이름] : null;
  if (!고르기) throw new Error(`모르는 묶음: ${이름} (${Object.keys(묶음고르기).join('·')})`);
  return 목록.후보.filter(고르기).map((c) => c.이름);
}

const MB합 = (cs) => +cs.reduce((a, c) => a + c.MB, 0).toFixed(1);
const 크기글 = (mb) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)}GB` : `${mb}MB`);

function 글로(목록, 옵션 = {}) {
  const 열넷 = 목록.후보.filter((c) => (c.까닭 || ['14일']).includes('14일'));
  const 옛판들 = 목록.후보.filter((c) => (c.까닭 || []).includes('릴리스옛판'));
  const 줄 = [`[.tmp 한 달 정리] ${목록.일수}일 넘게 손대지 않은 폴더 ${열넷.length}개` + (옛판들.length ? ` · 릴리스·후보 사본의 옛 판 ${옛판들.length}개` : '') + (목록.후보.length ? ` — 합계 ${크기글(MB합(목록.후보))}` : '')];
  if (목록.참조잘림) 줄.push('폴더 사이의 참조를 끝까지 훑지 못해 이번에는 정리 후보를 비웠어요.');
  else if (!목록.후보.length) 줄.push('이번 달 정리할 폴더 없음');
  const 한줄 = (c) => {
    const g = c.git ? ` · git(미커밋 ${c.git.미커밋 ?? '?'} · 안 올린 커밋 ${c.git.안올린커밋 ?? '?'})` : '';
    const 이사 = c.이사복사 ? ` · 이사 복사 시각${c.이름날짜 ? `(이름 날짜 ${c.이름날짜})` : ''}` : '';
    return `- ${c.이름} · ${c.MB}MB · ${c.파일}개 · 마지막 ${c.마지막}${이사}${g}`;
  };
  // 후보가 적으면 하나씩, 많으면(30개 넘게) 묶어서 보인다 — 텔레그램 한 통·한 화면에 들어가게.
  const 묶어보기 = 옵션.자세히 !== true && 목록.후보.length > 30;
  const 릴리스 = 목록.후보.filter((c) => c.릴리스);
  if (릴리스.length) {
    줄.push(`① 릴리스·후보 사본 ${릴리스.length}개 · ${크기글(MB합(릴리스))}` + (옛판들.length ? ` — 갈래마다 새 판 ${목록.남길판 ?? 2}개만 남기면 옛 판 ${옛판들.length}개 · ${크기글(MB합(옛판들))}` : ''));
    const 갈래들 = new Map();
    for (const c of 릴리스) (갈래들.get(c.갈래) || 갈래들.set(c.갈래, []).get(c.갈래)).push(c);
    const 접을것 = [];
    for (const [g, cs] of [...갈래들].sort((a, b) => MB합(b[1]) - MB합(a[1]))) {
      const 남김 = 목록.남긴판?.[g];
      // 묶어 볼 때는 옛 판이 있거나 10MB 넘는 갈래만 한 줄씩, 나머지 한 판짜리 작은 사본은 한 줄로 접는다.
      if (묶어보기 && !남김 && MB합(cs) < 10) { 접을것.push(...cs); continue; }
      줄.push(`  · ${g}: ${cs.length}개 · ${크기글(MB합(cs))}${남김 ? ` (남기는 새 판: ${남김.join(', ')})` : ''}`);
      if (!묶어보기) for (const c of cs) 줄.push('  ' + 한줄(c));
    }
    if (접을것.length) 줄.push(`  · 그 밖의 작은 사본 ${접을것.length}개 · ${크기글(MB합(접을것))} (예: ${접을것.slice(0, 3).map((c) => c.이름).join(', ')}${접을것.length > 3 ? ' …' : ''})`);
  }
  const 나머지 = 목록.후보.filter((c) => !c.릴리스);
  const 이사 = 나머지.filter((c) => c.이사복사);
  if (이사.length) {
    const 날짜들 = 이사.map((c) => c.이름날짜).filter(Boolean).sort();
    줄.push(`② 마지막 수정이 노트북 이사 복사 날(${(목록.이사날 || []).join('·')})인 폴더 ${이사.length}개 · ${크기글(MB합(이사))}` + (날짜들.length ? ` — 이름 속 날짜로는 ${날짜들[0]} ~ ${날짜들[날짜들.length - 1]}` : ''));
  }
  if (나머지.length) {
    if (묶어보기) {
      줄.push(`③ 그 밖의 폴더 ${나머지.length}개 · ${크기글(MB합(나머지))} — 이름 앞말로 묶음`);
      const 앞말들 = new Map();
      for (const c of 나머지) (앞말들.get(c.갈래) || 앞말들.set(c.갈래, []).get(c.갈래)).push(c);
      const 차례 = [...앞말들].sort((a, b) => MB합(b[1]) - MB합(a[1]));
      for (const [g, cs] of 차례.slice(0, 12)) {
        const git있음 = cs.filter((c) => c.git && (c.git.미커밋 || c.git.안올린커밋)).length;
        줄.push(`  · ${g}: ${cs.length}개 · ${크기글(MB합(cs))} (예: ${cs.slice(0, 3).map((c) => c.이름).join(', ')}${cs.length > 3 ? ' …' : ''})${git있음 ? ` · git 미커밋·안 올린 커밋 있는 사본 ${git있음}개` : ''}`);
      }
      const 남은갈래 = 차례.slice(12);
      if (남은갈래.length) {
        const cs = 남은갈래.flatMap(([, x]) => x);
        const git있음 = cs.filter((c) => c.git && (c.git.미커밋 || c.git.안올린커밋)).length;
        줄.push(`  · 그 밖의 앞말 ${남은갈래.length}갈래 · ${cs.length}개 · ${크기글(MB합(cs))} (예: ${남은갈래.slice(0, 4).map(([g]) => g).join(', ')} …)${git있음 ? ` · git 미커밋·안 올린 커밋 있는 사본 ${git있음}개` : ''}`);
      }
    } else for (const c of 나머지) 줄.push(한줄(c));
  }
  if (목록.참조로남김?.length) 줄.push(`오래됐지만 최근 작업이 경로로 끌어 써서 목록에서 뺀 폴더 ${목록.참조로남김.length}개: ${목록.참조로남김.slice(0, 8).map((x) => x.이름).join(', ')}${목록.참조로남김.length > 8 ? ' 외' : ''}`);
  if (목록.저장소로남김) 줄.push(`그중 저장소 코드가 .tmp/<이름>으로 쓰는 폴더 ${목록.저장소로남김}개(저장소 코드 ${목록.저장소코드}개 파일을 봤어요).`);
  for (const m of 목록.모음 || []) 줄.push(m.통째 ? `${m.이름} 폴더는 _정리제외.txt · _보존.txt에 적혀 묶음 ${m.묶음}개를 모두 따라갔어요.` : `${m.이름} 폴더는 통째로 남기고 묶음 ${m.묶음}개 가운데 ${목록.일수}일 안 묶음 ${m.최근}개${m.보존 ? ` · _보존 묶음 ${m.보존}개` : ''}${m.앞고리 ? `와 그 다시 검수 사슬의 앞 묶음 ${m.앞고리}개` : ''}가 가리킨 폴더만 남겼어요.`);
  if (목록.오래된파일) 줄.push(`맨 위 파일 중 ${목록.일수}일 넘은 것 ${목록.오래된파일}개 · ${목록.오래된파일MB}MB`);
  if (목록.대기폴더) 줄.push(`정리 대기(C:\\Users\\q1212\\SYNK_정리대기)에 지난 폴더 ${목록.대기폴더}개 · ${목록.대기MB}MB — 확인이 끝났으면 직접 지우시면 돼요.`);
  if (목록.후보.length) {
    const 고를것 = [옛판들.length ? '「릴리스 옛 판 정리」' : null, 이사.length ? '「이사 사본 일괄」' : null, '「하나씩 고르기(전부·일부·없음)」'].filter(Boolean);
    줄.push(`정리할 폴더를 알려 주세요 — ${고를것.join(' · ')}. git 사본 중 미커밋·안 올린 커밋이 있는 폴더는 한 번 더 확인할게요.`);
    줄.push('승인하신 폴더만 정리 대기 폴더로 옮기고(이름만 바뀌는 이동), 지우지는 않아요.');
  }
  return 줄.join('\n');
}

function 옮기기(이름들, 옵션 = {}) {
  const { 임시, 대기 } = { ...기본, ...옵션 };
  const 지금목록 = new Set(목록만들기(옵션).후보.map((c) => c.이름));
  const 날 = new Date(옵션.지금 || Date.now());
  const 오늘 = `${날.getFullYear()}${String(날.getMonth() + 1).padStart(2, '0')}${String(날.getDate()).padStart(2, '0')}`;
  const 목적 = path.join(대기, 오늘);
  const 결과 = { 옮김: [], 남김: [] };
  for (const 이름 of 이름들) {
    if (!지금목록.has(이름) || 이름.includes('/') || 이름.includes('\\') || 이름 === '..') { 결과.남김.push({ 이름, 이유: '지금 후보가 아님' }); continue; }
    fs.mkdirSync(목적, { recursive: true });
    try { fs.renameSync(path.join(임시, 이름), path.join(목적, 이름)); 결과.옮김.push(이름); }
    catch (e) { 결과.남김.push({ 이름, 이유: e.code || e.message }); }
  }
  return { ...결과, 위치: 목적 };
}

/**
 * 인자를 읽는다 — { 도움 } · { 오류 } · { 일수, 옮기기(이름 배열|null), 묶음(이름 배열|null), json, 보내지않기, 자세히 }.
 * 아는 것만 받고 자리는 가리지 않는다. 모르는 인자·값 없는 선택지·남는 낱말은 오류다 — 기본 길(기록 파일 → 텔레그램 보내기)이나
 * 옮기기로 흘리지 않는다(10-30 · 11-06 `--help`가 전체 훑기로 흘렀고, 11-07 첫 고침은 `--옮기기` 뒤의 모르는 인자를 보지 않았다).
 */
function 인자읽기(argv) {
  if (argv.some((a) => a === '--help' || a === '-h')) return { 도움: true };
  const 읽음 = { 일수: null, 옮기기: null, 묶음: null, json: false, 보내지않기: false, 자세히: false };
  const 값 = (i) => (i + 1 < argv.length && !String(argv[i + 1]).startsWith('--') ? String(argv[i + 1]) : null);
  const 쉼표 = (글) => 글.split(',').map((s) => s.trim()).filter(Boolean);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') 읽음.json = true;
    else if (a === '--보내지않기') 읽음.보내지않기 = true;
    else if (a === '--자세히') 읽음.자세히 = true;
    else if (a === '--일수') {
      const v = 값(i), n = Number(v);
      if (v === null || !v.trim() || !(Number.isInteger(n) && n >= 1)) return { 오류: '--일수 뒤에는 1 이상의 정수를 적는다' };
      읽음.일수 = n; i++;
    } else if (a === '--옮기기') {
      const v = 값(i);
      읽음.옮기기 = v === null ? [] : 쉼표(v);
      if (v !== null) i++;
    } else if (a === '--묶음') {
      const v = 값(i);
      const 이름들 = v === null ? [] : 쉼표(v);
      if (!이름들.length) return { 오류: '--묶음 뒤에는 묶음 이름을 적는다' };
      const 모름 = 이름들.filter((m) => !Object.hasOwn(묶음고르기, m));
      if (모름.length) return { 오류: `모르는 묶음: ${모름.join(', ')} (${Object.keys(묶음고르기).join('·')})` };
      읽음.묶음 = 이름들; i++;
    } else return { 오류: `모르는 인자 ${a}` };
  }
  if (읽음.묶음 && !읽음.옮기기) return { 오류: '--묶음은 --옮기기와 같이 쓴다' };
  if (읽음.묶음 && 읽음.옮기기.length) return { 오류: '--옮기기에는 폴더 이름과 --묶음 가운데 하나만 적는다' };
  if (읽음.옮기기 && !읽음.옮기기.length && !읽음.묶음) return { 오류: '--옮기기 뒤에는 폴더 이름(쉼표로)이나 --묶음을 적는다' };
  return 읽음;
}

/**
 * 명령 본체 — 끝 코드를 돌려준다(0 됨 · 2 쓰는 법이 틀렸거나 새 노트북이 아님). 인자를 다 읽은 뒤에만 기기를 보고 훑는다.
 * 주입은 시험용이다: 찍기·알리기(화면), 기기모델, 옵션(임시·대기 등 목록만들기에 넘길 것), 기록방, 보내기(텔레그램).
 */
function 실행(argv, 주입 = {}) {
  const 찍기 = 주입.찍기 || ((글) => console.log(글));
  const 알리기 = 주입.알리기 || ((글) => console.error(글));
  const 인자 = 인자읽기(argv);
  if (인자.도움) { 찍기(쓰는법); return 0; }
  if (인자.오류) { 알리기(`${인자.오류} — 아무것도 하지 않았다.\n\n${쓰는법}`); return 2; }
  const 모델 = (주입.기기모델 || 기기모델)();
  if (모델 !== 기본.기기) { 알리기(`이 PC(${모델 || '모름'})는 새 노트북(${기본.기기})이 아니라서 아무것도 하지 않았다.`); return 2; }
  const 옵션 = { ...주입.옵션, ...(인자.일수 ? { 일수: 인자.일수 } : {}) };
  if (인자.옮기기) {
    let 이름들 = 인자.옮기기;
    if (인자.묶음) { const 목록 = 목록만들기(옵션); 이름들 = 인자.묶음.flatMap((m) => 묶음(목록, m)); }
    const r = 옮기기([...new Set(이름들)], 옵션);
    찍기(`옮긴 폴더 ${r.옮김.length}개 → ${r.위치}${r.남김.length ? `\n남긴 것: ${r.남김.map((x) => `${x.이름}(${x.이유})`).join(', ')}` : ''}`);
    return 0;
  }
  if (인자.json) { 찍기(JSON.stringify(목록만들기(옵션), null, 1)); return 0; }
  const 글 = 글로(목록만들기(옵션), { 자세히: 인자.자세히 });
  찍기(글);
  const 방 = 주입.기록방 || path.join(저장소, 'output', '크레딧작업', 'tmp정리목록');
  fs.mkdirSync(방, { recursive: true });
  fs.writeFileSync(path.join(방, `${new Date().toISOString().slice(0, 10)}.md`), 글 + '\n');
  if (!인자.보내지않기) (주입.보내기 || ((본문) => require('./크레딧실행.js').텔레그램보내기(본문)))(글);
  return 0;
}

module.exports = { 목록만들기, 제외읽기, 글로, 옮기기, 묶음, 훑기, 참조모으기, 갈래, 인자읽기, 실행, 쓰는법, 기본, 기기모델, 임시루트상태, 같은임시루트, 임시루트번호이유 };

if (require.main === module) process.exitCode = 실행(process.argv.slice(2));
