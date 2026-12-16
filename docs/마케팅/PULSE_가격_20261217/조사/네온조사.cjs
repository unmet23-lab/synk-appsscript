#!/usr/bin/env node
'use strict';
/**
 * PULSE 가격 재조사(2026-12-17, 유호님 「지금 경쟁사 재조사해서 합리적인 금액으로 재구성해야해」).
 * 운영 원칙의 「웹 딥리서치는 네온」대로 tools/수요스캔/카본조사.js를 이 갈래 설정으로 부른다.
 * Gemini 웹 「심층 분석 4 Neon」, 사고 수준은 건드리지 않는다(현장 노트 gemini_사진 「딥리서치」).
 *
 *   node docs/마케팅/PULSE_가격_20261217/조사/네온조사.cjs 보내기 --갈래 <국내|해외> [--줄 <a~f>] [--차례기다림 <분>]
 *   node docs/마케팅/PULSE_가격_20261217/조사/네온조사.cjs 읽기 --갈래 <국내|해외> [--기다림 <분>] [--간격 <분>]
 *
 * 보고서는 <공용 작업본>/.tmp/pulse가격조사/<날짜>/카본조사_<갈래>-09.md(git 밖)에 남는다.
 * 줄은 국내 e, 해외 a다. 도는 대화 수는 수요 스캔과 PATH 보낸목록을 함께 센다.
 */
const path = require('node:path');

const 저장소 = path.resolve(__dirname, '..', '..', '..', '..');
const 조사 = require(path.join(저장소, 'tools', '수요스캔', '카본조사.js'));
const { 공용작업본 } = require(path.join(저장소, 'tools', 'lib', '공용작업본.js'));

const 갈래들 = { 국내: 'e', 해외: 'a' };
const 공용 = () => 공용작업본(저장소);

function 설정(갈래, 줄 = null) {
  if (!갈래들[갈래]) throw new Error(`--갈래는 ${Object.keys(갈래들).join(' · ')} 가운데 하나: ${갈래}`);
  if (줄 && !/^[a-f]$/.test(줄)) throw new Error(`--줄은 a~f 가운데 하나: ${줄}`);
  return {
    이름: `PULSE 가격 ${갈래} 조사`, 머리: 'pulseprice', 공간: 'synk-pulse-price-p7',
    뿌리: () => path.join(공용(), '.tmp', 'pulse가격조사'),
    틀경로: path.join(__dirname, `지시문_${갈래}.md`),
    회차시: Object.freeze({ '09': 9 }), 기간시간: 24, 줄: 줄 || 갈래들[갈래], 모델: 'Neon', 수준: '기본', 값: Object.freeze({}),
    함께셀목록: () => [
      path.join(공용(), '.tmp', '수요스캔', '카본조사_보낸목록.jsonl'),
      path.join(공용(), '.tmp', 'path자료', '카본조사_보낸목록.jsonl'),
    ],
  };
}

async function 실행(argv) {
  const 남은 = [];
  let 갈래 = null;
  let 줄 = null;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--갈래') { 갈래 = argv[i + 1]; i += 1; } else if (argv[i] === '--줄') { 줄 = argv[i + 1]; i += 1; } else 남은.push(argv[i]);
  }
  if (!갈래) { console.error('--갈래 <국내|해외>가 없다'); return 2; }
  return 조사.main([...남은, '--회차', `${갈래}-09`, '--꼴', '09'], 설정(갈래, 줄));
}

if (require.main === module) {
  실행(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}

module.exports = { 설정, 실행 };
