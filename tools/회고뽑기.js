#!/usr/bin/env node
'use strict';
/**
 * 회고 발췌 도구(docs/회고/README.md 「한 회차」의 1 · 2 · 7단계).
 *
 * 왜: 회고 에이전트가 앱의 세션 목록(200개, 절반은 무인 예약 회차)과 대화 읽기 도구(40개씩, 도구 호출은 「(called Bash)」뿐이고
 *   시스템 알림이 사람 말처럼 섞임)로만 읽으면 밀린 세션, 오래 열어 둔 고정 세션, 다시 열려 새 말씀을 받은 세션을 놓친다.
 *   이 도구는 AI 없이 이 PC의 Claude Code 세션 기록(~/.claude/projects/<폴더>/*.jsonl)에서 사람이 직접 친 말과 그 앞뒤
 *   (직전 AI 글, 직후 AI 글, 그 뒤에 AI가 부른 도구 요약)만 뽑아 저장소 밖 폴더에 발췌로 쓰고, 기록 파일마다 어디까지 읽었는지를
 *   바이트 자리로 기억한다. 회고의 읽기 하위 에이전트는 이 발췌만 읽는다.
 *   약속은 하나다: 읽지 않은 말씀을 읽은 것으로 넘기지 않는다. 도구가 알아보지 못한 줄(모르는 줄)이 있는 세션은 뽑지도 넘기지도 않고
 *   대기에 드러낸다.
 *
 * 쓰는 법:
 *   node tools/회고뽑기.js 대기 [--조용 6] [--일수 14] [--json]
 *   node tools/회고뽑기.js 뽑기 (--다음 N | <세션…>) -o <저장소 밖 폴더> [--조용 6] [--일수 14 이상]
 *   node tools/회고뽑기.js 마침 (--목록 <목록 파일> [--세션 <세션…>] | --무인 [--조용 6] [--일수 14 이상]) [--실행]
 *   모든 명령에 --알던줄 <파일>을 주면 그 알던줄 파일(아래 「알던 목록」)을 쓴다. 쓰임이 틀리면(좁은 --일수 포함) 종료 코드 2다.
 *
 *   대기  아직 안 읽은 바이트가 있고, 마지막 수정이 --조용 시간보다 오래됐고, --일수 안에 수정된 기록을 센다. 막히지 않고 사람 말이
 *         있는 세션, 막힌 세션, 무인 세션 차례로 내고, 그 안에서는 영상 갈래, 오래 기다린 것(끝 시각이 이른 것) 차례다.
 *         사람이 읽는 출력에는 말 내용을 찍지 않는다. 사람 말, 걸러낸 줄, 모르는 줄 모두 --일수 안의 것만 센다(옛 지적이 지금 정본을
 *         엉뚱하게 고치지 않게). 시각을 읽지 못한 줄은 기간 안으로 친다. 대기는 아무것도 넘기지 않으니 --일수를 좁혀도 받는다.
 *         막힌 세션: --일수 안의 모르는 줄(아래 「줄 가르기」)이 하나라도 있는 세션. 무인이 아니고, 뽑기가 고르지 않고, 마침이 넘기지 않는다.
 *         무인 세션: 막히지 않았고 --일수 안의 사람 말이 0개인 세션.
 *         합계 아래에 한 줄씩 드러낸다. 첫째와 일곱째는 늘 찍고 나머지는 0이 아닐 때만 찍는다.
 *           1) 사람 표식 줄 수(말씀 · 자동말 · 지시문 · 빈 글)와 가장 최근 것의 시각
 *           2) 막힌 세션 수, 모르는 줄의 까닭별 수와 종류 이름, 가장 오래 막힌 날 수(기간 안의 가장 이른 모르는 줄부터, 시각 있는 줄이
 *              없으면 「시각 없음」)
 *           3) --일수를 넘겨 읽지 않고 넘기는 말 수(옛말만 남아 무인이 된 세션의 것까지)
 *           4) 조용하지 않아 이번에 건너뛴 기록 가운데 안 읽은 바이트가 있는 것의 수와 가장 오래 못 읽은 날 수(진행 기록의 마침시각,
 *              없으면 기록이 생긴 시각부터). 기록을 열지 않고 목록의 크기와 진행 기록의 읽은 자리로 가른다
 *           5) 읽지 못한 기록 수와 까닭(오류 code). 일꾼 스레드가 답하지 않은 일감은 주 스레드가 다시 훑고, 그래도 못 읽으면 여기에 든다
 *           6) 목록에 올리지 못한 자리 수와 까닭(오류 code). 따라가지 못한 폴더 정션 · 파일 연결, 열지 못한 폴더와 기록 뿌리다. 그
 *              자리의 기록은 크기도 고친 시각도 알 수 없어 위 어느 줄에도 세지 못한다(이름까지 사라진 것은 세지 않는다)
 *           7) 회고가 가르친 종류의 수와 이름, 알던줄 파일에서 무시한 줄 수, 그 파일을 읽지 못한 까닭
 *         origin에 kind 말고 덧붙은 칸과 prompt가 아닌 commandMode의 이름은 있을 때만 한 줄로 보인다. 막힌 세션이 있으면 푸는 길을 안내한다.
 *         --json은 같은 값을 드러냄 칸에 두고, 모르는 종류마다 모르는종류 칸에 까닭 · 이름 · 줄 수 · 세션 수와 자리를 낸다.
 *           자리: 이번에 훑은 기록의 --일수 안 그 종류 줄이 시작하는 자리 모두. [{ 기록, 바이트: [줄 시작 자리…] }] 꼴로 기록마다
 *                 묶는다(기록은 경로 차례, 바이트는 줄 차례). 값은 싣지 않는다. 회고가 가르치기 전에 막고 있는 줄을 하나도 빼지
 *                 않고 열어 보게 하려는 것이다. 줄을 합친 꼴이나 가장 긴 글의 줄처럼 줄여서 보이는 근거는 내지 않는다(어느 한 줄을
 *                 고르든 같은 종류의 다른 줄에 든 사람 글이 보이지 않는다).
 *           모르는종류근거: { 온전, 조용하지않은기록, 못읽은기록, 목록에못오른자리, 일수 }. 자리는 온전이 참일 때만 내고 아니면
 *                 null이다. 온전은 조용하지 않아 열지 않은 기록(안 읽은 바이트가 있는 것)도 읽지 못한 기록도 목록에 올리지 못한
 *                 자리도 없고 --일수가 14 이상일 때다. 열지 않은 기록에 같은 종류의 줄이 있어도 자리에는 없으니, 일부만 보고
 *                 가르치지 않게 하려는 것이다. 가르칠 근거는 --조용 0으로 얻는다(조용한 시간을 따지지 않고 기간 안의 기록을
 *                 모두 훑는다).
 *         읽지 못한 기록은 못읽음 칸에 세션 · 기록 · 까닭으로, 목록에 올리지 못한 자리는 못오름 칸에 자리 · 까닭으로 낸다.
 *   뽑기  고른 세션마다 <세션 앞 8자>.md 발췌와 목록-<YYYYMMDD-HHmmss>-<pid>.json을 -o 폴더에 쓴다. 끝줄에 목록 경로를 찍는다.
 *         이미 있는 파일은 덮지 않는다(같은 폴더에 두 번 뽑으면 목록 이름이 다르고, 겹치는 발췌 이름은 세션 id를 더 길게 쓴다).
 *         -o는 정션 · 연결을 푼 실제 경로로 보고, 그 경로가 이 저장소나 어떤 git 작업 폴더 안이면 거절한다. 쓰는 것도 푼 경로에 쓴다.
 *         진행 기록은 바꾸지 않는다. 세션은 id 앞 8자 이상이나 기록 파일 경로로 준다.
 *         --다음 N은 대기의 차례로 막히지 않고 사람 말이 있는 세션을 N개까지 고르고 --일수 안의 말만 싣는다.
 *         <세션…>을 직접 주면 조용한지를 보지 않고, --일수를 주지 않았으면 기간 없이 안 읽은 부분의 모든 말과 모든 모르는 줄을 본다.
 *         두 길 모두 --일수 14보다 좁은 값은 받지 않는다(그 기간 밖의 말씀을 읽지 않은 채 넘기게 된다). 함수로 불러도 같다.
 *         막힌 세션은 발췌를 쓰지 않고 목록의 막힌세션 칸에 세션과 모르는 줄의 까닭별 수만 적는다. 막힘은 이 뽑기가 새로 읽은 판정으로 정한다.
 *         기록 하나를 열거나 읽다 오류가 나면 그 세션은 발췌를 쓰지 않고 못읽은세션 칸에 까닭(오류 code, 없으면 이름)만 적은 뒤 나머지를
 *         뽑고 목록을 쓴다. 기록 경로(.jsonl로 끝나는 인자)로 준 파일이 없을 때도 같다(까닭 ENOENT). 고른 세션을 하나도 읽지 못했으면
 *         목록은 쓰되 종료 코드 1이다. 세션 id로 준 인자가 아무 기록에도 맞지 않거나 여럿에 맞으면 쓰임이 틀린 것이라 멈춘다.
 *         같은 말이 기록에 두 줄로 적혀 있으면 발췌에도 두 번 실린다(줄 사이를 견주어 거르지 않는다).
 *         절 머리는 「## <번호>/<전체> · <KST 시각> · 말씀 열쇠 <12자>」다. 말씀 열쇠는 그 기록 줄에서만 나오는 값이라(아래 「말씀 열쇠」)
 *         뽑기 번호나 읽기 시작 자리가 달라도 같은 말씀이면 같다. 회고의 지적 장부가 이 열쇠에 -<차례>를 붙여 쓴다.
 *   마침  --목록에 적힌 세션 배열의 끝 바이트를 진행 기록에 적는다. --세션을 주면 그 목록 안의 그 세션만 적는다(목록에 없는 세션은
 *         건너뜀으로 알린다). --세션의 id 하나가 목록의 기록 여럿에 맞으면 아무것도 적지 않고 멈춘다. 그때는 기록 경로로 고른다.
 *         지금 도구가 뽑은 목록만 받는다. 목록 판이 6이 아니거나, 목록의 도구지문이 지금 도구 파일의 지문과 다르거나(뽑은 뒤 도구가
 *         바뀌었다), 목록의 가르친종류 쌍 가운데 하나라도 지금 알던 목록에 없으면(가르친 것을 지운 뒤면) 통째로 받지 않는다.
 *         가르친종류 칸이 없는 목록도 받지 않는다. 모두 뽑기를 다시 하게 한다.
 *         목록의 발췌 범위(시작 · 끝 바이트)의 sha256이 지금 기록과 같은 세션만 적고, 다르면 건너뛰어 대기에 남긴다.
 *         항목 하나의 꼴이 틀리면(지문이 64자리 소문자 16진수가 아니거나 글이 아님, 바이트가 정수가 아님) 그 항목만 건너뛴다.
 *         기록을 연 뒤 크기 · 바이트 · 지문을 읽다 오류가 나면 그 기록만 건너뜀에 까닭과 함께 넣고 나머지를 처리한다. 연 파일은 늘 닫는다.
 *         --무인은 지금 대기에서 무인인 세션을 끝까지 읽은 것으로 적는다. 대기가 셈과 같은 읽기에서 얻은 범위 지문을 목록 길과 똑같이
 *         잠금 안에서 대조한다(그래서 이때 대기는 캐시로 이어 훑지 않고 시작부터 다시 읽는다). 막힌 세션은 모르는 줄 수와 까닭별 수를
 *         건너뜀에 알리고 대기에 남긴다. 두 길 모두 --일수 14보다 좁은 값은 받지 않는다.
 *         --실행이 없으면 미리 보기만 한다. 미리 보기와 --실행(잠금 안)은 항목마다 같은 판정 함수(옮김판정)를 같은 차례로 써서 같은 항목을
 *         같은 까닭으로 건너뛴다. 목록 없이 세션만 주는 꼴은 받지 않는다(지금 기록 끝까지 넘겨 발췌 뒤에 덧붙은 말까지 읽은 것으로 적힌다).
 *         --실행은 진행.json.lock을 배타로 만들어 잡고, 그 안에서 진행 기록을 다시 읽어 기록의 크기와 범위 지문을 다시 본 뒤 바뀐
 *         세션만 합쳐 쓴다. 잠금 안에서 기록을 다시 가르지는 않는다. 대신 두 가지를 쓰기 전과 쓴 뒤에 다시 본다(마침의 주석).
 *         하나는 알던줄 파일이다. 이 마침이 처음 읽은 가르친 종류 가운데 하나라도 빠졌으면 아무것도 적지 않고(이미 적었으면 적은 것을
 *         모두 되돌리고) 멈춘다(종료 코드 1. 마침이 도는 사이 가르친 것을 지우면 지금은 막힐 세션을 넘기게 된다). 다른 하나는 기록마다의
 *         크기와 고친 시각이다. 지문을 읽기 전과 다르면 그 기록은 적지 않고(이미 적었으면 그 줄을 적기 전 값으로 되돌리고) 건너뜀에
 *         넣는다. 마지막 보기를 쓴 뒤에 두어, 보고 나서 적기까지의 사이에 바뀐 것도 되돌린다.
 *         잠금을 5초 안에 못 얻으면 쓰지 않고 멈춘다. 멈춘 실행이 남긴 잠금은 저절로 걷지 않는다(파일을 확인하고 지운다).
 *
 * 목록 파일(판 6): { 판: 6, 설명, 도구지문, 만든시각, 출력, 가르친종류: [{ 칸, 이름 }], 세션: [{ 세션, 기록, 시작바이트, 끝바이트, 범위sha256,
 *   크기, mtimeMs, 사람말수, 옛말수, 갈래, 발췌: [{ 이름, 바이트 }] }], 막힌세션: [{ 세션, 모름수, 모름까닭 }], 못읽은세션: [{ 세션, 기록, 까닭 }] }.
 *   도구지문은 그 목록을 뽑은 도구 파일(tools/회고뽑기.js) 글의 sha256이다(줄 끝을 \n으로 고른 뒤). 이 파일은 뜰 때 제 글을 한 번
 *   읽어 그 글의 지문을 셈하고 바로 그 글을 띄우므로(아래 「제 글로 띄우기」), 지문은 돌고 있는 코드의 글 그대로다. 도는 사이
 *   파일이 바뀌어도 값은 그대로다. 뽑은 뒤 도구가 한 글자라도 바뀌면
 *   마침이 그 목록을 받지 않는다. 범위sha256은 기록 파일의 [시작바이트, 끝바이트) 바이트의 sha256(소문자 16진수)이다. 가르친종류는 그
 *   뽑기가 쓴 알던 목록에서 코드의 상수 밖에 더해진 쌍이다. 마침은 세션 배열만 넘기고 막힌세션 · 못읽은세션은 알리기만 하는 칸이다.
 *
 * 읽는 곳: ~/.claude/projects 아래 이 저장소의 폴더(C--Users-<나>-Documents-SYNK-appsscript)와 같은 접두 + -로 이어지는
 *   .claude\worktrees 폴더들, D:\SYNK-worktrees\SYNK-appsscript\<이름> 워크트리 폴더(D--SYNK-worktrees-SYNK-appsscript-<이름>),
 *   ~/.codex/worktrees/<이름>/SYNK-appsscript 폴더(C--Users-<나>--codex-worktrees-<이름>-SYNK-appsscript). 폴더 바로 아래 *.jsonl만 읽는다.
 *   옛 기록은 D:\SYNK-claude-history\projects로 옮기고 폴더 정션 · 파일 연결만 남긴 것이 많아 연결도 따라간다.
 *   <세션>/subagents 아래 하위 에이전트 기록과 본 기록 안의 isSidechain 줄은 읽지 않는다.
 * 진행 기록: %LOCALAPPDATA%\synk\회고\진행.json = { 판: 1, 파일: { <기록 경로>: { bytes, mtimeMs, 마침시각 } } }. bytes는 줄이 끝난 자리다.
 *   기록이 bytes보다 줄었거나 bytes 바로 앞 바이트가 줄바꿈이 아니면(파일이 바뀜) 0부터 다시 본다. 임시 파일에 쓴 뒤 이름을 바꾼다.
 * 훑기 캐시: 진행 기록 옆 훑기캐시.json = { 판, 도구지문, 알던지문, 줄최대, 설명, 파일: { <기록 경로>: { 시작, 끝바이트, 요약 } } }. 대기를
 *   다시 돌릴 때 이미 훑은 바이트를 다시 읽지 않게 하는 셈 저장이다. 판, 그 캐시를 쓴 도구의 지문, 알던 목록 전체의 지문, 줄최대
 *   가운데 하나라도 지금과 다르면 통째로 버린다(그래서 도구가 바뀌면 처음부터 다시 훑고, 종류를 가르치면 캐시가 있어도 풀리고,
 *   지우면 다시 막힌다). 요약은 --일수와 상관없이 그 범위의 줄을 모두 담아(기간은 셀 때만
 *   거른다) 좁힌 대기가 쓴 캐시를 기본 대기가 이어 써도 셈이 같다. 못 읽은 기록은 캐시에 넣지 않는다. 지워도 된다.
 *   좁힌 대기도 기간 밖이라 이번에 보지 않은 기록 가운데 수정 시각이 기본 14일 안인 것의 앞 칸은 그대로 옮긴다(조용하지 않아 건너뛴
 *   기록과 같다. 14일보다 오래된 칸은 버린다). 훑는 도중에도 15초마다 그때까지의 캐시를 쓴다(칸의 꼴과 뜻은 끝에 쓰는 것과 같다).
 *   그래서 밤 회고의 시간 제한에 걸려 끊겨도 다시 돌리면 훑은 데부터 잇는다. 끊긴 대기는 아무것도 찍지 않는다(반쯤 훑은 셈을 내놓지
 *   않는다). 판 15는 요약에서 모르는 줄의 꼴 묶음을 뺀 판이다(옛 판의 셈을 이어 쓰지 않게 버린다).
 *
 * 줄 가르기(줄판정): 모든 줄을 JSON.parse 한 번으로 풀어 그 값 하나로 가른다. 줄 사이에 상태를 두지 않아 같은 줄은 대기, 캐시로 이어 훑기,
 *   일꾼 스레드, 뽑기, 마침 --무인 어디서 읽어도 같은 판정이다. 그래서 대기가 센 사람 말 수와 뽑기가 실은 절 수가 같다.
 *   판정은 다섯이다: 사람말, 걸러냄, 답, 건넘, 모름(모르는 줄).
 *   사람 표식은 네 자리다: 맨 위 origin.kind human, 맨 위 turnOrigin human, attachment.origin.kind human, attachment.humanTurn true.
 *   표식이 선 줄은 조용히 지나가지 않는다. 말씀으로 뽑히거나, 이름 붙은 거르개에 걸려 수로 세어지거나, 모르는 줄이다.
 *   사람 줄 후보: 사용자 줄(맨 위 type user, 제 자리 origin은 맨 위 origin)이나 대기열 첨부(type attachment + attachment.type
 *     queued_command, 제 자리 origin은 attachment.origin. AI가 일하는 중에 친 말이 여기에 적힌다)이면서 제 자리 origin이 kind human인 줄.
 *     곁가지 · isMeta · 압축 요약이 아니고 본문(message.content, 첨부는 attachment.prompt)이 글이거나 text · image · document 블록의
 *     배열이면 알던 꼴이다. 어긋나면 모르는 줄(처음 보는 꼴의 사람 줄)이다.
 *     알던 꼴이면 본문에서 <system-reminder> · <task-notification> 같은 알림을 걷어 낸 뒤, 빈 글 · 대신 쓴 머리(「Background (from the session
 *     that started this one)」처럼 다른 세션이 연 세션의 지시문) · 자동말(「이어서 해」 · 「다시 시도해 주세요」 · continue)은 걸러냄으로 세고
 *     나머지는 사람 말이다. origin에 kind 말고 칸이 붙거나 commandMode가 prompt가 아니어도 말씀으로 뽑고 그 이름만 드러낸다.
 *     빗금 명령은 글 전체가 앱이 적는 꼴(command-name 태그 하나, command-message · command-args 태그는 저마다 하나 이하, 태그 밖에는
 *     빈칸뿐)일 때만 「/이름 인자」 한 줄로 줄인다. 그 태그를 본문에 붙이고 다른 말을 함께 적은 글은 한 글자도 줄이지 않고 통째로 싣는다.
 *   제 자리 origin이 없거나 kind가 task-notification · peer인 사용자 줄과 대기열 첨부(도구 결과, 배경 작업 알림, 다른 세션의 글, 세션 알림,
 *     예약 회차 지시문 등)는 건넌다. 다만 다른 자리에 사람 표식이 서면 모르는 줄이다(origin 없는 압축 요약의 turnOrigin human만은 건넌다).
 *     그 밖의 origin(처음 보는 kind, 객체가 아닌 값)은 모르는 줄이다.
 *   그 밖의 줄: 답 줄(assistant)은 답이고, 알던 첨부 종류의 첨부와 알던 type의 기록용 줄은 건넘, 처음 보는 것은 모르는 줄이다. 이런 줄에
 *     사람 표식이 서면 알던 종류여도 모르는 줄이다. 풀리지 않는 줄, 올바른 UTF-8이 아닌 줄(틀린 바이트를 다른 글자로 바꿔 풀지 않는다),
 *     객체가 아닌 줄, 줄 상한(64MB)을 넘는 줄도 모르는 줄이다. 빈 줄과 NUL만으로 된 줄, 끝의 쓰다 만 줄은 넘긴다.
 *   모르는 줄의 까닭은 깨짐 · 큼 · 표식 · 꼴 · 원 · 첨부 · 종류다(모름까닭글). 까닭과 이름글을 지난 이름, 칸 이름과 값의 종류 · 길이만 밖으로
 *     나가고 줄의 글은 어디에도 싣지 않는다.
 *   줄의 시각은 어느 줄이든 맨 위 timestamp, 없으면 attachment.timestamp다(줄시각. 대기와 뽑기가 이 함수 하나로 읽는다).
 *
 * 알던 목록: 코드의 상수(알던기록종류 · 알던첨부종류, 12-03 실제 14일치에서 센 값) ∪ 알던줄 파일에서 받은 줄. 알던줄 파일은 --알던줄,
 *   SYNK_RETRO_KNOWN, docs/회고/알던줄.jsonl 차례로 정하고, 한 줄이 { 칸: 'type' | 'attachment.type', 이름, 날, 근거, 누가 }다(받는 조건은
 *   알던줄읽기). user · assistant · attachment · system · queued_command는 가르칠 수 없고 origin의 종류도 가르칠 수 없다. 파일이 없으면
 *   더한 것이 0개이고, 읽지 못하거나 1MB를 넘으면 더한 것 0개로 돌며 대기에 알린다. 한 번의 실행은 처음 만든 목록 하나를 일꾼 스레드까지 쓴다.
 *   가르치는 길은 docs/회고/README.md의 「막힌 세션을 봤을 때」에 있다.
 *
 * 긴 말: 2만 자를 넘는 사람 말은 앞 1만 4천 자와 끝 6천 자를 싣고 가운데를 줄인다(긴 글을 붙인 뒤 끝에 적으신 지시가 빠지지 않게).
 *   비밀값은 말 전체를 먼저 가린 뒤 자른다(가린토막 → 토막줄).
 *
 * 가리기: 발췌 파일, 목록 파일, 대기 출력(화면과 --json), 뽑기 · 마침의 화면 출력에 실리는 기록의 글은 비밀만지우기를 지난 글이다.
 *   칸마다 기억해서가 아니라 구조로 닫는다. 발췌짓기는 발췌를 줄 목록으로 짓고, 줄을 짓는 그 자리에서 뼈대인지를 값으로 적는다
 *   (뼈대줄 · 내용줄. 줄의 꼴로 알아보지 않아 말씀 안의 「## 1/2 …」 줄도 내용 줄이다). 뼈대 줄은 도구가 번호 · 시각 · 말씀 열쇠 ·
 *   세션 id · 기록 경로 · 수만으로 지은 줄(제목, 절 머리, 소제목, 「- 기록:」, 「- 읽은 범위:」, 「- 시각(KST):」)뿐이고 가리지 않는다
 *   (기록 경로의 폴더 이름이 토큰 꼴이어도 가리면 회고가 기록을 찾지 못한다). 기록에서 온 값이 한 글자라도 섞인 줄은 내용 줄이고,
 *   표시가 없는 줄도 내용 줄로 친다. 발췌쓰기는 문(문지난글)을 지난 글을 쓴다. 문은 내용 줄을 줄바꿈 글자(\r, \n, U+2028, U+2029)마다
 *   갈라 비밀만지우기를 한 번 더 넣는다. 발췌를 80KB로 나누는 크기 셈도 문을 지난 글로 한다.
 *   기록의 값이 줄이 되는 길은 둘이다. 여러 줄 글(직전 글, 말씀, 직후 글)은 통째로 먼저 가린 뒤 인용이 줄바꿈 글자마다 갈라 「> 」를
 *   붙이고(여러 줄 PEM 덩어리는 줄마다 보는 문이 못 잡는다), 한 줄 값(작업 폴더, 편 폴더, 도구 이름, 경로, 검색어)은 한 줄로 고른 뒤
 *   가린다(가린한줄). 작업 폴더는 상대 경로를 셈할 때는 그대로 쓰고, 발췌와 대기 --json으로 나가는 자리에서 가린다.
 *   대기 · 뽑기 · 마침이 찍는 이름(모르는 종류, 칸 이름과 값꼴, 덧칸, 모드, 오류 이름, 가르친 종류)은 이름보기 · 이름글을 지난 값이고,
 *   이름글은 비밀만지우기가 바꾸지 않는 글만 받는다(가리는 식을 넓히면 받는 범위가 같이 좁아진다).
 *   비밀만지우기는 가리는 식이 모두 같은 글을 보고 낸 범위를 모아 겹치는 것을 합친 뒤 한 번에 바꾸고(한번가리기), 결과가 더 바뀌지
 *   않을 때까지 되풀이해 두 번 넣어도 같다(되풀이 상한은 글 길이에 따라 8 ~ 64번이고, 상한에서도 바뀌면 마지막 값을 낸다). 식을
 *   차례로 넣지 않아서 한 식이 넓게 지운 자리에 다른 식이 알아보는 꼴의 머리가 들어 있어도 그 값이 남지 않는다. 다만 넓게 읽는
 *   세 식(열쇠와 값, 「비밀번호는 …」, 긴 덩어리)은 다른 식이 알아본 값과 만나는 세 자리에서 그 값 너머를 읽지 않는다(한번가리기의
 *   주석). 그렇게 두지 않으면 흔한 글에서 말씀이 넓게 사라진다. OPENAI_API_KEY=sk-…에서는 열쇠 이름까지, 주소의
 *   #access_token=hf_…&token_type=…와 한 줄 JSON의 "password":"temp password 1234","remember":true에서는 뒤 칸까지 지워진다.
 *   그 세 자리가 아니면 어느 식 하나가 그 글에서 지우는 글자는 다른 식이 무엇을 지우든 지워진다. 값꼴만으로 알아보는 식이 지울
 *   값(키 · 토큰 · 메일 · 전화 · 주민번호) 바로 뒤에 띄어 쓰지 않고 붙여 쓴 열쇠도 같은 번에 읽는다(ghp_…토큰: 값).
 *   값 자리로 넘어가는 빈칸은 줄바꿈 글자를 넘지 않는다. 열쇠 뒤의 따옴표 값은 역빗금이 다음 한 글자를 값의 일부로 만든다고 보고
 *   닫는 따옴표까지 지운다("a\"b c"는 통째로). 그렇게 읽어 그 줄에서 닫히지 않으면 첫 따옴표까지 지운다. 닫는 따옴표 바로 뒤에
 *   따옴표 조각이나 역빗금 + 따옴표 한 쌍이 붙으면 같은 값으로 이어 읽는다('it''s' · 'a b'"c d" · 'a'\''b'). 다만 열쇠가 그 줄에서
 *   같은 종류의 열린 따옴표 안에 있으면(열쇠 앞에 그 따옴표가 홀수 개) 값 뒤의 그 따옴표는 바깥 따옴표를 닫는 것이라 잇지 않는다
 *   (ssh prod "export DB_PASSWORD='값'" 이렇게 했더니 "…"가 떠. 이으면 명령 뒤에 적은 말씀이 그 줄의 다음 따옴표까지 지워진다).
 *   열쇠는 다른 열쇠의 값 안에 있어도 찾아 제 값을 따로 읽고 겹치는 범위를 합친다. 그래서 따옴표가 닫히는 자리를 두 가지로 읽을 수
 *   있는 줄(작은따옴표 안의 역빗금이 글자 그대로인 셸 글과 JSON 글)은 어느 읽기로든 값인 글자를 모두 지운다(열쇠값범위의 주석).
 *   끝 표시 없는 PEM 머리는 머리 표시와 바로 뒤에 이어지는 base64 덩어리
 *   (20자 이상인 묶음과, 그 뒤에 붙은 =로 끝나는 짧은 마지막 묶음)만 지워, 머리와 같은 줄에 적힌 글과 그 뒤의 말씀이 남는다.
 *   그대로 나가는 값: 세션 id, 기록 경로와 프로젝트 폴더 이름, 진행 기록 · 알던줄 파일 · 출력 폴더 · 목록 파일의 경로(기록을 찾는 데
 *   쓰거나 사람이 정한 값이다). 훑기 캐시(저장소 밖)는 요약의 작업 폴더를 가리지 않은 채 담는다(셈에 쓰는 값이라 나갈 때 가린다).
 *   한계: 가리는 식이 알아보지 못하는 꼴의 비밀값은 남는다. 머리 없는 짧은 값, 32자보다 짧거나 섞이지 않은 덩어리, 열쇠 다음 줄에 따로
 *   적은 값, 열쇠 낱말 없이 명령줄 자리로만 적은 값(curl -u 이름:값 · mysql -p값 · sshpass -p '값'), 이름이 SECRET_KEY ·
 *   ACCESS_KEY · PRIVATE_KEY로 끝나는 열쇠의 짧은 값(열쇠 낱말 뒤에 글자가 더 붙으면 열쇠로 읽지 않는다), 주소의 사용자 정보에 든 값
 *   가운데 호스트에 점이 없는 것(postgres://app:값@db:5432. 점이 있으면 메일 꼴로 지운다), 빈 따옴표 쌍 바로 뒤에 붙여 쓴 값
 *   (password=''값''), 따옴표가 그 줄에서 닫히지 않는 값의 빈칸 뒤, 글 안에 한 번 더 싸여 따옴표마다 역빗금이 붙은 JSON의 열쇠와 값,
 *   따옴표 없이 적은 값의 빈칸 뒤와 그런 값 가운데에서 열린 따옴표 안의 빈칸 뒤($'a b' · ab"c d"), 닫는 따옴표 바로 뒤에 따옴표
 *   없이 붙여 쓴 글자("ab"cd의 cd)와 PowerShell의 역따옴표로 넣은 따옴표 뒤("ab`"c d"의 c d), 열쇠와 값 사이에 기호를 겹쳐 쓰고
 *   빈칸을 둔 꼴(password == abc · token := abc의 abc. 빈칸 없이 붙인 password==abc · password:=abc · password=>abc는 지운다),
 *   「비밀번호 · 비번 · 암호 · password」가 아닌 열쇠를 빈칸으로만 띄운 값(--token abc. --password abc는 지운다),
 *   「비밀번호 [abc」처럼 짝 없는 대괄호로 시작하거나 「비밀번호는 [abc]」처럼 쌍점 · 등호 없이 대괄호로만 싼 값, 끝 표시 없는
 *   PEM 몸에서 20자보다 짧고 =로 끝나지 않는 마지막 조각과 머리 뒤에 다른 글이 낀 몸 등이다. 식이 만나는 자리에서 남는 것도 있다.
 *   열쇠의 값 자리에 온 키 · 토큰 바로 뒤에 띄어 쓰지 않고 붙인 글자(password=sk-…!뒤의 !뒤), 열쇠의 따옴표 값 안에서 시작한
 *   「비밀번호는 …」 값이 닫는 따옴표를 넘어 이어질 때 쉼표 · 쌍반점 · 닫는 괄호부터의 글, 다른 식이 한가운데를 알아본 긴 덩어리의
 *   32자가 안 되는 앞뒤 조각이다. 띄어 쓰지 않고 줄줄이 붙여 쓴 글에서는 전화 · 주민번호 숫자에 붙여 쓴 bearer 뒤의 값, 메일
 *   바로 뒤에 붙여 쓴 메일, 되풀이 상한보다 마디가 많은 글의 뒤쪽 값도 남을 수 있다. 따옴표의 짝이 맞지 않게 적힌 줄(열쇠 앞에
 *   따옴표 하나가 따로 있는 줄)에서는 값에 이어 붙인 그 종류의 따옴표 조각도 남는다. 거꾸로 넓게 지우는 자리도 있다. 끝 표시
 *   없는 PEM 머리 바로 뒤에 온 20자 이상 base64 글자 묶음은 경로 머리나 긴 이름이어도 지운다(키 몸과 가를 수 없어 지우는 쪽을 고른다).
 *   따옴표 값이 「열쇠=」나 「열쇠:」로 끝나면("…token=" 꼴), 그 닫는 따옴표부터 그 줄의 다음 따옴표까지 지운다(그 따옴표가 여는
 *   것인지 닫는 것인지 글만 보고 가를 수 없어 지우는 쪽을 고른다. 줄은 넘지 않는다). 바깥 따옴표가 앞줄에서 열린 여러 줄 명령이나
 *   값 바로 뒤에 짝 없는 따옴표가 붙은 줄에서는 그 따옴표부터 그 줄의 다음 같은 따옴표까지가 이어진 조각으로 읽혀 지워진다.
 *   따옴표 없는 열쇠 값은 빈칸 · 쉼표 · 쌍반점 · 닫는 괄호 앞까지가 한 덩이라 주소의 ?token=값&page=2는 &page=2까지
 *   지워진다. 주소의 사용자 정보에 든 비밀번호는 뒤의 호스트와 함께 메일 꼴로 지워진다(https://이름:값@github.com/…). 세로 탭 ·
 *   쪽 넘김 · U+0085는 줄바꿈으로 치지 않아 값이 그 글자를 넘어 지워질 수 있다.
 *
 * 말씀 열쇠: sha256("<세션 id 전체>|<몸>")의 16진 앞 12자. 세션 id는 기록 파일 이름의 id(발췌 제목 · 목록의 세션과 같다).
 *   몸은 그 기록 줄에 맨 위 uuid가 있으면 "<uuid>|<맨 위 timestamp 원문>"이고, 없으면 "@<줄 자리>|<맨 위 timestamp 원문>"이다.
 *   timestamp가 없으면 빈 글이다. 줄 자리는 기록 파일 처음부터 그 줄이 시작하는 바이트 자리다. 기록은 덧붙이기만 하는 파일이라
 *   줄 자리는 줄마다 하나뿐이고 다시 뽑아도 같다. 뽑기 번호, 읽기 시작 자리, 절 머리의 분 단위 시각에 기대지 않아 같은 분에 하신
 *   두 말씀도 열쇠가 다르고, 같은 줄은 어느 회차에 뽑아도 같은 열쇠다.
 *
 * 큰 기록(수백 MB, 그림이 든 수십 MB 줄)이 있어 통째로 읽지 않는다. 8MB 조각으로 읽어 줄마다 가르고, 줄 상한을 넘는 줄은 담지 않는다.
 *   14일치를 처음 훑으면 20GB를 넘어 양이 많을 때는 일꾼 스레드 넷이 나눠 읽고, 훑은 셈은 캐시에 둔다.
 * 시험: node --test tests/회고뽑기.test.js (시험용 환경 변수 SYNK_RETRO_PROJECTS = 세션 기록 뿌리, SYNK_RETRO_STATE = 진행 기록 파일,
 *   SYNK_RETRO_KNOWN = 알던줄 파일. 시험 파일은 맨 위에서 SYNK_RETRO_KNOWN을 없는 임시 경로로 덮는다)
 *
 * 제 글로 띄우기: 바로 아래 몇 줄이 이 파일의 글을 한 번 읽어 그 글의 지문을 셈하고, 바로 그 글을 띄운다. Node가 이 파일을 읽어 띄운
 *   뒤에 제 글을 다시 읽어 지문을 셈하면, 두 읽기 사이에 파일이 바뀐 날에 돌고 있는 코드와 지문이 가리키는 글이 갈린다(옛 코드로
 *   가른 목록에 새 도구의 지문이 적혀 새 도구의 마침이 그 목록을 받는다). 그 사이를 두지 않으려고, Node가 띄운 글에서는 아래 몇 줄만
 *   돌고 나머지 본문은 거기서 읽은 글로 다시 띄운다(같은 module · require · __filename이라 밖에서 보기에는 한 번 뜬 것과 같다).
 *   그래서 도구 지문은 늘 돌고 있는 코드의 글 그대로다. 일꾼 스레드도 이 파일을 새로 띄우므로 같은 길을 지나 제 지문을 갖는다.
 */
if (!module.회고본문) {
  const 글 = require('node:fs').readFileSync(__filename, 'utf8');
  module.회고본문 = { 지문: require('node:crypto').createHash('sha256').update(글.replace(/\r\n/g, '\n')).digest('hex') };
  // Node는 파일을 띄울 때 맨 앞의 BOM을 걷고, 그 뒤의 첫 줄이 #!로 시작하면 그 줄을 주석으로 본다. 여기서도 같게 한다(줄 수는 그대로다).
  module._compile(글.replace(/^\uFEFF/, '').replace(/^#!/, '//'), __filename);
  return;
}
const { isUtf8 } = require('node:buffer');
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
// 줄 상한. 이보다 긴 줄은 풀지 않고 종류를 가리지 않고 모르는 줄로 친다(시험은 옵션 줄최대로 낮춘다).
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
// 훑기 캐시의 판. 줄의 판정이나 요약의 칸을 바꾸면 올려서 옛 캐시를 버린다. 캐시 머리의 알던 목록 지문과 줄최대도
// 지금 값과 같아야 캐시를 쓴다(캐시읽기). 13: 요약에 담는 이름(덧칸 · 모드 · 모르는 줄의 이름과 칸 이름)은 이름보기를 지난 값인데,
// 비밀만지우기를 고쳐 이름글이 받는 범위가 좁아졌다(밑줄 뒤에 붙은 키 등). 옛 판의 이름이 대기 출력에 그대로 나가지 않게 버린다.
// 14(12-04 검수): 줄의 판정이 바뀌었다(올바른 UTF-8이 아닌 줄은 깨진 줄, 빗금 명령은 글 전체가 앱의 꼴일 때만 줄임). 사람 말의 시각을
// attachment.timestamp에서도 읽는다(줄시각).
// 15(12-04 둘째 검수): 요약에서 모르는 줄의 꼴 묶음(모름꼴 · 모름꼴넘침)과 줄마다의 가장 긴 글 길이를 뺐다. 모름 칸은 줄마다
// [시각, 까닭, 이름, 줄시작자리]뿐이다(대기가 종류마다 막고 있는 줄의 자리를 모두 낸다).
// 캐시 머리에는 그 캐시를 쓴 도구의 지문(도구지문값)도 적고, 지금 도구와 같을 때만 쓴다. 줄의 판정을 바꾸고 이 판을 올리는 것을
// 잊어도 옛 판정의 셈을 이어 쓰지 않게 하려는 것이다(목록의 도구지문과 같은 까닭). 도구가 바뀐 뒤의 첫 대기는 처음부터 다시 훑는다.
const 캐시판 = 15;
// 목록 파일의 판(파일 머리 「목록 파일」). 마침은 이 판이고 도구지문이 지금 도구와 같은 목록만 받는다.
// 6(12-04 둘째 검수): 목록에 그 목록을 뽑은 도구의 지문(도구지문)을 적는다. 판 5까지는 줄을 가르는 답이 바뀐 도구로 판만 같은
// 옛 목록을 받을 수 있었다(올바른 UTF-8이 아닌 줄을 건너뛰던 판이 뽑은 목록을, 그 줄을 모르는 줄로 막는 판의 마침이 받았다).
const 목록판 = 6;
// 목록의 범위sha256 꼴. 마침은 이 꼴이 아닌 항목을 적지 않고 건너뛴다(빈 글이면 지문 대조를 건너뛰는 길이 생기던 것, GPT 셋째 검수 GA1).
const 지문꼴 = /^[0-9a-f]{64}$/;
// 이 도구 파일의 지문: 파일 글(줄 끝을 \n으로 고른 것)의 sha256. 뽑기가 목록에 적고 마침이 지금 값과 같은지 본다. 도구가 한 글자라도
// 바뀌면 그 전에 뽑은 목록을 받지 않는다. 줄을 가르는 답을 바꾸고 목록 판을 올리는 것을 잊어도 옛 목록이 넘어가지 않게 하려는 것이다.
// 값은 이 파일 맨 위의 「제 글로 띄우기」가 셈해 둔 것이다. 그 글이 바로 지금 돌고 있는 이 본문이므로, 지문과 코드가 갈리는 사이가
// 없다. 처음 쓸 때(뽑기가 목록을 쓸 때) 파일을 읽으면 뽑기가 도는 사이 도구 파일이 바뀐 날에, 뜰 때 본문에서 다시 읽으면 Node가
// 파일을 읽은 때와 본문이 다시 읽는 때 사이에 바뀐 날에, 옛 코드로 가른 목록에 새 도구의 지문이 적힌다. 뜬 뒤에 파일이 바뀌어도
// 이 값은 그대로다.
const 도구지문값 = module.회고본문.지문;
function 도구지문() {
  return 도구지문값;
}
const 잠금기다림기본ms = 5000;
// 모르는 줄의 까닭(줄판정이 돌려주는 정해진 낱말) → 대기와 뽑기가 사람에게 보일 말. 모르는 줄이 하나라도 있는 세션은 막힌다.
const 모름까닭글 = {
  깨짐: '객체로 풀리지 않는 줄',
  큼: '줄 상한(64MB)을 넘는 줄',
  표식: '사람 표식이 엉뚱한 자리에 선 줄',
  꼴: '처음 보는 꼴의 사람 줄',
  원: '처음 보는 origin',
  첨부: '처음 보는 첨부 종류',
  종류: '처음 보는 맨 위 type',
};
// 사람 아닌 origin의 알던 kind. 이 kind의 사용자 줄 · 대기열 첨부는 건넌다(다른 자리에 사람 표식이 서면 막는다).
const 사람아닌종류 = new Set(['task-notification', 'peer']);

// 줄 꼴. 12-03 실제 14일치 기록(1,277개, 줄 411만 개)에서 센 값이다. 새 값이 나오면 그 줄이 모르는 줄이 되어 세션이 막히니
// (대기의 「막힘」) 확인한 뒤 여기에 더한다.
// 대화 줄(user · assistant · attachment · system)이 아닌 기록용 줄의 맨 위 type 값.
const 알던기록종류 = new Set([
  'api-request', 'api-request-blob', 'api-request-shape', 'data-flow-records', 'data-flow-incomplete', 'custom-title', 'last-prompt',
  'atis-latch', 'agent-name', 'bridge-session', 'mode', 'queue-operation', 'history-suppression', 'relocated', 'frame-link',
  'file-history-delta', 'file-history-snapshot', 'tools-used', 'cost-state', 'worktree-state', 'derived-from', 'session-owner',
  'artifact-autoreact-ledger', 'artifact-comment-monitor', 'denial-counts',
]);
// 첨부 줄의 attachment.type 값. queued_command는 일하는 중에 친 사람 말이 붙는 첨부다.
const 알던첨부종류 = new Set([
  'queued_command', 'agent_listing_delta', 'auto_mode', 'auto_mode_exit', 'command_permissions', 'compact_file_reference', 'credential_org',
  'date', 'deferred_tools_delta', 'deferred_tools_record', 'edited_text_file', 'environment', 'file', 'hook_additional_context',
  'hook_cancelled', 'hook_non_blocking_error', 'hook_success', 'hook_system_message', 'instructions', 'invoked_skills',
  'mcp_instructions_delta', 'model', 'nested_memory', 'pdf_reference', 'plan_mode', 'plan_mode_exit', 'prompt_snapshot',
  'read_truncation_notice', 'remote_session_change', 'secondary_reminder_sent', 'session_context', 'session_cron_carry',
  'silent_turn_reminder', 'skill_listing', 'structured_output', 'task_reminder', 'task_status', 'thinking_drop', 'total_tokens_reminder',
]);
// 알던줄 파일(docs/회고/알던줄.jsonl, 시험은 SYNK_RETRO_KNOWN)의 한 줄 열쇠와, 그 파일로 더할 수 없는 이름(대화 줄과 사람 말이 붙는 첨부).
const 알던줄열쇠 = ['칸', '이름', '날', '근거', '누가'];
const 못가르칠이름 = new Set(['user', 'assistant', 'attachment', 'system', 'queued_command']);
const 알던줄최대바이트 = 1024 * 1024;
const 고침도구 = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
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

/**
 * 규칙에 맞는 폴더 바로 아래의 *.jsonl 기록들. 못오름 배열을 주면 목록에 올리지 못한 자리를 { 자리, 까닭 }으로 담는다. 읽지 못한
 * 기록 뿌리, 따라가지 못한 폴더 정션, 열지 못한 폴더, 크기를 읽지 못한 기록(끊긴 파일 연결)이다. 그런 자리의 기록은 목록에 없어
 * 대기가 어느 줄에도 세지 못하니, 대기가 그 수를 따로 드러내고 모르는 종류의 근거를 온전하지 않다고 본다. 이름까지 사라진 것
 * (뿌리가 아예 없거나, 목록을 읽은 뒤 지워진 폴더 · 기록)은 기록이 없는 것이라 담지 않는다.
 */
function 기록목록(뿌리, 규칙, 못오름 = null) {
  const 결과 = [];
  const 못 = (자리, e) => {
    if (!못오름) return;
    if (e && e.code === 'ENOENT') {
      // 따라간 끝이 없는 연결은 이름이 남아 있다(lstat이 된다). 이름까지 없으면 사라진 것이다.
      try { fs.lstatSync(자리); } catch (e2) { if (e2 && e2.code === 'ENOENT') return; }
    }
    못오름.push({ 자리, 까닭: 오류이름(e) });
  };
  let 폴더들;
  try { 폴더들 = fs.readdirSync(뿌리, { withFileTypes: true }); } catch (e) { 못(뿌리, e); return 결과; }
  for (const d of 폴더들) {
    if (!폴더맞음(d.name, 규칙)) continue;
    const 폴더 = path.join(뿌리, d.name);
    // 옛 워크트리 폴더는 D:\SYNK-claude-history\projects로 옮기고 정션으로 이어 둔 것이 많다(12-02 실측 147개). 연결도 따라간다.
    if (!d.isDirectory()) {
      if (!d.isSymbolicLink()) continue;
      try { if (!fs.statSync(폴더).isDirectory()) continue; } catch (e) { 못(폴더, e); continue; }
    }
    let 파일들;
    try { 파일들 = fs.readdirSync(폴더, { withFileTypes: true }); } catch (e) { 못(폴더, e); continue; }
    for (const f of 파일들) {
      // 기록 파일도 D:로 옮기고 연결만 남긴 것이 많다(12-02 메인 폴더 1,418개 가운데 1,231개). statSync가 연결을 따라간다.
      if (!(f.isFile() || f.isSymbolicLink()) || !f.name.endsWith('.jsonl')) continue;
      const 경로 = path.join(폴더, f.name);
      try {
        const st = fs.statSync(경로);
        if (!st.isFile()) continue;
        // 생긴ms: 기록이 생긴 시각(대기의 「조용하지 않아 건너뛴 기록」이 진행 기록에 넘긴 시각이 없을 때 쓴다). 못 읽는 파일 체계면 수정 · 바뀐 시각 가운데 이른 것.
        const 생긴ms = st.birthtimeMs > 0 ? st.birthtimeMs : Math.min(st.ctimeMs, st.mtimeMs);
        결과.push({ 경로, 세션: f.name.slice(0, -'.jsonl'.length), 폴더: d.name, 크기: st.size, mtimeMs: st.mtimeMs, 생긴ms });
      } catch (e) { 못(경로, e); }
    }
  }
  return 결과.sort((a, b) => a.경로.localeCompare(b.경로));
}

// Windows에서는 백신이나 색인기처럼 다른 프로세스가 파일을 잠깐 열고 있으면 이름 바꾸기와 지우기가 EPERM · EBUSY · EACCES로
// 실패한다. 그런 오류는 잠깐 쉬었다 몇 번 더 해 본다(모두 합쳐 0.2초 안쪽). 다른 오류와 끝내 실패한 오류는 그대로 던진다.
const 잠깐막힘 = new Set(['EPERM', 'EBUSY', 'EACCES']);
function 다시해보기(일, 번 = 5, 쉼ms = 40) {
  const 쉼 = new Int32Array(new SharedArrayBuffer(4));
  for (let i = 1; ; i += 1) {
    try { return 일(); } catch (e) {
      if (i >= 번 || !잠깐막힘.has(e && e.code)) throw e;
      Atomics.wait(쉼, 0, 0, 쉼ms);
    }
  }
}

/** 임시 파일에 쓴 뒤 이름을 바꾼다. 이름 바꾸기가 끝내 실패하면 임시 파일을 지우고 그 오류를 던진다(임시 파일이 쌓이지 않게). */
function 원자쓰기(경로, 값) {
  fs.mkdirSync(path.dirname(경로), { recursive: true });
  const 임시 = `${경로}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(임시, `${JSON.stringify(값, null, 2)}\n`, 'utf8');
  try {
    다시해보기(() => fs.renameSync(임시, 경로));
  } catch (e) {
    try { fs.unlinkSync(임시); } catch { /* 원래 오류를 던진다 */ }
    throw e;
  }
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
  try { 다시해보기(() => fs.unlinkSync(잠금)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
}

/** 진행 기록. 없으면 빈 기록, 깨졌으면 던진다(깨진 기록을 빈 것으로 덮어쓰지 않게). */
function 진행읽기(경로) {
  if (!fs.existsSync(경로)) return { 판: 1, 파일: {} };
  const o = JSON.parse(fs.readFileSync(경로, 'utf8').replace(/^\uFEFF/, ''));
  if (!o || typeof o !== 'object' || !o.파일 || typeof o.파일 !== 'object' || Array.isArray(o.파일)) throw Error(`${경로}: 파일 칸이 없다`);
  return o;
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

/**
 * fd의 [시작, 크기)를 조각으로 읽어 끝난 줄마다 할일(줄버퍼, 줄시작자리, 큼)을 부른다. 줄을 머리로 가르거나 버리지 않고 모두 넘긴다
 * (가르기는 줄가르기 한 길이다).
 * 줄최대(기본 64MB)를 넘는 줄은 담지 않고 할일(null, 줄시작자리, true)로 넘긴다. 그 줄은 종류를 가리지 않고 모르는 줄이 된다.
 * 줄버퍼는 부름 안에서만 쓴다(조각 안에서 시작하고 끝나는 줄은 복사하지 않은 조각이다).
 * 줄중간: 시작이 줄 가운데일 수 있으면 첫 줄바꿈까지 버린다. 돌려줌: 마지막 완결 줄 바로 뒤 자리(쓰는 중인 끝 줄은 넘기지도 세지도 않는다).
 * 지문: 객체를 주면 같은 읽기에서 [시작, 돌려준 자리)의 sha256을 지문.sha256에 넣는다(뽑기가 목록에 적고, 마침 --무인은 대기가
 *   셈과 함께 얻는다. 마침이 잠금 안에서 맞춰 본다).
 *   조각마다 마지막 줄바꿈까지 해시한 상태를 복사해 두면, 그 복사본이 곧 마지막 완결 줄까지의 해시다.
 */
function 줄훑기(fd, 시작, 크기, 할일, { 줄중간 = false, 조각바이트 = 기본조각바이트, 지문 = null, 줄최대 = 줄최대바이트 } = {}) {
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
  // 담음: 줄을 모으는 중. 큼: 줄최대를 넘어 더 모으지 않는 중. 버림: 줄중간으로 시작해 첫 줄바꿈까지 버리는 중.
  let 상태 = 줄중간 ? '버림' : '담음';
  let 조각들 = [];
  let 길이 = 0;
  const 비우기 = () => { 조각들 = []; 길이 = 0; };
  while (pos < 크기) {
    const n = fs.readSync(fd, buf, 0, Math.min(buf.length, 크기 - pos), pos);
    if (n <= 0) break;
    if (해시) {
      const 마지막 = buf.lastIndexOf(10, n - 1);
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
      if (e !== -1 && 상태 === '담음' && 길이 === 0) {
        // 이 조각 안에서 시작하고 끝나는 줄: 복사 없이 넘긴다.
        if (e - s > 줄최대) 할일(null, 줄시작, true);
        else 할일(buf.subarray(s, e), 줄시작, false);
      } else {
        const 끝 = e === -1 ? n : e;
        if (상태 === '담음') {
          if (길이 + (끝 - s) > 줄최대) { 비우기(); 상태 = '큼'; } else { 조각들.push(Buffer.from(buf.subarray(s, 끝))); 길이 += 끝 - s; }
        }
        if (e !== -1) {
          if (상태 === '담음') 할일(조각들.length === 1 ? 조각들[0] : Buffer.concat(조각들, 길이), 줄시작, false);
          else if (상태 === '큼') 할일(null, 줄시작, true);
        }
      }
      if (e === -1) break;
      끝바이트 = pos + e + 1;
      줄시작 = 끝바이트;
      상태 = '담음';
      비우기();
      s = e + 1;
    }
    pos += n;
  }
  지문넣기(끝바이트);
  return 끝바이트;
}

/** 글로 적힌 시각(ms). 글이 아니거나 읽지 못하면 NaN. */
function 글시각(v) {
  return typeof v === 'string' ? Date.parse(v) : NaN;
}

/**
 * 줄의 시각(ms). 대기(요약훑기)와 뽑기(세션훑기)가 모든 줄(사람 말, 걸러냄, 답, 건넌 사용자 줄, 모르는 줄, 표식 줄)에 함께 쓰는
 * 하나뿐인 함수다(12-03 GA6, 12-04 GA7).
 * 푼 줄(o)의 맨 위 timestamp → attachment.timestamp 차례로 읽고, 둘 다 없거나 풀지 못한 줄(o가 null)이면 NaN이다.
 * 줄 안쪽 다른 칸의 timestamp는 읽지 않는다: 옛 글을 품은 새 줄이 안쪽의 옛 시각 때문에 기간 밖으로 밀려 막힘이 풀리면 안 된다.
 * NaN이면 부르는 쪽이 그 줄을 --일수 안으로 쳐서 붙든다.
 * 앞 판은 사람 말과 걸러냄의 시각을 맨 위 timestamp로만 읽어, 시각이 attachment.timestamp에만 있는 대기열 첨부의 말이 14일을 넘겨도
 * 옛말로 세어지지 않고 「시각 없음」으로 보였다(12-04 검수 GA7. 실제 14일치의 사람 표식 줄 4,781개는 모두 맨 위 timestamp가 있었다).
 */
function 줄시각(o) {
  if (!객체인가(o)) return NaN;
  const t = 글시각(o.timestamp);
  if (Number.isFinite(t)) return t;
  return 객체인가(o.attachment) ? 글시각(o.attachment.timestamp) : NaN;
}

// 앱이 빗금 명령을 적을 때 쓰는 태그 셋.
const 명령태그들 = ['command-name', 'command-message', 'command-args'];

/**
 * 글 전체가 앱이 빗금 명령을 적는 꼴일 때만 「/이름 인자」 한 줄로 줄인다. 그 밖에는 글을 그대로 돌려준다(한 글자도 버리지 않는다).
 * 앱의 꼴: command-name 태그가 꼭 하나(이름은 비지 않고 <가 없다), command-message와 command-args 태그가 저마다 하나 이하이고,
 *   세 태그 밖에는 빈칸뿐이며, command-message의 글이 비었거나 이름과 같거나 이름에서 맨 앞 빗금 하나를 뗀 것과 같다.
 *   태그가 놓인 차례는 묻지 않는다. 글의 처음부터 「빈칸, 여는 태그, 그 태그를 닫는 첫 태그까지」를 차례로 읽으므로 인자 안에 든
 *   태그는 인자의 글로 남는다. 같은 태그가 두 번 나오거나 태그 밖에 다른 글자가 나오면 거기서 그만두고 글을 그대로 돌려준다
 *   (그래서 태그를 셋까지만 읽고, 닫지 않은 태그가 길게 이어진 글에서도 글 길이만큼만 본다).
 *   12-04 실제 14일치(사람 표식 줄 4,781개)에서 이 태그가 든 사람 줄 8개는 모두 「<command-message>이름</command-message>」 다음에
 *   「<command-name>/이름</command-name>」이 오는 꼴이었다(인자 태그 없음, 태그 밖 글 없음).
 * 사람이 본문에 <command-name>…</command-name>을 예시로 붙이고 다른 말을 함께 적으면 앱의 꼴이 아니라 통째로 실린다. 앞 판은 그 태그가
 *   글 어디에든 있으면 글 전체를 이름과 인자로 바꿔, 함께 적은 말이 발췌에서 빠지고도 말씀 하나로 세어 넘어갔다(12-04 검수 GA1).
 */
function 빗금명령정리(글) {
  if (!글.includes('<command-name>')) return 글;
  const 속 = {};
  const 빈칸꼴 = /\s*/y;
  for (let i = 0; ;) {
    빈칸꼴.lastIndex = i;
    빈칸꼴.exec(글);
    i = 빈칸꼴.lastIndex;
    if (i >= 글.length) break;
    const 태그 = 명령태그들.find((t) => 글.startsWith(`<${t}>`, i));
    if (!태그 || Object.hasOwn(속, 태그)) return 글;
    const 안시작 = i + 태그.length + 2;
    const 닫음 = 글.indexOf(`</${태그}>`, 안시작);
    if (닫음 < 0) return 글;
    속[태그] = 글.slice(안시작, 닫음).trim();
    i = 닫음 + 태그.length + 3;
  }
  const 이름 = 속['command-name'];
  if (!이름 || 이름.includes('<')) return 글;
  const 메시지 = 속['command-message'] || '';
  if (메시지 !== '' && 메시지 !== 이름 && 메시지 !== 이름.replace(/^\//, '')) return 글;
  const 인자 = 속['command-args'] || '';
  return `${이름}${인자 ? ` ${인자}` : ''}`;
}

/** 줄이 NUL과 빈칸 바이트뿐인가(12-03 실측: 멈춘 기록이 남긴 NUL만으로 된 줄 5개). 빈 줄처럼 넘긴다. */
function 빈바이트만(줄) {
  for (let i = 0; i < 줄.length; i += 1) {
    const c = 줄[i];
    if (c !== 0 && c !== 0x20 && c !== 0x09 && c !== 0x0d) return false;
  }
  return true;
}

function 객체인가(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

// 대기 · 뽑기 출력과 --json, 목록에 그대로 보여도 되는 이름 글: 흔한 이름 글자(영문자, 숫자, _ . : -)로만 된 40자 안쪽 글이고
// 비밀값 거르개가 건드리지 않는 글(GA5). 기록의 글은 이 규칙을 지난 이름만 밖으로 나간다.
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

/** 모르는 줄 · 덧칸 · 모드의 이름으로 보일 글: 칸이 없으면 「없음」, 이름글이면 그 글, 다른 글이면 「이름 꼴 아님」과 길이, 글이 아니면 값꼴. */
function 이름보기(v) {
  if (v === undefined) return '없음';
  if (이름글(v)) return v;
  if (typeof v === 'string') return `이름 꼴 아님(길이 ${v.length})`;
  return 값꼴(v);
}

/** 코드의 상수만으로 된 알던 목록(줄판정의 둘째 인자): { 종류: Set(맨 위 type), 첨부: Set(attachment.type) }. */
function 기본알던() {
  return { 종류: new Set([...알던기록종류, 'system']), 첨부: new Set(알던첨부종류) };
}

function 알던줄경로기본() {
  return process.env.SYNK_RETRO_KNOWN ? path.resolve(process.env.SYNK_RETRO_KNOWN) : path.join(__dirname, '..', 'docs', '회고', '알던줄.jsonl');
}

/** 오류에서 밖으로 내보낼 이름: code, 없으면 이름(name). 메시지 글은 싣지 않는다(기록 경로나 글이 섞일 수 있다). */
function 오류이름(e) {
  const v = e !== null && typeof e === 'object' ? (e.code || e.name) : undefined;
  return v === undefined || v === '' ? '알 수 없음' : 이름보기(v);
}

/**
 * 알던줄 파일(회고가 가르친 종류)을 읽는다. 한 줄이 { 칸: 'type' | 'attachment.type', 이름, 날: 'YYYY-MM-DD', 근거, 누가 } 하나다.
 * 받는 줄: JSON 객체이고 열쇠가 정확히 그 다섯이며, 이름이 이름글을 지나고, 근거(200자 안)와 누가(40자 안)가 줄바꿈 없는 비지 않은 글이다.
 *   더할 수 없는 이름(못가르칠이름)이거나 이 밖의 줄은 그 줄만 무시하고 무시한 수를 센다. 빈 줄은 건넌다.
 *   코드의 상수에 이미 있는 이름은 조용히 지나간다(가르친 수에도 무시한 수에도 들지 않는다). 같은 (칸, 이름)은 한 번으로 친다.
 * 파일이 없으면 더한 것 0개다(알리지 않는다). 읽다 오류가 나거나 1MB를 넘으면 더한 것 0개이고 못읽음에 까닭을 적는다(더 막는 쪽이다).
 * 돌려줌: { 경로, 쌍: [{ 칸, 이름 }](칸 · 이름 차례), 무시: 수, 못읽음: '' 또는 까닭 }.
 */
function 알던줄읽기(경로 = 알던줄경로기본()) {
  const 결과 = { 경로, 쌍: [], 무시: 0, 못읽음: '' };
  let 버퍼;
  try {
    if (fs.statSync(경로).size > 알던줄최대바이트) { 결과.못읽음 = '1MB 넘음'; return 결과; }
    버퍼 = fs.readFileSync(경로);
  } catch (e) {
    if (e && e.code === 'ENOENT') return 결과;
    결과.못읽음 = 오류이름(e);
    return 결과;
  }
  if (버퍼.length > 알던줄최대바이트) { 결과.못읽음 = '1MB 넘음'; return 결과; }
  const 기본 = 기본알던();
  const 본 = new Set();
  const 줄끝글자 = (v) => [...v].some((c) => c === '\r' || c === '\n' || c.charCodeAt(0) === 0x2028 || c.charCodeAt(0) === 0x2029);
  const 한줄글 = (v, 최대) => typeof v === 'string' && v.trim() !== '' && v.length <= 최대 && !줄끝글자(v);
  for (const 줄 of 버퍼.toString('utf8').replace(/^\uFEFF/, '').split('\n')) {
    if (!줄.trim()) continue;
    let o;
    try { o = JSON.parse(줄); } catch { 결과.무시 += 1; continue; }
    const 받음 = 객체인가(o)
      && Object.keys(o).length === 알던줄열쇠.length && 알던줄열쇠.every((k) => Object.prototype.hasOwnProperty.call(o, k))
      && (o.칸 === 'type' || o.칸 === 'attachment.type')
      && 이름글(o.이름) && !못가르칠이름.has(o.이름)
      && typeof o.날 === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.날)
      && 한줄글(o.근거, 200) && 한줄글(o.누가, 40);
    if (!받음) { 결과.무시 += 1; continue; }
    if ((o.칸 === 'type' ? 기본.종류 : 기본.첨부).has(o.이름)) continue;
    const 열쇠 = `${o.칸} ${o.이름}`;
    if (본.has(열쇠)) continue;
    본.add(열쇠);
    결과.쌍.push({ 칸: o.칸, 이름: o.이름 });
  }
  결과.쌍.sort((a, b) => (a.칸 < b.칸 ? -1 : a.칸 > b.칸 ? 1 : 0) || (a.이름 < b.이름 ? -1 : a.이름 > b.이름 ? 1 : 0));
  return 결과;
}

/**
 * 쓰는 알던 목록 = 코드의 상수 ∪ 알던줄 파일에서 받은 줄. 대기 · 뽑기 · 마침은 옵션 알던이 없을 때 이것을 한 번만 만들어
 * 그 실행 안의 모든 가르기(일꾼 스레드, 뽑기 --다음과 마침 --무인 안의 대기 포함)에 넘긴다.
 * 돌려줌: 알던 목록에 가르침(알던줄읽기의 결과)을 붙인 것.
 */
function 알던만들기(경로) {
  const 줄 = 알던줄읽기(경로 || 알던줄경로기본());
  const 알던 = 기본알던();
  for (const { 칸, 이름 } of 줄.쌍) (칸 === 'type' ? 알던.종류 : 알던.첨부).add(이름);
  알던.가르침 = 줄;
  return 알던;
}

/** 알던 목록에서 코드의 상수 밖에 더해진 (칸, 이름) 쌍(칸 · 이름 차례). 목록 파일과 대기의 「회고가 가르친 종류」에 쓴다. */
function 가르친쌍(알던) {
  const 기본 = 기본알던();
  const 쌍 = [
    ...[...알던.첨부].filter((x) => !기본.첨부.has(x)).sort().map((이름) => ({ 칸: 'attachment.type', 이름 })),
    ...[...알던.종류].filter((x) => !기본.종류.has(x)).sort().map((이름) => ({ 칸: 'type', 이름 })),
  ];
  return 쌍;
}

/** 알던 목록 → 일꾼 스레드와 캐시 지문에 쓰는 정렬한 배열 꼴. */
function 알던글(알던) {
  return { 종류: [...알던.종류].sort(), 첨부: [...알던.첨부].sort() };
}

function 알던풀기(x) {
  return { 종류: new Set(x.종류), 첨부: new Set(x.첨부) };
}

/** 알던 목록의 지문. 캐시 머리에 두고, 다르면 캐시를 버린다(목록이 바뀌면 같은 줄의 판정이 달라진다). */
function 알던지문(알던) {
  return crypto.createHash('sha256').update(JSON.stringify(알던글(알던)), 'utf8').digest('hex').slice(0, 16);
}

/** 사람 표식 네 자리(앱이 실제로 적는 자리). 자리 이름 → 섰는지. */
function 표식자리(o) {
  const a = 객체인가(o.attachment) ? o.attachment : null;
  return {
    origin: 객체인가(o.origin) && o.origin.kind === 'human',
    turnOrigin: o.turnOrigin === 'human',
    'attachment.origin': a !== null && 객체인가(a.origin) && a.origin.kind === 'human',
    'attachment.humanTurn': a !== null && a.humanTurn === true,
  };
}

/**
 * 글에서 「여는 글부터 그 뒤 첫 닫는 글까지」 토막을 앞에서부터 겹치지 않게 모두 걷어 낸 글.
 * 닫는 글이 더 없으면 거기서 그만둔다(그 뒤의 여는 글은 짝이 없어 그대로 남는다). 걷을 토막이 없으면 받은 글을 그대로 돌려준다.
 * 앞 판의 정규식(여는 글, 가장 짧은 아무 글, 닫는 글)과 결과가 같다. 정규식은 닫지 않은 여는 글마다 글 끝까지 닫는 글을 찾아, 그런
 * 여는 글이 2만 개인 34만 자 글에 4초가 걸리고 글이 길어지면 그 제곱으로 늘었다. 이 함수는 글 길이만큼만 본다(12-04 재 봄:
 * 같은 글에 1ms 미만, 조각을 마구 이은 글 20만 개에서 정규식과 결과가 모두 같음).
 */
function 토막걷기(글, 여는, 닫는) {
  let i = 글.indexOf(여는);
  if (i < 0) return 글;
  const 남긴 = [];
  let 앞 = 0;
  while (i >= 0) {
    const j = 글.indexOf(닫는, i + 여는.length);
    if (j < 0) break;
    남긴.push(글.slice(앞, i));
    앞 = j + 닫는.length;
    i = 글.indexOf(여는, 앞);
  }
  if (앞 === 0) return 글;
  남긴.push(글.slice(앞));
  return 남긴.join('');
}

/**
 * 알던 꼴의 사람 줄 후보의 글에서 알림 태그를 걷고 빗금 명령을 정리한다.
 * 돌려줌: { 말: { 글, 그림 } } 또는 { 까닭 }(걸러냄: 빈 글 · 대신 쓴 머리 · 자동말).
 */
function 내용거르기(글, 그림) {
  let s = 토막걷기(토막걷기(글, '<system-reminder>', '</system-reminder>'), '<task-notification>', '</task-notification>')
    .replace(/<artifact-content-authored-by-others\s*\/>/g, '')
    .trim();
  s = 빗금명령정리(s).trim();
  if (!s && !그림) return { 까닭: '빈 글' };
  if (대신쓴머리.test(s)) return { 까닭: '대신 쓴 머리' };
  if (!그림 && 자동말.test(s)) return { 까닭: '자동말' };
  return { 말: { 글: s, 그림 } };
}

function 모름판(o, 까닭, 이름, 표식) {
  return { 종류: '모름', o, 까닭, 이름, 표식 };
}

/**
 * 제 자리 origin의 kind가 human인 사용자 줄 · 대기열 첨부(사람 줄 후보)를 가른다.
 * 알던 꼴: 맨 위 isSidechain이 false거나 없고, isMeta와 isCompactSummary가 없거나 false이고, 본문(사용자 줄은 message.content, 첨부는
 *   attachment.prompt)이 글이거나 블록이 모두 text(text 값이 글) · image · document인 배열이다. 어긋나면 모르는 줄(까닭 꼴, 이름은 어긋난
 *   칸이나 블록 type)이다. 알던 꼴이면 내용거르기로 사람 말이나 걸러냄이 된다.
 * origin에 kind 말고 다른 칸이 붙어도(덧칸), 첨부의 commandMode가 prompt가 아니어도(모드) 말씀으로 뽑고 그 이름만 함께 돌려준다.
 */
function 후보판정(o, 사용자줄, 원, 표식) {
  const 꼴 = (이름) => 모름판(o, '꼴', 이름, 표식);
  if (o.isSidechain !== undefined && o.isSidechain !== false) return 꼴('isSidechain');
  if (o.isMeta !== undefined && o.isMeta !== false) return 꼴('isMeta');
  if (o.isCompactSummary !== undefined && o.isCompactSummary !== false) return 꼴('isCompactSummary');
  let 본문;
  const 본문이름 = 사용자줄 ? 'content' : 'prompt';
  if (사용자줄) {
    if (!객체인가(o.message)) return 꼴('message');
    본문 = o.message.content;
  } else 본문 = o.attachment.prompt;
  let 글 = '';
  let 그림 = 0;
  if (typeof 본문 === 'string') 글 = 본문;
  else if (Array.isArray(본문)) {
    const 글들 = [];
    for (const b of 본문) {
      if (!객체인가(b)) return 꼴(본문이름);
      if (b.type === 'text') {
        if (typeof b.text !== 'string') return 꼴('text');
        글들.push(b.text);
      } else if (b.type === 'image') 그림 += 1;
      else if (b.type === 'document') 글들.push('[첨부 문서]');
      else return 꼴(이름보기(b.type));
    }
    글 = 글들.join('\n');
  } else return 꼴(본문이름);
  const 덧칸 = Object.keys(원).filter((k) => k !== 'kind').map(이름보기);
  const 모드 = 사용자줄 || o.attachment.commandMode === 'prompt' ? null : 이름보기(o.attachment.commandMode);
  const 걸러 = 내용거르기(글, 그림);
  if (걸러.까닭) return { 종류: '걸러냄', o, 까닭: 걸러.까닭, 덧칸, 모드, 표식 };
  return { 종류: '사람말', o, 말: 걸러.말, 덧칸, 모드, 표식 };
}

/**
 * 푼 줄 하나를 가른다. 대기(요약훑기, 캐시로 이어 훑기와 일꾼 스레드 포함), 뽑기(세션훑기), 마침 --무인이 함께 쓰는 하나뿐인 판정이다.
 * 줄 사이에 상태를 두지 않아 같은 줄은 어디서 읽어도 같은 판정이다. 알던: 기본알던() 꼴의 알던 목록.
 * 사람 표식은 네 자리다(표식자리): 맨 위 origin.kind가 human, 맨 위 turnOrigin이 human, attachment.origin.kind가 human,
 *   attachment.humanTurn이 true. 표식이 선 줄은 조용히 지나가지 않는다. 말씀으로 뽑히거나, 걸러냄으로 세어지거나, 모르는 줄이다.
 * 차례(12-03 설계 검토 물음 2):
 *   1) 객체가 아니면 모르는 줄(깨짐). 빈 줄 · 풀리지 않는 줄 · 줄최대를 넘는 줄은 줄가르기가 먼저 가른다.
 *   2) 사용자 줄(type user)도 대기열 첨부(type attachment, attachment.type queued_command)도 아닌 줄: 표식이 서면 모르는 줄(표식, 이름은
 *      type, 첨부면 attachment.type). 아니면 assistant는 답, attachment는 알던 첨부 종류면 건넘이고 아니면 모르는 줄(첨부), 그 밖의 type은
 *      알던 종류면 건넘이고 아니면 모르는 줄(종류).
 *   3) 제 자리 origin(사용자 줄은 맨 위 origin, 첨부는 attachment.origin)의 kind가 human이면 후보판정.
 *   4) 제 자리 origin이 없거나 kind가 task-notification · peer면 건넘. 다만 다른 표식(사용자 줄: turnOrigin · attachment.origin ·
 *      attachment.humanTurn, 첨부: attachment.humanTurn · 맨 위 origin · 맨 위 turnOrigin)이 서면 모르는 줄(표식, 이름은 선 자리).
 *      origin 없는 사용자 줄이 압축 요약(isCompactSummary true)이면 turnOrigin human만은 건넌다.
 *   5) 그 밖의 origin(처음 보는 kind, 객체가 아닌 값)은 모르는 줄(원, 이름은 kind가 이름글일 때만).
 * 돌려줌(종류 다섯): 모두 { 종류, o, 표식(네 자리 가운데 하나라도 섰는지) }에 더해
 *   '사람말': 말 { 글, 그림 }, 덧칸 [이름], 모드(이름 또는 null). '걸러냄': 까닭, 덧칸, 모드. '답'. '건넘'.
 *   '모름': 까닭(깨짐 · 큼 · 표식 · 꼴 · 원 · 첨부 · 종류), 이름. 까닭과 이름은 정해진 낱말과 이름보기를 지난 값뿐이다(기록의 글을 싣지 않는다).
 */
function 줄판정(o, 알던 = 기본알던()) {
  if (!객체인가(o)) return 모름판(null, '깨짐', '', false);
  const 자리 = 표식자리(o);
  const 표식 = Object.values(자리).some(Boolean);
  const T = o.type;
  const a = 객체인가(o.attachment) ? o.attachment : null;
  const 사용자줄 = T === 'user';
  const 대기열 = T === 'attachment' && a !== null && a.type === 'queued_command';
  if (!사용자줄 && !대기열) {
    if (표식) return 모름판(o, '표식', 이름보기(T === 'attachment' ? (a ? a.type : undefined) : T), 표식);
    if (T === 'assistant') return { 종류: '답', o, 표식 };
    if (T === 'attachment') {
      const k = a ? a.type : undefined;
      return typeof k === 'string' && 알던.첨부.has(k) ? { 종류: '건넘', o, 표식 } : 모름판(o, '첨부', 이름보기(k), 표식);
    }
    return typeof T === 'string' && 알던.종류.has(T) ? { 종류: '건넘', o, 표식 } : 모름판(o, '종류', 이름보기(T), 표식);
  }
  const 원 = 사용자줄 ? o.origin : a.origin;
  if (객체인가(원) && 원.kind === 'human') return 후보판정(o, 사용자줄, 원, 표식);
  if (원 === undefined || (객체인가(원) && 사람아닌종류.has(원.kind))) {
    const 다른 = 사용자줄 ? ['turnOrigin', 'attachment.origin', 'attachment.humanTurn'] : ['attachment.humanTurn', 'origin', 'turnOrigin'];
    const 압축요약 = 사용자줄 && 원 === undefined && o.isCompactSummary === true;
    const 선 = 다른.find((k) => 자리[k] && !(압축요약 && k === 'turnOrigin'));
    return 선 ? 모름판(o, '표식', 선, 표식) : { 종류: '건넘', o, 표식 };
  }
  return 모름판(o, '원', 객체인가(원) && 이름글(원.kind) ? 원.kind : '', 표식);
}

/**
 * 줄훑기가 넘긴 줄 하나를 푼 값으로 바꿔 줄판정에 넘긴다(바이트로는 가르지 않는다).
 * 큼(줄최대를 넘는 줄)은 모르는 줄(큼), 빈 줄과 NUL · 빈칸뿐인 줄은 건넘, JSON으로 풀리지 않는 줄은 모르는 줄(깨짐)이다.
 * 그 밖에는 JSON.parse 한 번으로 푼 값을 줄판정(o, 알던)이 가른다(겹친 열쇠, 이스케이프된 열쇠, 열쇠 차례, 띄어 쓴 줄이 모두
 * JSON.parse의 답 하나로 정해진다).
 */
function 줄가르기(줄, 알던 = 기본알던(), 큼 = false) {
  if (큼 || !줄) return 모름판(null, '큼', '', false);
  if (빈바이트만(줄)) return { 종류: '건넘', o: null, 표식: false };
  // 올바른 UTF-8이 아닌 줄은 깨진 줄이다. 그대로 글로 바꾸면 틀린 바이트가 U+FFFD로 바뀐 채 JSON으로 풀려, 열쇠 이름의 바이트 하나가
  // 깨진 줄(「origin」의 끝 바이트가 0xFF인 사용자 줄)이 사람 표식 없는 줄로 읽혀 무인으로 넘어갔다(12-04 검수 GA2).
  // 12-04 실제 14일치(줄 410만 개)에 올바른 UTF-8이 아닌 줄은 0개였다.
  if (!isUtf8(줄)) return 모름판(null, '깨짐', '', false);
  let o;
  try { o = JSON.parse(줄.toString('utf8')); } catch { return 모름판(null, '깨짐', '', false); }
  return 줄판정(o, 알던);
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

/**
 * 요약(캐시에 그대로 두는 [시작, 크기)의 셈). 칸마다 줄 하나의 판정만 보고 쌓는다.
 * 사람: 사람 말마다 [시각, 갈래 점수 다섯]. 걸러냄: [시각, 까닭]. 덧칸: 사람 말 · 걸러냄 줄의 origin에 kind 말고 붙은 칸마다 [시각, 이름].
 * 모드: commandMode가 prompt가 아닌 대기열 첨부(사람 말 · 걸러냄)마다 [시각, 이름].
 * 모름: 모르는 줄마다 [시각, 까닭, 이름, 줄시작자리]. 줄의 글이나 꼴은 담지 않는다. 앞 판은 종류마다 줄을 합친 꼴과 가장 긴 글의
 *   길이를 담아 가르칠 근거로 보였는데, 줄 하나(가장 긴 글의 줄)만 가리켜 같은 종류의 다른 줄에 든 사람 글을 놓치게 했고, 꼴이
 *   잘리는 자리에서 캐시로 이어 훑은 답과 처음부터 훑은 답이 달랐다(12-04 둘째 검수 GA3 · GA4). 그래서 근거를 줄이지 않고 자리를 모두 낸다.
 * 표식끝: 사람 표식이 선 줄의 가장 늦은 시각. 경로점: 고친 경로의 갈래 점수. 처음 · 끝: 시각. cwd: 작업 폴더.
 * 시각은 ms이고 못 읽었으면 null이다.
 */
function 빈요약() {
  return {
    사람: [], 걸러냄: [], 덧칸: [], 모드: [], 모름: [],
    표식끝: null, 경로점: [0, 0, 0, 0, 0], 처음: null, 끝: null, cwd: '',
  };
}

// 줄 사이에 상태를 두지 않는다(12-03 설계 검토 물음 1). 같은 말이 기록에 두 줄로 적히면 두 번 센다. 그래서 한 줄의 판정은
// 그 줄만 보고 정해지고, 대기가 센 수와 캐시로 이어 훑은 수와 뽑기가 실은 수가 구조로 같다. 합치기는 이어 붙이기뿐이다.
function 요약합치기(가, 나) {
  const 큰 = (x, y) => (x == null ? y : (y == null ? x : Math.max(x, y)));
  return {
    사람: [...가.사람, ...나.사람],
    걸러냄: [...가.걸러냄, ...나.걸러냄],
    덧칸: [...가.덧칸, ...나.덧칸],
    모드: [...가.모드, ...나.모드],
    모름: [...가.모름, ...나.모름],
    표식끝: 큰(가.표식끝, 나.표식끝),
    경로점: 점더하기([...가.경로점], 나.경로점),
    처음: 가.처음 == null ? 나.처음 : (나.처음 == null ? 가.처음 : Math.min(가.처음, 나.처음)),
    끝: 큰(가.끝, 나.끝),
    cwd: 나.cwd || 가.cwd,
  };
}

/**
 * [시작, 크기)를 훑어 요약(빈요약 주석)을 만든다. 줄마다 줄가르기 한 번(= 줄판정)으로 가르고 그 판정만 보고 센다.
 * 줄의 시각은 모두 줄시각 하나로 읽는다(사람 말 · 걸러냄 · 덧칸 · 모드 · 답 · 건넌 사용자 줄 · 모르는 줄 · 표식끝. 세션훑기와 같다).
 * 곁가지 답 줄(isSidechain true)은 판정은 답이지만 셈에 쓰지 않는다(세션훑기와 같다).
 * 옵션: 지문(참이면 같은 읽기에서 [시작, 끝바이트)의 sha256을 범위sha256으로 준다, 마침 --무인), 조각바이트, 알던, 줄최대.
 */
function 요약훑기(fd, 시작, 크기, 옵션 = {}) {
  const 요약 = 빈요약();
  const 알던 = 옵션.알던 || 기본알던();
  const 시각넣기 = (t) => {
    if (!Number.isFinite(t)) return;
    if (요약.처음 == null || t < 요약.처음) 요약.처음 = t;
    if (요약.끝 == null || t > 요약.끝) 요약.끝 = t;
  };
  const 칸시각 = (t) => (Number.isFinite(t) ? t : null);
  const 지문 = 옵션.지문 ? {} : null;
  const 끝바이트 = 줄훑기(fd, 시작, 크기, (줄, 줄시작, 큼) => {
    const 판 = 줄가르기(줄, 알던, 큼);
    const { o } = 판;
    const t = 줄시각(o);
    if (판.표식 && Number.isFinite(t) && (요약.표식끝 == null || t > 요약.표식끝)) 요약.표식끝 = t;
    if (판.종류 === '모름') {
      요약.모름.push([칸시각(t), 판.까닭, 판.이름, 줄시작]);
      return;
    }
    if (판.종류 === '건넘') { if (o && o.type === 'user') 시각넣기(t); return; }
    if (판.종류 === '답' && o.isSidechain === true) return;
    시각넣기(t);
    if (o.cwd) 요약.cwd = String(o.cwd);
    if (판.종류 === '답') {
      for (const p of 고친경로들(o)) 점더하기(요약.경로점, 갈래점수(p, 1, 1));
      return;
    }
    for (const 이름 of 판.덧칸) 요약.덧칸.push([칸시각(t), 이름]);
    if (판.모드 !== null) 요약.모드.push([칸시각(t), 판.모드]);
    if (판.종류 === '걸러냄') 요약.걸러냄.push([칸시각(t), 판.까닭]);
    else 요약.사람.push([칸시각(t), ...갈래점수(판.말.글, 2)]);
  }, { 조각바이트: 옵션.조각바이트, 지문, 줄최대: 옵션.줄최대 });
  return { 요약, 끝바이트, 범위sha256: 지문 ? 지문.sha256 : undefined };
}

/** 일감 하나를 훑는다. 공통: { 조각바이트, 알던, 줄최대 }(일꾼 스레드와 주 스레드가 같은 값을 쓴다). */
function 한기록훑기(j, 공통) {
  const fd = fs.openSync(j.경로, 'r');
  try { return 요약훑기(fd, j.시작, j.크기, { ...공통, 지문: j.지문 }); } finally { fs.closeSync(fd); }
}

/**
 * 일꾼 스레드: 받은 일감을 차례로 훑어 결과마다 포트로 보내고 신호를 올린다. 알던 목록은 일감과 함께 배열 꼴로 받는다.
 * 띄운도구: 이 스레드를 띄운 주 스레드의 도구 지문. 일꾼 스레드는 도구 파일을 다시 읽어 뜨므로, 도는 사이 파일이 바뀌면 주 스레드와
 *   다른 코드로 줄을 가르게 된다. 제 지문과 다르면 훑지 않고 일감마다 오류를 보내, 주 스레드가 제 코드로 직접 훑게 한다
 *   (한 번의 훑기 안에서 줄을 가르는 코드가 둘이 되지 않게). 훑은 답에는 제 지문을 실어 보낸다. 이 확인이 없는 옛 글로 뜬 일꾼의
 *   답도 받는 쪽(훑기모음)이 지문을 보고 버리게 하려는 것이다.
 */
function 일꾼돌기({ 일감, port, 신호, 조각바이트, 알던, 줄최대, 띄운도구 }) {
  const 공통 = { 조각바이트, 알던: 알던풀기(알던), 줄최대 };
  const 다른도구 = 띄운도구 !== 도구지문값;
  for (const j of 일감) {
    try {
      if (다른도구) throw Object.assign(Error('도구 파일이 바뀜'), { code: 'TOOL_CHANGED' });
      const r = 한기록훑기(j, 공통);
      // 답마다 이 스레드의 도구 지문을 싣는다. 받는 쪽(훑기모음)이 제 지문과 같은 답만 쓴다.
      port.postMessage({ 경로: j.경로, 요약: r.요약, 끝바이트: r.끝바이트, 범위sha256: r.범위sha256, 도구: 도구지문값 });
    } catch (e) {
      port.postMessage({ 경로: j.경로, 오류: 오류이름(e) });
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
 * 일감 [{ 경로, 시작, 크기, 지문 }]을 훑어 Map(경로 → { 요약, 끝바이트, 범위sha256 } 또는 { 오류: 이름 })을 준다. 동기 함수로 두려고
 * 일꾼 결과는 receiveMessageOnPort로 받고, 그사이 주 스레드는 Atomics.wait로 쉰다. 일꾼이 일꾼기다림ms(기본 3분) 넘게 소식이 없거나
 * (일꾼 스레드가 죽은 때도 이렇게 보인다) 실패한 일감은 주 스레드가 직접 훑고, 직접 훑다 오류가 난 일감은 { 오류 }로 둔다(못 읽은 기록).
 * 일꾼 스레드가 뜰 때 읽은 도구 파일이 주 스레드의 것과 다르면(도는 사이 도구가 바뀌었으면) 일꾼은 훑지 않고 일감마다 오류를 보내므로
 * 그 일감도 주 스레드가 직접 훑는다(일꾼돌기). 주 스레드도 답에 실린 도구 지문이 제 것과 같을 때만 그 답을 쓰고, 지문이 없거나 다른
 * 답은 버리고 직접 훑는다(일꾼 쪽 확인이 없는 글로 뜬 일꾼이 답해도 한 번의 훑기 안에서 줄을 가르는 코드는 하나다).
 * 옵션: 일꾼(수, 기본 코어-1과 4 가운데 작은 것, SYNK_RETRO_WORKERS), 일꾼문턱(바이트, 기본 64MB), 일꾼기다림ms, 조각바이트, 알던, 줄최대.
 * 중간저장(결과 Map을 받는 함수, 대기가 준다): 기록 하나가 끝날 때마다, 지난 저장에서 캐시간격ms(기본 15초)가 지났으면 부른다.
 *   훑는 도중에 죽어도(밤 회고의 시간 제한) 그때까지 훑은 셈이 캐시에 남게 하려는 것이다. 부르다 난 오류는 삼킨다.
 * 끊김흉내(시험용): 기록 하나가 끝날 때마다(중간저장 다음) 끝난 수를 받는다. 던지면 훑기를 멈추고 그 오류를 그대로 던진다.
 */
function 훑기모음(일감, 옵션 = {}, 통계 = {}) {
  const 결과 = new Map();
  통계.일꾼 = 0;
  통계.일꾼결과 = 0;
  통계.직접 = 0;
  통계.못읽음 = 0;
  통계.중간저장 = 0;
  const 간격 = Number.isFinite(옵션.캐시간격ms) && 옵션.캐시간격ms >= 0 ? 옵션.캐시간격ms : 15000;
  let 지난저장 = Date.now();
  let 끝난수 = 0;
  let 흉내오류 = null;
  const 끝남 = () => {
    끝난수 += 1;
    if (typeof 옵션.중간저장 === 'function' && Date.now() - 지난저장 >= 간격) {
      try { 옵션.중간저장(결과); 통계.중간저장 += 1; } catch { /* 캐시 실패로 대기를 깨지 않는다 */ }
      지난저장 = Date.now();
    }
    if (typeof 옵션.끊김흉내 === 'function') {
      try { 옵션.끊김흉내(끝난수); } catch (e) { 흉내오류 = e; throw e; }
    }
  };
  const 기다림 = Number.isFinite(옵션.일꾼기다림ms) && 옵션.일꾼기다림ms >= 0 ? 옵션.일꾼기다림ms : 180000;
  const 공통 = { 조각바이트: 옵션.조각바이트, 알던: 옵션.알던 || 기본알던(), 줄최대: 옵션.줄최대 };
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
        const w = new wt.Worker(__filename, {
          workerData: { 회고일꾼: true, 일감: m.일, port: port2, 신호, 조각바이트: 공통.조각바이트, 알던: 알던글(공통.알던), 줄최대: 공통.줄최대, 띄운도구: 도구지문값 },
          transferList: [port2],
        });
        w.unref();
        일꾼들.push({ w, port: port1 });
      }
      통계.일꾼 = 일꾼들.length;
      let 받음 = 0;
      let 마지막소식 = Date.now();
      while (받음 < 일감.length && Date.now() - 마지막소식 < 기다림) {
        const 본값 = Atomics.load(신호, 0);
        for (const x of 일꾼들) {
          for (let m = wt.receiveMessageOnPort(x.port); m; m = wt.receiveMessageOnPort(x.port)) {
            받음 += 1;
            마지막소식 = Date.now();
            // 제 지문과 같은 도구가 낸 답만 쓴다. 지문이 없거나 다른 답(바뀐 파일로 뜬 일꾼의 것)은 버리고 아래에서 직접 훑는다.
            if (!m.message.오류 && m.message.도구 === 도구지문값) {
              결과.set(m.message.경로, { 요약: m.message.요약, 끝바이트: m.message.끝바이트, 범위sha256: m.message.범위sha256 });
              통계.일꾼결과 += 1;
              끝남();
            }
          }
        }
        if (받음 < 일감.length) Atomics.wait(신호, 0, 본값, Math.min(1000, 기다림));
      }
    } catch (e) {
      if (흉내오류 && e === 흉내오류) throw e;
      /* 일꾼을 못 띄우면 아래에서 직접 훑는다 */
    } finally {
      for (const x of 일꾼들) { try { x.port.close(); x.w.terminate(); } catch { /* ignore */ } }
    }
  }
  for (const j of 일감) {
    if (결과.has(j.경로)) continue;
    let r;
    try {
      r = 한기록훑기(j, 공통);
    } catch (e) {
      // 못 읽은 기록은 그 기록만 빼고 나머지를 센다. 부르는 쪽(대기)이 못 읽은 기록으로 센다.
      결과.set(j.경로, { 오류: 오류이름(e) });
      통계.못읽음 += 1;
      continue;
    }
    결과.set(j.경로, r);
    통계.직접 += 1;
    끝남();
  }
  return 결과;
}

function 숫자옵션(v, 기본) {
  const n = Number(v);
  return v !== undefined && v !== null && v !== '' && Number.isFinite(n) && n >= 0 ? n : 기본;
}

/** 이름들을 Map으로 센다(__proto__ · constructor 같은 이름도 제 수로 센다). 돌려줌: [{ 이름, 수 }] 수가 많은 차례. */
function 이름세기(이름들) {
  const 셈 = new Map();
  for (const 이름 of 이름들) 셈.set(이름, (셈.get(이름) || 0) + 1);
  return [...셈].map(([이름, 수]) => ({ 이름, 수 })).sort((a, b) => (b.수 - a.수) || (a.이름 < b.이름 ? -1 : a.이름 > b.이름 ? 1 : 0));
}

/** [{ 까닭, 이름, 수 }] 여럿을 까닭과 이름으로 합쳐 센다(Map). 돌려줌: 같은 꼴, 까닭 차례(모름까닭글) 안에서 수가 많은 차례. */
function 까닭이름합치기(목록들) {
  const 셈 = new Map();
  for (const 목록 of 목록들) {
    for (const { 까닭, 이름, 수 } of 목록) {
      if (!셈.has(까닭)) 셈.set(까닭, new Map());
      const 안 = 셈.get(까닭);
      안.set(이름, (안.get(이름) || 0) + 수);
    }
  }
  const 차례 = Object.keys(모름까닭글);
  return [...셈].sort((a, b) => 차례.indexOf(a[0]) - 차례.indexOf(b[0]))
    .flatMap(([까닭, 안]) => [...안].map(([이름, 수]) => ({ 까닭, 이름, 수 }))
      .sort((a, b) => (b.수 - a.수) || (a.이름 < b.이름 ? -1 : a.이름 > b.이름 ? 1 : 0)));
}

/** 까닭별 수 → 「객체로 풀리지 않는 줄 1, …」(모름까닭글 차례). 대기 · 뽑기 출력과 마침의 건너뜀이 쓴다. */
function 까닭별글(모름까닭) {
  return Object.keys(모름까닭글).filter((k) => 모름까닭[k]).map((k) => `${모름까닭글[k]} ${모름까닭[k]}`).join(', ');
}

/** 까닭별 수 { 까닭: 수 }를 더한다(까닭은 모름까닭글의 열쇠뿐이라 평범한 객체에 센다). */
function 까닭수더하기(가, 나) {
  for (const [k, n] of Object.entries(나)) 가[k] = (가[k] || 0) + n;
  return 가;
}

/**
 * 요약의 모르는 줄 가운데 이후(ms)보다 오래되지 않은 줄(시각을 못 읽은 줄 포함)을 센다. 대기와 뽑기가 함께 쓴다.
 * 돌려줌: { 모름수, 모름까닭 { 까닭: 수 }, 모름이름 [{ 까닭, 이름, 수 }], 첫모름자리(바이트 또는 null), 첫모름시각(ms 또는 null) }.
 */
function 모름셈(모름, 이후) {
  const 안 = 모름.filter((x) => x[0] == null || x[0] >= 이후);
  const 모름까닭 = {};
  for (const x of 안) 모름까닭[x[1]] = (모름까닭[x[1]] || 0) + 1;
  const 모름이름 = 까닭이름합치기([안.map((x) => ({ 까닭: x[1], 이름: x[2], 수: 1 }))]);
  const 시각들 = 안.map((x) => x[0]).filter((t) => t != null);
  return {
    모름수: 안.length,
    모름까닭,
    모름이름,
    첫모름자리: 안.length ? 안.reduce((m, x) => Math.min(m, x[3]), Infinity) : null,
    첫모름시각: 시각들.length ? 시각들.reduce((m, t) => Math.min(m, t), Infinity) : null,
  };
}

/**
 * 캐시 파일. 판, 도구 지문, 알던 목록의 지문, 줄최대가 모두 같을 때만 그 파일 칸을 쓴다(다르면 같은 줄의 판정이 달라질 수 있다).
 * 도구 지문은 이 도구가 뜰 때 읽은 값(도구지문값)과 댄다. 도구가 한 글자라도 바뀌면 그 전의 캐시는 버린다.
 */
function 캐시읽기(경로, 알던지문값, 줄최대) {
  try {
    const o = JSON.parse(fs.readFileSync(경로, 'utf8'));
    return o && o.판 === 캐시판 && o.도구지문 === 도구지문값 && o.알던지문 === 알던지문값 && o.줄최대 === 줄최대 && 객체인가(o.파일) ? o.파일 : {};
  } catch { return {}; }
}

/** 이름별 수 목록 [{ 이름, 수 }] 여럿을 합친다(Map). 돌려줌: 같은 꼴, 수가 많은 차례. */
function 이름수합치기(목록들) {
  const 셈 = new Map();
  for (const 목록 of 목록들) for (const { 이름, 수 } of 목록) 셈.set(이름, (셈.get(이름) || 0) + 수);
  return [...셈].map(([이름, 수]) => ({ 이름, 수 })).sort((a, b) => (b.수 - a.수) || (a.이름 < b.이름 ? -1 : a.이름 > b.이름 ? 1 : 0));
}

/**
 * 대기 중인 기록을 센다. 옵션: 조용(시간), 일수, 현재ms, 기록뿌리, 폴더규칙, 진행경로, 조각바이트, 캐시쓰기(기본 true), 지문,
 * 알던(없으면 알던만들기로 코드의 상수와 알던줄 파일을 합친다), 알던줄(그 파일 경로), 줄최대(기본 64MB, 시험이 낮춘다),
 * 일꾼 · 일꾼문턱 · 일꾼기다림ms · 캐시간격ms · 끊김흉내(훑기모음).
 * 지문: 마침 --무인이 준다. 세션 줄마다 셈과 같은 읽기에서 얻은 [시작바이트, 끝바이트)의 sha256(범위sha256)을 적는다.
 *   캐시로 이어 훑은 앞부분은 이번 읽기에서 지문이 나오지 않으므로, 이때는 캐시의 셈을 쓰지 않고 시작부터 다시 훑는다.
 * 막힘: --일수 안의 모르는 줄(시각을 못 읽은 줄 포함)이 하나라도 있는 세션. 무인이 아니고, 뽑기가 고르지 않으며, 마침이 넘기지 않는다.
 * 캐시의 요약은 --일수와 상관없이 그 범위의 줄을 모두 담는다(기간은 셀 때만 거른다). 그래서 좁은 --일수로 쓴 캐시를 기본 대기가
 *   이어 써도 셈이 같다. 좁은 기간 밖이라 이번에 보지 않은 기록도 수정 시각이 기본 14일 안이면 앞 칸을 새 캐시에 그대로 옮긴다
 *   (14일보다 오래된 칸은 버린다).
 * 캐시쓰기가 false가 아니면 훑는 도중에도 캐시간격ms(기본 15초)마다 그때까지의 캐시를 쓴다(훑기모음의 중간저장). 도중의 칸은 끝에
 *   쓰는 칸과 꼴도 뜻도 같다(칸짓기). 도중에 끊기면 아무것도 돌려주지 않는다(반쯤 훑은 목록을 내지 않는다). 끊김흉내는 시험용이다.
 * 못 읽은 기록(열거나 훑다 오류가 난 기록)은 그 기록만 빼고 못읽음에 까닭(오류 code)과 함께 센다. 캐시에도 넣지 않는다.
 * 세션 줄의 작업폴더는 기록의 cwd를 한 줄로 고른 뒤 가린 값이다(캐시에는 가리기 전 값을 둔다).
 * 목록에 올리지 못한 자리(기록목록의 주석)는 못오름에 자리와 까닭으로 담는다. 그 자리의 기록은 세션에도 못읽음에도 없다.
 * 돌려줌: { 조용, 일수, 세션: [...차례대로], 합계, 드러냄, 모르는종류근거, 모르는종류, 못읽음, 못오름, 읽은바이트, 훑은파일, 훑기, 진행경로, ms }.
 *   드러냄과 모르는종류근거 · 모르는종류의 꼴은 아래 반환 주석에 있다.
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
  const 알던 = 옵션.알던 || 알던만들기(옵션.알던줄);
  const 줄최대 = Number.isInteger(옵션.줄최대) && 옵션.줄최대 > 0 ? 옵션.줄최대 : 줄최대바이트;
  const 지문값 = 알던지문(알던);
  const 캐시p = 캐시경로(진행p);
  const 캐시 = 캐시읽기(캐시p, 지문값, 줄최대);
  const 새캐시 = {};
  const 지문 = Boolean(옵션.지문);
  const 이후 = 지금 - 일수 * 일MS;
  const 조용선 = 지금 - 조용 * 시MS;
  const 날수 = (t) => Math.max(0, Math.floor((지금 - t) / 일MS));
  const 세션 = [];
  const 못읽음 = [];
  // 목록에 올리지 못한 자리(기록목록의 주석). 그 자리의 기록은 아래 어느 셈에도 들지 못한다.
  const 못오름 = [];
  // 조용하지 않아 이번에 건너뛴 기록 가운데 안 읽은 바이트가 있는 것의 수와, 그 가운데 가장 오래 못 읽은 날 수.
  const 안조용 = { 기록: 0, 가장오래날: null };
  let 읽은바이트 = 0;
  let 훑은파일 = 0;

  // 1) 기록마다 읽을 시작 자리와 캐시를 보고 새로 훑을 범위를 정한다.
  const 대상 = [];
  const 기본선 = 지금 - 기본일수 * 일MS;
  for (const f of 기록목록(뿌리, 규칙, 못오름)) {
    if (f.mtimeMs < 이후) {
      // 좁힌 --일수 밖이라 이번에 보지 않은 기록도 수정 시각이 기본 기간(14일) 안이면 앞 칸을 그대로 옮긴다(조용하지 않아
      // 건너뛴 기록과 같다). 누가 좁혀 들여다본 뒤의 기본 대기가 그 기록들을 처음부터 다시 훑지 않게. 14일보다 오래된 칸은 버린다.
      if (f.mtimeMs >= 기본선 && 캐시[f.경로]) 새캐시[f.경로] = 캐시[f.경로];
      continue;
    }
    // --조용 0은 조용한 시간을 따지지 않는다(파일 시각은 ms 아래 자리까지 있어 막 쓴 기록이 지금보다 늦게 찍히기도 한다).
    if (조용 > 0 && f.mtimeMs > 조용선) {
      if (캐시[f.경로]) 새캐시[f.경로] = 캐시[f.경로];
      // 기록을 열지 않고 센다. 목록의 크기가 진행 기록의 읽은 자리와 다르면 안 읽은 바이트가 있다(줄었으면 처음부터 다시 읽는다).
      // 날 수는 진행 기록에 그 기록을 넘긴 시각(마침시각)부터, 없으면 기록이 생긴 시각부터 센다.
      const 진 = 진행.파일[f.경로];
      const b = 진 ? Number(진.bytes) : 0;
      const 읽은자리 = Number.isFinite(b) && b > 0 ? b : 0;
      if (f.크기 > 0 && f.크기 !== 읽은자리) {
        안조용.기록 += 1;
        const 넘긴 = 진 ? 글시각(진.마침시각) : NaN;
        const 기준 = Number.isFinite(넘긴) ? 넘긴 : f.생긴ms;
        if (Number.isFinite(기준) && (안조용.가장오래날 == null || 날수(기준) > 안조용.가장오래날)) 안조용.가장오래날 = 날수(기준);
      }
      continue;
    }
    let fd;
    try { fd = fs.openSync(f.경로, 'r'); } catch (e) { 못읽음.push({ 세션: f.세션, 기록: f.경로, 까닭: 오류이름(e) }); continue; }
    try {
      const 크기 = fs.fstatSync(fd).size;
      const { 시작, 까닭 } = 시작자리(fd, 크기, 진행.파일[f.경로]);
      if (크기 <= 시작) continue;
      const c = 캐시[f.경로];
      // 앞 칸이 이 기록의 지금 시작 자리와 맞는가. 맞으면 그 끝부터 이어 훑는다(지문을 얻는 대기는 이어 훑지 않지만, 도중 저장에는
      // 맞는 앞 칸을 그대로 남긴다).
      const 칸맞음 = c && c.시작 === 시작 && Number.isInteger(c.끝바이트) && c.끝바이트 >= 시작 && c.끝바이트 <= 크기
        && (c.끝바이트 === 시작 || 바이트하나(fd, c.끝바이트 - 1) === 10) && c.요약;
      const 캐시맞음 = !지문 && 칸맞음;
      대상.push({
        f, 크기, 시작, 까닭, 앞요약: 캐시맞음 ? c.요약 : null, 훑을시작: 캐시맞음 ? c.끝바이트 : 시작,
        앞칸: 칸맞음 ? { 시작: c.시작, 끝바이트: c.끝바이트, 요약: c.요약 } : null,
      });
    } catch (e) {
      못읽음.push({ 세션: f.세션, 기록: f.경로, 까닭: 오류이름(e) });
    } finally { 닫기(fd); }
  }

  // 캐시 한 칸. 다 훑은 기록은 { 시작, 끝바이트, 요약 }(앞 캐시에서 이어 훑었으면 합친 요약)이고, 새로 훑을 것이 없던 기록은 앞 칸의
  // 셈 그대로다. 못 읽은 기록(결과가 없거나 오류)은 null이다(캐시에 넣지 않는다). 도중 저장과 끝 저장이 이 함수 하나를 쓴다.
  const 칸짓기 = (x, r) => {
    if (x.훑을시작 >= x.크기) return { 시작: x.시작, 끝바이트: x.훑을시작, 요약: x.앞요약 || 빈요약() };
    if (!r || r.오류) return null;
    return { 시작: x.시작, 끝바이트: r.끝바이트, 요약: x.앞요약 ? 요약합치기(x.앞요약, r.요약) : r.요약 };
  };
  const 캐시글 = (파일) => ({ 판: 캐시판, 도구지문: 도구지문값, 알던지문: 지문값, 줄최대, 설명: '회고뽑기 대기의 훑기 셈 저장. 지워도 된다.', 파일 });
  // 훑는 도중의 캐시: 1)에서 옮긴 칸, 다 훑은 기록의 칸, 아직 못 훑은 기록 가운데 앞 칸이 맞던 것의 앞 칸. 못 읽은 기록은 뺀다.
  const 중간저장 = (결과) => {
    const 파일 = { ...새캐시 };
    for (const x of 대상) {
      const 칸 = x.훑을시작 >= x.크기 || 결과.has(x.f.경로) ? 칸짓기(x, 결과.get(x.f.경로)) : x.앞칸;
      if (칸) 파일[x.f.경로] = 칸;
    }
    원자쓰기(캐시p, 캐시글(파일));
  };

  // 2) 새로 훑을 범위를 훑는다. 양이 많으면(첫 회차는 14일치 20GB를 넘는다) 일꾼 스레드 여럿이 나눠 읽는다.
  // 줄의 판정은 그 줄만 보므로 캐시에서 이어 훑어도 앞 범위에서 넘겨받을 상태가 없다.
  // 캐시를 쓰는 대기는 훑는 도중에도 캐시를 쓴다(훑기모음의 중간저장). 끊기면 아무것도 돌려주지 않고, 다시 돌리면 이어서 훑는다.
  const 일감 = 대상.filter((x) => x.훑을시작 < x.크기)
    .map((x) => ({ 경로: x.f.경로, 시작: x.훑을시작, 크기: x.크기, 지문 }));
  const 훑기통계 = {};
  const 훑음 = 훑기모음(일감, { ...옵션, 알던, 줄최대, 중간저장: 옵션.캐시쓰기 !== false ? 중간저장 : undefined }, 훑기통계);

  // 3) 앞 셈과 새 셈을 합쳐 세션 줄을 만든다.
  const 안 = (x) => x[0] == null || x[0] >= 이후;
  const ISO = (t) => (t != null ? new Date(t).toISOString() : null);
  // 모르는 종류((까닭, 이름))마다: --일수 안의 줄 수와 세션 수, 그 줄이 시작하는 자리 모두(자리, 기록마다 묶어 줄 차례로).
  // 지금 막고 있는 줄을 하나도 빼지 않고 낸다. 앞 판들은 줄 하나의 자리(처음 만난 줄, 그다음 판은 가장 긴 글의 줄)와 줄을 합친 꼴을
  // 근거로 보였는데, 어느 한 줄을 고르든 같은 종류의 다른 줄에 든 사람 글은 보이지 않았다(12-04 검수 GA6, 둘째 검수 GA3).
  const 모르는 = new Map();
  let 표식최근 = null;
  for (const x of 대상) {
    const { f, 크기, 시작, 까닭, 훑을시작 } = x;
    const r = 훑을시작 < 크기 ? 훑음.get(f.경로) : undefined;
    const 칸 = 칸짓기(x, r);
    if (!칸) { 못읽음.push({ 세션: f.세션, 기록: f.경로, 까닭: r ? r.오류 : '알 수 없음' }); continue; }
    if (r) {
      읽은바이트 += 크기 - 훑을시작;
      훑은파일 += 1;
    }
    const { 요약, 끝바이트 } = 칸;
    const 범위sha256 = r ? r.범위sha256 : undefined;
    새캐시[f.경로] = 칸;
    if (끝바이트 <= 시작) continue;
    // 사람 말 · 걸러냄 · 덧칸 · 모드 · 모르는 줄 모두 --일수 안의 것만 센다(시각을 못 읽은 줄은 안으로 친다).
    const 새말 = 요약.사람.filter(안);
    const 안걸러냄 = 요약.걸러냄.filter(안);
    const 걸러냄 = {};
    for (const [, k] of 안걸러냄) 걸러냄[k] = (걸러냄[k] || 0) + 1;
    for (const [t] of [...새말, ...안걸러냄]) if (t != null && (표식최근 == null || t > 표식최근)) 표식최근 = t;
    const 모름 = 모름셈(요약.모름, 이후);
    const 막힘 = 모름.모름수 > 0;
    // 요약.모름은 기록의 앞 줄부터 차례로 담겨 있다(요약훑기가 줄 차례로 넣고 요약합치기가 앞 범위 뒤에 뒤 범위를 잇는다).
    // 그래서 자리는 캐시로 이어 훑든 처음부터 훑든 같다(기록은 경로 차례, 한 기록 안에서는 줄 차례).
    for (const [, 까닭이, 이름, 줄시작] of 요약.모름.filter(안)) {
      const k = `${까닭이}\u0000${이름}`;
      let m = 모르는.get(k);
      if (!m) { m = { 까닭: 까닭이, 이름, 줄: 0, 세션: 0, 자리: [] }; 모르는.set(k, m); }
      m.줄 += 1;
      let 묶음 = m.자리[m.자리.length - 1];
      if (!묶음 || 묶음.기록 !== f.경로) {
        묶음 = { 기록: f.경로, 바이트: [] };
        m.자리.push(묶음);
        m.세션 += 1;
      }
      묶음.바이트.push(줄시작);
    }
    const 점 = [...요약.경로점];
    for (const x of 새말) 점더하기(점, x.slice(1));
    const 말시각 = 새말.map((x) => x[0]).filter((t) => t != null);
    세션.push({
      세션: f.세션,
      기록: f.경로,
      폴더: f.폴더,
      사람말수: 새말.length,
      옛말수: 요약.사람.length - 새말.length,
      걸러냄,
      // 막힌 세션은 아무것도 뽑지 않고 읽은 자리도 옮기지 않는다. 모르는 줄의 까닭별 수와 이름(이름보기를 지난 값)만 보인다.
      막힘,
      모름수: 모름.모름수,
      모름까닭: 모름.모름까닭,
      모름이름: 모름.모름이름,
      첫모름자리: 모름.첫모름자리,
      첫모름시각: ISO(모름.첫모름시각),
      덧칸: 이름세기(요약.덧칸.filter(안).map((x) => x[1])),
      모드: 이름세기(요약.모드.filter(안).map((x) => x[1])),
      표식끝: ISO(요약.표식끝),
      갈래: 갈래고르기(점),
      무인: !막힘 && 새말.length === 0,
      처음: ISO(요약.처음),
      끝: ISO(요약.끝),
      첫말: 말시각.length ? ISO(Math.min(...말시각)) : null,
      끝말: 말시각.length ? ISO(Math.max(...말시각)) : null,
      // 기록의 cwd다. 캐시에는 그대로 두고 밖으로 나가는 이 자리에서 한 줄로 고른 뒤 가린다.
      작업폴더: 요약.cwd ? 가린한줄(요약.cwd) : '',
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
  // 막히지 않고 사람 말이 있는 세션 → 막힌 세션 → 무인 차례다. 그 안에서는 영상 갈래 → 오래 기다린 것 → 세션 차례다.
  const 읽을것 = (x) => (x.막힘 ? 1 : (x.사람말수 > 0 ? 2 : 0));
  세션.sort((a, b) => (읽을것(b) - 읽을것(a))
    || (Number(b.갈래 === '영상') - Number(a.갈래 === '영상'))
    || (끝기준(a) - 끝기준(b))
    || a.세션.localeCompare(b.세션));

  if (옵션.캐시쓰기 !== false) {
    try {
      원자쓰기(캐시p, 캐시글(새캐시));
    } catch { /* 캐시 실패로 대기를 깨지 않는다 */ }
  }

  const 사람있음 = 세션.filter((x) => !x.막힘 && x.사람말수 > 0);
  const 막힌 = 세션.filter((x) => x.막힘);
  const 합 = (f) => 세션.reduce((n, x) => n + f(x), 0);
  const 걸러냄수 = (k) => 합((x) => x.걸러냄[k] || 0);
  const 막힌첫시각 = 막힌.map((x) => 글시각(x.첫모름시각)).filter(Number.isFinite);
  const 모름줄 = 막힌.reduce((n, x) => n + x.모름수, 0);
  const 모름까닭 = 막힌.reduce((m, x) => 까닭수더하기(m, x.모름까닭), {});
  const 모름이름 = 까닭이름합치기(막힌.map((x) => x.모름이름));
  const 가르침 = 알던.가르침 || { 경로: '', 무시: 0, 못읽음: '' };
  const 쌍 = 가르친쌍(알던);
  const 표식 = { 말씀: 합((x) => x.사람말수), 자동말: 걸러냄수('자동말'), 지시문: 걸러냄수('대신 쓴 머리'), 빈글: 걸러냄수('빈 글') };
  const 까닭차례 = Object.keys(모름까닭글);
  // 모르는 종류의 자리가 기간 안에서 막고 있는 줄을 모두 담았는가(아래 반환 주석의 모르는종류근거).
  const 근거온전 = 안조용.기록 === 0 && 못읽음.length === 0 && 못오름.length === 0 && 일수 >= 기본일수;
  return {
    조용,
    일수,
    세션,
    합계: {
      대기: 세션.length,
      사람있음: 사람있음.length,
      영상: 사람있음.filter((x) => x.갈래 === '영상').length,
      무인: 세션.filter((x) => x.무인).length,
      막힘: 막힌.length,
      모름줄,
      모름까닭,
      모름이름,
      사람말: 사람있음.reduce((n, x) => n + x.사람말수, 0),
      안읽은바이트: 세션.reduce((n, x) => n + x.안읽은바이트, 0),
      못읽음: 못읽음.length,
    },
    // 합계 아래에 한 줄씩 드러내는 값(사람이 읽는 출력과 같은 값이다). 모두 --일수 안의 것만 센다.
    // 표식: 사람 표식이 선 줄 가운데 말씀 · 자동말 · 지시문(대신 쓴 머리) · 빈 글의 수와 그 합(수), 가장 최근 것의 시각(최근, ISO).
    // 막힘: 막힌 세션 수, 모르는 줄 수와 까닭별 수, 이름별 수, 가장 오래 막힌 날 수(가장오래날, 시각 있는 모르는 줄이 없으면 null).
    // 옛말: --일수를 넘겨 읽지 않고 넘기는 사람 말 수(옛말만 남아 무인이 된 세션의 것까지 모든 세션의 옛말수 합).
    // 안조용: 조용하지 않아 건너뛴 기록 가운데 안 읽은 바이트가 있는 것의 수(기록)와 가장 오래 못 읽은 날 수(가장오래날 또는 null).
    // 못읽음: 읽지 못한 기록 수(목록은 반환의 못읽음). 못오름: 목록에 올리지 못한 자리 수(목록은 반환의 못오름. 끊긴 정션 · 연결,
    //   열지 못한 폴더). 가르침: 회고가 가르친 종류(쌍 [{ 칸, 이름 }]), 알던줄 파일에서 무시한 줄 수,
    //   그 파일을 읽지 못한 까닭(못읽음, 읽었거나 없으면 ''). 덧칸 · 모드: [{ 이름, 수 }].
    드러냄: {
      표식: { 수: 표식.말씀 + 표식.자동말 + 표식.지시문 + 표식.빈글, ...표식, 최근: ISO(표식최근) },
      막힘: {
        세션: 막힌.length, 줄: 모름줄, 까닭: 모름까닭, 이름: 모름이름,
        가장오래날: 막힌첫시각.length ? 날수(Math.min(...막힌첫시각)) : null,
      },
      옛말: 합((x) => x.옛말수),
      안조용,
      못읽음: 못읽음.length,
      못오름: 못오름.length,
      가르침: { 수: 쌍.length, 쌍, 무시: 가르침.무시 || 0, 못읽음: 가르침.못읽음 || '', 경로: 가르침.경로 || '' },
      덧칸: 이름수합치기(세션.map((x) => x.덧칸)),
      모드: 이름수합치기(세션.map((x) => x.모드)),
    },
    // 모르는종류근거: 아래 모르는종류의 자리가 기간 안에서 막고 있는 줄을 모두 담았는가. 이번 대기가 열지 않은 기록에도 같은 종류의
    //   줄이 있을 수 있다. 조용하지 않아 열지 않은 기록(안 읽은 바이트가 있는 것)도 읽지 못한 기록도 목록에 올리지 못한 자리도 없고
    //   --일수가 기본 14일 이상일 때만 온전이 참이다. 참이 아니면 자리를 내지 않는다(null). 열지 않은 기록의 줄을 못 본 채 가르치지
    //   않게 하려는 것이다. --조용 0이면 조용한 시간을 따지지 않고 기간 안의 기록을 모두 훑으므로 조용하지않은기록이 0이다.
    모르는종류근거: { 온전: 근거온전, 조용하지않은기록: 안조용.기록, 못읽은기록: 못읽음.length, 목록에못오른자리: 못오름.length, 일수 },
    // 모르는 종류마다 { 까닭, 이름, 줄, 세션, 자리 }. 값은 싣지 않는다(수, 이름보기를 지난 이름, 자리뿐).
    //   줄 · 세션: 이번에 훑은 기록의 --일수 안(시각을 못 읽은 줄 포함) 그 종류 줄 수와 그런 줄이 있는 세션 수.
    //   자리 [{ 기록, 바이트: [줄 시작 자리…] }]: 근거가 온전할 때만 낸다(아니면 null). 기간 안의 그 종류 줄이 시작하는 자리 모두다.
    //     기록마다 한 묶음이고(기록은 훑는 차례, 곧 경로 차례), 묶음 안의 바이트는 그 기록의 앞 줄부터다. 묶음 수는 세션과 같고
    //     바이트 수의 합은 줄과 같다.
    모르는종류: [...모르는.values()]
      .sort((a, b) => (까닭차례.indexOf(a.까닭) - 까닭차례.indexOf(b.까닭)) || (b.줄 - a.줄) || (a.이름 < b.이름 ? -1 : a.이름 > b.이름 ? 1 : 0))
      .map((x) => (근거온전 ? x : { ...x, 자리: null })),
    못읽음,
    못오름,
    읽은바이트,
    훑은파일,
    훑기: 훑기통계,
    진행경로: 진행p,
    ms: Date.now() - 시작시각,
  };
}

// ── 뽑기: 발췌 짓기 ───────────────────────────────────────────────────────

// 줄바꿈 글자: \r, \n, U+2028, U+2029. 가리는 식에서 값 자리로 넘어가는 빈칸은 이 글자를 넘지 않는다(값이 다음 줄로 넘어가
// 다음 줄의 말씀을 지우거나 두 줄을 한 줄로 잇지 않게). 발췌의 줄도 이 넷으로 가른다(인용 · 문지난글).
// U+2028 · U+2029는 글자 코드로 짓는다(소스에 그 글자를 그대로 두면 정규식 글자가 줄바꿈이 된다).
const 줄끝글자 = String.fromCharCode(0x2028, 0x2029);
const 줄바꿈묶음 = `\\r\\n${줄끝글자}`;
const 줄나눔꼴 = new RegExp(`\\r\\n|[${줄바꿈묶음}]`);
const 줄바꿈있음 = new RegExp(`[${줄바꿈묶음}]`);
// 줄을 넘지 않는 빈칸 한 글자.
const 가로빈칸 = `[^\\S${줄바꿈묶음}]`;
// 전화번호의 마디 사이(줄표 · 점 · 줄을 넘지 않는 빈칸 한 글자).
const 전화사이 = `(?:[-.]|${가로빈칸})?`;
// ── 열쇠와 값 식(password=… · "token": "…" · 비밀번호: … 꼴) ──
// 열쇠 쪽: 열쇠 낱말, 붙은 따옴표, 쌍점이나 등호, 그 앞뒤의 줄을 넘지 않는 빈칸. 값은 열쇠값범위가 열쇠마다 따로 읽는다.
// 영문 열쇠 낱말은 앞에 영문자 · 밑줄 묶음이 붙어도 잡는다(MY_API_KEY, x_token). 맞춰 보기 시작하는 자리는 그 묶음의 첫 글자
// 하나뿐이다. 묶음 바로 앞이 한글이면 묶음 안에 밑줄이 있을 때만 잡는다(「한글token=」은 두고 「한글my_token=」은 잡는다).
// 「영문자나 한글 뒤가 아닌 모든 자리에서 시작」으로 적으면 같은 것을 잡지만, 밑줄이 길게 이어진 묶음에서 밑줄마다 묶음 끝까지
// 다시 훑어 길이의 제곱으로 느려진다(20만 자에 20초).
const 영문열쇠낱말 = '(?:api[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|secret|password|passwd|token)';
const 한글열쇠낱말 = '(?:pwd|비밀번호|비번|암호|토큰|api키)';
const 열쇠꼬리 = `["']?${가로빈칸}*[:=]${가로빈칸}*`;
const 열쇠자리식 = new RegExp(`(?:(?:(?<![A-Za-z_가-힣])[A-Za-z_]*|(?<=[가-힣])[A-Za-z]*_[A-Za-z_]*)${영문열쇠낱말}|(?<![A-Za-z가-힣])${한글열쇠낱말})${열쇠꼬리}`, 'gi');
// 앞 글자를 보지 않는 같은 식. 값의 꼴만으로 알아보는 식(값꼴식 · 번호식: 키 · 토큰 · PEM · bearer · 메일 · 전화 · 주민번호)이 알아본
// 값이 끝나는 자리에서만 맞춰 본다(열쇠자리들). 그 값이 [지움] · [메일] · [전화]로 바뀌면 바로 뒤에 붙여 쓴 열쇠(ghp_…토큰: 값)의
// 앞 글자가 ]가 되어 열쇠로 읽힌다. 바뀐 뒤를 기다리면 그 사이에 다른 식의 넓은 범위(주소의 ?token=…이 빈칸 앞까지 지우는 값,
// 앞 열쇠의 이어 읽은 따옴표 값)가 그 열쇠 글자를 먼저 지워 값이 남는다. 그래서 바뀌기 전에 읽는다.
const 붙은열쇠식 = new RegExp(`(?:[A-Za-z_]*${영문열쇠낱말}|${한글열쇠낱말})${열쇠꼬리}`, 'yi');
// 붙은열쇠식에서 영문자 · 밑줄 묶음 없이 맞는 갈래만 적은 식과, 그 묶음이 어디서 끝나는지 재는 식(열쇠자리들이 쓴다).
const 붙은한글열쇠식 = new RegExp(`${한글열쇠낱말}${열쇠꼬리}`, 'yi');
const 영문묶음식 = /[A-Za-z_]*/y;
// 값: 따옴표 안(줄을 넘지 않는다), 또는 빈칸 · 쉼표 · 쌍반점 · 닫는 괄호 앞까지의 덩어리. 덩어리 안의 [ … ]는 한 묶음으로 먹는다
// (값 자리에 [전화] · [메일] · 대괄호 값이 와도 반쯤 먹어 [지움]]을 남기지 않게).
// 따옴표 값은 세 차례로 읽는다(큰따옴표와 작은따옴표가 같다).
//   1) 역빗금이 다음 한 글자를 값의 일부로 만든다고 보고 닫는 따옴표까지("a\"b c"는 통째로 값이다. JSON 글의 읽기다).
//   2) 그렇게 읽어 그 줄에서 닫히지 않으면 역빗금을 모르는 채로 첫 따옴표까지("C:\my dir\"처럼 역빗금으로 끝나는 값).
//   3) 따옴표가 그 줄에서 닫히지 않으면 덩어리로(빈칸 앞까지. 닫히지 않은 따옴표 값의 빈칸 뒤는 알아보지 못한다. 한계다).
// 1)이 닫히면 그 자리는 역빗금을 모르는 읽기(첫 따옴표)가 닫히는 자리와 같거나 더 뒤다. 그래서 열쇠 하나의 값은 두 읽기 가운데
// 더 멀리 닫히는 쪽까지다. 두 갈래 모두 한 글자를 읽는 길이 하나뿐이라(역빗금이면 둘째 갈래, 아니면 첫째 갈래) 되짚으며 느려지지 않는다.
// 닫는 따옴표 바로 뒤에 따옴표가 또 오면 그 조각도 같은 값으로 이어 읽는다(열쇠값범위). 따옴표를 겹쳐 적어 따옴표 글자를 나타내는
// 글('it''s …' 꼴의 YAML · SQL · PowerShell), 세 겹 따옴표("""…"""), 셸의 이어 붙인 조각('a b'"c d")에서 첫 조각만 지우고 뒤가 남지
// 않게 하려는 것이다. 닫는 따옴표 바로 뒤의 역빗금 + 따옴표 한 쌍도 값에 든 따옴표 글자로 보고 잇는다(셸에서 작은따옴표 값에
// 작은따옴표를 넣는 'a'\''b' 꼴과 "a"\""b" 꼴. 그 뒤에 따옴표 조각이 오면 이어서 읽는다). 따옴표 조각 뒤에 그 밖의 글자가 붙으면
// 거기서는 잇지 않는다("1234"로 같은 말의 조사를 지우지 않는다. 붙여 쓴 글자와 PowerShell의 역따옴표 따옴표는 한계다).
// 열쇠가 그 줄에서 같은 종류의 열린 따옴표 안에 있을 때도 그 따옴표 조각은 잇지 않는다(바깥따옴표안). 따옴표로 싼 명령 안의 열쇠
// ("export DB_PASSWORD='값'")에서 값 바로 뒤의 큰따옴표는 조각을 여는 것이 아니라 명령을 닫는 것이다.
const 따옴표값 = (q) => `${q}(?:[^${q}\\\\${줄바꿈묶음}]|\\\\[^${줄바꿈묶음}])*${q}|${q}[^${q}${줄바꿈묶음}]*${q}`;
const 큰따옴표값식 = new RegExp(따옴표값('"'), 'y');
const 작은따옴표값식 = new RegExp(따옴표값("'"), 'y');
const 덩어리값식 = /(?:\[[^[\]\s,;)}]*\]?|[^\s,;)}[\]])+/y;

/**
 * 열쇠와 값 식이 지울 값의 범위 [시작, 끝)들(시작 차례. 서로 겹칠 수 있다).
 * 열쇠는 다른 열쇠의 값 안에 있든 밖에 있든 찾고, 열쇠마다 제 값을 위 세 차례로 읽는다. 앞 판들은 값을 지운 뒤 그 뒤부터 다음
 * 열쇠를 찾아서, 값이 어디서 닫히는지를 잘못 읽으면 그 값이 삼킨 다음 열쇠의 값이 남았다. 작은따옴표 안의 역빗금이 글자 그대로인
 * 셸 글(--password='demo\'; … --password='…')을 역빗금 읽기로 읽으면 첫 값이 둘째 값의 여는 따옴표까지 가서 둘째 열쇠가 사라졌고
 * (12-04 둘째 검수 GA2), 그 앞 판은 JSON 글의 역빗금 따옴표에서 값을 일찍 닫아 뒤가 남았다(12-04 검수 GA3). 글만 보고는 어느
 * 읽기가 맞는지 알 수 없으니 어느 쪽으로 읽어도 값인 글자를 모두 지운다. 그래서 따옴표 값 안에 「열쇠=」가 적힌 줄은 넓게 지워진다
 * (그 열쇠의 값 자리가 닫는 따옴표가 되어, 거기서 그 줄의 다음 따옴표까지가 한 덩이가 된다. 줄은 넘지 않는다). 좁히지 않는 까닭은
 * 그 닫는 따옴표가 정말 닫는 것인지를 글만 보고 알 수 없어서다(x "DB_PASSWORD=" token="값"에서 첫 열쇠의 값 자리는 닫는 따옴표이고
 * 둘째 열쇠는 그 「값」 안에 있다. 값 안의 열쇠를 읽지 않던 판은 둘째 값을 남겼다).
 * 이미 지운 값([지움])과 값이 없는 열쇠는 범위를 내지 않는다. 앞자리({ 값시작, 붙는끝 }: 자리의 Set 둘. 한번가리기가 짓는다)를
 * 주면 두 가지가 달라진다. 값 자리가 앞자리.값시작에 있는 열쇠는 범위를 내지 않는다. 그 자리에서 키 · 토큰 · PEM · bearer 식이
 * 알아본 값이 시작한다는 뜻이고, 그 값은 그 식이 지운다(한번가리기의 「만나는 자리」 1). 그리고 앞자리.붙는끝의 자리에 붙여 쓴
 * 열쇠도 읽는다(열쇠자리들). 읽은열쇠 배열을 주면 범위를 낸 열쇠와 값 자리가 앞자리.값시작이라 건너뛴 열쇠의 자리 [열쇠 시작,
 * 값 자리)를 글의 차례로 담는다(「비밀번호는 …」 식이 같은 열쇠를 다시 읽지 않게 하는 데 쓴다. 열쇠범위).
 * 훑는 양은 글 길이에 비례한다. 같은 종류의 따옴표 조각은 어느 열쇠에서 읽기 시작했든 서로 겹치지 않는다. 조각이 시작하는 따옴표의
 * 바로 앞 글자는 열쇠의 쌍점 · 등호 · 빈칸이거나 앞 조각의 닫는 따옴표이거나 그 뒤의 역빗금 + 따옴표 쌍이라서, 그 따옴표는 다른
 * 조각의 안쪽 글자가 되지 못하고 그 조각을 닫는다. 닫히지 않는 조각은 줄마다 따옴표 종류마다 하나뿐이다. 앞 덩어리 안에서 시작하는
 * 덩어리는 그 덩어리를 넘지 못해 다시 읽지 않는다.
 */
function 열쇠값범위(s, 읽은열쇠 = null, 앞자리 = null) {
  const 범위 = [];
  let 덩어리끝 = 0;
  const 홀수따옴표 = 따옴표세기(s);
  for (const [열쇠시작, v] of 열쇠자리들(s, 앞자리 ? 앞자리.붙는끝 : null)) {
    if (s.startsWith('[지움]', v)) continue;
    if (앞자리 && 앞자리.값시작.has(v)) {
      if (읽은열쇠) 읽은열쇠.push([열쇠시작, v]);
      continue;
    }
    let 끝 = -1;
    const 따옴표식 = s[v] === '"' ? 큰따옴표값식 : (s[v] === "'" ? 작은따옴표값식 : null);
    if (따옴표식) {
      따옴표식.lastIndex = v;
      const q = 따옴표식.exec(s);
      if (q) {
        끝 = v + q[0].length;
        // 닫는 따옴표 바로 뒤에 따옴표 조각이나 역빗금 + 따옴표가 오면 값이 이어진다고 보고 읽는다(닫히지 않는 조각 앞에서 멈춘다).
        // 열쇠가 그 줄에서 같은 종류의 열린 따옴표 안에 있으면 그 따옴표는 바깥 따옴표를 닫는 것이라 잇지 않는다(바깥따옴표안).
        for (;;) {
          if (s[끝] === '\\' && (s[끝 + 1] === '"' || s[끝 + 1] === "'")) {
            끝 += 2;
            continue;
          }
          const 이음식 = s[끝] === '"' ? 큰따옴표값식 : (s[끝] === "'" ? 작은따옴표값식 : null);
          if (!이음식 || 바깥따옴표안(s, 열쇠시작, v, s[끝], 홀수따옴표)) break;
          이음식.lastIndex = 끝;
          const n = 이음식.exec(s);
          if (!n) break;
          끝 += n[0].length;
        }
      }
    }
    if (끝 < 0) {
      if (v < 덩어리끝) continue;
      덩어리값식.lastIndex = v;
      const c = 덩어리값식.exec(s);
      if (!c) continue;
      끝 = v + c[0].length;
      덩어리끝 = 끝;
    }
    범위.push([v, 끝]);
    if (읽은열쇠) 읽은열쇠.push([열쇠시작, v]);
  }
  return 범위;
}

/**
 * 글 s에서 「자리 앞의 그 줄에 따옴표 q가 홀수 개인가」를 답하는 함수를 준다. 물을 때만 센다. 자리는 앞에서부터 묻는다고 보고 한 번만
 * 훑으며(되돌아가 물으면 처음부터 다시 센다) 줄바꿈 글자에서 수를 0으로 되돌린다. 영문자 사이에 낀 작은따옴표(don't · it's)는 따옴표로
 * 세지 않는다.
 */
function 따옴표세기(s) {
  const 영문자 = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
  let 센 = 0;
  let 큰 = 0;
  let 작은 = 0;
  return (자리, q) => {
    if (자리 < 센) {
      센 = 0;
      큰 = 0;
      작은 = 0;
    }
    for (; 센 < 자리; 센 += 1) {
      const c = s.charCodeAt(센);
      if (c === 34) 큰 += 1;
      else if (c === 39) {
        if (!(영문자(s.charCodeAt(센 - 1)) && 영문자(s.charCodeAt(센 + 1)))) 작은 += 1;
      } else if (c === 10 || c === 13 || c === 0x2028 || c === 0x2029) {
        큰 = 0;
        작은 = 0;
      }
    }
    return ((q === '"' ? 큰 : 작은) & 1) === 1;
  };
}

/**
 * 열쇠 [열쇠시작, v)가 그 줄에서 따옴표 q로 연 글 안에 있는가: 열쇠 앞에 q가 홀수 개면 그렇다고 본다. 열쇠 이름을 감싼 따옴표
 * ("password": …. 열쇠 쪽에 q가 들어 있다)는 바깥 따옴표가 아니라서 하나 빼고 센다.
 * 그런 열쇠의 따옴표 값이 닫힌 바로 뒤에 오는 q는 값의 다음 조각을 여는 따옴표가 아니라 바깥 따옴표를 닫는 따옴표다
 * (ssh prod "export DB_PASSWORD='값'" 이렇게 했더니 "permission denied"가 떠). 이것을 값으로 이어 읽으면 그 줄의 다음 q까지, 곧
 * 명령 뒤에 적은 말씀이 지워진다. 따옴표가 짝이 맞지 않게 적힌 줄(앞에 따옴표 하나만 따로 있는 줄)에서는 잘못 볼 수 있다. 그때는
 * 이어 붙인 뒤 조각이 남는다(한계).
 */
function 바깥따옴표안(s, 열쇠시작, v, q, 홀수따옴표) {
  const 홀 = 홀수따옴표(열쇠시작, q);
  return s.slice(열쇠시작, v).includes(q) ? !홀 : 홀;
}

/**
 * 글에서 열쇠가 놓인 자리 [열쇠 시작, 값 자리)들(값 자리 차례. 서로 겹치지 않는다). 붙는끝(자리의 Set)을 주면 그 자리에서 시작하는
 * 열쇠도 넣는다(붙은열쇠식의 주석). 열쇠자리식이 이미 찾은 열쇠와 값 자리가 같으면 넣지 않는다. 영문 열쇠는 낱말 앞의 영문자 ·
 * 밑줄 묶음까지 열쇠로 치니, 어디서 맞춰 보기 시작하든 같은 묶음에서는 같은 낱말에서 끝나 값 자리가 같다.
 */
function 열쇠자리들(s, 붙는끝 = null) {
  const 자리 = [];
  열쇠자리식.lastIndex = 0;
  for (let m = 열쇠자리식.exec(s); m; m = 열쇠자리식.exec(s)) 자리.push([m.index, m.index + m[0].length]);
  if (!붙는끝 || !붙는끝.size) return 자리;
  const 본 = new Set(자리.map((x) => x[1]));
  let 더함 = false;
  // 붙는끝은 앞 자리부터 온다. 영문자 · 밑줄 묶음 하나에서는 그 묶음에 든 첫 자리에서만 붙은열쇠식을 통째로 맞춰 본다(묶음끝: 그 자리에서
  // 시작한 묶음이 끝나는 자리). 같은 묶음의 뒤 자리에서 영문 열쇠가 맞는다면 같은 낱말에서 끝나 값 자리가 같으니 더할 것이 없고, 첫
  // 자리에서 맞지 않았으면 뒤 자리에서도 맞지 않는다. 그래서 뒤 자리에서는 묶음 없이 맞는 갈래(붙은한글열쇠식)만 본다. 두 갈래가 한
  // 자리에서 함께 맞는 일은 없어 결과는 자리마다 통째로 맞춰 본 것과 같다. 자리마다 통째로 맞춰 보면 키가 밑줄로 줄줄이 붙은 글
  // (AKIA…_AKIA…_ …)에서 자리마다 묶음 끝까지 다시 훑어 길이의 제곱으로 느려진다(100만 자에 50초).
  let 묶음끝 = -1;
  for (const e of 붙는끝) {
    let 식 = 붙은한글열쇠식;
    if (e >= 묶음끝) {
      식 = 붙은열쇠식;
      영문묶음식.lastIndex = e;
      영문묶음식.exec(s);
      묶음끝 = 영문묶음식.lastIndex;
    }
    식.lastIndex = e;
    const m = 식.exec(s);
    if (!m || 본.has(e + m[0].length)) continue;
    본.add(e + m[0].length);
    자리.push([e, e + m[0].length]);
    더함 = true;
  }
  if (더함) 자리.sort((x, y) => x[1] - y[1]);
  return 자리;
}

/** 열쇠값범위의 범위를 겹치거나 맞닿은 것끼리 합친 범위 [시작, 끝)들(시작 차례. 열쇠와 쌍점 · 등호는 범위 밖이라 남는다). */
function 열쇠값합친범위(s, 읽은열쇠 = null, 앞자리 = null) {
  const 합친 = [];
  for (const [a, b] of 열쇠값범위(s, 읽은열쇠, 앞자리)) {
    const 앞 = 합친[합친.length - 1];
    if (앞 && a <= 앞[1]) { if (b > 앞[1]) 앞[1] = b; } else 합친.push([a, b]);
  }
  return 합친;
}
// 「비밀번호는 …」 꼴의 값: 한글과 빈칸 앞까지이고 영문자나 숫자가 하나 이상 든 덩어리. 대괄호는 닫힌 [ … ] 한 묶음으로만 먹는다.
const 말값조각 = `(?:[^\\s가-힣\\[\\]]|\\[[^\\s가-힣\\[\\]]*\\])`;
// 「비밀번호는 …」 꼴. 열쇠 낱말과 값 사이는 「빈칸」, 「빈칸 조사 빈칸」, 「조사 빈칸」 가운데 하나다(조사는 은 · 는 · 이 · 가 · 쌍점).
// 빈칸* 조사? 빈칸+로 적으면 같은 것을 잡지만 긴 빈칸 줄을 두 묶음이 나눠 갖는 길이 길이의 제곱만큼 생겨 느려진다.
const 말열쇠식 = new RegExp(`((?:비밀번호|비번|암호|password)(?:${가로빈칸}+(?:(?:은|는|이|가|:)${가로빈칸}+)?|(?:은|는|이|가|:)${가로빈칸}+))(?!\\[지움\\])${말값조각}*[A-Za-z0-9]${말값조각}*`, 'gi');
// 열쇠와 값 식이 따옴표 없는 값(덩어리)을 끊는 글자 가운데 「비밀번호는 …」 값에 들 수 있는 것(열쇠범위의 주석).
const 말값끊는글자 = ',;)}';
/**
 * 열쇠가 있는 두 식이 지울 범위 [시작, 끝, '[지움]']들: 열쇠와 값 식(열쇠값범위. 정규식 하나로 적지 못해 함수다)과 「비밀번호는 …」
 * 식(말열쇠식). 두 식은 「암호: 값」처럼 같은 열쇠를 함께 알아보는 글이 있어 한 함수로 낸다. 열쇠와 값 식이 값을 읽은 열쇠와 겹치는
 * 머리에서는 「비밀번호는 …」 식의 범위를 내지 않는다. 그 열쇠의 값은 열쇠와 값 식의 읽기(따옴표 값, 쉼표 앞까지의 덩어리)가 맡는다.
 * 둘을 모두 내면 빈칸 앞까지를 한 덩이로 읽는 쪽이 「암호: "", 다음」의 쉼표와 「암호 :값」의 쌍점까지 지운다. 식을 차례로 넣던
 * 판들도 이 자리에서는 앞 식이 값을 먼저 지워 뒤 식이 맞지 않았다. 열쇠와 값 식이 값을 읽지 않은 자리(「내암호: 값」처럼 열쇠로 치지
 * 않는 낱말, 「비밀번호는 값」, 값이 없는 열쇠)에서는 그대로 낸다.
 * 「비밀번호는 …」 식의 범위는 두 자리에서 좁힌다(한번가리기의 「만나는 자리」 1 · 2).
 *   - 값이 시작하는 자리가 앞자리.값시작에 있으면 내지 않는다. 그 값은 키 · 토큰 식이 지운다(「비밀번호는 sk-…입니다」).
 *   - 값이 열쇠와 값 식의 범위 안에서(그 범위의 마지막 글자가 아닌 자리에서) 시작하면, 그 범위를 넘어선 쪽은 쉼표 · 쌍반점 · 닫는
 *     괄호 앞까지만 낸다(열쇠와 값 식이 따옴표 없는 값을 읽는 끝과 같다). 한 줄 JSON의 "password":"temp password 1234","remember":true
 *     에서 따옴표 값 안의 「password 1234…」가 닫는 따옴표를 넘어 뒤 칸까지 지우지 않게 하려는 것이다. 닫는 따옴표 바로 뒤에 붙여
 *     쓴 글자는 그대로 지운다("비밀번호 ab"cd의 cd). 범위의 마지막 글자에서 시작하는 값은 통째로 낸다. 그 글자는 닫는 따옴표로
 *     읽혔지만 여는 따옴표일 수 있다(pwd="token=" 비밀번호 "값"에서 값을 여는 따옴표가 앞 열쇠의 값을 닫는 따옴표로 읽힌다).
 * 맞은 자리마다(범위를 냈든 안 냈든) 다음은 그 값이 시작하는 자리부터 찾는다. 값의 끝에 걸친 다음 「password …」도 읽으려는
 * 것이다(「비번:비밀번호 password 5029」는 「비밀번호 password」로도 「password 5029」로도 읽힌다. 어느 쪽으로 읽어도 값인 글자를 지운다).
 * 값에는 빈칸이 없고 머리는 빈칸으로 끝나니, 값 안에서 시작한 다음 머리의 값은 앞 값이 끝난 뒤에 있다. 그래서 한 글자를 값으로
 * 읽는 것은 한 번뿐이고 훑는 양은 글 길이에 비례한다.
 */
function 열쇠범위(s, 앞자리 = null) {
  const 읽은열쇠 = [];
  const 값범위 = 열쇠값합친범위(s, 읽은열쇠, 앞자리);
  const 범위 = 값범위.map(([a, b]) => [a, b, '[지움]']);
  let k = 0;
  let j = 0;
  말열쇠식.lastIndex = 0;
  for (let m = 말열쇠식.exec(s); m; m = 말열쇠식.exec(s)) {
    const 머리끝 = m.index + m[1].length;
    말열쇠식.lastIndex = 머리끝;
    while (k < 읽은열쇠.length && 읽은열쇠[k][1] <= m.index) k += 1;
    if (k < 읽은열쇠.length && 읽은열쇠[k][0] < 머리끝) continue;
    if (앞자리 && 앞자리.값시작.has(머리끝)) continue;
    while (j < 값범위.length && 값범위[j][1] <= 머리끝) j += 1;
    let 끝 = m.index + m[0].length;
    if (j < 값범위.length && 값범위[j][0] <= 머리끝 && 머리끝 < 값범위[j][1] - 1) {
      const 범위끝 = 값범위[j][1];
      for (let i = 범위끝; i < 끝; i += 1) {
        if (말값끊는글자.includes(s[i])) {
          끝 = i;
          break;
        }
      }
      if (끝 <= 범위끝) continue;
    }
    범위.push([머리끝, 끝, '[지움]']);
  }
  return 범위;
}
/**
 * 정규식으로 적는 가리는 식 한 줄: 글 s에서 지울 범위들 [시작, 끝, 표]를 낸다. 표는 그 자리에 넣을 글이다([지움] · [메일] · [전화]).
 * 머리가 참이면 맞은 글의 첫 묶음(열쇠 쪽. 맞은 글의 맨 앞이다)은 남기고 그 뒤만 지운다.
 */
function 식줄(re, 표 = '[지움]', 머리 = false) {
  return (s) => {
    const 범위 = [];
    re.lastIndex = 0;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      const 끝 = m.index + m[0].length;
      const 시작 = 머리 ? m.index + m[1].length : m.index;
      if (끝 > 시작) 범위.push([시작, 끝, 표]);
      if (!m[0].length) re.lastIndex += 1;
    }
    return 범위;
  };
}
// 메일. 주소 앞쪽 글자 묶음을 골뱅이가 없어도 통째로 먹고, 골뱅이와 도메인이 붙었을 때만 [메일]로 바꾼다(없으면 그대로 둔다).
// 「묶음 뒤에 골뱅이가 꼭 와야 한다」로 적으면 같은 것을 잡지만, 골뱅이 없는 긴 묶음(줄바꿈 없이 이어진 10만 자 덩이)에서
// 글자마다 묶음 끝까지 다시 훑어 길이의 제곱으로 느려진다(10만 자에 10초).
const 메일식 = /[\w.+-]+(?:@[\w-]+(?:\.[\w-]+)+)?/g;
function 메일범위(s) {
  const 범위 = [];
  메일식.lastIndex = 0;
  for (let m = 메일식.exec(s); m; m = 메일식.exec(s)) {
    if (m[0].includes('@')) 범위.push([m.index, m.index + m[0].length, '[메일]']);
  }
  return 범위;
}
// 빗금 사이 한 마디가 32자 넘게 대 · 소문자와 숫자가 뒤섞인 덩어리면 토큰으로 본다.
// 줄표 · 밑줄로 낱말을 이은 폴더 이름(C--Users-…-SYNK-appsscript), 세션 id, 커밋 해시는 남는다.
// 줄표 · 밑줄이 넷 넘게 든 마디(-----END 같은 표시나 줄표 낱말에 붙은 토큰)도 그 안에 줄표 · 밑줄 없이 32자 넘게 뒤섞인 조각은 지운다.
// 다른(다른 식들이 낸 범위를 시작 차례로 합친 것. 서로 겹치지 않는다)을 주면 마디에서 그 범위 밖에 남는 조각만 하나씩 본다
// (한번가리기의 「만나는 자리」 3). OPENAI_API_KEY=sk-…는 열쇠 이름까지 한 마디로 32자를 넘지만, 키 식이 값을 지우고 남는 조각은
// 열쇠 이름뿐이라 지우지 않는다. 다른을 주지 않으면 마디를 통째로 본다.
const 긴덩어리식 = /[A-Za-z0-9+_=-]{32,}/g;
function 긴덩어리범위(s, 다른 = null) {
  const 범위 = [];
  const 조각보기 = (a, b) => {
    if (b - a < 32) return;
    const 글 = s.slice(a, b);
    if (섞인덩어리(글) && (글.match(/[-_]/g) || []).length <= 3) {
      범위.push([a, b, '[지움]']);
      return;
    }
    const 안 = /[A-Za-z0-9+=]{32,}/g;
    for (let c = 안.exec(글); c; c = 안.exec(글)) {
      if (섞인덩어리(c[0])) 범위.push([a + c.index, a + c.index + c[0].length, '[지움]']);
    }
  };
  let i = 0;
  긴덩어리식.lastIndex = 0;
  for (let m = 긴덩어리식.exec(s); m; m = 긴덩어리식.exec(s)) {
    let a = m.index;
    const 끝 = m.index + m[0].length;
    if (다른) {
      while (i < 다른.length && 다른[i][1] <= a) i += 1;
      for (let k = i; k < 다른.length && 다른[k][0] < 끝 && a < 끝; k += 1) {
        if (다른[k][0] > a) 조각보기(a, 다른[k][0]);
        if (다른[k][1] > a) a = 다른[k][1];
      }
    }
    if (a < 끝) 조각보기(a, 끝);
  }
  return 범위;
}
// 가리는 식 줄. 식 하나는 글에서 지울 범위들을 내는 함수다(식줄 · 메일범위 · 긴덩어리범위 · 열쇠범위). 한 번의 가리기에서 모든
// 식이 같은 글을 보고 범위를 내고, 한번가리기가 겹치는 범위를 합쳐 한 번에 바꾼다. 앞 판들은 식을 차례로 넣어 앞 식이 바꾼 글을
// 뒤 식이 봤다. 그러면 한 식이 넓게 지운 자리에 뒤 식이 알아보는 꼴의 머리(「비밀번호 」, 전화번호의 앞 마디)가 들어 있을 때
// 뒤 식이 제 값을 알아보지 못해 값이 남는다. 열쇠와 값 식이 값 안의 열쇠까지 읽고 붙은 따옴표 조각을 잇게 된 뒤로 그런 글이 생겼다
// (token='''비밀번호 '…에서 「비밀번호 」가 지워져 그 뒤의 값이 남았다). 같은 글을 보게 하면 한 식이 넓어져도 다른 식이 가리던
// 글자가 드러나지 않는다. 앞 경계는 \b 대신 (?<![A-Za-z0-9])로 본다(mcp__srv__sk-… · LAB_sk-…처럼 밑줄 뒤에 붙은 키도 잡게).
// 식은 네 갈래다. 값의 꼴만으로 알아보는 두 묶음(값꼴식: PEM · 키 · 토큰 · bearer, 번호식: 메일 · 전화 · 주민번호), 열쇠가 있는 세 식
// (열쇠범위가 내는 둘과 주소열쇠식), 긴 덩어리(긴덩어리범위)다. 갈래를 나눈 까닭은 한번가리기의 「만나는 자리」에 있다. 가리는식은
// 이 모두를 한 줄로 이은 것이다(시험이 식 하나하나를 따로 불러 본다). 묶음 안의 차례는 결과를 바꾸지 않는다.
const 값꼴식 = [
  // 끝 표시가 있는 PEM 덩어리는 통째로 지운다(다른 BEGIN을 넘지 않는다).
  식줄(/-----BEGIN [A-Z ]+-----(?:(?!-----BEGIN )[\s\S])*?-----END [A-Z ]+-----/g),
  // 끝 표시가 없는 PEM 머리는 머리 표시와 바로 뒤에 이어지는 base64 덩어리만 지운다. 덩어리는 20자 이상인 base64 글자 묶음이고,
  // 그런 덩어리가 하나라도 이어졌으면 =로 끝나는 짧은 마지막 묶음도 함께 지운다. 머리와 덩어리 사이 · 덩어리와 덩어리 사이에는
  // 빈칸 · 줄바꿈 · 인용 표시(>) · 글자 그대로 적힌 \n · \r만 올 수 있다.
  // 머리와 같은 줄에 적힌 글과 그 뒤의 말씀은 남는다(「-----BEGIN …-----로 시작하는 파일은 올리지 마」 같은 한 줄 말씀에서 뒤가
  // 사라지지 않게, 「yes」나 「name="x"」로 시작하는 다음 줄이 지워지지 않게). 20자보다 짧고 =로 끝나지 않는 마지막 조각은 남는다(한계).
  식줄(/-----BEGIN [A-Z ]+-----(?:(?:(?:[\s>]|\\+[rn])*[A-Za-z0-9+/]{20,}={0,2}(?![A-Za-z0-9+/=]))+(?:(?:[\s>]|\\+[rn])*[A-Za-z0-9+/]{2,}={1,2}(?![A-Za-z0-9+/=]))?)?/g),
  식줄(/(?<![A-Za-z0-9])(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}/g),
  식줄(/(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,}|xox[abprs]-[A-Za-z0-9-]{8,}|AIza[0-9A-Za-z_-]{16,}|AKIA[0-9A-Z]{12,}|ya29\.[0-9A-Za-z_-]{10,}|glpat-[A-Za-z0-9_-]{16,}|hf_[A-Za-z0-9]{20,})/g),
  식줄(/(?<![A-Za-z0-9])eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]{4,})?/g),
  // bearer · basic 뒤의 값. 낱말과 그 뒤의 빈칸은 그대로 남기고 값만 지운다.
  식줄(new RegExp(`(?<![A-Za-z0-9])((?:bearer|basic)${가로빈칸}+)[A-Za-z0-9._~+/=-]{8,}`, 'gi'), '[지움]', true),
];
const 번호식 = [
  메일범위,
  식줄(new RegExp(`(?<![\\d.])(?:\\+82${전화사이}|0)1[016789]${전화사이}\\d{3,4}${전화사이}\\d{4}(?![\\d.])`, 'g'), '[전화]'),
  식줄(/(?<![\d.-])0\d{1,2}-\d{3,4}-\d{4}(?![\d-])/g, '[전화]'),
  식줄(/(?<!\d)\d{6}-?[1-4]\d{6}(?!\d)/g),
];
// 주소의 열쇠(?token=… · &key=… · #access_token=…). 열쇠와 등호는 남기고 값만 지운다. 값은 & · # · 빈칸 · 따옴표 · 꺾쇠 앞까지다.
const 주소열쇠식 = 식줄(/([?&#](?:token|key|api_key|apikey|access_token|auth|sig|signature|code|secret|password|pw)=)[^&\s#"'<>]+/gi, '[지움]', true);
// 열쇠범위: 열쇠와 값, 「비밀번호는 …」 꼴. 이미 지운 값([지움])은 범위를 내지 않는다.
const 가리는식 = [...값꼴식, 열쇠범위, 주소열쇠식, ...번호식, 긴덩어리범위];
// 대문자 · 소문자 · 숫자가 저마다 셋 이상 든 글인가(토큰 꼴).
function 섞인덩어리(m) {
  const 셈 = (re) => (m.match(re) || []).length;
  return 셈(/\d/g) >= 3 && 셈(/[A-Z]/g) >= 3 && 셈(/[a-z]/g) >= 3;
}
/** 시작 차례로 놓인 범위들에서 겹치는 것을 합친 [시작, 끝]들. 맞닿음이 참이면 맞닿은 것도 합친다. */
function 범위합침(차례범위, 맞닿음 = false) {
  const 합친 = [];
  for (const [a, b] of 차례범위) {
    const 앞 = 합친[합친.length - 1];
    if (앞 && (a < 앞[1] || (맞닿음 && a === 앞[1]))) { if (b > 앞[1]) 앞[1] = b; } else 합친.push([a, b]);
  }
  return 합친;
}
// 가리기를 되풀이하는 상한. 한 번 가려 바뀐 자리([전화] · [메일] · [지움]) 덕에 어떤 식의 앞 경계가 새로 맞기도 해서, 결과가 더
// 바뀌지 않을 때까지 한번가리기를 다시 돌린다(그래야 두 번 넣어도 같다). 한 번에 한 마디씩만 풀리는 글(값 바로 뒤에 다음 열쇠를
// 띄어 쓰지 않고 줄줄이 붙인 글. 「+82 10 1234 5678」을 붙여 이은 글은 앞 번호가 [전화]로 바뀌어야 다음 번호의 앞 경계가 맞는다)은
// 마디 수만큼 되풀이해야 해서, 상한은 글이 짧을수록 넉넉하게 준다(12만 5천 자 아래는 64번, 그보다 길면 글 길이에 반비례해 줄고
// 100만 자부터 8번). 한 번이 글 길이에 비례하니 되풀이를 모두 합친 일은 글자 800만 개 남짓을 넘지 않는다.
// 상한에서도 바뀌면 마지막 값을 쓴다(그런 글은 두 번 넣으면 더 지워진다. 한계다).
function 가리기되풀이상한(길이) {
  return Math.max(8, Math.min(64, Math.floor(8e6 / (길이 + 1))));
}

/**
 * 가리기 한 번: 가리는 식이 모두 같은 글 s를 보고 낸 범위를 모아, 겹치는 범위를 하나로 합친 뒤 한 번에 바꾼다. 식을 차례로 넣어
 * 앞 식이 바꾼 글을 뒤 식이 보게 하지 않는다(그러면 한 식이 넓게 지운 자리에 든 다른 식의 머리가 사라져 그 값이 남는다).
 * 만나는 자리: 넓게 읽는 세 식(열쇠와 값, 「비밀번호는 …」, 긴 덩어리)은 다른 식이 알아본 값과 만나는 아래 세 자리에서만 그 값
 * 너머를 읽지 않는다. 세 자리 모두 식을 차례로 넣던 판들이 내던 결과와 같고, 그 밖의 자리에서는 어느 식 하나가 s에서 지우는 글자가
 * 다른 식이 무엇을 지우든 이 한 번에서 모두 지워진다.
 *   1) 열쇠의 값이 시작하는 자리에서 값꼴식(PEM · 키 · 토큰 · bearer)이 알아본 값이 시작하면 그 열쇠의 값은 그 식이 지운 것까지다
 *      (열쇠값범위 · 열쇠범위의 앞자리.값시작). OPENAI_API_KEY=sk-…, 주소의 #access_token=hf_…&token_type=…, "DB_PASSWORD=hf_…" -e …
 *      에서 열쇠와 값 식이 빈칸 앞까지를 한 덩이로 지우면 토큰 뒤에 이어진 글(&token_type=…, 닫는 따옴표)까지 사라진다. 토큰
 *      바로 뒤에 띄어 쓰지 않고 붙인 글자는 그래서 남는다(password=sk-…!뒤의 !뒤. 한계). 「비밀번호는 …」 식도 같다.
 *   2) 열쇠와 값 식의 범위 안에서 시작하는 「비밀번호는 …」 값은 그 범위를 넘어선 쪽을 쉼표 · 쌍반점 · 닫는 괄호 앞까지만 낸다
 *      (열쇠범위의 주석. 범위의 마지막 글자에서 시작하면 통째로 낸다).
 *   3) 긴 덩어리 식은 다른 식들이 낸 범위 밖에 남는 조각만 본다(긴덩어리범위). 다른 식이 한가운데를 알아본 마디에서 남은 조각이
 *      저마다 32자가 안 되거나 섞이지 않았으면 그 조각은 남는다(토큰 한가운데의 숫자 열한 자리가 전화번호 꼴일 때의 앞뒤. 한계).
 * 식을 차례로 넣던 판들은 앞 식이 값을 [지움]으로 바꾼 뒤의 글에서 열쇠를 찾았다. 그래서 값 바로 뒤에 띄어 쓰지 않고 붙여 쓴
 * 열쇠(ghp_…토큰: 값)도 앞 글자가 ]라서 열쇠로 읽혔다. 같은 글을 보는 지금은 그 열쇠를 값꼴식과 번호식이 지울 자리의 끝에서 따로
 * 맞춰 본다(붙은열쇠식 · 열쇠자리들의 앞자리.붙는끝).
 * 겹친 범위들의 표가 서로 다르면, 그 묶음을 통째로 덮는 범위가 있고 같은 자리에 표가 다른 범위가 없을 때 그 범위의 표를 쓰고
 * (01012345678@example.com은 메일 식이 통째로 덮으니 [메일]), 아니면 [지움]을 넣는다(메일과 열쇠 값이 똑같이 겹친 자리처럼).
 * 맞닿기만 한 범위는 따로 바꾼다([지움][전화]).
 */
function 한번가리기(s) {
  const 범위 = 가릴범위(s);
  if (!범위.length) return s;
  const 조각 = [];
  let 자리 = 0;
  // 묶음의 첫 범위는 시작이 가장 이르고 그 가운데 가장 길다. 묶음을 통째로 덮는 범위가 있다면 이것이다.
  let [시작, 끝, 첫표] = 범위[0];
  let 첫끝 = 끝;
  let 섞임 = false;
  let 첫겹 = false;
  const 낼표 = () => (!섞임 || (첫끝 === 끝 && !첫겹) ? 첫표 : '[지움]');
  for (let i = 1; i < 범위.length; i += 1) {
    const [a, b, c] = 범위[i];
    if (a < 끝) {
      if (c !== 첫표) {
        섞임 = true;
        if (a === 시작 && b === 첫끝) 첫겹 = true;
      }
      if (b > 끝) 끝 = b;
      continue;
    }
    조각.push(s.slice(자리, 시작), 낼표());
    자리 = 끝;
    [시작, 끝, 첫표] = [a, b, c];
    첫끝 = 끝;
    섞임 = false;
    첫겹 = false;
  }
  조각.push(s.slice(자리, 시작), 낼표(), s.slice(끝));
  return 조각.join('');
}

/**
 * 가리기 한 번이 글 s에서 지울 범위 [시작, 끝, 표]들(시작 차례, 같은 시작이면 긴 것부터. 서로 겹칠 수 있다). 한번가리기가 이 범위를
 * 합쳐 바꾼다. 식들이 낸 범위를 「만나는 자리」(한번가리기의 주석)대로 모은 것이라, 여기에 든 글자는 그 한 번에서 모두 지워진다.
 */
function 가릴범위(s) {
  const 차례 = (x, y) => (x[0] - y[0]) || (y[1] - x[1]);
  const 값꼴 = [];
  for (const 식 of 값꼴식) for (const r of 식(s)) 값꼴.push(r);
  값꼴.sort(차례);
  const 번호 = [];
  for (const 식 of 번호식) for (const r of 식(s)) 번호.push(r);
  // 값시작: 값꼴식이 지울 자리(겹친 범위는 합친 것)가 시작하는 자리. 붙는끝: 값꼴식과 번호식이 지울 자리가 끝나는 자리.
  const 앞자리 = {
    값시작: new Set(범위합침(값꼴).map((x) => x[0])),
    붙는끝: new Set(범위합침([...값꼴, ...번호].sort(차례)).map((x) => x[1])),
  };
  const 범위 = [...값꼴, ...번호, ...열쇠범위(s, 앞자리), ...주소열쇠식(s)];
  범위.sort(차례);
  // 긴 덩어리 식에는 다른 식들이 낸 범위를 합쳐서 준다(맞닿은 것도 합친다).
  const 긴 = 긴덩어리범위(s, 범위합침(범위, true));
  if (긴.length) {
    for (const r of 긴) 범위.push(r);
    범위.sort(차례);
  }
  return 범위;
}

/**
 * 가벼운 비밀 거르개: 키 · 토큰 · 비밀번호 · 메일 · 전화번호만 지운다. 경로와 주소의 길은 남긴다(편 폴더를 알아야 한다).
 * 한번가리기를 결과가 더 바뀌지 않을 때까지 되풀이해 두 번 넣어도 같다(가리기되풀이상한). 값 자리로 넘어가는 빈칸은 줄을 넘지
 * 않으니 값이 다음 줄에 따로 적힌 비밀값은 알아보지 못한다(가리는 식이 알아보지 못하는 꼴과 함께 한계다). 여러 줄을 지우는 것은
 * PEM뿐이다. 끝 표시가 있는 덩어리는 통째로, 끝 표시가 없는 머리는 바로 뒤에 이어지는 base64 덩어리까지만 지운다.
 */
function 비밀만지우기(글) {
  let s = String(글 || '');
  const 상한 = 가리기되풀이상한(s.length);
  for (let k = 0; k < 상한; k += 1) {
    const 다음 = 한번가리기(s);
    if (다음 === s) break;
    s = 다음;
  }
  return s;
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
  // 도구 이름도 기록에서 온 글이라 한 줄로 고른 뒤 가린다. 무게와 갈래는 가리기 전의 이름으로 정한다.
  const 보일이름 = 가린한줄(이름.replace(/^mcp__/, ''));
  // 마디마다 고르고 → 가리고 → 줄인다(가린한줄 주석). 줄 전체는 발췌의 문(문지난글)이 한 번 더 가린다(비밀만지우기는 두 번 넣어도 같다).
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

function sha256글(s) {
  return crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
}

/**
 * 말씀 열쇠(파일 머리 「말씀 열쇠」): sha256("<세션 id>|<몸>")의 16진 앞 12자.
 * o는 그 기록 줄을 푼 것(대기열 첨부면 첨부 줄 그대로, 풀지 못했으면 null)이고, 줄시작은 기록 파일 처음부터 그 줄이 시작하는 바이트 자리다.
 * 몸: 맨 위 uuid가 있으면 "<uuid>|<맨 위 timestamp 원문>"(GA2 그대로), 없으면 "@<줄시작>|<맨 위 timestamp 원문>"(GA4).
 *   timestamp가 없으면 빈 글이다. 발췌의 토막(사람 말)이 쓴다.
 */
function 말씀열쇠(세션, o, 줄시작) {
  const 칸 = (v) => (v === undefined || v === null ? '' : String(v));
  const uuid = 칸(o && o.uuid);
  const 시각 = 칸(o && o.timestamp);
  const 몸 = uuid ? `${uuid}|${시각}` : `@${줄시작}|${시각}`;
  return sha256글(`${세션}|${몸}`).slice(0, 12);
}

/**
 * 기록 하나의 [시작, 크기)에서 사람 말 토막을 모으고 모르는 줄을 센다. 옵션: 이후ms(이보다 오래된 사람 말 · 모르는 줄은 옛말로 세거나
 * 세지 않음), 조각바이트, 세션(말씀 열쇠의 세션 id, 없으면 기록 파일 이름), 알던, 줄최대.
 * 줄은 대기(요약훑기)와 같은 판정(줄가르기 = 줄판정)으로 가르고, 시각도 같은 함수로 읽는다. 그래서 대기가 센 사람 말 수와 토막 수가 같다.
 * 모르는 줄은 수와 까닭별 수만 센다(모름수 > 0이면 막힌 세션이라 뽑기가 발췌를 쓰지 않는다). 그 줄의 글은 어디에도 싣지 않는다.
 * 토막마다 말씀 열쇠(열쇠)를 단다. 열쇠는 그 줄과 줄시작(기록 파일 처음부터의 바이트 자리)으로 만든다(말씀열쇠).
 */
function 세션훑기(경로, 시작, 옵션 = {}) {
  const 이후ms = Number.isFinite(옵션.이후ms) ? 옵션.이후ms : -Infinity;
  const 조각바이트 = 옵션.조각바이트 || 기본조각바이트;
  const 알던 = 옵션.알던 || 기본알던();
  const 줄최대 = 옵션.줄최대;
  const 세션id = 옵션.세션 || path.basename(경로).replace(/\.jsonl$/i, '');
  const fd = fs.openSync(경로, 'r');
  try {
    const 크기 = fs.fstatSync(fd).size;
    let 직전글 = '';
    let cwd = '';
    // 첫 토막의 직전 AI 글은 이미 읽은 쪽에 있으니 시작 앞 창을 거꾸로 넓혀 가며 찾는다(답 줄만 본다).
    if (시작 > 0) {
      for (const 창 of 뒤돌아보기) {
        const 창시작 = Math.max(0, 시작 - 창);
        줄훑기(fd, 창시작, 시작, (줄, 줄시작, 큼) => {
          const 판 = 줄가르기(줄, 알던, 큼);
          if (판.종류 !== '답' || 판.o.isSidechain === true) return;
          const { o } = 판;
          if (o.cwd) cwd = String(o.cwd);
          const 글들 = 블록글(o.message && o.message.content);
          if (글들.length) 직전글 = 글들[글들.length - 1];
        }, { 줄중간: 창시작 > 0, 조각바이트, 줄최대 });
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

    // 모르는 줄: --일수 안(시각을 못 읽은 줄 포함)의 수와 까닭별 수. 줄의 시각은 모두 대기와 같은 함수(줄시각)로 읽는다.
    let 모름수 = 0;
    const 모름까닭 = {};
    const 지문 = {};
    const 끝바이트 = 줄훑기(fd, 시작, 크기, (줄, 줄시작, 큼) => {
      // 대기와 같은 판정(줄가르기 = 줄판정)이다. 대기가 사람 말로 센 줄은 여기서도 토막이 되고, 모르는 줄로 센 줄은 여기서도 센다.
      const 판 = 줄가르기(줄, 알던, 큼);
      const { o } = 판;
      const t = 줄시각(o);
      if (판.종류 === '모름') {
        if (Number.isFinite(t) && t < 이후ms) return;
        모름수 += 1;
        모름까닭[판.까닭] = (모름까닭[판.까닭] || 0) + 1;
        return;
      }
      if (판.종류 === '건넘') { if (o && o.type === 'user') 시각넣기(t); return; }
      if (판.종류 === '답' && o.isSidechain === true) return;
      시각넣기(t);
      if (o.cwd) cwd = String(o.cwd);
      if (판.종류 === '걸러냄') return;
      if (판.종류 === '사람말') {
        const 말 = 판.말;
        if (Number.isFinite(t) && t < 이후ms) { 옛말 += 1; 지금토막 = null; return; }
        지금토막 = { t, 열쇠: 말씀열쇠(세션id, o, 줄시작), 직전: 직전글, 말: 말.글, 그림: 말.그림, 직후: '', 한일: [], 도구수: 0 };
        토막들.push(지금토막);
        점더하기(점, 갈래점수(말.글, 2));
        편넣기(말.글);
        return;
      }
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
    }, { 조각바이트, 지문, 줄최대 });

    return {
      크기, 시작, 끝바이트, 범위sha256: 지문.sha256, 토막들, 옛말, 모름수, 모름까닭, 처음, 끝, cwd, 고친, 편, 관문, 도구수,
      갈래: 갈래고르기(점),
    };
  } finally { fs.closeSync(fd); }
}

function KST(ms) {
  if (!Number.isFinite(ms)) return '?';
  return new Date(ms + 9 * 시MS).toISOString().slice(0, 16).replace('T', ' ');
}

/** 여러 줄 글 → 인용 줄 목록(내용 줄). \r\n, \r, \n, U+2028, U+2029를 모두 줄바꿈으로 갈라 말씀의 어느 줄도 「> 」 없이 줄 머리에 오지 않게 한다. */
function 인용(글) {
  return String(글).split(줄나눔꼴).map((l) => 내용줄(l ? `> ${l}` : '>'));
}

// 발췌의 줄. 뼈대 줄은 도구가 번호 · 시각 · 말씀 열쇠 · 세션 id · 기록 경로 · 수만으로 지은 줄이고, 그 줄을 짓는 자리에서 값으로 표시한다.
// 표시가 없는 줄은 모두 내용 줄이라 문(문지난글)이 가린다. 줄의 꼴(## 머리, - 기록: 따위)로 뼈대를 알아보지 않는다.
function 뼈대줄(글) {
  return { 글, 뼈대: true };
}
function 내용줄(글) {
  return { 글 };
}

/**
 * 문: 발췌의 줄 목록을 파일 글로 잇는다. 뼈대가 아닌 줄(표시를 잊은 줄과 줄 목록에 그냥 글로 든 줄 포함)은 줄바꿈 글자로 다시 갈라
 * 조각마다 비밀만지우기를 한 번 더 넣는다. 줄마다 가리니 한 줄의 값이 다음 줄(절 머리 · 소제목)로 넘어가 그 줄을 지우지 못한다.
 * 뼈대 줄은 그대로 둔다(말씀 열쇠와 기록 경로가 가리는 식에 걸려 바뀌지 않게). 뼈대 줄에 줄바꿈 글자가 들었으면 내용 줄로 본다.
 */
function 문지난글(줄들) {
  if (!Array.isArray(줄들)) throw TypeError('발췌는 줄 목록이어야 한다');
  const 나온 = [];
  for (const x of 줄들) {
    const 글 = String(객체인가(x) ? (x.글 ?? '') : (x ?? ''));
    if (객체인가(x) && x.뼈대 === true && !줄바꿈있음.test(글)) { 나온.push(글); continue; }
    for (const 조각 of 글.split(줄나눔꼴)) 나온.push(비밀만지우기(조각));
  }
  return 나온.join('\n');
}

function 끝만(글, n) {
  const s = String(글 || '').trim();
  return s.length <= n ? s : `…${s.slice(s.length - n)}`;
}

function 앞만(글, n) {
  const s = String(글 || '').trim();
  return s.length <= n ? s : `${s.slice(0, n)}…`;
}

/** 「그 뒤 한 일」 줄 목록(내용 줄): 이어진 같은 줄은 (×n)로 묶고, 25줄을 넘으면 고침 · 명령을 먼저 남긴 뒤 차례대로 보인다. */
function 한일줄들(토막) {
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
  return (줄들.length ? 줄들 : ['(도구를 부르지 않음)']).map(내용줄);
}

/** 토막의 글(직전 · 사람 말 · 직후)을 통째로 먼저 가린 사본. 토막줄은 이 사본을 받아 길이만 줄인다(GPT-B 13번). */
function 가린토막(토막) {
  return { ...토막, 직전: 비밀만지우기(토막.직전), 말: 비밀만지우기(토막.말), 직후: 비밀만지우기(토막.직후) };
}

/**
 * 2만 자를 넘는 사람 말은 앞 1만 4천 자와 끝 6천 자를 남기고 가운데를 줄인다(긴 글을 붙인 뒤 끝에 적으신 지시가 빠지지 않게).
 * 2만 자 안의 말은 그대로 준다. 자르는 자리가 이어 쓴 한 글자(서로게이트 쌍)를 가르면 그 글자를 줄이는 쪽에 넣는다.
 * 글은 가린 뒤의 것이어야 한다(토막줄 주석).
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
 * 토막 하나의 발췌 줄 목록(끝에 빈 줄 하나). 토막은 가린토막()을 거친 것이어야 한다(먼저 줄이면 비밀값을 알아보는 앞부분이 잘려
 * 값만 남는다). 절 머리에 말씀 열쇠를 찍는다(회고의 지적 장부가 이 값에 -<차례>를 붙여 쓴다).
 * 뼈대 줄은 절 머리와 소제목 넷(번호 · 시각 · 열쇠 · 수만으로 짓는다)이다. 나머지는 내용 줄이다.
 */
function 토막줄(토막, 번호, 전체, AI길이) {
  const 말 = 긴말줄이기(토막.말);
  const 그림 = 토막.그림 ? ` (그림 ${토막.그림}장)` : '';
  return [
    뼈대줄(`## ${번호}/${전체} · ${KST(토막.t)} · 말씀 열쇠 ${토막.열쇠}`),
    내용줄(''),
    뼈대줄(`**직전 AI 글** (끝 ${AI길이}자)`),
    ...(토막.직전 ? 인용(끝만(토막.직전, AI길이)) : [내용줄('(없음)')]),
    내용줄(''),
    뼈대줄(`**사람 말**${그림}`),
    ...인용(말 || '(글 없이 그림만)'),
    내용줄(''),
    뼈대줄(`**직후 AI 글** (앞 ${AI길이}자)`),
    ...(토막.직후 ? 인용(앞만(토막.직후, AI길이)) : [내용줄('(없음)')]),
    내용줄(''),
    뼈대줄(`**그 뒤 한 일** (도구 ${토막.도구수}번)`),
    ...한일줄들(토막),
    내용줄(''),
  ];
}

/**
 * 발췌 머리 줄 목록(끝에 빈 줄 하나). 부분이 있으면 나눈 둘째 파일부터의 짧은 머리다.
 * 뼈대 줄은 제목(세션 id), 「- 기록:」(기록 경로), 「- 읽은 범위:」(바이트 수), 「- 시각(KST):」뿐이다. 기록 경로는 폴더 이름이 토큰 꼴이어도
 * 뼈대다(가리면 회고가 기록을 찾지 못한다). 작업 폴더, 고친 파일, 편 폴더처럼 기록에서 온 값이 든 줄은 한 줄로 고른 뒤 가린 내용 줄이다.
 */
function 머리줄(세션, 경로, r, 부분) {
  const 제목 = 뼈대줄(`# 회고 발췌 · 세션 ${세션}${부분 ? ` (이어짐 ${부분})` : ''}`);
  if (부분) return [제목, 내용줄(''), 뼈대줄(`- 기록: ${경로}`), 내용줄(''), 내용줄('---'), 내용줄('')];
  const 고친 = [...r.고친.entries()].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0])).slice(0, 10);
  const 편 = [...r.편.entries()].sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0])).slice(0, 10);
  const 관문 = 관문낱말.filter((w) => r.관문.get(w)).map((w) => `${w} ${r.관문.get(w)}번`);
  return [
    제목,
    내용줄(''),
    뼈대줄(`- 기록: ${경로}`),
    // 작업 폴더는 안에서 상대 경로를 셈하는 데 그대로 쓰고, 발췌로 나가는 이 자리에서 가린다.
    내용줄(`- 작업 폴더: ${r.cwd ? 가린한줄(r.cwd) : '(모름)'}`),
    뼈대줄(`- 읽은 범위: ${r.시작}~${r.끝바이트} 바이트 (기록 전체 ${r.크기})`),
    뼈대줄(`- 시각(KST): ${KST(r.처음)} ~ ${KST(r.끝)}`),
    내용줄(`- 사람 말: ${r.토막들.length}개${r.옛말 ? ` (일수보다 오래돼 건너뛴 말 ${r.옛말}개)` : ''} · 도구 호출 ${r.도구수}번`),
    내용줄(`- 갈래 어림: ${r.갈래}`),
    내용줄(`- 가장 많이 고친 파일: ${고친.length ? '' : '없음'}`),
    ...고친.map(([p, n]) => 내용줄(`  - ${가린한줄(p)} (${n}번)`)),
    내용줄(`- 보인 편 폴더: ${편.length ? 편.map(([p, n]) => `${가린한줄(p)} (${n})`).join(' · ') : '없음'}`),
    내용줄(`- 검수 관문 흔적(그 낱말이 든 도구 호출 수): ${관문.length ? 관문.join(' · ') : '없음'}`),
    내용줄(''),
    내용줄('---'),
    내용줄(''),
  ];
}

/**
 * 발췌 파일들 [{ 이름, 줄들 }]. 줄들은 문지난글에 넘길 줄 목록이다. 크기는 문을 지난 글로 잰다(짧은 값이 [지움]으로 바뀌면 길어진다).
 * 최대(기본 80KB)를 넘으면 AI 글을 줄이고, 그래도 넘으면 <앞8>-2.md로 나눈다. 나눈 둘째 파일부터의 머리 「(이어짐 i/n)」는
 * n이 절 수보다 클 수 없으니 「절 수/절 수」로 크기를 어림한다(쓰인 파일이 최대를 넘지 않게).
 */
function 발췌짓기(세션, 경로, r, 앞이름, 최대 = 발췌최대바이트) {
  const 전체 = r.토막들.length;
  const 토막들 = r.토막들.map(가린토막);
  const 바이트 = (줄들) => Buffer.byteLength(문지난글(줄들));
  for (const AI길이 of AI글길이) {
    const 줄들 = [...머리줄(세션, 경로, r), ...토막들.flatMap((x, i) => 토막줄(x, i + 1, 전체, AI길이))];
    if (바이트(줄들) <= 최대) return [{ 이름: `${앞이름}.md`, 줄들 }];
  }
  const AI길이 = AI글길이[AI글길이.length - 1];
  const 부분들 = [];
  let 지금 = [];
  // 줄 목록 A와 B를 이은 글은 「문(A) + \n + 문(B)」이다(문은 줄마다 따로 가린다). 그래서 절 하나를 더할 때마다 1바이트를 더 센다.
  let 크기 = 바이트(머리줄(세션, 경로, r));
  토막들.forEach((x, i) => {
    const 줄들 = 토막줄(x, i + 1, 전체, AI길이);
    const n = 1 + 바이트(줄들);
    if (지금.length && 크기 + n > 최대) {
      부분들.push(지금);
      지금 = [];
      크기 = 바이트(머리줄(세션, 경로, r, `${전체}/${전체}`));
    }
    지금.push(...줄들);
    크기 += n;
  });
  if (지금.length) 부분들.push(지금);
  return 부분들.map((줄들, k) => ({
    이름: k === 0 ? `${앞이름}.md` : `${앞이름}-${k + 1}.md`,
    줄들: [...(k === 0 ? 머리줄(세션, 경로, r) : 머리줄(세션, 경로, r, `${k + 1}/${부분들.length}`)), ...줄들],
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

/**
 * 세션 인자(id 앞 8자 이상 또는 기록 경로) → 기록 목록 [{ 경로, 세션, 폴더 }].
 * .jsonl로 끝나는 인자는 기록 경로다. 여기서는 그 파일이 있는지 보지 않는다. 없거나 열 수 없는 경로는 뽑기가 그 기록을 열다가
 * 못 읽은 세션(까닭은 오류 code, 없는 경로면 ENOENT)으로 돌리고 나머지 세션을 그대로 뽑는다. 앞 판은 없는 경로를 세션 id로 다시
 * 찾다가 던져, 끊긴 경로 하나가 함께 준 다른 세션의 뽑기까지 멈췄다(12-04 검수 GA8).
 * 세션 id 인자가 8자보다 짧거나, 아무 기록에도 맞지 않거나, 여러 세션에 맞으면 던진다(인자가 틀린 것이다).
 */
function 세션찾기(파일들, 인자들) {
  const 결과 = [];
  for (const 인자 of 인자들) {
    const a = String(인자 || '').trim();
    if (/\.jsonl$/i.test(a)) {
      const 경로 = path.resolve(a);
      결과.push({ 경로, 세션: path.basename(경로).replace(/\.jsonl$/i, ''), 폴더: path.basename(path.dirname(경로)) });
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
 * 한 세션의 발췌 파일들(발췌짓기의 [{ 이름, 줄들 }])을 문(문지난글)에 지나게 한 뒤 덮지 않고 쓴다. 발췌로 나가는 글은 이 문 하나를
 * 지난다. 이름은 <앞이름>.md(, <앞이름>-2.md …)이고, 그 이름이 하나라도 이미 있으면 <앞이름>_2, <앞이름>_3 … 가운데 빈 이름을 쓴다.
 * 첫 파일을 배타로 만들어 이름을 잡는다(같은 폴더에 뽑기가 겹쳐도 덮지 않는다). 돌려줌: [{ 이름, 바이트(쓴 글의 바이트) }].
 */
function 발췌쓰기(출력, 앞이름, 파일들) {
  const 글들 = 파일들.map((x) => 문지난글(x.줄들));
  for (let k = 1; k < 1000; k += 1) {
    const 머리 = k === 1 ? 앞이름 : `${앞이름}_${k}`;
    const 이름들 = 파일들.map((x) => `${머리}${x.이름.slice(앞이름.length)}`);
    if (이름들.some((n) => fs.existsSync(path.join(출력, n)))) continue;
    try { 새로쓰기(path.join(출력, 이름들[0]), 글들[0]); } catch (e) { if (e.code === 'EEXIST') continue; throw e; }
    for (let j = 1; j < 파일들.length; j += 1) 새로쓰기(path.join(출력, 이름들[j]), 글들[j]);
    return 파일들.map((x, j) => ({ 이름: 이름들[j], 바이트: Buffer.byteLength(글들[j]) }));
  }
  throw Error(`${출력}에 ${앞이름} 발췌 이름이 너무 많다`);
}

/**
 * 뽑기와 마침이 받는 --일수. 주지 않았으면 기본 14다. 14보다 작거나 수가 아니면 던진다(좁은 기간으로 뽑거나 넘기면 그 밖의 말씀을
 * 옛말로 빼고 읽은 자리를 옮겨 다시는 읽지 못한다). 대기는 보기만 하니 좁은 값도 받는다.
 */
function 넓은일수(옵션, 명령) {
  if (옵션.일수 === undefined || 옵션.일수 === null) return 기본일수;
  const n = typeof 옵션.일수 === 'number' ? 옵션.일수 : NaN;
  if (!Number.isFinite(n) || n < 기본일수) {
    throw Error(`${명령}은(는) --일수 ${기본일수}보다 좁은 값(${Number.isFinite(n) ? n : 이름보기(String(옵션.일수))})을 받지 않는다. 그 기간 밖의 말씀을 읽지 않은 채 읽은 것으로 넘기게 된다. --일수를 빼거나 ${기본일수} 이상을 준다`);
  }
  return n;
}

/**
 * 뽑기. 옵션: 출력(-o), 다음(N) 또는 세션들, 조용, 일수(14 이상, 넓은일수), 일수지정, 현재ms, 기록뿌리, 폴더규칙, 진행경로, 조각바이트,
 * 알던(없으면 알던만들기), 알던줄, 줄최대. 진행 기록은 읽기만 한다.
 * --다음 N은 대기가 고른 차례로 사람 말이 있고 막히지 않은 세션을 N개까지 고르고 --일수 안의 말만 싣는다. 세션을 직접 주면 조용한지를
 *   보지 않고, --일수를 주지 않았으면 기간 없이 안 읽은 부분의 모든 말과 모든 모르는 줄을 본다.
 * 막힌 세션(모르는 줄이 있는 세션)은 발췌를 쓰지 않고 목록의 세션 배열에도 넣지 않는다. 막힘은 캐시가 아니라 이 뽑기가 새로 읽은
 *   읽기(세션훑기)에서 정한다. 막힌 세션은 목록의 막힌세션 칸에 세션과 모르는 줄의 까닭별 수만 적는다(마침은 이 칸을 읽지 않는다).
 *   --다음 N은 대기가 막혔다고 본 세션을 고르지 않는다. 직접 준 세션이 막혔으면 그 세션만 빼고 함께 준 다른 세션은 그대로 뽑는다.
 * 기록 하나를 열거나 읽다 오류가 나면 그 세션은 발췌를 쓰지 않고 목록의 못읽은세션 칸에 까닭(오류 code, 없으면 이름)만 적은 뒤
 *   나머지를 뽑고 목록을 쓴다. 목록의 가르친종류 칸에는 이 뽑기가 쓴 알던 목록의 가르친 쌍(가르친쌍)을 적는다(마침이 대조한다).
 * 돌려줌: { 출력, 목록경로, 세션, 막힌세션, 못읽은세션, 고른수, 가르친종류, 빈것, ms }.
 */
function 뽑기(옵션 = {}) {
  const 시작시각 = Date.now();
  const 일수 = 넓은일수(옵션, '뽑기');
  if (!옵션.출력) throw Error('-o <저장소 밖 폴더>가 필요하다');
  // 적힌 경로와 정션 · 연결을 푼 실제 경로를 둘 다 보고(git안인가), 쓰는 것은 실제 경로에 쓴다.
  const 출력 = 실제경로(옵션.출력);
  const 안 = git안인가(옵션.출력);
  if (안) throw Error(출력거절글(옵션.출력, 출력, 안));
  const 지금 = typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now();
  const 진행p = 옵션.진행경로 || 진행경로기본();
  const 진행 = 진행읽기(진행p);
  // 한 번의 뽑기는 처음 만든 알던 목록 하나로 가른다(--다음의 대기와 세션훑기가 같은 목록을 쓴다).
  const 알던 = 옵션.알던 || 알던만들기(옵션.알던줄);
  let 고른;
  let 이후ms;
  if (Number.isInteger(옵션.다음) && 옵션.다음 > 0) {
    const r = 대기({ ...옵션, 일수, 알던 });
    // 막히지 않고 사람 말이 있는 세션만 고른다(막힌 세션은 도구를 고칠 때까지 대기에 남는다).
    고른 = r.세션.filter((x) => !x.막힘 && x.사람말수 > 0).slice(0, 옵션.다음).map((x) => ({ 경로: x.기록, 세션: x.세션 }));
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
  const 막힌세션 = [];
  const 못읽은세션 = [];
  const 빈것 = [];
  const 줄최대 = Number.isInteger(옵션.줄최대) && 옵션.줄최대 > 0 ? 옵션.줄최대 : 줄최대바이트;
  for (const f of 고른) {
    // 기록 하나의 오류(열기 · 읽기 · 발췌 쓰기)가 다른 기록의 발췌와 목록을 막지 않게 기록마다 잡는다.
    try {
      let fd;
      let 시작;
      try {
        fd = fs.openSync(f.경로, 'r');
        시작 = 시작자리(fd, fs.fstatSync(fd).size, 진행.파일[f.경로]).시작;
      } finally { if (fd !== undefined) 닫기(fd); }
      const mtimeMs = fs.statSync(f.경로).mtimeMs;
      const r = 세션훑기(f.경로, 시작, { 이후ms, 조각바이트: 옵션.조각바이트, 세션: f.세션, 알던, 줄최대 });
      // 막힌 세션: 아무것도 뽑지 않고, 목록의 세션 배열에 넣지 않아 마침이 읽은 자리를 옮기지 못한다.
      if (r.모름수 > 0) { 막힌세션.push({ 세션: f.세션, 모름수: r.모름수, 모름까닭: r.모름까닭 }); continue; }
      const 항목 = {
        세션: f.세션, 기록: f.경로, 시작바이트: 시작, 끝바이트: r.끝바이트, 범위sha256: r.범위sha256,
        크기: r.크기, mtimeMs, 사람말수: r.토막들.length, 옛말수: r.옛말, 갈래: r.갈래, 발췌: [],
      };
      if (!r.토막들.length) { 빈것.push(항목); 목록.push(항목); continue; }
      let 앞이름 = f.세션.slice(0, 8);
      for (let n = 13; 쓴이름.has(앞이름) && n <= f.세션.length; n += 5) 앞이름 = f.세션.slice(0, n);
      if (쓴이름.has(앞이름)) 앞이름 = `${f.세션}-${목록.length}`;
      쓴이름.add(앞이름);
      항목.발췌 = 발췌쓰기(만든뒤, 앞이름, 발췌짓기(f.세션, f.경로, r, 앞이름));
      목록.push(항목);
    } catch (e) {
      // 못 읽은 세션: 목록의 세션 배열에 넣지 않아 마침이 넘기지 못한다. 까닭에는 오류 code(없으면 이름)만 적는다.
      못읽은세션.push({ 세션: f.세션, 기록: f.경로, 까닭: 오류이름(e) });
    }
  }
  const 가르친종류 = 가르친쌍(알던);
  // 목록 이름은 뽑기마다 다르게 하고 이미 있는 파일은 덮지 않는다(같은 날짜 폴더에 두 번 뽑아도 앞 목록이 남게, GPT-B 11번).
  const 목록글 = `${JSON.stringify({
    판: 목록판,
    설명: '회고뽑기 뽑기의 목록. 읽은 뒤 node tools/회고뽑기.js 마침 --목록 <이 파일> [--세션 <읽은 세션…>] --실행으로 발췌 끝까지 진행 기록에 적는다.',
    // 이 목록을 뽑은 도구의 지문. 마침은 지금 도구의 지문과 같은 목록만 받는다(도구지문).
    도구지문: 도구지문(),
    만든시각: new Date(지금).toISOString(),
    출력: 만든뒤,
    가르친종류,
    세션: 목록,
    막힌세션,
    못읽은세션,
  }, null, 2)}\n`;
  const 도장 = `목록-${시각도장(지금)}-${process.pid}`;
  let 목록경로 = '';
  for (let k = 1; !목록경로; k += 1) {
    const p = path.join(만든뒤, `${도장}${k > 1 ? `-${k}` : ''}.json`);
    try { 새로쓰기(p, 목록글); 목록경로 = p; } catch (e) { if (e.code !== 'EEXIST' || k >= 1000) throw e; }
  }
  return { 출력: 만든뒤, 목록경로, 세션: 목록, 막힌세션, 못읽은세션, 고른수: 고른.length, 가르친종류, 빈것: 빈것.length, ms: Date.now() - 시작시각 };
}

// ── 마침 ────────────────────────────────────────────────────────────────

// 목록을 받지 않을 때 알리는 다음 걸음. 다시 뽑은 목록을 통째로 주면 그사이 덧붙은 말씀이나 바뀐 도구가 새로 알아본 말씀까지 읽은 것으로
// 넘어가므로, 새 발췌가 읽은 발췌와 같은 세션만 주게 한다(docs/회고/README.md 7단계).
const 다시뽑기안내 = '뽑기를 다시 한 뒤, 새 발췌가 읽은 발췌와 글자까지 같은 세션만 --세션으로 골라 새 목록으로 마침을 준다. 발췌가 달라진 세션은 새 발췌를 읽은 뒤에 준다(새 목록을 통째로 주면 읽지 않은 말씀까지 넘어간다)';

/**
 * 목록 파일을 읽는다. 지금 도구가 뽑은 목록만 받는다. 세 가지를 차례로 보고 하나라도 어긋나면 목록 전체를 받지 않는다(다시 뽑게 한다).
 * 판: 목록판과 다르면 던진다(옛 꼴 목록).
 * 도구지문: 그 목록을 뽑은 도구의 지문이 지금 도구의 지문(도구지문)과 다르면 던진다. 목록의 세션 배열은 「뽑은 도구가 그 범위의 줄을
 *   모두 알아봤다」는 뜻인데, 도구가 바뀌면 같은 줄을 가르는 답이 달라질 수 있다. 판만 보던 앞 판은 줄을 가르는 답을 바꾸고 목록 판을
 *   올리지 않은 도구의 목록을 그대로 받았다(12-04 둘째 검수 GA1). 지문으로 묶어 두므로 잠금 안에서 기록을 다시 가르지 않는다.
 * 가르친종류: 그 목록을 뽑을 때 쓴 가르친 쌍이다. 그 가운데 하나라도 지금 알던 목록에 없으면(가르친 것을 지운 뒤면) 던진다.
 *   지금 다시 가르면 막힐 수 있는 세션을 그 목록으로 넘기지 않으려는 것이다. 그 뒤에 더해진 쌍은 문제 삼지 않는다. 뽑기는 이 칸을 늘
 *   적으므로(가르친 것이 없으면 빈 배열) 칸이 없거나 배열이 아니면 던진다.
 * 마침은 세션 배열만 읽는다(막힌세션 · 못읽은세션 칸은 보지 않는다).
 * 항목 하나하나의 꼴(지문 · 바이트)은 여기서 보지 않는다. 옮김판정이 항목마다 보고 틀린 항목만 건너뛴다(GB3).
 */
function 목록읽기(경로, 알던) {
  const 목록 = JSON.parse(fs.readFileSync(경로, 'utf8').replace(/^\uFEFF/, ''));
  if (!목록 || !Array.isArray(목록.세션)) throw Error(`${경로}: 세션 배열이 없다`);
  if (목록.판 !== 목록판) {
    throw Error(`${경로}: 판 ${Number.isInteger(목록.판) ? 목록.판 : '없음'}의 옛 꼴 목록이라 받지 않는다(지금 판 ${목록판}). 옛 도구가 뽑은 목록에는 지금 도구라면 모르는 줄로 막을 세션이 들어 있을 수 있어, 읽지 않은 말씀까지 읽은 것으로 넘길 수 있다. ${다시뽑기안내}`);
  }
  if (목록.도구지문 !== 도구지문()) {
    throw Error(`${경로}: 이 목록을 뽑은 뒤 도구(tools/회고뽑기.js)가 바뀌어 받지 않는다(목록의 도구 지문이 지금 도구와 다르다). 도구가 바뀌면 같은 줄을 가르는 답이 달라질 수 있어, 그때 넘긴 줄이 지금은 모르는 줄일 수 있다. ${다시뽑기안내}`);
  }
  const 쌍 = 목록.가르친종류;
  if (!Array.isArray(쌍)) throw Error(`${경로}: 가르친종류 칸이 없거나 배열이 아니라 받지 않는다. ${다시뽑기안내}`);
  const 있음 = (x) => 객체인가(x) && typeof x.이름 === 'string'
    && ((x.칸 === 'type' && 알던.종류.has(x.이름)) || (x.칸 === 'attachment.type' && 알던.첨부.has(x.이름)));
  const 빠짐 = 쌍.filter((x) => !있음(x));
  if (빠짐.length) {
    const 보일 = 빠짐.slice(0, 5).map((x) => (객체인가(x) ? `${이름보기(x.칸)} ${이름보기(x.이름)}` : 값꼴(x))).join(', ');
    throw Error(`${경로}: 이 목록을 뽑을 때 쓴 가르친 종류 ${빠짐.length}개(${보일}${빠짐.length > 5 ? ' 외' : ''})가 지금 알던 목록에 없어 받지 않는다. 가르친 것을 지운 뒤라 그 목록의 세션이 지금은 막힐 수 있다. ${다시뽑기안내}`);
  }
  return 목록;
}

const 지문꼴까닭 = '발췌 범위 지문(범위sha256)이 64자리 소문자 16진수가 아님(대조할 수 없어 적지 않는다. 다시 뽑는다)';

/** 기록을 연 뒤 읽다 난 오류의 건너뜀 까닭. */
function 읽기오류까닭(e) {
  // 오류 code(없으면 이름)만 싣는다. 메시지 글에는 기록 경로나 글이 섞일 수 있다(오류이름).
  return `기록을 읽지 못함(${오류이름(e)})`;
}

/** 연 기록을 닫는다. 닫다 난 오류는 이미 읽은 결과를 바꾸지 않으므로 다른 기록 처리를 막지 않는다. */
function 닫기(fd) {
  try { fs.closeSync(fd); } catch { /* 이미 닫힘 등 */ }
}

/**
 * 마침이 넘길 항목 하나(목록 항목이나 무인 세션)를 지금 기록과 진행 기록에 대 보고, 읽은 자리를 옮겨도 되는지와 그 까닭을 준다.
 * 미리 보기, --실행의 잠금 밖 한 번째 보기, 잠금 안의 적기 직전 보기가 모두 이 함수를 같은 차례로 쓴다(그래서 같은 항목을 같은 까닭으로 건너뛴다).
 * 대상: { 세션, 기록, 시작, 후, 지문, mtimeMs, 무인 }. 진행파일: 진행 기록의 파일 칸(앞서 넘긴 항목까지 반영한 것).
 *   막힌 세션은 목록의 세션 배열에도 무인에도 들지 않아 여기까지 오지 않는다.
 *   무인 세션의 지문은 대기가 셈과 같은 읽기에서 얻은 범위sha256이다(GB2). 목록 항목과 똑같이 대조한다.
 * 지문대조: false면 범위 지문을 읽지 않는다(--실행은 같은 범위를 잠금 안에서 한 번만 읽는다).
 * 돌려줌: { 됨: true, 전, mtimeMs, 본: { 크기, mtimeMs } } 또는 { 됨: false, 까닭 }. 연 기록은 늘 닫는다.
 *   본은 이 판정이 기록을 열자마자(범위 지문을 읽기 전에) 본 그 기록의 크기와 고친 시각이다. 마침이 적기 직전에 다시 대 본다.
 */
function 옮김판정(대상, 진행파일, { 지문대조 = true } = {}) {
  const { 기록, 시작, 후, 지문, 무인 } = 대상;
  const 모양 = typeof 기록 === 'string' && Number.isInteger(시작) && Number.isInteger(후) && 시작 >= 0 && 후 >= 시작;
  if (!모양) return { 됨: false, 까닭: '목록 줄 모양이 다름' };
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
    return { 됨: true, 전, mtimeMs: Number.isFinite(대상.mtimeMs) ? 대상.mtimeMs : st.mtimeMs, 본: { 크기: st.size, mtimeMs: st.mtimeMs } };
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

const 대조뒤바뀜까닭 = '지문을 대조한 뒤 적기 전에 기록이 바뀜(다음 대기가 다시 본다)';
const 쓴뒤바뀜까닭 = '적은 뒤 다시 보니 기록이 바뀌어 적은 것을 되돌림(다음 대기가 다시 본다)';

/**
 * 마침. 옵션: 목록(경로)[ + 목록세션(세션 인자들)] | 무인, 실행, (무인일 때 대기 옵션들), 일수(14 이상, 넓은일수), 알던(없으면
 * 알던만들기), 알던줄, 진행경로, 현재ms, 잠금기다림ms, 잠금전흉내 · 대조뒤흉내 · 다시본뒤흉내(시험용).
 * 목록 없이 세션만 주는 꼴(세션들)은 거절한다. 지금 기록 끝까지 넘겨 발췌 뒤에 덧붙은 말까지 읽은 것으로 적히기 때문이다(GPT-B 2번).
 * --실행은 잠금 안에서 본 것을 적고, 적은 뒤에 한 번 더 보아 그사이 바뀐 것을 되돌린다. 「보고 나서 적는」 차례만으로는 마지막으로
 * 본 때와 적는 때 사이가 늘 남는다(12-04 검수 GA4 · GA5, 둘째 검수 GA5 · GA6이 그 사이를 두 번 짚었다). 그래서 마지막 보기를
 * 적은 뒤에 둔다. 다시 보기가 보는 것은 둘이다.
 *   가르친 종류: 알던줄 파일을 다시 읽어, 이 마침이 처음 읽은 가르친 쌍 가운데 하나라도 빠졌는가(알던을 옵션으로 받은 마침은 다시
 *     읽을 파일이 없어 보지 않는다). 목록의 가르친 쌍 대조와 --무인의 대기 판정은 처음 읽은 목록으로 한 것이라, 그 뒤 가르친 것을
 *     지우면 지금은 막힐 세션을 넘기게 된다. 그 뒤에 더해진 쌍은 문제 삼지 않는다(목록읽기와 같다).
 *   기록: 적을 기록마다 크기와 고친 시각이 옮김판정이 범위 지문을 읽기 전에 본 값(본)과 같은가. 다르거나 볼 수 없으면 바뀐 것이다.
 * 잠금 안에서 하는 일(차례대로):
 *   1) 가르친 종류를 본다. 빠졌으면 아무것도 적지 않고 던진다(지문을 읽기 전에 먼저 본다).
 *   2) 진행 기록을 다시 읽고 항목마다 옮김판정으로 다시 본다(범위 지문 대조는 여기서 한 번).
 *   3) 쓰기 전 다시 보기. 가르친 종류가 빠졌으면 아무것도 적지 않고 던지고, 바뀐 기록은 적지 않고 건너뜀에 넣는다.
 *   4) 남은 항목을 진행 기록에 한 번에 쓴다.
 *   5) 쓴 뒤 다시 보기. 가르친 종류가 빠졌으면 이 마침이 적은 줄을 모두 되돌려 다시 쓰고 던진다. 바뀐 기록이 있으면 그 기록의 줄만
 *      적기 전 값으로 되돌려 다시 쓰고 건너뜀에 넣는다. 되돌려 쓰기가 실패하면 남은 기록을 알리며 던진다.
 *   5)가 본 뒤에 바뀌는 것은 이 마침이 넘긴 뒤에 바뀌는 것이다(이미 넘긴 범위가 나중에 바뀐 기록은 알아보지 못한다. 한계다).
 *   4)와 5) 사이에 실행이 죽으면 5)는 없고, 3)까지 지난 진행이 남는다. 고친 시각을 손으로 되돌려 놓거나, 고친 시각이 같은 눈금 안에서
 *   같은 크기로 바뀌는 것은 다시 보기가 알아보지 못한다.
 * 잠금전흉내(시험용): --실행이고 적을 것이 있을 때 잠금을 얻기 바로 전에 불린다. 대조뒤흉내(시험용): 잠금 안에서 항목 하나가
 *   옮김판정을 지날 때마다 { 세션, 기록 }을 받아 불린다. 다시본뒤흉내(시험용): 3)과 5)의 다시 보기가 항목 하나의 기록을 본 직후마다
 *   { 세션, 기록, 때 }를 받아 불린다(때는 '쓰기전'이나 '쓴뒤').
 * 진행 기록을 쓰는 이름 바꾸기와 잠금 지우기는 잠깐 막힌 오류(EPERM · EBUSY · EACCES)면 몇 번 더 해 본다(다시해보기). 잠금을 풀다 난
 *   오류는 앞의 오류를 덮지 않는다. 앞의 오류가 있으면 그 글 끝에 덧붙이고, 없으면 던지지 않고 결과의 잠금남음에 적는다.
 * 돌려줌: { 실행, 진행경로, 바꿈(실행이면 실제로 적어 남긴 것), 건너뜀, 잠금남음(잠금 파일을 지우지 못했을 때만: 「경로(오류)」) }.
 */
function 마침(옵션 = {}) {
  const 일수 = 넓은일수(옵션, '마침');
  const 지금 = typeof 옵션.현재ms === 'number' ? 옵션.현재ms : Date.now();
  const 진행p = 옵션.진행경로 || 진행경로기본();
  const 목록세션 = Array.isArray(옵션.목록세션) ? 옵션.목록세션 : [];
  const 세션만 = Array.isArray(옵션.세션들) && 옵션.세션들.length > 0;
  if (!옵션.목록 && (목록세션.length || 세션만)) {
    throw Error('목록 없이 세션만 주는 마침은 받지 않는다. 지금 기록 끝까지 넘겨 발췌 뒤에 덧붙은 말까지 읽은 것으로 적히기 때문이다. 마침 --목록 <목록 파일> --세션 <세션…>으로 준다');
  }
  if (옵션.목록 && 세션만) throw Error('목록과 함께 고를 세션은 --세션 뒤에 준다');
  const 진행 = 진행읽기(진행p);
  // 한 번의 마침은 처음 만든 알던 목록 하나를 쓴다(목록의 가르친 쌍 대조와 --무인의 대기).
  const 알던 = 옵션.알던 || 알던만들기(옵션.알던줄);
  let 바꿈 = [];
  let 잠금남음 = '';
  const 건너뜀 = [];
  const 대상들 = [];
  if (옵션.목록) {
    const 목록 = 목록읽기(옵션.목록, 알던);
    let 항목들 = 목록.세션;
    if (목록세션.length) {
      const g = 목록에서고르기(항목들, 목록세션);
      항목들 = g.고른;
      for (const a of g.없음) 건너뜀.push({ 세션: a, 까닭: '목록에 없음' });
    }
    for (const x of 항목들) {
      대상들.push({
        세션: x && x.세션, 기록: x && x.기록, 시작: x && x.시작바이트, 후: x && x.끝바이트, 지문: x && x.범위sha256, mtimeMs: x && x.mtimeMs,
      });
    }
  } else if (옵션.무인) {
    // 셈과 같은 읽기에서 범위 지문을 얻어(대기의 지문 옵션) 잠금 안에서 목록 길과 똑같이 대조한다(GB2).
    const r = 대기({ ...옵션, 일수, 알던, 진행경로: 진행p, 지문: true });
    for (const x of r.세션) {
      if (x.무인) 대상들.push({ 세션: x.세션, 기록: x.기록, 시작: x.시작바이트, 후: x.끝바이트, 지문: x.범위sha256, mtimeMs: x.mtimeMs, 무인: true });
      // 막힌 세션은 넘기지 않고 모르는 줄의 까닭별 수와 함께 알린다(앱이 기록 꼴을 바꾼 날에 말씀을 통째로 잃지 않게, GB6).
      else if (x.막힘) 건너뜀.push({ 세션: x.세션, 기록: x.기록, 까닭: `모르는 줄 ${x.모름수}개(${까닭별글(x.모름까닭)}). 막힌 세션이라 넘기지 않고 대기에 남긴다` });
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
    if (typeof 옵션.잠금전흉내 === 'function') 옵션.잠금전흉내();
    // 잠금 안에서 진행 기록을 다시 읽고, 이 마침이 넘길 세션만 합쳐 쓴다(GPT-B 8번). 그사이 다른 마침이 적은 세션은 그대로 남는다.
    const 잠금 = 잠금얻기(진행p, Number.isFinite(옵션.잠금기다림ms) ? 옵션.잠금기다림ms : 잠금기다림기본ms);
    let 던진 = null;
    try {
      // 다시 보기 둘(함수 주석). 가르친 종류: 알던줄 파일을 다시 읽어, 이 마침이 처음 읽은 가르친 쌍 가운데 지금 빠진 것을 준다
      // (알던을 옵션으로 받은 마침은 다시 읽을 파일이 없어 빈 배열이다).
      const 빠진쌍 = () => {
        if (옵션.알던) return [];
        const 지금알던 = 알던만들기(옵션.알던줄);
        return 가르친쌍(알던).filter((x) => !(x.칸 === 'type' ? 지금알던.종류 : 지금알던.첨부).has(x.이름));
      };
      const 빠짐오류 = (빠짐) => Error(`마침이 도는 사이 가르친 종류 ${빠짐.length}개가 알던줄 파일에서 빠져 아무것도 적지 않았다. 지금은 막힐 수 있는 세션을 넘기지 않으려는 것이다. 다시 돌리면 지금 가르친 종류로 다시 본다`);
      // 기록: 항목마다 그 기록의 크기와 고친 시각이 옮김판정이 지문을 읽기 전에 본 값(본)과 같은지 본다. 다르거나 볼 수 없는 기록의
      // 모음을 준다. 같은 기록의 항목이 여럿이면 항목마다 제 본과 댄다. 때는 '쓰기전'이나 '쓴뒤'다(시험용 다시본뒤흉내에 넘긴다).
      const 바뀐기록 = (항목들, 때) => {
        const 바뀐 = new Set();
        for (const x of 항목들) {
          if (!바뀐.has(x.기록)) {
            let 같음 = false;
            try {
              const st = fs.statSync(x.기록);
              같음 = st.size === x.본.크기 && st.mtimeMs === x.본.mtimeMs;
            } catch { /* 없어졌거나 볼 수 없으면 바뀐 것으로 본다 */ }
            if (!같음) 바뀐.add(x.기록);
          }
          if (typeof 옵션.다시본뒤흉내 === 'function') 옵션.다시본뒤흉내({ 세션: x.세션, 기록: x.기록, 때 });
        }
        return 바뀐;
      };
      // 1) 가르친 종류가 그대로인가(지문을 읽기에 앞서 먼저 본다).
      let 빠짐 = 빠진쌍();
      if (빠짐.length) throw 빠짐오류(빠짐);
      // 2) 진행 기록을 다시 읽고 항목마다 다시 본다.
      const 새진행 = 진행읽기(진행p);
      const 마침시각 = new Date(지금).toISOString();
      let 적음 = [];
      // 이 마침이 손대기 전의 진행 줄(기록마다 처음 한 번). 3)에서 바뀐 기록은 이 값으로 되돌린다.
      const 원래줄 = new Map();
      for (const x of 바꿈) {
        // 적기 직전에 같은 판정으로 다시 본다. 잠금을 기다리는 사이 기록이 줄거나 바뀌었거나 다른 마침이 진행을 옮겼으면 적지 않는다(GPT-B 둘째 검수 1번).
        const p = 옮김판정(x, 새진행.파일);
        if (!p.됨) { 건너뜀.push({ 세션: x.세션, 기록: x.기록, 까닭: p.까닭 }); continue; }
        if (!원래줄.has(x.기록)) 원래줄.set(x.기록, Object.hasOwn(새진행.파일, x.기록) ? { 있음: true, 값: 새진행.파일[x.기록] } : { 있음: false });
        새진행.파일[x.기록] = { bytes: x.후, mtimeMs: x.mtimeMs, 마침시각 };
        적음.push({ ...x, 전: p.전, 본: p.본 });
        if (typeof 옵션.대조뒤흉내 === 'function') 옵션.대조뒤흉내({ 세션: x.세션, 기록: x.기록 });
      }
      // 되돌리기: 그 기록들의 진행 줄을 이 마침이 손대기 전 값으로 돌리고, 그 기록의 항목을 건너뜀으로 옮긴다.
      const 되돌리기 = (기록들, 까닭) => {
        for (const 기록 of 기록들) {
          const 앞 = 원래줄.get(기록);
          if (앞.있음) 새진행.파일[기록] = 앞.값;
          else delete 새진행.파일[기록];
        }
        for (const x of 적음) if (기록들.has(x.기록)) 건너뜀.push({ 세션: x.세션, 기록: x.기록, 까닭 });
        적음 = 적음.filter((x) => !기록들.has(x.기록));
      };
      // 3) 쓰기 전 다시 보기. 지문을 읽는 사이(길면 몇 분이다) 가르친 종류가 빠졌으면 아무것도 적지 않고 던지고, 바뀐 기록은 적지 않는다.
      빠짐 = 빠진쌍();
      if (빠짐.length) throw 빠짐오류(빠짐);
      let 바뀐 = 바뀐기록(적음, '쓰기전');
      if (바뀐.size) 되돌리기(바뀐, 대조뒤바뀜까닭);
      if (적음.length) {
        // 4) 남은 항목을 한 번에 쓴다.
        새진행.판 = 새진행.판 || 1;
        원자쓰기(진행p, 새진행);
        // 5) 쓴 뒤 다시 보기. 가르친 종류가 빠졌으면 이 마침이 적은 줄을 모두, 아니면 바뀐 기록의 줄만 되돌려 다시 쓴다.
        빠짐 = 빠진쌍();
        바뀐 = 빠짐.length ? new Set(적음.map((x) => x.기록)) : 바뀐기록(적음, '쓴뒤');
        if (바뀐.size) {
          되돌리기(바뀐, 쓴뒤바뀜까닭);
          try {
            원자쓰기(진행p, 새진행);
          } catch (e) {
            throw Error(`진행 기록 ${진행p}을(를) 되돌려 쓰지 못했다(${오류이름(e)}). 적은 뒤 다시 보니 바뀐 기록 ${바뀐.size}개의 진행이 그대로 남았다. 진행 기록에서 그 기록의 줄을 지운 뒤 다시 돌린다: ${[...바뀐].join(' , ')}`);
          }
        }
        if (빠짐.length) throw 빠짐오류(빠짐);
      }
      바꿈 = 적음.map(({ 본, ...x }) => x);
    } catch (e) {
      던진 = e;
      throw e;
    } finally {
      // 잠금을 풀다 난 오류가 앞의 오류(되돌려 쓰지 못한 기록을 알리는 글 등)를 덮지 않게 한다. 앞의 오류가 있으면 그 글 끝에 덧붙이고,
      // 없으면(적을 것은 다 적었다) 던지지 않고 결과의 잠금남음으로 알린다. 던지면 무엇을 넘겼는지가 출력에서 사라진다.
      try { 잠금풀기(잠금); } catch (e) {
        if (던진 && typeof 던진.message === 'string') 던진.message += ` 잠금 파일 ${잠금}도 지우지 못했다(${오류이름(e)}). 그 파일을 지운 뒤 다시 한다`;
        else if (!던진) 잠금남음 = `${잠금}(${오류이름(e)})`;
      }
    }
  }
  return { 실행: Boolean(옵션.실행), 진행경로: 진행p, 바꿈, 건너뜀, ...(잠금남음 ? { 잠금남음 } : {}) };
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
    } else if (a === '--알던줄') o.알던줄 = 값();
    else if (a === '--무인') o.무인 = true;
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
  + '      node tools/회고뽑기.js 뽑기 (--다음 N | <세션…>) -o <저장소 밖 폴더> [--조용 6] [--일수 14 이상]\n'
  + '      node tools/회고뽑기.js 마침 (--목록 <목록 파일> [--세션 <세션…>] | --무인 [--조용 6] [--일수 14 이상]) [--실행]\n'
  + '      (모든 명령: [--알던줄 <파일>], 기본은 docs/회고/알던줄.jsonl 또는 SYNK_RETRO_KNOWN)';

function 이름수글(목록, 최대 = 10) {
  const 보일 = 목록.slice(0, 최대).map((x) => `${x.이름} ${x.수}`);
  return `${보일.join(', ')}${목록.length > 최대 ? ` 외 ${목록.length - 최대}가지` : ''}`;
}

function 날글(n, 없음) {
  return n == null ? 없음 : `${n}일`;
}

const 막힘안내 = '  막힘: 도구가 알아보지 못한 줄(모르는 줄)이 있는 세션은 그 안의 말씀을 놓칠 수 있어 뽑지도 넘기지도 않습니다. '
  + '막힌 세션이 하나라도 있으면 사람 말이 있는 세션이 0개여도 회차를 끝내지 말고 아래를 따릅니다. '
  + '처음 보는 맨 위 type과 첨부 종류는 docs/회고/README.md의 「막힌 세션을 봤을 때」대로 막고 있는 줄을 모두 열어 본 뒤 알던줄 파일에 한 줄을 더하면 풀립니다. '
  + '막고 있는 줄의 자리는 대기 --json --조용 0의 모르는종류에 있습니다(아직 조용하지 않은 세션의 기록까지 훑어야 같은 종류의 줄이 빠지지 않습니다. 모르는종류근거의 온전이 참일 때만 자리가 나옵니다). '
  + '처음 보는 origin, 처음 보는 꼴의 사람 줄, 엉뚱한 자리의 사람 표식, 풀리지 않거나 너무 큰 줄은 도구를 고쳐야 풀리니 회고 장부의 「기획이 장으로 올릴 것」에 올립니다.';

function main(argv = process.argv.slice(2)) {
  let o;
  try { o = 인자풀기(argv); } catch (e) { console.error(`[회고뽑기] ${e.message}\n${사용법}`); return 2; }
  try {
    if (o.명령 === '대기') {
      const r = 대기(o);
      if (o.json) { console.log(JSON.stringify(r, null, 2)); return 0; }
      const 지금 = Date.now();
      // 모르는 줄은 까닭별 수와 이름(이름보기를 지난 값)만 보인다. 줄의 글은 찍지 않는다.
      const 이름들글 = (모름이름) => {
        const 보일 = 모름이름.slice(0, 5).map((x) => `${x.까닭}${x.이름 ? ` ${x.이름}` : ''} ${x.수}`);
        return `${보일.join(', ')}${모름이름.length > 5 ? ` 외 ${모름이름.length - 5}가지` : ''}`;
      };
      const 모름글 = (n, 모름까닭, 모름이름) => `모르는 줄 ${n}줄(${까닭별글(모름까닭)}${모름이름.length ? `; 이름 ${이름들글(모름이름)}` : ''})`;
      console.log(`[회고 대기] 조용 ${r.조용}시간 넘음 · ${r.일수}일 안 · 새로 훑은 기록 ${r.훑은파일}개(${크기글(r.읽은바이트)}) · ${(r.ms / 1000).toFixed(1)}초`);
      r.세션.filter((x) => !x.막힘 && x.사람말수 > 0).forEach((x, i) => {
        console.log(`  ${String(i + 1).padStart(3)}. ${x.세션}  ${x.갈래.padEnd(2)}  사람 말 ${String(x.사람말수).padStart(3)}  기다림 ${기다림글(x.끝, 지금).padStart(5)}  ${크기글(x.안읽은바이트)}${x.옛말수 ? `  (옛말 ${x.옛말수} 뺌)` : ''}${x.다시읽음 ? `  (기록이 ${x.다시읽음} → 처음부터)` : ''}`);
      });
      // 막힌 세션: 사람 말이 있어도 뽑지 않고 무인으로도 넘기지 않는다.
      for (const x of r.세션.filter((y) => y.막힘)) {
        console.log(`   막힘 ${x.세션}  ${모름글(x.모름수, x.모름까닭, x.모름이름)}  사람 말 ${x.사람말수}  기다림 ${기다림글(x.끝, 지금).padStart(5)}  ${크기글(x.안읽은바이트)}`);
      }
      const h = r.합계;
      const d = r.드러냄;
      console.log(`  합계: 대기 ${h.대기}개 · 사람 말 있음 ${h.사람있음}개(영상 ${h.영상}개, 말 ${h.사람말}개) · 무인 ${h.무인}개 · 막힘 ${h.막힘}개 · 안 읽은 ${크기글(h.안읽은바이트)}`);
      // 합계 아래 드러내는 줄. 첫째(사람 표식 줄)와 일곱째(가르친 종류)는 늘 찍고 나머지는 0이 아닐 때만 찍는다. 값은 --json의 드러냄과 같다.
      const 표식최근 = d.표식.최근 ? `${KST(Date.parse(d.표식.최근))} KST` : (d.표식.수 ? '시각 없음' : '없음');
      console.log(`  사람 표식 줄 ${d.표식.수}개(말씀 ${d.표식.말씀}, 자동말 ${d.표식.자동말}, 지시문 ${d.표식.지시문}, 빈 글 ${d.표식.빈글}) · 가장 최근 ${표식최근}`);
      if (d.막힘.세션) console.log(`  막힌 세션 ${d.막힘.세션}개 · ${모름글(d.막힘.줄, d.막힘.까닭, d.막힘.이름)} · 가장 오래 막힌 날 ${날글(d.막힘.가장오래날, '시각 없음')}`);
      if (d.옛말) console.log(`  ${r.일수}일을 넘겨 읽지 않고 넘기는 말 ${d.옛말}개`);
      if (d.안조용.기록) console.log(`  조용하지 않아 이번에 건너뛴 기록 ${d.안조용.기록}개 · 가장 오래 못 읽은 날 ${날글(d.안조용.가장오래날, '시각 없음')}`);
      if (d.못읽음) console.log(`  읽지 못한 기록 ${d.못읽음}개(${이름수글(이름세기(r.못읽음.map((x) => x.까닭)), 5)})`);
      if (d.못오름) console.log(`  목록에 올리지 못한 자리 ${d.못오름}곳(${이름수글(이름세기(r.못오름.map((x) => x.까닭)), 5)}) · 그 자리의 기록은 위 셈에 없습니다`);
      const 가 = d.가르침;
      const 가이름 = 가.쌍.map((x) => `${x.칸 === 'type' ? '맨 위 type' : '첨부 종류'} ${x.이름}`).join(', ');
      console.log(`  회고가 가르친 종류 ${가.수}개${가.수 ? `(${가이름})` : ''}${가.무시 ? ` · 알던줄 파일에서 무시한 줄 ${가.무시}개` : ''}${가.못읽음 ? ` · 알던줄 파일을 읽지 못함(${가.못읽음})` : ''}`);
      if (d.덧칸.length) console.log(`  origin에 덧붙은 칸: ${이름수글(d.덧칸)}`);
      if (d.모드.length) console.log(`  prompt가 아닌 commandMode: ${이름수글(d.모드)}`);
      if (h.막힘) console.log(막힘안내);
      return 0;
    }
    if (o.명령 === '뽑기') {
      const r = 뽑기(o);
      console.log(`[회고 뽑기] 세션 ${r.세션.length}개 → ${r.출력} · ${(r.ms / 1000).toFixed(1)}초`);
      for (const x of r.세션) {
        const 파일 = x.발췌.length ? x.발췌.map((f) => `${f.이름}(${크기글(f.바이트)})`).join(' ') : '사람 말 없음, 발췌 안 씀';
        console.log(`  ${x.세션}  ${x.갈래}  사람 말 ${x.사람말수}  ${파일}`);
      }
      for (const x of r.막힌세션) {
        console.log(`  막힘 ${x.세션}  모르는 줄 ${x.모름수}줄(${까닭별글(x.모름까닭)}). 발췌를 쓰지 않았고 목록의 세션에도 넣지 않았습니다`);
      }
      for (const x of r.못읽은세션) {
        console.log(`  못 읽음 ${x.세션}  ${x.까닭}. 발췌를 쓰지 않았고 목록의 세션에도 넣지 않았습니다(다음 회차에 다시 뽑습니다)`);
      }
      console.log(`  목록: ${r.목록경로}`);
      console.log('  진행 기록은 그대로입니다. 읽고 반영한 뒤 마침 --목록 <이 목록> --실행으로 적습니다(일부만 읽었으면 --세션 <읽은 세션…>을 붙입니다).');
      // 고른 세션을 하나도 읽지 못했으면 목록은 쓰되 실패로 끝낸다.
      return r.고른수 > 0 && r.못읽은세션.length === r.고른수 ? 1 : 0;
    }
    if (o.명령 === '마침') {
      const r = 마침(o);
      console.log(`[회고 마침] ${r.실행 ? '적음' : '미리 보기'} · 기록 ${r.바꿈.length}개${r.건너뜀.length ? ` · 건너뜀 ${r.건너뜀.length}개` : ''}`);
      for (const x of r.바꿈) console.log(`  ${x.세션}  ${x.전} → ${x.후} 바이트`);
      for (const x of r.건너뜀) console.log(`  건너뜀 ${x.세션 || '?'}: ${x.까닭}`);
      if (r.실행) console.log(`  ${r.진행경로}에 적었습니다.`);
      else if (r.바꿈.length) console.log(`  --실행을 붙이면 ${r.진행경로}에 적습니다.`);
      if (r.잠금남음) console.log(`  잠금 파일을 지우지 못했습니다: ${r.잠금남음}. 위에 적은 것은 그대로이고, 다음 마침 전에 그 파일을 지웁니다.`);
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
  대기, 뽑기, 마침, 비밀만지우기, 줄훑기, 기본폴더규칙, 폴더맞음, 기록목록, git안인가, 진행경로기본, 캐시경로,
  긴말줄이기, 사람말앞글자, 사람말끝글자, 줄판정, 줄가르기, 기본알던, 알던기록종류, 알던첨부종류, 이름보기, 줄시각,
  알던줄경로기본, 알던줄읽기, 알던만들기, 가르친쌍, 못가르칠이름, 세션훑기, 발췌짓기, 문지난글, 인용, 열쇠값범위, 도구지문, 가리는식,
  값꼴식, 가릴범위, 가리기되풀이상한,
};
