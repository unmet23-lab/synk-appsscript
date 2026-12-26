'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {판정,점검} = require('../tools/수집서버/수집품질.cjs');
const 빈답 = s => '- 결과: empty, 카드 0장, 가린 개인정보 꼴 0곳\n\n## 보고\n\n'+s;
test('검색하지 못한 빈 회차와 검색한 뒤 후보가 없던 회차를 구분한다',()=>{
  for(const s of ['[검색 미완료]','구글 검색을 수행하지 않았으며','실제 검색이 수행되지 않아','공식 블로그 원문을 직접 열어 검증하지 못했으므로'])
    assert.equal(판정(빈답(s)), '검색 미완료');
  assert.equal(판정(빈답('변경 없음\n열지 못한 곳:\n검색어와 https://a.example/')),'검색 근거 부족');
  assert.equal(판정(빈답('검색어 신입생. https://a.example/ 변경 없음')),'검색 기록 있음, 후보 없음');
  assert.equal(판정(빈답('https://a.example/ 에서 검색어 신입생을 검색했으나 새 글을 찾지 못했습니다.')),'검색 기록 있음, 후보 없음');
});
test('후보 카드와 공식 출처가 대응해도 원문 검증 완료로 단정하지 않는다',()=>{
  const 카드='- 결과: ok, 카드 1장\n## 보고\n검색함\n열지 못한 곳:\n다른 원문을 직접 열지 못함\n## 카드\n### 1. 제목\n';
  assert.equal(판정(카드),'카드 출처 확인');
  assert.equal(판정(카드+'- 공식 원문: https://abc.example/x'),'원문 대조 대상');
  assert.equal(판정(카드.replace('1장','2장')+'- 공식 원문: https://abc.example/x'),'카드 출처 확인');
});
test('한국 자정 전 회차를 유지하고 수신 대기와 지연을 구분한다',t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'synk-q-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const 검사=time=>점검({수요뿌리:dir,path뿌리:dir},Date.parse('2026-12-21T'+time+':00+09:00'));
  assert.equal(검사('01:20').filter(x=>x.상태==='수신 대기').length,2);
  assert.ok(검사('01:20').some(x=>x.회차.endsWith('2026-12-20T17:00')));
  assert.equal(검사('02:30').filter(x=>x.회차.endsWith('T01:00')&&x.상태==='미수신').length,2);
});
test('쉬게 한 조사는 미수신으로 적지 않고, 대신 찾지 말라고 한 줄씩 적는다',t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'synk-q-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const 쉼=require('../tools/수집서버/목록.json').jobs.filter(j=>j.who==='gemini'&&['content','info'].includes(j.section));
  const 검사=ms=>점검({수요뿌리:dir,path뿌리:dir},Date.parse(쉼[0].pausedFrom)+ms);
  assert.deepEqual(검사(86400000).map(x=>x.회차),쉼.map(j=>j.id));
  assert.ok(검사(86400000).every(x=>/^쉬는 조사.*대신 찾지 않는다/.test(x.상태)));
  assert.ok(검사(3600000).some(x=>x.상태==='미수신'),'쉬기 전에 받지 못한 회차는 하루 동안 그대로 보인다');
});
