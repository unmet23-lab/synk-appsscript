'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {aggregate,proof,day}=require('../tools/SNS전환/성과.cjs');
const {decide,examples}=require('../tools/SNS전환/편성.cjs');
const {방문줄}=require('../tools/사이트방문/방문셈.js');
const start=Date.parse('2026-12-20T00:00:00+09:00'),t=start+10000,at=new Date(t).toISOString(),end=start+8*day;
const key='lab-youtube',second='pulse-youtube',tags=new Map([[key,[key,'video']],['p-'+key,[key,'profile']]]);
const groups={[key]:'주력',[second]:'주력'};
const placements=[{key,profileStart:start,videoStart:start,video:25,profile:25},{key:second,profileStart:null,videoStart:null,video:null,profile:null}];
const pair=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
test('통계 끄기와 점검 탭에서는 저장한 경로도 재사용하지 않는다',()=>{
 const {source}=require('../tools/SNS전환/관측.cjs');
 for(const flag of ['synk.count.off','synk.visit.skip','nocount']){
  const m=new Map(),storage={setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k),removeItem:k=>m.delete(k)};
  const w={sessionStorage:storage,localStorage:storage,location:{href:'https://synk.im/?from='+key}};
  assert.equal(source(w,[key],'land'),key);
  if(flag==='nocount')w.location.href+='&nocount=1';else m.set(flag,'1');
  assert.equal(source(w,[key],'read'),'');assert(!m.has('synk.sns.source.1'));
 }
});
const stats=(raw=[],items=[],orders=[])=>aggregate({raw,items,orders,groups,placements,start,end,tags,privateKey:pair.privateKey});
const event=(tag=key,kind='signup',token='f'.repeat(64))=>({타임스탬프:at,기록:JSON.stringify({판:'sns-v1',경로:tag,종류:kind,증거:token})});
test('새 가입은 방문과 분리하고 충돌, 미확인 경로, 중복과 제외행을 구분',()=>{
 assert.equal(방문줄(event()),null);
 const a=stats([event(),event(),{...event(),빼기:'yes'}]);
 assert.equal(a.total.signup,1);assert.equal(a.total.visits,50);assert.equal(a.rows[1].total,null);
 const b=stats([event(),event('p-'+key)]);
 assert.equal(b.excluded.conflicts,1);assert.equal(b.total.signup,0);
});
test('단순 신청과 접수, 실제 상담, 미확인과 계약을 구분한다',()=>{
 const r={id:'one',message:'질문 [SYNK SNS lab-youtube]',createdAt:at,salesOutcome:{consultation:'2026-12-20',contract:'2026-12-21'}};
 const a=stats([], [r,r,{...r,id:'test',classification:{isTest:true}},{...r,id:'2',message:'[SYNK SNS lab-youtube]'},
  {...r,id:'3',message:'신청',registration:{source:'p-'+key,hasNote:false}},
  {...r,id:'4',salesOutcome:{consultation:null}},{...r,id:'5',salesOutcome:null}]);
 assert.equal(a.total.received,3);assert.equal(a.total.inquiries,2);assert.equal(a.total.consultations,1);
 assert.equal(a.total.pendingConsult,1);assert.equal(a.total.payments,0);assert.equal(a.rows[0].profile.prereg,1);
 assert(!JSON.stringify(a).includes('질문'));
});
test('주문만으로 돈을 세지 않는다. 결제 대조와 취소, 보류, 통화, 재시도',()=>{
 const o={orderId:'SYNK-261220-ZZZZZZ',status:'PAID',createdAt:at,paidAt:at,pgProvider:'manual',amount:900,currency:'KRW',settledCurrency:'KRW',settledAmount:900};
 const token=crypto.publicEncrypt({key:pair.publicKey,oaepHash:'sha256'},Buffer.from(proof(o)+'|'+key)).toString('base64');
 const raw=[event(key,'order',token),event(key,'order',token)];
 const check=x=>stats(raw,[],[{...o,...x}]).total;
 assert.deepEqual(check({}).revenue,{KRW:900});assert.equal(check({status:'RESERVED'}).reserved,1);
 for(const x of [{refundingAt:at},{status:'REFUNDED'},{status:'RESERVED'},{settledAmount:0},{settledCurrency:'USD'},{source:'test'},{orderId:'other'}])assert.equal(check(x).payments,0);
 const pg={mode:'pg_live',pgProvider:'toss',pgPaymentId:'abc'};
 assert.equal(check(pg).ledgerPaid,1);assert.equal(check(pg).payments,0);assert.equal(check({...pg,liveProof:true}).payments,1);
 assert.equal(stats([event('p-'+key,'order',token)],[],[o]).total.payments,0);
 assert(!JSON.stringify(check({})).includes(o.orderId));
});
test('광고로 들어온 가입, 문의, 주문은 계정 실적에 섞지 않고 문의만 광고 이름별로 센다',()=>{
 const ad='ig-ad-pulse-reels',r={id:'one',message:'질문 [SYNK SNS lab-youtube]',createdAt:at,salesOutcome:{consultation:'2026-12-20'}};
 const o={orderId:'SYNK-261220-YYYYYY',status:'RESERVED',createdAt:at};
 const token=crypto.publicEncrypt({key:pair.publicKey,oaepHash:'sha256'},Buffer.from(proof(o)+'|'+ad)).toString('base64');
 const only=stats([event()],[r]),mixed=stats([event(),event(ad,'signup','a'.repeat(64)),event(ad,'order',token)],[r,
  {...r,id:'2',message:'광고를 보고 문의합니다\n[SYNK SNS '+ad+']'},
  {...r,id:'3',message:'신청합니다\n[SYNK SNS '+ad+']',registration:{source:key,hasNote:true}},
  {...r,id:'4',message:'신청합니다',registration:{source:ad,hasNote:false}},
  {...r,id:'5',message:'[SYNK SNS '+ad+']'}],[o]);
 assert.deepEqual(mixed.rows,only.rows);assert.deepEqual(mixed.total,only.total);
 assert.deepEqual(mixed.excluded,{...only.excluded,ads:{[ad]:3}});
});
test('같은 형식의 제시간 첫날 표본만 쓴다',()=>{
 const cp={hours:24,timing:'on-time',metrics:{views:37},status:'recorded'};
 const e={channelId:'c',postIdentity:'youtube:123',title:'연습',publishedAt:at,checkpoints:[cp]};
 const s=examples({posts:[],entries:[e,e,{...e,postIdentity:'youtube:234',checkpoints:[{...cp,timing:'late'}]}]},new Map([['c',key]]),end);
 assert.equal(s[key].length,1);assert.equal(s[key][0].views,37);
});
test('주력만 이틀 연속 충분한 근거가 있어야 주 1편을 옮긴다. 합계와 시험 유지',()=>{
 const x=stats(),r=x.rows[0];r.total.consultations=2;r.video.consultations=2;
 const trial='lab-us-youtube';
 x.rows=[r,{...r,key:second,total:{...r.total,consultations:0}},{...r,key:trial,group:'시험'}];
 const posts=Array.from({length:5},(_,i)=>({t:t+i*day,format:'shorts',title:'예시',views:i}));
 const s={[key]:posts,[second]:posts,[trial]:posts};
 const a=decide(x,s,null);assert.equal(a.transfers.length,0);
 x.end+=day;
 assert.equal(decide(x,s,a,false).transfers.length,0);
 const b=decide(x,s,a);
 assert.deepEqual(b.accounts.map(v=>v.delta),[1,-1,0]);
 assert.equal(b.accounts[0].reference.views24,4);
 x.end+=day;assert.equal(decide(x,s,b).transfers[0].at,b.at);
 r.total.visits=5;assert.equal(decide(x,s,null).accounts[0].eligible,false);
});
