'use strict';
/* 야간QA점검 — 아침 점검이 부르는 순수 판정(2026-12-07). 자동화 서버의 야간 QA 영수증(tools/야간QA.mjs가 쓰고 받기.cjs가 가져온
 * %LOCALAPPDATA%\synk\nightly-qa\latest.json)을 읽어, 알릴 문제가 있을 때만 한 줄씩 돌려준다(아침 점검 무음 원칙).
 *
 *   const { 야간QA점검 } = require('./lib/야간QA점검.js');
 *   야간QA점검({ 경로, 지금, 최대경과시간 = 36 }) → { 상태: '미실행' | '정상' | '문제' | '깨짐', 문제: [글…], ranAt, summary }
 *
 *   파일이 아직 없으면(첫 실행 전) 미실행 · 문제 없음. 읽거나 풀지 못하면 깨짐 한 줄.
 *   ranAt이 최대경과시간보다 오래면 「야간 QA 마지막 실행이 N시간 전입니다」, 실패가 있으면 「야간 QA 실패 N건(대상…)」,
 *   느림이 3건 이상이면 「야간 QA 응답 지연 N건」.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const 기본경로 = () => path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'synk', 'nightly-qa', 'latest.json');
const 느림경보수 = 3;
const 대상최대 = 5;

/** 실패 대상 이름을 겹치지 않게 모은다(뷰포트는 묶는다). */
function 실패대상(failures) {
  const 이름 = [];
  for (const f of Array.isArray(failures) ? failures : []) {
    const n = String(f?.target || '').replace(/[^\w.-]/g, '').slice(0, 40);
    if (n && !이름.includes(n)) 이름.push(n);
  }
  return 이름.length > 대상최대 ? `${이름.slice(0, 대상최대).join(', ')} 외 ${이름.length - 대상최대}` : 이름.join(', ');
}

function 야간QA점검({ 경로 = 기본경로(), 지금 = Date.now(), 최대경과시간 = 36 } = {}) {
  let 글;
  try { 글 = fs.readFileSync(경로, 'utf8'); } catch (e) {
    if (e && e.code === 'ENOENT') return { 상태: '미실행', 문제: [] };
    return { 상태: '깨짐', 문제: [`야간 QA 결과를 읽지 못했습니다(${e?.code || '오류'})`] };
  }
  let v;
  try { v = JSON.parse(글.replace(/^﻿/, '')); } catch { return { 상태: '깨짐', 문제: ['야간 QA 결과 파일이 깨져 있습니다'] }; }
  if (!v || typeof v !== 'object' || v.schema !== 'synk-nightly-qa/v1' || !v.summary || typeof v.summary !== 'object') {
    return { 상태: '깨짐', 문제: ['야간 QA 결과 파일의 형식이 맞지 않습니다'] };
  }
  const 문제 = [];
  const 때 = Date.parse(v.ranAt);
  const 지금ms = typeof 지금 === 'number' ? 지금 : Date.parse(지금);
  if (!Number.isFinite(때)) 문제.push('야간 QA 마지막 실행 시각을 알 수 없습니다');
  else {
    const 시간 = (지금ms - 때) / 3_600_000;
    if (시간 > 최대경과시간) 문제.push(`야간 QA 마지막 실행이 ${Math.floor(시간)}시간 전입니다`);
  }
  const 실패 = Number(v.summary.failed) || 0;
  if (실패 > 0) {
    const 대상 = 실패대상(v.failures);
    문제.push(`야간 QA 실패 ${실패}건${대상 ? `(${대상})` : ''}`);
  }
  const 느림 = Number(v.summary.slowCount) || 0;
  if (느림 >= 느림경보수) 문제.push(`야간 QA 응답 지연 ${느림}건`);
  return { 상태: 문제.length ? '문제' : '정상', 문제, ranAt: v.ranAt, summary: v.summary };
}

module.exports = { 야간QA점검, 기본경로, 느림경보수 };
