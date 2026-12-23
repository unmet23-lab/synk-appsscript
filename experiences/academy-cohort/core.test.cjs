'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('./core.js');
const {now,dated,undated} = require('./dated.cjs');
dated();
const [T,H,S,P]=C.kinds;
function ticket(kind,id='A001',date=C.options(kind)[0]||'2027-02-12',staff=kind===S?'후보 A':'대표') {
  return {...C.empty(kind),id,date,dates:kind===P?[]:[date],state:'확정',verified:true,accepted:true,staff,
    f9:kind===T?'가능':'',f10:kind===T?'가능':'',primary:kind===P?'견적서':C.empty(kind).primary};
}
test('세 종류의 신청을 네 줄만 읽고 2월 요청과 구분',()=>{
  for(const [k,kind] of C.kinds.slice(0,3).entries()){
    const r=C.parse('['+kind+' 사전 신청]\r\n가능일 '+C.options(kind).join(',')+'\r\n업종 '+(k?'카페':'기타')+'\r\n대기 희망');
    assert.deepEqual(r.dates,C.options(kind));
    assert.equal(r.kind,kind);assert.equal(r.wait,true);
    assert.equal(r.date,k?'':'2027-01-12');
    assert.equal(C.save([],{...r,id:'K004'})[0].state,'접수');
  }
  assert.equal(C.parse('[사장님 무료 실습 신청]\n희망 회차 2027-03-02 (화) 14:00~17:00 실시간 온라인').primary,'지원사업');
  const paid=C.parse('[사장님 출강 신청]\n희망일 2027-03-06\n먼저 배울 기능 직원 교육\n함께 배우고 싶은 기능 견적서, 리뷰 분석');
  assert.equal(paid.primary,'직원 교육');assert.deepEqual(paid.extra,['견적서','리뷰 분석']);
  assert.equal(C.parse('[사장님 출강 신청]\n희망일 2027-03-06').primary,'');
});
test('자유 응답과 연락처를 거절하고 위조된 날짜와 중복 주제도 거부',()=>{
  for(const bad of ['','업종 카페','[사장님 무료 실습 신청]\n희망 회차 2027-03-01',
    '[사장님 출강 신청]\n희망일 2027-02-30','[사장님 출강 신청]\n희망일 2027-03-16\n실습 과제 가상의 메모',
    '[사장님 출강 신청]\n희망일 2027-03-16\n먼저 배울 기능 하루 결산\n함께 배우고 싶은 기능 하루 결산',
    '[사장님3회 사전 신청]\n가능일 2027-02-16\n업종 카페\n대기 희망\n가상 이메일 test@example.invalid',
    '[강사1기 사전 신청]\n가능일 2027-02-12\n업종 기타\n대기 미희망']) assert.throws(()=>C.parse(bad));
});
test('4명과 18명 배정, 동일 번호와 초과 및 이중 배정 차단',()=>{
  let rows=[],n=0;
  const add=(kind,date)=>{rows=C.save(rows,ticket(kind,'A'+String(++n).padStart(3,'0'),date));};
  for(let j=0;j<4;j++)add(T);
  for(const day of ['2027-02-09','2027-02-16'])for(let j=0;j<3;j++)add(H,day);
  for(const day of C.options(S))for(let j=0;j<3;j++)add(S,day);
  assert.equal(rows.length,22);
  assert.throws(()=>C.save(rows,ticket(P)),/이미/);
  for(const k of [T,H,S])assert.throws(()=>C.save(rows,ticket(k,'D200')),/정원/);
  assert.throws(()=>C.save(rows,ticket(H,'A023','2027-02-10')),/정원/);
  assert.throws(()=>C.save(rows,{...ticket(S,'A023'),state:'대기'}),/희망/);
  const next=C.save(rows,{...rows[10],state:'취소'},rows[10].id);
  assert.equal(rows[10].state,'확정');
  const feb=C.parse('[사장님 무료 실습 신청]\n희망 회차 2027-02-23');
  const confirmed=C.save(next,{...feb,id:'Z013',staff:'후보 A',verified:true,accepted:true,state:'확정'});
  assert.match(C.stats(confirmed),/1회반 12\/12/);
  assert.equal(C.load(C.dump(confirmed)).length,23);
});
test('대체일은 같은 반이고 무료 1회반에는 한 후보만 배정',()=>{
  assert.throws(()=>C.save([ticket(H)],ticket(H,'A012','2027-02-10')),/대체일/);
  assert.throws(()=>C.save([ticket(S)],ticket(S,'A012',undefined,'후보 B')),/같은/);
  assert.throws(()=>C.save([],{...ticket(S),primary:'견적서'}));
  assert.throws(()=>C.save([],{...ticket(S),accepted:false}));
  assert.throws(()=>C.save([],{...ticket(S),verified:false}));
  assert.throws(()=>C.save([],{...ticket(S),date:'2027-03-04'}));
  assert.throws(()=>C.save([],{...ticket(P),primary:''}));
});
test('모든 업종의 10개 수업에 실습 링크, 교안 쪽, 정답 분리',()=>{
  const hashes=['profile','grants','order','quote','cash','leads','promo','reviews','site','guide'];
  const desk=fs.readFileSync(path.join(__dirname,'../synk-home-v2/public/ai/owners/desk/app.js'),'utf8');
  const all=new Set();
  for (const shop of C.shops) for(const [i,primary] of C.topics.entries()) {
    const r={...ticket(P),shop,primary,staff:'후보 A'};
    const plan=C.lesson(r),handout=C.worksheet(r);
    assert.ok(plan.includes('desk/#'+hashes[i]) && desk.includes("id: '"+hashes[i]+"'"));
    assert.ok(plan.includes('강사 교안 '+(23+i)+'쪽, 사장님 활동지 '+(6+i)+'쪽'));
    assert.match(plan,/진행자만 보는 검산 기준/);
    assert.doesNotMatch(handout,/진행자만 보는|검산 답|A001|후보 A/);
    assert.ok(plan.includes(primary) && handout.includes(primary));
    all.add(plan.split('실습 자료\n')[1].split('\n')[0]);
  }
  assert.equal(all.size,60);
  assert.match(C.lesson({...ticket(P),shop:'카페'}),/42,000원.*70,000원/);
  assert.match(C.lesson(ticket(H)),/공동반 추가 연습/);
  assert.doesNotMatch(C.worksheet(ticket(H)),/검산 답/);
  assert.throws(()=>C.lesson(ticket(T)));
});
test('7, 14, 30일 경계에 실제 응답 수치만 표시, 3회반 양쪽 구분',t=>{
  const r=ticket(H);
  const [a,b,c,d]=C.days(r);
  assert.deepEqual([a.due,b.due,c.due,d.due],['2027-01-26','2027-02-02','2027-02-18','2027-02-16']);
  const entry={lesson:a.lesson,day:7,count:2,mode:'직접',before:10.5,after:4.5};
  t.mock.method(Date,'now',()=>Date.parse('2027-01-25T14:59:59.999Z'));
  assert.throws(()=>C.observe([r],r.id,entry),/점검일/);
  Date.now.mock.mockImplementation(()=>Date.parse('2027-01-25T15:00:00Z'));
  let list=C.observe([r],r.id,entry);
  assert.match(C.report(list[0]),/12분 절약/);
  assert.match(C.report(list[0]),/확인 예정/);
  Date.now.mock.mockImplementation(()=>Date.parse('2027-05-14T15:00:00Z'));
  assert.throws(()=>C.observe(list,r.id,{...entry,day:14,count:1}),/누적/);
  assert.throws(()=>C.observe(list,r.id,{...entry,day:14,before:''}));
  list=C.observe(list,r.id,{...entry,day:14,mode:'자동',count:5,before:5,after:7});
  list=C.observe(list,r.id,{...entry,lesson:d.lesson,mode:'미사용',count:0,before:0,after:0});
  const report=C.report(list[0]);
  assert.match(report,/미사용 0회/);assert.match(report,/미응답/);
  assert.match(report,/10분 더 소요/);assert.doesNotMatch(report,/누적 7회/);
  assert.throws(()=>C.save(list,{...list[0],shop:'카페'},r.id));
  assert.throws(()=>C.save(list,{...list[0],state:'취소'},r.id));
  assert.deepEqual(C.load(C.dump(list)),list);
  assert.equal(C.observe(list,r.id,entry,true)[0].observations.length,2);
});
test('백업의 부가 키, 연락처, 잘못된 날짜, 위조된 인원과 중복 성과 차단',()=>{
  const r=ticket(S),before=C.dump([r]);
  for(const rows of [[r,r],[{...r,staff:'<img>'}],[{...r,shop:'test@example.invalid'}],[{...r,id:'a'}],
    [{...r,raw:'test'}],[{...r,dates:['2027-02-30']}],[{...r,observations:[{}]}],
    [r,{...r,id:'A002'},{...r,id:'A003'},{...r,id:'A004'}]]) {
    assert.throws(()=>C.load(JSON.stringify({version:1,rows})));
  }
  assert.throws(()=>C.load(before.replace('"version":1','"version":2')));
  assert.throws(()=>C.load('{'));
  assert.deepEqual(C.load(before),[r]);
});
test('1월 성과가 있는 3회반의 2월 반 이동과 취소, 남은 자리 회복',t=>{
  t.mock.method(Date,'now',()=>Date.parse('2027-02-02T05:00:00Z'));
  const r={...ticket(H),dates:C.options(H)};
  const entry={lesson:'2027-01-19',day:7,count:2,mode:'직접',before:4,after:4};
  let list=C.observe([r],r.id,entry);
  const rec=list[0];
  assert.match(C.report(rec),/시간 차이 없음/);
  assert.doesNotMatch(C.report(rec),/시간이 더 걸린/);
  assert.throws(()=>C.load(JSON.stringify({version:1,rows:[{...rec,observations:[entry,entry]}]})),/중복/);
  for(const date of ['2027-02-10','2027-02-16']){
    list=C.save(list,{...rec,date},r.id);
    assert.equal(C.days(list[0])[3].lesson,date);
    assert.deepEqual(list[0].observations,[entry]);
  }
  const cancel=C.save(list,{...list[0],state:'취소'},r.id);
  assert.deepEqual(C.load(C.dump(cancel)),cancel);
  assert.deepEqual(C.days(cancel[0]).map(x=>x.lesson),Array(3).fill('2027-01-19'));
  assert.match(C.stats(cancel),/3회반 0\/6/);
  assert.throws(()=>C.observe(cancel,r.id,{...entry,lesson:'2027-02-16'}));
  assert.equal(C.observe(cancel,r.id,{...entry,day:14})[0].observations.length,2);
  assert.throws(()=>C.save(list,{...rec,shop:'꽃집'},r.id));
  assert.throws(()=>C.save(list,{...rec,date:'2027-02-11'},r.id));
});
test('맞춤 출강 협의일을 여러 개 추가하고 배정일 변경',()=>{
  const r={...ticket(P),dates:['2027-02-12','2027-02-13']};
  const res=C.save(C.save([],r),{...r,date:r.dates[1]},r.id);
  assert.deepEqual(C.load(C.dump(res)),res);
  for (const v of ['2027-02-13','2027-02-30','2027-02-01','실제 문의',null]){
    assert.throws(()=>C.save([],{...r,dates:[...r.dates,v]}));
  }
  assert.throws(()=>C.save([],{...r,date:'2027-02-17'}));
});
test('업종에 맞는 설명과 단위',()=>{
  for(const shop of C.shops)for(const primary of C.topics){
    assert.doesNotMatch(C.lesson({...ticket(P),shop,primary}),/수령 줄가|여부은|여부을|[칸종장]로 바꿔/);
  }
});
test('전원 동의 뒤에만 공동반 대체일과 1회반 담당 후보를 일괄 변경',t=>{
  t.mock.method(Date,'now',()=>Date.parse('2027-03-24T05:00:00Z'));
  const group=['A001','A002','A003'].map(id=>({...ticket(H,id),dates:C.options(H)}));
  const row={...group[0],date:'2027-02-10'};
  const original=C.dump(group);
  assert.deepEqual(C.peers(group,row,row.id),['A002','A003']);
  assert.throws(()=>C.save(group,row,row.id),/동의/);
  assert.throws(()=>C.save([group[0],ticket(H,'A002')],row,row.id,true),/가능일/);
  assert.ok(C.save(group,row,row.id,true).every(r=>r.date===row.date));
  const entry={lesson:'2027-02-09',day:7,count:2,mode:'직접',before:4,after:2};
  assert.throws(()=>C.save(C.observe(group,'A002',entry),row,row.id,true),/성과/);
  assert.equal(C.dump(group),original);
  const once=group.map(a=>ticket(S,a.id));
  const change={...once[1],staff:'후보 B'};
  assert.throws(()=>C.save(once,change,change.id),/동의/);
  assert.ok(C.save(once,change,change.id,true).every(r=>r.staff==='후보 B'));
  assert.throws(()=>C.save(C.observe(once,'A003',{...entry,lesson:once[0].date}),change,change.id,true),/성과/);
});
test('성과 없는 취소 건만 원래 번호로 새 과정 재접수',()=>{
  const r=ticket(H);
  const other={...C.empty(S),id:r.id,dates:C.options(S)};
  const cancel=C.save([r],{...r,state:'취소'},r.id);
  assert.throws(()=>C.save([r],other,r.id));
  assert.throws(()=>C.save(cancel,{...other,accepted:true},r.id));
  const next=C.save(cancel,other,r.id);
  assert.deepEqual(next,[other]);
  assert.equal(C.load(C.dump(next))[0].id,r.id);
});
test('교안과 결과지에서 임의 원문이나 고정 과정 변경을 허용하지 않는다',()=>{
  for(const method of [C.worksheet,C.lesson,C.report]){
    for(const bad of [{extra:['원문']},{date:'원문'},{primary:'견적서'},{kind:'원문'}]){
      assert.throws(()=>method({...ticket(H),...bad}));
    }
  }
});
test('강사 개강일과 공동반 두 날짜의 확인을 분리한다',()=>{
  const row=ticket(T);
  assert.throws(()=>C.save([],{...row,f9:'조율필요',f10:'불가'}));
  assert.throws(()=>C.save([],{...row,f9:'',f10:'가능'}));
  assert.throws(()=>C.save([],{...row,f9:'메모'}));
  assert.throws(()=>C.save([],{...ticket(S),f10:'가능'}));
  const r=C.save([],{...row,f9:'불가',f10:'가능'})[0];
  assert.equal(r.date,'2027-01-12');
  assert.equal(C.load(C.dump([r]))[0].f9,'불가');
});
test('1월 수업 후 첫 점검 전 취소자도 실제 확인 시에만 결과를 기록한다',t=>{
  t.mock.method(Date,'now',()=>Date.parse('2027-01-20T01:00:00Z'));
  const row=ticket(H);
  const cancel=C.save([row],{...row,state:'취소'},row.id);
  Date.now.mock.mockImplementation(()=>Date.parse('2027-01-26T01:00:00Z'));
  assert.doesNotMatch(C.report(cancel[0]),/미응답/);
  assert.match(C.stats(cancel),/미확인 성과 0/);
  const next=C.observe(cancel,row.id,{lesson:'2027-01-19',day:7,count:1,mode:'직접',before:10,after:3});
  assert.match(C.report(next[0]),/7분 절약/);
});
test('강사 사전 신청 네 줄에서 가능과 조율, 불가를 구별하고 중복과 자유 입력 차단',()=>{
  const read=when=>C.parse('[강사1기 사전 신청]\n가능일 '+when+'\n업종 기타\n대기 희망');
  const r=read('2027-02-10');
  assert.deepEqual([r.date,r.f9,r.f10],['2027-01-12','불가','가능']);
  const q=read('2027-02-09(조율필요),2027-02-10');
  assert.equal(q.f9,'조율필요');
  assert.equal(q.f10,'가능');
  for(const bad of ['2027-02-09,2027-02-09(조율필요)','2027-02-10(메모)','2027-02-16','2027-02-10,2027-01-12'])assert.throws(()=>read(bad));
});
test('날짜를 정하기 전 신청은 가능일 없이 접수와 대기로 두고 확정은 날짜가 정해진 뒤에 한다',t=>{
  undated(t);
  for(const [i,kind] of [T,H,S].entries()){
    const r=C.parse('['+kind+' 사전 신청]\n가능일 '+C.undated+'\n업종 '+(i?'카페':'기타')+'\n대기 희망');
    assert.deepEqual([r.dates,r.date,r.f9,r.f10,r.wait],[[],'','','',true]);
    const [saved]=C.save([],{...r,id:'K00'+i});
    assert.equal(saved.state,'접수');
    assert.equal(C.save([saved],{...saved,state:'대기'},saved.id)[0].state,'대기');
    assert.deepEqual(C.load(C.dump([saved])),[saved]);
    assert.throws(()=>C.save([saved],{...saved,state:'확정',accepted:true,verified:true,staff:'대표'},saved.id),/날짜가 정해진 뒤/);
    // 옛 화면에서 낸 날짜 있는 신청도 읽기는 한다.
    assert.ok(C.parse('['+kind+' 사전 신청]\n가능일 '+(i?C.options(kind)[0]:'2027-02-09')+'\n업종 '+(i?'카페':'기타')+'\n대기 희망').dates.length);
  }
  assert.throws(()=>C.parse('[사장님1회 사전 신청]\n가능일 \n업종 카페\n대기 희망'));
  assert.throws(()=>C.parse('[사장님1회 사전 신청]\n가능일 '+C.undated+',2027-02-23\n업종 카페\n대기 희망'));
  assert.deepEqual([C.empty(T).date,C.empty(T).dates],['',[]]);
  const text=C.stats([]);
  assert.match(text,/날짜 미정/);assert.doesNotMatch(text,/2\/9|2\/16|2\/23|3\/2/);
  for(const kind of [T,H,S])assert.ok(!(Date.parse('2030-01-01')>=C.closeAt(kind)));
  // 맞춤 출강은 1기 일정과 상관없이 그대로 확정한다.
  assert.equal(C.save([],ticket(P))[0].state,'확정');
});
test('날짜가 정해지면 가능일을 채워야 확정된다',()=>{
  const r={...C.empty(S),id:'K010',dates:[],date:''};
  assert.throws(()=>C.save([],{...r,state:'확정',accepted:true,verified:true,staff:'후보 A'}));
  assert.equal(C.save([],{...r,dates:['2027-02-23'],date:'2027-02-23',state:'확정',accepted:true,verified:true,staff:'후보 A'})[0].state,'확정');
});
test('공개 신청 쪽의 마감 시각은 접수 규칙과 같다',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../synk-home-v2/public/ai/owners/first/index.html'),'utf8');
  const close=name=>html.match(new RegExp('data-close-'+name+'="([^"]*)"'))?.[1];
  assert.deepEqual([close('instructor'),close('owner'),close('owner')],[T,H,S].map(kind=>now.close[kind]));
  assert.equal(now.dated,Boolean(now.close[T]&&now.close[H]&&now.close[S]));
});
