#!/usr/bin/env node
'use strict';
/**
 * 공개 — synk.im에 내 파일만 얹어 올린다. synk.im = 공개 저장소 unmet23-lab/synk-policy의 main(GitHub Pages, Jekyll 기본 빌드).
 *
 *   node tools/공개.js 올리기 <항목…> [옵션]                                    미리 보기(커밋·push 안 함)
 *   node tools/공개.js 올리기 <항목…> -m "<메시지>" --실행 --계획 <해시> --검수 <이름>  검수·후보 대조 → 커밋 → push → 공개 주소 바이트 대조 → 배포 점검
 *   node tools/공개.js 확인 <커밋> [--재실행]                                    올라간 커밋을 다시 대조하고 배포 점검을 기다린다(남의 공개도 된다)
 *                                                                              Pages 배포 유실(빈칸 · 멈춤 꼴)이면 빈 커밋 하나로 새 배포를 건다(아래 「Pages 유실」)
 *   node tools/공개.js 채우기 [<공개경로 glob>…]                                 공개 뒤 비워진 CDN에 큰 영상을 한 번씩 받아 채운다(기본 PATH 면접 영상)
 *   node tools/공개.js 기준 [--점검 <실행 id>] [<쪽 경로…> | --전부] [-m … --실행 --계획 <해시>]
 *                                                                              배포 점검 한 회차의 캡처를 기준 이미지로 올린다(의도한 변경일 때만)
 *
 *   항목: <공개경로>=<로컬 파일·폴더> · 또는 --원본 <폴더> 아래의 <경로>(그 경로가 공개 경로다. --공개폴더 <앞>으로 앞을 붙인다)
 *   상대 경로는 부른 자리 기준이다 — 공용 작업본에서 상대 경로로 git에 없는 파일을 주면 옛 빌드일 수 있어 멈춘다(2026-11-09). D: 세션 사본은 공용 작업본으로 cd해서 부르고 사본의 절대 경로를 준다.
 *   --지움 <공개경로>(폴더는 끝에 /) · --기준 <공개 커밋> · --기준폴더 <폴더> · --전부 · --줄끝도 · --토큰 <값> · --토큰안함
 *   --허용 <공개경로>(AI 이름·제작 자료 검사와 그 경로가 부르는 import ③만 사람이 보고 넘긴다) · --후보폴더 <폴더> · --위에 <커밋>(미리 보기 전용, 지난 공개 재현)
 *   --만 <공개경로>(항목 가운데 그 경로만 올리고 지운다 — import 엇갈림을 두 번에 나눠 올릴 때 1단계)
 *   --공개전점검건너뜀 "<까닭>"(아래 4-1을 재지 않고 넘긴다 — 까닭은 --실행 커밋 메시지 끝에 남는다)
 *   공통: --json · --사본 <bare 폴더> · --새사본 · --원격주소 <url> · --주소 <사이트> · --기다림 <분> · --점검기다림 <분> · --간격 <초>
 *   올린 뒤 · 확인: --점검안함(배포 점검을 기다리지 않는다) · --다시걸기안함(Pages 실행을 보지도, 빈 커밋을 걸지도 않는다)
 *                  --색인알림안함(올린 뒤 바뀐 HTML 쪽을 네이버 · 빙에 IndexNow로 알리지 않는다 — 기본은 바이트 대조가 통과하면 알린다, 2026-12-16)
 *                  --유실간격 <분>(다시 건 배포까지 사라졌을 때 그 유실이 끝난 뒤 이만큼 지나야 또 건다 — 기본 15, 0이면 바로)
 *
 * 올리기
 *   1. 도구 전용 bare 사본(작업본·인덱스 없음, blob 없는 부분 클론)에 origin/main을 새로 받는다. Documents/synk-policy 작업본은 쓰지 않는다.
 *      사본은 ~/Documents/synk-vendor/synk-policy-publish.git(없으면 받는다). git은 모두 GIT_NO_LAZY_FETCH=1로 돌리고, 필요한 blob만 한 번에 받는다.
 *   2. 후보 = 공개본 + 내 파일. 기준이 없으면 공개본과 같은 파일·줄끝만 다른 파일은 빼고 내 판으로 덮는다.
 *      기준이 있으면 경로마다: 내 판 = 기준이면 그대로 둠, 공개본 = 기준이면 내 판, 셋이 다르면 git merge-file 3방향(겹치면 멈춤).
 *      기준 없이 폴더를 주면 남이 공개본을 직접 고친 파일까지 덮을 수 있어 목록만 보이고 멈춘다(--전부면 올린다).
 *   2-1. PC 앱 판 번호 줄(2026-12-16): PC 앱 공개(desktop/tools/publish-platform-release.cjs)가 판을 낼 때마다 라이브의 홈 · 소개 쪽 ·
 *      llms.txt 등에서 판 번호 줄을 고치므로, 원고로 그 파일을 다시 올리면 옛 판으로 되돌아갔다. 그래서 올릴 파일 가운데 그 도구의 VERSION_FILES는
 *      같은 도구의 alignVersionLines로 판 번호 줄(내려받기 주소 · 파일 이름 · Preview 판 글 · data-platform-version · 홈 소식의 PC 앱 줄)만
 *      후보 피드에 맞춘다. 후보 피드는 같이 올리는 desktop/releases/preview.json이 후보에 남으면 그 피드, 아니면 공개본 피드다.
 *      바닥 기준일과 그 밖의 줄, 기준 판은 맞추지 않는다.
 *   3. ?v= 갱신: 바뀐 파일을 ?v=로 부르는 공개 파일(html·css·js·mjs·json·svg·xml)의 그 토큰만 새 값으로 바꾼다. 사슬(json → js → html)은 끝까지 따라간다.
 *      새 값은 그 파일 sha256의 앞자리(옛 토큰이 16진 8~64자면 같은 길이, 아니면 12자, --토큰이면 그 값). 올릴 파일의 토큰은 먼저 같은 파일
 *      공개본 값으로 맞춘다(깨끗한 빌드의 토큰이 공개본과 달라서). 그대로 두는 것: 공개본 값에서 이미 바꿔 올린 토큰, 바뀌지 않은 파일의 토큰,
 *      .github/ 아래, 어느 파일도 부르지 않는 css·js·데이터 파일(지금 안 쓰는 옛 루트 app.js 등 — 알린다), 같은 이름의 파일이 여럿이라
 *      어느 것인지 모르는 참조(공개본 토큰 해시가 맞는 후보가 하나면 그것으로 본다 — 아니면 알린다).
 *      명세째 올리는 묶음(path/app) 안 파일의 토큰은 그 명세를 함께 올릴 때만 바꾼다. 다른 공개가 갈면 명세와 어긋나므로 그대로 두고 알린다.
 *   4. 검사: 배포 점검과 같은 도구 이름 규칙(후보의 .github/site-check/check.mjs에서 읽음, 도구 사본과 목록이 다르면 알림) · 그림·영상의 생성 도구 표시(C2PA 등, --허용) ·
 *      더한 줄의 AI 이름(영문·한글, --허용) · 더한 줄의 이 PC·작업 자리 경로(synk-vendor·Documents/ 등, --허용) ·
 *      저장 용량(GitHub 한도 100MiB, 경고 50MiB) · 공개 경로(밑줄 폴더·제작 자료·Jekyll 머리말) ·
 *      묶음 명세(2026-12-15, tools/lib/묶음명세.cjs): path/app을 바꾸는 공개는 올린 뒤의 파일이 build-manifest.json과 같고, 그 묶음이 지금 공개본 위에서 지은 것이어야 한다 ·
 *      import 이름 엇갈림(공개 주소 캐시 10분, tools/lib/import엇갈림.js): 바뀌는 .js·.mjs와 그 모듈을 부르는 공개본 모듈의 정적
 *      import·export를 견줘 ① 새 판 → 바뀐 모듈의 옛 판에 없는 이름 ② 바뀐 모듈의 옛 판 → 새 판에서 없어진 이름 ③ 새 판끼리 안 맞음을
 *      센다. ③은 걸림(부르는 쪽 --허용 · 아무 파일도 부르지 않는 옛 모듈이면 알림), ①·②는 「두 번에 나눠 올리기」를 보이고
 *      1단계(옛 화면과도 맞는 쪽)를 --만 명령으로 준다.
 *   4-1. 공개 전 점검(2026-11-08, tools/lib/공개전점검.js): 후보 가운데 바뀌거나 새로 생긴 HTML 쪽(+ 바뀐 스크립트 · 스타일 · 데이터의 가장
 *      가까운 위 폴더 index.html)을 후보 바이트 그대로 로컬 정적 서버로 띄워, 크롬으로 앱 틀 없이 직접 연다(처음 3초 + 창 390→1440).
 *      같은 쪽의 앞 공개본(위 커밋 판)도 같게 재서, 앞 공개본에 없던 axe 치명 위반(같은 규칙 · 같은 선택자)과 잡히지 않은 오류는 걸림,
 *      심각 이하 axe · console.error · 공개본에도 있던 것은 알림이다. 공개 뒤 배포 점검에서야 잡히던 종류를 push 전에 막는다.
 *      --실행도 push 전에 다시 잰다. 크롬을 못 띄우면 「못 잼」 알림으로 넘어간다(막지 않는다). 사람이 보고 넘기려면 --공개전점검건너뜀.
 *   5. --실행 --계획 <해시> --검수 <이름·폴더>: 계획 해시와 검수한 원천·최종 후보 바이트·삭제·모드가 맞아야 별도 인덱스 → commit-tree → fetch 재확인 →
 *      검수 뒤 후보를 고쳤으면 새 --후보폴더로 미리 보고 `node tools/검수묶음.mjs 다시 <새 이름> --앞 <검수> --배포후보 <새 후보폴더>`로 바뀐 diff만 다시 검수해
 *      --검수 <새 이름>을 준다 — 사슬(처음 검수 → 다시 검수 …)의 이음·검수는 검수확인이, 사슬 끝 후보 = 최종 바이트는 여기서 본다(2026-10-24).
 *      push(강제 없음). 그사이 origin/main이 움직였으면 새 판 위에 다시 만들고, 계획이 바뀌면(남이 내 경로를 고침) 멈춘다(세 번까지).
 *      검수 · 점검 모듈(관문모듈)이 origin/master와 다르면 처음부터 멈춘다 — 판정기 상시 허락 꼴(미리 보기가 끝에 보이는 명령)의 앞머리 git diff는 이 파일만 본다(2026-11-09).
 *   6. push 뒤 확인을 한다(바이트 대조 → 대조가 시간을 넘기면 Pages 유실 살피기 → 배포 점검).
 *
 * 확인 — curl로 공개 주소(…?probe=임의값, no-cache)를 받아 받은 바이트의 git blob id를 커밋 blob과 대조한다(지운 파일은 404, Jekyll 머리말 파일과
 *   밑줄·점 경로는 뺀다. 머리말 없는 .md는 그대로 나가 대조한다). 그 커밋 뒤 공개가 같은 경로를 다시 바꿨으면 지금 main 판으로 대조한다.
 *   다 같아지거나 --기다림(기본 12분)이 지날 때까지 --간격(20초)마다 다시 받는다. 그다음 gh로 배포 점검(site-check.yml)
 *   실행을 찾아 끝날 때까지(--점검기다림, 기본 100분) 기다린다. 대기 중 교체되면 내 커밋을 품은 다음 실행으로 본다.
 *   실패하면 실패 단계를 보이고, --재실행이면 바이트가 다 같을 때 한 번만 실패 작업을 다시 돌린다.
 *   끝난 회차의 결과 JSON(아티팩트 site-check-result)에서 기준 이미지와 달라진 쪽·새 접근성 위반을 받아 보인다(판정에는 안 쓴다 —
 *   공개 전에 막는 것은 올리기 4-1이다).
 * Pages 유실(2026-11-10, 결정 표 · 현장 노트 「syncing_files」 절): 11-04부터 커밋별 첫 배포의 약 7%를 GitHub 쪽에서 잃는다. 배포 ID가 커밋
 *   해시라 같은 커밋을 다시 돌리면(rerun · POST pages/builds) 사라진 배포를 다시 부를 뿐이고 새 커밋이 나가야 한다. 그래서 바이트 대조가
 *   시간을 넘기면 지금 main 머리(내 커밋을 품은 커밋 — Pages는 main 머리를 내준다)의 「pages build and deployment」 실행을 gh로 찾아
 *   끝나기를 기다리고(최대 12분 — deploy는 10분이면 스스로 끝난다. 러너를 못 잡은 실행은 1분쯤 보고 그만), deploy 작업 로그로 꼴을 가른다:
 *   `Current status: ` 뒤가 빈 줄이면 빈칸(유실) · 빈칸 없는 `Timeout reached`는 멈춤 · `in progress deployment`는 겹침.
 *   빈칸 · 멈춤이면 main 머리가 아직 그 커밋인지 다시 받아 보고 그 트리 그대로 빈 커밋 「Pages 다시 걸기 — <커밋> 배포 유실」(멈춤은
 *   「… 배포 멈춤」)을 강제 없이 push한다(뒤 커밋이 이미 있으면 걸지 않고 그 커밋의 배포를 본다 — 그 배포가 빈칸 · 멈춤이면 같은 규칙).
 *   그 뒤 바이트 대조 · 배포 점검을 잇는다. 멈춤도 건다(2026-11-11): 첫 시도의 빈칸과 멈춤은 같은 일이고(시간 초과 직전 빈 줄이 찍혔는지만
 *   다르다), 멈춤으로 끝난 배포는 deploy가 스스로 취소하며(로그 `Canceled deployment with ID`), 같은 실행 다시 돌리기(gh run rerun)는
 *   「main 머리가 그대로인가」를 push처럼 한 묶음으로 지킬 수 없어 도구가 하지 않는다.
 *   한 번 부를 때 한 번만 건다 — 다시 건 배포도 사라지면 알리고, 이어서 부르면 그때 한 번 더 건다. 연달아 유실(사라진 것이 이미 다시 건
 *   배포 — 머리가 「Pages 다시 걸기」 커밋이거나 다시 돌린 시도)이면 그 유실이 끝난 뒤 --유실간격(기본 15분)이 찰 때까지 도구가 기다렸다가
 *   Pages를 한 번 더 보고 그대로일 때만 건다(11-09~11-10 실측: 유실 끝 1분 안에 건 다음 배포는 3번 중 1번, 10분 넘게 지나 건 것은 5번 모두 나갔다).
 *   첫 유실은 기다리지 않고 바로 건다. 성공으로 끝난 것을 처음 보면 대조만 짧게(3분) 한 번 다시 한다.
 *   겹침 · 러너 줄 · 취소에는 빈 커밋을 걸지 않고 알리기만 한다(겹침은 앞 배포가 끝난 뒤 같은 커밋 다시 돌리기가 통한다).
 *   확인은 대조 전에 이미 끝난 유실을 한 번 먼저 본다(늦게 불렀을 때 12분을 기다리지 않게). --다시걸기안함이면 이 모두를 하지 않는다.
 * 채우기 — 쿼리 없는 공개 주소를 한 번씩 받아(동시 4개) CDN 캐시를 채우고, 다시 물어 x-cache를 적는다.
 * 기준 — 배포 점검 6단계(10-21)가 쪽마다 찍은 그림(아티팩트 site-check-shots)에서 고른 쪽을 .github/site-check/baseline/에 올린다.
 *   쪽을 안 고르면 그 회차에 달라진 쪽만 보이고 멈춘다. 올리기와 같은 미리 보기·계획 해시·push를 타고, 3방향 기준은 그 회차의 커밋이다.
 *
 * 함정과 고친 기록: docs/현장노트/배포_공개.md 「synk.im(synk-policy)」. 시험: node --test tests/공개.test.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawnSync, spawn } = require('child_process');
const 엇갈림 = require('./lib/import엇갈림.js');
const 공개전점검 = require('./lib/공개전점검.js');

const 기본원격 = 'git@github.com:unmet23-lab/synk-policy.git';
const 기본저장소이름 = 'unmet23-lab/synk-policy';
const 기본주소 = 'https://synk.im';
// site-check.yml은 한 번에 한 회차를 끝까지 실행한다. 앞 회차와 내 회차 각 45분에 준비 여유를 둔다.
const 기본점검기다림분 = 2 * 45 + 10;
const 기본사본 = path.join(os.homedir(), 'Documents', 'synk-vendor', 'synk-policy-publish.git');
/** 10-18 이후 공개 커밋의 작성자(GitHub noreply 메일). */
const 기본작성자 = { 이름: 'yuho', 메일: '301381929+unmet23-lab@users.noreply.github.com' };
const 추적 = 'refs/remotes/origin/main';
const 영oid = '0'.repeat(40);
const 기본채우기 = ['path/assets/interview/film/strict-*.mp4'];
const 한도 = { 파일: 100 * 1024 * 1024, 파일경고: 50 * 1024 * 1024, 합계경고: 300 * 1024 * 1024 };
const 토큰파일 = /\.(html?|css|m?js|json|webmanifest|svg|xml)$/i;
const 미디어파일 = /\.(png|jpe?g|webp|avif|gif|heic|mp4|m4v|mov|webm|m4a|wav|glb)$/i;
/**
 * 그림·영상·소리 안의 생성 도구 표시(C2PA 등) — 메모 「AI 도구 이름 표기 금지」(10-10)와 같은 낱말. C2PA 조각의 이름표는
 * `c2pa.claim`·`c2pa.signature`처럼 점이 붙는다 — 맨 `c2pa` 넉 자는 큰 영상에서 우연히 나와(10-19 검수) 점까지 본다.
 * 11-06에 C2PA 밖에 남는 표시를 더했다(도구마다 원본 · ffmpeg로 다시 싼 판 · 재인코딩 판을 재서 남는 꼴만, 현장 노트 배포_공개):
 * Flow · Veo 트랙 handler 「ISO Media file produced by Google Inc.」(ffmpeg가 그대로 옮긴다)와 원본의 `©too` Google,
 * 드리미나 · Seedance의 LvMetaInfo · aigc_label_type · aigc_info와 ffmpeg 뒤에도 comment로 남는 생성 번호 `vid:v…`,
 * 중국 표시 규정의 AIGC 칸(Wan · Kling — `"ContentProducer"`, XMP 꼴은 TC260:AIGC)과 Kling 비트스트림 SEI의 `kling-ai`,
 * ComfyUI가 영상 · PNG에 심는 워크플로(`"class_type"`), Suno m4a comment 「made with suno」(재인코딩해도 남는다), HyperFrames 태그.
 * 맨 veo · sora · kling 같은 짧은 이름은 큰 영상 바이트에서 우연히 나와(공개본 영상 수십 개) 넣지 않는다.
 */
const 제작표시 = /c2pa\.|openai|chatgpt|gpt-image|trainedAlgorithmicMedia|produced by Google|\xa9too[\s\S]{0,16}?Google|"ContentProducer"|TC260:AIGC|LvMetaInfo|aigc_label_type|aigc_info|dreamina|seedance|vid:v[0-9a-z]{20}|kling-ai|KLingMuse|"class_type"|made with suno|hyperframes/i;
/**
 * 배포 점검에는 없는 AI 이름(더한 줄만 본다). 화면·데이터·주석에 도구 이름을 남기지 않는 원칙.
 * 맨 `gpt`는 10-19 몽글 시범 공개에서 「GPT 이미지」가 새어 더했다(`\b`라 MonoGPT·gpt2 같은 붙은 이름은 따로 적는다).
 * runway·llama·sora·veo처럼 흔한 낱말과 같은 이름은 숫자가 붙은 꼴만 본다(10-19 공개본 948개로 잰 거짓 경보: CSS runway,
 * 스페인어 llama, 받아쓰기 모델 tokenizer.json).
 * 검수 AI fable·argon은 10-23에 더했다(배포 점검 목록에도 있다). opus·sonnet·haiku는 소리 코덱(`codecs=opus`)·받아쓰기 모델
 * 어휘와 겹쳐 숫자가 붙은 꼴만 보고, 영문 astra는 같은 어휘(`ĠAstra`)와 겹쳐 넣지 않는다(gpt-6-astra는 gpt-숫자 꼴로 잡힌다).
 */
const AI이름 = /\b(?:claude(?:\.ai)?|anthropic|chatgpt|openai|codex|gpt-?[0-9][\w.]*|gpt[- ]?image|gpt|monogpt|gemini|copilot|midjourney|higgsfield|suno|udio|nano[ -]?banana|elevenlabs|seedance|kling|typecast|demucs|cosy ?voice|mmaudio|seedvr2?|hyperframes|comfy ?ui|qwen|hailuo|veo[- ]?[0-9]|sora[- ]?[0-9]|flux[ .-]?[0-9]|fable|argon|(?:opus|sonnet|haiku)[- ]?[0-9])\b/i;
/** 한글로 적은 AI 이름. 다른 낱말 속에 들어가기 쉬운 것(사이클링·교수노조)과 검수 AI 이름(10-23)은 앞 글자가 한글이 아닐 때만 본다. */
const AI한글이름 = /지피티|제미나이|타입캐스트|힉스필드|나노 ?바나나|미드저니|일레븐 ?랩스|앤[트스]로픽|오픈 ?(?:AI|에이아이)|코파일럿|(?<![가-힣])(?:클로드|클링|수노|코덱스|제미니|[씨시]댄스|페이블|아르곤|아스트라)/i;
const AI표현 = /AI ?생성|AI로 만든|AI가 만든|AI-generated|generated (?:by|with) AI|made (?:by|with) AI/i;
/**
 * 이 PC·작업 자리 경로(더한 줄만 본다). 10-19 몽글 시범 공개에서 `Documents/synk-vendor/…`가 주석에 실려 나갔다.
 * AI 이름과 달리 맞춤 도구·vendor·처리방침까지 본다(`brief/katana/view.js`에도 있었다). 대소문자를 가린다 — 주소의 `/documents/`는 뺀다.
 * 원고 위치 머리말 `SYNK-appsscript/docs/…`와 PC 이사 안내의 OneDrive는 일부러 둔 글이라 넣지 않는다.
 */
/**
 * 거둔 말(11-06): 결정 표로 거둔 화면 말(드라마 감독 틀 · 옛 그룹 표기 등)이 공개 파일의 더한 줄에 다시 실리지 않게.
 * 목록은 tools/lib/거둔말.json — 말을 거두는 결정이 나면 거기에 한 줄을 더한다. AI 이름처럼 사람이 보고 --허용으로 넘길 수 있다.
 */
const 거둔말 = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'lib', '거둔말.json'), 'utf8')).말.map((x) => ({ 꼴: new RegExp(x.꼴), 까닭: x.까닭 })); }
  catch { return []; }
})();
const 내부경로 = /synk-vendor|SYNK-worktrees|SYNK_보안|원본창고|\bq1212\b|\bAppData\b|\bDocuments[\\/]|\b[A-Za-z]:[\\/]{1,2}Users\b|\/c\/Users\b|\.claude[\\/]|scratchpad[\\/]|(?<![\w.-])\.tmp[\\/]/;
/**
 * AI 도구 사용법 자체가 내용인 쪽 — 도구 이름 · AI 이름 검사만 뺀다. 맞춤 도구 페이지 builds/(배포 점검이 빼는 brief/와 같은 성격)와
 * AI 도구를 고르는 책 웹북 ai/manual/(12-01 결정 — 배포 점검 skipPage에도 있다), 그 책의 본문과 주간 글을 그대로 보여 주는
 * 한국어 판매 쪽 ai/book/index.html 한 파일(12-20 결정 — 영어 · 몽골어 쪽과 같은 폴더의 다른 파일은 그대로 막는다). 이 PC 경로 · 그림 제작 표시 · 거둔 말은 그대로 본다.
 */
const 도구안내 = /^((en\/)?(builds|ai\/manual)\/|ai\/book\/index\.html$)/;
/** 공개 묶음에 넣지 않는 제작 자료(10-02 첫 공개에 섞여 나간 꼴, 레이싱 qa/ 함정). */
const 제작자료 = [
  [/(^|\/)[^/]*-original\.[^/]+$/i, '원본 그림(-original)'],
  [/\.source\.json$/i, '제작 기록(.source.json)'],
  [/(^|\/)source\//i, 'source/ 폴더(지시문·원본)'],
  [/(^|\/)qa\//i, 'qa/ 폴더(확인 스크립트·화면)'],
  [/(^|\/)(node_modules|\.tmp)\//, '개발 폴더'],
  [/\.(psd|blend1?|kra|xcf|aep|prproj)$/i, '편집 원본 파일'],
];
/**
 * 배포 점검(.github/site-check/check.mjs 「2. 도구 이름」) 규칙을 못 읽을 때 쓰는 사본(10-23 판: 10-20 판의 한글 이름·영상·소리 도구·
 * 작업 PC 경로에 검수 AI 이름 fable·argon·페이블·아르곤·아스트라를 더했다).
 * WORLD 공개 빌드 tools/build-world-app-public.mjs `publicToolName`도 같은 목록이다(tests/공개.test.js가 둘을 견준다).
 * skipPage의 ai/manual은 12-01 판(AI 도구를 고르는 책 웹북 — 도구안내와 같이 본다), ai/book/index.html은 12-20 판(그 책의 한국어 판매 쪽).
 */
const 점검규칙사본 = {
  낱말: 'c3Vub3xoaWdnc2ZpZWxkfG5hbm8gYmFuYW5hfG1pZGpvdXJuZXl8Z3B0Wy0gXWltYWdlfGVkZ2VbLV8gXXR0c3xlbGV2ZW5sYWJzfHR5cGVjYXN0fGdlbWluaS1bMC05XVtcdy4tXSp0dHN8a28tS1ItW0EtWmEtel0rTmV1cmFsfG1hZGUgd2l0aCAoc3Vub3x1ZGlvKXxncHRbLSBdP+ydtOuvuOyngHzsp4DtlLzti7B8Y29kZXh8c2VlZGFuY2V8XGJrbGluZ3xkZW11Y3N87YOA7J6F7LqQ7Iqk7Yq4fO2eieyKpO2VhOuTnHzrgpjrhbggP+uwlOuCmOuCmHxzeW5rLXZlbmRvcnwoPzwhW1x3Li1dKVwudG1wW1xcL118KD88IVvqsIAt7Z6jXSkoPzrtgbTroZzrk5x87KCc66+464KY7J20fOyImOuFuHztjpjsnbTruJR87JWE66W06rOkfOyVhOyKpO2KuOudvCl8XGIoPzpmYWJsZXxhcmdvbilcYg==',
  태그: 'c3Vub3xcYnVkaW9cYnxnZW1pbml8ZWxldmVubGFic3x0eXBlY2FzdHxvcGVuYWl8ZWRnZVstXyBdP3R0cw==',
  skipDir: /(^|\/)(vendor|node_modules)\//,
  skipPage: /^((en\/)?(privacy|terms|data-deletion|brief|ai\/manual)\/|ai\/book\/index\.html$)/,
  skipFile: /(^|\/)knowledge-engine\.js$/,
  글: /\.(html|js|mjs|css|json|txt|xml|md|svg|webmanifest)$/i,
};
const 위치환경 = /^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|PREFIX)$/;
const 좋은결과 = new Set(['미리 보기', '올릴 것 없음', '올림', '확인함', '채움', '고를 것']);

class 멈춤 extends Error {
  constructor(이유, 덧 = {}) { super(이유); this.이유 = 이유; this.덧 = 덧; }
}
class 사용법오류 extends Error {}

// ── 작은 도움 ─────────────────────────────────────────────────────────────────

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const 블롭id = (b) => crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${b.length}\0`), b])).digest('hex');
const 이진인가 = (b) => b.subarray(0, 8000).includes(0);
const 짧게 = (s) => (s ? s.slice(0, 7) : '');
const 잠깐 = (ms) => new Promise((r) => setTimeout(r, ms));
const 바이트글 = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : n >= 1024 ? `${(n / 1024).toFixed(1)}KB` : `${n}B`);

function 기본환경() {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!위치환경.test(k)) env[k] = v;
  env.GIT_TERMINAL_PROMPT = '0';
  env.GIT_NO_LAZY_FETCH = '1';
  return env;
}

/** git(args) → stdout 버퍼. git.글(args) → 다듬은 글. git.돌리기(args, {허용: null})는 실패해도 결과를 준다. */
function git도구(폴더) {
  const 바탕env = 기본환경();
  function 돌리기(args, { env, input, 허용 = [0] } = {}) {
    const r = spawnSync('git', ['-C', 폴더, '-c', 'core.quotepath=false', ...args], {
      env: { ...바탕env, ...env }, input, maxBuffer: 1024 * 1024 * 1024, windowsHide: true,
    });
    if (r.error) throw r.error;
    if (허용 && !허용.includes(r.status)) {
      const e = new Error(`git ${args.slice(0, 4).join(' ')} 실패(${r.status}): ${String(r.stderr || '').trim().slice(0, 600)}`);
      e.status = r.status;
      throw e;
    }
    return r;
  }
  const git = (args, o) => 돌리기(args, o).stdout;
  git.글 = (args, o) => git(args, o).toString('utf8').trim();
  git.돌리기 = 돌리기;
  git.폴더 = 폴더;
  return git;
}

/** 공개 경로를 다듬는다: 역슬래시 → /, 앞 ./ 제거. 비었거나 ..·.git·절대 경로면 사용법오류. */
function 공개경로(값, { 폴더 = false } = {}) {
  let p = String(값).replace(/\\/g, '/').replace(/^(\.\/)+/, '');
  const 끝슬래시 = p.endsWith('/');
  p = p.replace(/\/+$/, '');
  if (!p || p.startsWith('/') || /^[A-Za-z]:/.test(p)) throw new 사용법오류(`공개 경로는 저장소 뿌리에서 본 상대 경로다: ${값}`);
  const 칸 = p.split('/');
  if (칸.some((x) => !x || x === '.' || x === '..')) throw new 사용법오류(`공개 경로에 빈 칸·..가 있다: ${값}`);
  if (칸.some((x) => x.toLowerCase() === '.git')) throw new 사용법오류(`.git 아래는 올리지 않는다: ${값}`);
  return 폴더 || 끝슬래시 ? `${p}/` : p;
}

// ── 사본 ────────────────────────────────────────────────────────────────────

/** 도구 전용 bare 부분 클론을 연다(없으면 받는다). 돌려준 것: {git, 폴더, 원격, 치우기()} */
function 사본열기(옵션) {
  const 원격 = 옵션.원격주소 || 기본원격;
  let 폴더 = 옵션.사본 ? path.resolve(옵션.사본) : 기본사본;
  let 임시 = false;
  if (옵션.새사본) { 폴더 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-publish-')); 임시 = true; }
  if (fs.existsSync(path.join(폴더, '.git'))) throw new 멈춤(`사본이 bare 저장소가 아니다(작업본을 쓰지 않는다): ${폴더}`);
  if (!fs.existsSync(path.join(폴더, 'HEAD'))) {
    if (fs.existsSync(폴더) && fs.readdirSync(폴더).length) throw new 멈춤(`사본 폴더가 비어 있지 않은데 git 저장소가 아니다: ${폴더}`);
    fs.mkdirSync(path.dirname(폴더), { recursive: true });
    const r = spawnSync('git', ['clone', '-q', '--bare', '--filter=blob:none', '--no-tags', 원격, 폴더], { env: 기본환경(), windowsHide: true });
    if (r.status !== 0) throw new 멈춤(`공개 저장소를 받지 못했다(${원격}) — ${String(r.stderr).trim().slice(0, 400)}`);
  }
  const git = git도구(폴더);
  if (git.글(['rev-parse', '--is-bare-repository']) !== 'true') throw new 멈춤(`사본이 bare 저장소가 아니다(작업본을 쓰지 않는다): ${폴더}`);
  const 지금원격 = git.돌리기(['config', '--get', 'remote.origin.url'], { 허용: null }).stdout.toString('utf8').trim();
  if (지금원격 !== 원격) throw new 멈춤(`사본의 origin이 ${지금원격 || '(없음)'}이다 — ${원격}이어야 한다: ${폴더}`);
  if (git.글(['rev-parse', '--show-object-format']) !== 'sha1') throw new 멈춤('sha1 저장소만 다룬다');
  return { git, 폴더, 원격, 치우기() { if (임시) fs.rmSync(폴더, { recursive: true, force: true, maxRetries: 5 }); } };
}

/** origin/main을 새로 받는다. 남이 같은 사본에서 받는 중이면 잠깐 기다려 다시 한다. */
async function 받아오기(git) {
  for (let 차례 = 1; ; 차례++) {
    const r = git.돌리기(['fetch', '-q', '--no-tags', '--filter=blob:none', 'origin', `+refs/heads/main:${추적}`], { 허용: null });
    if (r.status === 0) {
      const 머리 = git.글(['rev-parse', '--verify', `${추적}^{commit}`]);
      // bare 사본의 main도 받은 판으로 옮겨 --기준 main·--위에 main이 클론 때 판으로 풀리지 않게 한다
      git.돌리기(['update-ref', 'refs/heads/main', 머리], { 허용: null });
      return 머리;
    }
    const 글 = String(r.stderr).trim();
    if (차례 < 4 && /lock|cannot lock|unable to update/i.test(글)) { await 잠깐(1500 * 차례); continue; }
    throw new 멈춤(`fetch 실패 — ${글.slice(0, 400)}`);
  }
}

function 트리읽기(git, rev) {
  const 결과 = new Map();
  for (const 줄 of git(['ls-tree', '-r', '-z', '--full-tree', rev]).toString('utf8').split('\0')) {
    if (!줄) continue;
    const 탭 = 줄.indexOf('\t');
    const [모드, 종류, oid] = 줄.slice(0, 탭).split(' ');
    if (종류 === 'blob') 결과.set(줄.slice(탭 + 1), { 모드, oid });
  }
  return 결과;
}

/** 사본에 없는 blob만 한 번에 받는다(부분 클론에서 하나씩 받으러 가는 함정을 피한다). */
function 블롭받기(git, oids) {
  const 고유 = [...new Set(oids.filter(Boolean))];
  if (!고유.length) return;
  const 없음 = git(['cat-file', '--batch-check'], { input: `${고유.join('\n')}\n` }).toString('utf8')
    .split('\n').filter((l) => / missing$/.test(l)).map((l) => l.split(' ')[0]);
  for (let i = 0; i < 없음.length; i += 400) {
    const 묶음 = 없음.slice(i, i + 400);
    const r = git.돌리기(['-c', 'fetch.negotiationAlgorithm=noop', 'fetch', '-q', '--no-tags', '--filter=blob:none', '--stdin', 'origin'], { input: `${묶음.join('\n')}\n`, 허용: null });
    if (r.status !== 0) throw new 멈춤(`blob ${묶음.length}개를 받지 못했다 — ${String(r.stderr).trim().slice(0, 300)}`);
  }
}

function 블롭읽기(git, 저장, oids) {
  const 고유 = [...new Set(oids.filter((s) => s && !저장.has(s)))];
  if (!고유.length) return 저장;
  블롭받기(git, 고유);
  const 출력 = git(['cat-file', '--batch'], { input: `${고유.join('\n')}\n` });
  let p = 0;
  for (const oid of 고유) {
    const 끝 = 출력.indexOf(0x0a, p);
    const m = /^([0-9a-f]+) (\w+) (\d+)$/.exec(출력.subarray(p, 끝).toString('utf8'));
    if (!m || m[1] !== oid) throw new Error(`blob을 못 읽었다: ${oid}`);
    const 크기 = Number(m[3]);
    저장.set(oid, 출력.subarray(끝 + 1, 끝 + 1 + 크기));
    p = 끝 + 1 + 크기 + 1;
  }
  return 저장;
}

function 블롭(git, 저장, oid) {
  if (!oid) return Buffer.alloc(0);
  if (!저장.has(oid)) 블롭읽기(git, 저장, [oid]);
  return 저장.get(oid);
}

function 블롭쓰기(git, 저장, 버퍼) {
  const oid = git.글(['hash-object', '-w', '--no-filters', '--stdin'], { input: 버퍼 });
  if (oid !== 블롭id(버퍼)) throw new Error(`hash-object가 다른 id를 냈다: ${oid}`);
  저장.set(oid, 버퍼);
  return oid;
}

/** diff-tree -z 날 출력 → [{옛모드, 새모드, 옛, 새, 상태, 경로}] */
function 날차이읽기(버퍼) {
  const 칸 = 버퍼.toString('utf8').split('\0');
  const 결과 = [];
  for (let i = 0; i + 1 < 칸.length; i += 2) {
    if (!칸[i]) break;
    const m = /^:(\d{6}) (\d{6}) ([0-9a-f]+) ([0-9a-f]+) ([A-Z])\d*$/.exec(칸[i]);
    if (!m) throw new Error(`git 차이 출력을 못 읽었다: ${칸[i]}`);
    결과.push({ 옛모드: m[1], 새모드: m[2], 옛: /^0+$/.test(m[3]) ? null : m[3], 새: /^0+$/.test(m[4]) ? null : m[4], 상태: m[5], 경로: 칸[i + 1] });
  }
  return 결과;
}

function 커밋바뀜(git, 커밋, 부터) {
  return 날차이읽기(git(['diff-tree', '-r', '--no-renames', '--no-abbrev', '-z', 부터 || `${커밋}^`, 커밋]));
}

function 조상인가(git, 앞, 뒤) {
  return git.돌리기(['merge-base', '--is-ancestor', 앞, 뒤], { 허용: [0, 1, 128] }).status === 0;
}

function 커밋요약(git, rev) {
  const [h, t, s] = git(['log', '-1', '--format=%H%x00%ct%x00%s', rev]).toString('utf8').trim().split('\0');
  return { 커밋: h, 시각: Number(t) * 1000, 제목: s };
}

// ── 입력 ────────────────────────────────────────────────────────────────────

function 폴더걷기(뿌리, 앞 = '') {
  const 파일 = [], 연결 = [];
  for (const e of fs.readdirSync(path.join(뿌리, 앞), { withFileTypes: true })) {
    const 상대 = 앞 ? `${앞}/${e.name}` : e.name;
    if (e.name === '.git') continue;
    if (e.isSymbolicLink()) { 연결.push(상대); continue; }
    if (e.isDirectory()) { const r = 폴더걷기(뿌리, 상대); 파일.push(...r.파일); 연결.push(...r.연결); }
    else if (e.isFile()) 파일.push(상대);
  }
  return { 파일, 연결 };
}

/**
 * 이 도구가 속한 저장소의 공용 작업본 — git 공용 폴더(…/.git)의 부모. 저장소 밖이면 null, 저장소인데 못 읽으면 멈춘다.
 * 모듈을 새로 부르지 않으려고 여기서 git에 묻는다(관문모듈 목록 · 판정기 허용 줄의 설명이 늘지 않게). 뿌리에서 물어 GIT_CEILING_DIRECTORIES에 걸리지 않는다.
 */
function 공용자리(도구자리 = path.resolve(__dirname, '..')) {
  if (!fs.existsSync(path.join(도구자리, '.git'))) return null;
  const r = spawnSync('git', ['rev-parse', '--git-common-dir'], { cwd: 도구자리, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new 사용법오류(`이 도구의 공용 작업본을 못 찾았다 — 상대 경로가 옛 빌드인지 모르니 절대 경로로 다시 부른다: ${String(r.stderr || r.error?.message || '').trim()}`);
  return path.dirname(path.resolve(도구자리, r.stdout.trim()));
}

/**
 * 공용 작업본에서 상대 경로로 git에 없는 파일을 올리려 하면 멈춘다(2026-11-09).
 * D: 세션 사본은 판정기 허용 줄이 덮는 공용 작업본으로 cd해서 공개한다(AGENTS). 그때 문서의 `--원본 docs/…/dist`를 그대로 쓰면 사본의 새 빌드가 아니라
 * 공용 작업본에 남은 옛 빌드를 올린다 — 실측: 11-01에 멈춘 prompts(13항목)가 공개본(17항목)을 덮는 계획이 검사를 모두 통과했다.
 * 지나감: 추적 파일(공용 작업본은 origin을 따라간다) · 공용 작업본 밖 · 절대 경로(부른 쪽이 자리를 이름 댔다) · 세션 사본에서 부른 것.
 */
function 공용옛빌드막기(상대파일, 자리 = {}) {
  if (!상대파일.length) return;
  const cwd = 자리.cwd ?? process.cwd(), 공용 = 자리.공용 ?? 공용자리(자리.도구자리);
  const 글접기 = (s) => (process.platform === 'win32' ? s.toLowerCase() : s);   // 윈도우 파일 자리는 대소문자를 가리지 않는다
  const 접기 = (p) => 글접기(path.resolve(p));
  if (!공용 || 접기(cwd) !== 접기(공용)) return;
  const 뿌리 = path.resolve(공용);
  const 안쪽 = 상대파일.map((f) => path.relative(뿌리, path.resolve(cwd, f)).split(path.sep).join('/'))
    .filter((r) => r && r !== '..' && !r.startsWith('../') && !path.isAbsolute(r));
  if (!안쪽.length) return;
  const r = spawnSync('git', ['ls-files', '-z'], { cwd: 뿌리, encoding: 'utf8', maxBuffer: 2 ** 28, windowsHide: true });
  if (r.status !== 0) throw new 사용법오류(`공용 작업본의 추적 파일을 못 읽었다 — 절대 경로로 다시 부른다: ${String(r.stderr || r.error?.message || '').trim()}`);
  const 추적 = new Set(r.stdout.split('\0').map(글접기));
  const 없음 = 안쪽.filter((f) => !추적.has(글접기(f)));
  if (없음.length) throw new 사용법오류(`공용 작업본에서 상대 경로로 git에 없는 파일 ${없음.length}개를 올리려 한다(예: ${없음[0]}) — 여기 남은 빌드는 옛 판일 수 있다. 빌드한 자리의 절대 경로로 다시 부른다(세션 사본이면 --원본 <사본 절대 경로>/…, 공용 작업본에서 방금 빌드했어도 절대 경로)`);
}

/** 항목 → {올릴: Map(공개경로 → 로컬 파일), 폴더: [{공개, 로컬}], 지울: [공개경로…], 연결: [건너뛴 연결 폴더]} */
function 항목모으기(옵션, 자리 = {}) {
  const 올릴 = new Map(), 폴더 = [], 연결 = [], 상대파일 = [];
  const 앞 = 옵션.공개폴더 ? 공개경로(옵션.공개폴더).replace(/\/$/, '') : '';
  const 붙이기 = (p) => (앞 ? `${앞}/${p}` : p);
  const 더하기 = (공개, 로컬) => {
    const 있던 = 올릴.get(공개);
    if (있던 && path.resolve(있던) !== path.resolve(로컬)) throw new 사용법오류(`같은 공개 경로에 다른 파일을 두 번 줬다: ${공개}`);
    올릴.set(공개, path.resolve(로컬));
  };
  for (const 항 of 옵션.항목 || []) {
    let 공개, 로컬;
    const k = 항.indexOf('=');
    if (k > 0) { 공개 = 항.slice(0, k); 로컬 = 항.slice(k + 1); }
    else {
      if (!옵션.원본) throw new 사용법오류(`--원본 없이 준 항목은 <공개경로>=<로컬 파일> 꼴이어야 한다: ${항}`);
      const 상대 = 항.replace(/\\/g, '/').replace(/^(\.\/)+|^\.$/, '');
      로컬 = path.join(옵션.원본, 상대);
      공개 = 상대 ? 붙이기(상대) : 앞; // 「.」은 --원본 전체(공개 뿌리 또는 --공개폴더)
    }
    if (!fs.existsSync(로컬)) throw new 사용법오류(`없는 파일·폴더: ${로컬}`);
    const 상태 = fs.statSync(로컬), 상대로 = !path.isAbsolute(로컬);
    if (상태.isDirectory()) {
      const p = 공개 ? 공개경로(공개, { 폴더: true }) : '';
      const r = 폴더걷기(로컬);
      for (const f of r.파일) { 더하기(공개경로(`${p}${f}`), path.join(로컬, f)); if (상대로) 상대파일.push(path.join(로컬, f)); }
      연결.push(...r.연결.map((x) => `${p}${x}`));
      폴더.push({ 공개: p, 로컬: path.resolve(로컬) });
    } else { 더하기(공개경로(공개), 로컬); if (상대로) 상대파일.push(로컬); }
  }
  공용옛빌드막기(상대파일, 자리);
  const 지울 = (옵션.지움 || []).map((x) => 공개경로(x));
  for (const p of 지울) if (올릴.has(p)) throw new 사용법오류(`올리면서 지울 수는 없다: ${p}`);
  return { 올릴, 폴더, 지울, 연결 };
}

/**
 * 기준 판: --기준 <커밋>이면 그 커밋의 트리, --기준폴더면 --원본과 같은 모양의 폴더(공개경로 → 같은 상대 경로). 없으면 null.
 * 판(p) → oid|null. 폴더 판의 내용은 저장(blob 모음)에 넣는다.
 */
function 기준읽기(git, 옵션, 저장) {
  if (옵션.기준 && 옵션.기준폴더) throw new 사용법오류('--기준과 --기준폴더는 하나만 준다');
  if (옵션.기준) {
    const r = git.돌리기(['rev-parse', '--verify', '-q', `${옵션.기준}^{commit}`], { 허용: null });
    if (r.status !== 0) throw new 멈춤(`--기준 커밋을 사본에서 못 찾았다: ${옵션.기준} (origin/main 이력에 있는 공개 커밋이어야 한다)`);
    const 커밋 = r.stdout.toString('utf8').trim();
    const 트리 = 트리읽기(git, 커밋);
    return { 종류: '커밋', 커밋, 판: (p) => (트리.get(p) || {}).oid || null };
  }
  if (!옵션.기준폴더) return null;
  const 뿌리 = path.resolve(옵션.기준폴더);
  if (!fs.existsSync(뿌리) || !fs.statSync(뿌리).isDirectory()) throw new 사용법오류(`--기준폴더가 폴더가 아니다: ${옵션.기준폴더}`);
  const 앞 = 옵션.공개폴더 ? 공개경로(옵션.공개폴더).replace(/\/$/, '') : '';
  const 상대로 = (p) => (앞 ? (p.startsWith(`${앞}/`) ? p.slice(앞.length + 1) : null) : p);
  const 판 = (p) => {
    const r = 상대로(p);
    if (r === null) return null;
    const f = path.join(뿌리, ...r.split('/'));
    if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return null;
    const b = fs.readFileSync(f);
    const oid = 블롭id(b);
    저장.set(oid, b);
    return oid;
  };
  const 아래 = (공개앞) => {
    const 끝없앰 = 공개앞.replace(/\/$/, '');
    const r = !앞 ? 끝없앰 : 끝없앰 === 앞 ? '' : 상대로(끝없앰);
    if (r === null) return [];
    const 폴더 = path.join(뿌리, ...r.split('/').filter(Boolean));
    if (!fs.existsSync(폴더)) return [];
    return 폴더걷기(폴더).파일.map((f) => `${공개앞}${f}`);
  };
  return { 종류: '폴더', 폴더: 뿌리, 판, 아래 };
}

// ── 줄끝·3방향 ──────────────────────────────────────────────────────────────

function 줄끝종류(b) {
  const 글 = b.toString('latin1');
  const 전체 = (글.match(/\n/g) || []).length;
  if (!전체) return '없음';
  const crlf = (글.match(/\r\n/g) || []).length;
  return crlf === 전체 ? 'crlf' : crlf === 0 ? 'lf' : '섞임';
}
const LF로 = (b) => Buffer.from(b.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
const CRLF로 = (b) => Buffer.from(b.toString('latin1').replace(/\r?\n/g, '\r\n'), 'latin1');

function 줄끝만다름(a, b) {
  if (이진인가(a) || 이진인가(b)) return false;
  return !a.equals(b) && LF로(a).equals(LF로(b));
}

/** 공개본(우리) · 기준 · 내 판 3방향. 줄끝이 서로 다르면 LF로 맞춰 합치고 공개본 줄끝으로 돌린다. */
function 세판합치기(git, 저장, 공oid, 기oid, 나oid) {
  const P = 블롭(git, 저장, 공oid), B = 블롭(git, 저장, 기oid), M = 블롭(git, 저장, 나oid);
  if (이진인가(P) || 이진인가(B) || 이진인가(M)) return { 문제: '그림·바이너리 파일을 기준 뒤 공개본에서도 바꿨다 — 손으로 고른다' };
  const 종류 = [P, B, M].map(줄끝종류);
  // 줄끝이 섞인 판(공개본에 38개)이 끼면 셋 다 LF로 맞춰 합치고 LF로 둔다(돌릴 한 가지 줄끝이 없다)
  const 섞임 = 종류.includes('섞임');
  const 맞춤 = 섞임 || new Set(종류.filter((x) => x !== '없음')).size > 1;
  const [p, b, m] = 맞춤 ? [P, B, M].map((x) => 블롭쓰기(git, 저장, LF로(x))) : [공oid, 기oid, 나oid];
  const r = git.돌리기(['merge-file', '-p', '--object-id', '-L', '공개본', '-L', '기준', '-L', '내 판', p, b, m], { 허용: null });
  if (r.status !== 0) {
    if (r.status > 0 && r.status < 128) return { 문제: `기준 뒤 공개본에서 바뀐 곳과 내가 바꾼 곳이 ${r.status}곳 겹친다 — 손으로 합친다` };
    return { 문제: `git merge-file 실패: ${String(r.stderr).trim()}` };
  }
  let 결과 = r.stdout;
  if (맞춤 && 종류[0] === 'crlf') 결과 = CRLF로(결과);
  return { 버퍼: 결과, 줄끝맞춤: 맞춤, 섞임 };
}

// ── ?v= 토큰 ─────────────────────────────────────────────────────────────────

/** 참조 글 + ?v=토큰. 참조 앞은 글 시작·공백·따옴표·(·=·, 가운데 하나여야 한다(속성 이름까지 참조로 읽지 않게 =·{}는 참조에 넣지 않는다). */
const 토큰찾기 = /(?<=^|[\s"'`(=,])([^\s"'`()<>?#={}[\]\\,;|]+)\?v=([A-Za-z0-9._-]+)/g;

function 토큰값(내용, 옛, 정한값) {
  if (정한값) return 정한값;
  const h = sha256(내용);
  if (/^[0-9a-f]+$/.test(옛) && 옛.length >= 8 && 옛.length <= 64) return h.slice(0, 옛.length);
  return h.slice(0, 12);
}

/** 이 사이트의 호스트: synk.im·www.synk.im·--주소 */
function 사이트호스트들(옵션) {
  const 호스트들 = new Set(['synk.im', 'www.synk.im']);
  try { 호스트들.add(new URL(옵션.주소 || 기본주소).host.toLowerCase()); } catch (_) { /* 그대로 */ }
  return 호스트들;
}

/** 다른 사이트 주소·data: 같은 참조인가 — 그 ?v=는 그 사이트의 값(유튜브 watch?v=<영상 id>)이지 캐시 토큰이 아니다 */
function 바깥참조(주소, 호스트들) {
  const m = /^(?:https?:)?\/\/([^/]+)/i.exec(주소);
  if (m) return !호스트들.has(m[1].toLowerCase());
  return /^[a-z][a-z0-9+.-]*:/i.test(주소);
}

/**
 * 참조 글(url) → 공개 경로. 다른 사이트·data: 주소는 null. 상대 → 뿌리 → 꼬리 맞춤 차례로 찾는다. 꼬리 맞춤은 데이터 모듈처럼
 * 다른 기준 폴더로 적힌 참조(`"onb/mongle-기본.webp?v="`, `"marin-기본.webp?v="`)를 위한 것이다 — 같은 꼬리 경로가 하나뿐이면
 * {경로, 꼬리: true}, 여럿이면 {모호: [후보…]}(어느 것인지 몰라 고치지 않고 알린다).
 */
function 참조풀기(파일, 주소, 있나, 꼬리들, 호스트들) {
  let u = 주소;
  const m = /^(?:https?:)?\/\/([^/]+)(\/.*)?$/i.exec(u);
  if (m) { if (!호스트들.has(m[1].toLowerCase())) return null; u = m[2] || '/'; }
  else if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return null;
  try { u = decodeURI(u); } catch (_) { /* 그대로 */ }
  const 뿌리부터 = u.startsWith('/');
  let p = 뿌리부터 ? path.posix.normalize(u.slice(1) || '.') : path.posix.normalize(path.posix.join(path.posix.dirname(파일), u));
  p = p.replace(/\/+$/, '');
  if (p === '.') p = '';
  if (p.startsWith('../') || p === '..') return null;
  if (u.endsWith('/') || !p) p = p ? `${p}/index.html` : 'index.html';
  if (있나(p)) return { 경로: p };
  if (!뿌리부터 && !u.startsWith('.') && !u.endsWith('/')) {
    const 맞음 = 꼬리들(path.posix.normalize(u));
    if (맞음.length === 1) return { 경로: 맞음[0], 꼬리: true };
    if (맞음.length > 1) return { 모호: 맞음 };
  }
  return null;
}

function 토큰모음(글) {
  const 결과 = new Map();
  for (const m of 글.matchAll(토큰찾기)) {
    if (!결과.has(m[1])) 결과.set(m[1], new Set());
    결과.get(m[1]).add(m[2]);
  }
  return 결과;
}

/**
 * 토큰 맞춤: 올릴 파일(또는 기준 판)의 ?v= 값을 같은 파일 공개본의 같은 참조 값으로 되돌린다. 깨끗한 빌드의 토큰은 공개본과 달라
 * 안 바꾼 파일까지 바뀐 것처럼 보이고 3방향이 겹친다(현장 노트 「?v=를 다시 계산하면」). 바뀐 파일의 토큰은 다음 단계가 새로 붙인다.
 * 공개본에 같은 참조가 없거나 값이 여럿이면 그대로 둔다. 다른 사이트 주소는 보지 않는다 — 유튜브 링크는 참조 글이 모두
 * https://www.youtube.com/watch 하나라 새 영상 id를 공개본에 있던 id로 되돌렸다(10-30 prompts).
 */
function 토큰맞춤(버퍼, 공개버퍼, 호스트들) {
  const 공토큰 = 토큰모음(공개버퍼.toString('latin1'));
  let 맞춤 = 0;
  const 새 = 버퍼.toString('latin1').replace(토큰찾기, (전체, 주소, 토큰) => {
    if (바깥참조(주소, 호스트들)) return 전체;
    const s = 공토큰.get(주소);
    if (!s || s.size !== 1) return 전체;
    const t0 = s.values().next().value;
    if (t0 === 토큰) return 전체;
    맞춤++;
    return `${주소}?v=${t0}`;
  });
  return 맞춤 ? { 버퍼: Buffer.from(importmap해시맞춤(버퍼.toString('latin1'), 새), 'latin1'), 맞춤 } : { 버퍼, 맞춤 };
}

/**
 * 바뀐 파일을 ?v=로 부르는 파일의 토큰을 고친다. 원래(p)는 토큰을 고치기 전 판(내 판 또는 공개본), 공개(p)는 공개본 판(없으면 null).
 * HTML이 아닌 파일은 어느 파일도 부르지 않으면(부르는가(p)가 거짓, 예: 지금 쓰지 않는 루트 app.js) 고치지 않고 알린다.
 * 반환: Map(경로 → {버퍼, 바꿈: [{참조, 대상, 전, 후, 꼬리}]}), .지운참조 · .안부름 · .모호
 */
function importmap해시맞춤(이전, 이후) {
  return require('./lib/importmap-csp.cjs').맞춤(이전, 이후, 멈춤);
}

function 토큰고치기({ 훑을, 원래, 공개, 처음바뀜, 지움, 있나, 꼬리들, 호스트들, 정한값, 부르는가 = () => true, 받아두기 = () => {}, 건드리지않음 = () => false }) {
  let 바뀐 = new Map(처음바뀜); // 경로 → 새 버퍼(내용이 바뀐 대상)
  const 공개토큰 = new Map();
  const 공개토큰들 = (p) => {
    if (!공개토큰.has(p)) { const b = 공개(p); 공개토큰.set(p, b ? 토큰모음(b.toString('latin1')) : null); }
    return 공개토큰.get(p);
  };
  let 결과 = new Map();
  for (let 돌기 = 1; ; 돌기++) {
    const 이번 = new Map();
    const 지운참조 = [], 안부름 = [], 모호 = [], 묶음안 = [];
    for (const F of 훑을) {
      const 처음 = 원래(F);
      if (!처음 || 이진인가(처음)) continue;
      const 글 = 처음.toString('latin1');
      if (!글.includes('?v=')) continue;
      const 옛토큰 = 공개토큰들(F);
      const 고침 = [];
      let 안부르는파일 = null;
      for (const m of 글.matchAll(토큰찾기)) {
        const 주소 = Buffer.from(m[1], 'latin1').toString('utf8');
        let 풀림 = 참조풀기(F, 주소, 있나, 꼬리들, 호스트들);
        if (!풀림) continue;
        if (풀림.모호) {
          const 바뀐후보 = 풀림.모호.filter((p) => 바뀐.has(p) || 지움.has(p));
          if (!바뀐후보.length) continue;
          // 같은 이름이 여럿이면 공개본 토큰(해시)이 내용과 맞는 후보가 그 참조의 대상이다(tutor-profiles.mjs의 marin-기본.webp: 8개 중 하나)
          let 고른 = null;
          if (/^[0-9a-f]+$/.test(m[2]) && m[2].length >= 8 && m[2].length <= 64) {
            받아두기(풀림.모호);
            const 맞는 = 풀림.모호.filter((p) => { const b = 공개(p); return b && sha256(b).startsWith(m[2]); });
            if (맞는.length === 1) [고른] = 맞는;
          }
          if (!고른) { 모호.push({ 파일: F, 참조: 주소, 후보: 풀림.모호.length, 바뀐후보 }); continue; }
          풀림 = { 경로: 고른, 꼬리: true };
        }
        if (풀림.경로 === F) continue;
        if (지움.has(풀림.경로)) { 지운참조.push({ 파일: F, 참조: 주소, 대상: 풀림.경로 }); continue; }
        const 대상 = 바뀐.get(풀림.경로);
        if (!대상) continue;
        const 전 = m[2];
        // 공개본 판의 같은 참조 토큰이 아니면(올린 사람이 이미 바꿨거나 새 참조) 그대로 둔다
        if (!옛토큰 || !옛토큰.has(m[1]) || !옛토큰.get(m[1]).has(전)) continue;
        // 어느 파일도 부르지 않는 css·js·데이터 파일(지금 안 쓰는 옛 파일)은 고치지 않고 알린다. HTML은 주소로 바로 열리니 늘 고친다.
        if (!/\.html?$/i.test(F)) {
          if (안부르는파일 === null) 안부르는파일 = !부르는가(F);
          if (안부르는파일) { 안부름.push({ 파일: F, 참조: 주소, 대상: 풀림.경로 }); continue; }
        }
        const 후 = 토큰값(대상, 전, 정한값);
        if (후 === 전) continue;
        const 시작 = m.index + m[0].length - 전.length;
        고침.push({ 시작, 끝: m.index + m[0].length, 후, 기록: { 참조: 주소, 대상: 풀림.경로, 전, 후, ...(풀림.꼬리 ? { 꼬리: true } : {}) } });
      }
      if (!고침.length) continue;
      // 명세째 올리는 묶음의 파일은 그 명세와 함께 올릴 때만 바뀐다. 남의 공개 때문에 꼬리표를 갈면 명세와 어긋나 다음 자료 회차가 선다(4차 교차 검수 GA1). 갈지 않고 알린다.
      if (건드리지않음(F)) { 묶음안.push({ 파일: F, 대상: [...new Set(고침.map((g) => g.기록.대상))] }); continue; }
      let 새글 = '', p = 0;
      for (const g of 고침) { 새글 += 글.slice(p, g.시작) + g.후; p = g.끝; }
      새글 += 글.slice(p);
      if (/\.html?$/i.test(F)) 새글 = importmap해시맞춤(글, 새글);
      이번.set(F, { 버퍼: Buffer.from(새글, 'latin1'), 바꿈: 고침.map((g) => g.기록), 지운참조: [] });
    }
    // 대상 = 처음 바뀐 파일 + 이번에 토큰이 바뀐 파일. 이전 판과 같아지면 끝.
    const 다음 = new Map(처음바뀜);
    for (const [F, v] of 이번) 다음.set(F, v.버퍼);
    const 같음 = 다음.size === 바뀐.size && [...다음].every(([k, v]) => 바뀐.has(k) && 바뀐.get(k).equals(v));
    결과 = 이번;
    Object.assign(결과, { 지운참조, 안부름, 모호, 묶음안 });
    if (같음) return 결과;
    if (돌기 >= 12) throw new 멈춤('?v= 참조가 서로를 부르며 끝나지 않는다 — --토큰안함으로 끄고 손으로 고친다');
    바뀐 = 다음;
  }
}

/** HTML이 토큰 없이 부르는 바뀐 css·js(브라우저·CDN이 옛 판을 쓸 수 있다) */
function 토큰없는참조(html들, 내용, 바뀐대상, 있나, 꼬리들, 호스트들) {
  const 결과 = [];
  const 찾기 = /(?:href|src)=["']([^"'?#]+)["']/g;
  for (const F of html들) {
    const b = 내용(F);
    if (!b) continue;
    for (const m of b.toString('latin1').matchAll(찾기)) {
      const 주소 = Buffer.from(m[1], 'latin1').toString('utf8');
      if (!/\.(css|m?js)$/i.test(주소)) continue;
      const 풀림 = 참조풀기(F, 주소, 있나, () => [], 호스트들);
      if (풀림 && 바뀐대상.has(풀림.경로)) 결과.push({ 파일: F, 참조: 주소, 대상: 풀림.경로 });
    }
  }
  return 결과;
}

// ── 검사 ────────────────────────────────────────────────────────────────────

/** 배포 점검의 도구 이름 규칙을 check.mjs 글에서 읽는다. 못 읽으면 사본 규칙과 알림. */
function 점검규칙읽기(글) {
  const 규칙 = { ...점검규칙사본, 출처: '도구 사본' };
  if (!글) return 규칙;
  // 이름으로 찾는다(목록이 늘어도 어긋나지 않게): const words = listOf('…') · const tagWords = listOf('…')
  const 목록글 = (이름) => { const m = new RegExp(`const ${이름} = listOf\\('([A-Za-z0-9+/=]+)'\\)`).exec(글); return m ? m[1] : null; };
  const 정규 = (이름) => {
    const m = new RegExp(`const ${이름} = /(.+)/([a-z]*);`).exec(글);
    try { return m ? new RegExp(m[1], m[2]) : null; } catch (_) { return null; }
  };
  const 글확장 = /if \(\/(\\\.\([a-z|]+\)\$)\/i\.test\(f\)\)/.exec(글);
  const 읽음 = { 낱말: 목록글('words'), 태그: 목록글('tagWords'), skipDir: 정규('skipDir'), skipPage: 정규('skipPage'), skipFile: 정규('skipFile') };
  if (Object.values(읽음).every(Boolean) && 글확장) return { ...읽음, 글: new RegExp(글확장[1], 'i'), 출처: '.github/site-check/check.mjs' };
  return 규칙;
}

const 목록 = (b64) => new RegExp(Buffer.from(b64, 'base64').toString('utf8'), 'i');
const 덩어리빼기 = (t) => t.replace(/data:[^"')\s]+/g, '').replace(/[A-Za-z0-9+/=]{300,}/g, '');

function 더한줄(옛, 새) {
  const 셈 = new Map();
  for (const l of 옛.toString('utf8').split('\n')) 셈.set(l.replace(/\r$/, ''), (셈.get(l.replace(/\r$/, '')) || 0) + 1);
  const 결과 = [];
  for (const raw of 새.toString('utf8').split('\n')) {
    const l = raw.replace(/\r$/, '');
    const n = 셈.get(l) || 0;
    if (n) 셈.set(l, n - 1); else 결과.push(l);
  }
  return 결과;
}

const 글조각 = (t, i, 길이) => t.slice(Math.max(0, i - 30), i + 길이 + 30).replace(/\s+/g, ' ');

/** 바뀐 파일의 검사. 항목들: [{경로, 버퍼|null(지움), 공개버퍼|null}] → {걸림, 알림, 요약} */
// 업무 백업 엔진 피드: 공개된 판보다 높은 판으로만 덮고 지우지 않는다(experiences/solo-backup-rust/STAGE1_DESIGN.md 4.10
// 운영 규칙 · 11-23 게시 도구 설계 검토). 게시 도구는 피드를 쓰지 않으므로 이 규칙은 피드를 쓰는 이 도구만 지킬 수 있다.
// 후보는 push 직전 origin이 움직이면 새 판 위에서 다시 만들어지므로, 이 검사도 그 판의 공개본과 다시 견준다.
const 판내리지않는피드 = new Set(['desktop/releases/workbackup.json']);
// 판의 꼴은 솔리오가 피드를 읽는 꼴과 같다(desktop/src/solio-backup.cjs VERSION — 자리마다 0 또는 1~6자리). 솔리오가 거절할
// 판이 올라가면 그 위로 덮을 판도 없어진다(GPT publish-feed GA1).
const 피드판꼴 = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
function 피드판(버퍼) {
  try {
    const v = JSON.parse(버퍼.toString('utf8')).version;
    return typeof v === 'string' && 피드판꼴.test(v) ? v : null;
  } catch { return null; }
}
function 판높은가(새, 옛) {
  const a = 새.split('.').map(Number), b = 옛.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}
function 피드판검사(x) {
  const 항 = (이유) => ({ 경로: x.경로, 검사: '피드 판', 이유 });
  if (!x.버퍼) return x.공개있음 ? 항('업무 백업 피드는 지우지 않는다 — 판을 거둘 때는 더 높은 판으로 덮는다') : null;
  if (x.공개버퍼 && x.공개버퍼.equals(x.버퍼)) return null;
  const 새 = 피드판(x.버퍼);
  if (!새) return 항('올릴 피드의 판(version, 숫자.숫자.숫자)을 읽지 못했다');
  if (!x.공개버퍼) return x.공개있음 ? 항('공개된 피드를 읽지 못해 판을 견주지 못했다') : null;
  const 옛 = 피드판(x.공개버퍼);
  if (!옛) return 항('공개된 피드의 판을 읽지 못해 견주지 못했다');
  return 판높은가(새, 옛) ? null : 항(`올릴 판 ${새}이 공개된 판 ${옛}보다 높지 않다 — 피드의 판은 내리지 않는다`);
}

function 검사하기(항목들, 규칙, 옵션 = {}) {
  const 걸림 = [], 알림 = [];
  const 허용 = new Set((옵션.허용 || []).map((p) => 공개경로(p)));
  const 한 = { ...한도, ...(옵션.한도 || {}) }; // 시험만 줄인다
  const 낱말 = 목록(규칙.낱말), 태그 = 목록(규칙.태그);
  const 요약 = { 글: 0, mp3: 0, 미디어: 0, 더한줄: 0, 경로줄: 0, 새바이트: 0, 새blob: 0 };
  for (const x of 항목들) {
    // 0) 업무 백업 피드의 판 — --허용으로 넘기지 않는다
    if (판내리지않는피드.has(x.경로)) { const 항 = 피드판검사(x); if (항) 걸림.push(항); }
    if (!x.버퍼) continue;
    const p = x.경로;
    const 숨김 = p.startsWith('.github/');
    // 배포점검밖: 배포 점검 「2. 도구 이름」이 보지 않는 곳. 점검밖: 그 가운데 아래 2) 제작 표시 · 3) 거둔 말까지 빼는 곳 —
    // skipPage에 든 쪽 가운데 도구 사용법이 내용인 쪽(도구안내, 예 ai/manual/)만 도구 이름을 빼고 제작 표시 · 거둔 말은 본다.
    // vendor/ · node_modules/ · knowledge-engine.js · .github/는 어느 쪽 안에 있든 전처럼 모두 뺀다.
    const 배포점검밖 = 규칙.skipDir.test(p) || 규칙.skipPage.test(p) || 규칙.skipFile.test(p) || 숨김;
    const 점검밖 = 규칙.skipDir.test(p) || (규칙.skipPage.test(p) && !도구안내.test(p)) || 규칙.skipFile.test(p) || 숨김;
    // 1) 배포 점검과 같은 도구 이름 규칙 — 점검이 실패할 것이므로 허용으로 넘기지 않는다
    if (!배포점검밖 && 규칙.글.test(p)) {
      const 글 = 덩어리빼기(x.버퍼.toString('utf8'));
      요약.글++;
      const m = 글.match(낱말);
      if (m) 걸림.push({ 경로: p, 검사: '도구 이름', 이유: `배포 점검 규칙에 걸린다: “${글조각(글, m.index, m[0].length)}”` });
    } else if (!배포점검밖 && /\.mp3$/i.test(p)) {
      const 머리 = x.버퍼.subarray(0, 8192).toString('latin1');
      요약.mp3++;
      const m = 머리.match(태그);
      if (머리.startsWith('ID3') && m) 걸림.push({ 경로: p, 검사: '도구 이름', 이유: `MP3 태그에 “${m[0]}”(배포 점검 규칙)` });
    }
    // 2) 그림·영상의 생성 도구 표시(C2PA 등). 큰 영상은 우연히 같은 바이트가 나올 수 있어 사람이 보고 --허용으로 넘길 수 있다.
    if (!점검밖 && 미디어파일.test(p)) {
      요약.미디어++;
      const m = x.버퍼.toString('latin1').match(제작표시);
      if (m) {
        const 표시 = m[0].replace(/[^\x20-\x7e]/g, '·');
        const 항 = { 경로: p, 검사: '제작 표시', 이유: `파일 안에 생성 도구 표시 “${표시}”가 있다(그림은 C2PA 조각을, 영상 · 소리는 ffmpeg -map_metadata -1로 태그를 빼고 올린다 — 현장 노트 배포_공개)` };
        if (허용.has(p)) 알림.push({ ...항, 이유: `${항.이유} — --허용으로 넘김` }); else 걸림.push(항);
      }
    }
    // 3) 더한 줄의 AI 이름(영문·한글)·「AI로 만든」 표현·이 PC 경로 — 사람이 보고 --허용으로 넘길 수 있다. AI 이름은 배포 점검이 빼는
    //    곳과 도구 사용법이 내용인 쪽(도구안내 — /builds/ · /ai/manual/)을 빼고, 이 PC 경로는 그런 곳까지 본다(.github/만 뺀다).
    const 글파일 = !숨김 && !이진인가(x.버퍼) && /\.(html?|css|m?js|json|txt|xml|svg|webmanifest|md)$/i.test(p);
    if (글파일) {
      const 이름칸 = !점검밖 && !도구안내.test(p);
      const 줄들 = 더한줄(x.공개버퍼 || Buffer.alloc(0), x.버퍼);
      if (이름칸) 요약.더한줄 += 줄들.length;
      요약.경로줄 += 줄들.length;
      const 넘김 = (항) => { if (허용.has(p)) 알림.push({ ...항, 이유: `${항.이유} — --허용으로 넘김` }); else 걸림.push(항); };
      let 이름봄 = !이름칸, 경로봄 = false, 거둔봄 = !거둔말.length || 점검밖;
      for (const 줄 of 줄들) {
        const 글 = 덩어리빼기(줄);
        if (!거둔봄) {
          for (const g of 거둔말) {
            const m = 글.match(g.꼴);
            if (m) { 넘김({ 경로: p, 검사: '거둔 말', 이유: `더한 줄에 “${글조각(글, m.index, m[0].length)}” — ${g.까닭}` }); 거둔봄 = true; break; }
          }
        }
        if (!이름봄) {
          const m = 글.match(AI이름) || 글.match(AI한글이름) || (/^(en\/)?pulse\//.test(p) ? null : 글.match(AI표현));
          if (m) { 넘김({ 경로: p, 검사: 'AI 이름', 이유: `더한 줄에 “${글조각(글, m.index, m[0].length)}”` }); 이름봄 = true; }
        }
        if (!경로봄) {
          const m = 글.match(내부경로);
          if (m) { 넘김({ 경로: p, 검사: '내부 경로', 이유: `더한 줄에 이 PC·작업 자리 경로 “${글조각(글, m.index, m[0].length)}”` }); 경로봄 = true; }
        }
        if (이름봄 && 경로봄 && 거둔봄) break;
      }
    }
    // 4) 저장 용량(GitHub: 100MiB 넘는 파일은 push 거절, 50MiB 넘으면 경고)
    const 크기 = x.버퍼.length;
    if (!x.공개버퍼 || !x.공개버퍼.equals(x.버퍼)) { 요약.새바이트 += 크기; 요약.새blob++; }
    if (크기 > 한.파일) 걸림.push({ 경로: p, 검사: '저장 용량', 이유: `${바이트글(크기)} — GitHub가 100MiB 넘는 파일의 push를 거절한다` });
    else if (크기 > 한.파일경고) 알림.push({ 경로: p, 검사: '저장 용량', 이유: `${바이트글(크기)} — GitHub가 50MiB 넘는 파일을 경고한다` });
  }
  if (요약.새바이트 > 한.합계경고) 알림.push({ 검사: '저장 용량', 이유: `새로 올릴 바이트가 ${바이트글(요약.새바이트)}다 — 큰 업로드 전 확인(현장 노트 백업_업로드)` });
  // 5) 공개 경로
  const 기준그림 = 항목들.filter((x) => x.경로.startsWith('.github/site-check/baseline/'));
  if (기준그림.length) 알림.push({ 검사: '공개 경로', 이유: `배포 점검의 기준 이미지 ${기준그림.length}개를 바꾼다(.github/site-check/baseline/ — 의도한 변경일 때만)` });
  for (const x of 항목들) {
    const p = x.경로;
    if (p.startsWith('.github/')) {
      if ((p.startsWith('.github/workflows/') || p.startsWith('.github/site-check/')) && !p.startsWith('.github/site-check/baseline/')) 알림.push({ 경로: p, 검사: '공개 경로', 이유: '배포 점검·워크플로 자체를 바꾼다' });
      continue;
    }
    if (!x.버퍼) continue; // 지우는 것은 막지 않는다(잘못 올라간 밑줄 경로·제작 자료를 치울 수 있게)
    const 칸 = p.split('/');
    if (칸.some((s) => s.startsWith('_'))) 걸림.push({ 경로: p, 검사: '공개 경로', 이유: '밑줄로 시작하는 폴더·파일은 Jekyll이 내보내지 않는다(.nojekyll 없음)' });
    else if (칸.some((s) => s.startsWith('.') && s !== '.well-known')) 알림.push({ 경로: p, 검사: '공개 경로', 이유: '점으로 시작하는 경로는 공개 주소로 나가지 않는다' });
    for (const [식, 이름] of 제작자료) {
      if (!식.test(p)) continue;
      const 항 = { 경로: p, 검사: '제작 자료', 이유: `${이름} — 공개 묶음에 넣지 않는다` };
      if (허용.has(p)) 알림.push({ ...항, 이유: `${항.이유} — --허용으로 넘김` }); else 걸림.push(항);
      break;
    }
    // 머리말 없는 .md는 그대로 나간다(10-19 `README.md` 200 text/markdown, blob 같음). 머리말(---) 파일만 Jekyll이 바꾼다.
    if (!이진인가(x.버퍼) && /^---\r?\n/.test(x.버퍼.subarray(0, 8).toString('latin1'))) {
      알림.push({ 경로: p, 검사: '공개 경로', 이유: 'Jekyll 머리말(---)로 시작해 공개 바이트가 저장소와 달라진다 — 바이트 대조에서 뺀다' });
    }
  }
  return { 걸림, 알림, 요약 };
}

/** 공개 주소로 바이트를 대조할 경로인가(Jekyll이 내보내지 않거나 바꾸는 파일은 뺀다) */
function 대조할경로(p, 버퍼) {
  if (p.split('/').some((s) => s.startsWith('_') || (s.startsWith('.') && s !== '.well-known'))) return '공개 주소로 나가지 않는다';
  if (버퍼 && !이진인가(버퍼) && /^---\r?\n/.test(버퍼.subarray(0, 8).toString('latin1'))) return 'Jekyll 머리말 파일';
  return null;
}

const 모듈파일 = (p) => /\.m?js$/i.test(p) && !p.startsWith('.github/') && !/(^|\/)node_modules\//.test(p);

/** 짝 한 줄: 부르는 → 대상: 이름들 */
const 짝글 = (x) => `${x.부르는}${x.판 === '옛' ? '(옛 판)' : ''} → ${x.대상}: ${[...x.이름, ...(x.모듈없음 ? [x.종류 === '②' ? '(지운 모듈)' : '(없는 모듈)'] : [])].join(', ')}`;

/**
 * import 이름 엇갈림(공개 주소 캐시 10분) — 바뀌는 .js·.mjs와 그 모듈을 부르는 공개본 모듈을 lib/import엇갈림.js로 센다.
 * ③은 걸림 — 부르는 쪽 경로를 --허용하면 알림, 아무 파일도 부르지 않는 모듈(루트 app.js 같은 옛 파일)이 부르면 알림.
 * 세지 못하면(오류) ③이 숨을 수 있어 걸림. ①·②는 미리 보기 글에서 나눔을 보인다. 1단계는 --만으로 고를 수 있는 새·바꿈만.
 * 반환 {결과, 걸림, 알림} · 바뀌는 모듈이 없으면 null
 */
function 엇갈림보기({ git, 저장, 옵션, 공개트리, 항목, 공개판, 지금판, 호스트들, 있나, 꼬리들, 부르는가 }) {
  const 바뀐 = [...항목.values()].filter((x) => 모듈파일(x.경로)).map((x) => [x.경로, x.종류]);
  if (!바뀐.length) return null;
  const 모든 = [...new Set([...공개트리.keys(), ...항목.keys()])].filter(모듈파일);
  블롭읽기(git, 저장, 모든.filter((p) => 공개트리.has(p)).map((p) => 공개트리.get(p).oid));
  // 공개본이 그 모듈을 ?v=로 부르던 값 — ① 가운데 처음 쓰는 주소(캐시에 없다)를 가린다. 처음 물을 때 공개본 글 파일을 한 번에 받는다.
  let 공개글 = null;
  const 옛토큰 = new Map();
  const 옛토큰들 = (T) => {
    if (옛토큰.has(T)) return 옛토큰.get(T);
    if (!공개글) {
      공개글 = [...공개트리.keys()].filter((p) => 토큰파일.test(p) && !p.startsWith('.github/'));
      블롭읽기(git, 저장, 공개글.map((p) => 공개트리.get(p).oid));
    }
    const 이름 = Buffer.from(path.posix.basename(T), 'utf8').toString('latin1');
    const 값 = new Set();
    for (const G of 공개글) {
      const b = 공개판(G);
      if (!b || 이진인가(b)) continue;
      const 글 = b.toString('latin1');
      if (!글.includes('?v=') || !글.includes(이름)) continue;
      for (const m of 글.matchAll(토큰찾기)) {
        const r = 참조풀기(G, Buffer.from(m[1], 'latin1').toString('utf8'), 있나, 꼬리들, 호스트들);
        if (r && (r.경로 === T || (r.모호 && r.모호.includes(T)))) 값.add(m[2]);
      }
    }
    옛토큰.set(T, 값);
    return 값;
  };
  const 허용 = new Set((옵션.허용 || []).map((p) => 공개경로(p)));
  let 결과;
  try {
    결과 = 엇갈림.세기({ 바뀐, 옛판: 공개판, 새판: 지금판, 모든경로: 모든, 호스트들, 옛토큰들, 넘김: 허용, 쓰이나: 부르는가 });
  } catch (e) {
    const 이유 = `import 이름 엇갈림을 세지 못했다 — ${e.message} (③이 숨어 있을 수 있어 올리지 않는다 · 도구를 고친다)`;
    return { 결과: { 오류: e.message }, 걸림: [{ 검사: 'import 이름', 이유 }], 알림: [] };
  }
  const 걸림 = [], 알림 = [];
  for (const x of 결과.짝) {
    if (x.종류 !== '③') continue;
    const 항 = { 경로: x.부르는, 검사: 'import 이름', 이유: `③ ${짝글(x)} — 새 판에 없는 것을 부른다(캐시와 상관없이 깨진다)` };
    if (x.안쓰임) 알림.push({ ...항, 이유: `${항.이유} — 이 모듈을 부르는 파일이 없어(안 쓰는 옛 모듈) 알림만 한다. 동적으로 불러 쓰면 깨진다` });
    else if (허용.has(x.부르는)) 알림.push({ ...항, 이유: `${항.이유} — --허용으로 넘김` });
    else 걸림.push({ ...항, 이유: `${항.이유} · 사람이 보고 넘기려면 --허용 ${x.부르는}` });
  }
  const 판이름 = { 옛: '공개본 판', 새: '후보 판', 같음: '모듈' };
  for (const x of 결과.못읽음.slice(0, 10)) 알림.push({ 경로: x.경로, 검사: 'import 이름', 이유: `${판이름[x.판]}을 끝까지 읽지 못했다(${x.이유}) — 이 모듈의 짝은 빠졌을 수 있다` });
  if (결과.못읽음.length > 10) 알림.push({ 검사: 'import 이름', 이유: `끝까지 읽지 못한 모듈이 ${결과.못읽음.length - 10}개 더 있다(--json의 엇갈림.못읽음)` });
  if (결과.나눔) {
    const 먼저 = 결과.나눔['1단계'].filter((p) => ['새', '바꿈'].includes(항목.get(p).종류));
    결과.나눔 = { '1단계': 먼저, '2단계': [...항목.keys()].filter((p) => !먼저.includes(p)).sort(), 남는: 결과.나눔.남는 };
  }
  if (결과.짝.length > 200) Object.assign(결과, { 짝더: 결과.짝.length - 200, 짝: 결과.짝.slice(0, 200) });
  return { 결과, 걸림, 알림 };
}

// ── 계획 ────────────────────────────────────────────────────────────────────

function 계획해시(항목들) {
  const 줄 = [...항목들].sort((a, b) => (a.경로 < b.경로 ? -1 : 1)).map((x) => `${x.경로}\0${x.전 || '-'}\0${x.후 || '-'}\0${x.후 ? x.모드 : '-'}`);
  return sha256(줄.join('\n')).slice(0, 12);
}

/** 바뀐 경로의 최근 공개(남이 고친 지 얼마 안 된 파일을 기준 없이 덮지 않게 보여 준다) */
function 최근공개(git, 위, 경로들, 개수 = 80) {
  const 찾을 = new Set(경로들);
  const 결과 = new Map();
  if (!찾을.size) return 결과;
  const 글 = git(['log', `-n${개수}`, '--no-renames', '--format=%x01%h%x00%ct%x00%s', '--name-only', 위]).toString('utf8');
  for (const 덩이 of 글.split('\x01').slice(1)) {
    const [머리, ...줄] = 덩이.split('\n');
    const [h, t, s] = 머리.split('\0');
    for (const p of 줄) if (p && 찾을.has(p) && !결과.has(p)) 결과.set(p, { 커밋: h, 시각: Number(t) * 1000, 제목: s });
  }
  return 결과;
}

/** 후보를 만든다(커밋하지 않는다). c: {git, 옵션, 입력, 위, 저장} */
function 후보원천읽기(c) {
  const { git, 옵션, 입력, 위 } = c;
  const 저장 = c.저장 || new Map();
  const 공개트리 = 트리읽기(git, 위);
  const 기준 = 기준읽기(git, 옵션, 저장);
  const 토큰다룸 = !옵션.토큰안함;
  const 건너뜀 = [];
  const 걸림 = [];
  const 알림 = [];
  // 기준 없이 폴더를 주면 목록만 보이고 멈춘다(남이 공개본을 직접 고친 파일을 덮지 않게)
  const 폴더멈춤 = Boolean(입력.폴더.length && !기준 && !옵션.전부);
  // --만: 항목(올릴·지울) 가운데 그 경로만 — import 엇갈림을 나눠 올리는 1단계. 기준폴더의 지울 것은 고르기 전 목록으로 가린다.
  const 만 = 옵션.만 && 옵션.만.length ? new Set(옵션.만.map((p) => 공개경로(p))) : null;

  // 1) 내 파일
  const 내것 = new Map();
  for (const [p, f] of 입력.올릴) {
    const b = fs.readFileSync(f);
    const oid = 블롭id(b);
    내것.set(p, { 파일: f, 버퍼: b, oid });
    저장.set(oid, b); // 기준·공개본이 같은 blob이면 다시 받지 않는다
  }
  for (const p of 입력.연결) 알림.push({ 경로: p, 검사: '입력', 이유: '연결(junction·symlink) 폴더라 따라가지 않았다' });

  // 1-1) PC 앱 판 번호 줄(2026-12-16): 판 번호 줄이 사는 쪽을 올리면 공개본 피드를 함께 받아 둔다. 어느 피드로 맞출지는
  //      내 피드가 후보에 실제로 남는지 보고 정하므로 후보차이계획이 피드 경로를 먼저 고른 뒤에 정한다(교차 검수 GA2 · 카본 A1).
  const PC공개 = require('../desktop/tools/publish-platform-release.cjs');
  const 판쪽있음 = [...내것.keys()].some((p) => PC공개.VERSION_FILES.has(p) && (!만 || 만.has(p)));
  const 공피드 = 판쪽있음 ? 공개트리.get(PC공개.FEED) || null : null;

  // 2) 글 파일의 공개본·기준 판을 한 번에 받는다(그림·영상은 blob id로만 견준다)
  const 필요 = [];
  for (const [p, m] of 내것) {
    if (이진인가(m.버퍼) || (만 && !만.has(p))) continue;
    const 공 = 공개트리.get(p);
    if (공 && 공.oid !== m.oid) 필요.push(공.oid);
    if (기준 && 기준.종류 === '커밋') { const b = 기준.판(p); if (b && b !== m.oid) 필요.push(b); }
  }
  if (공피드) 필요.push(공피드.oid);
  블롭읽기(git, 저장, 필요);

  const 판재료 = 판쪽있음 ? { PC공개, 공피드oid: 공피드 ? 공피드.oid : null } : null;
  return { git, 옵션, 입력, 위, 저장, 공개트리, 기준, 토큰다룸, 내것, 만, 폴더멈춤, 판재료, 건너뜀, 걸림, 알림 };
}

/** PC 앱 피드에서 판 번호 줄을 맞출 값(판 · releaseId · 세 OS 주소 · 낸 시각)을 읽는다. 쓸 수 없으면 { 문제 }.
 *  PC 앱 공개 도구가 피드를 낼 때 거는 모양 검사(validateRelease · validateManifest)에서 쪽에 쓰이는 값의 검사를 그대로 따른다 —
 *  세 OS 항목이 하나씩만 있고(겹치면 updateSiteText가 마지막 항목을 써서 다른 주소가 실린다), 주소는 이 판 릴리스의 파일이며 파일 이름에 판이 있다.
 *  낸 시각이 미래인지 같은 지금 시각 검사는 하지 않는다(공개본 피드는 낼 때 이미 거쳤다). */
function PC피드읽기(버퍼) {
  let 피드 = null;
  try { 피드 = JSON.parse(버퍼.toString('utf8')); } catch (_) { /* 아래에서 문제로 알린다 */ }
  const 객체 = 피드 && typeof 피드 === 'object' && !Array.isArray(피드);
  const 판 = 객체 && typeof 피드.version === 'string' && /^\d+\.\d+\.\d+$/.test(피드.version) ? 피드.version : null;
  const 항목들 = 객체 && Array.isArray(피드.artifacts) ? 피드.artifacts : [];
  // OS와 구조는 글자인지부터 본다(글자가 아닌 값을 이어 붙이다 던지면 알림 대신 미리 보기가 죽는다, 교차 검수 r2 GA2)
  const 세OS = 항목들.every((a) => a && typeof a === 'object' && typeof a.platform === 'string' && typeof a.arch === 'string')
    && JSON.stringify(항목들.map((a) => `${a.platform}-${a.arch}`).sort()) === JSON.stringify(['darwin-arm64', 'darwin-x64', 'win32-x64']);
  const 릴리스주소 = (a) => typeof a.url === 'string'
    && new RegExp(`^https://github\\.com/unmet23-lab/synk-policy/releases/download/platform-preview-${판 ? 판.replace(/\./g, '\\.') : '-'}/[A-Za-z0-9][A-Za-z0-9._-]*\\.${a.platform === 'win32' ? 'exe' : 'dmg'}$`).test(a.url);
  const 이름들 = 세OS ? 항목들.map((a) => (typeof a.url === 'string' ? a.url.slice(a.url.lastIndexOf('/') + 1) : '')) : [];
  const 문제 = !객체 ? 'JSON 객체가 아니다'
    : !판 ? '판(version)이 x.y.z 꼴이 아니다'
    : 피드.releaseId !== `platform-preview-${판}` ? `releaseId가 판과 맞지 않는다(기대: platform-preview-${판})`
    : typeof 피드.publishedAt !== 'string' || !Number.isFinite(Date.parse(피드.publishedAt)) ? '낸 시각(publishedAt)이 없다'
    : !세OS ? '세 OS(win32-x64 · darwin-arm64 · darwin-x64) 항목이 하나씩 있지 않다'
    : !항목들.every(릴리스주소) || new Set(이름들).size !== 이름들.length || !이름들.every((n) => n.includes(`-${판}-`))
      ? '내려받기 주소가 이 판 릴리스의 파일이 아니다' : null;
  return 문제 ? { 문제 } : { 피드 };
}

/** 올릴 쪽의 PC 앱 판 번호 줄만 후보 피드의 판으로 맞춘다(그 밖의 줄과 바이트는 그대로). 누구는 맞추는 판(내 판 · 공개본 · 3방향 결과)이다.
 *  맞췄으면 { 버퍼, 줄 }(이미 맞으면 버퍼 null · 줄 0), 판 번호 줄이 사는 파일이 아니거나 못 맞췄으면(알림) null. */
function 판번호맞춤(p, 버퍼, 판피드, 알림, 누구 = '내 판') {
  if (!판피드.파일들.has(p)) return null;
  const 글 = 버퍼.toString('utf8');
  if (!Buffer.from(글, 'utf8').equals(버퍼)) {
    알림.push({ 경로: p, 검사: 'PC 판 번호', 이유: `${누구}에 UTF-8로 읽을 수 없는 바이트가 있어 판 번호 줄을 맞추지 않았다` });
    return null;
  }
  let 새글;
  try { 새글 = 판피드.맞추기(글, 판피드.피드, p); } catch (e) {
    const 꼬리 = 누구 === '내 판' ? ' — 원고가 옛 판이면 공개본의 PC 앱 판을 되돌린다' : '';
    알림.push({ 경로: p, 검사: 'PC 판 번호', 이유: `판 번호 줄을 맞추지 못해(${e.message}) ${누구} 그대로 둔다${꼬리}` });
    return null;
  }
  if (새글 === 글) return { 버퍼: null, 줄: 0 };
  const 앞 = 글.split('\n'), 뒤 = 새글.split('\n');
  let 줄 = Math.abs(앞.length - 뒤.length);
  for (let i = Math.min(앞.length, 뒤.length) - 1; i >= 0; i--) if (앞[i] !== 뒤[i]) 줄++;
  return { 버퍼: Buffer.from(새글, 'utf8'), 줄 };
}

function 후보차이계획(원천) {
  const { git, 옵션, 입력, 위, 저장, 공개트리, 기준, 토큰다룸, 내것, 만, 폴더멈춤, 판재료 } = 원천;
  const 항목 = new Map(), 건너뜀 = [...원천.건너뜀], 걸림 = [...원천.걸림], 알림 = [...원천.알림];
  const 판맞춘 = new Set(); // 판 번호 줄을 후보 피드에 맞춘(또는 이미 맞던) 경로
  const 더하기 = x => 항목.set(x.경로, x);
  const 호스트들 = 사이트호스트들(옵션);
  // PC 앱 판 번호 줄을 맞출 후보 피드: 내 피드가 후보에 실제로 남으면(새 · 바꿈 · 3방향 결과) 그 바이트, 아니면(올리지 않음 · --만으로 뺌 ·
  // 공개본이나 기준과 같아 빠짐) 공개본 피드다. 그래서 피드 경로를 먼저 고르고, 판 번호 줄이 사는 쪽을 고르기 직전에 정한다(교차 검수 GA2 · 카본 A1).
  const 피드경로 = 판재료 ? 판재료.PC공개.FEED : null;
  let 판피드 = null, 판피드정함 = !판재료;
  const 판피드정하기 = () => {
    if (판피드정함) return;
    판피드정함 = true;
    const 올릴 = 항목.get(피드경로);
    const 출처 = 올릴 && 올릴.버퍼 ? '올릴 피드' : 판재료.공피드oid ? '공개본 피드' : null;
    if (!출처) return;
    const 읽음 = PC피드읽기(출처 === '올릴 피드' ? 올릴.버퍼 : 블롭(git, 저장, 판재료.공피드oid));
    if (읽음.문제) 알림.push({ 경로: 피드경로, 검사: 'PC 판 번호', 이유: `${출처}를 쓸 수 없어(${읽음.문제}) 판 번호 줄을 맞추지 않았다 — 원고가 옛 판이면 공개본의 PC 앱 판을 되돌린다` });
    else 판피드 = { 피드: 읽음.피드, 출처, 파일들: 판재료.PC공개.VERSION_FILES, 맞추기: 판재료.PC공개.alignVersionLines };
  };
  const 차례 = 피드경로 && 내것.has(피드경로) ? [피드경로, ...[...내것.keys()].filter((p) => p !== 피드경로)] : [...내것.keys()];
  // 3) 경로마다 고른다
  for (const p of 차례) {
    const m = 내것.get(p);
    if (만 && !만.has(p)) continue;
    if (p !== 피드경로) 판피드정하기();
    const 공 = 공개트리.get(p) || null;
    const 공oid = 공 ? 공.oid : null;
    const 모드 = 공 ? 공.모드 : '100644';
    const 출처 = m.파일;
    const 글인가 = !이진인가(m.버퍼);
    const 공버퍼 = 공 && 글인가 && 공oid !== m.oid ? 블롭(git, 저장, 공oid) : null;
    const 맞출수 = 토큰다룸 && 토큰파일.test(p) && 공버퍼 && !이진인가(공버퍼);
    let 내버퍼 = m.버퍼, 맞춤 = 0;
    if (맞출수) ({ 버퍼: 내버퍼, 맞춤 } = 토큰맞춤(m.버퍼, 공버퍼, 호스트들));
    // PC 앱 판 번호 줄은 후보 피드의 판으로 맞춘다. 기준 판은 맞추지 않는다(맞추면 피드를 함께 올리는 공개의 3방향이 제 판 번호 고침을 버린다).
    const 판 = 판피드 && 글인가 ? 판번호맞춤(p, 내버퍼, 판피드, 알림) : null;
    if (판) 판맞춘.add(p);
    if (판?.버퍼) 내버퍼 = 판.버퍼;
    const 맞춘것 = [맞춤 && '?v= 토큰', 판?.버퍼 && 'PC 앱 판 번호 줄'].filter(Boolean);
    const 나oid = 맞춘것.length ? 블롭id(내버퍼) : m.oid;
    const 덧 = `${맞춤 ? ` · ?v= ${맞춤}개 공개본 값으로` : ''}${판?.버퍼 ? ` · PC 앱 판 번호 ${판.줄}줄을 ${판피드.출처}(${판피드.피드.version})에 맞춤` : ''}`;
    if (맞춘것.length) 저장.set(나oid, 내버퍼);
    if (공oid === 나oid) { 건너뜀.push({ 경로: p, 이유: 맞춘것.length ? `${맞춘것.join('과 ')}만 공개본과 달랐다(공개본 그대로)` : '이미 공개본과 같다' }); continue; }
    // 내 원래 판이 공개본과 바이트까지 같으면 공버퍼를 읽지 않았다 — 판 번호 줄 맞춤으로만 달라졌으니 공개본 바이트는 내 원래 판이다(교차 검수 GA1 · 카본 A2)
    const 공같음 = Boolean(공) && 공oid === m.oid;
    const 공글 = 공버퍼 || (공같음 && 글인가 ? m.버퍼 : null);
    if (공글 && !옵션.줄끝도 && 줄끝만다름(공글, 내버퍼)) { 건너뜀.push({ 경로: p, 이유: '줄끝만 다르다(공개본 그대로 · 올리려면 --줄끝도)' }); continue; }
    if (!기준) {
      더하기({ 경로: p, 종류: 공 ? '바꿈' : '새', 전: 공oid, 후: 나oid, 모드, 버퍼: 내버퍼, 방법: `내 판${덧}`, 출처 });
      continue;
    }
    let 기oid = 기준.판(p);
    if (기oid && 맞출수 && 글인가) {
      const 기버퍼 = 블롭(git, 저장, 기oid);
      if (!이진인가(기버퍼)) {
        const r = 토큰맞춤(기버퍼, 공버퍼, 호스트들);
        if (r.맞춤) { 기oid = 블롭id(r.버퍼); 저장.set(기oid, r.버퍼); }
      }
    }
    if (기oid === 나oid) {
      // 기준이 이미 후보 피드의 판이면 판 번호 줄을 맞춘 내 판이 기준과 같아져 여기로 온다. 공개본은 옛 판일 수 있으니
      // 공개본을 그대로 두되 그 판 번호 줄만 후보 피드에 맞춘다(교차 검수 r2 GA1). 공개본이 내 원래 판이면 맞춘 결과는 내 판과 같다.
      const 공맞춤 = 판 && 공 ? (공같음 ? 판 : 공글 ? 판번호맞춤(p, 공글, 판피드, 알림, '공개본') : null) : null;
      if (공맞춤?.버퍼) {
        더하기({ 경로: p, 종류: '바꿈', 전: 공oid, 후: 블롭id(공맞춤.버퍼), 모드, 버퍼: 공맞춤.버퍼, 방법: `기준과 같은 내 판 · 공개본의 PC 앱 판 번호 ${공맞춤.줄}줄만 ${판피드.출처}(${판피드.피드.version})에 맞춤`, 출처 });
        continue;
      }
      if (판 && !공맞춤) 판맞춘.delete(p);
      건너뜀.push({ 경로: p, 이유: '기준과 같다(내가 바꾸지 않은 파일 — 공개본 그대로)' });
      continue;
    }
    if (공oid === 기oid) {
      더하기({ 경로: p, 종류: 공 ? '바꿈' : '새', 전: 공oid, 후: 나oid, 모드, 버퍼: 내버퍼, 방법: `내 판(기준 뒤 공개본 그대로)${덧}`, 출처 });
      continue;
    }
    // 공개본이 내 원래 판 그대로면 3방향 결과는 공개본 위에 판 번호 줄만 맞춘 내 판이다(붙은 줄이 겹침으로 잡히지 않게 바로 쓴다)
    if (공같음) {
      더하기({ 경로: p, 종류: '바꿈', 전: 공oid, 후: 나oid, 모드, 버퍼: 내버퍼, 방법: `내 판(공개본과 같은 판에 판 번호 줄만 맞춤)${덧}`, 출처 });
      continue;
    }
    if (!공) { 걸림.push({ 경로: p, 검사: '3방향', 이유: '기준 뒤 공개본에서 지워진 파일을 고쳤다' }); continue; }
    if (!기oid) { 걸림.push({ 경로: p, 검사: '3방향', 이유: '새로 만든 파일인데 기준 뒤 공개본에 같은 이름의 다른 파일이 생겼다' }); continue; }
    if (!글인가) { 걸림.push({ 경로: p, 검사: '3방향', 이유: '그림·바이너리 파일을 기준 뒤 공개본에서도 바꿨다 — 손으로 고른다' }); continue; }
    // merge-file은 사본 안의 blob을 읽는다: 내 판·기준 판(폴더·토큰 맞춤)을 써 둔다
    블롭쓰기(git, 저장, 내버퍼);
    블롭쓰기(git, 저장, 블롭(git, 저장, 기oid));
    const r = 세판합치기(git, 저장, 공oid, 기oid, 나oid);
    if (r.문제) { 걸림.push({ 경로: p, 검사: '3방향', 이유: r.문제 }); continue; }
    // 기준이 이미 후보 피드의 판이면 내 판 번호 줄은 기준과 같아 3방향이 공개본의 옛 판 줄을 고른다 — 합친 결과도 후보 피드에 맞춘다(교차 검수 r2 GA1)
    const 합맞춤 = 판 ? 판번호맞춤(p, r.버퍼, 판피드, 알림, '3방향 결과') : null;
    if (판 && !합맞춤) 판맞춘.delete(p);
    const 합버퍼 = 합맞춤?.버퍼 || r.버퍼;
    const oid = 블롭id(합버퍼);
    if (oid === 공oid) { 건너뜀.push({ 경로: p, 이유: '내 변경이 이미 공개본에 있다(3방향 결과 = 공개본)' }); continue; }
    const 줄끝글 = r.섞임 ? ' · 줄끝이 섞인 판이라 LF로 맞춰 합침' : r.줄끝맞춤 ? ' · 줄끝 맞춰 합침' : '';
    const 합덧 = 합맞춤?.버퍼 ? ` · 합친 결과의 PC 앱 판 번호 ${합맞춤.줄}줄을 ${판피드.출처}(${판피드.피드.version})에 맞춤` : '';
    더하기({ 경로: p, 종류: '바꿈', 전: 공oid, 후: oid, 모드, 버퍼: 합버퍼, 방법: `3방향(기준 뒤 남의 변경 보존${줄끝글})${덧}${합덧}`, 출처 });
  }

  // 4) 지울 것: --지움(폴더는 끝에 /). --기준폴더면 기준 빌드에만 있고 내 빌드에 없는 파일(원고에서 지운 파일)도.
  const 지울것 = new Map(); // 경로 → 직접 줬나
  for (const d of 입력.지울) {
    if (d.endsWith('/')) {
      const 아래 = [...공개트리.keys()].filter((p) => p.startsWith(d));
      if (!아래.length) 건너뜀.push({ 경로: d, 이유: '공개본에 그 폴더가 없다' });
      for (const p of 아래) 지울것.set(p, true);
    } else 지울것.set(d, true);
  }
  if (기준 && 기준.종류 === '폴더') {
    for (const 폴더 of 입력.폴더) for (const p of 기준.아래(폴더.공개)) if (!내것.has(p) && !지울것.has(p)) 지울것.set(p, false);
  }
  if (만) for (const p of 만) if (!내것.has(p) && !지울것.has(p)) throw new 사용법오류(`--만 ${p}: 이번 항목에 올리거나 지울 경로가 아니다`);
  for (const [p, 직접] of 지울것) {
    if (만 && !만.has(p)) continue;
    const 공 = 공개트리.get(p) || null;
    if (!공) { if (직접) 건너뜀.push({ 경로: p, 이유: '이미 공개본에 없다' }); continue; }
    let 덧 = '';
    if (기준) {
      const 기oid = 기준.판(p);
      if (기oid && 기oid !== 공.oid) {
        // 기준 빌드(LF)와 공개본(CRLF·다른 ?v=)이 줄끝·토큰만 다르면 남이 바꾼 것이 아니다 — 3방향과 같은 눈으로 본다
        const 공버퍼 = 블롭(git, 저장, 공.oid), 기버퍼 = 블롭(git, 저장, 기oid);
        const 같은판 = !이진인가(공버퍼) && !이진인가(기버퍼)
          && LF로(토큰파일.test(p) && 토큰다룸 ? 토큰맞춤(기버퍼, 공버퍼, 호스트들).버퍼 : 기버퍼).equals(LF로(공버퍼));
        if (!같은판) { 걸림.push({ 경로: p, 검사: '3방향', 이유: '지우려는 파일을 기준 뒤 공개본에서 남이 바꿨다' }); continue; }
        덧 = ' · 기준과 줄끝·?v=만 다름';
      }
    }
    더하기({ 경로: p, 종류: '지움', 전: 공.oid, 후: null, 모드: 공.모드, 버퍼: null, 방법: `${직접 ? '지움' : '지움(기준 빌드에만 있다)'}${덧}` });
  }

  // 5) 기준 없이 폴더: 공개본에만 있는 파일은 알리기만(지우지 않는다)
  if (!기준 && !만) {
    for (const 폴더 of 입력.폴더) {
      const 남는 = [...공개트리.keys()].filter((p) => p.startsWith(폴더.공개) && !내것.has(p) && !지울것.has(p));
      if (남는.length) 알림.push({ 경로: 폴더.공개, 검사: '입력', 이유: `공개본에만 있는 파일 ${남는.length}개는 그대로 둔다(지우려면 --지움)`, 예: 남는.slice(0, 5) });
    }
  }

  판피드정하기();
  return { ...원천, 항목, 건너뜀, 걸림, 알림, 판맞춘, 판피드 };
}

function 후보토큰계획(차이) {
  const { git, 옵션, 입력, 위, 저장, 공개트리, 기준, 토큰다룸, 내것, 만, 폴더멈춤 } = 차이;
  // This stage owns a new plan. Token changes never rewrite the diff-stage snapshot.
  const 항목 = new Map([...차이.항목].map(([p, x]) => [p, { ...x }])), 알림 = [...차이.알림];
  const 더하기 = x => 항목.set(x.경로, x);
  // 6) ?v= 토큰 갱신
  const 있는경로 = new Set(공개트리.keys());
  for (const x of 항목.values()) { if (x.후) 있는경로.add(x.경로); else 있는경로.delete(x.경로); }
  const 호스트들 = 사이트호스트들(옵션);
  let 꼬리목록 = null;
  const 꼬리들 = (꼬리) => {
    if (!꼬리목록) 꼬리목록 = [...있는경로].filter((p) => !p.startsWith('.github/'));
    return 꼬리목록.filter((p) => p === 꼬리 || p.endsWith(`/${꼬리}`));
  };
  const 풀경로 = new Set([...공개트리.keys(), ...항목.keys()]);
  const 있나 = (p) => 풀경로.has(p);
  const 공개판 = (p) => (공개트리.has(p) ? 블롭(git, 저장, 공개트리.get(p).oid) : null);
  const 지금판 = (p) => (항목.has(p) ? 항목.get(p).버퍼 : 공개판(p));
  // 공개 글 파일(토큰을 고치고 「누가 부르나」를 찾는 범위) — 처음 쓸 때 공개본 판을 한 번에 받는다
  const 훑을 = [...있는경로].filter((p) => 토큰파일.test(p) && !p.startsWith('.github/') && !/(^|\/)node_modules\//.test(p));
  let 훑을받음 = false;
  const 훑을받기 = () => {
    if (훑을받음) return;
    훑을받음 = true;
    블롭읽기(git, 저장, 훑을.filter((p) => !항목.has(p)).map((p) => 공개트리.get(p).oid));
  };
  // F를 부르는 파일이 하나라도 있나(?v= 갱신·import ③에서 쓴다): 공개 글 파일에서 따옴표·괄호·= 뒤에 F의 이름으로 끝나는 참조를
  // 찾아 풀어 본다(주석 속 낱말 「app.js and sites.js」는 참조가 아니다 — 10-19 site-bar.js)
  const 부름 = new Map();
  const 부르는가 = (F) => {
    if (부름.has(F)) return 부름.get(F);
    훑을받기();
    const 이름 = Buffer.from(path.posix.basename(F), 'utf8').toString('latin1');
    const 이름식 = 이름.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const 식 = new RegExp('(?<=["\'`(=])([^\\s"\'`()<>?#={}[\\]\\\\,;|]*' + 이름식 + ')(?=[?#"\'`)\\s>]|$)', 'g');
    let 답 = false;
    for (const G of 훑을) {
      if (G === F) continue;
      const b = 지금판(G);
      if (!b || 이진인가(b)) continue;
      const 글 = b.toString('latin1');
      if (!글.includes(이름)) continue;
      for (const m of 글.matchAll(식)) {
        const r = 참조풀기(G, Buffer.from(m[1], 'latin1').toString('utf8'), 있나, 꼬리들, 호스트들);
        if (r && (r.경로 === F || (r.모호 && r.모호.includes(F)))) { 답 = true; break; }
      }
      if (답) break;
    }
    부름.set(F, 답);
    return 답;
  };
  const 토큰기록 = [];
  if (토큰다룸 && 항목.size) {
    훑을받기();
    const 처음바뀜 = new Map([...항목.values()].filter((x) => x.후).map((x) => [x.경로, x.버퍼]));
    const 지움 = new Set([...항목.values()].filter((x) => !x.후).map((x) => x.경로));
    const 받아두기 = (경로들) => 블롭읽기(git, 저장, 경로들.map((p) => 공개트리.get(p)).filter(Boolean).map((v) => v.oid));
    // 명세째 올리는 묶음 안 파일의 꼬리표는 그 명세를 함께 올릴 때만 간다(4차 교차 검수 GA1). 묶음 공개는 첫 쪽을 공개본의 꼬리표로 되돌린 뒤 여기서 새 꼬리표를 받는다.
    // 공개본에 명세가 없는 폴더(명세가 없던 때의 앱)는 명세째 올리는 묶음이 아니니 꼬리표를 여느 때처럼 간다(5차 교차 검수 카본 C2).
    const { 명세자리 } = require('./lib/묶음명세.cjs');
    const 명세없이 = (F) => { const 자리 = 명세자리(F); return Boolean(자리) && 공개트리.has(자리) && !항목.has(자리); };
    const 고침 = 토큰고치기({ 훑을, 원래: 지금판, 공개: 공개판, 처음바뀜, 지움, 있나, 꼬리들, 호스트들, 정한값: 옵션.토큰, 부르는가, 받아두기, 건드리지않음: 명세없이 });
    for (const [F, v] of 고침) {
      const oid = 블롭id(v.버퍼);
      토큰기록.push({ 경로: F, 바꿈: v.바꿈 });
      if (항목.has(F)) {
        const x = 항목.get(F);
        Object.assign(x, { 버퍼: v.버퍼, 후: oid, 방법: `${x.방법} · ?v= ${v.바꿈.length}개 갱신`, 토큰: v.바꿈 });
      } else {
        const 공 = 공개트리.get(F);
        더하기({ 경로: F, 종류: '토큰', 전: 공.oid, 후: oid, 모드: 공.모드, 버퍼: v.버퍼, 방법: `?v= ${v.바꿈.length}개 갱신`, 토큰: v.바꿈 });
      }
    }
    for (const r of 고침.지운참조 || []) 알림.push({ 경로: r.파일, 검사: '?v=', 이유: `지우는 파일을 부른다: ${r.참조}` });
    for (const r of 고침.묶음안 || []) 알림.push({ 경로: r.파일, 검사: '?v=', 이유: `명세째 올리는 묶음의 파일이라 꼬리표를 갈지 않았다. 바뀐 ${r.대상.slice(0, 3).join(', ')}${r.대상.length > 3 ? ' …' : ''}을 옛 꼬리표로 계속 부른다(묶음을 다시 지어 올릴 때 맞춰진다)` });
    const 안부름별 = new Map();
    for (const r of 고침.안부름 || []) { if (!안부름별.has(r.파일)) 안부름별.set(r.파일, new Set()); 안부름별.get(r.파일).add(r.대상); }
    for (const [파일, 대상들] of 안부름별) {
      알림.push({ 경로: 파일, 검사: '?v=', 이유: `어느 파일도 부르지 않는 파일이라 바뀐 ${[...대상들].slice(0, 3).join(', ')}${대상들.size > 3 ? ' …' : ''}의 토큰을 안 고쳤다(쓰는 파일이면 부르는 곳을 확인하고 그 파일을 올린다)` });
    }
    for (const r of 고침.모호 || []) {
      알림.push({ 경로: r.파일, 검사: '?v=', 이유: `「${r.참조}」가 가리킬 수 있는 파일이 ${r.후보}개라 토큰을 안 고쳤다(바뀐 것: ${r.바뀐후보.slice(0, 3).join(', ')}) — 손으로 맞춘다` });
    }
    const 바뀐대상 = new Set([...항목.values()].filter((x) => x.후 && /\.(css|m?js)$/i.test(x.경로)).map((x) => x.경로));
    const html들 = [...있는경로].filter((p) => /\.html?$/i.test(p) && !p.startsWith('.github/'));
    const 없는 = 토큰없는참조(html들, 지금판, 바뀐대상, 있나, 꼬리들, 호스트들);
    const 대상별 = new Map();
    for (const r of 없는) { if (!대상별.has(r.대상)) 대상별.set(r.대상, new Set()); 대상별.get(r.대상).add(r.파일); }
    for (const [대상, 파일들] of 대상별) {
      const 목록글 = [...파일들];
      알림.push({ 경로: 대상, 검사: '?v=', 이유: `토큰 없이 부르는 곳 ${목록글.length}곳(브라우저·CDN이 옛 판을 쓸 수 있다): ${목록글.slice(0, 3).join(', ')}${목록글.length > 3 ? ' …' : ''}` });
    }
  }

  return { ...차이, 항목, 알림, 토큰기록, 참조: { 공개판, 지금판, 호스트들, 있나, 꼬리들, 부르는가 } };
}

const 함께쓰는표 = /^(?:sitemap\.xml$|site-visit-scope\.json$|\.github\/)/; // 공개마다 제 줄만 고치는 파일. 되돌린 쪽 자체에서 걸린다

/** 두 주 안에 되돌려 둔 자리를 이번 후보가 다시 고치는지 → 걸림. 되돌린 것은 공개본뿐이고 원고에는 그 변경이 남아 있어, 모르는 세션이 그대로 다시 내보내기 쉽다.
 *  --기준으로는 못 막는다. 되돌린 뒤에 시작한 세션은 되돌린 공개본이 기준이라 내 판이 그대로 이긴다.
 *  되돌림을 이 판에 한 번 더 걸어 봐서 달라지는 것도 겹치는 것도 없을 때만 말끔히 뺀 것으로 본다. 일부만 남았거나, 고친 것인지 알 수 없으면(한 줄로 묶인 스크립트, 그림) 멈추고 묻는다.
 *  지금 공개본에 이미 다시 나가 있으면 누가 알고 낸 것이라 지나간다. 푼 커밋들은 부른 사람이 그 되돌림을 보고 --되돌림풀기로 준 것이다. */
function 되돌린변경보기(git, 저장, 위, 항목, 호스트들, 푼 = []) {
  /** 되돌렸던 변경(되돌린 판 → 그 앞의 판)이 이 판에서 말끔히 빠졌나 */
  const 뺐나 = (경로, oid, 앞, 되돌린) => {
    if (oid === 되돌린) return true;
    if (oid === 앞 || !되돌린) return false; // 그 파일 그대로 다시 내거나, 되돌리며 내린 파일이 다시 올라온다
    if (!oid || !앞) return true; // 파일을 아예 지우거나, 되살린 파일을 그 뒤에 고친 것이다
    const 이판 = 블롭(git, 저장, oid);
    if (이진인가(이판)) return false;
    const 두판 = [앞, 되돌린].map((o) => 블롭(git, 저장, o));
    const [나쁜, 좋은] = 토큰파일.test(경로) ? 두판.map((b) => 토큰맞춤(b, 이판, 호스트들).버퍼) : 두판;
    if (나쁜.equals(좋은)) return true; // ?v= 값만 되돌렸다. 그 값이 가리키는 파일에서 본다
    const r = 세판합치기(git, 저장, ...[이판, 나쁜, 좋은].map((b) => 블롭쓰기(git, 저장, b)));
    return !r.문제 && LF로(r.버퍼).equals(LF로(이판));
  };
  const 걸림 = [];
  for (const 줄 of git.글(['log', '--since=14.days', '--format=%H%x00%ct%x00%s', 위]).split('\n')) {
    const [커밋, 때, 제목 = ''] = 줄.split('\0');
    if (!제목.startsWith('되돌림: ') || 푼.some((x) => 커밋.startsWith(x))) continue;
    const 겹친 = 커밋바뀜(git, 커밋).filter((x) => 항목.has(x.경로) && !함께쓰는표.test(x.경로)).map((x) => ({ ...x, 낼: 항목.get(x.경로) }));
    for (const { 낼 } of 겹친) if (낼.버퍼) 저장.set(낼.후, 낼.버퍼);
    블롭읽기(git, 저장, 겹친.filter(({ 낼 }) => 낼.버퍼 && !이진인가(낼.버퍼)).flatMap((x) => [x.옛, x.새, x.낼.전]).filter(Boolean)); // 글만 한 번에 받는다
    const 다시 = 겹친.filter((x) => !뺐나(x.경로, x.낼.후, x.옛, x.새) && 뺐나(x.경로, x.낼.전, x.옛, x.새)).map((x) => x.경로);
    if (다시.length) 걸림.push({
      경로: 다시.length === 1 ? 다시[0] : `${다시.length}개 파일(${다시.slice(0, 3).join(', ')}${다시.length > 3 ? ' …' : ''})`, 검사: '되돌린 것',
      이유: `문제가 생겨 되돌려 둔 변경이 원고에 남아 있거나 그 자리를 다시 고쳤다(${짧게(커밋)} ${시각글(Number(때) * 1000)} KST · ${제목.slice(0, 60)}). 남아 있으면 원고에서 뺀다. 그 문제를 고친 판이면 같은 명령에 --되돌림풀기 ${짧게(커밋)}을 붙인다`,
    });
  }
  return 걸림;
}

function 후보검사(계획) {
  const { git, 옵션, 입력, 위, 저장, 공개트리, 기준, 토큰다룸, 내것, 만, 폴더멈춤, 판피드, 판맞춘, 항목, 건너뜀, 토큰기록 } = 계획;
  const { 공개판, 지금판, 호스트들, 있나, 꼬리들, 부르는가 } = 계획.참조;
  const 걸림 = [...계획.걸림], 알림 = [...계획.알림];
  // 7) 검사(배포 점검 규칙은 후보 판의 check.mjs에서 읽는다)
  const 점검글 = (() => {
    const 판 = 지금판('.github/site-check/check.mjs');
    return 판 ? 판.toString('utf8') : null;
  })();
  const 규칙 = 점검규칙읽기(점검글);
  if (규칙.출처 !== '.github/site-check/check.mjs') 알림.push({ 검사: '도구 이름', 이유: '배포 점검 규칙(check.mjs)을 못 읽어 도구에 든 사본 규칙으로 봤다' });
  else if (규칙.낱말 !== 점검규칙사본.낱말 || 규칙.태그 !== 점검규칙사본.태그) {
    알림.push({ 검사: '도구 이름', 이유: '배포 점검 목록(check.mjs)이 도구에 든 사본과 다르다 — 이 도구의 점검규칙사본과 WORLD 공개 빌드 publicToolName을 check.mjs 목록에 맞춘다' });
  }
  const 검사대상 = [...항목.values()].map((x) => ({ 경로: x.경로, 버퍼: x.버퍼, 공개있음: Boolean(x.전), 공개버퍼: x.전 && x.버퍼 && !이진인가(x.버퍼) ? 블롭(git, 저장, x.전) : null }));
  const 검사 = 검사하기(검사대상, 규칙, 옵션);
  걸림.push(...검사.걸림);
  const 방문범위 = require('./lib/사이트방문범위.js');
  걸림.push(...방문범위.checkCandidate({ changed: 항목, read: 지금판, previous: 공개판 }));
  const 묶음명세 = require('./lib/묶음명세.cjs');
  걸림.push(...묶음명세.checkCandidate({ changed: 항목, read: 지금판, previous: 공개판, lastCommit: (폴더) => git.글(['log', '-1', '--format=%H', 위, '--', 폴더]) }));
  알림.push(...검사.알림);

  // 8) import 이름 엇갈림(공개 주소 캐시 10분) — 바뀌는 .js·.mjs가 있을 때만
  const 이름엇갈림 = 엇갈림보기({ git, 저장, 옵션, 공개트리, 항목, 공개판, 지금판, 호스트들, 있나, 꼬리들, 부르는가 });
  if (이름엇갈림) { 걸림.push(...이름엇갈림.걸림); 알림.push(...이름엇갈림.알림); }

  // 9) 기준 없이 덮는 파일을 하루 안에 남이 고쳤으면 알린다(그 판에서 만든 파일이 아니면 --기준으로 3방향)
  if (!기준) {
    // 「새」도 본다: 하루 안에 남이 지운 파일을 기준 없이 다시 올리는 것일 수 있다
    const 덮을 = [...항목.values()].filter((x) => x.종류 === '바꿈' || x.종류 === '새').map((x) => x.경로);
    const 최근 = 최근공개(git, 위, 덮을);
    const 위시각 = 커밋요약(git, 위).시각;
    const 커밋별 = new Map();
    for (const [p, r] of 최근) {
      if (위시각 - r.시각 >= 24 * 3600 * 1000) continue;
      if (!커밋별.has(r.커밋)) 커밋별.set(r.커밋, { r, 파일: [] });
      커밋별.get(r.커밋).파일.push(p);
    }
    for (const { r, 파일 } of 커밋별.values()) {
      // PC 앱 공개가 고친 쪽이면 판 번호 줄은 이미 피드에 맞췄다고 덧붙인다(손으로 원고를 맞추러 가지 않게)
      const 판줄 = 판피드 && 파일.every((p) => 판맞춘.has(p)) ?` · PC 앱 판 번호 줄은 ${판피드.출처}(${판피드.피드.version})에 맞춰 두었다` : '';
      알림.push({
        경로: 파일.length === 1 ? 파일[0] : `${파일.length}개 파일`, 검사: '덮어쓰기',
        이유: `${짧게(r.커밋)}(${시각글(r.시각)} KST · ${r.제목.slice(0, 50)})가 고치거나 지운 경로를 덮는다 — 내 파일이 그 판 뒤에 만든 것이 아니면 --기준 <커밋>으로 3방향${판줄}`,
        ...(파일.length > 1 ? { 예: 파일.slice(0, 5) } : {}),
      });
    }
  }

  // 10) 되돌려 둔 변경이 원고에 남아 다시 나가는지
  걸림.push(...되돌린변경보기(git, 저장, 위, 항목, 호스트들, 옵션.되돌림풀기));

  const 목록들 = [...항목.values()].sort((a, b) => (a.경로 < b.경로 ? -1 : 1));
  return {
    위, 항목: 목록들, 건너뜀, 걸림, 알림, 토큰: 토큰기록, 검사: 검사.요약, 규칙출처: 규칙.출처,
    엇갈림: 이름엇갈림 ? 이름엇갈림.결과 : null,
    기준: 기준 ? (기준.종류 === '커밋' ? { 커밋: 기준.커밋 } : { 폴더: 기준.폴더 }) : null,
    폴더멈춤, 계획: 계획해시(목록들), 저장,
  };
}

/** Source IO → merge/deletion plan → reference/token plan → validation. Each stage owns its candidate snapshot. */
function 후보만들기(c) {
  const 원천 = 후보원천읽기(c);
  const 차이 = 후보차이계획(원천);
  const 토큰 = 후보토큰계획(차이);
  return { ...후보검사(토큰), 원고: new Map([...원천.내것].map(([p, m]) => [p, m.버퍼])) }; // ?v= 꼬리표나 남의 변경을 섞기 전에 읽은 글
}

/** 커밋에 넣을 새 blob을 사본에 쓴다(미리 보기에서는 쓰지 않는다). */
function 블롭들쓰기(git, 저장, 항목들) {
  const 쓸 = 항목들.filter((x) => x.후);
  if (!쓸.length) return;
  const 있음 = new Set(git(['cat-file', '--batch-check'], { input: `${쓸.map((x) => x.후).join('\n')}\n` }).toString('utf8')
    .split('\n').filter((l) => / blob \d+$/.test(l)).map((l) => l.split(' ')[0]));
  for (const x of 쓸) if (!있음.has(x.후)) { 블롭쓰기(git, 저장, x.버퍼); 있음.add(x.후); }
}

/** 별도 인덱스에서 커밋을 만든다(사본의 어떤 가지도 움직이지 않는다). */
function 커밋만들기(git, 위, 항목들, 메시지, 작성자) {
  const 파일 = path.join(os.tmpdir(), `synk-publish-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.index`);
  const env = { GIT_INDEX_FILE: 파일 };
  try {
    git(['read-tree', 위], { env });
    const 줄 = 항목들.map((x) => (x.후 ? `${x.모드} ${x.후}\t${x.경로}` : `0 ${영oid}\t${x.경로}`));
    git(['update-index', '-z', '--index-info'], { env, input: `${줄.join('\0')}\0` });
    const 트리 = git.글(['write-tree', '--missing-ok'], { env });
    // 지킴: 바탕과 트리의 차이가 계획과 정확히 같다
    const 바뀜 = 날차이읽기(git(['diff-tree', '-r', '--no-renames', '--no-abbrev', '-z', `${위}^{tree}`, 트리]));
    const 기대 = new Map(항목들.map((x) => [x.경로, x.후]));
    if (바뀜.length !== 기대.size || 바뀜.some((e) => !기대.has(e.경로) || 기대.get(e.경로) !== e.새)) {
      throw new 멈춤('만든 트리의 차이가 계획과 다르다 — 커밋하지 않았다', { 차이: 바뀜.map((e) => e.경로).slice(0, 10) });
    }
    const 지금 = new Date().toISOString();
    const 커밋 = git.글(['commit-tree', 트리, '-p', 위, '-F', '-'], {
      input: Buffer.from(`${메시지.replace(/\s+$/, '')}\n`, 'utf8'),
      env: { GIT_AUTHOR_NAME: 작성자.이름, GIT_AUTHOR_EMAIL: 작성자.메일, GIT_COMMITTER_NAME: 작성자.이름, GIT_COMMITTER_EMAIL: 작성자.메일, GIT_AUTHOR_DATE: 지금, GIT_COMMITTER_DATE: 지금 },
    });
    return { 트리, 커밋 };
  } finally {
    fs.rmSync(파일, { force: true });
    fs.rmSync(`${파일}.lock`, { force: true });
  }
}

function 후보폴더쓰기(폴더, 후보, git, 저장) {
  const 뿌리 = path.resolve(폴더);
  if (fs.existsSync(뿌리) && fs.readdirSync(뿌리).length) {
    // 이 도구가 전에 써 둔 후보 폴더(후보.json에 적힌 파일만 있음)면 비우고 다시 쓴다. 다른 파일이 섞였으면 멈춘다.
    let 전 = null;
    try { 전 = JSON.parse(fs.readFileSync(path.join(뿌리, '후보.json'), 'utf8')); } catch (_) { /* 우리 폴더가 아니다 */ }
    const 적힌 = new Set(전 && Array.isArray(전.항목) ? [...전.항목.map((x) => x.경로), ...Object.keys(전.앞판 || {}).map((p) => `.앞판/${p}`), '후보.json'] : []);
    const 있는 = 폴더걷기(뿌리);
    if (!전 || 있는.연결.length || 있는.파일.some((f) => !적힌.has(f))) throw new 멈춤(`--후보폴더가 비어 있지 않다(이 도구가 쓴 후보 폴더가 아니다): ${뿌리}`);
    fs.rmSync(뿌리, { recursive: true, force: true, maxRetries: 5 });
  }
  for (const x of 후보.항목) {
    if (!x.버퍼) continue;
    const f = path.join(뿌리, ...x.경로.split('/'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, x.버퍼);
  }
  // 앞 공개본 — 검수가 통째가 아니라 바뀐 곳만 읽는다(2026-10-31). 경로 → blob 번호를 적어, 공개 때 그 커밋의 그 판인지 후보검수확인이 대조한다.
  const 앞판 = {};
  for (const x of 후보.항목) {
    if (!x.버퍼 || !x.전) continue;
    const f = path.join(뿌리, '.앞판', ...x.경로.split('/'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, 블롭(git, 저장, x.전));
    앞판[x.경로] = x.전;
  }
  fs.mkdirSync(뿌리, { recursive: true });
  const 기록 = { ...검수후보(후보), 위: 후보.위, 계획: 후보.계획, 앞판 };
  fs.writeFileSync(path.join(뿌리, '후보.json'), `${JSON.stringify(기록, null, 1)}\n`);
  return 뿌리;
}

/** 원본이 아니라 병합·토큰 수정이 끝난 실제 공개 바이트를 검수에 묶는다. */
function 검수후보(후보) {
  return { 판: 1, 종류: 'synk.im', 항목: 후보.항목.map((x) => ({
    경로: x.경로, 종류: x.종류, sha256: x.버퍼 ? sha256(x.버퍼) : null,
    모드: x.버퍼 ? String(x.모드) : null,
  })).sort((a, b) => a.경로.localeCompare(b.경로)) };
}

// 2026-11-16 유호님이 배정된 작업 화면이 열릴 때까지 구를 유지하는 후속판 두 파일을 직접 승인했다. 앞선 11개 파일의 승인은 사용을 마쳤다.
// 공개 전후 지문과 파일별 이력을 함께 묶어 다른 변경과 공개 후 되돌린 판에는 쓸 수 없다.
const 포털복귀승인ID = 'owner-portal-return-20261116-6ad1aeff7057';
function 포털복귀승인(후보, 옵션, git, 위) {
  const 거절 = 사유 => ({ 통과: false, 사유: [사유] });
  if (옵션.원격주소 || 옵션.주소 || 옵션.위에 || 후보.공개전점검?.결과 !== '통과' || 후보.계획 !== '6ad1aeff7057') {
    return 거절('로그인 복구 승인은 공개 전 점검을 통과한 synk.im 운영 후보에만 쓸 수 있다');
  }
  const 앞 = new Map(후보.항목.map(x => [x.경로, x.전]));
  const 파일 = 검수후보(후보).항목.map(x => [x.경로, 앞.get(x.경로), x.종류, x.모드, x.sha256]);
  const 지문 = sha256(JSON.stringify(파일));
  if (지문 !== 'ad71e3a4fa0fd5fb1a009458085f093384d954a9e972351e7395764292b35104') {
    return 거절('작업 도착 전환 두 파일의 경로, 앞판, 종류, 모드 또는 공개 바이트가 승인과 다르다');
  }
  const 바탕 = '269749050dba9dec7c08194dacef013eb2d4fa22';
  if (위 !== 바탕 && (git.글(['merge-base', 바탕, 위]) !== 바탕 ||
      git.글(['rev-list', '--full-history', '-1', 바탕 + '..' + 위, '--', ...앞.keys()]))) {
    return 거절('승인 뒤 로그인 파일의 공개 이력이 달라져 이 승인을 다시 적용할 수 없다');
  }
  return { 통과: true, 증거: 포털복귀승인ID, 정책: { 종류: '운영자 직접 승인', 승인자: '유호', AI검수: false, 계획: 후보.계획, 지문 } };
}

/** 검수 사슬(처음 검수 → 고친 diff만 다시 본 검수 …)의 끝 후보가 최종 공개 바이트와 같아야 한다(2026-10-24 다섯 가지 ⑤).
 *  사슬 이음(해시)·고리마다 검수·끝 후보와 지금 원천 대조는 검수확인이 보고, 여기서는 끝 후보 = 최종 바이트·삭제·모드를 그대로 본다. */
async function 후보검수확인(후보, 옵션, git, 위, 로컬들 = []) {
  // 새 검수(tools/검수.mjs)는 막는 관문이 아니다. 깨지는 시험으로 확인한 흠이 고치지 않은 채 그대로 나갈 때만 멈추고, 어떤 검수를 거쳤는지는 도구가 커밋 글에 적는다.
  if (!옵션.검수 || 옵션.검수없이) {
    const { 나가기전, 열린흠글 } = await import('./lib/검수기록.mjs');
    // 나갈 글과 그것을 지은 원고를 함께 본다. 도구가 ?v= 꼬리표를 고쳐 넣거나 남의 변경을 섞으면 나갈 글은 검수한 판과 달라진다. 점검하는 사이 다시 저장한 원고는 이번에 나가지 않으니 보지 않는다
    const r = 나가기전(path.resolve(__dirname, '..'), 로컬들.flatMap((파일, i) => (파일 ? [후보.항목[i].버퍼, 후보.원고?.get(후보.항목[i].경로)].filter((x) => x !== undefined).map((내용) => ({ 파일, 내용 })) : [])));
    return r.열림.length ? { 통과: false, 사유: [열린흠글(r.열림)] } : { 통과: true, 줄: r.줄 };
  }
  if (옵션.검수 === 포털복귀승인ID) return 포털복귀승인(후보, 옵션, git, 위);
  const { 검수확인, 보이는이름 } = await import('./검수묶음.mjs');
  const r = await 검수확인(옵션.검수, { 저장소: 옵션.검수저장소 });
  // 사유는 멈춤 이유로 사람에게 보인다 — Gemini 검수자의 옛 키 이름을 보이는 이름(카본)으로 바꿔 넘긴다(11-16)
  if (!r.통과) return { 통과: false, 사유: (r.사유 || ['검수 증거 확인 실패']).map(보이는이름) };
  // 검수자는 앞 공개본과 달라진 곳만 읽었다 — 그 앞 판이 지금 올릴 커밋 바로 앞의 공개본이어야 검수가 실제 변경을 본 것이다(2026-10-31).
  // 옛 커밋의 판과 맞춰 두면 그사이 바뀐 공개본을 되돌리는 후보가 「달라진 곳 없음」으로 보이므로, 최종 바이트를 보는 이 자리에서 위 커밋과 견준다.
  const 앞 = r.증명?.후보앞판;
  if (앞) {
    const 트리 = 트리읽기(git, 위), 다름 = Object.entries(앞.항목).filter(([경로, 번호]) => 트리.get(경로)?.oid !== 번호).map(([경로]) => 경로);
    if (다름.length) return { 통과: false, 사유: [`검수가 견준 앞 공개본이 지금 공개본과 다르다: ${다름.join(', ')} — 공개 도구의 --후보폴더로 후보를 다시 만들어 처음부터 검수한다`] };
  }
  // 공개 경로가 운영자 전용인지 보증하는 매핑이 없다. 호출자가 붙인 이름으로 공개 화면을 제외하지 않는다.
  if (r.증명?.정책?.예외?.종류 === '내부') return { 통과: false, 사유: ['synk.im 공개 후보에는 내부 예외를 적용할 수 없다 — 해당 후보의 필수 검수를 받는다'] };
  const 기준전용 = 후보.항목.length && 후보.항목.every(x => /^\.github\/site-check\/baseline\/.+\.(?:json|png|jpe?g|webp)$/i.test(x.경로));
  const 개인화생성물 = r.증명?.정책?.담당예외?.taskId === 'atlas-personalization-20261029';
  const { PC백엔드경로, PC백엔드대조, PC원천 } = await import('./lib/PC백엔드후보.mjs');
  const pc = PC백엔드경로(후보.항목);
  if (pc !== (r.증명?.정책?.PC백엔드 === true)) return { 통과: false, 사유: ['PC 동결 경로와 검수 정책이 맞지 않는다'] };
  if (r.증명?.정책?.종류 !== (기준전용 || 개인화생성물 || pc ? '백엔드' : '화면')) return { 통과: false, 사유: ['공개 대상과 검수 정책 종류가 맞지 않는다'] };
  const 증거 = r.증명 && r.증명.배포후보;
  if (!증거 || 증거.판 !== 1 || 증거.종류 !== 'synk.im' || !Array.isArray(증거.항목)) return { 통과: false, 사유: ['synk.im 최종 후보를 묶은 검수 증거가 없다'] };
  const 정렬 = xs => xs.map(x => ({ 경로: x.경로, 종류: x.종류, sha256: x.sha256, 모드: x.모드 })).sort((a, b) => a.경로.localeCompare(b.경로));
  const 사슬 = Array.isArray(r.증명.사슬) ? r.증명.사슬 : null, 끝이름 = 사슬 ? 사슬.at(-1) : path.basename(String(옵션.검수));
  if (JSON.stringify(정렬(증거.항목)) !== JSON.stringify(검수후보(후보).항목)) {
    return { 통과: false, 사유: [`검수한 공개 후보${사슬 ? `(사슬 끝 ${끝이름})` : ''}와 최종 바이트·삭제·파일 모드가 다르다 — 바뀐 부분만 다시 검수한다: 미리 보기에 새 --후보폴더를 주고 node tools/검수묶음.mjs 다시 <새 이름> --앞 ${끝이름} --배포후보 <새 후보폴더> → --검수 <새 이름>`] };
  }
  if (pc) {
    const { 맞춘내용 } = await import('./lib/검수증명.mjs');
    const 항목 = new Map(후보.항목.map(f => [f.경로, f])), 트리 = 트리읽기(git, 위);
    try {
      if (r.증명.정책.예외 || !앞) throw new Error('PC 백엔드 검수의 앞판·일반 정책이 없다');
      for (const f of 후보.항목.filter(f => f.전)) {
        if (앞.항목[f.경로] !== f.전 || 트리.get(f.경로)?.모드 !== '100644') throw new Error('PC 후보의 앞판·모드 불일치: ' + f.경로);
      }
      PC백엔드대조({ items: 검수후보(후보).항목,
        before: p => 항목.get(p)?.전 ? 블롭(git, 후보.저장, 항목.get(p).전) : null,
        after: p => 항목.get(p).버퍼, reviewed: r.증명.최종파일, normalized: b => 맞춘내용(b).바이트,
        tree() {
          const 바탕 = [...트리].filter(([p]) => p.startsWith(PC원천));
          if (바탕.some(([, f]) => f.모드 !== '100644')) throw new Error('PC 동결 원천에 일반 파일 이외의 모드가 있다');
          블롭읽기(git, 후보.저장, 바탕.map(([, f]) => f.oid));
          const 파일 = new Map(바탕.map(([p, f]) => [p.slice(PC원천.length), 블롭(git, 후보.저장, f.oid)]));
          for (const [p, f] of 항목) if (p.startsWith(PC원천)) 파일.set(p.slice(PC원천.length), f.버퍼);
          return 파일;
        },
      });
    } catch (e) { return { 통과: false, 사유: ['PC 백엔드 공개 후보 대조 실패: ' + e.message] }; }
  }
  return { 통과: true, 증거: 옵션.검수, 정책: r.증명.정책, ...(사슬 ? { 사슬 } : {}) };
}

// ── 공개 전 점검(4-1) ───────────────────────────────────────────────────────

/**
 * 공개 전 점검의 정적 서버가 쓰는 blob 읽개 — git cat-file --batch 하나를 띄워 두고 차례로 읽는다(요청마다 git을 새로 띄우면
 * 그림이 많은 쪽에서 몇 초씩 이벤트 고리가 멈춘다). 사본에 없는 blob(부분 클론)은 null — 받을지는 부르는 쪽이 정한다.
 * 처음 읽을 때 띄우고(읽을 쪽이 없으면 띄우지 않는다), 닫기()는 그 git이 끝날 때까지 기다린다(2초 안에 안 끝나면 끝낸다).
 * 🔴 11-08 실측: stdin.end()만 하고 돌아가면 뒤이은 동기 git 일(spawnSync)이 이벤트 고리를 막는 동안 그 끝이 git에 닿지 않는다 —
 *   4초 동안 cat-file이 7번 다 살아 있었다. `-C <사본>` 자리를 쥔 채라 Windows에서 그 폴더를 바로 옮기거나 지우지 못한다(EBUSY 재현).
 */
function 차례읽개(git) {
  let 아이 = null, 끝남 = null;
  const 줄 = [];
  let 조각 = [], 길이 = 0, 머리 = null, 끊김 = null;
  const 끊기 = (e) => { if (끊김) return; 끊김 = e; for (const w of 줄.splice(0)) w.아니다(e); };
  const 모음 = () => { if (조각.length > 1) 조각 = [Buffer.concat(조각, 길이)]; return 조각[0] || Buffer.alloc(0); };
  const 자르기 = (b, n) => { const 남음 = b.subarray(n); 조각 = 남음.length ? [남음] : []; 길이 = 남음.length; };
  const 띄우기 = () => {
    아이 = spawn('git', ['-C', git.폴더, 'cat-file', '--batch'], { env: 기본환경(), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    끝남 = new Promise((r) => { 아이.once('exit', r); 아이.once('error', r); });
    아이.on('error', 끊기);
    아이.on('exit', () => 끊기(new Error('git cat-file이 끝났다')));
    아이.stdin.on('error', 끊기);
    아이.stdout.on('data', (d) => {
      조각.push(d);
      길이 += d.length;
      while (줄.length) {
        if (!머리) {
          const b = 모음();
          const 끝 = b.indexOf(0x0a);
          if (끝 < 0) return;
          const 글 = b.subarray(0, 끝).toString('utf8');
          자르기(b, 끝 + 1);
          if (/ missing$/.test(글)) { 줄.shift().맞다(null); continue; }
          const m = /^[0-9a-f]+ \w+ (\d+)$/.exec(글);
          if (!m) { 끊기(new Error(`git cat-file 머리를 못 읽었다: ${글.slice(0, 80)}`)); return; }
          머리 = { 크기: Number(m[1]) };
        }
        if (길이 < 머리.크기 + 1) return; // 큰 blob은 다 올 때까지 이어 붙이지 않고 기다린다
        const b = 모음();
        const 몸 = Buffer.from(b.subarray(0, 머리.크기));
        자르기(b, 머리.크기 + 1);
        머리 = null;
        줄.shift().맞다(몸);
      }
    });
  };
  return {
    읽기(oid) {
      if (끊김) return Promise.reject(끊김);
      if (!아이) 띄우기();
      return new Promise((맞다, 아니다) => { 줄.push({ 맞다, 아니다 }); 아이.stdin.write(`${oid}\n`); });
    },
    async 닫기() {
      if (!아이) return;
      끊기(new Error('읽개를 닫았다')); // 아직 답을 기다리는 읽기가 있으면 그 자리에서 거절한다
      try { 아이.stdin.end(); } catch (_) { /* 이미 닫힘 */ }
      let 시계;
      const 기다림 = (ms, 값) => new Promise((r) => { clearTimeout(시계); 시계 = setTimeout(() => r(값), ms); });
      if (await Promise.race([끝남, 기다림(2000, '늦음')]) === '늦음') {
        try { 아이.kill(); } catch (_) { /* 이미 끝남 */ }
        await Promise.race([끝남, 기다림(2000, '늦음')]);
      }
      clearTimeout(시계);
    },
  };
}

/** 사본에 없으면 공개 전 점검에서 받지 않는 큰 영상 · 소리(점검에 필요 없고 수백 MB일 수 있다 — 서버는 404로 두고 알린다) */
const 큰미디어 = /\.(mp4|m4v|mov|webm|m4a|mp3|wav|ogg|opus|flac)$/i;

/**
 * 4-1. 후보(최종 바이트)와 앞 공개본(위 커밋의 트리)을 로컬에서 띄워 바뀐 쪽을 잰다 — lib/공개전점검.js.
 * 반환 {결과, 쪽, 빠짐, 걸림, 알림, 초, …}. 시험은 옵션._쪽재기(크롬 대신) · 옵션._브라우저열기(크롬 열기)를 바꿔 끼운다.
 */
async function 공개전점검하기(git, 후보, 옵션) {
  const 트리 = 트리읽기(git, 후보.위);
  const 항목 = new Map(후보.항목.map((x) => [x.경로, x]));
  const 저장 = 후보.저장 || new Map();
  const 받음 = new Map();
  let 받은바이트 = 0;
  const 읽개 = 차례읽개(git);
  const 공개읽기 = async (p) => {
    const v = 트리.get(p);
    if (!v) return null;
    if (저장.has(v.oid)) return 저장.get(v.oid);
    if (받음.has(v.oid)) return 받음.get(v.oid);
    let b = await 읽개.읽기(v.oid);
    if (!b) {
      if (큰미디어.test(p)) return { 못실음: '사본에 없는 큰 영상 · 소리' };
      try { b = 블롭(git, new Map(), v.oid); } catch (e) { return { 못실음: `blob을 받지 못했다 — ${e.message}` }; }
    }
    // 두 서버가 같은 blob을 부르니 한 번만 읽는다(점검 한 번에 512MB까지)
    if (받은바이트 + b.length <= 512 * 1024 * 1024) { 받음.set(v.oid, b); 받은바이트 += b.length; }
    return b;
  };
  const 후보읽기 = async (p) => (항목.has(p) ? 항목.get(p).버퍼 || null : 공개읽기(p));
  const 후보있나 = (p) => (항목.has(p) ? Boolean(항목.get(p).버퍼) : 트리.has(p));
  try {
    return await 공개전점검.점검하기({
      항목들: 후보.항목, 후보읽기, 공개읽기, 후보있나,
      건너뜀: 옵션.공개전점검건너뜀 ? String(옵션.공개전점검건너뜀).trim() : null,
      재기: 옵션._쪽재기 || null, 브라우저열기: 옵션._브라우저열기 || undefined,
      알리기: 옵션.알리기 || (() => {}), 시간: 옵션._점검시간 || {},
    });
  } finally {
    await 읽개.닫기(); // git이 끝난 뒤에 돌아간다 — 그 사본 폴더를 쥔 채 커밋 · push(동기) · 시험 정리로 넘어가지 않게
  }
}

// ── 공개 주소 받기 ──────────────────────────────────────────────────────────

const 주소로 = (바탕, p) => `${바탕.replace(/\/$/, '')}/${p.split('/').map(encodeURIComponent).join('/')}`;

/** curl로 받는다(Node fetch가 synk.im 인증서를 거절한 적이 있다). 반환 {상태, 버퍼, 머리} */
function curl받기(주소, { 몸 = true, 캐시없이 = true, 시간 = 180 } = {}) {
  return new Promise((resolve) => {
    const 임시 = path.join(os.tmpdir(), `synk-publish-get-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
    const args = ['-sS', '-L', '--max-time', String(시간), '-o', 몸 ? `${임시}.body` : (process.platform === 'win32' ? 'NUL' : '/dev/null'), '-D', `${임시}.head`, '-w', '%{http_code}'];
    if (!몸) args.push('-I');
    if (캐시없이) args.push('-H', 'Cache-Control: no-cache', '-H', 'Pragma: no-cache');
    args.push(주소);
    const child = spawn('curl', args, { windowsHide: true });
    let 출력 = '', 오류 = '';
    child.stdout.on('data', (d) => { 출력 += d; });
    child.stderr.on('data', (d) => { 오류 += d; });
    child.on('error', (e) => resolve({ 상태: 0, 오류: e.message }));
    child.on('close', () => {
      const 상태 = Number(출력.trim().slice(-3)) || 0;
      let 버퍼 = null, 머리 = '';
      try { if (몸) 버퍼 = fs.readFileSync(`${임시}.body`); } catch (_) { 버퍼 = 몸 ? Buffer.alloc(0) : null; }
      try { 머리 = fs.readFileSync(`${임시}.head`, 'latin1'); } catch (_) { /* 없음 */ }
      fs.rmSync(`${임시}.body`, { force: true });
      fs.rmSync(`${임시}.head`, { force: true });
      resolve({ 상태, 버퍼, 머리, ...(오류.trim() ? { 오류: 오류.trim().slice(0, 200) } : {}) });
    });
  });
}

const 머리값 = (머리, 이름) => {
  const 묶음 = 머리.split(/\r?\n\r?\n/).filter((x) => x.trim());
  const 끝 = 묶음[묶음.length - 1] || '';
  const m = new RegExp(`^${이름}:\\s*(.*)$`, 'im').exec(끝);
  return m ? m[1].trim() : null;
};

async function 풀어서(일들, 동시, 하기) {
  const 결과 = new Array(일들.length);
  let 다음 = 0;
  await Promise.all(Array.from({ length: Math.min(동시, 일들.length) }, async () => {
    while (다음 < 일들.length) { const i = 다음++; 결과[i] = await 하기(일들[i], i); }
  }));
  return 결과;
}

/**
 * 공개 주소 바이트 대조. 대상: [{경로, oid(git blob id)|null(지움), 크기|null}]. 받은 바이트의 git blob id가 커밋의 blob과 같아야 한다
 * (그래서 확인할 때 큰 blob을 사본에 받지 않아도 된다). 다 같아지거나 기한이 지날 때까지 다시 받는다.
 * 크기를 아는 큰 파일은 먼저 Content-Length를 보고 크기가 맞을 때만 몸을 받는다.
 */
async function 바이트대조(대상, { 주소 = 기본주소, 기다림ms = 12 * 60 * 1000, 간격ms = 20000, 받기 = curl받기, 알리기 = () => {} } = {}) {
  const 남은 = new Map(대상.map((x) => [x.경로, x]));
  const 마지막 = new Map();
  const 시작 = Date.now();
  for (let 바퀴 = 1; ; 바퀴++) {
    await 풀어서([...남은.values()], 6, async (x) => {
      const u = `${주소로(주소, x.경로)}?probe=${crypto.randomBytes(6).toString('hex')}`;
      if (x.oid && x.크기 > 8 * 1024 * 1024) {
        const h = await 받기(u, { 몸: false });
        const 길이 = Number(머리값(h.머리 || '', 'content-length'));
        if (h.상태 !== 200 || (길이 && 길이 !== x.크기)) { 마지막.set(x.경로, { 상태: h.상태, 크기: 길이 || null }); return; }
      }
      // 공개 직후 CDN이 비면 원본에서 초당 200KB쯤 온다 — 큰 파일은 크기에 맞춰 기다린다(크기를 모르면 10분)
      const r = await 받기(u, { 시간: x.크기 ? Math.max(180, Math.ceil(x.크기 / (100 * 1024)) + 60) : 600 });
      const 같음 = x.oid ? r.상태 === 200 && 블롭id(r.버퍼 || Buffer.alloc(0)) === x.oid : r.상태 === 404;
      if (같음) 남은.delete(x.경로);
      else 마지막.set(x.경로, { 상태: r.상태, 크기: r.버퍼 ? r.버퍼.length : null, ...(r.오류 ? { 오류: r.오류 } : {}) });
    });
    알리기(`${new Date().toISOString().slice(11, 19)} 같음 ${대상.length - 남은.size}/${대상.length}`);
    if (!남은.size) return { 통과: true, 같음: 대상.length, 전체: 대상.length, 바퀴, 초: Math.round((Date.now() - 시작) / 1000) };
    if (Date.now() - 시작 + 간격ms > 기다림ms) {
      return {
        통과: false, 같음: 대상.length - 남은.size, 전체: 대상.length, 바퀴, 초: Math.round((Date.now() - 시작) / 1000),
        다름: [...남은.values()].map((x) => ({ 경로: x.경로, 기대: x.oid ? `200 · blob ${짧게(x.oid)}${x.크기 != null ? ` · ${x.크기}바이트` : ''}` : '404', ...마지막.get(x.경로) })),
      };
    }
    await 잠깐(간격ms);
  }
}

// ── 배포 점검(GitHub Actions) ──────────────────────────────────────────────

function gh실행(args) {
  const r = spawnSync('gh', args, { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new 멈춤(`gh를 못 돌렸다 — ${r.error.message}`);
  if (r.status !== 0) throw new 멈춤(`gh ${args.slice(0, 3).join(' ')} 실패 — ${String(r.stderr).trim().slice(0, 300)}`);
  return r.stdout;
}

/**
 * 내 커밋(또는 그 뒤 커밋)의 배포 점검 결과를 기다린다. 대기 중 교체된 경우에는 내 커밋을 품은 다음 실행을 본다.
 * 내 커밋을 품은 실행 하나라도 성공으로 끝나면 통과. 아직 도는 실행이 없고 가장 늦은 실행이 실패로 끝났으면 실패
 * (--재실행이고 바이트 대조가 통과했으면 실패 작업만 한 번 다시 돌리고 그 시도를 기다린다).
 * 반환 {결과: '통과'|'실패'|'기다림 끝'|'못 찾음', 실행, 커밋, 실패단계, 재실행}
 */
async function 점검기다리기(git, 커밋, { 저장소이름 = 기본저장소이름, 기다림ms = 기본점검기다림분 * 60 * 1000, 간격ms = 30000, 재실행 = false, 바이트통과 = false, gh = gh실행, 알리기 = () => {} } = {}) {
  const 시작 = Date.now();
  let 다시돌림 = null; // {실행, 시도}
  let 받은때 = 0;
  const 있나 = (sha) => git.돌리기(['cat-file', '-e', `${sha}^{commit}`], { 허용: null }).status === 0;
  for (;;) {
    let 실행들;
    try {
      실행들 = JSON.parse(gh(['run', 'list', '-R', 저장소이름, '--workflow', 'site-check.yml', '-L', '30', '--json', 'databaseId,headSha,status,conclusion,createdAt,url,attempt']));
    } catch (e) {
      return { 결과: '못 찾음', 이유: e.이유 || e.message };
    }
    // 내 커밋을 품은 실행만: 그 커밋이거나 그 뒤 커밋(사본에 아직 없으면 한 번 받아 본다)
    if (실행들.some((r) => r.headSha !== 커밋 && !있나(r.headSha)) && Date.now() - 받은때 > 60000) {
      try { await 받아오기(git); } catch (_) { /* 다음 바퀴에 */ }
      받은때 = Date.now();
    }
    const 품은 = 실행들.filter((r) => r.headSha === 커밋 || (있나(r.headSha) && 조상인가(git, 커밋, r.headSha)))
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
    // 다시 돌린 실행은 새 시도가 끝나야 끝난 것으로 본다
    const 끝남 = (r) => r.status === 'completed' && !(다시돌림 && r.databaseId === 다시돌림.실행 && Number(r.attempt || 0) <= 다시돌림.시도);
    const 성공 = 품은.filter((r) => 끝남(r) && r.conclusion === 'success').pop();
    if (성공) {
      return { 결과: '통과', 실행: 성공.databaseId, 주소: 성공.url, 커밋: 성공.headSha, ...(성공.headSha !== 커밋 ? { 뒤커밋: true } : {}), ...(다시돌림 ? { 재실행: 다시돌림.실행 } : {}) };
    }
    const 산 = 품은.filter((r) => !(끝남(r) && ['cancelled', 'skipped'].includes(r.conclusion)));
    const 대상 = 산[산.length - 1] || null;
    const 도는중 = 산.some((r) => !끝남(r));
    if (대상 && 끝남(대상) && !도는중) {
      const 실패단계 = 실패단계읽기(gh, 저장소이름, 대상.databaseId);
      if (재실행 && !다시돌림 && 바이트통과) {
        try {
          gh(['run', 'rerun', String(대상.databaseId), '-R', 저장소이름, '--failed']);
        } catch (e) {
          return { 결과: '실패', 실행: 대상.databaseId, 주소: 대상.url, 커밋: 대상.headSha, 결론: 대상.conclusion, 실패단계, 재실행오류: e.이유 || e.message };
        }
        다시돌림 = { 실행: 대상.databaseId, 시도: Number(대상.attempt || 1) };
        알리기(`배포 점검 ${대상.databaseId} 실패(${실패단계.join(', ') || '단계 모름'}) — 실패 작업을 한 번 다시 돌린다`);
        await 잠깐(간격ms);
        continue;
      }
      return { 결과: '실패', 실행: 대상.databaseId, 주소: 대상.url, 커밋: 대상.headSha, 결론: 대상.conclusion, 실패단계, ...(다시돌림 ? { 재실행: 다시돌림.실행 } : {}) };
    }
    if (Date.now() - 시작 + 간격ms > 기다림ms) {
      return {
        결과: 품은.length ? '기다림 끝' : '못 찾음',
        이유: 품은.length ? '아직 끝나지 않았다' : '내 커밋을 품은 배포 점검 실행이 없다',
        실행: 대상 ? 대상.databaseId : null, 상태: 대상 ? `${대상.status}/${대상.conclusion || '-'}` : null,
      };
    }
    알리기(`배포 점검 ${대상 ? `${대상.databaseId} ${대상.status}` : '실행 기다림'}`);
    await 잠깐(간격ms);
  }
}

function 실패단계읽기(gh, 저장소이름, 실행) {
  try {
    const j = JSON.parse(gh(['run', 'view', String(실행), '-R', 저장소이름, '--json', 'jobs']));
    return (j.jobs || []).flatMap((job) => (job.steps || []).filter((s) => s.conclusion === 'failure').map((s) => s.name));
  } catch (_) {
    return [];
  }
}

/** gh run download로 아티팩트 하나를 폴더에 받는다. 못 받으면 false — 까닭(gh 오류)은 실패.이유에 남긴다. */
function 아티팩트받기(gh, 저장소이름, 실행, 이름, 폴더, 실패 = {}) {
  try {
    gh(['run', 'download', String(실행), '-R', 저장소이름, '-n', 이름, '-D', 폴더]);
    return true;
  } catch (e) {
    실패.이유 = e.이유 || e.message;
    return false;
  }
}

/**
 * 배포 점검이 남긴 결과 JSON(아티팩트 site-check-result, 10-21 6단계)에서 기준 이미지·접근성 부분을 읽는다.
 * 못 받으면 null — 점검 통과·실패 판정과는 상관없다(6단계 전의 점검·아티팩트 만료·gh 오류).
 */
function 점검결과받기(gh, 저장소이름, 실행) {
  if (!실행) return null;
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-site-result-'));
  try {
    if (!아티팩트받기(gh, 저장소이름, 실행, 'site-check-result', 방)) return null;
    const 파일 = path.join(방, 'result.json');
    if (!fs.existsSync(파일)) return null;
    const j = JSON.parse(fs.readFileSync(파일, 'utf8'));
    return { 실행, 기준이미지: j.visual || null, 접근성: j.a11y || null };
  } catch (_) {
    return null;
  } finally {
    fs.rmSync(방, { recursive: true, force: true, maxRetries: 3 });
  }
}

// ── Pages 배포 유실(2026-11-10) ─────────────────────────────────────────────
// 11-04부터 커밋별 첫 배포의 약 7%를 GitHub 쪽에서 잃는다(자료 docs/_ops/qa/pages-배포유실-20261110, 결정 11-10).
// Pages 배포 ID가 커밋 해시라 같은 커밋을 다시 돌리면 사라진 배포를 다시 부를 뿐이고(9번 모두 실패), 새 커밋이 나가야 한다.
// 11-11: 멈춤 꼴에도 빈 커밋을 걸고, 연달아 유실에는 간격을 둔다(결정 11-11 · 현장 노트 「syncing_files」 절 11-11 덧붙임).

const 페이지흐름 = 'pages-build-deployment';
/** 다시 건 빈 커밋의 제목 머리 — 머리 커밋 제목이 이것으로 시작하면 그 배포의 유실은 「연달아 유실」이다 */
const 다시걸기제목 = 'Pages 다시 걸기 — ';
/** 빈 커밋으로 새 배포를 거는 꼴 */
const 유실꼴 = new Set(['빈칸', '멈춤']);
/** 연달아 유실에서 앞 유실이 끝난 뒤 다시 걸기까지 두는 간격(분, --유실간격) */
const 기본유실간격분 = 15;

/**
 * Pages(pages build and deployment) deploy 작업 로그 → 꼴. 로그 줄은 `<시각> Current status: <값>` 꼴이다(11-10 실측).
 *  성공 — `Reported success!`
 *  겹침 — `… due to in progress deployment`(400): 앞 배포가 끝난 뒤 같은 커밋을 다시 돌리면 나간다
 *  빈칸 — `Current status: ` 뒤가 빈 줄. 첫 시도는 syncing_files를 10분 되풀이하다 시간 초과 직전에 한 줄, 같은 커밋으로 다시 건 회차는
 *         처음부터 빈칸이다 — 배포 유실, 새 커밋이 나가야 한다
 *  멈춤 — 빈칸 없이 `Timeout reached`(syncing_files · updating_pages에서 10분): 첫 시도의 빈칸과 같은 일로 보인다(시간 초과 직전
 *         마지막 확인에 빈 줄이 찍혔는지만 다르다). deploy가 그 배포를 스스로 취소한다(`Canceled deployment with ID`). 같은 실행
 *         재시도는 3번 중 2번 통했다 — 도구는 빈칸과 같이 새 커밋으로 건다
 *  취소 — 빈칸 · 시간 초과 없이 취소(뒤 push · 손으로 취소)
 */
function 배포로그꼴(로그) {
  const 글 = String(로그 || '');
  if (/Reported success!/.test(글)) return '성공';
  if (/in progress deployment/i.test(글)) return '겹침';
  if (/Current status:[ \t]*\r?$/m.test(글)) return '빈칸';
  if (/Timeout reached, aborting!/.test(글)) return '멈춤';
  if (/Canceled deployment|Canceling Pages deployment|Deployment cancelled/.test(글)) return '취소';
  return '모름';
}

/**
 * 지금 main 머리(내 커밋을 품은 커밋 — Pages는 main 머리를 내준다)의 Pages 실행을 한 번 본다. 반환 {꼴, 커밋(머리), 실행, 시도, 주소, 이유}
 *  꼴: 끝난 실행 — 성공 · 빈칸 · 멈춤 · 겹침 · 취소 · 빌드 실패 · 모름(deploy 로그를 읽어 가른다) / 안 끝난 실행 — 도는 중 · 러너 줄 /
 *      실행 없음 · main에 없음
 *  deploy 로그로 가른 꼴에는 끝난때(deploy 작업이 끝난 시각, 없으면 실행의 updatedAt)를 붙인다 — 연달아 유실의 간격을 여기서부터 잰다
 */
async function 배포한번보기(git, 커밋, { 저장소이름, gh }) {
  let 머리;
  try { 머리 = await 받아오기(git); } catch (e) { return { 꼴: '모름', 이유: `fetch 실패 — ${e.이유 || e.message}` }; }
  if (!조상인가(git, 커밋, 머리)) return { 꼴: 'main에 없음', 커밋: 머리 };
  let 실행들;
  try {
    실행들 = JSON.parse(gh(['run', 'list', '-R', 저장소이름, '--workflow', 페이지흐름, '-L', '20', '--json', 'databaseId,headSha,status,conclusion,createdAt,updatedAt,url,attempt']));
  } catch (e) {
    return { 꼴: '모름', 커밋: 머리, 이유: `Pages 실행 목록을 못 읽었다 — ${e.이유 || e.message}` };
  }
  // 같은 커밋에 실행이 여럿이면(POST pages/builds) 가장 늦은 것. 다시 돌린 시도는 같은 실행의 attempt다.
  const 이것 = (Array.isArray(실행들) ? 실행들 : []).filter((r) => r.headSha === 머리)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0)).pop();
  if (!이것) return { 꼴: '실행 없음', 커밋: 머리 };
  const 바탕 = { 커밋: 머리, 실행: 이것.databaseId, 시도: Number(이것.attempt || 1), 주소: 이것.url || null };
  if (이것.status === 'completed' && 이것.conclusion === 'success') return { ...바탕, 꼴: '성공' };
  let 작업들;
  try {
    작업들 = JSON.parse(gh(['api', `repos/${저장소이름}/actions/runs/${이것.databaseId}/jobs`])).jobs || [];
  } catch (e) {
    return { ...바탕, 꼴: 이것.status === 'completed' ? '모름' : '도는 중', 이유: `작업 목록을 못 읽었다 — ${e.이유 || e.message}` };
  }
  if (이것.status !== 'completed') return { ...바탕, 꼴: 작업들.some((j) => j.status === 'in_progress') ? '도는 중' : '러너 줄' };
  const 배포 = 작업들.find((j) => j.name === 'deploy');
  if (!배포 || 배포.conclusion === 'skipped') return { ...바탕, 꼴: '빌드 실패', 이유: `실행 결론 ${이것.conclusion || '-'} · deploy 작업 ${배포 ? '건너뜀' : '없음'}` };
  if (배포.conclusion === 'success') return { ...바탕, 꼴: '성공' };
  let 로그;
  try {
    로그 = gh(['api', `repos/${저장소이름}/actions/jobs/${배포.id}/logs`]);
  } catch (e) {
    return { ...바탕, 꼴: '모름', 이유: `deploy 로그를 못 읽었다 — ${e.이유 || e.message}` };
  }
  const 꼴 = 배포로그꼴(로그);
  const 끝난때 = 배포.completed_at || 이것.updatedAt || null;
  return { ...바탕, 꼴, ...(끝난때 ? { 끝난때 } : {}), ...(꼴 === '모름' ? { 이유: `deploy 작업 ${배포.conclusion || 배포.status} — 아는 꼴이 아니다` } : {}) };
}

/**
 * Pages 실행이 끝날 때까지(기다림ms 안에서) 보고 꼴을 돌려준다. 도는 중이면 기다리고(deploy는 10분이면 스스로 끝난다), 러너를 못 잡은 실행은
 * 세 번 잇따라 보이면 그만 기다린다(build가 끝나고 deploy가 러너를 잡는 몇 초를 러너 줄로 읽지 않게). 기다린 끝에 본 꼴이면 기다린초를 붙인다.
 */
async function 배포살피기(git, 커밋, { 저장소이름 = 기본저장소이름, gh = gh실행, 기다림ms = 0, 간격ms = 30000, 알리기 = () => {} } = {}) {
  const 시작 = Date.now();
  let 줄 = 0;
  for (let 바퀴 = 1; ; 바퀴++) {
    const s = await 배포한번보기(git, 커밋, { 저장소이름, gh });
    줄 = s.꼴 === '러너 줄' ? 줄 + 1 : 0;
    const 안끝남 = s.꼴 === '도는 중' || (s.꼴 === '러너 줄' && 줄 < 3);
    if (!안끝남 || Date.now() - 시작 + 간격ms > 기다림ms) return { ...s, ...(바퀴 > 1 ? { 기다린초: Math.round((Date.now() - 시작) / 1000) } : {}) };
    알리기(`Pages 실행 ${s.실행} ${s.꼴} — 끝나면 배포 꼴을 본다`);
    await 잠깐(간격ms);
  }
}

/**
 * 빈칸 · 멈춤 꼴로 나가지 못한 배포를 새 커밋으로 다시 건다. 올리기와 같은 안전한 push 길: fetch → main 머리가 아직 그 커밋인가 → 그 트리
 * 그대로 빈 커밋(commit-tree, 내용 같음) → 강제 없는 push. 머리가 그새 움직였거나 push가 남의 새 커밋에 거절되면 걸지 않는다(그 커밋이 새
 * 배포를 건다). 제목은 「Pages 다시 걸기 — <커밋> 배포 유실」(멈춤 꼴은 「… 배포 멈춤」) — 머리(다시걸기제목)로 연달아 유실을 알아본다.
 * 반환 {결과: '올림'|'안 함'|'남이 올림'|'실패', 커밋(빈 커밋), 제목, 위(나가지 못한 배포의 커밋), 이유}
 */
async function 빈커밋걸기(git, 유실, 옵션) {
  const 위 = 유실.커밋;
  try {
    const 머리 = await 받아오기(git);
    if (머리 !== 위) return { 결과: '안 함', 위, 머리, 이유: `main 머리가 그새 ${짧게(머리)}로 움직였다 — 그 커밋의 배포를 기다린다` };
    const 작성자 = 옵션.작성자 || 기본작성자;
    const 지금 = new Date().toISOString();
    const 제목 = `${다시걸기제목}${짧게(위)} 배포 ${유실.꼴 === '멈춤' ? '멈춤' : '유실'}`;
    const 메시지 = [제목, '', ...(유실.꼴 === '멈춤' ? [
      `pages build and deployment 실행 ${유실.실행}이 ${위}의 배포를 내보내지 못했다(빈칸 없이 syncing_files · updating_pages에서 시간 초과 — GitHub 쪽 멈춤, deploy가 그 배포를 스스로 취소했다).`,
      '같은 실행을 다시 돌리는 대신 내용이 같은 빈 커밋으로 새 배포를 건다(강제 없는 push — main 머리가 그새 움직였으면 걸리지 않는다).',
    ] : [
      `pages build and deployment 실행 ${유실.실행}이 ${위}의 배포를 잃었다(syncing_files 뒤 상태가 빈 채 시간 초과 — GitHub 쪽 유실).`,
      'Pages 배포 ID가 커밋 해시라 같은 커밋은 다시 돌려도 나가지 않아, 내용이 같은 빈 커밋으로 새 배포를 건다.',
    ])].join('\n');
    const 빈 = git.글(['commit-tree', `${위}^{tree}`, '-p', 위, '-F', '-'], {
      input: Buffer.from(`${메시지}\n`, 'utf8'),
      env: { GIT_AUTHOR_NAME: 작성자.이름, GIT_AUTHOR_EMAIL: 작성자.메일, GIT_COMMITTER_NAME: 작성자.이름, GIT_COMMITTER_EMAIL: 작성자.메일, GIT_AUTHOR_DATE: 지금, GIT_COMMITTER_DATE: 지금 },
    });
    if (옵션._다시걸기전) await 옵션._다시걸기전();
    const p = git.돌리기(['push', '--porcelain', 'origin', `${빈}:refs/heads/main`], { 허용: null });
    const 출력 = `${p.stdout}\n${p.stderr}`;
    if (p.status !== 0) {
      if (/non-fast-forward|fetch first|\[rejected\]|stale info/.test(출력)) {
        try { await 받아오기(git); } catch (_) { /* 다음 대조 · 점검이 다시 받는다 */ } // 다음 대조가 남의 새 머리 판으로 고르게
        return { 결과: '남이 올림', 위, 이유: 'push 직전에 남이 새 커밋을 올렸다 — 그 커밋이 새 배포를 건다' };
      }
      return { 결과: '실패', 위, 이유: `push가 거절됐다 — ${출력.trim().split('\n').slice(-3).join(' / ')}` };
    }
    try { await 받아오기(git); } catch (_) { /* 다음 대조 · 점검이 다시 받는다 */ }
    return { 결과: '올림', 커밋: 빈, 제목, 위 };
  } catch (e) {
    return { 결과: '실패', 위, 이유: e.이유 || e.message };
  }
}

/** 확인 결과의 Pages 유실 줄(살핀 차례대로, 간격을 기다렸거나 빈 커밋을 걸었으면 그 줄을 바로 아래에) */
function 배포살핌글(b) {
  const 저장소이름 = b.저장소이름 || 기본저장소이름;
  const 간격분 = b.유실간격분 == null ? 기본유실간격분 : b.유실간격분;
  const 줄 = [];
  for (const s of b.기록 || []) {
    const 어디 = s.실행 ? `Pages 실행 ${s.실행}(${짧게(s.커밋)}${s.시도 > 1 ? ` · ${s.시도}번째 시도` : ''})` : `Pages(main ${짧게(s.커밋) || '?'})`;
    const 다시돌림 = s.실행 ? `gh run rerun ${s.실행} -R ${저장소이름} --failed` : '';
    줄.push({
      성공: `${어디} 배포 성공${s.기다린초 ? `(${s.기다린초}초 기다려 끝남)` : ''} — ${s.다시대조
        ? '바이트를 짧게 다시 대조했다(그래도 다르면 까닭은 Pages 밖 — CDN 캐시 · 뒤 커밋)'
        : '바이트가 다르면 까닭은 Pages 밖(CDN 캐시 · 뒤 커밋)이다'}`,
      빈칸: `${어디} 배포 유실 — syncing_files 뒤 상태가 빈칸(같은 커밋은 다시 돌려도 안 나간다)`,
      멈춤: `${어디} 배포 멈춤 — 빈칸 없이 syncing_files · updating_pages에서 10분(deploy가 그 배포를 스스로 취소했다)`,
      겹침: `${어디} 배포 겹침(in progress deployment) — 빈 커밋은 걸지 않는다. 앞 배포가 끝난 뒤: ${다시돌림}`,
      '러너 줄': `${어디} 아직 러너를 못 잡았다 — 빈 커밋은 걸지 않는다. 더 올리지 말고 기다린 뒤 node tools/공개.js 확인 ${짧게(b.커밋)}`,
      '도는 중': `${어디} 아직 도는 중${s.기다린초 ? `(${s.기다린초}초 기다림)` : ''} — 끝난 뒤 node tools/공개.js 확인 ${짧게(b.커밋)}`,
      취소: `${어디} 배포 취소 — 빈칸 · 시간 초과 없이 취소됐다(뒤 push · 손으로 취소)`,
      '빌드 실패': `${어디} 빌드 실패 — deploy까지 가지 않았다${s.이유 ? ` (${s.이유})` : ''}`,
      '실행 없음': `${어디} 실행을 못 찾았다`,
      'main에 없음': '커밋이 아직 main에 없어 Pages 실행을 보지 않았다',
      모름: `${어디} 배포 꼴을 못 읽었다${s.이유 ? ` — ${s.이유}` : ''}`,
    }[s.꼴] || `${어디} ${s.꼴}`);
    const w = s.기다림;
    if (w) 줄.push(`  연달아 유실(다시 건 배포까지 나가지 않았다) — 바로 걸지 않고 이 유실이 끝난 뒤 ${w.분}분이 되는 ${시각글(Date.parse(w.까지))} KST까지 ${w.초}초 기다렸다`);
    const d = s.다시걸기;
    if (d && d.결과 === '올림') 줄.push(`  빈 커밋 ${짧게(d.커밋)}「${d.제목 || `${다시걸기제목}${짧게(d.위)} 배포 유실`}」을 main에 올려 새 배포를 걸었다(강제 없는 push · 트리 같음)`);
    else if (d) 줄.push(`  빈 커밋을 걸지 않았다 — ${d.이유}`);
    if (s.더안함) {
      줄.push(`  다시 건 배포도 나가지 않았다 — 한 번 부를 때 한 번만 건다. 이어서 다시 부르면 ${간격분 > 0 ? `도구가 이 유실이 끝난 뒤 ${간격분}분을 채우고` : '바로'} 한 번 더 건다(그사이 다른 공개가 올라가면 그 커밋의 배포를 본다): node tools/공개.js 확인 ${짧게(b.커밋)}`);
    }
  }
  return 줄;
}

// ── 명령 ────────────────────────────────────────────────────────────────────

function 결과요약(후보) {
  const { 저장, 원고, ...나머지 } = 후보;
  return { ...나머지, 항목: 후보.항목.map(({ 버퍼, ...x }) => ({ ...x, 크기: 버퍼 ? 버퍼.length : 0 })) };
}

// 판정기 허용 줄 「Gated synk.im publish」의 앞머리 git diff는 이 파일만 본다. 이 파일이 믿는 검수 · 점검 모듈도 올라간 판이어야
// 어느 세션의 미커밋 · 안 올린 고침이 관문을 타고 나가지 않는다(2026-11-09). 잣대는 앞머리와 같다(origin/master와 같은가).
const 관문모듈 = ['tools/검수묶음.mjs', 'tools/lib/검수증명.mjs', 'tools/lib/검수생성물.mjs', 'tools/lib/검수캡처.mjs', 'tools/lib/공개전점검.js', 'tools/lib/사이트방문범위.js', 'tools/lib/묶음명세.cjs', 'tools/lib/크롬조종.js', 'tools/접근성검사.js',
  'tools/lib/검수기록.mjs', 'tools/lib/검수판정.mjs', 'tools/lib/검수사본.mjs',
  'tools/lib/import엇갈림.js', 'tools/lib/importmap-csp.cjs', 'tools/lib/올림장부.cjs', 'tools/lib/GPT검수모델.js', 'tools/lib/거둔말.json', 'tools/lib/PC백엔드후보.mjs',
  // 검수 캡처가 긴 화면 조각을 합칠 때 실행 파일을 찾고 호출하는 경로도 함께 대조한다.
  'tools/media-gate-rs/batch.cjs', 'tools/media-gate-rs/install.cjs', 'tools/lib/cargo-artifact.cjs',
  // 공개 전 점검의 동시성 · 원격 일꾼 서버 크롬(2026-12-09) — 점검 판정이 이 모듈들을 거친다
  'tools/lib/ego차례.js', 'tools/lib/OS잠금.js', 'tools/lib/공개전점검원격.js', 'tools/일꾼서버.js',
  // PC 앱 판 번호 줄 맞춤(2026-12-16) — 올릴 쪽의 판 번호 줄을 이 도구의 alignVersionLines가 쓴다
  'desktop/tools/publish-platform-release.cjs'];
function 관문모듈다름(돌리기 = (인자) => spawnSync('git', 인자, { cwd: path.resolve(__dirname, '..'), encoding: 'utf8', windowsHide: true })) {
  // :/ = 저장소 뿌리 기준(도구를 다른 자리에 복사해 돌려도 빈 결과로 통과하지 않게)
  const 읽기 = args => {
    const r = 돌리기(args);
    if (r.status !== 0) throw new 멈춤(`관문 모듈을 origin/master와 견주지 못했다 — ${String(r.stderr || r.error || `종료 ${r.status}`).trim().split('\n').pop()}`);
    return String(r.stdout || '').split('\0').filter(Boolean);
  };
  const paths = 관문모듈.map(p => `:/${p}`);
  const 다른 = 읽기(['diff', '--name-only', '-z', 'origin/master', '--', ...paths]);
  const 추적 = new Set(읽기(['ls-tree', '-r', '--full-tree', '--name-only', '-z', 'origin/master', '--', ...관문모듈]));
  return [...new Set([...다른, ...관문모듈.filter(p => !추적.has(p))])];
}

/** 올리기. 옵션: 항목[]·원본·공개폴더·지움[]·기준·기준폴더·전부·줄끝도·토큰·토큰안함·허용[]·후보폴더·위에·실행·계획·메시지·사본·새사본·원격주소·주소… */
async function 올리기(옵션 = {}) {
  const 입력 = 항목모으기(옵션);
  if (!입력.올릴.size && !입력.지울.length) throw new 사용법오류('올리거나 지울 항목을 준다');
  if (옵션.실행 && 옵션.위에) throw new 사용법오류('--위에는 미리 보기(지난 공개 재현)에만 쓴다');
  if (옵션.실행 && !옵션.계획) throw new 사용법오류('--실행에는 미리 보기가 보인 --계획 <해시>가 필요하다');
  if (옵션.실행 && !(옵션.메시지 || '').trim()) throw new 사용법오류('--실행에는 커밋 메시지(-m 또는 -F)가 필요하다');
  if (옵션.검수없이 != null && 옵션.검수없이 !== false && !String(옵션.검수없이).trim()) {
    throw new 사용법오류('--검수없이 뒤에 까닭을 적는다(커밋 메시지에 남는다)');
  }
  if (옵션.공개전점검건너뜀 != null && 옵션.공개전점검건너뜀 !== false && !String(옵션.공개전점검건너뜀).trim()) {
    throw new 사용법오류('--공개전점검건너뜀 뒤에 까닭을 적는다(커밋 메시지에 남는다)');
  }
  const 알리기 = 옵션.알리기 || (() => {});
  let 사본 = null;
  try {
    // 진짜 공개만 — 시험은 임시 원격(--원격주소)으로 돈다
    if (옵션.실행 && !옵션.원격주소) {
      const 다름 = (옵션._관문모듈다름 || 관문모듈다름)();
      if (다름.length) return { 결과: '멈춤', 이유: `검수 · 점검 모듈이 origin/master와 다르다: ${다름.join(', ')} — 미커밋 · 안 올린 고침이면 먼저 올리고, 이 작업본이 뒤처졌으면 node tools/바로올리기.js 따라가기 --실행 뒤 다시 한다` };
    }
    사본 = 사본열기(옵션);
    const { git } = 사본;
    const 저장 = new Map();
    for (let 차례 = 1; 차례 <= 3; 차례++) {
      const 원격머리 = await 받아오기(git);
      const 위 = 옵션.위에 ? git.글(['rev-parse', '--verify', `${옵션.위에}^{commit}`]) : 원격머리;
      const 후보 = 후보만들기({ git, 옵션, 입력, 위, 저장 });
      // 4-1. 공개 전 점검 — 미리 보기와 --실행(계획이 맞을 때) 모두 push 전에 잰다. 걸림 · 알림은 다른 검사와 같은 목록에 싣는다.
      if (!후보.폴더멈춤 && 후보.항목.length && !(옵션.실행 && 옵션.계획 !== 후보.계획)) {
        const { 걸림: 점검걸림, 알림: 점검알림, ...점검 } = await 공개전점검하기(git, 후보, 옵션);
        후보.걸림.push(...점검걸림);
        후보.알림.push(...점검알림);
        후보.공개전점검 = { ...점검, 걸림수: 점검걸림.length, 알림수: 점검알림.length };
      }
      const 요약 = { ...결과요약(후보), 위요약: 커밋요약(git, 위), 사본: 사본.폴더, ...(차례 > 1 ? { 다시한수: 차례 - 1 } : {}) };
      if (후보.폴더멈춤) return { 결과: '멈춤', 이유: '기준(--기준·--기준폴더) 없이 폴더를 줬다 — 남이 공개본을 직접 고친 파일까지 덮을 수 있어 목록만 보인다(모두 올리려면 --전부)', ...요약 };
      if (후보.걸림.length) return { 결과: '걸림', 이유: '검사에 걸렸다 — 아무것도 올리지 않았다', ...요약 };
      if (!후보.항목.length) return { 결과: '올릴 것 없음', 이유: '바뀌는 파일이 없다', ...요약 };
      if (옵션.후보폴더 && 차례 === 1 && !옵션.실행) 요약.후보폴더 = 후보폴더쓰기(옵션.후보폴더, 후보, git, 저장);
      const 로컬들 = 후보.항목.map((x) => 입력.올릴.get(x.경로)); // 항목과 자리가 같다. 지우는 것은 비어 있다
      if (!옵션.실행) return { 결과: '미리 보기', ...요약, ...(옵션.검수 ? {} : { 검수: await 후보검수확인(후보, 옵션, git, 위, 로컬들) }) };
      if (옵션.계획 !== 후보.계획) {
        return { 결과: '멈춤', 이유: `계획이 미리 보기와 다르다(${옵션.계획} → ${후보.계획}) — 그사이 공개본이나 내 파일이 바뀌었다. 후보를 다시 준비하고 검수 증거를 맞춘다`, ...요약 };
      }
      요약.검수 = await 후보검수확인(후보, 옵션, git, 위, 로컬들);
      if (!요약.검수.통과) return { 결과: '멈춤', 이유: `배포 전 검수: ${요약.검수.사유.join(' / ')}`, ...요약 };
      const 작성자 = 옵션.작성자 || 기본작성자;
      블롭들쓰기(git, 저장, 후보.항목);
      // 공개 전 점검이나 검수를 사람이 건너뛰었으면 그 까닭을 커밋 메시지 끝에 남긴다(바로올리기 --시험건너뜀과 같은 꼴)
      let 메시지 = 후보.공개전점검 && 후보.공개전점검.결과 === '건너뜀' ? 공개전점검.메시지덧(옵션.메시지, 후보.공개전점검.까닭) : 옵션.메시지;
      if (요약.검수.줄) 메시지 = `${메시지.trimEnd()}\n\n검수: ${[요약.검수.줄, String(옵션.검수없이 || '').trim()].filter((x, i, a) => x && a.indexOf(x) === i).join('. ')}`;
      const { 커밋 } = 커밋만들기(git, 위, 후보.항목, 메시지, 작성자);
      // 커밋 직전·push 직전에 origin/main이 그대로인지 다시 본다(움직였으면 새 판 위에서 처음부터)
      if (await 받아오기(git) !== 위) { 알리기('origin/main이 움직여 새 판 위에서 다시 만든다'); continue; }
      if (옵션._밀기전) await 옵션._밀기전();
      요약.검수 = await 후보검수확인(후보, 옵션, git, 위, 로컬들);
      if (!요약.검수.통과) return { 결과: '멈춤', 이유: `push 직전 검수: ${요약.검수.사유.join(' / ')}`, ...요약 };
      const p = git.돌리기(['push', '--porcelain', 'origin', `${커밋}:refs/heads/main`], { 허용: null });
      const 출력 = `${p.stdout}\n${p.stderr}`;
      if (p.status !== 0) {
        if (/non-fast-forward|fetch first|\[rejected\]|stale info/.test(출력) && 차례 < 3) { 알리기('push가 거절돼(그새 남이 올림) 다시 만든다'); continue; }
        return { 결과: '멈춤', 이유: `push가 거절됐다 — ${출력.trim().split('\n').slice(-3).join(' / ')}`, 커밋, ...요약 };
      }
      const r = { 결과: '올림', 커밋, ...요약 };
      try {
        r.원격머리 = git.글(['ls-remote', 'origin', 'refs/heads/main']).split(/\s/)[0];
        await 받아오기(git);
      } catch (e) { r.주의 = `push는 됐지만 ls-remote로 다시 보지 못했다 — ${e.message}`; }
      // push 뒤: 바이트 대조 → 배포 점검
      r.대조뺌 = 후보.항목.map((x) => ({ 경로: x.경로, 이유: 대조할경로(x.경로, x.버퍼) })).filter((x) => x.이유);
      const 대조대상 = 후보.항목.filter((x) => !대조할경로(x.경로, x.버퍼)).map((x) => ({ 경로: x.경로, oid: x.후, 크기: x.버퍼 ? x.버퍼.length : null }));
      // 여기부터는 push가 끝난 뒤다 — 확인에서 무슨 일이 나도 결과는 「올림」 쪽으로 커밋을 남겨 돌려준다
      try {
        r.확인 = await 올린뒤확인(git, 커밋, 대조대상, 옵션);
      } catch (e) {
        r.확인 = { 통과: false, 오류: e.이유 || e.message };
      }
      if (!r.확인.통과) r.결과 = '올림·확인 덜 됨';
      // 바이트 대조가 통과했으면 쪽이 이미 나가 있다 — 바뀐 HTML 쪽을 네이버와 빙에 알린다(2026-12-16). 무슨 일이 나도 결과는 그대로다
      // 그사이 남의 커밋이 다시 바꾼 경로(뒤바뀜)는 내 판이 아니므로 넘기지 않는다 — 그 공개가 알린다
      if (r.확인.대조 && r.확인.대조.통과) {
        const 남의판 = new Set(r.확인.대조.뒤바뀜 || []);
        r.색인알림 = await 색인알리기(후보.항목.filter((x) => !남의판.has(x.경로)), 옵션);
      }
      return r;
    }
    return { 결과: '멈춤', 이유: 'origin/main이 계속 움직여 세 번 모두 올리지 못했다' };
  } catch (e) {
    if (e instanceof 멈춤) return { 결과: '멈춤', 이유: e.이유, ...e.덧 };
    throw e;
  } finally {
    if (사본) 사본.치우기();
  }
}

/** 바깥으로 알리지 않는 까닭. 보내도 되면 null. 환경은 시험이 끼운다. */
function 색인건너뜀(옵션, 환경 = process.env) {
  if (옵션.색인알림안함) return '--색인알림안함';
  if ((옵션.주소 || 기본주소) !== 기본주소) return '진짜 synk.im 공개가 아니다(--주소)';
  if (옵션.받기) return '진짜 synk.im 공개가 아니다(받기를 끼운 시험)';
  if (환경.NODE_TEST_CONTEXT) return '진짜 synk.im 공개가 아니다(node --test)';
  return null;
}

/**
 * 올린 뒤 내 판으로 바뀌거나 새로 생긴 HTML 쪽을 IndexNow로 네이버와 빙에 알린다(2026-12-16, tools/seo/indexnow.mjs의 자동 판).
 * 200이 아니거나 noindex이거나 정규 주소가 다른 쪽은 조용히 빼고, 실패해도 공개를 막거나 되돌리지 않는다(결과에 적기만 한다).
 * 진짜 synk.im에 올릴 때만 보낸다 — --주소로 다른 곳을 대조하거나 받기를 끼운 시험, node --test 안이면 건너뛴다. --색인알림안함으로 끈다.
 */
async function 색인알리기(항목, 옵션) {
  // ?v= 꼬리표만 바뀐 쪽(종류 「토큰」)은 글이 그대로라 알리지 않는다 — 공용 css 하나에 쪽 수십 개가 따라 바뀌기 때문이다
  const 쪽들 = (항목 || []).filter((x) => x.후 && x.종류 !== '토큰').map((x) => x.경로);
  if (옵션._색인알리기) return 옵션._색인알리기(쪽들);
  const 건너뜀 = 색인건너뜀(옵션);
  if (건너뜀) return { 건너뜀 };
  // 90초가 지나면 신호로 요청까지 끊는다 — 기다리기만 그만두면 뒤늦게 보내면서 결과에는 「못 보냄」으로 남는다
  const signal = AbortSignal.timeout(90000);
  try {
    const 색인 = await import(require('url').pathToFileURL(path.join(__dirname, 'seo', 'indexnow.mjs')).href);
    const 경로들 = 색인.publishedPages(쪽들);
    if (!경로들.length) return { 건너뜀: '바뀐 HTML 쪽이 없다' };
    return 색인결과(await 색인.notify({ site: 기본주소, urls: 경로들.map((p) => 색인.toUrl(기본주소, p)), run: true, auto: true, signal }));
  } catch (e) {
    return { 오류: signal.aborted ? '90초 안에 끝나지 않았다' : e.message };
  }
}

const 색인받음 = (x) => x.status === 200 || x.status === 202;
/** notify의 답 → 공개 결과에 남길 칸. 한 곳도 받지 않았으면 알린 쪽은 없다. */
function 색인결과(r) {
  return { 알린쪽: r.결과.some(색인받음) ? r.알릴쪽 : [], 뺀쪽: r.뺀쪽, 문제: r.문제, 결과: r.결과 };
}

function 색인알림글(s) {
  const 손으로 = 'node tools/seo/indexnow.mjs <쪽…> --실행';
  if (s.건너뜀) return `검색엔진 알림: 건너뜀(${s.건너뜀})`;
  if (s.오류) return `검색엔진 알림: 못 보냄 — ${s.오류}. 공개는 그대로다(손으로: ${손으로})`;
  const 뺌 = s.뺀쪽 && s.뺀쪽.length ? ` · 뺀 쪽 ${s.뺀쪽.length}개(${s.뺀쪽.slice(0, 3).join(', ')}${s.뺀쪽.length > 3 ? ' …' : ''})` : '';
  if (s.문제 && s.문제.length) return `검색엔진 알림: 안 보냄 — ${s.문제.join(' / ')}${뺌}`;
  const 받음 = (s.결과 || []).map((x) => `${x.name} ${x.status}`).join(' · ');
  if (!s.알린쪽 || !s.알린쪽.length) return 받음 ? `검색엔진 알림: 못 보냄 — ${받음}${뺌}. 공개는 그대로다(손으로: ${손으로})` : `검색엔진 알림: 알릴 쪽 없음${뺌}`;
  const 실패 = (s.결과 || []).some((x) => !색인받음(x));
  return `검색엔진 알림: ${s.알린쪽.length}쪽 — ${받음}${뺌}${실패 ? ` (받지 않은 곳은 손으로: ${손으로})` : ''}`;
}

/**
 * 내 커밋이 origin/main에 들어 있고 그 뒤 커밋이 같은 경로를 다시 바꿨으면, 그 경로는 지금 main 판으로 대조한다
 * (Pages는 main 머리를 내준다). 반환: 고친 대상과 뒤에 바뀐 경로 목록.
 */
function 뒤판으로(git, 커밋, 대상) {
  let 머리;
  try { 머리 = git.글(['rev-parse', '--verify', `${추적}^{commit}`]); } catch (_) { return { 대상, 뒤바뀜: [] }; }
  if (머리 === 커밋 || !조상인가(git, 커밋, 머리)) return { 대상, 뒤바뀜: [] };
  const 지금 = 트리읽기(git, 머리);
  const 뒤바뀜 = [];
  const 고친 = 대상.map((x) => {
    const 판 = 지금.get(x.경로);
    const oid = 판 ? 판.oid : null;
    if (oid === x.oid) return x;
    뒤바뀜.push(x.경로);
    return { 경로: x.경로, oid, 크기: null };
  });
  return { 대상: 고친, 뒤바뀜, 머리 };
}

/**
 * push 뒤(또는 확인) 바이트 대조 → Pages 유실 살피기 → 배포 점검. 앞살핌이면(확인) 대조 전에 이미 끝난 실행을 한 번 본다.
 * Pages 유실(11-10): 대조가 시간을 넘기면 main 머리 커밋의 Pages 실행이 끝나기를(옵션.살핌기다림, 기본 12분) 기다려 deploy 로그로 꼴을 가르고,
 * 빈칸 · 멈춤 꼴이면 빈 커밋 하나로 새 배포를 건 뒤 대조를 다시 한다 — 한 번 부를 때 한 번만(다시 건 배포도 사라지면 알리기만). 성공으로
 * 끝난 것을 처음 보면(대조가 배포보다 먼저 끝났을 수 있다) 대조만 짧게(3분) 한 번 다시 한다. 겹침 · 러너 줄 · 취소는 알리기만 한다.
 * 연달아 유실(11-11): 사라진 것이 이미 다시 건 배포면(머리가 「Pages 다시 걸기」 커밋 · 다시 돌린 시도) 그 유실이 끝난 뒤 옵션.유실간격
 * (기본 15분)이 찰 때까지 기다리고, Pages를 한 번 더 봐서 그대로일 때만 건다. 첫 유실은 기다리지 않는다.
 * 옵션.다시걸기안함이면 보지도 걸지도 않는다.
 */
async function 올린뒤확인(git, 커밋, 대조대상, 옵션, { 앞살핌 = false } = {}) {
  const 알리기 = 옵션.알리기 || (() => {});
  const 분 = (v, 기본) => (v == null ? 기본 : Number(v)) * 60 * 1000;
  const 간격ms = (옵션.간격 == null ? 20 : Number(옵션.간격)) * 1000;
  const 저장소이름 = 옵션.저장소이름 || 기본저장소이름;
  const gh = 옵션.gh || gh실행;
  // 실제 gh는 30초보다 자주 묻지 않는다(시험의 가짜 gh는 --간격 그대로)
  const gh간격ms = 옵션.gh ? 간격ms : Math.max(간격ms, 30000);
  const 대조하기 = async (기다림ms = 분(옵션.기다림, 12)) => {
    // 다시 건 빈 커밋 · 그사이 남의 공개가 같은 경로를 바꿨을 수 있어 대조할 판을 매번 지금 main에서 다시 고른다
    const 뒤 = 뒤판으로(git, 커밋, 대조대상);
    const 대조 = 뒤.대상.length
      ? await 바이트대조(뒤.대상, { 주소: 옵션.주소 || 기본주소, 기다림ms, 간격ms, 받기: 옵션.받기 || curl받기, 알리기 })
      : { 통과: true, 같음: 0, 전체: 0, 바퀴: 0, 초: 0 };
    return { ...대조, ...(뒤.뒤바뀜.length ? { 뒤바뀜: 뒤.뒤바뀜, 뒤머리: 뒤.머리 } : {}) };
  };
  const 유실간격ms = 분(옵션.유실간격, 기본유실간격분);
  const 배포 = 옵션.다시걸기안함 ? null : { 커밋, 저장소이름, 유실간격분: 유실간격ms / 60000, 기록: [], 다시건커밋: null };
  const 살피기 = (기다림ms) => 배포살피기(git, 커밋, { 저장소이름, gh, 기다림ms, 간격ms: gh간격ms, 알리기 });
  // 연달아 유실: 사라진 것이 이미 다시 건 배포다 — 머리가 「Pages 다시 걸기」 빈 커밋이거나(누가 걸었든) 같은 실행을 다시 돌린 시도.
  // 다시 돌린 시도에는 빈칸 뒤 재시도(늘 실패한다)도 섞이지만 가르지 않는다 — 손으로 돌렸을 때뿐이고 기다림은 그 시도가 끝난 뒤 간격까지다
  const 연달아 = (s) => {
    if (s.시도 > 1) return true;
    try { return 커밋요약(git, s.커밋).제목.startsWith(다시걸기제목); } catch (_) { return false; }
  };
  const 걸기 = async (s) => {
    const 무슨 = s.꼴 === '멈춤' ? '배포 멈춤' : '배포 유실(빈칸 꼴)';
    if (유실간격ms > 0 && 연달아(s)) {
      // 유실 직후 다시 건 것은 같은 창에 걸려 또 사라졌다(11-10 밤) — 이 유실이 끝난 때부터 간격을 채운다. 시계가 어긋나도 간격보다 오래 기다리지 않는다
      // (_지금 · _잠깐은 시험이 시계를 끼우는 자리다)
      const 지금 = (옵션._지금 || Date.now)();
      const 끝 = Date.parse(s.끝난때 || '');
      const 까지 = Math.min(Number.isFinite(끝) ? 끝 + 유실간격ms : Infinity, 지금 + 유실간격ms);
      if (까지 > 지금) {
        s.기다림 = { 까지: new Date(까지).toISOString(), 초: Math.round((까지 - 지금) / 1000), 분: 유실간격ms / 60000 };
        알리기(`Pages 실행 ${s.실행} ${무슨} — 다시 건 배포까지 나가지 않은 연달아 유실이라 ${시각글(까지)} KST까지(${s.기다림.초}초) 기다렸다가 건다`);
        await (옵션._잠깐 || 잠깐)(까지 - 지금);
        // 기다리는 사이 누가 다시 돌렸거나 새 커밋이 올라갔으면 걸지 않고 그 배포를 본다(못 읽었으면 빈커밋걸기가 머리를 다시 확인한다)
        const 뒤 = await 살피기(0);
        if (뒤.꼴 !== '모름' && ['꼴', '커밋', '실행', '시도'].some((k) => 뒤[k] !== s[k])) {
          s.다시걸기 = { 결과: '안 함', 위: s.커밋, 이유: `기다리는 사이 Pages가 바뀌었다(${뒤.커밋 && 뒤.커밋 !== s.커밋 ? `main ${짧게(뒤.커밋)} · ` : ''}${뒤.꼴}) — 그 배포를 본다` };
          return true;
        }
      }
    }
    알리기(`Pages 실행 ${s.실행} ${무슨} — 빈 커밋으로 새 배포를 건다`);
    const d = await 빈커밋걸기(git, s, 옵션);
    s.다시걸기 = d;
    if (d.결과 === '올림') { 배포.다시건커밋 = d.커밋; 알리기(`빈 커밋 ${짧게(d.커밋)} 올림 — 새 배포를 기다린다`); }
    // 걸었거나(올림) 남의 새 커밋이 머리가 됐으면(안 함 · 남이 올림) 새 배포가 걸린 것이라 대조를 다시 한다
    return ['올림', '안 함', '남이 올림'].includes(d.결과);
  };

  if (배포 && 앞살핌) {
    // 확인을 늦게 불러 이미 끝난 유실(빈칸 · 멈춤)이면 대조(12분)를 기다리지 않고 건다(연달아 유실이면 간격을 채운 뒤) — 다른 꼴은 대조 뒤에 본다
    const s = await 살피기(0);
    if (유실꼴.has(s.꼴)) { 배포.기록.push({ 때: '대조 전', ...s }); await 걸기(배포.기록[배포.기록.length - 1]); }
  }
  let 대조 = await 대조하기();
  let 성공본 = false;
  // 대조를 다시 하는 것은 많아야 두 번(빈 커밋 뒤 · 성공을 본 뒤) — 그 뒤 살핀 꼴은 알리기만 한다
  for (let 남은 = 2; 배포 && !대조.통과;) {
    const s = { 때: 배포.다시건커밋 ? '다시 건 뒤' : '대조 뒤', ...(await 살피기(분(옵션.살핌기다림, 12))) };
    const 앞 = 배포.기록[배포.기록.length - 1];
    if (앞 && ['꼴', '커밋', '실행', '시도'].every((k) => 앞[k] === s[k])) break; // 앞에 본 그 실행 그 꼴 — 새로 볼 것이 없다
    배포.기록.push(s);
    let 다음기다림;
    if (유실꼴.has(s.꼴) && 배포.다시건커밋) s.더안함 = true;
    else if (유실꼴.has(s.꼴) && 남은 > 0) s.다시대조 = await 걸기(s);
    else if (유실꼴.has(s.꼴)) s.다시걸기 = { 결과: '안 함', 위: s.커밋, 이유: `이번 확인에서 대조를 더 할 차례가 없다 — 다시 돌린다: node tools/공개.js 확인 ${짧게(커밋)}` };
    else if (s.꼴 === '성공' && !성공본 && 남은 > 0) {
      // 배포가 대조보다 늦게 끝났을 수 있다 — 성공을 처음 봤을 때만 짧게(3분) 다시 대조한다(그래도 다르면 Pages 밖의 까닭이다)
      성공본 = true;
      s.다시대조 = true;
      다음기다림 = Math.min(분(옵션.기다림, 12), 3 * 60 * 1000);
    }
    if (!s.다시대조) break;
    남은--;
    대조 = await 대조하기(다음기다림);
  }
  let 점검 = null;
  if (!옵션.점검안함) {
    점검 = await 점검기다리기(git, 커밋, {
      저장소이름, 기다림ms: 분(옵션.점검기다림, 기본점검기다림분), 간격ms: gh간격ms, 재실행: Boolean(옵션.재실행), 바이트통과: 대조.통과, gh, 알리기,
    });
    // 끝난 회차면 기준 이미지·접근성 결과를 받아 보인다(판정에는 쓰지 않는다)
    if (점검.실행 && ['통과', '실패'].includes(점검.결과)) {
      const 세부 = 점검결과받기(gh, 저장소이름, 점검.실행);
      if (세부) 점검.세부 = 세부;
    }
  }
  return { 통과: 대조.통과 && (!점검 || 점검.결과 === '통과'), 대조, 점검, ...(배포 && 배포.기록.length ? { 배포 } : {}) };
}

/** 확인: 이미 올라간 커밋(남의 공개도 된다)의 바뀐 파일을 공개 주소와 대조하고 배포 점검을 기다린다. */
async function 확인(옵션 = {}) {
  if (!옵션.커밋) throw new 사용법오류('확인할 커밋을 준다');
  let 사본 = null;
  try {
    사본 = 사본열기(옵션);
    const { git } = 사본;
    const 원격머리 = await 받아오기(git);
    const r = git.돌리기(['rev-parse', '--verify', '-q', `${옵션.커밋}^{commit}`], { 허용: null });
    if (r.status !== 0) throw new 멈춤(`커밋을 사본에서 못 찾았다: ${옵션.커밋}`);
    const 커밋 = r.stdout.toString('utf8').trim();
    const 들어감 = 조상인가(git, 커밋, 원격머리);
    const 바뀜 = 커밋바뀜(git, 커밋, 옵션.부터 ? git.글(['rev-parse', '--verify', `${옵션.부터}^{commit}`]) : null);
    // 대조는 git blob id로 하므로 큰 그림·영상 blob은 받지 않는다. Jekyll 머리말을 보려고 글 파일만 받는다.
    const 저장 = new Map();
    const 글파일 = (p) => /\.(html?|css|m?js|json|txt|xml|svg|webmanifest)$/i.test(p);
    블롭읽기(git, 저장, 바뀜.filter((e) => e.새 && 글파일(e.경로)).map((e) => e.새));
    const 빠짐 = [];
    const 대상 = [];
    for (const e of 바뀜) {
      const b = e.새 && 글파일(e.경로) ? 블롭(git, 저장, e.새) : null;
      const 이유 = 대조할경로(e.경로, b);
      if (이유) { 빠짐.push({ 경로: e.경로, 이유 }); continue; }
      대상.push({ 경로: e.경로, oid: e.새, 크기: b ? b.length : null });
    }
    const 결과 = await 올린뒤확인(git, 커밋, 대상, 옵션, { 앞살핌: 들어감 });
    return { 결과: 결과.통과 ? '확인함' : '확인 덜 됨', 커밋, 요약: 커밋요약(git, 커밋), main에있음: 들어감, 빠짐, ...결과 };
  } catch (e) {
    if (e instanceof 멈춤) return { 결과: '멈춤', 이유: e.이유, ...e.덧 };
    throw e;
  } finally {
    if (사본) 사본.치우기();
  }
}

/** 공개 경로 glob: `*`는 한 칸 안, `**`는 여러 칸 */
function glob식(g) {
  const 칸들 = g.split('/');
  const 식 = 칸들.map((칸, i) => {
    const 끝 = i === 칸들.length - 1;
    if (칸 === '**') return 끝 ? '.*' : '(?:[^/]+/)*';
    return `${칸.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')}${끝 ? '' : '/'}`;
  }).join('');
  return new RegExp(`^${식}$`);
}

/** 채우기: 공개 직후 비워진 CDN 캐시를 큰 영상부터 채운다. 쿼리 없는 주소를 받아야 그 주소의 캐시가 찬다. */
async function 채우기(옵션 = {}) {
  let 사본 = null;
  try {
    사본 = 사본열기(옵션);
    const { git } = 사본;
    const 원격머리 = await 받아오기(git);
    const 트리 = 트리읽기(git, 원격머리);
    const 식들 = (옵션.항목 && 옵션.항목.length ? 옵션.항목 : 기본채우기).map(glob식);
    const 경로들 = [...트리.keys()].filter((p) => 식들.some((r) => r.test(p))).sort();
    if (!경로들.length) return { 결과: '멈춤', 이유: '맞는 공개 파일이 없다' };
    const 받기 = 옵션.받기 || curl받기;
    const 주소 = 옵션.주소 || 기본주소;
    const 시작 = Date.now();
    const 결과들 = await 풀어서(경로들, 4, async (p) => {
      const t = Date.now();
      const 첫 = await 받기(주소로(주소, p), { 캐시없이: false, 시간: 600 });
      const 둘 = await 받기(주소로(주소, p), { 몸: false, 캐시없이: false, 시간: 60 });
      return { 경로: p, 상태: 첫.상태, 크기: 첫.버퍼 ? 첫.버퍼.length : null, 초: Math.round((Date.now() - t) / 100) / 10, 캐시: 머리값(둘.머리 || '', 'x-cache') };
    });
    const 다참 = 결과들.every((r) => r.상태 === 200 && /HIT/i.test(r.캐시 || ''));
    return { 결과: 다참 ? '채움' : '덜 참', 파일: 결과들, 초: Math.round((Date.now() - 시작) / 1000) };
  } catch (e) {
    if (e instanceof 멈춤) return { 결과: '멈춤', 이유: e.이유, ...e.덧 };
    throw e;
  } finally {
    if (사본) 사본.치우기();
  }
}

// ── 기준 이미지 ──────────────────────────────────────────────────────────────

const 기준폴더 = '.github/site-check/baseline';
const 쪽다듬기 = (p) => { const s = `/${String(p).replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')}/`; return s === '//' ? '/' : s; };
/** Git 설치 폴더(MSYS 뿌리, 예: C:/Program Files/Git) — Windows가 아니거나 못 찾으면 null */
function git설치뿌리() {
  if (process.platform !== 'win32') return null;
  const r = spawnSync('git', ['--exec-path'], { encoding: 'utf8', windowsHide: true });
  const m = /^(.*?)\/(?:mingw32|mingw64|clangarm64|usr)\//i.exec(`${String(r.stdout || '').trim().replace(/\\/g, '/')}/`);
  return m ? m[1] : null;
}
/**
 * 쪽 경로 인자: Git Bash(MSYS)는 /로 시작하는 인자를 Git 설치 폴더 경로로 바꿔 넘긴다(/lab/ → C:/Program Files/Git/lab/, / → C:/Program Files/Git/,
 * 10-22) — 그 앞을 떼어 되살린다. 앞 / 없이 준 쪽(lab/topik4)과 첫 쪽 이름 home도 받는다.
 */
function 쪽되살리기(값, 뿌리 = git설치뿌리()) {
  let s = String(값).replace(/\\/g, '/');
  if (뿌리 && (s.toLowerCase() === 뿌리.toLowerCase() || s.toLowerCase().startsWith(`${뿌리.toLowerCase()}/`))) s = s.slice(뿌리.length) || '/';
  if (/^[A-Za-z]:\//.test(s)) throw new 사용법오류(`쪽 경로가 Windows 경로로 바뀌어 왔다: ${값} — Git Bash에서는 앞 /를 빼고(lab/topik4, 첫 쪽은 home) 준다`);
  return s === 'home' || s === '홈' ? '/' : 쪽다듬기(s);
}
const 정렬객체 = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));

/**
 * 기준(10-21): 배포 점검 한 회차의 캡처(아티팩트 site-check-shots)에서 고른 쪽을 기준 그림(.github/site-check/baseline/)으로 올린다.
 * 의도한 변경일 때만 쓴다 — 쪽을 안 고르면 그 회차에 기준과 달랐던 쪽만 보이고 멈춘다(「고를 것」). 올리기는 같은 올리기(미리 보기 →
 * --실행 --계획)를 타고, 3방향 기준은 그 회차의 커밋이라 그사이 남이 같은 기준을 바꿨으면 멈춘다.
 * 회차는 --점검 <실행 id>, 없으면 가장 늦게 끝난 회차(취소 뺌). 고르기: 쪽 경로(<항목…>·--쪽) 또는 --전부(흔들린 쪽은 옛 기준을 둔다).
 */
async function 기준(옵션 = {}) {
  const gh = 옵션.gh || gh실행;
  const 저장소이름 = 옵션.저장소이름 || 기본저장소이름;
  const 방 = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-baseline-'));
  try {
    let 회차;
    try {
      const 목록 = JSON.parse(gh(['run', 'list', '-R', 저장소이름, '--workflow', 'site-check.yml', '-L', '30', '--json', 'databaseId,headSha,status,conclusion,createdAt']));
      회차 = 옵션.점검 ? 목록.find((r) => String(r.databaseId) === String(옵션.점검)) || { databaseId: Number(옵션.점검), headSha: null }
        : 목록.find((r) => r.status === 'completed' && !['cancelled', 'skipped'].includes(r.conclusion));
    } catch (e) { return { 결과: '멈춤', 이유: `배포 점검 회차를 못 읽었다 — ${e.이유 || e.message}` }; }
    if (!회차) return { 결과: '멈춤', 이유: '끝난 배포 점검 회차가 없다' };
    const 실행 = 회차.databaseId;
    const 사진 = path.join(방, 'shots');
    // 받기 실패의 까닭(gh 오류)을 그대로 보인다 — 10-31 있는 아티팩트를 한 번 못 받았는데 「없다 — 6단계 전이거나 30일 지남」으로만 나와 까닭을 몰랐다
    const 못받음 = {};
    if (!아티팩트받기(gh, 저장소이름, 실행, 'site-check-shots', 사진, 못받음) || !fs.existsSync(path.join(사진, 'manifest.json'))) {
      return { 결과: '멈춤', 이유: `점검 ${실행}의 캡처 아티팩트(site-check-shots)를 못 받았다 — ${못받음.이유 || '받은 폴더에 manifest.json이 없다'}. 아티팩트가 없으면(6단계 전의 점검이거나 30일이 지남) 새 회차를 기다리거나 --점검으로 고르고, 있는데 못 받았으면 다시 한다`, 실행 };
    }
    const 읽기 = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
    const 런 = 읽기(path.join(사진, 'manifest.json'));
    if (!런 || !런.shots || typeof 런.shots !== 'object') return { 결과: '멈춤', 이유: `점검 ${실행}의 캡처 목록(manifest.json)을 못 읽었다`, 실행 };
    const 런axe = 읽기(path.join(사진, 'axe.json')) || {};
    const 옛 = 읽기(path.join(사진, 'baseline-before.json'));
    const 옛axe = 읽기(path.join(사진, 'baseline-axe-before.json')) || {};
    const 결과방 = path.join(방, 'result');
    const 견줌 = 아티팩트받기(gh, 저장소이름, 실행, 'site-check-result', 결과방) ? (읽기(path.join(결과방, 'result.json')) || {}).visual || null : null;
    const 커밋 = 회차.headSha || 런.commit;
    const 요약 = { 실행, 커밋, 회차때: 회차.createdAt || 런.createdAt, 견줌 };
    // --전부는 그 회차의 견줌 결과로 없어진 쪽·흔들린 쪽을 가른다 — 못 받았으면 지울 것이 달라지니 멈춘다(미리 보기와 실행의 계획도 엇갈린다)
    if (옵션.전부 && 옛 && !견줌) return { 결과: '멈춤', 이유: `점검 ${실행}의 견줌 결과(site-check-result)를 못 받아 없어진 쪽·흔들린 쪽을 가를 수 없다 — 다시 해 보거나 쪽을 골라 올린다`, 실행 };
    const 뿌리 = git설치뿌리();
    const 고른 = [...new Set([...(옵션.쪽 || []), ...(옵션.항목 || [])].map((p) => 쪽되살리기(p, 뿌리)))];
    if (!고른.length && !옵션.전부) return { 결과: '고를 것', ...요약, 쪽: Object.keys(런.shots || {}).sort() };
    const 없는쪽 = 고른.filter((r) => !(런.shots || {})[r]);
    if (없는쪽.length) throw new 사용법오류(`점검 ${실행}의 캡처에 없는 쪽: ${없는쪽.join(', ')} (흔들려 빠졌거나 없는 쪽 — 있는 쪽: ${Object.keys(런.shots || {}).sort().join(' ')})`);
    // 새 목록: 옛 기준 위에 고른 쪽(--전부면 이 회차 그림 전부)을 얹는다. 흔들려 빠진 쪽·고르지 않은 쪽은 옛 기준을 두고,
    // --전부일 때 그 회차가 「기준에만 있음」(없어진 쪽)으로 본 것만 지운다.
    const 흔들림 = new Set(((견줌 && 견줌.unstable) || []).map((x) => `${x.route}|${x.device}`));
    const 없어짐 = new Set(((견줌 && 견줌.removed) || []).map((x) => `${x.route}|${x.device}`));
    const 대상 = 옵션.전부 ? Object.keys(런.shots) : 고른;
    const 새 = { createdAt: 런.createdAt, commit: 런.commit, run: 런.run, env: 옵션.전부 || !옛 ? 런.env : 옛.env, shots: {} };
    const 지움 = [];
    for (const [쪽, 기기들] of Object.entries((옛 && 옛.shots) || {})) for (const [기기, x] of Object.entries(기기들)) {
      if (대상.includes(쪽) && 런.shots[쪽] && 런.shots[쪽][기기]) continue;
      if (옵션.전부 && 없어짐.has(`${쪽}|${기기}`) && !흔들림.has(`${쪽}|${기기}`)) { 지움.push(`${기준폴더}/${x.file}`); continue; }
      (새.shots[쪽] = 새.shots[쪽] || {})[기기] = x;
    }
    // 거의 같음(visual.near, 11-21)으로 안정한 그림은 잇단 두 장만 같았다. 조금씩 계속 그려지는 쪽이면 그리다 만 그림일 수 있어
    // 미리 보기에서 열어 볼 그림으로 알린다(막지 않는다, 11-29). 견줌 결과를 못 받았으면 거의 같음인지 모른다고 알린다.
    const 거의 = new Set(목록칸(견줌 && 견줌.near).filter((x) => x && typeof x === 'object').map((x) => `${x.route}|${x.device}`));
    const 거의같음 = [];
    const 항목 = [];
    for (const 쪽 of 대상) for (const [기기, x] of Object.entries(런.shots[쪽])) {
      (새.shots[쪽] = 새.shots[쪽] || {})[기기] = { ...x, run: 런.run };
      항목.push(`${기준폴더}/${x.file}=${path.join(사진, ...x.file.split('/'))}`);
      if (거의.has(`${쪽}|${기기}`)) 거의같음.push({ route: 쪽, device: 기기, file: x.file });
    }
    새.shots = 정렬객체(Object.fromEntries(Object.entries(새.shots).map(([k, v]) => [k, 정렬객체(v)])));
    const 새axe = { ...옛axe };
    if (옵션.전부) for (const k of Object.keys(새axe)) if (없어짐.has(k) && !흔들림.has(k)) delete 새axe[k];
    // 그 회차에 axe가 안 돈 쪽(axe.json에 열쇠 없음 — 위반 0은 {})은 옛 기준을 둔다: 지우면 다음 점검이 옛 치명 위반까지 새것으로 센다
    // axe는 그림이 흔들려 빠진 쪽에서도 돈다 — 고른 쪽(--전부면 모든 쪽)의 axe 결과는 그림 유무와 상관없이 그 회차 것으로
    const axe못돎 = [];
    const axe대상 = new Set([...대상.flatMap((쪽) => Object.keys(런.shots[쪽] || {}).map((기기) => `${쪽}|${기기}`)),
      ...Object.keys(런axe).filter((k) => 옵션.전부 || 대상.includes(k.split('|')[0]))]);
    for (const k of axe대상) {
      if (Object.prototype.hasOwnProperty.call(런axe, k)) 새axe[k] = 런axe[k];
      else axe못돎.push(k);
    }
    const 새방 = path.join(방, 'new');
    fs.mkdirSync(새방, { recursive: true });
    fs.writeFileSync(path.join(새방, 'manifest.json'), `${JSON.stringify(새, null, 1)}\n`);
    fs.writeFileSync(path.join(새방, 'axe.json'), `${JSON.stringify(정렬객체(새axe), null, 1)}\n`);
    항목.push(`${기준폴더}/manifest.json=${path.join(새방, 'manifest.json')}`, `${기준폴더}/axe.json=${path.join(새방, 'axe.json')}`);
    const r = await 올리기({ ...옵션, 항목, 지움, 기준: 커밋 || undefined, 전부: false, 원본: undefined, 공개폴더: undefined });
    return { ...r, 기준갱신: { ...요약, 쪽: 대상, 지운쪽: 지움.length, axe못돎, 거의같음, 거의같음모름: !견줌 } };
  } finally {
    fs.rmSync(방, { recursive: true, force: true, maxRetries: 3 });
  }
}

// ── 명령줄 ──────────────────────────────────────────────────────────────────

const 사용법 = `사용법
  node tools/공개.js 올리기 <항목…> [--원본 <폴더>] [--공개폴더 <앞>] [--지움 <공개경로>] [--기준 <커밋> | --기준폴더 <폴더>]
                          [--전부] [--줄끝도] [--토큰 <값> | --토큰안함] [--허용 <공개경로>] [--만 <공개경로>] [--후보폴더 <폴더>] [--위에 <커밋>] [--json]
                          [--공개전점검건너뜀 "<까닭>"]
  node tools/공개.js 올리기 <항목…> -m "<메시지>" --실행 --계획 <해시> --검수없이 "<미리 보기가 적어 준 검수 한 줄>" [--재실행] [--기다림 <분>] [--점검기다림 <분>]
                          [--다시걸기안함] [--유실간격 <분>]
  node tools/공개.js 확인 <커밋> [--부터 <커밋>] [--재실행] [--기다림 <분>] [--점검기다림 <분>] [--점검안함] [--다시걸기안함] [--유실간격 <분>] [--json]
  node tools/공개.js 채우기 [<공개경로 glob>…] [--json]
  node tools/공개.js 기준 [--점검 <실행 id>] [<쪽 경로…> | --전부] [-m "<메시지>" --실행 --계획 <해시> --검수없이 "<한 줄>"] [--json]
  항목: <공개경로>=<로컬 파일·폴더>, 또는 --원본 아래 <경로>.
  검수: 이 변경을 깨 본 기록(node tools/검수.mjs 깨보기)을 도구가 찾아 커밋 글에 한 줄로 적는다. 기록이 없어도 나간다. 깨지는 시험으로 확인한 흠을 고치지도 넘기지도 않은 채
  그 파일이 그대로 나갈 때만 멈춘다. 예전 검수묶음으로 연 검수가 아직 남았으면 --검수 <이름·폴더>를 그대로 받는다.
  공개 전 점검: 바뀐 HTML 쪽을 후보 · 앞 공개본으로 로컬에서 직접 열어(처음 3초 + 창 390→1440) 새 axe 치명 위반 · 잡히지 않은 오류를 막는다.
  의도한 것이거나 점검이 틀렸으면 --공개전점검건너뜀 "<까닭>"(까닭은 커밋 메시지에 남는다). 크롬이 없으면 「못 잼」으로 알리고 막지 않는다.
  되돌린 것: 두 주 안에 되돌려 둔 변경(「되돌림: …」 공개)이 원고에 남아 있거나 그 자리를 다시 고쳤으면 멈춘다. 그 변경을 빼거나, 고친 판이면 --되돌림풀기 <알려 준 되돌림 커밋,…>을 붙인다.
  Pages 유실: 올린 뒤 · 확인에서 바이트 대조가 시간을 넘기면 main 머리의 Pages 실행을 deploy 로그로 가른다. 빈칸 · 멈춤 꼴(GitHub 쪽에서 배포가
  나가지 못함)이면 main 머리가 아직 그 커밋일 때만 내용이 같은 빈 커밋 「Pages 다시 걸기 — <커밋> 배포 유실」(멈춤은 「… 배포 멈춤」)을 강제 없이
  올려 새 배포를 건다(한 번 부를 때 한 번 — 다시 건 것도 사라지면 확인을 이어서 부른다). 다시 건 배포까지 사라진 연달아 유실이면 그 유실이 끝난 뒤
  --유실간격(기본 15분, 0이면 바로)을 도구가 기다렸다가 Pages를 한 번 더 보고 그대로일 때만 건다. 확인은 대조 전에 이미 끝난 유실을 먼저 본다.
  겹침 · 러너 줄 · 취소는 알리기만 한다. --다시걸기안함이면 Pages 실행을 보지도 걸지도 않는다.
  공통: --사본 <bare 폴더> · --새사본 · --원격주소 <url> · --주소 <사이트> · --간격 <초> · --작성자 "이름 <메일>"
  자세한 설명은 파일 머리.`;

function 인자읽기(argv) {
  const [명령, ...나머지] = argv;
  if (!명령 || ['--help', '-h', '도움말'].includes(명령)) return { 도움말: true };
  if (!['올리기', '확인', '채우기', '기준'].includes(명령)) throw new 사용법오류(`모르는 명령: ${명령} (올리기 · 확인 · 채우기 · 기준)`);
  const 옵션 = { 명령, 항목: [], 지움: [], 허용: [], 만: [], 쪽: [], 메시지: '', 실행: false, json: false };
  const 메시지 = [];
  for (let i = 0; i < 나머지.length; i++) {
    const a = 나머지[i];
    const 값 = () => {
      if (i + 1 >= 나머지.length) throw new 사용법오류(`${a} 뒤에 값이 없다`);
      return 나머지[++i];
    };
    if (a === '--') { 옵션.항목.push(...나머지.slice(i + 1)); break; }
    else if (a === '-m' || a === '--메시지') 메시지.push(값());
    else if (a === '-F' || a === '--메시지파일') 옵션.메시지파일 = 값();
    else if (a === '--원본') 옵션.원본 = 값();
    else if (a === '--공개폴더') 옵션.공개폴더 = 값();
    else if (a === '--지움') 옵션.지움.push(값());
    else if (a === '--기준') 옵션.기준 = 값();
    else if (a === '--기준폴더') 옵션.기준폴더 = 값();
    else if (a === '--허용') 옵션.허용.push(값());
    else if (a === '--만') 옵션.만.push(값());
    else if (a === '--토큰') 옵션.토큰 = 값();
    else if (a === '--후보폴더') 옵션.후보폴더 = 값();
    else if (a === '--위에') 옵션.위에 = 값();
    else if (a === '--계획') 옵션.계획 = 값();
    else if (a === '--검수') 옵션.검수 = 값();
    else if (a === '--검수없이') {
      const 까닭 = 값();
      if (!까닭.trim() || 까닭.startsWith('--')) throw new 사용법오류('--검수없이 뒤에 까닭을 적는다(커밋 메시지에 남는다)');
      옵션.검수없이 = 까닭;
    }
    else if (a === '--검수저장소') 옵션.검수저장소 = 값();
    else if (a === '--부터') 옵션.부터 = 값();
    else if (a === '--점검') 옵션.점검 = 값();
    else if (a === '--쪽') 옵션.쪽.push(값());
    else if (a === '--공개전점검건너뜀') {
      const 까닭 = 값();
      if (!까닭.trim() || 까닭.startsWith('--')) throw new 사용법오류('--공개전점검건너뜀 뒤에 까닭을 적는다(커밋 메시지에 남는다)');
      옵션.공개전점검건너뜀 = 까닭;
    }
    else if (a === '--사본') 옵션.사본 = 값();
    else if (a === '--원격주소') 옵션.원격주소 = 값();
    else if (a === '--주소') 옵션.주소 = 값();
    else if (a === '--저장소이름') 옵션.저장소이름 = 값();
    else if (a === '--기다림') 옵션.기다림 = Number(값());
    else if (a === '--점검기다림') 옵션.점검기다림 = Number(값());
    else if (a === '--간격') 옵션.간격 = Number(값());
    else if (a === '--유실간격') 옵션.유실간격 = Number(값());
    else if (a === '--작성자') {
      const m = /^(.+?)\s*<([^>]+)>$/.exec(값());
      if (!m) throw new 사용법오류('--작성자는 "이름 <메일>" 꼴이다');
      옵션.작성자 = { 이름: m[1], 메일: m[2] };
    }
    else if (a === '--실행') 옵션.실행 = true;
    else if (a === '--json') 옵션.json = true;
    else if (a === '--전부') 옵션.전부 = true;
    else if (a === '--되돌림풀기') {
      옵션.되돌림풀기 = [...(옵션.되돌림풀기 || []), ...값().split(',')]; // 되돌리기가 만든 한 줄에 이미 하나가 붙어 있을 수 있다
      if (!옵션.되돌림풀기.every((x) => /^[0-9a-f]{7,40}$/.test(x))) throw new 사용법오류('--되돌림풀기 뒤에는 멈출 때 알려 준 되돌림 커밋을 적는다');
    }
    else if (a === '--줄끝도') 옵션.줄끝도 = true;
    else if (a === '--토큰안함') 옵션.토큰안함 = true;
    else if (a === '--새사본') 옵션.새사본 = true;
    else if (a === '--재실행') 옵션.재실행 = true;
    else if (a === '--점검안함') 옵션.점검안함 = true;
    else if (a === '--다시걸기안함') 옵션.다시걸기안함 = true;
    else if (a === '--색인알림안함') 옵션.색인알림안함 = true;
    else if (a.startsWith('-')) throw new 사용법오류(`모르는 인자: ${a}`);
    else 옵션.항목.push(a);
  }
  for (const k of ['기다림', '점검기다림', '간격', '유실간격']) if (옵션[k] != null && !(옵션[k] >= 0)) throw new 사용법오류(`--${k}는 0 이상 숫자다`);
  if (옵션.메시지파일) 메시지.push(fs.readFileSync(옵션.메시지파일, 'utf8'));
  옵션.메시지 = 메시지.join('\n\n');
  if (명령 === '확인') {
    if (옵션.항목.length !== 1) throw new 사용법오류('확인할 커밋 하나를 준다');
    옵션.커밋 = 옵션.항목[0];
  }
  return 옵션;
}

const 시각글 = (ms) => new Date(ms + 9 * 3600 * 1000).toISOString().slice(5, 16).replace('T', ' ');

function 인용(a) {
  return /^[\w@%+=:,./가-힣-]+$/.test(a) ? a : `"${a.replace(/(["$`])/g, '\\$1')}"`;
}

function 올리기글(r, argv) {
  const 머리 = {
    '미리 보기': '[미리 보기] 아직 올리지 않았다',
    '올릴 것 없음': `[올릴 것 없음] ${r.이유 || ''}`,
    '걸림': `[걸림] ${r.이유}`,
    '멈춤': `[멈춤] ${r.이유}`,
    '올림': `[올림] origin/main ← ${짧게(r.커밋)}`,
    '올림·확인 덜 됨': `[올림·확인 덜 됨] origin/main ← ${짧게(r.커밋)} — push는 됐다. 아래 확인을 다시: node tools/공개.js 확인 ${짧게(r.커밋)}`,
    '실패': `[실패] ${r.이유}`,
  }[r.결과] || `[${r.결과}] ${r.이유 || ''}`;
  const 줄 = [머리];
  if (r.위요약) 줄.push(`공개본 ${짧게(r.위요약.커밋)} (${시각글(r.위요약.시각)} KST · ${r.위요약.제목})${r.다시한수 ? ` · origin이 움직여 ${r.다시한수}번 다시 함` : ''}`);
  if (r.기준) 줄.push(`3방향 기준: ${r.기준.커밋 ? `공개 커밋 ${짧게(r.기준.커밋)}` : `폴더 ${r.기준.폴더}`}`);
  if (r.항목 && r.항목.length) {
    줄.push(`바뀔 파일 ${r.항목.length}개 · 계획 ${r.계획}`);
    for (const x of r.항목) {
      줄.push(`  ${x.종류.padEnd(2)}  ${x.경로}${x.종류 === '지움' ? '' : `  ${바이트글(x.크기)}`}  ${x.방법}`);
      for (const t of (x.토큰 || []).slice(0, 6)) 줄.push(`        ${t.참조}?v=${t.전} → ${t.후}${t.꼬리 ? ' (꼬리 맞춤)' : ''}`);
      if ((x.토큰 || []).length > 6) 줄.push(`        … 외 ${x.토큰.length - 6}개`);
    }
  }
  if (r.건너뜀 && r.건너뜀.length) {
    줄.push(`건너뜀 ${r.건너뜀.length}개`);
    for (const x of r.건너뜀.slice(0, 30)) 줄.push(`  ${x.경로} — ${x.이유}`);
    if (r.건너뜀.length > 30) 줄.push(`  … 외 ${r.건너뜀.length - 30}개`);
  }
  if (r.검사) {
    const s = r.검사;
    줄.push(`검사 — 도구 이름(${r.규칙출처}) 글 ${s.글}·MP3 ${s.mp3} · 제작 표시 미디어 ${s.미디어} · AI 이름 더한 줄 ${s.더한줄} · 이 PC 경로 더한 줄 ${s.경로줄} · 저장 용량 새 blob ${s.새blob}개 ${바이트글(s.새바이트)}`);
  }
  if (r.공개전점검) 줄.push(...공개전점검.점검글(r.공개전점검));
  if (r.결과 === '미리 보기' && r.검수) 줄.push(r.검수.통과 ? `검수: ${r.검수.줄}` : `검수: ${r.검수.사유.join(' / ')}`);
  if (r.엇갈림) 줄.push(...엇갈림글(r.엇갈림, argv, r.결과));
  for (const x of r.걸림 || []) 줄.push(`  걸림 [${x.검사}] ${x.경로 || ''} — ${x.이유}`);
  for (const x of r.알림 || []) {
    줄.push(`  알림 [${x.검사}] ${x.경로 || ''} — ${x.이유}`);
    if (x.예) 줄.push(`        예: ${x.예.join(', ')}`);
  }
  if (r.후보폴더) 줄.push(`후보 파일을 써 둠: ${r.후보폴더} (후보.json)`);
  if (r.결과 === '미리 보기' && (argv || []).includes('--위에')) {
    줄.push('--위에로 지난 공개를 재현한 미리 보기다 — 올리는 명령은 없다');
  } else if (r.결과 === '미리 보기') {
    // 메시지는 값째 뺀다 — 미리 보기에 준 값을 큰따옴표로 다시 찍으면 허용 줄(작은따옴표 글자 그대로) 밖이 된다
    const 값뺄 = new Set(['--후보폴더', '-m', '--메시지', '-F', '--메시지파일']);
    const 남길 = (argv || []).filter((a, i, all) => a !== '--json' && !값뺄.has(a) && !(i > 0 && 값뺄.has(all[i - 1])));
    const 엇갈림있음 = r.엇갈림 && r.엇갈림.셈 && (r.엇갈림.셈['①'] || r.엇갈림.셈['②']);
    줄.push(엇갈림있음 ? '한 번에 올리려면(위 import ①·② 영향을 확인한 뒤):' : '올리기:');
    // 판정기 상시 허락 꼴 그대로 보인다(앞머리 git diff · 작은따옴표 메시지 · 파이프 없이) — 다른 꼴이면 「Production Deploy」로 막힌다
    줄.push(`  git diff --quiet origin/master -- tools/공개.js && node tools/공개.js ${남길.map(인용).join(' ')} -m '<메시지>'${남길.includes('--검수') || 남길.includes('--검수없이') ? '' : ` --검수없이 '${r.검수?.줄 || '깨 보지 않고 나감'}'`} --실행 --계획 ${r.계획}`);
  }
  if (r.확인) 줄.push(...확인글(r.확인));
  if (r.색인알림) 줄.push(색인알림글(r.색인알림));
  if (r.주의) 줄.push(`주의: ${r.주의}`);
  return 줄.join('\n');
}

/**
 * 1단계 미리 보기 명령: 받은 명령에 --만 <경로>…를 붙인다(-- 뒤 항목 앞에). 받은 --만·실행·계획·메시지·기다림 인자는 뺀다.
 * 명령줄이 없으면 붙일 인자만.
 */
function 단계명령(argv, 경로들) {
  const 덧 = 경로들.flatMap((p) => ['--만', p]);
  if (!argv || !argv.length) return `(같은 명령에) ${덧.map(인용).join(' ')}`;
  const 값뺄 = new Set(['--만', '--후보폴더', '--계획', '--검수', '--검수없이', '-m', '--메시지', '-F', '--메시지파일', '--기다림', '--점검기다림', '--간격', '--유실간격']);
  const 그냥뺄 = new Set(['--json', '--실행', '--재실행', '--점검안함', '--다시걸기안함']);
  const 남길 = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--') { 남길.push(...argv.slice(i)); break; }
    if (값뺄.has(argv[i])) i++;
    else if (!그냥뺄.has(argv[i])) 남길.push(argv[i]);
  }
  const k = 남길.indexOf('--');
  const 명령 = k < 0 ? [...남길, ...덧] : [...남길.slice(0, k), ...덧, ...남길.slice(k)];
  return `node tools/공개.js ${명령.map(인용).join(' ')}`;
}

/** import 이름 엇갈림 줄: 세 짝 수, ①·②·알 수 없음의 예, 미리 보기면 나눔(1단계 --만 명령) */
function 엇갈림글(e, argv, 결과) {
  if (e.오류) return [`import 이름 — 세지 못했다: ${e.오류}`];
  const s = e.셈;
  const 덧 = [
    e.새주소 ? `처음 쓰는 ?v= 주소라 ①에서 뺀 이름 ${e.새주소}개` : '',
    e.알수없음.length ? `export * 때문에 모르는 이름 ${e.알수없음.length}개` : '',
  ].filter(Boolean);
  const 줄 = [`import 이름(캐시 10분) — ① ${s['①']}짝 · ② ${s['②']}짝 · ③ ${s['③']}짝 · 바뀐 모듈 ${e.모듈.바뀐}개 · 읽은 모듈 ${e.모듈.읽음}개${덧.length ? ` · ${덧.join(' · ')}` : ''}`];
  const 보기 = (종류, 설명) => {
    const 짝 = e.짝.filter((x) => x.종류 === 종류);
    if (!짝.length) return;
    줄.push(`  ${종류} ${설명}`);
    for (const x of 짝.slice(0, 5)) 줄.push(`    ${짝글(x)}`);
    if (짝.length > 5) 줄.push(`    … 외 ${짝.length - 5}짝`);
  };
  보기('①', '새 판이 바뀐 모듈의 옛 판에 없는 이름을 부른다 — 옛 판이 캐시에 남은 사람은 10분 동안 깨진다');
  보기('②', '바뀐 모듈의 옛 판이 새 판에서 없어진 이름을 부른다 — 옛 판이 캐시에 남은 사람은 10분 동안 깨진다');
  if (s['③']) 줄.push('  ③ 새 판끼리 안 맞는다 — 아래 걸림·알림(캐시와 상관없이 깨진다)');
  if (e.알수없음.length) {
    const 예 = e.알수없음.slice(0, 3).map((x) => `${x.부르는} → ${x.대상}: ${x.이름}`).join(' · ');
    줄.push(`  알 수 없음(export * 너머라 세지 않았다 — 손으로 본다): ${예}${e.알수없음.length > 3 ? ' …' : ''}`);
  }
  if (e.나눔 && 결과 === '미리 보기') {
    const 먼저 = e.나눔['1단계'];
    if (!먼저.length) 줄.push('  옛 화면과도 맞는 모듈이 없어 나눠 올릴 수 없다 — 없애는 이름을 한동안 남긴 판을 먼저 올린다');
    else {
      줄.push(`  두 번에 나눠 올린다 — 1단계(옛 화면과도 맞는 쪽) ${먼저.length}개: ${먼저.join(', ')}`);
      if (!(argv || []).includes('--위에')) 줄.push(`    ${단계명령(argv, 먼저)}`);
      줄.push(`  2단계(나머지 ${e.나눔['2단계'].length}개): 1단계 바이트 대조가 같아진 때부터 10분 뒤 --만 없이 다시 미리 보기${e.나눔.남는.length ? ` — 2단계에도 엇갈림 ${e.나눔.남는.length}짝이 남아 그때 다음 나눔이 나온다` : ''}`);
    }
  }
  return 줄;
}

function 확인글(c) {
  // Pages 유실을 살폈으면 그 줄이 먼저다 — 아래 바이트 대조 · 배포 점검은 다시 건 배포까지 본 마지막 결과다
  const 줄 = c.배포 ? 배포살핌글(c.배포) : [];
  const d = c.대조;
  if (d) {
    줄.push(d.통과 ? `바이트 대조 ${d.같음}/${d.전체} 같음 (${d.초}초, ${d.바퀴}바퀴)` : `바이트 대조 실패 ${d.같음}/${d.전체} (${d.초}초 기다림)`);
    if (d.뒤바뀜) 줄.push(`  그 뒤 커밋이 다시 바꾼 ${d.뒤바뀜.length}개는 지금 main(${짧게(d.뒤머리)}) 판으로 대조: ${d.뒤바뀜.slice(0, 5).join(', ')}${d.뒤바뀜.length > 5 ? ' …' : ''}`);
    for (const x of (d.다름 || []).slice(0, 20)) 줄.push(`  다름 ${x.경로} — 기대 ${x.기대}, 받음 ${x.상태 || '연결 실패'}${x.크기 != null ? ` · ${x.크기}바이트` : ''}${x.오류 ? ` · ${x.오류}` : ''}`);
  }
  const p = c.점검;
  if (p) {
    if (p.결과 === '통과') 줄.push(`배포 점검 통과 — 실행 ${p.실행}${p.뒤커밋 ? `(뒤 커밋 ${짧게(p.커밋)}의 점검이 내 커밋을 품는다)` : ''}${p.재실행 ? ' · 한 번 다시 돌려 통과' : ''}`);
    else if (p.결과 === '실패') {
      줄.push(`배포 점검 실패 — 실행 ${p.실행} ${p.결론 || ''} · 실패 단계: ${(p.실패단계 || []).join(', ') || '모름'} · ${p.주소 || ''}${p.재실행 ? ' (다시 돌려도 실패)' : ''}`);
      if (p.재실행오류) 줄.push(`  다시 돌리지 못했다: ${p.재실행오류}`);
    } else 줄.push(`배포 점검 ${p.결과} — ${p.이유 || ''}${p.실행 ? ` (실행 ${p.실행} ${p.상태 || ''})` : ''}`);
    if (p.세부) 줄.push(...점검세부글(p.세부));
  }
  if (c.오류) 줄.push(`확인 중 오류(push는 됐다): ${c.오류}`);
  return 줄;
}

const 기기말 = { desktop: '컴퓨터', mobile: '휴대폰' };
const 쪽이름 = (x) => `${(x && x.route) || '?'} ${기기말[x && x.device] || (x && x.device) || ''}`.trim();
/** 결과 JSON의 목록 칸 — 옛·부분 결과에 칸이 없어도 출력이 터지지 않게(push 뒤 출력이라 종료 코드가 깨진다) */
const 목록칸 = (v) => (Array.isArray(v) ? v : []);
/** 배포 점검 6단계(기준 이미지·접근성) 결과 줄 */
function 점검세부글(s) {
  const 줄 = [];
  const v = s.기준이미지, a = s.접근성;
  if (v) {
    const 달라짐 = 목록칸(v.changed), 없음 = 목록칸(v.missing), 흔들림 = 목록칸(v.unstable);
    if (!v.baseline) 줄.push(`  기준 이미지 — 아직 없다. 이 회차 캡처를 처음 기준으로: node tools/공개.js 기준 --점검 ${s.실행} --전부`);
    else {
      줄.push(`  기준 이미지 — 쪽 ${v.checked ?? '?'}장 · 같음 ${v.same ?? '?'} · 달라짐 ${달라짐.length} · 기준 없음 ${없음.length} · 흔들림 ${흔들림.length}${v.envChanged ? ` · 점검 환경 바뀜(${v.envChanged})` : ''}`);
      for (const x of 달라짐.slice(0, 8)) 줄.push(`    달라짐 ${쪽이름(x)} ${Number(x.percent).toFixed(2)}%${x.rows ? ` (위에서 ${x.rows[0]}~${x.rows[1]}px)` : ''}`);
      if (달라짐.length > 8) 줄.push(`    … 외 ${달라짐.length - 8}개`);
      if (없음.length) 줄.push(`    기준 없음: ${없음.slice(0, 6).map(쪽이름).join(', ')}`);
      if (달라짐.length || 없음.length) 줄.push(`    의도한 변경이면: node tools/공개.js 기준 --점검 ${s.실행} <쪽 경로…>   (차이 그림: 실행 ${s.실행}의 아티팩트 site-check-screens/visual/)`);
    }
    if (흔들림.length) 줄.push(`    흔들림(견주지 않음): ${흔들림.slice(0, 6).map(쪽이름).join(', ')}`);
  }
  if (a) {
    const 새것 = 목록칸(a.fresh);
    const 셈 = (k) => 새것.filter((x) => x && x.impact === k).length;
    줄.push(`  접근성(axe) — ${a.baseline ? '기준에 없던 위반' : '기준 없음, 지금 위반'} 치명 ${셈('critical')} · 심각 ${셈('serious')} · 보통 ${셈('moderate')} · 가벼움 ${셈('minor')}`);
    if (a.baseline) for (const x of 새것.slice(0, 6)) 줄.push(`    ${x.impact} ${x.id} ${String(x.key || '').replace('|', ' ')} ${x.was}→${x.count}곳`);
  }
  return 줄;
}

/** 기준 미리 보기의 거의 같음 알림(11-29) — 올릴 그림 가운데 거의 같음으로 안정한 것과 열어 볼 자리. 막지 않는다. */
function 거의같음글(r, g) {
  const 갱신 = r.기준갱신;
  if (!갱신) return [];
  if (갱신.거의같음모름) return ['  그 회차의 견줌 결과(site-check-result)를 못 받아 거의 같음으로 안정한 그림인지 모른다 — 올리기 전에 그림을 열어 끝까지 그려졌는지 본다'];
  const 거의 = 목록칸(갱신.거의같음);
  if (!거의.length) return [];
  const 줄 = [`  거의 같음으로 안정한 그림 ${거의.length}장 — 그리다 만 그림일 수 있다. 올리기 전에 열어 끝까지 그려졌는지 본다`];
  // 열어 볼 그림이라 줄이지 않고 다 적는다(GPT GA1, 11-29)
  for (const x of 거의) 줄.push(`    ${쪽이름(x)}: ${r.후보폴더 ? path.join(r.후보폴더, ...기준폴더.split('/'), ...String(x.file).split('/')) : x.file}`);
  if (!r.후보폴더) 줄.push(`    그림 받기: gh run download ${g.실행} -R ${기본저장소이름} -n site-check-shots -D <폴더>`);
  return 줄;
}

function 기준글(r, argv) {
  const g = r.기준갱신 || r;
  const 머리 = g.실행 ? `기준 이미지 — 배포 점검 ${g.실행}${g.커밋 ? ` (공개 커밋 ${짧게(g.커밋)})` : ''}의 캡처` : null;
  if (r.결과 !== '고를 것') {
    // 올리는 명령이 같은 회차를 잡게 --점검을 붙여 보인다(그사이 새 회차가 끝나면 계획이 달라진다)
    const 새argv = argv && g.실행 && !argv.includes('--점검') ? [...argv, '--점검', String(g.실행)] : argv;
    const 못돎 = 목록칸(r.기준갱신 && r.기준갱신.axe못돎);
    return [머리, `${r.기준갱신 ? `올릴 쪽 ${r.기준갱신.쪽.length}개${r.기준갱신.지운쪽 ? ` · 지울 그림 ${r.기준갱신.지운쪽}개` : ''}` : ''}`,
      못돎.length ? `  axe가 안 돈 쪽 ${못돎.length}개는 접근성 기준을 옛것으로 둔다: ${못돎.slice(0, 6).join(', ')}` : '',
      ...거의같음글(r, g), 올리기글(r, 새argv)].filter(Boolean).join('\n');
  }
  const 줄 = [머리, '[고를 것] 기준으로 올릴 쪽을 고른다 — 의도한 변경이 있는 쪽만(그 밖의 차이는 회귀일 수 있다)'];
  const v = r.견줌;
  if (!v) 줄.push('  그 회차의 견줌 결과(site-check-result)를 못 받았다 — 쪽 목록만 보인다');
  else {
    if (!v.baseline) 줄.push('  아직 기준이 없다 — 처음 한 번은 --전부');
    for (const x of 목록칸(v.changed)) 줄.push(`  달라짐 ${쪽이름(x)} ${Number(x.percent).toFixed(2)}%${x.rows ? ` (위에서 ${x.rows[0]}~${x.rows[1]}px)` : ''}`);
    if (목록칸(v.missing).length) 줄.push(`  기준 없음: ${목록칸(v.missing).map(쪽이름).join(', ')}`);
    if (목록칸(v.unstable).length) 줄.push(`  흔들림(기준으로 못 올림): ${목록칸(v.unstable).map(쪽이름).join(', ')}`);
    if (목록칸(v.near).length) 줄.push(`  거의 같음으로 안정(고르면 올리기 전에 그림을 열어 끝까지 그려졌는지 본다): ${목록칸(v.near).map(쪽이름).join(', ')}`);
  }
  줄.push(`  찍힌 쪽 ${목록칸(r.쪽).length}개: ${목록칸(r.쪽).join(' ')}`);
  줄.push(`  예: node tools/공개.js 기준 --점검 ${r.실행} lab/ home   (앞 /는 없어도 된다 · 첫 쪽은 home · 처음 한 번: node tools/공개.js 기준 --점검 ${r.실행} --전부)`);
  return 줄.filter(Boolean).join('\n');
}

function 확인결과글(r) {
  if (r.결과 === '멈춤') return `[멈춤] ${r.이유}`;
  const 줄 = [`[${r.결과}] ${짧게(r.커밋)} (${시각글(r.요약.시각)} KST · ${r.요약.제목})${r.main에있음 ? '' : ' — 아직 origin/main에 없다'}`];
  if (r.빠짐 && r.빠짐.length) 줄.push(`대조에서 뺀 경로 ${r.빠짐.length}개: ${r.빠짐.slice(0, 5).map((x) => `${x.경로}(${x.이유})`).join(', ')}`);
  줄.push(...확인글(r));
  return 줄.join('\n');
}

function 채우기글(r) {
  if (r.결과 === '멈춤') return `[멈춤] ${r.이유}`;
  const 줄 = [`[${r.결과}] ${r.파일.length}개 · ${r.초}초`];
  for (const x of r.파일) 줄.push(`  ${x.상태} ${x.경로} ${x.크기 != null ? 바이트글(x.크기) : ''} ${x.초}초 · x-cache ${x.캐시 || '-'}`);
  return 줄.join('\n');
}

async function main(argv = process.argv.slice(2)) {
  let 옵션;
  try {
    옵션 = 인자읽기(argv);
  } catch (e) {
    if (!(e instanceof 사용법오류)) throw e;
    console.error(`${e.message}\n${사용법}`);
    return 2;
  }
  if (옵션.도움말) { console.log(사용법); return 0; }
  if (!옵션.json) 옵션.알리기 = (글) => console.error(`… ${글}`);
  let r;
  try {
    r = 옵션.명령 === '올리기' ? await 올리기(옵션) : 옵션.명령 === '확인' ? await 확인(옵션) : 옵션.명령 === '기준' ? await 기준(옵션) : await 채우기(옵션);
  } catch (e) {
    if (e instanceof 사용법오류) { console.error(`${e.message}\n${사용법}`); return 2; }
    r = { 결과: '실패', 이유: e.message };
  }
  if (옵션.json) console.log(JSON.stringify(r, null, 2));
  else console.log(옵션.명령 === '올리기' ? 올리기글(r, argv) : 옵션.명령 === '확인' ? 확인결과글(r) : 옵션.명령 === '기준' ? 기준글(r, argv) : 채우기글(r));
  if (!옵션.json && 좋은결과.has(r.결과)) {
    try { require('./현장주입.js').도구안내({ 단계: ['공개'], 도구: ['공개.js'], 최대: 3, 머리말: 'synk.im 공개 주의' }); } catch {}
  }
  return 좋은결과.has(r.결과) ? 0 : 1;
}

if (require.main === module) main().then((code) => { process.exitCode = code; });

module.exports = {
  올리기, 확인, 채우기, 기준, 인자읽기, main,
  _시험: { 포털복귀승인, PC피드읽기, 판번호맞춤, 토큰맞춤, 토큰고치기, 토큰값, 참조풀기, 점검규칙읽기, 검사하기, 더한줄, 계획해시, 바이트대조, 점검기다리기, 줄끝만다름, 공개경로, 올리기글, 확인결과글, 기준글, 점검결과받기, 쪽되살리기, glob식, git도구, 차례읽개, 관문모듈, 관문모듈다름, 항목모으기, 배포로그꼴, 배포살핌글 },
};
Object.assign(module.exports._시험, { 색인알리기, 색인건너뜀, 색인결과, 색인알림글, 단계명령 });
