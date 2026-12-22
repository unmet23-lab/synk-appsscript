import test from 'node:test';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {shortlistNews,confirmNews,collectDirect,directRows,readDirect,directMemo} from '../tools/그록마케팅/직접광고주.mjs';
import {board} from '../tools/그록마케팅/수주목록.mjs';
const day='2026-12-22',now=Date.parse(day+'T15:00:00+09:00'),title='가상공방, 계절 컵 신제품 출시',no='1234567';
const url='https://www.newswire.co.kr/newsRead.php?no='+no;
const html='<h5><a href="'+url+'">'+title+'</a></h5>';
const detail='<h1>'+title+'</h1><meta property="article:published_time" content="'+day+'T14:00:00+09:00"><div>뉴스 제공</div><span><a href="/">가상공방 <i></i></a></span><div class="release-time">'+day+' 14:00</div><section class="article_column">가상공방은 컵을 출시했다.<br></section>';
const page=(u,h)=>({됨:true,끝주소:u,형식:'text/html',글:h});
const data=t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pulse-direct-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return {dir,repo:dir,root:path.join(dir,'외부'),now,save:fs.writeFileSync,read:async u=>page(u,u===url?detail:html),pick:async a=>a};
};
test('과거 점검 시각으로 운영 수주 요약을 덮지 않는다. 별도 홈으로 재현',t=>{
 const {dir}=data(t);
 const file=path.join(dir,'Documents','SYNK-보관함','홍보마케팅','뮤즈');
 fs.mkdirSync(file,{recursive:true});
 const summary=path.join(file,'수주목록.md');
 fs.writeFileSync(summary,'오늘');
 const mod=new URL('../tools/그록마케팅/수주목록.mjs',import.meta.url).href;
 const code="import os from 'node:os';import assert from 'node:assert/strict';import {board} from "+JSON.stringify(mod)+";assert.equal(os.homedir(),process.env.TEST_HOME);assert.throws(()=>board({repo:process.env.TEST_HOME,dir:process.env.TEST_DIR,root:process.env.TEST_HOME},[],0),/운영 수주 목록/)";
 execFileSync(process.execPath,['--input-type=module','-e',code],{env:{...process.env,USERPROFILE:dir,HOME:dir,TEST_HOME:dir,TEST_DIR:file}});
 assert.equal(fs.readFileSync(summary,'utf8'),'오늘');
});
test('발표 기업, 날짜, 본문, 최종 URL과 후보 번호를 원문에서 함께 확인한다',()=>{
 assert.deepEqual(shortlistNews(html+html+html.replace('출시','의약품 출시')),[{no,title}]);
 const verify=(h,u=url)=>confirmNews({no,title},page(u,h),day);
 assert.equal(verify(detail).org,'가상공방');
 for(const h of [detail.replaceAll(day,'2026-12-12'),detail.replaceAll(day,'2026-12-23'),detail.replace('가상공방은','다른기업은'),detail.replace(title,'다른 글')])assert.equal(verify(h),undefined);
 assert.equal(verify(detail,url+'1'),undefined);
});
test('두 회차 중복 검색 금지, 과거 회신 기업은 새 발표를 이유로 재접촉하지 않는다',async t=>{
 const args=data(t);
 const r=await collectDirect(args);
 assert.equal(r.verified,1);
 assert.equal((await collectDirect(args)).status,'회차 마침');
 const state=readDirect(args.dir),x=state.rows[0];
 state.rows.push({...x,id:'later',date:'2026-12-23',first:'2026-12-23',checked:'2026-12-23'});
 assert.equal(directRows(state,'2026-12-23')[0].dates,2);
 assert.equal(directRows(state,'2026-12-23',[{id:x.id,stage:'거절'}])[0].id,x.id);
 assert.equal(directRows(state,'2027-01-02').length,0);
 assert.match(directMemo([x],day),/의뢰가 아니다/);
});
test('첫 목록에서 빠진 제품도 다음 날 원문을 재대조한 뒤 승인 가능하다',async t=>{
 const a=data(t);await collectDirect(a);
 const later=now+86400000;
 const today=await collectDirect({...a,now:later,read:async u=>page(u,u===url?detail:html.replace(no,'2345678')),pick:async()=>[]});
 assert.equal(today.rechecked,1);
 const row=board(a,[],later).rows[0];
 assert.equal(row.live,true);
 const receipt=path.join(a.dir,'approved.pdf');fs.writeFileSync(receipt,'%PDF-1.4 approved');
 assert.doesNotThrow(()=>board(a,['후속',row.id,'문의승인','2026-12-23T15:01:00+09:00',receipt],later+60000));
});
test('응답 오류를 완료로 세지 않고 재시도하며 외부 번호는 무시한다',async t=>{
 const a=data(t);
 await assert.rejects(collectDirect({...a,pick:async()=>{throw Error('실패');}}));
 assert.equal((await collectDirect({...a,pick:async()=>[{no:'1234599',title}]})).verified,0);
 assert.equal(readDirect(a.dir).rows.length,0);
});
test('그록 재시도도 시간 초과면 PC가 같은 원문을 대조하고 출처를 나눈다',async t=>{
 const a=data(t),timeout=async()=>{throw Object.assign(Error('timeout'),{code:'TIMEOUT'});};
 const p={...a,pick:timeout};
 await assert.rejects(collectDirect(p),{code:'TIMEOUT'});
 const rec=await collectDirect(p);
 assert.equal(rec.source,'PC');
 assert.equal(rec.verified,1);
 assert.equal(rec.done,true);
 assert.match(directMemo(readDirect(a.dir).rows,day),/PC 선별/);
 assert.equal((await collectDirect(p)).status,'회차 마침');
});
test('두 차례 시간 초과가 기록된 기존 회차는 한 번만 복구하고 유효하지 않은 본문은 제외한다',async t=>{
 const a=data(t);
 fs.writeFileSync(path.join(a.dir,'직접광고주.json'),JSON.stringify({rows:[],slots:{[day+'PM']:{tries:2,at:now,timeout:true,done:false}}}));
 const p={...a,pick:async()=>assert.fail(),read:async u=>page(u,u===url?'오류':html)};
 assert.equal((await collectDirect(p)).verified,0);
 assert.equal(readDirect(a.dir).rows.length,0);
 assert.equal((await collectDirect(p)).status,'회차 마침');
});
test('첫 시간 초과 뒤 목록 429는 그록 두 번째 선별 기회를 쓰지 않는다',async t=>{
 const a=data(t);
 await assert.rejects(collectDirect({...a,pick:async()=>{throw Object.assign(Error(),{code:'TIMEOUT'});}}));
 await assert.rejects(collectDirect({...a,read:async()=>({됨:false,상태:429})}));
 const r=await collectDirect(a);
 assert.deepEqual([r.tries,r.runs,r.verified,r.source],[2,3,1,'그록']);
});
test('기존 회차의 목록 장애는 PC 선별 전에 멈춘다. 원문 503은 한 번만 더 시도한다',async t=>{
 for(const fail of ['목록','원문']){
  const a=data(t);
  fs.writeFileSync(path.join(a.dir,'직접광고주.json'),JSON.stringify({rows:[],slots:{[day+'PM']:{tries:2,at:now,timeout:true,done:false}}}));
  const p={...a,pick:async()=>assert.fail(),read:async u=>(fail==='원문')===(u===url)?{됨:false,상태:503}:a.read(u)};
  if(fail==='목록')await assert.rejects(collectDirect(p));
  else assert.equal((await collectDirect(p)).done,false);
  const r=await collectDirect(a);
  assert.deepEqual([r.source,r.verified,r.pcTries],['PC',1,fail==='목록'?1:2]);
  assert.equal((await collectDirect(p)).status,'회차 마침');
 }
});
test('실제 수주 장부 격리 시험. 승인과 발송은 별도이며 증빙이 사라진 결제는 빼고 재확인',async t=>{
 const a=data(t);await collectDirect(a);
 const first=board(a,[],now);
 assert.equal(first.summary.open,0);
 assert.equal(first.rows[0].step,'제품 발표');
 let n=0;
 const id=first.rows[0].id;
 const next=(stage,withProof=true)=>{
  const proof=path.join(a.dir,'test'+(++n)+'.pdf');
  fs.writeFileSync(proof,'%PDF-1.4 mock '+n);
  return board(a,['후속',id,stage,day+'T15:00:'+String(n).padStart(2,'0')+'+09:00',...withProof?[proof]:[]],now+60000);
 };
 assert.throws(()=>next('문의발송'));
 assert.throws(()=>next('계약',false));
 assert.equal(next('문의승인').summary.funnel.문의발송,0);
 assert.equal(next('문의발송').summary.funnel.문의발송,1);
 assert.throws(()=>next('입금'));
 assert.throws(()=>next('문의발송'));
 for(const stage of ['회신','견적요청','견적','회신','견적','유료테스트','계약','입금','추가발주'])assert.equal(next(stage).summary.funnel[stage],1);
 const e=fs.readFileSync(path.join(a.dir,'확인기록.jsonl'),'utf8').trim().split('\n').map(JSON.parse).find(x=>x.stage==='입금');
 fs.unlinkSync(path.join(a.dir,'수주자료',id,e.receipt+'.pdf'));
 const last=board(a,[],now+60000);
 assert.equal(last.summary.funnel.입금,0);
 assert.equal(last.rows[0].step,'후속 증빙 확인');
});
