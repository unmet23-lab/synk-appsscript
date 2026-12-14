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
 *   node tools/예약사본.js 치우기 [--실행]      끝을 거치지 못한 옛 예약 사본(.claude/worktrees의 sched-<작업>-<MMDD>-<HHmm>)을 치운다 — 만들다 멈춘 사본(locked initializing)은 3시간,
 *                                               그 밖은 24시간 뒤, origin에 없는 커밋 · 미커밋 · git 밖 파일이 하나도 없을 때만(12-13 C: 공간, 아래 옛예약사본치우기).
 *                                               쓰는 손이 없는지 옮겨 보고 옮긴 뒤 다시 확인해 깨끗할 때만 지운다. 들기 --실행이 그런 사본이 보이면 분리 자식으로 띄운다(출력 .tmp/예약사본/치우기.log)
 *   node tools/예약사본.js 데우기 <origin-plan|origin-chief> [--실행]   공용 작업본 .claude/worktrees에 남겨 둘 사본 sched-<작업>-warm을 한 번 만든다
 *                                              (미디어를 풀지 않는 가벼운 사본 — 실행.js light 무늬). 있으면 상태만 보인다
 *   남겨 둔 사본(sched-origin-plan-warm · sched-origin-chief-warm, 12-10): 들기는 미커밋 · origin에 없는 커밋 · git 밖 파일(링크 빼고 하나라도) ·
 *   다른 회차의 쓰는 중 표시(시작 뒤 3시간 안, 끝 없음 — 3시간이 지났어도 표시를 쓴 프로세스가 같은 호스트에서 살아 있으면 쓰는 중)가 하나라도 있으면
 *   아무것도 넘기거나 맞추지 않고 「다시 쓰지 못함」(종료 1)이다. 떨어진 HEAD(detached)는 다시 쓰지 않고 기본 가지 worktree-<이름>의 올리지 않은 커밋도 알린다.
 *   깨끗하면 표시(세션 · 토큰 · pid · 호스트)를 적고 fetch로 받은 커밋(FETCH_HEAD)을 대상SHA로 고정해 끝까지 쓴다. 올리지 않은 커밋은 --실행이면 fetch 뒤
 *   대상SHA 기준으로 확정하고(미리 보기 · 끝은 origin 추적 가지와 사본 git 폴더의 synk-warm-origin-sha 기준 — 다른 원격의 fetch도 덮는 FETCH_HEAD는 쓰지 않는다), HEAD가 대상SHA의 조상이 아니거나 가벼운 사본에 origin이 무시된 자리를
 *   새로 추적하면 맞추지 않는다. 맞추기는 이 사본이 쥔 가지에서 git merge --ff-only --no-overwrite-ignore <대상SHA> 한 번(바뀐 파일만)이다 — 검사 뒤 누가 가지에
 *   커밋을 쌓으면 git이 아무것도 건드리지 않고 거절하고, 실패하면 앞뒤 HEAD · 가지 연결 · 작업 파일을 대조해 실제 상태를 알린다.
 *   표시에 맞춤을 확정하고 「다시 씀: 맞춘 파일 N개, 걸린 초」를 낸다. 같은 세션이 다시 부르면(3시간이 지났어도) 「이어 씀」으로 맞추지 않고 표시 시각만 지금으로 고친다.
 *   끝은 사본 안 git 밖(무시된) 일반 파일을 하나도 지우지 않는다 — 하나라도 있으면 링크도 끊지 않고 「남은 것 있음」(종료 1)과 회복 안내를 내고,
 *   없으면 표시를 지우고 링크를 끊은 뒤 「지워도 됨」 대신 「남겨 둠」(종료 0)과 keep 안내를 낸다(표시를 못 지우면 「남은 것 있음」). 다른 세션의 유효한 표시면
 *   아무것도 하지 않고 「다른 회차가 쓰는 중」(종료 1)이다. 남겨 둔 사본의 git 밖 파일을 공용으로 넘기는 것은 소유 세션의 끝뿐이다 — 남은사본 --실행은
 *   끝 없이 멈춘 남겨 둔 사본의 경로와 남은 파일만 보이고 넘기지 않으며, 3시간이 지난 표시라도 주인 프로세스가 살아 있거나 최근 30분 안에 고친 파일이 있으면
 *   보이지도 않는다(그 흔적을 읽지 못하면 오류 · 종료 1)(12-10 GPT 검수 GA1~GA9 · Fable 설계 검토, 설계 fe2e96ba3300 · 아스트라 재검수 GA1~GA15).
 *   들기 · 끝 · 남은사본 넘기기 · 데우기는 사본마다 OS 커널 잠금(공용 git 폴더 synk-warm-<작업>.lock.sqlite, tools/lib/OS잠금.js) 안에서 표시를 다시 읽고 행동하며,
 *   쥔 손이 있으면 기다리지 않고 거절하고, 잠금 DB · 권한 오류도 정형 거절(종료 1)로 낸다. 같은 프로세스 안의 재진입(들기 → 남은사본)은 통과한다.
 *   데우기는 없던 가지를 worktree add --no-checkout -b로 만들며 바로 쥐고, 있던 가지는 먼저 새 사본에 붙인 뒤(남이 쥐고 있으면 git이 거절) 살핀 값일 때만
 *   update-ref CAS로 옮긴다. 체크아웃 직후 HEAD가 받은 커밋인지 대조한다. 실패 정리는 force를 쓰지 않는다 — .git만 있는 미완성 사본(잠금 · git 밖 파일 없음)만
 *   force 없는 worktree remove로 거둔다. 가지는 지우지 않고 남겨 두어 다음 데우기가 있던 가지 경로(update-ref CAS)로 이어받는다.
 *   끊긴 반쪽 사본(.git만 있고 index 없음)을 포함해 온전하지 않은 사본은 자동으로 고치지 않고 「만들지 못함」과 정리 안내를 낸다.
 *   -warm 사본을 따로 넘기기 --실행하면 사본 잠금을 쥐고 쓰는 중 표시를 보아, 이 세션이 표시의 소유 세션일 때만 넘기고 아니면 「넘기지 않음」(종료 1)이다.
 *   들기 --실행은 세션 id(CLAUDE_CODE_SESSION_ID)가 없으면 「다시 쓰지 못함」이다.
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
 * 시험: node --test tests/예약사본.test.js tests/예약사본_남겨둔사본.test.js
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
  if (남겨둔사본인가(정규, 메인)) return true;
  if (!이름으로든사본(정규) || !비영상오리진사본.test(path.basename(정규))) return false;
  return 메인 ? 같은길(path.dirname(정규), path.join(path.resolve(메인), '.claude', 'worktrees')) : true;
}

/**
 * 남겨 두고 다시 쓰는 사본(12-10, 장 261210-ALL-origin-warm-worktree-reuse) — 기획 · 총괄 회차가 회차마다 사본을 새로 풀고 지우는 데 30~60분을 써서
 * 공용 작업본 .claude/worktrees 바로 아래 `sched-origin-plan-warm` · `sched-origin-chief-warm` 두 이름만 남겨 둔다.
 * 들기는 깨끗할 때만(미커밋 · origin에 없는 커밋 · 넘기지 않은 git 밖 결과물 · 다른 회차의 쓰는 중 표시가 없을 때) origin/master로 맞추고,
 * 끝은 지우지 않고 「남겨 둠」을 낸다. 본보기는 tools/클로드예약/실행.js의 refreshWarmWorktree(깨끗할 때만 다시 쓴다).
 */
/** 파일 이름의 대소문자를 가리지 않는 호스트(Windows)에서는 sched-origin-chief-Warm도 같은 폴더다 — 호스트 규칙대로 알아본다(GA7) */
const 대소문자무시 = process.platform === 'win32';
const 남겨둔사본꼴 = new RegExp('^sched-origin-(plan|chief)-warm$', 대소문자무시 ? 'i' : '');
const 남겨둔작업 = ['origin-plan', 'origin-chief'];
/** 쓰는 중 표시 — 그 사본의 git 폴더 안이라 올라가지 않는다. 들기가 적고 끝이 지운다 */
const 쓰는중표시이름 = 'synk-warm-run';
const 쓰는중한도ms = 3 * 60 * 60_000;
function 남겨둔사본인가(폴더, 메인) {
  const 정규 = path.resolve(String(폴더)).replace(/[\\/]+$/, '');
  if (!/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/i.test(정규) || !남겨둔사본꼴.test(path.basename(정규))) return false;
  return 메인 ? 같은길(path.dirname(정규), path.join(path.resolve(메인), '.claude', 'worktrees')) : true;
}
function 남겨둔사본자리(메인, 작업) { return path.join(path.resolve(메인), '.claude', 'worktrees', `sched-${작업}-warm`); }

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

/** 남겨 둔 사본은 소유 세션의 끝에서만 공용으로 넘긴다(GA10) — 남은사본 · 다른 세션의 넘기기 · 끝이 내놓지 않는 까닭에 함께 붙인다 */
const 소유자만안내 = '남겨 둔 사본은 소유 세션의 `끝`에서만 넘긴다';
/** 공개 함수(들기 · 끝 · 데우기 · 남은사본 · 넘기기)가 읽는 옵션 열쇠 전부 — 이 밖의 열쇠와 심볼은 읽지 않는다 */
const 옵션열쇠 = ['저장소', '실행', '지금', '자리', '대상', '명령', 'json', '가볍게실행', '가볍게도구', '가볍게시간한도',
  '넘긴뒤', '맞추기전', '새자리살피기전', '체크아웃직전', '만들기전', '체크아웃전', '거두기rmdir앞', '남겨둔사본고른뒤', '치우기직전', '관리옮긴뒤'];
/**
 * 공개 함수 진입부에서 옵션을 한 번만 읽어 고정한다(Fable P3-1) — 열쇠마다 딱 한 번 읽어 새 plain 객체(얼림)에 담고, 하위 함수에는 이 객체만 넘긴다.
 * Proxy나 getter가 읽을 때마다 다른 값을 돌려줘도(처음엔 실행 거짓 · 다음엔 참) 잠금 · 소유자 검사를 건너뛰는 판정과 실제 일이 같은 값을 본다.
 * 실행은 참(true)일 때만 참이다 — 넘기기와 같은 잣대.
 */
function 옵션굳히기(받은 = {}) {
  const 굳음 = {};
  if (받은 && typeof 받은 === 'object') for (const 열쇠 of 옵션열쇠) { const 값 = 받은[열쇠]; if (값 !== undefined) 굳음[열쇠] = 값; }
  굳음.실행 = 굳음.실행 === true;
  return Object.freeze(굳음);
}
/**
 * 공개 넘기기(GA15) — 옵션은 옵션굳히기로 한 번씩 읽어 고정하고, 그 가운데 저장소와 실행 여부 두 값만 쓴다. 검사를 끄는 칸은 없고 심볼은 읽지 않으므로
 * Proxy가 어떤 열쇠에 무엇을 돌려줘도 -warm 사본의 잠금 · 소유자 검사를 건너뛸 수 없다. 모듈 안 끝은 이 함수를 거치지 않고 넘기기내부를 부른다.
 * -warm 사본을 --실행으로 넘기는 것은 유효한 쓰는 중 표시의 소유 세션 본인만이다(GA10) — 표시가 없거나 다른 세션 것이면 만료 여부와 상관없이 거절한다.
 */
function 넘기기(받은옵션 = {}) {
  const { 저장소, 실행 } = 옵션굳히기(받은옵션);
  const { 나, 메인 } = 짝(저장소 || process.cwd());
  if (!실행 || !남겨둔사본인가(나, 메인)) return 넘기기내부(나, 메인, { 실행 });
  const 거절 = (까닭, 결과 = '넘기지 않음') => ({ 결과, 워크트리: 나, 공용작업본: 메인, 파일: 0, 셈: {}, 공용이더새것: [], 열려있음: [], 링크: [], 까닭: [까닭] });
  const 잠금 = 잠금쥐기시도(메인, 남겨둔작업이름(나));
  if (잠금.오류) return 거절(잠금.오류, '잠금 오류');
  if (잠금.거절) return 거절(잠금.거절);
  try {
    const 표시 = 쓰는중표시읽기(나);
    if (!내가주인인가(표시)) {
      const 누구 = !표시 || 표시.끝남 ? '쓰는 중 표시가 없다' : !지금세션() ? '이 셸에 세션 id가 없어 소유 세션인지 모른다' : '다른 세션의 표시';
      return 거절(`${누구} — ${소유자만안내}. 아무것도 넘기지 않았다`);
    }
    return 넘기기내부(나, 메인, { 실행 });
  } finally { 잠금.풀기(); }
}
/** 모듈 안에서만 부르는 넘기기(GA15) — 잠금 · 소유자 검사는 부른 쪽(끝)이 이미 했다 */
function 넘기기내부(나, 메인, 옵션) { return 기억과함께(메인, () => 넘기기몸(나, 메인, 옵션)); }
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

function 끝(받은옵션 = {}) {
  const 옵션 = 옵션굳히기(받은옵션);
  const { 나, 메인 } = 짝(옵션.저장소 || process.cwd());
  return 기억과함께(메인, () => 끝몸(나, 메인, 옵션));
}
function 끝몸(나, 메인, 옵션) {
  const 남겨둠 = 남겨둔사본인가(나, 메인);
  if (!(남겨둠 && 옵션.실행)) return 끝하기(나, 메인, 옵션, 남겨둠);
  // 남겨 둔 사본은 사본 잠금 안에서 표시를 읽고 넘기고 살핀다(-b GA6) — 그 사이 다른 들기가 새 표시를 쓰지 못한다
  const 잠금 = 잠금쥐기시도(메인, 남겨둔작업이름(나));
  if (잠금.오류) return { 결과: '잠금 오류', 워크트리: 나, 까닭: [잠금.오류],
    다음: '→ 아무것도 넘기거나 지우지 않았다. ExitWorktree keep으로 나와 보고 첫 줄에 이 줄을 적는다(다음 회차는 새 사본을 만든다)' };
  if (잠금.거절) return { 결과: '다른 회차가 쓰는 중', 워크트리: 나, 까닭: [잠금.거절],
    다음: '→ 아무것도 넘기거나 지우지 않았다. 잠시 뒤 끝을 다시 돌리고, 그래도 막히면 ExitWorktree keep으로 나와 보고 첫 줄에 적는다' };
  try { return 끝하기(나, 메인, 옵션, 남겨둠); } finally { 잠금.풀기(); }
}
function 끝하기(나, 메인, 옵션, 남겨둠) {
  const 앱사본 = !이름으로든사본(나) && !남겨둠;
  let 시작표시 = null;
  // 남겨 둔 사본에 다른 세션의 유효한 쓰는 중 표시가 있으면 넘기기 · 링크 끊기 · 표시 지우기 어느 것도 하지 않는다(GA4) — 그 회차가 아직 일하는 중이다
  if (남겨둠 && 옵션.실행) {
    const 표시 = 쓰는중표시읽기(나);
    시작표시 = 표시;
    const 지금 = 옵션.지금 ?? Date.now();
    // 들기 · 데우기와 같은 판정이다(Fable P3-2) — 3시간이 지난 표시라도 같은 호스트의 주인 프로세스가 살아 있으면 남의 표시를 지우지 않는다
    if (누가쓰는중인가(표시, 지금) && !내표시인가(표시)) {
      const 분 = Math.max(0, Math.round((지금 - 표시.시작ms) / 60_000));
      const 누구 = !지금세션() ? '이 셸에 세션 id가 없어 이 회차의 표시인지 모른다' : 표시.세션 ? '다른 세션의 표시' : '세션 id가 없는 표시';
      const 주인 = 쓰는중인가(표시, 지금) ? null : 살아있는주인(표시);
      return { 결과: '다른 회차가 쓰는 중', 워크트리: 나, 까닭: [`다른 회차가 쓰는 중(${누구}, ${분}분 전 시작, 끝 없음${주인 ? `, ${주인}` : ''})`],
        다음: '→ 아무것도 넘기거나 지우지 않았다. 이 사본에서 ExitWorktree keep으로 나오고, 이 회차가 쓴 것이 이 사본에 있으면 보고 첫 줄에 적는다' };
    }
  }
  // 넘기기 전에 찍는다 — 넘기는 동안이나 그 뒤에 바뀐 것은 이 모습과 달라져 다음 회차가 다시 본다
  const 앞모습 = 옵션.실행 && 앱사본 ? 결과물모습(나) : null;
  // 남겨 둔 사본은 위에서 잠금을 쥐고 표시를 이미 봤다. 소유 세션이 아니면(표시가 없거나 끝났거나 만료된 남의 표시) 공용으로 넘기지 않는다(GA10) —
  // 그 git 밖 파일은 아래에서 「남은 것」으로 센다
  const 넘김 = 남겨둠 && 옵션.실행 && !내가주인인가(시작표시)
    ? { 결과: `건너뜀 — ${소유자만안내}`, 워크트리: 나, 공용작업본: 메인, 파일: 0, 셈: {}, 공용이더새것: [], 열려있음: [], 링크: [] }
    : 넘기기내부(나, 메인, 옵션);
  if (옵션.넘긴뒤) 옵션.넘긴뒤();   // 시험용 — 넘긴 뒤 · 남은 것 검사 앞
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
  // 남겨 둔 사본은 들기 · 데우기가 origin에서 받아 적은 커밋(synk-warm-origin-sha)도 origin으로 친다(GA4 · -e3 GA5) — fetch 설정이 origin/master를 갱신하지 않아도 받은 커밋을 올리지 않은 것으로 세지 않는다
  try { 안올린커밋 = git(나, ['rev-list', '--oneline', 'HEAD', '--not', ...(남겨둠 ? origin기준(나) : ['--remotes=origin'])]).split('\n').filter(Boolean); }
  catch (e) { 안올린커밋 = [`확인 못 함 — ${e.message}`]; }
  const 남은것 = [
    ...미커밋.map((p) => `미커밋 ${p}`),
    ...안올린커밋.map((c) => `origin에 없는 커밋 ${c}`),
    ...공용새것남김.map((p) => `공용 쪽이 더 새것이라 안 넘김 ${p}`),
    ...넘김.열려있음.map((p) => `공용 쪽 파일이 열려 있거나 다른 회차가 넘기는 중(잠시 뒤 다시 — 그래도 남으면 공용 쪽 ${p}.예약사본이 죽은 회차가 남긴 것인지 보고 보고한다) ${p}`),
    ...안넘김.map((p) => `docs/마케팅 밖 git 밖 결과물 ${p}`),
  ];
  // 남겨 둔 사본은 git 밖(무시된) 일반 파일을 하나도 지우지 않는다(확정 설계 fe2e96ba3300 — GPT GA1 · GA5, Fable P1-2) —
  // 하나라도 있으면 남은 것이다. 링크를 끊기 앞에서 센다: 남은 것이 있으면 node_modules 링크도 그대로 두고 아무것도 지우지 않는다
  let 밖남음 = false;
  if (남겨둠) {
    let 사본밖 = [];
    try { 사본밖 = 남겨둔사본git밖(나); } catch (e) { 사본밖 = [`확인 못 함 — ${e.message}`]; }
    밖남음 = 사본밖.length > 0;
    남은것.push(...사본밖.filter((p) => !안넘김.includes(p)).map((p) => `git 밖 파일 ${p}`));
  }
  // 남겨 두는 사본은 지우지 않는다 — 쓰는 중 표시만 지워 다음 회차가 다시 쓰게 한다.
  // 표시는 끝을 시작할 때 읽은 그 표시일 때만 지운다(-b GA6) — 그새 다른 손이 새로 쓴 표시를 지우지 않는다.
  // 링크를 끊기 앞에서 지운다: 표시를 못 지우면(EPERM 등, GB11) 거짓 「남겨 둠」을 내지 않고 링크도 그대로 둔 채 「남은 것 있음」이다
  if (옵션.실행 && !남은것.length && 남겨둠) {
    try {
      const 지금표시 = 쓰는중표시읽기(나);
      if (지금표시 && 시작표시 && 지금표시.토큰 === 시작표시.토큰 && 지금표시.세션 === 시작표시.세션 && 지금표시.시작ms === 시작표시.시작ms) 쓰는중표시지우기(나);
    } catch (e) { 남은것.push(`쓰는 중 표시를 지우지 못함 — ${e.code || e.message}(다음 회차가 3시간 동안 이 사본을 다시 쓰지 못한다)`); }
  }
  const 지워도됨 = 옵션.실행 && !남은것.length;
  // 링크는 지울 수 있을 때만 끊는다 — 남은 것을 고쳐 올리려면 node_modules가 있어야 한다
  const 끊은링크 = 지워도됨 ? 링크끊기(나) : [];
  // 앱 사본은 보관될 때까지 살아 있고 같은 세션이 다시 일을 이을 수 있어 표시를 지우지 않는다 — 넘기기 전 모습을 적어 두고, 그 뒤로 그대로일 때만 `남은사본`이 건너뛴다.
  // 표시가 없는 사본(들기를 안 부른 사람 세션)에는 새로 만들지 않는다
  if (지워도됨 && 앱사본 && 앞모습) {
    const 표시 = 회차표시읽기(나);
    if (표시 !== null) { try { 회차표시쓰기(나, { ...표시, 끝: { 때: new Date().toISOString(), 파일: 앞모습 } }); } catch {} }
  }
  const 다음 = !지워도됨 ? null : 남겨둠
    ? '→ ExitWorktree keep으로 나온다(지우지 않는다 — 다음 회차가 이 사본을 다시 쓴다). 커밋은 모두 origin에 있다'
    : !앱사본
    ? '→ ExitWorktree remove(discard_changes: true)로 지운다 — 커밋은 모두 origin에 있다'
    : '→ 더 할 일 없다 — 앱이 만든 사본은 세션이 보관될 때 앱이 지운다. 커밋은 모두 origin에 있다';
  // 앞 세션이 남긴 qa 화면 같은 것이면(내가 만들지 않았으면) 지우지 말고 보존만 하면 된다 — 현장 노트 AI_CLI 「보관한 깨끗한 워크트리는 재사용 풀로」
  // -warm 사본은 사본 쪽에 남기면 끝 · 들기가 계속 세므로 1회성 사본의 「지우지 않아도 된다」 문구를 섞지 않는다(B3)
  const 보존안내 = !안넘김.length ? null : 남겨둠
    ? `→ docs/마케팅 밖 결과물(-warm 사본): 공용 작업본(${메인})의 같은 자리에 같은 판이 있는지 확인하고, 없으면 그 폴더 안 「앞판_<날짜>」 폴더에 같은 짜임으로 복사해 diff -rq로 대조한 뒤 사본 밖으로 옮긴다 — 사본 쪽에 남기면 끝과 다음 들기가 계속 남은 것으로 센다`
    : `→ docs/마케팅 밖 결과물: 남길 것이면 공용 작업본(${메인})의 같은 자리에 복사하고, 거기 다른 판이 있으면 덮지 말고 그 폴더 안 「앞판_<날짜>」 폴더(또는 옆 「<폴더>_앞판_<날짜>」)에 같은 짜임으로 복사한다. 공용 쪽에 바이트가 같은 사본이 있으면 사본 쪽을 지우지 않아도 남은 것으로 세지 않는다`;
  const 회복안내 = 남겨둠 && 밖남음
    ? '→ -warm 사본에 남은 git 밖 파일은 자동으로 지우지 않는다. 이 회차가 만든 것은 직접 지우거나 공용 작업본으로 옮긴 뒤 끝을 다시 돌린다'
    : null;
  return { 결과: 지워도됨 ? (남겨둠 ? '남겨 둠' : '지워도 됨') : 옵션.실행 ? '남은 것 있음' : '미리 보기', 워크트리: 나, 다음, 보존안내, 넘김, 끊은링크, 남은것, 버림, ...(남겨둠 ? { 회복안내 } : {}) };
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


// ── 남겨 두고 다시 쓰는 사본(-warm, 12-10) ────────────────────────────────
function 쓰는중표시자리(폴더) { return path.join(git폴더(폴더), 쓰는중표시이름); }
function 지금세션() { return process.env.CLAUDE_CODE_HOST_SESSION_ID || process.env.CLAUDE_CODE_SESSION_ID || null; }
/**
 * 쓰는 중 표시 — 없으면 null. 있으면 { 시작ms, 세션, 끝남, 깨짐 }. 비었거나 깨진 JSON · 시각 없는 표시는 파일 수정 시각을 시작으로 본다
 * (반쯤 쓰다 죽은 표시도 3시간 동안은 쓰는 중으로 막는다 — 앞 회차의 일을 덮지 않게).
 */
function 쓰는중표시읽기(폴더) {
  let 자리;
  try { 자리 = 쓰는중표시자리(폴더); } catch { return null; }
  let 글, 수정ms;
  try { 글 = fs.readFileSync(자리, 'utf8'); 수정ms = fs.statSync(자리).mtimeMs; } catch (e) { return e.code === 'ENOENT' ? null : { 시작ms: Date.now(), 세션: null, 끝남: false, 깨짐: true }; }
  let 값 = null;
  try { 값 = JSON.parse(글); } catch {}
  if (!값 || typeof 값 !== 'object' || Array.isArray(값)) return { 시작ms: 수정ms, 세션: null, 끝남: false, 깨짐: true };
  const 시작ms = Date.parse(값.시작);
  return { 시작ms: Number.isFinite(시작ms) ? 시작ms : 수정ms, 세션: typeof 값.세션 === 'string' && 값.세션 ? 값.세션 : null, 끝남: Boolean(값.끝), 깨짐: !Number.isFinite(시작ms), 맞춤: 값.맞춤 === true, 토큰: typeof 값.토큰 === 'string' && 값.토큰 ? 값.토큰 : null,
    pid: Number.isInteger(값.pid) && 값.pid > 0 ? 값.pid : null, 호스트: typeof 값.호스트 === 'string' && 값.호스트 ? 값.호스트 : null, 원본: 값 };
}
/** 표시에 적을 주인 프로세스 — pid · 그 프로세스 시작 시각 · 호스트(GA1). 시작 시각은 남의 pid에 대해 대조할 길이 없어 기록만 한다 */
function 표시주인() { return { pid: process.pid, pid시작: new Date(Date.now() - process.uptime() * 1000).toISOString(), 호스트: os.hostname() }; }
function pid살아있나(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }   // EPERM: 살아 있지만 신호를 보낼 권한이 없다
}
/** 표시를 쓴 프로세스가 같은 호스트에서 아직 살아 있으면 그 까닭 글 — 호스트를 모르는 옛 표시는 pid만 본다(pid 재사용은 거절 쪽으로 틀린다) */
function 살아있는주인(표시) {
  if (!표시 || !표시.pid || (표시.호스트 && 표시.호스트 !== os.hostname())) return null;
  return pid살아있나(표시.pid) ? `표시를 쓴 프로세스(pid ${표시.pid})가 아직 살아 있다` : null;
}
/**
 * 3시간이 지난 표시라도 아직 일하는 회차인가(GA1) — null(흔적 없음) · { 활동: 까닭 } · { 오류: 까닭 }(GA8).
 * 주인 프로세스가 살아 있거나, 사본의 미커밋 · git 밖 파일 가운데 최근 30분(쓰는중ms) 안에 고친 것이 있으면 활동이다.
 * 목록이나 파일을 읽다 권한 오류(EPERM 등)가 나면 활동과 섞지 않고 오류로 돌려준다 — 부른 쪽이 조용히 건너뛰지 않고 오류 목록과 종료 1로 드러낸다.
 */
function 아직일하는흔적(폴더, 표시, 지금) {
  const 주인 = 살아있는주인(표시);
  if (주인) return { 활동: 주인 };
  let 후보;
  try { 후보 = new Set([...미커밋들(폴더), ...남겨둔사본git밖(폴더)]); } catch (e) { return { 오류: `최근 고친 파일을 확인 못 함 — ${e.code || e.message}` }; }
  for (const p of 후보) {
    let st;
    try { st = fs.lstatSync(path.join(폴더, p)); } catch (e) { if (e.code === 'ENOENT') continue; return { 오류: `${p}를 확인 못 함 — ${e.code || e.message}` }; }
    if (지금 - st.mtimeMs < 쓰는중ms) return { 활동: `최근 30분 안에 고친 파일이 있다(${p})` };
  }
  return null;
}
/** 다른 회차가 쓰는 중인가 — 끝을 안 남겼고 시작 뒤 3시간이 안 됐다(앞으로 간 시각도 쓰는 중으로 본다) */
function 쓰는중인가(표시, 지금) { return Boolean(표시) && !표시.끝남 && 지금 - 표시.시작ms < 쓰는중한도ms; }
/** 이 세션이 적은 표시인가 — 세션 id가 있고 같을 때만. 어느 쪽이든 id가 없으면 누구 것인지 모르니 남의 것으로 본다 */
function 내표시인가(표시) { const 세션 = 지금세션(); return Boolean(표시 && 세션 && 표시.세션 === 세션); }
/** 이 세션이 이 사본의 주인인가(GA6) — 끝나지 않은 내 표시면 시각 만료와 상관없이 주인이다. 3시간은 남의 표시를 언제 거둘지 정할 뿐이다 */
function 내가주인인가(표시) { return Boolean(표시) && !표시.끝남 && 내표시인가(표시); }
/** 누가 아직 쓰는 중인가(GA7) — 3시간 안의 표시이거나, 만료된 표시라도 같은 호스트의 주인 프로세스가 살아 있다. 들기 · 데우기 상태가 같은 판정을 쓴다 */
function 누가쓰는중인가(표시, 지금) { return Boolean(표시) && !표시.끝남 && (쓰는중인가(표시, 지금) || Boolean(살아있는주인(표시))); }
/**
 * 남겨 둔 사본의 git 밖 파일(GA1 · GA3, 12-10 검수) — 무시된 항목을 링크를 따라가지 않고 걸어 보통 파일만 낸다.
 * 링크(들기가 잇는 node_modules — 끝이 끊는다)와 빈 폴더는 세지 않는다. 새로 만든 사본에는 없는 것들이라 하나라도 있으면 들기는 다시 쓰지 않는다:
 * 넘기기는 공용 쪽 시각을 바꾸거나 남의 일을 내놓을 수 있고, 체크아웃은 origin이 새로 추적하는 자리의 무시된 파일을 말없이 덮으며, 남은 낡은 파일을 다음 회차가 읽는다.
 */
function 남겨둔사본git밖(나) {
  const 파일 = [];
  const 걷기 = (상대) => {
    let st;
    // 그새 사라진 것만 건너뛴다 — 권한 오류(EACCES · EPERM)를 조용히 넘기면 못 본 파일을 덮는다(GB10)
    try { st = fs.lstatSync(path.join(나, 상대)); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    if (st.isSymbolicLink()) return;
    if (st.isDirectory()) { for (const d of fs.readdirSync(path.join(나, 상대))) 걷기(path.posix.join(상대, d)); return; }
    파일.push(상대);
  };
  for (const e of 무시항목(나)) if (e !== '.git') 걷기(e);
  return [...new Set(파일)].sort();
}
function 쓰는중표시쓰기(폴더, 값) {
  const 자리 = 쓰는중표시자리(폴더), 임시 = `${자리}.${process.pid}.tmp`;
  try { fs.writeFileSync(임시, `${JSON.stringify(값)}\n`); fs.renameSync(임시, 자리); }
  finally { fs.rmSync(임시, { force: true }); }
}
/** 표시를 지운다 — 없는 것(ENOENT)만 괜찮고 EPERM 같은 오류는 던진다(GB11): 못 지운 표시로 거짓 「남겨 둠」을 내지 않게 */
function 쓰는중표시지우기(폴더) { fs.rmSync(쓰는중표시자리(폴더), { force: true }); }

/**
 * 남겨 둔 사본 하나의 잠금(12-10 확정 설계 fe2e96ba3300 — GPT GA4 · GA8 · GA9, Fable P1-1 · P2-1 · P2-2) — OS 커널 잠금(tools/lib/OS잠금.js)이다.
 * 자리는 공용 git 폴더(git rev-parse --git-common-dir) 안 synk-warm-<작업>.lock.sqlite라 사본 안 git 밖 파일로 잡히지 않는다.
 * 들기 · 끝 · 남은사본 넘기기 · 데우기가 모두 이 잠금을 쥔 채 쓰는 중 표시를 다시 읽고 행동한다. 쥔 손이 있으면 기다리지 않고 거절한다.
 * 쥔 프로세스가 끝나거나 죽으면 커널이 바로 거두므로 낡은 잠금을 회수하는 길 자체가 없다.
 * 재진입(Fable P2-1): 같은 프로세스가 이미 쥔 작업의 잠금을 다시 부르면(들기 안의 남은사본 등) 바깥 손잡이를 그대로 쓰고 안쪽 풀기는 아무것도 하지 않는다.
 * 다른 프로세스 · 다른 작업은 그대로 OS 잠금으로 직렬화된다.
 */
const { OS잠금 } = require('./lib/OS잠금.js');
const 쥔사본잠금 = new Map();
function 남겨둔작업이름(폴더) { const m = 남겨둔사본꼴.exec(path.basename(path.resolve(String(폴더)))); return m ? `origin-${m[1].toLowerCase()}` : null; }
function 사본잠금자리(메인, 작업) { return path.resolve(메인, git(메인, ['rev-parse', '--git-common-dir']).trim(), `synk-warm-${작업}.lock.sqlite`); }
function 사본잠금쥐기(메인, 작업) {
  const 자리 = 사본잠금자리(메인, 작업);
  const 열쇠 = process.platform === 'win32' ? 자리.toLowerCase() : 자리;
  if (쥔사본잠금.has(열쇠)) return { 자리, 재진입: true, 풀기: () => {} };
  const 손 = OS잠금(자리, { 기다림ms: 0 });
  if (손.busy) return { 거절: `다른 손이 이 사본을 만지는 중(잠금 ${자리}) — 기다리지 않는다. 쥔 프로세스가 끝나거나 죽으면 OS가 바로 푼다` };
  쥔사본잠금.set(열쇠, 손);
  let 풀림 = false;
  return { 자리, 풀기: () => { if (풀림) return; 풀림 = true; 쥔사본잠금.delete(열쇠); 손.풀기(); } };
}
/** 잠금 DB · 권한 오류로 던지면 { 오류 }로 돌려준다(B2) — 바깥 명령이 멈추지 않고 정형 거절 · 종료 1로 끝나게 */
function 잠금쥐기시도(메인, 작업) {
  try { return 사본잠금쥐기(메인, 작업); }
  catch (e) { return { 오류: `사본 잠금을 쥐지 못함(잠금 오류) — ${String((e && e.message) || e)}` }; }
}
/** git을 던지지 않고 부른다 — { status, stdout, stderr } */
function git시도(폴더, args, 시간한도 = 120_000) {
  const r = spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: 폴더, encoding: 'utf8', env: git밖환경(), windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 시간한도 });
  return { status: r.error ? null : r.status, stdout: String(r.stdout || ''), stderr: String(r.stderr || (r.error && r.error.message) || '') };
}

/**
 * 남겨 둔 사본을 다시 써도 되는지 — 까닭이 하나라도 있으면 다시 쓰지 않는다. 남은파일은 보고에 그대로 보일 목록이다.
 * 같은 세션이 다시 부른 것(압축 · 깨어난 뒤 다시 들기)이면 이어 쓴다 — 맞추지 않고 들기 일만 한다.
 */
function 남겨둔사본살피기(나, 메인, 지금, 실행 = false) {
  const 까닭 = [], 남은파일 = [];
  const 표시 = 쓰는중표시읽기(나);
  // 주인은 세션으로만 가른다(GA6) — 같은 세션이 3시간 뒤 다시 불러도 자기 pid를 남의 주인으로 보지 않고 이어 쓴다
  const 내것 = 내가주인인가(표시);
  // 맞추기를 끝냈다고 적힌 내 표시만 이어 쓴다 — 표시를 적고 맞추다 멈춘 들기를 같은 세션이 다시 부르면 처음부터 살펴 다시 맞춘다(GA7)
  if (내것 && 표시.맞춤) return { 이어씀: true, 까닭, 남은파일, 표시 };
  let 미커밋 = [];
  try { 미커밋 = 미커밋들(나); } catch (e) { 까닭.push(`git 상태를 못 읽음 — ${e.message}`); }
  if (미커밋.length) { 까닭.push(`미커밋 파일 ${미커밋.length}개`); 남은파일.push(...미커밋.map((p) => `미커밋 ${p}`)); }
  // 올리지 않은 커밋 — --실행은 여기서 거절하지 않고 맞추기가 fetch로 받은 대상SHA 기준으로 확정한다(GA4: fetch 설정이 origin/master를 갱신하지 않으면
  // origin/master가 옛 커밋에 남아 앞 회차가 받은 커밋을 올리지 않은 것으로 잘못 센다). 미리 보기는 이 사본이 origin에서 마지막에 받아 적은 커밋(synk-warm-origin-sha)도 origin으로 친다
  const 안올린 = [];
  if (!실행) {
    const r = git시도(나, ['rev-list', '--oneline', 'HEAD', '--not', ...origin기준(나)], 60_000);
    if (r.status !== 0) 까닭.push(`올리지 않은 커밋을 확인 못 함(종료 ${r.status})`);
    else 안올린.push(...r.stdout.split('\n').filter(Boolean));
    if (안올린.length) { 까닭.push(`origin에 없는 커밋 ${안올린.length}개`); 남은파일.push(...안올린.map((c) => `origin에 없는 커밋 ${c}`)); }
  }
  // 떨어진 HEAD는 다시 쓰지 않는다(GA1) — 기본 가지를 옮기면 그 가지를 쥔 다른 작업본의 HEAD만 바뀐다. 기본 가지(worktree-<이름>)의 올리지 않은 커밋도 함께 알린다(B4)
  if (!git시도(나, ['symbolic-ref', '-q', 'HEAD'], 30_000).stdout.trim()) {
    까닭.push('가지가 떨어져 있어(detached HEAD) 다시 쓰지 못함 — 이 사본에서 기본 가지를 다시 체크아웃하거나 새 사본을 쓴다');
    const 기본가지 = `worktree-${path.basename(나)}`;
    if (커밋(나, `refs/heads/${기본가지}`)) {
      const r = git시도(나, ['rev-list', '--oneline', `refs/heads/${기본가지}`, '--not', ...origin기준(나)], 60_000);
      if (r.status !== 0) 까닭.push(`가지 ${기본가지}의 올리지 않은 커밋을 확인 못 함(종료 ${r.status})`);
      else {
        const 가지만 = r.stdout.split('\n').filter(Boolean).filter((c) => !안올린.includes(c));
        if (가지만.length) { 까닭.push(`가지 ${기본가지}에 origin에 없는 커밋 ${가지만.length}개(떨어진 HEAD 밖)`); 남은파일.push(...가지만.map((c) => `origin에 없는 커밋 ${c}`)); }
      }
    }
  }
  // 3시간이 지난 남의 표시라도 그 주인 프로세스가 같은 호스트에서 살아 있으면 장기 회차다(GA1)
  const 주인 = 표시 && !내것 && !쓰는중인가(표시, 지금) && !표시.끝남 ? 살아있는주인(표시) : null;
  if (주인) 까닭.push(`다른 회차가 아직 쓰는 중(표시는 3시간이 지났지만 ${주인})`);
  if (쓰는중인가(표시, 지금) && !내것) {
    const 분 = Math.max(0, Math.round((지금 - 표시.시작ms) / 60_000));
    까닭.push(`다른 회차가 쓰는 중(표시 ${표시.깨짐 ? '깨짐 · 파일 시각으로 ' : ''}${분}분 전 시작, 끝 없음 — 3시간이 지나야 다시 쓴다)`);
  }
  let 밖 = [];
  try { 밖 = 남겨둔사본git밖(나); } catch (e) { 까닭.push(`git 밖 파일을 확인 못 함 — ${e.message}`); }
  if (밖.length) { 까닭.push(`git 밖 파일 ${밖.length}개(앞 회차가 끝 없이 멈췄거나 끝 뒤에 남긴 것 — 넘기거나 덮지 않는다)`); 남은파일.push(...밖.map((p) => `git 밖 파일 ${p}`)); }
  return { 이어씀: false, 까닭, 남은파일 };
}

/** sha가 대상의 조상인가(같으면 참) — true · false · null(확인 못 함) */
function 조상인가(폴더, sha, 대상) {
  const r = git시도(폴더, ['merge-base', '--is-ancestor', sha, 대상], 60_000);
  return r.status === 0 ? true : r.status === 1 ? false : null;
}
/** ref가 가리키는 커밋 — 없으면 '' */
function 커밋(폴더, ref) { return git시도(폴더, ['rev-parse', '--verify', '-q', `${ref}^{commit}`], 30_000).stdout.trim(); }
/** 사본 git 폴더 안의 「origin에서 받은 커밋」 기록 파일 이름 — 들기 · 데우기가 git fetch origin master에 성공해 고정한 대상SHA만 적는다 */
const 받은origin이름 = 'synk-warm-origin-sha';
/** origin에서 받은 대상SHA를 사본 git 폴더에 적는다(-e3 GA5) — 옆 이름에 다 쓴 뒤 바꿔 끼운다. 못 쓰면 던진다 */
function 받은origin쓰기(폴더, sha) {
  const 자리 = path.join(git폴더(폴더), 받은origin이름), 임시 = `${자리}.${process.pid}.tmp`;
  try { fs.writeFileSync(임시, `${sha}\n`); fs.renameSync(임시, 자리); }
  finally { fs.rmSync(임시, { force: true }); }
}
/**
 * 「origin에 있다」로 칠 기준 — origin의 원격 추적 가지 전부와, 들기 · 데우기가 git fetch origin master로 받아 적은 커밋(GA4: 사용자 정의 fetch 설정이
 * origin/master를 갱신하지 않아도). FETCH_HEAD는 읽지 않는다(-e3 GA5) — git fetch other 같은 다른 원격의 fetch로도 덮여 origin에 없는 커밋을 놓친다.
 * 기록은 40자 hex이고 이 저장소에 실제 커밋으로 있을 때만 넣는다
 */
function origin기준(폴더) {
  let 받은 = '';
  try { 받은 = fs.readFileSync(path.join(git폴더(폴더), 받은origin이름), 'utf8').trim(); } catch {}
  const 쓸것 = /^[0-9a-f]{40}$/i.test(받은) && 커밋(폴더, 받은) === 받은.toLowerCase() ? [받은.toLowerCase()] : [];
  return ['--remotes=origin', ...쓸것];
}
/** 이 작업본에 sparse 무늬가 걸려 있는가 — 작업본 전용 설정이나 공용 설정의 core.sparseCheckout */
function sparse인가(폴더) { return /^true$/i.test(git시도(폴더, ['config', '--bool', '--get', 'core.sparseCheckout'], 30_000).stdout.trim()); }
/**
 * origin이 새로 추적할 자리 p가 체크아웃에 덮일 자리인가 — 덮일 것이 있으면 그 자리(상대 경로), 없으면 null(GB7).
 * 파일 · 링크가 있으면 덮인다. 폴더면 그 아래에 미추적 · 무시 파일이 하나라도 있을 때만 덮인다 — 추적 파일만 든 폴더(origin이 폴더를 파일로 바꾼 것)는
 * git이 체크아웃에서 깨끗이 치운다. 자리가 없는데 윗자리가 파일이면(origin이 파일을 폴더로 바꾼 것) 그 윗자리가 추적 파일일 때만 덮이지 않는다.
 */
function 새자리충돌(나, p, 있는폴더 = new Set()) {
  let st;
  try { st = fs.lstatSync(path.join(나, p)); }
  catch (e) {
    // Windows는 윗자리가 파일이어도 ENOTDIR 대신 ENOENT를 낸다 — 둘 다 윗자리를 걸어 본다
    if (e.code !== 'ENOTDIR' && e.code !== 'ENOENT') return null;
    const 조각 = p.split('/');
    for (let i = 1; i < 조각.length; i++) {
      const 위 = 조각.slice(0, i).join('/');
      if (있는폴더.has(위)) continue;
      let s;
      try { s = fs.lstatSync(path.join(나, 위)); } catch { return null; }
      if (s.isDirectory() && !s.isSymbolicLink()) { 있는폴더.add(위); continue; }
      return git시도(나, ['ls-files', '--error-unmatch', '--', 위], 60_000).status === 0 ? null : 위;
    }
    return null;
  }
  if (st.isSymbolicLink() || !st.isDirectory()) return p;
  const r = git시도(나, ['status', '--porcelain=v1', '-z', '--ignored=matching', '--untracked-files=all', '--', p], 300_000);
  return r.status !== 0 || r.stdout.length ? p : null;
}

/**
 * 깨끗한 남겨 둔 사본을 받은 origin master로 맞춘다 — 이 사본이 쥔 가지에서 git merge --ff-only <대상SHA> 한 번(바뀐 파일만). 실패하면 { 못함, 남은파일 }.
 * fetch 바로 뒤의 FETCH_HEAD 커밋(대상SHA)을 한 번 고정해 살피기 · 맞추기 · 확인을 모두 그 커밋으로 한다(GB8 · GB7) — 다른 회차의 fetch가 그새
 * 공용 origin/master를 옮기거나 fetch 설정이 origin/master를 갱신하지 않아도 살핀 판과 맞춘 판이 어긋나지 않는다.
 * 떨어진 HEAD는 다루지 않는다(GA1) — 살피기가 이미 거절한다. 가지를 쥔 작업본은 이 사본 하나뿐이라 다른 작업본의 HEAD를 건드릴 길이 없고,
 * 확인 뒤 누가 이 가지에 커밋을 쌓으면 그 커밋이 대상SHA의 조상이 아니어서 merge --ff-only가 작업 파일 · HEAD를 건드리지 않고 거절한다(GA11).
 * `맞추기전`은 시험용이다(fetch 뒤 · 다시 살피기 앞)
 */
function 남겨둔사본맞추기(나, 옵션 = {}) {
  const 알림 = [];
  // 받지 못하면 낡은 origin/master에서 시작하지 않는다(GA6) — 맞추지 않고 멈춘다
  const f = git시도(나, ['fetch', 'origin', 'master'], 120_000);
  if (f.status !== 0) return { 못함: `git fetch origin master 실패(종료 ${f.status}) — 낡은 origin/master로 맞추지 않는다: ${f.stderr.trim().split('\n').slice(-2).join(' ')}`, 알림 };
  // 방금 받은 커밋은 FETCH_HEAD에서 읽는다(GB7) — remote.origin.fetch가 origin/master를 갱신하지 않게 바뀌어 있어도 받은 그 커밋이다
  const 대상SHA = 커밋(나, 'FETCH_HEAD');
  if (!대상SHA) return { 못함: 'fetch 뒤 받은 커밋(FETCH_HEAD)을 읽지 못함', 알림 };
  // origin에서 받은 커밋은 사본 git 폴더에 따로 적는다(-e3 GA5) — 끝 · 미리 보기가 다른 원격이 덮을 수 있는 FETCH_HEAD 대신 이 기록을 origin으로 친다
  try { 받은origin쓰기(나, 대상SHA); } catch (e) { 알림.push(`origin에서 받은 커밋을 기록하지 못함(${e.code || e.message}) — 끝이 받은 커밋을 올리지 않은 것으로 볼 수 있다`); }
  if (옵션.맞추기전) 옵션.맞추기전();
  // fetch가 도는 동안 앞 회차의 늦은 작업이 파일을 남겼을 수 있다 — 맞추기 바로 앞에서 다시 본다(-b GA5). merge는 무시된 파일을 말없이 덮을 수 있다
  let 늦은 = [];
  try { 늦은 = [...미커밋들(나).map((p) => `미커밋 ${p}`), ...남겨둔사본git밖(나).map((p) => `git 밖 파일 ${p}`)]; }
  catch (e) { return { 못함: `맞추기 앞 다시 살피기 실패 — ${e.message}`, 알림 }; }
  // 이 사본이 쥔 가지만 옮긴다(GA1) — 떨어진 HEAD면 맞추지 않는다
  const 가지 = git시도(나, ['symbolic-ref', '--short', '-q', 'HEAD'], 30_000).stdout.trim();
  if (!가지) return { 못함: '가지가 떨어져 있어(detached HEAD) 다시 쓰지 못함 — 맞추지 않는다', 알림 };
  const 머리앞 = 커밋(나, 'HEAD');
  if (!머리앞) return { 못함: 'HEAD 커밋을 읽지 못함', 알림 };
  // 올리지 않은 커밋은 받은 대상SHA 기준으로 확정한다(GA4 · GB4) — origin이 되감겼거나(force-push) 이 가지에 올리지 않은 커밋이 있으면 맞추지 않는다
  const 조상 = 조상인가(나, 머리앞, 대상SHA);
  if (조상 === null) return { 못함: `HEAD(${머리앞.slice(0, 12)})가 받은 origin/master의 조상인지 확인 못 함 — 맞추지 않는다`, 알림 };
  if (!조상) {
    const 커밋들 = git시도(나, ['rev-list', '--oneline', 머리앞, '--not', 대상SHA], 60_000).stdout.split('\n').filter(Boolean);
    return { 못함: `origin에 없는 커밋 ${커밋들.length}개 — HEAD에 받은 origin/master(${대상SHA.slice(0, 12)})에 없는 커밋이 있다(덮지 않게 맞추지 않는다)`, 남은파일: 커밋들.map((c) => `origin에 없는 커밋 ${c}`), 알림 };
  }
  // 받는 동안 생긴 파일은 이미 받은 판이어도 거절한다(-e3 GA1) — 「이미 받은 판」으로 먼저 돌려주면 늦게 생긴 파일을 보고도 다시 씀이 된다
  if (늦은.length) return { 못함: `받는 동안 사본에 파일이 생겼다(${늦은.length}개) — 덮지 않게 맞추지 않는다`, 남은파일: 늦은, 알림 };
  // 이미 받은 판이면 git 변경 명령을 하나도 부르지 않는다
  if (머리앞 === 대상SHA) return { 파일: 0, 가지, 머리: 머리앞, 알림 };
  // --no-renames: 무시된 자리로 옮긴 파일도 새로 추적하는 자리로 잡는다
  const 새자리 = git시도(나, ['diff', '--no-renames', '--name-only', '-z', '--diff-filter=A', 'HEAD', 대상SHA], 300_000);
  if (새자리.status !== 0) return { 못함: `origin/master가 새로 추적하는 자리를 못 읽음(종료 ${새자리.status})`, 알림 };
  let 새자리들 = 새자리.stdout.split('\0').filter(Boolean);
  // 대소문자를 가리지 않는 파일시스템(Windows · core.ignorecase)에서는 origin이 추적 파일의 대소문자만 바꾼 자리(Plan.md → plan.md)가
  // 지금 추적 파일 그 자체다 — git이 맞추며 바꿔 쓰니 미추적 충돌로 보지 않는다(GB9). 다만 1:1 이름 바꿈일 때만이다(GA5):
  // 받은 판에서 지워진 추적 경로 하나와 소문자가 같은 새 경로 하나가 짝을 이룰 때만 뺀다. Plan.mp4가 받은 판에도 그대로 있고 plan.mp4가 새로 생기면
  // Plan.mp4는 지워진 경로가 아니라 짝이 없으므로 plan.mp4를 그대로 새 자리(무시된 자리 포함)로 살핀다.
  // 받은 판 전체에서도 그 소문자 경로가 하나뿐일 때만이다(-e3 GA4 · GA6) — Plan.mp4 · PLAN.mp4 → Plan.mp4 · plan.mp4처럼 남는 Plan.mp4와 새 plan.mp4가
  // 함께 있으면 지운 PLAN.mp4와 새 plan.mp4가 1:1로 보여도 이름 바꿈이 아니다. 받은 판 목록을 못 읽으면 빼지 않고 모두 살핀다
  if (새자리들.length && (대소문자무시 || /^true$/i.test(git시도(나, ['config', '--bool', '--get', 'core.ignorecase'], 30_000).stdout.trim()))) {
    const 지움 = git시도(나, ['diff', '--no-renames', '--name-only', '-z', '--diff-filter=D', 'HEAD', 대상SHA], 300_000);
    if (지움.status !== 0) return { 못함: `origin/master가 지운 자리를 못 읽음(종료 ${지움.status})`, 알림 };
    const 셈 = (목록) => { const m = new Map(); for (const p of 목록) m.set(p.toLowerCase(), (m.get(p.toLowerCase()) || 0) + 1); return m; };
    const 지운셈 = 셈(지움.stdout.split('\0').filter(Boolean)), 새셈 = 셈(새자리들);
    const 대상목록 = git시도(나, ['ls-tree', '-r', '--name-only', '-z', 대상SHA], 300_000);
    if (대상목록.status === 0) {
      const 대상셈 = 셈(대상목록.stdout.split('\0').filter(Boolean));
      새자리들 = 새자리들.filter((p) => { const k = p.toLowerCase(); return !(지운셈.get(k) === 1 && 새셈.get(k) === 1 && 대상셈.get(k) === 1); });
    }
  }
  const 차이 = git시도(나, ['diff', '--name-only', '-z', 'HEAD', 대상SHA], 300_000);
  const 파일 = 차이.status === 0 ? 차이.stdout.split('\0').filter(Boolean).length : null;
  if (옵션.새자리살피기전) 옵션.새자리살피기전();   // 시험용 — 다시 살핀 뒤 · 새로 추적할 자리 마지막 확인 앞
  // origin이 새로 추적할 자리는 맞추기 바로 앞에서 한 번 더 본다(GB7 — 추적 파일만 든 폴더는 git이 치우니 덮일 것으로 보지 않는다)
  const 있는폴더 = new Set();
  for (const p of 새자리들) {
    const 걸림 = 새자리충돌(나, p, 있는폴더);
    if (걸림 && !늦은.includes(`git 밖 파일 ${걸림}`) && !늦은.includes(`origin이 새로 추적하는 자리에 있는 파일 ${걸림}`)) 늦은.push(`origin이 새로 추적하는 자리에 있는 파일 ${걸림}`);
  }
  if (늦은.length) return { 못함: `받는 동안 사본에 파일이 생겼다(${늦은.length}개) — 덮지 않게 맞추지 않는다`, 남은파일: 늦은, 알림 };
  // sparse 무늬를 건 사본(데우기가 만든 가벼운 사본)에서는 git 2.56이 --no-overwrite-ignore를 지키지 않고 무시된 파일을 덮는다
  // (「already present … despite sparse patterns」 경고만 낸다, 12-10 실측). 그래서 origin이 무시 규칙에 걸리는 자리를 하나라도 새로 추적하면
  // 파일이 지금 없어도 맞추지 않는다(GA1) — 확인 뒤 · 맞추기 앞에 생긴 파일을 막을 길이 없다. 무시되지 않는 자리의 미추적 파일은 git이 원래 덮지 않는다
  if (새자리들.length && sparse인가(나)) {
    const ci = spawnSync('git', ['-c', 'core.quotepath=false', 'check-ignore', '--no-index', '-z', '--stdin'], { cwd: 나, input: `${새자리들.join('\0')}\0`, encoding: 'utf8', env: git밖환경(), windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 300_000 });
    if (ci.error || (ci.status !== 0 && ci.status !== 1)) return { 못함: `origin이 새로 추적하는 자리의 무시 여부를 확인 못 함(종료 ${ci.status}) — 맞추지 않는다`, 알림 };
    const 무시자리 = String(ci.stdout || '').split('\0').filter(Boolean);
    if (무시자리.length) return { 못함: `가벼운(sparse) 사본인데 origin이 무시 규칙에 걸리는 자리 ${무시자리.length}개를 새로 추적한다 — git 2.56은 sparse 사본에서 --no-overwrite-ignore를 지키지 않아 맞추지 않는다(새 사본을 쓴다)`,
      남은파일: 무시자리.map((p) => `origin이 새로 추적하는 무시된 자리 ${p}`), 알림 };
  }
  if (옵션.체크아웃직전) 옵션.체크아웃직전();   // 시험용 — 마지막 확인 뒤 · merge 바로 앞
  // 한 걸음으로 옮긴다(GA1 · GA11): merge --ff-only는 지금 HEAD가 대상SHA의 조상일 때만 작업 파일 · 인덱스 · 가지를 함께 옮기고, 아니면 아무것도 건드리지 않고 멈춘다.
  // --no-overwrite-ignore: 마지막 확인 뒤에 생긴 무시된 파일 자리를 덮지 않고 멈춘다(sparse가 아닌 사본의 막)
  const 짧게 = (x) => x.trim().split('\n').slice(-2).join(' ');
  const 연결 = () => git시도(나, ['symbolic-ref', '-q', 'HEAD'], 30_000).stdout.trim();
  // 대조할 앞 상태는 merge 바로 앞에서 읽는다 — 검사 뒤 다른 손이 가지를 옮겼어도 merge가 바꾼 것만 「바뀜」으로 센다
  const 직전 = 커밋(나, 'HEAD'), 연결앞 = 연결();
  // 검사한 HEAD · 가지와 merge 바로 앞의 HEAD · 가지가 하나라도 다르면 merge를 부르지 않는다(-e3 GA2 · GA7) — 밖에서 ref만 옮기면(update-ref)
  // 작업 파일 · 인덱스는 옛 판에 남은 채 merge가 「이미 최신」으로 끝나 다시 씀이 된다
  if (직전 !== 머리앞 || 연결앞 !== `refs/heads/${가지}`) {
    let 바뀐 = [];
    try { 바뀐 = 미커밋들(나); } catch {}
    // 그새 이 가지에 쌓인 커밋이 있으면 남은 것으로 보인다
    const 쌓인 = 직전 ? git시도(나, ['rev-list', '--oneline', 직전, '--not', 대상SHA], 60_000).stdout.split('\n').filter(Boolean) : [];
    return { 못함: `맞추기 바로 앞에 HEAD · 가지가 밖에서 바뀌었다(검사 ${머리앞.slice(0, 12)} · refs/heads/${가지} → 지금 ${(직전 || '없음').slice(0, 12)} · ${연결앞 || '떨어짐'}) — merge를 부르지 않았다(아무것도 맞추지 않았다)`,
      남은파일: [...쌓인.map((c) => `origin에 없는 커밋 ${c}`), ...바뀐.map((p) => `미커밋 ${p}`)], 알림 };
  }
  const m = spawnSync('git', ['-c', 'core.quotepath=false', 'merge', '--ff-only', '--no-overwrite-ignore', '--no-edit', '-q', 대상SHA],
    { cwd: 나, encoding: 'utf8', env: { ...git밖환경(), GIT_REFLOG_ACTION: '예약사본 맞추기' }, windowsHide: true, maxBuffer: 64 * 1024 * 1024, timeout: 1_800_000 });
  const 머리 = 커밋(나, 'HEAD'), 연결뒤 = 연결();
  if (m.error || m.status !== 0) {
    // 종료 코드만 보고 「아무것도 안 맞췄다」고 하지 않는다(GA9) — 앞뒤 HEAD · 가지 연결 · 작업 파일을 대조해 실제 상태를 알린다
    const 종료 = m.error ? m.error.code || m.error.message : m.status;
    const 오류글 = 짧게(String(m.stderr || ''));
    let 바뀐파일 = null;
    try { 바뀐파일 = 미커밋들(나); } catch {}
    if (머리 === 직전 && 연결뒤 === 연결앞 && 바뀐파일 && !바뀐파일.length) {
      // 그새 다른 손이 이 가지에 쌓은 커밋이 있으면 남은 것으로 보인다
      const 남 = git시도(나, ['rev-list', '--oneline', 'HEAD', '--not', 대상SHA], 60_000).stdout.split('\n').filter(Boolean).map((c) => `origin에 없는 커밋 ${c}`);
      return { 못함: `origin/master로 맞추지 못함 — git merge --ff-only가 종료 ${종료}로 거절했다. HEAD · 가지 · 작업 파일은 그대로다(아무것도 맞추지 않았다): ${오류글}`, 남은파일: 남, 알림 };
    }
    const 상태 = [
      머리 === 직전 ? `HEAD는 그대로(${(머리 || '없음').slice(0, 12)})` : `HEAD가 ${(직전 || '없음').slice(0, 12)} → ${(머리 || '없음').slice(0, 12)}로 바뀜${머리 === 대상SHA ? '(받은 판)' : ''}`,
      연결뒤 === 연결앞 ? `가지 연결 그대로(${연결뒤 || '떨어짐'})` : `가지 연결이 ${연결앞 || '떨어짐'} → ${연결뒤 || '떨어짐'}로 바뀜`,
      바뀐파일 === null ? '작업 파일 상태를 못 읽음' : 바뀐파일.length ? `미커밋 파일 ${바뀐파일.length}개` : '작업 파일 깨끗함',
    ].join(' · ');
    return { 못함: `git merge --ff-only가 종료 ${종료}로 끝났지만 사본이 바뀌었다(부분 전환 — ${상태}). 확인하고 손으로 맞춘다: ${오류글}`, 부분전환: true,
      남은파일: (바뀐파일 || []).map((p) => `미커밋 ${p}`), 알림 };
  }
  if (!머리 || 머리 !== 대상SHA || 연결뒤 !== `refs/heads/${가지}`) return { 못함: `맞춘 뒤 HEAD(${(머리 || '없음').slice(0, 12)} · ${연결뒤 || '떨어짐'})가 받은 origin/master(${대상SHA.slice(0, 12)} · refs/heads/${가지})와 다름`, 알림 };
  // 종료 0이어도 작업 파일 · 인덱스가 받은 판과 같은지 본다(-e3 GA7) — merge 도중 밖에서 ref만 옮겼으면 옛 판과의 차이가 git status에 드러난다
  let 뒤파일 = null;
  try { 뒤파일 = 미커밋들(나); } catch (e) { return { 못함: `맞춘 뒤 작업 파일 상태를 못 읽음 — ${e.message}`, 부분전환: true, 알림 }; }
  if (뒤파일.length) return { 못함: `git merge --ff-only는 종료 0이지만 작업 파일 · 인덱스가 받은 판과 다르다(부분 전환 — HEAD는 받은 판, 미커밋 파일 ${뒤파일.length}개). 확인하고 손으로 맞춘다`,
    부분전환: true, 남은파일: 뒤파일.map((p) => `미커밋 ${p}`), 알림 };
  return { 파일, 가지, 머리, 알림 };
}

/**
 * 공용 작업본에서 남겨 둘 사본을 한 번 만든다 — 미디어를 풀지 않는 가벼운 사본(실행.js의 light 무늬: --no-checkout → 이 사본에만 sparse 무늬 → 체크아웃).
 * 이미 있으면 상태만 보인다. --실행은 공용 git 폴더의 OS 잠금(synk-warm-<작업>.lock.sqlite)을 쥔 채 살피기부터 만들기까지 돌아 두 데우기가 겹치지 않는다(GA2).
 * 반쯤 만들다 실패하면 이 호출이 만든 사본만, 잃을 것이 없을 때만 force 없이 거둔다(만든사본거두기). 가지는 지우지 않고 남겨 두어 다음 데우기가 이어받는다.
 * `만들기전`은 시험용이다(살핀 뒤 · worktree add 직전).
 */
function 데우기(받은옵션 = {}) {
  const 옵션 = 옵션굳히기(받은옵션);
  const 작업 = 옵션.대상;
  if (!남겨둔작업.includes(작업)) throw new Error(`데우기 대상은 ${남겨둔작업.join(' · ')} 가운데 하나다: ${작업}`);
  const 메인 = 공용작업본(뿌리(옵션.저장소 || process.cwd()));
  const 자리 = 남겨둔사본자리(메인, 작업);
  if (!옵션.실행) return 데우기몸(메인, 작업, 자리, 옵션);
  // 들기 · 끝 · 남은사본과 같은 사본 잠금이다 — 데우기끼리도, 그 사본을 쓰는 회차와도 겹치지 않는다
  const 잠금 = 잠금쥐기시도(메인, 작업);
  if (잠금.오류 || 잠금.거절) return { 결과: '만들지 못함', 사본: 자리, 까닭: 잠금.오류 || 잠금.거절 };
  try { return 데우기몸(메인, 작업, 자리, 옵션); } finally { 잠금.풀기(); }
}
/**
 * 있는 남겨 둔 사본이 온전한가(GB9) — { 온전: true } · { 반쪽: true }(worktree add --no-checkout 뒤에 끊겨 index가 없고 .git 말고 아무것도 없다) · { 까닭 }.
 * 온전하다: HEAD 커밋이 있고, index가 있고, 작업본에서 사라진 추적 파일이 없고, 이 사본에 sparse 무늬가 걸려 있다.
 */
function 사본온전살피기(자리) {
  if (!커밋(자리, 'HEAD')) return { 까닭: 'HEAD 커밋을 읽지 못함' };
  const 경로 = (p) => path.resolve(자리, git시도(자리, ['rev-parse', '--git-path', p], 30_000).stdout.trim());
  let 남은항목;
  try { 남은항목 = fs.readdirSync(자리).filter((n) => n !== '.git'); } catch (e) { return { 까닭: `폴더를 읽지 못함 — ${e.code || e.message}` }; }
  if (!fs.existsSync(경로('index'))) {
    return 남은항목.length ? { 까닭: `index가 없는데 파일 ${남은항목.length}개가 있다(체크아웃이 끊김 — 남은 것을 확인하고 손으로 거둔다)` } : { 반쪽: true };
  }
  const 사라짐 = git시도(자리, ['ls-files', '-d', '-z'], 300_000);
  if (사라짐.status !== 0) return { 까닭: `추적 파일을 확인 못 함(종료 ${사라짐.status})` };
  const 사라진 = 사라짐.stdout.split('\0').filter(Boolean);
  if (사라진.length) return { 까닭: `작업본에서 사라진 추적 파일 ${사라진.length}개(체크아웃이 끝나지 않음 — 확인하고 손으로 거둔다)` };
  if (!sparse인가(자리) || !fs.existsSync(경로('info/sparse-checkout'))) return { 까닭: 'sparse 무늬가 없다(가벼운 사본이 아니다 — 확인하고 손으로 거둔다)' };
  return { 온전: true };
}
/**
 * 만들다 실패한 사본 안의 git 밖 파일(GB2) — index에 없는 파일 · 링크. 훅이 남긴 산출물 같은 것이라 있으면 사본을 지우지 않는다.
 * 그새 사라진 하위 항목(ENOENT)은 그 항목만 건너뛰고 이미 모은 목록은 그대로 둔다(GA3). 그 밖의 오류로 끝까지 걷지 못하면 null(지우지 않는 쪽).
 */
function 사본안git밖파일(자리) {
  const 열쇠 = (p) => (대소문자무시 ? p.toLowerCase() : p);
  const r = git시도(자리, ['ls-files', '-z'], 300_000);
  if (r.status !== 0) return null;
  const 추적 = new Set(r.stdout.split('\0').filter(Boolean).map(열쇠));
  const 밖 = [];
  const 걷기 = (상대) => {
    let st, 아래;
    try {
      st = fs.lstatSync(path.join(자리, 상대));
      if (st.isDirectory() && !st.isSymbolicLink()) 아래 = fs.readdirSync(path.join(자리, 상대));
    } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    if (아래) { for (const d of 아래) 걷기(`${상대}/${d}`); return; }
    if (!추적.has(열쇠(상대))) 밖.push(상대);
  };
  try { for (const d of fs.readdirSync(자리)) if (d !== '.git') 걷기(d); } catch { return null; }
  return 밖.sort();
}
/**
 * 만들다 실패한 사본을 force 없이 거둔다(GA12, Fable P2-1) — 잃을 것이 하나도 없다고 끝까지 확인한 미완성 사본만이다. 돌려주는 값: 남긴 까닭 목록(비면 거뒀다).
 * 거두는 조건: 잠금(index.lock · worktree lock)이 없고, git 밖 파일이 없고, 사본 폴더에 .git 말고 아무것도 없고, index가 없다(--no-checkout 뒤 체크아웃 전 상태).
 * index가 이미 있으면 미완성 사본이 아니니 손대지 않는다.
 * 거두는 길: .git(gitdir: 한 줄 파일)을 메모리에 받아 두고 그 파일 하나만 지운 뒤, 사본 폴더를 비재귀 rmdir로 지운다 — 그새 어떤 파일(추적 · 무시 · 미추적)이
 * 하나라도 생겼으면 OS가 폴더가 비어 있지 않다고 거절하므로 아무 파일도 지워지지 않는다. 그때는 .git을 그대로 되돌려 쓰고 까닭을 돌려준다.
 * 폴더가 지워졌으면 force 없는 git worktree remove로 .git/worktrees/<이름> 등록만 거둔다. 재귀 삭제 · read-tree · skip-worktree는 쓰지 않는다.
 * worktree prune은 부르지 않는다(-b GA2) — 공용 저장소 전체를 걸어 잠시 끊긴 드라이브의 다른 사본 등록까지 지울 수 있다
 */
function 만든사본거두기(메인, 자리, 시험 = {}) {
  const 까닭 = [];
  let gd = null;
  try { gd = git폴더(자리); } catch (e) { 까닭.push(`사본 git 폴더를 못 찾음 — ${e.code || e.message}`); }
  if (gd) for (const 이름 of ['index.lock', 'locked']) if (fs.existsSync(path.join(gd, 이름))) 까닭.push(`잠금 ${이름}이 있다`);
  const 밖 = 사본안git밖파일(자리);
  if (밖 === null) 까닭.push('사본 안을 끝까지 확인하지 못함');
  else if (밖.length) 까닭.push(`git 밖 파일이 있어(${밖.slice(0, 10).join(', ')}${밖.length > 10 ? ` 외 ${밖.length - 10}개` : ''})`);
  let 항목 = null;
  try { 항목 = fs.readdirSync(자리).filter((n) => n !== '.git'); } catch (e) { 까닭.push(`사본 폴더를 못 읽음 — ${e.code || e.message}`); }
  if (항목 && 항목.length && 밖 && !밖.length) 까닭.push(`체크아웃된 파일이 있다(.git 말고 ${항목.length}개)`);
  if (까닭.length) return 까닭;
  if (!gd) return ['사본 git 폴더를 못 찾음'];
  if (fs.existsSync(path.join(gd, 'index'))) return ['index가 이미 있어 미완성 사본이 아님 — 손대지 않는다'];
  const dotGit = path.join(자리, '.git');
  let dotGitRaw;
  try {
    if (!fs.lstatSync(dotGit).isFile()) return ['사본의 .git이 일반 파일이 아니다 — 손대지 않는다'];
    dotGitRaw = fs.readFileSync(dotGit);
  } catch (e) { return [`사본의 .git을 읽지 못함 — ${e.code || e.message}`]; }
  if (!dotGitRaw.toString('utf8').startsWith('gitdir:')) return ['사본의 .git이 gitdir: 파일이 아니다 — 손대지 않는다'];
  try { fs.unlinkSync(dotGit); } catch (e) { return [`사본의 .git을 지우지 못함 — ${e.code || e.message}`]; }
  if (시험.rmdir앞) 시험.rmdir앞();   // 시험용 — .git을 뗀 뒤 · rmdir 바로 앞
  try { fs.rmdirSync(자리); }   // 비재귀 — 폴더에 무엇이든 있으면 OS가 거절한다
  catch (e) {
    let 복구 = '';
    try { fs.writeFileSync(dotGit, dotGitRaw, { flag: 'wx' }); } catch (e2) { 복구 = ` · .git을 되돌리지 못함(${e2.code || e2.message}) — ${dotGit}에 「${dotGitRaw.toString('utf8').trim()}」 한 줄을 손으로 다시 쓴다`; }
    return [`사본 폴더가 비어 있지 않거나 쓰는 중이라 지우지 않는다(${e.code || e.message}) — 아무 파일도 지우지 않았다${복구}`];
  }
  const rm = git시도(메인, ['worktree', 'remove', 자리], 180_000);
  if (rm.status !== 0) return [`폴더는 거뒀지만 force 없는 worktree remove가 등록을 거두지 못함(종료 ${rm.status}) — ${rm.stderr.trim().split(/\r?\n/).slice(-1)[0] || ''}`];
  return [];
}
function 데우기몸(메인, 작업, 자리, 옵션) {
  const 가지 = `worktree-${path.basename(자리)}`;
  const 시작 = Date.now();
  let 자리있음 = false;
  try { fs.lstatSync(자리); 자리있음 = true; } catch {}
  let 등록 = null;
  try { 등록 = 등록사본(메인).find((w) => 같은길(w.폴더, 자리)) || null; } catch {}
  const wc = () => git시도(메인, ['config', '--bool', '--get', 'extensions.worktreeConfig'], 30_000).stdout.trim() === 'true';
  const wc켜기 = () => wc() || (git시도(메인, ['config', 'extensions.worktreeConfig', 'true'], 30_000).status === 0 && wc());
  let 무늬 = null;
  const 무늬걸고체크아웃 = (대상SHA) => {
    무늬 = require('./클로드예약/실행.js').buildLightSparsePatterns();
    const sp = spawnSync('git', ['-C', 자리, 'sparse-checkout', 'set', '--no-cone', '--stdin'], { input: `${무늬.join('\n')}\n`, encoding: 'utf8', env: git밖환경(), windowsHide: true, timeout: 60_000 });
    if (sp.status !== 0) return `sparse-checkout set 실패(종료 ${sp.status}) — ${String(sp.stderr || '').trim()}`;
    const co = git시도(자리, ['checkout', 'HEAD'], 1_800_000);
    if (co.status !== 0) return `체크아웃 실패(종료 ${co.status}) — ${co.stderr.trim()}`;
    // 체크아웃 바로 뒤에 대조한다(GA13) — post-checkout 훅이 새 커밋을 남겼으면 받은 판이 아니다
    const 머리 = 커밋(자리, 'HEAD');
    if (머리 !== 대상SHA) return `체크아웃 뒤 HEAD(${(머리 || '없음').slice(0, 12)})가 받은 커밋(${대상SHA.slice(0, 12)})과 다르다(체크아웃 훅이 커밋을 남겼을 수 있다)`;
    가볍게표식쓰기(자리);
    return null;
  };
  if (자리있음 || 등록) {
    if (!등록) return { 결과: '만들지 못함', 사본: 자리, 까닭: '자리에 git에 등록되지 않은 폴더가 있다 — 손대지 않는다(확인하고 손으로 거둔다)' };
    if (!자리있음) return { 결과: '만들지 못함', 사본: 자리, 까닭: '등록은 있는데 폴더가 없다(끊긴 드라이브이거나 지워진 사본) — git worktree list로 보고 손으로 거둔다' };
    // .git이 없으면 git이 위의 공용 작업본을 대신 본다 — 그 판정으로 「온전」 · 「반쪽」을 내지 않는다(GB8)
    if (!fs.existsSync(path.join(자리, '.git'))) return { 결과: '만들지 못함', 사본: 자리, 까닭: '등록은 있는데 사본 폴더에 .git이 없다(git이 위의 공용 작업본을 대신 보게 된다) — 손대지 않는다. git worktree list로 보고 손으로 거둔다' };
    const 온전 = 사본온전살피기(자리);
    if (온전.온전) {
      let 미커밋 = null;
      try { 미커밋 = 미커밋들(자리).length; } catch {}
      const 표시 = 쓰는중표시읽기(자리);
      return { 결과: '있음', 사본: 자리, 등록: true, 가지: 등록.가지, 머리: 등록.머리, 미커밋, 쓰는중: 누가쓰는중인가(표시, 옵션.지금 ?? Date.now()) };
    }
    // worktree add --no-checkout 뒤에 끊긴 반쪽 사본도 자동으로 마저 만들지 않는다(GA3, 구현 전 합의 ③) — 원인과 정리 길만 알린다
    if (온전.반쪽) return { 결과: '만들지 못함', 사본: 자리, 반쪽: true,
      까닭: `끊긴 반쪽 사본이다(.git만 있고 index · 체크아웃 없음 — 앞 데우기가 worktree add 뒤에 멈췄다). 자동으로 마저 만들지 않는다. 정리: 사본에 .git 말고 아무것도 없는지 보고 git worktree remove --force "${자리}"로 거둔 뒤(가지 ${등록.가지 || 가지}는 남는다) 데우기를 다시 돌린다` };
    return { 결과: '만들지 못함', 사본: 자리, 까닭: `있는 사본이 온전하지 않다 — ${온전.까닭}` };
  }
  const 가지있나 = () => git시도(메인, ['show-ref', '--verify', '--quiet', `refs/heads/${가지}`], 30_000).status === 0;
  const 가지있음 = 가지있나();
  // 있던 가지는 살핀 그 끝 커밋을 기억해 두고, 옮길 때 update-ref <새 값> <이 값> CAS로만 옮긴다 — 그새 누가 커밋을 쌓았으면 git이 거절한다
  let 검사한가지SHA = null;
  if (가지있음) {
    검사한가지SHA = 커밋(메인, `refs/heads/${가지}`);
    // 가지를 origin/master로 다시 맞춘다 — origin에 없는 커밋이 있으면 잃으니 만들지 않는다
    const 안올린 = 검사한가지SHA ? git시도(메인, ['rev-list', '--count', 검사한가지SHA, '--not', '--remotes=origin'], 30_000) : { status: null, stdout: '' };
    if (안올린.status !== 0 || 안올린.stdout.trim() !== '0')
      return { 결과: '만들지 못함', 사본: 자리, 까닭: `가지 ${가지}에 origin에 없는 커밋이 있거나 확인 못 함 — 손대지 않는다` };
  }
  if (!옵션.실행) return { 결과: '미리 보기', 사본: 자리, 가지, 가지있음 };
  const f = git시도(메인, ['fetch', 'origin', 'master'], 120_000);
  const 알림 = f.status === 0 ? [] : [`git fetch 실패(종료 ${f.status}) — 로컬 origin/master로 만든다(들기가 맞출 때 다시 받는다)`];
  // 받은 커밋을 한 번 고정해 끝까지 쓴다 — 받았으면 FETCH_HEAD(GB7: origin/master를 갱신하지 않는 fetch 설정이어도 받은 그 커밋), 못 받았으면 로컬 origin/master
  const 대상SHA = f.status === 0 ? 커밋(메인, 'FETCH_HEAD') : 커밋(메인, 'origin/master');
  if (!대상SHA) return { 결과: '만들지 못함', 사본: 자리, 까닭: '받을 origin/master 커밋을 읽지 못함', 알림 };
  if (가지있음) {
    // 받은 뒤 다시 본다(GB4) — origin이 되감겼으면 있던 가지의 커밋이 새 origin/master에 없다
    const 조상 = 조상인가(메인, 검사한가지SHA, 대상SHA);
    if (조상 !== true) return { 결과: '만들지 못함', 사본: 자리, 까닭: `가지 ${가지}(${검사한가지SHA.slice(0, 12)})가 받은 origin/master의 조상이 아니거나 확인 못 함 — 손대지 않는다`, 알림 };
    let 걸림 = true;
    try { 걸림 = 등록사본(메인).some((w) => w.가지 === 가지); } catch {}
    if (걸림) return { 결과: '만들지 못함', 사본: 자리, 까닭: `가지 ${가지}가 다른 사본에 걸려 있다(체크아웃돼 있거나 확인 못 함) — 옮기지 않는다`, 알림 };
  }
  // 만든사본: worktree add가 종료 0으로 끝난 사본 · 만든가지: worktree add -b가 종료 0으로 만든 가지(GA2 — add가 실패했으면 그 가지가 이 호출 것인지 입증할 수 없다)
  let 만든사본 = false, 만든가지 = false;
  const 실패 = (까닭) => {
    const 덧 = [];
    let 거둠 = false;
    // 이 호출이 만든 사본만, 잃을 것이 없을 때만 force 없이 거둔다(GA12) — 남기면 경로와 까닭을 알린다
    if (만든사본) {
      const 남긴까닭 = 만든사본거두기(메인, 자리, { rmdir앞: 옵션.거두기rmdir앞 });   // 거두기rmdir앞은 시험용
      거둠 = !남긴까닭.length;
      if (!거둠) 덧.push(`만든 사본을 지우지 않고 남긴다(${남긴까닭.join(' · ')}) — ${자리}를 확인하고 손으로 거둔다`);
    }
    // 가지는 어떤 경우에도 지우지 않는다(-e3 GA3 · GA8 · GA9) — 사본을 거둔 뒤 · 지우기 앞에 남이 그 가지를 옮기거나 쥘 틈을 닫을 길이 없다.
    // 남은 가지는 다음 데우기가 있던 가지 경로(origin에 없는 커밋 확인 → 새 사본에 붙이기 → update-ref CAS)로 안전하게 이어받는다
    if (거둠) 덧.push(`미완성 사본은 거뒀고 가지 ${가지}는 안전을 위해 그대로 두었다(다음 데우기가 이어받는다)`);
    else if (만든가지) 덧.push(`가지 ${가지}는 사본이 남아 그대로 둔다`);
    return { 결과: '만들지 못함', 사본: 자리, 까닭: [까닭, ...덧].join(' · '), 알림 };
  };
  if (!wc켜기()) return { 결과: '만들지 못함', 사본: 자리, 까닭: 'extensions.worktreeConfig를 켤 수 없어 가벼운 사본을 만들 수 없다', 알림 };
  fs.mkdirSync(path.dirname(자리), { recursive: true });
  if (옵션.만들기전) 옵션.만들기전();
  if (!가지있음) {
    // 없던 가지는 worktree add -b로 만들며 바로 이 사본이 쥔다(GB4) — 따로 만든 뒤 붙이는 틈이 없다.
    // add가 실패하면 그 자리의 사본 · 가지가 이 호출 것인지 입증할 수 없어 어느 것도 지우지 않는다(GA2)
    const add = git시도(메인, ['worktree', 'add', '--no-checkout', '-b', 가지, 자리, 대상SHA], 300_000);
    if (add.status !== 0) return 실패(`worktree add 실패(종료 ${add.status}) — 사본 · 가지를 지우지 않는다(그새 다른 손이 만들었을 수 있다): ${add.stderr.trim()}`);
    만든사본 = true;
    만든가지 = true;
  } else {
    // 있던 가지는 먼저 이 사본에 붙인다(GB4) — 다른 작업본이 그 가지를 쥐고 있으면 git이 거절하고, 붙으면 이 사본만 그 가지를 쥔다.
    // 그 뒤에야 살핀 값과 같을 때만 update-ref CAS로 옮긴다 — 남이 체크아웃 중인 가지의 끝을 옮기지 않는다
    const add = git시도(메인, ['worktree', 'add', '--no-checkout', 자리, 가지], 300_000);
    if (add.status !== 0) return 실패(`worktree add 실패(종료 ${add.status}) — 다른 사본이 가지 ${가지}를 쥐고 있으면 git이 거절한다: ${add.stderr.trim()}`);
    만든사본 = true;
    const 붙은머리 = 커밋(자리, 'HEAD');
    if (붙은머리 !== 검사한가지SHA) return 실패(`가지 ${가지}가 살핀 뒤 바뀌어 옮기지 않는다(update-ref CAS 거절) — 사본 HEAD ${(붙은머리 || '없음').slice(0, 12)} ≠ 살핀 ${검사한가지SHA.slice(0, 12)}`);
    const u = git시도(자리, ['update-ref', '-m', '예약사본 데우기', `refs/heads/${가지}`, 대상SHA, 검사한가지SHA], 30_000);
    if (u.status !== 0) return 실패(`가지 ${가지}가 살핀 뒤 바뀌어 옮기지 않는다(update-ref CAS 거절) — 손대지 않는다: ${u.stderr.trim()}`);
  }
  // 만든 사본이 받은 그 커밋에 서 있는지 대조한다(GB3)
  const 사본머리 = 커밋(자리, 'HEAD');
  if (사본머리 !== 대상SHA) return 실패(`만든 사본의 HEAD(${(사본머리 || '없음').slice(0, 12)})가 받은 커밋(${대상SHA.slice(0, 12)})과 다르다`);
  if (옵션.체크아웃전) 옵션.체크아웃전();
  const 못함 = 무늬걸고체크아웃(대상SHA);
  if (못함) return 실패(못함);
  // origin에서 받은 커밋이면 사본 git 폴더에 적는다(-e3 GA5) — 끝 · 미리 보기가 FETCH_HEAD 대신 이 기록을 origin으로 친다(못 받아 로컬 origin/master로 만들었으면 적지 않는다)
  if (f.status === 0) { try { 받은origin쓰기(자리, 대상SHA); } catch (e) { 알림.push(`origin에서 받은 커밋을 기록하지 못함(${e.code || e.message})`); } }
  return { 결과: '만듦', 사본: 자리, 가지, 무늬: 무늬.length, 초: Math.round((Date.now() - 시작) / 100) / 10, 알림 };
}

/** 회차를 시작할 때 — 뿌리 node_modules를 공용 작업본에 잇고(바로올리기의 관련 시험 · 도구가 찾는다), 멈춘 회차의 영상을 넘기고, 이 사본의 옛 판을 공용 판으로 맞춘다 */
function 들기(받은옵션 = {}) {
  const 옵션 = 옵션굳히기(받은옵션);
  const { 나, 메인 } = 짝(옵션.저장소 || process.cwd());
  if (!(남겨둔사본인가(나, 메인) && 옵션.실행)) return 들기몸(나, 메인, 옵션);
  // 세션 id가 없으면 표시의 주인을 적을 수 없다 — 같은 셸의 끝도 자기 표시로 알아보지 못해 막히니 처음부터 다시 쓰지 않는다(-b GA3)
  if (!지금세션()) return { 결과: '다시 쓰지 못함', 워크트리: 나, 까닭: ['세션 id 없음(CLAUDE_CODE_SESSION_ID) — 누가 쓰는지 표시할 수 없어 다시 쓰지 않는다. 예전대로 새 사본을 만든다'], 남은파일: [] };
  // 살피기 · 표시 쓰기 · 맞추기 · 들기 일(안의 남은사본까지)을 사본 잠금 하나 안에서 한다 — 그 사이 다른 프로세스의 들기 · 끝 · 남은사본 · 데우기가 이 사본을 만지지 못한다.
  // 안쪽 남은사본이 같은 작업의 잠금을 다시 불러도 재진입으로 통과한다(Fable P2-1)
  const 잠금 = 잠금쥐기시도(메인, 남겨둔작업이름(나));
  if (잠금.오류 || 잠금.거절) return { 결과: '다시 쓰지 못함', 워크트리: 나, 까닭: [잠금.오류 || 잠금.거절], 남은파일: [] };
  try { return 들기몸(나, 메인, 옵션); } finally { 잠금.풀기(); }
}
function 들기몸(나, 메인, 옵션) {
  const 시작 = Date.now();
  // 남겨 둔 사본이면 앞 회차가 남긴 것부터 본다 — 하나라도 있으면 아무것도 맞추지 않고 멈춘다
  let 다시씀 = null;
  if (남겨둔사본인가(나, 메인)) {
    {
      const 살핌 = 남겨둔사본살피기(나, 메인, 옵션.지금 ?? Date.now(), Boolean(옵션.실행));
      if (살핌.까닭.length) return { 결과: '다시 쓰지 못함', 워크트리: 나, 까닭: 살핌.까닭, 남은파일: 살핌.남은파일 };
      if (살핌.이어씀) {
        다시씀 = { 이어씀: true };
        // 같은 세션이 다시 들어오면 표시 시각을 지금으로 고친다(GB5) — 오래 이어 쓰는 회차가 3시간 만료에 걸려 남의 넘기기 · 남은사본에 내놓이지 않게
        if (옵션.실행) 쓰는중표시쓰기(나, { ...살핌.표시.원본, 시작: new Date(옵션.지금 ?? Date.now()).toISOString(), ...표시주인() });
      }
      else if (!옵션.실행) 다시씀 = { 미리: true };
      else {
        const 표시값 = { 시작: new Date(옵션.지금 ?? Date.now()).toISOString(), 세션: 지금세션(), 토큰: crypto.randomBytes(12).toString('hex'), ...표시주인(), 맞춤: false };
        쓰는중표시쓰기(나, 표시값);
        // 넘기기는 부르지 않는다 — git 밖 파일이 하나라도 있으면 살피기가 이미 멈췄다(GA1)
        const 맞춤 = 남겨둔사본맞추기(나, 옵션);
        if (맞춤.못함) {
          let 표시못지움 = null;
          try { 쓰는중표시지우기(나); } catch (e) { 표시못지움 = `쓰는 중 표시를 지우지 못함 — ${e.code || e.message}`; }
          let 남은 = 맞춤.남은파일 || [];
          if (!남은.length) { try { 남은 = 미커밋들(나).map((p) => `미커밋 ${p}`); } catch {} }
          return { 결과: '다시 쓰지 못함', 워크트리: 나, 까닭: [맞춤.못함, ...맞춤.알림, ...(표시못지움 ? [표시못지움] : [])], 남은파일: 남은 };
        }
        // 맞춘 뒤에 확정한다 — 같은 세션의 재시도가 이 칸을 보고서만 이어 쓴다(GA7)
        쓰는중표시쓰기(나, { ...표시값, 맞춤: true });
        다시씀 = { 파일: 맞춤.파일, 가지: 맞춤.가지, 알림: 맞춤.알림 };
      }
    }
  }
  const 모듈 = path.join(나, 'node_modules'), 공용모듈 = path.join(메인, 'node_modules');
  let 연결 = '있음';
  let 모듈있음 = false;
  try { fs.lstatSync(모듈); 모듈있음 = true; } catch {}
  if (!모듈있음) {
    if (!fs.existsSync(공용모듈)) 연결 = '공용 쪽에도 없음';
    else if (옵션.실행) { fs.symlinkSync(공용모듈, 모듈, 'junction'); 연결 = '이음'; }
    else 연결 = '이을 것';
  }
  const 앱사본 = !이름으로든사본(나) && !다시씀;
  // 다시 부르면 끝난 모습을 지운다 — 이 세션이 일을 다시 이으니 다음 회차가 이 사본을 다시 본다
  if (앱사본 && 옵션.실행) 회차표시쓰기(나, { 종류: '예약 회차', 시작: new Date().toISOString() });
  const 자리 = 사본자리(옵션);
  const 옆링크 = 같은길(path.dirname(나), 자리) ? 옆링크맞추기(자리, 메인, 옵션.실행) : [];
  // 12-04: 비영상 오리진 C: 사본은 미디어 9.3 GB를 쓰지 않는다 — 가볍게로 뺀다. 영상 예약 · D: 앱 사본은 손대지 않는다(11-04)
  const 가볍게결과 = 비영상오리진인가(나, 메인) ? 들기가볍게(나, 옵션) : null;
  const 남은 = 남은사본({ ...옵션, 저장소: 나 });
  // 끝을 거치지 못한 옛 예약 사본(만들다 멈춘 12GB 사본 등)이 있으면 치우기를 분리 자식으로 띄운다(12-13) — 회차를 붙잡지 않는다.
  // 시험(NODE_TEST_CONTEXT)과 OS 임시 폴더 아래 작업본에서는 띄우지 않는다
  const 옛사본 = 옵션.실행 && !process.env.NODE_TEST_CONTEXT && !임시아래인가(메인) ? 치우기띄우기(나, 메인, 옵션.지금 ?? Date.now()) : null;
  // 남은 사본의 영상을 넘긴 뒤에 맞춘다 — 멈춘 회차가 공용 쪽에 넘긴 더 늦은 판까지 받는다.
  // 같은 세션이 -warm 사본에 다시 들어온 것(이어 씀)이면 건너뛴다(GB5) — 이 세션이 쓰던 영상을 공용의 더 늦은 동명 판으로 덮지 않는다
  const 옛판 = 다시씀 && 다시씀.이어씀 ? { 맞춤: [], 못함: [], 건너뜀: '이어 씀' } : 옛판맞추기(나, 메인, 옵션.실행, 옵션.지금 ?? Date.now());
  if (다시씀 && 다시씀.파일 !== undefined) 다시씀.초 = Math.round((Date.now() - 시작) / 100) / 10;
  // 안의 남은사본이 낸 잠금 오류를 삼키지 않는다(GB13) — 들기 결과의 오류와 종료 코드 1로 드러난다
  const 오류 = (남은.오류 || []).map((o) => ({ ...o, 까닭: `남은사본 — ${o.까닭}` }));
  return { 결과: 옵션.실행 ? '들어옴' : '미리 보기', 워크트리: 나, ...(다시씀 ? { 다시씀 } : {}), node_modules: 연결, 앱사본, 옆링크, ...(가볍게결과 ? { 가볍게: 가볍게결과 } : {}), 옛판, 남은사본: 남은, ...(옛사본 ? { 옛사본치우기: 옛사본 } : {}), ...(오류.length ? { 오류 } : {}) };
}

function 남은사본(받은옵션 = {}) {
  const 옵션 = 옵션굳히기(받은옵션);
  const 시작 = path.resolve(옵션.저장소 || process.cwd());
  const 나 = 뿌리(시작);
  const 메인 = 공용작업본(나);
  return 기억과함께(메인, () => 남은사본몸(나, 메인, 옵션));
}
function 남은사본몸(나, 메인, 옵션) {
  const 내자리 = 나.toLowerCase();
  // 시각은 한 곳에서 정한다(B1) — 시험이 준 지금을 남겨 둔 사본 판정에도 똑같이 쓴다
  const 지금ms = 옵션.지금 ?? Date.now();
  const 자리 = 사본자리(옵션);
  const 볼것 = [], 남겨둔볼것 = [];
  for (const { 폴더 } of 등록사본(메인)) {
    const 이름 = path.basename(폴더);
    const 회차자리 = /[\\/]\.claude[\\/]worktrees[\\/]/i.test(폴더) || 같은길(path.dirname(폴더), 자리);
    if (!회차자리 || 폴더.toLowerCase() === 내자리 || !fs.existsSync(폴더)) continue;
    // 표시 없는 앱 사본은 사람이 여는 세션일 수 있다 — 그 영상을 넘기거나 이어 받으라고 보이지 않는다
    const 표시 = 회차표시읽기(폴더);
    // 남겨 둔 사본은 끝 없이 멈춘 것(표시가 3시간 넘게 남은 것)만 본다 — 끝난 사본을 회차마다 다시 걷지 않는다(GA5).
    // 아직 일하는 흔적은 잠금 안에서 다시 본다(아래)
    if (남겨둔사본인가(폴더, 메인)) {
      const 쓰는표시 = 쓰는중표시읽기(폴더);
      if (쓰는표시 === null || 쓰는중인가(쓰는표시, 지금ms)) continue;
      남겨둔볼것.push({ 폴더 });
      continue;
    } else if (!예약이름.test(이름) && 표시 === null) continue;
    볼것.push({ 폴더, 표시 });
  }
  const 결과 = [];
  let 끝난그대로 = 0;
  for (const 줄 of 사본들보기(볼것, 메인, 옵션)) {
    if (줄 === '끝난그대로') 끝난그대로 += 1;
    else 결과.push(줄);
  }
  // 남겨 둔 사본은 일꾼에 맡기지 않고 여기서 하나씩 사본 잠금을 쥔 채 표시를 다시 읽는다(-b GA7) — 고른 뒤 다른 회차가 들어와 새 표시를 썼으면 보이지 않는다.
  // --실행이어도 공용으로 넘기지 않는다(GA10) — 남겨 둔 사본은 소유 세션의 끝에서만 넘긴다. 사본 경로와 남은 파일만 보이고 건너뛴다. 잠금을 못 쥐면 누가 만지는 중이니 건너뛴다
  if (남겨둔볼것.length && 옵션.남겨둔사본고른뒤) 옵션.남겨둔사본고른뒤();
  // 잠금 충돌(누가 쥐고 있음)만 건너뛰고, 잠금 DB · 권한 같은 잠금 오류와 흔적을 읽지 못한 오류는 숨기지 않고 오류로 적는다(GB10 · GA8) — 종료 코드로도 드러난다
  const 오류 = [];
  for (const { 폴더 } of 남겨둔볼것) {
    let 잠금;
    try { 잠금 = 사본잠금쥐기(메인, 남겨둔작업이름(폴더)); }
    catch (e) { 오류.push({ 폴더, 까닭: `사본 잠금을 쥐지 못함 — ${String((e && e.message) || e)}` }); continue; }
    if (잠금.거절) continue;
    try {
      const 쓰는표시 = 쓰는중표시읽기(폴더);
      if (쓰는표시 === null || 쓰는중인가(쓰는표시, 지금ms)) continue;
      // 3시간이 지났어도 주인 프로세스가 살아 있거나 최근 30분 안에 고친 파일이 있으면 아직 일하는 회차다(GA1)
      const 흔적 = 아직일하는흔적(폴더, 쓰는표시, 지금ms);
      if (흔적 && 흔적.오류) { 오류.push({ 폴더, 까닭: `아직 일하는지 확인 못 함 — ${흔적.오류}` }); continue; }
      if (흔적) continue;
      결과.push(남겨둔사본보기(폴더));
    } finally { 잠금.풀기(); }
  }
  return { 결과: 옵션.실행 ? '넘김' : '미리 보기', 공용작업본: 메인, 사본: 결과, 끝난그대로, 오류 };
}

/** 끝 없이 멈춘 남겨 둔 사본 하나 — 넘기지 않고(GA10) 경로 · 미커밋 · 남은 git 밖 파일만 보일 줄 */
function 남겨둔사본보기(폴더) {
  let 미커밋목록 = null, 남은파일 = null;
  try { 미커밋목록 = 미커밋들(폴더); } catch {}
  try { 남은파일 = 남겨둔사본git밖(폴더); } catch {}
  return { 이름: path.basename(폴더), 폴더, 남겨둔: true, 미커밋: 미커밋목록 && 미커밋목록.length, 미커밋편: [], 미커밋목록: 미커밋목록 && 미커밋목록.slice(0, 20),
    남은파일: 남은파일 && 남은파일.slice(0, 50), 넘김: { 결과: `건너뜀 — ${소유자만안내}`, 파일: 남은파일 ? 남은파일.length : null, 셈: {}, 공용이더새것: [] } };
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

/**
 * 끝을 거치지 못하고 남은 옛 예약 사본 치우기(12-13 C: 공간) — 공용 작업본 .claude/worktrees 바로 아래 sched-<작업>-<MMDD>-<HHmm>만 본다.
 * 원인: EnterWorktree가 사본을 만드는 git을 한도에 걸려 끊으면 부모 git만 꺼지고 자식(체크아웃)은 끝까지 돌아, 전체(약 12GB) 사본이
 * 「locked initializing」인 채 남는다. 회차는 그 사본에 들어가지 못해 들기(가볍게)도 끝(지우기)도 거치지 않는다.
 * 치우는 조건(모두): 이름 시각 · 사본 폴더 · 관리 폴더의 가장 늦은 시각이 한도(잠금 initializing이면 3시간, 잠금 없으면 24시간)보다 오래됐고,
 * 남겨 둔 사본(-warm)이나 지금 이 사본이 아니며, 다른 까닭의 잠금(git worktree lock)이 없고, HEAD와 기본 가지 worktree-<이름>에 origin에 없는 커밋이 없고,
 * 미커밋 · git 밖 파일(무시된 것 포함, 링크는 빼고)이 하나도 없다. 하나라도 못 재면 두고 까닭을 적는다.
 * 치우는 길(12-13 GPT GA2 · r2 GA6 · r3 GA2 · GA3, 두 단계 이름):
 *   ① 잠겼으면 unlock → 사본 폴더를 <이름>.치우는중-<pid>로 옮긴다. 안에서 쓰는 프로세스(작업 폴더 · 열린 파일)가 있으면 Windows가
 *      옮기기를 거절하고, 옮긴 뒤에는 옛 경로로 새 파일이 들어올 수 없다. 이 이름은 「확인 전」이라 절대 지우지 않는다.
 *   ② 옮긴 폴더를 다시 봐 git 밖 파일 · 바뀜이 하나라도 있으면(링크는 빼고) 제자리로 되돌리고 잠금도 되돌린다.
 *   ③ 깨끗하면 <이름>.지울것-<pid>로 한 번 더 옮긴다. 지우는 것은 이 이름뿐이다. 링크(공용 node_modules 정션 등)는 이 뒤에야 끊는다 —
 *      옮기기가 거절된 산 세션의 링크를 다치지 않게(12-14 Fable 설계 검토). 지울 때 rmSync도 정션 너머를 따라가지 않는다.
 *   ④ 등록은 git worktree remove · prune으로 원래 경로를 겨누지 않고(그새 그 자리에 다시 만든 사본을 지울 수 있다), 옮긴 폴더의 .git이 가리키는
 *      공용 worktrees/<id> 관리 폴더가 원래 자리를 되짚고 원래 자리가 비어 있을 때만 그 관리 폴더를 지운다. 그다음 지울것 폴더를 지운다.
 *   멈춘 자리는 다음 회차가 잇는다. 치우는중은 원래 자리가 비었으면 되돌리기만 하고(다음 회차가 처음부터 다시 본다), 지울것은 ④부터 마저 하고
 *   origin에 다 든 worktree-<이름> 가지도 지운다.
 * 사본의 .git이 공용 저장소의 worktrees/ 관리 폴더를 가리키고 그 관리 폴더가 이 사본을 되짚을 때만 본다(GA6). 지운 뒤 origin에 다 든 가지 worktree-<이름>도 지운다.
 * 등록이 풀리고 .git 파일만 남은 껍데기(그 .git이 가리키는 관리 폴더가 없음)는 24시간 뒤 .git 하나를 지우고 비재귀 rmdir로 거둔다.
 * 겹침은 공용 git 폴더의 OS 잠금(synk-warm-sched-sweep)이 막는다. 미리 보기(실행 아님)는 아무것도 지우지 않는다.
 */
const 옛사본한도ms = 24 * 60 * 60_000;
const 치우는중꼴 = /^(sched-.+-\d{4}-\d{4})\.치우는중-\d+$/;   // 옮겼고 아직 확인 전 — 지우지 않고 되돌리기만 한다
const 지울것꼴 = /^(sched-.+-\d{4}-\d{4})\.지울것-\d+$/;     // 옮긴 뒤 확인을 거쳤다 — 지우는 이름은 이것뿐이다
const 단계꼴 = (n) => 치우는중꼴.test(n) || 지울것꼴.test(n);
const 멈춘사본한도ms = 3 * 60 * 60_000;
function 이름시각(이름, 지금ms) {
  const m = /-(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(이름);
  if (!m) return 0;
  const 해 = new Date(지금ms).getFullYear();
  for (const y of [해, 해 - 1]) {
    const t = new Date(y, Number(m[1]) - 1, Number(m[2]), Number(m[3]), Number(m[4])).getTime();
    if (Number.isFinite(t) && t <= 지금ms + 24 * 60 * 60_000) return t;
  }
  return 0;
}
function 늦은시각(경로들) {
  let 늦음 = 0;
  for (const p of 경로들) { try { 늦음 = Math.max(늦음, fs.lstatSync(p).mtimeMs); } catch {} }
  return 늦음;
}
/** 사본 안 git 밖 항목 가운데 링크가 아닌 것이 있는가 → { 링크: [절대 경로], 남은: [상대 경로] } (status를 못 읽으면 던진다). 추적 파일의 바뀜 · 지움 · 종류 바뀜도 남은이다.
 *  남은 것이 20개면 더 걷지 않는다 — 어차피 두는 사본이라 무시된 큰 폴더(node_modules 사본 등)를 끝까지 걷지 않는다 */
function 치울사본git밖(자리) {
  const r = git(자리, ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--ignored=matching']);
  const 링크 = [], 남은 = [];
  const 걷기 = (상대, 깊이) => {
    if (남은.length >= 20) return;
    const 절대 = path.join(자리, 상대);
    let st;
    try { st = fs.lstatSync(절대); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
    if (st.isSymbolicLink()) { 링크.push(절대); return; }
    if (!st.isDirectory()) { 남은.push(상대); return; }
    if (깊이 > 40) { 남은.push(상대); return; }
    for (const d of fs.readdirSync(절대)) 걷기(path.join(상대, d), 깊이 + 1);
  };
  for (const 줄 of r.split('\0').filter(Boolean)) {
    if (남은.length >= 20) break;
    // ??(git 밖) · !!(무시됨)만 안을 걷는다. 그 밖의 줄(추적 파일의 바뀜 · 지움 · 종류 바뀜, 이름 바꿈의 옛 이름 토막까지)은 모두 남은이다(r2 GA1 · GA2)
    if (!줄.startsWith('?? ') && !줄.startsWith('!! ')) { 남은.push(/^.. /.test(줄) ? 줄.slice(3) : 줄); continue; }
    const 상대 = 줄.slice(3).replace(/\/$/, '');
    걷기(상대, 0);
  }
  return { 링크, 남은 };
}
function origin에없는커밋(메인, 대상) {
  return git(메인, ['rev-list', '-n', '1', 대상, '--not', '--remotes=origin']).trim();
}
function 링크지우기(절대) {
  try { fs.unlinkSync(절대); } catch { fs.rmdirSync(절대); }
}
/**
 * 옮긴(확인을 거친) 사본의 등록을 거둔다 → 막힌 까닭이나 null. 옮긴 폴더의 .git이 가리키는 관리 폴더가 공용 worktrees/ 바로 아래이고, 그 gitdir이
 * 원래 자리의 .git을 되짚고, 원래 자리가 비어 있을 때만 거둔다. 원래 경로를 겨누는 git worktree remove · prune은 쓰지 않는다(r3 GA3).
 * 거둘 때는 관리 폴더를 지우지 않고 지울것 폴더 안(.git-거둔관리)으로 옮긴 뒤 다시 본다. 그새 같은 자리 · 같은 id로 다시 만든 사본이 있으면
 * (원래 자리가 생겼거나 gitdir이 바뀜) 제자리로 되돌리고 막힘으로 둔다 — 남의 새 등록을 소리 없이 지우지 않는다(r4 GA1). 지우는 것은 지울것 폴더째다.
 */
function 옮긴사본등록거두기(옮긴곳, 원래, 관리방, 옵션 = {}) {
  let 글;
  try { 글 = fs.readFileSync(path.join(옮긴곳, '.git'), 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  const m = /^gitdir:\s*(.+?)\s*$/m.exec(글);
  if (!m) return '.git 파일에 gitdir이 없다';
  const 관리 = path.resolve(옮긴곳, m[1]);
  if (!fs.existsSync(관리)) return null;   // 이미 거뒀다
  const 안 = path.relative(관리방.toLowerCase(), 관리.toLowerCase());
  if (!안 || 안.startsWith('..') || path.isAbsolute(안) || /[\\/]/.test(안)) return '관리 폴더가 공용 worktrees/ 바로 아래가 아니다';
  const 되짚음 = fs.readFileSync(path.join(관리, 'gitdir'), 'utf8').trim();
  if (path.resolve(관리, 되짚음).toLowerCase() !== path.join(원래, '.git').toLowerCase()) return '관리 폴더가 다른 자리를 가리킨다(그새 다시 만든 사본일 수 있다)';
  if (fs.existsSync(원래)) return '원래 자리에 그새 무엇이 생겼다';
  const 거둔곳 = path.join(옮긴곳, '.git-거둔관리');
  fs.renameSync(관리, 거둔곳);
  if (옵션.관리옮긴뒤) 옵션.관리옮긴뒤(원래);   // 시험용 — 관리 폴더를 옮긴 바로 뒤
  let 그대로 = false;
  try { 그대로 = !fs.existsSync(원래) && path.resolve(관리, fs.readFileSync(path.join(거둔곳, 'gitdir'), 'utf8').trim()).toLowerCase() === path.join(원래, '.git').toLowerCase(); } catch { /* 못 읽으면 바뀐 것으로 본다 */ }
  if (그대로) return null;
  let 되돌림 = false;
  if (!fs.existsSync(관리)) { try { fs.renameSync(거둔곳, 관리); 되돌림 = true; } catch { /* 아래 까닭에 적는다 */ } }
  return `관리 폴더를 옮긴 사이 원래 자리나 등록이 바뀌었다 — ${되돌림 ? '제자리로 되돌렸다' : `되돌리지 못해 ${path.basename(옮긴곳)}/.git-거둔관리에 둔다, 손으로 본다`}`;
}
// Linux는 작업 중인 디렉터리도 rename할 수 있다. 같은 계정에서 보이는 프로세스의 현재 작업 폴더와
// 열린 경로를 옮기기 전후에 확인한다. 메모리 매핑만 남은 파일과 격리된 계정은 검사하지 않는다.
function 리눅스사용확인(자리) {
  if (process.platform !== 'linux') return;
  const 루트 = fs.realpathSync.native(자리);
  const 사라짐 = (e) => e.code === 'ENOENT' || e.code === 'ESRCH';
  function 확인(링크) {
    let 대상;
    try { 대상 = fs.readlinkSync(링크); }
    catch (e) { if (사라짐(e)) return; throw e; }
    if (대상 === 루트 || 대상.startsWith(루트 + '/')) {
      throw Object.assign(new Error('쓰는 손이 있어 옮기지 못함(사본 사용 중)'), { code: 'EBUSY' });
    }
  }
  for (const pid of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(pid)) continue;
    const 폴더 = '/proc/' + pid;
    try {
      if (fs.lstatSync(폴더 + '/cwd').uid !== process.geteuid()) continue;
      확인(폴더 + '/cwd');
      확인(폴더 + '/exe');
      for (const fd of fs.readdirSync(폴더 + '/fd')) 확인(폴더 + '/fd/' + fd);
    } catch (e) {
      // 리눅스가 열람을 금지한 다른 프로세스는 검사 범위 밖이다. /proc 자체를 읽지 못하면 중단한다.
      if (!사라짐(e) && e.code !== 'EACCES' && e.code !== 'EPERM') throw e;
    }
  }
}

function 옛예약사본치우기(받은옵션 = {}) {
  const 옵션 = 옵션굳히기(받은옵션);
  const 시작 = path.resolve(옵션.저장소 || process.cwd());
  const 메인 = 공용작업본(뿌리(시작));
  const 지금ms = 옵션.지금 ?? Date.now();
  const 방 = path.join(메인, '.claude', 'worktrees');
  const 결과 = { 결과: 옵션.실행 ? '치움' : '미리 보기', 공용작업본: 메인, 치움: [], 둠: [], 껍데기: [], 가지: [], 오류: [] };
  let 이름들, 치우는중;
  try {
    const 모두 = fs.readdirSync(방);
    이름들 = 모두.filter((n) => 예약이름.test(n) && !남겨둔사본꼴.test(n));
    치우는중 = 모두.filter(단계꼴);
  } catch { return 결과; }
  if (!이름들.length && !치우는중.length) return 결과;
  let 잠금 = null;
  if (옵션.실행) {
    잠금 = 잠금쥐기시도(메인, 'sched-sweep');
    if (잠금.오류 || 잠금.거절) { 결과.오류.push({ 폴더: 방, 까닭: 잠금.오류 || 잠금.거절 }); return 결과; }
  }
  try {
    const 내자리 = path.resolve(시작).toLowerCase();
    const 등록 = new Map(등록사본(메인).map((s) => [path.resolve(s.폴더).toLowerCase(), s]));
    const 관리방 = path.resolve(메인, git(메인, ['rev-parse', '--git-common-dir']).trim(), 'worktrees');
    // origin에 다 든 이 도구의 기본 가지만 지운다 — 그사이 앞서 나갔거나 확인하지 못했으면 지우지 않는다(-D 전에 다시 본다, GA11)
    const 가지거두기 = (b) => {
      if (git시도(메인, ['rev-parse', '--verify', '-q', `refs/heads/${b}`]).status !== 0) return;
      const 앞섬 = git시도(메인, ['rev-list', '-n', '1', `refs/heads/${b}`, '--not', '--remotes=origin']);
      if (앞섬.status !== 0 || 앞섬.stdout.trim()) return;
      if (git시도(메인, ['branch', '-D', b]).status === 0) 결과.가지.push(b);
    };
    // 앞 회차가 멈춘 자리를 잇는다. 치우는중(확인 전)은 지우지 않고 원래 자리로 되돌리기만 하고, 지울것(확인 뒤)만 등록을 거두고 지운다
    for (const 이름 of 치우는중.sort()) {
      const 자리 = path.join(방, 이름);
      const 확인함 = 지울것꼴.test(이름);
      const 원래 = path.join(방, (확인함 ? 지울것꼴 : 치우는중꼴).exec(이름)[1]);
      let st;
      try { st = fs.lstatSync(자리); } catch { continue; }
      if (st.isSymbolicLink() || !st.isDirectory()) { 결과.둠.push({ 이름, 까닭: '폴더가 아니다(링크 · 파일)' }); continue; }
      if (!확인함) {
        if (!옵션.실행) { 결과.둠.push({ 이름, 까닭: '옮긴 뒤 확인 전에 멈춤 — 실행하면 원래 자리로 되돌린다' }); continue; }
        if (fs.existsSync(원래)) { 결과.오류.push({ 폴더: 자리, 까닭: '옮긴 뒤 확인 전에 멈췄는데 원래 자리가 다시 쓰였다 — 지우지 않는다, 손으로 본다' }); continue; }
        try { fs.renameSync(자리, 원래); 결과.둠.push({ 이름: path.basename(원래), 까닭: '옮긴 뒤 확인 전에 멈춘 사본을 원래 자리로 되돌림 — 다음 회차가 처음부터 다시 본다' }); }
        catch (e) { 결과.오류.push({ 폴더: 자리, 까닭: `옮긴 뒤 확인 전에 멈춘 사본을 되돌리지 못함(${e.code || e.message}) — 지우지 않는다` }); }
        continue;
      }
      if (!옵션.실행) { 결과.치움.push({ 이름, 까닭: '확인을 거친 뒤 지우다 멈춘 사본', 미리: true }); continue; }
      let 막힘;
      try { 리눅스사용확인(자리); 막힘 = 옮긴사본등록거두기(자리, 원래, 관리방, 옵션); } catch (e) { 막힘 = e.code === 'EBUSY' ? e.message : `등록을 재지 못함(${e.code || e.message})`; }
      if (막힘) { 결과.오류.push({ 폴더: 자리, 까닭: `등록을 거두지 않음 — ${막힘}. 폴더는 그대로 둔다` }); continue; }
      try { fs.rmSync(자리, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
      catch (e) { 결과.오류.push({ 폴더: 자리, 까닭: `지우다 멈춤(${e.code || e.message}) — 다음 회차가 마저 지운다` }); continue; }
      결과.치움.push({ 이름, 까닭: '확인을 거친 뒤 지우다 멈춘 사본' });
      가지거두기(`worktree-${path.basename(원래)}`);
    }
    for (const 이름 of 이름들.sort()) {
      const 자리 = path.join(방, 이름);
      const 열쇠 = path.resolve(자리).toLowerCase();
      const 둠 = (까닭) => { 결과.둠.push({ 이름, 까닭 }); };
      if (내자리 === 열쇠 || 내자리.startsWith(`${열쇠}${path.sep}`)) { 둠('지금 이 사본'); continue; }
      let st;
      try { st = fs.lstatSync(자리); } catch { continue; }
      if (st.isSymbolicLink() || !st.isDirectory()) { 둠('폴더가 아니다(링크 · 파일)'); continue; }
      const 사본 = 등록.get(열쇠);
      if (!사본) {
        // 등록이 풀린 껍데기 — .git 파일 하나만 있고 그 관리 폴더가 없을 때만 거둔다
        let 안 = [];
        try { 안 = fs.readdirSync(자리); } catch (e) { 둠(`폴더를 못 읽음 — ${e.code}`); continue; }
        const 점git = path.join(자리, '.git');
        let 글 = '';
        try { if (fs.lstatSync(점git).isFile()) 글 = fs.readFileSync(점git, 'utf8'); } catch {}
        const m = /^gitdir:\s*(.+?)\s*$/m.exec(글);
        if (안.length !== 1 || 안[0] !== '.git' || !m) { 둠('등록되지 않은 사본에 .git 말고도 무엇이 있다 — 손으로 본다'); continue; }
        if (fs.existsSync(path.resolve(자리, m[1]))) { 둠('등록은 없는데 관리 폴더가 남아 있다 — 손으로 본다'); continue; }
        if (지금ms - Math.max(이름시각(이름, 지금ms), 늦은시각([자리, 점git])) < 옛사본한도ms) { 둠('껍데기지만 24시간이 안 됨'); continue; }
        if (!옵션.실행) { 결과.껍데기.push({ 이름, 미리: true }); continue; }
        try { 리눅스사용확인(자리); fs.unlinkSync(점git); fs.rmdirSync(자리); 결과.껍데기.push({ 이름 }); }
        catch (e) {
          if (!fs.existsSync(점git) && fs.existsSync(자리)) { try { fs.writeFileSync(점git, 글); } catch {} }
          결과.오류.push({ 폴더: 자리, 까닭: `껍데기를 거두지 못함 — ${e.code === 'EBUSY' ? e.message : e.code || e.message}` });
        }
        continue;
      }
      // 등록된 자리에 있는 것이 정말 그 사본인가 — .git이 파일이고, 공용 저장소의 worktrees/<이름>을 가리키며, 그 관리 폴더의 gitdir이 이 사본을 되짚는다(GA6)
      const 점git = path.join(자리, '.git');
      let 관리;
      try {
        if (!fs.lstatSync(점git).isFile()) { 둠('.git이 사본의 gitdir 파일이 아니다(다른 저장소일 수 있다) — 손대지 않는다'); continue; }
        관리 = git폴더(자리);
        const 안 = path.relative(관리방.toLowerCase(), path.resolve(관리).toLowerCase());
        const 되짚음 = fs.readFileSync(path.join(관리, 'gitdir'), 'utf8').trim();
        if (!안 || 안.startsWith('..') || path.isAbsolute(안) || /[\\/]/.test(안) || path.resolve(관리, 되짚음).toLowerCase() !== path.resolve(점git).toLowerCase()) {
          둠('이 자리의 사본이 등록과 맞지 않는다(옮겨졌거나 다른 저장소) — 손대지 않는다'); continue;
        }
      } catch (e) { 둠(`관리 폴더를 못 찾음 — ${e.code || e.message}`); continue; }
      let 잠금글 = null;
      try { 잠금글 = fs.readFileSync(path.join(관리, 'locked'), 'utf8').trim(); } catch (e) { if (e.code !== 'ENOENT') { 둠(`잠금을 못 읽음 — ${e.code}`); continue; } }
      // git worktree add가 체크아웃 동안 거는 잠금은 글이 정확히 initializing이다 — 사람이 적은 까닭(「initializing manual review」 등)은 보호한다(GA7)
      const 멈춘사본 = 잠금글 === 'initializing';
      if (잠금글 !== null && !멈춘사본) { 둠(`누가 잠가 둠(${잠금글.slice(0, 80) || '까닭 없음'}) — 손대지 않는다`); continue; }
      const 늦음 = Math.max(이름시각(이름, 지금ms), 늦은시각([자리, 관리, ...['HEAD', 'index', 'locked', 'logs/HEAD'].map((f) => path.join(관리, f))]));
      const 한도 = 멈춘사본 ? 멈춘사본한도ms : 옛사본한도ms;
      if (지금ms - 늦음 < 한도) { 둠(`${멈춘사본 ? '만들다 멈춘 사본이지만 3시간' : '24시간'}이 안 됨`); continue; }
      let 밖;
      try {
        if (origin에없는커밋(자리, 'HEAD')) { 둠('origin에 없는 커밋이 있다'); continue; }
        const 가지들 = [...new Set([`worktree-${이름}`, ...(사본.가지 ? [사본.가지] : [])])]
          .filter((b) => git시도(메인, ['rev-parse', '--verify', '-q', `refs/heads/${b}`]).status === 0);
        const 앞선가지 = 가지들.find((b) => origin에없는커밋(메인, `refs/heads/${b}`));
        if (앞선가지) { 둠(`가지 ${앞선가지}에 origin에 없는 커밋이 있다`); continue; }
        밖 = 치울사본git밖(자리);
        if (밖.남은.length) { 둠(`미커밋이나 git 밖 파일이 있다(${밖.남은.slice(0, 5).join(', ')}${밖.남은.length > 5 ? ` 외 ${밖.남은.length - 5}개` : ''})`); continue; }
        밖.가지들 = 가지들.filter((b) => b === `worktree-${이름}`);
      } catch (e) { 둠(`확인하지 못함 — ${String(e.message || e).split('\n')[0].slice(0, 200)}`); continue; }
      const 줄 = { 이름, 까닭: 멈춘사본 ? '만들다 멈춘 사본(locked initializing)' : '끝을 거치지 않은 옛 사본', 링크: 밖.링크.length };
      if (!옵션.실행) { 결과.치움.push({ ...줄, 미리: true }); continue; }
      let 풀었음 = false, 옮긴곳 = null, 지울곳 = null, 끊을링크 = [];
      try {
        리눅스사용확인(자리);
        if (멈춘사본) 풀었음 = git시도(메인, ['worktree', 'unlock', 자리]).status === 0;
        if (옵션.치우기직전) 옵션.치우기직전(자리);   // 시험용 — 잠금을 푼 뒤 · 옮기기 바로 앞
        // 쓰는 손이 없는지 옮겨 본다 — 안에 작업 폴더나 열린 파일이 있으면 Windows가 거절한다. 옮긴 뒤에는 옛 경로로 새 파일이 들어올 수 없다(r2 GA6)
        const 갈곳 = `${자리}.치우는중-${process.pid}`;
        try { fs.renameSync(자리, 갈곳); 옮긴곳 = 갈곳; }
        catch (e) { throw Object.assign(new Error(`쓰는 손이 있어 옮기지 못함(${e.code || e.message})`), { code: e.code }); }
        // 옮긴 뒤 마지막으로 다시 본다 — 그 사이 생긴 파일이 하나라도 있으면 되돌린다(GA2)
        리눅스사용확인(옮긴곳);
        const 다시 = 치울사본git밖(옮긴곳);
        if (다시.남은.length) throw Object.assign(new Error(`치우기 직전에 파일이 생겼다(${다시.남은.slice(0, 5).join(', ')})`), { code: '새파일' });
        // 확인을 거쳤다 — 지울 이름으로 옮긴다. 이 이름만 지우고, 멈추면 다음 회차가 이 이름을 보고 마저 한다(r3 GA2)
        const 끝곳 = `${자리}.지울것-${process.pid}`;
        try { fs.renameSync(옮긴곳, 끝곳); 지울곳 = 끝곳; }
        catch (e) { throw Object.assign(new Error(`확인 뒤 옮기지 못함(${e.code || e.message})`), { code: e.code }); }
        끊을링크 = 다시.링크.map((p) => path.join(끝곳, path.relative(옮긴곳, p)));
      } catch (e) {
        // 옮겼으면 제자리로, 풀었던 잠금도 되돌려 다음 회차가 같은 조건(3시간)으로 본다
        if (옮긴곳 && !지울곳 && !fs.existsSync(자리)) { try { fs.renameSync(옮긴곳, 자리); } catch {} }
        if (풀었음 && fs.existsSync(자리)) git시도(메인, ['worktree', 'lock', '--reason', 'initializing', 자리]);
        결과.오류.push({ 폴더: 자리, 까닭: `치우지 않음 — ${e.message || e.code}` });
        continue;
      }
      // 지울 것이 정해진 뒤에야 링크를 끊는다(정션 너머는 지우지 않는다). 못 끊어도 rmSync가 링크를 따라가지 않는다
      for (const p of 끊을링크) { try { 링크지우기(p); } catch { /* rmSync가 링크만 지운다 */ } }
      // 등록부터 거두고(원래 경로를 겨누지 않는다, r3 GA3) 확인을 거친 지울것 폴더만 지운다. 멈추면 그 이름 그대로 남아 다음 회차가 마저 한다
      let 막힘;
      try { 막힘 = 옮긴사본등록거두기(지울곳, 자리, 관리방, 옵션); } catch (e) { 막힘 = `등록을 재지 못함(${e.code || e.message})`; }
      if (막힘) { 결과.오류.push({ 폴더: 지울곳, 까닭: `등록을 거두지 않음 — ${막힘}. 폴더는 그대로 둔다` }); continue; }
      try { fs.rmSync(지울곳, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
      catch (e) { 결과.오류.push({ 폴더: 지울곳, 까닭: `지우다 멈춤(${e.code || e.message}) — 다음 회차가 마저 지운다` }); continue; }
      if (fs.existsSync(지울곳)) { 결과.오류.push({ 폴더: 지울곳, 까닭: '지웠는데 폴더가 남았다 — 다음 회차가 마저 지운다' }); continue; }
      결과.치움.push(줄);
      for (const b of 밖.가지들) 가지거두기(b);
    }
  } finally { if (잠금) 잠금.풀기(); }
  return 결과;
}
/**
 * 들기 --실행이 옛 예약 사본이 있을 때만 치우기를 분리 자식으로 띄운다 — 12GB를 지우는 동안 회차를 붙잡지 않는다.
 * 자식은 지금 이 파일을 `치우기 --실행 --json --저장소 <들기를 부른 사본>`으로 부른다 — 그 사본이 「지금 이 사본」으로 빠진다(GA10).
 * 출력은 <메인>/.tmp/예약사본/치우기.log에 덧붙인다.
 * 둘 까닭이 있어 남는 사본이 있으면 회차마다 다시 훑지 않게, 기록이 한 시간 안에 바뀌었으면 띄우지 않는다. 기록이 1MB를 넘으면 .1로 돌린다.
 */
function 임시아래인가(폴더) {
  const 안 = path.relative(path.resolve(os.tmpdir()).toLowerCase(), path.resolve(폴더).toLowerCase());
  return !안.startsWith('..') && !path.isAbsolute(안);
}
function 치우기띄우기(나, 메인, 지금ms, 띄우기 = require('child_process').spawn) {
  let 이름들 = [];
  let 치우는중있음 = false;
  try {
    const 모두 = fs.readdirSync(path.join(메인, '.claude', 'worktrees'));
    이름들 = 모두.filter((n) => 예약이름.test(n) && !남겨둔사본꼴.test(n));
    치우는중있음 = 모두.some(단계꼴);
  } catch {}
  if (!치우는중있음 && !이름들.some((n) => 지금ms - 이름시각(n, 지금ms) >= 멈춘사본한도ms)) return null;
  const 로그방 = path.join(메인, '.tmp', '예약사본');
  let 로그 = path.join(로그방, '치우기.log');
  try { const st = fs.statSync(로그); if (지금ms - st.mtimeMs < 60 * 60_000) return null; if (st.size > 1024 * 1024) fs.renameSync(로그, `${로그}.1`); } catch {}
  let fd = null;
  try {
    fs.mkdirSync(로그방, { recursive: true });
    fd = fs.openSync(로그, 'a');
    fs.writeSync(fd, `[${new Date().toISOString()}] 치우기 기동 --저장소 ${나}\n`);
  } catch { if (fd !== null) { try { fs.closeSync(fd); } catch {} } fd = null; 로그 = null; }
  try {
    const 자식 = 띄우기(process.execPath, [__filename, '치우기', '--실행', '--json', '--저장소', 나],
      { cwd: 메인, env: git밖환경(), detached: true, stdio: fd === null ? 'ignore' : ['ignore', fd, fd], windowsHide: true });
    if (자식 && typeof 자식.unref === 'function') 자식.unref();
    return { 띄움: true, pid: 자식 && 자식.pid, 로그 };
  } catch (e) {
    return { 띄움: false, 까닭: e.code || e.message };
  } finally { if (fd !== null) { try { fs.closeSync(fd); } catch {} } }
}

function 인자읽기(argv) {
  const 옵션 = { 명령: null, 실행: false, json: false, 저장소: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--실행') 옵션.실행 = true;
    else if (a === '--json') 옵션.json = true;
    else if (a === '--저장소') 옵션.저장소 = argv[++i];
    else if (!옵션.명령 && ['들기', '넘기기', '끝', '남은사본', '데우기', '치우기'].includes(a)) 옵션.명령 = a;
    else if (옵션.명령 === '데우기' && !옵션.대상 && 남겨둔작업.includes(a)) 옵션.대상 = a;
    else throw new Error(`모르는 인자: ${a}`);
  }
  if (!옵션.명령) throw new Error('명령: 들기 · 넘기기 · 끝 · 남은사본 · 데우기 · 치우기');
  if (옵션.명령 === '데우기' && !옵션.대상) throw new Error(`데우기 대상: ${남겨둔작업.join(' · ')}`);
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
    console.error(`${e.message}\n  node tools/예약사본.js 들기|넘기기|끝|남은사본|치우기 [--실행]  ·  데우기 origin-plan|origin-chief [--실행]  ·  공통 [--json] [--저장소 <폴더>]`);
    return 2;
  }
  const r = 옵션.명령 === '들기' ? 들기(옵션) : 옵션.명령 === '넘기기' ? 넘기기(옵션) : 옵션.명령 === '끝' ? 끝(옵션) : 옵션.명령 === '데우기' ? 데우기(옵션)
    : 옵션.명령 === '치우기' ? 옛예약사본치우기(옵션) : 남은사본(옵션);
  const 사본글 = (x) => [`[${x.결과}] 남은 예약 사본 ${x.사본.length}개${x.끝난그대로 ? ` · 끝난 뒤 그대로인 앱 사본 ${x.끝난그대로}개는 건너뜀` : ''}`,
    ...x.사본.flatMap((s) => [
      `  ${s.이름} — ${s.폴더} · 미커밋 ${s.미커밋 ?? '?'}줄 · git 밖 ${s.넘김.파일 ?? '?'}개${s.남겨둔 ? '' : `(${셈글(s.넘김.셈)})`}${s.넘김.결과.startsWith('못') || s.남겨둔 ? ` · ${s.넘김.결과}` : ''}`,
      ...(s.남은파일 || []).map((p) => `    남은 파일 ${p}`),
      ...(s.미커밋편 || []).map((p) => `    이어 받을 편 ${path.join(s.폴더, p)}`),
      ...(s.미커밋목록 || []).map((p) => `    미커밋 ${p}`),
    ]),
    ...(x.오류 || []).map((o) => `  ${/^(?:남은사본 — )?사본 잠금/.test(o.까닭) ? '잠금 오류' : '오류'}: ${o.폴더} — ${o.까닭}`)];
  if (옵션.json) { console.log(JSON.stringify(r, null, 2)); }
  else if (옵션.명령 === '치우기') {
    console.log([`[${r.결과}] 옛 예약 사본 ${r.치움.length}개 · 껍데기 ${r.껍데기.length}개 · 둔 것 ${r.둠.length}개`,
      ...r.치움.map((x) => `  ${x.미리 ? '치울 것' : '치움'}: ${x.이름} — ${x.까닭}${x.링크 ? ` · 링크 ${x.링크}개 끊음` : ''}`),
      ...r.껍데기.map((x) => `  ${x.미리 ? '거둘 것' : '거둠'}(.git만 남은 껍데기): ${x.이름}`),
      ...r.가지.map((b) => `  가지 지움(origin에 다 있음): ${b}`),
      ...r.둠.map((x) => `  둠: ${x.이름} — ${x.까닭}`),
      ...r.오류.map((o) => `  오류: ${o.폴더} — ${o.까닭}`)].join('\n'));
  }
  else if (옵션.명령 === '들기' && r.결과 === '다시 쓰지 못함') {
    console.log([`[다시 쓰지 못함] ${r.워크트리}`, ...r.까닭.map((x) => `  까닭: ${x}`), ...r.남은파일.map((x) => `  남음: ${x}`),
      '→ 아무것도 맞추지 않았다. 이 사본에서 나와(ExitWorktree keep) 예전대로 EnterWorktree(name sched-<작업 id>-<MMDD>-<HHmm>)로 새 사본을 만들고, 보고 첫 줄에 이 줄을 적는다'].join('\n'));
  }
  else if (옵션.명령 === '데우기') {
    const 줄 = r.결과 === '있음'
      ? [`[있음] ${r.사본} · 등록 ${r.등록 ? '됨' : '안 됨'} · 가지 ${r.가지 || '?'} · 미커밋 ${r.미커밋 ?? '?'}개 · ${r.쓰는중 ? '다른 회차가 쓰는 중' : '쓰는 중 아님'} — 손대지 않음`]
      : r.결과 === '만듦' ? [`[만듦] ${r.사본} · 가지 ${r.가지} · 가볍게(무늬 ${r.무늬}개, 미디어를 풀지 않음) · ${r.초}초`]
      : r.결과 === '미리 보기' ? [`[미리 보기] 만들 것: ${r.사본} · 가지 ${r.가지}${r.가지있음 ? '(있는 가지를 origin/master로 다시 맞춤)' : ''} — --실행으로 만든다`]
      : [`[만들지 못함] ${r.사본} — ${r.까닭}`];
    console.log([...줄, ...(r.알림 || [])].join('\n'));
  }
  else if (옵션.명령 === '들기') {
    const 다시씀글 = !r.다시씀 ? []
      : r.다시씀.이어씀 ? ['이어 씀: 이 회차가 쓰던 남겨 둔 사본이라 맞추지 않음']
      : r.다시씀.미리 ? ['남겨 둔 사본: 깨끗함 — --실행이면 origin/master로 맞춰 다시 씀']
      : [`다시 씀: 맞춘 파일 ${r.다시씀.파일 ?? '?'}개, ${r.다시씀.초}초`, ...(r.다시씀.알림 || [])];
    const 링크글 = r.옆링크.filter((l) => l.상태 !== '있음').map((l) => `  옆 링크 ${l.이름}: ${l.상태}`);
    const 가볍게글 = r.가볍게 ? [`가볍게: ${r.가볍게.결과}${r.가볍게.파일 != null ? ` (파일 ${r.가볍게.파일}개)` : ''}${r.가볍게.이유 ? ` — ${r.가볍게.이유}` : ''}`] : [];
    const 옛판글 = r.옛판.맞춤.length || r.옛판.못함.length
      ? [`옛 판 ${r.옛판.맞춤.length}개를 공용 작업본의 더 늦은 판으로 ${r.결과 === '들어옴' ? '맞춤' : '맞출 것'}(앞 회차가 이 사본에 남긴 것 — 검사가 옛 영상을 재지 않게)`,
        ...r.옛판.못함.map((x) => `  못 맞춤: ${x.경로} — ${x.까닭}`)]
      : [];
    const 오류글 = r.오류 && r.오류.length ? [`오류 ${r.오류.length}건 — 들기 일은 마쳤지만 남은사본이 다음 사본을 보지 못했다(종료 1). 보고 첫 줄에 적는다`] : [];
    console.log([`[${r.결과}] ${r.워크트리} · node_modules ${r.node_modules}${r.앱사본 ? ' · 앱 사본(회차 표시)' : ''}`, ...다시씀글, ...가볍게글, ...링크글, ...옛판글, ...사본글(r.남은사본), ...오류글].join('\n'));
  }
  else if (옵션.명령 === '넘기기' && (r.결과 === '넘기지 않음' || r.결과 === '잠금 오류')) console.log([`[${r.결과}] ${r.워크트리}`, ...r.까닭.map((x) => `  까닭: ${x}`)].join('\n'));
  else if (옵션.명령 === '넘기기') console.log([`[${r.결과}]`, ...넘김글(r)].join('\n'));
  else if (옵션.명령 === '끝' && (r.결과 === '다른 회차가 쓰는 중' || r.결과 === '잠금 오류')) {
    console.log([`[${r.결과}] ${r.워크트리}`, ...r.까닭.map((x) => `  까닭: ${x}`), r.다음].join('\n'));
  }
  else if (옵션.명령 === '끝') {
    console.log([`[${r.결과}] ${r.워크트리}`, ...넘김글(r.넘김),
      ...(r.끊은링크.length ? [`워크트리 안 링크 ${r.끊은링크.length}개를 끊음(대상은 그대로): ${r.끊은링크.join(' · ')}`] : []),
      ...r.버림.map((x) => `  버림(사본 쪽을 지워도 잃지 않음): ${x.경로} — ${x.까닭}`),
      ...r.남은것.map((x) => `  남음: ${x}`),
      r.보존안내 || '',
      r.회복안내 || '',
      r.다음 || '',
    ].filter(Boolean).join('\n'));
  } else console.log(사본글(r).join('\n'));
  if (옵션.명령 === '끝') return r.결과 === '지워도 됨' || r.결과 === '남겨 둠' ? 0 : 1;
  if (옵션.명령 === '들기') return r.결과 === '다시 쓰지 못함' || (r.오류 && r.오류.length) ? 1 : 0;
  if (옵션.명령 === '데우기') return r.결과 === '만들지 못함' ? 1 : 0;
  if (옵션.명령 === '넘기기') return r.결과 === '넘기지 않음' || r.결과 === '잠금 오류' ? 1 : 0;
  if (옵션.명령 === '남은사본' || 옵션.명령 === '치우기') return r.오류 && r.오류.length ? 1 : 0;
  return 0;
}

if (!isMainThread && workerData && workerData.종류 === 일꾼표) 일꾼();
else if (require.main === module && isMainThread) process.exitCode = main();

module.exports = { 사본잠금쥐기, 들기, 넘기기, 끝, 남은사본, 데우기, 옛예약사본치우기, 치우기띄우기, 이름시각, 남겨둔사본인가, 쓰는중한도ms, git밖, 링크끊기, 안넘긴결과물, 하나넘기기, 인자읽기, main, 예약이름, 비영상오리진인가, 가볍게응답읽기 };
