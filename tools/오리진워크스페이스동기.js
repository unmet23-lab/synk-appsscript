#!/usr/bin/env node
'use strict';
/**
 * 워크스페이스 오리진 직통 지시창 · 진행 현황판 동기화(2026-12-07, 설계 docs/설계_워크스페이스_5대생산성_20261207.md 3절).
 *
 *   node tools/오리진워크스페이스동기.js [--미리보기]   올릴 판만 만들어 보인다(기본, 로그인 · 네트워크 0회)
 *   node tools/오리진워크스페이스동기.js --실행         판을 올리고 대표 지시 · 카드 결정을 받아 로컬에 반영한 뒤 결과를 회신한다
 *   공통: --json · --저장소 <경로>(판 · 수집함을 읽고 쓸 저장소, 기본은 이 도구가 있는 저장소)
 * 끝 코드: 0 됨(건너뜀 포함) · 1 실패 · 2 쓰는 법
 */
const path = require('node:path');
const 동기 = require('./lib/오리진워크스페이스동기.js');
const { 마스킹글 } = require('./lib/워크스페이스승인동기.js');

function 인자(argv) {
  const o = { 실행: false, json: false, 저장소: null };
  let 모드 = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--실행' || a === '--미리보기') {
      if (모드 && 모드 !== a) throw new Error('--실행과 --미리보기는 함께 쓸 수 없어요.');
      모드 = a; o.실행 = a === '--실행';
    } else if (a === '--json') o.json = true;
    else if (a === '--저장소') {
      const v = argv[++i];
      if (!v || v.startsWith('--')) throw new Error('--저장소 뒤에 경로를 주세요.');
      o.저장소 = path.resolve(v);
    } else throw new Error(`모르는 옵션: ${a}`);
  }
  return o;
}

function 사람글(r, o) {
  if (r.skipped) return `건너뜀: ${r.reason}`;
  const 셈 = r.counts?.byStatus || {};
  const 줄 = [`${o.실행 ? '동기화' : '미리보기(보내지 않음)'}: 카드 ${r.counts?.cards ?? 0}장 · ${Number(r.bytes || 0).toLocaleString('en-US')}바이트`];
  const 단계 = Object.entries(셈).map(([k, v]) => `${k} ${v}`).join(', ');
  if (단계) 줄.push(`  단계: ${단계}`);
  for (const w of r.warnings || []) 줄.push(`  주의: ${w.source}를 읽지 못했어요(${w.error})`);
  if (!r.ok && !r.secondFailed) 줄.push(`  실패: ${r.error || '알 수 없음'}`);
  // 판을 읽지 못한 회차는 빈 현황판을 올리지 않고 멈춘다(GC7)
  if (r.boardReadable === false) 줄.push('  판을 읽지 못해 현황판을 올리지 않았어요(기존 카드는 그대로예요).');
  if (r.secondFailed || (r.second && r.second.ok === false)) 줄.push(`  2차 회신 실패: ${r.second?.error || r.second?.reason || '응답을 확인하지 못했어요'} — 다음 동기화에 다시 보내요.`);
  if (r.directives) {
    줄.push(`  대표 지시: 기록 ${r.directives.recorded.length}건(원문 새로 ${r.directives.jsonlAdded.length} · 요청 새로 ${r.directives.requestAdded.length})`);
    for (const e of r.directives.errors || []) 줄.push(`  지시 기록 실패(${e.file}): ${e.error}`);
  }
  for (const x of r.actionResults || []) 줄.push(`  카드 결정 ${x.actionId}: ${x.status}${x.resultNote ? ` (${x.resultNote})` : ''}`);
  return 줄.join('\n');
}

async function main(argv = process.argv.slice(2), { out = console.log, err = console.error, 동기화 = 동기.동기화실행 } = {}) {
  let o;
  try { o = 인자(argv); } catch (e) { err(e.message); return 2; }
  const r = await 동기화({ dryRun: !o.실행, ...(o.저장소 ? { repoRoot: o.저장소 } : {}) });
  out(o.json ? JSON.stringify(r, null, 2) : 사람글(r, o));
  // 두 번째(회신) sync가 실패한 회차는 ok가 참으로 와도 실패다(GD4)
  const 둘째실패 = Boolean(r.secondFailed || (r.second && r.second.ok === false));
  return (r.ok && !둘째실패) || r.skipped ? 0 : 1;
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(마스킹글(e?.message || e)); process.exitCode = 1; });
}

module.exports = { 인자, main, 사람글 };
