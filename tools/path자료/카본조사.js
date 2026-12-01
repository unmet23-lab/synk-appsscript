#!/usr/bin/env node
'use strict';
/**
 * PATH 자료 딥리서치(2026-11-27, docs/디자인/PATH_유학앱_20261120/자료갱신_설계.md). 유호님 11-27 「외국인 일자리나, 국내 대학교 입학 기준이나
 * 이런거 각각 하루에 두번씩 제미나이 딥리서치 기능 예약걸어서 업데이트되도록」. tools/수요스캔/카본조사.js(Gemini 웹 카본 + 가장 높은 사고 수준 +
 * 딥리서치, 구독 웹만 — 유료 API 키를 쓰지 않는다)를 PATH 갈래 설정으로 부른다.
 *
 *   node tools/path자료/카본조사.js 보내기 --갈래 <대학|일자리|비자|소식> --회차 <05|17|시험> [--꼴 05|17] [--날짜 YYYY-MM-DD] [--차례기다림 <분>]
 *   node tools/path자료/카본조사.js 보내기 --갈래 전부 --회차 <05|17> [--사이 <분, 기본 30>] [--날짜] [--차례기다림 <분>]
 *   node tools/path자료/카본조사.js 읽기 (--갈래 <…> --회차 <…> | --밀린) [--날짜] [--기다림 <분>] [--간격 <분>]
 *
 * 회차 키는 「<갈래>-<회차>」(예: 대학-05), 결과는 <공용 작업본>/.tmp/path자료/<날짜>/카본조사_<갈래>-<회차>.md, 보낸목록은 같은 뿌리의
 * 카본조사_보낸목록.jsonl. 지시문은 tools/path자료/지시문/<갈래>.md에 지금 앱 값(현재자료.mjs)을 넣어 채운다.
 * Gemini 줄은 SYNK_PATH_GEMINI_LINE(기본 d = synk.yuh). 카본 딥리서치는 몇 시간 돌아서, 수요 스캔의 a 줄(77yuhbs)과 같은 계정을 쓰면
 * 새벽 네 편이 그 계정의 도는 대화 넷을 채워 수요 스캔 08 · 20 회차를 막는다(11-30). 도는 대화는 계정마다 세고, 같은 계정이면 수요 스캔 보낸목록과 함께 센다.
 * 사고 수준은 SYNK_PATH_GEMINI_LEVEL(기본 「기본」 — 건드리지 않음), 모델은 SYNK_PATH_GEMINI_MODEL(기본은 수요 스캔 기본설정의 Neon).
 * 11-29 밤 카본 「높음」 세 편은 「조사 시작 중」에서 멈췄고, 11-30 아침까지 되던 카본 「보통」은 05:39부터 오류 답만 남겼다.
 * 12-01 시험에서 모드 메뉴의 새 모델 「심층 분석 4 Neon」은 사고 수준을 건드리지 않을 때만 연구 계획이 나왔고, 「보통」을 고르면 오류 답이었다.
 *
 * --갈래 전부는 대학 → 비자 → 일자리 → 소식을 차례로 보낸다(유호님 12-01 「기존에 synk.yuh에서 하던거 수집 시간을 조금 떨어져서 시키면 될것같은데」).
 * 계획만 뜬 갈래는 그 대화만 몇 분마다 다시 읽어 「연구 시작」을 누르고, 앞 갈래를 보낸 때부터 --사이 분이 지나야 다음 갈래를 보낸다.
 * 12-01 05 회차는 10분씩 띄워 보냈지만 셋이 계획만 뜬 채 남았고, 마지막 읽기가 그 셋의 「연구 시작」을 몇 분 안에 함께 눌렀다.
 * 그날 Gemini는 「서버 용량이 부족합니다」 같은 오류 답을 냈다. 이미 이번 회차를 보낸 갈래는 건너뛰고 기다리지도 않는다.
 * 끝 코드는 카본조사.js와 같다(0 됨 · 1 오류 · 2 쓰는 법 · 3 막힘 · 4 아직 · 5 차례 바쁨). 전부는 네 갈래가 모두 0이면 0, 아니면 3이고 끝줄 JSON에 갈래별 코드와 상태를 적는다.
 */
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { 공용작업본 } = require('../lib/공용작업본.js');

const 저장소 = path.resolve(__dirname, '..', '..');
const 갈래들 = ['대학', '일자리', '비자', '소식'];
const 보내는차례 = ['대학', '비자', '일자리', '소식'];
const 회차시 = Object.freeze({ '05': 5, '17': 17 });
const 사이기본분 = 30;
const 계획간격분 = 4;
// 이 상태가 보낸목록에 새로 생기면 Gemini에 대화를 하나 만든 것이다 — 다음 갈래는 사이를 둔다
const 만든상태 = new Set(['보냄', '계획기다림', '보냄모름', 'Gemini오류', '불완전', '받음', '버림']);
const 뿌리 = () => process.env.SYNK_PATH_REFRESH_ROOT || path.join(공용작업본(저장소), '.tmp', 'path자료');
const 수요보낸목록 = () => path.join(process.env.SYNK_SCAN_ROOT || path.join(공용작업본(저장소), '.tmp', '수요스캔'), '카본조사_보낸목록.jsonl');
const 서울날짜 = (ms) => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 10);
const 서울시각 = (ms) => new Date(ms).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(11, 16);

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

function 상태읽기(카본, 날짜, 회차키) {
  try {
    const 표 = 카본.보낸목록읽기(fs.readFileSync(path.join(뿌리(), '카본조사_보낸목록.jsonl'), 'utf8'));
    return (표.get(`${날짜}|${회차키}`) || {}).상태 || null;
  } catch { return null; }
}

/** 보내기 --갈래 전부 — 네 갈래를 사이를 두고 보낸다. 덮개.쉬기 · 덮개.지금은 시험이 바꾼다. */
async function 전부보내기(argv, 카본, 덮개) {
  const 쉬기 = 덮개.쉬기 || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const 지금 = 덮개.지금 || Date.now;
  let 회차 = null, 날짜 = null, 꼴 = null, 사이 = 사이기본분;
  const 나머지 = [];
  for (let i = 1; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--갈래') i += 1;
    else if (a === '--회차') { 회차 = argv[i + 1]; i += 1; } else if (a === '--날짜') { 날짜 = argv[i + 1]; i += 1; } else if (a === '--꼴') { 꼴 = argv[i + 1]; i += 1; } else if (a === '--사이') { 사이 = Number(argv[i + 1]); i += 1; } else 나머지.push(a);
  }
  if (!회차) { console.error('보내기 --갈래 전부에는 --회차가 있어야 한다'); return 2; }
  if (!Number.isFinite(사이) || 사이 < 0) { console.error(`--사이는 0 이상의 분이어야 한다: ${사이}`); return 2; }
  날짜 = 날짜 || 서울날짜(지금());
  const 꼴인자 = 꼴 ? ['--꼴', 꼴] : [];
  const 사이ms = 사이 * 60_000;
  const 결과 = [];
  let 앞때 = null; // 마지막으로 새 대화를 만든 보내기를 시작한 때
  for (const 갈래 of 보내는차례) {
    if (앞때 !== null) {
      const 남음 = 앞때 + 사이ms - 지금();
      if (남음 > 0) {
        console.log(`  ${서울시각(지금())} ${갈래}는 ${Math.ceil(남음 / 60_000)}분 뒤에 보낸다(앞 갈래를 보낸 때부터 ${사이}분)`);
        await 쉬기(남음);
      }
    }
    const 회차키 = `${갈래}-${회차}`;
    const 전 = 상태읽기(카본, 날짜, 회차키);
    const 시작 = 지금();
    const 코드 = await main(['보내기', '--갈래', 갈래, '--회차', 회차, '--날짜', 날짜, ...꼴인자, ...나머지], { ...덮개, 카본 });
    let 상태 = 상태읽기(카본, 날짜, 회차키);
    const 새로 = !전 && 만든상태.has(상태);
    if (새로) 앞때 = 시작;
    // 계획만 뜬 대화는 사이 안에서 그 대화만 다시 읽어 「연구 시작」을 누른다. 그냥 두면 마지막 읽기가 여러 갈래를 한꺼번에 띄운다.
    while (새로 && 상태 === '계획기다림' && 지금() + 계획간격분 * 60_000 <= 시작 + 사이ms) {
      await 쉬기(계획간격분 * 60_000);
      await main(['읽기', '--갈래', 갈래, '--회차', 회차, '--날짜', 날짜, ...꼴인자], { ...덮개, 카본 });
      상태 = 상태읽기(카본, 날짜, 회차키);
    }
    결과.push({ 갈래, 코드, 상태, ...(전 ? { 이미: 전 } : {}) });
  }
  console.log(JSON.stringify({ 보내기: '전부', 날짜, 회차, 사이분: 사이, 갈래: 결과 }));
  return 결과.every((r) => r.코드 === 0) ? 0 : 3;
}

function 갈래값(argv) {
  const i = argv.indexOf('--갈래');
  return i >= 0 ? argv[i + 1] : null;
}

/** 덮개 = { 카본, 쉬기, 지금 } — 시험만 넘긴다. */
async function main(argv, 덮개 = {}) {
  let 카본 = 덮개.카본;
  if (!카본) {
    try { 카본 = require('../수요스캔/카본조사.js'); } catch (e) { console.error(`막힘 · tools/수요스캔/카본조사.js를 못 읽었다 — ${e.message}`); return 3; }
  }
  if (typeof 카본.main !== 'function' || !카본.기본설정) { console.error('막힘 · tools/수요스캔/카본조사.js에 갈래 설정(main · 기본설정)이 없다'); return 3; }
  if (argv[0] === '보내기' && 갈래값(argv) === '전부') return 전부보내기(argv, 카본, 덮개);
  let 바꿈;
  try { 바꿈 = 인자바꾸기(argv); } catch (e) { console.error(e.message); return 2; }
  const 명령 = 바꿈.argv[0];
  if (!명령 || ['--도움', '-h', '--help'].includes(명령)) {
    console.log('사용: node tools/path자료/카본조사.js 보내기 --갈래 <대학|일자리|비자|소식|전부> --회차 <05|17|시험> [--사이 <분>] · 읽기 (--갈래 … --회차 … | --밀린) [--기다림 <분>]');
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

module.exports = { PATH설정, 인자바꾸기, 갈래들, 보내는차례, 회차시, 사이기본분, main };
