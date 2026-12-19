import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {scout,validateLead} from '../tools/그록마케팅/발주탐색.mjs';
import {lanes,prompt} from '../tools/그록마케팅/영상조사.mjs';
import {boards,boardLinks,boardItem,article} from '../tools/그록마케팅/영상게시판.mjs';
import {readBatch,salesDesk} from '../tools/그록마케팅/수주인계.mjs';

const day='2026-12-22',deadline='2026-12-27',index={entries:[],missing:[]};
const evidence='브랜드 광고 영상 제작 용역 제안요청 공고';
const proposal={edge:'다국어 자막 납품',reason:'국외 수출 행사 홍보',question:'상영 규격은 무엇인가요?'};
const order={url:'https://example.org/request/1',date:day,deadline,evidence,lane:'중소기업',...proposal};
const details='광고 대행사입니다. 원본 제공, 원격 편집, 제작비 30만원, 신청 방법은 양식 제출. 모집 마감 '+deadline;
const doc=(url,글)=>({됨:true,형식:'text/html',끝주소:url,글});
const read=async u=>doc(u,evidence+' '+details);
const save=(f,s)=>fs.writeFileSync(f,s,{flag:'wx'});
function args(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'video-leads-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return {day,dir,index,save,read,seen:new Set(),links:async()=>[],find:async()=>[]};
}
test('서로 다른 세 검색과 30건 상한, 원문 10곳, 관찰은 유료 의뢰로 올리지 않는다',async t=>{
  const seen=[];
  const opts=args(t);
  const signal='신제품 출시를 앞두고 첫 광고를 준비합니다';
  const result=await scout({...opts,find:async(d,f,l)=>{
    seen.push(l.limit);
    assert.ok(prompt(d,f,l).includes(l.goal));
    return Array.from({length:20},(_,i)=>({...order,url:order.url+'/'+lanes.indexOf(l)+'/'+i,
      evidence:l.name==='관찰'?signal:evidence}));
  },read:async u=>doc(u,evidence+' '+details+' '+signal)});
  assert.deepEqual(seen,[15,9,6]);
  assert.equal(result.received,30);assert.equal(result.checked,10);
  assert.deepEqual(Object.values(result.stats).map(s=>s.checked),[5,3,2]);
  assert.equal(result.rows.filter(c=>c.deadline).length,8);
  assert.equal(result.excluded['원문 대조 한도'],20);
  assert.deepEqual(await scout({...opts,find:()=>assert.fail()}),result);
});
test('납품일, 판매자, 채용, AI 금지, 현물, 현장 필수와 일치하지 않는 대행사 근거를 거른다',async()=>{
  for(const [s,why] of [
    [details.replace('모집 마감','희망 납품일'),'신청 마감 근거 불일치'],
    [details.replace('30만원','현물만'),'접수 제한과 채용'],
    [details.replace('광고 대행사입니다.',''),'대행사 발주 근거 미확인'],
    [details+' 현장 촬영 필수','현장 인력 필수'],
    ...['견적 안내','정규직','AI 및 외주불가','[마감]'].map(t=>[details+' '+t,'접수 제한과 채용'])
  ]){
    let reason;
    const r=await validateLead({...order,lane:'대행사'},day,index,async u=>doc(u,evidence+' '+s),v=>{reason=v;return null;});
    assert.equal(r,null,s);assert.equal(reason,why,s);
  }
  const x=await validateLead(order,day,index,read);
  assert.ok(x.flags.includes('AI 허용 미확인'));
  assert.ok(x.tags.includes('원격 단서'));
});
test('공개 목록에서 열려 있는 원문만 선택하고 비식별 작업 종류만 그록이 받는다',async t=>{
  const [film,box]=boards,u=film+'/123',v=box+'/45';
  const title='브랜드 필름 후반작업 외주 영상 제작 의뢰';
  const page=app=>'<main><header>모집 중<h1>'+title+'</h1>작성자표시<time datetime="'+day+'T10:00:00+09:00">오늘</time></header>'+
    '예산 200만원, 2026. 12. 27 모집 마감 원본 제공, 지원하기 '+app+'</main>';
  const html='<ul class="rc_wrap1_ul2">브랜드 숏폼 광고 영상 제작자 모집 공고</ul><meta property="article:published_time" content="'+day+'T09:00:00">모집/근무조건 급여 건별, 모집기간 상시모집. 지원방법 포트폴리오 제출. 5편 유상, 대면 미팅 필수. 본 정보는 등록자가 게시한 채용 <div id="bo_v_share">';
  const pages={[film]:'<a href="/productionrequest/123?list_context=x">모집 중 '+title+'</a><a href="/productionrequest/124">종료 '+title+'</a>',
    [box]:'<a href="'+v+'">브랜드 숏폼 광고 영상 제작자 모집</a>',[u]:page('담당자 가명씨 메신저 exampleHandle. 부스에서 소리 없이 봐도 이해되도록 편집. 사운드 작업 필요.'),[v]:html};
  const read=async url=>doc(url,pages[url]);
  assert.ok(!article(pages[u],u).includes('작성자표시'));
  assert.equal(boardItem(u,doc(u,page('').replace('모집 중','종료'))),null);
  const opts=args(t);
  let attempts=0;
  const batch=await scout({...opts,read,links:boardLinks,choose:async data=>{
    if(++attempts===1)throw Error('일시 중단');
    assert.doesNotMatch(JSON.stringify(data),/작성자|200만|https|123|가명씨|exampleHandle/);
    return data.map(({n})=>({n,...proposal}));
  }});
  assert.equal(attempts,2);
  assert.equal(batch.rows.length,2);
  assert.doesNotMatch(JSON.stringify(batch),/작성자|가명씨|exampleHandle/);
  let calls=0;
  const {desk,joint}=await salesDesk({...opts,read,repo:opts.dir,root:opts.dir,ranked:[],trials:{events:[]},
    check:()=>{calls++;throw Error('외부 호출');}});
  assert.equal(calls,0);assert.equal(desk.pick.url,u);
  assert.equal(joint.form[desk.pick.id].permission,null);
  assert.equal(joint.order.shortlist.length,0);
  // 게시판이 첫순위여도 뒤에 있는 기업 공고 한 건은 GPT가 대조한다.
  const other=args(t),url=order.url;
  const mixedRead=u=>u===url?doc(url,evidence+' '+details.replace('원본 제공, 원격 편집,','')):read(u);
  const both=await salesDesk({...other,repo:other.dir,root:other.dir,ranked:[],trials:{events:[]},
    read:u=>u===url?mixedRead(u):doc(u,''),find:async(d,f,l)=>l.name==='대행사'?[order]:[],check:()=>({})});
  assert.equal(both.joint.order.need.length,1);
  const data={...batch,rows:[...batch.rows,...readBatch(other.dir,day).rows]};
  const mixed=args(t);
  save(path.join(mixed.dir,day+'.영상의뢰.json'),JSON.stringify(data));
  const hosts=[];
  const out=await salesDesk({...mixed,repo:mixed.dir,root:mixed.dir,ranked:[],trials:{events:[]},
    read:mixedRead,check:({host})=>{hosts.push(host);return {};}});
  assert.equal(out.desk.pick.url,u);
  assert.deepEqual(hosts,['example.org']);
  assert.equal(batch.rows[0].deadline,deadline);
  assert.ok(batch.rows[0].tags.includes('음소거 상영 시 이해도 확인'));
  assert.ok(batch.rows[0].tags.includes('사운드'));
  assert.ok(!batch.rows[0].tags.includes('무음'));
  assert.equal(batch.rows[1].deadline,'');
  assert.ok(batch.rows[1].flags.includes('대면 미팅 필수'));
});
test('구판을 보존하고 부분 실패 때 다른 검색은 그대로 남긴다',async t=>{
  const o=args(t);
  const f=path.join(o.dir,day+'.발주탐색.json');
  const legacy=JSON.stringify({day,received:3,rows:[]});
  save(f,legacy);
  assert.equal(readBatch(o.dir,day).received,3);
  const calls={};
  const result=await scout({...o,find:async(d,f,l)=>{
    calls[l.name]=(calls[l.name]||0)+1;
    if(l.name==='중소기업')throw Error();
    return l.name==='대행사'?[order]:[];
  }});
  assert.deepEqual(calls,{중소기업:2,대행사:1,관찰:1});
  assert.equal(result.errors.length,1);
  assert.equal(readBatch(o.dir,day).received,1);
  assert.equal(fs.readFileSync(f,'utf8'),legacy);
});
