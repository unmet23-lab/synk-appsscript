#!/usr/bin/env node
// 화면·백엔드 검수 묶음. docs/AI_운영원칙.md 「검수 판정표」의 검수(백엔드는 GPT, 로그인으로 막히면 카본 → Fable · 화면은 카본 → Fable 최종)에 넘길 자료를 한 명령으로 묶고,
// 받은 답을 입력 SHA·끝 표식·읽은 항목으로 대조해 지적표·Fable 요약·「카본 N건(반영 M) · GPT N건(반영 M) · Fable N건(반영 M)」 집계를 만든다.
// 새 LLM 실행기가 아니다 — 카본은 tools/lib/제미나이구독호출.js의 부르기를, GPT는 공식 Codex CLI(`codex exec`, 몫이 남은 Pro 계정)를 묶음마다 한 번 부르고
// (되풀이·다른 모델로 대체 없음, 다시 보내기는 사람이 --다시로), Fable은 5.2(claude-fable-5-2)로만 — Agent model: fable이나 세션 모델이 5.2인 세션에서
// model을 비운 Agent에 fable.md를 주고, 답 기록의 model 칸이 claude-fable-5-2가 아니면 쓰지 않는다(운영 원칙 「한도」대로 넘긴 claude-opus-5-6 답만 예외).
//
//   node tools/검수묶음.mjs 준비 <이름> --종류 화면|백엔드 [--등급 일상|핵심 [--핵심까닭 "<갈래>: <한 줄>"]] [--한계잣대글 "<3줄 잣대>"] --바탕 <커밋> [<경로…>] [준비 옵션]   카본 묶음·전후 캡처·시험 TAP·Fable 요약
//   node tools/검수묶음.mjs 카본 <이름> [--수준 high|medium] [--묶음 A …] [--다시] [--통로 웹|agy|스튜디오]   묶음마다 하나씩 보내고 입력 SHA·끝 표식·읽은 항목을 대조
//     (통로: 2027-01-03까지는 화면 · 백엔드 모두 agy 터미널이 먼저이고 화면 묶음은 후 캡처도 agy가 직접 열어 본다 — 12-24 유호님 「웹으로 하지말고 1월 3일까지는
//      agy검수 필요할때는 전부 cli 나 터미널로 빠르게 진행해」. 1월 4일부터는 저절로 아래 웹 먼저로 돌아온다. --통로 웹은 그동안에도 듣는다.
//      그 뒤: 화면 · 백엔드 모두 Gemini Ultra 웹 카본 여덟 줄이 먼저이고 막힌 묶음만 agy — 12-16, SYNK_CARBON_ROUTE=agy|웹으로 모두 바꾼다.
//      그림 없는 의뢰서(백엔드 묶음 · 후 캡처가 없는 화면 묶음)는 같은 계정의 AI 스튜디오 놀이터 카본이 먼저 — 12-17 100KB 넘는 백엔드, 12-18 크기와 상관없이.
//      100KB 이하 백엔드는 gemini 줄 자리가 차 있으면 agy 먼저, --통로 스튜디오는 자리가 차 있어도 스튜디오 먼저로)
//     (Gemini 검수자의 보이는 이름은 「카본」이다. 옛 이름 「아르곤」의 명령과 --검수자 값도 같게 받는다. 정책 · 지적표 · 기록의 키와 파일 이름은
//      옛 이름 그대로이고, 화면과 md로 나가는 글만 보이는이름()이 카본으로 바꾼다)
//   node tools/검수묶음.mjs GPT <이름> [--아스트라] [--수준 high|xhigh…] [--묶음 A …] [--다시] [--API크레딧안씀]   백엔드 검수 — 카본과 같은 묶음·같은 대조
//     (모델 · 추론은 tools/lib/GPT검수모델.js 한 곳에서 정한다. 기본(일상)은 gpt-6.3-astra · high, --아스트라(또는 준비 --아스트라 · 핵심 봉인)는 gpt-6.3-astra · xhigh.
//      --수준은 추론만 바꾼다. --아스트라는 Pro 구독 전용이라 무료 API 크레딧을 쓰지 않고, 준비 --아스트라로 봉인한 묶음은 재검수까지 자동 승계되며 한도 생략을 허용하지 않는다.
//      환경변수 SYNK_GPT_REVIEW_MODEL=gpt-…가 있으면 그 모델 — --아스트라와 다른 모델이면 충돌로 멈춘다.
//      기본 모델이 같은 묶음에서 시간 초과로 두 번 끝났으면 묶음을 작게 나누라고 알린다)
//     (모든 Pro 계정이 주간이나 5시간 100%면 같은 묶음을 API 크레딧 길로 보낸다 — Codex 없이 tools/lib/오픈AI키.mjs가 허용 목록
//      ~/SYNK_보안/openai_검수몫.json의 조직 키로 Responses API를 부르고 조직별 31일 · 하루 상한과 장부를 지킨다. 결과에 「GPT(API 크레딧 · <조직>)」와
//      어림 달러가 남는다. 허용 목록이 없거나 상한 · 크레딧 바닥 · 시간 초과로 답을 못 받으면 지금처럼 「생략(한도 없음)」에 까닭을 덧붙인다.
//      --API크레딧안씀: 사람 없이 되풀이되는 실행(자기 개선 관문 · 알림 고침)은 이 길을 타지 않는다)
//   node tools/검수묶음.mjs Claude <이름> [--모델 <모델>] [--수준 low|medium|high|max] [--묶음 A …] [--다시] [--API크레딧안씀]   공식 Claude CLI(`claude -p`, 구독 로그인)로 읽기 전용 검수
//     (기본 모델은 claude-fable-5-2(추론 high). 한도 오류 시 운영 원칙 「한도」대로 claude-opus-5-6로 1회 자동 대체 검수하고 근거를 남긴다. claude-fable-5-1은 거절한다)
//     (구독 계정은 tools/lib/클로드구독계정.js가 고른 차례(기본 로그인 → 남은 몫이 많은 솔리오 계정)로 돈다 — Fable이 한도면 다음 계정의 Fable,
//      모두 한도면 계정마다 Opus 5.6, 그것도 모두 한도면 결제 수단 없는 무료 Claude API 크레딧(claude-opus-5-6)으로 같은 묶음을 보낸다.
//      결과에 「Claude(API 크레딧 · <키>)」와 어림 달러가 남는다. 무료 키까지 모두 바닥났을 때만 Claude 몫을 「생략(한도 없음)」으로 친다.
//      --API크레딧안씀: 무료 API 길을 타지 않는다 — 그때 구독 한도는 생략이 아니라 막힘으로 남는다)
//   node tools/검수묶음.mjs 처리 <이름> [<출처>:]<번호>=<반영|일부|안함|재현안됨|후속|한계>[:<이유>] … [<번호>=재확인] [--승인 <한계 승인 기록>]   지적마다 처리를 적는다
//     (한계: 유호님이 이 사슬에서 받아들이기로 정한 꼴의 P1을 한계로 닫는다 — 이유와 --승인 기록(종류 synk-review-limit-approval/v1 · 사슬 · 말씀 · 날짜 · 범위)이
//      있어야 하고 P0는 닫지 못한다. 확인 · 배포 도구는 기록 파일이 그대로이고 사슬 이름이 기록의 사슬로 시작할 때만 닫힌 것으로 본다)
//     (카본 F 묶음과 Fable처럼 번호가 겹치면 「Fable:F1=반영」처럼 출처를 붙인다 — 붙이지 않으면 멈춘다)
//   node tools/검수묶음.mjs 페이블 <이름> [--시험안함 | --시험결과 <현재판.tap>] [--캡처안함] [--끝 <커밋>]   고친 뒤 상태로 diff·시험·캡처를 다시 떠 fable.md를 쓴다
//     (끝이 커밋인 묶음은 작업본 HEAD로 뜨고 그 끝과 준비한 끝 뒤 커밋을 fable.md 머리에 적는다. --끝은 HEAD가 품은 커밋이고 범위 파일이 HEAD와 같을 때만 받는다.
//      범위 파일(바뀐 경로 · --곁 · --시험 파일)에 커밋하지 않은 변경이 있거나, 자료를 뜰 끝이 묶음의 끝을 품지 않으면 멈춘다. 끝이 작업본인 묶음은 작업본으로 뜬다)
//   node tools/검수묶음.mjs 페이블받기 <이름> [<답 파일>] [--새로]     Fable 답의 JSON 지적을 지적표에 F1…로 넣는다(다시 검수 묶음은 Fable-답-A.json을 FA1…로)
//   node tools/검수묶음.mjs 검수받기 <이름> <답 파일> --검수자 Claude|GPT|카본 --묶음 A   공식 앱/CLI의 동일 입력 응답 수신(다시 검수 묶음은 Fable도)
//   node tools/검수묶음.mjs 다시 <새 이름> --앞 <앞 이름> [--배포후보 <새 후보 폴더>] [--시험 <파일…> | --시험결과 <tap>] [--배경 <파일>] [--끝 <커밋>] [--끝판] [--함께올림 <까닭>] [--설계검토 <기록> --한계잣대 <글>] [--이어감 <기록>]
//                                                         고친 뒤 바뀐 diff만 묶어 그 지적을 낸 검수자에게 고친 자리와 그 지적만 보인다
//     → 그 검수자로 GPT|카본 <새 이름> 또는 Fable(fable.md → 페이블받기 <새 이름>) → 집계 <새 이름> → 배포·공개는 --검수 <새 이름>
//     --함께올림: 다시 볼 P0·P1 없이 소스를 고친 판(P2·P3)은 다음 판으로 미루는 것이 기본이다 — 꼭 함께 올릴 때만 까닭과 함께
//     --경로 <경로…> · --경로밖 <까닭>: 다시는 첫 준비의 경로를 물려받는다. 앞 끝 → 새 끝 사이에 사슬 파일을 고친 커밋이 그 경로 밖의 배포 파일도
//       고쳤으면(트랙 · 결정 · 현장 기록과 tests/는 빼고) 커밋과 파일을 찍고 멈춘다 — 그 파일을 --경로로 더해 함께 묶거나(다음 다시가 물려받는다),
//       이 검수와 상관없는 고침이면 --경로밖에 까닭을 적어 넘긴다(묶음 글에 그 파일과 까닭이 실린다). 남의 커밋만 지나간 파일은 걸지 않는다.
//       커밋하지 않은 고침은 커밋으로 가를 수 없어 보지 않는다 — 고친 뒤 커밋하고 부른다
//     --끝판: GPT 작성 사슬의 마지막 교차 확인 — Claude가 마지막으로 본 판부터 쌓인 diff를 GPT·Claude가 본다. 고친 diff를 GPT만 본 사슬은 이것 없이 배포가 막힌다
//     --설계검토 · --한계잣대: 같은 파일이 72시간 안에 3회차 연달아 P0·P1을 내면 준비·다시가 멈춘다 — Fable 설계 검토 기록과, 한계 잣대
//       (JSON: 종류 synk-review-limit-scale/v1 · 고칠것 [글] · 한계로둘것 [글])를 함께 준다(준비도 같다). 이 기록이 여는 것은 3회차다(그동안은 기록 없이 지나간다)
//     --이어감: 설계 검토로 연 회차부터 또 3회차 연달아 P0·P1이면 둘째 멈춤이다 — 설계 검토로는 더 열지 않고 유호님께 한 번 여쭙는다. 닫으시면 처리 … 한계 --승인,
//       계속 고치라 하시면 말씀을 적은 기록(종류 synk-review-continue-approval/v1 · 말씀 · 날짜 · 경로)을 준다. 기록 하나는 한 번만 쓰고, 3회차 뒤에 다시 멈춘다
//   node tools/검수묶음.mjs 다시 <새 이름> --앞 <앞 이름> --합침만 [--끝 <커밋>] [--저장소 <작업본>]
//     앞 검수 뒤 이 세션의 고침 없이 origin/master에 먼저 오른 커밋이 사슬의 소스 파일을 바꾼 판 — 검수자를 부르지 않고 앞 검수 판 ⊕ origin 판의
//     깨끗한 3방향 합침(git merge-file)과 바이트로 같은지 기계로 대조해 「합침 고리」로 잇는다. 충돌 · 손 고침 · 앞 검수에 없던 고침이 한 줄이라도
//     있거나, 검수한 고침을 이미 올렸는데 그 고침만 담은 커밋이 없거나(덧고침 · 나눠 올림), 앞 검수 뒤 이 작업본이 올린 커밋(올림 장부 — 바로올리기 ·
//     내커밋 올리기가 push 직전에 적는다, 못 읽거나 깨졌으면 거절)이 섞였거나, 배포 후보 바이트가 바뀌었으면 거절 → --함께올림으로 다시 검수.
//     마지막 검수 고리를 만든 작업본에서만 받는다(닻 — 다른 작업본이면 거절). 앞이 합침 고리면 마지막 검수 고리에 바꿔 잇는다. 확인 · 배포 도구는
//     합침 고리를 만날 때마다 대조를 git · 내용 보관에서 다시 돌린다. 앞 고리의 머리 커밋이 증명과 검수 묶음 글(「머리 커밋:」 줄)에 함께 묶여
//     있어야 한다(그 줄 전에 만든 묶음은 한 번 다시 검수)
//   node tools/검수묶음.mjs 확인 <이름> [--저장소 <현재 작업본>]     원문 응답과 현재 내용에 묶인 배포 증명(읽기 전용) — 다시 검수 묶음은 처음 검수까지 사슬을 따라 본다
//   node tools/검수묶음.mjs 확인 <이름> --대조없이                       지금 파일 · 배포 후보와의 대조만 빼고 검수 기록이 온전한지(끝까지 읽음 · 열린 P0·P1 없음) 본다
//     배포 · 공개의 증거가 아니다(답에 「통과」 칸이 없다). 후보 폴더가 치워져 대조에서 멈춘 확인은 그 앞에 모은 까닭을 버리므로, 끝난 장을 닫는 오리진판.js가 이것으로 다시 묻는다
//   node tools/검수묶음.mjs 집계 <이름>                                  검수자별 N건(반영 M)·반영 안 한 이유·배포 조건(보고.md)
//   준비 옵션: --끝 <커밋>(기본 작업본) · --저장소 <git 폴더>(기본 이 저장소) · --경로 <경로…> · --배경 <파일> · --곁 <경로[:시작-끝]>…
//     --시험 <파일·글롭…> | --시험결과 <tap> · --화면 [<이름>=]<주소·저장소 경로>[|<후 주소>]… · --장면 <파일.mjs> · --주소뿌리 <주소>=<저장소 경로>…
//     --시각 <ISO> · --캡처 <폴더> · --뺌 <glob…> · --넣음 <glob…> · --크기 <바이트>(기본 150000) · --폴더 <출력>
//     --작성자 Claude|GPT|카본|네온|Gemini(기본 Claude, 판 10: 실제 구현 모델 기준 — 오푸스 워커 구현물은 Claude, 네온/Gemini 직접 구현은 화면 카본+Fable · 백엔드 GPT+Claude+카본, 카본 직접 구현은 화면 GPT+Fable · 백엔드 GPT+Claude로 자기 검수 차단) · --아스트라(판 10: 큰 설계·핵심 아키텍처·T2 묶음에 gpt-6.3-astra 필수 봉인, Pro 구독 전용) · --GPT구독 유지|종료(종료는 --사유 필요) · --배포후보 <후보.json이 있는 폴더>
//       (배포 후보가 있으면 「전」 캡처는 후보가 아는 파일을 지금 공개본(.앞판, 새 파일은 404)으로 끼운다 — 바탕 커밋의 낡은 dist가 아니라)
//     --생성물 <명세.json> (--배포후보와 함께, 2026-11-21): 명세에 적힌 후보 파일(묶음 · 지도 같은 빌더 결과)은 본문 대신 원천 쪽 증거를 본다.
//       도구가 명세의 원천 커밋을 임시 사본으로 꺼내 되돌림 · 준비 대본과 빌더를 돌려 다시 짓고, sha256이 후보와 다르면 준비를 멈춘다. 명세 · 대본은
//       증명에 해시로 묶여 검수 뒤 바뀌면 집계 · 공개가 막힌다. 이 칸이 있는 검수는 다시를 받지 않는다(새 이름으로 준비). 꼴은 tools/lib/검수생성물.mjs
//     --예외 내부|내부도구|아주작은수정|콘텐츠 --대상 <경로·폴더[,경로…]> --사유 <까닭> (기존 정책의 후검수·면제 예외만 — 내부도구는 배포·관문 밖 내부 도구 전용)
//     --페이블생략 <까닭> (화면만) 그림·글·색만 바꾼 화면처럼 Fable이 볼 것이 적으면 카본만으로 배포 조건이 찬다
//   경로는 이름 바로 뒤에 두거나 --경로로 준다(목록 옵션 뒤의 낱말은 그 목록에 든다).
//   <이름>의 폴더는 <공용 작업본>/.tmp/검수/<이름>/ 이다(워크트리를 보관해도 남는다). 다음 명령에는 이름이나 폴더 경로를 준다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as 캡처도구 from './lib/검수캡처.mjs';
import { 정규해시, 파일상태, 소스스냅샷, 후보읽기, 후보앞판읽기, 정책만들기, 정책판, 핵심승격경로인가, 일상백엔드정책, 핵심백엔드정책, 네온일상백엔드정책, 네온작성정책, 카본작성금지정책, 카본검수금지인가, 대체순서, GPT자리대체정책, GPT한도생략문장, 한도생략증거, CLAUDE한도생략문장, CLAUDE한도생략증거, ARGON한도생략문장, ARGON한도생략증거, 실제필수, 필수글, 응답검사, 막힘증거, 입력증명, 안전경로,
  맞춘내용, 다시증명, 바뀐경로들, 다시검수자들, 끝판정책, 대신할검수자, 합침대조, 합침거절, 합침증명, 원격참조 } from './lib/검수증명.mjs';
import { 생성물명세읽기, 생성물해시, 생성물해시다시, 생성물증명, 생성물재현, 생성물증거쓰기, 생성물항목들, 생성물바꿔넣기, 생성물새버리기, 생성물근사인가, 근사항목들, 생성물근사확인 } from './lib/검수생성물.mjs';
import { 가리기 as 오픈AI가리기 } from './lib/오픈AI키.mjs';

const require = createRequire(import.meta.url);
// 같은 Claude 계정 폴더를 쓰는 모든 주체의 refreshToken 동시 갱신을 막는 공용 락 · 격리 폴더(12-12 설계 공통 B).
const 인증락 = require('../desktop/src/claude-auth-lock.cjs');
const { 클로드구독계정조회, 클로드무료API검수 } = require('./lib/클로드구독계정.js');
export { CLAUDE한도생략문장, ARGON한도생략문장 };
/** 그 검수자의 몫을 한도 생략으로 칠 막힘 증거인가 — 잣대는 검수증명.mjs에 있고, 다른 회사의 생략 문장으로는 통과하지 않는다. */
const 한도생략인가 = (누구, 증거) => (누구 === 'GPT' ? 한도생략증거(증거) : 누구 === 'Claude' ? CLAUDE한도생략증거(증거) : 누구 === '아르곤' ? ARGON한도생략증거(증거) : false);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Gemini 검수자의 기록 이름은 아르곤 그대로, 모델은 Gemini 4 Carbon. agy에는 max가 없어(low·medium·high) high가 가장 높다.
export const ARGON = { model: 'gemini-4-carbon' };
// Gemini Ultra 웹 카본(사고 수준 「높음」)으로 받은 답의 모델 이름(12-16, tools/lib/카본웹부르기.js 웹모델과 같다)
export const 카본웹모델 = 'gemini-4-carbon-web';
// AI 스튜디오 놀이터 카본(사고 High — 가장 높은 단계, 12-17)으로 받은 답의 모델 이름(tools/lib/카본웹부르기.js 스튜디오모델과 같다)
export const 카본스튜디오모델 = 'gemini-4-carbon-studio';
// 한 묶음 바이트(머리말 포함) — 한 번에 넘긴 745KB가 뒷부분이 잘려 0건이었고 190KB 언저리에서도 잘렸다(현장 노트 AI_CLI).
export const 기본크기 = 150_000;
// 화면 · 백엔드 모두 high(카본의 가장 높은 수준). high 코드 묶음이 답 없이 끝나면 `--수준 medium`으로 다시 보내고 끝 보고에 적는다.
export const 기본수준 = { 화면: 'high', 백엔드: 'high' };
const 제한분 = { high: 25, medium: 20, low: 15 };
const 긴줄 = 400;    // 바뀐 줄이 이보다 길면 낱말 diff — 템플릿 문자열 한 줄에 화면 하나가 든 파일
const 기본뺌 = ['**/node_modules/**', '**/dist/**', '**/generated/**', '**/*.min.js', '**/*.min.css', '**/*.map', '**/package-lock.json'];
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
const writeJson = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n'); fs.renameSync(tmp, file); };
const 글쓰기 = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
// Gemini 검수자의 보이는 이름은 「카본」이다. 정책 · 지적표 · 결과 · 봉인의 키와 파일 이름(아르곤지적표.md, 아르곤웹)은 옛 이름 그대로 두고,
// 사람이 읽는 글이 나가는 자리(md 파일, 화면 출력, 배포 · 공개 도구의 검수 사유)에서만 이 함수로 바꾼다. JSON 출력과 기록에는 쓰지 않는다.
// 백틱 코드, 「」 인용, 따옴표('…' · "…") 속 글, 경로 토큰(/ 나 \가 든 낱말)은 원문 그대로 둔다 — 지적표의 인용 코드, 검수자가 따옴표로 든 예문,
// 실제 경로가 바뀌면 안 된다.
// 작은따옴표는 영문자 · 숫자 바로 뒤에서 열지 않고 바로 앞에서 닫지 않는다 — Don't 같은 축약을 인용으로 잡지 않게
const 이름보호 = /(`[^`\n]*`|「[^」\n]*」|(?<![A-Za-z0-9])'[^'\n]*'(?![A-Za-z0-9])|"[^"\n]*"|[^\s`「」()'"]*[\\/][^\s`「」()'"]*)/;
export const 보이는이름 = 글 => String(글).split(이름보호)
  .map((조각, i) => (i % 2 ? 조각 : 조각.replace(/카본\(아르곤\)/g, '카본').replace(/아르곤(?!지적표|웹)/g, '카본'))).join('');
const md쓰기 = (file, text) => 글쓰기(file, 보이는이름(text));
const 바이트 = s => Buffer.byteLength(s, 'utf8');
const 슬래시 = p => p.split(path.sep).join('/');
const 줄임 = (s, n) => (s.length > n ? `${s.slice(0, Math.floor(n / 2))} …(${s.length - n}자 줄임)… ${s.slice(-Math.floor(n / 2))}` : s);

// ── git ────────────────────────────────────────────────────────────
function gitRaw(args, { cwd = root, buffer = false } = {}) {
  return spawnSync('git', ['-c', 'core.quotepath=off', ...args], { cwd, maxBuffer: 1 << 29, windowsHide: true, ...(buffer ? {} : { encoding: 'utf8' }) });
}
export function git(args, opts = {}) {
  const r = gitRaw(args, opts);
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error(`git ${args.slice(0, 3).join(' ')} 실패(${r.status}): ${String(r.stderr || '').trim().slice(0, 400)}`);
  return r.stdout;
}
export function 공용작업본(cwd = root) {
  const r = gitRaw(['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd });
  const common = r.status === 0 ? r.stdout.trim() : '';
  return common && path.basename(common) === '.git' ? path.dirname(common) : cwd;
}
function 워크트리인가(cwd) {
  const r = gitRaw(['rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir'], { cwd });
  if (r.status !== 0) return false;
  const [a, b] = r.stdout.trim().split('\n');
  return path.resolve(a) !== path.resolve(b);
}
export function 폴더찾기(이름, 폴더 = null) {
  if (폴더) return path.resolve(폴더);
  if (!이름) throw new Error('이름이 필요하다');
  // 경로 꼴만 폴더로 본다 — 맨 이름은 늘 검수 저장소에서 찾는다(지금 자리의 같은 이름 폴더가 끼어들지 않게)
  if (/[\\/]/.test(이름)) return path.resolve(이름);
  if (/[:*?"<>|]/.test(이름)) throw new Error(`이름에 쓸 수 없는 글자가 있다: ${이름}`);
  return path.join(process.env.SYNK_REVIEW_DIR || path.join(공용작업본(), '.tmp', '검수'), 이름);
}
function 커밋풀기(rev, cwd) {
  const 커밋 = git(['rev-parse', '--verify', `${rev}^{commit}`], { cwd }).trim();
  return { 커밋, 제목: git(['log', '-1', '--format=%s', 커밋], { cwd }).trim() };
}
const 범위 = 설정 => [설정.바탕.커밋, ...(설정.끝 === '작업본' ? [] : [설정.끝.커밋])];

/** git diff --name-status -z (-M). 이름 바뀜·복사는 옛 경로·새 경로 두 칸. */
export function 이름상태읽기(z) {
  const t = z.split('\0'), out = [];
  for (let i = 0; i < t.length;) {
    const s = t[i++];
    if (!s) continue;
    if (/^[RC]/.test(s)) out.push({ 상태: s[0], 옛경로: t[i++], 경로: t[i++] });
    else out.push({ 상태: s[0], 경로: t[i++] });
  }
  return out;
}
/** git diff --numstat -z (-M). 이진은 「-」, 이름 바뀜은 빈 경로 뒤에 옛 경로·새 경로. */
export function 줄수읽기(z) {
  const t = z.split('\0'), m = new Map();
  for (let i = 0; i < t.length;) {
    const tok = t[i++];
    if (!tok) continue;
    const r = /^(-|\d+)\t(-|\d+)\t([\s\S]*)$/.exec(tok);
    if (!r) continue;
    let p = r[3];
    if (p === '') { i++; p = t[i++]; }
    m.set(p, { 더함: r[1] === '-' ? null : Number(r[1]), 뺌: r[2] === '-' ? null : Number(r[2]), 이진: r[1] === '-' });
  }
  return m;
}
export function glob식(g) {
  let s = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*' && g[i + 1] === '*') { i++; if (g[i + 1] === '/') { i++; s += '(?:.*/)?'; } else s += '.*'; }
    else if (c === '*') s += '[^/]*';
    else if (c === '?') s += '[^/]';
    else s += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${s}$`);
}
const 맞나 = (p, globs) => globs.some(g => glob식(g).test(p));

export function 바뀐파일들({ 바탕, 끝 = '작업본', 경로 = [], cwd = root }) {
  const 판 = [바탕, ...(끝 === '작업본' ? [] : [끝])];
  const 거름 = ['--', ...(경로.length ? 경로 : ['.'])];
  const 목록 = 이름상태읽기(git(['diff', '--name-status', '-z', '-M', ...판, ...거름], { cwd }));
  const 수 = 줄수읽기(git(['diff', '--numstat', '-z', '-M', ...판, ...거름], { cwd }));
  for (const f of 목록) Object.assign(f, 수.get(f.경로) || { 더함: null, 뺌: null, 이진: false });
  if (끝 === '작업본') for (const p of git(['ls-files', '--others', '--exclude-standard', '-z', ...거름], { cwd }).split('\0').filter(Boolean)) {
    const b = fs.readFileSync(path.join(cwd, p));
    const 이진 = b.subarray(0, 8000).includes(0);
    목록.push({ 상태: 'A', 경로: p, 추적안됨: true, 이진, 더함: 이진 ? null : b.toString('utf8').replace(/\n$/, '').split('\n').length, 뺌: 0 });
  }
  return 목록.sort((a, b) => (a.경로 < b.경로 ? -1 : a.경로 > b.경로 ? 1 : 0));
}

/** 긴 줄 파일의 바뀐 낱말만 앞뒤 맥락과 함께(git diff --word-diff=porcelain -U0). 한 항목 「[파일:줄] …앞 [-옛-]{+새+} 뒤…」. */
export function 낱말줄이기(porcelain, { 맥락 = 70, 파일이름 = null } = {}) {
  if (Buffer.isBuffer(porcelain)) porcelain = UTF8낱말원문(porcelain);
  let file = 파일이름, line = 0, segs = [];
  const out = [];
  const cut = (s, where) => {
    const chars = Array.from(s);
    if (chars.length <= 맥락 * 2 + 5) return s;
    if (where === 'head') return chars.slice(0, 맥락).join('') + ' …';
    if (where === 'tail') return '… ' + chars.slice(-맥락).join('');
    return chars.slice(0, 맥락).join('') + ' … ' + chars.slice(-맥락).join('');
  };
  const flush = () => {
    if (!segs.some(s => s.t !== ' ')) { segs = []; return; }
    let txt = '';
    segs.forEach((s, i) => {
      if (s.t === ' ') txt += cut(s.v, i === 0 ? 'tail' : i === segs.length - 1 ? 'head' : 'mid');
      else if (s.t === '-') txt += `[-${s.v}-]`;
      else txt += `{+${s.v}+}`;
    });
    out.push(`[${file}:${line}] ${txt}`);
    segs = [];
  };
  // 머리말은 「diff --git」부터 첫 「@@」 앞까지다 — 덩이 안의 「+++ 」 · 「--- 」 줄은 「++ 」 · 「-- 」로 시작하는 낱말 조각이라 버리지 않는다(GPT -e GF1).
  // 글 안의 CR은 지우지 않고 ␍로 보인다 — 줄 끝을 LF에서 CRLF로 바꾼 것이 내용 없는 {++}로 사라지지 않게(GPT -e GF2).
  let 머리 = false;
  for (const l of CR보임(porcelain).split('\n')) {
    if (l.startsWith('diff --git')) { flush(); 머리 = true; continue; }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l);
    if (h) { flush(); 머리 = false; line = Number(h[1]); continue; }
    if (머리) { if (l.startsWith('+++ ') && !파일이름) file = l.slice(4).replace(/^b\//, ''); continue; }
    if (l === '~') { flush(); line++; continue; }
    if (!l) continue;
    segs.push({ t: l[0], v: l.slice(1) });
  }
  flush();
  return out;
}
/** 낱말 차이가 두 판을 다 담는가(GPT -d GE5). git 낱말 차이는 줄바꿈을 낱말로 세지 않고 「~」 줄을 두 판에 함께 쓴다 — 한쪽에만 더하거나 뺀
 *  줄바꿈(return 뒤의 줄바꿈처럼 실행을 바꾸는 것)이 보이지 않는다. porcelain에서 덩이마다 앞 판(' ' · '-' · '~')과 뒤 판(' ' · '+' · '~')을 다시
 *  짓고, 같은 범위의 -U0 줄 차이 덩이와 바이트로 견준다. 끝 줄바꿈이 한쪽에만 없어도(낱말 차이는 늘 「~」를 쓴다) 다르다. 하나라도 다르면 false. */
export function 낱말차이온전(porcelain, 줄차이) {
  const 덩이들 = (t, 낱말) => {
    const out = []; let 지금 = null, 머리 = false, 앞꼴 = null;
    for (const l of (Buffer.isBuffer(t) ? UTF8낱말원문(t) : String(t)).split('\n')) {
      if (l.startsWith('diff --git')) { 머리 = true; 지금 = null; continue; }
      if (l.startsWith('@@')) { 머리 = false; 지금 = { 앞: '', 뒤: '', 앞끝없음: false, 뒤끝없음: false }; out.push(지금); 앞꼴 = null; continue; }
      if (머리 || !지금 || !l) continue;
      const c = l[0], v = l.slice(1);
      if (낱말) {
        if (c === '~') { 지금.앞 += '\n'; 지금.뒤 += '\n'; } else if (c === ' ') { 지금.앞 += v; 지금.뒤 += v; } else if (c === '-') 지금.앞 += v; else if (c === '+') 지금.뒤 += v; else return null;
      } else {
        if (c === '\\') { if (앞꼴 !== '+') 지금.앞끝없음 = true; if (앞꼴 !== '-') 지금.뒤끝없음 = true; continue; }
        if (c === ' ') { 지금.앞 += `${v}\n`; 지금.뒤 += `${v}\n`; } else if (c === '-') 지금.앞 += `${v}\n`; else if (c === '+') 지금.뒤 += `${v}\n`; else return null;
        앞꼴 = c;
      }
    }
    return out;
  };
  const W = 덩이들(porcelain, true), U = 덩이들(줄차이, false);
  return !!W && !!U && W.length > 0 && W.length === U.length && W.every((w, i) => w.앞 === U[i].앞 && w.뒤 === U[i].뒤 && U[i].앞끝없음 === U[i].뒤끝없음);
}

// Preserve non-ASCII byte runs as whole words before Git inserts markers.
// The POSIX punctuation class alone can split a UTF-8 character on Windows.
const 낱말정규식 = '[^ -~\t\r\n]+|[A-Za-z0-9_$]+|[[:punct:]]';
// 긴 줄 낱말 차이는 공백도 낱말로 센다 — 낱말만 세면 공백만 바뀐 곳(글자 상수 안의 공백 등)이 보이는 다른 바뀜 곁에서 사라진다(GPT -c GE4).
const 공백낱말정규식 = `${낱말정규식}|[[:space:]]+`;
export function UTF8낱말원문(raw) {
  return new TextDecoder('utf-8', { fatal: true }).decode(raw);
}

const 머리줄 = /^(diff --git|index |--- |\+\+\+ |similarity index|dissimilarity index|rename from|rename to|copy from|copy to|new file mode|deleted file mode|old mode|new mode)/;
/** unified diff에서 파일 머리말만 뺀다. 머리말은 「diff --git」부터 첫 「@@」 앞까지다 — 덩이 안에서 「+++ 」 · 「--- 」로 시작하는 줄은
 *  「++ 」 · 「-- 」로 시작하는 내용을 더하거나 뺀 줄이라 남긴다(GPT -e GF1). 머리말 안의 다른 줄(Binary files … differ 등)은 그대로 둔다. */
export function 머리걷기(글) {
  let 머리 = false;
  return String(글).split('\n').filter(l => {
    if (l.startsWith('diff --git ')) { 머리 = true; return false; }
    if (머리 && l.startsWith('@@')) 머리 = false;
    return !(머리 && 머리줄.test(l));
  }).join('\n');
}
/** 차이 글의 CR(\r)을 ␍로 보인다 — 줄 끝을 LF에서 CRLF로 바꾼 것이 정규화로 사라지면 같은 줄을 빼고 더한 것처럼 보인다(GPT -e GF2). */
export const CR보임 = s => String(s).replace(/\r/g, '␍');
/** 한 파일의 diff 글: unified(앞뒤 5줄) · 긴 줄이면 낱말 · 추적 안 된 새 파일은 + 줄로. 아주 긴 줄은 가운데를 줄인다. */
export function 파일diff(f, 설정) {
  const cwd = 설정.저장소;
  const 긴줄줄임 = l => l;
  if (f.추적안됨) {
    const 줄들 = fs.readFileSync(path.join(cwd, f.경로), 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
    return { 꼴: '새 파일', 글: [`@@ -0,0 +1,${줄들.length} @@`, ...줄들.map(l => '+' + 긴줄줄임(l))].join('\n') };
  }
  const 경로들 = f.옛경로 ? [f.옛경로, f.경로] : [f.경로];
  const 몸 = 머리걷기(CR보임(git(['diff', '-U5', '--no-color', '-M', ...범위(설정), '--', ...경로들], { cwd }))).trim();
  if (f.상태 === 'M' && 몸.split('\n').some(l => /^[+-]/.test(l) && l.length > 긴줄)) {
    // 낱말 = 글자 덩이 또는 문장 부호 하나. 띄어쓰기로만 자르면 띄어쓰기 없는 템플릿 한 줄이 통째로 한 낱말이 된다.
    // 낱말 차이가 두 판을 다 담을 때만 쓴다 — 한쪽에만 더하거나 뺀 줄바꿈은 낱말 차이에 보이지 않는다(GPT -d GE5). 아니면 줄 차이를 싣는다.
    try {
      const 낱말글 = git(['diff', '--word-diff=porcelain', '--word-diff-regex=' + 공백낱말정규식, '-U0', '--no-color', ...범위(설정), '--', ...경로들], { cwd, buffer: true });
      if (낱말차이온전(낱말글, git(['diff', '-U0', '--no-color', ...범위(설정), '--', ...경로들], { cwd, buffer: true }))) {
        const 낱말 = 낱말줄이기(낱말글, { 파일이름: path.posix.basename(f.경로) });
        if (낱말.length) return { 꼴: '낱말', 글: 낱말.join('\n') };
      }
    } catch { /* 아래 줄 차이 */ }
    return { 글: 몸.split('\n').map(긴줄줄임).join('\n'), 꼴: 'diff' };
  }
  return { 꼴: 'diff', 글: 몸.split('\n').map(긴줄줄임).join('\n') };
}

/** Fable이 읽는 전체 diff(추적 안 된 새 파일 포함). */
function 전체diff(설정, 파일들) {
  const 거름 = ['--', ...(설정.경로.length ? 설정.경로 : ['.'])];
  let 글 = CR보임(git(['diff', '--no-color', '-M', ...범위(설정), ...거름], { cwd: 설정.저장소 }));
  for (const f of 파일들.filter(x => x.추적안됨 && !x.이진)) {
    const d = 파일diff(f, 설정);
    글 += `diff --git a/${f.경로} b/${f.경로}\nnew file (추적 안 됨)\n--- /dev/null\n+++ b/${f.경로}\n${d.글}\n`;
  }
  return 글;
}

function 커밋목록(설정) {
  const 끝 = 설정.끝 === '작업본' ? 'HEAD' : 설정.끝.커밋;
  const r = gitRaw(['log', '--no-color', '-n', '40', '--format=%h %s%n%b%x1e', `${설정.바탕.커밋}..${끝}`], { cwd: 설정.저장소 });
  if (r.status !== 0) return '';
  return r.stdout.split('\x1e').map(s => s.trim()).filter(Boolean).map(s => {
    const [첫, ...몸] = s.split('\n');
    const b = 몸.join(' ').replace(/\s+/g, ' ').trim();
    return `- ${첫}${b ? `\n  ${b.slice(0, 500)}${b.length > 500 ? '…' : ''}` : ''}`;
  }).join('\n');
}

// ── 시험 ───────────────────────────────────────────────────────────
/** node --test TAP: 셈과 실패한 시험(묶음 › 이름, 첫 오류 줄). 하위 시험 실패만 알리는 부모 줄은 뺀다. */
export function TAP요약(tap) {
  const 수 = k => { const m = new RegExp(`^# ${k} (\\d+)`, 'm').exec(tap); return m ? Number(m[1]) : null; };
  const 줄들 = tap.split(/\r?\n/), 실패 = [], 쌓임 = [];
  for (let i = 0; i < 줄들.length; i++) {
    const sub = /^(\s*)# Subtest: (.*)$/.exec(줄들[i]);
    if (sub) { const d = Math.floor(sub[1].length / 4); 쌓임.length = d; 쌓임[d] = sub[2].trim(); continue; }
    const m = /^(\s*)not ok \d+ - (.*)$/.exec(줄들[i]);
    if (!m || /#\s*(TODO|SKIP)\b/i.test(m[2])) continue;
    const yaml = [];
    let j = i + 1;
    if (/^\s*---\s*$/.test(줄들[j] || '')) { j++; while (j < 줄들.length && !/^\s*\.\.\.\s*$/.test(줄들[j])) yaml.push(줄들[j++]); }
    if (yaml.some(l => /failureType:\s*'?subtestsFailed/.test(l))) continue;
    const d = Math.floor(m[1].length / 4);
    const 이름 = [...쌓임.slice(0, d).filter(Boolean), m[2].trim()].join(' › ');
    const k = yaml.findIndex(l => /^\s*error:/.test(l));
    let 오류 = '';
    if (k >= 0) {
      const 첫 = yaml[k].replace(/^\s*error:\s*/, '');
      const 들여 = yaml[k].length - yaml[k].trimStart().length;
      const 뒤 = [];
      if (/^[|>][-+]?$/.test(첫.trim())) for (let x = k + 1; x < yaml.length && (yaml[x].length - yaml[x].trimStart().length > 들여 || !yaml[x].trim()); x++) 뒤.push(yaml[x].trim());
      오류 = (뒤.length ? 뒤 : [첫.replace(/^'|'$/g, '')]).filter(Boolean).slice(0, 4).join(' / ').slice(0, 400);
    }
    const 위치 = (yaml.find(l => /^\s*location:/.test(l)) || '').replace(/^\s*location:\s*/, '').replace(/^'|'$/g, '');
    실패.push({ 이름, 오류, 위치 });
  }
  return { 시험: 수('tests'), 통과: 수('pass'), 실패: 수('fail'), 건너뜀: 수('skipped'), 취소: 수('cancelled'), 할일: 수('todo'), 실패목록: 실패 };
}

/** 시험 항목의 실패 줄. 실패 수가 0일 때만 「실패 없음」이다 — 셈을 못 읽었거나 실패 이름을 못 찾았으면 그렇게 적는다(11-23 spec 꼴 결과가 「실패 없음」으로 적힘). */
export function 실패줄들(t) {
  if (t.실패목록?.length) return ['실패:', ...t.실패목록.slice(0, 30).map(x => `- ${x.이름}${x.위치 ? ` (${x.위치})` : ''}: ${x.오류}`)];
  if (t.실패 === 0) return ['실패 없음'];
  if (t.실패 > 0) return [`실패 ${t.실패}건 — 실패한 시험 이름을 TAP에서 읽지 못했다. TAP 원문을 본다`];
  return ['실패 수를 읽지 못했다 — 시험 결과에 TAP 셈 줄(# fail N)이 없다'];
}

/** --시험결과로 받은 파일을 시험.tap으로 옮기고 요약한다. node --test TAP의 셈 줄(# tests N · # fail N)이 없으면 멈춘다 — spec 꼴 결과를 「실패 없음」으로 읽지 않게(11-23). */
export function 받은시험결과(파일, 폴더) {
  const 요약 = TAP요약(fs.readFileSync(파일, 'utf8'));
  if (요약.시험 == null || 요약.실패 == null) throw new Error(`받은 시험 결과 ${path.basename(파일)}에 TAP 셈 줄(# tests N · # fail N)이 없다 — node --test --test-reporter=tap으로 받은 결과를 준다`);
  fs.copyFileSync(파일, path.join(폴더, '시험.tap'));
  return { 명령: `(받은 TAP ${path.basename(파일)})`, 종료: null, tap: '시험.tap', 없는파일: [], ...요약 };
}

export function 시험돌리기(대상, { cwd, 폴더, 이름 = '시험' }) {
  const tap = path.join(폴더, `${이름}.tap`);
  fs.mkdirSync(폴더, { recursive: true });
  const 임시뿌리 = process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'Temp') : os.tmpdir();
  fs.mkdirSync(임시뿌리, { recursive: true });
  const 임시 = fs.mkdtempSync(path.join(임시뿌리, 'sr-'));
  // 워크트리에서는 git 밖 로컬 자료를 읽는 시험이 빨개서 CI=1로 돌린다(현장 노트 시험·화면 확인). 임시 폴더는 짧은 경로(저장소 밖).
  const env = { ...process.env, TEMP: 임시, TMP: 임시, TMPDIR: 임시, ...(워크트리인가(cwd) ? { CI: '1' } : {}) };
  delete env.NODE_TEST_CONTEXT; // 이 도구 자체의 시험 안에서도 실제 하위 node --test를 실행한다.
  const 없음 = 대상.filter(t => !/[*?]/.test(t) && !fs.existsSync(path.resolve(cwd, t)));
  const 시작 = Date.now();
  let 일꾼, r;
  try {
    const { 개발자동시험, 개발시험자리 } = require('./일꾼시험.js');
    일꾼 = 개발자동시험(cwd, 대상, { env: { ...env, NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT } });
    if (일꾼) fs.writeFileSync(tap, 일꾼.stdout);
    const 한도ms = 40 * 60 * 1000;
    r = 일꾼 || 개발시험자리({ root:cwd, 시험:대상, env, 한도ms }, () =>
      spawnSync(process.execPath, ['--test', ...require('./lib/관련시험몰이.cjs').로컬인자(env), '--test-reporter=tap', `--test-reporter-destination=${tap}`, ...대상], { cwd, env, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 한도ms, windowsHide: true }));
  } finally {
    fs.rmSync(임시, { recursive: true, force: true, maxRetries: 3 });
  }
  const 글 = fs.existsSync(tap) ? fs.readFileSync(tap, 'utf8') : '';
  return { 명령: `${일꾼 ? 'node tools/일꾼시험.js --작업본' : 'node --test'} ${대상.join(' ')}${env.CI ? '  (CI=1)' : ''}`, 종료: r.status, 초: Math.round((Date.now() - 시작) / 1000), tap: path.basename(tap), 없는파일: 없음,
    ...(r.error ? { 오류: r.error.message } : {}), ...TAP요약(글) };
}
const 시험한줄 = t => `${t.명령} → 종료 ${t.종료 ?? '?'} · 시험 ${t.시험 ?? '?'} · 통과 ${t.통과 ?? '?'} · 실패 ${t.실패 ?? '?'} · 건너뜀 ${t.건너뜀 ?? '?'} · 취소 ${t.취소 ?? '?'}${t.초 != null ? ` · ${t.초}초` : ''}`;
/** 시험 결과 항목의 글(T01). 실패 목록이 없을 때 「실패 없음」은 집계를 읽었고 실패 수가 0이며 0 아닌 종료가 아닐 때만 쓴다 — 시간 초과로 집계가 없으면
 *  미확인이고(GPT -c A1), 집계의 실패 수가 0보다 큰데 목록을 읽지 못했으면(시험 이름 속 「# TODO」 같은 글자) 그 수를 적는다(GPT -d GE7). */
export function 시험결과글(t) {
  const 끝 = t.실패목록?.length ? 실패줄들(t)
    : t.실패 == null || t.시험 == null ? ['결과 미확인 — 시험 집계를 읽지 못했다(시간 초과 · 중단 등). 이 기록으로는 실패가 없다고 말할 수 없다']
      : t.실패 > 0 ? [`실패 ${t.실패}개 — 집계에는 실패가 있는데 실패 목록을 읽지 못했다(시험 이름 속 「# TODO」 같은 글자 등). 이 기록으로는 실패가 없다고 말할 수 없다 — TAP 원문에서 실패를 본다`]
        : t.종료 != null && t.종료 !== 0 ? [`실패 목록은 없으나 종료 ${t.종료} — 시험 밖 오류가 있었는지 본다`] : 실패줄들(t);
  return [시험한줄(t), ...(t.없는파일?.length ? [`- 없는 시험 파일(돌지 않음): ${t.없는파일.join(', ')}`] : []), ...끝].join('\n');
}

// ── 화면 ───────────────────────────────────────────────────────────
/** --화면 [<이름>=]<대상>[|<후 대상>]: 대상은 주소(http·https)나 저장소 경로. 이름이 없으면 경로·주소에서 짓는다. */
export function 화면읽기(목록 = []) {
  const 쓴 = new Set();
  const 대상 = s => (/^https?:\/\//i.test(s) ? { 종류: '주소', 값: s } : { 종류: '경로', 값: s.replace(/\\/g, '/').replace(/^\.\//, '') });
  return 목록.map(spec => {
    const m = /^([^=/:?|]+)=(.+)$/.exec(spec);
    const [전, 후] = (m ? m[2] : spec).split('|');
    const 전대상 = 대상(전), 후대상 = 후 ? 대상(후) : 전대상;
    let 이름 = m ? m[1].trim() : (() => {
      const v = 후대상.값;
      if (후대상.종류 === '경로') { const 칸 = v.replace(/\/$/, '').split('/'); const 끝 = 칸.at(-1); return /^index\.html?$/i.test(끝) ? 칸.at(-2) || 'index' : 끝.replace(/\.[^.]+$/, ''); }
      const u = new URL(v); return u.pathname.replace(/\/$/, '').split('/').filter(Boolean).at(-1) || u.hostname;
    })();
    이름 = 이름.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) || '화면';
    let 붙임 = 이름;
    for (let k = 2; 쓴.has(붙임); k++) 붙임 = `${이름}-${k}`;
    쓴.add(붙임);
    return { 이름: 붙임, 전: 전대상, 후: 후대상 };
  });
}
const 주소로 = (정적, 대상) => (대상.종류 === '주소' ? 대상.값 : `${정적}/${대상.값.split('/').map(encodeURIComponent).join('/')}`);

/** 그 판 보기: 작업본과 rev가 다른 파일만 rev 바이트(없으면 null), 같은 파일은 undefined(서버대로).
 *  이름 바뀜은 옛 경로·새 경로를 다 넣는다(--no-renames) — 바탕 HTML이 옛 경로를 부르면 그 판 바이트를 내줘야 한다. */
function 판보기만들기(rev, cwd) {
  const 다른 = new Set(git(['diff', '--name-only', '--no-renames', '-z', rev], { cwd }).split('\0').filter(Boolean));
  for (const p of git(['ls-files', '--others', '--exclude-standard', '-z'], { cwd }).split('\0').filter(Boolean)) 다른.add(p);
  const 캐시 = new Map();
  const 보기 = p => {
    if (!다른.has(p)) return undefined;
    if (!캐시.has(p)) { const r = gitRaw(['show', `${rev}:${p}`], { cwd, buffer: true }); 캐시.set(p, r.status === 0 ? r.stdout : null); }
    return 캐시.get(p);
  };
  보기.경로들 = [...다른];
  return 보기;
}
const 저장소파일들 = cwd => git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd }).split('\0').filter(Boolean);

// 배포 후보를 준 검수의 「전」은 지금 공개본이다. dist/를 커밋하는 원고(SYNK-website)는 바탕 커밋의 dist가 공개본보다 낡을 수 있어,
// 바탕 커밋의 옛 dist로 「전」을 찍으면 차이가 뜻 없이 크게 나온다.
// 후보가 아는 공개 경로는 그 .앞판(공개 도구가 그 공개 커밋의 blob과 같음을 확인해 둔 바이트), 후보가 「새」로 적은 경로는 404(공개본에 없음)이고,
// 그 밖(후보 밖 파일 · 앞판이 없는 지운 파일)은 지금처럼 바탕 판이다.
export const 공개표 = '공개본:';

/** 후보 뿌리: 저장소에서 배포 후보의 공개 경로가 놓인 폴더(SYNK-website는 dist/ — 저장소 dist/en/index.html = 공개 en/index.html).
 *  후보 경로를 가장 많이 품은 폴더 하나다. 동률이면 고르지 않는다(index.html 하나뿐인 후보는 dist/·dist/en/·src/가 같다).
 *  공개 도구가 쓴 후보 폴더(후보.json이 든 폴더, 그 안의 .앞판까지)는 공개 원천이 아니라 뺀다 — 원고 안의 무시 안 된 자리(SYNK-website의 .tmp·qa)에
 *  두면 후보 자신이 모든 경로를 품어 dist/ 대신 뽑혔다. 옛 후보 폴더가 곁에 남아 있어도 같다. */
export function 후보뿌리찾기(파일들, 공개경로들) {
  const 후보폴더 = 파일들.filter(f => f.endsWith('/후보.json')).map(f => f.slice(0, f.length - '후보.json'.length));
  const 원천 = 후보폴더.length ? 파일들.filter(f => !후보폴더.some(d => f.startsWith(d))) : 파일들;
  const 셈 = new Map();
  for (const q of new Set(공개경로들)) for (const f of 원천) {
    if (f !== q && !f.endsWith(`/${q}`)) continue;
    const 앞 = f.slice(0, f.length - q.length);
    셈.set(앞, (셈.get(앞) || 0) + 1);
  }
  let 큰 = 0;
  for (const n of 셈.values()) 큰 = Math.max(큰, n);
  const 뽑 = [...셈].filter(([, n]) => n === 큰).map(([앞]) => 앞).sort();
  return { 뿌리: 큰 && 뽑.length === 1 ? 뽑[0] : null, 동률: 뽑.length > 1 ? 뽑 : [] };
}

/** 「전」 판보기: 경로가 후보가 아는 공개 경로를 가리키면 앞판 바이트(「새」는 null = 404), 아니면 바탕 판. 가리키는 길은 둘 —
 *  「공개본:<공개 경로>」(주소로 찾은 것)와 후보 뿌리 아래 저장소 경로. 공개경로(p)는 p가 가리키는 후보의 공개 경로(없으면 null). */
export function 전판보기만들기(바탕보기, { 앞판 = new Map(), 새 = new Set(), 뿌리 = null } = {}) {
  const 아는 = q => 앞판.has(q) || 새.has(q);
  const 공개경로 = p => {
    const q = p.startsWith(공개표) ? p.slice(공개표.length) : 뿌리 != null && p.startsWith(뿌리) ? p.slice(뿌리.length) : null;
    return q != null && 아는(q) ? q : null;
  };
  const 보기 = p => { const q = 공개경로(p); return q == null ? 바탕보기(p) : 앞판.has(q) ? 앞판.get(q) : null; };
  return Object.assign(보기, { 경로들: 바탕보기.경로들, 공개경로, 아는 });
}

/** 「전」 주소 → 판보기 경로. 이 도구의 정적 서버와 --주소뿌리는 저장소 경로 그대로(명시찾기), 그 밖의 이 PC 주소는 길이 후보가 아는 공개 경로면
 *  「공개본:<길>」 — 공개 트리를 내주는 서버로 본다. 아니면 지금처럼 바뀐 파일 꼬리 맞춤(경로찾기). */
export function 전경로찾기만들기({ 명시찾기, 경로찾기, 아는 }) {
  return 주소 => {
    const 명시 = 명시찾기(주소);
    if (명시 != null) return 명시;
    const q = 캡처도구.이PC주소(주소)?.길.replace(/^\/+/, '');
    return q && 아는(q) ? `${공개표}${q}` : 경로찾기(주소);
  };
}

/** 「후」는 검수 후보의 확인된 바이트를 쓴다. 서버가 낡은 공개본을 내줘도 후보가 우선한다. */
export function 후판보기만들기(바탕보기, { 후보, 폴더, 뿌리 = null }) {
  const 판 = new Map();
  for (const f of 후보.항목) {
    const b = f.종류 === '지움' ? null : fs.readFileSync(안전경로(폴더, f.경로));
    if (b !== null && sha(b) !== f.sha256) throw new Error(`캡처 중 배포 후보가 바뀌었다: ${f.경로}`);
    판.set(f.경로, b);
  }
  return 전판보기만들기(바탕보기, { 앞판: 판, 뿌리 });
}

export function 후보화면주소확인(주소들) {
  for (const 주소 of 주소들) if (!캡처도구.이PC주소(주소)) {
    throw new Error(`배포 후보의 후 화면은 이 PC의 후보·공개 트리 서버로 찍어야 한다(외부 라이브 주소 불가): ${주소}`);
  }
}

export async function 화면찍기(설정, 폴더, { 판들 = ['전', '후'], 하위 = '캡처', 앞장들 = [], 후보 = null, 후보앞판 = null, 앞판씀 = false, 알리기 = () => {} } = {}) {
  const 화면 = 설정.화면;
  const 정적 = 화면.some(x => x.전.종류 === '경로' || x.후.종류 === '경로') ? await 캡처도구.정적서버(설정.저장소) : null;
  try {
    const 바탕보기 = 판보기만들기(설정.바탕.커밋, 설정.저장소);
    const 후보기 = 설정.끝 === '작업본' ? null : 판보기만들기(설정.끝.커밋, 설정.저장소);
    const 헷갈림 = new Set();
    const 주소뿌리 = 설정.주소뿌리.map(s => { const i = s.indexOf('='); return [s.slice(0, i), s.slice(i + 1)]; });
    const 경로찾기 = 캡처도구.경로찾기만들기({ 정적주소: 정적?.주소 || null, 주소뿌리, 바뀐경로들: [...new Set([...바탕보기.경로들, ...(후보기?.경로들 || [])])], 헷갈림 });
    // 배포 후보가 있으면 「전」은 후보가 아는 파일을 지금 공개본으로(위 전판보기만들기). 저장소 경로 요청(정적 서버 · --주소뿌리)은 후보 뿌리가 있어야 잇는다.
    // 「새」 = 공개본에 없음은 synk.im 후보의 뜻이다(Apps Script 후보의 새 파일은 웹 공개본과 상관없다)
    const 앞판 = 후보앞판?.판 || new Map(), 새 = new Set(앞판씀 && 후보?.종류 === 'synk.im' ? 후보.항목.filter(f => f.종류 === '새').map(f => f.경로) : []);
    const 후보씀 = 판들.includes('전') && (앞판.size > 0 || 새.size > 0);
    const 후후보씀 = 판들.includes('후') && 후보?.종류 === 'synk.im';
    const 뿌리찾기 = (후보씀 || 후후보씀) && (정적 || 주소뿌리.length) ? 후보뿌리찾기(저장소파일들(설정.저장소), (후보?.항목 || []).map(f => f.경로)) : null;
    const 전보기 = 후보씀 ? 전판보기만들기(바탕보기, { 앞판, 새, 뿌리: 뿌리찾기?.뿌리 ?? null }) : 바탕보기;
    const 끼움 = new Set();   // 「전」 캡처가 실제로 지금 공개본(앞판·404)으로 바꿔 내준 공개 경로
    const 전덧 = !후보씀 ? { 판보기: 전보기, 경로찾기 } : {
      판보기: p => { const q = 전보기.공개경로(p); if (q != null) 끼움.add(q); return 전보기(p); },
      경로찾기: 전경로찾기만들기({ 명시찾기: 캡처도구.경로찾기만들기({ 정적주소: 정적?.주소 || null, 주소뿌리 }), 경로찾기, 아는: 전보기.아는 }) };
    const 후끼움 = new Set();
    const 후보보기 = 후후보씀 ? 후판보기만들기(후보기 || (() => undefined), { 후보, 폴더: 설정.배포후보, 뿌리: 뿌리찾기?.뿌리 ?? null }) : null;
    const 후덧 = 후보보기 ? {
      판보기: p => { const q = 후보보기.공개경로(p); const b = 후보보기(p); if (q != null) 후끼움.add(q); return b; },
      경로찾기: 전경로찾기만들기({ 명시찾기: 캡처도구.경로찾기만들기({ 정적주소: 정적?.주소 || null, 주소뿌리 }), 경로찾기, 아는: 후보보기.아는 }),
    } : 후보기 ? { 판보기: 후보기, 경로찾기 } : null;
    const 후증명 = 후보보기 ? {
      판보기: 후보보기, 경로찾기: 후덧.경로찾기, 아는: p => 후보보기.공개경로(p) != null,
      주경로찾기: 주소 => {
        const 매핑 = 후덧.경로찾기(주소), 원경로 = 캡처도구.이PC주소(주소)?.길.replace(/^\/+/, '');
        return (매핑 && 후보보기.공개경로(매핑)) || (후보보기.아는(원경로) ? 원경로 : null);
      },
    } : null;
    const 판정의 = { 전: { 이름: '전', 덧: 전덧 }, 후: { 이름: '후', 덧: 후덧, 증명: 후증명 } };
    const 화면들 = 화면.map(x => ({ 이름: x.이름, 주소: { 전: 주소로(정적?.주소, x.전), 후: 주소로(정적?.주소, x.후) } }));
    if (후후보씀) 후보화면주소확인(화면들.map(x => x.주소.후));
    const 장면 = 설정.장면 ? (await import(pathToFileURL(path.resolve(설정.장면)).href)).default : null;
    const 시각 = 설정.시각 || null;
    const r = await 캡처도구.찍기({ 화면들, 장면, 판들: 판들.map(k => 판정의[k]), 폴더: path.join(폴더, 하위), 시각, 알리기 });
    if (후후보씀) {
      // 장면의 이동·리다이렉트 뒤 실제 주소도 확인한다. 캡처를 가져오거나 외부 라이브를 후보 증거로 봉인하지 않는다.
      const 후장들 = r.장들.filter(x => x.판 === '후');
      후보화면주소확인(후장들.map(x => x.주소));
      if (!후장들.length || r.못연.some(x => x.판 === '후')) throw new Error('배포 후보의 후 화면 캡처가 끝나지 않았다 — 못 연 화면을 확인한다');
      for (const 장 of 후장들) {
        장.후보끼움 = (장.덧쓴 || []).map(p => 후보보기.공개경로(p)).filter(q => q != null);
        if (!장.후보끼움.length) throw new Error(`배포 후보의 후 화면에 후보 파일을 하나도 끼우지 못했다: ${장.기기}/${장.이름} — 화면 주소·주소뿌리를 확인한다`);
        // 커밋된 주 문서의 후보 경로만 저장한다. 원래 요청 URL·인증 쿼리는 목록에 남기지 않는다.
        const 주경로 = 장.문서경로;
        if (주경로 && (!장.문서덧 || 후보보기.공개경로(장.문서덧) !== 주경로)) throw new Error(`배포 후보의 후 주 문서를 끼우지 못했다: ${장.기기}/${장.이름} (${주경로}) — 주소뿌리를 확인한다`);
      }
    }
    // 페이블 때는 후만 다시 찍고 전은 준비 때 그림(앞장들, 절대 경로)과 견준다
    const 장들 = [...앞장들.filter(x => !판들.includes(x.판)), ...r.장들];
    const 차이들 = 앞장들.length ? await 캡처도구.견주기(장들, path.join(폴더, 하위)) : r.차이들;
    // 바뀐 화면 파일(이름 바뀜은 옛 경로)인데 「전」에서 한 번도 바꿔 끼우지 못한 것 — 주소 연결이 틀렸을 수 있다. 바탕에 없는 새 파일은 끼울 것이 없어 뺀다.
    const 웹 = /\.(html?|m?js|css|json|svg)$/i;
    const 이번파일 = new Set([...설정.파일경로들, ...(설정.옛경로들 || [])]);
    // 주소로 찾아 공개본으로 끼운 것(「공개본:<q>」)은 저장소 경로를 모른다 — 뿌리가 있으면 뿌리+q, 없으면 꼬리가 q인 바뀐 파일을 끼운 것으로 본다
    const 뿌리 = 뿌리찾기?.뿌리 ?? null, 공개로끼움 = p => [...끼움].some(q => (뿌리 != null ? p === 뿌리 + q : p === q || p.endsWith(`/${q}`)));
    const 못끼움 = 판들.includes('전') ? 전보기.경로들.filter(p => 웹.test(p) && !r.덧쓴.includes(p) && !공개로끼움(p) && 이번파일.has(p) && 전보기(p) !== null) : [];
    const 상대 = p => 슬래시(path.relative(폴더, p));
    // 장면이 찍은 화면은 --화면 이름과 다르다 — 실제로 찍힌 이름으로 목록을 만든다(주소는 그 그림을 찍은 때의 주소)
    const 목록 = 장면 ? [...new Set(장들.map(x => x.이름))].map(이름 => ({ 이름, 주소: { 전: 장들.find(x => x.이름 === 이름 && x.판 === '전')?.주소, 후: 장들.find(x => x.이름 === 이름 && x.판 === '후')?.주소 } })) : 화면들;
    return { 하위, 화면들: 목록, 장들: 장들.map(x => ({ ...x, 그림: 상대(x.그림) })), 차이들: 차이들.map(x => ({ ...x, ...(x.그림 ? { 그림: 상대(x.그림) } : {}) })),
      못연: r.못연, 덧쓴: r.덧쓴, 못끼움, 헷갈림: [...헷갈림],
      ...(후후보씀 ? { 후후보: { manifestSha256: 후보.manifestSha256, 끼움: [...후끼움].sort() } } : {}),
      ...(후보씀 ? { 전앞판: { 앞판: 앞판.size, 새: 새.size, 끼움: [...끼움].sort(), ...(뿌리찾기 ? { 뿌리찾기: { 뿌리: 뿌리찾기.뿌리, 동률: 뿌리찾기.동률.slice(0, 10) } } : {}) } } : {}) };
  } finally { await 정적?.닫기(); }
}

/** 가져온 캡처 폴더 맨 위의 capture-report.json(캡처 스크립트가 남긴 잰 값) — 「판/기기/이름」마다 잰 칸만 담는다(없으면 null).
 *  줄 꼴은 도구 꼴(판 · 기기 · 이름 · 넘침 · 오류)과 캡처 스크립트 꼴(version · width · name · overflow · errors)을 함께 받는다.
 *  칸이 없는 줄은 그 칸을 재지 않은 것이다. 넘침은 글이면 그대로, true면 「있음」, false · null · 0이면 없음(null), 오류는 배열일 때만 잰 것으로 본다.
 *  읽지 못하거나 꼴을 모르면 조용히 「안 잼」으로 넘기지 않고 멈춘다(11-12 Fable P2 — 잰 값이 있는데 표에서 빠지지 않게). */
const 캡처보고파일 = 'capture-report.json';
/** 가져온 보고의 글(오류 · 넘침)을 검수자 글에 옮기기 전에 다듬는다 — 인증 · 쿠키 · 키 머리 값(따옴표 · JSON 이스케이프 꼴도, 줄 끝까지),
 *  Bearer · Basic 토큰, 주소의 비밀 쿼리 값과 사용자:암호@, JWT 꼴, OpenAI 키 꼴, 숫자와 글자가 섞인 24자 이상 토큰 꼴을 가린다.
 *  가리기 전 4,000자로 자르고(긴 base64에서 식이 느려지지 않게) 잘린 끝의 덩어리(마지막 빈칸 뒤)는 버린다 — 자른 자리가 `사용자:암호@`의 @ 앞이나
 *  토큰 가운데면 끝맺음이 없어 가림 식이 못 잡으니 통째로 뺀다(넷째 고리 GA2). 실을 때는 300자까지에 원문 지문을 붙인다. 가린 뒤에도 같은 원문은
 *  같은 글이라 전후 견줌은 그대로다. 알려진 꼴 밖의 비밀(임의 이름 머리의 짧은 값)은 한계다(Fable 설계 검토 · 한계 잣대). 앞보기를 쓰지 않는다. */
// 가림 식은 모두 원문(OpenAI 키 가림 뒤)에 따로 맞춰 가릴 칸을 모으고, 겹치는 칸을 합쳐 한 번에 가린다 — 차례대로 바꾸면 한 식이 먼저 바꾼 자리 때문에
// 다른 식이 못 맞아 앞 판보다 덜 가리는 일이 생겼다(`Basic https://u:p@…`, 다섯째 고리 GA2). [식, 가릴 무리(0이면 맞은 전체), 거르개]
const 비밀식들 = [
  [/\b(?:(?:proxy-)?authorization|(?:set-)?cookie|x-api-key|x-auth-token|api[-_]?key)\\*["']?\s*[:=]\s*([^\n]*)/dgi, 1],   // 머리 값 — 따옴표 · JSON 이스케이프 꼴도, 줄 끝까지
  [/:\/\/([^/\s:@]+:[^/\s@]+)@/dg, 1],                                                                     // 사용자:암호@ — 앞의 꼴(scheme)은 따지지 않는다
  [/[?&#](?:access_token|id_token|refresh_token|token|key|api_key|apikey|sig|signature|password|passwd|secret|code|auth)=([^&#\s"'<>]+)/dgi, 1],
  // Bearer · Basic 뒤 4자 이상은 낱말이어도 가린다(`Bearer cREdEnTiaLs=` — 다섯째 고리 GA1). 「Basic authentication required」도 가려진다(더 가리는 쪽은 한계)
  // 맞음은 낱말과 빈칸만 먹고 토큰은 앞보기로 잡는다 — `Bearer Basic <토큰>`에서 Basic을 토큰으로 먹으면 뒤의 Basic 식이 못 맞는다(겹친 맞음)
  [/\b(?:Bearer|Basic)\s+(?=([A-Za-z0-9._~+/=-]{4,}))/dgi, 1],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/dg, 0],
  // 숫자와 글자가 함께 든 24자 이상 덩어리 — 글자만 긴 이름(UnhandledPromiseRejectionWarning)과 바로 뒤에 확장자가 붙는 파일 이름(main-3f9a….js)은 남긴다
  [/[A-Za-z0-9_+=-]{24,}/dg, 0, (m, 끝, s) => /\d/.test(m) && /[A-Za-z]/.test(m) && !/^\.[A-Za-z0-9]{1,5}\b/.test(s.slice(끝, 끝 + 7))],
];
export function 오류비밀가림(글) {
  const 원문 = String(글 ?? '');
  let 짧게 = 원문;
  if (원문.length > 4000) { 짧게 = 원문.slice(0, 4000); let i = 짧게.length; while (i > 0 && !/\s/.test(짧게[i - 1])) i--; 짧게 = 짧게.slice(0, i); }
  const s = 오픈AI가리기(짧게), 칸들 = [];
  for (const [식, 무리, 거르개] of 비밀식들) for (const m of s.matchAll(식)) {
    const [처음, 끝] = m.indices[무리] || [];
    if (처음 == null || 끝 <= 처음 || (거르개 && !거르개(m[무리], 끝, s))) continue;
    칸들.push([처음, 끝]);
  }
  칸들.sort((x, y) => x[0] - y[0]);
  let 가린 = '', 앞 = 0;
  for (let k = 0; k < 칸들.length;) {
    let [처음, 끝] = 칸들[k++];
    while (k < 칸들.length && 칸들[k][0] <= 끝) 끝 = Math.max(끝, 칸들[k++][1]);
    가린 += `${s.slice(앞, 처음)}‹가림›`; 앞 = 끝;
  }
  가린 += s.slice(앞);
  return 원문.length > 4000 || 가린.length > 300 ? `${가린.slice(0, 300)} …(원문 ${원문.length}자 · 지문 ${sha(원문).slice(0, 8)})` : 가린;
}
function 캡처보고읽기(폴더) {
  const f = path.join(폴더, 캡처보고파일);
  if (!fs.existsSync(f)) return null;
  let j;
  try { j = JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw new Error(`가져온 캡처의 ${캡처보고파일}을 읽지 못했다: ${e.message} — 고치거나 그 파일을 빼고 다시 준비한다`); }
  const 줄들 = Array.isArray(j) ? j : Array.isArray(j?.장들) ? j.장들 : null;
  if (!줄들) throw new Error(`가져온 캡처의 ${캡처보고파일}을 읽지 못했다: 줄 배열(또는 {"장들": [...]})이 아니다 — 고치거나 그 파일을 빼고 다시 준비한다`);
  const 칸 = (x, ...키) => { for (const k of 키) if (Object.hasOwn(x, k)) return { 있음: true, 값: x[k] }; return { 있음: false }; };
  const 넘침값 = v => (typeof v === 'string' ? (v.trim() ? 오류비밀가림(v.trim()) : null) : v === true ? '있음' : typeof v === 'number' && v > 0 ? `${v}px` : v === false || v === null || v === 0 ? null : undefined);
  // 오류 객체는 글 칸(message · text)만 옮긴다 — 객체를 통째로 글로 바꾸면 요청 머리(인증 값 등)까지 검수자 글에 실린다(GPT GA5).
  // 글 칸이 없으면 값 대신 칸 이름과 내용 지문만 적어, 값이 다른 오류끼리는 전후 견줌에서 다르게 남긴다(다시 GA2). 글은 인증 값을 가린다(다시 GA4)
  const 오류글 = e => 오류비밀가림(typeof e === 'string' ? e
    : e && typeof e === 'object' ? (typeof e.message === 'string' ? e.message : typeof e.text === 'string' ? e.text
      : `(글 칸 없는 오류 객체 — 칸: ${Object.keys(e).slice(0, 8).join(', ') || '없음'} · 지문 ${sha(JSON.stringify(e) ?? '').slice(0, 8)})`)
      : String(e));
  const 표 = new Map();
  for (const x of 줄들) {
    if (!x || typeof x !== 'object') continue;
    const 판 = 칸(x, '판', 'version').값, 기기 = 칸(x, '기기', 'width', 'device').값, 이름 = 칸(x, '이름', 'name').값;
    if (!['전', '후'].includes(판) || 기기 == null || 이름 == null) continue;
    const 값 = {}, 넘 = 칸(x, '넘침', 'overflow'), 오 = 칸(x, '오류', 'errors');
    // 도구 꼴 줄이 잼 칸을 들고 있으면 그대로 따른다 — 잼이 거짓인 칸은 값이 있어도 재지 않은 것이다(GPT GA7)
    const 잼칸 = x.잼 && typeof x.잼 === 'object' ? x.잼 : null;
    if (넘.있음 && 잼칸?.넘침 !== false && 넘침값(넘.값) !== undefined) 값.넘침 = 넘침값(넘.값);
    if (오.있음 && 잼칸?.오류 !== false && Array.isArray(오.값)) 값.오류 = 오.값.map(오류글);
    const 열쇠 = `${판}/${String(기기)}/${String(이름)}`;
    표.set(열쇠, { ...표.get(열쇠), ...값 });
  }
  return 표;
}
/** --캡처 <폴더>: 따로 찍어 둔 그림·글. 전/<기기>/<이름>.png·후/… 꼴이면 그대로 견준다.
 *  넘침 · 콘솔 오류는 이 도구가 재지 않는다 — 장마다 잼 칸에 잰 것만 참으로 두고(capture-report.json), 표는 재지 않은 칸을 「안 잼」으로 적는다. */
async function 캡처가져오기(원본, 폴더) {
  const 대상 = path.join(폴더, '캡처-가져옴');
  fs.cpSync(path.resolve(원본), 대상, { recursive: true });
  const 파일들 = fs.readdirSync(대상, { recursive: true }).map(f => 슬래시(String(f))).filter(f => fs.statSync(path.join(대상, f)).isFile());
  const 보고 = 캡처보고읽기(대상);
  const 장들 = [];
  for (const f of 파일들.filter(x => /^(전|후)\/[^/]+\/[^/]+\.png$/.test(x))) {
    const [판, 기기, 이름] = f.replace(/\.png$/, '').split('/');
    const 글파일 = path.join(대상, f.replace(/\.png$/, '.txt'));
    const 글 = fs.existsSync(글파일) ? fs.readFileSync(글파일, 'utf8') : '';
    const 잰 = 보고?.get(`${판}/${기기}/${이름}`) || {};
    장들.push({ 이름, 판, 기기, 그림: path.join(대상, f), 넘침: 잰.넘침 ?? null, 높이: null, 흔들림: false, 글길이: 글.length, 글sha: sha(글).slice(0, 12), 오류: 잰.오류 ?? [],
      잼: { 넘침: Object.hasOwn(잰, '넘침'), 오류: Object.hasOwn(잰, '오류') } });
  }
  const 차이들 = 장들.length ? await 캡처도구.견주기(장들, 대상) : [];
  for (const 장 of 장들) 장.그림 = 슬래시(path.relative(폴더, 장.그림));
  for (const 차 of 차이들) if (차.그림) 차.그림 = 슬래시(path.relative(폴더, 차.그림));
  const 보고맞춤 = 장들.filter(x => x.잼.넘침 || x.잼.오류).length;
  return { 하위: '캡처-가져옴', 가져옴: true, ...(보고 ? { 보고: 캡처보고파일, 보고맞춤 } : {}), 화면들: [...new Set(장들.map(x => x.이름))].map(이름 => ({ 이름, 주소: {} })), 장들, 차이들, 못연: [], 덧쓴: [], 못끼움: [], 헷갈림: [], 파일: 파일들 };
}
/** 캡처 한 장의 넘침 · 오류 칸 — 이 도구가 찍은 캡처는 늘 쟀다. 가져온 캡처는 잼 칸이 참인 것만 잰 값이고(잼 칸이 없는 옛 묶음도 안 잼), 나머지는 「안 잼」이다. */
const 넘침잼 = (캡, x) => !캡?.가져옴 || x?.잼?.넘침 === true;
const 오류잼 = (캡, x) => !캡?.가져옴 || x?.잼?.오류 === true;
const 넘침칸 = (캡, x) => (!x ? '-' : !넘침잼(캡, x) ? '안 잼' : x.넘침 || '없음');
const 오류칸 = (캡, x) => (!x ? '-' : !오류잼(캡, x) ? '안 잼' : x.오류.length);
const 안잰칸있나 = 캡 => Boolean(캡?.가져옴) && 캡.장들.some(x => !넘침잼(캡, x) || !오류잼(캡, x));
/** Markdown 표 칸 — 가져온 보고의 글(넘침 「왼쪽 4px | 오른쪽 8px」 등)이 세로줄 · 줄바꿈으로 열을 밀지 않게(GPT GA8) */
const 표칸 = v => String(v).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
/** 가져온 캡처의 안 잼 칸 덧말 — 보고 파일이 있었는데 한 장도 못 맞췄으면 그것을 말한다(칸 이름이 달라 조용히 빠지지 않게). */
const 보고덧말 = 캡 => (!캡.보고 ? ''
  : 캡.보고맞춤 ? `. 잰 칸은 가져온 폴더의 ${캡.보고}에서 읽었다(${캡.보고맞춤}장)`
  : `. 가져온 폴더의 ${캡.보고}에서 맞는 장을 찾지 못했다 — 줄마다 판(version) · 기기(width) · 이름(name)이 그림 경로 전|후/<기기>/<이름>.png와 같아야 한다`);

function 화면항목글(캡처, 폴더, 이름) {
  const 캡 = 캡처;
  const 줄 = [];
  const 장 = (판, 기기) => 캡.장들.find(x => x.이름 === 이름 && x.판 === 판 && x.기기 === 기기);
  const 기기들 = [...new Set(캡.장들.filter(x => x.이름 === 이름).map(x => x.기기))].sort((a, b) => Number(b) - Number(a));
  for (const 기기 of 기기들) {
    const 전 = 장('전', 기기), 후 = 장('후', 기기), 차 = 캡.차이들.find(x => x.이름 === 이름 && x.기기 === 기기);
    // 재지 않은 오류(가져온 캡처)는 빈 목록으로 견주지 않는다 — 전을 재지 않았으면 후 오류는 「새」가 아니라 그냥 오류다
    // 가져온 캡처에 전 그림이 없으면 전 오류도 모른다(GPT GA6) — 이 도구가 찍은 캡처는 전이 없으면 새 화면이라 그대로 「새 오류」다
    const 전오류잼 = 전 ? 오류잼(캡, 전) : !캡.가져옴, 후오류잼 = 후 && 오류잼(캡, 후);
    const 새오류 = 후오류잼 ? 후.오류.filter(e => !(전오류잼 ? 전?.오류 || [] : []).includes(e)) : [];
    const 없어진 = 전 && 전오류잼 && 후오류잼 ? 전.오류.filter(e => !후.오류.includes(e)) : [];
    const 새오류이름 = 전오류잼 ? '새 오류' : 전 ? '오류(전은 안 잼)' : '오류(전 그림 없음)';
    const 차글 = !차 ? '' : 차.같음 ? ' · 그림 같음' : ` · 그림 차이 ${차.퍼센트 != null ? `${Number(차.퍼센트).toFixed(2)}%` : 차.이유}${차.위 != null ? `(위에서 ${차.위}~${차.아래}px)` : ''}${차.높이?.전 && 차.높이.전 !== 차.높이.후 ? ` · 높이 ${차.높이.전}→${차.높이.후}` : ''}`;
    줄.push(`- ${기기}px: 가로 넘침 후 ${넘침칸(캡, 후)}${전 ? `(전 ${넘침칸(캡, 전)})` : ''} · 오류 후 ${오류칸(캡, 후)}${전 ? `(전 ${오류칸(캡, 전)})` : ''}${차글}${후?.흔들림 ? ' · 후 그림이 끝내 흔들림' : ''}${후?.잘림 ? ' · 너무 길어 위쪽만 찍음' : ''}`);
    for (const e of 새오류.slice(0, 8)) 줄.push(`  - ${새오류이름}: ${e}`);
    for (const e of 없어진.slice(0, 4)) 줄.push(`  - 없어진 오류: ${e}`);
  }
  if (안잰칸있나(캡) && 기기들.length) 줄.push(`(가져온 캡처라 「안 잼」 칸은 이 도구가 재지 않았다 — 넘침 · 오류가 없다는 뜻이 아니다${캡.보고 ? 보고덧말(캡) : `. 잰 값이 있으면 가져올 폴더 맨 위에 ${캡처보고파일}로 둔다`})`);
  const 글 = (판, 기기) => { const x = 장(판, 기기); if (!x) return null; const f = path.join(폴더, x.그림.replace(/\.png$/, '.txt')); return fs.existsSync(f) ? f : null; };
  const 큰 = 기기들[0];
  if (큰) {
    const 전글 = 글('전', 큰), 후글 = 글('후', 큰);
    if (전글 && 후글) {
      const 바뀜 = 캡처도구.글차이(전글, 후글);
      줄.push(바뀜 ? `보이는 글 바뀐 곳(${큰}px, 전 → 후):\n${줄임(바뀜, 30000)}` : `보이는 글(${큰}px): 전후 같음`);
    }
    for (const 기기 of 기기들.slice(1)) {
      const a = 장('후', 기기), b = 장('후', 큰), 전a = 글('전', 기기), 후a = 글('후', 기기);
      if (a && b && a.글sha !== b.글sha && 전a && 후a) { const 바뀜 = 캡처도구.글차이(전a, 후a); if (바뀜) 줄.push(`보이는 글 바뀐 곳(${기기}px, 전 → 후):\n${줄임(바뀜, 15000)}`); }
    }
    if (후글) {
      const 전부 = fs.readFileSync(후글, 'utf8').replace(/\n{3,}/g, '\n\n').trim();
      줄.push(`보이는 글 전체(${큰}px 후, ${전부.length.toLocaleString('en-US')}자):\n${줄임(전부, 12000)}`);
    }
  }
  return 줄.join('\n');
}

// ── 묶음 만들기 ─────────────────────────────────────────────────────
function 항목(앞, 제목, 몸, 갈래 = '코드', 파일 = null) {
  const id = `${앞}-${sha(몸).slice(0, 4)}`;
  return { id, 앞, 제목, 몸, 갈래, 파일, 글: `### [${id}] ${제목}\n${몸}\n` };
}
/** 한도를 넘는 항목을 조각으로: diff는 @@ 덩이 경계, 덩이 하나가 넘치면 줄 경계. 조각마다 번호에 a·b·c…를 붙인다. */
export function 쪼개기(x, 한도) {
  const 덩이들 = [];
  let 지금 = [];
  for (const 줄 of x.몸.split('\n')) { if (/^@@ /.test(줄) && 지금.length) { 덩이들.push(지금); 지금 = []; } 지금.push(줄); }
  if (지금.length) 덩이들.push(지금);
  const 조각들 = [];
  let 모음 = [], 크기 = 0;
  const 밀기 = () => { if (모음.length) 조각들.push(모음.join('\n')); 모음 = []; 크기 = 0; };
  // 줄 하나가 한도를 넘으면(줄바꿈 없는 긴 글) 바이트 기준으로 자른다
  const 줄자르기 = 줄 => {
    if (바이트(줄) + 1 <= 한도) return [줄];
    const 토막 = [];
    let 지금 = '', 크기 = 0;
    for (const 글자 of 줄) { const b = 바이트(글자); if (크기 + b > 한도 - 1) { 토막.push(지금); 지금 = ''; 크기 = 0; } 지금 += 글자; 크기 += b; }
    if (지금) 토막.push(지금);
    return 토막;
  };
  for (const 덩이 of 덩이들) {
    const b = 바이트(덩이.join('\n')) + 1;
    if (b > 한도) {
      밀기();
      for (const 줄 of 덩이.flatMap(줄자르기)) { const lb = 바이트(줄) + 1; if (크기 + lb > 한도) 밀기(); 모음.push(줄); 크기 += lb; }
      밀기();
      continue;
    }
    if (크기 + b > 한도) 밀기();
    모음.push(...덩이); 크기 += b;
  }
  밀기();
  const 글자 = 'abcdefghijklmnopqrstuvwxyz';
  return 조각들.map((몸, k) => 항목(`${x.앞}${글자[k] ?? `z${k}`}`, `${x.제목} (조각 ${k + 1}/${조각들.length})`, 몸, x.갈래, x.파일));
}
/** 한도 안에서 차례대로 채운다. 코드에서 화면으로 넘어갈 때 지금 묶음이 반을 넘었으면 새 묶음을 연다. */
export function 묶기(항목들, { 한도 }) {
  const 조각들 = 항목들.flatMap(x => (바이트(x.글) > 한도 ? 쪼개기(x, 한도 - 바이트(x.제목) - 200) : [x]));
  const 묶음들 = [];
  let 지금 = null;
  for (const x of 조각들) {
    const b = 바이트(x.글);
    const 갈림 = 지금 && 지금.갈래 !== x.갈래 && 지금.바이트 > 한도 / 2;
    if (!지금 || 지금.바이트 + b > 한도 || 갈림) { 지금 = { 항목: [], 바이트: 0, 갈래: x.갈래 }; 묶음들.push(지금); }
    지금.항목.push(x);
    지금.바이트 += b;
  }
  return 묶음들;
}
const 묶음이름 = k => (k < 26 ? String.fromCharCode(65 + k) : `Z${k - 25}`);

// P1은 배포를 막으므로 검수자마다 같은 기준으로 매긴다(한때 GPT는 지적의 67%, Fable·Claude는 6%를 P0·P1로 매겼다).
const 등급글 = 화면 => `## 등급
- P0: 데이터·인증·라이브 손상
- P1: 실제 사용자나 운영 데이터가 정상 사용 경로에서 밟는 기능 오류(${화면 ? '화면이 깨지거나 못 쓰게 됨, 뜻이 틀려 사용자가 잘못 알게 됨 포함' : '틀린 결과·멈춤·잘못 저장되는 상태 포함'}). 운영 데이터를 지우거나 덮는 일, 인증·권한·돈·개인정보, 배포·검수 관문을 잘못 통과시키는 일은 드문 입력이어도 P1이다
- P2: 품질 문제(${화면 ? '기준 위반·어색하거나 틀린 한국어·같은 것을 다르게 부름·작은 배치 흐트러짐' : '오류 처리·기록·시험의 빈틈, 고치기 어려운 코드'}). 위 P1 예외에 들지 않는 내부 도구·시험·문서의 결함과, 일부러 만든 극단 입력이나 가정한 장애에서만 나는 문제도 P2다
- P3: 추가 확인이 필요한 의심
지적마다 파일·줄(또는 화면 이름)·깨지는 동작·재현 근거를 댄다. 읽지 못한 범위는 coverage.limitations에 밝히고 그 범위로 지적을 만들지 않는다. 취향 차이(더 좋은 표현 제안)는 지적하지 않는다. 글·코드를 통째로 새로 쓰지 말고 무엇이 왜 문제인지와 고칠 방향만 쓴다.`;
export function 규칙글(종류, 작성자 = 'Claude', { 등급 = null, 판 = 정책판 } = {}) {
  const 화면 = 종류 === '화면';
  const 일상승격1번 = !화면 && 등급 === '일상'
    ? '① [핵심 승격 판정 — 필수 1번 질문] 이번 diff가 단 한 줄이라도 인증·세션·권한/RLS·결제·구독·돈·개인정보·파일 업로드·외부 웹훅 서명·다기기 동기화·암호화·운영 DB 스키마/삭제·외부 자동 발송/배포·검수/성역 관문·대규모 아키텍처 개편·Atlas 핵심 엔진에 닿아 핵심 등급 승격이 필요한가? 해당하면 최우선 P1로 「핵심 승격 필요」와 파일:줄 근거를 지적한다\n'
    : '';
  const 번호 = i => (일상승격1번 ? ['②', '③', '④', '⑤', '⑥'][i] : ['①', '②', '③', '④', '⑤'][i]);
  const 정적근거와잣대 = 판 >= 11
    ? '\n\n## 근거와 한계 잣대 규칙\n- 읽기 전용 검수자는 테스트를 직접 실행할 수 없으므로 「구체 입력 → 코드 경로(파일:줄) → 잘못된 결과」 정적 추적을 유효한 재현 근거로 인정한다. 근거를 확인하지 못한 가설적·추측성 의심은 P0·P1로 올리지 말고 P3(확인 필요)로 남긴다.\n- 「한계 잣대 (구현 전 합의)」의 출시 전 제외 항목에 인증·권한/RLS·결제/돈·개인정보·사용자 데이터 유실이 들어 있으면 무효 제외이므로 1차(r1)에서 P1로 반려한다.'
    : '';
  return [
    `너는 SYNK의 ${종류} 검수자다. ${작성자}가 만든 변경을 처음 보는 사람처럼 독립적으로 검수한다. 실제 문제만 찾는다.`,
    등급글(화면) + 정적근거와잣대,
    화면 ? `## 찾을 것
- 바뀐 코드가 깨뜨린 동작: 조건식·이벤트·상태·정규식·템플릿 문자열·import, 글자가 동작에 엮인 곳(판정 집합·비교·정규식·키)과 어긋난 글
- 휴대폰(390px)·컴퓨터(1440px)의 가로 넘침·겹침·잘림, 새로 생긴 콘솔 오류·실패한 요청(화면 항목의 「전 → 후」를 견준다)
- 접근성: 이름 없는 단추·링크, 그림 대체 글, 키보드로 못 닿는 조작, 낮은 글자 대비
- 사용자 글: 뜻이 틀리거나 어색한 한국어, 한 화면 안에서 섞인 말투, 같은 것을 다르게 부른 곳, 사용자 글에 남은 내부 코드·영문 약어·버전 번호`
      : `## 찾을 것
${일상승격1번}${번호(0)} 바뀐 문자열·상수가 다른 코드에서 비교·검색·정규식·키·상태값·기록 사유로 쓰여 동작이 바뀌는 곳(화면이 서버 글로 판정하는 곳 포함)
${번호(1)} 코드 변경의 정확성: 경계값·오류 처리·동시성·시간 초과·되돌리기
${번호(2)} 운영 데이터를 바꾸는 코드의 범위·멱등·되돌리기, 마이그레이션 순서
${번호(3)} 인증·권한·비밀값·개인정보가 새거나 넓어지는 곳
${번호(4)} 시험이 그 동작을 실제로 지키는지(늘 통과하는 시험, 가짜가 실제와 다른 곳)`,
    `## 자료 꼴
항목마다 「### [항목 번호] …」 머리 줄이 있다. diff는 unified 꼴(@@ 머리의 줄 번호)이고, 긴 줄 파일은 「[파일:줄] …앞 [-옛-]{+새+} 뒤…」 꼴(줄 번호는 바뀐 뒤 기준)이다. 글 안의 ␍는 CR 바이트다(줄 끝을 CRLF로 바꾸면 그 줄 끝에 ␍가 보인다).${화면 ? ' 화면 항목은 실제로 띄운 화면에서 뽑은 보이는 글·콘솔 오류·가로 넘침·그림 차이 비율이다(그림 자체는 이 묶음에 없다 — 그림은 다음 검수자가 본다).' : ''}
이 묶음에 없는 파일은 다른 묶음이 맡는다 — 보지 못한 코드를 추측해 지적하지 않는다.`,
    `## 답
주어진 JSON 꼴로만 답한다. findings마다 grade·location(파일:줄 또는 「화면 이름 · 그 글」)·quote(지금 글·코드를 그대로)·problem(무엇이 왜 문제인지와 재현 근거)·fix(고칠 방향 한 줄). 지적이 없으면 빈 목록.
seen에는 읽은 항목 번호를 머리 줄의 대괄호 안 그대로 정확히 한 번씩 모두 적는다. coverage.reviewed에는 읽은 범위, coverage.limitations에는 못 본 것을 적는다. coverage.complete는 제공된 검토 항목을 모두 검토했을 때만 true, coverage.missing에는 생략·미열람·확인 못 한 제공 항목 ID를 적는다. 한 항목의 일부라도 못 읽으면 complete:false다. 제공 범위 밖 참고 한계는 limitations에만 적되, 제공 내용을 못 읽은 사실을 숨기지 않는다.
endMarker에는 자료 맨 끝 「자료 끝 표식:」 뒤의 글을 그대로 적는다. 그 줄을 보지 못했으면 「truncated」라고 적는다.`,
  ].join('\n\n');
}

export function 묶음글({ 규칙, 배경, 한계잣대글 = null, 커밋, 파일목록, 이름, 차례, 전체, 항목들 }) {
  const 몸 = [
    규칙,
    `## 이번 변경\n${배경.trim()}`,
    한계잣대글 && String(한계잣대글).trim() ? `## 한계 잣대 (구현 전 합의)\n${String(한계잣대글).trim()}` : null,
    커밋 ? `## 커밋\n${커밋}` : null,
    `## 바뀐 파일 전체 ${파일목록.length}개(이 묶음은 ${전체}묶음 가운데 ${차례}번째 「${이름}」 — 다른 묶음의 파일은 그 묶음이 본다)\n${파일목록.join('\n')}`,
    `## 이 묶음의 자료(항목 ${항목들.length}개)\n\n${항목들.map(x => x.글).join('\n')}`,
  ].filter(Boolean).join('\n\n');
  const 표식 = `END_OF_REVIEW_${이름}_${sha(몸).slice(0, 12)}`;
  return { 글: `${몸}\n\n자료 끝 표식: ${표식}\n`, 표식 };
}

const 상태말 = { A: '새', M: '바뀜', D: '지움', R: '옮김', C: '복사', T: '형식' };
const 수글 = f => (f.이진 ? '이진' : `+${f.더함 ?? '?'} −${f.뺌 ?? '?'}`);

/** 지금 상태로 자료를 모은다(준비·페이블이 같이 쓴다). */
async function 자료모으기(설정, 폴더, { 시험 = true, 캡처 = true, 캡처하위 = '캡처', 캡처판 = ['전', '후'], 앞장들 = [], 알리기 = () => {}, 생성물곳 = '생성물' } = {}) {
  const 파일들 = 바뀐파일들({ 바탕: 설정.바탕.커밋, 끝: 설정.끝 === '작업본' ? '작업본' : 설정.끝.커밋, 경로: 설정.경로, cwd: 설정.저장소 });
  // 검수한 판의 바이트도 해시 이름으로 모은다 — 고친 뒤 「다시」가 이 판과 지금 판의 diff를 만든다
  const 내용 = new Map();
  const 앞스냅샷 = 소스스냅샷(설정, 파일들, { 내용 }), 앞후보 = 후보읽기(설정.배포후보);
  // 후보의 앞 공개본(.앞판)은 한 번 읽어 「전」 캡처와 후보 diff가 같은 판을 쓴다.
  const 앞판씀 = Boolean(설정.배포후보);
  const 후보앞판 = 앞판씀 ? 후보앞판읽기(설정.배포후보) : { 판: new Map(), 증명: null };
  설정.파일경로들 = 파일들.map(f => f.경로);
  설정.옛경로들 = 파일들.filter(f => f.옛경로).map(f => f.옛경로);
  for (const f of 파일들) {
    if (맞나(f.경로, 설정.넣음)) continue;
    if (맞나(f.경로, [...기본뺌, ...설정.뺌])) f.뺀까닭 = '생성물·잠금 파일(--넣음으로 넣는다)';
  }
  for (const f of 파일들.filter(x => !x.이진 && !x.뺀까닭)) {
    const d = 파일diff(f, 설정);
    f.diff = d;
  }
  const 자료 = { 파일들, 커밋: 커밋목록(설정), 전체diff: 전체diff(설정, 파일들) };
  // 곁자료·후보도 끝 snapshot 전에 한 번 읽는다. snapshot 뒤 다시 읽어 다른 판을 묶지 않는다.
  자료.곁내용 = 설정.곁.map(spec => {
    const p = spec.replace(/:\d+-\d+$/, '').replace(/\\/g, '/');
    return 설정.끝 === '작업본' ? fs.readFileSync(안전경로(설정.저장소, p), 'utf8') : git(['show', `${설정.끝.커밋}:${p}`], { cwd: 설정.저장소 });
  });
  자료.후보내용 = (앞후보?.항목 || []).map(f => {
    if (f.sha256 === null) return null;
    const b = fs.readFileSync(안전경로(설정.배포후보, f.경로));
    if (sha(b) !== f.sha256) throw new Error(`준비 중 배포 후보가 바뀌었다: ${f.경로}`);
    내용.set(f.sha256, b);
    return b;
  });
  // 생성물(2026-11-21 · 설계 주인 11-20 저녁): 명세의 원천 커밋 · 되돌림 · 빌더로 다시 지어 후보와 sha256이 같을 때만 잇는다(다르면 여기서 멈춘다).
  if (설정.생성물) {
    if (!앞후보) throw new Error('--생성물은 --배포후보와 함께 쓴다');
    const 정보 = 생성물명세읽기(설정.생성물);
    알리기(`생성물 ${정보.명세.항목.length}개를 원천 ${정보.명세.원천.slice(0, 10)}에서 다시 짓는다`);
    const 재현 = 생성물재현(정보, { 저장소: 설정.저장소, 후보: 앞후보, 후보내용: 자료.후보내용, 앞판: 후보앞판.판, 알리기 });
    // 근사 허용 밖 명세는 모든 항목이 바탕 재현 같음일 때만 선다 — 하나라도 근사 길로 내려가면 증거를 쓰기 전에 멈춘다(결정 11-25).
    생성물근사확인(정보, 재현);
    자료.생성물 = { 정보, 재현, 파일들: 생성물증거쓰기(폴더, 정보, 재현, { 곳: 생성물곳, 앞판: 후보앞판.판 }) };
  }
  if (설정.배경파일) 자료.배경 = fs.readFileSync(path.resolve(설정.배경파일), 'utf8');
  if (시험 && 설정.시험.length) { 알리기(`시험: node --test ${설정.시험.join(' ')}`); 자료.시험 = 시험돌리기(설정.시험, { cwd: 설정.저장소, 폴더 }); }
  else if (설정.시험결과) 자료.시험 = 받은시험결과(path.resolve(설정.시험결과), 폴더);
  if (캡처 && (설정.화면.length || 설정.장면)) { 알리기(`화면 ${설정.화면.length || '장면'} × 1440·390 × ${캡처판.join('·')} 캡처`); 자료.화면 = await 화면찍기(설정, 폴더, { 판들: 캡처판, 하위: 캡처하위, 앞장들, 후보: 앞후보, 후보앞판, 앞판씀, 알리기 }); }
  if (캡처 && 설정.캡처) 자료.가져온캡처 = await 캡처가져오기(설정.캡처, 폴더);
  const 뒤파일 = 바뀐파일들({ 바탕: 설정.바탕.커밋, 끝: 설정.끝 === '작업본' ? '작업본' : 설정.끝.커밋, 경로: 설정.경로, cwd: 설정.저장소 });
  if (정규해시(앞스냅샷) !== 정규해시(소스스냅샷(설정, 뒤파일)) || 정규해시(앞후보) !== 정규해시(후보읽기(설정.배포후보))
    || 앞판씀 && 정규해시(후보앞판.증명) !== 정규해시(후보앞판읽기(설정.배포후보).증명)) throw new Error('검수 준비 중 소스·의존 파일·배포 후보가 바뀌었다 — 새로 준비한다');
  if (자료.생성물 && 정규해시(생성물해시(자료.생성물.정보)) !== 정규해시(생성물해시다시(설정.생성물))) throw new Error('검수 준비 중 생성물 명세 · 대본이 바뀌었다 — 새로 준비한다');
  자료.스냅샷 = 앞스냅샷;
  자료.배포후보 = 앞후보;
  자료.후보앞판 = 후보앞판;
  자료.내용 = 내용;
  return 자료;
}

/** 배포 후보 항목들. 앞판(경로 → 앞 공개본 바이트)이 있는 파일은 통째가 아니라 앞 공개본과의 diff만 싣는다 —
 *  화면 첫 판에서 후보 본문을 통째로 실으면 원본의 10배가 된 적이 있다(29.7MB : 3.1MB). */
export function 후보항목들(candidate, contents, { 앞판 = null, 생성물 = null } = {}) {
  if (contents.length !== candidate.항목.length) throw new Error('배포 후보 내용 수 불일치');
  const items = [항목('P00', '배포 후보 manifest — 실제 올릴 내용과 삭제·모드', JSON.stringify(candidate, null, 2))];
  for (const [i, f] of candidate.항목.entries()) {
    const b = contents[i], prefix = `P${String(i + 1).padStart(2, '0')}`, title = `배포 후보 ${f.경로} (${f.종류}, ${f.모드})`;
    // 생성물(2026-11-21): 바탕 재현이 같은 항목만 본문 · 앞 공개본 차이 대신 재현 결과를 가리킨다. 다시 지은 바이트가 이 후보와 같다는 것은 준비가
    // 확인했다(G00). 바탕 재현이 안 된 항목은 아래 본문 차이(앞 공개본 → 후보)나 본문 그대로 가고, 제목에 그 까닭을 단다(설계 주인 11-21).
    const 생 = 생성물?.get(f.경로);
    if (생 && (!Buffer.isBuffer(b) || sha(b) !== f.sha256 || 생.재현sha256 !== f.sha256)) throw new Error(`생성물 후보 SHA 불일치: ${f.경로}`);
    // 바탕 재현이 안 됐어도 대조(모듈 · 문자열 — 설계 주인 11-21 답)가 있으면 본문 대신 대조 항목(G3 · G4)을 본다. 처음 고리 판정이 그 항목이
    // 묶음에 있는지 본다.
    if (생?.바탕재현 !== true && 생?.대조) {
      items.push(항목(prefix, `${title} — 생성물(바탕 재현 안 됨 · ${생.대조.대신}: [${생.대조.항목들.join('] [')}]를 본다)`, `생성물: 바탕 재현이 안 돼(${생.바탕까닭}) 본문 대신 ${생.대조.꼴} 대조로 본다(설계 주인 11-21).\n후보 sha256: ${f.sha256}\n재현 sha256: ${생.재현sha256}(같음)\n라이브 sha256: ${생.라이브sha256}\n바이트 수: ${b.length}\n만든곳: ${생.만든곳}\n대조 항목: ${생.대조.항목들.join(', ')}`));
      continue;
    }
    if (생?.바탕재현 === true) {
      items.push(항목(prefix, `${title} — 생성물(바탕 재현 같음 · 본문 대신 [G00] 재현 결과와 원천 차이를 본다)`, `생성물: 본문과 앞 공개본 차이를 싣지 않는다(설계 주인 11-20 저녁 · 11-21).\n후보 sha256: ${f.sha256}\n재현 sha256: ${생.재현sha256}(같음)\n라이브 sha256: ${생.라이브sha256} — 바탕 ${생.바탕.slice(0, 10)}에서 다시 지은 sha256과 같다(바탕 재현 같음)\n바이트 수: ${b.length}\n만든곳: ${생.만든곳}`));
      continue;
    }
    const 제목 = 생 ? `${title} — 생성물이지만 바탕 재현 안 됨(${생.바탕까닭}): 본문 차이를 검수한다` : title;
    // 바탕 재현이 안 된 생성물은 본문 차이를 읽어야 충족이다 — 이진 파일은 해시와 크기만 남아 읽을 본문이 없으므로 준비를 멈춘다(GPT GB3).
    const 이진인가 = x => Buffer.isBuffer(x) && x.subarray(0, 8000).includes(0);
    if (생 && (이진인가(b) || 이진인가(앞판?.get(f.경로)))) throw new Error(`생성물 ${f.경로}은 바탕 재현이 안 됐는데 이진 파일이라 본문 차이로 볼 수 없다 — 바탕 재현을 맞추거나 명세 항목에 대조를 적는다`);
    const 앞 = b && 앞판?.get(f.경로);
    if (앞) {
      const d = 두판diff(앞, b, f.경로);
      items.push(항목(prefix, `${제목} — 앞 공개본과 달라진 곳만(${d.꼴 === '낱말' ? '긴 줄 파일이라 바뀐 낱말만' : d.꼴 === 'diff' ? '앞뒤 5줄' : d.꼴})`, d.글 || '(내용 차이 없음)', '코드', null));
      continue;
    }
    const body = !b ? '(삭제)' : b.subarray(0, 8000).includes(0) ? `(이진 파일: sha256 ${f.sha256}, ${b.length}바이트 — 화면·자산 검토는 최종 검수자가 파일을 열어 확인)` : b.toString('utf8');
    items.push(항목(prefix, 제목, body, '코드', null));
  }
  return items;
}
const 조사끝 = /(?:으로|에서|에게|까지|부터|은|는|이|가|을|를|의|에|로|도|와|과)$/;
/** 지운 문구가 배포 후보의 안 바뀐 줄에 남은 곳을 모델 없이 찾는다. 후보를 달라진 곳만 읽히므로 안 바뀐 줄의 옛 문구는 이 대조가 맡는다 —
 *  한 곳만 고치고 다른 답변에 옛 장면이 남아 공개 질문창이 없는 장면을 안내할 뻔했다. 낱말 둘씩 찾는다(조사는 뗀다). 후보들 = [{ 경로, 글, 앞글 }]. */
export function 옛문구찾기(diff, 후보들, { 상한 = 30 } = {}) {
  const 지운 = [];
  let 머리 = false;   // 파일 머리말(「diff --git」부터 첫 「@@」 앞)만 건너뛴다 — 덩이 안의 「--- 」 줄은 「-- 」로 시작하는 지운 줄이다(GPT -e GF1)
  for (const l of String(diff).split('\n')) {
    if (l.startsWith('diff --git ')) { 머리 = true; continue; }
    if (l.startsWith('@@')) { 머리 = false; continue; }
    if (머리) continue;
    if (l.startsWith('-')) 지운.push(l.slice(1));
    for (const m of l.matchAll(/\[-(.+?)-\]/g)) 지운.push(m[1]);
  }
  const 쌍들 = new Set();
  for (const l of 지운) for (const 덩이 of l.match(/[가-힣0-9]+(?: [가-힣0-9]+)+/g) || []) {
    const 낱말 = 덩이.split(' ');
    for (let i = 0; i + 1 < 낱말.length; i++) {
      const 쌍 = `${낱말[i]} ${낱말[i + 1].length > 2 ? 낱말[i + 1].replace(조사끝, '') : 낱말[i + 1]}`;
      if (쌍.length >= 5 && /[가-힣]{2}/.test(쌍)) 쌍들.add(쌍);
    }
  }
  const 찾음 = [];
  for (const { 경로, 글, 앞글 } of 후보들) {
    const 앞줄 = new Set(앞글.split('\n')), 본 = new Set();
    for (const [i, 줄] of 글.split('\n').entries()) {
      if (!앞줄.has(줄)) continue;      // 달라진 줄은 검수자가 diff로 본다
      for (const 쌍 of 쌍들) {
        const k = 줄.indexOf(쌍);
        if (k < 0 || 본.has(쌍)) continue;
        본.add(쌍);
        찾음.push({ 문구: 쌍, 경로, 줄: i + 1, 곁: 줄.slice(Math.max(0, k - 40), k + 쌍.length + 40).trim() });
        if (찾음.length >= 상한) return 찾음;
      }
    }
  }
  return 찾음;
}
function 항목만들기(자료, 설정, 폴더, 앞판) {
  const 항목들 = [];
  if (자료.시험) 항목들.push(항목('T01', '시험 결과', 시험결과글(자료.시험)));
  설정.곁.forEach((spec, i) => {
    const m = /^(.*?)(?::(\d+)-(\d+))?$/.exec(spec);
    const 경로 = m[1].replace(/\\/g, '/');
    const 원 = 자료.곁내용[i];
    const 줄들 = 원.replace(/\r\n/g, '\n').split('\n');
    const 시작 = m[2] ? Math.max(1, Number(m[2])) : 1, 끝줄 = m[3] ? Math.min(줄들.length, Number(m[3])) : 줄들.length;
    const 몸 = 줄들.slice(시작 - 1, 끝줄).map((l, k) => `${String(시작 + k).padStart(5)}| ${l}`).join('\n');
    항목들.push(항목(`X${String(i + 1).padStart(2, '0')}`, `곁 자료 ${경로}${m[2] ? `:${시작}-${끝줄}` : ''} (맥락으로 주는 파일 · 끝 판 · 줄 번호)`, 몸, '코드', 경로));
  });
  let n = 0;
  for (const f of 자료.파일들.filter(x => x.diff)) {
    n++;
    const 꼴 = f.diff.꼴 === '낱말' ? '긴 줄 파일이라 바뀐 낱말만' : f.diff.꼴 === '새 파일' ? '추적 안 된 새 파일' : 'unified diff, 앞뒤 5줄';
    항목들.push(항목(`D${String(n).padStart(2, '0')}`, `${f.옛경로 ? `${f.옛경로} → ` : ''}${f.경로} — ${상태말[f.상태] || f.상태} ${수글(f)} (${꼴})`, f.diff.글 || '(내용 차이 없음)', '코드', f.경로));
  }
  for (const 캡 of [자료.화면, 자료.가져온캡처].filter(Boolean)) {
    const 앞판글 = 캡.전앞판?.끼움?.length ? '배포 후보의 파일은 지금 공개본(.앞판), 그 밖의 바뀐 파일은 바탕 판' : null;
    캡.화면들.forEach((h, i) => {
      const 주소 = h.주소?.후 ? ` — 후 ${h.주소.후}${h.주소.전 && h.주소.전 !== h.주소.후 ? ` · 전 ${h.주소.전}${앞판글 ? ` (전: ${앞판글})` : ''}` : ` (전: 같은 주소에 ${앞판글 || '바뀐 파일만 바탕 판'})`}` : '';
      항목들.push(항목(`S${String(i + 1).padStart(2, '0')}${캡.가져옴 ? 'g' : ''}`, `화면 「${h.이름}」${주소}`, 화면항목글(캡, 폴더, h.이름) || '(찍힌 그림 없음)', '화면', null));
    });
  }
  if (자료.배포후보) {
    const 생성물들 = 자료.생성물 ? new Map(자료.생성물.재현.결과.map(r => [r.경로, r])) : null;
    항목들.push(...후보항목들(자료.배포후보, 자료.후보내용, { 앞판, 생성물: 생성물들 }));
    if (자료.생성물) 항목들.push(...생성물항목들(자료.생성물.정보, 자료.생성물.재현).map(x => 항목(x.앞, x.제목, x.몸, x.갈래 || '코드', null)));
    const 후보글들 = 자료.배포후보.항목.flatMap((f, i) => { const b = 자료.후보내용[i], 앞 = 앞판.get(f.경로); return b && 앞 && !생성물들?.has(f.경로) && !b.subarray(0, 8000).includes(0) ? [{ 경로: f.경로, 글: b.toString('utf8'), 앞글: 앞.toString('utf8') }] : []; });
    const 남은 = 옛문구찾기(자료.전체diff, 후보글들);
    if (남은.length) 항목들.push(항목('W01', `지운 문구가 배포 후보의 안 바뀐 줄에 남은 곳 ${남은.length}건(도구 대조 — 일부러 남긴 것일 수 있다)`, 남은.map(x => `- 「${x.문구}」 ${x.경로}:${x.줄} — …${x.곁}…`).join('\n')));
  }
  return 항목들;
}

// 같은 파일이 이름과 상관없이 며칠 안에 회차마다 P0·P1을 내면 땜질이 아니라 설계 문제다 — 묶음 이름을 새로 지으면 사슬로는 안 걸려서
// 한 파일이 11회차에 P0·P1 20건을 낸 적이 있다. 창이 없으면 몇 주 떨어진 다른 일까지 이어진 것으로 센다.
export const 설계관문 = { 회차: 3, 창시간: 72 };
const 검수받은회차 = (폴더, 표) => Boolean(표.페이블) || fs.readdirSync(폴더).some(n => /^(?:아르곤|GPT|Claude|Fable)-[A-Z0-9]+\.json$/.test(n) || /^Fable-답-/.test(n));
/** 지적 위치 글이 그 파일을 가리키는가. 저장소 기준 경로가 경계에 맞게 온전히 있으면 그 파일이다 — backup/src/a.js도 src/a.js.map도 src/a.js가 아니다.
 *  문장 끝 마침표(「src/a.js.」)는 경계로 본다. 경로가 온전히 없어도 끝부분(파일 이름, 또는 뒤쪽 폴더와 파일 이름)이 같은 경계로 있고, 그 끝부분이
 *  그 회차 파일 목록에서 이 파일 하나만 가리키면 이 파일이다 — 검수자는 위치를 「pulse-requests.mjs:95-99」처럼 이름만 적는 일이 잦아, 12-17 PULSE 납품
 *  사슬은 같은 파일이 세 회차 연달아 P1을 내고도 관문을 지났다. 끝부분 앞에 다른 경로가 붙으면(「backup/a.js」) 경계가 아니라 맞지 않고,
 *  같은 끝부분이 그 회차에 둘 이상이면(a/index.js · b/index.js의 「index.js」, 요청.js · 견적 요청.js의 「요청.js」) 세지 않는다. */
function 위치맞나(위치, 경로, 파일들 = []) {
  // 역슬래시는 어느 PC에서나 「/」로 본다 — 슬래시()는 그 PC의 구분자만 바꿔 리눅스에서는 「backup\a.js」의 a.js가 경계로 보인다
  const s = String(위치 || '').replace(/\\/g, '/'), 이어짐 = c => Boolean(c) && /[\p{L}\p{N}_/-]/u.test(c);
  const 있나 = 글 => {
    if (!글) return false;   // 빈 글은 indexOf가 글 끝에서 멈추지 않는다
    for (let i = s.indexOf(글); i >= 0; i = s.indexOf(글, i + 1)) {
      const 앞 = s[i - 1], 뒤 = s[i + 글.length];
      if (이어짐(앞) || 앞 === '.') continue;
      if (이어짐(뒤) || (뒤 === '.' && 이어짐(s[i + 글.length + 1]))) continue;
      return true;
    }
    return false;
  };
  if (있나(경로)) return true;
  // 목록의 파일도 위치 글과 같은 경계로 본다 — 「src/견적 요청.js」는 공백 뒤가 경계라 「요청.js」를 가리키는 파일이기도 하다(GPT 검수 12-17)
  const 앞경계 = c => c === undefined || c === '/' || !(이어짐(c) || c === '.');
  const 마디 = 경로.split('/');
  for (let k = 1; k < 마디.length; k++) {
    const 끝 = 마디.slice(k).join('/');
    if (!있나(끝)) continue;
    // 가장 긴 끝부분에서 판정한다 — 더 짧은 끝부분은 이 끝부분이 가리키는 파일을 모두 가리키니 하나로 갈릴 수 없다.
    // 글이 아닌 값(경로가 빠진 옛 항목)은 건너뛴다 — 거기에 걸려 관문이 터지지 않게
    const 가리킴 = [...파일들].filter(p => typeof p === 'string' && p.endsWith(끝) && 앞경계(p[p.length - 끝.length - 1]));
    return 가리킴.length === 1 && 가리킴[0] === 경로;
  }
  return false;
}
/** 뿌리 아래에서 검수받은 회차들 — 가장 최근 것부터. 닻은 그 회차를 설계 검토나 이어감 기록으로 연 파일들이다.
 *  창의 두 배를 읽는다: 창은 파일마다 가장 최근 회차부터 재므로(설계관문찾기), 그 회차가 창 끝에 걸려 있어도 그 앞 창만큼이 보여야 한다. */
function 회차모으기(뿌리, { 지금, 창시간 }) {
  const 끝 = 지금 - 2 * 창시간 * 3_600_000, 회차들 = [], 연곳 = x => new Set((Array.isArray(x?.걸린곳) ? x.걸린곳 : []).map(k => k?.경로).filter(Boolean));
  for (const 이름 of fs.readdirSync(뿌리)) {
    const 폴더 = path.join(뿌리, 이름), f = path.join(폴더, '묶음.json');
    if (!fs.existsSync(f) || fs.statSync(f).mtimeMs < 끝) continue;
    let 목록;
    try { 목록 = readJson(f); } catch { continue; }
    const 때 = Date.parse(목록.만든때);
    if (!(때 >= 끝) || !Array.isArray(목록.파일)) continue;
    const 표 = 지적표읽기(폴더);
    if (!검수받은회차(폴더, 표)) continue;
    let 머리 = null;
    try { 머리 = 사슬머리이름(폴더); } catch { /* 끊긴 사슬 — 한계는 닫힌 것으로 치지 않는다 */ }
    const 한계닫힘 = x => x.처리 === '한계로 닫음' && 한계닫힘까닭(x, 목록.이름 || 이름, 머리) === null;
    회차들.push({ 이름: 목록.이름 || 이름, 때, 파일: new Set(목록.파일.map(x => x.경로)), 지적: (표.지적 || []).filter(x => ['P0', 'P1'].includes(x.등급) && !['재현 안 됨', '반영 안 함'].includes(x.처리) && !한계닫힘(x)),
      닻: { 설계: 연곳(목록.설계검토), 이어감: 연곳(목록.이어감), 이어감해시: typeof 목록.이어감?.sha256 === 'string' ? 목록.이어감.sha256 : null },
      잣대: typeof 목록.한계잣대?.파일 === 'string' ? 목록.한계잣대.파일 : null });
  }
  return 회차들.sort((a, b) => b.때 - a.때);
}
const 지적살았나 = (g, 경로) => g.지적.some(x => 위치맞나(x.위치, 경로, g.파일));
/** 설계 관문이 멈출 곳과 단계. 파일마다 가장 최근부터 연달아 P0·P1이 나온 회차의 줄을 본다.
 *  창은 그 파일의 가장 최근 회차부터 잰다(그 회차가 지금부터 창 안일 때만 줄을 세운다) — 지금부터 재면 유호님 답을 기다리는 동안 닻이 창 밖으로 밀려
 *  둘째 멈춤이 이어감 기록 없이 풀린다(설계 검토 12-01). 가장 최근 회차 뒤로 창만큼 조용하면 새로 시작한다.
 *  「설계」: 줄이 관문 회차에 닿았고 그 줄에 설계 검토나 이어감으로 연 회차가 없다 — 설계 검토와 한계 잣대를 받는다.
 *  「유호님」: 줄에 닻(가장 최근 이어감 기록으로 연 회차 가운데 가장 이른 것, 없으면 가장 이른 설계 검토)이 있고 닻부터 지금까지가 관문 회차에 닿았다 — 설계 검토로는 더 열지 않는다.
 *  차례로 준비해 검수받는 흐름에서 기록 하나가 여는 것은 관문 회차만큼이다. 같은 이어감 기록으로 묶음 둘을 준비해 차례로 검수받아도 닻은 그 가운데 가장 이른 회차다.
 *  닻 뒤 회차가 모자라면 걸리지 않는다. 관문은 준비 · 다시 때만 선다 — 미리 준비해 둔 묶음은 그 뒤 검수 결과를 다시 재지 않는다(받아들인 한계).
 *  2026-12-01: 기록 하나가 몇 회차든 열어 주어 11월 사슬 473개 가운데 83개가 네 회차를 넘겼고, 그 사슬들이 검수 회차 1,098번의 절반을 썼다. */
export function 설계관문찾기(뿌리, 경로들, { 지금 = Date.now(), 회차 = 설계관문.회차, 창시간 = 설계관문.창시간 } = {}) {
  if (!경로들.length || !fs.existsSync(뿌리)) return [];
  const 회차들 = 회차모으기(뿌리, { 지금, 창시간 });
  return 경로들.flatMap(경로 => {
    const 본 = 회차들.filter(g => g.파일.has(경로)), 창 = 창시간 * 3_600_000, 줄 = [];
    if (!본.length || 본[0].때 < 지금 - 창) return [];
    for (const g of 본) { if (g.때 < 본[0].때 - 창 || !지적살았나(g, 경로)) break; 줄.push(g); }
    if (줄.length < 회차) return [];
    const 이어감 = 줄.findIndex(g => g.닻.이어감.has(경로)), 같은기록 = g => g.닻.이어감.has(경로) && g.닻.이어감해시 === 줄[이어감].닻.이어감해시;
    const 닻 = 이어감 >= 0 ? 줄.findLastIndex(같은기록) : 줄.findLastIndex(g => g.닻.설계.has(경로));
    if (닻 < 0) return [{ 경로, 단계: '설계', 회차들: 줄.slice(0, 회차).map(g => g.이름).reverse() }];
    if (닻 + 1 < 회차) return [];
    // 잣대는 이 파일의 설계 관문을 연 회차의 것만 — 같은 회차에 섞인 다른 파일의 잣대를 보이지 않는다
    return [{ 경로, 단계: '유호님', 회차들: 줄.slice(0, 닻 + 1).map(g => g.이름).reverse(), 연달아: 줄.length, 잣대: 줄.find(g => g.잣대 && g.닻.설계.has(경로))?.잣대 ?? null }];
  });
}
/* 한계 잣대: 첫 멈춤(설계 검토) 때 함께 내는 JSON 기록. { 종류: 'synk-review-limit-scale/v1', 고칠것: ['…'], 한계로둘것: ['…'] }
 * 도구는 두 칸이 글만 담은 배열이고 빈칸 아닌 글이 하나 이상씩 있는지만 본다 — 항목의 뜻, 겹침, 다른 키는 보지 않는다(글을 읽어 꼴을 가리던 판은 세 회차 연달아
 * 꼴 지적을 냈다, 설계 검토 12-01). 잣대는 지적을 닫지 않는다 — 한계로 닫는 것은 유호님의 한계 승인 기록뿐이다. 둘째 멈춤에서 유호님께 여쭐 때 보인다. */
export const 한계잣대종류 = 'synk-review-limit-scale/v1';
/** 기록 파일을 바이트로 읽어 UTF-8로 엄격하게 푼다 — 깨진 바이트를 다른 글자로 바꿔 읽지 않고, 해시는 파일 바이트 그대로 뜬다. */
function 기록글읽기(f, 무엇) {
  let 바이트;
  try { 바이트 = fs.readFileSync(f); } catch (e) { throw new Error(`${무엇} 파일을 못 읽었다(${e?.code || e?.message}): ${f}`); }
  try { return { sha256: sha(바이트), 글자: new TextDecoder('utf-8', { fatal: true }).decode(바이트).replace(/^﻿/, '') }; } catch { throw new Error(`${무엇} 파일이 UTF-8 글이 아니다: ${f}`); }
}
export function 한계잣대읽기(파일) {
  const f = path.resolve(파일), { sha256, 글자 } = 기록글읽기(f, '한계 잣대');
  let v;
  try { v = JSON.parse(글자); } catch { throw new Error(`한계 잣대가 JSON이 아니다: ${f}`); }
  // 칸은 글만 담은 배열이고, 빈칸 아닌 글이 하나 이상 있어야 한다. 곁의 빈 글은 받고(["고칠 것", ""]), 글이 아닌 값이 섞이면 받지 않는다(["가", 3]).
  const 칸 = x => Array.isArray(x) && x.every(s => typeof s === 'string') && x.some(s => s.trim().length > 0);
  if (v?.종류 !== 한계잣대종류 || !칸(v.고칠것) || !칸(v.한계로둘것)) throw new Error(`한계 잣대의 꼴이 아니다(종류 ${한계잣대종류} · 고칠것 [글] · 한계로둘것 [글] — 두 칸은 글만 담은 배열이고 빈칸 아닌 글이 하나 이상씩. 무엇을 고치고, 무엇을 유호님께 한계로 여쭐지): ${f}`);
  return { 파일: f, sha256 };
}
const 달력날짜 = s => { if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const d = new Date(`${s}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
/* 이어감 기록: 둘째 멈춤에서 유호님이 「계속 고쳐」라고 하신 말씀을 적은 JSON. 멈출 때마다 새 기록이다(같은 기록을 두 번 받지 않는다).
 * { 종류: 'synk-review-continue-approval/v1', 말씀: <유호님 말씀 원문>, 날짜: 'YYYY-MM-DD', 경로: ['<걸린 파일>', …] } */
export const 이어감종류 = 'synk-review-continue-approval/v1';
export function 이어감읽기(파일) {
  const f = path.resolve(파일), { sha256, 글자 } = 기록글읽기(f, '이어감 기록');
  let v;
  try { v = JSON.parse(글자); } catch { throw new Error(`이어감 기록이 JSON이 아니다: ${f}`); }
  const 글 = x => typeof x === 'string' && x.trim().length > 0;
  if (v?.종류 !== 이어감종류 || !글(v.말씀) || !달력날짜(v.날짜) || !Array.isArray(v.경로) || !v.경로.length || !v.경로.every(글)) {
    throw new Error(`이어감 기록의 꼴이 아니다(종류 ${이어감종류} · 말씀 · 달력에 있는 날짜 YYYY-MM-DD 글 · 경로 [걸린 파일]): ${f}`);
  }
  // 기록의 경로는 어느 PC에서 읽어도 같게 맞춘다 — 슬래시()는 그 PC의 구분자만 바꿔서 리눅스에서는 「src\p.js」가 그대로 남는다
  return { 파일: f, sha256, 경로: new Set(v.경로.map(p => p.trim().replace(/\\/g, '/'))) };
}
/** 그 이어감 기록으로 열어 검수까지 받은 묶음의 이름. 준비만 하고 검수받지 않은 묶음은 닻이 되지 않으므로 쓴 것으로도 치지 않는다(잘못 준비해 다시 준비할 수 있게). */
function 이어감쓴곳(뿌리, 해시) {
  for (const 이름 of fs.readdirSync(뿌리)) {
    const 폴더 = path.join(뿌리, 이름), f = path.join(폴더, '묶음.json');
    if (!fs.existsSync(f)) continue;
    try { if (readJson(f).이어감?.sha256 === 해시 && 검수받은회차(폴더, 지적표읽기(폴더))) return 이름; } catch { /* 깨진 묶음은 쓴 곳으로 치지 않는다 */ }
  }
  return null;
}
/** 설계 관문: 걸리면 시험·묶음을 돌리기 전에 멈춘다. 첫 멈춤은 설계 검토 기록과 한계 잣대를, 둘째 멈춤부터는 유호님 말씀을 적은 이어감 기록을 받아 그 해시를 남기고 지나간다.
 *  돌려주는 것은 묶음.json에 그대로 펼쳐 넣을 칸이다(걸리지 않으면 빈 것). */
function 설계관문보기(폴더, 경로들, { 설계검토: 기록 = null, 한계잣대 = null, 이어감 = null } = {}) {
  const 뿌리 = path.dirname(폴더), 걸림 = 설계관문찾기(뿌리, 경로들.filter(p => !맞나(p, 기본뺌)));
  if (!걸림.length) return {};
  const 글 = 줄 => 줄.map(x => `${x.경로}(${x.회차들.slice(-설계관문.회차).join(' → ')}${x.연달아 > 설계관문.회차 ? ` · 연달아 ${x.연달아}회차` : ''})`).join(' · ');
  const 유호님 = 걸림.filter(x => x.단계 === '유호님'), 설계 = 걸림.filter(x => x.단계 === '설계'), 남길 = {};
  if (유호님.length) {
    // 잣대는 파일마다 짝지어 보인다 — 12-01 전에 열어 잣대가 없는 파일은 없다고 적는다
    const 잣대글 = 유호님.map(x => `${x.경로} → ${x.잣대 ?? '잣대 없음(12-01 전에 연 사슬 — 지금 고칠 것과 한계로 둘 것을 적어 보인다)'}`).join(' · ');
    if (!이어감) throw new Error(`설계 관문 둘째 멈춤 — 설계 검토 뒤에도 같은 파일이 ${설계관문.회차}회차 연달아 P0·P1을 냈다: ${글(유호님)}. 설계 검토 기록으로는 더 열지 않는다. 유호님께 한 번 여쭙는다: 파일마다의 한계 잣대(${잣대글})의 고칠것과 한계로둘것을 보이고, 닫으시면 처리 <이름> <번호>=한계:<이유> --승인 <한계 승인 기록>으로 닫고(닫힌 회차는 연달아에서 빠진다), 계속 고치라 하시면 그 말씀을 적은 기록(종류 ${이어감종류} · 말씀 · 날짜 · 경로)을 --이어감 <파일>로 준다(운영 원칙 「재검수와 배포 후보」)`);
    const 읽은 = 이어감읽기(이어감), 빠짐 = 유호님.filter(x => !읽은.경로.has(x.경로)).map(x => x.경로);
    if (빠짐.length) throw new Error(`이어감 기록의 경로에 걸린 파일이 없다: ${빠짐.join(' · ')} — ${읽은.파일}`);
    const 쓴곳 = 이어감쓴곳(뿌리, 읽은.sha256);
    if (쓴곳) throw new Error(`이 이어감 기록은 ${쓴곳}에서 이미 썼다 — 멈출 때마다 유호님께 다시 여쭙고 새 기록을 준다: ${읽은.파일}`);
    남길.이어감 = { 파일: 읽은.파일, sha256: 읽은.sha256, 걸린곳: 유호님.map(({ 경로, 회차들 }) => ({ 경로, 회차들 })) };
  }
  if (설계.length) {
    if (!기록) throw new Error(`설계 관문 — 같은 파일이 ${설계관문.창시간}시간 안에 ${설계관문.회차}회차 연달아 P0·P1을 냈다: ${글(설계)}. 땜질을 멈추고 설계부터 본다: 구조 대안을 적어 Fable 5.2 설계 검토(Agent model: fable — 설정이 claude-fable-5-2로 묶음 — 또는 세션 모델이 claude-fable-5-2인 세션에서 model을 비운 Agent, 운영 원칙 「검수 판정표」의 큰 기능 행 · 「재검수와 배포 후보」)를 받고 그 기록 파일을 --설계검토 <파일>로, 고칠 것과 한계로 둘 것을 적은 한계 잣대(JSON: 종류 ${한계잣대종류} · 고칠것 [글] · 한계로둘것 [글])를 --한계잣대 <파일>로 준다. 이 기록이 여는 것은 ${설계관문.회차}회차다 — 그 뒤에도 이어지면 유호님께 간다`);
    const f = path.resolve(기록);
    if (!fs.existsSync(f) || !fs.statSync(f).size) throw new Error(`--설계검토 기록이 없거나 비었다: ${f}`);
    if (!한계잣대) throw new Error(`설계 관문 — 설계 검토 기록과 함께 한계 잣대가 있어야 한다: JSON 기록(종류 ${한계잣대종류} · 고칠것 [글] · 한계로둘것 [글])을 --한계잣대 <파일>로 준다(잣대는 지적을 닫지 않는다 — 설계 검토 뒤에도 이어져 유호님께 여쭐 때 보인다)`);
    남길.한계잣대 = 한계잣대읽기(한계잣대);
    남길.설계검토 = { 파일: f, sha256: sha(fs.readFileSync(f)), 걸린곳: 설계.map(({ 경로, 회차들 }) => ({ 경로, 회차들 })) };
  }
  return 남길;
}

function 파일목록글(파일들, 어디) {
  return 파일들.map(f => `- ${상태말[f.상태] || f.상태} ${f.옛경로 ? `${f.옛경로} → ` : ''}${f.경로} (${수글(f)})${f.뺀까닭 ? ` — 뺌: ${f.뺀까닭}` : f.이진 ? ' — 이진 파일이라 내용 없음' : 어디.get(f.경로) ? ` → 묶음 ${[...어디.get(f.경로)].join('·')}` : ''}`);
}

export function 설정만들기(o) {
  const 저장소 = path.resolve(o.저장소 || root);
  if (!['화면', '백엔드'].includes(o.종류)) throw new Error('--종류 화면|백엔드가 필요하다');
  if (!o.바탕) throw new Error('--바탕 <커밋>이 필요하다');
  const 크기 = o.크기 ? Number(o.크기) : 기본크기;
  if (!(크기 >= 30_000)) throw new Error('--크기는 30000 이상 바이트');
  // 화면의 저장소 경로는 저장소 기준 상대 경로로(절대 경로를 주면 바꾸고, 저장소 밖이면 멈춘다)
  const 상대로 = 대상 => {
    if (대상.종류 !== '경로' || !path.isAbsolute(대상.값)) return 대상;
    const r = 슬래시(path.relative(저장소, 대상.값));
    if (r.startsWith('..') || path.isAbsolute(r)) throw new Error(`--화면 경로가 저장소 밖이다: ${대상.값}`);
    return { ...대상, 값: r };
  };
  const 화면 = 화면읽기(o.화면 || []).map(h => ({ ...h, 전: 상대로(h.전), 후: 상대로(h.후) }));
  // --주소뿌리 <주소>=<저장소 경로>: 준비 때 미리 본다(캡처 도중 route 처리기 안에서 터지지 않게)
  for (const s of o.주소뿌리 || []) {
    const i = s.indexOf('=');
    let 주소 = null;
    try { 주소 = i > 0 ? new URL(s.slice(0, i)) : null; } catch { /* 아래에서 멈춤 */ }
    if (!주소 || !/^https?:$/.test(주소.protocol) || !s.slice(i + 1).trim()) throw new Error(`--주소뿌리는 <주소>=<저장소 경로> 꼴이다(예: http://127.0.0.1:8080/=docs/x/public/): ${s}`);
  }
  return { 종류: o.종류, 저장소, 바탕: 커밋풀기(o.바탕, 저장소), 끝: o.끝 ? 커밋풀기(o.끝, 저장소) : '작업본', 경로: [...(o.경로 || []), ...(o.경로목록 || [])],
    배경파일: o.배경 ? path.resolve(o.배경) : null, 곁: o.곁 || [], 시험: o.시험 || [], 시험결과: o.시험결과 || null, 화면,
    장면: o.장면 ? path.resolve(o.장면) : null, 주소뿌리: o.주소뿌리 || [], 시각: o.시각 || null, 캡처: o.캡처 ? path.resolve(o.캡처) : null,
    뺌: o.뺌 || [], 넣음: o.넣음 || [], 크기, 작성자: o.작성자 || 'Claude', GPT구독: o.GPT구독 || '유지', 정책판: o.정책판 ? Number(o.정책판) : 정책판,
    예외: o.예외 || null, 대상: o.대상 || null, 사유: o.사유 || null, 배포후보: o.배포후보 ? path.resolve(o.배포후보) : null,
    ...(o.생성물 ? { 생성물: path.resolve(o.생성물) } : {}),
    ...(o.페이블생략 != null ? { 페이블생략: o.페이블생략 } : {}),
    ...(o.등급 != null && o.등급 !== '' ? { 등급: String(o.등급).trim() } : {}),
    ...(o.한계잣대글 && String(o.한계잣대글).trim() ? { 한계잣대글: String(o.한계잣대글).trim() } : {}),
    ...(o.핵심까닭 && String(o.핵심까닭).trim() ? { 핵심까닭: String(o.핵심까닭).trim() } : {}),
    ...(o.아스트라 ? { 아스트라: true } : {}) };
}

// 12-16 유호님 「횟수도 줄이자」: 인증 · 결제 · 보안 같은 핵심 경로에 하나도 닿지 않은 백엔드를 --등급 핵심으로 올리면 카본(과 아스트라)이 필수로 붙는다.
// 12-12~16 핵심 백엔드 349건 가운데 317건이 핵심 경로 0이었고 카본 호출의 절반이 여기서 나왔다. 실제 영향이 핵심이면 --핵심까닭으로 갈래를 적고,
// 아니면 일상으로 준비한다(일상도 다른 회사 모델의 교차 검수를 그대로 받는다). 핵심 경로가 섞이면 정책만들기가 알아서 핵심으로 올리니 여기서는 묻지 않는다.
export const 핵심까닭갈래 = Object.freeze(['인증', '권한', '결제', '개인정보', '암호화', '업로드', '웹훅', '외부발송', '배포관문', '동기화', '운영DB', 'Atlas', '대규모개편', '사전설계']);
export function 핵심까닭확인(설정, 경로들) {
  if (설정.종류 !== '백엔드' || 설정.등급 !== '핵심' || 설정.예외 || 설정.배포후보) return null;
  if ((경로들 || []).some(핵심승격경로인가)) return null;
  const 까닭 = String(설정.핵심까닭 || '').trim();
  const m = 까닭.match(/^([^:：]+)[:：]\s*(.+)$/);
  if (m && 핵심까닭갈래.includes(m[1].trim()) && m[2].trim().length >= 4) return 까닭;
  throw new Error(`핵심 경로(인증 · 결제 · 보안 · 마이그레이션 · 관문)에 닿은 파일이 없는데 --등급 핵심으로 준비했다. `
    + `실제 영향이 핵심이면 --핵심까닭 "<갈래>: <무엇이 그런지 한 줄>"을 붙이고(갈래: ${핵심까닭갈래.join(', ')}), `
    + `아니면 --등급 일상으로 준비한다 — 일상도 다른 회사 모델의 교차 검수를 받고, 카본 몫을 아낀다(12-16).`);
}

export async function 준비하기(o, { 알리기 = () => {} } = {}) {
  const 설정 = 설정만들기(o);
  const 폴더 = 폴더찾기(o.이름, o.폴더);
  if (fs.existsSync(path.join(폴더, '묶음.json'))) throw new Error(`이미 있는 묶음: ${폴더} — 다른 이름을 쓴다`);
  const 바뀐목록 = 바뀐파일들({ 바탕: 설정.바탕.커밋, 끝: 설정.끝 === '작업본' ? '작업본' : 설정.끝.커밋, 경로: 설정.경로, cwd: 설정.저장소 });
  핵심까닭확인(설정, 바뀐목록.flatMap(f => [f.경로, f.옛경로].filter(Boolean)));
  const 관문칸 = 설계관문보기(폴더, 바뀐목록.map(f => f.경로), o);
  fs.mkdirSync(폴더, { recursive: true });
  const 자료 = await 자료모으기(설정, 폴더, { 알리기 });
  if (!자료.파일들.length && !자료.화면 && !자료.가져온캡처 && !자료.배포후보) throw new Error('바뀐 파일이 없다 — --바탕·--끝·경로를 확인한다');
  const 정책 = 정책만들기(설정, 자료.파일들, { 판: 설정.정책판, 원천판: 자료.스냅샷 });
  const 항목들 = 항목만들기(자료, 설정, 폴더, 자료.후보앞판.판);
  const 배경 = 자료.배경 || `(배경 글이 없어 커밋 메시지로 대신한다 — 무엇을 왜 바꿨는지·글자가 동작에 엮인 곳은 아래 커밋과 diff로 판단한다.)`;
  // 머리: 이 스냅샷이 선 커밋 — 증명과 검수자가 읽는 묶음 글 머리말에 함께 묶는다(합침 고리가 둘의 바탕을 여기서 잡는다)
  const 머리커밋 = 설정.끝 === '작업본' ? 커밋풀기('HEAD', 설정.저장소) : null, 스냅샷머리 = 머리커밋 ? 머리커밋.커밋 : 설정.끝.커밋;
  const 규칙 = 규칙글(설정.종류, 설정.작성자, { 등급: 정책.등급 || null, 판: 정책.판 }) + `\n\n검수 정책: ${JSON.stringify(정책)}\n소스 스냅샷: ${정규해시(자료.스냅샷)}\n머리 커밋: ${스냅샷머리}`;
  const 임시목록 = 파일목록글(자료.파일들, new Map(자료.파일들.map(f => [f.경로, new Set(['A', 'B'])])));
  const 머리 = 바이트(묶음글({ 규칙, 배경, 한계잣대글: 설정.한계잣대글 || null, 커밋: 자료.커밋, 파일목록: 임시목록, 이름: 'A', 차례: 1, 전체: 9, 항목들: [] }).글);
  const 한도 = 설정.크기 - 머리 - 300;
  if (한도 < 20_000) throw new Error(`머리말(규칙·배경·커밋·파일 목록)이 ${Math.round(머리 / 1024)}KB라 자료 칸이 모자란다 — 배경을 줄이거나 --경로로 나눈다`);
  const 묶음들 = 묶기(항목들, { 한도 });
  const 어디 = new Map();
  묶음들.forEach((b, k) => { for (const x of b.항목) if (x.파일) (어디.get(x.파일) || 어디.set(x.파일, new Set()).get(x.파일)).add(묶음이름(k)); });
  const 파일목록 = 파일목록글(자료.파일들, 어디);
  const 목록 = { 도구: 'tools/검수묶음.mjs', 판: 2, 정책, 이름: path.basename(폴더), 종류: 설정.종류, 만든때: new Date().toISOString(), 저장소: 설정.저장소,
    바탕: 설정.바탕, 끝: 설정.끝, 머리커밋, 설정: { ...설정, 파일경로들: undefined },
    배경: 자료.배경 ? { 파일: 설정.배경파일, sha256: sha(자료.배경) } : null,
    ...(설정.한계잣대글 ? { 한계잣대글: 설정.한계잣대글 } : {}),
    파일: 자료.파일들.map(({ diff, ...f }) => ({ ...f, 꼴: diff?.꼴 || null })), 시험: 자료.시험 || null,
    화면: 자료.화면 ? { ...자료.화면, 화면들: 자료.화면.화면들 } : null, 가져온캡처: 자료.가져온캡처 || null, 최대바이트: 설정.크기, 묶음: [], ...관문칸 };
  묶음들.forEach((b, k) => {
    const 이름 = 묶음이름(k);
    const { 글, 표식 } = 묶음글({ 규칙, 배경, 한계잣대글: 설정.한계잣대글 || null, 커밋: 자료.커밋, 파일목록, 이름, 차례: k + 1, 전체: 묶음들.length, 항목들: b.항목 });
    const 버퍼 = Buffer.from(글, 'utf8');
    글쓰기(path.join(폴더, `묶음-${이름}.txt`), 버퍼);
    목록.묶음.push({ 이름, 파일: `묶음-${이름}.txt`, 바이트: 버퍼.length, sha256: sha(버퍼), 표식, 항목: b.항목.map(x => x.id), 파일들: [...new Set(b.항목.map(x => x.파일).filter(Boolean))], 갈래: b.갈래 });
  });
  목록.증명 = 입력증명({ 정책, 파일: 자료.스냅샷, 배포후보: 자료.배포후보, 항목: 목록.묶음.map(b => b.sha256), 자료해시: sha(자료.전체diff), 후보앞판: 자료.후보앞판.증명, 머리: 스냅샷머리,
    생성물: 자료.생성물 ? 생성물증명(자료.생성물) : null });
  글쓰기(path.join(폴더, 'diff.patch'), 자료.전체diff);
  내용넣기(폴더, 자료.내용);
  writeJson(path.join(폴더, '묶음.json'), 목록);
  if (!fs.existsSync(path.join(폴더, '지적표.json'))) writeJson(path.join(폴더, '지적표.json'), { 이름: 목록.이름, 지적: [] });
  const 지금 = { 파일: 목록.파일, 끝: 설정.끝, ...(머리커밋 ? { 작업본머리: 머리커밋 } : {}), 준비뒤커밋: { 수: 0, 커밋들: [] },
    시험: 자료.시험 || null, 화면: 자료.화면 || null, 가져온캡처: 자료.가져온캡처 || null, 배경: 자료.배경 || null, 때: 목록.만든때, 증명: 최종입력증명(목록, 자료, 폴더, 스냅샷머리) };
  writeJson(path.join(폴더, '페이블자료.json'), 지금);
  페이블쓰기(폴더, 목록, 지금);
  return { 폴더, 목록 };
}

// ── 아르곤 ─────────────────────────────────────────────────────────
export const 답꼴 = { type: 'object', additionalProperties: false, required: ['findings', 'seen', 'coverage', 'endMarker'], properties: {
  findings: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['grade', 'location', 'quote', 'problem', 'fix'], properties: {
    grade: { type: 'string', enum: ['P0', 'P1', 'P2', 'P3'] }, location: { type: 'string' }, quote: { type: 'string' }, problem: { type: 'string' }, fix: { type: 'string' } } } },
  seen: { type: 'array', items: { type: 'string' } },
  coverage: { type: 'object', additionalProperties: false, required: ['reviewed', 'limitations', 'complete', 'missing'], properties: { reviewed: { type: 'string' }, limitations: { type: 'string' }, complete: { type: 'boolean' }, missing: { type: 'array', items: { type: 'string' } } } },
  endMarker: { type: 'string' } } };

// 다시 검수 묶음의 답: 다시 볼 지적([Q…])마다 풀었는지(targets)를 더한다
export const 다시답꼴 = { ...답꼴, required: [...답꼴.required, 'targets'], properties: { ...답꼴.properties,
  targets: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'resolved', 'note'], properties: { id: { type: 'string' }, resolved: { type: 'boolean' }, note: { type: 'string' } } } } } };

/** 답이 묶음을 끝까지 읽었는지: 끝 표식이 같고 항목 번호(뒤의 해시까지)를 다 적었으면 읽음. 표식이 다르거나 truncated면 잘림. */
export function 답대조(묶음, 답) {
  const 정규 = s => String(s).toLowerCase().replace(/[^0-9a-z]/g, '');
  const 본 = new Set((답?.seen || []).map(정규));
  const 잘림 = (답?.seen || []).some(s => /truncated/i.test(s)) || /truncated/i.test(답?.endMarker || '');
  const 표식맞음 = String(답?.endMarker || '').trim() === 묶음.표식;
  const 빠진항목 = 묶음.항목.filter(id => !본.has(정규(id)));
  const 검증오류 = 응답검사(답, 묶음);
  return { 상태: !표식맞음 || 잘림 ? '잘림' : 검증오류.length ? '덜 읽음' : '읽음', 표식맞음, 빠진항목, 검증오류 };
}

/** 아르곤 주간·5시간 몫(agy /usage — 토큰 0). 못 읽으면 null. */
export function 몫읽기() {
  const bin = process.env.SYNK_AGY_BIN || 'agy';
  const js = /\.[cm]?js$/i.test(bin);
  const r = spawnSync(js ? process.execPath : bin, [...(js ? [bin] : []), '-p', '/usage', '--output-format', 'json'], { encoding: 'utf8', timeout: 90_000, windowsHide: true });
  if (r.status !== 0 || !r.stdout) return null;
  try {
    const j = JSON.parse(r.stdout.slice(r.stdout.indexOf('{')));
    const g = (j.command?.data?.groups || []).find(x => /Gemini/i.test(x.name));
    const b = id => g?.buckets?.find(x => x.id === id);
    return { 때: new Date().toISOString(), 주간: b('gemini-weekly')?.remaining_fraction ?? null, 다섯시간: b('gemini-5h')?.remaining_fraction ?? null, 주간초기화: b('gemini-weekly')?.reset_time ?? null };
  } catch { return null; }
}
const 퍼 = v => (v == null ? '?' : `${(v * 100).toFixed(1)}%`);
const 몫글 = m => (m?.앞 || m?.뒤 ? ` · 주간 몫 ${퍼(m.앞?.주간)} → ${퍼(m.뒤?.주간)}` : '');

/** 등록된 모든 agy 계정의 실시간 잔여 몫을 읽어 전 계정 한도 소진 여부를 구조적으로 점검한다. */
export async function 아르곤전체몫읽기({ agy = require('./lib/agy계정.js') } = {}) {
  const 확인때 = new Date().toISOString();
  // 특정 계정 하나만 강제 지정(SYNK_AGY_ACCOUNT)한 실행은 전 계정 소진 판단을 내리지 않는다.
  if (String(process.env.SYNK_AGY_ACCOUNT || '').trim()) {
    return { 등록수: 0, 계정들: [], 확인때, 단일지정: true };
  }
  const 등록목록 = agy.계정들();
  // SYNK_AGY_SINGLE_ACCOUNT=1이면 등록 계정이 1개이고 단일계정() 식별자와 정확히 일치할 때만 등록목록을 직접 조회해 전 계정 소진을 판단한다(GE4).
  if (process.env.SYNK_AGY_SINGLE_ACCOUNT === '1') {
    if (등록목록.length > 1) return { 등록수: 0, 계정들: [], 확인때, 단일모드: true };
    const 단일 = typeof agy.단일계정 === 'function' ? agy.단일계정() : null;
    const 일치 = 등록목록.length === 1 && 단일
      && String(단일.이름 || '').trim().toLowerCase() === String(등록목록[0]?.이름 || '').trim().toLowerCase()
      && (단일.집 ?? null) === (등록목록[0]?.집 ?? null);
    if (!일치) return { 등록수: 0, 계정들: [], 확인때, 단일모드: true };
  }
  const 목록 = 등록목록;
  const 계정들 = [];
  for (const acc of 목록) {
    try {
      const q = await agy.몫읽기(acc);
      const 정상 = Boolean(q && (Number.isFinite(q.주간) || Number.isFinite(q.다섯시간)));
      계정들.push({ 이름: acc.이름, 응답: 정상, 주간: q?.주간 ?? null, 다섯시간: q?.다섯시간 ?? null });
    } catch {
      계정들.push({ 이름: acc.이름, 응답: false, 주간: null, 다섯시간: null });
    }
  }
  return { 등록수: 목록.length, 계정들, 확인때 };
}
export function 아르곤전원한도인가(점검) {
  if (!점검 || !Number.isInteger(점검.등록수) || 점검.등록수 < 1) return false;
  if (typeof 점검.확인때 !== 'string' || !Number.isFinite(Date.parse(점검.확인때))) return false;
  if (!Array.isArray(점검.계정들) || 점검.계정들.length !== 점검.등록수) return false;
  const 본이름 = new Set();
  for (const a of 점검.계정들) {
    if (!a || typeof a.이름 !== 'string' || !a.이름.trim()) return false;
    const 키 = a.이름.trim().toLowerCase();
    if (본이름.has(키)) return false;
    본이름.add(키);
    if (a.응답 !== true || !(a.주간 === 0 || a.다섯시간 === 0)) return false;
  }
  return true;
}

// ── GPT ────────────────────────────────────────────────────────────
// Claude 백엔드의 검수는 GPT 하나다(로그인으로 막히면 아르곤 → Fable, 한도면 생략 — 운영 원칙 「한도」). 계정은 Pro 계정(본 계정 + 굽기 장부 ~/.codex-bake)
// 가운데 주간 몫이 가장 넉넉한 것이고, 주간이나 5시간 몫이 100%에 닿은 계정만 뺀다. 쓸 계정이 없으면 먼저 API 크레딧 길(GPT_API부르기, 12-02)로 받아 보고,
// 그 길도 답을 못 받으면 GPT 검수는 생략(한도 없음)으로 적힌다.
// 묶음은 표준입력으로만 준다 — Windows 읽기 전용 실행은 파일 읽기도 거절해서(현장 노트 AI_CLI) -C는 빈 폴더다. 그래서 GPT도 카본과 같은 바이트만 본다.
const require코덱스 = () => require('./codex계정.js');
// GPT 검수의 모델·추론은 tools/lib/GPT검수모델.js 한 곳에서 정한다(GPT 앱 설정과 떼어 두어 앱 기본값이 바뀌어도 검수는 그대로다). --수준은 추론만 바꾼다.
// 유호님이 어느 회차의 모델을 따로 정했을 때는 환경변수 SYNK_GPT_REVIEW_MODEL=gpt-…로 부른다. 이 값은 한 회차 뒤에 저절로 풀리지 않는다 —
// 도구는 환경을 바꾸거나 지우지 않으니 셸에 남아 있는 동안 이름이 다른 검수까지 GPT 검수마다 그 모델로 부른다. 한 회차만이면 그 명령에만 붙이거나
// 끝난 뒤 직접 지운다(PowerShell: Remove-Item Env:SYNK_GPT_REVIEW_MODEL). 켜져 있는지는 계정·보내기·완료 안내와 결과의 「모델설정」에 보인다.
// 모델·추론은 GPT검수설정 한 곳에서 정해 codex exec의 -m·-c와 성공·실패 결과의 「모델」·「수준」 칸이 같은 값을 쓰고,
// 모델 이름 꼴이 아니면 계정도 읽지 않고 어느 모델도 부르지 않은 채 멈춘다(결과 파일을 쓰지 않는다).
export const { GPT검수, GPT아스트라검수, 아스트라지정인가, 아스트라계열인가, 아스트라모델인가, 아스트라봉인충족인가, 구아스트라봉인충족인가 } = require('./lib/GPT검수모델.js');
const { 추론수준순: 추론들 } = require('./lib/GPT검수모델.js');
const GPT모델환경 = 'SYNK_GPT_REVIEW_MODEL';
/** GPT 검수가 부를 모델·추론. --아스트라(또는 정책.아스트라)면 GPT아스트라검수(gpt-6.3-astra · xhigh, 봉인 표시 아스트라: true),
 *  아니면 일상 GPT검수(gpt-6.3-astra · high). 일상은 같은 아스트라 모델이라도 핵심 봉인이 아니므로 아스트라 표시를 붙이지 않는다(2026-12-12 전면 6.3 아스트라 전환).
 *  --아스트라와 SYNK_GPT_REVIEW_MODEL이 서로 다른 모델이면 조용히 덮어쓰지 않고 충돌 오류로 멈춘다.
 *  환경변수가 옛·비정본 아스트라 모델이면 일반 모델처럼 부르지 않고 멈춘다. */
export function GPT검수설정(thinking = null, { 아스트라 = false } = {}) {
  const 바꿈모델 = (process.env[GPT모델환경] || '').trim();
  if (바꿈모델 && !/^gpt-[a-z0-9][a-z0-9.-]{0,40}$/.test(바꿈모델)) throw new Error(`${GPT모델환경}이 모델 이름 꼴이 아니다: ${JSON.stringify(바꿈모델.slice(0, 60))} — 어느 모델도 부르지 않았다`);
  if (아스트라 && 바꿈모델 && 바꿈모델 !== GPT아스트라검수.모델) {
    throw new Error(`--아스트라(${GPT아스트라검수.모델})와 환경변수 ${GPT모델환경}=${바꿈모델}이 충돌한다 — 환경변수를 지우거나 --아스트라를 빼고 다시 실행한다`);
  }
  if (아스트라) return { 모델: GPT아스트라검수.모델, 추론: thinking || GPT아스트라검수.추론, 환경바꿈: false, 아스트라: true };
  if (아스트라계열인가(바꿈모델) && 바꿈모델.toLowerCase() !== GPT아스트라검수.모델.toLowerCase()) {
    throw new Error(`옛·비정본 아스트라 모델(${바꿈모델})은 검수에 쓸 수 없다 — 정본 아스트라 모델은 ${GPT아스트라검수.모델}이다 — 어느 모델도 부르지 않았다`);
  }
  const 모델 = 바꿈모델 || GPT검수.모델;
  const 추론 = thinking || GPT검수.추론;
  return { 모델, 추론, 환경바꿈: Boolean(바꿈모델) };
}
// 같은 묶음 · 같은 입력에서 기본 모델이 시간 초과로 끝난 횟수를 결과의 「기본시간초과」에 쌓는다. 이 횟수에 닿으면 같은 묶음을 또 보내지 말고
// 준비 --크기를 줄여 묶음을 나누라고 알린다. 한 번의 실행 안에서 곧바로 다시 부르지는 않는다 — 묶음마다 한 번 부르기는 그대로다.
// 환경변수로 모델을 정한 회차는 세지 않는다.
export const GPT시간초과횟수 = 2;
const GPT시간초과글 = /^codex exec 시간 초과/;
/** 계정·보내기·완료 안내의 모델 글 — 실제 사용할 모델·추론을 그대로 적는다. */
export const GPT설정글 = s => `${s.모델}-${s.추론} · ${s.환경바꿈 ? `환경변수 ${GPT모델환경} 적용(${s.모델 === GPT검수.모델 ? '기본 모델과 같음' : `기본 ${GPT검수.모델} 아님`} — 지울 때까지 GPT 검수마다)${s.아스트라 ? ' · 아스트라 Pro 구독 전용' : ''}` : s.아스트라 ? '아스트라 설계·핵심 검수(Pro 구독 전용)' : `기본 모델(${GPT모델환경} 없음)`}`;
const GPT제한분 = 45;   // 큰 묶음(150KB 안팎)의 max 회차 가운데 가장 긴 것이 26분이었다 — 그 여유
const 다씀 = v => Number.isFinite(v) && v >= 100;
// 정션(~/.codex-bake → D:)은 풀어서 넘긴다 — codex.exe가 정션을 거치다 PC가 멈춘 적이 있다(tools/codex계정.js 뿌리 주석).
const 굽기뿌리 = () => { const p = process.env.CODEX_BAKE_DIR || path.join(os.homedir(), '.codex-bake'); try { return fs.realpathSync.native(p); } catch { return p; } };
/** 초기화 시각 값을 ISO 글로 — 없거나 날짜로 바뀌지 않는 값(지나치게 큰 수 등)은 null이다. 계정 읽기 전체가 터지지 않게. */
const 시각글 = v => { if (v == null || v === '') return null; const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toISOString() : null; };
/** 계정 하나의 요금제·주간·5시간 사용(app-server, 토큰 0). 이름 null = 본 계정(~/.codex). 메일은 남기지 않는다.
 *  응답: account/read에 오류 없는 답을 받았는가 — 받지 못한 계정이 있으면 고를 계정이 없어도 한도나 로그인으로 치지 않는다. */
export async function GPT계정읽기(이름 = null) {
  const { 묻기 } = require코덱스();
  const { codexWindows } = require('../desktop/src/ai-subscriptions.cjs');
  const [a, r] = await 묻기(이름, [{ method: 'account/read', params: {} }, { method: 'account/rateLimits/read', params: {} }]);
  const { weekly, session } = codexWindows(r?.rateLimits || Object.values(r?.rateLimitsByLimitId || {})[0] || {});
  return { 이름, home: 이름 ? path.join(굽기뿌리(), 이름) : null, 응답: Boolean(a) && !a.error, 요금제: a?.account?.planType || null, 계정: a?.account?.email ? sha(a.account.email).slice(0, 8) : null,
    주간사용: Number.isFinite(weekly?.usedPercent) ? weekly.usedPercent : null, 주간초기화: 시각글(weekly?.resetsAt),
    다섯시간사용: Number.isFinite(session?.usedPercent) ? session.usedPercent : null };
}
/** 후보 계정 모두(본 계정과 굽기 장부의 로그인필요 아닌 계정)를 한 번에 읽은 사진. */
export async function GPT계정들읽기() {
  let 장부 = [];
  try { 장부 = JSON.parse(fs.readFileSync(path.join(굽기뿌리(), '계정.json'), 'utf8')).계정 || []; } catch { /* 장부 없음 */ }
  const 목록 = [];
  for (const 이름 of [null, ...장부.filter(a => !a.로그인필요).map(a => a.이름)]) 목록.push(await GPT계정읽기(이름));
  return 목록;
}
/** GPT 검수에 쓰는 Pro 구독 요금제. prolite(Pro Lite)도 같은 Pro 구독이라 아스트라 xhigh가 돈다(12-18 본 계정으로 실측, GPT워커.js 허용Pro요금제와 같은 뜻).
 *  plus · free · 미확인 · 빈 값은 넣지 않는다 — API 크레딧이나 다른 모델로 바꾸는 길이 아니다. */
const 검수Pro요금제 = new Set(['pro', 'prolite']);
const Pro계열인가 = 요금제 => typeof 요금제 === 'string' && 검수Pro요금제.has(요금제.toLowerCase());
/** Pro 계열(pro · prolite)이고 주간 · 5시간 몫이 모두 100%에 닿지 않은 계정 가운데 주간을 가장 덜 쓴 것(90% 같은 문턱은 없다). 없으면 null(한도로 적히고 GPT 검수는 생략된다). */
export function GPT계정가리기(목록) {
  return 목록.filter(a => Pro계열인가(a.요금제) && a.주간사용 != null && !다씀(a.주간사용) && !다씀(a.다섯시간사용))
    .sort((x, y) => x.주간사용 - y.주간사용 || (x.다섯시간사용 ?? 0) - (y.다섯시간사용 ?? 0))[0] || null;
}
const 계정말 = 계정 => (계정?.이름 ? `굽기 장부 ${계정.이름}` : '본 계정(~/.codex)');
/** 고를 계정이 없을 때의 까닭 글. 한도로 치는 것은 모든 계정이 답했고, Pro 계정이 있고, 그 모두가 주간이나 5시간 100%로 읽혔을 때뿐이다.
 *  답하지 않은 계정이 있으면 그 계정의 요금제와 몫을 모르니 한도도 로그인도 아닌 일반 실패다(설계 검토 장면 2).
 *  Pro 로그인이 하나도 없으면 로그인 막힘(전처럼 대신 차례), 몫을 못 읽은 Pro 계정이 있으면 일반 실패다(생략하지 않는다). */
export function GPT계정없음글(목록) {
  const 무응답 = (목록 || []).filter(a => a.응답 === false);
  if (무응답.length) return `GPT 계정 읽기 실패 — 답하지 않은 계정이 있어 한도나 로그인으로 치지 않는다(${무응답.map(계정말).join(', ')})`;
  const 프로 = (목록 || []).filter(a => Pro계열인가(a.요금제));
  if (!프로.length) return 'GPT login 필요 — Pro 계정이 로그인돼 있지 않다(not logged in)';
  if (프로.every(a => 다씀(a.주간사용) || 다씀(a.다섯시간사용))) return GPT한도생략문장;
  return `GPT 몫 읽기 실패 — 몫을 읽지 못한 계정이 있어 한도로 치지 않는다(${프로.filter(a => a.주간사용 == null).map(계정말).join(', ')})`;
}
const 남음비 = v => (Number.isFinite(v) ? Math.max(0, 1 - v / 100) : null);
const 못읽음 = a => a.응답 === false || (Pro계열인가(a.요금제) && a.주간사용 == null);
const GPT부르는중한도 = /^GPT 한도\(quota\) — /;
/** 묶음 하나의 GPT 계정 일을 모두 맡는다.
 *  부를 때마다 모든 계정을 한 번에 읽은 사진 한 장으로 고르고, 앞 몫과 「고를 계정 없음」의 까닭도 그 사진으로 낸다. 사진에서 못 읽은 계정은 한 번 더 읽는다.
 *  부르는 중 한도 오류가 나면 그 계정은 빼고, 다시 찍은 사진에서 몫이 남은 다른 Pro 계정으로 다시 부른다.
 *  남은 계정이 없으면, 한도였던 계정 가운데 다시 찍은 사진에 몫이 남아 보이는 계정을 다시 불러 본다. 덜 다시 부른 계정부터 돌아가며 부른다.
 *  그사이 창이 풀렸는지는 사진 값으로 가르지 않는다 — 새 창도 앞과 같은 값으로 읽힐 수 있다.
 *  끝없이 돌지 않게 한 호출에서 부르는 횟수는 「첫 사진의 계정 수 × 4 + 4」까지이고, 넘으면 한도로 치지 않는 실패다(생략하지 않는다).
 *  한도가 아닌 오류(시간 초과 · 로그인 · 종료 코드)는 다시 부르지 않는다. 묶음 사이에 남는 상태는 없다.
 *  돌려주는 기록과 던지는 오류에 몫을 붙인다(앞: 사진의 그 계정 값, 뒤: 마지막으로 부른 계정만 따로 읽은 값) — 공용 보내기는 이 값을 그대로 쓴다.
 *  고를 계정이 없을 때 생략 증거(GPT한도생략문장)를 던지는 것은 마지막 사진 자체가 모든 Pro 계정을 다 찬 것으로 보일 때뿐이다.
 *  API 크레딧 길(2026-12-02 유호님 「GPT 구독제 한도 없으면 이렇게 적용해줘」): API길(그 실행의 상태 { 실패, 까닭 })을 받았을 때만, 생략 증거를 던질
 *  바로 그 조건에서 같은 묶음을 API부르기(GPT_API부르기 — 허용 목록 조직의 무료 월 크레딧)로 한 번 보낸다. 계정 고르기(계정말 · GPT몫읽기)를 거치지 않는다.
 *  성공 기록의 몫은 { 앞: null, 뒤: null }이다(주간 0으로 읽혀 막힘 증거가 되지 않게). 답을 못 받으면 API길.실패를 켜 그 실행의 남은 묶음은 이 길을 다시
 *  타지 않고, 요청을 보냈으면 계정을 다시 읽는다 — 몫이 돌아온 계정이 있으면 그 계정으로, 없으면 지금과 같은 생략 증거에 까닭을 덧붙여 던진다.
 *  끝 글은 마지막으로 읽은 사진을 따른다 — 다시 읽은 사진도 모두 100%일 때만 생략 증거이고, 읽기 실패 · 로그인처럼 한도가 아닌 까닭으로 읽히면 그 까닭이
 *  끝 글이다(앞 사진의 한도로 생략 증거를 만들지 않는다 — 12-02 GPT 검수 G1). 끝 기록의 모델은 API든 구독이든 가장 나중에 시작한 호출의 것이다(G2). */
export async function GPT골라부르기(인자, { 읽기 = GPT계정들읽기, 하나읽기 = GPT계정읽기, 부르기 = GPT부르기, 몫읽기 = GPT몫읽기, 알리기 = () => {}, API길 = null, API부르기 = GPT_API부르기 } = {}) {
  const 뺀 = new Set(), 다시 = new Map();   // 이 호출에서 부르는 중 한도였던 계정(계정말), 그 뒤 다시 부른 횟수
  let 앞계정 = null, 마지막 = null, 부른수 = 0, 최대 = null, API이번 = null;   // API이번: 이 호출에서 API 길이 답을 못 받았다 — { 까닭, 시작, selectedModel }
  let 끝모델 = null;   // API든 구독이든 가장 나중에 시작한 호출의 모델 글
  for (;;) {
    const 때 = new Date().toISOString(), 사진 = [];
    for (const a of await 읽기()) 사진.push(못읽음(a) ? await 하나읽기(a.이름).catch(() => a) : a);
    최대 ??= 사진.length * 4 + 4;
    let 계정 = GPT계정가리기(사진.filter(a => !뺀.has(계정말(a))));
    if (!계정) {
      const 후보 = 사진.filter(a => 뺀.has(계정말(a)) && GPT계정가리기([a]));
      const 적게 = Math.min(...후보.map(a => 다시.get(계정말(a)) || 0));
      계정 = GPT계정가리기(후보.filter(a => (다시.get(계정말(a)) || 0) === 적게));
      if (계정) 다시.set(계정말(계정), (다시.get(계정말(계정)) || 0) + 1);
    }
    if (!계정 || 부른수 >= 최대) {
      const 사진글 = 계정 ? null : GPT계정없음글(사진);
      const 실행설정 = 인자?.설정 || GPT검수설정(인자?.thinking || null);
      const 부를모델 = 인자?.model || 실행설정.모델;
      const 아스트라호출 = 아스트라모델인가(부를모델) || 아스트라계열인가(부를모델);   // 옛 아스트라도 무료 API 크레딧 길로 넘기지 않는다
      // 핵심 봉인(설정.아스트라)이나 옛·비정본 아스트라만 한도 생략 없이 실패로 끝낸다. 일상 정본(gpt-6.3-astra · high)은 API 크레딧 길만 막고
      // 한도 생략 증거(GPT한도생략문장)를 그대로 던져 판정표의 대체 규칙(카본 · Opus)으로 넘어가게 한다(2026-12-12 전면 6.3 아스트라 전환).
      const 봉인호출 = 아스트라호출 && (실행설정?.아스트라 === true || !아스트라모델인가(부를모델));
      if (!계정 && 사진글 === GPT한도생략문장 && 아스트라호출) {
        알리기(봉인호출 ? 'GPT 아스트라: Pro 구독 전용 모델이라 무료 API 크레딧 길을 쓰지 않는다' : 'GPT: 정본 모델은 Pro 구독 전용이라 무료 API 크레딧 길을 쓰지 않는다 — 한도 생략 증거로 남겨 판정표의 대체 규칙을 따른다');
      }
      if (!계정 && 사진글 === GPT한도생략문장 && !아스트라호출 && API길 && !API길.실패 && !API이번) {
        알리기('GPT: 몫이 남은 Pro 계정이 없다 — 같은 묶음을 API 크레딧 길(허용 목록 조직의 무료 월 크레딧)로 보낸다');
        try {
          const 기록 = await API부르기({ ...인자, 알리기 });
          return { ...기록, 몫: { 앞: null, 뒤: null } };
        } catch (e) {
          const 까닭 = 오픈AI가리기(e instanceof Error ? e.message : String(e)).slice(0, 400);
          API길.실패 = true; API길.까닭 = 까닭;
          API이번 = { 까닭, 시작: Boolean(e?.invocationStarted), selectedModel: typeof e?.selectedModel === 'string' ? e.selectedModel : null };
          if (API이번.시작 && API이번.selectedModel) 끝모델 = API이번.selectedModel;
          알리기(`GPT API 크레딧 길: 답을 받지 못했다 — ${까닭} · 이 실행의 남은 묶음은 이 길을 다시 타지 않는다${e?.보내기전 ? '' : ' · 계정을 다시 읽는다'}`);
          if (!e?.보내기전) continue;   // 요청을 보내고 기다렸다 — 그사이 몫이 돌아온 계정이 있는지 다시 읽는다
        }
      }
      const 글 = 계정
        ? `GPT 계정 바꾸기 횟수 초과 — 같은 묶음에서 ${부른수}번 불렀다. 부르는 중 한도였던 계정이 사진에는 몫이 남아 보여 다시 불렀지만 모두 한도였다. 한도로 치지 않고 실패로 둔다 — 다시 보내면 새 사진으로 고른다`
        : 사진글 === GPT한도생략문장
          ? (봉인호출
            ? 'GPT 아스트라 Pro 한도(quota) — 몫이 남은 Pro 계정이 없다(아스트라 모델은 Pro 구독 전용이라 무료 API 크레딧을 쓰지 않으며 한도 생략으로 통과하지 않는다 — Pro 한도 초기화 후 다시 실행하거나 일상 검수는 --아스트라 없이 보낸다)'
            : 아스트라호출
              ? `${GPT한도생략문장} · 정본 모델(${부를모델})은 Pro 구독 전용이라 무료 API 크레딧 길을 타지 않았다`
            : API이번
              ? `${GPT한도생략문장} · API 크레딧 길도 답을 받지 못했다(${API이번.까닭})`
              : API길?.실패
                ? `${GPT한도생략문장} · API 크레딧 길은 이 실행에서 앞서 답을 받지 못해 다시 타지 않았다(${API길.까닭})`
                : 사진글)
          // 마지막 사진이 한도가 아닌 까닭(읽기 실패 · 로그인)이면 그 까닭이 끝 글이다 — 생략 증거가 되지 않는다
          : (API이번 ? `${사진글} · 앞서 읽은 사진은 모든 Pro 계정이 100%여서 API 크레딧 길로 보냈지만 답을 받지 못했다(${API이번.까닭})` : 사진글);
      const e = new Error(`${글}${뺀.size ? ` · 이번 호출에서 한도로 뺀 계정: ${[...뺀].join(', ')}` : ''}`);
      // 한도로 뺀 계정이 있으면 그 호출은 시작됐다 — 마지막으로 부른 모델 글을 남긴다. 몫은 없다(사전 몫 0 증거로 바뀌지 않게).
      Object.assign(e, { invocationStarted: Boolean(마지막?.invocationStarted || API이번?.시작), 몫: { 앞: null, 뒤: null } });
      if (끝모델) e.selectedModel = 끝모델;
      else if (마지막?.selectedModel) e.selectedModel = 마지막.selectedModel;
      throw e;
    }
    // 다시 부른다는 알림은 횟수 상한을 지나 실제로 부를 때만 찍는다
    if (뺀.has(계정말(계정))) 알리기(`GPT ${계정말(계정)}: 앞서 부르는 중 한도였는데 다시 읽은 사진에는 몫이 남아 보인다 — 다시 불러 본다`);
    else if (앞계정 && 계정말(앞계정) !== 계정말(계정)) 알리기(`GPT 계정 바꿈: ${계정말(앞계정)} → ${계정말(계정)} — 앞 계정이 부르는 중 한도에 닿았다`);
    const 앞몫 = { 때, 주간: 남음비(계정.주간사용), 다섯시간: 남음비(계정.다섯시간사용), 주간초기화: 계정.주간초기화 ?? null };
    try {
      부른수++;
      const 기록 = await 부르기({ ...인자, 계정 });
      return { ...기록, 몫: { 앞: 앞몫, 뒤: await 몫읽기(계정) } };
    } catch (e) {
      if (e instanceof Error && GPT부르는중한도.test(e.message)) {
        뺀.add(계정말(계정)); 앞계정 = 계정; 마지막 = e;
        if (typeof e.selectedModel === 'string') 끝모델 = e.selectedModel;
        알리기(`GPT ${계정말(계정)}: 부르는 중 한도 — ${e.message.slice(0, 200)} · 이 묶음은 몫이 남은 다른 Pro 계정으로 다시 부른다`);
        continue;
      }
      if (e instanceof Error) e.몫 = { 앞: 앞몫, 뒤: e.invocationStarted ? await 몫읽기(계정) : 앞몫 };
      throw e;
    }
  }
}
function codex명령(args) {
  const 시험 = process.env.CODEX_BIN;
  const { candidatePaths, commandFor } = require('../desktop/src/ai-subscriptions.cjs');
  if (시험) return /\.[cm]?js$/i.test(시험) ? { command: process.execPath, argv: [시험, ...args], verbatim: false } : commandFor(시험, args, { platform: process.platform, env: process.env });
  const 파일 = candidatePaths('codex', { platform: process.platform, env: process.env, home: os.homedir() }).find(p => fs.existsSync(p));
  if (!파일) throw new Error('codex를 찾지 못했다 — Codex CLI 설치를 확인한다');
  return commandFor(파일, args, { platform: process.platform, env: process.env });
}
/** codex exec 한 번(home null = 본 계정). 표준출력(--json 사건)·표준오류는 끝부분만 모으고, 시간 제한이면 나무째 끈다. */
function codex실행(args, 입력, timeoutMs, home = null) {
  return new Promise(resolve => {
    const { command, argv, verbatim } = codex명령(args);
    const env = { ...process.env };
    // 구독(ChatGPT 로그인) 폴더는 forced_login_method = "chatgpt"다 — API 키 변수가 섞이면 로그인이 풀리거나 API 크레딧으로 샌다(12-02)
    require코덱스().구독키지우기(env);
    if (home) env.CODEX_HOME = home; else delete env.CODEX_HOME;
    const 끝 = { 출력: '', 오류: '', 오류머리: '' };
    const 담기 = (곳, d) => {
      if (곳 === '오류' && 끝.오류머리.length < 16384) 끝.오류머리 = (끝.오류머리 + d).slice(0, 16384);
      끝[곳] = (끝[곳] + d).slice(-1 << 20);
    };
    let 시간초과 = false, invocationStarted = false;
    const child = spawn(command, argv, { env, windowsVerbatimArguments: verbatim, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    child.once('spawn', () => { invocationStarted = true; });
    const 시계 = setTimeout(() => {
      시간초과 = true;
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      else child.kill();
    }, timeoutMs);
    child.stdout.on('data', d => 담기('출력', d));
    child.stderr.on('data', d => 담기('오류', d));
    child.on('error', e => { clearTimeout(시계); resolve({ code: -1, ...끝, 오류: `${끝.오류}\n${e}`, 시간초과, invocationStarted }); });
    child.on('close', code => { clearTimeout(시계); resolve({ code, ...끝, 시간초과, invocationStarted }); });
    child.stdin.on('error', () => {});
    child.stdin.end(입력);
  });
}
/** 아르곤 부르기와 같은 꼴: { prompt, schema, thinking, timeoutMs, 계정 } → { text, selectedModel, usage }. 한도·로그인은 막힘으로 읽히는 오류로 던진다.
 *  모델·추론은 GPT검수설정 값을 늘 -m·-c로 넘긴다 — 본 계정·굽기 장부 폴더의 config.toml(만들 때 옮긴 옛 값)이 무엇이든 같은 모델로 본다.
 *  CLI 프로세스가 시작된 뒤의 실패(시간 초과·한도·로그인·종료 코드·답 파일 없음)만 selectedModel에 「모델-추론 · 계정」을 붙인다.
 *  invocationStarted는 프로세스 시작 여부이며 원격 모델의 응답이나 토큰 사용을 보장하지 않는다. 준비·spawn 실패는 false다.
 *  설정: 검수보내기가 그 묶음에 정한 모델·추론(시간 초과 자동 대체) — 없으면 GPT검수설정(thinking). */
export async function GPT부르기({ prompt, schema, thinking = null, timeoutMs = GPT제한분 * 60_000, 계정 = { 이름: null, home: null }, 설정 = null }) {
  const { 코덱스오류, 한도문구, 로그인문구 } = require코덱스();
  let 임시 = null, selectedModel = null, invocationStarted = false;
  try {
    // 계정은 GPT골라부르기가 고른다. 고를 계정이 없을 때의 까닭(한도 · 로그인 · 읽기 실패)도 그쪽이 던진다 — 여기서 한도 글을 지어내지 않는다
    if (!계정) throw new Error('GPT 계정 없음 — 부르는 쪽(GPT골라부르기)이 계정을 고르지 않았다. 부르지 않았다');
    const { 모델, 추론 } = 설정 || GPT검수설정(thinking);
    if (!/^gpt-[a-z0-9][a-z0-9.-]{0,40}$/.test(모델) || !추론들.includes(추론)) throw new Error(`GPT 검수 설정이 모델·추론 꼴이 아니다: ${JSON.stringify({ 모델, 추론 }).slice(0, 120)} — 어느 모델도 부르지 않았다`);
    // GA5: 설정을 직접 넘긴 호출도 옛·비정본 아스트라(gpt-6.2-astra 따위)는 codex exec 전에 막는다
    if (아스트라계열인가(모델) && !아스트라모델인가(모델)) throw new Error(`옛·비정본 아스트라 모델(${모델})은 검수에 쓸 수 없다 — 정본 아스트라 모델은 ${GPT아스트라검수.모델}이다 — 어느 모델도 부르지 않았다`);
    selectedModel = `${모델}-${추론} · ${계정말(계정)}`;
    임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-gpt-review-'));
    const 빈 = path.join(임시, 'empty'), 꼴파일 = path.join(임시, 'schema.json'), 답파일 = path.join(임시, 'answer.json');
    fs.mkdirSync(빈);
    fs.writeFileSync(꼴파일, JSON.stringify(schema));
    // GA2: 정본 아스트라(gpt-6.3-astra)는 일상 · 핵심 봉인 모두 --json을 빼고 공식 CLI 시작 배너(cli-banner)로 실제 모델을 증명한다.
    // --json의 turn.completed는 모델명을 싣지 않을 수 있어 요청 모델로 채워 통과시키는 구멍이 생긴다. 추론 수준(xhigh 이상) 봉인은 핵심 봉인 호출(설정.아스트라)에만 건다.
    const 아스트라호출 = 아스트라모델인가(모델);
    const 봉인호출 = 아스트라호출 && 설정?.아스트라 === true;
    const 확인불가 = 봉인호출 ? '아스트라 봉인 확인 불가' : '일상 아스트라 모델 확인 불가';
    const execArgs = ['exec', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '-C', 빈, '--output-schema', 꼴파일, '-o', 답파일,
      ...(아스트라호출 ? [] : ['--json']), '-m', 모델, '-c', `model_reasoning_effort="${추론}"`, '-'];
    const r = await codex실행(execArgs, prompt, timeoutMs, 계정.home);
    invocationStarted = r.invocationStarted;
    if (r.시간초과) throw new Error(`codex exec 시간 초과(${Math.round(timeoutMs / 60_000)}분)`);
    const 오류 = 코덱스오류(r).pop();
    if (r.code !== 0) {
      if (오류 && 한도문구.test(오류)) throw new Error(`GPT 한도(quota) — ${오류}`);
      if (오류 && 로그인문구.test(오류)) throw new Error(`GPT login 필요 — ${오류}`);
      throw new Error(`codex exec 실패(종료 ${r.code}) — ${(오류 || r.오류.trim().split('\n').pop() || '').slice(0, 400)}`);
    }
    if (!fs.existsSync(답파일)) throw new Error('codex exec가 답 파일을 남기지 않았다');
    let usage = null, 보고모델 = null, 보고추론 = null, 모델확인 = null, 모델사건 = null;
    if (!아스트라호출) {
      for (const 줄 of r.출력.split(/\r?\n/)) {
        if (!줄.startsWith('{')) continue;
        try {
          const e = JSON.parse(줄);
          if (e?.type === 'turn.completed' && e.usage) usage = e.usage;
          const 파싱 = 공식CLI사건파싱(e);
          if (파싱) {
            if (파싱.모델) { 보고모델 = 파싱.모델; 모델확인 = 'cli-event'; 모델사건 = 줄; }
            if (파싱.추론) { 보고추론 = 파싱.추론; if (!모델사건 && 모델확인 === 'cli-event') 모델사건 = 줄; }
          }
        } catch { /* 사건 아님 */ }
      }
    }
    const 무색오류 = (r.오류 || '').replace(/\x1b\[[0-9;]*m/g, '');
    const 무색오류머리 = (r.오류머리 || r.오류 || '').replace(/\x1b\[[0-9;]*m/g, '');
    // codex exec는 --json을 뺄 때 stderr 시작부(user 프롬프트 이전)의 공식 OpenAI Codex 머리표(-------- … --------)에 실제 model · reasoning effort를 출력한다.
    // user 경계 앞의 공식 CLI 머리표만 파싱해 장문 stderr 유실과 프롬프트 본문 인용 배너 오염을 모두 차단한다.
    const 머리앞 = 무색오류머리.split(/^user\r?$/m)[0] || '';
    // GA1: 머리앞의 공식 배너를 한 번만 모두 찾고, 첫 배너 앞이 0~12줄일 때만 그 첫 배너를 머리표로 쓴다(탐욕 반복이 두 번째 배너를 고르고 첫 배너를 후속 검사에서 빠뜨리던 틈 차단).
    const 머리앞배너매치 = [...머리앞.matchAll(/^OpenAI Codex[^\r\n]*\r?\n--------\r?\n([\s\S]*?)\r?\n--------(?=\r?\n|$)/gmi)];
    const 첫배너 = 머리앞배너매치[0];
    const 머리표 = 첫배너 && /^(?:[^\r\n]*\r?\n){0,12}$/.test(머리앞.slice(0, 첫배너.index)) ? 첫배너[1] : '';
    // GA1(r2): 닫는 구분선 없이 다음 배너의 여는 구분선을 삼킨 중첩·미종결 배너는 본문에 OpenAI Codex 줄이 남거나, 시작행 수가 정상 매치 수와 어긋난다 — 아스트라 호출에서 바로 멈춘다.
    // 첫 배너 앞줄이 12줄을 넘어 머리표가 빈 경우는 배너 자체가 닫혀 있으면 여기서 걸리지 않고 아래 앞줄 초과 단서 오류로 간다.
    const 중첩배너오류 = `codex exec stderr에 중첩되거나 닫히지 않은 OpenAI Codex 배너가 감지되었다 — ${확인불가}`;
    if (아스트라호출) {
      if (머리앞배너매치.some(x => /^OpenAI Codex/mi.test(x[1]))) throw new Error(중첩배너오류);
      if ((머리앞.match(/^OpenAI Codex/gmi) || []).length !== 머리앞배너매치.length) throw new Error(중첩배너오류);
    }
    // GA2: 시작 배너와 후속 배너는 저장본 검사와 같은 단일 파서(공식CLI배너파싱)로 읽고, 한 배너 안의 model · reasoning effort 중복은 아스트라 호출에서 바로 멈춘다.
    const 머리파싱 = 머리표 ? 공식CLI배너파싱(머리표) : null;
    if (아스트라호출 && 머리파싱?.충돌) throw new Error(`codex exec 시작 배너가 모순이다(${머리파싱.사유}) — ${확인불가}`);
    if (!보고모델 && 머리파싱?.모델) { 보고모델 = 머리파싱.모델; 모델확인 = 'cli-banner'; }
    if (!보고추론 && 머리파싱?.추론) 보고추론 = 머리파싱.추론;
    // GE5 · Q13: 아스트라 호출 시 프롬프트 에코와 최종 답 JSON을 제외한 stderr 전 구간(시작부·실행 중·모든 codex 구간)에서 후속 배너 및 모델 전환 알림을 대조한다.
    const 답본문 = fs.readFileSync(답파일, 'utf8');
    // GB1: 일상 정본 아스트라(--json 사건 경로)도 stderr의 모델 전환 · 강등 경고를 같은 에코 제외 규칙으로 검사한다 — 사건에 모델이 비어도 요청 모델로 채워 통과시키지 않는다.
    if (아스트라호출) {
      const 정규오류 = 무색오류.replace(/\r\n/g, '\n');
      const 정규프롬프트 = String(prompt || '').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').replace(/\r\n/g, '\n');
      const 정규답 = 답본문.replace(/\r\n/g, '\n').trim();
      const 첫사용자 = 정규오류.search(/^user$/m);
      const 실행원본 = 첫사용자 >= 0 ? 정규오류.slice(첫사용자 + 4).replace(/^\n/, '') : 정규오류;
      let 실행구간 = '';
      const 프롬프트후보들 = [...new Set([정규프롬프트, 정규프롬프트.trim()].filter(Boolean))];
      let 프롬프트제거됨 = false;
      for (const 후보 of 프롬프트후보들) {
        const pos = 실행원본.indexOf(후보);
        if (pos >= 0) {
          실행구간 = `${실행원본.slice(0, pos)}\n${실행원본.slice(pos + 후보.length)}`;
          프롬프트제거됨 = true;
          break;
        }
      }
      if (!프롬프트제거됨) {
        // 에코 원문 전체가 일치하지 않을 때는 user 직후부터 프롬프트 원문과 순서대로 글자 그대로 일치하는 앞머리 에코 줄만 제거한다(trim 없음).
        // 프롬프트 뒷부분·들여쓰기 인용·미에코 줄은 차감하지 않으므로, 축약 에코 직후 실제 CLI 전환 경고는 모두 실행구간에 남아 거절된다.
        const 원문줄들 = 정규프롬프트.split('\n');
        const 오류줄들 = 실행원본.split('\n');
        let i = 0;
        while (i < 오류줄들.length && i < 원문줄들.length && 오류줄들[i] === 원문줄들[i]) i++;
        실행구간 = 오류줄들.slice(i).join('\n');
      }
      if (정규답 && 실행구간.includes(정규답)) 실행구간 = 실행구간.replace(정규답, '');
      if (아스트라호출) {
        const 실행배너매치 = 실행구간 ? [...실행구간.matchAll(/^OpenAI Codex[^\n]*\n--------\n([\s\S]*?)\n--------/gmi)] : [];
        if ((실행구간.match(/^OpenAI Codex/gmi) || []).length !== 실행배너매치.length) throw new Error(중첩배너오류);
        const 실행배너들 = 실행배너매치.map(x => x[1]);
        const 전체후속배너 = [...머리앞배너매치.slice(1).map(x => x[1]), ...실행배너들];
        for (const 배너 of 전체후속배너) {
          if (/^OpenAI Codex/mi.test(배너)) throw new Error(중첩배너오류);
          const 후속 = 공식CLI배너파싱(배너);
          if (후속.충돌) throw new Error(`codex exec 실행 중 후속 배너가 모순이다(${후속.사유}) — ${확인불가}`);
          const fm = 후속.모델, fe = 후속.추론;
          // GA2(r2): 후속 배너의 model · reasoning effort가 빠지거나 비면(값이 다음 줄로 밀린 경우 포함) 검사를 건너뛰지 않고 바로 멈춘다.
          // 일상 호출은 시작 배너의 추론이 없을 수 있어, 추론 필드 필수는 봉인 호출이나 시작 배너에 추론이 있었을 때만 건다.
          if (후속.충돌 || !fm || (!fe && (봉인호출 || 보고추론))) throw new Error(`codex exec 실행 중 후속 배너의 모델·추론 필드가 누락되거나 중복되었다(모델: ${fm || '없음'}, 추론: ${fe || '없음'}) — ${확인불가}`);
          if (fm && (!아스트라모델인가(fm) || (보고모델 && fm.toLowerCase() !== 보고모델.toLowerCase()))) {
            throw new Error(`codex exec 실행 중 후속 배너의 모델 전환이 감지되었다(시작: ${보고모델 || '없음'}, 후속: ${fm}) — ${확인불가}`);
          }
          if (fe && ((봉인호출 && !아스트라봉인충족인가(fm || 보고모델 || 모델, fe)) || (보고추론 && fe.toLowerCase() !== 보고추론.toLowerCase()))) {
            throw new Error(`codex exec 실행 중 후속 배너의 추론 수준 변경이 감지되었다(시작: ${보고추론 || '없음'}, 후속: ${fe}) — ${확인불가}`);
          }
        }
      }
      const 전환정규식 = /^(?:warning|error|notice|codex):[^\n]*(?:falling back to|switched(?:\s+model)?\s+to|downgraded\s+to|model\s+fallback[^\n]*)\s+[`"']?(gpt-[a-z0-9][a-z0-9.-]*)/gmi;
      // user 경계가 없는 일상 --json 출력은 머리앞이 stderr 전체(프롬프트 에코 포함)라 에코를 뺀 실행구간만 본다.
      const 전환구간들 = 아스트라호출 || 첫사용자 >= 0 ? [머리앞.replace(/\r\n/g, '\n'), 실행구간] : [실행구간];
      for (const 구간 of 전환구간들) {
        if (!구간) continue;
        for (const 전환알림 of 구간.matchAll(전환정규식)) {
          if (!아스트라모델인가(전환알림[1]) || (보고모델 && 전환알림[1].toLowerCase() !== 보고모델.toLowerCase())) {
            throw new Error(`codex exec 실행 중 모델 전환 알림이 감지되었다(시작: ${보고모델 || '없음'}, 후속: ${전환알림[1]}) — ${확인불가}`);
          }
        }
      }
    }
    if (!usage) {
      // 프롬프트에 인용된 과거 tokens used를 오인하지 않도록 codex 응답 이후 구간 또는 stderr 최후미 요약 줄에서만 읽는다.
      const 코덱스뒤 = 무색오류.split(/^codex\r?$/m);
      const 요약구간 = 코덱스뒤.length > 1 ? 코덱스뒤.at(-1) : null;
      const tu = 요약구간
        ? [...요약구간.matchAll(/^tokens used\r?\n([0-9,]+)\s*$/gmi)].at(-1)
        : /(?:^|\r?\n)tokens used\r?\n([0-9,]+)\s*$/i.exec(무색오류.trimEnd());
      if (tu) usage = { total_tokens: Number(tu[1].replace(/,/g, '')) };
    }
    if (아스트라호출) {
      const 단서 = !머리표 && /^OpenAI Codex/mi.test(머리앞) ? ' · 머리표 앞 경고 줄이 허용치(12줄)를 넘었을 수 있다' : '';
      // GA2: 배너 누락 · 보고모델 누락은 일상 · 봉인 모두 거절한다 — 요청 모델을 대신 채워 넣지 않는다. 추론 보고 필수는 봉인 호출에만 건다.
      if (!보고모델 || 모델확인 !== 'cli-banner' || (봉인호출 && !보고추론)) {
        throw new Error(`codex exec가 실제 응답 모델·추론 수준을 보고하지 않았다(모델: ${보고모델 || '없음'}, 추론: ${보고추론 || '없음'}) — ${확인불가}${단서}`);
      }
      if (!아스트라모델인가(보고모델)) throw new Error(`codex exec 시작 배너의 실제 모델(${보고모델})이 정본 아스트라(${모델})가 아니다 — ${확인불가}`);
      // 봉인 호출의 추론 수준(xhigh 이상) 충족은 기존처럼 저장 전 단일 검증(아스트라응답위반사유 · 아스트라봉인충족인가)이 배너 원문으로 다시 본다
    }
    const 실모델 = 보고모델 || 모델;
    const 실추론 = 보고추론 || 추론;
    selectedModel = `${실모델}-${실추론} · ${계정말(계정)}`;
    return { text: 답본문, selectedModel, 수준: 실추론, 모델확인: 모델확인 || 'cli-args', ...(모델확인 === 'cli-banner' && 머리표 ? { 모델배너: 머리표 } : {}), ...(모델확인 === 'cli-event' && 모델사건 ? { 모델사건 } : {}), usage, invocationStarted };
  } catch (e) {
    if (e instanceof Error) {
      e.invocationStarted = invocationStarted;
      if (invocationStarted) e.selectedModel = selectedModel;
    }
    throw e;
  } finally {
    if (임시) {
      try { fs.rmSync(임시, { recursive: true, force: true, maxRetries: 3 }); }
      catch (error) { console.error(`GPT 검수 임시 폴더 정리 실패 (${error.code || 'UNKNOWN'})`); }
    }
  }
}
/** Responses 답에서 글을 꺼낸다(REST 답에는 output_text 칸이 없을 수 있어 output의 message 조각을 잇는다). 모델이 거절했으면 던진다. */
function API응답글(답) {
  if (typeof 답?.output_text === 'string' && 답.output_text.trim()) return 답.output_text;
  const 글들 = [];
  for (const item of 답?.output || []) {
    if (item?.type !== 'message') continue;
    for (const c of item.content || []) {
      if (c?.type === 'refusal') throw new Error(`API 크레딧 길: 모델이 답을 거절했다 — ${String(c.refusal || '').slice(0, 200)}`);
      if (c?.type === 'output_text' && typeof c.text === 'string') 글들.push(c.text);
    }
  }
  return 글들.join('');
}
/** API 크레딧 길의 GPT 검수 한 번 — GPT부르기와 같은 꼴({ prompt, schema, thinking, timeoutMs, 설정 } → { text, selectedModel, usage, invocationStarted })에
 *  API크레딧({ 조직, 어림USD, 예약USD, 정산, 초 })을 더한다. Codex를 거치지 않고 tools/lib/오픈AI키.mjs의 차례로부르기(용도 '검수')로 Responses API를
 *  한 번 부른다 — 허용 목록 · 조직 상한 · 장부 예약 · 단가 확인 · 출력 위(max_output_tokens) · 바탕 모드 물어 받기는 그 문이 강제한다.
 *  모델 · 추론 · 묶음 글 · 답 꼴(끝 표식 · 읽은 항목 · 지적 JSON)은 구독 검수와 같다. 키는 이 프로세스 밖으로 나가지 않는다.
 *  실패하면 Error를 던진다 — 보내기전(요청을 하나도 보내지 않고 닫힘)과 invocationStarted · selectedModel(보냈을 때)을 붙인다. */
export async function GPT_API부르기({ prompt, schema, thinking = null, timeoutMs = GPT제한분 * 60_000, 설정 = null, 알리기 = () => {}, 물음간격ms } = {}) {
  const { 모델, 추론 } = 설정 || GPT검수설정(thinking);
  if (!/^gpt-[a-z0-9][a-z0-9.-]{0,40}$/.test(모델) || !추론들.includes(추론)) throw Object.assign(new Error(`GPT 검수 설정이 모델·추론 꼴이 아니다: ${JSON.stringify({ 모델, 추론 }).slice(0, 120)} — 어느 모델도 부르지 않았다`), { 보내기전: true, invocationStarted: false });
  if (아스트라모델인가(모델) || 아스트라계열인가(모델)) throw Object.assign(new Error(`GPT 아스트라(${모델})는 Pro 구독 전용이라 무료 API 크레딧 길을 쓰지 않는다 — 어느 모델도 부르지 않았다`), { 보내기전: true, invocationStarted: false });
  const { 차례로부르기, 바탕주소 } = await import('./lib/오픈AI키.mjs');
  const 몸 = JSON.stringify({ model: 모델, reasoning: { effort: 추론 }, input: [{ role: 'user', content: [{ type: 'input_text', text: prompt }] }],
    text: { format: { type: 'json_schema', name: 'synk_review', strict: true, schema } } });
  const 이름 = `${모델}-${추론} · API 크레딧`;
  let r;
  try {
    r = await 차례로부르기(() => ({ 주소: `${바탕주소()}/responses`, 몸, json: true }), { 용도: '검수', 제한ms: timeoutMs, 알림: (말) => 알리기(오픈AI가리기(말)), 메모: 'GPT 검수', ...(물음간격ms != null ? { 물음간격ms } : {}) });
  } catch (e) {
    const 보내기전 = Boolean(e?.보내기전);
    throw Object.assign(new Error(`API 크레딧 길: ${오픈AI가리기(e?.message ?? e)}`), { 보내기전, invocationStarted: !보내기전, ...(보내기전 ? {} : { selectedModel: 이름 }) });
  }
  const selectedModel = `${이름} ${r.쓴키}`;
  let text;
  try { text = API응답글(r.답); } catch (e) { throw Object.assign(e, { invocationStarted: true, selectedModel }); }
  if (!text.trim()) throw Object.assign(new Error(`API 크레딧 길: 글 답이 비었다(${r.쓴키})`), { invocationStarted: true, selectedModel });
  return { text, selectedModel, usage: r.답?.usage ?? null, invocationStarted: true,
    API크레딧: { 조직: r.쓴키, 어림USD: r.USD ?? r.어림USD, 예약USD: r.어림USD, 정산: r.USD != null, 초: r.초 } };
}
/** 그 계정의 주간·5시간 몫(app-server, 토큰 0). 남은 몫으로 아르곤과 같은 꼴. 못 읽으면 null. */
export async function GPT몫읽기(계정 = { 이름: null }) {
  try {
    const { 묻기 } = require코덱스();
    const { codexWindows } = require('../desktop/src/ai-subscriptions.cjs');
    const [r] = await 묻기(계정?.이름 || null, [{ method: 'account/rateLimits/read', params: {} }]);
    const { session, weekly } = codexWindows(r?.rateLimits || Object.values(r?.rateLimitsByLimitId || {})[0] || {});
    const 남음 = w => (w && Number.isFinite(w.usedPercent) ? Math.max(0, 1 - w.usedPercent / 100) : null);
    return { 때: new Date().toISOString(), 주간: 남음(weekly), 다섯시간: 남음(session), 주간초기화: weekly?.resetsAt ? new Date(weekly.resetsAt).toISOString() : null };
  } catch { return null; }
}

// ── Claude CLI ──────────────────────────────────────────────────────
// 공식 Claude CLI(`claude -p`, 구독 로그인)로 읽기 전용 검수를 돌린다. API 키 환경변수는 비워 구독 경로만 쓰고,
// 기본 모델은 Fable 5.2(claude-fable-5-2)다. 한도로 막히면 운영 원칙 「한도」에 따라 claude-opus-5-6로 1회 자동 대체 검수한다.
export const CLAUDE검수 = { 모델: 'claude-fable-5-2', 대체모델: 'claude-opus-5-6', 추론: 'high' };
const CLAUDE허용모델들 = [CLAUDE검수.모델, CLAUDE검수.대체모델];
const CLAUDE추론들 = ['low', 'medium', 'high', 'max'];
const CLAUDE모델환경 = 'SYNK_CLAUDE_REVIEW_MODEL';
const CLAUDE제한분 = 30;
export function CLAUDE검수설정(thinking = null, modelArg = null, { 일상백엔드 = false, 핵심백엔드 = false } = {}) {
  const 직접 = (modelArg || '').trim();
  const 환경 = (process.env[CLAUDE모델환경] || '').trim();
  const 기본모델 = 일상백엔드 ? CLAUDE검수.대체모델 : CLAUDE검수.모델;
  const 모델 = 직접 || 환경 || 기본모델;
  const 추론 = thinking || CLAUDE검수.추론;
  if (/^claude-fable-5-1(?:-|$)/i.test(모델)) throw new Error(`Fable 검수는 ${CLAUDE검수.모델}만 쓴다(5.1 불가: ${모델}) — 어느 모델도 부르지 않았다`);
  if (!CLAUDE허용모델들.includes(모델)) throw new Error(`Claude 검수 모델은 ${CLAUDE허용모델들.join(' · ')} 가운데 하나만 허용한다(받음: ${JSON.stringify(모델.slice(0, 60))}) — 어느 모델도 부르지 않았다`);
  if (일상백엔드 && /^claude-fable-/i.test(모델)) throw new Error(`일상 백엔드 검수는 Fable 5.2를 쓰지 않고 ${CLAUDE검수.대체모델}만 허용한다(받음: ${모델}) — 어느 모델도 부르지 않았다`);
  if (핵심백엔드 && /^claude-opus-/i.test(모델)) throw new Error(`핵심 백엔드 검수는 ${CLAUDE검수.모델}가 기본이며 Opus 5.6 직접 지정은 허용하지 않는다(Fable 한도 소진 시 자동 대체만 허용, 받음: ${모델}) — 어느 모델도 부르지 않았다`);
  if (!CLAUDE추론들.includes(추론)) throw new Error(`Claude --수준은 ${CLAUDE추론들.join('·')} 가운데 하나(받음 ${추론}) — 빼면 ${CLAUDE검수.추론}`);
  return { 모델, 추론, 환경바꿈: Boolean(!직접 && 환경), 직접지정: Boolean(직접), 일상백엔드: Boolean(일상백엔드), 핵심백엔드: Boolean(핵심백엔드) };
}
export const CLAUDE설정글 = s => `${s.모델}-${s.추론} · ${s.직접지정 ? '--모델 지정' : s.환경바꿈 ? `환경변수 ${CLAUDE모델환경} 적용` : s.일상백엔드 ? '일상 백엔드 기본 모델(Fable 미사용 · 한도 시 무료 API 크레딧)' : `기본 모델(한도 시 ${CLAUDE검수.대체모델} 자동 대체)`}`;
const CLAUDE비울환경 = [
  'ANTHROPIC_API_KEY', 'CLAUDE_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL',
  'ANTHROPIC_PROFILE', 'ANTHROPIC_CUSTOM_HEADERS',
  'ANTHROPIC_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL',
  'ANTHROPIC_DEFAULT_FABLE_MODEL', 'ANTHROPIC_DEFAULT_OPUS_MODEL',
  'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL',
  'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY',
  'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CODE_SUBAGENT_MODEL',
  'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT',
];
function claude명령(args) {
  const 시험 = process.env.CLAUDE_BIN;
  const { candidatePaths, commandFor } = require('../desktop/src/ai-subscriptions.cjs');
  if (시험) return /\.[cm]?js$/i.test(시험) ? { command: process.execPath, argv: [시험, ...args], verbatim: false } : commandFor(시험, args, { platform: process.platform, env: process.env });
  const 파일 = candidatePaths('claude', { platform: process.platform, env: process.env, home: os.homedir() }).find(p => fs.existsSync(p));
  if (!파일) throw new Error('claude를 찾지 못했다 — Claude Code CLI 설치를 확인한다');
  return commandFor(파일, args, { platform: process.platform, env: process.env });
}
// configDir: 돌릴 구독 계정 폴더(CLAUDE_CONFIG_DIR). null이면 부모 환경을 그대로 둔다 — 계정 목록의 null은
// 부모에 CLAUDE_CONFIG_DIR가 없을 때의 기본 로그인뿐이라(있으면 그 폴더가 첫 후보) 돌면서 다른 계정 폴더가 새지 않는다.
function claude실행(args, 입력, timeoutMs, cwd, configDir = null) {
  return new Promise(resolve => {
    const { command, argv, verbatim } = claude명령(args);
    const env = { ...process.env };
    // 구독 로그인만 사용한다 — API 키 · 외부 엔드포인트 · Bedrock/Vertex · 중첩 세션 환경변수를 모두 비운다.
    for (const k of CLAUDE비울환경) delete env[k];
    if (configDir) env.CLAUDE_CONFIG_DIR = configDir;
    const 끝 = { 출력: '', 오류: '', 오류머리: '' };
    const 담기 = (곳, d) => {
      if (곳 === '오류' && 끝.오류머리.length < 16384) 끝.오류머리 = (끝.오류머리 + d).slice(0, 16384);
      끝[곳] = (끝[곳] + d).slice(-1 << 20);
    };
    let 시간초과 = false, invocationStarted = false, 강제시계 = null;
    const child = spawn(command, argv, { cwd, env, windowsVerbatimArguments: verbatim, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    // UTF-8 멀티바이트(한글 3바이트)가 청크 경계에서 U+FFFD로 깨지지 않게 스트림 인코딩을 지정한다.
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.once('spawn', () => { invocationStarted = true; });
    const 시계 = setTimeout(() => {
      시간초과 = true;
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      else {
        try { child.kill('SIGTERM'); } catch { /* 이미 종료 */ }
        강제시계 = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* 이미 종료 */ } }, 3000);
        강제시계.unref?.();
      }
    }, timeoutMs);
    const 정리 = () => { clearTimeout(시계); if (강제시계) clearTimeout(강제시계); };
    child.stdout.on('data', d => 담기('출력', d));
    child.stderr.on('data', d => 담기('오류', d));
    child.on('error', e => { 정리(); resolve({ code: -1, ...끝, 오류: `${끝.오류}\n${e}`, 시간초과, invocationStarted }); });
    child.on('close', code => { 정리(); resolve({ code, ...끝, 시간초과, invocationStarted }); });
    child.stdin.on('error', () => {});
    child.stdin.end(입력);
  });
}
export function CLAUDE관리정책경로들(platform = process.platform, env = process.env) {
  // 현행 Claude Code 활성 관리 정책 경로만 본다(Windows 레거시 ProgramData는 읽지 않으므로 제외).
  if (platform === 'win32') return [path.join(env.ProgramFiles || 'C:\\Program Files', 'ClaudeCode')];
  if (platform === 'darwin') return ['/Library/Application Support/ClaudeCode'];
  return ['/etc/claude-code'];
}
export function CLAUDE관리정책검사({
  platform = process.platform,
  env = process.env,
  폴더들 = CLAUDE관리정책경로들(platform, env),
  mdm경로들 = null,
  레지스트리조회 = null,
} = {}) {
  for (const dir of 폴더들) {
    const 파일 = path.join(dir, 'managed-settings.json');
    try {
      fs.lstatSync(파일);
      throw new Error(`Claude 관리 정책(${파일})이 감지돼 격리된 무인 구독 검수(엔드포인트·훅 차단)를 보장할 수 없다 — 어느 자료도 보내지 않았다`);
    } catch (e) {
      if (e?.code !== 'ENOENT' && e?.code !== 'ENOTDIR') throw e;
    }
    const 하위 = path.join(dir, 'managed-settings.d');
    try {
      // Claude Code 선택 규칙대로 숨김 파일과 .json이 아닌 파일(.bak 등)은 무시한다.
      const 활성정책들 = fs.readdirSync(하위).filter(n => !n.startsWith('.') && n.endsWith('.json'));
      if (활성정책들.length > 0) {
        throw new Error(`Claude 관리 정책(${하위}: ${활성정책들[0]})이 감지돼 격리된 무인 구독 검수(엔드포인트·훅 차단)를 보장할 수 없다 — 어느 자료도 보내지 않았다`);
      }
    } catch (e) {
      if (e?.code !== 'ENOENT' && e?.code !== 'ENOTDIR') throw e;
    }
  }
  if (platform === 'win32') {
    const psExe = path.join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const psScript = [
      "$ErrorActionPreference='Stop'",
      "$found=@()",
      "foreach($h in @('LocalMachine','CurrentUser')){",
      "  $k=[Microsoft.Win32.Registry]::$h.OpenSubKey('SOFTWARE\\Policies\\ClaudeCode')",
      "  if($null -ne $k){ try { if($null -ne $k.GetValue('Settings')){ $found+=$h } } finally { $k.Close() } }",
      "}",
      "if($found.Count -gt 0){ Write-Output ('PRESENT:' + ($found -join ',')) } else { Write-Output 'ABSENT' }",
    ].join('; ');
    const 조회 = 레지스트리조회 || (() => spawnSync(psExe, ['-NoProfile', '-NonInteractive', '-Command', psScript], {
      encoding: 'utf8', windowsHide: true, timeout: 10_000,
    }));
    const r = 조회();
    const out = String(r?.stdout || '').trim();
    if (r?.error || r?.status !== 0) {
      throw new Error(`Windows 레지스트리 관리 정책(SOFTWARE\\Policies\\ClaudeCode\\Settings)을 확인하지 못해 격리를 보장할 수 없다 — 어느 자료도 보내지 않았다`);
    }
    if (out.startsWith('PRESENT:')) {
      throw new Error(`Claude Windows 레지스트리 관리 정책(${out.slice(8)} SOFTWARE\\Policies\\ClaudeCode\\Settings)이 감지돼 격리된 무인 구독 검수(엔드포인트·훅 차단)를 보장할 수 없다 — 어느 자료도 보내지 않았다`);
    }
    if (out !== 'ABSENT') {
      throw new Error(`Windows 레지스트리 관리 정책 조회 결과가 예상과 달라(${out.slice(0, 80)}) 격리를 보장할 수 없다 — 어느 자료도 보내지 않았다`);
    }
  }
  if (platform === 'darwin') {
    let user = '';
    try { user = os.userInfo().username || ''; } catch { /* 기본 경로만 확인 */ }
    const plist들 = mdm경로들 || [
      '/Library/Managed Preferences/com.anthropic.claudecode.plist',
      ...(user ? [`/Library/Managed Preferences/${user}/com.anthropic.claudecode.plist`] : []),
    ];
    for (const p of plist들) {
      try {
        fs.lstatSync(p);
        throw new Error(`Claude macOS MDM 관리 정책(${p})이 감지돼 격리된 무인 구독 검수(엔드포인트·훅 차단)를 보장할 수 없다 — 어느 자료도 보내지 않았다`);
      } catch (e) {
        if (e?.code !== 'ENOENT' && e?.code !== 'ENOTDIR') throw e;
      }
    }
  }
}
async function CLAUDE인증확인(임시, timeoutMs, configDir = null) {
  // 실제 claude -p 호출과 똑같은 --safe-mode · --setting-sources ''로 인증을 확인해 사용자 settings.json의 env가 사전 확인을 오염시키지 않게 한다.
  const r = await claude실행(['--safe-mode', '--setting-sources', '', 'auth', 'status'], '', Math.min(timeoutMs, 30_000), 임시, configDir);
  if (r.시간초과) throw new Error('claude auth status 시간 초과 — 어느 자료도 보내지 않았다');
  let 상태 = null;
  try { 상태 = JSON.parse(r.출력.trim()); } catch { /* 아래에서 실패 처리 */ }
  if (r.code !== 0 || !상태 || typeof 상태 !== 'object') {
    const 원문 = [r.오류, r.출력].filter(Boolean).join('\n').trim().slice(0, 300) || `종료 ${r.code}`;
    throw new Error(`Claude login 필요 — claude auth status 확인 실패(${원문})`);
  }
  if (상태.loggedIn !== true) {
    throw new Error('Claude login 필요 — 구독 로그인 상태가 아니다(loggedIn=false) — 어느 자료도 보내지 않았다');
  }
  if (상태.authMethod !== 'claude.ai' || 상태.apiProvider !== 'firstParty') {
    throw new Error(`Claude 검수는 claude.ai firstParty 구독 로그인만 허용한다(감지: authMethod=${상태.authMethod}, apiProvider=${상태.apiProvider}) — 어느 자료도 보내지 않았다`);
  }
  return 상태;
}
export async function CLAUDE단건부르기({ 모델, 추론, prompt, schema, timeoutMs, configDir = null, 계정이름 = null, 관리정책검사 = CLAUDE관리정책검사, 인증옵션 = null }) {
  let 임시 = null, invocationStarted = false, 격리 = null, 세션 = null;
  const selectedModel = `${모델}-${추론}`;
  try {
    임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-claude-review-'));
    // 1) CLAUDE_BIN 여부와 무관하게 항상 OS 관리 정책(파일 · Windows 레지스트리 Settings · macOS MDM)을 먼저 검증해 전송 전 닫힌 기본값으로 차단한다.
    관리정책검사();
    // 1-1) 12-12 설계: 계정 폴더가 있으면, 로그인 파일의 accessToken이 이번 검수 시간 + 1분 넘게 남았을 때 refreshToken을 비운 격리 폴더로 돌리고(병렬 그대로),
    //      로그인 파일이 없거나(macOS Keychain) 끝나 가거나 격리할 수 없으면 원본 폴더를 배타 활성 세션으로 올린 동안만 쓴다.
    //      못 올리면 이 계정은 비켜 서고(계정점유) 다음 계정으로 넘어간다. CLAUDE_BIN을 바꿔도 실제 계정 폴더 보호는 그대로다.
    //      시험(node --test)은 폴더를 넘기지 않으면 이 PC의 ~/.claude를 건드리지 않는다.
    let 실행폴더 = configDir;
    const 실제대상폴더 = configDir || (!process.env.NODE_TEST_CONTEXT ? path.join(os.homedir(), '.claude') : null);
    if (실제대상폴더 && fs.existsSync(실제대상폴더) && fs.statSync(실제대상폴더).isDirectory()) {
      const 격리여유ms = Math.max(5 * 60_000, (Number(timeoutMs) || 0) + 60_000);
      const 로그인 = 인증락.readClaudeCredentials(실제대상폴더);
      if (로그인.hasFile && 로그인.accessToken && Number.isFinite(로그인.expiresAt) && 로그인.expiresAt > Date.now() + 격리여유ms) {
        const 만든것 = 인증락.createEphemeralClaudeDir(실제대상폴더, { minRemainingMs: 격리여유ms });
        if (만든것.ok) { 격리 = 만든것; 실행폴더 = 만든것.dir; }
      }
      if (!격리) {
        const 받음 = await 인증락.acquireActiveSession(실제대상폴더, { purpose: 'review', exclusive: true, ...(인증옵션 || {}) });
        if (!받음.ok) throw Object.assign(new Error(`Claude 계정 폴더 점유 중 — 이 계정 폴더를 다른 작업이 쓰고 있어 비켜 섰다(${받음.reason}) — 어느 자료도 보내지 않았다`), { 계정점유: true });
        세션 = 받음;
      }
    }
    // 2) 자료를 보내기 전에 실제 호출과 같은 설정 원천(--safe-mode --setting-sources '')으로 claude.ai firstParty 구독 로그인을 검증한다.
    //    격리 폴더 확인이 조기 철회 · 토큰 만료 같은 로그인 오류로 끝나면 격리 폴더를 지우고, 원본 폴더를 배타 활성 세션으로 올린 뒤 한 번만 다시 확인한다.
    try {
      await CLAUDE인증확인(임시, timeoutMs, 실행폴더);
    } catch (e) {
      const 로그인오류 = (e instanceof Error && 막힘증거('Claude', e.message)?.종류 === '로그인') || /login|loggedIn=false|expired|401|authentication_error/i.test(e?.message || '');
      if (격리 == null || !로그인오류) throw e;
      격리.cleanup(); 격리 = null;
      const 받음 = await 인증락.acquireActiveSession(실제대상폴더, { purpose: 'review', exclusive: true, ...(인증옵션 || {}) });
      if (!받음.ok) throw Object.assign(new Error(`Claude 계정 폴더 점유 중 — 이 계정 폴더를 다른 작업이 쓰고 있어 비켜 섰다(${받음.reason}) — 어느 자료도 보내지 않았다`), { 계정점유: true });
      세션 = 받음;
      실행폴더 = configDir;
      await CLAUDE인증확인(임시, timeoutMs, 실행폴더);
    }
    // --safe-mode + --setting-sources '' + --strict-mcp-config + --tools '' 조합으로 내장 도구·MCP 커넥터·사용자/프로젝트/로컬 설정·훅·CLAUDE.md를 차단한다.
    const r = await claude실행([
      '-p', '--model', 모델, '--effort', 추론,
      '--safe-mode', '--setting-sources', '', '--strict-mcp-config',
      '--tools', '', '--disable-slash-commands', '--no-session-persistence',
      '--output-format', 'json', '--json-schema', JSON.stringify(schema),
    ], prompt, timeoutMs, 임시, 실행폴더);
    invocationStarted = r.invocationStarted;
    if (r.시간초과) throw new Error(`claude -p 시간 초과(${Math.round(timeoutMs / 60_000)}분)`);
    let envelope = null;
    try { envelope = JSON.parse(r.출력.trim()); } catch { /* 오류 원문은 아래에서 본다 */ }
    if (r.code !== 0 || envelope?.is_error) {
      // 구조화된 봉투 오류(result · errors)를 stderr 경고보다 먼저 분류해 무관한 경고가 실제 실패 원인을 덮지 않게 한다.
      const 봉투조각들 = [
        envelope?.result,
        ...(Array.isArray(envelope?.errors) ? envelope.errors.map(x => (typeof x === 'string' ? x : JSON.stringify(x))) : []),
      ].filter(Boolean).map(s => String(s).trim()).filter(Boolean);
      const 보조조각들 = [r.오류, r.출력].filter(Boolean).map(s => String(s).trim()).filter(Boolean);
      const 봉투원문 = 봉투조각들.join('\n');
      const 보조원문 = 보조조각들.join('\n');
      const 증거 = (봉투원문 ? 막힘증거('Claude', 봉투원문) : null) || (보조원문 ? 막힘증거('Claude', 보조원문) : null);
      const 짧은원문 = (봉투조각들[0] || 보조조각들[0] || `종료 ${r.code}`).slice(0, 400);
      if (증거?.종류 === '한도') throw new Error(`Claude 한도(quota) — ${짧은원문}`);
      if (증거?.종류 === '로그인') throw new Error(`Claude login 필요 — ${짧은원문}`);
      throw new Error(`claude -p 실패(종료 ${r.code}) — ${짧은원문}`);
    }
    if (!envelope || typeof envelope !== 'object') throw new Error('claude -p 출력이 JSON 봉투가 아니다');
    const 모델사용 = envelope.modelUsage && typeof envelope.modelUsage === 'object' && !Array.isArray(envelope.modelUsage) ? envelope.modelUsage : null;
    const 항목들 = 모델사용 ? Object.entries(모델사용) : [];
    if (!항목들.length) throw new Error('claude -p 응답에 modelUsage가 없어 실제 응답 모델을 확인할 수 없다');
    const 같은모델 = m => m === 모델 || m.startsWith(`${모델}-`);
    let 일치모델 = null, 출력토큰합 = 0;
    for (const [k, u] of 항목들) {
      const 정본 = typeof u?.canonicalModel === 'string' && u.canonicalModel ? u.canonicalModel : k;
      if (/^claude-fable-5-1(?:-|$)/i.test(k) || /^claude-fable-5-1(?:-|$)/i.test(정본)) {
        throw new Error(`claude-fable-5-1 응답은 쓰지 않는다(${k})`);
      }
      if (!같은모델(k) || !같은모델(정본)) {
        throw new Error(`요청한 Claude 모델(${모델})이 아니라 다른 모델(${k})이 응답했다 — 정책 밖 자동 대체는 받지 않는다`);
      }
      if (u?.provider && u.provider !== 'firstParty') {
        throw new Error(`Claude firstParty 구독 외 제공자(${u.provider}) 응답은 받지 않는다`);
      }
      const outTok = Number(u?.outputTokens ?? u?.output_tokens ?? 0);
      if (Number.isFinite(outTok) && outTok > 0) 출력토큰합 += outTok;
      if (!일치모델) 일치모델 = 정본;
    }
    if (출력토큰합 <= 0) {
      throw new Error(`요청한 Claude 모델(${모델})의 출력 토큰이 0이라 실제 응답을 확인할 수 없다`);
    }
    const 답 = envelope.structured_output ?? (typeof envelope.result === 'string' ? 페이블답읽기(envelope.result) : null);
    if (!답 || typeof 답 !== 'object') throw new Error('claude -p 응답에서 structured_output JSON을 읽지 못했다');
    return { text: JSON.stringify(답), selectedModel: `${일치모델}-${추론}`, usage: envelope.usage ?? null, invocationStarted };
  } catch (e) {
    if (e instanceof Error) {
      e.invocationStarted = invocationStarted;
      if (invocationStarted && !e.selectedModel) e.selectedModel = selectedModel;
    }
    throw e;
  } finally {
    격리?.cleanup();
    if (세션) { try { await 세션.release(); } catch { /* 하트비트가 끊기면 다음 획득이 정리한다 */ } }
    if (임시) {
      try { fs.rmSync(임시, { recursive: true, force: true, maxRetries: 3 }); }
      catch (error) { console.error(`Claude 검수 임시 폴더 정리 실패 (${error.code || 'UNKNOWN'})`); }
    }
  }
}
/** Claude 검수 한 묶음 — 구독 계정을 돌고(Fable → Opus 5.6), 로그인된 계정이 모두 한도면 무료 API 크레딧으로 받는다.
 *  1) 후보 계정마다 기본 모델(보통 Fable 5.2). 한도 · 로그인이면 다음 계정, 그 밖의 오류는 곧바로 던진다.
 *  2) 기본 모델이 정책 기본(직접 지정 · 환경 바꿈 아님)이면 한도였던 계정마다 Opus 5.6.
 *  3) API길(그 실행의 상태 { 실패, 까닭, 모두소진 })이 있으면 무료 API 크레딧(claude-opus-5-6, 결제 수단 없는 키만).
 *     --모델로 Fable만 강제했으면 API로 넘기지 않는다. 무료 키까지 모두 바닥났으면(e.모두소진 === true) CLAUDE한도생략문장으로 시작하는 오류를 던져 생략 증거가 된다.
 *  로그인 막힘만 있었으면(한도 계정 없음) 처음 로그인 오류를 그대로 던진다.
 *  Opus 단계(Fable 한도 계정마다 · 처음부터 Opus면 1단계)에 로그인 실패가 하나라도 섞였거나 Opus 한도를 확인한 계정이 없으면, 그 계정의 몫을 모르는 것이라
 *  무료 API로 넘기지 않고 로그인 오류를 그대로 던진다. 계정 목록이 전체확인됨이 아니면(돌림 끔 · 구독 폴더를 못 읽음) 역시 넘기지 않는다. */
export async function CLAUDE부르기({ prompt, schema, thinking = null, model = null, timeoutMs = CLAUDE제한분 * 60_000, 설정 = null, 알리기 = () => {}, 실행 = CLAUDE단건부르기, 관리정책검사 = CLAUDE관리정책검사,
  계정들 = null, 전체확인됨 = null, API길 = null, API부르기 = CLAUDE_API부르기 }) {
  const cfg = 설정 || CLAUDE검수설정(thinking, model);
  let 후보들, 계정전체확인;
  if (Array.isArray(계정들) && 계정들.length) { 후보들 = 계정들; 계정전체확인 = 전체확인됨 ?? true; }
  else {
    const 조회 = 클로드구독계정조회();
    후보들 = 조회.계정들; 계정전체확인 = 조회.전체확인됨;
    if (!계정전체확인) 알리기(`Claude 구독 계정을 모두 확인하지 못했다(${조회.사유}) — 이 계정이 한도여도 무료 API 크레딧으로 넘기지 않고 한도 생략도 적지 않는다`);
  }
  const 여럿 = 후보들.length > 1;
  const 표시 = (r, 계정) => (여럿 && 계정.이름 !== '기본' ? { ...r, selectedModel: `${r.selectedModel} · ${계정.이름}`, 계정: 계정.이름 } : r);
  const 막힘종류 = e => (e instanceof Error ? 막힘증거('Claude', e.message)?.종류 ?? null : null);
  // 생략이 허용되지 않는 한도 오류 — 실행기 원문이 우연히 CLAUDE한도생략문장으로 시작해도 생략 증거가 되지 않도록 항상 앞에 접두를 붙인다.
  // 접두는 막힘증거('Claude')의 /Claude.*한도/에 걸려 종류는 여전히 '한도'로 읽힌다.
  const 비생략한도오류 = (원본, 덧붙임 = null) => {
    const 원문 = String(원본?.message ?? 원본 ?? '').slice(0, 300);
    const 오류 = new Error(`Claude 한도(구독 미완료) — ${원문}${덧붙임 ? ` · ${덧붙임}` : ''}`);
    오류.invocationStarted = 원본?.invocationStarted ?? false;
    if (원본?.selectedModel) 오류.selectedModel = 원본.selectedModel;
    return 오류;
  };
  const 한도계정 = [], 로그인계정 = [];
  let 첫한도 = null, 첫로그인 = null, 끝한도 = null;
  for (const 계정 of 후보들) {
    try {
      return 표시(await 실행({ 모델: cfg.모델, 추론: cfg.추론, prompt, schema, timeoutMs, configDir: 계정.configDir ?? null, 계정이름: 계정.이름, 관리정책검사 }), 계정);
    } catch (e) {
      // 계정 폴더 점유(다른 작업이 쓰는 중)는 한도가 아니다 — 로그인 막힘과 같이 몫을 모르는 계정으로 두고(한도 생략 · 무료 API 전환 근거가 되지 않는다) 다음 계정으로 넘어간다.
      if (e?.계정점유 === true) { 로그인계정.push(계정); 첫로그인 ??= e; 알리기(`Claude 계정 점유 중(${계정.이름}) — 다음 구독 계정으로 넘어간다`); continue; }
      const 종류 = 막힘종류(e);
      if (종류 === '한도') { 한도계정.push(계정); 첫한도 ??= e; 끝한도 = e; if (여럿) 알리기(`Claude ${cfg.모델} 한도(${계정.이름}) — 다음 구독 계정으로 넘어간다`); continue; }
      if (종류 === '로그인') { 로그인계정.push(계정); 첫로그인 ??= e; if (여럿) 알리기(`Claude 로그인 막힘(${계정.이름}) — 다음 구독 계정으로 넘어간다`); continue; }
      throw e;
    }
  }
  if (!한도계정.length) throw 첫로그인;
  const 근거 = 첫한도.message.slice(0, 160);
  // Opus 단계에서 한도를 확인한 계정 · 로그인으로 막힌 계정. 처음부터 Opus로 불렀으면 1단계가 곧 Opus 단계다.
  let opus한도계정 = [], opus로그인실패 = [], 첫opus로그인 = null, opus단계 = false;
  if (cfg.모델 === CLAUDE검수.대체모델) { opus단계 = true; opus한도계정 = [...한도계정]; opus로그인실패 = [...로그인계정]; 첫opus로그인 = 첫로그인; }
  else if (cfg.모델 === CLAUDE검수.모델 && !cfg.직접지정 && !cfg.환경바꿈) {
    opus단계 = true;
    알리기(`Claude ${cfg.모델} 한도 — 운영 원칙 「한도」에 따라 ${CLAUDE검수.대체모델}로 자동 대체 검수한다(${근거})`);
    for (const 계정 of 한도계정) {
      try {
        const r2 = await 실행({ 모델: CLAUDE검수.대체모델, 추론: cfg.추론, prompt, schema, timeoutMs, configDir: 계정.configDir ?? null, 계정이름: 계정.이름, 관리정책검사 });
        return 표시({ ...r2, selectedModel: `${r2.selectedModel} (Opus 5.6 대체 검수 · 한도 근거: ${근거})` }, 계정);
      } catch (e) {
        if (e?.계정점유 === true) { opus로그인실패.push(계정); 첫opus로그인 ??= e; 알리기(`Claude 계정 점유 중(${계정.이름}) — 다음 구독 계정으로 넘어간다`); continue; }
        const 종류 = 막힘종류(e);
        if (종류 === '한도') { 끝한도 = e; opus한도계정.push(계정); if (여럿) 알리기(`Claude ${CLAUDE검수.대체모델} 한도(${계정.이름}) — 다음 구독 계정으로 넘어간다`); continue; }
        if (종류 === '로그인') { opus로그인실패.push(계정); 첫opus로그인 ??= e; if (여럿) 알리기(`Claude 로그인 막힘(${계정.이름}) — 다음 구독 계정으로 넘어간다`); continue; }
        throw e;
      }
    }
  }
  // 3) 무료 API 크레딧 — Fable만 강제한 실행(--모델 claude-fable-5-2 · 환경변수)은 넘기지 않는다
  const API허용 = cfg.모델 === CLAUDE검수.대체모델 || (!cfg.직접지정 && !cfg.환경바꿈);
  if (!API길 || !API허용) throw 비생략한도오류(끝한도);
  // Opus 단계에 로그인 실패가 섞였거나 Opus 한도를 확인한 계정이 없으면 그 계정의 몫을 모른다 — 무료 API로 넘기지 않고 로그인 오류를 그대로 보인다
  if (opus단계 && (opus한도계정.length === 0 || opus로그인실패.length > 0)) {
    알리기(`Claude ${CLAUDE검수.대체모델} 단계에서 로그인으로 막힌 계정(${opus로그인실패.map(a => a.이름).join(', ') || '없음'})이 있어 몫을 다 확인하지 못했다 — 무료 API 크레딧으로 넘기지 않는다`);
    throw 첫opus로그인 || 비생략한도오류(끝한도);
  }
  if (!계정전체확인) {
    throw 비생략한도오류(끝한도, 'Claude 구독 계정을 모두 확인하지 못해(계정 돌림 꺼짐 · 구독 폴더를 못 읽음) 무료 API 크레딧으로 넘기지 않았다');
  }
  if (API길.실패) {
    if (API길.모두소진 === true) throw new Error(`${CLAUDE한도생략문장} — 이 실행에서 앞서 확인(${API길.까닭})`);
    throw 비생략한도오류(끝한도, `무료 API 크레딧 길은 이 실행에서 앞서 답을 받지 못해 다시 타지 않았다(${API길.까닭})`);
  }
  알리기(`Claude 로그인된 구독 계정 ${한도계정.length}개가 모두 한도 — 무료 Claude API 크레딧(${CLAUDE검수.대체모델} · 결제 수단 없는 키)으로 받아 본다`);
  try {
    return await API부르기({ prompt, schema, timeoutMs, 알리기, 추론: cfg.추론 });
  } catch (e) {
    // 생략 증거는 클로드구독계정.js가 「무료 키가 있고 모두 크레딧 소진 · 만료 · 한도」를 확인해 세운 모두소진만 믿는다(코드만으로는 세지 않는다)
    const 모두소진 = e?.모두소진 === true;
    const 까닭 = String(e?.message ?? e).slice(0, 200);
    API길.실패 = true; API길.까닭 = 까닭; API길.모두소진 = 모두소진;
    if (모두소진) throw new Error(`${CLAUDE한도생략문장} — 구독 ${한도계정.length}개 한도 · 무료 API: ${까닭}`);
    throw Object.assign(비생략한도오류(끝한도, `무료 API 크레딧 길도 답을 받지 못했다(${까닭})`), { invocationStarted: e?.invocationStarted ?? false });
  }
}
/** 무료 Claude API 크레딧 길 — tools/lib/클로드구독계정.js의 클로드무료API검수(결제 수단 없는 키만)로 보내 JSON 답을 확인한다.
 *  추론 수준은 API 요청에 싣지 않으므로 결과의 수준은 'API 기본'으로, 바란 추론은 API크레딧.요청추론으로 남긴다. */
export async function CLAUDE_API부르기({ prompt, schema, timeoutMs = CLAUDE제한분 * 60_000, 알리기 = () => {}, 추론 = null, 부르기 = 클로드무료API검수 } = {}) {
  const r = await 부르기({ prompt, schema, model: CLAUDE검수.대체모델, timeoutMs, 추론, 용도: 'claude-review-fallback', 알림: 알리기 });
  let 답;
  try { 답 = 페이블답읽기(r.text); } catch (e) { throw Object.assign(new Error(`무료 API 크레딧 답을 JSON으로 읽지 못했다(${r.키이름}) — ${e.message}`), { invocationStarted: true, selectedModel: r.selectedModel }); }
  if (!답 || typeof 답 !== 'object') throw Object.assign(new Error(`무료 API 크레딧 답이 JSON 객체가 아니다(${r.키이름})`), { invocationStarted: true, selectedModel: r.selectedModel });
  return { text: JSON.stringify(답), selectedModel: r.selectedModel, usage: r.usage, invocationStarted: true, 수준: 'API 기본',
    API크레딧: { 조직: r.키이름, 어림USD: r.추정USD ?? 0, 정산: r.추정USD != null, 추론미지정: true, ...(추론 ? { 요청추론: 추론 } : {}) } };
}

// ── 보내기 ─────────────────────────────────────────────────────────
// 검수자마다 결과 파일 앞머리·지적 번호 앞머리·모델·수준만 다르고, 묶음 고르기·입력 SHA·답 대조·앞 답 지키기·막히면 멈추기는 같다.
// 막힘말은 그 묶음 정책의 대체 순서를 따른다 — Claude 백엔드는 GPT → 아르곤 → Fable, 화면은 아르곤 → Fable.
const 페이블할것 = 목록 => (목록?.갈래 === '델타' ? `Fable(fable.md → 페이블받기 ${목록.이름})` : `Fable(페이블 ${목록?.이름 ?? '<이름>'})`);
export const 검수자들 = {
  아르곤: { 출처: '아르곤', 번호앞: '', 모델: ARGON.model, 기본수준: 종류 => 기본수준[종류], 제한분: 수준 => 제한분[수준], 몫: 몫읽기,
    수준검사: 수준 => { if (!제한분[수준]) throw new Error(`--수준은 high·medium·low 가운데 하나(받음 ${수준})`); },
    막힘말: (목록, r) => (핵심백엔드정책(목록?.정책) && 목록?.갈래 !== '델타'
      ? `핵심 백엔드의 필수 카본 검수가 막혔다 — 핵심 등급은 카본 한도 생략이나 타 모델 대체로 통과하지 않는다. 한도 복구·로그인 해소 뒤 카본 ${목록.이름} --다시 로 보낸다`
      : 일상백엔드정책(목록?.정책) && 목록?.정책?.작성자 === 'Claude'
      ? `일상 백엔드 카본 검수가 막혔다 — 남은 묶음은 보내지 않는다. 무검수 통과는 불가하므로 GPT ${목록.이름} 또는 카본 한도 복구 뒤 다시 보낸다`
      : 일상백엔드정책(목록?.정책) && 목록?.정책?.작성자 === 'GPT'
      ? `일상 백엔드 카본 검수가 막혔다 — 남은 묶음은 보내지 않는다. 무검수 통과는 불가하므로 Claude ${목록.이름}(Opus 5.6) 또는 카본 한도 복구 뒤 다시 보낸다`
      : ARGON한도생략증거(r?.차단증거) && 목록?.종류 === '백엔드' && 목록?.갈래 !== '델타' && 네온작성정책(목록?.정책)
      ? '카본 전 계정이 한도(0%)로 확인됐다 — 남은 묶음은 보내지 않는다. 이 고리의 카본 몫은 생략(한도 없음)으로 적었다(타사 검수 자리는 그대로 받는다)'
      : 목록?.갈래 === '델타' && (네온작성정책(목록?.정책) || 핵심백엔드정책(목록?.정책)) && 목록?.종류 === '백엔드'
      ? `카본이 한도·로그인으로 막혔다 — 남은 묶음은 보내지 않는다. 카본 지적의 재검수는 한도 생략으로 닫히지 않으므로 타사 대리 검수자(${대신할검수자(목록.정책, '아르곤').slice(1).join(' → ')})로 검증한다`
      : 네온작성정책(목록?.정책) && 목록?.종류 === '백엔드' && 목록?.갈래 !== '델타'
      ? `카본이 ${r?.차단증거?.종류 === '로그인' ? '로그인' : '단일 계정 한도'}으로 막혔다 — 남은 묶음은 보내지 않는다. 네온 작성 백엔드 초기 고리의 카본 로그인·단일 계정 한도는 Fable · GPT · Claude로 대신하지 않는다 — 로그인을 고치거나 잔여 계정을 확인한 뒤 카본 ${목록.이름} --다시 로 보낸다`
      : GPT자리대체정책(목록?.정책)
      ? `아르곤이 한도·로그인으로 막혔다 — 남은 묶음은 보내지 않는다. GPT 작성 묶음(정책 판 7부터)에서 아르곤은 GPT가 막혔을 때 GPT 자리를 대신하는 검수자다 — GPT가 이 묶음을 끝까지 읽었으면 GPT 자리는 채워졌고, 아니면 GPT ${목록.이름}로 보낸다. 둘 다 막혔거나 아르곤이 낸 지적을 아르곤이 다시 봐야 하면 더 내려가지 않고, 몫이 돌아온 뒤 --다시로 보낸다. Claude 검수는 그대로 받는다`
      // 판 6 · 7 Claude 백엔드의 다시 검수에서 아르곤이 낸 지적을 다시 볼 때는 아직 안 본 GPT가 먼저다(대신할검수자)
      : 목록?.정책 && 목록.갈래 === '델타' && 대신할검수자(목록.정책, '아르곤')[1] === 'GPT'
      ? `카본이 한도·로그인으로 막혔다 — 남은 묶음은 보내지 않는다. GPT가 이 다시 검수를 아직 안 봤으면 GPT ${목록.이름}로, GPT도 막혔으면 ${페이블할것(목록)}로 대신하고, 끝 보고에 그렇게 적는다`
      : '카본이 한도·로그인으로 막혔다 — 남은 묶음은 보내지 않는다. 운영 원칙대로 다른 경로를 찾지 않는다 — 화면은 Fable 최종 검수로 가고, 백엔드(GPT가 막혀 대신한 검수)는 Fable 검수로 대신하고 끝 보고에 그렇게 적는다') },
  GPT: { 출처: 'GPT', 번호앞: 'G', 모델: GPT검수.모델, 기본수준: () => GPT검수.추론, 제한분: () => GPT제한분, 몫: GPT몫읽기, 설정: (수준, 모델, 옵션) => GPT검수설정(수준, 옵션), 설정글: GPT설정글,
    수준검사: 수준 => { if (수준 != null && !추론들.includes(수준)) throw new Error(`--수준은 ${추론들.join('·')} 가운데 하나(받음 ${수준}) — 빼면 ${GPT검수.추론}`); },
    막힘말: (목록, r) => (목록?.정책?.아스트라
      ? (한도생략증거(r?.차단증거) || (r?.차단증거?.종류 === '한도' && /몫이 남은 Pro 계정이 없다/.test(String(r?.차단증거?.원문 || '')))
        ? 'GPT 아스트라 필수 검수가 Pro 전 계정 한도(100%)로 막혔다 — 아스트라 필수 묶음은 무료 API 폴백이나 한도 생략으로 통과하지 않는다. Pro 한도 초기화 후 다시 실행한다'
        : `GPT 아스트라 필수 검수가 ${r?.차단증거?.종류 === '로그인' ? '로그인' : '단일 계정 한도'}으로 막혔다 — 아스트라 필수 묶음은 Fable · 카본으로 대신하지 않는다. 로그인이나 잔여 계정을 확인한 뒤 GPT ${목록.이름} --다시 로 다시 실행한다`)
      : 네온일상백엔드정책(목록?.정책)
      ? `네온 작성 일상 백엔드의 GPT 검수가 막혔다 — 남은 묶음은 보내지 않는다. 같은 회사(카본) 단독 통과는 불가하므로 타사 Claude ${목록.이름}(Opus 5.6) 검수로 대신한다`
      : 일상백엔드정책(목록?.정책) && 목록?.정책?.작성자 === 'Claude'
      ? `일상 백엔드의 GPT 검수가 막혔다 — 남은 묶음은 보내지 않는다. 무검수 통과는 불가하므로 카본 ${목록.이름} 검수로 대신한다`
      : 한도생략증거(r?.차단증거)
      ? (카본작성금지정책(목록?.정책) && 목록?.종류 === '화면' && 목록?.정책?.페이블생략 && 목록?.갈래 !== '델타'
        ? `GPT가 한도로 막혔다(몫이 남은 Pro 계정 없음) — 남은 묶음은 보내지 않는다. 카본 직접 작성 Fable 생략 화면은 GPT 한도 생략으로 닫지 않으므로 ${페이블할것(목록)}로 대신한다`
        : 목록?.갈래 === '델타' && (네온작성정책(목록?.정책) || 카본작성금지정책(목록?.정책))
        ? `GPT가 한도로 막혔다(몫이 남은 Pro 계정 없음) — 남은 묶음은 보내지 않는다. 판 10 다시 검수의 GPT 지적은 무검수 자동 닫힘이 불가하므로 대리 검수자(${네온작성정책(목록?.정책) ? (목록.종류 === '화면' ? 'Fable · 카본 · Claude' : 'Claude · 카본') : (목록.종류 === '화면' ? 'Fable · Claude' : 'Claude')})가 고친 diff와 targets를 검증해야 한다`
        : `GPT가 한도로 막혔다(몫이 남은 Pro 계정 없음) — 남은 묶음은 보내지 않는다. 이 고리의 GPT 검수는 생략(한도 없음)으로 적었다 — 카본 · Fable이 대신 보지 않고, 몫이 돌아와도 다시 돌리지 않는다${네온작성정책(목록?.정책) ? (목록.종류 === '화면' ? '. 카본·Fable 검수는 그대로 받는다' : '. Claude·카본 자리는 그대로 받는다') : 카본작성금지정책(목록?.정책) ? (목록.종류 === '화면' ? '. Fable 최종 검수는 그대로 받는다' : '. Claude 자리는 그대로 받는다') : 목록?.정책?.작성자 === 'Gemini' ? (목록.종류 === '화면' ? '. Fable 최종 검수는 그대로 받는다' : '. Claude 자리는 그대로 받는다') : GPT자리대체정책(목록?.정책) ? '. Claude 자리는 그대로 받는다' : ''}`)
      : 카본검수금지인가(목록?.정책)
      ? (r?.차단증거?.종류 === '로그인'
        ? (목록.종류 === '화면'
          ? `GPT가 로그인으로 막혔다 — 남은 묶음은 보내지 않는다. ${카본작성금지정책(목록?.정책) ? '카본 직접 작성' : 'Gemini 작성'} 화면은 카본으로 대신하지 않고 ${페이블할것(목록)}로 대신한다`
          : `GPT가 로그인으로 막혔다 — 남은 묶음은 보내지 않는다. ${카본작성금지정책(목록?.정책) ? '카본 직접 작성' : 'Gemini 작성'} 백엔드는 카본으로 대신하지 않는다 — 로그인을 고친 뒤 --다시로 보낸다. Claude 자리는 그대로 받는다`)
        : `GPT가 단일 계정 한도로 막혔다(몫이 남은 Pro 계정이 남아 있어 생략 조건이 아니다) — 남은 묶음은 보내지 않는다. Fable·카본으로 대신하지 않고 몫이 남은 계정으로 다시 GPT ${목록.이름} --다시 로 보낸다`)
      : 네온작성정책(목록?.정책)
      ? (목록.종류 === '화면'
        ? `GPT가 막혔다 — 남은 묶음은 보내지 않는다. 네온 작성 화면은 카본 · ${페이블할것(목록)}로 진행한다`
        : `GPT가 막혔다 — 남은 묶음은 보내지 않는다. 로그인이나 단일 계정 한도를 해소한 뒤 GPT ${목록.이름} --다시 로 보낸다. Claude · 카본 자리는 그대로 받는다`)
      : GPT자리대체정책(목록?.정책)
      ? `GPT가 한도·로그인으로 막혔다 — 남은 묶음은 보내지 않는다. GPT 작성 묶음(정책 판 7부터)이라 카본이 GPT 자리를 대신한다(카본 ${목록.이름} — 모든 묶음을 끝까지). 카본도 막히면 더 내려가지 않고, 몫이 돌아온 뒤 --다시로 보낸다. Claude 검수는 그대로 받는다. 끝 보고에 대신한 것을 적고, 올리기와 끝 보고 전에 GPT 몫을 다시 읽어 풀렸으면 GPT 확인까지 받는다`
      : 'GPT가 한도·로그인으로 막혔다 — 남은 묶음은 보내지 않는다. 아르곤으로 대신하고(아르곤 <이름>, 아르곤도 막히면 Fable), 끝 보고에 그렇게 적는다') },
  Claude: { 출처: 'Claude', 번호앞: 'C', 모델: CLAUDE검수.모델, 기본수준: () => CLAUDE검수.추론, 제한분: () => CLAUDE제한분, 몫: async () => null, 설정: (수준, 모델, 옵션) => CLAUDE검수설정(수준, 모델, 옵션), 설정글: CLAUDE설정글,
    수준검사: 수준 => { if (수준 != null && !CLAUDE추론들.includes(수준)) throw new Error(`--수준은 ${CLAUDE추론들.join('·')} 가운데 하나(받음 ${수준}) — 빼면 ${CLAUDE검수.추론}`); },
    막힘말: (목록, r) => (핵심백엔드정책(목록?.정책)
      ? '핵심 백엔드의 필수 Claude(Fable 5.2) 검수가 한도·로그인으로 막혔다 — 핵심 등급은 한도 생략으로 통과하지 않는다. 다른 구독 계정으로 전환하거나 한도 복구 뒤 --다시로 보낸다'
      : 일상백엔드정책(목록?.정책)
      ? `일상 백엔드의 Claude(Opus 5.6) 검수가 한도·로그인으로 막혔다 — 남은 묶음은 보내지 않는다. ${목록?.정책?.작성자 === 'GPT' ? `카본 ${목록.이름}으로` : `GPT ${목록.이름}으로`} 대신하고(무검수 통과 불가), 모두 막히면 한쪽 몫이 돌아온 뒤 다시 보낸다`
      : CLAUDE한도생략증거(r?.차단증거)
      ? 'Claude 구독 계정과 무료 API 크레딧이 모두 바닥났다 — 남은 묶음은 보내지 않는다. 이 고리의 Claude 검수는 생략(한도 없음)으로 적었다'
      : 목록?.정책?.작성자 === 'Gemini' && 목록.종류 === '화면'
      ? `Claude가 한도·로그인으로 막혔다 — 남은 묶음은 보내지 않는다. ${페이블할것(목록)}로 대신한다(카본 불가)`
      : 'Claude가 한도·로그인으로 막혔다 — 남은 묶음은 보내지 않는다. 다른 Claude 구독 계정으로 전환하거나 로그인을 고친 뒤 --다시로 보낸다(카본 대체 없음)') },
};

export function 아르곤보내기(폴더, 목록, o = {}) { return 검수보내기('아르곤', 폴더, 목록, o); }

/** 카본 call — 통로가 웹이면 Gemini Ultra 웹 카본에 먼저 보내고, 웹이 막힌 묶음만 agy로 한 번 보낸다(12-16). 웹 답은 agy 답과 같은 꼴({ text, selectedModel }).
 *  자리보기(백엔드 묶음)가 false를 주면 그 묶음은 agy에 먼저 보낸다 — 웹 자리가 찬 때 세션이 기다리지 않게. agy가 한도 · 로그인으로 막히면
 *  (12-16 13:37 이 PC agy 계정 대부분이 한도) 그 묶음을 버리지 않고 웹 줄에 서서 기다린다.
 *  자리보기가 「스튜디오」를 주면(12-17 100KB 넘는 백엔드 의뢰서, 12-18부터 그림 없는 의뢰서 — 카본자리보기만들기) AI 스튜디오 놀이터 카본에 먼저 보내고,
 *  못 받으면 agy, agy도 막히면 웹 줄이다. */
export function 카본부르기만들기({ 통로, agy부르기, 웹부르기, 스튜디오부르기 = null, 그림들 = [], 알리기 = () => {}, 자리보기 = null }) {
  if (통로 !== '웹') return agy부르기;
  return async (a) => {
    // 자리보기(a): true면 웹, 「스튜디오」면 스튜디오 먼저, false나 까닭 글이면 agy 먼저(그 agy가 한도 · 로그인으로 막히면 웹 줄에 선다)
    const 판정 = typeof 자리보기 === 'function' ? 자리보기(a) : true;
    let 스튜디오막힘 = '';
    if (판정 === '스튜디오' && typeof 스튜디오부르기 === 'function') {
      try {
        const r = await 스튜디오부르기({ ...a, 알리기 });
        알리기(`카본 AI 스튜디오로 받음(agy 몫을 쓰지 않음)${r?.방 ? ` · ${r.방}` : ''}`);
        return r;
      } catch (e) { 스튜디오막힘 = String(e?.message || e).slice(0, 300); }
    }
    if (판정 !== true) {
      const 까닭 = 판정 === '스튜디오'
        ? `카본 AI 스튜디오${스튜디오막힘 ? `가 막혀(${스튜디오막힘})` : ' 길이 없어'}`
        : typeof 판정 === 'string' && 판정 ? 판정 : '카본 웹 자리가 차 있어(ego 자리 · gemini 줄)';
      알리기(`${까닭} 이 묶음은 agy로 먼저 보낸다`);
      try { return await agy부르기(a); } catch (e) {
        const 증거 = 막힘증거('아르곤', String(e?.message || e));
        if (!증거) throw e;
        알리기(`agy도 ${증거.종류}로 막혀 웹 줄에 서서 기다린다`);
      }
    }
    try {
      const r = await 웹부르기({ ...a, 그림들, 알리기 });
      알리기(`카본 웹으로 받음(agy 몫을 쓰지 않음)${r?.방 ? ` · ${r.방}` : ''}`);
      return r;
    } catch (e) {
      알리기(`카본 웹이 막혀 이 묶음만 agy로 보낸다 — ${String(e?.message || e).slice(0, 300)}`);
      return agy부르기(a);
    }
  };
}

/** 카본 묶음을 어디로 먼저 보낼지 — 카본부르기만들기에 넘길 자리보기와 처음에 알릴 한 줄을 돌려준다({ 자리보기, 알림 }, 자리보기가 null이면 웹 줄에 바로 선다).
 *  12-18 유호님 「옮겨 줘」: 그림을 붙이지 않는 의뢰서는 크기와 상관없이 AI 스튜디오 놀이터 카본이 먼저 받는다. 그날 0~11시 Gemini 앱에 글만 보낸
 *  검수 의뢰 31건은 67번 보내 22건만 끝내 받았고(첫 번에 17건, 실패는 대부분 「Gemini 오류」), 같은 때 AI 스튜디오로 간 검수 의뢰 19건은 23번 보내
 *  모두 받았다(첫 번에 15건). 의뢰서는 공개 저장소의 변경이라 공개 자료다(AI 스튜디오 무료 등급은 프롬프트가 검토 · 학습에 쓰일 수 있다).
 *   - --통로 스튜디오: 늘 스튜디오 먼저(줄 자리가 차 있어도 기다린다).
 *   - 통로가 agy(2027-01-03까지의 기본 — 카본웹부르기.js 통로고르기)이거나 손으로 --통로 웹을 줬으면 null(손으로 준 웹은 웹 줄에서 기다린다).
 *   - 후 캡처 그림이 붙는 화면 묶음: null — 그림을 보는 Gemini 앱이 받는다.
 *   - 후 캡처가 없는 화면 묶음: 늘 스튜디오 먼저(화면 묶음은 원래 웹 줄을 기다렸다).
 *   - 백엔드 묶음: 의뢰서가 100KB를 넘으면 늘 스튜디오(12-17), 그 밖은 gemini 줄 자리가 있으면 스튜디오, 없으면 까닭 글을 줘 agy에 먼저 보낸다
 *     (줄을 기다리느라 세션의 올리기가 늦지 않게 — 12-16부터의 규칙 그대로). 자리있나는 묶음마다 부르고, 100KB 넘는 묶음에는 부르지 않는다. */
export function 카본자리보기만들기({ 통로, 종류, 손통로 = '', 그림수 = 0, 자리있나 = () => true } = {}) {
  const 손 = String(손통로 || '').trim();
  const 뒤 = '못 받으면 그 묶음만 agy, agy도 막히면 Gemini 앱 줄';
  if (/^(스튜디오|studio)$/i.test(손)) return { 자리보기: () => '스튜디오', 알림: `카본 통로: AI 스튜디오 놀이터 카본 먼저(${뒤})` };
  if (통로 !== '웹') return { 자리보기: null, 알림: Number(그림수) > 0 ? `카본 통로: agy 터미널(후 캡처 그림 ${그림수}장을 직접 열어 본다)` : '' };
  if (손) return { 자리보기: null, 알림: '카본 통로: Gemini Ultra 웹 여덟 줄(막히면 그 묶음만 agy)' };
  if (Number(그림수) > 0) return { 자리보기: null, 알림: `카본 통로: Gemini Ultra 웹 여덟 줄(후 캡처 그림 ${그림수}장을 붙인다, 막히면 그 묶음만 agy)` };
  if (종류 === '백엔드') {
    return {
      자리보기: (a) => ((Buffer.byteLength(String(a?.prompt || ''), 'utf8') > 100_000 || 자리있나() === true) ? '스튜디오' : '카본 웹 자리가 차 있어(ego 자리 · gemini 줄)'),
      알림: `카본 통로: 그림 없는 의뢰서라 AI 스튜디오 놀이터 카본 먼저(100KB 이하는 gemini 줄 자리가 차 있으면 agy 먼저, ${뒤})`,
    };
  }
  if (종류 === '화면') return { 자리보기: () => '스튜디오', 알림: `카본 통로: 후 캡처 그림이 없어 AI 스튜디오 놀이터 카본 먼저(${뒤})` };
  return { 자리보기: null, 알림: '카본 통로: Gemini Ultra 웹 여덟 줄(막히면 그 묶음만 agy)' };
}

/** agy에 보낼 의뢰에 화면 「후」 캡처를 붙인다(12-24) — 웹이 그림과 함께 주는 말(카본웹부르기.js 검수웹부르기)과 어느 그림이 어느 화면인지를 의뢰서 앞에 적는다.
 *  그림은 제미나이구독호출.js가 그 호출의 빈 방에 같은 이름(그림1.png …)으로 베껴 열게 한다. 그림이 없으면 의뢰 그대로다. */
export function agy의뢰만들기(a, 그림들 = [], 폴더 = '') {
  if (!그림들.length) return a;
  const 이름들 = require('./lib/제미나이구독호출.js').그림이름들(그림들);
  const 표 = 그림들.map((p, i) => `- ${이름들[i]}: ${path.relative(path.resolve(폴더), p).split(path.sep).join('/')}`).join('\n');
  return { ...a, 그림들, prompt: `그림 ${그림들.length}장은 아래 의뢰서 화면 항목의 「후」 캡처(바뀐 뒤 화면)다. 글로 적힌 넘침 · 오류와 함께 실제 화면을 눈으로 보고 판단하라.\n${표}\n\n${a.prompt}` };
}

/** 카본에 붙일 화면 「후」 캡처(웹 · agy) → { 그림들: 경로들, 빠짐: 목록에는 있는데 못 여는 그림 } — 화면마다 가장 넓은 폭을 먼저, 자리가 남으면 가장 좁은 폭을, 모두 넷까지.
 *  붙일 차례인 그림이 묶음 폴더에 없거나 폴더 밖이면 빠짐이다. 부르는 쪽은 보내지 않고 멈춘다 — 글만 보내면 못 본 화면이 통과한다(12-25). */
export function 후캡처고르기(폴더, 목록, 최대 = 4) {
  const 장들 = [...(목록?.화면?.장들 || []), ...(목록?.가져온캡처?.장들 || [])]
    .filter(x => x && x.판 === '후' && typeof x.그림 === 'string' && /\.(png|jpe?g|webp)$/i.test(x.그림));
  const 뿌리 = path.resolve(폴더);
  const 화면들 = [...new Set(장들.map(x => x.이름))];
  const 폭순 = 이름 => 장들.filter(x => x.이름 === 이름).sort((a, b) => Number(b.기기) - Number(a.기기));
  const 그림들 = [], 빠짐 = [];
  for (const 차례 of ['넓은', '좁은']) {
    for (const 이름 of 화면들) {
      const 줄 = 폭순(이름);
      const x = 차례 === '넓은' ? 줄[0] : 줄.length > 1 ? 줄[줄.length - 1] : null;
      const p = x && path.resolve(뿌리, x.그림);
      if (!p || 그림들.includes(p) || 그림들.length >= 최대) continue;
      if (p.startsWith(뿌리 + path.sep) && fs.existsSync(p)) 그림들.push(p);
      else 빠짐.push(x.그림);
    }
  }
  return { 그림들, 빠짐 };
}
export function GPT보내기(폴더, 목록, o = {}) { return 검수보내기('GPT', 폴더, 목록, o); }
export function Claude보내기(폴더, 목록, o = {}) { return 검수보내기('Claude', 폴더, 목록, o); }

export async function 검수보내기(누구, 폴더, 목록, { 수준, 모델 = null, 아스트라 = false, 고른 = null, 다시 = false, call, 몫, 전체몫읽기 = null, 알리기 = () => {}, 시도기록 = null } = {}) {
  const 자 = 검수자들[누구];
  if (!자) throw new Error(`모르는 검수자: ${누구}`);
  if (누구 === '아르곤' && 카본검수금지인가(목록?.정책)) {
    throw new Error(카본작성금지정책(목록?.정책)
      ? '카본 직접 작성 묶음(판 10)은 같은 모델 자기 검수를 하지 않는다 — GPT · Claude를 쓴다'
      : 'Gemini 작성 묶음(판 9)은 같은 회사 모델(카본)로 검수하지 않는다 — GPT · Claude를 쓴다');
  }
  const 아스트라요청 = 누구 === 'GPT' && Boolean(아스트라 || 목록?.정책?.아스트라);
  const 일상클로드 = 누구 === 'Claude' && 일상백엔드정책(목록?.정책);
  const 핵심클로드 = 누구 === 'Claude' && 핵심백엔드정책(목록?.정책);
  // GPT · Claude처럼 자.설정이 있는 검수자는 수준 미지정 시 null을 넘겨 기본 추론(일상 high · 봉인 xhigh)을 고른다.
  const 요청수준 = 자.설정 ? (수준 ?? null) : (수준 === undefined ? 자.기본수준(목록.종류) : 수준);
  자.수준검사(요청수준);
  // GPT · Claude: 부를 모델·추론을 여기서 한 번 정해 보내기 안내·call 인자·성공·실패 결과에 같이 쓴다. 설정이 이름 꼴이 아니면
  // 표시·결과를 하나도 쓰지 않고 여기서 멈춘다 — 부르지 않은 모델을 부른 것처럼 남기지 않게. 아르곤은 설정이 없어 그대로다.
  const 설정 = 자.설정 ? 자.설정(요청수준, 모델, { 아스트라: 아스트라요청, 일상백엔드: 일상클로드, 핵심백엔드: 핵심클로드 }) : null;
  수준 = 설정 ? 설정.추론 : 요청수준;
  // 핵심 봉인은 플래그·정책(설정.아스트라)으로만 켠다 — 일상 정본도 gpt-6.3-astra · high라 모델 이름만으로 봉인을 걸면 일상 검수가 막힌다(2026-12-12).
  const 아스트라켜짐 = 누구 === 'GPT' && Boolean(아스트라요청 || 설정?.아스트라 === true);
  if (누구 === 'GPT' && 아스트라켜짐 && !아스트라봉인충족인가(설정?.모델, 수준)) {
    throw new Error(`아스트라 검수는 ${GPT아스트라검수.모델} 추론 xhigh 이상만 허용한다(xhigh · max · ultra, 받음: ${설정?.모델}-${수준}) — 어느 모델도 부르지 않았다`);
  }
  const 부를모델 = 설정 ? 설정.모델 : 자.모델;
  const 시간초과추적 = 누구 === 'GPT' && Boolean(설정);
  몫 ||= 자.몫;
  const 결과들 = [], 내표시들 = [], 비울묶음들 = new Set(), 보존묶음들 = new Set();
  try {
  for (const 묶음 of 목록.묶음) {
    if (고른 && !고른.includes(묶음.이름)) continue;
    const 파일 = path.join(폴더, `${자.출처}-${묶음.이름}.json`);
    // 같은 묶음을 다른 프로세스가 보내는 중이면 겹쳐 보내지 않는다
    const 표시 = 보내는중파일(폴더, 자.출처, 묶음.이름);
    const 남의표시 = 살아있는표시(표시);
    if (남의표시) { 알리기(`${자.출처} 묶음 ${묶음.이름}: 다른 프로세스(pid ${남의표시.pid})가 ${남의표시.보낸때}부터 보내는 중 — 건너뜀`); continue; }
    const 앞결과 = fs.existsSync(파일) ? readJson(파일) : null;
    // 결과가 있는 묶음은 사람이 고를 때만 다시 보낸다: 읽음은 --다시, 잘림·덜 읽음·실패는 --다시나 --묶음으로 고른 것만.
    // 아스트라 자동 재전송은 앞 결과가 쓸 만한 답(읽음·덜 읽음)인데 아스트라 검증을 못 넘는 경우로만 좁혀 실패·시간 초과 무한 재전송을 막는다(CC4).
    const 앞아스트라무효 = 누구 === 'GPT' && 아스트라켜짐 && 쓸만한가(앞결과) && Boolean(아스트라응답위반사유(앞결과));
    const 앞아스트라한도 = 누구 === 'GPT' && 아스트라한도오류인가(앞결과);
    if (앞결과 && 앞결과.상태 !== '막힘' && !앞아스트라한도 && !다시 && !앞아스트라무효 && !(앞결과.상태 !== '읽음' && 고른)) {
      알리기(`묶음 ${묶음.이름}: 이미 ${앞결과.상태} — 건너뜀(다시 보내려면 ${앞결과.상태 === '읽음' ? '--다시' : `--묶음 ${묶음.이름} 또는 --다시`})`);
      결과들.push(앞결과);
      // GB5: 건너뛴 묶음은 지적표를 다시 쓰지 않는다 — 재확인 · 한계 승인 이력을 지우지 않는다.
      // GA1: 다만 결과 파일에는 지적이 있는데 지적표에 쓰기 전에 끊겨 빠졌으면 보존하지 않고 아래에서 다시 넣는다(같은 위치 · 인용 · 문제의 처리는 검수자지적넣기가 잇는다).
      if (!쓸만한가(앞결과) || 지적표반영됨(지적표읽기(폴더), 자.출처, 묶음.이름, 답지적들(목록, 앞결과.답))) 보존묶음들.add(묶음.이름);
      else 알리기(`묶음 ${묶음.이름}: 결과 파일의 지적이 지적표에 빠져 있어 다시 넣는다(다시 부르지 않음)`);
      continue;
    }
    const 입력 = fs.readFileSync(path.join(폴더, 묶음.파일));
    const 입력sha = sha(입력);
    if (입력sha !== 묶음.sha256) throw new Error(`묶음 ${묶음.이름}이 준비 뒤 바뀌었다(입력 SHA ${입력sha.slice(0, 12)} ≠ ${묶음.sha256.slice(0, 12)}) — 새 이름으로 준비를 다시 한다`);
    // GPT만: 이 묶음 · 이 입력에서 기본 모델이 시간 초과로 끝난 횟수(앞 결과에 쌓인 값)
    const 앞초과 = 시간초과추적 && 앞결과?.입력sha256 === 입력sha && Number.isInteger(앞결과.기본시간초과) ? 앞결과.기본시간초과 : 0;
    // 답을 기다리는 동안 집계가 이 묶음을 「안 보냄」으로 보고 관문에서 빼지 않게 표시를 남긴다.
    // 몫을 읽기 전에 배타로 잡고, 결과 파일과 지적표에 다 넣은 뒤 바깥 finally에서 내 것만 지운다.
    const 시작 = Date.now();
    const 내표시 = { 묶음: 묶음.이름, pid: process.pid, 표: crypto.randomUUID(), 보낸때: new Date(시작).toISOString() };
    if (!표시잡기(폴더, 표시, 내표시)) { 알리기(`${자.출처} 묶음 ${묶음.이름}: 그새 다른 프로세스가 보내기 시작했다 — 건너뜀`); continue; }
    내표시들.push([표시, 내표시.표]);
    let 앞몫 = await 몫();
    let 기록 = null, 오류 = null, 답 = null, 부른모델 = null, 호출시작 = false, 부른몫 = null;
    if (앞몫?.주간 === 0) 오류 = `주간 몫이 다 찼다(초기화 ${앞몫.주간초기화 || '?'}) — limit remaining 0`;
    else {
      알리기(`${자.출처} 묶음 ${묶음.이름} 보냄 · ${설정 && 자.설정글 ? 자.설정글(설정) : 수준 || '설정 그대로'} · ${Math.round(입력.length / 1024)}KB · 항목 ${묶음.항목.length}개${앞몫 ? ` · 주간 몫 ${퍼(앞몫.주간)}` : ''}`);
      try { 기록 = await call({ model: 부를모델, thinking: 수준, prompt: 입력.toString('utf8'), schema: 목록.갈래 === '델타' ? 다시답꼴 : 답꼴, timeoutMs: 자.제한분(수준) * 60_000, ...(설정 ? { 설정 } : {}) }); 부른몫 = 기록?.몫 || null; }
      catch (e) {
        // GPT: API 크레딧 길의 오류 글에는 가려진 키 조각 · 조직 ID가 섞여 온다 — 결과의 오류 · 실패원문 · 차단증거 · 알림에 남기기 전에 지운다
        오류 = 누구 === 'GPT' ? 오픈AI가리기(e.message) : e.message;
        부른몫 = e?.몫 || null;
        if (설정) {
          if (typeof e?.selectedModel === 'string') 부른모델 = e.selectedModel;
          호출시작 = typeof e?.invocationStarted === 'boolean' ? e.invocationStarted : 부른모델 ? true : null;
        }
      }
      if (설정 && 기록) 호출시작 = typeof 기록.invocationStarted === 'boolean' ? 기록.invocationStarted : 기록.selectedModel ? true : null;
      if (기록) { try { 답 = JSON.parse(기록.text); } catch { 오류 = '답이 JSON이 아니다'; } }
    }
    // call이 몫을 주면(GPT골라부르기 — 계정을 call 안에서 고른다) 앞 몫 · 뒤 몫 · 차단증거를 모두 그 값으로 쓴다.
    // 판정기가 저장된 몫.앞으로 증거를 다시 계산해 대조하므로 증거에 넘기는 앞 몫과 저장하는 몫.앞은 같아야 한다.
    if (부른몫) 앞몫 = 부른몫.앞 ?? null;
    let 아르곤부가 = null;
    if (누구 === '아르곤' && !답 && 오류) {
      const 기본증거 = 막힘증거(누구, 오류, 앞몫);
      if (기본증거?.종류 === '한도' && typeof 전체몫읽기 === 'function') {
        try {
          const 점검 = await 전체몫읽기();
          const 시작시각 = new Date(시작).toISOString();
          if (아르곤전원한도인가(점검) && 아르곤확인시각유효({ 보낸때: 시작시각, 차단증거: { 계정점검: 점검 } })) {
            오류 = `${ARGON한도생략문장} (${오류.slice(0, 200)})`;
            아르곤부가 = { 자동점검: true, 계정점검: 점검 };
          }
        } catch { /* 전체 점검 실패 시 단일 한도로 유지 — 생략으로 올리지 않는다 */ }
      }
    }
    const 차단증거 = 막힘증거(누구, 오류, 앞몫, 아르곤부가);
    const 대조 = 답 ? 답대조(묶음, 답) : { 상태: 차단증거 ? '막힘' : '실패', 표식맞음: false, 빠진항목: [] };
    // 호출 전 실패는 모델 null·호출시작 false로 남기고 예정값은 모델설정에만 둔다. 시작 정보를 주지 않는 가짜·옛 call은 null(미확인)이다.
    // Claude 무료 API 길은 추론 수준을 요청에 싣지 않는다 — 실제로 적용된 값('API 기본')을 수준 칸에 적는다(바란 값은 API크레딧.요청추론)
    const 결과모델 = 설정 && 호출시작 === false ? null : 기록?.selectedModel || 부른모델 || (부를모델 ? `${부를모델}-${수준}` : 자.출처);
    const 결과수준 = 누구 === 'Claude' && 기록?.API크레딧?.추론미지정 ? 'API 기본' : (누구 === 'GPT' && typeof 기록?.수준 === 'string' && 기록.수준 ? 기록.수준 : 수준);
    if (누구 === 'GPT' && 답) {
      // 아스트라 봉인 묶음 · 명시적 --아스트라 호출은 단일 허용 검증(아스트라응답위반사유)을, 일상 묶음(GA3)도 저장 전에 같은 입구(GPT아스트라검증위반사유)를 거쳐
      // 강등 · 옛 아스트라 · API 크레딧 응답이 앞의 정상 답 · 지적 · 처리 이력을 덮지 못하게 막는다.
      // 답을 받은 후보라 답 · 원문도 싣는다 — 일상 검증(GA3)이 「답 없는 한도 · 오류 기록」으로 보고 건너뛰지 않게 한다
      const 확인후보 = { 답, 원문: 기록?.text ?? null, 모델: 기록?.selectedModel || 부른모델 || (아스트라켜짐 ? null : 결과모델), 수준: 결과수준, API크레딧: 기록?.API크레딧 || null, 모델확인: 기록?.모델확인, 모델배너: 기록?.모델배너, 모델사건: 기록?.모델사건, ...(설정 ? { 모델설정: 설정 } : {}) };
      const 불일치글 = 아스트라켜짐 ? 아스트라응답위반사유(확인후보) : GPT아스트라검증위반사유(목록, 확인후보);
      if (불일치글) {
        대조.상태 = '실패';
        대조.검증오류 = [...(대조.검증오류 || []), 불일치글];
        오류 = 오류 ? `${오류} · ${불일치글}` : 불일치글;
      }
    }
    const r = { 묶음: 묶음.이름, 입력sha256: 입력sha, 표식: 묶음.표식, 수준: 결과수준, 모델: 누구 === 'GPT' && 아스트라켜짐 && 답 ? (기록?.selectedModel || 부른모델 || null) : 결과모델, ...(설정 ? { 모델설정: 설정, 호출시작 } : {}), ...(기록?.모델확인 ? { 모델확인: 기록.모델확인 } : {}), ...(기록?.모델배너 ? { 모델배너: 기록.모델배너 } : {}), ...(기록?.모델사건 ? { 모델사건: 기록.모델사건 } : {}), 보낸때: new Date(시작).toISOString(),
      초: Math.round((Date.now() - 시작) / 1000), ...대조, 오류, 실패원문: 오류, 원문: 기록?.text ?? null, 차단증거, ...(아르곤부가?.계정점검 ? { 계정점검: 아르곤부가.계정점검 } : {}), usage: 기록?.usage ?? null, 몫: 부른몫 ? { 앞: 앞몫, 뒤: 부른몫.뒤 ?? null } : { 앞: 앞몫, 뒤: 기록 || 오류 ? await 몫() : 앞몫 }, 답,
      // API 크레딧 길로 받은 답: 검수자 표시와 쓴 조직 · 어림 달러는 몫 칸이 아니라 여기에 적는다(몫 칸은 비워 둔다 — 주간 0으로 읽히면 막힘이 된다)
      ...((누구 === 'GPT' || 누구 === 'Claude') && 기록?.API크레딧 ? { 검수자: `${누구}(API 크레딧 · ${기록.API크레딧.조직})`, API크레딧: 기록.API크레딧 } : {}) };
    // 기본 모델(환경 바꿈이 아닌)로 부른 이번 시도가 시간 초과면 하나 더한다. 쓸 만한 답이 오면 0으로 돌아간다.
    if (시간초과추적) r.기본시간초과 = 쓸만한가(r) ? 0 : 앞초과 + (!설정.환경바꿈 && GPT시간초과글.test(오류 || '') ? 1 : 0);
    알리기(`${자.출처} 묶음 ${묶음.이름} · ${r.초}초 · ${r.상태}${r.빠진항목.length ? ` · 빠진 항목 ${r.빠진항목.join(',')}` : ''}${Array.isArray(답?.findings) ? ` · 지적 ${답.findings.length}건` : ''}${오류 ? ` · ${오류.slice(0, 240)}` : ''}${몫글(r.몫)}${r.API크레딧 ? ` · ${r.검수자} 어림 $${Number(r.API크레딧.어림USD).toFixed(2)}${r.API크레딧.정산 ? '' : '(토큰 수 없음 — 예약 어림)'}` : ''}`);
    // 다시 보내는 명령은 남는 결과의 상태를 따른다 — 앞의 「읽음」 답을 지키면 --묶음만으로는 건너뛰니 --다시
    if (시간초과추적 && !쓸만한가(r) && !설정.환경바꿈 && r.기본시간초과 >= GPT시간초과횟수) {
      // 같은 묶음을 또 보내면 또 넘기기 쉬우니 묶음을 나누라고 알린다
      알리기(`${자.출처} 묶음 ${묶음.이름}: 기본 모델이 이 묶음에서 시간 초과로 ${r.기본시간초과}번 끝났다 — 같은 묶음을 또 보내지 말고 준비 --크기를 줄여 묶음을 나눈 뒤 다시 보낸다`);
    }
    // 다시 보낸 답이 못 쓰는 것(잘림·실패·막힘)이거나, 앞 답이 「읽음」인데 새 답이 부분 응답(덜 읽음)이면 입력 SHA가 같은 앞의 유효한 답·원문·사용량·지적을 그대로 두고 이번 시도만 실패들에 적는다(GC1).
    // — 아스트라 봉인 묶음이거나 아스트라 설정으로 받은 앞 답 자체가 단일 허용 검증(아스트라응답위반사유)을 못 넘으면 보존하지 않고 덮어쓰며 지적표도 함께 비운다(CC5 · Q14).
    const 쓸만한앞 = 쓸만한가(앞결과) && 앞결과?.입력sha256 === 입력sha && !(누구 === 'GPT' && Boolean(GPT아스트라검증위반사유(목록, 앞결과)));
    // GA3: 진행 중 묶음의 옛 아스트라(6.2) 응답은 정본이 아니라 통과로 치지 않지만, 6.3 재시도가 실패하거나 부분 응답(덜 읽음)이면 그 원문과 지적 처리 이력을 지우지 않는다.
    const 구아스트라보존 = !쓸만한앞 && 누구 === 'GPT' && 구아스트라보존대상(목록, 앞결과, 입력sha);
    const 새답충분 = 앞결과?.상태 === '읽음' && (쓸만한앞 || 구아스트라보존) ? (쓸만한가(r) && r.상태 === '읽음') : 쓸만한가(r);
    if (!새답충분 && 구아스트라보존) {
      const 둠 = { ...앞결과, 실패들: [...(앞결과.실패들 || []), { 보낸때: r.보낸때, 초: r.초, 수준: 결과수준, 상태: r.상태, 오류: r.오류, 빠진항목: r.빠진항목, ...(r.원문 != null ? { 원문: r.원문 } : {}), ...(r.답 ? { 답: r.답 } : {}), ...(설정 ? { 모델: r.모델, 모델설정: 설정, 호출시작: r.호출시작 } : {}) }] };
      writeJson(파일, 둠);
      알리기(`묶음 ${묶음.이름}: 정본 ${GPT아스트라검수.모델}로 다시 보낸 답이 ${r.상태}라 구 아스트라 응답과 지적·처리 이력을 보존한다(정본 ${GPT아스트라검수.모델} 통과 전까지 배포 불가)`);
      결과들.push(둠);
      보존묶음들.add(묶음.이름);
      시도기록?.push({ 묶음: 묶음.이름, 상태: r.상태, 보존됨: true, 실패: true });
    } else if (!새답충분 && 쓸만한앞) {
      // 실패·부분 응답한 이번 시도의 모델·설정·원문·답도 실패들에 영구 기록하고, 시도기록에도 명시적 결과를 남겨 종료 코드가 복사·직렬화·병렬 실행과 무관하게 반영되게 한다(Q12).
      const 둠 = { ...앞결과, 실패들: [...(앞결과.실패들 || []), { 보낸때: r.보낸때, 초: r.초, 수준: 결과수준, 상태: r.상태, 오류: r.오류, 빠진항목: r.빠진항목, ...(r.원문 != null ? { 원문: r.원문 } : {}), ...(r.답 ? { 답: r.답 } : {}), ...(설정 ? { 모델: r.모델, 모델설정: 설정, 호출시작: r.호출시작 } : {}) }], ...(시간초과추적 ? { 기본시간초과: r.기본시간초과 } : {}) };
      writeJson(파일, 둠);
      알리기(`묶음 ${묶음.이름}: 다시 보낸 답이 ${r.상태}라 앞의 ${앞결과.상태} 답과 지적을 그대로 둔다`);
      결과들.push(둠);
      보존묶음들.add(묶음.이름);   // GA3: 앞 답을 지켰으면 지적표의 처리 · 재확인 · 승인 이력도 다시 넣지 않고 그대로 둔다
      시도기록?.push({ 묶음: 묶음.이름, 상태: r.상태, 보존됨: true, 실패: true });
    } else {
      const 저장결과 = 앞결과?.입력sha256 === 입력sha && Array.isArray(앞결과.실패들) && 앞결과.실패들.length
        ? { ...r, 실패들: 앞결과.실패들 } : r;
      writeJson(파일, 저장결과);
      결과들.push(저장결과);
      if (!쓸만한가(r)) 비울묶음들.add(묶음.이름);
      시도기록?.push({ 묶음: 묶음.이름, 상태: r.상태, 보존됨: false, 실패: r.상태 !== '읽음' });
    }
    // GPT: 다시 보낸 시도가 막혀도 앞의 쓸 만한 답이 남으면 그 묶음의 검수는 그 답이다 — 생략이라고 알리지 않는다
    if (r.상태 === '막힘') { 알리기(자.출처 === 'GPT' && 구아스트라보존 ? `GPT 묶음 ${묶음.이름}: 다시 보낸 시도가 막혔다 — 구 아스트라 응답과 지적·처리 이력을 보존한다(정본 ${GPT아스트라검수.모델} 통과 전까지 배포 불가). 남은 묶음은 보내지 않는다`
      : 자.출처 === 'GPT' && 쓸만한앞 ? `GPT 묶음 ${묶음.이름}: 다시 보낸 시도가 막혔다 — 앞의 ${앞결과.상태} 답이 이 묶음의 검수로 남는다. 남은 묶음은 보내지 않는다`
      : typeof 자.막힘말 === 'function' ? 자.막힘말(목록, r) : 자.막힘말); break; }
    if (누구 === 'GPT' && 아스트라한도오류인가(r)) {
      알리기(구아스트라보존
        ? `GPT 묶음 ${묶음.이름}: 정본 아스트라 시도가 Pro 한도로 실패했다 — 구 아스트라 응답과 지적·처리 이력을 보존한다(정본 ${GPT아스트라검수.모델} 통과 전까지 배포 불가). 남은 묶음은 보내지 않는다`
        : 쓸만한앞
        ? `GPT 묶음 ${묶음.이름}: 다시 보낸 아스트라 시도가 Pro 한도로 실패했다 — 앞의 ${앞결과.상태} 답이 이 묶음의 검수로 남는다. 남은 묶음은 보내지 않는다`
        : 'GPT 아스트라 Pro 계정이 모두 한도에 찼다 — 무료 API 크레딧 · 한도 생략 · 타 모델 대체를 쓰지 않으므로 남은 묶음은 보내지 않는다. 구독 한도 초기화 후 다시 실행한다');
      break;
    }
  }
  // 아르곤·GPT·Claude를 따로 띄워 함께 돌려도 되게, 지적표는 잠근 채 다시 읽어 그 검수자 몫만 갈아 끼운다.
  // 앞 답을 버리고 실패로 덮은 묶음(비울묶음들)은 유령 지적이 남지 않도록 빈 목록으로 비운다(CC5).
  지적표고치기(폴더, 표 => {
    for (const r of 결과들) {
      if (보존묶음들.has(r.묶음)) continue;   // GA3: 보존한(구 아스트라 · 앞 답) 묶음의 지적 · 처리 · 이유 · 재확인 · 승인 이력은 건드리지 않는다
      if (쓸만한가(r)) 검수자지적넣기(표, 자.출처, r.묶음, 답지적들(목록, r.답));
      else if (비울묶음들.has(r.묶음)) 검수자지적넣기(표, 자.출처, r.묶음, []);
    }
  });
  } finally {
    if (내표시들.length) 잠근채(폴더, () => { for (const [표시, 표] of 내표시들) { try { if (readJson(표시).표 === 표) fs.rmSync(표시, { force: true }); } catch { /* 이미 없음 */ } } });
  }
  return 결과들;
}
/** GA1: 결과 파일의 지적(findings)이 지적표의 그 출처 · 묶음 칸에 위치 · 인용 · 문제까지 모두 들어 있는지 본다. */
function 지적표반영됨(표, 출처, 묶음, findings) {
  const 옛 = (표?.지적 || []).filter(x => x.출처 === 출처 && x.묶음 === 묶음);
  const 기대 = Array.isArray(findings) ? findings : [];
  if (옛.length < 기대.length) return false;
  return 기대.every(f => 옛.some(o => o.위치 === f?.location && o.인용 === f?.quote && o.문제 === f?.problem));
}
const 쓸만한가 = r => Boolean(Array.isArray(r?.답?.findings) && (r.상태 === '읽음' || r.상태 === '덜 읽음') && !응답검사(r.답).some(x => /schema|목록|객체/.test(x)));
const 보내는중파일 = (폴더, 누구, 묶음) => path.join(폴더, `${누구}-${묶음}.보내는중.json`);
const 살아있나 = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** 살아 있는 다른 프로세스의 보내는 중 표시(없거나 주인이 죽었으면 null). */
function 살아있는표시(표시) {
  try { const m = readJson(표시); return m.pid !== process.pid && 살아있나(m.pid) ? m : null; } catch { return null; }
}
/** 폴더 잠금 안에서 표시를 잡는다 — 주인이 살아 있으면 못 잡고, 주인이 죽은 표시는 덮어 잡는다(잠금 안이라 둘이 같이 덮지 않는다). */
function 표시잡기(폴더, 표시, 내표시) {
  return 잠근채(폴더, () => {
    if (fs.existsSync(표시) && 살아있는표시(표시)) return false;
    writeJson(표시, 내표시);
    return true;
  });
}
/** 묶음마다 지금 결과 상태(이번에 보내지 않은 묶음까지). 다 「읽음」이어야 검수 끝. */
export function 묶음상태들(폴더, 목록, 누구 = '아르곤') {
  const 결과들 = 결과들읽기(폴더, 목록, 누구);
  return 목록.묶음.map(b => {
    const r = 결과들.find(x => x.묶음 === b.이름);
    let 상태 = r?.상태 ?? '안 보냄';
    if (누구 === 'GPT' && 상태 === '막힘' && 아스트라한도오류인가(r)) 상태 = '실패';
    if (누구 === 'GPT' && r && 상태 === '읽음') {
      const 위반 = GPT아스트라검증위반사유(목록, r);
      if (위반) 상태 = GPT검증위반상태(r);
    }
    return { 이름: b.이름, 상태 };
  });
}
/** 묶음마다 결과. 보내는 프로세스가 살아 있으면(표시 파일) 「보내는 중」이다 — 끝까지 읽힌 것이 아니라 관문을 막는다. */
export function 결과들읽기(폴더, 목록, 누구 = '아르곤') {
  return 목록.묶음.map(b => {
    const 표시 = 보내는중파일(폴더, 누구, b.이름);
    if (fs.existsSync(표시)) { try { const m = readJson(표시); if (살아있나(m.pid)) return { 묶음: b.이름, 상태: '보내는 중', 입력sha256: b.sha256, 보낸때: m.보낸때 }; } catch { /* 깨진 표시는 없는 셈 */ } }
    const f = path.join(폴더, `${누구}-${b.이름}.json`);
    return fs.existsSync(f) ? readJson(f) : null;
  }).filter(Boolean);
}
/** 지적표 읽기~고치기~쓰기를 폴더 잠금 안에서(아르곤·GPT·처리·페이블받기를 따로 띄워도 서로의 지적을 지우지 않게). */
export function 지적표고치기(폴더, 고치기, o = {}) {
  return 잠근채(폴더, () => {
    const 지적표 = 지적표읽기(폴더);
    const 값 = 고치기(지적표);
    지적표쓰기(폴더, 지적표);
    return 값;
  }, o);
}
/** 폴더 잠금(`지적표.lock`) 안에서 fn을 돌린다 — 지적표 고치기, 보내는 중 표시 잡기·지우기, 집계 읽기가 모두 이 잠금을 쓴다. */
export function 잠근채(폴더, fn, o = {}) {
  const 잠금 = path.join(폴더, '지적표.lock');
  const 표 = 잠그기(잠금, o);
  try { return fn(); } finally { 풀기(잠금, 표); }
}
const 쉬기 = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** 잠금 파일을 배타로 만들고 제 표(pid-uuid)를 넣는다. 낡은 잠금을 저절로 걷지는 않는다 — 둘이 같이 걷다 새 잠금을 지우는
 *  경합이 걷기 쪽에서 생겨서. 잠금은 프로세스가 죽을 때만 남으니, 한계가 지나면 주인과 함께 알린다. */
export function 잠그기(잠금, { 한계 = 60_000 } = {}) {
  const 표 = `${process.pid}-${crypto.randomUUID()}`;
  const 끝 = Date.now() + 한계;
  for (;;) {
    try { fs.writeFileSync(잠금, 표, { flag: 'wx' }); return 표; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
    if (Date.now() > 끝) {
      let 주인 = '?';
      try { 주인 = fs.readFileSync(잠금, 'utf8'); } catch { /* 그새 풀림 */ }
      const pid = Number(주인.split('-')[0]);
      throw new Error(`잠금을 ${Math.round(한계 / 1000)}초 동안 얻지 못했다: ${잠금} (주인 ${주인}${pid && !살아있나(pid) ? ' — 이 프로세스는 이미 없다. 다른 검수 명령이 돌고 있지 않으면 이 파일을 지우고 다시 한다' : ''})`);
    }
    쉬기(100);
  }
}
/** 제 표가 든 잠금만 푼다. */
export function 풀기(잠금, 표) {
  try { if (fs.readFileSync(잠금, 'utf8') === 표) fs.rmSync(잠금, { force: true }); } catch { /* 이미 없음 */ }
}

// ── 지적표 ─────────────────────────────────────────────────────────
const 출처순 = { 아르곤: 0, GPT: 1, Claude: 2, Fable: 3 };
const 번호순 = (a, b) => (a.출처 === b.출처 ? (a.묶음 || '').localeCompare(b.묶음 || '') || Number(a.번호.replace(/^\D+/, '')) - Number(b.번호.replace(/^\D+/, '')) : (출처순[a.출처] ?? 9) - (출처순[b.출처] ?? 9));
export function 지적표읽기(폴더) { const f = path.join(폴더, '지적표.json'); return fs.existsSync(f) ? readJson(f) : { 지적: [] }; }
/** 그 묶음의 그 검수자 지적을 갈아 끼운다(다시 보낸 묶음). 번호는 아르곤 A1…, GPT GA1…. 위치·인용·문제가 같은 지적은 적어 둔 처리를 잇는다. */
export function 검수자지적넣기(표, 출처, 묶음, findings) {
  // 번호 앞머리: 아르곤 A1…, GPT GA1…, Claude CA1…, 다시 검수의 Fable FA1…(처음 묶음의 Fable 최종은 페이블지적넣기의 F1…)
  const 앞 = { Claude: 'C', Fable: 'F' }[출처] ?? 검수자들[출처]?.번호앞 ?? '';
  const 옛 = 표.지적.filter(x => x.출처 === 출처 && x.묶음 === 묶음);
  const 새 = findings.map((f, i) => {
    const 같은 = 옛.find(o => o.위치 === f.location && o.인용 === f.quote && o.문제 === f.problem);
    return { 번호: `${앞}${묶음}${i + 1}`, 출처, 묶음, 등급: f.grade, 위치: f.location, 인용: f.quote, 문제: f.problem, 방향: f.fix, 처리: 같은?.처리 ?? null, 이유: 같은?.이유 ?? '', 재확인: null };
  });
  표.지적 = [...표.지적.filter(x => !(x.출처 === 출처 && x.묶음 === 묶음)), ...새].sort(번호순);
  return 표;
}
export function 아르곤지적넣기(표, 묶음, findings) { return 검수자지적넣기(표, '아르곤', 묶음, findings); }
const 처리말 = { 반영: '반영', 일부: '일부 반영', 일부반영: '일부 반영', 안함: '반영 안 함', 반영안함: '반영 안 함', 재현안됨: '재현 안 됨', 후속: '후속', 한계: '한계로 닫음' };
/* 한계 승인 기록: 유호님이 한 사슬에서 받아들이기로 정한 꼴(설계 검토로 정한 약속 표의 한계 따위)의 P1을 하나씩 적은 JSON.
 * { 종류: 'synk-review-limit-approval/v1', 사슬: <사슬 첫 고리 이름>, 말씀: <유호님 말씀 원문>, 날짜: 'YYYY-MM-DD', 범위: <닫을 꼴>,
 *   지적: { '<고리 이름>:<출처>:<번호>': '<그 지적을 한계로 보는 까닭>', … }, 제외낱말: ['<이 낱말이 지적 글에 있으면 닫지 않는다>', …] }
 * 처리 「한계」와 사슬판정 · 집계 · 설계 관문은 모두 지금의 기록을 다시 읽는다. 사슬은 첫 고리 이름과 똑같아야 하고, 지적은 기록의 지적 목록에
 * 「고리 이름:출처:번호」로 있어야 하며(카본 F1과 Fable F1처럼 번호가 겹쳐도 가린다), 지적 글(위치 · 인용 · 문제 · 방향)에 제외낱말이 없어야 하고, P1이어야 한다. 기록에서 빠지거나 기록이 없어지면 다시 열린다. */
export const 한계승인종류 = 'synk-review-limit-approval/v1';
const 한계지적열쇠 = /^[^:\s]+:(?:아르곤|GPT|Claude|Fable):[A-Za-z]+\d+$/;
export function 한계승인읽기(파일) {
  const f = path.resolve(파일);
  let 글자, v;
  try { 글자 = fs.readFileSync(f, 'utf8'); } catch (e) { throw new Error(`한계 승인 기록 파일을 못 읽었다(${e?.code || e?.message}): ${f}`); }
  try { v = JSON.parse(글자.replace(/^\uFEFF/, '')); } catch { throw new Error(`한계 승인 기록이 JSON이 아니다: ${f}`); }
  const 글 = x => typeof x === 'string' && x.trim().length > 0;
  const 지적 = v?.지적, 제외 = v?.제외낱말;
  const 지적맞음 = 지적 !== null && typeof 지적 === 'object' && !Array.isArray(지적) && Object.keys(지적).length > 0
    && Object.entries(지적).every(([k, why]) => 한계지적열쇠.test(k) && 글(why));
  const 제외맞음 = 제외 === undefined || (Array.isArray(제외) && 제외.every(글));
  if (v?.종류 !== 한계승인종류 || !글(v.사슬) || !글(v.말씀) || !글(v.범위) || typeof v.날짜 !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v.날짜) || !지적맞음 || !제외맞음) {
    throw new Error(`한계 승인 기록의 꼴이 아니다(종류 ${한계승인종류} · 사슬 · 말씀 · 날짜 YYYY-MM-DD 글 · 범위 · 지적 {"고리:출처:번호": 까닭} · 제외낱말 [글]): ${f}`);
  }
  return { 파일: f, 사슬: v.사슬.trim(), 지적: new Set(Object.keys(지적)), 제외낱말: (제외 || []).map(w => w.trim()) };
}
const 지적글 = x => [x.위치, x.인용, x.문제, x.방향].map(t => String(t ?? '')).join('\n');
/** 처음 고리(앞이 없는 고리)의 이름 — 다시 고리의 앞을 따라간다. */
export function 사슬머리이름(폴더) {
  let f = 폴더;
  for (let i = 0; i < 30; i++) {
    const 목록 = readJson(path.join(f, '묶음.json'));
    if (!목록.앞) return 목록.이름 || path.basename(f);
    f = 앞폴더(목록);
  }
  throw new Error('다시 검수 사슬이 30고리를 넘는다');
}
/** 한계로 닫은 지적이 지금도 닫혔는가(null) 아니면 까닭 글. 기록은 늘 지금 것을 다시 읽는다. */
export function 한계닫힘까닭(x, 고리이름, 사슬머리) {
  if (x.등급 !== 'P1') return ' — 한계로 닫을 수 있는 것은 P1뿐이다';
  if (!x.승인?.파일) return ' — 한계 승인 기록이 묶이지 않았다';
  let 기록;
  try { 기록 = 한계승인읽기(x.승인.파일); } catch (e) { return ` — ${e.message}`; }
  if (!사슬머리 || 기록.사슬 !== 사슬머리) return ` — 한계 승인 기록의 사슬(${기록.사슬})이 이 사슬(${사슬머리 ?? '모름'})이 아니다`;
  const 열쇠 = `${고리이름}:${x.출처}:${x.번호}`;
  if (!기록.지적.has(열쇠)) return ` — 한계 승인 기록에 ${열쇠}가 없다`;
  const 걸림 = 기록.제외낱말.filter(w => 지적글(x).includes(w));
  if (걸림.length) return ` — 지적 글에 한계 승인 기록의 제외낱말(${걸림.join(' · ')})이 있다`;
  return null;
}
export function 처리하기(표, 토막들, { 승인 = null, 고리 = null, 사슬머리 = null } = {}) {
  const 바뀜 = [];
  for (const 토막 of 토막들) {
    const m = /^(?:(아르곤|GPT|Claude|Fable):)?([A-Za-z]+\d+)=([^:]+)(?::([\s\S]*))?$/.exec(String(토막).trim());
    if (!m) throw new Error(`처리 꼴이 아니다: ${토막} — [<출처>:]<번호>=<반영|일부|안함|재현안됨|후속|한계>[:<이유>] 또는 <번호>=재확인`);
    // 아르곤 F 묶음의 F1과 Fable의 F1처럼 번호가 겹치면 출처를 붙여야 가린다 — 출처 없이 첫 줄에 적혀 Fable 지적이 미정으로 남은 적이 있다.
    const 같은 = 표.지적.filter(x => x.번호.toUpperCase() === m[2].toUpperCase() && (!m[1] || x.출처 === m[1]));
    if (!같은.length) throw new Error(`없는 지적 번호: ${m[1] ? `${m[1]}:` : ''}${m[2]}`);
    if (같은.length > 1) throw new Error(`${m[2]}이 ${같은.map(x => x.출처).join('·')} 지적에 겹친다 — 「${같은[0].출처}:${m[2]}=…」처럼 출처를 앞에 붙인다`);
    const 지적 = 같은[0];
    const 말 = m[3].replace(/\s+/g, '');
    if (말 === '재확인') { if (지적.처리 !== '반영' && 지적.처리 !== '일부 반영') throw new Error(`${지적.번호}: 재확인은 반영한 지적에만`); 지적.재확인 = '통과'; 바뀜.push(지적.번호); continue; }
    const 처리 = 처리말[말];
    if (!처리) throw new Error(`모르는 처리: ${m[3]} (반영·일부·안함·재현안됨·후속·한계·재확인)`);
    const 이유 = (m[4] || '').trim();
    if (처리 !== '반영' && !이유) throw new Error(`${지적.번호}: 「${처리}」에는 이유를 붙인다(${지적.번호}=${말}:<이유>)`);
    if (처리 === '한계로 닫음') {
      if (지적.등급 !== 'P1') throw new Error(`${지적.번호}: 한계로 닫을 수 있는 것은 P1뿐이다(${지적.등급})`);
      if (!승인?.파일) throw new Error(`${지적.번호}: 한계로 닫으려면 --승인 <한계 승인 기록>을 준다`);
      const 까닭 = 한계닫힘까닭({ ...지적, 승인: { 파일: 승인.파일 } }, 고리, 사슬머리);
      if (까닭) throw new Error(`${지적.번호}: 한계로 닫지 못한다${까닭}`);
    }
    Object.assign(지적, { 처리, 이유, 재확인: null, 승인: 처리 === '한계로 닫음' ? { 파일: 승인.파일 } : null });
    바뀜.push(지적.번호);
  }
  return 바뀜;
}
export function 페이블답읽기(글) {
  try { return JSON.parse(글); } catch { /* 보고 글 끝의 블록 */ }
  const 블록 = [...String(글).matchAll(/```json\s*\n([\s\S]*?)```/g)].map(m => m[1]).reverse();
  for (const b of 블록) { try { return JSON.parse(b); } catch { /* 다음 */ } }
  throw new Error('Fable 답에서 JSON을 못 찾았다(맨 끝 ```json 블록 또는 페이블-답.json)');
}
/** Fable 지적을 F1…로 더한다(같은 위치·인용·문제는 한 번). 아르곤 지적에 대한 Fable 의견도 붙인다. */
export function 페이블지적넣기(표, 답, { 새로 = false, 때 = new Date().toISOString(), 증명 = null, 원문 = null } = {}) {
  const errors = 응답검사(답, 증명, { final: Boolean(증명) });
  if (errors.length) throw new Error(`Fable 응답 검증 실패: ${errors.join(' / ')}`);
  if (새로) 표.지적 = 표.지적.filter(x => x.출처 !== 'Fable');
  const 있던 = 표.지적.filter(x => x.출처 === 'Fable');
  let n = 있던.reduce((m, x) => Math.max(m, Number(x.번호.slice(1)) || 0), 0);
  const 더함 = [];
  for (const f of 답.findings || []) {
    if (있던.some(x => x.위치 === f.location && x.인용 === (f.quote || '') && x.문제 === f.problem)) continue;
    const 지적 = { 번호: `F${++n}`, 출처: 'Fable', 묶음: null, 등급: ['P0', 'P1', 'P2', 'P3'].includes(f.grade) ? f.grade : 'P3', 위치: f.location || '', 인용: f.quote || '', 문제: f.problem || '', 방향: f.fix || '', 처리: null, 이유: '', 재확인: null };
    표.지적.push(지적);
    더함.push(지적.번호);
  }
  for (const r of 답.argonReview || []) { const a = 표.지적.find(x => (x.출처 === '아르곤' || x.출처 === 'GPT' || x.출처 === 'Claude') && x.번호 === r.id); if (a) a.페이블의견 = { 동의: r.agree !== false, 메모: r.note || '' }; }
  표.페이블 = { 받은때: 때, 범위: 답.coverage, 회차: (표.페이블?.회차 || 0) + 1, 답, 원문: 원문 || JSON.stringify(답), 검토입력해시: 답.reviewInputHash || null };
  표.지적.sort(번호순);
  return 더함;
}
const 칸 = s => String(s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
function 지적표글(표, { 출처 = null } = {}) {
  const xs = 표.지적.filter(x => !출처 || x.출처 === 출처);
  if (!xs.length) return '(지적 없음)';
  return ['| 번호 | 등급 | 위치 | 지적 | 처리 | 이유 |', '|---|---|---|---|---|---|',
    ...xs.map(x => `| ${x.번호} | ${x.등급} | ${칸(x.위치).slice(0, 120)} | ${칸(x.문제).slice(0, 300)}${x.인용 ? ` — 인용 「${칸(x.인용).slice(0, 120)}」` : ''} | ${x.처리 || '미정'}${x.재확인 ? ` · Fable 재확인 ${x.재확인}` : ''} | ${칸(x.이유).slice(0, 300)}${x.페이블의견 ? ` · Fable ${x.페이블의견.동의 ? '동의' : '이견'}: ${칸(x.페이블의견.메모).slice(0, 160)}` : ''} |`)].join('\n');
}
function 지적표쓰기(폴더, 표) {
  writeJson(path.join(폴더, '지적표.json'), 표);
  md쓰기(path.join(폴더, '지적표.md'), `# 지적표 — ${표.이름 || path.basename(폴더)}\n\n${지적표글(표)}\n`);
  md쓰기(path.join(폴더, '아르곤지적표.md'), `# 카본 지적과 Claude의 처리 — ${표.이름 || path.basename(폴더)}\n\n${지적표글(표, { 출처: '아르곤' })}\n`);
  // GPT · Claude 결과가 하나라도 있으면 0건이어도 쓴다 — fable.md 2단계가 이 파일을 가리킨다
  const G결과있음 = fs.existsSync(폴더) && fs.readdirSync(폴더).some(f => /^GPT-[^.]+\.json$/.test(f));
  if (G결과있음 || 표.지적.some(x => x.출처 === 'GPT') || fs.existsSync(path.join(폴더, 'GPT지적표.md'))) md쓰기(path.join(폴더, 'GPT지적표.md'), `# GPT 지적과 처리 — ${표.이름 || path.basename(폴더)}\n\n${지적표글(표, { 출처: 'GPT' })}\n`);
  const C결과있음 = fs.existsSync(폴더) && fs.readdirSync(폴더).some(f => /^Claude-[^.]+\.json$/.test(f));
  if (C결과있음 || 표.지적.some(x => x.출처 === 'Claude') || fs.existsSync(path.join(폴더, 'Claude지적표.md'))) md쓰기(path.join(폴더, 'Claude지적표.md'), `# Claude 지적과 처리 — ${표.이름 || path.basename(폴더)}\n\n${지적표글(표, { 출처: 'Claude' })}\n`);
}

// ── Fable ──────────────────────────────────────────────────────────
/** Fable 자료의 배포 후보 줄에 붙이는 생성물 안내(2026-11-21) — 바탕 재현이 같은 항목은 증거로, 안 된 항목은 본문 차이로 본다. */
function 생성물안내(생성물) {
  if (!생성물) return '';
  const 재 = 생성물.항목.filter(x => x.바탕재현 === true).map(x => x.경로), 안 = 생성물.항목.filter(x => x.바탕재현 !== true && !x.대조).map(x => x.경로);
  const 대 = 생성물.항목.filter(x => x.바탕재현 !== true && x.대조).map(x => `${x.경로}(${x.대조.꼴} 대조)`);
  return [재.length ? ` — 생성물 ${재.join(', ')}은 바탕 재현이 같아 본문 대신 위 검수 폴더 생성물/의 증거(재현.json · 명세.json · 대본 · 원천차이 · 되돌림 차이)를 본다` : '',
    안.length ? ` — 생성물 ${안.join(', ')}은 바탕 재현이 안 돼 본문 차이(검수 폴더 생성물/앞판-*(지금 공개본 사본 · 위 해시로 묶임. 사본이 없으면 라이브에 없는 파일이라 후보 파일 전체) → 후보 파일)도 본다` : '',
    대.length ? ` — 생성물 ${대.join(', ')}은 바탕 재현이 안 돼 본문 대신 생성물/대조-*.md(같은 코드 짝 · 모듈 원천 차이 · 새 모듈 원천 · 사라지는 것의 까닭, 또는 문자열 대조 목록)를 본다` : '',
    (생성물.JSON차이 || []).length ? ` — JSON 파일 차이는 생성물/JSON차이-*.md(열쇠 단위 연산 · 앞 값에 적용하면 뒤 바이트가 나오는지 도구가 확인함)로 한 번만 싣는다` : '',
    '. 다시 지은 바이트가 후보와 같다는 것은 도구가 확인했다'].join('');
}
function 최종입력증명(목록, 자료, 폴더, 머리 = null) {
  const 항목 = 자료.스냅샷.map((f, i) => `F${i + 1}-${정규해시(f).slice(0, 8)}`);
  const evidencePaths = [자료.시험?.tap, ...[자료.화면, 자료.가져온캡처].filter(Boolean).flatMap(c => [...c.장들, ...c.차이들].map(x => x.그림)), ...(자료.생성물?.파일들 || [])].filter(Boolean);
  const 보조파일 = [...new Set(evidencePaths)].sort().map(p => ({ 경로: p, sha256: sha(fs.readFileSync(안전경로(폴더, p))) }));
  항목.push(...보조파일.map((f, i) => `E${i + 1}-${f.sha256.slice(0, 8)}`));
  if (자료.배포후보) 항목.push(`P-${자료.배포후보.manifestSha256.slice(0, 12)}`);
  return 입력증명({ 정책: 목록.정책, 파일: 자료.스냅샷, 배포후보: 자료.배포후보, 항목,
    자료해시: sha(자료.전체diff), 보조파일, 머리, 생성물: 자료.생성물 ? 생성물증명(자료.생성물) : null });
}
// Fable 지적의 94%가 P2·P3였다. 범위는 그대로 보되 배포를 막지 않는 지적은 값이 큰 것만 받는다.
const P2P3상한 = 5, P23상한글 = `P2·P3는 배포를 막지 않는다 — 고칠 값이 큰 것부터 ${P2P3상한}건까지만 적는다. P0·P1에는 상한이 없다.`;
function 페이블쓰기(폴더, 목록, 지금) {
  const 작성자 = 목록.정책?.작성자 || 'Claude';
  const 화면 = 목록.종류 === '화면';
  const 표 = 지적표읽기(폴더);
  const 결과들 = 결과들읽기(폴더, 목록), G결과들 = 결과들읽기(폴더, 목록, 'GPT'), C결과들 = 결과들읽기(폴더, 목록, 'Claude');
  // 대신하는 Fable인가: 화면은 앞 검수자(카본 작성은 GPT, 네온/Claude 작성은 아르곤, 판 9 Gemini는 GPT/Claude)가, 백엔드는 차례의 앞 검수(GPT·아르곤)가 모두 막혔을 때
  const 순서 = 목록.정책 ? 대체순서(목록.정책) : null, 막힌것 = { 아르곤: 결과들, GPT: G결과들, Claude: C결과들 };
  const 화면앞 = 카본작성금지정책(목록.정책) ? 'GPT'
    : 네온작성정책(목록.정책) ? '아르곤'
    : 작성자 === 'Gemini' ? (목록.정책?.페이블생략 ? 'Claude' : 'GPT')
    : '아르곤';
  const 막힘 = 순서 ? 순서.slice(0, -1).every(w => 막힌것[w].some(r => r.상태 === '막힘')) : 막힌것[화면앞].some(r => r.상태 === '막힘');
  const 막힌이름 = 순서 ? 순서.slice(0, -1).join('·') : 화면앞;
  // 먼저 본 다른 회사 검수자(쓸 만한 답이 있는 쪽). 아르곤이 막혔어도 GPT가 읽었으면 2단계에 GPT 지적이 간다.
  const 앞검수 = [...(결과들.some(쓸만한가) ? [['아르곤', '아르곤지적표.md', 결과들]] : []), ...(G결과들.some(쓸만한가) ? [['GPT', 'GPT지적표.md', G결과들]] : []), ...(C결과들.some(쓸만한가) ? [['Claude', 'Claude지적표.md', C결과들]] : [])];
  const 앞이름 = 앞검수.map(([이름]) => ({ 아르곤: '카본(Gemini 4 Carbon)' }[이름] ?? 이름)).join('과 ');
  // 자료를 뜬 끝: 페이블은 끝이 커밋인 묶음도 작업본 HEAD(또는 --끝)로 뜬다 — 준비한 끝이 아니라 실제로 뜬 끝과 그 사이 커밋을 적는다
  const 뜬끝 = 지금.끝 ?? 목록.끝, 뜬머리 = 지금.작업본머리 ?? 목록.머리커밋, 사이 = 지금.준비뒤커밋 || { 수: 0, 커밋들: [] };
  const 끝말 = 뜬끝 === '작업본' ? `작업본(HEAD ${뜬머리?.커밋?.slice(0, 9) || '?'} + 미커밋 변경)` : `${뜬끝.커밋.slice(0, 9)} (${뜬끝.제목})`;
  const 제목줄임 = s => (String(s).length > 120 ? `${String(s).slice(0, 120)}…` : String(s));
  const 끝머리 = [
    뜬끝 === '작업본'
      ? `자료를 뜬 끝: 작업본(HEAD \`${뜬머리?.커밋 || '?'}\` + 커밋하지 않은 변경) — ${사이.수 ? `준비 때 HEAD \`${목록.머리커밋?.커밋?.slice(0, 9) || '?'}\` 뒤 커밋 ${사이.수}개다.` : '준비 때 HEAD 그대로다.'}`
      : `자료를 뜬 끝: \`${뜬끝.커밋}\` (${제목줄임(뜬끝.제목)}) — ${사이.수 ? `묶음을 준비한 끝 \`${목록.끝.커밋.slice(0, 9)}\` 뒤 커밋 ${사이.수}개다.${앞검수.length ? ' 먼저 본 검수자는 준비한 끝의 묶음을 읽었다.' : ''}` : '묶음을 준비한 끝 그대로다.'}`,
    ...사이.커밋들.map(c => `- \`${c.커밋.slice(0, 9)}\` ${제목줄임(c.제목)}`),
    ...(사이.수 > 사이.커밋들.length ? [`- … ${사이.수 - 사이.커밋들.length}개 더`] : []),
  ];
  const 캡처표 = 캡 => {
    if (!캡?.장들?.length) return [];
    const 줄 = ['| 화면 | 기기 | 전 | 후 | 차이 | 넘침(후) | 오류(후) |', '|---|---|---|---|---|---|---|'];
    // 기기는 실제로 찍힌 것(가져온 캡처는 1280 같은 다른 이름도 온다), 큰 폭부터
    const 기기들 = [...new Set(캡.장들.map(x => x.기기))].sort((a, b) => (Number(b) || 0) - (Number(a) || 0) || String(a).localeCompare(String(b)));
    for (const h of 캡.화면들) for (const 기기 of 기기들) {
      const 전 = 캡.장들.find(x => x.이름 === h.이름 && x.판 === '전' && x.기기 === 기기), 후 = 캡.장들.find(x => x.이름 === h.이름 && x.판 === '후' && x.기기 === 기기);
      if (!전 && !후) continue;
      const 차 = 캡.차이들.find(x => x.이름 === h.이름 && x.기기 === 기기);
      줄.push(`| ${h.이름} | ${기기} | ${전 ? `\`${전.그림}\`` : '-'} | ${후 ? `\`${후.그림}\`` : '-'} | ${차 ? (차.같음 ? '같음' : `${차.퍼센트 != null ? Number(차.퍼센트).toFixed(2) + '%' : 차.이유}${차.그림 ? ` \`${차.그림}\`` : ''}`) : '-'} | ${표칸(넘침칸(캡, 후))} | ${오류칸(캡, 후)} |`);
    }
    const 전글 = 캡.전앞판?.끼움?.length ? `지금 공개본(배포 후보의 .앞판 ${캡.전앞판.끼움.length}개를 끼움 — 그 밖의 바뀐 파일은 바탕 판)` : '바탕 판';
    const 안잰글 = 안잰칸있나(캡) ? ['', `「안 잼」은 가져온 캡처라 이 도구가 재지 않은 칸이다(없다는 뜻이 아니다 — 그림과 보이는 글로 직접 본다)${보고덧말(캡)}.`] : [];
    return ['', `화면 캡처(경로는 \`${폴더}\` 기준 · 전 = ${전글}, 후 = 지금 판 · ${캡.가져옴 ? `가져온 캡처, 기기 ${기기들.join('·')}` : '1440×900 / 390×844 · 전체 화면'}):`, '', ...줄, ...안잰글];
  };
  const 시 = 지금.시험;
  const 줄 = [
    `# Fable 최종 검수 — ${목록.이름} (${목록.종류})`,
    '',
    ...끝머리,
    '',
    `너는 SYNK의 최종 ${목록.종류} 검수자(Fable)다. ${작성자 === 'Claude' ? 'Claude(Opus)' : 작성자}가 만든 변경을${앞검수.length ? ` ${앞이름}(${네온작성정책(목록.정책) && 앞검수.every(([이름]) => 이름 === '아르곤') ? '다른 모델 · 같은 회사' : '다른 회사 모델'})이 먼저 본 뒤 ${작성자}가 고친` : 막힘 ? ` — ${막힌이름}(${네온작성정책(목록.정책) && 화면앞 === '아르곤' ? '다른 모델 · 같은 회사' : '다른 회사 모델'})이 한도·로그인으로 막혀 그 대신 —` : 화면앞 !== '아르곤' ? ` ${화면앞}(다른 회사 모델)이 먼저 본 뒤 ${작성자}가 고친` : ` 카본(Gemini 4 Carbon, ${네온작성정책(목록.정책) ? '다른 모델 · 같은 회사' : '다른 회사 모델'})이 먼저 본 뒤 ${작성자}가 고친`} 지금 상태로 다시 본다. 품질이 먼저라 범위를 줄이지 않는다 — 바뀐 파일 전체와 그 변경이 닿는 ${화면 ? '화면' : '코드 경로'} 전체를 본다. 아래 목록은 헤매지 않게 하려는 안내일 뿐 범위의 끝이 아니다. 저장소 파일은 직접 열어 읽어도 되지만 고치지는 않는다.`,
    '',
    '## 1단계 — 네 검수를 먼저 쓴다',
    '',
    `- 작업본: \`${목록.저장소}\` · 바탕 \`${목록.바탕.커밋.slice(0, 9)}\` (${목록.바탕.제목}) → 끝 ${끝말}`,
    `- 바뀐 파일 ${지금.파일.length}개 — 전체 diff \`${path.join(폴더, 'diff.patch')}\`(${new Date(Date.parse(지금.때) + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')} KST에 뜬 것):`,
    ...지금.파일.map(f => `  - ${상태말[f.상태] || f.상태} \`${f.경로}\` (${수글(f)})${f.뺀까닭 ? ` — 카본 묶음에서 뺌: ${f.뺀까닭}` : ''}`),
    시 ? `- 시험: ${시험한줄(시)} — TAP \`${path.join(폴더, 시.tap)}\`` : '- 시험: 이 묶음에서 돌리지 않았다',
    ...(시?.실패목록?.length ? 시.실패목록.slice(0, 20).map(x => `  - 실패 ${x.이름}: ${x.오류}`) : []),
    ...캡처표(지금.화면), ...캡처표(지금.가져온캡처),
    ...(지금.화면?.못연?.length ? ['', `캡처하지 못한 화면: ${지금.화면.못연.map(x => `${x.판} ${x.기기} ${x.화면 || '장면'}(${x.오류})`).join(' · ')}`] : []),
    ...(지금.증명 ? ['', '검토 항목(각 파일 전체와 영향받는 화면 전체를 확인하고 seen에 정확히 한 번씩 적는다):',
      ...지금.증명.파일.map((f, i) => `- [${지금.증명.항목[i]}] ${f.경로} · ${f.역할} · ${f.sha256 || '삭제'}`),
      ...지금.증명.보조파일.map((f, i) => `- [${지금.증명.항목[지금.증명.파일.length + i]}] 검수 폴더의 ${f.경로} · ${f.sha256}`),
      ...(지금.증명.배포후보 ? [`- [${지금.증명.항목.at(-1)}] 배포 후보: ${목록.설정.배포후보}/후보.json과 그 항목의 실제 파일 전체${생성물안내(지금.증명.생성물)}`] : []),
      `검토 입력 해시: ${지금.증명.검토입력해시}`] : []),
    '',
    '### 이번 변경의 배경',
    '',
    (지금.배경 || '(배경 글 없음 — 커밋 메시지와 diff로 판단한다)').trim(),
    '',
    '### 등급과 쓰는 법',
    '',
    '- P0 데이터·인증·라이브 손상 · P1 실제 사용자나 운영 데이터가 정상 사용 경로에서 밟는 기능 오류(뜻이 틀려 사용자가 잘못 알게 됨 포함. 운영 데이터를 지우거나 덮는 일, 인증·권한·돈·개인정보, 배포·검수 관문을 잘못 통과시키는 일은 드문 입력이어도 P1) · P2 품질 문제, 위 예외에 들지 않는 내부 도구·시험·문서의 결함, 일부러 만든 극단 입력이나 가정한 장애에서만 나는 문제 · P3 추가 확인이 필요한 의심',
    '- 실제 문제만, 파일·줄(또는 화면)·깨지는 동작·재현 근거와 함께. 읽지 못한 범위는 밝히고 지적을 만들지 않는다. 취향 차이는 지적하지 않는다.',
    `- ${P23상한글}`,
    ...(화면 ? ['- 그림은 직접 열어 본다(전·후·차이). 휴대폰 폭의 넘침·겹침·잘림, 화면 글의 말투·이름 엇갈림, 콘솔 오류를 본다.'] : []),
    '',
    ...(막힘 && !앞검수.length ? [] : ['1단계 답을 다 쓰기 전에는 아래 2단계 파일을 열지 않는다(먼저 본 의견에 끌리지 않으려고).', '',
      `## 2단계 — ${앞검수.length ? 앞검수.map(([이름]) => 이름).join('·') : 화면앞} 지적과 ${작성자}의 처리를 본다`, '',
      `${(앞검수.length ? 앞검수 : [[화면앞, `${화면앞}지적표.md`, 막힌것[화면앞]]]).map(([, 파일]) => `\`${path.join(폴더, 파일)}\``).join('와 ')}를 읽고, P0·P1 지적만 ${작성자}의 처리(반영·일부 반영·반영 안 함·재현 안 됨·후속과 그 이유)가 맞는지 본다. 반영했다는 것은 지금 코드에서 확인하고, 처리가 틀렸으면 그 지적을 네 지적으로 다시 올린다. P2·P3의 처리는 확인하지 않고 argonReview에도 적지 않는다. ${(앞검수.length ? 앞검수 : [[화면앞, '', 막힌것[화면앞]]]).map(([이름, , rs]) => `${이름 === 'GPT' || 이름 === 'Claude' ? `${이름}는` : `${이름}은`} 묶음 ${목록.묶음.length}개 가운데 ${rs.filter(r => r.상태 === '읽음').length}개를 끝까지 읽었다.`).join(' ')}`, '']),
    '## 답',
    '',
    `사람이 읽는 보고를 쓰고, 맨 끝에 아래 꼴의 JSON 블록을 하나 붙인다. 같은 JSON을 \`${path.join(폴더, '페이블-답.json')}\`에도 쓴다(Write 도구).`,
    '',
    '```json',
    '{"findings":[{"grade":"P1","location":"파일:줄 또는 화면 · 그 글","quote":"지금 글·코드","problem":"무엇이 왜 문제인지·재현 근거","fix":"고칠 방향"}],',
    ' "argonReview":[{"id":"A3","agree":false,"note":"반영했다지만 390px에서 그대로 넘친다"}],',
    ' "coverage":{"reviewed":"읽은 범위","limitations":"범위 밖 한계(제공된 내용을 못 읽었으면 missing에도 적는다)","complete":true,"missing":[]},',
    ` "seen":${JSON.stringify(지금.증명?.항목 || [])},"reviewInputHash":${JSON.stringify(지금.증명?.검토입력해시 || '')},"endMarker":${JSON.stringify(지금.증명?.표식 || '')}}`,
    '```',
    `자료 끝 표식: ${지금.증명?.표식 || ''}`,
  ];
  md쓰기(path.join(폴더, 'fable.md'), 줄.join('\n') + '\n');
  if (!fs.existsSync(path.join(폴더, '아르곤지적표.md'))) 지적표쓰기(폴더, 표);
  return path.join(폴더, 'fable.md');
}

/** 페이블 자료의 범위 파일 — diff 경로(없으면 저장소 전체) · 곁 · 글롭 아닌 시험 파일. 소스스냅샷이 해시하는 파일이 모두 여기 든다. */
function 페이블범위(설정) {
  const 곁 = (설정.곁 || []).map(p => p.replace(/:\d+-\d+$/, '').replace(/\\/g, '/'));
  const 시험 = (설정.시험 || []).filter(p => !/[*?]/.test(p)).map(p => p.replace(/\\/g, '/'));
  return [...new Set([...(설정.경로?.length ? 설정.경로 : ['.']), ...곁, ...시험])];
}
/** 범위 안의 커밋하지 않은 변경(스테이징 · 작업 트리 · 추적 안 된 새 파일) 경로. 공용 작업본의 인덱스 잠금을 잡지 않게 읽기만 한다. */
function 미커밋경로들(저장소, 범위) {
  const t = git(['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--untracked-files=all', '--', ...범위], { cwd: 저장소 }).split('\0'), 경로들 = [];
  for (let i = 0; i < t.length; i++) { if (!t[i]) continue; 경로들.push(t[i].slice(3)); if (/^[RC]/.test(t[i])) i++; }
  return 경로들;
}
const 경로글 = (경로들, n = 8) => `${경로들.slice(0, n).join(', ')}${경로들.length > n ? ` 외 ${경로들.length - n}개` : ''}`;
/** 앞 커밋 뒤 뒤 커밋까지의 커밋 수와 최근 n개(커밋 · 제목). */
function 사이커밋들(저장소, 앞, 뒤, n = 20) {
  if (!앞 || !뒤 || 앞 === 뒤) return { 수: 0, 커밋들: [] };
  const 수 = Number(git(['rev-list', '--count', `${앞}..${뒤}`], { cwd: 저장소 }).trim()) || 0;
  const 커밋들 = !수 ? [] : git(['log', '--no-color', '-n', String(n), '--format=%H%x1f%s', `${앞}..${뒤}`], { cwd: 저장소 })
    .split('\n').filter(Boolean).map(l => { const [커밋, 제목 = ''] = l.split('\x1f'); return { 커밋, 제목 }; });
  return { 수, 커밋들 };
}
/** 페이블이 자료를 뜰 끝 — 끝 커밋으로 뜨면 그 뒤 고친 판이 Fable 자료에 없다.
 *  끝이 커밋인 묶음은 작업본 HEAD(또는 --끝 <커밋>)로 뜬다. 그 끝은 묶음의 끝을 품어야 하고, --끝이면 HEAD에 들어 있고 범위 파일이 HEAD와 같아야 하며,
 *  범위 파일에 커밋하지 않은 변경이 없어야 한다 — 시험은 작업본에서 돌고 Fable은 작업본 파일을 열어 읽으니, 그 판이 증명의 판과 같게.
 *  끝이 작업본인 묶음은 전처럼 작업본(HEAD + 커밋하지 않은 변경)으로 뜬다. */
export function 페이블끝정하기(목록, 설정, { 끝 = null } = {}) {
  const 저장소 = 설정.저장소;
  if (!fs.existsSync(저장소)) throw new Error(`묶음을 준비한 작업본이 없다: ${저장소} — 그 작업본에서 페이블을 부르거나, 지금 작업본에서 새 이름으로 준비한다`);
  const 머리 = 커밋풀기('HEAD', 저장소);
  if (목록.끝 === '작업본') {
    if (끝) throw new Error('끝이 작업본인 묶음은 지금 작업본으로 뜬다 — --끝은 끝이 커밋인 묶음에만 쓴다');
    return { 끝: '작업본', 머리 };
  }
  const 새끝 = 끝 ? 커밋풀기(끝, 저장소) : 머리;
  const 품나 = (앞, 뒤) => gitRaw(['merge-base', '--is-ancestor', 앞, 뒤], { cwd: 저장소 }).status === 0;
  if (!품나(목록.끝.커밋, 새끝.커밋)) throw new Error(`자료를 뜰 끝(${새끝.커밋.slice(0, 9)})이 묶음의 끝(${목록.끝.커밋.slice(0, 9)})을 품지 않는다 — 고친 판은 묶음의 끝 위에 커밋한다. 커밋을 고쳤거나(amend) 다른 갈래로 옮겼으면 새 이름으로 준비한다`);
  if (!품나(새끝.커밋, 머리.커밋)) throw new Error(`--끝(${새끝.커밋.slice(0, 9)})이 작업본 HEAD(${머리.커밋.slice(0, 9)})에 없다 — 시험과 Fable은 작업본을 읽는다. 그 커밋을 작업본에 들이거나 --끝 없이 HEAD로 뜬다`);
  const 범위 = 페이블범위(설정), 미커밋 = 미커밋경로들(저장소, 범위);
  if (미커밋.length) throw new Error(`범위 파일에 커밋하지 않은 변경이 있다(${경로글(미커밋)}) — 커밋한 뒤 페이블을 부른다. 시험과 Fable이 읽는 작업본이 자료를 뜨는 커밋과 같아야 한다`);
  if (새끝.커밋 !== 머리.커밋) {
    const 다름 = git(['diff', '--name-only', '-z', 새끝.커밋, 머리.커밋, '--', ...범위], { cwd: 저장소 }).split('\0').filter(Boolean);
    if (다름.length) throw new Error(`--끝(${새끝.커밋.slice(0, 9)}) 뒤 HEAD(${머리.커밋.slice(0, 9)})까지 범위 파일이 바뀌었다(${경로글(다름)}) — 시험과 Fable이 읽는 작업본이 그 끝과 다르다. --끝 없이 HEAD로 뜬다`);
  }
  return { 끝: 새끝, 머리 };
}

export async function 페이블하기(폴더, { 시험 = true, 시험결과 = null, 캡처 = true, 끝 = null, 알리기 = () => {} } = {}) {
  if (!시험 && 시험결과) throw new Error('--시험안함과 --시험결과는 함께 쓸 수 없다 — 현재 판 TAP를 받으려면 --시험결과만 준다');
  const 목록 = readJson(path.join(폴더, '묶음.json'));
  if (목록.판 !== 2) throw new Error('옛 검수는 현재 내용 증명이 없다 — 새 이름으로 준비한다');
  if (목록.갈래 === '델타') throw new Error('다시 검수 묶음에는 페이블을 쓰지 않는다 — Fable은 fable.md를 읽고 답한 뒤 페이블받기로 받는다');
  const 판설정 = { ...목록.설정, 바탕: 목록.바탕, 화면: 목록.설정.화면 || [], ...(시험결과 ? { 시험: [], 시험결과: path.resolve(시험결과) } : {}) };
  const 판 = 페이블끝정하기(목록, 판설정, { 끝 });
  const 설정 = { ...판설정, 끝: 판.끝 };
  const 앞장들 = (목록.화면?.장들 || []).map(x => ({ ...x, 그림: path.join(폴더, x.그림) }));
  // 생성물 증거는 이 실행만의 폴더(생성물.새-<표>)에 따로 써 두고(GPT -c GE7 — 같은 검수의 두 Fable 실행이 한 임시 폴더를 나눠 쓰면 남의 증거를
  // 옮긴다), 아래 같은 판 확인을 다 지난 뒤에만 검수 폴더 잠금 안에서 증거와 증명을 함께 바꿔 넣는다(GPT 다시 검수 GC2 · -c GE8) — 거절되면 처음
  // 검수의 증거 파일과 그 해시를 묶은 Fable 증명이 그대로 남는다.
  const 새곳 = `생성물.새-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
  let 자료;
  try {
    자료 = await 자료모으기(설정, 폴더, { 시험, 캡처, 캡처하위: '캡처-페이블', 캡처판: ['후'], 앞장들, 알리기, 생성물곳: 새곳 });
    // 끝이 커밋이면 스냅샷을 커밋에서 읽어 자료모으기의 앞뒤 대조가 작업본 변화를 못 본다 — 시험이 범위 파일을 고쳤거나 그사이 HEAD가 움직였으면 멈춘다
    if (판.끝 !== '작업본') {
      const 머리지금 = 커밋풀기('HEAD', 설정.저장소).커밋, 미커밋 = 미커밋경로들(설정.저장소, 페이블범위(설정));
      if (머리지금 !== 판.머리.커밋) throw new Error(`페이블 중 작업본 HEAD가 움직였다(${판.머리.커밋.slice(0, 9)} → ${머리지금.slice(0, 9)}) — 다시 페이블을 부른다`);
      if (미커밋.length) throw new Error(`페이블 중 범위 파일이 바뀌었다(${경로글(미커밋)}) — 시험이 고친 파일이면 되돌리고 다시 페이블을 부른다`);
    }
    // 「전」은 준비 때 그림이다 — 그때 끼운 공개본(.앞판) 기록도 그대로 잇는다(Fable 요약의 「전 = …」)
    if (자료.화면 && 목록.화면?.전앞판) 자료.화면.전앞판 = 목록.화면.전앞판;
    // 생성물 칸이 있는 검수(GPT GB1): 처음 검수와 같은 명세 · 대본 · 재현 · 배포 후보 · 앞판으로만 Fable 자료를 다시 뜬다. 처음 고리 판정과 공개는
    // 처음 증명의 후보 · 앞판으로 대조하므로, 그것이 바뀐 뒤 뜨면 Fable만 다른 판을 본다. 고쳐서 후보가 바뀌었으면 새 이름으로 준비한다.
    if (목록.증명?.생성물 || 자료.생성물) {
      const 다름 = [
        정규해시(목록.증명?.생성물 ?? null) !== 정규해시(자료.생성물 ? 생성물증명(자료.생성물) : null) && '생성물 명세 · 대본 · 재현',
        정규해시(목록.증명?.배포후보 ?? null) !== 정규해시(자료.배포후보 ?? null) && '배포 후보',
        정규해시(목록.증명?.후보앞판 ?? null) !== 정규해시(자료.후보앞판?.증명 ?? null) && '앞판',
      ].filter(Boolean);
      if (다름.length) throw new Error(`생성물 칸이 있는 검수는 처음 검수와 같은 판으로만 Fable 자료를 다시 뜬다 — 바뀐 것: ${다름.join(' · ')}. 고친 원천 · 명세로 후보를 새로 짓고 새 이름으로 준비한다(--생성물)`);
    }
    if (!캡처 && (목록.화면 || 목록.가져온캡처) && 정규해시(목록.증명?.파일) !== 정규해시(자료.스냅샷)) throw new Error('소스를 고친 뒤에는 옛 캡처를 최종 검수에 재사용할 수 없다 — 캡처를 다시 한다');
    if (!시험결과 && (!시험 || !설정.시험.length) && 목록.시험 && (정규해시(목록.증명?.파일) !== 정규해시(자료.스냅샷) || 정규해시(목록.증명?.배포후보) !== 정규해시(자료.배포후보))) throw new Error('소스·배포 후보를 고친 뒤에는 옛 TAP를 최종 검수에 재사용할 수 없다 — 시험을 다시 돌리거나 --시험결과 <현재판.tap>를 명시한다');
    if (시험결과) 자료.시험.명령 = `(현재 판으로 명시 수신한 TAP ${path.basename(시험결과)})`;
    if (!시험 && 목록.시험) 자료.시험 = 목록.시험;
    if (!캡처 && 목록.화면) 자료.화면 = 목록.화면;
    if (!캡처 && 목록.가져온캡처) 자료.가져온캡처 = 목록.가져온캡처;
  } catch (e) { 생성물새버리기(폴더, 새곳); throw e; }
  return 잠근채(폴더, () => {
    let 바꿈;
    try { 바꿈 = 생성물바꿔넣기(폴더, 새곳); } catch (e) { 생성물새버리기(폴더, 새곳); throw e; }
    let 글;
    try {
      글쓰기(path.join(폴더, 'diff.patch'), 자료.전체diff);
      // 증명의 머리는 자료를 뜬 끝(작업본이면 지금 HEAD)이다 — 합침 고리가 이 머리를 앞 판의 바탕으로 쓴다
      const 뜬머리 = 판.끝 === '작업본' ? 판.머리 : 판.끝, 준비머리 = 목록.끝 === '작업본' ? 목록.머리커밋?.커밋 ?? null : 목록.끝.커밋;
      const 지금 = { 파일: 자료.파일들.map(({ diff, ...f }) => f), 끝: 판.끝, ...(판.끝 === '작업본' ? { 작업본머리: 판.머리 } : {}), 준비뒤커밋: 사이커밋들(설정.저장소, 준비머리, 뜬머리.커밋),
        시험: 자료.시험 || null, 화면: 자료.화면 || null, 가져온캡처: 자료.가져온캡처 || null, 배경: 자료.배경 || null, 때: new Date().toISOString(), 증명: 최종입력증명(목록, 자료, 폴더, 뜬머리.커밋) };
      내용넣기(폴더, 자료.내용);
      writeJson(path.join(폴더, '페이블자료.json'), 지금);
      지적표쓰기(폴더, 지적표읽기(폴더));
      글 = 페이블쓰기(폴더, 목록, 지금);
    } catch (e) {
      // 증명을 다 쓰지 못했으면 옛 증거를 제자리에 돌린다 — 반쯤 쓴 새 증명은 옛 증거와 해시가 맞지 않아 판정이 멈춘다(열린 쪽으로 틀리지 않는다).
      try { 바꿈.되돌리기(); } catch (e2) { e.message += ` (옛 생성물 증거 되돌리기도 실패: ${e2.message})`; }
      throw e;
    }
    바꿈.끝내기();
    return 글;
  });
}

/** 공식 앱/CLI에서 받은 동일 묶음의 응답을 수신한다. 새 모델 호출기는 만들지 않는다. */
export function 검수받기(폴더, 누구, 묶음이름, 원문) {
  const 목록 = readJson(path.join(폴더, '묶음.json'));
  // 다시 검수 묶음은 Fable도 같은 묶음을 읽고 답한다(화면의 Fable 재확인 · GPT·아르곤이 다 막혔을 때)
  const 받는검수자 = ['Claude', 'GPT', '아르곤', ...(목록.갈래 === '델타' ? ['Fable'] : [])];
  if (!받는검수자.includes(누구)) throw new Error(`--검수자는 ${받는검수자.join('|')}`);
  if (누구 === '아르곤' && 카본검수금지인가(목록.정책)) {
    throw new Error(카본작성금지정책(목록.정책)
      ? '카본 직접 작성 묶음(판 10)은 같은 모델 자기 검수를 하지 않는다 — GPT · Claude를 쓴다'
      : 'Gemini 작성 묶음(판 9)은 같은 회사 모델(카본)로 검수하지 않는다 — GPT · Claude를 쓴다');
  }
  if (누구 === 'GPT' && 목록.정책?.아스트라 === true) {
    throw new Error('아스트라 필수 묶음은 외부 검수받기로 덮어쓸 수 없다 — 공식 Codex CLI(GPT <이름>)로 실행한다');
  }
  if (누구 === 'Claude' && 핵심백엔드정책(목록.정책)) {
    throw new Error('핵심 백엔드 Claude 검수는 외부 검수받기로 덮어쓸 수 없다 — 공식 Claude CLI(Claude <이름>)로 Fable 5.2를 실행한다');
  }
  const b = 목록.묶음.find(x => x.이름 === 묶음이름);
  if (!b || 목록.판 !== 2) throw new Error('현재 판의 묶음 이름이 필요하다');
  if (sha(fs.readFileSync(path.join(폴더, b.파일))) !== b.sha256) throw new Error('입력 SHA가 다르다');
  const 답 = 페이블답읽기(원문), 대조 = 답대조(b, 답);
  if (대조.상태 !== '읽음') throw new Error(`응답 검증 실패: ${대조.검증오류.join(' / ')}`);
  const r = { 묶음: b.이름, 입력sha256: b.sha256, 원문, 답, ...대조, 모델: `${누구} 공식 앱/CLI 외부 수신`, 보낸때: new Date().toISOString() };
  잠근채(폴더, () => {
    writeJson(path.join(폴더, `${누구}-${b.이름}.json`), r);
    const 표 = 지적표읽기(폴더);
    검수자지적넣기(표, 누구, b.이름, 답지적들(목록, 답));
    지적표쓰기(폴더, 표);
  });
  return r;
}

export function 페이블받기(폴더, 원문, { 새로 = false } = {}) {
  const 목록 = readJson(path.join(폴더, '묶음.json'));
  // 다시 검수 묶음: Fable도 묶음 A를 읽은 답으로 받는다(입력 SHA·끝 표식·다시 볼 지적 대조) — 돌려주는 것은 그 Fable 지적 번호
  if (목록.갈래 === '델타') { 검수받기(폴더, 'Fable', 목록.묶음[0].이름, 원문); return 지적표읽기(폴더).지적.filter(x => x.출처 === 'Fable').map(x => x.번호); }
  const 증명 = readJson(path.join(폴더, '페이블자료.json')).증명;
  if (목록.판 !== 2 || !증명) throw new Error('최종 검수 입력 증명이 없다 — 새 이름으로 준비한다');
  const 답 = 페이블답읽기(원문);
  return 지적표고치기(폴더, 표 => 페이블지적넣기(표, 답, { 새로, 증명, 원문 }));
}

function 증명맞나(p) {
  if (!p || !Array.isArray(p.파일) || !Array.isArray(p.항목)) return false;
  const { 검토입력해시, 표식, ...body } = p;
  return 정규해시(body) === 검토입력해시 && 표식 === `END_OF_FINAL_REVIEW_${검토입력해시}`;
}
const 지적같음 = (t, x) => t.출처 === x.출처 && t.등급 === x.등급 && t.위치 === x.위치 && t.인용 === x.인용 && t.문제 === x.문제;
const 대상열쇠 = (고리, 번호) => `${고리}\u0000${번호}`;
const 대상번호 = id => String(id ?? '').trim().replace(/^\[|\]$/g, '');
/** 다시 검수 답이면 findings에 「풀리지 않음」을 그 지적의 위치·인용으로 붙인다 — 받을 때와 확인할 때 같은 글이라 처리가 이어진다. */
export function 답지적들(목록, 답) {
  const 지적 = Array.isArray(답?.findings) ? 답.findings : [];
  if (목록?.갈래 !== '델타' || !Array.isArray(답?.targets)) return 지적;
  return [...지적, ...(목록.대상 || []).flatMap(t => {
    const v = 답.targets.find(x => 대상번호(x?.id) === t.아이디);
    return v && v.resolved === false ? [{ grade: t.등급, location: t.위치, quote: t.인용, fix: t.방향 || '',
      problem: `다시 검수에서 풀리지 않았다(앞 ${t.고리} ${t.번호}): ${String(v.note ?? '').trim() || '근거 없음'} — 원래 지적: ${t.문제}` }] : [];
  })];
}
/** 카본(아르곤) 전 계정 한도 생략 증거의 확인 시각이 실제 전송 시각(보낸때) 전후 30분 안이고 미래가 아닌지 긍정형으로 검증한다(미검증 저장값 초는 기한 연장에 쓰지 않는다). */
function 아르곤확인시각유효(r, 지금ms = Date.now()) {
  const 확인ms = Date.parse(r?.차단증거?.계정점검?.확인때);
  const 보낸ms = Date.parse(r?.보낸때);
  return Number.isFinite(확인ms)
    && Number.isFinite(보낸ms)
    && 확인ms <= 지금ms + 5 * 60_000
    && Math.abs(확인ms - 보낸ms) <= 30 * 60_000;
}
/** 아스트라 필수 묶음에 API 크레딧 경로가 섞였는지 판별한다. */
const 아스트라API경로인가 = r => Boolean(r?.API크레딧) || /API\s*크레딧/i.test(String(r?.모델 || '')) || /API\s*크레딧/i.test(String(r?.검수자 || ''));
// 2026-12-12 전면 6.3 아스트라 전환: 일상 정본도 gpt-6.3-astra · high라, 핵심 봉인(xhigh 이상 · 배너 · Pro 전용) 검사는 정책.아스트라나 모델설정.아스트라일 때 건다.
// GA4: 봉인 표시가 빠진 저장본이라도 옛·비정본 아스트라(gpt-6.2-astra 따위)나 첫 토큰만 정본인 변조 기록(gpt-6.3-astra · gpt-6.2-sol)은 봉인 검사를 건너뛰지 않는다.
const 비정본아스트라기록인가 = 모델 => (아스트라계열인가(모델) && !아스트라지정인가(모델)) || (아스트라지정인가(모델) && !아스트라모델인가(모델));
const 아스트라검사필요 = (목록, r) => Boolean(목록?.정책?.아스트라 === true || r?.모델설정?.아스트라 === true || 비정본아스트라기록인가(r?.모델설정?.모델) || 비정본아스트라기록인가(r?.모델));
/**
 * GA2 · GA3 · A1: 봉인 검사 대상이 아닌 일상 정본 아스트라 요청(모델설정.모델이 gpt-6.3-astra)의 응답 검증(유효 시 null, 위반 시 거절 사유).
 * 일상은 추론 high를 그대로 받되, 실제 모델 확인 증거(공식 CLI 배너 cli-banner 또는 사건 cli-event)가 반드시 있어야 하고,
 * 저장된 배너 · 사건 원문을 다시 읽어 정본 아스트라인지 대조한다. 무료 API 크레딧 응답과 다른 모델(Sol 강등 · Luna 위조) 응답은 막는다.
 * 메타(모델설정 · 모델)가 빠졌거나 변조돼도 배너 · 사건 증거가 남아 있으면 검사에 들어간다.
 */
const 첫모델토큰 = 모델 => String(모델 ?? '').split(' · ')[0].trim();
const 빈값아님 = v => v != null && String(v).trim() !== '';
function 저장사건파싱(모델사건) {
  try {
    const 파싱 = 공식CLI사건파싱(typeof 모델사건 === 'string' ? JSON.parse(모델사건) : 모델사건);
    return 파싱 || { 모델: null, 추론: null, 충돌: false, 없음: true };
  } catch { return { 모델: null, 추론: null, 충돌: false, 읽기실패: true }; }
}
// 정책 판 1~10 목록과 정책이 없는 판 2 전 옛 목록(정책만들기는 늘 정책.판을 적는다)만 구형 호환으로 본다. 목록을 안 주면 판 11로 엄격하게 본다.
const 구형판목록인가 = 목록 => 목록 != null && (목록.정책 == null || Number(목록.정책.판) < 11);
export function 일상아스트라위반사유(r, 목록 = null) {
  if (!r || typeof r !== 'object') return null;
  const 응답첫모델 = 첫모델토큰(r.모델);
  const 배너있음 = typeof r.모델배너 === 'string' && r.모델배너.trim() !== '';
  const 사건있음 = 빈값아님(typeof r.모델사건 === 'object' ? JSON.stringify(r.모델사건) : r.모델사건);
  const 배너 = 배너있음 ? 공식CLI배너파싱(r.모델배너) : null;
  const 사건 = 사건있음 ? 저장사건파싱(r.모델사건) : null;
  const 메타없음 = !빈값아님(r?.모델설정?.모델) && !빈값아님(r.모델);
  const CLI확인표시 = r.모델확인 === 'cli-banner' || r.모델확인 === 'cli-event';
  // 답 없는 한도 · 오류 기록은 불일치로 치지 않는다. 상태로만 거르지 않는다 — 검수자판정은 상태가 「실패」여도 답이 멀쩡하면 읽은 것으로 센다
  const 답있음 = r.답 != null || (typeof r.원문 === 'string' && r.원문.trim() !== '') || (Array.isArray(r.지적) && r.지적.length > 0);
  // 진입: 요청 · 표시 모델이 정본 아스트라이거나, 메타가 비었는데 배너 · 사건 · CLI 확인 표시가 남았거나(GA1 · GA2), 구형 판 목록(1~10 · 정책 없는 옛 목록)이 아닌데 읽은 답만 남았거나(GA3), CLI 증거 자체가 아스트라 계열을 가리키면 검사한다
  const 진입 = 아스트라모델인가(r?.모델설정?.모델)
    || 아스트라모델인가(응답첫모델)
    || (메타없음 && (배너있음 || 사건있음 || CLI확인표시))
    || (메타없음 && (답있음 || r.상태 === '읽음') && !구형판목록인가(목록))
    || (CLI확인표시 && (아스트라계열인가(r.모델배너) || 아스트라계열인가(배너?.모델) || 아스트라계열인가(사건?.모델)));
  if (!진입) return null;
  const 요청 = r?.모델설정?.모델 || 응답첫모델 || '모델 미기록';
  // 무료 API 크레딧 경로는 상태와 상관없이 거절한다(한도 문구와 구분되는 검증 거절 문구 — GB6)
  if (아스트라API경로인가(r)) return `아스트라 응답은 무료 API 크레딧 경로를 허용하지 않는다(${r.모델 || r.검수자 || 'API 크레딧'})`;
  if (!답있음 && r.상태 !== '읽음') return null;
  if (!빈값아님(r.모델)) return `일상 아스트라 요청(${요청})인데 실제 응답 모델이 기록되지 않았다`;
  if (!아스트라모델인가(응답첫모델)) return `일상 아스트라 요청(${요청})과 실제 응답 모델(${r.모델})이 일치하지 않는다`;
  if (배너) {
    if (배너.충돌) return `일상 아스트라 응답의 CLI 배너 원문이 모순이다(${배너.사유})`;
    if (!배너.모델 || !아스트라모델인가(배너.모델)) return `일상 아스트라 응답의 CLI 배너가 정본 아스트라가 아니다(표시: ${r.모델}, 배너: ${배너.모델 || '모델 없음'})`;
  }
  if (사건) {
    if (사건.충돌 || !사건.모델 || !아스트라모델인가(사건.모델)) {
      return `일상 아스트라 응답의 CLI 모델 사건이 정본 아스트라가 아니다(표시: ${r.모델}, 사건: ${사건.충돌 ? '모순' : 사건.모델 || '읽을 수 없음'})`;
    }
  }
  if (r.모델확인 === 'cli-banner') {
    if (!배너) return `일상 아스트라 응답이 cli-banner 확인인데 CLI 배너 원문이 저장되지 않았다(${r.모델})`;
  } else if (r.모델확인 === 'cli-event') {
    if (!사건) return `일상 아스트라 응답이 cli-event 확인인데 CLI 사건 원문이 저장되지 않았다(${r.모델})`;
  } else {
    return `일상 아스트라 응답의 실제 모델 확인 증거(cli-banner · cli-event)가 없다(${r.모델} · ${r.모델확인 == null ? '미기록' : String(r.모델확인)})`;
  }
  return null;
}
/** GPT 응답 단일 검증 입구 — 봉인 대상이면 아스트라응답위반사유, 아니면 일상아스트라위반사유(보내기 · 앞답보존 · 판정 · 집계 · 묶음상태 · 검수확인이 모두 이것을 쓴다). */
export const GPT아스트라검증위반사유 = (목록, r) => (아스트라검사필요(목록, r) ? 아스트라응답위반사유(r) : 일상아스트라위반사유(r, 목록));
const GPT검증위반상태 = r => (아스트라API경로인가(r) ? '아스트라 API 위반' : '아스트라 불일치');
/**
 * 공식 CLI 머리표(-------- 사이) 하나를 읽는 단일 파서(GA2). GPT부르기의 시작 · 후속 배너와 저장본 검사(cli-banner)가 모두 이것을 쓴다.
 * 한 배너에 model 또는 reasoning effort 줄이 둘 이상이면 값이 같든 다르든 모순(충돌)으로 본다. 빈 값 하나는 누락(null), 둘 이상은 충돌이다.
 */
export function 공식CLI배너파싱(배너글) {
  const 본문 = typeof 배너글 === 'string' ? 배너글 : '';
  const 모델줄 = [...본문.matchAll(/^model:[ \t]*([^\r\n]*)$/gmi)].map(x => x[1].trim());
  const 추론줄 = [...본문.matchAll(/^reasoning effort:[ \t]*([^\r\n]*)$/gmi)].map(x => x[1].trim());
  if (모델줄.length > 1) return { 모델: null, 추론: null, 충돌: true, 사유: '배너에 model 필드가 중복되었다' };
  if (추론줄.length > 1) return { 모델: null, 추론: null, 충돌: true, 사유: '배너에 reasoning effort 필드가 중복되었다' };
  return { 모델: 모델줄[0] || null, 추론: 추론줄[0] || null, 충돌: false };
}
const 공식CLI사건표 = Object.freeze(Object.assign(Object.create(null), {
  'session.started': ['session', 'config'],
  'session.configured': ['session', 'config'],
  'config.loaded': ['config'],
  'thread.started': ['thread'],
  'turn.started': ['turn'],
  'turn.completed': ['turn'],
}));
const 객체문자 = (obj, k) => (obj && typeof obj === 'object' && !Array.isArray(obj) && typeof obj[k] === 'string' && obj[k].trim() ? obj[k].trim() : null);
function 공식CLI사건파싱(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e) || typeof e.type !== 'string') return null;
  const 키 = e.type;
  if (!Object.hasOwn(공식CLI사건표, 키)) return null;
  const 범위들 = [e, ...공식CLI사건표[키].map(k => (e[k] && typeof e[k] === 'object' && !Array.isArray(e[k]) ? e[k] : null)).filter(Boolean)];
  const 모델들 = new Set(), 추론들 = new Set(), 쌍들 = [];
  for (const s of 범위들) {
    const m = 객체문자(s, 'model');
    const e1 = 객체문자(s, 'model_reasoning_effort');
    const e2 = 객체문자(s, 'reasoning_effort');
    if (e1 && e2 && e1.toLowerCase() !== e2.toLowerCase()) return { type: 키, 모델: null, 추론: null, 충돌: true };
    const ef = e1 || e2;
    if (m) 모델들.add(m);
    if (ef) 추론들.add(ef);
    if (m && ef) 쌍들.push({ 모델: m, 추론: ef });
  }
  // 한 사건 안에 서로 다른 모델·추론이 충돌하거나, 모델과 추론이 서로 다른 위치(예: 최상위 effort + turn.model)에 흩어져 있으면 결합하지 않고 거절한다.
  if (모델들.size > 1 || 추론들.size > 1) return { type: 키, 모델: null, 추론: null, 충돌: true };
  if (쌍들.length) return { type: 키, 모델: 쌍들[0].모델, 추론: 쌍들[0].추론, 충돌: false };
  if (모델들.size && 추론들.size) return { type: 키, 모델: null, 추론: null, 충돌: true };
  return { type: 키, 모델: 모델들.size ? [...모델들][0] : null, 추론: 추론들.size ? [...추론들][0] : null, 충돌: false };
}
// GB6: 실제 Pro 계정 한도 표식만 본다 — 응답 검증 거절(「무료 API 크레딧 경로를 허용하지 않는다」 따위)은 한도가 아니라 남은 묶음 전송을 멈추지 않는다
const 아스트라한도오류인가 = r => /GPT 아스트라 Pro 한도\(quota\)|GPT 아스트라 필수 검수가 Pro 전 계정 한도/.test(String(r?.오류 || r?.실패원문 || r?.차단증거?.원문 || ''));
/** 아스트라 필수 묶음 응답을 허용 목록 방식으로 단일 검증한다(유효 시 null, 위반 시 거절 사유). 보내기 · 앞답보존 · 판정 · 집계 · 묶음상태가 모두 이 함수 하나를 호출한다. */
export function 아스트라응답위반사유(r) {
  if (!r || typeof r !== 'object') return '아스트라 필수 묶음 응답이 없다';
  const 실모델 = String(r.모델 || '');
  // GA4: 저장된 모델설정 · 응답 모델 자체가 옛·비정본 아스트라이거나 첫 토큰만 정본인 변조(gpt-6.3-astra · gpt-6.2-sol)면 배너가 맞아도 거절한다
  if (비정본아스트라기록인가(r?.모델설정?.모델)) return `비정본 아스트라 모델설정이 기록되었다(${r.모델설정.모델})`;
  if (비정본아스트라기록인가(r?.모델)) return `비정본 아스트라 응답 모델이 기록되었다(${r.모델})`;
  if (아스트라API경로인가(r)) return `아스트라 필수 묶음은 Pro 구독 전용이라 API 크레딧 응답을 허용하지 않는다(${실모델 || r.검수자 || 'API 크레딧'})`;
  if (!['cli-banner', 'cli-event'].includes(r.모델확인)) {
    return `아스트라 필수 묶음인데 CLI 출력에서 실제 모델·추론이 확인되지 않았다(${실모델 || '미확인'} · ${r.모델확인 == null ? '미기록' : String(r.모델확인)})`;
  }
  if (r.모델확인 === 'cli-banner') {
    if (typeof r.모델배너 !== 'string' || !r.모델배너.trim()) {
      return `아스트라 필수 묶음인데 CLI 배너 원문이 저장되지 않았다(${실모델 || '미확인'})`;
    }
    const 배너 = 공식CLI배너파싱(r.모델배너);
    if (배너.충돌) return `아스트라 필수 묶음인데 저장된 CLI 배너 원문이 모순이다(${배너.사유})`;
    const bm = 배너.모델 || '', be = 배너.추론 || '';
    if (!아스트라봉인충족인가(bm, be)) {
      return `아스트라 필수 묶음인데 저장된 CLI 배너 원문이 아스트라(xhigh 이상)가 아니다(${bm || '모델 없음'}/${be || '추론 없음'})`;
    }
  } else if (r.모델확인 === 'cli-event') {
    if (typeof r.모델사건 !== 'string' || !r.모델사건.trim()) {
      return `아스트라 필수 묶음인데 CLI 사건 원문이 저장되지 않았다(${실모델 || '미확인'})`;
    }
    let ev = null;
    try { ev = JSON.parse(r.모델사건); } catch { ev = null; }
    const 파싱 = 공식CLI사건파싱(ev);
    if (!파싱 || !아스트라봉인충족인가(파싱.모델, 파싱.추론)) {
      return `아스트라 필수 묶음인데 저장된 CLI 사건 원문이 공식 아스트라(xhigh 이상) 사건이 아니다(${ev?.type || 'type 없음'} · ${파싱?.모델 || '모델 없음'}/${파싱?.추론 || '추론 없음'})`;
    }
  }
  if (!아스트라봉인충족인가(실모델, r.수준)) {
    return `아스트라 필수 묶음인데 아스트라 모델(xhigh 이상) 응답이 아니다(${실모델 || '모델 없음'}${r.수준 ? ` / 수준 ${r.수준}` : ''})`;
  }
  return null;
}
/**
 * GA3: 정본 상향(6.2→6.3) 재시도가 실패했을 때 지우지 않고 보존할 옛 아스트라 응답인지 본다. 같은 입력의 쓸 만한 답이고,
 * Pro 구독 CLI(배너 · 사건 원문)로 옛 아스트라 계열이 허용 추론으로 응답한 기록일 때만 참이다 — Sol · API 크레딧 · 배너 누락 · 위조는 거짓이라
 * 앞 답을 덮고 유령 지적을 비우는 기존 동작(CC5)을 그대로 탄다. 보존해도 통과 판정은 아스트라응답위반사유가 계속 막는다.
 */
function 구아스트라보존대상(목록, 앞결과, 입력sha) {
  if (!(쓸만한가(앞결과) && 앞결과?.입력sha256 === 입력sha && 아스트라검사필요(목록, 앞결과) && !아스트라API경로인가(앞결과))) return false;
  let 파싱 = null;
  if (앞결과.모델확인 === 'cli-banner') {
    if (typeof 앞결과.모델배너 !== 'string' || !앞결과.모델배너.trim()) return false;
    파싱 = 공식CLI배너파싱(앞결과.모델배너);
  } else if (앞결과.모델확인 === 'cli-event') {
    if (typeof 앞결과.모델사건 !== 'string' || !앞결과.모델사건.trim()) return false;
    let ev = null;
    try { ev = JSON.parse(앞결과.모델사건); } catch { return false; }
    파싱 = 공식CLI사건파싱(ev);
  } else return false;
  if (!파싱 || 파싱.충돌 || !구아스트라봉인충족인가(파싱.모델, 파싱.추론)) return false;
  return 구아스트라봉인충족인가(앞결과.모델, 앞결과.수준);
}
/** 검수자마다 묶음 답을 읽어 끝까지 읽혔는지(valid)·한도·로그인 막힘 증거(blocked)·문제·쓸 답·원문 지적을 모은다. 어느 검수가 필요한지는 부르는 쪽이 정한다. */
function 검수자판정(폴더, 목록, 결과, 사유) {
  const valid = {}, blocked = {}, 한도 = {}, 로그인막힘 = {}, 문제 = {}, 답들 = {}, rawFindings = [];
  for (const 누구 of Object.keys(결과)) {
    let complete = true, block = false, failed = false, 한도만 = true, 로그인만 = true;
    문제[누구] = []; 답들[누구] = {};
    for (const b of 목록.묶음) {
      if (sha(fs.readFileSync(path.join(폴더, b.파일))) !== b.sha256) { 사유.push(`묶음 ${b.이름} 입력 SHA 불일치`); failed = true; }
      const r = 결과[누구].find(x => x.묶음 === b.이름);
      if (!r) { complete = false; continue; }
      if (r.상태 === '보내는 중') { 사유.push(`${누구} ${b.이름} 보내는 중`); complete = false; failed = true; continue; }
      if (r.입력sha256 !== b.sha256) { 문제[누구].push(`${누구} ${b.이름} 응답 입력 SHA 불일치`); failed = true; complete = false; continue; }
      const 아르곤증거부가 = 누구 === '아르곤' && r.상태 === '막힘' && !r.원문 && r.계정점검
        ? { 자동점검: true, 계정점검: r.계정점검 } : null;
      if (r.차단증거 && 정규해시(r.차단증거) === 정규해시(막힘증거(누구, r.실패원문, r.몫?.앞, 아르곤증거부가))) {
        block = true; complete = false;
        const 확인시각유효 = 누구 !== '아르곤' || 아르곤확인시각유효(r);
        if (!한도생략인가(누구, r.차단증거) || !확인시각유효) 한도만 = false;
        if (r.차단증거.종류 !== '로그인') 로그인만 = false;
        continue;
      }
      let answer;
      try { answer = 페이블답읽기(r.원문); } catch { answer = null; }
      const errors = 응답검사(answer, b);
      if (누구 === 'GPT') {
        const 위반 = GPT아스트라검증위반사유(목록, r);
        if (위반) errors.push(위반);
      }
      if (errors.length) { complete = false; failed = true; 문제[누구].push(`${누구} ${b.이름}: ${errors.join(', ')}`); }
      else { 답들[누구][b.이름] = answer; for (const f of 답지적들(목록, answer)) rawFindings.push({ 누구, 묶음: b.이름, f }); }
    }
    valid[누구] = complete && !failed;
    blocked[누구] = block && !failed;
    한도[누구] = block && !failed && 한도만;   // 막힌 묶음이 모두 한도 증거 — GPT는 이때 생략으로 친다, 로그인이 섞였으면 대신
    로그인막힘[누구] = block && !failed && 로그인만;
  }
  return { valid, blocked, 한도, 로그인막힘, 문제, 답들, rawFindings };
}
/** 머리 커밋은 검수자가 읽은 묶음 글(입력 SHA로 답에 묶임)의 머리말 「머리 커밋: <커밋>」 줄로 묶는다 — 증명 해시만으로는 고쳐 다시 셀 수 있다.
 *  머리말은 규칙 칸(첫 「## 이번 변경」 앞)만 본다 — 배경 · diff에 같은 글이 있어도 세지 않는다. 줄이 하나도 없으면 그 줄 전에 만든 묶음이라 머리를 쓰지 않고(null — 합침만이 받지 않는다),
 *  줄이 묶음마다 하나씩 증명의 머리와 같을 때만 그 머리를 쓴다. 다르면 사유. */
export function 묶인머리(글들, 증명머리) {
  const 찾음 = 글들.map(글 => { const i = String(글).indexOf('\n\n## 이번 변경\n'); return i < 0 ? [] : [...글.slice(0, i).matchAll(/^머리 커밋: (.*)$/gm)].map(m => m[1].trim()); });
  if (찾음.every(xs => !xs.length)) return { 머리: null, 사유: [] };
  if (!증명머리 || 찾음.some(xs => xs.length !== 1 || xs[0] !== 증명머리)) return { 머리: null, 사유: ['검수 묶음 글에 적힌 머리 커밋이 증명의 머리 커밋과 다르다'] };
  return { 머리: 증명머리, 사유: [] };
}
const 묶음글들 = (폴더, 묶음) => 묶음.map(b => { try { return fs.readFileSync(path.join(폴더, b.파일), 'utf8'); } catch { return ''; } });
export const 검수자없음사유 = '필수 검수자가 모두 한도 생략되어 실제로 읽은 검수자가 없다 — 한쪽이라도 몫이 돌아온 뒤 다시 보낸다';
/** 처음 고리(준비한 묶음): 정책·필수 검수(Claude 백엔드는 GPT → 아르곤 → Fable)·Fable 최종과 이 고리가 검수한 최종 후보. */
function 처음고리판정(폴더, 목록, 지금대조) {
  const 사유 = [];
  // 옛 판 묶음은 그 판으로 다시 만들어 대조하고, 판정도 봉인된 그 판의 대체 순서로 한다(필수는 실제필수 — 옛 판 1의 [아르곤, GPT]도 GPT 하나).
  const 정책 = 정책만들기(목록.설정, 목록.파일, { 판: 목록.정책?.판 ?? 1, 원천판: 목록.증명.파일, ...(지금대조 ? {} : { 후보: 목록.증명.배포후보 ?? null }) });
  if (정규해시(정책) !== 정규해시(목록.정책) || 정규해시(정책) !== 정규해시(목록.증명.정책)) 사유.push('검수 정책이 준비 뒤 바뀌었다');
  if (정규해시(목록.묶음.map(b => b.sha256)) !== 정규해시(목록.증명.항목)) 사유.push('검수 묶음 목록이 준비 뒤 바뀌었다');
  // 생성물(2026-11-21 · 설계 주인 11-21): 바탕 재현이 안 된 항목은 본문 차이 항목이 묶음에 실려 있어야 한다 — 검수자가 그 항목까지 읽어야 충족이다.
  // 다실림(GPT GB2): 항목 번호 그대로(앞-…)이거나, 쪼갠 조각(앞에 a · b … · z<수>를 붙인 번호, 제목 끝 「(조각 k/n)」)이 1/n부터 n/n까지 다 실렸다.
  // 실린 번호는 목록에 있고 그 묶음 글에 머리줄(### [번호] 제목)로도 있는 번호다 — 목록에만 남은 번호는 실린 것이 아니다(GPT -c GE5).
  // 묶음 글은 위에서 입력 SHA로 묶인 파일이다. 목록 번호의 머리줄이 그 묶음 글에 없으면 두 자료가 어긋난 것이라 사유로 둔다.
  // 근사 대조는 spec-2-2r에만 쓴다(결정 11-25). 근사 허용 밖 명세로 지은 증명에 바탕 재현이 안 된 항목이 있으면 충족이 아니다 — 준비가
  // 멈추는 잣대(생성물근사확인)를 확인도 증명에서 다시 본다. 모든 항목이 바탕 재현 같음인 명세는 어느 명세든 선다.
  // 시험 실행 표지로 허용 목록을 건너뛰고 지은 증명은 표지가 꺼져 있든 켜져 있든 충족이 아니다 — 시험 환경에서 지은 검수가 공개를 통과하지 못하게(설계 주인 11-22).
  if (목록.증명.생성물?.허용목록건너뜀) 사유.push('생성물 증명에 「허용 목록 건너뜀」 표시가 있다 — 시험 실행 표지로 허용 목록을 건너뛰고 지은 검수는 공개를 통과하지 못한다(설계 주인 11-22)');
  const 근사아래 = 목록.증명.생성물 ? 근사항목들(목록.증명.생성물.항목) : [];
  if (근사아래.length && !생성물근사인가(목록.증명.생성물.명세?.sha256)) 사유.push(`생성물 명세 sha256 ${String(목록.증명.생성물.명세?.sha256 ?? '없음').slice(0, 12)}가 근사 허용 목록 밖인데 바탕 재현이 안 된 항목이 있다(${근사아래.map(x => x.경로).join(' · ')}) — 근사 대조는 spec-2-2r에만 쓴다(결정 11-25)`);
  const 글들 = 목록.증명.생성물 ? 묶음글들(폴더, 목록.묶음) : [];
  const 머리줄들 = 글들.flatMap(글 => [...글.matchAll(/^### \[([^\]\s]+)\] (.*)$/gm)].map(m => ({ id: m[1], 제목: m[2] })));
  const 실린번호 = new Set();
  목록.묶음.forEach((b, k) => {
    const 이글머리 = new Set([...(글들[k] || '').matchAll(/^### \[([^\]\s]+)\] /gm)].map(m => m[1]));
    for (const id of b.항목) { if (!목록.증명.생성물 || 이글머리.has(id)) 실린번호.add(id); else 사유.push(`검수 묶음 ${b.이름}의 목록 항목 ${id}가 그 묶음 글의 머리줄에 없다`); }
  });
  const 다실림 = 앞 => {
    if (!/^[A-Za-z0-9]+$/.test(String(앞))) return false;
    if ([...실린번호].some(x => x.startsWith(`${앞}-`))) return true;
    const 조각꼴 = new RegExp(`^${앞}(?:[a-z]|z\\d+)-`);
    const 조각 = 머리줄들.filter(h => 조각꼴.test(h.id) && 실린번호.has(h.id)).map(h => /\(조각 (\d+)\/(\d+)\)$/.exec(h.제목)).filter(Boolean);
    const n = 조각.length ? Number(조각[0][2]) : 0, 본 = new Set(조각.filter(m => Number(m[2]) === n).map(m => Number(m[1])));
    return n > 0 && 본.size === n && [...Array(n).keys()].every(k => 본.has(k + 1));
  };
  for (const g of 목록.증명.생성물?.항목 || []) {
    if (g.바탕재현 === true) continue;
    // 대조로 대신한 항목(설계 주인 11-21)은 그 대조 항목이 모두 묶음에 있어야 한다 — 검수자가 그 목록을 읽어야 충족이다.
    if (g.대조) {
      const 빠짐 = (g.대조.항목들 || []).filter(id => !다실림(id));
      if (!(g.대조.항목들 || []).length || 빠짐.length) 사유.push(`생성물 ${g.경로}은 ${g.대조.꼴} 대조로 대신했는데 대조 항목(${빠짐.join(', ') || '목록 없음'})이 검수 묶음에 없다`);
      continue;
    }
    const i = (목록.증명.배포후보?.항목 || []).findIndex(f => f.경로 === g.경로), 앞 = i < 0 ? null : `P${String(i + 1).padStart(2, '0')}`;
    if (!앞 || !다실림(앞)) 사유.push(`생성물 ${g.경로}은 바탕 재현이 안 됐는데 본문 차이 항목이 검수 묶음에 없다`);
  }
  // JSON 구조 차이(설계 주인 11-21): 도구가 완전함(앞 값 + 연산 → 같은 꼴로 쓰면 뒤 바이트)을 확인한 차이만 줄 차이를 대신한다. 완전하지 않거나
  // 그 항목이 묶음에 없으면 미충족이다.
  for (const j of 목록.증명.생성물?.JSON차이 || []) {
    if (j.완전 !== true) 사유.push(`생성물 JSON 구조 차이 ${j.앞}(${j.경로})가 완전하지 않다 — 앞 값에 연산을 적용해 같은 꼴로 써도 뒤 바이트가 나오지 않는다`);
    if (!/^G5\d+$/.test(String(j.앞)) || !다실림(j.앞)) 사유.push(`생성물 JSON 구조 차이 ${j.앞}(${j.경로}) 항목이 검수 묶음에 없다`);
  }
  // Claude 백엔드는 GPT 하나 — 한도·로그인으로 막혔을 때만 아르곤, 둘 다 막혔으면 Fable이 대신한다.
  const 순서 = 대체순서(정책);
  const 볼검수자 = ['아르곤', 'GPT', 'Claude'];
  const { 표, 결과 } = 잠근채(폴더, () => ({ 표: 지적표읽기(폴더), 결과: Object.fromEntries(볼검수자.map(w => [w, 결과들읽기(폴더, 목록, w)])) }));
  const { valid, blocked, 한도, 로그인막힘, 문제, 답들, rawFindings } = 검수자판정(폴더, 목록, 결과, 사유);
  // 판 11 백엔드 이원화: 핵심 백엔드는 한도 생략 불가(전원 실제 완료), 일상 백엔드 단발 순서(Claude→GPT→카본 · GPT→Opus→카본)는 무검수 차단.
  const 핵심백 = 핵심백엔드정책(정책), 일상백 = 일상백엔드정책(정책), 네온일상 = 네온일상백엔드정책(정책);
  // GPT 한도 생략: 아스트라 필수 · 핵심 백엔드 · 판 11 일상 단발 순서(Claude 작성)는 한도 생략 불가.
  const GPT생략 = !valid.GPT && Boolean(한도.GPT) && !정책.아스트라 && !핵심백 && !(일상백 && 순서);
  // Claude 한도 생략: 핵심 백엔드 · 판 11 일상 단발 순서(GPT 작성)는 한도 생략 불가.
  const Claude생략 = !valid.Claude && Boolean(한도.Claude) && !핵심백 && !(일상백 && 순서);
  // 카본(아르곤) 한도 생략: 판 10~11 네온/Gemini 일상 백엔드 초기 고리에서 전 agy 0%가 구조적으로 검증된 경우만(핵심 백엔드·화면은 불가)
  const 아르곤생략 = !valid.아르곤 && Boolean(한도.아르곤) && 목록.종류 === '백엔드' && 네온작성정책(정책) && !핵심백;
  const 대체로 = Boolean(순서) && 순서.at(-1) === 'Fable' && 순서.slice(0, -1).every(w => blocked[w]);
  if (정책.예외) for (const who of 정책.필수) 사유.push(...(문제[who] || []));
  let final = 목록.증명, finalValid = false;
  if (표.페이블) {
    const data = readJson(path.join(폴더, '페이블자료.json'));
    let answer;
    try { answer = 페이블답읽기(표.페이블.원문); } catch { answer = null; }
    const errors = 응답검사(answer, data.증명, { final: true });
    if (!증명맞나(data.증명) || 정규해시(data.증명.정책) !== 정규해시(정책) || sha(fs.readFileSync(path.join(폴더, 'diff.patch'))) !== data.증명.자료해시) errors.push('최종 검수 자료 증명 불일치');
    if (errors.length) { if (목록.종류 === '화면' || 대체로) 사유.push(`Fable: ${errors.join(', ')}`); }
    else {
      finalValid = true;
      // 화면의 A 검수 → 수정 → B 최종 검수는 정상이다. 백엔드는 대신한 Fable(앞 검수가 다 막힘)일 때만 B가 최종이다.
      if (목록.종류 === '화면' || 대체로) final = data.증명;
      for (const f of answer.findings) rawFindings.push({ 누구: 'Fable', 묶음: null, f });
    }
  }
  if (!정책.예외) {
    const GPT아스트라한도 = 결과.GPT.some(아스트라한도오류인가);
    if (목록.종류 === '화면') {
      if (카본작성금지정책(정책)) {
        if (정책.아스트라) {
          if (!valid.GPT) {
            사유.push(...문제.GPT, (GPT아스트라한도 || 한도.GPT || (blocked.GPT && !로그인막힘.GPT)) ? '아스트라 필수 검수는 Pro 한도 소진 시 생략으로 통과하지 않는다 — 구독 한도 초기화 후 다시 실행한다' : '아스트라 필수 GPT 검수 미완료(타 모델 대체 불가)');
          }
          if (!정책.페이블생략 && !finalValid) 사유.push('Fable 최종 검수 미완료');
        } else if (정책.페이블생략) {
          // GE3 · E1: 카본 직접 작성 페이블생략 화면도 단일 계정 GPT 한도로는 Fable 대체 통과를 허용하지 않는다(전 계정 한도 또는 로그인 막힘만 허용).
          if (!valid.GPT && !한도.GPT && !로그인막힘.GPT) 사유.push(...문제.GPT, '필수 GPT 검수 미완료(미전송·단일 계정 한도는 예외가 아니다)');
          else if (!finalValid && !valid.GPT && (한도.GPT || 로그인막힘.GPT)) 사유.push('Fable 생략 묶음이지만 GPT가 전 계정 한도·로그인으로 막혀 Fable 검수로 대신해야 한다');
        } else {
          if (!valid.GPT && !GPT생략 && !로그인막힘.GPT) {
            사유.push(...문제.GPT, '필수 GPT 검수 미완료(미전송·단일 계정 한도는 예외가 아니다)');
          }
          if (!finalValid) 사유.push('Fable 최종 검수 미완료');
        }
      } else if (정책.작성자 === 'Gemini' && !(정책.판 >= 10)) {
        if (정책.페이블생략) {
          if (!valid.Claude && !blocked.Claude) 사유.push(...문제.Claude, '필수 Claude 검수 미완료(미전송은 한도 예외가 아니다)');
          else if (!finalValid && !valid.Claude && blocked.Claude && !Claude생략) 사유.push('Fable 생략 묶음이지만 Claude가 한도·로그인으로 막혀 Fable 검수로 대신해야 한다');
        } else {
          // 판 9 Gemini 기본 화면(GPT+Fable): GPT 전체 Pro 한도 생략 또는 로그인 막힘만 Fable 단독 통과, 단일 계정 한도·미전송은 차단
          if (!valid.GPT && !GPT생략 && !로그인막힘.GPT) 사유.push(...문제.GPT, '필수 GPT 검수 미완료(미전송·단일 계정 한도는 예외가 아니다)');
          if (!finalValid) 사유.push('Fable 최종 검수 미완료');
        }
      } else {
        // Claude 작성 · 판 6~9 카본 작성 · 판 10 네온/Gemini 작성 화면: 카본 1차 → Fable 최종(생략 시 카본, 막히면 Fable)
        if (!valid.아르곤 && !blocked.아르곤) 사유.push(...문제.아르곤, '필수 아르곤 검수 미완료(미전송은 한도 예외가 아니다)');
        if (!finalValid && !정책.페이블생략) 사유.push('Fable 최종 검수 미완료');
        else if (!finalValid && !valid.아르곤 && blocked.아르곤) 사유.push('Fable 생략 묶음이지만 아르곤이 한도·로그인으로 막혀 Fable 검수로 대신해야 한다');
        if (정책.아스트라 && !valid.GPT) {
          사유.push(...문제.GPT, (GPT아스트라한도 || 한도.GPT || (blocked.GPT && !로그인막힘.GPT)) ? '아스트라 필수 검수는 Pro 한도 소진 시 생략으로 통과하지 않는다 — 구독 한도 초기화 후 다시 실행한다' : '아스트라 필수 GPT 검수 미완료');
        }
      }
    } else if (!순서) {
      // GPT · 판 9 Gemini · 판 10~11 네온/Gemini · 판 10~11 카본 · 판 11 핵심 백엔드
      for (const who of 정책.필수) {
        if (valid[who]) continue;
        // 판 11 네온 일상 백엔드: GPT가 한도·로그인으로 막히면 같은 회사(카본) 단독 통과 불가 → 타사 Claude(Opus 5.6)가 반드시 대신 읽어야 통과
        if (네온일상 && who === 'GPT') {
          if (GPT생략 || blocked.GPT) {
            if (valid.Claude) continue;
            사유.push(...(문제.Claude || []), blocked.Claude
              ? '네온 작성 일상 백엔드에서 GPT·Claude가 모두 한도·로그인으로 막혀 타사 검수가 없다 — 같은 회사(카본) 단독 통과는 불가하므로 타사 한도 복구 뒤 다시 보낸다'
              : '네온 작성 일상 백엔드에서 GPT가 막혀 같은 회사(카본) 단독 통과는 불가 — 타사 Claude(Opus 5.6) 검수로 대신해야 한다(모든 묶음을 끝까지 읽어야 친다)');
            continue;
          }
          사유.push(...문제.GPT, '네온 작성 일상 백엔드 필수 GPT 검수 미완료 — 미전송·일반 실패는 대신하지 않는다');
          continue;
        }
        if (who === 'GPT' && GPT생략) continue;
        if (who === 'Claude' && Claude생략) continue;
        if (who === '아르곤' && 아르곤생략) continue;
        if (who === 'GPT' && 정책.아스트라) {
          사유.push(...문제.GPT, (GPT아스트라한도 || 한도.GPT || (blocked.GPT && !로그인막힘.GPT))
            ? '아스트라 필수 검수는 Pro 한도 소진 시 생략으로 통과하지 않는다 — 구독 한도 초기화 후 다시 실행한다'
            : '아스트라 필수 GPT 검수 미완료(타 모델 대체 불가)');
          continue;
        }
        // 판 10~11 네온/Gemini 백엔드 및 판 11 핵심 백엔드 초기 고리에서 카본은 타 모델로 대체하지 않는다(재검수 대리만 허용).
        const 대신들 = ((네온작성정책(정책) || 핵심백) && who === '아르곤') ? [] : 대신할검수자(정책, who).slice(1);
        if (대신들.length && blocked[who]) {
          if (대신들.some(w => valid[w])) continue;
          사유.push(...대신들.flatMap(w => 문제[w] || []), 대신들.every(w => blocked[w])
            ? `${정책.작성자} 작성 작업의 필수 ${who} 자리를 ${[who, ...대신들].join('·')} 모두 한도·로그인으로 못 채웠다 — 더 내려가지 않는다. 몫이 돌아온 뒤 다시 보낸다(--다시)`
            : `${정책.작성자} 작성 작업의 필수 ${who} 검수가 한도·로그인으로 막혀 ${대신들.join('·')} 검수로 대신해야 한다(모든 묶음을 끝까지 읽어야 친다)`);
          continue;
        }
        사유.push(...문제[who], `${정책.작성자} 작성 작업의 필수 ${who} 검수 미완료 — ${핵심백 ? '핵심 백엔드는 한도 생략·대체 없이 모든 필수 검수자가 완료해야 한다' : 대신들.length ? '미전송·일반 실패는 대신하지 않는다' : '한쪽 검수 대체 정책 없음'}`);
      }
    } else {
      for (const [k, who] of 순서.entries()) {
        const 대신 = k ? ` — ${순서.slice(0, k).join('·')} 검수가 한도·로그인으로 막혀 대신하는 검수` : '';
        if (who === 'Fable') { if (!finalValid) 사유.push(`필수 검수(${순서.slice(0, k).join('·')})가 한도·로그인으로 막혀 Fable 대체 검수 필요`); break; }
        if (valid[who]) break;
        if (who === 'GPT' && GPT생략) break;
        if (who === 'Claude' && Claude생략) break;
        if (who === 'GPT' && 정책.아스트라) {
          사유.push(...문제.GPT, (GPT아스트라한도 || 한도.GPT || (blocked.GPT && !로그인막힘.GPT))
            ? '아스트라 필수 검수는 Pro 한도 소진 시 생략으로 통과하지 않는다 — 구독 한도 초기화 후 다시 실행한다'
            : '아스트라 필수 GPT 검수 미완료(타 모델 대체 불가)');
          break;
        }
        if (!blocked[who]) { 사유.push(...문제[who], `필수 ${who} 검수 미완료(미전송은 한도 예외가 아니다)${대신}`); break; }
        if (k === 순서.length - 1) { 사유.push(...문제[who], `${순서.join('·')} 검수가 모두 한도·로그인으로 막혀 실제로 읽은 검수자가 없다 — 한쪽이라도 몫이 돌아온 뒤 다시 보낸다`); break; }
      }
    }
    // 한도 생략 때문에 어느 검수자도 끝까지 읽지 않은 묶음이 남으면 통과가 아니다(판 11 백엔드는 전 행 무검수 전면 차단).
    const 읽은묶음 = new Set(볼검수자.flatMap(w => Object.keys(답들[w] || {})));
    const 안읽은묶음있음 = !finalValid && 목록.묶음.some(b => !읽은묶음.has(b.이름));
    const GPT필요 = 목록.종류 === '백엔드' && !순서 && 정책.필수.includes('GPT');
    const 아르곤필요 = 목록.종류 === '백엔드' && !순서 && 정책.필수.includes('아르곤');
    if ((!GPT필요 || GPT생략) && Claude생략 && (!아르곤필요 || 아르곤생략) && 안읽은묶음있음) 사유.push(검수자없음사유);
    else if ((일상백 || 핵심백) && 안읽은묶음있음 && !사유.length) 사유.push(검수자없음사유);
  }
  for (const f of final.보조파일 || []) if (sha(fs.readFileSync(안전경로(폴더, f.경로))) !== f.sha256) 사유.push(`최종 검수의 캡처·시험 자료 변경: ${f.경로}`);
  // 머리: 준비 증명의 머리는 묶음 글로만 받는다 — Fable 최종 증명의 머리는 Fable이 돌려준 검토 입력 해시에 묶여 있다
  const 머리판 = 묶인머리(묶음글들(폴더, 목록.묶음), 목록.증명.머리 ?? null);
  사유.push(...머리판.사유);
  const 페이블최종 = final !== 목록.증명;
  // 웹 카본(12-16, 사고 수준 「높음」 — 가장 높은 단계)과 AI 스튜디오 카본(12-17, 사고 High)도 agy high와 같은 전체 판 확인이다.
  // 이 답들을 빼면 웹 · 스튜디오로 본 백엔드마다 끝 판 카본을 한 번 더 부른다
  const 카본전체판확인 = !페이블최종 && valid.아르곤 && 결과.아르곤.length > 0
    && 결과.아르곤.every(r => r.모델 === `${ARGON.model}-${기본수준.백엔드}` || r.모델 === 카본웹모델 || r.모델 === 카본스튜디오모델);
  return { 정책, 표, rawFindings, 사유, 최종: 페이블최종 ? final : { ...final, 머리: 머리판.머리 }, 페이블최종, 대상판정: new Map(), GPT생략, Claude생략, 아르곤생략, 카본전체판확인 };
}
/** 다시 검수 고리(고친 diff만): 증명·묶음·diff가 그대로인지, 그 지적을 낸 검수자(한도·로그인으로 막혔으면 다음 차례)가 끝까지 읽었는지, 다시 볼 지적마다 풀었는지. */
function 다시고리판정(폴더, 목록) {
  const 사유 = [], p = 목록.증명, 정책 = 목록.정책, b0 = 목록.묶음[0];
  if (정규해시(정책) !== 정규해시(p.정책)) 사유.push('검수 정책이 준비 뒤 바뀌었다');
  if (목록.묶음.length !== 1 || 정규해시(목록.묶음.map(b => b.sha256)) !== 정규해시(p.항목)) 사유.push('검수 묶음 목록이 준비 뒤 바뀌었다');
  if (!Array.isArray(p.대상) || !Array.isArray(p.검수자들) || 정규해시(목록.대상) !== 정규해시(p.대상) || 정규해시(목록.검수자들) !== 정규해시(p.검수자들) || 정규해시(b0.대상 || []) !== 정규해시(p.대상.map(t => t.아이디))) 사유.push('다시 볼 지적·다시 검수자가 준비 뒤 바뀌었다');
  else if (정규해시(다시검수자들(정책, p.대상, { 끝판: p.끝판 === true })) !== 정규해시(p.검수자들)) 사유.push('다시 검수자가 정책·다시 볼 지적과 맞지 않는다');
  if (정규해시({ 파일: p.파일, 배포후보: p.배포후보 ?? null }) !== p.새후보해시) 사유.push('지금 후보 해시가 맞지 않는다');
  if (!Array.isArray(p.앞판) || 정규해시(p.앞판.map(f => f.경로)) !== 정규해시(p.파일.map(f => f.경로)) || 정규해시(바뀐경로들(p.앞판, p.파일, p.앞후보 ?? null, p.배포후보 ?? null)) !== 정규해시(p.바뀐경로)) 사유.push('바뀐 경로가 앞 판·지금 판과 맞지 않는다');
  if (!fs.existsSync(path.join(폴더, 'diff.patch')) || sha(fs.readFileSync(path.join(폴더, 'diff.patch'))) !== p.자료해시) 사유.push('다시 검수 diff가 준비 뒤 바뀌었다');
  // 검수자가 읽은 묶음 글(입력 SHA로 답에 묶임)이 이 증명의 앞·지금 후보와 머리 커밋을 말해야 한다
  const 글0 = 묶음글들(폴더, [b0])[0];
  if (!글0.includes(`앞 후보 ${p.앞?.후보해시} → 지금 후보 ${p.새후보해시}`)) 사유.push('다시 검수 묶음 글이 증명의 앞·지금 후보와 맞지 않는다');
  const 머리판 = 묶인머리([글0], p.머리 ?? null);
  사유.push(...머리판.사유);
  for (const f of p.보조파일 || []) if (sha(fs.readFileSync(안전경로(폴더, f.경로))) !== f.sha256) 사유.push(`다시 검수의 시험 자료 변경: ${f.경로}`);
  const 다시검수자목록 = Array.isArray(p.검수자들) ? p.검수자들 : [];
  const 볼검수자 = ['아르곤', 'GPT', 'Claude', 'Fable'];
  const { 표, 결과 } = 잠근채(폴더, () => ({ 표: 지적표읽기(폴더), 결과: Object.fromEntries(볼검수자.map(w => [w, 결과들읽기(폴더, 목록, w)])) }));
  const { valid, blocked, 한도, 문제, 답들, rawFindings } = 검수자판정(폴더, 목록, 결과, 사유);
  const 핵심백 = 핵심백엔드정책(정책), 일상백 = 일상백엔드정책(정책);
  const 다시바뀐경로 = [...(p.바뀐경로?.소스 || []), ...(p.바뀐경로?.후보 || [])];
  if (일상백 && 다시바뀐경로.some(핵심승격경로인가)) {
    사유.push(`일상 백엔드 다시 검수에서 핵심 승격 대상 경로(${다시바뀐경로.filter(핵심승격경로인가).slice(0, 3).join(', ')})가 변경되었다 — --등급 핵심으로 새로 준비한다`);
  }
  // 판 11 백엔드(일상·핵심) 다시 검수는 한도 생략으로 건너뛰지 않고 대신할검수자 타사 대리 검증을 탄다(데드락·무검수 동시 차단).
  const GPT생략 = !valid.GPT && Boolean(한도.GPT) && !정책.아스트라 && !핵심백 && !일상백;
  const Claude생략 = !valid.Claude && Boolean(한도.Claude) && !핵심백 && !일상백;
  // 그 지적을 낸 검수자가 다시 본다 — 한도·로그인으로 막힌 증거가 있을 때만 다음 차례(대신할검수자).
  // 카본(아르곤)이 낸 P0/P1 재검수는 절대 한도 생략으로 닫지 않는다 — 카본이 막히면 대신할검수자(GPT·Claude 또는 Fable)가 대리 재검증해야 한다.
  const 효력 = {};
  for (const w of 다시검수자목록) {
    if (w === 'GPT' && GPT생략) continue;   // 생략 — 효력 없음, 그 지적은 아래에서 대리 확인 또는 판 10 이하 Claude 반영으로 닫는다
    if (w === 'Claude' && Claude생략) continue;
    if (w === 'GPT' && 정책.아스트라) {
      if (valid.GPT) { 효력.GPT = 'GPT'; continue; }
      const GPT아스트라한도 = 결과.GPT.some(아스트라한도오류인가);
      사유.push(...(문제.GPT || []), GPT아스트라한도 || 한도.GPT || (blocked.GPT && !결과.GPT.every(x => x?.차단증거?.종류 === '로그인'))
        ? '아스트라 필수 다시 검수는 Pro 한도 소진 시 생략으로 통과하지 않는다 — 구독 한도 초기화 후 다시 실행한다'
        : '아스트라 필수 GPT 다시 검수 미완료(타 모델 대체 불가)');
      continue;
    }
    const 차례 = 대신할검수자(정책, w);
    for (const [k, who] of 차례.entries()) {
      if (valid[who]) { 효력[w] = who; break; }
      if (!blocked[who] || k === 차례.length - 1) { 사유.push(...(문제[who] || []), `다시 검수 ${who} 미완료(미전송은 한도 예외가 아니다)${k ? ` — ${차례.slice(0, k).join('·')} 검수가 한도·로그인으로 막혀 대신하는 검수` : ''}`); break; }
    }
  }
  // 필수 차례 밖에서 추가로 낸 지적도 같은 입력을 읽은 그 검수자가 재확인할 수 있다. 위 필수 검수와 입력 SHA 검증은 그대로 유지한다.
  const 판정자 = t => 효력[t.출처] ?? (['아르곤', 'GPT', 'Claude', 'Fable'].includes(t.출처) && valid[t.출처] ? t.출처 : undefined);
  const 대리후보 = (네온작성정책(정책)
    ? (정책.종류 === '화면' ? ['Fable', '아르곤', 'Claude'] : ['Claude', '아르곤'])
    : 카본작성금지정책(정책)
      ? (정책.종류 === '화면' ? ['Fable', 'Claude'] : ['Claude'])
      : []);
  const 대상판정 = new Map();
  for (const t of p.대상 || []) {
    const who = 판정자(t), v = who && 답들[who]?.[b0.이름]?.targets?.find(x => 대상번호(x?.id) === t.아이디);
    if (v) 대상판정.set(대상열쇠(t.고리, t.번호), { 대상: t, 풀림: v.resolved === true, 메모: v.note, 누구: who });
    // 판 10~11 네온/카본 백엔드에서 GPT가 한도로 빠진 경우: 타사 대리 검수자가 실제로 diff를 읽고 targets에 답했을 때만 닫는다(무검수 자동 닫힘 금지 · GD4).
    else if (GPT생략 && !who && t.출처 === 'GPT' && 대리후보.length) {
      const 대리 = 대리후보.find(w => valid[w] && 답들[w]?.[b0.이름]?.targets?.some(x => 대상번호(x?.id) === t.아이디));
      const dv = 대리 && 답들[대리][b0.이름].targets.find(x => 대상번호(x?.id) === t.아이디);
      if (dv) 대상판정.set(대상열쇠(t.고리, t.번호), { 대상: t, 풀림: dv.resolved === true, 메모: dv.note, 누구: 대리 });
    }
    // 판 10 이하 Claude 작성(11-18 규칙) · GPT 작성(끝판 Claude 필수)에서 GPT 한도 생략은 Claude 반영으로 닫는다(판 11 및 아스트라 필수 묶음 제외)
    else if (GPT생략 && !who && t.출처 === 'GPT' && !(정책.판 >= 11)) 대상판정.set(대상열쇠(t.고리, t.번호), { 대상: t, 풀림: true, 메모: 'GPT 한도로 다시 검수 생략 — Claude 반영으로 닫음', 누구: 'GPT(한도 생략)', 생략: true });
    // Claude · 카본(아르곤)이 낸 지적은 한도 생략으로 닫지 않는다 — 고친 diff를 읽은 답(또는 대리 재검수 답)이 있어야 닫힌다
  }
  // 다시 검수자가 한도 생략이라 이 고리를 실제로 읽은 검수자가 없는 묶음이 남으면 통과가 아니다(Claude 단독 · 판 10~11 무독 다시 고리 포함)
  const 읽은묶음 = new Set(볼검수자.flatMap(w => Object.keys(답들[w] || {})));
  const 안읽은묶음있음 = 목록.묶음.some(b => !읽은묶음.has(b.이름));
  const GPT필요 = 다시검수자목록.includes('GPT');
  const 판10GPT무독 = GPT생략 && (네온작성정책(정책) || 카본작성금지정책(정책));
  if (((!GPT필요 || GPT생략) && Claude생략 || 판10GPT무독) && 안읽은묶음있음) 사유.push(검수자없음사유);
  else if ((일상백 || 핵심백) && 안읽은묶음있음 && !사유.length) 사유.push(검수자없음사유);
  return { 정책, 표, rawFindings, 사유, 최종: { 파일: p.파일, 배포후보: p.배포후보 ?? null, 검토입력해시: p.검토입력해시, 머리: 머리판.머리 }, 페이블최종: false, 대상판정, GPT생략, Claude생략, Claude읽음: Boolean(valid.Claude) };
}
function 앞폴더(목록) {
  const 저장 = 목록.앞?.폴더;
  return 저장 && fs.existsSync(path.join(저장, '묶음.json')) ? 저장 : 폴더찾기(목록.앞?.이름);
}
/** 끝 묶음에서 앞으로 사슬(처음 검수 → 고친 diff만 다시 본 검수 …)을 따라 고리마다 판정하고, 해시 이음·P0·P1·지금 파일을 본다.
 *  지금대조: 끝 고리의 후보를 지금 파일·배포 후보와 견준다. 끝반영: '막음'(배포 판정) | '대상'(다시 만들 때 — 끝 고리의 반영한 P0·P1이 다시 볼 지적이 된다). */
function 사슬판정(끝폴더, { 저장소 = null, 지금대조 = true, 끝반영 = '막음' } = {}) {
  const 고리들 = [], 본 = new Set();
  for (let 폴더 = 끝폴더; ;) {
    const 진짜 = fs.existsSync(폴더) ? fs.realpathSync(폴더) : path.resolve(폴더);
    if (본.has(진짜)) throw new Error('다시 검수 사슬이 제자리로 돈다');
    if (본.size >= 30) throw new Error('다시 검수 사슬이 30고리를 넘는다 — 새로 준비한다');
    본.add(진짜);
    const 목록 = readJson(path.join(폴더, '묶음.json')), 이름 = 목록.이름 || path.basename(폴더), 앞말 = 본.size > 1 ? `${이름}: ` : '';
    if (목록.판 !== 2 || !증명맞나(목록.증명)) throw new Error(`${앞말}현재 소스와 연결된 검수 증명이 없다 — 새 이름으로 준비한다`);
    if (!Array.isArray(목록.묶음) || (!목록.묶음.length && !Object.hasOwn(목록.증명, '합침'))) throw new Error(`${앞말}검수 묶음이 비어 있다`);
    // 고리 갈래는 증명에 묶인 「앞」으로 정한다 — 증명 밖 「갈래」만 지워 다시 검수 고리를 처음 검수처럼 읽히지 않게
    // 합침 고리는 증명에 「앞」과 「합침」이 함께 있다 — 검수자 없이 기계 대조로 이은 고리
    const 델타 = Object.hasOwn(목록.증명, '앞'), 합침 = Object.hasOwn(목록.증명, '합침');
    if (합침 ? !델타 || 목록.갈래 !== '합침' : 델타 !== (목록.갈래 === '델타')) throw new Error(`${앞말}묶음 갈래와 증명이 맞지 않는다 — 새 이름으로 준비한다`);
    고리들.unshift({ 이름, 폴더, 목록, 델타, 합침, ...(합침 ? 합침고리판정(폴더, 목록) : 델타 ? 다시고리판정(폴더, 목록) : 처음고리판정(폴더, 목록, 지금대조)) });
    if (!델타) break;
    폴더 = 앞폴더(목록);
  }
  const n = 고리들.length, 사유 = [], 처음 = 고리들[0], 끝 = 고리들[n - 1];
  const 붙임 = (g, x) => (n > 1 ? `${g.이름}: ${x}` : x);
  for (const g of 고리들) 사유.push(...g.사유.map(x => 붙임(g, x)));
  // 이음: 다시 검수마다 앞 고리가 검수한 후보(파일·배포 후보)와 해시로 이어진다
  for (let i = 1; i < n; i++) {
    const 앞 = 고리들[i - 1], 뒤 = 고리들[i], p = 뒤.목록.증명;
    // 합침 고리는 검수 고리에만 잇는다(도구가 건너뛴다) — 합침 고리의 머리는 검수자가 읽은 글에 묶이지 않아 다음 합침의 바탕이 되지 않는다
    if (뒤.합침 && 앞.합침) { 사유.push(붙임(뒤, '합침 고리 바로 앞이 합침 고리다 — 합침만은 마지막 검수 고리에 잇는다')); continue; }
    if (정규해시(뒤.정책) !== 정규해시(처음.정책)) 사유.push(붙임(뒤, '정책이 처음 검수와 다르다'));
    const 앞후보해시 = 정규해시({ 파일: 앞.최종.파일, 배포후보: 앞.최종.배포후보 ?? null });
    if (p.앞?.후보해시 !== 앞후보해시 || p.앞?.검토입력해시 !== 앞.최종.검토입력해시 || 정규해시(p.앞후보 ?? null) !== 정규해시(앞.최종.배포후보 ?? null)) {
      사유.push(붙임(뒤, `앞 ${앞.이름}의 검수한 후보와 해시로 이어지지 않는다 — 앞 검수를 다시 받았으면 다시 검수도 새로 만든다`));
      continue;
    }
    // 앞에 없던 경로의 앞 판은 바탕 판이다(앞 검수 때 바탕과 같아 묶이지 않은 파일)
    const 앞파일 = new Map(앞.최종.파일.map(f => [f.경로, f])), 앞판경로 = new Set(p.앞판.map(f => f.경로));
    const 저장 = path.resolve(저장소 || 뒤.목록.저장소);
    if (앞.최종.파일.some(f => !앞판경로.has(f.경로))) 사유.push(붙임(뒤, '앞 판에 앞 검수의 파일이 빠졌다'));
    for (const f of p.앞판) if (정규해시(앞파일.get(f.경로) ?? 파일상태(저장, f.경로, { rev: 처음.목록.바탕.커밋, 역할: f.역할 })) !== 정규해시(f)) 사유.push(붙임(뒤, `앞 판이 앞 검수·바탕 판과 다르다: ${f.경로}`));
    // 합침 고리: 기록을 믿지 않고 앞 고리의 머리 · 최종 판과 기록한 origin 판으로 대조를 다시 돌린다(git · 내용 보관에서)
    if (뒤.합침) 사유.push(...합침다시대조(뒤, 앞, 고리들.slice(0, i), 저장).map(x => 붙임(뒤, x)));
  }
  // GPT 작성(판 5): 고친 diff를 GPT만 본 사슬은 끝 판을 Claude가 봐야 닫힌다 — 다시를 만드는 중(끝반영 '대상')에는 아직 끝이 아니다.
  // 합침 고리는 검수 고리가 아니라 건너뛰고 마지막 검수 고리로 본다(그 뒤 바이트는 기계 대조로만 바뀌었다)
  const 끝검수 = 고리들.findLast(g => !g.합침);
  if (끝반영 === '막음' && 끝검수.델타 && 끝판정책(처음.정책) && !끝검수.목록.검수자들?.includes('Claude')) 사유.push(`끝 판을 Claude가 아직 보지 않았다 — node tools/검수묶음.mjs 다시 <새 이름> --앞 ${끝.이름} --끝판`);
  // --끝판 확인은 Claude 한도 생략으로 건너뛰지 못한다 — 끝 고리에 실제로 끝까지 읽은 Claude 답이 있어야 닫힌다
  else if (끝반영 === '막음' && 끝검수.델타 && 끝판정책(처음.정책) && !끝검수.Claude읽음) 사유.push(`끝 판 Claude 확인이 한도 생략으로 비었다 — 끝판 확인은 실제 Claude 답이 있어야 한다. 몫이 돌아온 뒤 다시 <새 이름> --앞 ${끝.이름} --끝판`);
  // P0·P1: 재현 안 됨은 닫힘, 반영은 다음 다시 검수가 그 지적을 다시 봐야 닫힌다(끝 고리의 반영은 고친 diff를 또 다시 검수받는다)
  const 대상후보 = [];
  const 다시말 = (g, x) => ` — ${x.처리}: 고친 diff를 다시 검수받는다: node tools/검수묶음.mjs 다시 <새 이름> --앞 ${g.이름}`;
  const 미해결까닭 = (i, x) => {   // null = 닫힘, 글 = 미해결(덧붙일 까닭)
    const g = 고리들[i];
    if (x.처리 === '재현 안 됨') return null;
    if (x.처리 === '한계로 닫음') return 한계닫힘까닭(x, g.이름, 처음.이름);
    if (!['반영', '일부 반영'].includes(x.처리)) return '';
    // Fable 최종 전에 고친 지적(화면의 아르곤 1차 등) — Fable이 고친 뒤 상태를 봤다
    if (g.페이블최종 && x.출처 !== 'Fable' && x.처리 === '반영') return null;
    if (i < n - 1) {
      const v = 고리들[i + 1].대상판정.get(대상열쇠(g.이름, x.번호));
      return v && 지적같음(v.대상, x) ? null : ` — 다음 다시 검수 ${고리들[i + 1].이름}가 이 지적을 다시 보지 않았다`;
    }
    if (끝반영 === '대상') return null;
    // Fable 생략 화면 묶음에서 고친 아르곤 P0·P1과 판 11 백엔드 P0·P1은 고친 diff를 다시 검수받아 해결 확인(resolved:true)돼야 닫힌다
    if (n === 1) return x.처리 === '반영' ? ((x.출처 === 'Fable' && x.재확인 !== '통과') || (g.정책.페이블생략 && !g.페이블최종) || 일상백엔드정책(g.정책) || 핵심백엔드정책(g.정책) ? 다시말(g, x) : null) : '';
    return 다시말(g, x);
  };
  for (const [i, g] of 고리들.entries()) {
    for (const { 누구, 묶음, f } of g.rawFindings) {
      if (!['P0', 'P1'].includes(f.grade)) continue;
      const row = g.표.지적.find(x => x.출처 === 누구 && x.묶음 === 묶음 && x.위치 === f.location && x.인용 === f.quote && x.문제 === f.problem);
      const 까닭 = row ? 미해결까닭(i, row) : '';
      if (까닭 !== null) 사유.push(붙임(g, `${누구} ${f.grade} 미해결: ${f.location}${까닭}`));
    }
    // 누락된 원문 답 외에 이전 최종 검수의 아직 열린 지적도 지킨다.
    for (const x of g.표.지적) {
      if (!['P0', 'P1'].includes(x.등급)) continue;
      const 까닭 = 미해결까닭(i, x);
      if (까닭 !== null) 사유.push(붙임(g, `${x.번호} ${x.등급} 미해결${까닭}`));
      else if (i === n - 1 && 끝반영 === '대상' && ['반영', '일부 반영'].includes(x.처리) && !(g.페이블최종 && x.출처 !== 'Fable' && x.처리 === '반영')) 대상후보.push(x);
    }
  }
  if (지금대조) {
    const repo = path.resolve(저장소 || 끝.목록.저장소);
    let 바뀜 = false;
    for (const f of 끝.최종.파일) {
      const now = 파일상태(repo, f.경로, { 역할: f.역할 });
      if (now.sha256 !== f.sha256 || now.모드 !== f.모드) { 사유.push(`검수 뒤 파일 변경: ${f.경로}`); 바뀜 = true; }
    }
    if (정규해시(끝.최종.배포후보 ?? null) !== 정규해시(후보읽기(끝.목록.설정?.배포후보 || null))) { 사유.push('검수 뒤 배포 후보 변경'); 바뀜 = true; }
    // 생성물(2026-11-21): 검수 때 묶은 명세 · 대본 해시와 지금 파일을 견준다 — 명세를 잃었거나 대본을 고쳤으면 공개를 막는다.
    const 생성물설정 = 끝.목록.설정?.생성물 || null;
    if (생성물설정 || 끝.최종.생성물) {
      const 그때 = 끝.최종.생성물 ? { 명세: 끝.최종.생성물.명세, 대본: 끝.최종.생성물.대본 } : null;
      if (!생성물설정 || 정규해시(그때) !== 정규해시(생성물해시다시(생성물설정))) { 사유.push('검수 뒤 생성물 명세 · 대본 변경'); 바뀜 = true; }
    }
    if (바뀜) 사유.push(생성물설정
      ? `생성물 칸이 있는 검수는 다시를 받지 않는다 — 고친 원천 · 명세로 후보를 새로 짓고 새 이름으로 준비한다(--생성물)`
      : `바뀐 부분만 다시 검수한다: node tools/검수묶음.mjs 다시 <새 이름> --앞 ${끝.이름}${끝.목록.설정?.배포후보 ? ' [--배포후보 <새 후보 폴더>]' : ''}`);
  }
  const 증명 = { 판: 2, 정책: 처음.정책, 검토입력해시: 끝.최종.검토입력해시, 최종파일: 끝.최종.파일, ...(끝.최종.배포후보 ? { 배포후보: 끝.최종.배포후보 } : {}), ...(n > 1 ? { 사슬: 고리들.map(g => g.이름) } : {}), ...(처음.목록.증명.후보앞판 ? { 후보앞판: 처음.목록.증명.후보앞판 } : {}) };
  return { 고리들, 사유: [...new Set(사유)], 대상후보, 증명 };
}
const 다시요약 = 고리들 => 고리들.filter(g => g.델타).map(g => ({ 이름: g.이름, 앞: g.목록.앞?.이름, 검수자들: g.목록.검수자들,
  ...(g.합침 ? { 합침: { 모양: g.목록.증명.합침.모양, origin: g.목록.증명.합침.origin, 나르개: g.목록.증명.합침.나르개, 커밋수: g.목록.증명.합침.커밋들.length } } : {}), 대상: (g.목록.대상 || []).map(t => {
  const v = g.대상판정.get(대상열쇠(t.고리, t.번호));
  return { 아이디: t.아이디, 번호: t.번호, 출처: t.출처, 등급: t.등급, 풀림: v ? v.풀림 : null, 메모: v?.메모 ?? '', 누구: v?.누구 ?? null };
}) }));
/** 검수확인과 같은 판정에 사슬 고리들을 곁들인다 — 확인 CLI의 학습 스풀만 고리들을 쓴다(결과 객체 모양은 검수확인과 같다).
 *  지금대조를 끄는 것은 확인 CLI의 --대조없이뿐이다(배포 · 공개가 부르는 검수확인은 이 칸을 받지 않고 늘 대조한다). */
function 검수확인고리포함(folderOrId, { 저장소 = null, 지금대조 = true } = {}) {
  try {
    const r = 사슬판정(폴더찾기(folderOrId), { 저장소, 지금대조 });
    const 통과 = r.사유.length === 0;
    const 카본전체판확인 = 통과 && r.고리들.length === 1 && r.고리들[0].카본전체판확인;
    return { 결과: { 통과, 사유: r.사유, 증명: r.증명, ...(카본전체판확인 ? { 카본전체판확인 } : {}), ...(r.고리들.length > 1 ? { 다시: 다시요약(r.고리들) } : {}) }, 고리들: r.고리들 };
  } catch (e) { return { 결과: { 통과: false, 사유: [e.message], 증명: null }, 고리들: [] }; }
}
/** 저장된 통과 문자열을 믿지 않고 원문 답·입력·정책·현재 파일을 읽는 배포 공통 API. 다시 검수 묶음을 주면 처음 검수까지 사슬을 따라 보고, 사슬 끝 후보를 증명으로 낸다. */
export function 검수확인(folderOrId, { 저장소 = null } = {}) {
  return 검수확인고리포함(folderOrId, { 저장소 }).결과;
}

// ── 학습 스풀(2026-12-12 트랙 4B · SYNK-Guard-1 학습원) ─────────────────────
// 다시 검수 사슬이 통과했고 그 사이 P0·P1 지적이 풀림으로 닫혔으면, 「AI 검수 지적 → 고쳐서 통과한 최종」을 결정 trace(L2) 한 건으로 남긴다.
// AI 검수만 통과한 것은 사람(유호님)의 직접 선택이 아니다 — human_diff(L3_HUMAN)로 보내 사람 정답 원장을 오염시키지 않는다.
// Fail-Open: 어떤 실패도 던지지 않고 판정 결과 · 종료 코드 · 증명을 바꾸지 않는다. 파일 원문은 싣지 않고 경로와 SHA256만 싣는다.
const 고리이름 = g => (typeof g === 'string' ? g : g?.이름 ?? null);
const 최종파일상한 = 40;
const 최종파일바이트예산 = 12_000;   // 최종파일 몫의 윗선 — 실제 예산은 풀린지적 · 끝고리 · 해시를 뺀 남은 바이트와 둘 중 작은 값
const 고른행동한도 = 16_384;          // 서버 chosen_action 한도(바이트)
const 고른행동여유 = 32;              // 잘림 true/false 글자 차와 직렬화 차를 덮는 여유
const JSON크기 = v => 바이트(JSON.stringify(v));
const 경로상한 = 300;
/** 긴 경로는 앞 130자 + 전체 해시 12자리 + 끝 130자로 줄인다 — 끝 파일명만 다른 두 경로가 같은 값으로 겹치지 않는다 */
export function 경로줄이기(경로) {
  const 전체 = String(경로 ?? '');
  const 글자 = Array.from(전체);   // 서로게이트 쌍을 반으로 자르지 않게 코드 포인트로 센다
  if (글자.length <= 경로상한) return 전체;
  const 해시 = crypto.createHash('sha256').update(전체, 'utf8').digest('hex').slice(0, 12);
  return `${글자.slice(0, 130).join('')}…#${해시}…${글자.slice(-130).join('')}`;
}
const 고리입력해시 = g => (g && typeof g === 'object' ? g.최종?.검토입력해시 ?? g.검토입력해시 ?? null : null);
/** 스풀에 남길 한 쌍을 만든다 — 조건이 안 맞으면 null(순수 함수, 던지지 않는다) */
export function 통과패치포집거리(결과, 고리들) {
  try {
    if (!결과 || 결과.통과 !== true || !Array.isArray(고리들) || 고리들.length <= 1) return null;
    const 증명 = 결과.증명;
    if (!증명 || typeof 증명.검토입력해시 !== 'string' || !증명.검토입력해시) return null;
    const 풀린 = (Array.isArray(결과.다시) ? 결과.다시 : []).flatMap(g => (Array.isArray(g?.대상) ? g.대상 : []))
      .filter(t => t && ['P0', 'P1'].includes(t.등급) && t.풀림 === true)
      // 자유 글 메모는 싣지 않는다 — 소스 인용이 학습 원장으로 새지 않게 구조 정보만 남긴다
      .map(t => ({ 아이디: t.아이디 ?? null, 번호: t.번호 ?? null, 출처: t.출처 ?? null, 등급: t.등급, 풀림: true }));
    if (!풀린.length) return null;
    const 끝고리이름 = (v => (v == null ? null : String(v).slice(0, 200)))(고리이름(고리들[고리들.length - 1]));
    if (!끝고리이름) return null;
    const 정책 = 증명.정책 || {};
    const 고유등급들 = [...new Set(풀린.map(t => t.등급))];
    const 전체파일 = Array.isArray(증명.최종파일) ? 증명.최종파일 : [];
    // chosen_action 16KiB 한도를 먼저 나눈다. 파일을 뺀 뼈대(판정 · 풀린지적 · 끝고리 · 해시)의 실제 바이트를 재고,
    // 남은 몫과 12,000바이트 중 작은 값을 최종파일 예산으로 쓴다. 풀린지적은 그대로 싣되, 뼈대만으로 한도를 넘는
    // 비정상 입력이면 뒤 지적부터 덜어 내고 잘림: true로 남긴다(지적이 하나도 안 들어가면 싣지 않는다).
    const 뼈대 = 풀린지적 => ({ verdict: 'resolved', 풀린지적, 끝고리: 끝고리이름, 검토입력해시: 증명.검토입력해시,
      최종파일: [], 총파일수: 전체파일.length, 잘림: false, verifiedByReview: true });
    const 풀린지적 = [];
    let 손실 = false;
    let 뼈대바이트 = JSON크기(뼈대([]));
    for (const t of 풀린) {
      const 크기 = JSON크기(t) + 1;   // 배열 안 쉼표 몫
      if (뼈대바이트 + 크기 + 고른행동여유 > 고른행동한도) { 손실 = true; break; }
      풀린지적.push(t);
      뼈대바이트 += 크기;
    }
    if (!풀린지적.length) return null;
    const 파일예산 = Math.min(최종파일바이트예산, 고른행동한도 - 고른행동여유 - JSON크기(뼈대(풀린지적)));
    // 앞 40개까지, 그리고 파일예산 안에서만 싣는다. 원본 경로가 예산에 들어가면 그대로 싣고,
    // 그 한 항목만으로 예산을 넘을 때만 경로줄이기로 줄인다. 줄였거나 빠진 파일이 있으면 잘림: true
    // (잘림이 false면 모든 파일의 원본 경로와 풀린지적 전부가 손실 없이 실려 있다)
    const 실을파일 = [];
    let 쓴바이트 = 0;
    if (전체파일.length > 최종파일상한) 손실 = true;
    const 항목만들기 = (f, 경로) => ({ 경로, sha256: typeof f?.sha256 === 'string' ? f.sha256.slice(0, 64) : null, 역할: typeof f?.역할 === 'string' ? f.역할.slice(0, 40) : null });
    const 크기재기 = 항목 => JSON크기(항목) + 1;
    for (const f of 전체파일.slice(0, 최종파일상한)) {
      let 항목 = 항목만들기(f, String(f?.경로 ?? ''));
      if (쓴바이트 + 크기재기(항목) > 파일예산) {
        손실 = true;
        // 앞 파일들로 예산이 찼으면 멈춘다 — 원본 한 항목이 예산 전체를 넘을 때만 줄여 싣는다
        if (크기재기(항목) <= 파일예산) break;
        항목 = 항목만들기(f, 경로줄이기(f?.경로));
        if (쓴바이트 + 크기재기(항목) > 파일예산) break;
      }
      실을파일.push(항목);
      쓴바이트 += 크기재기(항목);
    }
    const 잘림 = 손실 || 실을파일.length < 전체파일.length;
    const chosenAction = {
      verdict: 'resolved', 풀린지적, 끝고리: 끝고리이름, 검토입력해시: 증명.검토입력해시,
      최종파일: 실을파일, 총파일수: 전체파일.length, 잘림, verifiedByReview: true,
    };
    if (JSON크기(chosenAction) > 고른행동한도) return null;   // 위 예산으로 닿지 않는 자리지만 한도는 마지막에 한 번 더 막는다
    return {
      source: 'review_patch_resolved',
      businessUnit: 'CORE_OPS',
      taskSignature: 고유등급들.includes('P0') ? 'guard.review.p0_resolved' : 'guard.review.p1_resolved',
      // 판단모델연결.js의 닫힌 sovereignFeatureKeys만 특징으로 쓰인다 — 앞고리들은 사슬 메타데이터로 곁들인다
      stateSnapshot: {
        category: 정책.등급 === '핵심' ? 'safety' : 'quality',
        enforce: 정책.등급 === '핵심',
        findingCount: Math.min(999, 풀린.length),
        truncated: 잘림,
        passed: true,
        앞고리들: 고리들.slice(0, -1).map(g => ({ 이름: 고리이름(g), 검토입력해시: 고리입력해시(g) })),
      },
      // 닫힌 표준 선택지 — 결정론 리허설 projected CTE가 choice 문항으로 읽는다
      candidateActions: ['resolved', 'unresolved'],
      chosenAction,
      tags: [정책.종류, 정책.등급, ...고유등급들].filter(Boolean),
      seed: `review_resolved:${끝고리이름}:${증명.검토입력해시}`,
    };
  } catch { return null; }
}
/** 통과한 P0·P1 고침을 결정 trace로 학습 스풀에 남긴다(Fail-Open — 늘 풀리는 Promise, 결과 객체는 건드리지 않는다) */
export async function 스풀기록_통과패치(결과, 고리들, opts = {}) {
  try {
    if (process.env.SYNK_AGENT_LOOP_V1 === 'off' || process.env.SYNK_TIER4_TRACE_V1 === 'off') return { ok: true, skipped: true, reason: 'switch_off' };
    const 거리 = 통과패치포집거리(결과, 고리들);
    if (!거리) return { ok: true, skipped: true, reason: 'not_eligible' };
    const { captureDecisionTrace } = (opts.포집 || require('./lib/고유학습포집.js'));
    return await captureDecisionTrace({ ...거리, executionLayer: 'L2_LLM', provider: 'internal-review-capture', ...(opts.spoolDir ? { spoolDir: opts.spoolDir } : {}) });
  } catch (e) {
    return { ok: false, reason: e?.code ?? 'CAPTURE_FAILED' };
  }
}

// ── 다시 검수(고친 diff만) ─────────────────────────────────────────────
// 통과한 검수 묶음이 검수한 후보와 지금 후보 사이 diff만 한 묶음으로 묶어, 그 지적을 낸 검수자에게
// 고친 자리와 그 지적만 한 번 보인다. 증명은 앞 고리 후보 해시·지금 후보 해시·diff 해시·대상 지적·묶음 입력 SHA·끝 표식을 한 해시로 묶고,
// 검수확인이 처음 검수까지 사슬을 따라 본다. 배포 문(공개.js·deploy-security-check.js)은 사슬 끝 후보 = 최종 바이트만 그대로 본다.
const 내용폴더 = 폴더 => path.join(폴더, '내용');
/** 검수한 판의 바이트를 해시 이름으로 묶음 폴더에 둔다 — 작업본에만 있던 판도 다음 다시 검수의 「앞 판」이 된다. */
function 내용넣기(폴더, 내용) {
  if (!내용?.size) return;
  fs.mkdirSync(내용폴더(폴더), { recursive: true });
  for (const [h, b] of 내용) {
    if (sha(b) !== h) throw new Error(`보관할 내용 해시가 다르다: ${h.slice(0, 12)}`);
    const f = path.join(내용폴더(폴더), h);
    if (!fs.existsSync(f)) 글쓰기(f, b);
  }
}
/** 앞 판 바이트: 사슬의 내용 보관 → git의 그 경로 판들(내용 보관 전에 준비한 옛 묶음) → 앞 배포 후보 폴더. 못 찾으면 undefined. 꼴 'raw'는 배포 후보(바이트 그대로). */
function 앞내용찾기(해시, 경로, 꼴, { 폴더들 = [], 저장소, 판들 = [], 후보폴더 = null } = {}) {
  for (const f of 폴더들) {
    const p = path.join(내용폴더(f), 해시);
    if (fs.existsSync(p)) { const b = fs.readFileSync(p); if (sha(b) === 해시) return b; }
  }
  const 맞춤 = b => (꼴 === 'raw' ? b : 맞춘내용(b).바이트);
  const 커밋들 = [...판들];
  for (const 머리 of ['HEAD', 'origin/master']) {
    const r = gitRaw(['log', '-n', '40', '--format=%H', 머리, '--', 경로], { cwd: 저장소 });
    if (r.status === 0) 커밋들.push(...String(r.stdout).split(/\r?\n/).map(s => s.trim()).filter(Boolean));
  }
  for (const rev of [...new Set(커밋들.filter(Boolean))]) {
    const r = gitRaw(['show', `${rev}:${경로}`], { cwd: 저장소, buffer: true });
    if (r.status === 0 && sha(맞춤(r.stdout)) === 해시) return 맞춤(r.stdout);
  }
  if (후보폴더) { try { const b = fs.readFileSync(안전경로(후보폴더, 경로)); if (sha(b) === 해시) return b; } catch { /* 없음 */ } }
  return undefined;
}
/** 앞 판 → 지금 판 diff(앞뒤 5줄, 긴 줄 파일은 바뀐 낱말만). 없는 쪽은 null, 이진이면 해시·크기만. */
export function 해시청크이름짝(경로들, 앞맵, 지금맵) {
  const groups=new Map(),pairs=new Map();
  for(const p of 경로들){
    if(!/\/renderer\/generated\/member-shared\/chunk-[A-Z0-9]{8}\.mjs$/.test(p))continue;
    const a=앞맵.get(p),b=지금맵.get(p),kind=a?.sha256&&!b?.sha256?'old':!a?.sha256&&b?.sha256?'next':null;
    if(!kind)continue;const dir=path.posix.dirname(p),g=groups.get(dir)||{old:[],next:[]};g[kind].push(p);groups.set(dir,g);
  }
  for(const g of groups.values())if(g.old.length===1&&g.next.length===1){
    const a=앞맵.get(g.old[0]),b=지금맵.get(g.next[0]);
    if(a.모드&&a.모드===b.모드&&a.종류===b.종류)pairs.set(g.next[0],g.old[0]);
  }
  return pairs;
}
export function 후보내용대조(경로, 앞, 지금, 앞내용, 지금내용, { 옛경로=null, 새경로=null, 새항목=null }={}) {
  if(앞?.sha256&&(!앞내용||sha(앞내용)!==앞.sha256))throw new Error(`앞 후보 내용이 manifest와 다르다: ${옛경로||경로}`);
  if(지금?.sha256&&(!지금내용||sha(지금내용)!==지금.sha256))throw new Error(`지금 후보 내용이 manifest와 다르다: ${경로}`);
  if(새경로)return{꼴:'경로 대조 안내',글:`앞 경로 ${경로} (SHA ${앞.sha256}) → 새 경로 ${새경로} (SHA ${새항목.sha256}).\n본문의 전체 앞→뒤 변경은 ${새경로} 항목에서 한 번 대조한다. 두 경로·종류·모드·SHA는 전체 manifest 대조에 그대로 남는다.`};
  const d=앞?.sha256&&지금?.sha256&&앞.sha256===지금.sha256?{꼴:'모드',글:`(내용은 같고 종류·모드만 ${앞.종류}/${앞.모드??'-'} → ${지금.종류}/${지금.모드??'-'})`}:두판diff(앞내용,지금내용,경로);
  if(옛경로)d.글=`앞 경로 ${옛경로} (SHA ${앞.sha256}) → 새 경로 ${경로} (SHA ${지금.sha256})\n${d.글}`;
  return d;
}
export function 두판diff(앞, 지금, 경로) {
  const 이진 = b => Boolean(b) && b.subarray(0, 8000).includes(0);
  const 판말 = b => `sha256 ${sha(b).slice(0, 12)} · ${b.length}바이트`;
  if (이진(앞) || 이진(지금)) return { 꼴: '이진', 글: `(이진 파일 — 앞 ${앞 ? 판말(앞) : '없음'} → 지금 ${지금 ? 판말(지금) : '지움'})` };
  const 임시 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-review-delta-'));
  try {
    fs.writeFileSync(path.join(임시, 'a'), 앞 || '');
    fs.writeFileSync(path.join(임시, 'b'), 지금 || '');
    const 견주기 = (args, buffer = false) => {
      // 올릴 바이트 그대로 견준다 — core.autocrlf가 켜진 PC에서는 --no-index도 CRLF를 LF로 맞춰 줄 끝만 바꾼 판을 같은 파일로 본다(GPT -e GF2).
      const r = gitRaw(['-c', 'core.autocrlf=false', 'diff', '--no-index', '--no-color', '--no-ext-diff', '--no-textconv', ...args, 'a', 'b'], { cwd: 임시, buffer });
      if (r.error || r.status > 1) throw new Error(`git diff --no-index 실패(${r.status}): ${String(r.stderr || r.error || '').trim().slice(0, 300)}`);
      return buffer ? r.stdout : CR보임(String(r.stdout || ''));
    };
    const 몸 = 머리걷기(견주기(['-U5'])).trim();
    if (몸.split('\n').some(l => /^[+-]/.test(l) && l.length > 긴줄)) {
      // 공백도 낱말로 센다 — 낱말만 세면 공백만 바뀐 곳이 사라지고(GPT 다시 검수 GC1), 보이는 바뀜이 하나라도 있으면 다른 자리의 공백 바뀜도
      // 버린다(GPT -c GE4). 낱말 차이가 비면 아래 줄 차이를 싣는다.
      try {
        for (const 정규식 of [공백낱말정규식]) {
          // 낱말 차이가 두 판을 다 담을 때만 쓴다 — 한쪽에만 더하거나 뺀 줄바꿈은 낱말 차이에 보이지 않는다(GPT -d GE5).
          const 낱말글 = 견주기(['--word-diff=porcelain', '--word-diff-regex=' + 정규식, '-U0'], true);
          if (!낱말차이온전(낱말글, 견주기(['-U0'], true))) break;
          const 낱말 = 낱말줄이기(낱말글, { 파일이름: path.posix.basename(경로) });
          if (낱말.length) return { 꼴: '낱말', 글: 낱말.join('\n') };
        }
      } catch { /* Keep the full unified diff if raw bytes cannot be decoded exactly. */ }
    }
    if (!몸 && 앞 && 지금 && !Buffer.from(앞).equals(Buffer.from(지금))) throw new Error(`두 판의 바이트가 다른데 보일 차이가 없다: ${경로} — 본문 차이 항목을 비워 싣지 않는다`);
    return { 꼴: 'diff', 글: 몸 };
  } finally { fs.rmSync(임시, { recursive: true, force: true, maxRetries: 3 }); }
}
export function 다시규칙글(종류, 작성자 = 'Claude', { 판 = 정책판, 차수 = 2 } = {}) {
  const 화면 = 종류 === '화면';
  const 누락허용 = 판 >= 11
    ? (차수 >= 3
      ? '2. 이번은 3회차 이상(r3+) 최종 잔여 확인이다. 새 지적(「r1 누락」 포함)이나 범위 확장은 열지 말고, 앞 고리에서 남은 [Q…]의 해결 여부와 이 diff가 새로 만든 명백한 회귀 P0·P1만 findings에 적는다.'
      : '2. 이 diff가 새로 만든 회귀 문제와, 앞 검수에서 미처 보지 못했지만 이번 범위 원래 코드에서 정적 추적(구체 입력 → 파일:줄 → 잘못된 결과)으로 실제 입증된 P0·P1(「r1 누락」 표기)만 findings에 적는다. 근거 없는 추측·새 취향·범위 확장으로 골대를 옮기지 않는다(미확인 의심은 P3 「확인 필요」).')
    : '2. 이 diff가 새로 만든 실제 문제만 findings에 적는다. diff 밖 코드는 맥락으로만 보고, diff가 건드리지 않은 곳의 옛 문제는 지적하지 않는다.';
  return [
    `너는 SYNK의 ${종류} 검수자다. 앞서 검수한 변경에서 지적이 나와 ${작성자}가 고쳤다. 이번에는 앞 검수 뒤에 바뀐 부분(아래 diff)과 다시 볼 지적만 본다 — 앞 검수가 이미 본 나머지는 다시 보지 않는다(다시 검수는 고친 자리만). 처음 보는 사람처럼 독립적으로 보고, 실제 문제만 찾는다.`,
    `## 할 일
1. 「다시 볼 지적」 항목의 지적([Q…])마다 이 diff가 그 문제를 실제로 풀었는지 판단해 targets에 적는다 — 풀었으면 resolved true, 못 풀었거나 다른 곳으로 옮겨 갔으면 false, note에는 근거(파일:줄)를 쓴다. 다시 볼 지적이 없으면 targets는 빈 목록이다.
${누락허용}${화면 ? ' 화면 글·배치는 diff로 보이는 범위에서만 판단한다(캡처는 이 묶음에 없다).' : ''}`,
    등급글(화면),
    `## 자료 꼴
항목마다 「### [항목 번호] …」 머리 줄이 있다. diff는 앞 검수 때 판(-)과 지금 판(+)을 견준 unified 꼴(@@ 머리의 줄 번호, 앞뒤 5줄)이고, 긴 줄 파일은 「[파일:줄] …앞 [-옛-]{+새+} 뒤…」 꼴(줄 번호는 지금 판 기준)이다. 글 안의 ␍는 CR 바이트다(줄 끝을 CRLF로 바꾸면 그 줄 끝에 ␍가 보인다). 배포 후보 항목은 실제로 올릴 바이트를 같은 꼴로 견준 것이다.
이 묶음에 없는 파일은 앞 검수가 이미 봤다 — 보지 못한 코드를 추측해 지적하지 않는다.`,
    `## 답
주어진 JSON 꼴로만 답한다. findings마다 grade·location(파일:줄)·quote(지금 글·코드를 그대로)·problem(무엇이 왜 문제인지와 재현 근거)·fix(고칠 방향 한 줄). 새 지적이 없으면 빈 목록.
targets에는 다시 볼 지적의 번호(Q1, Q2 …)마다 id·resolved·note를 정확히 한 번씩 적는다.
seen에는 읽은 항목 번호를 머리 줄의 대괄호 안 그대로 정확히 한 번씩 모두 적는다. coverage.reviewed에는 읽은 범위, coverage.limitations에는 못 본 것을 적는다. coverage.complete는 제공된 항목을 모두 검토했을 때만 true, coverage.missing에는 못 본 항목 ID를 적는다.
endMarker에는 자료 맨 끝 「자료 끝 표식:」 뒤의 글을 그대로 적는다. 그 줄을 보지 못했으면 「truncated」라고 적는다.`,
  ].join('\n\n');
}
function 다시페이블쓰기(폴더, 목록) {
  const 작성자 = 목록.정책?.작성자 || 'Claude';
  const b = 목록.묶음[0], 답파일 = path.join(폴더, `Fable-답-${b.이름}.json`);
  const 줄 = [
    `# Fable 다시 검수 — ${목록.이름} (${목록.종류})`, '',
    `너는 SYNK의 ${목록.종류} 검수자(Fable)다. 앞 검수 「${목록.앞.이름}」에서 나온 지적을 ${작성자}가 고쳤다. 이번에는 고친 diff와 그 지적만 다시 본다 — 앞 검수가 이미 본 나머지는 다시 보지 않는다.${목록.검수자들.includes('Fable') ? '' : ` (이 묶음의 다시 검수자는 ${목록.검수자들.join('·')}다 — 그 검수가 한도·로그인으로 막혀 대신할 때만 이 글을 쓴다.)`}`, '',
    `1. \`${path.join(폴더, b.파일)}\`을 처음부터 끝까지 읽는다(${Math.round(b.바이트 / 1024)}KB · 항목 ${b.항목.length}개). 그 안의 규칙·등급·답 꼴을 그대로 따른다.`,
    '2. 저장소 파일은 맥락으로 열어 봐도 되지만 고치지 않는다.',
    `3. ${P23상한글}`,
    `4. 사람이 읽는 짧은 보고를 쓰고 맨 끝에 JSON 블록을 하나 붙인다. 같은 JSON을 \`${답파일}\`에도 쓴다(Write 도구).`, '',
    'JSON 꼴(값은 묶음을 읽고 채운다 — 항목 번호·다시 볼 지적 번호·끝 표식은 묶음 안에 있다):', '',
    '```json',
    '{"findings":[{"grade":"P1","location":"파일:줄","quote":"지금 코드","problem":"무엇이 왜 문제인지·재현 근거","fix":"고칠 방향"}],',
    ' "targets":[{"id":"Q1","resolved":true,"note":"근거 파일:줄"}],',
    ' "seen":["묶음의 [항목 번호]를 모두"],"coverage":{"reviewed":"읽은 범위","limitations":"","complete":true,"missing":[]},"endMarker":"묶음 맨 끝 「자료 끝 표식:」 뒤의 글"}',
    '```',
  ];
  md쓰기(path.join(폴더, 'fable.md'), 줄.join('\n') + '\n');
}
// ── 합침 고리 ───────────────────────────────────────────
// 다시 <새 이름> --앞 <앞 이름> --합침만: 앞 검수 뒤 이 세션의 고침 없이 origin/master에 먼저 오른 커밋을 합쳐 바이트만 바뀐 판을
// 검수자 없이 기계 대조(검수증명.mjs 합침대조 — 앞 검수 판 ⊕ origin 판의 깨끗한 3방향 합침)로 잇는다. 손 고침이 한 줄이라도 있으면 거절.
// 사슬판정은 합침 고리를 만날 때마다 git · 내용 보관에서 대조를 다시 돌린다(기록만 믿지 않는다). 배포 문은 그대로 사슬 끝 = 최종 바이트를 본다.
const 합침못씀 = ['함께올림', '끝판', '시험', '시험결과', '배경', '설계검토', '한계잣대', '이어감', '크기', '경로밖'];
function 합침옵션검사(o) {
  const 있음 = 합침못씀.filter(k => o[k] != null && o[k] !== false && !(Array.isArray(o[k]) && !o[k].length));
  if (o.경로?.length || o.경로목록?.length) 있음.push('경로');   // 범위를 넓힌 판은 검수자가 읽어야 한다
  if (있음.length) throw new Error(`--합침만과 함께 쓰지 않는 옵션이다: ${있음.map(k => `--${k}`).join(' · ')} — 합침만은 검수자를 부르지 않는 기계 대조다`);
}
/** 합침 대조의 항목 — 소스 스냅샷 경로마다(맞춘 꼴 — utf8 글은 CRLF → LF). 배포 후보는 바이트가 바뀌면 합침만을 받지 않아 항목에 없다.
 *  앞 판 바이트는 앞바이트(h, 경로, 꼴)로 읽는다(해시가 맞는 것만). */
function 합침항목({ 앞판, 지금판, 앞바이트 }) {
  const 앞맵 = new Map(앞판.map(f => [f.경로, f]));
  const 소스 = 지금판.map(f => {
    const a = 앞맵.get(f.경로);
    if (!a) throw new Error(`합침 대조의 앞 판에 경로가 없다: ${f.경로}`);
    return { 열쇠: `소스:${f.경로}`, 갈래: '소스', 경로: f.경로, 앞: { sha256: a.sha256, 모드: a.모드, 바이트: a.sha256 ? 앞바이트(a.sha256, f.경로, a.해시꼴 || 'utf8-lf') : null }, 지금: { sha256: f.sha256, 모드: f.모드 } };
  });
  return 소스;
}
/** 작업본 폴더 → 그 작업본 git 폴더(워크트리면 .git/worktrees/<이름>)의 진짜 경로 — 같은 작업본인지 견줄 때 쓴다(윈도는 대소문자 무시). 없으면 null. */
function 작업본깃(저장소) {
  if (!저장소 || !fs.existsSync(저장소)) return null;
  const r = gitRaw(['rev-parse', '--path-format=absolute', '--git-dir'], { cwd: path.resolve(저장소) });
  if (!r || r.status !== 0) return null;
  let p = r.stdout.trim();
  try { p = fs.realpathSync.native(p); } catch { return null; }
  p = path.resolve(p);
  return process.platform === 'win32' ? p.toLowerCase() : p;
}
/** 올림 장부(작업본 git 폴더의 바로올리기-올림.jsonl — 바로올리기 · 내커밋 올리기가 적는다) — 그 작업본들이 올린 커밋 이름들.
 *  장부 파일이 없으면(그 작업본이 아직 안 올림) 빈 것이고, 작업본 · 장부를 못 읽거나 깨진 줄이 있으면 못읽음에 적는다 — 읽기 오류를 「올린 것 없음」으로 넘기지 않는다. */
function 올림장부읽기(저장소들) {
  const 커밋 = new Set(), 못읽음 = [], 작업본들 = [];
  for (const 저장소 of [...new Set(저장소들.filter(Boolean).map(p => path.resolve(p)))]) {
    const r = fs.existsSync(저장소) ? gitRaw(['rev-parse', '--path-format=absolute', '--git-dir'], { cwd: 저장소 }) : null;
    if (!r || r.status !== 0) { 못읽음.push(`${슬래시(저장소)}(작업본 없음)`); continue; }
    작업본들.push(슬래시(저장소));
    // 장부 꼴 · 읽는 법은 tools/lib/올림장부.cjs 한 곳(바로올리기 · 내커밋 올리기가 적는다)
    const 장부 = require('./lib/올림장부.cjs').읽기(r.stdout.trim());
    for (const c of 장부.커밋들) 커밋.add(c);
    for (const x of 장부.못읽음) 못읽음.push(`${슬래시(저장소)}(${x})`);
  }
  return { 커밋, 못읽음, 작업본들 };
}
/** 배포 후보가 합침만으로 이을 수 있는 꼴인지 — 있음/없음 · 경로 · 종류 · 모드 · 바이트가 모두 앞 고리 그대로여야 한다.
 *  라이브로 나가는 후보 바이트는 지금 이 사슬 검수자가 한 번은 읽는다(첫 준비는 본문 전체, 다시는 diff) — origin의 후보 변경을 아무도 안 읽은 채
 *  싣지 않게 후보 바이트가 바뀐 판은 종류와 상관없이 받지 않는다(Apps Script 후보 사슬에서는 쓸 일이 없었다). */
function 합침후보검사(앞후보, 지금후보, 후보바뀜, 바뀐소스 = []) {
  if (Boolean(앞후보) !== Boolean(지금후보)) return '배포 후보가 앞 고리와 달리 생기거나 없어졌다';
  if (!지금후보) return null;
  const 겉 = c => ({ 종류: c.종류, 항목: c.항목.map(({ sha256, ...x }) => x).sort((a, b) => a.경로.localeCompare(b.경로)) });
  if (정규해시(겉(앞후보)) !== 정규해시(겉(지금후보))) return '배포 후보의 경로 · 종류 · 모드가 앞 고리와 다르다 — 합침만은 소스 바이트만 바뀐 판을 잇는다';
  if (후보바뀜) return `배포 후보(${지금후보.종류}) 바이트가 바뀐 판은 합침만으로 잇지 않는다 — 라이브로 나가는 바이트는 검수자가 읽어야 한다: --함께올림으로 바뀐 후보를 다시 검수한다(synk.im은 지금 공개본 기준 새 준비)`;
  // Apps Script 후보는 저장소의 같은 경로 파일로 짓는다(deploy-security-check.js 배포후보읽기) — 그 파일이 바뀌었는데 후보가 앞 고리 그대로면
  // 확인은 지나도 배포 도구가 후보 불일치로 막는다. 헛고리를 만들지 않고 먼저 거절한다(Fable 다시 검토 P3)
  const 후보원천 = 지금후보.종류 === 'apps-script' ? 바뀐소스.filter(p => (지금후보.항목 || []).some(x => x.경로 === p)) : [];
  if (후보원천.length) return `배포 후보(apps-script)를 짓는 파일(${후보원천.join(', ')})이 바뀌었는데 후보는 앞 고리 그대로다 — 합침만으로 이으면 배포 도구가 후보 불일치로 막는다. 새 후보를 지어(node tools/deploy-security-check.js --후보 <새 폴더>) --배포후보 <새 폴더> --함께올림으로 다시 검수한다`;
  return null;
}
function 합침고리만들기({ 폴더, 앞, 끝고리, 정책, 설정, 저장소, 판끝, 잼, 재기, 내용, 지금판, 지금후보, 앞판, 앞후보, 바뀐, 대상, 앞바이트, 건넌 = [] }) {
  if (대상.length) throw new Error(`앞 검수 ${끝고리.이름}에서 고친 P0·P1(${대상.map(t => t.번호).join(', ')})이 있다 — 고친 diff는 합침만으로 잇지 않고 다시 검수한다: node tools/검수묶음.mjs 다시 <새 이름> --앞 ${끝고리.이름}`);
  if (끝고리.합침) throw new Error(`앞 ${끝고리.이름}이 합침 고리다 — 합침 고리 위에는 잇지 않는다(마지막 검수 고리를 --앞으로 준다)`);
  if (앞.고리들.length >= 30) throw new Error('다시 검수 사슬이 30고리다 — 합침 고리를 더하지 않고 새로 준비한다');
  // 닻: 합침만은 마지막 검수 고리를 만든 작업본에서만 받는다. 그러면 한 검수 고리에서 나온
  // 합침 고리는 모두 그 작업본에서 만들어지고, 「자기 커밋」을 가를 장부도 그 작업본 하나다 — --앞에 검수 고리를 주든 합침 고리를 주든 같다.
  // (건너뛴 고리 · 갈라진 고리의 작업본 목록을 따라가던 판은 이름 주는 법에 따라 장부가 빠졌다)
  const 닻 = 작업본깃(끝고리.목록.저장소), 여기 = 작업본깃(저장소);
  if (!닻 || !여기 || 닻 !== 여기) throw new Error(`합침만은 마지막 검수 고리 ${끝고리.이름}를 만든 작업본(${슬래시(끝고리.목록.저장소 || '?')})에서만 잇는다${닻 ? '' : ' — 그 작업본이 없다'} — 이 작업본에서는 고친 diff를 다시 검수하면(node tools/검수묶음.mjs 다시 <새 이름> --앞 ${끝고리.이름} --함께올림 "<까닭>") 그 고리부터 여기서 합침만이 된다`);
  // 건너뛴 합침 고리도 닻 작업본에서 만들어졌어야 그 고리 뒤 다른 작업본의 push가 없다 — 아니면(닻 전 판 · 손댄 기록 · 없어진 작업본) 그 작업본 장부를 못 읽으니 거절
  const 딴곳 = 건넌.filter(g => 작업본깃(g.저장소) !== 닻);
  if (딴곳.length) throw new Error(`건너뛴 합침 고리 ${딴곳.map(g => g.이름).join(', ')}가 마지막 검수 고리 ${끝고리.이름}의 작업본이 아닌 곳(또는 없어진 작업본)에서 만들어졌다 — 그 작업본이 올린 커밋을 가를 수 없어 합침만으로 잇지 않는다: node tools/검수묶음.mjs 다시 <새 이름> --앞 ${끝고리.이름} --함께올림 "<까닭>"`);
  const 후보문제 = 합침후보검사(앞후보, 지금후보, 바뀐.후보.length > 0, 바뀐.소스);
  if (후보문제) throw new Error(`${후보문제}`);
  const 머리 = 판끝 ? null : 커밋풀기('HEAD', 저장소), 지금머리 = 판끝 || 머리.커밋;
  // 둘의 바탕은 앞 고리 최종 증명에 묶인 머리에서만 잡는다(묶음.json의 머리커밋 칸은 증명 밖이라 쓰지 않는다)
  const 앞머리 = 끝고리.최종.머리;
  if (!앞머리) throw new Error(`앞 고리 ${끝고리.이름}의 머리 커밋이 증명과 검수 묶음 글에 함께 묶여 있지 않다(합침만 전에 만든 묶음) — 이번 한 번은 고친 diff를 다시 검수하면 그 고리부터 합침만으로 잇는다: node tools/검수묶음.mjs 다시 <새 이름> --앞 ${끝고리.이름} --함께올림 "<까닭>"`);
  const 항목 = 합침항목({ 앞판, 지금판, 앞바이트 });
  const r = 합침대조({ 저장소, 앞머리, 지금머리, 항목 });
  // 앞 검수 뒤 이 세션이 「따로」 올린 커밋은 git에 세션 표시가 없어 남의 커밋과 같아 보인다 — 닻 작업본의 올림 장부(작업본 git 폴더)로 가른다(Fable 설계 검토 P1)
  const 장부 = 올림장부읽기([저장소]);
  const 자기 = r.커밋들.filter(c => 장부.커밋.has(c.커밋) && c.커밋 !== r.나르개);
  const 까닭 = [...합침거절(r),
    ...(장부.못읽음.length ? [`올림 장부를 읽지 못해 이 작업본이 올린 커밋을 가를 수 없다: ${장부.못읽음.join(', ')}`] : []),
    ...(자기.length ? [`앞 검수 뒤 이 작업본이 올린 커밋이 이 사슬 파일을 바꿨다(검수 안 받은 고침): ${자기.map(c => `${c.커밋.slice(0, 10)} ${c.제목}`.trim()).join(' · ')}`] : [])];
  if (까닭.length) throw new Error(`합침만으로 잇지 못한다 — ${까닭.join(' / ')}. 이 세션의 고침이 섞였으면(따로 올렸어도) 고친 diff를 다시 검수한다 — P2·P3 고침이면 이번 판에서 빼고 다음 판으로(운영 원칙 여섯 가지 ⑥), 함께 내보내야 하거나 충돌을 손으로 풀었으면 node tools/검수묶음.mjs 다시 <새 이름> --앞 ${끝고리.이름} --함께올림 "<까닭>". git rebase · merge와 바로올리기 문서 자리 맞춤은 git merge-file과 다른 방식이라, 그쪽에서 깨끗했던 합침도 여기서는 충돌일 수 있다 — 그때도 --함께올림`);
  if (정규해시(잼) !== 정규해시(재기())) throw new Error('합침 대조 중 소스 · 배포 후보가 바뀌었다 — 다시 한다');
  const 합침 = { 판: 1, 원격참조, origin: r.origin, 지금머리, 앞머리: r.앞머리, 바탕: r.바탕, 모양: r.모양, 나르개: r.나르개, 경로: r.경로, 커밋들: r.커밋들,
    올림장부: 장부.작업본들 };
  // 다음 다시의 앞 판: 지금 판 소스 바이트(재기가 담았다) — 배포 후보는 앞 고리 그대로라 그 폴더 · 보관에 있다
  const 앞최종 = 끝고리.최종;
  const 앞후보해시 = 정규해시({ 파일: 앞최종.파일, 배포후보: 앞후보 }), 새후보해시 = 정규해시({ 파일: 지금판, 배포후보: 지금후보 });
  const 증명 = 합침증명({ 정책, 앞: { 이름: 끝고리.이름, 후보해시: 앞후보해시, 검토입력해시: 앞최종.검토입력해시 }, 앞후보, 대상: [], 검수자들: [], 앞판, 파일: 지금판, 배포후보: 지금후보,
    새후보해시, 바뀐경로: 바뀐, 항목: [], 자료해시: 정규해시(합침), 보조파일: [], 머리: 지금머리, 합침 });
  fs.mkdirSync(폴더, { recursive: true });
  내용넣기(폴더, 내용);
  const 앞맵 = new Map(앞판.map(f => [f.경로, f])), 지금맵 = new Map(지금판.map(f => [f.경로, f]));
  const 목록 = { 도구: 'tools/검수묶음.mjs', 판: 2, 갈래: '합침', 이름: path.basename(폴더), 종류: 정책.종류, 정책, 만든때: new Date().toISOString(), 저장소, 바탕: 설정.바탕, 끝: 설정.끝,
    머리커밋: 머리, 설정, 앞: { 이름: 끝고리.이름, 폴더: 끝고리.폴더 }, 대상: [], 검수자들: [], 바뀐경로: 바뀐,
    파일: 바뀐.소스.map(경로 => ({ 경로, 상태: !앞맵.get(경로).sha256 ? 'A' : !지금맵.get(경로).sha256 ? 'D' : 'M' })), 시험: null, 최대바이트: 설정.크기, 묶음: [], 증명, 합침 };
  writeJson(path.join(폴더, '묶음.json'), 목록);
  writeJson(path.join(폴더, '지적표.json'), { 이름: 목록.이름, 지적: [] });
  return { 폴더, 목록 };
}
/** 사슬판정이 합침 고리마다 대조를 다시 돌린다 — 앞 고리(앞)의 머리 · 최종 판과 이 고리 증명의 지금 판 · origin 판으로 같은 판정이 나와야 한다. */
function 합침다시대조(뒤, 앞, 앞고리들, 저장소) {
  const p = 뒤.목록.증명, 기록 = p.합침, 사유 = [];
  const 앞머리 = 앞.최종.머리;
  if (!앞머리 || 앞머리 !== 기록.앞머리) return [`합침 고리의 앞머리가 앞 ${앞.이름}의 증명에 묶인 머리 커밋과 다르다`];
  if (기록.원격참조 !== 원격참조 || 기록.판 !== 1) return ['합침 고리 기록의 판 · 원격 참조가 다르다'];
  const 커밋꼴 = x => typeof x === 'string' && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(x);
  if (![기록.origin, 기록.바탕, 기록.앞머리].every(커밋꼴) || !(기록.나르개 === null || 커밋꼴(기록.나르개))) return ['합침 고리 기록의 커밋 칸이 커밋 이름 꼴이 아니다'];
  const 후보문제 = 합침후보검사(p.앞후보 ?? null, p.배포후보 ?? null, (p.바뀐경로?.후보 || []).length > 0, p.바뀐경로?.소스 || []);
  if (후보문제) return [후보문제];
  const 폴더들 = [...앞고리들].reverse().map(g => g.폴더);
  const 판들 = [...new Set([...앞고리들.flatMap(g => [g.목록.끝 && g.목록.끝 !== '작업본' ? g.목록.끝.커밋 : null, g.목록.머리커밋?.커밋]), 앞고리들[0].목록.바탕?.커밋].filter(Boolean))];
  const 앞바이트 = (h, 경로, 꼴, 후보폴더 = null) => {
    const b = 앞내용찾기(h, 경로, 꼴, { 폴더들, 저장소, 판들, 후보폴더 });
    if (b === undefined) throw new Error(`앞 판 내용을 찾지 못했다: ${경로} (sha256 ${h.slice(0, 12)}) — 앞 고리의 내용 보관이 지워졌거나 바뀌었다`);
    return b;
  };
  try {
    // 자기 올림 장부는 만들 때만 본다(작업본이 보관되면 없어진다) — 다시 대조는 바이트 · 모양 · 커밋 목록
    const 항목 = 합침항목({ 앞판: p.앞판, 지금판: p.파일, 앞바이트 });
    const r = 합침대조({ 저장소, 앞머리, origin: 기록.origin, 항목 });
    사유.push(...합침거절(r));
    const 같음 = (a, b) => 정규해시(a) === 정규해시(b);
    if (r.모양 !== 기록.모양 || r.바탕 !== 기록.바탕 || (r.나르개 ?? null) !== (기록.나르개 ?? null) || !같음(r.경로, 기록.경로) || !같음(r.커밋들, 기록.커밋들)) 사유.push('합침 대조를 다시 돌린 결과가 기록과 다르다');
  } catch (e) { 사유.push(`합침 대조를 다시 돌리지 못했다: ${e.message}`); }
  return 사유;
}
/** 합침 고리: 검수자 · 지적 없이 증명 · 정책 · 지금 후보 해시만 본다 — 합침 대조 다시 돌리기와 앞 고리 이음은 사슬판정이 한다. */
function 합침고리판정(폴더, 목록) {
  const 사유 = [], p = 목록.증명, 정책 = 목록.정책;
  if (정책?.예외) 사유.push('예외 정책 사슬은 합침 고리를 받지 않는다');
  if (정규해시(정책) !== 정규해시(p.정책)) 사유.push('검수 정책이 만든 뒤 바뀌었다');
  if (!p.합침 || 정규해시(p.합침) !== p.자료해시 || 정규해시(p.합침) !== 정규해시(목록.합침)) 사유.push('합침 기록이 증명과 맞지 않는다');
  if (목록.묶음?.length || p.항목?.length || p.대상?.length || p.검수자들?.length || 목록.대상?.length || 목록.검수자들?.length) 사유.push('합침 고리에 검수 묶음 · 다시 볼 지적 · 검수자가 있다');
  if (정규해시({ 파일: p.파일, 배포후보: p.배포후보 ?? null }) !== p.새후보해시) 사유.push('지금 후보 해시가 맞지 않는다');
  if (!Array.isArray(p.앞판) || 정규해시(p.앞판.map(f => f.경로)) !== 정규해시(p.파일.map(f => f.경로)) || 정규해시(바뀐경로들(p.앞판, p.파일, p.앞후보 ?? null, p.배포후보 ?? null)) !== 정규해시(p.바뀐경로)) 사유.push('바뀐 경로가 앞 판·지금 판과 맞지 않는다');
  const 표 = 지적표읽기(폴더);
  if (표.지적.length || 표.페이블) 사유.push('합침 고리 지적표에 지적이 있다 — 합침 고리는 검수를 받지 않는다');
  if (!p.머리 || p.머리 !== p.합침?.지금머리) 사유.push('합침 고리의 머리 커밋이 합침 기록의 지금 머리와 다르다');
  return { 정책, 표, rawFindings: [], 사유, 최종: { 파일: p.파일, 배포후보: p.배포후보 ?? null, 검토입력해시: p.검토입력해시, 머리: p.머리 ?? null }, 페이블최종: false, 대상판정: new Map() };
}
// ── 다시의 경로 밖 고침(2026-12-19, 트랙 11-13 「다시가 앞 경로 밖에서 바뀐 파일을 놓침」 · Fable 5.2 P1 — 검수 자료) ──
// 다시는 첫 준비의 경로만 다시 묶는다. 고친 커밋이 그 밖의 배포 파일을 함께 고치면 그 파일은 묶음에도 증명 해시에도 없이 「검수된 판」으로
// 지나갔다(11-03 · 11-11 · 11-13 · 11-21 네 번). 앞 끝 → 새 끝 사이의 커밋 가운데 사슬 파일(경로 안 · 앞 고리가 묶은 파일)을 고친 것만 보고,
// 그 커밋이 함께 고친 경로 밖 파일을 찍는다. 사슬 파일을 건드리지 않은 커밋(남의 일)은 보지 않는다.
// 같은 커밋에 적으라는 기록(트랙 · 결정 · 현장 노트 · 현장 카드)과 tests/는 배포 파일이 아니라 걸지 않는다. --곁 파일은 줄 범위만 실리니 밖이다.
const 경로밖무시 = [/^docs\/_ops\//, /^docs\/현장노트\//, /^docs\/현장카드\//, /^tests\//];
const 커밋제목줄임 = s => (String(s).length > 80 ? `${String(s).slice(0, 80)}…` : String(s));
/** 앞 끝 뒤 새 끝까지(오래된 것부터, 병합 커밋은 뒤에)에서 경로 · 사슬 파일을 고친 커밋마다 함께 고친 경로 밖 파일 — [{커밋, 제목, 밖: [경로…]}].
 *  경로가 비면(저장소 전체) 밖이 없다. 바로올리기가 커밋을 origin 위에 다시 얹어 앞 끝이 새 끝의 조상이 아니어도, 앞 끝 쪽에 커밋 전체가 같은
 *  고침(전체 patch-id)이 있는 커밋은 검수 전 커밋의 재생본이라 뺀다(git log --cherry-pick --right-only 앞끝...새끝을 경로 없이 — 경로를 주면 patch-id가
 *  경로 안만 견줘 밖 파일을 더 얹은 재생본까지 빠진다, GPT GA1). 병합 커밋은 git이 두 부모를 저절로 합친 나무(merge-tree --write-tree)와
 *  실제 병합이 다른 파일 — 충돌을 풀거나 손으로 더 고친 것 — 만 고침으로 본다(합친 쪽 커밋은 따로 목록에 든다). 깨끗한 병합은 같은 파일의 다른 줄을
 *  양쪽이 고쳤어도 비고, 충돌을 한쪽 판으로 고르며 밖을 손댄 병합은 둘 다 잡힌다(GPT GA4 · 다시 GA1 · GA3). 병합 결과의 사슬 파일이 어느 부모와
 *  다르거나 손 고침이 경로 안이면 사슬을 건드린 것으로 본다. 부모가 셋 이상이거나 저절로 합치지 못하면 첫 부모 대비 바뀐 파일 전부를 손 고침으로 친다. */
export function 경로밖고침들({ 저장소, 앞끝, 새끝, 경로 = [], 사슬파일 = [] }) {
  if (!경로.length || !앞끝 || !새끝 || 앞끝 === 새끝) return [];
  // 경로는 준비 · 바뀐파일들과 같은 git 경로 꼴(폴더 · 글롭)로, 사슬 파일은 글자 그대로 맞춘다
  const 거름 = ['--', ...new Set([...경로, ...사슬파일.map(p => `:(literal)${p}`)])], 범위 = `${앞끝}...${새끝}`;
  const 로그 = (...a) => git(['log', '--no-color', '--right-only', '--reverse', ...a], { cwd: 저장소 }).split('\n').filter(Boolean);
  // 앞 끝이 새 끝의 조상이면 왼쪽 커밋이 없어 재생본도 없다
  const 재생본있음 = gitRaw(['merge-base', '--is-ancestor', 앞끝, 새끝], { cwd: 저장소 }).status !== 0;
  const 남김 = 재생본있음 ? new Set(로그('--no-merges', '--cherry-pick', '--format=%H', 범위)) : null;
  const 줄들 = 로그('--no-merges', '--full-history', '--format=%H%x1f%s', 범위, ...거름).filter(l => !남김 || 남김.has(l.split('\x1f')[0]));
  const 합침들 = 로그('--merges', '--format=%H%x1f%s', 범위);
  const 이름들 = (판들, 뒤 = []) => git(['diff-tree', '--no-commit-id', '--name-only', '-r', '-z', ...판들, ...뒤], { cwd: 저장소 }).split('\0').filter(Boolean);
  const 밖만 = (모두, 안) => 모두.filter(p => !안.has(p) && !경로밖무시.some(re => re.test(p)));
  const out = [];
  for (const l of 줄들) {
    const [커밋, 제목 = ''] = l.split('\x1f');
    const 밖 = 밖만(이름들(['--root', 커밋]), new Set(이름들(['--root', 커밋], 거름)));
    if (밖.length) out.push({ 커밋, 제목, 밖 });
  }
  for (const l of 합침들) {
    const [커밋, 제목 = ''] = l.split('\x1f');
    const 부모 = git(['rev-list', '--parents', '-n', '1', 커밋], { cwd: 저장소 }).trim().split(/\s+/).slice(1);
    // 사슬 파일이 모든 부모와 같은 병합은 건너뛴다 — 그러면 부모끼리도 사슬 파일이 같아 저절로 합쳐도 같으니 경로 안 손 고침이 없다(사슬과 상관없는
    // 남의 병합). 사슬 파일을 고친 내 가지가 남의 가지를 합친 병합은 남의 부모와 사슬 파일이 달라 여기를 지난다(카본 A1). merge-tree 계산도 준다
    const 부모안 = 부모.map(p => 이름들([p, 커밋], 거름));
    if (!부모안.some(x => x.length)) continue;
    let 손 = null, 손안 = null, 못가림 = null;
    if (부모.length === 2) {
      // 0 깨끗함 · 1 충돌. 충돌이면 글 충돌은 충돌 표시가 든 나무가 오지만 이진 · 수정/삭제 충돌은 첫 부모 판이 그대로 들어 나무 차이로는 안 보이니,
      // 충돌 파일 목록을 손 고침에 더한다(Fable 설계 검토). 충돌 파일은 두 부모 사이에서 반드시 다르므로 그 차이로 경로 안인지 가른다.
      // merge-tree --write-tree는 객체 저장소에 나무를 쓴다(읽기 관문의 부작용이지만 해는 없다 — gc가 치운다)
      const r = gitRaw(['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', 부모[0], 부모[1]], { cwd: 저장소 });
      const 칸 = String(r.stdout || '').split('\0').filter(Boolean);
      if ([0, 1].includes(r.status) && /^[0-9a-f]{40,64}$/.test(칸[0] || '')) {
        const 충돌 = r.status === 1 ? 칸.slice(1) : [], 부모사이안 = 충돌.length ? new Set(이름들([부모[0], 부모[1]], 거름)) : new Set();
        손 = [...new Set([...이름들([칸[0], 커밋]), ...충돌])];
        손안 = new Set([...이름들([칸[0], 커밋], 거름), ...충돌.filter(p => 부모사이안.has(p))]);
      }
    }
    if (!손) {
      // 다시 합쳐 볼 수 없는 병합(문어발 · merge-tree 실패)은 가르지 않고 닫힌 쪽으로 — 어느 부모와라도 다른 경로 밖 파일 전부를 찍는다
      손 = [...new Set(부모.flatMap(p => 이름들([p, 커밋])))];
      손안 = new Set(부모안.flat());
      못가림 = `${부모.length > 2 ? `부모 ${부모.length}개인 문어발 병합이라` : 'git이 두 부모를 다시 합치지 못해'} 손 고침을 가르지 못하고 어느 부모와라도 다른 경로 밖 파일을 모두 찍었다`;
    }
    const 밖 = 밖만(손, 손안);
    if (밖.length) out.push({ 커밋, 제목, 밖, ...(못가림 ? { 못가림 } : {}) });
  }
  return out;
}
/** 다시하기의 경로 밖 관문 — 밖 고침이 있으면 --경로밖 까닭 없이는 멈추고, 까닭이 있으면 묶음에 실을 기록({까닭, 고침})을 돌려준다(없으면 null). */
function 경로밖보기({ o, 끝고리, 저장소, 경로, 판끝, 새끝, 사슬파일, 알리기 }) {
  if (!경로.length) return null;
  const 까닭 = typeof o.경로밖 === 'string' ? o.경로밖.trim() : '';
  if (o.경로밖 != null && !까닭) throw new Error('--경로밖에는 까닭 글이 필요하다');
  // 앞 끝: 앞 고리가 검수한 판이 선 커밋 — 증명에 묶인 머리, 없으면(옛 묶음) 묶음의 끝 커밋 · 준비 때 HEAD
  const 목 = 끝고리.목록, 앞끝 = 끝고리.최종?.머리 || (목.끝 && 목.끝 !== '작업본' ? 목.끝.커밋 : 목.머리커밋?.커밋) || null;
  if (!앞끝 || gitRaw(['cat-file', '-e', `${앞끝}^{commit}`], { cwd: 저장소 }).status !== 0) {
    if (!까닭) throw new Error(`앞 검수 ${끝고리.이름}의 끝 커밋${앞끝 ? ` ${앞끝.slice(0, 9)}` : ''}을 이 작업본에서 찾지 못해, 고친 커밋이 경로(${경로.join(' ')}) 밖 파일을 함께 고쳤는지 가리지 못했다 — 새 이름으로 준비하거나, 밖 고침이 없다고 확인했으면 --경로밖 "<까닭>"으로 넘긴다`);
    알리기(`앞 끝 커밋을 찾지 못해 경로 밖 고침을 가리지 않고 넘긴다 — 까닭: ${까닭}`);
    return { 까닭, 고침: [], 못가림: '앞 끝 커밋을 이 작업본에서 찾지 못했다' };
  }
  if (!판끝) {
    const 미커밋 = 미커밋경로들(저장소, 경로);
    if (미커밋.length) 알리기(`경로 안에 커밋하지 않은 변경이 있다(${경로글(미커밋, 4)}) — 커밋하지 않은 고침은 경로 밖 대조에서 빠진다. 고친 뒤 커밋하고 다시를 부르면 함께 고친 경로 밖 파일도 가린다`);
  }
  const 고침 = 경로밖고침들({ 저장소, 앞끝, 새끝, 경로, 사슬파일 });
  if (!고침.length) { if (까닭) 알리기('경로 밖을 함께 고친 커밋이 없어 --경로밖 까닭은 묶음에 싣지 않았다'); return null; }
  const 밖파일 = [...new Set(고침.flatMap(c => c.밖))];
  if (!까닭) {
    const 줄 = 고침.slice(0, 10).map(c => `  - ${c.커밋.slice(0, 9)} ${커밋제목줄임(c.제목)} — ${경로글(c.밖)}${c.못가림 ? ` (${c.못가림})` : ''}`);
    throw new Error([`앞 검수 ${끝고리.이름} 뒤 사슬 파일을 고친 커밋이 경로 밖 파일도 함께 고쳤다(묶는 경로: ${경로.join(' ')}) — 그 파일은 이 다시 묶음과 증명 해시에서 빠진다:`,
      ...줄, ...(고침.length > 10 ? [`  - … 커밋 ${고침.length - 10}개 더`] : []),
      `함께 검수받으려면 경로에 더한다(다음 다시도 물려받는다): node tools/검수묶음.mjs 다시 ${o.이름} --앞 ${o.앞} --경로 ${밖파일.slice(0, 20).join(' ')}${밖파일.length > 20 ? ' …' : ''}`,
      '이 검수와 상관없는 고침(남의 일을 같은 커밋에 실은 것)이면 까닭을 적어 넘긴다: --경로밖 "<까닭>" — 묶음 글에 그 파일과 까닭이 실린다'].join('\n'));
  }
  알리기(`경로 밖 파일 ${밖파일.length}개(${경로글(밖파일, 4)})를 묶지 않고 넘긴다 — 까닭: ${까닭}`);
  return { 까닭, 고침 };
}
/** 다시 <새 이름> --앞 <앞 이름>: 앞 사슬 끝이 검수한 후보와 지금 후보 사이 diff만 묶는다. 앞 고리에서 반영한 P0·P1이 다시 볼 지적이다. */
export async function 다시하기(o, { 알리기 = () => {} } = {}) {
  if (!o.이름) throw new Error('새 이름이 필요하다');
  if (!o.앞) throw new Error('--앞 <앞 검수 이름·폴더>가 필요하다');
  if (o.합침만) 합침옵션검사(o);
  let 앞폴더이름 = 폴더찾기(o.앞);
  const 건넌 = [];
  if (!fs.existsSync(path.join(앞폴더이름, '묶음.json'))) throw new Error(`앞 검수 묶음이 없다: ${앞폴더이름}`);
  // 합침만은 합침 고리 위에 쌓지 않는다 — 앞이 합침 고리면 그 앞의 마지막 검수 고리에 바꿔 잇는다(남의 커밋마다 고리가 쌓여 30고리에 닿지 않게, Fable 설계 검토 P3)
  if (o.합침만) {
    const 처음앞 = 앞폴더이름;
    // 합침 고리는 모두 마지막 검수 고리를 만든 작업본에서 만들어진다(아래 닻) — 건너뛴 고리도 그런지 합침고리만들기가 견준다(닻 전에 만들었거나 손댄 고리)
    for (let k = 0; k < 30; k++) { const m = readJson(path.join(앞폴더이름, '묶음.json')); if (m.갈래 !== '합침' || !m.증명 || !Object.hasOwn(m.증명, '합침')) break; 건넌.push({ 이름: path.basename(앞폴더이름), 저장소: m.저장소 || null }); 앞폴더이름 = 앞폴더(m); }
    if (앞폴더이름 !== 처음앞) 알리기(`앞 ${path.basename(처음앞)}은 합침 고리라 마지막 검수 고리 ${path.basename(앞폴더이름)}에 잇는다`);
  }
  const 폴더 = 폴더찾기(o.이름, o.폴더);
  if (fs.existsSync(path.join(폴더, '묶음.json'))) throw new Error(`이미 있는 묶음: ${폴더} — 다른 이름을 쓴다`);
  // 앞 사슬은 지금 파일 대조만 빼고 다 맞아야 한다 — 앞 고리에서 반영한 P0·P1이 이번에 다시 볼 지적이 된다
  const 앞 = 사슬판정(앞폴더이름, { 저장소: o.저장소 || null, 지금대조: false, 끝반영: '대상' });
  // 생성물 칸(2026-11-21)은 첫 판에서 다시를 받지 않는다 — 원천을 고치면 생성물이 다시 지어지므로 새 후보 · 새 명세로 새로 준비한다.
  if (o.생성물 || 앞.고리들.some(g => g.목록.설정?.생성물 || g.최종?.생성물)) throw new Error('생성물 칸이 있는 검수는 다시를 받지 않는다 — 고친 원천 · 명세로 후보를 새로 짓고 새 이름으로 준비한다(--생성물)');
  if (앞.사유.length) throw new Error(`앞 검수 ${path.basename(앞폴더이름)}가 아직 끝나지 않았다 — ${앞.사유.join(' / ')}`);
  const 처음 = 앞.고리들[0], 끝고리 = 앞.고리들.at(-1), 앞설정 = 처음.목록.설정;
  const 정책 = 끝고리.정책;
  if (정책.예외) throw new Error('예외 정책(내부·아주작은수정·콘텐츠) 묶음은 다시 검수하지 않는다 — 새로 준비한다');
  if (o.끝판 && !끝판정책(정책)) throw new Error('--끝판은 GPT가 작성한 백엔드 사슬(정책 판 5부터)에서만 쓴다');
  const 저장소 = path.resolve(o.저장소 || 처음.목록.저장소);
  if (!fs.existsSync(저장소)) throw new Error(`앞 검수의 작업본이 없다: ${저장소} — --저장소 <지금 작업본>으로 준다`);
  // 경로: 첫 준비의 경로에 앞 고리들이 --경로로 더한 경로(끝 고리 설정에 모여 있다)와 이번에 더할 경로를 잇는다 — 빈 경로는 저장소 전체라 더하지 않는다
  const 앞경로 = [...new Set([...(앞설정.경로 || []), ...(끝고리.목록.설정?.경로 || [])])];
  const 더함 = [...(o.경로 || []), ...(o.경로목록 || [])].map(p => String(p).replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, ''));
  for (const p of 더함) if (!p || path.isAbsolute(p) || p.includes(':') || p.split('/').some(x => !x || x === '.' || x === '..')) throw new Error(`--경로는 저장소 안 상대 경로다: ${p || '(빈 값)'}`);
  if (더함.length && !앞경로.length) throw new Error(`앞 검수 ${끝고리.이름}는 저장소 전체가 범위다(첫 준비에 경로가 없다) — 더할 경로가 없으니 --경로를 빼고 부른다`);
  const 설정 = { 종류: 정책.종류, 저장소, 바탕: 처음.목록.바탕, 끝: o.끝 ? 커밋풀기(o.끝, 저장소) : '작업본', 경로: [...new Set([...앞경로, ...더함])], 곁: 앞설정.곁 || [],
    시험: o.시험 || [], 시험결과: o.시험결과 ? path.resolve(o.시험결과) : null, 뺌: 앞설정.뺌 || [], 넣음: 앞설정.넣음 || [], 크기: o.크기 ? Number(o.크기) : 기본크기,
    배포후보: o.배포후보 ? path.resolve(o.배포후보) : 끝고리.목록.설정?.배포후보 || null, 배경파일: o.배경 ? path.resolve(o.배경) : null };
  if (!(설정.크기 >= 30_000)) throw new Error('--크기는 30000 이상 바이트');
  if (설정.시험.length && 설정.시험결과) throw new Error('--시험과 --시험결과는 함께 쓰지 않는다');
  // 새 배포 후보도 처음 검수와 같은 정책(종류)이어야 한다 — 화면 후보를 백엔드 검수로 잇지 않는다
  const 앞최종 = 끝고리.최종, 앞후보 = 앞최종.배포후보 ?? null, 판끝 = 설정.끝 === '작업본' ? null : 설정.끝.커밋;
  // 경로 밖 고침(11-13 Fable P1 — 검수 자료): 고친 커밋이 경로 밖 배포 파일도 함께 고쳤으면 그 파일이 묶음 · 증명 해시에서 빠진 채 지나가지 않게 멈춘다.
  // 합침만은 남의 커밋만 잇는 기계 대조라 보지 않는다(합침 대조가 이 작업본의 고침이 섞이면 따로 거절한다).
  // 작업본 판의 머리는 여기서 한 번 읽어 경로 밖 대조 · 묶음 글 · 증명에 함께 쓰고, 끝에서 그대로인지 본다(GPT GA3 — 그사이 다른 세션이 커밋하면
  // 대조한 머리와 증명 머리가 갈린다)
  const 시작머리 = 판끝 ? null : 커밋풀기('HEAD', 저장소);
  const 경로밖 = o.합침만 ? null : 경로밖보기({ o, 끝고리, 저장소, 경로: 설정.경로, 판끝, 새끝: 판끝 || 시작머리.커밋, 사슬파일: 앞최종.파일.map(f => f.경로), 알리기 });
  const 내용 = new Map();
  const 재기 = () => {
    const 파일들 = 바뀐파일들({ 바탕: 설정.바탕.커밋, 끝: 판끝 || '작업본', 경로: 설정.경로, cwd: 저장소 });
    const 지금 = 소스스냅샷(설정, 파일들, { 내용 });
    const 있음 = new Set(지금.map(f => f.경로));
    // 앞 고리에 있던 경로는 바탕으로 돌아갔어도 계속 묶는다
    for (const f of 앞최종.파일) if (!있음.has(f.경로)) 지금.push(파일상태(저장소, f.경로, { rev: 판끝, 역할: f.역할, 내용 }));
    return { 지금: 지금.sort((a, b) => a.경로.localeCompare(b.경로)), 후보: 후보읽기(설정.배포후보) };
  };
  const 잼 = 재기();
  const 지금판 = 잼.지금, 지금후보 = 잼.후보;
  if (정규해시(정책만들기({ ...앞설정, 배포후보: 설정.배포후보 }, 처음.목록.파일, { 판: 정책.판, 원천판: 지금판 })) !== 정규해시(정책)) throw new Error('새 배포 후보가 처음 검수의 정책과 맞지 않는다 — 새로 준비한다');
  const 판맞춤 = 최종 => { const m = new Map(최종.파일.map(f => [f.경로, f])); return 지금판.map(f => m.get(f.경로) ?? 파일상태(저장소, f.경로, { rev: 설정.바탕.커밋, 역할: f.역할 })); };
  const 앞판 = 판맞춤(앞최종);
  const 바뀐 = 바뀐경로들(앞판, 지금판, 앞후보, 지금후보);
  if (일상백엔드정책(정책)) {
    const 새핵심 = [...new Set([...(바뀐.소스 || []), ...(바뀐.후보 || [])].filter(핵심승격경로인가))];
    if (새핵심.length) {
      throw new Error(`일상 백엔드 다시 검수에서 핵심 승격 대상 경로(${새핵심.slice(0, 3).join(', ')})가 변경되었다 — 일상 사슬로 이어갈 수 없으므로 --등급 핵심으로 새로 준비한다`);
    }
  }
  // 앞 판 바이트: 가까운 고리의 내용 보관부터, 옛 묶음이면 git의 그 경로 판(앞 고리 끝·머리 커밋, 바탕, HEAD·origin 이력)에서
  const 앞폴더들 = [...앞.고리들].reverse().map(g => g.폴더);
  const 판들 = [...new Set([...앞.고리들.flatMap(g => [g.목록.끝 && g.목록.끝 !== '작업본' ? g.목록.끝.커밋 : null, g.목록.머리커밋?.커밋]), 설정.바탕.커밋].filter(Boolean))];
  const 앞바이트 = (h, 경로, 꼴, 후보폴더 = null) => {
    if (!h) return null;
    const b = 앞내용찾기(h, 경로, 꼴, { 폴더들: 앞폴더들, 저장소, 판들, 후보폴더 });
    if (b === undefined) throw new Error(`앞 판 내용을 찾지 못했다: ${경로} (sha256 ${h.slice(0, 12)}) — 내용 보관 전에 준비한 옛 묶음이고 git에도 그 판이 없다. 새 이름으로 처음부터 준비한다`);
    return b;
  };
  const 대상 = 앞.대상후보.map((x, i) => ({ 아이디: `Q${i + 1}`, 고리: 끝고리.이름, 번호: x.번호, 출처: x.출처, 묶음: x.묶음 ?? null, 등급: x.등급, 위치: x.위치, 인용: x.인용, 문제: x.문제, 방향: x.방향 || '', 처리: x.처리, 이유: x.이유 || '' }));
  // 끝 판(판 5 GPT 작성): Claude가 마지막으로 본 고리부터 지금까지 쌓인 diff를 보인다 — 해시 사슬의 앞 판·바뀐 경로는 앞 고리 그대로다
  const 본고리 = o.끝판 ? [...앞.고리들].reverse().find(g => !g.델타 || g.목록.검수자들?.includes('Claude')) : 끝고리;
  const 본판 = 본고리 === 끝고리 ? 앞판 : 판맞춤(본고리.최종), 본후보 = 본고리.최종.배포후보 ?? null;
  const 본바뀐 = 본고리 === 끝고리 ? 바뀐 : 바뀐경로들(본판, 지금판, 본후보, 지금후보);
  if (!본바뀐.소스.length && !본바뀐.후보.length) throw new Error(대상.length
    ? `앞 검수 ${끝고리.이름} 뒤 바뀐 것이 없다 — 반영했다는 ${대상.map(t => t.번호).join(', ')}의 고침이 검수 범위(바탕 ${설정.바탕.커밋.slice(0, 9)}${설정.경로.length ? ` · 경로 ${설정.경로.join(' ')}` : ''}) 안에 있는지 본다`
    : `다시 볼 것이 없다 — 앞 검수 ${끝고리.이름}로 확인한다`);
  // 합침만: 검수자를 부르지 않고 앞 검수 판 ⊕ origin 판을 기계로 대조해 잇는다 — 이 세션의 손 고침이 한 줄이라도 있으면 거절
  if (o.합침만) return 합침고리만들기({ 폴더, 앞, 끝고리, 정책, 설정, 저장소, 판끝, 잼, 재기, 내용, 지금판, 지금후보, 앞판, 앞후보, 바뀐, 대상, 앞바이트, 건넌 });
  // P2·P3만 고친 판은 다시 검수하지 않고 다음 판으로 미룬다(다시 볼 지적 없는 다시 101회차 가운데 P0·P1이 나온 것은 8회차였다).
  // 공개본이 움직여 후보만 다시 지은 판은 고침이 아니라 그대로 잇는다.
  if (정책.판 >= 5 && !대상.length && 바뀐.소스.length && !o.끝판 && !o.함께올림) throw new Error(`다시 볼 P0·P1 없이 소스만 바뀌었다 — P2·P3 고침은 다시 검수하지 않고 다음 판으로 미룬다: 고침을 빼고 앞 검수 ${끝고리.이름}로 올린다. 꼭 이번에 함께 올려야 하면 --함께올림 <까닭>을 준다`);
  const 관문칸 = 설계관문보기(폴더, 바뀐.소스, o);
  fs.mkdirSync(폴더, { recursive: true });
  let 시험 = null;
  if (설정.시험.length) { 알리기(`시험: node --test ${설정.시험.join(' ')}`); 시험 = 시험돌리기(설정.시험, { cwd: 저장소, 폴더 }); }
  else if (설정.시험결과) 시험 = 받은시험결과(설정.시험결과, 폴더);
  if (정규해시(잼) !== 정규해시(재기())) throw new Error('다시 검수 준비 중 소스·배포 후보가 바뀌었다 — 다시 한다');
  if (시작머리 && 커밋풀기('HEAD', 저장소).커밋 !== 시작머리.커밋) throw new Error('다시 검수 준비 중 작업본 HEAD가 움직였다(다른 세션의 커밋 · 따라가기) — 다시 한다');
  const 검수자들 = 다시검수자들(정책, 대상, { 끝판: Boolean(o.끝판) });
  const 항목들 = [], diff글 = [], 파일목록 = [];
  if (대상.length) 항목들.push(항목('Q01', `다시 볼 지적 ${대상.length}건 — 앞 검수 「${끝고리.이름}」에서 나와 고친 것`, 대상.map(t => [`- [${t.아이디}] ${t.출처} ${t.번호} · ${t.등급} · ${t.위치}`,
    `  인용: ${t.인용}`, `  문제: ${t.문제}`, `  고칠 방향: ${t.방향}`, `  Claude의 처리: ${t.처리}${t.이유 ? ` — ${t.이유}` : ''}`].join('\n')).join('\n')));
  if (시험) 항목들.push(항목('T01', '시험 결과', 시험결과글(시험)));
  const 앞맵 = new Map(본판.map(f => [f.경로, f])), 지금맵 = new Map(지금판.map(f => [f.경로, f]));
  let k = 0;
  for (const 경로 of 본바뀐.소스) {
    const a = 앞맵.get(경로), b = 지금맵.get(경로);
    const 상태 = !a.sha256 ? '새' : !b.sha256 ? '지움' : a.sha256 === b.sha256 ? '모드' : '바뀜';
    const 뺀까닭 = !맞나(경로, 설정.넣음) && 맞나(경로, [...기본뺌, ...설정.뺌]) ? '생성물·잠금 파일(처음 검수처럼 내용은 싣지 않는다)' : null;
    파일목록.push(`- ${상태} ${경로}${뺀까닭 ? ` — 뺌: ${뺀까닭}` : ''}`);
    if (뺀까닭) continue;
    const 앞b = 앞바이트(a.sha256, 경로, a.해시꼴), 지금b = b.sha256 ? 내용.get(b.sha256) : null;
    if (b.sha256 && !지금b) throw new Error(`지금 판 내용을 못 읽었다: ${경로}`);
    const d = 상태 === '모드' ? { 꼴: '모드', 글: `(내용은 같고 파일 모드만 ${a.모드} → ${b.모드})` } : 두판diff(앞b, 지금b, 경로);
    항목들.push(항목(`D${String(++k).padStart(2, '0')}`, `${경로} — ${상태} (${d.꼴 === '낱말' ? '긴 줄 파일이라 바뀐 낱말만' : d.꼴 === 'diff' ? '앞 판 → 지금 판, 앞뒤 5줄' : d.꼴})`, d.글 || '(내용 차이 없음)', '코드', 경로));
    diff글.push(`### ${경로} (${상태})\n${d.글}`);
  }
  if (본바뀐.후보.length) {
    const 앞후보맵 = new Map((본후보?.항목 || []).map(x => [x.경로, x])), 지금후보맵 = new Map((지금후보?.항목 || []).map(x => [x.경로, x]));
    const 이름짝=해시청크이름짝(본바뀐.후보,앞후보맵,지금후보맵),옛이름짝=new Map([...이름짝].map(([next,old])=>[old,next]));
    항목들.push(항목('P00', '배포 후보 manifest에서 바뀐 칸 — 앞 → 지금', JSON.stringify(본바뀐.후보.map(p => ({ 경로: p, 앞: 앞후보맵.get(p) ?? null, 지금: 지금후보맵.get(p) ?? null })), null, 2)));
    for (const [i, p] of 본바뀐.후보.entries()) {
      const a = 앞후보맵.get(p), b = 지금후보맵.get(p);
      const 옛경로=이름짝.get(p),앞항목=옛경로?앞후보맵.get(옛경로):a;
      const 앞b = 앞항목?.sha256 ? 앞바이트(앞항목.sha256, 옛경로||p, 'raw', 본고리.목록.설정?.배포후보 || null) : null;
      let 지금b = null;
      if (b?.sha256) {
        지금b = fs.readFileSync(안전경로(설정.배포후보, p));
        if (sha(지금b) !== b.sha256) throw new Error(`배포 후보 내용이 manifest와 다르다: ${p}`);
        내용.set(b.sha256, 지금b);
      }
      const 새경로=옛이름짝.get(p);
      const d = 후보내용대조(p,앞항목,b,앞b,지금b,{옛경로,새경로,새항목:새경로?지금후보맵.get(새경로):null});
      파일목록.push(`- 배포 후보 ${!a ? '새' : !b?.sha256 ? '지움' : '바뀜'} ${p}`);
      항목들.push(항목(`P${String(i + 1).padStart(2, '0')}`, `배포 후보 ${p} (${a ? `${a.종류}·${a.모드 ?? '-'}` : '없음'} → ${b ? `${b.종류}·${b.모드 ?? '-'}` : '없음'})`, d.글 || '(내용 차이 없음)', '코드', null));
      diff글.push(`### 배포 후보 ${p}\n${d.글}`);
    }
  }
  // --경로밖으로 넘긴 파일은 묶지 않았다는 것을 검수자가 읽는 글에 남긴다(파일 목록 칸 — 묶음 글은 증명 항목 해시에 묶인다)
  // 끝 판은 Claude가 마지막으로 본 고리부터 쌓인 diff를 보이니, 그 사이 고리가 넘긴 경로 밖 기록도 함께 싣는다(카본 A1)
  const 밖기록들 = [...(o.끝판 ? 앞.고리들.slice(앞.고리들.indexOf(본고리) + 1).filter(g => g.목록.경로밖).map(g => [`앞 고리 ${g.이름}: `, g.목록.경로밖]) : []), ...(경로밖 ? [['', 경로밖]] : [])];
  for (const [머리, 밖] of 밖기록들) {
    if (밖.못가림) 파일목록.push(`- ${머리}경로 밖 대조 못 함(${밖.못가림}) · 까닭: ${밖.까닭}`);
    for (const c of 밖.고침 || []) for (const p of c.밖) 파일목록.push(`- ${머리}경로 밖(묶지 않음) ${p} — 커밋 ${c.커밋.slice(0, 9)} 「${커밋제목줄임(c.제목)}」${c.못가림 ? ` · ${c.못가림}` : ''} · 까닭: ${밖.까닭}`);
  }
  const 앞후보해시 = 정규해시({ 파일: 앞최종.파일, 배포후보: 앞후보 }), 새후보해시 = 정규해시({ 파일: 지금판, 배포후보: 지금후보 });
  const 끝판글 = o.끝판 ? `\n\n## 끝 판 확인\n이 묶음의 diff는 Claude가 마지막으로 본 「${본고리.이름}」부터 지금까지 쌓인 전체 변경이다 — 배포 전 마지막 교차 확인이므로 이 diff 전체에서 실제 문제를 찾는다.` : '';
  const 머리커밋 = 시작머리, 지금머리 = 판끝 || 머리커밋.커밋;   // 묶음 글 머리말과 증명에 함께 묶는다(경로 밖 대조와 같은 머리)
  const 검수차수 = 앞.고리들.filter(g => !g.합침).length + 1;
  const 규칙 = `${다시규칙글(정책.종류, 정책.작성자, { 판: 정책.판, 차수: 검수차수 })}${끝판글}\n\n검수 정책: ${JSON.stringify(정책)}\n앞 후보 ${앞후보해시} → 지금 후보 ${새후보해시}\n머리 커밋: ${지금머리}`;
  const 배경 = 설정.배경파일 ? fs.readFileSync(설정.배경파일, 'utf8') : `(배경 글 없음) 앞 검수 「${끝고리.이름}」 뒤에 고친 부분이다 — 다시 볼 지적과 diff로 판단한다.`;
  const 한계잣대글 = 앞설정.한계잣대글 || 처음.목록.한계잣대글 || null;
  const { 글, 표식 } = 묶음글({ 규칙, 배경, 한계잣대글, 커밋: null, 파일목록, 이름: 'A', 차례: 1, 전체: 1, 항목들 });
  const 버퍼 = Buffer.from(글, 'utf8');
  if (버퍼.length > 설정.크기) throw new Error(`바뀐 부분이 ${Math.round(버퍼.length / 1024)}KB라 한 묶음(${Math.round(설정.크기 / 1024)}KB)에 안 든다 — 고친 범위가 크면 새 이름으로 처음부터 준비한다`);
  글쓰기(path.join(폴더, '묶음-A.txt'), 버퍼);
  const diff = `${diff글.join('\n')}\n`;
  글쓰기(path.join(폴더, 'diff.patch'), diff);
  내용넣기(폴더, 내용);
  const 묶음 = { 이름: 'A', 파일: '묶음-A.txt', 바이트: 버퍼.length, sha256: sha(버퍼), 표식, 항목: 항목들.map(x => x.id), 파일들: [...new Set(항목들.map(x => x.파일).filter(Boolean))], 갈래: '코드', 대상: 대상.map(t => t.아이디) };
  const 보조파일 = 시험 ? [{ 경로: 시험.tap, sha256: sha(fs.readFileSync(path.join(폴더, 시험.tap))) }] : [];
  const 증명 = 다시증명({ 정책, 앞: { 이름: 끝고리.이름, 후보해시: 앞후보해시, 검토입력해시: 앞최종.검토입력해시 }, 앞후보, 대상, 검수자들, 앞판, 파일: 지금판, 배포후보: 지금후보, 새후보해시, 바뀐경로: 바뀐, 항목: [묶음.sha256], 자료해시: sha(diff), 보조파일, 머리: 지금머리, ...(o.끝판 ? { 끝판: true } : {}) });
  // 같은 곳에서 두 회차 연달아 P0·P1이면 땜질을 멈추고 설계부터 — 막지는 않고 알린다
  const 경고 = 끝고리.델타 && 끝고리.목록.대상?.length && 대상.length ? `두 회차 연달아 P0·P1이다(${끝고리.목록.앞?.이름} → ${끝고리.이름}) — 같은 곳이면 땜질을 멈추고 설계부터 다시 본다(운영 원칙 「재검수와 배포 후보」)` : null;
  const 목록 = { 도구: 'tools/검수묶음.mjs', 판: 2, 갈래: '델타', 이름: path.basename(폴더), 종류: 정책.종류, 정책, 만든때: new Date().toISOString(), 저장소, 바탕: 설정.바탕, 끝: 설정.끝,
    머리커밋, 설정, 앞: { 이름: 끝고리.이름, 폴더: 끝고리.폴더 }, 대상, 검수자들, 바뀐경로: 바뀐,
    파일: 바뀐.소스.map(경로 => ({ 경로, 상태: !앞맵.get(경로).sha256 ? 'A' : !지금맵.get(경로).sha256 ? 'D' : 'M' })), 시험, 최대바이트: 설정.크기, 묶음: [묶음], 증명, ...(경고 ? { 경고 } : {}),
    ...(o.끝판 ? { 끝판: true } : {}), ...(o.함께올림 ? { 함께올림: o.함께올림 } : {}), ...(더함.length ? { 경로더함: 더함 } : {}), ...(경로밖 ? { 경로밖 } : {}), ...관문칸 };
  writeJson(path.join(폴더, '묶음.json'), 목록);
  writeJson(path.join(폴더, '지적표.json'), { 이름: 목록.이름, 지적: [] });
  다시페이블쓰기(폴더, 목록);
  if (경고) 알리기(경고);
  return { 폴더, 목록 };
}

// ── 집계 ───────────────────────────────────────────────────────────
const 닫힘 = new Set(['반영', '재현 안 됨']);
export function 집계하기(목록, 결과들, 표, G결과들 = [], C결과들 = [], F결과들 = []) {
  const 델타 = 목록.갈래 === '델타';   // 다시 검수 묶음: 그 지적을 낸 검수자(Fable도 묶음 답)가 필수, 반영한 P0·P1은 다음 다시 검수까지 열려 있다
  // 한계로 닫은 P1은 지금의 기록이 받칠 때만 닫힌다(목록.한계사슬머리는 집계 명령이 사슬을 따라가 넣는다)
  const 한계닫힘 = x => x.처리 === '한계로 닫음' && 한계닫힘까닭(x, 목록.이름, 목록.한계사슬머리 ?? null) === null;
  const 셈 = 출처 => {
    const xs = 표.지적.filter(x => x.출처 === 출처), c = k => xs.filter(x => x.처리 === k).length;
    return { 건: xs.length, 반영: c('반영') + c('일부 반영'), 반영만: c('반영'), 일부: c('일부 반영'), 안함: c('반영 안 함'), 재현안됨: c('재현 안 됨'), 후속: c('후속'), 한계: c('한계로 닫음'),
      미정: xs.filter(x => !x.처리).length, 등급: Object.fromEntries(['P0', 'P1', 'P2', 'P3'].map(g => [g, xs.filter(x => x.등급 === g).length])) };
  };
  const 아 = 셈('아르곤'), 지 = 셈('GPT'), 씨 = 셈('Claude'), 페 = 셈('Fable');
  const 상태표 = (rs, 누구 = null) => 목록.묶음.map(b => {
    const r = rs.find(x => x.묶음 === b.이름);
    let 상태 = r?.상태 ?? '안 보냄';
    if (누구 === 'GPT' && 상태 === '막힘' && 아스트라한도오류인가(r)) 상태 = '실패';
    if (누구 === 'GPT' && r && 상태 === '읽음') {
      const 위반 = GPT아스트라검증위반사유(목록, r);
      if (위반) 상태 = GPT검증위반상태(r);
    }
    return { 이름: b.이름, 상태, 입력같음: r ? r.입력sha256 === b.sha256 : null, 초: r?.초 ?? null, 빠진항목: r?.빠진항목 || [] };
  });
  const 묶음상태 = 상태표(결과들, '아르곤'), G묶음상태 = 상태표(G결과들, 'GPT');
  const 덜읽음 = 상태 => 상태.filter(b => b.상태 !== '읽음' || b.입력같음 === false);
  const 덜글목록 = 상태 => 덜읽음(상태).filter(b => b.상태 !== '보내는 중');
  const 덜글 = 상태 => 덜글목록(상태).map(b => `${b.이름}(${b.입력같음 === false ? '입력 SHA 다름' : b.상태})`).join(', ');
  const 막힘 = 묶음상태.some(b => b.상태 === '막힘');
  // 정책 없는 옛 목록(판 2 전): GPT는 백엔드 2차 검수에 아르곤과 함께였다. 보낸 적이 없으면 관문에 넣지 않고(구독이 끝나면 아르곤만), 보냈으면 아르곤처럼 끝까지 읽혀야 친다.
  const G보냄 = G결과들.length > 0, G막힘 = G묶음상태.some(b => b.상태 === '막힘'), G다읽음 = G보냄 && !덜읽음(G묶음상태).length;
  const 페이블있음 = Boolean(표.페이블);
  // Fable 생략 화면 묶음 · 판 11 백엔드에서 고친 P0·P1은 고친 diff를 다시 검수받아야 닫힌다
  const 생략고침 = !델타 && Boolean(목록.정책?.페이블생략) && !페이블있음;
  const 판11재검필요 = !델타 && (일상백엔드정책(목록.정책) || 핵심백엔드정책(목록.정책));
  const 열린 = 표.지적.filter(x => ['P0', 'P1'].includes(x.등급) && (델타 ? !(x.처리 === '재현 안 됨' || 한계닫힘(x)) : !(닫힘.has(x.처리) || 한계닫힘(x)) || (x.출처 === 'Fable' && x.처리 === '반영' && x.재확인 !== '통과') || ((생략고침 || 판11재검필요) && x.처리 === '반영')));
  if (목록.판 === 2) {
    // 새 판은 실행한 모델뿐 아니라 정책상 필수인 미실행 검수자도 보고한다.
    // 배포 CLI의 최종 판정은 아래 요약 상태 대신 검수확인이 원문·현재 파일로 다시 검사한다.
    // 필수는 지금 규칙(옛 판 1의 [아르곤, GPT]도 [GPT])이고, 대신한 검수는 돌았을 때만 보인다. 차례는 아르곤 · GPT · Claude · Fable.
    const 필수 = 델타 ? 목록.검수자들 : 실제필수(목록.정책), 순서 = 델타 ? null : 대체순서(목록.정책), 결과별 = { 아르곤: 결과들, GPT: G결과들, Claude: C결과들, Fable: F결과들 }, 셈별 = { 아르곤: 아, GPT: 지, Claude: 씨, Fable: 페 };
    const 핵심백 = 핵심백엔드정책(목록.정책), 일상백 = 일상백엔드정책(목록.정책), 네온일상 = 네온일상백엔드정책(목록.정책);
    const 최종페 = w => w === 'Fable' && !델타;   // 처음 묶음의 Fable은 묶음 답이 아니라 최종 답 하나
    const 검수자별 = ['아르곤', 'GPT', 'Claude', 'Fable'].filter(w => 필수.includes(w) || (최종페(w) ? 페이블있음 || 페.건 : 결과별[w].length || 셈별[w].건)).map(이름 => {
      const 상태 = 최종페(이름) ? [] : 상태표(결과별[이름], 이름);
      const 막힌들 = 최종페(이름) ? [] : 결과별[이름].filter(x => x.상태 === '막힘' && !(이름 === 'GPT' && 아스트라한도오류인가(x)));
      // GPT: API 크레딧 길로 받은 묶음 — 생략이 아니라 받은 검수로 세고, 검수자 표시와 어림 달러를 한 줄에 적는다
      const API들 = 이름 === 'GPT' || 이름 === 'Claude' ? 결과별[이름].filter(x => x?.API크레딧 && 쓸만한가(x)) : [];
      const 쓴묶음수 = 최종페(이름) ? 0 : 결과별[이름].filter(쓸만한가).length;
      const API = API들.length ? { 조직: [...new Set(API들.map(x => x.API크레딧.조직))], 어림USD: API들.reduce((a, x) => a + (Number(x.API크레딧.어림USD) || 0), 0), 묶음: API들.map(x => x.묶음) } : null;
      const 보일이름 = !API ? 이름 : API들.length === 쓴묶음수 ? `${이름}(API 크레딧 · ${API.조직.join('·')})` : `${이름}(구독 · API 크레딧 ${API.조직.join('·')} 묶음 ${API.묶음.join('·')})`;
      const GPT생략가능 = 이름 === 'GPT' && !목록.정책?.아스트라 && !핵심백 && !(일상백 && (순서 || 델타)) && !(!델타 && 목록.종류 === '화면' && Boolean(목록.정책?.페이블생략) && 카본작성금지정책(목록.정책));
      const Claude생략가능 = 이름 === 'Claude' && !핵심백 && !(일상백 && (순서 || 델타));
      const 아르곤생략가능 = 이름 === '아르곤' && !델타 && 목록.종류 === '백엔드' && 네온작성정책(목록.정책) && !핵심백;
      const 다읽음 = 최종페(이름) ? 페이블있음 : 상태.length > 0 && !덜읽음(상태).length;
      const 전부증명막힘 = !다읽음 && 막힌들.length > 0 && 상태.every(b => ['읽음', '막힘', '안 보냄'].includes(b.상태) && b.입력같음 !== false);
      return { 이름, 보일이름, API크레딧: API, 받은묶음: 상태.filter(b => b.상태 === '읽음' && b.입력같음 !== false).length, 필수: 필수.includes(이름), 셈: 셈별[이름], 묶음상태: 상태, 보냄: 최종페(이름) ? 페이블있음 : 결과별[이름].length > 0, 막힘: 상태.some(b => b.상태 === '막힘'), 전부증명막힘, 로그인막힘: 막힌들.length > 0 && 막힌들.every(x => x.차단증거?.종류 === '로그인') && 상태.every(b => ['읽음', '막힘', '안 보냄'].includes(b.상태) && b.입력같음 !== false), 전계정한도: 이름 === 'GPT' && 막힌들.length > 0 && 막힌들.every(x => 한도생략증거(x.차단증거)) && 상태.every(b => ['읽음', '막힘', '안 보냄'].includes(b.상태) && b.입력같음 !== false), 다읽음,
        API실패: 이름 === 'GPT' && 막힌들.some(x => 한도생략증거(x.차단증거) && String(x.차단증거.원문).slice(GPT한도생략문장.length).includes(' · API 크레딧 길')),
        // 한도 생략: 판 11 핵심 백엔드 및 일상 단발 순서는 한도 생략 불가(대체·복구 대기). 실패 · 잘림 · 입력 SHA 다름이 섞였으면 생략이 아니다.
        생략: (GPT생략가능 || Claude생략가능 || 아르곤생략가능)
          && 막힌들.length > 0 && 막힌들.every(x => 한도생략인가(이름, x.차단증거) && (이름 !== '아르곤' || 아르곤확인시각유효(x)))
          && 상태.every(b => ['읽음', '막힘', '안 보냄'].includes(b.상태) && b.입력같음 !== false) && !(상태.length > 0 && !덜읽음(상태).length) };
    });
    const 조건 = [];
    for (const r of 검수자별) {
      const 보내는중 = r.묶음상태.filter(b => b.상태 === '보내는 중');
      if (보내는중.length) 조건.push(`${보내는중.map(b => `${r.이름} ${b.이름}`).join(', ')} 묶음을 보내는 중 — 답을 받은 뒤 집계한다`);
      if (!목록.정책.예외 && r.필수 && !r.다읽음 && !r.생략) {
        if (최종페(r.이름)) 조건.push('Fable 최종 검수 전');
        else if (r.이름 === 'GPT' && 목록.정책.아스트라 && (G결과들.some(아스트라한도오류인가) || (r.막힘 && !r.로그인막힘))) 조건.push('아스트라 필수 검수는 Pro 한도 소진 시 생략으로 통과하지 않는다 — 구독 한도 초기화 후 다시 실행한다');
        else if (r.이름 === 'GPT' && 목록.정책.아스트라) 조건.push(`아스트라 필수 GPT 검수 미완료(${덜글(r.묶음상태)})`);
        else if (!r.전부증명막힘
          || (['GPT', 'Gemini', '네온', '카본'].includes(목록.정책.작성자) && !순서 && (대신할검수자(목록.정책, r.이름).length < 2 || (!델타 && (네온작성정책(목록.정책) || 핵심백) && 목록.종류 === '백엔드' && r.이름 === '아르곤')))
          || (핵심백 && !델타)
          || (목록.정책.작성자 === 'Gemini' && !(목록.정책.판 >= 10) && 목록.종류 === '화면' && r.이름 === 'GPT' && !r.로그인막힘 && !(목록.정책.페이블생략 && r.전계정한도))
          || (카본작성금지정책(목록.정책) && 목록.종류 === '화면' && r.이름 === 'GPT' && !r.로그인막힘 && !(목록.정책.페이블생략 && r.전계정한도))) 조건.push(`${r.이름} 묶음 ${덜글(r.묶음상태)} — 끝까지 읽힌 묶음만 검수로 친다(0건이어도)`);
      }
    }
    if (델타) {
      // 막힌 다시 검수자는 다음 차례(대신할검수자)가 끝까지 읽어야 한다
      for (const w of 필수) {
        const 차례 = 대신할검수자(목록.정책, w);
        for (const [k, who] of 차례.entries()) {
          const r = 검수자별.find(x => x.이름 === who);
          if (r?.다읽음) break;
          if (who === 'GPT' && w === 'GPT' && r?.생략) break;
          if (!r?.전부증명막힘) {
            if (k) 조건.push(`${차례.slice(0, k).join('·')} 검수가 막혀 ${who} 검수로 대신해야 한다${r?.보냄 ? ` — ${who} 묶음 ${덜글(r.묶음상태)}` : ''}`);
            else if (r?.막힘) 조건.push(`${who} 묶음 ${덜글(r.묶음상태)} — 일반 실패·미전송이 섞여 대체 검수로 넘어가지 않는다`);
            break;
          }
        }
        // 끝에 Fable이 없는 차례가 모두 막혔으면 빈 자리로 막는다
        if ((GPT자리대체정책(목록.정책) || 일상백 || 핵심백 || (네온작성정책(목록.정책) && 목록.종류 === '백엔드')) && 차례.length > 1 && !(w === 'GPT' && 검수자별.find(x => x.이름 === 'GPT')?.생략) && 차례.every(who => { const r = 검수자별.find(x => x.이름 === who); return r?.전부증명막힘 && !r.다읽음; })) 조건.push(`${차례.join('·')} 다시 검수가 모두 한도·로그인으로 막혔다 — 더 내려가지 않는다. 몫이 돌아온 뒤 다시 보낸다(--다시)`);
      }
    } else if (!목록.정책.예외 && 순서) {
      // 앞 검수자가 막혔으면 다음 차례가 끝까지 읽어야 한다(판 10 이하 GPT→아르곤→Fable, 판 11 일상 GPT→아르곤 / Claude→아르곤)
      for (const [k, who] of 순서.entries()) {
        const r = 검수자별.find(x => x.이름 === who);
        if (who === 'Fable') { if (!페이블있음) 조건.push(`${순서.slice(0, k).join('·')} 검수가 막혀 Fable 검수로 대신해야 한다`); break; }
        if (r?.다읽음) break;
        if (who === 'GPT' && r?.생략) break;
        if (!r?.전부증명막힘) {
          if (k) 조건.push(`${순서.slice(0, k).join('·')} 검수가 막혀 ${who} 검수로 대신해야 한다${r?.보냄 ? ` — ${who} 묶음 ${덜글(r.묶음상태)}` : ''}`);
          else if (r?.막힘) 조건.push(`${who} 묶음 ${덜글(r.묶음상태)} — 일반 실패·미전송이 섞여 대체 검수로 넘어가지 않는다`);
          break;
        }
        if (k === 순서.length - 1) { 조건.push(`${순서.join('·')} 검수가 모두 한도·로그인으로 막혀 실제로 읽은 검수자가 없다 — 한쪽이라도 몫이 돌아온 뒤 다시 보낸다`); break; }
      }
    } else if (!목록.정책.예외 && 네온일상) {
      // 판 11 네온 일상 백엔드: GPT가 증명된 한도·로그인으로 막히거나 한도 생략이면 같은 회사(카본) 단독 통과 불가 → 타사 Claude(Opus 5.6)가 읽어야 통과(일반 실패 섞임 시 대체 불인정 — 처음고리판정과 일치)
      const g = 검수자별.find(x => x.이름 === 'GPT'), c = 검수자별.find(x => x.이름 === 'Claude');
      if (g && !g.다읽음 && (g.전부증명막힘 || g.생략) && !c?.다읽음) {
        조건.push(c?.전부증명막힘
          ? '네온 작성 일상 백엔드에서 GPT·Claude가 모두 한도·로그인으로 막혀 타사 검수가 없다 — 같은 회사(카본) 단독 통과는 불가하므로 타사 한도 복구 뒤 다시 보낸다'
          : `네온 작성 일상 백엔드에서 GPT가 막혀 같은 회사(카본) 단독 통과는 불가 — 타사 Claude(Opus 5.6) 검수로 대신해야 한다${c?.보냄 ? ` — Claude 묶음 ${덜글(c.묶음상태)}` : ''}`);
      } else if (g && !g.다읽음 && !g.전부증명막힘 && !g.생략 && !조건.some(x => x.includes('GPT 묶음'))) {
        조건.push(`GPT 묶음 ${덜글(g.묶음상태)} — 일반 실패·미전송은 타사 대체가 아니다`);
      }
    } else if (!목록.정책.예외 && GPT자리대체정책(목록.정책)) {
      // 판 7~10 GPT 작성: GPT가 막혔으면 아르곤이 모든 묶음을 끝까지 읽어야 GPT 자리가 찬다 — 아르곤도 막히면 더 내려가지 않는다
      const g = 검수자별.find(x => x.이름 === 'GPT'), a = 검수자별.find(x => x.이름 === '아르곤');
      if (g && !g.다읽음 && g.막힘 && !g.생략 && !a?.다읽음) 조건.push(a?.막힘 ? 'GPT·아르곤이 모두 한도·로그인으로 막혀 GPT 자리가 비었다 — 더 내려가지 않는다. 몫이 돌아온 뒤 다시 보낸다(--다시)'
        : `GPT 검수가 막혀 아르곤 검수로 대신해야 한다${a?.보냄 ? ` — 아르곤 묶음 ${덜글(a.묶음상태)}` : ''}`);
    } else if (!목록.정책.예외 && 목록.종류 === '화면' && ['Claude', '카본', '네온', 'Gemini'].includes(목록.정책.작성자)) {
      const 앞필수 = 검수자별.filter(r => r.필수 && r.이름 !== 'Fable');
      if (앞필수.some(r => r.막힘 && !r.생략) && !앞필수.some(r => r.다읽음) && !페이블있음) 조건.push('필수 검수가 막혀 Fable 검수로 대신해야 한다');
    }
    // 한도 생략 때문에 어느 검수자도 끝까지 읽지 않은 묶음이 남으면 통과가 아니다(검수확인과 같게) — 묶음마다 누군가 읽었으면 선다
    const 생략자리 = 이름 => 검수자별.find(x => x.이름 === 이름)?.생략 === true;
    const 읽은묶음 = new Set(검수자별.flatMap(r => r.묶음상태.filter(b => b.상태 === '읽음' && b.입력같음 !== false).map(b => b.이름)));
    const 안읽은묶음있음 = !페이블있음 && 목록.묶음.some(b => !읽은묶음.has(b.이름));
    const GPT필요 = 델타 ? (목록.검수자들 || []).includes('GPT') : (목록.종류 === '백엔드' && !순서 && (목록.정책.필수 || []).includes('GPT'));
    const 아르곤필요 = !델타 && 목록.종류 === '백엔드' && !순서 && (목록.정책.필수 || []).includes('아르곤');
    const 판10델타GPT무독 = 델타 && 생략자리('GPT') && (네온작성정책(목록.정책) || 카본작성금지정책(목록.정책));
    if (!목록.정책.예외 && (((!GPT필요 || 생략자리('GPT')) && 생략자리('Claude') && (!아르곤필요 || 생략자리('아르곤'))) || 판10델타GPT무독) && 안읽은묶음있음) 조건.push(검수자없음사유);
    else if (!목록.정책.예외 && (일상백 || 핵심백) && 안읽은묶음있음 && !조건.length) 조건.push(검수자없음사유);
    // --끝판 다시 검수는 Claude 한도 생략으로 닫히지 않는다 — 실제 Claude 답이 끝까지 읽혀야 한다
    if (델타 && 목록.증명?.끝판 === true && !검수자별.find(x => x.이름 === 'Claude')?.다읽음) 조건.push('끝 판 Claude 확인 전 — 끝판 확인은 한도 생략으로 건너뛰지 못한다(몫이 돌아온 뒤 다시 보낸다)');
    const 생략1차이름 = 카본작성금지정책(목록.정책) ? 'GPT' : (목록.정책.작성자 === 'Gemini' && !(목록.정책.판 >= 10)) ? 'Claude' : '아르곤';
    for (const x of 열린) 조건.push(`${x.번호} ${x.등급} ${x.처리 ? (x.처리 === '반영' ? (델타 || 생략고침 || 판11재검필요 ? `반영 — 고친 diff를 다시 검수받는다(다시 <새 이름> --앞 ${목록.이름}${생략고침 ? ` — Fable 생략 묶음이라 ${생략1차이름}·Fable이 본다` : ''})` : '반영 — 같은 Fable 재확인 전') : x.처리) : '처리 미정'}`);
    const 생략글 = r => `생략(한도 없음${r.API실패 ? ' · API 크레딧 길도 못 받음' : ''})`;
    const 한줄 = 검수자별.map(r => `${r.보일이름 ?? r.이름} ${!r.보냄 && !r.셈.건 ? '미실행' : r.생략 ? (r.셈.건 || r.받은묶음 ? `${r.셈.건}건(반영 ${r.셈.반영}) · 남은 묶음 ${생략글(r)}` : 생략글(r)) : r.막힘 && !r.셈.건 ? '막힘(한도·로그인)' : `${r.셈.건}건(반영 ${r.셈.반영})`}${r.API크레딧 ? ` · 어림 $${r.API크레딧.어림USD.toFixed(2)}` : ''}`).join(' · ');
    return { 한줄, 검수자별, 아르곤: 아, GPT: 지, Claude: 씨, 페이블: 페, 묶음상태, G묶음상태, C묶음상태: 상태표(C결과들), 막힘, G보냄, G막힘, 페이블있음, 열린, 조건, 배포조건충족: !조건.length,
      안함: 표.지적.filter(x => x.처리 && x.처리 !== '반영'), 미정: 표.지적.filter(x => !x.처리) };
  }
  const 조건 = [];
  // 답을 기다리는 묶음이 있으면 앞의 막힘 결과와 상관없이 미충족이다
  const 보내는중 = [...묶음상태.filter(b => b.상태 === '보내는 중').map(b => `아르곤 ${b.이름}`), ...G묶음상태.filter(b => b.상태 === '보내는 중').map(b => `GPT ${b.이름}`)];
  if (보내는중.length) 조건.push(`${보내는중.join(', ')} 묶음을 보내는 중 — 답을 받은 뒤 집계한다`);
  if (덜글목록(묶음상태).length && !막힘) 조건.push(`카본 묶음 ${덜글(묶음상태)} — 끝까지 읽힌 묶음만 검수로 친다(0건이어도)`);
  if (G보냄 && !G막힘 && 덜글목록(G묶음상태).length) 조건.push(`GPT 묶음 ${덜글(G묶음상태)} — 끝까지 읽힌 묶음만 검수로 친다(0건이어도)`);
  if (목록.판 === 2 && 목록.정책?.필수.includes('GPT') && !G보냄 && !목록.정책.예외) 조건.push('필수 GPT 검수 미실행');
  // 아르곤이 막혀도 백엔드는 GPT가 끝까지 읽었으면 다른 회사 검수가 있는 셈이다. 둘 다 없으면 Fable로 대신한다.
  if (막힘 && !페이블있음 && !(목록.종류 === '백엔드' && G다읽음)) 조건.push(`카본이 막혀${G보냄 && !G다읽음 ? '(GPT도 끝까지 못 읽음)' : ''} Fable 검수로 대신해야 한다`);
  else if (목록.종류 === '화면' && !페이블있음) 조건.push('Fable 최종 검수 전');
  for (const x of 열린) 조건.push(`${x.번호} ${x.등급} ${x.처리 ? (x.처리 === '반영' ? '반영 — 같은 Fable 재확인 전' : x.처리) : '처리 미정'}`);
  const 한줄 = `아르곤 ${막힘 && !아.건 ? '막힘(한도·로그인)' : `${아.건}건(반영 ${아.반영})`}${G보냄 || 지.건 ? ` · GPT ${G막힘 && !지.건 ? '막힘(한도·로그인)' : `${지.건}건(반영 ${지.반영})`}` : ''}${페이블있음 || 페.건 ? ` · Fable ${페.건}건(반영 ${페.반영})` : ''}`;
  return { 한줄, 아르곤: 아, GPT: 지, 페이블: 페, 묶음상태, G묶음상태, 막힘, G보냄, G막힘, 페이블있음, 열린, 조건, 배포조건충족: !조건.length,
    안함: 표.지적.filter(x => x.처리 && x.처리 !== '반영'), 미정: 표.지적.filter(x => !x.처리) };
}
/** 집계 보고용 SYNK-Guard-1 자문 한 줄 — P0·P1을 풀어 통과한 다시 사슬만, 읽기 전용 예측으로 본다.
 * 적중 통계(기록검수자문적중)는 확인에서만 쌓으므로 여기서는 통과패치자문을 부르지 않는다(중복 집계 방지). 실패하면 빈 줄(Fail-Open). */
export async function 집계자문줄(확인, 고리들, 옵션 = {}) {
  try {
    if (확인?.통과 !== true || !Array.isArray(고리들) || 고리들.length <= 1) return '';
    const 거리 = 통과패치포집거리(확인, 고리들);
    if (!거리) return '';
    const 진단 = require('./lib/검수고유진단.js');
    const { category, enforce, truncated, passed, findingCount } = 거리.stateSnapshot || {};
    const answer = await 진단.검수고유예측({ task: 거리.taskSignature, category, enforce, truncated, passed, findingCount, ...옵션 });
    if (answer?.ok !== true) return '';
    const { task, verdict, confidence, matchedVariant } = answer;
    return 진단.검수자문보고줄({ 고유진단: { engine: 'SYNK-Guard-1', task, verdict, confidence, matchedActual: verdict === 'resolved', matchedVariant } });
  } catch { return ''; }
}
function 집계글(목록, 결과들, 표, s) {
  const 셈글 = c => `P0 ${c.등급.P0}·P1 ${c.등급.P1}·P2 ${c.등급.P2}·P3 ${c.등급.P3} · 반영 ${c.반영만}·일부 ${c.일부}·안 함 ${c.안함}·재현 안 됨 ${c.재현안됨}·후속 ${c.후속}${c.한계 ? `·한계 ${c.한계}` : ''}·미정 ${c.미정}`;
  const 상태글 = 상태 => 상태.map(b => `${b.이름} ${b.상태}${b.입력같음 === false ? '(입력 SHA 다름)' : ''}${b.초 != null ? ` ${b.초}초` : ''}${b.빠진항목.length ? `(빠짐 ${b.빠진항목.length})` : ''}`).join(' · ');
  return [
    `# 검수 ${목록.이름} — ${목록.종류}`,
    '',
    `- ${s.한줄}`,
    ...(목록.증명?.생성물 ? [`- 생성물 ${목록.증명.생성물.항목.length}개: 원천 ${목록.증명.생성물.원천.slice(0, 10)}에서 다시 지어 후보와 sha256이 같다 · 바탕 재현 같음 ${목록.증명.생성물.항목.filter(x => x.바탕재현 === true).length}개(원천 차이로 검수) · 안 됨 ${목록.증명.생성물.항목.filter(x => x.바탕재현 !== true).length}개(대조로 검수 ${목록.증명.생성물.항목.filter(x => x.바탕재현 !== true && x.대조).length}개 · 나머지는 본문 차이로 검수)${(목록.증명.생성물.JSON차이 || []).length ? ` · JSON 구조 차이 ${목록.증명.생성물.JSON차이.length}개(완전 ${목록.증명.생성물.JSON차이.filter(x => x.완전 === true).length}개)` : ''} · 명세 sha256 ${목록.증명.생성물.명세.sha256.slice(0, 12)}`] : []),
    ...(s.검수자별 ? [
      목록.갈래 === '델타'
        ? `- 다시 검수: 앞 「${목록.앞.이름}」 · 다시 볼 지적 ${목록.대상.length}건 · 다시 검수자 ${목록.검수자들.join('·')} · 바뀐 파일 ${목록.바뀐경로.소스.length}개${목록.바뀐경로.후보.length ? ` · 배포 후보 ${목록.바뀐경로.후보.length}개` : ''}${s.사슬 ? ` · 사슬 ${s.사슬.join(' → ')}` : ''}`
        : `- 작성자 ${목록.정책.작성자} · 필수 검수: ${필수글(목록.정책)}${목록.정책.예외 ? ` · 예외 ${목록.정책.예외.종류}` : ''}`,
      `- 바탕 ${목록.바탕.커밋.slice(0, 9)} → ${목록.끝 === '작업본' ? '작업본' : 목록.끝.커밋.slice(0, 9)} · 묶음 ${목록.묶음.length}개: ${s.검수자별.map(r => `${r.이름} ${r.이름 === 'Fable' && 목록.갈래 !== '델타' ? (r.보냄 ? '최종 답 받음' : '안 받음') : 상태글(r.묶음상태)}`).join(' / ')}`,
      ...s.검수자별.map(r => `- ${r.보일이름 ?? r.이름}: ${셈글(r.셈)}${r.이름 === 'Fable' && 표.페이블 ? ` · ${표.페이블.회차}회 받음` : ''}${r.API크레딧 ? ` · API 크레딧 어림 $${r.API크레딧.어림USD.toFixed(2)}(${r.API크레딧.조직.join('·')} · 묶음 ${r.API크레딧.묶음.join('·')})` : ''}`),
    ] : [
      `- 바탕 ${목록.바탕.커밋.slice(0, 9)} → ${목록.끝 === '작업본' ? '작업본' : 목록.끝.커밋.slice(0, 9)} · 묶음 ${목록.묶음.length}개: 카본 ${상태글(s.묶음상태)}${s.G보냄 ? ` / GPT ${상태글(s.G묶음상태)}` : ''}`,
      `- 카본: ${셈글(s.아르곤)}`,
      ...(s.G보냄 || s.GPT.건 ? [`- GPT: ${셈글(s.GPT)}`] : []),
      ...(s.페이블있음 || s.페이블.건 ? [`- Fable: ${셈글(s.페이블)}${표.페이블 ? ` · ${표.페이블.회차}회 받음` : ''}`] : []),
    ]),
    `- 배포 조건(재현되는 P0·P1 0건${목록.종류 === '화면' ? (목록.정책?.페이블생략 ? ` · ${카본작성금지정책(목록.정책) ? 'GPT' : (목록.정책.작성자 === 'Gemini' && !(목록.정책.판 >= 10)) ? 'Claude' : '아르곤'} 검수(Fable 생략)` : ' · Fable 최종 검수') : ''}): ${s.배포조건충족 ? '충족' : `미충족 — ${s.조건.join(' / ')}`}`,
    ...(s.다시?.length ? ['', '## 다시 볼 지적(고친 diff만 다시 본 검수)', '', ...s.다시.flatMap(g => [`- ${g.이름} ← 앞 ${g.앞} · 다시 검수자 ${g.검수자들.join('·')}${g.대상.length ? '' : ' · 대상 지적 없음(새 P0·P1만 본다)'}`,
      ...g.대상.map(t => `  - ${t.아이디} ${t.출처} ${t.번호} ${t.등급} → ${t.풀림 === null ? '답 없음' : t.풀림 ? `풀림(${t.누구})` : `안 풀림(${t.누구})`}${t.메모 ? ` — ${칸(t.메모).slice(0, 200)}` : ''}`)])] : []),
    ...(s.안함.length ? ['', '## 반영하지 않은 것', '', ...s.안함.map(x => `- ${x.번호} ${x.등급} ${x.처리} — ${칸(x.이유)} (${칸(x.위치).slice(0, 80)})`)] : []),
    ...(s.미정.length ? ['', '## 처리 미정', '', ...s.미정.map(x => `- ${x.번호} ${x.등급} ${칸(x.위치).slice(0, 80)} — ${칸(x.문제).slice(0, 160)}`)] : []),
    '', '## 지적표', '', 지적표글(표), '',
  ].join('\n');
}

// 서비스 백엔드 카본 끝 판 — 같은 판을 함께 본 128회차에서 GPT가 짚지 않은 P0·P1 20건 가운데 8건이 Town·WORLD 서비스 코드였고,
// 시험 기간에 견줄 수 있는 끝 판 49묶음에서 카본이 GPT가 놓친 반영 P1을 6건(같은 파일 기준)~11건(±15줄 기준) 더 잡았다(묶음당 중앙값 4~5분 · 막힘 0).
// 배포를 막지 않는 안내라 증명 밖이고, 별도 묶음 <이름>-끝판으로 남는다.
const 서비스경로 = p => /^(?:experiences|lib|supabase|atlas|strata|account)\/|^(?:Code\.js|엔진_[^/]+\.js)$|^docs\/마케팅\/온라인마케팅지도\/engagement\/company\//.test(p) && !/(?:^|\/)(?:tests?|qa)\/|\.test\.[cm]?js$/.test(p);
export function 끝판시험말(목록, 확인, 저장소 = 목록.저장소) {
  const 정책 = 목록.정책;
  if (!확인.통과 || 목록.종류 !== '백엔드' || 정책?.작성자 !== 'Claude' || 정책.예외 || /-끝판$/.test(목록.이름)) return null;
  if (!(확인.증명?.최종파일 || []).some(f => f.역할 === '소스' && 서비스경로(f.경로))) return null;
  if (확인.카본전체판확인 && !목록.설정?.뺌?.length) {
    if (목록.끝 !== '작업본') return null;
    // 개별 파일 증명에는 검수 뒤 새로 생긴 경로가 없다. 현재 범위까지 같을 때만 전체판 안내를 거둔다.
    try {
      const 현재 = 바뀐파일들({ 바탕: 목록.바탕.커밋, 경로: 목록.설정.경로, cwd: 저장소 });
      if (현재.length === 목록.파일.length && 현재.every((f, i) => f.경로 === 목록.파일[i].경로 && f.옛경로 === 목록.파일[i].옛경로 && f.상태 === 목록.파일[i].상태)) return null;
    } catch { /* 범위를 대조할 수 없으면 끝 판을 안내한다. */ }
  }
  const 끝 = 목록.끝 === '작업본' ? '' : ` --끝 ${목록.끝.커밋.slice(0, 9)}`, 경로 = 목록.설정?.경로 || [];
  return `끝 판 카본(배포는 막지 않는다): 서비스 백엔드라 마지막 판 전체를 카본에게도 한 번 보인다 — node tools/검수묶음.mjs 준비 ${목록.이름}-끝판 --종류 백엔드 --바탕 ${목록.바탕.커밋.slice(0, 9)}${끝} --저장소 ${목록.저장소}${경로.length ? ` --경로 ${경로.join(' ')}` : ''} --시험결과 <현재판.tap> → node tools/검수묶음.mjs 아르곤 ${목록.이름}-끝판 (재현되는 P0·P1은 고쳐 다시 <새 이름> --앞 ${목록.이름})`;
}

/** 백엔드 대체 순서의 「다음:」 안내 — 「한도·로그인으로 막히면 아르곤 <이름>, 둘 다 막히면 페이블 <이름>」. */
export function 대체안내(순서, 이름) {
  const 명령 = { GPT: 'GPT', 아르곤: '아르곤', Fable: '페이블' }, 다 = ['둘 다', '셋 다'];
  return 순서.slice(1).map((w, k) => `${k ? `${다[k - 1]} 막히면` : '한도·로그인으로 막히면'} ${명령[w] || w} ${이름}`).join(', ');
}

// ── 명령 ───────────────────────────────────────────────────────────
const 값칸 = new Set(['--경로밖', '--종류', '--등급', '--바탕', '--끝', '--저장소', '--배경', '--시험결과', '--장면', '--시각', '--캡처', '--크기', '--폴더', '--수준', '--모델', '--작성자', '--GPT구독', '--배포후보', '--예외', '--대상', '--사유', '--검수자', '--앞', '--페이블생략', '--설계검토', '--한계잣대', '--한계잣대글', '--이어감', '--함께올림', '--생성물', '--승인', '--통로', '--핵심까닭']);
const 목록칸 = new Set(['--경로', '--곁', '--시험', '--화면', '--주소뿌리', '--뺌', '--넣음', '--묶음']);
const 켜기칸 = new Set(['--다시', '--시험안함', '--캡처안함', '--새로', '--끝판', '--합침만', '--API크레딧안씀', '--아스트라', '--대조없이']);
export function 인자읽기(argv) {
  const [명령, 이름, ...나머지] = argv;
  const o = { 명령, 이름, 경로: [], 남은: [] };
  let 목록 = null;
  for (let i = 0; i < 나머지.length; i++) {
    const a = 나머지[i];
    if (값칸.has(a)) { if (i + 1 >= 나머지.length) throw new Error(`${a} 뒤에 값이 없다`); o[a.slice(2)] = 나머지[++i]; 목록 = null; }
    else if (목록칸.has(a)) { 목록 = a.slice(2) === '경로' ? '경로목록' : a.slice(2); o[목록] ||= []; }
    else if (켜기칸.has(a)) { o[a.slice(2)] = true; 목록 = null; }
    else if (a.startsWith('--')) throw new Error(`모르는 인자 ${a}`);
    else if (목록) o[목록].push(a);
    else (명령 === '준비' ? o.경로 : o.남은).push(a);
  }
  return o;
}
const 쓰는법 = () => {
  const 머리 = [];
  for (const l of fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split(/\r?\n/).slice(1)) { if (!l.startsWith('//')) break; 머리.push(l.replace(/^\/\/ ?/, '')); }
  return 머리.join('\n');
};

async function main(argv) {
  // 사람이 읽는 출력은 보이는이름()으로 거른다 — JSON 출력(확인)은 키 그대로 둔다
  const 찍기 = (...a) => console.log(...a.map(보이는이름)), 틀림 = (...a) => console.error(...a.map(보이는이름));
  let o;
  try { o = 인자읽기(argv); } catch (e) { 틀림(e.message); 찍기(쓰는법()); return 2; }
  if (/^gpt$/i.test(o.명령 || '')) o.명령 = 'GPT';
  if (/^claude$/i.test(o.명령 || '')) o.명령 = 'Claude';
  // Gemini 검수자는 보이는 이름이 「카본」(gemini-4-carbon high) — 기록 · 정책 안의 키는 옛 이름 「아르곤」 그대로라 여기서 바꿔 받는다.
  if (o.명령 === '카본') o.명령 = '아르곤';
  if (o.검수자 === '카본') o.검수자 = '아르곤';
  if (!o.명령 || !o.이름 || !['준비', '다시', '아르곤', 'GPT', 'Claude', '처리', '페이블', '페이블받기', '검수받기', '확인', '집계'].includes(o.명령)) { 찍기(쓰는법()); return 2; }
  if (o.대조없이 && o.명령 !== '확인') { 틀림('--대조없이는 확인에만 쓴다'); return 2; }
  const 알리기 = m => 틀림(`… ${m}`);
  if (o.명령 === '준비') {
    const { 폴더, 목록 } = await 준비하기(o, { 알리기 });
    찍기(`${폴더}`);
    찍기(`${목록.종류} 검수 · 바탕 ${목록.바탕.커밋.slice(0, 9)} → ${목록.끝 === '작업본' ? '작업본' : 목록.끝.커밋.slice(0, 9)} · 파일 ${목록.파일.length}개(뺌 ${목록.파일.filter(f => f.뺀까닭).length})`);
    for (const b of 목록.묶음) 찍기(`  묶음 ${b.이름}: ${Math.round(b.바이트 / 1024)}KB · 항목 ${b.항목.length}개 · ${b.갈래} · sha ${b.sha256.slice(0, 12)} · 끝 표식 ${b.표식}${b.바이트 > 목록.최대바이트 ? ` · 주의: ${목록.최대바이트}바이트를 넘었다(파일 목록이 길다)` : ''}`);
    if (목록.시험) 찍기(`  시험: ${시험한줄(목록.시험)}`);
    if (목록.화면) 찍기(`  캡처: ${목록.화면.장들.length}장 · 차이 ${목록.화면.차이들.filter(x => !x.같음).length}곳 · 못 연 화면 ${목록.화면.못연.length}${목록.화면.못끼움.length ? ` · 「전」에 못 끼운 바뀐 화면 파일 ${목록.화면.못끼움.length}개(주소 연결 확인: ${목록.화면.못끼움.slice(0, 3).join(', ')})` : ''}${목록.화면.헷갈림.length ? ` · 헷갈린 주소 ${목록.화면.헷갈림.length}(--주소뿌리)` : ''}`);
    const 앞 = 목록.화면?.전앞판;
    if (앞) 찍기(`  「전」 = 지금 공개본: 배포 후보가 아는 파일 ${앞.앞판 + 앞.새}개 가운데 ${앞.끼움.length}개를 앞판(새 파일은 404)으로 끼움${앞.끼움.length ? '' : ' — 주소 연결 확인(공개 트리를 이 PC 서버로 띄워 --화면 <이름>=<주소>로 준다)'}${앞.뿌리찾기 ? ` · 저장소 경로 요청의 후보 뿌리 ${앞.뿌리찾기.뿌리 == null ? `못 정함 — 그 요청은 바탕 판${앞.뿌리찾기.동률.length ? `(동률 ${앞.뿌리찾기.동률.slice(0, 4).join('·')})` : ''}` : 앞.뿌리찾기.뿌리 || '(저장소 맨 위)'}` : ''}`);
    if (!목록.배경) 찍기('  배경 글 없음 — 무엇을 왜 바꿨는지·글자가 동작에 엮인 곳을 --배경 <파일>로 주면 지적이 정확해진다');
    찍기(`  Fable 요약: ${path.join(폴더, 'fable.md')}`);
    if (일상백엔드정책(목록.정책)) {
      if (네온작성정책(목록.정책)) {
        찍기(`다음: node tools/검수묶음.mjs GPT ${목록.이름} · node tools/검수묶음.mjs 카본 ${목록.이름}   (일상 백엔드 GPT+카본 · Fable 미사용 · GPT 막힘 시 타사 Claude Opus 5.6 필수 · 묶음 ${목록.묶음.length}개)`);
      } else if (카본작성금지정책(목록.정책)) {
        찍기(`다음: node tools/검수묶음.mjs GPT ${목록.이름} · node tools/검수묶음.mjs Claude ${목록.이름}   (일상 백엔드 GPT+Claude Opus 5.6 · 카본 자기 검수 금지 · 묶음 ${목록.묶음.length}개)`);
      } else if (목록.정책.작성자 === 'GPT') {
        찍기(`다음: node tools/검수묶음.mjs Claude ${목록.이름}   (일상 백엔드 Claude Opus 5.6 단발 · Fable 미사용 · 막히면 카본 ${목록.이름} 대체 · 묶음 ${목록.묶음.length}개)`);
      } else {
        찍기(`다음: node tools/검수묶음.mjs ${대체순서(목록.정책)?.[0] === 'GPT' ? 'GPT' : '카본'} ${목록.이름}   (일상 백엔드 단발 · 막히면 카본 ${목록.이름} 대체 · 무검수 차단 · 묶음 ${목록.묶음.length}개)`);
      }
    } else if (핵심백엔드정책(목록.정책)) {
      const 호출 = 목록.정책.필수.map(w => (w === 'GPT' ? `node tools/검수묶음.mjs GPT ${목록.이름} --아스트라` : w === '아르곤' ? `node tools/검수묶음.mjs 카본 ${목록.이름}` : `node tools/검수묶음.mjs Claude ${목록.이름}`)).join(' · ');
      찍기(`다음: ${호출}   (핵심 백엔드 전원 필수 · 한도 생략 불가 · 묶음 ${목록.묶음.length}개)`);
    } else if (네온작성정책(목록.정책)) {
      if (목록.종류 === '화면') {
        const 아스트라앞 = 목록.정책.아스트라 ? `node tools/검수묶음.mjs GPT ${목록.이름} --아스트라 · ` : '';
        찍기(목록.정책.페이블생략
          ? `다음: ${아스트라앞}node tools/검수묶음.mjs 카본 ${목록.이름}   (Fable 생략 · 수준 ${기본수준[목록.종류]} · 묶음 ${목록.묶음.length}개${목록.정책.아스트라 ? ' · 아스트라 필수' : ''})`
          : `다음: ${아스트라앞}node tools/검수묶음.mjs 카본 ${목록.이름} → 재현 지적 고친 뒤 페이블 ${목록.이름}   (필수 ${목록.정책.아스트라 ? 'GPT 아스트라+카본+Fable' : '카본+Fable · 복잡 로직 시 GPT 추가 가능'} · 묶음 ${목록.묶음.length}개)`);
      } else {
        찍기(`다음: node tools/검수묶음.mjs GPT ${목록.이름}${목록.정책.아스트라 ? ' --아스트라' : ''} · node tools/검수묶음.mjs Claude ${목록.이름} · node tools/검수묶음.mjs 카본 ${목록.이름}   (필수 GPT+Claude+카본 · 묶음 ${목록.묶음.length}개)`);
      }
    } else if (카본작성금지정책(목록.정책)) {
      if (목록.종류 === '화면') {
        찍기(목록.정책.페이블생략
          ? `다음: node tools/검수묶음.mjs GPT ${목록.이름}${목록.정책.아스트라 ? ' --아스트라' : ''}   (Fable 생략 · 묶음 ${목록.묶음.length}개 · 카본 자기 검수 금지)`
          : `다음: node tools/검수묶음.mjs GPT ${목록.이름}${목록.정책.아스트라 ? ' --아스트라' : ''} → 재현 지적 고친 뒤 페이블 ${목록.이름}   (필수 GPT+Fable · 묶음 ${목록.묶음.length}개 · 카본 자기 검수 금지)`);
      } else {
        찍기(`다음: node tools/검수묶음.mjs GPT ${목록.이름}${목록.정책.아스트라 ? ' --아스트라' : ''} · node tools/검수묶음.mjs Claude ${목록.이름}   (필수 GPT+Claude · 묶음 ${목록.묶음.length}개 · 카본 자기 검수 금지)`);
      }
    } else if (목록.정책.작성자 === 'Gemini') {
      if (목록.종류 === '화면') {
        찍기(목록.정책.페이블생략
          ? `다음: node tools/검수묶음.mjs Claude ${목록.이름}   (Fable 생략 · 묶음 ${목록.묶음.length}개 · 카본 불가)`
          : `다음: node tools/검수묶음.mjs GPT ${목록.이름} → 재현 지적 고친 뒤 페이블 ${목록.이름}   (필수 GPT+Fable · 묶음 ${목록.묶음.length}개 · 카본 불가)`);
      } else {
        찍기(`다음: node tools/검수묶음.mjs GPT ${목록.이름} · node tools/검수묶음.mjs Claude ${목록.이름}   (필수 GPT+Claude · 묶음 ${목록.묶음.length}개 · 카본 불가)`);
      }
    } else if (목록.정책.작성자 === 'GPT') {
      찍기(`다음: node tools/검수묶음.mjs GPT ${목록.이름}${목록.정책.아스트라 ? ' --아스트라' : ''} · node tools/검수묶음.mjs Claude ${목록.이름} (또는 검수받기 --검수자 Claude · 필수 GPT+Claude · 묶음 ${목록.묶음.length}개${GPT자리대체정책(목록.정책) ? ` · GPT가 한도·로그인(주간 문턱 포함)으로 막히면 카본 ${목록.이름}이 GPT 자리를 대신하고, Claude 자리는 대신 없음` : ''})`);
    } else if (목록.정책.아스트라 && 목록.종류 === '백엔드') {
      찍기(`다음: node tools/검수묶음.mjs GPT ${목록.이름} --아스트라   (묶음 ${목록.묶음.length}개 · 아스트라 Pro 구독 전용 · 타 모델 대체/한도 생략 불가)`);
    } else if (대체순서(목록.정책)?.[0] === 'GPT') {
      // GPT가 한도면 생략(대신 없음)이고, 대신 차례는 로그인으로 막혔을 때만이다
      찍기(`다음: node tools/검수묶음.mjs GPT ${목록.이름}   (묶음 ${목록.묶음.length}개를 하나씩 · 한도면 GPT 검수는 생략(대신 없음) · ${대체안내(대체순서(목록.정책), 목록.이름).replace(/^한도·로그인으로 막히면/, '로그인으로 막히면')})`);
    } else {
      const 아스트라앞 = 목록.정책.아스트라 ? `node tools/검수묶음.mjs GPT ${목록.이름} --아스트라 · ` : '';
      찍기(`다음: ${아스트라앞}node tools/검수묶음.mjs 카본 ${목록.이름}   (수준 ${기본수준[목록.종류]} · 묶음 ${목록.묶음.length}개를 하나씩${목록.정책.아스트라 ? ' · 아스트라 필수' : ''})`);
    }
    return 0;
  }
  if (o.명령 === '다시') {
    if (o.남은.length) { 틀림(`다시에는 경로를 그냥 주지 않는다(앞 검수의 범위를 잇는다): ${o.남은.join(' ')} — 범위 밖 파일을 함께 고쳤으면 --경로 <경로…>로 더한다`); return 2; }
    const { 폴더, 목록 } = await 다시하기(o, { 알리기 });
    if (목록.갈래 === '합침') {
      const h = 목록.합침;
      찍기(`${폴더}`);
      찍기(`합침 고리 · 앞 ${목록.앞.이름} → ${목록.이름} · 검수자 없음(기계 대조) · 모양 「${h.모양}」 · origin ${h.origin.slice(0, 9)} · 바탕 ${h.바탕.slice(0, 9)}${h.나르개 ? ` · 검수한 고침을 실은 커밋 ${h.나르개.slice(0, 9)}` : ''} · 바뀐 파일 ${목록.바뀐경로.소스.length}개${목록.바뀐경로.후보.length ? ` · 배포 후보 ${목록.바뀐경로.후보.length}개` : ''}`);
      찍기(`  합친 origin 커밋 ${h.커밋들.length}개(이 작업본 올림 장부와 견줌 — 바로올리기 밖으로 올린 자기 커밋이 섞였으면 이 고리를 쓰지 않고 --함께올림으로 다시 검수한다):`);
      for (const c of h.커밋들.slice(0, 30)) 찍기(`    ${c.커밋.slice(0, 10)} ${c.커밋 === h.나르개 ? '(검수한 고침) ' : ''}${c.제목.slice(0, 110)}`);
      if (h.커밋들.length > 30) 찍기(`    … ${h.커밋들.length - 30}개 더 — 묶음.json 합침.커밋들`);
      찍기(`다음: node tools/검수묶음.mjs 확인 ${목록.이름} → 배포·공개는 --검수 ${목록.이름}`);
      return 0;
    }
    const b = 목록.묶음[0];
    찍기(`${폴더}`);
    찍기(`다시 검수 · 앞 ${목록.앞.이름} → ${목록.이름} · 바뀐 파일 ${목록.바뀐경로.소스.length}개${목록.바뀐경로.후보.length ? ` · 배포 후보 ${목록.바뀐경로.후보.length}개` : ''} · 다시 볼 지적 ${목록.대상.length}건${목록.대상.length ? `(${목록.대상.map(t => `${t.아이디}=${t.출처} ${t.번호}`).join(' · ')})` : '(새 P0·P1만 본다)'} · 다시 검수자 ${목록.검수자들.join('·')}`);
    찍기(`  묶음 ${b.이름}: ${Math.round(b.바이트 / 1024)}KB · 항목 ${b.항목.length}개 · sha ${b.sha256.slice(0, 12)} · 끝 표식 ${b.표식}`);
    if (목록.경로더함) 찍기(`  경로에 더함: ${목록.경로더함.join(' ')} — 묶는 경로 ${목록.설정.경로.join(' ')}(다음 다시도 물려받는다)`);
    if (목록.경로밖) 찍기(`  경로 밖(묶지 않음): ${[...new Set(목록.경로밖.고침.flatMap(c => c.밖))].join(' ') || '(대조 못 함)'} — 까닭: ${목록.경로밖.까닭}`);
    if (목록.경고) 찍기(`  주의: ${목록.경고}`);
    if (끝판정책(목록.정책) && !목록.검수자들.includes('Claude')) 찍기(`  이 사슬의 마지막 판은 Claude까지 본다 — 고칠 것이 끝나면 다시 <새 이름> --앞 ${목록.이름} --끝판`);
    const 할것 = 목록.검수자들.map(w => (w === 'Fable' ? `Fable 5.2(Agent model: fable — 설정이 claude-fable-5-2로 묶음 — 또는 세션 모델이 claude-fable-5-2인 세션에서 model을 비운 Agent, 답 기록의 model 칸이 claude-fable-5-2가 아니면 버림 — 운영 원칙 「한도」대로 넘긴 claude-opus-5-6 답만 예외)에 「${path.join(폴더, 'fable.md')}을 읽고 그대로 검수하라」 → node tools/검수묶음.mjs 페이블받기 ${목록.이름}`
      : w === 'Claude' ? `node tools/검수묶음.mjs Claude ${목록.이름} (또는 검수받기 ${목록.이름} <답 파일> --검수자 Claude --묶음 ${b.이름})` : `node tools/검수묶음.mjs ${w} ${목록.이름}`));
    찍기(`다음: ${할것.join(' · ')} → 새 지적은 처리 ${목록.이름} … → 집계 ${목록.이름} → 배포·공개는 --검수 ${목록.이름}`);
    return 0;
  }
  const 폴더 = 폴더찾기(o.이름, o.폴더);
  if (!fs.existsSync(path.join(폴더, '묶음.json'))) { 틀림(`묶음이 없다: ${폴더}`); return 2; }
  const 목록 = readJson(path.join(폴더, '묶음.json'));
  if (목록.갈래 === '합침' && !['확인', '집계'].includes(o.명령)) { 틀림(`${목록.이름}은 합침 고리다 — 검수자를 부르지 않는 기계 대조라 ${o.명령}을 하지 않는다(확인 · 집계만). 고침이 있으면 다시 <새 이름> --앞 ${목록.이름}`); return 2; }
  if (o.명령 === '확인' && o.대조없이) {
    // 배포 증명으로 읽히지 않게 「통과」 칸을 내지 않고, 자문과 학습 스풀도 하지 않는다
    const { 결과: r } = 검수확인고리포함(폴더, { 저장소: o.저장소, 지금대조: false });
    console.log(JSON.stringify({ 기록온전: r.통과, 사유: r.사유, 대조: '지금 파일 · 배포 후보와 맞춰 보지 않았다. 배포 · 공개의 증거가 아니다' }, null, 2));
    return r.통과 ? 0 : 1;
  }
  if (o.명령 === '확인') {
    const { 결과: r, 고리들 } = 검수확인고리포함(폴더, { 저장소: o.저장소 });
    const 코드 = r.통과 ? 0 : 1;
    // SYNK-Guard-1 자문은 판정 · 종료 코드가 정해진 뒤 통과한 사슬에만 붙이는 출력용 사본이다(Fail-Open — 실패하거나 활성 규칙이 없으면 r 그대로)
    let 출력 = r;
    if (r.통과 === true) {
      try { const { 통과패치자문 } = require('./lib/검수고유진단.js'); 출력 = (await 통과패치자문(r, { 고리들 })) ?? r; } catch { 출력 = r; }
    }
    console.log(JSON.stringify(출력, null, 2));
    // 학습 스풀은 판정 · 출력 · 종료 코드가 정해진 뒤에만, 실패해도 무시한다(Fail-Open)
    try { await 스풀기록_통과패치(r, 고리들); } catch { /* 무시 */ }
    return 코드;
  }
  if (o.명령 === '검수받기') {
    if (!o.남은[0] || !o.검수자 || o.묶음?.length !== 1) throw new Error('검수받기 <이름> <답파일> --검수자 Claude|GPT|카본(다시 검수 묶음은 Fable도) --묶음 A');
    const r = 검수받기(폴더, o.검수자, o.묶음[0], fs.readFileSync(path.resolve(o.남은[0]), 'utf8'));
    찍기(`${o.검수자} ${r.묶음} 읽음 · 지적 ${r.답.findings.length}건`); return 0;
  }
  if (o.명령 === '아르곤') {
    if (카본검수금지인가(목록.정책)) {
      틀림(카본작성금지정책(목록.정책)
        ? '카본 직접 작성 묶음(판 10)은 같은 모델 자기 검수를 하지 않는다 — GPT · Claude를 쓴다'
        : 'Gemini 작성 묶음(판 9)은 같은 회사 모델(카본)로 검수하지 않는다 — GPT · Claude를 쓴다');
      return 2;
    }
    const { 부르기 } = require('./lib/제미나이구독호출.js');
    const agy계정 = require('./lib/agy계정.js');
    // 다중 agy 계정이 등록돼 있으면 기본 계정 0%로 조기 차단하지 않고 제미나이구독호출이 남은 계정으로 자동 전환하게 둔다.
    // 12-07 역할 차례 — 카본 검수는 unmet25 계정부터 쓰고, 막히면 다음 계정으로 넘긴다(tools/lib/제미나이역할.js).
    const 다중agy = process.env.SYNK_AGY_SINGLE_ACCOUNT !== '1' && !String(process.env.SYNK_AGY_ACCOUNT || '').trim() && agy계정.계정들().length > 1;
    // 12-16 유호님 「agy에 남겨야하는거 제외하고 일단 둘 다 옮겨줘」 · 「백엔드 검수도 웹으로 옮기고」 — 화면 · 백엔드 검수는 Gemini Ultra 웹 카본
    // 여덟 줄(12-17 g · h 더함)이 먼저 받고(화면은 후 캡처 그림도 붙인다), 웹이 막힌 묶음만 agy로 간다(--통로 agy · SYNK_CARBON_ROUTE=agy면 모두 agy). tools/lib/카본웹부르기.js
    // 12-24 유호님 「웹으로 하지말고 1월 3일까지는 agy검수 필요할때는 전부 cli 나 터미널로 빠르게 진행해」 — 2027-01-03까지는 통로고르기가 agy를 준다.
    const 카본웹 = require('./lib/카본웹부르기.js');
    // --통로 스튜디오(12-17): 백엔드 묶음을 크기와 줄 자리에 상관없이 AI 스튜디오 놀이터 카본에 먼저 보낸다(못 받으면 agy, agy도 막히면 웹 줄). 화면 묶음은 받지 않는다
    const 스튜디오먼저 = /^(스튜디오|studio)$/i.test(String(o.통로 || '').trim());
    if (스튜디오먼저 && 목록.종류 !== '백엔드') { 틀림('--통로 스튜디오는 백엔드 묶음만 — 화면 묶음은 후 캡처 그림이 있으면 웹(Gemini 앱), 없으면 저절로 AI 스튜디오 먼저로 간다'); return 2; }
    let 통로;
    try { 통로 = 스튜디오먼저 ? '웹' : 카본웹.통로고르기({ 종류: 목록.종류, 강제: o.통로 || null }); } catch (e) { 틀림(e.message); return 2; }
    // 후 캡처는 웹이든 agy든 같은 넷을 붙인다(12-24 전에는 agy로 가면 글만 갔다)
    const { 그림들, 빠짐 } = 후캡처고르기(폴더, 목록);
    if (빠짐.length) { 틀림(`후 캡처 그림이 묶음 폴더에 없다(${빠짐.join(' · ')}) — 글만 보내면 못 본 화면이 통과하니 보내지 않았다. 파일을 되살리거나(검수가 끝난 묶음의 캡처는 Drive로 옮겨진다) 새 이름으로 다시 준비한다`); return 2; }
    const agy부르기 = (a) => 부르기({ ...agy의뢰만들기(a, 그림들, 폴더), 역할: '카본검수' });
    // 어디로 먼저 보낼지는 카본자리보기만들기 한 곳에서 정한다(12-18 그림 없는 의뢰서는 크기와 상관없이 AI 스튜디오 먼저, 후 캡처 그림이 붙는 화면 묶음만 Gemini 앱)
    const { 자리보기, 알림: 통로알림 } = 카본자리보기만들기({ 통로, 종류: 목록.종류, 손통로: o.통로 || 카본웹.손통로(), 그림수: 그림들.length, 자리있나: () => 카본웹.웹자리있나() });
    const call = 카본부르기만들기({ 통로, agy부르기, 웹부르기: 카본웹.검수웹부르기, 스튜디오부르기: 카본웹.스튜디오검수부르기, 그림들, 알리기, 자리보기 });
    if (통로 === 'agy' && !o.통로 && 카본웹.검수시계() < 카본웹.검수agy끝) 알리기('카본 통로: 검수는 2027-01-03까지 웹보다 agy 터미널이 먼저다(유호님 12-24, 꼭 웹이어야 하면 --통로 웹)');
    if (통로알림) 알리기(통로알림);
    const 이번시도들 = [];
    await 아르곤보내기(폴더, 목록, { 수준: o.수준 || 기본수준[목록.종류], 고른: o.묶음 || null, 다시: Boolean(o.다시), call, 몫: 다중agy || 통로 === '웹' ? (async () => null) : 몫읽기, 전체몫읽기: 아르곤전체몫읽기, 알리기, 시도기록: 이번시도들 });
    const 이번실패목록 = 이번시도들.filter(x => x.실패);
    const 보존실패목록 = 이번실패목록.filter(x => x.보존됨);
    const 표 = 지적표읽기(폴더), 상태들 = 묶음상태들(폴더, 목록);
    찍기(`카본 ${상태들.map(b => `${b.이름} ${b.상태}`).join(' · ')} · 지적 ${표.지적.filter(x => x.출처 === '아르곤').length}건${보존실패목록.length ? ` · 이번 재시도 실패(${보존실패목록.map(r => `${r.묶음}:${r.상태}`).join(', ')} · 앞 답 보존)` : ''} → ${path.join(폴더, '지적표.md')}`);
    const 생략 = 목록.정책?.페이블생략 && 목록.갈래 !== '델타';
    찍기(`다음: 재현되는 지적만 고치고 node tools/검수묶음.mjs 처리 ${목록.이름} A1=반영 "A2=재현안됨:<이유>" … → ${목록.종류 === '백엔드' || 목록.갈래 === '델타' || 생략 ? '집계' : '페이블'} ${목록.이름}${생략 ? ` (Fable 생략 — 카본 P0·P1을 고쳤으면 다시 <새 이름> --앞 ${목록.이름}로 카본·Fable이 고친 diff를 본다)` : ''}`);
    return !이번실패목록.length && 상태들.every(b => b.상태 === '읽음') ? 0 : 1;
  }
  if (o.명령 === 'Claude') {
    const 일상클로드 = 일상백엔드정책(목록.정책), 핵심클로드 = 핵심백엔드정책(목록.정책);
    let 설정;
    try { 검수자들.Claude.수준검사(o.수준 || null); 설정 = CLAUDE검수설정(o.수준 || null, o.모델 || null, { 일상백엔드: 일상클로드, 핵심백엔드: 핵심클로드 }); } catch (e) { 틀림(e.message); return 2; }
    알리기(`Claude 검수: 공식 CLI(claude -p · 구독 로그인) · 모델 ${CLAUDE설정글(설정)}`);
    // 무료 API 크레딧 길: 로그인된 구독 계정이 모두 한도일 때만 탄다. 사람 없이 되풀이되는 실행은 --API크레딧안씀으로 끈다.
    const API길 = o.API크레딧안씀 ? null : { 실패: false, 까닭: null };
    const { 계정들, 전체확인됨, 사유: 계정사유 } = 클로드구독계정조회();
    알리기(`Claude 구독 계정 차례: ${계정들.map(a => `${a.이름}${a.사용률 != null ? ` ${a.사용률}%` : ''}`).join(' → ')}${!API길 ? ' (무료 API 크레딧 길은 끔: --API크레딧안씀)' : 전체확인됨 ? ' → 무료 API 크레딧' : ''}`);
    if (!전체확인됨) 알리기(`  경고: Claude 구독 계정을 모두 확인하지 못했다(${계정사유}) — 이 계정이 한도여도 무료 API 크레딧으로 넘기지 않고 한도 생략도 적지 않는다`);
    const 이번시도들 = [];
    await Claude보내기(폴더, 목록, { 수준: o.수준 || null, 모델: o.모델 || null, 고른: o.묶음 || null, 다시: Boolean(o.다시), call: a => CLAUDE부르기({ ...a, 알리기, 계정들, 전체확인됨, API길 }), 알리기, 시도기록: 이번시도들 });
    const 이번실패목록 = 이번시도들.filter(x => x.실패);
    const 보존실패목록 = 이번실패목록.filter(x => x.보존됨);
    const API결과 = 결과들읽기(폴더, 목록, 'Claude').filter(r => r.API크레딧 && 쓸만한가(r));
    if (API결과.length) 찍기(`  무료 API 크레딧으로 받은 묶음 ${API결과.map(r => r.묶음).join('·')} · ${[...new Set(API결과.map(r => r.API크레딧.조직))].join('·')} · 어림 $${API결과.reduce((a, r) => a + (Number(r.API크레딧.어림USD) || 0), 0).toFixed(2)}`);
    const 표 = 지적표읽기(폴더), 상태들 = 묶음상태들(폴더, 목록, 'Claude');
    찍기(`Claude ${상태들.map(b => `${b.이름} ${b.상태}`).join(' · ')} · 지적 ${표.지적.filter(x => x.출처 === 'Claude').length}건 · ${보존실패목록.length ? `이번 재시도 실패(${보존실패목록.map(r => `${r.묶음}:${r.상태}`).join(', ')} · 앞 답 보존)` : `이번 모델 ${CLAUDE설정글(설정)}`} → ${path.join(폴더, '지적표.md')}`);
    찍기(`다음: 재현되는 지적만 고치고 node tools/검수묶음.mjs 처리 ${목록.이름} CA1=반영 "CA2=재현안됨:<이유>" … → 집계 ${목록.이름}${목록.갈래 === '델타' ? '' : ` — 고친 뒤에는 다시 <새 이름> --앞 ${목록.이름}로 고친 diff만 다시 본다`}`);
    return !이번실패목록.length && 상태들.every(b => b.상태 === '읽음') ? 0 : 1;
  }
  if (o.명령 === 'GPT') {
    // 모델·추론은 GPT검수설정 한 곳에서 — 계정·보내기·완료 안내와 결과가 같은 값을 적는다. --수준이나 환경 모델·아스트라 최소 수준이 틀리면 계정도 읽지 않고 멈춘다.
    const 아스트라요청 = Boolean(o.아스트라 || 목록.정책?.아스트라);
    let 설정;
    try {
      검수자들.GPT.수준검사(o.수준 || null);
      설정 = GPT검수설정(o.수준 || null, { 아스트라: 아스트라요청 });
      // 핵심 봉인(--아스트라 · 정책.아스트라)만 xhigh 이상을 강제한다. 일상은 gpt-6.3-astra · high로 그대로 부른다.
      if ((아스트라요청 || 설정.아스트라 === true) && !아스트라봉인충족인가(설정.모델, 설정.추론)) {
        throw new Error(`아스트라 검수는 ${GPT아스트라검수.모델} 추론 xhigh 이상만 허용한다(xhigh · max · ultra, 받음: ${설정.모델}-${설정.추론}) — 어느 모델도 부르지 않았다`);
      }
    } catch (e) { 틀림(e.message); return 2; }
    const 아스트라켜짐 = Boolean(아스트라요청 || 설정.아스트라 === true);
    // 이 사진은 안내에만 쓴다 — 묶음마다 GPT골라부르기가 다시 읽어 고르고, 부르는 중 한도면 다른 Pro 계정으로 다시 부른다
    const 계정들 = await GPT계정들읽기();
    const 계정 = GPT계정가리기(계정들);
    // API 크레딧 길: 아스트라 모델은 Pro 구독 전용이라 무료 API 크레딧을 쓰지 않는다.
    const API길 = (o.API크레딧안씀 || 아스트라모델인가(설정.모델) || 아스트라계열인가(설정.모델)) ? null : { 실패: false, 까닭: null };
    const 없음글 = 계정 ? null : GPT계정없음글(계정들);
    알리기(`GPT 계정: ${계정들.map(a => `${계정말(a)} ${a.요금제 || '?'} 주간 ${a.주간사용 ?? '?'}%${a.다섯시간사용 != null ? ` · 5시간 ${a.다섯시간사용}%` : ''}`).join(' · ')} → ${계정 ? 계정말(계정) : `없음(${없음글})${없음글 === GPT한도생략문장 ? (아스트라모델인가(설정.모델) || 아스트라계열인가(설정.모델) ? ' — 아스트라 Pro 구독 전용(API 크레딧 미사용)' : API길 ? ' — API 크레딧 길(허용 목록 조직)로 받아 본다' : ' — API 크레딧 길은 끔(--API크레딧안씀)') : ''}`} · 모델 ${GPT설정글(설정)} · 묶음마다 다시 읽어 고른다`);
    const 이번시도들 = [];
    await GPT보내기(폴더, 목록, { 수준: o.수준 || null, 아스트라: 아스트라요청, 고른: o.묶음 || null, 다시: Boolean(o.다시), call: a => GPT골라부르기(a, { 알리기, API길 }), 몫: async () => null, 알리기, 시도기록: 이번시도들 });
    const 뒤결과들 = 결과들읽기(폴더, 목록, 'GPT');
    const 이번실패목록 = 이번시도들.filter(x => x.실패);
    const 보존실패목록 = 이번실패목록.filter(x => x.보존됨);
    const 검증대상 = 목록.정책?.아스트라 ? 뒤결과들 : (o.묶음 ? 뒤결과들.filter(r => o.묶음.includes(r.묶음)) : 뒤결과들);
    const 표 = 지적표읽기(폴더), 상태들 = 묶음상태들(폴더, 목록, 'GPT');
    // GB4 · B1: 명시적 --아스트라 실행은 비봉인 묶음이라도 --아스트라 기준(xhigh · 배너)으로 본다 — 다른 프로세스가 일상 high로 채운 묶음이 종료 0으로 지나가지 않게
    const 아스트라요청불일치 = 아스트라켜짐 && 검증대상.some(r => r?.상태 === '읽음' && Boolean(아스트라응답위반사유(r)));
    const 모델요약 = 보존실패목록.length
      ? `이번 재시도 실패(${보존실패목록.map(r => `${r.묶음}:${r.상태}`).join(', ')} · 앞 답 보존)`
      : `이번 모델 ${GPT설정글(설정)}`;
    찍기(`GPT ${상태들.map(b => `${b.이름} ${b.상태}`).join(' · ')} · 지적 ${표.지적.filter(x => x.출처 === 'GPT').length}건 · ${모델요약} → ${path.join(폴더, '지적표.md')}`);
    const API결과 = 뒤결과들.filter(r => r.API크레딧 && 쓸만한가(r));
    if (API결과.length) 찍기(`  API 크레딧으로 받은 묶음 ${API결과.map(r => r.묶음).join('·')} · ${[...new Set(API결과.map(r => r.API크레딧.조직))].join('·')} · 어림 $${API결과.reduce((a, r) => a + (Number(r.API크레딧.어림USD) || 0), 0).toFixed(2)}`);
    찍기(`다음: 재현되는 지적만 고치고 node tools/검수묶음.mjs 처리 ${목록.이름} GA1=반영 "GA2=재현안됨:<이유>" … → 집계 ${목록.이름}${목록.갈래 === '델타' ? '' : ` — 고친 뒤에는 다시 <새 이름> --앞 ${목록.이름}로 고친 diff만 다시 본다`}`);
    return !이번실패목록.length && !아스트라요청불일치 && 상태들.every(b => b.상태 === '읽음') ? 0 : 1;
  }
  if (o.명령 === '처리') {
    if (!o.남은.length) { 틀림('처리할 지적을 준다: <번호>=<반영|일부|안함|재현안됨|후속|한계>[:<이유>] … 또는 <번호>=재확인'); return 2; }
    const 승인 = o.승인 ? { 파일: 한계승인읽기(o.승인).파일 } : null;
    const 사슬머리 = 승인 ? 사슬머리이름(폴더) : null;
    let 미정 = 0;
    const 바뀜 = 지적표고치기(폴더, 표 => { const b = 처리하기(표, o.남은, { 승인, 고리: 목록.이름 || path.basename(폴더), 사슬머리 }); 미정 = 표.지적.filter(x => !x.처리).length; return b; });
    찍기(`처리 ${바뀜.join(', ')} · 미정 ${미정}건 → ${path.join(폴더, '지적표.md')}`);
    return 0;
  }
  if (o.명령 === '페이블') {
    const 파일 = await 페이블하기(폴더, { 시험: !o.시험안함, 시험결과: o.시험결과, 캡처: !o.캡처안함, 끝: o.끝 || null, 알리기 });
    const 지금 = readJson(path.join(폴더, '페이블자료.json')), 사이 = 지금.준비뒤커밋?.수 || 0;
    찍기(파일);
    찍기(지금.끝 === '작업본'
      ? `자료를 뜬 끝: 작업본(HEAD ${지금.작업본머리?.커밋?.slice(0, 9) || '?'} + 커밋하지 않은 변경)${사이 ? ` · 준비 때 HEAD 뒤 커밋 ${사이}개` : ''}`
      : `자료를 뜬 끝: ${지금.끝.커밋.slice(0, 9)} (${지금.끝.제목.slice(0, 80)})${사이 ? ` · 준비한 끝 ${목록.끝.커밋.slice(0, 9)} 뒤 커밋 ${사이}개` : ' · 준비한 끝 그대로'}`);
    찍기(`다음: Fable 5.2(Agent model: fable — 설정이 claude-fable-5-2로 묶음 — 또는 세션 모델이 claude-fable-5-2인 세션에서 model을 비운 Agent, 답 첫 줄 · 하위 에이전트 기록의 model 칸으로 확인)에 「${파일}을 읽고 그대로 검수하라」를 주고, 답을 받으면 node tools/검수묶음.mjs 페이블받기 ${목록.이름}`);
    return 0;
  }
  if (o.명령 === '페이블받기') {
    const 답파일 = o.남은[0] ? path.resolve(o.남은[0]) : path.join(폴더, 목록.갈래 === '델타' ? `Fable-답-${목록.묶음[0].이름}.json` : '페이블-답.json');
    const 더함 = 페이블받기(폴더, fs.readFileSync(답파일, 'utf8'), { 새로: Boolean(o.새로) });
    const 페건 = 지적표읽기(폴더).지적.filter(x => x.출처 === 'Fable').length;
    찍기(`Fable 지적 ${더함.length}건 더함(${더함.join(', ') || '없음'}) · Fable ${페건}건 → ${path.join(폴더, '지적표.md')}`);
    return 0;
  }
  if (o.명령 === '집계' && 목록.갈래 === '합침') {
    const 확인 = 검수확인(폴더, { 저장소: o.저장소 }), h = 목록.합침;
    const 글 = [`# 검수 ${목록.이름} — ${목록.종류} · 합침 고리`, '',
      `- 검수자 없음 — 기계 대조: 앞 「${목록.앞.이름}」 ⊕ origin ${h.origin.slice(0, 9)}(바탕 ${h.바탕.slice(0, 9)}) · 모양 「${h.모양}」${h.나르개 ? ` · 검수한 고침을 실은 커밋 ${h.나르개.slice(0, 9)}` : ''} · 합친 origin 커밋 ${h.커밋들.length}개 · 바뀐 파일 ${목록.바뀐경로.소스.length}개${목록.바뀐경로.후보.length ? ` · 배포 후보 ${목록.바뀐경로.후보.length}개` : ''}`,
      `- 사슬 ${(확인.증명?.사슬 || [목록.이름]).join(' → ')}`,
      `- 배포 조건(사슬 끝 = 최종 바이트): ${확인.통과 ? '충족' : `미충족 — ${확인.사유.join(' / ')}`}`, '',
      '## 합친 origin 커밋', '', ...h.커밋들.map(c => `- ${c.커밋.slice(0, 10)}${c.커밋 === h.나르개 ? ' (검수한 고침)' : ''} ${칸(c.제목)}`), ''].join('\n');
    md쓰기(path.join(폴더, '보고.md'), 글);
    찍기(글.split('\n').slice(2, 5).join('\n'));
    찍기(`→ ${path.join(폴더, '보고.md')}`);
    return 확인.통과 ? 0 : 1;
  }
  if (o.명령 === '집계') {
    // 지적표·결과·표시를 한 잠금 안에서 읽는다 — 다른 프로세스가 결과와 지적표를 쓰는 사이에 읽으면 옛 지적표로 판정한다
    const { 표, 결과들, G결과들, C결과들, F결과들 } = 잠근채(폴더, () => ({ 표: 지적표읽기(폴더), 결과들: 결과들읽기(폴더, 목록), G결과들: 결과들읽기(폴더, 목록, 'GPT'), C결과들: 결과들읽기(폴더, 목록, 'Claude'),
      F결과들: 목록.갈래 === '델타' ? 결과들읽기(폴더, 목록, 'Fable') : [] }));
    try { 목록.한계사슬머리 = 사슬머리이름(폴더); } catch { 목록.한계사슬머리 = null; }
    const s = 집계하기(목록, 결과들, 표, G결과들, C결과들, F결과들);
    const { 결과: 확인, 고리들 } = 검수확인고리포함(폴더, { 저장소: o.저장소 });
    s.조건 = 확인.사유; s.배포조건충족 = 확인.통과; s.다시 = 확인.다시 || null; s.사슬 = 확인.증명?.사슬 || null;
    let 글 = 집계글(목록, 결과들, 표, s);
    const 자문줄 = await 집계자문줄(확인, 고리들);
    if (자문줄) {
      const 줄들 = 글.split('\n'), 자리 = 줄들.findIndex(x => x.startsWith('- 배포 조건'));
      if (자리 >= 0) { 줄들.splice(자리 + 1, 0, 자문줄); 글 = 줄들.join('\n'); }
    }
    md쓰기(path.join(폴더, '보고.md'), 글);
    // 첫 덩이(한 줄 집계·묶음·셈·배포 조건)만 — 제목 다음부터 첫 빈 줄까지
    const 줄들 = 글.split('\n').slice(2);
    찍기(줄들.slice(0, 줄들.indexOf('') < 0 ? 줄들.length : 줄들.indexOf('')).join('\n'));
    찍기(`→ ${path.join(폴더, '보고.md')}`);
    const 시험말 = 끝판시험말(목록, 확인, o.저장소 || 목록.저장소);
    if (시험말) 찍기(시험말);
    return s.배포조건충족 ? 0 : 1;
  }
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '준비') console.error('2026-12-25부터 새 검수는 node tools/검수.mjs로 연다. 치면 이 변경에 무엇이 필요한지와 다음 명령을 알려 준다. 이 도구는 이미 열린 사슬을 닫는 데만 쓴다.');
  main(process.argv.slice(2)).then(code => {
    process.exitCode = code;
    if (code === 0) {
      try { require('./현장주입.js').도구안내({ 단계: ['검수', 'AI_CLI'], 도구: ['검수묶음.mjs'], 최대: 3, 머리말: '검수 사슬 주의' }); } catch {}
    }
  }, error => { const 말 = 보이는이름(error.message || ''); console.error(error.stack ? error.stack.replace(error.message, 말) : 말); process.exitCode = 2; });
}
