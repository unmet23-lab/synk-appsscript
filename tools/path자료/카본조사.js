#!/usr/bin/env node
'use strict';
/**
 * PATH 자료 딥리서치(2026-11-27, docs/디자인/PATH_유학앱_20261120/자료갱신_설계.md). 유호님 11-27 「외국인 일자리나, 국내 대학교 입학 기준이나
 * 이런거 각각 하루에 두번씩 제미나이 딥리서치 기능 예약걸어서 업데이트되도록」. tools/수요스캔/카본조사.js(Gemini 웹 카본 + 가장 높은 사고 수준 +
 * 딥리서치, 구독 웹만 — 유료 API 키를 쓰지 않는다)를 PATH 갈래 설정으로 부른다.
 *
 *   node tools/path자료/카본조사.js 보내기 --갈래 <대학|일자리|비자|소식> --회차 <05|17|시험> [--꼴 05|17] [--날짜 YYYY-MM-DD] [--차례기다림 <분>]
 *   node tools/path자료/카본조사.js 읽기 (--갈래 <…> --회차 <…> | --밀린) [--날짜] [--기다림 <분>] [--간격 <분>]
 *
 * 회차 키는 「<갈래>-<회차>」(예: 대학-05), 결과는 <공용 작업본>/.tmp/path자료/<날짜>/카본조사_<갈래>-<회차>.md, 보낸목록은 같은 뿌리의
 * 카본조사_보낸목록.jsonl. 지시문은 tools/path자료/지시문/<갈래>.md에 지금 앱 값(현재자료.mjs)을 넣어 채운다.
 * Gemini 줄은 SYNK_PATH_GEMINI_LINE(기본 d = synk.yuh). 카본 딥리서치는 몇 시간 돌아서, 수요 스캔의 a 줄(77yuhbs)과 같은 계정을 쓰면
 * 새벽 네 편이 그 계정의 도는 대화 넷을 채워 수요 스캔 08 · 20 회차를 막는다(11-30). 도는 대화는 계정마다 세고, 같은 계정이면 수요 스캔 보낸목록과 함께 센다.
 * 사고 수준은 SYNK_PATH_GEMINI_LEVEL(기본 「기본」 — 건드리지 않음), 모델은 SYNK_PATH_GEMINI_MODEL(기본은 수요 스캔 기본설정의 Neon).
 * 11-29 밤 카본 「높음」 세 편은 「조사 시작 중」에서 멈췄고, 11-30 아침까지 되던 카본 「보통」은 05:39부터 오류 답만 남겼다.
 * 12-01 시험에서 모드 메뉴의 새 모델 「심층 분석 4 Neon」은 사고 수준을 건드리지 않을 때만 연구 계획이 나왔고, 「보통」을 고르면 오류 답이었다.
 * 끝 코드는 카본조사.js와 같다(0 됨 · 1 오류 · 2 쓰는 법 · 3 막힘 · 4 아직 · 5 차례 바쁨).
 */
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { 공용작업본 } = require('../lib/공용작업본.js');

const 저장소 = path.resolve(__dirname, '..', '..');
const 갈래들 = ['대학', '일자리', '비자', '소식'];
const 회차시 = Object.freeze({ '05': 5, '17': 17 });
const 뿌리 = () => process.env.SYNK_PATH_REFRESH_ROOT || path.join(공용작업본(저장소), '.tmp', 'path자료');
const 수요보낸목록 = () => path.join(process.env.SYNK_SCAN_ROOT || path.join(공용작업본(저장소), '.tmp', '수요스캔'), '카본조사_보낸목록.jsonl');

/** PATH 갈래의 카본조사 설정. 현재자료 = 지시문의 {{현재자료}} 자리에 넣을 글. */
function PATH설정(갈래, 현재자료) {
  if (!갈래들.includes(갈래)) throw new Error(`--갈래는 ${갈래들.join(' · ')} 가운데 하나: ${갈래}`);
  return {
    이름: `PATH ${갈래} 조사`, 머리: 'pathcarbon', 공간: 'synk-path-carbon-p7', 뿌리,
    틀경로: path.join(__dirname, '지시문', `${갈래}.md`), 회차시, 기간시간: 12,
    줄: process.env.SYNK_PATH_GEMINI_LINE || 'd', 수준: process.env.SYNK_PATH_GEMINI_LEVEL || '기본', ...(process.env.SYNK_PATH_GEMINI_MODEL ? { 모델: process.env.SYNK_PATH_GEMINI_MODEL } : {}), 값: { 현재자료 }, 함께셀목록: () => [수요보낸목록()],
  };
}

/** 인자를 카본조사 꼴로 바꾼다: --갈래 대학 --회차 05 → --회차 대학-05 --꼴 05. 읽기 --밀린은 갈래 없이도 된다. */
function 인자바꾸기(argv) {
  const out = [];
  let 갈래 = null, 회차 = null, 꼴 = null;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--갈래') { 갈래 = argv[i + 1]; i += 1; } else if (a === '--회차') { 회차 = argv[i + 1]; i += 1; } else if (a === '--꼴') { 꼴 = argv[i + 1]; i += 1; } else out.push(a);
  }
  if (회차 !== null) {
    if (!갈래) throw new Error('--회차에는 --갈래가 있어야 한다');
    const k = 회차시[회차] !== undefined ? 회차 : 꼴 || '05';
    if (회차시[k] === undefined) throw new Error(`--꼴은 05 · 17 가운데 하나: ${k}`);
    out.push('--회차', `${갈래}-${회차}`, '--꼴', k);
  }
  return { argv: out, 갈래 };
}

async function main(argv) {
  let 카본;
  try { 카본 = require('../수요스캔/카본조사.js'); } catch (e) { console.error(`막힘 · tools/수요스캔/카본조사.js를 못 읽었다 — ${e.message}`); return 3; }
  if (typeof 카본.main !== 'function' || !카본.기본설정) { console.error('막힘 · tools/수요스캔/카본조사.js에 갈래 설정(main · 기본설정)이 없다'); return 3; }
  let 바꿈;
  try { 바꿈 = 인자바꾸기(argv); } catch (e) { console.error(e.message); return 2; }
  const 명령 = 바꿈.argv[0];
  if (!명령 || ['--도움', '-h', '--help'].includes(명령)) {
    console.log('사용: node tools/path자료/카본조사.js 보내기 --갈래 <대학|일자리|비자|소식> --회차 <05|17|시험> · 읽기 (--갈래 … --회차 … | --밀린) [--기다림 <분>]');
    return 명령 ? 0 : 2;
  }
  let 현재자료 = '';
  if (명령 === '보내기') {
    if (!바꿈.갈래) { console.error('보내기에는 --갈래와 --회차가 있어야 한다'); return 2; }
    const { 요약, 모듈읽기 } = await import(pathToFileURL(path.join(__dirname, '현재자료.mjs')).href);
    현재자료 = 요약(바꿈.갈래, await 모듈읽기(저장소));
  }
  // 읽기는 지시문을 다시 채우지 않는다 — 틀 경로만 맞으면 되니 갈래가 없으면(--밀린) 대학 틀을 둔다.
  return 카본.main(바꿈.argv, PATH설정(바꿈.갈래 || '대학', 현재자료));
}

if (require.main === module) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}

module.exports = { PATH설정, 인자바꾸기, 갈래들, 회차시, main };
