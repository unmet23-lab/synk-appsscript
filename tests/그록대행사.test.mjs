import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {agencyBuyer,screen,boards,boardLinks,boardItem} from '../tools/그록마케팅/영상게시판.mjs';
import {scout,validateLead,huntFile} from '../tools/그록마케팅/발주탐색.mjs';
import {pipeline,appendOutcome} from '../tools/그록마케팅/기회분석.mjs';
import {followSales,agencyPreference,searchFocus} from '../tools/그록마케팅/영업후속.mjs';
import {feedback} from '../tools/그록마케팅/성과.mjs';
import {key} from '../tools/그록마케팅/선별.mjs';
import {salesDesk} from '../tools/그록마케팅/수주인계.mjs';

const day='2026-12-20',now=Date.parse(day+'T10:00:00+09:00');
const index={entries:[],missing:[]},url=boards[1]+'/9876';
const offer='광고 숏폼 영상 편집자 모집 공고입니다';
const details='원본 제공 건당 제작비 협의, 상시모집, 지원 방법은 제출 양식 참조.';
const buyer='광고 대행사입니다. 광고주 원본 전달 후 소재 변형을 요청합니다.';
const doc=(u,글)=>({됨:true,형식:'text/html',끝주소:u,글});
function page(s){
  return doc(url,'<ul class="rc_wrap1_ul2">'+offer+'</ul><meta property="article:published_time" content="'+day+'T09:00:00">모집/근무조건 급여 건별 '+details+s+'<div id="bo_v_share">');
}
function folder(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'agency-check-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return {dir,repo:dir,root:dir,day,index,now,save:(p,s)=>fs.writeFileSync(p,s,{flag:'wx'})};
}
test('대행사가 보내는 외주와 대행사를 찾는 광고주, 재위탁 조건을 분리한다',async()=>{
  const ban='제3자 재외주 불가. 대리 작업 금지.';
  for(const note of [ban,'광고 대행사를 찾습니다.','프로덕션 모집','광고대행사 경력 우대','하청 금지','물량 초과','프로덕션에서 편집 경력 2년 이상','대행사에서 제작한 기존 광고 리사이즈','광고 대행사입니다. 사내 정규직 채용','대행사입니다. 제작해 드립니다.']){
    assert.equal(agencyBuyer(offer+' '+note),false,note);
    assert.notEqual(boardItem(url,page(note)).lane,'대행사');
  }
  assert.equal(agencyBuyer('안녕하세요. 광고대행사 예시컴퍼니에서 유튜브 콘텐츠를 진행하고 있습니다.'),true);
  assert.equal(agencyBuyer('광고대행사 예시컴퍼니에서 근무한 경력자 우대'),false);
  assert.equal(agencyBuyer('광고대행사입니다. 기존 프로덕션 교체로 편집자 급구'),true);
  for(const note of ['제3자 외주 불가','2차 외주 금지','재 외주 불가']){
    assert.ok(screen(offer+' '+details+' '+note).flags.includes('계약자 직접 수행 조건 확인'));
  }
  const d=page(buyer+ban+' 비대면 미팅 필수.');
  const x=boardItem(url,d);
  assert.equal(x.lane,'대행사');
  const result=await validateLead(x,day,index,async()=>d,()=>null,true);
  assert.ok(result.flags.includes('계약자 직접 수행 조건 확인'));
  assert.ok(!result.flags.includes('대면 미팅 필수'));
  assert.ok(result.tags.includes('소재 변형'));
  assert.doesNotMatch(result.evidence,/대리 작업|9876/);
  assert.equal(screen(offer+' '+details+' AI 및 외주불가').error,'접수 제한과 채용');
  assert.equal(screen(offer+' '+details+' 외주 금지').error,'접수 제한과 채용');
  assert.equal(screen('영상 재외주 불가 '+details).error,'영상 제작 요청 미확인');
});
test('두 번째 목록에서 원본과 콘티 인계 단서를 읽고 중복과 기존 출처는 뺀다',async()=>{
  const items=Array.from({length:7},(_,i)=>'<a href="'+boards[1]+'/'+i+'">콘티 제공 숏폼 편집자 모집</a>').join('');
  const read=async u=>doc(u,u.endsWith('page=2')?items+items:'');
  const links=await boardLinks(read,new Set([key(boards[1]+'/0')]),[],true);
  assert.equal(links.length,5);assert.equal(new Set(links).size,5);
  assert.ok(!links.includes(boards[1]+'/0'));
});
test('게시판 4곳을 본 날에도 유효한 대행사 후보 3곳은 대조하며 중복은 차감하지 않는다',async t=>{
  const opts=folder(t);
  const read=async u=>doc(u,offer+' '+details+buyer);
  const links=async()=>Array.from({length:4},(_,i)=>boards[1]+'/'+i);
  const find=async(d,f,l)=>Array.from({length:9},(_,i)=>({
    date:day,deadline:'',url:'https://example.org/'+l.limit+'/'+(i||1),evidence:offer,edge:'기획안 전달 후 납품',reason:'편집 물량 증가',question:'변형은 몇 편인가요?'}));
  const r=await scout({...opts,read,find,links,seen:new Set()});
  assert.equal(r.checked,10);assert.equal(r.stats.대행사.checked,3);
  const r2=await scout({...folder(t),read,find,links,seen:new Set(),prefer:'공식'});
  assert.equal(r2.checked,10);assert.equal(r2.stats.대행사.checked,4);
});
test('수시 의뢰의 실제 결과만 단계별로 세며 접수 확인 전에는 제안 대상으로 올리지 않는다',async t=>{
  const opts=folder(t),id=key(url);
  const d=page(buyer);
  const row=await validateLead(boardItem(url,d),day,index,async()=>d,()=>null,true);
  opts.save(huntFile(opts.dir,day),JSON.stringify({day,rows:[row],stats:{}}));
  const flow=pipeline(opts);
  assert.ok(flow.tracking.some(x=>x.id===id));
  const {desk,joint}=await salesDesk({...opts,ranked:[],trials:{events:[]},readOnly:true});
  assert.equal(desk.inquiries.length,1);assert.equal(desk.pick,null);assert.equal(joint.order.shortlist.length,0);
  for(const stage of ['문의승인','견적요청','견적요청','유료테스트'])appendOutcome(opts.dir,day,id,stage,flow,now);
  const events=feedback(opts.dir,day);
  events.push({at:day,stage:'입금',time:new Date(now+10000).toISOString(),id});
  const result=followSales(flow,events,day,now);
  assert.deepEqual(result.video['게시판 대행사'],{원문일치:1,문의발송:0,정기계약:0,문의승인:1,제출:0,회신:0,견적요청:1,견적:0,유료테스트:1,계약:0,입금:0});
  assert.deepEqual(agencyPreference(result),{channel:'게시판',stage:'유료테스트'});
  assert.match(searchFocus(flow,result),/유료테스트/);
  assert.doesNotMatch(searchFocus(flow,result),/9876|https/);
  const sent=[{at:day,id,stage:'제출',time:new Date(now).toISOString()},{at:day,id,stage:'문의승인',time:new Date(now+5000).toISOString()}];
  for(const order of [sent,[...sent].reverse()]){
    const status=followSales(flow,order,'2026-12-22',now+48*3600000);
    assert.equal(status.rows[0].stage,'제출');assert.ok(status.rows[0].due);
  }
  const paid=followSales(flow,[...events,{at:day,stage:'입금',id},{at:day,stage:'회신',id}],day,now);
  assert.equal(paid.rows[0].stage,'입금');
  assert.equal(paid.video['게시판 대행사'].계약,0);
  assert.deepEqual(followSales(flow,events,'2027-01-03',now).video,{});
});
