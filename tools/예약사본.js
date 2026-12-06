#!/usr/bin/env node
'use strict';
/**
 * 예약 사본 — Claude 앱 예약 작업이 회차마다 쓰는 세션 워크트리의 들고 나기(2026-11-03). 지시문이 읽는 절차는 docs/_ops/예약작업_작업자리.md.
 *
 * 앱 예약 작업(07·15시 제작 셋 · 14시 게시 · 20:52 스레드 · 19:30 수요 스캔 · 화 · 금 판정)은 cwd가 공용 작업본이라 거기서 파일을 고쳤다.
 * 고친 것을 바로올리기로 올려도 공용 작업본이 따라가기에 막혀 있으면 그 파일은 미커밋으로 남고, 그 미커밋이 다시 따라가기를 막았다
 * (10-22 122커밋 · 11-03 145커밋 뒤). 그래서 회차마다 EnterWorktree로 origin 판 워크트리에 들어가 거기서만 고치고 올린 뒤 지운다.
 * 회차 사본은 두 갈래다(11-09 유호님 「옮기기」, 현장 노트 윈도우_셸):
 *   - 앱 작업의 Worktree 체크가 켜진 작업 — 앱이 회차마다 「워크트리 위치」(D:\SYNK-worktrees\SYNK-appsscript\<이름>)에 사본을 만들어 그 안에서 시작하고, 세션이 보관될 때 지운다.
 *     이름이 마구잡이라(가지 claude/…) `들기`가 그 사본의 git 폴더에 회차 표시를 남겨 `남은사본`이 찾는다. 표시는 사본이 사는 동안 지우지 않는다(같은 세션이 다시 일을 이을 수 있다).
 *     `끝`이 「지워도 됨」이면 넘기기 전에 찍은 git 밖 결과물 모습(경로 · 크기 · mtime · ctime)을 표시에 적고, `남은사본`은 git이 깨끗하고 origin에 없는 커밋이 없고
 *     그 모습이 똑같은 사본만 건너뛴다 — 끝난 사본 20개쯤을 회차마다 다시 해시하지 않으려고. 시각을 되돌리거나 옮겨 와도 ctime · 경로가 달라져 다시 본다.
 *   - 꺼진 작업 — 공용 작업본에서 시작해 EnterWorktree(name sched-…)로 .claude/worktrees에 들어가고 끝에 ExitWorktree(remove)로 지운다.
 *   손으로 만든 D: 사본에 EnterWorktree(path)로 들어가는 길은 사람 승인이 드는 안전 검사라 사람 없는 회차에서 늘 거절돼 거뒀다(11-09 만들기 · 치우기 삭제).
 * 이 도구는 그 워크트리를 지워도 잃는 것이 없게 한다:
 *   - git 밖 결과물(편 폴더의 remotion/out · 게시/*.mp4 · 장면 · public/img 같은 .gitignore 대상)은 공용 작업본의 같은 경로로 복사한다.
 *     예약큐(운영 사본)와 게시 도구는 git 밖 영상을 공용 작업본에서 찾는다(tools/lib/게시묶음.js mediaRoot). 자리는 공용 작업본에서 렌더하던 옛 흐름과 같다.
 *   - 워크트리 안 junction(remotion/node_modules → 공용 작업본 node_modules)은 공용 쪽에 같은 링크가 없으면 만들어 두고, 지우기 전에 링크만
 *     끊는다(통째로 지우면 공용 node_modules까지 지울 수 있다 — 현장노트 git 「junction이 든 워크트리」).
 *
 *   node tools/예약사본.js 들기 [--실행]        회차 시작 — 뿌리 node_modules를 공용 작업본에 잇고, 앱 사본이면 회차 표시를 남기고 사본 자리의 옆 링크를 맞추고, 남은사본을 함께 돈 뒤
 *                                              재사용 사본에 앞 회차가 남긴 옛 판(공용 작업본 같은 자리에 더 늦은 판이 있는 docs/마케팅 git 밖 파일)을 공용 판으로 맞춘다(12-06)
 *   node tools/예약사본.js 넘기기 [--실행]      이 워크트리 docs/마케팅의 git 밖 파일을 공용 작업본 같은 경로로 복사
 *   node tools/예약사본.js 끝 [--실행]          넘기기 → 미커밋 · origin에 없는 커밋 확인 → 없으면 링크 끊기. 「지워도 됨」(종료 0)이면 출력의 → 줄대로 한다
 *   node tools/예약사본.js 남은사본 [--실행]    끝내지 못하고 남은 예약 워크트리(.claude/worktrees · 사본 자리의 sched-<작업>-<MMDD>-<HHmm> · 회차 표시가 있는 앱 사본)와 그 미커밋 파일을 보이고, --실행이면
 *                                               그 git 밖 파일을 공용 작업본으로 넘긴다(지우지 않는다 — 깨어나 이어 갈 회차일 수 있다)
 *   공통: --json · --저장소 <폴더>(기본 지금 폴더)
 *   들기는 비영상 오리진 C: 사본(.claude/worktrees/sched-origin-plan|origin-chief|origin-build|session-retro-MMDD-HHmm)이면 바로올리기 가볍게로
 *   캐릭터 · 홍보물 · 라디오 · 마케팅 미디어를 작업본에서 뺀다(12-04 결정). EnterWorktree가 전체(약 11.6 GB)로 만든 뒤 빼서 약 2.3 GB로 줄인다.
 *   공용 작업본의 .claude/worktrees 바로 아래 사본만 잡는다. 영상 예약 사본(sched-synk-daily-lab-* · sched-synk-daily-synkbrief-* ·
 *   sched-synk-daily-yuhobuilds-* · sched-synk-sns-final-check-*)과 D: 앱 사본은 전체 그대로(11-04 결정).
 *   한 번 가볍게 한 사본은 git 폴더의 synk-light-done 표식으로 다시 빼지 않는다 — `--되살림`으로 꺼낸 폴더를 압축 · 재개 뒤 들기가 또 빼지 않게.
 *   필요한 미디어 폴더는 `node tools/바로올리기.js 가볍게 --되살림 <폴더> --실행`으로 꺼낸다. 한 번만 끄려면 SYNK_LIGHT_OFF=1.
 *   가볍게가 멈추거나 시간 한도(90초)를 넘겨도 들기는 막지 않는다.
 *   사본 자리는 D:/SYNK-worktrees/SYNK-appsscript 하나이고 명령줄로 못 바꾼다. 함수의 `자리` 인자는 시험용이다.
 *
 * 넘기기 규칙: 공용 쪽에 없으면 복사, 같은 내용이면 그대로(검사 기록이 이 원본을 검사한 것이면 공용 쪽 수정 시각만 맞춘다), 내용이 다른데 공용 쪽 수정 시각이 같거나 더 늦으면 두고 「공용이 더 새것」, 아니면
 * 공용 쪽을 이 판으로 바꾼다. 복사는 옆 이름(<파일>.예약사본)에 끝낸 뒤 바꿔 끼우고 수정 시각을 지킨다(검사 기록의 시각 대조가 그대로 산다). node_modules 안은 걷지 않는다.
 * 여러 회차가 같은 파일을 같이 넘기면 옆 이름을 먼저 만든 쪽만 넘기고 다른 쪽은 「열려 있음」이다. 바꾸기 직전에 공용 쪽을 다시 본다.
 * 남은사본은 최근 30분 안에 쓴 파일을 넘기지 않는다 — 도는 회차가 쓰는 중인 영상을 공용 자리에 내놓지 않는다.
 * 빠르기(12-02, 사본 열여섯에 들기가 15분): 30분 넘게 그대로인 파일의 해시는 공용 git 폴더에 기억하고(해시 기억), 사본별 일은 일꾼 스레드 넷이 나눠 보며,
 *   한 사본의 git 무시 목록은 한 번만 받고, 회차 표시 자리는 git을 띄우지 않고 .git 파일에서 읽는다. 판정은 그대로다.
 * 지워도 되는지: git 밖 파일 가운데 docs/마케팅은 넘기고, .tmp · node_modules · 빌드 결과는 버리는 것으로 보며, 그 밖 자리의 영상 · 소리 · 그림 · 문서가 있으면 「남은 것」이다.
 *   다만 공용 작업본의 같은 자리나 「앞판_…」 보존 폴더에 바이트가 같은 사본이 있는 것은 세지 않는다(11-17, 앱이 다시 준 사본에 남은 앞 세션의 qa 화면).
 *   「버림」으로 세는 것(11-19 유호님 「저절로 지워」 — 사본 쪽을 지워도 잃지 않는다): 공용 작업본 같은 자리의 판이 이 파일보다 나중에 쓰였고 30분 넘게 그대로인 것 ·
 *   qa 폴더의 시험 파일이 그 폴더를 적고 있는 화면 그림(시험이 다시 만든다). 자세한 조건은 지워도잃지않음.
 * 시험: node --test tests/예약사본.test.js
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { Worker, MessageChannel, receiveMessageOnPort, isMainThread, workerData } = require('worker_threads');
const { 공용작업본 } = require('./lib/공용작업본.js');

const 넘길곳 = 'docs/마케팅';
const 예약이름 = /^sched-.+-\d{4}-\d{4}$/;
/** 미디어가 필요 없는 비영상 오리진 예약 회차(12-04 결정) — 들기에서 가볍게를 건다 */
const 비영상오리진사본 = /^sched-(?:origin-(?:plan|chief|build)|session-retro)-\d{4}-\d{4}$/;
/** 지워도 잃는 것이 아닌 git 밖 자리 — 이 이름의 폴더 안은 걷지 않는다 */
const 버리는폴더 = new Set(['.git', '.tmp', 'tmp', '.claude', '.expo', 'node_modules', 'dist', 'build', '__pycache__', '.cache']);
const 결과물꼴 = /\.(mp4|mov|m4v|webm|mkv|avi|gif|wav|mp3|m4a|aac|flac|ogg|opus|png|jpe?g|webp|avif|heic|tiff?|bmp|svg|psd|pdf|pptx|docx|xlsx|hwpx?|zip)$/i;
const 쓰는중ms = 30 * 60_000;
/** 앱이 만드는 회차 사본 자리 — 앱 「워크트리 위치」(D:\SYNK-worktrees)의 저장소 폴더. 뿌리에 한글을 넣지 않는다: cv2가 영문 하위 경로도 조용히 못 연다 */
const 기본자리 = 'D:/SYNK-worktrees/SYNK-appsscript';
/** 앱 사본의 회차 표시 — 그 사본의 git 폴더 안이라 작업본에 안 보이고 올라가지 않으며, 사본을 지우면 같이 사라진다 */
const 회차표시이름 = 'synk-sched-run';

/** 부른 쪽의 GIT_DIR · GIT_WORK_TREE · GIT_INDEX_FILE을 뺀 환경 — 훅 안에서 불려도 대상 사본의 git을 본다 */
function git밖환경() {
  const env = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[k];
  return env;
}

function git(폴더, args) {
  const env = git밖환경();
  // --no-optional-locks: 남의 사본을 볼 때 그 인덱스를 다시 쓰지 않는다
  const r = spawnSync('git', ['--no-optional-locks', '-c', 'core.quotepath=false', ...args], { cwd: 폴더, encoding: 'utf8', env, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} — ${String(r.stderr || r.error || '').trim()}`);
  return r.stdout;
}

function 뿌리(폴더) { return path.resolve(git(폴더, ['rev-parse', '--show-toplevel']).trim()); }

/** 이 작업본의 공용 작업본. 공용 작업본 자신이면 던진다 — 넘길 곳이 자기 자신이다 */
function 짝(폴더) {
  const 나 = 뿌리(폴더);
  const 메인 = 공용작업본(나);
  if (path.resolve(메인).toLowerCase() === 나.toLowerCase()) throw new Error('공용 작업본에서는 할 일이 없다 — 세션 워크트리에서 부른다');
  return { 나, 메인 };
}

function 사본자리(옵션 = {}) { return path.resolve(옵션.자리 || 기본자리); }
function 같은길(가, 나) { return path.resolve(가).toLowerCase() === path.resolve(나).toLowerCase(); }
/** EnterWorktree(name)로 들어간 회차 사본인가 — 이 사본만 ExitWorktree가 지운다. 그 밖은 앱이 만들어 앱이 지운다 */
function 이름으로든사본(폴더) { return /[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/i.test(폴더) && 예약이름.test(path.basename(폴더)); }
/**
 * .claude/worktrees 아래 비영상 오리진 예약 사본인가 — 영상 예약 사본(sched-synk-daily-lab-* · sched-synk-daily-synkbrief-* ·
 * sched-synk-daily-yuhobuilds-* · sched-synk-sns-final-check-*)과 D: 앱 사본은 아니다.
 * `메인`을 주면 그 공용 작업본의 `.claude/worktrees` 바로 아래인지까지 본다 — 다른 자리(D:/manual/.claude/worktrees/…)의 같은 이름 사본은 아니다.
 */
function 비영상오리진인가(폴더, 메인) {
  const 정규 = path.resolve(String(폴더)).replace(/[\\/]+$/, '');
  if (!이름으로든사본(정규) || !비영상오리진사본.test(path.basename(정규))) return false;
  return 메인 ? 같은길(path.dirname(정규), path.join(path.resolve(메인), '.claude', 'worktrees')) : true;
}

/** 한 번 가볍게 한 사본의 표식 — 그 사본의 git 폴더 안이라 올라가지 않고 사본과 함께 사라진다 */
const 가볍게표식이름 = 'synk-light-done';

/**
 * 가볍게 stdout에서 결과 JSON을 꺼낸다 — 앞뒤에 다른 로그가 섞여도 맨 뒤의 짝 맞는 최외곽 `{…}`를 찾는다. 못 찾으면 null.
 * 한 번 앞에서 뒤로 훑으며 문자열 리터럴(`"…"` · `\"`)을 존중해 중괄호 짝을 맞추고, 최외곽 덩어리가 닫힐 때 "결과" 키가 든 것만 JSON.parse해
 * 맞는 것 중 마지막을 남긴다 — 후보 창 없이 선형 시간 · 상수 상태라 결과 뒤에 JSON 로그가 수천 줄 붙어도 결과를 잃지 않는다(Astra P2 #3 · 3차 P2 #1).
 */
function 가볍게응답읽기(stdout) {
  const 글 = String(stdout || '');
  const 맞나 = (j) => j && typeof j === 'object' && !Array.isArray(j) && typeof j.결과 === 'string';
  const 다듬은 = 글.trim();
  if (다듬은.startsWith('{') && 다듬은.endsWith('}')) {
    try { const j = JSON.parse(다듬은); if (맞나(j)) return j; } catch {}
  }
  // 최외곽 { … } 구간을 훑는다. 따옴표는 중괄호 안에서만 문자열로 본다 — 바깥 로그의 따옴표 하나가 짝을 흐트러뜨리지 않게
  let 마지막결과 = null;
  let 깊이 = 0, 시작 = -1, 문자열 = false, 탈출 = false;
  for (let i = 0; i < 글.length; i++) {
    const c = 글.charCodeAt(i);
    if (문자열) {
      if (탈출) 탈출 = false;
      else if (c === 0x5c) 탈출 = true;          // \
      else if (c === 0x22) 문자열 = false;       // "
      else if (c === 0x0a) { 문자열 = false; 깊이 = 0; 시작 = -1; }   // JSON 문자열에는 날 줄바꿈이 없다 — 깨진 덩어리를 버리고 다시 찾는다
      continue;
    }
    // 줄 첫 칸의 { 는 새 덩어리다 — 앞 로그 줄의 닫히지 않은 { 를 버린다(JSON.stringify 들여쓰기 안의 {는 첫 칸에 오지 않는다)
    // 단, 앞선 비공백 문자가 JSON 값 시작 앞 문자(: , [ {)면 여러 줄 JSON의 내부 객체라 이어서 센다
    if (c === 0x7b && 깊이 > 0 && (i === 0 || 글.charCodeAt(i - 1) === 0x0a)) {
      const prev = 글.slice(0, i).trimEnd().slice(-1);
      if (!':,[{'.includes(prev)) 깊이 = 0;
    }
    if (c === 0x7b) { if (깊이 === 0) 시작 = i; 깊이++; }       // {
    else if (c === 0x7d && 깊이 > 0) {                          // }
      깊이--;
      // 최외곽이 닫히는 즉시 "결과" 키가 든 덩어리만 JSON.parse한다 — 후보 창을 두지 않아 뒤에 JSON 로그가 몇 줄이 붙어도 결과를 잃지 않는다(Astra P2 #1 3차)
      if (깊이 === 0) {
        const 조각 = 글.slice(시작, i + 1);
        if (조각.includes('"결과"')) { try { const j = JSON.parse(조각); if (맞나(j)) 마지막결과 = j; } catch {} }
      }
    } else if (c === 0x22 && 깊이 > 0) 문자열 = true;
  }
  return 마지막결과;
}

/** 바로올리기 가볍게를 따로 띄워 JSON 결과를 받는다. 시간 한도(기본 90초)가 있고 무슨 일이 있어도 던지지 않는다 */
function 가볍게띄우기(나, 실행, 옵션 = {}) {
  const r = spawnSync(process.execPath, [옵션.가볍게도구 || path.join(__dirname, '바로올리기.js'), '가볍게', ...(실행 ? ['--실행'] : []), '--json'],
    { cwd: 나, encoding: 'utf8', env: git밖환경(), windowsHide: true, maxBuffer: 16 * 1024 * 1024, timeout: 옵션.가볍게시간한도 || 90_000 });
  if (r.error && r.error.code === 'ETIMEDOUT') return { 결과: '멈춤', 이유: '가볍게 시간 초과' };
  if (r.error) return { 결과: '멈춤', 이유: `가볍게를 띄우지 못했다 — ${r.error.message}` };
  // 멈춤 · 실패도 종료 1로 JSON을 낸다 — 종료 코드보다 JSON을 먼저 믿는다
  const j = 가볍게응답읽기(r.stdout);
  if (j) return j;
  const 글 = String(r.stderr || r.stdout || '').trim().split('\n').slice(-3).join(' ');
  return { 결과: '멈춤', 이유: `가볍게 결과를 읽지 못했다(종료 ${r.status}) — ${글 || '출력 없음'}` };
}

/** Git이 참으로 읽는 꼴(true · yes · on · 1)인가 — `--bool`이 이미 true로 바꿔 주지만 한 번 더 맞춘다 */
function 참인가(값) { return /^(?:true|yes|on|1)$/i.test(String(값 || '').trim()); }

/**
 * 이 사본이 이미 가볍게 됐는가. 공용 .git/config의 core.sparseCheckout(local 범위)은 새 사본에도 비쳐 보여 쓰지 않는다.
 *   (a) 이 사본 git 폴더에 synk-light-done 표식이 있거나
 *   (b) 이 사본 전용 설정(--worktree)이 참이고, 이 사본의 sparse 무늬 파일에 규칙이 한 줄 이상 있을 때
 */
function 이미가볍게함(나) {
  try { if (fs.existsSync(path.join(git폴더(나), 가볍게표식이름))) return true; } catch {}
  let 켜짐 = '';
  try { 켜짐 = git(나, ['config', '--worktree', '--bool', '--get', 'core.sparseCheckout']).trim(); } catch {}   // 없으면 종료 1 · worktreeConfig가 꺼져 있으면 오류
  if (!참인가(켜짐)) return false;
  try {
    const 무늬파일 = path.resolve(나, git(나, ['rev-parse', '--git-path', 'info/sparse-checkout']).trim());
    return fs.readFileSync(무늬파일, 'utf8').split(/\r?\n/).some((줄) => 줄.trim() && !줄.trim().startsWith('#'));
  } catch { return false; }
}

function 가볍게표식쓰기(나) {
  try { fs.writeFileSync(path.join(git폴더(나), 가볍게표식이름), `${JSON.stringify({ 시각: new Date().toISOString() })}\n`); } catch {}   // 표식을 못 써도 들기는 막지 않는다
}

/** 비영상 오리진 사본만 가볍게 — 끔 · 이미 함 · 실행 결과. 들기를 막지 않는다 */
function 들기가볍게(나, 옵션) {
  if (process.env.SYNK_LIGHT_OFF) return { 결과: '끔' };
  try {
    const 실행 = Boolean(옵션.실행);
    if (이미가볍게함(나)) {
      // 훅이 만들 때 이미 뺀 사본도 표식을 남긴다 — 뒤에 --되살림으로 다 꺼내도 다시 빼지 않게
      if (실행) 가볍게표식쓰기(나);
      return { 결과: '이미 가볍게 함' };
    }
    const r = (옵션.가볍게실행 || 가볍게띄우기)(나, 실행, 옵션);
    const 결과 = r && typeof r.결과 === 'string' ? r : { 결과: '멈춤', 이유: '가볍게 결과가 비었다' };
    if (실행 && 결과.결과 === '가볍게 함') 가볍게표식쓰기(나);
    return 결과;
  } catch (e) {
    return { 결과: '멈춤', 이유: `가볍게 중 오류 — ${e && e.message ? e.message : e}` };
  }
}
/** 이 작업본의 git 폴더 — .git 파일(gitdir: …)이나 폴더를 바로 읽는다. 남은사본이 사본 수십 개마다 git을 띄우지 않게(12-02). 꼴이 다르면 git에 묻는다 */
function git폴더(폴더) {
  const 점git = path.join(폴더, '.git');
  try {
    if (fs.statSync(점git).isDirectory()) return 점git;
    const m = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(점git, 'utf8'));
    if (m) { const 자리 = path.resolve(폴더, m[1]); if (fs.existsSync(자리)) return 자리; }
  } catch {}
  return path.resolve(폴더, git(폴더, ['rev-parse', '--git-dir']).trim());
}
function 회차표시자리(폴더) { return path.join(git폴더(폴더), 회차표시이름); }
/** 표시 읽기 — 표시가 없으면 null. 있는데 못 읽거나 꼴이 다르면 {}(회차 사본으로는 보되 끝난 사본으로는 안 본다) */
function 회차표시읽기(폴더) {
  let 자리;
  try { 자리 = 회차표시자리(폴더); } catch { return null; }
  let 글;
  try { 글 = fs.readFileSync(자리, 'utf8'); } catch (e) { return e.code === 'ENOENT' ? null : {}; }
  try { const 값 = JSON.parse(글); return 값 && typeof 값 === 'object' && !Array.isArray(값) ? 값 : {}; } catch { return {}; }
}
/** 옆 이름에 다 쓴 뒤 바꿔 끼운다 — 다른 회차의 `남은사본`이 반쯤 쓴 표시를 읽지 않게(같은 폴더라 한 번에 바뀐다) */
function 회차표시쓰기(폴더, 값) {
  const 자리 = 회차표시자리(폴더), 임시 = `${자리}.${process.pid}.tmp`;
  try { fs.writeFileSync(임시, `${JSON.stringify(값)}\n`); fs.renameSync(임시, 자리); }
  finally { fs.rmSync(임시, { force: true }); }
}
/** `끝`과 같은 미커밋 판정 — 추적 파일 바뀜 · 새 파일(무시되지 않은 것) */
function 미커밋들(나) {
  return git(나, ['status', '--porcelain=v1', '-z', '--untracked-files=all']).split('\0').filter(Boolean)
    .filter((l) => /^[ MTADRCU?!]{2} /.test(l)).map((l) => l.slice(3));
}
/**
 * git 밖 docs/마케팅 결과물의 지금 모습 — 정렬한 [경로, 크기, mtime ns, ctime ns](글자). 그새 사라진 파일이 있으면 null. 링크는 뺀다(`끝`이 지운다).
 * ctime은 덮어쓰기 · 시각 되돌리기(utimes) · 이름 바꾸기 · 덮어 복사에 바뀌고 읽기에는 안 바뀐다(11-10 NTFS 실측, Linux도 같다). 폴더째 옮겨 온 파일은 경로가 새로 생긴다.
 */
function 결과물모습(폴더) {
  const 줄 = [];
  for (const p of git밖(폴더).파일) {
    let st;
    try { st = fs.lstatSync(path.join(폴더, p), { bigint: true }); } catch { return null; }
    줄.push([p, String(st.size), String(st.mtimeNs), String(st.ctimeNs)]);
  }
  return 줄;
}
/**
 * 끝난 앱 사본이 그 뒤로 그대로인가 — `끝`이 다시 봐도 「지워도 됨」일 만큼 그대로면 다음 회차가 건질 것이 없다(끝난 사본 20개쯤을 회차마다 다시 해시하지 않는다).
 * `끝`이 넘기기 전에 찍은 결과물 모습과 지금이 똑같고 · 미커밋이 없고 · origin에 없는 커밋이 없고 · docs/마케팅 밖 결과물이 없을 때만 그렇다(싼 것부터 — 모습이 다르면 git을 부르지 않는다).
 * 같은 세션이 다시 일을 이으면(사용자 답 · 깨우기) 그 가운데 하나가 달라진다. 못 재거나 표시가 망가졌으면 그대로가 아니라고 본다(11-10 Fable 설계 검토 「맞음」, 현장 노트 윈도우_셸).
 */
function 끝난뒤그대로인가(폴더, 표시) {
  const 끝 = 표시 && 표시.끝;
  if (!끝 || !Array.isArray(끝.파일)) return false;
  try {
    const 지금 = 결과물모습(폴더);
    if (지금 === null || JSON.stringify(지금) !== JSON.stringify(끝.파일)) return false;
    if (git(폴더, ['rev-list', '-n', '1', 'HEAD', '--not', '--remotes=origin']).trim()) return false;
    if (미커밋들(폴더).length) return false;
    return 안넘긴결과물(폴더, 공용작업본(폴더)).length === 0;
  } catch { return false; }
}

/** git에 등록된 작업본 — [{ 폴더, 머리, 가지 }]. 떨어진 머리면 가지가 null */
function 등록사본(메인) {
  const 목록 = [];
  let 지금 = null;
  for (const 줄 of git(메인, ['worktree', 'list', '--porcelain']).split('\n')) {
    const 글 = 줄.replace(/\r$/, '');
    if (글.startsWith('worktree ')) { 지금 = { 폴더: path.resolve(글.slice(9).trim()), 머리: null, 가지: null }; 목록.push(지금); }
    else if (지금 && 글.startsWith('HEAD ')) 지금.머리 = 글.slice(5).trim();
    else if (지금 && 글.startsWith('branch ')) 지금.가지 = 글.slice(7).trim().replace(/^refs\/heads\//, '');
  }
  return 목록;
}

/**
 * 사본 자리에 있어야 하는 링크 — 저장소 안 사본과 같은 길로 찾게 한다. 사본의 `..`가 이 자리다.
 * node_modules: Node가 위로 걸어 찾는다 · SYNK-talk: ../SYNK-talk · SYNK-worktrees: ../SYNK-worktrees/… (없으면 숙제 첨삭 시험 3건이 빨강 없이 건너뛴다)
 * 다른 곳을 가리키면 손대지 않고 알린다 — 회차를 막을 일은 아니다.
 */
function 옆링크맞추기(자리, 메인, 실행) {
  const 줄 = [];
  for (const [이름, 대상] of [['node_modules', path.join(메인, 'node_modules')], ['SYNK-talk', path.resolve(메인, '..', 'SYNK-talk')], ['SYNK-worktrees', path.resolve(메인, '..', 'SYNK-worktrees')]]) {
    const 링크 = path.join(자리, 이름);
    let st = null;
    try { st = fs.lstatSync(링크); } catch {}
    if (st) {
      const 읽음 = st.isSymbolicLink() ? 링크대상(링크) : null;
      줄.push({ 이름, 상태: 읽음 && 같은길(path.resolve(자리, 읽음), 대상) ? '있음' : '다른 곳을 가리킴 — 손대지 않음' });
    } else if (!fs.existsSync(대상)) {
      줄.push({ 이름, 상태: '대상 없음' });
    } else if (!실행) {
      줄.push({ 이름, 상태: '만들 것' });
    } else {
      // 같이 뜬 회차가 먼저 만들었으면 그것을 쓴다
      try { fs.symlinkSync(대상, 링크, 'junction'); 줄.push({ 이름, 상태: '만듦' }); }
      catch (e) { if (e.code !== 'EEXIST') throw e; 줄.push({ 이름, 상태: '있음' }); }
    }
  }
  return 줄;
}

/**
 * 남은사본 한 번 동안 사본별 무시 목록을 한 번만 받는다(12-02) — 끝난뒤그대로인가와 넘기기가 같은 사본에 같은 목록을 다시 물었다.
 * 무시 목록은 작업본 전체를 걸어 바쁜 PC에서 한 번에 5~30초 걸린다. 남은사본은 남의 사본을 읽고 공용 쪽으로 복사만 해서 그동안 사본 쪽 목록이 바뀌지 않는다.
 * `끝`은 쓰지 않는다 — 넘기는 동안 새로 생긴 파일을 넘기지 않은 채 「지워도 됨」을 내면 안 된다.
 */
let 목록기억 = null;
/** git 밖 항목 목록(같은 항목을 두 번 내기도 한다 — Windows Git 2.55, 무시된 파일) */
function 무시항목(나, 아래 = null) {
  const 열쇠 = `${path.resolve(나).toLowerCase()}\0${아래 || ''}`;
  if (목록기억 && 목록기억.has(열쇠)) return 목록기억.get(열쇠);
  const r = git(나, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory', ...(아래 ? ['--', 아래] : [])]);
  const 목록 = [...new Set(r.split('\0').filter(Boolean).map((x) => x.replace(/\/$/, '')))];
  if (목록기억) 목록기억.set(열쇠, 목록);
  return 목록;
}

/** 편 폴더 안에서도 넘기지 않는 폴더 — 도구가 다시 만드는 캐시다. 넘길 결과물로 세면 공용 쪽이 더 새것일 때 끝난 사본이 「남은 것 있음」으로 남는다(11-15, 7.7GiB 사본이 .pyc 하나로 남음) */
const 넘기지않는폴더 = new Set(['node_modules', '__pycache__']);

/** docs/마케팅 아래 git 밖 항목 — { 파일: [상대 경로], 링크: [상대 경로] }. 무시된 폴더는 걸어 들어가되 링크 · node_modules · __pycache__는 들어가지 않는다 */
function git밖(나, 아래 = 넘길곳) {
  if (!fs.existsSync(path.join(나, 아래))) return { 파일: [], 링크: [] };
  const 파일 = [], 링크 = [];
  const 걷기 = (상대) => {
    const 절대 = path.join(나, 상대);
    let st;
    try { st = fs.lstatSync(절대); } catch { return; }
    if (st.isSymbolicLink()) { 링크.push(상대); return; }
    if (st.isDirectory()) {
      if (넘기지않는폴더.has(path.basename(상대))) return;
      for (const d of fs.readdirSync(절대)) 걷기(path.posix.join(상대, d));
      return;
    }
    if (st.isFile()) 파일.push(상대);
  };
  for (const e of 무시항목(나, 아래)) 걷기(e);
  return { 파일: [...new Set(파일)].sort(), 링크: [...new Set(링크)].sort() };
}

function 링크대상(절대) {
  try { return fs.readlinkSync(절대); } catch { return null; }
}

/**
 * 해시 기억(12-02) — 30분 넘게 그대로인 파일의 sha256을 경로 · 크기 · mtime ns · ctime ns · 아이노드로 기억한다.
 * 들기가 회차마다 남은 사본 십여 개의 영상 수 GB를 다시 읽어 5분을 넘겼다(04:20 회차). 다섯 값 가운데 하나라도 다르면 다시 읽는다 —
 * 덮어쓰기 · 시각 되돌리기 · 옮겨 오기는 ctime이나 경로 · 아이노드가 달라진다(끝난뒤그대로인가와 같은 근거). 최근 30분 안에 쓴 파일은 기억하지도 꺼내지도 않는다.
 * 자리는 공용 git 폴더의 synk-sched-hash.json(작업본에 안 보이고 올라가지 않는다). SYNK_SCHED_HASH_CACHE로 다른 파일을 줄 수 있다(시험 · 재기).
 * 바깥 함수(들기 · 넘기기 · 끝 · 남은사본)가 한 번 열고 끝에 한 번 쓴다. 기억이 열려 있지 않으면(하나넘기기를 바로 부를 때) 매번 읽는다.
 */
const 해시기억이름 = 'synk-sched-hash.json';
const 기억보관ms = 14 * 24 * 60 * 60_000;
let 지금기억 = null;
function 해시기억자리(메인) {
  if (process.env.SYNK_SCHED_HASH_CACHE) return path.resolve(process.env.SYNK_SCHED_HASH_CACHE);
  const 점git = path.join(메인, '.git');
  try { return fs.statSync(점git).isDirectory() ? path.join(점git, 해시기억이름) : null; } catch { return null; }
}
function 해시기억읽기(자리) {
  try { const 값 = JSON.parse(fs.readFileSync(자리, 'utf8')); return 값 && typeof 값 === 'object' && !Array.isArray(값) ? 값 : {}; } catch { return {}; }
}
/** 바깥 함수의 몸을 해시 기억과 함께 돈다 — 안쪽에서 다시 불리면(들기 → 남은사본 → 넘기기) 연 기억을 그대로 쓴다 */
function 기억과함께(메인, f) {
  if (지금기억) return f();
  const 자리 = 해시기억자리(메인);
  지금기억 = { 자리, 표: 자리 ? 해시기억읽기(자리) : {}, 바뀜: false };
  try { return f(); } finally {
    const 기억 = 지금기억;
    지금기억 = null;
    if (기억.자리 && 기억.바뀜) 해시기억쓰기(기억);
  }
}
/** 같이 도는 회차가 그새 쓴 것과 합쳐 옆 이름에 다 쓴 뒤 바꿔 끼운다. 못 쓰면 다음에 다시 읽을 뿐이라 멈추지 않는다 */
function 해시기억쓰기(기억) {
  const 지금 = Date.now();
  const 표 = { ...해시기억읽기(기억.자리), ...기억.표 };
  for (const [k, v] of Object.entries(표)) if (!Array.isArray(v) || v.length !== 6 || 지금 - v[5] > 기억보관ms) delete 표[k];
  const 임시 = `${기억.자리}.${process.pid}.tmp`;
  try { fs.writeFileSync(임시, JSON.stringify(표)); fs.renameSync(임시, 기억.자리); } catch {} finally { fs.rmSync(임시, { force: true }); }
}
function 해시열쇠(파일) { const p = path.resolve(파일); return process.platform === 'win32' ? p.toLowerCase() : p; }
/** 기억할 만큼 오래 그대로인 파일의 모습 — [크기, mtime ns, ctime ns, 아이노드](글자). 최근 30분 안에 바뀌었으면 null */
function 굳은모습(파일) {
  const st = fs.statSync(파일, { bigint: true });
  const 바뀐때 = Number((st.mtimeNs > st.ctimeNs ? st.mtimeNs : st.ctimeNs) / 1_000_000n);
  if (Date.now() - 바뀐때 < 쓰는중ms) return null;
  return [String(st.size), String(st.mtimeNs), String(st.ctimeNs), String(st.ino)];
}

function 해시(파일) {
  if (!지금기억) return 해시읽기(파일);
  const 열쇠 = 해시열쇠(파일);
  let 모습 = null;
  try { 모습 = 굳은모습(파일); } catch {}
  const 있던 = 지금기억.표[열쇠];
  if (모습 && Array.isArray(있던) && 있던.length === 6 && 모습.every((x, i) => x === 있던[i])) {
    // 쓴 날을 하루에 한 번만 고친다 — 매 회차 기억 파일을 다시 쓰지 않게
    if (Date.now() - 있던[5] > 24 * 60 * 60_000) { 있던[5] = Date.now(); 기억더하기(열쇠, 있던); }
    return 있던[4];
  }
  const 값 = 해시읽기(파일);
  // 읽는 동안 바뀌지 않았을 때만 기억한다
  let 뒤 = null;
  try { 뒤 = 굳은모습(파일); } catch {}
  if (모습 && 뒤 && 모습.every((x, i) => x === 뒤[i])) 기억더하기(열쇠, [...모습, 값, Date.now()]);
  return 값;
}
/** 새로 기억한 것은 따로도 적는다 — 일꾼(사본들보기)이 본 것을 바깥 기억에 돌려준다 */
function 기억더하기(열쇠, 값) {
  지금기억.표[열쇠] = 값;
  지금기억.바뀜 = true;
  if (지금기억.새것) 지금기억.새것[열쇠] = 값;
}

function 해시읽기(파일) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(파일, 'r');
  try {
    const 칸 = Buffer.alloc(1024 * 1024);
    for (let n = fs.readSync(fd, 칸); n > 0; n = fs.readSync(fd, 칸)) h.update(칸.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

/** 공용 쪽을 어떻게 할지 — 같음 · 공용이 더 새것 · 새로 · 바꿈 */
function 판단(원본, 대상) {
  const s = fs.statSync(원본);
  let d = null;
  try { d = fs.statSync(대상); } catch { return { 할일: '새로', s }; }
  // 크기가 같으면 내용까지 본다 — 크기 · 시각만 같은 다른 판을 「같음」으로 보면 워크트리를 지울 때 새 판을 잃는다
  if (d.size === s.size && 해시(원본) === 해시(대상)) return { 할일: '같음', s, d };
  return { 할일: d.mtimeMs >= s.mtimeMs ? '공용이 더 새것' : '바꿈', s };
}

/** 옆 이름을 먼저 차지한 쪽만 그 파일을 넘긴다 — 파일 하나의 차례표다. 남의 옆 이름은 지우지 않는다(회수 경쟁을 만든다). 차지했으면 true */
function 옆이름차지(원본, 임시) {
  try { fs.copyFileSync(원본, 임시, fs.constants.COPYFILE_EXCL); return true; } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    return false;
  }
}

/** 한 파일을 공용 쪽으로. 돌려주는 값: 복사 · 바꿈 · 같음 · 공용이 더 새것 · 열려 있음. 검사뒤는 시험용 — 판단과 바꾸기 사이 */
function 하나넘기기(원본, 대상, 실행, { 검사뒤 = null, 검사시각 = null } = {}) {
  const 앞 = 판단(원본, 대상);
  if (앞.할일 === '같음') {
    // 검사 기록은 수정 시각까지 대조한다(작업실예약 checkedFile) — 같은 내용을 다시 굽고 다시 검사했으면 공용 쪽 시각을 맞춘다.
    // 기록이 이 원본을 검사한 것일 때만(기록 시각 = 원본 시각): 공용 영상을 복사해 왔을 뿐이거나 검사 뒤 바꾼 영상에 검사받은 시각을 달아 주면 관문이 뚫린다
    const 기록 = 실행 && 앞.d && 검사시각 ? 검사시각() : null;
    if (기록 && 기록.getTime() === Math.trunc(앞.s.mtimeMs) && 기록.getTime() !== Math.trunc(앞.d.mtimeMs)) fs.utimesSync(대상, 앞.s.atime, 기록);
    return '같음';
  }
  if (앞.할일 === '공용이 더 새것') return 앞.할일;
  if (!실행) return 앞.할일 === '새로' ? '복사' : '바꿈';
  fs.mkdirSync(path.dirname(대상), { recursive: true });
  // 옆 이름에 복사를 끝낸 뒤 바꿔 끼운다 — 도중에 실패해도 공용 쪽 옛 판이 남고, 반쯤 복사한 영상을 내놓지 않는다
  const 임시 = `${대상}.예약사본`;
  if (!옆이름차지(원본, 임시)) return '열려 있음';
  let 바꿔끼움 = false; // 바꿔 끼운 뒤의 옆 이름은 이미 내 것이 아니다 — 그 자리는 다음 회차가 차지했을 수 있어 지우지 않는다
  try {
    fs.utimesSync(임시, 앞.s.atime, 앞.s.mtime);
    if (검사뒤) 검사뒤();
    // 판단한 뒤 다른 손(잠금 밖의 사람 · 도구)이 공용 쪽을 더 새 판으로 바꿨으면 덮지 않는다
    const 뒤 = 판단(원본, 대상);
    if (뒤.할일 === '같음' || 뒤.할일 === '공용이 더 새것') return 뒤.할일;
    // 공용 쪽을 누가 열어 두면(예약큐가 올리는 중 등) Windows에서 바꿀 수 없다 — 멈추지 않고 남은 것으로 알린다
    try { fs.renameSync(임시, 대상); 바꿔끼움 = true; } catch (e) { if (['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) return '열려 있음'; throw e; }
  } finally { if (!바꿔끼움) fs.rmSync(임시, { force: true }); }
  return 앞.할일 === '새로' ? '복사' : '바꿈';
}

/** 이 워크트리 준비.json의 검사 기록에 적힌 그 파일의 수정 시각(Date) — 편 폴더 · 게시 폴더 · 저장소 어느 기준 경로로 적혔든 찾는다. 없으면 null */
function 검사기록시각(나, 상대) {
  const m = /^docs\/마케팅\/([^/]+)\/(.+)$/.exec(상대);
  if (!m) return null;
  const [, 편, 편안쪽] = m;
  try {
    const 준비 = JSON.parse(fs.readFileSync(path.join(나, 넘길곳, 편, '게시', '준비.json'), 'utf8').trimStart());
    const 후보 = new Set([상대, 편안쪽, 편안쪽.replace(/^게시\//, '')]);
    const 줄 = ((준비.검사 && 준비.검사.파일) || []).find((f) => 후보.has(f.경로));
    const 때 = 줄 && new Date(줄.수정);
    return 때 && !Number.isNaN(때.getTime()) ? 때 : null;
  } catch { return null; }
}

function 넘기기(옵션 = {}) {
  const { 나, 메인 } = 짝(옵션.저장소 || process.cwd());
  return 기억과함께(메인, () => 넘기기몸(나, 메인, 옵션));
}
function 넘기기몸(나, 메인, 옵션) {
  const { 파일, 링크 } = git밖(나);
  const 셈 = {};
  const 공용이더새것 = [];
  const 열려있음 = [];
  const 지금 = Date.now();
  for (const p of 파일) {
    const 원본 = path.join(나, p);
    const 결과 = 옵션.쓰는중건너뜀 && 지금 - fs.statSync(원본).mtimeMs < 쓰는중ms ? '쓰는 중' : 하나넘기기(원본, path.join(메인, p), 옵션.실행, { 검사시각: () => 검사기록시각(나, p) });
    셈[결과] = (셈[결과] || 0) + 1;
    if (결과 === '공용이 더 새것') 공용이더새것.push(p);
    if (결과 === '열려 있음') 열려있음.push(p);
  }
  const 링크들 = [];
  for (const p of 링크) {
    const 읽은링크 = 링크대상(path.join(나, p));
    let 대상 = 읽은링크 && path.resolve(path.dirname(path.join(나, p)), 읽은링크);
    // 워크트리 안을 가리키는 링크는 공용 쪽 같은 자리로 — 워크트리를 지우면 끊긴다
    const 안쪽 = 대상 && path.relative(나, 대상);
    if (대상 && 안쪽 && !안쪽.startsWith('..') && !path.isAbsolute(안쪽)) 대상 = path.join(메인, 안쪽);
    const 공용쪽 = path.join(메인, p);
    let 있음 = false;
    try { fs.lstatSync(공용쪽); 있음 = true; } catch {}
    if (!있음 && 대상 && 옵션.실행) {
      fs.mkdirSync(path.dirname(공용쪽), { recursive: true });
      fs.symlinkSync(대상, 공용쪽, 'junction');
    }
    링크들.push({ 경로: p, 대상, 공용: 있음 ? '있음' : (대상 ? (옵션.실행 ? '만듦' : '만들 것') : '대상 모름') });
  }
  return { 결과: 옵션.실행 ? '넘김' : '미리 보기', 워크트리: 나, 공용작업본: 메인, 파일: 파일.length, 셈, 공용이더새것, 열려있음, 링크: 링크들 };
}

/** 워크트리 안 git 밖 링크(junction · symlink)를 링크만 지운다 — 대상은 건드리지 않는다 */
function 링크끊기(나) {
  const 끊음 = [];
  const 걷기 = (상대, 깊이) => {
    const 절대 = path.join(나, 상대);
    let st;
    try { st = fs.lstatSync(절대); } catch { return; }
    if (st.isSymbolicLink()) { fs.unlinkSync(절대); 끊음.push(상대); return; }
    if (st.isDirectory() && 깊이 < 12 && !['.git', 'node_modules'].includes(path.basename(상대))) for (const d of fs.readdirSync(절대)) 걷기(path.posix.join(상대, d), 깊이 + 1);
  };
  for (const e of 무시항목(나)) 걷기(e, 0);
  return 끊음;
}

/** 이 사본 안을 가리키는가 — 공용 쪽 보존 폴더가 링크로 이 사본을 가리키면 「보존됨」이 사본 자신이라 지우면 잃는다 */
function 사본안인가(나, 절대) {
  let 진짜;
  try { 진짜 = fs.realpathSync.native(절대); } catch { return true; }
  let 내진짜;
  try { 내진짜 = fs.realpathSync.native(나); } catch { 내진짜 = 나; }
  const 안쪽 = path.relative(내진짜, 진짜);
  // 첫 조각이 정확히 「..」일 때만 밖이다 — 「..qa」처럼 점 둘로 시작하는 이름의 하위 폴더는 안쪽이다(11-17 GPT GA1)
  return !path.isAbsolute(안쪽) && 안쪽.split(/[\\/]/)[0] !== '..';
}

/**
 * 공용 작업본에 이 파일과 바이트가 같은 사본이 있는가(11-17). 앱은 깨끗한 사본을 다음 세션에 다시 주어, 앞 세션의 git 밖 qa 화면이 남는다
 * (현장 노트 AI_CLI 「보관한 깨끗한 워크트리는 재사용 풀로」). 공용 쪽 같은 자리에 다른 판이 있으면 덮지 않고 옆 보존 폴더에 복사해 두는데,
 * 그 뒤 사본 쪽을 지우지 않아도(예약 회차에서는 지우기가 판정기에 막힌다) 잃는 것이 없으니 「남은 것」으로 세지 않는다.
 * 찾는 자리: 같은 경로 · 그 위 어느 폴더 A 아래의 `A/앞판_…/<A 아래 나머지>` · `A/<다음 폴더>_앞판_…/<그 아래 나머지>`. 크기가 같을 때만 해시를 잰다.
 */
function 공용에보존됨(나, 메인, 상대, 목록캐시 = new Map()) {
  const 원본 = path.join(나, 상대);
  let 크기;
  try { 크기 = fs.statSync(원본).size; } catch { return false; }
  let 내해시 = null;
  const 같은가 = (후보) => {
    let st;
    try { st = fs.statSync(후보); } catch { return false; }
    if (!st.isFile() || st.size !== 크기 || 사본안인가(나, 후보)) return false;
    try { 내해시 = 내해시 || 해시(원본); return 해시(후보) === 내해시; } catch { return false; }
  };
  if (같은가(path.join(메인, 상대))) return true;
  const 조각 = 상대.split('/');
  // i = 조각.length - 1이면 위 = 파일이 든 폴더다(그 안 「앞판_…」) — 그때 「다음」은 파일 이름이라 옆 꼴은 보지 않는다
  for (let i = 0; i < 조각.length; i++) {
    const 위 = 조각.slice(0, i).join('/'), 다음 = i < 조각.length - 1 ? 조각[i] : null;
    let 이름들 = 목록캐시.get(위);
    if (이름들 === undefined) {
      try { 이름들 = fs.readdirSync(path.join(메인, 위)); } catch { 이름들 = null; }
      목록캐시.set(위, 이름들);
    }
    if (!이름들) break; // 공용 쪽에 이 폴더가 없으면 그 아래 보존 폴더도 없다
    for (const 이름 of 이름들) {
      if (이름.startsWith('앞판_') && 같은가(path.join(메인, 위, 이름, ...조각.slice(i)))) return true;
      if (다음 && 이름.startsWith(`${다음}_앞판_`) && 같은가(path.join(메인, 위, 이름, ...조각.slice(i + 1)))) return true;
    }
  }
  return false;
}

const 시험그림확장자 = /\.(png|jpe?g|webp|avif|gif)$/i;
const 시험파일꼴 = /(\.test\.[cm]?[jt]s|[._]test\.py)$/;
/** 경로 이름에 드는 글자 한 자(정규식 조각) */
const 경로글자 = '[\\p{L}\\p{N}_.\\-]';

/**
 * 시험이 다시 만드는 qa 화면 그림인가 — 가장 가까운 qa 폴더 안의 추적되는 시험 파일이 그림이 든 폴더를 글자 그대로 적고 있을 때만이다.
 * 적는 꼴은 저장소 기준 경로(`experiences/synk-world-app/qa/push-reminders-20261022/browser`) 또는 `qa/<그 아래 폴더>`다.
 * 날짜별 점검 폴더의 증빙 화면(docs/_ops/qa 같은 것)은 시험이 다시 만들지 않아 여기 들지 않는다(11-19 Fable 검수 P1). 시험 파일은 캐시에 qa 폴더별로 담는다.
 */
function 시험이만드는그림(나, 상대, 캐시) {
  if (!시험그림확장자.test(상대)) return false;
  const 조각 = 상대.split('/');
  const i = 조각.lastIndexOf('qa');
  if (i < 0 || i >= 조각.length - 2) return false; // qa 바로 아래 그림은 어느 시험 것인지 모른다
  const qa폴더 = 조각.slice(0, i + 1).join('/');
  let 글들 = 캐시.get(qa폴더);
  if (글들 === undefined) {
    글들 = [];
    try {
      for (const f of git(나, ['ls-files', '-z', '--', qa폴더]).split('\0').filter(Boolean)) {
        if (!시험파일꼴.test(f)) continue;
        try { 글들.push(fs.readFileSync(path.join(나, f), 'utf8')); } catch {}
      }
    } catch {}
    캐시.set(qa폴더, 글들);
  }
  const 그림폴더 = 조각.slice(0, -1).join('/'), 짧게 = `qa/${조각.slice(i + 1, -1).join('/')}`;
  // 적힌 경로가 이 폴더에서 끝나야 한다 — 「…/browser」를 적은 시험이 그 위 폴더(push-reminders-20261022/)나 이름 앞부분만 같은 폴더(push/)를 찍는 것은 아니다(11-19 Fable 재검수 P1).
  // 짧은 꼴은 왼쪽도 끊겨 있어야 한다(다른 앱의 …/qa/<같은 이름>이 아니게)
  const 틀 = (경로, 왼쪽) => new RegExp(`(?<!${왼쪽})${경로.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!${경로글자}|/${경로글자})`, 'u');
  const 긴틀 = 틀(그림폴더, 경로글자), 짧은틀 = 틀(짧게, `${경로글자}|/`);
  return 글들.some((글) => 긴틀.test(글) || 짧은틀.test(글));
}

/** 공용 작업본 안의 진짜 자리인가 — 링크를 따라간 끝이 공용 작업본 밖(사본 자리 등)이거나 .claude/worktrees(회차 사본) 안이면 곧 지워질 수 있어 판으로 치지 않는다(11-19 Fable 검수 P3) */
function 공용안인가(메인, 절대) {
  let 진짜, 메인진짜;
  try { 진짜 = fs.realpathSync.native(절대); 메인진짜 = fs.realpathSync.native(메인); } catch { return false; }
  const 안쪽 = path.relative(메인진짜, 진짜);
  if (!안쪽 || path.isAbsolute(안쪽)) return false;
  const [첫, 둘 = ''] = 안쪽.split(/[\\/]/);
  return 첫 !== '..' && !(첫.toLowerCase() === '.claude' && 둘.toLowerCase() === 'worktrees');
}

/**
 * 사본 쪽을 지워도 잃지 않는 까닭 — 없으면 null(11-19 유호님 「저절로 지워」).
 * ① 시험캐시를 주면(docs/마케팅 밖 결과물만) 시험이 다시 만드는 qa 화면 그림이다(시험이만드는그림). 공용 쪽에 없어도 시험을 다시 돌리면 또 만든다.
 * ② 공용 작업본 같은 자리의 판이 이 파일보다 나중에 쓰였다 — 공용 쪽이 공용 작업본 안의 비지 않은 보통 파일이고, 30분 넘게 그대로이며(굽는 중이거나 굽다 죽은 판이 아니게),
 *    수정 시각이 이 파일의 수정 시각과 ctime 둘 다보다 늦다. ctime까지 보는 까닭: 새 내용을 쓰고 수정 시각만 옛날로 되돌린 파일은 ctime이 그때로 바뀌어 옛 판으로 보지 않는다.
 *    시각이 같으면 어느 쪽이 새것인지 몰라 남긴다. 지금은 시험용이다.
 */
function 지워도잃지않음(나, 메인, 상대, { 시험캐시 = null, 지금 = Date.now() } = {}) {
  if (시험캐시 && 시험이만드는그림(나, 상대, 시험캐시)) return '시험이 다시 만드는 qa 화면 그림';
  const 공용쪽 = path.join(메인, 상대);
  let 공용, 내것;
  try { 공용 = fs.statSync(공용쪽); 내것 = fs.statSync(path.join(나, 상대)); } catch { return null; }
  if (!공용.isFile() || 공용.size === 0 || !공용안인가(메인, 공용쪽)) return null;
  if (지금 - 공용.mtimeMs < 쓰는중ms) return null;
  if (공용.mtimeMs > Math.max(내것.mtimeMs, 내것.ctimeMs)) return '공용 작업본 같은 자리에 더 새 판이 있음';
  return null;
}

/**
 * docs/마케팅 밖 git 밖 자리의 결과물 — 넘기지 않으므로 지우면 잃는다(.tmp · node_modules · 빌드 결과는 빼고). { 남김: [경로], 버림: [{ 경로, 까닭 }] }
 * 메인(공용 작업본)을 주면 거기에 바이트가 같은 사본이 있는 것은 뺀다(공용에보존됨). 지워도잃지않음에 걸리는 것은 버림이다.
 */
function 안넘긴결과물나눔(나, 메인 = null, 지금 = Date.now()) {
  const 찾음 = [];
  const 걷기 = (상대) => {
    if (상대 === 넘길곳 || 상대.startsWith(`${넘길곳}/`) || 버리는폴더.has(path.basename(상대))) return;
    let st;
    try { st = fs.lstatSync(path.join(나, 상대)); } catch { return; }
    if (st.isSymbolicLink()) return;
    if (st.isDirectory()) { for (const d of fs.readdirSync(path.join(나, 상대))) 걷기(path.posix.join(상대, d)); return; }
    if (결과물꼴.test(상대)) 찾음.push(상대);
  };
  for (const e of 무시항목(나)) 걷기(e);
  // 무시 목록이 폴더와 그 안 파일을 함께 내면 같은 파일을 두 번 걷는다
  const 목록 = [...new Set(찾음)].sort();
  if (!메인) return { 남김: 목록, 버림: [] };
  const 목록캐시 = new Map(), 시험캐시 = new Map();
  const 남김 = [], 버림 = [];
  for (const p of 목록) {
    if (공용에보존됨(나, 메인, p, 목록캐시)) continue;
    const 까닭 = 지워도잃지않음(나, 메인, p, { 시험캐시, 지금 });
    if (까닭) 버림.push({ 경로: p, 까닭 }); else 남김.push(p);
  }
  return { 남김, 버림 };
}
function 안넘긴결과물(나, 메인 = null) { return 안넘긴결과물나눔(나, 메인).남김; }

function 끝(옵션 = {}) {
  const { 나, 메인 } = 짝(옵션.저장소 || process.cwd());
  return 기억과함께(메인, () => 끝몸(나, 메인, 옵션));
}
function 끝몸(나, 메인, 옵션) {
  const 앱사본 = !이름으로든사본(나);
  // 넘기기 전에 찍는다 — 넘기는 동안이나 그 뒤에 바뀐 것은 이 모습과 달라져 다음 회차가 다시 본다
  const 앞모습 = 옵션.실행 && 앱사본 ? 결과물모습(나) : null;
  const 넘김 = 넘기기({ ...옵션, 저장소: 나 });
  const 지금 = 옵션.지금 ?? Date.now();
  const 밖 = 안넘긴결과물나눔(나, 메인, 지금);
  const 안넘김 = 밖.남김;
  // 공용 쪽이 더 새것이라 안 넘긴 파일 — 공용 쪽 판이 정말 나중에 쓰였으면 버림, 시각이 같거나 되돌린 흔적이 있으면 남은 것
  const 버림 = [], 공용새것남김 = [];
  for (const p of 넘김.공용이더새것) {
    const 까닭 = 지워도잃지않음(나, 메인, p, { 지금 });
    if (까닭) 버림.push({ 경로: p, 까닭 }); else 공용새것남김.push(p);
  }
  버림.push(...밖.버림);
  const 미커밋 = 미커밋들(나);
  let 안올린커밋 = [];
  try { 안올린커밋 = git(나, ['rev-list', '--oneline', 'HEAD', '--not', '--remotes=origin']).split('\n').filter(Boolean); }
  catch (e) { 안올린커밋 = [`확인 못 함 — ${e.message}`]; }
  const 남은것 = [
    ...미커밋.map((p) => `미커밋 ${p}`),
    ...안올린커밋.map((c) => `origin에 없는 커밋 ${c}`),
    ...공용새것남김.map((p) => `공용 쪽이 더 새것이라 안 넘김 ${p}`),
    ...넘김.열려있음.map((p) => `공용 쪽 파일이 열려 있거나 다른 회차가 넘기는 중(잠시 뒤 다시 — 그래도 남으면 공용 쪽 ${p}.예약사본이 죽은 회차가 남긴 것인지 보고 보고한다) ${p}`),
    ...안넘김.map((p) => `docs/마케팅 밖 git 밖 결과물 ${p}`),
  ];
  const 지워도됨 = 옵션.실행 && !남은것.length;
  // 링크는 지울 수 있을 때만 끊는다 — 남은 것을 고쳐 올리려면 node_modules가 있어야 한다
  const 끊은링크 = 지워도됨 ? 링크끊기(나) : [];
  // 앱 사본은 보관될 때까지 살아 있고 같은 세션이 다시 일을 이을 수 있어 표시를 지우지 않는다 — 넘기기 전 모습을 적어 두고, 그 뒤로 그대로일 때만 `남은사본`이 건너뛴다.
  // 표시가 없는 사본(들기를 안 부른 사람 세션)에는 새로 만들지 않는다
  if (지워도됨 && 앱사본 && 앞모습) {
    const 표시 = 회차표시읽기(나);
    if (표시 !== null) { try { 회차표시쓰기(나, { ...표시, 끝: { 때: new Date().toISOString(), 파일: 앞모습 } }); } catch {} }
  }
  const 다음 = !지워도됨 ? null : !앱사본
    ? '→ ExitWorktree remove(discard_changes: true)로 지운다 — 커밋은 모두 origin에 있다'
    : '→ 더 할 일 없다 — 앱이 만든 사본은 세션이 보관될 때 앱이 지운다. 커밋은 모두 origin에 있다';
  // 앞 세션이 남긴 qa 화면 같은 것이면(내가 만들지 않았으면) 지우지 말고 보존만 하면 된다 — 현장 노트 AI_CLI 「보관한 깨끗한 워크트리는 재사용 풀로」
  const 보존안내 = 안넘김.length
    ? `→ docs/마케팅 밖 결과물: 남길 것이면 공용 작업본(${메인})의 같은 자리에 복사하고, 거기 다른 판이 있으면 덮지 말고 그 폴더 안 「앞판_<날짜>」 폴더(또는 옆 「<폴더>_앞판_<날짜>」)에 같은 짜임으로 복사한다. 공용 쪽에 바이트가 같은 사본이 있으면 사본 쪽을 지우지 않아도 남은 것으로 세지 않는다`
    : null;
  return { 결과: 지워도됨 ? '지워도 됨' : 옵션.실행 ? '남은 것 있음' : '미리 보기', 워크트리: 나, 다음, 보존안내, 넘김, 끊은링크, 남은것, 버림 };
}

/**
 * 재사용 사본의 옛 판을 공용 판으로 맞춘다(12-06, 현장 노트 AI_CLI 「보관한 깨끗한 워크트리는 재사용 풀로」).
 * 앱은 보관한 깨끗한 사본을 다음 회차에 다시 준다. 앞 회차가 남긴 docs/마케팅 git 밖 파일 가운데 공용 작업본 같은 자리에 더 늦게 쓴 판이 있는 것
 * (끝의 「버림」과 같은 판정 — 지워도잃지않음)을 그대로 두면, 사본 파일을 먼저 읽는 도구(예약큐 · 최종확인 고칠편 · 올리기전검사)가 옛 영상을 재서
 * 「검사 뒤 영상 바뀜」 · 「판본이 걸린 뒤 바뀜」을 거짓으로 띄운다(12-06 쿠키사진 편과 LAB 판본 여덟 판).
 * 공용 판을 옆 이름에 복사해 수정 시각을 그대로 단 뒤 바꿔 끼운다 — 검사 기록의 수정 시각 대조가 맞고, 반쯤 복사한 파일을 내놓지 않는다.
 * 옆 이름은 확장자를 지켜 git 무시 대상에 그대로 걸린다. 사본 쪽이 더 새것이거나 시각이 같거나 공용 쪽을 쓴 지 30분이 안 됐으면 손대지 않는다.
 * 돌려주는 값: { 맞춤: [상대 경로], 못함: [{ 경로, 까닭 }] } — 미리 보기는 맞출 것을 맞춤에 담고 아무것도 쓰지 않는다
 */
function 옛판맞추기(나, 메인, 실행, 지금 = Date.now()) {
  return 기억과함께(메인, () => 옛판맞추기몸(나, 메인, 실행, 지금));
}
function 옛판맞추기몸(나, 메인, 실행, 지금) {
  const 맞춤 = [], 못함 = [];
  for (const p of git밖(나).파일) {
    if (!지워도잃지않음(나, 메인, p, { 지금 })) continue;
    const 원본 = path.join(메인, p), 대상 = path.join(나, p);
    // 내용이 같으면 그대로 둔다 — 공용 쪽만 같은 내용으로 다시 쓰여 시각이 늦어진 판이다(끝도 같음으로 센다). 큰 영상을 헛복사하지 않는다
    try { if (fs.statSync(원본).size === fs.statSync(대상).size && 해시(원본) === 해시(대상)) continue; } catch { /* 아래 복사가 못함으로 적는다 */ }
    if (!실행) { 맞춤.push(p); continue; }
    const 임시 = path.join(path.dirname(대상), `.공용판_${process.pid}_${path.basename(대상)}`);
    try {
      const s = fs.statSync(원본);
      fs.copyFileSync(원본, 임시);
      // Date로 주면 1ms 아래가 반올림돼 검사 기록의 수정 시각과 1ms 어긋난다 — 초 단위 소수로 준다
      fs.utimesSync(임시, s.atimeMs / 1000, s.mtimeMs / 1000);
      fs.renameSync(임시, 대상);
      맞춤.push(p);
    } catch (e) { 못함.push({ 경로: p, 까닭: (e && e.code) || String((e && e.message) || e) }); }
    finally { fs.rmSync(임시, { force: true }); }
  }
  return { 맞춤, 못함 };
}

/** 회차를 시작할 때 — 뿌리 node_modules를 공용 작업본에 잇고(바로올리기의 관련 시험 · 도구가 찾는다), 멈춘 회차의 영상을 넘기고, 이 사본의 옛 판을 공용 판으로 맞춘다 */
function 들기(옵션 = {}) {
  const { 나, 메인 } = 짝(옵션.저장소 || process.cwd());
  const 모듈 = path.join(나, 'node_modules'), 공용모듈 = path.join(메인, 'node_modules');
  let 연결 = '있음';
  let 모듈있음 = false;
  try { fs.lstatSync(모듈); 모듈있음 = true; } catch {}
  if (!모듈있음) {
    if (!fs.existsSync(공용모듈)) 연결 = '공용 쪽에도 없음';
    else if (옵션.실행) { fs.symlinkSync(공용모듈, 모듈, 'junction'); 연결 = '이음'; }
    else 연결 = '이을 것';
  }
  const 앱사본 = !이름으로든사본(나);
  // 다시 부르면 끝난 모습을 지운다 — 이 세션이 일을 다시 이으니 다음 회차가 이 사본을 다시 본다
  if (앱사본 && 옵션.실행) 회차표시쓰기(나, { 종류: '예약 회차', 시작: new Date().toISOString() });
  const 자리 = 사본자리(옵션);
  const 옆링크 = 같은길(path.dirname(나), 자리) ? 옆링크맞추기(자리, 메인, 옵션.실행) : [];
  // 12-04: 비영상 오리진 C: 사본은 미디어 9.3 GB를 쓰지 않는다 — 가볍게로 뺀다. 영상 예약 · D: 앱 사본은 손대지 않는다(11-04)
  const 가볍게결과 = 비영상오리진인가(나, 메인) ? 들기가볍게(나, 옵션) : null;
  const 남은 = 남은사본({ ...옵션, 저장소: 나 });
  // 남은 사본의 영상을 넘긴 뒤에 맞춘다 — 멈춘 회차가 공용 쪽에 넘긴 더 늦은 판까지 받는다
  const 옛판 = 옛판맞추기(나, 메인, 옵션.실행, 옵션.지금 ?? Date.now());
  return { 결과: 옵션.실행 ? '들어옴' : '미리 보기', 워크트리: 나, node_modules: 연결, 앱사본, 옆링크, ...(가볍게결과 ? { 가볍게: 가볍게결과 } : {}), 옛판, 남은사본: 남은 };
}

function 남은사본(옵션 = {}) {
  const 시작 = path.resolve(옵션.저장소 || process.cwd());
  const 나 = 뿌리(시작);
  const 메인 = 공용작업본(나);
  return 기억과함께(메인, () => 남은사본몸(나, 메인, 옵션));
}
function 남은사본몸(나, 메인, 옵션) {
  const 지금 = 나.toLowerCase();
  const 자리 = 사본자리(옵션);
  const 볼것 = [];
  for (const { 폴더 } of 등록사본(메인)) {
    const 이름 = path.basename(폴더);
    const 회차자리 = /[\\/]\.claude[\\/]worktrees[\\/]/i.test(폴더) || 같은길(path.dirname(폴더), 자리);
    if (!회차자리 || 폴더.toLowerCase() === 지금 || !fs.existsSync(폴더)) continue;
    // 표시 없는 앱 사본은 사람이 여는 세션일 수 있다 — 그 영상을 넘기거나 이어 받으라고 보이지 않는다
    const 표시 = 회차표시읽기(폴더);
    if (!예약이름.test(이름) && 표시 === null) continue;
    볼것.push({ 폴더, 표시 });
  }
  const 결과 = [];
  let 끝난그대로 = 0;
  for (const 줄 of 사본들보기(볼것, 메인, 옵션)) {
    if (줄 === '끝난그대로') 끝난그대로 += 1;
    else 결과.push(줄);
  }
  return { 결과: 옵션.실행 ? '넘김' : '미리 보기', 공용작업본: 메인, 사본: 결과, 끝난그대로 };
}

/** 남은 회차 사본 하나 — 끝난 뒤 그대로면 '끝난그대로', 아니면 보일 줄. 무시 목록은 이 사본 안에서 한 번만 받는다 */
function 사본하나보기(폴더, 표시, 메인, 옵션) {
  const 앞기억 = 목록기억;
  목록기억 = new Map();
  try {
    if (표시 !== null && 끝난뒤그대로인가(폴더, 표시)) return '끝난그대로';
    let 미커밋목록 = null;
    try { 미커밋목록 = git(폴더, ['status', '--porcelain=v1', '--untracked-files=normal']).split('\n').filter(Boolean).map((l) => l.slice(3)); } catch {}
    let 넘김;
    // 등록된 사본의 뿌리라 짝(git rev-parse)을 다시 묻지 않는다 — 공용 git 폴더가 같아 공용 작업본도 같다
    try { 넘김 = 넘기기몸(폴더, 메인, { 실행: 옵션.실행, 쓰는중건너뜀: true }); } catch (e) { 넘김 = { 결과: `못 넘김 — ${e.message}` }; }
    // 반쯤 만든 편은 파일이 수백이라 편 폴더를 따로 보인다 — 다음 회차가 어디서 이어 받을지 바로 알게
    const 미커밋편 = [...new Set((미커밋목록 || []).map((p) => (/^docs\/마케팅\/[^/]+/.exec(p.replace(/^"|"$/g, '')) || [])[0]).filter(Boolean))];
    return { 이름: path.basename(폴더), 폴더, 미커밋: 미커밋목록 && 미커밋목록.length, 미커밋편, 미커밋목록: 미커밋목록 && 미커밋목록.slice(0, 20), 넘김: { 결과: 넘김.결과, 파일: 넘김.파일, 셈: 넘김.셈, 공용이더새것: 넘김.공용이더새것 } };
  } finally { 목록기억 = 앞기억; }
}

/**
 * 사본들을 일꾼 스레드 몇 개가 나눠 본다(12-02) — 사본마다 git 목록 · 상태가 작업본 전체를 걸어 한 줄로 돌면 사본 수만큼 기다렸다.
 * 바깥에서는 그대로 동기 함수다: 일꾼이 줄을 보낼 때마다 깨어 받는다(Atomics.wait + receiveMessageOnPort). 차례는 공유 칸에서 하나씩 집어 간다.
 * 해시 기억은 바깥 것을 복사해 주고 일꾼이 새로 기억한 것을 돌려받아 바깥이 한 번에 쓴다. 일꾼이 못 뜨거나 못 본 사본은 여기서 한 줄로 본다.
 * SYNK_SCHED_WORKERS로 일꾼 수를 바꾼다(1이면 한 줄로 돈다).
 */
const 일꾼표 = '예약사본 사본보기';
function 사본들보기(볼것, 메인, 옵션) {
  const 한줄 = () => 볼것.map(({ 폴더, 표시 }) => 사본하나보기(폴더, 표시, 메인, 옵션));
  const 수 = Math.min(Number(process.env.SYNK_SCHED_WORKERS) || 4, 볼것.length, Math.max(1, os.cpus().length));
  if (수 <= 1) return 한줄();
  // [0] 다음 차례 · [1] 끝낸 일꾼 수 · [2] 뜬 일꾼 수
  const 공유 = new Int32Array(new SharedArrayBuffer(12));
  const 일꾼들 = [];
  for (let k = 0; k < 수; k++) {
    const { port1, port2 } = new MessageChannel();
    try {
      const w = new Worker(__filename, { workerData: { 종류: 일꾼표, 볼것, 메인, 옵션: { 실행: Boolean(옵션.실행) }, 공유: 공유.buffer, 해시표: 지금기억 ? 지금기억.표 : null, 포트: port2 }, transferList: [port2] });
      w.unref();
      일꾼들.push({ w, 포트: port1 });
    } catch { port1.close(); }
  }
  const 결과 = new Array(볼것.length);
  let 받은 = 0, 마지막소식 = Date.now();
  const 시작 = Date.now();
  const 받기 = () => {
    for (const { 포트 } of 일꾼들) {
      for (let m = receiveMessageOnPort(포트); m; m = receiveMessageOnPort(포트)) {
        const { i, 줄, 오류, 새해시 } = m.message;
        마지막소식 = Date.now();
        if (새해시 && 지금기억) for (const [k, v] of Object.entries(새해시)) { 지금기억.표[k] = v; 지금기억.바뀜 = true; }
        // 일꾼이 놓친 사본(오류)도 받은 것으로 센다 — 아래에서 여기서 다시 본다
        받은 += 1;
        if (!오류) 결과[i] = 줄;
      }
    }
  };
  while (일꾼들.length) {
    받기();
    if (받은 === 볼것.length || Atomics.load(공유, 1) >= 일꾼들.length) break;
    // 하나도 못 떴거나 오래 소식이 없으면 남은 것은 여기서 본다
    if (Atomics.load(공유, 2) === 0 && Date.now() - 시작 > 60_000) break;
    if (Date.now() - 마지막소식 > 20 * 60_000) break;
    Atomics.wait(공유, 1, Atomics.load(공유, 1), 500);
  }
  받기();
  for (const { w, 포트 } of 일꾼들) { 포트.close(); w.terminate(); }
  return 볼것.map(({ 폴더, 표시 }, i) => (결과[i] !== undefined ? 결과[i] : 사본하나보기(폴더, 표시, 메인, 옵션)));
}

/** 일꾼 스레드 — 차례를 집어 사본 하나씩 보고 줄을 보낸다 */
function 일꾼() {
  const { 볼것, 메인, 옵션, 해시표, 포트 } = workerData;
  const 공유 = new Int32Array(workerData.공유);
  Atomics.add(공유, 2, 1);
  try {
    if (해시표) 지금기억 = { 자리: null, 표: 해시표, 바뀜: false, 새것: null };
    for (let i = Atomics.add(공유, 0, 1); i < 볼것.length; i = Atomics.add(공유, 0, 1)) {
      if (지금기억) 지금기억.새것 = {};
      let 줄 = null, 오류 = null;
      try { 줄 = 사본하나보기(볼것[i].폴더, 볼것[i].표시, 메인, 옵션); } catch (e) { 오류 = String((e && e.message) || e); }
      포트.postMessage({ i, 줄, 오류, 새해시: 지금기억 ? 지금기억.새것 : null });
      Atomics.notify(공유, 1);
    }
  } finally {
    Atomics.add(공유, 1, 1);
    Atomics.notify(공유, 1);
    포트.close();
  }
}

function 인자읽기(argv) {
  const 옵션 = { 명령: null, 실행: false, json: false, 저장소: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--실행') 옵션.실행 = true;
    else if (a === '--json') 옵션.json = true;
    else if (a === '--저장소') 옵션.저장소 = argv[++i];
    else if (!옵션.명령 && ['들기', '넘기기', '끝', '남은사본'].includes(a)) 옵션.명령 = a;
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!옵션.명령) throw new Error('명령: 들기 · 넘기기 · 끝 · 남은사본');
  return 옵션;
}

function 셈글(셈 = {}) {
  const 글 = Object.entries(셈).map(([k, v]) => `${k} ${v}`).join(' · ');
  return 글 || '없음';
}

function 넘김글(r) {
  const 줄 = [`git 밖 파일 ${r.파일}개 → ${r.공용작업본}: ${셈글(r.셈)}`];
  for (const l of r.링크 || []) 줄.push(`  링크 ${l.경로} → ${l.대상 || '?'} (공용 쪽 ${l.공용})`);
  for (const p of r.공용이더새것 || []) 줄.push(`  공용 쪽이 더 새것이라 안 넘김: ${p}`);
  for (const p of r.열려있음 || []) 줄.push(`  공용 쪽 파일이 열려 있어 안 넘김: ${p}`);
  return 줄;
}

function main(argv = process.argv.slice(2)) {
  let 옵션;
  try { 옵션 = 인자읽기(argv); } catch (e) {
    console.error(`${e.message}\n  node tools/예약사본.js 들기|넘기기|끝|남은사본 [--실행]  ·  공통 [--json] [--저장소 <폴더>]`);
    return 2;
  }
  const r = 옵션.명령 === '들기' ? 들기(옵션) : 옵션.명령 === '넘기기' ? 넘기기(옵션) : 옵션.명령 === '끝' ? 끝(옵션) : 남은사본(옵션);
  const 사본글 = (x) => [`[${x.결과}] 남은 예약 사본 ${x.사본.length}개${x.끝난그대로 ? ` · 끝난 뒤 그대로인 앱 사본 ${x.끝난그대로}개는 건너뜀` : ''}`,
    ...x.사본.flatMap((s) => [
      `  ${s.이름} — ${s.폴더} · 미커밋 ${s.미커밋 ?? '?'}줄 · git 밖 ${s.넘김.파일 ?? '?'}개(${셈글(s.넘김.셈)})${s.넘김.결과.startsWith('못') ? ` · ${s.넘김.결과}` : ''}`,
      ...(s.미커밋편 || []).map((p) => `    이어 받을 편 ${path.join(s.폴더, p)}`),
      ...(s.미커밋목록 || []).map((p) => `    미커밋 ${p}`),
    ])];
  if (옵션.json) { console.log(JSON.stringify(r, null, 2)); }
  else if (옵션.명령 === '들기') {
    const 링크글 = r.옆링크.filter((l) => l.상태 !== '있음').map((l) => `  옆 링크 ${l.이름}: ${l.상태}`);
    const 가볍게글 = r.가볍게 ? [`가볍게: ${r.가볍게.결과}${r.가볍게.파일 != null ? ` (파일 ${r.가볍게.파일}개)` : ''}${r.가볍게.이유 ? ` — ${r.가볍게.이유}` : ''}`] : [];
    const 옛판글 = r.옛판.맞춤.length || r.옛판.못함.length
      ? [`옛 판 ${r.옛판.맞춤.length}개를 공용 작업본의 더 늦은 판으로 ${r.결과 === '들어옴' ? '맞춤' : '맞출 것'}(앞 회차가 이 사본에 남긴 것 — 검사가 옛 영상을 재지 않게)`,
        ...r.옛판.못함.map((x) => `  못 맞춤: ${x.경로} — ${x.까닭}`)]
      : [];
    console.log([`[${r.결과}] ${r.워크트리} · node_modules ${r.node_modules}${r.앱사본 ? ' · 앱 사본(회차 표시)' : ''}`, ...가볍게글, ...링크글, ...옛판글, ...사본글(r.남은사본)].join('\n'));
  }
  else if (옵션.명령 === '넘기기') console.log([`[${r.결과}]`, ...넘김글(r)].join('\n'));
  else if (옵션.명령 === '끝') {
    console.log([`[${r.결과}] ${r.워크트리}`, ...넘김글(r.넘김),
      ...(r.끊은링크.length ? [`워크트리 안 링크 ${r.끊은링크.length}개를 끊음(대상은 그대로): ${r.끊은링크.join(' · ')}`] : []),
      ...r.버림.map((x) => `  버림(사본 쪽을 지워도 잃지 않음): ${x.경로} — ${x.까닭}`),
      ...r.남은것.map((x) => `  남음: ${x}`),
      r.보존안내 || '',
      r.다음 || '',
    ].filter(Boolean).join('\n'));
  } else console.log(사본글(r).join('\n'));
  if (옵션.명령 === '끝') return r.결과 === '지워도 됨' ? 0 : 1;
  return 0;
}

if (!isMainThread && workerData && workerData.종류 === 일꾼표) 일꾼();
else if (require.main === module && isMainThread) process.exitCode = main();

module.exports = { 들기, 넘기기, 끝, 남은사본, git밖, 링크끊기, 안넘긴결과물, 하나넘기기, 인자읽기, main, 예약이름, 비영상오리진인가, 가볍게응답읽기 };
