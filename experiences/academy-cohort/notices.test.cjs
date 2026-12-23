'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {prepare,extract,deliver,schedule}=require('./notices.cjs');
const A=require('./core.js');
const {dated,undated}=require('./dated.cjs');
dated();
const now=Date.parse('2026-12-16T00:00:00+09:00');
function fixture(){
 const i={id:'i1',responseId:'r1',revision:1,email:'academy@example.invalid',type:'SHIFT · 학교·기업·기관 AI 강의',classification:{category:'shift-lecture',isTest:false},status:'new',
   message:'[사장님1회 사전 신청]\n가능일 2027-02-23\n업종 카페\n대기 희망\n주간반복업무 가상\n참여조건확인 사장님 실습 최초 참여(처음 참여) 1인 사업자 무료 실습 준비물 참관 및 7일 14일 회신 확인\n제외확인 실명 연락처 고객자료 비밀값 미기재 확인',
   consent:'위 안내를 읽고, 문의 답변을 위한 개인정보 수집·이용에 동의합니다.',submittedAt:'2026-12-15T02:00:00Z'};
 const {r,ref}=extract(i,now);
 r.id='A001';return {items:[i],rows:[r],controls:{open:false,feb:'09',people:[{ref,id:r.id,active:true,inquiry:i.id}]},history:[],sent:new Map(),now};
}
const cards=p=>prepare(p).cards;
test('동의한 원본과 확인된 한 자리만 접수',()=>{
 const p=fixture(); assert.equal(cards(p)[0].type,'접수');
 assert.ok(!cards(p)[0].body.includes('@example'));
 for(const patch of [{status:'closed'},{status:'replied'},{consent:''},{classification:{category:'test',isTest:true}},{email:'bad'},{type:'다른 문의'},{message:'[SYNK 기능 점검 · 실제 문의 아님]'}, {submittedAt:'2026-12-30T18:00+09:00'}]){
   assert.equal(cards({...p,items:[{...p.items[0],...patch}]}).length,0);
 }
 p.items.push({...p.items[0],email:'ACADEMY@example.invalid',id:'i2',responseId:'r2'});
 assert.equal(cards(p).length,0);
 p.items[1].message='철회';p.items[1].classification={category:'privacy'};assert.equal(cards(p).length,0);
});
test('철회, 취소, 다른 반과 담당자 대조 전에는 보류',()=>{
 for(const change of [p=>p.controls.people[0].active=false,p=>p.rows[0].state='취소',p=>p.rows[0].kind='사장님3회',p=>p.items[0].email='other@example.invalid',p=>p.controls.people=[]]){
  const p=fixture();change(p);assert.equal(cards(p).length,0);
 }
});
test('선발 결과를 추측하지 않고 대기와 확정을 분리',()=>{
 const p=fixture(),ctl=p.controls.people[0];p.rows[0].state='대기';
 assert.equal(cards(p).length,0);ctl.result='대기';assert.equal(cards(p)[0].type,'대기');
 Object.assign(p.rows[0],{state:'확정',accepted:true,verified:true,staff:'후보 A'});ctl.result='확정';
 assert.equal(cards(p).length,0);p.controls.open=true;assert.equal(cards(p)[0].type,'확정');
});
test('회차별 안내, 한국 시간 전날, 접속 안내 확인 및 재발송 차단',async t=>{
 const p=fixture();p.controls.open=true;Object.assign(p.rows[0],{state:'확정',accepted:true,verified:true,staff:'후보 A'});
 const ctl=p.controls.people[0];ctl.result='확정';const card=cards(p)[0];
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-notice-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 await deliver(card,dir,{post:async(url,payload)=>{assert.match(url,/i1\/send-reply$/);assert.equal(payload.expectSent.i1,null);return {ok:true,relayOff:false,sentAt:now};}});
 const item=p.items[0];p.history.push(JSON.parse(fs.readFileSync(path.join(dir,card.key+'.json'))));
 p.sent.set(item.id,{subject:card.subject,at:now});item.status='replied';item.replyDraft=card.body;
 p.now=Date.parse('2027-02-21T14:59:59.999Z');assert.equal(cards(p).length,0);p.now++;
 assert.equal(cards(p).length,0);ctl.accessSent=true;assert.equal(cards(p)[0].type,'전날');
 p.now+=86400000;assert.equal(cards(p).length,0);
 await assert.rejects(deliver(card,dir,{post:async()=>assert.fail()}),{code:'EEXIST'});
});
test('응답을 잃은 경우 재발송하지 않는다',async t=>{
 const p=fixture(),card=cards(p)[0];const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synk-error-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 await assert.rejects(deliver(card,dir,{post:async()=>{throw Error('timeout')}}),/timeout/);
 p.history.push(JSON.parse(fs.readFileSync(path.join(dir,card.key+'.json'))));assert.equal(cards(p).length,0);
});
test('강사 12주 및 3회반 대체일',()=>{
 const r={kind:'강사1기',state:'확정',f9:'불가',f10:'가능'};
 assert.equal(schedule(r,'09').length,0);assert.equal(schedule(r,'10').length,12);
 assert.equal(schedule(r,'10')[4],'2027-02-10');
 assert.deepEqual(schedule({kind:'사장님3회',date:'2027-02-16',state:'확정'}),['2027-01-19','2027-01-26','2027-02-16']);
});
test('원문 자체에서 마감과 연락처, 수신 동의 검사',()=>{
 const i=fixture().items[0], deadline=Date.parse('2026-12-30T18:00+09:00');
 for(const patch of [{email:'not-mail'},{message:i.message.replace('참여조건확인','미확인')},{submittedAt:new Date(deadline).toISOString()},{consent:''}]){
   assert.equal(extract({...i,...patch},deadline),undefined);
 }
 assert.ok(extract({...i,submittedAt:new Date(deadline-1).toISOString()},deadline));
});
test('중복은 모두 보류하고 닫은 사본은 제외',()=>{
 const p=fixture();p.items.push({...p.items[0],id:'i2',responseId:'r2'});
 const result=prepare(p);assert.equal(result.cards.length,0);assert.equal(new Set(result.pending).size,2);
 p.items[1].status='closed';assert.equal(cards(p).length,1);
 p.rows=[];assert.match(prepare(p).pending[0],/원본 대조/);
});
test('강사 대기 안내를 준비한다',()=>{
 const p=fixture(),i=p.items[0];
 i.message='[강사1기 사전 신청]\n가능일 2027-02-09,2027-02-10(조율필요)\n업종 기타\n대기 희망\n과정조건확인 132만원 유료 과정 2027-01-12 첫 수업 참석 필수 및 12주 제안 일정 채용 배정 미보장 확인\n제외확인 실명 연락처 고객자료 비밀값 미기재 확인';
 const {ref,r}=extract(i,now);p.controls.people=[{ref,id:'A001',active:true,inquiry:i.id,result:'대기'}];p.rows=[{...r,id:'A001',state:'대기'}];
 assert.equal(cards(p)[0].type,'대기');
});
test('미연결 시 두 식별자를 표시하며 바뀐 문의 번호는 보류한다',()=>{
 const p=fixture(),ctl=p.controls.people[0];p.controls.people=[];
 const msg=prepare(p).pending[0];assert.ok(msg.includes('i1')&&msg.includes(ctl.ref));
 p.controls.people=[{...ctl,inquiry:'i2'}];assert.equal(cards(p).length,0);
 p.controls.people=[ctl];p.sent.set('i1',{at:null});assert.equal(cards(p).length,0);
});
test('강사 대체일을 관리자가 다르게 옮기면 안내 보류',()=>{
 const p=fixture(),i=p.items[0];i.message='[강사1기 사전 신청]\n가능일 2027-02-09\n업종 기타\n대기 미희망\n과정조건확인 132만원 유료 과정 2027-01-12 첫 수업 참석 필수 및 12주 제안 일정 채용 배정 미보장 확인\n제외확인 실명 연락처 고객자료 비밀값 미기재 확인';
 const {ref,r}=extract(i,now);p.controls={open:true,feb:'09',people:[{ref,inquiry:i.id,id:'A001',active:true,result:'확정'}]};
 p.rows=[{...r,id:'A001',state:'확정',accepted:true,verified:true}];assert.equal(cards(p).length,1);
 p.rows[0].f10='가능';p.controls.feb='10';assert.equal(cards(p).length,0);
});
test('응답 번호가 빠진 행만 보류하고 다른 사람은 계속 확인한다',()=>{
 const p=fixture();p.items.push({...p.items[0],id:'i4',responseId:undefined,email:'missing@example.invalid'});
 const a=prepare(p);assert.equal(a.cards.length,1);assert.match(a.pending[0],/원본 확인/);
});
test('날짜를 비운 동안에는 마감 없이 접수 안내를 준비하고, 뒤에 채운 가능일 때문에 보류하지 않는다',t=>{
 undated(t);
 const p=fixture(),i=p.items[0];
 i.message='[강사1기 사전 신청]\n가능일 일정 확정 전\n업종 기타\n대기 희망\n대상업무 가상\n신청경로 기타\n과정조건확인 132만원 유료 과정 2027년 2월 시작 첫 수업 참석 필수 및 12주 제안 일정 채용 배정 미보장 확인\n제외확인 실명 연락처 고객자료 비밀값 미기재 확인';
 p.now=Date.parse('2027-01-20T12:00:00+09:00');i.submittedAt='2027-01-20T02:00:00Z';
 const {ref,r}=extract(i,p.now);assert.deepEqual(r.dates,[]);
 p.controls.people=[{ref,id:'A001',active:true,inquiry:i.id}];p.rows=[{...r,id:'A001'}];
 assert.equal(cards(p)[0].type,'접수');
 // 날짜가 정해져 담당자가 본인에게 확인한 날을 적은 뒤에도 같은 신청으로 본다.
 Object.assign(p.rows[0],{dates:['2027-01-12'],date:'2027-01-12',f9:'가능',f10:'불가'});
 assert.equal(cards(p)[0].type,'접수');
 p.rows[0].state='대기';p.rows[0].wait=true;p.controls.people[0].result='대기';assert.equal(cards(p)[0].type,'대기');
 Object.assign(p.rows[0],{state:'접수',dates:[],date:'',f9:'',f10:''});p.controls.people[0].result='미선발';assert.equal(cards(p)[0].type,'미선발');
 assert.doesNotMatch(cards(p)[0].body,/1월|12월|2027-/);
});
