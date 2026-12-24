'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const routine=require('../src/solio-daily-routine.cjs');
const {shop}=require('./fixtures/solio-work-shop.cjs');
test('업종별 표와 반복 일감, 부분 완료, 중지, 지연 후 첫 회차와 중복 처리',()=>{
  const ctx={today:'2026-12-07',tables:{수업:[{일자:'2026-12-07'}]}},data={daily:{},orders:[]};
  const edit=v=>routine.modify(ctx,data,v),read=()=>routine.view(ctx,data);
  const [title,...steps]=read().templates.교육;
  edit({op:'add',industry:'교육',date:ctx.today,every:7,title,steps});
  const job=read().jobs[0],v={id:job.id,next:job.next};
  assert.match(job.signal,/1건/);
  assert.throws(()=>edit({...v,op:'complete'}));
  edit({...v,op:'pause'});assert.equal(read().alerts.length,0);
  edit({...v,op:'pause'});
  for(const index of steps.keys())edit({...v,op:'check',index,checked:true});
  ctx.today='2026-12-24';edit({...v,op:'complete'});
  assert.equal(read().jobs[0].next,'2026-12-28');
  assert.throws(()=>edit({...v,op:'complete'}));
  assert.throws(()=>edit({...v,op:'remove',approved:true}));
  edit({...v,next:'2026-12-28',op:'remove',approved:true});
  assert.equal(read().jobs.length,0);
});
test('오늘 카드의 「다 했어요」는 모든 단계를 한 번에 적고, 바로 되돌리면 눌러 둔 단계까지 그대로 돌아온다. 되돌리기는 본체가 쥔 한 번뿐이다',async t=>{
  const s=shop('routine-undo',{});t.after(()=>s.done());
  s.on('2026-12-08');await s.studio('open');
  const edit=input=>s.daily('routine',input),jobs=async()=>(await s.studio('open')).model.daily.routine.jobs,find=async title=>(await jobs()).find(j=>j.title===title),last=r=>r.model.daily.ledger.undo,undo=token=>s.daily('ledger',{op:'undo',token});
  for(const title of ['발주','청소'])await edit({op:'add',industry:'공방',date:'2026-12-08',every:7,title,steps:['세기','보내기']});
  const {id}=await find('발주'),other=await find('청소');s.on('2026-12-22');
  await edit({op:'check',id,next:'2026-12-08',index:1,checked:true});
  await assert.rejects(edit({op:'complete',id,next:'2026-12-08'}),/모든 단계/);
  let r=await edit({op:'complete',all:true,id,next:'2026-12-08'}),j=await find('발주');
  assert.deepEqual([j.next,j.last,j.checked,last(r).id,last(r).op],['2026-12-29','2026-12-22',[],id,'routine']);
  const {token}=last(r);
  // 화면이 앞 모습을 지어 보내는 길은 없다
  await assert.rejects(edit({op:'back',id,next:'2026-12-29',was:{next:'2026-12-08',last:'',checked:[1]}}));
  await assert.rejects(undo('0'.repeat(16)),/방금 적은 일만/);
  r=await undo(token);j=await find('발주');
  assert.deepEqual([j.next,j.last||'',j.checked,last(r)],['2026-12-08','',[1],null]);
  await assert.rejects(undo(token),/방금 적은 일만/,'한 번 끝낸 것은 한 번만 되돌린다');
  // 다른 일을 적으면 앞의 되돌리기는 사라진다
  const first=last(await edit({op:'complete',all:true,id,next:'2026-12-08'})).token,second=last(await edit({op:'complete',all:true,id:other.id,next:other.next})).token;
  await assert.rejects(undo(first),/방금 적은 일만/);
  await undo(second);
  await assert.rejects(undo(first),/방금 적은 일만/);
  assert.deepEqual([(await find('발주')).next,(await find('청소')).next],['2026-12-29','2026-12-08']);
  // 이튿날에는 되돌리지 않는다
  const late=last(await edit({op:'complete',all:true,id:other.id,next:other.next})).token;s.on('2026-12-23');
  assert.equal((await s.studio('open')).model.daily.ledger.undo,null);
  await assert.rejects(undo(late),/방금 적은 일만/);
});
