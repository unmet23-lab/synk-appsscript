#!/usr/bin/env node
'use strict';
/**
 * 워크스페이스 운영 승인함 동기화(2026-12-07, 설계 docs/설계_워크스페이스_운영승인함_20261207.md).
 *
 *   node tools/워크스페이스승인동기.js [--미리보기]            올릴 판만 만들어 보인다(기본, 로그인 · 네트워크 0회)
 *   node tools/워크스페이스승인동기.js --실행 [--트리거]        올리고 워크스페이스 결정을 받아 로컬에 반영한다
 *        --트리거: 새로 반영한 결정이 있는 트랙(릴스 DM · 서버 패치 · 영업 팔로업) 실행기를 한 번 띄운다
 *   공통: --json · --저장소 <경로>(실행기를 띄울 저장소. 공용 작업본이나 등록된 운영 사본일 때만 시안 결정을 그 저장소 장부에 쓴다 —
 *         개발 워크트리를 주면 시안 결정은 기본 정본(공용 작업본 · 운영 사본)에만 쓴다)
 * 끝 코드: 0 됨(건너뜀 포함) · 1 실패 · 2 쓰는 법
 */
const path = require('node:path');
const 동기 = require('./lib/워크스페이스승인동기.js');

function 인자(argv) {
  const o = { 실행: false, 트리거: false, json: false, 저장소: null };
  let 모드 = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--실행' || a === '--미리보기') {
      if (모드 && 모드 !== a) throw new Error('--실행과 --미리보기는 함께 쓸 수 없어요.');
      모드 = a; o.실행 = a === '--실행';
    } else if (a === '--트리거') o.트리거 = true;
    else if (a === '--json') o.json = true;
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
  const 머리 = `${o.실행 ? '동기화' : '미리보기(보내지 않음)'}: 항목 ${r.counts?.total ?? 0}건 · 승인 대기 ${r.counts?.pending ?? 0}건 · ${Number(r.bytes || 0).toLocaleString('en-US')}바이트`;
  const 줄 = [머리];
  if (r.reason === 'PARTIAL_READ') 줄.push('  멈춤: 승인 상태 파일을 읽지 못해 올리지 않았어요(기존 승인 카드를 지키려고).');
  for (const w of r.warnings || []) 줄.push(`  주의: ${w.source} 상태를 읽지 못했어요(${w.error})`);
  if (!r.ok) 줄.push(`  실패: ${r.error || '알 수 없음'}`);
  for (const x of r.applied || []) 줄.push(`  반영 ${x.id}: ${x.decision} → ${x.status}`);
  for (const x of r.skippedDecisions || []) 줄.push(`  건너뜀 ${x.id}: ${x.reason}`);
  for (const x of r.deferred || []) 줄.push(`  다음에 다시 ${x.id}: ${x.error}`);
  for (const x of r.triggered || []) 줄.push(`  실행기 ${x.kind}: ${x.ok ? '띄움' : `못 띄움(${x.error})`}`);
  return 줄.join('\n');
}

async function main(argv = process.argv.slice(2), { out = console.log, err = console.error, 동기화 = 동기.동기화실행, 정본판정 } = {}) {
  let o;
  try { o = 인자(argv); } catch (e) { err(e.message); return 2; }
  const 정본인가 = 정본판정 || ((p) => require('./시안승인.js').정본저장소인가(p));
  let 시안정본 = false;
  if (o.저장소) { try { 시안정본 = Boolean(정본인가(o.저장소)); } catch { 시안정본 = false; } }
  const r = await 동기화({
    dryRun: !o.실행, 트리거: o.트리거,
    ...(o.저장소 ? { repoRoot: o.저장소, ...(시안정본 ? { 시안저장소: o.저장소 } : {}) } : {}),
  });
  out(o.json ? JSON.stringify(o.실행 ? r : { ...r, snapshot: r.snapshot }, null, 2) : 사람글(r, o));
  return r.ok || r.skipped ? 0 : 1;
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(동기.마스킹글(e?.message || e)); process.exitCode = 1; });
}

module.exports = { 인자, main, 사람글 };
