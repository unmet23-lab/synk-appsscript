const test=require('node:test'),assert=require('node:assert/strict');
const {model,samples,table}=require('./assignment.cjs');
test('모의 견적 다섯 건의 강사 몫과 별도 항목',()=>{
 const result=samples.map(model);assert.deepEqual(result.map(r=>r.share),[750000,700000,null,null,378000]);
 assert.deepEqual(result.map(r=>r.company),[250000,300000,null,null,162000]);
 assert.deepEqual(result.map(r=>r.review),['모의 검토 가능','모의 검토 가능','보류','보류','보류']);
 assert.equal(result[4].hour,126000);assert.equal(result[4].low,true);assert.ok(result[3].adminOver);
 for(const [i,reason] of [[2,'인정 전'],[3,'과목 불일치'],[4,'인정 만료']])assert.ok(result[i].reasons.includes(reason));
 const {header,data}=table();assert.ok(data.every(s=>s.split(',').length===header.split(',').length));
});
test('누구든 정지, 미인정, 기한, 대체자, 동의와 과목을 확인한다',()=>{
 const j=samples[0];
 for(const key of ['main','backup'])for(const change of [{suspended:true},{recognized:false},{available:false},{topic:'리뷰 분석'},{from:'2028-04-01'},{until:'2028-03-14'},{until:'2028-07-02'},{recent:false}])
   assert.equal(model({...j,[key]:{...j[key],...change}}).review,'보류');
 for(const change of [{agreed:false},{day:'2027-12-31'},{day:'2028-02-30'},{backup:j.main}])
   assert.equal(model({...j,...change}).review,'보류');
 assert.throws(()=>model({...j,material:'양성 수강료'}));assert.throws(()=>model({...j,minutes:0}));
});
