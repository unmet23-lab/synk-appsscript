#!/usr/bin/env node
'use strict';
/**
 * 관용구 말 쪽(/en/korean/idioms/w/로 시작하는 89쪽)에 내린 방문 수를 방문 기록 시트에서 바로 센다
 * (장 261212-MARKETING-idiom-pages-search-door 「재는 값」의 함께 읽는 값 하나).
 * 요약 · 하루.jsonl은 핵심행동목록 경로만 남기고 7일만 보존하므로, 시트를 구글.js의 시트읽기로 직접 읽는다.
 *
 *   node tools/사이트방문/말쪽방문.js [--부터 YYYY-MM-DD] [--까지 YYYY-MM-DD] [--앞 /en/korean/idioms/w/]
 *
 * 센다: 기록이 「들어옴」이고 새로 고침이나 뒤로 · 앞으로로 다시 연 것이 아닌 줄(모으기.js의 방문과 같은 뜻).
 * 줄 거르기는 방문셈.js의 방문줄을 그대로 쓴다. 열쇠는 구글.js와 같은 자리에서 읽고 출력하지 않는다. 시트는 읽기만 한다.
 */
const 구글 = require('./구글.js');
const 셈 = require('./방문셈.js');
const 값 = require('./값.js');
const 설정 = require('./설정.json');

const 앞기본 = '/en/korean/idioms/w/';

/** 시트 값(첫 줄 머리)에서 앞이 맞는 쪽의 들어옴을 센다. 부터 · 까지는 한국 날짜(포함) */
function 말쪽세기(values, { 앞 = 앞기본, 부터 = '', 까지 = '', 시간대분 = 540 } = {}) {
  const 쪽마다 = new Map(), 갈래마다 = new Map(), 날마다 = new Map();
  let 합 = 0;
  for (const r of 셈.줄들읽기(values)) {
    const x = 셈.방문줄(r, 시간대분);
    if (!x || x.버림 || x.행동버림 || x.판 === 'action-v1') continue;
    if (x.기록 !== 값.기록.들어옴 || x.다시연쪽 || !x.쪽.startsWith(앞)) continue;
    const 날 = 셈.한국날(x.시각, 시간대분);
    if ((부터 && 날 < 부터) || (까지 && 날 > 까지)) continue;
    합++;
    쪽마다.set(x.쪽, (쪽마다.get(x.쪽) || 0) + 1);
    const 갈래 = 값.갈래표[x.들어온곳] || 'SYNK 안';
    갈래마다.set(갈래, (갈래마다.get(갈래) || 0) + 1);
    날마다.set(날, (날마다.get(날) || 0) + 1);
  }
  const 정렬 = (m) => [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  return { 합, 쪽수: 쪽마다.size, 쪽마다: 정렬(쪽마다), 갈래마다: 정렬(갈래마다), 날마다: [...날마다].sort() };
}

async function main(argv) {
  const 값읽기 = (이름) => { const i = argv.indexOf(이름); return i >= 0 ? argv[i + 1] : ''; };
  const 부터 = 값읽기('--부터'), 까지 = 값읽기('--까지'), 앞 = 값읽기('--앞') || 앞기본;
  for (const d of [부터, 까지]) if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error('날짜는 YYYY-MM-DD 꼴로 적는다.');
  const 열쇠 = 구글.열쇠읽기();
  if (!열쇠) throw new Error(`구글 읽기 열쇠가 없습니다(${구글.열쇠자리()}). 권한을 기다립니다.`);
  const 토큰 = await 구글.접근토큰(열쇠);
  const values = await 구글.시트읽기({ 시트: 설정.방문기록.시트, 탭: 설정.방문기록.탭, 토큰 });
  const s = 말쪽세기(values, { 앞, 부터, 까지, 시간대분: 설정.방문기록.시간대분 });
  console.log(`${앞} 아래 쪽에 내린 방문 ${s.합}회, 방문이 잡힌 쪽 ${s.쪽수}개${부터 || 까지 ? ` (${부터 || '처음'}부터 ${까지 || '오늘'}까지, 한국 날짜)` : ''}`);
  if (s.갈래마다.length) console.log('들어온 곳: ' + s.갈래마다.map(([k, n]) => `${k} ${n}`).join(', '));
  for (const [쪽, n] of s.쪽마다.slice(0, 15)) console.log(`  ${n}회  ${쪽}`);
  if (s.날마다.length) console.log('날마다: ' + s.날마다.map(([d, n]) => `${d} ${n}`).join(', '));
}

module.exports = { 말쪽세기 };

if (require.main === module) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}
