import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {key,DAY} from '../tools/그록마케팅/선별.mjs';
import {buyerStats} from '../tools/그록마케팅/발주처이력.mjs';
import {buyerId} from '../tools/그록마케팅/반복발주.mjs';
import {board} from '../tools/그록마케팅/수주목록.mjs';
import {mergeReview} from '../tools/그록마케팅/수동합치기.mjs';
import {scan,save,select} from '../tools/그록마케팅/외주속보.mjs';
import {budget,loadBook,combine} from '../tools/그록마케팅/속보장부.mjs';
import {crew,hints,specialist} from '../tools/그록마케팅/전문게시판.mjs';

const day='2026-12-20',url=crew+'/1567',id=key(url),now=Date.parse(day+'T08:00:00+09:00');
const item={url,score:10,stamp:'A',...hints('광고 대행사 장기 편집','건당 35만원',day,'2026-12-21')};
const post='<h1>광고 숏폼 영상 편집자 외주 모집</h1> 2026.12.03 10:12 제작 예시스튜디오 담당자 가명 페이 건당 35만원 계약서 작성 모집 마감일 ~12월 21일 (월) D-1 '+
  '<!--BeforeDocument(1567,123)-->저희는 광고 대행사입니다. 매월 숏폼 편집자 모집. 원본 제공. 지원 방법은 포트폴리오 제출. <!--AfterDocument(1567,123)-->';
async function setup(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'groksales-')),lab=path.join(dir,'lab');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const paths={dir,root:path.join(dir,'web'),repo:dir};
  const file=path.join(lab,day+'.외주속보.json');
  await scan({...paths,dir:lab,events:[],index:{entries:[],missing:[]},now,listing:async()=>[item],
    read:async()=>({됨:true,형식:'text/html',끝주소:url,글:post}),
    choose:async()=>[{n:0,reason:'월별 여러 편 의뢰',edge:'먼저 첫 편을 검토합니다',question:'납기일은 언제인가요?'}]});
  const a=budget(dir,day,save);
  a.book.list[id]={stamp:'A',first:now-1000,checked:0,closed:false};a.flush();
  return {paths,dir,file,merge:(ms=now)=>mergeReview(paths,file,id,ms)};
}
test('별도 검토는 승인과 예산을 옮기지 않고 마감 요약에 한 번 합친다',async t=>{
  const {merge,paths,dir}=await setup(t);
  assert.equal(board(paths,[],now).summary.urgent,0);
  assert.deepEqual(merge(),{id,stage:'선별',merged:true,spent:0,urgent:1});
  assert.equal(merge().merged,false);
  const b=loadBook(dir,day);
  assert.equal(combine(null,b).stats.별도대조.matched,1);
  assert.equal(combine(null,b).stats.속보.matched,0);
  assert.equal(select([item],{list:{},changes:{},charges:[]},b,[],new Set(),now+DAY,0).picked.length,0);
  assert.throws(()=>merge(now+DAY+1),/대조/);
  b.list[id].stamp='B';save(path.join(dir,day+'.외주속보.json'),JSON.stringify(b));
  assert.throws(()=>merge(),/조건/);
});
test('한 건의 문의는 제출과 구분하고 증빙 중복을 막는다. 회신 후 새 제안을 준비한다',async t=>{
  const {merge,paths,dir}=await setup(t);
  merge();
  const show=(args=[],time=now)=>board(paths,args,time);
  const record=(stage,n,time=now)=>{
    const receipt=path.join(dir,n+'.png');
    fs.writeFileSync(receipt,Buffer.from('89504e470d0a1a0a0'+n,'hex'));
    return show(['후속',id,stage,new Date(time+9*3600000).toISOString().slice(0,19)+'+09:00',receipt],time);
  };
  assert.throws(()=>record('문의발송',1),/진행/);
  show(['후속',id,'문의승인']);
  const result=record('문의발송',1);
  assert.equal(result.summary.funnel.문의발송,1);
  assert.equal(result.summary.funnel.제출,0);
  assert.equal(result.summary.urgent,1);
  assert.equal(show([],now+DAY).rows[0].n,0);
  assert.throws(()=>record('문의발송',2));
  assert.throws(()=>record('견적요청',1));
  assert.throws(()=>merge(),/진행/);
  assert.equal(record('견적요청',2,now+1000).rows[0].step,'견적요청');
  assert.equal(show(['제안재개',id],now+2000).rows[0].step,'근거 보완');
  assert.equal(record('유료테스트',3,now+3000).rows[0].step,'유료테스트');
  assert.equal(record('정기계약',4,now+4000).summary.funnel.입금,0);
  const paid=record('입금',5,now+5000);
  assert.equal(paid.rows[0].step,'입금');assert.equal(paid.summary.funnel.정기계약,1);
  assert.throws(()=>record('정기계약',6,now+6000),/대상/);
  const folder=path.join(dir,'수주자료',id);
  for(const file of fs.readdirSync(folder).filter(f=>f.endsWith('.png')))fs.writeFileSync(path.join(folder,file),'changed');
  const altered=show([],now+6000);
  assert.equal(altered.rows[0].step,'후속 증빙 확인');assert.equal(altered.summary.funnel.입금,0);assert.equal(altered.summary.proof,1);
  assert.throws(()=>show(['증빙복구',id,path.join(dir,'6.png')],now+7000),/다른 증빙/);
  let restored;
  for(const n of [1,2,3,4,5])restored=show(['증빙복구',id,path.join(dir,n+'.png')],now+7000);
  assert.equal(restored.rows[0].step,'입금');assert.equal(restored.summary.funnel.문의발송,1);
});
test('보류 해소 후 계약한 공고는 입금 처리가 가능하고 입금 이후로 후퇴하지 않는다',async t=>{
  const {merge,paths,dir}=await setup(t);
  merge();
  board(paths,['후속',id,'보류'],now);
  board(paths,['후속',id,'계약'],now+1000);
  const file=path.join(dir,'receipt.png');
  fs.writeFileSync(file,Buffer.from('89504e470d0a1a0a1234','hex'));
  const paid=board(paths,['후속',id,'입금',day+'T08:00:02+09:00',file],now+2000);
  assert.equal(paid.rows[0].step,'입금');
  assert.throws(()=>board(paths,['후속',id,'정기계약',day+'T08:00:03+09:00',file],now+3000),/대상/);
});
test('대행사 신규 글 우선, 재게시와 같은 제목은 제외하고 3회 이후 확인일 계산',async()=>{
  const buyer=buyerId('예시스튜디오');
  const prior=[1,8,15,16].map((d,i)=>({buyer,url:crew+'/'+(2100+i),date:'2026-12-'+String(d).padStart(2,'0'),
    agency:true,repeat:true,work:'w'+i,status:i===3?'재게시 확인':'마감',rate:{low:320000,grade:'우선 검토',net:180000}}));
  prior.push({...prior[1],url:crew+'/3001'});
  const r=buyerStats(prior,day)[0];
  const repost=buyerStats([{...prior[2],url:crew+'/3003',date:day,sameTitle:true},prior[2]],day)[0];
  assert.equal(repost.unique.length,1);assert.equal(repost.unique[0].date,day);
  assert.equal(r.watch,'2026-12-22');assert.equal(r.unique.length,3);
  assert.equal(buyerStats(prior.slice(0,2),day)[0].watch,'');
  const items=await specialist(async site=>({됨:true,형식:'text/html',끝주소:site,글:'<a href="/crewRecruitingPro/2345">기업 영상 편집 외주</a> 제작 예시스튜디오 제목 다음 영상'}),day,prior,[],true);
  assert.equal(items[0].priorCount,3);assert.equal(items[0].priorAgency,true);
  const list=[{...item,url:crew+'/2001',low:true,score:150},items[0],{...items[0],url:crew+'/3000',score:1,known:false,priorAgency:false}];
  const selected=select(list,{list:{},changes:{},charges:[]},null,[],new Set(),now+13*3600000,10);
  assert.equal(selected.picked[0].url,items[0].url);assert.equal(selected.waiting,1);
});