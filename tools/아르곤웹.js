#!/usr/bin/env node
'use strict';
/**
 * 아르곤웹 — Gemini 웹 「카본」 · 사고 수준 가장 높은 단계(11-11 유호님 「전부 카본(max)」)에 사진 · 글 파일을 올려 묻고 답을 파일로 받는다. 굽기 전 지시문의 기계 점검도 한다(2026-10-31).
 *
 *   node tools/아르곤웹.js 점검 <지시문 파일…> [--json] [--없이 <항목,…>]
 *        굽기 전 지시문(작업 JSON 배열 · 「## 컷」 마크다운 · 글 한 편)을 길이 · 필수 문장 · 충돌 · 좌우 표기로 본다. 빠짐 · 넘침이 있으면 종료 1.
 *        항목: 길이 · 영상 · 나이 · 점 · 결 · 글자 · 혼자 · 충돌 · 좌우 · 비율 (--없이 혼자,좌우 처럼 뺀다 — 단체 컷 등)
 *   node tools/아르곤웹.js 보내기 <작업.json…> [--이름 <줄 이름>] [--역할 <맹검|카본검수|현지어대조|기본>] [--줄 <c,d…>] [--덮어쓰기] [--차례없이 --u <번호> [--계정 <이름>]] [--공간 <작업 공간>]
 *   node tools/아르곤웹.js 보내기 --파일 <사진·글…> --지시문 <지시문 파일> --답 <답.md> [--머리 <답 머리 글>]
 *        공용 차례(gemini)를 잡고 → 작업마다 새 대화(새 탭)에 올려 보내고 → 답을 파일로 받고 → 내려놓는다.
 *        한 차례(보내기 · 읽기 6번 · 20분)를 넘길 것 같으면 내려놓고 다시 줄을 선다. 답 파일이 이미 있는 작업은 건너뛴다.
 *   node tools/아르곤웹.js 읽기 <작업.json…> [같은 선택]
 *        보낸 대화를 같은 작업 공간의 탭에서 읽는다(열린 탭은 옮기거나 새로 고치지 않는다). 탭에 없고 보냄 표시가 있으면 빈 탭 하나로
 *        같은 계정 첫 화면의 사이드바 최근 대화(보낸 지 20분 안이면 8개, 지나면 15개)를 차례로 열어 지시문 전체 · 그림 수가 맞는 대화를 찾아
 *        답을 읽고, 표시 · 결과에 그 주소를 남긴다(11-08). 어디에도 없고 보낸 지 20분이 지났으면 표시를 <답>.안보내짐.json으로 옮긴다 —
 *        다음 보내기가 다시 보낸다. 지시문이 같은데 첨부가 다르거나 같은 대화가 여럿이면 「헷갈림」으로 멈추고 손에 넘긴다(표시는 그대로).
 *   node tools/아르곤웹.js 확인 [--이름 <줄 이름>] [--줄 <c> | --여러줄] [--차례없이 --u <번호> --계정 <이름>] [--공간 <작업 공간>]
 *        차례를 잡고 그 줄 계정의 새 대화 화면만 열어 「Google 계정 … @」 표시가 차례의 계정과 같은지 본다 — 올리기 · 보내기 없음(11-07).
 *        줄을 안 고르면 첫 줄(a), --줄 c면 c 줄, --여러줄이면 먼저 비는 줄.
 *
 * 여러 줄(11-12): 줄은 공용 차례의 `줄들`이 정한다(a 77yuhbs · b unmet25 · c 77unmet · d synk.yuh · e unmet22 · f yuhobuilds · g unmet23 · h unmet29(12-17) — 모두 메인 ego Profile 7).
 *   보내기는 줄을 안 고르면 모든 켜진 줄 가운데 먼저 비는 줄로(12-07부터 역할 차례로 쓴 차례.py --줄 — 아래 「역할 계정」), --줄 c,d면 그 줄만(--b줄만 = --줄 b,
 *   --두줄 · --여러줄 = 고르지 않음). 보냄 표시가 남은 작업(읽기)은 보낸 줄 · 보낸 공간에서만 읽는다 — 표시의 「줄」(없으면 계정 이름을 차례 줄과
 *   맞춘다 · 옛 표시는 a)로 서고, 그 줄이 꺼졌으면 「안 함」으로 남긴다(다시 보내지 않는다). 공간은 줄마다 따로(a는 기본 공간, 다른 줄은 끝에
 *   「-<키>」). 한 브라우저에서 여러 줄이 함께 돌아도 「올리기 ~ 보내기 누르기 직전」은 아래 올리기 잠금으로 한 건씩이고, 답을 기다리는 동안만
 *   겹친다 — 차례는 이 도구(여러줄 세션)끼리만 메인 ego 줄을 함께 쥐게 하고, 굽기 같은 보통 세션과는 섞지 않는다(차례.py 「한 브라우저 줄끼리」).
 *   a 말고 다른 줄에서 화면 계정이 다르면(로그아웃 · 다른 계정) 그 줄을 끄고(차례 `끄기`) 그 건을 다른 줄로 다시 선다. 차례가 ego=<서버>를 주는 줄은
 *   그 이름 붙은 ego 브라우저(프로필 Default, 공간 synk-argon-web-<키>)에서 돌린다 — 안 떠 있으면 띄우고 붙어 본다.
 *   한 건마다 공용차례 폴더 gemini.아르곤웹.jsonl에 줄 · 계정 · 역할 · 할 일 · 결과 한 줄을 남긴다(줄마다 하루 몇 건 받았나 — 차례.py gemini 쓰임).
 * 검수는 agy로(12-24 유호님 「웹으로 하지말고 1월 3일까지는 agy검수 필요할때는 전부 cli 나 터미널로 빠르게 진행해」): 역할이 맹검 · 카본검수 · 현지어대조이거나
 *   --검수를 준 보내기는 2027-01-03까지 웹 줄에 서지 않고 agy 터미널이 받아 같은 답 파일에 쓴다(tools/lib/카본agy보내기.js). 꼭 웹이어야 하면 --통로 웹.
 * 역할 계정(12-07 유호님 「계정마다 역할별로 세션 나눠서 집행하면 서버에 문제가 없을것같은데」): 보내기는 --역할(없으면 기본)이 먼저 쓸 계정 차례로
 *   줄에 선다 — 맹검은 77yuhbs(a)부터, 기본(이미지 확인 · 카본 판 심사 · 그 밖)은 yuhobuilds(f)부터, 그 뒤는 표의 다음 계정과 남은 줄
 *   (tools/lib/제미나이역할.js · agy 구독 통로와 같은 표). 공용 차례 「--줄 f,b,a」가 그 차례로 빈 줄을 잡는다(먼저 선 표가 먼저인 규칙은 그대로).
 *   서버 오류(답 대신 「오류가 발생했습니다」) · 사라짐 · 빈 답이면 그 줄을 30분, 사용량 한도면 3시간 쉬게 하고(공용차례 폴더 <줄>.쉼) 새 보내기는
 *   쉬지 않는 다른 줄로 보낸다 — 한도로 못 보낸 건과 서버 오류로 한 번 다시 보내는 건은 다른 줄로 다시 선다. 켜진 줄이 모두 쉬면 쉬는 줄도 쓴다.
 *   큰 일(지시문과 글 파일이 100KB 넘음)의 서버 오류 · 사라짐 · 빈 답은 일 탓이라 줄을 쉬게 하지 않고(12-17), 다시 보내는 건은 그 줄을 비켜
 *   다른 계정 줄의 새 창으로 곧장 간다 — 답 파일 옆 <답>.피할줄.json에 오류 난 줄을 날 때마다 적어 다음 부름도 세 시간 비켜 간다(12-17 유호님 「아이디를 다른걸로 해도
 *   되는거고」). 공용 차례의 「내 차례 사이 5분」은 같은 계정 줄에만 걸려(12-17), 다른 계정 줄로 옮겨 설 때는 쉬지 않는다.
 *   줄에서 기다리는 사이 서려던 줄이 쉬게 되면(12-17 — 다른 세션이 그 줄에서 서버 오류를 받음) 잡은 줄을 빈 차례로 세지 않고 내려놓은 뒤 쉬지 않는
 *   줄로 다시 서고, 이것이 켜진 웹 줄 수만큼(설정.쉼헛잡음한도를 주면 그 수) 이어지면 보내지 않고 멈춘다(부른 쪽이 agy로 돌린다).
 *   읽기는 쉼과 상관없이 보낸 줄에서 한다.
 * 새 탭 · 공간 정리(12-07 유호님 「한 세션을 너무 많이써도 되나? 저게 몇날 며칠 열려있는데」): 일마다 새 탭 · 새 대화로 보내고 받으면 그 탭을 닫는다
 *   (빈 탭도 다시 쓰지 않고 닫는다). 차례를 내려놓기 전에 그 차례가 쓴 공간마다 tools/아르곤웹정리.mjs가 빈 탭 · 끝난 대화 탭 · 2시간 넘은 탭을 닫고,
 *   남은 탭이 없으면 공간째(ego 창째) 닫는다 — 다음 차례는 새 창으로 연다. 답이 생기는 중인 탭과 로봇 확인 화면은 두고, 사람이 연 탭이 있으면 창을 둔다.
 * 권한 창(12-09 — Gemini가 보낸 직후 알림 권한을 물어 ego가 공간을 사람 몫으로 넘겼다): 페이지 스크립트가 Gemini로 가기 전 · 보내기 직전 · 기다리는 동안
 *   그 프로필의 gemini.google.com 알림을 「거부」로 덮어 둔다(허용은 하지 않는다 · 덮어쓰기는 스크립트가 붙어 있는 동안만 산다). 이미 사람 몫이 된 공간은
 *   두고 이름만 바꾼 새 공간(<공간>~2 …)에 선다. 그래도 권한 창(위치 같은 다른 권한)이 뜨면 「권한창」 — 보내기 전이면 그 줄을 30분 쉬게 하고 다른 줄로
 *   다시 서고, 보낸 뒤면 같은 줄에서 읽는다. 이어 두 번이면 묶음을 멈춘다.
 *
 * 작업 파일: { "files": [...], "prompt": "<지시문>" | "promptFile": "<파일>", "out": "<답.md>", "shots"?, "head"?, "space"?, "answerMin"?, "사라지면"? }
 *   answerMin은 답을 기다리는 분이다 — 적지 않으면 보내기 20 · 읽기와 확인 12(기본답분, 12-17).
 *   「사라지면": "보통"」은 보낸 글이 사라져 「안 보내짐」으로 한 번 다시 보낼 때만 사고 수준 「보통」을 고르게 한다(12-05 유호님 「그렇게 해」 — 미학 맹검만 단다).
 *   경로는 작업 파일 폴더 기준으로도 쓴다. 첨부는 한 번에 10개까지, 지시문은 4,300자 안(긴 자료는 글 파일로 붙인다).
 *   그림이 4장을 넘으면 보내기 전에 경고한다 — 11-07 그림 8장 한 대화는 두 번 다 대화가 남지 않았다(4장씩은 받음). 멈추지는 않는다:
 *   experiences/drama/qa/제2의나-20261102/조각/실존대조.mjs 모델이 얼굴 조각 5~10장 묶음을 11-04~06에 그대로 받았다.
 *   글 파일은 칩에 보이는 이름(확장자 뺀)으로 확인하니 이름이 서로 달라야 한다.
 *
 * 다시 보내지 않기: 페이지 스크립트(tools/아르곤웹.mjs)가 보내기를 누르기 직전에 `<답>.보냄.json` 표시를 쓰고, 답을 받으면 지운다.
 *   표시가 남은 작업은 보내기를 불러도 「읽기」로 간다. 표시는 손으로 지우지 않는다 — 읽기가 탭 · 사이드바까지 보고 없으면(보낸 지 20분 뒤)
 *   <답>.안보내짐.json으로 옮겨(기록은 남김) 다음 보내기가 다시 보낸다. 사이드바를 거치지 않고 표시를 푸는 길은 없다(같은 질문을 두 번 보내지 않게).
 * Gemini 오류(11-13): 답 대신 「오류가 발생했습니다. / 다시 시도」나 정해진 거절(「저는 언어 모델일 뿐이라 … 도와드릴 수가 없습니다.」 꼴)만 뜨면 답 파일을 쓰지 않고,
 *   대화가 끝났으니 표시를 <답>.안보내짐.json에 덧붙여 옮긴 뒤 「Gemini 오류」로 끝낸다 — 보내기 부름은 1분 쉬고 한 번 다시 보내고, 두 번 이어지면 묶음을
 *   멈춘다. 앞 판이 그런 문구를 답으로 써 둔 파일은 답이 없는 것으로 보고 다시 보낸다 — 옮기거나 지우지 않고, 받으면 그 자리에 쓴다.
 * 작업 표식: 보낼 때마다 지시문 맨 앞에 새 번호 한 줄을 붙이고 보냄 표시에 적는다. 읽기는 그 번호까지 같은 대화만 받는다 — 11-08 미학맹검 대사바뀜이
 *   지시문 · 그림 수가 같은 목소리되풀이 대화를 사이드바에서 집어 남의 답을 제 답으로 적었다(아래 「작업 표식」).
 * 올리기 잠금: 한 ego 브라우저에서 파일 올리기는 한 번에 하나(10-31 a · b 두 줄 동시 올리기에서 첨부 0장) — 이 도구끼리는 임시 폴더 잠금
 *   (%TEMP%/synk-argonweb-upload.lock)으로 지킨다. 11-08부터 gemini 차례를 잡은 뒤, 파일이 있는 보내기 한 건의 「올리기 ~ 보내기 누르기 직전」에만
 *   쥔다(차례를 기다리며 쥐던 앞 판은 줄이 꺼진 7시간 동안 이 PC의 카본을 모두 묶었다). 상한(10분 + 25MB마다 1분, 15분까지)을 넘기면 올리기를
 *   그만두고 잠금을 풀어 「올리기 시간 넘김」으로 묶음을 멈춘다(보내지 않았으니 다시 불러도 된다). 상한 + 3분을 넘겨 살아 쥔 주인은 기다리는 쪽이
 *   「멈춘 주인」으로 치우고 공용차례 README 막힘 기록에 남긴다. 잠금은 이 PC의 모든 줄 · 브라우저에 걸쳐 하나다 — 줄이 다섯이어도 올리기는 한 건씩,
 *   답을 기다리는 동안(한 건 5~12분)만 줄끼리 겹친다(11-12).
 * 차례: 사용자 폴더의 synk-vendor/_공용차례/차례.py(README). 막힘 · 한도 · 동의 창은 누르지 않고 멈춘다 — sorry면 모든 줄을 끈다(차례 `끄기 모두`).
 * 계정: 차례의 `계정` 출력(「gemini-a 77yuhbs https://gemini.google.com/u/2/」)에서 줄 이름 · 번호 · 계정 이름을 함께 받아, 페이지 스크립트가 화면의 계정
 *   표시와 대조한다 — 다르면 올리기 전에 멈춘다. 11-11부터 메인 ego 기본 프로필은 `Profile 7`(a 77yuhbs /u/2 — 줄마다 순번은 위 「여러 줄」).
 *   공간은 그 프로필에 만든다 — 이름이 같은 옛 공간이 다른 프로필에 있으면 멈춘다.
 * 함정: docs/현장노트/gemini_사진.md 「영상 올려 분석시키기」. 시험: node --test tests/아르곤웹.test.js
 * 실행기 원문: 실행마다 .tmp/아르곤웹/<시각-pid-고유값>/stdout.log · stderr.log에 받은 바이트 전체를 남긴다(재시도도 새 폴더).
 *   실행.json에는 작업 · 종료 코드 · 신호 · 바이트 수 · 실행한 스크립트 SHA-256을 남긴다. 원문에는 계정 · 답이 섞일 수 있어 공개하지 않는다.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { StringDecoder } = require('node:string_decoder');
const { spawn, spawnSync } = require('node:child_process');
const { startBrowser, startLock, prepareEgo, startEgoService } = require('./lib/브라우저시작.cjs');
const 제미나이역할 = require('./lib/제미나이역할.js');

const 페이지 = path.join(__dirname, '아르곤웹.mjs');
const 정리페이지 = path.join(__dirname, '아르곤웹정리.mjs'); // 차례를 내려놓기 전에 쓴 공간을 치우는 ego 페이지 스크립트(12-07)
// AI 스튜디오 놀이터 페이지(12-17) — 작업의 곳이 「스튜디오」면 페이지글()이 이것을 붙인다(부르는 쪽 tools/아르곤스튜디오.js)
const 스튜디오페이지 = path.join(__dirname, '아르곤스튜디오.mjs');
// 11-11 유호님이 다시 로그인한 뒤 ego 프로필이 「Profile 7」(유호, 기본)과 「Profile 5」 둘만 남고 Profile 2 · 이름 붙은 공간이 모두 사라졌다 —
// 구글 로그인은 Profile 7에 있고 77yuhbs는 /u/2다(공용 차례 a 줄). 옛 판: 11-07 Profile 2(-p2) · 그 전 「유호」 Profile 1.
const 기본공간 = 'synk-argon-web-p7';
const 기본프로필 = 'Profile 7';
// 11-12 줄은 공용 차례가 정한다(`차례.py gemini 줄들` — 줄 수 · 계정을 여기 박지 않는다). 다른 ego 브라우저에서 도는 줄(차례 `계정`의 ego=<서버>)은
// 그 브라우저의 Default 프로필에서 돈다 — 11-12 19시 b 줄을 둘째 ego gemini-b에 두었다가, 그 로그인이 풀려 있고 새 가족 계정이 Profile 7에 들어와
// 같은 날 메인 ego로 되돌렸다.
const 다른에고프로필 = 'Default';
const 첨부한도 = 10;
const 지시문한도 = 4300;
const 한차례 = { 건: 6, 새건마감: 12 * 60_000, 다시읽기마감: 15 * 60_000 }; // 한 건 3~8분 — 12분 뒤에는 새 건을 시작하지 않는다(20분 안)
const 보내기전실패쉼 = 20_000;
// 답 기다림(분) — 작업이 answerMin을 안 주면 이 값이다. 보내기는 12 → 20(12-16): 12분에 「늦음」으로 끝난 보내기 132건 가운데 83건은 끝내 답을 못 받았다
// (생각 중인 대화의 창을 닫으면 대화가 저장되지 않아 나중 「읽기」가 읽을 것이 없다). 읽기는 이미 끝났거나 멈춘 대화를 보는 일이라 12분 그대로
const 기본답분 = Object.freeze({ 보내기: 20, 읽기: 12 });
const 답기다림분 = (job, mode) => Number(job && job.answerMin) || 기본답분[mode] || 12;
const 그림한도 = 4; // 한 대화 그림 — 11-07 그림 8장 묶음은 두 번 다 대화가 남지 않았다(4장씩은 받음). 경고만 한다(실존대조 얼굴 조각 5~10장은 받았다)
const 풀기기다림 = 20 * 60_000; // 보낸 지 이만큼 지나고 탭 · 사이드바에도 없으면 표시를 「안 보내짐」으로 옮긴다(사이드바 목록이 늦게 바뀐다, 10-19)

const 슬래시 = (p) => String(p).replace(/\\/g, '/');
const 종류 = (f) => (/\.(jpe?g|png|webp|gif|heic)$/i.test(f) ? '사진' : /\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(f) ? '영상' : '글');
const 칩이름 = (f) => path.basename(f).replace(/\.[^.]+$/, '');
const 그림셈 = (files) => (files || []).filter((f) => 종류(f) === '사진').length;
const 표시경로 = (out) => `${out}.보냄.json`;
const 풀린표시경로 = (out) => `${out}.안보내짐.json`;
const 쉬기 = (ms) => new Promise((r) => setTimeout(r, ms));
const 시각 = () => new Date().toLocaleTimeString('sv-SE', { timeZone: 'Asia/Seoul' });
const 차례경로 = () => process.env.SYNK_CHARYE_PY || path.join(os.homedir(), 'Documents', 'synk-vendor', '_공용차례', '차례.py');

// ── 인자 ──

const 참거짓 = new Set(['json', '두줄', 'b줄만', '여러줄', '덮어쓰기', '차례없이', '검색', '검수']); // 검색: tools/아르곤스튜디오.js(Google 검색 근거 켬)
function parseArgs(argv) {
  const o = { _: [], 파일: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const k = a.slice(2);
    if (참거짓.has(k)) { o[k] = true; continue; }
    if (k === '파일') {
      while (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) o.파일.push(argv[++i]);
      if (!o.파일.length) throw new Error('--파일 뒤에 파일이 없다');
      continue;
    }
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Error(`${a} 뒤에 값이 없다`);
    o[k] = v;
    i += 1;
  }
  return o;
}

// ── 작업 ──

function 작업만들기(j, dir, 이름, o = {}) {
  const abs = (p) => (p ? path.resolve(dir, String(p)) : '');
  let prompt = j.prompt != null ? String(j.prompt) : '';
  let 읽기오류 = '';
  if (!prompt && j.promptFile && !j.태스크) {
    try { prompt = fs.readFileSync(abs(j.promptFile), 'utf8').replace(/\r\n?/g, '\n'); } catch (e) { 읽기오류 = `지시문 파일을 못 읽음: ${abs(j.promptFile)}`; }
  }
  const out = abs(j.out);
  const files = (Array.isArray(j.files) ? j.files : []).map(abs);
  // 영상을 붙인 작업은 허락 원문을 따로 적지 않아도 기본 허락으로 그 창의 「동의」를 누른다(12-16, 레퍼런스 분석 포함 — 기본영상동의허락)
  const 허락 = j.동의허락 && String(j.동의허락).trim() ? String(j.동의허락).trim() : (영상작업인가({ files }) ? 기본영상동의허락 : '');
  return {
    이름,
    files,
    prompt: prompt.trim(),
    out,
    shots: abs(j.shots) || (out ? path.dirname(out) : ''),
    head: j.head || o.머리 || '카본 답',
    space: o.공간 || j.space || 기본공간,
    answerMin: j.answerMin || undefined,
    ...(j.태스크 != null ? { 태스크: j.태스크 } : {}),
    sentWaitSec: j.sentWaitSec || undefined,
    // 보낸 글이 사라진 뒤 한 번 다시 보낼 때의 사고 수준(12-05) — 「보통」만 받는다(작업문제가 다른 값을 막는다)
    ...(j.사라지면 != null ? { 사라지면: String(j.사라지면).trim() } : {}),
    // 영상 권리 동의 창(「동영상 제작에 관한 알림」)은 허락 원문이 있는 작업에서만 누른다(11-15 「응, 눌러」). 12-16부터 영상 작업은 기본 허락이 붙는다
    ...(허락 ? { 동의허락: 허락 } : {}),
    읽기오류,
  };
}

function 작업읽기(file, o = {}) {
  const full = path.resolve(file);
  let j;
  try { j = JSON.parse(fs.readFileSync(full, 'utf8')); } catch (e) { return { 이름: path.basename(full), files: [], prompt: '', out: '', 읽기오류: `작업 파일을 못 읽음: ${full} — ${e.message}` }; }
  return 작업만들기(j, path.dirname(full), path.basename(full).replace(/\.json$/i, ''), o);
}

function 깃발작업(o) {
  if (!o.지시문 || !o.답) throw new Error('--파일과 함께 --지시문 <지시문 파일> · --답 <답.md>를 준다');
  return 작업만들기({ files: o.파일, promptFile: o.지시문, out: o.답 }, process.cwd(), path.basename(o.답).replace(/\.[^.]+$/, ''), o);
}

function 작업문제(job) {
  const 문제 = [];
  if (job.읽기오류) 문제.push(job.읽기오류);
  if (job.태스크 != null && (job.태스크 !== true || job.files.length || job.동의허락 || job.사라지면)) return ['오리진 태스크는 첨부, 동의, 재전송 없이 글만 보낸다'];
  if (!job.out) 문제.push('「out」(답 파일)이 없다');
  else if (!fs.existsSync(path.dirname(job.out))) 문제.push(`답 폴더가 없다: ${path.dirname(job.out)}`);
  if (!job.prompt && !job.읽기오류) 문제.push('지시문이 비었다');
  if (job.prompt && job.prompt.length + 표식길이 > 지시문한도) 문제.push(`지시문 ${job.prompt.length}자(작업 표식 ${표식길이}자를 더해 ${job.prompt.length + 표식길이}자) — ${지시문한도}자를 넘으면 보내기가 튕긴다(긴 자료는 글 파일로 붙인다)`);
  if (job.사라지면 != null && job.사라지면 !== '보통') 문제.push(`「사라지면」은 「보통」만 쓴다(지금 「${job.사라지면}」) — 11-11 「검수 전부 카본(max)」의 예외는 사라진 뒤 한 번 「보통」뿐이다(12-05)`);
  if (job.files.length > 첨부한도) 문제.push(`첨부 ${job.files.length}개 — 한 번에 ${첨부한도}개까지(작업을 나눈다)`);
  for (const f of job.files) if (!fs.existsSync(f)) 문제.push(`파일이 없다: ${f}`);
  const 이름들 = job.files.filter((f) => 종류(f) === '글').map(칩이름);
  const 겹침 = 이름들.filter((n, i) => 이름들.indexOf(n) !== i);
  if (겹침.length) 문제.push(`글 파일 이름이 겹친다(칩 이름으로 확인한다): ${[...new Set(겹침)].join(', ')}`);
  return 문제;
}

// 보내기 전 경고(멈추지 않음) — 그림이 4장을 넘는 작업. 멈추게 하지 않는 까닭: 실존대조.mjs 모델이 얼굴 조각 5~10장 묶음을 11-04~06에 받았다.
function 작업경고(job) {
  const n = 그림셈(job.files);
  if (n <= 그림한도) return [];
  return [`그림 ${n}장 — 한 대화 그림 ${그림한도}장까지(11-07 8장 묶음 실패) — 나눠 보낸다. 이번에는 경고만 하고 보낸다(작은 얼굴 조각 5~10장 묶음은 11-04~06에 받았다) — 「보냄」으로 끝나면 ${그림한도}장씩 나눈다`];
}

// 할 일 고르기 — 답이 있으면 건너뜀, 보냄 표시가 있으면 다시 보내지 않고 읽기
function 할일정하기(job, 처음, o = {}) {
  if (job.out && 답있음(job.out) && !o.덮어쓰기) return '건너뜀';
  if (처음 === '읽기') return '읽기';
  return fs.existsSync(표시경로(job.out)) ? '읽기' : '보내기';
}

function 줄이름(jobs, o = {}) {
  if (o.이름) return o.이름;
  const seed = jobs.map((j) => j.out).join('|');
  return `argonweb-${crypto.createHash('sha1').update(seed).digest('hex').slice(0, 6)}`;
}

// 첫 줄은 JOB, 다음 줄들은 판단 함수 소스(페이지 스크립트가 같은 함수로 대화를 알아보고 표시 풀기를 정한다), 그 뒤가 페이지 스크립트
function 판단머리() {
  return 판단함수.map((f) => `const ${f.name} = ${f.toString()};`).join('\n');
}

// ── 작업 표식 ──
// 미학맹검은 편마다 같은 지시문을 같은 이름의 그림(화면01.jpg …)과 보낸다 — 지시문 · 그림 수로는 어느 편 대화인지 못 가리고, 한 편씩 부르면 묶음 안 쌍둥이
// 검사(찾기정보)에도 안 걸린다. 11-08 대사바뀜: 보낸 글이 사라진 뒤 읽기가 사이드바에서 목소리되풀이 대화를 「맞음」으로 집어 남의 답을 제 답으로 적었다.
// 그래서 보낼 때마다 새 번호를 지시문 맨 앞에 붙이고(앞머리 40자 안 — 번호가 다르면 「다름」) 보냄 표시에 적는다. 읽기는 표시의 번호까지 같은 대화만 받는다.
// 번호가 없는 옛 표시는 지시문만으로 견준다(그때 보낸 대화에는 번호가 없다).
const 표식꼴 = /^[0-9a-f]{8}$/;
function 표식붙이기(prompt, 표식) {
  return `작업 번호 ${표식}번은 대화를 가리는 표시일 뿐이니 답에 쓰지 않는다.\n\n${prompt}`;
}
const 표식길이 = 표식붙이기('', '00000000').length;
function 이번표식(job, mode) {
  if (mode === '보내기') return crypto.randomBytes(4).toString('hex');
  if (mode !== '읽기') return '';
  const 표식 = String((표시읽기(job.out) || {}).표식 || '');
  return 표식꼴.test(표식) ? 표식 : '';
}

function 페이지글(job, u, mode, 계정 = '') {
  if (job.곳 === '스튜디오') return 스튜디오페이지글(job, u, mode, 계정);
  const 표식 = 이번표식(job, mode);
  const 번호 = job.태스크 && job.등록 && job.out ? path.basename(path.dirname(job.out)) : '';
  const 번호확인 = /^[0-9a-f]{24}$/.test(번호) && job.prompt.includes('START-' + 번호) && job.prompt.includes('END-' + 번호);
  const JOB = {
    mode, files: job.files.map(슬래시), prompt: 표식 ? 표식붙이기(job.prompt, 표식) : job.prompt, out: 슬래시(job.out), shots: 슬래시(job.shots), u: Number(u),
    account: 계정 || job.account || '', space: job.space || 기본공간, profile: job.profile || 기본프로필,
    head: job.head || '카본 답', mark: 슬래시(표시경로(job.out)), unsentMark: 슬래시(풀린표시경로(job.out)),
    claimed: Array.isArray(job.claimed) ? job.claimed : [], twins: 표식 ? 0 : Number(job.twins) || 0, releaseAfterMs: 풀기기다림, // 표식이 있으면 쌍둥이도 번호로 갈린다
    ...(표식 ? { 표식 } : {}),
    ...(job.태스크 ? { 태스크: true } : {}),
    ...(번호확인 ? { 태스크번호: 번호 } : {}),
    ...(job.태스크 && job.등록 ? {
      등록: mode === '읽기' ? job.등록.filter(x => 'gemini-' + x.key === job.줄) : job.등록,
      등록위치: 슬래시(path.join(os.homedir(), 'workspace', 'mcp-sandbox', 'origin-tasks', 'family.json')),
    } : {}),
    ...(job.줄 ? { 줄: job.줄 } : {}), // 보냄 표시에 적어 다음 읽기가 같은 줄(브라우저 · 계정)로 선다(11-12)
    ...(job.failShot ? { failShot: 슬래시(job.failShot) } : {}),
    answerMin: 답기다림분(job, mode), ...(job.sentWaitSec ? { sentWaitSec: job.sentWaitSec } : {}),
    ...(job.동의허락 ? { 동의허락: job.동의허락 } : {}), // 있을 때만 페이지가 영상 권리 동의 창의 「동의」를 누른다
    ...(mode === '보내기' && job.수준 === '보통' ? { 수준: '보통' } : {}), // 사라진 뒤 한 번 다시 보내는 맹검만(12-05) — 페이지가 「보통」을 고른다
    ...(job.upload ? { upload: job.upload } : {}), // 올리기 잠금 { lock, key, deadline } — 파일을 올리는 보내기만(페이지돌리기가 쥔 뒤)
    ...(job.답기다림 ? { 답기다림: 슬래시(job.답기다림) } : {}), // 답 기다림에 들면 페이지가 쓰는 파일 — 페이지한번이 보고 ego 자리를 돌려준다(12-17)
  };
  return `globalThis.JOB = ${JSON.stringify(JOB)};\n${판단머리()}\n${fs.readFileSync(페이지, 'utf8')}`;
}

// AI 스튜디오 놀이터 페이지글(12-17) — 보냄 표시 · 작업 표식 · 올리기 잠금이 없다(임시 채팅이라 나중에 읽을 길이 없다). 보냄표시는 부르는 쪽 기다림을 늘리는 데만 쓴다
function 스튜디오페이지글(job, u, mode, 계정 = '') {
  const s = job.스튜디오 || {};
  const JOB = {
    mode, 곳: '스튜디오', files: job.files.map(슬래시), prompt: job.prompt, out: 슬래시(job.out), shots: 슬래시(job.shots), u: Number(u),
    account: 계정 || job.account || '', space: job.space || 'synk-argon-studio', profile: job.profile || 기본프로필,
    head: job.head || '카본 스튜디오 답', answerMin: 답기다림분(job, mode),
    스튜디오: { 모델: s.모델 || 'gemini-4-carbon', 사고: s.사고 || 'High', 출력: Number(s.출력) || 131072, 검색: s.검색 === true },
    ...(job.줄 ? { 줄: job.줄 } : {}),
    ...(job.failShot ? { failShot: 슬래시(job.failShot) } : {}),
    ...(job.보냄표시 ? { 보냄표시: 슬래시(job.보냄표시) } : {}),
    ...(job.답기다림 ? { 답기다림: 슬래시(job.답기다림) } : {}),
    ...(job.약관허락 ? { 약관허락: String(job.약관허락) } : {}), // 있을 때만 페이지가 약관 창의 「계속」을 누른다(12-18, tools/아르곤스튜디오.js 기본약관허락)
  };
  return `globalThis.JOB = ${JSON.stringify(JOB)};\n${판단머리()}\n${fs.readFileSync(스튜디오페이지, 'utf8')}`;
}

// AI 스튜디오에 보낼 글 — 지시 뒤에 붙일 글 파일을 이름 머리 사이에 넣는다(놀이터는 4,300자 한도가 없고, 글 파일을 올리는 대신 붙여 넣는다).
// 지시가 「첨부한 글 파일 「이름」」이라 부르면 같은 이름의 머리 사이 글이다. 줄끝은 \n으로 맞춘다(입력칸이 \r\n을 \n으로 바꿔 글자 수가 어긋난다)
function 스튜디오글(지시, 글들 = []) {
  const 줄끝 = (s) => String(s == null ? '' : s).replace(/\r\n?/g, '\n');
  const 머리 = 줄끝(지시).trim();
  if (!글들 || !글들.length) return 머리;
  const 붙임 = 글들.map((g) => `[첨부 글 파일 「${g.이름}」 — 여기서부터]\n${줄끝(g.글).replace(/\n+$/, '')}\n[첨부 글 파일 「${g.이름}」 — 여기까지]`);
  return `${머리}\n\n아래는 첨부한 글 파일 ${글들.length}개다. 지시가 「첨부한 글 파일 「이름」」이라 부르는 것은 같은 이름의 머리 사이 글이다.\n\n${붙임.join('\n\n')}`;
}

// AI 스튜디오 오류 글의 꼴 — 한도(놀이터 몫 · 분당 요청 수)면 「한도」, 그 밖은 「오류」. 꼴에 따라 그 줄의 스튜디오를 쉬게 하는 시간이 다르다
function 스튜디오오류꼴(글) {
  return /quota|rate.?limit|exceeded|RESOURCE_EXHAUSTED|too many requests|\b429\b|한도|할당량|limit of requests/i.test(String(글 || '')) ? '한도' : '오류';
}

// AI 스튜디오 약관 창(12-18 g 줄 unmet23) — 「AI Studio에 오신 것을 환영합니다 … '계속'을 클릭하면 Gemini API 추가 서비스 약관 및 Google 개인정보처리방침에
// 동의하는 것으로 간주됩니다」. 쓰던 계정에도 사라졌다 다시 떠서 화면을 가리고, 그 뒤 사고 수준 메뉴가 눌리지 않아 「화면다름」으로 끝났다.
// 12-18 유호님 「여덟 계정 모두 자동으로」로 스튜디오 페이지가 허락 원문(JOB.약관허락)이 있을 때만 이 창의 「계속」 단추 하나를 누른다(tools/아르곤스튜디오.mjs 약관계속).
// 창 글이 이 꼴(반기는 말이나 Gemini API, 약관 낱말, 동의 낱말이 함께)이면 참 — Drive 저장 창 · 쿠키 띠와 가른다.
function 스튜디오약관창(글) {
  const t = String(글 || '').replace(/\s+/g, ' ');
  return /(오신 것을 환영|Welcome to|Gemini API)/i.test(t) && /(약관|Terms)/i.test(t) && /(동의|agree|accept)/i.test(t);
}

// ego 출력 → 결과. ego는 스크립트의 console 출력을 표준 오류로 낸다(10-31 첫 실행 — 표준 출력만 읽어 「받음」을 못 보고 다시 보내려 했다).
// 그래서 두 흐름을 합쳐 읽고, 받았는지는 출력과 따로 이번 실행에 새로 써진 답 파일(받은답)로도 본다.
// 표시 파일이 남았으면 보냈을 수 있다 — 보내기 전 실패만 「실패」(다시 돌려도 된다).
// 읽기가 사이드바까지 보고 표시를 옮겼으면 「안 보내짐」(다음 보내기가 다시 보낸다), 거의 같은 대화가 여럿이면 「헷갈림」(표시는 그대로 — 손으로).
// 영상 권리 동의 창의 「동의」를 누른 횟수(12-16) — 페이지의 consent 단계를 세어 결과에 「동의」로 붙이고, 쓰임 기록에도 남긴다(허락이 언제 쓰였나 보기)
function 결과가르기(출력, 표시있음, 받은답 = null) {
  const r = 결과가르기_(출력, 표시있음, 받은답);
  const 동의 = String(출력 || '').split(/\r?\n/).filter((l) => /^\s*\{.*"step"\s*:\s*"consent"/.test(l)).length;
  return 동의 ? { ...r, 동의 } : r;
}
function 결과가르기_(출력, 표시있음, 받은답 = null) {
  const 줄들 = String(출력 || '').split(/\r?\n/);
  // 일반 로그 · 스택 줄마다 JSON 예외를 만들지 않는다. 원문은 실행기기록이 별도로 전부 보존한다.
  const steps = 줄들.map((l) => { const s = l.trim(); if (!s.startsWith('{')) return null; try { return JSON.parse(s); } catch { return null; } }).filter((x) => x && x.step);
  const done = steps.find((x) => x.step === 'done');
  const url = (steps.filter((x) => ['sent', 'url', 'tab', 'found', 'done'].includes(x.step) && x.url).pop() || {}).url || '';
  const 찾은 = steps.find((x) => x.step === 'found');
  // 보내기가 사라짐을 본 판(11-13 — 페이지 스크립트가 진단 vanished를 남긴다) — 실패 줄의 꼴이 무엇이든 사라짐으로 센다(이어 사라짐 멈춤 · 1분 뒤 다시 읽기 안 함)
  const 사라짐본 = steps.some((x) => x.step === 'vanished');
  if (done || 받은답) return { 결과: '받음', url, 글자: done ? done.chars : 받은답.글자, ...(찾은 ? { 찾음: 찾은.via || '사이드바' } : {}), ...(done && done.곁 ? { 곁: done.곁 } : {}) };
  const f = steps.find((x) => x.step === 'fail');
  const 오류머리 = f ? '' : 줄들.find((l) => /(?:^|\]\s*)\s*\w*Error(?:\s*\[[^\]]+\])?:/.test(l));
  const 꼬리 = f || 오류머리 ? '' : String(출력 || '').trim().split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('{"step"')).slice(-2).join(' / ');
  const 까닭 = f ? f.why : (오류머리 || 꼬리 || '출력 없이 끝남');
  // 브라우저 권한 창(12-09) — 페이지 스크립트가 「권한창」으로 끝냈거나 ego 오류가 그대로 나왔다. 보내기 전이면 「권한창」(그 줄을 쉬게 하고 다른 줄로),
  // 보낸 뒤면 「보냄」(다시 보내지 않고 같은 줄에서 이름을 바꾼 새 공간으로 읽는다)
  // 파일 고르기 · 입력창 누르기처럼 fail이 ego 오류 글을 감싸 다른 꼴(실패 · 멈춤)로 던졌어도 까닭에 그 글이 있으면 권한 창으로 본다
  const 권한 = f ? (f.kind === '권한창' ? f.권한 || '?' : 권한창꼴(f.why)) : 권한창꼴(출력);
  if (권한) {
    const 왜 = f ? 까닭 : `브라우저 권한 창(${권한})이 떠 ego가 작업 공간을 사람에게 넘겼다(창은 누르지 않음) — ${String(오류머리 || '').trim().slice(0, 160)}`;
    return 표시있음 ? { 결과: '보냄', 까닭: 왜, url, 늦음: false, 사라짐: 사라짐본, 권한창: 권한 } : { 결과: '권한창', 까닭: 왜, 권한창: 권한 };
  }
  if (f && f.kind === '멈춤') return { 결과: '멈춤', 까닭, 보냄: 표시있음, url };
  if (f && f.kind === '안보내짐' && !표시있음) return { 결과: '안 보내짐', 까닭, 기록: f.record || '' };
  if (f && f.kind === '헷갈림') return { 결과: '헷갈림', 까닭, url, 후보: Array.isArray(f.urls) ? f.urls : [], 보냄: 표시있음 };
  if (f && f.kind === '올리기넘김' && !표시있음) return { 결과: '올리기 시간 넘김', 까닭 }; // 표시를 쓰기 전에 그만뒀다 — 다시 보내도 된다
  if (f && f.kind === 'Gemini오류' && !표시있음) return { 결과: 'Gemini 오류', 까닭, url: f.url || url, 기록: f.record || '' }; // 답 대신 오류 · 거절 문구 — 표시를 옮겼다(다음 보내기가 다시 보낸다, 11-13)
  if (표시있음) return { 결과: '보냄', 까닭, url, 늦음: !!(f && f.kind === '늦음'), 사라짐: !!(f && f.kind === '사라짐') || 사라짐본 };
  if (f && f.kind === '없음') return { 결과: '없음', 까닭 };
  return { 결과: '실패', 까닭 };
}

// 이번 실행(시작 시각 뒤)에 새로 써진 답 파일 — 있으면 { 글자 }
function 새답(out, 시작) {
  try {
    const st = fs.statSync(out);
    if (st.mtimeMs < 시작 - 2000) return null;
    const t = fs.readFileSync(out, 'utf8');
    if (st.size <= 4096 && 오류답글(t)) return null; // 옛 판 실행기가 그새 오류 · 거절 문구를 답으로 썼다 — 받은 것이 아니다(11-13)
    return { 글자: t.length };
  } catch { return null; }
}

// 실패한 건을 다시 할 때 — 답 파일이 생겼으면 그만, 보냄 표시가 있으면 읽기, 아니면 하던 일(보내기 전 실패만 다시 보낸다)
function 다시할일(j) {
  if (답있음(j.out)) return '그만';
  return fs.existsSync(표시경로(j.out)) ? '읽기' : j.할일;
}

// 이미 쓴 답 파일이 Gemini 오류 · 거절 문구뿐인가(11-13 앞 판이 답으로 썼다) — 머리(제목 · 대화 · 올린 것 줄)를 빼고 본다. 그렇다면 그 문구, 아니면 ''
function 오류답글(t) {
  const 몸 = 답파일몸(t);
  return 몸 === null ? '' : (Gemini오류답(몸) || (빈답몸(몸) ? '답 몸이 비었다' : '')); // 몸이 빈 답(11-15)도 답이 없는 것으로 본다
}
function 오류답파일(out) {
  try { if (fs.statSync(out).size > 4096) return ''; return 오류답글(fs.readFileSync(out, 'utf8')); } catch { return ''; }
}

// 답 파일이 있나 — 앞 판이 Gemini 오류 · 거절 문구를 답으로 써 둔 파일은 답이 없는 것으로 본다(11-13). 여기서는 보기만 하고 옮기거나 지우지 않는다(여러 곳이 아무 때나
// 부른다 — 남이 쓰는 중인 파일을 옮기던 판은 GPT 검수 GA1 · GA3로 뺐다). 옮기는 곳은 실행이 시작할 때의 옛답치우기 하나다
function 답있음(out) {
  return !!out && fs.existsSync(out) && !오류답파일(out);
}

// 줄에서 기다리는 사이 다른 실행기(다른 줄 · 줄 밖)가 같은 작업의 답을 받았거나 보냈을 수 있다(11-12 19:45 — a 줄에서 한 시간 가까이 기다린
// 미학맹검이 77unmet가 19:24에 받아 둔 답을 /u/2로 다시 보내 19:51에 덮어썼다). 할 일은 줄에 서기 전에 정하므로, 차례를 잡은 뒤 · 건마다 다시 본다:
// 답이 생겼으면 건너뜀(--덮어쓰기여도 — 앞서 있던 답은 시작할 때 옮겨 두었으니 자리에 있는 답은 남이 새로 받은 것이다, 위 옛답치우기), 보내기였는데 보냄 표시가 생겼으면
// 읽기(보낸 줄에서만 — 다른 줄이면 그 줄로 다시 선다)
function 차례뒤할일(j) {
  if (j.out && 답있음(j.out)) return '건너뜀';
  if (j.할일 === '보내기' && fs.existsSync(표시경로(j.out))) return '읽기';
  return j.할일;
}

function 계정번호(글) {
  const m = /\/u\/(\d+)\//.exec(String(글 || ''));
  return m ? Number(m[1]) : null;
}

// 차례 `계정` 출력의 둘째 칸(계정 이름) — 번호를 계정 이름으로 바꾸는 표를 따로 두지 않는다(로그인이 바뀌면 순번이 바뀐다, 11-07)
function 계정이름(글) {
  const m = /^gemini-[a-z]+\s+(\S+)\s+https:\/\/gemini\.google\.com\/u\/\d+\//m.exec(String(글 || ''));
  return m ? m[1] : '';
}

// 차례 `계정` 출력의 첫 칸(줄 이름 gemini-a · gemini-b) — 브라우저는 이것으로 고른다(11-09 옛 차례.sh가 /u/ 번호로 갈라 꺼진 둘째 ego에 붙었다)
function 줄표(글) {
  const m = /^(gemini-[a-z]+)\s+\S+\s+https:\/\/gemini\.google\.com\/u\/\d+\//m.exec(String(글 || ''));
  return m ? m[1] : '';
}

// 차례 `계정` 출력 끝의 「ego=<서버>」 — 그 줄은 이름 붙은 ego 브라우저에서 돈다. 없으면 메인 ego('')
function 줄서버(글) {
  const m = /^gemini-[a-z]+\s+\S+\s+https:\/\/gemini\.google\.com\/u\/\d+\/\S*\s+ego=([\w-]+)/m.exec(String(글 || ''));
  return m ? m[1] : '';
}
const 줄키 = (줄) => (/^gemini-([a-z]+)$/.exec(String(줄 || '')) || [])[1] || '';

const 태스크계정값 = (계정) => crypto.createHash('sha256').update(String(계정 || '').trim().toLowerCase()).digest('hex');

// 오리진에서 확인한 계정만 등록 순으로 후보에 넣는다. 일반 웹 작업의 역할별 빈자리 선택은 유지한다.
function 태스크가족(고른, 대조) {
  if (대조 === undefined) return null;
  const 값 = String(대조).split(',');
  if (!고른?.length || 값.length !== 고른.length || 값.some(v => !/^[a-f0-9]{64}$/.test(v))
    || new Set(고른).size !== 고른.length || new Set(값).size !== 값.length) throw Error('태스크 가족 계정 확인 필요');
  const 표 = new Map(고른.map((k, i) => ['gemini-' + k, 값[i]]));
  const 후보줄 = (후보, 쉼) => [...표.keys()].filter(줄 => 후보.includes(줄) && !쉼(줄));
  return {
    등록: 고른.map((key, i) => ({ key, id: 값[i] })),
    맞음: (줄, 계정, 서버) => !서버 && !!계정 && 표.get(줄) === 태스크계정값(계정),
    후보줄, 첫줄: (후보, 쉼) => 후보줄(후보, 쉼).slice(0, 1),
  };
}

// 줄마다 페이지를 돌릴 자리 — { 줄, 서버(이름 붙은 ego · 메인은 ''), space, profile }. 공간은 줄마다 따로 — 첫 줄(a)은 작업의 공간(기본 공간),
// 다른 줄은 그 이름 끝에 「-<키>」(메인 ego c 줄 = synk-argon-web-p7-c — 한 공간의 탭 한도 8을 줄끼리 나누지 않게), 이름 붙은 ego 줄은
// synk-argon-web-<키>(Default 프로필). 읽기는 보냄 표시의 공간으로 — 사이드바 찾기 · 표시 풀기는 보낸 공간에서만 된다(11-12 다른 공간으로 부른
// 읽기가 「보낸 공간은 …」으로 끝났다).
function 줄자리(줄, job = {}, 서버 = '') {
  const 키 = 줄키(줄) || 'a';
  const profile = 서버 ? 다른에고프로필 : job.profile || 기본프로필;
  const 표시 = job.할일 === '읽기' && job.out ? 표시읽기(job.out) : null;
  if (표시 && 표시.공간) return { 줄: 줄 || 'gemini-a', 서버, space: 표시.공간, profile };
  const 바탕 = job.space || 기본공간;
  if (키 === 'a') return { 줄: 줄 || 'gemini-a', 서버, space: 바탕, profile };
  return { 줄, 서버, space: 서버 && 바탕 === 기본공간 ? `synk-argon-web-${키}` : `${바탕}-${키}`, profile };
}

// 고른 줄 키 — --줄 c,d → ['c', 'd'] · --b줄만 → ['b'] · 없으면 null(모든 줄 — --두줄 · --여러줄도 같다)
function 고른줄키(o = {}) {
  if (o.b줄만) return ['b'];
  if (o.줄 !== undefined && o.줄 !== true) return String(o.줄).split(',').map((x) => x.trim()).filter(Boolean);
  return null;
}

// ── 보낸 대화 알아보기 · 표시 풀기 판단 ──
// 아래 함수들(판단함수 목록 — 올리기 기다림 둘은 11-08)은 페이지글()이 소스째 페이지 스크립트 앞에 붙인다(아르곤웹.mjs가 같은 함수로 판단 — 시험은 여기서). 그래서 이 파일의 다른 이름
// (fs · path · 상수)을 쓰지 않고 서로만 부른다.

// 보낸 글(user-query)은 목록 번호 · 마크다운 기호가 빠지고 줄바꿈이 달라져 그려진다 — 그것만 걷고 견준다(10-31 앞머리 견주기와 같은 셈).
function 글정규화(t) {
  return String(t || '').replace(/\d+\.(?=\s)/g, '').replace(/[\s#*_`>|-]+/g, '');
}

function 대화아이디(글) {
  const m = /\/app\/([0-9a-f]{8,})/.exec(String(글 || ''));
  return m ? m[1] : '';
}

// 한 대화의 보낸 글들(user-query마다 { 글: innerText, 그림: 보이는 그림 수 })이 이 작업과 맞는지.
//   기대 = { 지시문, 그림: 사진 수(영상이 있으면 null — 안 셈), 글: 글 파일 수(칩 아이콘이 그림으로 잡힐 여유) }
//   먼저 표시의 「지시문앞」과 같은 기준(글정규화 앞 40자 — 보내기 확인이 실제로 쓰는 셈)이 맞아야 하고, 그 뒤 전체는 글자 · 숫자만 견준다
//   (11-02 실측으로 전체 글이 정규화째 같게 그려지는 것은 봤지만 곧은 따옴표 같은 기호는 못 봤다 — 기호 하나로 내 대화를 남의 것으로 보면 두 번 보낸다)
//   맞음: 지시문 전체가 들어 있고 그림 수가 맞거나 셀 수 없다(0)
//   첨부다름: 지시문 전체는 같은데 보이는 그림 수가 다르다 — 같은 지시문을 다른 그림으로 보낸 작업(11-07 8장 → 4장씩 나눔)
//   잘림: 앞머리 40자(표시의 「지시문앞」과 같은 기준)부터 같다가 보낸 글이 거기서 끝난다(남은 글 60자 안 — 단추 글자 정도) —
//         화면이 글을 줄여 그렸을 수 있어 「없음」으로 치지 않는다
//   앞머리: 앞머리부터 같다가 갈라진 뒤에도 남의 글이 길게 이어진다 — 같은 틀의 다른 지시문(미학맹검 묶음끼리는 화면 목록만 다르다)
//   다름: 앞머리부터 다르다
function 대화견주기(보낸글들, 기대) {
  const 온 = 글정규화(기대 && 기대.지시문);
  if (!온) return '다름';
  const 앞 = 온.slice(0, 40);
  const 그림 = 기대.그림 == null ? null : Number(기대.그림);
  const 여유 = Number(기대.글 || 0);
  const 무게 = { 다름: 0, 앞머리: 1, 잘림: 2, 첨부다름: 3 };
  const 글자 = (s) => 글정규화(s).replace(/[^\p{L}\p{N}]+/gu, '');
  const 온글자 = 글자(온);
  const 앞글자 = 글자(앞);
  // 앞머리가 나오는 자리마다 이 지시문과 같은 만큼 재고, 가장 길게 같은 자리에서 갈라진 뒤 보낸 글이 몇 자 남는지(글자 · 숫자만)
  const 갈라진뒤 = (t) => {
    if (!앞글자) return 0; // 앞머리에 글자가 없으면 못 가린다 — 막는 쪽(잘림)으로
    let 길이 = -1, 남음 = t.length;
    for (let i = t.indexOf(앞글자); i >= 0; i = t.indexOf(앞글자, i + 1)) {
      let k = 앞글자.length;
      while (k < 온글자.length && i + k < t.length && t[i + k] === 온글자[k]) k += 1;
      if (k > 길이) { 길이 = k; 남음 = t.length - (i + k); }
    }
    return 남음;
  };
  let 결과 = '다름';
  for (const q of 보낸글들 || []) {
    if (!글정규화(q && q.글).includes(앞)) continue;
    const t = 글자(q && q.글);
    let 이번 = '';
    if (t.includes(온글자)) {
      const n = Number((q && q.그림) || 0);
      이번 = 그림 === null || n === 0 || (n >= 그림 && n <= 그림 + 여유) ? '맞음' : '첨부다름';
    } else 이번 = 갈라진뒤(t) <= 60 ? '잘림' : '앞머리';
    if (이번 === '맞음') return '맞음';
    if (무게[이번] > 무게[결과]) 결과 = 이번;
  }
  return 결과;
}

// 표시 파일의 보낸 때(ms). 「시각」은 서울 시각 글(sv-SE · 「2026-11-08 03:10:00」), 못 읽으면 파일 시각(파일시각)
function 보낸때(표시) {
  if (!표시) return NaN;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/.exec(String(표시.시각 || '').trim());
  const t = m ? Date.parse(`${m[1]}T${m[2]}+09:00`) : NaN;
  if (Number.isFinite(t)) return t;
  return Number.isFinite(표시.파일시각) ? 표시.파일시각 : NaN;
}

// 표시가 지금 잡은 계정에서 보낸 것인지 — 계정 이름이 적혀 있으면 이름으로(로그인이 바뀌면 순번이 바뀐다, 11-07), 없으면 /u/ 번호로
function 표시계정(표시, u, 계정) {
  if (!표시) return { 같음: false, 까닭: '보냄 표시가 없다' };
  if (표시.계정이름 && 계정) return 표시.계정이름 === 계정 ? { 같음: true } : { 같음: false, 까닭: `보낸 계정은 ${표시.계정이름}(지금 ${계정})` };
  if (표시.계정 != null && 표시.계정 !== '' && Number(표시.계정) !== Number(u)) return { 같음: false, 까닭: `보낸 계정은 /u/${표시.계정}(지금 /u/${u})` };
  return { 같음: true };
}

// 탭 · 사이드바 어디에도 맞는 대화가 없을 때 표시를 풀지(「안 보내짐」). 본 = { 계정확인, 사이드바: 뜬 대화 링크 수, 열어봄, 빈화면, 헷갈림 }
// 화면 계정을 대조했고 · 사이드바가 떴고 · 글이 안 뜬 대화 · 거의 같은 대화가 없고 · 보낸 지 기다림(20분)이 지났을 때만 푼다.
function 표시풀까(표시, 지금, 본, 기다림) {
  if (!표시) return { 풀기: false, 까닭: '보냄 표시가 없다' };
  if (!본 || !본.계정확인) return { 풀기: false, 까닭: '화면 계정을 대조하지 못했다(계정 이름 없이 불렀다)' };
  if (!본.사이드바) return { 풀기: false, 까닭: '사이드바에 대화 목록이 안 떴다' };
  if (본.빈화면) return { 풀기: false, 까닭: `열어도 글이 안 뜬 대화가 ${본.빈화면}개 있다` };
  if (본.헷갈림) return { 풀기: false, 까닭: `지시문이 거의 같은 대화가 ${본.헷갈림}개 있다` };
  const t = 보낸때(표시);
  if (!Number.isFinite(t)) return { 풀기: false, 까닭: '표시에서 보낸 때를 못 읽었다' };
  const 분 = Math.floor((지금 - t) / 60_000);
  if (지금 - t < 기다림) return { 풀기: false, 까닭: `보낸 지 ${분}분 — ${Math.round(기다림 / 60_000)}분이 지나야 푼다(사이드바 목록이 늦게 바뀐다)` };
  return { 풀기: true, 까닭: `사이드바 최근 대화 ${본.열어봄}개에 없다 · 보낸 지 ${분}분` };
}

// 「안 보내짐」 기록 한 줄 — 표시 내용에 언제 · 왜 · 몇 개를 보고 풀었는지 붙인다(파일시각은 뺀다)
function 풀린기록(표시, 본, 까닭, 지금글) {
  const 기록 = { ...(표시 || {}), 풀린때: 지금글, 까닭, 열어본대화: 본 ? 본.열어봄 : 0, 사이드바대화: 본 ? 본.사이드바 : 0 };
  delete 기록.파일시각;
  return 기록;
}

// 답 대신 Gemini가 띄운 오류 · 거절 문구뿐인 답(11-13) — 「오류가 발생했습니다. / 다시 시도」나 정해진 거절(「저는 그런 것을 하도록 프로그램되지
// 않았습니다.」 · 「저는 언어 모델일 뿐이라 … 도와드릴 수가 없습니다.」 꼴)을 답 파일로 써 「받음」으로 셌고 다시 보내지 않았다(11-09 ~ 11-13 공용
// .tmp/미학맹검 답에 오류 다섯 · 거절 여섯, 11-13 첫날끝 맹검만 셋). 화면 글(model-response innerText)에서 「Gemini의 응답」 머리 · 「다시 시도」 단추
// 글을 빼고 그 문구 한두 줄만 남으면 그 문구, 아니면 ''. 오류를 짚는 진짜 답(앱 화면의 오류 안내를 보는 검수 등)은 다른 글이 붙어 걸리지 않는다.
// 첨부를 못 열었다는 답(「파일 열기 오류로 확인되지 않아 …」)은 무엇이 문제인지 적은 진짜 답이라 여기서 거르지 않는다.
// 페이지 스크립트도 같은 함수로 본다(판단함수 — 바깥 이름을 쓰지 않는다). 꼴만이면 문구 대신 '오류' · '거절' · ''를 돌려준다(줄 쉼 — 아래 쉼까닭)
function Gemini오류답(글, 꼴만 = false) {
  const 줄 = String(글 || '').replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean)
    .filter((l) => !/^(?:Gemini의 응답|Gemini 응답|Gemini said)$/i.test(l) && !/^(?:다시 시도|다시 시도하기|Try again|Retry)$/i.test(l));
  if (!줄.length || 줄.length > 2) return '';
  const 원래 = 줄.join(' ');
  const 한줄 = 원래.replace(/\s+/g, ' ').replace(/’/g, "'");
  if (한줄.length > 120) return '';
  // 오류는 빈칸 없는 고정 꼴(머리 「죄송합니다」 · 번호 · 「다시 시도해 주세요」만 붙을 수 있다), 거절은 Gemini가 내는 정해진 문장과 글자 그대로
  // 같을 때만(끝 마침표 · 띄어쓰기 · ’만 맞춘다). 사이에 글이 낄 수 있는 꼴은 진짜 답(「… 뿐이라 직접 실행은 못하지만 print(1+1)은 2를 … 도와드릴
  // 수가 없습니다」)도 잡았다(GPT 검수 GA2 세 회차). 처음 보는 거절은 옛길대로 답으로 남는다 — 놓치면 늦어질 뿐, 진짜 답을 버리지는 않는다
  // 12-07 yuhobuilds 맹검 답 「요청하신 작업을 처리하는 중에 오류가 발생했습니다. 다시 시도해 주시겠어요?」도 고정 머리 · 고정 꼬리로만 더했다(받음으로 셌다)
  const 오류 = /^(?:죄송합니다[.,!]? )?(?:요청하신 작업을 처리하는 중에 )?(?:알 수 없는 )?(?:오류가|문제가) 발생했습니다[.!]?(?: ?\(\d+\))?(?: (?:잠시 후 )?다시 시도해 ?(?:주세요|보세요|주시겠어요\?)[.!]?)?$/.test(한줄)
    || /^(?:Sorry,? )?(?:Something went wrong|An error occurred|There was a problem)[.!]?(?: ?\(\d+\))?(?: Please try again(?: later)?[.!]?)?$/i.test(한줄);
  // 운영: 목록에 없는 거절은 답 파일로 남고 미학맹검 막힘에 「거절」로 보인다 → 그 문장을 통째로 여기에 더한다(부분 글 · 정규식은 넣지 않는다)
  const 거절들 = [ // 한국어 다섯은 11-09 ~ 11-13 공용 .tmp/미학맹검 답에서 본 그대로, 영어 다섯은 같은 뜻의 Gemini 문장(본 적 없음)
    '저는 그런 것을 하도록 프로그램되지 않았습니다',
    '저는 언어 모델일 뿐이라 그것을 이해하지 못해서 도와드릴 수가 없습니다',
    '저는 언어 모델일 뿐이라 그것에 필요한 정보나 능력이 없어서 도와드릴 수가 없습니다',
    '저는 언어 모델일 뿐이라 그것을 이해하고 대응할 능력이 없기 때문에 도와드릴 수가 없습니다',
    '그것을 도와드릴 수는 없습니다. 저는 언어 모델일 뿐이에요',
    "i'm not programmed to do that",
    "i'm a language model and don't have the capacity to help with that",
    "i'm just a language model, so i can't help you with that",
    "i'm not able to help with that, as i'm only a language model",
    "i'm a text-based ai, and that is outside of my capabilities",
  ];
  // 고정 꼴 밖의 오류 문장 — 거절과 같이 글자 그대로 같을 때만(끝 마침표 · 띄어쓰기 · ’만 맞춘다). 12-07 공용 .tmp/미학맹검 답에서 본 그대로다 —
  // 옛 판은 모두 「받음」으로 셌다(reserve-solio 10:07 unmet25 · 10:34 unmet25, 맹검-202612071018 synk.yuh 둘). 물음표 끝은 그대로 둔다
  const 오류문장들 = [
    '죄송합니다. 문제가 발생했습니다. 요청을 다시 시도해 주세요',
    '오류가 발생한 것 같습니다. 다른 작업을 도와드릴까요?',
    '요청을 처리하는 데 어려움이 있습니다. 대신 다른 것을 도와드릴까요?',
  ];
  const 맺음 = 한줄.replace(/[.!]+$/, '').toLowerCase();
  const 꼴 = 오류 || 오류문장들.includes(맺음) ? '오류' : 거절들.includes(맺음) ? '거절' : '';
  return 꼴만 ? 꼴 : 꼴 ? 원래 : '';
}

// 몸이 빈 답(11-15 카본눈 시험 작업3) — 화면 글이 생각 제목 한 줄과 「Gemini의 응답」 머리뿐이고 그 뒤가 비었다. 멈춤 단추가 꺼지고 1분 동안
// 그대로라 「받음」(51자)으로 셌는데, 그 대화는 곧 Gemini에서 사라져 주소를 열면 새 채팅으로 돌아갔다. 마지막 머리 뒤에 글이 없고 머리 앞은 200자
// 안(생각 제목)일 때만 참이다 — 머리 없는 짧은 진짜 답은 가리지 못하니 그대로 둔다. 페이지 스크립트도 같은 함수로 본다(판단함수)
function 빈답몸(글) {
  const t = String(글 || '').replace(/\r/g, '');
  const 머리 = /(?:^|\n)[ \t]*(?:Gemini의 응답|Gemini 응답|Gemini said)[ \t]*(?=\n|$)/gi;
  let m, 끝 = -1, 앞 = -1;
  while ((m = 머리.exec(t))) { 앞 = m.index; 끝 = m.index + m[0].length; }
  if (끝 < 0) return false;
  return !t.slice(끝).trim() && t.slice(0, 앞).trim().length <= 200;
}

// 답 파일 글 — 페이지 스크립트 finish가 쓰는 꼴 그대로: 「# <머리> — <때>」 · 빈 줄 · 「대화: <주소>」 · (첨부가 있으면) 「올린 것: <이름들>」 · 빈 줄 · 몸.
// 떼기(답파일몸)와 한 쌍이다 — 머리를 자리로만 떼어 파일 판정이 화면 판정과 같게(몸 안의 「대화: 」 · 「올린 것: 」 줄은 몸이다, 11-13 Fable 설계 검토 ①)
// 생각 요약에도 번호가 나올 수 있다. 본문 끝에 있는 온전한 마지막 한 쌍만 받는다.
function 태스크본문(글, 번호) {
  if (!/^[0-9a-f]{24}$/.test(번호)) return '';
  const 줄 = String(글 || '').split('\n').map(s => s.trim());
  const 시작 = 'START-' + 번호, 끝 = 'END-' + 번호;
  const 표시 = 줄.flatMap((s, i) => s === 시작 || s === 끝 ? [i] : []);
  const [a, b] = 표시.slice(-2), 앞 = 표시.at(-3);
  const 답 = 줄[a] === 시작 && 줄[b] === 끝 && (앞 === undefined || 줄[앞] === 끝) && !줄.slice(b + 1).some(Boolean)
    ? 줄.slice(a + 1, b).join('\n').trim() : '';
  return 답 && !Gemini오류답(답) ? 답 : '';
}

function 답파일글(머리, 때, 주소, 이름들, 몸) {
  return `# ${머리} — ${때}\n\n대화: ${주소}\n${이름들 ? `올린 것: ${이름들}\n` : ''}\n${몸}\n`;
}
// 답 파일에서 몸만 — 이 꼴이 아니면 null(판정하지 않고 답으로 둔다)
function 답파일몸(글) {
  const 줄 = String(글 || '').replace(/\r\n/g, '\n').split('\n');
  if (!/^# /.test(줄[0] || '') || 줄[1] !== '' || !/^대화: /.test(줄[2] || '')) return null;
  const i = /^올린 것: /.test(줄[3] || '') ? 4 : 3;
  if (줄[i] !== '') return null;
  return 줄.slice(i + 1).join('\n');
}

// 올리기 뒤 고정 기다림(ms) — 썸네일 수가 맞은 뒤에도 올리는 중이다(10-25). 12초 + 파일마다 1.5초(영상 +15초)에, 큰 묶음은 2MB 넘는 1MB마다 2초
// (1분까지)를 더한다 — 11-08 큰 그림 넷(7~11MB) 묶음 셋 · 영상 하나(10MB)가 덜 올라간 채 보내져 사라졌다
function 올리기뒤기다림(바이트, 파일수, 영상) {
  const MB = Math.max(0, Number(바이트) || 0) / (1024 * 1024);
  return 12000 + 1500 * (Number(파일수) || 0) + (영상 ? 15000 : 0) + Math.min(60000, Math.round(2000 * Math.max(0, MB - 2)));
}

// 누르기 직전 올리기 끝 기다림 상한(초) — 미리보기 안 돌고 있는 표시 · 꺼진 보내기 단추가 없어질 때까지 이만큼까지 본다. 30초 + 1MB마다 3초, 150초까지.
// 넘기면 그대로 보낸다(선택자가 다른 것을 잡아도 늦어질 뿐 막히지 않게)
function 올리기끝상한초(바이트) {
  const MB = Math.max(0, Number(바이트) || 0) / (1024 * 1024);
  return Math.min(150, 30 + Math.ceil(3 * MB));
}

// ── 모드 고르기(11-11 유호님 「제미나이 관련한 검수나 이미지 생성 · 딥리서치 전부 카본(max)」) ──
// 웹 모드 메뉴의 모델은 「카본」(Carbon), 사고 수준은 하위 메뉴의 가장 높은 단계다. 메뉴 글은 판마다 바뀌어 왔다
// (10-19 「낮음 · 보통 · 높음」 ↔ 「최저가 · 보통 · 최고가」, 11-11 01시 모드 칸 「카본 높음」) — 이름 하나에 기대지 않고 단계에 순위를 매겨 가장 높은 것을 고른다.
// 세 함수 모두 페이지 스크립트에 소스째 붙는다(판단함수).
function 카본인가(글) {
  return /카본|carbon/i.test(String(글 || ''));
}

// 사고 수준 항목 글(첫 줄)의 순위 — max · 최대 · 최고 3, 높음 · 최고가 · high 2, 보통 · medium 1, 낮음 · 최저가 · low 0, 모르면 -1.
// 「최고가」는 10-19 판의 「높음」 자리라 2다(「최고」만 3).
function 수준순위(글) {
  const t = String(글 || '').trim().split(/\r?\n/)[0].trim();
  if (/^(max|maximum|최대|최고(?!가)|매우\s*높음|아주\s*높음|x-?high|extra)/i.test(t)) return 3;
  if (/^(높음|최고가|high)/i.test(t)) return 2;
  if (/^(보통|중간|medium)/i.test(t)) return 1;
  if (/^(낮음|최저가|low|minimal)/i.test(t)) return 0;
  return -1;
}

// 하위 메뉴 항목 글들에서 가장 높은 단계 하나 — { 글(첫 줄), 순위, 차례 } 또는 null(단계로 읽히는 항목이 없음)
function 가장높은수준(글들) {
  let 고른 = null;
  (글들 || []).forEach((글, 차례) => {
    const 순위 = 수준순위(글);
    if (순위 < 0) return;
    if (!고른 || 순위 > 고른.순위) 고른 = { 글: String(글).trim().split(/\r?\n/)[0].trim(), 순위, 차례 };
  });
  return 고른;
}

// 이번 보내기가 고를 단계 — 바람이 「보통」이면(보낸 글이 사라진 뒤 한 번 다시 보내는 맹검, 12-05 유호님 「그렇게 해」) 순위 1인 첫 항목, 없으면 null
// (가장 높은 단계로 물러서지 않는다 — 고르지 못하면 보내기 전에 멈춘다). 그 밖에는 가장 높은 단계(11-11 「전부 카본(max)」).
function 고를수준(글들, 바람) {
  if (바람 !== '보통') return 가장높은수준(글들);
  let 고른 = null;
  (글들 || []).forEach((글, 차례) => {
    if (!고른 && 수준순위(글) === 1) 고른 = { 글: String(글).trim().split(/\r?\n/)[0].trim(), 순위: 1, 차례 };
  });
  return 고른;
}

// 모드 칸(「모드 선택 도구 열기, 현재 … 모드 사용 중」)이 카본 + 고른 단계인가 — 단계 글의 첫 낱말이 모드 칸에 있어야 한다.
// 단계를 아직 모르면(하위 메뉴를 못 읽음) 맞다고 하지 않는다.
function 카본모드맞나(모드글, 수준글) {
  const m = String(모드글 || '');
  const 첫말 = String(수준글 || '').trim().split(/\s+/)[0];
  if (!카본인가(m) || !첫말) return false;
  return m.toLowerCase().includes(첫말.toLowerCase());
}

// ── 브라우저 권한 창(12-09) ──
// 12-09 낮부터 Gemini가 보낸 직후 알림 권한을 묻는다. ego는 브라우저 권한 창(알림 · 위치 …)이 뜬 공간을 사람 몫(ownership agentDelegatedToUser)으로
// 넘기고, 그 공간을 다시 열면 「task.listTabs: A browser permission prompt for notifications has appeared. The user now controls this task space.」로
// 막는다(같은 이름으로 새로 만들 수도 없다 — 11:40~12:00 미학맹검 세 묶음이 모두 이것으로 받음 0건). 두 함수 모두 페이지 스크립트에 소스째 붙는다(판단함수).

// 글(ego 오류 · 실행기 출력)이 권한 창 넘김인가 — 권한 이름(notifications · geolocation …), 이름 없는 「사람이 쥠」이면 '?', 아니면 ''
function 권한창꼴(글) {
  const t = String(글 || '');
  const m = /permission prompt for ([\w-]+) has appeared/i.exec(t);
  if (m) return m[1];
  return /user now controls this task space|EGO_TASK_SPACE_USER_IN_CONTROL/i.test(t) ? '?' : '';
}

// 설 공간 — 이름이 바탕인 공간이 사람 몫으로 넘어갔으면 그 공간은 두고(창은 누르지 않는다) 이름만 바꾼 새 공간(<바탕>~2 · ~3 …)에 선다
// (브라우저 노트 11-11 덧 「공간 이름만 바꾼 새 공간」). 넘어가지 않은 첫 이름 — 있던 공간이면 그것, 없으면 새로 만든다. 바꾼 이름 수 개까지
// 모두 넘어갔으면 이름이 null. → { 이름, 있던(목록의 그 공간 · 없으면 null), 넘긴: ['<이름>(<ownership>)', …] }. ownership이 없는 옛 목록은 에이전트 것으로 본다
function 공간고르기(목록, 바탕, 수 = 5) {
  const 넘긴 = [];
  for (const 이름 of [바탕, ...Array.from({ length: 수 }, (_, i) => `${바탕}~${i + 2}`)]) {
    const 있던 = (목록 || []).find((s) => s && s.name === 이름) || null;
    if (있던 && 있던.ownership && 있던.ownership !== 'agent') { 넘긴.push(`${이름}(${있던.ownership})`); continue; }
    return { 이름, 있던, 넘긴 };
  }
  return { 이름: null, 있던: null, 넘긴 };
}

// 대기 중에 가족을 줄이거나 순서를 바꾸면 예전 명단으로 보내지 않는다. 읽기는 기존 접수 계정만 확인한다.
async function 태스크등록확인(fs, 위치, 등록, 읽기) {
  try {
    if (!위치 || !등록?.length) return false;
    const 상태 = await fs.lstat(위치);
    if (!상태.isFile() || 상태.nlink !== 1) return false;
    const 지금 = JSON.parse(await fs.readFile(위치, 'utf8'));
    if (!Array.isArray(지금) || new Set(지금.map(x => x.key)).size !== 지금.length ||
        new Set(지금.map(x => x.id)).size !== 지금.length) return false;
    const 일치 = (x, y) => x.key === y.key && x.id === y.id;
    if (읽기) return 등록.length === 1 && 지금.some(x => 일치(x, 등록[0]));
    return 지금.length === 등록.length && 지금.every((x, i) => 일치(x, 등록[i]));
  } catch { return false; }
}

// ── 답 자리(12-25 · Fable 설계 검토) ──
// agy 터미널(lib/카본agy보내기.js)과 웹 페이지(아르곤웹.mjs finish)가 같은 답 파일을 겹쳐 받을 수 있다. 「보고 나서 쓰기 · 옮기기」는 보는 것과 하는 것 사이에 늘 틈이 남아
// 검수가 다섯 회차 연달아 짚었다(carbon-agy-1224 a ~ e). 그래서 자리를 바꾸는 길은 둘뿐이고, 아무것도 지우지 않는다.
//  · 올리기(답쓰기) — 곁에 다 쓴 답을 link로 올린다. 자리에 파일이 있으면 실패한다.
//  · 치우기(옛답치우기) — 이 실행이 시작할 때 본 그 파일(옛답표)일 때만, 잠금을 쥐고 견준 그대로 옮긴다.
// 자리에 파일이 있는 동안 올리기는 실패하고 치우는 실행은 한 번에 하나뿐이라, 견준 파일과 옮기는 파일은 늘 같다. 시작한 뒤에 온 새 답은 치워지지 않는다.

// 자리에 있는 파일의 표. 이름을 옮기거나 링크를 걸어도 그대로고, 다른 파일이 오거나 글이 바뀌면 달라진다(12-25 윈도우 실측). 없으면 ''
function 자리표(out) {
  const s = out && fs.statSync(out, { bigint: true, throwIfNoEntry: false });
  return s ? `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}` : '';
}

// 치울 옛 답의 표 — --덮어쓰기면 지금 있는 파일, 아니면 오류 문구뿐인 답만(제대로 된 답은 표를 적지 않으니 치울 수도 없다). 없으면 ''. 실행은 시작할 때 모든 작업의 표부터 적는다
function 옛답표(out, 덮어쓰기) {
  const 표 = 자리표(out);
  return 표 && (덮어쓰기 || 오류답파일(out)) ? 표 : '';
}

// 이 PC에서 옮기기는 한 번에 한 실행만 한다. 답마다 나누지 않는다 — 작업 사본끼리 이어 둔 폴더에서는 같은 파일을 다른 경로로 부를 수 있다
const 치우기잠금 = path.join(os.tmpdir(), 'synk-answer-move.sqlite');

// 옛 답을 <답>.옛-….md로 옮긴다 → 옮긴 경로. 시작할 때 없었거나(표 '') 지금 다른 파일이면 ''. 견주기와 옮기기는 잠금을 쥔 채 기다림 없이 이어서 한다
async function 옛답치우기(out, 표, 파일 = fs) {
  if (!표) return '';
  const 옛 = `${out}.옛-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.md`;
  let 오류 = '';
  for (let i = 0; i < 6; i += 1) {
    if (i) await new Promise((r) => setTimeout(r, 150 * i));
    const 잠금 = require('./lib/OS잠금.js').OS잠금(치우기잠금, { 기다림ms: 500 });
    if (잠금.busy) { 오류 = '옮기기 잠금을 다른 실행이 쥐고 있다'; continue; }
    try {
      if (자리표(out) !== 표) return ''; // 남이 먼저 옮겼거나 그새 새 답이 왔다
      파일.renameSync(out, 옛);
      return 옛;
    } catch (e) { 오류 = `${e.code || e.message} · 다른 프로그램이 이 파일을 쥐고 있을 수 있다`; } finally { 잠금.풀기(); } // EBUSY · EPERM · EACCES
  }
  throw new Error(`앞서 있던 답 파일을 옮기지 못했다(${오류}): ${out}`);
}

// 받은 답을 쓴다 → 실제로 쓴 경로. out이 아니면 먼저 받은 답이 자리에 있고 이 답은 곁 파일(<답>.agy-….md · <답>.웹-….md)에 있다. 곁 이름에 먼저 다 쓴 뒤 자리에 올리므로
// 첫 줄을 지나면 어느 길로 끝나도 답이 남고, 자리에는 다 쓴 파일만 나타난다. 페이지 스크립트에도 소스째 붙으니 바깥 이름을 쓰지 않는다(ego의 노드는 살아 있는 한
// 프로세스라 모듈을 불러 쓰면 고친 뒤에도 옛 코드가 돈다). fs는 node:fs/promises
async function 답쓰기(fs, out, 글, 통로) {
  const 곁 = `${out}.${통로}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.md`;
  await fs.writeFile(곁, 글, { encoding: 'utf8', flag: 'wx' });
  let 오류;
  for (let i = 0; i < 6; i += 1) {
    if (i) await new Promise((r) => setTimeout(r, 150 * i));
    try { await fs.link(곁, out); } catch (e) {
      if (e.code === 'EEXIST') return 곁; // 먼저 받은 답이 자리에 있다
      오류 = e;
      continue;
    }
    await fs.unlink(곁).catch(() => {}); // 못 지워도 같은 답의 이름이 하나 더 남을 뿐이다
    return out;
  }
  throw new Error(`답 자리에 올리지 못했다(${오류.code || 오류.message}) — 받은 답은 ${곁}에 있다`);
}

const 판단함수 = [답쓰기, 태스크등록확인, 글정규화, 대화아이디, 대화견주기, 보낸때, 표시계정, 표시풀까, 풀린기록, Gemini오류답, 빈답몸, 태스크본문, 답파일글, 답파일몸, 올리기뒤기다림, 올리기끝상한초, 카본인가, 수준순위, 가장높은수준, 고를수준, 카본모드맞나, 권한창꼴, 공간고르기, 스튜디오글, 스튜디오오류꼴, 스튜디오약관창];

// ── 사이드바에서 찾을 때 이 묶음에서 넘길 것 ──

// 답 파일 머리의 「대화: <주소>」에서 대화 번호
function 답대화(out) {
  try {
    const m = /^대화: (\S+)/m.exec(fs.readFileSync(out, 'utf8').slice(0, 3000));
    return m ? 대화아이디(m[1]) : '';
  } catch { return ''; }
}

// 보냄 표시 — 없으면 null, 깨졌으면 {}에 파일 시각만
function 표시읽기(out) {
  const f = 표시경로(out);
  let st;
  try { st = fs.statSync(f); } catch { return null; }
  let j = {};
  try { const x = JSON.parse(fs.readFileSync(f, 'utf8')); if (x && typeof x === 'object') j = x; } catch { /* 깨진 표시 — 파일 시각으로 */ }
  return { ...j, 파일시각: st.mtimeMs };
}

// 이 묶음의 다른 작업이 쓴 대화(답 · 표시에 적힌 주소)는 후보에서 빼고(claimed), 지시문 · 그림 수가 똑같은데 대화를 모르는 작업이
// 또 있으면(보냄 표시가 있거나 주소 없는 답) 사이드바로는 가리지 못한다(twins) — 11-07처럼 같은 지시문을 4장씩 나눠 보낸 묶음
function 찾기정보(jobs, job) {
  const 나 = path.resolve(job.out);
  const 남 = jobs.filter((k) => k.out && path.resolve(k.out) !== 나);
  const 아이디 = (k) => 답대화(k.out) || 대화아이디((표시읽기(k.out) || {}).대화);
  const 열쇠 = (k) => `${글정규화(k.prompt)}#${그림셈(k.files)}`;
  const claimed = [...new Set(남.map(아이디).filter(Boolean))];
  const twins = 남.filter((k) => 열쇠(k) === 열쇠(job) && !아이디(k) && (fs.existsSync(표시경로(k.out)) || fs.existsSync(k.out))).length;
  return { claimed, twins };
}

// ── 차례 · 잠금 ──

function 차례(args) {
  const r = spawnSync('python', ['-X', 'utf8', 차례경로(), 'gemini', ...args], { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}`.trim() };
}

// 차례.py의 alive는 내 이름을 확인하고 owner.txt 시각만 갱신한다. 글 태스크는
// 배정 때의 파일과 같은지 확인하고 열린 파일 자체에 표시해 교체된 주인을 건드리지 않는다.
// 다른 형식의 차례는 원래 명령을 쓰고, 한 번 확인한 잠금이 사라지면 실패로 본다.
function 태스크생존표(줄, 이름, dir = path.dirname(차례경로())) {
  if (!/^gemini-[a-z]$/.test(줄) || !/^argonweb-[0-9a-f]{6}$/.test(이름)) return null;
  const lock = path.join(dir, (줄 === 'gemini-a' ? 'gemini' : 줄) + '.lock');
  const file = path.join(lock, 'owner.txt');
  const 같은파일 = (a, b) => a.dev === b.dev && a.ino === b.ino && a.birthtimeNs === b.birthtimeNs;
  const 초기 = () => {
    if (!fs.lstatSync(lock).isDirectory()) return null;
    const st = fs.lstatSync(file, { bigint: true });
    return st.isFile() && st.ino && st.nlink === 1n && st.size <= 8192n ? st : null;
  };
  let 첫;
  try { 첫 = 초기(); } catch { return null; }
  if (!첫) return null;
  return () => {
    let fd;
    try {
      const 현재 = 초기();
      if (!현재 || !같은파일(첫, 현재)) return false;
      fd = fs.openSync(file, 'r+');
      const st = fs.fstatSync(fd, { bigint: true });
      if (!같은파일(첫, st) || st.size !== 첫.size || st.nlink !== 1n) return false;
      if (fs.readFileSync(fd, 'utf8').split(' ', 1)[0] !== 이름) return false;
      const now = new Date();
      fs.futimesSync(fd, now, now);
      const 다음 = 초기();
      return !!다음 && 같은파일(첫, 다음);
    } catch { return false; }
    finally { if (fd != null) fs.closeSync(fd); }
  };
}

// 서기 = ''(첫 줄 a만) · '여러줄'(모든 줄 가운데 먼저 비는 줄) · '줄:c,d'(그 줄만 — 보낸 줄 읽기 · 고른 줄) — 차례.py 기다리기의 --여러줄 · --줄(11-12).
// 옛 이름 '두줄' · 'b줄만'(11-12 19시 판)도 받는다
function 차례기다리기(이름, 할일, 서기 = '', 태스크 = null) {
  if (서기 === true) 서기 = '여러줄'; // 옛 부름(참거짓)
  const 깃발 = 서기 === '여러줄' || 서기 === '두줄' ? ['--여러줄'] : 서기 === 'b줄만' ? ['--줄', 'b'] : /^줄:[a-z,]+$/.test(서기) ? ['--줄', 서기.slice(2)] : [];
  return new Promise((resolve, reject) => {
    const 여러후보 = 태스크 && 깃발[0] === '--줄' && 깃발[1].includes(',');
    const args = 여러후보
      ? ['-X', 'utf8', '-B', path.join(__dirname, 'lib', '태스크차례.py'), 차례경로(), 이름, 할일, 깃발[1], ...(태스크.병렬 ? [태스크.병렬] : []), ...(태스크.병렬 && 태스크.동시표 ? [태스크.동시표] : [])]
      : ['-X', 'utf8', 차례경로(), 'gemini', '기다리기', 이름, 할일, ...깃발];
    if (여러후보 && 태스크.글전용 && process.platform === 'win32' && !process.env.NODE_TEST_CONTEXT) {
      const 자리 = require('./lib/ego차례.js');
      if (!자리.차례꺼짐()) args.push('--text-guard', 설정.폴더, path.join(자리.기본상태폴더(), 'state.json'));
    }
    const child = spawn('python', args, { windowsHide: true });
    let 끝글 = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', d => { 끝글 = (끝글 + d).slice(-1024); });
    const 흘림 = (d) => { for (const l of String(d).split(/\r?\n/)) if (l.trim()) console.log(`  차례 · ${l.trim()}`); };
    child.stdout.on('data', 흘림);
    child.stderr.on('data', 흘림);
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`차례 기다리기가 ${code}로 끝남`));
      const 행 = /^TEXT_CHECK (\{[^\r\n]+\})$/.exec(끝글.trimEnd().split(/\r?\n/).pop());
      if (행 && args.includes('--text-guard')) {
        try {
          const x = JSON.parse(행[1]);
          const 키 = ['samples','excess','quiet','blocked','unknown','ms'];
          for (const k of ['retry', 'creditMs']) if (Object.hasOwn(x, k)) 키.push(k);
          if (키.every(k => Number.isSafeInteger(x[k]) && x[k] >= 0)) return resolve(Object.fromEntries(키.map(k => [k, x[k]])));
        } catch { /* 예전 공용 차례는 검사 통계 없이 진행한다 */ }
      }
      resolve(null);
    });
  });
}

// 줄을 끈다 — 공용 차례 `끄기`(키 = 'c' · 'a,b' · '모두'). 로봇 확인(sorry)이면 모두(같은 회선이라 다 막힌다). 끄기를 못 부르는 옛 차례.py면
// 끔 파일에 직접 덧붙인다(모두 = 그 판이 아는 a · b). 켜는 것은 까닭을 고친 사람이 `차례.py gemini 켜기 <줄>`
function 줄끄기(까닭, 키 = '모두') {
  if (차례(['끄기', 키, `아르곤웹 · ${까닭}`]).code === 0) return;
  const dir = path.dirname(차례경로());
  for (const k of 키 === '모두' ? ['a', 'b'] : 키.split(',')) {
    try { fs.appendFileSync(path.join(dir, `gemini-${k}.off`), `${new Date().toISOString()} 아르곤웹 · ${까닭}\n`); } catch { /* 폴더가 없으면 알림만 */ }
  }
}
// 로봇 확인으로 끈 줄을 켜는 길 — 끔 파일에 그대로 적혀 세션들이 읽는다. 11-13 00:14 sorry 뒤 「ego에서 확인을 누르신 뒤 켠다」만 보고 유호님께
// 누르시라고 했는데 ego에 그 창(synk-argon-web-*)이 없어 「어디에 있다는 거야? 안 보여」였고, 01:22에 열어 보니 저절로 풀려 있었다(현장 노트 gemini_사진).
// 11-13 08:2x 세 번째: 실행기가 넘긴 공간(handOff)은 유호님 ego 창 목록에 안 보인다 — 유호님 창에 새 창으로 열어 맨 앞에 띄운다(유호님 「앞으로 확인은 니가 눌러」 — reCAPTCHA 칸만 AI가 못 누름).
const sorry켜는길 = '같은 회선이라 모든 줄. 먼저 Gemini를 한 번만 열어 그냥 열리면 저절로 풀린 것이니 켠다. 아직 sorry면 에이전트 공간을 넘기지 말고(넘긴 공간은 유호님 창에 안 보인다) ego.exe --profile-directory="Profile 7" --new-window <그 계정 gemini 주소>로 유호님 창에 열어 SetForegroundWindow로 맨 앞에 띄우고 창 제목을 알린다 · 「로봇이 아닙니다」 칸만 유호님 손, 풀리면(창 제목이 Gemini로 바뀌면) 줄 다섯을 켠다(현장 노트 gemini_사진 11-13 08:2x)';

// ── 여러 줄(11-12) — 줄은 공용 차례의 `줄들` ──

const 꺼진줄 = (줄) => fs.existsSync(path.join(path.dirname(차례경로()), `${줄}.off`));

// 공용 차례의 줄 — `차례.py gemini 줄들` [{ 줄, 키, 계정, 주소, u, ego, 꺼짐, 꺼진까닭, 쥔이, 쥔이종류 }]. 줄들을 모르는 옛 차례.py면 「보기」의
// 「[gemini-a 77yuhbs] 잠금: …」 줄에서 줄 · 계정만(꺼짐은 끔 파일로). 못 읽으면 []
function 줄들읽기() {
  const 끝줄 = String(차례(['줄들']).out || '').trim().split(/\r?\n/).pop() || '';
  try { const v = JSON.parse(끝줄); if (Array.isArray(v)) return v; } catch { /* 옛 판 */ }
  return [...String(차례(['보기']).out || '').matchAll(/^\[(gemini-([a-z]+)) (\S+)\]/gm)]
    .map((m) => ({ 줄: m[1], 키: m[2], 계정: m[3], ego: '', 꺼짐: 꺼진줄(m[1]) }));
}
// 계정 이름 → 줄 — { 77yuhbs: 'gemini-a', 77unmet: 'gemini-c', … }
const 줄계정표 = (줄들) => Object.fromEntries(줄들.map((l) => [l.계정, l.줄]));
function 줄계정읽기() { return 줄계정표(줄들읽기()); }

// 보냄 표시가 남은 작업을 읽을 줄 — 보낸 계정에서만 읽는다(사이드바 찾기 · 표시 풀기는 보낸 계정 · 공간에서만, 아르곤웹.mjs). 표시의 「줄」(11-12부터
// 씀) → 계정 이름이 차례의 어느 줄 계정인가 → 그 밖(옛 표시 · 계정 이름 없음 — 11-12 전에는 a 줄로만 보냈다)은 a. 표시가 없으면 ''
function 표시줄(out, 줄계정 = {}) {
  const 표시 = 표시읽기(out);
  if (!표시) return '';
  if (/^gemini-[a-z]+$/.test(String(표시.줄 || ''))) return 표시.줄;
  if (표시.계정이름 && 줄계정[표시.계정이름]) return 줄계정[표시.계정이름];
  return 'gemini-a';
}

// ── 역할 계정 · 줄 쉼(12-07 유호님 「계정마다 역할별로 세션 나눠서 집행」 · 「서버 오류라고 나온것같은데」) ──

// 역할이 먼저 쓸 줄 차례 — 역할 표의 계정 가운데 차례에 줄이 있는 것(표 차례), 그 뒤 표에 없는 줄(차례의 줄 차례). 줄 객체 그대로 돌려준다
function 역할줄차례(줄들, 역할) {
  return 제미나이역할.역할차례로(줄들 || [], 역할, (l) => l.계정);
}

// 구독이 끝난 계정의 줄(12-19 유호님 「정리해 줘」) — 해지한 Ultra 구독이 끝나는 날 0시(서울)부터 새 보내기에 쓰지 않는다(고른 줄 · 가족 태스크 줄도).
// 끝나는 날은 tools/lib/제미나이역할.js 구독끝. 그 줄로 이미 보낸 대화를 읽는 일은 막지 않는다. 시험은 SYNK_GEMINI_SUB_NOW로 날을 바꾼다(구독시계)
function 구독끝난줄(l, 지금 = 제미나이역할.구독시계()) {
  return Boolean(l) && 제미나이역할.구독끝남(l.계정, 지금);
}

// 줄 쉼 — 서버 오류 · 사라짐 · 빈 답 · 사용량 한도로 막힌 줄은 얼마 동안 새 보내기에 쓰지 않는다(읽기는 보낸 줄에서 그대로 한다).
// 공용차례 폴더의 <줄>.쉼 = { 까지(ms), 꼴, 까닭, 누가, 때 } — 차례.py는 모른다. 웹으로 보내는 도구는 모두 이 실행기를 거치니 아르곤웹끼리만 본다.
// 한도는 Gemini 앱 몫이 몇 시간 단위로 돌아와 3시간, 나머지는 30분(11-13 사라짐 뒤 1~4시간 몰린 날을 보고 짧게 잡았다)
// 권한 창(12-09)은 그 공간이 사람 몫으로 넘어간 것이라 30분 — 다음 보내기는 이름을 바꾼 새 공간에 서지만, 알림 말고 다른 권한 창이면 또 뜰 수 있다
// 화면다름(12-16 밤) — 그 계정의 화면이 바뀌어 누를 자리를 못 찾은 줄. 코드를 고치기 전에는 몇 번을 보내도 같아 두 시간 쉬게 한다(모드 단추도 같은 일이다)
const 쉼분 = Object.freeze({ 서버오류: 30, 사라짐: 30, 빈답: 30, 한도: 180, 권한창: 30, 모드없음: 120, 화면다름: 120 });
const 쉼파일 = (줄) => path.join(path.dirname(차례경로()), `${줄}.쉼`);
const 첨부전용쉼 = j => j?.꼴 === '화면다름' && j.까닭 === '누를 수 있는 「파일 업로드」 메뉴 항목을 하나로 찾지 못함';
function 줄쉼(줄, 지금 = Date.now()) {
  try {
    const j = JSON.parse(fs.readFileSync(쉼파일(줄), 'utf8'));
    if (Number(j?.까지) > 지금) return j;
    return 첨부전용쉼(j?.첨부쉼) && Number(j.첨부쉼.까지) > 지금 ? j.첨부쉼 : null;
  } catch { return null; }
}
function 태스크쉼(줄, 지금 = Date.now()) {
  const j = 줄쉼(줄, 지금);
  return 첨부전용쉼(j) ? null : j;
}
// 쉬게 한다 — 이미 더 오래 쉬고 있으면 줄이지 않는다. 못 적으면(폴더 없음) 이 실행 안에서도 쉬지 않는다(보내기는 그대로)
function 줄쉬게(줄, 꼴, 까닭 = '', 누가 = '', 지금 = Date.now()) {
  const 까지 = 지금 + (쉼분[꼴] || 30) * 60_000;
  const 옛 = 줄쉼(줄, 지금);
  const j = { 까지, 꼴, 까닭: String(까닭 || '').slice(0, 200), 누가, 때: new Date(지금).toISOString() };
  // 첨부만 막힌 두 시간 동안에도 더 짧은 서버 오류나 권한 대기를 놓치지 않는다.
  // 공통 쉼이 끝나면 남은 첨부 쉼만 살아나도록 같은 파일에 보존한다.
  const 후보 = [옛, 옛?.첨부쉼, j].filter(x => Number(x?.까지) > 지금)
    .sort((a, b) => b.까지 - a.까지);
  const 공통 = 후보.find(x => !첨부전용쉼(x)), 첨부 = 후보.find(첨부전용쉼);
  const 기록 = 공통 ? { ...공통 } : 첨부;
  if (공통) {
    delete 기록.첨부쉼;
    if (첨부 && 첨부.까지 > 공통.까지) 기록.첨부쉼 = 첨부;
  }
  if (JSON.stringify(옛) === JSON.stringify(기록)) return 옛;
  try { fs.writeFileSync(쉼파일(줄), JSON.stringify(기록), 'utf8'); } catch { /* 못 적음 */ }
  return 기록;
}
// 이 결과로 줄을 쉬게 할 까닭 — '한도' · '서버오류' · '사라짐' · '빈답' · '권한창' · '모드없음' · '화면다름' · ''(쉬지 않음). 거절 문구(「저는 언어 모델일 뿐이라 …」)는 내용 탓이라 쉬지 않는다
function 쉼까닭(r) {
  if (!r) return '';
  if (r.권한창) return '권한창'; // 브라우저 권한 창으로 공간이 사람 몫이 됐다(12-09) — 보내기 전 · 보낸 뒤 모두
  const 왜 = String(r.까닭 || '');
  if (r.결과 === '멈춤' && /사용량 한도/.test(왜)) return '한도';
  if (r.결과 === 'Gemini 오류') {
    // 까닭 끝의 「…」가 화면에서 본 문구다(아르곤웹.mjs finish) — 오류 문구면 서버 오류로 쉬고, 거절이면 내용 탓이라 쉬지 않는다. 인용이 없으면 옛 잣대로
    const 인용 = /「([\s\S]*)」\)?\s*$/.exec(왜);
    if (인용 ? Gemini오류답(인용[1], true) === '오류' : /(?:오류가|문제가) 발생했습니다|Something went wrong|An error occurred|There was a problem/i.test(왜)) return '서버오류';
  }
  if (r.결과 === '보냄' && r.사라짐) return '사라짐';
  if (r.결과 === '보냄' && /^답 몸이 비었다/.test(왜)) return '빈답';
  // 모드 단추를 못 찾은 줄(12-16 e 줄 unmet22 — 입력창 모드 단추가 「Neon ⌄」 꼴로 바뀌어 두 번 멈춤) — 보내기 전 실패지만 줄 탓이다
  if (r.결과 === '실패' && /^모드 단추가 없음/.test(왜)) return '모드없음';
  // 같은 날 밤 a · e 줄은 입력창과 파일 올리기 단추 이름까지 바뀐 새 화면이 되어, 모드는 골라 놓고 파일 올리기에서 두 번씩 멈췄다. 올린 파일 탓일 수 있는
  // 실패(첨부 칸이 모자람 · 글 파일 칩이 안 보임)는 넣지 않는다 — 파일 하나가 줄을 차례로 모두 쉬게 한다
  if (r.결과 === '실패' && /^(?:입력창을 못 찾음|누를 수 있는 「파일 업로드」 메뉴 항목을 하나로 찾지 못함)/.test(왜)) return '화면다름';
  return '';
}

// 큰 일(12-17) — 지시문과 붙인 글 파일(그림 · 영상 · 소리 · PDF는 빼고)을 합친 바이트가 큰일바이트를 넘는 일이 받은 Gemini 오류 · 빈 답 · 사라짐으로는
// 줄을 쉬게 하지 않는다. 웹은 큰 묶음에서 자주 실패하는데(12-16 12시 ~ 12-17 06시 140KB 넘는 검수 묶음은 18번 보내 2번 받음, 30KB 아래는 11번에 7번)
// 그것은 계정 탓이 아니라 일 탓이다. 196 ~ 197KB 백엔드 묶음이 12-17 01:06 ~ 02:40에 d · b · f · c · a 줄에서 열 번 실패하며 줄을 차례로 30분씩
// 쉬게 해, 작은 일까지 줄을 못 잡았다.
// 문턱은 검수묶음.mjs가 「큰 의뢰서」로 보고 agy에 먼저 보내는 100KB와 같다. 사용량 한도 · 권한 창 · 화면 바뀜은 계정 일이라 그대로 쉰다
const 큰일바이트 = 100 * 1024;
const 글아닌붙임 = /\.(?:png|jpe?g|webp|gif|bmp|heic|heif|mp4|mov|webm|mkv|avi|m4v|mp3|m4a|wav|ogg|flac|aac|pdf)$/i;
function 일글크기(j) {
  let n = Buffer.byteLength(String((j && j.prompt) || ''), 'utf8');
  for (const f of (j && Array.isArray(j.files) ? j.files : [])) {
    if (글아닌붙임.test(String(f))) continue;
    try { n += fs.statSync(f).size; } catch { /* 없는 파일은 세지 않는다 */ }
  }
  return n;
}
// 큰 일의 일 탓 실패(서버 오류 문구 · 빈 답 · 사라짐)면 그 일의 글 바이트, 아니면 0
function 큰일쉼면제(쉼꼴, j) {
  if (쉼꼴 !== '서버오류' && 쉼꼴 !== '빈답' && 쉼꼴 !== '사라짐') return 0;
  const n = 일글크기(j);
  return n > 큰일바이트 ? n : 0;
}
// 큰 일의 오류가 난 줄은 그 일을 다시 보낼 때 비켜 간다(12-17 유호님 「오류있을때는 … 새로운 브라우저에서 해보면 될걸? 그리고 아이디를 다른걸로 해도
// 되는거고」). 줄은 쉬게 하지 않으니(위) 같은 줄을 1분 뒤 다시 두드리던 것을, 쉬지 않는 다른 계정 줄의 새 창으로 곧장 옮긴다. 카본웹묻기가 다시 부른
// 다음 실행도 비켜 가게 답 파일 옆 <답>.피할줄.json에 줄을 적어 두고 세 시간 동안 읽는다. 다른 줄이 하나도 없으면 비켜 갈 곳이 없으니 그 줄을 그대로 쓴다
const 피할줄시간 = 3 * 60 * 60_000;
const 피할줄경로 = (out) => `${out}.피할줄.json`;
function 피할줄읽기(j, 지금 = Date.now()) {
  if (!j || !j.out) return [];
  try {
    const x = JSON.parse(fs.readFileSync(피할줄경로(j.out), 'utf8'));
    const 때 = Date.parse(x.때);
    if (!Number.isFinite(때) || 지금 - 때 > 피할줄시간 || 때 - 지금 > 60_000) return [];
    return Array.isArray(x.줄들) ? [...new Set(x.줄들.filter((s) => /^gemini-[a-z]$/.test(String(s))))] : [];
  } catch { return []; }
}
function 피할줄더하기(j, 줄, 지금 = Date.now()) {
  const 줄들 = [...new Set([...피할줄읽기(j, 지금), ...((j && j.피할줄) || []), 줄].filter(Boolean))];
  if (j && j.out) {
    try { fs.writeFileSync(피할줄경로(j.out), JSON.stringify({ 줄들, 때: new Date(지금).toISOString() }), 'utf8'); } catch { /* 못 적어도 이 실행 안에서는 비켜 간다 */ }
  }
  return 줄들;
}

// ── 공간 정리(12-07 유호님 「항상 새로운 세션에서 시작하거나 task도 이용해도되고」) ──
// 차례를 내려놓기 전에 그 차례가 쓴 공간을 치운다 — tools/아르곤웹정리.mjs를 그 줄의 ego(이름 붙은 ego 줄은 그 서버)에서 한 번 돌린다.
// 탭마다 처음 본 때는 임시 폴더의 공간마다 한 파일(실행이 달라도 같은 공간이면 같은 기록). 못 돌려도 보내기 · 받기에는 상관없다 — 알리기만 한다
const 정리글 = (s) => (s.step === 'space-finished' ? `탭 ${s.닫음}개를 닫고 공간째 닫음(다음 차례는 새 창)`
  : s.step === 'space-kept' ? `탭 ${s.닫음}개 닫음 · ${s.둠}개 둠${s.사람탭 ? ` · 사람이 연 탭 ${s.사람탭}개가 있어 창은 둠` : ''}`
    : s.step === 'space-skip' ? '사람에게 넘긴 공간이라 두었다' : '공간이 없다');
function 공간정리(space, 서버 = '') {
  if (typeof 설정.공간정리 === 'function') return Promise.resolve(설정.공간정리(space, 서버));
  const 탭기록 = path.join(os.tmpdir(), `synk-argonweb-tabs-${String(space).replace(/[^\w.-]/g, '_')}.json`);
  let 글;
  try { 글 = `globalThis.JOB = ${JSON.stringify({ space, 탭기록: 슬래시(탭기록), 탭수명분: 설정.탭수명분 })};\n${fs.readFileSync(정리페이지, 'utf8')}`; }
  catch (e) { console.log(`  ${시각()} 공간 정리 못 함 — ${e.message}`); return Promise.resolve(null); }
  return new Promise((resolve) => {
    let 출력 = '', 끝남 = false, 나중 = null;
    const child = spawn(서버 ? 설정.이름에고(서버) : 설정.에고, { shell: true, windowsHide: true, detached: process.platform !== 'win32' });
    const 받기 = (d) => { 출력 = (출력 + d).slice(-16 * 1024); };
    const 끝 = () => {
      if (끝남) return;
      끝남 = true;
      clearTimeout(제한);
      if (나중) clearTimeout(나중);
      const 단계들 = 출력.split(/\r?\n/).map((l) => { try { return JSON.parse(l.trim()); } catch { return null; } }).filter((x) => x && /^space-/.test(String(x.step)));
      const 단계 = 단계들[단계들.length - 1] || null;
      // 이름을 바꾼 새 공간(<공간>~2 …, 12-09 권한 창)도 함께 치웠으면 그 공간 이름을 앞에 붙인다
      const 글 = 단계들.map((s) => `${s.space && String(s.space).startsWith(`${space}~`) ? `${s.space}: ` : ''}${정리글(s)}`).join(' · ');
      console.log(`  ${시각()} 공간 정리 ${space} — ${단계 ? 글 : `결과 없음(${(출력.trim().split(/\r?\n/).pop() || '출력 없음').slice(0, 160)})`}`);
      resolve(단계);
    };
    const 제한 = setTimeout(() => { 나무끄기(child); 나중 = setTimeout(끝, 5_000); }, 설정.정리상한);
    child.stdout.on('data', 받기);
    child.stderr.on('data', 받기);
    child.stdin.on('error', () => {});
    child.on('error', 끝);
    child.on('close', 끝);
    child.on('exit', () => { if (!끝남 && !나중) 나중 = setTimeout(끝, 5_000); }); // 손주가 관을 쥐어 close가 안 올 때
    child.stdin.end(글);
  });
}

// 이름 붙은 ego 서버가 떠 있나 — 통로 \\.\pipe\mojo.CitroLabs.ego.<판>.<서버>(없으면 '')
function 서버통로(서버) {
  if (process.platform !== 'win32' || !/^[\w-]+$/.test(String(서버 || ''))) return '';
  const 꼴 = new RegExp(`^mojo\\.CitroLabs\\.(?:egolite|ego)\\.[\\d.]+\\.${서버}$`, 'i');
  try { return fs.readdirSync('\\\\.\\pipe\\').find((f) => 꼴.test(f)) || ''; } catch { return ''; }
}

// 이름 붙은 ego 서버를 쓸 수 있게 한다 — 안 떠 있으면 띄우고(데이터 폴더 「User Data <서버>」가 있을 때만 — PC를 다시 켜면 메인 ego만 뜬다, 현장노트
// LoRA 11-05), 붙어 본다(통로가 있어도 ego 판을 올린 뒤 남은 옛 판이면 「Failed to connect」 — 브라우저 노트 11-04 · 11-09). 끄지는 않는다(남의
// 프로세스일 수 있다). { 됨, 띄움, 까닭 } — 서버마다 한 실행에 한 번 본다
const 서버본 = new Map();
async function 서버준비(서버) {
  if (typeof 설정.서버준비 === 'function') return 설정.서버준비(서버);
  if (서버본.has(서버)) return 서버본.get(서버);
  const 끝 = (r) => { 서버본.set(서버, r); return r; };
  if (!/^[\w-]+$/.test(String(서버 || ''))) return 끝({ 됨: false, 띄움: false, 까닭: `ego 서버 이름이 이상하다: ${서버}` });
  let 띄움 = false;
  if (!서버통로(서버)) {
    const exe = process.env.SYNK_EGO_EXE || path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Citro Labs', 'ego lite', 'Application', 'ego.exe');
    const 데이터 = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Citro Labs', 'ego lite', `User Data ${서버}`);
    if (!fs.existsSync(exe) || !fs.existsSync(데이터)) return 끝({ 됨: false, 띄움, 까닭: `ego 서버 ${서버}를 띄울 수 없다 — ${fs.existsSync(exe) ? 데이터 : exe} 없음` });
    try {
      // 알림 권한 창이 뜨면 ego가 작업 공간을 사람 손으로 넘긴다(11-03 0장) — --disable-notifications
      띄움 = await startEgoService({
        ready: () => 서버통로(서버), lock: () => startLock('ego-server-' + 서버),
        launch: () => startBrowser(exe, [`--user-data-dir=${데이터}`, `--ego-server-name=${서버}`, '--disable-notifications']),
        attempts: 60, interval: 500,
      });
    } catch (e) { return 끝({ 됨: false, 띄움, 까닭: `ego 서버 ${서버}를 못 띄움: ${e.message}` }); }
    if (!서버통로(서버)) return 끝({ 됨: false, 띄움, 까닭: `ego 서버 ${서버}에 30초 안에 통로가 안 생겼다` });
  }
  const r = spawnSync(설정.이름에고(서버), { shell: true, windowsHide: true, encoding: 'utf8', timeout: 60_000, input: "console.log('붙음', (await listTaskSpaces()).length)" });
  const 글 = `${r.stdout || ''}${r.stderr || ''}`;
  if (!/붙음 \d+/.test(글)) return 끝({ 됨: false, 띄움, 까닭: `ego 서버 ${서버}에 못 붙음 — ${(글.trim().split(/\r?\n/).filter(Boolean).pop() || `종료 ${r.status}`).slice(0, 200)}` });
  return 끝({ 됨: true, 띄움, 까닭: 띄움 ? `ego 서버 ${서버}를 띄우고 붙음` : `ego 서버 ${서버}에 붙음` });
}

// 한 건마다 공용차례 폴더 gemini.아르곤웹.jsonl에 한 줄 — 줄마다 하루 몇 건 받았나(11-12 두 줄 쓰임 재기). 못 쓰면 그냥 간다
// 곳: AI 스튜디오 놀이터로 보낸 건은 「스튜디오」(12-17 — tools/아르곤스튜디오.js), Gemini 앱은 비운다. 스튜디오 실패는 꼴도 남긴다.
// 약관: 스튜디오 약관 창의 「계속」을 누른 횟수(12-18, 허락이 언제 쓰였나 보기)
function 태스크기록(j, r) {
  if (!j.태스크 || !j.out) return {};
  const 태스크 = path.basename(path.dirname(j.out));
  if (!/^[0-9a-f]{24}$/.test(태스크)) return {};
  const 한도 = 쉼까닭(r) === '한도';
  return { 태스크, ...(j.시간기록 || {}), ...(j.시간기록 && r.결과 === '받음' ? { 회수시각: Date.now() } : {}),
    ...(한도 ? { 꼴: '한도', 전송전: j.할일 === '보내기' && !r.보냄 && !fs.existsSync(표시경로(j.out)) } : {}) };
}

function 쓰임기록(줄, 계정, 이름, j, r, 역할 = '', 곳 = '') {
  try {
    fs.appendFileSync(path.join(path.dirname(차례경로()), 'gemini.아르곤웹.jsonl'),
      `${JSON.stringify({ 때: new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }), 줄, 계정, 이름, ...(역할 ? { 역할 } : {}), ...(곳 ? { 곳 } : {}), 작업: j.이름, 할일: j.할일, 결과: r.결과, ...태스크기록(j, r), ...(곳 && r.꼴 ? { 꼴: r.꼴 } : {}), ...(r.동의 ? { 동의: r.동의 } : {}), ...(r.약관 ? { 약관: r.약관 } : {}) })}\n`);
  } catch { /* 기록 못 함 */ }
}

const 살아있나 = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// 다른 자동 업무가 실제로 기다릴 때만 양보한다. 수동 표, 오래된 표, 이미 끝난 프로세스는 건드리지 않는다.
function 다른자동대기(이름, 폴더 = path.join(path.dirname(차례경로()), 'gemini.queue'), 지금 = Date.now()) {
  try {
    return fs.readdirSync(폴더).some((f) => {
      if (!/^\d+_/.test(f) || f.slice(f.indexOf('_') + 1) === 이름) return false;
      try {
        const 위치 = path.join(폴더, f), 표 = fs.lstatSync(위치);
        if (!표.isFile() || 표.size > 16 || 표.mtimeMs > 지금 || 지금 - 표.mtimeMs > 90_000) return false;
        const m = /^wait=([1-9]\d{0,9})\n$/.exec(fs.readFileSync(위치, 'ascii'));
        return !!m && 살아있나(Number(m[1]));
      } catch { return false; }
    });
  } catch { return false; }
}

// 같은 검수의 세 대화가 각각 5분 이상, 합계 25분 이상 걸려 서버 오류로 끝났을 때만 네 번째 시도를 양보한다.
// 전송부터 오류 확정까지의 구간만 더한다. 순번, 첨부 대기나 계정 교대 시간은 포함하지 않는다.
// 보낸 표시가 남았거나, 이번 실행 전 기록이거나, 거절/빈 답/시간 초과면 기존 복구 절차를 그대로 둔다.
function 장기검수오류셋(out, 줄, 시작, 지금 = Date.now()) {
  if (!(시작 > 0 && 시작 <= 지금) || fs.existsSync(표시경로(out)) || fs.existsSync(out)) return false;
  try {
    const 기록 = JSON.parse(fs.readFileSync(풀린표시경로(out), 'utf8'));
    if (!Array.isArray(기록) || 기록.length < 3 || 기록.at(-1).줄 !== 줄) return false;
    const 셋 = 기록.slice(-3);
    let 이전 = Math.floor(시작 / 1000) * 1000, 누적 = 0;
    for (const x of 셋) {
      const 보냄 = 보낸때({ 시각: x.시각 }), 끝 = 보낸때({ 시각: x.풀린때 });
      const m = /^Gemini 오류 문구 「(.+)」 — 대화는 끝났고 답이 없다$/.exec(x.까닭);
      if (!m || Gemini오류답(m[1], true) !== '오류' || !/^gemini-[a-z]$/.test(x.줄)
          || !(보냄 >= 이전 && 끝 <= 지금 && 끝 - 보냄 >= 5 * 60_000)) return false;
      누적 += 끝 - 보냄;
      이전 = 끝;
    }
    return 누적 >= 25 * 60_000 && new Set(셋.map(x => x.줄)).size === 3;
  } catch { return false; }
}

// ── 올리기 잠금 ──
// 한 ego 브라우저에서 파일 올리기는 한 번에 하나(10-31 a · b 두 줄 동시 올리기에서 첨부 0장). 11-08부터 gemini 차례를 잡은 뒤, 파일이 있는 보내기
// 한 건의 「올리기 ~ 보내기 누르기 직전」에만 쥔다 — 앞 판은 차례를 기다리는 동안에도 쥐어, a · b 줄이 꺼진 07:41~14:22 내내 차례만 기다리던
// 주인(07:13부터) 하나가 이 PC의 카본 아홉 건을 묶었다(현장노트 gemini_사진 「올리기 잠금」).
// 잠금 폴더 = <열쇠>.key(먼저 씀) + owner.json { pid, 이름, 시각, 상한, 열쇠, 판: 2(열쇠 파일을 쓰는 판), 할일 }. 푸는 것 · 넘겨받는 것은 모두 그 열쇠 파일 지우기로 확인한다 —
// 지우기는 한 사람만 되고, 그새 풀리고 새 주인이 잡은 폴더에는 그 열쇠 파일이 없다(11-08 GPT 검수 — 「읽고 지우기」 · 「옮겼다 되돌리기」는 그 틈에
// 새 주인 것을 지울 수 있었다). 페이지 스크립트가 누르기 직전 · 그 앞에서 끝날 때 · 상한에 스스로 풀고, 부르는 쪽은 상한 + 끄기여유에도 쥐고 있으면
// 실행기를 나무째 끄고 푼다. 기다리는 쪽은 주인 pid가 없거나, 살아 있어도 상한 + 넘김여유를 넘겼으면 「멈춘 주인」으로 치우고 넘겨받는다
// (그 프로세스는 끄지 않는다). 보냄 표시(<답>.보냄.json)는 잠금과 따로라 치울 때도 건드리지 않는다.
const 설정 = {
  폴더: path.join(os.tmpdir(), 'synk-argonweb-upload.lock'),
  기록폴더: path.join(__dirname, '..', '.tmp', '아르곤웹'), // 원문은 공개 저장소 밖에, 실행마다 새 폴더(재시도도 덮지 않음)
  에고: 'ego-browser nodejs', // 페이지 스크립트를 표준 입력으로 받는 실행기(시험은 가짜로 바꾼다)
  이름에고: (서버) => `ego-browser --ego-server-name=${서버} nodejs`, // 이름 붙은 ego 서버에서 도는 줄의 실행기(시험은 가짜로 바꾼다)
  서버준비: null, // 시험용 — 함수(서버)면 이름 붙은 ego 준비(띄우기 · 붙어 보기) 대신 부른다
  쉼: 10_000, // 기다리는 쪽이 다시 보는 간격
  보통쉼: 15_000, // 메인 ego를 보통 세션이 쥔 동안 올리기를 미루고 다시 보는 간격
  살핌: 2_000, // 쥔 쪽이 스크립트가 잠금을 풀었는지 보는 간격
  다시보냄쉼: 60_000, // 사라짐(안 보내짐) 뒤 한 번 다시 보내기 전에 쉰다(11-13 — 줄 쉼과 같은 1분, 회선을 바로 다시 두드리지 않게)
  끄기여유: 60_000, // 상한 뒤 페이지 스크립트가 스스로 그만두고 풀 틈 — 그래도 쥐고 있으면 실행기를 끈다
  넘김여유: 3 * 60_000, // 상한 뒤 이만큼 지나도 살아 쥐고 있으면 멈춘 주인
  빈잠금: 2 * 60_000, // 주인 표시(owner.json) 없는 잠금 폴더가 이만큼 묵으면 쓰다 끊긴 것
  옛판줄: 75 * 60_000, // 상한 없는 옛 판 주인이 gemini 줄을 이만큼 넘게 쥐면 멈춘 것(한 차례 최대 — 새 건 12분 + 한 건 30분 + 1분 + 다시 읽기 30분)
  옛판잠금: 60 * 60_000, // 상한 없는 옛 판 주인이 줄도 번호표도 없이 이만큼 넘게 쥐면 멈춘 것(--차례없이 한 차례 — 새 건 12분 + 한 건 30분 + 1분 남짓)
  상한: 0, // 시험용 — 0이 아니면 올리기 상한(ms)을 이것으로
  탭수명분: 120, // 공간 정리가 이만큼 넘게 열린 관리 탭은 답이 생기는 중이어도 닫는다(12-07 — 며칠씩 사는 탭을 막는다)
  정리상한: 90_000, // 공간 정리 실행기 한 번의 상한 — 넘기면 끄고 넘어간다(보내기 · 받기와 상관없다)
  공간정리: null, // 시험용 — 함수(space, 서버)면 ego로 정리 스크립트를 돌리는 대신 부른다
  ego자리: null, // 시험용 — 함수(opts, fn)면 lib/ego차례.js의 ego실행감싸기 대신 부른다(가짜 실행기로 자리를 돌려주는지 볼 때)
  // 잡은 줄이 줄에서 기다리는 사이 쉬게 된 일이 이만큼 이어지면 멈춘다. 0이면 그 실행의 켜진 웹 줄 수(12-17 — 웹 줄 수만큼, 그 뒤는 부른 쪽이
  // agy로 돌린다. 처음 둔 고정 6은 같은 날 저녁 줄이 여덟이 되자 쉬지 않는 줄을 둘 남기고 멈출 수 있었다)
  쉼헛잡음한도: 0,
};
const 때 = (ms) => new Date(ms).toLocaleTimeString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 5);
const 분수 = (ms) => Math.max(0, Math.round(ms / 60_000));

// 올리기 상한 — 10분 + 25MB마다 1분(올림), 15분까지. 첫 화면 · 모드 고르기 · 올리기 · 썸네일 뒤 기다림 · 지시문 넣기까지(보통 1~4분)
function 올리기상한(바이트) {
  return 설정.상한 || Math.min(15 * 60_000, 10 * 60_000 + Math.ceil(Math.max(0, Number(바이트) || 0) / (25 * 1024 * 1024)) * 60_000);
}
function 올리기상한계산(files) {
  return 올리기상한((files || []).reduce((n, f) => { try { return n + fs.statSync(f).size; } catch { return n; } }, 0));
}

// owner.json — 없거나 덜 써졌으면 null, 읽다 막히면 { 모름: true }(멀쩡한 잠금을 「주인 표시 없음」으로 치우지 않게)
function 잠금주인읽기(dir) {
  let 글;
  try { 글 = fs.readFileSync(path.join(dir, 'owner.json'), 'utf8'); } catch (e) { return e.code === 'ENOENT' ? null : { 모름: true }; }
  try { const j = JSON.parse(글); return j && typeof j === 'object' ? j : null; } catch { return null; }
}

const 열쇠파일 = (dir, 열쇠) => path.join(dir, `${열쇠}.key`);
const 열쇠파일들 = (dir) => { try { return fs.readdirSync(dir).filter((f) => f.endsWith('.key')); } catch { return []; } };
// 폴더 하나의 정체 — 같은 경로에 새로 만든 잠금 폴더와 가린다(윈도는 파일 번호, 리눅스는 번호가 다시 쓰여도 만든 때로). 못 읽으면 ''
const 폴더표 = (dir) => { try { const s = fs.statSync(dir, { bigint: true }); return `${s.ino}:${s.birthtimeNs}`; } catch { return ''; } };
const 잠깐 = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// 파일 하나를 지운다 — 지웠으면 true, 없으면 false. 윈도에서 남이 잠깐 연 핸들(EPERM · EBUSY · EACCES)이면 쉬고 세 번까지
function 지우기(f) {
  for (let i = 0; ; i += 1) {
    try { fs.unlinkSync(f); return true; } catch (e) {
      if (e.code === 'ENOENT') return false;
      if (i >= 3 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      잠깐(50);
    }
  }
}

// 내 열쇠 파일이 아직 있나 — 읽다 막히면 있는 것으로 본다(멀쩡히 쥔 잠금을 풀린 것으로 보지 않게)
function 열쇠있음(dir, 열쇠) {
  try { fs.statSync(열쇠파일(dir, 열쇠)); return true; } catch (e) { return e.code !== 'ENOENT'; }
}

// 열쇠를 지운(끝난) 잠금 폴더를 치운다 — 경로째 지우지 않고 고유한 이름으로 옮긴 뒤 지운다(지우는 사이 남이 같은 경로에 새로 잡은 잠금을 안 건드리게).
// 못 옮기면(열린 핸들) 그대로 둔다 — 열쇠 없이 2분 묵은 폴더는 기다리는 쪽이 치운다
function 폴더치우기(dir) {
  const 무덤 = `${dir}.풀림-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  for (let i = 0; ; i += 1) {
    try { fs.renameSync(dir, 무덤); break; } catch (e) {
      if (e.code === 'ENOENT' || i >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) return;
      잠깐(50);
    }
  }
  try { fs.rmSync(무덤, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* 옮긴 이름은 잠금이 아니다 */ }
}

// 내 열쇠 파일을 지운 사람만 푼다 — 지운 뒤 그 폴더는 아무도 못 잡는다(mkdir가 막힘). 남이 넘겨받은 잠금에는 내 열쇠 파일이 없다
function 잠금풀기(dir, 열쇠) {
  try { if (!지우기(열쇠파일(dir, 열쇠))) return false; } catch { return false; }
  폴더치우기(dir);
  return true;
}

// 이 이름의 차례 — 차례.py는 줄을 쥐면 `<줄>.lock/owner.txt` 첫 줄에 「이름 날짜 시각 …」(이 PC 시각)을 쓰고, 기다리는 동안은 `gemini.queue/<번호>_<이름>`
// 번호표를 둔다. 쥔 줄 { 줄, 시각 } · 번호표로 기다림 '줄섬' · 둘 다 없음 null · 읽다 막히면 '모름'
function 줄주인(이름) {
  const dir = path.dirname(차례경로());
  let 모름 = false;
  for (const [줄, 폴더] of [['gemini-a', 'gemini.lock'], ['gemini-b', 'gemini-b.lock']]) {
    let 첫 = '';
    try { 첫 = fs.readFileSync(path.join(dir, 폴더, 'owner.txt'), 'utf8').split(/\r?\n/)[0]; } catch (e) { if (e.code !== 'ENOENT') 모름 = true; continue; }
    const [누구, 날, 때글] = 첫.trim().split(/\s+/);
    if (누구 === 이름) return { 줄, 시각: Date.parse(`${날}T${때글}`) };
  }
  if (모름) return '모름';
  try {
    if (fs.readdirSync(path.join(dir, 'gemini.queue')).some((f) => /^\d+_/.test(f) && f.slice(f.indexOf('_') + 1) === 이름)) return '줄섬';
  } catch (e) { if (e.code !== 'ENOENT') return '모름'; }
  return null;
}

// 올리기 잠금 주인을 치울지 — 주인 = owner.json, 본 = { 살아있음, 폴더나이(ms), 열쇠없음(새 판 열쇠 파일이 없음), 줄: 줄주인() }.
// { 치움, 멈춤(살아 있는데 멈춘 주인 — 막힘 기록에 남김), 까닭 }
function 멈춘주인(주인, 지금, 본 = {}, 값 = 설정) {
  const 치움 = (까닭, 멈춤 = true) => ({ 치움: true, 멈춤, 까닭 });
  const 둠 = (까닭) => ({ 치움: false, 멈춤: false, 까닭 });
  if (주인 && 주인.모름) return 둠('주인 표시를 못 읽음 — 다음 바퀴에 다시 본다');
  const 나이 = Number(본.폴더나이);
  if (!주인) return Number.isFinite(나이) && 나이 > 값.빈잠금 ? 치움(`주인 표시 없는 잠금이 ${분수(나이)}분 묵음(쓰다 끊김)`, false) : 둠('주인 표시를 쓰는 중');
  if (!본.살아있음) return 치움(`주인 pid ${주인.pid}가 없다`, false);
  // 열쇠 파일을 쓰는 판(판 2)은 열쇠를 먼저 쓰니, 열쇠 파일 없는 주인 표시는 푸는 중이거나 열쇠만 지우고 폴더를 못 지운 채 끝난 잠금이다
  // (열쇠를 지우면 폴더 시각이 새로 찍혀 막 푼 것은 2분 안 — 11-08 윈도에서 잼)
  if (주인.열쇠 && Number(주인.판) >= 2 && 본.열쇠없음 && Number.isFinite(나이) && 나이 > 값.빈잠금) return 치움(`열쇠 없이 ${분수(나이)}분 남은 잠금(풀다 끊김)`, false);
  const 끝 = Date.parse(주인.상한);
  if (Number.isFinite(끝)) {
    if (지금 > 끝 + 값.넘김여유) return 치움(`살아 있지만 올리기 상한(${때(끝)})을 ${분수(지금 - 끝)}분 넘김`);
    return 둠(`올리는 중 — 상한 ${때(끝)}${지금 > 끝 ? ' 넘김(주인이 끄고 풀기를 기다림)' : ''}`);
  }
  // 11-08 앞 판 — 상한이 없고 차례를 기다리는 동안에도 쥔다. 올리기는 gemini 줄을 쥐었을 때만 한다
  if (본.줄 === '모름') return 둠('옛 판 주인 — 차례 줄 · 번호표를 못 읽음');
  if (본.줄 === '줄섬') return 치움('옛 판 주인이 gemini 줄 없이 번호표로 차례를 기다리는 중(올리는 중일 수 없다)');
  if (본.줄) {
    const 쥔 = 지금 - 본.줄.시각;
    if (Number.isFinite(쥔) && 쥔 > 값.옛판줄) return 치움(`옛 판 주인이 ${본.줄.줄} 줄을 ${분수(쥔)}분째 쥐고 있다`);
    return 둠(`옛 판 주인이 ${본.줄.줄} 줄을 쥐고 있다 — 올리는 중일 수 있다`);
  }
  // 줄도 번호표도 없다 — 차례 사이 잠깐이거나, --차례없이(부르는 쪽이 다른 이름으로 차례를 쥠)로 올리는 중일 수 있다(11-08 GPT 검수)
  const 쥔지 = 지금 - Date.parse(주인.시각);
  if (Number.isFinite(쥔지) && 쥔지 > 값.옛판잠금) return 치움(`옛 판 주인이 줄 · 번호표 없이 잠금을 ${분수(쥔지)}분째 쥐고 있다`);
  return 둠('옛 판 주인 — 줄 · 번호표가 안 보인다(차례 사이 · --차례없이일 수 있다)');
}

const 같은주인 = (a, b) => (!a && !b) || (!!a && !!b && (a.열쇠 || b.열쇠 ? a.열쇠 === b.열쇠 : a.pid === b.pid && a.이름 === b.이름 && a.시각 === b.시각));
const 주인글 = (주인) => (주인 ? `${주인.이름 || '?'}(pid ${주인.pid}${주인.시각 ? `, ${때(Date.parse(주인.시각))}부터` : ''}${주인.상한 ? ` · 상한 ${때(Date.parse(주인.상한))}` : ' · 옛 판'})` : '주인 표시 없음');

// 공용차례 README 「막힘 기록」에 한 줄(차례.py와 같은 꼴) — 기록을 못 써도 잠금은 넘긴다
function 막힘기록(글) {
  const f = path.join(path.dirname(차례경로()), 'README.md');
  try {
    if (!fs.existsSync(path.dirname(f))) return;
    const 앞 = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    const 때글 = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(5, 16);
    fs.appendFileSync(f, `${앞 && !앞.endsWith('\n') ? '\n' : ''}- ${때글} ${글}\n`);
  } catch { /* 기록 못 함 */ }
}

// 판단한 주인의 잠금을 치운다(본열쇠 = 판단할 때 그 폴더에 있던 열쇠 파일 이름들). 새 판(열쇠가 있는 주인)은 그 열쇠 파일 지우기로 확인한다 — 한 사람만
// 지우고, 그새 풀리고 새 주인이 잡은 폴더에는 이 파일이 없어 손대지 않는다. 열쇠 파일이 이미 없는 같은 주인 표시는 남이 막 푸는 중일 수 있어(열쇠를
// 지우면 폴더 시각이 새로 찍힌다) 2분 묵었을 때만 치운다 — 막 지운 것을 남이 치우고 새로 잡은 뒤 푸는 쪽이 그 새 잠금을 지우던 틈(11-08 GPT 다시 검수 GA2).
// 열쇠로 확인 못 하는 잠금(옛 판 · 주인 표시 없음 · 열쇠만 지우고 끊긴 것)은 다른 이름으로 옮긴 뒤 주인 표시와 열쇠 파일들이 판단할 때와 같으면 지우고,
// 다르면(그새 새 주인) 제자리로 돌린다 — 쓰다 끊겨 열쇠만 남은 폴더도 판단 때와 같으니 치운다(GA3). 본표(판단한 폴더의 정체)를 주면 옮긴 폴더가
// 그 폴더일 때만 지운다 — 판단하는 사이 남이 치우고 같은 경로에 새로 잡은 폴더가 빈 주인 표시 · 같은 열쇠 목록으로 맞아 떨어져도 안 지운다(세 번째 검수).
// 다시 잡아 볼 만하면 true, 이번 바퀴는 기다릴 것이면 false(남이 푸는 중 · 열린 파일로 못 옮김)
function 잠금치우기(dir, 주인, 판단, 나, 본열쇠 = [], 본표 = '') {
  let 기대열쇠 = 본열쇠;
  if (주인 && 주인.열쇠) {
    let 지움;
    try { 지움 = 지우기(열쇠파일(dir, 주인.열쇠)); } catch { return false; }
    if (지움) { 폴더치우기(dir); return 치운뒤(주인, 판단, 나); }
    const 지금 = 잠금주인읽기(dir);
    if (!지금 || 지금.열쇠 !== 주인.열쇠) return true; // 그새 풀렸거나 새 주인이다 — 다시 잡아 본다
    let 나이 = 0;
    try { 나이 = Date.now() - fs.statSync(dir).mtimeMs; } catch { return true; }
    if (나이 <= 설정.빈잠금) return false; // 열쇠가 막 지워졌다 — 남이 푸는 중이니 한 바퀴 기다린다
    기대열쇠 = []; // 열쇠만 지우고 끊긴 잠금 — 열쇠 파일 없는 그 주인 표시로 옮겨 치운다
  }
  const 옮김 = `${dir}.치움-${process.pid}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  try { fs.renameSync(dir, 옮김); } catch (e) { return e.code === 'ENOENT'; }
  const 같은열쇠 = (a, b) => a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]);
  if ((본표 && 폴더표(옮김) !== 본표) || !같은주인(잠금주인읽기(옮김), 주인) || !같은열쇠(열쇠파일들(옮김), 기대열쇠)) {
    try { fs.renameSync(옮김, dir); } catch { fs.rmSync(옮김, { recursive: true, force: true }); console.log(`  ${시각()} 올리기 잠금을 치우다 새 주인 것을 옮겼는데 제자리가 이미 찼다 — 옮긴 것은 지웠다(드묾)`); }
    return true;
  }
  try { fs.rmSync(옮김, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch { /* 옮긴 이름으로 남아도 잠금은 아니다 */ }
  return 치운뒤(주인, 판단, 나);
}

function 치운뒤(주인, 판단, 나) {
  console.log(`  ${시각()} 올리기 잠금 치움 — ${주인글(주인)} · ${판단.까닭}${판단.멈춤 ? ' — 그 프로세스는 끄지 않고 차례를 넘겨받는다' : ''}`);
  if (판단.멈춤) 막힘기록(`${나}(아르곤웹 올리기 잠금): ${주인글(주인)} 잠금을 치우고 넘겨받음 — ${판단.까닭}. 그 프로세스는 끄지 않았다`);
  return true;
}

// 올리기 잠금을 잡는다 — { 폴더, 열쇠, 잡은때, 상한(ms), 풀기() }. 선택.그만()이 참이 되면(차례를 잃음) 기다리기를 그만두고 null
async function 올리기잠금(이름, 상한ms, 선택 = {}) {
  const dir = 설정.폴더;
  const 열쇠 = crypto.randomBytes(8).toString('hex');
  let 알림 = 0, 막힘 = 0;
  for (;;) {
    if (선택.그만 && 선택.그만()) return null;
    try { fs.mkdirSync(dir); } catch (e) {
      // 윈도는 지우는 중인 폴더(남이 막 푼 잠금)에 mkdir하면 EPERM · EACCES를 낸다 — 잠깐 쉬고 다시(1분 넘게 이어지면 진짜 막힘)
      if (['EPERM', 'EACCES', 'EBUSY'].includes(e.code) && (막힘 += 1) <= 120) { await 쉬기(500); continue; }
      if (e.code !== 'EEXIST') throw e;
      막힘 = 0;
      // 한 폴더에서 읽었을 때만 판단한다 — 읽는 사이 남이 치우고 같은 경로에 새로 잡으면 서로 다른 잠금의 주인 표시 · 시각 · 열쇠 목록이 섞인다(세 번째 검수)
      const 표 = 폴더표(dir);
      const 주인 = 잠금주인읽기(dir);
      const 본열쇠 = 열쇠파일들(dir); // 판단할 때 그 폴더의 열쇠 파일들 — 옮겨 치울 때 이것과 같아야 지운다
      let 폴더나이 = 0;
      try { 폴더나이 = Date.now() - fs.statSync(dir).mtimeMs; } catch { continue; } // 그새 풀렸다
      if (!표 || 폴더표(dir) !== 표) { await 쉬기(Math.min(설정.쉼, 1000)); continue; } // 그새 바뀌었다 — 다시 본다
      // 내 열쇠가 든 폴더 — 내가 만들고 쓰다 잃었던(남이 옮겼다 되돌린) 잠금이다. 주인 표시를 마저 쓰고 잡는다
      if (본열쇠.includes(`${열쇠}.key`) && !주인) {
        const 잡음 = 잠금마저쓰기(dir, 이름, 열쇠, 상한ms, 선택);
        if (잡음) return 잡음;
        continue;
      }
      const 읽음 = 주인 && !주인.모름;
      const 판단 = 멈춘주인(주인, Date.now(), {
        살아있음: !!읽음 && 살아있나(주인.pid), 폴더나이,
        열쇠없음: !!읽음 && !!주인.열쇠 && !열쇠있음(dir, 주인.열쇠),
        줄: 읽음 && !주인.상한 ? 줄주인(주인.이름) : null,
      });
      if (판단.치움 && 잠금치우기(dir, 읽음 ? 주인 : null, 판단, 이름, 본열쇠, 표)) continue;
      if (Date.now() - 알림 > 60_000) { console.log(`  ${시각()} 올리기 잠금 기다림 — ${주인글(읽음 ? 주인 : null)} · ${판단.까닭}`); 알림 = Date.now(); }
      await 쉬기(설정.쉼);
      continue;
    }
    try { fs.writeFileSync(열쇠파일(dir, 열쇠), ''); } catch (e) { // 열쇠가 먼저 — 열쇠 파일 없는 새 판 주인 표시는 푸는 중이거나 끝난 잠금으로 본다
      if (e.code === 'ENOENT') continue; // 잡은 폴더가 그새 없어졌다(남이 옮겨 치우는 틈 — 드묾) — 처음부터 다시
      throw e;
    }
    const 잡음 = 잠금마저쓰기(dir, 이름, 열쇠, 상한ms, 선택);
    if (잡음) return 잡음;
  }
}

// 열쇠를 쓴 잠금 폴더에 주인 표시를 쓴다 — { 폴더, 열쇠, 잡은때, 상한, 풀기() }. 쓰는 사이 폴더를 잃었으면(ENOENT) 내 열쇠만 풀고 null(처음부터 다시).
// 실패해도 경로째 지우지 않는다 — 그 경로는 남의 새 잠금일 수 있다
function 잠금마저쓰기(dir, 이름, 열쇠, 상한ms, 선택) {
  const 잡은때 = Date.now();
  const 상한 = 잡은때 + 상한ms;
  try {
    fs.writeFileSync(path.join(dir, 'owner.json'), JSON.stringify({ pid: process.pid, 이름, 시각: new Date(잡은때).toISOString(), 상한: new Date(상한).toISOString(), 열쇠, 판: 2, 할일: 선택.할일 || '' }));
  } catch (e) {
    잠금풀기(dir, 열쇠);
    if (e.code === 'ENOENT') return null;
    throw e;
  }
  return { 폴더: dir, 열쇠, 잡은때, 상한, 풀기: () => 잠금풀기(dir, 열쇠) };
}

// 실행기를 나무째 끈다 — 윈도는 shell(cmd.exe)만 끄면 손주 ego-browser.exe가 남아 출력 관이 안 닫힌다(close가 안 온다).
// ego 안 스크립트는 이것으로 안 멈춘다(현장노트 gemini_사진 「실행기를 꺼도 ego 안 스크립트는 산다」) — 올리기 마감은 페이지 스크립트가 스스로 지킨다
function 나무끄기(child) {
  if (!child || !child.pid || child.exitCode !== null || child.signalCode) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, timeout: 30_000 });
  else { try { process.kill(-child.pid, 'SIGKILL'); } catch { try { child.kill('SIGKILL'); } catch { /* 이미 끝남 */ } } }
}

// ── 한 건 ──

// console 단계 요약과 별개로 두 관의 실제 바이트를 받는 즉시 보존한다. ego의 오류 머리 · 스택은 마지막 두 줄보다 앞에 있다(11-08 묶음 읽기).
// 줄 파싱은 관마다 따로 한다 — UTF-8/JSON 한 줄이 여러 data 사건에 나뉘거나 두 관이 번갈아 와도 깨뜨리지 않는다.
function 실행기기록(job, u, mode) {
  fs.mkdirSync(설정.기록폴더, { recursive: true });
  const dir = fs.mkdtempSync(path.join(설정.기록폴더, `${new Date().toISOString().replace(/[:.]/g, '-')}-${process.pid}-`));
  const 기록 = { 폴더: dir, stdout: path.join(dir, 'stdout.log'), stderr: path.join(dir, 'stderr.log'), 실행: path.join(dir, '실행.json') };
  const 정보 = { 시작: new Date().toISOString(), 작업: job.이름, mode, u, ...(job.줄 ? { 줄: job.줄 } : {}), out: job.out };
  fs.writeFileSync(기록.실행, JSON.stringify(정보, null, 2) + '\n');
  const 관 = {}, 판정줄 = [];
  const 줄찍기 = (s) => { for (const l of s) { 판정줄.push(l); if (l.trim().startsWith('{"step"')) console.log(`    ${l.trim()}`); } };
  for (const name of ['stdout', 'stderr']) {
    fs.writeFileSync(기록[name], Buffer.alloc(0));
    관[name] = { 바이트: 0, decoder: new StringDecoder('utf8'), 남음: '' };
  }
  return {
    기록,
    받기(name, d) {
      const p = 관[name];
      fs.appendFileSync(기록[name], d);
      p.바이트 += d.length;
      const lines = (p.남음 + p.decoder.write(d)).split(/\r?\n/);
      p.남음 = lines.pop();
      줄찍기(lines);
    },
    출력: () => [...판정줄, ...Object.values(관).map((p) => p.남음)].join('\n'),
    끝(정보더) {
      for (const p of Object.values(관)) { 줄찍기([p.남음 + p.decoder.end()]); p.남음 = ''; }
      fs.writeFileSync(기록.실행, JSON.stringify({ ...정보, ...정보더, 끝: new Date().toISOString(), 바이트: Object.fromEntries(Object.entries(관).map(([n, p]) => [n, p.바이트])) }, null, 2) + '\n');
    },
  };
}

// 페이지 스크립트 한 번. 파일을 올리는 보내기는 올리기 잠금을 쥐고 띄워, 스크립트가 스스로 풀 때까지(누르기 직전 · 그 앞에서 끝남 · 마감) 본다.
// 실행기 출력은 끝에 한꺼번에 올 때가 있어(현장노트 gemini_사진) 잠금이 풀렸는지는 owner.json으로 본다. 선택 = { 이름(줄 이름), 그만() }
// ego 차례(축 3-C, lib/ego차례.js) — 실제 ego-browser를 띄우는 한 번을 이 PC의 ego 동시 상한(평시 2 · LoRA 학습 중 1) 안에서 돈다.
// 하위 미학맹검.js는 이 도구를 부르므로 따로 잡지 않는다. 시험이 실행기를 가짜로 바꿨거나 시험 맥락이면 그대로 지난다(기다림 상한을 넘겨도 진행).
// 자리는 탭을 열고 모드를 고르고 올리고 보내는 동안만 쥔다(12-17 유호님 「고쳐 줘」). 페이지가 답 기다림에 들며 쓰는 파일(JOB.답기다림)을
// 페이지한번이 보면 바로 돌려주고, 탭과 실행기는 답을 받을 때까지 그대로 둔다 — 여섯 줄이 있어도 답을 기다리는 두 건이 자리를 쥐어 한 번에 두 건만
// 돌던 것을 푼다. 확인 · 보내기 전에 끝난 실행은 끝날 때 돌려준다. SYNK_EGO_WAIT_RELEASE=off면 옛길대로 답을 받을 때까지 쥔다.
const 기본에고 = 설정.에고;
const 기다림에도쥠 = (env = process.env) => /^(?:0|false|off|끔)$/i.test(String(env.SYNK_EGO_WAIT_RELEASE ?? '').trim());
function 실행자리필수(job) {
  const 검사 = job.시간기록?.브라우저확인;
  return Boolean(검사?.quiet || 검사?.retry);
}

async function 페이지돌리기(job, u, mode, 계정, 선택 = {}) {
  // 시험이 진짜 자리 도구를 임시 상태 폴더로 넣었으면(설정.ego자리) 시험 맥락이어도 그것으로 잡는다
  const 시험자리 = typeof 설정.ego자리 === 'function' ? 설정.ego자리 : null;
  if (!시험자리) {
    if (설정.에고 !== 기본에고 || process.env.NODE_TEST_CONTEXT) return 페이지한번(job, u, mode, 계정, 선택);
  }
  const ego실행감싸기 = 시험자리 || require('./lib/ego차례.js').ego실행감싸기;
  return ego실행감싸기({ tag: 'argonweb' }, (손잡이) => {
    if (실행자리필수(job) && !손잡이?.acquired && !손잡이?.reentrant) {
      throw new Error('글 태스크의 공용 브라우저 자리가 확인되지 않아 전송 중지');
    }
    if (실행자리필수(job)) 선택.공간사용?.(job);
    // 자리를 기다린(최대 15분) 사이 보내기가 그만되었으면 페이지를 띄우지 않는다(GA6) — 아래 올리기 잠금 대기의 그만과 같은 꼴로 돌려준다
    if (mode === '보내기' && typeof 선택.그만 === 'function' && 선택.그만()) {
      const 기록 = 실행기기록(job, u, mode);
      기록.끝({ code: null, 그만: true });
      return { code: null, 출력: '', 기록: 기록.기록, 그만: true };
    }
    const 놓기 = 손잡이 && typeof 손잡이.release === 'function' && !기다림에도쥠() ? () => 손잡이.release() : null;
    return 페이지한번(job, u, mode, 계정, { ...선택, 자리놓기: 놓기 });
  });
}

async function 페이지한번(job, u, mode, 계정, 선택 = {}) {
  const 기록 = 실행기기록(job, u, mode); // 파일을 못 쓰면 잠금 · 브라우저를 잡기 전에 멈춘다
  if (!job.서버 && 설정.에고 === 기본에고 && !process.env.NODE_TEST_CONTEXT) {
    await prepareEgo().catch(() => {}); // 준비할 수 없는 설치본도 기존 CLI로 연결한다.
  }
  let 잠금 = null;
  // AI 스튜디오(12-17)는 글 파일을 올리지 않고 입력칸에 붙여 넣는다 — 파일 고르기 창을 쓰지 않으니 올리기 잠금을 잡지 않는다
  if (mode === '보내기' && (job.files || []).length && job.곳 !== '스튜디오') {
    const 잡기 = () => 올리기잠금(선택.이름 || 'argonweb', 올리기상한계산(job.files), { 그만: 선택.그만, 할일: `보내기 ${job.이름 || ''} · 첨부 ${job.files.length}개` });
    잠금 = await 잡기();
    // 메인 ego를 「보통」 세션(굽기 실행기 등 — 올리기 잠금을 안 쓴다)이 쥐고 있으면 같은 브라우저라 올리기가 엉킨다(10-31). 차례는 보통 세션이 쥔 동안
    // 메인 ego 줄을 새로 안 주지만, 이미 쥔 줄에서 다음 건을 올리려는 참이거나 11-12 전 판 차례로 기다리던 보통 세션이 끼어들 수 있다 — 잠금을 쥔 뒤
    // 보고(한쪽은 늘 다른 쪽을 본다), 있으면 잠금을 내려놓고 그 세션이 놓을 때까지 기다린다(이름 붙은 ego 줄은 다른 브라우저라 안 본다)
    let 알림 = false;
    while (잠금 && !job.서버 && typeof 선택.메인보통 === 'function') {
      const 누구 = 선택.메인보통();
      if (!누구) break;
      잠금.풀기();
      if (!알림) { 알림 = true; console.log(`  ${시각()} 메인 ego를 보통 세션(${누구})이 쥐고 있다 — 같은 브라우저라 그 세션이 놓을 때까지 올리지 않고 기다린다`); }
      await 쉬기(설정.보통쉼);
      if (선택.그만 && 선택.그만()) { 잠금 = null; break; }
      잠금 = await 잡기();
    }
    if (!잠금) { 기록.끝({ code: null, 그만: true }); return { code: null, 출력: '', 기록: 기록.기록, 그만: true }; }
  }
  // 답 기다림 알림 파일(12-17) — 자리를 돌려줄 수 있을 때만 페이지에 준다. 실행마다 새 기록 폴더라 앞 실행이 남긴 파일을 잘못 보지 않는다
  const 놓기 = typeof 선택.자리놓기 === 'function' ? 선택.자리놓기 : null;
  const 기다림파일 = 놓기 ? path.join(기록.기록.폴더, '답기다림') : '';
  const script = 페이지글({ ...job, ...(잠금 ? { upload: { lock: 슬래시(잠금.폴더), key: 잠금.열쇠, deadline: 잠금.상한 } } : {}), ...(기다림파일 ? { 답기다림: 기다림파일 } : {}) }, u, mode, 계정);
  const 상한 = (mode === '확인' ? 5 : 답기다림분(job, mode) + 18) * 60_000; // 페이지 스크립트 자체 상한(올리기 · 보냄 확인 · 답) 뒤의 마지막 그물 — 확인은 화면 하나라 5분
  // 이름 붙은 ego에서 도는 줄은 그 서버로(차례 `계정`의 ego=) — 메인 ego에서 그 줄 주소를 열면 다른 계정이다. 리눅스는 나무째 끄려고 따로 무리를 만든다
  const child = spawn(job.서버 ? 설정.이름에고(job.서버) : 설정.에고, { shell: true, windowsHide: true, detached: process.platform !== 'win32' });
  child.stdout.on('data', (d) => 기록.받기('stdout', d));
  child.stderr.on('data', (d) => 기록.받기('stderr', d));
  child.stdin.on('error', () => {}); // 실행기가 먼저 끝나면 EPIPE — 출력으로 가른다
  let 끝남 = false, 종료, 실행오류 = '', 관닫음 = false;
  const 닫힘 = new Promise((resolve) => {
    const 끝 = (code) => { if (!끝남) { 끝남 = true; resolve(code); } };
    child.on('close', 끝);
    child.on('error', (e) => { 실행오류 = e.stack || e.message; 끝(null); });
    // 끈 뒤에도 손주가 출력 관을 쥐면 close가 안 온다 — exit 15초 뒤에는 그대로 끝낸다
    child.on('exit', (code) => { 종료 = code; setTimeout(() => { if (끝남) return; 관닫음 = true; child.stdout.destroy(); child.stderr.destroy(); 끝(code); }, 15_000).unref(); });
  });
  const 전체 = setTimeout(() => 나무끄기(child), 상한);
  let 넘김 = '', 짧게 = null, 죽임 = false;
  child.stdin.end(script);
  // 페이지가 답 기다림에 들면 ego 자리를 돌려준다(12-17) — 실행기 출력은 끝에 한꺼번에 올 때가 있어(현장노트 gemini_사진) 파일로 본다
  let 자리놓은때 = null;
  const 자리살핌 = 놓기 ? setInterval(() => {
    if (자리놓은때 || !fs.existsSync(기다림파일)) return;
    자리놓은때 = Date.now();
    clearInterval(자리살핌);
    놓기();
    console.log(`  ${시각()} 답 기다림 — ego 자리를 돌려준다(탭은 답을 받을 때까지 둔다)`);
  }, job.태스크 && mode === '보내기' ? Math.min(설정.살핌, 200) : 설정.살핌) : null;
  if (자리살핌 && typeof 자리살핌.unref === 'function') 자리살핌.unref(); // 실행기가 끝나면 아래에서 멈춘다 — 혹시 남아도 프로세스를 붙잡지 않는다
  if (잠금) {
    const 여유 = 설정.끄기여유;
    for (;;) {
      if (!열쇠있음(잠금.폴더, 잠금.열쇠)) { // 내 열쇠 파일이 없어졌다 — 스크립트가 풀었다(읽다 막힌 바퀴는 그대로 쥔 것으로 본다)
        // 스크립트가 풀었다 — 누르기 직전(보냄 표시를 쓴 뒤)이면 그대로 답을 기다린다. 마감 뒤에 표시 없이 풀었으면 마감 감시가 그만둔 것이라
        // (그 뒤로는 누르지 않는다) 2분 안에 안 끝나면 실행기를 끈다. 마감 전에 표시 없이 풀었으면 실패로 끝나는 중 — 끄지 않고 끝나기를 기다린다
        if (!fs.existsSync(표시경로(job.out)) && Date.now() >= 잠금.상한 - 1000) {
          넘김 = '올리기';
          짧게 = setTimeout(() => 나무끄기(child), 2 * 여유);
        }
        break;
      }
      // 실행기가 끝났는데 잠금이 그대로 — 실패 · 오류로 끝났으면 바로 푼다. 0으로 끝나고 실패 줄도 없으면 ego 안 스크립트가 아직 돌 수 있다
      // (현장노트 gemini_사진 「3분 반 만에 돌아왔는데 … 스크립트는 계속」) — 스스로 풀거나 마감이 오기를 기다린다
      if (끝남 && (종료 !== 0 || /"step":"(fail|done)"/.test(기록.출력()))) { 잠금.풀기(); break; }
      if (Date.now() > 잠금.상한 + 여유) {
        if (fs.existsSync(표시경로(job.out))) { 잠금.풀기(); break; } // 누르기 직전까지 갔다(풀기만 못 함) — 끄지 않는다
        넘김 = '올리기';
        죽임 = true;
        console.log(`  ${시각()} 올리기 시간 넘김 — 상한 ${때(잠금.상한)}까지 보내기 앞에 못 가 실행기를 끄고 올리기 잠금을 푼다(보내지 않음)`);
        나무끄기(child);
        잠금.풀기();
        break;
      }
      await (끝남 ? 쉬기(설정.살핌) : Promise.race([닫힘, 쉬기(설정.살핌)]));
    }
  }
  const code = await 닫힘;
  clearTimeout(전체);
  if (짧게) clearTimeout(짧게);
  if (자리살핌) clearInterval(자리살핌);
  if (잠금) 잠금.풀기(); // 남았으면(열쇠가 같을 때만)
  const 자리놓음 = 자리놓은때 ? new Date(자리놓은때).toISOString() : null; // 답 기다림에 자리를 돌려준 때(없으면 끝날 때 돌려줌)
  기록.끝({ code, signal: child.signalCode || null, 넘김, 죽임, 관닫음, 실행오류, 자리놓음, scriptSha256: crypto.createHash('sha256').update(script).digest('hex') });
  console.log(`    실행기 원문 · ${기록.기록.폴더}`);
  return { code, 출력: 기록.출력() + (실행오류 ? `\n${실행오류}` : ''), 기록: 기록.기록, 넘김, 죽임, 자리놓음, ...(잠금 ? { 상한분: 분수(잠금.상한 - 잠금.잡은때) } : {}) };
}

// 전체 = 이 묶음의 작업들 — 읽기가 사이드바에서 찾을 때 다른 작업이 쓴 대화 · 같은 지시문 작업을 가린다(찾기정보, 부를 때마다 새로 본다)
// 선택 = { 이름, 그만() } — 올리기 잠금 주인 이름 · 차례를 잃었는지(잠금을 기다리다 잃으면 그만둔다)
async function 한건(job, u, mode, 계정, 전체 = [job], 선택 = {}) {
  console.log(`  ${시각()} ${mode} ${job.이름} — 첨부 ${job.files.length}개 · 지시문 ${job.prompt.length}자 · 계정 /u/${u}${계정 ? ` ${계정}` : ''}${job.줄 ? ` · ${job.줄}` : ''}${job.서버 ? `(ego 서버 ${job.서버})` : ''}`);
  const 시작 = Date.now();
  const run = await 페이지돌리기({ ...job, ...찾기정보(전체, job) }, u, mode, 계정, 선택);
  if (run.그만) return { 결과: '실패', 까닭: '차례를 잃어 올리기 잠금 기다리기를 그만뒀다(보내지 않음)' };
  const 붙기실패 = /Failed to connect|ego_cli bootstrap/i.test(run.출력); // 이름 붙은 ego가 꺼졌거나 판이 다르다(브라우저 노트 11-09)
  let r = 결과가르기(run.출력, fs.existsSync(표시경로(job.out)), 새답(job.out, 시작));
  if (job.시간기록 && mode === '보내기') {
    if (r.결과 === '멈춤' && r.까닭 === '태스크 탭을 확인하지 못해 보내지 않음') {
      r.입력전중지 = !/"step"\s*:\s*"(?:clicking|sent|done)"/.test(run.출력);
    }
    const t = Number(/^\s*\{"step":"clicking","전송시도":(\d{13}),/m.exec(run.출력)?.[1]);
    if (t >= 시작 && t <= Date.now()) job.시간기록.전송시도 = t;
  }
  // 마감 뒤 풀림 · 끔인데 결과가 「실패」 — 실행기를 껐거나 실패 줄이 없으면 올리기 시간 넘김. 마감 즈음 제 까닭으로 실패한 건(실패 줄이 있음)은 실패 그대로(한 번 다시 한다)
  if (run.넘김 === '올리기' && r.결과 === '실패' && (run.죽임 || !/"step":"fail"/.test(run.출력))) r = { 결과: '올리기 시간 넘김', 까닭: `올리기가 상한 ${run.상한분}분 안에 보내기 앞까지 못 갔다 — 실행기를 끄고 잠금을 풀었다(보내지 않음 · 다시 부르면 다시 보낸다)` };
  if (r.결과 === '받음') fs.rmSync(표시경로(job.out), { force: true }); // 답을 썼는데 표시가 남은 판 — 다음 부름이 읽기로 가지 않게
  return { ...r, 실행기기록: run.기록, 종료코드: run.code, ...(붙기실패 ? { 붙기실패 } : {}) };
}

// 영상 동의 표시(12-16) — 그 줄 계정에 영상을 붙여 보내면 Gemini가 「동영상 제작에 관한 알림 · 필요한 권리가 있는지 확인 · 동의」 창을 띄운다.
// 동의는 허락 원문이 있을 때만 누른다(작업의 동의허락). 12-16 유호님 「권리 동의 창 뜨면 동의하도록 해서 웹으로 해」, 같은 날 레퍼런스 영상에도
// 「래퍼런스 분석만하는거니까 이것도 카본으로 보내」 — 그래서 영상을 붙인 작업은 작업만들기가 기본영상동의허락을 붙여 직시청 · 맞대결 · 오마주 분해 모두 누른다.
// 누르지 못한 판(단추가 하나로 안 잡힘 · 두 번 넘게 뜸)은 공용 차례 폴더의 <줄>.영상동의 표시로 그 줄을 비켜 가고,
// 글 · 그림 작업은 그 줄을 그대로 쓴다(11-18 c줄은 이 창 하나로 줄째 꺼져 한 달 동안 놀았다). 창을 처음 만난 실행기가 표시를 쓰고,
// 허락을 받아 동의를 누른 세션이 표시를 지운다. 모든 줄에 표시가 있으면 옛길대로 보내 창에서 멈춘다(사람이 볼 신호)
const 기본영상동의허락 = '유호님 2026-12-16 「권리 동의 창 뜨면 동의하도록 해서 웹으로 해」, 레퍼런스도 「래퍼런스 분석만하는거니까 이것도 카본으로 보내」';
const 영상꼴 = /\.(mp4|mov|webm|mkv|m4v|avi)$/i;
const 영상작업인가 = (j) => Array.isArray(j && j.files) && j.files.some((f) => 영상꼴.test(String(f)));
const 영상동의파일 = (줄) => path.join(path.dirname(차례경로()), `${줄}.영상동의`);
function 영상동의막힘(줄) {
  try { const j = JSON.parse(fs.readFileSync(영상동의파일(줄), 'utf8')); return j && typeof j === 'object' ? j : { 까닭: '표시 있음' }; }
  catch (e) { return e && e.code === 'ENOENT' ? null : { 까닭: '표시 있음(읽지 못함)' }; }
}
function 영상동의막기(줄, 까닭 = '', 누가 = '', 지금 = Date.now()) {
  const 옛 = 영상동의막힘(줄);
  if (옛) return 옛;
  const j = { 까닭: String(까닭 || '').slice(0, 200), 누가, 때: new Date(지금).toISOString() };
  try { fs.writeFileSync(영상동의파일(줄), JSON.stringify(j), 'utf8'); } catch { /* 못 적음 — 이 실행만 그 줄을 비킨다(아래 못씀) */ }
  return j;
}
const 영상동의창인가 = (r) => Boolean(r && r.결과 === '멈춤' && /영상 권리 동의 창/.test(String(r.까닭 || '')));

// 이 작업이 설 수 있는 줄 — 보내기는 보낼 줄들(고른 줄 · 켜진 줄), 읽기는 보낸 줄만(표시줄 — 표시가 없으면 a).
// 영상을 붙인 보내기는 영상 동의 표시가 있는 줄을 뺀다 — 모두 빠지면 그대로 둔다(위 영상 동의 표시).
// 허락 원문(동의허락)을 실은 작업은 그 창의 「동의」를 누르니 비켜 가지 않는다(12-16 「권리 동의 창 뜨면 동의하도록 해서 웹으로 해」)
function 쓸줄(j, 보낼줄, 줄계정 = {}) {
  if (j.할일 === '읽기') return [표시줄(j.out, 줄계정) || 'gemini-a'];
  if (!영상작업인가(j) || (j.동의허락 && String(j.동의허락).trim())) return 보낼줄;
  const 남 = 보낼줄.filter((줄) => !영상동의막힘(줄));
  return 남.length ? 남 : 보낼줄;
}

// ── 보내기 · 읽기 ──

/* 옛답 = 작업마다 시작할 때 자리에 있던 옛 답의 표(위 「답 자리」). 아래에서 이것만 옮긴다 — 앞 작업을 옮기는 사이 뒤 작업에 온 답은 새 답이다. 검수돌리기는 나눌 때 적은 것을 준다 */
async function 돌리기(jobs, o, 처음, 옛답 = new Map(jobs.map((j) => [j, 옛답표(j.out, o.덮어쓰기)]))) {
  const 문제 = jobs.flatMap((j) => 작업문제(j).map((p) => `${j.이름}: ${p}`));
  if (문제.length) { for (const p of 문제) console.error(`  ✗ ${p}`); console.error('작업 파일을 고친 뒤 다시 부른다(아무것도 보내지 않았다).'); return 2; }
  if (o.차례없이 && !/^\d$/.test(String(o.u || ''))) { console.error('--차례없이는 --u <계정 번호>(차례 `계정`이 준 번호 — 11-11부터 a 줄 2)와 함께, --계정 <이름>도 주면 화면 계정과 대조한다 — 차례는 부르는 쪽이 쥐고 있어야 한다(메인 ego로만 돈다)'); return 2; }
  if ([o.두줄, o.b줄만, o.여러줄, o.줄 !== undefined].filter(Boolean).length > 1) { console.error('--줄 · --여러줄 · --두줄 · --b줄만은 하나만 쓴다'); return 2; }
  if (o.줄 === true || (o.줄 !== undefined && !/^[a-z](,[a-z])*$/.test(String(o.줄)))) { console.error('--줄 뒤에는 줄 키(c · c,d처럼 — 차례.py gemini 줄들)를 쓴다'); return 2; }
  let 역할; // 먼저 쓸 계정 차례(12-07) — 없으면 기본(yuhobuilds부터), 모르는 이름이면 아무것도 보내지 않고 멈춘다
  try { 역할 = 제미나이역할.역할정하기(o.역할); } catch (e) { console.error(e.message); return 2; }
  const 이름 = 줄이름(jobs, o);
  if (/[_\s]/.test(이름)) { console.error('--이름에는 밑줄 · 띄어쓰기를 쓰지 않는다(예: idol-gg-argon)'); return 2; }
  const 처음시각 = Date.now();
  const 결과 = [];
  // 다른 실행이 같은 답을 agy에 묻는 중이면 웹에 또 보내지 않는다(12-25) — 줄에 서기 전에도, 차례를 잡은 뒤에도 본다. 손으로 웹을 골랐으면 보낸다
  const agy가묻는중 = (j, 할일) => {
    if (할일 !== '보내기' || !require('./lib/카본agy보내기.js').웹보내기막을까(j.out, o.통로 || null)) return false;
    결과.push({ 작업: j, 결과: '안 함', 까닭: '다른 실행이 지금 agy 터미널로 묻고 있다 — 끝나면 답 파일이 생긴다(꼭 웹이어야 하면 --통로 웹)' });
    return true;
  };
  const 남은 = [];
  for (const j of jobs) {
    // 앞 판이 Gemini 오류 · 거절 문구를 답으로 써 둔 작업(11-13) — 답이 없는 것으로 보고 다시 한다(파일은 아래에서 옮겨 둔다)
    const 옛오류 = j.out ? 오류답파일(j.out) : '';
    if (옛오류) console.log(`  ${시각()} ${j.이름}: 답 파일에 답이 없다(「${옛오류}」) — 답이 없는 것으로 보고 다시 한다`);
    const 할일 = 할일정하기(j, 처음, o);
    if (할일 === '건너뜀') { 결과.push({ 작업: j, 결과: '건너뜀', 까닭: '답 파일이 이미 있다(--덮어쓰기로 다시)' }); continue; }
    if (agy가묻는중(j, 할일)) continue;
    // 앞 실행에서 큰 일 오류가 난 줄(12-17 피할줄) — 보내기는 그 줄을 비켜 다른 계정 줄로 선다
    const 피할 = 할일 === '보내기' && !o.차례없이 ? 피할줄읽기(j) : [];
    if (피할.length) console.log(`  ${시각()} ${j.이름}: 앞서 큰 일 오류가 난 줄(${피할.join(' · ')})은 비켜 다른 계정 줄로 보낸다`);
    // 앞서 있던 답은 줄에 서기 전에 옮겨 둔다 — 그 뒤 자리에 온 답은 --덮어쓰기여도 덮지 않는다(위 「답 자리」)
    try { const 옛 = await 옛답치우기(j.out, 옛답.get(j)); if (옛) console.log(`  ${시각()} ${j.이름}: 앞서 있던 답 파일은 ${옛}로 옮겨 두었다`); } catch (e) { 결과.push({ 작업: j, 결과: '실패', 까닭: `${e.message} · 보내지 않았다` }); continue; }
    남은.push({ ...j, 할일, ...(피할.length ? { 피할줄: 피할 } : {}) });
  }
  for (const j of 남은) if (j.할일 === '보내기') for (const w of 작업경고(j)) console.log(`  ⚠ ${j.이름}: ${w}`);
  const 할일글 = `아르곤웹 ${남은.length}건 — ${남은.slice(0, 3).map((j) => j.이름).join(' · ')}${남은.length > 3 ? ' …' : ''}`;
  let 멈춤 = '';
  let 이어실패 = 0, 빈차례 = 0, 이어사라짐 = 0, 이어권한창 = 0, 이어쉼헛잡음 = 0;
  const 오류작업 = new Set(); // 받음 없이 이어 「Gemini 오류」를 받은 서로 다른 작업(Fable 설계 검토 ④)
  // 여러 줄(11-12) — 줄은 공용 차례의 `줄들`. 보내기는 고른 줄(없으면 모두) 가운데 켜진 줄, 읽기는 보낸 줄만. 이름 붙은 ego 줄은 그 줄을 쓸 일이
  // 있을 때만 준비한다(꺼진 줄 때문에 창을 띄우지 않는다). 이 실행에서 못 쓰게 된 줄(계정이 달라 끔 · ego에 못 붙음)은 다시 서지 않는다
  const 고른 = 고른줄키(o);
  const 가족 = 태스크가족(고른, o.태스크대조);
  if (가족 && (o.차례없이 || jobs.length !== 1 || !jobs[0].태스크)) throw Error('가족 계정은 공개 태스크 한 건에만 사용한다');
  let 줄들 = o.차례없이 ? [] : 줄들읽기();
  const 줄계정 = 줄계정표(줄들);
  const 못씀 = new Map(); // 줄 → 이 실행에서 못 쓰는 까닭
  const 적용쉼 = 가족 && jobs[0].태스크 && jobs[0].files.length === 0 ? 태스크쉼 : 줄쉼;
  let 태스크탭교체 = false;
  const 줄안됨 = (줄) => {
    const l = 줄들.find((x) => x.줄 === 줄);
    if (!l) return '공용 차례에 없는 줄';
    if (가족 && !가족.맞음(줄, l.계정, l.ego)) return '가족 계정 확인 필요';
    if (못씀.has(줄)) return 못씀.get(줄);
    return l.꺼짐 || 꺼진줄(줄) ? '꺼져 있다' : '';
  };
  // 쉬는 줄(12-07 — 서버 오류 · 사라짐 · 빈 답 · 한도로 막힌 줄)은 새 보내기에 쓰지 않는다. 켜진 줄이 모두 쉬면 쉬는 줄도 쓴다(그것 때문에 멈추지 않는다)
  // 구독이 끝난 계정의 줄(12-19)은 쉬는 줄과 달리 다른 줄이 다 막혀도 보내기에 쓰지 않는다 — 읽기는 위 줄안됨만 본다
  const 켜진줄 = () => 줄들.filter((l) => (!고른 || 고른.includes(l.키)) && !줄안됨(l.줄) && !구독끝난줄(l)).map((l) => l.줄);
  // 쉬어도(줄 하나)는 쉬지 않는 줄로 친다 — 잡은 줄이 쉬는 것만 아니면 쓸 수 있었나를 볼 때(아래 쉼 헛잡음)
  const 보낼줄 = (쉬어도 = '') => { const 다 = 켜진줄(); const 안쉼 = 다.filter((줄) => 줄 === 쉬어도 || !적용쉼(줄)); return 안쉼.length ? 안쉼 : 다; };
  // 큰 일 오류가 난 줄(j.피할줄 — 12-17)은 그 일의 보내기에서 비켜 간다. 비켜 갈 줄이 하나도 없으면 그대로 쓴다(그것 때문에 멈추지 않는다)
  const 가능줄 = (j, 쉬어도 = '') => {
    const 다 = 쓸줄(j, 보낼줄(쉬어도), 줄계정).filter((줄) => !줄안됨(줄));
    if (가족 && j.할일 === '보내기') return 가족.후보줄(다, 줄 => 줄 !== 쉬어도 && 적용쉼(줄));
    if (j.할일 === '읽기' || !(j.피할줄 || []).length) return 다;
    const 남 = 다.filter((x) => !j.피할줄.includes(x));
    return 남.length ? 남 : 다;
  };
  const 다른줄 = (줄) => 켜진줄().filter((x) => x !== 줄 && !적용쉼(x)); // 막힌 줄의 건을 다시 세울 쉬지 않는 다른 줄
  // 줄에 서기 전 · 차례를 잡은 뒤 · 건 사이마다 할 일을 다시 본다(위 차례뒤할일) — 기다리는 사이 남이 받은 답은 건너뛰고, 남이 보낸 작업은 읽기로
  const 다시보기 = () => {
    const 둠 = [];
    for (const j of 남은) {
      const 새 = 차례뒤할일(j);
      if (새 === '건너뜀') {
        결과.push({ 작업: j, 결과: '건너뜀', 까닭: '줄에서 기다리는 사이 답이 생겼다(다른 실행기 · 다른 줄이 받음) — 다시 보내지 않았다' });
        console.log(`  ${시각()} ${j.이름}: 기다리는 사이 답이 생겼다 — 다시 보내지 않고 건너뜀`);
        continue;
      }
      if (agy가묻는중(j, 새)) { console.log(`  ${시각()} ${j.이름}: 기다리는 사이 다른 실행이 agy로 묻기 시작했다 — 보내지 않는다`); continue; }
      if (새 !== j.할일) console.log(`  ${시각()} ${j.이름}: 기다리는 사이 보냄 표시가 생겼다(${표시줄(j.out, 줄계정) || 'gemini-a'}) — 다시 보내지 않고 그 줄에서 읽기`);
      둠.push(새 === j.할일 ? j : { ...j, 할일: 새 });
    }
    남은.splice(0, 남은.length, ...둠);
  };
  if (!o.차례없이) {
    for (const 서버 of new Set(줄들.filter((l) => l.ego && 남은.some((j) => 가능줄(j).includes(l.줄))).map((l) => l.ego))) {
      const r = await 서버준비(서버);
      console.log(`  ${시각()} ${r.됨 ? r.까닭 : `ego 서버 ${서버}를 못 쓴다 — ${r.까닭} · 그 줄은 쓰지 않는다`}`);
      if (!r.됨) for (const l of 줄들) if (l.ego === 서버) 못씀.set(l.줄, `ego 서버 ${서버}를 못 쓴다 — ${r.까닭}`);
    }
  }
  // 올리기 잠금은 여기서 쥐지 않는다 — 차례를 잡은 뒤 파일을 올리는 보내기 한 건마다 페이지돌리기가 쥐고 푼다(11-08, 위 「올리기 잠금」)
  while (남은.length && !멈춤) {
    다시보기();
    if (!남은.length) break;
    let 서기 = '', 설안쉼 = [];
    if (!o.차례없이) {
      const 새 = 줄들읽기(); // 줄마다 꺼짐 · 켜짐은 차례마다 다시 본다
      if (새.length) 줄들 = 새;
      // 지금 설 줄이 없는 작업(보낸 줄이 꺼진 읽기 · 고른 줄이 다 꺼진 보내기)은 「안 함」 — 줄에서 몇 시간 기다리지 않고, 읽기는 다시 보내지 않는다
      for (let k = 남은.length - 1; k >= 0; k -= 1) {
        if (가능줄(남은[k]).length) continue;
        const j = 남은.splice(k, 1)[0];
        const 보낸줄 = j.할일 === '읽기' ? 표시줄(j.out, 줄계정) || 'gemini-a' : '';
        const 왜 = 보낸줄 ? 줄안됨(보낸줄) : '';
        if (가족 && !보낸줄) {
          const 한도 = 켜진줄().length && 켜진줄().every(줄 => 적용쉼(줄)?.꼴 === '한도');
          멈춤 = 한도 ? '가족 계정 모두 사용량 한도에 도달' : '가족 계정 대기 중이거나 계정 확인 필요';
          결과.unshift({ 작업: j, 결과: '안 함', 까닭: 멈춤 });
          continue;
        }
        // 구독이 끝난 줄(12-19)이 끼어 있을 때만 그 까닭을 덧붙인다 — 없으면 예전 글 그대로
        const 끝난키 = 줄들.filter((l) => (!고른 || 고른.includes(l.키)) && 구독끝난줄(l)).map((l) => l.키);
        결과.unshift({ 작업: j, 결과: '안 함', 까닭: 보낸줄
          ? `보낸 줄(${보낸줄})${왜 === '꺼져 있다' ? '이 꺼져 있다' : `을 못 쓴다(${왜})`} — 다시 보내지 말고 그 줄이 켜진 뒤 읽기`
          : `${고른 ? `고른 줄(${고른.join(',')})` : '모든 줄'}을 지금 못 쓴다(꺼짐 · 못 붙음${끝난키.length ? ` · ${끝난키.join(',')} 구독 끝남` : ''}) — 줄이 켜진 뒤 다시 부른다` });
        if (!보낸줄) 멈춤 = `보낼 줄이 없다 — ${고른 ? `고른 줄(${고른.join(',')})` : '모든 줄'}이 ${끝난키.length
          ? `꺼졌거나 계정 구독이 끝났다(${끝난키.join(',')} 줄 구독 끝남 — tools/lib/제미나이역할.js 구독끝)`
          : '꺼져 있다(차례.py gemini 줄들)'}`;
      }
      if (!남은.length) break;
      const 설줄 = new Set(남은.flatMap((j) => 가능줄(j)));
      // 다섯 건은 대기 중 복귀할 수 있는 등록 계정도 어댑터에 알려 준다. 처음 표에는 쉬지 않는 줄만 쓴다.
      // 한도, 권한, 로그인 및 화면 문제는 복귀 후보가 아니다. 읽기는 원래 보낸 계정에서만 한다.
      if (가족 && /^[1-5]\/5$/.test(o.태스크병렬) && 남은[0].할일 === '보내기' && 설줄.size) {
        for (const 줄 of 켜진줄()) {
          if (!설줄.has(줄) && ['서버오류', '빈답', '사라짐'].includes(적용쉼(줄)?.꼴)
              && 가능줄(남은[0], 줄).includes(줄)) 설줄.add(줄);
        }
      }
      // 역할이 먼저 쓸 계정 차례로 쓴다(12-07) — 차례.py가 빈 줄이 여럿이면 이 차례로 잡는다. 읽기만 남았으면 보낸 줄뿐이다
      const 설 = 가족 ? [...설줄].map(줄 => 줄들.find(l => l.줄 === 줄)) : 역할줄차례(줄들, 역할).filter((l) => 설줄.has(l.줄));
      const 후보 = 가족 && 남은[0].할일 === '보내기' && o.태스크우선
        ? require('./lib/웹후보정렬.js').후보정렬(설, o.태스크우선) : 설;
      서기 = `줄:${후보.map((l) => l.키).join(',')}`;
      // 설 때 쉬지 않던 줄 — 잡고 보니 쉬고 있으면 줄에서 기다리는 사이 쉬게 된 것이다(아래 쉼 헛잡음). 읽기 때문에 선 쉬는 줄과 모든 줄이 쉬어 선 줄은 빠진다
      설안쉼 = 설.filter((l) => !적용쉼(l.줄)).map((l) => l.줄);
    }
    let u = Number(o.u), 계정 = o.계정 || '', 줄 = 'gemini-a', 서버 = '', 브라우저확인 = null;
    if (!o.차례없이) {
      const 새태스크 = 가족 && 남은[0].할일 === '보내기';
      const 글전용 = 새태스크 && 남은[0].files.length === 0 && 남은[0].space === 기본공간 && 설정.에고 === 기본에고;
      브라우저확인 = await 차례기다리기(이름, 할일글, 서기, 새태스크 ? { 병렬: o.태스크병렬, 동시표: o.동시표, 글전용 } : null);
      const 줄글 = 차례(['계정', 이름]).out;
      u = 계정번호(줄글);
      계정 = 계정이름(줄글);
      줄 = 줄표(줄글) || 'gemini-a';
      서버 = 줄서버(줄글);
      if (가족 && (!가족.맞음(줄, 계정, 서버) || !서기.slice(2).split(',').includes(줄키(줄)))) {
        차례(['내려놓기', 이름]);
        throw Error('대기 중 태스크 가족 계정이 바뀌어 전송 중지. 계정 확인 필요');
      }
      if (u === null || !계정) { 차례(['내려놓기', 이름]); throw new Error(`잡은 줄의 계정 주소 · 이름을 못 읽음: ${줄글}`); }
    }
    const 시작 = Date.now();
    let 건 = 0, 잃음 = false, 한일 = 0, 쉼헛잡음 = null;
    const 쓴공간 = new Map(); // 이 차례에 쓴 공간 → ego 서버('' = 메인) — 내려놓기 전에 치운다(12-07)
    // 메인 ego 줄을 쥔 보통 세션(나 말고) — 「gemini-a light1111」 꼴, 없으면 ''(페이지돌리기가 올리기 전에 본다)
    const 메인보통 = () => { const l = 줄들읽기().find((x) => !x.ego && x.쥔이 && x.쥔이 !== 이름 && x.쥔이종류 === '보통'); return l ? `${l.줄} ${l.쥔이}` : ''; };
    const 공간사용 = j => 쓴공간.set(j.space, j.서버 || '');
    const 선택 = { 이름, 그만: () => 잃음, ...(o.차례없이 ? {} : { 메인보통, 공간사용 }) };
    const 생존표 = 가족 && !서버 && 남은[0].할일 === '보내기' && !jobs[0].files.length ? 태스크생존표(줄, 이름) : null;
    const 확인 = () => { if (!(생존표 ? 생존표() : 차례(['살아있음', 이름]).code === 0)) 잃음 = true; };
    const 살 = o.차례없이 ? null : setInterval(확인, 150_000);
    try {
      while (남은.length && !멈춤 && !잃음 && 건 < 한차례.건 && Date.now() - 시작 < 한차례.새건마감) {
        다시보기(); // 줄에서 기다린 뒤 · 건 사이 — 그새 남이 받았거나 보냈으면 다시 보내지 않는다
        if (!남은.length) break;
        // 잡은 줄로 할 수 있는 작업부터 — 다른 줄의 읽기는 남겨 두었다가 그 줄로 다시 선다(보낸 계정에서만 읽는다)
        const k = o.차례없이 ? 0 : 남은.findIndex((x) => 가능줄(x).includes(줄));
        // 쉼 헛잡음(12-17 03:50~04:31 e · f · c) — 설 때 쉬지 않던 줄을 잡았는데 줄에서 기다리는 사이 그 줄이 쉬게 되었다(다른 세션이 그 줄에서 서버
        // 오류를 받아 <줄>.쉼을 적음). 쉬는 것만 아니면 할 작업이 있었으니 빈 차례로 세지 않는다 — 내려놓고 다음 바퀴가 쉬지 않는 줄로만 선다(설줄이 쉬는
        // 줄을 뺀다). 차례가 서려던 줄 밖을 주었거나(같은 이름이 이미 다른 줄을 쥐고 있던 판) 설 때 이미 쉬던 줄이면 옛길대로 빈 차례다
        if (k < 0 && !한일) {
          const 쉼 = 설안쉼.includes(줄) ? 적용쉼(줄) : null;
          if (쉼 && 남은.some((x) => 가능줄(x, 줄).includes(줄))) {
            쉼헛잡음 = 쉼;
            console.log(`  ${시각()} 잡은 줄(${줄} ${계정})이 줄에서 기다리는 사이 쉬게 되었다(${때(Number(쉼.까지))}까지 · ${쉼.꼴 || '쉼'}) — 빈 차례로 세지 않고 쉬지 않는 다른 줄(${다른줄(줄).join(' · ')})로 다시 선다`);
          }
        }
        if (k < 0) break;
        const j0 = 남은.splice(k, 1)[0];
        const j = o.차례없이 ? j0 : { ...j0, ...줄자리(줄, j0, 서버), ...(가족 ? { 등록: 가족.등록 } : {}) };
        if (가족 && j.할일 === '보내기') {
          const 배정방식 = o.태스크병렬 ? '병렬' : 줄 === 설안쉼[0] ? '순서' : '대기확장';
          j.시간기록 = { 배정방식, 대기시작: 처음시각, 배정시각: 시작 };
          if (브라우저확인) j.시간기록.브라우저확인 = 브라우저확인;
          const 접수시각 = Number(o.태스크접수);
          if (Number.isSafeInteger(접수시각) && 접수시각 > 0 && 접수시각 <= 처음시각) {
            j.시간기록.접수시각 = 접수시각;
            j.시간기록.접수부하 = ['여유','일부사용','만석','대기중'].includes(o.태스크부하) ? o.태스크부하 : '미상';
            j.시간기록.접수방식 = o.태스크묶음 === '동시' ? '동시' : o.태스크병렬 ? '독립' : '단건';
          }
        }
        if (!o.차례없이 && !실행자리필수(j)) 공간사용(j);
        건 += 1;
        한일 += 1;
        let r = await 한건(j, u, j.할일, 계정, jobs, 선택);
        if (!o.차례없이) {
          const 판정시각 = Date.now();
          확인();
          if (j.시간기록) Object.assign(j.시간기록, { 판정시각, 소유확인ms: Date.now() - 판정시각,
            생존표: 생존표 ? (잃음 ? '변경' : '일치') : '공용' });
        }
        // 첫 줄(a) 말고 다른 줄에서 화면 계정이 다르거나(로그아웃 · 다른 계정) 이름 붙은 ego에 못 붙었다 — 이 실행은 그 줄을 쓰지 않는다(계정이 다르면
        // 그 줄을 끈다 — 로그인은 유호님 몫). 보내기는 계정 확인이 올리기 · 보냄 표시 앞이라 보내지 않았으니 다른 줄로 다시 서고, 보냄 표시가 있는
        // 읽기는 「안 함」(다시 보내지 않는다). 첫 줄이 이러면 옛날처럼 멈춘다(그 줄을 끄지 않는다)
        if (!o.차례없이 && 줄 !== ((줄들[0] || {}).줄 || 'gemini-a') && ((r.결과 === '멈춤' && /^계정이 /.test(String(r.까닭))) || (r.붙기실패 && 서버))) {
          if (r.결과 === '멈춤') { 줄끄기(`${줄} 계정 확인 실패 · ${이름} — ${String(r.까닭).slice(0, 160)} — 로그인을 고친 뒤 켠다`, 줄키(줄)); 못씀.set(줄, '계정 확인 실패로 껐다'); }
          else 못씀.set(줄, `ego 서버 ${서버}에 못 붙었다`);
          const 보냄 = fs.existsSync(표시경로(j.out));
          console.log(`  ${시각()} ${r.결과 === '멈춤' ? `${줄}을 껐다(${줄}.off) — ${r.까닭}` : `ego 서버 ${서버}에 못 붙었다`}${보냄 ? '' : ' · 그 건은 다른 줄로 다시 선다'}`);
          쓰임기록(줄, 계정, 이름, j, r, 역할);
          if (보냄) 결과.push({ 작업: j, 결과: '안 함', 까닭: `보낸 줄(${줄})을 못 쓴다 — ${r.까닭 || 'ego 서버에 못 붙음'} · 다시 보내지 말고 그 줄을 고친 뒤 읽기` });
          else 남은.unshift(j0);
          break;
        }
        // 보낸 뒤 끊긴 판 — 다시 보내지 않고 같은 탭을 읽는다. 보낸 글이 화면에서 사라진 판(사라짐)은 1분 뒤 읽어도 없다 — 20분 뒤 읽기로
        if (r.결과 === '보냄' && !(j.태스크 && r.권한창) && !r.늦음 && !r.사라짐 && !잃음 && 건 < 한차례.건 && Date.now() - 시작 < 한차례.다시읽기마감) {
          await 쉬기(60_000);
          건 += 1;
          const r2 = await 한건(j, u, '읽기', 계정, jobs, 선택);
          if (['받음', '헷갈림', '멈춤', '안 보내짐', 'Gemini 오류'].includes(r2.결과)) r = r2;
        }
        // 줄 쉼(12-07) — 서버 오류 · 사라짐 · 빈 답 · 사용량 한도면 이 줄을 쉬게 한다. 새 보내기는 쉬지 않는 다른 줄로 간다(보낼줄)
        // 큰 일(100KB 넘음)의 서버 오류 · 빈 답 · 사라짐은 일 탓으로 보고 쉬게 하지 않는다(12-17 큰일쉼면제) — 다시 보내기는 이 줄을 비켜 다른 계정 줄로 간다(피할줄)
        // 빈 탭에서 입력 전 멈춘 경우에만 같은 업무 번호로 다시 선다.
        // 권한, 초기 안내, 로그인 또는 전송 뒤 상태가 불명확한 경우는 포함하지 않는다.
        if (가족 && !태스크탭교체 && !잃음 && j.태스크 && j.할일 === '보내기' &&
            r.입력전중지 === true &&
            r.보냄 === false && !r.권한창 && !j.시간기록?.전송시도 &&
            !fs.existsSync(표시경로(j.out)) && !fs.existsSync(j.out) && 다른줄(줄).length) {
          태스크탭교체 = true;
          못씀.set(줄, '이번 작업의 태스크 탭 미확인');
          쓰임기록(줄, 계정, 이름, j, r, 역할);
          console.log(`  ${시각()} ${줄} 태스크 탭 미확인 — 입력 전 중지, 다른 등록 계정에 한 번만 다시 선다`);
          남은.unshift(j0);
          break;
        }
        const 본쉼꼴 = o.차례없이 ? '' : 쉼까닭(r);
        const 큰일 = 큰일쉼면제(본쉼꼴, j);
        const 쉼꼴 = 큰일 ? '' : 본쉼꼴;
        if (큰일) console.log(`  ${시각()} 큰 일(${Math.round(큰일 / 1024)}KB)의 ${본쉼꼴 === '서버오류' ? 'Gemini 오류' : 본쉼꼴 === '빈답' ? '빈 답' : '사라짐'} — 일 크기 탓으로 보고 ${줄}(${계정}) 줄을 쉬게 하지 않는다`);
        // 큰 일이 오류 난 줄은 날 때마다 적는다 — 다시 보낸 둘째 줄까지 적어야 다음 실행이 방금 실패한 줄을 또 고르지 않는다(12-17 12:58 d에 이어 b도 오류가
        // 났는데 d만 적혀, 12:59 다음 실행이 b를 맨 앞에 두고 섰다). 큰 일이 아닌 결과(읽기의 「안 보내짐」 등)면 앞서 적힌 줄만 읽는다
        const 피할 = 큰일 ? 피할줄더하기(j0, 줄) : o.차례없이 ? [] : [...new Set([...(j0.피할줄 || []), ...피할줄읽기(j0)])];
        if (쉼꼴) {
          const 쉼 = 줄쉬게(줄, 쉼꼴, r.까닭, 이름);
          console.log(`  ${시각()} 줄 쉼 — ${줄}(${계정}) ${때(Number(쉼.까지))}까지(${쉼꼴}) · 새 보내기는 쉬지 않는 다른 줄로`);
        }
        // 사용량 한도 — 첫 화면에서 멈춰 보내지 않았다. 쉬지 않는 다른 줄이 있으면 묶음을 멈추지 않고 그 건을 다른 줄로 다시 세운다(12-07 「다른 계정으로 넘어가게」)
        // 쉼을 못 적었으면(줄쉼이 없다) 같은 줄을 다시 잡아 되풀이하니 옛길(멈춤)로 간다
        if (쉼꼴 === '한도' && j.할일 === '보내기' && !r.보냄 && 적용쉼(줄) && !fs.existsSync(표시경로(j.out)) && 다른줄(줄).length && !잃음) {
          쓰임기록(줄, 계정, 이름, j, r, 역할);
          console.log(`  ${시각()} ${j.이름}: ${줄}(${계정}) 사용량 한도 — 보내지 않았다. 다른 줄(${다른줄(줄).join(' · ')})로 다시 선다`);
          남은.unshift(j0);
          continue;
        }
        // 모드 단추가 없거나 화면이 바뀌어 누를 자리를 못 찾은 줄(12-16) — 보내지 않았다. 그 줄은 위에서 두 시간 쉬게 했으니 묶음을 멈추지 않고 다른 줄로 다시 선다(한도와 같은 길)
        if ((쉼꼴 === '모드없음' || 쉼꼴 === '화면다름') && 적용쉼(줄) && !fs.existsSync(표시경로(j.out)) && 다른줄(줄).length && !잃음) {
          쓰임기록(줄, 계정, 이름, j, r, 역할);
          console.log(`  ${시각()} ${j.이름}: ${줄}(${계정}) ${쉼꼴 === '모드없음' ? '모드 단추가 없다' : '화면이 바뀌어 누를 자리를 못 찾았다'} — 보내지 않았다. 다른 줄(${다른줄(줄).join(' · ')})로 다시 선다`);
          남은.unshift(j0);
          continue;
        }
        // 영상 동의 창에서 멈춘 판(12-16) — 허락이 없었거나 「동의」를 못 눌렀다(단추가 하나로 안 잡힘 · 세 번째 창). 그 줄에 영상 동의 표시를 남겨 다음 영상 작업부터 비켜 가게 하고(글 · 그림은 그대로 이 줄),
        // 보냄 표시가 없으면(올리기 중에 뜬 창) 표시 없는 다른 줄로 다시 선다. 보낸 뒤에 뜬 창은 옛길(멈춤) — 보냄 표시가 있어 다시 보내지 않는다.
        // 표시를 못 적었으면 같은 줄로 되풀이할 수 있으니 옛길이다
        if (!o.차례없이 && 영상동의창인가(r)) {
          영상동의막기(줄, `${계정}: ${String(r.까닭).slice(0, 120)}`, 이름);
          console.log(`  ${시각()} ${줄}(${계정}) 영상 동의 창에서 멈췄다(허락 없음이나 못 누름). 허락 없는 영상 작업은 이제 이 줄을 비켜 간다(${path.basename(영상동의파일(줄))} · 글 · 그림은 그대로)`);
          const 남줄 = 다른줄(줄).filter((x) => !영상동의막힘(x));
          if (영상동의막힘(줄) && !fs.existsSync(표시경로(j.out)) && 남줄.length && !잃음) {
            쓰임기록(줄, 계정, 이름, j, r, 역할);
            console.log(`  ${시각()} ${j.이름}: 보내지 않았다 — 다른 줄(${남줄.join(' · ')})로 다시 선다`);
            남은.unshift(j0);
            continue;
          }
        }
        // 영상을 받은 줄은 영상이 되는 줄이다 — 남은 영상 동의 표시를 지운다(허락을 받아 동의를 누른 판 · 창이 안 뜬 판)
        if (!o.차례없이 && r.결과 === '받음' && 영상작업인가(j) && 영상동의막힘(줄)) {
          fs.rmSync(영상동의파일(줄), { force: true });
          console.log(`  ${시각()} ${줄}(${계정}) 영상을 받았다 — 영상 동의 표시를 지웠다`);
        }
        // 브라우저 권한 창(12-09) — ego가 그 공간을 사람 몫으로 넘겼다. 창은 누르지 않고 그 공간은 둔다. 보내기 전이면 이 줄을 쉬게 하고(위 쉼) 쉬지 않는
        // 다른 줄로 다시 선다. 보낸 뒤(보냄 · 권한창)는 아래 옛길대로 같은 줄에서 읽는다 — 페이지 스크립트가 이름을 바꾼 새 공간에 서서 사이드바로 찾는다.
        // 이어 두 번이면(다른 줄 · 다른 공간에서도 떴다) 묶음을 멈춘다 — 줄마다 사람 몫 공간을 하나씩 남기지 않게
        if (r.권한창) {
          이어권한창 += 1;
          if (!j.태스크 && r.결과 === '권한창' && 이어권한창 < 2 && 적용쉼(줄) && 다른줄(줄).length && !잃음) {
            쓰임기록(줄, 계정, 이름, j, r, 역할);
            console.log(`  ${시각()} ${j.이름}: ${줄}(${계정}) 브라우저 권한 창(${r.권한창}) — 보내지 않았다. 그 공간은 두고 다른 줄(${다른줄(줄).join(' · ')})로 다시 선다`);
            남은.unshift(j0);
            continue;
          }
          if (r.결과 === '권한창' || 이어권한창 >= 2) 멈춤 = `${String(r.까닭 || '').slice(0, 200)} — ${이어권한창 >= 2 ? '권한 창이 이어 두 번 떴다' : '다시 설 다른 줄이 없다'}. 남은 건은 보내지 않는다 · ego 공간 목록의 「Need your action」 창은 유호님 몫(「허용」은 누르지 않는다)`;
        } else if (r.결과 === '받음') 이어권한창 = 0;
        if (r.결과 === '실패') {
          이어실패 += 1;
          // 다시 하기 전에 답 파일 · 보냄 표시를 다시 본다 — 답이 생겼거나 보냄 표시가 있으면 다시 보내지 않는다
          const 다음 = 다시할일(j);
          if (이어실패 >= 2) 멈춤 = `보내기 전 실패가 두 번 이어짐 — ${r.까닭}`;
          else if (!j.태스크 && !j.다시 && 다음 !== '그만') { 남은.unshift({ ...j0, 할일: 다음, 다시: true }); await 쉬기(보내기전실패쉼); continue; } // 줄 자리는 다음에 잡은 줄로 다시 붙인다
          if (다음 === '그만') r = { ...r, 까닭: `${r.까닭} · 답 파일이 생겼다 — 열어 보고 판단한다(다시 보내지 않음)` };
        } else if (r.결과 !== '없음') 이어실패 = 0;
        if (r.결과 === '멈춤') {
          멈춤 = r.까닭;
          if (/sorry|로봇/.test(r.까닭) && !o.차례없이) 줄끄기(`로봇 확인(sorry) · ${이름} — ${sorry켜는길}`);
        }
        // 올리기가 상한 안에 안 끝난 날(11-08 07시 계정 단위 첨부 「!」 같은)은 이어 올려도 같다 — 묶음을 멈추고 알린다(보내지 않았으니 다시 불러도 된다)
        if (r.결과 === '올리기 시간 넘김') 멈춤 = r.까닭;
        // 보낸 글이 화면에서 사라짐(11-13) — 두 번 이어지면 이 묶음을 멈춘다(공용차례 README 「보내기 튕김이 두 번 이어지면 그 자리에서 멈춘다」 ·
        // 다시 보내기가 회선을 거듭 두드리지 않게). 로봇 확인이 아니니 줄은 끄지 않는다. 받았거나 사라짐 없이 보냈으면 센 것을 비운다
        if (r.사라짐) {
          이어사라짐 += 1;
          if (이어사라짐 >= 2 && !멈춤) 멈춤 = '보낸 글이 두 번 이어 사라졌다(사라짐) — 이 묶음을 멈춘다. 남은 건은 나중에 다시 부른다(로봇 확인 앞선 신호일 수 있다 · 현장노트 gemini_사진)';
        } else if (r.결과 === '받음' || r.결과 === '보냄') 이어사라짐 = 0;
        // 답 대신 Gemini 오류 · 거절 문구(11-13) — 서로 다른 두 작업이 받음 없이 이어 받으면 이 묶음을 멈춘다(Gemini 쪽 장애면 다시 보내도 같다 · 남은 건은
        // 나중에 다시 부른다). 같은 작업의 처음 · 다시 보내기는 하나로 센다 — 내용 때문에 되풀이되는 거절 한 건이 남은 건을 굶기지 않게(Fable 설계 검토 ④)
        if (r.결과 === 'Gemini 오류') {
          오류작업.add(j.out);
          if (오류작업.size >= 2 && !멈춤) 멈춤 = '서로 다른 두 작업이 이어 답 대신 Gemini 오류 · 거절 문구를 받았다 — 이 묶음을 멈춘다. 남은 건은 나중에 다시 부른다';
        } else if (r.결과 === '받음') 오류작업.clear();
        // 「안 보내짐」(보낸 지 20분 지난 표시를 읽기가 사이드바까지 보고 옮김 — 옛 검사 그대로)이면 1분 쉬고 한 번 다시 보낸다(11-13 — 예전엔 다음
        // 부름이 보냈다: 사라짐 뒤 1~4시간 밀린 몫의 하나). 「Gemini 오류」(대화는 끝났는데 답 대신 오류 · 거절 문구 — 페이지 스크립트가 표시를 옮겼다)도
        // 같다. 읽기만 시킨 부름 · 이미 한 번 다시 보낸 건 · 멈춘 묶음은 그대로 끝낸다.
        // 사라짐 바로 뒤 사이드바만 보고 표시를 푸는 길은 두지 않는다 — 화면이 새 채팅으로 튕겨도 대화가 생겼고 목록이 늦게 바뀐 일이 있다(10-19 · GPT 검수 11-13)
        const 양보 = 큰일 && 본쉼꼴 === '서버오류' && 역할 === '카본검수' && jobs.length === 1
          && !j.태스크 && 처음 === '보내기' && j.할일 === '보내기' && !j.다시보냄 && r.결과 === 'Gemini 오류'
          && 장기검수오류셋(j.out, 줄, Number(process.env.SYNK_WEB_REVIEW_RETRY_SINCE)) && 다른자동대기(이름);
        if (양보) {
          r.까닭 += ' (세 계정에서 각각 5분 이상, 합계 25분 이상 걸린 서버 오류가 이어져 대기 중인 업무에 네 번째 전송 차례를 양보했다)';
          console.log(`  ${시각()} ${j.이름}: ${r.까닭}`);
        }
        if (!양보 && !j.태스크 && (r.결과 === '안 보내짐' || r.결과 === 'Gemini 오류') && 처음 !== '읽기' && !j.다시보냄 && !멈춤 && !잃음) {
          // 맹검(작업 「사라지면: 보통」)이 안 보내짐이면 사고 수준 「보통」으로 다시 보낸다 — 11-30부터 카본 높음이 300초 안에 대화를 못 만들면 사라진다
          // (12-05 유호님 「그렇게 해」 · 현장노트 gemini_사진 「사라짐」 절 12-05 덧붙임). Gemini 오류(대화는 생겼다)는 그대로 가장 높은 단계
          const 보통으로 = r.결과 === '안 보내짐' && j0.사라지면 === '보통';
          if (!o.차례없이) 쓰임기록(줄, 계정, 이름, j, r, 역할);
          // 이 줄이 쉬고(서버 오류 · 앞서 사라짐) 쉬지 않는 다른 줄이 있으면 기다리지 않고 그 줄로 다시 선다(12-07 — 막힌 계정을 바로 다시 두드리지 않는다).
          // 큰 일의 오류로 피할줄에 적힌 줄(위 — 쉬게 하지는 않았다)이면 쉬지 않는 다른 계정 줄의 새 창으로 곧장 다시 선다(12-17 피할줄).
          // 아니면 옛길대로 1분 쉬고 이 줄로
          const 딴줄 = !o.차례없이 && (적용쉼(줄) || 피할.includes(줄)) ? 다른줄(줄).filter((x) => !피할.includes(x)) : [];
          const 옮김글 = 적용쉼(줄) ? `쉬는 줄(${줄}) 대신 다른 줄(${딴줄.join(' · ')})로` : `오류 난 줄(${줄}) 대신 다른 계정 줄(${딴줄.join(' · ')})의 새 창으로`;
          console.log(`  ${시각()} ${j.이름}: ${r.결과} — ${딴줄.length ? 옮김글 : `${Math.round(설정.다시보냄쉼 / 1000)}초 쉬고`} 한 번 다시 보낸다${보통으로 ? '(사고 수준 「보통」)' : ''}(${String(r.까닭 || '').slice(0, 60)})`);
          남은.unshift({ ...j0, 할일: '보내기', 다시보냄: true, ...(피할.length ? { 피할줄: 피할 } : {}), ...(보통으로 ? { 수준: '보통' } : {}) });
          if (!딴줄.length) await 쉬기(설정.다시보냄쉼);
          continue;
        }
        if (!o.차례없이) 쓰임기록(줄, 계정, 이름, j, r, 역할);
        결과.push({ 작업: j, ...r });
      }
    } finally {
      if (살) clearInterval(살);
      // 이 차례가 쓴 공간을 치운다(12-07) — 빈 탭 · 끝난 대화 탭 · 오래된 탭을 닫고, 남은 탭이 없으면 공간째(ego 창째) 닫는다.
      // 줄을 쥔 채로 한다 — 그 공간은 이 줄을 쥔 실행만 쓴다(줄자리). --차례없이는 부른 쪽이 공간을 쓰고 있을 수 있어 하지 않는다
      if (!o.차례없이) for (const [space, 서버이름] of 쓴공간) await 공간정리(space, 서버이름);
      if (!o.차례없이) console.log(`  차례 · ${차례(['내려놓기', 이름]).out.split(/\r?\n/).pop()}`);
    }
    if (o.차례없이 && 남은.length && !멈춤) { 멈춤 = `한 차례(${한차례.건}건 · 20분)를 다 써서 남은 ${남은.length}건은 다시 부른다(--차례없이)`; }
    // 잡은 줄로 할 작업이 없었다(같은 이름이 이미 다른 줄을 쥐고 있던 판 등) — 세 번 이어지면 손으로 본다(줄을 헛잡고 도는 것을 막는다).
    // 쉼 헛잡음(위)은 빈 차례로 세지 않는다. 쉬는 줄은 쉬는 동안 다시 서지 않으니 이어 헛잡는 줄은 저마다 다르고, 쉼이 풀리지 않으면 켜진 줄 수보다
    // 하나 적게만 난다(마지막 줄은 모두 쉬어 그대로 보낸다). 그래도 켜진 웹 줄 수만큼 이어졌다면 앞서 쉬던 줄이 풀리자마자 또 쉬게 되는 판, 곧 웹 줄이
    // 줄줄이 쉬는 판이라 멈춘다(보내지 않았다 · 부른 쪽이 agy로 돌린다, 카본 통로)
    if (!o.차례없이 && !멈춤) {
      if (한일) { 빈차례 = 0; 이어쉼헛잡음 = 0; }
      else if (쉼헛잡음) {
        이어쉼헛잡음 += 1;
        const 헛잡음한도 = 설정.쉼헛잡음한도 > 0 ? 설정.쉼헛잡음한도 : Math.max(1, 켜진줄().length);
        if (이어쉼헛잡음 >= 헛잡음한도) 멈춤 = `잡은 줄이 줄에서 기다리는 사이 쉬게 된 일이 ${이어쉼헛잡음}번 이어졌다(마지막 ${줄} · ${쉼헛잡음.꼴 || '쉼'}) — 웹 줄이 줄줄이 쉬고 있다. 보내지 않았다 · 남은 건은 agy(제미나이 구독 통로)로 돌리거나 쉼이 풀린 뒤 다시 부른다`;
      } else { 빈차례 += 1; if (빈차례 >= 3) 멈춤 = `잡은 줄(${줄})로 할 작업이 세 번 이어 없었다 — 차례 · 보냄 표시를 손으로 본다`; }
    }
  }
  for (const j of 남은) 결과.push({ 작업: j, 결과: '안 함', 까닭: 멈춤 || '' });
  return 보고(결과, 멈춤);
}

// 계정 확인만 — 차례를 잡고 그 줄 계정의 새 대화 화면을 열어 계정 표시만 대조하고 닫는다(올리기 · 보내기 없음). 로그인 · 프로필이 바뀐 뒤 쓴다(11-07).
async function 확인(o) {
  const 이름 = o.이름 || 'argonweb-check';
  if (/[_\s]/.test(이름)) { console.error('--이름에는 밑줄 · 띄어쓰기를 쓰지 않는다'); return 2; }
  if (o.차례없이 && (!/^\d$/.test(String(o.u || '')) || !o.계정)) { console.error('--차례없이 확인은 --u <번호> --계정 <이름>과 함께 — 차례는 부르는 쪽이 쥐고 있어야 한다'); return 2; }
  if ([o.두줄, o.b줄만, o.여러줄, o.줄 !== undefined].filter(Boolean).length > 1) { console.error('--줄 · --여러줄 · --두줄 · --b줄만은 하나만 쓴다'); return 2; }
  if (o.줄 === true || (o.줄 !== undefined && !/^[a-z](,[a-z])*$/.test(String(o.줄)))) { console.error('--줄 뒤에는 줄 키(c처럼 — 차례.py gemini 줄들)를 쓴다'); return 2; }
  const out = path.join(os.tmpdir(), `synk-argonweb-${이름}-확인.md`);
  const job = { 이름: '계정 확인', files: [], prompt: '', out, shots: path.dirname(out), space: o.공간 || 기본공간, head: '계정 확인', answerMin: 1 };
  // 줄을 안 고르면 첫 줄(a), --줄 c면 c, --여러줄 · --두줄이면 먼저 비는 줄. 고른 줄이 다 꺼졌으면 서지 않는다(켜질 때까지 줄에서 기다리게 된다).
  // 이름 붙은 ego 줄이면 그 ego부터 준비한다(못 쓰면 그 줄은 빼고)
  let 서기 = '';
  let 줄들 = [];
  if (!o.차례없이) {
    줄들 = 줄들읽기();
    const 고른 = 고른줄키(o) || (o.여러줄 || o.두줄 ? 줄들.map((l) => l.키) : [(줄들[0] || {}).키 || 'a']);
    let 쓸 = 줄들.filter((l) => 고른.includes(l.키) && !l.꺼짐 && !꺼진줄(l.줄));
    for (const 서버 of new Set(쓸.filter((l) => l.ego).map((l) => l.ego))) {
      const r = await 서버준비(서버);
      console.log(`  ${시각()} ${r.됨 ? r.까닭 : `ego 서버 ${서버}를 못 쓴다 — ${r.까닭}`}`);
      if (!r.됨) 쓸 = 쓸.filter((l) => l.ego !== 서버);
    }
    if (!쓸.length) {
      const 꺼짐 = 줄들.filter((l) => 고른.includes(l.키) && (l.꺼짐 || 꺼진줄(l.줄)));
      console.log(`  ${시각()} 고른 줄(${고른.join(',')})을 지금 못 쓴다${꺼짐.length ? ` — 꺼짐: ${꺼짐.map((l) => `${l.줄}(${l.꺼진까닭 || '끔 파일'})`).join(' · ')} · 끈 까닭을 고친 뒤 \`차례.py gemini 켜기 <줄>\`` : ''}`);
      return 1;
    }
    서기 = 쓸.length === 줄들.length ? '여러줄' : `줄:${쓸.map((l) => l.키).join(',')}`;
  }
  let u = Number(o.u), 계정 = o.계정 || '', 줄 = 'gemini-a', 서버 = '';
  if (!o.차례없이) {
    await 차례기다리기(이름, '아르곤웹 계정 확인(올리기 · 보내기 없음)', 서기);
    const 줄글 = 차례(['계정', 이름]).out;
    u = 계정번호(줄글);
    계정 = 계정이름(줄글);
    줄 = 줄표(줄글) || 'gemini-a';
    서버 = 줄서버(줄글);
  }
  const 자리 = o.차례없이 ? {} : 줄자리(줄, job, 서버);
  try {
    if (u === null || !계정) { console.error('잡은 줄의 계정 주소 · 이름을 못 읽음'); return 1; }
    console.log(`  ${시각()} 확인 — ${줄} · 계정 /u/${u} ${계정} · 공간 ${자리.space || job.space}${자리.서버 ? ` · ego 서버 ${자리.서버}` : ''}`);
    const run = await 페이지돌리기({ ...job, ...자리 }, u, '확인', 계정);
    const 본 = String(run.출력).split(/\r?\n/).map((l) => { try { return JSON.parse(l.trim()); } catch { return null; } }).find((x) => x && x.step === 'account');
    const r = 결과가르기(run.출력, false);
    const 통과 = r.결과 === '받음';
    console.log(`${통과 ? '통과' : '안 됨'} · ${줄} /u/${u} ${계정} — 화면 ${본 ? 본.who || '계정 표시 없음' : '계정 단계 전에 끝남'}${통과 ? '' : ` · ${r.까닭}`}`);
    if (r.결과 === '멈춤' && /sorry|로봇/.test(r.까닭) && !o.차례없이) { 줄끄기(`로봇 확인(sorry) · ${이름} 계정 확인 — ${sorry켜는길}`); console.log(`  모든 줄을 껐다(차례.py gemini 끄기 모두) — ${sorry켜는길}`); }
    else if (!o.차례없이 && 줄 !== ((줄들[0] || {}).줄 || 'gemini-a') && r.결과 === '멈춤' && /^계정이 /.test(String(r.까닭))) { 줄끄기(`${줄} 계정 확인 실패 · ${이름} — ${String(r.까닭).slice(0, 160)} — 로그인을 고친 뒤 켠다`, 줄키(줄)); console.log(`  ${줄}을 껐다(${줄}.off) — 로그인을 고친 뒤 \`차례.py gemini 켜기 ${줄키(줄)}\`(로그인은 유호님 몫)`); }
    return 통과 ? 0 : 1;
  } finally {
    if (!o.차례없이) console.log(`  차례 · ${차례(['내려놓기', 이름]).out.split(/\r?\n/).pop()}`);
  }
}

function 보고(결과, 멈춤) {
  const 셈 = (k) => 결과.filter((x) => x.결과 === k).length;
  const 더셈 = [['안 보내짐', '안 보내짐'], ['Gemini 오류', 'Gemini 오류'], ['헷갈림', '헷갈림'], ['올리기 시간 넘김', '올리기 시간 넘김'], ['권한창', '권한 창']].filter(([k]) => 셈(k)).map(([k, 말]) => ` · ${말} ${셈(k)}`).join('');
  console.log(`\n아르곤웹 · ${결과.length}건 — 받음 ${셈('받음')} · 보냄(답 기다림) ${셈('보냄')}${더셈} · 실패 ${셈('실패') + 셈('없음') + 셈('멈춤')} · 건너뜀 ${셈('건너뜀')} · 안 함 ${셈('안 함')}`);
  for (const x of 결과) {
    const j = x.작업;
    const 나눔 = j.files && 그림셈(j.files) > 그림한도 ? ` — 그림 ${그림셈(j.files)}장, ${그림한도}장씩 나눠 보낸다(11-07 8장 묶음 실패)` : '';
    if (x.결과 === '받음') console.log(`  받음  ${j.이름} → ${j.out} (${x.글자}자${x.글자 < 200 ? ' — 짧다, 오류 문구인지 본다' : ''}) ${x.url || ''}${x.찾음 ? ` · ${x.찾음}에서 찾음` : ''}${x.곁 ? ` · 그 자리에는 다른 실행이 먼저 받은 답이 있어 이 답은 ${x.곁}에 두었다` : ''}`);
    else if (x.결과 === '보냄') console.log(`  보냄  ${j.이름} — ${x.까닭}\n        다시 보내지 말고 나중에: node tools/아르곤웹.js 읽기 <작업 파일>${x.url ? ` · 대화 ${x.url}` : ''}${x.사라짐 ? ` — 보낸 지 20분 뒤 읽기가 사이드바를 보고 없으면 표시를 푼다${나눔}` : ''}`);
    else if (x.결과 === '안 보내짐') console.log(`  안 보내짐  ${j.이름} — ${x.까닭}\n        표시는 ${x.기록 || 풀린표시경로(j.out)}에 남겼다 — 다음 보내기가 다시 보낸다${나눔}`);
    else if (x.결과 === 'Gemini 오류') console.log(`  Gemini 오류  ${j.이름} — ${x.까닭}${x.url ? ` · 대화 ${x.url}` : ''}\n        답 파일은 쓰지 않았다 · 표시는 ${x.기록 || 풀린표시경로(j.out)}에 옮겼다 — 같은 명령으로 다시 부르면 다시 보낸다${나눔}`);
    else if (x.결과 === '헷갈림') console.log(`  헷갈림  ${j.이름} — ${x.까닭}\n        다시 보내지 말고 그 대화를 열어 「말씀하신 내용」 · 첨부로 이 작업 대화를 고른다(보냄 표시는 그대로)`);
    else if (x.결과 === '올리기 시간 넘김') console.log(`  올리기 시간 넘김  ${j.이름} — ${x.까닭}\n        보냄 표시가 없다 — 첨부 · 회선 · 계정 올리기(빨간 「!」)를 본 뒤 같은 명령으로 다시 부른다`);
    else if (x.결과 === '권한창') console.log(`  권한 창  ${j.이름} — ${x.까닭}\n        보내지 않았다 — 같은 명령으로 다시 부르면 이름을 바꾼 새 공간 · 다른 줄로 보낸다(사람 몫 공간의 창은 누르지 않는다)`);
    else console.log(`  ${x.결과}  ${j.이름} — ${x.까닭}${x.보냄 ? ' · 보냄 표시가 있다(다시 보내지 않는다)' : ''}`);
    if (x.실행기기록) console.log(`        실행기 원문 · ${x.실행기기록.폴더} (종료 ${x.종료코드})`);
  }
  if (멈춤) console.log(`멈춤: ${멈춤}`);
  return 결과.every((x) => x.결과 === '받음' || x.결과 === '건너뜀') ? 0 : 1;
}

// ── 굽기 전 지시문 점검 ──
// 10-31 Fable 지시문 검수의 「기계 점검」 몫 — 사람 사진(LoRA 세트 · 새 컷 · 영상 시작 그림) 지시문에서 손으로 세던 것만 본다.
// 결과가 어떻게 나올지(참조 그림이 이기는 문장 · 엔진이 무시하는 문장)는 카본 · Fable 지시문 검수 몫이다.

function 지시문읽기(file) {
  // 줄끝을 LF로 맞춰 센다 — 공용 작업본은 core.autocrlf=true라, 저장소에 LF로 올린 지시문도 받아 오면 CRLF가 되어
  // 줄마다 한 자씩 더 세어 4,300자 한도를 넘었다(11-15 「Still」 1화 C05 4,320자 · 실제 글은 4,300자 안).
  const 글 = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const 이름 = path.basename(file).replace(/\.[^.]+$/, '');
  if (/\.json$/i.test(file)) {
    const j = JSON.parse(글);
    const 줄 = Array.isArray(j) ? j : Array.isArray(j.jobs) ? j.jobs : Object.entries(j).map(([k, v]) => (typeof v === 'string' ? { id: k, prompt: v } : { id: k, ...v }));
    return 줄.map((x, i) => ({ id: String(x.id || x.shot || `${이름}#${i + 1}`), prompt: String(x.prompt || x.지시문 || ''), ratio: x.ratio || '' })).filter((x) => x.prompt);
  }
  const 쪽 = 글.split(/^## +/m);
  if (쪽.length < 2) return [{ id: 이름, prompt: 글.trim(), ratio: '' }];
  return 쪽.slice(1).map((s) => {
    const [머리, ...몸] = s.split(/\r?\n/);
    return { id: 머리.trim().split(/\s+/)[0], prompt: 몸.join('\n').trim(), ratio: '' };
  }).filter((x) => /[A-Za-z]{3}/.test(x.prompt));
}

const 사람 = /\b(woman|man|girl|boy|person|she|he|her|his|model)\b/i;
const 여럿 = /\b(two|three|four|five|six)\s+(young\s+)?(women|men|girls|boys|people|members|persons|friends|idols)\b|\bgroup (photo|shot|picture)\b/i;
const 뒷모습 = /\bfrom (directly )?behind\b|\bback of (her|his) head\b|\bback view\b|\brear view\b/i;
const 충돌표 = [
  {
    이름: '머리',
    지킴: /\b(keep|identical|same|exact)\b[^.]*\b(bangs|bob|hair ?pins?|pins|ponytail|braid|bun|hairstyle|ribbon|bow)\b/i,
    바꿈: /\b(different|change[sd]?|new|instead)\b[^.]*\b(hair|hairstyle|bangs)\b|\bno (hair )?pins\b|\bwithout (the |any )?(hair )?pins\b/i,
    글: '지킬 목록에 머리 · 핀이 있는데 머리를 바꾸라고 한다 — 지킬 목록에서 머리 · 핀을 빼고 바꿀 머리만 적는다(10-31 hair-3)',
  },
  {
    이름: '핀',
    지킴: /\bkeep\b[^.]*\bpins?\b|\bpins? clipped\b/i,
    바꿈: /\bpins?\b[^.]*\b(hidden|not visible|cannot be seen|out of view)\b/i,
    글: '핀을 지키라는 문장과 안 보인다는 문장이 함께 — 이 컷에서는 핀 문장을 빼고 「no hair pin is visible」 하나로(10-31 angle-left)',
  },
  {
    이름: '입',
    지킴: /\bcorners of (her|his) (lips|mouth) turn up\b|\bcat-like mouth\b/i,
    바꿈: /\b(angry|anger|furious|scowl\w*|frown\w*|lips pressed)\b/i,
    글: '입꼬리가 저절로 올라간다는 문장과 화난 얼굴이 함께 — 이 컷에서는 입 문장을 빼고 입꼬리를 내린다(10-31 exp-angry)',
  },
  {
    이름: '눈',
    지킴: /\bnatural eye size\b/i,
    바꿈: /\beyes (opened |open |wide )*wide\b|\bwide[- ]open eyes\b|\bwidened eyes\b/i,
    글: '「natural eye size」와 「eyes wide」가 함께 — 「아몬드 꼴 그대로 · 쌍꺼풀이 더 보임」으로(10-31 exp-surprised)',
  },
];

// 좌우 — 「her left」(본인 쪽)도 「left edge of the frame」(화면 쪽)도 아닌 left · right는 엔진이 반대로 읽는다(현장노트 「옆모습의 왼쪽·오른쪽」)
function 모호한좌우(t) {
  const 모호 = [];
  for (const m of t.matchAll(/\b(left|right)\b/gi)) {
    const 앞 = t.slice(Math.max(0, m.index - 28), m.index).toLowerCase();
    const 뒤 = t.slice(m.index + m[0].length, m.index + m[0].length + 48).toLowerCase();
    if (/\b(her|his|their|own)\s+$/.test(앞)) continue;
    if (/\b(upper|lower|top|bottom|far)[\s-]+$/.test(앞)) continue;
    if (/^[\s-]*(hand\s+)?(side|edge|corner|third|half|border)?\s*(of|in) (the )?(photo|frame|picture|image|shot|screen)\b/.test(뒤)) continue;
    if (/^[\s-]*(edge|corner|third|half|border)\b/.test(뒤)) continue;
    if (/^[\s-]*side of (her|his|their)\b/.test(뒤)) continue; // 「the left side of her jaw」 — 본인 쪽
    모호.push(t.slice(Math.max(0, m.index - 24), m.index + m[0].length + 16).replace(/\s+/g, ' ').trim());
  }
  return 모호;
}

function 점검한편(p, 없이 = new Set()) {
  const t = p.prompt;
  const 걸림 = [];
  const 걸어 = (등급, 항목, 글) => { if (!없이.has(항목)) 걸림.push({ 등급, 항목, 글 }); };
  if (t.length > 지시문한도) 걸어('넘침', '길이', `${t.length}자 — ${지시문한도}자를 넘으면 보내기가 튕긴다(생김새 문장을 그림 번호로 줄인다)`);
  if (/\bvideos?\b/i.test(t)) 걸어('주의', '영상', '「video」 낱말 — 그림 대신 영상을 만들기 시작한다(현장노트 FINISH 항목)');
  if (사람.test(t)) {
    const 여러사람 = 여럿.test(t);
    const 나이 = [...t.matchAll(/\b(\d{1,2})[- ]years?[- ]old\b/gi)].map((m) => Number(m[1]));
    if (!나이.length) 걸어('빠짐', '나이', '나이 문장(「She is NN years old - a mature adult …」)이 없다 — 전원 성인');
    else if (나이.some((a) => a < 19)) 걸어('빠짐', '나이', `나이 ${나이.join(' · ')} — 19세 아래가 있다`);
    else if (!/\badults?\b/i.test(t)) 걸어('주의', '나이', '나이는 있는데 「adult」가 없다 — 「a mature adult woman, not a teenager」');
    if (!/\b(moles?|beauty marks?|freckles?|blemish(es)?)\b/i.test(t)) 걸어('빠짐', '점', '점 문장이 없다 — 대표에 있는 것만 허용 목록으로');
    else if (!/\bonly\b[^.]{0,160}\bas (in )?(Image ?\d|the reference)/i.test(t)) 걸어('주의', '점', '점 문장이 금지(「no moles」)뿐 — 허용 목록 「… only <대표에 있는 것> exactly as in Image 1」로(10-31 새 점 2~6개)');
    if (!뒷모습.test(t) && !/\bpores?\b|\bskin texture\b|\bunretouched\b|\bvellus\b/i.test(t)) 걸어('빠짐', '결', '피부 결 문장(모공 · 솜털 · 보정 없음)이 없다');
    if (!/\bno\b[^.]{0,40}\b(text|letters|lettering|logos?|watermarks?|brand(s|ing)?)\b/i.test(t)) 걸어('빠짐', '글자', '글자 · 상표 금지(「No text, letters, logos or watermark anywhere」)가 없다');
    if (!여러사람 && !/\bonly (one )?person\b|\bno other (people|persons?|faces?|one|figures?)\b|\bnobody else\b|\bno one else\b|\balone\b/i.test(t)) {
      걸어('빠짐', '혼자', '혼자 나온다는 문장(「She is the only person in the photo」)이 없다 — 단체 컷이면 --없이 혼자');
    }
    // 충돌은 문장끼리 — 바꿈은 지킬 목록 · 조건절(「even when she opens her eyes wide」)이 아닌 문장에서만 찾는다
    const 문장 = t.split(/(?<=[.!?])\s+/);
    const 지킴말 = /\b(keep|identical|exact|even when|whenever)\b/i;
    for (const c of 충돌표) {
      if (문장.some((s) => c.지킴.test(s)) && 문장.some((s) => c.바꿈.test(s) && !지킴말.test(s))) 걸어('충돌', '충돌', `${c.이름}: ${c.글}`);
    }
  }
  const 모호 = 모호한좌우(t);
  if (모호.length) 걸어('주의', '좌우', `본인 쪽(her left)인지 화면 쪽(left edge of the frame)인지 모를 좌우 ${모호.length}곳: 「${모호.slice(0, 3).join('」 · 「')}」`);
  const 비율들 = [...new Set([...t.matchAll(/\b(9:16|16:9|3:4|4:3|1:1|2:3|3:2|4:5|5:4|21:9)\b/g)].map((m) => m[1]))];
  if (p.ratio && 비율들.length && !비율들.includes(p.ratio)) 걸어('주의', '비율', `글에는 ${비율들.join(' · ')}, 작업 비율은 ${p.ratio} — 화면의 비율 단추를 따로 고른다`);
  return { id: p.id, 글자: t.length, 걸림 };
}

function 점검(files, o = {}) {
  const 없이 = new Set(String(o.없이 || '').split(',').map((s) => s.trim()).filter(Boolean));
  const 편들 = files.flatMap((f) => 지시문읽기(f).map((p) => ({ ...p, 파일: f })));
  const 결과 = 편들.map((p) => ({ 파일: p.파일, ...점검한편(p, 없이) }));
  const 막힘 = 결과.filter((r) => r.걸림.some((x) => x.등급 === '빠짐' || x.등급 === '넘침')).length;
  return { 편: 결과.length, 막힘, 결과 };
}

function 점검보고(r) {
  const 길이 = r.결과.map((x) => x.글자);
  console.log(`지시문 점검 · ${r.편}편${길이.length ? `(${Math.min(...길이).toLocaleString()}~${Math.max(...길이).toLocaleString()}자)` : ''} — 빠짐 · 넘침 ${r.막힘}편 · 충돌 · 주의 ${r.결과.filter((x) => x.걸림.length && !x.걸림.some((y) => y.등급 === '빠짐' || y.등급 === '넘침')).length}편`);
  for (const x of r.결과) {
    console.log(`  ${x.걸림.length ? (x.걸림.some((y) => y.등급 === '빠짐' || y.등급 === '넘침') ? '✗' : '~') : '✓'} ${x.id} · ${x.글자.toLocaleString()}자`);
    for (const y of x.걸림) console.log(`      ${y.등급}(${y.항목}) ${y.글}`);
  }
  console.log('기계 점검은 길이 · 필수 문장 · 문장 충돌만 본다 — 결과 예측은 카본 · Fable 지시문 검수(node tools/아르곤웹.js 보내기 …).');
}

// ── 입구 ──

/* 검수 작업을 agy 터미널로 묻는다(12-24, tools/lib/카본agy보내기.js). 이미 웹에 보낸 작업과 영상 · 글이 아닌 파일이 붙은 작업만 아래 웹 길로 남긴다. */
async function 검수돌리기(jobs, o, 처음, { 보내기, 웹으로 = 돌리기 } = {}) {
  const 문제 = jobs.flatMap((j) => 작업문제(j).map((p) => `${j.이름}: ${p}`));
  if (문제.length) { for (const p of 문제) console.error(`  ✗ ${p}`); console.error('작업 파일을 고친 뒤 다시 부른다(아무것도 보내지 않았다).'); return 2; }
  const agy = require('./lib/카본agy보내기.js');
  const 역할 = 제미나이역할.역할정하기(o.역할);
  const 몫 = agy.나누기(jobs, 처음, o);
  if (몫.agy.length) console.log(`  검수는 2027-01-03까지 웹보다 agy 터미널이 먼저다(유호님 12-24) — ${몫.agy.length}건을 agy로 묻는다. 꼭 웹이어야 하면 --통로 웹`);
  const [결과, 웹코드] = await Promise.all([
    (보내기 || agy.보내기)(몫.agy, { 역할, 알리기: (m) => console.log(`  ${시각()} ${m}`) }),
    (async () => {
      if (!몫.웹.length) return 0;
      for (const w of 몫.웹) console.log(`  ${w.작업.이름}: 웹으로 둔다 — ${w.까닭}`);
      return 웹으로(몫.웹.map((w) => w.작업), o, 처음, new Map(몫.웹.map((w) => [w.작업, w.옛표])));
    })(),
  ]);
  const 코드 = 결과.length || 몫.결과.length ? 보고([...몫.결과, ...결과], '') : 0;
  return 코드 || 웹코드;
}

async function main(argv) {
  let o;
  try { o = parseArgs(argv); } catch (e) { console.error(e.message); return 2; }
  const [cmd, ...rest] = o._;
  if (cmd === '점검' && rest.length) {
    let r;
    try { r = 점검(rest, o); } catch (e) { console.error(`지시문을 못 읽음: ${e.message}`); return 2; }
    if (o.json) console.log(JSON.stringify(r, null, 1)); else 점검보고(r);
    return r.막힘 ? 1 : 0;
  }
  if (cmd === '확인') return 확인(o);
  if ((cmd === '보내기' || cmd === '읽기') && (rest.length || o.파일.length)) {
    let jobs;
    let agy몫 = false;
    try {
      jobs = o.파일.length ? [깃발작업(o)] : rest.map((f) => 작업읽기(f, o));
      agy몫 = require('./lib/카본agy보내기.js').agy로갈까(o);
    } catch (e) { console.error(e.message); return 2; }
    return agy몫 ? 검수돌리기(jobs, o, cmd) : 돌리기(jobs, o, cmd);
  }
  console.error('사용: node tools/아르곤웹.js 점검 <지시문 파일…> [--json] [--없이 <항목,…>]\n'
    + '      node tools/아르곤웹.js 보내기 <작업.json…> [--이름 <줄 이름>] [--역할 <맹검|카본검수|현지어대조|기본>] [--줄 <c,d…>] [--덮어쓰기] [--차례없이 --u <번호>] — 줄을 안 고르면 역할 계정 차례로 먼저 비는 줄\n'
    + '      node tools/아르곤웹.js 보내기 --파일 <사진·글…> --지시문 <지시문 파일> --답 <답.md> [--머리 <답 머리 글>]\n'
    + '      node tools/아르곤웹.js 읽기 <작업.json…> [같은 선택] — 보낸 줄(보냄 표시)로만 읽는다\n'
    + '      node tools/아르곤웹.js 확인 [--이름 <줄 이름>] [--줄 <c> | --여러줄] [--차례없이 --u <번호> --계정 <이름>] — 줄을 안 고르면 a');
  return 2;
}

module.exports = {
  태스크계정값, 태스크가족, 태스크등록확인, 태스크기록,
  parseArgs, 작업만들기, 작업읽기, 작업문제, 작업경고, 할일정하기, 차례뒤할일, 줄이름, 페이지글, 판단머리, 결과가르기, 계정번호, 계정이름, 표시경로, 풀린표시경로, 종류, 칩이름, 그림셈,
  지시문읽기, 점검한편, 점검, 모호한좌우, 충돌표, 첨부한도, 지시문한도, 그림한도, 풀기기다림, 기본답분, 기본공간, 기본프로필, 페이지, 새답, 다시할일,
  글정규화, 대화아이디, 대화견주기, 보낸때, 표시계정, 표시풀까, 풀린기록, Gemini오류답, 빈답몸, 답파일글, 답파일몸, 옛답표, 치우기잠금, 옛답치우기, 답쓰기, 오류답글, 오류답파일, 답있음, 올리기뒤기다림, 올리기끝상한초, 답대화, 표시읽기, 찾기정보, 표식붙이기, 표식길이, 이번표식,
  카본인가, 수준순위, 가장높은수준, 고를수준, 카본모드맞나, 권한창꼴, 공간고르기,
  설정, 살아있나, 올리기상한, 올리기상한계산, 잠금주인읽기, 잠금풀기, 줄주인, 멈춘주인, 잠금치우기, 올리기잠금, 폴더표, 페이지돌리기, 기다림에도쥠, 한건, 돌리기, 검수돌리기,
  다른에고프로필, 줄표, 줄서버, 줄키, 줄자리, 고른줄키, 표시줄, 쓸줄, 줄들읽기, 줄계정표, 줄계정읽기, 꺼진줄, 줄끄기, 서버통로, 서버준비, 쓰임기록, 확인,
  역할줄차례, 구독끝난줄, 쉼분, 쉼파일, 줄쉼, 태스크쉼, 줄쉬게, 쉼까닭, 큰일바이트, 일글크기, 큰일쉼면제, 피할줄경로, 피할줄읽기, 피할줄더하기, 피할줄시간, 공간정리, 정리페이지,
  다른자동대기, 장기검수오류셋, 태스크본문, 태스크생존표,
  영상작업인가, 영상동의파일, 영상동의막힘, 영상동의막기, 영상동의창인가, 기본영상동의허락,
  차례, 차례기다리기, 차례경로, 보고, 스튜디오페이지, 스튜디오페이지글, 스튜디오글, 스튜디오오류꼴, 스튜디오약관창,
};

// 내보내기 뒤에 돌린다 — lib/카본agy보내기.js가 이 모듈의 함수를 되불러 쓰는데, 앞에서 돌리면 그때 내보내기가 비어 있다(12-24)
if (require.main === module) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}
