#!/usr/bin/env node
'use strict';
/**
 * 원격 오푸스 워커 — `claude -p`를 이 PC 대신 일꾼 서버(synk-worker-1, 리눅스)에서 돌리고, 바뀐 파일만 안전하게 되받는다.
 *
 *   node tools/원격오푸스워커.js [--점검 [--json]] [--model <모델>] [--지시문 <파일>] [--작업폴더 <경로>] [--100포함]
 *                                [--로컬대체] [--유지] [--시간한도 <초>] [--슬롯 <N> | --슬롯범위 <시작-끝>] [-- <claude 인자...>]
 *                                [--크레딧 | --구독만] [--크레딧임박일 <0..31>] [--기억안함]
 *   --기억안함: 지시문 앞에 현장 기억 카드를 붙이지 않는다(기본은 이 PC 진입점에서 한 번 붙여 서버로 보낸다 · 180ms 상한 · 실패 시 원본).
 *   --슬롯범위: 8슬롯 서버에서 그 범위(예: 1-2 · 3-4 · 5-8) 안의 슬롯만 잡는다. 범위 안이 모두 쓰는 중이면 다른 범위를 침범하지 않고 기다리다 끝낸다.
 *              주지 않으면 SYNK_REMOTE_SLOT_RANGE가 기본이다(--슬롯과 함께 주거나 같은 옵션을 두 번 주면 종료 2). --시간한도를 주지 않으면 SYNK_REMOTE_TIMEOUT_SEC가 기본이다.
 *              SYNK_REMOTE_ALLOWED_SLOT_RANGE(2트랙 예약이 건다)가 있으면 그 범위가 강제 상한이다 — 밖의 --슬롯 · --슬롯범위는 종료 2, 인자를 빼면 그 범위다.
 *              아무것도 없으면(실시간 호출) 1~8 전체를 함께 쓰되 5~8번을 먼저 채우고, 5~8번이 모두 쓰는 중이면 빈 4 → 3 → 2 → 1번 차례로 빌려 쓴다
 *              (8슬롯이 준비되지 않았으면 예전 단일 슬롯으로 돈다). 2트랙 예약은 SYNK_REMOTE_ALLOWED_SLOT_RANGE 강제 상한으로 자기 범위만 쓴다.
 *   자기 교착: 로컬 오푸스워커(지휘관)가 넘긴 SYNK_OPUS_PARENT_LEASE_KEY · _ID의 임대가 남은 후보의 유일한 점유자면 900초 기다리지 않고 곧바로
 *              SELF_PARENT_LEASE_DEADLOCK으로 끝낸다(종료 1 · 이 PC에서 대신 돌지도 않는다).
 *   --로컬대체: 지시문을 보내기 전에 서버를 쓸 수 없으면 이 PC의 tools/오푸스워커.js로 대신 돈다(없으면 종료 1).
 *              서버 슬롯 · 계정 임대가 꽉 찼으면 900초가 아니라 합쳐서 20초(로컬대체잠금대기초)만 확인하고 넘어간다(덧.잠금대기초를 주면 그 값).
 *              지시문을 보낸 뒤의 계정 교체는 이 PC로 넘길 수 없으므로 --로컬대체여도 900초까지 기다린다.
 *
 * 무료 API 크레딧 3단계(tools/오푸스워커.js와 같은 정책 · tools/lib/오푸스워커크레딧.js): 차례는 [임박 키 → 구독 계정 → 나머지 키]이고,
 * 크레딧 후보의 임대 열쇠는 credit:<키 이름>이라 다른 슬롯이 빌린 키는 기다리지 않고 다음 빈 후보로 넘어간다.
 * 크레딧 시도는 이 PC에서 1토큰 사전 확인을 한 뒤, 키를 SSH stdin으로만 보내 RAM $AUTH_DIR에 .api-key(0600 · wx)와 빈 settings.json만 쓰고
 * (.credentials.json 없음), claude-worker(-N) 안의 /bin/sh가 그 파일을 읽어 환경으로 넘긴다(명령줄 · ps에 키가 없다).
 * 시도가 끝나면 OAuth 되받기 없이 멈추기 뒤 $AUTH_DIR를 지운다(--유지여도). --점검 --json은 무료API크레딧 요약(이름 · 남은 날 · 건너뛴 까닭)을 낸다.
 *
 * 차례: 이 PC의 구독 계정 검사 → 서버 켜기 → 전용 저장소 동기화 → 이 PC의 미커밋 변경 보내기 → 계정마다 [로그인 보내기 → 0토큰 점검 →
 *   지시문 → 로그인 지우기 → 필요하면 이 PC에서 재발급 후 이어하기] → 바뀐 파일 되받기 → 이 PC에 반영.
 *
 * 경계
 * - 통제면은 모두 runner다. 모든 SSH는 runner로 들어가고, 잠금 · 미러 · 작업 폴더 준비 · 멈추기 · 로그인 자리 관리도 runner가 한다.
 *   claude-worker는 SSH가 없는(DenyUsers · nologin · 홈은 root 것 555로 비움) 순수 비특권 실행 주체로, runner가 `sudo -n -u claude-worker env -i`로
 *   내려 보낼 때만 돈다. 빈 환경에 작업마다 따로인 HOME(<작업 폴더>/home)만 주고 /bin/sh로 들어가므로 ~/.bashrc · ~/.profile · ~/.ssh/rc · ~/.gitconfig를
 *   하나도 읽지 않는다 — 앞 작업이 그런 자리에 지속 스크립트를 남길 곳도, 그것이 다음 작업에서 돌 길도 없다.
 * - 서버의 ~/repo와 ~/slot(tools/일꾼시험.js · runner 것)은 바꾸지 않는다. ~/repo는 미러 /opt/synk-worker/claude-repo.git을 처음 채울 때 읽기만 한다.
 *   미러와 node_modules 캐시(/opt/synk-worker/claude-node-cache)는 runner 것이고 claude-worker는 읽기만 한다.
 *   작업 폴더 /opt/synk-worker/claude-jobs/<작업ID>는 runner가 빈 폴더로 만들어 claude-worker에게 넘기고(700), 미러에서 꺼내기와 이 PC의 미커밋 변경을
 *   기준 커밋으로 만드는 일은 claude를 띄우기 전에 claude-worker로 내려가서 한다. 그때의 .git/index는 runner 전용 잠금 자리에 남겨 회수가 stat 캐시로 쓴다.
 *   넘긴 뒤에는 runner가 그 안에서 git이나 node를 runner 권한으로 돌리지 않는다 — 되받기(회수글)도 claude-worker로 내려가서 한다.
 * - 작업 하나가 시작부터 로그인 삭제까지 서버의 OS 잠금(/opt/synk-worker/claude-lock/coding.lock, flock)을 쥐므로 두 원격 코딩 작업의 로그인이 함께 놓이지 않는다.
 *   잠금 자리(700)의 coding.owner · coding.dirty는 runner 전용이라 claude-worker는 읽지도 못한다. 사용자 전체를 멈추거나 로그인 · 작업 폴더를 다루는 명령은
 *   coding.owner가 이 작업이고 coding.lock에 실제로 살아 있는 flock이 걸려 있을 때만 돈다(잠금 셸이 죽어 표시만 남았으면 막는다).
 *   이 PC가 정리를 마치지 못하고 끊기면 잠금 명령이 잠금을 놓기 전에 claude-worker를 모두 멈추고 이 작업의 로그인을 지운다.
 *   그 전에 coding.op.lock을 배타로 쥐어, 이미 확인을 통과해 도는 이 작업의 통제 명령(공유 잠금을 끝까지 쥔다)이 모두 끝나기를 기다린다 — 놓은 뒤에 뒤늦게 도는 명령이 없다.
 * - 로그인 파일은 SSH stdin으로만 보내 RAM(tmpfs) /dev/shm/synk-claude-auth/<작업ID>-<시도>(claude-worker 것 0700, 파일 0600)에 두고, 시도가 끝날 때마다 지운다(--유지여도 지운다).
 *   뿌리(runner 것 711)가 tmpfs인지 쓰기 직전에 보고 아니면 멈춘다(서버 환경변수로 자리를 바꿀 수 없다). 기본으로 갱신 토큰을 빼고 보낸다.
 *   구버전 호환 모드에서만 처음과 되받을 때 서버의 auth status가 같은 계정이고
 *   조직이 같을 때만(양쪽 orgId가 있으면 orgId로, 둘 다 없으면 orgName으로) 갱신분을 이 PC에 되돌린다. 되받기는 한 SSH 안에서 확인 · 읽기를 잇따라 하고,
 *   응답을 받아 판정한 뒤에 따로 지운다(되받기 응답이 끊겨도 다시 받을 수 있다).
 * - 멈추기는 예외가 없다 — runner가 sudo로 claude-worker의 사용자 slice를 멈추고 crontab을 지운 뒤 pkill -TERM/-KILL -u claude-worker로 이름 · cgroup과 상관없이 모두 죽인다.
 *   모두 죽은 것을 ps로 확인하지 못하면 다음 계정으로 넘어가지 않고 끝내며, coding.dirty를 남겨 다음 작업이 로그인을 쓰기 전에 다시 멈추게 한다.
 *   .credentials.json은 claudeAiOauth만, .claude.json은 계정 표시에 필요한 칸만 보낸다(MCP 설정 · API 키 · 프로젝트 기록은 보내지 않는다).
 * - 한계(설계 검토 Fable 5.2 r4): ① 일꾼 서버는 우리만 쓰는 VM이고 runner는 비밀번호 없는 sudo를 가진 VM 관리자와 같은 신뢰 경계다(이 설계는 그 sudo를 전제로
 *   claude-worker를 떼어 둔다). ② OS에 「바뀌지 않았을 때만 갈아 끼우기」를 한 번에 하는 파일 호출이 없어, 이 PC에 반영할 때는 갈아 끼우기 바로 앞에서
 *   다시 확인해 틈을 줄일 뿐이다. ③ 한 작업 안에서 계정을 이어 하면 같은 work 폴더를 함께 쓴다 — 같은 주인의 계정끼리는 서로 믿는 경계로 본다.
 * - 계정 검사 · 차례 · 0토큰 판정 · 고정 계정은 tools/오푸스워커.js가 내보내는 함수를 그대로 쓴다. 내보내지 않는 작은 도우미와
 *   SSH로 한 번 돌리는 흐름(한번돌리기)은 이 파일에 따로 둔다. 비울환경은 오푸스워커와 같아야 한다(시험이 견준다).
 * - --resume/-r은 서버의 새 작업 폴더에 앞 세션 기록이 없어 거절한다(종료 2).
 * - 되받은 파일은 경로 · 크기 · SHA-256을 모두 확인하고, 그 사이 이 PC에서 같은 파일이 바뀌었으면 아무것도 덮어쓰지 않고
 *   <저장소>/.tmp/원격오푸스워커/<작업ID>/(.tmp가 링크면 임시 폴더)에 남긴 뒤 종료 1로 끝낸다.
 * - 이 PC 쪽 문제(HEAD 이동 · 비밀 이름이 든 커밋 · 저장소 오류)는 --로컬대체로도 넘어가지 않는다. HEAD는 서버를 부르기 전에 커밋과 브랜치를 함께 고정하고,
 *   잠금을 쥔 뒤 · 준비한 뒤 · 미커밋 변경을 찍은 뒤 · 지시문을 보내기 직전 · 이 PC에서 대신 돌기 직전 · 반영 직전에 다시 본다.
 * - 지시문을 보내기 시작한 뒤에는 이 PC에서 다시 돌리지 않는다. 그때 실패하면 서버의 작업 폴더를 남긴다(남긴 때부터 3시간 뒤 다음 작업이 치운다 —
 *   남긴 때는 runner 전용 $LOCK_DIR/.keep.<작업ID>에 적는다).
 * - 반영하는 동안에도 지우기 · 갈아 끼우기 직전마다 HEAD와 브랜치를 다시 보고, 바뀌면 되돌린 뒤 결과를 남긴다. 희소 체크아웃(skip-worktree) 경로는 충돌로 남긴다.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const 기본오푸스 = require('./오푸스워커.js');
const 인증보호 = require('../desktop/src/claude-auth-lock.cjs');
const { 셸따옴, 안전상대경로 } = require('./일꾼렌더.js');
const 무료크레딧 = require('./lib/오푸스워커크레딧.js');
const 라우팅장부 = require('./lib/오푸스라우팅장부.js');
const 워커기억주입 = require('./lib/워커기억주입.js');
let 원격고속엔진 = null;
try { 원격고속엔진 = require('./lib/원격고속엔진.cjs'); } catch { /* 부분 사본 · 미설치 시 기존 Node 경로로 폴백 */ }

const 기본파일읽기 = fs.readFileSync;
const 기본SSH표식 = Symbol('기본ssh');
const 해시64꼴 = /^[0-9a-f]{64}$/;

const 작업ID꼴 = /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/;
const MiB = 1 << 20;
// Go batch-hash(synk-remote-ops.exe)는 Windows에서 바이너리 SHA-256 무결성 검증과 프로세스 기동 고정비(~40ms)가 있어
// 소량 변경은 인프로세스 Node가 더 빠르고, 대량 파일(400개 이상) 또는 대용량(8개 이상 · 48 MiB 이상)에서 8워커 병렬 해싱 이득이 난다.
const 기본Go해시최소파일수 = 400;
const 기본Go해시최소바이트 = 48 * MiB;
const GoSSH입력상한 = 24 * MiB; // Go pull-rpc stdin JSON 상한(64 MiB) 안에 안전하게 드는 문자열 입력 상한
const GoSSH요청JSON상한 = 60 * MiB; // 실제 JSON.stringify(요청) UTF-8 크기 상한(64 MiB Go 상한 여유치 · GA6)
const 보낼파일최대 = 10 * MiB;
const 보낼전체최대 = 100 * MiB;
const 받을파일최대 = 20 * MiB;
const 받을전체최대 = 50 * MiB;
const 꾸러미최대 = 300 * MiB;
const 기본시간한도초 = 7200;
const 명령최대 = 7900; // Windows ssh는 원격 명령을 약 8KB에서 자른다(tools/일꾼시험.js 12-03 실측)
const 원격PATH줄 = 'export PATH="$PATH:/usr/local/bin"';
const 잠금대기초 = 900; // 다른 원격 코딩 작업이 끝나기를 기다리는 시간
// --로컬대체면 서버 슬롯 · 계정 임대가 꽉 찼을 때 이만큼만 확인하고 이 PC의 오푸스 워커로 넘어간다(2026-12-09 유호님 지시 · 15~30초).
const 로컬대체잠금대기초 = 20;
const 슬롯최소여유KB = 50 * 1024 * 1024; // 50 GiB — 이보다 덜 남으면 30분/3시간이 안 지난 이 슬롯의 죽은 작업 폴더도 오래된 것부터 지운다
const 기준커밋글 = '[synk-remote-base]';

const 알림 = 글 => process.stderr.write(`[원격오푸스워커] ${글}\n`);
const 해시 = buf => crypto.createHash('sha256').update(buf).digest('hex');

// ── 오푸스워커가 내보내지 않는 작은 도우미 ─────────────────────────────
class 인자오류 extends Error { constructor(m) { super(m); this.종료 = 2; } }
/** 서버 탓이 아니라 이 PC의 상태나 안전 때문에 멈춘 것 — --로컬대체로도 넘어가지 않는다. */
class 원격차단오류 extends Error { constructor(m) { super(m); this.로컬대체불가 = true; } }

const 짧게 = (s, n = 160) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
const { 제어대기ms, 인증대기ms } = 기본오푸스;
const 앞글최대 = 4000;

// 구독 로그인을 덮거나 API · 클라우드 청구로 새는 환경변수 — tools/오푸스워커.js와 같은 목록이다(다르면 시험이 깨진다).
const 비울환경 = new Set([
  'ANTHROPIC_API_KEY', 'CLAUDE_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL',
  'ANTHROPIC_PROFILE', 'ANTHROPIC_CUSTOM_HEADERS',
  'ANTHROPIC_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL',
  'ANTHROPIC_DEFAULT_FABLE_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL',
  'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL',
  'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY',
  'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_SUBAGENT_MODEL',
  'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT',
  'ANTHROPIC_FOUNDRY_API_KEY', 'ANTHROPIC_BEDROCK_BASE_URL', 'CLAUDE_CONFIG_DIR',
]);

// 종료 3으로 셀 수 있는 걸림(반대 증거가 있다). 그 밖(확인실패 · 권한 · 속도)은 모든 계정이 막혔다고 말하지 못하게 한다.
// 소진 · 키오류는 무료 API 크레딧 키의 걸림이다(tools/오푸스워커.js와 같다).
const 막힌종류 = new Set(['한도', '종량제', '인증', '로그인', '소진', '키오류']);

/** 차례 표시 — 숫자는 보드 값이다(낡을 수 있다). */
const 표시 = a => {
  const 값 = [];
  if (a.사용률 != null) 값.push(`보드 ${a.사용률}%`);
  if (a.세션사용률 != null && a.세션사용률 >= 100) 값.push(`5시간 ${a.세션사용률}%`);
  return `${a.이름}${값.length ? `(${값.join(', ')})` : ''}`;
};

const 이어하기지시문 = (원래, 앞글) => `${기본오푸스.이어하기머리말}${앞글 ? `\n\n[앞 워커의 마지막 글]\n${앞글.slice(-앞글최대)}` : ''}\n\n[원래 지시]\n${원래}`;

/** 비교용 경로 — 실제 경로, Windows는 소문자. */
function 실제경로(p) {
  if (!p) return null;
  try { return fs.realpathSync.native(p); } catch { return path.resolve(p); }
}
function 경로정규화(p) {
  const r = 실제경로(p);
  return r && process.platform === 'win32' ? r.toLowerCase() : r;
}

/** 고정 값과 계정이 같은 폴더(기본이면 기본)를 가리키는가. */
function 고정자리일치(고정, 계정) {
  if (!고정 || !계정) return false;
  if (고정.kind === 'default') return 계정.configDir == null;
  if (고정.kind === 'dir') return Boolean(고정.configDir && 계정.configDir && 경로정규화(고정.configDir) === 경로정규화(계정.configDir));
  return false;
}

/** 고정 값과 계정이 같은가 — 같은 폴더(기본이면 기본)이고, 지문이 같아야 한다(한쪽만 지문이 있어도 다르다고 본다). */
function 고정일치(고정, 계정) {
  if (!고정자리일치(고정, 계정)) return false;
  const 지문 = 기본오푸스.계정지문(계정);
  const 앞 = 고정.subHash || null;
  if (앞 || 지문) return 앞 === 지문;
  return true;
}

/**
 * 처음 검사 결과로 고정이 낡았는지 본다. 일시 확인실패는 낡은 것이 아니다.
 * 후보가 없음(폴더 삭제 · 로그인 만료) · 확실한 로그인 풀림이나 비구독 · 같은 폴더에 다른 계정 · 다른 후보와 중복이면 낡았다.
 */
function 고정낡음(고정, 후보, 후보사유) {
  // 후보 목록을 다 읽지 못했을 때는 폴더가 실제로 사라졌을 때만 낡은 것으로 본다.
  if (!후보) return !(후보사유 && 고정.kind === 'dir' && fs.existsSync(고정.configDir));
  if (후보.상태 === '인증') return 후보.인증종류 === '인증';
  return 후보.상태 === '중복' || !고정일치(고정, 후보);
}

/** 고정 파일에 지금 이 계정이 적혀 있으면 그 고정, 아니면 null. */
const 같은고정 = (고정, 계정) => (고정 && 고정일치(고정, 계정) ? 고정 : null);

const 고정별칭 = 계정 => {
  const email = 계정?.email;
  return (email && email.includes('@') ? email.slice(0, email.indexOf('@')) : '') || (계정?.folder ? String(계정.folder) : '') || String(계정?.이름 || '').replace(/@.*$/, '') || '기본';
};

// tools/오푸스워커.js의 표와 같아야 한다(시험이 견준다).
const 고정표만들기 = 'CREATE TABLE IF NOT EXISTS active_pin (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, kind TEXT NOT NULL, config_dir TEXT, alias TEXT NOT NULL, sub_hash TEXT, pin_id TEXT NOT NULL, updated_at TEXT NOT NULL)';

/** 실제 고정 DB — 파일이 예전 JSON이면 오푸스워커와 같이 옆의 <실제 경로>.sqlite다. */
function 고정DB파일(파일) {
  try {
    const buf = fs.readFileSync(파일);
    if (!buf.length || buf.subarray(0, 16).equals(Buffer.from('SQLite format 3\0', 'ascii'))) return 파일;
    return JSON.parse(buf.toString('utf8'))?.version === 1 ? `${실제경로(파일)}.sqlite` : 파일;
  } catch { return 파일; }
}

/**
 * 고정이 비어 있을 때만 이 계정을 적는다 — { 새로, 고정 }. 쓰기 잠금(BEGIN IMMEDIATE) 안의 INSERT가 실제로 한 줄을 넣었을 때만 새로: true다.
 * 이미 있으면(다른 워커가 먼저 적음) 새로: false와 지금 고정을 준다. 적지 못하면 고정은 그대로 두고 { 새로: false, 고정: null }.
 */
function 원자고정저장(고정파일, 계정, 오푸스 = 기본오푸스) {
  if (!고정파일) return { 새로: false, 고정: null };
  let db = null;
  try {
    // 예전 JSON이나 예전 표는 오푸스워커가 먼저 옮기게 한다 — 있을 수 없는 세대를 대므로 아무 고정도 지워지지 않는다.
    if (오푸스.고정계정읽기(고정파일)) 오푸스.고정계정지우기(고정파일, 계정, { 앞고정: { pinId: 'migrate-only', kind: 'none' } });
    const 자리 = 고정DB파일(고정파일);
    fs.mkdirSync(path.dirname(자리), { recursive: true });
    db = new DatabaseSync(자리);
    db.exec('PRAGMA busy_timeout = 3000;');
    db.exec('BEGIN IMMEDIATE');
    db.exec(고정표만들기);
    // pin_id 열이 없던 예전 표(비어 있어 오푸스워커가 옮기지 않은 것)는 같은 잠금 안에서 열을 더한다.
    if (!db.prepare('PRAGMA table_info(active_pin)').all().some(c => c.name === 'pin_id')) db.exec("ALTER TABLE active_pin ADD COLUMN pin_id TEXT NOT NULL DEFAULT ''");
    // 예전 표에 이미 고정이 있었으면 빈 pin_id로 남는다 — 같은 잠금 안에서 새 세대를 채워, 뒤의 INSERT OR IGNORE가 그 고정을 그대로 두게 한다.
    db.prepare("UPDATE active_pin SET pin_id = ? WHERE id = 1 AND (pin_id IS NULL OR trim(pin_id) = '')").run(crypto.randomUUID());
    const { changes } = db.prepare('INSERT OR IGNORE INTO active_pin (id, version, kind, config_dir, alias, sub_hash, pin_id, updated_at) VALUES (1, 1, ?, ?, ?, ?, ?, ?)')
      .run(계정.configDir ? 'dir' : 'default', 계정.configDir ? 실제경로(계정.configDir) : null, 고정별칭(계정), 오푸스.계정지문(계정), crypto.randomUUID(), new Date().toISOString());
    const 행 = db.prepare('SELECT kind, config_dir, alias, sub_hash, pin_id, updated_at FROM active_pin WHERE id = 1').get();
    db.exec('COMMIT');
    return { 새로: Number(changes) === 1, 고정: { version: 1, kind: 행.kind, configDir: 행.config_dir, alias: 행.alias, subHash: 행.sub_hash || null, pinId: 행.pin_id, updatedAt: 행.updated_at } };
  } catch (e) {
    try { db?.exec('ROLLBACK'); } catch { /* 이미 되돌려졌다 */ }
    알림(`고정 계정을 적지 못했다(${e?.message || e}) · 이번 실행은 그대로 간다`);
    return { 새로: false, 고정: null };
  } finally { db?.close(); }
}

/** 자식 정리 — Windows는 cmd.exe 아래 손자까지 taskkill /T /F로, 아니면 kill(). */
function 자식끄기(child) {
  if (!child || child.exitCode != null) return;
  const 그냥 = () => { try { child.kill(); } catch { /* 이미 끝남 */ } };
  if (process.platform === 'win32' && Number.isInteger(child.pid) && child.pid > 0) {
    try {
      const k = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      k.on('error', 그냥); k.on('close', 그냥);
      return;
    } catch { /* 아래 */ }
  }
  그냥();
}

const 인증출력최대 = 1024 * 1024; // spawnSync의 기본 maxBuffer와 같다
const 인증실패 = 사유 => ({ 됨: false, 종류: '확인실패', email: null, orgId: null, orgName: null, 사유 });

/** auth status 실행 결과({ error, stdout }) 판정 — 구독(claude.ai · firstParty) 로그인만 됨. */
function 인증답판정(r) {
  const 실패 = 인증실패;
  if (r.error) return 실패(`auth status 실행 실패(${r.error.code || r.error.message})`);
  let j;
  try { j = JSON.parse(String(r.stdout || '').trim()); } catch { return 실패('auth status 출력을 읽지 못했다'); }
  if (!j || typeof j !== 'object') return 실패('auth status 출력을 읽지 못했다');
  if (typeof j.loggedIn !== 'boolean') return 실패('auth status 응답에 loggedIn이 없다');
  const 글값 = v => (typeof v === 'string' && v.trim() ? v : null);
  // 같은 email이라도 개인 구독과 Team 조직은 한도가 따로다 — 조직 UUID와 이름을 따로 읽는다.
  const 값 = { email: 글값(j.email), orgId: 글값(j.orgId), orgName: 글값(j.orgName) };
  if (j.loggedIn !== true) return { 됨: false, 종류: '인증', ...값, 사유: '로그인 안 됨' };
  if (j.authMethod !== 'claude.ai') return { 됨: false, 종류: '인증', ...값, 사유: `구독 로그인이 아님(authMethod ${j.authMethod ?? '없음'})` };
  if (j.apiProvider !== 'firstParty') return { 됨: false, 종류: '인증', ...값, 사유: `Anthropic 직접 연결이 아님(apiProvider ${j.apiProvider ?? '없음'})` };
  return { 됨: true, 종류: null, ...값, 사유: null };
}

const 소문자 = v => (typeof v === 'string' ? v.trim().toLowerCase() : '');

/**
 * 조직이 확실히 같은가 — tools/오푸스워커.js의 다시인증점검과 같은 규칙이다. 양쪽 orgId가 있으면 그것만 본다(표시 이름은 같은 조직에서도 바뀐다).
 * 한쪽만 orgId가 있으면 같음을 증명할 수 없어 거짓, 둘 다 없으면 양쪽 orgName이 모두 있고 같을 때만 참이다.
 */
function 조직같음(a, b) {
  const [aId, bId, aName, bName] = [a?.orgId, b?.orgId, a?.orgName, b?.orgName].map(소문자);
  if (aId && bId) return aId === bId;
  if (aId || bId) return false;
  if (aName && bName) return aName === bName;
  return false;
}

/** 로그인을 이 PC에 되돌려도 되는 조직인가 — 이 PC의 계정 · 서버의 처음 확인 · 되받을 때 확인이 모두 같은 조직일 때만. 아니면 그 까닭. */
function 조직걸림(계정, 처음, 회수) {
  if (!조직같음(계정, 회수)) return '조직 정보가 비었거나 처음 계정과 다르다';
  if (처음 && !조직같음(처음, 회수)) return '조직 정보가 서버의 처음 확인과 다르다';
  return null;
}

/** `claude auth status`를 본다. 기다리는 동안 이벤트 루프를 막지 않는다. 띄운 자식은 자식받기로 넘겨 부른 쪽이 먼저 끌 수 있다. */
function 인증확인비동기(띄우기, { 자식받기 = null } = {}) {
  return new Promise(resolve => {
    let 시계 = null;
    let 끝냄 = false;
    const 끝 = v => { if (끝냄) return; 끝냄 = true; clearTimeout(시계); resolve(v); };
    try {
      const child = 띄우기(['auth', 'status'], ['ignore', 'pipe', 'ignore']);
      let stdout = '';
      let stdoutBytes = 0;
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', d => {
        if (끝냄) return;
        stdoutBytes += Buffer.byteLength(d, 'utf8');
        if (stdoutBytes > 인증출력최대) {
          자식끄기(child);
          child.stdout.destroy();
          끝(인증실패('auth status 출력이 1MB를 넘는다'));
          return;
        }
        stdout += d;
      });
      child.on('error', error => 끝(인증답판정({ error })));
      // 종료 코드와 신호까지 본다 — SSH가 끊기거나(255) 신호로 죽었으면, 또는 로그인된 것처럼 보이는 JSON을 내고도 0이 아닌 코드로 끝났으면 믿지 않는다.
      // 로그인 안 됨(loggedIn: false)을 0이 아닌 코드로 알리는 정상 응답은 그대로 「인증」이다.
      child.on('close', (code, signal) => {
        if (signal || code === 255) { 끝(인증실패(`auth status 비정상 종료(${signal || code})`)); return; }
        const 판정 = 인증답판정({ stdout });
        if (code !== 0 && 판정.됨) { 끝(인증실패(`auth status 비정상 종료(${code})`)); return; }
        끝(판정);
      });
      시계 = setTimeout(() => {
        자식끄기(child);
        child.stdout.destroy();
        끝(인증답판정({ error: { code: 'ETIMEDOUT' } }));
      }, 인증대기ms);
      if (자식받기) 자식받기(child);
    } catch (e) { 끝(인증실패(`auth status 확인 실패(${e?.message || e})`)); }
  });
}

/** 이 PC의 계정 폴더로 `claude auth status`를 본다(오푸스워커의 인증확인과 같은 환경 · 이벤트 루프를 막지 않는다). */
const 로컬인증확인 = (계정, env, { cwd = process.cwd() } = {}) => 인증확인비동기((args, stdio) => {
  const { command, argv, verbatim } = 기본오푸스.claude명령(args, env);
  return spawn(command, argv, { env: 기본오푸스.자식환경(env, 계정.configDir), cwd, stdio, windowsHide: true, windowsVerbatimArguments: Boolean(verbatim) });
});

/**
 * 한 계정으로 한 번 돌린다 — { code, 결과, is_error, 오류배열, 도구수, 마지막글, session_id, 남은글, 막힘, 막힘사유, 지시문시도, 지시문보냄 }.
 * 띄우기(args, stdio)는 서버의 claude에 SSH로 이은 자식을 준다. tools/오푸스워커.js의 같은 흐름처럼 --input-format stream-json으로 띄워, 지시문을 보내기 전에 initialize → get_usage →
 * auth status 다시 보기를 차례로 확인한다. 어긋나면 지시문 없이 자식을 끄고 막힘을 채운다.
 * 지시문보내기직전()이 까닭 글을 돌려주거나 던지면 지시문을 보내지 않고 막힘 '차단'으로 끝낸다(지시문시도는 거짓 그대로).
 */
function 한번돌리기({ 계정, 지시문, 옵션, 띄우기, 지시문보내기직전 = () => {}, 지시문보냄직후 = () => {}, 비밀들 = [] }) {
  // 앞 단계의 API 키와 이번 실행의 구독 토큰은 진행 글과 결과, 오류에서 모두 가린다.
  const 가림 = 글 => (비밀들.length ? 무료크레딧.가리기(글, 비밀들) : 글);
  return new Promise(resolve => {
    const args = ['-p', '--model', 옵션.model, '--permission-mode', 'auto', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose', ...무료크레딧.워커노력(옵션.model, 옵션.넘길), ...옵션.넘길];
    const 상태 = { 결과: null, is_error: false, 오류배열: '', 도구수: 0, 마지막글: '', session_id: null, 남은글: '', 막힘: null, 막힘사유: null, 지시문시도: false, 지시문보냄: false };
    let child;
    try {
      child = 띄우기(args, ['pipe', 'pipe', 'pipe']);
    } catch (e) {
      resolve({ ...상태, code: 1, 남은글: 가림(String(e?.message || e)) });
      return;
    }
    const initId = `init-${process.pid}-${Date.now()}`;
    const usageId = `usage-${process.pid}-${Date.now()}`;
    let 기다림 = initId;
    let 종료됨 = false;
    let 재인증자식 = null;
    let 시계 = null;
    const 시계걸기 = () => { clearTimeout(시계); 시계 = setTimeout(() => 막기('확인실패', `제어 응답이 ${제어대기ms / 1000}초 안에 오지 않았다`), 제어대기ms); };
    const 막기 = (종류, 사유) => {
      if (상태.막힘) return;
      상태.막힘 = 종류; 상태.막힘사유 = 사유; 기다림 = null; clearTimeout(시계);
      자식끄기(child);
      자식끄기(재인증자식);
    };
    const 쓰기 = o => { try { child.stdin.write(`${JSON.stringify(o)}\n`); } catch { 막기('확인실패', 'stdin에 쓰지 못했다'); } };
    let 버퍼 = '';
    let 오류글 = '';
    let 지시문쓰기시작 = false;
    let 지시문쓰기오류 = false;
    const 지시문확정 = () => {
      if (상태.지시문보냄 || 지시문쓰기오류 || 상태.막힘) return;
      상태.지시문보냄 = true;
      try { 지시문보냄직후(); } catch { /* 고정 기록 실패로 실행을 막지 않는다 */ }
    };
    const 줄처리 = line => {
      if (!line.trim()) return;
      let m;
      try { m = JSON.parse(line); } catch { 상태.남은글 += `${line}\n`; return; }
      if (상태.막힘) return;
      if (m.session_id && !상태.session_id) 상태.session_id = m.session_id;
      // 실행 중 안전망 — 구독 한도를 넘어 사용량 크레딧으로 넘어갔으면 곧바로 끊는다.
      if (m.type === 'rate_limit_event' && m.rate_limit_info?.isUsingOverage === true) { 막기('종량제', '실행 중 사용량 크레딧(종량제)으로 넘어갔다'); return; }
      // system/init은 제어 응답이나 재인증을 기다리는 동안에도 올 수 있어 기다림 분기보다 먼저 본다.
      if (m.type === 'system' && m.subtype === 'init' && m.apiKeySource && m.apiKeySource !== 'none') { 막기('인증', `API 키로 돈다(apiKeySource ${m.apiKeySource})`); return; }
      if (m.type === 'system' && m.subtype === 'init' && m.permissionMode != null && m.permissionMode !== 'auto') { 막기('권한', `권한 모드가 auto가 아니다(${m.permissionMode})`); return; }
      if (기다림) {
        if ((m.type === 'control_response' && m.response?.subtype === 'error' || m.type === 'result' && m.is_error)
            && 인증만료.test(line)) { 막기('인증', '구독 토큰 만료'); return; }
        if (m.type === 'system' || m.type === 'rate_limit_event') return; // 훅 · 상태 알림은 제어 응답보다 먼저 올 수 있다
        if (기다림 === '재인증' || m.type !== 'control_response' || m.response?.request_id !== 기다림) { 막기('확인실패', `제어 응답 대신 ${m.type || '알 수 없는'} 줄이 왔다`); return; }
        if (기다림 === initId) {
          const 초기걸림 = 기본오푸스.초기화점검(m, 계정);
          if (초기걸림) { 막기(초기걸림.종류, 초기걸림.사유); return; }
          기다림 = usageId; 시계걸기();
          쓰기({ type: 'control_request', request_id: usageId, request: { subtype: 'get_usage', skip_behaviors: true } });
          return;
        }
        const 걸림 = 기본오푸스.사용량점검(m, { 소진포함: 옵션.소진포함, 꺼짐확인: 기본오푸스.꺼짐읽기(계정) });
        기본오푸스.꺼짐적기(계정, m);
        if (걸림) { 막기(걸림.종류, 걸림.사유); return; }
        기다림 = '재인증'; clearTimeout(시계); // 재인증은 제 시간 제한(인증대기ms)을 따로 둔다
        // 지시문 직전에 같은 환경 · 같은 폴더로 auth status를 한 번 더 본다(앞 계정이 오래 일한 사이 다시 로그인된 폴더를 막는다).
        인증확인비동기(띄우기, { 자식받기: c => { 재인증자식 = c; } }).then(다시 => {
          // 한 바퀴 돌려 이미 도착한 실행 자식의 줄과 종료를 먼저 처리한 뒤 판정한다.
          setImmediate(() => {
            재인증자식 = null;
            if (상태.막힘 || child.exitCode != null || child.signalCode != null || 종료됨) return; // 종료는 close가 마무리한다
            const 다시걸림 = 기본오푸스.다시인증점검(다시, 계정);
            if (다시걸림) { 막기(다시걸림.종류, 다시걸림.사유); return; }
            // 닫힌 stdin에 쓰면 예외 없이 사라지므로 먼저 본다(자식 종료는 위에서 걸렀다).
            if (child.stdin.destroyed || child.stdin.writableEnded) { 막기('확인실패', '지시문을 보내기 전에 stdin이 닫혔다'); return; }
            // 부른 쪽의 마지막 확인(이 PC의 HEAD · 브랜치) — 까닭 글을 돌려주거나 던지면 지시문을 보내지 않고 차단으로 끝낸다.
            let 차단 = null;
            try { const v = 지시문보내기직전(); if (typeof v === 'string' && v) 차단 = v; } catch (e) { 차단 = `지시문을 보내기 직전 확인이 실패했다(${e?.message || e})`; }
            if (차단) { 막기('차단', 차단); return; }
            기다림 = null;
            지시문쓰기시작 = true;
            상태.지시문시도 = true;
            try {
              child.stdin.write(`${JSON.stringify({ type: 'user', session_id: '', parent_tool_use_id: null, message: { role: 'user', content: 지시문 } })}\n`, 'utf8', err => {
                if (err) { 지시문쓰기오류 = true; 막기('확인실패', 'stdin에 지시문을 쓰지 못했다'); return; }
                지시문확정();
              });
              child.stdin.end();
            } catch {
              지시문쓰기오류 = true;
              막기('확인실패', 'stdin에 지시문을 쓰지 못했다');
              return;
            }
          });
        });
        return;
      }
      if (m.type === 'assistant' && Array.isArray(m.message?.content)) {
        const 글들 = [];
        for (const b of m.message.content) {
          if (b?.type === 'text' && b.text) { 글들.push(b.text); process.stderr.write(`  ┊ ${짧게(가림(b.text))}\n`); }
          else if (b?.type === 'tool_use') { 상태.도구수++; process.stderr.write(`  ┊ [도구] ${가림(b.name)}\n`); }
        }
        if (글들.length) 상태.마지막글 = 가림(글들.join('\n'));
      } else if (m.type === 'result') {
        상태.결과 = 가림(typeof m.result === 'string' ? m.result : (m.result == null ? '' : JSON.stringify(m.result)));
        if (Array.isArray(m.errors)) 상태.오류배열 = 가림(m.errors.map(e => (typeof e === 'string' ? e : JSON.stringify(e))).join('\n'));
        상태.is_error = Boolean(m.is_error) || Boolean(m.subtype && m.subtype !== 'success');
        if (m.session_id) 상태.session_id = m.session_id;
      }
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', d => { 버퍼 += d; let i; while ((i = 버퍼.indexOf('\n')) >= 0) { 줄처리(버퍼.slice(0, i)); 버퍼 = 버퍼.slice(i + 1); } });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', d => { 오류글 += d; if (오류글.length > 20000) 오류글 = 오류글.slice(-20000); });
    child.stdin.on('error', () => {
      if (지시문쓰기시작 && !상태.지시문보냄) { 지시문쓰기오류 = true; 막기('확인실패', 'stdin에 지시문을 쓰지 못했다'); }
    });
    child.on('error', e => { 오류글 += `\n${e?.message || e}`; });
    child.on('close', code => {
      종료됨 = true;
      clearTimeout(시계);
      if (버퍼) 줄처리(버퍼);
      if (기다림 === '재인증') 막기('확인실패', '지시문을 보내기 전에 자식이 끝났다'); // 진행 중인 재인증 자식도 끈다
      resolve({ ...상태, code: code == null ? 1 : code, 남은글: 가림(`${상태.남은글}${오류글}`) });
    });
    시계걸기();
    쓰기({ type: 'control_request', request_id: initId, request: { subtype: 'initialize' } });
  });
}

// ── 인자 ─────────────────────────────────────────────────────────────
// 값을 받는 인자 바로 뒤의 낱말은 값이다(--지시문 --json 같은 모양을 잘못 떼지 않는다).
const 값받는인자 = new Set(['--model', '--지시문', '--작업폴더', '--시간한도', '--슬롯', '--슬롯범위', '--크레딧임박일', '--동기화경로']);

function 인자읽기(argv) {
  const 옵션 = { model: 'claude-opus-5-6', 지시문: null, 작업폴더: null, 넘길: [], 소진포함: false, 점검: false, json: false, 로컬대체: false, 유지: false, 시간한도: 기본시간한도초, 슬롯: null, 슬롯범위: null,
    크레딧: false, 구독만: false, 크레딧임박일: null, 동기화경로: [], 기억안함: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { 옵션.넘길 = argv.slice(i + 1); break; }
    const 값 = () => { if (i + 1 >= argv.length) throw new 인자오류(`${a} 뒤에 값이 없다`); return argv[++i]; };
    if (a === '--model') 옵션.model = 값();
    else if (a === '--지시문') 옵션.지시문 = 값();
    else if (a === '--작업폴더') 옵션.작업폴더 = 값();
    else if (a === '--100포함') 옵션.소진포함 = true;
    else if (a === '--점검') 옵션.점검 = true;
    else if (a === '--json') 옵션.json = true;
    else if (a === '--로컬대체') 옵션.로컬대체 = true;
    else if (a === '--기억안함') 옵션.기억안함 = true;
    else if (a === '--유지') 옵션.유지 = true;
    else if (a === '--시간한도') {
      const 초 = Number(값());
      if (!Number.isInteger(초) || 초 < 60 || 초 > 21600) throw new 인자오류('--시간한도는 60~21600 사이의 정수(초)여야 한다');
      옵션.시간한도 = 초;
      옵션.시간한도명시 = true;
    } else if (a === '--슬롯') {
      if (옵션.슬롯 != null) throw new 인자오류('--슬롯을 두 번 줄 수 없다(하나만 준다)');
      const v = 값();
      try { 옵션.슬롯 = 슬롯번호확인(v); } catch { throw new 인자오류(`--슬롯은 1~${최대슬롯수} 사이의 정수여야 한다`); }
    } else if (a === '--슬롯범위') {
      if (옵션.슬롯범위) throw new 인자오류('--슬롯범위를 두 번 줄 수 없다(하나만 준다)');
      옵션.슬롯범위 = 슬롯범위읽기(값(), '--슬롯범위');
    } else if (a === '--크레딧' || a === '--크레딧만') 옵션.크레딧 = true;
    else if (a === '--구독만' || a === '--크레딧안씀') 옵션.구독만 = true;
    else if (a === '--크레딧임박일') { const v = 값(); try { 옵션.크레딧임박일 = 무료크레딧.임박일값(v); } catch (e) { throw new 인자오류(e.message); } }
    else if (a === '--동기화경로') { const v = 값(); try { 옵션.동기화경로.push(...라우팅장부.동기화경로풀기(v)); } catch (e) { throw new 인자오류(e.message); } }
    else throw new 인자오류(`모르는 인자: ${a}`);
  }
  if (옵션.슬롯 != null && 옵션.슬롯범위) throw new 인자오류('--슬롯과 --슬롯범위는 함께 쓰지 않는다(하나만 준다)');
  if (옵션.json && !옵션.점검) throw new 인자오류('--json은 --점검과 함께 쓴다');
  if (옵션.크레딧 && 옵션.구독만) throw new 인자오류('--크레딧과 --구독만은 함께 쓸 수 없다');
  if (옵션.크레딧 && 무료크레딧.페이블인가(옵션.model)) throw new 인자오류('Fable 모델은 API 크레딧으로 돌리지 않는다(--크레딧과 함께 쓸 수 없다)');
  if (기본오푸스.넘길인자검사(옵션.넘길)) {
    if (옵션.크레딧) throw new 인자오류('--크레딧은 --resume과 함께 쓸 수 없다');
    throw new 인자오류('--resume/-r은 원격에서 쓸 수 없다(서버의 새 작업 폴더에는 앞 세션 기록이 없다) · '
      + '이 PC에서 node tools/오푸스워커.js -- --resume <세션 ID>로 부른다');
  }
  return 옵션;
}

/** 8슬롯 서버의 슬롯 수(claude-worker-1..8). */
const 최대슬롯수 = 8;
/**
 * 슬롯 범위 글(「시작-끝」 · 예: 1-2, 3-4, 5-8)을 { 시작, 끝 }으로 읽는다. 1 <= 시작 <= 끝 <= 최대슬롯수가 아니면 인자오류(종료 2).
 * 한 슬롯만이면 「3」이나 「3-3」도 받는다.
 */
function 슬롯범위읽기(글, 이름 = '--슬롯범위') {
  const m = /^\s*([1-9]\d*)\s*(?:-\s*([1-9]\d*)\s*)?$/.exec(String(글 ?? ''));
  const 시작 = m ? Number(m[1]) : NaN, 끝 = m ? Number(m[2] ?? m[1]) : NaN;
  if (!m || !(시작 >= 1 && 시작 <= 끝 && 끝 <= 최대슬롯수)) throw new 인자오류(`${이름}는 「시작-끝」(1 <= 시작 <= 끝 <= ${최대슬롯수}) 꼴이어야 한다: ${글}`);
  return { 시작, 끝 };
}
/** 범위 안의 슬롯 번호들(차례대로). */
const 범위슬롯들 = 범위 => Array.from({ length: 범위.끝 - 범위.시작 + 1 }, (_, i) => 범위.시작 + i);
/**
 * 실시간 호출(인자 · 환경변수 없음)의 기본 슬롯 풀 — 1~8 전체를 함께 쓴다(유호님 2026-12-10).
 * 고르는 차례(실시간기본순서)는 5~8번이 먼저이고, 5~8번이 모두 쓰는 중일 때만 origin-build 2트랙 예약 몫(1-2 SHIFT · 3-4 엔터)을
 * 4 → 3 → 2 → 1번 역순으로 빌린다. 2트랙 예약 쪽은 SYNK_REMOTE_ALLOWED_SLOT_RANGE 강제 상한으로 자기 범위만 본다.
 */
const 실시간기본범위 = Object.freeze({ 시작: 1, 끝: 최대슬롯수 });
const 실시간우선시작 = 5;
const 실시간기본순서 = Object.freeze([
  ...Array.from({ length: 최대슬롯수 - 실시간우선시작 + 1 }, (_, i) => 실시간우선시작 + i),
  ...Array.from({ length: 실시간우선시작 - 1 }, (_, i) => 실시간우선시작 - 1 - i),
]);
if (실시간기본순서.length !== 최대슬롯수 || new Set(실시간기본순서).size !== 최대슬롯수) throw new Error('실시간기본순서가 최대슬롯수와 맞지 않는다');
const 범위글 = r => `${r.시작}-${r.끝}`;
const 환경범위 = (env, 이름) => {
  const v = env?.[이름];
  return v == null || String(v).trim() === '' ? null : 슬롯범위읽기(v, 이름);
};
/**
 * 슬롯 범위를 정한다(종료 2 오류는 인자오류).
 * - SYNK_REMOTE_ALLOWED_SLOT_RANGE(2트랙 예약이 건 강제 상한)가 있으면 명시 --슬롯 · --슬롯범위 · SYNK_REMOTE_SLOT_RANGE가 그 밖이면 거절하고, 모두 없으면 그 범위를 쓴다(P1-15).
 * - 명시 인자가 없으면 SYNK_REMOTE_SLOT_RANGE를 기본 범위로 쓴다 — --슬롯범위가 늘 이기고, --슬롯을 직접 주면 환경변수 범위는 보지 않는다.
 * - 아무것도 없으면 실시간 기본 1-8(슬롯범위기본: true — 5~8번 우선, 꽉 차면 4 → 3 → 2 → 1번 역순으로 빌린다.
 *   8슬롯이 준비되지 않았거나 임대 장부가 없으면 예전 단일 슬롯으로 돈다).
 * 환경변수 글이 잘못됐으면 인자오류 — 다른 줄기의 슬롯을 침범하지 않게 조용히 넘기지 않는다.
 */
function 슬롯범위정하기(옵션, env = process.env) {
  const 허용 = 환경범위(env, 'SYNK_REMOTE_ALLOWED_SLOT_RANGE');
  const 안 = r => !허용 || (r.시작 >= 허용.시작 && r.끝 <= 허용.끝);
  if (옵션.슬롯 != null) {
    if (!안({ 시작: 옵션.슬롯, 끝: 옵션.슬롯 })) throw new 인자오류(`--슬롯 ${옵션.슬롯}은 이 예약의 허용 슬롯 범위(SYNK_REMOTE_ALLOWED_SLOT_RANGE=${범위글(허용)}) 밖이다`);
    return 옵션;
  }
  if (옵션.슬롯범위) {
    if (!안(옵션.슬롯범위)) throw new 인자오류(`--슬롯범위 ${범위글(옵션.슬롯범위)}는 이 예약의 허용 슬롯 범위(SYNK_REMOTE_ALLOWED_SLOT_RANGE=${범위글(허용)})를 벗어난다`);
    return 옵션;
  }
  const 환경 = 환경범위(env, 'SYNK_REMOTE_SLOT_RANGE');
  if (환경) {
    if (!안(환경)) throw new 인자오류(`SYNK_REMOTE_SLOT_RANGE=${범위글(환경)}는 허용 슬롯 범위(SYNK_REMOTE_ALLOWED_SLOT_RANGE=${범위글(허용)})를 벗어난다`);
    return { ...옵션, 슬롯범위: 환경 };
  }
  if (허용) return { ...옵션, 슬롯범위: 허용 };
  return { ...옵션, 슬롯범위: { ...실시간기본범위 }, 슬롯범위기본: true };
}
/** --시간한도를 주지 않았으면 SYNK_REMOTE_TIMEOUT_SEC(60~21600초)를 기본으로 쓴다. 잘못된 값은 인자오류(종료 2). */
function 시간한도정하기(옵션, env = process.env) {
  if (옵션.시간한도명시) return 옵션;
  const v = env?.SYNK_REMOTE_TIMEOUT_SEC;
  if (v == null || String(v).trim() === '') return 옵션;
  const 초 = Number(String(v).trim());
  if (!Number.isInteger(초) || 초 < 60 || 초 > 21600) throw new 인자오류(`SYNK_REMOTE_TIMEOUT_SEC는 60~21600 사이의 정수(초)여야 한다: ${v}`);
  return { ...옵션, 시간한도: 초 };
}

/**
 * 진짜 전달 경계 `--`의 자리. 앞에서부터 차례로 읽어 값을 받는 인자의 값(예: `--지시문 --`)은 경계로 보지 않는다. 없으면 -1.
 * 덧값인자는 이 파일 밖(오푸스워커)에서만 값을 받는 인자다(로컬실행이 받는 인자에 --로컬사유가 들어 있다).
 */
function 전달경계(argv, 덧값인자 = []) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--') return i;
    if (값받는인자.has(argv[i]) || 덧값인자.includes(argv[i])) i += 1;
  }
  return -1;
}

/** 이 PC에서 대신 돌 때 넘길 인자 — 원격에만 뜻이 있는 것을 뺀다(값을 받는 인자는 값까지). `--` 뒤는 그대로 둔다. */
function 로컬인자(argv) {
  const 끝 = 전달경계(argv);
  const 앞 = 끝 < 0 ? argv : argv.slice(0, 끝);
  const 남김 = [];
  for (let i = 0; i < 앞.length; i++) {
    const 조각 = 값받는인자.has(앞[i]) ? 앞.slice(i, i + 2) : [앞[i]];
    if (!['--로컬대체', '--유지', '--시간한도', '--슬롯', '--슬롯범위', '--동기화경로'].includes(앞[i])) 남김.push(...조각);
    i += 조각.length - 1;
  }
  return [...남김, ...(끝 < 0 ? [] : argv.slice(끝))];
}

/** `--` 앞의 --지시문 <파일>을 뺀다 — 카드가 실린 글을 임시 파일로 넘길 때 원본 파일이 다시 읽히지 않게. */
function 지시문인자빼기(argv) {
  const 끝 = 전달경계(argv);
  const 앞 = 끝 < 0 ? argv : argv.slice(0, 끝);
  const 남김 = [];
  for (let i = 0; i < 앞.length; i++) {
    if (앞[i] === '--지시문') { i += 1; continue; }
    const 조각 = 값받는인자.has(앞[i]) ? 앞.slice(i, i + 2) : [앞[i]];
    남김.push(...조각);
    i += 조각.length - 1;
  }
  return [...남김, ...(끝 < 0 ? [] : argv.slice(끝))];
}

/** 이 PC의 오푸스워커로 대신 돈다. stdin은 이미 읽었으므로 그 글을 나만 읽는 임시 파일로 넘기고 끝나면 지운다. */
async function 로컬실행(argv, env, { 원래글, 지시문파일 = null, 오푸스 = 기본오푸스, 요청모드덧 = null, 시작ms덧 = null, 대체상세 = null }) {
  // 이 PC에서 대신 돌 때는 오푸스워커가 다시 서버로 보내지 않게 로컬로 못 박는다(무한 재귀 방지).
  const 로컬env = { ...env, SYNK_OPUS_LOCAL: '1' };
  // 라우팅 장부에 원격→로컬 대체로 남게 사유를 CLI 플래그로 붙인다(환경변수로는 넘기지 않는다 · CA2 · CA3). `--` 앞에만 붙인다.
  const 끝 = 전달경계(argv, ['--로컬사유']);
  if (!(끝 < 0 ? argv : argv.slice(0, 끝)).includes('--로컬사유')) argv = ['--로컬사유', 'fallback', ...argv];
  // 직접 원격오푸스워커 호출의 폴백은 장부 한 줄에 요청 모드(remote-direct)와 원격 대기까지 합친 시간을 남기게 덧으로 넘긴다(GB14 · 환경변수 아님).
  const 장부덧 = 요청모드덧 ? { 요청모드덧, ...(대체상세 ? { 대체상세 } : {}), ...(Number.isFinite(시작ms덧) ? { 시작ms덧 } : {}) } : null;
  const 부르기 = (a) => (장부덧 ? 오푸스.실행(a, 로컬env, 장부덧) : 오푸스.실행(a, 로컬env));
  if (지시문파일) return 부르기(argv);
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-opus-prompt-'));
  try {
    const 파일 = path.join(방, 'prompt.md');
    fs.writeFileSync(파일, 원래글, { flag: 'wx', mode: 0o600 });
    return await 부르기(['--지시문', 파일, ...argv]);
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
}

// ── 경로 ─────────────────────────────────────────────────────────────
const 막은폴더 = new Set(['.git', 'node_modules', '.tmp']);

/** 비밀일 수 있는 파일 이름이면 true. 경로의 어느 칸이든 걸리면 막는다. */
function 비밀경로(rel) {
  return String(rel).normalize('NFC').toLowerCase().split('/').some(s =>
    s === '.env' || s.startsWith('.env.') || s === '.credentials.json' || s === '.claude.json' || s === '.clasprc.json'
    || s === '로그인.txt' || s.includes('비밀번호') || s.includes('password') || s.endsWith('.pem') || s.endsWith('.key') || s === 'secrets'
    || 자격설정파일.has(s));
}
// 패키지 · 저장소 · 도커 로그인을 담는 표준 설정 파일(v3 GPT GD3).
const 자격설정파일 = new Set(['.npmrc', '.pypirc', '.netrc', '.git-credentials', '.dockercfg']);

const 막은폴더경로 = rel => String(rel).toLowerCase().split('/').some(s => 막은폴더.has(s));

/** 서버가 준 경로를 이 PC에 써도 되는지 본다. 안 되면 던진다. */
function 받을경로검사(rel) {
  if (typeof rel !== 'string' || rel.includes('\\')) throw new Error(`허용되지 않는 경로다: ${JSON.stringify(rel)}`);
  if (안전상대경로(rel) !== rel) throw new Error(`앞뒤 공백이 있는 경로다: ${JSON.stringify(rel)}`);
  for (const s of rel.split('/')) {
    // Windows가 다른 이름으로 푸는 모양(대체 스트림 a:b · 끝 점/공백 · 8.3 짧은 이름 · 장치 이름)도 막는다.
    if (/[\x00-\x1f<>:"|?*]/.test(s) || /[. ]$/.test(s) || /^git~\d+$/i.test(s) || /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(s)) {
      throw new Error(`Windows에서 안전하지 않은 경로다: ${JSON.stringify(rel)}`);
    }
  }
  if (막은폴더경로(rel)) throw new Error(`막은 폴더의 경로다(.git · node_modules · .tmp): ${rel}`);
  if (비밀경로(rel)) throw new Error(`비밀 파일일 수 있는 이름이다: ${rel}`);
  return rel;
}

/** 뿌리 아래 부모 폴더가 모두 진짜 폴더인지 본다. 심볼릭 링크 · 정션 · 파일이 끼면 그 까닭, 없으면 null. */
function 부모걸림(뿌리, rel) {
  let 자리 = 뿌리;
  for (const s of rel.split('/').slice(0, -1)) {
    자리 = path.join(자리, s);
    let st;
    try { st = fs.lstatSync(자리); } catch (e) { if (e.code === 'ENOENT') return null; return e.code; }
    if (st.isSymbolicLink()) return '부모 경로에 심볼릭 링크나 정션이 있다';
    if (!st.isDirectory()) return '부모 경로가 폴더가 아니다';
  }
  return null;
}

/** 파일 하나의 지금 상태 — 없으면 '없음', 보통 파일이면 sha256, 그 밖이면 '다름:…'. */
function 지금상태(뿌리, rel) {
  if (부모걸림(뿌리, rel)) return '다름:부모';
  const p = path.join(뿌리, ...rel.split('/'));
  let st;
  try { st = fs.lstatSync(p); } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return 부모걸림(뿌리, rel) ? '다름:부모' : '없음';
    throw e;
  }
  if (st.isSymbolicLink()) return '다름:링크';
  if (!st.isFile()) return '다름:폴더';
  try { return 해시(fs.readFileSync(p)); } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return 부모걸림(뿌리, rel) ? '다름:부모' : '없음';
    throw e;
  }
}

const Go임계숫자 = (값, 기본) => {
  if (값 == null || String(값).trim() === '') return 기본;
  const n = Number(String(값).trim());
  return Number.isInteger(n) && n >= 0 ? n : 기본;
};

const Go안전상대경로인가 = rel => {
  if (typeof rel !== 'string' || !rel || rel.includes('\0') || rel.includes('\\') || rel.startsWith('/')) return false;
  if (process.platform === 'win32' && /^[A-Za-z]:/.test(rel)) return false;
  for (const s of rel.split('/')) {
    if (!s || s === '.' || s === '..') return false;
    if (process.platform === 'win32' && s.includes(':')) return false;
  }
  return true;
};

/**
 * 여러 경로의 지금 상태(Map(경로 → sha256 | '없음' | '다름:…'))를 한 번에 구한다.
 * Go를 쓰지 않을 조건(비활성 · 미설치 · 모의 readFileSync · 임계 미만)에서는 2패스로 나누지 않고
 * 기존 지금상태(뿌리, rel)를 파일별로 바로 호출해 검사 사이 삭제된 파일의 ENOENT 예외를 막는다(GB3).
 * Go 경로에서도 부모 경로(링크 · 비폴더)와 대상 lstat(링크 · 폴더 · 없음)을 먼저 확정해
 * 내부 심볼릭 링크나 폴더를 Go로 넘기지 않으며, Go 누락 · 오류 · 폴백 시에도 지금상태로 안전하게 마무리한다.
 */
function 지금상태들일괄(뿌리, 경로들, {
  env = process.env,
  엔진 = 원격고속엔진,
  최소파일수 = Go임계숫자(env?.SYNK_REMOTE_OPS_GO_HASH_MIN_FILES, 기본Go해시최소파일수),
  최소바이트 = Go임계숫자(env?.SYNK_REMOTE_OPS_GO_HASH_MIN_BYTES, 기본Go해시최소바이트),
  강제Go = false,
} = {}) {
  const 결과 = new Map();
  if (!Array.isArray(경로들) || !경로들.length) return 결과;

  const 고유경로 = [];
  const 본경로 = new Set();
  for (const rel of 경로들) {
    if (본경로.has(rel)) continue;
    본경로.add(rel);
    고유경로.push(rel);
  }

  const Go가능 = Boolean(
    엔진 && typeof 엔진.batchHash === 'function'
    && env?.SYNK_REMOTE_OPS_GO !== '0'
    && fs.readFileSync === 기본파일읽기
    && (강제Go || 고유경로.length >= 최소파일수 || 고유경로.length >= 8),
  );

  if (!Go가능) {
    for (const rel of 고유경로) 결과.set(rel, 지금상태(뿌리, rel));
    return 결과;
  }

  const 부모캐시 = new Map([['', 'ok']]);
  const 부모캐시무효화 = 칸들 => {
    for (let i = 1; i <= 칸들.length; i++) 부모캐시.delete(칸들.slice(0, i).join('/'));
  };
  const 부모검사 = 칸들 => {
    if (!칸들.length) return 'ok';
    const 열쇠 = 칸들.join('/');
    if (부모캐시.has(열쇠)) return 부모캐시.get(열쇠);
    const 앞 = 부모검사(칸들.slice(0, -1));
    if (앞 !== 'ok') {
      if (앞 === 'bad') 부모캐시.set(열쇠, 'bad');
      return 앞;
    }
    let st;
    try { st = fs.lstatSync(path.join(뿌리, ...칸들)); } catch (e) {
      // ENOENT · ENOTDIR 시 캐시된 상위 부모 상태를 믿지 않고 호출부가 지금상태로 직접 재판정한다(GA3 · CA3).
      if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return 'recheck';
      부모캐시.set(열쇠, 'bad');
      return 'bad';
    }
    const 판정 = st.isSymbolicLink() || !st.isDirectory() ? 'bad' : 'ok';
    부모캐시.set(열쇠, 판정);
    return 판정;
  };

  const Go후보 = [];
  let 후보바이트 = 0;

  for (const rel of 고유경로) {
    if (!Go안전상대경로인가(rel)) {
      결과.set(rel, 지금상태(뿌리, rel));
      continue;
    }
    const 칸들 = rel.split('/');
    const 부모칸들 = 칸들.slice(0, -1);
    const 부모판정 = 부모검사(부모칸들);
    if (부모판정 === 'bad') { 결과.set(rel, '다름:부모'); continue; }
    if (부모판정 === 'recheck') {
      부모캐시무효화(부모칸들);
      결과.set(rel, 지금상태(뿌리, rel));
      continue;
    }
    const 자리 = path.join(뿌리, ...칸들);
    let st;
    try { st = fs.lstatSync(자리); } catch (e) {
      if (e.code === 'ENOENT' || e.code === 'ENOTDIR') {
        부모캐시무효화(부모칸들);
        결과.set(rel, 지금상태(뿌리, rel));
        continue;
      }
      throw e;
    }
    if (st.isSymbolicLink()) { 결과.set(rel, '다름:링크'); continue; }
    if (!st.isFile()) { 결과.set(rel, '다름:폴더'); continue; }
    결과.set(rel, null); // 입력 순서 보존용 자리 예약
    Go후보.push({ rel, 자리 });
    후보바이트 += st.size;
  }

  const Go조건 = Boolean(
    Go후보.length
    && (강제Go || Go후보.length >= 최소파일수 || (Go후보.length >= 8 && 후보바이트 >= 최소바이트)),
  );

  if (!Go조건) {
    // 임계 미달로 Go를 부르지 않을 때도 스캔 직후 대상이나 부모가 심볼릭 링크·폴더로 바뀔 수 있으므로
    // 읽기 직전에 지금상태(뿌리, rel)로 부모와 대상 파일 유형을 재확인한다(r2 GA1).
    for (const { rel } of Go후보) {
      결과.set(rel, 지금상태(뿌리, rel));
    }
    return 결과;
  }

  let go결과맵 = null;
  let 답 = null;
  try {
    답 = 엔진.batchHash({ root: 뿌리, paths: Go후보.map(x => x.rel), workers: 8 }, { env });
  } catch { 답 = null; }
  if (답 && 답.ok === true && Array.isArray(답.files)) {
    go결과맵 = new Map();
    for (const f of 답.files) {
      if (!f || typeof f.path !== 'string') continue;
      // exists: false는 부모가 파일로 바뀐 경우(다름:부모)와 실제 삭제(없음)를 구분해야 하므로
      // 캐시 없이 지금상태(뿌리, rel)로 재판정한다(GA3 · CA3).
      if (f.exists === true && !f.error
        && Number.isInteger(f.size) && f.size >= 0 && 해시64꼴.test(String(f.sha256 || ''))) {
        go결과맵.set(f.path, f.sha256);
      }
    }
  }

  for (const { rel } of Go후보) {
    if (go결과맵 && go결과맵.has(rel)) {
      결과.set(rel, go결과맵.get(rel));
    } else {
      // Go 실패 · 누락 · exists: false · 오류 항목은 캐시 없이 지금상태로 직접 재판정한다(GB3 · GA3 · CA3).
      결과.set(rel, 지금상태(뿌리, rel));
    }
  }

  return 결과;
}

// ── 이 PC의 git ──────────────────────────────────────────────────────
function git(cwd, args, { input, 허용실패 = false } = {}) {
  const env = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete env[k];
  const r = spawnSync('git', ['-c', 'core.quotePath=false', ...args], { cwd, env, input, encoding: 'utf8', windowsHide: true, maxBuffer: 256 * MiB, timeout: 300000 });
  if (r.error || r.status !== 0) {
    if (허용실패) return null;
    throw new Error(`git ${args[0]} 실패: ${짧게(r.error?.message || r.stderr || r.status, 300)}`);
  }
  return r.stdout;
}

/** 지금 HEAD 커밋(못 읽으면 null). */
const 지금머리 = 폴더 => git(폴더, ['rev-parse', '--verify', 'HEAD^{commit}'], { 허용실패: true })?.trim() || null;

/** 지금 HEAD의 브랜치와 커밋을 함께 — 「refs/heads/x@<커밋>」(브랜치가 아니면 「DETACHED@<커밋>」). 커밋을 못 읽으면 null. 같은 커밋의 다른 브랜치로 옮겨도 달라진다. */
function 지금헤드지문(폴더) {
  const 머리 = 지금머리(폴더);
  if (!머리) return null;
  const ref = git(폴더, ['symbolic-ref', '--quiet', 'HEAD'], { 허용실패: true })?.trim() || 'DETACHED';
  return `${ref}@${머리}`;
}

/** 작업 폴더의 git 자리 — { 뿌리, 머리, 앞길, 지문 }. git 저장소가 아니면 null. 앞길은 뿌리에서 작업 폴더까지의 상대 경로, 지문은 지금헤드지문이다. */
function 저장소자리(폴더) {
  try { if (!fs.statSync(폴더).isDirectory()) return null; } catch { return null; }
  const 뿌리 = git(폴더, ['rev-parse', '--show-toplevel'], { 허용실패: true })?.trim();
  const 머리 = git(폴더, ['rev-parse', '--verify', 'HEAD^{commit}'], { 허용실패: true })?.trim();
  if (!뿌리 || !/^[0-9a-f]{40,64}$/.test(머리 || '')) return null;
  const ref = git(폴더, ['symbolic-ref', '--quiet', 'HEAD'], { 허용실패: true })?.trim() || 'DETACHED';
  return { 뿌리: path.resolve(뿌리), 머리, 앞길: git(폴더, ['rev-parse', '--show-prefix']).trim().replace(/\/$/, ''), 지문: `${ref}@${머리}` };
}

const 글0나누기 = s => s.split('\0').filter(Boolean);

/**
 * 이 PC의 미커밋 변경을 찍는다 — { 상태들: Map(경로 → sha256 | '없음' | '다름:…'), 보낼: [{ path, buf, mode, 강제 }], 지울: [경로], 제외: [{ path, 까닭 }] }.
 * 제외한 경로는 보내지 않았으므로, 나중에 서버가 그 경로를 바꿔 오면 충돌로 본다.
 * git이 지웠다(D)고 보는 추적 파일의 자리에 폴더가 생겼거나(entry → entry/child.txt) 부모가 파일로 바뀌었으면(d/x → d) 그 추적 파일은 지울 것으로 보낸다
 * — 서버가 먼저 지우고 새 파일을 써 파일 ↔ 폴더 치환을 그대로 옮긴다.
 * 파일은 링크를 따라가지 않고 열어(O_NOFOLLOW) 연 그 핸들로 확인하고 읽는다 — 확인과 읽기 사이에 링크로 바꿔치기해도 밖을 읽지 않는다.
 * 강제: 인덱스에 새로 올렸지만 .gitignore에 걸리는 파일(git add -f) — 서버의 기준 커밋에도 git add -f로 넣는다.
 */
function 로컬스냅샷(뿌리, { 동기화경로 = null, 경로선택 = null, 원래글 = "", env = process.env } = {}) {
  // 호출자가 명시한 --동기화경로 전송 범위 제한은 SYNK_LOAD_GUARD=off여도 유지한다(r2 GA2).
  const 상태들 = new Map();
  const 보낼 = [], 지울 = [], 제외 = [];
  let 전체 = 0;
  const 표들 = new Map(); // 경로 → 앞 두 글자(XY)들
  for (const x of 글0나누기(git(뿌리, ['status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all']))) {
    const p = x.slice(3);
    표들.set(p, [...(표들.get(p) || []), x.slice(0, 2)]);
  }
  let realRoot = null;
  try { realRoot = fs.realpathSync(뿌리); } catch { /* 아래에서 경로마다 다시 본다 */ }
  const 안인가 = 자리 => {
    if (!realRoot) return false;
    const r = fs.realpathSync(자리);
    const [가, 나] = process.platform === 'win32' ? [r.toLowerCase(), realRoot.toLowerCase()] : [r, realRoot];
    return 가.startsWith(나.endsWith(path.sep) ? 나 : 나 + path.sep);
  };
  const 새로올림 = [];
  let 인덱스모드표 = null;
  const 인덱스모드 = () => {
    if (!인덱스모드표) {
      인덱스모드표 = new Map();
      for (const 줄 of 글0나누기(git(뿌리, ['ls-files', '-s', '-z']))) {
        const 탭 = 줄.indexOf('\t');
        const [모드, , 단계] = 줄.slice(0, 탭).split(' ');
        if (단계 === '0') 인덱스모드표.set(줄.slice(탭 + 1), 모드);
      }
    }
    return 인덱스모드표;
  };
  for (const [p, 표] of 표들) {
    // --동기화경로를 주면 그 밖의 미커밋은 보내지 않고 제외(충돌 보호)에 남긴다(3-2-1 · 미지정이면 그대로).
    if (라우팅장부.별도산출물(p, 표, 원래글, 동기화경로, env)) { 제외.push({ path: p, 까닭: '다른 작업의 미추적 미디어' }); continue; }
    if (경로선택 && !경로선택(p)) { 제외.push({ path: p, 까닭: '스마트 가드' }); continue; }
    if (!라우팅장부.동기화경로안(p, 동기화경로)) { 제외.push({ path: p, 까닭: '동기화경로 밖' }); continue; }
    if (막은폴더경로(p)) { 제외.push({ path: p, 까닭: '막은 폴더' }); continue; }
    if (비밀경로(p)) { 제외.push({ path: p, 까닭: '비밀 파일 이름' }); continue; }
    if (p.endsWith('/')) { 제외.push({ path: p, 까닭: '안에 든 다른 git 저장소' }); continue; }
    const 지운추적 = 표.some(xy => xy[0] === 'D' || xy[1] === 'D');
    const 부모 = 부모걸림(뿌리, p);
    if (부모) {
      // 부모가 파일로 바뀐 추적 파일(d/x → 파일 d)은 지울 것이다. 부모가 링크면 그대로 뺀다.
      if (지운추적 && 부모 === '부모 경로가 폴더가 아니다') { 지울.push(p); 상태들.set(p, 지금상태(뿌리, p)); continue; }
      제외.push({ path: p, 까닭: '부모 경로의 링크' }); continue;
    }
    const 자리 = path.join(뿌리, ...p.split('/'));
    let st = null;
    try { st = fs.lstatSync(자리); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (!st) { 상태들.set(p, '없음'); 지울.push(p); continue; }
    // Windows에서 대소문자만 바꾼 이름(Name.txt → name.txt) — lstat은 새 이름의 파일을 읽지만 옛 대소문자 이름은 디스크에 없다(v3 GPT GD7).
    if (지운추적 && process.platform === 'win32' && !실제이름있음(뿌리, p)) { 상태들.set(p, '없음'); 지울.push(p); continue; }
    if (st.isSymbolicLink()) { 제외.push({ path: p, 까닭: '심볼릭 링크' }); continue; }
    if (st.isDirectory() && 지운추적) { 지울.push(p); 상태들.set(p, '다름:폴더'); continue; } // 추적 파일 entry → 폴더 entry/
    if (!st.isFile()) { 제외.push({ path: p, 까닭: '보통 파일이 아님' }); continue; }
    let fd;
    try { fd = fs.openSync(자리, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0)); } catch (e) {
      if (e.code === 'ELOOP') { 제외.push({ path: p, 까닭: '심볼릭 링크' }); continue; }
      throw e;
    }
    let buf, 실행;
    try {
      const fst = fs.fstatSync(fd);
      if (!fst.isFile()) { 제외.push({ path: p, 까닭: '보통 파일이 아님' }); continue; }
      if (fst.size > 보낼파일최대) { 제외.push({ path: p, 까닭: '10 MiB 초과' }); continue; }
      // Windows에는 O_NOFOLLOW가 없다 — 실제 경로가 저장소 안인지도 본다.
      if (!안인가(자리)) { 제외.push({ path: p, 까닭: '부모 경로의 링크' }); continue; }
      buf = fs.readFileSync(fd);
      실행 = (fst.mode & 0o111) !== 0;
    } finally { fs.closeSync(fd); }
    if (buf.length > 보낼파일최대) { 제외.push({ path: p, 까닭: '10 MiB 초과' }); continue; }
    전체 += buf.length;
    if (전체 > 보낼전체최대) throw new Error('보낼 미커밋 변경이 모두 합쳐 100 MiB를 넘는다');
    상태들.set(p, 해시(buf));
    // 실행 비트를 양쪽(100755 · 100644)으로 모두 보낸다 — HEAD의 실행 파일에서 비트를 뺀 것도 서버에 옮긴다(v3 GPT GD6).
    // Windows 파일에는 실행 비트가 없어 인덱스의 모드를 따른다(인덱스에 없으면 보통 파일).
    const 모드 = process.platform === 'win32' ? (인덱스모드().get(p) === '100755' ? '100755' : '100644') : (실행 ? '100755' : '100644');
    const f = { path: p, buf, mode: 모드, 강제: false };
    보낼.push(f);
    if (표.some(xy => xy[0] === 'A')) 새로올림.push(f);
  }
  // 인덱스에 새로 올린 파일 가운데 .gitignore에 걸리는 것(git add -f로 올린 것) — 없으면 check-ignore가 1로 끝난다.
  if (새로올림.length) {
    const 걸림 = git(뿌리, ['check-ignore', '--no-index', '-z', '--stdin'], { input: `${새로올림.map(f => f.path).join('\0')}\0`, 허용실패: true });
    const 무시 = new Set(글0나누기(걸림 || ''));
    for (const f of 새로올림) f.강제 = 무시.has(f.path);
  }
  return { 상태들, 보낼, 지울, 제외 };
}

const 접기 = p => String(p).normalize('NFC').toLowerCase().replace(/\/$/, '');

/** 부모 자리를 막고 있는 보통 파일의 상대 경로. 링크거나 막은 것이 없으면 null. */
function 막은조상파일(뿌리, rel) {
  const 칸 = rel.split('/');
  for (let i = 1; i < 칸.length; i++) {
    const p = 칸.slice(0, i).join('/');
    let st;
    try { st = fs.lstatSync(path.join(뿌리, ...칸.slice(0, i))); } catch { return null; }
    if (st.isSymbolicLink()) return null;
    if (!st.isDirectory()) return st.isFile() ? p : null;
  }
  return null;
}

/** 폴더 안의 것이 모두 지울 파일(과 그것만 든 폴더)인가. 무시된 파일이나 링크가 하나라도 있으면 거짓. */
function 모두삭제될폴더(뿌리, rel, 삭제들) {
  return fs.readdirSync(path.join(뿌리, ...rel.split('/')), { withFileTypes: true }).every(e => {
    const p = `${rel}/${e.name}`;
    if (e.isSymbolicLink()) return false;
    return e.isDirectory() ? 모두삭제될폴더(뿌리, p, 삭제들) : e.isFile() && 삭제들.has(p);
  });
}

/** 대소문자만 다른 이름 바꾸기 쌍 — Map(경로 → 짝 경로). 같은 접은 이름에 D 하나와 A 하나가 있고 이름이 다를 때만(묶음검사가 그 밖은 거절한다). */
function 대소문자쌍(항목들) {
  const 무리 = new Map();
  for (const f of 항목들) { const k = 접기(f.path); 무리.set(k, [...(무리.get(k) || []), f]); }
  const 쌍 = new Map();
  for (const fs2 of 무리.values()) {
    if (fs2.length !== 2) continue;
    const d = fs2.find(f => f.status === 'D'), a = fs2.find(f => f.status === 'A');
    if (d && a && d.path !== a.path) { 쌍.set(d.path, a.path); 쌍.set(a.path, d.path); }
  }
  return 쌍;
}

/**
 * 뿌리부터 모든 부모 폴더와 마지막 이름까지 정확히 같은 이름(대소문자까지)으로 있는가. 대소문자를 가리지 않는 파일 시스템에서
 * 다른 대소문자의 파일이나 폴더(Docs/a.txt와 docs/a.txt)와 가른다(v3 GPT GD8).
 */
function 실제이름있음(뿌리, rel) {
  let 자리 = 뿌리;
  try {
    for (const s of rel.split('/')) {
      if (!fs.readdirSync(자리).includes(s)) return false;
      자리 = path.join(자리, s);
    }
    return true;
  } catch { return false; }
}
const 같은이름있음 = 실제이름있음; // 예전 이름

/**
 * 되받은 파일 가운데 이 PC에서 그 사이 바뀐 것 — { 충돌: [{ path, 까닭 }], 지금: Map(경로 → 상태) }.
 * 기준지문(지금헤드지문)을 주면 같은 커밋의 다른 브랜치로 옮긴 것도 충돌로 본다.
 */
function 충돌찾기(뿌리, 머리, 스냅샷, 항목들, 기준지문 = null, { env = process.env, 고속엔진 } = {}) {
  const 충돌 = [];
  const 지금 = new Map();
  const 걸기 = (p, 까닭) => 충돌.push({ path: p, 까닭 });
  if (git(뿌리, ['rev-parse', 'HEAD']).trim() !== 머리) 걸기('(HEAD)', '이 PC의 HEAD가 시작할 때와 다르다');
  else if (기준지문 && 지금헤드지문(뿌리) !== 기준지문) 걸기('(HEAD)', '이 PC의 브랜치가 시작할 때와 다르다');
  const 나무 = new Map();
  for (const 줄 of 글0나누기(git(뿌리, ['ls-tree', '-r', '-z', '--full-tree', 머리]))) {
    const 탭 = 줄.indexOf('\t');
    나무.set(줄.slice(탭 + 1), 줄.slice(0, 탭).split(' ')[2]);
  }
  // 희소 체크아웃(skip-worktree, ls-files -v의 S · s)으로 일부러 내려받지 않은 경로는 자동 반영하지 않는다 — 지우기를 조용히 빠뜨리거나 숨긴 자리에 쓰지 않게 충돌로 남긴다.
  const 건너뜀파일 = 항목들.length ? new Set(글0나누기(git(뿌리, ['ls-files', '-v', '-z'])).filter(x => /^[Ss] /.test(x)).map(x => x.slice(2))) : new Set();
  const 제외들 = 스냅샷.제외.map(x => 접기(x.path));
  const 깨끗후보 = [];
  const 삭제들 = new Set(항목들.filter(f => f.status === 'D').map(f => f.path));
  const 쌍 = 대소문자쌍(항목들);
  const 상태대상 = 항목들.filter(f => !건너뜀파일.has(f.path)).map(f => f.path);
  const 상태맵 = 상태대상.length ? 지금상태들일괄(뿌리, 상태대상, { env, ...(고속엔진 !== undefined ? { 엔진: 고속엔진 } : {}) }) : new Map();
  for (const { path: p, status } of 항목들) {
    if (건너뜀파일.has(p)) { 걸기(p, '희소 체크아웃(skip-worktree) 경로라 자동 반영하지 않는다'); continue; }
    // 스냅샷과는 아래 치환(빈자리로 보기) 전의 지금 실제 상태로 견준다 — 치환은 반영 계획에만 쓴다(v3 GPT GD9).
    const 실제값 = 상태맵.has(p) ? 상태맵.get(p) : 지금상태(뿌리, p);
    let 값 = 실제값;
    // 대소문자만 바꾼 이름(D Name.txt + A name.txt) — 대소문자를 가리지 않는 파일 시스템에서는 새 이름이 지울 파일을 가리킨다.
    // 그 자리에 정확히 같은 이름이 따로 없으면 빈자리로 본다(지울 파일의 내용은 그 D 줄이 기준과 견준다).
    if (status === 'A' && 쌍.has(p) && 값 !== '없음' && !같은이름있음(뿌리, p)) 값 = '없음';
    // 파일 ↔ 폴더 치환 — 자리를 막은 것이 모두 이 묶음이 지우는 파일이면, 지운 뒤에는 빈자리다(그 파일들의 충돌은 각자 줄에서 본다).
    if (status !== 'D' && ((값 === '다름:부모' && 삭제들.has(막은조상파일(뿌리, p))) || (값 === '다름:폴더' && [...삭제들].some(x => x.startsWith(`${p}/`)) && 모두삭제될폴더(뿌리, p, 삭제들)))) 값 = '없음';
    지금.set(p, 값);
    const 접은 = 접기(p);
    if (제외들.some(x => x === 접은 || 접은.startsWith(`${x}/`) || x.startsWith(`${접은}/`))) { 걸기(p, '서버로 보내지 않은 이 PC의 변경이 있다'); continue; }
    if (값.startsWith('다름:')) { 걸기(p, '심볼릭 링크나 폴더가 그 자리에 있다'); continue; }
    if (스냅샷.상태들.has(p)) {
      if (스냅샷.상태들.get(p) !== 실제값) 걸기(p, '이 PC에서 그 사이 바뀌었다');
    } else if (!나무.has(p)) {
      if (값 !== '없음') 걸기(p, '이 PC에 같은 이름의 파일이 이미 있다');
    } else if (값 === '없음') 걸기(p, '이 PC에서 그 사이 지워졌다');
    else 깨끗후보.push(p);
  }
  // 커밋된 그대로인지는 줄끝 변환까지 거친 git blob으로 견준다(Windows 체크아웃의 CRLF를 변경으로 보지 않는다).
  if (깨끗후보.length) {
    const 해시들 = 더할 => git(뿌리, ['hash-object', ...더할, '--stdin-paths'], { input: `${깨끗후보.join('\n')}\n` }).trim().split('\n');
    const 걸러 = 해시들([]), 날것 = 해시들(['--no-filters']);
    깨끗후보.forEach((p, i) => { if (![걸러[i], 날것[i]].includes(나무.get(p))) 걸기(p, '이 PC에서 그 사이 바뀌었다'); });
  }
  return { 충돌, 지금 };
}

// ── 되받은 묶음 ──────────────────────────────────────────────────────
/**
 * 서버가 준 묶음을 하나하나 확인해 항목들([{ path, status, sha256, size, mode, buf }])로 바꾼다. 하나라도 어긋나면 던진다.
 * 금지키들: 이번 실행이 서버로 보낸 크레딧 API 키 값 — 되받은 파일 내용에 하나라도 바이트 그대로 들어 있으면 어떤 파일도 넘기지 않고 던진다
 * (오류 글에는 키 원문 없이 경로만 적는다 · 비밀경로와 같은 fail-closed).
 */
function 묶음검사(묶음, { 금지키들 = [] } = {}) {
  if (!묶음 || !Array.isArray(묶음.files)) throw new Error('되받은 묶음의 모양이 다르다');
  // 파일 경로(이름)에 보낸 키가 든 항목은 다른 검사(경로 글을 오류에 적는다)보다 먼저 본다 — 오류 글의 경로는 가린다(GC1).
  const 키글들 = [...new Set(금지키들)].filter(k => typeof k === 'string' && k);
  const 키든경로 = 키글들.length ? 묶음.files.map(f => (typeof f?.path === 'string' ? f.path : '')).filter(p => p && 키글들.some(k => p.includes(k))) : [];
  if (키든경로.length) {
    throw Object.assign(new Error(`되받은 파일 경로에 이번 실행이 서버로 보낸 API 키가 들어 있어 아무것도 반영하지 않는다: ${키든경로.map(p => 무료크레딧.가리기(p, 키글들)).join(', ')}`), { 금지키: true });
  }
  const 본것 = new Map(); // 접은 이름 → [{ path, status }]
  let 전체 = 0;
  // 같은 접은 이름은 대소문자만 바꾼 이름 바꾸기(D 하나 + A 하나, 이름이 다름)일 때만 둘을 받는다. 그 밖의 겹침은 모두 거절한다.
  const 겹침검사 = (p, status) => {
    const 접은 = 접기(p);
    const 앞 = 본것.get(접은) || [];
    if (앞.length) {
      const 쌍됨 = 앞.length === 1 && 앞[0].path !== p && new Set([앞[0].status, status]).size === 2 && [앞[0].status, status].every(x => x === 'D' || x === 'A');
      if (!쌍됨) throw new Error(`같은 경로가 두 번 왔다(대소문자만 다른 이름 포함): ${p}`);
    }
    본것.set(접은, [...앞, { path: p, status }]);
  };
  const 기준모드꼴 = /^(?:000000|100644|100755|120000|160000)$/;
  const 항목들 = 묶음.files.map(f => {
    const p = 받을경로검사(f?.path);
    겹침검사(p, f.status);
    if (f.status === 'D') return { path: p, status: 'D', sha256: null, size: 0, mode: null, baseMode: null, buf: null };
    if (f.status !== 'A' && f.status !== 'M') throw new Error(`모르는 변경 종류다(${f.status}): ${p}`);
    if (f.mode !== '100644' && f.mode !== '100755') throw new Error(`보통 파일이 아니다(심볼릭 링크나 다른 저장소): ${p}`);
    if (!Number.isInteger(f.size) || f.size < 0 || f.size > 받을파일최대) throw new Error(`파일이 20 MiB를 넘는다: ${p}`);
    전체 += f.size;
    if (전체 > 받을전체최대) throw new Error('되받을 파일이 모두 합쳐 50 MiB를 넘는다');
    if (typeof f.data !== 'string') throw new Error(`파일 내용이 없다: ${p}`);
    const buf = Buffer.from(f.data, 'base64');
    if (buf.length !== f.size || 해시(buf) !== f.sha256) throw new Error(`SHA-256이 맞지 않는다: ${p}`);
    if (f.baseMode != null && !기준모드꼴.test(f.baseMode)) throw new Error(`기준 모드가 이상하다: ${p}`);
    return { path: p, status: f.status, sha256: f.sha256, size: f.size, mode: f.mode, baseMode: f.baseMode ?? null, buf };
  });
  const 키바이트들 = [...new Set(금지키들)].filter(k => typeof k === 'string' && k).map(k => Buffer.from(k, 'utf8'));
  const 키든 = 키바이트들.length ? 항목들.filter(f => f.buf && 키바이트들.some(k => f.buf.includes(k))).map(f => f.path) : [];
  if (키든.length) throw Object.assign(new Error(`되받은 파일에 이번 실행이 서버로 보낸 API 키가 들어 있어 아무것도 반영하지 않는다: ${키든.join(', ')}`), { 금지키: true });
  return 항목들;
}

/**
 * 결과와 백업을 둘 자리 — <뿌리>/.tmp/원격오푸스워커/<이름>. 그 길에 링크나 정션(또는 폴더가 아닌 것)이 있으면 따라가지 않고
 * 임시 폴더의 synk-remote-opus-conflicts/<이름>으로 간다. 그 길도 믿을 수 없으면 새로 만든 임시 폴더를 쓴다.
 */
function 보관자리(뿌리, 이름, 칸 = '원격오푸스워커') {
  const 만들기 = (바탕, 칸들) => {
    let 자리 = 바탕;
    for (const s of 칸들) {
      자리 = path.join(자리, s);
      try { fs.mkdirSync(자리, { mode: 0o700 }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
      const st = fs.lstatSync(자리);
      if (st.isSymbolicLink() || !st.isDirectory()) return null;
      if (process.platform !== 'win32' && st.uid !== process.getuid()) return null;
    }
    return 자리;
  };
  return 만들기(뿌리, ['.tmp', 칸, 이름])
    || 만들기(os.tmpdir(), ['synk-remote-opus-conflicts', 이름])
    || fs.mkdtempSync(path.join(os.tmpdir(), 'synk-remote-opus-conflicts-'));
}

/** 보관 자리 아래에 쓴다. 그 아래 폴더가 링크면 던진다. */
function 보관쓰기(자리, rel, 쓰기) {
  const 걸림 = 부모걸림(자리, rel);
  if (걸림) throw new Error(`${걸림}: ${rel}`);
  const p = path.join(자리, ...rel.split('/'));
  fs.mkdirSync(path.dirname(p), { recursive: true });
  let st = null;
  try { st = fs.lstatSync(p); } catch { /* 없다 */ }
  if (st?.isSymbolicLink()) throw new Error(`보관 자리에 링크가 있다: ${rel}`);
  쓰기(p);
}

/** 반영하지 못한 결과를 보관 자리에 남기고 그 자리를 돌려준다. */
function 보존하기(뿌리, 작업ID, 항목들, { 머리, 충돌 = [], 결과 = null, 칸 } = {}) {
  const 자리 = 보관자리(뿌리, 작업ID, 칸);
  const 놓기 = (rel, 값) => 보관쓰기(자리, rel, p => fs.writeFileSync(p, 값));
  for (const f of 항목들) if (f.buf) 놓기(`files/${f.path}`, f.buf);
  const files = 항목들.map(({ path: p, status, sha256, size, mode }) => ({ path: p, status, sha256, size, mode }));
  놓기('manifest.json', `${JSON.stringify({ 작업ID, baseHead: 머리, 충돌, files }, null, 2)}\n`);
  if (결과 != null) 놓기('결과.txt', `${결과}\n`);
  return 자리;
}

/** Windows에서 백신 · 편집기가 잠깐 쥔 파일은 조금 기다려 다시 바꾼다. 사전검증은 시도할 때마다 바로 앞에서 돌고, 던지면 바꾸지 않는다. */
function 원자교체(앞, 뒤, { 사전검증 = () => {} } = {}) {
  for (let i = 0; ; i++) {
    사전검증();
    try { fs.renameSync(앞, 뒤); return; } catch (e) {
      if (i >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}

const 임시이름 = p => path.join(path.dirname(p), `.synk-remote-${crypto.randomBytes(6).toString('hex')}.tmp`);

/** 빈 폴더만 든 폴더를 지운다. 파일이나 링크가 있으면 던진다. */
function 빈폴더지우기(p) {
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    if (!e.isDirectory()) throw new Error(`지우려는 폴더에 다른 파일이 있다: ${e.name}`);
    빈폴더지우기(path.join(p, e.name));
  }
  fs.rmdirSync(p);
}

/**
 * Windows에서 실행 비트를 인덱스에 옮긴다 — 서버가 모드를 바꾼 파일(기준 모드와 다름)과 실행 파일로 온 새 파일만. 바꾼 것은 되돌림에 앞 값을 적는다.
 * 추적 파일은 인덱스의 내용(blob)은 그대로 두고 모드만 바꾼다(update-index --cacheinfo). 새 파일은 반영한 내용을 실행 모드로 올린다.
 */
function 실행비트반영(뿌리, 넣을것, 되돌림) {
  for (const f of 넣을것) {
    if (f.mode !== '100755' && f.mode !== '100644') continue;
    const 새파일 = f.status === 'A' || f.baseMode === '000000';
    if (!새파일 && (!f.baseMode || f.baseMode === f.mode)) continue; // 서버가 모드를 바꾸지 않았다(이 PC의 모드를 그대로 둔다)
    const 줄 = git(뿌리, ['--literal-pathspecs', 'ls-files', '-s', '-z', '--', f.path]).split('\0').find(x => x.endsWith(`\t${f.path}`));
    if (줄) {
      const [모드, blob, 단계] = 줄.slice(0, 줄.indexOf('\t')).split(' ');
      if (단계 !== '0') throw new Error(`병합 중인 파일이라 실행 비트를 바꾸지 않는다: ${f.path}`);
      if (모드 === f.mode || !['100644', '100755'].includes(모드)) continue;
      git(뿌리, ['update-index', '--cacheinfo', `${f.mode},${blob},${f.path}`]);
      되돌림.push({ path: f.path, 앞: `${모드},${blob}`, 뒤: `${f.mode},${blob}` });
    } else if (f.mode === '100755') {
      // 상위 · 하위 추적 경로와 부딪히면(tool과 tool/run.sh) 인덱스에 못 올린다 — 작업 트리의 반영은 그대로 두고 알리기만 한다(v3 GPT GD10).
      try {
        const blob = git(뿌리, ['hash-object', '-w', '--path', f.path, '--', path.join(뿌리, ...f.path.split('/'))]).trim();
        git(뿌리, ['update-index', '--add', '--cacheinfo', `100755,${blob},${f.path}`]);
        되돌림.push({ path: f.path, 앞: null, 뒤: `100755,${blob}` });
        알림(`실행 파일로 온 새 파일을 실행 모드로 인덱스에 올렸다(Windows 파일에는 실행 비트가 없다): ${f.path}`);
      } catch (e) {
        알림(`실행 파일로 온 새 파일을 인덱스에 올리지 못했다 · 파일은 반영했다(실행 비트는 직접 git add --chmod=+x로 남긴다): ${f.path} · ${짧게(e.message, 200)}`);
      }
    }
  }
}

/**
 * 충돌이 없다고 확인된 항목들을 반영한다. 모두 백업하고, 지울 것을 먼저 지우고(파일과 폴더가 서로 바뀌는 자리를 비운다),
 * 새 내용을 모두 임시 파일에 써 둔 뒤 하나씩 갈아 끼운다. 중간에 어긋나면 지운 파일까지 앞 내용으로 되돌린다.
 * 지금은 충돌찾기가 읽은 상태다 — 지우기와 갈아 끼우기 직전에 한 번 더 견준다.
 * 기준지문(지금헤드지문)을 주면 시작할 때와 지우기 · 갈아 끼우기 직전마다 이 PC의 HEAD와 브랜치를 다시 보고, 바뀌었으면 던져 앞 내용으로 되돌린다.
 * 대소문자만 바꾼 이름(D Name.txt + A name.txt)은 옛 이름을 임시 이름으로 옮겨 두고 새 이름을 쓴 뒤 임시 파일을 지운다(실패하면 옛 이름으로 돌려놓는다).
 * Windows는 파일에 실행 비트를 담지 못한다 — 서버가 실행 비트를 바꿨으면(기준 모드와 다르면) 이 PC의 인덱스 모드만 바꾼다(내용은 스테이징하지 않는다).
 * 인덱스에 없는 새 파일이 실행 파일로 왔으면 그 내용을 실행 모드로 인덱스에 올린다(Windows에서 실행 비트를 남길 곳이 인덱스뿐이다). 실패하면 인덱스도 되돌린다.
 */
function 반영하기(뿌리, 작업ID, 항목들, 지금, { 기준지문 = null, 윈도우 = process.platform === 'win32', env = process.env, 고속엔진 } = {}) {
  const 머리확인 = () => { if (기준지문 && 지금헤드지문(뿌리) !== 기준지문) throw new Error('반영하는 동안 이 PC의 HEAD가 바뀌었다'); };
  const 쌍 = 대소문자쌍(항목들);
  const 대피들 = new Map(); // 대소문자 쌍의 옛 이름 → 임시 자리
  const 모드되돌림 = []; // [{ path, 앞: 'mode,sha' | null }] — 바꾼 인덱스 모드
  const 백업자리 = 보관자리(뿌리, `${작업ID}.backup`);
  const 임시들 = new Map();
  const 바꾼 = [];
  const 만든폴더 = [];
  const 자리 = p => path.join(뿌리, ...p.split('/'));
  const 백업 = p => path.join(백업자리, ...p.split('/'));
  const 지울것 = 항목들.filter(f => f.status === 'D');
  const 넣을것 = 항목들.filter(f => f.status !== 'D');
  const 그대로인가 = f => { if (지금상태(뿌리, f.path) !== 지금.get(f.path)) throw new Error(`반영 직전에 파일이 바뀌었다: ${f.path}`); };
  const 부모만들기 = p => {
    const 걸림 = 부모걸림(뿌리, p);
    if (걸림) throw new Error(`${걸림}: ${p}`);
    const 칸 = p.split('/');
    for (let i = 1; i < 칸.length; i++) {
      const d = path.join(뿌리, ...칸.slice(0, i));
      try { fs.mkdirSync(d); 만든폴더.push(d); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
  };
  /**
   * POSIX에서 갈아 끼울 파일의 권한 — 있던 파일은 그 권한(0600 등)을 지키고 서버가 실행 비트를 바꿨을 때만 그 비트를 반영한다.
   * 새 파일은 umask를 따르고 실행 파일이면 읽기 비트에 맞춰 실행 비트를 더한다(v3 GPT GD4).
   */
  const 줄권한 = f => {
    const 실행으로 = m => m | ((m & 0o444) >> 2);
    let 옛 = null;
    try { const st = fs.lstatSync(자리(f.path)); if (st.isFile()) 옛 = st.mode & 0o777; } catch { /* 없다 */ }
    if (옛 == null || 지금.get(f.path) === '없음') {
      const 새 = 0o666 & ~process.umask();
      return f.mode === '100755' ? 실행으로(새) : 새;
    }
    if (!f.baseMode || f.baseMode === f.mode) return 옛;
    return f.mode === '100755' ? 실행으로(옛) : 옛 & ~0o111;
  };
  /**
   * 대소문자를 가리지 않는 파일 시스템에서 부모 폴더의 대소문자만 바뀐 이름(Docs/a.txt → docs/a.txt) — 옛 폴더에 빈 폴더만 남았으면
   * 임시 이름을 거쳐 새 대소문자로 바꾼다. 옮기지 않는 파일이 남았으면 던진다(v3 GPT GD7).
   */
  const 폴더바꿈 = [];
  const 빈폴더뿐 = p => fs.readdirSync(p, { withFileTypes: true }).every(e => e.isDirectory() && !e.isSymbolicLink() && 빈폴더뿐(path.join(p, e.name)));
  const 폴더대소문자맞추기 = rel => {
    const 칸 = rel.split('/');
    for (let i = 0; i < 칸.length - 1; i++) {
      const 부모 = path.join(뿌리, ...칸.slice(0, i));
      let 이름들;
      try { 이름들 = fs.readdirSync(부모); } catch { return; }
      if (이름들.includes(칸[i])) continue;
      const 실제 = 이름들.find(x => 접기(x) === 접기(칸[i]));
      const 앞 = 실제 && path.join(부모, 실제), 뒤 = path.join(부모, 칸[i]);
      if (!실제 || !fs.existsSync(뒤)) return; // 없거나 대소문자를 가리는 파일 시스템이다 — 부모만들기가 새로 만든다
      const st = fs.lstatSync(앞);
      if (st.isSymbolicLink() || !st.isDirectory()) return; // 부모만들기가 거절한다
      if (!빈폴더뿐(앞)) throw new Error(`대소문자만 다른 폴더(${실제})에 옮기지 않는 파일이 있어 반영하지 않는다: ${rel}`);
      const 임시 = 임시이름(앞);
      fs.renameSync(앞, 임시);
      try { fs.renameSync(임시, 뒤); } catch (e) { fs.renameSync(임시, 앞); throw e; }
      폴더바꿈.push({ 앞, 뒤 });
    }
  };
  let 되돌림실패 = false;
  try {
    머리확인();
    const 백업확인목록 = [];
    for (const f of 항목들) {
      if (지금.get(f.path) === '없음') continue;
      보관쓰기(백업자리, f.path, p => fs.copyFileSync(자리(f.path), p));
      백업확인목록.push(f);
    }
    if (백업확인목록.length) {
      const 백업상태들 = 지금상태들일괄(백업자리, 백업확인목록.map(f => f.path), { env, ...(고속엔진 !== undefined ? { 엔진: 고속엔진 } : {}) });
      for (const f of 백업확인목록) {
        if (백업상태들.get(f.path) !== 지금.get(f.path)) throw new Error(`반영 직전에 파일이 바뀌었다: ${f.path}`);
      }
    }
    for (const f of 지울것) {
      머리확인();
      그대로인가(f);
      if (지금.get(f.path) === '없음') continue;
      if (쌍.has(f.path)) {
        // 부모 폴더의 대소문자도 바뀌면(Docs/a.txt → docs/a.txt) 옛 폴더를 비워 이름을 바꿀 수 있게 뿌리에 옮겨 둔다.
        const 같은부모 = path.posix.dirname(f.path) === path.posix.dirname(쌍.get(f.path));
        const 대피 = 임시이름(같은부모 ? 자리(f.path) : path.join(뿌리, '_'));
        fs.renameSync(자리(f.path), 대피);
        대피들.set(f.path, 대피);
      } else fs.rmSync(자리(f.path));
      바꾼.push(f);
    }
    for (const f of 넣을것) {
      if (쌍.has(f.path)) 폴더대소문자맞추기(f.path);
      부모만들기(f.path);
      if (지금상태(뿌리, f.path) === '다름:폴더') {
        // 이 묶음이 안의 파일을 지워 비운 폴더만 지운다. 원래 빈자리에 반영 직전 새로 생긴 폴더는 남의 것이라 건드리지 않는다.
        if (!지울것.some(x => x.path.startsWith(`${f.path}/`))) throw new Error(`반영 직전에 그 자리에 새 폴더가 생겼다: ${f.path}`);
        빈폴더지우기(자리(f.path));
      }
      const 임시 = 임시이름(자리(f.path));
      임시들.set(f.path, 임시);
      // 임시 파일은 남이 못 읽게 0600으로 만들고, 갈아 끼우기 전에 맞는 권한을 준다(v3 GPT GD4).
      fs.writeFileSync(임시, f.buf, { flag: 'wx', mode: 0o600 });
      if (process.platform !== 'win32') fs.chmodSync(임시, 줄권한(f));
    }
    for (const f of 넣을것) {
      원자교체(임시들.get(f.path), 자리(f.path), { 사전검증: () => { 머리확인(); 그대로인가(f); } });
      임시들.delete(f.path);
      바꾼.push(f);
      if (지금상태(뿌리, f.path) !== f.sha256) throw new Error(`반영 뒤 SHA-256이 맞지 않는다: ${f.path}`);
    }
    if (윈도우) 실행비트반영(뿌리, 넣을것, 모드되돌림);
    머리확인();
  } catch (e) {
    for (const { path: mp, 앞, 뒤 } of 모드되돌림.reverse()) {
      try {
        // 지금 인덱스가 이 실행이 적은 (모드, blob) 그대로일 때만 되돌린다 — 그 사이 직접 git add한 스테이징은 덮지 않는다(v3 GPT GD5).
        const 줄 = git(뿌리, ['--literal-pathspecs', 'ls-files', '-s', '-z', '--', mp]).split('\0').find(x => x.endsWith(`\t${mp}`));
        const 지금값 = 줄 ? 줄.slice(0, 줄.indexOf('\t')).split(' ').slice(0, 2).join(',') : null;
        if (지금값 !== 뒤) { 알림(`인덱스가 그 사이 바뀌어 실행 모드를 되돌리지 않았다: ${mp}`); continue; }
        git(뿌리, 앞 ? ['update-index', '--cacheinfo', `${앞},${mp}`] : ['update-index', '--force-remove', '--', mp]);
      } catch { 되돌림실패 = true; }
    }
    const 되돌리기 = f => {
      try {
        // 내가 쓴 내용일 때만 되돌린다 — 그 사이 다른 사람이 또 바꿨으면 그대로 둔다.
        const 내것인가 = () => { if (지금상태(뿌리, f.path) !== (f.status === 'D' ? '없음' : f.sha256)) throw new Error('그 사이 또 바뀌었다'); };
        내것인가();
        if (대피들.has(f.path)) { // 대소문자 쌍의 옛 이름은 옮겨 둔 그 파일을 그대로 돌려놓는다
          fs.renameSync(대피들.get(f.path), 자리(f.path));
          대피들.delete(f.path);
          return;
        }
        if (지금.get(f.path) === '없음') { fs.rmSync(자리(f.path), { force: true }); return; }
        if (부모걸림(뿌리, f.path)) throw new Error('부모 경로가 바뀌었다');
        fs.mkdirSync(path.dirname(자리(f.path)), { recursive: true });
        const 임시 = 임시이름(자리(f.path));
        임시들.set(임시, 임시);
        fs.copyFileSync(백업(f.path), 임시);
        원자교체(임시, 자리(f.path), { 사전검증: 내것인가 });
        임시들.delete(임시);
      } catch { 되돌림실패 = true; }
    };
    바꾼.filter(f => f.status !== 'D').reverse().forEach(되돌리기);
    for (const [열쇠, t] of 임시들) { try { fs.rmSync(t, { force: true }); 임시들.delete(열쇠); } catch { /* 아래에서 다시 */ } }
    for (const { 앞, 뒤 } of 폴더바꿈.reverse()) {
      try { const t = 임시이름(뒤); fs.renameSync(뒤, t); fs.renameSync(t, 앞); } catch { 되돌림실패 = true; }
    }
    for (const d of 만든폴더.reverse()) { try { fs.rmdirSync(d); } catch { /* 이미 없거나 다른 파일이 들어왔다 */ } }
    바꾼.filter(f => f.status === 'D').reverse().forEach(되돌리기);
    if (되돌림실패) e.message += ` · 되돌리지 못한 파일이 있다(앞 내용: ${백업자리})`;
    e.되돌림실패 = 되돌림실패;
    throw e;
  } finally {
    for (const t of 임시들.values()) { try { fs.rmSync(t, { force: true }); } catch { /* 잠긴 임시 파일은 남는다 */ } }
    // 옮겨 둔 옛 이름 — 성공했으면 지우고, 돌려놓지 못했으면 백업 자리에 앞 내용이 남는다.
    for (const t of 대피들.values()) { try { fs.rmSync(t, { force: true }); } catch { /* 잠긴 임시 파일은 남는다 */ } }
    if (!되돌림실패) { try { fs.rmSync(백업자리, { recursive: true, force: true }); } catch { /* 잠긴 백업은 남는다 */ } }
  }
  // 파일을 지워 빈 폴더가 된 자리를 정리한다(git처럼).
  for (const f of 지울것) {
    for (let d = path.posix.dirname(f.path); d !== '.'; d = path.posix.dirname(d)) {
      try { fs.rmdirSync(자리(d)); } catch { break; }
    }
  }
}

// ── 로그인 파일 ──────────────────────────────────────────────────────
const 보낼계정칸 = ['oauthAccount', 'userID', 'hasCompletedOnboarding', 'lastOnboardingVersion', 'hasAvailableSubscription'];
const 갱신토큰지문 = oauth => (typeof oauth?.refreshToken === 'string' && oauth.refreshToken ? 해시(oauth.refreshToken) : null);
const JSON읽기 = 글 => JSON.parse(String(글).replace(/^﻿/, ''));

/** 이 PC의 계정 폴더에서 보낼 로그인 파일을 읽는다 — { 파일, 원래해시, 보낸해시, 갱신토큰지문, 파일들 }. 갱신토큰지문은 refreshToken의 SHA-256이다(원문은 남기지 않는다). */
function 로그인읽기(계정, { home = os.homedir(), 원격갱신허용 = false } = {}) {
  const 폴더 = 계정.configDir || path.join(home, '.claude');
  const 파일 = path.join(폴더, '.credentials.json');
  const 원글 = fs.readFileSync(파일);
  let j;
  try { j = JSON읽기(원글); } catch { throw new Error('.credentials.json이 깨졌다'); }
  if (typeof j?.claudeAiOauth?.accessToken !== 'string' || !j.claudeAiOauth.accessToken.trim()) throw new Error('.credentials.json에 구독 로그인이 없다');
  const oauth = j.claudeAiOauth;
  const 보낼글 = JSON.stringify({ claudeAiOauth: 원격갱신허용 === true ? oauth : { ...oauth, refreshToken: '' } });
  const 파일들 = { '.credentials.json': 보낼글 };
  for (const p of [path.join(폴더, '.claude.json'), ...(계정.configDir ? [] : [path.join(home, '.claude.json')])]) {
    try {
      const c = JSON읽기(fs.readFileSync(p));
      파일들['.claude.json'] = JSON.stringify(Object.fromEntries(보낼계정칸.filter(k => c[k] !== undefined).map(k => [k, c[k]])));
      break;
    } catch { /* 없거나 못 읽으면 보내지 않는다 */ }
  }
  return { 파일, 원래해시: 해시(원글), 보낸해시: 해시(Buffer.from(보낼글)), 갱신토큰지문: 갱신토큰지문(oauth), 파일들,
    원격갱신없음: 원격갱신허용 !== true, 보낸토큰지문: 해시(oauth.accessToken), 만료시각: Number.isFinite(oauth.expiresAt) ? oauth.expiresAt : null };
}

const 재발급상한 = 2;
const { 토큰만료인가, 확정인증실패 } = 기본오푸스;
const 유효로그인 = (로그인, now) => 로그인.만료시각 != null && 로그인.만료시각 > now() + 5 * 60_000;

// 앞서 갱신된 토큰은 락 대기 전과 획득 직후 모두 확인한다. 실패한 CLI의 출력은 남기지 않는다.
async function 로컬갱신(계정, 이전지문, {
  home = os.homedir(), now = Date.now, env = process.env, cwd, ownLeaseId, legacyLeaseDbPath, 원격갱신허용 = false,
  acquireAuthLock = 인증보호.acquireAuthLock, 사용량으로갱신 = 기본오푸스.사용량으로갱신,
} = {}) {
  const 재발급 = 이전지문 != null;
  const 폴더 = 계정.configDir || path.join(home, '.claude');
  const 읽기 = () => 로그인읽기(계정, { home, 원격갱신허용: !재발급 && 원격갱신허용 });
  const 쓸수있음 = 지금 => 유효로그인(지금, now) && 지금.보낸토큰지문 !== 이전지문;
  try {
    if (재발급) {
      const 지금 = 읽기();
      if (쓸수있음(지금)) return { ok: true, 로그인: 지금 };
    }
    const lock = await acquireAuthLock(폴더, {
      purpose: 재발급 ? 'remote-reissue' : 'remote-pre-refresh', waitForSessions: false, ownLeaseId, legacyLeaseDbPath,
    });
    if (!lock.ok) return lock;
    try {
      const 지금 = 읽기();
      if (쓸수있음(지금)) return { ok: true, 로그인: 지금 };
      const 결과 = await 사용량으로갱신(폴더, { env, cwd, timeoutMs: 제어대기ms });
      if (결과.state === 'needs-login') return { ok: false, reason: 'needs-login' };
      if (!결과.ok) return { ok: false, reason: 결과.reason || 'refresh-error' };
      const 새 = 읽기();
      if (쓸수있음(새)) return { ok: true, 로그인: 새 };
      return { ok: false, reason: 새.보낸토큰지문 === 이전지문 ? '토큰 지문 불변' : '유효 기간 부족' };
    } finally { await lock.release(); }
  } catch { return { ok: false, reason: '로컬 갱신 오류' }; }
}

async function 로컬토큰사전갱신(계정, 로그인, 옵션 = {}) {
  if (유효로그인(로그인, 옵션.now || Date.now)) return { ok: true, 로그인 };
  return 로컬갱신(계정, null, 옵션);
}

function 로컬토큰재발급(계정, 이전보낸토큰지문, 옵션 = {}) {
  return 로컬갱신(계정, 이전보낸토큰지문, 옵션);
}

// 고정 계정과 보드 소진 여부에 따른 묶음을 유지하고, 같은 주간 사용률 안에서만 긴 토큰을 우선한다.
function 만료순보조(차례, 고정, home = os.homedir()) {
  const 소진 = a => a.사용률 >= 100 || a.세션사용률 >= 100;
  const 결과 = 차례.slice();
  let 시작 = 고정일치(고정, 차례[0]) ? 1 : 0;
  while (시작 < 차례.length) {
    const 첫 = 차례[시작];
    let 끝 = 시작 + 1;
    while (끝 < 차례.length && Number.isFinite(첫.사용률) && 차례[끝].사용률 === 첫.사용률
        && 소진(차례[끝]) === 소진(첫)) 끝++;
    if (끝 > 시작 + 1) {
      const 동률 = 차례.slice(시작, 끝).map(계정 => ({
        계정, 만료: 인증보호.readClaudeCredentials(계정.configDir || path.join(home, '.claude')).expiresAt ?? 0,
      }));
      동률.sort((a, b) => b.만료 - a.만료);
      동률.forEach(({ 계정 }, i) => { 결과[시작 + i] = 계정; });
    }
    시작 = 끝;
  }
  return 결과;
}

/**
 * 무전송은 '무전송생략'으로 끝낸다. 호환 모드에서 서버에서 갱신된 로그인을 이 PC에 되돌린다 — '같음' | '반영' | '로컬이새것' | '못씀'.
 * 이 PC의 파일이 보낼 때 그대로이거나, refreshToken이 보낸 것과 같고(다른 칸만 바뀜) 서버 것의 만료 시각이 확실히 더 뒤일 때만 바꾼다.
 * refreshToken이 없거나 다르면 이 PC에서 갱신했거나 다른 계정으로 로그인한 것이라 만료 시각과 상관없이 덮지 않는다. claudeAiOauth 말고 다른 칸은 그대로 둔다.
 */
function 로그인역동기화(로그인, 받은) {
  if (로그인?.원격갱신없음 === true) return '무전송생략';
  if (!Buffer.isBuffer(받은) || !받은.length) return '못씀';
  let 새;
  try { 새 = JSON읽기(받은).claudeAiOauth; } catch { return '못씀'; }
  if (typeof 새?.accessToken !== 'string' || !새.accessToken || typeof 새.refreshToken !== 'string' || !새.refreshToken.trim()) return '못씀';
  if (해시(받은) === 로그인.보낸해시) return '같음';
  let 원글, 지금;
  try { 원글 = fs.readFileSync(로그인.파일); 지금 = JSON읽기(원글); } catch { return '로컬이새것'; } // 그 사이 로그아웃했거나 쓰는 중이다
  const 때 = v => (Number.isFinite(v?.expiresAt) ? v.expiresAt : null);
  const 더새것 = 때(새) != null && 때(지금?.claudeAiOauth) != null && 때(새) > 때(지금.claudeAiOauth);
  if (해시(원글) !== 로그인.원래해시) {
    const 같은로그인 = 로그인.갱신토큰지문 != null && 갱신토큰지문(지금?.claudeAiOauth) === 로그인.갱신토큰지문;
    if (!같은로그인 || !더새것) return '로컬이새것';
  }
  const 임시 = `${로그인.파일}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(임시, JSON.stringify({ ...지금, claudeAiOauth: 새 }), { flag: 'wx', mode: 0o600 });
    // 판정한 뒤 갈아 끼우기 직전에(다시 시도할 때마다) 이 PC에서 또 로그인했으면 그쪽을 지킨다.
    원자교체(임시, 로그인.파일, { 사전검증: () => {
      let 다시 = null;
      try { 다시 = fs.readFileSync(로그인.파일); } catch { /* 로그아웃했다 */ }
      if (!다시?.equals(원글)) throw Object.assign(new Error('이 PC의 로그인이 그 사이 바뀌었다'), { 로컬이새것: true });
    } });
  } catch (e) {
    if (e.로컬이새것) return '로컬이새것';
    throw e;
  } finally { fs.rmSync(임시, { force: true }); }
  return '반영';
}

// ── 서버 명령 ────────────────────────────────────────────────────────
// 모든 SSH는 runner로 들어간다(통제면). claude-worker는 SSH가 없는 순수 비특권 실행 주체로, runner가 sudo -n -u claude-worker env -i로 내려 보낼 때만 돈다.
// 자리는 운영에서 늘 아래 값이다(서버 환경변수로 바꿀 수 없다). 다른 자리는 node --test 안에서만 실행의 덧.테스트…로 받는다.
const 인증뿌리 = '/dev/shm/synk-claude-auth'; // RAM(tmpfs) · runner 것(711) — claude-worker는 넘겨받은 제 시도 자리만 지나간다
const 잠금뿌리 = '/opt/synk-worker/claude-lock'; // runner 것(700) — coding.lock · coding.owner · coding.dirty. claude-worker는 읽지도 못한다
const 작업뿌리 = '/opt/synk-worker/claude-jobs'; // runner 것(711) — 작업 폴더는 runner가 준비한 뒤 claude-worker에게 넘긴다
const 미러뿌리 = '/opt/synk-worker/claude-repo.git'; // runner 것 · claude-worker는 읽기만
const 노드캐시뿌리 = '/opt/synk-worker/claude-node-cache'; // runner 것 · claude-worker는 읽기만
const 실행사용자 = 'claude-worker';
const 원격사용자 = 실행사용자; // 예전 이름

// 8슬롯 — 서버(tools/일꾼서버.js 시작 스크립트)가 claude-worker-1..8과 아래 자리를 모두 맞춘 뒤에만 준비 표식을 쓴다.
// 자리는 모두 단일 슬롯 자리의 자식이 아닌 형제다 — 예전 클라이언트가 claude-jobs/* · synk-claude-auth/*를 지워도 슬롯에 닿지 않는다.
// 슬롯 N의 작업은 slot-N 자리(잠금 · 작업 폴더 · RAM 로그인)와 claude-worker-N만 쓴다. 미러와 그 잠금(.mirror.lock)만 모든 슬롯이 함께 쓴다.
// 최대슬롯수(8)는 실시간기본범위가 모듈을 읽을 때 쓰므로 위(슬롯범위읽기 앞)에 둔다.
const 슬롯잠금뿌리 = '/opt/synk-worker/claude-slots-lock'; // runner 것(700) · slot-N(700)
const 슬롯작업뿌리 = '/opt/synk-worker/claude-slots-jobs'; // runner 것(711) · slot-N(711)
const 슬롯로그인뿌리 = '/dev/shm/synk-claude-slots-auth'; // noswap tmpfs · runner 것(711) · slot-N(711)
const 슬롯준비표식 = '/run/synk-claude-slots.ready'; // 재부팅마다 빈다 — root가 모두 맞춘 뒤에만 쓴다
const 슬롯번호확인 = s => {
  const n = typeof s === 'string' && /^\d+$/.test(s) ? Number(s) : s;
  if (!Number.isInteger(n) || n < 1 || n > 최대슬롯수) throw new Error(`슬롯 번호 형식 오류: ${s}`);
  return n;
};
/** 슬롯의 실행 주체 — 슬롯이 없으면(단일 슬롯) claude-worker. */
const 슬롯사용자이름 = 슬롯 => (슬롯 == null ? 실행사용자 : `claude-worker-${슬롯번호확인(슬롯)}`);
const 사용자확인 = u => {
  const v = u == null ? 실행사용자 : String(u);
  if (v !== 실행사용자 && !(/^claude-worker-[1-9]\d*$/.test(v) && Number(v.slice(14)) <= 최대슬롯수)) throw new Error(`실행 사용자 형식 오류: ${u}`);
  return v;
};
const 실행자 = 자리 => 사용자확인(자리?.실행사용자);

/** 서버 자리 — 운영은 늘 기본 자리다(슬롯기본을 주면 그 아래 slot-1..8도 운영 자리다). 다른 자리는 node --test 안에서만 받는다. */
function 시험자리(루트, 기본, 이름, 슬롯기본 = null) {
  if (루트 == null || 루트 === 기본) return 기본;
  if (슬롯기본 && String(루트).startsWith(`${슬롯기본}/slot-`) && /^[1-9]\d*$/.test(String(루트).slice(슬롯기본.length + 6))
    && Number(String(루트).slice(슬롯기본.length + 6)) <= 최대슬롯수) return String(루트);
  if (!process.env.NODE_TEST_CONTEXT) throw new Error(`${이름} 자리는 ${기본}만 쓴다`);
  if (!/^\/?[A-Za-z0-9._:/-]+$/.test(String(루트)) || String(루트).split('/').includes('..')) throw new Error(`시험 ${이름} 자리 형식 오류: ${루트}`);
  return String(루트);
}
const 인증루트확인 = 루트 => 시험자리(루트, 인증뿌리, '로그인', 슬롯로그인뿌리);
const 잠금루트확인 = 루트 => 시험자리(루트, 잠금뿌리, '잠금', 슬롯잠금뿌리);
const 작업루트확인 = 루트 => 시험자리(루트, 작업뿌리, '작업', 슬롯작업뿌리);
const 미러루트확인 = 루트 => 시험자리(루트, 미러뿌리, '미러');
const 노드캐시확인 = 루트 => 시험자리(루트, 노드캐시뿌리, 'node_modules 캐시');
const 미러잠금루트확인 = 루트 => 시험자리(루트, 잠금뿌리, '미러 잠금'); // 모든 슬롯이 함께 쓰는 단일 슬롯 잠금 자리 — slot-N은 받지 않는다
const 슬롯잠금루트확인 = 루트 => 시험자리(루트, 슬롯잠금뿌리, '슬롯 잠금');
const 슬롯작업루트확인 = 루트 => 시험자리(루트, 슬롯작업뿌리, '슬롯 작업');
const 슬롯로그인루트확인 = 루트 => 시험자리(루트, 슬롯로그인뿌리, '슬롯 로그인');
const 슬롯준비표식확인 = 루트 => 시험자리(루트, 슬롯준비표식, '슬롯 준비 표식');
const ID확인 = id => { if (!작업ID꼴.test(String(id || ''))) throw new Error(`작업 ID 형식 오류: ${id}`); return id; };

const 잠금자리줄 = 루트 => `LOCK_DIR=${셸따옴(잠금루트확인(루트))}`;
/** 미러 잠금 자리 — 따로 주지 않으면 잠금 자리(단일 슬롯)다. 잠금 자리가 slot-N이면 운영 단일 슬롯 잠금 자리로 둔다. */
const 미러잠금자리 = (미러잠금루트, 잠금루트) => 미러잠금루트확인(미러잠금루트 ?? (잠금루트 != null && 잠금루트확인(잠금루트) === 잠금루트 && !/\/slot-\d+$/.test(잠금루트) ? 잠금루트 : null));
/** 작업 자리 줄. 시도(1부터)를 주면 그 시도만의 로그인 자리 AUTH_DIR을 정한다 — 계정을 바꿀 때 앞 시도의 자리를 다시 쓰지 않는다. */
const 작업자리줄 = (id, { 시도 = null, 인증루트 = null, 작업루트 = null, 미러루트 = null, 노드캐시 = null, 잠금루트 = null, 미러잠금루트 = null } = {}) => {
  ID확인(id);
  if (시도 != null && !(Number.isInteger(시도) && 시도 > 0 && 시도 < 1000)) throw new Error(`시도 번호 형식 오류: ${시도}`);
  return `JOBS_ROOT=${셸따옴(작업루트확인(작업루트))}; JOB_DIR="$JOBS_ROOT/${id}"; AUTH_ROOT=${셸따옴(인증루트확인(인증루트))}${시도 != null ? `; AUTH_DIR="$AUTH_ROOT/${id}-${시도}"` : ''}; `
    + `MIRROR=${셸따옴(미러루트확인(미러루트))}; NODE_CACHE=${셸따옴(노드캐시확인(노드캐시))}; MIRROR_LOCK_DIR=${셸따옴(미러잠금자리(미러잠금루트, 잠금루트))}`;
};
/** 미러에 쓰는 명령을 모든 슬롯이 함께 쓰는 .mirror.lock 아래에서 돌린다(Fable P2). */
const 미러잠금아래 = (글, 대기초 = 300) => `(umask 022; flock -w ${Number(대기초)} 9 && ${글}) 9>>"$MIRROR_LOCK_DIR/.mirror.lock"`;
/** 이 작업의 모든 시도의 로그인 자리를 지우는 줄(자리는 claude-worker 것이라 sudo로 지운다 — 링크는 따라가지 않는다). */
const 작업로그인지우기 = id => `sudo -n rm -rf "$AUTH_ROOT/${id}" "$AUTH_ROOT/${id}"-[0-9]*`;
/** 로그인을 쓰기 직전 검사 — 링크가 아니고 runner 것이며 RAM(tmpfs)이고 스왑으로 내려가지 않아야 한다. 아니면 그 자리에서 끝낸다. */
const 인증루트검사줄 = [
  '[ ! -L "$AUTH_ROOT" ] && mkdir -p "$AUTH_ROOT" && [ -O "$AUTH_ROOT" ] && chmod 711 "$AUTH_ROOT" || { echo "auth root not mine" >&2; exit 94; }',
  '[ "$(stat -f -c %T "$AUTH_ROOT")" = "tmpfs" ] || { echo "auth root is not tmpfs" >&2; exit 95; }',
  // 스왑으로 내려가지 않는 tmpfs(noswap)이거나 스왑이 아예 꺼져 있어야 한다(v3 GPT GE7).
  'findmnt -no OPTIONS -T "$AUTH_ROOT" 2>/dev/null | grep -qw noswap || [ -z "$(swapon --noheadings 2>/dev/null)" ] || { echo "auth root may swap" >&2; exit 95; }',
].join('\n');
/**
 * claude-worker로 내려가는 앞머리 — 빈 환경(env -i)에 작업마다 따로인 HOME(=$JOB_DIR/home)과 runner의 PATH만 준다.
 * 로그인 셸도 bash도 거치지 않아 ~/.bashrc · ~/.profile · ~/.ssh/rc · ~/.gitconfig를 하나도 읽지 않는다. 부르는 쪽이 앞에 `cd / &&`를 붙인다
 * (runner의 지금 자리 /home/runner(700)를 물려주지 않는다).
 */
const 내려가기만들기 = (사용자 = 실행사용자) => `sudo -n -u ${사용자확인(사용자)} env -i HOME="$JOB_DIR/home" PATH="$PATH"`;
const 내려가기 = 내려가기만들기(실행사용자);

/** 원격 명령을 ASCII로 만든다 — 한글이 든 명령은 base64로 감싼다. 너무 길면 던진다(조용히 잘리지 않게). */
function 원격명령(글) {
  const 낼 = /^[\x00-\x7f]*$/.test(글) ? 글 : `eval "$(printf %s '${Buffer.from(글, 'utf8').toString('base64')}' | base64 -d)"`;
  if (낼.length > 명령최대) throw new Error(`원격 명령이 너무 길다(${낼.length}바이트) — claude 인자를 줄이고 긴 글은 지시문에 넣는다`);
  return 낼;
}

/**
 * 셸 함수 synk_alive · synk_stop — runner가 sudo로 claude-worker의 프로세스를 하나도 남김없이 멈춘다. 예외가 없다(이름 · cgroup · 세션을 보지 않는다).
 * runner가 통제하므로 claude-worker 쪽에는 지킬 세션이 없다 — 이름을 sshd로 바꾸거나, 사용자 관리자처럼 보이는 cgroup에 있거나, env -i로 빠져나간 데몬이어도 잡는다.
 * synk_alive: claude-worker의 살아 있는(좀비 아닌) PID. id나 ps 자체가 실패하면(ps의 종료 1은 「하나도 없음」) 실패다.
 * synk_stop: 사용자 slice(systemd --user와 그 서비스)를 멈추고 crontab을 지운 뒤, pkill -TERM으로 4초까지 기다리고 남으면 -KILL을 8초까지 되풀이한다.
 * 다시 보아 하나도 없을 때만 0이고 $LOCK_DIR/coding.dirty를 지운다. 하나라도 남거나 ps · sudo가 실패하면 coding.dirty를 남기고 1이다
 * (coding.dirty는 runner 전용 700 자리라 claude-worker가 지우지 못한다 — 다음 작업이 로그인을 쓰기 전에 다시 멈춘다). 잠금을 쥔 명령에서만 부른다.
 */
// 사용자: 실행 주체 이름(claude-worker · claude-worker-N), 또는 잠금 명령 안에서 고른 슬롯의 이름을 담은 셸 변수(슬롯사용자변수 — "$W").
const 슬롯사용자변수 = '"$W"';
const 멈추기함수만들기 = (사용자 = 실행사용자) => { const u = 사용자 === 슬롯사용자변수 ? 사용자 : 사용자확인(사용자); return [
  'synk_alive() {',
  '  local o rc',
  `  id -u ${u} >/dev/null 2>&1 || return 1`,
  `  o=$(ps -u ${u} -o pid=,stat= 2>/dev/null) && rc=0 || rc=$?`,
  '  [ "$rc" = 0 ] || { [ "$rc" = 1 ] && [ -z "$o" ]; } || return 1',
  "  printf '%s\\n' \"$o\" | awk '$1 ~ /^[0-9]+$/ && $2 !~ /^[ZX]/ {print $1}'",
  '}',
  'synk_stop() {',
  '  local U L n t0',
  `  U=$(id -u ${u}) || return 1`,
  '  sudo -n systemctl stop "user-${U}.slice" 2>/dev/null || true',
  `  sudo -n crontab -r -u ${u} 2>/dev/null || true`,
  '  L=$(synk_alive) || { : > "$LOCK_DIR/coding.dirty"; return 1; }',
  '  if [ -n "$L" ]; then',
  `    sudo -n pkill -TERM -u ${u} 2>/dev/null || true`,
  '    n=0; t0=$SECONDS',
  '    while L=$(synk_alive) && [ -n "$L" ] && [ "$n" -lt 16 ] && [ $((SECONDS-t0)) -lt 4 ]; do n=$((n+1)); sleep 0.25; done',
  '    n=0; t0=$SECONDS',
  `    while L=$(synk_alive) && [ -n "$L" ] && [ "$n" -lt 32 ] && [ $((SECONDS-t0)) -lt 8 ]; do n=$((n+1)); sudo -n pkill -KILL -u ${u} 2>/dev/null || true; sleep 0.25; done`,
  '  fi',
  '  L=$(synk_alive) && [ -z "$L" ] || { : > "$LOCK_DIR/coding.dirty"; return 1; }',
  '  rm -f "$LOCK_DIR/coding.dirty"',
  '}',
].join('\n'); };
const 멈추기함수 = 멈추기함수만들기(실행사용자);

/**
 * 이 작업이 지금 잠금을 쥐고 있는지 본다 — runner가 쥐면서 적어 둔 작업 ID(coding.owner)가 같고, coding.lock에 실제로 살아 있는 flock이 걸려 있어야 한다.
 * 잠금 셸이 강제로 죽어 coding.owner만 낡아 남았으면 flock이 비어 있어 막힌다(종료 92). flock이 없거나 다른 까닭으로 실패해도 막는다
 * (충돌 종료 코드 75일 때만 통과). 사용자 전체를 멈추거나 로그인 · 작업 폴더를 다루는 명령은 모두 이것을 먼저 본다.
 * 확인하기 전에 coding.op.lock에 공유 잠금(fd 8)을 잡고, 그 원격 명령이 끝날 때까지 쥔다. 잠금 명령은 coding.lock을 놓기 전에 같은 파일에 배타 잠금을 잡으므로,
 * 이미 확인을 통과해 도는 이 작업의 통제 명령(멈추기 · 로그인 쓰기 · 정리 …)이 모두 끝난 뒤에야 놓는다 — 놓은 뒤에 뒤늦게 도는 명령이 다음 작업에 끼어들지 못한다.
 * 오래 도는 클로드명령만은 확인한 뒤 fd 8을 닫는다(잠금 명령이 끊김 정리를 기다리며 멈춰 서지 않게).
 * 배타: 로그인 쓰기와 정리는 서로 배타(-x)로 잡는다 — 시간 초과로 끊긴 로그인 쓰기가 끝나기 전에는 정리가 @@READY를 내지 못한다(v3 GPT GD1).
 */
const 잠금확인줄 = (작업ID, { 잠금루트 = null, 배타 = false } = {}) => `${잠금자리줄(잠금루트)}; [ ! -L "$LOCK_DIR" ] && [ ! -L "$LOCK_DIR/coding.lock" ] && [ ! -L "$LOCK_DIR/coding.owner" ] && [ ! -L "$LOCK_DIR/coding.op.lock" ] && [ -f "$LOCK_DIR/coding.lock" ] `
  + `&& { exec 8>>"$LOCK_DIR/coding.op.lock"; } && flock -w 120 ${배타 ? '-x' : '-s'} 8 `
  + `&& [ "$(cat "$LOCK_DIR/coding.owner" 2>/dev/null)" = ${ID확인(작업ID)} ] && { flock -n -E 75 "$LOCK_DIR/coding.lock" true && false || [ $? = 75 ]; } || { echo "coding lock not held" >&2; exit 92; }`;

/**
 * 작업 내내 잠금을 쥐고 있는 명령 — runner로 돈다. $LOCK_DIR(700)의 coding.lock(600)에 flock을 쥐고, 쥔 작업 ID를 coding.owner(600)로 갈아 끼운 뒤 @@LOCKED를 낸다.
 * stdin에서 @@CLEAN_RELEASE 줄을 받거나 stdin이 닫힐 때까지 쥔다(이 PC가 끊겨도 닫힌다). 쥔 뒤에는 자식 프로세스를 두지 않는다(read 내장 명령으로 기다린다).
 * @@CLEAN_RELEASE 없이 끊겼으면(이 PC가 정리를 마치지 못했다) 잠금 fd 9를 놓기 전에 claude-worker를 모두 멈추고 이 작업의 로그인을 지운다.
 * 멈추지 못했으면 coding.dirty가 남는다(다음 작업이 로그인을 쓰기 전에 다시 멈춘다).
 */
const 잠금명령 = (작업ID, 대기초 = 잠금대기초, 자리 = {}) => ['set -u', "trap '' PIPE HUP", 'umask 077', 원격PATH줄, 잠금자리줄(자리.잠금루트), 작업자리줄(작업ID, 자리),
  '[ ! -L "$LOCK_DIR" ] && mkdir -p "$LOCK_DIR" && [ -d "$LOCK_DIR" ] && [ ! -L "$LOCK_DIR" ] && [ -O "$LOCK_DIR" ] && chmod 700 "$LOCK_DIR" && [ ! -L "$LOCK_DIR/coding.lock" ] || exit 96',
  'exec 9>>"$LOCK_DIR/coding.lock" || exit 96',
  'chmod 600 "$LOCK_DIR/coding.lock" 2>/dev/null || true',
  `flock -n 9 || { echo "@@WAIT"; flock -w ${Number(대기초)} 9; } || exit 75`,
  `o="$LOCK_DIR/.owner.$$"; rm -f "$o"; printf %s ${작업ID} > "$o" && chmod 600 "$o" && mv -f "$o" "$LOCK_DIR/coding.owner" || { rm -f "$o"; exit 96; }`,
  'echo "@@LOCKED"',
  'clean=0; while IFS= read -r line; do [ "$line" = "@@CLEAN_RELEASE" ] && clean=1 && break; done',
  'rm -f "$LOCK_DIR/coding.owner"; echo "@@RELEASED"',
  // coding.lock(fd 9)을 놓기 전에 배타로 쥔다 — 이미 확인을 통과해 도는 이 작업의 통제 명령이 모두 끝나기를 기다린다(그 뒤에 오는 것은 표시가 없어 92로 막힌다).
  // 그것도 120초 안에 못 쥐면 무시하지 않고 coding.dirty를 남긴다 — 다음 작업이 로그인을 쓰기 전에 다시 멈춘다(v3 GPT GD1).
  'opl=0; { [ ! -L "$LOCK_DIR/coding.op.lock" ] && exec 8>>"$LOCK_DIR/coding.op.lock" && flock -w 120 -x 8; } && opl=1 || : > "$LOCK_DIR/coding.dirty"',
  멈추기함수,
  `if [ "$clean" != 1 ] || [ -e "$LOCK_DIR/coding.dirty" ]; then synk_stop </dev/null || true; ${작업로그인지우기(작업ID)} </dev/null; rm -f "$LOCK_DIR/.base-index.${작업ID}"; fi`,
  '[ "$opl" = 1 ] || : > "$LOCK_DIR/coding.dirty"',
].join('\n');

/**
 * 8슬롯 잠금 명령 — runner로 돈다. 서버의 8슬롯 준비 표식(/run/synk-claude-slots.ready · root가 방화벽 · 사용자 · sshd · RAM 자리를 모두 맞춘 뒤에만 쓴다)이 있으면
 * slot-1..8 가운데 coding.dirty가 없는 깨끗한 슬롯부터, 그다음 coding.dirty가 남은 슬롯 차례로 coding.lock에 flock -n을 시도해 처음 잡힌 슬롯을 쥔다.
 * 잡자마자 coding.dirty를 만든다(eager) — synk_stop이 그 슬롯의 claude-worker-N 프로세스가 0개임을 확인해야만 지워진다(Fable P1 #6).
 * 모두 쓰는 중이면 @@WAIT를 한 번 내고 1초마다 대기초까지 다시 본다(넘으면 75). 쥐면 @@SLOT <N> · @@LOCKED를 낸다.
 * 놓을 때는 단일 슬롯 잠금 명령과 같은 차례(coding.owner 지우기 → @@RELEASED → coding.op.lock 배타 → 필요하면 synk_stop · 이 작업의 로그인 지우기)를
 * 그 슬롯 안에서만 한다 — 멈추는 것은 claude-worker-N뿐이고 지우는 것은 slot-N의 이 작업 로그인과 기준 인덱스뿐이다. synk_stop은 잠금 fd 9를 닫고 돈다.
 * 표식이 없으면 단일 슬롯(claude-worker)으로 돌아간다(@@SLOT legacy 뒤 잠금명령과 같다). 자리.슬롯(--슬롯 N)을 주면 그 슬롯만 보고, 표식이 없으면 90으로 끝낸다.
 * 자리.슬롯범위는 그 범위 안만 후보로 본다 — 자리.범위기본(실시간 기본 1-8)이면 우선 그룹 5 6 7 8(clean→dirty)을 다 본 뒤에만 공유 그룹 4 3 2 1(clean→dirty) 차례, 명시 범위 · 예약 상한이면 시작..끝 차례다.
 * 슬롯을 고르기 전에 단일 슬롯 잠금 자리의 coding.lock에 공유 잠금(fd 7)을 잡고 끝까지 쥔다 — 예전 판(단일 슬롯 · 배타 잠금)과는 서로 배제하고
 * 8슬롯 작업끼리는 막지 않는다(GB1 · CB1). 그 대기도 대기초 안에 든다.
 */
const 멀티슬롯잠금명령 = (작업ID, 대기초 = 잠금대기초, 자리 = {}) => {
  ID확인(작업ID);
  const 원하는 = 자리.슬롯 == null ? null : 슬롯번호확인(자리.슬롯);
  // --슬롯범위(자리.슬롯범위)를 주면 그 범위 안의 슬롯만 후보다 — 범위 안이 모두 쓰는 중이면 다른 범위를 침범하지 않고 대기초까지 기다리다 75로 끝낸다.
  // 실시간 기본 범위(자리.범위기본)는 실시간기본순서(5 6 7 8 4 3 2 1)를 그 범위 안으로만 걸러 쓴다 — 5~8번 우선, 꽉 차면 4 → 1번 역순으로 빌린다.
  // 명시 범위 · 예약 강제 상한(SYNK_REMOTE_ALLOWED_SLOT_RANGE)은 예전처럼 시작..끝 오름차순이다.
  const 범위 = !원하는 && 자리.슬롯범위 ? 슬롯범위읽기(`${자리.슬롯범위.시작}-${자리.슬롯범위.끝}`) : null;
  const 범위후보 = 범위 && (자리.범위기본 ? 실시간기본순서.filter(n => n >= 범위.시작 && n <= 범위.끝) : 범위슬롯들(범위));
  const 후보 = 원하는 ? String(원하는) : (범위후보 || Array.from({ length: 최대슬롯수 }, (_, i) => i + 1)).join(' ');
  // 실시간 기본이면 우선 그룹(5~8)과 공유 그룹(4~1)으로 나눈다(GA2). 우선 그룹(5~8 clean→dirty)이 모두 잠겨 있을 때만
  // 공유 그룹(4→3→2→1 clean→dirty)을 시도한다 — 5번이 coding.dirty만 남긴 빈 슬롯이면 예약 몫인 깨끗한 4번보다 5번을 먼저 잡는다.
  // 그룹이 하나뿐이면(명시 슬롯 · 명시 범위 · 예약 상한 · 5-8 기본) 예전의 한 겹 clean→dirty 루프를 그대로 쓴다.
  const 그룹들 = 범위후보 && 자리.범위기본
    ? [범위후보.filter(n => n >= 실시간우선시작), 범위후보.filter(n => n < 실시간우선시작)].filter(g => g.length)
    : [];
  const 고르기줄 = 그룹들.length > 1 ? [
    `  for grp in ${그룹들.map(g => `"${g.join(' ')}"`).join(' ')}; do`,
    '    for pass in clean dirty; do',
    '      for c in $grp; do',
    '        d="$SL/slot-$c"',
    '        [ -d "$d" ] && [ ! -L "$d" ] && [ -O "$d" ] && [ ! -L "$d/coding.lock" ] && [ ! -L "$d/coding.dirty" ] || continue',
    // 1차(clean)는 coding.dirty가 없는 깨끗한 슬롯만, 2차(dirty)는 dirty 슬롯과 두 순회 사이에 방금 깨끗하게 풀린 슬롯까지 모두 시도한다(GA1).
    '        if [ "$pass" = clean ] && [ -e "$d/coding.dirty" ]; then continue; fi',
    '        exec 9>>"$d/coding.lock" || continue',
    // break 4: 1=for c, 2=for pass, 3=for grp, 4=while :;
    '        if flock -n 9; then s=$c; break 4; fi',
    '        exec 9>&-',
    '      done',
    '    done',
    '  done',
  ] : [
    '  for pass in clean dirty; do',
    `    for c in ${후보}; do`,
    '      d="$SL/slot-$c"',
    '      [ -d "$d" ] && [ ! -L "$d" ] && [ -O "$d" ] && [ ! -L "$d/coding.lock" ] && [ ! -L "$d/coding.dirty" ] || continue',
    // 1차 clean 우선, 2차는 dirty 슬롯과 방금 깨끗하게 풀린 슬롯 모두 시도한다(GA1) — 아직 잠긴 슬롯은 flock -n이 곧바로 실패해 넘어간다.
    '      if [ "$pass" = clean ] && [ -e "$d/coding.dirty" ]; then continue; fi',
    '      exec 9>>"$d/coding.lock" || continue',
    '      if flock -n 9; then s=$c; break 3; fi',
    '      exec 9>&-',
    '    done',
    '  done',
  ];
  return ['set -u', "trap '' PIPE HUP", 'umask 077', 원격PATH줄, `READY=${셸따옴(슬롯준비표식확인(자리.슬롯준비표식))}`,
    'if [ -f "$READY" ] && [ ! -L "$READY" ]; then',
    `SL=${셸따옴(슬롯잠금루트확인(자리.슬롯잠금루트))}; SJ=${셸따옴(슬롯작업루트확인(자리.슬롯작업루트))}; SA=${셸따옴(슬롯로그인루트확인(자리.슬롯인증루트))}`,
    '[ -d "$SL" ] && [ ! -L "$SL" ] && [ -O "$SL" ] || exit 96',
    's=; waited=0; t0=$SECONDS',
    // 단일 슬롯 잠금(coding.lock)에 공유 잠금(fd 7)을 잡아 이 셸이 끝날 때까지 쥔다(GB1 · CB1) — 8슬롯 작업끼리는 서로 막지 않고,
    // 예전 판의 단일 슬롯 클라이언트(같은 파일에 배타 잠금)와는 서로 기다린다. 그래야 두 판이 같은 고정 계정의 로그인을 함께 올리지 않는다.
    `LL=${셸따옴(잠금루트확인(자리.잠금루트))}`,
    '[ ! -L "$LL" ] && mkdir -p "$LL" && [ -d "$LL" ] && [ -O "$LL" ] && [ ! -L "$LL/coding.lock" ] || exit 96',
    'exec 7>>"$LL/coding.lock" || exit 96',
    'chmod 600 "$LL/coding.lock" 2>/dev/null || true',
    `if ! flock -n -s 7; then echo "@@WAIT"; waited=1; flock -s -w ${Number(대기초)} 7 || exit 75; fi`,
    // 멈추기 함수는 "$W" · "$LOCK_DIR"를 그때그때 읽는다 — 먼저 예전 판(claude-worker · 단일 슬롯 자리)을 보고, 슬롯을 쥔 뒤에는 그 슬롯으로 바꾼다.
    `W=claude-worker; LOCK_DIR="$LL"; LA=${셸따옴(인증루트확인(자리.단일인증루트 ?? 자리.인증루트))}`,
    멈추기함수만들기(슬롯사용자변수),
    // 예전 판이 비정상으로 끝나 claude-worker가 남았거나 그 판의 coding.dirty가 남았으면(GA7) 배타로 올려 멈추고 예전 로그인을 치운 뒤 공유로 내린다 —
    // 올리지 못하면(다른 8슬롯 작업이 공유로 쥐고 있다) 잠깐 놓았다 다시 쥐며 기다린다. 멈추지 못하면 93. 8슬롯 작업이 남긴 표시(slot-N)는 예전 판만 막는다(GA12).
    'legacy_dirty() { local x; x=$(synk_alive) || return 0; [ -n "$x" ] && return 0; [ -e "$LL/coding.dirty" ] && ! grep -q "^slot-" "$LL/coding.dirty" 2>/dev/null; }',
    'while legacy_dirty; do',
    '  if flock -n -x 7; then',
    '    synk_stop </dev/null 7>&- || { echo "stale legacy worker processes still running" >&2; exit 93; }',
    '    if [ ! -L "$LA" ]; then for a in "$LA"/* "$LA"/.[!.]*; do [ -e "$a" ] || [ -L "$a" ] || continue; sudo -n rm -rf -- "$a" </dev/null 7>&-; done; fi',
    '    flock -s 7 || exit 75',
    '  else',
    `    exec 7>&-; [ $((SECONDS-t0)) -lt ${Number(대기초)} ] || exit 75; [ "$waited" = 1 ] || { echo "@@WAIT"; waited=1; }`,
    `    sleep 0.$((RANDOM % 9 + 1)); exec 7>>"$LL/coding.lock" || exit 96; flock -s -w $((${Number(대기초)}-SECONDS+t0)) 7 || exit 75`,
    '  fi',
    'done',
    'while :; do',
    ...고르기줄,
    '  [ "$waited" = 1 ] || { echo "@@WAIT"; waited=1; }',
    `  [ $((SECONDS-t0)) -lt ${Number(대기초)} ] || exit 75`,
    '  sleep 1',
    'done',
    'LOCK_DIR="$SL/slot-$s"; AUTH_ROOT="$SA/slot-$s"; W="claude-worker-$s"',
    'chmod 600 "$LOCK_DIR/coding.lock" 2>/dev/null || true',
    ': > "$LOCK_DIR/coding.dirty" || exit 96',
    `o="$LOCK_DIR/.owner.$$"; rm -f "$o"; printf %s ${작업ID} > "$o" && chmod 600 "$o" && mv -f "$o" "$LOCK_DIR/coding.owner" || { rm -f "$o"; exit 96; }`,
    'echo "@@SLOT $s"; echo "@@LOCKED"',
    'clean=0; while IFS= read -r line; do [ "$line" = "@@CLEAN_RELEASE" ] && clean=1 && break; done',
    'rm -f "$LOCK_DIR/coding.owner"; echo "@@RELEASED"',
    'opl=0; { [ ! -L "$LOCK_DIR/coding.op.lock" ] && exec 8>>"$LOCK_DIR/coding.op.lock" && flock -w 120 -x 8; } && opl=1 || : > "$LOCK_DIR/coding.dirty"',
    `if [ "$clean" != 1 ] || [ -e "$LOCK_DIR/coding.dirty" ]; then synk_stop </dev/null 7>&- 9>&- || true; sudo -n rm -rf "$AUTH_ROOT/${작업ID}" "$AUTH_ROOT/${작업ID}"-[0-9]* </dev/null 7>&- 9>&-; rm -f "$LOCK_DIR/.base-index.${작업ID}"; fi`,
    '[ "$opl" = 1 ] || : > "$LOCK_DIR/coding.dirty"',
    // 슬롯 정리에 실패해 coding.dirty를 남기면 예전 판 자리에도 남긴다(GA12) — 공유 잠금을 놓은 뒤 곧바로 들어오는 예전 판 클라이언트가 그것을 보고 멈춘다.
    '[ ! -e "$LOCK_DIR/coding.dirty" ] || [ -e "$LL/coding.dirty" ] || echo "slot-$s" > "$LL/coding.dirty"',
    'exit 0',
    'fi',
    // 명시 슬롯 · 범위는 단일 슬롯으로 내려가지 않는다(다른 줄기 몫 침범 금지). 실시간 기본 범위(범위기본)만 예전 단일 슬롯으로 돈다.
    원하는 || (범위 && !자리.범위기본) ? 'echo "8 slots are not ready on the server" >&2; exit 90' : 'echo "@@SLOT legacy"',
    잠금명령(작업ID, 대기초, 자리),
  ].join('\n');
};

/**
 * 앞서 비정상으로 끝나 임대를 회수당한 작업(죽은작업ID)이 서버의 그 슬롯을 아직 쥐고 있는지 본다 — 슬롯 0은 단일 슬롯이다(GB5 · CB2).
 * 1) 그 슬롯의 coding.lock을 비차단으로 잡아 본다(슬롯 0은 공유 잠금 — 8슬롯 작업이 쥔 공유 잠금과는 부딪히지 않고 예전 판의 배타 잠금만 걸린다).
 * 2) 잡혀 있으면: coding.owner가 그 작업이거나 비었으면(넘기는 중 · 잠금 셸이 정리하는 중) @@STALE. 다른 작업이면(새 작업이 넘겨받았다)
 *    그 슬롯에 coding.dirty가 없고 죽은 작업의 RAM 로그인(<인증 루트>/<작업ID>*)도 하나도 남지 않았을 때만 @@CLEAR, 아니면 @@STALE(GA9).
 * 3) 비어 있으면 잡은 채로(fd 9) 그 슬롯 사용자의 남은 프로세스와 coding.dirty를 본다 — 하나라도 있으면 synk_stop을 돌리고, 실패하거나 coding.dirty가 남으면 @@STALE.
 *    그다음 죽은 작업의 RAM 로그인을 모두 지우고 다시 보아 하나라도 남으면 @@STALE(GA1). 다 지웠으면(스팟 선점 · 재부팅 뒤 낡은 coding.owner만 남은 경우도)
 *    그 작업의 낡은 coding.owner를 지우고 @@CLEAR.
 * 인증 루트는 슬롯 N이면 <슬롯 로그인 뿌리>/slot-N, 슬롯 0이면 단일 슬롯 로그인 뿌리다(자리.단일인증루트 — 슬롯자리만들기가 남긴다).
 */
function 비정상정리확인명령(죽은작업ID, 슬롯, 자리 = {}) {
  ID확인(죽은작업ID);
  const 단일 = 슬롯 === 0;
  const 자리글 = 단일 ? 미러잠금자리(자리.미러잠금루트, 자리.잠금루트) : `${슬롯잠금루트확인(자리.슬롯잠금루트)}/slot-${슬롯번호확인(슬롯)}`;
  const 인증글 = 단일 ? 인증루트확인(자리.단일인증루트 ?? (자리.인증루트 != null && !/\/slot-\d+$/.test(자리.인증루트) ? 자리.인증루트 : null))
    : `${슬롯로그인루트확인(자리.슬롯인증루트)}/slot-${슬롯번호확인(슬롯)}`;
  const id = 죽은작업ID;
  return ['set -u', 'umask 077', 원격PATH줄, `D=${셸따옴(자리글)}; LOCK_DIR="$D"; A=${셸따옴(인증글)}`,
    `synk_left_auth() { local f; for f in "$A/${id}" "$A/${id}"-[0-9]*; do if [ -e "$f" ] || [ -L "$f" ]; then return 0; fi; done; return 1; }`,
    '[ ! -L "$A" ] || { echo "@@STALE"; exit 0; }',
    '[ -e "$D" ] || [ -L "$D" ] || { if synk_left_auth; then echo "@@STALE"; else echo "@@CLEAR"; fi; exit 0; }',
    '[ -d "$D" ] && [ ! -L "$D" ] && [ ! -L "$D/coding.lock" ] && [ ! -L "$D/coding.dirty" ] && [ ! -L "$D/coding.owner" ] || { echo "@@STALE"; exit 0; }',
    'exec 9>>"$D/coding.lock" || { echo "@@STALE"; exit 0; }',
    'chmod 600 "$D/coding.lock" 2>/dev/null || true',
    `if ! flock -n ${단일 ? '-s' : '-x'} 9; then`,
    '  o=$(cat "$D/coding.owner" 2>/dev/null || true)',
    `  if [ -z "$o" ] || [ "$o" = ${id} ]; then echo "@@STALE"`,
    '  elif [ ! -e "$D/coding.dirty" ] && ! synk_left_auth; then echo "@@CLEAR"',
    '  else echo "@@STALE"; fi',
    '  exit 0',
    'fi',
    멈추기함수만들기(단일 ? 실행사용자 : 슬롯사용자이름(슬롯)),
    'L=$(synk_alive) || { echo "@@STALE"; exit 0; }',
    'if [ -e "$D/coding.dirty" ] || [ -n "$L" ]; then synk_stop </dev/null 9>&- || { echo "@@STALE"; exit 0; }; fi',
    '[ ! -e "$D/coding.dirty" ] || { echo "@@STALE"; exit 0; }',
    `sudo -n rm -rf "$A/${id}" "$A/${id}"-[0-9]* </dev/null 9>&-`,
    '! synk_left_auth || { echo "@@STALE"; exit 0; }',
    `[ "$(cat "$D/coding.owner" 2>/dev/null || true)" != ${id} ] || rm -f "$D/coding.owner"`,
    'echo "@@CLEAR"'].join('\n');
}

// ── 구독 계정 임대(account_leases) — 이 PC에서 동시에 도는 로컬 · 원격 작업들이 같은 계정의 OAuth 토큰을 함께 쓰지 않게 한다 ──
// 장부 코드는 로컬 워커(tools/오푸스워커.js)와 함께 쓰는 tools/lib/계정임대.cjs 한 곳에 있다(Wave 2C).
// 잠금 차례는 늘 「서버 슬롯 → 계정」이다(GB3) — 계정은 슬롯을 쥔 뒤에만 빌리고, 빌릴 때 그 슬롯 번호를 한 INSERT로 함께 적는다(GB6).
const { 계정열쇠, 프로세스살아있나, 프로세스시작시각조회, 시작시각ms, 내프로세스시작시각, 임대행낡음, 계정임대잡기, 남은사용가능계정있나,
  임대유효확인, 임대슬롯기록, 임대심장, 임대심장간격ms, 계정임대풀기, 이력지우기, 임대비정상표시, 임대목록, 후보점유조회, 자기부모교착 } = require('./lib/계정임대.cjs');

/** 무료 API 크레딧 키 후보를 계정 차례의 한 칸으로 — 단계 1(임박) · 3(나머지). 이름은 가린다. */
const 크레딧후보 = (k, 단계) => ({ 이름: `API ${무료크레딧.가리기(k.이름)}`, configDir: null, folder: null, 크레딧: k, 단계 });

/**
 * 임대 DB 자리(검수 r4 병합 P1-1) — 로컬 오푸스워커.임대DB경로결정(env)을 그대로 쓴다. 구독 폴더가 없는 NO_ROTATE 환경에서도 로컬과 같은
 * 공용 임대 DB(SYNK_OPUS_WORKER_STATE → 구독 폴더 → 홈 대체)를 보므로 원격이 단일 슬롯으로 빠지거나 --슬롯범위를 거절하지 않는다.
 * 예외는 SYNK_OPUS_NO_LEASE=1과 명시 시험 격리(주입한 오푸스 도구가 고정파일경로를 따로 줄 때)뿐이다.
 */
function 임대DB자리(오푸스, env) {
  if (env?.SYNK_OPUS_NO_LEASE === '1') return null;
  if (오푸스 && typeof 오푸스.고정파일경로 === 'function' && 오푸스.고정파일경로 !== 기본오푸스.고정파일경로) {
    const 파일 = 오푸스.고정파일경로(env);
    return 파일 ? 고정DB파일(파일) : null;
  }
  const 결정 = typeof 오푸스?.임대DB경로결정 === 'function' ? 오푸스.임대DB경로결정 : 기본오푸스.임대DB경로결정;
  return 결정(env || process.env);
}

/**
 * 잠금을 쥐자마자 앞 작업이 남긴 것을 치운다. claude-worker의 남은 프로세스를 모두 멈추고(못 멈추면 실패), 남은 로그인 자리를 모두 지운다.
 * 프로세스가 하나도 없으니 산 작업은 없다 — 실패 자동 보존(.keep-fail)은 30분, 직접 --유지(.keep)나 표시 없는 폴더는 3시간 지난 것만 지운다.
 * 다만 디스크 여유가 50GiB(SYNK_MIN_FREE_KB) 아래로 내려가면 30분/3시간이 안 지난 이 슬롯의 죽은 작업 폴더도 오래된 것부터 지워 자리를 만든다.
 */
const 버린작업치우기만들기 = (슬롯 = null) => {
  const 참조삭제 = 슬롯 == null
    ? 미러잠금아래('git -C "$MIRROR" update-ref -d "refs/synk-claude/${d##*/}"') + ' 2>/dev/null || true'
    : 미러잠금아래(`git -C "$MIRROR" update-ref -d "refs/synk-claude/slot-${슬롯번호확인(슬롯)}/\${d##*/}"`) + ' 2>/dev/null || true';
  return [
    '[ ! -L "$AUTH_ROOT" ] || { echo "auth root is a link" >&2; exit 94; }',
    'synk_stop </dev/null || { echo "stale worker processes still running" >&2; exit 93; }',
    'for a in "$AUTH_ROOT"/* "$AUTH_ROOT"/.[!.]*; do',
    '  [ -e "$a" ] || [ -L "$a" ] || continue',
    '  sudo -n rm -rf -- "$a" </dev/null',
    'done',
    '[ ! -L "$JOBS_ROOT" ] && mkdir -p "$JOBS_ROOT" && [ -O "$JOBS_ROOT" ] && chmod 711 "$JOBS_ROOT" || { echo "jobs root not mine" >&2; exit 94; }',
    // 남긴 작업은 남긴 때(runner 전용 $LOCK_DIR/.keep-fail.<ID>는 30분, .keep.<ID>나 표시 없는 폴더는 3시간)부터 센다.
    'for d in "$JOBS_ROOT"/*; do',
    '  [ -d "$d" ] && [ ! -L "$d" ] || continue',
    '  kf="$LOCK_DIR/.keep-fail.${d##*/}"; k="$LOCK_DIR/.keep.${d##*/}"',
    '  if [ -f "$kf" ] && [ ! -L "$kf" ]; then m="$kf"; lim=30; elif [ -f "$k" ] && [ ! -L "$k" ]; then m="$k"; lim=180; else m="$d"; lim=180; fi',
    '  if [ -n "$(find "$m" -maxdepth 0 -mmin "+$lim" 2>/dev/null || true)" ]; then',
    `    if sudo -n rm -rf -- "$d" </dev/null && [ ! -e "$d" ] && [ ! -L "$d" ]; then rm -f "$k" "$kf"; ${참조삭제}; else echo "[slot-gc] rm-failed \${d##*/}" >&2; fi`,
    '  fi',
    'done',
    // 디스크 여유가 50GiB(SYNK_MIN_FREE_KB) 아래면 공용 잠금(.gc-evict.lock) 아래에서 여유를 재확인하며 죽은 작업 폴더를 오래된 것부터 지운다(POSIX sh 호환 · SIGPIPE 방지).
    `min_kb="\${SYNK_MIN_FREE_KB:-${슬롯최소여유KB}}"`,
    'case "$min_kb" in ""|*[!0-9]*) min_kb=0;; esac',
    'if [ "$min_kb" -gt 0 ]; then',
    '  avail_kb=$(df -Pk "$JOBS_ROOT" 2>/dev/null | awk \'NR==2 {print $(NF-2)}\' || true)',
    '  case "$avail_kb" in ""|*[!0-9]*) avail_kb="$min_kb";; esac',
    '  if [ "$avail_kb" -lt "$min_kb" ] && [ ! -L "$MIRROR_LOCK_DIR" ] && mkdir -p "$MIRROR_LOCK_DIR" && [ -O "$MIRROR_LOCK_DIR" ] && [ ! -L "$MIRROR_LOCK_DIR/.gc-evict.lock" ]; then',
    '    for d in "$JOBS_ROOT"/*; do',
    '      [ -d "$d" ] && [ ! -L "$d" ] || continue',
    '      b="${d##*/}"; case "$b" in ""|.|..|*[!A-Za-z0-9._-]*) continue;; esac',
    '      kf="$LOCK_DIR/.keep-fail.$b"; k="$LOCK_DIR/.keep.$b"',
    '      if [ -f "$kf" ] && [ ! -L "$kf" ]; then m="$kf"; elif [ -f "$k" ] && [ ! -L "$k" ]; then m="$k"; else m="$d"; fi',
    '      printf "%s %s\\n" "$(stat -c %Y "$m" 2>/dev/null || echo 0)" "$b"',
    '    done | sort -n -k1,1 | { done_evict=0; while IFS=\' \' read -r _ts b; do',
    '      [ "$done_evict" = 0 ] || continue',
    '      d="$JOBS_ROOT/$b"; [ -n "$b" ] && [ -d "$d" ] && [ ! -L "$d" ] || continue',
    '      (',
    '        flock -w 30 6 || exit 0',
    '        avail_kb=$(df -Pk "$JOBS_ROOT" 2>/dev/null | awk \'NR==2 {print $(NF-2)}\' || true)',
    '        case "$avail_kb" in ""|*[!0-9]*) exit 10;; esac',
    '        [ "$avail_kb" -lt "$min_kb" ] || exit 10',
    `        if sudo -n rm -rf -- "$d" </dev/null && [ ! -e "$d" ] && [ ! -L "$d" ]; then rm -f "$LOCK_DIR/.keep.$b" "$LOCK_DIR/.keep-fail.$b"; ${참조삭제}; echo "[slot-gc] low-disk evicted $b" >&2; else echo "[slot-gc] low-disk rm-failed $b" >&2; fi`,
    '      ) 6>>"$MIRROR_LOCK_DIR/.gc-evict.lock" || { [ $? -eq 10 ] && done_evict=1 || true; }',
    '    done; }',
    '  fi',
    'fi',
    // 8슬롯이면 미러의 이 슬롯 작업 참조(refs/synk-claude/slot-N/<작업ID>) 가운데 작업 폴더가 이미 없는 것을 모두 지운다(GA5 · CA1) —
    // 정리명령이 미러 잠금을 5초 안에 못 잡아 남긴 참조도 여기서 치운다. 슬롯은 이 작업만 쥐므로 산 작업의 참조는 없다(이 작업의 참조는 아직 만들기 전이다).
    ...(슬롯 == null ? [] : [미러잠금아래(`git -C "$MIRROR" for-each-ref --format="%(refname)" "refs/synk-claude/slot-${슬롯번호확인(슬롯)}/" | while IFS= read -r r; do [ -d "$JOBS_ROOT/\${r##*/}" ] || git -C "$MIRROR" update-ref -d "$r"; done`) + ' 2>/dev/null || true']),
    // 끊겨 정리하지 못한 작업의 기준 인덱스와, 대응 폴더가 이미 없는 고아 보존 표시만 기한이 지나면 지운다(폴더가 살아 있는 마커는 지우지 않는다).
    'find "$LOCK_DIR" -maxdepth 1 -name ".base-index.*" -type f -mmin +180 -delete 2>/dev/null || true',
    'for f in "$LOCK_DIR"/.keep.* "$LOCK_DIR"/.keep-fail.*; do',
    '  [ -f "$f" ] && [ ! -L "$f" ] || continue',
    '  case "${f##*/}" in .keep-fail.*) id="${f##*/.keep-fail.}"; lim=30;; .keep.*) id="${f##*/.keep.}"; lim=180;; *) continue;; esac',
    '  [ ! -e "$JOBS_ROOT/$id" ] && [ ! -L "$JOBS_ROOT/$id" ] || continue',
    '  [ -n "$(find "$f" -maxdepth 0 -mmin "+$lim" 2>/dev/null || true)" ] && rm -f -- "$f"',
    'done',
  ].join('\n');
};
const 버린작업치우기 = 버린작업치우기만들기(null);
/** 미러에 남기는 이 작업의 참조 — 8슬롯이면 슬롯별 이름 아래에 둔다(GA5 · CA1). */
const 작업참조 = (작업ID, 슬롯 = null) => `refs/synk-claude/${슬롯 == null ? '' : `slot-${슬롯번호확인(슬롯)}/`}${ID확인(작업ID)}`;

/** origin 주소를 로그인 정보 없는 https 주소로 바꾼다. 바꿀 수 없으면 null. */
function 공개주소(url) {
  const s = String(url || '').trim();
  const ssh = /^(?:ssh:\/\/)?git@([A-Za-z0-9.-]+)[:/]([A-Za-z0-9._/-]+)$/.exec(s);
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`;
  const web = /^https:\/\/(?:[^@/]*@)?([A-Za-z0-9.-]+\/[A-Za-z0-9._/-]+)$/.exec(s);
  return web ? `https://${web[1]}` : null;
}

/**
 * 준비 — runner로 돈다. 도구와 sudo -n -u claude-worker를 확인하고, 잠금 · 멈추기 · 청소를 거쳐 작업 폴더를 만든다.
 * 미러는 runner 것이고 누구나 읽기만 한다(umask 022 · core.sharedRepository 0644 · chmod -R a+rX). 처음에는 runner의 ~/repo(push 전 시험 저장소)를 읽기만 해서 채우고,
 * 없으면 origin, 그것도 없으면 빈 미러로 둔다(뒤의 묶음 보내기가 기준 커밋을 채운다). 채우다 끊긴 미러(synk-filling)는 비우고 다시 채운다.
 */
function 준비명령({ 작업ID, 머리, 원본주소, ...자리 }) {
  // 원본이 비공개라 로그인 없이 받지 못해도 멈추지 않는다 — 빈 미러로 두면 뒤의 동기화가 이 PC의 커밋 묶음으로 채운다.
  // 네트워크가 멈춰도 미러 잠금을 끝없이 쥐지 않게 시간 한도를 둔다(8슬롯이 같은 잠금을 기다린다) — 처음 채우기는 커서 넉넉히 둔다.
  const 복제 = 원본주소 ? `timeout 300 env GIT_TERMINAL_PROMPT=0 git -C "$M" fetch -q --no-tags ${셸따옴(원본주소)} "+refs/*:refs/*" || true` : ':';
  // 이미 있는 미러도 이미 push된 커밋을 따라잡는다(되도록만 — 실패해도 이어 간다). 그러면 서버에 있는 커밋을 다시 묶지 않고, 비밀 이름 검사도 그 커밋을 다시 보지 않는다.
  const 따라잡기 = 원본주소 ? `timeout 20 env GIT_TERMINAL_PROMPT=0 git -C "$M" fetch -q --no-tags ${셸따옴(원본주소)} "+refs/heads/*:refs/remotes/origin/*" 2>/dev/null || true` : ':';
  const 사용자 = 실행자(자리);
  return ['set -euo pipefail', 'umask 077', 원격PATH줄, 작업자리줄(작업ID, 자리),
    'for c in claude git node flock ps pkill sudo; do command -v "$c" >/dev/null || { echo "missing: $c" >&2; exit 90; }; done',
    `sudo -n -u ${사용자} true </dev/null || { echo "cannot run as ${사용자}" >&2; exit 90; }`,
    잠금확인줄(작업ID, 자리),
    멈추기함수만들기(사용자),
    버린작업치우기만들기(자리.슬롯 ?? null),
    'mkdir -m 700 "$JOB_DIR"',
    'M="$MIRROR"',
    // 미러는 모든 슬롯이 함께 쓴다 — 쓰기는 모두 단일 슬롯 잠금 자리의 .mirror.lock 하나로 줄을 선다.
    '[ ! -L "$MIRROR_LOCK_DIR" ] && mkdir -p "$MIRROR_LOCK_DIR" && [ -O "$MIRROR_LOCK_DIR" ] || exit 96',
    '(',
    '  umask 022',
    '  flock -w 500 9',
    '  [ ! -L "$M" ] && mkdir -p "$M" && [ -O "$M" ] || exit 96',
    '  if [ ! -d "$M/objects" ] || [ -e "$M/synk-filling" ]; then',
    '    find "$M" -mindepth 1 -maxdepth 1 -exec rm -rf -- {} +',
    '    touch "$M/synk-filling"',
    '    git init -q --bare "$M"',
    '    git -C "$M" config gc.auto 0',
    '    git -C "$M" config core.sharedRepository 0644',
    `    if [ -d "$HOME/repo/.git" ] && git -C "$M" fetch -q --no-tags "$HOME/repo" "+refs/*:refs/*"; then :; else ${복제}; fi`,
    '    rm -f "$M/synk-filling"',
    '  else',
    '    if [ -d "$HOME/repo/.git" ]; then timeout 120 git -C "$M" fetch -q --no-tags "$HOME/repo" "+refs/heads/*:refs/heads/*" "+refs/remotes/*:refs/remotes/*" 2>/dev/null || true; fi',
    `    ${따라잡기}`,
    '  fi',
    // 다른 슬롯이 읽는 동안 자동 gc · maintenance가 객체를 치우지 않게 끈다(Fable P2).
    '  git -C "$M" config gc.auto 0; git -C "$M" config maintenance.auto false',
    '  git -C "$M" config core.sharedRepository 0644',
    '  chmod -R a+rX "$M"',
    ') 9>>"$MIRROR_LOCK_DIR/.mirror.lock"',
    `if git -C "$M" cat-file -e ${머리}^{commit} 2>/dev/null; then echo "@@HAS"; fi`,
    // 8슬롯 서버면(단일 슬롯으로 돌더라도) 알린다 — 미푸시 커밋을 다른 슬롯이 읽는 공용 미러에 넣지 않게(GA10).
    `READY=${셸따옴(슬롯준비표식확인(자리.슬롯준비표식))}; if [ -f "$READY" ] && [ ! -L "$READY" ]; then echo "@@MULTI_SERVER"; fi`,
    // 최근 동기화 지점을 맨 앞에 낸다 — 참조가 많아 200개에서 잘려도 빠지지 않는다.
    'for r in refs/synk-base/last refs/remotes/origin/master refs/heads/master; do git -C "$M" rev-parse -q --verify "$r^{commit}" | sed "s/^/@@TIP /" || true; done',
    'git -C "$M" for-each-ref --format="@@TIP %(objectname)" refs/heads refs/remotes refs/synk-claude | sort -u | awk "NR<=200"',
    'echo "@@READY"',
  ].join('\n');
}

/** 묶음으로 미러에 없는 커밋을 채운다 — runner로 돈다. 묶음은 runner 전용 $LOCK_DIR에 잠깐 둔다. */
const 동기화명령 = ({ 작업ID, 머리, ...자리 }) => ['set -euo pipefail', 'umask 022', 원격PATH줄, 작업자리줄(작업ID, 자리), 잠금확인줄(작업ID, 자리), 'M="$MIRROR"',
  'B=$(mktemp "$LOCK_DIR/.bundle.XXXXXX")', 'trap \'rm -f "$B"\' EXIT', 'cat > "$B"',
  '(', '  flock -w 300 9',
  `  if ! git -C "$M" cat-file -e ${머리}^{commit} 2>/dev/null; then git -C "$M" fetch -q --no-tags "$B" "+refs/synk-claude/${작업ID}:refs/synk-claude/${작업ID}"; fi`,
  // 작업 참조는 정리 때 지워진다 — 다음 작업이 여기서부터 증분만 보내게 지우지 않는 기준 참조를 남긴다.
  `  git -C "$M" update-ref refs/synk-base/last ${머리}`,
  '  chmod -R a+rX "$M"',
  ') 9>>"$MIRROR_LOCK_DIR/.mirror.lock"',
  `git -C "$M" cat-file -e ${머리}^{commit}`, 'echo "@@READY"'].join('\n');

/**
 * 빈 작업 폴더(와 작업별 HOME)만 claude-worker에게 넘긴다 — 저장소 내용은 넘긴 뒤 claude-worker가 꺼낸다(11GB를 chown -hR로 훑지 않고,
 * 파일 소유자와 .git/index의 stat 캐시가 처음부터 claude-worker로 맞는다). 넘긴 뒤에는 runner가 그 안에서 git이나 node를 runner 권한으로 돌리지 않는다.
 */
const 넘기기줄만들기 = (사용자 = 실행사용자) => { const u = 사용자확인(사용자); return `sudo -n chown ${u}:${u} "$JOB_DIR" "$JOB_DIR/home" </dev/null && sudo -n chmod 700 "$JOB_DIR" "$JOB_DIR/home" </dev/null`; };
const 넘기기줄 = 넘기기줄만들기(실행사용자);
/** 작업마다 따로인 TMPDIR($JOB_DIR/tmp · 700)도 넘긴다 — 다른 슬롯의 사용자와 /tmp를 함께 쓰지 않는다(Fable P1 #7). */
const 임시넘기기줄 = (사용자 = 실행사용자) => { const u = 사용자확인(사용자); return `sudo -n chown ${u}:${u} "$JOB_DIR/tmp" </dev/null && sudo -n chmod 700 "$JOB_DIR/tmp" </dev/null`; };
/** claude를 띄우기 전의 깨끗한 .git/index를 runner 전용 $LOCK_DIR에 남긴다 — 회수가 이것으로 stat 캐시를 이어 받아 바뀐 파일만 다시 해싱한다. */
const 기준인덱스 = id => `"$LOCK_DIR/.base-index.${ID확인(id)}"`;
const 기준인덱스남기기 = (id, 사용자 = 실행사용자) => `cd / && ${내려가기만들기(사용자)} cat "$JOB_DIR/work/.git/index" </dev/null > ${기준인덱스(id)} && chmod 600 ${기준인덱스(id)}`;

// 작업 폴더를 꺼내는 claude-worker 쪽 셸 — $1 작업 폴더 · $2 미러 · $3 node_modules 캐시 · $4 앞길(있을 때만). 작은따옴표를 쓰지 않는다.
// 꺼냄이 거짓이면(8슬롯 · 미러에 없는 커밋) 꺼내지 않고 비워 둔다 — 슬롯동기화명령이 작업 폴더 안으로 커밋을 받은 뒤 꺼낸다.
const 꺼내기조각 = (머리, 꺼냄 = true) => ['set -eu', 'umask 077', 'cd "$1"',
  'git -c safe.directory="$2" clone -q --no-checkout --shared -c core.autocrlf=false -c core.quotePath=false -c gc.auto=0 "$2" work 2>/dev/null',
  'cd work', 'git config user.name synk-worker', 'git config user.email worker@synk.invalid',
  'git remote set-url --push origin no-push-from-remote-worker',
  ...(꺼냄 ? [`git checkout -q --detach ${머리}`] : []),
  // 작업마다 따로 베껴 쓴다 — 한 작업이 node_modules를 고쳐도 공용 캐시와 다음 작업에 번지지 않는다.
  'mkdir -p .git/info', 'echo /node_modules >> .git/info/exclude',
  // 꺼내지 않으면(뒤에 슬롯동기화명령이 꺼낸다) node_modules는 그 체크아웃 뒤에 베낀다(GA3).
  ...(꺼냄 ? ['if [ -d "$3/node_modules" ] && [ ! -e node_modules ] && [ ! -L node_modules ]; then cp -a "$3/node_modules" node_modules; fi'] : []),
  '[ "$#" -lt 4 ] || mkdir -p -- "$4"'].join('; ');

/**
 * 작업 폴더를 만든다 — runner는 미러에 작업 참조를 잡고 빈 폴더만 넘긴 뒤, 꺼내기는 claude-worker로 내려가서 한다.
 * 넘김이면(이 PC의 미커밋 변경이 없으면) claude를 띄우기 전의 인덱스를 남긴다(있으면 변경쓰기명령이 기준 커밋을 만든 뒤 남긴다).
 */
const 작업본명령 = ({ 작업ID, 머리, 앞길, 넘김 = true, 꺼냄 = true, ...자리 }) => { const 사용자 = 실행자(자리); return ['set -euo pipefail', 'umask 077', 원격PATH줄, 작업자리줄(작업ID, 자리), 잠금확인줄(작업ID, 자리), 'M="$MIRROR"',
  // 일하는 동안 이 커밋이 지워지지 않게 잡아 둔다(모든 슬롯이 함께 쓰는 미러 잠금 아래에서). 미러에 없는 커밋이면(꺼냄 거짓) 잡을 것이 없다.
  ...(꺼냄 ? [미러잠금아래(`git -C "$M" update-ref ${작업참조(작업ID, 자리.슬롯 ?? null)} ${머리}`)] : []),
  'mkdir -m 700 "$JOB_DIR/home"', // claude-worker의 작업별 HOME — 고정 홈(/home/claude-worker, root 것 555)은 쓰지 않는다
  'mkdir -m 700 "$JOB_DIR/tmp"',
  넘기기줄만들기(사용자),
  임시넘기기줄(사용자),
  `cd / && ${내려가기만들기(사용자)} /bin/sh -c '${꺼내기조각(머리, 꺼냄)}' sh "$JOB_DIR" "$M" "$NODE_CACHE"${앞길 ? ` ${셸따옴(앞길)}` : ''}`,
  ...(넘김 && 꺼냄 ? [기준인덱스남기기(작업ID, 사용자)] : []),
  'echo "@@READY"'].join('\n'); };

// 슬롯 작업 폴더 안으로만 커밋을 받는 슬롯 사용자 쪽 셸 — $1 작업 폴더 · $2 작업 ID · $3 머리 · $4 node_modules 캐시. stdin은 커밋 묶음이다. 작은따옴표를 쓰지 않는다.
// 묶음은 그 슬롯 사용자 것(600)으로 작업 폴더(700)에 잠깐 두고, 받거나 못 받거나(중간에 죽어도 EXIT에서) 곧바로 지운다(GA4).
// node_modules는 꺼낸 바로 뒤에 베낀다(GA3 — 작업본명령은 꺼내지 않을 때 베끼지 않는다).
const 슬롯받기조각 = ['set -eu', 'umask 077', 'B="$1/.sync.bundle"', 'synk_rm_bundle() { rm -f "$B"; }', 'trap synk_rm_bundle EXIT', 'rm -f "$B"', 'cat > "$B"', 'cd "$1/work"',
  'if git fetch -q --no-tags "$B" "+refs/synk-claude/$2:refs/synk-claude/$2"; then rm -f "$B"; else rm -f "$B"; exit 1; fi',
  'git checkout -q --detach "$3"',
  'if [ -d "$4/node_modules" ] && [ ! -e node_modules ] && [ ! -L node_modules ]; then cp -a "$4/node_modules" node_modules; fi'].join('; ');

/**
 * 8슬롯에서 아직 push하지 않은 커밋을 받는다(GB8) — 공용 미러(모든 슬롯이 읽는다)에는 넣지 않고, 그 슬롯 사용자로 내려가 그 사용자만 여는
 * $JOB_DIR/work(700) 안으로만 받은 뒤 꺼낸다. 다른 슬롯의 claude-worker-M은 그 커밋 객체를 읽을 수 없다.
 * 넘김이면(이 PC의 미커밋 변경이 없으면) 꺼낸 뒤 claude를 띄우기 전의 인덱스를 남긴다.
 */
const 슬롯동기화명령 = ({ 작업ID, 머리, 넘김 = true, ...자리 }) => { const 사용자 = 실행자(자리); return ['set -euo pipefail', 'umask 077', 원격PATH줄, 작업자리줄(작업ID, 자리), 잠금확인줄(작업ID, 자리),
  // 디스크가 차서(ENOSPC) 묶음 쓰기가 중간에 죽어도 runner 쪽에서 한 번 더 지운다(GA4).
  'B="$JOB_DIR/.sync.bundle"', 'trap \'sudo -n rm -f "$B" </dev/null 2>/dev/null || true\' EXIT',
  `cd / && ${내려가기만들기(사용자)} /bin/sh -c '${슬롯받기조각}' sh "$JOB_DIR" ${ID확인(작업ID)} ${머리} "$NODE_CACHE"`,
  `cd / && ${내려가기만들기(사용자)} git -C "$JOB_DIR/work" cat-file -e ${머리}^{commit} </dev/null`,
  ...(넘김 ? [기준인덱스남기기(작업ID, 사용자)] : []),
  'echo "@@READY"'].join('\n'); };

// 서버의 node에서 도는 조각들 — 명령으로 실려 가므로 ASCII로만 적는다.
const 읽기조각 = 'const R=f=>{let s="";process.stdin.setEncoding("utf8");process.stdin.on("data",d=>s+=d);process.stdin.on("end",()=>f(JSON.parse(s)))};';

const 로그인쓰기조각 = `${읽기조각}const fs=require("fs"),d=process.argv[1];R(o=>{for(const k of [".credentials.json",".claude.json"])if(o[k]!==undefined){fs.writeFileSync(d+"/"+k,o[k],{mode:0o600,flag:"wx"});fs.chmodSync(d+"/"+k,0o600)}console.log("@@READY")})`;

/**
 * 이 시도의 로그인을 RAM에 쓴다 — runner가 잠금 · 멈추기(coding.dirty 포함) · 로그인 뿌리(runner 것 · 711 · tmpfs)를 확인하고 시도 자리를 만들어 넘긴 뒤,
 * 파일 쓰기만 claude-worker로 내려가서 한다(wx · 0600). 앞 작업 · 앞 시도의 프로세스가 하나라도 남았으면 먼저 모두 멈추고, 못 멈추면 쓰지 않는다.
 */
const 로그인쓰기명령 = (작업ID, { 시도 = 1, ...자리 } = {}) => ['set -euo pipefail', 'umask 077', 원격PATH줄, 작업자리줄(작업ID, { 시도, ...자리 }),
  잠금확인줄(작업ID, { ...자리, 배타: true }),
  멈추기함수만들기(실행자(자리)),
  'synk_stop </dev/null || { echo "stale worker processes still running" >&2; exit 93; }',
  '[ ! -e "$LOCK_DIR/coding.dirty" ] || { echo "dirty stop marker remains" >&2; exit 93; }',
  // 남이 먼저 만든 자리나 RAM이 아닌 곳에는 쓰지 않는다.
  인증루트검사줄,
  `sudo -n rm -rf "$AUTH_DIR" </dev/null && mkdir -m 700 "$AUTH_DIR" && sudo -n chown ${실행자(자리)}:${실행자(자리)} "$AUTH_DIR" </dev/null`,
  `cd / && ${내려가기만들기(실행자(자리))} node -e ${셸따옴(로그인쓰기조각)} "$AUTH_DIR"`].join('\n');

/** 크레딧 시도의 RAM 자리에 쓰는 조각 — .api-key(0600 · wx)와 빈 settings.json만 쓴다. .credentials.json이 있으면 멈춘다. */
const 크레딧키쓰기조각 = `${읽기조각}const fs=require("fs"),d=process.argv[1];R(o=>{if(typeof o.key!=="string"||!/^sk-ant-[A-Za-z0-9_-]+$/.test(o.key))throw Error("bad key");`
  + 'let c=false;try{fs.lstatSync(d+"/.credentials.json");c=true}catch(e){}if(c)throw Error("credentials present");'
  + 'fs.writeFileSync(d+"/.api-key",o.key,{mode:0o600,flag:"wx"});fs.chmodSync(d+"/.api-key",0o600);'
  + 'fs.writeFileSync(d+"/settings.json","{}",{mode:0o600,flag:"wx"});fs.chmodSync(d+"/settings.json",0o600);console.log("@@READY")})';

/**
 * 크레딧 시도의 API 키를 RAM에 쓴다 — 로그인쓰기명령과 같은 잠금 · 멈추기 · tmpfs(noswap) 확인 뒤, 시도 자리에 .api-key와 빈 settings.json만 둔다.
 * 키는 SSH stdin으로만 보낸다(명령줄에 없다). .credentials.json은 쓰지 않는다 — 시도가 끝나면 로그인폐기명령이 자리째 지운다(--유지여도).
 */
const 크레딧키쓰기명령 = (작업ID, { 시도 = 1, ...자리 } = {}) => ['set -euo pipefail', 'umask 077', 원격PATH줄, 작업자리줄(작업ID, { 시도, ...자리 }),
  잠금확인줄(작업ID, { ...자리, 배타: true }),
  멈추기함수만들기(실행자(자리)),
  'synk_stop </dev/null || { echo "stale worker processes still running" >&2; exit 93; }',
  '[ ! -e "$LOCK_DIR/coding.dirty" ] || { echo "dirty stop marker remains" >&2; exit 93; }',
  인증루트검사줄,
  `sudo -n rm -rf "$AUTH_DIR" </dev/null && mkdir -m 700 "$AUTH_DIR" && sudo -n chown ${실행자(자리)}:${실행자(자리)} "$AUTH_DIR" </dev/null`,
  `cd / && ${내려가기만들기(실행자(자리))} node -e ${셸따옴(크레딧키쓰기조각)} "$AUTH_DIR"`].join('\n');

const 로그인읽기조각 = 'const fs=require("fs"),p=process.argv[1]+"/.credentials.json";let o={none:true};try{const s=fs.lstatSync(p);if(s.isFile()&&s.size<262144)o={data:fs.readFileSync(p).toString("base64")}}catch(e){}console.log("@@SYNK "+JSON.stringify(o))';

/**
 * 되받기 — runner가 한 SSH 안에서 claude-worker의 프로세스를 모두 멈춘 것을 확인한 뒤 곧바로 auth status를 claude-worker로 보고, 그 뒤에도 하나도 없음을 다시 확인하고,
 * .credentials.json을 claude-worker 권한으로 읽는다(lstat으로 보통 파일만). 확인과 읽기 사이에 다른 프로세스가 파일을 바꿀 틈이 없다.
 * auth status의 출력은 runner 전용 $LOCK_DIR의 임시 파일에 받는다(claude-worker는 그 자리를 열 수 없다).
 * auth status는 종료 코드까지 본다(시간 초과 124 등이면 @@AUTH_ERR <코드>만 내고 끝낸다). 정상이면 @@AUTH(base64) · @@SYNK · @@PULL_OK를 낸다.
 * 로그인 자리는 여기서 지우지 않는다 — 응답이 끊겨도 다시 되받을 수 있게, 이 PC가 판정을 마친 뒤 로그인폐기명령으로 지운다.
 */
const 로그인회수명령 = (작업ID, { 시도 = 1, ...자리 } = {}) => ['set -u', 원격PATH줄, 작업자리줄(작업ID, { 시도, ...자리 }), 잠금확인줄(작업ID, 자리), 멈추기함수만들기(실행자(자리)),
  'synk_stop </dev/null || { echo "worker processes still running" >&2; exit 93; }',
  'AS_OUT=$(mktemp "$LOCK_DIR/.auth-status.XXXXXX") || exit 96',
  `(cd / && ${내려가기만들기(실행자(자리))} CLAUDE_CONFIG_DIR="$AUTH_DIR" DISABLE_AUTOUPDATER=1 timeout -k 5 25 claude auth status) </dev/null >"$AS_OUT" 2>/dev/null; AS_RC=$?`,
  'L=$(synk_alive) && [ -z "$L" ] || { rm -f "$AS_OUT"; echo "worker processes left after auth status" >&2; exit 93; }',
  'if [ "$AS_RC" != 0 ]; then rm -f "$AS_OUT"; echo "@@AUTH_ERR $AS_RC"; exit 0; fi',
  `a=$(head -c 1048576 "$AS_OUT" | base64 | tr -d '\\n'); rm -f "$AS_OUT"; echo "@@AUTH $a"`,
  `cd / && ${내려가기만들기(실행자(자리))} node -e ${셸따옴(로그인읽기조각)} "$AUTH_DIR" </dev/null && echo "@@PULL_OK"`].join('\n');

const 로그인폐기명령 = (작업ID, { 시도 = 1, ...자리 } = {}) => [작업자리줄(작업ID, { 시도, ...자리 }), 'sudo -n rm -rf "$AUTH_DIR"', '[ ! -e "$AUTH_DIR" ] && [ ! -L "$AUTH_DIR" ] && echo "@@READY"'].join('\n');

/** SSH가 끊겨도 서버에 남은 claude와 그 자식을 멈춘다. 잠금을 쥔 동안에만 돌고, 모두 죽은 것을 확인했을 때만 @@STOPPED_OK를 낸다. */
const 멈추기명령 = (작업ID, 자리 = {}) => [원격PATH줄, 작업자리줄(작업ID, 자리), 잠금확인줄(작업ID, 자리), 멈추기함수만들기(실행자(자리)), 'synk_stop </dev/null && echo "@@STOPPED_OK"'].join('\n');

/**
 * 끝 정리 — 잠금을 쥔 동안에만 남은 프로세스를 멈추고, 이 작업의 모든 시도의 로그인을 지운다. 멈췄고 로그인 자리가 하나도 남지 않았을 때만 @@READY.
 * 미러의 작업 참조는 미러 잠금을 5초만 기다려 지운다(CB6) — 다른 슬롯의 긴 fetch 때문에 정리가 시간 한도를 넘지 않게. 못 지운 참조는 버린작업치우기가 3시간 뒤 치운다.
 */
const 정리명령 = (작업ID, { 남김, 자동남김 = false, ...자리 }) => [원격PATH줄, 작업자리줄(작업ID, 자리), 잠금확인줄(작업ID, { ...자리, 배타: true }), 멈추기함수만들기(실행자(자리)), 'synk_stop </dev/null; ok=$?', `${작업로그인지우기(작업ID)} </dev/null`, `rm -f ${기준인덱스(작업ID)}`,
  // 남기면 남긴 때를 runner 전용 자리에 적는다 — 직접 --유지는 .keep(3시간), 실패 자동 보존은 .keep-fail(30분)이다.
  // 남길 때도 작업별 TMPDIR(claude의 임시 파일)은 지운다 — 프로세스가 모두 멈췄을 때만.
  ...(남김 ? [`if [ "$ok" = 0 ]; then sudo -n rm -rf "$JOB_DIR/tmp" </dev/null; fi; ${자동남김 ? `rm -f "$LOCK_DIR/.keep.${작업ID}"; touch "$LOCK_DIR/.keep-fail.${작업ID}"` : `rm -f "$LOCK_DIR/.keep-fail.${작업ID}"; touch "$LOCK_DIR/.keep.${작업ID}"`}`]
    : [`rm -f "$LOCK_DIR/.keep.${작업ID}" "$LOCK_DIR/.keep-fail.${작업ID}"; if [ "$ok" = 0 ]; then sudo -n rm -rf "$JOB_DIR" </dev/null; ${미러잠금아래(`git -C "$MIRROR" update-ref -d ${작업참조(작업ID, 자리.슬롯 ?? null)}`, 5)} 2>/dev/null || true; fi`]),
  `left=0; for d in "$AUTH_ROOT/${작업ID}" "$AUTH_ROOT/${작업ID}"-[0-9]*; do if [ -e "$d" ] || [ -L "$d" ]; then left=1; fi; done`,
  'if [ "$ok" = 0 ] && [ "$left" = 0 ]; then echo "@@READY"; fi'].join('\n');

const 변경쓰기조각 = `${읽기조각}const fs=require("fs"),path=require("path"),W=process.argv[1];
const T=(r,mk)=>{const s=r.split("/");let p=W;for(const x of s.slice(0,-1)){p=path.join(p,x);let t=null;try{t=fs.lstatSync(p)}catch(e){if(e.code!=="ENOENT")throw e}
if(!t){if(!mk)return null;fs.mkdirSync(p)}else if(!t.isDirectory()||t.isSymbolicLink()){if(mk)throw Error("parent "+r);return null}}return path.join(p,s[s.length-1])};
R(o=>{for(const r of o.deletes){const p=T(r,false);if(!p)continue;fs.rmSync(p,{force:true});
let d=path.posix.dirname(r);while(d!=="."){try{fs.rmdirSync(path.join(W,d))}catch(e){break}d=path.posix.dirname(d)}}
const E=p=>{for(const x of fs.readdirSync(p)){const q=path.join(p,x),t=fs.lstatSync(q);if(t.isSymbolicLink()||!t.isDirectory())throw Error("not empty "+q);E(q)}fs.rmdirSync(p)};
for(const f of o.files){const p=T(f.path,true);let old=null;try{old=fs.lstatSync(p)}catch(e){}
if(old&&old.isSymbolicLink())fs.rmSync(p);else if(old&&old.isDirectory())E(p);fs.writeFileSync(p,Buffer.from(f.data,"base64"));if(f.mode==="100755")fs.chmodSync(p,0o755);else if(f.mode==="100644")fs.chmodSync(p,0o644)}
if(o.force&&o.force.length)require("child_process").execFileSync("git",["add","-f","--",...o.force],{cwd:W,stdio:"ignore"})})`;

const 제외경로들 = [':(exclude,glob)**/node_modules', ':(exclude,glob)**/node_modules/**', ':(exclude,glob)**/.tmp/**'];

// 기준 커밋을 만드는 claude-worker 쪽 셸 — $1 작업 폴더 · $2 변경쓰기조각. stdin(이 PC의 변경)은 node가 읽는다. 작은따옴표를 쓰지 않는다.
const 기준커밋조각 = ['set -eu', 'umask 077', 'cd "$1/work"', 'node -e "$2" "$1/work"',
  `git add -A -- . ${제외경로들.map(x => `"${x}"`).join(' ')}`,
  `git -c core.hooksPath=/dev/null -c commit.gpgSign=false commit -q --allow-empty --no-verify -m "${기준커밋글}"`,
  'git rev-parse HEAD'].join('; ');

/**
 * 이 PC의 미커밋 변경을 기준 커밋으로 만든다 — 작업 폴더는 이미 claude-worker 것이라 claude-worker로 내려가서 쓴다(claude는 아직 돌지 않았다).
 * 커밋한 뒤 claude를 띄우기 전의 인덱스를 runner 전용 $LOCK_DIR에 남긴다.
 */
const 변경쓰기명령 = (작업ID, 자리 = {}) => ['set -euo pipefail', 'umask 077', 원격PATH줄, 작업자리줄(작업ID, 자리), 잠금확인줄(작업ID, 자리),
  `b=$(cd / && ${내려가기만들기(실행자(자리))} /bin/sh -c '${기준커밋조각}' sh "$JOB_DIR" ${셸따옴(변경쓰기조각)})`,
  '[ -n "$b" ]', 기준인덱스남기기(작업ID, 실행자(자리)), 'echo "@@BASE $b"'].join('\n');

/**
 * claude를 서버에서 부르는 명령 — runner SSH가 잠금을 확인한 뒤 sudo -n -u claude-worker env -i로 곧바로 내려간다(bash · 로그인 셸을 거치지 않는다).
 * 빈 환경에 작업별 HOME($JOB_DIR/home) · PATH · $AUTH_DIR(RAM) 로그인만 주므로 과금 · 중첩 환경변수가 하나도 넘어가지 않고,
 * ~/.bashrc · ~/.profile · ~/.ssh/rc · ~/.gitconfig 같은 지속 스크립트를 읽지 않는다. 작업 폴더로는 /bin/sh가 들어간다.
 */
function 클로드명령({ 작업ID, 앞길, args, 한도초 = null, 시도 = 1, 크레딧 = false, 모델 = null, ...자리 }) {
  const 들어갈곳 = `"$JOB_DIR/work"${앞길 ? `/${셸따옴(앞길)}` : ''}`;
  // 크레딧 시도는 claude-worker(-N) 안의 /bin/sh가 RAM의 $AUTH_DIR/.api-key를 읽어 환경으로만 넘기고 곧바로 그 파일을 지운다
  // — SSH 명령줄 · ps argv에 키가 나오지 않고, claude가 도는 동안 파일 시스템에 .api-key가 남지 않는다.
  // 하위 에이전트도 본 모델로 돌게 CLAUDE_CODE_SUBAGENT_MODEL과 _FORCE=1(에이전트 정의의 model보다 우선)을 둔다(tools/lib/오푸스워커크레딧.js 크레딧자식환경과 같은 두 값).
  // CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1은 두지 않는다 — Claude Code 2.1.336 실기에서 Linux 서버는 bubblewrap이 없어 종료 1로 실패했다.
  // 대신 되받은 파일에 이번 실행이 서버로 보낸 키가 들어 있으면 아무것도 반영하지 않는다(묶음검사 금지키들).
  // 크레딧이 아니면(기본) 예전 명령과 바이트까지 같다.
  let 키읽기 = '';
  if (크레딧) {
    const i = args.indexOf('--model');
    const 하위모델 = String(모델 || (i >= 0 ? args[i + 1] : '') || 'claude-opus-5-6');
    // /bin/sh -c '…' 안에 큰따옴표로 들어간다 — 따옴표 · $ · 역따옴표 · 역슬래시가 들어갈 수 없는 꼴만 받는다.
    // Fable은 여기서 막지 않는다 — auto의 명령 길이 사전 검사도 이 함수를 부르고, 크레딧 시도 자체는 한번돌리기크레딧이 Fable을 거부한다.
    if (!/^[A-Za-z0-9._:@\[\]\/-]+$/.test(하위모델)) throw new 인자오류(`크레딧 실행의 모델 이름을 쓸 수 없다(${짧게(하위모델, 80)})`);
    키읽기 = 'AUTH_DIR="$CLAUDE_CONFIG_DIR"; ANTHROPIC_API_KEY=$(cat "$AUTH_DIR/.api-key") && [ -n "$ANTHROPIC_API_KEY" ] && rm -f "$AUTH_DIR/.api-key" || exit 98; export ANTHROPIC_API_KEY; '
      + `CLAUDE_CODE_SUBAGENT_MODEL="${하위모델}"; CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1; `
      + 'export CLAUDE_CODE_SUBAGENT_MODEL CLAUDE_CODE_SUBAGENT_MODEL_FORCE; ';
  }
  // 확인한 뒤 공유 잠금(fd 8)을 닫는다 — 오래 도는 claude가 쥐고 있으면 끊김 정리가 그만큼 기다린다(끊기면 이 PC가 이 SSH를 끊고 잠금 명령이 모두 멈춘다).
  return ['set -u', 원격PATH줄, 작업자리줄(작업ID, { 시도, ...자리 }), 잠금확인줄(작업ID, 자리), 'exec 8>&-',
    `cd / && exec ${내려가기만들기(실행자(자리))} CLAUDE_CONFIG_DIR="$AUTH_DIR" SYNK_REMOTE_JOB=${작업ID} DISABLE_AUTOUPDATER=1 /bin/sh -c 'cd "$1" || exit 97; shift; ${키읽기}exec "$@"' sh ${들어갈곳} `
      // 작업마다 따로인 TMPDIR — 다른 슬롯의 사용자와 /tmp의 임시 파일을 함께 쓰지 않는다(Fable P1 #7 · 작업본명령이 만든 $JOB_DIR/tmp).
      + `env TMPDIR="$JOB_DIR/tmp" ${한도초 ? `timeout -k 30 ${한도초} ` : ''}claude ${args.map(셸따옴).join(' ')}`,
  ].join('\n');
}

/**
 * 바뀐 파일을 모으는 명령 — runner가 잠금과 멈추기(0개)를 확인한 뒤 회수글을 claude-worker로 내려가서 돌린다(stdin으로 받는다).
 * claude가 고친 .git/config나 .gitattributes 필터가 있어도 runner 권한으로는 돌지 않는다.
 * 멈춘 뒤(claude-worker 프로세스 0개) $JOB_DIR/.collect-index를 지우고(claude가 심은 링크도 링크만 지운다) runner 전용 자리의 기준 인덱스를 새로 베껴 둔다 —
 * 회수글이 그 stat 캐시로 바뀐 파일만 다시 해싱한다. 기준 인덱스가 없거나 베끼지 못하면 지운 채로 두어 회수글이 HEAD에서 새로 읽는다.
 */
const 회수명령 = (작업ID, 자리 = {}) => ['set -u', 원격PATH줄, 작업자리줄(작업ID, 자리), 잠금확인줄(작업ID, 자리), 멈추기함수만들기(실행자(자리)),
  'synk_stop </dev/null || { echo "worker processes still running" >&2; exit 93; }',
  `cd / && sudo -n rm -f "$JOB_DIR/.collect-index" </dev/null; X=${기준인덱스(작업ID)}`,
  `if [ -f "$X" ] && [ ! -L "$X" ]; then ${내려가기만들기(실행자(자리))} /bin/sh -c 'umask 077; cat > "$1"' sh "$JOB_DIR/.collect-index" < "$X" || sudo -n rm -f "$JOB_DIR/.collect-index" </dev/null; fi`,
  `cd / && exec ${내려가기만들기(실행자(자리))} SYNK_JOB_DIR="$JOB_DIR" node -`].join('\n');

/**
 * 중간 회수 명령 — claude가 도는 동안 멈추지 않고 작업 폴더의 지금 모습을 모은다(서버가 끊겨도 이 PC에 중간 결과가 남게).
 * 회수명령과 같이 runner가 잠금을 확인한 뒤 claude-worker로 내려가 회수글(엿보기)을 돌린다. 다른 점은 셋이다.
 * ① synk_stop을 부르지 않는다. ② 확인한 뒤 공유 잠금(fd 8)을 닫는다(클로드명령과 같이 — 끝 정리의 배타 잠금이 이 명령을 기다리지 않게).
 * ③ 따로 쓰는 색인($JOB_DIR/.peek-index)에 기준 인덱스를 베껴 stat 캐시로 쓴다(.collect-index와 claude의 .git/index는 건드리지 않는다).
 */
const 중간회수명령 = (작업ID, 자리 = {}) => ['set -u', 원격PATH줄, 작업자리줄(작업ID, 자리), 잠금확인줄(작업ID, 자리), 'exec 8>&-',
  `cd / && sudo -n rm -f "$JOB_DIR/.peek-index" </dev/null; X=${기준인덱스(작업ID)}`,
  `if [ -f "$X" ] && [ ! -L "$X" ]; then ${내려가기만들기(실행자(자리))} /bin/sh -c 'umask 077; cat > "$1"' sh "$JOB_DIR/.peek-index" < "$X" || sudo -n rm -f "$JOB_DIR/.peek-index" </dev/null; fi`,
  `cd / && exec ${내려가기만들기(실행자(자리))} SYNK_JOB_DIR="$JOB_DIR" node -`].join('\n');

/**
 * 바뀐 파일을 모아 내는 서버 쪽 node 글(stdin으로 보낸다 — claude-worker로 돈다). claude가 커밋했든 안 했든 작업 폴더의 지금 모습을 기준 커밋과 견준다.
 * 작업 폴더는 $HOME이 아니라 runner가 넘긴 SYNK_JOB_DIR이고, 그 이름이 이 작업 ID여야 한다.
 * git이 지웠다(D)고 해도 작업 폴더에 보통 파일이 그대로 있으면(git rm --cached로 추적만 푼 무시 파일) 지운 것으로 내지 않는다 —
 * git이 정규화한 해시(hash-object --path — .gitattributes의 줄끝 변환 포함)가 기준과 같으면 빼고, 다르면 고친 것(M)으로 낸다(이 PC의 경로 · 비밀 이름 · 크기 검사는 그대로 받는다).
 * 부모 경로 가운데 링크나 폴더 아닌 것이 끼면 작업 폴더 밖을 읽지 않고 지운 것(D)으로 본다. 읽는 파일은 모두 실제 경로가 작업 폴더 안이어야 한다.
 * 없음(ENOENT · ENOTDIR)만 지운 것으로 보고, 권한 오류 같은 다른 실패는 되받기를 멈춘다(이 PC의 파일을 잘못 지우지 않게).
 * 회수명령이 기준 인덱스를 .collect-index로 베껴 두었으면 그 stat 캐시를 그대로 쓰고(claude가 커밋해 HEAD가 기준과 다르면 reset --mixed로 HEAD 트리에 맞춘다),
 * 없거나 맞추지 못하면 HEAD에서 새로 읽는다(read-tree). 어느 쪽이든 인덱스는 HEAD 트리와 같아 결과가 같다.
 */
function 회수글({ 작업ID, 기준, 엿보기 = false }) {
  ID확인(작업ID);
  if (!/^[0-9a-f]{40,64}$/.test(String(기준))) throw new Error('기준 커밋 꼴이 다르다');
  // 엿보기(중간 회수): claude가 도는 중이라 따로 쓰는 색인(.peek-index)을 쓰고, HEAD가 기준과 다르면 reset(ORIG_HEAD를 쓴다) 대신
  // 한 나무 read-tree -m으로 맞춘다 — claude의 .git/index와 참조를 하나도 건드리지 않는다. 결과의 꼴은 끝 회수와 같다.
  const 색인 = 엿보기 ? '.peek-index' : '.collect-index';
  const 맞추기 = 엿보기 ? 'git("read-tree","-m","HEAD")' : 'git("reset","--mixed","-q","HEAD")';
  return `const fs=require("fs"),path=require("path"),cp=require("child_process"),crypto=require("crypto");
const J=process.env.SYNK_JOB_DIR||"",W=J+"/work",I=J+"/${색인}",BASE="${기준}";
const env={...process.env,GIT_INDEX_FILE:I};
const git=(...a)=>{const r=cp.spawnSync("git",["-C",W,"-c","core.quotePath=false","-c","core.fsmonitor=false","-c","core.hooksPath=/dev/null",...a],{env,maxBuffer:268435456});if(r.status!==0)throw Error("git "+a[0]+": "+String(r.error||r.stderr).slice(0,300));return r.stdout};
const out=o=>console.log("@@SYNK "+JSON.stringify(o));
try{
if(!J||path.basename(J)!=="${작업ID}")throw Error("job dir");
const fresh=()=>{fs.rmSync(I,{force:true});git("read-tree","HEAD")},addAll=()=>git("add","-A","--",".",...${JSON.stringify(제외경로들)});
let seeded=false;try{if(fs.lstatSync(I).isFile())seeded=true}catch(e){}
if(seeded){try{if(git("rev-parse","HEAD").toString("utf8").trim()!==BASE)${맞추기}}catch(e){seeded=false}}
if(!seeded)fresh();
try{addAll()}catch(e){if(!seeded)throw e;fresh();addAll()}
const s=git("diff-index","--cached","--raw","-z","--no-renames","--no-abbrev",BASE,"--",".",...${JSON.stringify(제외경로들)}).toString("utf8").split("\\0");
const files=[];let total=0;
const realW=fs.realpathSync(W);
const inW=q=>{const r=fs.realpathSync(q);if(!r.startsWith(realW+path.sep))throw Error("outside work: "+q)};
const gone=e=>e&&(e.code==="ENOENT"||e.code==="ENOTDIR");
const add=(p,status,mode,bm)=>{const f={path:p,status,mode,baseMode:bm,size:0,sha256:null};files.push(f);
if(mode!=="100644"&&mode!=="100755")return;
const q=path.join(W,p),st=fs.lstatSync(q);if(!st.isFile())throw Error("not a file: "+p);inW(q);
total+=st.size;if(st.size>${받을파일최대})throw Error("file too large: "+p);if(total>${받을전체최대})throw Error("total too large");
const b=fs.readFileSync(q);f.size=b.length;f.sha256=crypto.createHash("sha256").update(b).digest("hex");f.data=b.toString("base64")};
const left=p=>{let q=W;for(const x of p.split("/").slice(0,-1)){q=path.join(q,x);let t;try{t=fs.lstatSync(q)}catch(e){if(gone(e))return null;throw e}
if(t.isSymbolicLink()||!t.isDirectory())return null}
const fp=path.join(W,p);let st;try{st=fs.lstatSync(fp)}catch(e){if(gone(e))return null;throw e}
if(!st.isFile())return null;inW(fp);return{fp,st}};
for(let i=0;i+1<s.length;i+=2){const m=/^:(\\d+) (\\d+) (\\w+) \\w+ ([A-Z])/.exec(s[i]),p=s[i+1];if(!m)throw Error("diff format");
if(m[4]!=="D"){add(p,m[4]==="A"?"A":"M",m[2],m[1]);continue}
const h=left(p);
if(!h){files.push({path:p,status:"D"});continue}
if((m[1]==="100644"||m[1]==="100755")&&git("hash-object","--path",p,"--",h.fp).toString("utf8").trim()===m[3])continue;
add(p,"M",h.st.mode&0o111?"100755":"100644",m[1])}
out({files})}catch(e){out({error:String(e.message||e)})}finally{if(J)fs.rmSync(I,{force:true})}
`;
}

/** 서버 점검 — runner로 돈다. claude-worker로 내려갈 수 있을 때만 @@READY(못 하면 @@NO_RUNAS). */
const 점검글 = ({ 미러루트 = null, 노드캐시 = null, 슬롯잠금루트 = null, 슬롯준비표식 = null } = {}) => [원격PATH줄, `MIRROR=${셸따옴(미러루트확인(미러루트))}; NODE_CACHE=${셸따옴(노드캐시확인(노드캐시))}`,
  'echo "@@CLAUDE $(claude --version 2>/dev/null | head -n 1)"',
  'if [ -d "$MIRROR/objects" ]; then echo "@@REPO"; fi',
  'if [ -d "$NODE_CACHE/node_modules" ]; then echo "@@NODE"; fi',
  // 8슬롯 — 준비 표식이 있을 때만: 내려 보낼 수 있는 슬롯 수(sudo -n -u claude-worker-N)와 지금 잠금이 쥐여 있는 슬롯 수(flock -n 실패)를 낸다.
  `READY=${셸따옴(슬롯준비표식확인(슬롯준비표식))}; SL=${셸따옴(슬롯잠금루트확인(슬롯잠금루트))}`,
  `if [ -f "$READY" ] && [ ! -L "$READY" ]; then r=0; b=0; for s in ${Array.from({ length: 최대슬롯수 }, (_, i) => i + 1).join(' ')}; do `
    + 'sudo -n -u "claude-worker-$s" true </dev/null 2>/dev/null && r=$((r+1)); f="$SL/slot-$s/coding.lock"; '
    + `{ [ -f "$f" ] && ! flock -n "$f" true 2>/dev/null; } && b=$((b+1)); done; echo "@@SLOTS $r/${최대슬롯수} $b"; fi`,
  `if sudo -n -u ${실행사용자} true </dev/null 2>/dev/null; then echo "@@READY"; else echo "@@NO_RUNAS"; fi`].join('\n');

/** 출력에서 「@@SYNK {…}」 줄을 찾아 읽는다. 없으면 null. */
function 답읽기(stdout) {
  const m = /^@@SYNK (.*?)\r?$/m.exec(String(stdout || ''));
  try { return m ? JSON.parse(m[1]) : null; } catch { return null; }
}
const 준비됨 = r => /^@@READY\r?$/m.test(String(r.stdout || ''));

// ── 중간 회수(12-12) ─────────────────────────────────────────────────
// 원격 일꾼은 끝날 때 한꺼번에 결과를 되받는다. 서버가 도중에 내려가면(스팟 회수 · 연결 끊김) 그때까지 고친 것이 모두 사라졌다
// (12-12 오리진 구현 세 회차가 45~50분씩 일하고 되받은 파일 0). 도는 동안 몇 분마다 지금 모습을 엿봐 이 PC에 남겨 둔다.
const 기본중간회수초 = 300;
const 중간회수시간ms = 240000;
const 중간회수최대바이트 = 90 * MiB;
const 중간칸 = '원격오푸스워커_중간';

/** 중간 회수 간격(ms) — SYNK_REMOTE_CHECKPOINT_SEC(0이면 끔, 1~21600초). 비었거나 이상한 값이면 기본 5분이다. 끄면 null. */
function 중간회수간격ms(env = process.env) {
  const v = env?.SYNK_REMOTE_CHECKPOINT_SEC;
  if (v == null || String(v).trim() === '') return 기본중간회수초 * 1000;
  const 초 = Number(String(v).trim());
  if (!Number.isInteger(초) || 초 < 0 || 초 > 21600) return 기본중간회수초 * 1000;
  return 초 === 0 ? null : 초 * 1000;
}

/**
 * 중간 결과를 둘 뿌리 — 워크트리면 그 저장소의 공용 작업본(git common dir의 부모)이다. 예약 회차의 워크트리는 끝나면 지워지므로
 * 회차 사본 안에 두면 중간 결과도 함께 사라진다. 공용 작업본을 못 찾으면 작업 저장소 뿌리를 쓴다.
 */
function 중간저장뿌리(뿌리) {
  try {
    const c = git(뿌리, ['rev-parse', '--path-format=absolute', '--git-common-dir'], { 허용실패: true })?.trim();
    if (c && path.basename(c) === '.git') {
      const 위 = path.dirname(c);
      if (fs.statSync(위).isDirectory()) return 위;
    }
  } catch { /* 아래로 */ }
  return 뿌리;
}

/**
 * 중간 회수 한 번 — 본 실행을 막지 않게 비동기 SSH로 돈다. 받은 묶음은 끝 회수와 같은 묶음검사(보낸 API 키 포함)를 거친 것만
 * <저장뿌리>/.tmp/원격오푸스워커_중간/<작업ID>-<번호>에 남기고(이 PC의 작업 파일에는 반영하지 않는다) 앞 번호의 자리는 지운다.
 * 바뀐 것이 없거나 어떤 실패든 null이다 — 본 실행의 성패에 영향을 주지 않는다.
 */
function 중간회수한번({ ssh, 주소, 작업ID, 자리 = {}, 기준, 저장뿌리, 머리, 금지키들 = [], 번호 = 1, 앞자리 = null, 시간ms = 중간회수시간ms, 자식받기 = () => {} }) {
  return new Promise(resolve => {
    let child;
    try {
      const 글 = 회수글({ 작업ID, 기준, 엿보기: true });
      child = ssh.ssh스폰(주소, 원격명령(중간회수명령(작업ID, 자리)), ['pipe', 'pipe', 'pipe']);
      자식받기(child);
      child.stdin.on('error', () => {});
      child.stdin.end(글);
    } catch { 자식끄기(child); resolve(null); return; }
    const 조각 = [];
    let 크기 = 0, 넘침 = false;
    const 시계 = setTimeout(() => 자식끄기(child), 시간ms);
    child.stdout.on('data', d => {
      if (넘침) return;
      크기 += d.length;
      if (크기 > 중간회수최대바이트) { 넘침 = true; 자식끄기(child); return; }
      조각.push(d);
    });
    child.stderr?.on('data', () => {});
    child.on('error', () => {});
    child.once('close', code => {
      clearTimeout(시계);
      자식받기(null);
      if (code !== 0 || 넘침) { resolve(null); return; }
      try {
        const 답 = 답읽기(Buffer.concat(조각).toString('utf8'));
        if (!답 || 답.error) { resolve(null); return; }
        const 항목들 = 묶음검사(답, { 금지키들 });
        if (!항목들.length) { resolve(null); return; }
        const 받은때 = new Date().toISOString();
        const 새자리 = 보존하기(저장뿌리, `${작업ID}-${번호}`, 항목들, { 머리, 칸: 중간칸,
          결과: `중간 결과 · ${받은때}에 서버가 일하던 모습을 받아 두었다 · 이 PC에 반영하지 않았다 · 지운 파일은 manifest.json의 status D` });
        if (앞자리 && 앞자리 !== 새자리) { try { fs.rmSync(앞자리, { recursive: true, force: true }); } catch { /* 다음에 */ } }
        resolve({ 자리: 새자리, 개수: 항목들.length, 받은때 });
      } catch { resolve(null); }
    });
  });
}

/** 7일 넘은 중간 결과 자리를 치운다(실패 회차가 남긴 것). 어떤 실패도 삼킨다. */
function 오래된중간치우기(저장뿌리, 지금ms = Date.now()) {
  const 칸자리 = path.join(저장뿌리, '.tmp', 중간칸);
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(칸자리, { withFileTypes: true }); } catch { return; }
  for (const e of 이름들) {
    if (!e.isDirectory() || !/^c-\d+-[0-9a-f]{8}-\d+$/.test(e.name)) continue;
    const p = path.join(칸자리, e.name);
    try { if (지금ms - fs.statSync(p).mtimeMs > 7 * 24 * 3600_000) fs.rmSync(p, { recursive: true, force: true }); } catch { /* 넘어간다 */ }
  }
}

/**
 * 예약 실행기에 원격 결과를 알린다 — SYNK_SCHED_REMOTE_REPORT(예약 실행기가 회차마다 만든 상태 폴더의 remote-report-*.jsonl)에 한 줄 덧붙인다.
 * 지시문을 보낸 뒤 결과 없이 끝난 원격 실행을 예약 실행기가 「정상 종료」로 적지 않게 한다. 꼴이 다른 경로면 쓰지 않는다. 쓰기 실패는 삼킨다.
 */
function 예약보고쓰기(env, 기록) {
  const p = env?.SYNK_SCHED_REMOTE_REPORT;
  if (typeof p !== 'string' || !p || !path.isAbsolute(p) || !/^remote-report-[A-Za-z0-9._-]+\.jsonl$/.test(path.basename(p))) return false;
  try { fs.appendFileSync(p, `${JSON.stringify(기록)}\n`, { mode: 0o600 }); return true; } catch { return false; }
}

// ── SSH ──────────────────────────────────────────────────────────────
/** 원격 코딩 워커의 SSH 인자 — 늘 runner다(claude-worker는 SSH로 들어오지 못한다). */
const 원격ssh인자 = (일꾼서버, 주소) => 일꾼서버.ssh인자(주소);

/**
 * OpenSSH argv_split 인용·이스케이프 규칙으로 문자열을 토큰 목록으로 나눈다(GA1 · A1 · CA1).
 * 큰따옴표("...") · 작은따옴표('...') · 이스케이프(\\, \", \', 따옴표 밖 \ )를 처리하며,
 * 닫히지 않은 따옴표나 빈 인용 토큰(""/'' 등)은 null을 돌려준다.
 */
function SSH경로토큰분리(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return [];
  const 토큰들 = [];
  let i = 0;
  while (i < s.length) {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (i >= s.length) break;
    let buf = '';
    let quote = null; // '"' | "'" | null
    let 따옴있음 = false;
    while (i < s.length) {
      const ch = s[i];
      if (quote === "'") {
        if (ch === "'") { quote = null; i++; continue; }
        buf += ch;
        i++;
      } else if (quote === '"') {
        if (ch === '\\' && i + 1 < s.length && (s[i + 1] === '"' || s[i + 1] === '\\' || s[i + 1] === "'")) {
          buf += s[i + 1];
          i += 2;
          continue;
        }
        if (ch === '"') { quote = null; i++; continue; }
        buf += ch;
        i++;
      } else {
        if (/\s/.test(ch)) break;
        if (ch === '"' || ch === "'") { quote = ch; 따옴있음 = true; i++; continue; }
        if (ch === '\\' && i + 1 < s.length && (s[i + 1] === '\\' || s[i + 1] === '"' || s[i + 1] === "'" || /\s/.test(s[i + 1]))) {
          buf += s[i + 1];
          i += 2;
          continue;
        }
        buf += ch;
        i++;
      }
    }
    if (quote !== null || (!buf && 따옴있음)) return null;
    토큰들.push(buf);
  }
  return 토큰들;
}

/**
 * OpenSSH -o 인자 하나를 { key, rawVal }로 나눈다(GA1 · A1 · CA1).
 * 키워드의 큰/작은따옴표("StrictHostKeyChecking"=no)와 이스케이프를 해제하며,
 * 닫히지 않은 따옴표가 있으면 { syntaxError: true }를 돌려준다.
 */
function SSH옵션분리(opt) {
  const s = String(opt ?? '').trim();
  if (!s) return { empty: true };
  let i = 0;
  let key = '';
  let quote = null;
  while (i < s.length) {
    const ch = s[i];
    if (quote === "'") {
      if (ch === "'") { quote = null; i++; continue; }
      key += ch;
      i++;
    } else if (quote === '"') {
      if (ch === '\\' && i + 1 < s.length && (s[i + 1] === '"' || s[i + 1] === '\\' || s[i + 1] === "'")) {
        key += s[i + 1];
        i += 2;
        continue;
      }
      if (ch === '"') { quote = null; i++; continue; }
      key += ch;
      i++;
    } else {
      if (ch === '=' || /\s/.test(ch)) break;
      if (ch === '"' || ch === "'") { quote = ch; i++; continue; }
      if (ch === '\\' && i + 1 < s.length && (s[i + 1] === '\\' || s[i + 1] === '"' || s[i + 1] === "'" || /\s/.test(s[i + 1]))) {
        key += s[i + 1];
        i += 2;
        continue;
      }
      key += ch;
      i++;
    }
  }
  if (quote !== null) return { syntaxError: true };
  while (i < s.length && /\s/.test(s[i])) i++;
  if (i < s.length && s[i] === '=') {
    i++;
    while (i < s.length && /\s/.test(s[i])) i++;
  }
  return { key: key.toLowerCase(), rawVal: s.slice(i).trim() };
}

const SSH확장토큰있음 = p => typeof p === 'string' && (/^~/.test(p) || p.includes('%'));

/**
 * ssh 인자에서 -i <개인키>(OpenSSH getopt 그대로 따옴표 미해제 · A2)와 -o 옵션을 분석한다.
 * - OpenSSH readconf 규칙(선행 옵션 우선 first-match-wins · 작은/큰따옴표 · 이스케이프 · 공백 구분 다중 경로)으로
 *   명시적 보안 위반(badOpt)과 보안 충족(안전)을 판정한다(B2 · GA1 · A1 · CA1).
 * - OpenSSH는 허용하지만 Go 바이너리 validateSSHArgs가 거절하는 형식(따옴표 감싼 값 · 중복 뒤 옵션 · ~/% 확장 토큰)은
 *   badOpt: false로 두되 go호환: false로 표식해 OpenSSH 실행기로 안전 폴백시킨다(GA4).
 */
function SSH인자분석(args) {
  let keyFile = null, knownHostsFile = null, hasStrict = false, hasBatch = false, badOpt = false;
  let seenStrict = false, seenBatch = false, seenKnownHosts = false;
  let goHasStrict = false, goHasBatch = false, goBlocked = false;
  for (let i = 0; i < args.length; i++) {
    const a = String(args[i]);
    if (a.includes('\0')) { badOpt = true; break; }
    if (a === '--') break;
    if (a === '-i') {
      if (i + 1 >= args.length) { badOpt = true; break; }
      const v = String(args[++i]);
      if (v.includes('\0')) { badOpt = true; break; }
      if (SSH확장토큰있음(v)) goBlocked = true;
      if (!keyFile) keyFile = v;
      continue;
    }
    if (a.startsWith('-i') && a.length > 2) {
      const v = a.slice(2);
      if (SSH확장토큰있음(v)) goBlocked = true;
      if (!keyFile) keyFile = v;
      continue;
    }
    let opt = null;
    if (a === '-o') {
      if (i + 1 >= args.length) { badOpt = true; break; }
      opt = String(args[++i]);
      if (opt.includes('\0')) { badOpt = true; break; }
    } else if (a.startsWith('-o') && a.length > 2) {
      opt = a.slice(2);
    }
    if (opt == null) continue;
    // Go validateSSHArgs(pull_rpc.go parseSSHOption)와 동일한 규칙으로 Go 호환성 동시 판정(GA4)
    const goTrim = opt.trim();
    if (goTrim) {
      let goK = '', goV = '', goOk = false;
      const eqIdx = goTrim.indexOf('=');
      if (eqIdx >= 0) {
        goK = goTrim.slice(0, eqIdx).trim().toLowerCase();
        goV = goTrim.slice(eqIdx + 1).trim().toLowerCase();
        goOk = Boolean(goK);
      } else {
        const fields = goTrim.split(/\s+/);
        if (fields.length >= 2) {
          goK = fields[0].toLowerCase();
          goV = fields.slice(1).join(' ').toLowerCase();
          goOk = true;
        }
      }
      if (goOk) {
        if (goK === 'stricthostkeychecking') {
          if (goV !== 'yes') goBlocked = true;
          else goHasStrict = true;
        } else if (goK === 'batchmode') {
          if (goV !== 'yes') goBlocked = true;
          else goHasBatch = true;
        } else if (goK === 'userknownhostsfile') {
          if (goV === '/dev/null' || goV === 'none' || goV === 'nul') goBlocked = true;
        }
      }
    }
    const 파싱 = SSH옵션분리(opt);
    if (파싱.empty) continue;
    if (파싱.syntaxError) { badOpt = true; continue; }
    const { key: k, rawVal: v } = 파싱;
    if (k === 'stricthostkeychecking') {
      const 토큰들 = SSH경로토큰분리(v);
      if (!토큰들) {
        badOpt = true;
      } else if (!seenStrict) {
        seenStrict = true;
        if (토큰들.length !== 1 || 토큰들[0].toLowerCase() !== 'yes') badOpt = true;
        else hasStrict = true;
      }
    } else if (k === 'batchmode') {
      const 토큰들 = SSH경로토큰분리(v);
      if (!토큰들) {
        badOpt = true;
      } else if (!seenBatch) {
        seenBatch = true;
        if (토큰들.length !== 1 || 토큰들[0].toLowerCase() !== 'yes') badOpt = true;
        else hasBatch = true;
      }
    } else if (k === 'userknownhostsfile') {
      const 토큰들 = SSH경로토큰분리(v);
      if (!토큰들) {
        badOpt = true;
      } else if (!seenKnownHosts) {
        seenKnownHosts = true;
        if (!토큰들.length || 토큰들.some(t => {
          const l = t.toLowerCase();
          return !l || l === '/dev/null' || l === 'none' || l === 'nul';
        })) {
          badOpt = true;
        } else if (토큰들.length === 1) {
          knownHostsFile = 토큰들[0];
        } else {
          // 유효한 공백 구분 다중 파일 — Go 단일 파일 경로는 건너뛰고 OpenSSH 기본 경로로 폴백한다.
          knownHostsFile = null;
        }
      }
    }
  }
  const 안전 = !badOpt && hasStrict && hasBatch && Boolean(keyFile && knownHostsFile);
  const go호환 = 안전 && !goBlocked && goHasStrict && goHasBatch
    && !SSH확장토큰있음(keyFile) && !SSH확장토큰있음(knownHostsFile);
  return { keyFile, knownHostsFile, badOpt, 안전, go호환 };
}

const 일반파일인가 = p => {
  if (!p || typeof p !== 'string' || p.includes('\0')) return false;
  try { const st = fs.lstatSync(p); return st.isFile() && !st.isSymbolicLink(); } catch { return false; }
};

/** Go 엔진이 호출 전 가용(무결성 검증 포함)한지 사전 확인한다. 시험용 최소 모의 객체는 가용으로 본다. */
function Go엔진사전가용(엔진, env) {
  if (!엔진) return false;
  if (typeof 엔진.verifiedBinary === 'function') {
    try { return Boolean(엔진.verifiedBinary({ env })); } catch { return false; }
  }
  if (typeof 엔진.isAvailable === 'function') {
    try { return Boolean(엔진.isAvailable({ env })); } catch { return false; }
  }
  return true;
}

/**
 * 여러 독립 명령(예: 서로 다른 슬롯의 비정상 회수 정리 확인)을 Go probe-slots로 고루틴 병렬 실행한다.
 * - Go 호출 전 사전가용확인(verifiedBinary/isAvailable)을 먼저 거치고, 커스텀 실행기 주입(명시 엔진 없음) 시 Go를 우회한다(A4).
 * - 일단 probeSlots를 호출한 뒤 실패 · 예외 · id 불일치가 나면 명령을 이중 실행하지 않고
 *   go전용: true일 때는 'none', 아니면 'go-error'로 반환한다(CB1 · B1/GB7 · A4).
 */
function 병렬슬롯프로브(대상들, 옵션 = {}) {
  const {
    timeoutMs = 30000,
    overallTimeoutMs = 35000,
    maxConcurrency = 최대슬롯수,
    maxOutputBytes = 64 * 1024,
    env = process.env,
    실행기 = spawnSync,
    go전용 = false,
  } = 옵션;
  const 명시엔진 = Object.prototype.hasOwnProperty.call(옵션, '엔진') && 옵션.엔진 !== undefined;
  const 사용엔진 = 명시엔진 ? 옵션.엔진 : 원격고속엔진;
  if (!Array.isArray(대상들) || !대상들.length) return { ok: true, 엔진사용: 'none', results: [] };
  const 정규화대상 = 대상들.map((t, i) => ({
    id: String(t.id || `target-${i + 1}`),
    command: String(t.command || ''),
    args: Array.isArray(t.args) ? t.args.map(String) : [],
    input: t.input,
    timeoutMs: t.timeoutMs,
    maxOutputBytes: t.maxOutputBytes,
  }));
  const 고유ID됨 = new Set(정규화대상.map(t => t.id)).size === 정규화대상.length;
  const Go허용 = 고유ID됨 && 사용엔진 && typeof 사용엔진.probeSlots === 'function'
    && env?.SYNK_REMOTE_OPS_GO !== '0'
    && 정규화대상.length >= 2
    && (실행기 === spawnSync || 명시엔진);
  if (Go허용 && Go엔진사전가용(사용엔진, env)) {
    let 답 = null;
    try {
      답 = 사용엔진.probeSlots({
        targets: 정규화대상.map(t => ({
          id: t.id,
          command: t.command,
          args: t.args,
          ...(t.input != null ? { input: String(t.input) } : {}),
          ...(t.timeoutMs ? { timeoutMs: t.timeoutMs } : {}),
          ...(t.maxOutputBytes ? { maxOutputBytes: t.maxOutputBytes } : {}),
        })),
        timeoutMs,
        overallTimeoutMs,
        maxConcurrency,
        maxOutputBytes,
      }, { env });
    } catch { 답 = null; }
    if (답 && 답.ok === true && Array.isArray(답.results) && 답.results.length === 정규화대상.length) {
      const byId = new Map();
      let 일치 = true;
      for (const res of 답.results) {
        if (!res || typeof res.id !== 'string' || !res.id || byId.has(res.id)) { 일치 = false; break; }
        byId.set(res.id, res);
      }
      if (일치 && 정규화대상.every(t => byId.has(t.id))) {
        return { ok: true, 엔진사용: 'go', results: 정규화대상.map(t => byId.get(t.id)) };
      }
    }
    return { ok: false, 엔진사용: go전용 ? 'none' : 'go-error', results: [] };
  }
  if (go전용) return { ok: false, 엔진사용: 'none', results: [] };
  const 마감 = overallTimeoutMs > 0 ? Date.now() + overallTimeoutMs : Infinity;
  const results = 정규화대상.map(t => {
    const id = t.id;
    const 남은 = Number.isFinite(마감) ? Math.floor(마감 - Date.now()) : (t.timeoutMs || timeoutMs);
    if (남은 <= 0) return { id, ok: false, exitCode: -1, stdout: '', stderr: '', timedOut: true, errorCode: 'PROBE_TIMEOUT' };
    const 제한 = Math.min(t.timeoutMs || timeoutMs, 남은);
    const r = 실행기(t.command, t.args, {
      input: t.input,
      encoding: 'utf8',
      timeout: 제한,
      maxBuffer: t.maxOutputBytes || maxOutputBytes,
      windowsHide: true,
    });
    if (r.error) {
      const 시간초과 = r.error.code === 'ETIMEDOUT';
      const 상한 = r.error.code === 'ENOBUFS';
      return {
        id,
        ok: false,
        exitCode: -1,
        stdout: String(r.stdout || ''),
        stderr: String(r.stderr || r.error.message || ''),
        timedOut: 시간초과,
        errorCode: 시간초과 ? 'PROBE_TIMEOUT' : 상한 ? 'OUTPUT_LIMIT' : 'PROBE_START_FAILED',
      };
    }
    const ok = r.status === 0;
    return {
      id,
      ok,
      exitCode: r.status == null ? -1 : r.status,
      stdout: String(r.stdout || ''),
      stderr: String(r.stderr || ''),
      timedOut: false,
      ...(ok ? {} : { errorCode: 'PROBE_EXIT_NONZERO' }),
    };
  });
  return { ok: true, 엔진사용: 'node', results };
}

/**
 * SSH 실행 · 띄우기 — 모두 runner로 들어간다. claude-worker로는 명령 안에서 sudo -n -u로만 내려간다.
 * - 실제 기본 전송(실행기 === spawnSync && sshBin === 'ssh')일 때만 기본SSH표식을 붙여 비정상정리기다리기실행의 Go 병렬 프로브를 허가한다(GA2).
 * - 커스텀 실행기가 주입되고 명시적 엔진이 없으면 Go pullRpc를 타지 않고 주입된 실행기를 호출한다(GA2 · A3).
 * - 실제 직렬화할 JSON 요청 크기가 60 MiB 미만이고 Go 호환·사전가용을 모두 통과할 때만 synk-remote-ops pull-rpc를 호출한다(GA4 · GA6).
 * - 일단 pullRpc를 호출한 뒤의 null · 예외 · 미처리 errorCode는 비멱등 원격 명령 이중 실행을 막기 위해
 *   spawnSync로 재실행하지 않고 명시적 실패(REMOTE_OPS_GO_POST_START_ERROR)로 반환한다(CB2).
 */
const 기본ssh = (일꾼서버, 옵션 = {}) => {
  const { env = process.env, sshBin = 'ssh', 실행기 = spawnSync } = 옵션;
  const 명시엔진 = Object.prototype.hasOwnProperty.call(옵션, '엔진') && 옵션.엔진 !== undefined;
  const 사용엔진 = 명시엔진 ? 옵션.엔진 : 원격고속엔진;
  const 기본전송 = 실행기 === spawnSync && sshBin === 'ssh';
  const Go엔진허용 = Boolean(사용엔진 && typeof 사용엔진.pullRpc === 'function' && (실행기 === spawnSync || 명시엔진));

  const ssh실행 = (주소, 명령, { input, timeout = 120000, maxBuffer = 128 * MiB } = {}) => {
    const ssh앞인자 = 원격ssh인자(일꾼서버, 주소);
    const args = [...ssh앞인자, 명령];
    // 명시적 보안 위반 옵션(StrictHostKeyChecking!=yes · BatchMode!=yes · UserKnownHostsFile=/dev/null 등)은
    // Go 비활성(SYNK_REMOTE_OPS_GO=0) · Buffer/대용량 입력 · 다중 known_hosts 여부와 무관하게 항상 차단한다(A3 · GA1).
    const 분석 = SSH인자분석(ssh앞인자);
    if (분석.badOpt) {
      return { status: 255, stdout: '', stderr: 'SSH_ARGS_INVALID', error: Object.assign(new Error('SSH_ARGS_INVALID'), { code: 'SSH_ARGS_INVALID' }) };
    }
    const 문자열입력 = input == null || typeof input === 'string';
    const 입력바이트 = 문자열입력 ? Buffer.byteLength(input || '', 'utf8') : Infinity;
    if (분석.go호환 && 분석.keyFile && 분석.knownHostsFile
      && Go엔진허용 && env?.SYNK_REMOTE_OPS_GO !== '0'
      && 문자열입력 && 입력바이트 <= GoSSH입력상한 && Go엔진사전가용(사용엔진, env)) {
      const 요청 = {
        sshBin,
        sshArgs: args,
        input: input ?? '',
        timeoutMs: timeout,
        maxStdoutBytes: maxBuffer,
        maxStderrBytes: maxBuffer,
        keyFile: 분석.keyFile,
        knownHostsFile: 분석.knownHostsFile,
      };
      let 요청바이트 = Infinity;
      try { 요청바이트 = Buffer.byteLength(JSON.stringify(요청), 'utf8'); } catch { 요청바이트 = Infinity; }
      if (요청바이트 < GoSSH요청JSON상한) {
        let r = null;
        let 호출오류 = null;
        try {
          r = 사용엔진.pullRpc(요청, { env });
        } catch (e) { 호출오류 = e; }
        if (r && r.ok) return { status: 0, stdout: r.stdout, stderr: r.stderr, error: undefined };
        if (r && (r.errorCode === 'REMOTE_EXIT' || r.errorCode === 'SSH_FAILED')) {
          return { status: r.exitCode, stdout: r.stdout, stderr: r.stderr, error: undefined };
        }
        if (r && r.errorCode === 'SSH_TIMEOUT') {
          return { status: null, stdout: r.stdout, stderr: r.stderr, error: Object.assign(new Error('SSH_TIMEOUT'), { code: 'ETIMEDOUT' }) };
        }
        if (r && r.errorCode === 'OUTPUT_LIMIT') {
          return { status: null, stdout: r.stdout, stderr: r.stderr, error: Object.assign(new Error('OUTPUT_LIMIT'), { code: 'ENOBUFS' }) };
        }
        if (r && (r.errorCode === 'SSH_FILE_MISSING' || r.errorCode === 'SSH_ARGS_INVALID')) {
          return { status: 255, stdout: '', stderr: r.stderr || r.errorCode, error: Object.assign(new Error(r.stderr || r.errorCode), { code: r.errorCode }) };
        }
        if (r && r.errorCode === 'SSH_START_FAILED') {
          return { status: null, stdout: r.stdout, stderr: r.stderr, error: Object.assign(new Error(r.stderr || 'SSH_START_FAILED'), { code: 'ENOENT' }) };
        }
        // Go 프로세스가 기동된 뒤의 null · 예외 · 미처리 errorCode는 SSH 이중 실행을 막기 위해 폴백하지 않는다(CB2).
        const 상세 = 호출오류 ? String(호출오류.message || 호출오류) : (r?.errorCode || r?.stderr || 'null response');
        const 메시지 = `REMOTE_OPS_GO_POST_START_ERROR: ${상세}`;
        return {
          status: 255,
          stdout: String(r?.stdout || ''),
          stderr: r?.stderr ? `${메시지}\n${r.stderr}` : 메시지,
          error: Object.assign(new Error(메시지), { code: 'REMOTE_OPS_GO_POST_START_ERROR' }),
        };
      }
    }
    return 실행기(sshBin, args, { input, encoding: 'utf8', timeout, maxBuffer, windowsHide: true });
  };
  if (기본전송) ssh실행[기본SSH표식] = true;
  return {
    ssh실행,
    ssh스폰: (주소, 명령, stdio) => {
      const ssh앞인자 = 원격ssh인자(일꾼서버, 주소);
      if (SSH인자분석(ssh앞인자).badOpt) {
        throw Object.assign(new Error('SSH_ARGS_INVALID'), { code: 'SSH_ARGS_INVALID' });
      }
      return spawn(sshBin, [...ssh앞인자, 명령], { stdio, windowsHide: true });
    },
  };
};

/**
 * 서버의 코딩 잠금을 쥔 SSH 세션을 띄우고, 쥔 뒤에 { 끊김, 끊김때, 확인(), 풀기({ 깨끗 }) }를 준다. 풀기를 부르기 전에 세션이 끝나면 끊김이 참이 되고 끊김때를 부른다.
 * 풀기({ 깨끗: true })는 이 PC가 서버 정리를 확인했을 때만 쓴다 — 그때만 @@CLEAN_RELEASE를 보내고, 아니면 서버의 잠금 명령이 놓기 전에 멈추기와 로그인 지우기를 맡는다.
 */
function 잠금잡기(ssh, 주소, 작업ID, 대기초 = 잠금대기초, 자리 = {}) {
  return new Promise((resolve, reject) => {
    // 8슬롯 자리를 주면(운영은 늘) 서버의 준비 표식을 보고 빈 슬롯을 쥔다 — 표식이 없으면 단일 슬롯으로 돌아간다.
    // 단일슬롯강제(계정 임대 장부가 없을 때)면 표식과 상관없이 단일 슬롯의 배타 잠금으로만 돈다 — 임대 없이 여러 슬롯이 함께 돌지 않는다(GB2).
    const child = ssh.ssh스폰(주소, 원격명령(자리.슬롯잠금루트 && !자리.단일슬롯강제 ? 멀티슬롯잠금명령(작업ID, 대기초, 자리) : 잠금명령(작업ID, 대기초, 자리)), ['pipe', 'pipe', 'pipe']);
    let 글 = '', 오류 = '', 잡음 = false, 푸는중 = false;
    const 닫힘 = new Promise(r => child.once('close', r));
    const 잠금 = { 끊김: false, 끊김때: null, 슬롯: null,
      /** 동기 호출 뒤에 밀린 종료 소식을 먼저 받고, 잠금이 끊겼으면 던진다. */
      확인: async () => {
        await new Promise(r => setTimeout(r, 0));
        await new Promise(r => setImmediate(r));
        if (잠금.끊김) throw new Error('서버의 작업 잠금이 끊겼다');
      },
      /** 세션을 닫아 잠금을 놓는다. 서버 쪽이 끝날 때까지 잠깐 기다린다. */
      풀기: async ({ 깨끗 = false } = {}) => {
        푸는중 = true;
        try { if (깨끗 && child.exitCode == null && !child.stdin.destroyed && !child.stdin.writableEnded) child.stdin.write('@@CLEAN_RELEASE\n'); } catch { /* 이미 닫혔다 */ }
        try { child.stdin.end(); } catch { /* 이미 닫혔다 */ }
        let t;
        await Promise.race([닫힘, new Promise(r => { t = setTimeout(r, 20000); })]);
        clearTimeout(t);
        자식끄기(child);
      } };
    const 시계 = setTimeout(() => 자식끄기(child), (대기초 + 60) * 1000);
    const 실패 = 까닭 => { clearTimeout(시계); if (!잡음) reject(new Error(`서버의 작업 잠금을 잡지 못했다(${까닭})`)); };
    child.stdin.on('error', () => {});
    child.on('error', e => 실패(e?.code || e?.message));
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', d => { 오류 = (오류 + d).slice(-2000); });
    child.stdout.setEncoding('utf8');
    let 기다린다 = false;
    const 끊겼다 = () => { if (!푸는중 && !잠금.끊김) { 잠금.끊김 = true; 잠금.끊김때?.(); } };
    child.stdout.on('data', d => {
      글 += d;
      if (잡음) { if (/^@@RELEASED\r?$/m.test(글)) 끊겼다(); return; } // 서버가 놓기 시작했다(정리는 뒤에 끝난다)
      if (!기다린다 && /^@@WAIT\r?$/m.test(글)) { 기다린다 = true; 알림(`서버에서 다른 코딩 작업이 돌고 있어 끝나기를 기다린다(최대 ${대기초}초)`); }
      if (/^@@LOCKED\r?$/m.test(글)) {
        const 슬롯 = /^@@SLOT ([1-9]\d*)\r?$/m.exec(글)?.[1];
        잠금.슬롯 = 슬롯 ? 슬롯번호확인(Number(슬롯)) : null;
        잡음 = true; clearTimeout(시계); resolve(잠금);
      }
    });
    child.on('close', code => {
      if (!잡음) { 실패(code === 75 ? '다른 코딩 작업이 아직 쓰고 있다' : code === 90 ? '서버의 8슬롯이 준비되지 않았다(--슬롯은 8슬롯에서만 쓴다)' : `종료 ${code} ${짧게(오류, 300)}`); return; }
      끊겼다();
    });
  });
}

/** 서버를 쓸 수 없는 까닭(없으면 null). 네트워크는 부르지 않는다. */
function 원격못쓰는까닭(env, 열쇠있음) {
  if (env.SYNK_일꾼 === '끔') return 'SYNK_일꾼=끔';
  if (!열쇠있음()) return '이 PC에 일꾼 열쇠(~/.ssh/synk_worker)가 없다';
  return null;
}

/** 일꾼 서버 주소와, 못 얻었으면 그 까닭(상태 · 사람에게 보일 한 줄)을 함께 낸다. 주소얻기상세가 없는 대역(시험의 가짜 일꾼서버)이면
 * 예전처럼 주소얻기만 부르고 까닭은 상태를 모른다고 본다 — 이때도 「스팟 자리 없음」을 단정하지 않는다(장 261213-ALL-worker-memory-guard). */
async function 주소와까닭(일꾼서버, 옵션) {
  if (typeof 일꾼서버.주소얻기상세 === 'function') {
    const 상세 = await 일꾼서버.주소얻기상세(옵션);
    const 글 = 상세?.주소 ? null : (typeof 일꾼서버.못씀글 === 'function' ? 일꾼서버.못씀글(상세) : `일꾼 서버를 쓰지 못했다(상태 ${상세?.상태 || '알 수 없음'})`);
    return { 주소: 상세?.주소 || null, 상태: 상세?.상태 || null, 글 };
  }
  const 주소 = await 일꾼서버.주소얻기(옵션);
  return { 주소: 주소 || null, 상태: null, 글: 주소 ? null : (옵션?.켜기 ? '일꾼 서버를 켜지 못했다(스팟 자리 없음일 수 있다)' : '일꾼 서버가 꺼져 있다') };
}

const 기본열쇠있음 = () => fs.existsSync(path.join(os.homedir(), '.ssh', 'synk_worker'));

async function 점검하기(env, 옵션, { 일꾼서버, ssh, 오푸스, 열쇠있음, 자리: 도구자리 = {} }) {
  const 서버 = { 이름: 일꾼서버.서버이름 || 'synk-worker-1', 상태: null, 까닭: null, claude: null, 저장소미러: null, 노드캐시: null, 슬롯: null };
  const 까닭 = 원격못쓰는까닭(env, 열쇠있음);
  if (까닭) Object.assign(서버, { 상태: '못씀', 까닭 });
  else {
    try {
      const 얻음 = await 주소와까닭(일꾼서버, { 켜기: false });
      const 주소 = 얻음.주소;
      const r = 주소 ? ssh.ssh실행(주소, 원격명령(점검글(도구자리)), { timeout: 60000 }) : null;
      if (!r && 얻음.상태 === 'RUNNING') Object.assign(서버, { 상태: '멎음', 까닭: 얻음.글 });
      else if (!r) 서버.상태 = '꺼짐';
      else if (!r.error && r.status === 0 && /^@@NO_RUNAS\r?$/m.test(r.stdout || '')) Object.assign(서버, { 상태: '확인실패', 까닭: `runner가 ${실행사용자}로 내려 보내지 못한다(sudo -n -u)` });
      else if (r.error || r.status !== 0 || !준비됨(r)) Object.assign(서버, { 상태: '확인실패', 까닭: '서버에 들어가 보지 못했다' });
      else {
        Object.assign(서버, { 상태: '켜짐', claude: /^@@CLAUDE (.+?)\r?$/m.exec(r.stdout)?.[1].trim() || null,
          저장소미러: /^@@REPO/m.test(r.stdout), 노드캐시: /^@@NODE/m.test(r.stdout) });
        const 슬롯글 = /^@@SLOTS (\d+)\/(\d+) (\d+)\r?$/m.exec(r.stdout);
        서버.슬롯 = 슬롯글 ? { 전체: Number(슬롯글[2]), 준비: Number(슬롯글[1]), 사용중: Number(슬롯글[3]), 멀티슬롯: true }
          : { 전체: 최대슬롯수, 준비: 0, 사용중: 0, 멀티슬롯: false };
      }
    } catch (e) { Object.assign(서버, { 상태: '확인실패', 까닭: 짧게(e?.message || e) }); }
  }
  const 고정 = 오푸스.고정계정읽기(오푸스.고정파일경로(env));
  const 고정계정 = 고정 ? { 별칭: 고정.alias, 때: 고정.updatedAt } : null;
  // 죽었거나 PID를 다른 프로세스가 다시 받은 임대는 지금 쓰는 것으로 세지 않는다(GB10) — 다음 작업이 회수할 회수대기로 따로 낸다.
  const 임대들 = 임대목록(임대DB자리(오푸스, env));
  const 빼기 = ({ 살아있음, ...x }) => x; // eslint-disable-line no-unused-vars
  const 임대중 = 임대들.filter(x => x.살아있음).map(빼기), 회수대기 = 임대들.filter(x => !x.살아있음).map(빼기);
  let 무료API크레딧;
  try { 무료API크레딧 = 무료크레딧.크레딧점검요약(env, { 옵션 }); } catch (e) { 무료API크레딧 = { 사용: false, 까닭: 무료크레딧.가리기(짧게(e?.message || e)) }; }
  if (옵션.json) { process.stdout.write(`${JSON.stringify({ 서버, 고정계정, 임대중, 회수대기, 무료API크레딧 }, null, 2)}\n`); return 0; }
  process.stdout.write(`서버 ${서버.이름}: ${서버.상태}${서버.까닭 ? ` (${서버.까닭})` : ''}\n`);
  if (서버.상태 === '켜짐') process.stdout.write(`  Claude Code: ${서버.claude || '없음'} · 저장소 미러: ${서버.저장소미러 ? '있음' : '없음'} · node_modules 캐시: ${서버.노드캐시 ? '있음' : '없음'}\n`);
  process.stdout.write(`고정 구독 계정: ${고정계정 ? `${고정계정.별칭} (${고정계정.때})` : '없음'}\n`);
  if (서버.슬롯) {
    process.stdout.write(서버.슬롯.멀티슬롯 ? `슬롯: ${서버.슬롯.준비}/${서버.슬롯.전체} 준비됨 (사용 중 ${서버.슬롯.사용중}/${서버.슬롯.전체})\n`
      : '슬롯: 8슬롯 준비 안 됨 (한 번에 한 작업씩 돈다 · node tools/일꾼서버.js --시작글로 시작 스크립트를 바꾸고 서버를 껐다 켠다)\n');
  }
  if (임대중.length) process.stdout.write(`빌려 쓰는 계정: ${임대중.map(x => `${x.별칭}(${x.슬롯 == null ? '슬롯 잡기 전' : x.슬롯 === 0 ? '단일 슬롯' : `슬롯 ${x.슬롯}`})`).join(', ')}\n`);
  if (회수대기.length) process.stdout.write(`회수 대기(끝난 작업이 남긴 임대 · 다음 작업이 회수한다): ${회수대기.map(x => x.별칭).join(', ')}\n`);
  if (무료API크레딧.사용) {
    const 키 = xs => xs.map(k => `${k.이름}${k.남은일 != null ? `(D-${Math.max(0, k.남은일)})` : ''}`).join(', ') || '없음';
    process.stdout.write(`무료 API 크레딧(${무료API크레딧.모드} · ${무료API크레딧.임박일수 == null ? '일수 제한 없음' : `임박 ${무료API크레딧.임박일수}일`}): ${무료API크레딧.임박일수 == null ? '구독보다 먼저 사용' : '임박'} ${키(무료API크레딧.임박)} · 나머지 ${키(무료API크레딧.나머지)}`
      + `${무료API크레딧.건너뜀.length ? ` · 건너뜀 ${무료API크레딧.건너뜀.map(x => `${x.이름}(${x.까닭})`).join(', ')}` : ''}\n`);
  } else if (무료API크레딧.까닭) process.stdout.write(`무료 API 크레딧: 쓰지 않음(${무료API크레딧.까닭})\n`);
  return 0;
}

// ── 본 실행 ──────────────────────────────────────────────────────────
/** 서버에서 도는 본 흐름. 흐름.지시문시도가 참이 된 뒤의 실패는 이 PC에서 다시 돌리지 않는다. */
async function 원격으로(env, 옵션, 원래, 흐름, 도구) {
  const { 일꾼서버, ssh, 오푸스 } = 도구;
  const 폴더 = path.resolve(옵션.작업폴더 || process.cwd());
  // 서버 주소를 얻고 잠금을 기다리기 전에 이 PC의 HEAD(커밋과 브랜치)를 고정한다 — 기다리는 사이 브랜치가 바뀌면 그 뒤 어디서도 돌지 않는다.
  if (!흐름.기준머리 || !흐름.기준지문) {
    const 자리 = 저장소자리(폴더);
    흐름.기준머리 ||= 자리?.머리 || null;
    흐름.기준지문 ||= 자리?.지문 || null;
  }
  if (!흐름.기준머리 || !흐름.기준지문) throw new 원격차단오류('작업 폴더의 git 저장소를 읽지 못했다');

  // 쓸 수 없는 것이 뻔하면 계정 검사 전에 끝낸다(이 PC에서 대신 돌 때 검사를 두 번 하지 않게).
  const 못씀 = 원격못쓰는까닭(env, 도구.열쇠있음);
  if (못씀) throw new Error(못씀);
  if (옵션.로컬대체 && require('./lib/일꾼PC우선.cjs').PC우선(env)) throw new Error('이 PC에서 우선 실행하도록 설정됨');

  // 무료 API 크레딧 계획 — 1단계(임박 키)는 구독 차례 앞에, 3단계(나머지 키)는 뒤에 둔다. 크레딧만(only)이면 구독 계정을 보지 않는다.
  const 계획 = 무료크레딧.크레딧계획(옵션, env);
  if (계획.건너뜀.length) 알림(`무료 API 크레딧 키 건너뜀: ${계획.건너뜀.map(x => `${무료크레딧.가리기(x.이름)}(${x.까닭})`).join(', ')}`);
  const 임박후보 = 계획.임박.map(k => 크레딧후보(k, 1)), 나머지후보 = 계획.나머지.map(k => 크레딧후보(k, 3));

  // 계정 검사 — 고정은 검사보다 먼저 읽는다(오푸스워커 실행로컬과 같은 순서).
  const 고정파일 = 옵션.소진포함 || 계획.모드 === 'only' ? null : 오푸스.고정파일경로(env);
  let 고정 = 오푸스.고정계정읽기(고정파일);
  const 걸림들 = [], 구독초기걸림 = [];
  let 구독차례 = [];
  if (계획.모드 !== 'only') {
    const 검사 = 오푸스.계정검사(env, { cwd: 폴더 });
    if (검사.후보사유) 알림(`후보 목록이 완전하지 않을 수 있다 · ${검사.후보사유}`);
    if (검사.끝난들?.length) 알림(`구독이 끝난 계정 제외: ${검사.끝난들.join(', ')}`);
    for (const a of 검사.filter(x => x.상태 === '인증')) 알림(`계정 ${a.이름} 건너뜀 · ${a.사유}`);
    const 중복 = 검사.filter(x => x.상태 === '중복');
    if (중복.length) 알림(`같은 계정 중복 제외: ${중복.map(a => a.이름).join(', ')}`);
    구독초기걸림.push(...검사.filter(x => x.상태 === '인증').map(a => ({ 이름: a.이름, 종류: a.인증종류 || '인증', 사유: a.사유 })));
    // 구독 후보 목록이 불완전하면(accounts/ 읽기 실패 등) 구독이 모두 막혔다고 말할 수 없다 — 3단계를 막는다(종료 1).
    if (검사.후보사유 && 나머지후보.length) 구독초기걸림.push({ 이름: '구독목록', 종류: '확인실패', 사유: 검사.후보사유 });
    걸림들.push(...구독초기걸림);
    if (고정) {
      const 후보 = 검사.find(a => 고정자리일치(고정, a));
      if (고정낡음(고정, 후보, 검사.후보사유)) { 오푸스.고정계정지우기(고정파일, 후보, { 앞고정: 고정 }); 고정 = null; }
    }
    구독차례 = 만료순보조(오푸스.계정차례(env, { 검사, 고정 }), 고정, 도구.home);
  }
  const 차례 = [...임박후보, ...구독차례, ...나머지후보];
  // 3단계 키는 구독이 모두 막혔다고 확인된 뒤에만 빌린다 — 다른 슬롯이 구독 계정을 쓰는 동안 3단계 키를 먼저 잡지 않고 구독을 기다린다.
  // 구독 차례가 비었으면 처음 auth status 걸림이 모두 확실한 막힘일 때만 처음부터 3단계를 연다(구독 계정이 아예 없으면 열지 않는다).
  const 처음3단계막음 = 계획.모드 === 'only' || !나머지후보.length ? null
    : 구독차례.length ? '구독 계정을 아직 시도하지 않았다' : 무료크레딧.삼단계막는까닭(구독초기걸림);
  const 대기후보 = 처음3단계막음 ? [...임박후보, ...구독차례] : 차례;
  if (차례.length && !대기후보.length) {
    알림(`3단계 무료 API 크레딧으로 넘어가지 않는다 · ${처음3단계막음}`);
    if (!구독초기걸림.length) 걸림들.push({ 이름: '구독 계정', 종류: '확인실패', 사유: 처음3단계막음 });
    return 오푸스.끝코드(걸림들);
  }
  if (!차례.length) { 알림(계획.모드 === 'only' ? `쓸 수 있는 무료 API 크레딧 키가 없다${계획.까닭 ? `(${계획.까닭})` : ''}` : '돌릴 수 있는 구독 계정이 없다'); return 오푸스.끝코드(걸림들); }
  if (고정 && 구독차례.length && 고정일치(고정, 구독차례[0])) 알림(`고정 계정 유지: ${구독차례[0].이름} (한도 다 닳을 때까지 계속 사용)`);
  if (임박후보.length) 알림(`1단계 · 무료 API 크레딧을 구독보다 먼저 쓴다: ${계획.임박.map(무료크레딧.크레딧표시).join(' → ')}`);
  if (나머지후보.length) 알림(`${계획.모드 === 'only' ? '' : '3단계 · 구독 계정이 모두 막히면 '}무료 API 크레딧으로 잇는다: ${계획.나머지.map(무료크레딧.크레딧표시).join(' → ')}`);
  알림(`계정 차례: ${차례.map(a => (a.크레딧 ? 무료크레딧.크레딧표시(a.크레딧) : 표시(a))).join(' → ')}`);

  const 작업ID = `c-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  // 계정 임대 — 잠금 차례는 늘 「서버 슬롯 → 계정」이다(GB3). 서버를 깨우기 전에는 빌리지 않고 빈 계정이 있는지 읽기만 하고,
  // 모든 계정을 다른 작업이 빌려 쓰고 있으면 서버를 깨우지도 슬롯을 차지하지도 않고 기다린다. 계정은 슬롯을 쥔 뒤 계정 차례 안에서 그 슬롯 번호와 함께 빌린다(GB6).
  // 장부 자리가 있는데 열거나 쓰지 못하면 임대 없이 가지 않고 멈춘다(GB2 · fail-closed). 장부를 쓰지 않는 환경(고정 파일 없음)이면 단일 슬롯으로만 돈다.
  const 임대 = { db: 임대DB자리(오푸스, env), 지금: null, 슬롯: null, 작업ID, 대기초: 도구.잠금대기초, 간격ms: 도구.임대간격ms, env };
  const 임대놓기 = () => {
    const 지금 = 임대.지금;
    임대.지금 = null;
    if (!지금 || !임대.db) return;
    try {
      if (지금.비정상) 임대비정상표시(임대.db, 지금.열쇠, 임대.작업ID, 임대.슬롯);
      계정임대풀기(임대.db, 지금.열쇠, 지금.leaseId);
    } catch (e) { 알림(`계정 임대를 놓지 못했다(${e?.message || e}) · 이 프로세스가 끝나면 다음 작업이 회수한다`); }
  };
  const 심장 = setInterval(() => { if (임대.지금 && 임대.db) { try { 임대심장(임대.db, 임대.지금.열쇠, 임대.지금.leaseId); } catch { /* 다음에 다시 */ } } }, 임대심장간격ms);
  심장.unref?.();
  process.on('exit', 임대놓기);
  try {
    // 임대 장부가 없으면 8슬롯을 쓰지 않는다 — --슬롯은 서버를 깨우기 전에 거절한다(GA6).
    const 단일슬롯강제 = !임대.db;
    if (단일슬롯강제 && 옵션.슬롯 != null) throw new Error('계정 임대 장부가 없어 8슬롯을 쓰지 않는다(--슬롯은 임대 장부가 있을 때만 쓴다)');
    if (단일슬롯강제 && 옵션.슬롯범위 && !옵션.슬롯범위기본) throw new Error('계정 임대 장부가 없어 8슬롯을 쓰지 않는다(--슬롯범위는 임대 장부가 있을 때만 쓴다)');
    // --로컬대체면 지시문을 보내기 전의 대기(빈 계정 · 서버 슬롯 · 첫 임대)는 마감 시각 하나를 함께 쓴다(GB2) — 단계마다 새로 세지 않는다.
    // 원격 전용 호출은 이 PC로 넘어갈 곳이 없으므로 예전처럼 단계마다 잠금대기초(기본 900초)를 따로 기다린다(GA4).
    const 전송전합산 = Boolean(옵션.로컬대체);
    let 전송전마감ms = Date.now() + 도구.잠금대기초 * 1000;
    const 남은전송전초 = 전송전합산 ? () => Math.max(0, (전송전마감ms - Date.now()) / 1000) : () => 도구.잠금대기초;
    if (임대.db) await 빈계정기다리기(임대, 대기후보, 남은전송전초());
    // 계정을 기다리다 예산을 다 썼으면 서버를 켜지도 슬롯을 기다리지도 않고 끝낸다(--로컬대체면 이 PC로 넘어간다).
    if (전송전합산 && 도구.잠금대기초 > 0 && 남은전송전초() <= 0) throw new Error('서버의 작업 잠금을 잡지 못했다(대기 예산 초과)');

    // 서버를 켜는 시간은 남을 기다리는 시간이 아니다 — 마감을 그만큼 미뤄, 꺼진 서버를 켜느라 예산을 다 쓰고 빈 슬롯을 두고 넘어가지 않게 한다.
    const 켜기시작 = Date.now();
    const 얻음 = await 주소와까닭(일꾼서버, { 켜기: true });
    전송전마감ms += Date.now() - 켜기시작;
    const 주소 = 얻음.주소;
    if (!주소) throw new Error(얻음.글);

    // 로그인을 쓰기 전부터 지운 뒤까지 쥐고 있는다 — 이 잠금을 쥔 작업만 그 슬롯에 로그인을 둔다.
    // 잠금 자리 · 쥔 작업 표시 · 멈추기 표식은 runner 전용(700)이라 claude-worker(-N)가 읽지도 바꾸지도 못한다.
    const 잠금 = await 잠금잡기(ssh, 주소, 작업ID, Math.ceil(남은전송전초()), { ...도구.자리, 슬롯: 옵션.슬롯 ?? null, 슬롯범위: 단일슬롯강제 && 옵션.슬롯범위기본 ? null : 옵션.슬롯범위 ?? null,
      범위기본: Boolean(옵션.슬롯범위기본), 단일슬롯강제 });
    흐름.정리확인 = null; // null: 서버에 아무것도 보내지 않았다 · false: 보냈고 정리를 아직 확인하지 못했다 · true: 정리를 확인했다
    try {
      if (잠금.슬롯) 알림(`서버 슬롯 ${잠금.슬롯}/${최대슬롯수}을 잡았다`);
      임대.슬롯 = 잠금.슬롯 ?? 0;
      if (지금헤드지문(폴더) !== 흐름.기준지문) throw new 원격차단오류('잠금을 기다리는 동안 이 PC의 HEAD가 바뀌었다');
      // 잠금 뒤 미러 받고 작업본을 푸는 시간은 다른 작업을 기다리는 시간이 아니다.
      // 첫 계정 임대부터는 남은 예산 하나를 다시 차감해 이후 재시도에도 상한을 지킨다.
      const 준비시작 = Date.now();
      let 준비마침 = false;
      const 임대남은초 = () => {
        if (!준비마침) { 전송전마감ms += Date.now() - 준비시작; 준비마침 = true; }
        return 남은전송전초();
      };
      return await 잠근채로({ env, 옵션, 원래, 흐름, 도구: { ...도구, 자리: 슬롯자리만들기(도구.자리, 잠금.슬롯) }, 폴더, 주소, 작업ID, 잠금, 고정파일, 고정, 차례, 걸림들, 임대, 임대놓기, 계획, 구독초기걸림, 남은전송전초: 임대남은초 });
    } finally { await 잠금.풀기({ 깨끗: 흐름.정리확인 !== false }); }
  } finally {
    clearInterval(심장);
    임대놓기();
    process.removeListener('exit', 임대놓기);
  }
}

/** 잡은 슬롯의 서버 자리 — 슬롯이 없으면(단일 슬롯) 예전 자리 그대로다. 미러 잠금만은 늘 단일 슬롯 잠금 자리(.mirror.lock)를 함께 쓴다. */
function 슬롯자리만들기(자리, 슬롯) {
  // 단일인증루트: 단일 슬롯(0)의 비정상 정리를 확인할 때 볼 RAM 로그인 자리(GA1).
  if (!슬롯) return { ...자리, 미러잠금루트: 자리.잠금루트, 단일인증루트: 자리.인증루트 };
  const n = 슬롯번호확인(슬롯);
  return { ...자리, 실행사용자: 슬롯사용자이름(n), 잠금루트: `${자리.슬롯잠금루트}/slot-${n}`, 미러잠금루트: 자리.잠금루트, 단일인증루트: 자리.인증루트,
    인증루트: `${자리.슬롯인증루트}/slot-${n}`, 작업루트: `${자리.슬롯작업루트}/slot-${n}`, 슬롯: n };
}

/** 임대 장부를 열거나 쓰지 못했다 — 임대 없이 8슬롯에 들어가지 않고, 이 PC에서 대신 돌지도 않는다(GB2 · CB5). */
const 장부오류 = e => Object.assign(new Error(`계정 임대 장부를 쓰지 못해 멈춘다(${e?.message || e})`), { 로컬대체불가: true });

/**
 * 자기 부모 임대 교착(P1-18) — 이 워커를 부른 로컬 오푸스워커(지휘관)가 넘긴 SYNK_OPUS_PARENT_LEASE_KEY · _ID의 임대가 남은 후보의 유일한 점유자면
 * 기다려도 풀리지 않는다(부모는 이 워커가 끝나기를 기다린다). 그때는 0초에 SELF_PARENT_LEASE_DEADLOCK 오류를 던진다(이 PC에서 대신 돌지도 않는다).
 */
function 자기교착확인(임대, 후보목록) {
  if (!임대.env?.SYNK_OPUS_PARENT_LEASE_KEY || !후보목록.length) return;
  let 점유;
  try { 점유 = 후보점유조회(임대.db, 후보목록); } catch (e) { throw 장부오류(e); }
  // 원격은 늘 단독으로 빌리므로 부모 임대가 섞인 계정은 다른 로컬 회차가 끝나도 풀리지 않는다(GA3).
  if (!자기부모교착(점유, 임대.env, { 단독: true })) return;
  throw Object.assign(new Error(`SELF_PARENT_LEASE_DEADLOCK · 남은 계정(${후보목록.map(a => a.이름).join(', ')})을 이 워커를 부른 부모 작업이 쥐고 있어 기다려도 풀리지 않는다 · `
    + '기다리지 않고 끝낸다(부모 세션 안에서 직접 진행한다)'), { 자기교착: true, 로컬대체불가: true });
}

/**
 * 서버를 깨우기 전에 — 후보 가운데 지금 빌릴 수 있는 계정이 하나라도 보일 때까지 간격ms마다 읽기만 한다(빌리지 않는다 · GB3).
 * 남은대기초(기본 임대.대기초 · 0이면 한 번만 본다)를 넘으면 임대시간초과 오류를 던진다. 이것은 이 PC 상태 문제가 아니므로 로컬대체불가를 걸지 않는다 —
 * --로컬대체면 지시문을 보내기 전이니 이 PC의 오푸스 워커로 넘어가고(같은 PC 계정 공유), 아니면 종료 1로 끝난다.
 * 장부오류 · 자기교착(SELF_PARENT_LEASE_DEADLOCK)은 그대로 로컬대체불가다(fail-closed).
 */
async function 빈계정기다리기(임대, 후보목록, 남은대기초 = 임대.대기초) {
  const 시작 = Date.now();
  let 알렸다 = false;
  for (;;) {
    let 있다;
    try { 있다 = 남은사용가능계정있나(임대.db, 후보목록); } catch (e) { throw 장부오류(e); }
    if (있다) return;
    자기교착확인(임대, 후보목록);
    if (!알렸다) { 알림(`쓸 수 있는 구독 계정을 모두 다른 원격 작업이 쓰고 있어 기다린다(${후보목록.map(a => a.이름).join(', ')})`); 알렸다 = true; }
    const 남은ms = 남은대기초 * 1000 - (Date.now() - 시작);
    if (남은ms <= 0) throw Object.assign(new Error('구독 계정을 모두 다른 원격 작업이 쓰고 있어 빌리지 못했다'), { 임대시간초과: true });
    await new Promise(r2 => setTimeout(r2, Math.min(임대.간격ms ?? 3000, Math.ceil(남은ms))));
  }
}

/**
 * 후보 가운데 빈 계정을 빌릴 때까지 간격ms마다 다시 본다(서버 슬롯을 쥔 뒤에만 부른다 — 그 슬롯 번호를 함께 적는다). 남은대기초(기본 임대.대기초 · 0이면 한 번만 본다)를 넘으면 임대시간초과 오류를 던진다
 * (로컬대체불가 없음 — 빈계정기다리기와 같다).
 * 차례에서 앞 계정을 다른 작업이 쓰고 있어 뒤 계정을 빌렸으면 알린다(고정 계정은 지우지도 바꾸지도 않는다).
 */
async function 임대기다리기(임대, 후보목록, 남은대기초 = 임대.대기초) {
  const 시작 = Date.now();
  let 알렸다 = false;
  for (;;) {
    let r;
    try { r = 계정임대잡기(임대.db, { 후보목록, 작업ID: 임대.작업ID, 슬롯: 임대.슬롯 }); } catch (e) { throw 장부오류(e); }
    if (r.계정) {
      if (r.건너뛴점유.length) 알림(`다른 작업이 쓰는 계정은 건너뛰고 빌린다: ${r.건너뛴점유.map(x => x.이름).join(', ')} → ${r.계정.이름}`);
      return r;
    }
    자기교착확인(임대, 후보목록);
    if (!알렸다) { 알림(`쓸 수 있는 구독 계정을 모두 다른 원격 작업이 쓰고 있어 기다린다(${r.건너뛴점유.map(x => x.이름).join(', ')})`); 알렸다 = true; }
    const 남은ms = 남은대기초 * 1000 - (Date.now() - 시작);
    if (남은ms <= 0) throw Object.assign(new Error('구독 계정을 모두 다른 원격 작업이 쓰고 있어 빌리지 못했다'), { 임대시간초과: true });
    await new Promise(r2 => setTimeout(r2, Math.min(임대.간격ms ?? 3000, Math.ceil(남은ms))));
  }
}

/**
 * 계정의 슬롯이 적힌 미확인 비정상 회수 이력을 모두(GA8 · CA3) 확인해 지운다 — 확인한 행은 곧바로 그 행((계정, 작업, marked_at))만 지운다.
 * 서로 다른 슬롯에 걸린 미확인 이력이 2개 이상이고 실제 기본 SSH 경로(시험 모의 아님)일 때는 먼저 Go probe-slots
 * (go전용: true — 미가용 시 동기 spawnSync 중복 실행 금지 · B1/GB7)로 슬롯마다 한 번에 병렬 조회하고,
 * 결과는 res.id 기준 Map으로 매칭(CB1)해 @@CLEAR 슬롯 이력을 즉시 지운 뒤 남은 이력만 순차 대기로 이어 간다.
 * 하나라도 확인하지 못하면 그 행(과 아직 보지 않은 행)은 남긴 채 거짓.
 */
async function 비정상정리기다리기실행({
  목록, 열쇠, 임대db, 주소, 자리, 도구, env = process.env,
  시켜보기, 잠금확인, 엔진 = 원격고속엔진, sshBin = 'ssh', 실행기 = spawnSync,
}) {
  const 대상목록 = 목록.filter(x => x.last_slot != null);
  const 지운집합 = new Set();
  if (도구?.ssh?.ssh실행?.[기본SSH표식] === true && 대상목록.length >= 2 && 엔진 && env?.SYNK_REMOTE_OPS_GO !== '0'
    && typeof 도구.일꾼서버?.ssh인자 === 'function') {
    const 슬롯별첫 = [];
    const 본슬롯 = new Set();
    for (const 이력 of 대상목록) {
      const 슬롯 = Number(이력.last_slot);
      if (!작업ID꼴.test(String(이력.last_job_id || '')) || !(슬롯 === 0 || (Number.isInteger(슬롯) && 슬롯 >= 1 && 슬롯 <= 최대슬롯수))) continue;
      if (슬롯 !== 0 && !자리.슬롯잠금루트) continue;
      if (본슬롯.has(슬롯)) continue; // 같은 슬롯의 flock 경합 방지
      본슬롯.add(슬롯);
      슬롯별첫.push({ 이력, 슬롯, id: `recover-${슬롯별첫.length}-slot-${슬롯}` });
    }
    if (슬롯별첫.length >= 2) {
      let sshArgs = null;
      try { sshArgs = 원격ssh인자(도구.일꾼서버, 주소); } catch { sshArgs = null; }
      const 분석 = sshArgs ? SSH인자분석(sshArgs) : null;
      if (분석?.안전 && 일반파일인가(분석.keyFile) && 일반파일인가(분석.knownHostsFile)) {
        const targets = 슬롯별첫.map(({ 이력, 슬롯, id }) => ({
          id,
          command: sshBin,
          args: [...sshArgs, 원격명령(비정상정리확인명령(이력.last_job_id, 슬롯, 자리))],
          timeoutMs: 30000,
          maxOutputBytes: 64 * 1024,
        }));
        const 프로브 = 병렬슬롯프로브(targets, {
          timeoutMs: 30000,
          overallTimeoutMs: 35000,
          maxConcurrency: 최대슬롯수,
          env,
          엔진,
          실행기,
          go전용: true,
        });
        if (프로브.엔진사용 === 'go') {
          const 결과맵 = new Map(프로브.results.map(r => [r.id, r]));
          for (const { 이력, id } of 슬롯별첫) {
            const res = 결과맵.get(id);
            if (res && res.ok && res.exitCode === 0 && /^@@CLEAR\r?$/m.test(String(res.stdout || ''))) {
              지운집합.add(이력);
              try { 이력지우기(임대db, 열쇠, 이력.marked_at, 이력.last_job_id); } catch (e) { 알림(`비정상 회수 이력을 지우지 못했다(${e?.message || e}) · 다음 작업이 다시 확인한다`); }
            }
          }
        }
      }
    }
  }
  const 한이력기다리기 = async 이력 => {
    const 슬롯 = Number(이력.last_slot);
    if (!작업ID꼴.test(String(이력.last_job_id || '')) || !(슬롯 === 0 || (Number.isInteger(슬롯) && 슬롯 >= 1 && 슬롯 <= 최대슬롯수))) return false;
    if (슬롯 !== 0 && !자리.슬롯잠금루트) return false;
    const 끝 = Date.now() + (도구.비정상대기ms ?? 150000);
    for (;;) {
      let r = null;
      try { r = 시켜보기(비정상정리확인명령(이력.last_job_id, 슬롯, 자리), { timeout: 30000 }); } catch { /* 다시 본다 */ }
      if (r && !r.error && r.status === 0 && /^@@CLEAR\r?$/m.test(String(r.stdout || ''))) return true;
      if (Date.now() >= 끝) return false;
      await 잠금확인();
      await new Promise(x => setTimeout(x, 도구.임대간격ms ?? 3000));
    }
  };
  for (const 이력 of 대상목록) {
    if (지운집합.has(이력)) continue;
    if (!(await 한이력기다리기(이력))) return false;
    try { 이력지우기(임대db, 열쇠, 이력.marked_at, 이력.last_job_id); } catch (e) { 알림(`비정상 회수 이력을 지우지 못했다(${e?.message || e}) · 다음 작업이 다시 확인한다`); }
  }
  return true;
}

async function 잠근채로({ env, 옵션, 원래, 흐름, 도구, 폴더, 주소, 작업ID, 잠금, 고정파일, 고정, 차례, 걸림들, 임대 = { db: null, 지금: null }, 임대놓기 = () => {}, 계획 = { 경로: null }, 구독초기걸림 = [],
  남은전송전초 = () => 임대.대기초 }) {
  const { ssh, 오푸스, home, 자리 } = 도구;
  const 저장소 = 저장소자리(폴더);
  if (!저장소) throw new 원격차단오류('작업 폴더의 git 저장소를 읽지 못했다');
  const { 뿌리, 머리, 앞길 } = 저장소;
  if (머리 !== 흐름.기준머리 || 저장소.지문 !== 흐름.기준지문) throw new 원격차단오류('잠금을 기다리는 동안 이 PC의 HEAD가 바뀌었다');
  // 같은 커밋의 다른 브랜치로 옮긴 것까지 본다.
  const 머리그대로 = () => 지금헤드지문(뿌리) === 흐름.기준지문;
  let 마무리 = false;      // 결과를 반영했거나 이 PC에 남겼다
  let 로그인있음 = false;  // 서버에 .auth가 있을 수 있다
  let 지금로그인 = null;   // { 계정, 로그인, 시도, 처음, 초기인증통과 }
  let 지금자식 = null;     // 돌고 있는 본 실행의 SSH
  let 지금시도 = 0;        // 계정 시도 번호(1부터) — 시도마다 서버의 로그인 자리가 따로다
  const 시켜보기 = (글, 덧) => ssh.ssh실행(주소, 원격명령(글), 덧);
  const 부르기 = (이름, 글, 덧 = {}) => {
    const r = 시켜보기(글, 덧);
    if (r.error || r.status !== 0) throw new Error(`${이름} 실패(${r.error?.code || `종료 ${r.status}`}) ${짧게(r.stderr || '', 300)}`);
    return r;
  };
  /** 앞서 비정상 종료한 작업의 서버 슬롯이 정리를 마쳤는지 확인하고 지운다(서로 다른 슬롯 2개 이상이면 Go 병렬 프로브 선행). */
  const 비정상정리기다리기 = (목록, 열쇠) => 비정상정리기다리기실행({
    목록, 열쇠, 임대db: 임대.db, 주소, 자리, 도구, env, 시켜보기, 잠금확인: () => 잠금.확인(),
  });
  const 두번시켜보기 = (글, 덧, 됨) => {
    for (let i = 0; i < 2; i++) {
      const r = 시켜보기(글, 덧);
      const 값 = !r.error && r.status === 0 ? 됨(r) : null;
      if (값) return 값;
    }
    return null;
  };

  /**
   * 서버의 프로세스를 멈추고 로그인을 되받고 지운다. 지우는 일은 꼭 한다. 던지지 않는다.
   * 프로세스가 모두 죽었거나 로그인이 지워진 것을 확인하지 못하면 그 까닭을 돌려준다 — 그때는 다음 계정으로 넘어가면 안 된다.
   * 되받기는 한 SSH 안에서 [모두 멈춤 확인 → auth status(종료 코드까지) → 다시 모두 멈춤 확인 → .credentials.json 읽기]를 잇따라 한다.
   * 로그인 자리는 응답을 받아 판정한 뒤에 따로 지운다 — 되받기 응답이 끊겨도 두 번째 시도가 같은 자리에서 갱신분을 다시 받는다.
   * 처음과 되받을 때 모두 같은 계정이고 조직이 같을 때만(조직같음) 이 PC에 되돌린다.
   */
  const 로그인거두기 = () => {
    const 보냄 = 지금로그인;
    지금로그인 = null;
    let 문제 = null;
    try {
      if (보냄) {
        const 이름 = `계정 ${보냄.계정.이름}`;
        // SSH를 끊어도 서버의 claude는 돌 수 있다 — 로그인을 읽기 전에 확실히 멈춘다.
        if (!두번시켜보기(멈추기명령(작업ID, 자리), { timeout: 60000 }, r => /^@@STOPPED_OK\r?$/m.test(String(r.stdout || '')))) {
          문제 = '서버의 claude가 멈췄는지 확인하지 못했다';
          알림(`${이름} · 서버의 로그인을 되받지 않는다(${문제})`);
        } else if (보냄.초기인증통과 && !보냄.크레딧 && !보냄.로그인.원격갱신없음) {
          let 답 = null, 걸림 = null, 인증오류 = null;
          for (let i = 0; i < 2 && !답; i++) {
            const r = 시켜보기(로그인회수명령(작업ID, { 시도: 보냄.시도, ...자리 }), { timeout: 90000 });
            if (r.error || r.status !== 0) continue;
            const 글 = String(r.stdout || '');
            const 오류 = /^@@AUTH_ERR (\d+)\r?$/m.exec(글);
            if (오류) { 인증오류 = 오류[1]; continue; } // 시간 초과(124) 등 — 출력이 있어도 믿지 않는다
            const 상태글 = /^@@AUTH ([A-Za-z0-9+/=]*)\r?$/m.exec(글);
            if (!상태글 || !/^@@PULL_OK\r?$/m.test(글)) continue;
            답 = { 인증: 인증답판정({ stdout: Buffer.from(상태글[1], 'base64').toString('utf8') }), 파일: 답읽기(글) };
          }
          if (!답) 걸림 = `서버의 로그인을 확인하지 못했다${인증오류 ? `(auth status 종료 ${인증오류})` : ''}`;
          else 걸림 = 오푸스.다시인증점검(답.인증, 보냄.계정)?.사유 || 조직걸림(보냄.계정, 보냄.처음, 답.인증);
          if (걸림) 알림(`${이름} · 서버의 로그인이 같은 계정인지 확인되지 않아 되받지 않는다(${걸림})`);
          else {
            // 내 임대(leaseId)가 아직 살아 있을 때만 되돌려 쓴다 — 그 사이 임대가 다른 작업으로 넘어갔으면 그 작업의 새 토큰을 덮지 않는다(Fable P0 #2).
            const 임대됨 = !보냄.임대 || 임대유효확인(보냄.임대.db, 보냄.임대.열쇠, 보냄.임대.leaseId);
            const 됨 = !임대됨 ? '임대잃음' : 답.파일?.data ? 로그인역동기화(보냄.로그인, Buffer.from(답.파일.data, 'base64')) : '못씀';
            if (됨 === '임대잃음') 알림(`${이름} · 이 작업의 계정 임대가 그 사이 다른 작업으로 넘어가 갱신된 로그인을 이 PC에 되돌리지 않는다`);
            if (됨 === '반영') 알림(`${이름} · 서버에서 갱신된 로그인을 이 PC에 반영했다`);
            else if (됨 === '로컬이새것') 알림(`${이름} · 이 PC의 로그인이 더 새것이라 그대로 둔다`);
            else if (됨 === '못씀') 알림(`${이름} · 서버의 로그인을 되받지 못했다(서버에서 갱신됐다면 이 PC에서 다시 로그인해야 할 수 있다)`);
          }
        }
      }
    } catch (e) { 알림(`갱신된 로그인을 이 PC에 쓰지 못했다(${e?.code || '쓰기 실패'}) · 이 PC에서 다시 로그인해야 할 수 있다`); } finally {
      if (로그인있음) {
        if (두번시켜보기(로그인폐기명령(작업ID, { 시도: 지금시도, ...자리 }), { timeout: 30000 }, 준비됨)) 로그인있음 = false;
        else { 알림('🔴 서버의 로그인 파일을 지웠는지 확인하지 못했다'); 문제 ||= '서버의 로그인 파일을 지웠는지 확인하지 못했다'; }
      }
    }
    return 문제;
  };
  let 정리함 = false;
  let 키노출폐기 = false; // 되받은 묶음에 보낸 API 키가 들었다 — --유지여도 서버 작업 폴더를 곧바로 지운다(GC2)
  const 정리 = () => {
    if (정리함) return;
    정리함 = true;
    로그인거두기();
    const 자동남김 = !키노출폐기 && !옵션.유지 && 흐름.지시문시도 && !마무리;
    const 남김 = !키노출폐기 && (옵션.유지 || 자동남김);
    if (!두번시켜보기(정리명령(작업ID, { 남김, 자동남김, ...자리 }), { timeout: 60000 }, 준비됨)) {
      if (키노출폐기) 알림('🔴 API 키가 든 서버 작업 폴더를 지웠는지 확인하지 못했다 · 서버에서 직접 지워야 한다');
      알림(`🔴 서버 정리를 확인하지 못했다(${자리.작업루트}/${작업ID}) · 잠금을 놓기 전에 서버가 다시 멈추고 로그인을 지운다. 그것도 못 하면 다음 원격 작업이 시작할 때 다시 치운다`);
    } else {
      흐름.정리확인 = true;
      if (키노출폐기) 알림('API 키가 든 서버 작업 폴더를 지웠다');
      if (남김) 알림(`서버 작업 폴더를 남겼다: ${자리.작업루트}/${작업ID}/work (로그인 파일은 지웠다 · ${자동남김 ? '30분' : '3시간'} 지나면 정리되며, 디스크 여유가 50GiB 아래면 먼저 치워진다)`);
    }
  };
  const 신호 = () => { 알림('중단 신호를 받아 서버를 정리한다'); 정리(); process.exit(130); };
  process.once('SIGINT', 신호);
  process.once('SIGTERM', 신호);
  잠금.끊김때 = () => 자식끄기(지금자식);

  흐름.정리확인 = false;
  흐름.중간 = { 번호: 0, 자리: null, 개수: 0, 받은때: null };
  try {
    // 1) 저장소 — 서버 미러에 기준 커밋이 없을 때만 없는 만큼 보낸다.
    const 준비 = 부르기('원격 준비', 준비명령({ 작업ID, 머리, 원본주소: 공개주소(git(뿌리, ['remote', 'get-url', 'origin'], { 허용실패: true })), ...자리 }), { timeout: 600000 });
    if (!준비됨(준비)) throw new Error('원격 준비가 끝났다는 표시가 없다');
    if (!머리그대로()) throw new 원격차단오류('준비하는 동안 이 PC의 HEAD가 바뀌었다');
    // 8슬롯에서는 아직 push하지 않은 커밋을 모든 슬롯이 읽는 공용 미러에 넣지 않는다(GB8) — 그 슬롯 사용자만 여는 작업 폴더(700) 안으로만 받는다.
    // 8슬롯 서버에서 단일 슬롯으로 돌 때(임대 장부 없음)도 같다(GA10) — 그 미러를 다른 8슬롯 작업이 함께 읽는다.
    let 슬롯묶음 = null;
    const 멀티서버 = 자리.슬롯 != null || /^@@MULTI_SERVER\r?$/m.test(준비.stdout);
    if (!/^@@HAS\r?$/m.test(준비.stdout)) {
      const 끝들 = [...new Set([...준비.stdout.matchAll(/^@@TIP ([0-9a-f]{40,64})\r?$/gm)].map(m => m[1]))].slice(0, 200);
      const 묶음 = 커밋묶음(뿌리, 작업ID, 머리, 끝들);
      if (멀티서버) 슬롯묶음 = 묶음;
      else 부르기('저장소 동기화', 동기화명령({ 작업ID, 머리, ...자리 }), { input: 묶음, timeout: 600000 });
    }
    // 2) 이 PC의 미커밋 변경 — 빈 폴더를 넘긴 뒤 claude-worker로 내려가 기준 커밋을 만든다.
    const 스냅샷 = 로컬스냅샷(뿌리, { 동기화경로: 옵션.동기화경로, 원래글: 흐름.원지시, env });
    if (스냅샷.제외.some(f => f.까닭 === '10 MiB 초과' && (옵션.동기화경로?.length || 흐름.원지시?.includes(path.posix.basename(f.path))))) {
      throw new Error('지목한 파일이 10 MiB를 넘는다');
    }
    const 보낼변경 = 스냅샷.보낼.length || 스냅샷.지울.length;
    부르기('작업 폴더 만들기', 작업본명령({ 작업ID, 머리, 앞길, 넘김: !보낼변경 && !슬롯묶음, 꺼냄: !슬롯묶음, ...자리 }), { timeout: 300000 });
    if (슬롯묶음) {
      const 받음 = 부르기('저장소 동기화(슬롯 전용)', 슬롯동기화명령({ 작업ID, 머리, 넘김: !보낼변경, ...자리 }), { input: 슬롯묶음, timeout: 600000 });
      if (!준비됨(받음)) throw new Error('슬롯 작업 폴더에 커밋을 받았다는 표시가 없다');
    }
    if (!머리그대로()) throw new 원격차단오류('준비하는 동안 이 PC의 HEAD가 바뀌었다');
    if (스냅샷.제외.length) 알림(`서버로 보내지 않은 변경 ${스냅샷.제외.length}개: ${스냅샷.제외.slice(0, 20).map(x => `${x.path}(${x.까닭})`).join(', ')}${스냅샷.제외.length > 20 ? ' …' : ''}`);
    let 기준 = 머리;
    if (보낼변경) {
      // 강제: 이 PC에서 git add -f로 올린 무시 대상 파일 — 서버의 기준 커밋에도 넣어야 claude가 고친 것을 되받는다.
      const input = JSON.stringify({ deletes: 스냅샷.지울, files: 스냅샷.보낼.map(f => ({ path: f.path, mode: f.mode, data: f.buf.toString('base64') })),
        force: 스냅샷.보낼.filter(f => f.강제).map(f => f.path) });
      const r = 부르기('미커밋 변경 보내기', 변경쓰기명령(작업ID, 자리), { input, timeout: 600000 });
      기준 = /^@@BASE ([0-9a-f]{40,64})\r?$/m.exec(r.stdout)?.[1];
      if (!기준) throw new Error('서버의 기준 커밋을 읽지 못했다');
      알림(`미커밋 변경 ${스냅샷.보낼.length + 스냅샷.지울.length}개를 서버에 올렸다`);
    }

    // 3) 계정 돌리기
    let 일했음 = false, 앞글 = '', 성공 = null;
    // 이번 실행이 서버 RAM으로 보낸 API 키와 구독 토큰 — 회수한 파일에 하나라도 들어 있으면 반영하지 않는다(이 PC 안에서만 쓰고 출력하지 않는다).
    const 보낸비밀들 = new Set();
    // 1단계에서 보낸 키는 뒤의 구독 시도 · 결과 · 실패 알림에서도 가린다(GC3).
    const 키가림 = 글 => (보낸비밀들.size ? 무료크레딧.가리기(글, [...보낸비밀들]) : 글);
    // 중간 회수 — 계정 시도마다 claude가 도는 동안만 켠다. 받은 자리는 흐름.중간에 남아 끝(finally)과 예약 보고가 읽는다.
    const 중간간격 = 중간회수간격ms(env);
    const 중간저장 = 중간간격 ? 중간저장뿌리(뿌리) : null;
    if (중간저장) 오래된중간치우기(중간저장);
    const 중간고리 = { 멈춤: true, 시계: null, 도는중: null, 자식: null };
    const 중간시작 = () => {
      if (!중간간격) return;
      중간고리.멈춤 = false;
      const 다음 = () => {
        if (중간고리.멈춤) return;
        중간고리.시계 = setTimeout(() => {
          if (중간고리.멈춤) return;
          흐름.중간.번호 += 1;
          중간고리.도는중 = 중간회수한번({ ssh, 주소, 작업ID, 자리, 기준, 저장뿌리: 중간저장, 머리, 금지키들: [...보낸비밀들], 번호: 흐름.중간.번호,
            앞자리: 흐름.중간.자리, 자식받기: c => { 중간고리.자식 = c; } })
            .then(v => {
              if (!v) return;
              흐름.중간 = { ...흐름.중간, ...v };
              알림(`중간 결과를 받아 두었다 · 바뀐 파일 ${v.개수}개 · ${v.자리}`);
            }, () => {})
            .finally(() => { 중간고리.도는중 = null; 다음(); });
        }, 중간간격);
        중간고리.시계.unref?.();
      };
      다음();
    };
    const 중간멈추기 = async () => {
      중간고리.멈춤 = true;
      clearTimeout(중간고리.시계);
      if (중간고리.도는중) { 자식끄기(중간고리.자식); await 중간고리.도는중; }
    };
    // 계정마다 임대를 쥔 채로 돈다 — 다음 계정으로 넘어갈 때는 로그인을 거둔 뒤 놓고, 남은 후보 가운데 아무도 빌리지 않은 계정을 새로 빌린다.
    const 남은 = [...차례];
    // 3단계(나머지 키)는 모드 only가 아니면 구독 차례를 모두 시도했고 구독 쪽 걸림이 모두 확실한 막힘(한도 · 종량제 · 인증 · 로그인)일 때만 연다.
    const 구독걸림 = [...구독초기걸림];
    const 구독있었음 = 차례.some(a => !a.크레딧);
    const 삼단계막는까닭 = () => {
      if (계획.모드 === 'only') return null;
      if (남은.some(a => !a.크레딧)) return '구독 계정을 아직 다 시도하지 않았다';
      return 무료크레딧.삼단계막는까닭(구독걸림);
    };
    const 빌릴후보 = () => { const 막음 = 삼단계막는까닭(); return 막음 ? 남은.filter(a => a.단계 !== 3) : 남은; };
    // 3단계 키를 처음 빌릴 수 있게 된 바로 그때 키 목록을 다시 읽어 3단계 후보를 최신으로 바꾼다 — 구독을 도는 사이
    // 결제수단이 붙었거나 한도키로 옮겼거나 만료 · 표시된 키는 시도하지 않는다(1단계에서 시도한 이름은 다시 넣지 않는다).
    let 삼단계갱신됨 = false;
    const 삼단계갱신 = () => {
      if (삼단계갱신됨 || 삼단계막는까닭() || !남은.some(a => a.단계 === 3)) return;
      삼단계갱신됨 = true;
      const 다시 = 무료크레딧.삼단계후보조회(계획, { 뺄이름: new Set(차례.filter(a => a.단계 === 1).map(a => a.크레딧.이름)) });
      const 새 = 다시.후보들;
      const 옛 = 남은.filter(a => a.단계 === 3);
      if (!다시.사용) {
        // 목록을 다시 읽지 못했다 — 모두 막힘(종료 3)이 아니라 확인실패(종료 1)로 남긴다.
        알림(`3단계 무료 API 크레딧을 쓰지 않는다 · ${다시.까닭}`);
        걸림들.push({ 이름: '크레딧목록', 종류: '확인실패', 사유: 다시.까닭 });
      }
      const 빠진 = 다시.사용 ? 옛.filter(a => !새.some(k => k.이름 === a.크레딧.이름)) : [];
      if (빠진.length) 알림(`3단계 직전 다시 본 키 목록에서 빠진 무료 API 크레딧 키: ${빠진.map(a => a.이름).join(', ')}`);
      for (const a of 옛) 남은.splice(남은.indexOf(a), 1);
      남은.push(...새.map(k => 크레딧후보(k, 3)));
    };
    다음계정: for (let i = 0; 남은.length; i++) {
      삼단계갱신();
      if (!남은.length) break;
      const 후보들 = 빌릴후보();
      if (!후보들.length) {
        const 막음 = 삼단계막는까닭();
        알림(`3단계 무료 API 크레딧으로 넘어가지 않는다 · ${막음}`);
        if (!구독있었음 && !구독초기걸림.length) 걸림들.push({ 이름: '구독 계정', 종류: '확인실패', 사유: 막음 });
        break;
      }
      let 계정;
      if (임대.db) {
        if (!임대.지금 || !후보들.includes(임대.지금.계정)) {
          임대놓기();
          try { 임대.지금 = await 임대기다리기(임대, 후보들, 흐름.지시문시도 ? 도구.전송후임대대기초 : 남은전송전초()); } catch (e) {
            if (!e.임대시간초과) throw e; // 장부오류(SQLite)는 삼키지 않는다 — 임대 없이 다음 계정으로 가지 않고 멈춘다(CA2 · fail-closed)
            // 지시문을 보내기 전이고 --로컬대체면 이 PC의 오푸스 워커로 넘긴다(실행()의 catch가 흐름.지시문시도를 다시 본다).
            if (옵션.로컬대체 && !흐름.지시문시도) throw e;
            알림(`남은 계정(${후보들.map(a => a.이름).join(', ')})을 모두 다른 원격 작업이 쓰고 있어 더 넘어가지 않는다`);
            for (const a of 후보들) 걸림들.push({ 이름: a.이름, 종류: '확인실패', 사유: '다른 원격 작업이 빌려 쓰는 중' });
            흐름.임대막힘 = true;
            break;
          }
        }
        계정 = 임대.지금.계정;
      } else 계정 = 후보들[0];
      남은.splice(남은.indexOf(계정), 1);
      const 앞걸림수 = 걸림들.length;
      try {
      let 지시문 = 일했음 ? 이어하기지시문(원래, 앞글) : 원래;
      알림(`${i + 1}/${차례.length}번째 시도 · 계정 ${계정.이름}${일했음 ? ' · 이어하기' : ''}${자리.슬롯 ? ` · 서버 슬롯 ${자리.슬롯}` : ''}`);
      // 크레딧 후보는 구독 고정을 읽지도 쓰지도 지우지도 않는다.
      let 시도고정 = 계정.크레딧 ? null : 같은고정(고정, 계정);
      const 고정비우기 = 종류 => { if (!계정.크레딧 && 고정파일 && 막힌종류.has(종류) && 시도고정) 오푸스.고정계정지우기(고정파일, 계정, { 앞고정: 시도고정 }); };
      const 건너뜀 = (종류, 사유, 보냄 = false) => {
        알림(`계정 ${계정.이름} 건너뜀 · ${보냄 ? '실행 중' : '지시문을 보내기 전'} ${종류}(${사유})`);
        걸림들.push({ 이름: 계정.이름, 종류, 사유 });
        if (막힌종류.has(종류)) 고정비우기(종류);
      };
      const 갱신실패 = (단계, reason, 보냄) => {
        const 확정 = 확정인증실패(reason);
        건너뜀(확정 ? '인증' : '확인실패',
          `로컬 ${단계}(${reason})${확정 ? ' 재인증이 필요하다' : ' 이번에는 이 계정을 건너뛴다'}`, 보냄);
      };
      // 이 계정을 쓰던 앞 작업이 비정상으로 끝나 임대를 회수당했으면(Fable P1 #3), 그 작업의 서버 슬롯이 정리를 마칠 때까지 기다린다 — 두 곳에서 같은 토큰을 갱신하지 않게.
      // 확인하면 그 이력(같은 marked_at)만 지운다. 확인하지 못하면 이력을 남긴 채 건너뛴다(GB4 · CB3 — 임대를 놓는 것만으로는 이력을 지우지 않는다).
      // 슬롯이 적히지 않은 예전 이력은 볼 슬롯이 없다 — 이번 실행이 로그인을 문제없이 거둔 뒤에 지운다.
      // 앞 작업 여럿이 이 계정을 쓰다 차례로 죽었으면 이력도 여럿이다 — 모두 확인해야 쓴다(GA8 · CA3).
      const 이력들 = 임대.지금?.계정 === 계정 ? (임대.지금.비정상회수이력목록 || (임대.지금.비정상회수이력 ? [임대.지금.비정상회수이력] : [])) : [];
      if (이력들.some(x => x.last_slot != null) && !(await 비정상정리기다리기(이력들, 임대.지금.열쇠))) {
        건너뜀('확인실패', '이 계정을 쓰다 비정상으로 끝난 앞 작업이 서버에서 아직 정리되지 않았다');
        continue;
      }
      // 크레딧 후보 — 이 PC에서 1토큰 사전 확인을 한 뒤에만 키를 서버 RAM에 보낸다(크레딧 부족은 소진 · 401은 키오류 표시).
      if (계정.크레딧) {
        const 확인 = await 무료크레딧.키사전확인(계정.크레딧, 계획.경로, 도구.fetch ? { fetch: 도구.fetch } : {});
        if (!확인.됨) { 건너뜀(확인.종류, `사전 확인 ${무료크레딧.가리기(확인.사유)}`); continue; }
        const 띄울후보 = 확인.후보 || 계정.크레딧;
        const 실행ID = 띄울후보.프로모소진 ? crypto.randomUUID() : null;
        let r = null;
        let 시간초과 = false;
        try {
          await 잠금.확인();
          지금시도++;
          // 보내기가 시간 초과로 끊겨도 finally의 로그인거두기가 멈추기 뒤 $AUTH_DIR를 확실히 지우게 먼저 적는다(CC2).
          로그인있음 = true; 지금로그인 = { 계정, 로그인: null, 크레딧: true, 시도: 지금시도, 처음: null, 초기인증통과: false, 임대: null };
          let 씀;
          보낸비밀들.add(확인.값); // 보내기가 실패해도 서버에 닿았을 수 있다 — 보내기 전에 센다
          try { 씀 = 부르기('API 키 보내기', 크레딧키쓰기명령(작업ID, { 시도: 지금시도, ...자리 }), { input: JSON.stringify({ key: 확인.값 }), timeout: 60000 }); }
          catch (e) { throw 무료크레딧.오류가리기(e, [확인.값]); } // 원래 오류 객체(원격차단오류 등 · 붙은 속성)를 그대로 두고 글만 가린다
          if (!준비됨(씀)) throw new Error('API 키 보내기를 확인하지 못했다');
          let 시계 = null;
          const 띄우기 = (args, stdio) => {
            const child = ssh.ssh스폰(주소, 원격명령(클로드명령({ 작업ID, 앞길, args, 한도초: 옵션.시간한도 + 60, 시도: 지금시도, 크레딧: true, 모델: 옵션.model, ...자리 })), stdio);
            지금자식 = child;
            시계 = setTimeout(() => { 시간초과 = true; 자식끄기(child); }, 옵션.시간한도 * 1000);
            return child;
          };
          await 잠금.확인();
          const 지시문보내기직전 = () => {
            if (!머리그대로()) return '지시문을 보내기 직전에 이 PC의 HEAD가 바뀌었다';
            // initialize를 기다리는 사이 이 키에 결제수단이 붙었거나 한도키로 옮겼거나 바뀌었으면 이 키만 건너뛴다(확인실패 — 원격차단오류로 전체를 끝내지 않는다).
            // 실제 스폰에 넘긴 후보(확인.후보)와 대조한다 — 그 뒤 프로모 전환 · 남은 상한 감소를 잡는다(GA2).
            const 키걸림 = 무료크레딧.지시문직전키확인(확인.후보 || 계정.크레딧, 계획.경로);
            if (키걸림) return 키걸림;
            if (실행ID && !무료크레딧.프로모실행예약(계획.경로, { 키이름: 띄울후보.이름, 키지문: 띄울후보.지문, model: 옵션.model, 어디: 'remote', 실행ID })) {
              return { 종류: '확인실패', 사유: '프로모소진키 실행 전 사용 기록 예약에 실패해 지시문을 보내지 않는다' };
            }
            흐름.지시문시도 = true;
            return null;
          };
          try { 중간시작(); r = await 무료크레딧.한번돌리기크레딧({ 띄우기, 지시문, 옵션, 후보: 띄울후보, 지시문보내기직전, 비밀들: [...보낸비밀들] }); } finally { clearTimeout(시계); 지금자식 = null; await 중간멈추기(); }
          if (r.지시문시도) 흐름.지시문시도 = true;
          if (r.지시문보냄 || r.비용USD != null) {
            const 기록됨 = 무료크레딧.크레딧비용기록(계획.경로, { 키이름: 계정.크레딧.이름, 키지문: 계정.크레딧.지문, model: 옵션.model, 비용USD: r.비용USD, 어디: 'remote', ...(실행ID ? { 실행ID } : {}) });
            if (!기록됨 && 띄울후보.프로모소진) 알림(`경고 · ${계정.이름} 실행 비용을 사용 기록에 남기지 못했다 · 실행 전 예약 줄이 남아 다음 실행부터 안전상한 보호로 자동 차단된다`);
          }
        } finally {
          // 크레딧 시도는 OAuth 역동기화를 하지 않고 멈추기 뒤 RAM의 $AUTH_DIR(.api-key 포함)를 곧바로 지운다(--유지여도).
          const 문제 = 로그인거두기();
          if (문제) {
            if (임대.지금) 임대.지금.비정상 = true;
            if (r?.결과 != null) 알림(`[claude의 마지막 글]\n${r.결과}`);
            const 글 = `${r?.막힘 === '차단' ? `${r.막힘사유} · ` : ''}${잠금.끊김 ? '서버의 작업 잠금이 끊겼다 · ' : ''}${문제} · 다음 계정으로 넘어가지 않는다`;
            throw r?.막힘 === '차단' ? new 원격차단오류(글) : new Error(글); // eslint-disable-line no-unsafe-finally
          }
        }
        if (r.막힘 === '차단') throw new 원격차단오류(r.막힘사유);
        if (r.session_id) 알림(`session_id ${키가림(r.session_id)}`);
        if (시간초과) {
          if (!흐름.지시문시도) throw new Error('지시문을 보내기 전에 시간 한도를 넘겼다');
          알림(`시간 한도 ${옵션.시간한도}초를 넘겨 멈췄다 · 다음 계정으로 넘기지 않는다`);
          return 1;
        }
        if (잠금.끊김 && !(r.code === 0 && r.결과 != null)) throw new Error('서버의 작업 잠금이 끊겼다');
        if (r.막힘 && !r.지시문보냄) {
          if (!r.지시문시도 && r.code === 255) throw new Error('SSH 연결이 끊겼다');
          건너뜀(r.막힘, r.막힘사유);
          continue;
        }
        if (!r.막힘 && !r.is_error && r.code === 0 && r.결과 != null) { 성공 = { 계정, r }; break; }
        const 크종류 = r.막힘 || 무료크레딧.크레딧막힘종류(r);
        if (!크종류) {
          const 사유 = 짧게(키가림([r.결과, r.오류배열, r.남은글].filter(Boolean).join('\n')), 2000);
          if (!흐름.지시문시도) throw new Error(`서버의 claude가 지시문을 받기 전에 끝났다(종료 ${r.code}) ${사유}`);
          알림(`계정 ${계정.이름}에서 크레딧 아닌 실패(종료 ${r.code}) · 다음 계정으로 넘기지 않는다\n${사유}`);
          return r.code === 255 ? 1 : r.code || 1;
        }
        const 실제소진표시 = 크종류 === '키오류'
          || (크종류 === '소진' && (!r.예산초과 || 무료크레딧.예산초과소진표시인가(띄울후보, 계획.경로)));
        if (실제소진표시) 무료크레딧.키표시(계정.크레딧, 크종류, 계획.경로);
        알림(`계정 ${계정.이름} ${r.막힘 ? `실행 중단 · ${r.막힘}(${r.막힘사유})` : 크종류 === '소진' ? (실제소진표시 ? '크레딧 소진' : '옛 예산 상한 도달(한도 상향으로 소진 표시 생략)') : 크종류 === '키오류' ? '키 인증 실패' : '속도 제한'} · 도구 호출 ${r.도구수}번 · 곧바로 다음 계정으로`);
        걸림들.push({ 이름: 계정.이름, 종류: 크종류, 사유: r.막힘사유 || null });
        if (r.도구수 > 0) { 일했음 = true; if (r.마지막글) 앞글 = r.마지막글; }
        continue;
      }
      // 로그인 파일은 앞 작업의 정리를 기다린 뒤에 읽는다 — 기다리는 사이 이 PC에서 다시 로그인했으면 새 파일을 보낸다(GB7).
      const 인증옵션 = { ...도구.인증옵션, home, env, cwd: 뿌리, ownLeaseId: 임대.지금?.leaseId, legacyLeaseDbPath: 임대.db };
      let 로그인;
      try { 로그인 = 로그인읽기(계정, 인증옵션); } catch (e) { 건너뜀('확인실패', `이 PC의 로그인 파일을 쓸 수 없다(${e?.code || e.message})`); continue; }
      const 준비로그인 = await 로컬토큰사전갱신(계정, 로그인, 인증옵션);
      if (!준비로그인.ok) {
        갱신실패('사전 갱신 실패', 준비로그인.reason);
        continue;
      }
      로그인 = 준비로그인.로그인;
      let r;
      // 슬롯과 계정 임대, 원격 작업 폴더는 유지한다. 매 시도의 자식과 로그인만 먼저 거둔다.
      for (let 재발급수 = 0; ; 재발급수++) {
        // 서버에 보내기 직전에 읽은 그 계정 폴더가 지금도 같은 email · 같은 조직의 로그인인지 이 PC에서 다시 보고, 그 사이 파일이 바뀌지 않았는지 해시까지 본다
        // — 잠금을 기다리는 동안 다른 조직으로 다시 로그인한 토큰을 서버에 보내지 않는다(v3 GPT GD2).
        if (typeof 오푸스.인증확인 === 'function') {
          const 지금인증 = await 오푸스.인증확인(계정, env, { cwd: 뿌리 });
          const 걸림 = 오푸스.다시인증점검(지금인증, 계정) || (조직같음(계정, 지금인증) ? null : { 종류: '인증', 사유: '조직 정보가 비었거나 처음 계정과 다르다' });
          if (걸림) { 건너뜀(걸림.종류, `이 PC에서 ${걸림.사유}`); continue 다음계정; }
          let 그대로 = false;
          try { 그대로 = 해시(fs.readFileSync(로그인.파일)) === 로그인.원래해시; } catch { /* 그 사이 로그아웃했다 */ }
          if (!그대로) { 건너뜀('확인실패', '이 PC의 로그인 파일이 확인하는 사이 바뀌었다'); continue 다음계정; }
        }
        r = null;
        let 시간초과 = false;
        try {
          await 잠금.확인();
          지금시도++;
          const 보낼인증 = JSON읽기(로그인.파일들['.credentials.json']).claudeAiOauth;
          보낸비밀들.add(보낼인증.accessToken);
          if (보낼인증.refreshToken) 보낸비밀들.add(보낼인증.refreshToken);
          로그인있음 = true;
          const 씀 = 부르기('로그인 보내기', 로그인쓰기명령(작업ID, { 시도: 지금시도, ...자리 }), { input: JSON.stringify(로그인.파일들), timeout: 60000 });
          if (!준비됨(씀)) throw new Error('로그인 보내기를 확인하지 못했다');
          지금로그인 = { 계정, 로그인, 시도: 지금시도, 처음: null, 초기인증통과: false, 임대: 임대.db && 임대.지금 ? { db: 임대.db, 열쇠: 임대.지금.열쇠, leaseId: 임대.지금.leaseId } : null };
          let 시계 = null;
          const 띄우기 = (args, stdio) => {
            const 본실행 = args[0] === '-p';
            const child = ssh.ssh스폰(주소, 원격명령(클로드명령({ 작업ID, 앞길, args, 한도초: 본실행 ? 옵션.시간한도 + 60 : null, 시도: 지금시도, ...자리 })), stdio);
            if (본실행) 지금자식 = child;
            if (본실행) 시계 = setTimeout(() => { 시간초과 = true; 자식끄기(child); }, 옵션.시간한도 * 1000);
            return child;
          };
          let 인증자식 = null;
          const 처음 = await 인증확인비동기(띄우기, { 자식받기: c => { 인증자식 = c; } });
          if (인증자식?.exitCode === 255) throw new Error('SSH 연결이 끊겼다');
          const 걸림 = 오푸스.다시인증점검(처음, 계정);
          if (걸림) { 건너뜀(걸림.종류, `서버에서 ${걸림.사유}`); continue 다음계정; }
          지금로그인.처음 = 처음;
          지금로그인.초기인증통과 = true;
          await 잠금.확인();
          // 인증을 다시 보는 사이 이 PC의 HEAD나 브랜치가 바뀌었으면 지시문을 보내지 않는다(까닭을 돌려주면 한번돌리기가 차단으로 끝낸다).
          const 지시문보내기직전 = () => {
            if (!머리그대로()) return '지시문을 보내기 직전에 이 PC의 HEAD가 바뀌었다';
            흐름.지시문시도 = true;
            return null;
          };
          const 지시문보냄직후 = () => {
            if (!고정파일) return;
            // 내가 넣은 것이 확실할 때만 내 고정이다. 남이 먼저 적었으면(세대가 다르면) 한도에 걸려도 지우지 않는다.
            const { 새로, 고정: 지금고정 } = 원자고정저장(고정파일, 계정, 오푸스);
            if (새로) { 시도고정 = 지금고정; 알림(`고정 계정 설정: ${계정.이름}`); } else if (지금고정?.pinId !== 시도고정?.pinId) 시도고정 = null;
          };
          try { 중간시작(); r = await 한번돌리기({ 계정, 지시문, 옵션, 띄우기, 지시문보내기직전, 지시문보냄직후, 비밀들: [...보낸비밀들] }); } finally { clearTimeout(시계); 지금자식 = null; await 중간멈추기(); }
          if (r.지시문시도) 흐름.지시문시도 = true;
        } finally {
          const 문제 = 로그인거두기();
          // 슬롯 없는 예전 이력은 이번 실행이 로그인을 문제없이 거뒀을 때 지운다(GB4 — 그 밖의 경로에서는 남는다).
          if (!문제 && 임대.지금?.계정 === 계정) {
            for (const 이력 of 이력들.filter(x => x.last_slot == null)) {
              try { 이력지우기(임대.db, 임대.지금.열쇠, 이력.marked_at, 이력.last_job_id); } catch { /* 다음 작업이 다시 본다 */ }
            }
          }
          // 살아 있을지 모르는 앞 프로세스가 작업 파일이나 다음 로그인에 닿지 않게 여기서 끝낸다.
          if (문제) {
            if (임대.지금) 임대.지금.비정상 = true; // 서버의 로그인 정리를 확인하지 못했다 — 다음 작업이 이 슬롯의 정리를 먼저 확인하게 남긴다
            if (r?.결과 != null) 알림(`[claude의 마지막 글]\n${키가림(r.결과)}`);
            // 잠금이 끊겼으면 서버의 잠금 명령이 놓기 전에 멈추기와 로그인 지우기를 맡는다(잠금 없는 이 작업의 명령은 서버가 거절한다).
            const 글 = `${r?.막힘 === '차단' ? `${r.막힘사유} · ` : ''}${잠금.끊김 ? '서버의 작업 잠금이 끊겼다 · ' : ''}${문제} · 다음 계정으로 넘어가지 않는다`;
            throw r?.막힘 === '차단' ? new 원격차단오류(글) : new Error(글); // eslint-disable-line no-unsafe-finally
          }
        }
        // 이 PC의 상태 때문에 지시문을 보내지 않았다 — 다른 계정이나 이 PC에서 대신 돌지 않는다.
        if (r.막힘 === '차단') throw new 원격차단오류(r.막힘사유);
        if (r.session_id) 알림(`session_id ${키가림(r.session_id)}`);
        if (시간초과) {
          if (!흐름.지시문시도) throw new Error('지시문을 보내기 전에 시간 한도를 넘겼다');
          알림(`시간 한도 ${옵션.시간한도}초를 넘겨 멈췄다 · 다음 계정으로 넘기지 않는다`);
          return 1;
        }
        if (잠금.끊김 && !(r.code === 0 && r.결과 != null)) throw new Error('서버의 작업 잠금이 끊겼다');
        if (r.code === 255 && !r.지시문시도) throw new Error('SSH 연결이 끊겼다');
        if (!토큰만료인가(r)) break;
        if (r.도구수 > 0) { 일했음 = true; if (r.마지막글) 앞글 = r.마지막글; }
        if (임대.지금 && !임대유효확인(임대.db, 임대.지금.열쇠, 임대.지금.leaseId)) {
          건너뜀('확인실패', '재발급 전에 이 작업의 계정 임대가 바뀌었다');
          continue 다음계정;
        }
        const 재발급 = 재발급수 >= 재발급상한
          ? { ok: false, reason: `재발급 상한 ${재발급상한}회 도달` }
          : await 로컬토큰재발급(계정, 로그인.보낸토큰지문, 인증옵션);
        if (!재발급.ok) {
          갱신실패('재발급 중단', 재발급.reason, r.지시문보냄);
          continue 다음계정;
        }
        로그인 = 재발급.로그인;
        지시문 = 일했음 ? 이어하기지시문(원래, 앞글) : 원래;
        알림(`계정 ${계정.이름} 로컬 재발급 ${재발급수 + 1}/${재발급상한}회 성공. 같은 작업 폴더에서 ${일했음 ? '이어하기' : '다시 시도'}`);
      }
      if (r.막힘 && !r.지시문보냄) {
        건너뜀(r.막힘, r.막힘사유);
        continue;
      }
      if (!r.막힘 && !r.is_error && r.code === 0 && r.결과 != null) { 성공 = { 계정, r }; break; }
      const 종류 = r.막힘 || 오푸스.막힘종류(r);
      // 일시적 요청 속도 제한(429)은 계정 한도가 아니다 — 회전 · 고정 비우기는 예전대로 하되 걸림은 「속도」로 남겨 3단계로 넘어가지 않게 한다.
      const 걸림종류 = !r.막힘 && 종류 && 무료크레딧.구독속도제한인가(r) ? '속도' : 종류;
      if (!종류) {
        const 사유 = 짧게(키가림([r.결과, r.오류배열, r.남은글].filter(Boolean).join('\n')), 2000);
        if (!흐름.지시문시도) throw new Error(`서버의 claude가 지시문을 받기 전에 끝났다(종료 ${r.code}) ${사유}`);
        알림(`계정 ${계정.이름}에서 한도 아닌 실패(종료 ${r.code}) · 다음 계정으로 넘기지 않는다\n${사유}`);
        return r.code === 255 ? 1 : r.code || 1;
      }
      알림(`계정 ${계정.이름} ${r.막힘 ? `실행 중단 · ${r.막힘}(${r.막힘사유})` : 걸림종류 === '속도' ? '요청 속도 제한(429) 문제' : `${종류} 문제`} · 도구 호출 ${r.도구수}번 · 곧바로 다음 계정으로`);
      걸림들.push({ 이름: 계정.이름, 종류: 걸림종류, 사유: r.막힘사유 || null });
      고정비우기(종류);
      if (r.도구수 > 0) { 일했음 = true; if (r.마지막글) 앞글 = r.마지막글; }
      } finally {
        if (!계정.크레딧) 구독걸림.push(...걸림들.slice(앞걸림수));
        임대놓기(); // 로그인을 거둔 뒤에 놓는다(본문의 finally가 먼저 돈다)
      }
    }
    if (!성공) {
      // 서버에서만 확인이 안 된 것일 수 있다 — 지시문을 아직 안 보냈으면 이 PC에서 다시 확인하게 한다.
      if (!흐름.지시문시도 && 옵션.로컬대체 && !흐름.임대막힘 && 걸림들.some(x => !막힌종류.has(x.종류))) throw new Error('서버에서 구독 상태를 확인하지 못했다');
      if (!일했음) 마무리 = true; // 되받을 일이 없다
      return 오푸스.끝코드(걸림들);
    }

    // 4) 되받아 반영
    let 항목들;
    try {
      // claude-worker로 내려가서 모은다 — claude가 고친 git 설정이나 필터가 runner 권한으로 돌지 않는다.
      const 답 = 두번시켜보기(회수명령(작업ID, 자리), { input: 회수글({ 작업ID, 기준 }), timeout: 600000 }, r => 답읽기(r.stdout));
      if (!답) throw new Error('서버에서 결과를 되받지 못했다');
      if (답.error) throw new Error(`서버가 결과를 묶지 못했다(${짧게(답.error, 300)})`);
      항목들 = 묶음검사(답, { 금지키들: [...보낸비밀들] });
    } catch (e) {
      // 키가 든 결과는 --유지여도 서버에 남기지 않는다 — 아래 정리가 작업 폴더를 곧바로 지운다(GC2).
      if (e?.금지키) 키노출폐기 = true;
      알림(`🔴 결과를 반영하지 않았다 · ${키가림(e?.message || e)}\n[claude의 마지막 글]\n${키가림(성공.r.결과)}`);
      return 1;
    }
    if (env.SYNK_SCHED_READ_ONLY === '1' && 항목들.length) {
      알림('읽기 전용 예약에서 변경이 생겨 이 PC에 반영하지 않았다');
      마무리 = true;
      return 1;
    }
    const 남기기 = 충돌 => {
      const 자리 = 보존하기(뿌리, 작업ID, 항목들, { 머리, 충돌, 결과: 키가림(성공.r.결과) });
      마무리 = true;
      return `되받은 파일: ${자리}`;
    };
    const { 충돌, 지금 } = 충돌찾기(뿌리, 머리, 스냅샷, 항목들, 흐름.기준지문, { env });
    if (충돌.length) {
      알림(`🔴 서버가 일하는 동안 이 PC가 바뀌어 반영하지 않았다 · 이 PC의 파일은 그대로다\n${충돌.map(c => `  ${c.path}: ${c.까닭}`).join('\n')}\n  ${남기기(충돌)}`);
      return 1;
    }
    try { 반영하기(뿌리, 작업ID, 항목들, 지금, { 기준지문: 흐름.기준지문, env }); } catch (e) {
      알림(`🔴 반영하다 멈췄다${e.되돌림실패 ? '' : ' · 앞 내용으로 되돌렸다'} · ${키가림(e.message)}\n  ${남기기([])}`);
      return 1;
    }
    마무리 = true;
    process.stdout.write(`${키가림(성공.r.결과)}\n`);
    알림(`완료 · 계정 ${성공.계정.이름} · 바뀐 파일 ${항목들.length}개 반영`);
    return 0;
  } finally {
    process.removeListener('SIGINT', 신호);
    process.removeListener('SIGTERM', 신호);
    // 끝 회수로 결과를 반영했거나 이 PC에 남겼으면 중간 결과는 더 쓸 데가 없다. 못 받았으면 남기고 자리를 알린다.
    if (흐름.중간?.자리) {
      if (마무리) { try { fs.rmSync(흐름.중간.자리, { recursive: true, force: true }); } catch { /* 7일 뒤 치운다 */ } 흐름.중간.자리 = null; }
      else 알림(`🟡 서버에서 결과를 되받지 못했지만, ${흐름.중간.받은때}에 받아 둔 중간 결과가 있다 · 바뀐 파일 ${흐름.중간.개수}개 · ${흐름.중간.자리}\n  이 PC에는 반영하지 않았다. manifest.json에 파일 목록(status D는 지운 파일), files/ 아래에 내용이 있다. 이어서 할 때 여기서부터 시작한다.`);
    }
    정리();
  }
}

/** 보낼 커밋들이 건드린 경로(나중 커밋에서 지운 것 포함) 가운데 비밀 이름 하나. 없으면 null. 병합 커밋은 어느 부모에도 없던 변경만 본다(나머지는 부모 커밋에서 본다). */
function 커밋비밀경로(뿌리, 머리, 있는) {
  const 글 = git(뿌리, ['log', '-c', '--root', '--no-renames', '--name-only', '--format=', '-z', 머리, ...있는.map(s => `^${s}`), '--']);
  return 글.split(/[\0\n]/).find(p => p && 비밀경로(p)) || null;
}

/** 서버에 없는 커밋만 담은 git 묶음을 만든다. 서버와 겹치는 커밋이 없으면 HEAD 전체를 담는다. */
function 커밋묶음(뿌리, 작업ID, 머리, 끝들) {
  const 있는 = 끝들.length ? git(뿌리, ['cat-file', '--batch-check'], { input: `${끝들.join('\n')}\n` }).split('\n').filter(l => / commit \d+$/.test(l)).map(l => l.split(' ')[0]) : [];
  const 비밀 = 커밋비밀경로(뿌리, 머리, 있는);
  if (비밀) throw new 원격차단오류(`아직 서버에 없는 커밋 이력에 비밀 파일일 수 있는 이름이 있어 보내지 않는다: ${비밀}`);
  const 참조 = `refs/synk-claude/${작업ID}`;
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-claude-bundle-'));
  const 파일 = path.join(방, 'b.bundle');
  try {
    git(뿌리, ['update-ref', 참조, 머리]);
    try { git(뿌리, ['bundle', 'create', '-q', 파일, 참조, ...있는.map(s => `^${s}`)]); } finally { git(뿌리, ['update-ref', '-d', 참조], { 허용실패: true }); }
    if (fs.statSync(파일).size > 꾸러미최대) throw new Error('보낼 커밋 묶음이 300 MiB를 넘는다');
    return fs.readFileSync(파일);
  } finally { fs.rmSync(방, { recursive: true, force: true }); }
}

/**
 * 덧(시험용): { 일꾼서버, ssh실행, ssh스폰, 오푸스, 로컬실행(argv, env, { 원래글, 지시문파일 }), 열쇠있음, 원래글, home, 잠금대기초(지시문 전송 전), 전송후임대대기초,
 *   테스트인증루트, 테스트잠금루트, 테스트작업루트, 테스트미러루트, 테스트노드캐시, 테스트슬롯잠금루트, 테스트슬롯작업루트, 테스트슬롯인증루트, 테스트슬롯준비표식,
 *   임대간격ms, 비정상대기ms }(테스트… 자리는 node --test 안에서만 받는다).
 */
async function 실행(argv, env = process.env, 덧 = {}) {
  // 운영(덧.오푸스 없음)은 로그인을 보내기 직전의 로컬 재확인을 늘 켠다. 시험의 가짜 오푸스는 인증확인을 줄 때만 쓴다.
  const 오푸스 = { ...(덧.오푸스 ? {} : { 인증확인: 로컬인증확인 }), ...기본오푸스, ...(덧.오푸스 || {}) };
  let 옵션;
  try {
    옵션 = 시간한도정하기(슬롯범위정하기(인자읽기(argv), env), env);
    무료크레딧.크레딧모드검사(옵션, env);
    // 명령 길이 · 모델 이름처럼 인자만 보고 알 수 있는 문제는 서버를 켜기 전에 거른다. 실제로 쓸 길만 본다 —
    // 구독 명령은 크레딧만(only)이 아닐 때, 크레딧 명령(조금 더 길고 모델 이름 꼴을 본다)은 크레딧을 실제로 쓸 수 있을 때만.
    const 모드 = 무료크레딧.크레딧모드(옵션, env);
    const 크레딧씀 = 모드 !== 'off' && !무료크레딧.페이블인가(옵션.model) && !무료크레딧.크레딧넘길까닭(옵션.넘길);
    // 앞길은 실제로 보낼 작업 폴더의 저장소 안 자리다(--점검이거나 저장소 밖이면 빈 앞길) — 가상의 긴 앞길로 멀쩡한 명령을 막지 않는다.
    const 검사작업ID = 'c-0000000000000-00000000';
    const 검사앞길 = 옵션.점검 ? '' : (저장소자리(path.resolve(옵션.작업폴더 || process.cwd()))?.앞길 || '');
    if (모드 !== 'only') 원격명령(클로드명령({ 작업ID: 검사작업ID, 앞길: 검사앞길, args: ['-p', '--model', 옵션.model, ...옵션.넘길], 한도초: 옵션.시간한도 }));
    if (크레딧씀) {
      const 크레딧검사 = args => 원격명령(클로드명령({ 작업ID: 검사작업ID, 앞길: 검사앞길, args, 한도초: 옵션.시간한도 + 60, 크레딧: true, 모델: 옵션.model }));
      const 계획 = 무료크레딧.크레딧계획(옵션, env);
      const 후보들 = [...계획.임박, ...계획.나머지];
      const 프로모있음 = 후보들.some(k => k.프로모소진);
      const 일반있음 = 후보들.some(k => !k.프로모소진);
      // 프로모 후보만 있을 때는 중복 --max-budget-usd가 합쳐진 실제 프로모 명령 길이만 본다(r2 GA5). 후보가 없어도 기본 크레딧 인자 꼴은 확인한다.
      if (일반있음 || !프로모있음) 크레딧검사(무료크레딧.크레딧인자(옵션));
      // 「프로모소진키」 실행은 --max-budget-usd <상한>이 붙는다 — 실제 키 목록에 쓸 프로모 후보가 있을 때만 가장 긴 꼴로 길이를 본다(GA9).
      if (프로모있음) 크레딧검사(무료크레딧.크레딧인자(옵션, { 프로모소진: true, 남은한도USD: 99999.99, 전달상한USD: 99999.99 }));
    }
  } catch (e) { 알림(e?.message || e); return 2; }
  // 계정 여유가 1개뿐인 회차(실행기가 SYNK_ORIGIN_REMOTE_ENABLED=0으로 띄움)는 원격을 쓰지 않는다(r2 P1-12) —
  // 슬롯이나 계정 임대를 잡기 전에 종료 2로 끝낸다(이 회차가 쥔 계정을 원격이 기다리는 교착 방지). 읽기만 하는 --점검은 그대로 둔다.
  if (String(env?.SYNK_ORIGIN_REMOTE_ENABLED ?? '').trim() === '0' && !옵션.점검 && 덧.원격허용강제 !== true) {
    알림('REMOTE_DISABLED_BY_HEADROOM · 이 회차는 빌릴 수 있는 구독 계정이 1개뿐이라 원격 워커를 쓰지 않는다(SYNK_ORIGIN_REMOTE_ENABLED=0) · 이 세션 안에서 직접 진행한다');
    return 2;
  }
  const 일꾼서버 = 덧.일꾼서버 || require('./일꾼서버.js');
  const 본ssh = 기본ssh(일꾼서버, { env });
  // 서버 자리는 운영에서 늘 /dev/shm/synk-claude-auth와 /opt/synk-worker/claude-*다. node --test 안에서 덧.테스트…를 줄 때만 시험 자리를 쓴다.
  // 8슬롯 자리(슬롯…)도 운영에서 늘 /opt/synk-worker/claude-slots-* · /dev/shm/synk-claude-slots-auth · /run/synk-claude-slots.ready다.
  const 자리 = { 인증루트: 인증뿌리, 잠금루트: 잠금뿌리, 작업루트: 작업뿌리, 미러루트: 미러뿌리, 노드캐시: 노드캐시뿌리,
    슬롯잠금루트: 슬롯잠금뿌리, 슬롯작업루트: 슬롯작업뿌리, 슬롯인증루트: 슬롯로그인뿌리, 슬롯준비표식 };
  try {
    if (process.env.NODE_TEST_CONTEXT) {
      for (const [열쇠, 덧열쇠, 확인] of [['인증루트', '테스트인증루트', 인증루트확인], ['잠금루트', '테스트잠금루트', 잠금루트확인], ['작업루트', '테스트작업루트', 작업루트확인],
        ['미러루트', '테스트미러루트', 미러루트확인], ['노드캐시', '테스트노드캐시', 노드캐시확인],
        ['슬롯잠금루트', '테스트슬롯잠금루트', 슬롯잠금루트확인], ['슬롯작업루트', '테스트슬롯작업루트', 슬롯작업루트확인], ['슬롯인증루트', '테스트슬롯인증루트', 슬롯로그인루트확인],
        ['슬롯준비표식', '테스트슬롯준비표식', 슬롯준비표식확인]]) if (덧[덧열쇠]) 자리[열쇠] = 확인(덧[덧열쇠]);
    }
  } catch (e) { 알림(e?.message || e); return 2; }
  const 도구 = { 일꾼서버, 오푸스, 자리, home: 덧.home || os.homedir(), 열쇠있음: 덧.열쇠있음 || 기본열쇠있음, 잠금대기초: 덧.잠금대기초 ?? (옵션.로컬대체 ? 로컬대체잠금대기초 : 잠금대기초), // 지시문 전송 전 대기 예산(계정 · 슬롯 · 임대가 함께 쓴다)
    인증옵션: { acquireAuthLock: 덧.acquireAuthLock, 사용량으로갱신: 덧.사용량으로갱신, now: 덧.now,
      원격갱신허용: 덧.원격갱신허용 === true },
    전송후임대대기초: 덧.전송후임대대기초 ?? 잠금대기초, // 지시문을 보낸 뒤에는 로컬로 넘어갈 수 없으니 --로컬대체나 덧.잠금대기초(auto의 30초)의 짧은 예산을 쓰지 않는다(GB1)
    임대간격ms: 덧.임대간격ms || 3000, 비정상대기ms: 덧.비정상대기ms || 150000, fetch: 덧.fetch || null,
    ssh: { ssh실행: 덧.ssh실행 || 본ssh.ssh실행, ssh스폰: 덧.ssh스폰 || 본ssh.ssh스폰 } };
  if (옵션.점검) return 점검하기(env, 옵션, 도구);
  const 폴더 = path.resolve(옵션.작업폴더 || process.cwd());
  const 처음저장소 = 저장소자리(폴더); // 지시문을 읽거나 서버를 부르기 전의 HEAD — 이 PC에서 대신 돌 때도 이것과 같아야 한다
  if (!처음저장소) { 알림(`작업 폴더가 커밋이 있는 git 저장소가 아니다: ${폴더}`); return 2; }
  let 원래;
  try { 원래 = 덧.원래글 != null ? 덧.원래글 : fs.readFileSync(옵션.지시문 || 0, 'utf8').replace(/^﻿/, ''); } catch (e) { 알림(`지시문을 읽지 못했다(${e?.code || e?.message})`); return 2; }
  if (!원래.trim()) { 알림('지시문이 비었다'); return 2; }
  // 현장 기억 카드는 이 PC 진입점에서 단 한 번 붙여 서버로 보낸다(서버 안에서는 다시 붙이지 않는다). 오푸스워커가 위임하며 이미 붙였으면
  // SYNK_WORKER_MEMORY_INJECTED=1이 와서 건너뛴다. 어떤 실패도 원본 그대로 간다(Fail-Open · 180ms 상한).
  const 기억 = await 워커기억주입.prepareWorkerPrompt({ prompt: 원래, command: 'remote-opus-worker', files: 옵션.동기화경로 || [], env,
    disable: 옵션.기억안함, force: Boolean(덧.기억주입강제), ...(덧.기억주입덧 || {}) });
  if (기억.injected) { 원래 = 기억.prompt; 알림(`현장 기억 카드 ${기억.cardIds.length}장 주입 (${기억.elapsedMs}ms · ${기억.cardIds.join(', ')})`); }
  if (env && env.SYNK_WORKER_MEMORY_INJECTED != null) { env = { ...env }; delete env.SYNK_WORKER_MEMORY_INJECTED; }
  const 흐름 = { 지시문시도: false, 기준머리: 처음저장소.머리, 기준지문: 처음저장소.지문 };
  // 직접 원격오푸스워커를 호출한 실행도 원격 성공 · 실패를 PC 공용 장부에 1줄 남긴다(오푸스워커 위임은 장부생략: true · 폴백 시는 오푸스워커가
  // requestedMode remote-direct · local/fallback 한 줄로 기록). 시험 맥락(NODE_TEST_CONTEXT · SYNK_CLAUDE_BIN · 시험 실행기 안 · 가짜 ssh실행/실행로컬을
  // 장부파일 없이 넣은 호출)은 장부를 쓰지 않는다 — 장부를 시험하려면 덧.장부강제: true와 함께 덧.장부파일을 준다(CB4).
  const 가드끔 = 라우팅장부.가드꺼짐(env);
  const 시험맥락 = !덧.장부강제 && Boolean(env.NODE_TEST_CONTEXT || env.SYNK_CLAUDE_BIN || process.env.NODE_TEST_CONTEXT || (!덧.장부파일 && (덧.실행로컬 || 덧.ssh실행)));
  const 장부씀 = !덧.장부생략 && !시험맥락 && !가드끔;
  const runId = crypto.randomUUID();
  const 시작ms = Date.now();
  흐름.원지시 = 원래;
  let 대체상세 = null;
  let 로컬폴백됨 = false;
  let 종료코드 = 1;
  try {
    종료코드 = await 원격으로(env, 옵션, 원래, 흐름, 도구);
    return 종료코드;
  } catch (e) {
    대체상세 = 라우팅장부.대체원인(e);
    덧.원인기록?.(대체상세);
    const 까닭 = 짧게(e?.message || e, 400);
    if (흐름.지시문시도) { 알림(`🔴 지시문을 보낸 뒤 실패했다 · 이 PC에서 다시 돌리지 않는다 · ${까닭}`); 종료코드 = 1; return 1; }
    if (e?.로컬대체불가) { 알림(`🔴 이 PC의 상태 때문에 멈췄다 · 이 PC에서 대신 돌지도 않는다 · ${까닭}`); 종료코드 = 1; return 1; }
    if (!옵션.로컬대체) { 알림(`🔴 서버를 쓰지 못했다 · ${까닭}`); 종료코드 = 1; return 1; }
    // 잠금을 기다리다 시간이 다 된 사이 브랜치가 바뀌었을 수 있다 — 처음 HEAD가 아니면 이 PC에서도 돌지 않는다.
    if (지금헤드지문(폴더) !== 흐름.기준지문) { 알림(`🔴 서버를 쓰지 못했고, 그 사이 이 PC의 HEAD가 바뀌어 이 PC에서 대신 돌지도 않는다 · ${까닭}`); 종료코드 = 1; return 1; }
    알림(`서버를 쓰지 못해 이 PC에서 돈다 · ${까닭}`);
    로컬폴백됨 = true;
    // 이 진입점이 주입 판단을 이미 한 번 했다(붙임 · 카드 0건 · 타임아웃 · 오류 · 이미 주입 · 끄기 불문). 이 PC 오푸스워커가 같은 지시문에
    // 다시 시도하고 180ms를 또 기다리지 않게 표식은 언제나 싣는다(GA1 · A1). 카드가 실렸든 아니든 --지시문 원본 파일은 다시 읽지 않는다 —
    // 처음 읽은 스냅샷(원본 또는 카드 주입본)을 임시 파일로 넘겨, 서버를 기다리는 사이 p.md가 바뀌어도 처음 글 그대로 돈다(r2 GA1).
    const 폴백env = { ...env, SYNK_WORKER_MEMORY_INJECTED: '1' };
    const 폴백인자 = 지시문인자빼기(로컬인자(argv));
    return (덧.로컬실행 || 로컬실행)(폴백인자, 폴백env, { 원래글: 원래, 지시문파일: null, ...(덧.로컬실행 ? {} : { 오푸스, 요청모드덧: 'remote-direct', 시작ms덧: 시작ms, 대체상세 }) });
  } finally {
    if (장부씀 && !로컬폴백됨) {
      // 지시문이 서버에 한 번도 나가지 않은 실패(열쇠 없음 · 서버 꺼짐 · 준비 실패 · 이 PC 상태)는 원격 실행도 로컬 실행도 아니다(r2 GA12).
      // resolvedTarget: 'aborted'로 남겨 아침점검의 실제 remote/local 실행 수와 원격 비율을 왜곡하지 않는다.
      const 원격감 = 흐름.지시문시도;
      try {
        라우팅장부.장부기록(덧.장부파일 || 라우팅장부.기본장부파일경로(env), {
          ts: new Date().toISOString(), runId, requestedMode: 'remote-direct',
          resolvedTarget: 원격감 ? 'remote' : 'aborted', reasonCode: 원격감 ? 'remote-direct' : 'remote-precheck-failed',
          ...(대체상세 && !원격감 ? { fallbackDetail: 대체상세 } : {}),
          exitCode: 종료코드, durationMs: Date.now() - 시작ms, model: 옵션.model,
          ...(() => {
            let 출처 = null;
            try { 출처 = 라우팅장부.출처태그({ 작업폴더: 옵션.작업폴더 || process.cwd(), env }); } catch { 출처 = null; }
            return 출처 ? { source: 출처 } : {};
          })(),
        });
      } catch { /* 장부 쓰기 실패는 워커 종료 코드를 바꾸지 않는다 */ }
    }
    // 예약 실행기(origin-build 지휘관 회차)가 넘긴 보고 자리에 원격 결과 한 줄 — 시험 맥락이어도 그 자리를 준 때만 쓴다.
    if (!로컬폴백됨) {
      예약보고쓰기(env, { ts: new Date().toISOString(), exitCode: 종료코드, dispatched: Boolean(흐름.지시문시도),
        checkpoint: 흐름.중간?.자리 || null, checkpointFiles: 흐름.중간?.자리 ? 흐름.중간.개수 : 0 });
    }
  }
}

module.exports = { 실행, 인자읽기, 전달경계, 지시문인자빼기, 인증확인비동기, 대소문자쌍, 실제이름있음, 로컬인증확인, 로컬인자, 비밀경로, 받을경로검사, 부모걸림, 저장소자리, 로컬스냅샷, 충돌찾기, 묶음검사, 보존하기, 반영하기,
  로그인읽기, 로그인역동기화, 로컬토큰사전갱신, 로컬토큰재발급, 만료순보조, 원격명령, 공개주소, 클로드명령, 준비명령, 회수글,
  로컬실행, 이어하기지시문, 비울환경, 고정일치, 원자고정저장, 고정표만들기, 원자교체, 보관자리, 커밋묶음, 원격ssh인자, 인증뿌리,
  // 중간 회수(12-12)
  중간회수명령, 중간회수한번, 중간회수간격ms, 중간저장뿌리, 오래된중간치우기, 예약보고쓰기, 중간칸,
  잠금명령, 멈추기명령, 로그인쓰기명령, 크레딧키쓰기명령, 크레딧키쓰기조각, 로그인회수명령, 로그인폐기명령, 정리명령, 작업본명령, 원격차단오류, 조직같음, 인증루트확인,
  잠금뿌리, 잠금루트확인, 잠금확인줄, 지금헤드지문, 멈추기함수, 작업뿌리, 미러뿌리, 노드캐시뿌리, 실행사용자, 원격사용자, 회수명령, 동기화명령, 변경쓰기명령, 점검글,
  // 8슬롯 · 계정 임대
  잠금대기초, 로컬대체잠금대기초, 최대슬롯수, 슬롯범위읽기, 범위슬롯들, 슬롯범위정하기, 실시간기본범위, 실시간기본순서, 자기교착확인, 빈계정기다리기, 임대기다리기, 시간한도정하기, 슬롯잠금뿌리, 슬롯작업뿌리, 슬롯로그인뿌리, 슬롯준비표식, 슬롯사용자이름, 슬롯자리만들기, 멀티슬롯잠금명령, 멈추기함수만들기, 내려가기만들기, 버린작업치우기,
  비정상정리확인명령, 계정열쇠, 계정임대잡기, 계정임대풀기, 임대비정상표시, 임대유효확인, 임대슬롯기록, 임대심장, 임대목록, 임대DB자리, 프로세스살아있나, 고정DB파일,
  남은사용가능계정있나, 이력지우기, 프로세스시작시각조회, 내프로세스시작시각, 슬롯동기화명령, 시작시각ms, 버린작업치우기만들기, 작업참조, 임대행낡음, 슬롯최소여유KB,
  // Go 원격 고속 엔진 배선
  지금상태들일괄, SSH인자분석, 병렬슬롯프로브, 기본ssh, 비정상정리기다리기실행, 기본Go해시최소파일수, 기본Go해시최소바이트 };

if (require.main === module) {
  실행(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => {
    알림(e?.message || e);
    process.exitCode = 2;
  });
}
