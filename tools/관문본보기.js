#!/usr/bin/env node
'use strict';
// 관문 본보기 창고(2026-12-05) — 영상 관문(굽기 전 · 마감)이 유호님이 좋다고 하신 판과 지적하신 판에 견주어 보고, 마감의 귀가 답을 아는 본보기를
// 섞어 듣게 하려고, 그 그림과 소리를 저장소 밖 한 곳에 모으고 꺼내 쓴다. 장: docs/오리진/판/261205-전체-video-gate-hear-and-compare.md(1부와 3부의 뽑기).
//
// 왜: 관문의 감정 자리 물음과 겉의 결 물음은 좋은 판과 나쁜 판을 보이지 않고 「좋은가」로만 물어, 견줄 것이 없어 놓친 흠이 굽기 전 쪽에서 가장 많았다.
//   답을 아는 본보기를 이름을 가려 섞으면 믿을 만했던 매일 판 오디오 청취 관문(tools/lib/오디오청취관문.js)의 방식을 그림과 마감의 귀에 옮긴다.
//
// 자리: 기본은 %LOCALAPPDATA%\synk\관문본보기\. 모든 명령이 --창고 <폴더>로, 그다음 환경 변수 SYNK_관문본보기로 자리를 바꾼다(인자가 먼저).
//   발표 전 공모작의 장면과 지적받은 소리가 들어가므로 저장소에 올리지 않는다.
//   색인.json      줄마다 번호 · 칸 · 컨셉 · 쪽 · 단계 · 파일 · 지문 · 출처 · 편표식 · 뽑은자리 · 짝 · 바뀐것 · 등급 · 만든것 · 흠갈래 · 시험용 · 올린날
//                  (번호는 1부터, 뺀 번호도 다시 쓰지 않는다. 임시 파일에 쓰고 이름을 바꿔 한 번에 갈아 끼운다. 꼴이 깨진 색인은 덮지 않고 멈춘다)
//   <번호>.<확장자>  매체 사본(이름에 출처가 드러나지 않게). 그림은 받은 그대로, 영상에서 뜬 장은 png, 소리는 원본 표본율 그대로 wav(pcm_s16le)
//   열쇠\<견줌실림.json 내용의 sha256>.json   뽑기가 쓴 열쇠(차림마다 좋은 쪽이 ㄱ인지 ㄴ인지, 장 이름마다 컷이나 숨은 장의 번호와 답, 쓴 본보기 번호)
//   되돌려\        되돌려 재는 길(「견줌만」)의 출력 자리.   뺀것\   빼기가 옮긴 매체와 그 줄(<번호>.json). 지우지 않는다.
//
// 명령(끝 코드: 0 됨 · 1 입력 오류나 흠 · 2 일부만 됨이나 멈춤 · 열린 줄 있음 — 명령마다 아래에 적었다):
//   node tools/관문본보기.js 더하기 --칸 <칸> --쪽 좋음|나쁨 --단계 <단계> --컨셉 <컨셉|공통> --출처 <만족 사례 번호나 지적 열쇠> --편 <편 폴더 경로나 이름>
//        (--그림 <파일> | --영상 <파일> --초 <초> | --소리 <파일> [--시작 <초>] [--끝 <초>] | --영상 <파일> --시작 <초> --끝 <초>)
//        [--짝 <번호>] [--바뀐것 "<두 판 사이에 달라진 것 한 줄>"] [--등급 "다시 굽기"|"그대로 마감"] [--만든것] [--흠 <갈래>] [--시험용]
//      칸: 말소리 · 감정 자리 · 겉의 결 · 글자의 결.  단계: 시작 그림 · 영상에서 뜬 장(그림 칸) · 섞기 전 목소리 · 최종본에서 자른 소리(말소리 칸).
//      흠(말소리 칸의 나쁜 줄만): 빠르기 · 잘림 · 묻힘 · 먹먹함 · 억양 · 깨짐.  같은 지문 · 칸 · 단계의 줄이 있으면 더하지 않고 그 번호를 알린다.
//      영상에서 뜨는 장과 소리 구간은 ffmpeg로, -ss를 입력 뒤에 둬 프레임과 AAC 소리 시각이 밀리지 않게 한다.
//   node tools/관문본보기.js 고치기 <번호> [--짝 <번호>|없음] [--바뀐것 <글>|없음] [--등급 <등급>|없음] [--흠 <갈래>|없음] [--시험용 참|거짓] [--컨셉 <컨셉>] [--출처 <글>]
//   node tools/관문본보기.js 빼기 <번호>          색인에서 빼고 매체는 뺀것\으로 옮긴다. 그 줄을 짝으로 가리키던 줄의 짝은 비운다.
//   node tools/관문본보기.js 점검                 파일 · 지문 · 값 · 짝 · 열쇠 속 시험용 번호를 보고, 칸과 단계마다 수와 「물을 수 있음」을 찍는다. 흠이 있으면 1.
//   node tools/관문본보기.js 수 [--json]          칸 · 단계 · 컨셉마다 좋음 · 나쁨 수와 물을 수 있는지만 낸다(경로 · 출처 · 바뀐것은 내지 않는다. 장 기록에 옮겨 적는 출력이다).
//   node tools/관문본보기.js 뽑기 --요청 <요청.json> [--json]
//        요청: { 창고?, 편, 컨셉, 소금, 판폴더, 실림, 칸: [{ 칸, 단계, 잴장: [{ 컷, 경로, 지문 }] }] }
//        칸마다 본보기 한 쌍과 숨은 장 한 쌍을 고르고(시험용 · 지금 편 빼기, 같은 단계끼리, 같은 컨셉 먼저 모자라면 공통, 짝 먼저), 차림 둘(ㄱ · ㄴ 자리와 장 순서를
//        바꾼 것)과 잴 장 넷까지의 묶음으로 <판폴더>/<칸>/<차림>/<묶음>/ㄱ.png · ㄴ.png · 장01.png …를 뜬다. 모든 장을 같은 길로 다시 뜬다(ffmpeg가 긴 변을
//        1568에 맞춰 풀고 이 도구가 IHDR · IDAT · IEND만 든 png로 쓴다 — 크기 · 형식 · 메타데이터로 숨은 장이 가려지지 않게). 쓰기 전에 판폴더 아래 파일과
//        메모 답 파일(<실림 폴더>/메모/견줌_<칸>_<차림>_<묶음>.txt)의 경로가 저장소 밖이거나 git 무시 규칙에 걸리는지 파일 경로로 묻고, 아니면 아무것도 쓰지 않는다.
//        열쇠는 창고의 열쇠\에만 쓰고 돌려주지 않는다. 견줌실림.json에는 칸 · 단계 · 잴 컷과 지문 · 컷마다 묶음 · 차림과 묶음 수 · 쓴 본보기 번호 · 답 파일만 있다.
//        끝 코드: 0 모든 칸을 떴다 · 2 뜨지 못한 칸이 있다(까닭을 찍는다) · 1 요청 오류.
//        같은 방향 먼저: 고르는 차례는 같은 컨셉 → 잴 장과 같은 방향(가로 · 세로 · 정사각, 잴 장의 다수 방향) → 짝 → 소금이다. 방향은 뽑을 때 창고 파일과
//        잴 장의 머리(png · jpg · webp, 못 읽으면 ffmpeg)에서 크기를 읽어 정한다(색인은 바꾸지 않는다). 본보기 한 쌍은 될 수 있으면 서로 같은 방향으로 고른다.
//        다른 방향을 썼으면 돌려주는 값의 「알림」과 끝 글에 「방향이 다른 본보기를 썼다(칸)」만 적는다(경로 · 번호 · 어느 쪽인지는 적지 않는다).
//        이어갈장: 칸에 이어갈장 [{ 컷, 지문 }]을 주면 묻지 않고 실림의 그 칸에 「이어감」으로만 싣는다(잴장이 비고 이어갈장만 있는 칸도 싣는다).
//        되돌려 재는 길: 요청에 되돌려: { 돌림: 1|2|3 }을 주면 편과 잴장 없이, 칸 · 단계마다 창고의 좋음 셋 · 나쁨 셋(소금이 같으면 같은 여섯)을
//        좋음 하나 · 나쁨 하나씩 세 쌍으로 묶어 돌림마다 본보기 한 쌍 · 숨은 장 한 쌍 · 잴 장 한 쌍(컷 이름 되1 · 되2)으로 자리를 바꾼다(세 돌림이면 여섯 장이
//        저마다 한 번씩 잴 장이 된다). 열쇠에만 되돌려: true와 잴 장의 번호 · 쪽을 적는다. 판폴더나 실림이 「검수」 폴더 아래이면 거절한다.
//   node tools/관문본보기.js 채점 <검수 폴더> [--json]
//        워크플로가 끝난 뒤 검수 세션이 돌린다. 견줌실림.json · 창고의 열쇠\<실림 지문>.json · 메모/견줌_*.txt(검수자의 답) · 같은 편 같은 관문의 앞 회차
//        견줌결과.json(줄의 앞 상태)을 읽어 견줌결과.json과 보고.md의 「견줌」 절 · 맨 위 한 줄(표식 사이)만 쓴다. 결과.json은 읽지도 고치지도 않는다.
//        답 파일: 첫 줄은 ㄱ과 ㄴ의 차이 한 줄, 그 아래 줄마다 「장01: ㄱ | 까닭 한 줄」(쪽은 ㄱ · ㄴ · 가를 수 없음. 빈칸 · 전각 쌍점 · 전각 세로줄은
//        너그럽게, 쪽 글자는 엄하게 읽는다). 없음 → 그 묶음의 그 차림만 「답 없음」, 꼴이 다르거나 물은 장과 답한 장이 다름 → 「꼴 깨짐」,
//        숨은 장을 틀렸거나 숨은 장에 「가를 수 없음」 → 「숨은 장 틀림」으로 버린다.
//        감정 자리: 두 차림이 모두 받아졌고 둘 다 나쁜 쪽 → 확인, 앞 상태가 확인인데 둘 다 좋은 쪽 → 닫힘, 앞 상태가 유지면 유지를 다시 적고 둘 다 좋은 쪽이면
//        붙임 「고쳐진 것으로 보임」만 단다. 한 차림만 남았거나 갈리면 참고, 두 차림이 다 버려지면 믿을 수 없음(둘 다 상태를 두지 않는다). 확인 · 유지 줄을
//        다시 물었는데 못 가렸으면 상태를 적지 않고 「못가린줄」에 남긴다. 겉의 결은 상태를 두지 않고 둘 다 나쁜 쪽이면 보고에 P2(고칠 목록)로만 적는다.
//        실림의 이어감 컷은 그 지문에 내려진 가장 나중 판정을 앞 회차에서 찾아, 지금 상태와 다르면 그 판정으로 다시 적는다. 다시 돌려도 정하기가 적은 줄은 지우지 않는다.
//        끝 코드: 0 썼다(실림이 없으면 「실린 것이 없다」로 아무것도 쓰지 않고 0) · 2 열쇠가 없거나 답 파일이 하나도 없어 아무것도 쓰지 않고 멈췄다 · 1 입력 오류.
//        되돌려 잰 회차(열쇠에 되돌려: true)는 줄의 상태를 만들지 않고 잴 장마다 쪽 · 두 차림이 가린 쪽 · 받음만 적고 칸 · 단계마다 수를 찍는다.
//   node tools/관문본보기.js 정하기 <검수 폴더> <줄 이름> 유지|기각|고쳐짐 [--고칠곳 <글>] [--고칠법 <글>] [--본것 <글>]
//        검수 세션이 그 장과 견준 두 장을 열어 본 뒤 감정 자리 줄(견줌-감정자리-<컷>)을 정한다. 유지 · 기각은 지금 상태가 확인 · 채점 전 · 견줌 파일 없음일 때,
//        고쳐짐은 유지일 때만 받는다. 유지에는 고칠 곳 · 고칠 법 · 이 편의 장에서 본 것을 함께 받는다. 글에 ㄱ · ㄴ 홑낱자나 「본보기」가 들면 받지 않고 되묻는다(1).
//        그 회차에 견줌결과.json이 없으면 새로 만들되 실림 지문을 적지 않는다(정하지 않은 컷의 채점 전은 풀리지 않는다). 뒤 회차가 그 줄의 지금 상태를 적었으면
//        그 회차 출력에 정하라고 알리고 쓰지 않는다. 보고.md의 「견줌」 절도 다시 쓴다.
//   node tools/관문본보기.js 열린줄 <편 폴더> --관문 굽기전|마감 [--컷표 <컷표.json>] [--json]
//        편의 검수/<관문>_* 폴더를 이름 차례로, 결과.json이 있는 폴더만 읽어 감정 자리 줄의 지금 상태를 낸다(장 3부 「줄의 상태와 잇기」 · 기록 「구현이 볼 것 1」).
//        열린 상태는 채점 전 · 견줌 파일 없음 · 확인 · 유지다. 컷표를 주지 않으면 <편>/컷표.json이 있을 때 그 표에 없는 컷의 줄을 세지 않는다.
//        tools/컷연속성검사.py의 관문결과검사(내기 관문)가 같은 규칙을 파이썬으로 한 벌 더 가진다(규칙을 고치면 두 곳을 함께 고친다).
//        끝 코드: 0 열린 줄 없음 · 2 열린 줄 있음 · 1 입력 오류.
//   node tools/관문본보기.js 되돌려셈 <폴더> [<폴더>…] [--json]
//        되돌려 잰 회차의 견줌결과.json을 모아 칸 · 단계마다 지적본 · 만족 사례 가운데 두 차림 모두 나쁜 쪽으로 가린 수, 버린 차림, 갈림을 합쳐 낸다
//        (경로 · 번호 · 출처를 내지 않는다 — 장 기록에 옮겨 적는 출력이다).
//   node tools/관문본보기.js 사본 <폴더>
//        창고의 색인 · 매체 · 뺀것\을 그 폴더에 잇는다(없거나 지문이 다른 파일만 복사하고 그 폴더의 파일은 지우지 않는다. 열쇠\ · 되돌려\는 복사하지 않는다).
//        그 폴더가 git 작업 폴더 안이고 무시 규칙에 걸리지 않으면 거절한다. 복사한 수 · 그대로인 수 · 그 폴더에만 있는 수를 찍는다(원본에서 못 읽은 파일이 있으면 2).
//
// 견줌 파일의 지문: 견줌실림.json의 지문은 글의 BOM을 떼고 줄끝 CRLF를 LF로 맞춘 글의 sha256이다(다른 사본의 git 체크아웃이 줄끝을 바꿔도 같은 값).
//
// 모듈: 고르기 · 편표식 · 창고자리는 마감귀(tools/마감귀.js)가 쓰는 약속이다. 고르기는 읽기만 하고 던지지 않는다.
//   고르기({ 창고?, 칸, 단계, 컨셉?, 편표식?, 소금?, 좋음 = 2, 나쁨 = 1, 나쁨조건? }) → { ok: true, 좋음, 나쁨, 묶음지문, 공통씀 } | { ok: false, 까닭 }
//   편표식(편 폴더 경로나 이름) → 편 폴더 이름(마지막 마디)을 NFC로 고른 글의 sha256 앞 12자(사본마다 경로가 달라도 같다)
//   열린줄({ 편, 관문, 컷표? }) → { ok, 관문, 회차, 줄, 열린컷, 가린장, 견줌있음 } | { ok: false, 까닭 } — tools/영상관문대조.js가 끝에 찍는다
//   채점({ 출력, 창고? }) · 정하기({ 출력, 줄이름, 상태, 고칠곳?, 고칠법?, 본것? }) · 되돌려셈(폴더들) · 사본({ 폴더, 창고? })
// 시험: node --test tests/관문본보기.test.js(임시 폴더 창고만 쓴다. 뽑기 · 영상 · 소리 시험은 ffmpeg가 있어야 돈다)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { spawnSync } = require('node:child_process');

const 색인판 = 1;
const 칸목록 = Object.freeze(['말소리', '감정 자리', '겉의 결', '글자의 결']);
const 견줌칸 = new Set(['감정 자리', '겉의 결']);
const 단계목록 = Object.freeze(['시작 그림', '영상에서 뜬 장', '섞기 전 목소리', '최종본에서 자른 소리']);
const 그림단계 = new Set(['시작 그림', '영상에서 뜬 장']);
const 소리단계 = new Set(['섞기 전 목소리', '최종본에서 자른 소리']);
const 쪽목록 = Object.freeze(['좋음', '나쁨']);
// 「깨짐」은 장의 목록(빠르기 · 잘림 · 묻힘 · 먹먹함 · 억양)에 없지만 실제 지적본에 늘여서 깨진 목소리가 있어 더한다(오리진 지시)
const 흠목록 = Object.freeze(['빠르기', '잘림', '묻힘', '먹먹함', '억양', '깨짐']);
const 등급목록 = Object.freeze(['다시 굽기', '그대로 마감']);
const 공통 = '공통';
const 긴변 = 1568;
const 묶음상한 = 4;
const 차림들 = Object.freeze(['1', '2']);
const 그림확장자 = new Set(['png', 'jpg', 'jpeg', 'webp']);
const 자물쇠오래됨Ms = 10 * 60_000;
const 출처상한 = 120;
const 바뀐것상한 = 200;
// 견줌의 채점 · 정하기 · 열린줄(장 3부). 줄의 상태 다섯 가운데 뒤의 셋이 닫힌 상태다. 채점 전 · 견줌 파일 없음은 상태 위에 얹히는 덮개다
const 감정칸 = '감정 자리';
const 상태목록 = Object.freeze(['확인', '유지', '기각', '고쳐짐', '닫힘']);
const 열린상태 = new Set(['채점 전', '견줌 파일 없음', '확인', '유지']);
const 쪽말 = Object.freeze({ 좋음: '좋은 쪽', 나쁨: '나쁜 쪽', 모름: '가를 수 없음' });
const 가린쪽값 = new Set(Object.values(쪽말));
const 관문목록 = Object.freeze(['굽기전', '마감']);
const 보임붙임 = '고쳐진 것으로 보임';
const 견줌절시작 = '<!-- 견줌 절 시작 -->';
const 견줌절끝 = '<!-- 견줌 절 끝 -->';
const 견줌맨위표식 = '<!-- 견줌 맨위 -->';
const 정하기글상한 = 400;

class 사용오류 extends Error {}

/* ── 작은 도우미 ── */

const 붙임 = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, '');
const 값맞춤 = (목록, 값) => { const k = 붙임(값); return k ? (목록.find((x) => 붙임(x) === k) || null) : null; };
const 컨셉맞춤 = (c) => String(c ?? '').normalize('NFC').trim() || 공통;
/** 경로와 파일 이름에 쓰는 칸 이름(띄어쓰기를 뺀다 — 감정자리 · 겉의결) */
const 칸이름 = (칸) => 붙임(칸);
const sha256글 = (글) => crypto.createHash('sha256').update(글).digest('hex');
const 글비교 = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const 이단 = (n) => String(n).padStart(2, '0');
const 객체 = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** 컷 이름 — NFC로 고르고 앞뒤 빈칸을 뗀다(tools/컷연속성검사.py의 _견컷과 같은 규칙) */
const 컷글 = (v) => String(v ?? '').normalize('NFC').trim();
/** 정수로 읽히는 값만(숫자 정수 · 숫자만 든 글) | null */
function 정수(v) {
  if (typeof v === 'number' && Number.isInteger(v)) return v;
  if (typeof v === 'string' && /^[0-9]+$/.test(v)) return parseInt(v, 10);
  return null;
}
const 차림글 = (v) => (typeof v === 'number' && Number.isInteger(v) ? String(v) : String(v ?? '').trim());
/** 견줌실림.json 글의 지문 — BOM을 떼고 줄끝 CRLF를 LF로 맞춘 글의 sha256(다른 사본의 git 체크아웃이 줄끝을 바꿔도 같다) */
const 실림글지문 = (글) => sha256글(String(글).replace(/^﻿/, '').replace(/\r\n/g, '\n'));
/** JSON 파일 → { 있음, 글?, 값?, 깨짐? } (없거나 폴더면 있음: false) */
function json읽기(파일) {
  let 글;
  try { 글 = fs.readFileSync(파일, 'utf8'); } catch { return { 있음: false }; }
  try { return { 있음: true, 글, 값: JSON.parse(글.replace(/^﻿/, '')) }; } catch { return { 있음: true, 글, 깨짐: true }; }
}
function 폴더인가(p) { try { return fs.statSync(p).isDirectory(); } catch { return false; } }
function 파일인가(p) { try { return fs.statSync(p).isFile(); } catch { return false; } }

function sha256파일(파일) {
  const h = crypto.createHash('sha256');
  const fd = fs.openSync(파일, 'r');
  try {
    const buf = Buffer.alloc(1024 * 1024);
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) h.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return h.digest('hex');
}

function 오늘KST(ms = Date.now()) {
  return new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function 잠깐(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

/** 이름 바꾸기 — 윈도우에서 다른 프로그램이 잠깐 쥔 파일은 몇 번 다시 해 본다 */
function 이름바꾸기(가, 나) {
  for (let i = 0; ; i += 1) {
    try { fs.renameSync(가, 나); return; } catch (e) {
      if (i >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      잠깐(100 * (i + 1));
    }
  }
}

/** 글을 임시 파일에 쓰고 이름을 바꿔 한 번에 갈아 끼운다 */
function 통째쓰기(파일, 글) {
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 임시 = `${파일}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(임시, 글, { flag: 'wx' });
  try { 이름바꾸기(임시, 파일); } catch (e) { try { fs.rmSync(임시, { force: true }); } catch { /* 이미 없음 */ } throw e; }
}

function 불(값, 이름) {
  if (값 === true || 값 === false) return 값;
  const s = 붙임(값).toLowerCase();
  if (['참', 'true', '예', '1'].includes(s)) return true;
  if (['거짓', 'false', '아니오', '0'].includes(s)) return false;
  throw new 사용오류(`--${이름}은(는) 참이나 거짓이다(받은 값: ${값})`);
}

/** 초 — 12.5 · 1:02.5 · 0:01:02 */
function 초읽기(값, 이름) {
  const s = String(값 ?? '').trim();
  let 초 = NaN;
  if (/^\d+(?:\.\d+)?$/.test(s)) 초 = Number(s);
  else if (/^\d+(?::\d{1,2}){1,2}(?:\.\d+)?$/.test(s)) 초 = s.split(':').reduce((합, 마디) => 합 * 60 + Number(마디), 0);
  if (!Number.isFinite(초) || 초 < 0) throw new 사용오류(`--${이름}은(는) 0 이상의 초다(12.5나 1:02.5 꼴, 받은 값: ${값})`);
  return 초;
}

function 한줄(값, 이름, 상한) {
  const s = String(값 ?? '').normalize('NFC').trim();
  if (/[\r\n]/.test(s)) throw new 사용오류(`--${이름}은(는) 한 줄이다`);
  if (s.length > 상한) throw new 사용오류(`--${이름}이(가) ${상한}자를 넘는다(${s.length}자). 말씀은 옮기지 않고 ${이름 === '출처' ? '만족 사례 번호나 지적 열쇠만' : '일반화한 한 줄만'} 적는다`);
  return s;
}

/* ── 자리 ── */

function 창고자리({ 창고 } = {}) {
  if (창고) return path.resolve(String(창고));
  if (process.env.SYNK_관문본보기) return path.resolve(process.env.SYNK_관문본보기);
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(base, 'synk', '관문본보기');
}

/** 편 폴더 이름(경로의 마지막 마디)을 NFC로 고른 글의 sha256 앞 12자 — 같은 편이 사본마다 경로가 달라도 같은 값이다 */
function 편표식(편) {
  let 글 = String(편 ?? '').normalize('NFC').trim().replace(/[\\/]+$/, '');
  let 이름 = 글.split(/[\\/]/).pop();
  if (이름 === '.' || 이름 === '..') 이름 = path.basename(path.resolve(글)).normalize('NFC');
  if (!이름 || /^[A-Za-z]:$/.test(이름)) throw new TypeError(`편표식: 편 폴더 이름이나 경로를 준다(받은 값: ${편})`);
  return sha256글(이름).slice(0, 12);
}

/* ── 색인 ── */

const 색인파일 = (창고) => path.join(창고, '색인.json');
const 매체이름꼴 = /^\d+\.[a-z0-9]+$/;

function 색인꼴흠(색인) {
  if (!색인 || typeof 색인 !== 'object' || Array.isArray(색인)) return '맨 위가 객체가 아니다';
  if (색인.판 !== 색인판) return `판이 ${색인판}이 아니다`;
  if (!Number.isInteger(색인.다음번호) || 색인.다음번호 < 1) return '다음번호가 1 이상의 정수가 아니다';
  if (!Array.isArray(색인.줄)) return '줄이 배열이 아니다';
  const 본 = new Set();
  for (const [i, 줄] of 색인.줄.entries()) {
    if (!줄 || typeof 줄 !== 'object' || Array.isArray(줄)) return `${i + 1}째 줄이 객체가 아니다`;
    if (!Number.isInteger(줄.번호) || 줄.번호 < 1) return `${i + 1}째 줄의 번호가 1 이상의 정수가 아니다`;
    if (본.has(줄.번호)) return `번호 ${줄.번호}이(가) 두 번 있다`;
    if (줄.번호 >= 색인.다음번호) return `번호 ${줄.번호}이(가) 다음번호 ${색인.다음번호}보다 작지 않다`;
    본.add(줄.번호);
    if (typeof 줄.파일 !== 'string' || !매체이름꼴.test(줄.파일)) return `${줄.번호}번의 파일 이름 꼴이 다르다(<번호>.<확장자>)`;
    if (typeof 줄.지문 !== 'string' || !줄.지문) return `${줄.번호}번에 지문이 없다`;
  }
  return null;
}

/** → { 색인 } | { 없음: true, 까닭 } | { 깨짐: true, 까닭 } (던지지 않는다) */
function 색인읽기(창고) {
  const 파일 = 색인파일(창고);
  if (!fs.existsSync(파일)) return { 없음: true, 까닭: `창고가 없다(${창고}에 색인.json이 없다). 수확하는 세션이 더하기로 먼저 올린다` };
  let 색인;
  try { 색인 = JSON.parse(fs.readFileSync(파일, 'utf8').replace(/^﻿/, '')); } catch (e) {
    return { 깨짐: true, 까닭: `색인.json을 읽지 못했다(${e.message}). 덮지 않고 멈춘다 — 뺀것\\의 줄과 매체로 색인을 되살린다` };
  }
  const 흠 = 색인꼴흠(색인);
  if (흠) return { 깨짐: true, 까닭: `색인.json의 꼴이 깨졌다: ${흠}. 덮지 않고 멈춘다` };
  return { 색인 };
}

function 색인쓰기(창고, 색인) {
  const 흠 = 색인꼴흠(색인);
  if (흠) throw new Error(`쓰려는 색인의 꼴이 틀렸다: ${흠}`);
  통째쓰기(색인파일(창고), `${JSON.stringify(색인, null, 2)}\n`);
}

/** 고치는 명령(더하기 · 고치기 · 빼기)이 색인을 쥔다. 10분 넘은 자물쇠는 끊긴 것이라 넘겨받는다. → 푸는 함수 */
function 잠그기(창고) {
  const 자물쇠 = path.join(창고, '색인.lock');
  for (let i = 0; i < 2; i += 1) {
    try {
      const fd = fs.openSync(자물쇠, 'wx');
      fs.writeSync(fd, `${process.pid} ${new Date().toISOString()}\n`);
      fs.closeSync(fd);
      return () => { try { fs.rmSync(자물쇠, { force: true }); } catch { /* 이미 없음 */ } };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let 오래됨 = false;
      try { 오래됨 = Date.now() - fs.statSync(자물쇠).mtimeMs > 자물쇠오래됨Ms; } catch { 오래됨 = true; }
      if (!오래됨 || i) throw new 사용오류(`다른 고침이 창고 색인을 쥐고 있다(${자물쇠}). 그 일이 끝난 뒤 다시 돌린다. 10분 넘게 남으면 끊긴 것이라 다시 돌리면 넘겨받는다`);
      try { fs.rmSync(자물쇠, { force: true }); } catch { /* 이미 없음 */ }
    }
  }
  throw new 사용오류('창고 색인을 쥐지 못했다');
}

/** 더하기가 쓸 창고 — 없으면 폴더와 빈 색인을 만든다. 색인 없이 매체만 있으면 번호가 겹치니 멈춘다 */
function 창고준비(창고) {
  const 있던색인 = fs.existsSync(색인파일(창고));
  if (있던색인) {
    const 읽음 = 색인읽기(창고);
    if (!읽음.색인) throw new 사용오류(읽음.까닭);   // 깨진 색인이면 폴더 하나 만들지 않고 멈춘다
  } else if (fs.existsSync(창고)) {
    const 남은매체 = fs.readdirSync(창고).filter((n) => 매체이름꼴.test(n));
    if (남은매체.length) throw new 사용오류(`${창고}에 색인.json 없이 매체가 ${남은매체.length}개 있다. 새 색인을 만들면 번호가 겹쳐 멈춘다 — 색인을 되살린 뒤 다시 돌린다`);
  }
  for (const 폴더 of [창고, path.join(창고, '열쇠'), path.join(창고, '되돌려'), path.join(창고, '뺀것')]) fs.mkdirSync(폴더, { recursive: true });
  if (!있던색인) 색인쓰기(창고, { 판: 색인판, 다음번호: 1, 줄: [] });
}

function 열기(옵션) {
  const 창고 = 창고자리(옵션);
  const 읽음 = 색인읽기(창고);
  if (!읽음.색인) throw new 사용오류(읽음.까닭);
  return { 창고, 색인: 읽음.색인 };
}

/* ── ffmpeg와 그림 ── */

function ffmpeg있음() {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-version'], { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'] });
  return !r.error && r.status === 0;
}

function ffmpeg부르기(인자) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', '-nostdin', ...인자], { maxBuffer: 512 * 1024 * 1024, windowsHide: true });
  if (r.error) throw new Error(r.error.code === 'ENOENT' ? 'ffmpeg가 없다(PATH에서 찾지 못했다)' : `ffmpeg를 띄우지 못했다(${r.error.message})`);
  if (r.status !== 0) throw new Error(`ffmpeg가 실패했다: ${String(r.stderr || '').trim().split(/\r?\n/).slice(-2).join(' / ') || `끝 코드 ${r.status}`}`);
  return r.stdout;
}

/** ffmpeg가 낸 P6 ppm → { 너비, 높이, rgb } */
function ppm읽기(바이트) {
  const 낱 = [];
  let i = 0;
  while (낱.length < 4 && i < 바이트.length && i < 64) {
    while (i < 바이트.length && /\s/.test(String.fromCharCode(바이트[i]))) i += 1;
    let s = '';
    while (i < 바이트.length && !/\s/.test(String.fromCharCode(바이트[i]))) s += String.fromCharCode(바이트[i++]);
    낱.push(s);
  }
  i += 1; // 최댓값 뒤 빈칸 하나
  const [마법, w, h, 최대] = 낱;
  const 너비 = Number(w), 높이 = Number(h);
  if (마법 !== 'P6' || !(너비 > 0) || !(높이 > 0) || 최대 !== '255') throw new Error('ffmpeg가 낸 장을 읽지 못했다(ppm 머리)');
  const rgb = 바이트.subarray(i, i + 너비 * 높이 * 3);
  if (rgb.length !== 너비 * 높이 * 3) throw new Error('ffmpeg가 낸 장이 잘렸다');
  return { 너비, 높이, rgb };
}

const PNG머리 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const crc표 = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  let c = 0xffffffff;
  for (const b of buf) c = crc표[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function 덩이(종류, 몸) {
  const 길이 = Buffer.alloc(4); 길이.writeUInt32BE(몸.length);
  const 종 = Buffer.from(종류, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([종, 몸])));
  return Buffer.concat([길이, 종, 몸, crc]);
}

/** rgb24 화소 → IHDR · IDAT · IEND만 든 png(8비트 RGB, 줄마다 Paeth 거름). 메타데이터 덩이를 하나도 쓰지 않는다 */
function png글(너비, 높이, rgb) {
  const bpp = 3, 줄 = 너비 * bpp;
  const 걸러 = Buffer.alloc((줄 + 1) * 높이);
  for (let y = 0; y < 높이; y += 1) {
    const o = y * (줄 + 1), 지금 = y * 줄, 앞 = (y - 1) * 줄;
    걸러[o] = 4;
    for (let x = 0; x < 줄; x += 1) {
      const a = x >= bpp ? rgb[지금 + x - bpp] : 0;
      const b = y > 0 ? rgb[앞 + x] : 0;
      const c = y > 0 && x >= bpp ? rgb[앞 + x - bpp] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      걸러[o + 1 + x] = (rgb[지금 + x] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
    }
  }
  const IHDR = Buffer.alloc(13);
  IHDR.writeUInt32BE(너비, 0); IHDR.writeUInt32BE(높이, 4); IHDR[8] = 8; IHDR[9] = 2;
  return Buffer.concat([PNG머리, 덩이('IHDR', IHDR), 덩이('IDAT', zlib.deflateSync(걸러, { level: 6 })), 덩이('IEND', Buffer.alloc(0))]);
}

/** 영상의 한 장(원래 크기) → png 바이트. -ss를 입력 뒤에 둬 그 초의 장을 정확히 뜬다 */
function 장뜨기(영상, 초) {
  const 바이트 = ffmpeg부르기(['-i', 영상, '-ss', String(초), '-frames:v', '1', '-an', '-sn', '-vf', 'format=rgb24', '-f', 'image2pipe', '-c:v', 'ppm', 'pipe:1']);
  if (!바이트.length) throw new 사용오류(`${초}초에 뜰 장이 없다(영상 길이를 넘었을 수 있다)`);
  const { 너비, 높이, rgb } = ppm읽기(바이트);
  return png글(너비, 높이, rgb);
}

/** 견줌 판의 모든 장(본보기 · 숨은 장 · 잴 장)을 같은 길로 다시 뜬다 — 긴 변을 1568에 맞춰(크면 줄이고 작으면 키운다) 메타데이터 없는 png로 */
function 다시뜨기(그림) {
  const vf = `scale=w='if(gte(iw,ih),${긴변},-1)':h='if(gte(iw,ih),-1,${긴변})':flags=lanczos,format=rgb24`;
  const 바이트 = ffmpeg부르기(['-i', 그림, '-frames:v', '1', '-an', '-sn', '-vf', vf, '-f', 'image2pipe', '-c:v', 'ppm', 'pipe:1']);
  if (!바이트.length) throw new Error(`장을 뜨지 못했다(${path.basename(그림)})`);
  const { 너비, 높이, rgb } = ppm읽기(바이트);
  return png글(너비, 높이, rgb);
}

/** 그림 파일의 가로 · 세로 — png · jpg · webp 머리에서 읽고, 못 읽으면 ffmpeg로 풀어 본다. 못 알면 null(던지지 않는다).
 *  jpg의 EXIF 회전은 보지 않는다(창고의 그림은 그림 엔진 · 영상에서 뜬 장이라 회전 표시가 없다). */
function 그림크기(파일) {
  let b;
  try { b = fs.readFileSync(파일); } catch { return null; }
  const 맞음 = (w, h) => (w > 0 && h > 0 ? { 너비: w, 높이: h } : null);
  try {
    if (b.length >= 24 && b.subarray(0, 8).equals(PNG머리)) return 맞음(b.readUInt32BE(16), b.readUInt32BE(20));
    if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
      let i = 2;
      while (i + 9 < b.length) {
        if (b[i] !== 0xff) { i += 1; continue; }
        const m = b[i + 1];
        if (m === 0xff) { i += 1; continue; }
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
        if (m === 0xd9 || m === 0xda) break;
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return 맞음(b.readUInt16BE(i + 7), b.readUInt16BE(i + 5));
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
    if (b.length >= 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const 덩이종류 = b.toString('ascii', 12, 16);
      if (덩이종류 === 'VP8 ') return 맞음(b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff);
      if (덩이종류 === 'VP8L' && b[20] === 0x2f) { const v = b.readUInt32LE(21); return 맞음((v & 0x3fff) + 1, ((v >>> 14) & 0x3fff) + 1); }
      if (덩이종류 === 'VP8X') return 맞음(b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1);
    }
  } catch { /* 머리가 깨졌다 — ffmpeg로 본다 */ }
  try {
    const { 너비, 높이 } = ppm읽기(ffmpeg부르기(['-i', 파일, '-frames:v', '1', '-an', '-sn', '-vf', 'format=rgb24', '-f', 'image2pipe', '-c:v', 'ppm', 'pipe:1']));
    return 맞음(너비, 높이);
  } catch { return null; }
}

const 방향차례 = Object.freeze(['가로', '세로', '정사각']);
/** 가로 · 세로 · 정사각(두 변의 차가 긴 변의 1% 안) | null */
function 방향(크기) {
  if (!크기) return null;
  const { 너비: w, 높이: h } = 크기;
  if (Math.abs(w - h) <= Math.max(w, h) * 0.01) return '정사각';
  return w > h ? '가로' : '세로';
}

/** 방향들 가운데 가장 많은 것(같으면 가로 · 세로 · 정사각 차례). 아무것도 모르면 null */
function 다수방향(방향들) {
  const 셈 = new Map();
  for (const d of 방향들) if (d) 셈.set(d, (셈.get(d) || 0) + 1);
  let 최선 = null;
  for (const d of 방향차례) if (셈.has(d) && (!최선 || 셈.get(d) > 셈.get(최선))) 최선 = d;
  return 최선;
}

/** 소리(또는 영상의 소리) 구간 → wav(pcm_s16le, 원본 표본율 · 채널 그대로, 메타데이터 없음). 구간은 -ss · -t를 입력 뒤에 둬 풀어서 자른다 */
function 소리자르기(원천, 시작, 끝, 출력) {
  const 인자 = ['-y', '-i', 원천];
  if (시작 != null && 시작 > 0) 인자.push('-ss', String(시작));
  if (끝 != null) 인자.push('-t', String(끝 - (시작 || 0)));
  인자.push('-map', '0:a:0', '-vn', '-sn', '-dn', '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-f', 'wav', 출력);
  try { ffmpeg부르기(인자); } catch (e) {
    if (/matches no streams|Stream map/i.test(e.message)) throw new 사용오류(`${path.basename(원천)}에 소리 줄기가 없다`);
    throw e;
  }
  const 크기 = fs.existsSync(출력) ? fs.statSync(출력).size : 0;
  if (크기 <= 44) throw new 사용오류('자른 구간에 소리가 없다(시작과 끝이 소리 길이를 넘었을 수 있다)');
}

/* ── 고르기(뽑기와 마감귀가 같이 쓰는 규칙) ── */

/**
 * 칸 · 단계에 맞는 후보 줄. 시험용 줄과 지금 편에서 나온 줄(편표식이 같은 줄)은 빼고, 같은 단계끼리만, 컨셉은 요청 컨셉과 공통만 쓴다.
 * 파일이 없거나 지문이 색인과 다른 줄도 뺀다(점검이 흠으로 알린다). → { 후보: [줄], 뺀: { 시험용, 지금편, 다른컨셉, 파일 } }
 */
function 후보고르기(창고, 색인, { 칸, 단계, 컨셉, 편표식: 표식 }) {
  const 요청컨셉 = 컨셉맞춤(컨셉);
  const 뺀 = { 시험용: 0, 지금편: 0, 다른컨셉: 0, 파일: 0 };
  const 후보 = [];
  for (const 줄 of 색인.줄) {
    if (값맞춤(칸목록, 줄.칸) !== 칸 || 값맞춤(단계목록, 줄.단계) !== 단계) continue;
    if (!값맞춤(쪽목록, 줄.쪽)) continue;
    if (줄.시험용 !== false && 줄.시험용 != null) { 뺀.시험용 += 1; continue; }   // 참이 아닌 이상한 값도 시험용으로 친다(새는 쪽을 막는다)
    if (표식 && 줄.편표식 === 표식) { 뺀.지금편 += 1; continue; }
    const 줄컨셉 = 컨셉맞춤(줄.컨셉);
    if (줄컨셉 !== 요청컨셉 && 줄컨셉 !== 공통) { 뺀.다른컨셉 += 1; continue; }
    const 파일 = path.join(창고, 줄.파일);
    let 맞음 = false;
    try { 맞음 = fs.statSync(파일).isFile() && sha256파일(파일) === 줄.지문; } catch { 맞음 = false; }
    if (!맞음) { 뺀.파일 += 1; continue; }
    후보.push(줄);
  }
  return { 후보, 뺀, 요청컨셉 };
}

/** 후보를 순위로 줄 세운다: 같은 컨셉 먼저(공통은 뒤), 방향순(뽑기만 준다 — 잴 장과 같은 방향 먼저), 짝이 쓸 수 있는 후보(번호들 — 좋음 · 나쁨 모두) 안에 있는 줄 먼저,
 *  그다음 소금으로 섞은 차례(소금이 같으면 같은 답). 방향순을 주지 않으면(고르기 · 마감귀) 예전 차례 그대로다 */
function 순위매기기(후보, 요청컨셉, 소금, 번호들, 방향순 = null) {
  const 층 = (x) => (컨셉맞춤(x.컨셉) === 요청컨셉 ? 0 : 1);
  const 방 = 방향순 || (() => 0);
  const 짝있음 = (x) => Number.isInteger(x.짝) && 번호들.has(x.짝);
  const 열쇠 = (x) => sha256글(`${소금 ?? ''}\u0000${x.번호}\u0000${x.지문}`);
  const 줄선 = [...후보].sort((a, b) => (층(a) - 층(b)) || (방(a) - 방(b)) || ((짝있음(a) ? 0 : 1) - (짝있음(b) ? 0 : 1)) || 글비교(열쇠(a), 열쇠(b)) || (a.번호 - b.번호));
  return { 줄선, 층, 열쇠 };
}

/**
 * 좋음 하나 · 나쁨 하나(같은 층 — 컨셉 — 안에서). 고르는 차례: 두 장이 모두 목표 방향(잴 장의 다수 방향) → 두 장이 서로 같은 방향 → 방향이 갈린 쌍,
 * 그 안에서 서로 짝인 둘(같은 컷의 지적본과 고쳐서 받아들이신 판이 가장 깨끗한 견줌이다) → 순위 차례. 방향을 모르면(방향 함수를 주지 않으면) 예전 차례 그대로다.
 */
function 쌍고르기(좋음들, 나쁨들, 층, 열쇠, 방향 = () => null, 목표 = null) {
  const g0 = 좋음들[0], b0 = 나쁨들[0];
  const 후보 = [];
  좋음들.forEach((g, gi) => {
    if (층(g) !== 층(g0)) return;
    나쁨들.forEach((b, bi) => {
      if (층(b) !== 층(b0)) return;
      const dg = 방향(g), db = 방향(b);
      const 같음 = dg != null && dg === db;
      const 등 = 같음 && (목표 == null || dg === 목표) ? 0 : 같음 ? 1 : 2;
      const 짝 = (Number.isInteger(g.짝) && g.짝 === b.번호) || (Number.isInteger(b.짝) && b.짝 === g.번호);
      후보.push({ g, b, gi, bi, 등, 짝, 열쇠: 짝 ? 열쇠(g) + 열쇠(b) : '' });
    });
  });
  후보.sort((p, q) => (p.등 - q.등) || ((p.짝 ? 0 : 1) - (q.짝 ? 0 : 1)) || 글비교(p.열쇠, q.열쇠) || (p.gi - q.gi) || (p.bi - q.bi));
  return 후보.length ? [후보[0].g, 후보[0].b] : [g0, b0];
}

/** 창고 줄 → 방향(뽑을 때 파일 머리에서 읽는다. 색인은 바꾸지 않는다) */
function 방향재기(창고) {
  const 기억 = new Map();
  return (줄) => {
    if (!기억.has(줄.번호)) 기억.set(줄.번호, 방향(그림크기(path.join(창고, 줄.파일))));
    return 기억.get(줄.번호);
  };
}

function 뺀글(뺀) {
  const 말 = [];
  if (뺀.시험용) 말.push(`시험용 ${뺀.시험용}`);
  if (뺀.지금편) 말.push(`지금 편 ${뺀.지금편}`);
  if (뺀.다른컨셉) 말.push(`다른 컨셉 ${뺀.다른컨셉}`);
  if (뺀.파일) 말.push(`파일 없음이나 지문 다름 ${뺀.파일}`);
  return 말.length ? `(뺀 줄: ${말.join(' · ')})` : '';
}

/**
 * 마감귀가 쓰는 본보기 고르기. 읽기만 하고 던지지 않는다.
 * → { ok: true, 좋음: [{ 번호, 파일, 지문 }], 나쁨: [{ 번호, 파일, 지문, 흠갈래, 만든것 }], 묶음지문, 공통씀 } | { ok: false, 까닭 }
 * 묶음지문은 고른 줄의 쪽 · 번호 · 지문을 정렬해 이은 글의 sha256(64자)이다(섞는 차례와 상관없이 같은 본보기면 같은 값).
 * 공통씀은 고른 줄 가운데 컨셉이 공통인 줄이 있다는 뜻이다.
 */
function 고르기(옵션 = {}) {
  try {
    const { 창고: 창고인자, 칸: 칸값, 단계: 단계값, 컨셉, 편표식: 표식, 소금, 좋음 = 2, 나쁨 = 1, 나쁨조건 } = 옵션 || {};
    const 칸 = 값맞춤(칸목록, 칸값);
    if (!칸) return { ok: false, 까닭: `모르는 칸이다(${칸값}). 칸: ${칸목록.join(' · ')}` };
    const 단계 = 값맞춤(단계목록, 단계값);
    if (!단계) return { ok: false, 까닭: `모르는 단계다(${단계값}). 단계: ${단계목록.join(' · ')}` };
    if ((칸 === '말소리') !== 소리단계.has(단계)) return { ok: false, 까닭: `${칸} 칸에는 ${단계} 단계가 없다` };
    if (표식 != null && 표식 !== '' && !/^[0-9a-f]{12}$/.test(String(표식))) return { ok: false, 까닭: '편표식은 12자 지문이다 — 편표식(편 폴더)로 만들어 준다' };
    if (!Number.isInteger(좋음) || 좋음 < 0 || !Number.isInteger(나쁨) || 나쁨 < 0) return { ok: false, 까닭: '좋음 · 나쁨은 0 이상의 정수다' };
    const 창고 = 창고자리({ 창고: 창고인자 });
    const 읽음 = 색인읽기(창고);
    if (!읽음.색인) return { ok: false, 까닭: 읽음.까닭 };
    const { 후보, 뺀, 요청컨셉 } = 후보고르기(창고, 읽음.색인, { 칸, 단계, 컨셉, 편표식: 표식 });
    const 흠조건 = 나쁨조건 && Array.isArray(나쁨조건.흠갈래) ? new Set(나쁨조건.흠갈래.map((x) => 값맞춤(흠목록, x) || String(x))) : null;
    const 만든조건 = 나쁨조건 && typeof 나쁨조건.만든것 === 'boolean' ? 나쁨조건.만든것 : null;
    const 좋음후보 = 후보.filter((x) => 값맞춤(쪽목록, x.쪽) === '좋음');
    const 나쁨후보 = 후보.filter((x) => 값맞춤(쪽목록, x.쪽) === '나쁨'
      && (!흠조건 || 흠조건.has(값맞춤(흠목록, x.흠갈래)))
      && (만든조건 == null || (x.만든것 === true) === 만든조건));
    const 전체번호 = new Set(후보.map((x) => x.번호));
    const 좋음줄 = 순위매기기(좋음후보, 요청컨셉, 소금, 전체번호).줄선.slice(0, 좋음);
    const 나쁨줄 = 순위매기기(나쁨후보, 요청컨셉, 소금, 전체번호).줄선.slice(0, 나쁨);
    if (좋음줄.length < 좋음 || 나쁨줄.length < 나쁨) {
      return { ok: false, 까닭: `본보기가 모자라다: ${칸} · ${단계} · 컨셉 ${요청컨셉}에서 좋음 ${좋음후보.length}/${좋음} · 나쁨 ${나쁨후보.length}/${나쁨}${뺀글(뺀)}` };
    }
    const 고른 = [...좋음줄.map((x) => ['좋음', x]), ...나쁨줄.map((x) => ['나쁨', x])];
    const 묶음지문 = sha256글(고른.map(([쪽, x]) => `${쪽}:${x.번호}:${x.지문}`).sort().join('\n'));
    return {
      ok: true,
      좋음: 좋음줄.map((x) => ({ 번호: x.번호, 파일: path.join(창고, x.파일), 지문: x.지문 })),
      나쁨: 나쁨줄.map((x) => ({ 번호: x.번호, 파일: path.join(창고, x.파일), 지문: x.지문, 흠갈래: x.흠갈래 ?? null, 만든것: x.만든것 === true })),
      묶음지문,
      공통씀: 고른.some(([, x]) => 컨셉맞춤(x.컨셉) === 공통),
    };
  } catch (e) {
    return { ok: false, 까닭: `고르기가 멈췄다: ${e.message}` };
  }
}

/* ── 올라가는 자리인지 ── */

const git깃발 = ['--no-optional-locks', '-c', 'core.quotepath=off'];

/** 그 폴더를 품은 git 작업 폴더의 뿌리 | null(저장소 밖) | { 모름 }(git을 못 불렀는데 위에 .git이 있다) */
function 깃뿌리(폴더) {
  const r = spawnSync('git', ['-C', 폴더, ...git깃발, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', windowsHide: true });
  if (r.error) {
    for (let d = 폴더; ; d = path.dirname(d)) {
      if (fs.existsSync(path.join(d, '.git'))) return { 모름: `git을 부르지 못했다(${r.error.code || r.error.message})` };
      if (path.dirname(d) === d) return null;
    }
  }
  if (r.status !== 0) return null;
  const 뿌리 = String(r.stdout || '').trim();
  return 뿌리 ? path.resolve(뿌리) : null;
}

/**
 * 쓸 파일들이 모두 저장소 밖이거나 git 무시 규칙에 걸리는지 본다. 아직 없는 폴더는 무시 규칙(「판/」처럼 폴더 꼴)에 걸리지 않으니 파일 경로로 묻는다.
 * → { ok: true } | { ok: false, 까닭 }
 */
function 안올라가는지(파일들) {
  const 뿌리별 = new Map();
  const 뿌리기억 = new Map();
  for (const 원래 of 파일들) {
    const 절대 = path.resolve(원래);
    let 조상 = path.dirname(절대);
    const 나머지 = [path.basename(절대)];
    while (!fs.existsSync(조상)) {
      const 위 = path.dirname(조상);
      if (위 === 조상) break;
      나머지.unshift(path.basename(조상));
      조상 = 위;
    }
    let 실제조상 = 조상;
    try { 실제조상 = fs.realpathSync.native(조상); } catch { /* 그대로 */ }
    if (!뿌리기억.has(실제조상)) 뿌리기억.set(실제조상, 깃뿌리(실제조상));
    const 뿌리 = 뿌리기억.get(실제조상);
    if (!뿌리) continue;
    if (뿌리.모름) return { ok: false, 까닭: `${원래}이(가) 저장소에 올라가는 자리인지 확인하지 못했다(${뿌리.모름}). 아무것도 쓰지 않았다` };
    const 상대 = path.relative(뿌리, path.join(실제조상, ...나머지));
    if (!상대 || 상대.startsWith('..') || path.isAbsolute(상대)) continue;
    if (!뿌리별.has(뿌리)) 뿌리별.set(뿌리, []);
    뿌리별.get(뿌리).push({ 원래, 상대: 상대.split(path.sep).join('/') });
  }
  for (const [뿌리, 목록] of 뿌리별) {
    const r = spawnSync('git', ['-C', 뿌리, ...git깃발, 'check-ignore', '--stdin', '-z'], { input: `${목록.map((x) => x.상대).join('\0')}\0`, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    if (r.error || (r.status !== 0 && r.status !== 1)) {
      return { ok: false, 까닭: `git이 무시 규칙을 답하지 못했다(${r.error ? r.error.message : String(r.stderr || '').trim() || `끝 코드 ${r.status}`}). 올라가는 자리일 수 있어 아무것도 쓰지 않았다` };
    }
    const 무시됨 = new Set(String(r.stdout || '').split('\0').filter(Boolean));
    const 걸림 = 목록.filter((x) => !무시됨.has(x.상대));
    if (걸림.length) {
      return { ok: false, 까닭: `${걸림[0].원래}은(는) git 작업 폴더 ${뿌리} 안인데 무시 규칙에 걸리지 않아 공개 저장소에 올라갈 수 있다(이런 파일 ${걸림.length}개). 판 폴더와 메모는 무시되는 자리(편의 검수/<회차>/판/ · 메모/)나 저장소 밖에 둔다. 아무것도 쓰지 않았다` };
    }
  }
  return { ok: true };
}

/* ── 뽑기 ── */

/** 소금으로 섞은 차례(같은 소금이면 같은 차례). 피할 차례와 같아지면 한 칸 돌려 둘 이상이면 반드시 다른 차례가 되게 한다 */
function 섞기(목록, 씨, 피할 = null) {
  const 섞인 = 목록
    .map((x, i) => ({ x, i, 열쇠: sha256글(`${씨}\u0000${x.id}`) }))
    .sort((a, b) => 글비교(a.열쇠, b.열쇠) || (a.i - b.i))
    .map((y) => y.x);
  if (피할 && 섞인.length > 1 && 섞인.every((x, i) => x === 피할[i])) return [...섞인.slice(1), 섞인[0]];
  return 섞인;
}

/** 잴 장을 넷까지의 묶음으로 고르게 나눈다(다섯이면 셋 · 둘) */
function 묶음나누기(잴장) {
  const n = Math.ceil(잴장.length / 묶음상한);
  const 바탕 = Math.floor(잴장.length / n), 남음 = 잴장.length % n;
  const 묶음 = [];
  let k = 0;
  for (let b = 0; b < n; b += 1) {
    const 크기 = 바탕 + (b < 남음 ? 1 : 0);
    묶음.push(잴장.slice(k, k + 크기));
    k += 크기;
  }
  return 묶음;
}

const 답파일이름 = (칸, 차림, 묶음) => `메모/견줌_${칸이름(칸)}_${차림}_${묶음}.txt`;
const 장이름 = (i) => `장${이단(i + 1)}.png`;

function 칸계획(창고, 색인, 항목, { 표식, 컨셉, 소금 }) {
  const 칸 = 값맞춤(칸목록, 항목 && 항목.칸);
  const 단계 = 값맞춤(단계목록, 항목 && 항목.단계);
  const 이름 = { 칸: 칸 || String((항목 && 항목.칸) ?? ''), 단계: 단계 || String((항목 && 항목.단계) ?? '') };
  const 못 = (까닭) => ({ 못뜸: { ...이름, 까닭 } });
  if (!칸) return 못(`모르는 칸이다. 견줌 칸: ${[...견줌칸].join(' · ')}`);
  if (!견줌칸.has(칸)) return 못(`${칸} 칸은 견주어 묻지 않는다(장 3부 — 감정 자리와 겉의 결만 묻는다)`);
  if (!단계 || !그림단계.has(단계)) return 못(`견줌의 단계는 ${[...그림단계].join(' · ')}다`);
  if (항목.잴장 != null && !Array.isArray(항목.잴장)) return 못('잴장이 목록이 아니다');
  if (항목.이어갈장 != null && !Array.isArray(항목.이어갈장)) return 못('이어갈장이 목록이 아니다');
  const 잴장 = Array.isArray(항목.잴장) ? 항목.잴장 : [];
  const 이어갈 = Array.isArray(항목.이어갈장) ? 항목.이어갈장 : [];
  if (!잴장.length && !이어갈.length) return 못('잴 장이 없다');
  const 본컷 = new Set();
  for (const [i, j] of 잴장.entries()) {
    const 컷 = j && typeof j.컷 === 'string' ? j.컷.trim() : '';
    if (!컷) return 못(`잴 장 ${i + 1}째에 컷 이름이 없다`);
    if (본컷.has(컷)) return 못(`잴 장에 컷 ${컷}이(가) 두 번 있다`);
    본컷.add(컷);
    if (!j.지문 || typeof j.지문 !== 'string') return 못(`잴 장 ${컷}에 지문이 없다`);
    let 있음 = false;
    try { 있음 = fs.statSync(path.resolve(String(j.경로 || ''))).isFile(); } catch { 있음 = false; }
    if (!j.경로 || !있음) return 못(`잴 장 ${컷}의 그림 파일이 없다`);
  }
  // 이어갈 장 — 앞 회차에 이미 가린 장과 같아 묻지 않고 실림에만 싣는 컷(장 3부 「다시 회차에 싣는 장」)
  const 이어감 = [];
  for (const [i, j] of 이어갈.entries()) {
    const 컷 = j && typeof j.컷 === 'string' ? j.컷.trim() : '';
    if (!컷) return 못(`이어갈 장 ${i + 1}째에 컷 이름이 없다`);
    if (본컷.has(컷)) return 못(`컷 ${컷}이(가) 잴 장과 이어갈 장에 함께 있거나 두 번 있다`);
    본컷.add(컷);
    if (!j.지문 || typeof j.지문 !== 'string') return 못(`이어갈 장 ${컷}에 지문이 없다`);
    이어감.push({ 컷, 지문: j.지문 });
  }
  if (!잴장.length) return { 계획: { 칸, 단계, 이어감만: true, 이어감, 본보기: [], 숨은: [], 잴장: [], 묶음들: [], 차림: [], 다른방향: false } };
  const { 후보, 뺀, 요청컨셉 } = 후보고르기(창고, 색인, { 칸, 단계, 컨셉, 편표식: 표식 });
  const 정리잴장 = 잴장.map((j) => ({ 컷: j.컷.trim(), 경로: path.resolve(String(j.경로)), 지문: String(j.지문) }));
  // 같은 방향 먼저 — 잴 장의 다수 방향(가로 · 세로 · 정사각)과 같은 본보기를 먼저 쓴다(방향이 다르면 숨은 장이 드러나고, ㄱ · ㄴ이 다르면 방향으로 답이 샌다)
  const 목표 = 다수방향(정리잴장.map((j) => 방향(그림크기(j.경로))));
  const 줄방향 = 방향재기(창고);
  const 방향순 = (x) => (목표 && 줄방향(x) !== 목표 ? 1 : 0);
  const 전체번호 = new Set(후보.map((x) => x.번호));
  const { 줄선: 좋음들, 층, 열쇠 } = 순위매기기(후보.filter((x) => 값맞춤(쪽목록, x.쪽) === '좋음'), 요청컨셉, 소금, 전체번호, 방향순);
  const { 줄선: 나쁨들 } = 순위매기기(후보.filter((x) => 값맞춤(쪽목록, x.쪽) === '나쁨'), 요청컨셉, 소금, 전체번호, 방향순);
  if (좋음들.length < 2 || 나쁨들.length < 2) {
    // 이 글은 판목록 「못함」으로 다른 검수자 눈에 들 수 있어 숨은 장을 말하지 않는다
    return 못(`본보기가 모자라다: 같은 단계에서 쓸 수 있는 좋음 ${좋음들.length} · 나쁨 ${나쁨들.length}(좋음 둘 · 나쁨 둘이 있어야 뜬다)${뺀글(뺀)}`);
  }
  const 본보기 = 쌍고르기(좋음들, 나쁨들, 층, 열쇠, 줄방향, 목표);
  const 남은좋음 = 좋음들.filter((x) => x !== 본보기[0]);
  const 남은나쁨 = 나쁨들.filter((x) => x !== 본보기[1]);
  const 숨은 = 쌍고르기(남은좋음, 남은나쁨, 층, 열쇠, 줄방향, 목표);
  const 넷 = [...본보기, ...숨은].map(줄방향);
  const 다른방향 = 목표 ? 넷.some((d) => d !== 목표) : !(넷[0] && 넷.every((d) => d === 넷[0]));
  return { 계획: { 칸, 단계, 본보기, 숨은, 잴장: 정리잴장, 이어감, 다른방향, ...차림짓기(칸, 정리잴장, 숨은, `${소금}`) } };
}

/** 잴 장을 묶음으로 나누고 차림 둘(ㄱ · ㄴ 자리와 장 순서를 바꾼 것)을 짓는다. 씨는 실제 관문이면 소금 그대로다(예전 차림과 같다) */
function 차림짓기(칸, 정리잴장, 숨은, 씨) {
  const 묶음들 = 묶음나누기(정리잴장);
  const 첫좋은쪽 = parseInt(sha256글(`${씨}\u0000${칸}\u0000ㄱㄴ`).slice(0, 8), 16) % 2 ? 'ㄴ' : 'ㄱ';
  const 차림 = 차림들.map((c, ci) => ({ 차림: c, 좋은쪽: ci === 0 ? 첫좋은쪽 : (첫좋은쪽 === 'ㄱ' ? 'ㄴ' : 'ㄱ'), 묶음: [] }));
  묶음들.forEach((묶음잴장, bi) => {
    const 장들 = [
      ...묶음잴장.map((j) => ({ id: `잴:${j.컷}`, 컷: j.컷, 경로: j.경로 })),
      { id: `숨:${숨은[0].번호}`, 숨은장: '좋음', 줄: 숨은[0] },
      { id: `숨:${숨은[1].번호}`, 숨은장: '나쁨', 줄: 숨은[1] },
    ];
    let 앞 = null;
    for (const c of 차림) {
      const 차례 = 섞기(장들, `${씨}\u0000${칸}\u0000${c.차림}\u0000${bi + 1}`, 앞);
      c.묶음.push({ 묶음: bi + 1, 장: 차례 });
      앞 = 차례;
    }
  });
  return { 묶음들, 차림 };
}

const 검수아래 = (p) => path.resolve(String(p)).split(/[\\/]+/).some((x) => x.normalize('NFC') === '검수');

/**
 * 되돌려 재는 길(「견줌만」) — 칸 · 단계마다 창고의 좋음 셋 · 나쁨 셋(소금이 같으면 같은 여섯)을 좋음 하나 · 나쁨 하나씩 세 쌍으로 묶고,
 * 돌림 r에 쌍[(r-1)%3]을 본보기, 쌍[r%3]을 숨은 장, 쌍[(r+1)%3]을 잴 장(되1 · 되2)으로 쓴다. 세 돌림이면 여섯 장이 저마다 한 번씩 잴 장이 된다.
 */
function 되돌려계획(창고, 색인, 항목, { 컨셉, 소금, 돌림 }) {
  const 칸 = 값맞춤(칸목록, 항목 && 항목.칸);
  const 단계 = 값맞춤(단계목록, 항목 && 항목.단계);
  const 이름 = { 칸: 칸 || String((항목 && 항목.칸) ?? ''), 단계: 단계 || String((항목 && 항목.단계) ?? '') };
  const 못 = (까닭) => ({ 못뜸: { ...이름, 까닭 } });
  if (!칸) return 못(`모르는 칸이다. 견줌 칸: ${[...견줌칸].join(' · ')}`);
  if (!견줌칸.has(칸)) return 못(`${칸} 칸은 견주어 묻지 않는다(장 3부 — 감정 자리와 겉의 결만 묻는다)`);
  if (!단계 || !그림단계.has(단계)) return 못(`견줌의 단계는 ${[...그림단계].join(' · ')}다`);
  if ((Array.isArray(항목.잴장) && 항목.잴장.length) || (Array.isArray(항목.이어갈장) && 항목.이어갈장.length)) return 못('되돌려 재는 길에는 잴 장을 주지 않는다(창고의 본보기가 잴 장이 된다)');
  const { 후보, 뺀, 요청컨셉 } = 후보고르기(창고, 색인, { 칸, 단계, 컨셉, 편표식: null });
  const 좋음후 = 후보.filter((x) => 값맞춤(쪽목록, x.쪽) === '좋음');
  const 나쁨후 = 후보.filter((x) => 값맞춤(쪽목록, x.쪽) === '나쁨');
  if (좋음후.length < 3 || 나쁨후.length < 3) {
    return 못(`본보기가 모자라다: 같은 단계에서 쓸 수 있는 좋음 ${좋음후.length} · 나쁨 ${나쁨후.length}(되돌려 재려면 좋음 셋 · 나쁨 셋)${뺀글(뺀)}`);
  }
  // 목표 방향: 좋음 · 나쁨 가운데 적은 쪽이 가장 많이 남는 방향(여섯이 한 방향이면 자리를 바꿔도 방향으로 답이 새지 않는다)
  const 줄방향 = 방향재기(창고);
  let 목표 = null, 최선 = [0, 0];
  for (const d of 방향차례) {
    const g = 좋음후.filter((x) => 줄방향(x) === d).length, b = 나쁨후.filter((x) => 줄방향(x) === d).length;
    if (Math.min(g, b) > 최선[0] || (Math.min(g, b) === 최선[0] && g + b > 최선[1])) { 목표 = d; 최선 = [Math.min(g, b), g + b]; }
  }
  const 방향순 = (x) => (목표 && 줄방향(x) !== 목표 ? 1 : 0);
  const 전체번호 = new Set(후보.map((x) => x.번호));
  const 좋셋 = 순위매기기(좋음후, 요청컨셉, 소금, 전체번호, 방향순).줄선.slice(0, 3);
  const 나셋 = 순위매기기(나쁨후, 요청컨셉, 소금, 전체번호, 방향순).줄선.slice(0, 3);
  // 세 쌍 — 서로 짝인 둘 먼저, 남은 것은 같은 방향끼리, 그다음 차례대로
  const 쌍 = [], 남나 = [...나셋], 남좋 = [];
  const 짝인가 = (g, b) => (Number.isInteger(g.짝) && g.짝 === b.번호) || (Number.isInteger(b.짝) && b.짝 === g.번호);
  for (const g of 좋셋) {
    const i = 남나.findIndex((b) => 짝인가(g, b));
    if (i >= 0) { 쌍.push([g, 남나[i]]); 남나.splice(i, 1); } else 남좋.push(g);
  }
  for (const g of 남좋) {
    let i = 남나.findIndex((b) => 줄방향(b) != null && 줄방향(b) === 줄방향(g));
    if (i < 0) i = 0;
    쌍.push([g, 남나[i]]);
    남나.splice(i, 1);
  }
  const k = 돌림 - 1;
  const 본보기 = 쌍[k % 3], 숨은 = 쌍[(k + 1) % 3], 잴쌍 = 쌍[(k + 2) % 3];
  const 씨 = `${소금}\u0000되돌려${돌림}`;
  const 잴차례 = 섞기([{ id: `잴:${잴쌍[0].번호}`, 줄: 잴쌍[0], 쪽: '좋음' }, { id: `잴:${잴쌍[1].번호}`, 줄: 잴쌍[1], 쪽: '나쁨' }], `${씨}\u0000${칸}\u0000잴`);
  const 정리잴장 = 잴차례.map((x, i) => ({ 컷: `되${i + 1}`, 경로: path.join(창고, x.줄.파일), 지문: null, 번호: x.줄.번호, 쪽: x.쪽 }));
  const 여섯 = [...좋셋, ...나셋].map(줄방향);
  const 다른방향 = !(여섯[0] && 여섯.every((d) => d === 여섯[0]));
  return {
    계획: {
      칸, 단계, 본보기, 숨은, 잴장: 정리잴장, 이어감: [], 다른방향, 되돌려: true,
      잴장쪽: 정리잴장.map((j) => ({ 컷: j.컷, 번호: j.번호, 쪽: j.쪽 })),
      잴번호: 잴쌍.map((x) => x.번호),
      ...차림짓기(칸, 정리잴장, 숨은, 씨),
    },
  };
}

/** 뽑기 — 견줌 판을 뜬다. 던지지 않는다. → { ok: true, 실림, 견줌, 못뜬칸, 알림 } | { ok: false, 까닭 } (열쇠는 돌려주지 않는다)
 *  알림: 「방향이 다른 본보기를 썼다(<칸>)」 — 경로 · 번호 · 어느 쪽인지는 적지 않는다. 이어갈 장만 실은 칸은 견줌에 차림이 빈 항목으로 든다 */
function 뽑기(요청 = {}) {
  try { return 뽑기안(요청); } catch (e) { return { ok: false, 까닭: `뽑기가 멈췄다: ${e.message}` }; }
}

function 뽑기안(요청) {
  const 실패 = (까닭) => ({ ok: false, 까닭 });
  if (!요청 || typeof 요청 !== 'object' || Array.isArray(요청)) return 실패('요청이 객체가 아니다');
  const 되돌려 = 요청.되돌려 != null;
  let 돌림 = null, 표식 = null;
  if (되돌려) {
    돌림 = 객체(요청.되돌려) ? 요청.되돌려.돌림 : null;
    if (![1, 2, 3].includes(돌림)) return 실패('되돌려.돌림은 1 · 2 · 3 가운데 하나다(세 돌림을 돌면 여섯 장이 저마다 한 번씩 잴 장이 된다)');
  } else {
    if (!요청.편) return 실패('요청에 편(편 폴더 이름이나 경로)이 없다');
    try { 표식 = 편표식(요청.편); } catch (e) { return 실패(e.message); }
  }
  if (요청.소금 == null || String(요청.소금) === '') return 실패('요청에 소금이 없다(같은 소금이면 같은 차림이 나온다)');
  const 소금 = String(요청.소금);
  if (!요청.판폴더) return 실패('요청에 판폴더(이름 가린 사본을 놓을 자리)가 없다');
  if (!요청.실림) return 실패('요청에 실림(견줌실림.json을 쓸 경로)이 없다');
  if (!Array.isArray(요청.칸) || !요청.칸.length) return 실패('요청에 칸 목록이 없다');
  const 판폴더 = path.resolve(String(요청.판폴더));
  const 실림 = path.resolve(String(요청.실림));
  if (되돌려 && (검수아래(판폴더) || 검수아래(실림))) {
    return 실패('되돌려 재는 길의 판폴더와 실림은 편 폴더의 검수/ 아래에 두지 않는다(내기 관문이 검수/굽기전_*를 모두 읽는다) — 창고의 되돌려\\ 아래나 저장소의 .tmp/ 아래에 둔다');
  }
  const 창고 = 창고자리({ 창고: 요청.창고 });
  const 읽음 = 색인읽기(창고);
  if (!읽음.색인) return 실패(읽음.까닭);

  const 계획들 = [], 못뜬칸 = [], 본칸 = new Set();
  for (const 항목 of 요청.칸) {
    const 칸 = 값맞춤(칸목록, 항목 && 항목.칸);
    if (칸 && 본칸.has(칸)) { 못뜬칸.push({ 칸, 단계: String((항목 && 항목.단계) ?? ''), 까닭: '같은 칸이 요청에 두 번 있다' }); continue; }
    if (칸) 본칸.add(칸);
    const r = 되돌려
      ? 되돌려계획(창고, 읽음.색인, 항목, { 컨셉: 요청.컨셉, 소금, 돌림 })
      : 칸계획(창고, 읽음.색인, 항목, { 표식, 컨셉: 요청.컨셉, 소금 });
    if (r.못뜸) 못뜬칸.push(r.못뜸); else 계획들.push(r.계획);
  }
  if (!계획들.length) return { ok: true, 실림: null, 견줌: [], 못뜬칸, 알림: [] };
  const 뜰계획 = 계획들.filter((p) => !p.이어감만);
  if (뜰계획.length && !ffmpeg있음()) return 실패('ffmpeg가 없다(PATH). 견줌 판의 장을 다시 뜨지 못한다');

  // 쓰기 전에: 판폴더 아래 놓일 모든 파일과 메모 답 파일이 올라가지 않는 자리인지, 칸 폴더가 비었는지
  const 메모뿌리 = path.dirname(실림);
  const 쓸파일 = [];
  for (const p of 뜰계획) {
    const 칸폴더 = path.join(판폴더, 칸이름(p.칸));
    if (fs.existsSync(칸폴더) && fs.readdirSync(칸폴더).length) return 실패(`${칸폴더}이(가) 이미 있다. 판 폴더는 회차마다 새로 준다 — 아무것도 쓰지 않았다`);
    for (const c of p.차림) {
      for (const b of c.묶음) {
        const 폴더 = path.join(칸폴더, c.차림, String(b.묶음));
        쓸파일.push(path.join(폴더, 'ㄱ.png'), path.join(폴더, 'ㄴ.png'), ...b.장.map((_, i) => path.join(폴더, 장이름(i))));
        쓸파일.push(path.join(메모뿌리, ...답파일이름(p.칸, c.차림, b.묶음).split('/')));
      }
    }
  }
  const 자리 = 안올라가는지(쓸파일);
  if (!자리.ok) return 실패(자리.까닭);

  // 칸마다 장을 같은 길로 다시 뜨고 놓는다. 한 칸이 실패하면 그 칸 폴더만 걷고 다른 칸은 뜬다. 이어갈 장만 있는 칸은 뜨지 않고 싣기만 한다
  const 뜬 = [];
  for (const p of 계획들) {
    if (p.이어감만) { 뜬.push({ 계획: p, 돌림: { 칸: p.칸, 단계: p.단계, 차림: [], 이어감: p.이어감 } }); continue; }
    const 칸폴더 = path.join(판폴더, 칸이름(p.칸));
    try {
      const 뜬장 = new Map();
      const 떠 = (열쇠, 원천) => { if (!뜬장.has(열쇠)) 뜬장.set(열쇠, 다시뜨기(원천)); return 뜬장.get(열쇠); };
      const 창고장 = (줄) => 떠(`창고:${줄.번호}`, path.join(창고, 줄.파일));
      const 돌림 = { 칸: p.칸, 단계: p.단계, 차림: [] };
      for (const c of p.차림) {
        const 쪽장 = c.좋은쪽 === 'ㄱ' ? { ㄱ: p.본보기[0], ㄴ: p.본보기[1] } : { ㄱ: p.본보기[1], ㄴ: p.본보기[0] };
        const 차림돌림 = { 차림: c.차림, 묶음: [] };
        for (const b of c.묶음) {
          const 폴더 = path.join(칸폴더, c.차림, String(b.묶음));
          fs.mkdirSync(폴더, { recursive: true });
          const ㄱ = path.join(폴더, 'ㄱ.png'), ㄴ = path.join(폴더, 'ㄴ.png');
          fs.writeFileSync(ㄱ, 창고장(쪽장.ㄱ), { flag: 'wx' });
          fs.writeFileSync(ㄴ, 창고장(쪽장.ㄴ), { flag: 'wx' });
          const 장경로 = b.장.map((x, i) => {
            const 파일 = path.join(폴더, 장이름(i));
            fs.writeFileSync(파일, x.줄 ? 창고장(x.줄) : 떠(`잴:${x.컷}`, x.경로), { flag: 'wx' });
            return 파일;
          });
          차림돌림.묶음.push({ 묶음: b.묶음, ㄱ, ㄴ, 장: 장경로, 답파일: 답파일이름(p.칸, c.차림, b.묶음) });
        }
        돌림.차림.push(차림돌림);
      }
      // 되돌려 잰 잴 장의 지문은 다시 뜬 장의 sha256이다(창고 번호가 실림에 드러나지 않게)
      if (p.되돌려) for (const j of p.잴장) j.지문 = sha256글(뜬장.get(`잴:${j.컷}`));
      if (p.이어감 && p.이어감.length) 돌림.이어감 = p.이어감;
      뜬.push({ 계획: p, 돌림 });
    } catch (e) {
      try { fs.rmSync(칸폴더, { recursive: true, force: true }); } catch { /* 걷지 못함 */ }
      못뜬칸.push({ 칸: p.칸, 단계: p.단계, 까닭: `장을 뜨지 못했다: ${e.message}` });
    }
  }
  if (!뜬.length) return { ok: true, 실림: null, 견줌: [], 못뜬칸, 알림: [] };

  // 실림 — 본보기의 경로 · 출처 · 좋은 쪽 · 숨은 장은 없다. 회차는 차림이 다른 두 뽑기의 실림이 같은 글이 되어 열쇠가 덮이지 않게 하는 임의 값이다
  const 실림글 = `${JSON.stringify({
    판: 색인판,
    회차: crypto.randomBytes(6).toString('hex'),
    칸: 뜬.map(({ 계획: p }) => ({
      칸: p.칸,
      단계: p.단계,
      차림수: p.차림.length,
      묶음수: p.묶음들.length,
      잴장: p.묶음들.flatMap((묶음잴장, bi) => 묶음잴장.map((j) => ({ 컷: j.컷, 지문: j.지문, 묶음: bi + 1 }))),
      쓴번호: [...p.본보기, ...p.숨은].map((x) => x.번호).sort((a, b) => a - b),
      답파일: p.차림.flatMap((c) => c.묶음.map((b) => ({ 차림: c.차림, 묶음: b.묶음, 파일: 답파일이름(p.칸, c.차림, b.묶음) }))),
      ...(p.이어감 && p.이어감.length ? { 이어감: p.이어감 } : {}),
    })),
  }, null, 2)}\n`;
  const 실림지문 = 실림글지문(실림글);
  const 열쇠 = {
    판: 색인판,
    실림지문,
    편표식: 표식,
    소금,
    만든때: new Date().toISOString(),
    판폴더,
    ...(되돌려 ? { 되돌려: true, 돌림 } : {}),
    쓴번호: [...new Set(뜬.flatMap(({ 계획: p }) => [...p.본보기, ...p.숨은].map((x) => x.번호).concat(p.잴번호 || [])))].sort((a, b) => a - b),
    칸: 뜬.map(({ 계획: p }) => ({
      칸: p.칸,
      단계: p.단계,
      본보기: p.이어감만 ? null : { 좋음: p.본보기[0].번호, 나쁨: p.본보기[1].번호 },
      숨은장: p.이어감만 ? null : { 좋음: p.숨은[0].번호, 나쁨: p.숨은[1].번호 },
      차림: p.차림.map((c) => ({
        차림: c.차림,
        좋은쪽: c.좋은쪽,
        묶음: c.묶음.map((b) => ({
          묶음: b.묶음,
          답파일: 답파일이름(p.칸, c.차림, b.묶음),
          장: b.장.map((x, i) => (x.줄 ? { 이름: 장이름(i), 숨은장: x.숨은장, 번호: x.줄.번호 } : { 이름: 장이름(i), 컷: x.컷 })),
        })),
      })),
      ...(p.되돌려 ? { 잴장쪽: p.잴장쪽 } : {}),
    })),
  };
  통째쓰기(path.join(창고, '열쇠', `${실림지문}.json`), `${JSON.stringify(열쇠, null, 2)}\n`);
  통째쓰기(실림, 실림글);
  const 알림 = 뜬.filter(({ 계획: p }) => p.다른방향).map(({ 계획: p }) => `방향이 다른 본보기를 썼다(${p.칸})`);
  return { ok: true, 실림, 견줌: 뜬.map((x) => x.돌림), 못뜬칸, 알림 };
}

/* ── 더하기 · 고치기 · 빼기 ── */

function 짝확인(색인, 줄, 짝번호) {
  const 상대 = 색인.줄.find((x) => x.번호 === 짝번호);
  if (!상대) throw new 사용오류(`짝 ${짝번호}번이 색인에 없다`);
  if (상대.번호 === 줄.번호) throw new 사용오류('짝은 자기 자신이 아니다');
  if (값맞춤(칸목록, 상대.칸) !== 줄.칸) throw new 사용오류(`짝 ${짝번호}번은 칸이 다르다(${상대.칸})`);
  if (값맞춤(쪽목록, 상대.쪽) === 줄.쪽) throw new 사용오류(`짝 ${짝번호}번도 ${줄.쪽}이다. 짝은 같은 컷의 지적본과 고쳐서 받아들이신 판을 잇는다`);
  if (Number.isInteger(상대.짝) && 상대.짝 !== 줄.번호 && 색인.줄.some((x) => x.번호 === 상대.짝)) {
    throw new 사용오류(`${짝번호}번은 이미 ${상대.짝}번과 짝이다. 먼저 고치기 ${짝번호} --짝 없음`);
  }
  return 상대;
}

function 번호읽기(값, 이름 = '번호') {
  const s = String(값 ?? '').trim();
  if (!/^\d+$/.test(s) || Number(s) < 1) throw new 사용오류(`${이름}은(는) 1 이상의 정수다(받은 값: ${값})`);
  return Number(s);
}

const 비움 = (값) => 붙임(값) === '없음';

/** 더하기. 같은 지문 · 칸 · 단계의 줄이 있으면 더하지 않는다. → { ok: true, 번호, 있음? } (입력 오류는 던진다) */
function 더하기(옵션 = {}) {
  const 칸 = 값맞춤(칸목록, 옵션.칸);
  if (!칸) throw new 사용오류(`모르는 칸이다(${옵션.칸}). 칸: ${칸목록.join(' · ')}`);
  const 쪽 = 값맞춤(쪽목록, 옵션.쪽);
  if (!쪽) throw new 사용오류(`모르는 쪽이다(${옵션.쪽}). 쪽: 좋음 · 나쁨`);
  const 단계 = 값맞춤(단계목록, 옵션.단계);
  if (!단계) throw new 사용오류(`모르는 단계다(${옵션.단계}). 단계: ${단계목록.join(' · ')}`);
  if ((칸 === '말소리') !== 소리단계.has(단계)) throw new 사용오류(`${칸} 칸에는 ${단계} 단계가 없다(말소리는 소리 단계, 그림 칸은 그림 단계)`);
  if (옵션.컨셉 == null || 옵션.컨셉 === true || !String(옵션.컨셉).trim()) throw new 사용오류('--컨셉을 준다(컨셉이 없으면 공통)');
  const 컨셉 = 컨셉맞춤(옵션.컨셉);
  if (옵션.출처 == null || 옵션.출처 === true || !String(옵션.출처).trim()) throw new 사용오류('--출처를 준다(만족 사례 번호나 지적 열쇠. 말씀은 옮기지 않는다)');
  const 출처 = 한줄(옵션.출처, '출처', 출처상한);
  if (옵션.편 == null || 옵션.편 === true) throw new 사용오류('--편을 준다(편 폴더 경로나 이름)');
  const 표식 = 편표식(옵션.편);
  const 흠갈래 = 옵션.흠 == null ? null : 값맞춤(흠목록, 옵션.흠);
  if (옵션.흠 != null && !흠갈래) throw new 사용오류(`모르는 흠이다(${옵션.흠}). 흠: ${흠목록.join(' · ')}`);
  if (흠갈래 && !(칸 === '말소리' && 쪽 === '나쁨')) throw new 사용오류('흠은 말소리 칸의 나쁜 줄에만 적는다');
  const 등급 = 옵션.등급 == null ? null : 값맞춤(등급목록, 옵션.등급);
  if (옵션.등급 != null && !등급) throw new 사용오류(`모르는 등급이다(${옵션.등급}). 등급: ${등급목록.join(' · ')}`);
  const 만든것 = 옵션.만든것 == null ? false : 불(옵션.만든것, '만든것');
  const 시험용 = 옵션.시험용 == null ? false : 불(옵션.시험용, '시험용');
  const 바뀐것 = 옵션.바뀐것 == null ? null : 한줄(옵션.바뀐것, '바뀐것', 바뀐것상한) || null;
  const 짝번호 = 옵션.짝 == null ? null : 번호읽기(옵션.짝, '--짝');

  // 원천
  const 원천들 = ['그림', '영상', '소리'].filter((k) => 옵션[k] != null && 옵션[k] !== true);
  if (원천들.length !== 1) throw new 사용오류('원천은 --그림 · --영상 · --소리 가운데 하나만 준다');
  const 원천 = path.resolve(String(옵션[원천들[0]]));
  if (!fs.existsSync(원천) || !fs.statSync(원천).isFile()) throw new 사용오류(`원천 파일이 없다(${원천})`);
  let 종류, 확장자, 뽑은자리;
  const 초 = 옵션.초 == null ? null : 초읽기(옵션.초, '초');
  const 시작 = 옵션.시작 == null ? null : 초읽기(옵션.시작, '시작');
  const 끝 = 옵션.끝 == null ? null : 초읽기(옵션.끝, '끝');
  if (시작 != null && 끝 != null && 끝 <= 시작) throw new 사용오류('--끝은 --시작보다 뒤다');
  if (원천들[0] === '그림') {
    if (초 != null || 시작 != null || 끝 != null) throw new 사용오류('--그림에는 --초 · --시작 · --끝을 주지 않는다');
    확장자 = path.extname(원천).slice(1).toLowerCase();
    if (!그림확장자.has(확장자)) throw new 사용오류(`그림은 ${[...그림확장자].join(' · ')} 파일이다`);
    if (확장자 === 'jpeg') 확장자 = 'jpg';
    종류 = '그림'; 뽑은자리 = { 경로: 원천 };
  } else if (원천들[0] === '영상' && 초 != null) {
    if (시작 != null || 끝 != null) throw new 사용오류('영상에서는 --초(한 장)와 --시작 · --끝(소리 구간) 가운데 하나만 준다');
    종류 = '장'; 확장자 = 'png'; 뽑은자리 = { 경로: 원천, 초 };
  } else if (원천들[0] === '영상') {
    if (시작 == null || 끝 == null) throw new 사용오류('영상에서는 --초 <초>(한 장)나 --시작 <초> --끝 <초>(소리 구간)를 준다');
    종류 = '소리'; 확장자 = 'wav'; 뽑은자리 = { 경로: 원천, 시작, 끝 };
  } else {
    if (초 != null) throw new 사용오류('--소리에는 --초 대신 --시작 · --끝을 준다');
    종류 = '소리'; 확장자 = 'wav'; 뽑은자리 = { 경로: 원천, ...(시작 != null ? { 시작 } : {}), ...(끝 != null ? { 끝 } : {}) };
  }
  if ((종류 === '소리') !== (칸 === '말소리')) throw new 사용오류(종류 === '소리' ? `소리는 말소리 칸에 올린다(받은 칸: ${칸})` : '말소리 칸에는 소리를 올린다(--소리, 또는 --영상 --시작 --끝)');
  if (종류 === '장' && 단계 !== '영상에서 뜬 장') throw new 사용오류('영상에서 뜬 장은 「영상에서 뜬 장」 단계다');

  const 창고 = 창고자리(옵션);
  창고준비(창고);
  const 풀기 = 잠그기(창고);
  const 임시 = path.join(창고, `.더하기-${process.pid}-${crypto.randomBytes(4).toString('hex')}.${확장자}`);
  try {
    const 읽음 = 색인읽기(창고);
    if (!읽음.색인) throw new 사용오류(읽음.까닭);
    const 색인 = 읽음.색인;
    if (종류 === '그림') fs.copyFileSync(원천, 임시, fs.constants.COPYFILE_EXCL);
    else if (종류 === '장') fs.writeFileSync(임시, 장뜨기(원천, 초), { flag: 'wx' });
    else 소리자르기(원천, 시작, 끝, 임시);
    const 지문 = sha256파일(임시);
    const 같은 = 색인.줄.find((x) => x.지문 === 지문 && 값맞춤(칸목록, x.칸) === 칸 && 값맞춤(단계목록, x.단계) === 단계);
    if (같은) return { ok: true, 번호: 같은.번호, 있음: true };
    const 번호 = 색인.다음번호;
    const 파일 = `${번호}.${확장자}`;
    const 줄 = {
      번호, 칸, 컨셉, 쪽, 단계, 파일, 지문, 출처, 편표식: 표식, 뽑은자리,
      짝: null, 바뀐것, 등급, 만든것, 흠갈래, 시험용, 올린날: 오늘KST(),
    };
    if (짝번호 != null) {
      const 상대 = 짝확인(색인, 줄, 짝번호);
      줄.짝 = 짝번호;
      상대.짝 = 번호;
    }
    const 놓을 = path.join(창고, 파일);
    if (fs.existsSync(놓을)) throw new 사용오류(`${파일}이(가) 이미 창고에 있다. 색인과 매체가 어긋났다 — 점검을 돌린다`);
    이름바꾸기(임시, 놓을);
    try {
      색인쓰기(창고, { ...색인, 다음번호: 번호 + 1, 줄: [...색인.줄, 줄] });
    } catch (e) {
      try { fs.rmSync(놓을, { force: true }); } catch { /* 걷지 못함 */ }
      throw e;
    }
    return { ok: true, 번호 };
  } finally {
    try { fs.rmSync(임시, { force: true }); } catch { /* 이미 옮김 */ }
    풀기();
  }
}

const 고칠칸 = new Set(['짝', '바뀐것', '등급', '흠', '시험용', '컨셉', '출처']);

/** 고치기 — 짝 · 바뀐것 · 등급 · 흠 · 시험용 · 컨셉 · 출처만 고친다. 「없음」은 짝 · 바뀐것 · 등급 · 흠을 비운다 */
function 고치기(번호값, 옵션 = {}) {
  const 번호 = 번호읽기(번호값);
  const 바꿀 = Object.keys(옵션).filter((k) => k !== '창고');
  const 모름 = 바꿀.filter((k) => !고칠칸.has(k));
  if (모름.length) throw new 사용오류(`고칠 수 없는 칸이다(${모름.join(' · ')}). 고치기는 ${[...고칠칸].join(' · ')}만 고친다`);
  if (!바꿀.length) throw new 사용오류(`고칠 칸을 준다(${[...고칠칸].map((k) => `--${k}`).join(' ')})`);
  const 창고 = 창고자리(옵션);
  if (!fs.existsSync(색인파일(창고))) throw new 사용오류(색인읽기(창고).까닭);
  const 풀기 = 잠그기(창고);
  try {
    const { 색인 } = 열기(옵션);
    const 새줄 = 색인.줄.map((x) => ({ ...x }));
    const 줄 = 새줄.find((x) => x.번호 === 번호);
    if (!줄) throw new 사용오류(`${번호}번이 색인에 없다`);
    const 칸 = 값맞춤(칸목록, 줄.칸), 쪽 = 값맞춤(쪽목록, 줄.쪽);
    const 작업색인 = { ...색인, 줄: 새줄 };
    if ('짝' in 옵션) {
      const 옛짝 = 새줄.find((x) => x.번호 === 줄.짝);
      if (비움(옵션.짝)) {
        if (옛짝 && 옛짝.짝 === 번호) 옛짝.짝 = null;
        줄.짝 = null;
      } else {
        const 짝번호 = 번호읽기(옵션.짝, '--짝');
        const 상대 = 짝확인(작업색인, { 번호, 칸, 쪽 }, 짝번호);
        if (옛짝 && 옛짝 !== 상대 && 옛짝.짝 === 번호) 옛짝.짝 = null;
        줄.짝 = 짝번호;
        상대.짝 = 번호;
      }
    }
    if ('바뀐것' in 옵션) 줄.바뀐것 = 비움(옵션.바뀐것) ? null : (한줄(옵션.바뀐것, '바뀐것', 바뀐것상한) || null);
    if ('등급' in 옵션) {
      if (비움(옵션.등급)) 줄.등급 = null;
      else { const 등급 = 값맞춤(등급목록, 옵션.등급); if (!등급) throw new 사용오류(`모르는 등급이다(${옵션.등급})`); 줄.등급 = 등급; }
    }
    if ('흠' in 옵션) {
      if (비움(옵션.흠)) 줄.흠갈래 = null;
      else {
        const 흠 = 값맞춤(흠목록, 옵션.흠);
        if (!흠) throw new 사용오류(`모르는 흠이다(${옵션.흠}). 흠: ${흠목록.join(' · ')}`);
        if (!(칸 === '말소리' && 쪽 === '나쁨')) throw new 사용오류('흠은 말소리 칸의 나쁜 줄에만 적는다');
        줄.흠갈래 = 흠;
      }
    }
    if ('시험용' in 옵션) 줄.시험용 = 불(옵션.시험용, '시험용');
    if ('컨셉' in 옵션) {
      if (옵션.컨셉 === true || !String(옵션.컨셉 ?? '').trim()) throw new 사용오류('--컨셉에 값을 준다(없으면 공통)');
      줄.컨셉 = 컨셉맞춤(옵션.컨셉);
    }
    if ('출처' in 옵션) {
      if (옵션.출처 === true || !String(옵션.출처 ?? '').trim()) throw new 사용오류('--출처에 값을 준다');
      줄.출처 = 한줄(옵션.출처, '출처', 출처상한);
    }
    색인쓰기(창고, 작업색인);
    return { ok: true, 번호 };
  } finally { 풀기(); }
}

/** 빼기 — 색인에서 빼고 매체와 그 줄(<번호>.json)을 뺀것\으로 옮긴다(지우지 않는다). 그 줄을 가리키던 짝은 비운다 */
function 빼기(번호값, 옵션 = {}) {
  const 번호 = 번호읽기(번호값);
  const 창고 = 창고자리(옵션);
  if (!fs.existsSync(색인파일(창고))) throw new 사용오류(색인읽기(창고).까닭);
  const 풀기 = 잠그기(창고);
  try {
    const { 색인 } = 열기(옵션);
    const 줄 = 색인.줄.find((x) => x.번호 === 번호);
    if (!줄) throw new 사용오류(`${번호}번이 색인에 없다`);
    const 뺀것 = path.join(창고, '뺀것');
    fs.mkdirSync(뺀것, { recursive: true });
    const 빈이름 = (이름) => {
      const 확 = path.extname(이름), 몸 = path.basename(이름, 확);
      for (let k = 1; ; k += 1) { const 후보 = path.join(뺀것, k === 1 ? 이름 : `${몸}_${k}${확}`); if (!fs.existsSync(후보)) return 후보; }
    };
    const 줄파일 = 빈이름(`${번호}.json`);
    fs.writeFileSync(줄파일, `${JSON.stringify({ ...줄, 뺀날: 오늘KST() }, null, 2)}\n`, { flag: 'wx' });
    const 매체 = path.join(창고, 줄.파일);
    const 옮긴곳 = fs.existsSync(매체) ? 빈이름(줄.파일) : null;
    if (옮긴곳) 이름바꾸기(매체, 옮긴곳);
    const 풀린짝 = [];
    const 새줄 = 색인.줄.filter((x) => x.번호 !== 번호).map((x) => {
      if (x.짝 !== 번호) return x;
      풀린짝.push(x.번호);
      return { ...x, 짝: null };
    });
    try { 색인쓰기(창고, { ...색인, 줄: 새줄 }); } catch (e) {
      if (옮긴곳) { try { 이름바꾸기(옮긴곳, 매체); } catch { /* 되돌리지 못함 */ } }
      try { fs.rmSync(줄파일, { force: true }); } catch { /* 걷지 못함 */ }
      throw e;
    }
    return { ok: true, 번호, 매체옮김: Boolean(옮긴곳), 풀린짝 };
  } finally { 풀기(); }
}

/* ── 점검 · 수 ── */

/** 칸 · 단계 · 컨셉마다 수(시험용 뺌). 물을 수 있음 = 그 컨셉과 공통을 합쳐 좋음 셋 · 나쁨 셋 이상 */
function 수세기(색인) {
  const 칸단계 = [];
  for (const 칸 of 칸목록) for (const 단계 of 단계목록) if ((칸 === '말소리') === 소리단계.has(단계)) 칸단계.push({ 칸, 단계 });
  const 빈수 = () => ({ 좋음: 0, 나쁨: { 실제: 0, 만든: 0 } });
  let 꼴틀린줄 = 0;
  const 표 = 칸단계.map((x) => ({ ...x, ...빈수(), 시험용: 0, 컨셉별: new Map() }));
  for (const 줄 of 색인.줄) {
    const 칸 = 값맞춤(칸목록, 줄.칸), 단계 = 값맞춤(단계목록, 줄.단계), 쪽 = 값맞춤(쪽목록, 줄.쪽);
    const 칸줄 = 표.find((x) => x.칸 === 칸 && x.단계 === 단계);
    if (!칸줄 || !쪽) { 꼴틀린줄 += 1; continue; }
    if (줄.시험용 !== false && 줄.시험용 != null) { 칸줄.시험용 += 1; continue; }
    const 컨셉 = 컨셉맞춤(줄.컨셉);
    if (!칸줄.컨셉별.has(컨셉)) 칸줄.컨셉별.set(컨셉, 빈수());
    for (const 셈 of [칸줄, 칸줄.컨셉별.get(컨셉)]) {
      if (쪽 === '좋음') 셈.좋음 += 1; else if (줄.만든것 === true) 셈.나쁨.만든 += 1; else 셈.나쁨.실제 += 1;
    }
  }
  const 나쁨합 = (x) => x.나쁨.실제 + x.나쁨.만든;
  const 칸들 = 표.map((x) => {
    const 공 = x.컨셉별.get(공통) || 빈수();
    const 컨셉 = [...x.컨셉별.entries()].sort(([a], [b]) => (a === 공통 ? -1 : b === 공통 ? 1 : 글비교(a, b))).map(([이름, 셈]) => {
      const 좋 = 셈.좋음 + (이름 === 공통 ? 0 : 공.좋음);
      const 나 = 나쁨합(셈) + (이름 === 공통 ? 0 : 나쁨합(공));
      return { 컨셉: 이름, 좋음: 셈.좋음, 나쁨: { ...셈.나쁨 }, 물을수있음: 좋 >= 3 && 나 >= 3 };
    });
    return { 칸: x.칸, 단계: x.단계, 좋음: x.좋음, 나쁨: { ...x.나쁨 }, 시험용: x.시험용, 물을수있음: 컨셉.some((c) => c.물을수있음), 물을수있는컨셉: 컨셉.filter((c) => c.물을수있음).map((c) => c.컨셉), 컨셉 };
  });
  return { 칸: 칸들, 꼴틀린줄 };
}

/** 점검 → { ok, 창고, 줄수, 열쇠수, 흠: [글], 알림: [글], 칸: 수세기().칸 } (창고가 없거나 깨졌으면 ok: false와 흠 한 줄) */
function 점검(옵션 = {}) {
  const 창고 = 창고자리(옵션);
  const 읽음 = 색인읽기(창고);
  if (!읽음.색인) return { ok: false, 창고, 줄수: 0, 열쇠수: 0, 흠: [읽음.까닭], 알림: [], 칸: [] };
  const 색인 = 읽음.색인;
  const 흠 = [], 알림 = [];
  const 번호들 = new Map(색인.줄.map((x) => [x.번호, x]));
  for (const 줄 of 색인.줄) {
    const 머리 = `${줄.번호}번`;
    const 칸 = 값맞춤(칸목록, 줄.칸), 단계 = 값맞춤(단계목록, 줄.단계), 쪽 = 값맞춤(쪽목록, 줄.쪽);
    if (!칸 || 칸 !== 줄.칸) 흠.push(`${머리}: 모르는 칸이다(${줄.칸})`);
    if (!단계 || 단계 !== 줄.단계) 흠.push(`${머리}: 모르는 단계다(${줄.단계})`);
    if (!쪽 || 쪽 !== 줄.쪽) 흠.push(`${머리}: 모르는 쪽이다(${줄.쪽})`);
    if (칸 && 단계 && (칸 === '말소리') !== 소리단계.has(단계)) 흠.push(`${머리}: ${칸} 칸에 ${단계} 단계가 맞지 않는다`);
    if (줄.흠갈래 != null && 값맞춤(흠목록, 줄.흠갈래) !== 줄.흠갈래) 흠.push(`${머리}: 모르는 흠이다(${줄.흠갈래})`);
    if (줄.등급 != null && 값맞춤(등급목록, 줄.등급) !== 줄.등급) 흠.push(`${머리}: 모르는 등급이다(${줄.등급})`);
    if (typeof 줄.시험용 !== 'boolean') 흠.push(`${머리}: 시험용이 참 · 거짓이 아니다(뽑기는 시험용으로 치고 뺀다)`);
    if (typeof 줄.만든것 !== 'boolean') 흠.push(`${머리}: 만든것이 참 · 거짓이 아니다`);
    if (typeof 줄.편표식 !== 'string' || !/^[0-9a-f]{12}$/.test(줄.편표식)) 흠.push(`${머리}: 편표식이 12자 지문이 아니다(지금 편 빼기가 듣지 않는다)`);
    if (!String(줄.출처 ?? '').trim()) 흠.push(`${머리}: 출처가 없다`);
    if (줄.짝 != null && (!Number.isInteger(줄.짝) || !번호들.has(줄.짝))) 흠.push(`${머리}: 짝 ${줄.짝}번이 색인에 없다`);
    const 파일 = path.join(창고, 줄.파일);
    if (!fs.existsSync(파일)) 흠.push(`${머리}: 파일이 없다(${줄.파일})`);
    else if (sha256파일(파일) !== 줄.지문) 흠.push(`${머리}: 파일의 지문이 색인과 다르다(${줄.파일})`);
  }
  // 열쇠 속에 시험용 줄의 번호가 없어야 한다
  const 시험용번호 = new Set(색인.줄.filter((x) => x.시험용 !== false && x.시험용 != null).map((x) => x.번호));
  const 열쇠폴더 = path.join(창고, '열쇠');
  const 열쇠들 = fs.existsSync(열쇠폴더) ? fs.readdirSync(열쇠폴더).filter((n) => n.endsWith('.json')) : [];
  for (const 이름 of 열쇠들) {
    let 열쇠;
    try { 열쇠 = JSON.parse(fs.readFileSync(path.join(열쇠폴더, 이름), 'utf8')); } catch { 흠.push(`열쇠 ${이름}을(를) 읽지 못했다`); continue; }
    const 쓴 = new Set(Array.isArray(열쇠.쓴번호) ? 열쇠.쓴번호 : []);
    for (const 칸 of Array.isArray(열쇠.칸) ? 열쇠.칸 : []) {
      if (!객체(칸)) continue;
      for (const 묶 of [칸.본보기, 칸.숨은장]) for (const v of Object.values(묶 || {})) 쓴.add(v);
      for (const j of Array.isArray(칸.잴장쪽) ? 칸.잴장쪽 : []) if (객체(j)) 쓴.add(j.번호);   // 되돌려 잰 회차의 잴 장
    }
    const 걸린 = [...쓴].filter((n) => 시험용번호.has(n));
    if (걸린.length) 흠.push(`열쇠 ${이름}에 시험용 줄 ${걸린.join(', ')}번이 있다`);
  }
  // 색인에 없는 파일(끊긴 더하기의 찌꺼기 들)
  const 아는 = new Set(['색인.json', '색인.lock', '열쇠', '되돌려', '뺀것', ...색인.줄.map((x) => x.파일)]);
  const 낯선 = fs.readdirSync(창고).filter((n) => !아는.has(n));
  if (낯선.length) 알림.push(`색인에 없는 파일 ${낯선.length}개: ${낯선.slice(0, 5).join(', ')}${낯선.length > 5 ? ' …' : ''}`);
  const { 칸: 칸들, 꼴틀린줄 } = 수세기(색인);
  if (꼴틀린줄) 알림.push(`칸 · 단계 · 쪽이 맞지 않아 수에서 뺀 줄 ${꼴틀린줄}개`);
  return { ok: !흠.length, 창고, 줄수: 색인.줄.length, 열쇠수: 열쇠들.length, 흠, 알림, 칸: 칸들 };
}

/** 수 → { ok, 칸: [{ 칸, 단계, 좋음, 나쁨: { 실제, 만든 }, 시험용, 물을수있음, 물을수있는컨셉, 컨셉: [...] }] } — 경로 · 출처 · 바뀐것은 담지 않는다 */
function 수(옵션 = {}) {
  const 창고 = 창고자리(옵션);
  const 읽음 = 색인읽기(창고);
  if (!읽음.색인) return { ok: false, 까닭: 읽음.없음 ? '창고가 없다(색인.json이 없다)' : '색인.json이 깨졌다 — 점검을 돌린다' };
  const { 칸 } = 수세기(읽음.색인);
  return { ok: true, 칸 };
}

const 나쁨글 = (n) => `나쁨 ${n.실제 + n.만든}(실제 ${n.실제} · 만든 ${n.만든})`;

/* ── 줄의 상태(장 3부 「줄의 상태와 잇기」 · 기록 「구현이 볼 것 1」) ──
 * tools/컷연속성검사.py의 _견줌열린줄이 같은 규칙을 파이썬으로 한 벌 더 가진다. 규칙을 고치면 두 곳을 함께 고치고 tests/관문본보기.test.js의 본보기 나무 시험을 돌린다.
 *
 * 편의 검수/<관문>_* 폴더를 이름 차례로, 결과.json이 객체로 읽히는 폴더만 읽는다. 감정 자리 컷마다 밑 상태(확인 · 유지 · 기각 · 고쳐짐 · 닫힘)와
 * 덮는 상태(채점 전 · 견줌 파일 없음)를 둔다. 지금 상태 = 덮는 상태가 있으면 그것, 없으면 밑 상태. 폴더마다 차례로:
 *  (1) 실림(견줌실림.json)이 없거나 깨졌는데 결과.json의 「견줌」에 감정 자리 항목이 있거나 「견줌」이 빈 목록이다(워크플로가 검수자 없이 잇기만 한 회차에 두는
 *      「실은 회차」 표식) → 그 결과의 컷별 컷을 모두 견줌 파일 없음으로 덮는다. 겉의 결 항목만 있으면 덮지 않는다.
 *  (2) 감정 자리 칸을 실은 실림이 있고 결과가 다시 회차가 아니다(전체 회차) → 견줌 파일 없음 덮개를 모두 걷는다.
 *  (3) 그 실림의 감정 자리 잴 장 · 이어감 컷 가운데 이 폴더의 견줌결과에 상태가 적히지 않은 컷: 그 실림으로 채점하지 않았으면(실림 지문이 다르거나 없다)
 *      채점 전으로 덮는다. 채점했으면 잴 장은 제 묶음의 두 차림이 모두 받아졌을 때만, 이어감 컷은 그대로 덮개를 걷는다(밑 상태가 드러난다).
 *  (4) 이 폴더의 견줌결과에 감정 자리 줄의 상태가 적혔으면 그 상태가 밑 상태가 되고 덮개를 걷는다(정하기로 적은 줄도 같다).
 */
function 회차자리(폴더) {
  const 절대 = path.resolve(String(폴더));
  const 이름 = path.basename(절대);
  const 위 = path.dirname(절대);
  if (path.basename(위).normalize('NFC') !== '검수') return null;
  const 관문 = 관문목록.find((g) => 이름.normalize('NFC').startsWith(`${g}_`));
  return 관문 ? { 편: path.dirname(위), 관문, 이름 } : null;
}

/** 편의 검수/<관문>_* 폴더 가운데 결과.json이 객체로 읽히는 것, 이름 차례 → [{ 이름, 폴더 }] */
function 회차폴더들(편, 관문) {
  const 검수 = path.join(편, '검수');
  let 이름들 = [];
  try { 이름들 = fs.readdirSync(검수, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; }
  return 이름들.filter((n) => n.normalize('NFC').startsWith(`${관문}_`)).sort(글비교)
    .map((이름) => ({ 이름, 폴더: path.join(검수, 이름) }))
    .filter((x) => { const r = json읽기(path.join(x.폴더, '결과.json')); return r.있음 && !r.깨짐 && 객체(r.값); });
}

function 견줌파일읽기(폴더) {
  const 결과 = json읽기(path.join(폴더, '결과.json'));
  if (!결과.있음 || 결과.깨짐 || !객체(결과.값)) return null;
  const 실림 = json읽기(path.join(폴더, '견줌실림.json'));
  const 실림값 = 실림.있음 && !실림.깨짐 && 객체(실림.값) ? 실림.값 : null;
  const 견결 = json읽기(path.join(폴더, '견줌결과.json'));
  const 견결값 = 견결.있음 && !견결.깨짐 && 객체(견결.값) ? 견결.값 : null;
  return {
    결과: 결과.값,
    실림: 실림값,
    실림지문: 실림값 ? 실림글지문(실림.글) : null,
    견줌결과: 견결값,
    흔적: 실림.있음 || 견결.있음 || Array.isArray(결과.값.견줌),
  };
}

const 감정인가 = (칸) => 붙임(칸) === 붙임(감정칸);
const 온가린쪽 = (g) => Array.isArray(g) && g.length >= 2 && g.every((v) => 가린쪽값.has(v));
const 차림수읽기 = (k) => { const n = 정수(k && k.차림수); return n != null && n >= 1 ? n : 2; };

/** 그 칸 · 묶음의 차림 1..차림수가 견줌결과의 「묶음」에 모두 받음: true로 적혔나 */
function 두차림받음(견줌결과, 칸, 묶음, 차림수) {
  if (묶음 == null || !견줌결과 || !Array.isArray(견줌결과.묶음)) return false;
  for (let c = 1; c <= 차림수; c += 1) {
    const ok = 견줌결과.묶음.some((m) => 객체(m) && 붙임(m.칸) === 붙임(칸) && 정수(m.묶음) === 묶음 && 차림글(m.차림) === String(c) && m.받음 === true);
    if (!ok) return false;
  }
  return true;
}

/**
 * 회차들([{ 이름, 폴더 }], 이름 차례)을 읽어 감정 자리 컷의 상태를 낸다.
 * → { 상태: Map<컷, { S, S줄, S폴더, O, O폴더 }>, 기록: [{ 폴더, 칸키, 컷, 줄, 채점됨 }], 회차: [이름], 견줌있음 }
 */
function 줄상태읽기(회차들) {
  const 상태 = new Map();
  const 기록 = [];
  const 회차 = [];
  let 견줌있음 = false;
  const 자리 = (c) => { if (!상태.has(c)) 상태.set(c, { S: null, S줄: null, S폴더: null, O: null, O폴더: null }); return 상태.get(c); };
  for (const { 이름, 폴더 } of 회차들) {
    const f = 견줌파일읽기(폴더);
    if (!f) continue;
    회차.push(이름);
    if (f.흔적) 견줌있음 = true;
    const 감정칸들 = f.실림 && Array.isArray(f.실림.칸) ? f.실림.칸.filter((k) => 객체(k) && 감정인가(k.칸)) : [];
    const 채점됨 = !!(f.견줌결과 && f.실림지문 && typeof f.견줌결과.실림지문 === 'string' && f.견줌결과.실림지문 === f.실림지문);
    const 결과줄 = f.견줌결과 && Array.isArray(f.견줌결과.줄) ? f.견줌결과.줄.filter(객체) : [];
    const 적힌 = new Map();
    for (const z of 결과줄) {
      if (!감정인가(z.칸)) continue;
      const c = 컷글(z.컷);
      if (c && 상태목록.includes(z.상태)) 적힌.set(c, z);
    }
    // (1) 결과에 견줌 칸(감정 자리 항목, 또는 검수자 없이 잇기만 한 회차의 빈 목록)이 있는데 실림이 없다
    const 견줌칸있음 = Array.isArray(f.결과.견줌) && (f.결과.견줌.length === 0 || f.결과.견줌.some((x) => 객체(x) && 감정인가(x.칸)));
    if (!f.실림 && 견줌칸있음) {
      for (const x of Array.isArray(f.결과.컷별) ? f.결과.컷별 : []) {
        if (객체(x) && x.cut) { const c = 컷글(x.cut); if (c) { const s = 자리(c); s.O = '견줌 파일 없음'; s.O폴더 = 이름; } }
      }
    }
    // (2) 견줌을 실은 전체 회차
    if (감정칸들.length && f.결과.다시 !== true) for (const s of 상태.values()) if (s.O === '견줌 파일 없음') { s.O = null; s.O폴더 = null; }
    // (3) 실렸는데 상태가 적히지 않은 컷
    for (const k of 감정칸들) {
      const 차림수 = 차림수읽기(k);
      for (const j of Array.isArray(k.잴장) ? k.잴장 : []) {
        if (!객체(j)) continue;
        const c = 컷글(j.컷);
        if (!c || 적힌.has(c)) continue;
        const s = 자리(c);
        if (!채점됨) { s.O = '채점 전'; s.O폴더 = 이름; } else if (두차림받음(f.견줌결과, k.칸, 정수(j.묶음), 차림수)) { s.O = null; s.O폴더 = null; }
      }
      for (const j of Array.isArray(k.이어감) ? k.이어감 : []) {
        if (!객체(j)) continue;
        const c = 컷글(j.컷);
        if (!c || 적힌.has(c)) continue;
        const s = 자리(c);
        if (!채점됨) { s.O = '채점 전'; s.O폴더 = 이름; } else { s.O = null; s.O폴더 = null; }
      }
    }
    // (4) 적힌 줄
    for (const [c, z] of 적힌) { const s = 자리(c); s.S = z.상태; s.S줄 = z; s.S폴더 = 이름; s.O = null; s.O폴더 = null; }
    for (const z of 결과줄) { const c = 컷글(z.컷); if (c) 기록.push({ 폴더: 이름, 칸키: 붙임(z.칸), 컷: c, 줄: z, 채점됨 }); }
  }
  return { 상태, 기록, 회차, 견줌있음 };
}

/** 상태 읽은 것 → 열린줄의 줄 · 열린컷 · 가린장(표컷을 주면 그 컷만, 그 차례로) */
function 열린것짓기(읽음, 표컷 = null) {
  let 차례 = [...읽음.상태.entries()];
  if (표컷) {
    const 자리 = new Map(표컷.map((c, i) => [c, i]));
    차례 = 차례.filter(([c]) => 자리.has(c)).sort(([a], [b]) => 자리.get(a) - 자리.get(b));
  }
  const 줄 = [], 열린컷 = [];
  for (const [c, s] of 차례) {
    const 지금 = s.O || s.S;
    if (!지금) continue;
    const 이름 = `견줌-${칸이름(감정칸)}-${c}`;
    const 열림 = 열린상태.has(지금);
    const 항목 = { 이름, 칸: 감정칸, 컷: c, 상태: 지금, 열림, 폴더: s.O ? s.O폴더 : s.S폴더 };
    if (!s.O && s.S줄 && typeof s.S줄.붙임 === 'string' && s.S줄.붙임) 항목.붙임 = s.S줄.붙임;
    줄.push(항목);
    if (열림) 열린컷.push({ 컷: c, 까닭: 지금, 줄: [이름] });
  }
  const 가린장 = {};
  for (const r of [...읽음.기록].reverse()) {
    if (!r.채점됨 || !온가린쪽(r.줄.가린쪽)) continue;
    const 칸 = 값맞춤(칸목록, r.줄.칸) || String(r.줄.칸 ?? '').trim();
    if (!가린장[칸]) 가린장[칸] = {};
    if (!가린장[칸][r.컷]) 가린장[칸][r.컷] = [];
    가린장[칸][r.컷].push({ 지문: r.줄.장지문 ?? null, 가린쪽: [...r.줄.가린쪽], 상태: 상태목록.includes(r.줄.상태) ? r.줄.상태 : null, 폴더: r.폴더 });
  }
  return { 줄, 열린컷, 가린장 };
}

function 컷표컷읽기(파일) {
  const r = json읽기(파일);
  if (!r.있음) return { 까닭: `컷표를 읽지 못했다: ${파일}` };
  if (r.깨짐 || !객체(r.값) || !Array.isArray(r.값.detail)) return { 까닭: `컷표의 꼴이 다르다(detail 목록이 없다): ${파일}` };
  return { 컷: [...new Set(r.값.detail.filter(객체).map((d) => 컷글(d.cut)).filter(Boolean))] };
}

/**
 * 열린줄 — 편의 감정 자리 견줌 줄의 지금 상태. 던지지 않는다.
 * → { ok: true, 관문, 회차, 줄, 열린컷, 가린장, 견줌있음 } | { ok: false, 까닭 }
 */
function 열린줄({ 편, 관문, 컷표 } = {}) {
  try {
    if (!편) return { ok: false, 까닭: '편 폴더를 준다' };
    const 관문값 = 관문목록.find((g) => g === 붙임(관문));
    if (!관문값) return { ok: false, 까닭: `--관문은 ${관문목록.join(' · ')} 가운데 하나다` };
    const 편폴더 = path.resolve(String(편));
    if (!폴더인가(편폴더)) return { ok: false, 까닭: `편 폴더가 없다: ${편폴더}` };
    let 표컷 = null;
    const 표파일 = 컷표 ? path.resolve(String(컷표)) : path.join(편폴더, '컷표.json');
    if (컷표 || 파일인가(표파일)) {
      const t = 컷표컷읽기(표파일);
      if (t.까닭) return { ok: false, 까닭: t.까닭 };
      표컷 = t.컷;
    }
    const 읽음 = 줄상태읽기(회차폴더들(편폴더, 관문값));
    return { ok: true, 관문: 관문값, 회차: 읽음.회차, ...열린것짓기(읽음, 표컷), 견줌있음: 읽음.견줌있음 };
  } catch (e) {
    return { ok: false, 까닭: `열린줄이 멈췄다: ${e.message}` };
  }
}

/* ── 채점 ── */

const 답줄꼴 = /^\s*(?:[-*•]\s*)?장\s*0*(\d{1,3})(?:\.png)?\s*[:：]\s*([^|｜]*?)\s*(?:[|｜]\s*(.*?))?\s*$/;

/**
 * 답 파일 글 → { 받음: true, 쪽: Map<장 이름, 'ㄱ'|'ㄴ'|'모름'> } | { 받음: false, 갈래: '꼴 깨짐' | '숨은 장 틀림' }
 * 첫 줄(빈 줄 빼고)은 ㄱ과 ㄴ의 차이 한 줄이고 그 아래는 모두 장 줄이다. 장 줄의 빈칸 · 전각 쌍점 · 전각 세로줄 · 앞의 목록 표시는 너그럽게,
 * 쪽 글자는 ㄱ(U+3131) · ㄴ(U+3134) · 「가를 수 없음」만 받는다. 물은 장과 답한 장이 같아야 하고 한 장에 두 번 답하면 꼴 깨짐이다.
 */
function 답풀기(글, 물은장, 좋은쪽) {
  const 깨짐 = { 받음: false, 갈래: '꼴 깨짐' };
  const 줄들 = String(글).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).filter((l) => l.trim());
  if (줄들.length < 2 || 답줄꼴.test(줄들[0])) return 깨짐;
  const 쪽 = new Map();
  for (const l of 줄들.slice(1)) {
    const m = 답줄꼴.exec(l);
    if (!m) return 깨짐;
    const 이름 = 장이름(Number(m[1]) - 1);
    if (쪽.has(이름)) return 깨짐;
    const s = m[2].replace(/\s+/g, '');
    const v = s === 'ㄱ' ? 'ㄱ' : s === 'ㄴ' ? 'ㄴ' : s === '가를수없음' ? '모름' : null;
    if (!v) return 깨짐;
    쪽.set(이름, v);
  }
  const 물은 = new Set(물은장.map((x) => x.이름));
  if (쪽.size !== 물은.size || [...쪽.keys()].some((k) => !물은.has(k))) return 깨짐;
  const 나쁜쪽 = 좋은쪽 === 'ㄱ' ? 'ㄴ' : 'ㄱ';
  for (const x of 물은장) {
    if (!x.숨은장) continue;
    if (쪽.get(x.이름) !== (x.숨은장 === '좋음' ? 좋은쪽 : 나쁜쪽)) return { 받음: false, 갈래: '숨은 장 틀림' };
  }
  return { 받음: true, 쪽 };
}

const 답파일꼴 = /^메모\/견줌_[^/\\]+_[0-9]+_[0-9]+\.txt$/;

/** 가린쪽 → 갈래: 둘다나쁨 · 둘다좋음 · 갈림 · 한차림 · 믿을수없음 */
function 가린갈래(가린쪽) {
  const 받은 = 가린쪽.filter((v) => v != null);
  if (!받은.length) return '믿을수없음';
  if (받은.length < 가린쪽.length) return '한차림';
  if (받은.every((v) => v === 쪽말.나쁨)) return '둘다나쁨';
  if (받은.every((v) => v === 쪽말.좋음)) return '둘다좋음';
  return '갈림';
}

const 옮길칸 = ['고칠곳', '고칠법', '본것'];
const 칸옮김 = (z) => Object.fromEntries(옮길칸.filter((k) => z && typeof z[k] === 'string' && z[k]).map((k) => [k, z[k]]));

/** 다시 물은 감정 자리 장의 상태(장 3부 「닫히는 길」). 앞 = 앞 회차까지의 밑 상태와 그 줄 → { 상태, 붙임, 옮김, 못가림 } */
function 감정판정(갈래, 앞상태, 앞줄) {
  if (갈래 === '둘다나쁨') return 앞상태 === '유지' ? { 상태: '유지', 붙임: null, 옮김: 칸옮김(앞줄) } : { 상태: '확인', 붙임: null };
  if (갈래 === '둘다좋음') {
    if (앞상태 === '확인') return { 상태: '닫힘', 붙임: null };
    if (앞상태 === '유지') return { 상태: '유지', 붙임: 보임붙임, 옮김: 칸옮김(앞줄) };
    return { 상태: null, 붙임: null };
  }
  return { 상태: null, 붙임: null, 못가림: 앞상태 === '확인' || 앞상태 === '유지' };
}

/** 채점 — 던지는 것은 사용오류(끝 코드 1)뿐이다. → { 코드, 글: [줄], 결과? } */
function 채점({ 출력, 창고: 창고인자 } = {}) {
  if (!출력) throw new 사용오류('채점 <검수 폴더>');
  const 폴더 = path.resolve(String(출력));
  if (!폴더인가(폴더)) throw new 사용오류(`검수 폴더가 없다: ${폴더}`);
  const 실림읽음 = json읽기(path.join(폴더, '견줌실림.json'));
  if (!실림읽음.있음) return { 코드: 0, 글: ['실린 것이 없다 — 이 회차는 견줌을 싣지 않았다(견줌실림.json이 없다). 아무것도 쓰지 않았다'] };
  if (실림읽음.깨짐 || !객체(실림읽음.값) || !Array.isArray(실림읽음.값.칸)) throw new 사용오류('견줌실림.json이 깨졌다 — 아무것도 쓰지 않았다');
  const 실림 = 실림읽음.값;
  const 실림지문 = 실림글지문(실림읽음.글);
  const 창고 = 창고자리({ 창고: 창고인자 });
  const 열쇠읽음 = json읽기(path.join(창고, '열쇠', `${실림지문}.json`));
  const 열쇠 = 열쇠읽음.있음 && !열쇠읽음.깨짐 && 객체(열쇠읽음.값) && 열쇠읽음.값.실림지문 === 실림지문 && Array.isArray(열쇠읽음.값.칸) ? 열쇠읽음.값 : null;
  if (!열쇠) {
    return { 코드: 2, 글: [`열쇠가 없다(${열쇠읽음.있음 ? '창고의 열쇠 파일이 깨졌거나 이 실림의 것이 아니다' : '창고에 이 실림의 열쇠가 없다'}) — 견줌 판을 뜬 사본(검수 세션의 창고)에서 채점하거나, 검수 세션이 그 장을 열어 정하기로 컷마다 정한다. 아무것도 쓰지 않았다`] };
  }
  const 되돌려 = 열쇠.되돌려 === true;
  if (되돌려 && 검수아래(폴더)) throw new 사용오류('되돌려 잰 회차를 편 폴더의 검수/ 아래에서 채점하지 않는다(내기 관문이 검수/굽기전_*를 모두 읽는다) — 아무것도 쓰지 않았다');
  const 기존읽음 = json읽기(path.join(폴더, '견줌결과.json'));
  if (기존읽음.있음 && (기존읽음.깨짐 || !객체(기존읽음.값))) throw new 사용오류('견줌결과.json이 깨졌다 — 정하기가 적은 줄을 잃지 않게 덮지 않는다. 파일을 고치거나 옮긴 뒤 다시 채점한다');
  const 기존 = 기존읽음.있음 ? 기존읽음.값 : null;

  // 물음 — 열쇠의 칸 · 차림 · 묶음마다 답 파일 하나
  const 물음 = [];
  for (const k of 열쇠.칸) {
    if (!객체(k)) continue;
    for (const c of Array.isArray(k.차림) ? k.차림 : []) {
      for (const b of Array.isArray(c && c.묶음) ? c.묶음 : []) {
        if (!객체(b) || !답파일꼴.test(String(b.답파일 || ''))) continue;
        물음.push({ 칸키: 붙임(k.칸), 칸: k.칸, 차림: 차림글(c.차림), 좋은쪽: c.좋은쪽, 묶음: 정수(b.묶음), 답파일: b.답파일, 장: Array.isArray(b.장) ? b.장.filter(객체) : [] });
      }
    }
  }
  const 답자리 = (q) => path.join(폴더, ...q.답파일.split('/'));
  if (물음.length && !물음.some((q) => 파일인가(답자리(q)))) {
    return { 코드: 2, 글: ['답 파일이 하나도 없다(메모/견줌_*.txt) — 메모는 올라가지 않으니 검수가 돈 사본에서 채점한다. 메모를 잃었으면 검수 세션이 그 장을 열어 정하기로 컷마다 정하거나 다시 검수한다. 아무것도 쓰지 않았다'] };
  }
  const 답 = new Map();   // `${칸키}|${차림}|${묶음}` → 푼 답
  for (const q of 물음) {
    let 답글 = null;
    try { 답글 = fs.readFileSync(답자리(q), 'utf8'); } catch { 답글 = null; }
    const 풀 = 답글 == null ? { 받음: false, 갈래: '답 없음' } : (q.좋은쪽 === 'ㄱ' || q.좋은쪽 === 'ㄴ' ? 답풀기(답글, q.장, q.좋은쪽) : { 받음: false, 갈래: '꼴 깨짐' });
    답.set(`${q.칸키}|${q.차림}|${q.묶음}`, { ...풀, q });
  }
  const 묶음기록 = 물음.map((q) => { const a = 답.get(`${q.칸키}|${q.차림}|${q.묶음}`); return { 칸: q.칸, 묶음: q.묶음, 차림: q.차림, 받음: a.받음, 버린갈래: a.받음 ? null : a.갈래 }; });
  // 칸 차례는 열쇠 차례로 둔다(같은 칸 안에서 묶음 · 차림 차례)
  const 칸차례 = 열쇠.칸.filter(객체).map((k) => 붙임(k.칸));
  묶음기록.sort((a, b) => (칸차례.indexOf(붙임(a.칸)) - 칸차례.indexOf(붙임(b.칸))) || (a.묶음 - b.묶음) || 글비교(a.차림, b.차림));

  // 잴 장마다 두 차림이 가린 쪽
  const 장들 = [];   // { 칸, 단계, 칸키, 컷, 지문, 묶음, 가린쪽, 갈래 }
  const 글 = [];
  for (const k of 실림.칸) {
    if (!객체(k)) continue;
    const 열쇠칸 = 열쇠.칸.find((x) => 객체(x) && 붙임(x.칸) === 붙임(k.칸));
    const 잴장 = Array.isArray(k.잴장) ? k.잴장.filter(객체) : [];
    if (!열쇠칸) { if (잴장.length) 글.push(`알림: ${k.칸} 칸이 열쇠에 없어 채점하지 못했다(실림과 열쇠가 맞지 않는다)`); continue; }
    const 차림목록 = (Array.isArray(열쇠칸.차림) ? 열쇠칸.차림 : []).map((c) => 차림글(c && c.차림));
    for (const j of 잴장) {
      const 컷 = 컷글(j.컷);
      const 묶음 = 정수(j.묶음);
      const 가린쪽 = 차림목록.map((c) => {
        const a = 답.get(`${붙임(k.칸)}|${c}|${묶음}`);
        if (!a || !a.받음) return null;
        const 장 = a.q.장.find((x) => 컷글(x.컷) === 컷 && !x.숨은장);
        const v = 장 ? a.쪽.get(장.이름) : null;
        if (!v) return null;
        return v === '모름' ? 쪽말.모름 : v === a.q.좋은쪽 ? 쪽말.좋음 : 쪽말.나쁨;
      });
      장들.push({ 칸: 값맞춤(칸목록, k.칸) || String(k.칸), 단계: k.단계, 칸키: 붙임(k.칸), 컷, 지문: j.지문 ?? null, 묶음, 가린쪽, 갈래: 가린갈래(가린쪽) });
    }
  }

  if (되돌려) return 되돌려채점(폴더, 실림지문, 열쇠, 묶음기록, 장들, 글);

  // 앞 상태 — 같은 편 같은 관문의 앞 회차들(이 폴더 이름보다 앞)
  const 자리 = 회차자리(폴더);
  const 앞읽음 = 자리 ? 줄상태읽기(회차폴더들(자리.편, 자리.관문).filter((x) => 글비교(x.이름, 자리.이름) < 0)) : 줄상태읽기([]);
  const 줄 = [], 못가린줄 = [], P2 = [], 참고 = [], 믿을수없음 = [], 확인 = [];
  for (const x of 장들) {
    const 이름 = `견줌-${칸이름(x.칸)}-${x.컷}`;
    const 항목 = { 이름, 칸: x.칸, 컷: x.컷, 장지문: x.지문, 가린쪽: x.가린쪽, 상태: null, 붙임: null };
    if (x.갈래 === '한차림' || x.갈래 === '갈림') 참고.push(x);
    if (x.갈래 === '믿을수없음') 믿을수없음.push(x);
    if (x.칸키 === 붙임(감정칸)) {
      const 앞 = 앞읽음.상태.get(x.컷);
      const 판 = 감정판정(x.갈래, 앞 ? 앞.S : null, 앞 ? 앞.S줄 : null);
      항목.상태 = 판.상태;
      항목.붙임 = 판.붙임;
      Object.assign(항목, 판.옮김 || {});
      if (판.못가림) 못가린줄.push(이름);
      if (판.상태 === '확인') 확인.push(x);
    } else if (x.갈래 === '둘다나쁨') P2.push(x);
    줄.push(항목);
  }
  // 이어감 — 그 지문에 내려진 가장 나중 판정을 앞 회차에서 찾아 잇는다(기록 「구현이 볼 것 4 (마)」)
  for (const k of 실림.칸) {
    if (!객체(k) || !감정인가(k.칸)) continue;
    for (const j of Array.isArray(k.이어감) ? k.이어감.filter(객체) : []) {
      const 컷 = 컷글(j.컷);
      if (!컷 || 줄.some((z) => z.컷 === 컷 && 감정인가(z.칸))) continue;
      const 지문 = j.지문 ?? null;
      const R = [...앞읽음.기록].reverse().find((r) => r.칸키 === 붙임(감정칸) && r.컷 === 컷 && r.줄.장지문 === 지문 && (상태목록.includes(r.줄.상태) || 온가린쪽(r.줄.가린쪽)));
      if (!R) { 글.push(`알림: 이어간 컷 ${컷}의 그 장에 내려진 앞 판정을 찾지 못했다 — 상태를 그대로 둔다`); continue; }
      const 앞 = 앞읽음.상태.get(컷);
      const 앞상태 = 앞 ? 앞.S : null;
      let 판;
      if (상태목록.includes(R.줄.상태)) 판 = { 상태: R.줄.상태, 붙임: typeof R.줄.붙임 === 'string' && R.줄.붙임 ? R.줄.붙임 : null, 옮김: 칸옮김(R.줄) };
      else 판 = 감정판정(가린갈래(R.줄.가린쪽), 앞상태, 앞 ? 앞.S줄 : null);
      if (!판.상태 || (판.상태 === 앞상태 && (판.붙임 || null) === ((앞 && 앞.S줄 && 앞.S줄.붙임) || null))) continue;
      줄.push({ 이름: `견줌-${칸이름(감정칸)}-${컷}`, 칸: 감정칸, 컷, 장지문: 지문, 가린쪽: [], 상태: 판.상태, 붙임: 판.붙임 || null, ...(판.옮김 || {}) });
      글.push(`이어간 컷 ${컷}: 그 장의 앞 판정(${판.상태}${판.붙임 ? ` · ${판.붙임}` : ''})을 이어 적었다`);
      if (판.상태 === '확인') 확인.push({ 컷, 칸: 감정칸, 이어감: true });
    }
  }
  // 다시 돌려도 정하기가 적은 줄(정한때)은 지우지 않는다 — 상태 · 고칠 곳 · 고칠 법 · 본 것은 정하기의 값, 장 지문과 가린 쪽은 이번 채점의 값
  const 정한 = 기존 && Array.isArray(기존.줄) ? 기존.줄.filter((z) => 객체(z) && typeof z.정한때 === 'string' && z.정한때) : [];
  for (const z of 정한) {
    const i = 줄.findIndex((x) => x.이름 === z.이름);
    const 정 = { 상태: z.상태, 붙임: z.붙임 ?? null, ...칸옮김(z), 정한때: z.정한때, ...(z.정한길 ? { 정한길: z.정한길 } : {}) };
    if (i >= 0) {
      const 새 = { 이름: 줄[i].이름, 칸: 줄[i].칸, 컷: 줄[i].컷, 장지문: 줄[i].장지문, 가린쪽: 줄[i].가린쪽, ...정 };
      줄[i] = 새;
      const m = 못가린줄.indexOf(z.이름);
      if (m >= 0) 못가린줄.splice(m, 1);
    } else 줄.push(z);
  }
  const 결과 = { 판: 1, 실림지문, 묶음: 묶음기록, 줄, 못가린줄 };
  통째쓰기(path.join(폴더, '견줌결과.json'), `${JSON.stringify(결과, null, 1)}\n`);

  // 화면 — 칸마다 받은 차림, 확인 줄의 장(검수 세션이 열어 정하기로 유지나 기각을 적는다)
  const 끝글 = [];
  for (const 칸키 of [...new Set(묶음기록.map((m) => 붙임(m.칸)))]) {
    const ms = 묶음기록.filter((m) => 붙임(m.칸) === 칸키);
    const 버림 = {};
    for (const m of ms) if (!m.받음) 버림[m.버린갈래] = (버림[m.버린갈래] || 0) + 1;
    끝글.push(`채점했다: ${ms[0].칸} — 차림 받음 ${ms.filter((m) => m.받음).length}/${ms.length}${Object.keys(버림).length ? `(버림: ${Object.entries(버림).map(([g, n]) => `${g} ${n}`).join(' · ')})` : ''}`);
  }
  const 판폴더 = typeof 열쇠.판폴더 === 'string' && 열쇠.판폴더 ? 열쇠.판폴더 : null;
  for (const x of 확인) {
    if (x.이어감) { 끝글.push(`확인 ${x.컷}(이어간 장) — 앞 회차에서 그 장을 가린 판을 열어 본다`); continue; }
    const 자리들 = [];
    for (const q of 물음.filter((q) => q.칸키 === x.칸키 && q.묶음 === x.묶음)) {
      const 장 = q.장.find((s) => 컷글(s.컷) === x.컷 && !s.숨은장);
      if (!장) continue;
      const 묶음폴더 = 판폴더 ? path.join(판폴더, 칸이름(x.칸), q.차림, String(q.묶음)) : `${칸이름(x.칸)}/${q.차림}/${q.묶음}`;
      자리들.push(`${path.join(묶음폴더, 장.이름)}(견준 두 장은 같은 폴더의 ㄱ.png · ㄴ.png, 까닭은 ${q.답파일})`);
    }
    끝글.push(`확인 ${x.컷} — ${자리들.join(' / ')}`);
  }
  if (확인.length) 끝글.push(`확인 ${확인.length}줄은 검수 세션이 그 장과 견준 두 장, 메모의 까닭을 열어 보고 node tools/관문본보기.js 정하기 ${폴더} <줄 이름> 유지|기각으로 정한다(유지에는 --고칠곳 · --고칠법 · --본것).`);
  if (못가린줄.length) 끝글.push(`다시 물었으나 못 가린 줄(앞 상태 그대로): ${못가린줄.join(' · ')}`);
  if (P2.length) 끝글.push(`겉의 결 고칠 목록(P2): ${P2.map((x) => x.컷).join(' · ')}`);
  끝글.push(`견줌결과.json을 썼다: ${path.join(폴더, '견줌결과.json')}`);
  const 보고 = 견줌보고쓰기(폴더);
  끝글.push(보고.씀 ? `보고.md의 견줌 절과 맨 위 한 줄을 고쳤다 — ${보고.맨위}` : '보고.md가 없어 견줌 절은 쓰지 않았다');
  return { 코드: 0, 글: [...끝글, ...글], 결과 };
}

/** 되돌려 잰 회차의 채점 — 줄의 상태를 만들지 않고 잴 장마다 쪽 · 가린 쪽 · 받음만 적는다 */
function 되돌려채점(폴더, 실림지문, 열쇠, 묶음기록, 장들, 앞글) {
  const 쪽표 = new Map();
  for (const k of 열쇠.칸) if (객체(k)) for (const j of Array.isArray(k.잴장쪽) ? k.잴장쪽 : []) if (객체(j)) 쪽표.set(`${붙임(k.칸)}|${컷글(j.컷)}`, j.쪽);
  const 잴장 = 장들.map((x) => ({ 칸: x.칸, 단계: x.단계, 컷: x.컷, 쪽: 쪽표.get(`${x.칸키}|${x.컷}`) ?? null, 가린쪽: x.가린쪽, 받음: x.가린쪽.length > 0 && x.가린쪽.every((v) => v != null) }));
  const 결과 = { 판: 1, 실림지문, 되돌려: true, 돌림: 정수(열쇠.돌림), 묶음: 묶음기록, 잴장 };
  통째쓰기(path.join(폴더, '견줌결과.json'), `${JSON.stringify(결과, null, 1)}\n`);
  const 셈 = 되돌려모으기([결과]);
  return { 코드: 0, 글: [...셈.칸.map(되돌려줄글), `견줌결과.json을 썼다: ${path.join(폴더, '견줌결과.json')}`, ...앞글], 결과 };
}

/** 되돌려 잰 견줌결과들 → { 회차수, 칸: [{ 칸, 단계, 지적본: { 수, 둘다나쁨 }, 만족사례: { 수, 둘다나쁨 }, 버린차림: { 꼴깨짐, 숨은장틀림, 답없음 }, 갈림 }] } */
function 되돌려모으기(결과들) {
  const 표 = new Map();
  const 칸자리 = (칸, 단계) => {
    const k = `${칸}|${단계}`;
    if (!표.has(k)) 표.set(k, { 칸, 단계, 지적본: { 수: 0, 둘다나쁨: 0 }, 만족사례: { 수: 0, 둘다나쁨: 0 }, 버린차림: { 꼴깨짐: 0, 숨은장틀림: 0, 답없음: 0 }, 갈림: 0 });
    return 표.get(k);
  };
  for (const r of 결과들) {
    const 칸단계 = new Map();
    for (const j of Array.isArray(r.잴장) ? r.잴장.filter(객체) : []) {
      const 칸 = 값맞춤(칸목록, j.칸) || String(j.칸 ?? ''), 단계 = String(j.단계 ?? '');
      칸단계.set(붙임(칸), 단계);
      const s = 칸자리(칸, 단계);
      const 가린 = Array.isArray(j.가린쪽) ? j.가린쪽 : [];
      const 갈래 = 가린.length ? 가린갈래(가린) : '믿을수없음';
      const 묶 = j.쪽 === '나쁨' ? s.지적본 : j.쪽 === '좋음' ? s.만족사례 : null;
      if (묶) { 묶.수 += 1; if (갈래 === '둘다나쁨') 묶.둘다나쁨 += 1; }
      if (갈래 === '갈림') s.갈림 += 1;
    }
    for (const m of Array.isArray(r.묶음) ? r.묶음.filter(객체) : []) {
      if (m.받음 === true) continue;
      const 칸 = 값맞춤(칸목록, m.칸) || String(m.칸 ?? '');
      const s = 칸자리(칸, 칸단계.get(붙임(칸)) ?? '');
      const 열쇠 = m.버린갈래 === '꼴 깨짐' ? '꼴깨짐' : m.버린갈래 === '숨은 장 틀림' ? '숨은장틀림' : '답없음';
      s.버린차림[열쇠] += 1;
    }
  }
  return { 회차수: 결과들.length, 칸: [...표.values()] };
}

const 몫글 = (k, n) => (n ? `${k}(${Math.round((k / n) * 100)}%)` : `${k}`);
const 되돌려줄글 = (x) => `${x.칸} · ${x.단계}: 지적본 ${x.지적본.수} 가운데 둘 다 나쁜 쪽 ${몫글(x.지적본.둘다나쁨, x.지적본.수)} · 만족 사례 ${x.만족사례.수} 가운데 둘 다 나쁜 쪽 ${몫글(x.만족사례.둘다나쁨, x.만족사례.수)} · 버린 차림(꼴 깨짐 ${x.버린차림.꼴깨짐} · 숨은 장 틀림 ${x.버린차림.숨은장틀림} · 답 없음 ${x.버린차림.답없음}) · 갈림 ${x.갈림}`;

/** 되돌려셈 — 되돌려 잰 여러 회차의 견줌결과를 칸 · 단계마다 합친다(같은 실림 지문은 한 번만). 경로 · 번호 · 출처는 내지 않는다 */
function 되돌려셈(폴더들 = []) {
  if (!폴더들.length) throw new 사용오류('되돌려셈 <폴더> [<폴더>…]');
  const 결과들 = [], 본지문 = new Set();
  let 건넌 = 0, 겹침 = 0;
  for (const p of 폴더들) {
    const r = json읽기(path.join(path.resolve(String(p)), '견줌결과.json'));
    if (!r.있음 || r.깨짐 || !객체(r.값) || r.값.되돌려 !== true) { 건넌 += 1; continue; }
    if (typeof r.값.실림지문 === 'string' && 본지문.has(r.값.실림지문)) { 겹침 += 1; continue; }
    if (typeof r.값.실림지문 === 'string') 본지문.add(r.값.실림지문);
    결과들.push(r.값);
  }
  return { ...되돌려모으기(결과들), 건넌, 겹침 };
}

/* ── 보고.md의 견줌 절(마감귀 · 싣기의 표식 방식과 나란히 — 서로의 절과 워크플로가 쓴 글을 건드리지 않는다) ── */

const 칸글 = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');

function 견줌절글(결과) {
  const 줄들 = [견줌절시작, '## 견줌', ''];
  const 묶음 = Array.isArray(결과.묶음) ? 결과.묶음.filter(객체) : [];
  const 채점함 = typeof 결과.실림지문 === 'string' && 결과.실림지문;
  if (채점함) {
    const 칸들 = [...new Set(묶음.map((m) => String(m.칸)))];
    const 조각 = 칸들.map((칸) => {
      const ms = 묶음.filter((m) => String(m.칸) === 칸);
      const 버림 = {};
      for (const m of ms) if (m.받음 !== true) 버림[m.버린갈래 || '답 없음'] = (버림[m.버린갈래 || '답 없음'] || 0) + 1;
      return `${칸} 차림 받음 ${ms.filter((m) => m.받음 === true).length}/${ms.length}${Object.keys(버림).length ? `(버림: ${Object.entries(버림).map(([g, n]) => `${g} ${n}`).join(' · ')})` : ''}`;
    });
    줄들.push(`채점: ${조각.join(' / ') || '물은 장 없음(이어간 컷만 실렸다)'}`);
  } else 줄들.push('이 회차는 채점하지 않았다(정하기로만 적었다).');
  const 줄 = Array.isArray(결과.줄) ? 결과.줄.filter(객체) : [];
  const 못가린 = Array.isArray(결과.못가린줄) ? 결과.못가린줄 : [];
  const 감정줄 = 줄.filter((z) => 감정인가(z.칸) && (z.상태 || 못가린.includes(z.이름)));
  줄들.push('');
  if (감정줄.length) {
    줄들.push('| 줄 | 가린 쪽(차림 차례) | 상태 | 고칠 곳 | 고칠 법 |', '|---|---|---|---|---|');
    for (const z of 감정줄) {
      const 가린 = Array.isArray(z.가린쪽) && z.가린쪽.length ? z.가린쪽.map((v) => v || '버림').join(' · ') : '(이 회차에 묻지 않음)';
      const 상태 = z.상태 ? `${z.상태}${z.붙임 ? `(${z.붙임})` : ''}${z.정한길 ? `, 정하기 ${z.정한길}` : ''}` : '다시 물었으나 못 가림(앞 상태 그대로)';
      줄들.push(`| ${칸글(z.이름)} | ${칸글(가린)} | ${칸글(상태)} | ${칸글(z.고칠곳 || '')} | ${칸글(z.고칠법 || '')} |`);
    }
  } else 줄들.push('상태를 적은 감정 자리 줄이 없다.');
  if (채점함) {
    const 갈래들 = 줄.filter((z) => Array.isArray(z.가린쪽) && z.가린쪽.length).map((z) => ({ z, 갈래: 가린갈래(z.가린쪽) }));
    const 모음 = (조건) => 갈래들.filter(조건).map(({ z }) => `${z.칸} ${z.컷}`);
    const P2 = 갈래들.filter(({ z, 갈래 }) => !감정인가(z.칸) && 갈래 === '둘다나쁨').map(({ z }) => z.컷);
    const 참고 = 모음(({ 갈래 }) => 갈래 === '한차림' || 갈래 === '갈림');
    const 못믿음 = 모음(({ 갈래 }) => 갈래 === '믿을수없음');
    줄들.push('');
    if (P2.length) 줄들.push(`겉의 결 고칠 목록(P2, 두 차림 모두 나쁜 쪽): ${P2.join(' · ')}`);
    if (참고.length) 줄들.push(`참고(한 차림만 받았거나 두 차림이 갈림): ${참고.join(' · ')}`);
    if (못믿음.length) 줄들.push(`믿을 수 없음(두 차림이 모두 버려짐): ${못믿음.join(' · ')}`);
    if (!P2.length && !참고.length && !못믿음.length) 줄들.push('참고 · 믿을 수 없음 · 겉의 결 고칠 목록 없음.');
  }
  if (못가린.length) 줄들.push(`다시 물었으나 못 가린 줄(앞 상태 그대로): ${못가린.join(' · ')}`);
  if (감정줄.some((z) => z.상태 === '확인')) 줄들.push('확인 줄은 검수 세션이 그 장과 견준 두 장, 메모의 까닭을 열어 보고 tools/관문본보기.js 정하기로 유지나 기각을 적는다. 유지는 고칠 곳대로 고친 뒤 다시 검수한다.');
  줄들.push(견줌절끝);
  return 줄들.join('\n');
}

function 견줌맨위글(열린컷) {
  return `${열린컷.length ? `견줌으로 서 있는 컷 ${열린컷.length}: ${열린컷.map((x) => `${x.컷}(${x.까닭})`).join(' · ')}` : '견줌으로 서 있는 컷 없음'} ${견줌맨위표식}`;
}

/** 보고.md에 견줌 절과 맨 위 한 줄만 쓴다(여러 번 돌려도 한 벌) → 새 글 */
function 견줌보고고치기(글, 절, 맨위) {
  let 줄들 = String(글).split('\n');
  const 표식줄 = 줄들.findIndex((l) => l.includes(견줌맨위표식));
  if (표식줄 >= 0) 줄들.splice(표식줄, 표식줄 === 0 && /^\r?$/.test(줄들[1] ?? 'x') ? 2 : 1);
  let 본 = 줄들.join('\n');
  const a = 본.indexOf(견줌절시작), b = 본.indexOf(견줌절끝);
  if (a >= 0 && b > a) 본 = `${본.slice(0, a).replace(/[\r\n]+$/, '')}\n${본.slice(b + 견줌절끝.length).replace(/^[\r\n]+/, '\n')}`;
  본 = 본.replace(/[\r\n]+$/, '');
  줄들 = 본.split('\n');
  const 제목 = 줄들.findIndex((l) => /^#\s/.test(l));
  if (제목 >= 0) 줄들.splice(제목 + 1, 0, 맨위); else 줄들.unshift(맨위, '');
  return `${줄들.join('\n')}\n\n${절}\n`;
}

/** 검수 폴더의 견줌결과.json으로 보고.md를 고친다. 맨 위 한 줄은 편 전체(같은 관문)의 서 있는 컷이다 → { 씀, 맨위 } */
function 견줌보고쓰기(폴더) {
  const 보고 = path.join(폴더, '보고.md');
  const 결과 = json읽기(path.join(폴더, '견줌결과.json'));
  if (!파일인가(보고) || !결과.있음 || 결과.깨짐 || !객체(결과.값)) return { 씀: false };
  const 자리 = 회차자리(폴더);
  let 열린컷;
  if (자리) {
    const 표 = 파일인가(path.join(자리.편, '컷표.json')) ? 컷표컷읽기(path.join(자리.편, '컷표.json')) : { 컷: null };
    열린컷 = 열린것짓기(줄상태읽기(회차폴더들(자리.편, 자리.관문)), 표.까닭 ? null : 표.컷).열린컷;
  } else 열린컷 = 열린것짓기(줄상태읽기([{ 이름: path.basename(폴더), 폴더 }])).열린컷;
  const 맨위 = 견줌맨위글(열린컷);
  fs.writeFileSync(보고, 견줌보고고치기(fs.readFileSync(보고, 'utf8'), 견줌절글(결과.값), 맨위), 'utf8');
  return { 씀: true, 맨위: 맨위.replace(` ${견줌맨위표식}`, '') };
}

/* ── 정하기(장 3부 「확인 풀기」) ── */

const 홑낱자 = /[\u3131\u3134\u1100\u1102\u11A8\u11AB\uFFA1\uFFA4]/;

function 정하기글(값, 이름) {
  if (값 == null || 값 === '') return null;
  if (typeof 값 !== 'string') throw new 사용오류(`--${이름}에 글을 준다`);
  const 글 = 값.normalize('NFC').trim();
  if (!글) return null;
  if (/[\r\n]/.test(글)) throw new 사용오류(`--${이름}은 한 줄로 적는다`);
  if (글.length > 정하기글상한) throw new 사용오류(`--${이름}이 너무 길다(${글.length}자, ${정하기글상한}자까지)`);
  if (홑낱자.test(글) || 붙임(글).includes('본보기')) {
    throw new 사용오류(`--${이름}에 ㄱ · ㄴ 홑낱자나 「본보기」가 들어 있다 — 견준 두 장을 풀어 쓰지 말고 이 편의 장에서 본 것만 다른 말로 적어 다시 정한다. 정하지 않았다`);
  }
  return 글;
}

/** 정하기 — 던지는 것은 사용오류(끝 코드 1)뿐이다. → { 코드, 글, 줄 } */
function 정하기({ 출력, 줄이름, 상태, 고칠곳, 고칠법, 본것 } = {}) {
  if (!출력 || !줄이름 || !상태) throw new 사용오류('정하기 <검수 폴더> <줄 이름> 유지|기각|고쳐짐 [--고칠곳 <글>] [--고칠법 <글>] [--본것 <글>]');
  const 폴더 = path.resolve(String(출력));
  if (!폴더인가(폴더)) throw new 사용오류(`검수 폴더가 없다: ${폴더}`);
  const 결과 = json읽기(path.join(폴더, '결과.json'));
  if (!결과.있음 || 결과.깨짐 || !객체(결과.값)) throw new 사용오류('그 폴더에 관문 결과(결과.json)가 없다 — 관문 결과가 있는 검수 폴더에 정한다(열린줄은 결과.json이 있는 폴더만 읽는다)');
  const m = /^견줌-(.+?)-(.+)$/.exec(String(줄이름).normalize('NFC').trim());
  if (!m || !감정인가(m[1])) throw new 사용오류(`감정 자리 줄만 정한다(이름: 견줌-${칸이름(감정칸)}-<컷>). 받은 이름: ${줄이름}`);
  const 컷 = 컷글(m[2]);
  if (!['유지', '기각', '고쳐짐'].includes(상태)) throw new 사용오류('정하는 상태는 유지 · 기각 · 고쳐짐 가운데 하나다');
  const 글들 = { 고칠곳: 정하기글(고칠곳, '고칠곳'), 고칠법: 정하기글(고칠법, '고칠법'), 본것: 정하기글(본것, '본것') };
  if (상태 === '유지' && !(글들.고칠곳 && 글들.고칠법 && 글들.본것)) throw new 사용오류('유지에는 --고칠곳 · --고칠법 · --본것(이 편의 장에서 본 것)을 함께 적는다');
  if (상태 !== '유지' && (글들.고칠곳 || 글들.고칠법)) throw new 사용오류('고칠 곳 · 고칠 법은 유지에만 적는다(고쳐짐은 유지에 적은 것을 옮겨 적는다)');

  // 지금 상태 — 편 전체(같은 관문)의 줄 읽기. 편의 검수/ 아래가 아니면 이 폴더만
  const 자리 = 회차자리(폴더);
  const 이름 = 자리 ? 자리.이름 : path.basename(폴더);
  const 읽음 = 줄상태읽기(자리 ? 회차폴더들(자리.편, 자리.관문) : [{ 이름, 폴더 }]);
  const s = 읽음.상태.get(컷);
  const 지금 = s ? (s.O || s.S) : null;
  const 적은폴더 = s ? (s.O ? s.O폴더 : s.S폴더) : null;
  if (적은폴더 && 글비교(적은폴더, 이름) > 0) throw new 사용오류(`${컷}의 지금 상태(${지금})는 뒤 회차 ${적은폴더}이(가) 적었다 — 그 회차 폴더에 정한다. 정하지 않았다`);
  const 받는앞 = 상태 === '고쳐짐' ? ['유지'] : ['확인', '채점 전', '견줌 파일 없음'];
  if (!받는앞.includes(지금)) throw new 사용오류(`${컷}의 지금 상태는 ${지금 || '없음'}이다 — ${상태}는 지금 상태가 ${받는앞.join(' · ')}일 때만 정한다. 정하지 않았다`);
  const 정한길 = 지금 === '채점 전' || 지금 === '견줌 파일 없음' ? '그림만' : '채점 뒤';

  const 기존읽음 = json읽기(path.join(폴더, '견줌결과.json'));
  if (기존읽음.있음 && (기존읽음.깨짐 || !객체(기존읽음.값))) throw new 사용오류('그 폴더의 견줌결과.json이 깨졌다 — 덮지 않는다. 파일을 고치거나 옮긴 뒤 다시 정한다');
  if (기존읽음.있음 && 기존읽음.값.되돌려 === true) throw new 사용오류('되돌려 잰 회차에는 정하지 않는다');
  const 파일 = 기존읽음.있음 ? 기존읽음.값 : { 판: 1, 묶음: [], 줄: [], 못가린줄: [] };   // 새로 만들 때는 실림 지문을 적지 않는다(정하지 않은 컷의 채점 전은 풀리지 않는다)
  if (!Array.isArray(파일.줄)) 파일.줄 = [];
  const 줄이름값 = `견줌-${칸이름(감정칸)}-${컷}`;
  const 있던 = 파일.줄.find((z) => 객체(z) && 감정인가(z.칸) && 컷글(z.컷) === 컷);
  // 장 지문 · 가린 쪽 — 이 회차에 실린 컷이면 이 회차의 값, 아니면 지금 상태를 적은 줄의 장(가린 쪽은 이 회차에 묻지 않았으니 비운다)
  const 실림 = json읽기(path.join(폴더, '견줌실림.json'));
  const 실린 = 실림.있음 && !실림.깨짐 && 객체(실림.값) && Array.isArray(실림.값.칸)
    ? 실림.값.칸.filter((k) => 객체(k) && 감정인가(k.칸)).flatMap((k) => (Array.isArray(k.잴장) ? k.잴장 : []).filter(객체).map((j) => ({ ...j, 차림수: 차림수읽기(k) }))).find((j) => 컷글(j.컷) === 컷)
    : null;
  let 장지문 = null, 가린쪽 = [];
  if (있던) { 장지문 = 있던.장지문 ?? null; 가린쪽 = Array.isArray(있던.가린쪽) ? 있던.가린쪽 : []; }
  else if (실린) { 장지문 = 실린.지문 ?? null; 가린쪽 = Array.from({ length: 실린.차림수 }, () => null); }
  else if (s && s.S줄) 장지문 = s.S줄.장지문 ?? null;
  const 새 = {
    이름: 줄이름값, 칸: 감정칸, 컷, 장지문, 가린쪽, 상태, 붙임: null,
    ...(상태 === '고쳐짐' ? 칸옮김(s && s.S줄) : {}),
    ...Object.fromEntries(Object.entries(글들).filter(([, v]) => v)),
    정한때: new Date().toISOString(),
    정한길,
  };
  if (상태 === '고쳐짐') { delete 새.본것; if (글들.본것) 새.본것 = 글들.본것; }
  const i = 파일.줄.indexOf(있던);
  if (i >= 0) 파일.줄[i] = 새; else 파일.줄.push(새);
  if (Array.isArray(파일.못가린줄)) 파일.못가린줄 = 파일.못가린줄.filter((n) => n !== 줄이름값);
  통째쓰기(path.join(폴더, '견줌결과.json'), `${JSON.stringify(파일, null, 1)}\n`);
  const 보고 = 견줌보고쓰기(폴더);
  return {
    코드: 0,
    글: [`정했다: ${줄이름값} → ${상태}(${정한길 === '그림만' ? '채점 없이 그림만 보고' : '채점 뒤'}, 앞 상태 ${지금})`, 보고.씀 ? `보고.md의 견줌 절과 맨 위 한 줄을 고쳤다 — ${보고.맨위}` : '보고.md가 없어 견줌 절은 쓰지 않았다'],
    줄: 새,
  };
}

/* ── 사본 ── */

function 안인가(바깥, 안) {
  const r = path.relative(path.resolve(바깥), path.resolve(안));
  return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
}

/** 사본 — 창고의 색인 · 매체 · 뺀것\을 그 폴더에 잇는다(없거나 다른 파일만 복사, 그 폴더의 파일은 지우지 않는다. 열쇠\ · 되돌려\는 복사하지 않는다) */
function 사본({ 폴더, 창고: 창고인자 } = {}) {
  if (!폴더) throw new 사용오류('사본 <폴더>');
  const 창고 = 창고자리({ 창고: 창고인자 });
  const 대상 = path.resolve(String(폴더));
  const 같은자리 = process.platform === 'win32' ? (a, b) => 안인가(a.toLowerCase(), b.toLowerCase()) : 안인가;
  if (같은자리(창고, 대상) || 같은자리(대상, 창고)) throw new 사용오류('사본 자리가 창고 자신이거나 창고 안 · 바깥 폴더다 — 다른 자리를 준다');
  const 읽음 = 색인읽기(창고);
  if (!읽음.색인) throw new 사용오류(읽음.까닭);
  const 옮길 = [];   // { 원천, 이름(대상 안 상대 경로), 지문? }
  for (const 줄 of 읽음.색인.줄) 옮길.push({ 원천: path.join(창고, 줄.파일), 이름: 줄.파일, 지문: 줄.지문 });
  const 뺀것 = path.join(창고, '뺀것');
  if (폴더인가(뺀것)) for (const n of fs.readdirSync(뺀것)) if (파일인가(path.join(뺀것, n))) 옮길.push({ 원천: path.join(뺀것, n), 이름: `뺀것/${n}` });
  const 자리 = 안올라가는지([...옮길.map((x) => path.join(대상, ...x.이름.split('/'))), path.join(대상, '색인.json')]);
  if (!자리.ok) throw new 사용오류(자리.까닭.replace('판 폴더와 메모는 무시되는 자리(편의 검수/<회차>/판/ · 메모/)나 저장소 밖에 둔다', '본보기 사본은 저장소 밖에 둔다'));
  let 복사 = 0, 그대로 = 0;
  const 못읽음 = [];
  const 놓기 = (목적, 바이트) => {
    fs.mkdirSync(path.dirname(목적), { recursive: true });
    const 임시 = `${목적}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(임시, 바이트);
    이름바꾸기(임시, 목적);
  };
  for (const x of 옮길) {
    let 바이트;
    try { 바이트 = fs.readFileSync(x.원천); } catch { 못읽음.push(x.이름); continue; }
    const 지문 = crypto.createHash('sha256').update(바이트).digest('hex');
    if (x.지문 && 지문 !== x.지문) { 못읽음.push(x.이름); continue; }
    const 목적 = path.join(대상, ...x.이름.split('/'));
    let 같음 = false;
    try { 같음 = 파일인가(목적) && sha256파일(목적) === 지문; } catch { 같음 = false; }
    if (같음) { 그대로 += 1; continue; }
    놓기(목적, 바이트);
    복사 += 1;
  }
  // 색인은 매체를 다 놓은 뒤 마지막에 갈아 끼운다
  const 색인바이트 = fs.readFileSync(색인파일(창고));
  const 색인목적 = path.join(대상, '색인.json');
  if (파일인가(색인목적) && fs.readFileSync(색인목적).equals(색인바이트)) 그대로 += 1; else { 놓기(색인목적, 색인바이트); 복사 += 1; }
  const 아는 = new Set(['색인.json', ...옮길.map((x) => x.이름)]);
  let 대상에만 = 0;
  const 훑기 = (상대) => {
    const 절대 = path.join(대상, ...상대.split('/').filter(Boolean));
    for (const d of fs.readdirSync(절대, { withFileTypes: true })) {
      const 이름 = 상대 ? `${상대}/${d.name}` : d.name;
      if (d.isDirectory()) { if (!상대 && (d.name === '열쇠' || d.name === '되돌려')) continue; 훑기(이름); continue; }
      if (!상대 && d.name === '색인.lock') continue;
      if (!아는.has(이름)) 대상에만 += 1;
    }
  };
  훑기('');
  return { 코드: 못읽음.length ? 2 : 0, 복사, 그대로, 대상에만, 못읽음, 대상 };
}

/* ── 명령 줄 ── */

function 인자풀기(argv) {
  const 위치 = [], 깃발 = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const 이름 = a.slice(2);
      const 다음 = argv[i + 1];
      if (다음 !== undefined && !다음.startsWith('--')) { 깃발[이름] = 다음; i += 1; } else 깃발[이름] = true;
    } else 위치.push(a);
  }
  return { 위치, 깃발 };
}

const 받는깃발 = {
  더하기: ['창고', '칸', '쪽', '단계', '컨셉', '출처', '편', '그림', '영상', '초', '소리', '시작', '끝', '짝', '바뀐것', '등급', '만든것', '흠', '시험용'],
  고치기: ['창고', ...고칠칸],
  빼기: ['창고'],
  점검: ['창고'],
  수: ['창고', 'json'],
  뽑기: ['창고', '요청', 'json'],
  채점: ['창고', 'json'],
  정하기: ['창고', '고칠곳', '고칠법', '본것'],
  열린줄: ['관문', '컷표', 'json'],
  되돌려셈: ['json'],
  사본: ['창고'],
};

const 값없이받는깃발 = new Set(['json', '만든것', '시험용']);

function 깃발거르기(명령, 깃발) {
  const 받음 = new Set(받는깃발[명령]);
  const 모름 = Object.keys(깃발).filter((k) => !받음.has(k));
  if (모름.length) throw new 사용오류(`${명령}은(는) ${모름.map((k) => `--${k}`).join(' ')}을(를) 받지 않는다`);
  const 빈 = Object.keys(깃발).filter((k) => 깃발[k] === true && !값없이받는깃발.has(k));
  if (빈.length) throw new 사용오류(`${빈.map((k) => `--${k}`).join(' ')}에 값을 준다`);
}

function 쓰는법() {
  return [
    '쓰는 법(자세히는 이 파일 머리말):',
    '  node tools/관문본보기.js 더하기 --칸 <칸> --쪽 좋음|나쁨 --단계 <단계> --컨셉 <컨셉|공통> --출처 <열쇠> --편 <편 폴더> (--그림 <파일> | --영상 <파일> --초 <초> | --소리 <파일> [--시작 --끝] | --영상 <파일> --시작 <초> --끝 <초>)',
    '  node tools/관문본보기.js 고치기 <번호> [--짝 · --바뀐것 · --등급 · --흠 · --시험용 · --컨셉 · --출처]',
    '  node tools/관문본보기.js 빼기 <번호>',
    '  node tools/관문본보기.js 점검',
    '  node tools/관문본보기.js 수 [--json]',
    '  node tools/관문본보기.js 뽑기 --요청 <요청.json> [--json]',
    '  node tools/관문본보기.js 채점 <검수 폴더> [--json]',
    '  node tools/관문본보기.js 정하기 <검수 폴더> <줄 이름> 유지|기각|고쳐짐 [--고칠곳 <글>] [--고칠법 <글>] [--본것 <글>]',
    '  node tools/관문본보기.js 열린줄 <편 폴더> --관문 굽기전|마감 [--컷표 <컷표.json>] [--json]',
    '  node tools/관문본보기.js 되돌려셈 <폴더> [<폴더>…] [--json]',
    '  node tools/관문본보기.js 사본 <폴더>',
    '  창고를 쓰는 명령: --창고 <폴더>(없으면 환경 변수 SYNK_관문본보기, 그것도 없으면 %LOCALAPPDATA%\\synk\\관문본보기)',
  ].join('\n');
}

/** 견줌 명령(채점 · 정하기 · 열린줄 · 되돌려셈 · 사본) */
function 견줌명령(명령, 위치, 깃발, 출력) {
  if (명령 === '채점') {
    if (위치.length !== 1) throw new 사용오류('채점 <검수 폴더>');
    const r = 채점({ 출력: 위치[0], 창고: 깃발.창고 });
    if (깃발.json) 출력(JSON.stringify({ 코드: r.코드, 글: r.글 }, null, 2)); else 출력(r.글.join('\n'));
    return r.코드;
  }
  if (명령 === '정하기') {
    if (위치.length !== 3) throw new 사용오류('정하기 <검수 폴더> <줄 이름> 유지|기각|고쳐짐 [--고칠곳 <글>] [--고칠법 <글>] [--본것 <글>]');
    const r = 정하기({ 출력: 위치[0], 줄이름: 위치[1], 상태: 위치[2], 고칠곳: 깃발.고칠곳, 고칠법: 깃발.고칠법, 본것: 깃발.본것 });
    출력(r.글.join('\n'));
    return r.코드;
  }
  if (명령 === '열린줄') {
    if (위치.length !== 1) throw new 사용오류('열린줄 <편 폴더> --관문 굽기전|마감 [--컷표 <컷표.json>] [--json]');
    if (!깃발.관문) throw new 사용오류('열린줄에는 --관문 굽기전|마감을 준다');
    const r = 열린줄({ 편: 위치[0], 관문: 깃발.관문, 컷표: 깃발.컷표 });
    if (!r.ok) throw new 사용오류(r.까닭);
    if (깃발.json) { const { ok, 견줌있음, ...값 } = r; 출력(JSON.stringify(값, null, 2)); return r.열린컷.length ? 2 : 0; }
    const 줄 = [`견줌 줄(${r.관문}, 결과가 있는 회차 ${r.회차.length}개)${r.줄.length ? ':' : ' — 적힌 감정 자리 줄이 없다'}`];
    for (const z of r.줄) 줄.push(`  ${z.이름} ${z.상태}${z.붙임 ? `(${z.붙임})` : ''}${z.열림 ? ' — 열림' : ''} · ${z.폴더}`);
    줄.push(견줌맨위글(r.열린컷).replace(` ${견줌맨위표식}`, ''));
    if (r.열린컷.some((x) => x.까닭 === '채점 전' || x.까닭 === '견줌 파일 없음')) 줄.push('채점 전 · 견줌 파일 없음은 검수 세션이 채점하거나(메모와 열쇠가 있는 사본) 그 장을 열어 정하기로 정한다.');
    출력(줄.join('\n'));
    return r.열린컷.length ? 2 : 0;
  }
  if (명령 === '되돌려셈') {
    const r = 되돌려셈(위치);
    if (깃발.json) { 출력(JSON.stringify(r, null, 2)); return r.회차수 ? 0 : 1; }
    const 줄 = [`되돌려 잰 회차 ${r.회차수}개를 합쳤다${r.겹침 ? `(같은 실림 ${r.겹침}개는 한 번만 셌다)` : ''}${r.건넌 ? ` · 되돌려 잰 견줌결과가 아니어서 건넌 폴더 ${r.건넌}개` : ''}`];
    for (const x of r.칸) 줄.push(`  ${되돌려줄글(x)}`);
    출력(줄.join('\n'));
    return r.회차수 ? 0 : 1;
  }
  // 사본
  if (위치.length !== 1) throw new 사용오류('사본 <폴더>');
  const r = 사본({ 폴더: 위치[0], 창고: 깃발.창고 });
  출력([`사본: ${r.대상}`, `복사 ${r.복사} · 그대로 ${r.그대로} · 그 폴더에만 있는 파일 ${r.대상에만}`, ...(r.못읽음.length ? [`원본을 못 읽었거나 지문이 색인과 달라 건넌 파일 ${r.못읽음.length}개: ${r.못읽음.slice(0, 5).join(', ')}${r.못읽음.length > 5 ? ' …' : ''} — 점검을 돌린다`] : [])].join('\n'));
  return r.코드;
}

function 주(argv = process.argv.slice(2), 출력 = (s) => console.log(s), 오류 = (s) => console.error(s)) {
  const [명령, ...나머지] = argv;
  if (!명령 || !받는깃발[명령]) { 오류(명령 ? `모르는 명령이다: ${명령}\n${쓰는법()}` : 쓰는법()); return 1; }
  try {
    const { 위치, 깃발 } = 인자풀기(나머지);
    깃발거르기(명령, 깃발);
    if (['채점', '정하기', '열린줄', '되돌려셈', '사본'].includes(명령)) return 견줌명령(명령, 위치, 깃발, 출력);
    if (명령 === '더하기') {
      if (위치.length) throw new 사용오류(`더하기는 위치 인자를 받지 않는다(${위치.join(' ')})`);
      const r = 더하기(깃발);
      출력(r.있음 ? `이미 있다: ${r.번호}번(같은 지문 · 칸 · 단계). 더하지 않았다` : `더했다: ${r.번호}번`);
      return 0;
    }
    if (명령 === '고치기' || 명령 === '빼기') {
      if (위치.length !== 1) throw new 사용오류(`${명령} <번호>`);
      const { 창고, ...고칠 } = 깃발;
      if (명령 === '고치기') { const r = 고치기(위치[0], { ...고칠, ...(창고 ? { 창고 } : {}) }); 출력(`고쳤다: ${r.번호}번`); return 0; }
      const r = 빼기(위치[0], { 창고 });
      출력(`뺐다: ${r.번호}번${r.매체옮김 ? '(매체는 뺀것\\으로 옮겼다)' : '(매체 파일은 이미 없었다)'}${r.풀린짝.length ? ` · 짝을 비운 줄: ${r.풀린짝.join(', ')}번` : ''}`);
      return 0;
    }
    if (위치.length) throw new 사용오류(`${명령}은(는) 위치 인자를 받지 않는다(${위치.join(' ')})`);
    if (명령 === '점검') {
      const r = 점검(깃발);
      const 줄 = [`창고: ${r.창고}`, `줄 ${r.줄수}개 · 열쇠 ${r.열쇠수}개`];
      if (r.흠.length) 줄.push(`흠 ${r.흠.length}:`, ...r.흠.map((x) => `  - ${x}`)); else 줄.push('흠 없음');
      if (r.칸.length) {
        줄.push('칸과 단계마다(시험용 뺌):');
        for (const x of r.칸) 줄.push(`  ${x.칸} · ${x.단계}: 좋음 ${x.좋음} · ${나쁨글(x.나쁨)} · 시험용 ${x.시험용} — 물을 수 있음: ${x.물을수있음 ? `예(컨셉: ${x.물을수있는컨셉.join(', ')})` : '아니오'}`);
      }
      for (const a of r.알림) 줄.push(`알림: ${a}`);
      if (r.흠.length) 줄.push('흠을 고친 뒤(고치기 · 빼기, 또는 매체를 되살림) 다시 점검한다.');
      출력(줄.join('\n'));
      return r.ok ? 0 : 1;
    }
    if (명령 === '수') {
      const r = 수(깃발);
      if (!r.ok) { 오류(r.까닭); return 1; }
      if (깃발.json) { 출력(JSON.stringify({ 칸: r.칸 }, null, 2)); return 0; }
      const 줄 = ['본보기 창고 수(시험용 뺌. 물을 수 있음 = 그 컨셉과 공통을 합쳐 같은 단계의 좋음 셋 · 나쁨 셋):'];
      for (const x of r.칸) {
        줄.push(`${x.칸} · ${x.단계}: 좋음 ${x.좋음} · ${나쁨글(x.나쁨)} · 시험용 ${x.시험용} — 물을 수 있음: ${x.물을수있음 ? '예' : '아니오'}`);
        for (const c of x.컨셉) 줄.push(`  컨셉 ${c.컨셉}: 좋음 ${c.좋음} · ${나쁨글(c.나쁨)} — 물을 수 있음: ${c.물을수있음 ? '예' : '아니오'}`);
      }
      출력(줄.join('\n'));
      return 0;
    }
    // 뽑기
    if (!깃발.요청 || 깃발.요청 === true) throw new 사용오류('뽑기 --요청 <요청.json>');
    let 요청;
    try { 요청 = JSON.parse(fs.readFileSync(path.resolve(깃발.요청), 'utf8').replace(/^﻿/, '')); } catch (e) { throw new 사용오류(`요청 파일을 읽지 못했다(${e.message})`); }
    if (깃발.창고) 요청 = { ...요청, 창고: 깃발.창고 };
    const r = 뽑기(요청);
    if (깃발.json) 출력(JSON.stringify(r, null, 2));
    if (!r.ok) { if (!깃발.json) 오류(`뽑지 못했다: ${r.까닭}`); return 1; }
    if (!깃발.json) {
      const 줄 = [];
      for (const x of r.견줌) {
        const 이어간 = x.이어감 && x.이어감.length ? ` · 이어간 컷 ${x.이어감.length}` : '';
        if (!x.차림.length) { 줄.push(`실었다(묻지 않음): ${x.칸} · ${x.단계}${이어간}`); continue; }
        const 묶음수 = x.차림[0].묶음.length;
        const 장수 = x.차림[0].묶음.reduce((합, b) => 합 + b.장.length - 2, 0);
        줄.push(`떴다: ${x.칸} · ${x.단계} — 차림 ${x.차림.length} · 묶음 ${묶음수} · 잴 장 ${장수}${이어간}`);
      }
      for (const x of r.못뜬칸) 줄.push(`못 떴다: ${x.칸} · ${x.단계} — ${x.까닭}`);
      for (const a of r.알림) 줄.push(`알림: ${a}`);
      if (r.실림) 줄.push(`실림: ${r.실림}`);
      출력(줄.join('\n'));
    }
    return r.못뜬칸.length ? 2 : 0;
  } catch (e) {
    if (e instanceof 사용오류) { 오류(e.message); return 1; }
    오류(`멈췄다: ${e.stack || e.message}`);
    return 1;
  }
}

module.exports = {
  고르기, 편표식, 창고자리, 뽑기, 더하기, 고치기, 빼기, 점검, 수, 주,
  열린줄, 채점, 정하기, 되돌려셈, 사본, 답풀기, 실림글지문, 그림크기, 방향,
  색인읽기, png글, 칸목록, 단계목록, 흠목록, 등급목록, 긴변, 묶음상한, 사용오류,
};

if (require.main === module) process.exitCode = 주();
