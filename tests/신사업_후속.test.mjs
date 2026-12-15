import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {follow,monitor,analyze} from '../tools/신사업/후속.mjs';
import {classify,replies} from '../tools/신사업/견적회신.mjs';
import {illustration,proposals} from '../tools/신사업/재주문.mjs';
import {performanceReport,sourceFor,diagnose} from '../tools/신사업/성과.mjs';
import {카드지문,행글지문,묶음열쇠} from '../tools/문의답장/핵심.mjs';
import {quoteFingerprint} from '../docs/마케팅/온라인마케팅지도/engagement/company/inquiry-quote.mjs';
const number='SQ-0123456789AB',email='pilot@buyer.local',time='2026-12-16T12:00:00Z';
const since=Date.parse(time),hour=3600000,now=since+168*hour,iso=t=>new Date(t).toISOString();
const subject='SYNK proposal';
const metric={id:'lab15',at:'2026-12-15T13:10:00+09:00',url:'https://www.facebook.com/lab/posts/abc',
  snapshots:[{at:iso(since+24*hour),views:10,clicks:1},{at:iso(since+72*hour),views:25,clicks:3}]};
function sample({accepted=true,two=false}={}){
 const rows=[{id:'a',email,type:'문의',status:'replied',consent:true,submittedAt:iso(since-20000),
   message:'[한글 이름 선물 견적]\n유입 게시물: lab15\n희망 구매 시기: 이번 주\n예산(통화 포함): 1만 원'}];
 if(two)rows.push({...rows[0],id:'b',message:'[호텔 프런트 교육 견적]'});
 const quote={v:1,number,binding:'a'.repeat(64),lang:'ko',date:'2026-12-16',lines:rows.map((r,i)=>({kind:i?'hotel':'name',qty:i?0:1,minutes:i?60:0,people:i?5:0,amount:10000}))};
 const card={refId:묶음열쇠(email),n:1,state:'sent',sentRecordAt:time,sendRowId:'a',draft:{subject,body:'private'},
   rowIds:rows.map(x=>x.id),rowTexts:Object.fromEntries(rows.map(r=>[r.id,행글지문(r)])),quote};
 const fp=quoteFingerprint(카드지문({...card,...card.draft}),quote);
 return {rows,cards:{[fp]:card},accepted:{total:+accepted,error:false,items:accepted?[{number,acceptedAt:iso(since+hour)}]:[]},
   meta:Object.fromEntries(rows.map(r=>[r.id,{replyDelivery:'relay',replySentAt:time,replySubject:subject}])),metrics:[metric]};
}
const empty=async()=>'none';
test('한 통에 두 요청, 실제 발송 두 항목, 수락 한 통. 제작과 입금 및 재주문 미확정',async()=>{
 const s=sample({two:true}), {report:r}=await follow(s,empty,now);
 assert.deepEqual([r.accepted,r.stats.name.requests,r.stats.name.sent,r.stats.hotel.accepted,r.stats.hotel.unattributed,r.posts[0].accepted],[1,1,1,1,1,1]);
 assert.equal(r.repeatDrafts,0);assert.equal(r.automatedPayments,false);assert.equal(r.delivered,null);assert.equal(r.week,0);
 assert.doesNotMatch(JSON.stringify(r),/pilot|@|SQ-|private|1만|희망|제목/);
});
test('금액, 본문, 주소, 철회와 별건 권리 요청, 종결, 전송 불명, 발송 증거 변경은 메일 조회 안 함',async()=>{
 for(const change of [s=>s.rows[0].email='alt@customer.invalid',s=>s.rows[0].status='closed',
    s=>s.rows[0].consent=false,s=>s.rows.push({...s.rows[0],id:'z',classification:{category:'privacy'}}),
    s=>s.meta.a.replyDelivery='other',s=>s.rows[0].message+='!',s=>Object.values(s.cards)[0].quote.lines[0].amount++,
    s=>Object.values(s.cards)[0].state='uncertain',s=>s.meta.a.replySentAt=iso(since+1000)]){
    const s=sample({accepted:false});change(s);
    let calls=0;const {report:r}=await follow(s,async()=>{calls++;return 'none'},now);
    assert.equal(calls,0);assert.equal(r.week,0);assert.equal(r.stats.name.sent,0);
 }
});
test('168시간 기준과 만료. 조회 오류와 회신, 수락하고 수정 요청한 경우',async()=>{
 const s=sample({accepted:false});
 for(const [t,signal,key] of [[now-1,'none','waiting'],[now,'none','week'],[since+720*hour,'none','expired'],
   [now,'change','change'],[now,'reply','reply'],[now,'stop','stop'],[now,undefined,'hold']]){
    const r=await follow(s,async()=>signal,t);assert.equal(r.report[key],1);
 }
 const r=await follow(sample(),async()=>'change',now);
 assert.equal(r.report.change,1);assert.equal(r.report.accepted,1);assert.equal(r.report.week,0);
});
test('장부 중복, 수락 조회 오류와 50건 잘림을 무응답으로 읽지 않음',async()=>{
 const s=sample({accepted:false});s.cards.other=Object.values(s.cards)[0];
 assert.equal((await follow(s,empty,now)).report.week,0);
 const a=sample();a.accepted.error=true;assert.throws(()=>analyze(a,now));
 a.accepted={total:51,error:false,items:Array.from({length:50},(_,i)=>({number:'SQ-'+String(i).padStart(12,'0'),acceptedAt:time}))};
 const {report}=await follow(a,empty,now);assert.equal(report.accepted,51);assert.equal(report.week,0);
 assert.equal((await follow(a,async()=>'change',now)).report.change,1);
 a.accepted.items[0].number=number;
 assert.equal((await follow(a,empty,now)).report.hold,0);
});
test('같은 관측 재실행과 확인 도중 철회. 비공개 집계에 원문 없음',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'synk-proof-'));
 const opts={get:async()=>sample(),readMail:empty,dir,record:true,now};
 assert.equal((await monitor(opts)).changed,true);assert.equal((await monitor(opts)).changed,false);
 let n=0;await assert.rejects(monitor({...opts,get:async()=>{const s=sample();if(n++)s.rows[0].consent=false;return s}}));
 assert.doesNotMatch(readFileSync(join(dir,'최근.json'),'utf8'),/buyer.local|SQ-|private|희망/);
});
test('정확한 표식과 시간, 게시 증거. 실제 링크 없는 관측은 합계에 넣지 않음',()=>{
 const r=sample().rows[0],p=performanceReport([metric],now);
 assert.equal(sourceFor(r,'hotel',p),null);assert.equal(sourceFor(r,'name',p).id,'lab15');
 assert.equal(sourceFor({...r,message:r.message+'\nSource post: lab22'},'name',p),null);
 assert.equal(sourceFor({...r,message:'Source post: '+metric.url},'name',p).id,'lab15');
 assert.equal(sourceFor({...r,submittedAt:'2025-12-14'},'name',p),null);
 const late=performanceReport([{...metric,snapshots:metric.snapshots.slice(1)}],now);
 assert.equal(late[0].day1.state,'missing');assert.equal(late[0].day3.views,25);
 assert.equal(p[0].day1.views,10);assert.equal(p[0].day3.views,25);assert.equal(p[2].accepted,null);
 assert.equal(diagnose(p[0]),'checkFormAndAttribution');
 assert.throws(()=>performanceReport([metric,metric],now));
 assert.throws(()=>performanceReport([{...metric,url:'https://facebook.com.evil.invalid/p/posts/1'}],now));
 assert.throws(()=>performanceReport([{...metric,snapshots:[{at:iso(now+hour),views:0,clicks:0}]}],now));
});
const order={number,email,subject,since};
const mail=(body,from=email)=>({snippet:'항상 이 짧은 문구만 보인다',internalDate:String(since+1000),payload:{mimeType:'text/plain',
 body:{size:Buffer.byteLength(body),data:Buffer.from(body).toString('base64url')},
 headers:[{name:'From',value:from},{name:'Subject',value:'Re: '+subject}]}});
const msg=mail('견적을 수정해 주세요');
test('회신은 검토 신호다. 동명이인과 자동 회신, 철회 분리',()=>{
 assert.equal(classify(msg,order),'change');
 assert.equal(classify(mail('도움 감사합니다. '.repeat(35)+'수신 거부','"Kim, Minjun" <'+email+'>'),{...order,email:email.toUpperCase()}),'stop');
 assert.equal(classify(mail('Thanks\nOn Tue, Owner wrote:\n> 연락 거절, 취소, 수정'),order),'reply');
 assert.equal(classify(mail('감사합니다\n> 삭제 및 수정 안내'),order),'reply');
 assert.equal(classify(mail('최종 수정 요청','x@buyer.local, '+email),order),'hold');
 assert.equal(classify({...msg,payload:{...msg.payload,mimeType:'text/html'}},order),'hold');
 assert.equal(classify(mail('Thanks'),order),'reply');
 assert.equal(classify(mail('unsubscribe'),order),'stop');
 assert.equal(classify(mail('SQ-ABCDABCDABCD'),order),'hold');
 assert.equal(classify({...msg,internalDate:String(since)},order),'prior');
 assert.equal(classify(msg,{...order,email:'else@customer.invalid'}),'hold');
 assert.equal(classify({...msg,payload:{headers:[...msg.payload.headers,{name:'Auto-Submitted',value:'auto-replied'}]}},order),'hold');
});
test('두 전달 경로, 조회 실패, 누락된 페이지와 반송, 검색식 주입을 확인한다',async()=>{
 const accounts=[{email:'one@x.invalid'},{email:'two@x.invalid'}];
 const scan=(opt={},n=2,bounce=false)=>replies(order,{accounts:accounts.slice(0,n),fetcher:async(u,req)=>{
   if(req.method==='POST')return {ok:true,json:()=>({access_token:'fake'})};
   if(req.method!=='GET')throw Error('write');
   const q=new URL(u).searchParams.get('q');
   if(q&&new URL(u).searchParams.get('includeSpamTrash')!=='true')throw Error('missing messages');
   const x=!q?msg:q.includes('newer_than')?{messages:[{id:'a'}]}:q.includes('mailer-daemon')?(bounce?{messages:[{id:'bounce'}]}:{resultSizeEstimate:0}):opt;
   return {ok:true,json:()=>x};
 }});
 assert.equal(await scan({resultSizeEstimate:0}),'none');assert.equal(await scan({messages:[{id:'b'}]}),'change');
 assert.equal(await scan({messages:[],nextPageToken:'n'}),'hold');assert.equal(await scan(),'hold');
 assert.equal(await scan({resultSizeEstimate:0},1),'hold');
 assert.equal(await scan({resultSizeEstimate:0},2,true),'hold');
 assert.equal(await scan({messages:[{id:'b'}]},2,true),'change');
 let queries=0;
 assert.equal(await replies({...order,email:'oh OR from:*'},{accounts,fetcher:async()=>{queries++;throw Error('injection')}}), 'hold');
 assert.equal(queries,0);
});
test('재주문은 납품 및 연락 허용을 다시 확인한 내부 예시만 생성',async()=>{
 const drafts=await illustration();
 assert.equal(drafts.length,4);assert.ok(drafts.every(x=>x.reviewOnly&&!x.send&&x.text.length>10));
 const c={state:'accepted',proof:'test',number,kinds:['name','hotel'],acceptedAt:since};
 assert.deepEqual(await proposals([c],now),[]);
 const receipt={kind:'name',lang:'ko',proof:'test',number,delivered:true,paymentVerified:true,repeatOptIn:true,revoked:false,refunded:false,
   unresolved:false,alreadyProposed:false,paymentAt:time,deliveredAt:time,optInAt:time};
 for(const opt of [{delivered:false},{paymentVerified:false},{repeatOptIn:false},{revoked:true},{refunded:true},{proof:'other'},{alreadyProposed:true}]){
   assert.deepEqual(await proposals([c],now,async()=>({...receipt,...opt})),[]);
 }
 let n=0;assert.deepEqual(await proposals([c],now,async()=>({...receipt,revoked:n++>0})),[]);
});
test('성과 자료 형식 오류가 수락 알림을 막지 않는다. 새 문의와 빠른 수락 오류 검토',async()=>{
 const a=sample();a.metrics=[{...metric,url:'bad'}];
 const {report:r}=await follow(a,empty,now);assert.equal(r.accepted,1);assert.equal(r.metricsError,true);assert.equal(r.posts,null);
 a.accepted.items[0].acceptedAt=iso(since-1);
 assert.equal((await follow(a,empty,now)).report.hold,1);
 const b=sample({accepted:false});b.rows.push({...b.rows[0],id:'later',status:'new',submittedAt:iso(since+hour),message:'hello'});
 assert.equal((await follow(b,empty,now)).report.reply,1);
});
test('같은 주소에 여러 견적을 보낸 경우 일반 답장을 한 건에 임의로 연결하지 않는다',async()=>{
 const a=sample({accepted:false});
 const other={...a.rows[0],id:'other'};
 const c=structuredClone(Object.values(a.cards)[0]);
 c.quote.number='SQ-000000000002';c.sendRowId='other';c.rowIds=['other'];c.rowTexts={other:행글지문(other)};
 a.rows.push(other);a.meta.other={...a.meta.a};
 a.cards[quoteFingerprint(카드지문({...c,...c.draft}),c.quote)]=c;
 const {report:r}=await follow(a,async()=>'change',now);
 assert.equal(r.hold,2);assert.equal(r.change,0);assert.equal(r.ambiguousChange,1);assert.equal(r.week,0);
});
test('비영업 행을 회신으로 세지 않고 연결이 사라진 발송을 따로 보인다',async()=>{
 for(const opt of [{source:'solio-app'},{registration:{waitlistOnly:true}},{status:'closed'},{classification:{isTest:true}}]){
   const s=sample({accepted:false});
   s.rows.push({...s.rows[0],id:'extra',message:'문의',status:'new',submittedAt:iso(now),...opt});
   assert.equal((await follow(s,empty,now)).report.week,1);
 }
 const s=sample();s.rows=[];
 assert.equal((await follow(s,empty,now)).report.excluded,1);
});
test('조회가 끝났을 때 발송된 견적을 미래로 오해하지 않는다',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'synk-fresh-'));
 const old=Date.now;
 try{
   Date.now=()=>since-100;
   const r=await monitor({get:async()=>{Date.now=()=>since+100;return sample({accepted:false})},readMail:empty,dir});
   assert.equal(r.report.waiting,1);
 }finally{Date.now=old}
});
test('확인된 일반 답장은 수락 유지. 수정, 미조회와 철회는 별도 검토',async()=>{
 for(const [signal,key] of [['reply','reply'],['none','reply'],['change','change'],['stop','stop'],['hold','hold']]){
   const {report:r}=await follow(sample(),async()=>signal,now);
   assert.equal(r.accepted,1);assert.equal(r[key],key==='reply'?0:1);
 }
 const a=sample({accepted:false});a.rows.push({...a.rows[0],status:'new',id:'y',submittedAt:iso(since+hour)});
 assert.equal((await follow(a,async()=>'hold',now)).report.hold,1);
});
test('중첩 서명과 여러 회신 접두사, 미조회와 철회가 기존 응답보다 우선',async()=>{
 const nested=text=>{
   const m=mail(text);
   m.payload.headers[1].value='Re: Re: 답장: '+subject;
   return {internalDate:m.internalDate,payload:{headers:m.payload.headers,mimeType:'multipart/related',parts:[
     {mimeType:'multipart/alternative',parts:[m.payload,{mimeType:'text/html'}]},
     {mimeType:'image/png',filename:'logo.png'},{mimeType:'text/plain',filename:'file.txt',body:msg.payload.body}]}};
 };
 assert.equal(classify(nested('철회'),order),'stop');assert.equal(classify(nested('수정'),order),'change');
 const accounts=[{email:'a@company.invalid'},{email:'b@company.invalid'}];
 async function combine(second,partial=false){
   return replies(order,{accounts,fetcher:async(url,opts)=>{
     const u=new URL(url),q=u.searchParams.get('q');
     const ok=value=>({ok:true,json:()=>value});
     if(opts.method==='POST')return ok({access_token:'fake'});
     if(q?.includes('mailer-daemon'))return ok({resultSizeEstimate:0});
     if(q)return ok({messages:[{id:'first'},{id:'next'}],nextPageToken:partial?'n':undefined});
     const fields=u.searchParams.get('fields');
     if(fields.includes('body(')&&(fields.match(/parts\(/g)||[]).length<2)throw Error('nested');
     if(url.includes('/first?'))return ok(mail('감사합니다'));
     return second?ok(second):{ok:false};
   }});
 }
 assert.equal(await combine(nested('수정')),'change');
 assert.equal(await combine(nested('수정'),true),'hold');
 assert.equal(await combine(nested('수신 거부'),true),'stop');
 assert.equal(await combine(null),'hold');
 assert.equal(await combine({...msg,payload:{...msg.payload,mimeType:'text/html'}}),'hold');
});
