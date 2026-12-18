#!/usr/bin/env node
'use strict';
/**
 * 새 워크트리 가볍게 — git post-checkout 훅이 부른다(2026-10-31, 유호님 「둘 다 진행」).
 *
 * Claude·GPT 세션이 새 워크트리(`.claude/worktrees/…`, `.codex/worktrees/…`, `D:/SYNK-worktrees/codex/…`)를 만들면
 * `node tools/바로올리기.js 가볍게 --실행`과 같은 일을 한다 — docs/캐릭터·홍보물·라디오와 docs/마케팅 미디어 파일을 sparse-checkout으로 뺀다.
 * 세션이 시작할 때 손으로 하던 이 단계가 자주 빠져, 사본마다 9GB 남짓이 그대로 쌓였다.
 * 그 폴더가 필요한 작업은 `node tools/바로올리기.js 가볍게 --되살림 <폴더> --실행`으로 그 폴더만 꺼낸다.
 * D:의 Claude 세션 사본(`D:/SYNK-worktrees/SYNK-appsscript/…`)과 Claude Code가 세션 안에서 만드는 사본(EnterWorktree · 에이전트 격리, 가지 worktree-*)은
 * 제작 품질 때문에 전체로 둔다(결정 11-04 · 12-01).
 * 12-04: `.claude/worktrees`의 예약 사본(sched-<작업>-MMDD-HHmm)은 비영상 오리진 넷(sched-origin-plan|chief|build-* · sched-session-retro-*)만 빼고, 영상 예약 사본(sched-synk-daily-* 등)은 전체로 둔다.
 *   예약 이름 사본은 공용 작업본의 .claude/worktrees 바로 아래만 본다(다른 자리의 같은 이름 수동 사본은 그대로). 경량 부모에서 파생돼 sparse 설정을 물려받은
 *   영상 예약 사본은 D: Claude 사본처럼 곧바로 되살린다. 비영상 오리진 사본을 가볍게 하면 그 git 폴더에 synk-light-done 표식을 남긴다(예약사본.js 들기가 읽는다).
 *
 *   node tools/새워크트리가볍게.js --설치   공용 .git/hooks/post-checkout을 tools/git훅/post-checkout으로 깐다
 *   node tools/새워크트리가볍게.js --상태   훅이 깔렸는지와 최근 기록 다섯 줄
 *   node tools/새워크트리가볍게.js --만들기 <경로> [-b <가지>] [--분리] [<바탕>]
 *   (훅이 부를 때) node tools/새워크트리가볍게.js <앞 HEAD> <새 HEAD> <1|0>
 *
 * 공용 작업본 · 운영 사본 · 헤르메스 작업 폴더 같은 다른 곳의 워크트리는 건드리지 않는다.
 * 한 번만 끄려면 SYNK_LIGHT_OFF=1, 아예 끄려면 공용 `.git/hooks/post-checkout`을 지운다.
 * 기록: 공용 git 폴더의 `synk-새워크트리가볍게.log`(한 줄에 JSON 하나).
 * 시험: node --test tests/새워크트리가볍게.test.js
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const 훅원본 = path.join(__dirname, 'git훅', 'post-checkout');
const 표지 = 'SYNK 새 워크트리 가볍게';
const 기록이름 = 'synk-새워크트리가볍게.log';

function git(폴더, args, { input, 훅끄기 } = {}) {
  const env = { ...process.env };
  if (훅끄기) env.SYNK_LIGHT_OFF = '1';
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[k];
  const r = spawnSync('git', args, { cwd: 폴더, encoding: 'utf8', env, input });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} — ${r.error?.message || r.stderr.trim() || `종료 ${r.status}`}`);
  return r.stdout.trim();
}

/** git-publish-core.cjs의 가볍게()와 같은 순서로 대소문자가 섞인 확장자까지 제외한다. */
function 예상무늬() {
  const { 가볍게뺄, 가볍게미디어 } = require('./lib/git-publish-core.cjs');
  return [
    '/*',
    ...가볍게뺄.map((p) => `!/${p}/`),
    ...가볍게미디어.확장자.map((e) => `!/${가볍게미디어.폴더}/**/*.${e.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)}`),
  ];
}

function 이미가볍게인가(폴더, 무늬파일) {
  try {
    if (git(폴더, ['config', '--bool', '--get', 'core.sparseCheckout']) !== 'true') return false;
    const 파일 = 무늬파일 || path.resolve(폴더, git(폴더, ['rev-parse', '--git-path', 'info/sparse-checkout']));
    const 무늬 = fs.readFileSync(파일, 'utf8').split(/\r?\n/).filter(Boolean);
    const 예상 = 예상무늬();
    return 무늬.length === 예상.length && 무늬.every((줄, i) => 줄 === 예상[i]);
  } catch (_) { return false; }
}

/** 세션이 만든 가볍게 대상 워크트리 자리인가: …/.claude/worktrees/<이름> · …/.codex/worktrees/<이름>/… · D:/SYNK-worktrees/codex/<이름>[/<하위>] (12-01 유호님 「1+2단계」).
 * D: 드라이브 뿌리의 `D:/SYNK-worktrees/codex`만 잡는다(`C:/SYNK-worktrees/codex/…` · `Documents/SYNK-worktrees/codex/…` 같은 수동 사본과 `D:/SYNK-worktrees/SYNK-appsscript/…` Claude D: 사본은 제외, GPT final GA4). */
const 예약사본이름 = /^sched-.+-\d{4}-\d{4}$/;
const 비영상오리진사본 = /^sched-(?:origin-(?:plan|chief|build)|session-retro)-\d{4}-\d{4}$/;

/** 폴더의 직계 부모가 공용 작업본(mainRoot)의 `.claude/worktrees`인가 — 대소문자는 가리지 않는다 */
function 공용바로아래인가(폴더, mainRoot) {
  const 부모 = path.dirname(path.resolve(String(폴더)));
  return 부모.toLowerCase() === path.join(path.resolve(String(mainRoot)), '.claude', 'worktrees').toLowerCase();
}

/** 경로 끝 segment가 `/.claude/worktrees/<이름>`이고 `/.claude/worktrees/`가 한 번만 나올 때 그 이름, 아니면 null.
 * 중첩(`…/.claude/worktrees/parent/.claude/worktrees/<이름>`)이나 `<이름>` 뒤 하위 폴더는 null이다(Astra P1 #1 3차). */
function 클로드사본이름(p) {
  // 정규식은 연달아 나오는 `/.claude/worktrees/.claude/worktrees/`의 가운데 `/`를 소비해 한 번으로 센다 — segment로 쪼개 센다
  const segs = p.toLowerCase().split('/').filter(Boolean);
  const 자리 = [];
  for (let i = 0; i < segs.length - 1; i++) if (segs[i] === '.claude' && segs[i + 1] === 'worktrees') 자리.push(i);
  if (자리.length !== 1 || segs.length !== 자리[0] + 3) return null;
  return path.basename(p);
}

function 대상인가(폴더, { codexRoot, mainRoot } = {}) {
  const p = String(폴더).replace(/\\/g, '/').replace(/\/+$/, '');
  // 12-04: .claude/worktrees의 예약 사본은 비영상 오리진 넷만 — 영상 예약 사본(sched-synk-daily-lab-* 등)은 제작 품질 때문에 전체로 둔다.
  // .claude/worktrees는 끝 segment만 본다 — 중첩된 .claude/worktrees나 <이름> 뒤 하위 폴더는 어느 이름이든 대상이 아니다(Astra P1 #1 3차).
  // mainRoot를 주면 예약 이름은 그 공용 작업본의 .claude/worktrees 바로 아래만 — 다른 자리(C:/manual/.claude/worktrees/…)에 손으로 만든 같은 이름 사본은 아니다
  if (/\/\.claude\/worktrees\//i.test(p)) {
    const 이름 = 클로드사본이름(p);
    if (!이름) return false;
    if (예약사본이름.test(이름)) {
      if (!비영상오리진사본.test(이름)) return false;
      return mainRoot ? 공용바로아래인가(p, mainRoot) : true;
    }
    return true;
  }
  if (/\/\.codex\/worktrees\/[^/]+/i.test(p)) return true;
  if (codexRoot) {
    const base = String(codexRoot).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    const low = p.toLowerCase();
    if (low.startsWith(`${base}/`)) {
      const rest = low.slice(base.length + 1).split('/').filter(Boolean);
      return rest.length === 1 || rest.length === 2;
    }
    return false;
  }
  return /^d:\/SYNK-worktrees\/codex\/[^/]+(\/[^/]+)?$/i.test(p);
}

/** D: Claude 세션 사본 자리(`D:/SYNK-worktrees/SYNK-appsscript/<이름>`)인가. 다른 드라이브의 수동 사본은 제외한다(GPT final-r2 GA1). */
function D클로드사본인가(폴더, { claudeRoot } = {}) {
  const p = String(폴더).replace(/\\/g, '/').replace(/\/+$/, '');
  if (claudeRoot) {
    const base = String(claudeRoot).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    const low = p.toLowerCase();
    if (low.startsWith(`${base}/`)) {
      const rest = low.slice(base.length + 1).split('/').filter(Boolean);
      return rest.length === 1;
    }
    return false;
  }
  return /^d:\/SYNK-worktrees\/SYNK-appsscript\/[^/]+$/i.test(p);
}

/** .claude/worktrees 아래 영상 예약 사본(sched-synk-daily-lab-* · sched-synk-daily-synkbrief-* · sched-synk-daily-yuhobuilds-* · sched-synk-sns-final-check-* 등,
 * 비영상 오리진 넷이 아닌 예약 이름)인가. mainRoot를 주면 그 공용 작업본의 .claude/worktrees 바로 아래만 본다. */
function 영상예약사본인가(폴더, { mainRoot } = {}) {
  const p = String(폴더).replace(/\\/g, '/').replace(/\/+$/, '');
  const 이름 = 클로드사본이름(p);
  if (!이름 || !예약사본이름.test(이름) || 비영상오리진사본.test(이름)) return false;
  return mainRoot ? 공용바로아래인가(p, mainRoot) : true;
}

/** .claude/worktrees 바로 아래 비영상 오리진 예약 사본(sched-origin-plan|chief|build-* · sched-session-retro-*)인가 */
function 비영상오리진예약인가(폴더) {
  const p = String(폴더).replace(/\\/g, '/').replace(/\/+$/, '');
  const 이름 = 클로드사본이름(p);
  return Boolean(이름 && 비영상오리진사본.test(이름));
}

/** 가볍게 끝낸 비영상 오리진 사본의 1회 표식 — tools/예약사본.js 들기가 읽는다. 그 사본의 git 폴더 안이라 올라가지 않는다 */
const 가볍게표식이름 = 'synk-light-done';

function 가볍게표식쓰기(폴더, 자리) {
  try {
    const 깃폴더 = 자리?.개별 || path.resolve(폴더, git(폴더, ['rev-parse', '--git-dir']));
    fs.writeFileSync(path.join(깃폴더, 가볍게표식이름), `${JSON.stringify({ 시각: new Date().toISOString() })}\n`);
    return true;
  } catch (_) { return false; }   // 표식을 못 써도 훅은 git을 막지 않는다
}

function 공용git폴더(폴더) {
  return path.resolve(폴더, git(폴더, ['rev-parse', '--git-common-dir']));
}

function 기록(폴더, 줄, 자리) {
  try {
    fs.appendFileSync(path.join(자리?.공용 || 공용git폴더(폴더), 기록이름), `${JSON.stringify({ 시각: new Date().toISOString(), ...줄 })}\n`);
  } catch (_) { /* 기록 실패는 넘긴다 — 훅은 git을 막지 않는다 */ }
}

// 한 번의 훅에서만 경로를 함께 읽는다. 이전 Git이 옵션을 그대로 출력하면 기존 개별 조회로 돌아간다.
function 훅자리(cwd) {
  const 경로들 = git(cwd, ['rev-parse', '--path-format=absolute', '--show-toplevel', '--git-common-dir', '--git-dir', '--git-path', 'info/sparse-checkout']).split(/\r?\n/);
  if (경로들.length !== 4 || !경로들.every((p) => path.isAbsolute(p))) return null;
  const [폴더, 공용, 개별, 무늬] = 경로들;
  return { 폴더, 공용: path.resolve(공용), 개별: path.resolve(개별), 무늬: path.resolve(무늬) };
}

/** 훅으로 불렸을 때. 늘 결과 객체를 돌려주고 던지지 않는다. */
async function 훅(args, { cwd = process.cwd(), env = process.env, codexRoot, claudeRoot, 공용찾기 = 공용git폴더 } = {}) {
  const [앞] = args;
  if (env.SYNK_LIGHT_OFF) return { 결과: '끔' };
  if (!/^0+$/.test(String(앞 || ''))) return { 결과: '새 워크트리 아님' };
  let 자리, 폴더;
  try { 자리 = 훅자리(cwd); } catch { /* 경로별 조회로 다시 확인 */ }
  try { 폴더 = 자리?.폴더 || git(cwd, ['rev-parse', '--show-toplevel']); } catch (e) { return { 결과: '건너뜀', 이유: e.message }; }
  let mainRoot;
  // 공용 작업본을 모르면 승인 자리를 가릴 수 없다 — 경량화도 복원도 하지 않고 바로 건너뛴다(fail-closed, Astra P1 #2 3차)
  try { mainRoot = path.dirname(자리 && 공용찾기 === 공용git폴더 ? 자리.공용 : 공용찾기(폴더)); } catch (e) { return { 결과: '건너뜀', 이유: `공용 작업본을 찾지 못했다 — ${e.message}`, 폴더 }; }
  if (!대상인가(폴더, { codexRoot, mainRoot })) {
    // 경량화된 사본에서 D: Claude 사본이나 영상 예약 사본을 만들면 Git이 sparseCheckout 설정을 복사할 수 있어 즉시 되살린다(GPT final GA3 · final-r2 GA1 · Astra P1 #2).
    try {
      const D클로드 = D클로드사본인가(폴더, { claudeRoot });
      if (D클로드 || 영상예약사본인가(폴더, { mainRoot })) {
        const { 가볍게 } = require('./lib/git-publish-core.cjs');
        const 켜짐 = (() => { try { return git(폴더, ['config', '--bool', '--get', 'core.sparseCheckout']).trim() === 'true'; } catch (_) { return false; } })();
        if (켜짐) {
          const r = await 가볍게({ 저장소: 폴더, 되살림: true, 실행: true });
          const 줄 = { 폴더, 결과: r.결과, 복원: D클로드 ? 'D세션전체유지' : '영상예약전체유지', ...(r.이유 ? { 이유: r.이유 } : {}) };
          기록(폴더, 줄, 자리);
          return 줄;
        }
      }
    } catch (_) { /* 훅은 git을 막지 않는다 */ }
    return { 결과: '대상 아님', 폴더 };
  }
  if (이미가볍게인가(폴더, 자리?.무늬)) return 경량완료(폴더, '이미 가볍게 함', 자리);
  let r;
  try {
    const { 가볍게 } = require('./lib/git-publish-core.cjs');
    r = await 가볍게({ 저장소: 폴더, 실행: true });
  } catch (e) {
    r = { 결과: '멈춤', 이유: e.message };
  }
  // 비영상 오리진 사본은 1회 표식을 남긴다 — 뒤에 --되살림으로 꺼낸 미디어를 첫 예약사본.js 들기가 다시 빼지 않게(Astra P2 #1)
  const 표식 = r.결과 === '가볍게 함' && 비영상오리진예약인가(폴더) ? 가볍게표식쓰기(폴더, 자리) : undefined;
  const 줄 = { 폴더, 결과: r.결과, ...(r.이유 ? { 이유: r.이유 } : {}), ...(r.파일 != null ? { 파일: r.파일, 바이트: r.바이트 } : {}), ...(표식 !== undefined ? { 표식 } : {}) };
  기록(폴더, 줄, 자리);
  return 줄;
}

function 경량완료(폴더, 결과, 자리) {
  const 표식 = 비영상오리진예약인가(폴더) ? 가볍게표식쓰기(폴더, 자리) : undefined;
  const 줄 = { 폴더, 결과, ...(표식 !== undefined ? { 표식 } : {}) };
  기록(폴더, 줄, 자리);
  return 줄;
}

const 만들기사용법 = '사용법: node tools/새워크트리가볍게.js --만들기 <경로> [-b <가지>] [--분리] [<바탕>]';
const 값인가 = (값) => typeof 값 === 'string' && 값.trim() !== '' && !값.startsWith('-');

function 만들기({ 저장소 = process.cwd(), 경로, 가지, 분리 = false, 바탕 = 'HEAD', codexRoot, claudeRoot, 공용찾기 = 공용git폴더 } = {}) {
  if (!값인가(경로) || !값인가(바탕) || (가지 !== undefined && (!값인가(가지) || 분리))) {
    return { 결과: '멈춤', 이유: 만들기사용법 };
  }
  const 폴더 = path.resolve(저장소, 경로);
  let mainRoot;
  try { mainRoot = path.dirname(공용찾기(저장소)); } catch (e) { return { 결과: '멈춤', 폴더, 이유: `공용 작업본을 찾지 못했다 — ${e.message}` }; }
  try {
    const 선택 = 분리 ? ['--detach'] : 가지 ? ['-b', 가지] : [];
    if (!대상인가(폴더, { codexRoot, claudeRoot, mainRoot })) {
      git(저장소, ['worktree', 'add', ...선택, 폴더, 바탕]);
      // 수동 사본이나 훅이 없는 저장소에서도 경량 부모의 설정이 복사되면 전체를 꺼낸다.
      if (git(폴더, ['config', '--bool', '--get', '--default', 'false', 'core.sparseCheckout']) === 'true') {
        git(폴더, ['sparse-checkout', 'disable']);
      }
      return { 결과: '전체 만듦', 폴더 };
    }
    if (git(저장소, ['config', '--bool', '--get', '--default', 'false', 'extensions.worktreeConfig']) !== 'true') {
      git(저장소, ['config', 'extensions.worktreeConfig', 'true']);
    }
    const input = 예상무늬().join('\n') + '\n';
    git(저장소, ['worktree', 'add', '--no-checkout', ...선택, 폴더, 바탕], { 훅끄기: true });
    git(폴더, ['sparse-checkout', 'set', '--no-cone', '--stdin'], { input });
    git(폴더, ['checkout', '-q', 'HEAD'], { 훅끄기: true });
    return 경량완료(폴더, '가볍게 만듦');
  } catch (e) {
    // 실패한 자리에 기존 작업이나 생성 도중의 파일이 있을 수 있어 그대로 둔다.
    return { 결과: '멈춤', 폴더, 이유: `${폴더} 생성 실패 — ${e.message}` };
  }
}

function 만들기인자([경로, ...나머지]) {
  const 옵션 = { 경로 };
  for (let i = 0; i < 나머지.length; i++) {
    const 값 = 나머지[i];
    if (값 === '-b' && !옵션.가지 && 값인가(나머지[i + 1])) 옵션.가지 = 나머지[++i];
    else if (값 === '--분리' && !옵션.분리) 옵션.분리 = true;
    else if (값인가(값) && !옵션.바탕) 옵션.바탕 = 값;
    else return null;
  }
  return 옵션;
}

/** 깔 훅 글 — 작업본이 CRLF로 꺼냈어도 sh가 읽게 LF로 맞춘다. */
function 훅글() {
  return Buffer.from(fs.readFileSync(훅원본, 'utf8').replace(/\r\n/g, '\n'), 'utf8');
}

/** 공용 .git/hooks/post-checkout을 깐다. 남의 post-checkout이 이미 있으면 덮지 않는다. */
function 설치({ 저장소 = process.cwd() } = {}) {
  const 훅폴더 = path.join(공용git폴더(저장소), 'hooks');
  const 자리 = path.join(훅폴더, 'post-checkout');
  const 새것 = 훅글();
  if (fs.existsSync(자리)) {
    const 지금 = fs.readFileSync(자리);
    if (지금.equals(새것)) return { 결과: '이미 깔림', 자리 };
    if (!지금.toString('utf8').includes(표지)) return { 결과: '멈춤', 이유: `다른 post-checkout 훅이 이미 있다 — 덮지 않았다: ${자리}`, 자리 };
  }
  const 경로설정 = (() => { try { return git(저장소, ['config', '--get', 'core.hooksPath']); } catch (_) { return ''; } })();
  if (경로설정) return { 결과: '멈춤', 이유: `core.hooksPath(${경로설정})가 걸려 있어 .git/hooks가 쓰이지 않는다`, 자리 };
  fs.mkdirSync(훅폴더, { recursive: true });
  const 임시 = `${자리}.${process.pid}.tmp`;
  fs.writeFileSync(임시, 새것);
  fs.chmodSync(임시, 0o755);
  fs.renameSync(임시, 자리);
  return { 결과: '깔았다', 자리 };
}

function 상태({ 저장소 = process.cwd() } = {}) {
  const 공용 = 공용git폴더(저장소);
  const 자리 = path.join(공용, 'hooks', 'post-checkout');
  const 깔림 = fs.existsSync(자리) && fs.readFileSync(자리).equals(훅글());
  let 최근 = [];
  try { 최근 = fs.readFileSync(path.join(공용, 기록이름), 'utf8').trim().split('\n').filter(Boolean).slice(-5); } catch (_) {}
  return { 깔림, 자리, 최근 };
}

async function main(argv = process.argv.slice(2), opts = {}) {
  if (argv[0] === '--만들기') {
    const 인자 = 만들기인자(argv.slice(1));
    const r = 인자 && 만들기({ 저장소: opts.cwd, ...opts, ...인자 });
    if (!r || r.결과 === '멈춤') {
      console.error(r?.이유 || 만들기사용법);
      return 1;
    }
    console.log(`${r.결과}: ${r.폴더}`);
    return 0;
  }
  if (argv[0] === '--설치') {
    const r = 설치();
    console.log(r.결과 === '멈춤' ? `멈춤 — ${r.이유}` : `${r.결과}: ${r.자리}`);
    return r.결과 === '멈춤' ? 1 : 0;
  }
  if (argv[0] === '--상태') {
    const r = 상태();
    console.log(`${r.깔림 ? '깔림' : '안 깔림(또는 원본과 다름)'}: ${r.자리}`);
    for (const 줄 of r.최근) console.log(`  ${줄}`);
    return 0;
  }
  if (argv[0]?.startsWith('-')) {
    console.error(만들기사용법);
    return 1;
  }
  await 훅(argv, opts);
  return 0;
}

if (require.main === module) {
  const 손으로 = String(process.argv[2] || '').startsWith('--');
  main().then((code) => { process.exitCode = code; }, (e) => {
    // 훅으로 불렸으면 늘 0(git을 막지 않는다), 손으로 불렀으면 까닭을 보인다
    if (손으로) { console.error(e && e.message ? e.message : e); process.exitCode = 1; } else process.exitCode = 0;
  });
}

module.exports = { 훅, 설치, 상태, 만들기, 예상무늬, 이미가볍게인가, 대상인가, D클로드사본인가, 영상예약사본인가, main, 기록이름, 가볍게표식이름 };
