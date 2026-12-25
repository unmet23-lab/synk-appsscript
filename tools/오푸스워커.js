#!/usr/bin/env node
'use strict';
/**
 * 오푸스 워커 실행기 — `claude -p`를 Claude 구독 계정 여러 개로 돌린다. 한 계정이 한도면 기다리지 않고 곧바로 다음 계정으로 넘어간다.
 *
 *   node tools/오푸스워커.js [--model <모델>] [--지시문 <파일>] [--작업폴더 <경로>] [--100포함] [--로컬 | --원격]
 *                            [--크레딧(--크레딧만) | --구독만(--크레딧안씀)] [--크레딧임박일 <0..31>]
 *                            [--로컬사유 <코드>] [--동기화경로 <경로[,경로...]>]... [--기억안함] [-- <claude에 그대로 넘길 인자...>]
 *   --기억안함: 지시문 앞에 현장 기억 카드(tools/lib/워커기억주입.js · 180ms 상한)를 붙이지 않는다.
 *
 * 무료 API 크레딧 3단계(2026-12-06 · tools/lib/오푸스워커크레딧.js)
 * - 1단계: 결제 수단 없음이 확인된 무료 키(~/SYNK_보안/클로드_키목록.json 「키」 · 결제수단없음확인 40일 · 키지문 일치)를
 *   일수 제한 없이 모두(만료 · 갱신이 이른 차례) 구독보다 먼저 쓴다. --크레딧임박일 · SYNK_OPUS_CREDIT_EXPIRY_DAYS를 명시하면 그 일수 이하인 키로 좁힌다.
 *   이 단계에서 끝나면 구독 계정 검사(auth status)를 아예 하지 않는다.
 * - 2단계: 아래의 구독 계정 고정 · 순환 흐름 그대로. 3단계: 구독 계정이 모두 막히면 나머지 무료 키로 이어서 끝낸다.
 *   3단계는 구독 쪽 걸림이 모두 한도 · 종량제 · 인증 · 로그인일 때만 연다 — 구독 계정이 없거나 확인실패 · 권한이 섞이면 종료 1로 끝낸다.
 *   크레딧 실행은 --setting-sources user(프로젝트 .claude 설정 · 에이전트를 읽지 않는다)로 돌고, CLAUDE_CODE_SUBAGENT_MODEL(_FORCE=1)을 본 모델로,
 *   CLAUDE_CODE_SUBPROCESS_ENV_SCRUB은 두지 않는다(Claude Code 2.1.336에서 auto 권한을 낮추고 Linux는 bubblewrap을 요구한다). --fallback-model · --agents · --agent가 있으면 크레딧을 쓰지 않는다(--크레딧이면 종료 2).
 *   구독 후보 목록이 불완전하거나(후보사유) 구독 실패가 일시적 429 속도 제한이면 3단계로 넘어가지 않는다(종료 1).
 *   3단계 직전, 키마다 1토큰 사전 확인 직전 · 응답 뒤, 지시문을 보내기 직전에 키 목록을 다시 읽어, 그 사이 빠지거나 바뀐 키는 쓰지 않는다.
 *   3단계 직전에 키 목록을 다시 읽지 못하면(깨진 JSON 등) 모두 막힘(종료 3)이 아니라 확인실패(종료 1)로 끝낸다.
 * - 모드: --크레딧(only · 구독을 보지 않는다) · --구독만(off) · SYNK_OPUS_NO_CREDIT=1(off) · SYNK_OPUS_CREDIT_MODE=auto|only|fallback|off.
 *   --크레딧은 --구독만 · --resume · claude-fable-* 모델과 함께 쓰면 종료 2이고, auto에서도 Fable · --resume은 크레딧을 쓰지 않는다.
 * - 크레딧 실행은 구독 로그인이 없는 격리 설정 폴더(SYNK_OPUS_CREDIT_CONFIG_DIR, 기본 ~/.claude-synk-credit-v2 · .credentials.json이 있으면 거부)에
 *   ANTHROPIC_API_KEY만 넘긴다. 1토큰 Haiku 사전 확인 뒤 initialize의 apiKeySource ANTHROPIC_API_KEY · firstParty · auto를 확인하고,
 *   크레딧 부족은 소진 · 401은 키오류 표시 뒤 다음 후보로, 429는 표시 없이 다음 후보로 넘긴다. 비용(total_cost_usd)은 클로드_사용기록.jsonl에 남기고
 *   고정 계정은 건드리지 않는다. 「한도키」(카드가 붙은 조직)는 어떤 경우에도 쓰지 않는다.
 *
 * 서버 우선 라우팅(기본 auto)
 * - 고르는 차례: --로컬 > --원격 > SYNK_OPUS_LOCAL=1(로컬) > SYNK_OPUS_REMOTE(0 · false · off는 로컬, 1 · true · on은 원격, 그 밖은 auto).
 *   --로컬과 --원격을 함께 주면 종료 2.
 * - auto: 일꾼 서버(synk-worker-1)가 이미 켜져 있을 때만 tools/원격오푸스워커.js --로컬대체로 보낸다(꺼진 서버는 깨우지 않는다).
 *   --resume · SYNK_일꾼=끔 · 일꾼 열쇠 없음 · git 저장소 아님 · 다른 origin · 원격 명령 길이 초과 · 미커밋 변경 100 MiB(개별 10 MiB) 초과 ·
 *   서버 꺼짐이나 확인 실패(25초)면 이 PC에서 돈다. 지시문을 보내기 전 서버 장애나 잠금 30초(SYNK_LOAD_GUARD=off면 5초) 초과만 원격 쪽 --로컬대체가 이 PC로 넘기고,
 *   지시문을 보낸 뒤 실패 · 원격 차단 · 모든 계정 한도는 그 종료 코드를 그대로 낸다(이 PC에서 다시 돌리지 않는다).
 *   node --test 안이나 SYNK_CLAUDE_BIN이 있으면 auto는 곧바로 이 PC에서 돈다.
 * - --원격(SYNK_OPUS_REMOTE=1): 서버를 켜서라도 원격으로만 돈다(이 PC로 대신 돌지 않는다).
 * - 원격오푸스워커가 이 PC로 대신 돌 때는 SYNK_OPUS_LOCAL=1을 붙여 다시 원격으로 돌지 않는다(사유는 CLI 플래그 --로컬사유 fallback).
 *
 * 축 2(설계 docs/설계_PC부하분산_3축_무중단_20261209.md 3-2-1 · 3-2-2) — 모두 SYNK_LOAD_GUARD=off로 도입 전 동작으로 돌아간다.
 * - 10 MiB 정합: 경로마다 git 상태(XY)를 모두 모은 뒤, 순수 비추적(`??` 하나)이고 미디어 · 아카이브 · 모델 확장자나 docs/마케팅/ 아래이며
 *   지시문에 경로 · 파일 이름이 나오지 않는 10 MiB 초과 파일만 auto 판정에서 건너뛴다(원격 쪽이 그 경로를 제외 · 충돌 보호). 나머지는 그대로 로컬 전환.
 * - --동기화경로 <경로>(여러 번 · 쉼표, 저장소 뿌리 기준 상대 경로, 절대 경로 · ..은 종료 2): 그 밖의 미커밋은 용량 판정과 원격 전송에서 빼고 제외 목록(충돌 보호)에 남긴다.
 * - --로컬사유 <scheduler|secrets|windows-only|media-bake|resume|fallback|env-local|auto-precheck|test>(목록 밖은 종료 2 · 환경변수로는 받지 않는다).
 *   사유 없는 --로컬은 막지 않고 stderr 안내 1줄 + unspecified_local로 적는다.
 * - 라우팅 장부: 실행마다 runId · requestedMode · resolvedTarget · reasonCode · exitCode · durationMs · model 한 줄을 끝날 때 .tmp/opus-routing.jsonl에
 *   적는다(5 MiB 로테이션 · 쓰기 실패 무시). node --test · SYNK_CLAUDE_BIN 시험 맥락은 경고 · 장부를 모두 생략한다.
 *
 * 규칙
 * - 지시문은 기본 stdin, --지시문 파일이 있으면 그 파일. 기본 모델 claude-opus-5-6, 언제나 --permission-mode auto.
 * - 후보는 tools/lib/클로드구독계정.js의 클로드구독계정조회()로 모은다. 구독이 끝난 것을 안 지 하루가 안 된 계정은 부르지 않고, 하루가 지나면
 *   한 번 불러 본다(다시 구독했으면 그대로 쓰고, 아니면 불러 본 때를 남겨 또 하루를 쉰다 · 12-25). --resume은 세션을 찾아야 하므로 끝난 계정도 본다. 후보마다 정리된 환경과 실행과 같은 폴더(--작업폴더, 없으면 지금 폴더)에서
 *   `claude auth status`를 보고 loggedIn · authMethod claude.ai · apiProvider firstParty인 후보만 남긴다(실행이나 읽기에 실패하면 확인실패).
 *   중복은 email과 조직을 둘 다 알 때만 뺀다(email|id:orgId, orgId가 없으면 email|name:orgName). 조직을 모르면 같은 email이라도 둘 다 둔다.
 * - 보드(board.json)는 순서를 정하는 데만 쓴다. 보드줄찾기()로 지금 로그인한 email의 줄을 읽어, 보드에 주간(live.weekly)이나
 *   5시간(live.session)이 100% 이상(초기화 전)으로 적힌 후보는 뒤 묶음으로 민다. 묶음 안에서는 보드 주간 사용률 오름차순(모르면 50)이다.
 *   보드 숫자는 낡을 수 있어 아무 후보도 빼지 않는다. 차례 줄의 숫자는 「보드 40%」처럼 보드 값임을 밝힌다.
 * - 계정마다 `claude -p --output-format stream-json --input-format stream-json --verbose`를 띄우고, 지시문을 보내기 전(0토큰)에 차례로 본다.
 *   1) initialize: 응답 실패나 account 없음은 확인실패. apiProvider가 firstParty가 아니거나 apiKeySource가 있고 none이 아니면 인증.
 *      subscriptionType이 비어 있지 않은 문자열이 아니거나 email이 없으면 확인실패. email이 처음 auth status와 다르거나 양쪽에 조직 이름이
 *      있는데 서로 다르면 인증. current_permission_mode가 있고 auto가 아니면 권한.
 *   2) get_usage: rate_limits_available이 참이 아니면 확인실패. extra_usage.is_enabled나 spend.enabled가 true면 종량제.
 *      extra_usage.is_enabled가 false로 오지 않았으면(없음 · null) 확인실패. 다만 조회가 거절돼 rate_limits가 통째로 비었고 그 계정의
 *      크레딧이 꺼진 것을 일주일 안에 확인했으면 통과한다(12-25). 5시간이나 주간 창이 100% 이상(초기화 전)이면 한도.
 *   3) auth status 다시 보기: 같은 환경 · 같은 폴더에서 한 번 더 본다. 실행이나 읽기 실패는 확인실패, 구독 로그인이 아니거나
 *      email · orgId · orgName이 처음과 다르면 인증. 기다리는 동안에도 실행 자식의 종량제 이벤트와 종료를 처리한다.
 *   어긋나면 지시문 없이 자식을 끄고 다음 계정으로 간다. 지시문 뒤 안전망: system/init의 apiKeySource가 none이 아니면 인증,
 *   permissionMode가 있고 auto가 아니면 권한으로 끊고, 실행 중 rate_limit_event가 isUsingOverage면 종량제로 곧바로 끊는다.
 *   Claude Code 2.1.323 실측: 프로젝트 설정의 env.ANTHROPIC_API_KEY는 auth status에는 구독으로 보이지만 initialize의 account.apiKeySource에
 *   드러나 지시문 전에 막히고, apiKeyHelper는 auth status의 authMethod가 api_key_helper라 실행 자식을 띄우기 전에 막힌다.
 *   지시문 뒤 system/init 확인은 그 밖의 예기치 않은 경우를 위한 방어막이다.
 * - --100포함은 get_usage의 5시간 · 주간 소진만 넘긴다. 종량제 확인과 다른 확인은 넘기지 못한다.
 * - CLAUDE_CONFIG_DIR은 그 계정 폴더(기본은 지움), API 키 · 외부 엔드포인트 · Bedrock/Vertex/Foundry · OAuth 환경 토큰 · 모델 덮어쓰기 ·
 *   중첩 세션 환경변수는 반드시 지운다(구독으로만 돈다).
 * - `--` 뒤 인자에 권한 모드 · 입출력 형식 · 모델 · -p · --settings · --setting-sources · MCP 설정 같은 고정 인자를 덮는 플래그나
 *   --continue/-c/--fork-session/--session-id가 있으면 claude를 한 번도 부르지 않고 거부한다(종료 2).
 *   --resume/-r <id>는 그 세션 파일(<설정 폴더>/projects 아래 <id>.jsonl)을 가진 계정 하나로만 돌린다(못 찾거나 여러 폴더에 있거나
 *   그 계정이 처음 auth status에서 걸리면 종료 2). 그 계정도 보드 숫자와 상관없이 위의 실시간 점검을 거친다.
 *   여러 폴더에 있으면 CLAUDE_CONFIG_DIR과 SYNK_CLAUDE_NO_ROTATE=1로 폴더를 정해 부른다.
 * - 진행(assistant 글 · 도구 이름)은 stderr에 짧게, 마지막 result 글은 stdout에 낸다.
 * - result가 is_error이거나 종료 코드가 0이 아닐 때 글이 한도나 로그인 문제면 다음 계정으로 넘어간다.
 *   도구 호출이 한 번이라도 있었으면 다음 계정에는 이어하기 머리말과 앞 워커의 마지막 assistant 글(4000자 이내)을 붙인다.
 * - 종료 코드(반복 뒤 한 곳에서 가른다): 성공 0. 한도 아닌 실행 실패는 자식 코드(없으면 1)이고 다음 계정으로 넘기지 않는다.
 *   성공 없이 확인실패나 권한으로 건너뛴 계정이 하나라도 있으면(한도와 섞여도) 1. 걸린 계정이 모두 한도 · 종량제 · 인증(로그인)이면 3
 *   (처음 auth status에서 모두 걸려 돌릴 계정이 없는 경우 포함). 인자 오류 · 세션 문제는 2.
 * - 고정 계정 유지: 지시문을 실제로 보낸 계정을 고정 파일에 적어 두고, 다음 실행부터는 보드 순서와 상관없이 그 계정을 맨 앞에 세운다
 *   (남은 한도가 가장 높은 계정 하나를 다 닳을 때까지 쓴다). 고정 계정도 실시간 점검을 거치며, 한도 · 종량제 · 인증 · 로그인으로
 *   확실히 막히면 고정을 비우고 곧바로 다음 후보(남은 한도 높은 순)로 넘어가 그 계정을 새로 고정한다. 확인실패 · 권한 · 한도 아닌
 *   실행 오류는 고정을 건드리지 않으며, 그때 대신 돈 계정은 이번 실행만 맡고 고정을 덮어쓰지 않는다. 고정 파일은 SYNK_OPUS_WORKER_STATE, 없으면 <구독 폴더>/opus-worker-active.sqlite
 *   (구독 폴더를 모르면 ~/.claude/opus-worker-active.sqlite)이고, 별칭 · 폴더 경로 · 계정 지문(sha256)만 적는다(전체 이메일 없음).
 *   SYNK_OPUS_WORKER_STATE가 예전 JSON 파일이면 원본은 그대로 두고 옆의 <그 파일>.sqlite에 옮겨 쓴다.
 *   --resume · --100포함 · SYNK_CLAUDE_NO_ROTATE=1 실행은 고정 표(pin)를 읽지도 쓰지도 지우지도 않는다(임대 표는 쓴다).
 * - 계정 임대(Wave 2C): 고정 파일과 같은 DB의 account_leases(tools/lib/계정임대.cjs · 원격오푸스워커와 공용)에 계정을 빌려 쓴다.
 *   고정(pin)과 임대(lease)는 따로다 — --resume · --100포함 · SYNK_CLAUDE_NO_ROTATE=1은 고정만 건너뛰고 임대는 반드시 쓴다(P1-5 · r2 P1-4).
 *   NO_ROTATE 실행은 공용 자리(SYNK_OPUS_WORKER_STATE · 구독 폴더)가 있을 때 같은 장부에 건다. 임대를 쓰지 않는 것은
 *   SYNK_OPUS_NO_LEASE=1(시험) · 공용 자리가 없는 NO_ROTATE 실행 · 구독 폴더 없는 시험뿐이다.
 *   종료 신호 때 자식이 끝났는지 확인하지 못하면 임대를 놓지 않고 UNCONFIRMED_CHILD_EXIT 격리를 남긴다(r2 P1-5).
 *   다른 로컬 회차나 원격 빌드가 빌려 쓰는 계정은 건너뛰고(고정은 깨지 않는다) 다음 빈 계정을 빌린다. 빈 계정이 하나도 없으면
 *   다른 로컬 회차만 쥔 계정 가운데 보드 주간 사용률을 알고 SYNK_OPUS_SHARE_UNDER(기본 70%) 이하이며 임대 수가 SYNK_OPUS_SHARE_MAX(기본 3 · 1이면 단독) 미만인
 *   계정에 사용률 낮은 차례로 끼어들어 같이 쓴다(2026-12-09). 원격이 쥔 계정 · 격리 · 원격정리대기 계정에는 끼어들지 않는다. 그래도 없으면
 *   SYNK_OPUS_LEASE_WAIT_SEC(기본 300초, 시험 안 0초) 동안 15초마다 다시 보고, 그래도 없으면 종료 1로 끝낸다.
 *   로컬 임대의 slot은 NULL, job_id는 local-<ts>-<rand>다. 시도가 끝나면(finally) · 종료 신호 · 프로세스 끝에서 반납한다.
 *   임대 장부를 열거나 쓰지 못하면 임대 없이 돌지 않고 그 계정을 쓰지 않은 채 종료 1로 멈춘다(fail-closed).
 *   자식 claude에는 SYNK_OPUS_PARENT_LEASE_KEY · SYNK_OPUS_PARENT_LEASE_ID(쥔 임대)를 넘긴다 — 그 안에서 부른 원격 워커가
 *   남은 임대가 오직 이 부모뿐인 자기 교착이면 기다리지 않고 곧바로 끝낸다(SELF_PARENT_LEASE_DEADLOCK · P1-18).
 *   SIGINT · SIGTERM을 받으면 실행 중인 자식 claude(트리)를 먼저 끄고 끝난 것을 확인한(최대 3초 + 강제 종료 2초) 뒤 임대를 반납한다.
 * - stderr의 계정 표시는 별칭(이메일 @ 앞이나 폴더 이름)만 쓴다.
 * - claude 실행 파일은 desktop/src/ai-subscriptions.cjs의 candidatePaths · commandFor로 찾는다(Windows npm 설치의 claude.cmd 포함).
 * - 시험용: SYNK_CLAUDE_BIN(claude 실행 파일, .js면 node로, .cmd/.bat면 cmd.exe로 띄운다), SYNK_CLAUDE_SUBS_DIR(구독 폴더),
 *   SYNK_OPUS_WORKER_STATE(고정 파일). node --test 안에서는 SYNK_CLAUDE_SUBS_DIR이 없으면 고정 파일을 쓰지 않는다.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('node:crypto');
const 계정임대 = require('./lib/계정임대.cjs');
const 인증보호 = require('../desktop/src/claude-auth-lock.cjs');
const { spawn, spawnSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const { 클로드구독계정조회, 보드줄찾기, 기본구독폴더, 끝남확인적기 } = require('./lib/클로드구독계정.js');
const 무료크레딧 = require('./lib/오푸스워커크레딧.js');
const 라우팅장부 = require('./lib/오푸스라우팅장부.js');
const 워커기억주입 = require('./lib/워커기억주입.js');
const { 가드꺼짐 } = 라우팅장부;

const 한도문구 = /(?:^Claude quota — |hit your (?:[\w-]+ )?limit|usage limit|rate[_ ]?limit|quota.*(?:exceeded|exhausted)|out of (?:usage|extra usage)|limit reached|429.*(?:quota|rate)|Claude.*한도|reached your .*limit|weekly limit|5-hour limit|Fable limit)/im;
// 서비스 쪽 일시 제한은 계정 한도가 아니다 — 다른 계정으로 돌려도 똑같이 막히므로 한도로 세지 않는다.
const 서비스제한문구 = /(?:not your usage limit|temporarily limiting requests)/i;
// 「OAuth authentication is currently not allowed for this organization」은 구독이 끝났거나 조직이 그 로그인을 막은 계정의 문장이다. 그 계정만의 일이라 다음 계정으로 넘긴다(12-19).
const 로그인문구 = /(?:not logged in|failed to authenticate|\/login\b|login required|please run.*login|OAuth.*expired|OAuth authentication is (?:currently )?not allowed|invalid (?:oauth|access|refresh) token)/i;
// 같은 계정을 쓰는 다른 회차가 토큰을 갱신하면 서버가 앞 토큰을 곧바로 취소한다(revoked). 로그인이 풀린 것이 아니라 새 토큰으로 이어 가면 되는 때다(12-25).
const 인증만료 = /(?:http(?:\s+status)?|status|error|api\s+error)[^0-9\n]{0,16}401\b|\b401\s+(?:unauthorized|authentication_error)\b|authentication_error|(?:oauth|access)\s+token\s+(?:has\s+)?expired|token\s+(?:has\s+)?(?:expired|(?:been\s+)?revoked)|invalid\s+(?:oauth|access)\s+token|구독\s*토큰\s*만료|needs-login/i;
const 토큰만료인가 = r => (r.is_error || r.code !== 0 || r.막힘 === '인증')
  && 인증만료.test([r.결과, r.오류배열, r.남은글, r.막힘사유].filter(Boolean).join('\n'));
const 확정인증실패 = reason => reason === 'needs-login' || reason === '토큰 지문 불변' || /^재발급 상한/.test(reason);
const 로컬재발급상한 = 2;
const 이어하기머리말 = '앞 워커가 계정 한도로 중간에 멈췄다. 먼저 `git status`와 `git diff`로 이미 바뀐 것을 확인하고, 아래 원래 지시를 끝까지 이어서 완료하라. 이미 한 일을 되돌리거나 처음부터 다시 하지 마라.';
const 앞글최대 = 4000;

// 구독 로그인을 덮거나 API · 클라우드 청구로 새는 환경변수.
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

// `--` 뒤로 받지 않는 플래그 — 고정한 권한 모드 · 입출력 형식 · 모델 · 비대화 실행을 덮는다.
// --settings · --setting-sources는 설정 파일의 env(ANTHROPIC_API_KEY) · apiKeyHelper로 구독 확인 뒤 API 과금으로 바꾸거나
// disableAutoMode로 auto 권한 모드를 끌 수 있어 막는다. MCP 설정 플래그도 같이 막는다.
const 막은플래그 = ['--permission-mode', '--dangerously-skip-permissions', '--allow-dangerously-skip-permissions', '--output-format', '--input-format', '--model', '--bare', '-p', '--print', '--verbose',
  '--settings', '--setting-sources', '--mcp-config', '--strict-mcp-config'];
// 순환 실행기와 맞지 않는 세션 플래그 — 어느 계정 폴더의 「마지막 세션」인지 정할 수 없거나(--continue),
// 고정 ID로 여러 계정 폴더에 같은 세션 파일을 남긴다(--session-id).
const 막은세션플래그 = ['--continue', '-c', '--fork-session', '--session-id'];
const { 제어대기ms } = 무료크레딧;
const 인증대기ms = 제어대기ms;

class 인자오류 extends Error { constructor(m) { super(m); this.종료 = 2; } }

const 플래그맞음 = (a, f) => a === f || a.startsWith(`${f}=`);

/** `--` 뒤 인자 검사 — 막은 플래그는 거부하고, --resume/-r 세션 ID를 돌려준다(없으면 null). */
function 넘길인자검사(넘길) {
  let 세션 = null;
  for (let i = 0; i < 넘길.length; i++) {
    const a = String(넘길[i]);
    const 막 = 막은플래그.find(f => 플래그맞음(a, f));
    if (막) throw new 인자오류(`-- 뒤에 ${막}을 넘길 수 없다(워커가 고정하는 인자다)`);
    const 세션막 = 막은세션플래그.find(f => 플래그맞음(a, f));
    if (세션막) throw new 인자오류(`-- 뒤에 ${세션막}을 넘길 수 없다(계정을 돌리는 워커와 맞지 않는다 · --resume <세션 ID>를 쓴다)`);
    const 재개 = ['--resume', '-r'].find(f => 플래그맞음(a, f));
    if (!재개) continue;
    let id = a.includes('=') ? a.slice(a.indexOf('=') + 1) : 넘길[i + 1];
    if (!a.includes('=')) i++;
    if (typeof id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) || id.includes('..')) throw new 인자오류(`${재개} 뒤에 세션 ID가 있어야 한다`);
    if (세션 && 세션 !== id) throw new 인자오류('--resume을 두 번 넘길 수 없다');
    세션 = id;
  }
  return 세션;
}

function 인자읽기(argv) {
  const 옵션 = { model: 'claude-opus-5-6', 지시문: null, 작업폴더: null, 넘길: [], 소진포함: false, 세션: null, 로컬: false, 원격: false, 크레딧: false, 구독만: false, 크레딧임박일: null, 로컬사유: null, 동기화경로: [], 기억안함: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { 옵션.넘길 = argv.slice(i + 1); break; }
    const 값 = () => { if (i + 1 >= argv.length) throw new 인자오류(`${a} 뒤에 값이 없다`); return argv[++i]; };
    if (a === '--model') 옵션.model = 값();
    else if (a === '--로컬사유') {
      const v = String(값()).trim();
      if (!라우팅장부.로컬사유목록.includes(v)) throw new 인자오류(`--로컬사유는 ${라우팅장부.로컬사유목록.join(' · ')} 가운데 하나여야 한다: ${v}`);
      옵션.로컬사유 = v;
    } else if (a === '--동기화경로') {
      try { 옵션.동기화경로.push(...라우팅장부.동기화경로풀기(값())); } catch (e) { throw e instanceof 인자오류 ? e : new 인자오류(e.message); }
    }
    else if (a === '--지시문') 옵션.지시문 = 값();
    else if (a === '--작업폴더') 옵션.작업폴더 = 값();
    else if (a === '--100포함') 옵션.소진포함 = true;
    else if (a === '--기억안함') 옵션.기억안함 = true;
    else if (a === '--로컬') 옵션.로컬 = true;
    else if (a === '--원격') 옵션.원격 = true;
    else if (a === '--크레딧' || a === '--크레딧만') 옵션.크레딧 = true;
    else if (a === '--구독만' || a === '--크레딧안씀') 옵션.구독만 = true;
    else if (a === '--크레딧임박일') { try { 옵션.크레딧임박일 = 무료크레딧.임박일값(값()); } catch (e) { throw e instanceof 인자오류 ? e : new 인자오류(e.message); } }
    else throw new 인자오류(`모르는 인자: ${a}`);
  }
  if (옵션.로컬 && 옵션.원격) throw new 인자오류('--로컬과 --원격은 함께 쓸 수 없다');
  옵션.세션 = 넘길인자검사(옵션.넘길);
  크레딧인자검사(옵션);
  return 옵션;
}

/** 크레딧 플래그끼리 · 다른 인자와 맞지 않는 조합 — 인자 오류(종료 2). */
function 크레딧인자검사(옵션) {
  if (옵션.크레딧 && 옵션.구독만) throw new 인자오류('--크레딧과 --구독만은 함께 쓸 수 없다');
  if (옵션.크레딧 && 옵션.세션) throw new 인자오류('--크레딧은 --resume과 함께 쓸 수 없다');
  if (옵션.크레딧 && 무료크레딧.페이블인가(옵션.model)) throw new 인자오류('Fable 모델은 API 크레딧으로 돌리지 않는다(--크레딧과 함께 쓸 수 없다)');
}

/** 어디서 돌지 — 'local' | 'remote' | 'auto'. --로컬 > --원격 > SYNK_OPUS_LOCAL=1 > SYNK_OPUS_REMOTE > auto. */
function 원격모드판정(옵션, env = process.env) {
  if (옵션?.로컬) return 'local';
  if (옵션?.원격) return 'remote';
  if (String(env.SYNK_OPUS_LOCAL || '').trim() === '1') return 'local';
  // 실행기가 계정 여유 부족으로 원격을 끈 회차(SYNK_ORIGIN_REMOTE_ENABLED=0)는 자동 라우팅도 이 PC에서 돈다(r2 P1-12).
  if (String(env.SYNK_ORIGIN_REMOTE_ENABLED ?? '').trim() === '0') return 'local';
  const 값 = String(env.SYNK_OPUS_REMOTE || '').trim().toLowerCase();
  if (['0', 'false', 'off'].includes(값)) return 'local';
  if (['1', 'true', 'on'].includes(값)) return 'remote';
  if (require('./lib/일꾼PC우선.cjs').PC우선(env)) return 'local';
  return 'auto';
}

/** 원격오푸스워커에 넘길 인자 — --로컬 · --원격 · --로컬사유는 뺀다(--동기화경로는 넘긴다). */
function 기본인자조립(옵션) {
  return ['--model', 옵션.model, ...(옵션.지시문 ? ['--지시문', 옵션.지시문] : []), ...(옵션.작업폴더 ? ['--작업폴더', 옵션.작업폴더] : []),
    ...(옵션.소진포함 ? ['--100포함'] : []), ...(옵션.기억안함 ? ['--기억안함'] : []), ...(옵션.크레딧 ? ['--크레딧'] : []), ...(옵션.구독만 ? ['--구독만'] : []),
    ...(옵션.크레딧임박일 != null ? ['--크레딧임박일', String(옵션.크레딧임박일)] : []),
    ...(옵션.동기화경로 || []).flatMap(p => ['--동기화경로', p]), ...(옵션.넘길.length ? ['--', ...옵션.넘길] : [])];
}

const 우리저장소꼴 = /^https:\/\/github\.com\/unmet23-lab\/synk-appsscript(?:\.git)?\/?$/i;

/** origin이 일꾼 서버가 미러로 받는 우리 저장소인가 — https · git@ · ssh:// 꼴을 로그인 정보 없는 https로 바꿔 견준다. */
function 우리저장소인가(url) {
  const s = String(url || '').trim();
  const ssh = /^(?:ssh:\/\/)?git@([A-Za-z0-9.-]+)[:/]([A-Za-z0-9._/-]+)$/.exec(s);
  const web = /^https:\/\/(?:[^@/]*@)?([A-Za-z0-9.-]+\/[A-Za-z0-9._/-]+)$/i.exec(s);
  const 주소 = ssh ? `https://${ssh[1]}/${ssh[2]}` : web ? `https://${web[1]}` : null;
  return Boolean(주소 && 우리저장소꼴.test(주소));
}

/** GIT_DIR 같은 바깥 git 환경변수를 지운 환경 — 작업 폴더의 저장소를 본다. */
function 깨끗한git환경(base = process.env) {
  const env = { ...base };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete env[k];
  return env;
}

function origin주소(뿌리) {
  const r = spawnSync('git', ['-C', 뿌리, 'remote', 'get-url', 'origin'], { env: 깨끗한git환경(), encoding: 'utf8', timeout: 30000, windowsHide: true });
  return r.error || r.status !== 0 ? null : String(r.stdout || '').trim();
}

const MiB = 1024 * 1024;
const 미커밋막은폴더 = new Set(['.git', 'node_modules', '.tmp']);

// 10 MiB를 넘어도 원격 라우팅을 막지 않는 순수 비추적 산출물 — 원격오푸스워커 로컬스냅샷이 그 경로를 「10 MiB 초과」로 제외 · 충돌 보호한다(3-2-1).
const 큰파일예외확장자 = new Set(['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.wav', '.mp3', '.m4a', '.flac', '.png', '.jpg', '.jpeg', '.webp',
  '.psd', '.aep', '.prproj', '.blend', '.zip', '.tar', '.gz', '.safetensors', '.pt', '.onnx']);

/**
 * 지시문 본문에 경로나 파일 이름이 직접 나오는가 — NFC · 소문자로 견준다.
 * 파일 이름이 3자 미만이면 독립 낱말(앞뒤가 글 끝이거나 영숫자 · 한글 · _ · -가 아닌 구분자)일 때만 언급으로 본다(GA19) — 「ab 라벨」은 잡고 「lab 정리」는 안 잡는다.
 */
function 지시문언급(원래글, p) {
  const 글 = String(원래글 || '').normalize('NFC').toLowerCase();
  if (!글) return false;
  const 경로 = String(p).normalize('NFC').toLowerCase();
  const 이름 = path.posix.basename(경로);
  if (글.includes(경로)) return true;
  if (!이름) return false;
  if (이름.length >= 3) return 글.includes(이름);
  const 낱말글자 = /[\p{L}\p{N}_-]/u;
  for (let i = 글.indexOf(이름); i !== -1; i = 글.indexOf(이름, i + 1)) {
    const 앞 = i > 0 ? 글[i - 1] : '';
    const 뒤 = 글[i + 이름.length] || '';
    if ((!앞 || !낱말글자.test(앞)) && (!뒤 || !낱말글자.test(뒤))) return true;
  }
  return false;
}

/** 10 MiB를 넘는 경로를 원격 라우팅 판정에서 건너뛸 수 있는가 — 순수 `??` 하나 · 미디어/마케팅 산출물 · 지시문 미언급을 모두 채울 때만. */
function 큰파일건너뛸까(p, 표, 원래글) {
  if (!(표.length === 1 && 표[0] === '??')) return false;
  const 소 = String(p).normalize('NFC').toLowerCase();
  if (!(소.startsWith('docs/마케팅/') || 큰파일예외확장자.has(path.posix.extname(소)))) return false;
  return !지시문언급(원래글, p);
}

/**
 * 미커밋 변경이 원격으로 보낼 수 있는 양(파일 10 MiB 이하 합 100 MiB)을 넘는지 stat만으로 빨리 본다 — { 초과, 까닭 }.
 * 원격오푸스워커가 보내지 않는 경로(막은 폴더 · 비밀 이름 · 안의 저장소 · 일반 파일 아님 · --동기화경로 밖)는 세지 않는다.
 * 같은 경로의 상태(XY)를 먼저 모두 모은다(git rm --cached 뒤 `D ` · `??`를 순수 비추적으로 오판하지 않는다 · A5 · CA1).
 * 보낼 파일 하나가 10 MiB를 넘으면 초과로 본다 — 단 순수 `??` 미디어 · docs/마케팅/ 산출물이고 지시문(원래글)에 언급되지 않았으면 건너뛴다
 * (원격 쪽이 그 경로를 제외 · 충돌 보호에 넣는다 · GA9). SYNK_LOAD_GUARD=off면 이 예외와 --동기화경로 필터를 모두 쓰지 않는다(GB12). git을 읽지 못하면 초과로 본다.
 */
function 미커밋용량초과(뿌리, 원격, { 파일최대 = 10 * MiB, 전체최대 = 100 * MiB, 원래글 = '', 동기화경로 = null, env = process.env } = {}) {
  const r = spawnSync('git', ['-c', 'core.quotePath=false', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all'],
    { cwd: 뿌리, env: 깨끗한git환경(), encoding: 'utf8', maxBuffer: 64 * MiB, timeout: 30000, windowsHide: true });
  if (r.error || r.status !== 0) return { 초과: true, 까닭: '미커밋 상태를 읽지 못했다' };
  const 표들 = new Map(); // 경로 → XY 상태들(원격오푸스워커 로컬스냅샷과 같다)
  for (const entry of String(r.stdout || '').split('\0').filter(Boolean)) {
    const p = entry.slice(3);
    표들.set(p, [...(표들.get(p) || []), entry.slice(0, 2)]);
  }
  const 예외씀 = !가드꺼짐(env);
  // 호출자가 명시한 --동기화경로 전송 범위 제한은 SYNK_LOAD_GUARD=off여도 유지한다(r2 GA2 — 부하 가드 해제가 의도치 않게 전송 범위를 넓히지 않는다).
  let 합 = 0;
  for (const [p, 표] of 표들) {
    if (!p || p.endsWith('/')) continue;
    if (!라우팅장부.동기화경로안(p, 동기화경로)) continue;
    if (라우팅장부.별도산출물(p, 표, 원래글, 동기화경로, env)) continue;
    if (p.toLowerCase().split('/').some(x => 미커밋막은폴더.has(x))) continue;
    if (원격.비밀경로(p)) continue;
    let st;
    try { st = fs.lstatSync(path.join(뿌리, ...p.split('/'))); } catch { continue; }
    if (!st.isFile()) continue;
    if (st.size > 파일최대) {
      if (예외씀 && 큰파일건너뛸까(p, 표, 원래글)) continue;
      return { 초과: true, 까닭: `미커밋 파일이 ${Math.round(파일최대 / MiB)} MiB를 넘는다(${p})` };
    }
    합 += st.size;
    if (합 > 전체최대) return { 초과: true, 까닭: `미커밋 변경이 ${Math.round(전체최대 / MiB)} MiB를 넘는다` };
  }
  return { 초과: false, 까닭: null };
}

/** claude 실행 — { command, argv, verbatim }. desktop 구독 모듈로 실제 파일을 찾는다. */
function claude명령(args, env, { platform = process.platform, home = os.homedir() } = {}) {
  const 시험 = env.SYNK_CLAUDE_BIN;
  if (시험 && /\.[cm]?js$/i.test(시험)) return { command: process.execPath, argv: [시험, ...args], verbatim: false };
  const { candidatePaths, commandFor } = require('../desktop/src/ai-subscriptions.cjs');
  if (시험) return commandFor(시험, args, { platform, env });
  const 파일 = candidatePaths('claude', { platform, env, home }).find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } });
  return 파일 ? commandFor(파일, args, { platform, env }) : { command: 'claude', argv: args, verbatim: false };
}

/** 자식 환경 — 비울 환경변수는 대소문자 상관없이 지우고, CLAUDE_CONFIG_DIR은 계정 폴더로(기본은 지움). */
function 자식환경(base, configDir) {
  const env = {};
  for (const [k, v] of Object.entries(base)) {
    if (비울환경.has(k.toUpperCase())) continue;
    env[k] = v;
  }
  if (configDir) env.CLAUDE_CONFIG_DIR = configDir;
  return env;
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

/**
 * 정리된 환경과 실행과 같은 폴더(cwd)에서 `claude auth status`를 본다 — { 됨, 종류, email, orgId, orgName, 사유 }.
 * 종류는 걸렸을 때 '인증'(반대 증거) 또는 '확인실패'(실행 실패 · 출력을 읽지 못함).
 */
function 인증확인(계정, env, { cwd = process.cwd() } = {}) {
  try {
    const { command, argv, verbatim } = claude명령(['auth', 'status'], env);
    return 인증답판정(spawnSync(command, argv, { env: 자식환경(env, 계정.configDir), cwd, encoding: 'utf8', timeout: 인증대기ms, windowsHide: true, windowsVerbatimArguments: Boolean(verbatim) }));
  } catch (e) { return 인증실패(`auth status 확인 실패(${e?.message || e})`); }
}

/** 인증확인의 비동기판 — 기다리는 동안 이벤트 루프를 막지 않는다. 띄운 자식은 자식받기로 넘겨 부른 쪽이 먼저 끌 수 있다. */
function 인증확인비동기(계정, env, { cwd = process.cwd(), 자식받기 = null, 자식집합 = 현재임대자식들 } = {}) {
  return new Promise(resolve => {
    let 시계 = null;
    let 끝냄 = false;
    const 끝 = v => { if (끝냄) return; 끝냄 = true; clearTimeout(시계); resolve(v); };
    try {
      const { command, argv, verbatim } = claude명령(['auth', 'status'], env);
      const child = 자식등록(spawn(command, argv, { env: 자식환경(env, 계정.configDir), cwd, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, windowsVerbatimArguments: Boolean(verbatim) }), 자식집합);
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
      child.on('close', () => 끝(인증답판정({ stdout })));
      시계 = setTimeout(() => {
        자식끄기(child);
        child.stdout.destroy();
        끝(인증답판정({ error: { code: 'ETIMEDOUT' } }));
      }, 인증대기ms);
      if (자식받기) 자식받기(child);
    } catch (e) { 끝(인증실패(`auth status 확인 실패(${e?.message || e})`)); }
  });
}

const 별칭붙이기 = (이름, email) => {
  const 앞 = email && email.includes('@') ? email.slice(0, email.indexOf('@')) : '';
  return 앞 ? `${이름}(${앞})` : 이름;
};

/**
 * 계정 검사 — 모든 후보에 { 상태: 'ok' | '인증' | '중복', 인증종류, 사유 }를 붙인다. 보드 숫자로는 아무 후보도 빼지 않는다.
 * 인증: 처음 auth status에서 걸림(인증종류 '인증' 또는 '확인실패') · 중복: 앞 후보와 같은 email · 같은 조직(둘 다 알 때만).
 * 돌려주는 배열의 후보사유에는 후보 목록이 불완전한 까닭(클로드구독계정조회의 사유)을 둔다.
 */
const 소문자 = v => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const email앞 = email => (email && email.includes('@') ? email.slice(0, email.indexOf('@')) : '');

/** 중복 열쇠 — email과 조직을 둘 다 알 때만 만든다(모르면 null이라 빼지 않는다). */
function 중복열쇠({ email, orgId, orgName }) {
  if (!email) return null;
  if (orgId) return `${소문자(email)}|id:${소문자(orgId)}`;
  if (orgName) return `${소문자(email)}|name:${소문자(orgName)}`;
  return null;
}

function 계정검사(env = process.env, { now = Date.now(), cwd = process.cwd(), 끝남믿는 = 24 * 3600e3 } = {}) {
  const { 계정들, 끝난들, 사유: 후보사유 } = 클로드구독계정조회({ env, now, 끝남믿는 });
  const 인증들 = 계정들.map(a => 인증확인(a, env, { cwd }));
  // 후보 폴더의 지금 로그인 — email로 보드 줄을 다시 찾을 때, 다른 후보 폴더의 줄은 그 폴더가 지금도 같은 email · 같은 조직일 때만 쓴다.
  const 폴더인증 = new Map();
  계정들.forEach((a, i) => { if (a.folder) 폴더인증.set(소문자(a.folder), 인증들[i]); });
  const 본열쇠 = new Set();
  const 조직 = v => v.orgId || v.orgName || null;
  const 결과 = 계정들.map((a, i) => {
    const 인증 = 인증들[i];
    const email = 인증.email;
    const 거르기 = r => {
      const 그 = 폴더인증.get(소문자(r.folder));
      return !그 || (소문자(그.email) === 소문자(r.email) && 소문자(조직(그)) === 소문자(조직(인증)));
    };
    // 보드 사용률은 반드시 지금 로그인한 email의 줄에서만 — 폴더를 다른 계정으로 다시 로그인했으면 옛 줄의 사용률을 쓰지 않는다.
    const 보드 = email ? 보드줄찾기({ folder: a.folder || null, email, env, now, 거르기 }) : null;
    const 사용률 = 보드 ? 보드.사용률 : null;
    const 세션사용률 = 보드 ? 보드.세션사용률 : null;
    const 이름 = a.folder ? ((보드 && 보드.폴더일치 ? a.이름 : email앞(email)) || a.이름) : 별칭붙이기(a.이름, email);
    const 계정 = { 이름, configDir: a.configDir, folder: a.folder || null, 사용률, 세션사용률, email, orgId: 인증.orgId, orgName: 인증.orgName };
    if (!인증.됨) return { ...계정, 상태: '인증', 인증종류: 인증.종류, 사유: 인증.사유 };
    const 열쇠 = 중복열쇠(인증);
    if (열쇠 && 본열쇠.has(열쇠)) return { ...계정, 상태: '중복', 사유: '앞 후보와 같은 계정(같은 email · 같은 조직)' };
    if (열쇠) 본열쇠.add(열쇠);
    return { ...계정, 상태: 'ok', 사유: null };
  });
  결과.후보사유 = 후보사유 || null;
  결과.끝난들 = 끝난들 || [];
  return 결과;
}

const 사용률값 = a => (a.사용률 == null ? 50 : a.사용률);
/** 보드에 주간이나 5시간이 100% 이상(초기화 전)으로 적혔나 — 순서에만 쓴다. */
const 보드다씀 = a => (a.사용률 != null && a.사용률 >= 100) || (a.세션사용률 != null && a.세션사용률 >= 100);

/**
 * 계정 차례 — 구독 인증이 된 중복 없는 계정 전부. 보드 100% 후보는 뒤 묶음, 묶음 안에서는 보드 주간 사용률 오름차순.
 * 고정이 주어지고 그 계정이 차례에 있으면 보드 숫자와 상관없이 맨 앞으로 올린다(나머지는 남은 한도 높은 순 그대로).
 */
function 계정차례(env = process.env, { 검사 = null, 고정 = null } = {}) {
  const 모두 = (검사 || 계정검사(env)).filter(a => a.상태 === 'ok');
  const 줄세우기 = xs => xs.sort((x, y) => 사용률값(x) - 사용률값(y));
  const 차례 = [...줄세우기(모두.filter(a => !보드다씀(a))), ...줄세우기(모두.filter(보드다씀))];
  if (!고정) return 차례;
  const i = 차례.findIndex(a => 고정일치(고정, a));
  if (i > 0) 차례.unshift(...차례.splice(i, 1));
  return 차례;
}

// ── 고정 계정 유지 ── 한 계정을 한도가 다 닳을 때까지 쓴다.
const 고정파일이름 = 'opus-worker-active.sqlite';

/**
 * 공용 자리(고정 표 · 임대 장부가 함께 쓰는 opus-worker-active.sqlite) — SYNK_OPUS_WORKER_STATE > 있는 구독 폴더 > (시험이 아니면) 설정한 구독 폴더 · 홈 대체(~/.claude).
 * node --test 안에서 구독 폴더를 주지 않았거나 없는 폴더를 주면 null이다(실제 사용자 자리를 건드리지 않는다).
 */
function 공용자리(env = process.env) {
  if (env.SYNK_OPUS_WORKER_STATE) return path.resolve(env.SYNK_OPUS_WORKER_STATE);
  const subs = 기본구독폴더(env);
  let 있음 = false;
  try { 있음 = Boolean(subs) && fs.statSync(subs).isDirectory(); } catch { 있음 = false; }
  if (있음) return path.join(subs, 고정파일이름);
  if (env.NODE_TEST_CONTEXT) return null;
  return subs ? path.join(subs, 고정파일이름) : path.join(os.homedir(), '.claude', 고정파일이름);
}

/** 고정 파일 자리 — 끄면(SYNK_CLAUDE_NO_ROTATE=1) null, 아니면 공용자리(시험 중 구독 폴더를 모르면 null). */
function 고정파일경로(env = process.env) {
  if (env.SYNK_CLAUDE_NO_ROTATE === '1') return null;
  return 공용자리(env);
}

/** 계정 지문 — email · 조직 열쇠(없으면 email)의 sha256. 전체 이메일을 파일에 쓰지 않으려고 쓴다. */
function 계정지문(계정) {
  const 열쇠 = 중복열쇠(계정 || {});
  if (열쇠) return crypto.createHash('sha256').update(열쇠).digest('hex');
  if (계정?.email) return crypto.createHash('sha256').update(`email:${소문자(계정.email)}`).digest('hex');
  return null;
}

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
  const 지문 = 계정지문(계정);
  const 앞 = 고정.subHash || null;
  if (앞 || 지문) return 앞 === 지문;
  return true;
}

const 고정별칭 = 계정 => email앞(계정?.email) || (계정?.folder ? String(계정.folder) : '') || String(계정?.이름 || '').replace(/@.*$/, '') || '기본';

const 고정대기ms = 3000;
const 고정표만들기 = 'CREATE TABLE IF NOT EXISTS active_pin (id INTEGER PRIMARY KEY CHECK (id = 1), version INTEGER NOT NULL, kind TEXT NOT NULL, config_dir TEXT, alias TEXT NOT NULL, sub_hash TEXT, pin_id TEXT NOT NULL, updated_at TEXT NOT NULL)';
const 고정고르기 = 'SELECT version, kind, config_dir, alias, sub_hash, pin_id, updated_at FROM active_pin WHERE id = 1';
const SQLITE머리 = Buffer.from('SQLite format 3\0', 'ascii');

const 옛고정고르기 = 'SELECT version, kind, config_dir, alias, sub_hash, updated_at FROM active_pin WHERE id = 1';
const 고정이관판 = 2; // PRAGMA user_version — 예전 JSON을 옮겨 담은 뒤의 값

/** 세대(pinId)가 없던 예전 고정에 붙이는 세대 — 내용에서만 만들므로 언제 누가 읽어도 같다. */
function 옛고정세대(출처, 행) {
  const 재료 = JSON.stringify([출처, 행.kind || '', 행.configDir || '', 행.subHash || '', 행.updatedAt || '']);
  return `legacy-${출처}:${crypto.createHash('sha256').update(재료).digest('hex').slice(0, 24)}`;
}

/** DB 행을 고정 값으로 바꾼다. 옛출처를 주면(pin_id 열이 없던 표) 결정적 세대를 붙인다. 쓸 수 없는 행은 null. */
function 고정행변환(r, { 옛출처 = null } = {}) {
  if (!r || typeof r !== 'object' || r.version !== 1) return null;
  const 기본자리 = r.kind === 'default' && r.config_dir == null;
  const 폴더자리 = r.kind === 'dir' && typeof r.config_dir === 'string' && r.config_dir.trim();
  if (!기본자리 && !폴더자리) return null;
  const 행 = { version: 1, kind: r.kind, configDir: 기본자리 ? null : r.config_dir, alias: r.alias, subHash: r.sub_hash || null, pinId: r.pin_id, updatedAt: r.updated_at };
  if (옛출처) 행.pinId = 옛고정세대(옛출처, 행);
  return typeof 행.pinId === 'string' && 행.pinId ? 행 : null;
}

/** 예전 JSON 고정 파일(version 1)이면 파싱해 돌려준다. SQLite 파일이나 깨진 파일이면 null. */
function 옛JSON읽기(파일) {
  try {
    const st = fs.statSync(파일);
    if (!st.isFile() || st.size === 0 || st.size > 8192) return null;
    const buf = fs.readFileSync(파일);
    if (buf.length >= SQLITE머리.length && buf.subarray(0, SQLITE머리.length).equals(SQLITE머리)) return null;
    const j = JSON.parse(buf.toString('utf8'));
    if (!j || typeof j !== 'object' || j.version !== 1) return null;
    const 기본자리 = j.kind === 'default' && j.configDir == null;
    const 폴더자리 = j.kind === 'dir' && typeof j.configDir === 'string' && j.configDir.trim();
    if (!기본자리 && !폴더자리) return null;
    const 기본 = { version: 1, kind: j.kind, configDir: 기본자리 ? null : j.configDir, alias: String(j.alias || '기본'),
      subHash: typeof j.subHash === 'string' && j.subHash ? j.subHash : null, updatedAt: typeof j.updatedAt === 'string' ? j.updatedAt : '' };
    return { ...기본, pinId: 옛고정세대('json', 기본) };
  } catch { return null; }
}

/**
 * 실제로 여는 DB 자리. 파일이 예전 JSON이면 원본은 읽기만 하고 옆의 <실제 경로>.sqlite를 쓴다.
 * 원본을 갈아 끼우지 않으므로 이관과 저장이 모두 그 DB의 쓰기 잠금 하나로 줄을 선다.
 */
function 고정DB자리(파일) {
  const 옛 = 옛JSON읽기(파일);
  return { db파일: 옛 ? `${실제경로(파일)}.sqlite` : 파일, 옛 };
}

const 고정표열들 = db => new Set(db.prepare('PRAGMA table_info(active_pin)').all().map(c => c.name));
const 고정판 = db => db.prepare('PRAGMA user_version').get().user_version;

/** 지금 고정 행. 트랜잭션 안에서 부른다. */
function 고정행읽기(db) {
  const 열들 = 고정표열들(db);
  if (!열들.size) return null;
  if (열들.has('pin_id')) return 고정행변환(db.prepare(고정고르기).get());
  return 고정행변환(db.prepare(옛고정고르기).get(), { 옛출처: 'v1db' });
}

/** 표를 갖춘다. pin_id 열이 없던 표면 열을 더하고, 읽기만 한 워커가 본 것과 같은 세대를 채운다. BEGIN IMMEDIATE 안에서 부른다. */
function 고정표갖추기(db) {
  db.exec(고정표만들기);
  if (고정표열들(db).has('pin_id')) return;
  db.exec("ALTER TABLE active_pin ADD COLUMN pin_id TEXT NOT NULL DEFAULT ''");
  const 옛행 = 고정행변환(db.prepare(옛고정고르기).get(), { 옛출처: 'v1db' });
  if (옛행) db.prepare('UPDATE active_pin SET pin_id = ? WHERE id = 1').run(옛행.pinId);
}

/** 깨진 파일 · 표 없음 · 잠금 초과는 고정이 없는 것으로 본다. 예전 JSON 파일은 옆 DB로 옮겨지기 전까지만 읽는다. */
function 고정계정읽기(파일) {
  if (!파일 || !fs.existsSync(파일)) return null;
  let db = null;
  try {
    const { db파일, 옛 } = 고정DB자리(파일);
    if (옛 && !fs.existsSync(db파일)) return 옛;
    db = new DatabaseSync(db파일);
    db.exec(`PRAGMA busy_timeout = ${고정대기ms};`);
    db.exec('BEGIN');
    // user_version을 먼저 읽어 공유 잠금을 잡는다 — 뒤의 열 확인과 행 읽기가 같은 시점을 본다.
    const 판 = 고정판(db);
    const 결과 = 옛 && 판 < 고정이관판 ? 옛 : 고정행읽기(db);
    db.exec('COMMIT');
    return 결과;
  } catch { return null; } finally { db?.close(); }
}

/**
 * 쓰기 트랜잭션(BEGIN IMMEDIATE) 안에서 지금 고정을 읽어 fn(db, 지금)을 돌린다. 실패하면 되돌리고 경고 한 줄만 남기며 실패값을 낸다.
 * 잠금은 OS 커널이 쥐므로 프로세스가 죽으면 저절로 풀린다. journal_mode는 기본 DELETE라 -wal · -shm이 남지 않는다.
 */
function 고정바꾸기(파일, fn, 실패값 = false) {
  let db = null;
  try {
    const { db파일, 옛 } = 고정DB자리(파일);
    fs.mkdirSync(path.dirname(db파일), { recursive: true });
    db = new DatabaseSync(db파일);
    db.exec(`PRAGMA busy_timeout = ${고정대기ms};`);
    db.exec('BEGIN IMMEDIATE');
    고정표갖추기(db);
    if (옛 && 고정판(db) < 고정이관판) {
      db.prepare('INSERT OR IGNORE INTO active_pin (id, version, kind, config_dir, alias, sub_hash, pin_id, updated_at) VALUES (1, 1, ?, ?, ?, ?, ?, ?)')
        .run(옛.kind, 옛.configDir, 옛.alias, 옛.subHash, 옛.pinId, 옛.updatedAt);
      db.exec(`PRAGMA user_version = ${고정이관판}`);
    }
    const 결과 = fn(db, 고정행읽기(db));
    db.exec('COMMIT');
    return 결과;
  } catch (e) {
    try { db?.exec('ROLLBACK'); } catch { /* 이미 되돌려졌다 */ }
    process.stderr.write(`[오푸스워커] 고정 계정을 바꾸지 못했다(${e?.message || e}) · 고정은 그대로 두고 이번 실행은 그대로 간다\n`);
    return 실패값;
  } finally { db?.close(); }
}

/**
 * 고정이 없거나 이미 같은 계정일 때만 적고, 같은 트랜잭션에서 적은 행을 { 새로, 고정 }으로 돌려준다(다른 계정이 고정돼 있으면 null).
 * 새 고정마다 고유 pin_id를 매긴다. 저장 뒤 다시 읽으면 그 사이 다른 워커가 만든 세대를 가져올 수 있어 다시 읽지 않는다.
 */
function 고정계정저장결과(파일, 계정) {
  if (!파일) return null;
  return 고정바꾸기(파일, (db, 지금) => {
    if (지금 && !고정일치(지금, 계정)) return null;
    const 고정 = { version: 1, kind: 계정.configDir ? 'dir' : 'default', configDir: 계정.configDir ? 실제경로(계정.configDir) : null,
      alias: 고정별칭(계정), subHash: 계정지문(계정), pinId: 지금 ? 지금.pinId : crypto.randomUUID(), updatedAt: new Date().toISOString() };
    db.prepare('INSERT OR REPLACE INTO active_pin (id, version, kind, config_dir, alias, sub_hash, pin_id, updated_at) VALUES (1, 1, ?, ?, ?, ?, ?, ?)')
      .run(고정.kind, 고정.configDir, 고정.alias, 고정.subHash, 고정.pinId, 고정.updatedAt);
    return { 새로: !지금, 고정 };
  }, null);
}

/** 고정을 적었으면 true(다른 계정이 고정돼 있거나 쓰지 못했으면 false). */
function 고정계정저장(파일, 계정) {
  return Boolean(고정계정저장결과(파일, 계정));
}

/** 고정이 아직 같은 계정(앞고정이 있으면 같은 pinId 세대까지)을 가리킬 때만 지운다(다른 워커가 새로 만든 고정은 보존). */
function 고정계정지우기(파일, 계정, { 앞고정 = null } = {}) {
  if (!파일 || !fs.existsSync(파일)) return false;
  return 고정바꾸기(파일, (db, 지금) => {
    if (!지금) return false;
    const 같음 = 앞고정
      ? Boolean(앞고정.pinId) && 지금.pinId === 앞고정.pinId && 고정자리일치(지금, 앞고정) && (지금.subHash || null) === (앞고정.subHash || null)
      : 고정일치(지금, 계정);
    if (!같음) return false;
    db.exec('DELETE FROM active_pin WHERE id = 1');
    return true;
  });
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

/** <설정 폴더>/projects 아래에서 <id>.jsonl을 찾는다(깊이 4까지). */
function 세션있음(configDir, id) {
  const 뿌리 = path.join(configDir || path.join(os.homedir(), '.claude'), 'projects');
  const 이름 = `${id}.jsonl`;
  const 찾기 = (dir, 깊이) => {
    let 항목들;
    try { 항목들 = fs.readdirSync(dir, { withFileTypes: true }); } catch { return false; }
    if (항목들.some(e => e.isFile() && e.name === 이름)) return true;
    return 깊이 > 0 && 항목들.some(e => e.isDirectory() && 찾기(path.join(dir, e.name), 깊이 - 1));
  };
  return 찾기(뿌리, 4);
}

const 짧게 = (s, n = 160) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

/**
 * 지금 이 워커가 띄워 둔 모든 자식 claude(본 실행 · 재인증 확인 · 기타 보조) — 종료 신호를 받으면 임대를 놓기 전에 이것들부터 끈다(P1-6 · P3-3 · r3 P1-5).
 * claude를 띄우는 자리는 모두 자식등록을 지난다(한번돌리기 · 인증확인비동기).
 */
const 활성자식들 = new Set();
/**
 * 지금 쥔 계정 임대의 자식들(검수 r5 P1-3) — 로컬임대준비가 빌릴 때마다 새 집합을 두고 반납 · 격리하면 비운다.
 * 놓기확인 · 종료정리의 격리 판단은 이 집합만 본다: 앞 계정에 남은(격리된) 자식이 다음 계정을 격리하지 않게.
 */
let 현재임대자식들 = null;
function 자식등록(child, 대상집합 = 현재임대자식들) {
  if (!child) return child;
  활성자식들.add(child);
  if (대상집합) 대상집합.add(child);
  // 임대 집합에 붙은 상태동기화(로컬임대준비의 빌리기가 단다): 자식 PID를 임대 행 child_pids에 영속 기록한다(검수 Astra P1 —
  // 부모가 SIGKILL로 끝나도 다음 계정임대잡기가 남은 자식을 보고 그 계정을 격리한다). best-effort라 실패해도 실행을 막지 않는다.
  const 동기화 = () => { try { 대상집합?.상태동기화?.(); } catch { /* 다음 등록 · 종료 때 다시 적는다 */ } };
  동기화();
  const 빼기 = () => { 활성자식들.delete(child); if (대상집합) 대상집합.delete(child); 동기화(); };
  child.once('exit', 빼기);
  // error 이벤트(검수 r4 P1-5): 띄우기 실패처럼 PID가 없거나 이미 죽은 자식만 뺀다. PID가 아직 살아 있으면 살아 있는 자식으로 남겨
  // 종료 확인 · UNCONFIRMED_CHILD_EXIT 격리에 그 child_pid가 빠지지 않게 한다(격리 만료 뒤에도 child_pid로 생존을 가른다).
  child.once('error', () => { if (!(child.pid && 계정임대.프로세스살아있나(child.pid))) 빼기(); });
  return child;
}
const 자식끝남 = c => c.exitCode != null || c.signalCode != null;
/** 집합의 자식(트리)을 끄고 끝날 때까지 기다린다 — 다 끝났으면 true. Windows는 taskkill /T /F, 아니면 SIGTERM 뒤 유예가 지나면 SIGKILL. */
async function 집합끄기(집합, { 유예ms = 3000, 강제유예ms = 2000 } = {}) {
  const 목록 = [...(집합 || [])].filter(c => !자식끝남(c));
  if (!목록.length) return true;
  const 기다리기 = ms => Promise.race([
    Promise.all(목록.map(c => (자식끝남(c) ? null : new Promise(r => c.once('exit', r))))).then(() => true),
    new Promise(r => { const t = setTimeout(() => r(false), ms); t.unref?.(); }),
  ]);
  for (const c of 목록) {
    if (process.platform === 'win32') 자식끄기(c);
    else { try { c.kill('SIGTERM'); } catch { /* 이미 끝남 */ } }
  }
  if (await 기다리기(유예ms)) return true;
  for (const c of 목록) if (!자식끝남(c)) { try { c.kill('SIGKILL'); } catch { /* 이미 끝남 */ } }
  return 기다리기(강제유예ms);
}
/** 집합에서 아직 끝난 것을 확인하지 못한 자식들 · 그 PID들(격리 기록용). */
const 집합남은자식들 = 집합 => [...(집합 || [])].filter(c => !자식끝남(c));
const 집합남은PID = 집합 => 집합남은자식들(집합).map(c => c.pid).filter(p => Number.isInteger(p) && p > 0);
/** 프로세스 전체(활성자식들) — 종료 신호 때 모두 끈다. */
const 자식모두끄기 = (옵션 = {}) => 집합끄기(활성자식들, 옵션);
/** 아직 끝난 것을 확인하지 못한 자식 PID들(격리 기록용). */
const 남은자식PID = () => 집합남은PID(활성자식들);
/** 아직 끝난 것을 확인하지 못한 자식들(본 실행이 닫힌 뒤 남은 재인증 · 보조 자식). */
const 남은자식들 = () => 집합남은자식들(활성자식들);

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

const 때값 = v => {
  if (typeof v === 'number' && Number.isFinite(v)) return v < 1e12 ? v * 1000 : v;
  if (typeof v === 'string' && v.trim()) { const t = Date.parse(v); return Number.isFinite(t) ? t : null; }
  return null;
};
/** get_usage 한 창이 지금 소진인가 — 사용률 100 이상이고 초기화가 아직이면(초기화 시각을 모르면 소진으로 본다). */
function 창소진(창, now) {
  const u = 창?.utilization;
  if (typeof u !== 'number' || !(u >= 100)) return false;
  const 때 = 때값(창.resets_at);
  return 때 == null || 때 > now;
}

/**
 * 지시문 보내기 전(0토큰) 점검 — get_usage 보고서를 보고 막을 까닭 { 종류, 사유 }를 돌려준다(통과면 null).
 * 사용량 크레딧(종량제)이 켜졌으면 '종량제', 꺼짐이 확인되지 않으면(없음 · null) '확인실패', 5시간 · 주간 창이 소진이면 '한도'.
 * --100포함(소진포함)은 한도만 넘기고 종량제 · 확인실패는 넘기지 않는다.
 */
function 사용량점검(m, { 소진포함 = false, now = Date.now(), 꺼짐확인 = 0 } = {}) {
  const report = m?.response?.response;
  if (m?.response?.subtype !== 'success' || !report || report.rate_limits_available !== true) return { 종류: '확인실패', 사유: 'get_usage가 구독 한도를 돌려주지 않았다' };
  if (report.rate_limits == null) return now - 꺼짐확인 < 꺼짐유효ms ? null : { 종류: '확인실패', 사유: '사용량 조회가 거절됐고(여러 세션이 함께 물으면 40분쯤 막힌다) 사용량 크레딧이 꺼진 것을 최근에 확인한 적이 없다' };
  const rl = report.rate_limits || {};
  if (rl.extra_usage?.is_enabled === true || rl.spend?.enabled === true) return { 종류: '종량제', 사유: '사용량 크레딧(종량제)이 켜져 있다' };
  if (rl.extra_usage?.is_enabled !== false) return { 종류: '확인실패', 사유: '사용량 크레딧이 꺼졌는지 확인되지 않는다' };
  if (!소진포함) {
    if (창소진(rl.five_hour, now)) return { 종류: '한도', 사유: `5시간 한도 ${rl.five_hour.utilization}% 소진` };
    if (창소진(rl.seven_day, now)) return { 종류: '한도', 사유: `주간 한도 ${rl.seven_day.utilization}% 소진` };
  }
  return null;
}

/** 계정마다 사용량 크레딧이 꺼진 것을 마지막으로 확인한 때. 조회가 거절될 때 쓰고, 실행 중에 크레딧으로 넘어가면 rate_limit_event가 곧바로 끊는다. */
const 꺼짐유효ms = 7 * 24 * 3600 * 1000;
function 꺼짐파일(env) {
  if (process.env.NODE_TEST_CONTEXT && !env.SYNK_OPUS_WORKER_STATE) return null; // 시험이 진짜 기록을 고치지 않게
  const 자리 = 공용자리(env);
  return 자리 ? path.join(path.dirname(자리), '오푸스워커_크레딧꺼짐.json') : null;
}
function 꺼짐모두(파일) { try { return JSON.parse(fs.readFileSync(파일, 'utf8')); } catch { return {}; } }
function 꺼짐읽기(계정, env = process.env) { const 파일 = 꺼짐파일(env); return (파일 && Date.parse(꺼짐모두(파일)[계정지문(계정)])) || 0; }
function 꺼짐적기(계정, m, env = process.env) {
  const 파일 = 꺼짐파일(env), 지문 = 계정지문(계정), rl = m?.response?.response?.rate_limits;
  if (!파일 || !지문 || !rl) return;
  const 모두 = 꺼짐모두(파일);
  if (rl.extra_usage?.is_enabled === false && rl.spend?.enabled !== true) 모두[지문] = new Date().toISOString(); else delete 모두[지문];
  try { const 임시 = `${파일}.${process.pid}`; fs.writeFileSync(임시, JSON.stringify(모두)); fs.renameSync(임시, 파일); } catch { /* 다음에 확인할 때 다시 적는다 */ }
}

/**
 * initialize 응답 점검 — 막을 까닭 { 종류, 사유 } 또는 null. 계정은 처음 auth status 결과(email · orgName)를 가진다.
 * 2.1.323의 account는 { email, organization, subscriptionType, apiProvider }이고, 프로젝트 설정의 API 키가 걸리면
 * { tokenSource, apiKeySource, apiProvider }로 온다. current_permission_mode는 응답 맨 위에 온다.
 */
function 초기화점검(m, 계정) {
  const res = m?.response?.response;
  const account = res?.account;
  if (m?.response?.subtype !== 'success' || !account || typeof account !== 'object') return { 종류: '확인실패', 사유: 'initialize 응답에 계정이 없다' };
  if (account.apiProvider !== 'firstParty') return { 종류: '인증', 사유: `Anthropic 직접 연결이 아님(apiProvider ${account.apiProvider ?? '없음'})` };
  if (account.apiKeySource && account.apiKeySource !== 'none') return { 종류: '인증', 사유: `API 키로 돈다(apiKeySource ${account.apiKeySource})` };
  if (typeof account.subscriptionType !== 'string' || !account.subscriptionType.trim()) return { 종류: '확인실패', 사유: 'initialize가 구독 종류를 밝히지 않았다' };
  if (typeof account.email !== 'string' || !account.email.trim()) return { 종류: '확인실패', 사유: 'initialize가 email을 밝히지 않았다' };
  if (!계정.email) return { 종류: '확인실패', 사유: '처음 auth status에 email이 없어 실행 계정과 견줄 수 없다' };
  if (소문자(account.email) !== 소문자(계정.email)) return { 종류: '인증', 사유: '실행 계정의 email이 auth status와 다르다' };
  const 조직이름 = typeof account.organization === 'string' && account.organization.trim() ? account.organization : null;
  if (조직이름 && 계정.orgName && 소문자(조직이름) !== 소문자(계정.orgName)) return { 종류: '인증', 사유: '실행 계정의 조직이 auth status와 다르다' };
  const 모드 = res.current_permission_mode;
  if (모드 != null && 모드 !== 'auto') return { 종류: '권한', 사유: `권한 모드가 auto가 아니다(${모드})` };
  return null;
}

/** 지시문 직전에 다시 본 auth status 점검 — 처음 결과와 견준다. 막을 까닭 { 종류, 사유 } 또는 null. */
function 다시인증점검(다시, 계정) {
  if (다시.종류 === '확인실패') return { 종류: '확인실패', 사유: `다시 본 ${다시.사유}` };
  if (!다시.됨) return { 종류: '인증', 사유: `다시 본 auth status: ${다시.사유}` };
  if (!다시.email) return { 종류: '확인실패', 사유: '다시 본 auth status에 email이 없다' };
  if (소문자(다시.email) !== 소문자(계정.email)) return { 종류: '인증', 사유: '다시 본 auth status의 email이 처음과 다르다' };
  const [앞id, 뒤id, 앞이름, 뒤이름] = [계정.orgId, 다시.orgId, 계정.orgName, 다시.orgName].map(소문자);
  // 양쪽 orgId를 알면 그것만 본다 — 조직 표시 이름은 같은 조직에서도 바뀔 수 있다. 한쪽만 orgId가 빠졌으면 같은 조직의 이름 변경과 구분할 수 없어 확인실패다.
  if (앞id && 뒤id) return 앞id === 뒤id ? null : { 종류: '인증', 사유: '다시 본 auth status의 조직(orgId)이 처음과 다르다' };
  if (앞id || 뒤id) return { 종류: '확인실패', 사유: '다시 본 auth status와 처음 중 한쪽에 조직 정보가 빠져 견줄 수 없다' };
  if (앞이름 && 뒤이름 && 앞이름 !== 뒤이름) return { 종류: '인증', 사유: '다시 본 auth status의 조직(orgName)이 처음과 다르다' };
  if (Boolean(앞이름) !== Boolean(뒤이름)) return { 종류: '확인실패', 사유: '다시 본 auth status와 처음 중 한쪽에 조직 정보가 빠져 견줄 수 없다' };
  return null;
}

// 갱신 출력에는 인증 정보가 섞일 수 있다. 결과 상태만 호출자에게 넘긴다.
function 사용량으로갱신(folder, { env = process.env, cwd = process.cwd(), timeoutMs = 제어대기ms } = {}) {
  return new Promise(resolve => {
    const 실패 = reason => resolve({ ok: false, reason });
    let child;
    try {
      const { command, argv, verbatim } = claude명령(['-p', '/usage'], env);
      child = 자식등록(spawn(command, argv, {
        env: 자식환경(env, folder), cwd, stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true, windowsVerbatimArguments: Boolean(verbatim),
      }));
    } catch { 실패('refresh-error'); return; }
    let 출력 = '', 시간초과 = false;
    const 읽기 = chunk => { 출력 = (출력 + chunk).slice(-32768); };
    child.stdout.on('data', 읽기);
    child.stderr.on('data', 읽기);
    const timer = setTimeout(() => {
      시간초과 = true;
      if (process.platform === 'win32') 자식끄기(child);
      else child.kill('SIGKILL');
    }, timeoutMs);
    child.once('error', () => { clearTimeout(timer); 실패('refresh-error'); });
    child.once('close', code => {
      clearTimeout(timer);
      if (시간초과) return 실패('refresh-timeout');
      if (code === 0 && !로그인문구.test(출력)) return resolve({ ok: true });
      실패(로그인문구.test(출력) || 인증만료.test(출력) ? 'needs-login' : 'refresh-error');
    });
  });
}

// 양쪽 projects 아래의 일반 파일만 옮긴다. 재발급 때는 이 실행에서 보존한 파일만 새 사본에 돌려놓는다.
function 세션기록동기화(출발, 도착, { 복원, 기존 = new Set() } = {}) {
  const 기록 = new Set();
  const 복원경로 = new Set(복원);
  for (const 파일 of 복원 || []) {
    for (let dir = path.dirname(파일); dir !== '.'; dir = path.dirname(dir)) 복원경로.add(dir);
  }
  function 복사(상대) {
    if (복원 && !복원경로.has(상대)) return;
    const 원본 = path.join(출발, 상대), 대상 = path.join(도착, 상대);
    const stat = fs.lstatSync(원본);
    const 앞 = fs.lstatSync(대상, { throwIfNoEntry: false });
    if (stat.isSymbolicLink() || 앞?.isSymbolicLink()) return;
    if (stat.isDirectory()) {
      if (앞 && !앞.isDirectory()) return;
      if (!앞) fs.mkdirSync(대상, { mode: 0o700 });
      for (const 이름 of fs.readdirSync(원본)) {
        if (/^\.(?:credentials|claude)\.json$/i.test(이름)) continue;
        try { 복사(path.join(상대, 이름)); } catch { /* 다른 세션 파일은 계속 보존한다. */ }
      }
    } else if (stat.isFile() && stat.nlink === 1 && (!복원 || 복원.has(상대))) {
      if (앞 && (!기존.has(상대) || !앞.isFile() || 앞.nlink !== 1)) return;
      if (!앞) fs.copyFileSync(원본, 대상, fs.constants.COPYFILE_EXCL);
      else {
        // 이어 쓴 대화의 복사가 실패해도 직전까지 보존한 원본은 그대로 둔다.
        const 임시 = path.join(path.dirname(대상), `.synk-${crypto.randomUUID()}.tmp`);
        fs.copyFileSync(원본, 임시, fs.constants.COPYFILE_EXCL);
        try { fs.renameSync(임시, 대상); } finally { fs.rmSync(임시, { force: true }); }
      }
      기록.add(상대);
    }
  }
  try { 복사('projects'); } catch { /* 기록이 없거나 잠겨도 본 실행의 결과를 유지한다. */ }
  return 기록;
}

const 사용자홈 = env => env.USERPROFILE || env.HOME || os.homedir();
const 계정폴더 = (계정, env) => 계정.configDir && 계정.configDir !== 'default' ? 계정.configDir : path.join(사용자홈(env), '.claude');
const 자격파일있음 = folder => fs.existsSync(path.join(folder, '.credentials.json'));

// 만료 응답 뒤에는 같은 토큰의 만료 시각만 연장된 경우도 다시 보내지 않는다.
async function 격리준비(folder, 인증옵션, 실행옵션, 이전지문 = null) {
  const 재발급 = 이전지문 != null;
  const now = 인증옵션.now || Date.now;
  function 준비확인() {
    const { accessHash, expiresAt } = 인증보호.readClaudeCredentials(folder, 인증옵션);
    if (재발급 && accessHash === 이전지문) return { ok: false, reason: '토큰 지문 불변' };
    if (!accessHash || !(expiresAt > now() + 5 * 60_000)) return { ok: false, reason: '유효 기간 부족' };
    const 사본 = 인증보호.createEphemeralClaudeDir(folder, 인증옵션);
    if (사본.ok && 사본.accessHash === 이전지문) {
      사본.cleanup();
      return { ok: false, reason: '토큰 지문 불변' };
    }
    return 사본;
  }
  const 갱신필요 = r => r.reason === '유효 기간 부족' || r.reason === '토큰 지문 불변';
  try {
    const 처음 = 준비확인();
    if (!갱신필요(처음)) return 처음;
    // 토큰이 이미 끝났으면 같은 계정을 함께 쓰는 회차도 그 토큰으로는 일하지 못한다. 서로의 자리를 「쓰는 중」으로 보고 물러서면 아무도 새로 받지 못한다(12-25).
    // 그때는 자리 장부를 보지 않고 하나가 새로 받게 한다. 나머지는 그동안 잠금을 기다렸다가 그 토큰을 쓴다.
    const { expiresAt } = 인증보호.readClaudeCredentials(folder, 인증옵션);
    const 끝난토큰 = 재발급 || (expiresAt && expiresAt <= now());
    const lock = await 인증보호.acquireAuthLock(folder, {
      ...인증옵션, purpose: 재발급 ? 'opus-reissue' : 'opus-pre-refresh', waitForSessions: false,
      ...(끝난토큰 && { legacyLeaseDbPath: '', timeoutMs: 제어대기ms }),
    });
    if (!lock.ok) return lock;
    try {
      const 지금 = 준비확인();
      if (!갱신필요(지금)) return 지금;
      const 갱신 = await 사용량으로갱신(folder, 실행옵션);
      return 갱신.ok ? 준비확인() : 갱신;
    } finally { await lock.release(); }
  } catch { return { ok: false, reason: '로컬 갱신 오류' }; }
}

// 명시적인 세션 재개는 원본을 배타 사용한다. 실행 도중 재발급할 때는 다시 격리한다.
async function 한번돌리기(요청) {
  const { 계정, 옵션, env } = 요청;
  const folder = 계정폴더(계정, env);
  const 파일있음 = 자격파일있음(folder);
  if (!요청.인증옵션 && !파일있음) return 구독실행(요청);
  const ownLeaseId = [].concat(요청.인증옵션?.ownLeaseId, env.SYNK_OPUS_PARENT_LEASE_ID).filter(Boolean);
  const 인증옵션 = { ...요청.인증옵션, home: 사용자홈(env), ownLeaseId };
  let 도구수 = 0, 마지막글 = '', session_id = null, 지시문보냄 = false;
  const 양보 = reason => ({ code: 1, 막힘: 확정인증실패(reason) ? '인증' : '확인실패',
    막힘사유: `계정 인증을 준비하지 못했다(${reason})`, 지시문보냄, 도구수, 마지막글, session_id });
  const 재개 = 옵션.세션 || 옵션.넘길.some(arg => /^(--resume|-r|--continue|-c)(=|$)/.test(arg));
  const 비밀 = new Set(요청.비밀들);
  const 실행 = (configDir, 지시문 = 요청.지시문, 넘길 = 옵션.넘길) => {
    const { accessToken, rawOauth } = 인증보호.readClaudeCredentials(configDir || folder, 인증옵션);
    if (accessToken) 비밀.add(accessToken);
    if (rawOauth?.refreshToken) 비밀.add(rawOauth.refreshToken);
    return 구독실행({ ...요청, 계정: { ...계정, configDir }, 지시문, 옵션: { ...옵션, 넘길 }, 비밀들: [...비밀] });
  };
  if (재개 || !파일있음) {
    const 세션 = await 인증보호.acquireActiveSession(folder, { ...인증옵션, purpose: 'opus-worker', exclusive: true });
    if (!세션.ok) return 양보(세션.reason);
    try { return await 실행(계정.configDir === 'default' ? null : 계정.configDir); } finally { await 세션.release(); }
  }
  let 이전지문 = null, 기록 = new Set();
  for (let 재발급수 = 0; ; 재발급수++) {
    const 격리 = await 격리준비(folder, 인증옵션, { env, cwd: 옵션.작업폴더 }, 이전지문);
    if (!격리.ok) return 양보(격리.reason);
    let r;
    try {
      const 복원 = 기록.size ? 세션기록동기화(folder, 격리.dir, { 복원: 기록 }) : new Set();
      const 이어갈세션 = typeof session_id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(session_id) && !session_id.includes('..')
        && 세션있음(격리.dir, session_id);
      const 넘길 = 이어갈세션 ? [...옵션.넘길, '--resume', session_id] : 옵션.넘길;
      const 지시문 = 도구수 > 0 ? 이어하기지시문(요청.지시문, 마지막글) : 요청.지시문;
      r = await 실행(격리.dir, 지시문, 넘길);
      기록 = 세션기록동기화(격리.dir, folder, { 기존: 복원 });
    } finally { 격리.cleanup(); }
    도구수 += r.도구수;
    마지막글 = r.마지막글 || 마지막글;
    session_id = r.session_id || session_id;
    지시문보냄 ||= r.지시문보냄;
    if (!토큰만료인가(r)) return { ...r, 도구수, 마지막글, session_id, 지시문보냄 };
    if (재발급수 >= 로컬재발급상한) return 양보(`재발급 상한 ${로컬재발급상한}회 도달`);
    이전지문 = 격리.accessHash;
  }
}

/**
 * 한 계정으로 한 번 돌린다 — { code, 결과, is_error, 오류배열, 도구수, 마지막글, session_id, 남은글, 막힘, 막힘사유, 지시문보냄 }.
 * desktop/src/office-schema-turn.cjs와 같이 --input-format stream-json으로 띄워, 지시문을 보내기 전에 initialize → get_usage →
 * auth status 다시 보기를 차례로 확인한다. 어긋나면 지시문 없이 자식을 끄고 막힘을 채운다.
 */
function 구독실행({ 계정, 지시문, 옵션, env, 지시문보냄직후 = null, 비밀들 = [] }) {
  // 앞 단계의 API 키와 이번 실행의 구독 토큰은 진행 글과 결과, 오류에서 모두 가린다.
  const 가림 = 글 => (비밀들.length ? 무료크레딧.가리기(글, 비밀들) : 글);
  // 이 회차를 띄운 임대의 자식 집합을 지금 잡는다(검수 r5 P1-3): 뒤늦게 뜨는 재인증 자식이 다음 계정 임대로 새지 않게.
  const 임대자식들 = 현재임대자식들;
  return new Promise(resolve => {
    const args = ['-p', '--model', 옵션.model, '--permission-mode', 'auto', '--output-format', 'stream-json', '--input-format', 'stream-json', '--verbose', ...무료크레딧.워커노력(옵션.model, 옵션.넘길), ...옵션.넘길];
    const 상태 = { 결과: null, is_error: false, 오류배열: '', 도구수: 0, 마지막글: '', session_id: null, 남은글: '', 막힘: null, 막힘사유: null, 지시문보냄: false };
    const cwd = 옵션.작업폴더 || process.cwd();
    let child;
    try {
      const { command, argv, verbatim } = claude명령(args, env);
      child = 자식등록(spawn(command, argv, { env: 자식환경(env, 계정.configDir), cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, windowsVerbatimArguments: Boolean(verbatim) }), 임대자식들);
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
      if (지시문보냄직후) { try { 지시문보냄직후(); } catch { /* 고정 기록 실패로 실행을 막지 않는다 */ } }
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
        if (m.type === 'system' || m.type === 'rate_limit_event') return; // 훅 · 상태 알림은 제어 응답보다 먼저 올 수 있다
        if (기다림 === '재인증' || m.type !== 'control_response' || m.response?.request_id !== 기다림) { 막기('확인실패', `제어 응답 대신 ${m.type || '알 수 없는'} 줄이 왔다`); return; }
        if (기다림 === initId) {
          const 초기걸림 = 초기화점검(m, 계정);
          if (초기걸림) { 막기(초기걸림.종류, 초기걸림.사유); return; }
          기다림 = usageId; 시계걸기();
          쓰기({ type: 'control_request', request_id: usageId, request: { subtype: 'get_usage', skip_behaviors: true } });
          return;
        }
        const 걸림 = 사용량점검(m, { 소진포함: 옵션.소진포함, 꺼짐확인: 꺼짐읽기(계정, env) });
        꺼짐적기(계정, m, env);
        if (걸림) { 막기(걸림.종류, 걸림.사유); return; }
        기다림 = '재인증'; clearTimeout(시계); // 재인증은 제 시간 제한(인증대기ms)을 따로 둔다
        // 지시문 직전에 같은 환경 · 같은 폴더로 auth status를 한 번 더 본다(앞 계정이 오래 일한 사이 다시 로그인된 폴더를 막는다).
        인증확인비동기(계정, env, { cwd, 자식받기: c => { 재인증자식 = c; }, 자식집합: 임대자식들 }).then(다시 => {
          // 한 바퀴 돌려 이미 도착한 실행 자식의 줄과 종료를 먼저 처리한 뒤 판정한다.
          setImmediate(() => {
            재인증자식 = null;
            if (상태.막힘 || child.exitCode != null || child.signalCode != null || 종료됨) return; // 종료는 close가 마무리한다
            const 다시걸림 = 다시인증점검(다시, 계정);
            if (다시걸림) { 막기(다시걸림.종류, 다시걸림.사유); return; }
            // 닫힌 stdin에 쓰면 예외 없이 사라지므로 먼저 본다(자식 종료는 위에서 걸렀다).
            if (child.stdin.destroyed || child.stdin.writableEnded) { 막기('확인실패', '지시문을 보내기 전에 stdin이 닫혔다'); return; }
            기다림 = null;
            지시문쓰기시작 = true;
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

function 막힘종류(r) {
  if (!(r.is_error || r.code !== 0)) return null;
  // 워커 자신의 글(마지막글)은 보지 않는다 — 한도 코드를 다루는 작업이면 그 글에 limit 낱말이 흔해 엉뚱하게 넘어간다.
  const 글 = [r.결과 || '', r.오류배열 || '', r.남은글 || ''].join('\n');
  // 서비스 일시 제한 줄은 한도 검사에서 뺀다(그 줄의 「usage limit」 · 「rate limit」 낱말로 계정 한도처럼 보이지 않게).
  const 한도볼글 = 글.split(/\r?\n/).filter(l => !서비스제한문구.test(l)).join('\n');
  if (한도문구.test(한도볼글)) return '한도';
  if (로그인문구.test(글)) return '로그인';
  return null;
}

function 이어하기지시문(원래, 앞글) {
  const 붙일 = 앞글 ? `\n\n[앞 워커의 마지막 글]\n${앞글.length > 앞글최대 ? 앞글.slice(-앞글최대) : 앞글}` : '';
  return `${이어하기머리말}${붙일}\n\n[원래 지시]\n${원래}`;
}

/** 차례 표시 — 숫자는 보드 값이다(낡을 수 있다). */
const 표시 = a => {
  const 값 = [];
  if (a.사용률 != null) 값.push(`보드 ${a.사용률}%`);
  if (a.세션사용률 != null && a.세션사용률 >= 100) 값.push(`5시간 ${a.세션사용률}%`);
  return `${a.이름}${값.length ? `(${값.join(', ')})` : ''}`;
};

// 종료 3으로 셀 수 있는 걸림(반대 증거가 있다). 그 밖(확인실패 · 권한 · 속도)은 모든 계정이 막혔다고 말하지 못하게 한다.
// 소진 · 키오류는 무료 API 크레딧 키의 걸림이다(구독 고정은 건드리지 않는다).
const 막힌종류 = new Set(['한도', '종량제', '인증', '로그인', '소진', '키오류']);
/** 반복 뒤 한 곳에서 종료 코드를 가른다 — 성공이 없을 때만 부른다. 걸림들은 [{ 이름, 종류, 사유 }]. */
function 끝코드(걸림들, { 세션 = null } = {}) {
  const 모름 = 걸림들.filter(x => !막힌종류.has(x.종류));
  if (모름.length) {
    const 까닭 = 모름.map(x => `${x.이름} ${x.종류}`).join(', ');
    process.stderr.write(`[오푸스워커] 계정 ${모름.length}개는 구독 상태를 확인하지 못했다(${까닭}) · 확인하지 못한 계정이 있어 모든 계정이 한도라고 말할 수 없다\n`);
    return 1;
  }
  process.stderr.write(세션 ? '[오푸스워커] 세션을 가진 계정이 한도 · 종량제 · 인증 문제로 막혔다(다른 계정에는 그 세션이 없다)\n' : '[오푸스워커] 모든 계정이 한도 · 종량제 · 인증 문제로 막혔다\n');
  return 3;
}

const 알림 = 글 => process.stderr.write(`[오푸스워커] ${글}\n`);

/**
 * auto 모드에서 원격을 시도하기 전에 이 PC로 돌 까닭(네트워크 · SSH 없이 알 수 있는 것) — 까닭 글 또는 { 원격, 저장소 }.
 * 원래글(지시문 본문)은 10 MiB 초과 미디어 예외가 지시문에 언급된 파일을 건너뛰지 않게 하는 데 쓴다(없으면 언급 없음으로 본다).
 */
function 원격전확인(옵션, env, 덧, 원래글 = '') {
  if (옵션.세션) return '--resume 세션은 이 PC에서 실행한다';
  if (env.SYNK_일꾼 === '끔') return 'SYNK_일꾼=끔 · 이 PC에서 실행한다';
  const 열쇠있음 = 덧.열쇠있음 || (() => fs.existsSync(path.join(os.homedir(), '.ssh', 'synk_worker')));
  if (!열쇠있음()) return '일꾼 서버 열쇠가 없어 이 PC에서 실행한다';
  const 원격 = 덧.원격 || require('./원격오푸스워커.js');
  const cwd = path.resolve(옵션.작업폴더 || process.cwd());
  const 저장소 = 원격.저장소자리(cwd);
  if (!저장소) return 'git 저장소가 아니라 이 PC에서 실행한다';
  const 원본 = 덧.원본주소 !== undefined ? 덧.원본주소 : origin주소(저장소.뿌리);
  if (!우리저장소인가(원격.공개주소(원본) || 원본)) return '일꾼 서버 대상 저장소가 아니라 이 PC에서 실행한다';
  try {
    // 원격오푸스워커가 서버를 켜기 전에 보는 길이(앞길 100자 가정)와 실제 앞길을 둘 다 본다 — 거기서 종료 2로 끝나지 않게.
    for (const 앞길 of [저장소.앞길, '가'.repeat(100)]) {
      원격.원격명령(원격.클로드명령({ 작업ID: 'c-0000000000000-00000000', 앞길, args: ['-p', '--model', 옵션.model, ...옵션.넘길], 한도초: 7200 }));
    }
  } catch { return '인자가 원격 명령 한도를 넘어 이 PC에서 실행한다'; }
  const 용량 = 미커밋용량초과(저장소.뿌리, 원격, { 원래글, 동기화경로: 옵션.동기화경로, env, ...(덧.미커밋한도 || {}) });
  if (용량.초과) return `${용량.까닭} · 이 PC에서 실행한다`;
  return { 원격, 저장소 };
}

/** 켜진 서버만 본다(켜기: false) — { 주소 } 또는 { 까닭 }. 상한을 넘기면 더 기다리지 않는다.
 * 상한을 넘기거나 어떤 까닭으로든 끝나면 조회를 AbortSignal로 끊는다 — 남은 fetch · 타이머 · ssh 자식이 프로세스 종료를 붙잡지 않게(GA4).
 * signal을 무시하는 주소얻기도 그대로 동작한다. */
async function 서버켜짐확인(일꾼서버, 상한ms) {
  const ac = new AbortController();
  const 프로브 = Promise.resolve().then(() => 일꾼서버.주소얻기({ 켜기: false, 최대기다림초: 20, signal: ac.signal }));
  프로브.catch(() => {}); // 시간 초과 뒤 늦게 오는 거절(중단 포함)을 흡수한다
  let timer = null;
  let 성공 = false;
  const 시간초과 = new Promise(resolve => {
    timer = setTimeout(() => {
      ac.abort();
      resolve({ 까닭: `${Math.round(상한ms / 100) / 10}초 안에 답이 없다` });
    }, 상한ms);
  });
  try {
    const 결과 = await Promise.race([프로브.then(주소 => (주소 ? { 주소 } : { 까닭: '꺼져 있다' })), 시간초과]);
    성공 = Boolean(결과.주소);
    return 결과;
  } catch (e) {
    return { 까닭: 짧게(e?.message || e, 120) };
  } finally {
    clearTimeout(timer);
    if (!성공) ac.abort();
  }
}

/**
 * 덧(시험용): { 원래글, 원격, 원격덧, 일꾼서버, 열쇠있음, 원본주소, 미커밋한도, 프로브상한ms, 잠금대기초, 실행로컬, 장부파일, 장부강제 }.
 * 덧(원격오푸스워커 직접 호출의 폴백 전용): { 요청모드덧: 'remote-direct', 시작ms덧 } — 장부 한 줄의 requestedMode와 원격 대기까지 합친 durationMs(GB14).
 * 라우팅 장부(3-2-2): 실행마다 runId를 내고, 실제로 지시문이 간 타깃(resolvedTarget)과 사유(reasonCode) · 종료 코드를 끝날 때 한 번만
 * .tmp/opus-routing.jsonl에 적는다. 시험 맥락(NODE_TEST_CONTEXT · SYNK_CLAUDE_BIN · 덧.장부강제 아님)과 SYNK_LOAD_GUARD=off는 경고 · 장부를 모두 생략한다.
 */
async function 실행(argv, env = process.env, 덧 = {}) {
  let 옵션;
  try { 옵션 = 인자읽기(argv); 무료크레딧.크레딧모드검사(옵션, env); }
  catch (e) { process.stderr.write(`[오푸스워커] ${e?.message || e}\n`); return e?.종료 || 2; }
  // stdin은 여기서 한 번만 읽는다 — 원격 위임과 이 PC 대체 모두 이 글을 쓴다.
  const 원본지시 = 덧.원래글 != null ? String(덧.원래글) : (옵션.지시문 ? fs.readFileSync(옵션.지시문, 'utf8').replace(/^﻿/, '') : fs.readFileSync(0, 'utf8'));
  if (!원본지시.trim()) throw new Error('지시문이 비었다');
  // 현장 기억 카드는 이 진입점에서 단 한 번 붙인다(원격 위임 · 폴백보다 먼저). 어떤 실패도 원본 그대로 간다(Fail-Open · 180ms 상한).
  // 표식(SYNK_WORKER_MEMORY_INJECTED)은 판정에만 쓰고 이 뒤의 env에서 지운다 — claude 자식이 부르는 다음 워커까지 주입을 막지 않게.
  const 기억 = await 워커기억주입.prepareWorkerPrompt({ prompt: 원본지시, command: 'opus-worker', files: 옵션.동기화경로 || [], env,
    disable: 옵션.기억안함, force: Boolean(덧.기억주입강제), ...(덧.기억주입덧 || {}) });
  const 원래 = 기억.injected ? 기억.prompt : 원본지시;
  if (기억.injected) process.stderr.write(`[오푸스워커] 현장 기억 카드 ${기억.cardIds.length}장 주입 (${기억.elapsedMs}ms · ${기억.cardIds.join(', ')})\n`);
  if (env && env.SYNK_WORKER_MEMORY_INJECTED != null) { env = { ...env }; delete env.SYNK_WORKER_MEMORY_INJECTED; }
  // 원격오푸스워커에 넘길 env — 이미 붙였다는 표식을 실어 원격 쪽과 그 폴백이 다시 붙이지 않게 한다.
  const 위임env = () => ({ ...env, SYNK_WORKER_MEMORY_INJECTED: '1' });
  const 모드 = 원격모드판정(옵션, env);
  // 경고 · 장부를 낼지는 local 분기보다 먼저 정한다(CA4 · A6). 시험 맥락은 env · 시험 실행기(process.env)의 NODE_TEST_CONTEXT · SYNK_CLAUDE_BIN과,
  // 가짜 실행로컬 · ssh실행을 장부파일 없이 넣은 호출이다 — 이때는 경고 · 장부를 모두 생략한다. 장부를 시험하려면 덧.장부강제: true와 함께 덧.장부파일을 준다(CB4).
  const 가드끔 = 가드꺼짐(env);
  const 시험맥락 = !덧.장부강제 && Boolean(env.NODE_TEST_CONTEXT || env.SYNK_CLAUDE_BIN || process.env.NODE_TEST_CONTEXT || (!덧.장부파일 && (덧.실행로컬 || 덧.ssh실행)));
  const 장부씀 = !시험맥락 && !가드끔;
  const runId = crypto.randomUUID();
  const 시작ms = Number.isFinite(덧.시작ms덧) ? 덧.시작ms덧 : Date.now();
  const 장부모드 = typeof 덧.요청모드덧 === 'string' && 덧.요청모드덧 ? 덧.요청모드덧 : 모드;
  let 대체상세 = 덧.대체상세 || null;
  let 최종타깃 = 'local', 최종사유 = null, 종료코드 = 1;
  const 로컬 = () => (덧.실행로컬 || 실행로컬)(옵션, 원래, env);
  // 장부 source — unspecified_local이 어느 작업 폴더(워크트리)에서 왔는지 아침점검이 보이게. 계정명 · 홈 경로는 남기지 않는다.
  const 출처덧 = () => {
    let 출처 = null;
    try { 출처 = 라우팅장부.출처태그({ 작업폴더: 옵션.작업폴더 || process.cwd(), env }); } catch { 출처 = null; }
    return 출처 ? { source: 출처 } : {};
  };
  try {
    종료코드 = await 라우팅본문();
    return 종료코드;
  } catch (e) {
    종료코드 = Number.isInteger(e?.종료) ? e.종료 : 1;
    throw e;
  } finally {
    if (장부씀 && 최종사유) {
      try {
        라우팅장부.장부기록(덧.장부파일 || 라우팅장부.기본장부파일경로(env), {
          ts: new Date().toISOString(), runId, requestedMode: 장부모드, resolvedTarget: 최종타깃, reasonCode: 최종사유,
          exitCode: 종료코드, durationMs: Date.now() - 시작ms, model: 옵션.model,
          ...(대체상세 && 최종타깃 === 'local' ? { fallbackDetail: 대체상세 } : {}),
          ...출처덧(),
        });
      } catch { /* 장부를 못 써도 워커 종료 코드는 바꾸지 않는다 */ }
    }
  }

  async function 라우팅본문() {
    if (모드 === 'local') {
      최종타깃 = 'local';
      최종사유 = 옵션.로컬사유 || (옵션.로컬 ? 'unspecified_local' : 'env-local');
      if (장부씀 && 옵션.로컬 && !옵션.로컬사유) 알림('참고: --로컬 호출에 --로컬사유가 없다(unspecified_local로 기록) · 로컬 고정 사유가 없으면 원격 우선(기본 auto)을 쓴다');
      return 로컬();
    }
    if (모드 === 'remote') {
      최종타깃 = 'remote';
      최종사유 = 'remote-forced';
      const 원격 = 덧.원격 || require('./원격오푸스워커.js');
      return await 원격.실행(기본인자조립(옵션), 위임env(), { 원래글: 원래, 장부생략: true, ...(덧.원격덧 || {}) });
    }
    // 시험 안에서는 기존 스위트와 stderr를 그대로 두려고 말없이 이 PC에서 돈다.
    if (!덧.원격 && (env.NODE_TEST_CONTEXT || env.SYNK_CLAUDE_BIN)) { 최종타깃 = 'local'; 최종사유 = 'test'; return 로컬(); }
    // 지시문을 보내기 전의 사전 확인 · 모듈 읽기 예외는 auto에서 종료 2로 죽지 않고 이 PC로 넘긴다(로컬 실행 자체는 try 밖에서 부른다).
    let 확인, 일꾼서버;
    try {
      // 큰 파일 언급 판정은 주입 전 원본 지시문으로 한다 — 현장 카드 속 예시 경로가 10 MiB 미디어 예외를 막지 않게.
      확인 = 원격전확인(옵션, env, 덧, 원본지시);
      if (typeof 확인 !== 'string') 일꾼서버 = 덧.일꾼서버 || require('./일꾼서버.js');
    } catch (e) { 확인 = `원격 사전 확인 실패(${짧게(e?.message || e, 120)}) · 이 PC에서 실행한다`; }
    if (typeof 확인 === 'string') {
      최종타깃 = 'local';
      최종사유 = 옵션.세션 ? 'resume' : 'auto-precheck';
      if (!옵션.세션) 대체상세 = 라우팅장부.대체원인(확인);
      알림(확인);
      return 로컬();
    }
    const { 원격 } = 확인;
    const 켜짐 = await 서버켜짐확인(일꾼서버, 덧.프로브상한ms ?? 25000);
    if (!켜짐.주소) {
      최종타깃 = 'local';
      최종사유 = 'auto-precheck';
      대체상세 = 'ssh_error';
      알림(`일꾼 서버가 꺼져 있거나 닿지 않아 이 PC에서 실행한다(${켜짐.까닭})`);
      return 로컬();
    }
    const 주소 = 켜짐.주소;
    알림(`일꾼 서버(${일꾼서버.서버이름 || 'synk-worker-1'})가 켜져 있어 원격으로 실행한다`);
    // 원격.실행을 여기서 감싸 이 PC로 넘기지 않는다 — 지시문을 보내기 전의 서버 문제만 원격 쪽 --로컬대체가 로컬실행으로 넘긴다.
    // 장부는 미리 remote로 적지 않는다 — 콜백이 불리면 실제 타깃은 이 PC(fallback)다(CA2 · GA10).
    최종타깃 = 'remote';
    최종사유 = 'remote';
    return await 원격.실행(['--로컬대체', ...기본인자조립(옵션)], 위임env(), {
      원래글: 원래,
      일꾼서버: { ...일꾼서버, 주소얻기: async () => 주소 },
      잠금대기초: 덧.잠금대기초 ?? (가드끔 ? 5 : 30),
      원인기록: code => { 대체상세 = code; },
      로컬실행: () => { 최종타깃 = 'local'; 최종사유 = 'fallback'; return 로컬(); },
      장부생략: true,
      ...(덧.원격덧 || {}),
    });
  }
}

/**
 * 이 PC에서 돈다(서버 우선 라우팅 전의 실행 본문) — 1단계 무료 API 크레딧 → 2단계 구독 계정(고정 · 순환) → 3단계 나머지 무료 API 크레딧.
 * 크레딧 모드(무료크레딧.크레딧모드): auto는 세 단계 모두, fallback은 2 → 3(임박 키도 3단계에서), only는 1 → 3(구독을 보지 않는다), off는 2만.
 * 구독 계정 검사(auth status)는 1단계에서 끝나지 않았을 때만 한다. 앞 단계에서 도구를 쓴 뒤 막혔으면 다음 단계도 이어하기 머리말로 받는다.
 * 덧(시험용): { fetch } — 사전 확인에 쓸 fetch.
 */
async function 실행로컬(옵션, 원래, env = process.env, 덧 = {}) {
  let 계획;
  try { 계획 = 무료크레딧.크레딧계획(옵션, env); } catch (e) { 알림(e?.message || e); return e?.종료 || 2; }
  const 걸림들 = [];
  const 이어 = { 일했음: false, 앞글: '' };
  if (계획.건너뜀.length) 알림(`무료 API 크레딧 키 건너뜀: ${계획.건너뜀.map(x => `${무료크레딧.가리기(x.이름)}(${x.까닭})`).join(', ')}`);
  // 이번 실행이 claude 자식에 넘긴 크레딧 API 키 — 뒤의 구독 시도 출력에서도 가리고, 작업 폴더에 새지 않았는지 본다(GC3 · CB1).
  const 보낸크레딧키들 = new Set();
  const 크레딧덧 = { 옵션, 원래, env, 계획, 걸림들, 이어, fetch: 덧.fetch, 보낸크레딧키들 };
  let 나머지 = 계획.나머지;
  if (계획.임박.length) {
    알림(`1단계 · 무료 API 크레딧을 구독보다 먼저 쓴다: ${계획.임박.map(무료크레딧.크레딧표시).join(' → ')}`);
    const 끝 = await 크레딧차례돌리기(계획.임박, 크레딧덧);
    if (끝 != null) return 끝;
  }
  if (계획.모드 !== 'only') {
    const 구독걸림 = [];
    const 상황 = {};
    const 끝 = await 구독차례돌리기(옵션, 원래, env, 구독걸림, 이어, 상황, 보낸크레딧키들);
    // 구독 후보 목록이 불완전하면(accounts/ 읽기 실패 등) 구독이 모두 막혔다고 말할 수 없다 — 3단계를 막고,
    // 3단계 키가 없는 기본 모드에서도 종료 3(모두 막힘)이 아니라 1(확인실패)로 끝낸다(GA9).
    // SYNK_CLAUDE_NO_ROTATE=1은 조회 실패가 아니라 계정 하나만 쓰기로 고른 것이라, 그 계정이 한도면 예전처럼 종료 3이다(3단계 관문은 그대로 막는다).
    if (상황.후보사유 && (계획.나머지.length || env.SYNK_CLAUDE_NO_ROTATE !== '1')) 구독걸림.push({ 이름: '구독목록', 종류: '확인실패', 사유: 상황.후보사유 });
    걸림들.push(...구독걸림);
    if (끝 != null) return 끝;
    const 막는까닭 = 계획.나머지.length ? 무료크레딧.삼단계막는까닭(구독걸림) : null;
    if (막는까닭) {
      알림(`3단계 무료 API 크레딧으로 넘어가지 않는다 · ${막는까닭}`);
      if (!구독걸림.length) 걸림들.push({ 이름: '구독 계정', 종류: '확인실패', 사유: 막는까닭 });
      return 끝코드(걸림들, { 세션: 옵션.세션 });
    }
  }
  if (나머지.length) {
    // 3단계 직전에 목록을 다시 읽는다 — 구독을 도는 사이 결제수단이 붙었거나 한도키로 옮겼거나 만료 · 표시된 키는 시도하지 않는다.
    const 다시 = 무료크레딧.삼단계후보조회(계획, { 뺄이름: new Set(계획.임박.map(k => k.이름)) });
    if (!다시.사용) {
      // 목록을 다시 읽지 못했다 — 쓸 키가 없다(모두 막힘)고 말할 수 없으니 확인실패로 남긴다(종료 1).
      알림(`3단계 무료 API 크레딧을 쓰지 않는다 · ${다시.까닭}`);
      걸림들.push({ 이름: '크레딧목록', 종류: '확인실패', 사유: 다시.까닭 });
    }
    나머지 = 다시.후보들;
    const 빠진 = 다시.사용 ? 계획.나머지.filter(k => !나머지.some(x => x.이름 === k.이름)) : [];
    if (빠진.length) 알림(`3단계 직전 다시 본 키 목록에서 빠진 무료 API 크레딧 키: ${빠진.map(k => 무료크레딧.가리기(k.이름)).join(', ')}`);
  }
  if (나머지.length) {
    알림(`${계획.모드 === 'only' ? '' : '3단계 · 구독 계정이 모두 막혀 '}무료 API 크레딧으로 잇는다: ${나머지.map(무료크레딧.크레딧표시).join(' → ')}`);
    const 끝 = await 크레딧차례돌리기(나머지, 크레딧덧);
    if (끝 != null) return 끝;
  }
  if (계획.모드 === 'only' && !계획.임박.length && !계획.나머지.length) 알림(`쓸 수 있는 무료 API 크레딧 키가 없다${계획.까닭 ? `(${계획.까닭})` : ''}`);
  return 끝코드(걸림들, { 세션: 옵션.세션 });
}

/** 크레딧 키 하나로 이 PC에서 한 번 돈다 — 격리 설정 폴더 · API 키만 넘기고 구독 · 클라우드 관련 환경변수는 모두 지운다. */
function 한번돌리기크레딧({ 값, 폴더, 지시문, 옵션, 후보 = null, env, 지시문보내기직전, 비밀들 = [값] }) {
  const cwd = 옵션.작업폴더 || process.cwd();
  // 하위 에이전트도 본 모델로 돈다(에이전트 정의의 model: fable보다 우선 · FORCE).
  const 자식env = { ...자식환경(env, 폴더), ANTHROPIC_API_KEY: 값, ...무료크레딧.크레딧자식환경(옵션.model) };
  const 임대자식들 = 현재임대자식들; // 검수 r5 P1-3: 이 회차 임대의 자식 집합
  const 띄우기 = (args, stdio) => {
    const { command, argv, verbatim } = claude명령(args, env);
    // 크레딧 자식도 등록한다 — 종료 신호 · 일반 종료의 반납 전에 끝난 것을 확인한다(검수 r4 병합 P1-2).
    return 자식등록(spawn(command, argv, { env: 자식env, cwd, stdio, windowsHide: true, windowsVerbatimArguments: Boolean(verbatim) }), 임대자식들);
  };
  return 무료크레딧.한번돌리기크레딧({ 띄우기, 지시문, 옵션, 후보, 비밀들: [...new Set([값, ...비밀들])], ...(지시문보내기직전 ? { 지시문보내기직전 } : {}) });
}

const 키검사최대 = 5 * 1024 * 1024;
/**
 * 작업 폴더(git 저장소일 때만)의 바뀐 · 미추적 일반 파일(5 MiB 이하) 가운데 키들 가운데 하나라도 바이트 그대로 든 파일의 저장소 기준 경로(CB1).
 * git 저장소가 아니거나 git을 부르지 못하면 빈 목록이다. 경로는 부르는 쪽이 가려서 낸다.
 */
function 작업폴더키유출(cwd, 키들) {
  const 바이트들 = [...new Set(키들)].filter(k => typeof k === 'string' && k).map(k => Buffer.from(k, 'utf8'));
  if (!바이트들.length) return [];
  const 뿌리r = spawnSync('git', ['-C', cwd, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', windowsHide: true });
  if (뿌리r.error || 뿌리r.status !== 0) return [];
  const 뿌리 = String(뿌리r.stdout).trim();
  const r = spawnSync('git', ['-C', 뿌리, 'status', '--porcelain=v1', '-z', '--untracked-files=all'], { encoding: 'buffer', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) return [];
  const 조각 = r.stdout.toString('utf8').split('\0');
  const 든 = [];
  for (let i = 0; i < 조각.length; i++) {
    const 줄 = 조각[i];
    if (줄.length < 4) continue;
    const xy = 줄.slice(0, 2), rel = 줄.slice(3);
    if (xy[0] === 'R' || xy[0] === 'C') i++; // 이름 바꾸기 · 복사는 다음 조각이 옛 이름이다
    if (xy === 'D ' || xy === ' D' || xy === 'DD') continue;
    const 파일 = path.join(뿌리, rel);
    let st;
    try { st = fs.lstatSync(파일); } catch { continue; }
    if (!st.isFile() || st.size > 키검사최대) continue;
    let buf;
    try { buf = fs.readFileSync(파일); } catch { continue; }
    if (바이트들.some(k => buf.includes(k))) 든.push(rel);
  }
  return 든;
}

/**
 * 크레딧 후보를 차례로 돈다 — 끝났으면 종료 코드, 모두 막혔으면 null(다음 단계로).
 * 사전 확인(1토큰 Haiku)에서 크레딧 부족은 소진, 401은 키오류 표시를 남긴다. 실행 중 크레딧 부족 · 401도 같은 표시를 남기고 다음 후보로,
 * 429 · 속도 제한은 표시 없이 다음 후보로 넘긴다. 지시문을 보낸 실행은 result.total_cost_usd를 사용 기록에 남긴다. 고정 계정은 건드리지 않는다.
 */
async function 크레딧차례돌리기(후보들, { 옵션, 원래, env, 계획, 걸림들, 이어, fetch: 보낼것, 보낸크레딧키들 = new Set(), 임대준비 = 로컬임대준비 }) {
  // 로컬 무료 API 크레딧 키도 공용 계정 임대 장부에 credit:<키 이름>으로 건다(검수 r4 병합 P1-2): 다른 로컬 · 원격 슬롯이 빌린 키는 건너뛰고,
  // 실행이 끝나면(일반 · 신호 종료 모두) 구독 계정과 같은 길로 반납하거나 격리한다.
  const 임대 = 임대준비(임대DB경로결정(env), env);
  try {
    return await 크레딧차례본문(후보들, { 옵션, 원래, env, 계획, 걸림들, 이어, fetch: 보낼것, 보낸크레딧키들, 임대 });
  } finally { 임대.끝(); }
}
/** 크레딧 임대 후보 꼴 — 원격오푸스워커.크레딧후보와 같은 열쇠(credit:<키 이름>)가 나온다. 키 값은 담지 않는다. */
const 크레딧임대후보 = 후보 => ({ 이름: `API ${무료크레딧.가리기(후보.이름)}`, configDir: null, folder: null, 크레딧: { 이름: 후보.이름 } });
async function 크레딧차례본문(후보들, { 옵션, 원래, env, 계획, 걸림들, 이어, fetch: 보낼것, 보낸크레딧키들, 임대 }) {
  let 폴더 = null;
  for (const 후보 of 후보들) {
    const 이름 = `API ${무료크레딧.가리기(후보.이름)}`;
    if (임대.신호종료중) return 1;
    let 빌림;
    try { 빌림 = 임대.빌리기(크레딧임대후보(후보)); } catch (e) {
      알림(`계정 임대 장부를 쓰지 못해 ${이름}을 쓰지 않고 멈춘다(${짧게(무료크레딧.가리기(e?.message || e), 160)}) · 임대 없이 돌지 않는다`);
      return 1;
    }
    if (!빌림) {
      걸림들.push({ 이름, 종류: '임대중', 사유: '다른 로컬 · 원격 슬롯이 빌려 쓰는 키' });
      continue;
    }
    try {
    if (!폴더) {
      try { 폴더 = 무료크레딧.크레딧설정폴더준비(env, 계획.경로); } catch (e) {
        알림(`무료 API 크레딧을 쓰지 않는다 · ${무료크레딧.가리기(e?.message || e)}`);
        걸림들.push({ 이름, 종류: '확인실패', 사유: '크레딧 설정 폴더를 쓸 수 없다' });
        return null;
      }
    }
    const 확인 = await 무료크레딧.키사전확인(후보, 계획.경로, 보낼것 ? { fetch: 보낼것 } : {});
    if (!확인.됨) {
      알림(`${이름} 건너뜀 · 사전 확인 ${확인.종류}(${무료크레딧.가리기(확인.사유)})`);
      걸림들.push({ 이름, 종류: 확인.종류, 사유: 확인.사유 });
      continue;
    }
    const 지시문 = 이어.일했음 ? 이어하기지시문(원래, 이어.앞글) : 원래;
    알림(`무료 API 크레딧 ${무료크레딧.크레딧표시(후보)}로 시도${이어.일했음 ? ' · 이어하기' : ''}`);
    // initialize를 기다리는 사이 결제수단있음 · 한도키 이동 · 워커제외 · 만료 · 키 교체가 생겼으면 지시문을 보내지 않고 이 키만 건너뛴다(확인실패).
    // 실제 스폰에 넘긴 후보(사전 확인 뒤 다시 읽어 1토큰 확인 비용까지 뺀 남은한도USD)와 대조한다 — 그 뒤 프로모 전환 · 남은 상한 감소를 잡는다(GA2).
    const 띄울후보 = 확인.후보 || 후보;
    const 실행ID = 띄울후보.프로모소진 ? crypto.randomUUID() : null;
    const 지시문보내기직전 = () => {
      const 걸림 = 무료크레딧.지시문직전키확인(띄울후보, 계획.경로);
      if (걸림) return 걸림;
      if (실행ID && !무료크레딧.프로모실행예약(계획.경로, { 키이름: 띄울후보.이름, 키지문: 띄울후보.지문, model: 옵션.model, 어디: 'local', 실행ID })) {
        return { 종류: '확인실패', 사유: '프로모소진키 실행 전 사용 기록 예약에 실패해 지시문을 보내지 않는다' };
      }
      return null;
    };
    보낸크레딧키들.add(확인.값); // 자식을 띄우기 전에 센다 — 실패해도 자식 환경에 닿았을 수 있다
    // 「프로모소진키」는 사전 확인 뒤 다시 읽은 후보의 남은한도USD로 --max-budget-usd를 건다.
    const r = await 한번돌리기크레딧({ 값: 확인.값, 폴더, 지시문, 옵션, 후보: 띄울후보, env: 임대.자식환경(env), 지시문보내기직전, 비밀들: [...보낸크레딧키들] });
    // 신호로 끝나는 길에서도 비용을 먼저 남긴다(GA5 · r2 GA10) — 사후 기록이 실패해도 실행 전 예약 줄이 남아 다음 실행이 자동 차단된다.
    if (r.지시문보냄 || r.비용USD != null) {
      const 기록됨 = 무료크레딧.크레딧비용기록(계획.경로, { 키이름: 후보.이름, 키지문: 후보.지문, model: 옵션.model, 비용USD: r.비용USD, 어디: 'local', ...(실행ID ? { 실행ID } : {}) });
      if (!기록됨 && 띄울후보.프로모소진) 알림(`경고 · ${이름} 실행 비용을 사용 기록에 남기지 못했다 · 실행 전 예약 줄이 남아 다음 실행부터 안전상한 보호로 자동 차단된다`);
    }
    if (임대.신호종료중) return 1;
    if (r.session_id) 알림(`session_id ${r.session_id}`);
    const 이어받기 = () => { if (r.도구수 > 0) { 이어.일했음 = true; if (r.마지막글) 이어.앞글 = r.마지막글; } };
    if (r.막힘 && !r.지시문보냄) {
      알림(`${이름} 건너뜀 · 지시문을 보내기 전 ${r.막힘}(${r.막힘사유})`);
      걸림들.push({ 이름, 종류: r.막힘, 사유: r.막힘사유 });
      continue;
    }
    if (r.막힘) {
      알림(`${이름} 실행 중단 · ${r.막힘}(${r.막힘사유}) · 도구 호출 ${r.도구수}번 · 곧바로 다음 후보로`);
      걸림들.push({ 이름, 종류: r.막힘, 사유: r.막힘사유 });
      이어받기();
      continue;
    }
    if (!r.is_error && r.code === 0 && r.결과 != null) {
      // claude의 도구가 환경의 API 키를 작업 폴더 파일에 남겼으면 성공으로 넘기지 않는다(CB1 · 키 원문은 내지 않는다).
      const 키든 = 작업폴더키유출(옵션.작업폴더 || process.cwd(), [...보낸크레딧키들]);
      if (키든.length) {
        알림(`🔴 ${이름} 실행 뒤 작업 폴더 파일에 넘긴 API 키가 들어 있다 · 그 파일을 지우거나 고친 뒤 키를 교체한다: ${키든.map(p => 무료크레딧.가리기(p, [...보낸크레딧키들])).join(', ')}`);
        return 1;
      }
      process.stdout.write(`${무료크레딧.가리기(r.결과, [...보낸크레딧키들])}\n`);
      알림(`완료 · ${이름}${r.비용USD != null ? ` · 비용 $${r.비용USD.toFixed(4)}` : ''}`);
      return 0;
    }
    const 종류 = 무료크레딧.크레딧막힘종류(r);
    if (!종류) {
      const 사유 = [r.결과, r.오류배열, r.남은글].filter(Boolean).join('\n');
      알림(`${이름}에서 크레딧 아닌 실패(종료 ${r.code}) · 다음 후보로 넘기지 않는다\n${짧게(무료크레딧.가리기(사유, [...보낸크레딧키들]), 2000)}`);
      return r.code || 1;
    }
    const 실제소진표시 = 종류 === '키오류'
      || (종류 === '소진' && (!r.예산초과 || 무료크레딧.예산초과소진표시인가(띄울후보, 계획.경로)));
    if (실제소진표시) 무료크레딧.키표시(후보, 종류, 계획.경로);
    알림(`${이름} ${종류 === '소진' ? (실제소진표시 ? '크레딧 소진' : '옛 예산 상한 도달(한도 상향으로 소진 표시 생략)') : 종류 === '키오류' ? '키 인증 실패' : '속도 제한'} · 도구 호출 ${r.도구수}번 · 곧바로 다음 후보로`);
    걸림들.push({ 이름, 종류, 사유: null });
    이어받기();
    } finally { await 임대.놓기확인(); }
  }
  return null;
}

/**
 * 2단계 — 이 PC의 구독 계정으로 돈다(예전 실행로컬 본문). 끝났으면 종료 코드, 모든 계정이 막혔으면 null(걸림들에 쌓는다).
 * 상황.후보사유에는 구독 후보 목록이 불완전한 까닭을 남긴다(3단계 관문이 본다).
 */
async function 구독차례돌리기(옵션, 원래, env, 걸림들, 이어, 상황 = {}, 보낸크레딧키들 = new Set(), { 임대준비 = null } = {}) {
  const cwd = 옵션.작업폴더 || process.cwd();
  // 고정 계정 — --resume · --100포함 · SYNK_CLAUDE_NO_ROTATE=1에서는 읽지도 쓰지도 않는다.
  // 계정 검사보다 먼저 읽는다. 검사하는 동안 다른 워커가 새로 고정한 세대를 낡은 검사 결과로 지우지 않기 위해서다.
  const 고정파일 = (옵션.세션 || 옵션.소진포함) ? null : 고정파일경로(env);
  let 고정 = 고정계정읽기(고정파일);
  // --resume은 그 세션이 있는 계정만 쓰므로, 구독이 끝난 계정에 있어도 못 찾았다고 하지 않게 모두 본다.
  const 검사 = 계정검사(env, { cwd, ...(옵션.세션 ? { 끝남믿는: 0 } : {}) });
  if (검사.후보사유) process.stderr.write(`[오푸스워커] 후보 목록이 완전하지 않을 수 있다 · ${검사.후보사유}\n`);
  if (검사.끝난들.length) process.stderr.write(`[오푸스워커] 구독이 끝난 계정 제외: ${검사.끝난들.join(', ')}\n`);
  상황.후보사유 = 검사.후보사유 || null;
  for (const a of 검사.filter(x => x.상태 === '인증')) process.stderr.write(`[오푸스워커] 계정 ${a.이름} 건너뜀 · ${a.사유}\n`);
  const 중복 = 검사.filter(x => x.상태 === '중복');
  if (중복.length) process.stderr.write(`[오푸스워커] 같은 계정 중복 제외: ${중복.map(a => a.이름).join(', ')}\n`);

  // 계정마다 끝난 종류를 모아 반복 뒤 한 곳에서 종료 코드를 가른다. 처음 auth status의 걸림도 함께 센다.
  if (고정) {
    const 후보 = 검사.find(a => 고정자리일치(고정, a));
    // 로그인이 풀린 폴더는 email이 비어 고정일치가 거짓이 되므로 앞 고정 스냅샷으로 지운다.
    if (고정낡음(고정, 후보, 검사.후보사유)) { 고정계정지우기(고정파일, 후보, { 앞고정: 고정 }); 고정 = null; }
  }
  let 차례;
  if (옵션.세션) {
    const 가진들 = 검사.filter(a => 세션있음(a.configDir, 옵션.세션));
    if (!가진들.length) { process.stderr.write(`[오푸스워커] 세션 ${옵션.세션}을 가진 계정을 찾지 못했다 · 실행하지 않는다\n`); return 2; }
    if (가진들.length > 1) {
      process.stderr.write(`[오푸스워커] 세션 ${옵션.세션}이 여러 계정 폴더에 있다(${가진들.map(a => a.이름).join(', ')}) · 임의로 고르지 않는다. `
        + '재개할 폴더를 CLAUDE_CONFIG_DIR=<그 계정 폴더>와 SYNK_CLAUDE_NO_ROTATE=1로 정해 다시 부른다\n');
      return 2;
    }
    const 가진 = 가진들[0];
    if (가진.상태 === '인증') { process.stderr.write(`[오푸스워커] 세션을 가진 계정 ${가진.이름}이 구독 인증이 안 된다(${가진.사유}) · 실행하지 않는다\n`); return 2; }
    // 보드 숫자로 미리 끝내지 않는다 — 그 계정도 아래 실시간 점검을 거친다.
    차례 = [가진];
    process.stderr.write(`[오푸스워커] 세션 ${옵션.세션} · 그 세션을 가진 계정 ${가진.이름}으로만 돈다\n`);
  } else {
    for (const a of 검사.filter(x => x.상태 === '인증')) 걸림들.push({ 이름: a.이름, 종류: a.인증종류 || '인증', 사유: a.사유 });
    차례 = 계정차례(env, { 검사, 고정 });
    if (고정 && 차례.length && 고정일치(고정, 차례[0])) process.stderr.write(`[오푸스워커] 고정 계정 유지: ${차례[0].이름} (한도 다 닳을 때까지 계속 사용)\n`);
  }
  if (!차례.length) process.stderr.write('[오푸스워커] 돌릴 수 있는 구독 계정이 없다\n');
  else process.stderr.write(`[오푸스워커] 계정 차례: ${차례.map(표시).join(' → ')}\n`);
  // 고정과 임대는 따로다 — --resume · --100포함은 고정만 건너뛰고, 임대 장부 자리는 고정 파일 유무와 상관없이 정한다(P1-5).
  // 임대준비는 시험이 장부 조회 사이에 끼어들 때만 준다.
  const 임대 = 임대준비 ? 임대준비(임대DB경로결정(env), env) : 로컬임대준비(임대DB경로결정(env), env);
  try {
  let 이번차례 = 차례;
  // 빈 계정을 먼저 다 본 뒤(공유차례 거짓), 남은 것이 다른 작업이 쥔 계정뿐이면 같이 쓸 수 있는 계정만 한 번 더 돈다(공유차례 참).
  let 공유차례 = false;
  let 기다릴계정 = [];
  for (;;) {
  const 임대중계정 = [];
  const 빌려쓴 = new Set();
  let 번째 = 0;
  for (;;) {
    // 종료 신호를 받았으면 다음 계정을 빌리거나 새 자식을 띄우지 않는다(신호 정리기가 남은 자식과 임대를 맡는다).
    if (임대.신호종료중) return 1;
    // 다른 로컬 회차나 원격 빌드가 빌려 쓰는 계정은 건너뛴다 — 고정은 그대로 두어 그 작업이 끝나면 다시 이 계정으로 돌아온다.
    // 임대 장부를 쓰지 못하면 임대 없이 돌지 않고 멈춘다(fail-closed · P1-5).
    let 계정;
    if (!공유차례) {
      if (번째 >= 이번차례.length) break;
      계정 = 이번차례[번째++];
      let 빌림;
      try { 빌림 = 임대.빌리기(계정); } catch (e) {
        process.stderr.write(`[오푸스워커] 계정 임대 장부를 쓰지 못해 계정 ${계정.이름}을 쓰지 않고 멈춘다(${짧게(e?.message || e, 160)}) · 임대 없이 돌지 않는다\n`);
        return 1;
      }
      if (!빌림) { 임대중계정.push(계정); continue; }
    } else {
      // 공유 차례: 아직 이번 차례에 써 보지 않은 남은 후보 전체를 한 번에 넘긴다(GA1) — 장부 잠금 안에서 그 사이 비어 버린 계정이 있으면
      // 그 계정을 단독으로 빌리고, 하나도 없을 때만 같이 쓸 계정에 끼어든다. 빌릴 것이 없으면 공유 차례를 끝낸다.
      const 남은 = 기다릴계정.filter(a => !빌려쓴.has(a));
      if (!남은.length) break;
      try { 계정 = 임대.공유빌리기(남은); } catch (e) {
        process.stderr.write(`[오푸스워커] 계정 임대 장부를 쓰지 못해 계정(${남은.map(a => a.이름).join(', ')})을 쓰지 않고 멈춘다(${짧게(e?.message || e, 160)}) · 임대 없이 돌지 않는다\n`);
        return 1;
      }
      if (!계정) break;
      번째++;
    }
    빌려쓴.add(계정);
    try {
    const 지시문 = 이어.일했음 ? 이어하기지시문(원래, 이어.앞글) : 원래;
    process.stderr.write(`[오푸스워커] ${번째}/${공유차례 ? 기다릴계정.length : 이번차례.length}번째 시도 · 계정 ${계정.이름}${이어.일했음 ? ' · 이어하기' : ''}\n`);
    // 이 시도에서 내가 알고 있는 고정 세대(pinId) — 내가 새로 만든 세대(저장.새로)만 내 시도에 묶어, 저장 직전 다른 워커가 만든 같은 계정 세대는 넘겨받지 않는다.
    let 시도고정 = 고정 && 고정일치(고정, 계정) ? 고정 : null;
    const 지시문보냄직후 = 고정파일 ? () => {
      const 저장 = 고정계정저장결과(고정파일, 계정);
      if (저장?.새로) {
        시도고정 = 저장.고정;
        process.stderr.write(`[오푸스워커] 고정 계정 설정: ${계정.이름}\n`);
      }
    } : null;
    // 확실한 막힘(한도 · 종량제 · 인증 · 로그인)에서만 고정을 비운다 — 비워졌을 때만 다음 후보가 새로 고정된다.
    const 고정비우기 = 종류 => { if (고정파일 && 막힌종류.has(종류) && 시도고정) 고정계정지우기(고정파일, 계정, { 앞고정: 시도고정 }); };
    const r = await 한번돌리기({
      계정, 지시문, 옵션, env: 임대.자식환경(env), 지시문보냄직후, 비밀들: [...보낸크레딧키들],
      인증옵션: 자격파일있음(계정폴더(계정, env)) ? {
        ownLeaseId: [임대.지금?.leaseId, env.SYNK_OPUS_PARENT_LEASE_ID].filter(Boolean), legacyLeaseDbPath: 임대.db,
      } : undefined,
    });
    if (임대.신호종료중) return 1;
    if (r.session_id) process.stderr.write(`[오푸스워커] session_id ${r.session_id}\n`);
    if (r.막힘 && !r.지시문보냄) {
      process.stderr.write(`[오푸스워커] 계정 ${계정.이름} 건너뜀 · 지시문을 보내기 전 ${r.막힘}(${r.막힘사유})\n`);
      걸림들.push({ 이름: 계정.이름, 종류: r.막힘, 사유: r.막힘사유 });
      if (r.막힘 !== '한도') 끝남확인적기(계정.configDir); // 한도를 돌려준 계정은 살아 있는 구독이다
      고정비우기(r.막힘);
      continue;
    }
    if (r.막힘) {
      process.stderr.write(`[오푸스워커] 계정 ${계정.이름} 실행 중단 · ${r.막힘}(${r.막힘사유}) · 도구 호출 ${r.도구수}번${옵션.세션 ? '' : ' · 곧바로 다음 계정으로'}\n`);
      걸림들.push({ 이름: 계정.이름, 종류: r.막힘, 사유: r.막힘사유 });
      고정비우기(r.막힘);
      if (r.도구수 > 0) 이어.일했음 = true;
      if (r.도구수 > 0 && r.마지막글) 이어.앞글 = r.마지막글;
      continue;
    }
    if (!r.is_error && r.code === 0 && r.결과 != null) {
      // 앞선 크레딧 워커가 키를 작업 파일에 남긴 채 429 등으로 멈췄을 수 있다(검수 r4 병합 P1-3) — 구독 성공이어도 키가 남았으면 0으로 끝내지 않는다.
      if (보낸크레딧키들.size > 0) {
        const 키든 = 작업폴더키유출(옵션.작업폴더 || process.cwd(), [...보낸크레딧키들]);
        if (키든.length) {
          알림(`🔴 계정 ${계정.이름} 실행은 끝났지만 작업 폴더 파일에 앞서 넘긴 API 키가 들어 있다 · 그 파일을 지우거나 고친 뒤 키를 교체한다: ${키든.map(p => 무료크레딧.가리기(p, [...보낸크레딧키들])).join(', ')}`);
          return 1;
        }
      }
      process.stdout.write(`${보낸크레딧키들.size ? 무료크레딧.가리기(r.결과, [...보낸크레딧키들]) : r.결과}\n`);
      process.stderr.write(`[오푸스워커] 완료 · 계정 ${계정.이름}\n`);
      return 0;
    }
    const 종류 = 막힘종류(r);
    if (!종류) {
      const 사유 = [r.결과, r.오류배열, r.남은글].filter(Boolean).join('\n');
      process.stderr.write(`[오푸스워커] 계정 ${계정.이름}에서 한도 아닌 실패(종료 ${r.code}) · 다음 계정으로 넘기지 않는다\n${짧게(사유, 2000)}\n`);
      return r.code || 1;
    }
    // 일시적 요청 속도 제한(429)은 계정 한도가 아니다 — 회전 · 고정 비우기는 예전대로 하되 걸림은 「속도」로 남겨 3단계로 넘어가지 않게 한다.
    const 걸림종류 = 무료크레딧.구독속도제한인가(r) ? '속도' : 종류;
    process.stderr.write(`[오푸스워커] 계정 ${계정.이름} ${걸림종류 === '속도' ? '요청 속도 제한(429)' : 종류} 문제 · 도구 호출 ${r.도구수}번${옵션.세션 ? '' : ' · 곧바로 다음 계정으로'}\n`);
    걸림들.push({ 이름: 계정.이름, 종류: 걸림종류, 사유: null });
    고정비우기(종류);
    if (r.도구수 > 0) 이어.일했음 = true;
    if (r.도구수 > 0 && r.마지막글) 이어.앞글 = r.마지막글;
    } finally { await 임대.놓기확인(); }
  }
  if (!공유차례) {
    기다릴계정 = 임대중계정;
    // 같이 쓸(또는 그 사이 비어 버린) 계정이 있는지 본다 — 장부를 읽지 못하면 빈 목록으로 삼키지 않고 멈춘다(GA6 · fail-closed).
    let 같이 = [];
    try { 같이 = 기다릴계정.length ? 임대.같이쓸차례(기다릴계정) : []; } catch (e) {
      process.stderr.write(`[오푸스워커] 계정 임대 장부를 읽지 못해 계정(${기다릴계정.map(a => a.이름).join(', ')})을 같이 쓸지 정하지 않고 멈춘다(${짧게(e?.message || e, 160)}) · 임대 없이 돌지 않는다\n`);
      return 1;
    }
    if (같이.length) { 공유차례 = true; continue; }
  } else {
    기다릴계정 = 기다릴계정.filter(a => !빌려쓴.has(a));
    공유차례 = false;
  }
  const 임대중계정들 = 기다릴계정;
  if (!임대중계정들.length) break;
  // 남은 임대가 오직 나를 부른 부모(SYNK_OPUS_PARENT_LEASE_KEY)뿐이면 기다려도 풀리지 않는다 — 곧바로 끝낸다(P1-18).
  if (임대.부모교착(임대중계정들)) {
    process.stderr.write(`[오푸스워커] SELF_PARENT_LEASE_DEADLOCK · 남은 계정(${임대중계정들.map(a => a.이름).join(', ')})을 이 워커를 부른 부모 작업이 쥐고 있어 기다리지 않고 끝낸다(부모 세션 안에서 직접 진행한다)\n`);
    return 1;
  }
  if (!(await 임대.기다리기())) {
    process.stderr.write(`[오푸스워커] 계정 ${임대중계정들.length}개(${임대중계정들.map(a => a.이름).join(', ')})는 다른 로컬 회차나 원격 빌드가 빌려 쓰는 중이라 쓰지 못했다 · `
      + '모든 계정이 한도라고 말할 수 없어 종료 1로 끝낸다\n');
    return 1;
  }
  process.stderr.write(`[오푸스워커] 빌려 쓰는 중이던 계정을 다시 본다: ${임대중계정들.map(a => a.이름).join(', ')}\n`);
  이번차례 = 임대중계정들;
  }
  return null;
  } finally { 임대.끝(); }
}

/**
 * 임대 장부 자리의 단일 정본(검수 r3 P1-4) — 일반 워커 · --resume · --100포함 · SYNK_CLAUDE_NO_ROTATE=1(CLAUDE_CONFIG_DIR로 계정 하나를 고른 실행)이
 * 모두 이 함수 하나로 같은 공용자리(구독 폴더가 없으면 일반 워커가 쓰는 홈 대체 ~/.claude/opus-worker-active.sqlite까지 똑같이)를 쓴다.
 * 고정 표(pin) 유무와 상관없다. 임대를 끄는 것은 오직 명시 SYNK_OPUS_NO_LEASE=1(과 공용자리를 정할 수 없는 시험)뿐이다.
 */
function 임대DB경로결정(env = process.env) {
  if (env.SYNK_OPUS_NO_LEASE === '1') return null;
  const 자리 = 공용자리(env);
  return 자리 ? 계정임대.임대DB파일(자리) : null;
}
/** 옛 이름 — 임대DB경로결정과 같다. */
const 임대DB경로 = 임대DB경로결정;

/**
 * 로컬 실행의 계정 임대(tools/lib/계정임대.cjs) — { 작업ID, 빌리기(계정, { 공유 }) → 빌렸거나 임대를 안 쓰면 true · 남이 쓰면 false(장부 오류는 던진다 · fail-closed),
 * 공유빌리기(후보들) → 실제로 빌린 계정 또는 null(남은 후보 전체를 한 트랜잭션에 넘긴다 · GA1),
 * 놓기(), 기다리기() → 더 기다렸으면 true, 같이쓸차례(계정들 · 장부 오류는 던진다), 부모교착(계정들), 자식환경(env), 끝() }.
 * 임대 장부 자리(임대DB경로)가 없을 때만 임대를 쓰지 않는다.
 */
function 로컬임대준비(db, env = process.env) {
  const 작업ID = 계정임대.로컬작업ID();
  const 준대기 = String(env.SYNK_OPUS_LEASE_WAIT_SEC ?? '').trim();
  const 대기초 = 준대기 !== '' && Number.isFinite(Number(준대기)) ? Math.max(0, Number(준대기)) : (env.NODE_TEST_CONTEXT ? 0 : 300);
  const 간격ms = Number(env.SYNK_OPUS_LEASE_POLL_MS) > 0 ? Number(env.SYNK_OPUS_LEASE_POLL_MS) : 15000;
  const 마감 = Date.now() + 대기초 * 1000;
  const 쓸수있음 = Boolean(db);
  let 지금 = null;
  let 격리됨 = false;
  // 종료 신호를 받은 즉시 참(검수 r3 P1-5): 그 뒤로는 메인 루프의 finally · 끝() · exit가 임대를 놓지 못하고, 오직 단일 신호 정리기(종료정리)가
  // 등록된 모든 자식(본 실행 · 재인증 · 보조)의 종료를 확인한 뒤에만 놓는다. 본 실행 자식이 먼저 닫혀도 재인증 자식이 살아 있으면 반납하지 않는다.
  let 신호종료중 = false;
  const 반납 = () => {
    if (격리됨) return; // 자식 종료를 확인하지 못해 격리했다 — 반납하지 않는다(P1-5)
    const x = 지금;
    지금 = null;
    if (x && 현재임대자식들 === x.자식들) 현재임대자식들 = null;
    if (!x) return;
    try { 계정임대.계정임대풀기(db, x.열쇠, x.leaseId); } catch (e) { process.stderr.write(`[오푸스워커] 계정 임대를 놓지 못했다(${짧게(e?.message || e, 160)}) · 이 프로세스가 끝나면 다음 작업이 회수한다\n`); }
  };
  /** 평소의 반납(메인 루프 finally · 끝() · exit). 종료 신호 중이면 아무것도 하지 않는다 — 신호 정리기만 판단한다. */
  const 놓기 = () => { if (신호종료중) return; 반납(); };
  const 심장 = 쓸수있음 ? setInterval(() => { if (지금) { try { 계정임대.임대심장(db, 지금.열쇠, 지금.leaseId); } catch { /* 다음에 다시 */ } } }, 계정임대.임대심장간격ms) : null;
  심장?.unref?.();
  // 종료 신호: 실행 중인 자식 claude(트리)를 먼저 끄고 끝난 것을 확인한 뒤 임대를 반납한다(P1-6 · P3-3) — 자식이 같은 토큰을 쓰는 동안
  // 임대를 놓으면 다음 작업이 같은 계정을 곧바로 빌린다. 반납한 뒤 리스너를 떼고 같은 신호를 다시 받아 기본 동작대로 끝난다.
  let 신호중 = false;
  const 떼기 = () => { process.removeListener('SIGINT', 신호); process.removeListener('SIGTERM', 신호); process.removeListener('exit', 놓기); };
  /**
   * 종료 신호 정리 — 자식(트리)을 끄고, 끝난 것을 확인했으면 임대를 반납한다(반환 '반납').
   * 확인하지 못했으면(P1-5) 반납하지 않고 계정임대.임대격리표시로 UNCONFIRMED_CHILD_EXIT 격리를 영속 기록한다(반환 '격리') —
   * 부모가 끝나 임대 행이 회수되어도 격리 시간과 그 자식 PID가 살아 있는 동안 로컬 · 원격 누구도 그 계정을 빌리지 못한다.
   */
  async function 종료정리({ 끄기 = 자식모두끄기, 남은PID = null } = {}) {
    신호종료중 = true;
    // 끄기는 프로세스 전체(활성자식들)를 끄지만, 이 임대를 격리할지는 지금 임대의 자식들만 본다(검수 r5 P1-3).
    const 임대남은PID = 남은PID || (() => (지금 ? 집합남은PID(지금.자식들) : []));
    let 다끝남 = false;
    try { 다끝남 = (await 끄기()) === true; } catch { 다끝남 = false; }
    if (남은PID) {
      // 호출자가 남은PID를 넘겼으면 끄기 결과와 그 PID들을 함께 따른다(기존 단위 시험 호환).
    } else {
      // 기본 경로(실제 SIGINT/SIGTERM): 전역 끄기 결과가 아니라 오직 지금 임대의 자식 집합에 산 자식이 남았는지로 가른다(검수 Astra P1 · r5 P1-3 · Fable P2).
      // 앞 계정(A)의 남은 자식 때문에 자식모두끄기()가 false여도 지금 임대(B)의 자식이 없으면 B는 격리하지 않고 반납한다.
      // 반대로 끄기가 참이어도 이 임대의 자식이 하나라도 남았으면 확인된 종료가 아니다.
      다끝남 = !지금 || 집합남은자식들(지금.자식들).length === 0;
    }
    if (다끝남 || !지금) { 반납(); return '반납'; }
    const x = 지금;
    const pids = 임대남은PID();
    격리됨 = true;
    try {
      계정임대.임대격리표시(db, x.열쇠, { leaseId: x.leaseId, childPid: pids, reason: 계정임대.자식미확인사유, quarantineMs: 계정임대.자식미확인격리ms });
      process.stderr.write(`[오푸스워커] 종료 신호 · 자식 claude(${pids.join(', ') || 'PID 모름'})가 강제 종료 뒤에도 끝났는지 확인하지 못했다 · 임대를 놓지 않고 계정을 격리한 채 끝낸다(UNCONFIRMED_CHILD_EXIT)\n`);
    } catch (e) {
      process.stderr.write(`[오푸스워커] 종료 신호 · 자식 종료 미확인 격리를 적지 못했다(${짧게(e?.message || e, 160)}) · 임대는 놓지 않고 끝낸다(이 PID가 죽으면 다음 작업이 회수한다)\n`);
    }
    return '격리';
  }
  /**
   * 일반 종료 경로의 반납(검수 r4 P1-5): 본 실행 자식이 닫혀도 재인증 · 보조 자식이 아직 살아 있으면 곧바로 반납하지 않는다 —
   * 자식모두끄기()로 끝난 것을 확인했을 때만 반납하고('반납'), 확인하지 못하면 반납하지 않고 그 child_pid를 담아 UNCONFIRMED_CHILD_EXIT 격리를
   * 영속 기록한다('격리'). 격리한 임대는 이 회차가 더는 쥐지 않는다(다음 계정 임대의 반납은 그대로 된다). 종료 신호 중이면 신호 정리기가 맡는다.
   */
  async function 놓기확인({ 끄기, 남은, 남은PID } = {}) {
    if (신호종료중) return '신호';
    if (!지금) return '없음';
    // 따로 넘기지 않은 기본값은 전역 활성자식들이 아니라 지금 임대의 자식들로 본다(검수 r5 P1-3):
    // 앞 계정 격리 때 남은 자식이 다음 계정의 반납을 막거나 다음 계정까지 격리하지 않게.
    const 대상 = 지금.자식들;
    끄기 = 끄기 || (() => 집합끄기(대상));
    남은 = 남은 || (() => 집합남은자식들(대상));
    남은PID = 남은PID || (() => 집합남은PID(대상));
    if (!남은().length) { 반납(); return '반납'; }
    let 다끝남 = false;
    try { 다끝남 = (await 끄기()) === true; } catch { 다끝남 = false; }
    if (신호종료중) return '신호';
    if (다끝남 && !남은().length) { 반납(); return '반납'; }
    const x = 지금;
    if (!x) return '없음';
    const pids = 남은PID();
    지금 = null; // 반납하지 않는다 — 격리 기록과 child_pid가 그 계정을 막는다
    if (현재임대자식들 === x.자식들) 현재임대자식들 = null;
    try {
      계정임대.임대격리표시(db, x.열쇠, { leaseId: x.leaseId, childPid: pids, reason: 계정임대.자식미확인사유, quarantineMs: 계정임대.자식미확인격리ms });
      process.stderr.write(`[오푸스워커] 본 실행은 끝났지만 남은 자식 claude(${pids.join(', ') || 'PID 모름'})가 끝났는지 확인하지 못했다 · 임대를 놓지 않고 계정을 격리한다(UNCONFIRMED_CHILD_EXIT)\n`);
    } catch (e) {
      process.stderr.write(`[오푸스워커] 남은 자식 종료 미확인 격리를 적지 못했다(${짧게(e?.message || e, 160)}) · 임대는 놓지 않는다(이 PID가 죽으면 다음 작업이 회수한다)\n`);
      // 장부에도 보류 격리 파일에도 차단 기록을 남기지 못했다(GA3 · GA6) — 다음 계정으로 넘어가지 않고 이 실행을 곧바로 멈춘다.
      // 부모가 끝나면 다음 워커가 임대 행의 child_pids로 남은 자식을 보고 UNCONFIRMED_CHILD_EXIT로 격리한다.
      if (e?.보류실패) {
        process.stderr.write('[오푸스워커] 격리 기록을 하나도 남기지 못해 다음 계정으로 넘어가지 않고 멈춘다(종료 1)\n');
        const 멈춤 = new Error(`격리 기록 이중 실패 · 다음 계정으로 넘어가지 않는다(${짧게(e?.message || e, 160)})`);
        멈춤.code = 'QUARANTINE_RECORD_FAILED';
        멈춤.종료코드 = 1;
        멈춤.cause = e;
        throw 멈춤;
      }
    }
    return '격리';
  }
  function 신호(sig) {
    신호종료중 = true; // 즉시 — 이 뒤로 메인 루프 finally의 놓기()는 반납하지 않는다
    if (신호중) return;
    신호중 = true;
    종료정리().catch(() => {}).finally(() => { 떼기(); process.kill(process.pid, sig); });
  }
  if (쓸수있음) { process.on('SIGINT', 신호); process.on('SIGTERM', 신호); process.on('exit', 놓기); }
  /** 빌린 임대를 지금 임대로 둔다 — 자식 집합이 바뀔 때마다(등록 · 종료) 살아 있는 자식 PID를 임대 행에 적는다(검수 Astra P1 · best-effort). */
  function 쥔임대등록(r) {
    지금 = { ...r, 자식들: new Set() };
    const 이임대 = 지금;
    이임대.자식들.상태동기화 = () => { try { 계정임대.임대자식기록(db, 이임대.열쇠, 이임대.leaseId, 집합남은PID(이임대.자식들)); } catch { /* 장부를 못 써도 실행은 이어 간다 */ } };
    현재임대자식들 = 지금.자식들;
  }
  return {
    작업ID,
    db,
    get 지금() { return 지금; },
    종료정리,
    놓기확인,
    /** 종료 신호를 받았나(검수 r3 P1-5). */
    get 신호종료중() { return 신호종료중; },
    /** 남의 산 임대가 쥔 계정이면 false, 빌렸거나 임대를 안 쓰면 true. 장부를 열거나 쓰지 못하면 던진다(fail-closed). */
    빌리기(계정, { 공유 = false } = {}) {
      if (!쓸수있음) return true;
      const r = 계정임대.계정임대잡기(db, { 후보목록: [계정], 작업ID, 슬롯: null, 원격정리가능: false, 공유, env });
      // 공유 차례의 건너뜀 까닭은 앞 차례에서 이미 남겼다.
      if (!r.계정 && 공유) return false;
      if (r.공유) process.stderr.write(`[오푸스워커] 계정 ${계정.이름} 같이 씀(${r.공유.수}/최대 ${r.공유.최대} · 보드 ${r.공유.사용률}%)\n`);
      if (!r.계정) {
        const 점유 = r.건너뛴점유?.[0] || {};
        const 누구 = 점유.작업 || '';
        if (점유.격리) process.stderr.write(`[오푸스워커] 계정 ${계정.이름} 건너뜀 · 앞 작업의 자식 claude가 끝났는지 확인되지 않아 격리 중이다(${점유.격리} · 고정은 그대로 둔다)\n`);
        else if (점유.원격정리대기) process.stderr.write(`[오푸스워커] 계정 ${계정.이름} 건너뜀 · 비정상으로 끝난 원격 작업(슬롯 ${점유.슬롯})의 서버 정리가 아직 확인되지 않았다(원격정리대기 · 고정은 그대로 둔다)\n`);
        else process.stderr.write(`[오푸스워커] 계정 ${계정.이름} 건너뜀 · 다른 ${/^local-/.test(누구) ? '로컬 회차가' : '원격 작업이'} 빌려 쓰는 중(고정은 그대로 둔다)\n`);
        return false;
      }
      쥔임대등록(r);
      return true;
    },
    /**
     * 공유 차례의 빌리기(GA1) — 남은 후보 전체를 한 번의 계정임대잡기(공유: true)에 넘긴다. 장부 쓰기 잠금 안에서 빈 계정이 하나라도 있으면
     * 그 계정을 단독으로 빌리고(「같이 씀」을 남기지 않는다), 없을 때만 같이 쓸 후보 가운데 사용률 · 임대 수 · 차례가 가장 앞인 것에 끼어든다.
     * 실제로 빌린 계정(후보들 가운데 하나)을 내고, 빌릴 것이 없으면 null. 장부 오류는 던진다(fail-closed).
     */
    공유빌리기(후보들) {
      const 목록 = (Array.isArray(후보들) ? 후보들 : []).filter(Boolean);
      if (!목록.length) return null;
      if (!쓸수있음) return 목록[0];
      const r = 계정임대.계정임대잡기(db, { 후보목록: 목록, 작업ID, 슬롯: null, 원격정리가능: false, 공유: true, env });
      if (!r.계정) return null;
      if (r.공유) process.stderr.write(`[오푸스워커] 계정 ${r.계정.이름} 같이 씀(${r.공유.수}/최대 ${r.공유.최대} · 보드 ${r.공유.사용률}%)\n`);
      쥔임대등록(r);
      return r.계정;
    },
    놓기,
    /** 자식 claude 환경 — 쥔 임대를 SYNK_OPUS_PARENT_LEASE_KEY · _ID로 넘긴다(그 안의 원격 워커가 자기 부모 교착을 0초에 가른다). */
    자식환경(base) {
      if (!지금) return base;
      return { ...base, SYNK_OPUS_PARENT_LEASE_KEY: 지금.열쇠, SYNK_OPUS_PARENT_LEASE_ID: 지금.leaseId };
    },
    /**
     * 같이 쓰기를 시도할 차례 — 첫 차례에서 건너뛴 뒤 그 사이 비어 버린 계정(점유 없음)을 원래 차례대로 맨 앞에 두고(GA4 · 빈 계정은 같이 쓰지 않고 단독으로 빌린다),
     * 그 뒤에 보드 주간 사용률을 알고 상한 이하인 같이 쓸 계정을 사용률 낮은 순(같으면 지금 임대 수 적은 순)으로 둔다.
     * 공유를 끈 설정(SYNK_OPUS_SHARE_MAX=1)이나 임대를 안 쓰는 실행이면 빈 목록(다음 기다림 뒤 첫 차례가 빈 계정을 빌린다).
     * 실제 조건(로컬끼리 · 같은 PC · 최대 · 격리)은 빌릴 때 장부 잠금 안에서 다시 본다 — 빈 계정은 공유를 청해도 계정임대잡기가 단독으로 빌린다.
     * 장부를 읽지 못하면 빈 목록으로 삼키지 않고 던진다(GA6 · 호출자가 fail-closed로 멈춘다). 격리(보류 격리 포함)가 남은 쥔 계정은 올리지 않는다.
     */
    같이쓸차례(계정들) {
      const 설정 = 계정임대.공유설정(env);
      if (!쓸수있음 || 설정.최대 <= 1 || !계정들.length) return [];
      const 점유 = 계정임대.후보점유조회(db, 계정들);
      const 빈 = 계정들.filter((a, i) => !점유[i]);
      // 지금 같은 PC의 로컬 회차만 쥔 계정만 올린다(원격이 쥔 계정은 같이 쓰지 않는다). 쥔 회차가 적은 상한(단독 1 등)도 넘지 않는다(GA2).
      const 로컬만 = x => Boolean(x?.임대들?.length) && !x.격리 && x.임대들.every(y => /^local-/.test(String(y.작업)) && y.슬롯 == null && y.호스트 === os.hostname());
      const 상한 = x => Math.min(설정.최대, ...x.임대들.map(y => y.최대 ?? 설정.최대));
      const 같이 = 계정들.map((a, i) => ({ a, i, x: 점유[i] }))
        .filter(({ a, x }) => typeof a?.사용률 === 'number' && Number.isFinite(a.사용률) && a.사용률 <= 설정.상한 && 로컬만(x) && x.임대들.length < 상한(x))
        .sort((p, q) => p.a.사용률 - q.a.사용률 || p.x.임대들.length - q.x.임대들.length || p.i - q.i).map(({ a }) => a);
      return [...빈, ...같이];
    },
    /** 건너뛴 계정들을 쥔 산 임대가 모두 이 워커를 부른 부모의 것인가(기다려도 풀리지 않는다). 장부를 못 읽으면 거짓. */
    부모교착(계정들) {
      if (!쓸수있음 || !계정들.length || !env.SYNK_OPUS_PARENT_LEASE_KEY) return false;
      // 이 워커가 그 계정에 같이 쓰기로 들어갈 수 없으면(단독 설정 · 사용률이 상한 초과이거나 모름) 부모 임대가 섞인 계정은 기다려도 풀리지 않는다(A1 · GA5).
      const 설정 = 계정임대.공유설정(env);
      const 공유가능 = 계정들.map(a => 설정.최대 > 1 && typeof a?.사용률 === 'number' && Number.isFinite(a.사용률) && a.사용률 <= 설정.상한);
      try { return 계정임대.자기부모교착(계정임대.후보점유조회(db, 계정들), env, { 단독: 설정.최대 <= 1, 공유가능 }); } catch { return false; }
    },
    async 기다리기() {
      if (!쓸수있음) return false;
      const 남은 = 마감 - Date.now();
      if (남은 <= 0) return false;
      await new Promise(r2 => setTimeout(r2, Math.min(간격ms, 남은)));
      return true;
    },
    // 종료 신호 중이면 리스너를 떼지 않는다 — 신호 정리기가 자식 종료를 확인하고 반납(또는 격리)한 뒤 스스로 뗀다.
    끝() { if (심장) clearInterval(심장); if (신호종료중) return; 놓기(); 떼기(); },
  };
}

module.exports = { 제어대기ms, 인증대기ms, 서비스제한문구, 실행, 실행로컬, 한번돌리기, 사용량으로갱신, 인자읽기, 구독차례돌리기, 크레딧차례돌리기, 크레딧임대후보, 남은자식들, 로컬임대준비, 임대DB경로, 임대DB경로결정, 공용자리, 활성자식들, 자식등록, 자식모두끄기, 남은자식PID, 집합끄기, 집합남은자식들, 집합남은PID, 원격모드판정, 우리저장소인가, 기본인자조립, 미커밋용량초과, 계정차례, 계정검사, 막힘종류, 이어하기머리말, 자식환경, 넘길인자검사, claude명령, 세션있음, 사용량점검, 꺼짐읽기, 꺼짐적기, 초기화점검, 다시인증점검, 중복열쇠, 끝코드, 고정파일경로, 고정계정읽기, 고정계정저장, 고정계정지우기, 계정지문 };

module.exports.토큰만료인가 = 토큰만료인가;
module.exports.확정인증실패 = 확정인증실패;

if (require.main === module) {
  실행(process.argv.slice(2)).then(code => { process.exitCode = code; }, e => {
    process.stderr.write(`[오푸스워커] ${e?.message || e}\n`);
    process.exitCode = Number.isInteger(e?.종료코드) ? e.종료코드 : 2; // 격리 기록 이중 실패는 1(GA3 · GA6)
  });
}
