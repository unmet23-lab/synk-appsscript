#!/usr/bin/env node
'use strict';
/**
 * 워크스페이스 「AI 연료통과 서버 조종석」 동기화(2026-12-07, 설계 docs/설계_워크스페이스_5대생산성_20261207.md 5절).
 *
 *   node tools/워크스페이스조종석동기.js [--미리보기]   올릴 연료통 판만 만들어 보인다(기본, 로그인 · 네트워크 · 서버 탐지 0회)
 *   node tools/워크스페이스조종석동기.js --실행         연료통 · 서버 상태를 올리고 받은 제어 명령(닫힌 7종)을 실행해 결과를 회신한다(전체 5분 마감)
 *   공통: --json
 * 끝 코드: 0 됨(건너뜀 포함) · 1 실패 · 2 쓰는 법
 */
const 동기 = require('./lib/워크스페이스조종석동기.js');

function 인자(argv) {
  const o = { 실행: false, json: false };
  let 모드 = null;
  for (const a of argv) {
    if (a === '--실행' || a === '--미리보기') {
      if (모드 && 모드 !== a) throw new Error('--실행과 --미리보기는 함께 쓸 수 없어요.');
      모드 = a; o.실행 = a === '--실행';
    } else if (a === '--json') o.json = true;
    else throw new Error(`모르는 옵션: ${a}`);
  }
  return o;
}

function 사람글(r, o) {
  if (r.skipped) return `건너뜀: ${r.reason}`;
  const 줄 = [`${o.실행 ? '동기화' : '미리보기(보내지 않음)'}: ${Number(r.bytes || 0).toLocaleString('en-US')}바이트`];
  const s = r.snapshot;
  for (const p of s?.fuel?.providers || []) 줄.push(`  ${p.alias || p.label || p.provider}: ${p.status}${p.remainingPct == null ? '' : ` · 남은 한도 ${p.remainingPct}%`}${p.note ? ` · ${p.note}` : ''}`);
  for (const c of s?.fuel?.expiringCredits || []) 줄.push(`  ${c.alias}: D-${c.daysLeft}${c.status ? ` (${c.status})` : ''}`);
  for (const v of s?.servers || []) 줄.push(`  ${v.label || v.id}: ${v.state || v.status}${v.message || v.summary ? ` · ${v.message || v.summary}` : ''}`);
  if (!r.ok && !r.secondFailed) 줄.push(`  실패: ${r.error || '알 수 없음'}`);
  for (const x of r.executed || []) 줄.push(`  명령 ${x.action}: ${x.status}${x.resultSummary ? ` · ${x.resultSummary}` : ''}${x.errorSummary ? ` · ${x.errorSummary}` : ''}`);
  // 두 번째(결과 회신) 동기화가 실패하면 결과가 워크스페이스에 아직 안 갔다는 것을 숨기지 않는다(GD8 · 카본 D7)
  if (r.secondFailed) 줄.push(`  2차 회신 실패: ${r.second?.error || r.second?.reason || '응답을 확인하지 못했어요'} — 명령 결과는 다음 동기화에 다시 보내요.`);
  return 줄.join('\n');
}

async function main(argv = process.argv.slice(2), { out = console.log, err = console.error, 동기화 = 동기.동기화실행 } = {}) {
  let o;
  try { o = 인자(argv); } catch (e) { err(e.message); return 2; }
  // --실행은 전체 5분 마감을 건다 — 운영사본.js가 띄운 명령 전용 뒤 프로세스가 worker-wake 같은 긴 명령도 끝까지 돌리되 끝없이 매달리지 않게
  const r = await 동기화({ dryRun: !o.실행, ...(o.실행 ? { 시간제한ms: 동기.뒤로마감ms } : {}) });
  out(o.json ? JSON.stringify(r, null, 2) : 사람글(r, o));
  return (r.ok && !r.secondFailed) || r.skipped ? 0 : 1;
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(동기.조종석글(e?.message || e)); process.exitCode = 1; });
}

module.exports = { 인자, main, 사람글 };
