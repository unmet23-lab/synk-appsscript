'use strict';
const test=require('node:test'),eq=require('node:assert/strict');
const root='../synk-home-v2/public/ai/owners/coach/';
require(root+'copy.js');
const K=require(root+'coach.js');
const date='2024-01-05', shop='꽃집', n=3;
const h=[{day:7,mode:'직접',count:2,before:10,after:3}];
test('열 과목과 7, 14, 30일 점검은 달력에서 수업일과 선택한 날짜를 다시 연다',()=>{
 for(let t=0;t<10;t++){
  const links=K.calendar(date,t).split('\r\n').filter(x=>x.startsWith('URL:'));
  eq.equal(links.length,3);
  links.forEach((x,i)=>{
    const u=new URL(x.slice(4));
    eq.equal(u.hash,'#impact');
    eq.deepEqual(K.link(u.search),{topic:t,date,day:[7,14,30][i]});
  });
 }
 for(const q of ['?topic=3','?topic=3&date=2024-02-30&day=14','?topic=3&date=2024-01-05&day=14&day=7','?topic=10&date=2024-01-05&day=30','?topic=2&date=2024-01-05&day=0'])eq.equal(K.link(q),null);
});
test('내 기록은 과목과 업종과 수업일을 구분한다. 손상되거나 외부 값이 낀 기록은 복원하지 않는다',()=>{
 const raw=K.pack(date,n,shop,h);
 eq.deepEqual(K.unpack(raw,date,n,shop),h);
 for(const alt of [[date,4,shop],['2024-01-04',n,shop],[date,n,'카페']]){
   eq.notEqual(K.historyKey(...alt),K.historyKey(date,n,shop));eq.throws(()=>K.unpack(raw,...alt));
 }
 for(const rows of [[],[...h,...h],[{...h[0],memo:'제외'}],[...h,{...h[0],day:14,count:1}]])eq.throws(()=>K.pack(date,n,shop,rows));
 eq.throws(()=>K.unpack('not JSON',date,n,shop));
});
test('업종 6개에서 연습 질문이 열 과목에 연결된다',()=>{
 for(const s of ['카페','음식점','미용실','꽃집','베이커리','기타'])for(let i=0;i<10;i++){
   const r=K.recommend(s,i);eq.equal(r.topic,i);eq.ok(r.why.includes(globalThis.CoachCopy.courses[i].topic));
 }
});
