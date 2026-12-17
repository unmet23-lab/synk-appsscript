#!/usr/bin/env node
'use strict';
/**
 * 텔레그램 첫 시안 승인(2026-12-05, 유호님 「웅 전부 진행해. 좋아좋아」) — 설계 정본 docs/설계_텔레그램_시안승인_20261205.md v4.
 *
 * 첫 시안이 나오면 미리보기와 「좋아 · 다시」 버튼을 텔레그램으로 보내고, 이미 도는 예약이 답을 주워 와
 * 고르심 장부(docs/_ops/고르심기록.jsonl, 공개)에는 고정 정형 문구만, 자유 서술 답장은 Git 밖 비공개 feedback.jsonl에만 남긴다.
 * 상시 봇 · 웹훅 · 데몬은 띄우지 않는다.
 *
 *   node tools/시안승인.js 보내기 --묶음 <id> [--편 "<편>" --단계 <단계> --후보 "<이름>=<중립 설명>" … --누가 <눈> (--고름 <이름>|없음 | --맹검 <결과.json>)]
 *        [--파일 <미리보기>] [--설명 "<중립 설명>"] [--경로 "<관련 파일 상대경로>"] [--무음] [--미리보기] [--자동준비] [--대상 telegram:<id>]
 *        --자동준비: 미리보기 파일이 텔레그램 한도를 넘으면 줄이거나 나눠 보낸다(기본은 글로 안내만, tools/lib/전송파일준비.js)
 *   node tools/시안승인.js 받기 [--json]                 버튼 · 답장을 한 번 주워 온다(하드 마감 30초)
 *   node tools/시안승인.js 예약받기 [--json]             대기 · 최근 7일 결정이 없으면 네트워크 0회로 건너뛴다(하드 마감 15초)
 *   node tools/시안승인.js 목록 [--json]
 *   node tools/시안승인.js 상태 <묶음> [--json]          로컬 feedback.jsonl의 지적 원문까지 보인다
 *   node tools/시안승인.js 기다리기 <묶음> [--초 300] [--간격 15]
 *   node tools/시안승인.js 닫기 <묶음> --까닭 "<…>"     텔레그램 대기만 로컬에서 닫는다(공개 장부의 닫음은 tools/고르심장부.js 닫기)
 *   공통: --장부 <별도 장부> — 반드시 SYNK_PREVIEW_APPROVAL_STATE=<기본과 다른 state.json>과 함께(둘 중 하나만 별도이거나 state가 저장소 안이면 종료 2).
 *        격리(시험) 모드는 시험 전용 SYNK_TELEGRAM_TEST_BOT_TOKEN이나 SYNK_TELEGRAM_BOT_TOKEN을 비운 SYNK_TELEGRAM_ENV로 시험 봇을 따로 줘야
 *        텔레그램을 부른다(그 값이 운영 봇 토큰과 같으면 종료 2). 프로세스가 물려받은 SYNK_TELEGRAM_BOT_TOKEN은 언제나 운영 토큰으로 보호한다.
 *        별도 state는 운영 상태 폴더 밖에 둔다(정션 · 링크로 같은 폴더를 가리켜도 거절) — 피드백 · 잠금은 state 이름에 묶인다
 *        (state.json → feedback.jsonl · state.lock.sqlite, x.json → x.feedback.jsonl · x.lock.sqlite).
 *
 * 라이브러리: await require('./시안승인.js').예약받기({ 시간제한ms: 15000, 저장소, 운영상태폴더 }) — 예약 「SYNK 운영 사본 갱신」(tools/운영사본.js 갱신)이 부른다.
 *            고정 스냅샷을 넘기지 않는다 — getUpdates로 처리할 새 결정마다 기록 직전에 git fetch --no-tags --refmap= origin
 *            +refs/heads/master:refs/synk/preview-approval/master 뒤 그 전용 참조의 고르심기록.jsonl을 읽어(원격가져오기로 바꿀 수 있다)
 *            이미 고르심 · 닫음이 있으면 지연응답으로 닫는다. 정본의 확인 답장은 origin 게시 뒤 확정알림({ 저장소 })이 최종 장부를 보고 보낸다.
 *            운영 사본 정본도 격리 검사를 거친다 — 운영 기본이 아닌 state면 종료 2(시험은 장부경로 <별도 장부>를 함께 주면 격리로 돈다).
 *            원격장부글 없이 정본을 받으면(직접 받기 포함) 결정 건마다 기록 직전에 git fetch(3초) 뒤 origin/master 장부를 읽어 함께 대조한다.
 * 세션 워크트리에서 --장부 없이 받기 · 기다리기를 하면 공용 작업본의 장부에 쓰고 곧바로 origin에 올린다(보내기는 자기 작업본).
 *            게시는 자식 프로세스로 돌아 받기 마감을 지키고, 못 올리면 state의 pendingPush가 남아 다음 받기가 새 결정 없이도 다시 올린다.
 *            예약받기동기({ 시간제한ms }) — 동기 main용(자식 프로세스).
 * 상태: %LOCALAPPDATA%\synk\preview-approval\state.json(+ feedback.jsonl, state.lock.sqlite — node:sqlite OS 잠금, 프로세스가 죽으면 커널이 바로 푼다). SYNK_PREVIEW_APPROVAL_ENABLED=off면 시안(ap: · 답장)만 끈다.
 * 텔레그램 액션(2026-12-06, docs/설계_자동화_3대파이프라인_20261206.md 2절): 같은 getUpdates에서 act:<토큰>:(ok|no) 버튼을 tools/lib/텔레그램액션.js 콜백수신으로 넘긴다.
 *   SYNK_TELEGRAM_ACTIONS_ENABLED=off면 액션만 끈다. 둘 다 꺼야 받기를 건너뛴다. 대기있음 · 예약받기는 시안 대기 || 액션 대기(sending · pending)를 본다.
 *   격리(시험) 시안 수신은 SYNK_TELEGRAM_ACTIONS_STATE(또는 액션상태파일)를 줬을 때만 액션을 다룬다 — 운영 액션 state를 건드리지 않게.
 * 게시물 링크 접수(2026-12-18): 허용한 개인 대화에 답장 아닌 메시지로 온 인스타그램 · 유튜브 링크를 워크스페이스 「공유한 게시물」 접수로 넘기고
 *   (tools/lib/텔레그램링크접수.js) 짧게 답한다. 운영 기본 state에서는 대기가 없어도 운영 사본 갱신 회차(30분)마다 받는다.
 *   SYNK_TELEGRAM_LINK_INTAKE=off면 끈다. 링크가 없는 대화는 예전처럼 읽지 않는다.
 * 끝 코드: 0 됨(바쁨 · 건너뜀 포함) · 1 받지 않음 · 전송 실패 · 409 · 잠금 잃음 · 2 격리 규칙 · 쓰는 법 · 3 기다리기 시간 끝.
 * 시험: node --test tests/시안승인.test.js
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync, spawn: spawn비동기 } = require('node:child_process');

const 장부도구 = require('./고르심장부.js');
const tg = require('./lib/텔레그램시안.js');
const { 기본대상, 시험봇토큰, 시험토큰환경 } = require('./lib/텔레그램보내기.js');
const { 공용작업본 } = require('./lib/공용작업본.js');
const { OS잠금, 잠금잃음 } = require('./lib/OS잠금.js');
const 액션 = require('./lib/텔레그램액션.js');
const 링크접수 = require('./lib/텔레그램링크접수.js');

const 뿌리 = path.resolve(__dirname, '..');
const 정본상대 = 'docs/_ops/고르심기록.jsonl';
const 보내기잠금ms = 10_000;   // 보내기 · 닫기는 state 잠금을 이만큼 기다린다(받기는 50ms만 — 바쁘면 건너뜀)
const 받기잠금ms = 50;
const 발송유예ms = 5 * 60_000;   // delivery uncertain으로 남은 sending 예약은 5분 뒤 정리한다
const 받기한도ms = 30_000;
const 예약한도ms = 15_000;
const 오프셋공백ms = 144 * 3600_000;
const 최근결정ms = 7 * 24 * 3600_000;
const 키최대 = 1000;
const 글최대 = 500;
const 최대후보 = 4;

const 공식문구 = Object.freeze({
  버튼좋아: '텔레그램 버튼: 좋아',
  버튼다시: '텔레그램 버튼: 다시',
  버튼후보: (이름) => `텔레그램 버튼: ${이름}`,
  답장좋아: '텔레그램 단독답장: 좋아',
  답장다시: '텔레그램 단독답장: 다시',
  // 워크스페이스 운영 승인함(2026-12-07) — 공개 장부에는 정형 문구만, 다시 요청 사유는 비공개 feedback.jsonl에만 남긴다
  워크스페이스좋아: '워크스페이스: 좋아',
  워크스페이스다시: '워크스페이스: 다시',
  워크스페이스후보: (이름) => `워크스페이스: ${이름}`,
});
const 승인말 = new Set(['좋아', '좋아요', '오케이', 'ㅇㅋ', 'ok', '통과', '승인', '이대로', '이대로 가자', '이대로 진행해']);
const 반려말 = new Set(['다시', '기각', '별로', '다시 해', '다시 뽑아']);
const 답글 = {
  메모: '메모는 남겼어요. 확정은 위 버튼(좋아/다시)으로 눌러 주세요.',
  지연: '이미 PC에서 결정된 시안이라 기록을 바꾸지 않았어요.',
  다시물음: '다시로 기록했어요. 어떤 점을 고칠지 이 메시지에 답장으로 한 줄 남겨 주세요.',
  다시지적: '다시로 기록하고 남겨 주신 지적도 적어 두었어요.',
  지적: '지적을 남겼어요. 다음 시안에 반영할게요.',
  후속메모: '메모를 남겼어요.',
};

class 받지않음 extends Error {}

// ── 경로 · 격리 ──────────────────────────────────────────────────────────────

function 기본상태경로(env = process.env) {
  const 로컬 = env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(로컬, 'synk', 'preview-approval', 'state.json');
}
// 모듈을 불러온 때의 LOCALAPPDATA와 운영 봇 토큰을 붙잡아 둔다 — 그 뒤 프로세스 환경을 바꿔도 운영 상태 · 운영 봇을 시험으로 오인하지 않게(GA11)
const 시작로컬앱 = process.env.LOCALAPPDATA || '';
// 운영 토큰은 로드 때 환경의 운영 설정 파일(telegram.env · hermes/.env)에서 읽는다 — 시험이 넘긴 SYNK_TELEGRAM_BOT_TOKEN · SYNK_TELEGRAM_ENV는
// 운영 토큰이 아니므로 뺀다(그 값까지 운영으로 붙잡으면 시험 봇을 넘긴 CLI 시험이 모두 거절된다)
// 토큰 판정은 텔레그램액션.js가 내보내는 공용 규칙을 그대로 쓴다(BOM · CRLF · 공백 · 따옴표 정규화, GA1 · CA1 · GB3 · CB1)
const 시작운영토큰 = 액션.시작토큰.운영;
// 로드 때 프로세스 환경의 SYNK_TELEGRAM_BOT_TOKEN은 시험 자리 여부와 상관없이 운영 토큰 후보다(액션과 같은 값, v5 GB1)
const 시작환경토큰 = 액션.시작토큰.환경;
/** 모듈 로드 때 기준의 운영 기본 상태 경로들 — 로드 때 LOCALAPPDATA · 사용자 기본 폴더(GA11) */
function 로드때운영상태경로들() {
  return [기본상태경로({ LOCALAPPDATA: 시작로컬앱 }), 기본상태경로({ LOCALAPPDATA: path.join(os.homedir(), 'AppData', 'Local') })];
}
/** 운영 기본 상태로 볼 경로들 — 지금 환경 · 모듈 로드 때 환경 · 사용자 기본 폴더 기준(GA11) */
function 운영기본상태경로들(env = process.env) {
  return [기본상태경로(env), ...로드때운영상태경로들()];
}
const 상태경로 = (env = process.env) => (env.SYNK_PREVIEW_APPROVAL_STATE ? path.resolve(env.SYNK_PREVIEW_APPROVAL_STATE) : 기본상태경로(env));
// 피드백 · 잠금은 상태 파일 이름에 묶는다 — 같은 폴더의 다른 state 파일이 운영 feedback.jsonl을 함께 쓰지 않게(GB7)
const 상태줄기 = (상태파일) => { const b = path.basename(상태파일); return b.toLowerCase() === 'state.json' ? '' : b.replace(/\.json$/i, ''); };
const 피드백경로 = (상태파일) => { const 줄기 = 상태줄기(상태파일); return path.join(path.dirname(상태파일), 줄기 ? `${줄기}.feedback.jsonl` : 'feedback.jsonl'); };
const 잠금경로 = (상태파일) => { const 줄기 = 상태줄기(상태파일); return path.join(path.dirname(상태파일), 줄기 ? `${줄기}.lock.sqlite` : 'state.lock.sqlite'); };
const 경로풀기 = (p) => { const q = path.resolve(p); return process.platform === 'win32' ? q.toLowerCase() : q; };
function 같은경로(가, 나) {
  return 경로풀기(가) === 경로풀기(나);
}

/** 있는 가장 가까운 상위까지 realpath를 적용한다(없는 꼬리는 그대로 잇는다) — 정션 · 심볼릭 링크로 저장소 안을 가리키는 경로도 잡는다 */
function 실경로(p) {
  let 머리 = path.resolve(p); const 꼬리 = [];
  for (;;) {
    try { return path.join(fs.realpathSync.native(머리), ...꼬리); } catch { /* 없으면 위로 */ }
    const 위 = path.dirname(머리);
    if (위 === 머리) return path.resolve(p);
    꼬리.unshift(path.basename(머리)); 머리 = 위;
  }
}

/** 정션 · 심볼릭 링크를 푼 실제 경로로 같은가 */
const 같은실경로 = (가, 나) => 같은경로(가, 나) || 같은경로(실경로(가), 실경로(나));

function 안쪽(뿌리, 대상) {
  const r = path.relative(경로풀기(뿌리), 경로풀기(대상));
  // '..approval' 같은 저장소 안 폴더를 밖으로 오판하지 않게 '..' 자체이거나 '..' + 구분자로 시작할 때만 밖이다(GB6)
  return !(r === '..' || r.startsWith(`..${path.sep}`) || path.isAbsolute(r));
}

/**
 * 대상(상태 파일)이 저장소 뿌리 안인가 — 어휘 경로 · realpath를 푼 실제 경로, 그리고 피드백 · 잠금이 놓일 부모 폴더의 어휘 · 실제 경로,
 * 넷 가운데 하나라도 뿌리(어휘 · 실제) 안이면 안이다(GA1 · GA11). 저장소 안 링크가 밖을 가리켜도, 밖의 정션이 저장소 안을 가리켜도 잡는다.
 */
function 저장소안인가(대상경로, 저장소뿌리) {
  const 대상 = path.resolve(대상경로); const 부모 = path.dirname(대상);
  const 후보 = [대상, 실경로(대상), 부모, 실경로(부모)];
  const 뿌리들 = [path.resolve(저장소뿌리), 실경로(저장소뿌리)];
  return 후보.some((x) => 뿌리들.some((r) => 안쪽(r, x)));
}

/**
 * 받기 · 기다리기의 정본 장부 — 세션 워크트리(공용 작업본도 운영 사본도 아님)에서는 공용 작업본의 장부에 쓴다.
 * 공용 작업본에 쓰면 장부올리기가 곧바로 origin에 올리므로 워크트리를 버려도 공식 기록이 남는다(Fable 검토 P2). → { 장부, 저장소 } 또는 null
 */
function 받기정본(저장소 = 뿌리) {
  const 공용 = 공용작업본(저장소);
  if (같은경로(공용, 저장소)) return null;
  try { if (require('./운영사본.js').운영사본인가(저장소)) return null; } catch { /* 가리지 못하면 워크트리로 본다 */ }
  return { 장부: path.join(공용, 정본상대), 저장소: 공용 };
}

/** --장부와 SYNK_PREVIEW_APPROVAL_STATE는 둘 다 정본이거나 둘 다 별도여야 한다. 둘 다 별도면 미게시(시험) 모드.
 *  SYNK_PREVIEW_APPROVAL_STATE가 저장소 안이면 거절한다 — 비공개 feedback.jsonl이 공개 작업본에 생기지 않게(Fable 검토 P3). */
function 격리판정({ 장부, env = process.env, 기본장부 = 장부도구.기본장부, 기본상태, 저장소들 = [뿌리, 공용작업본(뿌리)] } = {}) {
  const 장부경로 = 장부 ? path.resolve(장부) : 기본장부;
  const 상태 = 상태경로(env);
  // 상태 파일뿐 아니라 실제로 쓰일 feedback · 잠금 파일도 본다 — 저장소 밖 폴더의 feedback.jsonl이 저장소 안을 가리키는 링크여도 거절(GC3)
  const 쓸파일 = [상태, 피드백경로(상태), 잠금경로(상태)];
  const 품은저장소 = 저장소들.find((r) => r && 쓸파일.some((p) => 저장소안인가(p, r)));
  if (품은저장소) {
    return { ok: false, 코드: 2, error: `격리 규칙: SYNK_PREVIEW_APPROVAL_STATE(또는 그 feedback · 잠금 파일)가 저장소 안(${품은저장소})이다 — 비공개 feedback.jsonl이 공개 작업본에 생기지 않게 저장소 밖 경로를 준다` };
  }
  const 운영상태 = 기본상태 || 기본상태경로(env);
  // 운영 기본 상태는 지금 환경뿐 아니라 모듈 로드 때의 LOCALAPPDATA · 사용자 기본 폴더 기준까지 본다 — 로드 뒤 LOCALAPPDATA를 바꿔도
  // 실제 운영 state를 「별도」로 오인하거나 그 폴더 안에 별도 state를 만들지 않게(GA11)
  const 운영들 = [운영상태, ...운영기본상태경로들(env)];
  // 장부도 실제 경로로 비교한다 — 정본 장부 폴더를 가리키는 정션 아래 경로를 별도 장부로 오인하지 않게(GC2).
  // 정본 후보는 기본 장부만이 아니라 공용 작업본 · 넘겨받은 저장소들의 정본 장부까지다 — 세션 워크트리에서
  // --장부 <공용 작업본 정본>과 별도 state를 함께 줘도 「격리」로 오인해 공용 정본에 게시 없이 쓰지 않게(final2 GC2)
  const 정본장부들 = [기본장부, path.join(공용작업본(뿌리), 정본상대), ...저장소들.filter(Boolean).map((r) => path.join(r, 정본상대))];
  const 장부별도 = !정본장부들.some((p) => 같은실경로(장부경로, p));
  const 상태별도 = !운영들.some((p) => 같은실경로(상태, p));
  // 운영 기본 state를 이름이 다른 심볼릭 링크 · 정션 별칭으로 가리키면 거절한다 — 피드백 · 잠금 파일 이름이 state 이름에 묶여
  // 운영 잠금(state.lock.sqlite)과 다른 잠금 · 피드백 파일로 같은 운영 state를 쓰게 되므로(final2 GC8)
  if (!상태별도 && !운영들.some((p) => 같은경로(상태, p))) {
    return { ok: false, 코드: 2, error: '격리 규칙: SYNK_PREVIEW_APPROVAL_STATE가 운영 기본 state를 가리키는 별칭 링크다 — 운영 기본 경로를 그대로 쓰거나 운영 상태 폴더 밖의 별도 경로를 준다' };
  }
  if (장부별도 !== 상태별도) {
    return { ok: false, 코드: 2, error: `격리 규칙: ${장부별도 ? '--장부만' : 'SYNK_PREVIEW_APPROVAL_STATE만'} 별도다 — 게시 없이 시험하려면 --장부 <별도 경로>와 SYNK_PREVIEW_APPROVAL_STATE=<기본과 다른 경로>를 함께 준다` };
  }
  // 별도 상태 파일이 운영 상태 폴더 안에 있으면 거절한다 — 운영 feedback · 잠금과 섞이지 않게(GB7).
  // 정션 · 심볼릭 링크로 같은 운영 파일이나 폴더를 가리켜도 realpath로 풀어 거절한다(GA12)
  const 운영폴더안 = 운영들.find((운) => 같은경로(path.dirname(상태), path.dirname(운)) || 같은경로(실경로(path.dirname(상태)), 실경로(path.dirname(운))));
  if (상태별도 && 운영폴더안) {
    return { ok: false, 코드: 2, error: `격리 규칙: 별도 SYNK_PREVIEW_APPROVAL_STATE가 운영 상태 폴더(${path.dirname(운영폴더안)}) 안에 있다 — 다른 폴더를 준다` };
  }
  return { ok: true, 격리: 장부별도, 장부경로, 상태경로: 상태 };
}

/** 격리(시험) 모드는 fetchImpl을 주입했거나, 지금 쓰일 봇 토큰이 운영 봇 토큰(기본 telegram.env · hermes/.env)과 다를 때만 텔레그램을 부른다.
 *  SYNK_TELEGRAM_BOT_TOKEN · SYNK_TELEGRAM_ENV로 넘겼더라도 그 값이 운영 토큰과 같으면 거절한다 — 운영 getUpdates 큐를 먹지 않게(GB3 · GA8).
 *  → null(허용) 또는 거절 결과 */
function 격리망검사(판, env, fetchImpl) {
  // fetchImpl을 주입했으면 실제 텔레그램을 부르지 않는다. 시험 자리(NODE_TEST_CONTEXT)는 운영 기본 상태(비격리)라도
  // 전역 fetch로 운영 봇을 부르지 못하게 토큰을 대조한다(GA2) — 운영 getUpdates 큐를 먹지 않게
  if (fetchImpl) return null;
  const 시험 = Boolean(process.env.NODE_TEST_CONTEXT || env?.NODE_TEST_CONTEXT);
  if (!판.격리 && !시험) return null;
  // 시험 전용 봇(SYNK_TELEGRAM_TEST_BOT_TOKEN)을 줬으면 그 토큰으로 판정한다 — 발송도 같은 토큰을 쓴다(v5 GB1)
  const 시험토큰 = 시험봇토큰(env || {}, { 격리: 판.격리 });
  env = 시험토큰환경(env || {}, { 격리: 판.격리 });
  const { SYNK_TELEGRAM_BOT_TOKEN: _토큰, SYNK_TELEGRAM_ENV: _설정, ...기본env } = env;
  const 운영토큰 = 액션.기본설정토큰(기본env).token;
  const 지금들 = 액션.지금토큰들(env);
  const 운영인가 = (x) => x === 운영토큰 || x === 시작운영토큰 || x === 시작환경토큰 || 액션.시작토큰.운영들.includes(x);
  if (!판.격리) {
    // 시험 자리의 운영 기본 상태(정본) 호출(GA2 · GA1 · CA1) — 텔레그램액션.js의 공용 판정과 같다.
    //   ① 지금 토큰이 운영 봇 토큰(지금 설정 파일 · 모듈 로드 때 붙잡은 토큰)이면 거절
    //   ② 기본 설정 파일에서 운영 토큰을 못 읽는(없음 · 빈 값 · 읽기 실패) 환경변수 전용 호스트에서 프로세스 환경이 물려준
    //      SYNK_TELEGRAM_BOT_TOKEN으로 부르면 거절 — 대조할 운영 토큰이 없으므로 운영 봇일 수 있다
    // 호출 env로만 넘긴 다른 시험 토큰 · 토큰 없는 판은 예전처럼 허용한다
    return 액션.기본상태토큰검사(env);
  }
  // 설정 파일에서 운영 토큰을 하나도 찾지 못했다 — 운영 봇이 환경변수로만 들어온 구성일 수 있어 대조할 길이 없다.
  // 별도 시험 봇 설정 파일(SYNK_TELEGRAM_ENV)을 명시하지 않았으면 거절한다(fail-closed, final2 GC1)
  if (!운영토큰 && !시작운영토큰 && !시작환경토큰 && !시험토큰 && !String(env.SYNK_TELEGRAM_ENV || '').trim()) {
    return { ok: false, 코드: 2, error: '격리 규칙: 운영 봇 토큰을 설정 파일에서 찾지 못해 대조할 수 없다 — 별도 장부 · 상태로 시험할 때는 SYNK_TELEGRAM_TEST_BOT_TOKEN이나 SYNK_TELEGRAM_ENV로 시험 봇을 따로 준다' };
  }
  // 지금 환경에서 운영 토큰을 못 찾아도(환경변수로만 운영 토큰이 들어온 구성, 로드 뒤 LOCALAPPDATA를 바꾼 경우) 모듈 로드 때 붙잡은
  // 운영 토큰과 같으면 거절한다 — 운영 getUpdates 큐를 먹지 않게(GA11)
  if (지금들.length && !지금들.some(운영인가)) return null;
  return { ok: false, 코드: 2, error: '격리 규칙: 별도 장부 · 상태로 시험할 때는 운영 봇 토큰을 쓰지 않는다 — SYNK_TELEGRAM_TEST_BOT_TOKEN 또는 SYNK_TELEGRAM_BOT_TOKEN을 비운 SYNK_TELEGRAM_ENV로 운영과 다른 시험 봇을 준다' };
}

/**
 * 일반 게시를 별도 자식 프로세스로 돌린다(GA14) — 부모의 이벤트 루프를 동기 git이 막지 않아 마감 타이머가 제때 발화한다.
 * 결과는 자식이 임시 결과 파일에 적고 끝난다. 돌려주는 약속에는 놓기()가 달려 있다 — 마감을 넘겨 부모가 먼저 돌아갈 때 자식을 죽이지 않고
 * (.git/index.lock을 남기지 않게) 떼어 내어 뒤에서 바로올리기를 마치게 한다. 자식은 성공하면 스스로 state의 pendingPush를 정리한다.
 * 더: { 상태경로, 세대 } · 자식명령: 시험이 자식 대신 돌릴 [실행 파일, ...인자](결과 파일 경로를 마지막 인자로 붙인다)
 */
function 자식게시(저장소, 메시지, { 상태경로: 상태파일, 세대 } = {}, 자식명령) {
  const 결과파일 = path.join(os.tmpdir(), `synk-preview-publish-${process.pid}-${crypto.randomBytes(4).toString('hex')}.json`);
  const [실행, ...앞인자] = 자식명령 || [process.execPath, __filename, '_내부게시',
    '--메시지', 메시지, ...(저장소 ? ['--저장소', 저장소] : []), ...(상태파일 ? ['--상태', 상태파일, '--세대', String(Number(세대) || 0)] : []), '--결과파일'];
  let 자식;
  const 약속 = new Promise((res) => {
    try {
      자식 = spawn비동기(실행, [...앞인자, 결과파일], { detached: true, stdio: 'ignore', windowsHide: true, env: process.env });
    } catch (e) { res({ 결과: '실패', 이유: `게시 자식을 띄우지 못했다 — ${String(e?.message || e).slice(0, 160)}` }); return; }
    자식.once('error', (e) => res({ 결과: '실패', 이유: `게시 자식 오류 — ${String(e?.message || e).slice(0, 160)}` }));
    자식.once('exit', (코드) => {
      let r = null;
      try { r = JSON.parse(fs.readFileSync(결과파일, 'utf8')); } catch { /* 결과 없음 */ }
      try { fs.rmSync(결과파일, { force: true }); } catch { /* 무시 */ }
      res(r && typeof r === 'object' ? r : { 결과: '실패', 이유: `게시 자식이 결과 없이 끝났다(종료 ${코드})` });
    });
  });
  약속.놓기 = () => { try { 자식?.unref(); } catch { /* 무시 */ } };
  return 약속;
}

/** 게시 성공 뒤 pendingPush를 닫는다 — 그 사이 새 결정이 적혀 세대가 바뀌었으면 그대로 둔다(그 결정의 게시가 닫는다) */
function 게시완료표시(상태파일, 세대, 기다림ms = 500) {
  if (!상태파일) return false;
  const 잠금 = 잠그기(잠금경로(상태파일), { 기다림ms });
  if (잠금.busy) return false;
  try {
    const s = 상태읽기(상태파일);
    if (!s.pendingPush || (Number(s.pushGen) || 0) !== (Number(세대) || 0)) return false;
    s.pendingPush = false;
    잠금.지키기();
    상태쓰기(상태파일, s);
    return true;
  } finally { 잠금.풀기(); }
}

/** 장부 게시 방식 — 격리: 아무것도 부르지 않음 · 운영: 쓰기 전후 남은장부적기 · 일반: 잠금 밖에서 장부올리기 1회(워크트리는 그 함수가 건너뜀).
 *  일반의 기본 올리기는 자식 프로세스(자식게시)로 돌고, 주입한 장부올리기는 같은 프로세스에서 돈다(시험) */
function 게시준비(판, opts = {}) {
  if (판.격리) return { 종류: '격리', 앞() {}, 뒤() {}, 올리기: async () => null };
  const 주입 = opts._게시 || {};
  const 종류 = 주입.종류 || (require('./운영사본.js').운영사본인가(뿌리) ? '운영' : '일반');
  const 적기 = 주입.남은장부적기 || ((...a) => require('./운영사본.js').남은장부적기(...a));
  const 올리기 = 주입.장부올리기 || ((...a) => require('./lib/장부올리기.js').장부올리기(...a));
  if (종류 === '운영') {
    return {
      종류,
      앞: () => 적기([정본상대], { 결과: '멈춤', 이유: '시안 승인 기록을 쓰는 중 — 운영 사본 갱신이 올린다' }),
      뒤: () => 적기([정본상대], { 결과: '멈춤', 이유: '시안 승인 기록 — 운영 사본 갱신이 올린다' }),
      올리기: async () => ({ 결과: '미룸', 이유: '운영 사본 갱신이 올린다' }),
    };
  }
  if (주입.장부올리기) return { 종류, 앞() {}, 뒤() {}, 올리기: (메시지) => 올리기([정본상대], 메시지, ...(판.저장소 ? [{ 저장소: 판.저장소 }] : [])) };
  return { 종류, 자식: true, 앞() {}, 뒤() {}, 올리기: (메시지, 더 = {}) => 자식게시(판.저장소, 메시지, 더, 주입.자식명령) };
}

// ── 상태 파일 ────────────────────────────────────────────────────────────────

/** 시안 state.json이 JSON으로는 읽히지만 상태 모양(일반 객체 · items 객체)이 아니다 — null · 배열 · 수 · items 배열 등(GA3) */
class 상태모양오류 extends Error {
  constructor(message) { super(message); this.code = 'INVALID_PREVIEW_STATE_SHAPE'; }
}
const 일반객체인가 = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function 상태읽기(파일) {
  let 바이트;
  try { 바이트 = 파일 ? fs.readFileSync(파일) : Buffer.alloc(0); } catch (e) { if (e.code === 'ENOENT') 바이트 = Buffer.alloc(0); else throw e; }
  return 상태풀기(바이트);
}
/**
 * 엄격 읽기 — 파일을 단 한 번(readFileSync) 읽어 그 결과 하나로만 판정한다(stat · exists와 나눠 읽지 않는다).
 *   ENOENT → { ok: false, reason: 'STATE_MISSING' } · 빈 파일 · JSON/모양 오류 · 그 밖의 I/O 오류 → { ok: false, reason: 'READ_ERROR', error }
 *   정상 → { ok: true, state }. 「항목이 없다(NOT_FOUND)」는 ok: true인 state에서만 확정한다
 */
function 상태엄격읽기(파일) {
  let 바이트;
  try { 바이트 = fs.readFileSync(파일); } catch (e) {
    if (e?.code === 'ENOENT') return { ok: false, reason: 'STATE_MISSING' };
    return { ok: false, reason: 'READ_ERROR', error: String(e?.message || e).slice(0, 200) };
  }
  if (!바이트.toString('utf8').trim()) return { ok: false, reason: 'READ_ERROR', error: '빈 상태 파일' };
  try { return { ok: true, state: 상태풀기(바이트) }; } catch (e) { return { ok: false, reason: 'READ_ERROR', error: String(e?.message || e).slice(0, 200) }; }
}
function 상태풀기(바이트) {
  const 원문 = 바이트.toString('utf8');
  // 파싱에 실패하면 방금 읽은 바로 그 바이트를 오류에 싣는다(v6 GA2) — 깨진상태보존이 파일을 다시 읽지 않고 이 바이트를 보존하게
  const 깨짐 = (e) => { try { Object.defineProperty(e, 'rawBytes', { value: 바이트, enumerable: false, configurable: true }); } catch { /* 얼린 오류 */ } return e; };
  let v;
  try { v = 원문.trim() ? JSON.parse(원문) : {}; } catch (e) { throw 깨짐(e); }
  if (!일반객체인가(v)) throw 깨짐(new 상태모양오류(`state.json 최상위가 객체가 아니다(${v === null ? 'null' : Array.isArray(v) ? '배열' : typeof v})`));
  if (v.items !== undefined && !일반객체인가(v.items)) throw 깨짐(new 상태모양오류('state.json의 items가 객체가 아니다'));
  return {
    schemaVersion: 1,
    last_update_id: Number.isInteger(v.last_update_id) ? v.last_update_id : null,
    last_update_at: typeof v.last_update_at === 'string' ? v.last_update_at : null,
    items: v.items && typeof v.items === 'object' ? v.items : {},
    processedKeys: Array.isArray(v.processedKeys) ? v.processedKeys : [],
    // 단조 증가 예약 번호 — 같은 밀리초 sentAt에도 예약 차례를 가린다(GA13)
    seq: Number.isInteger(v.seq) && v.seq >= 0 ? v.seq : 0,
    // 공용 작업본에 쓴 결정이 아직 origin에 오르지 않았다 — 다음 받기가 새 결정이 없어도 다시 게시한다(GA1). pushGen은 그 기록 세대
    pendingPush: v.pendingPush === true,
    pushGen: Number.isInteger(v.pushGen) && v.pushGen >= 0 ? v.pushGen : 0,
    // 링크 접수 일시 오류 횟수(메시지 키 → 회차 수, 12-18) — 비었으면 싣지 않는다
    ...링크재시도풀기(v.linkRetry),
  };
}
function 링크재시도풀기(v) {
  if (!일반객체인가(v)) return {};
  const 맞음 = (x) => 일반객체인가(x) && Number.isInteger(x.n) && x.n > 0 && x.n < 1000 && Number.isFinite(x.first) && x.first > 0;
  const 남김 = Object.entries(v).filter(([k, x]) => /^link:/.test(k) && 맞음(x)).slice(-20).map(([k, x]) => [k, { n: x.n, first: x.first }]);
  return 남김.length ? { linkRetry: Object.fromEntries(남김) } : {};
}

function 원자쓰기(파일, 글) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  fs.writeFileSync(임시, 글);
  for (let 차례 = 0; ; 차례++) {
    try { fs.renameSync(임시, 파일); return; } catch (e) {
      if (차례 >= 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) { try { fs.rmSync(임시, { force: true }); } catch { /* 무시 */ } throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * (차례 + 1));
    }
  }
}
const 상태쓰기 = (파일, 상태) => 원자쓰기(파일, `${JSON.stringify(상태, null, 1)}\n`);

/** 깨진 시안 state인가 — JSON 문법 오류이거나 상태 모양이 아닐 때만. 파일 I/O 오류(EBUSY · EPERM · EACCES …)는 깨짐이 아니다 */
const 깨진상태인가 = (e) => e instanceof SyntaxError || e instanceof 상태모양오류;
/**
 * 깨진 시안 state 원문을 옆에 한 번만 보존한다(GA3 · CA2 · Fable #5 · v5 GB2 · v6 GA2 · GA3 · CA1) → 보존 경로.
 *   보존할 바이트는 상태읽기가 파싱에 실패한 바로 그 버퍼(원오류.rawBytes)다 — 파일을 다시 읽지 않으므로, 두 읽기 사이에 정상본으로
 *   복원된 파일을 .broken-*으로 잘못 보존하지 않는다(v6 GA2). rawBytes가 없는 오류만 예전처럼 파일을 한 번 읽는다.
 *   이름은 그 바이트의 SHA-256 앞 8자리(state.json.broken-<sha8>)다. 같은 폴더의 임시 파일에 끝까지 쓴 뒤 fs.linkSync로 최종 이름에
 *   원자 연결하고 임시 파일을 지운다 — 최종 이름에는 언제나 완전한 내용만 나타난다(v6 GA3 · CA1).
 *   EEXIST면 기존 보존본을 본다: 같은 바이트면 조용히 넘어가고, 다르면 이전 프로세스가 중단하며 남긴 부분 파일(이름과 해시가 맞지 않음)이므로
 *   임시 파일을 renameSync로 원자 덮어써 복구한다. 이름 해시까지 맞는 진짜 앞자리 충돌이면 덮어쓰지 않고 더 긴 해시 이름(16 · 64자리)으로 보존한다.
 *   원본 state.json은 여기서 고치지 않는다. 보존하지 못하면 원래 오류를 던져 그 뒤의 저장(덮어쓰기)까지 가지 않게 한다
 */
function 깨진상태보존(파일, 원오류) {
  let 바이트 = Buffer.isBuffer(원오류?.rawBytes) ? 원오류.rawBytes : null;
  if (!바이트) { try { 바이트 = fs.readFileSync(파일); } catch { throw 원오류; } }
  const 해시 = crypto.createHash('sha256').update(바이트).digest('hex');
  for (const 길이 of [8, 16, 64]) {
    const 보존 = `${파일}.broken-${해시.slice(0, 길이)}`;
    const 임시 = `${보존}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    try {
      try { fs.writeFileSync(임시, 바이트, { flag: 'wx' }); } catch { throw 원오류; }
      try { fs.linkSync(임시, 보존); return 보존; } catch (e) { if (e?.code !== 'EEXIST') throw 원오류; }
      let 있던;
      try { 있던 = fs.readFileSync(보존); } catch { throw 원오류; }
      if (있던.equals(바이트)) return 보존;
      const 있던해시 = crypto.createHash('sha256').update(있던).digest('hex');
      if (있던해시.slice(0, 길이) !== 해시.slice(0, 길이)) {
        // 이름과 내용이 맞지 않는 부분 파일 — 완전한 임시 파일로 원자 덮어쓴다
        try { fs.renameSync(임시, 보존); return 보존; } catch { throw 원오류; }
      }
      // 앞자리 해시 충돌(다른 깨진 원문의 완전한 보존본) — 덮어쓰지 않고 더 긴 이름으로
    } finally {
      try { fs.rmSync(임시, { force: true }); } catch { /* 무시 */ }
    }
  }
  throw 원오류;
}

/**
 * 깨진 시안 state를 다룬다(v6 GA2) → 이어 쓸 상태와 보존 경로.
 *   파싱에 실패한 바이트와 지금 파일이 다르고 지금 파일이 정상으로 읽히면(그 사이 복원됨) 보존본을 만들지 않고 복원본을 그대로 쓴다 —
 *   기본값으로 복원본을 덮어쓰지 않게. 그 밖에는 실패한 바로 그 바이트를 보존하고 기본값으로 잇는다
 */
function 깨진상태다루기(파일, 원오류) {
  if (Buffer.isBuffer(원오류?.rawBytes)) {
    let 지금 = null;
    try { 지금 = fs.readFileSync(파일); } catch { /* 없거나 읽기 실패 — 아래에서 보존 */ }
    if (지금 && !지금.equals(원오류.rawBytes)) {
      try { return { 상태: 상태읽기(파일), 보존: null }; } catch (e) { if (!깨진상태인가(e)) throw e; }
    }
  }
  return { 상태: 상태읽기(''), 보존: 깨진상태보존(파일, 원오류) };
}

function 대기상태인가(상태, 지금 = Date.now()) {
  // 못 올린 결정(pendingPush)과 게시 확인을 기다리는 확인 답장(pendingConfirm)도 받을 일이다(GA1 · GA9)
  if (상태.pendingPush) return true;
  return Object.values(상태.items || {}).some((it) => it && (it.pendingConfirm || it.status === 'pending' || it.status === 'sending'
    || (['approved', 'rejected', 'closed'].includes(it.status) && 지금 - Date.parse(it.decidedAt || it.closedAt || it.sentAt || 0) < 최근결정ms)));
}

const 시험자리인가 = (env) => Boolean(process.env.NODE_TEST_CONTEXT || env?.NODE_TEST_CONTEXT);

const 시안켬 = (env = process.env) => String(env.SYNK_PREVIEW_APPROVAL_ENABLED || '').trim().toLowerCase() !== 'off';

/** 텔레그램 개인 대화의 게시물 링크를 공유한 게시물로 넘기는가(12-18) — SYNK_TELEGRAM_LINK_INTAKE=off면 끈다. 시안 수신을 끄면 함께 꺼진다 */
const 링크받기켬 = (env = process.env) => String(env.SYNK_TELEGRAM_LINK_INTAKE || '').trim().toLowerCase() !== 'off';
const 링크재시도최대 = 3;   // 작업실 접수가 이만큼 잇달아 일시 오류이고
const 링크재시도최소ms = 40 * 60_000;   // 첫 실패에서 이만큼 지났으면 그 메시지는 포기하고 다시 보내 달라고 답한다

/** 이 수신이 링크를 접수하는가 — 시험이 접수 함수를 주입했거나, 시험 자리가 아니고 state가 실제 운영 기본 경로(모듈 로드 때 기준)일 때만.
 *  시험용 LOCALAPPDATA로 운영을 흉내 낸 판이 실제 작업실 자격으로 접수하지 않게 한다 */
function 링크사용인가({ env = process.env, 상태파일, 주입 = false } = {}) {
  if (!시안켬(env) || !링크받기켬(env)) return false;
  if (주입) return true;
  if (시험자리인가(env)) return false;
  const 상태 = 상태파일 ? path.resolve(상태파일) : 상태경로(env);
  return 로드때운영상태경로들().some((p) => 같은실경로(상태, p));
}

/** 시안 state가 운영 기본이 아닌 별도(시험) 경로인가 — 대기있음 · 예약받기동기가 격리판정 없이 가린다 */
function 시안격리인가(env = process.env, 상태파일) {
  const 상태 = 상태파일 ? path.resolve(상태파일) : 상태경로(env);
  return !운영기본상태경로들(env).some((p) => 같은실경로(상태, p));
}

/** 텔레그램 액션(act:)을 이 수신에서 다루는가(CA8) — 켜져 있고, 시안 수신이 격리(시험)면 액션 state를 명시했을 때만.
 *  격리 시안 시험이 운영 액션 state를 읽지도 쓰지도 않게 한다 */
function 액션사용인가({ env = process.env, 격리 = false, 액션상태파일 } = {}) {
  if (액션.꺼짐인가(env)) return false;
  return !격리 || Boolean(env.SYNK_TELEGRAM_ACTIONS_STATE || 액션상태파일);
}

/** 텔레그램 액션 대기 — 깨진 액션 state · 경로 오류가 예약받기 · 운영사본 갱신을 예외로 깨뜨리지 않게 감싼다(CA3).
 *  예외면 true(받기가 오류를 알린다) */
function 액션대기있음(opts) {
  try { return 액션.대기있음(opts); } catch { return true; }
}

/** 받을 일이 있는가(운영사본 갱신이 git fetch · 예약받기 전에 본다 — GA5) — 시안 대기 || 텔레그램 액션 대기(sending · pending, CA8).
 *  끔 스위치면 그쪽은 false, 시안 state를 못 읽으면 true(예약받기가 오류를 알린다) */
function 대기있음({ env = process.env, 상태파일, 액션상태파일, 지금 = Date.now(), 링크접수: 링크주입 } = {}) {
  // 링크 접수는 기다리는 항목이 없다 — 보내신 링크가 텔레그램 보관 24시간 안에 들어오게 운영 회차마다 받는다(12-18)
  if (링크사용인가({ env, 상태파일, 주입: typeof 링크주입 === 'function' })) return true;
  if (시안켬(env)) {
    let 시안대기;
    try { 시안대기 = 대기상태인가(상태읽기(상태파일 || 상태경로(env)), 지금); } catch { 시안대기 = true; }
    if (시안대기) return true;
  }
  if (!액션사용인가({ env, 격리: 시안격리인가(env, 상태파일), 액션상태파일 })) return false;
  return 액션대기있음({ env, 상태파일: 액션상태파일, 지금 });
}

/** 5분 넘게 sending으로 남은 예약(발송 결과를 모름)을 지운다 → 지운 수 */
function 낡은발송정리(상태, 지금 = Date.now()) {
  let n = 0;
  for (const [k, it] of Object.entries(상태.items)) {
    if (it && it.status === 'sending' && !(지금 - Date.parse(it.sentAt || 0) < 발송유예ms)) { delete 상태.items[k]; n++; }
  }
  return n;
}

function 키넣기(상태, 키) {
  if (!키 || 상태.processedKeys.includes(키)) return;
  상태.processedKeys.push(키);
  if (상태.processedKeys.length > 키최대) 상태.processedKeys = 상태.processedKeys.slice(-키최대);
}

// ── 잠금 ─────────────────────────────────────────────────────────────────────
// state.lock.sqlite에 node:sqlite BEGIN IMMEDIATE(OS 파일 잠금)를 잡는다 — 프로세스가 끝나거나 죽으면 커널이 바로 거두므로
// stale 파일 · PID 재사용 · rename/unlink 회수 경합이 생기지 않는다(GA10).

/** 기다림ms 동안 잠금을 시도한다 → 손잡이 { 확인, 지키기, 풀기 } 또는 { busy: true } */
function 잠그기(파일, { 기다림ms = 받기잠금ms } = {}) {
  return OS잠금(파일, { 기다림ms });
}

// ── 글 다루기 ────────────────────────────────────────────────────────────────

const 해시 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 12);

// 왼쪽 경계를 두고 client_secret · access_token 같은 접두 이름까지 잡는다. 한 글자 「키」는 키 높이 · 음악 키 같은 일반 낱말이라 빼고,
// 「비밀 키 · 인증키 · API 키」처럼 비밀임이 분명한 꼴만 잡는다(GC9 · CC3)
const 비밀키 = '(?<![A-Za-z0-9_])(?:[A-Za-z0-9_-]*(?:api[_-]?key|secret|password|passwd|token)|비밀번호|비번|암호|(?:비밀|인증|보안|접근|API)\\s*키)';

/** 로컬 보관 전에 비밀값을 가리고 500자(최대)로 자른다 — 텔레그램 액션의 완료 답장은 더 긴 최대를 넘긴다 */
function 가리기(글, 최대 = 글최대) {
  let s = String(글 ?? '');
  s = s.replace(/bot\d{6,}:[A-Za-z0-9_-]{20,}/g, 'bot[비밀값]')
    .replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, '[비밀값]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [비밀값]')
    .replace(/\b(?:sk|pk|rk)-(?:[A-Za-z0-9]+-)*[A-Za-z0-9_-]{16,}/g, '[비밀값]')
    .replace(/\bAIza[0-9A-Za-z_-]{20,}/g, '[비밀값]')
    .replace(/\bgh[pousr]_[A-Za-z0-9]{20,}/g, '[비밀값]')
    .replace(/\bgithub_pat_[A-Za-z0-9_]{20,}/g, '[비밀값]')
    .replace(/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, '[비밀값]')
    .replace(/\bhf_[A-Za-z0-9]{20,}/g, '[비밀값]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[비밀값]')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[비밀값]')
    // 키 이름 앞뒤 따옴표(JSON 꼴)까지 — 값을 세 갈래로 가린다(GB8 · GA2 · GA13):
    //   큰따옴표 값은 이스케이프(\")를 건너 닫는 따옴표까지, 작은따옴표 값도 같게, 따옴표 없는 값은 공백 · 닫는 괄호 전까지(쉼표도 값으로 본다)
    .replace(new RegExp(`((["'\`]?)(?:${비밀키})\\2\\s*[:=]\\s*)(?:"(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`(?:\\\\.|[^\`\\\\])*\`|[^\\s}\\]]+)`, 'giu'),
      (전체, 앞) => { const 값 = 전체.slice(앞.length); const q = /^["'\`]/.test(값) && 값.length > 1 && 값.endsWith(값[0]) ? 값[0] : ''; return `${앞}${q}[비밀값]${q}`; });
  return s.length > 최대 ? `${s.slice(0, 최대 - 1)}…` : s;
}

const 만족식 = /(좋아|좋네|좋다|좋습니다|좋아요|마음에\s*들|맘에\s*들|최고|완벽|훌륭|딱이|딱 좋|예쁘|예뻐|멋지|멋있|대박|perfect|great|love)/i;
const 부정식 = /(않|안\s*(좋|돼|되|들|예)|별로|아니|싫|없|못|but|no\b)/i;
const 만족후보인가 = (글) => 만족식.test(글) && !부정식.test(글);

/** pending 시안의 텍스트 답장 — 단독 확정 표현만 판정한다(fail-closed). → { 판정, 지적? } 또는 null */
function 단독판정(원문, 후보수) {
  // 「다시: …」의 지적 본문은 원문에서 직접 자른다 — 끝 느낌표 · 마침표까지 그대로 남게(GC10).
  // 머리의 말줄임표 · 공백 · 문장부호만 먼저 벗긴다 — 「… 다시: 목소리를 낮춰 주세요!」도 반려 + 지적이다(GA6)
  const 앞벗김 = String(원문 ?? '').trim().replace(/^[\s.!。！…]+/, '');
  const 구분 = /^다시\s*[:,\-]\s*(\S[\s\S]*)$/.exec(앞벗김);
  if (구분) return { 판정: '반려', 지적: 구분[1].trim() };
  const 다듬 = String(원문 ?? '').replace(/\s+/g, ' ').replace(/^[\s.!。！…]+|[\s.!。！…]+$/g, '').trim();
  const 낮 = 다듬.toLowerCase();
  if (반려말.has(낮)) return { 판정: '반려' };
  if (승인말.has(낮)) return 후보수 === 1 ? { 판정: '승인' } : null;
  return null;
}

function 피드백적기(ctx, 줄) {
  const 파일 = ctx.피드백;
  const 앞 = fs.existsSync(파일) ? fs.readFileSync(파일, 'utf8') : '';
  if (줄.키 && 앞) {
    const 있음 = 앞.split(/\r?\n/).some((l) => { if (!l.trim()) return false; try { return JSON.parse(l).키 === 줄.키; } catch { return false; } });
    if (있음) return false;
  }
  ctx.잠금.지키기();
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  // 앞 쓰기가 끊겨 줄바꿈 없는 조각이 남았으면 새 줄에서 시작한다 — 정상 피드백이 깨진 줄에 붙어 버려지지 않게(GB13)
  fs.appendFileSync(파일, `${앞 && !앞.endsWith('\n') ? '\n' : ''}${JSON.stringify({ 때: new Date().toISOString(), ...줄 })}\n`, 'utf8');
  return true;
}

function 피드백읽기(파일) {
  if (!fs.existsSync(파일)) return [];
  return fs.readFileSync(파일, 'utf8').split(/\r?\n/).filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

// ── 보내기 ───────────────────────────────────────────────────────────────────

function 후보풀기(목록) {
  return (목록 || []).map((x) => { const i = String(x).indexOf('='); return i < 0 ? { 이름: String(x).trim(), 설명: '' } : { 이름: String(x).slice(0, i).trim(), 설명: String(x).slice(i + 1).trim() }; });
}

function 후보검사(후보) {
  if (후보.some((c) => c.이름.includes(','))) throw new 받지않음(`후보 이름에 쉼표(,)를 쓸 수 없다: ${후보.filter((c) => c.이름.includes(',')).map((c) => c.이름).join(' / ')}`);
  if (후보.length < 1 || 후보.length > 최대후보) throw new 받지않음(`후보는 1~${최대후보}개만 보낼 수 있다(지금 ${후보.length}개)`);
}

function 버튼만들기(토큰, 이름들) {
  const 칸 = (text, data) => {
    if (Buffer.byteLength(data, 'utf8') > 64) throw new Error(`callback_data가 64바이트를 넘는다: ${data}`);
    return { text, callback_data: data };
  };
  if (이름들.length === 1) return { inline_keyboard: [[칸('👍 좋아', `ap:${토큰}:ok`), 칸('🔄 다시', `ap:${토큰}:no`)]] };
  return { inline_keyboard: [
    이름들.map((n, i) => 칸(`✓ ${n.length > 24 ? `${n.slice(0, 23)}…` : n}`, `ap:${토큰}:c:${i}`)),
    [칸('🔄 모두 다시', `ap:${토큰}:no`)],
  ] };
}

function 안내글(묶음, 설명) {
  const 줄 = [`「${묶음.편 || 묶음.묶음}」 ${묶음.단계 || ''} 첫 시안이에요.`.replace(/\s+첫/, ' 첫')];
  if (설명) 줄.push(String(설명));
  if (묶음.후보.length > 1) 줄.push('', ...묶음.후보.map((c, i) => `${i + 1}. ${c.이름}${c.설명 ? `: ${c.설명}` : ''}`));
  else if (묶음.후보[0]?.설명 && !설명) 줄.push(묶음.후보[0].설명);
  줄.push('', 묶음.후보.length > 1 ? '마음에 드는 후보를 눌러 주시고, 모두 아니면 「모두 다시」를 눌러 주세요.' : '좋으면 「좋아」, 고칠 게 있으면 「다시」를 눌러 주세요.',
    '하고 싶은 말은 이 메시지에 답장으로 한 줄 남겨 주시면 돼요.');
  return 줄.join('\n');
}

/** 대상(telegram:<id> 또는 <id>)의 chat_id 문자열 — 발송 전 예약에 적는다(틀린 형식이면 발송이 not-started로 실패하고 예약은 지운다) */
const 대상채팅 = (대상) => ((/^(?:telegram:)?([1-9]\d*)$/.exec(String(대상 || '').trim()) || [])[1] || '');

async function 보내기(o = {}) {
  let env = o.env || process.env;
  const 판 = 격리판정({ 장부: o.장부, env, 기본장부: o._기본장부, 기본상태: o._기본상태 });
  if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  env = 시험토큰환경(env, { 격리: 판.격리 });   // 격리 · 시험이면 시험 전용 봇으로 보낸다(v5 GB1)
  const 장부 = 판.장부경로;
  let 장부씀 = false; let 게시 = null; let 게시함 = false; let 게시결과 = null;
  const 게시하기 = async () => {
    if (게시함) return 게시결과;
    게시함 = true;
    if (!장부씀 || !게시) return null;
    try { 게시결과 = await 게시.올리기(`chore(장부): 고르심 기록 — ${o.묶음} 예측(시안 승인 보내기)`); } catch (e) { 게시결과 = { 결과: '실패', 이유: String(e?.message || e).slice(0, 200) }; }
    return 게시결과;
  };
  try {
    if (!o.묶음) throw new 받지않음('--묶음이 없다');
    const 새후보 = 후보풀기(o.후보);
    if (새후보.length) 후보검사(새후보);
    const 지금 = 장부도구.묶음들(장부도구.읽기(장부)).get(o.묶음);
    if (지금 && (지금.고르심.length || 지금.닫음)) throw new 받지않음(`묶음 ${o.묶음}에는 ${지금.고르심.length ? '고르심' : '닫음'}이 이미 적혀 있다 — 수정 시안은 새 묶음 id(예: ${o.묶음}-r2)로 예측부터 적고 보낸다`);
    const 예측인자 = Boolean(o.누가 || o.맹검 || o.고름 !== undefined);
    if ((!지금 || !지금.예측.length) && !예측인자) throw new 받지않음(`묶음 ${o.묶음}에 예측이 없다 — --편 --단계 --후보 --누가 --고름(또는 --맹검)을 함께 준다`);
    후보검사(지금 && 지금.후보.length ? 지금.후보 : 새후보);
    // 망 검사는 읽기 전용 입력 검사(묶음 · 후보 · 예측) 바로 뒤, 장부 · state를 쓰거나 텔레그램을 부르기 전에 한다 —
    // 잘못된 입력은 토큰과 상관없이 코드 1로 알리고, 운영 토큰이면 아무것도 쓰지 않고 코드 2로 멈춘다
    // 워크스페이스 채널(운영 기본)은 텔레그램을 부르지 않으므로 망 검사가 필요 없다
    const 채널정보 = 액션.전달채널정보(o.env || process.env, o.fetchImpl);
    let 채널 = 채널정보.channel;
    // 로컬 시안 파일: 25 MiB 이하 png · jpg · jpeg · mp4 · webm 일반 파일(심볼릭 링크 아님)이면 워크스페이스 운영 승인함에도 올린다 —
    // state에 첨부경로(절대 경로, 로컬 전용)만 남기고, 워크스페이스 동기화가 실물을 올려 meta.media로 붙인다.
    //   workspace 채널: 워크스페이스로만 보낸다. both 채널: 채널을 both 그대로 두어 워크스페이스 카드와 텔레그램 실물 발송을 둘 다 한다(GD1).
    // 그 밖의 파일(비지원 형식 · 25 MiB 초과 · 없음)은 예전 불변식 그대로: 명시한 workspace면 장부도 쓰지 않고 그 까닭(검사.이유)을 알려 거절하고(GD11),
    // 운영 기본(자동)이면 텔레그램 단독으로 실물 파일을 보낸다. both는 텔레그램 첨부로만 보낸다(워크스페이스 카드에는 오르지 않는다)
    const 파일있음 = Boolean(o.파일 && String(o.파일).trim()) && !o.미리보기;
    let 자동파일 = false;
    let 워크스페이스첨부 = '';
    let 파일검사 = null;
    let 워크스페이스첨부해시 = '';
    if ((채널 === 'workspace' || 채널 === 'both') && 파일있음) {
      const 동기 = require('./lib/워크스페이스승인동기.js');
      파일검사 = 동기.미디어파일검사(String(o.파일));
      if (파일검사.ok) {
        // 등록 때의 첨부 내용(SHA-256)을 state에 함께 적는다 — 첫 동기화 전에 파일이 바뀌면 동기화가 알아보고 바뀐 시안을 올리지 않는다(GPT GD1)
        try { 워크스페이스첨부해시 = crypto.createHash('sha256').update(동기.미디어읽기판(파일검사.경로).버퍼).digest('hex'); } catch (e) {
          return { ok: false, 코드: 2, error: '시안 파일(--파일)이 읽는 사이 바뀌었거나 읽을 수 없어요. 잠시 뒤 다시 보내 주세요.', reason: e?.reason || 'READ_ERROR' };
        }
        워크스페이스첨부 = 파일검사.경로;
      }
    }
    if (채널 === 'workspace' && 파일있음 && !워크스페이스첨부) {
      if (채널정보.explicit) {
        return { ok: false, 코드: 2, error: `시안 파일(--파일) — ${파일검사?.이유 || '워크스페이스에 직접 올릴 수 없는 파일이에요.'}`, ...(파일검사?.reason ? { reason: 파일검사.reason } : {}) };
      }
      채널 = 'telegram'; 자동파일 = true;
    }
    // both나 운영 자동 전환으로 보낼 시안 파일은 장부 · state를 쓰기 전에 실제로 있는 일반 파일인지 본다 — 없는 파일을 글로 대체해 첨부 없이 승인받지 않게.
    // 명시한 telegram 채널과 시험 주입 fetchImpl의 글 대체는 예전처럼 성공으로 둔다(호환)
    const 첨부보냄 = 파일있음 && (채널 === 'both' || 자동파일);
    if (첨부보냄) {
      let 읽힘 = false;
      try { const 실 = path.resolve(String(o.파일)); 읽힘 = fs.existsSync(실) && fs.statSync(실).isFile(); if (읽힘) fs.accessSync(실, fs.constants.R_OK); } catch { 읽힘 = false; }
      if (!읽힘) return { ok: false, 코드: 1, error: '시안 첨부 파일을 찾지 못했다' };
    }
    if (!o.미리보기 && 채널 !== 'workspace') { const 망 = 격리망검사(판, env, o.fetchImpl); if (망) return 망; }
    게시 = 게시준비(판, o);
    if (o.미리보기) {
      const 묶음 = 지금 && 지금.후보.length ? 지금 : { 묶음: o.묶음, 편: o.편, 단계: o.단계, 후보: 새후보 };
      return { ok: true, 미리보기: true, 글: 안내글(묶음, o.설명), 버튼: 버튼만들기('0000000000', 묶음.후보.map((c) => c.이름)), 파일: o.파일 || '' };
    }
    if (예측인자) {
      게시.앞();
      장부도구.예측({ ...o, 후보: o.후보 || [] }, 장부);
      게시.뒤();
      장부씀 = true;
    }
    // 이 아래에서 무엇이 던져져도(상태 저장 권한 오류 등) finally가 예측 게시를 시도한다 — 예측이 작업본에만 남지 않게(GA4)
    const 묶음 = 장부도구.묶음들(장부도구.읽기(장부)).get(o.묶음);
    const predictionEvents = 묶음.예측.map((e) => ({ ...e }));
    const 이름들 = 묶음.후보.map((c) => c.이름);
    const 잠금파일 = 잠금경로(판.상태경로);
    const 화면 = { channel: 채널, displayText: 안내글(묶음, o.설명).slice(0, 액션.화면글최대), ...(묶음.편 ? { 편: String(묶음.편) } : {}), ...(묶음.단계 ? { 단계: String(묶음.단계) } : {}),
      후보설명: 묶음.후보.map((c) => String(c.설명 || '').slice(0, 500)),
      // 워크스페이스 카드에서 첨부를 알아보게 파일 이름만 남긴다(로컬 경로는 저장하지 않는다)
      // both + 워크스페이스에 올릴 수 있는 파일은 두 곳 모두로 간다 — 첨부이름(텔레그램 전용 표시)을 남기면 워크스페이스 카드에서 빠지므로 남기지 않는다(GD1)
      ...(첨부보냄 && !워크스페이스첨부 ? { 첨부이름: path.basename(path.resolve(String(o.파일))).slice(0, 120), 첨부전달: 'telegram' } : {}),
      ...(첨부보냄 && 워크스페이스첨부 ? { 첨부전달: 'both' } : {}),
      // 워크스페이스로 올릴 시안 파일은 절대 경로만 로컬 state에 남긴다(서버에는 동기화가 올린 media id와 중립 라벨만 간다, CA8)
      ...(워크스페이스첨부 ? { 첨부경로: 워크스페이스첨부, 첨부해시: [워크스페이스첨부해시] } : {}),
      ...(파일있음 && !워크스페이스첨부 ? { hasFile: true } : {}) };
    if (채널 === 'workspace') {
      // 텔레그램 0회 — OS 잠금 안에서 곧바로 pending으로 저장하고 같은 묶음의 앞선 대기는 superseded로 닫는다
      const 잠금 = 잠그기(잠금파일, { 기다림ms: 보내기잠금ms });
      if (잠금.busy) throw new 받지않음(`state 잠금을 ${보내기잠금ms / 1000}초 안에 잡지 못해 저장하지 않았다 — 잠시 뒤 다시`);
      let 토큰; const 밀림 = [];
      try {
        const 상태 = 상태읽기(판.상태경로);
        낡은발송정리(상태);
        do { 토큰 = crypto.randomBytes(5).toString('hex'); } while (상태.items[토큰]);
        상태.seq = (상태.seq || 0) + 1;
        const 때 = new Date().toISOString();
        for (const it of Object.values(상태.items)) {
          if (it && it.묶음 === o.묶음 && it.status === 'pending') { it.status = 'superseded'; it.closedAt = 때; 밀림.push(it.token); }
        }
        상태.items[토큰] = { token: 토큰, seq: 상태.seq, 묶음: o.묶음, 후보: 이름들, predictionEvents, ...화면, status: 'pending', sentAt: 때 };
        잠금.지키기();
        상태쓰기(판.상태경로, 상태);
      } finally { 잠금.풀기(); }
      const 결과 = await 게시하기();
      return { ok: true, token: 토큰, 묶음: o.묶음, status: 'pending', channel: 'workspace', method: 'workspace', ...(워크스페이스첨부 ? { 첨부: 'workspace-media' } : {}), superseded: 밀림, 게시: 결과 };
    }
    // ① 텔레그램을 부르기 전에 토큰을 sending으로 먼저 등록한다 — 발송 직후 message_id 기록 전에 눌린 버튼도 받기가 알아보고
    //    수신 위치를 전진하지 않은 채 다음 회차로 미룬다(GB2 · GA7)
    let 토큰;
    // 예약과 확정 사이의 새 결정만 우선한다. 같은 밀리초의 닫기와 재예약도 구별한다.
    const 결정됨 = (it) => ['approved', 'rejected', 'closed'].includes(it.status);
    const 예약전결정 = new Map();
    const 예약잠금 = 잠그기(잠금파일, { 기다림ms: 보내기잠금ms });
    if (예약잠금.busy) throw new 받지않음(`state 잠금을 ${보내기잠금ms / 1000}초 안에 잡지 못해 보내지 않았다 — 잠시 뒤 다시`);
    try {
      const 상태 = 상태읽기(판.상태경로);
      낡은발송정리(상태);
      do { 토큰 = crypto.randomBytes(5).toString('hex'); } while (상태.items[토큰]);
      for (const it of Object.values(상태.items)) {
        if (it && it.묶음 === o.묶음 && 결정됨(it)) 예약전결정.set(it.token, it.status);
      }
      상태.seq = (상태.seq || 0) + 1;   // 단조 증가 예약 번호 — 같은 밀리초에 예약해도 차례가 갈린다(GA13)
      상태.items[토큰] = { token: 토큰, seq: 상태.seq, 묶음: o.묶음, chat_id: 대상채팅(o.대상 || 기본대상), 후보: 이름들, predictionEvents, ...화면, status: 'sending', sentAt: new Date().toISOString() };
      예약잠금.지키기();
      상태쓰기(판.상태경로, 상태);
    } finally { 예약잠금.풀기(); }
    // ② 발송(잠금 밖)
    const 보냄 = await tg.시안보내기(o.대상 || 기본대상, {
      text: 안내글(묶음, o.설명), filePath: o.파일 ? path.resolve(o.파일) : '', relPath: o.경로 || (o.파일 ? path.relative(뿌리, path.resolve(o.파일)).replace(/\\/g, '/') : ''),
      replyMarkup: 버튼만들기(토큰, 이름들), silent: Boolean(o.무음), 자동준비: Boolean(o.자동준비), fetchImpl: o.fetchImpl, env, ...(o.uploadTimeout ? { uploadTimeout: o.uploadTimeout } : {}),
    });
    // ③ 확정(pending + message_id) 또는 회수 — 확실히 안 간 발송(not-started · failed)만 예약을 지우고, uncertain은 sending으로 두어 5분 뒤 정리한다
    // both 채널이나 운영 자동 전환에서 파일을 못 올리고 글로 대체됐으면 첨부 없는 승인 요청이 되므로 성공으로 넘기지 않고 예약을 회수한다
    const 첨부빠짐 = 첨부보냄 && 보냄.ok && Boolean(보냄.fallback);
    const 지움 = (!보냄.ok && 보냄.delivery !== 'uncertain') || 첨부빠짐;
    const 첨부실패 = async (더 = {}) => {
      try { await tg.버튼지우기(보냄.chat_id, 보냄.message_id, { fetchImpl: o.fetchImpl, env }); } catch { /* 버튼은 받기가 모르는 토큰으로 무시한다 */ }
      return { ok: false, 코드: 1, error: '시안 첨부 파일을 텔레그램으로 보내지 못했다 — 글 대체로 넘기지 않고 멈춘다', fallback: 보냄.fallback, ...더, 게시: await 게시하기() };
    };
    if (!보냄.ok && !지움) return { ok: false, error: 보냄.error, delivery: 보냄.delivery, token: 토큰, 게시: await 게시하기() };
    const 잠금 = 잠그기(잠금파일, { 기다림ms: 보내기잠금ms });
    if (잠금.busy) {
      if (첨부빠짐) return 첨부실패({ token: 토큰 });
      return 보냄.ok
        ? { ok: false, error: '보냈지만 state 잠금을 잡지 못해 확정하지 못했다 — 버튼은 sending으로 남아 5분 뒤 정리된다. 다시 보낸다', message_id: 보냄.message_id, 게시: await 게시하기() }
        : { ok: false, error: 보냄.error, delivery: 보냄.delivery, 게시: await 게시하기() };
    }
    const 바뀜 = [];
    let 내상태 = 'pending';
    try {
      const 상태 = 상태읽기(판.상태경로);
      if (지움) delete 상태.items[토큰];
      else {
        const 발송칸 = { chat_id: 보냄.chat_id, message_id: 보냄.message_id, method: 보냄.method, ...(보냄.fallback ? { fallback: 보냄.fallback } : {}) };
        const 지금항목 = 상태.items[토큰];
        if (지금항목 && 지금항목.status !== 'sending') {
          // 발송을 기다리는 사이 닫기(closed) 등으로 이미 끝난 예약 — 되살리지 않고 message_id만 적어 버튼을 지운다(GC5)
          내상태 = 지금항목.status;
          상태.items[토큰] = { ...지금항목, ...발송칸 };
          바뀜.push({ chat_id: 보냄.chat_id, message_id: 보냄.message_id, token: 토큰, 나: true });
        } else {
          const 앞 = 지금항목 || { token: 토큰, 묶음: o.묶음, 후보: 이름들, predictionEvents, sentAt: new Date().toISOString() };
          const 다른 = Object.values(상태.items).filter((it) => it && it.묶음 === o.묶음 && it.token !== 토큰);
          const 다른대기 = 다른.filter((it) => it.status === 'pending');
          // 예약 차례는 단조 증가 seq로 가린다 — 둘 다 seq가 없는 옛 항목만 sentAt으로 견준다(GA13)
          const 더늦은 = (it) => ((Number(it.seq) || 0) || (Number(앞.seq) || 0)
            ? (Number(it.seq) || 0) > (Number(앞.seq) || 0) : String(it.sentAt || '') > String(앞.sentAt || ''));
          // 내가 예약한 뒤 이미 결정 · 종료된 항목이 있으면(더 늦은 예약이거나, 내 예약 뒤에 결정됨) 그 결정을 덮지 않는다(GA13)
          const 확정후 = (it) => 결정됨(it) && (더늦은(it) || 예약전결정.get(it.token) !== it.status);
          if (다른.some(확정후) || 다른대기.some(더늦은)) {
            // 더 늦게 예약한 시안이 먼저 확정됐거나 그 묶음이 이미 결정됐다 — 늦게 돌아온 옛 발송인 내가 물러난다(GC6 · GA13)
            내상태 = 'superseded';
            상태.items[토큰] = { ...앞, ...발송칸, status: 'superseded', closedAt: new Date().toISOString() };
            바뀜.push({ chat_id: 보냄.chat_id, message_id: 보냄.message_id, token: 토큰, 나: true });
          } else {
            for (const it of 다른대기) { it.status = 'superseded'; it.closedAt = new Date().toISOString(); 바뀜.push({ chat_id: it.chat_id, message_id: it.message_id, token: it.token }); }
            상태.items[토큰] = { ...앞, ...발송칸, status: 'pending' };
          }
        }
      }
      잠금.지키기();
      상태쓰기(판.상태경로, 상태);
    } finally { 잠금.풀기(); }
    if (첨부빠짐) return 첨부실패();
    if (지움) return { ok: false, error: 보냄.error, delivery: 보냄.delivery, 게시: await 게시하기() };
    let 내버튼지움 = null;
    for (const x of 바뀜) {
      const 지움결과 = await tg.버튼지우기(x.chat_id, x.message_id, { fetchImpl: o.fetchImpl, env });
      if (x.나) 내버튼지움 = Boolean(지움결과 && 지움결과.ok);   // 발송 중 닫힌 · 물러난 내 버튼을 실제로 지웠는가(GA7)
    }
    const 결과 = await 게시하기();
    return { ok: true, token: 토큰, 묶음: o.묶음, status: 내상태, ...(내버튼지움 === null ? {} : { 내버튼지움 }), message_id: 보냄.message_id, method: 보냄.method, ...(보냄.fallback ? { fallback: 보냄.fallback } : {}), superseded: 바뀜.filter((x) => !x.나).map((x) => x.token), 게시: 결과 };
  } catch (e) {
    if (e instanceof 받지않음 || e instanceof 장부도구.받지않음) return { ok: false, 코드: 1, error: e.message };
    throw e;
  } finally {
    if (장부씀 && !게시함) await 게시하기();
  }
}

// ── 받기 ─────────────────────────────────────────────────────────────────────

const 허용인가 = (cfg, chat, from) => Boolean(chat && from && chat.type === 'private'
  && cfg.allowed.has(String(chat.id)) && cfg.allowed.has(String(from.id)));

function 항목찾기(상태, chatId, messageId) {
  const c = String(chatId); const m = Number(messageId);
  return Object.values(상태.items).find((it) => it && it.chat_id === c && (it.message_id === m || it.followup_message_id === m
    || (Array.isArray(it.followup_message_ids) && it.followup_message_ids.includes(m)))) || null;
}

/** 후속 best-effort 텔레그램 호출 — 부를 때마다 남은 마감을 다시 재고, 마감이 지났으면 건너뛴다(GB10) */
async function 후속(ctx, 일) {
  const t = ctx.t();
  if (!t) return { ok: false, skipped: true, error: '하드 마감 — 건너뜀' };
  return 일(t);
}

/** pending 시안의 판정을 공식 장부(고정 문구) · 로컬 feedback에 적는다. PC에서 먼저 결정됐으면 지연응답으로 닫는다.
 *  격리는 그 자리에서 확인 답장 · 버튼 제거까지 하고, 정본(일반 · 운영)은 origin 게시가 끝난 뒤 확정알림이 최종 장부를 보고 답한다(GA9). */
async function 결정적기(ctx, it, d) {
  // 작업본 장부와 함께 origin 판 장부도 본다 — 작업본이 origin보다 뒤처져 PC에서 먼저 올린 고르심 · 닫음이 아직 없을 때 그 결정을
  // 덮어쓰지 않게(Fable 검토 P1). 고정 원격장부글을 받지 않은 정본은 결정 건마다 기록 직전에 새로 받아 대조한다 —
  // 앞 건의 확인 · 기록을 하는 사이 PC가 같은 배치의 다음 묶음을 결정해도 놓치지 않게(GA12)
  if (!ctx.원격고정) {
    // 남은 마감 안에서만 — 0이면 fetch를 건너뛰고 가진 판만 본다(GA3)
    let 글 = '';
    const 시간ms = Math.min(3000, Math.max(0, ctx.마감 - Date.now() - 500));
    try { 글 = ctx.원격가져오기 ? ctx.원격가져오기(시간ms) : ''; } catch { 글 = ''; }
    ctx.원격사건 = 원격사건풀기(글);
  }
  const 묶음 = 장부도구.묶음들(장부도구.읽기(ctx.장부)).get(it.묶음);
  const 원격 = ctx.원격사건 ? 장부도구.묶음들(ctx.원격사건).get(it.묶음) : null;
  const 같은출처 = (m) => Boolean(m && m.고르심.some((e) => e.출처id === d.출처id));
  const 결정됨 = (m) => Boolean(m && (m.고르심.length || m.닫음));
  const 중복 = 같은출처(묶음) || 같은출처(원격);
  let 늦음 = !중복 && (결정됨(묶음) || 결정됨(원격));
  // 일반(공용 작업본) 게시는 장부를 쓴 즉시 state에 「못 올림」을 표시해 둔다 — 이 표시는 받기안이 이 건의 offset · pendingConfirm과
  // 함께 같은 원자 쓰기로 저장하므로, finally 전에 끊겨도 다음 받기가 새 결정 없이 다시 올린다(final2 GC4)
  const 못올림표시 = () => {
    if (ctx.게시.종류 !== '일반' || !ctx.상태) return;
    ctx.상태.pendingPush = true;
    ctx.상태.pushGen = (Number(ctx.상태.pushGen) || 0) + 1;
    ctx.못올림표시함 = true;
  };
  if (중복) {
    // 앞 회차가 적고 끊겼다 — 다시 적지 않되, 못 올렸을 수 있어 게시는 다시 시도한다(운영 사본은 남은장부에 다시 등록)
    ctx.잠금.지키기();
    ctx.장부씀 = true;
    ctx.게시.뒤();
    못올림표시();
  }
  if (!중복 && !늦음) {
    ctx.잠금.지키기();
    ctx.게시.앞();
    ctx.장부씀 = true;
    ctx.잠금.지키기();
    // 장부 잠금도 남은 마감 안에서만 기다린다(GA3) — 못 잡으면 받지않음으로 이 건을 전진하지 않고 멈춘다
    const 장부잠금 = () => ({ 남은ms: Math.min(2000, Math.max(100, ctx.마감 - Date.now() - 300)) });
    // 빠진 예측 복원과 고르심 멱등 기록을 한 장부 잠금 안에서 — 아직 미결정일 때만 복원하므로, 그 사이 PC가 끝낸 묶음에
    // 옛 예측이 덧붙지 않는다(final2 GC6)
    const r = 장부도구.고르심멱등({ 묶음: it.묶음, 고름: d.고름, 말씀: d.말씀, 출처id: d.출처id, 복원예측: it.predictionEvents || [] }, ctx.장부, ctx.원격사건 || undefined, 장부잠금());
    ctx.게시.뒤();
    if (r.상태 === '이미결정') 늦음 = true;
    else 못올림표시();
  }
  if (늦음) {
    피드백적기(ctx, { 묶음: it.묶음, token: it.token, 판정: '지연응답', 시도: d.판정, 출처: d.출처, 키: d.출처id, ...(d.글 ? { 글: 가리기(d.글) } : {}) });
    it.status = 'closed'; it.closedAt = new Date().toISOString(); it.닫은까닭 = 'PC에서 먼저 결정';
    if (d.cbId) await 후속(ctx, (t) => tg.콜백응답(d.cbId, '이미 결정된 시안이에요', t));
    await 후속(ctx, (t) => tg.버튼지우기(it.chat_id, it.message_id, t));
    await 후속(ctx, (t) => tg.답장보내기(it.chat_id, d.답할곳 || it.message_id, 답글.지연, t));
    return { 판정: '지연응답' };
  }
  // 반려는 언제나 선택 없음이다 — 후보 이름이 「없음」인 승인을 반려로 오인하지 않게 판정으로 가린다(final2 GC5)
  const 고름 = d.판정 === '반려' ? [] : d.고름;
  피드백적기(ctx, { 묶음: it.묶음, token: it.token, 판정: d.판정, 출처: d.출처, 키: d.출처id, 고름, ...(d.지적 ? { 지적: 가리기(d.지적) } : {}), ...(d.지적 && 만족후보인가(d.지적) ? { 만족후보: true } : {}) });
  it.status = d.판정 === '승인' ? 'approved' : 'rejected';
  it.decidedAt = new Date().toISOString();
  it.판정 = d.판정;
  if (ctx.게시.종류 !== '격리') {
    // 정본은 기록이 origin에 오른 뒤 최종 장부를 보고 답한다 — 확인 답장과 최종 집계가 어긋나지 않게(GA9).
    // 버튼 로딩만 끄고, 확인 답장 · 버튼 제거는 확정알림이 맡는다
    // 자유 서술 원문(지적 · 글)은 state에 두지 않는다 — 원문은 feedback.jsonl에만 있다(final2 GC3 · CC4)
    it.pendingConfirm = { 판정: d.판정, 고름, 지적있음: Boolean(d.지적), 답할곳: d.답할곳 || null, 출처: d.출처, 출처id: d.출처id, 만든때: new Date().toISOString() };
    if (d.cbId) await 후속(ctx, (t) => tg.콜백응답(d.cbId, '접수했어요, 반영 확인 중…', t));
    return { 판정: d.판정, 고름, 확인: '대기' };
  }
  if (d.cbId) await 후속(ctx, (t) => tg.콜백응답(d.cbId, d.판정 === '승인' ? '좋아로 기록했어요' : '다시로 기록했어요', t));
  await 후속(ctx, (t) => tg.버튼지우기(it.chat_id, it.message_id, t));
  await 확인답장(ctx, it, { 판정: d.판정, 고름, 지적: d.지적, 답할곳: d.답할곳 });
  return { 판정: d.판정, 고름 };
}

/** 결정이 기록됐다는 확인 답장(승인 · 다시+지적 · 다시+물음). 다시 물음은 질문 id를 곧바로 저장한다 */
async function 확인답장(ctx, it, { 판정, 고름 = [], 지적, 답할곳 }) {
  if (판정 === '승인') {
    return 후속(ctx, (t) => tg.답장보내기(it.chat_id, it.message_id, `좋아로 기록했어요${(it.후보 || []).length > 1 ? `(${고름.join(', ')})` : ''}. 고마워요!`, t));
  }
  if (지적) return 후속(ctx, (t) => tg.답장보내기(it.chat_id, 답할곳 || it.message_id, 답글.다시지적, t));
  const r = await 후속(ctx, (t) => tg.답장보내기(it.chat_id, it.message_id, 답글.다시물음, t));
  if (r.ok) {
    // 끊긴 뒤 다시 물어도 첫 질문에 단 답장을 알아보게 모든 질문 id를 쌓아 둔다(GB12)
    it.followup_message_id = r.message_id;
    it.followup_message_ids = [...new Set([...(Array.isArray(it.followup_message_ids) ? it.followup_message_ids : []), r.message_id])].slice(-20);
    // 질문 id를 곧바로 저장한다 — 이 건의 수신 위치를 저장하기 전에 끊겨도 다시 묻지 않고(이미 rejected) 첫 질문에 단 답장을 알아본다
    ctx.잠금.지키기();
    상태쓰기(ctx.상태경로, ctx.상태);
  }
  return r;
}

const 확인보류한도ms = 24 * 3600_000;   // 하루가 지나도 장부에서 내 기록을 못 찾은 확인 대기는 답 없이 접는다(대기상태가 영영 남지 않게)

/**
 * 정본(일반 · 운영)의 확인 답장 — 결정이 origin에 오른 뒤 부른다(GA9). state 잠금(50ms, 바쁘면 건너뜀) 안에서
 * pendingConfirm이 남은 항목마다 최신 장부(작업본 장부 + 비격리면 전용 참조로 받은 origin 장부)를 보고,
 * 그 묶음에 PC 결정(출처id가 tg-가 아닌 고르심)이나 닫음이 있으면 PC가 이긴 것으로 지연응답 · closed로 바로잡고,
 * 아니고 내 출처id가 장부에 있으면 원래 판정대로 확인 답장을 보낸다. 건마다 답한 즉시 pendingConfirm을 지우고 저장한다.
 */
async function 확정알림({ 저장소, 장부, env = process.env, fetchImpl, 시간제한ms = 5000, 게시완료확인 = false, _판, _원격장부읽기 } = {}) {
  let 판 = _판;
  if (!판) {
    if (저장소) {
      const 정본 = path.join(path.resolve(저장소), 정본상대);
      판 = 격리판정({ 장부: 장부 || 정본, env, 기본장부: 정본, 저장소들: [뿌리, 공용작업본(뿌리), path.resolve(저장소)] });
      if (판.ok) 판 = { ...판, 저장소: path.resolve(저장소) };
    } else {
      const 공용정본 = !장부 ? 받기정본() : null;
      판 = 격리판정({ 장부, env, 기본장부: 공용정본?.장부 });
      if (판.ok && 공용정본 && !판.격리) 판.저장소 = 공용정본.저장소;
    }
  }
  if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  env = 시험토큰환경(env, { 격리: 판.격리 });
  const 망 = 격리망검사(판, env, fetchImpl);
  if (망) return 망;
  // 저장소 없이 부르면 공용 작업본(일반) 판이다 — 밀린 게시(pendingPush)가 있으면 확정하지 않는다(final2 GC4)
  return 확정알림안(판, { env, fetchImpl: fetchImpl || fetch, 마감: Date.now() + Math.max(0, Number(시간제한ms) || 0), 원격가져오기: _원격장부읽기, 게시완료확인: Boolean(게시완료확인), 일반: !저장소 });
}

/** 게시완료확인: 방금 origin 게시가 끝난 뒤(운영 사본 갱신 · 마감안게시) 불렀다 — 작업본 장부의 내 기록도 확인으로 본다.
 *  아니면 원격(origin) 장부에서 내 기록이 보일 때만 확정한다. 일반: 공용 작업본 판 — pendingPush가 남았으면 아무것도 답하지 않는다(final2 GC4) */
async function 확정알림안(판, { env, fetchImpl, 마감, 원격가져오기, 게시완료확인 = false, 일반 = false }) {
  const 결과 = { ok: true, 확인: [] };
  const 잠금 = 잠그기(잠금경로(판.상태경로), { 기다림ms: 받기잠금ms });
  if (잠금.busy) return { ok: true, busy: true, 확인: [] };
  const ctx = { 잠금, 피드백: 피드백경로(판.상태경로), 상태경로: 판.상태경로, 마감, 상태: null };
  ctx.t = () => { const 남 = ctx.마감 - Date.now(); return 남 < 300 ? null : { timeout: Math.min(tg.JSON한도ms, 남), fetchImpl, env }; };
  try {
    ctx.상태 = 상태읽기(판.상태경로);
    const 대기 = Object.values(ctx.상태.items).filter((it) => it && it.pendingConfirm);
    if (!대기.length) return 결과;
    // origin에 아직 오르지 않은 결정을 확정했다고 답하지 않는다 — 다음 받기가 게시를 마친 뒤 답한다(final2 GC4)
    if (일반 && ctx.상태.pendingPush) { 결과.보류 = '게시 대기'; return 결과; }
    let 원격 = null;
    if (!판.격리) {
      const 시간ms = Math.min(3000, Math.max(0, 마감 - Date.now() - 1500));
      let 글 = '';
      try { 글 = 원격가져오기 ? 원격가져오기(시간ms) : 원격장부읽기(판.장부경로, 판.저장소, { 시간ms }); } catch { 글 = ''; }
      원격 = 원격사건풀기(글);
    }
    const 로컬사건 = 장부도구.읽기(판.장부경로);
    const 모음 = 장부도구.묶음들([...로컬사건, ...(원격 || [])]);
    // 내 기록의 확인은 origin 판에서 — 게시 직후 부른 때(또는 격리)만 작업본 장부도 인정한다(final2 GC4)
    const 확인모음 = 장부도구.묶음들([...(원격 || []), ...(게시완료확인 || 판.격리 ? 로컬사건 : [])]);
    for (const it of 대기) {
      if (!ctx.t()) { 결과.남김 = (결과.남김 || 0) + 1; continue; }
      const c = it.pendingConfirm;
      const m = 모음.get(it.묶음);
      const pc결정 = Boolean((it.status === 'closed' && it.닫은까닭 === 'PC에서 먼저 결정') || (m && (m.닫음 || m.고르심.some((e) => !String(e.출처id || '').startsWith('tg-')))));
      const 확인 = 확인모음.get(it.묶음);
      const 내기록 = Boolean(확인 && 확인.고르심.some((e) => e.출처id === c.출처id));
      if (pc결정) {
        // fetch~push 틈에 PC가 먼저 · 함께 결정했다 — 최종 집계(맞힘표)는 PC 결정을 답으로 쓰므로 확인 답장도 PC 쪽으로 맞춘다.
        // 보정 줄에는 원문을 싣지 않는다 — 원래 피드백 줄에 이미 있다(final2 GC3)
        피드백적기(ctx, { 묶음: it.묶음, token: it.token, 판정: '지연응답', 시도: c.판정, 출처: c.출처, 키: `${c.출처id}:late`, 보정: true });
        // closed로 보정할 때 앞 판정을 지운다 — 상태 · 기다리기가 closed와 옛 승인 · 반려를 함께 내지 않게(final2 GC10)
        it.status = 'closed'; it.closedAt = it.closedAt || new Date().toISOString(); it.닫은까닭 = 'PC에서 먼저 결정'; delete it.판정;
        ctx.잠금.지키기(); 상태쓰기(ctx.상태경로, ctx.상태);
        // 답장을 먼저 — 버튼 제거가 남은 마감을 먹기 전에. 답장이 실제로 갔을 때만 pendingConfirm을 지운다(final2 GC7 · CC1)
        const r = await 후속(ctx, (t) => tg.답장보내기(it.chat_id, c.답할곳 || it.message_id, 답글.지연, t));
        if (r && r.ok === true) {
          delete it.pendingConfirm;
          ctx.잠금.지키기(); 상태쓰기(ctx.상태경로, ctx.상태);
          await 후속(ctx, (t) => tg.버튼지우기(it.chat_id, it.message_id, t));
          결과.확인.push({ 묶음: it.묶음, 결과: '지연응답' });
        } else 결과.확인.push({ 묶음: it.묶음, 결과: '재시도', 시도: '지연응답' });
      } else if (내기록) {
        // 답장을 먼저 보내고(다시 물음이면 질문 id도 함께 저장), 답장이 실제로 갔을 때만 pendingConfirm을 지운다(final2 GC7 · CC1)
        const r = await 확인답장(ctx, it, { 판정: c.판정, 고름: c.고름, 지적: Boolean(c.지적있음 || c.지적), 답할곳: c.답할곳 });
        if (r && r.ok === true) {
          delete it.pendingConfirm;
          ctx.잠금.지키기(); 상태쓰기(ctx.상태경로, ctx.상태);
          await 후속(ctx, (t) => tg.버튼지우기(it.chat_id, it.message_id, t));
          결과.확인.push({ 묶음: it.묶음, 결과: '확정', 판정: c.판정 });
        } else 결과.확인.push({ 묶음: it.묶음, 결과: '재시도', 판정: c.판정 });
      } else if (Date.now() - Date.parse(c.만든때 || c.때 || it.decidedAt || 0) > 확인보류한도ms) {
        delete it.pendingConfirm;
        ctx.잠금.지키기(); 상태쓰기(ctx.상태경로, ctx.상태);
        결과.확인.push({ 묶음: it.묶음, 결과: '접음' });
      } else {
        결과.확인.push({ 묶음: it.묶음, 결과: '대기' });   // 아직 장부에서 내 기록이 안 보인다 — 다음 회차에 다시 본다
      }
    }
  } catch (e) {
    결과.ok = false;
    if (e instanceof 잠금잃음) 결과.lockLost = true;
    결과.error = tg.가림(e?.message || e);
  } finally { 잠금.풀기(); }
  return 결과;
}

const 꺼짐응답 = '지금은 이 승인 기능이 꺼져 있어요.';

async function 콜백처리(ctx, u) {
  const cq = u.callback_query;
  const 키 = `cb:${cq.id}`;
  const msg = cq.message;
  if (!msg || !허용인가(ctx.cfg, msg.chat, cq.from)) return { 무시: '허용 밖' };
  // 텔레그램 액션 버튼은 공용 액션 버스로 넘긴다(CA8) — 보류를 돌려주면 아래 받기안이 이 건부터 update_id를 전진하지 않는다
  if (액션.콜백식.test(String(cq.data || ''))) {
    if (!ctx.액션.사용) {
      // 꺼진 쪽 버튼에도 응답해 텔레그램 로딩 표시가 멈추게 한다(CA1)
      await 후속(ctx, (t) => tg.콜백응답(cq.id, 꺼짐응답, t));
      return { 무시: '액션 승인 꺼짐' };
    }
    let r;
    try {
      r = await 액션.콜백수신(u, ctx.cfg, { t: ctx.t, fetchImpl: ctx.액션.fetchImpl, env: ctx.env, 상태파일: ctx.액션.상태파일, 마감: ctx.마감 });
    } catch (e) {
      // 격리 위반(코드 2)만 코드 2로 올린다. 파일 I/O · 깨진 JSON · 스키마 · 잠금 같은 일반 예외는 일시 오류(코드 1)로 보류한다(CA1)
      r = { 보류: '액션 수신 오류', 코드: e?.코드 === 2 ? 2 : 1, error: tg.가림(e?.message || e) };
    }
    if (r.코드 === 2) {
      // 격리 규칙 위반 — 이 update_id부터 전진하지 않고(보류) 받기 전체를 코드 2로 돌려준다(GA2 · CA2)
      ctx.액션오류 = r.error;
      return { 보류: '액션 격리 규칙' };
    }
    if (r.코드 === 1) {
      // 일시 오류 — 이 update_id부터 전진하지 않고 다음 회차에 다시 받는다. 받기는 코드 1(ok: false)로 알린다
      ctx.액션일시오류 = r.error;
      return { 보류: '액션 수신 일시 오류' };
    }
    const { 코드: _코드, error: _오류, ...남김 } = r;
    return 남김;
  }
  if (!ctx.시안켬) {
    await 후속(ctx, (t) => tg.콜백응답(cq.id, 꺼짐응답, t));
    return { 무시: '시안 승인 꺼짐' };
  }
  const m = /^ap:([0-9a-f]{10}):(ok|no|c:([0-3]))$/.exec(String(cq.data || ''));
  if (!m) return { 무시: '모르는 버튼' };
  const it = ctx.상태.items[m[1]];
  // 보내기가 발송을 마치고 message_id를 적기 전(몇십 ms)의 클릭 — 이 건부터 수신 위치를 전진하지 않고 다음 회차로 미룬다(GA7)
  if (it && it.status === 'sending') return { 보류: '발송 확정 전' };
  if (!it || it.chat_id !== String(msg.chat.id) || it.message_id !== Number(msg.message_id)) return { 무시: '등록 안 된 메시지' };
  if (ctx.상태.processedKeys.includes(키)) return { 키, 무시: '처리함' };
  if (it.status !== 'pending') {
    await 후속(ctx, (t) => tg.콜백응답(cq.id, it.status === 'superseded' ? '더 새 시안이 있어요' : '이미 기록된 시안이에요', t));
    return { 키, 묶음: it.묶음, 무시: `이미 ${it.status}` };
  }
  let 고름; let 말씀; let 판정;
  if (m[2] === 'ok') {
    if (it.후보.length !== 1) { await 후속(ctx, (t) => tg.콜백응답(cq.id, '후보 버튼을 눌러 주세요', t)); return { 키, 무시: '후보 여럿' }; }
    고름 = [it.후보[0]]; 말씀 = 공식문구.버튼좋아; 판정 = '승인';
  } else if (m[2] === 'no') {
    고름 = []; 말씀 = 공식문구.버튼다시; 판정 = '반려';
  } else {
    const 이름 = it.후보[Number(m[3])];
    if (이름 === undefined) return { 키, 무시: '없는 후보' };
    고름 = [이름]; 말씀 = it.후보.length === 1 ? 공식문구.버튼좋아 : 공식문구.버튼후보(이름); 판정 = '승인';
  }
  const r = await 결정적기(ctx, it, { 고름, 말씀, 판정, 출처: '버튼', 출처id: `tg-cb:${해시(키)}`, cbId: cq.id });
  return { 키, 묶음: it.묶음, ...r };
}

/**
 * 등록되지 않은 message_id에 단 봇 메시지 답장이 아직 확정 전인 sending 시안에 대한 답장일 수 있는가(GA3).
 * 같은 채팅의 sending만 보고, 답장 대상의 date가 그 예약 시작(초 단위, 2초 여유)보다 이르면 그 시안일 수 없다.
 * 기존 알림에 단 답장은 date로 걸러 보류하지 않아 뒤의 유효한 결정이 다음 회차로 밀리지 않는다(message_id 크기 비교는 out-of-order 도착을 놓쳐 쓰지 않는다).
 */
function 발송확정전답장(상태, msg) {
  const 대상 = msg.reply_to_message || {};
  if (대상.from?.is_bot !== true) return false;
  const 채팅 = String(msg.chat.id);
  const 대상때 = Number.isFinite(Number(대상.date)) && Number(대상.date) > 0 ? Number(대상.date) * 1000 : null;
  const 항목들 = Object.values(상태.items || {}).filter(Boolean);
  return 항목들.some((x) => {
    if (x.status !== 'sending' || (x.chat_id && x.chat_id !== 채팅)) return false;
    const 시작 = Date.parse(x.sentAt || '');
    // message_id 크기로는 견주지 않는다 — 먼저 예약한 발송이 더 늦게 도착하면(out-of-order) 큰 id가 아직 sending일 수 있다(final2 GC9).
    // 이미 등록된 메시지는 항목찾기가 먼저 거르고, 옛 봇 알림은 아래 date와 chat_id로 거른다
    if (대상때 !== null && Number.isFinite(시작) && 대상때 < Math.floor(시작 / 1000) * 1000 - 2000) return false;
    return true;
  });
}

/** 허용한 개인 대화의 게시물 링크를 공유한 게시물 접수로 넘긴다(12-18) → 처리 한 건 | null(링크 없음 — 일반 대화)
 *  state.json에는 메시지 키와 일시 오류 횟수만 남기고 링크 · 글은 남기지 않는다. 결과에는 건수만 싣는다 */
async function 링크메시지처리(ctx, msg) {
  const 뽑음 = 링크접수.링크뽑기(msg);
  if (!뽑음) return null;
  const 키 = `link:${msg.chat.id}:${msg.message_id}:${msg.date}`;
  if (ctx.상태.processedKeys.includes(키)) return { 키, 무시: '처리함' };
  const 셈 = { 넣음: 0, 이미: 0, 거절: 0, 실패: 0, 못받는: 뽑음.못받는.length, 넘침: 뽑음.넘침 };
  if (뽑음.받는.length) {
    const 접수 = typeof ctx.링크.접수 === 'function' ? ctx.링크.접수 : 링크접수.작업실접수;
    // 답장 · 상태 저장 몫(2초)을 남기고 접수한다
    let r;
    try { r = await 접수(뽑음.받는, 뽑음.메모, { 마감: ctx.마감 - 2000 }); } catch (e) { r = { ok: false, 결과: [], 일시오류: tg.가림(e?.message || e) }; }
    const 결과들 = Array.isArray(r?.결과) ? r.결과 : [];
    for (const x of 결과들) if (['넣음', '이미', '거절'].includes(x?.판정)) 셈[x.판정]++;
    if (!r?.ok) {
      const 링크오류 = tg.가림(r?.일시오류 || '접수 결과 없음').slice(0, 160);
      // 시간 부족(시도 못 함)은 횟수에 넣지 않고 다음 받기로 미룬다
      if (r?.안셈 && !r?.막힘) return { 보류: '링크 접수 시간 부족', 링크오류 };
      const 지금 = Date.now();
      const 앞 = ctx.상태.linkRetry?.[키];
      const 이번 = { n: (앞?.n || 0) + 1, first: 앞?.first || 지금 };
      // 일시 오류는 세 번 넘게, 첫 실패에서 40분이 지날 때까지(운영 30분 회차로 두세 번) 다시 받는다.
      // 기다리기의 15초 받기가 횟수만 빨리 채우지 않게 시간도 함께 본다. 막힘(자격 · 권한 · 로그인 거절)은 바로 포기한다
      if (!r?.막힘 && (이번.n < 링크재시도최대 || 지금 - 이번.first < 링크재시도최소ms)) {
        // 수신 위치를 옮기지 않고 다음 회차에 다시 받는다 — 이미 들어간 링크는 그때 「이미 있음」으로 돌아온다
        ctx.상태.linkRetry = { ...(ctx.상태.linkRetry || {}), [키]: 이번 };
        ctx.잠금.지키기();
        상태쓰기(ctx.상태경로, ctx.상태);
        return { 보류: '링크 접수 일시 오류', 링크오류 };
      }
      셈.실패 = Math.max(0, 뽑음.받는.length - 셈.넣음 - 셈.이미 - 셈.거절);
      ctx.링크오류 = 링크오류;
    }
  }
  if (ctx.상태.linkRetry && ctx.상태.linkRetry[키]) {
    const { [키]: _뺌, ...나머지 } = ctx.상태.linkRetry;
    if (Object.keys(나머지).length) ctx.상태.linkRetry = 나머지; else delete ctx.상태.linkRetry;
  }
  const 글 = 링크접수.답장글(셈);
  if (글) await 후속(ctx, (t) => tg.답장보내기(msg.chat.id, msg.message_id, 글, t));
  return { 키, 링크접수: { 넣음: 셈.넣음, 이미: 셈.이미, 거절: 셈.거절, 실패: 셈.실패, 못받는: 셈.못받는, 넘침: 셈.넘침 } };
}

async function 메시지처리(ctx, u) {
  const msg = u.message;
  if (msg && !msg.reply_to_message && ctx.링크?.사용 && 허용인가(ctx.cfg, msg.chat, msg.from)) {
    // 시안 답장이 아닌 대화에서는 게시물 링크만 본다(12-18) — 링크가 없으면 아래처럼 읽지도 저장하지도 않는다
    const r = await 링크메시지처리(ctx, msg);
    if (r) return r;
  }
  // 시안 메시지에 대한 답장이 아니면 본문을 읽지 않는다(일반 대화 비수집)
  if (!msg || !msg.reply_to_message) return { 무시: '일반 대화' };
  if (!ctx.시안켬) return { 무시: '시안 승인 꺼짐' };
  if (!허용인가(ctx.cfg, msg.chat, msg.from)) return { 무시: '허용 밖' };
  const it = 항목찾기(ctx.상태, msg.chat.id, msg.reply_to_message.message_id);
  if (!it) {
    // 봇이 보낸 메시지에 단 답장인데 아직 message_id를 적지 못한 발송(sending)이 있다 — 보내기가 확정하기 전의 답장일 수 있어
    // 수신 위치를 전진하지 않고 다음 회차로 미룬다(GC7)
    if (발송확정전답장(ctx.상태, msg)) return { 보류: '발송 확정 전 답장' };
    // 시안이 아닌 메시지(봇의 「넣었어요」 답 따위)에 이어 답장으로 보낸 게시물 링크도 받는다(12-18)
    if (ctx.링크?.사용) {
      const r = await 링크메시지처리(ctx, msg);
      if (r) return r;
    }
    return { 무시: '등록 안 된 메시지' };
  }
  const 키 = `msg:${msg.chat.id}:${msg.message_id}:${msg.date}`;
  if (ctx.상태.processedKeys.includes(키)) return { 키, 무시: '처리함' };
  const 원문 = typeof msg.text === 'string' ? msg.text : typeof msg.caption === 'string' ? msg.caption : '';
  if (!원문.trim()) return { 키, 무시: '글 없음' };
  const 출처id = `tg-msg:${해시(키)}`;
  if (it.status === 'pending') {
    const 판 = 단독판정(원문, it.후보.length);
    if (판) {
      const r = await 결정적기(ctx, it, {
        고름: 판.판정 === '승인' ? [it.후보[0]] : [], 말씀: 판.판정 === '승인' ? 공식문구.답장좋아 : 공식문구.답장다시,
        판정: 판.판정, 출처: '답장', 출처id, 지적: 판.지적 || '', 글: 원문, 답할곳: msg.message_id,
      });
      return { 키, 묶음: it.묶음, ...r };
    }
    피드백적기(ctx, { 묶음: it.묶음, token: it.token, 판정: '메모', 출처: '답장', 키: 출처id, 글: 가리기(원문), ...(만족후보인가(원문) ? { 만족후보: true } : {}) });
    await 후속(ctx, (t) => tg.답장보내기(it.chat_id, msg.message_id, 답글.메모, t));
    return { 키, 묶음: it.묶음, 판정: '메모' };
  }
  const 판정 = it.status === 'rejected' ? '지적' : '메모';
  // 앞 회차가 이 답장을 이미 적었으면(끊긴 뒤 다시 받음) 답장을 또 보내지 않는다
  if (!피드백적기(ctx, { 묶음: it.묶음, token: it.token, 판정, 출처: '후속답장', 키: 출처id, 글: 가리기(원문), ...(만족후보인가(원문) ? { 만족후보: true } : {}) })) return { 키, 묶음: it.묶음, 무시: '이미 적음' };
  await 후속(ctx, (t) => tg.답장보내기(it.chat_id, msg.message_id, 판정 === '지적' ? 답글.지적 : 답글.후속메모, t));
  return { 키, 묶음: it.묶음, 판정 };
}

async function 받기안(ctx, 결과) {
  const 지금 = Date.now();
  const s = ctx.상태;
  const 이어감 = s.last_update_id !== null && s.last_update_at && 지금 - Date.parse(s.last_update_at) < 오프셋공백ms;
  const offset = 이어감 ? s.last_update_id + 1 : undefined;
  결과.offset = offset ?? null;
  const 남은 = ctx.마감 - Date.now();
  // 기다리기의 마지막 확인은 1초만 받는다 — 그 안에서도 한 번은 받아 보게 문턱을 낮게 둔다(후속 호출은 마감이 지나면 스스로 건너뛴다)
  if (남은 < 700) return Object.assign(결과, { ok: false, error: '하드 마감 — 시간이 없다' });
  const r = await tg.업데이트받기({ offset, requestTimeout: Math.min(tg.JSON한도ms, 남은 - 300), fetchImpl: ctx.fetchImpl, env: ctx.env });
  // 낡은 sending 정리는 getUpdates가 409(다른 수신 · 웹훅 충돌)가 아닐 때만 저장한다 — 409면 상태 파일을 건드리지 않는다(final2 GC12)
  if (ctx.정리저장 && r.code !== 'CONFLICT_OTHER_POLLER_OR_WEBHOOK' && r.status !== 409) { ctx.정리저장 = false; ctx.잠금.지키기(); 상태쓰기(ctx.상태경로, s); }
  if (!r.ok) return Object.assign(결과, { ok: false, ...(r.code ? { code: r.code } : {}), ...(r.status ? { status: r.status } : {}), error: r.error });
  const 업데이트들 = [...r.updates].filter((x) => Number.isInteger(x?.update_id)).sort((a, b) => a.update_id - b.update_id);
  if (!업데이트들.length) {
    if (offset === undefined && s.last_update_id !== null) { s.last_update_id = null; ctx.잠금.지키기(); 상태쓰기(ctx.상태경로, s); }
    return 결과;
  }
  for (let i = 0; i < 업데이트들.length; i++) {
    const u = 업데이트들[i];
    // 새 건은 1초 넘게 남았을 때만 시작한다 — 원격 대조 · 장부 잠금 · 상태 저장이 마감을 넘기지 않게(GA3)
    if (ctx.마감 - Date.now() < 1000) { 결과.남김 = 업데이트들.length - i; break; }
    if (ctx.훅 && ctx.훅.처리전) await ctx.훅.처리전(u);
    let 한건;
    if (u.callback_query) 한건 = await 콜백처리(ctx, u);
    else if (u.message) 한건 = await 메시지처리(ctx, u);
    else 한건 = { 무시: '다른 종류' };
    // sending 예약의 클릭 — 이 건과 뒤 건의 update_id를 전진하지 않고 멈춘다(다음 회차에 pending으로 확정된 뒤 다시 받는다)
    if (한건.보류) { 결과.보류 = 업데이트들.length - i; if (한건.링크오류) 결과.링크오류 = 한건.링크오류; break; }
    // 한 건의 기록이 끝났다 — 이 건의 update_id까지만 전진하고 원자적으로 저장한다
    키넣기(s, 한건.키);
    s.last_update_id = u.update_id;
    s.last_update_at = new Date().toISOString();
    ctx.잠금.지키기();
    상태쓰기(ctx.상태경로, s);
    const { 키: _키, ...요약 } = 한건;
    결과.처리.push({ update_id: u.update_id, ...요약 });
  }
  return 결과;
}

/** 정본 장부가 든 저장소에서 best-effort로 origin을 받고(3초) origin/master의 고르심기록.jsonl을 읽는다. 못 읽으면 ''.
 *  받은 판은 이 도구 전용 참조(refs/synk/preview-approval/master)에 둔다 — 같은 작업본에서 다른 세션이 무엇을 fetch해도
 *  FETCH_HEAD처럼 덮어쓰이지 않게(GA5).
 *  폴백안함: true(게시 확정용, PC R3 GA10)면 이번 호출만의 임시 참조(refs/synk/preview-check-<pid>-<난수>)로 받고, fetch가 실제로
 *  성공(종료 0)했을 때만 그 참조의 SHA로 읽은 뒤 finally에서 임시 참조를 지운다. fetch가 실패하면 로컬 추적 판(refs/remotes/origin/master)으로
 *  넘어가지 않고 null을 돌려준다 — 오래된 로컬 판으로 「원격에 올랐다」고 판정하지 않게 */
const 전용참조 = 'refs/synk/preview-approval/master';
function 원격장부읽기(장부경로, 저장소, { 시간ms = 3000, spawn = spawnSync, 폴백안함 = false } = {}) {
  const 곳 = 저장소 || path.resolve(장부경로, '..', '..', '..');
  if (!같은경로(path.join(곳, 정본상대), 장부경로) || !fs.existsSync(path.join(곳, '.git'))) return 폴백안함 ? null : '';
  // 시간ms 전체를 fetch와 show가 나눠 쓴다 — fetch는 show 몫(300ms)을 남기고, 남는 시간이 없으면 건너뛴다(GA3)
  const 끝 = Date.now() + Math.max(0, Number(시간ms) || 0);
  const 깃 = (ms, ...a) => spawn('git', ['-C', 곳, ...a], { encoding: 'utf8', windowsHide: true, timeout: ms, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
  const fetch몫 = 끝 - Date.now() - 300;
  if (폴백안함) {
    const 참조 = `refs/synk/preview-check-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    try {
      if (fetch몫 < 200) return null;
      let f;
      try { f = 깃(fetch몫, 'fetch', '-q', '--no-tags', '--refmap=', 'origin', `+refs/heads/master:${참조}`); } catch { return null; }
      if (!f || f.status !== 0) return null;
      const v = 깃(Math.max(50, 끝 - Date.now()), 'rev-parse', '--verify', '-q', `${참조}^{commit}`);
      const sha = String(v?.stdout || '').trim();
      if (!v || v.status !== 0 || !/^[0-9a-f]{40,64}$/i.test(sha)) return null;
      const show몫 = 끝 - Date.now();
      if (show몫 < 50) return null;
      const r = 깃(show몫, 'show', `${sha}:${정본상대}`);
      return r && r.status === 0 ? String(r.stdout || '') : null;
    } catch { return null; } finally {
      try { 깃(2000, 'update-ref', '-d', 참조); } catch { /* 남은 임시 참조는 해롭지 않다 */ }
    }
  }
  // 추적 가지는 건드리지 않고(--refmap=) 전용 참조로 최신 origin/master를 받는다 — 운영 사본 갱신의 따라가기 판단을 흔들지 않게(GC4 · GA5)
  let 받음 = false;
  if (fetch몫 >= 200) {
    try { const f = 깃(fetch몫, 'fetch', '-q', '--no-tags', '--refmap=', 'origin', `+refs/heads/master:${전용참조}`); 받음 = Boolean(f && f.status === 0); } catch { /* 못 받아도 가진 추적 판으로 본다 */ }
  }
  for (const 판 of 받음 ? [전용참조, 'refs/remotes/origin/master'] : ['refs/remotes/origin/master']) {
    const show몫 = 끝 - Date.now();
    if (show몫 < 50) return '';
    const r = 깃(show몫, 'show', `${판}:${정본상대}`);
    if (r && r.status === 0) return String(r.stdout || '');
  }
  return '';
}

/** origin 판 장부 글 → 사건 목록(깨진 줄은 건너뛴다). 글이 없으면 null */
function 원격사건풀기(글) {
  if (typeof 글 !== 'string' || !글.trim()) return null;
  return 글.split(/\r?\n/).map((l) => { if (!l.trim()) return null; try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
}

async function 받기(opts = {}) {
  let env = opts.env || process.env;
  const 시안 = 시안켬(env);
  const 둘다꺼짐 = !시안 && 액션.꺼짐인가(env);
  let 판 = opts._판;
  if (!판) {
    const 공용정본 = !opts.장부 && !opts._기본장부 ? 받기정본() : null;
    판 = 격리판정({ 장부: opts.장부, env, 기본장부: opts._기본장부 || 공용정본?.장부, 기본상태: opts._기본상태 });
    if (판.ok && 공용정본 && !판.격리) 판.저장소 = 공용정본.저장소;
  }
  const 액션명시 = Boolean(env.SYNK_TELEGRAM_ACTIONS_STATE || opts.액션상태파일);
  // 시안 · 액션이 모두 꺼졌으면 getUpdates를 건너뛴다(CA8) — 단 판정 실패와 「별도 액션 state + 운영 기본 시안 state」 설정 불일치는
  // 건너뛰기보다 먼저 종료 2로 알린다(GA2). 둘 다 꺼진 판은 판정이 실패해도 아무것도 읽거나 쓰지 않으므로, 액션을 명시하지 않았으면 예전처럼 건너뛴다
  if (둘다꺼짐 && !액션명시) return { ok: true, skipped: true, 이유: 'SYNK_PREVIEW_APPROVAL_ENABLED=off' };
  if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  // 시험 자리(NODE_TEST_CONTEXT)에서 실제 운영 기본 시안 state(모듈 로드 때 LOCALAPPDATA · 사용자 기본 폴더)로 받으면 fetchImpl을 주입했어도
  // 거절한다(v6 GA1) — 가짜 업데이트로 운영 state.json의 last_update_id를 옮기지 않게. _기본상태로 임시 폴더를 운영 흉내로 준 시험은 실제 운영 경로가 아니므로 그대로 돈다
  if (시험자리인가(env) && !판.격리 && 로드때운영상태경로들().some((p) => 같은실경로(판.상태경로, p))) {
    return { ok: false, 코드: 2, error: '격리 규칙: 시험 자리에서는 실제 운영 시안 승인 state로 받지 않는다 — SYNK_PREVIEW_APPROVAL_STATE와 --장부를 별도 경로로 준다' };
  }
  // _기본상태 · _기본장부 주입으로 일반 모드를 흉내 내는 시험이 액션 state를 명시하지 않았으면 액션을 다루지 않는다(CA4) —
  // 개발 PC의 실제 기본 액션 state.json을 읽거나 쓰지 않게
  const 모의 = Boolean(opts._기본상태 || opts._기본장부);
  const 액션사용 = 액션사용인가({ env, 격리: 판.격리, 액션상태파일: opts.액션상태파일 }) && !(모의 && !액션명시);
  // 별도(시험) 액션 state만 주고 시안 state는 운영 기본이면 거절한다(GA1 · GA2) — 시험 액션을 받으며 운영 시안 state.json의 last_update_id를
  // 전진시켜 운영 getUpdates 위치를 옮기지 않게. 시안 켜짐 · 꺼짐, 액션 켜짐 · 꺼짐(SYNK_TELEGRAM_ACTIONS_ENABLED=off),
  // 일반 CLI · 시험 자리, 두 스위치가 모두 꺼진 판까지 언제나 본다(GA2)
  if (액션명시 && !판.격리) {
    let 액션판;
    try { 액션판 = 액션.격리판정({ env, 상태파일: opts.액션상태파일 }); } catch (e) { 액션판 = { ok: false, 코드: 2, error: tg.가림(e?.message || e) }; }
    if (!액션판.ok) return { ok: false, 코드: 2, error: 액션판.error };
    if (액션판.격리) {
      return { ok: false, 코드: 2, error: '격리 규칙: 별도 텔레그램 액션 state만 주고 시안 승인 state는 운영 기본이다 — 운영 시안 state의 수신 위치를 옮기지 않게 SYNK_PREVIEW_APPROVAL_STATE와 --장부도 별도 경로로 준다' };
    }
  }
  if (둘다꺼짐) return { ok: true, skipped: true, 이유: 'SYNK_PREVIEW_APPROVAL_ENABLED=off' };
  // 시안이 꺼졌고 이 수신이 액션도 다루지 않으면(격리 시안 시험이 액션 state를 주지 않음) 예전처럼 건너뛴다
  if (!시안 && !액션사용) return { ok: true, skipped: true, 이유: 'SYNK_PREVIEW_APPROVAL_ENABLED=off' };
  env = 시험토큰환경(env, { 격리: 판.격리 });   // 격리 · 시험이면 시험 전용 봇으로 받는다(v5 GB1)
  const 망 = 격리망검사(판, env, opts.fetchImpl);
  if (망) return 망;
  // 시안이 꺼진 수신은 깨진 시안 state.json 때문에 액션 수신이 멈추지 않게 한다(GA3) — 깨진 파일은 옆에 보존하고 기본값(last_update_id 없음)으로 잇는다
  // 잠금 전 사전 읽기와 잠금 안 다시 읽기가 서로 다른 깨진 원문을 보면 둘 다 보존한다(GA1) — 이름이 내용 해시라 같은 원문은 한 파일이다.
  // 보존한 경로는 받기 결과(깨진시안보존 · 깨진시안보존들)로 돌려 호출자가 알게 한다(CA1)
  const 깨진시안보존들 = [];
  const 시안상태읽기 = () => {
    try { return 상태읽기(판.상태경로); } catch (e) {
      if (시안 || !깨진상태인가(e)) throw e;   // EBUSY · EPERM · EACCES 같은 I/O 오류는 깨짐이 아니다 — 그대로 오류로 멈춘다(Fable #5)
      // 파싱에 실패한 바로 그 바이트만 보존한다 — 그 사이 정상본으로 복원됐으면 복원본을 읽어 쓴다(v6 GA2)
      const { 상태, 보존 } = 깨진상태다루기(판.상태경로, e);
      if (보존 && !깨진시안보존들.includes(보존)) 깨진시안보존들.push(보존);
      return 상태;
    }
  };
  const 보존붙이기 = (r) => {
    if (깨진시안보존들.length) { r.깨진시안보존 = 깨진시안보존들[깨진시안보존들.length - 1]; r.깨진시안보존들 = [...깨진시안보존들]; }
    return r;
  };
  // 게시물 링크 접수(12-18) — 운영 기본 state이거나 시험이 접수 함수를 주입했을 때만
  const 링크사용 = 링크사용인가({ env, 상태파일: 판.상태경로, 주입: typeof opts.링크접수 === 'function' });
  if (opts.예약) {
    let s;
    try { s = 시안상태읽기(); } catch (e) { return { ok: false, error: `state.json을 읽지 못했다: ${e.message}` }; }
    const 시안대기 = 시안 && 대기상태인가(s);
    if (!시안대기 && !링크사용 && !(액션사용 && 액션대기있음({ env, 상태파일: opts.액션상태파일 }))) return 보존붙이기({ ok: true, skipped: true, 이유: '대기 없음' });
  }
  const cfg = tg.설정읽기(env);
  if (!cfg.token) return 보존붙이기({ ok: false, error: 'TELEGRAM_BOT_TOKEN이 없다' });
  const 시작 = Date.now();
  const 한도 = Number(opts.한도ms) > 0 ? Number(opts.한도ms) : opts.예약 ? 예약한도ms : 받기한도ms;
  const 게시 = 게시준비(판, opts);
  // 받기는 기다리지 않는다 — 다른 수신 · 보내기가 OS 잠금을 쥐고 있으면 곧바로 건너뛴다(GA10)
  const 잠금 = 잠그기(잠금경로(판.상태경로), { 기다림ms: 받기잠금ms });
  if (잠금.busy) return 보존붙이기({ ok: true, busy: true, reason: '다른 수신이 실행 중' });
  const fetchImpl = opts.fetchImpl || fetch;
  const ctx = {
    env, cfg, fetchImpl, 잠금, 게시, 장부: 판.장부경로, 상태경로: 판.상태경로, 피드백: 피드백경로(판.상태경로),
    마감: 시작 + 한도, 장부씀: false, 훅: opts.훅, 상태: null, 시안켬: 시안,
    // act: 버튼 — 주입한 fetchImpl만 넘긴다(전역 fetch면 액션 쪽 격리망검사가 시험 자리의 운영 봇 토큰을 다시 막는다)
    액션: { 사용: 액션사용, 상태파일: opts.액션상태파일, fetchImpl: opts.fetchImpl },
    // 게시물 링크 → 공유한 게시물 접수(12-18). 접수는 시험 주입이 없으면 작업실 자동화 계정의 새 세션으로 부른다
    링크: { 사용: 링크사용, 접수: opts.링크접수 },
    // 원격장부글을 받았거나 격리면 고정, 정본(비격리)인데 못 받았으면 결정 건마다 기록 직전에 origin/master를 새로 읽는다(GA12)
    원격고정: typeof opts.원격장부글 === 'string' || Boolean(판.격리),
    원격사건: typeof opts.원격장부글 === 'string' ? 원격사건풀기(opts.원격장부글) : null,
    원격가져오기: opts._원격장부읽기 || ((시간ms) => 원격장부읽기(판.장부경로, 판.저장소, { 시간ms })),
  };
  // 부를 때마다 남은 마감을 다시 잰다 — 마감이 300ms도 안 남았으면 null(후속 호출을 건너뛴다)
  ctx.t = () => { const 남 = ctx.마감 - Date.now(); return 남 < 300 ? null : { timeout: Math.min(tg.JSON한도ms, 남), fetchImpl, env }; };
  const 결과 = { ok: true, 격리: 판.격리, 게시방식: 게시.종류, 처리: [] };
  let 밀린게시 = false; let 게시세대 = 0; let 확인대기 = false;
  try {
    ctx.상태 = 시안상태읽기();
    ctx.정리저장 = 낡은발송정리(ctx.상태) > 0;
    await 받기안(ctx, 결과);
    if (ctx.링크오류 && !결과.링크오류) 결과.링크오류 = ctx.링크오류;
  } catch (e) {
    결과.ok = false;
    if (e instanceof 잠금잃음) 결과.lockLost = true;
    결과.error = tg.가림(e?.message || e);
  } finally {
    if (ctx.액션오류) {
      결과.액션오류 = ctx.액션오류;
      결과.ok = false; 결과.코드 = 2; 결과.error = 결과.error || ctx.액션오류;
    } else if (ctx.액션일시오류) {
      결과.액션오류 = ctx.액션일시오류;
      결과.ok = false; 결과.코드 = 1; 결과.error = 결과.error || ctx.액션일시오류;
    }
    if (ctx.상태 && 게시.종류 === '일반' && 시안) {
      // 공용 작업본에 쓴 결정은 잠금을 풀기 전에 「못 올림」으로 표시한다 — 게시가 시간부족 · 시간초과 · 실패여도
      // 다음 받기가 새 결정 없이도 다시 올린다(GA1). 세대는 이 표시 뒤에 들어온 결정과 가리는 데 쓴다
      // 결정적기가 이미 표시해 offset과 함께 저장했으면 다시 올리지 않는다(final2 GC4) — 그 밖의 장부 쓰기만 여기서 표시한다
      if (ctx.장부씀 && !ctx.못올림표시함) {
        ctx.상태.pendingPush = true;
        ctx.상태.pushGen = (Number(ctx.상태.pushGen) || 0) + 1;
        try { ctx.잠금.지키기(); 상태쓰기(판.상태경로, ctx.상태); } catch (e) { 결과.ok = false; 결과.error = 결과.error || tg.가림(e?.message || e); }
      }
      밀린게시 = Boolean(ctx.상태.pendingPush);
      게시세대 = Number(ctx.상태.pushGen) || 0;
      확인대기 = Object.values(ctx.상태.items).some((it) => it && it.pendingConfirm);
    }
    잠금.풀기();
  }
  // git 게시는 잠금 밖에서만 — 운영 사본은 이미 남은장부에 등록했고 운영 사본 갱신이 올린 뒤 확정알림을 부른다.
  // 공용 작업본은 받기 마감 안에서만 게시를 기다리고(GC8 · CC4 · GA14), origin에 오른 직후에만 확인 답장을 보낸다(GA9)
  if (게시.종류 === '일반' && (밀린게시 || 확인대기)) {
    let 반영됨 = !밀린게시;
    if (밀린게시) {
      결과.게시 = await 마감안게시(게시, ctx.마감, { 상태경로: 판.상태경로, 세대: 게시세대 });
      반영됨 = 게시반영됨(결과.게시);
      if (반영됨) {
        try { 게시완료표시(판.상태경로, 게시세대); } catch { /* 다음 받기가 올릴 것 없음으로 닫는다 */ }
        // 방금 올린 장부가 origin 판이다 — 그 장부에 행이 보이는 워크스페이스 결정을 closed로 올린다(PC GA5)
        try {
          const 글 = fs.existsSync(판.장부경로) ? fs.readFileSync(판.장부경로, 'utf8') : '';
          결과.워크스페이스확정 = 워크스페이스게시확정({ env, 상태파일: 판.상태경로, 원격장부글: 글 });
        } catch { /* 운영 사본 갱신 · 다음 받기가 다시 본다 */ }
      }
    }
    if (반영됨 && (확인대기 || ctx.장부씀)) {
      // 방금 게시가 origin에 반영됐거나(올림 · 올릴 것 없음) 밀린 게시가 없다 — 작업본 장부를 origin과 같은 판으로 본다(final2 GC4)
      결과.확정 = await 확정알림안(판, { env, fetchImpl, 마감: ctx.마감, 원격가져오기: opts._원격장부읽기, 게시완료확인: Boolean(밀린게시 && 반영됨), 일반: true });
    }
  }
  // 밀린 게시가 없어도 원격 확인만 남은 워크스페이스 결정(remotePublished: false)이 있으면 이번 회차에 다시 확인한다(PC R3 GA6) —
  // 게시는 됐는데 그때 원격을 못 읽은 항목이 「처리 중」에 영영 머물지 않게. 격리 판은 결정 즉시 닫히므로 해당이 없다
  if (!판.격리 && 시안 && !결과.워크스페이스확정) {
    try {
      const 남은확인 = Object.values(상태읽기(판.상태경로).items || {}).some((it) => it && it.decidedSource === 'workspace' && it.remotePublished === false && it.decisionId);
      const 시간 = Math.min(3000, ctx.마감 - Date.now());
      if (남은확인 && 시간 >= 300) {
        결과.워크스페이스확정 = 워크스페이스게시확정({ env, 상태파일: 판.상태경로, ...(판.저장소 ? { 저장소: 판.저장소 } : {}),
          ...(opts._원격장부읽기 ? { _원격장부읽기: opts._원격장부읽기 } : {}), 시간ms: 시간 });
      }
    } catch { /* 다음 회차가 다시 본다 */ }
  }
  return 보존붙이기(결과);
}

const 게시반영됨 = (r) => Boolean(r && (r.결과 === '올림' || r.결과 === '올릴 것 없음'));

const 게시최소ms = 3000;

/** 남은 마감이 3초 미만이면 게시를 시작하지 않고(pendingPush가 남아 다음 받기가 올린다), 시작했으면 정확히 남은 시간만 기다린다.
 *  기본 일반 게시는 자식 프로세스라 부모 이벤트 루프가 막히지 않는다(GA14). 마감을 넘기면 자식을 죽이지 않고 떼어 내어
 *  뒤에서 끝내게 한다 — .git/index.lock을 남기지 않게. 더: { 상태경로, 세대 }(자식이 성공하면 pendingPush를 닫는 데 쓴다) */
async function 마감안게시(게시, 끝, 더 = {}) {
  const 남은게시 = 끝 - Date.now();
  if (남은게시 < 게시최소ms) return { 결과: '시간부족', 이유: '남은 마감 안에서 게시를 시작할 수 없다 — 다음 받기가 다시 올린다' };
  let 타이머;
  const 늦음 = new Promise((res) => {
    타이머 = setTimeout(() => res({ 결과: '시간초과', 이유: `게시가 남은 마감(${Math.round(남은게시 / 1000)}초) 안에 끝나지 않았다 — 뒤에서 끝나거나 다음 받기가 다시 올린다` }), 남은게시);
  });
  let 진행 = null;
  try {
    const 완료 = Promise.resolve().then(() => { 진행 = 게시.올리기('chore(장부): 고르심 기록 — 텔레그램 시안 승인', 더); return 진행; })
      .catch((e) => ({ 결과: '실패', 이유: String(e?.message || e).slice(0, 200) }));
    const r = await Promise.race([완료, 늦음]);
    if (r && r.결과 === '시간초과' && 진행 && typeof 진행.놓기 === 'function') 진행.놓기();
    return r;
  } finally { clearTimeout(타이머); }
}

/**
 * 예약 「SYNK 운영 사본 갱신」(tools/운영사본.js 갱신, 부른곳 없는 회차)이 부른다.
 * 저장소를 주면 그 저장소의 정본 장부(docs/_ops/고르심기록.jsonl)에 쓰고, 쓰기 전 · 후 운영사본.남은장부적기(운영상태폴더)에 등록한 뒤 바로 돌아온다.
 * git 게시는 하지 않는다 — 부른 갱신이 같은 회차에 남은장부를 올린다. 저장소가 없으면 CLI 「예약받기」와 같다.
 */
async function 예약받기({ 시간제한ms = 예약한도ms, 저장소, 운영상태폴더, 원격장부글, 원격가져오기, fetchImpl, env = process.env, 장부경로, _기본상태, 액션상태파일 } = {}) {
  // 원격가져오기(시간ms → 장부 글)를 주지 않으면 기본으로 결정 건마다 그 저장소에서 git fetch --refmap= 뒤 전용 참조 장부를 읽는다(GC4 · GA5 · GA12)
  const 공통 = { 예약: true, 한도ms: 시간제한ms, env, ...(fetchImpl ? { fetchImpl } : {}), ...(액션상태파일 ? { 액션상태파일 } : {}), ...(_기본상태 ? { _기본상태 } : {}), ...(typeof 원격장부글 === 'string' ? { 원격장부글 } : {}), ...(typeof 원격가져오기 === 'function' ? { _원격장부읽기: 원격가져오기 } : {}) };
  if (!저장소) return 받기({ ...공통, ...(장부경로 ? { 장부: 장부경로 } : {}), ...(_기본상태 ? { _기본상태 } : {}) });
  // 운영 사본 정본 장부도 격리 검사를 거친다(GB1) — 상태가 저장소 안이면 거절, 운영 기본이 아닌 별도 상태면 거절.
  // 시험 전용 장부경로(별도 장부)를 함께 줬고 둘 다 별도일 때만 게시 없이 격리로 돈다.
  const 정본 = path.join(path.resolve(저장소), 정본상대);
  const 판 = 격리판정({ 장부: 장부경로 || 정본, env, 기본장부: 정본, 기본상태: _기본상태, 저장소들: [뿌리, 공용작업본(뿌리), path.resolve(저장소)] });
  if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  if (판.격리) return 받기({ ...공통, _판: 판 });
  const 남은장부적기 = (경로들, 결과) => require('./운영사본.js').남은장부적기(경로들, 결과, 운영상태폴더 || undefined);
  return 받기({ ...공통, _판: { ...판, 저장소: path.resolve(저장소) }, _게시: { 종류: '운영', 남은장부적기 } });
}

/** 동기 main에서 부를 때(자식 프로세스로 예약받기 CLI를 돌린다).
 대기 · 최근 7일 결정이 없으면 자식 프로세스도 네트워크도 0회. */
function 예약받기동기({ 시간제한ms = 예약한도ms, env = process.env, spawn = spawnSync, 장부 } = {}) {
  const 시안 = 시안켬(env);
  const 시안격리 = 시안격리인가(env);
  const 액션사용 = 액션사용인가({ env, 격리: 시안격리 });
  // 별도(시험) 액션 state + 운영 기본 시안 state 설정 불일치는 건너뛰기보다 먼저 종료 2로 알린다(v5 GA1 · CA1) — 비동기 받기와 같은 규칙.
  // 두 스위치가 모두 꺼져도 본다(그 설정으로 켜는 순간 운영 시안 state의 수신 위치를 옮기게 되므로)
  if (env.SYNK_TELEGRAM_ACTIONS_STATE && !시안격리) {
    let 액션판;
    try { 액션판 = 액션.격리판정({ env }); } catch (e) { 액션판 = { ok: false, 코드: 2, error: tg.가림(e?.message || e) }; }
    if (!액션판.ok) return { ok: false, 코드: 2, error: 액션판.error };
    if (액션판.격리) {
      return { ok: false, 코드: 2, error: '격리 규칙: 별도 텔레그램 액션 state만 주고 시안 승인 state는 운영 기본이다 — 운영 시안 state의 수신 위치를 옮기지 않게 SYNK_PREVIEW_APPROVAL_STATE와 --장부도 별도 경로로 준다' };
    }
  }
  if (!시안 && !액션사용) return { ok: true, skipped: true, 이유: 'SYNK_PREVIEW_APPROVAL_ENABLED=off' };
  // 격리 불일치(별도 상태만 있고 별도 장부 없음 · 저장소 안 state 등)는 「대기 없음」 건너뛰기보다 먼저 코드 2로 알린다(v6 GA4) — 비동기 받기와 같은 판정
  {
    let 판;
    try {
      const 공용정본 = !장부 ? 받기정본() : null;
      판 = 격리판정({ 장부, env, 기본장부: 공용정본?.장부 });
    } catch (e) { 판 = { ok: false, 코드: 2, error: tg.가림(e?.message || e) }; }
    if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  }
  let s;
  try { s = 상태읽기(상태경로(env)); } catch (e) {
    // 시안이 꺼졌으면 깨진 시안 state로 액션 수신을 멈추지 않는다(GA3) — 자식 받기가 깨진 파일을 보존하고 기본값으로 잇는다
    if (시안 || !깨진상태인가(e)) return { ok: false, error: `state.json을 읽지 못했다: ${String(e.message).slice(0, 160)}` };
    s = 상태읽기('');
  }
  if (!(시안 && 대기상태인가(s)) && !(액션사용 && 액션대기있음({ env }))) return { ok: true, skipped: true, 이유: '대기 없음' };
  const args = [__filename, '예약받기', '--json', '--한도', String(Math.max(3000, 시간제한ms - 2000)), ...(장부 ? ['--장부', 장부] : [])];
  const r = spawn(process.execPath, args, { encoding: 'utf8', windowsHide: true, timeout: 시간제한ms, env });
  const out = String(r.stdout || '').trim();
  for (const 줄 of out.split(/\r?\n/).reverse()) {
    try { const v = JSON.parse(줄); if (v && typeof v === 'object') return v; } catch { /* 다음 줄 */ }
  }
  return { ok: false, error: tg.가림(r.error?.message || String(r.stderr || '').trim() || `종료 ${r.status}`).slice(0, 200) };
}

// ── 워크스페이스 결정 반영(2026-12-07, docs/설계_워크스페이스_운영승인함_20261207.md) ─────────────────

/**
 * 워크스페이스에 올리는 시안 지문 — 토큰 · 묶음 · 후보 · 예약 번호가 같을 때만 같은 지문이다.
 * 첨부해시들(로컬 첨부 파일 내용의 SHA-256 목록)을 주면 첨부 순서 그대로 함께 섞는다(정렬하지 않는다 — [A, B]와 [B, A]는 후보 i ↔ 파일 i
 * 대응이 달라 다른 지문이다, GD1 · GE1 · D1). 같은 경로의 파일을 A에서 B로 바꾸면 지문이 달라져
 * 서버가 옛 A 승인을 B 카드에 적용하지 못한다(GC1). 첨부가 없는 시안은 예전 지문 그대로다
 */
function 시안지문(it, 첨부해시들) {
  const 해시 = Array.isArray(첨부해시들) && 첨부해시들.length ? ['\u0002media', ...첨부해시들.map((x) => String(x ?? ''))] : [];
  return `pv:${crypto.createHash('sha256').update([it?.token, it?.묶음, ...(Array.isArray(it?.후보) ? it.후보 : []), it?.seq ?? '', ...해시].map((x) => String(x ?? '')).join('\u0001')).digest('hex').slice(0, 40)}`;
}
/** 시안 항목에 워크스페이스로 올린 로컬 첨부가 있는가 */
const 첨부있음 = (it) => (Array.isArray(it?.첨부목록) && it.첨부목록.some((p) => typeof p === 'string' && p.trim())) || (typeof it?.첨부경로 === 'string' && Boolean(it.첨부경로.trim()));

/**
 * 워크스페이스 운영 승인함에서 고른 시안 결정을 정본 장부에 반영한다(OS 잠금 안, 텔레그램 0회).
 *   기존 결정적기 경로를 그대로 쓴다 — 공개 장부(고르심기록.jsonl)에는 정형 문구만, 다시 요청 사유는 비공개 feedback.jsonl에만,
 *   공용 작업본이면 pendingPush, 운영 사본(저장소)이면 남은장부에 등록해 같은 회차 장부 올리기가 push한다. 반영한 항목은 closed로 마감한다.
 *   같은 decisionId면 alreadyApplied, pending이 아니면 NOT_PENDING(덮어쓰지 않음).
 * 옵션: env · 상태파일(별도 state) · 장부(별도 장부, 상태파일과 함께) · 저장소(운영 사본) · 운영상태폴더 · 시간제한ms
 */
async function 외부결정적용({ token, decision, choiceIndex, feedback, fingerprint, decidedAt, decidedBy, decisionId, source = 'workspace' } = {},
  { env = process.env, 상태파일, 장부, 저장소, 운영상태폴더, 시간제한ms = 8000, _게시, _정본저장소인가, _원격장부읽기, _첨부해시들, 미디어캐시파일 } = {}) {
  const 원래env = env;
  if (!['approve', 'reject', 'choose'].includes(decision)) return { ok: false, skipped: true, reason: 'INVALID_DECISION' };
  if (typeof token !== 'string' || !/^[0-9a-f]{10}$/.test(token)) return { ok: false, skipped: true, reason: 'NOT_FOUND' };
  if (typeof decisionId !== 'string' || !decisionId.trim()) return { ok: false, skipped: true, reason: 'INVALID_DECISION' };
  if (상태파일) env = { ...env, SYNK_PREVIEW_APPROVAL_STATE: path.resolve(상태파일) };
  let 판;
  if (저장소 && !장부) {
    const 정본 = path.join(path.resolve(저장소), 정본상대);
    판 = 격리판정({ 장부: 정본, env, 기본장부: 정본, 저장소들: [뿌리, 공용작업본(뿌리), path.resolve(저장소)] });
    if (판.ok) 판 = { ...판, 저장소: path.resolve(저장소) };
  } else if (장부) {
    판 = 격리판정({ 장부, env });
  } else {
    const 공용정본 = 받기정본();
    판 = 격리판정({ env, 기본장부: 공용정본?.장부 });
    if (판.ok && 공용정본 && !판.격리) 판.저장소 = 공용정본.저장소;
  }
  if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  // 운영 시안 state와 함께 쓸 저장소는 공용 작업본이나 등록된 운영 사본만 — 개발 워크트리 장부에 운영 결정을 적지 않게(PC GA6)
  if (저장소 && !장부 && !판.격리 && !(_정본저장소인가 || 정본저장소인가)(저장소)) {
    return { ok: false, 코드: 2, error: '격리 규칙: 운영 시안 상태와 함께 쓸 시안 저장소는 공용 작업본이나 등록된 운영 사본만 허용한다' };
  }
  if (시험자리인가(env) && !판.격리 && 로드때운영상태경로들().some((p) => 같은실경로(판.상태경로, p))) {
    return { ok: false, 코드: 2, error: '격리 규칙: 시험 자리에서는 실제 운영 시안 승인 state에 워크스페이스 결정을 쓰지 않는다 — 상태파일과 장부를 별도 경로로 준다' };
  }
  let 운영사본임 = false;
  if (!판.격리 && 저장소 && !장부 && !_게시) { try { 운영사본임 = Boolean(require('./운영사본.js').운영사본인가(path.resolve(저장소))); } catch { 운영사본임 = false; } }
  const 운영주입 = 운영사본임
    ? { 종류: '운영', 남은장부적기: (경로들, 결과) => require('./운영사본.js').남은장부적기(경로들, 결과, 운영상태폴더 || undefined) } : _게시;
  const 게시 = 게시준비(판, { _게시: 운영주입 });
  const 잠금 = 잠그기(잠금경로(판.상태경로), { 기다림ms: 3000 });
  if (잠금.busy) return { ok: false, busy: true, error: '시안 state 잠금을 잡지 못했다 — 다음 동기화에 다시' };
  const 마감 = Date.now() + Math.max(1000, Number(시간제한ms) || 8000);
  const ctx = {
    잠금, 게시, 장부: 판.장부경로, 상태경로: 판.상태경로, 피드백: 피드백경로(판.상태경로), 마감, 장부씀: false, 상태: null,
    t: () => null,   // 워크스페이스 결정은 텔레그램 후속 호출(버튼 응답 · 답장 · 버튼 제거)을 하지 않는다
    원격고정: Boolean(판.격리), 원격사건: null,
    원격가져오기: (시간ms) => 원격장부읽기(판.장부경로, 판.저장소, { 시간ms }),
  };
  let 결과; let 밀린게시 = false; let 세대 = 0;
  try {
    // 잠금 안에서 상태 파일을 단 한 번 읽고 그 결과만 쓴다 — 없으면(옮기는 중 · 일시 삭제) STATE_MISSING, 비었거나 깨졌거나
    // EBUSY · EPERM이면 READ_ERROR로 보류한다. NOT_FOUND는 정상으로 읽은 state에 토큰이 없을 때만이다
    const 읽음 = 상태엄격읽기(판.상태경로);
    if (!읽음.ok) return (결과 = 읽음.reason === 'STATE_MISSING' ? { ok: false, skipped: true, reason: 'STATE_MISSING' } : { ok: false, reason: 'READ_ERROR', error: 읽음.error });
    ctx.상태 = 읽음.state;
    const it = ctx.상태.items[token];
    if (!it) return (결과 = { ok: false, skipped: true, reason: 'NOT_FOUND' });
    if (it.decisionId && it.decisionId === decisionId) return (결과 = { ok: true, alreadyApplied: true, status: it.status });
    // 이미 닫힌 시안은 첨부를 해시하지 않고 곧바로 건너뛴다(카본 D1)
    if (it.status !== 'pending') return (결과 = { ok: false, skipped: true, reason: 'NOT_PENDING', status: it.status });
    // 첨부 시안은 판에 올린 지문과 같은 규칙(첨부 내용 해시)으로 대조한다 — 파일을 바꿨으면 FINGERPRINT_MISMATCH(GC1)
    let 지금지문 = 시안지문(it);
    if (첨부있음(it)) {
      // 첨부 시안은 지문 없는 결정을 받지 않는다 — 어떤 첨부 내용을 보고 내린 결정인지 확인할 수 없다(GF4)
      if (fingerprint === undefined || fingerprint === null || fingerprint === '') return (결과 = { ok: false, skipped: true, reason: 'FINGERPRINT_MISMATCH' });
      const 해시들 = typeof _첨부해시들 === 'function' ? _첨부해시들(it)
        : require('./lib/워크스페이스승인동기.js').시안첨부해시들(it, { env: 원래env, ...(미디어캐시파일 ? { cacheFile: 미디어캐시파일 } : {}) });
      // 첨부 파일이 있는데 지금 읽을 수 없으면(0바이트 덮어쓰기 중 · 읽는 사이 바뀜 · 잠김) 옛 해시로 대조하지도, 무효로 확정하지도 않고
      // 다음 동기화로 미룬다(GPT GC1 · 카본 C2). 원본이 옮겨지고 경로 기록도 없어 missing:만 남은 첨부도 같은 까닭으로
      // FINGERPRINT_MISMATCH로 영구 무효화하지 않고 미룬다(고아무효인가와 같은 규칙, R4-P2-1)
      if (Array.isArray(해시들) && 해시들.some((h) => String(h).startsWith('unreadable:') || String(h).startsWith('missing:'))) {
        return (결과 = { ok: false, reason: 'MEDIA_BUSY', error: '시안 첨부 파일을 지금 읽을 수 없어 다음 동기화로 미뤘다' });
      }
      if (Array.isArray(해시들) && 해시들.length) 지금지문 = 시안지문(it, 해시들);
    }
    if (fingerprint !== undefined && fingerprint !== null && fingerprint !== 지금지문) return (결과 = { ok: false, skipped: true, reason: 'FINGERPRINT_MISMATCH' });
    const 후보 = Array.isArray(it.후보) ? it.후보 : [];
    const 지적 = String(feedback ?? '').trim().slice(0, 600);
    let d;
    if (decision === 'reject') d = { 고름: [], 말씀: 공식문구.워크스페이스다시, 판정: '반려' };
    else if (decision === 'choose') {
      const 이름 = Number.isSafeInteger(choiceIndex) ? 후보[choiceIndex] : undefined;
      if (이름 === undefined) return (결과 = { ok: false, skipped: true, reason: 'INVALID_CHOICE' });
      d = { 고름: [이름], 말씀: 후보.length === 1 ? 공식문구.워크스페이스좋아 : 공식문구.워크스페이스후보(이름), 판정: '승인' };
    } else {
      if (후보.length !== 1) return (결과 = { ok: false, skipped: true, reason: 'CHOICE_REQUIRED' });
      d = { 고름: [후보[0]], 말씀: 공식문구.워크스페이스좋아, 판정: '승인' };
    }
    const r = await 결정적기(ctx, it, { ...d, 출처: '워크스페이스', 출처id: `ws:${decisionId}`, ...(지적 ? { 지적 } : {}) });
    // 텔레그램 확인 답장은 없다 — 확인 대기를 남기지 않는다
    delete it.pendingConfirm;
    const 때 = Number.isFinite(Date.parse(decidedAt || '')) ? new Date(Date.parse(decidedAt)).toISOString() : new Date().toISOString();
    // 원격 정본(origin)에 오르기 전에는 끝났다고 하지 않는다(PC GA5). 격리(시험)는 올릴 곳이 없어 바로 마감하고,
    // 정본은 approved · rejected + remotePublished: false로 두었다가 게시가 확인되면(아래 finally · 워크스페이스게시확정) closed로 올린다
    if (r.판정 === '지연응답') it.remotePublished = true;
    else if (판.격리) { it.status = 'closed'; it.closedAt = 때; it.닫은까닭 = '워크스페이스 결정'; it.remotePublished = true; }
    else {
      it.status = r.판정 === '반려' ? 'rejected' : 'approved'; it.remotePublished = false;
      // 어느 장부 · 저장소 · 운영 상태 폴더에 적었는지 함께 둔다 — 다른 프로세스가 저장소 인자 없이 게시 확정을 돌려도
      // 이 결정이 실제로 적힌 곳의 미게시 행과 남은장부를 보고 보류할 수 있게(PC R5 GA4 · GA6)
      it.장부경로 = 판.장부경로; it.게시저장소 = 판.저장소 || ''; it.운영상태폴더 = 운영상태폴더 || '';
    }
    Object.assign(it, { decidedAt: 때, decidedBy: String(decidedBy ?? '').slice(0, 80), decidedSource: String(source || 'workspace').slice(0, 40), decisionId });
    ctx.잠금.지키기();
    상태쓰기(판.상태경로, ctx.상태);
    결과 = r.판정 === '지연응답' ? { ok: true, status: it.status, 판정: '지연응답', late: true } : { ok: true, status: it.status, 판정: r.판정, 고름: r.고름 };
    return 결과;
  } catch (e) {
    if (e instanceof 받지않음 || e instanceof 장부도구.받지않음) return (결과 = { ok: false, error: e.message });
    return (결과 = { ok: false, ...(e instanceof 잠금잃음 ? { lockLost: true } : {}), error: tg.가림(e?.message || e) });
  } finally {
    if (ctx.상태 && 게시.종류 === '일반') { 밀린게시 = Boolean(ctx.상태.pendingPush); 세대 = Number(ctx.상태.pushGen) || 0; }
    잠금.풀기();
    // 공용 작업본에 쓴 결정은 잠금 밖에서 마감 안에 올려 본다 — 못 올리면 pendingPush가 남아 다음 받기가 올린다
    if (밀린게시 && 결과 && 결과.ok && !결과.alreadyApplied) {
      try {
        결과.게시 = await 마감안게시(게시, 마감, { 상태경로: 판.상태경로, 세대 });
        if (게시반영됨(결과.게시)) {
          try { 게시완료표시(판.상태경로, 세대); } catch { /* 다음 받기가 닫는다 */ }
          // 게시가 됐다는 것만으로 닫지 않는다 — 원격 정본을 다시 읽어 그 묶음의 공식 최종 판정과 맞춘 뒤에 닫는다(PC R2 GA11).
          // 원격을 못 읽으면 remotePublished: false로 두어 다음 회차(워크스페이스게시확정)가 확정한다
          try {
            // 원격은 이번 호출 전용 참조로 새로 받은 판만 믿는다(로컬 추적 판으로 넘어가지 않는다)
            const 확정 = 워크스페이스게시확정({ env, 상태파일: 판.상태경로, ...(판.저장소 ? { 저장소: 판.저장소 } : {}),
              ...(_원격장부읽기 ? { _원격장부읽기 } : {}), 시간ms: Math.max(300, Math.min(3000, 마감 - Date.now())) });
            if (확정.승격.includes(token)) {
              const 닫힌 = 상태읽기(판.상태경로).items[token];
              결과.status = 'closed';
              if (닫힌) { 결과.판정 = 닫힌.판정 || null; if (Array.isArray(닫힌.고름)) 결과.고름 = 닫힌.고름; }
            }
          } catch { /* 워크스페이스게시확정이 다음 회차에 올린다 */ }
        }
      } catch (e) { 결과.게시 = { 결과: '실패', 이유: String(e?.message || e).slice(0, 200) }; }
    }
  }
}

/** 공용 작업본이거나 등록된 운영 사본인가(실경로로 견준다) */
function 정본저장소인가(저장소) {
  const p = path.resolve(저장소);
  if (같은실경로(p, 공용작업본(뿌리))) return true;
  try { return Boolean(require('./운영사본.js').운영사본인가(p)); } catch { return false; }
}

/** 원격 게시가 확인된 워크스페이스 결정(remotePublished: false)을 closed로 원자 승격한다 → 승격한 토큰 목록.
 *  닫음: { [token]: true }이면 내 기록 대신 다른 곳의 결정이 원격에 있어 PC 쪽으로 닫는다 */
function 원격반영표시(상태파일, 토큰들, { 기다림ms = 2000, 닫음 = {}, 맞춤 = {}, 미게시보류 = false } = {}) {
  원격반영표시.마지막보류 = false;
  if (!상태파일 || !토큰들.length) return [];
  const 잠금 = 잠그기(잠금경로(상태파일), { 기다림ms });
  if (잠금.busy) return [];
  try {
    const s = 상태읽기(상태파일);
    // 잠금 안에서 다시 본다 — 그사이 새 결정이 로컬 장부에 쓰여 아직 못 올라갔으면(pendingPush) 아무것도 닫지 않는다
    if (미게시보류 && s.pendingPush === true) { 원격반영표시.마지막보류 = true; return []; }
    const 때 = new Date().toISOString();
    const 올림 = [];
    for (const t of 토큰들) {
      const it = s.items[t];
      if (!it || it.remotePublished !== false || !['approved', 'rejected'].includes(it.status)) continue;
      const 최종 = 맞춤[t];
      if (최종 && 최종.판정) {
        // 원격 정본의 공식 최종 판정으로 맞춘다 — 내 결정과 다르면 다른 곳(PC)의 결정이 이긴 것이다
        const 내것 = 최종.출처id === `ws:${it.decisionId}`;
        it.판정 = 최종.판정; it.고름 = [...(최종.고름 || [])];
        it.닫은까닭 = 내것 ? '워크스페이스 결정' : 'PC에서 먼저 결정';
      } else if (닫음[t]) { it.닫은까닭 = 'PC에서 먼저 결정'; delete it.판정; } else it.닫은까닭 = '워크스페이스 결정';
      it.status = 'closed'; it.closedAt = 때; it.remotePublished = true;
      올림.push(t);
    }
    if (올림.length) { 잠금.지키기(); 상태쓰기(상태파일, s); }
    return 올림;
  } finally { 잠금.풀기(); }
}

/** 원격 정본 묶음의 공식 최종 판정 — 고르심장부.맞힘표가 정답으로 쓰는 규칙 그대로(텔레그램 출처 tg-*가 아닌 고르심이 있으면
 *  그중 마지막, 없으면 모든 고르심 중 마지막의 고름). 고름이 있으면 승인, 비었으면 반려. 고르심이 없으면 null */
function 원격최종판정(m) {
  if (!m || !Array.isArray(m.고르심) || !m.고르심.length) return null;
  const pc = m.고르심.filter((e) => !String(e.출처id || '').startsWith('tg-'));
  const 마지막 = (pc.length ? pc : m.고르심).at(-1);
  const 고름 = Array.isArray(마지막?.고름) ? 마지막.고름.map(String) : [];
  return { 판정: 고름.length ? '승인' : '반려', 고름, 출처id: String(마지막?.출처id || '') };
}

/**
 * 워크스페이스에서 정한 시안 중 원격 정본에 오르기를 기다리는 항목(remotePublished: false)을, origin 장부에 그 결정 행
 * (출처id ws:<decisionId>)이 실제로 보이면 closed로 올린다. 운영 사본 갱신이 남은장부를 올린 직후 · 공용 작업본 밀린 게시 뒤에 부른다.
 * 원격에 그 묶음의 다른 결정(고르심 · 닫음)만 있으면 PC 결정이 이긴 것으로 닫는다. → { ok, 승격: [token], 남음 }
 * 옵션: env · 상태파일 · 저장소(정본 장부를 품은 저장소, 기본 공용 작업본) · 원격장부글(시험) · _원격장부읽기(시간ms → 글)
 */
function 워크스페이스게시확정({ env = process.env, 상태파일, 저장소, 장부, 운영상태폴더, 원격장부글, _원격장부읽기, _남은장부읽기, _운영사본, 시간ms = 3000 } = {}) {
  const 파일 = 상태파일 ? path.resolve(상태파일) : 상태경로(env);
  let 대기; let 밀림 = false;
  try {
    const s = 상태읽기(파일);
    밀림 = s.pendingPush === true;
    대기 = Object.values(s.items || {}).filter((it) => it && it.decidedSource === 'workspace' && it.remotePublished === false && it.decisionId);
  } catch (e) { return { ok: false, error: tg.가림(e?.message || e), 승격: [] }; }
  if (!대기.length) return { ok: true, 승격: [], 남음: 0 };
  // 아직 원격에 못 올린 로컬 장부 행이 남아 있으면(공용 작업본의 pendingPush · 운영 사본의 남은장부) 내 결정이 원격에 없을 수 있다 —
  // 원격의 다른 결정으로 먼저 닫지 않도록 이번 회차는 아무것도 닫지 않고 보류한다(PC R4 GA3 · GA9)
  if (밀림) return { ok: true, skipped: true, reason: 'PENDING_PUSH', 승격: [], 남음: 대기.length };
  const 곳 = 저장소 ? path.resolve(저장소) : 공용작업본(뿌리);
  let 운영폴더 = 운영상태폴더 || '';
  if (!운영폴더 && 저장소 && !_남은장부읽기) { try { if (require('./운영사본.js').운영사본인가(곳)) 운영폴더 = '(기본)'; } catch { /* 운영 사본이 아니다 */ } }
  if (운영폴더 || _남은장부읽기) {
    let 남은 = {};
    try {
      남은 = _남은장부읽기 ? _남은장부읽기() : 운영폴더 === '(기본)' ? require('./운영사본.js').남은장부읽기() : require('./운영사본.js').남은장부읽기(운영폴더);
    } catch { 남은 = {}; }
    if (남은 && 남은[정본상대]) return { ok: true, skipped: true, reason: 'PENDING_PUSH', 승격: [], 남음: 대기.length };
  }
  // 로컬 장부에 적힌 워크스페이스 결정 행(ws:<decisionId>) — 원격에 아직 없으면 미게시 상태다. 장부마다 한 번만 읽는다
  const 장부출처 = new Map();
  const 출처읽기 = (장부파일) => {
    const 열쇠 = path.resolve(장부파일);
    if (!장부출처.has(열쇠)) {
      let 모음 = new Set();
      try {
        const 로컬 = fs.existsSync(열쇠) ? 원격사건풀기(fs.readFileSync(열쇠, 'utf8')) : null;
        모음 = new Set((로컬 || []).filter((e) => e && e.종류 === '고르심').map((e) => String(e.출처id || '')));
      } catch { 모음 = new Set(); }
      장부출처.set(열쇠, 모음);
    }
    return 장부출처.get(열쇠);
  };
  const 기본장부 = 장부 ? path.resolve(장부) : path.join(곳, 정본상대);
  // 운영 상태 폴더별 남은장부(아직 원격에 못 올린 장부)에 정본 장부가 남았는가. 폴더마다 한 번만 읽는다
  const 남은들 = new Map();
  const 남은있음 = (폴더) => {
    if (!남은들.has(폴더)) {
      let 남은 = {};
      try {
        남은 = _남은장부읽기 ? _남은장부읽기(폴더 === '(기본)' ? undefined : 폴더)
          : 폴더 === '(기본)' ? require('./운영사본.js').남은장부읽기() : require('./운영사본.js').남은장부읽기(폴더);
      } catch { 남은 = {}; }
      남은들.set(폴더, Boolean(남은 && 남은[정본상대]));
    }
    return 남은들.get(폴더);
  };
  // 이 디스크의 운영 사본(있으면) — 출처 메타가 없는 옛 항목도 운영 사본 쪽 미게시 흔적을 본다
  // 시험 자리에서는 실제 운영 사본을 찾지 않는다(_운영사본으로 줄 수 있다)
  let 운영사본곳 = typeof _운영사본 === 'string' ? (_운영사본 ? path.resolve(_운영사본) : '') : 시험자리인가(env) ? '' : null;
  const 운영사본찾기 = () => {
    if (운영사본곳 === null) {
      운영사본곳 = '';
      try { const f = require('./운영사본.js').찾기(곳); if (f.운영사본 && fs.existsSync(f.운영사본)) 운영사본곳 = path.resolve(f.운영사본); } catch { /* 없음 */ }
    }
    return 운영사본곳;
  };
  const 운영사본이다 = (p) => { try { return Boolean(require('./운영사본.js').운영사본인가(p)); } catch { return false; } };
  // 항목이 실제로 적힌 곳(외부결정적용이 남긴 장부경로 · 게시저장소 · 운영상태폴더)을 기준으로 미게시 흔적을 본다.
  //   남은게시: 그 운영 상태 폴더의 남은장부에 정본 장부가 남았다(원격 판정이 아직 끝난 판이 아닐 수 있다)
  //   로컬행: 그 장부(또는 기본 장부)에 내 결정 행(ws:<decisionId>)이 있다 — 원격에 없으면 아직 안 올라간 것이다
  // 출처 메타가 없는 옛 항목은 디스크에 운영 사본이 있으면 그 남은장부와 장부도 본다
  const 항목곳 = (it) => ({
    장부: typeof it.장부경로 === 'string' && it.장부경로 ? path.resolve(it.장부경로) : '',
    저장소: typeof it.게시저장소 === 'string' && it.게시저장소 ? path.resolve(it.게시저장소) : '',
    폴더: typeof it.운영상태폴더 === 'string' && it.운영상태폴더 ? it.운영상태폴더 : '',
  });
  const 남은게시 = (it) => {
    const q = 항목곳(it);
    if (q.폴더) return 남은있음(q.폴더);
    if (q.저장소 && 운영사본이다(q.저장소)) return 남은있음('(기본)');
    return !q.장부 && Boolean(운영사본찾기()) && 남은있음('(기본)');
  };
  const 로컬행 = (it) => {
    const 표 = `ws:${it.decisionId}`; const q = 항목곳(it);
    if (출처읽기(기본장부).has(표)) return true;
    if (q.장부) return 출처읽기(q.장부).has(표);
    const 운영 = 운영사본찾기();
    return Boolean(운영) && 출처읽기(path.join(운영, 정본상대)).has(표);
  };
  let 글 = '';
  // 잠금 밖에서 먼저 origin을 새로 받는다. 받기에 실패하면 로컬 추적 판(오래됐을 수 있다)으로 판정하지 않고 아무것도 닫지 않는다 —
  // 다음 회차(받기 · 동기화)가 다시 본다. 받은 판으로만 잠금 안에서 상태를 다시 확인해 닫는다(원격반영표시)
  try { 글 = typeof 원격장부글 === 'string' ? 원격장부글 : _원격장부읽기 ? _원격장부읽기(시간ms) : 원격장부읽기(path.join(곳, 정본상대), 곳, { 시간ms, 폴백안함: true }); } catch { 글 = null; }
  const 사건 = 원격사건풀기(글);
  if (!사건) return { ok: true, 승격: [], 남음: 대기.length, 이유: '원격 장부를 새로 받지 못했다(다음 회차에 다시)' };
  const 출처들 = new Set(사건.filter((e) => e && e.종류 === '고르심').map((e) => String(e.출처id || '')));
  const 묶음들 = 장부도구.묶음들(사건);
  const 토큰들 = []; const 닫음 = {}; const 맞춤 = {}; let 보류수 = 0;
  for (const it of 대기) {
    const m = 묶음들.get(it.묶음);
    const 최종 = 원격최종판정(m);
    // 그 결정을 적은 곳에 올리지 못한 장부가 남았으면 원격 판정이 아직 끝난 판이 아닐 수 있어 닫지 않는다
    if (남은게시(it)) { 보류수++; continue; }
    if (출처들.has(`ws:${it.decisionId}`)) { 토큰들.push(it.token); if (최종) 맞춤[it.token] = 최종; continue; }
    // 내 행이 그 결정을 적은 로컬 장부에는 있는데 원격에는 아직 없다 — 아직 안 올라간 것이니 원격의 다른 결정으로 먼저 닫지 않는다
    if (로컬행(it)) { 보류수++; continue; }
    if (m && (m.닫음 || m.고르심.length)) { 토큰들.push(it.token); 닫음[it.token] = true; if (최종) 맞춤[it.token] = 최종; }
  }
  if (!토큰들.length && 보류수) return { ok: true, skipped: true, reason: 'PENDING_PUSH', 승격: [], 남음: 대기.length };
  const 승격 = 원격반영표시(파일, 토큰들, { 닫음, 맞춤, 미게시보류: true });
  if (토큰들.length && !승격.length && 원격반영표시.마지막보류) return { ok: true, skipped: true, reason: 'PENDING_PUSH', 승격: [], 남음: 대기.length };
  return { ok: true, 승격, 남음: 대기.length - 승격.length };
}

// ── 조회 · 닫기 · 기다리기 ───────────────────────────────────────────────────

function 목록(opts = {}) {
  const env = opts.env || process.env;
  const s = 상태읽기(상태경로(env));
  const 차례 = { sending: 0, pending: 0, rejected: 1, approved: 2, closed: 3, superseded: 4 };
  return Object.values(s.items).map((it) => ({ 묶음: it.묶음, token: it.token, status: it.status, 후보: it.후보, sentAt: it.sentAt, decidedAt: it.decidedAt || it.closedAt || null }))
    .sort((a, b) => (차례[a.status] ?? 9) - (차례[b.status] ?? 9) || String(b.sentAt).localeCompare(String(a.sentAt)));
}

/** 같은 묶음의 항목 — 발송이 확정된 항목(pending · approved · rejected · closed)이 먼저, 그다음 발송 확정 전(sending), 대체(superseded)는 맨 뒤.
 *  같은 급에서는 예약 번호(seq) 내림차순, 그다음 결정 · 종료 · 발송 시각 내림차순 — 오래된 sending이 이미 승인된 새 시안을 가리지 않게(GC6 · GA2) */
function 묶음항목들(s, 묶음) {
  const 급 = (it) => (['pending', 'approved', 'rejected', 'closed'].includes(it.status) ? 0 : it.status === 'sending' ? 1 : 2);
  const 때 = (it) => String(it.decidedAt || it.closedAt || it.sentAt || '');
  return Object.values(s.items || {}).filter((it) => it && it.묶음 === 묶음)
    .sort((a, b) => 급(a) - 급(b) || (Number(b.seq) || 0) - (Number(a.seq) || 0) || 때(b).localeCompare(때(a)));
}

function 상태보기(묶음, opts = {}) {
  const env = opts.env || process.env;
  const 파일 = 상태경로(env);
  const s = 상태읽기(파일);
  const 항목 = 묶음항목들(s, 묶음)
    .map((it) => ({ token: it.token, status: it.status, 판정: it.판정 || null, 후보: it.후보, sentAt: it.sentAt, decidedAt: it.decidedAt || it.closedAt || null }));
  return { 묶음, 항목, 피드백: 피드백읽기(피드백경로(파일)).filter((x) => x.묶음 === 묶음) };
}

async function 닫기(o = {}) {
  let env = o.env || process.env;
  const 판 = 격리판정({ 장부: o.장부, env, 기본장부: o._기본장부, 기본상태: o._기본상태 });
  if (!판.ok) return { ok: false, 코드: 2, error: 판.error };
  env = 시험토큰환경(env, { 격리: 판.격리 });
  if (!o.묶음) return { ok: false, 코드: 1, error: '--묶음이 없다' };
  if (!o.까닭 || !String(o.까닭).trim()) return { ok: false, 코드: 1, error: '--까닭이 없다' };
  const 잠금 = 잠그기(잠금경로(판.상태경로), { 기다림ms: 보내기잠금ms });
  if (잠금.busy) return { ok: false, 코드: 1, error: 'state 잠금을 잡지 못했다 — 잠시 뒤 다시' };
  const 닫음 = [];
  try {
    const s = 상태읽기(판.상태경로);
    for (const it of Object.values(s.items)) {
      if (it.묶음 === o.묶음 && (it.status === 'pending' || it.status === 'sending')) { it.status = 'closed'; it.closedAt = new Date().toISOString(); it.닫은까닭 = 가리기(o.까닭); 닫음.push(it); }
    }
    잠금.지키기();
    상태쓰기(판.상태경로, s);
  } finally { 잠금.풀기(); }
  if (!격리망검사(판, env, o.fetchImpl)) for (const it of 닫음.filter((x) => x.message_id)) await tg.버튼지우기(it.chat_id, it.message_id, { fetchImpl: o.fetchImpl, env });
  return { ok: true, 묶음: o.묶음, 닫음: 닫음.map((x) => x.token) };
}

const 마지막수신ms = 1500;   // 기다리기가 한 번 더 받아 볼 만한 최소 시간(새 건 시작 문턱 1초 + getUpdates 여유)

async function 기다리기(o = {}) {
  const 끝 = Date.now() + (Number(o.초) > 0 ? Number(o.초) : 300) * 1000;
  const 간격 = (Number(o.간격) > 0 ? Number(o.간격) : 15) * 1000;
  const env = o.env || process.env;
  let 게시 = null;   // 기다리는 동안 받기가 한 게시 결과(공용 작업본 일반 받기) — 결과에 함께 싣는다(GC8 · CC4)
  const 시간끝 = () => ({ ok: false, 코드: 3, 묶음: o.묶음, status: 'pending', error: '기다리는 시간이 끝났다', ...(게시 ? { 게시 } : {}) });
  const 정함 = (항목) => {
    // 마감 안에 내려진 결정만 성공이다 — 마감 뒤에 다른 수신이 적은 결정은 이 기다리기의 답이 아니다
    const 때 = Date.parse(항목.decidedAt || 항목.closedAt || 0);
    return !(때 > 끝) ? { ok: true, 묶음: o.묶음, status: 항목.status, 판정: 항목.판정 || null, ...(게시 ? { 게시 } : {}) } : 시간끝();
  };
  const 최신 = () => 묶음항목들(상태읽기(상태경로(env)), o.묶음)[0];
  for (;;) {
    // 마감이 지났으면 새 받기를 부르지 않는다. 받기에는 남은 시간만 준다(최소 시간을 억지로 주지 않는다 — GB9 · GA14)
    const 남은 = 끝 - Date.now();
    if (남은 <= 0) return 시간끝();
    // 이미 정해졌으면(워크스페이스 · 텔레그램 어디서든) 봇 토큰이나 수신 없이 바로 돌려준다
    const 앞 = 최신();
    if (앞 && !['pending', 'sending'].includes(앞.status)) return 정함(앞);
    // 전환 전에 channel 칸 없이 텔레그램으로 보낸 옛 시안(message_id · chat_id가 남아 있다)은 운영 기본 채널이 workspace여도 텔레그램으로 받는다
    const 채널 = 앞?.channel || ((앞?.message_id || 앞?.chat_id) ? 'telegram' : 액션.전달채널(env, o.fetchImpl));
    const 봇있음 = Boolean(o.fetchImpl) || 액션.지금토큰들(env).length > 0;
    const 워크스페이스본다 = 채널 === 'workspace' || 채널 === 'both';
    const 텔레그램본다 = 채널 === 'telegram' || (채널 === 'both' && 봇있음);
    if (워크스페이스본다) {
      // 워크스페이스 결정은 운영 승인함 동기화로 받아 온다(실패해도 다음 회차에 다시)
      try {
        await require('./lib/워크스페이스승인동기.js').비차단동기화({ env, 시간제한ms: Math.min(10_000, 남은),
          ...(o.connect ? { connect: o.connect } : {}), ...(o.장부 ? { 시안장부: o.장부 } : {}) });
      } catch { /* 다음 회차에 다시 */ }
      const 뒤 = 최신();
      if (뒤 && !['pending', 'sending'].includes(뒤.status)) return 정함(뒤);
    }
    if (텔레그램본다) {
      // 워크스페이스 동기화가 마감을 다 썼으면 받기를 부르지 않는다(0ms 받기로 텔레그램을 부르지 않게). 받기에는 늘 양수 한도만 준다
      const 남은텔레그램 = 끝 - Date.now();
      if (남은텔레그램 <= 0) return 시간끝();
      const r = await 받기({ ...o, 한도ms: Math.min(받기한도ms, 남은텔레그램) });
      if (r.게시) 게시 = r.게시;
      if (r.코드 === 2 || r.code === 'CONFLICT_OTHER_POLLER_OR_WEBHOOK' || r.lockLost || /TELEGRAM_BOT_TOKEN/.test(r.error || '')) return { ...r, ok: false };
    }
    const 항목 = 최신();
    if (!항목) return { ok: false, 코드: 1, error: `묶음 ${o.묶음}으로 보낸 시안이 없다` };
    if (!['pending', 'sending'].includes(항목.status)) return 정함(항목);
    // 간격보다 남은 시간이 짧으면 마지막 확인을 할 수 있는 만큼만 쉰다. 그만한 시간도 없으면 바로 끝낸다
    const 쉼 = Math.min(간격, 끝 - Date.now() - 마지막수신ms);
    if (쉼 < 0) return 시간끝();
    await new Promise((res) => setTimeout(res, 쉼));
  }
}

// ── 명령줄 ───────────────────────────────────────────────────────────────────

function 인자(argv) {
  const o = { 명령: argv[0] || '', 후보: [], 무음: false, 미리보기: false, json: false, 뒤늦게: false };
  const 값있는 = ['묶음', '편', '단계', '장르', '누가', '고름', '순위', '까닭', '근거', '맹검', '파일', '설명', '경로', '장부', '대상', '초', '간격', '한도'];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--무음') { o.무음 = true; continue; }
    if (a === '--미리보기') { o.미리보기 = true; continue; }
    if (a === '--자동준비') { o.자동준비 = true; continue; }
    if (a === '--json') { o.json = true; continue; }
    if (a === '--뒤늦게') { o.뒤늦게 = true; continue; }
    if (a === '--예약') { o.예약 = true; continue; }
    if (a === '--올리기안함') throw new 받지않음('--올리기안함은 받지 않는다 — 게시 없이 시험하려면 --장부 <별도 경로>와 SYNK_PREVIEW_APPROVAL_STATE=<별도 경로>를 함께 준다');
    if (!a.startsWith('--')) { if (!o.묶음) { o.묶음 = a; continue; } throw new 받지않음(`모르는 인자: ${a}`); }
    const 이름 = a.slice(2);
    if (이름 !== '후보' && !값있는.includes(이름)) throw new 받지않음(`모르는 선택: ${a}`);
    const v = argv[++i];
    if (v === undefined || (v.startsWith('--') && v !== '--')) throw new 받지않음(`${a} 뒤에 값이 없다`);
    if (이름 === '후보') o.후보.push(v); else o[이름] = v;
  }
  return o;
}

function 찍기(o, r, 글) { console.log(o.json ? JSON.stringify(r) : 글); }

/** 자식게시가 띄우는 숨은 명령 — 장부올리기를 돌려 결과를 결과 파일에 적고, 성공했으면 state의 pendingPush를 세대가 같을 때만 닫는다 */
async function 내부게시(argv) {
  const 값 = {};
  for (let i = 0; i < argv.length; i += 2) { if (String(argv[i]).startsWith('--')) 값[argv[i].slice(2)] = argv[i + 1]; }
  let r;
  try {
    r = await require('./lib/장부올리기.js').장부올리기([정본상대], 값.메시지 || 'chore(장부): 고르심 기록 — 텔레그램 시안 승인', ...(값.저장소 ? [{ 저장소: 값.저장소 }] : []));
  } catch (e) { r = { 결과: '실패', 이유: String(e?.message || e).slice(0, 200) }; }
  if (게시반영됨(r) && 값.상태) { try { 게시완료표시(값.상태, Number(값.세대) || 0, 5000); } catch { /* 다음 받기가 닫는다 */ } }
  if (값.결과파일) { try { 원자쓰기(값.결과파일, JSON.stringify(r || { 결과: '실패', 이유: '결과 없음' })); } catch { /* 부모는 실패로 본다 */ } }
  return 게시반영됨(r) ? 0 : 1;
}

async function main(argv = process.argv.slice(2)) {
  if (argv[0] === '_내부게시') return 내부게시(argv.slice(1));
  let o;
  try { o = 인자(argv); } catch (e) { console.error(`받지 않음: ${e.message}`); return 2; }
  const 쓰는법 = () => { console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].split(/\r?\n/).slice(3).join('\n')); };
  const 끝코드 = (r) => (r.코드 ? r.코드 : r.ok ? 0 : 1);
  switch (o.명령) {
    case '보내기': {
      const r = await 보내기(o);
      if (!r.ok) console.error(`받지 않음: ${r.error}`);
      else if (r.channel === 'workspace') 찍기(o, r, `워크스페이스 운영 승인함에 올림 — ${r.묶음} · 토큰 ${r.token}${r.superseded.length ? ` · 이전 ${r.superseded.length}건 대체` : ''}`);
      else 찍기(o, r, r.미리보기 ? `[미리 보기]\n${r.글}\n버튼: ${JSON.stringify(r.버튼)}` : `보냄 — ${r.묶음}${r.status && r.status !== 'pending' ? ` (보내는 사이 ${r.status} — ${r.내버튼지움 ? '버튼을 지웠다' : '버튼 제거에 실패했다'})` : ''} · ${r.method}${r.fallback ? `(폴백: ${r.fallback})` : ''} · 토큰 ${r.token}${r.superseded.length ? ` · 이전 ${r.superseded.length}건 대체` : ''}`);
      if (o.json && !r.ok) console.log(JSON.stringify(r));
      return 끝코드(r);
    }
    case '받기':
    case '예약받기': {
      const r = await 받기({ ...o, 예약: o.명령 === '예약받기' || o.예약, 한도ms: o.한도 });
      if (!r.ok && !o.json) console.error(`받기 실패: ${r.error || r.code}`);
      찍기(o, r, r.skipped ? `건너뜀 — ${r.이유}` : r.busy ? '다른 받기가 도는 중 — 건너뜀' : `받음 — ${(r.처리 || []).length}건${(r.처리 || []).filter((x) => x.판정).map((x) => ` · ${x.묶음} ${x.판정}`).join('')}${r.게시 ? ` · 게시 ${r.게시.결과}${r.게시.이유 ? `(${r.게시.이유})` : ''}` : ''}`);
      return 끝코드(r);
    }
    case '목록': {
      const r = 목록(o);
      찍기(o, r, r.length ? r.map((x) => `${x.묶음} · ${x.status} · 후보 ${x.후보.join(' / ')} · 보냄 ${x.sentAt}`).join('\n') : '보낸 시안 없음');
      return 0;
    }
    case '상태': {
      if (!o.묶음) { console.error('받지 않음: 묶음이 없다'); return 2; }
      const r = 상태보기(o.묶음, o);
      찍기(o, r, [`${r.묶음}`, ...r.항목.map((x) => `  ${x.status}${x.판정 ? ` · ${x.판정}` : ''} · 보냄 ${x.sentAt}`), ...r.피드백.map((x) => `  [${x.판정}] ${x.글 || x.지적 || (x.고름 || []).join(', ')}`)].join('\n'));
      return 0;
    }
    case '기다리기': {
      if (!o.묶음) { console.error('받지 않음: 묶음이 없다'); return 2; }
      const r = await 기다리기(o);
      찍기(o, r, r.ok ? `${r.묶음} → ${r.status}${r.판정 ? ` (${r.판정})` : ''}${r.게시 ? ` · 게시 ${r.게시.결과}` : ''}` : `멈춤 — ${r.error || r.code}`);
      return 끝코드(r);
    }
    case '닫기': {
      const r = await 닫기(o);
      if (!r.ok) console.error(`받지 않음: ${r.error}`);
      else 찍기(o, r, `닫음 — ${r.묶음} 텔레그램 대기 ${r.닫음.length}건`);
      return 끝코드(r);
    }
    default:
      쓰는법();
      return o.명령 ? 2 : 0;
  }
}

module.exports = {
  외부결정적용, 상태엄격읽기, 시안지문, 워크스페이스게시확정, 원격반영표시, 원격최종판정, 정본저장소인가,
  공식문구, 승인말, 반려말, 답글, 기본상태경로, 시안켬, 링크받기켬, 링크사용인가, 시안격리인가, 액션사용인가, 운영기본상태경로들, 로드때운영상태경로들, 확정알림, 묶음항목들, 게시완료표시, 대기상태인가, 상태경로, 피드백경로, 잠금경로, 격리판정, 받기정본, 게시준비, 상태읽기, 상태쓰기, 대기있음, 낡은발송정리,
  상태모양오류, 깨진상태인가, 깨진상태보존, 깨진상태다루기,
  잠그기, 가리기, 단독판정, 실경로, 같은실경로, 마감안게시, 원격장부읽기, 격리망검사, 저장소안인가, 만족후보인가, 버튼만들기, 안내글, 보내기, 받기, 예약받기, 예약받기동기, 목록, 상태보기, 닫기, 기다리기, 인자, main, 받지않음, 잠금잃음,
};

if (require.main === module) {
  main().then((코드) => { process.exitCode = 코드; }, (e) => { console.error(tg.가림(e?.stack || e)); process.exitCode = 1; });
}
