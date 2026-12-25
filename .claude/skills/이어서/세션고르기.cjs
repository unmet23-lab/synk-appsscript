#!/usr/bin/env node
'use strict';
/**
 * 세션고르기 — 멈춘 Code 탭 세션을 고르고 대화 원문의 끝을 읽는다 (2026-10-20).
 * 2026-12-25에 /이어서는 고르지 않고 열린 세션 모두에 보내게 바뀌었고, 이 스크립트를 --자동으로 부르던 앱 예약
 * (synk-auto-resume)도 없앴다. 지금은 tools/예약멈춤.js와 tools/나라판본뜻복구.js가 원문 읽기만 가져다 쓴다. 아래의
 * /이어서와 자동 회차 이야기는 그 전의 방식이고, 그때의 규칙은 옆의 자동회차.md에 있다.
 *
 * 왜 있나: 계정 전환·사용량 한도 초기화·앱 재시작 뒤에는 일하던 세션이 한꺼번에 멈추고, 「다시 시도」 단추는
 * 계정이 바뀐 뒤 듣지 않는다(10-16~20 대화 원문: 한도 끊김 359번, 뒤이은 글 「이어서 해」 111번·「다시 시도」 82번).
 * 세션마다 치던 「이어서 해」를 한 번에 보내되, 유호님 승인·고르기를 기다리는 세션과 일부러 멈춘 세션은 가른다.
 *
 * 읽기만 한다(--자동만 자동상태 파일 하나를 쓴다):
 *   - 앱 세션 기록  <앱 데이터>/claude-code-sessions/<계정>/<조직>/local_*.json
 *                   (lastTurnCutShort·error·errorAt·postTurnSummary·turnWrapUp·spawnedFrom·lineageDetached·interruptedByQuitAt·
 *                   permissionMode·worktreePath·isStarred)
 *   - 대화 원문 끝  <CLAUDE_CONFIG_DIR 또는 ~/.claude>/projects/<폴더>/<cliSessionId>.jsonl (끝에서 1~32MB) — 끝난 모양,
 *                   마지막 응답의 문맥 크기(usage), 마지막 보고 글
 *   - 앱 로그       main.log·main1.log…(10MB마다 돌려 씀) — 마지막 로그인 줄로 지금 계정 폴더를 고르고,
 *                   세션마다 마지막 멈춤 사건(화면 Stop·컴퓨터 사용 Esc·다른 세션·앱 종료), 띄울 때의 권한 모드,
 *                   다른 세션 글을 받지 않은 때(「CLI refused input」)를 읽는다.
 *   - 워크트리      완료로 끝난 워크트리 세션만 git status·rev-list·cherry로 미커밋·미푸시를 센다(읽기만).
 * 지금 일하는 중인지는 기록에 남지 않아서, 스킬이 list_sessions의 isRunning을 --busy로 넘긴다.
 * 이 세션의 권한 모드도 스킬이 get_session("self")로 읽어 --내모드로 넘긴다.
 * 사용량 한도로 나눠 깨우지 않는다 — 깨울 세션은 한 번에 다 깨운다(11-13 유호님 「앞으로도 나눠깨우지마. 그냥 깨울것들 다 깨워
 * 시간이 제일 큰 병목이야」). 그 전에 쓰던 한도대기 칸과 미룸 파일(~/.claude/이어서_미룸.json)은 그날 뺐고, 옛 스킬 글을 읽은
 * 세션이 넘기는 --한도·--한도풀림은 받되 쓰지 않는다.
 * --받았나(4단계)는 보낸 글을 받지 못한(undelivered) 세션만 본다. 보낸 뒤의 앱 로그 줄(CLI가 떴는지·차례가 돌았는지·묶였는지),
 * 대화 원문의 대기열(queue-operation)·user·assistant 줄, 세션 기록(보관됐는지)을 3초마다 다시 읽고, 아무것도 쓰지 않는다.
 *
 * 자동 이어서(12-12): 앱 예약 작업 「synk-auto-resume」이 30분마다 --자동으로 부른다. 사용량 한도가 풀리거나 앱이 다시 켜진 뒤
 * 유호님이 세션마다 치던 「이어서 해」를 없애려고 만들었다(12-01~12 유호님이 직접 친 말 897줄 가운데 「이어서·계속」으로 시작하는
 * 말 132줄, 앱 오류 뒤 「다시 시도」 37줄. 그 앞 원문을 보면 앱 재시작 45번·사용량 한도 41번·API 오류 14번이었다).
 * 판정은 사람이 치는 /이어서와 같고, 그 위에서 자동거르기가 한도·오류·앱 재시작으로 끊긴 세션만 남긴다. 승인·업로드 검토·
 * 고르기를 기다리는 세션과 Stop·Esc로 멈춘 세션은 같은 판정으로 빠진다. 끊기지 않은 세션과 바로 보관은 사람이 칠 때 맡는다.
 *   - --self를 안 주면 이 예약의 가장 늦은 회차를, --busy를 안 주면 ~/.claude/sessions/<pid>.json에서 차례를 도는 살아 있는
 *     CLI(SYNK_CLAUDE_REGISTRY로 폴더를 바꿈)를, --내모드를 안 주면 회차 기록의 권한 모드를 쓴다. 예약 회차가 list_sessions·
 *     get_session을 부르지 않고 명령 한 번으로 고르게 한다. 앱이 켜진 지 1분이 안 됐으면 1분을 채우고 고른다.
 *   - 한도로 끊긴 세션은 원문의 초기화 시각(apiErrorParams.rate_limit_info.resetsAt) + 2분이 지나야 보낸다. 끊긴 때와 다른
 *     계정으로 바꿨으면(앱 로그의 로그인 줄) 바로 보낸다. 초기화 시각을 못 읽으면 끊긴 지 1시간 뒤에 보낸다.
 *   - 구독·로그인 오류는 계정을 바꿨을 때만, 대화 길이 같은 요청 오류는 보내지 않는다(오류갈래).
 *   - 같은 끊김(lastActivityAt이 그대로)에는 두 번까지 보내고 한 번만 알린다. 한도 아닌 끊김은 하루 네 번까지만 보낸다.
 *     자동상태 파일(<CLAUDE_CONFIG_DIR 또는 ~/.claude>/이어서_자동.json, SYNK_이어서_자동상태로 바꿈)에 적는다. --보기만이면 적지 않는다.
 *   - 출력 칸이 다르다: 깨울(보냄 수)·보냄·직접입력·보관(이 예약의 지난 회차 가운데 한도·오류로 시작하자마자 끊긴 것만)·
 *     한도대기·보낸뒤그대로·알린뒤그대로, 그리고 다루지 않은 세션의 칸별 수(그대로).
 *
 * 옮기기(12-16): 마지막 활동이 하루보다 오래된 세션은 깨우지 않고, 대화 원문에서 인계문을 뽑아 ~/.claude/이어서_인계/에 써 두고
 * start_session 값을 옮김 칸에 낸다. 스킬이 새 세션을 띄우고 옛 세션을 보관한다(아래 「옮기기」 머리말). 사람이 칠 때 쓰는 파일은
 * 인계문과 옮긴 기록(~/.claude/이어서_옮김.json) 둘이고, --보기만이면 쓰지 않는다.
 *
 *   node 세션고르기.cjs --self <local_…> --busy <id,id,…> [--전부] [--내모드 <모드>] [--내노력 <노력>] [--보기만]
 *   node 세션고르기.cjs --옮겼음 "<옛 id>=<새 id>,…"   (5단계 — 새 세션을 띄운 뒤 옮긴 기록에 적기)
 *   node 세션고르기.cjs --self <local_…> --받았나 <id,id,…> --보낸때 <ISO 시각> [--다시보낸뒤] [--상한 <초>] [--내모드 <모드>]
 *                        (4단계 — undelivered 세션이 받았는지 가르고, CLI는 떴는데 글이 들어가지 않은 세션을 다시보냄에 둔다)
 *   node 세션고르기.cjs --자동 [--self <local_…>] [--busy <id,id,…>] [--내모드 <모드>] [--보기만]
 *                        (자동 이어서 예약 회차 — 위 「자동 이어서」)
 *   node 세션고르기.cjs … --기록 <계정/조직 폴더> --원문 <projects 폴더> --로그 <logs 폴더> --지금 <ISO 시각>
 *                        (시험·점검용 — 받았나에 --지금을 주면 기다리지 않고 그 시각에 한 번만 가른다)
 *
 * 판정 순서(위가 먼저): 일하는중 → 유호님차례 → (막 움직임)일하는중 → 끊긴 세션 보냄 → 직접멈춤 → 고정 → 방금끝남 → 보관 → 오래쉼 → 보냄.
 * 승인 대기를 끊김보다 먼저 본다. 앱은 새 차례를 시작할 때 요약·마무리 상자를 지우므로(app.asar Zk→Yk)
 * 기록에 남은 대기 신호는 늘 마지막 차례의 것이다.
 * 그다음 곁 세션을 본다(보관할 세션의 곁 세션이 모두 보관 칸인지, 쉬는 부모의 곁 세션이 살아 있는지). 이어서 보낼 세션 가운데
 * 다른 세션 글을 받지 않을 세션을 직접입력으로 뺀다.
 *
 * 기대는 앱 동작(2026-10-20 Claude 데스크톱 2.42304.2.0·Claude Code 2.1.299에서 확인, 바뀌면 판정도 다시 본다):
 *   - lastTurnCutShort는 사람·다른 세션이 멈출 때와, 일하던 세션이 앱 종료로 멈출 때 켜지고 차례가 잘 끝나야 꺼진다.
 *     이 값을 켜는 app.asar tr()은 원격 기능 표지(oE) 뒤에 있다 — 표지가 꺼지면 Stop을 앱 기록으로는 못 가른다.
 *   - 계정 폴더 여러 곳을 미러가 같게 맞추므로 --self가 그 폴더에 있다는 것만으로는 지금 계정이라는 증거가 못 된다.
 *     그래서 앱 로그의 로그인 줄로 고르고, 못 찾으면 바로 보관을 끈다.
 *   - 대기 신호는 마지막 차례의 요약 기준이다. 앞 차례에서 유호님께 고르기를 청했어도 뒤 차례(곁 세션 알림 등)가
 *     그 말을 되풀이하지 않으면 신호가 사라진다 — 그때는 받는 세션이 보낼 글 1번으로 스스로 멈춘다(10-20 Fable).
 *   - 다른 세션이 보낸 글은 받는 CLI가 권한 모드 갈래(우회·묻기)를 맞춰 본다(Claude Code 2.1.299 설정 crossSessionInbound의
 *     기본값 「모드 맞춤」). 받는 쪽이 우회 모드면 앱이 보낸 쪽 갈래를 붙이고(app.asar getDeclaredSenderClass), 갈래가 다르면
 *     CLI가 승인 대기로 묶었다가 아무도 승인하지 않으면 버린다(앱 로그 「CLI refused input … without running it」).
 *     10-20 실측(보낸 쪽 자동 모드): 최상위·우회 모드 0f0c83c2·8357b95f·1e917b21·bd242992는 거절, 우회 모드 곁 세션
 *     b55cefdf·c2aadca2·d6ccc1ec는 받았다. 곁 세션이 받은 까닭은 코드에서 찾지 못했다.
 *     10-21 실측(보낸 쪽 우회 모드): 그 4개를 포함한 우회 모드 14개가 모두 받았고, 자동 모드 20개도 받았다(1개는 일하는 중이라 줄 섬).
 *   - archive_session은 쉬는 곁 세션(유호님 답을 기다리는 것·멈춘 것 포함)과 워크트리를 같이 쓰는 곁 세션까지 같이 보관하고,
 *     일하는 곁 세션은 남긴다(도구 설명, 10-20 9df9048b 보관 뒤 일하던 1f572be7이 남음). 워크트리는 지운다.
 *   - 사이드바 고정은 기록의 isStarred다. list_sessions·get_session의 pinned가 이 값을 그대로 내고(app.asar pinned:e.isStarred),
 *     핀을 한 번도 기록하지 않은 세션은 칸이 없다 — 고정 아님으로 읽는다. archive_session은 고정된 세션을 「pinned」로 거절하고,
 *     부모를 보관할 때도 고정된 곁 세션은 남긴다. 다만 그 아래 쉬는 곁 세션은 같이 보관할 목록에 넣는다(app.asar
 *     sideSessionsAtArchive, 10-21 Claude 데스크톱 3.1623 확인).
 *
 * 출력은 JSON 한 덩어리다. 칸:
 *   보냄        끊긴 세션(한도·오류·앱 재시작)과 끝난 채 쉬는 세션 — 받으면 이어 가거나, 할 일이 없으면 스스로 보관한다
 *   옮김        보냄·직접입력에 들 세션인데 마지막 활동이 하루보다 오래됐다 — 깨우지 않고 인계문으로 새 세션을 띄운 뒤 옛 세션을
 *               보관한다. 인계문(경로)과 start_session에 그대로 넘길 시작 값이 붙는다. 옮기지 못할 까닭이 있으면 원래 칸에
 *               안옮김(까닭)을 붙여 둔다
 *   직접입력    보낼 세션이지만 다른 세션 글을 받지 않는다 — 유호님이 그 세션에 직접 「이어서 해」를 쳐야 한다.
 *               이 세션이 우회 모드가 아닐 때의 최상위·우회 모드 세션(곁 세션에서 떼어 낸 세션 포함), 그리고 앱 로그에
 *               다른 세션 글을 받지 않은 줄이 있고 그 뒤 움직임이 없는 세션
 *   보관        「완료」로 끝났고 걸린 것이 없다고 확실한 세션(예약 실행·대화형 모두) — 깨우지 않고 스킬이 바로 보관한다.
 *               깨우면 대화 전체를 캐시 없이 다시 읽는다(10-20 실측 세션마다 5시간 한도 약 1%). 확실하다는 것은: 원문이 보통으로
 *               끝났고, 마지막 보고·마무리 상자·앱 요약에 남은 일·차단·미확인·유호님 할 일이 없고 끝맺음 말이 있으며,
 *               워크트리면 미커밋·미푸시가 없고, 곁 세션이 그 아래까지 모두 보관 칸이다. 하나라도 애매하거나 못 읽으면
 *               보냄으로 돌린다(잘못 보관하는 쪽이 더 나쁘다). 기록 일부를 못 읽었거나 지금 계정을 로그로 확인하지 못했으면
 *               이 칸을 비운다. 지난 /이어서가 새 세션으로 옮겼는데 보관이 거절된 옛 세션(옮긴곳)과, 하루 넘게 쉬었고 같은
 *               예약의 뒤 회차가 있는 예약 실행도 여기 든다.
 *   일하는중   --busy에 든 세션, /loop 깨우기가 걸린 세션, 원문이 90초 안에 차례 한가운데로 쓰인 세션
 *   유호님차례  유호님 지시를 기다린다는 신호(마무리 상자 needsUser, 요약 blocked·need_input, needs_action)가 있다 —
 *               승인·최종 업로드 검토·고르기 대기. 끊겼어도, --전부여도 보내지 않는다. 요약이 도구 응답·한도 풀림만 기다린다고
 *               적었으면(도구기다림말) 여기 들지 않고 그 세션의 끝난 모양대로 나뉘며, 칸에 도구기다림으로 그 글을 붙인다
 *   고정        사이드바에 고정된 세션인데 원문이 끊김 없이 끝났고 곁 세션 쪽지도 없다 — 일을 끝낸 세션이다. 깨우면 할 일 없이
 *               보관만 거절당한다. --전부여도 보내지 않고, 핀을 풀지도 보관하지도 않는다. 한도·재시작으로 끊긴 고정 세션은 보냄
 *   직접멈춤    마지막 차례를 Stop·Esc·다른 세션이 멈췄거나, 앱 표식은 멈춤인데 원문·로그로 까닭을 가를 수 없거나,
 *               앱 종료 때 권한·대화 상자를 기다리던 세션 — --전부면 보냄
 *   곁세션대기  끊기지 않았고, 이 세션이 띄운 세션(이 세션 자신 포함)이 일하는 중·이번에 깨울 대상·유호님 차례이거나,
 *               완료로 끝났지만 곁 세션이 보관 칸이 아니다 — 곁 세션이 끝나면 앱이 깨운다. 고정된 곁 세션이 있으면 계속 여기 든다
 *   방금끝남    끊김 없이 10분 안에 끝났다 — 유호님과 대화 중일 수 있어 건드리지 않는다
 *   오래쉼      마지막 활동이 7일보다 오래됐다 — --전부면 보냄
 * 보냄·직접입력에는 문맥(마지막 응답의 문맥 크기, 만 토큰)을 붙인다. 보내는 차례는 마감이 걸린 세션 → 끊긴 세션 → 최근 것이다.
 * 지금은 고른 시각이다 — 4단계 받았나의 --보낸때로 넘긴다.
 * 받았나 출력은 받음·움직임·다시보냄·전달안됨(--지금이면 기다림도)과 다음 받았나의 --보낸때로 넘길 지금이다(판정은 받았나판정 머리말).
 */

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
/* 원문 끝은 네이티브(cortex-transcript)로 먼저 읽는다. 스킬만 따로 복사한 곳에는 다리가 없으니 JS로만 읽는다. */
let 네이티브 = null;
try {
  네이티브 = require('../../../tools/lib/cortex-native-bridge.cjs');
} catch {
  네이티브 = null;
}

const 분 = 60 * 1000;
const 일 = 24 * 60 * 분;
const 만 = 10000;
const 오래기준 = 7 * 일;
const 방금기준 = 10 * 분;
/* 목록(isRunning)을 읽은 뒤 몇 초 사이에 차례가 시작되기도 한다. 앱을 껐다 켜는 데만 1분이 넘게 걸리므로
 * 이보다 최근에 쓰인 「차례 한가운데」 원문은 죽은 차례가 아니라 지금 도는 차례로 본다.
 * 재시작한 CLI가 남기는 보정 줄(No response requested.)은 끝난 차례가 분명하므로 이 규칙에서 뺀다. */
const 막움직임기준 = 90 * 1000;
/* 앱도 7일 안의 오류만 「실패」로 띄운다(app.asar Qt). 그보다 오래된 error 칸은 판정에 쓰지 않는다. */
const 오류유효 = 7 * 일;
const 한도문구 = /hit your (?:[\w-]+ )?limit|usage limit|limit reached|rate[ _-]?limit/i;
const 멈춤문구 = '[Request interrupted by user';
const 재시작문구 = 'the session ended before this call';
const 답없음문구 = /^No response requested\.?$/;
/* 원문 끝에서 메시지 줄을 찾을 때까지 읽는 범위를 늘린다. 끝까지 못 찾으면 「모름」. */
const 읽기단계 = [1, 4, 16, 32].map((mb) => mb * 1024 * 1024);
/* 네이티브 한 번에 넘기는 원문 수. 보통 한 파일에 수십 KB가 돌아온다(12-13 실측 300개 14.7MB). */
const 묶음수 = 128;
const 로그최대 = 32 * 1024 * 1024;
/* 앱 로그 한 줄 — 「2026-10-20 19:22:00 [info] 글」(시각은 이 PC 시간대, 초 단위). */
const 로그한줄 = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) \[\w+\] (.*)$/;
const 기다림상태 = new Set(['blocked', 'need_input']);
/* 앱 요약의 needs_action은 대개 유호님이 할 일이지만, 드물게 세션이 기다리던 도구를 적는다. 11-04 「새 게임: 지하철 환승 러시」는
 * 「Argon's response on the missing TOPIK II level 3-4 records」로 유호님차례에 들었는데, 실제로는 아르곤 검수 실패 알림에 답하지 못한
 * 채 끊겨 유호님이 답할 것이 없었다. 아르곤·GPT·Fable·CI·백그라운드 작업의 응답이나 한도 풀림만 기다린다고 적혔으면 유호님 차례가 아니다.
 * 승인 대기에는 보내지 않는 것이 원칙이라 좁게 잡는다 — 글머리가 도구 이름(또는 waiting on + 도구, 한도 풀림)으로 시작하고 사람이 할 일을
 * 뜻하는 말이 하나도 없을 때만이다. 놓치면 지금처럼 유호님차례에 남을 뿐이고, 잘못 보내도 보낼 글 1번이 승인으로 읽지 않게 막는다. */
const 도구이름 = String.raw`(?:아르곤|Argon|GPT|Codex|코덱스|Fable|페이블|Gemini|제미나이|CI|백그라운드(?:\s?(?:작업|명령))?|background(?:\s(?:task|job|command))?)`;
const 도구기다림꼴 = [
  /* 「Argon's response …」 「아르곤 검수 결과」 「Fable 최종 검수」 「Argon code-review result」 */
  new RegExp(
    String.raw`^${도구이름}(?:의|['’]s)?\s*(?:(?:최종|끝판|공개\s?후보|코드|code-?review|final)\s*)*(?:응답|답변?|결과|회신|검수|리뷰|responses?|repl(?:y|ies)|results?|reviews?|verdict|output)(?![가-힣A-Za-z])`,
    'i',
  ),
  /* 「waiting on Argon …」 「awaiting the CI …」 */
  new RegExp(String.raw`^(?:still\s+)?(?:(?:waiting|wait)\s+(?:on|for)|awaiting)\s+(?:the\s+)?${도구이름}(?![A-Za-z])`, 'i'),
  /* 「아르곤 검수 끝나기를 기다림」 「CI 통과 대기」 */
  new RegExp(String.raw`^${도구이름}(?![A-Za-z])[^\n]*?(?:기다림|기다리는\s?중|기다립니다|대기(?:\s?중)?)\s*[.。]?$`, 'i'),
  /* 「주간 사용 한도가 풀린 뒤 세션 재개 (…)」 — /이어서가 바로 그 일을 한다 */
  /^(?:(?:주간|5시간|세션|사용량?|이용)\s?)*한도(?:가|이)?\s?(?:풀린|풀리면|풀리고|초기화|리셋)[^\n]*?(?:재개|이어)/,
  /^(?:resume|continue)\b[^\n]*\b(?:after|once|when)\b[^\n]*\blimit\b/i,
];
const 사람이할말 =
  /유호|대표|사용자|본인|직접|승인|허락|허가|동의|골라|고르|고름|선택|결정|정하|정해|정할|판단|답하|답해|답장|답변\s?(?:하|해)|대답|알려|말하|말씀|보내|올려|로그인|가입|결제|충전|구독|인증|실행|눌러|누르|클릭|붙여|넣어|가져|열어|닫아|확인|검토\s?후|보고|보시|주세요|주시|주기|해\s?줘|\b(?:you|your|user|owner|yuho|human|person|operator|approve|approval|approved|decide|decision|choose|pick|select|confirm|press|click|log\s?in|sign\s?in|pay|payment|run|open|merge|publish|post)\b/i;

/** 앱 요약의 할 일 글이 사람 일이 아니라 도구 응답·한도 풀림을 기다린다는 말뿐인가(위 머리말). 여러 일을 적은 글(「;」)은 아니라고 본다. */
function 도구기다림말(글) {
  const s = String(글 || '').trim();
  if (!s || /[;；]/.test(s) || 사람이할말.test(s)) return false;
  return 도구기다림꼴.some((꼴) => 꼴.test(s));
}

const 우회모드 = 'bypassPermissions';
/* 자동 이어서(12-12): 앱 예약 작업 「synk-auto-resume」이 30분마다 --자동으로 부른다. 12-01~12 유호님이 Claude 세션에 직접 친 말 897줄 가운데
 * 「이어서·계속」이 132줄, 「다시 시도해 주세요」가 37줄이었고 12-05 02:23~02:25에는 스물네 세션에 몇 초 간격으로 「이어서 해」를 치셨다.
 * 자동 회차는 한도·오류·앱 재시작으로 끊긴 세션만 깨운다 — 끊김 없이 쉬는 세션과 바로 보관할 세션은 사람이 /이어서를 칠 때만 다룬다.
 * 한도로 끊긴 세션은 원문의 초기화 시각(apiErrorParams.rate_limit_info.resetsAt)이 지나야 깨운다. 그 뒤에 앱에 다시 로그인했으면
 * (계정 전환) 바로 깨운다. 같은 끊김(앱 기록의 lastActivityAt이 그대로)에는 한 번만 보내고 한 번만 알린다(자동상태 파일). */
const 자동예약 = 'synk-auto-resume';
const 한도여유 = 2 * 분;
/* 초기화 시각을 원문에서 못 읽은 한도 끊김은 이만큼 지난 뒤에 깨운다(아직 한도면 받은 세션이 곧바로 다시 끊기고, 같은 끊김으로 보지 않아 다음 회차가 또 보낸다). */
const 모르는한도기다림 = 60 * 분;
const 자동상태보관 = 8 * 24 * 60 * 분;
/* 바로 보관은 확실할 때만 한다(유호님 10-20 「품질이 제일 우선」 — 잘못 보관하는 쪽이 깨우는 쪽보다 나쁘다).
 * 앱 분류가 completed여도 마지막 보고에 남은 일이 적힌 세션이 많았다. 10-20 완료 세션 56개의 마지막 보고를 읽어 보니
 * 「CI 미확인」 「로그인 작업 미완료 — 유호님 몫으로 남겼습니다」 「공개는 아직 하지 않았습니다」 「후속 세션이 아직 작업 중」
 * 「origin CI 결과는 확인하지 않았어요 … 휴대폰에서 하실 것: 인스타 댓글 고정만 남았어요」 「보관하지 않고 그대로 둡니다」가
 * 있었다. 그래서 아래 둘을 다 볼 때만 깨끗으로 친다.
 *   끝맺음    남은 일이 없다고 밝힌 문장(「남은 일은 없습니다」 「쓸 줄이 없어서」 「보관해도 됩니다」). 「마쳤습니다」 같은 일반
 *             완료어는 끝맺음이 아니다 — 「작업을 마쳤습니다. 공개는 내일 하겠습니다」가 통과했었다(10-20 Fable 검수).
 *   걸림 없음 남은 일·차단·미확인·유호님 할 일·앞으로 할 일·안 한 일·진행 중·넘김·질문 표현이 하나도 없다.
 * 끝맺음 문장과 걸림을 가리는 「없음」 문장은 걸림을 보기 전에 지운다. 「없다고는 못 합니다」 「없는지 확인 못 했다」처럼 뒤가
 * 이어지는 「없」은 지우지 않는다(지우면 걸림 문장이 같이 지워진다). 정규식은 완전할 수 없어서 끝맺음 쪽을 좁게 둔다 —
 * 지나치게 걸리면 지금처럼 깨울 뿐이다. 10-20 완료 세션 56개 가운데 깨끗은 4개였고 모두 실제로 남은 일이 없었다. */
const 없음꼴 = '없(?!다고|지만|는데|는지|을지|을까|지는|지 않|을 수|어도)';
const 보고지울것 = [/`[^`\n]*`/g, /https?:\/\/\S+/g, /\]\([^)]*\)/g];
const 보고끝맺음 = [
  new RegExp(
    `(?:남은|더|더 할|할|따로 할|직접 할|이어서 할|처리할|요청할|확인할|쓸|판단할|고칠|올릴)\\s?(?:[가-힣]+\\s)?(?:일|것|작업|줄|팁|항목)(?:은|는|이|가|도)?\\s?(?:(?:하나|아무것)도\\s?)?(?:${없음꼴}|0개|남아 있지 않)`,
    'g',
  ),
  /(?:종료|보관|닫)(?:하셔도|해도|으셔도|아도)\s?(?:됩|돼|괜찮)/g,
  new RegExp(`잃는 것(?:이|은)?\\s?${없음꼴}`, 'g'),
  /\bno work left\b|\bnothing (?:left|pending|to do)\b|\b(?:no|zero|0) pending\b|\bpending\s?(?:ledger|rows?|items?|list)?\s?(?:is\s+)?(?:empty|0)\b/gi,
];
const 보고깨끗한말 = [
  new RegExp(`(?:미커밋|미푸시|미추적|돌고 있는|대기\\s?중인|기다리는)[^.。\\n]{0,20}?(?:은|는|이|가|도)\\s?(?:(?:하나|아무것)도\\s?)?${없음꼴}`, 'g'),
  new RegExp(`(?:필요|문제|차이|오류|실패)(?:는|가|도)?\\s?(?:(?:하나|아무것)도\\s?)?${없음꼴}`, 'g'),
  /기다리(?:실|ㄹ)?\s?필요(?:는|가)?\s?없/g,
  /(?:남의|다른 세션의?)\s?미커밋/g,
];
const 보고걸림말 = new RegExp(
  [
    /미확인|미완료|미반영|미처리|미해결|미커밋|미푸시|미정/,
    /확인(?:하지|을|은|도|이)?\s?(?:못|않|안\s?(?:했|함|됨))|검증(?:하지|을|은|도)?\s?(?:못|않)/,
    /(?:하지|되지|끝내지|올리지|넣지|맞추지|보내지|고치지|찾지|읽지|받지|열지|돌리지|반영하지|공개하지|배포하지|푸시하지|push하지|커밋하지)\s?못/,
    /못\s?(?:했|한|함|합|봤|본|끝|올렸|맞췄|찾|읽|받)/,
    /않았|안\s?(?:했|함|한|됐|됨|돼|올렸|돌렸)/,
    /보류|대기|기다리|기다림|진행\s?중|작업\s?중|일하는\s?중|[가-힣]\s?중(?:입니다|이에요|이다|이고|이며|[.。]|$)|돌고\s?있|아직|맡고\s?있|이어서\s?(?:맡|하|진행)|이어\s?(?:가|맡)|이어감|계속/,
    /겠(?:습니다|어요|다)|예정|하려고|하기로|되면|끝나면|풀리면|오면|내일|이따|조금 뒤|추후|나중에/,
    /남은\s?(?:일|것|건|게|작업|할\s?일)|남겼|남겨\s?(?:두|뒀|놓|둔)|남음|남습|남아요|[가-힣]+만\s?남았|(?<![0-9])(?:일|것|건|게|작업|변경|파일|몫|마무리|확인|단계|부분)(?:이|은|도)?\s?남(?:았|아\s?있)/,
    /할\s?일(?:은|이|로|:)/,
    /유호님\s?(?:몫|차례|확인|결정|승인|께서|이\s?직접)|직접\s?(?:해|하|내|올리|누르|치|쳐|보|고르|정하|넣)/,
    /주세요|주시면|주셔야|하셔야|부탁|여쭤|알려\s?주|말씀해|마세요|마십시오|요망/,
    /하실\s?(?:것|일|때)|(?:요청|말씀|확인|결정|승인|선택|고르|정하)(?:하)?(?:실|시면|셔야)|(?:하|보|고르|정하|누르|올리|확인하|결정하)시(?:고|면|기|도록)/,
    /해야\s?(?:합니다|해요|한다|함)|필요|권장|권합|권해/,
    /다음\s?(?:단계|묶음|차례|작업|일|할\s?일|세션)|다른\s?세션|세션이\s?(?:맡|합|이어)|맡습|후속|넘겼|맡겼|넘깁니다|띄웠|요청(?:해|했)/,
    /보관하지\s?(?:않|말|마)|그대로\s?(?:둡니다|두고|두겠)/,
    /실패|오류|에러|깨졌|깨짐|막혔|막혀|막힘|차단|거절/,
    /[?？]|까요|습니까|나요|[은는인한던]가요/,
    /\bTODO\b|pending|blocked|waiting|awaiting|failed|unverified|not verified|follow-?up|next step|remaining|left to do|not yet|\blater\b|\bwill\b|\bWIP\b|in progress|unpushed|uncommitted|not (?:deployed|pushed|done|merged)|\bscheduled\b/,
  ]
    .map((r) => r.source)
    .join('|'),
  'i',
);
/* 보내는 차례 — 마감이 걸린 세션과 끊긴 세션이 늘 앞이다. 마감은 날짜·「까지」가
 * 붙은 것만 본다(「영상 마감 처리」 「무기한」은 아니다). 차례만 바꾸므로 조금 틀려도 일을 건너뛰지 않는다. */
const 마감말 =
  /(?:마감|기한)[^\n.]{0,12}?(?:\d{1,2}\s?[-/.월]\s?\d{1,2}|까지|오늘|내일|\d{1,2}:\d{2})|(?:\d{1,2}\s?[-/.월]\s?\d{1,2}|오늘|내일)[^\n.]{0,12}?(?:마감|기한)|데드라인|deadline|\bdue\b|D-\d+/i;

/* ── 작은 도구 ─────────────────────────────────────────────────────────── */

function 목록(폴더) {
  try {
    return fs.readdirSync(폴더);
  } catch {
    return [];
  }
}

function 폴더인가(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function 바뀐시각(p) {
  try {
    return fs.statSync(p).mtimeMs;
  } catch {
    return 0;
  }
}

function 짧게(글, 길이 = 160) {
  const s = String(글 ?? '').replace(/\s+/g, ' ').trim();
  return s.length > 길이 ? `${s.slice(0, 길이 - 1)}…` : s;
}

function 아이디(값) {
  const s = String(값 || '').trim();
  if (!s) return '';
  return s.startsWith('local_') ? s : `local_${s}`;
}

/** --busy에 준 값(전체 id 또는 local_ 뺀 8자 이상 앞부분)으로 맞추는 함수. 판정과 알림이 같은 것을 쓴다. */
function 일하나판(busy) {
  const 목록값 = [...(busy || [])].map(아이디).filter((b) => b.length >= 'local_'.length + 8);
  const 맞나 = (id) => 목록값.some((b) => id === b || id.startsWith(b));
  return { 목록: 목록값, 맞나 };
}

/** spawnedFrom은 기록마다 객체이기도, JSON 글이기도 하다. */
function 부모(기록) {
  let s = 기록.spawnedFrom;
  if (typeof s === 'string') {
    try {
      s = JSON.parse(s);
    } catch {
      return null;
    }
  }
  return s && typeof s.sessionId === 'string' ? s.sessionId : null;
}

/** 지금도 곁 세션인 세션의 부모. 최상위로 떼어 낸 세션(lineageDetached)은 spawnedFrom이 남아도 부모가 없다. */
function 곁부모(기록) {
  return 기록.lineageDetached === true ? null : 부모(기록);
}

function 워크트리인가(기록) {
  return Boolean(기록.worktreePath || 기록.worktreeName || /[\\/]\.claude[\\/]worktrees[\\/]/.test(기록.cwd || ''));
}

/** 사이드바 고정. 앱 기록은 isStarred로 적고 list_sessions는 같은 값을 pinned로 낸다. 칸이 없으면 고정 아님. */
function 고정인가(기록) {
  return 기록.isStarred === true || 기록.pinned === true;
}

/** 만 토큰 단위 표시(「81만」). */
function 만단위(토큰) {
  return `${Math.max(1, Math.round(토큰 / 만))}만`;
}

function 잠깐(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/* ── 앱 데이터·지금 계정 찾기 ──────────────────────────────────────────── */

/** claude-code-sessions 폴더 후보. Windows 스토어 앱은 데이터를 Claude-Data로 옮기기도 한다(10-19 user-data-move). */
function 세션뿌리후보(env = process.env) {
  const 후보 = [];
  const local = env.LOCALAPPDATA;
  if (local) {
    const 옮긴곳 = path.join(local, 'Claude-Data');
    for (const d of 목록(옮긴곳)) 후보.push(path.join(옮긴곳, d, 'claude-code-sessions'));
    const 꾸러미 = path.join(local, 'Packages');
    for (const d of 목록(꾸러미)) {
      if (/^Claude_/i.test(d)) 후보.push(path.join(꾸러미, d, 'LocalCache', 'Roaming', 'Claude', 'claude-code-sessions'));
    }
  }
  if (env.APPDATA) 후보.push(path.join(env.APPDATA, 'Claude', 'claude-code-sessions'));
  const 집 = env.HOME || env.USERPROFILE;
  if (집) 후보.push(path.join(집, 'Library', 'Application Support', 'Claude', 'claude-code-sessions'));
  return [...new Set(후보)].filter(폴더인가);
}

/** 앱 로그 폴더 후보의 main*.log 전부(돌려 쓴 main1.log… 포함). */
function 로그후보(env = process.env) {
  const 폴더들 = [];
  const local = env.LOCALAPPDATA;
  if (local) {
    폴더들.push(path.join(local, 'Claude', 'logs'));
    const 옮긴곳 = path.join(local, 'Claude-Data');
    for (const d of 목록(옮긴곳)) 폴더들.push(path.join(옮긴곳, d, 'logs'));
    const 꾸러미 = path.join(local, 'Packages');
    for (const d of 목록(꾸러미)) {
      if (!/^Claude_/i.test(d)) continue;
      폴더들.push(path.join(꾸러미, d, 'LocalCache', 'Roaming', 'Claude', 'logs'));
      폴더들.push(path.join(꾸러미, d, 'LocalCache', 'Local', 'Claude', 'logs'));
    }
  }
  if (env.APPDATA) 폴더들.push(path.join(env.APPDATA, 'Claude', 'logs'));
  const 집 = env.HOME || env.USERPROFILE;
  if (집) 폴더들.push(path.join(집, 'Library', 'Logs', 'Claude'));
  const 파일들 = [];
  for (const 폴더 of new Set(폴더들)) {
    for (const f of 목록(폴더)) if (/^main\d*\.log$/i.test(f)) 파일들.push(path.join(폴더, f));
  }
  return 파일들.filter((p) => 바뀐시각(p) > 0);
}

/** 파일 끝 바이트를 글로 읽는다. 잘린 첫 줄은 버린다. */
function 끝읽기(파일, 바이트) {
  const 크기 = fs.statSync(파일).size;
  const 길이 = Math.min(크기, 바이트);
  const 버퍼 = Buffer.alloc(길이);
  const fd = fs.openSync(파일, 'r');
  try {
    fs.readSync(fd, 버퍼, 0, 길이, 크기 - 길이);
  } finally {
    fs.closeSync(fd);
  }
  const 글 = 버퍼.toString('utf8');
  if (길이 >= 크기) return { 글, 처음까지: true };
  const 줄바꿈 = 글.indexOf('\n');
  return { 글: 줄바꿈 < 0 ? '' : 글.slice(줄바꿈 + 1), 처음까지: false };
}

/** 로그 줄 앞 시각(앱이 이 PC 시간대로 적는다, 「2026-10-20 19:22:00」) → ms. 시간대를 못박지 않고 PC 시간대로 읽는다. */
function 로그시각(글) {
  return Date.parse(글.replace(' ', 'T')) || 0;
}

/**
 * 앱 로그(main.log·돌려 쓴 main1.log…)를 한 번 읽어 두 가지를 뽑는다.
 *   로그인 — 로그인 줄 가운데 시각이 가장 늦은 것 { 계정, 조직, 시각, 시각ms }. 파일 순서가 아니라 줄 앞 시각으로 고른다.
 *   멈춤들 — 세션마다 { 의도: { 원인, 시각 }, 종료: { 시각 } } — 마지막 의도한 멈춤과 마지막 앱 종료를 따로 둔다.
 *     앱 종료 때는 쉬던 세션에도 「Stopping session」이 찍히므로, 하나로 합치면 Stop 뒤에 앱을 껐을 때 Stop을 잃는다.
 *     의도.원인:
 *       'Stop'      화면의 Stop(「LocalSessions.interrupt: sessionId=…」)
 *       'Esc'       컴퓨터 사용 중 Esc(「[cu-esc] escape pressed, stopping …」)
 *       '다른 세션' 「Interrupting session …」만 있고 화면 Stop이 없음(stop_session 등)
 *     종료: 종료 정리·로그아웃 5초 안의 「Stopping session …」 — 일하던 세션은 이때도 lastTurnCutShort가 켜진다.
 *   차례 중간에 글을 보내는 것은 이 줄들을 남기지 않는다(10-20 이 세션 실측). 10-16~20 로그: 앱 종료 534·Esc 7·Stop 14.
 *   거절들 — 세션마다 다른 세션 글을 마지막으로 받지 않은 시각(「CLI refused input … for local_… without running it」).
 *     같은 글이 45초 뒤 「undelivered」, 몇 분 뒤 「refused」로 두 번 찍힌다. 늦게라도 들어갈 수 있는 앞의 것은 세지 않는다.
 *   로그인들 — 로그인 줄 이력 [{ 계정, 시각ms }](오래된 것부터). 앱을 켤 때마다 같은 계정으로도 찍히므로, 자동 회차는 한도로
 *     끊긴 때의 계정과 지금 계정을 견줘 계정을 바꿨는지 가린다.
 *   모드들 — 세션마다 마지막으로 띄울 때의 권한 모드 { 모드, 시각 }(「[permissionMode] spawn local_… mode=…」).
 *     세션 기록에 permissionMode가 없을 때만 쓴다(차례 중간에 바꾼 모드는 기록에만 남는다).
 */
function 로그읽기(로그파일들) {
  const 로그인꼴 = /\[LocalSessionManager\] Initialization succeeded\W+accountId=([0-9a-f-]{36}), orgId=([0-9a-f-]{36})/;
  const 거절꼴 = /^\[LocalSessionManager\] CLI refused input \S+ for (local_[0-9a-f-]+) without running it/;
  const 모드꼴 = /^\[permissionMode\] spawn (local_[0-9a-f-]+) mode=(\w+)(?:.*?\beffective=(\w+))?/;
  const 사건꼴 = [
    [/^LocalSessions\.interrupt: sessionId=(local_[0-9a-f-]+)/, 'Stop'],
    [/^\[cu-esc\] escape pressed, stopping (local_[0-9a-f-]+)/, 'Esc'],
    [/^Interrupting session (local_[0-9a-f-]+)/, '다른 세션'],
    [/^Stopping session (local_[0-9a-f-]+)/, '멈춤'],
  ];
  let 로그인 = null;
  const 로그인들 = [];
  const 멈춤들 = new Map();
  const 거절들 = new Map();
  const 모드들 = new Map();
  for (const 파일 of 로그파일들) {
    let 줄들;
    try {
      줄들 = 끝읽기(파일, 로그최대).글.split(/\r?\n/);
    } catch {
      continue;
    }
    let 종료시각 = -Infinity; // 마지막 종료 정리·로그아웃 줄
    const 같은때 = new Map(); // id → 5초 안의 Stop·Esc 사건(「Interrupting」「Stopping」이 그 뒤에 붙어 찍힌다)
    for (const 줄 of 줄들) {
      const m = 줄.match(로그한줄);
      if (!m) continue;
      const 시각 = 로그시각(m[1]);
      const 글 = m[2];
      const 로그인줄 = 글.match(로그인꼴);
      if (로그인줄) 로그인들.push({ 계정: 로그인줄[1], 시각ms: 시각 });
      if (로그인줄 && (!로그인 || 시각 >= 로그인.시각ms)) 로그인 = { 계정: 로그인줄[1], 조직: 로그인줄[2], 시각: m[1], 시각ms: 시각 };
      const 거절 = 글.match(거절꼴);
      if (거절) {
        if (!(거절들.get(거절[1]) >= 시각)) 거절들.set(거절[1], 시각);
        continue;
      }
      const 모드 = 글.match(모드꼴);
      if (모드) {
        const 앞 = 모드들.get(모드[1]);
        if (!앞 || 시각 >= 앞.시각) 모드들.set(모드[1], { 모드: 모드[3] || 모드[2], 시각 });
        continue;
      }
      if (/beforeQuit|onQuitCleanup|Quitting app|Account logged out/.test(글)) 종료시각 = 시각;
      for (const [꼴, 종류] of 사건꼴) {
        const s = 글.match(꼴);
        if (!s) continue;
        const id = s[1];
        const 앞 = 같은때.get(id);
        const 칸 = 멈춤들.get(id) || {};
        if (종류 === 'Stop' || 종류 === 'Esc') {
          같은때.set(id, { 원인: 종류, 시각 });
          if (!칸.의도 || 시각 >= 칸.의도.시각) 칸.의도 = { 원인: 종류, 시각 };
        } else if (앞 && 시각 - 앞.시각 <= 5000) {
          /* Stop·Esc 바로 뒤에 붙어 찍히는 「Interrupting」「Stopping」 — 같은 사건이다. */
        } else if (종류 === '다른 세션') {
          if (!칸.의도 || 시각 >= 칸.의도.시각) 칸.의도 = { 원인: '다른 세션', 시각 };
        } else if (시각 - 종료시각 <= 5000) {
          if (!칸.종료 || 시각 >= 칸.종료.시각) 칸.종료 = { 시각 };
        }
        멈춤들.set(id, 칸);
        break;
      }
    }
  }
  로그인들.sort((a, b) => a.시각ms - b.시각ms);
  return { 로그인, 로그인들, 멈춤들, 거절들, 모드들 };
}

/** 앱 로그들의 마지막 로그인 → { 계정, 조직, 시각 } (없으면 null). */
function 마지막로그인(로그파일들) {
  const { 로그인 } = 로그읽기(로그파일들);
  return 로그인 ? { 계정: 로그인.계정, 조직: 로그인.조직, 시각: 로그인.시각 } : null;
}

/**
 * 지금 로그인한 계정의 세션 기록 폴더(<뿌리>/<계정>/<조직>).
 * 로그인 줄이 가리키는 폴더가 없으면, local_*.json이 든 가장 최근에 바뀐 <계정>/<조직> 폴더를 쓰고 확실하지 않다고 표시한다.
 * 로그를 이미 읽었으면 로그인을 넘겨 다시 읽지 않는다.
 */
function 지금계정폴더({ 뿌리들, 로그들, 로그인: 읽은로그인 }) {
  const 로그인 = 읽은로그인 !== undefined ? 읽은로그인 : 마지막로그인(로그들 || []);
  if (로그인) {
    const 맞는곳 = 뿌리들
      .map((r) => path.join(r, 로그인.계정, 로그인.조직))
      .filter(폴더인가)
      .sort((a, b) => 바뀐시각(b) - 바뀐시각(a));
    if (맞는곳.length) return { 폴더: 맞는곳[0], 근거: `앱 로그의 마지막 로그인(${로그인.시각})`, 확실: true };
  }
  let 최선 = null;
  for (const 뿌리 of 뿌리들) {
    for (const 계정 of 목록(뿌리)) {
      const 계정폴더 = path.join(뿌리, 계정);
      if (!폴더인가(계정폴더)) continue;
      for (const 조직 of 목록(계정폴더)) {
        const p = path.join(계정폴더, 조직);
        if (!폴더인가(p) || !목록(p).some((f) => /^local_.*\.json$/i.test(f))) continue;
        const t = 바뀐시각(p);
        if (!최선 || t > 최선.t) 최선 = { p, t };
      }
    }
  }
  return 최선 ? { 폴더: 최선.p, 근거: '가장 최근에 바뀐 계정 폴더(앱 로그에서 로그인 줄을 못 찾음)', 확실: false } : null;
}

/* ── 기록 읽기 ─────────────────────────────────────────────────────────── */

function 기록한개(파일) {
  const 글 = fs.readFileSync(파일, 'utf8');
  if (/"isArchived"\s*:\s*true/.test(글)) return { 보관됨: true };
  const j = JSON.parse(글);
  if (!j || typeof j.sessionId !== 'string') throw new Error('sessionId 없음');
  return { 기록: j };
}

/**
 * 앱이 그 폴더에 두는 보관 목록(archived-sessions.idx, {"v":1,"archived":[local_…]}) — { ids, 때: 그 파일을 쓴 시각 }.
 * 못 읽거나 모양이 다르면 null(모든 기록을 읽는다).
 */
function 보관목록(폴더) {
  const 파일 = path.join(폴더, 'archived-sessions.idx');
  try {
    const 때 = fs.statSync(파일).mtimeMs;
    const j = JSON.parse(fs.readFileSync(파일, 'utf8'));
    if (!j || !Array.isArray(j.archived)) return null;
    return { ids: new Set(j.archived.filter((x) => typeof x === 'string')), 때 };
  } catch {
    return null;
  }
}

/**
 * 보관되지 않은 세션 기록만 읽는다. 보관된 것은 파싱 전에 거른다(기록 하나가 100KB를 넘기도 한다).
 * 앱의 보관 목록에 있고 그 목록보다 먼저 바뀐 기록은 열지도 않는다 — 12-12 이 PC는 기록 2,749개 가운데 2,715개가 보관된
 * 것이었고, 바쁜 디스크에서 파일 하나에 5초까지 걸려 고르기가 8~11분 걸렸다. 목록 뒤에 바뀐 기록(보관을 푼 것 등)은 읽어서 본다.
 * 앱·미러가 쓰는 중인 파일은 깨져 보일 수 있어 한 번 더 읽는다. 그래도 깨진 수는 「깨짐」으로 돌려준다 —
 * 곁 세션 관계가 빠졌을 수 있으니 부르는 쪽은 바로 보관을 하지 않는다.
 */
function 기록읽기(폴더) {
  const 기록들 = [];
  const 실패 = [];
  const 보관 = 보관목록(폴더);
  for (const f of 목록(폴더)) {
    if (!/^local_[0-9a-f-]+\.json$/i.test(f)) continue;
    if (보관 && 보관.ids.has(f.slice(0, -'.json'.length)) && 바뀐시각(path.join(폴더, f)) <= 보관.때) continue;
    try {
      const r = 기록한개(path.join(폴더, f));
      if (r.기록 && !r.기록.isArchived) 기록들.push(r.기록);
    } catch {
      실패.push(f);
    }
  }
  let 깨짐 = 0;
  if (실패.length) 잠깐(300);
  for (const f of 실패) {
    try {
      const r = 기록한개(path.join(폴더, f));
      if (r.기록 && !r.기록.isArchived) 기록들.push(r.기록);
    } catch {
      깨짐++;
    }
  }
  return { 기록들, 깨짐 };
}

/** cwd로 Claude Code가 만드는 projects 폴더 이름(영숫자 밖은 모두 '-'). */
function 원문폴더이름(cwd) {
  return String(cwd || '').replace(/[^A-Za-z0-9]/g, '-');
}

function 원문찾기(원문뿌리, 기록) {
  const cli = 기록.cliSessionId;
  if (!cli || !/^[0-9a-f-]{36}$/i.test(cli)) return null;
  const 이름 = `${cli}.jsonl`;
  for (const cwd of [기록.cwd, 기록.originCwd]) {
    if (!cwd) continue;
    const p = path.join(원문뿌리, 원문폴더이름(cwd), 이름);
    if (바뀐시각(p) > 0) return p;
  }
  for (const d of 목록(원문뿌리)) {
    const p = path.join(원문뿌리, d, 이름);
    if (바뀐시각(p) > 0) return p;
  }
  return null;
}

/** 원문 끝의 메시지 줄(user·assistant)만 시간순으로. 메타·첨부·제목 줄은 뺀다. */
function 원문끝메시지(파일, 필요 = 6, 단계 = 읽기단계) {
  let 메시지 = [];
  for (const 바이트 of 단계) {
    const { 글, 처음까지 } = 끝읽기(파일, 바이트);
    메시지 = [];
    for (const 줄 of 글.split('\n')) {
      if (!줄 || (!줄.includes('"type":"user"') && !줄.includes('"type":"assistant"'))) continue;
      let j;
      try {
        j = JSON.parse(줄);
      } catch {
        continue;
      }
      if ((j.type !== 'user' && j.type !== 'assistant') || !j.message || j.isMeta) continue;
      메시지.push(j);
    }
    if (메시지.length >= 필요 || 처음까지) break;
  }
  return 메시지;
}

/**
 * 원문끝메시지를 여러 파일에 한 번에 — 네이티브가 같은 읽기 단계로 읽고 큰 도구 입력·그림·생각 글은 빼고 돌려준다.
 * 네이티브가 못 읽은 파일(꺼짐·없음·오류·짝 없는 \u 이스케이프)은 null이다. 부르는 쪽이 원문끝메시지로 읽는다.
 * 기본(auto)은 네이티브를 못 쓰거나 실패하면 남은 파일을 모두 JS에 맡기고, SYNK_CORTEX_NATIVE=require면 오류를 그대로 올린다.
 */
function 원문끝메시지들(파일들, 필요 = 6, env = process.env) {
  const 받음 = 파일들.map(() => null);
  let 방식 = 'off';
  try {
    if (네이티브) 방식 = 네이티브.parseNativeMode(env);
  } catch {
    방식 = 'off';
  }
  if (방식 === 'off') return 받음;
  /* 다리가 오류를 숨기지 않게 require로 부르고, auto의 JS 폴백은 여기서 한다(출력 상한 초과만 가려 내려고). */
  const 강제 = { ...env, SYNK_CORTEX_NATIVE: 'require' };
  const 읽기 = (자리) => {
    const payload = { files: 자리.map((i) => ({ path: 파일들[i], selector: true, need: 필요 })) };
    let 결과;
    try {
      결과 = 네이티브.nativeResult(
        네이티브.runNativeCommandSync({ cmd: 'schedule-stall-scan', payload, env: 강제, isMutating: false, jsFallback: () => null }),
      );
      if (!Array.isArray(결과) || 결과.length !== 자리.length) throw new Error('CORTEX_NATIVE_RESULT_INVALID');
    } catch (e) {
      /* 돌려받는 글이 다리의 출력 상한(64MB)을 넘으면 반씩 나눠 다시 읽는다. */
      if (e && e.code === 'ENOBUFS' && 자리.length > 1) return 읽기(자리.slice(0, 자리.length >> 1)) && 읽기(자리.slice(자리.length >> 1));
      if (방식 === 'require') throw e;
      return false;
    }
    자리.forEach((i, k) => {
      if (결과[k] && Array.isArray(결과[k].messages)) 받음[i] = 결과[k].messages;
    });
    return true;
  };
  for (let 처음 = 0; 처음 < 파일들.length; 처음 += 묶음수) {
    const 자리 = [];
    for (let i = 처음; i < Math.min(파일들.length, 처음 + 묶음수); i++) 자리.push(i);
    if (!읽기(자리)) break;
  }
  return 받음;
}

function 블록들(항목) {
  const c = 항목.message && 항목.message.content;
  if (Array.isArray(c)) return c;
  return [{ type: 'text', text: typeof c === 'string' ? c : '' }];
}

function 글만(항목) {
  return 블록들(항목)
    .map((b) => {
      if (b.type === 'text') return b.text || '';
      if (b.type === 'tool_result') {
        const r = b.content;
        if (typeof r === 'string') return r;
        if (Array.isArray(r)) return r.map((x) => (x && x.type === 'text' ? x.text : '')).join(' ');
      }
      return '';
    })
    .join(' ');
}

/** 곁 에이전트·백그라운드 작업이 끝났다는 알림(task-notification) user 줄 — 사람·다른 세션 글이 아니다. */
function 작업알림인가(항목) {
  return 항목.type === 'user' && ((항목.origin || {}).kind === 'task-notification' || /^\s*<task-notification>/.test(글만(항목)));
}

/** 보정 줄(다시 뜬 CLI가 나중에 쓴 줄)을 건너뛴, 실제로 끊긴 때의 마지막 메시지 시각. */
function 보정앞시각(메시지) {
  for (let i = 메시지.length - 1; i >= 0; i--) {
    const 글 = 글만(메시지[i]).trim();
    if (답없음문구.test(글) || 글.includes(재시작문구)) continue;
    return Date.parse(메시지[i].timestamp) || 0;
  }
  return 0;
}

/**
 * 원문 끝이 작업 알림뿐이고 그 앞이 API 한도·오류 응답이면 { 앞오류: { 종류, 글 } }, 아니면 {}.
 * 한도로 끊긴 세션에 곁 에이전트의 실패 알림이 들어오면 CLI가 답 없이(0턴) 넘기고 원문은 알림으로 끝난다.
 */
function 알림앞오류(메시지) {
  let i = 메시지.length - 1;
  while (i >= 0 && 작업알림인가(메시지[i])) i--;
  const 앞 = 메시지[i];
  if (i === 메시지.length - 1 || !앞 || 앞.type !== 'assistant' || !앞.isApiErrorMessage) return {};
  const 글 = 글만(앞);
  return { 앞오류: { 종류: 한도문구.test(글) ? '한도' : '오류', 글: 짧게(글, 120) } };
}

/**
 * 원문 끝으로 마지막 차례가 어떻게 끝났는지 본다.
 *   한도·오류 — API 오류 메시지로 끝남
 *   재시작 — 도구 호출 중에 프로세스가 끝남(앱 재시작·계정 전환). 보정: true면 다시 뜬 CLI가 남긴 보정 줄로 끝남(끝난 차례가 분명)
 *   멈춤 — Stop 줄로 끝남 / 답없음 — 받은 글에 답하지 못하고 끝남(앞오류: 한도·오류 응답 뒤에 작업 알림만 들어옴)
 *   끝남 — 보통 끝 / 모름 — 메시지 줄을 못 찾음
 */
function 끝판정(메시지) {
  const 끝 = 메시지[메시지.length - 1];
  if (!끝) return { 종류: '모름' };
  const 시각 = Date.parse(끝.timestamp) || 0;
  const 판 = (종류, 덧) => ({ 종류, 시각, ...덧 });
  const 글 = 글만(끝);
  const 도구결과 = 블록들(끝).some((b) => b.type === 'tool_result');
  if (끝.type === 'assistant') {
    if (끝.isApiErrorMessage) return 판(한도문구.test(글) ? '한도' : '오류', { 글: 짧게(글, 120) });
    if (답없음문구.test(글.trim())) {
      /* 재시작한 CLI는 걸려 있던 도구 호출을 「끝났다」로 메우고 「No response requested.」를 붙인다. */
      const 앞 = 메시지[메시지.length - 2];
      const 앞글 = 앞 ? 글만(앞) : '';
      return 앞글.includes(멈춤문구) ? 판('멈춤') : 판('재시작', { 보정: true, 앞시각: 보정앞시각(메시지) });
    }
    if (블록들(끝).some((b) => b.type === 'tool_use')) return 판('재시작');
    return 판('끝남');
  }
  /* 「[Request interrupted by user」는 Stop 말고도 차례 중간에 글을 보낼 때 찍힌다. 그 뒤에 아무것도 없을 때만 멈춤이다. */
  if (글.includes(멈춤문구)) return 판('멈춤');
  if (글.includes(재시작문구)) return 판('재시작', { 보정: true, 앞시각: 보정앞시각(메시지) });
  if (도구결과) return 판('재시작');
  return 판('답없음', { 글: 짧게(글, 80), ...알림앞오류(메시지) });
}

/**
 * 원문 끝의 마지막 실제 응답이 읽은 문맥 크기(입력 + 캐시 쓰기 + 캐시 읽기 토큰). 깨우면 이만큼을 캐시 없이 다시 읽는다.
 * 한도·오류 메시지(model <synthetic>)는 usage가 0이라 건너뛴다. 못 찾으면 0.
 */
function 문맥크기(메시지) {
  for (let i = 메시지.length - 1; i >= 0; i--) {
    const m = 메시지[i];
    const u = m.type === 'assistant' && m.message && m.message.usage;
    if (!u || m.message.model === '<synthetic>') continue;
    const 합 = (Number(u.input_tokens) || 0) + (Number(u.cache_creation_input_tokens) || 0) + (Number(u.cache_read_input_tokens) || 0);
    if (합 > 0) return 합;
  }
  return 0;
}

/**
 * 원문 끝의 마지막 사용량 한도 응답 — 언제 끊겼고(시각) 언제 풀리는지(초기화, 못 읽으면 0), 어떤 한도인지(종류: five_hour·seven_day…).
 * Claude Code는 한도 응답 줄에 apiErrorParams.rate_limit_info(초 단위 resetsAt)와 quotaLimits를 함께 적는다(12-07 2.1.33x 원문).
 * 한도 응답이 없으면 null. 자동 회차가 「아직 한도인 세션」을 미리 깨우지 않게 쓴다.
 */
function 한도정보(메시지) {
  for (let i = 메시지.length - 1; i >= 0; i--) {
    const m = 메시지[i];
    if (m.type !== 'assistant' || !(m.isApiErrorMessage || m.error)) continue;
    if (!(m.error === 'rate_limit' || m.apiError === 'usage_limit_reached' || 한도문구.test(글만(m)))) continue;
    const 정보 = (m.apiErrorParams && m.apiErrorParams.rate_limit_info) || m.quotaLimits || {};
    const 초 = Number(정보.resetsAt);
    return { 시각: Date.parse(m.timestamp) || 0, 초기화: Number.isFinite(초) && 초 > 0 ? 초 * 1000 : 0, 종류: 정보.rateLimitType || '' };
  }
  return null;
}

/**
 * 원문 끝의 마지막 차례 보고 — 그 차례를 연 글(사람·다른 세션 글, 도구 결과가 아닌 user 줄) 뒤에 나온 응답 글을 모두 잇는다.
 * 「보고 → wrap_up 도구 → 짧은 마무리 글」처럼 마지막 글만 보면 앞의 「CI 확인 못함 — 유호님 몫」을 놓친다(10-20 Fable).
 *   글   — 그 차례의 응답 글 전부
 *   온전 — 읽은 범위 안에서 차례를 연 글을 찾았다. false면 앞부분이 잘렸을 수 있어 부르는 쪽이 보고를 믿지 않는다.
 *   uuid — 원문 마지막 응답 줄의 uuid. 앱 요약(postTurnSummary.summarizes_uuid)이 이 차례 것인지 맞춰 본다.
 */
function 마지막보고(메시지) {
  const 글들 = [];
  let 온전 = false;
  let uuid = '';
  for (let i = 메시지.length - 1; i >= 0; i--) {
    const m = 메시지[i];
    if (m.type === 'assistant') {
      if (!uuid && typeof m.uuid === 'string') uuid = m.uuid;
      if (m.isApiErrorMessage) continue;
      const 글 = 블록들(m)
        .filter((b) => b.type === 'text')
        .map((b) => b.text || '')
        .join('\n')
        .trim();
      if (글 && !답없음문구.test(글)) 글들.unshift(글);
      continue;
    }
    /* 도구 결과만 든 user 줄은 같은 차례 안이다. 사람·다른 세션 글이면 차례가 여기서 열렸다. */
    if (블록들(m).every((b) => b.type === 'tool_result')) continue;
    온전 = true;
    break;
  }
  return { 글: 글들.join('\n'), 온전, uuid };
}

/**
 * 보고에 남은 일·차단·미확인·유호님 할 일 같은 걸림 표현이 보이면 그 표현을, 남은 일이 없다고 밝힌 끝맺음 문장이 없으면
 * 「끝맺음 말이 없음」을 돌려준다. 깨끗하면 ''. 코드·주소는 판정에서 뺀다(`pending` 같은 칸 이름, 주소 속 「?」).
 */
function 보고걸림(글) {
  let s = String(글 || '');
  for (const 꼴 of 보고지울것) s = s.replace(꼴, ' ');
  let 끝맺음 = false;
  for (const 꼴 of 보고끝맺음) {
    s = s.replace(꼴, () => {
      끝맺음 = true;
      return ' ';
    });
  }
  for (const 꼴 of 보고깨끗한말) s = s.replace(꼴, ' ');
  const m = s.match(보고걸림말);
  if (m) return `「${m[0].trim()}」`;
  return 끝맺음 ? '' : '끝맺음 말이 없음';
}

/* ── 워크트리 ─────────────────────────────────────────────────────────── */

function git(폴더, 인자) {
  return execFileSync('git', ['-C', 폴더, ...인자], {
    encoding: 'utf8',
    timeout: 60 * 1000,
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true,
  });
}

function 줄목록(글) {
  return 글.split(/\r?\n/).filter(Boolean);
}

/**
 * 완료로 끝난 워크트리 세션을 바로 보관해도 되는지 — 보관하면 앱이 워크트리를 지운다.
 *   미커밋 — git status(추적 안 하는 파일 포함, 무시 목록 파일은 뺀다)
 *   미푸시 — origin(원격 어디에도)에 없는 커밋 가운데 origin 기본 가지에 같은 변경(patch-id)이 없는 것. origin 위에 다시 쌓아
 *            올린 커밋(내커밋.js 올리기)은 git cherry가 같은 변경으로 봐서 빠진다. 공용 작업본 master에만 있고 origin에 없는
 *            커밋(물려받은 미푸시 꼬리 포함)은 미푸시로 친다 — 「origin에 반영됐을 때만 보관」을 지키는 보수 쪽이다(10-20 Fable).
 *            병합 커밋은 git cherry가 세지 않는다.
 *   남길파일 — 무시도(옮김, 12-16)를 주면 git이 무시하는 파일 가운데 늘 생기는 것(.claude 상태·__pycache__·node_modules 등)을 뺀
 *            나머지를 센다. 보관하면 워크트리와 함께 사라지는 .tmp·qa·캡처 같은 산출물이다(현장 노트 OPS-CLI-06).
 * 확인하지 못하면 깨끗하지 않은 것으로 본다 — 그 세션을 깨워서 스스로 정하게 한다.
 */
const 늘무시 = [/^\.claude\//, /(^|\/)__pycache__\//, /(^|\/)node_modules(\/|$)/, /(^|\/)\.pytest_cache\//, /(^|\/)\.venv\//, /\.pyc$/];

function 워크트리상태(기록, { 무시도 = false } = {}) {
  const 폴더 = 기록.worktreePath || (/[\\/]\.claude[\\/]worktrees[\\/]/.test(기록.cwd || '') ? 기록.cwd : '');
  if (!폴더 || !폴더인가(폴더)) return { 깨끗: false, 까닭: '폴더를 찾지 못함' };
  try {
    const 상태줄 = 줄목록(git(폴더, ['status', '--porcelain', '--untracked-files=normal', ...(무시도 ? ['--ignored'] : [])]));
    const 미커밋 = 상태줄.filter((l) => !l.startsWith('!! ')).length;
    const 남길파일 = 상태줄
      .filter((l) => l.startsWith('!! '))
      .map((l) => l.slice(3).replace(/^"|"$/g, ''))
      .filter((p) => !늘무시.some((꼴) => 꼴.test(p))).length;
    const 원격에없음 = 줄목록(git(폴더, ['rev-list', 'HEAD', '--not', '--remotes']));
    let 미푸시 = 0;
    if (원격에없음.length) {
      const 있나 = (참조) => {
        try {
          git(폴더, ['rev-parse', '--verify', '-q', `${참조}^{commit}`]);
          return true;
        } catch {
          return false;
        }
      };
      const 기준 = ['origin/HEAD', 'origin/master', 'origin/main'].find(있나);
      if (!기준) 미푸시 = 원격에없음.length;
      else {
        const 안올라감 = new Set(줄목록(git(폴더, ['cherry', 기준, 'HEAD'])).filter((l) => l.startsWith('+ ')).map((l) => l.slice(2).trim()));
        미푸시 = 원격에없음.filter((c) => 안올라감.has(c)).length;
      }
    }
    if (!미커밋 && !미푸시 && !남길파일) return { 깨끗: true, 미커밋, 미푸시 };
    const 까닭 = [미커밋 ? `미커밋 ${미커밋}` : '', 미푸시 ? `미푸시 ${미푸시}` : '', 남길파일 ? `무시된 산출물 ${남길파일}` : '']
      .filter(Boolean)
      .join('·');
    return { 깨끗: false, 미커밋, 미푸시, ...(무시도 ? { 남길파일 } : {}), 까닭 };
  } catch (e) {
    return { 깨끗: false, 까닭: `상태를 읽지 못함(${짧게(e && e.message, 60)})` };
  }
}

/* ── 판정 ─────────────────────────────────────────────────────────────── */

/**
 * 세션 상태.
 *   대기 — 유호님 지시를 기다린다는 신호가 하나라도 있다: 마무리 상자 needsUser, 요약 blocked·need_input, 요약 needs_action.
 *          앱 사이드바는 마무리 상자가 있으면 blocked를 review_ready로 낮추지만(app.asar qB), 보낼지·보관할지는 보수적으로 본다.
 *   도구기다림 — 요약의 needs_action이 도구 응답·한도 풀림만 기다린다는 말이다(도구기다림말). 그러면 blocked여도 대기가 아니다.
 *          마무리 상자 needsUser는 세션이 유호님께 직접 물은 것이라 말과 상관없이 대기다.
 *   기다림 — 유호님이 할 일(needsUser·needs_action), 설명 — 요약의 상태 설명(status_detail).
 */
function 상태(기록) {
  const 요약 = 기록.postTurnSummary || {};
  const 마무리 = 기록.turnWrapUp;
  const 설명 = 짧게(요약.status_detail || (마무리 && 마무리.description) || '');
  const 할일 = 짧게((마무리 && 마무리.needsUser) || 요약.needs_action || '');
  const 직접물음 = Boolean(마무리 && 마무리.needsUser !== undefined);
  const 도구기다림 = !직접물음 && 도구기다림말(요약.needs_action);
  const 대기 = 직접물음 || (!도구기다림 && Boolean(기다림상태.has(요약.status_category) || 할일));
  return { 상태: 요약.status_category, 대기, 기다림: 할일, 설명, 도구기다림 };
}

/**
 * 마지막 차례가 끊겼는지 — 앱 기록과 원문 끝을 함께 본다. 끊기지 않았으면 null.
 *   - 앱은 새 차례가 시작될 때 error를 지운다(app.asar Zk). 원문이 오류 뒤에 보통 끝났거나 더 늦은 Stop이 있으면 지난 오류로 본다.
 *   - Stop은 원문 끝 멈춤 줄 + 앱의 lastTurnCutShort(사람·다른 세션이 멈출 때만 적힘)가 함께일 때만. 표식 없는 멈춤 줄은
 *     앱이 스스로 끊은 것으로 보고 재시작과 같이 깨운다.
 *   - 앱 로그(로그멈춤)가 원문 마지막 메시지 뒤에 일어난 멈춤의 원인을 알려 주면 그것을 따른다.
 *     Stop·Esc·다른 세션의 멈춤이면 멈춤(원문에 멈춤 줄이 없어도 — Esc·Stop 4/4가 줄을 안 남겼다, 10-20 Fable 실측).
 *     앱 종료면 재시작(일하던 세션은 종료 때도 lastTurnCutShort가 켜지고 멈춤 줄이 찍히기도 한다).
 *   - 한도·오류 응답 뒤에 작업 알림만 들어와 답 없이 끝났으면(끝.앞오류) 그 오류다 — 표식이 켜져 있어도 사람이 멈춘 것이
 *     아니다. 11-02 1481ae86·b596135f가 02:13 한도 → 02:16·02:18 곁 에이전트 실패 알림을 0턴으로 넘긴 뒤 표식이 켜진 채
 *     「불명」으로 직접멈춤에 들었다(원문·앱 로그에 Stop 없음).
 *   - 로그로 원인을 모르는데 lastTurnCutShort가 켜져 있으면 「불명」 — Stop일 수 있어 기본으로는 깨우지 않는다.
 *     앱도 !isRunning && lastTurnCutShort를 「사람이 멈춤」으로 보고 곁 세션 쪽지로 깨우지 않는다(app.asar wakeWaitsForPerson).
 *   - 표식 없이 원문 끝에만 멈춤 줄이 있으면 앱이 스스로 끊은 것으로 보고 재시작과 같이 깨운다.
 *   - 앱 종료 표식(interruptedByQuitAt)이 있어도 그때 권한·대화 상자를 기다리던 세션(interruptedAwaitingPerson)은
 *     앱도 사람이 열 때까지 두므로 깨우지 않는다.
 */
function 끊김(기록, 끝, 지금, 로그멈춤) {
  const 오류시각 = Number(기록.errorAt) || 0;
  const 표식 = 기록.lastTurnCutShort === true;
  const 기준시각 = 끝 ? (끝.보정 ? 끝.앞시각 : 끝.시각) || 0 : 0;
  /* 원문 마지막 메시지(보정 줄 앞) 뒤에 일어난 로그 사건만 이 차례의 원인이다. */
  const 이차례 = (사건) => Boolean(사건 && (!기준시각 || 사건.시각 >= 기준시각 - 분));
  const 의도 = 로그멈춤 && 이차례(로그멈춤.의도) ? 로그멈춤.의도 : null;
  /* 멈추고 바로 새 글을 보내 그 차례가 잘 끝났으면 앱이 표식을 끈다 — 그래서 의도한 멈춤은 표식이 켜져 있을 때만 본다. */
  const 의도멈춤 = Boolean(표식 && 의도);
  /* 원문 끝이 멈춤 줄이면 그 줄이 앱 종료 때 찍혔을 때(1분 안)만 종료 탓이다. 한참 앞선 멈춤 줄은 사람이 멈춘 것이다. */
  const 종료 = 로그멈춤 && 이차례(로그멈춤.종료) ? 로그멈춤.종료 : null;
  const 종료로끊김 = Boolean(종료 && (!끝 || 끝.종류 !== '멈춤' || Math.abs(종료.시각 - 끝.시각) <= 분));
  const 오류뒤에끝남 = 끝 && 끝.종류 === '끝남' && 끝.시각 > 오류시각 + 분;
  const 오류뒤에멈춤 = (의도멈춤 && 의도.시각 > 오류시각) || (!종료로끊김 && 끝 && 끝.종류 === '멈춤' && 표식 && 끝.시각 > 오류시각);
  if (기록.error && 오류시각 && 지금 - 오류시각 < 오류유효 && !오류뒤에끝남 && !오류뒤에멈춤) {
    return { 종류: 한도문구.test(String(기록.error)) ? '한도' : '오류', 글: 짧게(기록.error, 120) };
  }
  if (끝 && (끝.종류 === '한도' || 끝.종류 === '오류')) return 끝;
  if (의도멈춤) return { 종류: '멈춤', 원인: 의도.원인, 시각: 의도.시각 };
  if (기록.interruptedByQuitAt !== undefined && 기록.interruptedByQuitAt !== null) {
    return 기록.interruptedAwaitingPerson === true ? { 종류: '멈춤', 원인: '종료 때 권한·대화 상자 대기' } : { 종류: '재시작', 확정: true };
  }
  const 차례중간 = 끝 && (끝.종류 === '멈춤' || 끝.종류 === '재시작' || 끝.종류 === '답없음');
  if (종료로끊김 && (표식 || 차례중간)) return { ...(끝 || {}), 종류: '재시작', 확정: true };
  if (끝 && 끝.종류 === '답없음' && 끝.앞오류) return { 종류: 끝.앞오류.종류, 글: 끝.앞오류.글, 시각: 끝.시각 };
  if (표식) return 끝 && 끝.종류 === '멈춤' ? 끝 : { 종류: '불명' };
  if (끝 && 끝.종류 === '멈춤') return { ...끝, 종류: '재시작' };
  if (끝 && (끝.종류 === '재시작' || 끝.종류 === '답없음')) return 끝;
  if (기록.postTurnSummary && 기록.postTurnSummary.status_category === 'failed') {
    return { 종류: '오류', 글: 짧게(기록.postTurnSummary.needs_action || 기록.postTurnSummary.status_detail || '') };
  }
  return null;
}

const 이유문구 = {
  한도: '사용량 한도로 끊김',
  오류: '오류로 끊김',
  재시작: '앱 재시작·계정 전환으로 끊김',
  답없음: '받은 글에 답하지 못하고 멈춤',
};
const 멈춘까닭문구 = {
  Stop: 'Stop으로 멈춤',
  Esc: 'Esc로 멈춤(컴퓨터 사용)',
  '다른 세션': '다른 세션이 멈춤',
  '종료 때 권한·대화 상자 대기': '앱 종료 때 권한·대화 상자를 기다리던 세션',
};

function 날짜(ms) {
  if (!ms) return '';
  const d = new Date(ms + 9 * 60 * 분); // KST 표시
  return d.toISOString().slice(5, 16).replace('T', ' ');
}

/** 초까지 적은 KST 시각(「09:31:07」) — 받았나가 CLI가 뜬 때·받은 때를 보일 때 쓴다. */
function 시각표시(ms) {
  if (!ms) return '';
  return new Date(ms + 9 * 60 * 분).toISOString().slice(11, 19);
}

/* 오류로 끊긴 세션의 갈래 — 계정(구독·결제·로그인 문제라 다른 계정으로 바꿔야 풀림), 요청(대화가 너무 길거나 요청 자체가 막혀
 * 깨워도 같은 오류), 일시(과부하·연결 끊김 같은 그 밖의 오류라 다음 회차에 깨움). 12-01~12 「다시 시도」 앞의 API 오류 14번은
 * 모두 계정 갈래(oauth_org_not_allowed, 결제 밀림)였다. */
const 계정오류문구 = /oauth_org_not_allowed|can't use your Claude subscription|payment is past due|authentication_error|invalid (?:api key|x-api-key)|OAuth token|please run \/login|not logged in|credit balance/i;
const 요청오류문구 = /prompt is too long|request_too_large|request too large|too many tokens|exceeds? (?:the )?(?:maximum|context)|context (?:window|length)|invalid_request_error/i;

function 오류갈래(글) {
  const s = String(글 || '');
  if (계정오류문구.test(s)) return '계정';
  if (요청오류문구.test(s)) return '요청';
  return '일시';
}

/**
 * 자동 회차(--자동)의 거르기 — 사람이 치는 /이어서와 같은 판정 위에서 끊긴 세션만 남긴다(머리말 「자동 이어서」).
 *   보냄·직접입력 가운데 끊기지 않은 세션(끊김 없이 쉼·완료로 보이지만 애매·도구 응답 기다림)과 바로 보관 칸 → 그대로.
 *     사람이 /이어서를 칠 때 다룬다. 자동 회차가 일을 끝낸 세션을 30분마다 찌르지 않게 한다.
 *   한도로 끊겼는데 초기화 시각 + 2분이 안 지났고 그 뒤 다른 계정으로 바꾸지도 않았음 → 한도대기.
 *     초기화 시각을 못 읽었으면 끊긴 지 1시간이 지나야 보낸다.
 *   오류로 끊겼는데 구독·로그인 문제(계정 갈래)이고 그 뒤 계정을 바꾸지 않았음 → 한도대기. 대화 길이·요청 문제(요청 갈래) → 그대로.
 *   같은 끊김(앱 기록의 lastActivityAt이 그대로)에 앞 회차가 이미 직접 치시라고 알렸으면 → 알린뒤그대로.
 *   같은 끊김에 두 번 보냈으면 → 보낸뒤그대로. 한 번 보냈으면 한 번 더 보낸다(다시 표시) — 받은 세션은 차례를 돌아
 *     lastActivityAt이 바뀌므로, 그대로면 전달되지 않았거나 앞 회차가 보내기 전에 끊긴 것이다. 다른 세션 글을 받지 않는
 *     세션이면 앱 로그의 거절 줄로 직접입력에 든다.
 *   한도가 아닌 끊김(오류·재시작)으로 하루에 네 번 깨웠는데 또 끊겼으면 → 보낸뒤그대로. 같은 까닭으로 곧바로 다시 끊기는
 *     세션을 30분마다 깨우며 큰 대화를 다시 읽히지 않는다.
 *   마지막 활동이 하루보다 오래된 세션(하루넘음) → 그대로(옮길 표시). 새 세션으로 옮기는 일은 사람이 /이어서를 칠 때 한다.
 * 자동 이어서 예약의 지난 회차 가운데 시작하자마자 끊긴 것만 보관 칸(자동회차 표시)에 남는다.
 */
function 자동거르기(판정, 기록맵, 옵션, 지금) {
  const 한도들 = 옵션.한도들 || new Map();
  const 로그인들 = 옵션.로그인들 || [];
  const 지금계정 = 로그인들.length ? 로그인들[로그인들.length - 1].계정 : '';
  const 상태 = 옵션.자동상태 || { 보냄: {}, 알림: {} };
  /* 끊긴 때 쓰던 계정(그 앞의 마지막 로그인 줄)과 지금 계정이 다르면 계정을 바꾼 것이다. 로그인 줄은 앱을 켤 때마다 같은 계정으로도
   * 찍히므로 시각만 보지 않는다. 끊긴 때가 로그보다 오래되어 그때 계정을 모르면 바꾸지 않은 것으로 본다. */
  const 계정바뀜 = (끊긴때) => {
    let 그때 = null;
    for (const l of 로그인들) if (끊긴때 && l.시각ms <= 끊긴때) 그때 = l;
    return Boolean(그때 && 지금계정 && 그때.계정 !== 지금계정);
  };
  for (const [id, 판] of 판정) {
    if (판.칸 === '보관' && !판.자동회차) {
      판정.set(id, { ...판, 칸: '그대로', 이유: `${판.이유} — 바로 보관은 사람이 /이어서를 칠 때만` });
      continue;
    }
    if (판.칸 !== '보냄' && 판.칸 !== '직접입력') continue;
    /* 하루 넘게 쉰 세션은 제자리에서 깨우지 않고 새 세션으로 옮긴다(12-16). 옮기기는 사람이 /이어서를 칠 때만 된다 —
     * 자동 차례의 start_session은 카드로만 올라간다. */
    if (판.하루넘음) {
      판정.set(id, { ...판, 칸: '그대로', 옮길: true, 이유: `${판.이유 || '쉬는 중'} — 하루 넘게 쉬어 예약은 깨우지 않음` });
      continue;
    }
    if (!판.끊김) {
      판정.set(id, { ...판, 칸: '그대로', 이유: `${판.이유 || '끊김 없이 쉬는 중'} — 자동 회차는 끊긴 세션만 깨움` });
      continue;
    }
    const r = 기록맵.get(id) || {};
    const h = 한도들.get(id);
    /* 끊긴 때: 원문의 한도 응답 줄, 원문 끝 줄(오류·재시작), 앱 기록의 오류 시각(앱만 적고 원문에는 없을 때), 마지막 활동 차례로. */
    const 끊긴때 = (h && h.시각) || 판._시각 || Number(r.errorAt) || Number(r.lastActivityAt) || 0;
    if (판._종류 === '한도' && !계정바뀜(끊긴때)) {
      if (h && h.초기화 && 지금 < h.초기화 + 한도여유) {
        판정.set(id, { ...판, 칸: '한도대기', 풀림: new Date(h.초기화).toISOString(), ...(h.종류 ? { 한도종류: h.종류 } : {}) });
        continue;
      }
      if ((!h || !h.초기화) && 지금 - 끊긴때 < 모르는한도기다림) {
        판정.set(id, { ...판, 칸: '한도대기', 이유: `${판.이유} — 초기화 시각을 못 읽어 끊긴 지 1시간 뒤에 깨움` });
        continue;
      }
    }
    if (판._종류 === '오류') {
      const 갈래 = 오류갈래(판.근거 || r.error);
      if (갈래 === '요청') {
        판정.set(id, { ...판, 칸: '그대로', 이유: `${판.이유} — 깨워도 같은 오류(대화 길이·요청 문제)라 열어서 봐 주세요` });
        continue;
      }
      if (갈래 === '계정' && !계정바뀜(끊긴때)) {
        판정.set(id, { ...판, 칸: '한도대기', 이유: `${판.이유} — 구독·로그인 문제라 다른 계정으로 바꾸면 깨움` });
        continue;
      }
    }
    const 활동 = Number(r.lastActivityAt) || 0;
    const 앞 = (판.칸 === '보냄' ? 상태.보냄 : 상태.알림)[id];
    const 같은끊김 = Boolean(앞 && Number(앞.활동) === 활동);
    const 앞때 = 앞 ? new Date(Number(앞.때) || 0).toISOString() : undefined;
    if (판.칸 === '직접입력') {
      if (같은끊김) 판정.set(id, { ...판, 칸: '알린뒤그대로', 앞때 });
      continue;
    }
    if (같은끊김 && (Number(앞.횟수) || 1) >= 2) {
      판정.set(id, { ...판, 칸: '보낸뒤그대로', 이유: `${판.이유} — 두 번 보냈는데 움직임이 없음`, 앞때 });
      continue;
    }
    const 하루 = (앞 && Array.isArray(앞.때들) ? 앞.때들 : []).filter((t) => 지금 - Number(t) < 24 * 60 * 분);
    if (!같은끊김 && 판._종류 !== '한도' && 하루.length >= 4) {
      판정.set(id, {
        ...판,
        칸: '보낸뒤그대로',
        이유: `${판.이유} — 하루에 네 번 깨웠는데 또 끊김, 열어서 까닭을 봐 주세요`,
        앞때: new Date(Number(하루[하루.length - 1])).toISOString(),
      });
      continue;
    }
    if (같은끊김) 판정.set(id, { ...판, 다시: true });
  }
}

/** 자동 회차가 보내고 알린 끊김(세션 id → { 활동: lastActivityAt, 때, 횟수: 같은 끊김에 보낸 번, 때들: 하루 안에 보낸 때 }). 공용 저장소 밖(~/.claude)에 둔다. */
function 자동상태경로(env = process.env) {
  return env.SYNK_이어서_자동상태 || path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), '이어서_자동.json');
}

function 자동상태읽기(파일) {
  try {
    const j = JSON.parse(fs.readFileSync(파일, 'utf8'));
    return { 보냄: (j && j.보냄) || {}, 알림: (j && j.알림) || {} };
  } catch {
    return { 보냄: {}, 알림: {} };
  }
}

/** 이번 회차가 보낼 세션과 알릴 세션을 적는다. 8일 지난 줄은 지운다. 쓰지 못하면 알림 글을 돌려준다(판정은 그대로 쓴다). */
function 자동상태쓰기(파일, 상태, 칸들, 기록맵, 지금) {
  const 새 = { 판: 1, 보냄: {}, 알림: {} };
  for (const 쪽 of ['보냄', '알림']) {
    for (const [id, v] of Object.entries(상태[쪽] || {})) if (v && 지금 - Number(v.때) < 자동상태보관) 새[쪽][id] = v;
  }
  const 적기 = (쪽, 목록값) => {
    for (const s of 목록값) {
      const r = 기록맵.get(s.id);
      const 활동 = Number(r && r.lastActivityAt) || 0;
      const 앞 = 새[쪽][s.id];
      const 같은끊김 = Boolean(앞 && Number(앞.활동) === 활동);
      const 때들 = [...((앞 && Array.isArray(앞.때들) && 앞.때들) || []), 지금].filter((t) => 지금 - Number(t) < 24 * 60 * 분).slice(-8);
      새[쪽][s.id] = { 활동, 때: 지금, 횟수: 같은끊김 ? (Number(앞.횟수) || 1) + 1 : 1, 때들 };
    }
  };
  적기('보냄', 칸들.보냄);
  적기('알림', 칸들.직접입력);
  try {
    fs.mkdirSync(path.dirname(파일), { recursive: true });
    fs.writeFileSync(`${파일}.tmp`, JSON.stringify(새, null, 1));
    fs.renameSync(`${파일}.tmp`, 파일);
    return '';
  } catch (e) {
    return `자동상태 파일을 쓰지 못해 다음 회차가 같은 세션에 다시 보낼 수 있습니다: ${짧게(e && e.message, 80)}`;
  }
}

/* 자동 회차가 보내는 글의 둘째 줄 — 나머지는 자동회차.md 「보낼 글」과 한 글자도 다르지 않다(규칙 원문을 한 곳에만 둔다). */
const 자동둘째줄 = '(자동 이어서 예약이 사용량 한도가 풀리거나 앱이 다시 켜진 뒤, 한도·오류·재시작으로 끊긴 세션에 보낸 글이다. 유호님이 이 세션의 내용을 보고 쓴 답이 아니다.)';

/** 자동회차.md 「보낼 글」 절의 첫 코드 블록에서 둘째 줄만 자동 회차 것으로 바꾼 글. 못 읽으면 ''. */
function 자동보낼글(스킬파일 = path.join(__dirname, '자동회차.md')) {
  let 글;
  try {
    글 = fs.readFileSync(스킬파일, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    return '';
  }
  const 절 = 글.indexOf('\n## 보낼 글');
  if (절 < 0) return '';
  const m = 글.slice(절).match(/\n```[^\n]*\n([\s\S]*?)\n```/);
  if (!m) return '';
  const 줄들 = m[1].split('\n');
  if (줄들.length < 4 || !줄들[0].startsWith('이어서 해') || !줄들[1].startsWith('(')) return '';
  줄들[1] = 자동둘째줄;
  return 줄들.join('\n');
}

/** 살아서 차례를 도는 CLI의 앱 세션 id(~/.claude/sessions/<pid>.json의 status busy). 자동 회차는 list_sessions 없이 이것으로 바쁜 세션을 뺀다. */
function 바쁜세션(env = process.env) {
  const 폴더 = env.SYNK_CLAUDE_REGISTRY || path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'sessions');
  const 결과 = [];
  for (const f of 목록(폴더)) {
    if (!/^\d+\.json$/.test(f)) continue;
    let j;
    try {
      j = JSON.parse(fs.readFileSync(path.join(폴더, f), 'utf8'));
    } catch {
      continue;
    }
    if (!j || typeof j.hostSessionId !== 'string' || j.status !== 'busy') continue;
    try {
      process.kill(Number(j.pid), 0);
    } catch (e) {
      if (!e || e.code !== 'EPERM') continue;
    }
    결과.push(j.hostSessionId);
  }
  return 결과;
}

/**
 * 세션마다 칸을 정한다.
 * @param {object[]} 기록들 보관되지 않은 세션 기록(이 세션 포함)
 * @param {Map<string,{종류:string,시각?:number,보정?:boolean,글?:string}>} 끝들 sessionId → 원문 끝판정(원문을 못 찾으면 없음)
 * @param {object} 옵션
 *   self·busy — 이 세션 id, list_sessions의 isRunning 세션(전체 id 또는 local_ 뺀 8자 이상 앞부분)
 *   전부·지금 — 「/이어서 전부」, 지금 시각(ms)
 *   바로보관·바로보관막힘 — 바로보관이 false면(기록 일부를 못 읽음·계정 불확실) 보관 칸을 비우고 그 세션은 깨워서 스스로 정하게 한다
 *   멈춤들·거절들·모드들 — 로그읽기 결과(세션별 멈춤 사건, 다른 세션 글을 받지 않은 시각, 띄울 때의 권한 모드)
 *   문맥들 — sessionId → 마지막 응답의 문맥 토큰
 *   워크트리상태 — 기록 → { 깨끗, 까닭 }(기본은 git으로 센다)
 *   내모드 — 이 세션의 권한 모드(get_session("self").permissionMode)
 */
function 나누기(기록들, 끝들, 옵션) {
  const self = 아이디(옵션.self);
  const { 맞나: 일하나 } = 일하나판(옵션.busy);
  const 전부 = Boolean(옵션.전부);
  const 지금 = 옵션.지금 ?? Date.now();
  const 바로보관 = 옵션.바로보관 !== false;
  const 문맥들 = 옵션.문맥들 || new Map();
  const 보고들 = 옵션.보고들 || new Map();
  const 거절들 = 옵션.거절들 || new Map();
  const 모드들 = 옵션.모드들 || new Map();
  const 워크트리판 = 옵션.워크트리상태 || 워크트리상태;
  const 내가우회 = 옵션.내모드 === 우회모드;
  const 옮김기록 = 옵션.옮김기록 || {};
  const 남은기록 = 기록들.filter((r) => !r.isArchived);
  const 대상 = 남은기록.filter((r) => r.sessionId !== self);
  const 기록맵 = new Map(남은기록.map((r) => [r.sessionId, r]));
  const 내제목 = (기록맵.get(self) && 기록맵.get(self).title) || '이 세션';

  /* 곁 세션 관계(spawnedFrom, 최상위로 떼어 낸 세션은 뺀다). 이 세션도 넣는다 — 곁 세션에서 /이어서를 쳤으면 부모는 이 세션을 기다린다. */
  const 자식들 = new Map();
  for (const r of 남은기록) {
    const p = 곁부모(r);
    if (!p || p === r.sessionId) continue;
    if (!자식들.has(p)) 자식들.set(p, []);
    자식들.get(p).push(r.sessionId);
  }

  /* 예약 실행의 뒤 회차(11-14 점검): 같은 예약의 더 늦게 뜬 회차가 있으면 앞 회차의 남은 일은 그 회차가 origin과 장부에서
   * 이어받는다. 그래서 완료로 끝난 앞 회차는 보고에 「다음 회차 몫」 같은 걸림 표현이 있어도 깨우지 않고 보관한다(워크트리는
   * 아래에서 그대로 본다). 2주 실측에서 예약 회차가 276번 깨어났고 196번은 5분 안에 할 일 없이 끝났다. 한꺼번에 깨어난 회차는
   * 앱의 예약 동시 실행 한도 밖에서 돌아 자리와 메모리를 함께 썼다. 끊긴 회차와 유호님 지시를 기다리는 회차는 위에서 먼저 갈린다. */
  const 예약마지막 = new Map();
  for (const r of 기록들) {
    if (!r.scheduledTaskId) continue;
    const t = Number(r.createdAt) || 0;
    if (t > (예약마지막.get(r.scheduledTaskId) || 0)) 예약마지막.set(r.scheduledTaskId, t);
  }
  const 뒤회차있나 = (r) => Boolean(r.scheduledTaskId) && Number(r.createdAt) > 0 && (예약마지막.get(r.scheduledTaskId) || 0) > Number(r.createdAt);

  const 판정 = new Map();
  for (const r of 대상) {
    const id = r.sessionId;
    const 마지막활동 = Number(r.lastActivityAt) || 0;
    const 기본 = { id, 제목: r.title || '(제목 없음)', 마지막: 날짜(마지막활동) };
    if (워크트리인가(r)) 기본.워크트리 = true;
    const 오래됨 = 지금 - 마지막활동 > 오래기준;
    if (일하나(id)) {
      판정.set(id, { ...기본, 칸: '일하는중' });
      continue;
    }
    /* /loop가 걸어 둔 다음 깨우기가 있으면 앱이 그때 깨운다. */
    if (r.pendingLoopWakeup !== undefined && r.pendingLoopWakeup !== null) {
      판정.set(id, { ...기본, 칸: '일하는중', 이유: '예약된 깨우기 대기' });
      continue;
    }
    /* 지난 /이어서가 새 세션으로 옮겼는데 보관이 거절된 옛 세션(화면에 열려 있었던 것 등). 그 뒤 유호님이 옛 세션에서 다시
     * 일했으면(마지막 활동이 옮긴 때보다 늦음) 옮김을 잊고 지금처럼 가른다. 깨우면 새 세션과 같은 일을 두 번 한다. */
    const 옮긴것 = 옮김기록[id];
    if (옮긴것 && 옮긴것.새 && Number.isFinite(Number(옮긴것.활동)) && 마지막활동 <= Number(옮긴것.활동)) {
      판정.set(id, { ...기본, 칸: '보관', 이유: '새 세션으로 옮긴 옛 세션', 옮긴곳: 옮긴것.새 });
      continue;
    }
    const 끝 = 끝들.get(id);
    const k = 끊김(r, 끝, 지금, 옵션.멈춤들 && 옵션.멈춤들.get(id));
    /* 자동 이어서 예약의 지난 회차는 깨우지 않는다 — 다음 회차가 같은 일을 처음부터 다시 한다. 한도·오류로 시작하자마자 끊긴 회차는
     * 한 일이 없어 보관한다(바로 보관이 켜졌을 때만). 유호님께 남긴 보고(직접 쳐야 함·전달 안 됨)로 끝난 회차는 그대로 둔다. */
    if (r.scheduledTaskId === 자동예약) {
      const 시작못함 = Boolean(k && (k.종류 === '한도' || k.종류 === '오류'));
      if (시작못함 && 바로보관) 판정.set(id, { ...기본, 칸: '보관', 이유: '자동 이어서 회차가 한도·오류로 끊김 — 다음 회차가 이어받음', 자동회차: true });
      else 판정.set(id, { ...기본, 칸: '자동회차', 이유: 시작못함 ? '자동 이어서 회차가 한도·오류로 끊김' : '자동 이어서 지난 회차 — 남긴 보고가 있으면 유호님이 보심' });
      continue;
    }
    const s = 상태(r);
    if (s.도구기다림) 기본.도구기다림 = s.기다림;
    /* 승인·최종 업로드 검토·고르기 대기는 끊김보다 먼저 지킨다. 「이어서 해」를 승인으로 오해할 틈을 아예 주지 않는다. */
    if (s.대기) {
      const 덧 = k && k.종류 !== '멈춤' && k.종류 !== '불명' ? { 이유: `그 뒤 ${이유문구[k.종류]}` } : {};
      판정.set(id, { ...기본, 칸: '유호님차례', 기다림: s.기다림 || s.설명 || '(앱 요약에 적힌 내용 없음)', ...덧 });
      continue;
    }
    /* 원문 끝이 차례 한가운데 모양인데 마지막 줄이 막 쓰였으면, 목록을 읽은 사이에 차례가 시작된 것이다.
     * 보정 줄(다시 뜬 CLI)·앱 종료로 끊긴 것이 분명한 경우는 빼다. */
    const 한가운데 = k && (k.종류 === '재시작' || k.종류 === '답없음') && !k.보정 && !k.확정 && k.시각 && 지금 - k.시각 < 막움직임기준;
    if (한가운데) {
      판정.set(id, { ...기본, 칸: '일하는중', 이유: '막 움직이는 중(원문 기준)' });
      continue;
    }
    if (k && k.종류 !== '멈춤' && k.종류 !== '불명') {
      if (오래됨 && !전부) 판정.set(id, { ...기본, 칸: '오래쉼', 이유: 이유문구[k.종류] });
      else 판정.set(id, { ...기본, 칸: '보냄', 이유: 이유문구[k.종류], ...(k.글 ? { 근거: k.글 } : {}), 끊김: true, _종류: k.종류, _시각: k.시각 || 0 });
      continue;
    }
    if (k && (k.종류 === '멈춤' || k.종류 === '불명')) {
      const 멈춘까닭 = 멈춘까닭문구[k.원인] || (k.종류 === '불명' ? '앱 표식은 멈춤인데 원문·로그로 까닭을 못 가름' : 'Stop으로 멈춤');
      if (전부) 판정.set(id, { ...기본, 칸: '보냄', 이유: `${멈춘까닭}(--전부)`, 끊김: true });
      else 판정.set(id, { ...기본, 칸: '직접멈춤', 이유: 멈춘까닭 });
      continue;
    }
    /* 곁 세션 쪽지가 쌓여 있으면 일을 끝낸 것이 아니다 — 차례를 열어야 그 쪽지를 받는다. */
    const 쪽지남음 = Array.isArray(r.queuedSideSessionNotes) && r.queuedSideSessionNotes.length > 0;
    /* 사이드바에 고정된 세션은 유호님이 남겨 두려는 것이라 앱이 보관을 거절한다. 원문이 끊김 없이 끝났으면 깨워도 할 일 없이
     * 보관만 거절당하고 다시 멈춘다(10-21 「LORA 학습 진행 상황」이 일괄 재개마다 네 번 깨어났다). 그래서 깨우지도 보관하지도
     * 않고 핀도 풀지 않는다. 한도·재시작으로 차례 중간에 끊긴 고정 세션은 위에서 지금처럼 깨웠고, 유호님 지시를 기다리는 고정
     * 세션은 유호님차례가 먼저다. 원문을 못 읽어 끝난 모양을 모르면 지금처럼 깨운다. 도구 응답을 기다리던 세션은 일을 끝낸 것이 아니다. */
    if (고정인가(r) && 끝 && 끝.종류 === '끝남' && !쪽지남음 && !s.도구기다림) {
      판정.set(id, { ...기본, 칸: '고정', 이유: '사이드바 고정 — 마지막 차례가 끊김 없이 끝남' });
      continue;
    }
    if (지금 - 마지막활동 < 방금기준) {
      판정.set(id, { ...기본, 칸: '방금끝남' });
      continue;
    }
    /* 「완료」로 끝났고 걸린 것이 없으면 깨우지 않고 바로 보관한다 — 예약 실행·대화형 모두. 깨우면 대화 전체를 캐시 없이
     * 다시 읽는다(10-20 실측: 확인만 하고 멈춘 세션도 5시간 한도 1%쯤). 확실할 때만 한다: 원문이 보통으로 끝났고, 마지막 보고·
     * 마무리 상자·앱 요약에 남은 일·차단·미확인·유호님 할 일이 없고 끝맺음 말이 있으며, 워크트리면 미커밋·미푸시가 없어야 한다
     * (보관하면 워크트리가 지워진다). 곁 세션은 아래에서 따로 본다. 하나라도 애매하거나 못 읽으면 지금처럼 깨운다.
     * 도구 응답을 기다린다는 요약이 있으면 보고가 깨끗해 보여도 끝난 일이 아니라 깨운다. */
    if (s.상태 === 'completed' && !쪽지남음 && !s.도구기다림) {
      /* 자동 회차는 끊기지 않은 세션을 깨우지도 보관하지도 않는다 — 워크트리 git·마지막 보고 검사를 건너뛴다(세션 수백 개면 몇 분). */
      if (옵션.자동) {
        판정.set(id, { ...기본, 칸: '그대로', 이유: '완료로 끝남 — 자동 회차는 끊긴 세션만 깨움' });
        continue;
      }
      let 막힘 = 바로보관 ? '' : 옵션.바로보관막힘 || '바로 보관을 끔';
      let 뒤회차 = false;
      /* 앱의 비활성 자동 보관에서 빼 둔 세션(autoArchiveExempt)은 유호님이 남겨 둔 것이라 보관하지 않는다(10-20 Fable). */
      if (!막힘 && r.autoArchiveExempt === true) 막힘 = '앱 자동 보관 제외 표시';
      if (!막힘) {
        const 보고 = 보고들.get(id);
        const 요약 = r.postTurnSummary || {};
        const 요약차례 = 요약.summarizes_uuid || r.postTurnSummaryFor || '';
        if (!끝 || 끝.종류 !== '끝남' || !보고 || !보고.온전 || !보고.글) 막힘 = '마지막 보고를 읽지 못함';
        else if (!요약차례 || 보고.uuid !== 요약차례) 막힘 = '앱 요약이 원문 마지막 차례 것인지 확인하지 못함';
        else {
          const 글 = [요약.status_detail, r.turnWrapUp && r.turnWrapUp.description, r.lastTurnReport, 보고.글];
          const 걸림 = 보고걸림(글.filter((x) => typeof x === 'string' && x).join('\n'));
          if (걸림 && 뒤회차있나(r)) 뒤회차 = true;
          else if (걸림) 막힘 = `마지막 보고에 ${걸림}`;
        }
      }
      if (!막힘 && 기본.워크트리) {
        const w = 워크트리판(r);
        if (!w.깨끗) 막힘 = `워크트리 ${w.까닭 || '상태를 모름'}`;
      }
      if (!막힘) 판정.set(id, { ...기본, 칸: '보관', 이유: 뒤회차 ? '예약 실행이 완료로 끝났고 뒤 회차가 이어받음' : r.scheduledTaskId ? '예약 실행이 완료로 끝남' : '완료로 끝났고 남은 일 없음' });
      else if (오래됨 && !전부) 판정.set(id, { ...기본, 칸: '오래쉼', 이유: `완료로 끝났지만 ${막힘}` });
      else 판정.set(id, { ...기본, 칸: '보냄', 이유: `완료로 끝났지만 ${막힘} — 스스로 확인하고 보관` });
      continue;
    }
    if (오래됨) {
      판정.set(id, 전부 ? { ...기본, 칸: '보냄', 이유: '오래 쉬던 세션(--전부)' } : { ...기본, 칸: '오래쉼' });
      continue;
    }
    판정.set(id, { ...기본, 칸: '보냄', 이유: s.도구기다림 ? '도구 응답을 기다리며 쉬는 중 — 끊겼을 수 있으니 상태를 확인하고 잇기' : '끊김 없이 쉬는 중 — 남은 일이 있으면 잇고 없으면 보관' });
  }

  /* 곁 세션 ① 보관: 보관하면 앱이 쉬는 곁 세션(유호님 답을 기다리는 것·멈춘 것 포함)까지 같이 보관하고, 일하는 곁 세션은
   * 남긴 채 결과를 받을 세션만 없앤다. 그래서 곁 세션이 그 아래까지 모두 보관 칸일 때만 보관하고, 아니면 깨우지도 않고 기다린다.
   * 처음 칸을 먼저 찍어 두고 본다 — 판정 순서와 상관없이 막는 세션(손주까지)의 이름이 같게 나온다.
   * 고정 칸은 일을 끝내도 보관 칸이 되지 않으므로 그 위 부모는 계속 기다린다. 앱은 부모를 보관할 때 고정된 곁 세션은 남기지만
   * 그 아래 쉬는 곁 세션은 같이 보관할 목록에 넣는다(머리말) — 고정된 세션의 갈래를 건드리지 않는 쪽으로 둔다. */
  const 처음보관 = new Set([...판정].filter(([, 판]) => 판.칸 === '보관').map(([id]) => id));
  const 못보관 = (id, 본 = new Set()) => {
    if (본.has(id)) return [];
    본.add(id);
    const 걸린 = [];
    for (const c of 자식들.get(id) || []) {
      if (c === self) {
        걸린.push({ 제목: 내제목 });
        continue;
      }
      const 판 = 판정.get(c);
      if (!판) continue;
      if (!처음보관.has(c)) 걸린.push(판);
      else 걸린.push(...못보관(c, 본));
    }
    return 걸린;
  };
  for (const [id, 판] of 판정) {
    if (판.칸 !== '보관') continue;
    const 걸린 = 못보관(id);
    if (!걸린.length) continue;
    const 이유 = 걸린.some((x) => x.칸 === '고정') ? '완료로 끝남 — 고정된 곁 세션이 있어 보관하지 않음' : '완료로 끝남 — 곁 세션이 끝나면 보관';
    판정.set(id, { ...판, 칸: '곁세션대기', 곁: 걸린.slice(0, 5).map((x) => x.제목), 이유 });
  }

  /* 곁 세션 ② 깨우기: 끊기지 않은 부모는, 자식(이 세션 포함)이 일하거나 이번에 깨울 대상이거나 유호님 차례면 기다리게 둔다.
   * 자식이 곁세션대기여도 그 아래가 살아 있다는 뜻이라 같이 센다. 부모가 끊겼으면 그대로 깨운다 —
   * 그때 부모가 스스로 보관해 곁 세션을 휩쓸지 않게 하는 것은 보낼 글이 맡는다. */
  const 살아있는칸 = new Set(['일하는중', '보냄', '곁세션대기', '유호님차례']);
  const 기다리나 = (id, 본 = new Set()) => {
    if (본.has(id)) return [];
    본.add(id);
    const 걸린 = [];
    for (const c of 자식들.get(id) || []) {
      if (c === self) {
        걸린.push(내제목);
        continue;
      }
      const 판 = 판정.get(c);
      if (판 && 살아있는칸.has(판.칸)) 걸린.push(판.제목);
      else 걸린.push(...기다리나(c, 본));
    }
    return 걸린;
  };
  for (const [id, 판] of 판정) {
    if (판.칸 !== '보냄' || 판.끊김) continue;
    const 걸린 = 기다리나(id);
    if (걸린.length) 판정.set(id, { ...판, 칸: '곁세션대기', 곁: 걸린.slice(0, 5), 이유: undefined });
  }

  /* 다른 세션 글을 받지 않을 세션은 보내지 않고 유호님께 직접 치게 먼저 알린다(머리말 「모드 맞춤」). 이 세션도 우회 모드면
   * 갈래가 같아 받으므로 보낸다 — 10-21 실측으로 4개 모두 받았다(우회끼리 표시). */
  for (const [id, 판] of 판정) {
    if (판.칸 !== '보냄') continue;
    const r = 기록맵.get(id);
    const 모드 = r.permissionMode || (모드들.get(id) && 모드들.get(id).모드) || '';
    const 최상위우회 = 모드 === 우회모드 && !곁부모(r);
    const 거절 = 거절들.get(id);
    let 직접 = '';
    if (최상위우회 && !내가우회) 직접 = '최상위·권한 우회 모드라 다른 세션 글을 받지 않음';
    else if (!내가우회 && 거절 && 거절 >= (Number(r.lastActivityAt) || 0) - 분) 직접 = '지난번 다른 세션 글을 받지 않았고 그 뒤 움직임 없음';
    if (직접) 판정.set(id, { ...판, 칸: '직접입력', 직접 });
    else if (최상위우회) 판정.set(id, { ...판, 우회끼리: true });
    /* 우회 모드 곁 세션은 10-20에 3개가 받았지만 14:43 3b6589b9 하나는 받지 않았다(hold=true). 보내되 알림으로 남긴다. */
    else if (모드 === 우회모드 && !내가우회) 판정.set(id, { ...판, 우회곁: true });
  }

  /* 하루 넘게 쉰 세션은 깨우지 않고 새 세션으로 옮긴다(12-16, 아래 「옮기기」 머리말). 보낼 세션과 직접 쳐야 할 세션 모두다 —
   * 옮기기는 다른 세션 글을 받지 않아도 된다. 옮기지 못할 까닭이 있으면 지금처럼 두고 안옮김에 까닭을 붙인다.
   * 자동 회차는 새 세션을 띄우지 못하므로 표시만 하고 자동거르기가 그대로 둔다. */
  for (const [id, 판] of 판정) {
    if (판.칸 !== '보냄' && 판.칸 !== '직접입력') continue;
    const r = 기록맵.get(id);
    if (지금 - (Number(r.lastActivityAt) || 0) <= 옮김기준) continue;
    if (옵션.자동) {
      판정.set(id, { ...판, 하루넘음: true });
      continue;
    }
    const 막힘 = 바로보관 ? 옮김막힘(r, { 자식들, 기록맵, 끝: 끝들.get(id), 워크트리판 }) : 옵션.바로보관막힘 || '바로 보관을 끔';
    if (막힘) {
      판정.set(id, { ...판, 안옮김: 막힘 });
      continue;
    }
    /* 예약 실행은 같은 예약의 뒤 회차가 새 세션 몫을 한다 — 인계문 없이 보관한다. */
    if (뒤회차있나(r)) {
      const { 직접: _직접, 우회끼리: _우회끼리, 우회곁: _우회곁, ...남김 } = 판;
      판정.set(id, { ...남김, 칸: '보관', 이유: `하루 넘게 쉰 예약 실행(${남김.이유 || '쉬는 중'}) — 뒤 회차가 이어받음` });
    } else {
      /* 원래칸은 인계문을 못 쓰면 돌아갈 칸이다(옮김준비). */
      판정.set(id, { ...판, 칸: '옮김', 원래칸: 판.칸, 쉰: `${Math.floor((지금 - (Number(r.lastActivityAt) || 0)) / 일)}일` });
    }
  }

  if (옵션.자동) 자동거르기(판정, 기록맵, 옵션, 지금);

  const 칸들 = { 보냄: [], 직접입력: [], 옮김: [], 보관: [], 일하는중: [], 유호님차례: [], 고정: [], 직접멈춤: [], 곁세션대기: [], 방금끝남: [], 오래쉼: [], 자동회차: [] };
  if (옵션.자동) Object.assign(칸들, { 한도대기: [], 보낸뒤그대로: [], 알린뒤그대로: [], 그대로: [] });
  const 마감 = new Set();
  for (const 판 of 판정.values()) {
    const { 칸, 끊김: _끊김, _종류, _시각, 하루넘음: _하루넘음, ...남김 } = 판;
    if (옵션.자동 && _종류) 남김.끊긴종류 = _종류;
    if (남김.이유 === undefined) delete 남김.이유;
    if (칸 === '보냄' || 칸 === '직접입력' || 칸 === '옮김') {
      const r = 기록맵.get(판.id);
      const 문맥 = 문맥들.get(판.id) || 0;
      if (문맥) 남김.문맥 = 만단위(문맥);
      const 요약 = r.postTurnSummary || {};
      const 글 = [r.title, 요약.status_detail, 요약.needs_action, r.turnWrapUp && r.turnWrapUp.description].filter(Boolean).join(' ');
      if (마감말.test(글)) {
        마감.add(판.id);
        남김.마감 = true;
      }
    }
    칸들[칸].push(남김);
  }
  /* 보내는 차례: 마감이 걸린 세션 → 끊긴 세션 → 최근 것. 보관은 부모를 먼저 한다
   * (부모를 보관하면 끝난 곁 세션이 같이 보관된다). */
  const 끊긴 = new Set([...판정.values()].filter((p) => p.끊김).map((p) => p.id));
  const 시각 = new Map(대상.map((r) => [r.sessionId, Number(r.lastActivityAt) || 0]));
  const 차례 = (a, b) =>
    마감.has(b.id) - 마감.has(a.id) ||
    끊긴.has(b.id) - 끊긴.has(a.id) ||
    시각.get(b.id) - 시각.get(a.id);
  칸들.보냄.sort(차례);
  칸들.직접입력.sort(차례);
  칸들.옮김.sort(차례);
  const 깊이 = (id, n = 0) => {
    const p = 곁부모(기록맵.get(id) || {});
    return p && 기록맵.has(p) && n < 50 ? 깊이(p, n + 1) : n;
  };
  칸들.보관.sort((a, b) => 깊이(a.id) - 깊이(b.id) || 시각.get(b.id) - 시각.get(a.id));
  return 칸들;
}

/* ── 받았나(4단계 다시 보내기) ─────────────────────────────────────────── */

/* send_message가 undelivered(「20초 안에 시작 신호 없음」)를 낸 세션이 그 글을 받았는지, 한 번 더 보내야 하는지 가른다(10-21).
 * 일괄 재개 때 앱이 다시 띄운 CLI에 「이어서 해」를 넘기지 않고 잃어버리는 일이 있다 — 곁 세션 7ba52375가 10-20 22:07·
 * 10-21 06:58·09:31에 그랬다. 세 번 모두 CLI는 3~9초 만에 떴고(앱 로그 Mapping internal session·CycleHealth …
 * hadFirstResponse=false·Starting idle timeout), CLI 대기열(원문 queue-operation)에는 끊긴 백그라운드 작업 알림만 들어갔다가
 * 나왔다. 받은 00:27에는 알림 1.2초 뒤에 /이어서 글이 들어갔다. 몇 분 뒤 다시 보낸 글은 바로 차례를 열었다(07:04:52·09:32:06).
 * 그래서 CLI가 떴다는 줄을 기다렸다가 그 뒤에도 차례가 없으면 한 번만 더 보낸다.
 *   - 다만 7ba52375가 못 받은 네 번(10-21 10:56 포함)은 모두 자동 모드 세션이 보낸 일괄이었고, 받은 글은 모두 우회 모드
 *     세션(00:27 /이어서, 07:04·09:32 부모)이나 사람이 보냈다. 10:56 첫 실제 일괄에서 못 받은 셋도 모두 우회 모드 곁 세션이었고,
 *     자동 모드에서 다시 보낸 글(0a6e197f)도 45초 묶였다. 「넘기지 않음」도 모드 맞춤의 다른 모양일 수 있다 — 그래서 우회 모드
 *     세션이 못 받으면 알림으로 우회 모드 세션에서 /이어서를 치게 권한다(00:27에 우회 모드 14개 모두 받음, 11:16에 우회 모드
 *     세션에서 보낸 글은 10:56에 못 받은 넷이 모두 받음).
 *   - start-timing 줄은 첫 응답이 나와야 찍히고, 그 init은 CLI가 뜬 시간이 아니라 첫 글이 실제로 들어가기까지의 시간이다
 *     (778083·370501·64971ms의 끝이 다음 글이 들어온 22:20:32·07:04:52·09:32:06과 같다). 차례가 돌았다는 증거로만 쓴다.
 *   - 실제로 늦게 뜬 CLI는 늦게라도 받았다(10-21 09:36~09:39 원격 제어 연결이 60초 막혀 70~110초) — 곧바로 다시 보내지 않는다.
 *   - 모드 맞춤으로 묶인 글(앱 로그 CLI undelivered·refused input, peer input … drew no acknowledgement — 45초 뒤부터 찍힌다)은
 *     다시 보내도 또 묶이므로 보내지 않는다. */
const 받았나유예 = 15 * 1000; // CLI가 뜬 뒤 차례가 열리기를 기다리는 몫(00:27에 받을 때는 뜬 지 1초 안에 열렸다)
const 받았나최소 = 50 * 1000; // 보낸 뒤 이만큼은 기다린다 — 묶인 글은 45초 뒤에야 로그에 찍힌다
const 받았나상한 = 5 * 분; // 보낸 뒤 이만큼 지나도 CLI가 뜨지 않으면 다시 보내지 않는다
const 받았나간격 = 3 * 1000;
const 보낸이꼴 = /<cross-session-message from="(local_[0-9a-f-]+)"/;

/**
 * 앱 로그에서 이후(로그는 초 단위라 2초를 덜어 본다)부터 까지 사이에 쓰인 줄만 { 시각, 글 }로, 시각순. 끝에서부터 읽는 범위를
 * 늘린다. 까지는 --지금으로 지난 일괄을 되짚을 때 그 뒤 줄을 빼려고 둔다.
 */
function 로그줄뒤(로그파일들, 이후, 까지 = Infinity) {
  const 기준 = 이후 - 2000;
  const 줄들 = [];
  for (const 파일 of 로그파일들) {
    if (바뀐시각(파일) < 기준) continue;
    for (const 바이트 of 읽기단계) {
      let 읽음;
      try {
        읽음 = 끝읽기(파일, 바이트);
      } catch {
        break;
      }
      let 덮음 = 읽음.처음까지 || 바이트 === 읽기단계[읽기단계.length - 1];
      const 이번 = [];
      for (const 줄 of 읽음.글.split(/\r?\n/)) {
        const m = 줄.match(로그한줄);
        if (!m) continue;
        const 시각 = 로그시각(m[1]);
        if (시각 < 기준) 덮음 = true;
        else if (시각 <= 까지) 이번.push({ 시각, 글: m[2] });
      }
      if (!덮음) continue;
      줄들.push(...이번);
      break;
    }
  }
  return 줄들.sort((a, b) => a.시각 - b.시각);
}

/**
 * 받았나 — 보낸 뒤 앱 로그에 찍힌 세션마다의 첫 사건 시각.
 *   떴음  CLI가 떠 있다: Mapping internal session(글을 넘길 때도 찍힌다)·첫 응답 없이 끝난 CycleHealth 주기·Starting idle timeout
 *   차례  차례가 돌았다: start-timing(새 CLI의 첫 응답 — init도 남긴다)·Stop hook Query completed·첫 응답이 있던 주기(오류로 끝나도)
 *   묶임  다른 세션 글을 승인 대기로 묶었다: CLI undelivered·refused input, peer input … drew no acknowledgement
 *   CLI들 Mapping 줄의 CLI 세션 id(원문 파일 이름)
 */
function 받았나로그사건(줄들, ids) {
  const 사건들 = new Map(ids.map((id) => [id, { CLI들: new Set() }]));
  for (const { 시각, 글 } of 줄들) {
    const 사건 = 사건들.get((글.match(/local_[0-9a-f-]{36}/) || [])[0]);
    if (!사건) continue;
    const 첫 = (칸) => {
      if (사건[칸] === undefined) 사건[칸] = 시각;
    };
    let m;
    if ((m = 글.match(/^Mapping internal session local_\S+ to CLI session ([0-9a-f-]{36})/))) {
      사건.CLI들.add(m[1]);
      첫('떴음');
    } else if ((m = 글.match(/^\[CCD CycleHealth\] \w+ cycle for local_\S+ \(\d+s, hadFirstResponse=(true|false)/))) {
      첫(m[1] === 'true' ? '차례' : '떴음');
    } else if (/^\[WarmLifecycle:\w+\] Starting idle timeout for local_/.test(글)) 첫('떴음');
    else if ((m = 글.match(/^\[CCD start-timing\] local_\S+ .*?\binit=(\d+)ms/))) {
      첫('차례');
      if (사건.init === undefined) 사건.init = Number(m[1]);
    } else if (/^\[Stop hook\] Query completed for session local_/.test(글)) 첫('차례');
    else if (/^\[LocalSessionManager\] (?:CLI (?:undelivered|refused) input|peer input) \S+ for local_/.test(글)) 첫('묶임');
  }
  return 사건들;
}

/**
 * 받았나 — 보낸 뒤 대화 원문에 쓰인 사건의 첫 시각.
 *   받음  이 세션이 보낸 글이 CLI에 들어왔다: 대기열 enqueue나 user 줄의 <cross-session-message from="<이 세션>">
 *   차례  다른 글로 차례가 돌았다: 사람·다른 세션 글, 실제 응답과 API 오류 응답
 *   떴음  CLI가 대기열을 썼다 — 다시 뜬 CLI는 끊긴 백그라운드 작업 알림을 차례 없이 넣고 뺀다(06:58·09:31)
 * 끊긴 작업 알림(task-notification)·도구 결과(보정 줄)·「No response requested.」·메타 줄은 차례로 치지 않는다.
 * 대기열의 remove는 차례 도중에 글을 끼워 넣은 것이라 enqueue만 본다. 까지보다 늦은 줄은 뺀다(로그줄뒤와 같다).
 */
function 받았나원문사건(파일, 이후, self, 까지 = Infinity) {
  const 기준 = 이후 - 2000;
  const 사건 = {};
  const 첫 = (칸, 시각) => {
    if (사건[칸] === undefined || 시각 < 사건[칸]) 사건[칸] = 시각;
  };
  for (const 바이트 of 읽기단계) {
    const { 글, 처음까지 } = 끝읽기(파일, 바이트);
    let 덮음 = 처음까지 || 바이트 === 읽기단계[읽기단계.length - 1];
    const 뒤 = [];
    for (const 줄 of 글.split('\n')) {
      if (!줄.startsWith('{')) continue;
      let j;
      try {
        j = JSON.parse(줄);
      } catch {
        continue;
      }
      const 시각 = Date.parse(j.timestamp) || 0;
      if (!시각) continue;
      if (시각 < 기준) 덮음 = true;
      else if (시각 <= 까지) 뒤.push([j, 시각]);
    }
    if (!덮음) continue;
    for (const [j, 시각] of 뒤) {
      if (j.type === 'queue-operation') {
        첫('떴음', 시각);
        if (j.operation === 'enqueue' && (String(j.content || '').match(보낸이꼴) || [])[1] === self) 첫('받음', 시각);
        continue;
      }
      if (!j.message) continue;
      if (j.type === 'assistant') {
        const 보정 = j.message.model === '<synthetic>' || 답없음문구.test(글만(j).trim());
        if (j.isApiErrorMessage || !보정) 첫('차례', 시각);
        continue;
      }
      if (j.type !== 'user') continue;
      const o = j.origin || {};
      const 내용 = 글만(j);
      const 보낸이 = (o.kind === 'peer' && o.from) || (내용.match(보낸이꼴) || [])[1];
      if (보낸이 === self) {
        첫('받음', 시각);
        continue;
      }
      const 작업알림 = 작업알림인가(j);
      const 도구결과 = 블록들(j).some((b) => b.type === 'tool_result');
      if (!작업알림 && !도구결과 && (보낸이 || o.kind === 'peer' || o.kind === 'human' || (!j.isMeta && 내용.trim()))) 첫('차례', 시각);
    }
    break;
  }
  return 사건;
}

/**
 * 받았나 판정 — 보낸 뒤(이후)의 사건과 지금 시각으로 세션 하나를 가른다.
 *   받음     보낸 글이 CLI에 들어왔다(늦게라도) — 다시 보내지 않는다
 *   움직임   다른 글로 차례가 돌았거나 그 사이 보관됐다 — 이미 일을 시작했으니 다시 보내지 않는다
 *   묶임     모드 맞춤으로 승인 대기에 묶였다 — 다시 보내도 또 묶이므로 보내지 않는다
 *   모름     세션 기록이 없다 — 보내지 않는다
 *   다시보냄 CLI가 떴는데 뜬 뒤 유예(15초)·보낸 뒤 최소(50초)가 지나도 차례가 없다 — 글을 잃어버렸으니 한 번 더 보낸다
 *   안뜸     보낸 뒤 상한(5분)이 지나도 CLI가 뜨지 않았다 — 다시 보내지 않는다
 *   기다림   아직 가를 수 없다
 */
function 받았나판정(사건, { 이후, 지금, 유예 = 받았나유예, 최소 = 받았나최소, 상한 = 받았나상한 }) {
  if (사건.받음 !== undefined) return { 판: '받음', 시각: 사건.받음 };
  if (사건.보관됨) return { 판: '움직임', 까닭: '그 사이 보관됨' };
  if (사건.차례 !== undefined) return { 판: '움직임', 시각: 사건.차례, 까닭: '보낸 글 말고 다른 글로 차례가 돎' };
  if (사건.묶임 !== undefined) return { 판: '묶임', 시각: 사건.묶임 };
  if (사건.기록없음) return { 판: '모름' };
  if (사건.떴음 !== undefined) {
    return 지금 >= Math.max(사건.떴음 + 유예, 이후 + 최소) ? { 판: '다시보냄', 떴음: 사건.떴음 } : { 판: '기다림' };
  }
  return 지금 >= 이후 + 상한 ? { 판: '안뜸' } : { 판: '기다림' };
}

/** 받았나 — 세션마다 보낸 뒤(이후~까지)의 사건을 앱 로그·세션 기록·대화 원문에서 모은다. 찾은 원문 경로는 캐시에 둔다. */
function 받았나모으기(ids, { self, 이후, 까지 = Infinity, 로그파일들, 기록폴더, 원문뿌리, 캐시 = new Map() }) {
  const 로그 = 받았나로그사건(로그줄뒤(로그파일들, 이후, 까지), ids);
  const 사건들 = new Map();
  for (const id of ids) {
    const { CLI들, ...사건 } = 로그.get(id);
    const 기록파일 = path.join(기록폴더, `${id}.json`);
    let 기록 = null;
    try {
      /* 몇 개만 읽으니 보관된 기록도 파싱한다(보고에 제목을 남긴다). */
      const j = JSON.parse(fs.readFileSync(기록파일, 'utf8'));
      if (j.title) 사건.제목 = j.title;
      if (j.permissionMode) 사건.모드 = j.permissionMode;
      if (j.isArchived === true) 사건.보관됨 = true;
      else 기록 = j;
    } catch {
      /* 앱·미러가 쓰는 중이라 깨져 보이면 이번에는 건너뛰고 다음에 다시 읽는다 */
      if (!fs.existsSync(기록파일)) 사건.기록없음 = true;
    }
    const cli들 = new Set([...(기록 && 기록.cliSessionId ? [기록.cliSessionId] : []), ...CLI들]);
    for (const cli of cli들) {
      const 열쇠 = `${id}|${cli}`;
      if (!캐시.get(열쇠)) {
        const p = 원문찾기(원문뿌리, { ...(기록 || {}), cliSessionId: cli });
        if (p) 캐시.set(열쇠, p);
      }
      const 파일 = 캐시.get(열쇠);
      if (!파일) continue;
      let 원;
      try {
        원 = 받았나원문사건(파일, 이후, self, 까지);
      } catch {
        continue;
      }
      for (const [칸, 시각] of Object.entries(원)) if (사건[칸] === undefined || 시각 < 사건[칸]) 사건[칸] = 시각;
    }
    사건들.set(id, 사건);
  }
  return 사건들;
}

/**
 * 받았나 — 세션을 모두 가를 때까지 간격마다 다시 모아 판정한다. 끝(보낸 뒤 상한 + 유예)이 되면 멈추고, 그때도 기다림인 세션은
 * CLI가 떴으면 다시보냄, 아니면 안뜸으로 둔다. 한번이면(--지금 — 시험·점검) 한 번만 보고 기다림을 그대로 둔다.
 * 모으기(남은 id들, 지금) → id별 사건. 도구.시계·도구.잠깐은 시험이 바꿔 끼운다.
 */
function 받았나기다리기(ids, 모으기, 옵션, 도구 = {}) {
  const 시계 = 도구.시계 || Date.now;
  const 쉬기 = 도구.잠깐 || 잠깐;
  const { 이후 } = 옵션;
  const 유예 = 옵션.유예 ?? 받았나유예;
  const 최소 = 옵션.최소 ?? 받았나최소;
  const 상한 = 옵션.상한 ?? 받았나상한;
  const 간격 = 옵션.간격 ?? 받았나간격;
  /* 상한 직전에 뜬 CLI도 유예까지는 본다. --보낸때를 늦게 넘겨도 이 실행이 상한 + 유예를 넘기지 않는다. */
  const 끝 = Math.min(이후, 시계()) + 상한 + 유예 + 간격;
  const 판들 = new Map();
  let 사건들 = new Map();
  for (;;) {
    const 지금 = 시계();
    const 남은 = ids.filter((id) => !판들.has(id));
    사건들 = 모으기(남은, 지금);
    for (const id of 남은) {
      const 사건 = 사건들.get(id) || {};
      const 판 = 받았나판정(사건, { 이후, 지금, 유예, 최소, 상한 });
      if (판.판 !== '기다림') 판들.set(id, { ...판, 사건 });
    }
    if (판들.size === ids.length || 옵션.한번 || 지금 >= 끝) break;
    쉬기(간격);
  }
  for (const id of ids) {
    if (판들.has(id) || 옵션.한번) continue;
    const 사건 = 사건들.get(id) || {};
    판들.set(id, 사건.떴음 !== undefined ? { 판: '다시보냄', 떴음: 사건.떴음, 사건 } : { 판: '안뜸', 사건 });
  }
  return 판들;
}

/**
 * 4단계 받았나 — undelivered 세션이 받았는지 가르고, 한 번 더 보낼 세션(다시보냄)을 고른다.
 * 다시보낸뒤(두 번째로 보낸 뒤)에는 세 번째를 보내지 않으므로 다시보냄도 전달안됨으로 둔다.
 */
function 받았나실행(옵션, env) {
  const self = 아이디(옵션.self);
  const ids = [...new Set(String(옵션.받았나).split(/[\s,]+/).filter(Boolean).map(아이디))];
  if (!ids.length) return { ok: false, 까닭: '--받았나에 가를 세션이 없습니다. send_message가 undelivered를 낸 세션 id를 쉼표로 넘기세요.' };
  const 이후 = Date.parse(옵션.보낸때 || '');
  if (!Number.isFinite(이후)) {
    return { ok: false, 까닭: `--보낸때를 시각으로 읽지 못했습니다: ${옵션.보낸때 || '(빈 값)'} — 3단계(두 번째면 앞 받았나) 출력의 지금을 넘기세요.` };
  }
  const 고정 = 옵션.지금 ? Date.parse(옵션.지금) : null;
  if (옵션.지금 && !Number.isFinite(고정)) return { ok: false, 까닭: `--지금 값을 시각으로 읽지 못했습니다: ${옵션.지금}` };
  const 시계 = 고정 !== null ? () => 고정 : Date.now;
  if (이후 > 시계() + 분) return { ok: false, 까닭: `--보낸때가 지금보다 늦습니다: ${옵션.보낸때}` };
  const 상한 = 옵션.상한 === undefined ? 받았나상한 : Number(옵션.상한) * 1000;
  if (!(상한 > 0)) return { ok: false, 까닭: `--상한(초) 값을 읽지 못했습니다: ${옵션.상한 || '(빈 값)'}` };

  const 로그목록 = () =>
    옵션.로그 ? 목록(옵션.로그).filter((f) => /^main\d*\.log$/i.test(f)).map((f) => path.join(옵션.로그, f)) : 옵션.기록 ? [] : 로그후보(env);
  let 폴더 = 옵션.기록;
  if (!폴더) {
    const 찾음 = 지금계정폴더({ 뿌리들: 세션뿌리후보(env), 로그인: 로그읽기(로그목록()).로그인 });
    if (!찾음) return { ok: false, 까닭: '앱 세션 기록 폴더(claude-code-sessions)를 찾지 못했습니다.' };
    폴더 = 찾음.폴더;
  }
  const 원문뿌리 = 옵션.원문 || path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
  const 캐시 = new Map();
  const 제목들 = new Map();
  let 로그없음 = false;
  const 모으기 = (남은, 까지) => {
    const 로그파일들 = 로그목록();
    if (!로그파일들.length && !옵션.기록) 로그없음 = true;
    const 사건들 = 받았나모으기(남은, { self, 이후, 까지, 로그파일들, 기록폴더: 폴더, 원문뿌리, 캐시 });
    for (const [id, 사건] of 사건들) if (사건.제목) 제목들.set(id, 사건.제목);
    return 사건들;
  };
  const 판들 = 받았나기다리기(ids, 모으기, { 이후, 상한, 한번: 고정 !== null }, { 시계 });

  const 결과 = { ok: true, 차례: 옵션.다시보낸뒤 ? 2 : 1, 지금: new Date(시계()).toISOString(), 받음: [], 움직임: [], 다시보냄: [], 전달안됨: [], 기다림: [], 알림: [] };
  const 상한글 = 상한 % 분 === 0 ? `${상한 / 분}분` : `${Math.round(상한 / 1000)}초`;
  for (const id of ids) {
    const 판 = 판들.get(id) || { 판: '기다림' };
    const 사건 = 판.사건 || {};
    const s = { id, 제목: 제목들.get(id) || '(제목 없음)' };
    if (사건.모드 === 우회모드) s.우회 = true;
    if (사건.init !== undefined) s.init = `${Math.round(사건.init / 1000)}초`;
    if (판.판 === '받음') 결과.받음.push({ ...s, 받은때: 시각표시(판.시각) });
    else if (판.판 === '움직임') 결과.움직임.push({ ...s, 까닭: 판.까닭 });
    else if (판.판 === '다시보냄' && !옵션.다시보낸뒤) 결과.다시보냄.push({ ...s, 떴음: 시각표시(판.떴음) });
    else if (판.판 === '다시보냄') 결과.전달안됨.push({ ...s, 까닭: '다시 보낸 글도 CLI에 들어가지 않음(CLI는 떠 있음)' });
    else if (판.판 === '묶임') 결과.전달안됨.push({ ...s, 까닭: '다른 세션 글을 승인 대기로 묶음(모드 맞춤) — 다시 보내도 또 묶여서 보내지 않음' });
    else if (판.판 === '안뜸') 결과.전달안됨.push({ ...s, 까닭: `보낸 뒤 ${상한글} 안에 CLI가 뜨지 않음` });
    else if (판.판 === '모름') 결과.전달안됨.push({ ...s, 까닭: '세션 기록을 찾지 못함' });
    else 결과.기다림.push(s);
  }
  if (로그없음) 결과.알림.push('앱 로그(main.log)를 찾지 못해 대화 원문만으로 가렸습니다 — CLI가 떴는지 몰라 상한까지 기다렸을 수 있습니다.');
  /* 우회 모드 세션은 자동 모드에서 보낸 글을 받지 않을 때가 있고, 그때는 다시 보내도 묶인다(10-21 10:56 0a6e197f). */
  const 우회못받음 = 결과.전달안됨.filter((s) => s.우회).length;
  if (우회못받음 && 옵션.내모드 && 옵션.내모드 !== 우회모드) {
    결과.알림.push(
      `전달 안 됨 ${우회못받음}개는 권한 우회 모드 세션이라 이 세션(${옵션.내모드})이 보낸 글은 다시 보내도 묶일 수 있습니다. ` +
        '우회 모드 세션에서 /이어서를 치면 받습니다(10-21 00:27에 우회 모드 14개, 11:16에 10:56에 못 받은 넷 모두 받음).',
    );
  }
  return 결과;
}

/* ── 옮기기(하루 넘게 쉰 세션 → 인계문 → 새 세션) ─────────────────────── */

/* 2026-12-16 유호님 「하루 지난 세션들은 인계문서로 새 세션에서 시작되도록 가능할까? 기존 세션은 자동으로 보관하고말야」.
 * 마지막 활동이 하루보다 오래된 세션은 깨워서 대화 전체를 다시 읽히지 않는다. 하루를 쉬면 캐시가 식어 깨우는 순간 대화
 * 전체(크면 수십만 토큰)를 캐시 없이 다시 읽고, 그 사이 다른 세션이 저장소와 정본을 바꿔(12-14 전사 문서 정리처럼) 옛 대화의
 * 전제가 낡는다. 그래서 고르기가 옛 대화 원문에서 인계문을 뽑아 두고, /이어서를 친 세션이 그 인계문으로 새 세션을 띄운 뒤
 * 옛 세션을 보관한다. 옛 세션을 깨워 인계문을 쓰게 하지 않는다 — 깨우는 것 자체가 줄이려는 비용이고, 다른 세션 글을 받지 않는
 * 세션도 있으며, 깨운 세션이 띄우는 새 세션은 사람이 보낸 글이 아니라 카드로만 올라간다.
 * 인계문은 Claude Code가 압축할 때 남긴 마지막 요약(「All user messages」 「Pending tasks」 「Current work」 「Next step」)과 그 뒤
 * 대화를 그대로 옮긴다 — 옛 세션이 지금 문맥에 쥐고 있는 것과 같은 재료다. 압축이 없었으면 대화 전체에서 유호님 말씀은 모두,
 * 답과 도구는 최근 것부터 예산만큼 넣는다. 큰 도구 결과와 생각 글은 뺀다. 더 필요하면 새 세션이 원문 경로에서 찾아 읽는다.
 * 옮기지 않고 지금처럼 두는 세션(옮김막힘):
 *   - 사이드바 고정·앱 자동 보관 제외 표시 — 유호님이 남겨 둔 세션이고 앱이 보관을 거절한다.
 *   - 곁 세션이 남아 있다 — 옛 세션을 보관하면 앱이 쉬는 곁 세션까지 같이 보관한다.
 *   - 띄운 부모 세션이 남아 있다 — 부모가 이 세션의 결과를 기다린다. 새 세션은 부모와 이어지지 않는다.
 *   - 대화 원문을 읽지 못했다.
 *   - 워크트리에 미커밋·미푸시나 무시된 산출물이 있다 — 보관하면 워크트리가 지워진다.
 * 예약 실행은 같은 예약의 뒤 회차가 새 세션 몫을 하므로 인계문 없이 보관한다. 뒤 회차가 없으면 다른 세션과 같다.
 * 옮긴 기록(~/.claude/이어서_옮김.json): 인계문을 쓸 때 옛 세션의 마지막 활동을 적고, 새 세션을 띄우면 --옮겼음이 새 세션 id를
 * 적는다. 옛 세션 보관이 거절되면(화면에 열림 등) 다음 고르기가 이 기록으로 새 세션을 또 띄우지 않고 보관만 다시 한다.
 */
const 옮김기준 = 일;
const 옮김기록보관 = 30 * 일;
const 인계예산 = 60000; // 「그 뒤 대화」 칸의 글자 수
const 요약예산 = 40000;
const 사람글최대 = 6000;
const 옛사람글최대 = 1500;
const 답글최대 = 2500;
const 마지막답최대 = 8000;
const 인계읽기단계 = [16, 64, 128].map((mb) => mb * 1024 * 1024);
const 인계앞읽기 = 4 * 1024 * 1024;
const 남긴줄찾기 = 32 * 1024 * 1024;
const 인계줄최대 = 4 * 1024 * 1024;
const 압축표 = Buffer.from('"isCompactSummary":true');
const 경계표 = Buffer.from('"subtype":"compact_boundary"');
/* 무엇을 했는지 보여 주지 않는 도구(읽기·찾기·계획 목록)는 인계문에 적지 않는다. */
const 안적을도구 = /^(?:Read|Grep|Glob|LS|ToolSearch|TodoWrite|TaskList|TaskGet|mcp__ccd_turn__update_plan|mcp__ccd_session_mgmt__(?:get_session|list_sessions|list_events|get_usage)|mcp__Claude_Browser__(?:read_page|get_page_text|find|read_console_messages|read_network_requests|tabs_context)|ListAgents)$/;
const 파일도구 = /^(?:Edit|Write|MultiEdit|NotebookEdit)$/;
const 노력순 = ['low', 'medium', 'high', 'xhigh', 'max'];
const 모드순 = { default: 0, plan: 0, acceptEdits: 1, auto: 2, bypassPermissions: 3 };

/** 옮길 수 없는 까닭(없으면 ''). 판정은 위 머리말. */
function 옮김막힘(r, { 자식들, 기록맵, 끝, 워크트리판 }) {
  if (고정인가(r)) return '사이드바 고정';
  if (r.autoArchiveExempt === true) return '앱 자동 보관 제외 표시';
  if ((자식들.get(r.sessionId) || []).length) return '곁 세션이 남아 있음';
  const p = 곁부모(r);
  if (p && 기록맵.has(p)) return '띄운 세션이 남아 있음';
  if (!끝 || 끝.종류 === '모름') return '대화 원문을 읽지 못함';
  if (워크트리인가(r)) {
    const w = 워크트리판(r, { 무시도: true });
    if (!w.깨끗) return `워크트리 ${w.까닭 || '상태를 모름'}`;
  }
  return '';
}

/** 설정 폴더(CLAUDE_CONFIG_DIR, 없으면 집/.claude). 집 폴더를 모르면 ''(시험이 빈 env로 부를 때 — 진짜 집에 쓰지 않는다). */
function 설정폴더(env) {
  if (env.CLAUDE_CONFIG_DIR) return env.CLAUDE_CONFIG_DIR;
  const 집 = env.USERPROFILE || env.HOME;
  return 집 ? path.join(집, '.claude') : '';
}

function 옮김기록경로(env = process.env) {
  if (env.SYNK_이어서_옮김기록) return env.SYNK_이어서_옮김기록;
  const 폴더 = 설정폴더(env);
  return 폴더 ? path.join(폴더, '이어서_옮김.json') : '';
}

function 인계폴더경로(env = process.env) {
  if (env.SYNK_이어서_인계폴더) return env.SYNK_이어서_인계폴더;
  const 폴더 = 설정폴더(env);
  return 폴더 ? path.join(폴더, '이어서_인계') : '';
}

/** 옮긴 기록 — 옛 세션 id → { 활동: 그때 마지막 활동, 때: 인계문을 쓴 때, 인계문, 새: 새 세션 id(띄운 뒤) }. */
function 옮김기록읽기(파일) {
  if (!파일) return {};
  try {
    const j = JSON.parse(fs.readFileSync(파일, 'utf8'));
    return (j && j.옮김 && typeof j.옮김 === 'object' && j.옮김) || {};
  } catch {
    return {};
  }
}

/** 30일 지난 줄은 지우고 쓴다. 쓰지 못하면 알림 글을 돌려준다. */
function 옮김기록쓰기(파일, 옮김, 지금) {
  const 새 = {};
  for (const [id, v] of Object.entries(옮김 || {})) {
    if (v && 지금 - Math.max(Number(v.때) || 0, Number(v.띄운때) || 0) < 옮김기록보관) 새[id] = v;
  }
  try {
    fs.mkdirSync(path.dirname(파일), { recursive: true });
    fs.writeFileSync(`${파일}.tmp`, JSON.stringify({ 판: 1, 옮김: 새 }, null, 1));
    fs.renameSync(`${파일}.tmp`, 파일);
    return '';
  } catch (e) {
    return `옮긴 기록을 쓰지 못해 옛 세션 보관이 거절되면 다음 /이어서가 새 세션을 한 번 더 띄울 수 있습니다: ${짧게(e && e.message, 80)}`;
  }
}

/** 파일의 [시작, 끝) 바이트. */
function 조각읽기(파일, 시작, 끝) {
  const 버퍼 = Buffer.alloc(Math.max(0, 끝 - 시작));
  const fd = fs.openSync(파일, 'r');
  try {
    let 읽음 = 0;
    while (읽음 < 버퍼.length) {
      const n = fs.readSync(fd, 버퍼, 읽음, 버퍼.length - 읽음, 시작 + 읽음);
      if (!n) break;
      읽음 += n;
    }
  } finally {
    fs.closeSync(fd);
  }
  return 버퍼;
}

/** 버퍼의 [시작, 끝) 안의 user·assistant 줄을 JSON으로 하나씩 넘긴다. 너무 긴 줄(그림·큰 도구 결과)과 곁 에이전트 줄은 건너뛴다. */
function 줄마다(버퍼, 시작, 끝, 받기) {
  let s = 시작;
  while (s < 끝) {
    let e = 버퍼.indexOf(10, s);
    if (e < 0 || e > 끝) e = 끝;
    if (e - s <= 인계줄최대) {
      const 줄 = 버퍼.toString('utf8', s, e);
      if (줄.includes('"type":"user"') || 줄.includes('"type":"assistant"')) {
        let j = null;
        try {
          j = JSON.parse(줄);
        } catch {
          j = null;
        }
        if (j && (j.type === 'user' || j.type === 'assistant') && j.message && !j.isSidechain) 받기(j);
      }
    }
    s = e + 1;
  }
}

function 알림요약(글) {
  const m = String(글).match(/<summary>([\s\S]*?)<\/summary>/);
  return 짧게(m ? m[1] : 글.replace(/<[^>]+>/g, ' '), 200);
}

/** 사람 글에서 앱이 붙인 system-reminder를 빼고, 그림은 [그림]으로 둔다. */
function 사람글(항목) {
  const c = 항목.message.content;
  const 조각 = typeof c === 'string' ? [c] : (Array.isArray(c) ? c : []).map((b) => (b.type === 'text' ? b.text || '' : b.type === 'image' ? '[그림]' : ''));
  return 조각
    .join('\n')
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
    .trim();
}

/** 도구 부름 한 줄. 안 적을 도구면 ''. */
function 도구한줄(b) {
  const 이름 = String(b.name || '');
  const 입력 = b.input || {};
  if (안적을도구.test(이름)) return '';
  if (/^(?:Bash|PowerShell)$/.test(이름)) {
    const 명령 = 짧게(입력.command, 220);
    return 입력.description ? `${이름}: ${짧게(입력.description, 100)} — \`${명령}\`` : `${이름}: \`${명령}\``;
  }
  if (파일도구.test(이름)) return `${이름}: ${입력.file_path || 입력.notebook_path || ''}`;
  if (/^(?:Agent|Task)$/.test(이름)) return `${이름}: ${짧게(입력.description || 입력.prompt, 120)}`;
  if (이름 === 'Skill') return `스킬: ${입력.skill || ''} ${짧게(입력.args, 80)}`.trim();
  if (/SendMessage|send_message$/.test(이름)) return `${이름} → ${입력.to || 입력.session_id || ''}: ${짧게(입력.message, 160)}`;
  if (/start_session$/.test(이름)) return `새 세션 띄움: ${짧게(입력.title, 80)}`;
  if (/archive_session$/.test(이름)) return `세션 보관: ${입력.session_id || ''}`;
  let 글 = '';
  try {
    글 = JSON.stringify(입력);
  } catch {
    글 = '';
  }
  return `${이름}: ${짧게(글, 140)}`;
}

/** 커밋 문구(바로올리기 -m, git commit -m). */
function 커밋문구(명령) {
  const m = String(명령 || '').match(/(?:바로올리기\.js|git\s+commit)[^\n]*?\s-m\s+(?:"([^"]+)"|'([^']+)')/);
  return m ? 짧게(m[1] || m[2], 120) : '';
}

/** 예약 실행 첫 글 — 앱이 앞에 붙이는 공통 안내(「This is an automated run … the correct output.」)는 빼고 예약 이름과 할 일만 둔다. */
function 예약지시글(글) {
  const 이름 = (String(글).match(/<scheduled-task\s+name="([^"]+)"/) || [])[1] || '';
  let s = String(글).replace(/<\/?scheduled-task[^>]*>/g, ' ');
  s = s.replace(/This is an automated run of a scheduled task\.[\s\S]*?producing a report of what you found is the correct output\.\s*/, '');
  s = 짧게(s, 1500);
  return 이름 ? `${이름}: ${s}` : s;
}

/** 원문 줄 하나 → 인계문 사건들 { 종류: 사람·답·도구·알림·예약·다른세션·멈춤·끊김, 시각, 글 } 과 손댄 파일·커밋. */
function 인계사건(j) {
  const 시각 = Date.parse(j.timestamp) || 0;
  const 사건 = [];
  const 파일들 = [];
  const 커밋들 = [];
  if (j.type === 'user') {
    if (j.isCompactSummary) return { 사건, 파일들, 커밋들 };
    const 블록 = 블록들(j);
    if (블록.some((b) => b.type === 'tool_result')) return { 사건, 파일들, 커밋들 };
    const o = j.origin || {};
    const 글 = 사람글(j);
    if (!글) return { 사건, 파일들, 커밋들 };
    if (/^\s*\[Request interrupted by user/.test(글)) 사건.push({ 종류: '멈춤', 시각, 글: /for tool use/.test(글) ? '도구를 쓰던 중에 차례가 끊김(멈춤이나 새 글)' : '차례가 중간에 끊김(멈춤이나 새 글)' });
    else if (o.kind === 'task-notification' && o.subkind === 'scheduled-trigger') 사건.push({ 종류: '예약', 시각, 글: 예약지시글(글) });
    else if (o.kind === 'task-notification' || /^\s*<task-notification>/.test(글)) 사건.push({ 종류: '알림', 시각, 글: 알림요약(글) });
    else if (o.kind === 'peer' || /<cross-session-message/.test(글)) 사건.push({ 종류: '다른세션', 시각, 글: 짧게(글.replace(/<[^>]+>/g, ' '), 400) });
    else if (o.kind === 'human' || (!o.kind && !j.isMeta && !/^\s*<(?:local-command-|command-message)/.test(글))) 사건.push({ 종류: '사람', 시각, 글 });
    return { 사건, 파일들, 커밋들 };
  }
  if (j.isApiErrorMessage) {
    사건.push({ 종류: '끊김', 시각, 글: 짧게(글만(j), 160) });
    return { 사건, 파일들, 커밋들 };
  }
  for (const b of 블록들(j)) {
    if (b.type === 'text') {
      const 글 = String(b.text || '').trim();
      if (글 && !답없음문구.test(글)) 사건.push({ 종류: '답', 시각, 글 });
    } else if (b.type === 'tool_use') {
      const 입력 = b.input || {};
      if (파일도구.test(String(b.name)) && (입력.file_path || 입력.notebook_path)) 파일들.push(입력.file_path || 입력.notebook_path);
      const 커밋 = /^(?:Bash|PowerShell)$/.test(String(b.name)) ? 커밋문구(입력.command) : '';
      if (커밋) 커밋들.push(커밋);
      const 줄 = 도구한줄(b);
      if (줄) 사건.push({ 종류: '도구', 시각, 글: 줄 });
    }
  }
  return { 사건, 파일들, 커밋들 };
}

/** 압축 요약 줄의 글 — 앱이 붙인 도구 목록과 「요약을 알은체하지 말고 이어 가라」는 CLI용 맺음말은 뺀다(원문 경로 줄은 둔다). */
function 압축요약글(j) {
  const c = j.message && j.message.content;
  const 글 = typeof c === 'string' ? c : (Array.isArray(c) ? c : []).map((b) => (b.type === 'text' ? b.text || '' : '')).join('\n');
  let s = 글.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '');
  s = s.replace(/\n*Continue the conversation from where it left off[\s\S]*?(?=\n\n|$)/, '');
  s = s.replace(/\n*The messages after this summary are the most recent messages[\s\S]*?(?=\n\n|$)/, '');
  // CLI가 요약 앞뒤에 붙이는 안내 줄(이어 받는 세션용 말)은 인계문에 쓸모가 없다. 원문 경로는 머리에 따로 적는다.
  s = s.replace(/^\s*This session is being continued from a previous conversation[^\n]*\n*/, '');
  s = s.replace(/^\s*Summary:\s*\n/, '');
  s = s.replace(/\n*If you need specific details from before compaction[^\n]*(?=\n|$)/, '');
  s = s.replace(/\n*Of the tools listed above, you can't call these directly[^\n]*(?=\n|$)/, '');
  s = s.trim();
  return s.length > 요약예산 ? `${s.slice(0, 요약예산)}\n\n(… 요약 뒷부분은 원문에 있다)` : s;
}

/**
 * 대화 원문에서 인계 재료를 읽는다. 끝에서부터 16·64·128MB를 읽어 마지막 압축 요약 줄을 찾는다.
 *   요약 — 마지막 압축 요약 { 글, 시각 } (없으면 null)
 *   사건들 — 압축 때 그대로 남긴 최근 대화(경계 줄의 preservedMessages)와 요약 뒤 대화. 요약이 없으면 읽은 범위 전부.
 *   앞빠짐·처음 — 요약 없이 128MB 안에 처음이 들지 않았으면 앞 4MB에서 첫 유호님 말씀 다섯 개를 따로 읽는다.
 *   파일들·커밋들 — 그 범위에서 손댄 파일과 커밋 문구.
 */
function 원문인계읽기(파일) {
  const 크기 = fs.statSync(파일).size;
  let 창 = 0;
  let 버퍼 = Buffer.alloc(0);
  let 요약자리 = -1;
  for (const 바이트 of 인계읽기단계) {
    창 = Math.max(0, 크기 - 바이트);
    버퍼 = 조각읽기(파일, 창, 크기);
    요약자리 = 버퍼.lastIndexOf(압축표);
    if (요약자리 >= 0 || 창 === 0) break;
  }
  const 줄머리 = (i) => 버퍼.lastIndexOf(10, i) + 1;
  const 줄끝 = (i) => {
    const e = 버퍼.indexOf(10, i);
    return e < 0 ? 버퍼.length : e;
  };
  const 첫줄 = 창 === 0 ? 0 : 버퍼.indexOf(10) + 1;
  const 결과 = { 요약: null, 사건들: [], 처음: [], 앞빠짐: false, 파일들: [], 커밋들: [] };
  const 담기 = (j) => {
    const { 사건, 파일들, 커밋들 } = 인계사건(j);
    결과.사건들.push(...사건);
    결과.파일들.push(...파일들);
    결과.커밋들.push(...커밋들);
  };
  let 뒤시작 = 첫줄;
  if (요약자리 >= 0) {
    const s = 줄머리(요약자리);
    const e = 줄끝(요약자리);
    const j = JSON.parse(버퍼.toString('utf8', s, e));
    결과.요약 = { 글: 압축요약글(j), 시각: Date.parse(j.timestamp) || 0 };
    뒤시작 = e + 1;
    const 경계 = 버퍼.lastIndexOf(경계표, s);
    if (경계 >= 0) {
      let 남긴 = null;
      try {
        const bj = JSON.parse(버퍼.toString('utf8', 줄머리(경계), 줄끝(경계)));
        const pm = bj.compactMetadata && bj.compactMetadata.preservedMessages;
        if (pm && Array.isArray(pm.uuids) && pm.uuids.length) 남긴 = new Set(pm.uuids);
      } catch {
        남긴 = null;
      }
      const 경계머리 = 줄머리(경계);
      if (남긴) 줄마다(버퍼, Math.max(첫줄, 경계머리 - 남긴줄찾기), 경계머리, (j2) => 남긴.has(j2.uuid) && 담기(j2));
    }
  }
  줄마다(버퍼, 뒤시작, 버퍼.length, 담기);
  if (!결과.요약 && 창 > 0) {
    결과.앞빠짐 = true;
    const 앞 = 조각읽기(파일, 0, Math.min(크기, 인계앞읽기));
    줄마다(앞, 0, 앞.length, (j) => {
      if (결과.처음.length < 5) for (const x of 인계사건(j).사건) if (x.종류 === '사람' && 결과.처음.length < 5) 결과.처음.push(x);
    });
  }
  return 결과;
}

/** KST 「2026-12-15 10:20」. */
function 긴날짜(ms) {
  if (!ms) return '';
  return new Date(ms + 9 * 60 * 분).toISOString().slice(0, 16).replace('T', ' ');
}

function 자르기(글, 최대) {
  const s = String(글 || '');
  return s.length > 최대 ? `${s.slice(0, 최대)}\n(… ${s.length - 최대}자 줄임, 원문에 있다)` : s;
}

/**
 * 인계문(마크다운). 사람 말씀은 모두 넣고(오래된 것은 줄여서), 답·도구·알림은 최근 것부터 인계예산만큼 넣는다.
 * @param r 옛 세션 기록 @param 판 그 세션의 판정(이유·근거) @param 원문 대화 원문 경로 @param 읽음 원문인계읽기 결과
 */
function 인계문만들기(r, 판, 원문, 읽음, 지금) {
  const 쉰일 = Math.floor((지금 - (Number(r.lastActivityAt) || 0)) / 일);
  const 줄 = [];
  줄.push(`# 인계: ${r.title || '(제목 없음)'}`, '');
  줄.push(
    `/이어서가 ${긴날짜(지금)}에 옛 세션의 앱 기록과 대화 원문에서 뽑아 만든 글이다. 옛 세션이 직접 쓴 글이 아니고, ${긴날짜(Number(r.lastActivityAt))} 뒤의 일은 들어 있지 않다.`,
    '',
  );
  줄.push(`- 옛 세션: ${r.title || '(제목 없음)'} (\`${r.sessionId}\`)`);
  줄.push(`- 폴더: \`${r.cwd || ''}\`${워크트리인가(r) ? ` (워크트리${r.branch ? `, 가지 \`${r.branch}\`` : ''}. 미커밋과 미푸시가 없음을 확인했고, 옛 세션을 보관하면 이 워크트리는 지워진다)` : ''}`);
  줄.push(`- 연 때 ${긴날짜(Number(r.createdAt))}, 마지막 활동 ${긴날짜(Number(r.lastActivityAt))} (${쉰일}일 넘게 쉼)`);
  줄.push(`- 끝난 모양: ${판.이유 || '알 수 없음'}${판.근거 ? ` (${판.근거})` : ''}`);
  const 설정 = [r.model, r.effort, r.permissionMode].filter(Boolean).join(', ');
  if (설정) 줄.push(`- 옛 세션의 모델과 설정: ${설정}`);
  if (r.scheduledTaskId) 줄.push(`- 예약 실행: ${r.scheduledTaskId}`);
  줄.push(`- 대화 원문: \`${원문}\``);
  const 요약 = r.postTurnSummary || {};
  const 앱 = [
    요약.status_detail && `- 앱 요약: ${요약.status_detail}`,
    요약.needs_action && `- 앱이 본 유호님 할 일: ${요약.needs_action}`,
    r.turnWrapUp && r.turnWrapUp.description && `- 마무리 상자: ${r.turnWrapUp.description}`,
    r.turnWrapUp && r.turnWrapUp.needsUser && `- 마무리 상자의 질문: ${r.turnWrapUp.needsUser}`,
  ].filter(Boolean);
  if (앱.length || r.lastTurnReport) {
    줄.push('', '## 앱이 남긴 마지막 상태', '', ...앱);
    if (typeof r.lastTurnReport === 'string' && r.lastTurnReport.trim()) 줄.push('', '마지막 보고(앱 저장):', '', 자르기(r.lastTurnReport.trim(), 4000));
  }
  if (읽음.요약) {
    줄.push('', `## 마지막 압축 요약 (${긴날짜(읽음.요약.시각)})`, '', 읽음.요약.글);
  }
  if (읽음.앞빠짐 && 읽음.처음.length) {
    줄.push('', '## 처음 받은 말씀', '', '원문이 커서 앞부분은 읽지 않았다. 처음 유호님 말씀만 따로 옮긴다.', '');
    for (const x of 읽음.처음) 줄.push(`### 유호님 (${긴날짜(x.시각)})`, '', 자르기(x.글, 사람글최대), '');
  }
  줄.push('', 읽음.요약 ? '## 그 뒤 대화' : 읽음.앞빠짐 ? '## 최근 대화' : '## 대화', '');
  const 사건들 = 읽음.사건들;
  const 사람자리 = 사건들.map((x, i) => (x.종류 === '사람' ? i : -1)).filter((i) => i >= 0);
  const 최근사람 = new Set(사람자리.slice(-10));
  const 마지막답 = 사건들.map((x) => x.종류).lastIndexOf('답');
  const 그리기 = (x, i) => {
    const 때 = 긴날짜(x.시각);
    if (x.종류 === '사람') return `### 유호님 (${때})\n\n${자르기(x.글, 최근사람.has(i) ? 사람글최대 : 옛사람글최대)}\n`;
    if (x.종류 === '답') return `**답** (${때})\n\n${자르기(x.글, i === 마지막답 ? 마지막답최대 : 답글최대)}\n`;
    if (x.종류 === '도구') return `- 도구 ${x.글}`;
    if (x.종류 === '알림') return `- 작업 알림: ${x.글}`;
    if (x.종류 === '다른세션') return `- 다른 세션 글: ${x.글}`;
    if (x.종류 === '예약') return `- 예약 실행 지시 (${때}): ${x.글}`;
    if (x.종류 === '멈춤') return `- ${x.글} (${때})`;
    return `- 끊김: ${x.글}`;
  };
  const 그림 = 사건들.map(그리기);
  const 넣기 = 사건들.map((x) => x.종류 === '사람');
  let 남은 = Math.max(15000, 인계예산 - 그림.reduce((n, g, i) => n + (넣기[i] ? g.length : 0), 0));
  for (let i = 사건들.length - 1; i >= 0; i--) {
    if (넣기[i]) continue;
    if (그림[i].length > 남은) break;
    넣기[i] = true;
    남은 -= 그림[i].length;
  }
  let 뺀 = 0;
  const 이전 = { 도구: false };
  for (let i = 0; i < 사건들.length; i++) {
    if (!넣기[i]) {
      뺀++;
      continue;
    }
    if (뺀) {
      줄.push(`- (… 앞의 답과 도구 ${뺀}줄은 줄였다. 원문에 있다)`);
      뺀 = 0;
    }
    const 목록줄 = 그림[i].startsWith('- ');
    if (!목록줄 && 이전.도구) 줄.push('');
    줄.push(그림[i]);
    이전.도구 = 목록줄;
  }
  if (!사건들.length) 줄.push('(읽은 범위에 대화가 없다)');
  const 파일들 = [...new Set(읽음.파일들.slice().reverse())].reverse().slice(-40);
  if (파일들.length) 줄.push('', '## 손댄 파일', '', ...파일들.map((p) => `- \`${p}\``));
  const 커밋들 = 읽음.커밋들.slice(-15);
  if (커밋들.length) {
    줄.push('', '## 커밋 문구', '', '올라갔는지는 git log로 확인한다.', '', ...커밋들.map((m) => `- ${m}`));
  }
  return `${줄.join('\n').replace(/\n{3,}/g, '\n\n')}\n`;
}

/** 파일 이름에 쓸 제목 조각. */
function 파일이름조각(제목) {
  const s = String(제목 || '세션')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40)
    .replace(/[. ]+$/, '');
  return s || '세션';
}

/** 자동회차.md 「새 세션에 줄 글」 절의 첫 코드 블록에 자리를 채운 글. 못 읽으면 ''. */
function 새세션글(값, 스킬파일 = path.join(__dirname, '자동회차.md')) {
  let 글;
  try {
    글 = fs.readFileSync(스킬파일, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    return '';
  }
  const 절 = 글.indexOf('\n## 새 세션에 줄 글');
  if (절 < 0) return '';
  const m = 글.slice(절).match(/\n```[^\n]*\n([\s\S]*?)\n```/);
  if (!m || !m[1].includes('{인계문}')) return '';
  return m[1].replace(/\{(제목|인계문|원문|마지막)\}/g, (_, k) => 값[k] ?? '');
}

function 같은폴더(a, b) {
  const 고름 = (p) => path.resolve(String(p || '')).replace(/[\\/]+$/, '').toLowerCase();
  return Boolean(a && b) && 고름(a) === 고름(b);
}

/**
 * start_session에 그대로 넘길 값. 모델은 옛 세션 것을 넘긴다(앱이 이 세션보다 높으면 무시한다). 노력과 권한 모드는 이 세션보다
 * 높으면 앱이 거절하므로 같거나 낮을 때만 넘기고, 아니면 이 세션 것을 물려받게 빼고 메모를 남긴다.
 * 워크트리 세션은 새 워크트리(기본 가지)에서, 아니면 옛 폴더에서 띄운다 — 이 세션과 같은 폴더면 cwd를 빼고 이 작업본을 같이 쓴다.
 */
function 시작값(r, { 제목, 인계문, 원문, 쉰, 내폴더, 내모드, 내노력, 프롬프트 }) {
  const 워크 = 워크트리인가(r);
  const 폴더 = 워크 ? r.originCwd || '' : r.cwd || '';
  const 값 = {
    initiation: 'user_asked',
    context: 'fresh',
    title: 짧게(제목, 58),
    prompt: 프롬프트,
    background:
      `SYNK 저장소에서 하던 일을 이어받는 세션이다. 옛 세션 「${제목}」(${r.sessionId})은 ${긴날짜(Number(r.lastActivityAt))}에 멈춘 뒤 ${쉰} 넘게 쉬었다. ` +
      '유호님이 2026-12-16에 하루 넘게 쉰 세션은 옛 대화 전체를 다시 읽히지 말고 인계문으로 새 세션에서 잇고 옛 세션은 보관하라고 정하셨고, ' +
      `/이어서가 그대로 옮겼다. 할 일과 결정, 유호님 말씀 원문은 인계문 \`${인계문}\`에, 옛 대화 원문은 \`${원문}\`에 있다.`,
    use_worktree: 워크,
  };
  if (폴더 && !같은폴더(폴더, 내폴더)) 값.cwd = 폴더;
  if (r.model) 값.model = r.model;
  const 메모 = [];
  if (r.effort) {
    if (내노력 && 노력순.indexOf(r.effort) >= 0 && 노력순.indexOf(r.effort) <= 노력순.indexOf(내노력)) 값.effort = r.effort;
    else if (내노력 && r.effort !== 내노력) 메모.push(`노력 ${r.effort} 대신 ${내노력}`);
  }
  if (r.permissionMode) {
    if (내모드 && r.permissionMode in 모드순 && 내모드 in 모드순 && 모드순[r.permissionMode] <= 모드순[내모드]) 값.permission_mode = r.permissionMode;
    else if (내모드 && r.permissionMode !== 내모드) 메모.push(`권한 ${r.permissionMode} 대신 이 세션 모드 ${내모드}`);
  }
  return { 값, 메모: 메모.join(', ') };
}

/**
 * 옮김 칸 세션마다 인계문을 써 두고 start_session 값을 붙인다. 쓰지 못한 세션은 보냄(직접 쳐야 하면 직접입력)으로 돌린다.
 * 옮긴 기록에 「인계문을 씀」을 적는다(새 세션 id는 --옮겼음이 적는다).
 */
function 옮김준비(칸들, { 기록맵, 원문들, 지금, env, 내폴더, 내모드, 내노력, 스킬 }) {
  const 알림 = [];
  const 인계폴더 = 인계폴더경로(env);
  const 기록파일 = 옮김기록경로(env);
  const 되돌리기 = (s, 까닭) => {
    const { 쉰: _쉰, 원래칸, ...남김 } = s;
    칸들[원래칸 === '직접입력' ? '직접입력' : '보냄'].push({ ...남김, 안옮김: 까닭 });
  };
  const 옮길것 = 칸들.옮김;
  칸들.옮김 = [];
  if (!옮길것.length) return 알림;
  if (!인계폴더 || !기록파일) {
    for (const s of 옮길것) 되돌리기(s, '인계문을 둘 폴더를 모름');
    알림.push('집 폴더(USERPROFILE·CLAUDE_CONFIG_DIR)를 몰라 인계문을 쓰지 못해, 하루 넘게 쉰 세션도 지금처럼 깨웁니다.');
    return 알림;
  }
  const 옮김 = 옮김기록읽기(기록파일);
  const 날 = 긴날짜(지금).slice(0, 10);
  for (const s of 옮길것) {
    const r = 기록맵.get(s.id);
    const 원문 = 원문들.get(s.id);
    try {
      if (!r || !원문) throw new Error('대화 원문을 찾지 못함');
      if (!워크트리인가(r) && r.cwd && !폴더인가(r.cwd)) throw new Error(`폴더가 없음(${r.cwd})`);
      const 읽음 = 원문인계읽기(원문);
      const 글 = 인계문만들기(r, s, 원문, 읽음, 지금);
      const 파일 = path.join(인계폴더, 날, `${파일이름조각(r.title)}_${s.id.slice(6, 14)}.md`);
      fs.mkdirSync(path.dirname(파일), { recursive: true });
      fs.writeFileSync(파일, 글);
      const 프롬프트 = 새세션글({ 제목: r.title || '(제목 없음)', 인계문: `\`${파일}\``, 원문: `\`${원문}\``, 마지막: 긴날짜(Number(r.lastActivityAt)) }, 스킬);
      if (!프롬프트) throw new Error('자동회차.md 「새 세션에 줄 글」을 읽지 못함');
      const { 값, 메모 } = 시작값(r, { 제목: r.title || '이어받은 세션', 인계문: 파일, 원문, 쉰: s.쉰, 내폴더, 내모드, 내노력, 프롬프트 });
      const { 원래칸: _원래칸, 직접: _직접, 우회끼리: _우회끼리, 우회곁: _우회곁, ...깨끗 } = s;
      칸들.옮김.push({ ...깨끗, 인계문: 파일, 인계크기: `${Math.round(글.length / 1000)}천 자`, 시작: 값, ...(메모 ? { 메모 } : {}) });
      옮김[s.id] = { 활동: Number(r.lastActivityAt) || 0, 때: 지금, 인계문: 파일 };
    } catch (e) {
      되돌리기(s, `인계문을 만들지 못함(${짧게(e && e.message, 80)})`);
    }
  }
  if (칸들.옮김.length) {
    const 못씀 = 옮김기록쓰기(기록파일, 옮김, 지금);
    if (못씀) 알림.push(못씀);
  }
  return 알림;
}

/** --옮겼음 "<옛 id>=<새 id>,…" — 새 세션을 띄운 뒤 옮긴 기록에 새 세션 id를 적는다. */
function 옮겼음실행(옵션, env) {
  const 파일 = 옮김기록경로(env);
  if (!파일) return { ok: false, 까닭: '집 폴더를 몰라 옮긴 기록을 둘 곳이 없습니다.' };
  const 짝들 = String(옵션.옮겼음 || '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((x) => x.split('='));
  if (!짝들.length || 짝들.some((p) => p.length !== 2 || !p[0] || !p[1])) {
    return { ok: false, 까닭: `--옮겼음은 「옛 세션 id=새 세션 id」를 쉼표로 넘깁니다: ${옵션.옮겼음 || '(빈 값)'}` };
  }
  const 지금 = 옵션.지금 ? Date.parse(옵션.지금) : Date.now();
  const 옮김 = 옮김기록읽기(파일);
  const 없던것 = [];
  for (const [옛, 새] of 짝들) {
    const id = 아이디(옛);
    if (!옮김[id]) {
      없던것.push(id);
      옮김[id] = { 때: 지금 };
    }
    옮김[id] = { ...옮김[id], 새: 아이디(새), 띄운때: 지금 };
  }
  const 못씀 = 옮김기록쓰기(파일, 옮김, 지금);
  if (못씀) return { ok: false, 까닭: 못씀 };
  return { ok: true, 적음: 짝들.length, ...(없던것.length ? { 알림: [`인계문을 쓴 기록이 없던 세션 ${없던것.length}개는 옛 세션의 마지막 활동을 몰라, 보관이 거절되면 다음 고르기가 다시 옮길 수 있습니다.`] } : {}) };
}

/* ── 실행 ─────────────────────────────────────────────────────────────── */

/* 값을 받는 인자 가운데 값이 빠질 수 있는 것(빈 인자를 빼는 PowerShell 5.1 등) — 빠졌으면 다음 인자를 값으로 먹지 않는다.
 * --한도·--한도풀림은 11-13부터 쓰지 않는다(머리말). 옛 스킬 글대로 넘겨도 멈추지 않도록 받기만 한다. */
const 값인자 = {
  '--한도': '한도',
  '--한도풀림': '한도풀림',
  '--내모드': '내모드',
  '--내노력': '내노력',
  '--받았나': '받았나',
  '--보낸때': '보낸때',
  '--상한': '상한',
  '--옮겼음': '옮겼음',
};

function 인자읽기(argv) {
  const 옵션 = { 전부: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const 다음 = () => {
      const v = argv[i + 1];
      i++;
      return v === undefined ? '' : v;
    };
    if (a === '--self') 옵션.self = 다음();
    else if (a === '--busy') {
      /* Windows PowerShell 5.1은 빈 인자("")를 빼고 넘긴다. 다음 값이 없거나 다른 인자면 「일하는 세션 없음」으로 읽는다. */
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) 옵션.busy = '';
      else 옵션.busy = 다음();
    } else if (a.startsWith('--busy=')) 옵션.busy = a.slice('--busy='.length);
    else if (Object.hasOwn(값인자, a)) {
      const v = argv[i + 1];
      옵션[값인자[a]] = v === undefined || v.startsWith('--') ? '' : 다음();
    } else if (a === '--다시보낸뒤') 옵션.다시보낸뒤 = true;
    else if (a === '--전부' || a === '--all') 옵션.전부 = true;
    else if (a === '--자동') 옵션.자동 = true;
    else if (a === '--보기만') 옵션.보기만 = true;
    else if (a === '--기록') 옵션.기록 = 다음();
    else if (a === '--원문') 옵션.원문 = 다음();
    else if (a === '--로그') 옵션.로그 = 다음();
    else if (a === '--지금') 옵션.지금 = 다음();
    else if (a === '-h' || a === '--help') 옵션.도움말 = true;
    else throw new Error(`모르는 인자: ${a}`);
  }
  return 옵션;
}

function 실행(argv = process.argv.slice(2), env = process.env) {
  const 옵션 = 인자읽기(argv);
  if (옵션.도움말) {
    return {
      ok: true,
      도움말: [
        '세션고르기.cjs --self <local_…> --busy <id,id,…> [--전부] [--내모드 <권한 모드>]',
        '세션고르기.cjs --self <local_…> --받았나 <id,id,…> --보낸때 <ISO 시각> [--다시보낸뒤] [--상한 <초>] [--내모드 <권한 모드>]',
        '세션고르기.cjs --자동 [--self <local_…>] [--busy <id,id,…>] [--내모드 <권한 모드>] [--보기만]   (자동 이어서 예약 회차)',
        '세션고르기.cjs --옮겼음 "<옛 세션 id>=<새 세션 id>,…"   (새 세션을 띄운 뒤 옮긴 기록에 적기)',
      ].join('\n'),
    };
  }
  if (옵션.옮겼음 !== undefined) return 옮겼음실행(옵션, env);
  /* 자동 회차는 --self를 안 주면 이 예약의 가장 늦은 회차를 쓴다(아래). 받았나는 늘 --self가 있어야 한다. */
  if (!옵션.self && (!옵션.자동 || 옵션.받았나 !== undefined)) {
    return { ok: false, 까닭: '--self(이 세션 id)가 없습니다. get_session("self")의 sessionId를 넘기세요.' };
  }
  if (옵션.받았나 !== undefined) return 받았나실행(옵션, env);
  if (옵션.busy === undefined && !옵션.자동) {
    return { ok: false, 까닭: '--busy가 없습니다. 지금 일하는 세션을 모르면 고르지 않습니다. 없으면 --busy ""로 넘기세요.' };
  }
  /* 자동 회차가 --busy를 안 주면 ~/.claude/sessions에서 차례를 도는 살아 있는 CLI를 읽는다(list_sessions의 isRunning 대신). */
  const busy = 옵션.busy !== undefined ? 옵션.busy.split(/[\s,]+/).filter(Boolean) : 바쁜세션(env);
  let 지금 = 옵션.지금 ? Date.parse(옵션.지금) : Date.now();
  if (!Number.isFinite(지금)) return { ok: false, 까닭: `--지금 값을 시각으로 읽지 못했습니다: ${옵션.지금}` };

  /* 앱 로그는 한 번만 읽는다 — 지금 계정(로그인 줄), 세션별 마지막 멈춤 원인(Esc·앱 종료), 띄울 때의 권한 모드, 받지 않은 글. */
  const 로그파일들 = 옵션.로그
    ? 목록(옵션.로그).filter((f) => /^main\d*\.log$/i.test(f)).map((f) => path.join(옵션.로그, f))
    : 옵션.기록
      ? []
      : 로그후보(env);
  let 로그 = 로그읽기(로그파일들);
  /* 앱은 켠 직후 10초쯤 뒤에 스스로 재개를 한 번 돌린다(아래 알림). 자동 회차는 사람처럼 다시 칠 수 없으니 1분을 채우고 다시 읽는다. */
  if (옵션.자동 && !옵션.지금 && 로그.로그인) {
    const 켜진지 = 지금 - 로그.로그인.시각ms;
    if (켜진지 >= 0 && 켜진지 < 분) {
      잠깐(분 - 켜진지);
      지금 = Date.now();
      로그 = 로그읽기(로그파일들);
    }
  }

  let 폴더 = 옵션.기록;
  let 근거 = '--기록으로 지정';
  let 확실 = true;
  if (!폴더) {
    const 찾음 = 지금계정폴더({ 뿌리들: 세션뿌리후보(env), 로그인: 로그.로그인 });
    if (!찾음) return { ok: false, 까닭: '앱 세션 기록 폴더(claude-code-sessions)를 찾지 못했습니다.' };
    ({ 폴더, 근거, 확실 } = 찾음);
  }
  const { 기록들, 깨짐 } = 기록읽기(폴더);
  if (!기록들.length) return { ok: false, 까닭: `세션 기록을 하나도 읽지 못했습니다: ${폴더}` };
  /* 기록 모양이 바뀌었으면(앱 업데이트) 판정을 믿지 말고 스킬의 다른 길로 가게 한다. */
  if (!기록들.some((r) => 'lastActivityAt' in r && 'cliSessionId' in r)) {
    return { ok: false, 까닭: '세션 기록의 모양이 예상과 다릅니다(lastActivityAt·cliSessionId 없음). 앱이 바뀌었을 수 있습니다.' };
  }
  let self = 아이디(옵션.self);
  if (!self) {
    const 회차들 = 기록들
      .filter((r) => r.scheduledTaskId === 자동예약 && !r.isArchived)
      .sort((a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0));
    if (!회차들.length) return { ok: false, 까닭: `자동 이어서 예약(${자동예약})의 회차 기록이 없습니다. --self로 이 세션 id를 넘기세요.` };
    self = 회차들[0].sessionId;
  }
  if (!기록들.some((r) => r.sessionId === self)) {
    return { ok: false, 까닭: `이 세션(${self})의 기록이 고른 폴더에 없습니다. 다른 계정 폴더를 읽었을 수 있습니다: ${폴더}` };
  }

  const 원문뿌리 = 옵션.원문 || path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
  const 끝들 = new Map();
  const 문맥들 = new Map();
  const 보고들 = new Map();
  const 한도들 = new Map();
  const 바쁨판 = 일하나판(busy);
  let 원문없음 = 0;
  let 메시지없음 = 0;
  const 읽을것 = [];
  const 원문들 = new Map();
  for (const r of 기록들) {
    if (r.sessionId === self) continue;
    /* 자동 회차: 보관된 세션과 7일 넘게 쉰 세션은 깨우지 않으니(오래쉼) 원문을 읽지 않는다. */
    if (옵션.자동 && (r.isArchived || 지금 - (Number(r.lastActivityAt) || 0) > 오래기준)) continue;
    if (옵션.자동 && (바쁨판.맞나(r.sessionId) || (r.pendingLoopWakeup !== undefined && r.pendingLoopWakeup !== null))) continue;
    const 파일 = 원문찾기(원문뿌리, r);
    if (!파일) {
      원문없음++;
      continue;
    }
    읽을것.push({ r, 파일 });
    원문들.set(r.sessionId, 파일);
  }
  const 미리 = 원문끝메시지들(읽을것.map((x) => x.파일), 6, env);
  const 다시읽을것 = [];
  for (const [i, { r, 파일 }] of 읽을것.entries()) {
    try {
      const 메시지 = 미리[i] || 원문끝메시지(파일);
      const 판 = 끝판정(메시지);
      if (판.종류 === '모름') 메시지없음++;
      끝들.set(r.sessionId, 판);
      const 문맥 = 문맥크기(메시지);
      if (문맥) 문맥들.set(r.sessionId, 문맥);
      if (옵션.자동) {
        const h = 한도정보(메시지);
        if (h) 한도들.set(r.sessionId, h);
      }
      const 보고 = 마지막보고(메시지);
      if (!옵션.자동 && !보고.온전 && r.postTurnSummary && r.postTurnSummary.status_category === 'completed') 다시읽을것.push({ r, 파일 });
      보고들.set(r.sessionId, 보고);
    } catch {
      원문없음++;
    }
  }
  /* 완료로 끝난 세션은 바로 보관을 따지므로 마지막 차례를 처음부터 다 읽는다(끝 몇 줄만으로는 앞 보고가 잘린다). */
  const 길게 = 원문끝메시지들(다시읽을것.map((x) => x.파일), 400, env);
  for (const [i, { r, 파일 }] of 다시읽을것.entries()) {
    try {
      보고들.set(r.sessionId, 마지막보고(길게[i] || 원문끝메시지(파일, 400)));
    } catch {
      보고들.delete(r.sessionId);
      원문없음++;
    }
  }

  const 바로보관막힘 = 깨짐 ? `기록 ${깨짐}개를 읽지 못해` : !확실 ? '지금 계정을 앱 로그로 확인하지 못해' : '';
  const 내기록 = 기록들.find((r) => r.sessionId === self) || {};
  const 상태파일 = 자동상태경로(env);
  const 자동상태 = 옵션.자동 ? 자동상태읽기(상태파일) : null;
  const 칸들 = 나누기(기록들, 끝들, {
    self,
    busy,
    전부: 옵션.전부,
    지금,
    바로보관: !바로보관막힘,
    바로보관막힘,
    멈춤들: 로그.멈춤들,
    거절들: 로그.거절들,
    모드들: 로그.모드들,
    문맥들,
    보고들,
    /* 자동 회차는 모드를 안 넘기면 회차 기록의 권한 모드를 쓴다(예약에 저장된 모드). */
    내모드: 옵션.자동 && !옵션.내모드 ? 내기록.permissionMode || '' : 옵션.내모드,
    자동: Boolean(옵션.자동),
    한도들,
    로그인들: 로그.로그인들,
    자동상태,
    옮김기록: 옮김기록읽기(옮김기록경로(env)),
  });
  const 알림 = [];
  if (!옵션.자동 && !옵션.보기만) {
    알림.push(
      ...옮김준비(칸들, {
        기록맵: new Map(기록들.map((r) => [r.sessionId, r])),
        원문들,
        지금,
        env,
        내폴더: 내기록.cwd,
        내모드: 옵션.내모드,
        내노력: 옵션.내노력,
        스킬: 옵션.스킬 || undefined,
      }),
    );
  }
  if (옵션.한도 !== undefined || 옵션.한도풀림 !== undefined) {
    알림.push('--한도는 11-13부터 쓰지 않습니다 — 사용량과 상관없이 깨울 세션을 모두 깨웁니다(스킬 3단계 명령에서 빼 주세요).');
  }
  const 우회끼리 = 칸들.보냄.filter((s) => s.우회끼리).length;
  if (우회끼리) {
    알림.push(
      `이 세션이 권한 우회 모드라 최상위·우회 모드 세션 ${우회끼리}개에도 보냅니다. 모드 갈래가 같아 받습니다(10-21 실측 4개 모두) — 전달 안 됨이면 직접 쳐 주세요.`,
    );
  }
  const 우회곁 = 칸들.보냄.filter((s) => s.우회곁).length;
  if (우회곁) {
    알림.push(
      `권한 우회 모드 곁 세션 ${우회곁}개에도 보냅니다. 곁 세션은 대개 받지만 받지 않는 세션이 있고(10-21 10:56에 8개 가운데 3개), 그 세션은 다시 보내도 묶일 수 있습니다 — ` +
        '전달 안 됨이면 우회 모드 세션에서 /이어서를 치거나(10-21 00:27에 우회 모드 14개 모두 받음) 직접 쳐 주세요.',
    );
  }
  /* 앱은 켠 직후 10초쯤 뒤에 스스로 재개를 한 번 돌린다(main.log 「Relaunch auto-resume」). 그 전에 고르면 겹친다. */
  const 켜진지초 = 로그.로그인 ? Math.round((지금 - 로그.로그인.시각ms) / 1000) : null;
  if (켜진지초 !== null && 켜진지초 >= 0 && 켜진지초 < 60) {
    알림.push(`앱이 ${켜진지초}초 전에 켜졌습니다. 앱의 자동 재개가 끝나도록 1분을 채운 뒤 다시 고르면 겹치지 않습니다.`);
  }
  if (깨짐) 알림.push(`읽지 못한 세션 기록 ${깨짐}개가 있어 이번에는 바로 보관하지 않습니다(곁 세션 관계가 빠졌을 수 있음).`);
  if (!확실) 알림.push(`지금 계정을 앱 로그로 확인하지 못해 가장 최근에 바뀐 계정 폴더를 읽었고, 바로 보관은 하지 않습니다: ${폴더}`);
  if (원문없음) 알림.push(`대화 원문을 못 찾은 세션 ${원문없음}개는 앱 기록만으로 판정했습니다.`);
  if (메시지없음) 알림.push(`대화 원문 끝 32MB 안에서 메시지를 못 찾은 세션 ${메시지없음}개는 앱 기록만으로 판정했습니다.`);
  const 모르는busy = 일하나판(busy).목록.filter((b) => !기록들.some((r) => r.sessionId === b || r.sessionId.startsWith(b)));
  if (모르는busy.length) 알림.push(`--busy에 있지만 기록에 없는 세션 ${모르는busy.length}개(보관됐거나 다른 계정 폴더).`);
  if (옵션.자동) {
    if (!옵션.보기만) {
      const 못씀 = 자동상태쓰기(상태파일, 자동상태, 칸들, new Map(기록들.map((r) => [r.sessionId, r])), 지금);
      if (못씀) 알림.push(못씀);
    }
    const 그대로 = {};
    for (const 칸 of ['일하는중', '유호님차례', '고정', '직접멈춤', '곁세션대기', '방금끝남', '오래쉼', '자동회차', '그대로']) {
      if (칸들[칸].length) 그대로[칸] = 칸들[칸].length;
    }
    const 보낼글 = 칸들.보냄.length ? 자동보낼글(옵션.스킬 || undefined) : '';
    if (칸들.보냄.length && !보낼글) 알림.push('자동회차.md 「보낼 글」을 읽지 못해 보낼 글이 비었습니다 — 보내지 말고 이 알림을 보고하세요.');
    return {
      ok: true,
      자동: true,
      지금: new Date(지금).toISOString(),
      self,
      기록폴더: 폴더,
      세션수: 기록들.length - 1,
      깨울: 칸들.보냄.length,
      옮길: 칸들.그대로.filter((s) => s.옮길).length,
      보냄: 칸들.보냄,
      직접입력: 칸들.직접입력,
      보관: 칸들.보관,
      한도대기: 칸들.한도대기,
      보낸뒤그대로: 칸들.보낸뒤그대로,
      알린뒤그대로: 칸들.알린뒤그대로,
      그대로,
      ...(칸들.보냄.length ? { 보낼글 } : {}),
      알림,
    };
  }
  return {
    ok: true,
    지금: new Date(지금).toISOString(),
    기록폴더: 폴더,
    폴더근거: 근거,
    세션수: 기록들.length - 1,
    앱켜진지초: 켜진지초,
    ...칸들,
    알림,
  };
}

if (require.main === module) {
  let 결과;
  try {
    결과 = 실행();
  } catch (e) {
    결과 = { ok: false, 까닭: String(e && e.message ? e.message : e) };
  }
  process.stdout.write(`${JSON.stringify(결과, null, 1)}\n`);
  process.exitCode = 결과.ok ? 0 : 1;
}

module.exports = {
  나누기,
  자동거르기,
  오류갈래,
  한도정보,
  자동상태경로,
  자동상태읽기,
  자동상태쓰기,
  자동보낼글,
  바쁜세션,
  자동예약,
  끝판정,
  끊김,
  상태,
  부모,
  문맥크기,
  마지막보고,
  보고걸림,
  워크트리상태,
  원문끝메시지,
  원문끝메시지들,
  원문찾기,
  원문폴더이름,
  기록읽기,
  지금계정폴더,
  마지막로그인,
  로그읽기,
  로그후보,
  로그줄뒤,
  받았나로그사건,
  받았나원문사건,
  받았나판정,
  받았나기다리기,
  옮김막힘,
  옮김기록경로,
  인계폴더경로,
  옮김기록읽기,
  옮김기록쓰기,
  인계사건,
  원문인계읽기,
  인계문만들기,
  새세션글,
  시작값,
  옮김준비,
  옮겼음실행,
  실행,
};
