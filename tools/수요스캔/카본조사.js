#!/usr/bin/env node
'use strict';
/**
 * 카본 조사(2026-11-27) — synkbrief · yuhobuilds를 「완전 초보」 대상으로 바꾸며, 하루 세 번(08 · 14 · 20시 예약 회차) Gemini 웹 「카본」 +
 * 사고 수준 「보통」(11-30부터) + 딥리서치로 지난 24시간의 AI 인플루언서 인기 주제 · 초보 질문 · 새 기능 발표를 모은다.
 * 유료 Gemini API 키는 쓰지 않는다 — 구독 웹(ego 브라우저의 로그인된 Gemini)만.
 *
 *   node tools/수요스캔/카본조사.js 보내기 --회차 <08|14|20|시험> [--날짜 YYYY-MM-DD] [--꼴 <08|14|20>] [--차례기다림 <분>]
 *        지시문 틀(설정/카본조사_지시문.md)을 채워 공용 차례 a 줄(Ultra)을 잡고 새 대화 하나를 보낸 뒤 「연구 시작」까지 누르고 빠진다.
 *        같은 날 · 같은 회차를 이미 보냈으면(보냄 표시 · 보낸목록) 다시 보내지 않는다. 그 계정에서 답 없이 도는 대화가 넷이면 보내지 않는다.
 *   node tools/수요스캔/카본조사.js 읽기 --회차 <..> [--날짜 YYYY-MM-DD] [--기다림 <분>] [--간격 <분>] [--밀린]
 *        보낸 대화를 열어 보고서를 받는다. --기다림을 주면 --간격(기본 8분)마다 다시 보며 그 시간까지만 기다린다.
 *        못 받으면 끝 코드 4(아직) — 보낸목록에 남으니 다음 회차가 같은 명령(그 날짜 · 회차)으로 마저 읽는다. --밀린은 받지 못한 모든 회차를 함께 읽는다.
 *   node tools/수요스캔/카본조사.js 청소 [--지금 <ISO 시각>]
 *        보낸목록에서 보낸 지 6시간(HARD_TTL_MS)을 넘겼거나 회차를 건너 읽기를 MAX_READ_RETRIES(2)번 넘게 헛친 미완결 대화를
 *        expired_dead_letter로 한꺼번에 마감한다(12-10 좀비 수집기 지혈 — 마스터 설계 2-3절 3번).
 *   node tools/수요스캔/카본조사.js --도움
 *
 * 결과(모두 git 밖): <공용 작업본>/.tmp/수요스캔/<날짜>/카본조사_<회차>.md(보고서) · 같은 폴더 기록.jsonl(한 실행 한 줄, 곳 「카본조사」) ·
 *   카본조사_<회차>_덩이/(화면의 큰 글 덩이 전부 — 무엇이 보고서인지 다시 볼 수 있게) · 불완전하면 _불완전_카본조사_<회차>.md.
 *   대화 주소 · 상태는 .tmp/수요스캔/카본조사_보낸목록.jsonl(줄마다 덧붙임, 같은 날짜 · 회차는 뒤 줄이 앞 줄을 덮는다).
 * 끝 코드: 0 됨(보냄 · 받음 · 이미 보냄) · 1 오류 · 2 쓰는 법 · 보낸 기록 없음 · 3 막힘(sorry · 한도 · 거절 · 계정 · 줄 꺼짐 · 도는 대화 넷 · 버림) ·
 *   4 아직(읽기) · 5 차례 바쁨(보내기 — 정한 시간 안에 a 줄을 못 잡음).
 * 지키는 것(현장 노트 gemini_사진 「딥리서치」 · 「11-11 모드 칸」): a 줄로만 · 한 번에 하나 · 보내기 직전 모드 칸 「카본 + 고른 단계」와 딥리서치 칩 확인 ·
 *   「연구 시작」은 표식을 달자마자 실제 클릭 · 이미 시작한 대화의 계획 카드 단추는 누르지 않음 · sorry면 모든 줄을 끔 · 한도 · 거절이면 멈춤 ·
 *   누른 뒤에는 어떤 실패에도 다시 보내지 않음 · 「조사 시작 중」이 두 시간 넘게 그대로면 버린 대화.
 * 시험: node --test tests/수요스캔_카본조사.test.js
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const 아르곤웹 = require('../아르곤웹.js');
const { prepareEgo } = require('../lib/브라우저시작.cjs');
const { 작업탭그리기 } = require('../lib/작업탭.cjs');
const { 공용작업본 } = require('../lib/공용작업본.js');
const { OS잠금 } = require('../lib/OS잠금.js');

const 저장소 = path.resolve(__dirname, '..', '..');
const 틀경로 = path.join(__dirname, '설정', '카본조사_지시문.md');
const PATH보낸목록 = () => path.join(공용작업본(저장소), '.tmp', 'path자료', '카본조사_보낸목록.jsonl');
/**
 * 갈래 설정(2026-11-27, PATH 자료 하루 두 번 확인 — docs/디자인/PATH_유학앱_20261120/자료갱신_설계.md). 기본값은 수요 스캔 그대로다.
 * 다른 갈래는 main(argv, 덮개)로 바꾼다: 이름(보고서 · 차례 할 일 글) · 머리(차례 이름 앞) · 공간(ego 작업 공간) · 뿌리(결과 폴더) · 틀경로 ·
 * 회차시({이름: 시}) · 기간시간(조사 기간, 시간) · 줄(공용 차례 gemini 줄 키) · 값(틀에 더 넣을 자리) · 함께셀목록(같은 계정의 도는 대화를 함께 셀 다른 보낸목록) ·
 * 수준(카본 사고 수준 이름 — null이면 가장 높은 단계). 기본은 「보통」이다. 11-29 밤 「높음」 세 편이 모두 「조사 시작 중」에서 멈췄고,
 * 11-30 PATH의 「보통」 한 편은 14분 만에 연구를 시작해 한 시간 안에 보고서를 냈다(유호님 11-30 「Yes, use standard」).
 * 모델(모드 메뉴의 모델 이름, 기본 Neon) — 12-01 Gemini 모드 메뉴에 「심층 분석 4 Neon」이 새로 생긴 뒤 카본으로 보낸 딥리서치는 11-30 05:39부터
 * 열 번 넘게 오류 답만 남기고 빈 새 채팅으로 돌아갔다(보냄모름으로 적힘). 같은 계정 · 같은 지시문을 Neon으로 보내자 12초 만에 연구를 시작했다.
 * 수준 기본값은 「기본」(사고 수준을 건드리지 않음)이다 — 12-01 시험에서 사고 수준을 「보통」으로 고르면 카본이든 Neon이든 오류 답으로 끝났고,
 * Neon에서 건드리지 않은 두 편(짧은 지시문 · PATH 소식 지시문)은 연구 계획까지 나왔다.
 */
const 기본설정 = Object.freeze({
  이름: '카본 조사', 머리: 'demandcarbon', 공간: 'synk-demand-carbon-p7',
  뿌리: () => process.env.SYNK_SCAN_ROOT || path.join(공용작업본(저장소), '.tmp', '수요스캔'),
  틀경로, 회차시: Object.freeze({ '08': 8, '14': 14, '20': 20 }), 기간시간: 24, 줄: 'a', 모델: 'Neon', 수준: '기본', 값: Object.freeze({}),
  함께셀목록: () => [PATH보낸목록()],
});
let 설정 = 기본설정;
function 설정쓰기(덮개) { 설정 = 덮개 ? { ...기본설정, ...덮개 } : 기본설정; return 설정; }
const 보내기글 = path.join(__dirname, '카본조사', '보내기.mjs');
const 읽기글 = path.join(__dirname, '카본조사', '읽기.mjs');
const 지시문상한 = 4000;
// 「조사 시작 중」이 이만큼 그대로면 버린 대화(10-27 블프 세일 3시간 · 4번 15시간). 12-06 빠른 실패: 2시간 → 20분(SYNK_CARBON_ABANDON_MIN으로 바꿈)
const 버림시간 = (Number(process.env.SYNK_CARBON_ABANDON_MIN) || 20) * 60_000;
const 도는창 = 6 * 60 * 60_000; // 답 없이 도는 대화로 셀 보낸 때 — 이보다 오래된 「보냄」은 끝났거나 버려진 것으로 본다
const 도는한도 = 4;
// 12-10 좀비 지혈(마스터 설계 2-3절 3번): 연구를 시작한 지 6시간이 넘었거나, 회차를 건너 읽기를 두 번 헛친(아직 · 끝 코드 4) 미완결 대화는
// ego를 띄우지 않고 expired_dead_letter로 영구 종결한다. 읽기 한 번 안의 폴링 바퀴는 세지 않는다 — 읽기 부름이 「아직」으로 끝날 때만 1을 더한다.
const HARD_TTL_MS = 6 * 60 * 60_000;
const MAX_READ_RETRIES = 2;
const 만료상태 = 'expired_dead_letter';

const 뿌리 = () => 설정.뿌리();
const 날짜폴더 = (날짜) => path.join(뿌리(), 날짜);
const 보낸목록경로 = () => path.join(뿌리(), '카본조사_보낸목록.jsonl');
const 슬래시 = (p) => String(p).replace(/\\/g, '/');
const 쉬기 = (ms) => new Promise((r) => setTimeout(r, ms));
const 서울 = (ms = Date.now()) => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }); // 「2026-11-27 08:00:00」
const 오늘 = (ms = Date.now()) => 서울(ms).slice(0, 10);
const 키 = (날짜, 회차) => `${날짜}|${회차}`;

// ── 순수 함수(시험은 tests/수요스캔_카본조사.test.js) ──

function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--도움' || a === '-h' || a === '--help') o.도움 = true;
    else if (a === '--밀린') o.밀린 = true;
    else if (a.startsWith('--')) {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} 뒤에 값이 없다`);
      o[a.slice(2)] = v;
      i += 1;
    } else o._.push(a);
  }
  return o;
}

// 회차 이름 → 시간 꼴. 시험 회차는 --꼴(기본 08)의 꼴을 빌린다
function 회차꼴(회차, 꼴) {
  const 회차시 = 설정.회차시;
  if (회차시[회차] !== undefined) return 회차;
  if (!/^[\w가-힣-]{1,20}$/.test(String(회차 || ''))) throw new Error(`회차 이름이 이상하다: ${회차}`);
  const k = 꼴 || Object.keys(회차시).sort()[0];
  if (회차시[k] === undefined) throw new Error(`--꼴은 ${Object.keys(회차시).sort().join(' · ')} 가운데 하나: ${k}`);
  return k;
}

const 한글때 = (ms) => { const s = 서울(ms); const 분 = s.slice(14, 16); return `${Number(s.slice(0, 4))}년 ${Number(s.slice(5, 7))}월 ${Number(s.slice(8, 10))}일 ${s.slice(11, 13)}시${분 === '00' ? '' : ` ${분}분`}`; };

// 날짜 · 회차의 조사 기간 — 끝은 그 회차 시각, 시작은 24시간 전, 앞 회차는 하루 세 번 가운데 바로 앞 시각(08 → 전날 20시).
// 보낼 때는 지금(보내는 시각, 분까지)을 준다 — 같은 날이면 끝이 보내는 시각이 된다(유호님 11-30 「지금 수집하는거면 11시 34분이어야해」).
// 회차 시각에 맞춰 끊으면 늦게 보낸 회차가 그 사이에 올라온 게시물을 놓친다. 지난 날짜를 마저 보낼 때는 회차 시각 그대로다.
function 회차기간(날짜, 회차, 꼴, 지금) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(날짜 || ''))) throw new Error(`날짜 꼴이 아니다: ${날짜}`);
  const k = 회차꼴(회차, 꼴);
  const 시들 = Object.values(설정.회차시).sort((a, b) => a - b);
  const 시 = 설정.회차시[k];
  const 회차끝 = Date.parse(`${날짜}T${String(시).padStart(2, '0')}:00:00+09:00`);
  if (!Number.isFinite(회차끝)) throw new Error(`날짜를 못 읽음: ${날짜}`);
  const 끝 = Number.isFinite(지금) && 오늘(지금) === 날짜 ? Math.floor(지금 / 60_000) * 60_000 : 회차끝;
  // 앞 회차 = 하루 회차 시각 가운데 바로 앞(맨 앞 회차면 전날 마지막 회차)
  const i = 시들.indexOf(시);
  const 앞 = i > 0 ? 회차끝 - (시 - 시들[i - 1]) * 3600_000 : 회차끝 - (시 + 24 - 시들[시들.length - 1]) * 3600_000;
  const 시작 = 끝 - 설정.기간시간 * 3600_000;
  return { 꼴: k, 끝, 시작, 앞회차: 앞, 기간시작: 한글때(시작), 기간끝: 한글때(끝), 앞회차글: `${한글때(앞)} 회차` };
}

// 틀 파일에서 「## 보낼 글」 뒤의 글만 — 줄바꿈 · 빈 줄은 빈칸 하나로(입력창이 문단을 따로 센다, 현장 노트 11-02)
function 틀본문(틀글) {
  const m = /^##\s*보낼 글\s*$/m.exec(String(틀글 || ''));
  if (!m) throw new Error('틀에 「## 보낼 글」 제목이 없다');
  return String(틀글).slice(m.index + m[0].length).split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join(' ');
}

function 지시문채우기(틀글, 값) {
  let 글 = 틀본문(틀글);
  for (const [k, v] of Object.entries(값)) 글 = 글.split(`{{${k}}}`).join(String(v));
  const 남음 = 글.match(/\{\{[^}]*\}\}/g);
  if (남음) throw new Error(`채우지 못한 자리: ${[...new Set(남음)].join(' ')}`);
  글 = 글.replace(/\s+/g, ' ').trim();
  if (/deep\s*research/i.test(글)) throw new Error('지시문에 딥리서치 영어 이름이 있다 — 칩 확인과 헷갈린다');
  if (글.length > 지시문상한) throw new Error(`지시문이 ${글.length}자 — ${지시문상한}자 안으로`);
  return 글;
}

// 진행 문구 — 연구가 아직 도는 대화의 글. 보고서 덩이 안에 이 글이 있으면 보고서가 아니다(조사 과정 기록이 보고서로 잡혔다, 10-27 2번)
const 진행꼴 = /조사 시작 중|조사하는 중\.\.\.|Researching|심층 분석하고 정리하고 있습니다|분석하고 정리하고 있습니다|보고서를 (작성하|작성|만들)고 있습니다|연구를 진행하는 동안|웹사이트 \d+개 조사 중|보고서 생성 중\.\.\./;

// 덩이 = { n, tables, heads, newwin, text } — 표나 제목 셋 넘게 있고 「새 창에서 열기」가 스무 줄 안, 진행 문구 · 지시문이 없는 6천 자 넘는 덩이
function 보고서인가(덩이, 지시문앞 = '') {
  // 새 화면(12-17)은 보고서 본문 자리가 따로 있어 읽기가 그 덩이에 「본문」을 단다 — 길이와 표로 짐작하지 않고 빈 판만 거른다(시험 보고서 2,042자)
  if (덩이 && 덩이.본문) return 덩이.n > 1000;
  if (!덩이 || !(덩이.n > 6000)) return false;
  if (!(덩이.tables >= 1 || 덩이.heads > 3)) return false;
  if (!(덩이.newwin < 20)) return false;
  const t = String(덩이.text || '');
  if (진행꼴.test(t)) return false;
  if (지시문앞 && 글정규화(t).includes(지시문앞)) return false; // 지시문까지 품은 큰 덩이(대화 전체)는 보고서가 아니다
  return true;
}

// 끝남 판정 — 화면 = { 덩이들, 멈춤(대답 생성 중지 단추), 진행(진행 문구가 화면 끝에 보임), 시작중만(「조사 시작 중」뿐이고 사이트를 모은 흔적이 없음) }
// 받음: 보고서 덩이 있고 멈춤 단추 없음 · 불완전: 보고서가 아직 쓰이는 중이거나, 다 끝난 모양인데 보고서 조건을 못 채운 큰 덩이만 있음 ·
// 버림: 「조사 시작 중」만 버림시간(기본 20분) 넘게 · 도는중: 그 밖
// 시작중만은 읽기.mjs가 정한다 — 실제 조사 진행 문구(조사하는 중... · 연구 중... · Researching · 분석하고 정리하고 있습니다 ·
// 보고서를 작성/만들고 있습니다)가 보이면 거짓이라, 진행 중인 대화는 아무리 오래 걸려도 20분 버림에 걸리지 않는다(2차 GB1).
// 보낸때는 「연구 시작」을 누른 때(보낸목록 시작때)라 프롬프트 전송 · 계획 대기 시간이 20분 창을 깎지 않는다.
function 끝남판정(화면, 보낸때, 지금, 지시문앞 = '') {
  const 덩이들 = (화면 && 화면.덩이들) || [];
  const 보고서 = 덩이들.filter((b) => 보고서인가(b, 지시문앞)).sort((a, b) => b.n - a.n)[0] || null;
  if (보고서 && !화면.멈춤) return { 상태: '받음', 보고서 };
  if (보고서) return { 상태: '불완전', 보고서, 까닭: '보고서를 쓰는 중(멈춤 단추가 남음)' };
  // 마지막 답이 Gemini 오류 문장뿐이면 연구가 시작되지 않은 대화다 — 기다리지 않고 닫는다(12-01)
  if (화면 && 화면.오류 && !화면.멈춤) return { 상태: 'Gemini오류', 까닭: `Gemini 오류 답: ${화면.오류}` };
  if (화면.시작중만 && Number.isFinite(보낸때) && 지금 - 보낸때 > 버림시간) return { 상태: '버림', 까닭: `「조사 시작 중」이 ${Math.round((지금 - 보낸때) / 60_000)}분째 그대로` };
  if (!화면.멈춤 && !화면.진행) {
    const 큰 = 덩이들.filter((b) => b.n > 3000 && !(지시문앞 && 글정규화(b.text).includes(지시문앞))).sort((a, b) => b.n - a.n)[0];
    if (큰) return { 상태: '불완전', 보고서: 큰, 까닭: '진행 표시가 없는데 표 · 제목이 있는 보고서 덩이가 없다' };
  }
  return { 상태: '도는중' };
}

// 보낸목록(jsonl) → Map(키 → 합친 기록). 같은 키는 뒤 줄이 앞 줄의 칸을 덮는다. 깨진 줄은 건너뛴다
function 보낸목록읽기(글) {
  const 표 = new Map();
  for (const l of String(글 || '').split(/\r?\n/)) {
    if (!l.trim()) continue;
    let r;
    try { r = JSON.parse(l); } catch { continue; }
    if (!r || !r.날짜 || !r.회차) continue;
    const k = 키(r.날짜, r.회차);
    const 옛 = 표.get(k) || {};
    // GA3 · A4 — 새 발송(보낸때가 있거나 종료 → 도는 상태 전이)은 앞 시도의 시각 · 읽기 시도 · 결과 칸을 물려받지 않는다
    const 새발송 = '보낸때' in r || (끝난상태.has(옛.상태) && 도는상태.has(r.상태));
    const { 시작때: _a, 보낸때: _b, 읽기시도: _c, 까닭: _d, 앞상태: _e, 파일: _f, 글자: _g, 표: _h, ...바탕 } = 옛;
    const 앞 = 새발송 ? 바탕 : 옛;
    // GA8 — 때만 있는 발송 행은 그 때가 시작때다(이번 줄이 새 발송이면 되살리지 않는다)
    const 지킴 = !새발송 && 도는상태.has(앞.상태) && !앞.시작때 && !앞.보낸때 && 앞.때 && !('시작때' in r) && !('보낸때' in r) ? { 시작때: 앞.때 } : {};
    표.set(k, { ...앞, ...r, ...지킴, 키: k });
  }
  return 표;
}

const 끝난상태 = new Set(['받음', '버림', '보내기 전 실패', 'Gemini오류', 만료상태]);
const 다시못보냄 = new Set(['보냄', '계획기다림', '받음', '불완전', '보냄모름', '거절', '한도', 만료상태]);
const 도는상태 = new Set(['보냄', '계획기다림', '보냄모름', '불완전']);

/**
 * 미완결 대화가 하드 만료됐나 — { 만료: true, 까닭 } 또는 { 만료: false }.
 * 기준 시각은 연구를 시작한 때(시작때) → 보낸때 → 적은 때 순이다. 이미 끝난 상태 · 도는 상태가 아닌 줄은 만료시키지 않는다.
 */
function 만료판정(r, 지금 = Date.now()) {
  if (!r || 끝난상태.has(r.상태) || !도는상태.has(r.상태)) return { 만료: false };
  const 시도 = Number(r.읽기시도 || 0);
  if (Number.isFinite(시도) && 시도 >= MAX_READ_RETRIES) return { 만료: true, 까닭: `회차를 건너 읽기를 ${시도}번 헛침(max_retries = ${MAX_READ_RETRIES})` };
  const 기준 = Date.parse(r.시작때 || r.보낸때 || r.때 || '');
  if (Number.isFinite(기준) && Number.isFinite(지금) && 지금 - 기준 > HARD_TTL_MS) {
    return { 만료: true, 까닭: `보낸 지 ${Math.round((지금 - 기준) / 60_000)}분 — 하드 TTL ${HARD_TTL_MS / 3600_000}시간 초과` };
  }
  return { 만료: false };
}

// 그 계정에서 답 없이 도는 대화 수(보낸 지 6시간 안). GA9 · GA10 — 로컬 읽기 포기(읽기시도 한도 · 만료)는 원격 종료가 아니라
// 대화 주소 유무와 무관하게 6시간 창 동안 계정 자리를 차지한다
function 도는대화수(표, 계정, 지금) {
  return [...표.values()].filter((r) => r.계정 === 계정 && (도는상태.has(r.상태) || r.상태 === 만료상태)
    && 지금 - Date.parse(r.시작때 || r.보낸때 || r.때 || '') <= 도는창).length;
}

function 보내도되나(표, 날짜, 회차, 계정, 지금, 남의표들 = []) {
  const r = 표.get(키(날짜, 회차));
  if (r && 다시못보냄.has(r.상태)) return { 된다: false, 까닭: `이미 ${r.상태}${r.대화 ? ` · ${r.대화}` : ''} — 같은 회차는 다시 보내지 않는다`, 이미: true };
  const n = 계정 ? [표, ...남의표들].reduce((합, t) => 합 + 도는대화수(t, 계정, 지금), 0) : 0;
  if (n >= 도는한도) return { 된다: false, 까닭: `${계정}에서 답 없이 도는 대화가 ${n}개 — 보내지 않는다` };
  return { 된다: true };
}

// 읽을 대상 — 대화 주소가 있고 아직 못 받은 것. 지금을 주면 하드 만료된 줄도 뺀다(지금 없이 부르는 옛 순수 시험은 그대로).
const 읽을만한가 = (r, 지금) => !!(r && r.대화 && 도는상태.has(r.상태) && (지금 === undefined || !만료판정(r, 지금).만료));

/** 잠금 원문 풀기 — 첫 줄 시각(옛 꼴 `String(Date.now())`도 읽힌다), 둘째 줄 보유자 토큰. */
function 잠금풀기(원문) {
  const [첫 = '', 둘 = ''] = String(원문).split(/\r?\n/);
  const t = Number(첫.trim());
  return { 시각: Number.isFinite(t) && t > 0 ? t : null, 토큰: 둘.trim() || null };
}
/**
 * GA16 — 잠금 시각. 돌려줌 { 시각, 원문 } · 사라졌으면 { 없음: true } · 읽기 실패(EACCES · EPERM · EBUSY …)나 막 만들어진 빈 잠금이면 null(기다린다).
 */
function 잠금시각(f, 낡음ms) {
  let st, 원문;
  try { st = fs.statSync(f); 원문 = fs.readFileSync(f, 'utf8'); } catch (e) { return e && e.code === 'ENOENT' ? { 없음: true } : null; }
  const { 시각 } = 잠금풀기(원문);
  if (시각 !== null) return { 시각, 원문 };
  if (Date.now() - st.mtimeMs <= Math.min(낡음ms, 5000)) return null;
  return { 시각: st.mtimeMs, 원문 };
}
/** GA7 — 잠금 회수와 장부 바꾸기가 함께 쥐는 OS 잠금. */
const 장부구간 = (잠금, 기다림ms = 0) => OS잠금(`${잠금}.sqlite`, { 기다림ms });
/**
 * GE23 · GA70 — 낡은 잠금 회수. 남의 잠금을 잠깐이라도 옮기지 않는다: 장부구간(OS 잠금)을 쥔 한 회수자만
 * 잠금을 다시 읽어 여전히 낡았고 앞서 읽은 원문과 같을 때만 지운다. 돌려줌: 곧바로 다시 시도할지.
 */
function 낡은잠금회수(잠금, 낡음ms) {
  const 본것 = 잠금시각(잠금, 낡음ms);
  if (!본것) return false;
  if (본것.없음) return true;
  if (Date.now() - 본것.시각 <= 낡음ms) return false;
  const 구간 = 장부구간(잠금);
  if (구간.busy) return false;
  try {
    let 원문;
    try { 원문 = fs.readFileSync(잠금, 'utf8'); } catch (e) { return !!(e && e.code === 'ENOENT'); }
    if (원문 !== 본것.원문) return false;
    const 다시 = 잠금시각(잠금, 낡음ms);
    if (!다시 || 다시.없음) return !!(다시 && 다시.없음);
    if (Date.now() - 다시.시각 <= 낡음ms) return false;
    // GD19 — 지우지 않고 고유 이름으로 옮긴 뒤 여전히 그 만료 잠금인지 확인한다. 새 보유자 것이면 되돌리고 물러난다
    const 격리 = `${잠금}.reap.${process.pid}.${Date.now()}`;
    try { fs.renameSync(잠금, 격리); } catch (e) { return !!(e && e.code === 'ENOENT'); }
    let 옮긴것 = null;
    try { 옮긴것 = fs.readFileSync(격리, 'utf8'); } catch { /* 못 읽으면 남의 것으로 본다 */ }
    // 되돌릴 자리를 또 다른 보유자가 이미 쥐었으면, 옮겨진 잠금의 주인은 쓰기 직전 잠금확인에서 멈춘다
    if (옮긴것 !== 본것.원문) { try { fs.linkSync(격리, 잠금); } catch { /* 이미 새 보유자 */ } }
    fs.rmSync(격리, { force: true });
    return 옮긴것 === 본것.원문;
  } finally {
    구간.풀기();
  }
}
const 잠금토큰 = (잠금) => { try { return 잠금풀기(fs.readFileSync(잠금, 'utf8')).토큰; } catch { return null; } };
// 이 프로세스가 쥔 잠금 → 토큰(쓰기 직전 확인용)
const 쥔잠금 = new Map();
/** GA70 — 장부를 쓰기 직전 이 잠금이 아직 내 것인지 본다(회수 · 재획득된 남의 잠금 아래서 쓰지 않는다). */
function 잠금확인(파일) {
  const 잠금 = `${파일}.lock`;
  const 내것 = 쥔잠금.get(잠금);
  if (!내것 || 잠금토큰(잠금) !== 내것) throw Object.assign(new Error(`보낸목록 잠금을 잃었다: ${잠금}`), { code: 'LEDGER_LOCK_LOST' });
}

/** GD19 — 덧붙일 글을 임시 파일에 합쳐 쓰고, 잠금이 아직 내 것일 때만 renameSync로 바꾼다. 앞 줄이 줄바꿈 없이 끝났으면 줄부터 바꾼다(GE26). */
function 장부덧붙이기(파일, 글) {
  const 앞 = 장부글(파일) || '';
  const 임시 = `${파일}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(임시, `${앞}${앞 && !앞.endsWith('\n') ? '\n' : ''}${글}\n`);
    const 구간 = 장부구간(`${파일}.lock`, 5000);
    if (구간.busy) throw Object.assign(new Error(`보낸목록 쓰기 잠금이 바쁘다: ${파일}`), { code: 'LEDGER_LOCK_BUSY' });
    try { 잠금확인(파일); fs.renameSync(임시, 파일); } finally { 구간.풀기(); }
  } catch (e) { fs.rmSync(임시, { force: true }); throw e; }
}

/**
 * 보낸목록 잠금 — <목록>.lock을 'wx'로 만들어 쥔 동안만 읽고 덧붙인다(청소 · 읽기 · 보내기가 같은 장부를 동시에 쓰는 경쟁 방지).
 * 낡은 잠금(1분 넘게 남은 것)은 회수한다. 10초 안에 못 얻으면 던진다.
 */
function 장부잠금(파일, fn, { 기다림ms = 10_000, 낡음ms = 60_000 } = {}) {
  const 잠금 = `${파일}.lock`;
  fs.mkdirSync(path.dirname(파일), { recursive: true });
  const 끝 = Date.now() + 기다림ms;
  // GA70 — 고유 토큰을 시각 다음 줄에 적는다(첫 줄은 시각이라 옛 꼴과 호환)
  const 토큰 = `${process.pid}-${crypto.randomUUID()}`;
  for (;;) {
    try { const fd = fs.openSync(잠금, 'wx'); try { fs.writeSync(fd, `${Date.now()}\n${토큰}`); } finally { fs.closeSync(fd); } break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (낡은잠금회수(잠금, 낡음ms)) continue;
      if (Date.now() > 끝) throw Object.assign(new Error(`보낸목록 잠금을 ${기다림ms / 1000}초 동안 얻지 못했다: ${잠금}`), { code: 'LEDGER_LOCK_BUSY' });
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
  const 앞선것 = 쥔잠금.get(잠금);
  쥔잠금.set(잠금, 토큰);
  try { 잠금확인(파일); return fn(); } finally {
    if (앞선것 === undefined) 쥔잠금.delete(잠금); else 쥔잠금.set(잠금, 앞선것);
    // 내 토큰일 때만 지운다 — 그사이 회수 · 재획득된 남의 잠금은 건드리지 않는다
    if (잠금토큰(잠금) === 토큰) fs.rmSync(잠금, { force: true });
  }
}

/** 장부 글 읽기 — 파일이 없을 때(ENOENT)만 빈 글이다. 권한 · 잠김 같은 그 밖의 읽기 실패는 던진다(빈 결과로 끝 코드 0을 내지 않는다). */
function 장부글(파일) {
  try { return fs.readFileSync(파일, 'utf8'); } catch (e) {
    if (e && e.code === 'ENOENT') return null;
    throw Object.assign(new Error(`보낸목록을 읽지 못했다(${e.code || e.message}): ${파일}`), { code: e.code || 'LEDGER_READ_FAILED' });
  }
}

/**
 * 보낸목록 청소 — 하드 만료된 미완결 줄마다 expired_dead_letter 한 줄을 덧붙인다(같은 키는 뒤 줄이 앞 줄을 덮는다).
 * 잠금 안에서 최신 장부를 다시 읽고 판정하므로, 그사이 「받음」이 된 줄 뒤에 만료를 덧붙이지 않는다.
 * 돌려줌: { 목록경로, 마감: [{ 키, 날짜, 회차, 앞상태, 까닭 }] }. 파일이 없으면 빈 마감. 그 밖의 읽기 실패는 던진다.
 */
function 보낸목록청소({ 목록경로 = null, 지금 = Date.now() } = {}) {
  const 파일 = 목록경로 || 보낸목록경로();
  if (장부글(파일) === null) return { 목록경로: 파일, 마감: [] };
  return 장부잠금(파일, () => {
    const 글 = 장부글(파일);
    if (글 === null) return { 목록경로: 파일, 마감: [] };
    const 마감 = [];
    const 줄들 = [];
    for (const r of 보낸목록읽기(글).values()) {
      const 판 = 만료판정(r, 지금);
      if (!판.만료) continue;
      마감.push({ 키: r.키, 날짜: r.날짜, 회차: r.회차, 앞상태: r.상태, 까닭: 판.까닭 });
      줄들.push(JSON.stringify({ 날짜: r.날짜, 회차: r.회차, 상태: 만료상태, 앞상태: r.상태, 까닭: 판.까닭, 때: new Date(지금).toISOString() }));
    }
    if (줄들.length) 장부덧붙이기(파일, 줄들.join('\n'));
    return { 목록경로: 파일, 마감 };
  });
}

// 실행기 출력의 단계 줄들({"step": …})
function 단계들(출력) {
  const out = [];
  for (const l of String(출력 || '').split(/\r?\n/)) {
    const i = l.indexOf('{"step"');
    if (i < 0) continue;
    try { out.push(JSON.parse(l.slice(i))); } catch { /* 잘린 줄 */ }
  }
  return out;
}

// 보내기 실행 결과 → 보낸목록에 적을 상태. 표시있음 = 보내기 누르기 직전에 쓰는 보냄 표시가 남았나
function 보내기결과(단계, 표시있음) {
  const 끝 = 단계.filter((s) => ['연구시작', '계획기다림', '실패'].includes(s.step)).pop();
  const 누름 = 표시있음 || 단계.some((s) => s.step === '누름');
  const 대화 = (단계.filter((s) => s.url && /\/app\/[0-9a-f]+/.test(s.url)).pop() || {}).url || null;
  const 제목 = (단계.filter((s) => s.제목).pop() || {}).제목 || null;
  if (끝 && 끝.step === '연구시작') return { 상태: '보냄', 대화, 제목 };
  if (끝 && 끝.step === '계획기다림') return { 상태: '계획기다림', 대화, 제목, 까닭: 끝.why };
  const 종류 = 끝 ? 끝.kind || '실패' : '';
  const 까닭 = 끝 ? 끝.why : '실행기 출력에 끝 단계가 없다';
  if (종류 === '거절') return { 상태: '거절', 대화, 까닭, 막힘: true };
  if (종류 === '한도') return { 상태: 누름 ? '한도' : '보내기 전 실패', 대화, 까닭, 막힘: true };
  // 오류 답은 연구가 시작되지 않은 것 — 다시못보냄에 넣지 않아 다음 부름이 다시 보낼 수 있다(12-01 카본 딥리서치 오류)
  if (종류 === 'Gemini오류') return { 상태: 'Gemini오류', 대화, 까닭, 막힘: true };
  if (종류 === 'sorry') return { 상태: 누름 ? '보냄모름' : '보내기 전 실패', 대화, 까닭, 막힘: true, sorry: true };
  if (누름) return { 상태: '보냄모름', 대화, 제목, 까닭: `${까닭} — 누른 뒤라 다시 보내지 않는다` };
  return { 상태: '보내기 전 실패', 까닭, 막힘: 종류 === '멈춤' };
}

// 판단 함수 소스 — 페이지 스크립트에 그대로 붙는다(카본 고르기는 아르곤웹과 같은 함수)
const 판단함수 = [아르곤웹.글정규화, 아르곤웹.카본인가, 아르곤웹.수준순위, 아르곤웹.가장높은수준, 아르곤웹.카본모드맞나, 보고서인가, 끝남판정, 작업탭그리기];
function 글정규화(t) { return 아르곤웹.글정규화(t); }
function 판단머리() {
  return `const 진행꼴 = ${진행꼴.toString()};\nconst 버림시간 = ${버림시간};\n`
    + 판단함수.map((f) => `const ${f.name} = ${f.toString()};`).join('\n');
}
function 페이지글(본문파일, JOB) {
  return `globalThis.JOB = ${JSON.stringify(JOB)};\n${판단머리()}\n${fs.readFileSync(본문파일, 'utf8')}`;
}

// 보고서 파일 글
function 보고서글(r, 본문, 링크들 = []) {
  return [
    `# ${설정.이름} ${r.날짜} ${r.회차} 회차`,
    '',
    `- 대화: ${r.대화 || '모름'}`,
    `- 계정: ${r.계정 || '모름'}(${r.줄 || `gemini-${설정.줄}`}) · 보낸 때 ${r.보낸때 ? 서울(Date.parse(r.보낸때)) : '모름'} · 받은 때 ${서울()}`,
    `- 조사 기간: ${r.기간 || '모름'}`,
    '- 숫자 · 주소는 Gemini가 모은 것이다 — 기획에 쓰기 전에 원자료(게시물 · 공식 발표)로 다시 확인한다.',
    '',
    String(본문 || '').trim(),
    '',
    ...(링크들.length ? ['## 화면의 출처 링크', '', ...링크들.map((h) => `- ${h}`), ''] : []),
  ].join('\n');
}

// ── 바깥(차례 · ego · 파일) ──

function 차례(args) {
  const r = spawnSync('python', ['-X', 'utf8', 차례경로(), 'gemini', ...args], { encoding: 'utf8', windowsHide: true, timeout: 60_000 });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}`.trim() };
}
function 차례경로() { return process.env.SYNK_CHARYE_PY || path.join(require('node:os').homedir(), 'Documents', 'synk-vendor', '_공용차례', '차례.py'); }

// 줄 a를 기다린다 — 마감(ms)이 오면 기다림을 끄고 번호표를 지운 뒤 false
function a줄기다리기(이름, 할일, 마감) {
  return new Promise((resolve, reject) => {
    const child = spawn('python', ['-X', 'utf8', 차례경로(), 'gemini', '기다리기', 이름, 할일, '--줄', 설정.줄], { windowsHide: true });
    const 흘림 = (d) => { for (const l of String(d).split(/\r?\n/)) if (l.trim()) console.log(`  차례 · ${l.trim()}`); };
    child.stdout.on('data', 흘림);
    child.stderr.on('data', 흘림);
    const 끔 = setTimeout(() => { try { child.kill(); } catch { /* 이미 끝남 */ } }, Math.max(1000, 마감 - Date.now()));
    child.on('error', (e) => { clearTimeout(끔); reject(e); });
    child.on('close', (code) => {
      clearTimeout(끔);
      if (code === 0) return resolve(true);
      차례(['내려놓기', 이름]); // 번호표가 남지 않게(잡았을 수도 있는 잠금도 함께)
      if (Date.now() >= 마감 - 1500) return resolve(false);
      reject(new Error(`차례 기다리기가 ${code}로 끝남`));
    });
  });
}

function 줄a() {
  const 끝줄 = String(차례(['줄들']).out || '').trim().split(/\r?\n/).pop() || '';
  try { const v = JSON.parse(끝줄); if (Array.isArray(v)) return v.find((l) => l.줄 === `gemini-${설정.줄}`) || null; } catch { /* 옛 판 */ }
  return null;
}

// ego 페이지 스크립트 한 번 — 두 관을 합쳐 읽는다(ego는 console 출력을 표준 오류로 낸다). 원문은 날짜 폴더 카본조사_실행/에
// 이 PC의 ego 동시 상한(축 3-C, lib/ego차례.js) 안에서 돈다 — 수요 스캔과 PATH 카본조사(tools/path자료/카본조사.js)가 모두 여기를 지난다.
// 기다림 상한을 넘겨도 예약을 날리지 않고 진행한다(Fail-Open).
function ego돌리기(script, 원문경로, 상한ms, 서버 = '') {
  return require('../lib/ego차례.js').ego실행감싸기({ tag: 'carbon-research' }, () => ego한번(script, 원문경로, 상한ms, 서버));
}

async function ego한번(script, 원문경로, 상한ms, 서버 = '') {
  fs.mkdirSync(path.dirname(원문경로), { recursive: true });
  fs.writeFileSync(원문경로, '');
  if (!서버 && !process.env.NODE_TEST_CONTEXT) await prepareEgo().catch(() => {});
  return new Promise((resolve) => {
    const child = spawn(서버 ? `ego-browser --ego-server-name=${서버} nodejs` : 'ego-browser nodejs', { shell: true, windowsHide: true });
    let 출력 = '';
    const 받기 = (d) => {
      출력 += d.toString('utf8');
      fs.appendFileSync(원문경로, d);
      for (const l of d.toString('utf8').split(/\r?\n/)) { const i = l.indexOf('{"step"'); if (i >= 0) console.log(`    ${l.slice(i, i + 400)}`); }
    };
    child.stdout.on('data', 받기);
    child.stderr.on('data', 받기);
    child.stdin.on('error', () => {});
    const 끔 = setTimeout(() => { spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }); }, 상한ms);
    child.on('close', (code) => { clearTimeout(끔); resolve({ code, 출력 }); });
    child.on('error', (e) => { clearTimeout(끔); resolve({ code: null, 출력: `${출력}\n${e.message}` }); });
    child.stdin.end(script);
  });
}

/**
 * r5 GA1 · GA10 · GA12 — 한 (날짜, 회차)의 발송 세대들. 보낸때 칸이 있는 줄마다 새 세대(같은 보낸때를 다시 적은 줄은 같은 세대)이고,
 * 세대마다 그 세대 동안 적힌 대화 값을 모은다. 돌려줌: [{ 보낸때, 대화들: Set }].
 */
function 발송세대들(글, k) {
  const 세대 = [];
  for (const l of String(글 || '').split(/\r?\n/)) {
    if (!l.trim()) continue;
    let r;
    try { r = JSON.parse(l); } catch { continue; }
    if (!r || !r.날짜 || !r.회차 || 키(r.날짜, r.회차) !== k) continue;
    const 끝 = 세대[세대.length - 1];
    if ('보낸때' in r && !(끝 && r.보낸때 && 끝.보낸때 === r.보낸때)) 세대.push({ 보낸때: r.보낸때 ?? null, 대화들: new Set() });
    const 지금 = 세대[세대.length - 1];
    if (지금 && r.대화) 지금.대화들.add(r.대화);
  }
  return 세대;
}
/**
 * r5 GA1 · GA10 · GA12 — 늦게 온 받음 줄이 지금 장부의 발송과 같은 시도인가.
 * ① 읽은보낸때(읽기를 시작할 때의 보낸때)를 적었으면 지금 보낸때와 같아야 한다.
 * ② 대화가 어느 한쪽이라도 있으면 양쪽 모두 같은 대화여야 하고, 재발송 뒤에는 앞 세대가 같은 대화를 썼다면 읽은보낸때로 이번 발송임을 밝혀야 한다.
 * ③ 양쪽 모두 대화가 없으면 단일 발송이거나 읽은보낸때가 지금 보낸때와 정확히 같을 때만 같은 시도다.
 */
function 같은발송인가(줄, 지금기록, 세대들) {
  if ('읽은보낸때' in 줄 && (줄.읽은보낸때 ?? null) !== (지금기록.보낸때 ?? null)) return false;
  const 명시 = Boolean(줄.읽은보낸때 && 지금기록.보낸때 && 줄.읽은보낸때 === 지금기록.보낸때);
  const 재발송 = 세대들.length >= 2;
  if (줄.대화 || 지금기록.대화) {
    if (!(줄.대화 && 지금기록.대화 && 줄.대화 === 지금기록.대화)) return false;
    return !재발송 || 명시 || !세대들.slice(0, -1).some((g) => g.대화들.has(줄.대화));
  }
  return !재발송 || 명시;
}

/**
 * 보낸목록에 한 줄 덧붙인다(잠금 안). 조건(최신 기록) → 거짓이면 덧붙이지 않는다 — 만료 · 읽기 시도 같은 줄이 그사이 끝난 기록을 덮지 않게.
 * 돌려줌: 덧붙였으면 true.
 */
function 목록더하기(줄, { 조건 = null } = {}) {
  fs.mkdirSync(뿌리(), { recursive: true });
  const 파일 = 보낸목록경로();
  return 장부잠금(파일, () => {
    const 글 = 장부글(파일);
    const 지금기록 = 글 === null ? null : 보낸목록읽기(글).get(키(줄.날짜, 줄.회차)) || null;
    if (조건 && !조건(지금기록)) return false;
    // r5 GA1 — 읽기를 시작한 뒤 재발송이 일어났으면(읽은보낸때 ≠ 지금 보낸때) 그 읽기 결과는 지금 발송의 것이 아니다
    if (지금기록 && !('보낸때' in 줄) && '읽은보낸때' in 줄 && (줄.읽은보낸때 ?? null) !== (지금기록.보낸때 ?? null)) return false;
    // GA10 · GA11 · A1 · A5 — 받음 · expired_dead_letter는 영구 종결이라 어떤 늦은 쓰기도 받지 않고,
    // 버림 · 오류 같은 재발송 가능 종결도 명시적 새 발송(보낸때) 밖의 늦은 상태 · 메타 쓰기는 받지 않는다
    // GA7 — 단, 재발송 가능 오류(Gemini오류 등) 뒤에 같은 발송 시도의 정상 수신이 오면 받음으로 끝낸다.
    // r5 GA1 · GA10 · GA12 — 같은 시도는 발송 세대(읽은보낸때 = 읽기를 시작할 때의 보낸때)와 대화로 함께 증명한다
    const 같은시도받음 = !!지금기록 && !다시못보냄.has(지금기록.상태) && 줄.상태 === '받음' && !('보낸때' in 줄) && 같은발송인가(줄, 지금기록, 발송세대들(글, 키(줄.날짜, 줄.회차)));
    if (지금기록 && 끝난상태.has(지금기록.상태) && !같은시도받음 && (다시못보냄.has(지금기록.상태) || !('보낸때' in 줄))) return false;
    장부덧붙이기(파일, JSON.stringify({ ...줄, 때: new Date().toISOString() }));
    return true;
  });
}
function 목록() { try { return 보낸목록읽기(fs.readFileSync(보낸목록경로(), 'utf8')); } catch { return new Map(); } }
// 같은 Gemini 계정을 쓰는 다른 갈래의 보낸목록(도는 대화 넷 한도를 함께 센다)
function 남의목록들() {
  return (설정.함께셀목록() || []).filter((f) => path.resolve(f) !== path.resolve(보낸목록경로())).map((f) => { try { return 보낸목록읽기(fs.readFileSync(f, 'utf8')); } catch { return new Map(); } });
}
function 기록더하기(날짜, 줄) {
  fs.mkdirSync(날짜폴더(날짜), { recursive: true });
  fs.appendFileSync(path.join(날짜폴더(날짜), '기록.jsonl'), JSON.stringify({ t: new Date().toISOString(), 곳: '카본조사', ...줄 }) + '\n');
}
const 표시경로 = (날짜, 회차) => path.join(날짜폴더(날짜), `카본조사_${회차}.보냄.json`);
const 원문경로 = (날짜, 명령) => path.join(날짜폴더(날짜), '카본조사_실행', `${new Date().toISOString().replace(/[:.]/g, '-')}-${명령}.log`);

// 차례를 잡고(a 줄 계정 확인) 일을 한 뒤 내려놓는다. 일 = async (줄정보) => …
async function 차례안에서(이름, 할일, 마감, 일) {
  const a = 줄a();
  if (a && a.꺼짐) return { 막힘: `${설정.줄} 줄이 꺼져 있다 — ${a.꺼진까닭 || `gemini-${설정.줄}.off`}` };
  const 잡음 = await a줄기다리기(이름, 할일, 마감);
  if (!잡음) return { 바쁨: true };
  const 살 = setInterval(() => { 차례(['살아있음', 이름]); }, 150_000);
  try {
    const 줄글 = 차례(['계정', 이름]).out;
    const 줄 = 아르곤웹.줄표(줄글), 계정 = 아르곤웹.계정이름(줄글), u = 아르곤웹.계정번호(줄글), 서버 = 아르곤웹.줄서버(줄글);
    if (줄 !== `gemini-${설정.줄}` || !계정 || u === null) return { 막힘: `잡은 줄이 ${설정.줄}가 아니거나 계정을 못 읽음: ${줄글.split(/\r?\n/).pop()}` };
    return await 일({ 줄, 계정, u, 서버 });
  } finally {
    clearInterval(살);
    console.log(`  차례 · ${차례(['내려놓기', 이름]).out.split(/\r?\n/).pop()}`);
  }
}

function sorry끄기(이름) {
  try { 아르곤웹.줄끄기(`로봇 확인(sorry) · 카본조사 ${이름} — 같은 회선이라 모든 줄. Gemini 첫 화면을 한 번만 열어 보고 풀렸으면 켠다(현장 노트 gemini_사진)`, '모두'); } catch { /* 알림만 */ }
}

async function 보내기(o) {
  const 회차 = String(o.회차 || '');
  if (!회차) { console.error('--회차가 없다'); return 2; }
  const 날짜 = o.날짜 || 오늘();
  const 기간 = 회차기간(날짜, 회차, o.꼴, Date.now());
  const 지시문 = 지시문채우기(fs.readFileSync(설정.틀경로, 'utf8'), { 기간시작: 기간.기간시작, 기간끝: 기간.기간끝, 앞회차: 기간.앞회차글, 날짜, 회차, ...설정.값 });
  const 시작 = Date.now();
  const 표 = 목록();
  const 표시 = 표시경로(날짜, 회차);
  if (fs.existsSync(표시) && !(표.get(키(날짜, 회차)) || {}).상태) {
    // 앞 실행이 누른 뒤 죽었다 — 목록에 올리고 다시 보내지 않는다
    let m = {};
    try { m = JSON.parse(fs.readFileSync(표시, 'utf8')); } catch { /* 깨진 표시 */ }
    목록더하기({ 날짜, 회차, 상태: '보냄모름', 대화: m.대화 || null, 계정: m.계정 || null, 보낸때: m.보낸때 || null, 까닭: '보냄 표시만 남음(앞 실행이 누른 뒤 끝남)' });
  }
  const 미리 = 보내도되나(목록(), 날짜, 회차, '', Date.now());
  if (!미리.된다) { console.log(`건너뜀 · ${날짜} ${회차} — ${미리.까닭}`); 기록더하기(날짜, { 명령: '보내기', 회차, 결과: '건너뜀', 까닭: 미리.까닭 }); return 0; }
  const 이름 = `${설정.머리}-${회차}-${process.pid}`;
  const 마감 = Date.now() + Number(o.차례기다림 || 15) * 60_000;
  console.log(`${설정.이름} 보내기 · ${날짜} ${회차} 회차(꼴 ${기간.꼴}) · 기간 ${기간.기간시작} ~ ${기간.기간끝} · 지시문 ${지시문.length}자`);
  let 결과 = null;
  const 차 = await 차례안에서(이름, `${설정.이름} 딥리서치 보내기 ${날짜} ${회차}`, 마감, async ({ 줄, 계정, u, 서버 }) => {
    const 판 = 보내도되나(목록(), 날짜, 회차, 계정, Date.now(), 남의목록들());
    if (!판.된다) return { 판 };
    const JOB = 보내기일감({ 날짜, 회차, 계정, u, 지시문, 표시 });
    console.log(`  ${서울().slice(11)} 잡음 · ${줄} ${계정} /u/${u} · 공간 ${설정.공간}`);
    const run = await ego돌리기(페이지글(보내기글, JOB), 원문경로(날짜, `보내기_${회차}`), 15 * 60_000, 서버);
    결과 = 보내기결과(단계들(run.출력), fs.existsSync(표시));
    let m = {};
    try { m = JSON.parse(fs.readFileSync(표시, 'utf8')); } catch { /* 보내기 전 실패면 표시가 없다 */ }
    // 「보냄」(연구 시작까지 확인)이면 그 시각을 시작때로 남기고, 그 밖의 재전송 결과(보냄모름·계획기다림 등)면 앞 대화의 낡은 시작때를 비운다(2차 교차 검수 GB1 · r2 GA1).
    목록더하기({ 날짜, 회차, 꼴: 기간.꼴, 상태: 결과.상태, 대화: 결과.대화 || m.대화 || null, 제목: 결과.제목 || null, 계정, 줄, u, 보낸때: m.보낸때 || null, 시작때: 결과.상태 === '보냄' ? new Date().toISOString() : null, 지시문앞: 글정규화(지시문).slice(0, 40), 기간: `${기간.기간시작} ~ ${기간.기간끝}`, ...(결과.까닭 ? { 까닭: 결과.까닭 } : {}) });
    if (결과.sorry) sorry끄기(이름);
    return { 결과 };
  });
  const 초 = Math.round((Date.now() - 시작) / 1000);
  if (차.바쁨) { console.log(`차례 바쁨 · ${설정.줄} 줄을 ${o.차례기다림 || 15}분 안에 못 잡음 — 보내지 않음`); 기록더하기(날짜, { 명령: '보내기', 회차, 결과: '차례 바쁨', 초 }); return 5; }
  if (차.막힘) { console.log(`막힘 · ${차.막힘}`); 기록더하기(날짜, { 명령: '보내기', 회차, 결과: '막힘', 까닭: 차.막힘, 초 }); return 3; }
  if (차.판) { console.log(`안 보냄 · ${차.판.까닭}`); 기록더하기(날짜, { 명령: '보내기', 회차, 결과: 차.판.이미 ? '건너뜀' : '막힘', 까닭: 차.판.까닭, 초 }); return 차.판.이미 ? 0 : 3; }
  const r = 차.결과;
  console.log(`${r.상태} · ${날짜} ${회차}${r.대화 ? ` · ${r.대화}` : ''}${r.제목 ? ` · 「${r.제목}」` : ''}${r.까닭 ? ` · ${r.까닭}` : ''} · ${초}초`);
  기록더하기(날짜, { 명령: '보내기', 회차, 결과: r.상태, 대화: r.대화 || null, 까닭: r.까닭 || null, 초 });
  if (r.상태 === '보냄' || r.상태 === '계획기다림') return 0;
  if (r.막힘 || r.상태 === '보냄모름') return 3;
  return 1;
}

// 페이지 스크립트에 넘길 JOB — 칸 이름은 보내기.mjs · 읽기.mjs 머리의 「JOB = { … }」와 같다(시험이 대조한다)
function 보내기일감({ 날짜, 회차, 계정, u, 지시문, 표시 }) {
  return { u, account: 계정, space: 설정.공간, profile: 아르곤웹.기본프로필, prompt: 지시문, mark: 슬래시(표시), shots: 슬래시(path.join(날짜폴더(날짜), '카본조사_그림')), piece: `${날짜}_${회차}`, model: 설정.모델 || '', level: 설정.수준 || '' };
}
function 받을곳경로(r) { return path.join(날짜폴더(r.날짜), `카본조사_${r.회차}.본문.tmp.md`); }
function 읽기일감(r, { 계정, u }, id) {
  const 폴더 = 날짜폴더(r.날짜);
  return {
    u, account: 계정, space: 설정.공간, profile: 아르곤웹.기본프로필, url: `https://gemini.google.com/u/${u}/app/${id}`, id, 제목: r.제목 || '', 지시문앞: r.지시문앞 || '',
    // 버림(두 시간) · 옛 탭 판단은 연구를 시작한 때부터 — 읽기에서 늦게 눌렀으면 그때
    보낸때: Date.parse(r.시작때 || r.보낸때 || r.때 || '') || null,
    받을곳: 슬래시(받을곳경로(r)), 덩이폴더: 슬래시(path.join(폴더, `카본조사_${r.회차}_덩이`)),
    shots: 슬래시(path.join(폴더, '카본조사_그림')), piece: `${r.날짜}_${r.회차}`, 계획기다림: r.상태 === '계획기다림',
  };
}

// 한 대화 읽기(차례 안) — 결과 { 상태, 글자?, 표?, 파일?, 까닭? }
async function 한건읽기(r, 줄정보) {
  const { 계정, u, 서버 } = 줄정보;
  // r5 GA1 · GA12 — 읽기를 시작할 때의 발송 스냅샷. 결과를 적을 때 함께 넘겨 그사이 재발송된 발송에 섞이지 않게 한다
  const 시도 = { 대화: r.대화 || null, 읽은보낸때: r.보낸때 ?? null };
  const 거절됨 = () => { const 최신 = 목록().get(키(r.날짜, r.회차)); return { 상태: (최신 && 최신.상태) || r.상태, 까닭: '장부 반영 거절(다른 회차 선행 종결 또는 재발송)' }; };
  // 다른 계정으로 보낸 대화(손 시험 등)는 이 줄로 열 수 없다. 이름을 대고 읽으면 막힘, --밀린이면 건너뛴다(아래 읽기).
  if (r.계정 && r.계정 !== 계정) return { 상태: r.상태, 까닭: `보낸 계정(${r.계정})과 ${설정.줄} 줄 계정(${계정})이 다르다 — 읽지 않음`, 막힘: true, 다른계정: true };
  const id = (/\/app\/([0-9a-f]+)/.exec(r.대화 || '') || [])[1];
  if (!id) return { 상태: r.상태, 까닭: '대화 주소가 없다', 막힘: true };
  // 하드 만료(6시간 · 읽기 두 번 헛침)면 ego를 띄우지 않고 영구 종결한다
  const 만료 = 만료판정(r, Date.now());
  if (만료.만료) {
    // 잠금 안에서 최신 기록이 아직 만료 대상일 때만 마감한다(그사이 다른 읽기가 받음을 적었으면 그대로 둔다)
    const 적음 = 목록더하기({ 날짜: r.날짜, 회차: r.회차, 상태: 만료상태, 앞상태: r.상태, 까닭: 만료.까닭 }, { 조건: (최신) => 만료판정(최신, Date.now()).만료 });
    if (!적음) return { 상태: r.상태, 까닭: '다른 회차가 먼저 이 대화를 끝냈다 — 만료로 덮지 않음' };
    return { 상태: 만료상태, 까닭: 만료.까닭 };
  }
  const 폴더 = 날짜폴더(r.날짜);
  const 받을곳 = 받을곳경로(r);
  try { fs.rmSync(받을곳, { force: true }); } catch { /* 없음 */ }
  const JOB = 읽기일감(r, { 계정, u }, id);
  const run = await ego돌리기(페이지글(읽기글, JOB), 원문경로(r.날짜, `읽기_${r.회차}`), 10 * 60_000, 서버);
  const 단 = 단계들(run.출력);
  const 끝 = 단.filter((s) => s.step === '판정' || s.step === '실패' || s.step === '연구시작').pop();
  if (!끝) return { 상태: r.상태, 까닭: `실행기 출력에 끝 단계가 없다(코드 ${run.code})` };
  if (끝.step === '실패') {
    if (끝.kind === 'sorry') sorry끄기(`읽기 ${r.날짜} ${r.회차}`);
    return { 상태: r.상태, 까닭: 끝.why, 막힘: ['sorry', '멈춤'].includes(끝.kind) };
  }
  if (끝.step === '연구시작') {
    if (!목록더하기({ 날짜: r.날짜, 회차: r.회차, 상태: '보냄', 제목: 끝.제목 || r.제목 || null, 시작때: new Date().toISOString(), 까닭: '읽기에서 「연구 시작」을 누름', 읽은보낸때: 시도.읽은보낸때 })) return 거절됨();
    return { 상태: '보냄', 까닭: '계획만 뜬 대화 — 읽기에서 「연구 시작」을 눌렀다' };
  }
  const 상태 = 끝.상태;
  if (끝.제목 && !r.제목) { 목록더하기({ 날짜: r.날짜, 회차: r.회차, 제목: 끝.제목, 읽은보낸때: 시도.읽은보낸때 }); r.제목 = 끝.제목; } // 카드를 여는 다음 읽기가 쓴다
  if (상태 === '받음' || 상태 === '불완전') {
    let 본문 = '';
    try { 본문 = fs.readFileSync(받을곳, 'utf8'); } catch { /* 없음 */ }
    if (본문) {
      const 파일 = path.join(폴더, 상태 === '받음' ? `카본조사_${r.회차}.md` : `_불완전_카본조사_${r.회차}.md`);
      fs.writeFileSync(파일, 보고서글({ ...r, 대화: JOB.url }, 본문, 끝.링크들 || []), 'utf8');
      fs.rmSync(받을곳, { force: true });
      // r4 GA6 · r5 GA1 · GA12 — 읽은 대화와 발송 세대를 함께 적어야 Gemini오류 뒤 같은 시도의 받음으로 증명되고, 거절되면 받음이라 답하지 않는다
      const 적음 = 목록더하기({ 날짜: r.날짜, 회차: r.회차, 상태, ...시도, 파일: 슬래시(파일), 글자: 끝.글자, 표: 끝.표, ...(끝.까닭 ? { 까닭: 끝.까닭 } : {}) });
      if (!적음) return { ...거절됨(), 파일 };
      return { 상태, 글자: 끝.글자, 표: 끝.표, 파일, 까닭: 끝.까닭 };
    }
    return { 상태: r.상태, 까닭: '판정은 됐는데 본문 파일이 없다' };
  }
  if (상태 === '버림' || 상태 === 'Gemini오류') {
    if (!목록더하기({ 날짜: r.날짜, 회차: r.회차, 상태, ...시도, 까닭: 끝.까닭 })) return 거절됨();
    return { 상태, 까닭: 끝.까닭, 막힘: true };
  }
  return { 상태: r.상태, 까닭: 끝.까닭 || '아직 도는 중' };
}

async function 읽기(o) {
  const 시작 = Date.now();
  const 기다림 = Number(o.기다림 || 0) * 60_000;
  const 간격 = Math.max(1, Number(o.간격 || 8)) * 60_000;
  const 마감 = 시작 + (기다림 || 20 * 60_000);
  const 회차 = o.회차 ? String(o.회차) : '';
  const 날짜 = o.날짜 || 오늘();
  if (!회차 && !o.밀린) { console.error('--회차 또는 --밀린이 있어야 한다'); return 2; }
  const 대상키 = () => {
    const 표 = 목록();
    const ks = new Set();
    if (회차) ks.add(키(날짜, 회차));
    if (o.밀린) for (const [k, r] of 표) if (읽을만한가(r)) ks.add(k);
    return [...ks].map((k) => 표.get(k) || { 키: k });
  };
  // --밀린에서 다른 계정 대화는 건너뛴다 — 12-01 05 회차에서 다른 계정 시험 대화 하나가 밀린 읽기 전체를 끝 코드 3으로 막았다
  const 건너뜀 = new Map();
  const 볼것 = (r) => 읽을만한가(r) && !건너뜀.has(r.키);
  const 처음 = 대상키();
  if (회차 && !(처음.find((r) => r.키 === 키(날짜, 회차)) || {}).상태) { console.log(`보낸 기록 없음 · ${날짜} ${회차}`); 기록더하기(날짜, { 명령: '읽기', 회차, 결과: '보낸 기록 없음' }); return 2; }
  let 바퀴 = 0;
  const 열어본 = new Set(); // 이번 부름에서 실제로 열어 본(한건읽기를 시도한) 대화 — 읽기 시도는 이것만 센다
  for (;;) {
    바퀴 += 1;
    const 남은 = 대상키().filter(볼것).slice(0, 6); // 한 차례 읽기 여섯 번까지(공용 차례 README)
    const 받은 = 대상키().filter((r) => 끝난상태.has(r.상태) || ['거절', '한도'].includes(r.상태));
    if (!남은.length) {
      for (const r of 받은) console.log(`${r.상태} · ${r.날짜} ${r.회차}${r.파일 ? ` · ${r.파일}` : ''}${r.까닭 ? ` · ${r.까닭}` : ''}`);
      for (const [k, 까닭] of 건너뜀) console.log(`건너뜀 · ${k.replace('|', ' ')} · ${까닭}`);
      // --밀린이 함께 마감한 좀비(expired_dead_letter)는 이번 부름의 실패로 세지 않는다 — 이름을 댄 회차만 받음이어야 한다
      const 다 = 대상키().filter((r) => !건너뜀.has(r.키) && !(r.상태 === 만료상태 && r.키 !== 키(날짜, 회차))).every((r) => r.상태 === '받음');
      기록더하기(날짜, { 명령: '읽기', 회차: 회차 || '밀린', 결과: 다 ? '받음' : '끝(받음 아님)', ...(건너뜀.size ? { 건너뜀: [...건너뜀.keys()] } : {}), 초: Math.round((Date.now() - 시작) / 1000) });
      return 다 ? 0 : 3;
    }
    const 이름 = `${설정.머리}-read-${process.pid}`;
    let 막힘 = '';
    const 차 = await 차례안에서(이름, `${설정.이름} 딥리서치 읽기 ${남은.map((r) => `${r.날짜} ${r.회차}`).join(' · ')}`, 마감, async (줄정보) => {
      for (const r of 남은) {
        console.log(`  ${서울().slice(11)} 읽기 · ${r.날짜} ${r.회차} · ${r.대화}`);
        열어본.add(r.키);
        const x = await 한건읽기(r, 줄정보);
        if (x.다른계정 && r.키 !== 키(날짜, 회차)) { console.log(`  → 건너뜀 · ${x.까닭}`); 건너뜀.set(r.키, x.까닭); continue; }
        console.log(`  → ${x.상태}${x.글자 ? ` · ${x.글자}자 · 표 ${x.표}` : ''}${x.파일 ? ` · ${x.파일}` : ''}${x.까닭 ? ` · ${x.까닭}` : ''}`);
        차례(['살아있음', 이름]);
        if (x.막힘 && x.상태 !== '버림' && x.상태 !== 'Gemini오류') { 막힘 = x.까닭; break; }
        await 쉬기(5000);
      }
      return {};
    });
    if (차.막힘) 막힘 = 차.막힘;
    if (막힘) {
      console.log(`막힘 · ${막힘}`);
      기록더하기(날짜, { 명령: '읽기', 회차: 회차 || '밀린', 결과: '막힘', 까닭: 막힘, 초: Math.round((Date.now() - 시작) / 1000) });
      return 3;
    }
    const 아직 = 대상키().filter(볼것);
    if (!아직.length) continue; // 위에서 끝을 알린다
    if (!기다림 || Date.now() + 간격 > 마감) {
      const 셈 = Math.round((Date.now() - 시작) / 1000);
      // 이번 읽기 부름이 「아직」으로 끝났다 — 회차를 건넌 재시도 횟수를 하나 올린다(폴링 바퀴는 세지 않음, max_retries = 2).
      // 차례(Gemini 줄)를 못 잡았거나 슬롯(한 차례 여섯)에 들지 못해 이번에 열어 보지 못한 대화는 세지 않는다.
      // 잠금 안에서 최신 기록이 아직 도는 상태일 때만 올린다(그사이 받음이 됐으면 건드리지 않는다).
      for (const r of 아직) {
        if (!열어본.has(r.키)) continue;
        목록더하기({ 날짜: r.날짜, 회차: r.회차, 읽기시도: Number(r.읽기시도 || 0) + 1 }, { 조건: (최신) => !!최신 && 도는상태.has(최신.상태) && Number(최신.읽기시도 || 0) === Number(r.읽기시도 || 0) });
      }
      console.log(`아직 · ${아직.map((r) => `${r.날짜} ${r.회차}(${r.상태})`).join(' · ')}${차.바쁨 ? ' · 차례 바쁨' : ''} — 보낸목록에 남김, 다음 회차가 같은 명령으로 마저 읽는다 · ${셈}초 · ${바퀴}바퀴`);
      기록더하기(날짜, { 명령: '읽기', 회차: 회차 || '밀린', 결과: 차.바쁨 ? '아직(차례 바쁨)' : '아직', 초: 셈 });
      return 4;
    }
    console.log(`  ${서울().slice(11)} 아직 — ${Math.round(간격 / 60_000)}분 뒤 다시 본다(마감 ${서울(마감).slice(11, 16)})`);
    await 쉬기(간격);
  }
}

function 도움() {
  console.log([
    '사용: node tools/수요스캔/카본조사.js 보내기 --회차 <08|14|20|시험> [--날짜 YYYY-MM-DD] [--꼴 08] [--차례기다림 <분, 기본 15>]',
    '      node tools/수요스캔/카본조사.js 읽기 --회차 <..> [--날짜 YYYY-MM-DD] [--기다림 <분>] [--간격 <분, 기본 8>] [--밀린]',
    '      node tools/수요스캔/카본조사.js 청소 [--지금 <ISO 시각>]   (6시간 넘은 · 읽기 두 번 헛친 미완결 대화를 expired_dead_letter로 마감)',
    '끝 코드: 0 됨 · 1 오류 · 2 쓰는 법/기록 없음 · 3 막힘 · 4 아직 · 5 차례 바쁨',
    `보고서: ${슬래시(뿌리())}/<날짜>/카본조사_<회차>.md · 보낸목록: ${슬래시(보낸목록경로())}`,
  ].join('\n'));
}

async function main(argv, 덮개 = null) {
  설정쓰기(덮개);
  const o = parseArgs(argv);
  if (o.도움 || !o._.length) { 도움(); return o.도움 ? 0 : 2; }
  if (o._[0] === '보내기') return 보내기(o);
  if (o._[0] === '읽기') return 읽기(o);
  if (o._[0] === '청소') {
    const 지금 = o.지금 ? Date.parse(o.지금) : Date.now();
    if (!Number.isFinite(지금)) { console.error(`--지금 시각을 못 읽음: ${o.지금}`); return 2; }
    // GD20 — 미래 시각은 방금 보낸 대화까지 만료로 마감하므로 받지 않는다(과거 기준은 된다)
    if (지금 > Date.now() + 60_000) { console.error(`--지금이 실제 시각보다 미래다: ${o.지금}`); return 2; }
    const r = 보낸목록청소({ 지금 });
    for (const m of r.마감) console.log(`${만료상태} · ${m.날짜} ${m.회차}(${m.앞상태}) · ${m.까닭}`);
    console.log(JSON.stringify({ 청소: 슬래시(r.목록경로), 마감수: r.마감.length }));
    return 0;
  }
  도움();
  return 2;
}

if (require.main === module) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}

module.exports = {
  main, 기본설정, 설정쓰기, parseArgs, 회차꼴, 회차기간, 틀본문, 지시문채우기, 보고서인가, 끝남판정, 보낸목록읽기, 도는대화수, 보내도되나, 읽을만한가, 단계들, 보내기결과, 판단머리, 페이지글, 보고서글,
  진행꼴, 버림시간, 틀경로, 보내기글, 읽기글, 보내기일감, 읽기일감, 받을곳경로,
  HARD_TTL_MS, MAX_READ_RETRIES, 만료상태, 만료판정, 보낸목록청소, 끝난상태, 다시못보냄, 도는상태, 장부잠금, 장부글, 목록더하기,
};
