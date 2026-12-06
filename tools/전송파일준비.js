#!/usr/bin/env node
'use strict';
/**
 * 보내는 파일이 받는 쪽 한도를 넘는지 보고, 넘으면 줄이거나 나눈다(2026-12-06, 정본 tools/lib/전송파일준비.js).
 *
 *   node tools/전송파일준비.js <파일경로> [--매체 telegram|chat] [--최대MB <숫자>] [--출력 <폴더>] [--검사만] [--json]
 *
 *   --검사만  변환하지 않고 한도 초과 여부와 권장 조치만 알린다(초과 2, 통과 0).
 *   그 밖에는 줄이거나 나눈 파일 목록을 알린다(성공 0, 줄일 수 없음 1, 인자 오류 2).
 *   --출력을 주지 않으면 결과는 os.tmpdir()의 synk-send-* 폴더에 남는다. 원본은 고치지 않는다.
 * 시험: node --test tests/전송파일준비.test.js
 */
const path = require('node:path');
const fs = require('node:fs');
const { MiB, 전송파일검사, 전송파일준비 } = require('./lib/전송파일준비.js');

function 인자(argv) {
  const o = { 매체: 'telegram', 검사만: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--검사만') { o.검사만 = true; continue; }
    if (a === '--json') { o.json = true; continue; }
    if (['--매체', '--최대MB', '--출력'].includes(a)) {
      const v = argv[++i];
      if (v === undefined || v.startsWith('--')) throw new Error(`${a} 뒤에 값이 없다`);
      o[a.slice(2)] = v;
      continue;
    }
    if (a.startsWith('--')) throw new Error(`모르는 선택: ${a}`);
    if (o.파일) throw new Error(`파일은 하나만: ${a}`);
    o.파일 = a;
  }
  if (!o.파일) throw new Error('파일 경로가 없다');
  if (!['telegram', 'chat'].includes(o.매체)) throw new Error(`--매체는 telegram 또는 chat: ${o.매체}`);
  if (o.최대MB !== undefined) {
    const n = Number(o.최대MB);
    if (!Number.isFinite(n) || n <= 0) throw new Error(`--최대MB가 올바르지 않다: ${o.최대MB}`);
    o.최대바이트 = Math.floor(n * MiB);
  }
  return o;
}

const mb = (n) => `${(n / MiB).toFixed(2)}MB`;

function main(argv = process.argv.slice(2)) {
  let o;
  try { o = 인자(argv); } catch (e) { console.error(`받지 않음: ${e.message}`); return 2; }
  if (!fs.existsSync(o.파일) || !fs.statSync(o.파일).isFile()) { console.error(`파일이 없다: ${o.파일}`); return 2; }
  if (o.검사만) {
    const r = 전송파일검사(o.파일, { 매체: o.매체, 최대바이트: o.최대바이트 });
    if (o.json) console.log(JSON.stringify(r));
    else console.log(r.초과 ? `넘음: ${mb(r.원본크기)} > ${mb(r.한도)} — 권장: ${r.권장}` : `통과: ${mb(r.원본크기)} ≤ ${mb(r.한도)}`);
    return r.초과 ? 2 : 0;
  }
  const r = 전송파일준비(o.파일, { 매체: o.매체, 최대바이트: o.최대바이트, 출력폴더: o.출력 });
  if (o.json) console.log(JSON.stringify(r));
  else if (!r.ok) console.log(`줄이지 못함: ${mb(r.원본크기)} > ${mb(r.한도)} — ${r.이유}`);
  else {
    console.log(`${r.상태}: ${mb(r.원본크기)} → 한도 ${mb(r.한도)}, ${r.파일들.length}개`);
    for (const f of r.파일들) console.log(`  ${f.부분}/${f.전체} ${mb(f.크기)} ${path.resolve(f.경로)}`);
  }
  return r.ok ? 0 : 1;
}

if (require.main === module) process.exitCode = main();
module.exports = { 인자, main };
