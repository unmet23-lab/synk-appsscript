'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {run,report}=require('../tools/솔리오마케팅/첫실행.cjs');
const day={date:'2026-12-18',visits:7,counts:{cake_try:2,cake_finish:1,cake_consult:1,cake_contact:0}};
const snapshot={asOf:'2026-12-19 12:00',pages:[{label:'솔리오 한국어',days:[day,
  {...day,date:'2026-12-19'},{...day,date:'2026-12-17',limited:true},{...day,date:'2026-12-16'},
  {...day,date:'2026-12-15',counts:{cake_try:0}}]}]};
test('calendar coverage excludes partial days, no conversion claims or fabricated sales',()=>{
  assert.match(report(snapshot),/온전한 1일 동안 방문 7회, 체험 시작 또는 조작 2회, 체험 마감 1회/);
  assert.match(report(snapshot),/미측정/);
  assert.throws(()=>report({...snapshot,pages:[]}));
});
test('pilot uses the product for local drafts only and is repeatable',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'solio-campaign-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const out=run(snapshot,dir);
  assert.notEqual(run(snapshot,dir),out);
  const read=n=>fs.readFileSync(path.join(out,n),'utf8');
  assert.match(read('홍보 계획.txt'),/솔리오 PC/);
  assert.match(read('수요와 경쟁.txt'),/경쟁사 홍보 2건/);
  assert.match(read('점검일 성과.txt'),/미확인 값/);
  assert.match(read('첫 실험.md'),/게시하지 않았습니다/);
  assert.ok(!fs.existsSync(path.join(out,'홍보성과.csv')));
});
