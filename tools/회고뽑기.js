#!/usr/bin/env node
'use strict';
/**
 * 회고 발췌 도구(2026-12-02, docs/회고/README.md 「한 회차」의 1 · 2 · 7단계).
 *
 * 왜: 회고 에이전트가 앱의 세션 목록(200개, 절반은 무인 예약 회차)과 대화 읽기 도구(40개씩, 도구 호출은 「(called Bash)」뿐이고
 *   시스템 알림이 사람 말처럼 섞임)로만 읽으면 밀린 세션, 오래 열어 둔 고정 세션, 다시 열려 새 말씀을 받은 세션을 놓친다.
 *   이 도구는 AI 없이 이 PC의 Claude Code 세션 기록(~/.claude/projects/<폴더>/*.jsonl)에서 사람이 직접 친 말과 그 앞뒤
 *   (직전 AI 글, 직후 AI 글, 그 뒤에 AI가 부른 도구 요약)만 뽑아 저장소 밖 폴더에 발췌로 쓰고, 기록 파일마다 어디까지 읽었는지를
 *   바이트 자리로 기억한다. 회고의 읽기 하위 에이전트는 이 발췌만 읽는다.
 *
 * 쓰는 법:
 *   node tools/회고뽑기.js 대기 [--조용 6] [--일수 14] [--json]
 *   node tools/회고뽑기.js 뽑기 (--다음 N | <세션…>) -o <저장소 밖 폴더> [--조용 6] [--일수 14]
 *   node tools/회고뽑기.js 마침 (--목록 <목록 파일> [--세션 <세션…>] | --무인) [--실행]
 *
 *   대기  아직 안 읽은 바이트가 있고, 마지막 수정이 --조용 시간보다 오래됐고, --일수 안에 수정된 기록을 센다. 사람 말이 있는 것,
 *         그 안에서 영상 갈래, 그 안에서 오래 기다린 것(끝 시각이 이른 것) 차례로 낸다. 사람이 읽는 출력에는 말 내용을 찍지 않는다.
 *         안 읽은 부분이라도 --일수보다 오래된 사람 말은 세지 않는다(옛 지적이 지금 정본을 엉뚱하게 고치지 않게).
 *         알아보지 못한 줄(아래 「줄 꼴」)이나 origin 칸이 알던 꼴이 아닌 사용자 줄(아래 「사람 줄 가르기」)이 있는 세션은 「꼴 모름」으로
 *         따로 세고 무인으로 치지 않는다. 무인은 훑은 범위의 줄을 모두 알아본 세션뿐이다. 꼴 모름 줄은 까닭 갈래별로도 센다(꼴모름갈래).
 *         사람이 읽는 출력도 세션 줄과 합계의 「꼴 모름 N줄」 뒤에 그 갈래별 수를 붙인다(12-03 GA6, 첨부 종류를 더할 일인지 깨진 기록을
 *         볼 일인지 --json 없이 가르게).
 *         뽑기가 발췌에 다 싣지 못하는 꼴 모름 줄(20줄을 넘은 줄, 원문이 길어 머리만 실리는 줄)이 있는 세션(꼴모름넘침, 그 수는
 *         꼴모름넘친수 · 꼴모름머리만수)은 합계에 따로 보이고, 마침으로 넘어가지 않아 날마다 남으니 읽을 것 가운데 맨 뒤에 둔다
 *         (뽑기 --다음의 자리를 날마다 차지해 다른 세션을 밀어내지 않게). 머리만 실리는지는 뽑기와 같은 판정(모름줄싣기)으로 가른다.
 *         꼴 모름 줄도 --일수 안의 것만 세므로, 그런 줄 하나 때문에 남은 세션도 그 줄이 --일수보다 오래되면 풀려 넘어간다.
 *         꼴 모름 줄의 시각은 맨 위 timestamp, 없으면 attachment.timestamp로 읽는다(모름시각, 뽑기도 같은 함수). 풀지 못한 줄만
 *         줄 안에서 마지막으로 나오는 timestamp 글을 본다. 시각을 읽지 못한 줄은 기간 안으로 친다(넘기지 않는 쪽, 12-03 GA6).
 *   뽑기  고른 세션마다 <세션 앞 8자>.md 발췌와 목록-<YYYYMMDD-HHmmss>-<pid>.json을 -o 폴더에 쓴다. 끝줄에 목록 경로를 찍는다.
 *         이미 있는 파일은 덮지 않는다(같은 폴더에 두 번 뽑으면 목록 이름이 다르고, 같은 세션의 발췌는 <앞 8자>_2.md처럼 새 이름을 쓴다).
 *         -o는 정션 · 연결을 푼 실제 경로로 보고, 그 경로가 이 저장소나 어떤 git 작업 폴더 안이면 거절한다. 쓰는 것도 푼 경로에 쓴다.
 *         진행 기록은 바꾸지 않는다. <세션…>을 직접 주면 조용 · 일수 거르기 없이 그 세션의 안 읽은 부분을 모두 뽑는다(--일수를 주면 그것만 거른다).
 *         --다음은 사람 말이나 꼴 모름 줄이 있는 세션을 고른다. 꼴 모름 줄(알아보지 못한 줄과, origin 꼴을 모르는 사용자 줄 가운데 사람 말로
 *         세지 않은 것)은 발췌 머리의 「꼴 모름 줄」에 원문 앞 300자를 가려 원문 크기, 머리만 실렸는지, 그 줄의 말씀 열쇠와 함께 20줄까지
 *         싣는다(열쇠는 그 줄에서 확인한 지적을 장부에 적을 때 쓴다, 12-03 GA8).
 *         싣지 못한 줄 = 20줄을 넘어 실리지 않은 줄 + 실렸지만 원문이 머리 한도를 넘어 머리만 실린 줄(모름줄싣기). 그런 줄이 있는 세션은
 *         그 수를 목록 항목(꼴모름못실은줄수, 그 가운데 꼴모름머리만줄수)과 발췌 머리에 적고, 마침이 그 세션을 넘기지 않는다
 *         (실리지 않은 줄이나 머리 뒤에 사람 말이 있을 수 있어서다. 머리는 대개 parentUuid · cwd 같은 칸이라 읽는 쪽이 가를 수 없다, GA6 · 12-03 후속).
 *         원문 전체가 한도 안이라 다 실린 짧은 줄만 있는 세션은 넘어간다.
 *         origin 꼴을 모르는 사용자 줄이라도 글이 나오면 다른 말씀처럼 절로 싣고, 그 절에 origin의 꼴을 값 없이 적는다
 *         (아래 「사람 줄 가르기」).
 *         세션은 id 앞 8자 이상이나 기록 파일 경로로 준다.
 *         절 머리는 「## <번호>/<전체> · <KST 시각> · 말씀 열쇠 <12자>」다. 말씀 열쇠는 그 기록 줄에서만 나오는 값이라(아래 「말씀 열쇠」)
 *         뽑기 번호나 읽기 시작 자리가 달라도 같은 말씀이면 같다. 회고의 지적 장부가 이 열쇠에 -<차례>를 붙여 쓴다.
 *   마침  --목록에 적힌 세션의 끝 바이트를 진행 기록에 적는다. --세션을 주면 그 목록 안의 그 세션만 적는다(목록에 없는 세션은 건너뜀으로 알린다).
 *         --세션의 id 하나가 목록의 기록 여럿에 맞으면(같은 세션 id가 다른 폴더에 있을 때도) 아무것도 적지 않고 멈춘다. 그때는 기록 경로로 고른다.
 *         목록의 발췌 범위(시작 · 끝 바이트)의 sha256이 지금 기록과 같은 세션만 적고, 다르면 건너뛰어 대기에 남긴다.
 *         옛 꼴 목록인지는 목록의 판으로만 가른다. 판 4가 아닌 목록은 통째로 받지 않는다(다시 뽑게 한다. 판 3에는 머리만 실린 줄 수가 없다).
 *         항목 하나의 꼴이 틀리면(지문이 64자리 소문자 16진수가 아니거나 글이 아님, 바이트 · 꼴 모름 줄 수가 정수가 아님) 그 항목만
 *         건너뛰고 다른 항목은 처리한다(미리 보기와 실행이 같은 항목을 건너뛴다). 꼴 모름 줄을 다 싣지 못한 항목(20줄을 넘었거나 머리만
 *         실린 줄이 있음)도 발췌 머리와 같은 까닭 글(넘침까닭)로 건너뛴다.
 *         기록을 연 뒤 크기 · 바이트 · 지문을 읽다 오류가 나면 그 기록만 건너뜀에 까닭과 함께 넣고 나머지를 처리한다. 연 파일은 늘 닫는다.
 *         --무인은 지금 대기에서 사람 말 0개이고 꼴 모름 줄도 없는 세션을 끝까지 읽은 것으로 적는다. 대기가 셈과 같은 읽기에서 얻은
 *         범위 지문을 목록 길과 똑같이 잠금 안에서 대조한다(그래서 이때 대기는 캐시로 이어 훑지 않고 시작부터 다시 읽는다, GB2).
 *         사람 말 0개라도 꼴 모름 줄이 있는 세션은 꼴 모름 줄 수와 까닭 갈래별 수를 건너뜀에 알리고 대기에 남긴다(GB6).
 *         --실행이 없으면 미리 보기만 한다.
 *         미리 보기와 --실행(잠금 안)은 항목마다 같은 판정 함수(옮김판정)를 같은 차례로 써서 같은 항목을 같은 까닭으로 건너뛴다.
 *         목록 없이 세션만 주는 꼴은 받지 않는다(지금 기록 끝까지 넘겨 발췌 뒤에 덧붙은 말까지 읽은 것으로 적히기 때문이다).
 *         --실행은 진행.json.lock을 배타로 만들어 잡고, 그 안에서 기록의 크기와 범위 지문을 적기 직전에 다시 보고, 진행 기록을 다시 읽어
 *         바뀐 세션만 합쳐 쓴다. 잠금을 5초 안에 못 얻으면 쓰지 않고 멈춘다. 멈춘 실행이 남긴 잠금은 저절로 걷지 않는다(파일을 확인하고 지운다).
 *
 * 목록 파일(판 4): { 판: 4, 설명, 만든시각, 출력, 세션: [{ 세션, 기록, 시작바이트, 끝바이트, 범위sha256, 크기, mtimeMs, 사람말수, 옛말수,
 *   꼴모름줄수, 꼴모름못실은줄수, 꼴모름머리만줄수, 갈래, 발췌: [{ 이름, 바이트 }] }] }. 범위sha256은 기록 파일의 [시작바이트, 끝바이트) 바이트의 sha256(소문자 16진수)이다.
 *   꼴모름못실은줄수는 꼴 모름 줄 가운데 발췌에 다 싣지 못한 수(20줄을 넘은 줄 + 머리만 실린 줄)이고, 꼴모름머리만줄수는 그 가운데 머리만
 *   실린 수다. 못실은 수가 0이 아니면 마침이 넘기지 않는다.
 *
 * 읽는 곳: ~/.claude/projects 아래 이 저장소의 폴더(C--Users-<나>-Documents-SYNK-appsscript)와 같은 접두 + -로 이어지는
 *   .claude\worktrees 폴더들, D:\SYNK-worktrees\SYNK-appsscript\<이름> 워크트리 폴더(D--SYNK-worktrees-SYNK-appsscript-<이름>, 12-02 실측 약 190개),
 *   ~/.codex/worktrees/<이름>/SYNK-appsscript 폴더(C--Users-<나>--codex-worktrees-<이름>-SYNK-appsscript). 폴더 바로 아래 *.jsonl만 읽는다.
 *   옛 기록은 D:\SYNK-claude-history\projects로 옮기고 폴더 정션 · 파일 연결만 남긴 것이 많아(12-02 폴더 147개, 메인 폴더 기록 1,418개 가운데 1,231개)
 *   연결도 따라간다. <세션>/subagents 아래 하위 에이전트 기록과 본 기록 안의 isSidechain 줄은 읽지 않는다.
 * 진행 기록: %LOCALAPPDATA%\synk\회고\진행.json = { 판: 1, 파일: { <기록 경로>: { bytes, mtimeMs, 마침시각 } } }. bytes는 줄이 끝난 자리다.
 *   기록이 bytes보다 줄었거나 bytes 바로 앞 바이트가 줄바꿈이 아니면(파일이 바뀜) 0부터 다시 본다. 임시 파일에 쓴 뒤 이름을 바꾼다.
 * 훑기 캐시: 진행 기록 옆 훑기캐시.json. 대기를 다시 돌릴 때 이미 훑은 바이트를 다시 읽지 않게 하는 셈 저장이다. 지워도 된다.
 *
 * 사람 줄 가르기(2026-12-02 이 PC 기록 사흘치 7.9GB · 262개 실측. 사용자 줄의 origin.kind는 human · task-notification · peer · 없음 넷뿐이었다):
 *   사람 말 = "type":"user" + "origin":{"kind":"human"}(promptSource "sdk", turnOrigin "human") + isSidechain · isMeta · isCompactSummary 아님
 *     + 본문에서 <system-reminder>…</system-reminder>(앱이 다른 세션 알림을 사람 말 앞에 붙인다, 사흘에 611줄)를 걷어낸 뒤 글이나 그림이 남음.
 *   AI가 일하는 중에 친 말은 사용자 줄이 아니라 "type":"attachment" + attachment { type "queued_command", origin {kind "human"},
 *     commandMode "prompt", humanTurn, prompt }로만 적힌다(사람 말이 많은 기록 다섯에 68줄, 사용자 줄과 겹치지 않음, 14일치 201줄). 이것도 사람 말로 센다.
 *     같은 첨부 꼴의 origin.kind "task-notification"(배경 작업 알림) · "peer"(<agent-message> 하위 에이전트 보고, <cross-session-message>)는 뺀다.
 *     같은 말이 첨부와 사용자 줄로 두 번 적히면 한 번만 센다. 두 줄의 식별자가 겹치고 말(글과 그림 수)까지 같을 때만이다(겹침거르개 주석).
 *     식별자가 겹쳐도 말이 다르면(첨부의 말에 함께 보낸 다른 지시가 붙은 사용자 줄 등) 둘 다 센다(12-03 GA3).
 *     시간을 두고 같은 말을 다시 하신 것, 서로 다른 그림만 보내신 것은 따로 센다.
 *   human 표식이지만 사람이 친 말이 아닌 것: 「이어서 해」 · 「다시 시도해 주세요」 · continue 같은 자동말(이어서 스킬과 재시도 단추),
 *     「Background (from the session that started this one)」(10월 판은 「Task (from …)」)로 시작하는 글(다른 세션이 제안한 세션을 열 때 들어가는 지시문).
 *   사람 말 아님: origin.kind "task-notification"(배경 작업 알림 <task-notification>, 예약 회차 지시문 <scheduled-task>는 turnOrigin "scheduled"),
 *     "peer"(다른 세션이 보낸 글, isMeta), origin 없음(turnOrigin "host_synthetic"인 세션 알림과 「Background …」 첫 줄,
 *     rowSource "harness"의 [Request interrupted by user], isMeta인 그림 설명 · 훅 문맥, isCompactSummary인 압축 요약 「This session is being continued…」,
 *     rowSource "local"의 <command-name> · <local-command-stdout>, promptSource · turnOrigin "sdk"인 SDK 실행 지시문, turnOrigin "auto_continuation"),
 *     content가 tool_result인 도구 결과, isSidechain true인 하위 에이전트 줄.
 *   origin 칸의 꼴(12-02 14일치 기록 1,278개 · 26.2GB 실측): human은 늘 {"kind":"human"} 하나뿐이었고, task-notification은 producer · runId ·
 *     subkind · fireReason을, peer는 from · name · body · handback 같은 열쇠를 더 단다. 첨부 줄은 맨 위에 origin이 없고 attachment.origin에만 있다.
 *     알던 꼴 = 칸 없음, 정확히 {"kind":"human"}, kind가 task-notification이나 peer인 객체(다른 열쇠는 보지 않는다).
 *     이 밖의 꼴(human에 열쇠가 더 붙음, 처음 보는 kind, 객체가 아님, 풀리지 않는 줄)은 「꼴 모름」으로 세어 그 세션을 무인으로 넘기지 않는다.
 *     앱이 기록 꼴을 바꾼 날에 모든 세션이 무인이 되어 말씀을 통째로 잃느니, 대기에 남아서 드러나게 한다.
 *     origin 꼴을 모르는 줄은 kind가 human인지 보는 검사만 건너뛰고 나머지 거르기(곁가지 · meta · 압축 요약, tool_result, 알림 걷기, 대신 쓴 머리,
 *     자동말)를 그대로 해서 글이 나오면 사람 말로 센다(사람말의 원모름). 처음 보는 kind의 긴 말씀이 머리 300자만 실리고 끝의
 *     지시가 빠진 채 넘어가지 않게 한다. 사람이 치신 말인지 도구가 가르지 못했으니, 이렇게 실은 절에는 kind가 무엇이든(human에 모르는 칸이
 *     붙은 줄도) 언제나 origin의 꼴을 함께 적는다(원꼴글, 12-03 GA7). 꼴만 적고 값은 싣지 않는다(GA5): kind는 흔한 이름 글자(영문자, 숫자,
 *     _ . : -)로만 된 40자 안쪽 글이고 비밀값 거르개가 건드리지 않을 때만 그 글을, 아니면 종류와 길이만 적는다. kind 밖의 칸은 같은 규칙에
 *     맞는 칸 이름만 세 개까지 적고 나머지는 수로 적는다.
 *     글이 나오지 않는 줄(tool_result 등)은 「꼴 모름 줄」에 머리만 싣는다. 알던 사람 아닌 kind(task-notification · peer)는
 *     원모름이어도 사람 말로 세지 않는다.
 *     빠른 거르기는 "origin": 열쇠가 없거나 모두 {"kind":"task-notification" · {"kind":"peer"로 시작하는 줄만 풀지 않고 넘긴다(사람줄판정).
 *
 * 줄 꼴(12-03): 무인은 훑은 범위의 줄 하나하나가 알던 줄일 때만이다. 앱이 맨 위 열쇠 차례를 바꾸거나 띄어 쓰거나 type 이름을 바꾼 날에
 *   모든 세션이 무인이 되지 않게 한다. 줄갈래가 앞 1KB를 JSON으로 읽어(머리훑기) 빽빽한 꼴의 알던 줄만 빠르게 가른다:
 *   {"parentUuid"로 시작하고 맨 위 type이 알던대화종류(type이 머리 밖이면 message.role 'assistant'나 알던첨부종류의 attachment.type),
 *   또는 맨 앞이 {"type":"<알던머리종류>"인 줄. 맨 위 type이 머리 밖이라 message.role이나 attachment.type으로 가른 답 줄과
 *   첨부 줄(queued_command 포함)은 줄 끝에서 맨 위 type을 확인한다(맨위type끝, GB1 · 12-03): 줄 끝 128KB 안의 마지막
 *   "type":"<기대 값>" 토큰부터 줄 끝까지에 {를 붙여 풀고, 풀리고 그 type이 기대 값일 때만 확인된다. 토큰 바로 앞 바이트가 역슬래시면
 *   글 안의 이스케이프된 따옴표에서 시작한 것이라 확인으로 치지 않는다(12-03 GA4). 그 밖의 토큰은 열쇠 자리에만 나오고,
 *   꼬리가 객체 하나로 풀리면 그 토큰은 맨 위 깊이다. 맨 위 type이 겹쳐 있으면
 *   푼 값이 마지막 것을 따른다(JSON.parse와 같다). 확인되지 않으면 풀어서 가른다. 64MB를 넘는 답 줄과 대기열 아닌 첨부 줄은
 *   담지 않아 이 확인을 거치지 않는다(한계, 대기열 첨부는 꼴 모름이다).
 *   나머지는 줄 전체를 풀어 맨 위 type으로 다시 가르고(푼줄갈래, 사용자 줄이면 푼 줄로
 *   origin을 본다), 그래도 모르거나 풀리지 않거나 64MB를 넘는 줄은 꼴 모름이다. 빈 줄과 NUL만으로 된 줄, 끝의 쓰다 만 줄은 넘긴다.
 *   알던 값은 파일 위쪽 상수에 있고 12-03 실제 14일치에서 센 것이다.
 *
 * 긴 말: 2만 자를 넘는 사람 말은 앞 1만 4천 자와 끝 6천 자를 싣고 가운데를 줄인다(긴 글을 붙인 뒤 끝에 적으신 지시가 빠지지 않게).
 *   비밀값은 말 전체를 먼저 가린 뒤 자른다(가린토막 → 토막글).
 *
 * 말씀 열쇠(12-03): sha256("<세션 id 전체>|<몸>")의 16진 앞 12자. 세션 id는 기록 파일 이름의 id(발췌 제목 · 목록의 세션과 같다).
 *   몸은 그 기록 줄에 맨 위 uuid가 있으면 "<uuid>|<맨 위 timestamp 원문>"이고(GA2), 없으면 "@<줄 자리>|<맨 위 timestamp 원문>"이다(GA4).
 *   timestamp가 없으면 빈 글이다. 줄 자리는 기록 파일 처음부터 그 줄이 시작하는 바이트 자리(줄훑기가 주는 줄시작)다. 기록은 덧붙이기만
 *   하는 파일이라 줄 자리는 줄마다 하나뿐이고 다시 뽑아도 같다. 그래서 uuid가 없는 첨부 둘의 timestamp가 같아도 열쇠가 다르다.
 *   뽑기 번호, 읽기 시작 자리, 절 머리의 분 단위 시각에 기대지 않아 같은 분에 하신 두 말씀도 열쇠가 다르고, 같은 줄은 어느 회차에
 *   뽑아도 같은 열쇠다. 발췌의 「꼴 모름 줄」에도 줄마다 같은 식으로 찍는다(풀지 못한 줄은 uuid를 모르니 줄 자리로 만든다, GA8).
 *
 * 큰 기록(수백 MB, 그림이 든 수십 MB 줄)이 있어 통째로 읽지 않는다. 8MB 조각으로 읽고 줄마다 앞 1KB만 보고 대화 줄 가운데
 *   사용자 줄(도구 결과 제외), 대기열 첨부, 답 줄만 담는다. 나머지 줄은 담지 않고 줄바꿈만 찾아 넘긴다.
 *   14일치를 처음 훑으면 20GB를 넘어(12-02 실측 23.6GB, 한 스레드 74초) 양이 많을 때는 일꾼 스레드 넷이 나눠 읽고, 훑은 셈은 캐시에 둔다.
 * 시험: node --test tests/회고뽑기.test.js (시험용 환경 변수 SYNK_RETRO_PROJECTS = 세션 기록 뿌리, SYNK_RETRO_STATE = 진행 기록 파일)
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { 공용작업본 } = require('./lib/공용작업본.js');
const { 프로젝트폴더이름 } = require('./현장주입.js');

const 저장소 = path.resolve(__dirname, '..');
const 기본조용 = 6;
const 기본일수 = 14;
const 기본조각바이트 = 8 * 1024 * 1024;
const 머리바이트 = 1024;
const 줄최대바이트 = 64 * 1024 * 1024;
const 뒤돌아보기 = [4 * 1024 * 1024, 32 * 1024 * 1024];
const 발췌최대바이트 = 80 * 1024;
const AI글길이 = [800, 300, 120];
const 한일최대 = 25;
const 사람말최대글자 = 20000;
// 2만 자를 넘는 사람 말은 앞과 끝을 함께 싣는다. 둘의 합은 사람말최대글자다.
const 사람말앞글자 = 14000;
const 사람말끝글자 = 사람말최대글자 - 사람말앞글자;
const 일MS = 86400000;
const 시MS = 3600000;
// 훑기 캐시의 판. 셈 방식(사람 줄 가르기 등)을 바꾸면 올려서 옛 캐시를 버린다.
// 4: 겹친 말 거르기를 좁힘. 5: 식별자가 같을 때만 합치고, 본 식별자(요약.표)를 캐시에 이어 둔다(12-02).
// 6: origin 꼴을 모르는 줄의 시각(요약.모름)을 센다(12-02).
// 7: 알아보지 못한 줄(모르는 맨 위 type · attachment.type, 풀리지 않는 줄, 64MB를 넘는 줄)도 요약.모름에 센다(12-03).
// 8: 요약.모름을 [시각, 까닭 갈래]로 적는다(발췌에 실을 줄 수와 까닭별 수를 내려고, GPT 넷째 검수 GA6 · GB6). 맨 위 type이 머리 밖인
//   답 줄과 첨부 줄은 줄 끝에서 맨 위 type을 확인한다(GB1 · 맨위type끝, 셈이 달라질 수 있다).
// 9: origin 꼴을 모르는 줄은 kind 검사만 건너뛰고 글이 나오면 사람 말로 센다(사람말의 원모름, GA3). 줄 끝 확인은 역슬래시 뒤에서
//   시작한 토큰을 확인으로 치지 않는다(GA4). 둘 다 셈이 달라지니 옛 캐시를 이어 쓰지 않는다(12-03, GPT 다섯째 검수).
// 10: 요약.모름을 [시각, 까닭 갈래, 머리만]으로 적는다(발췌에 원문 머리만 실리는 줄을 대기가 세려고, 모름줄싣기). 판 9 캐시는 셋째 칸이
//   없어 머리만 실리는 줄을 세지 못하니 버린다(12-03, GPT 다섯째 검수 후속).
// 11: 요약.표의 값이 "<식별자>|<말 해시>"다(식별자가 겹치고 말까지 같을 때만 겹침, GA3). 꼴 모름 줄의 시각을 attachment.timestamp로도
//   읽는다(모름시각, GA6). 판 10 캐시는 식별자만 적어 겹침 판정이 달라지니 버린다(12-03, GPT 여섯째 검수).
const 캐시판 = 11;
// 목록 파일의 판. 2: 세션마다 발췌 범위의 sha256(범위sha256)을 적는다(12-02).
// 3: 세션마다 꼴 모름 줄 수(꼴모름줄수)와 발췌에 싣지 못한 수(꼴모름못실은줄수)를 적는다(12-03, GA6).
// 4: 꼴모름못실은줄수에 원문이 길어 머리만 실린 줄도 넣고, 그 수를 꼴모름머리만줄수로 따로 적는다(12-03 후속). 마침은 이 판만 받는다
//   (옛 판에는 못 실은 수나 머리만 실린 수가 없어 줄을 다 싣지 못한 세션까지 넘길 수 있다).
const 목록판 = 4;
// 목록의 범위sha256 꼴. 마침은 이 꼴이 아닌 항목을 적지 않고 건너뛴다(빈 글이면 지문 대조를 건너뛰는 길이 생기던 것, GPT 셋째 검수 GA1).
const 지문꼴 = /^[0-9a-f]{64}$/;
const 잠금기다림기본ms = 5000;
// 발췌에 싣는 꼴 모름 줄은 세션마다 20줄까지, 줄마다 원문 앞 300자와 원문 크기다. 더 많은 세션과, 원문이 300자 머리를 넘어
// 머리만 실린 줄(모름줄싣기)이 있는 세션은 마침이 넘기지 않는다(넘침까닭).
const 꼴모름줄최대 = 20;
const 꼴모름머리글자 = 300;
// 꼴 모름 줄의 까닭 갈래(요약.모름의 둘째 칸 → 보일 말). 원말은 origin 꼴을 몰라도 사람 말로 세어 발췌에 토막으로 싣는 줄이라
// 「꼴 모름 줄」에는 싣지 않는다.
const 모름갈래글 = {
  종류: '처음 보는 맨 위 type',
  첨부: '처음 보는 첨부 종류',
  원: 'origin 꼴을 모르는 사용자 줄',
  원말: 'origin 꼴을 모르는 사람 말',
  깨짐: '객체로 풀리지 않는 줄',
  큼: '64MB를 넘는 줄',
};

const 줄머리 = Buffer.from('{"parentUuid"');
// 줄 꼴. 12-03 실제 14일치 기록(1,277개, 줄 411만 개)에서 센 값이다. 새 값이 나오면 꼴 모름으로 드러나니(대기의 「꼴 모름」,
// 발췌의 「꼴 모름 줄」) 확인한 뒤 여기에 더한다.
// 맨 앞 열쇠가 "type"인 기록용 줄의 type 값.
const 알던머리종류 = new Set([
  'api-request', 'api-request-blob', 'api-request-shape', 'data-flow-records', 'data-flow-incomplete', 'custom-title', 'last-prompt',
  'atis-latch', 'agent-name', 'bridge-session', 'mode', 'queue-operation', 'history-suppression', 'relocated', 'frame-link',
  'file-history-delta', 'file-history-snapshot', 'tools-used', 'cost-state', 'worktree-state', 'derived-from', 'session-owner',
  'artifact-autoreact-ledger', 'artifact-comment-monitor', 'denial-counts',
]);
// {"parentUuid"로 시작하는 대화 줄의 맨 위 type 값.
const 알던대화종류 = new Set(['user', 'assistant', 'attachment', 'system']);
// 첨부 줄의 attachment.type 값. queued_command는 일하는 중에 친 사람 말이 붙는 첨부다.
const 알던첨부종류 = new Set([
  'queued_command', 'agent_listing_delta', 'auto_mode', 'auto_mode_exit', 'command_permissions', 'compact_file_reference', 'credential_org',
  'date', 'deferred_tools_delta', 'deferred_tools_record', 'edited_text_file', 'environment', 'file', 'hook_additional_context',
  'hook_cancelled', 'hook_non_blocking_error', 'hook_success', 'hook_system_message', 'instructions', 'invoked_skills',
  'mcp_instructions_delta', 'model', 'nested_memory', 'pdf_reference', 'plan_mode', 'plan_mode_exit', 'prompt_snapshot',
  'read_truncation_notice', 'remote_session_change', 'secondary_reminder_sent', 'session_context', 'session_cron_carry',
  'silent_turn_reminder', 'skill_listing', 'structured_output', 'task_reminder', 'task_status', 'thinking_drop', 'total_tokens_reminder',
]);
const 시각열쇠 = Buffer.from('"timestamp":"');
const 고침도구 = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const 고침표지 = ['"name":"Edit"', '"name":"Write"', '"name":"MultiEdit"', '"name":"NotebookEdit"'].map((s) => Buffer.from(s));
// 「그 뒤 한 일」에 넣지 않는 기록용 도구(계획표 · 장 표시 · 도구 찾기 · 배경 작업 손질).
const 기록용도구 = /^(?:mcp__ccd_turn__|mcp__ccd_session__mark_chapter$|ToolSearch$|TodoWrite$|TaskStop$|TaskOutput$|Monitor$|SubagentHandback$)/;
const 자동말 = /^(?:다시 ?시도해 ?(?:주세요|줘)|이어서 ?(?:해|해줘|해 ?주세요|진행해)?|계속(?: ?해| ?해줘| ?진행해)?|continue|retry|try again)[.!。\s]*$/i;
const 대신쓴머리 = /^\s*(?:(?:Background|Task) \(from the session that started this one\)|This session is being continued from a previous conversation)/;
const 관문낱말 = ['굽기전검수', '마감작업', 'video-gate', '영상관문판', '검수묶음', 'video-prompt-review', '첫컷검사'];
// 편 폴더는 docs/마케팅/<부서>_<이름>_<YYYYMMDD> 꼴이다. 날짜 없는 폴더(기획장부 · 제작양식 · 맞춤도구 · 노래틀 같은 틀과 도구)는 편으로 치지 않는다.
const 편폴더꼴 = /docs[\\/]+마케팅[\\/]+([^\\/\s"'`<>|:*?()[\]{},;]+)/g;
const 갈래차례 = ['영상', '화면', '글', '코드', '운영'];
const 갈래표 = [
  ['영상', /docs[\\/]+마케팅[\\/]|컷표|컷|지시문|굽기|굽는|구워|굽자|자막|폰트|글꼴|공모|광고|영상|뮤비|뮤직비디오|릴스|쇼츠|숏폼|콘티|시댄스|시드림|프레임|렌더|remotion|\.mp4|마감작업|굽기전검수|video-gate|영상관문판|클로즈업|썸네일|장면|배경음|bgm|목소리|더빙/gi],
  ['화면', /desktop[\\/]+renderer|experiences[\\/]|\.css\b|\.html?\b|화면|디자인|시안|버튼|레이아웃|배치|캡처|스크린샷|DESIGN\.md|홈페이지|웹사이트|사이트|\bui\b|\bux\b|아이콘|색상/gi],
  ['글', /사업계획서|계획서|보고서|제안서|지원서|문구|문장|서류|원고|번역|맞춤법|말투|docs[\\/]+(?!마케팅|_ops)[^\s"']*\.md/gi],
  ['코드', /tools[\\/]+[^\s"']*\.(?:js|cjs|mjs|py)|tests?[\\/]|\.(?:js|cjs|mjs|ts|tsx|py|gs)\b|시험|테스트|버그|함수|코드|구현|엔진/gi],
  ['운영', /예약|scheduled|배포|바로올리기|커밋|푸시|\bpush\b|\bgit\b|세션|보관|계정|크레딧|한도|docs[\\/]+_ops|트랙|결정\.md|워크트리|자동화|알림/gi],
];

// ── 자리와 파일 ─────────────────────────────────────────────────────────

function 기록뿌리기본() {
  return process.env.SYNK_RETRO_PROJECTS || path.join(os.homedir(), '.claude', 'projects');
}

function 진행경로기본() {
  if (process.env.SYNK_RETRO_STATE) return path.resolve(process.env.SYNK_RETRO_STATE);
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'synk', '회고', '진행.json');
}

function 캐시경로(진행경로) {
  return path.join(path.dirname(진행경로), '훑기캐시.json');
}

function 정규식글(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 이 저장소와 그 워크트리들의 프로젝트 폴더 규칙: 접두(같거나 접두 + -) 또는 꼴. */
function 기본폴더규칙() {
  const 접두 = new Set();
  try { 접두.add(프로젝트폴더이름(공용작업본(저장소))); } catch { /* ignore */ }
  접두.add(프로젝트폴더이름(path.join(os.homedir(), 'Documents', 'SYNK-appsscript')));
  접두.add('D:\\SYNK-worktrees\\SYNK-appsscript'.replace(/[^A-Za-z0-9]/g, '-'));
  const 코덱스 = 프로젝트폴더이름(path.join(os.homedir(), '.codex', 'worktrees'));
  return { 접두: [...접두], 꼴: [new RegExp(`^${정규식글(코덱스)}-.+-SYNK-appsscript$`)] };
}

function 폴더맞음(이름, 규칙) {
  return (규칙.접두 || []).some((p) => 이름 === p || 이름.startsWith(`${p}-`)) || (규칙.꼴 || []).some((re) => re.test(이름));
}

/** 규칙에 맞는 폴더 바로 아래의 *.jsonl 기록들. */
function 기록목록(뿌리, 규칙) {
  const 결과 = [];
  let 폴더들;
  try { 폴더들 = fs.readdirSync(뿌리, { withFileTypes: true }); } catch { return 결과; }
  for (const d of 폴더들) {
    if (!폴더맞음(d.name, 규칙)) continue;
    const 폴더 = path.join(뿌리, d.name);
    // 옛 워크트리 폴더는 D:\SYNK-claude-history\projects로 옮기고 정션으로 이어 둔 것이 많다(12-02 실측 147개). 연결도 따라간다.
    if (!d.isDirectory()) {
      if (!d.isSymbolicLink()) continue;
      try { if (!fs.statSync(폴더).isDirectory()) continue; } catch { continue; }
    }
    let 파일들;
    try { 파일들 = fs.readdirSync(폴더, { withFileTypes: true }); } catch { continue; }
    for (const f of 파일들) {
      // 기록 파일도 D:로 옮기고 연결만 남긴 것이 많다(12-02 메인 폴더 1,418개 가운데 1,231개). statSync가 연결을 따라간다.
      if (!(f.isFile() || f.isSymbolicLink()) || !f.name.endsWith('.jsonl')) continue;
      const 경로 = path.join(폴더, f.name);
      try {
        const st = fs.statSync(경로);
        if (!st.isFile()) continue;
        결과.push({ 경로, 세션: f.name.slice(0, -'.jsonl'.length), 폴더: d.name, 크기: st.size, mtimeMs: st.mtimeMs });
      } catch { /* ignore */ }
    }
  }
  return 결과.sort((a, b) => a.경로.localeCompare(b.경로));
}

function 원자쓰기(경로, 값) {
  fs.mkdirSync(path.dirname(경로), { recursive: true });
  const 임시 = `${경로}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(임시, `${JSON.stringify(값, null, 2)}\n`, 'utf8');
  fs.renameSync(임시, 경로);
}

/**
 * 진행 기록 잠금. <진행.json>.lock을 배타로 만든다. 남이 쥐고 있으면 기다림ms 동안 50ms마다 다시 해 보고, 못 얻으면 던진다.
 * 낡은 잠금(멈춘 실행이 남긴 것)은 저절로 걷지 않는다. 두 마침이 서로의 진행을 지우는 것보다 사람이 한 번 보고 지우는 쪽이 안전하다.
 */
function 잠금얻기(진행경로, 기다림ms = 잠금기다림기본ms) {
  const 잠금 = `${진행경로}.lock`;
  fs.mkdirSync(path.dirname(잠금), { recursive: true });
  const 끝 = Date.now() + 기다림ms;
  const 쉼 = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    let fd;
    try {
      fd = fs.openSync(잠금, 'wx');
    } catch (e) {
      // Windows는 지우는 중인 파일을 열면 EPERM · EACCES를 준다. 남이 쥔 것으로 보고 다시 해 본다.
      if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      if (Date.now() >= 끝) {
        throw Error(`진행 기록 잠금 ${잠금}을(를) ${기다림ms / 1000}초 안에 얻지 못했다. 다른 마침이 도는 중이면 끝난 뒤 다시 하고, 멈춘 실행이 남긴 잠금이면 그 파일을 지운 뒤 다시 한다`);
      }
      Atomics.wait(쉼, 0, 0, 50);
      continue;
    }
    // 만든 뒤 쓰기가 실패하면(디스크 꽉 참 등) 이번 실행이 만든 잠금을 닫고 지운 뒤 원래 오류를 던진다(빈 잠금이 남지 않게, GPT-B 둘째 검수 7번).
    let 닫음 = false;
    try {
      fs.writeSync(fd, `${JSON.stringify({ pid: process.pid, 시각: new Date().toISOString() })}\n`);
      fs.closeSync(fd);
      닫음 = true;
    } catch (e) {
      if (!닫음) { try { fs.closeSync(fd); } catch { /* 원래 오류를 던진다 */ } }
      try { fs.unlinkSync(잠금); } catch { /* 원래 오류를 던진다 */ }
      throw e;
    }
    return 잠금;
  }
}

function 잠금풀기(잠금) {
  try { fs.unlinkSync(잠금); } catch (e) { if (e.code !== 'ENOENT') throw e; }
}

/** 진행 기록. 없으면 빈 기록, 깨졌으면 던진다(깨진 기록을 빈 것으로 덮어쓰지 않게). */
function 진행읽기(경로) {
  if (!fs.existsSync(경로)) return { 판: 1, 파일: {} };
  const o = JSON.parse(fs.readFileSync(경로, 'utf8').replace(/^\uFEFF/, ''));
  if (!o || typeof o !== 'object' || !o.파일 || typeof o.파일 !== 'object' || Array.isArray(o.파일)) throw Error(`${경로}: 파일 칸이 없다`);
  return o;
}

function 캐시읽기(경로) {
  try {
    const o = JSON.parse(fs.readFileSync(경로, 'utf8'));
    return o && o.판 === 캐시판 && o.파일 && typeof o.파일 === 'object' ? o.파일 : {};
  } catch { return {}; }
}

function 바이트하나(fd, 자리) {
  const b = Buffer.alloc(1);
  return fs.readSync(fd, b, 0, 1, 자리) === 1 ? b[0] : -1;
}

/** fd의 [시작, 끝) 바이트의 sha256(소문자 16진수). 끝까지 못 읽으면(파일이 줄었으면) ''. */
function 범위지문(fd, 시작, 끝) {
  const 해시 = crypto.createHash('sha256');
  const buf = Buffer.allocUnsafe(Math.max(1, Math.min(기본조각바이트, 끝 - 시작)));
  let pos = 시작;
  while (pos < 끝) {
    const n = fs.readSync(fd, buf, 0, Math.min(buf.length, 끝 - pos), pos);
    if (n <= 0) return '';
    해시.update(buf.subarray(0, n));
    pos += n;
  }
  return 해시.digest('hex');
}

/** 진행 기록의 bytes가 지금 파일에서도 줄 끝 자리인지 보고 읽을 시작 자리를 정한다. */
function 시작자리(fd, 크기, 기록) {
  const b = 기록 ? Number(기록.bytes) : 0;
  if (!Number.isFinite(b) || b <= 0) return { 시작: 0, 까닭: '' };
  if (b > 크기) return { 시작: 0, 까닭: '줄어듦' };
  if (바이트하나(fd, b - 1) !== 10) return { 시작: 0, 까닭: '바뀜' };
  return { 시작: b, 까닭: '' };
}

// ── 줄 훑기 ─────────────────────────────────────────────────────────────

const 머리끝 = Symbol('머리끝');
const 머리깨짐 = Symbol('머리깨짐');

/**
 * 줄 머리(앞 1KB)를 앞에서부터 JSON으로 읽어 맨 위 열쇠의 글 · 참거짓 · null 값과, message · attachment 바로 안 열쇠의 값을 모은다.
 * 문자열은 indexOf로 건너뛴다. 머리가 끝나면 거기까지 읽은 것을 준다.
 * 돌려줌: { 빽빽, 맨위, 안 }. 빽빽은 앱이 쓰는 꼴처럼 토큰 사이에 빈칸이 없고 꼴이 깨지지 않았는지다. false면 빠른 판정을 믿지 않고 풀어 본다
 *   (띄어 쓴 줄에서 "origin": 같은 바이트 거르기가 사람 줄을 놓치지 않게).
 */
function 머리훑기(b) {
  const 결과 = { 빽빽: true, 맨위: Object.create(null), 안: Object.create(null) };
  const n = b.length;
  let i = 0;
  const 바이트 = () => { if (i >= n) throw 머리끝; return b[i]; };
  const 글 = () => {
    const a = i + 1;
    let j = a;
    for (;;) {
      j = b.indexOf(0x22, j);
      if (j < 0) throw 머리끝;
      let k = j - 1;
      while (k >= a && b[k] === 0x5c) k -= 1;
      if ((j - 1 - k) % 2 === 0) break;
      j += 1;
    }
    i = j + 1;
    return b.toString('utf8', a, j);
  };
  const 낱말 = (글자, v) => {
    for (let k = 0; k < 글자.length; k += 1) {
      if (i + k >= n) throw 머리끝;
      if (b[i + k] !== 글자.charCodeAt(k)) throw 머리깨짐;
    }
    i += 글자.length;
    return v;
  };
  let 값;
  const 객체 = (경로) => {
    i += 1;
    if (바이트() === 0x7d) { i += 1; return; }
    for (;;) {
      if (바이트() !== 0x22) throw 머리깨짐;
      const 열쇠 = 글();
      if (바이트() !== 0x3a) throw 머리깨짐;
      i += 1;
      const v = 값(경로 === null ? 열쇠 : `${경로}.${열쇠}`);
      if (v !== undefined) {
        if (경로 === null) 결과.맨위[열쇠] = v;
        else if (경로 === 'message' || 경로 === 'attachment') 결과.안[`${경로}.${열쇠}`] = v;
      }
      const c = 바이트();
      if (c === 0x2c) { i += 1; continue; }
      if (c === 0x7d) { i += 1; return; }
      throw 머리깨짐;
    }
  };
  const 배열 = (경로) => {
    i += 1;
    if (바이트() === 0x5d) { i += 1; return; }
    for (;;) {
      값(`${경로}[]`);
      const c = 바이트();
      if (c === 0x2c) { i += 1; continue; }
      if (c === 0x5d) { i += 1; return; }
      throw 머리깨짐;
    }
  };
  값 = (경로) => {
    const c = 바이트();
    if (c === 0x22) return 글();
    if (c === 0x7b) { 객체(경로); return undefined; }
    if (c === 0x5b) { 배열(경로); return undefined; }
    if (c === 0x74) return 낱말('true', true);
    if (c === 0x66) return 낱말('false', false);
    if (c === 0x6e) return 낱말('null', null);
    if (c === 0x2d || (c >= 0x30 && c <= 0x39)) {
      while (i < n && ((b[i] >= 0x30 && b[i] <= 0x39) || b[i] === 0x2d || b[i] === 0x2b || b[i] === 0x2e || b[i] === 0x65 || b[i] === 0x45)) i += 1;
      if (i >= n) throw 머리끝;
      return undefined;
    }
    throw 머리깨짐;
  };
  try {
    if (바이트() !== 0x7b) throw 머리깨짐;
    객체(null);
  } catch (e) {
    if (e === 머리깨짐) 결과.빽빽 = false;
    else if (e !== 머리끝) throw e;
  }
  return 결과;
}

/** 머리가 h로 시작하고 바로 뒤가 , 나 }인가(맨 앞 "type" 값이 꼭 그 값인지). */
function 머리로시작(머리, h) {
  return 머리.length > h.length && 머리.compare(h, 0, h.length, 0, h.length) === 0 && (머리[h.length] === 0x2c || 머리[h.length] === 0x7d);
}

/**
 * 줄 앞 1KB로 갈래를 정한다. '사용자'(도구 결과 아님) · '대기열'(일하는 중에 친 말이 붙는 첨부) · '답' · ''(알던 줄이라 담지 않음)
 * · '끝답' · '끝대기열' · '끝첨부'(맨 위 type이 머리 밖이라 message.role 'assistant' · attachment.type queued_command · 그 밖의
 *   알던 attachment.type으로 가른 줄. 줄훑기가 담아 넘기고, 줄판정이 줄 끝에서 맨 위 type을 확인한다(끝갈래, 맨위type끝))
 * · '모름'(머리로 가르지 못함. 줄훑기가 줄 전체를 담아 넘기고, 부른 쪽이 줄판정으로 풀어서 다시 가른다).
 * 머리로 가르는 것은 앱이 쓰는 빽빽한 꼴의 알던 줄뿐이다(파일 머리 「줄 꼴」). 빈 줄은 지금처럼 ''다.
 */
function 줄갈래(머리) {
  if (머리.length === 0) return '';
  if (머리.length < 줄머리.length || 머리.compare(줄머리, 0, 줄머리.length, 0, 줄머리.length) !== 0) {
    const m = /^\{"type":"([A-Za-z0-9_-]{1,60})"/.exec(머리.toString('latin1', 0, 80));
    return m && 알던머리종류.has(m[1]) && 머리로시작(머리, Buffer.from(`{"type":"${m[1]}"`)) ? '' : '모름';
  }
  const m = 머리훑기(머리);
  if (!m.빽빽) return '모름';
  if (m.맨위.isSidechain === true) return '';
  const 첨부 = m.안['attachment.type'];
  const 첨부갈래 = () => {
    if (typeof 첨부 !== 'string') return '모름';
    if (첨부 === 'queued_command') return '대기열';
    return 알던첨부종류.has(첨부) ? '' : '모름';
  };
  const T = m.맨위.type;
  if (T === undefined) {
    // 맨 위 type이 머리 밖에 있는 줄: 답은 message.role, 첨부는 attachment.type으로 가른다(12-03 실측에서 답 줄 86만 개 · 첨부 줄
    // 6만 5천 개가 이 꼴). 맨 위 type을 아직 보지 못했으니 끝 갈래로 넘겨 줄판정이 줄 끝에서 확인한다(GB1).
    if (m.안['message.role'] === 'assistant') return '끝답';
    if (첨부 !== undefined) {
      const g = 첨부갈래();
      return g === '대기열' ? '끝대기열' : g === '' ? '끝첨부' : g;
    }
    return '모름';
  }
  if (T === 'user') {
    if (머리.includes('"content":[{"tool_use_id"') || 머리.includes('"content":[{"type":"tool_result"')) return '';
    return '사용자';
  }
  if (T === 'assistant') return '답';
  if (T === 'attachment') return 첨부갈래();
  return 알던대화종류.has(T) ? '' : '모름';
}

/**
 * fd의 [시작, 크기)를 조각으로 읽어 사용자 줄 · 답 줄 · 머리로 가르지 못한 줄(줄갈래 '모름')을 할일(갈래, 줄버퍼, 줄시작자리)로 넘긴다.
 * 64MB를 넘는 줄은 답(끝답 포함)과 끝첨부가 아니면 할일('큼', 앞 1KB, 줄시작자리, 원래 줄 바이트 수)로 넘긴다. 줄버퍼는 부름 안에서만 쓴다.
 * 줄중간: 시작이 줄 가운데일 수 있으면 첫 줄바꿈까지 버린다. 돌려줌: 마지막 완결 줄 바로 뒤 자리(쓰는 중인 끝 줄은 넘기지도 세지도 않는다).
 * 지문: 객체를 주면 같은 읽기에서 [시작, 돌려준 자리)의 sha256을 지문.sha256에 넣는다(뽑기가 목록에 적고, 마침 --무인은 대기가
 *   셈과 함께 얻는다. 마침이 잠금 안에서 맞춰 본다).
 *   조각마다 마지막 줄바꿈까지 해시한 상태를 복사해 두면, 그 복사본이 곧 마지막 완결 줄까지의 해시다.
 */
function 줄훑기(fd, 시작, 크기, 할일, { 줄중간 = false, 조각바이트 = 기본조각바이트, 지문 = null } = {}) {
  const 해시 = 지문 ? crypto.createHash('sha256') : null;
  let 끝까지해시 = null;
  const 지문넣기 = (끝바이트) => {
    if (지문) 지문.sha256 = (끝까지해시 && 끝바이트 > 시작 ? 끝까지해시 : crypto.createHash('sha256')).digest('hex');
  };
  if (크기 <= 시작) { 지문넣기(시작); return 시작; }
  const buf = Buffer.allocUnsafe(Math.max(1, Math.min(조각바이트, 크기 - 시작)));
  let pos = 시작;
  let 끝바이트 = 시작;
  let 줄시작 = 시작;
  let 상태 = 줄중간 ? '버림' : '머리';
  let 조각들 = [];
  let 길이 = 0;
  let 갈래 = '';
  const 비우기 = () => { 조각들 = []; 길이 = 0; };
  while (pos < 크기) {
    const n = fs.readSync(fd, buf, 0, Math.min(buf.length, 크기 - pos), pos);
    if (n <= 0) break;
    if (해시) {
      const 마지막 = n > 0 ? buf.lastIndexOf(10, n - 1) : -1;
      if (마지막 >= 0) {
        해시.update(buf.subarray(0, 마지막 + 1));
        끝까지해시 = 해시.copy();
        해시.update(buf.subarray(마지막 + 1, n));
      } else 해시.update(buf.subarray(0, n));
    }
    let s = 0;
    while (s < n) {
      let e = buf.indexOf(10, s);
      if (e >= n) e = -1;
      if (상태 === '머리' && e !== -1 && 길이 === 0) {
        // 이 조각 안에서 시작하고 끝나는 줄: 복사 없이 본다.
        const 줄 = buf.subarray(s, e);
        const g = 줄갈래(줄.subarray(0, 머리바이트));
        if (g) 할일(g, 줄, 줄시작);
      } else {
        const 토막 = buf.subarray(s, e === -1 ? n : e);
        if (상태 === '머리') {
          조각들.push(Buffer.from(토막));
          길이 += 토막.length;
          if (길이 >= 머리바이트 || e !== -1) {
            const 모음 = 조각들.length === 1 ? 조각들[0] : Buffer.concat(조각들, 길이);
            조각들 = [모음];
            갈래 = 줄갈래(모음.subarray(0, 머리바이트));
            if (갈래) 상태 = '담음';
            else { 상태 = '버림'; 비우기(); }
          }
        } else if (상태 === '담음') {
          if (길이 + 토막.length > 줄최대바이트) {
            // 너무 큰 줄은 담지 않는다. 답 줄은 그대로 넘기고, 그 밖의 줄은 알아보지 못한 줄로 머리만 넘긴다(조용히 사라지지 않게).
            // 끝답 줄도 답으로 넘기고, 끝첨부 줄(대기열 아닌 알던 첨부)도 머리 밖 type 확인을 하기 전처럼 담지 않는다.
            // 줄 끝을 담지 않으니 맨 위 type을 확인하지 못한다(한계). 끝대기열은 사람 말이 붙으니 꼴 모름('큼')으로 넘긴다.
            if (갈래 === '답' || 갈래 === '끝답' || 갈래 === '끝첨부') { 상태 = '버림'; 비우기(); } else {
              const 앞머리 = Buffer.from(조각들[0].subarray(0, 머리바이트));
              비우기();
              조각들 = [앞머리];
              상태 = '큼';
            }
          } else { 조각들.push(Buffer.from(토막)); 길이 += 토막.length; }
        }
        if (e !== -1 && 상태 === '담음') {
          const 줄 = 조각들.length === 1 ? 조각들[0] : Buffer.concat(조각들, 길이);
          할일(갈래, 줄, 줄시작);
        } else if (e !== -1 && 상태 === '큼') 할일('큼', 조각들[0], 줄시작, pos + e - 줄시작);
      }
      if (e === -1) break;
      끝바이트 = pos + e + 1;
      줄시작 = 끝바이트;
      상태 = '머리';
      갈래 = '';
      비우기();
      s = e + 1;
    }
    pos += n;
  }
  지문넣기(끝바이트);
  return 끝바이트;
}

/** 줄 안에서 마지막으로 나오는 "timestamp":"…" 글의 시각(ms). 없거나 읽지 못하면 NaN. */
function 줄시각(줄) {
  const i = 줄.lastIndexOf(시각열쇠);
  if (i < 0) return NaN;
  const a = i + 시각열쇠.length;
  return Date.parse(줄.toString('latin1', a, Math.min(줄.length, a + 40)).split('"')[0]);
}

/**
 * 꼴 모름 줄의 시각(ms). 대기(요약훑기)와 뽑기(세션훑기)가 함께 쓰는 하나뿐인 함수다(12-03 GA6).
 * 푼 줄(o)은 맨 위 timestamp → attachment.timestamp 차례로 읽고, 둘 다 없으면 NaN이다. 줄 안쪽 다른 칸의 timestamp는 읽지 않는다:
 *   옛 글을 품은 새 줄이 안쪽의 옛 시각 때문에 기간 밖으로 밀려, 실리지도 않고 넘어가면 안 된다(넘기지 않는 쪽).
 * 풀지 못한 줄(o가 null)만 줄 안에서 마지막으로 나오는 timestamp 글(줄시각)을 본다.
 * NaN이면 부르는 쪽이 그 줄을 --일수 안으로 쳐서 붙든다.
 */
function 모름시각(o, 줄) {
  const 읽기 = (v) => (typeof v === 'string' ? Date.parse(v) : NaN);
  if (o && typeof o === 'object') {
    const t = 읽기(o.timestamp);
    if (Number.isFinite(t)) return t;
    const a = o.attachment;
    return a && typeof a === 'object' ? 읽기(a.timestamp) : NaN;
  }
  return 줄시각(줄);
}

const 그림밖글자 = /[^A-Za-z0-9+/=\\]/;

/**
 * 큰 줄의 "data":"<base64 1000자 이상>"을 빈 글로 걷는다. 정규식 되돌이 없이 indexOf로 찾는다
 * (12-03 실측에서 8MB · 12MB 줄 둘이 /"data":"[…]{1000,}"/ 바꾸기에서 호출 깊이를 넘어 RangeError를 냈다).
 */
function 그림걷기(s) {
  const 표 = '"data":"';
  let 결과 = '';
  let 앞 = 0;
  for (let i = s.indexOf(표); i >= 0; i = s.indexOf(표, 앞)) {
    const a = i + 표.length;
    const j = s.indexOf('"', a);
    if (j < 0) break;
    결과 += s.slice(앞, a);
    앞 = j - a >= 1000 && !그림밖글자.test(s.slice(a, j)) ? j : a;
  }
  return 결과 + s.slice(앞);
}

function 줄풀기(줄) {
  let s = 줄.toString('utf8');
  // 그림 줄은 base64를 먼저 걷어 내 풀기를 가볍게 한다.
  if (s.length > 1000000) s = 그림걷기(s);
  try { return JSON.parse(s); } catch { return null; }
}

function 빗금명령정리(글) {
  const 이름 = /<command-name>([^<]*)<\/command-name>/.exec(글);
  if (!이름) return 글;
  const 인자 = /<command-args>([\s\S]*?)<\/command-args>/.exec(글);
  return `${이름[1].trim()}${인자 && 인자[1].trim() ? ` ${인자[1].trim()}` : ''}`;
}

/**
 * origin 칸이 사람 표식인가. 보통은 kind가 human인 객체뿐이다. 원모름(origin 꼴을 모르는 줄, 원꼴판정의 모름)이면 kind가 human인지 보는
 * 검사만 건너뛴다(칸이 객체가 아니어도). 다만 kind가 알던 사람 아닌 값(task-notification · peer)이면 원모름이어도 사람 표식이 아니다.
 */
function 사람표식(원, 원모름) {
  const 객체 = Boolean(원) && typeof 원 === 'object' && !Array.isArray(원);
  if (객체 && 원.kind === 'human') return true;
  if (!원모름) return false;
  return !(객체 && 사람아닌종류.has(원.kind));
}

/**
 * 대기열 첨부(attachment.type "queued_command") → 사람말()이 읽는 사용자 줄 꼴. 사람 표식이 아니면 null.
 * 옵션.원모름: 사람말과 같다(kind 검사만 건너뛴다, commandMode는 그대로 본다).
 */
function 대기열을사용자로(o, { 원모름 = false } = {}) {
  const a = o && o.type === 'attachment' && o.attachment;
  if (!a || a.type !== 'queued_command' || !사람표식(a.origin, 원모름)) return null;
  if (a.commandMode && a.commandMode !== 'prompt') return null;
  return { type: 'user', isSidechain: o.isSidechain, origin: a.origin, message: { role: 'user', content: a.prompt }, timestamp: o.timestamp || a.timestamp, cwd: o.cwd };
}

/**
 * 사용자 줄 객체 → 사람이 직접 친 말 { 글, 그림 } 또는 null. 표식은 파일 머리 주석.
 * 옵션.원모름: 줄판정이 origin 꼴을 모른다고 본 줄(판.모름)이면 참으로 준다. origin의 kind가 human인지 보는 검사만 건너뛰고
 *   곁가지 · meta · 압축 요약, tool_result, system-reminder 걷기, 대신 쓴 머리, 자동말 거르기는 그대로 한다(12-03 GA3).
 */
function 사람말(o, { 원모름 = false } = {}) {
  if (o && o.type === 'attachment') o = 대기열을사용자로(o, { 원모름 });
  if (!o || o.type !== 'user' || o.isSidechain || o.isMeta || o.isCompactSummary) return null;
  if (!사람표식(o.origin, 원모름)) return null;
  const c = o.message && o.message.content;
  let 글 = '';
  let 그림 = 0;
  if (typeof c === 'string') 글 = c;
  else if (Array.isArray(c)) {
    const 글들 = [];
    for (const b of c) {
      if (!b) continue;
      if (b.type === 'tool_result') return null;
      if (b.type === 'text') 글들.push(String(b.text || ''));
      else if (b.type === 'image') 그림 += 1;
      else if (b.type === 'document') 글들.push('[첨부 문서]');
    }
    글 = 글들.join('\n');
  } else return null;
  글 = 글
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
    .replace(/<task-notification>[\s\S]*?<\/task-notification>/g, '')
    .replace(/<artifact-content-authored-by-others\s*\/>/g, '')
    .trim();
  글 = 빗금명령정리(글).trim();
  if (!글 && !그림) return null;
  if (대신쓴머리.test(글)) return null;
  if (!그림 && 자동말.test(글)) return null;
  return { 글, 그림 };
}

// origin 칸의 알던 꼴(파일 머리 「사람 줄 가르기」). 빠른 거르기는 사람 아닌 알던 꼴로 시작하는 바이트만 믿는다.
const 원열쇠 = Buffer.from('"origin"');
const 사람아닌원머리 = ['{"kind":"task-notification"', '{"kind":"peer"'].map((s) => Buffer.from(s));
const 사람아닌종류 = new Set(['task-notification', 'peer']);

/** origin 칸 값이 알던 꼴인가: 칸 없음, 정확히 { kind: 'human' }, kind가 task-notification · peer인 객체(다른 열쇠는 보지 않는다). */
function 알던원꼴(v) {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  if (사람아닌종류.has(v.kind)) return true;
  return v.kind === 'human' && Object.keys(v).length === 1;
}

/** 푼 사용자 줄 · 대기열 첨부의 origin을 가른다. null = 사람 줄이 아님이 확실하다. { 모름 } = 사람 줄이거나 origin 꼴을 모르는 줄. */
function 원꼴판정(o) {
  const 첨부 = o.type === 'attachment' && o.attachment && typeof o.attachment === 'object' ? o.attachment : null;
  if (!알던원꼴(o.origin) || (첨부 && !알던원꼴(첨부.origin))) return { 모름: true };
  const 원 = 첨부 ? 첨부.origin : o.origin;
  return 원 && 원.kind === 'human' ? { 모름: false } : null;
}

/**
 * 머리가 빽빽한 꼴로 가른 사용자 줄 · 대기열 첨부 한 줄의 origin을 가른다(줄판정이 부른다).
 * 빠른 거르기: 줄의 "origin" 열쇠가 하나도 없거나, 모두 바로 뒤에 :{"kind":"task-notification" · :{"kind":"peer"와 , · }가 오면
 *   사람 줄이 아님이 확실하므로 풀지 않는다(JSON 문자열 안의 따옴표는 \"로 적혀 "origin" 바이트는 글 토큰 자리에만 나온다.
 *   바로 뒤가 , } ]이면 글 값이라 넘기고, : 아닌 다른 바이트가 오면 빽빽한 꼴이 아니므로 풀어 본다).
 * 돌려줌: null = 사람 줄이 아님이 확실하다. { o, 모름 } = 사람 줄이거나 꼴을 모르는 줄.
 *   o는 푼 줄(풀지 못했으면 null), 모름은 origin 꼴이 알던 꼴이 아니거나 줄을 풀지 못했는지다. 사람 말인지는 사람말(o, { 원모름: 모름 })이 가린다.
 */
function 사람줄판정(줄) {
  let 확실 = true;
  for (let i = 줄.indexOf(원열쇠); i >= 0 && 확실; i = 줄.indexOf(원열쇠, i + 원열쇠.length)) {
    const c = 줄[i + 원열쇠.length];
    if (c === 0x2c || c === 0x7d || c === 0x5d) continue;
    if (c !== 0x3a) { 확실 = false; break; }
    const a = i + 원열쇠.length + 1;
    확실 = 사람아닌원머리.some((h) => {
      const b = a + h.length;
      return b < 줄.length && 줄.compare(h, 0, h.length, a, b) === 0 && (줄[b] === 0x2c || 줄[b] === 0x7d);
    });
  }
  if (확실) return null;
  const o = 줄풀기(줄);
  if (!o || typeof o !== 'object') return { o: null, 모름: true };
  const 판 = 원꼴판정(o);
  return 판 ? { o, 모름: 판.모름 } : null;
}

/** 푼 줄의 맨 위 type으로 갈래를 정한다(머리로 가르지 못한 줄). 줄갈래와 같은 값을 주고, 모르는 type이면 '모름'이다. */
function 푼줄갈래(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return '모름';
  if (o.isSidechain === true) return '';
  const T = o.type;
  if (T === 'user') return '사용자';
  if (T === 'assistant') return '답';
  if (T === 'attachment') {
    const 첨부 = o.attachment && typeof o.attachment === 'object' ? o.attachment.type : undefined;
    if (첨부 === 'queued_command') return '대기열';
    return 알던첨부종류.has(첨부) ? '' : '모름';
  }
  return 알던대화종류.has(T) || 알던머리종류.has(T) ? '' : '모름';
}

/** 줄이 NUL과 빈칸 바이트뿐인가(12-03 실측: 멈춘 기록이 남긴 NUL만으로 된 줄 5개). 빈 줄처럼 넘긴다. */
function 빈바이트만(줄) {
  for (let i = 0; i < 줄.length; i += 1) {
    const c = 줄[i];
    if (c !== 0 && c !== 0x20 && c !== 0x09 && c !== 0x0d) return false;
  }
  return true;
}

// 맨위type끝이 줄 끝에서 맨 위 type 토큰을 찾는 범위. 12-03 실측(14일치)에서 줄 끝부터 맨 위 type 토큰까지는 답 줄이 최대 666바이트,
// 첨부 줄이 최대 89,685바이트였다(첨부는 type 뒤에 rendered · renderedInHumanTurn 같은 객체 값이 온다).
const 꼬리범위 = 128 * 1024;
const 타입토큰 = new Map(['assistant', 'attachment'].map((t) => [t, Buffer.from(`"type":"${t}"`)]));
// 끝 갈래 → [기대하는 맨 위 type, 확인되면 될 갈래]. 확인되지 않으면 '모름'처럼 풀어서 가른다.
const 끝갈래 = { 끝답: ['assistant', '답'], 끝대기열: ['attachment', '대기열'], 끝첨부: ['attachment', ''] };

/**
 * 맨 위 type이 머리 밖인 줄(끝답 · 끝대기열 · 끝첨부)의 맨 위 type이 기대 값인지 줄 끝에서 확인한다(GB1, 답 줄과 첨부 줄이 함께 쓴다).
 * 확인: 줄 끝 128KB(꼬리범위) 안에서 마지막 "type":"<기대>" 토큰을 찾고, 그 토큰부터 줄 끝까지에 {를 붙여 객체로 풀어,
 *   풀리고 그 type이 기대 값일 때만 참이다. 토큰이 그 범위에 없거나, 풀리지 않거나, 값이 다르면 거짓이다(줄판정이 줄 전체를 풀어 가른다).
 * 근거: JSON 글 안의 따옴표는 \"로 이스케이프된다. 찾은 토큰 바로 앞 바이트가 역슬래시(0x5c)면 거짓이다(12-03 GA4: 이름이
 *   legacy"type인 속성이 줄 끝에 있으면 그 이름 가운데의 \"type":"assistant"가 토큰으로 잡혀 꼬리만 풀면 type이 assistant로 나왔다).
 *   올바른 JSON에서 열쇠를 여는 따옴표 바로 앞에는 { , 나 빈칸만 온다. 역슬래시 바로 뒤의 따옴표는 글 안의 이스케이프된 따옴표이거나
 *   역슬래시로 끝나는 글(…\\")을 닫는 따옴표인데, 닫는 따옴표 뒤에는 : , } ] 빈칸만 와서 type 낱말이 올 수 없다. 그래서 이 거름은
 *   진짜 열쇠를 거르지 않고, 거르고 남은 토큰은 여는 따옴표에서 시작한 "type" 열쇠다.
 *   꼬리가 객체 하나로 풀리면(닫는 괄호가 꼭 하나 남으면) 그 토큰은 맨 위 깊이에 있다. 속 객체의 토큰이면 닫는 괄호가 남아 풀리지 않는다.
 *   맨 위 type이 겹쳐 있으면 꼬리를 푼 값이 마지막 것을 따른다(JSON.parse가 줄 전체를 풀 때와 같다).
 * 12-03 실측(14일치): 답 줄 86만 개와 첨부 줄 6만 5천 개(queued_command 9,830개)가 모두 이 확인을 지났고 거짓 통과는 없었다.
 * 64MB를 넘는 줄은 줄훑기가 담지 않거나 꼴 모름('큼')으로 넘겨 이 확인을 거치지 않는다(줄훑기 주석).
 */
function 맨위type끝(줄, 기대) {
  const 토큰 = 타입토큰.get(기대);
  if (!토큰) return false;
  const 범위시작 = Math.max(0, 줄.length - 꼬리범위);
  const j = 줄.subarray(범위시작).lastIndexOf(토큰);
  if (j < 0) return false;
  // 이스케이프된 따옴표에서 시작한 토큰은 열쇠가 아니다(위 근거). 더 앞의 토큰을 찾지 않고 거짓으로 둔다(줄 전체를 풀어 가른다).
  if (범위시작 + j > 0 && 줄[범위시작 + j - 1] === 0x5c) return false;
  let o;
  try { o = JSON.parse(`{${줄.toString('utf8', 범위시작 + j)}`); } catch { return false; }
  return o !== null && typeof o === 'object' && o.type === 기대;
}

/** 풀어서 가른 꼴 모름 줄의 까닭 갈래(모름갈래글의 열쇠). */
function 푼모름까닭(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return '깨짐';
  return o.type === 'attachment' ? '첨부' : '종류';
}

/**
 * 줄훑기가 넘긴 줄 하나를 가른다. 대기(요약훑기)와 뽑기(세션훑기)가 함께 쓰는 하나뿐인 판정이다.
 * 갈래: 줄갈래가 머리로 정한 것. 끝 갈래(끝답 · 끝대기열 · 끝첨부)는 줄 끝에서 맨 위 type을 확인해(맨위type끝) 답 · 대기열 · 알던
 *   첨부가 되고, 확인되지 않으면 '모름'처럼 다룬다. 끝대기열이 확인되지 않아도 풀어서 대기열이면 사람 말을 보고, 풀어서도 모르면 꼴 모름이다.
 *   '모름'은 풀어서 맨 위 type으로 한 번 더 가르고, 사용자 줄이면 푼 줄로 origin을 본다(바이트 거르기를 쓰지 않는다).
 * 돌려줌: { 종류, o, 모름, 사용자줄, 까닭 }
 *   '사람': 사람 줄이거나 origin 꼴을 모르는 사용자 줄. o는 푼 줄(못 풀었으면 null), 모름이 참이면 꼴 모름으로도 센다. 사람 말인지는 사람말(o, { 원모름: 모름 })이 가린다
 *     (원모름이면 kind 검사만 건너뛴다, GA3).
 *   '답': AI 답 줄(풀었으면 o). '건넘': 사람 줄이 아님이 확실한 알던 줄(사용자줄이면 부른 쪽이 시각만 센다).
 *   '모름': 알아보지 못한 줄(풀리지 않거나, 맨 위 type이나 attachment.type을 모르거나, 64MB를 넘는 줄). o는 풀었으면 준다.
 *     까닭은 모름갈래글의 열쇠(종류 · 첨부 · 깨짐 · 큼)다.
 */
function 줄판정(갈래, 줄) {
  if (끝갈래[갈래]) 갈래 = 맨위type끝(줄, 끝갈래[갈래][0]) ? 끝갈래[갈래][1] : '모름';
  if (갈래 === '답') return { 종류: '답' };
  if (갈래 === '') return { 종류: '건넘' };
  if (갈래 === '사용자' || 갈래 === '대기열') {
    const 판 = 사람줄판정(줄);
    return 판 ? { 종류: '사람', o: 판.o, 모름: 판.모름 } : { 종류: '건넘', 사용자줄: 갈래 === '사용자' };
  }
  if (갈래 === '큼') return { 종류: '모름', o: null, 까닭: '큼' };
  if (빈바이트만(줄)) return { 종류: '건넘' };
  const o = 줄풀기(줄);
  const g = 푼줄갈래(o);
  if (g === '모름') return { 종류: '모름', o, 까닭: 푼모름까닭(o) };
  if (g === '답') return { 종류: '답', o };
  if (g === '사용자' || g === '대기열') {
    const 판 = 원꼴판정(o);
    return 판 ? { 종류: '사람', o, 모름: 판.모름 } : { 종류: '건넘', 사용자줄: g === '사용자' };
  }
  return { 종류: '건넘' };
}

function 고친경로들(o) {
  const 내용 = o && o.message && o.message.content;
  const out = [];
  if (!Array.isArray(내용)) return out;
  for (const b of 내용) {
    if (!b || b.type !== 'tool_use' || !고침도구.has(b.name)) continue;
    const i = b.input || {};
    const p = i.file_path || i.notebook_path;
    if (typeof p === 'string' && p) out.push(p);
  }
  return out;
}

function 갈래점수(글, 무게 = 1, 상한 = 5) {
  const 점 = [0, 0, 0, 0, 0];
  const s = String(글 || '');
  if (!s) return 점;
  갈래표.forEach(([, re], i) => {
    re.lastIndex = 0;
    const m = s.match(re);
    if (m) 점[i] = Math.min(상한, m.length) * 무게;
  });
  return 점;
}

function 점더하기(가, 나) {
  for (let i = 0; i < 가.length; i += 1) 가[i] += 나[i] || 0;
  return 가;
}

function 갈래고르기(점) {
  let 최고 = 0;
  let 고른 = '운영';
  점.forEach((v, i) => { if (v > 최고) { 최고 = v; 고른 = 갈래차례[i]; } });
  return 고른;
}

// ── 대기: 안 읽은 부분의 셈 ────────────────────────────────────────────────

function 빈표() {
  return { 첨부: [], 사용자: [] };
}

function 빈요약() {
  return { 사람: [], 모름: [], 경로점: [0, 0, 0, 0, 0], 처음: null, 끝: null, cwd: '', 표: 빈표() };
}

/** 본 식별자 표 둘을 합친다. 값은 "<식별자>|<말 해시>" 글이라(겹침거르개) 같은 글끼리만 하나로 줄어든다. */
function 표합치기(가 = 빈표(), 나 = 빈표()) {
  return { 첨부: [...new Set([...(가.첨부 || []), ...(나.첨부 || [])])], 사용자: [...new Set([...(가.사용자 || []), ...(나.사용자 || [])])] };
}

function 요약합치기(가, 나) {
  return {
    사람: [...가.사람, ...나.사람],
    모름: [...(가.모름 || []), ...(나.모름 || [])],
    경로점: 점더하기([...가.경로점], 나.경로점),
    처음: 가.처음 == null ? 나.처음 : (나.처음 == null ? 가.처음 : Math.min(가.처음, 나.처음)),
    끝: 가.끝 == null ? 나.끝 : (나.끝 == null ? 가.끝 : Math.max(가.끝, 나.끝)),
    cwd: 나.cwd || 가.cwd,
    표: 표합치기(가.표, 나.표),
  };
}

/** 겹침거르개가 식별자와 함께 적는 말의 짧은 해시: sha256("<그림 수>|<글>")의 16진 앞 16자. 말은 사람말()이 돌려준 { 글, 그림 }이다. */
function 말해시(말) {
  return sha256글(`${말.그림}|${말.글}`).slice(0, 16);
}

/**
 * 같은 사람 말이 대기열 첨부와 사용자 줄로 두 번 적힌 것만 한 번으로 센다. 돌려주는 함수(o, 말)가 true면 앞서 센 말의 겹침이다.
 *   o는 그 기록 줄(첨부면 첨부 줄 그대로), 말은 사람말(o)이 돌려준 { 글, 그림 }이다. 대기(요약훑기)와 뽑기(세션훑기)가 같은 부름을 쓴다.
 * 겹침 = 식별자가 겹치고 말까지 같음. 식별자: 첨부의 source_uuid · delivery_id와 사용자 줄의 uuid · promptId · mergedSendUuids(거꾸로도).
 *   말이 같은지는 글과 그림 수의 해시(말해시)로 본다. 식별자가 겹쳐도 말이 다르면 둘 다 센다(12-03 GA3: 첨부 「요청 A」 뒤에 그 식별자를
 *   mergedSendUuids로 단 사용자 줄 「요청 A + 함께 보낸 지시 B」가 오면 B까지 실어야 한다). 식별자가 없거나 다르면 말이 같아도 따로 센다.
 *   같은 말이 두 번 나오는 쪽이 한 번 사라지는 쪽보다 낫다. 같은 갈래끼리(사용자 줄 둘, 첨부 둘)는 합치지 않는다.
 * 그래서 표에는 식별자마다 "<식별자>|<말 해시>" 글을 적고, 다른 갈래의 표에 같은 글이 있을 때만 겹침이다.
 * 12-02 이 PC 14일치 실측: 자동말을 걸러낸 뒤 첨부와 사용자 줄에 같은 말이 겹친 경우는 0건이었고, 첨부의 source_uuid는
 *   queue-operation 줄과 system 줄에만 다시 나왔다(지금은 둘을 잇는 식별자가 사실상 없다). 같은 글의 사용자 줄이 잇따른 경우는
 *   10분 안 18건으로 모두 uuid · promptId가 따로였다.
 * 앞표: 앞에서 훑은 범위의 표 { 첨부, 사용자 }(캐시로 덧붙여 훑을 때 이어 받는다). 돌려준 함수의 .표()가 지금까지의 표다.
 */
function 겹침거르개(앞표 = null) {
  const 첨부표 = new Set((앞표 && 앞표.첨부) || []);
  const 사용자표 = new Set((앞표 && 앞표.사용자) || []);
  const 거르개 = (o, 말) => {
    const 첨부 = Boolean(o && o.type === 'attachment');
    const a = 첨부 ? o.attachment || {} : {};
    const 해시 = 말해시(말);
    const 표 = (첨부 ? [a.source_uuid, a.delivery_id] : [o.uuid, o.promptId, ...(Array.isArray(o.mergedSendUuids) ? o.mergedSendUuids : [])])
      .filter((x) => typeof x === 'string' && x)
      .map((x) => `${x}|${해시}`);
    const 같음 = 표.some((x) => (첨부 ? 사용자표 : 첨부표).has(x));
    for (const x of 표) (첨부 ? 첨부표 : 사용자표).add(x);
    return 같음;
  };
  거르개.표 = () => ({ 첨부: [...첨부표], 사용자: [...사용자표] });
  return 거르개;
}

/**
 * [시작, 크기)의 셈: 사람 말마다 [시각, 갈래 점수 다섯], 꼴 모름 줄(알아보지 못한 줄과 origin 꼴을 모르는 사용자 줄)마다
 * [시각, 까닭 갈래, 머리만](모름, 머리만은 발췌에 원문 머리만 실리는 줄인지로 모름줄싣기가 세션훑기와 같은 기준으로 가른다),
 * 고친 경로의 갈래 점수, 처음 · 끝 시각, 겹침거르개의 표(표). 줄은 줄판정으로 가르고, 답 줄은 고친 줄만 푼다.
 * 까닭 갈래는 모름갈래글의 열쇠다. 세션훑기가 「꼴 모름 줄」에 싣는 줄은 원말(사람 말로 센 줄)을 뺀 나머지와 같다.
 * 꼴 모름 줄의 시각은 모름시각으로 읽는다(세션훑기와 같다). 사람 말의 시각은 그 줄의 맨 위 timestamp다(세션훑기와 같다).
 * origin 꼴을 모르는 사용자 줄 · 대기열 첨부는 사람말(o, { 원모름 })으로 kind 검사만 건너뛰어 가른다(글이 나오면 원말, 아니면 원).
 * 겹친 말은 겹침거르개(o, 말)로 거른다(세션훑기와 같은 부름).
 * 옵션.앞표: 캐시에서 이어 훑을 때 앞 범위의 표. 돌려준 요약.표는 앞표까지 합친 것이다.
 * 옵션.지문: 참이면 같은 읽기에서 [시작, 끝바이트)의 sha256을 범위sha256으로 준다(마침 --무인).
 */
function 요약훑기(fd, 시작, 크기, 옵션 = {}) {
  const 요약 = 빈요약();
  const 시각넣기 = (t) => {
    if (!Number.isFinite(t)) return;
    if (요약.처음 == null || t < 요약.처음) 요약.처음 = t;
    if (요약.끝 == null || t > 요약.끝) 요약.끝 = t;
  };
  // 셋째 칸은 발췌에 원문 머리만 실리는 줄인지다(모름줄싣기, 세션훑기와 같은 판정). 원말은 토막으로 실리니 보지 않는다.
  const 모름넣기 = (t, 까닭, 줄, 원길이) => 요약.모름.push([
    Number.isFinite(t) ? t : null, 까닭, 까닭 !== '원말' && 모름줄싣기(줄, 원길이, { 머리: false }).머리만,
  ]);
  const 겹침 = 겹침거르개(옵션.앞표);
  const 지문 = 옵션.지문 ? {} : null;
  const 끝바이트 = 줄훑기(fd, 시작, 크기, (갈래, 줄, 줄시작, 원길이) => {
    const 판 = 줄판정(갈래, 줄);
    if (판.종류 === '건넘') { if (판.사용자줄) 시각넣기(줄시각(줄)); return; }
    if (판.종류 === '모름') { 모름넣기(모름시각(판.o, 줄), 판.까닭, 줄, 원길이); return; }
    if (판.종류 === '사람') {
      const { o } = 판;
      if (!o) { if (판.모름) 모름넣기(모름시각(null, 줄), '깨짐', 줄); return; }
      const t = Date.parse(o.timestamp || '');
      시각넣기(t);
      if (o.cwd) 요약.cwd = String(o.cwd);
      // origin 꼴을 모르는 줄은 kind 검사만 건너뛰고 글이 나오면 사람 말로 센다(원말). 세션훑기가 같은 부름으로 토막을 만든다.
      const 말 = 사람말(o, { 원모름: 판.모름 });
      if (판.모름) 모름넣기(모름시각(o, 줄), 말 ? '원말' : '원', 줄);
      if (말 && !겹침(o, 말)) 요약.사람.push([Number.isFinite(t) ? t : null, ...갈래점수(말.글, 2)]);
      return;
    }
    시각넣기(줄시각(줄));
    // 답 줄: 머리로 가른 빽빽한 줄은 고친 도구가 있을 때만 푼다. 풀어서 가른 줄은 이미 풀었다.
    const o = 판.o || (고침표지.some((표) => 줄.includes(표)) ? 줄풀기(줄) : null);
    if (!o) return;
    if (o.cwd) 요약.cwd = String(o.cwd);
    for (const p of 고친경로들(o)) 점더하기(요약.경로점, 갈래점수(p, 1, 1));
  }, { 조각바이트: 옵션.조각바이트, 지문 });
  요약.표 = 겹침.표();
  return { 요약, 끝바이트, 범위sha256: 지문 ? 지문.sha256 : undefined };
}

function 한기록훑기(j, 조각바이트) {
  const fd = fs.openSync(j.경로, 'r');
  try { return 요약훑기(fd, j.시작, j.크기, { 조각바이트, 앞표: j.앞표, 지문: j.지문 }); } finally { fs.closeSync(fd); }
}

/** 일꾼 스레드: 받은 일감을 차례로 훑어 결과마다 포트로 보내고 신호를 올린다. */
function 일꾼돌기({ 일감, port, 신호, 조각바이트 }) {
  for (const j of 일감) {
    try {
      const r = 한기록훑기(j, 조각바이트);
      port.postMessage({ 경로: j.경로, 요약: r.요약, 끝바이트: r.끝바이트, 범위sha256: r.범위sha256 });
    } catch (e) {
      port.postMessage({ 경로: j.경로, 오류: String((e && e.message) || e) });
    }
    Atomics.add(신호, 0, 1);
    Atomics.notify(신호, 0);
  }
  port.close();
}

function 일꾼수기본() {
  const 환경 = process.env.SYNK_RETRO_WORKERS;
  if (환경 !== undefined && 환경 !== '') return Math.max(0, Math.floor(Number(환경)) || 0);
  const 코어 = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
  return Math.max(0, Math.min(4, 코어 - 1));
}

/**
 * 일감 [{ 경로, 시작, 크기, 앞표, 지문 }]을 훑어 Map(경로 → { 요약, 끝바이트, 범위sha256 })을 준다. 동기 함수로 두려고 일꾼 결과는
 * receiveMessageOnPort로 받고, 그사이 주 스레드는 Atomics.wait로 쉰다. 일꾼이 3분 넘게 소식이 없거나 실패한 일감은 직접 훑는다.
 * 옵션: 일꾼(수, 기본 코어-1과 4 가운데 작은 것, SYNK_RETRO_WORKERS), 일꾼문턱(바이트, 기본 64MB), 조각바이트.
 */
function 훑기모음(일감, 옵션 = {}, 통계 = {}) {
  const 결과 = new Map();
  통계.일꾼 = 0;
  통계.일꾼결과 = 0;
  통계.직접 = 0;
  const 합 = 일감.reduce((n, j) => n + (j.크기 - j.시작), 0);
  const 문턱 = Number.isFinite(옵션.일꾼문턱) ? 옵션.일꾼문턱 : 64 * 1024 * 1024;
  const 수 = Math.min(Number.isInteger(옵션.일꾼) ? 옵션.일꾼 : 일꾼수기본(), 일감.length);
  if (수 >= 2 && 합 >= 문턱) {
    const wt = require('node:worker_threads');
    // 큰 것부터 가장 덜 맡은 일꾼에게 준다.
    const 몫 = Array.from({ length: 수 }, () => ({ 일: [], 합: 0 }));
    for (const j of [...일감].sort((a, b) => (b.크기 - b.시작) - (a.크기 - a.시작))) {
      const m = 몫.reduce((x, y) => (y.합 < x.합 ? y : x));
      m.일.push(j);
      m.합 += j.크기 - j.시작;
    }
    const 신호 = new Int32Array(new SharedArrayBuffer(4));
    const 일꾼들 = [];
    try {
      for (const m of 몫) {
        const { port1, port2 } = new wt.MessageChannel();
        const w = new wt.Worker(__filename, { workerData: { 회고일꾼: true, 일감: m.일, port: port2, 신호, 조각바이트: 옵션.조각바이트 }, transferList: [port2] });
        w.unref();
        일꾼들.push({ w, port: port1 });
      }
      통계.일꾼 = 일꾼들.length;
      let 받음 = 0;
      let 마지막소식 = Date.now();
      while (받음 < 일감.length && Date.now() - 마지막소식 < 180000) {
        const 본값 = Atomics.load(신호, 0);
        for (const x of 일꾼들) {
          for (let m = wt.receiveMessageOnPort(x.port); m; m = wt.receiveMessageOnPort(x.port)) {
            받음 += 1;
            마지막소식 = Date.now();
            if (!m.message.오류) { 결과.set(m.message.경로, { 요약: m.message.요약, 끝바이트: m.message.끝바이트, 범위sha256: m.message.범위sha256 }); 통계.일꾼결과 += 1; }
          }
        }
        if (받음 < 일감.length) Atomics.wait(신호, 0, 본값, 1000);
      }
    } catch { /* 일꾼을 못 띄우면 아래에서 직접 훑는다 */ } finally {
      for (const x of 일꾼들) { try { x.port.close(); x.w.terminate(); } catch { /* ignore */ } }
    }
  }
  for (const j of 일감) {
    if (결과.has(j.경로)) continue;
    try { 결과.set(j.경로, 한기록훑기(j, 옵션.조각바이트)); 통계.직접 += 1; } catch { /* 못 연 기록은 넘긴다 */ }
  }
  return 결과;
}

function 숫자옵션(v, 기본) {
  const n = Number(v);
  return v !== undefined && v !== null && v !== '' && Number.isFinite(n) && n >= 0 ? n : 기본;
}

/**
 * 대기 중인 기록을 센다. 옵션: 조용(시간), 일수, 현재ms, 기록뿌리, 폴더규칙, 진행경로, 조각바이트, 캐시쓰기(기본 true), 지문.
 * 지문: 마침 --무인이 준다. 세션 줄마다 셈과 같은 읽기에서 얻은 [시작바이트, 끝바이트)의 sha256(범위sha256)을 적는다.
 *   캐시로 이어 훑은 앞부분은 이번 읽기에서 지문이 나오지 않으므로, 이때는 캐시의 셈을 쓰지 않고 시작부터 다시 훑는다.
 * 돌려줌: { 세션: [...차례대로], 합계, 읽은바이트, 훑은파일, ms }
 */
function 대기(옵션 = {}) {
  const 시작시각 = Date.now();
  const 지금 = typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now();
  const 조용 = 숫자옵션(옵션.조용, 기본조용);
  const 일수 = 숫자옵션(옵션.일수, 기본일수);
  const 뿌리 = 옵션.기록뿌리 || 기록뿌리기본();
  const 규칙 = 옵션.폴더규칙 || 기본폴더규칙();
  const 진행p = 옵션.진행경로 || 진행경로기본();
  const 진행 = 진행읽기(진행p);
  const 캐시p = 캐시경로(진행p);
  const 캐시 = 캐시읽기(캐시p);
  const 새캐시 = {};
  const 지문 = Boolean(옵션.지문);
  const 이후 = 지금 - 일수 * 일MS;
  const 조용선 = 지금 - 조용 * 시MS;
  const 세션 = [];
  let 읽은바이트 = 0;
  let 훑은파일 = 0;

  // 1) 기록마다 읽을 시작 자리와 캐시를 보고 새로 훑을 범위를 정한다.
  const 대상 = [];
  for (const f of 기록목록(뿌리, 규칙)) {
    if (f.mtimeMs < 이후) continue;
    // --조용 0은 조용한 시간을 따지지 않는다(파일 시각은 ms 아래 자리까지 있어 막 쓴 기록이 지금보다 늦게 찍히기도 한다).
    if (조용 > 0 && f.mtimeMs > 조용선) {
      if (캐시[f.경로]) 새캐시[f.경로] = 캐시[f.경로];
      continue;
    }
    let fd;
    try { fd = fs.openSync(f.경로, 'r'); } catch { continue; }
    try {
      const 크기 = fs.fstatSync(fd).size;
      const { 시작, 까닭 } = 시작자리(fd, 크기, 진행.파일[f.경로]);
      if (크기 <= 시작) continue;
      const c = 캐시[f.경로];
      const 캐시맞음 = !지문 && c && c.시작 === 시작 && Number.isInteger(c.끝바이트) && c.끝바이트 >= 시작 && c.끝바이트 <= 크기
        && (c.끝바이트 === 시작 || 바이트하나(fd, c.끝바이트 - 1) === 10) && c.요약;
      대상.push({ f, 크기, 시작, 까닭, 앞요약: 캐시맞음 ? c.요약 : null, 훑을시작: 캐시맞음 ? c.끝바이트 : 시작 });
    } finally { fs.closeSync(fd); }
  }

  // 2) 새로 훑을 범위를 훑는다. 양이 많으면(첫 회차는 14일치 20GB를 넘는다) 일꾼 스레드 여럿이 나눠 읽는다.
  // 캐시에서 이어 훑을 때는 앞에서 본 식별자를 넘겨 전체를 훑을 때와 같은 겹침 판정을 낸다(GPT-B 둘째 검수 6번).
  const 일감 = 대상.filter((x) => x.훑을시작 < x.크기)
    .map((x) => ({ 경로: x.f.경로, 시작: x.훑을시작, 크기: x.크기, 앞표: x.앞요약 ? x.앞요약.표 : null, 지문 }));
  const 훑기통계 = {};
  const 훑음 = 훑기모음(일감, 옵션, 훑기통계);
  for (const j of 일감) { 읽은바이트 += j.크기 - j.시작; 훑은파일 += 1; }

  // 3) 앞 셈과 새 셈을 합쳐 세션 줄을 만든다.
  for (const { f, 크기, 시작, 까닭, 앞요약, 훑을시작 } of 대상) {
    let 요약 = 앞요약 || 빈요약();
    let 끝바이트 = 훑을시작;
    let 범위sha256;
    if (훑을시작 < 크기) {
      const r = 훑음.get(f.경로);
      if (!r) continue;
      요약 = 앞요약 ? 요약합치기(앞요약, r.요약) : r.요약;
      끝바이트 = r.끝바이트;
      범위sha256 = r.범위sha256;
    }
    새캐시[f.경로] = { 시작, 끝바이트, 요약 };
    if (끝바이트 <= 시작) continue;
    const 새말 = 요약.사람.filter((x) => x[0] == null || x[0] >= 이후);
    // 꼴 모름 줄도 사람 말처럼 --일수 안의 것만 센다(그보다 오래된 줄은 사람 말이었어도 옛말로 빠진다).
    // 그래서 머리만 실리는 줄이나 풀리지 않는 줄 하나 때문에 남은 세션도 그 줄이 --일수보다 오래되면 풀려 넘어간다.
    const 새모름 = (요약.모름 || []).filter((x) => x[0] == null || x[0] >= 이후);
    const 모름갈래 = {};
    for (const [k, 글] of Object.entries(모름갈래글)) {
      const n = 새모름.filter((x) => x[1] === k).length;
      if (n) 모름갈래[글] = n;
    }
    // 발췌에 싣지 못하는 줄: 세션훑기처럼 원말을 뺀 꼴 모름 줄을 차례대로 앞 20줄만 싣고, 실은 줄 가운데 머리만 실리는 줄도 센다.
    const 실을모름 = 새모름.filter((x) => x[1] !== '원말');
    const 넘친수 = Math.max(0, 실을모름.length - 꼴모름줄최대);
    const 머리만수 = 실을모름.slice(0, 꼴모름줄최대).filter((x) => x[2] === true).length;
    const 점 = [...요약.경로점];
    for (const x of 새말) 점더하기(점, x.slice(1));
    const 말시각 = 새말.map((x) => x[0]).filter((t) => t != null);
    세션.push({
      세션: f.세션,
      기록: f.경로,
      폴더: f.폴더,
      사람말수: 새말.length,
      옛말수: 요약.사람.length - 새말.length,
      꼴모름수: 새모름.length,
      꼴모름갈래: 모름갈래,
      // 뽑기 --다음이 발췌의 「꼴 모름 줄」에 다 싣지 못하는 세션: 원말을 뺀 꼴 모름 줄이 20개를 넘거나(꼴모름넘친수),
      // 실은 줄 가운데 원문이 길어 머리만 실리는 줄이 있다(꼴모름머리만수). 둘의 합이 목록의 꼴모름못실은줄수와 같다.
      // 마침이 넘기지 않으니(옮김판정) 도구를 고칠 때까지(또는 그 줄이 --일수보다 오래될 때까지) 대기에 남는다.
      꼴모름넘침: 넘친수 + 머리만수 > 0,
      꼴모름못실은수: 넘친수 + 머리만수,
      꼴모름넘친수: 넘친수,
      꼴모름머리만수: 머리만수,
      갈래: 갈래고르기(점),
      // 꼴 모름 줄이 하나라도 있으면 무인으로 치지 않는다(마침 --무인이 넘기지 않고 대기에 남는다).
      무인: 새말.length === 0 && 새모름.length === 0,
      처음: 요약.처음 != null ? new Date(요약.처음).toISOString() : null,
      끝: 요약.끝 != null ? new Date(요약.끝).toISOString() : null,
      첫말: 말시각.length ? new Date(Math.min(...말시각)).toISOString() : null,
      끝말: 말시각.length ? new Date(Math.max(...말시각)).toISOString() : null,
      작업폴더: 요약.cwd || '',
      시작바이트: 시작,
      끝바이트,
      안읽은바이트: 끝바이트 - 시작,
      크기,
      mtimeMs: f.mtimeMs,
      다시읽음: 까닭,
      ...(지문 ? { 범위sha256 } : {}),
    });
  }

  const 끝기준 = (x) => (x.끝 ? Date.parse(x.끝) : x.mtimeMs);
  // 읽을 것(사람 말이나 꼴 모름 줄)이 있는 세션이 먼저다. 꼴 모름 줄만 있는 세션도 뽑기 --다음이 고른다.
  // 꼴 모름 줄을 발췌에 다 싣지 못하는 세션(넘치거나 머리만 실리는 줄이 있음)은 마침으로 넘어가지 않아 날마다 남으니,
  // 읽을 것 가운데 맨 뒤에 둔다(오래 기다린 차례로 앞자리를 차지해
  // 뽑기 --다음 N의 자리를 날마다 먹고 다른 세션을 밀어내지 않게).
  const 읽을것 = (x) => (x.사람말수 > 0 || x.꼴모름수 > 0 ? (x.꼴모름넘침 ? 1 : 2) : 0);
  세션.sort((a, b) => (읽을것(b) - 읽을것(a))
    || (Number(b.갈래 === '영상') - Number(a.갈래 === '영상'))
    || (끝기준(a) - 끝기준(b))
    || a.세션.localeCompare(b.세션));

  if (옵션.캐시쓰기 !== false) {
    try { 원자쓰기(캐시p, { 판: 캐시판, 설명: '회고뽑기 대기의 훑기 셈 저장. 지워도 된다.', 파일: 새캐시 }); } catch { /* 캐시 실패로 대기를 깨지 않는다 */ }
  }

  const 사람있음 = 세션.filter((x) => x.사람말수 > 0);
  return {
    조용,
    일수,
    세션,
    합계: {
      대기: 세션.length,
      사람있음: 사람있음.length,
      영상: 사람있음.filter((x) => x.갈래 === '영상').length,
      무인: 세션.filter((x) => x.무인).length,
      꼴모름: 세션.filter((x) => x.꼴모름수 > 0).length,
      꼴모름넘침: 세션.filter((x) => x.꼴모름넘침).length,
      사람말: 사람있음.reduce((n, x) => n + x.사람말수, 0),
      안읽은바이트: 세션.reduce((n, x) => n + x.안읽은바이트, 0),
    },
    읽은바이트,
    훑은파일,
    훑기: 훑기통계,
    진행경로: 진행p,
    ms: Date.now() - 시작시각,
  };
}

// ── 뽑기: 발췌 짓기 ───────────────────────────────────────────────────────

/** 가벼운 비밀 거르개: 키 · 토큰 · 비밀번호 · 메일 · 전화번호만 지운다. 경로와 주소의 길은 남긴다(편 폴더를 알아야 한다). */
function 비밀만지우기(글) {
  return String(글 || '')
    .replace(/-----BEGIN [A-Z ]+-----[\s\S]*?(?:-----END [A-Z ]+-----|$)/g, '[지움]')
    .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}/g, '[지움]')
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,}|xox[abprs]-[A-Za-z0-9-]{8,}|AIza[0-9A-Za-z_-]{16,}|AKIA[0-9A-Z]{12,}|ya29\.[0-9A-Za-z_-]{10,}|glpat-[A-Za-z0-9_-]{16,}|hf_[A-Za-z0-9]{20,})/g, '[지움]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]{4,})?/g, '[지움]')
    .replace(/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [지움]')
    .replace(/((?<![A-Za-z가-힣])(?:[A-Za-z_]*(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|secret|password|passwd|token)|pwd|비밀번호|비번|암호|토큰|api키)["']?\s*[:=]\s*)("[^"\n]*"|'[^'\n]*'|[^\s,;)}\]]+)/gi, '$1[지움]')
    .replace(/((?:비밀번호|비번|암호|password)\s*(?:은|는|이|가|:)?\s+)(?!\[지움\])[^\s가-힣]*[A-Za-z0-9][^\s가-힣]*/gi, '$1[지움]')
    .replace(/([?&#](?:token|key|api_key|apikey|access_token|auth|sig|signature|code|secret|password|pw)=)[^&\s#"'<>]+/gi, '$1[지움]')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[메일]')
    .replace(/(?<![\d.])(?:\+82[-\s.]?|0)1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}(?![\d.])/g, '[전화]')
    .replace(/(?<![\d.-])0\d{1,2}-\d{3,4}-\d{4}(?![\d-])/g, '[전화]')
    .replace(/(?<!\d)\d{6}-?[1-4]\d{6}(?!\d)/g, '[지움]')
    // 빗금 사이 한 마디가 32자 넘게 대 · 소문자와 숫자가 뒤섞인 덩어리면 토큰으로 본다.
    // 줄표 · 밑줄로 낱말을 이은 폴더 이름(C--Users-…-SYNK-appsscript), 세션 id, 커밋 해시는 남는다.
    .replace(/[A-Za-z0-9+_=-]{32,}/g, (m) => {
      const 셈 = (re) => (m.match(re) || []).length;
      return 셈(/\d/g) >= 3 && 셈(/[A-Z]/g) >= 3 && 셈(/[a-z]/g) >= 3 && 셈(/[-_]/g) <= 3 ? '[지움]' : m;
    });
}

// 저장소 뿌리(공용 작업본 · .claude 워크트리 · D: 워크트리 · codex 워크트리)와 세션 scratchpad의 절대 경로 머리.
const 저장소머리꼴 = /(?:[A-Za-z]:|\/[a-z](?=\/))?[\\/](?:Users[\\/][^\\/\s"']+[\\/](?:Documents[\\/]SYNK-appsscript(?:[\\/]\.claude[\\/]worktrees[\\/][^\\/\s"']+)?|\.codex[\\/]worktrees[\\/][^\\/\s"']+[\\/]SYNK-appsscript)|SYNK-worktrees[\\/]SYNK-appsscript[\\/][^\\/\s"']+)[\\/]/gi;
const 메모장머리꼴 = /(?:[A-Za-z]:|\/[a-z](?=\/))?[\\/]Users[\\/][^\\/\s"']+[\\/]AppData[\\/]Local[\\/]Temp[\\/]claude[\\/][^\\/\s"']+[\\/][^\\/\s"']+[\\/]scratchpad(?=[\\/"'\s]|$)/gi;
const 임시경로꼴 = /AppData[\\/]Local[\\/]Temp[\\/]|\(scratchpad\)/i;

/** 경로를 저장소 기준 상대 경로로 줄인다(셸이 cd한 곳이 아니라 저장소 뿌리 기준이라 편 폴더가 남는다). scratchpad는 (scratchpad)로. */
function 상대경로(p, cwd) {
  const 원 = String(p || '');
  저장소머리꼴.lastIndex = 0;
  const m = new RegExp(`^${저장소머리꼴.source}`, 'i').exec(원);
  if (m) return 원.slice(m[0].length).replace(/\\/g, '/');
  const s = 원.replace(메모장머리꼴, '(scratchpad)').replace(/\\/g, '/');
  if (s.startsWith('(scratchpad)')) return s;
  const c = String(cwd || '').replace(/\\/g, '/').replace(/\/+$/, '');
  if (c && s.toLowerCase().startsWith(`${c.toLowerCase()}/`)) return s.slice(c.length + 1);
  const 집 = os.homedir().replace(/\\/g, '/');
  if (s.toLowerCase().startsWith(`${집.toLowerCase()}/`)) return `~/${s.slice(집.length + 1)}`;
  return s;
}

function 한줄정리(글) {
  return String(글 || '').replace(/\s+/g, ' ').trim();
}

function 길이줄이기(s, 최대) {
  return s.length <= 최대 ? s : `${s.slice(0, 최대 - 1)}…`;
}

function 한줄로(글, 최대) {
  return 길이줄이기(한줄정리(글), 최대);
}

/**
 * 「그 뒤 한 일」에 보일 한 줄: 줄바꿈 · 공백을 먼저 한 칸으로 고르고, 그다음 비밀값을 가리고, 마지막에 길이를 줄인다(GPT-B 둘째 검수 5번).
 * 가린 뒤에 고르면 두 줄에 걸친 인용 값의 둘째 줄이 남고, 줄인 뒤에 가리면 비밀값을 알아보는 앞부분이 잘려 값 조각이 남는다.
 */
function 가린한줄(글, 최대 = Infinity) {
  return 길이줄이기(비밀만지우기(한줄정리(글)), 최대);
}

// 읽기만 하는 셸 명령(「그 뒤 한 일」이 25줄을 넘을 때 뒤로 미룬다).
const 읽기명령 = new Set(['cat', 'head', 'tail', 'sed', 'grep', 'rg', 'ls', 'wc', 'find', 'echo', 'printf', 'stat', 'file', 'od', 'diff', 'cmp', 'tree', 'pwd', 'which', 'where', 'type', 'date', 'du', 'df', 'md5sum', 'sha1sum', 'sha256sum', 'cut', 'tr', 'sort', 'uniq', 'awk', 'jq', 'nl', 'column', 'basename', 'dirname', 'realpath', 'readlink', 'test', '[', 'get-content', 'get-childitem', 'select-string', 'test-path', 'get-item', 'get-process', 'sleep', 'true', 'for', 'while', 'if', 'done', 'fi', 'esac', 'break', 'continue']);
const 읽기깃 = new Set(['log', 'diff', 'show', 'status', 'fetch', 'ls-files', 'grep', 'rev-parse', 'branch', 'blame', 'remote', 'config', 'check-ignore', 'cat-file', 'reflog', 'describe', 'shortlog', 'ls-tree', 'merge-base']);

/** 셸 명령 → 보일 머리(앞의 cd · 임시 변수 마디를 빼고 저장소와 scratchpad 절대 경로를 줄인 첫 줄 140자)와 읽기만 하는지. */
function 명령풀이(명령) {
  const 줄들 = String(명령 || '').split(/\r?\n/).map((x) => x.trim()).filter((x) => x && !x.startsWith('#'));
  let 첫 = 줄들[0] || '';
  첫 = 첫.replace(메모장머리꼴, '(scratchpad)').replace(저장소머리꼴, '');
  // 앞의 cd / Set-Location 마디와 scratchpad를 가리키는 임시 변수 마디는 뺀다.
  for (let 앞 = ''; 앞 !== 첫;) {
    앞 = 첫;
    첫 = 첫.replace(/^(?:cd|Set-Location|pushd)(?:\s+(?:"[^"]*"|'[^']*'|[^\s;&|]+))?\s*(?:&&|;)\s*/i, '')
      .replace(/^\$?[A-Za-z_][A-Za-z0-9_]*\s*=\s*(?:"\(scratchpad\)[^"]*"|'\(scratchpad\)[^']*'|\(scratchpad\)\S*)\s*(?:&&|;)\s*/, '');
  }
  const 마디들 = 첫.split(/&&|\|\||;|\|/).map((x) => x.trim()).filter(Boolean);
  const 읽기만 = 줄들.length <= 1 && 마디들.length > 0 && 마디들.every((원마디) => {
    const 마디 = 원마디.replace(/\s*\d?>>?\s*(?:&\d|\/dev\/null|\$null|nul)\b/gi, '');
    if (/>/.test(마디)) return false; // 파일로 내보내면 쓰기다
    const 토큰 = 마디.replace(/^(?:(?:do|then|else|!)\s+)+/, '').replace(/^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)+/, '').split(/\s+/);
    const 프로그램 = path.basename((토큰[0] || '').replace(/\\/g, '/')).replace(/\.exe$/i, '').toLowerCase();
    if (프로그램 === 'git') return 읽기깃.has((토큰.find((t, i) => i > 0 && !t.startsWith('-')) || '').toLowerCase());
    if (프로그램 === 'node') return 토큰.includes('--check');
    if (프로그램 === 'sed' && 토큰.some((t) => /^-[a-z]*i/.test(t))) return false;
    return 읽기명령.has(프로그램);
  });
  // 고르고 → 가리고 → 줄인다(가린한줄 주석).
  return { 머리: 가린한줄(`${첫}${줄들.length > 1 ? ' …' : ''}`, 140), 읽기만 };
}

/** tool_use 블록 → 「그 뒤 한 일」 한 줄과 무게(고침 2, 명령 · 위임 1, 읽기 · 찾기 0). */
function 한일줄(b, cwd) {
  const 이름 = String(b.name || '');
  const i = b.input && typeof b.input === 'object' ? b.input : {};
  const 보일이름 = 이름.replace(/^mcp__/, '');
  // 마디마다 고르고 → 가리고 → 줄인다(가린한줄 주석). 줄 전체를 마지막에 한 번 더 가리지 않는다(이미 가린 [지움]을 다시 가리면 [지움]]이 된다).
  const 줄임 = (글, n) => 가린한줄(글, n);
  const 경로 = (p) => 가린한줄(상대경로(p, cwd));
  let 줄 = 보일이름;
  let 무게 = 0;
  const 파일 = i.file_path || i.notebook_path;
  if (typeof 파일 === 'string' && 파일) {
    줄 = `${보일이름} ${경로(파일)}`;
    무게 = 고침도구.has(이름) ? 2 : 0;
  } else if (typeof i.command === 'string') {
    const 풀이 = 명령풀이(i.command);
    줄 = `${보일이름} ${풀이.머리}`;
    무게 = 풀이.읽기만 ? 0 : 1;
  } else if (이름 === 'Grep') {
    줄 = `Grep "${줄임(i.pattern, 60)}"${i.path ? ` ${경로(i.path)}` : ''}${i.glob ? ` (${가린한줄(i.glob)})` : ''}`;
  } else if (이름 === 'Glob') {
    줄 = `Glob ${줄임(i.pattern, 80)}${i.path ? ` ${경로(i.path)}` : ''}`;
  } else if (이름 === 'Skill') {
    줄 = `Skill ${가린한줄(i.skill || '')}${i.args ? ` ${줄임(i.args, 100)}` : ''}`;
    무게 = 1;
  } else if (이름 === 'Agent' || 이름 === 'Task') {
    줄 = `${이름} ${i.subagent_type ? `${가린한줄(i.subagent_type)}: ` : ''}${줄임(i.description || '', 80)}`;
    무게 = 1;
  } else if (이름 === 'WebSearch') {
    줄 = `WebSearch ${줄임(i.query, 80)}`;
  } else if (이름 === 'WebFetch') {
    줄 = `WebFetch ${줄임(i.url, 100)}`;
  } else {
    for (const k of ['title', 'name', 'skill', 'url', 'query', 'path', 'slug', 'session_id', 'task_id', 'id', 'description', 'message', 'text', 'prompt']) {
      if (typeof i[k] === 'string' && i[k].trim()) { 줄 = `${보일이름} ${줄임(i[k], 80)}`; break; }
    }
    if (/^mcp__/.test(이름) && /(?:publish|send|start|create|update|write|delete|archive|edit)/i.test(이름)) 무게 = 1;
  }
  return { 줄, 무게 };
}

function 편폴더들(글) {
  const out = [];
  if (!글) return out;
  편폴더꼴.lastIndex = 0;
  let m;
  while ((m = 편폴더꼴.exec(글))) {
    const 이름 = m[1].replace(/[.,:;!?)]+$/, '');
    if (!/\d{8}/.test(이름) || /\.[A-Za-z0-9]{1,5}$/.test(이름)) continue;
    out.push(`docs/마케팅/${이름}`);
  }
  return out;
}

function 블록글(내용) {
  if (!Array.isArray(내용)) return [];
  return 내용.filter((b) => b && b.type === 'text' && String(b.text || '').trim()).map((b) => String(b.text));
}

/**
 * 꼴 모름 줄 하나를 발췌에 싣는 꼴로 만들고, 원문 전체가 실리는지 가른다. 대기(요약훑기)와 뽑기(세션훑기)가 함께 쓰는 하나뿐인 판정이라
 * 대기가 「발췌에 다 싣지 못하는 세션」으로 세는 세션과 마침이 건너뛰는 세션이 같다(12-03 GPT 다섯째 검수 후속).
 * 머리: 앞 8KB를 글로 읽어 앞 2천 자를 토큰 경계(빈칸 · " , : { } [ ])에서 끊고, 한 줄로 고르고, 비밀값을 가린 뒤 300자로 줄인다
 *   (고르고 → 가리고 → 줄인다. 앞 2천 자를 토큰 가운데에서 끊으면 가리는 식이 알아볼 머리가 잘린 키 조각이 남을 수 있다).
 * 머리만(원문 전체가 머리에 들지 못함)의 기준: 원래 줄이 받은 줄보다 길거나(64MB를 넘어 앞 1KB만 받은 줄은 언제나 머리만),
 *   앞 8KB나 2천 자에서 끊었거나, 한 줄로 고르고 가린 글이 300자를 넘어 줄였으면 참이다. 머리를 만드는 과정에서 실제로 잘린 것이
 *   있는지와 꼭 같다(빈칸을 한 칸으로 고른 것과 비밀값을 가린 것은 잘린 것으로 치지 않는다).
 * 옵션.머리: false면 머리만이 이미 정해진 줄은 가리기를 건너뛰고 { 머리만, 바이트 }만 준다(대기는 머리 글이 필요 없다).
 * 돌려줌: { 머리, 바이트(원래 줄 바이트 수), 머리만 }.
 */
function 모름줄싣기(줄, 원길이, { 머리 = true } = {}) {
  const 바이트 = Number.isInteger(원길이) && 원길이 > 줄.length ? 원길이 : 줄.length;
  const s = 줄.toString('utf8', 0, Math.min(줄.length, 8192));
  let 앞 = s.slice(0, 2000);
  let 머리만 = 바이트 > 줄.length || 줄.length > 8192 || s.length > 2000;
  if (s.length > 2000) {
    let k = 앞.length;
    while (k > 0 && !/[\s",:{}[\]]/.test(앞[k - 1])) k -= 1;
    앞 = 앞.slice(0, k);
  }
  if (머리만 && !머리) return { 바이트, 머리만 };
  const 가린 = 비밀만지우기(한줄정리(앞));
  if (가린.length > 꼴모름머리글자) 머리만 = true;
  return { 머리: 길이줄이기(가린, 꼴모름머리글자), 바이트, 머리만 };
}

function sha256글(s) {
  return crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
}

/**
 * 말씀 열쇠(파일 머리 「말씀 열쇠」): sha256("<세션 id>|<몸>")의 16진 앞 12자.
 * o는 그 기록 줄을 푼 것(대기열 첨부면 첨부 줄 그대로, 풀지 못했으면 null)이고, 줄시작은 기록 파일 처음부터 그 줄이 시작하는 바이트 자리다.
 * 몸: 맨 위 uuid가 있으면 "<uuid>|<맨 위 timestamp 원문>"(GA2 그대로), 없으면 "@<줄시작>|<맨 위 timestamp 원문>"(GA4).
 *   timestamp가 없으면 빈 글이다. 발췌의 토막(사람 말)과 「꼴 모름 줄」(GA8)이 같은 함수를 쓴다.
 */
function 말씀열쇠(세션, o, 줄시작) {
  const 칸 = (v) => (v === undefined || v === null ? '' : String(v));
  const uuid = 칸(o && o.uuid);
  const 시각 = 칸(o && o.timestamp);
  const 몸 = uuid ? `${uuid}|${시각}` : `@${줄시작}|${시각}`;
  return sha256글(`${세션}|${몸}`).slice(0, 12);
}

/** 사람말이 보는 origin 칸(대기열 첨부는 attachment.origin, 사용자 줄은 맨 위 origin). */
function 말의원(o) {
  if (o && o.type === 'attachment') return o.attachment && typeof o.attachment === 'object' ? o.attachment.origin : undefined;
  return o ? o.origin : undefined;
}

// 발췌에 그대로 보여도 되는 이름 글: 흔한 이름 글자(영문자, 숫자, _ . : -)로만 된 40자 안쪽 글이고 비밀값 거르개가 건드리지 않는 글(GA5).
const 이름글꼴 = /^[A-Za-z0-9_.:-]{1,40}$/;
function 이름글(v) {
  return typeof v === 'string' && 이름글꼴.test(v) && 비밀만지우기(v) === v;
}

/** 값의 종류(와 길이)만. 값은 싣지 않는다. */
function 값꼴(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return `배열(길이 ${v.length})`;
  if (typeof v === 'string') return `글(길이 ${v.length})`;
  if (typeof v === 'object') return '객체';
  if (typeof v === 'number') return '숫자';
  if (typeof v === 'boolean') return '참거짓';
  return typeof v;
}

/** origin 칸 하나의 꼴(값 없이). kind는 이름글일 때만 그 글을 보이고, kind 밖의 칸은 이름글인 칸 이름만 세 개까지 보인다. */
function 원하나글(원) {
  if (원 === undefined) return 'origin 칸 없음';
  if (!원 || typeof 원 !== 'object' || Array.isArray(원)) return `origin 칸이 ${값꼴(원)}`;
  const { kind } = 원;
  let 글;
  if (kind === undefined) 글 = 'kind 없음';
  else if (이름글(kind)) 글 = `kind ${kind}`;
  else 글 = `kind가 ${typeof kind === 'string' ? `이름 꼴이 아닌 글(길이 ${kind.length})` : 값꼴(kind)}`;
  const 다른 = Object.keys(원).filter((k) => k !== 'kind');
  if (!다른.length) return 글;
  const 보일 = 다른.filter(이름글).slice(0, 3);
  const 나머지 = 다른.length - 보일.length;
  return `${글}, 모르는 칸 있음(${[...보일, ...(나머지 ? [`${보일.length ? '그 밖에 ' : ''}${나머지}개`] : [])].join(', ')})`;
}

/**
 * origin 꼴을 몰라(줄판정의 모름) kind 검사를 건너뛰고 사람 말이 된 줄의 origin을 한 줄로 적는다. kind가 무엇이든 늘 단다(GA7).
 * 값은 싣지 않는다. 직렬화와 가리기에 기대지 않고 이름글 규칙과 종류 · 길이만 쓴다(GA5).
 * 사용자 줄은 맨 위 origin을, 대기열 첨부는 attachment.origin과 맨 위 origin 가운데 알던 꼴이 아닌 것을 적는다(원꼴판정이 둘 다 본다).
 */
function 원꼴글(o) {
  const 칸들 = o && o.type === 'attachment' ? [['', 말의원(o)], ['맨 위 ', o.origin]] : [['', o ? o.origin : undefined]];
  const 글들 = 칸들.filter(([, v]) => !알던원꼴(v)).map(([머리, v]) => `${머리}${원하나글(v)}`);
  return 글들.length ? 글들.join(', ') : 원하나글(말의원(o));
}

/**
 * 기록 하나의 [시작, 크기)에서 사람 말 토막과 꼴 모름 줄을 모은다. 옵션: 이후ms(이보다 오래된 사람 말 · 꼴 모름 줄은 옛말 · 옛모름으로 세고
 * 싣지 않음), 조각바이트, 세션(말씀 열쇠의 세션 id, 없으면 기록 파일 이름).
 * 줄은 대기(요약훑기)와 같은 판정(줄판정 · 사람말 · 겹침거르개(o, 말) · 모름시각 · 모름줄싣기)으로 가른다.
 * 꼴 모름 줄은 모름수만큼 세고 앞 20줄(꼴모름줄최대)만 모름줄에 시각, 말씀 열쇠, 원문 크기, 머리, 머리만 실렸는지와 함께 담는다.
 *   나머지(넘친수)와 머리만 실린 줄(머리만수)이 싣지 못한 줄이다(넘침까닭).
 * 토막마다 말씀 열쇠(열쇠)를 단다. 열쇠는 그 줄과 줄시작(기록 파일 처음부터의 바이트 자리)으로 만든다(말씀열쇠).
 * origin 꼴을 몰라 kind 검사를 건너뛰고 사람 말이 된 토막에는 kind가 무엇이든 그 origin의 꼴을 값 없이 적은 원꼴을 단다(원꼴글).
 */
function 세션훑기(경로, 시작, 옵션 = {}) {
  const 이후ms = Number.isFinite(옵션.이후ms) ? 옵션.이후ms : -Infinity;
  const 조각바이트 = 옵션.조각바이트 || 기본조각바이트;
  const 세션id = 옵션.세션 || path.basename(경로).replace(/\.jsonl$/i, '');
  const fd = fs.openSync(경로, 'r');
  try {
    const 크기 = fs.fstatSync(fd).size;
    let 직전글 = '';
    let cwd = '';
    // 첫 토막의 직전 AI 글은 이미 읽은 쪽에 있으니 시작 앞 창을 거꾸로 넓혀 가며 찾는다.
    if (시작 > 0) {
      for (const 창 of 뒤돌아보기) {
        const 창시작 = Math.max(0, 시작 - 창);
        줄훑기(fd, 창시작, 시작, (갈래, 줄) => {
          if (갈래 !== '답' && 갈래 !== '끝답' && 갈래 !== '모름') return;
          const 판 = 줄판정(갈래, 줄);
          if (판.종류 !== '답') return;
          const o = 판.o || 줄풀기(줄);
          if (!o || o.type !== 'assistant') return;
          if (o.cwd) cwd = String(o.cwd);
          const 글들 = 블록글(o.message && o.message.content);
          if (글들.length) 직전글 = 글들[글들.length - 1];
        }, { 줄중간: 창시작 > 0, 조각바이트 });
        if (직전글 || 창시작 === 0) break;
      }
    }

    const 토막들 = [];
    let 지금토막 = null;
    let 옛말 = 0;
    let 처음 = null;
    let 끝 = null;
    const 고친 = new Map();
    const 편 = new Map();
    const 관문 = new Map();
    let 도구수 = 0;
    const 점 = [0, 0, 0, 0, 0];
    const 시각넣기 = (t) => {
      if (!Number.isFinite(t)) return;
      if (처음 == null || t < 처음) 처음 = t;
      if (끝 == null || t > 끝) 끝 = t;
    };
    const 편넣기 = (글) => { for (const p of 편폴더들(글)) 편.set(p, (편.get(p) || 0) + 1); };

    // 꼴 모름 줄: 알아보지 못한 줄과, origin 꼴을 모르는 사용자 줄 가운데 사람 말로 세지 않은 것. 앞 20줄의 가린 머리를 발췌에 싣는다.
    const 모름줄 = [];
    let 모름수 = 0;
    let 옛모름 = 0;
    // 원길이: 원래 줄의 바이트 수(64MB를 넘어 앞 1KB만 받은 줄은 줄훑기가 따로 준다). 원문 크기와 머리만 실렸는지를 함께 싣는다.
    // 머리만은 대기(요약훑기)와 같은 판정(모름줄싣기), 시각도 대기와 같은 함수(모름시각)다. 줄마다 말씀 열쇠를 함께 담는다(GA8).
    const 모름넣기 = (줄, o, 줄시작, 원길이) => {
      const t = 모름시각(o, 줄);
      if (Number.isFinite(t) && t < 이후ms) { 옛모름 += 1; return; }
      모름수 += 1;
      if (모름줄.length < 꼴모름줄최대) 모름줄.push({ t, 열쇠: 말씀열쇠(세션id, o, 줄시작), ...모름줄싣기(줄, 원길이) });
    };
    const 겹침 = 겹침거르개();
    const 지문 = {};
    const 끝바이트 = 줄훑기(fd, 시작, 크기, (갈래, 줄, 줄시작, 원길이) => {
      // 대기와 같은 판정(줄판정)으로 가른다. 대기가 사람 말로 센 줄은 여기서도 토막이 되고, 꼴 모름으로 센 줄은 발췌에 드러난다.
      const 판 = 줄판정(갈래, 줄);
      if (판.종류 === '건넘') { if (판.사용자줄) 시각넣기(줄시각(줄)); return; }
      if (판.종류 === '모름') { 모름넣기(줄, 판.o, 줄시작, 원길이); return; }
      const 사람쪽 = 판.종류 === '사람';
      const o = 사람쪽 ? 판.o : (판.o || 줄풀기(줄));
      if (!o) { if (사람쪽 && 판.모름) 모름넣기(줄, null, 줄시작); return; }
      const t = Date.parse(o.timestamp || '');
      시각넣기(t);
      if (o.cwd) cwd = String(o.cwd);
      if (사람쪽) {
        // 대기(요약훑기)와 같은 부름이다. origin 꼴을 모르는 줄은 kind 검사만 건너뛰고 글이 나오면 토막으로 싣는다.
        const 말 = 사람말(o, { 원모름: 판.모름 });
        if (!말) { if (판.모름) 모름넣기(줄, o, 줄시작); return; }
        if (겹침(o, 말)) return;
        if (Number.isFinite(t) && t < 이후ms) { 옛말 += 1; 지금토막 = null; return; }
        // origin 꼴을 몰라 kind 검사를 건너뛰고 사람 말이 된 토막에는 kind가 무엇이든 그 origin의 꼴을 적어 읽는 쪽이 판단하게 한다(GA7).
        const 원꼴 = 판.모름 ? 원꼴글(o) : '';
        지금토막 = { t, 열쇠: 말씀열쇠(세션id, o, 줄시작), 원꼴, 직전: 직전글, 말: 말.글, 그림: 말.그림, 직후: '', 한일: [], 도구수: 0 };
        토막들.push(지금토막);
        점더하기(점, 갈래점수(말.글, 2));
        편넣기(말.글);
        return;
      }
      if (o.type !== 'assistant') return;
      const 내용 = o.message && o.message.content;
      if (!Array.isArray(내용)) return;
      for (const b of 내용) {
        if (!b) continue;
        if (b.type === 'text' && String(b.text || '').trim()) {
          if (지금토막 && !지금토막.직후) 지금토막.직후 = String(b.text);
          직전글 = String(b.text);
        } else if (b.type === 'tool_use') {
          const 이름 = String(b.name || '');
          const 입력 = b.input && typeof b.input === 'object' ? b.input : {};
          let 입력글 = '';
          try { 입력글 = JSON.stringify(입력).slice(0, 20000); } catch { /* ignore */ }
          for (const w of 관문낱말) if (입력글.includes(w) || 이름.includes(w)) 관문.set(w, (관문.get(w) || 0) + 1);
          편넣기(입력글);
          if (고침도구.has(이름)) {
            const p = 입력.file_path || 입력.notebook_path;
            if (typeof p === 'string' && p) {
              const 상대 = 상대경로(p, o.cwd || cwd);
              // scratchpad · 임시 폴더의 커밋 메시지 같은 파일은 「가장 많이 고친 파일」에 넣지 않는다(「그 뒤 한 일」에는 보인다).
              if (!임시경로꼴.test(상대)) 고친.set(상대, (고친.get(상대) || 0) + 1);
              점더하기(점, 갈래점수(p, 1, 1));
            }
          }
          if (기록용도구.test(이름)) continue;
          도구수 += 1;
          if (지금토막) {
            지금토막.도구수 += 1;
            지금토막.한일.push(한일줄(b, o.cwd || cwd));
          }
        }
      }
    }, { 조각바이트, 지문 });

    // 발췌에 싣지 못한 꼴 모름 줄: 20줄을 넘어 싣지 않은 줄(넘친수)과, 실었지만 원문이 길어 머리만 실린 줄(머리만수).
    const 넘친수 = 모름수 - 모름줄.length;
    const 머리만수 = 모름줄.filter((x) => x.머리만).length;
    return {
      크기, 시작, 끝바이트, 범위sha256: 지문.sha256, 토막들, 옛말, 모름줄, 모름수, 넘친수, 머리만수, 옛모름, 처음, 끝, cwd, 고친, 편, 관문, 도구수,
      갈래: 갈래고르기(점),
    };
  } finally { fs.closeSync(fd); }
}

function KST(ms) {
  if (!Number.isFinite(ms)) return '?';
  return new Date(ms + 9 * 시MS).toISOString().slice(0, 16).replace('T', ' ');
}

function 인용(글) {
  return String(글).split(/\r?\n/).map((l) => (l ? `> ${l}` : '>')).join('\n');
}

function 끝만(글, n) {
  const s = String(글 || '').trim();
  return s.length <= n ? s : `…${s.slice(s.length - n)}`;
}

function 앞만(글, n) {
  const s = String(글 || '').trim();
  return s.length <= n ? s : `${s.slice(0, n)}…`;
}

/** 「그 뒤 한 일」: 이어진 같은 줄은 (×n)로 묶고, 25줄을 넘으면 고침 · 명령을 먼저 남긴 뒤 차례대로 보인다. */
function 한일글(토막) {
  const 묶음 = [];
  for (const x of 토막.한일) {
    const 앞 = 묶음[묶음.length - 1];
    if (앞 && 앞.줄 === x.줄) 앞.n += 1;
    else 묶음.push({ ...x, n: 1, 차례: 묶음.length });
  }
  let 남김 = 묶음;
  let 뺀 = [];
  if (묶음.length > 한일최대) {
    // 무게가 큰 갈래부터 자리를 준다. 한 갈래가 남은 자리보다 많으면 처음 절반과 끝 절반을 남겨 시작과 마무리(커밋 · 결과 확인)가 함께 보이게 한다.
    const 고른 = new Set();
    for (const 무게 of [2, 1, 0]) {
      const 남은자리 = 한일최대 - 고른.size;
      if (남은자리 <= 0) break;
      const 갈래 = 묶음.filter((x) => x.무게 === 무게);
      const 뽑힌 = 갈래.length <= 남은자리 ? 갈래 : [...갈래.slice(0, Math.ceil(남은자리 / 2)), ...갈래.slice(갈래.length - Math.floor(남은자리 / 2))];
      for (const x of 뽑힌) 고른.add(x.차례);
    }
    남김 = 묶음.filter((x) => 고른.has(x.차례));
    뺀 = 묶음.filter((x) => !고른.has(x.차례));
  }
  const 줄들 = 남김.map((x) => `- ${x.줄}${x.n > 1 ? ` (×${x.n})` : ''}`);
  if (뺀.length) {
    const 셈 = (w) => 뺀.filter((x) => x.무게 === w).reduce((n, x) => n + x.n, 0);
    const 갈래 = [['고침', 셈(2)], ['명령 · 위임', 셈(1)], ['읽기 · 찾기', 셈(0)]].filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(', ');
    줄들.push(`- … 외 ${뺀.reduce((n, x) => n + x.n, 0)}번(${갈래})`);
  }
  return 줄들.length ? 줄들.join('\n') : '(도구를 부르지 않음)';
}

/** 토막의 글(직전 · 사람 말 · 직후)을 통째로 먼저 가린 사본. 토막글은 이 사본을 받아 길이만 줄인다(GPT-B 13번). */
function 가린토막(토막) {
  return { ...토막, 직전: 비밀만지우기(토막.직전), 말: 비밀만지우기(토막.말), 직후: 비밀만지우기(토막.직후) };
}

/**
 * 2만 자를 넘는 사람 말은 앞 1만 4천 자와 끝 6천 자를 남기고 가운데를 줄인다(긴 글을 붙인 뒤 끝에 적으신 지시가 빠지지 않게).
 * 2만 자 안의 말은 그대로 준다. 자르는 자리가 이어 쓴 한 글자(서로게이트 쌍)를 가르면 그 글자를 줄이는 쪽에 넣는다.
 * 글은 가린 뒤의 것이어야 한다(토막글 주석).
 */
function 긴말줄이기(글) {
  if (글.length <= 사람말최대글자) return 글;
  let 앞 = 사람말앞글자;
  let 끝 = 글.length - 사람말끝글자;
  if (/[\uD800-\uDBFF]/.test(글[앞 - 1])) 앞 -= 1;
  if (/[\uDC00-\uDFFF]/.test(글[끝])) 끝 += 1;
  return `${글.slice(0, 앞)}\n…(가운데 ${끝 - 앞}자 줄임)…\n${글.slice(끝)}`;
}

/**
 * 토막 하나의 발췌 글. 토막은 가린토막()을 거친 것이어야 한다(먼저 줄이면 비밀값을 알아보는 앞부분이 잘려 값만 남는다).
 * 절 머리에 말씀 열쇠를 찍는다(회고의 지적 장부가 이 값에 -<차례>를 붙여 쓴다). origin 꼴을 몰라 kind 검사를 건너뛰고 실린 말(원꼴)은
 * 「사람 말」 줄에 그 origin의 꼴(값 없이, 원꼴글)과, 사람이 치신 말인지 도구가 가르지 못했다는 것을 적는다.
 */
function 토막글(토막, 번호, 전체, AI길이) {
  const 말 = 긴말줄이기(토막.말);
  const 그림 = 토막.그림 ? ` (그림 ${토막.그림}장)` : '';
  const 원꼴 = 토막.원꼴 ? ` (origin 꼴을 모르는 줄, ${토막.원꼴}. 사람이 치신 말인지 도구가 가르지 못했으니 읽고 판단한다)` : '';
  return [
    `## ${번호}/${전체} · ${KST(토막.t)} · 말씀 열쇠 ${토막.열쇠}`,
    '',
    `**직전 AI 글** (끝 ${AI길이}자)`,
    토막.직전 ? 인용(끝만(토막.직전, AI길이)) : '(없음)',
    '',
    `**사람 말**${그림}${원꼴}`,
    인용(말 || '(글 없이 그림만)'),
    '',
    `**직후 AI 글** (앞 ${AI길이}자)`,
    토막.직후 ? 인용(앞만(토막.직후, AI길이)) : '(없음)',
    '',
    `**그 뒤 한 일** (도구 ${토막.도구수}번)`,
    한일글(토막),
    '',
  ].join('\n');
}

function 머리글(세션, 경로, r, 부분) {
  const 제목 = `# 회고 발췌 · 세션 ${세션}${부분 ? ` (이어짐 ${부분})` : ''}`;
  if (부분) return [제목, '', `- 기록: ${경로}`, '', '---', '', ''].join('\n');
  const 고친 = [...r.고친.entries()].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0])).slice(0, 10);
  const 편 = [...r.편.entries()].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0])).slice(0, 10);
  const 관문 = 관문낱말.filter((w) => r.관문.get(w)).map((w) => `${w} ${r.관문.get(w)}번`);
  return [
    제목,
    '',
    `- 기록: ${경로}`,
    `- 작업 폴더: ${r.cwd || '(모름)'}`,
    `- 읽은 범위: ${r.시작}~${r.끝바이트} 바이트 (기록 전체 ${r.크기})`,
    `- 시각(KST): ${KST(r.처음)} ~ ${KST(r.끝)}`,
    `- 사람 말: ${r.토막들.length}개${r.옛말 ? ` (일수보다 오래돼 건너뛴 말 ${r.옛말}개)` : ''} · 도구 호출 ${r.도구수}번`,
    `- 갈래 어림: ${r.갈래}`,
    `- 가장 많이 고친 파일: ${고친.length ? '' : '없음'}`,
    ...고친.map(([p, n]) => `  - ${비밀만지우기(p)} (${n}번)`),
    `- 보인 편 폴더: ${편.length ? 편.map(([p, n]) => `${p} (${n})`).join(' · ') : '없음'}`,
    `- 검수 관문 흔적(그 낱말이 든 도구 호출 수): ${관문.length ? 관문.join(' · ') : '없음'}`,
    ...꼴모름글(r),
    '',
    '---',
    '',
    '',
  ].join('\n');
}

/** 싣지 못한 꼴 모름 줄의 갈래 글: 20줄을 넘어 싣지 않은 줄과 원문이 길어 머리만 실은 줄(0인 갈래는 뺀다). 대기 출력도 쓴다. */
function 못실은갈래글(넘친, 머리만) {
  return [
    넘친 ? `${꼴모름줄최대}줄을 넘어 싣지 않은 줄 ${넘친}개` : '',
    머리만 ? `원문이 길어 머리만 실은 줄 ${머리만}개` : '',
  ].filter(Boolean).join(', ');
}

/**
 * 꼴 모름 줄을 발췌에 다 싣지 못한 세션의 까닭. 발췌 머리와 마침의 건너뜀(미리 보기와 실행)이 같은 말을 쓴다(GA6, 12-03 후속).
 * 넘친: 20줄을 넘어 싣지 않은 줄 수, 머리만: 실었지만 원문이 머리 한도를 넘어 머리만 실린 줄 수.
 */
function 넘침까닭(전체, 넘친, 머리만) {
  return `꼴 모름 줄 ${전체}개 가운데 ${넘친 + 머리만}개를 다 싣지 못했다(${못실은갈래글(넘친, 머리만)}). 도구가 이 줄 꼴을 알아보게 고친 뒤 다시 뽑는다`;
}

/**
 * 발췌 머리에 싣는 꼴 모름 줄(세션훑기의 모름줄). 없으면 빈 배열이라 발췌가 전과 같다.
 * 줄마다 시각, 말씀 열쇠(GA8, 그 줄에서 확인한 지적을 장부에 적을 때 쓴다), 원문 크기, 머리만 실렸는지, 가린 원문 머리(모름줄싣기)를 싣는다.
 * 20줄을 넘거나 머리만 실린 줄이 있으면 넘침까닭을 적는다. 실리지 않은 줄이나 머리 뒤에 사람 말이 있을 수 있으니 마침도 이 세션을
 * 넘기지 않는다(옮김판정). 읽은 사람이 넘겨도 조용히 사라지는 줄이 없게 한다.
 */
function 꼴모름글(r) {
  if (!r.모름수) return [];
  const 넘친 = r.모름수 - r.모름줄.length;
  const 머리만 = r.모름줄.filter((x) => x.머리만).length;
  const 줄들 = r.모름줄.map((x) => `  - ${KST(x.t)}, 말씀 열쇠 ${x.열쇠} (원문 ${Number(x.바이트).toLocaleString('en-US')}바이트, ${x.머리만 ? '머리만 실림' : '다 실림'}) · ${x.머리}`);
  if (넘친) 줄들.push(`  - …외 ${넘친}줄`);
  return [
    `- 꼴 모름 줄 ${r.모름수}개. 도구가 사람 말인지 가르지 못한 줄이니 아래 원문 머리를 직접 본다${r.옛모름 ? ` (일수보다 오래돼 뺀 줄 ${r.옛모름}개)` : ''}. 유호님 말씀이면 그 줄의 말씀 열쇠에 차례를 붙여 장부에 적는다`,
    ...(넘친 || 머리만 ? [`  ${넘침까닭(r.모름수, 넘친, 머리만)}. 이 세션은 마침에 넘겨도 넘어가지 않고 대기에 남는다`] : []),
    `  원문 머리(줄마다 원문 크기와 다 실렸는지, 앞 ${꼴모름머리글자}자까지, 비밀값 가림):`,
    ...줄들,
  ];
}

/** 발췌 파일들 [{ 이름, 글 }]. 80KB를 넘으면 AI 글을 줄이고, 그래도 넘으면 <앞8>-2.md로 나눈다. */
function 발췌짓기(세션, 경로, r, 앞이름) {
  const 전체 = r.토막들.length;
  const 토막들 = r.토막들.map(가린토막);
  for (const AI길이 of AI글길이) {
    const 글 = 머리글(세션, 경로, r) + 토막들.map((x, i) => 토막글(x, i + 1, 전체, AI길이)).join('\n');
    if (Buffer.byteLength(글) <= 발췌최대바이트) return [{ 이름: `${앞이름}.md`, 글 }];
  }
  const AI길이 = AI글길이[AI글길이.length - 1];
  const 부분들 = [];
  let 지금 = [];
  let 크기 = Buffer.byteLength(머리글(세션, 경로, r));
  토막들.forEach((x, i) => {
    const 글 = `${토막글(x, i + 1, 전체, AI길이)}\n`;
    const n = Buffer.byteLength(글);
    if (지금.length && 크기 + n > 발췌최대바이트) {
      부분들.push(지금);
      지금 = [];
      크기 = Buffer.byteLength(머리글(세션, 경로, r, '9/9'));
    }
    지금.push(글);
    크기 += n;
  });
  if (지금.length) 부분들.push(지금);
  return 부분들.map((글들, k) => ({
    이름: k === 0 ? `${앞이름}.md` : `${앞이름}-${k + 1}.md`,
    글: (k === 0 ? 머리글(세션, 경로, r) : 머리글(세션, 경로, r, `${k + 1}/${부분들.length}`)) + 글들.join(''),
  }));
}

/**
 * p를 정션 · 연결까지 푼 실제 경로로 준다. 아직 없는 폴더는 있는 가장 깊은 부모까지 풀고 남은 마디를 붙인다.
 * 바깥 폴더의 정션이 git 작업 폴더 안을 가리키면 적힌 경로만 봐서는 모른다(GPT-B 4번).
 */
function 실제경로(p) {
  const 절대 = path.resolve(p);
  const 남은 = [];
  for (let d = 절대; ;) {
    try {
      return path.join(fs.realpathSync.native(d), ...남은);
    } catch (e) {
      if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw e;
      const 위 = path.dirname(d);
      if (위 === d) return 절대;
      남은.unshift(path.basename(d));
      d = 위;
    }
  }
}

function 안인가(뿌리, 경로) {
  const rel = path.relative(뿌리, 경로);
  return !rel || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * p가 이 저장소나 어떤 git 작업 폴더 안이면 그 폴더, 아니면 ''. 적힌 경로 그대로와 정션 · 연결을 푼 실제 경로를 둘 다 본다.
 *   바깥 폴더의 정션이 저장소 안을 가리키면 실제 경로로만 보이고(GPT-B 4번), 저장소 안의 정션이 바깥을 가리키면
 *   적힌 경로로만 보인다(git은 그 정션 아래 파일을 미추적 파일로 센다, GPT-B 둘째 검수 3번).
 */
function git안인가(p) {
  for (const d0 of new Set([path.resolve(p), 실제경로(p)])) {
    for (const 뿌리 of new Set([저장소, 공용작업본(저장소)])) {
      if (안인가(path.resolve(뿌리), d0) || 안인가(실제경로(뿌리), d0)) return 뿌리;
    }
    for (let d = d0; ;) {
      if (fs.existsSync(path.join(d, '.git'))) return d;
      const 위 = path.dirname(d);
      if (위 === d) break;
      d = 위;
    }
  }
  return '';
}

/** 세션 인자(id 앞 8자 이상 또는 기록 경로) → 기록 목록. */
function 세션찾기(파일들, 인자들) {
  const 결과 = [];
  for (const 인자 of 인자들) {
    const a = String(인자 || '').trim();
    if (/\.jsonl$/i.test(a) && fs.existsSync(a)) {
      const 경로 = path.resolve(a);
      const st = fs.statSync(경로);
      결과.push({ 경로, 세션: path.basename(경로, '.jsonl'), 폴더: path.basename(path.dirname(경로)), 크기: st.size, mtimeMs: st.mtimeMs });
      continue;
    }
    const 앞 = a.toLowerCase();
    if (앞.length < 8) throw Error(`세션 ${a}: id 앞 8자 이상을 준다`);
    const 맞음 = 파일들.filter((f) => f.세션.toLowerCase().startsWith(앞));
    if (!맞음.length) throw Error(`세션 ${a}을(를) 기록에서 찾지 못했다`);
    if (new Set(맞음.map((f) => f.세션)).size > 1) throw Error(`세션 ${a}이(가) 여러 세션에 맞는다: ${[...new Set(맞음.map((f) => f.세션))].join(', ')}`);
    결과.push(...맞음);
  }
  const 본 = new Set();
  return 결과.filter((f) => (본.has(f.경로) ? false : (본.add(f.경로), true)));
}

function 출력거절글(적은, 실제, 안) {
  return `-o ${적은}${실제 !== path.resolve(적은) ? `(실제 경로 ${실제})` : ''}은(는) git 작업 폴더 ${안} 안이다. 사람 말이 공개 저장소에 커밋되지 않게 저장소 밖 폴더를 준다(예: %LOCALAPPDATA%\\synk\\회고\\근거\\<날짜>)`;
}

/** 날짜와 시각 도장 YYYYMMDD-HHmmss(이 PC의 시간대). */
function 시각도장(ms) {
  const d = new Date(ms);
  const 두 = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${두(d.getMonth() + 1)}${두(d.getDate())}-${두(d.getHours())}${두(d.getMinutes())}${두(d.getSeconds())}`;
}

/** 이미 있는 파일을 덮지 않고 쓴다. 있으면 EEXIST를 던진다. */
function 새로쓰기(경로, 글) {
  fs.writeFileSync(경로, 글, { encoding: 'utf8', flag: 'wx' });
}

/**
 * 한 세션의 발췌 파일들을 덮지 않고 쓴다. 이름은 <앞이름>.md(, <앞이름>-2.md …)이고, 그 이름이 하나라도 이미 있으면
 * <앞이름>_2, <앞이름>_3 … 가운데 빈 이름을 쓴다. 첫 파일을 배타로 만들어 이름을 잡는다(같은 폴더에 뽑기가 겹쳐도 덮지 않는다).
 */
function 발췌쓰기(출력, 앞이름, 파일들) {
  for (let k = 1; k < 1000; k += 1) {
    const 머리 = k === 1 ? 앞이름 : `${앞이름}_${k}`;
    const 이름들 = 파일들.map((x) => `${머리}${x.이름.slice(앞이름.length)}`);
    if (이름들.some((n) => fs.existsSync(path.join(출력, n)))) continue;
    try { 새로쓰기(path.join(출력, 이름들[0]), 파일들[0].글); } catch (e) { if (e.code === 'EEXIST') continue; throw e; }
    for (let j = 1; j < 파일들.length; j += 1) 새로쓰기(path.join(출력, 이름들[j]), 파일들[j].글);
    return 파일들.map((x, j) => ({ 이름: 이름들[j], 바이트: Buffer.byteLength(x.글) }));
  }
  throw Error(`${출력}에 ${앞이름} 발췌 이름이 너무 많다`);
}

/**
 * 뽑기. 옵션: 출력(-o), 다음(N) 또는 세션들, 조용, 일수, 일수지정, 현재ms, 기록뿌리, 폴더규칙, 진행경로, 조각바이트.
 * 진행 기록은 읽기만 한다.
 */
function 뽑기(옵션 = {}) {
  const 시작시각 = Date.now();
  if (!옵션.출력) throw Error('-o <저장소 밖 폴더>가 필요하다');
  // 적힌 경로와 정션 · 연결을 푼 실제 경로를 둘 다 보고(git안인가), 쓰는 것은 실제 경로에 쓴다.
  const 출력 = 실제경로(옵션.출력);
  const 안 = git안인가(옵션.출력);
  if (안) throw Error(출력거절글(옵션.출력, 출력, 안));
  const 지금 = typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now();
  const 일수 = 숫자옵션(옵션.일수, 기본일수);
  const 진행p = 옵션.진행경로 || 진행경로기본();
  const 진행 = 진행읽기(진행p);
  let 고른;
  let 이후ms;
  if (Number.isInteger(옵션.다음) && 옵션.다음 > 0) {
    const r = 대기(옵션);
    // 꼴 모름 줄만 있는 세션도 고른다(무인으로 넘기지 않으니 누군가 읽고 마침을 해야 대기에서 빠진다).
    고른 = r.세션.filter((x) => x.사람말수 > 0 || x.꼴모름수 > 0).slice(0, 옵션.다음).map((x) => ({ 경로: x.기록, 세션: x.세션 }));
    이후ms = 지금 - 일수 * 일MS;
  } else if (Array.isArray(옵션.세션들) && 옵션.세션들.length) {
    고른 = 세션찾기(기록목록(옵션.기록뿌리 || 기록뿌리기본(), 옵션.폴더규칙 || 기본폴더규칙()), 옵션.세션들);
    이후ms = 옵션.일수지정 ? 지금 - 일수 * 일MS : -Infinity;
  } else {
    throw Error('--다음 N이나 세션 id를 준다');
  }

  fs.mkdirSync(출력, { recursive: true });
  // 만드는 사이 경로가 바뀌었을 수 있어(끊긴 연결 등) 만든 뒤에 한 번 더 본다.
  const 만든뒤 = 실제경로(출력);
  const 뒤안 = git안인가(만든뒤) || git안인가(옵션.출력);
  if (뒤안) throw Error(출력거절글(옵션.출력, 만든뒤, 뒤안));
  const 쓴이름 = new Set();
  const 목록 = [];
  const 빈것 = [];
  for (const f of 고른) {
    let fd;
    let 시작;
    try {
      fd = fs.openSync(f.경로, 'r');
      시작 = 시작자리(fd, fs.fstatSync(fd).size, 진행.파일[f.경로]).시작;
    } finally { if (fd !== undefined) fs.closeSync(fd); }
    const mtimeMs = fs.statSync(f.경로).mtimeMs;
    const r = 세션훑기(f.경로, 시작, { 이후ms, 조각바이트: 옵션.조각바이트, 세션: f.세션 });
    const 항목 = {
      세션: f.세션, 기록: f.경로, 시작바이트: 시작, 끝바이트: r.끝바이트, 범위sha256: r.범위sha256,
      크기: r.크기, mtimeMs, 사람말수: r.토막들.length, 옛말수: r.옛말,
      // 꼴 모름 줄 수와 발췌에 다 싣지 못한 수(20줄을 넘은 줄 + 머리만 실린 줄), 그 가운데 머리만 실린 수.
      // 못 실은 줄이 있으면 마침이 이 항목을 넘기지 않는다(옮김판정, GA6 · 12-03 후속).
      꼴모름줄수: r.모름수, 꼴모름못실은줄수: r.넘친수 + r.머리만수, 꼴모름머리만줄수: r.머리만수, 갈래: r.갈래, 발췌: [],
    };
    if (!r.토막들.length && !r.모름수) { 빈것.push(항목); 목록.push(항목); continue; }
    let 앞이름 = f.세션.slice(0, 8);
    for (let n = 13; 쓴이름.has(앞이름) && n <= f.세션.length; n += 5) 앞이름 = f.세션.slice(0, n);
    if (쓴이름.has(앞이름)) 앞이름 = `${f.세션}-${목록.length}`;
    쓴이름.add(앞이름);
    항목.발췌 = 발췌쓰기(만든뒤, 앞이름, 발췌짓기(f.세션, f.경로, r, 앞이름));
    목록.push(항목);
  }
  // 목록 이름은 뽑기마다 다르게 하고 이미 있는 파일은 덮지 않는다(같은 날짜 폴더에 두 번 뽑아도 앞 목록이 남게, GPT-B 11번).
  const 목록글 = `${JSON.stringify({
    판: 목록판,
    설명: '회고뽑기 뽑기의 목록. 읽은 뒤 node tools/회고뽑기.js 마침 --목록 <이 파일> [--세션 <읽은 세션…>] --실행으로 발췌 끝까지 진행 기록에 적는다.',
    만든시각: new Date(지금).toISOString(),
    출력: 만든뒤,
    세션: 목록,
  }, null, 2)}\n`;
  const 도장 = `목록-${시각도장(지금)}-${process.pid}`;
  let 목록경로 = '';
  for (let k = 1; !목록경로; k += 1) {
    const p = path.join(만든뒤, `${도장}${k > 1 ? `-${k}` : ''}.json`);
    try { 새로쓰기(p, 목록글); 목록경로 = p; } catch (e) { if (e.code !== 'EEXIST' || k >= 1000) throw e; }
  }
  return { 출력: 만든뒤, 목록경로, 세션: 목록, 빈것: 빈것.length, ms: Date.now() - 시작시각 };
}

// ── 마침 ────────────────────────────────────────────────────────────────

/**
 * 목록 파일을 읽는다. 옛 꼴인지는 목록의 판으로만 가른다. 판 4가 아니면 던진다(판 1은 범위 지문이, 판 2는 싣지 못한 꼴 모름 줄 수가,
 * 판 3은 머리만 실린 꼴 모름 줄 수가 없어 그런 세션까지 넘길 수 있다).
 * 항목 하나하나의 꼴(지문 · 바이트 · 줄 수)은 여기서 보지 않는다. 옮김판정이 항목마다 보고 틀린 항목만 건너뛴다(GB3).
 */
function 목록읽기(경로) {
  const 목록 = JSON.parse(fs.readFileSync(경로, 'utf8').replace(/^\uFEFF/, ''));
  if (!목록 || !Array.isArray(목록.세션)) throw Error(`${경로}: 세션 배열이 없다`);
  if (목록.판 !== 목록판) {
    throw Error(`${경로}: 판 ${목록.판 ?? '없음'}의 옛 꼴 목록이라 받지 않는다. 판 ${목록판}부터 세션마다 발췌 범위의 지문과, 발췌에 다 싣지 못한 꼴 모름 줄 수(머리만 실린 줄 포함)를 적는데, 옛 목록에는 이 표시가 없어 줄을 다 싣지 못한 세션까지 넘길 수 있다. 뽑기를 다시 해서 새 목록으로 마침을 준다`);
  }
  return 목록;
}

const 지문꼴까닭 = '발췌 범위 지문(범위sha256)이 64자리 소문자 16진수가 아님(대조할 수 없어 적지 않는다. 다시 뽑는다)';

/** 기록을 연 뒤 읽다 난 오류의 건너뜀 까닭. */
function 읽기오류까닭(e) {
  return `기록을 읽지 못함(${(e && (e.code || e.message)) || '알 수 없는 오류'})`;
}

/** 연 기록을 닫는다. 닫다 난 오류는 이미 읽은 결과를 바꾸지 않으므로 다른 기록 처리를 막지 않는다. */
function 닫기(fd) {
  try { fs.closeSync(fd); } catch { /* 이미 닫힘 등 */ }
}

/**
 * 마침이 넘길 항목 하나(목록 항목이나 무인 세션)를 지금 기록과 진행 기록에 대 보고, 읽은 자리를 옮겨도 되는지와 그 까닭을 준다.
 * 미리 보기, --실행의 잠금 밖 한 번째 보기, 잠금 안의 적기 직전 보기가 모두 이 함수를 같은 차례로 쓴다(그래서 같은 항목을 같은 까닭으로 건너뛴다).
 * 대상: { 세션, 기록, 시작, 후, 지문, mtimeMs, 무인, 모름수, 못실은, 머리만 }. 진행파일: 진행 기록의 파일 칸(앞서 넘긴 항목까지 반영한 것).
 *   목록 항목의 모름수 · 못실은 · 머리만은 목록의 꼴모름줄수 · 꼴모름못실은줄수 · 꼴모름머리만줄수다(못실은 = 20줄을 넘은 줄 + 머리만).
 *   무인 세션은 꼴 모름 줄이 없는 세션뿐이라 세 칸을 보지 않는다.
 *   무인 세션의 지문은 대기가 셈과 같은 읽기에서 얻은 범위sha256이다(GB2). 목록 항목과 똑같이 대조한다.
 * 지문대조: false면 범위 지문을 읽지 않는다(--실행은 같은 범위를 잠금 안에서 한 번만 읽는다).
 * 돌려줌: { 됨: true, 전, mtimeMs } 또는 { 됨: false, 까닭 }. 연 기록은 늘 닫는다.
 */
function 옮김판정(대상, 진행파일, { 지문대조 = true } = {}) {
  const { 기록, 시작, 후, 지문, 무인, 모름수, 못실은, 머리만 } = 대상;
  const 셈수 = (n) => Number.isInteger(n) && n >= 0;
  const 모양 = typeof 기록 === 'string' && Number.isInteger(시작) && Number.isInteger(후) && 시작 >= 0 && 후 >= 시작
    && (무인 || (셈수(모름수) && 셈수(못실은) && 셈수(머리만) && 머리만 <= 못실은 && 못실은 <= 모름수));
  if (!모양) return { 됨: false, 까닭: '목록 줄 모양이 다름' };
  // 꼴 모름 줄을 발췌에 다 싣지 못한 세션(20줄을 넘었거나 머리만 실린 줄이 있음)은 실리지 않은 줄이나 머리 뒤에 사람 말이 있을 수
  // 있으니 넘기지 않는다(GA6, 12-03 후속). 다시 뽑아도 같으니 도구를 고친다(그 줄이 --일수보다 오래되면 대기에서 빠진다).
  if (!무인 && 못실은 > 0) return { 됨: false, 까닭: 넘침까닭(모름수, 못실은 - 머리만, 머리만) };
  // 늘 지문을 대조한다. 지문이 꼴에 맞지 않으면(빈 글 포함) 대조할 수 없으므로 적지 않는다(GA1).
  if (typeof 지문 !== 'string' || !지문꼴.test(지문)) return { 됨: false, 까닭: 지문꼴까닭 };
  let fd;
  try { fd = fs.openSync(기록, 'r'); } catch { return { 됨: false, 까닭: '기록 없음' }; }
  try {
    const st = fs.fstatSync(fd);
    if (st.size < 후) return { 됨: false, 까닭: '기록이 줄었음' };
    if (후 > 0 && 바이트하나(fd, 후 - 1) !== 10) return { 됨: false, 까닭: '끝바이트가 줄 끝이 아님(기록이 바뀜)' };
    const 전 = 시작자리(fd, st.size, 진행파일[기록]).시작;
    if (전 >= 후) return { 됨: false, 까닭: '이미 그 자리까지 읽음' };
    if (전 < 시작) return { 됨: false, 까닭: '발췌 시작 앞에 아직 안 읽은 부분이 있음(진행 기록이 뒤로 감)' };
    // 발췌한(무인은 대기가 센) 범위의 바이트가 그대로인 세션만 넘긴다(GPT-B 12번, GB2). 같은 자리에 줄바꿈이 있어도 내용이 바뀌었으면 넘기지 않는다.
    if (지문대조 && 범위지문(fd, 시작, 후) !== 지문) {
      return { 됨: false, 까닭: 무인 ? '무인으로 센 범위의 내용이 바뀜(다음 대기가 다시 센다)' : '발췌한 범위의 내용이 바뀜(다시 뽑는다)' };
    }
    return { 됨: true, 전, mtimeMs: Number.isFinite(대상.mtimeMs) ? 대상.mtimeMs : st.mtimeMs };
  } catch (e) {
    // 연 뒤 크기 · 바이트 · 지문을 읽다 난 오류는 이 기록만 건너뛰고 나머지를 본다(GA2).
    return { 됨: false, 까닭: 읽기오류까닭(e) };
  } finally { 닫기(fd); }
}

/**
 * 세션 인자(id 앞 8자 이상 또는 기록 경로)로 목록 항목을 고른다. { 고른, 없음 }.
 * 한 인자가 기록 여럿에 맞으면 던진다. 서로 다른 세션이든, 같은 세션 id가 다른 폴더에 기록 둘로 있든 같다
 * (하나만 읽었는데 둘 다 읽은 것으로 적히지 않게, GPT-B 둘째 검수 4번). 이때는 기록 경로로 하나를 고르게 한다.
 */
function 목록에서고르기(항목들, 인자들) {
  const 고른 = new Set();
  const 없음 = [];
  const 같은경로 = (가, 나) => (process.platform === 'win32' ? path.resolve(가).toLowerCase() === path.resolve(나).toLowerCase() : path.resolve(가) === path.resolve(나));
  for (const 인자 of 인자들) {
    const a = String(인자 || '').trim();
    let 맞음;
    if (/\.jsonl$/i.test(a)) 맞음 = 항목들.filter((x) => x && typeof x.기록 === 'string' && 같은경로(x.기록, a));
    else {
      if (a.length < 8) throw Error(`세션 ${a}: id 앞 8자 이상을 준다`);
      맞음 = 항목들.filter((x) => x && typeof x.세션 === 'string' && x.세션.toLowerCase().startsWith(a.toLowerCase()));
    }
    const 기록들 = [...new Set(맞음.map((x) => x.기록))];
    if (기록들.length > 1) {
      const 세션들 = new Set(맞음.map((x) => x.세션));
      const 무엇 = 세션들.size > 1 ? `목록의 여러 세션(${[...세션들].join(', ')})` : '목록의 기록 여럿';
      throw Error(`세션 ${a}이(가) ${무엇}에 맞아 적지 않았다. 읽은 기록을 경로로 하나씩 준다: ${기록들.join(' , ')}`);
    }
    if (!맞음.length) 없음.push(a);
    for (const x of 맞음) 고른.add(x);
  }
  return { 고른: 항목들.filter((x) => 고른.has(x)), 없음 };
}

/**
 * 마침. 옵션: 목록(경로)[ + 목록세션(세션 인자들)] | 무인, 실행, (무인일 때 대기 옵션들), 진행경로, 현재ms, 잠금기다림ms.
 * 목록 없이 세션만 주는 꼴(세션들)은 거절한다. 지금 기록 끝까지 넘겨 발췌 뒤에 덧붙은 말까지 읽은 것으로 적히기 때문이다(GPT-B 2번).
 * 돌려줌: { 실행, 진행경로, 바꿈(실행이면 실제로 적은 것), 건너뜀 }.
 */
function 마침(옵션 = {}) {
  const 지금 = typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now();
  const 진행p = 옵션.진행경로 || 진행경로기본();
  const 목록세션 = Array.isArray(옵션.목록세션) ? 옵션.목록세션 : [];
  const 세션만 = Array.isArray(옵션.세션들) && 옵션.세션들.length > 0;
  if (!옵션.목록 && (목록세션.length || 세션만)) {
    throw Error('목록 없이 세션만 주는 마침은 받지 않는다. 지금 기록 끝까지 넘겨 발췌 뒤에 덧붙은 말까지 읽은 것으로 적히기 때문이다. 마침 --목록 <목록 파일> --세션 <세션…>으로 준다');
  }
  if (옵션.목록 && 세션만) throw Error('목록과 함께 고를 세션은 --세션 뒤에 준다');
  const 진행 = 진행읽기(진행p);
  let 바꿈 = [];
  const 건너뜀 = [];
  const 대상들 = [];
  if (옵션.목록) {
    const 목록 = 목록읽기(옵션.목록);
    let 항목들 = 목록.세션;
    if (목록세션.length) {
      const g = 목록에서고르기(항목들, 목록세션);
      항목들 = g.고른;
      for (const a of g.없음) 건너뜀.push({ 세션: a, 까닭: '목록에 없음' });
    }
    for (const x of 항목들) {
      대상들.push({
        세션: x && x.세션, 기록: x && x.기록, 시작: x && x.시작바이트, 후: x && x.끝바이트, 지문: x && x.범위sha256, mtimeMs: x && x.mtimeMs,
        모름수: x && x.꼴모름줄수, 못실은: x && x.꼴모름못실은줄수, 머리만: x && x.꼴모름머리만줄수,
      });
    }
  } else if (옵션.무인) {
    // 셈과 같은 읽기에서 범위 지문을 얻어(대기의 지문 옵션) 잠금 안에서 목록 길과 똑같이 대조한다(GB2).
    const r = 대기({ ...옵션, 진행경로: 진행p, 지문: true });
    for (const x of r.세션) {
      if (x.무인) 대상들.push({ 세션: x.세션, 기록: x.기록, 시작: x.시작바이트, 후: x.끝바이트, 지문: x.범위sha256, mtimeMs: x.mtimeMs, 무인: true });
      // 사람 말 0개라도 꼴 모름 줄이 있으면 넘기지 않고 까닭 갈래별 수와 함께 알린다(앱이 기록 꼴을 바꾼 날에 말씀을 통째로 잃지 않게, GB6).
      else if (x.사람말수 === 0 && x.꼴모름수 > 0) {
        const 갈래 = Object.entries(x.꼴모름갈래 || {}).map(([k, n]) => `${k} ${n}개`).join(', ');
        건너뜀.push({ 세션: x.세션, 기록: x.기록, 까닭: `꼴 모름 줄 ${x.꼴모름수}개${갈래 ? `(${갈래})` : ''}. 무인으로 넘기지 않고 대기에 남긴다` });
      }
    }
  } else {
    throw Error('--목록 <목록 파일>이나 --무인을 준다');
  }
  // 미리 보기와 --실행의 잠금 밖 보기. 앞서 넘긴 항목을 진행 사본에 반영해 가며 보므로, 같은 기록이 두 번 나오면 잠금 안과 같게 둘째를 건너뛴다.
  // --실행이면 범위 지문은 잠금 안에서 적기 직전에 한 번만 읽는다(같은 범위를 두 번 읽지 않게). 미리 보기는 여기서 읽는다.
  const 본진행 = { ...진행.파일 };
  for (const 대상 of 대상들) {
    const p = 옮김판정(대상, 본진행, { 지문대조: !옵션.실행 });
    if (!p.됨) { 건너뜀.push({ 세션: 대상.세션, 기록: 대상.기록, 까닭: p.까닭 }); continue; }
    본진행[대상.기록] = { bytes: 대상.후 };
    바꿈.push({ ...대상, 전: p.전, mtimeMs: p.mtimeMs });
  }
  if (옵션.실행 && 바꿈.length) {
    // 잠금 안에서 진행 기록을 다시 읽고, 이 마침이 넘길 세션만 합쳐 쓴다(GPT-B 8번). 그사이 다른 마침이 적은 세션은 그대로 남는다.
    const 잠금 = 잠금얻기(진행p, Number.isFinite(옵션.잠금기다림ms) ? 옵션.잠금기다림ms : 잠금기다림기본ms);
    try {
      const 새진행 = 진행읽기(진행p);
      const 마침시각 = new Date(지금).toISOString();
      const 적음 = [];
      for (const x of 바꿈) {
        // 적기 직전에 같은 판정으로 다시 본다. 잠금을 기다리는 사이 기록이 줄거나 바뀌었거나 다른 마침이 진행을 옮겼으면 적지 않는다(GPT-B 둘째 검수 1번).
        const p = 옮김판정(x, 새진행.파일);
        if (!p.됨) { 건너뜀.push({ 세션: x.세션, 기록: x.기록, 까닭: p.까닭 }); continue; }
        새진행.파일[x.기록] = { bytes: x.후, mtimeMs: x.mtimeMs, 마침시각 };
        적음.push({ ...x, 전: p.전 });
      }
      if (적음.length) {
        새진행.판 = 새진행.판 || 1;
        원자쓰기(진행p, 새진행);
      }
      바꿈 = 적음;
    } finally { 잠금풀기(잠금); }
  }
  return { 실행: Boolean(옵션.실행), 진행경로: 진행p, 바꿈, 건너뜀 };
}

// ── 명령 줄 ─────────────────────────────────────────────────────────────

function 인자풀기(argv) {
  const o = { 명령: argv[0] || '', 세션들: [] };
  for (let i = 1; i < argv.length; i += 1) {
    const a = argv[i];
    const 값 = () => {
      const v = argv[i + 1];
      if (v === undefined) throw Error(`${a} 뒤에 값이 없다`);
      i += 1;
      return v;
    };
    if (a === '--조용') o.조용 = Number(값());
    else if (a === '--일수') { o.일수 = Number(값()); o.일수지정 = true; }
    else if (a === '--다음') o.다음 = Number.parseInt(값(), 10);
    else if (a === '-o' || a === '--출력') o.출력 = 값();
    else if (a === '--목록') o.목록 = 값();
    else if (a === '--세션') {
      // 마침 --목록과 함께 쓴다. 뒤따르는 옵션 아닌 인자를 모두 세션으로 받는다.
      o.목록세션 = o.목록세션 || [];
      const 앞 = o.목록세션.length;
      while (i + 1 < argv.length && !argv[i + 1].startsWith('-')) { o.목록세션.push(argv[i + 1]); i += 1; }
      if (o.목록세션.length === 앞) throw Error('--세션 뒤에 세션 id가 없다');
    } else if (a === '--무인') o.무인 = true;
    else if (a === '--실행') o.실행 = true;
    else if (a === '--json') o.json = true;
    else if (a.startsWith('-')) throw Error(`모르는 옵션 ${a}`);
    else o.세션들.push(a);
  }
  if (o.조용 !== undefined && !(o.조용 >= 0)) throw Error('--조용은 0 이상의 시간이다');
  if (o.일수 !== undefined && !(o.일수 > 0)) throw Error('--일수는 0보다 큰 날 수다');
  if (o.다음 !== undefined && !(o.다음 > 0)) throw Error('--다음은 1 이상이다');
  if (o.목록세션 && o.명령 !== '마침') throw Error('--세션은 마침 --목록과 함께만 쓴다');
  return o;
}

function 크기글(n) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}MB`;
  return `${n > 0 ? Math.max(1, Math.round(n / 1e3)) : 0}KB`;
}

function 기다림글(iso, 지금) {
  if (!iso) return '?';
  const h = (지금 - Date.parse(iso)) / 시MS;
  return h >= 48 ? `${Math.round(h / 24)}일` : `${Math.round(h)}시간`;
}

const 사용법 = '사용: node tools/회고뽑기.js 대기 [--조용 6] [--일수 14] [--json]\n'
  + '      node tools/회고뽑기.js 뽑기 (--다음 N | <세션…>) -o <저장소 밖 폴더> [--조용 6] [--일수 14]\n'
  + '      node tools/회고뽑기.js 마침 (--목록 <목록 파일> [--세션 <세션…>] | --무인) [--실행]';

function main(argv = process.argv.slice(2)) {
  let o;
  try { o = 인자풀기(argv); } catch (e) { console.error(`[회고뽑기] ${e.message}\n${사용법}`); return 2; }
  try {
    if (o.명령 === '대기') {
      const r = 대기(o);
      if (o.json) { console.log(JSON.stringify(r, null, 2)); return 0; }
      const 지금 = Date.now();
      // 「꼴 모름 N줄」 뒤에 까닭 갈래별 수를 붙인다(--json의 꼴모름갈래와 같은 값, GA6). 첨부 종류를 더할 일인지 깨진 기록을 볼 일인지 가르게.
      const 줄갈래글 = (n, 갈래) => {
        const 갈래글 = Object.entries(갈래 || {}).map(([k, v]) => `${k} ${v}`).join(', ');
        return `${n}줄${갈래글 ? `(${갈래글})` : ''}`;
      };
      const 모름줄글 = (n, 갈래) => `꼴 모름 ${줄갈래글(n, 갈래)}`;
      // 발췌에 다 싣지 못하는 세션에는 그 갈래(20줄을 넘은 줄, 머리만 실리는 줄)를 붙인다(--json의 꼴모름넘친수 · 꼴모름머리만수).
      const 못실음글 = (x) => (x.꼴모름넘침 ? `, 발췌에 다 싣지 못함(${못실은갈래글(x.꼴모름넘친수, x.꼴모름머리만수)})` : '');
      console.log(`[회고 대기] 조용 ${r.조용}시간 넘음 · ${r.일수}일 안 · 새로 훑은 기록 ${r.훑은파일}개(${크기글(r.읽은바이트)}) · ${(r.ms / 1000).toFixed(1)}초`);
      r.세션.filter((x) => x.사람말수 > 0).forEach((x, i) => {
        console.log(`  ${String(i + 1).padStart(3)}. ${x.세션}  ${x.갈래.padEnd(2)}  사람 말 ${String(x.사람말수).padStart(3)}  기다림 ${기다림글(x.끝, 지금).padStart(5)}  ${크기글(x.안읽은바이트)}${x.옛말수 ? `  (옛말 ${x.옛말수} 뺌)` : ''}${x.다시읽음 ? `  (기록이 ${x.다시읽음} → 처음부터)` : ''}${x.꼴모름수 ? `  ${모름줄글(x.꼴모름수, x.꼴모름갈래)}${못실음글(x)}` : ''}`);
      });
      // 사람 말은 0개지만 꼴 모름 줄이 있어 무인으로 치지 않은 세션.
      for (const x of r.세션.filter((y) => y.사람말수 === 0 && y.꼴모름수 > 0)) {
        console.log(`    -  ${x.세션}  ${모름줄글(x.꼴모름수, x.꼴모름갈래)}, 사람 말 0${못실음글(x)}  기다림 ${기다림글(x.끝, 지금).padStart(5)}  ${크기글(x.안읽은바이트)}`);
      }
      const h = r.합계;
      // 합계의 갈래별 수는 세션 줄의 꼴모름갈래를 모두 더한 것이다(차례는 모름갈래글을 따른다).
      const 합갈래 = {};
      for (const 글 of Object.values(모름갈래글)) {
        const n = r.세션.reduce((m, x) => m + ((x.꼴모름갈래 && x.꼴모름갈래[글]) || 0), 0);
        if (n) 합갈래[글] = n;
      }
      const 합줄 = r.세션.reduce((m, x) => m + (x.꼴모름수 || 0), 0);
      console.log(`  합계: 대기 ${h.대기}개 · 사람 말 있음 ${h.사람있음}개(영상 ${h.영상}개, 말 ${h.사람말}개) · 무인 ${h.무인}개 · 꼴 모름 ${h.꼴모름}개${합줄 ? ` ${줄갈래글(합줄, 합갈래)}` : ''}${h.꼴모름넘침 ? `, 발췌에 다 싣지 못하는 세션 ${h.꼴모름넘침}개` : ''} · 안 읽은 ${크기글(h.안읽은바이트)}`);
      if (h.꼴모름) console.log('  꼴 모름: 도구가 알아보지 못한 줄(처음 보는 줄 꼴 · type, origin 칸이 알던 꼴이 아닌 사용자 줄)이 있어 무인으로 넘기지 않고 남긴 세션입니다. 뽑기가 발췌의 「꼴 모름 줄」에 원문 머리를 싣고, origin 꼴을 모르는 줄에서 글이 나오면 말씀으로 싣습니다. 앱의 기록 꼴이 바뀐 것이면 tools/회고뽑기.js의 「줄 꼴」 상수나 알던원꼴을 고칩니다.');
      if (h.꼴모름넘침) console.log(`  발췌에 다 싣지 못하는 세션: 꼴 모름 줄이 ${꼴모름줄최대}개를 넘거나, 원문이 ${꼴모름머리글자}자 머리보다 길어 머리만 실리는 줄이 있어 마침에 넘겨도 넘어가지 않고, 뽑기는 다른 세션 뒤에 고릅니다. 「줄 꼴」 상수를 고친 뒤 다시 뽑습니다(그 줄이 --일수보다 오래되면 대기에서 빠집니다).`);
      return 0;
    }
    if (o.명령 === '뽑기') {
      const r = 뽑기(o);
      console.log(`[회고 뽑기] 세션 ${r.세션.length}개 → ${r.출력} · ${(r.ms / 1000).toFixed(1)}초`);
      for (const x of r.세션) {
        const 파일 = x.발췌.length ? x.발췌.map((f) => `${f.이름}(${크기글(f.바이트)})`).join(' ') : '사람 말 없음, 발췌 안 씀';
        const 못실은 = x.꼴모름못실은줄수
          ? `(${x.꼴모름못실은줄수}줄 다 싣지 못함${x.꼴모름머리만줄수 ? `, 그 가운데 머리만 실린 줄 ${x.꼴모름머리만줄수}` : ''}, 마침에 넘어가지 않음)` : '';
        console.log(`  ${x.세션}  ${x.갈래}  사람 말 ${x.사람말수}${x.꼴모름줄수 ? `  꼴 모름 ${x.꼴모름줄수}줄${못실은}` : ''}  ${파일}`);
      }
      console.log(`  목록: ${r.목록경로}`);
      console.log('  진행 기록은 그대로입니다. 읽고 반영한 뒤 마침 --목록 <이 목록> --실행으로 적습니다(일부만 읽었으면 --세션 <읽은 세션…>을 붙입니다).');
      return 0;
    }
    if (o.명령 === '마침') {
      const r = 마침(o);
      console.log(`[회고 마침] ${r.실행 ? '적음' : '미리 보기'} · 기록 ${r.바꿈.length}개${r.건너뜀.length ? ` · 건너뜀 ${r.건너뜀.length}개` : ''}`);
      for (const x of r.바꿈) console.log(`  ${x.세션}  ${x.전} → ${x.후} 바이트`);
      for (const x of r.건너뜀) console.log(`  건너뜀 ${x.세션 || '?'}: ${x.까닭}`);
      if (r.실행) console.log(`  ${r.진행경로}에 적었습니다.`);
      else if (r.바꿈.length) console.log(`  --실행을 붙이면 ${r.진행경로}에 적습니다.`);
      return 0;
    }
  } catch (e) {
    console.error(`[회고뽑기] ${o.명령} 실패: ${e.message}`);
    return /git 작업 폴더|필요하다|준다|찾지 못했다|여러 세션|받지 않는다/.test(e.message) ? 2 : 1;
  }
  console.error(사용법);
  return 2;
}

const 스레드 = require('node:worker_threads');
if (!스레드.isMainThread && 스레드.workerData && 스레드.workerData.회고일꾼) 일꾼돌기(스레드.workerData);
else if (require.main === module) process.exitCode = main();
module.exports = {
  대기, 뽑기, 마침, 사람말, 비밀만지우기, 줄훑기, 줄갈래, 기본폴더규칙, 폴더맞음, 기록목록, git안인가, 진행경로기본, 캐시경로,
  사람줄판정, 긴말줄이기, 사람말앞글자, 사람말끝글자, 줄판정, 푼줄갈래, 머리훑기, 알던머리종류, 알던대화종류, 알던첨부종류, 맨위type끝,
  원꼴글, 모름시각,
};
