'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {daily,findDir}=require('../tools/SNS전환/매일.cjs');
// 실제 대본은 부르지 않는다. 무엇을 어떤 차례로 부르는지만 적고, 정한 결과를 돌려준다.
function trial(results={},options={}){
 const calls=[],run=(node,[file,...args],o)=>{
  const name=path.basename(file,'.cjs');calls.push([name,...args]);
  assert.equal(node,process.execPath);assert.equal(o.cwd,path.resolve(__dirname,'..'));
  return {status:0,stderr:'',stdout:name==='갱신'?'{"healthy":true,"total":{"visits":7},"excluded":{"ads":{"ig-ad-pulse-reels":2}}}\n':'',...results[name]};
 };
 return {calls,result:daily({dir:'box',run,...options})};
}
test('공개본과 링크를 본 뒤 전환을 세고 경로를 나눈다. 보고도 같은 차례로 돈다',()=>{
 const {calls,result}=trial();
 assert.deepEqual(calls,[['측정검사'],['게시대조'],['갱신','box'],['경로분석']]);
 assert.deepEqual(result,{상태:'정상',도착:7,광고문의:{'ig-ad-pulse-reels':2}});
 assert.deepEqual(trial({},{report:true}).calls,[['측정검사'],['게시대조'],['갱신','box','--보고'],['경로분석','--보고']]);
});
test('유입 표시가 빠졌거나 집계가 실패하면 거기서 멈추고 까닭을 알린다. 예약 글 링크 하나로는 멈추지 않는다',()=>{
 const seen=JSON.stringify([['reserve/app.js',200,'missing'],['ub/app.js',200,'exact'],['ai/book/book.mjs',200,'updated']]);
 const gone=trial({측정검사:{status:1,stdout:seen,stderr:'Error coverage\n'}});
 assert.deepEqual(gone.calls,[['측정검사']]);
 assert.deepEqual(gone.result,{상태:'오류',오류:'공개본 확인 단계에서 멈췄습니다. 유입 표시가 없는 파일: reserve/app.js'});
 const down=trial({갱신:{status:1,stderr:'앞줄\n전환 갱신 중단. TypeError\n'}});
 assert.deepEqual(down.calls.at(-1),['갱신','box']);
 assert.deepEqual(down.result,{상태:'오류',오류:'전환 집계 단계에서 멈췄습니다. 전환 갱신 중단. TypeError'});
 assert.match(trial({경로분석:{status:null,error:Error('spawnSync ETIMEDOUT')}}).result.오류,/경로 분석.*ETIMEDOUT/);
 assert.equal(trial({게시대조:{status:2}}).result.상태,'정상');
});
test('다 세었어도 측정에 문제가 있어 편성이 멈추면 정상이라고 하지 않는다',()=>{
 const unwell=excluded=>trial({갱신:{stdout:JSON.stringify({healthy:false,total:{visits:7},excluded:{conflicts:0,unmatchedOrders:0,ads:{},...excluded}})}});
 const two=unwell({conflicts:2});
 assert.deepEqual(two.calls.at(-1),['경로분석'],'셀 것은 다 센다');
 assert.equal(two.result.상태,'오류');
 assert.match(two.result.오류,/출처가 둘 이상인 기록 2건/);
 assert.match(unwell({unmatchedOrders:1}).result.오류,/맞지 않는 주문 1건/);
 assert.match(unwell({}).result.오류,/하루 넘게/);
});
test('실험 폴더는 개인 보관함에 하나만 있을 때 찾아 쓴다',t=>{
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'sns-daily-'));t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
 const add=name=>{const d=path.join(home,'Documents','SYNK-보관함','홍보마케팅','outputs',name,'실험','SNS');fs.mkdirSync(d,{recursive:true});fs.writeFileSync(path.join(d,'전환공개.json'),'{}');return d};
 assert.throws(()=>findDir(home));
 const only=add('a');fs.mkdirSync(path.join(home,'Documents','SYNK-보관함','홍보마케팅','outputs','다른 일'));
 assert.equal(findDir(home),only);
 add('b');assert.throws(()=>findDir(home),/2곳/);
});
