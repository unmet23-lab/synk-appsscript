// 두 기기의 5화 진행(여섯 단계, 두 문) × 먼저 한 기기 × 고르기(이 기기, 계정, 5화를 모르는 옛 창) × 옛 창이 계정을 덮는 일을 모두 짝지어 실제 통로로 겪고 남은 기록을 잰다.
//   node 두기기-점검.mjs <조각> <나눔>   6,048가지를 나눔으로 나눠 그 조각만 돈다(97로 나누면 한 조각 12초). 끝에 「셋째」를 붙이면 덮인 계정에서 셋째 기기가 5화를 하는 1,536가지다. 2026-12-19 모두 돌려 기록이 어긋난 것 0, 셈이 두 번 나간 것 72(두 기기가 모두 마친 채 옛 창이 첫 마침을 덮은 때).
import {진도칸읽기,불변식어김} from '../../s1/진도기록.mjs';
import {accountServer,openWindow,seed,holdReply,follow,settled} from '../../../synk-world-app/qa/season1-fixture.mjs';
const EP4_DONE={ep1DoneAt:2000,team:'noctin',addr:'선배',epOpen:{s1e02:3000,s1e03:5000,s1e04:7000},epDone:{s1e02:4000,s1e03:6000,s1e04:8000},firstAudition:{dream:'idol',at:3500},runsOver:[6900,4900,2900]};
const STEPS=['없음','합격','초대','첫대화','색','마침'],[part,of]=process.argv.slice(2,4).map(Number),third=process.argv[4]==='셋째';   // 셋째: 덮인 계정에서 셋째 기기가 5화를 하는 일까지console.warn=()=>{};
async function go(win,to){
 if(!to)return;const story=win.season.story('s1e05'),o=await story.open();for(let s=o.run.scene;s<5;s++)await story.sceneEnd({scene:s});
 const p=await story.pass();if(to<2)return;for(const s of [5,6])await story.sceneEnd({scene:s});await story.roomInvite();if(to<3)return;await story.roomDone({});if(to<4)return;
 if(p.door==='idol')await story.memberColor('lemon');if(to<5)return;await story.sceneEnd({scene:7});await story.finish();}
const read=r=>진도칸읽기({...r.arrival,...r.season1});let n=0,bad=0,at=0;const seen={};
const fail=(label,why)=>{bad++;seen[why]??=[];if(seen[why].length<4)seen[why].push(label);};
for(const dA of ['idol','actor'])for(const dB of ['idol','actor'])for(let sA=0;sA<6;sA++)for(let sB=0;sB<6;sB++)for(const late of ['A','B'])for(const pick of ['local','remote','옛창'])for(const wipe of [null,'local','remote','옛창'])for(const order of wipe?['답전','닿기전']:[null])for(const [dC,sC] of third?[['idol',2],['idol',4],['actor',2],['actor',3]]:[[null,0]]){
 if(third&&(!wipe||![3,5].includes(sA)||![3,5].includes(sB)))continue;
 if(at++%of!==part)continue;const label=[dA,STEPS[sA],dB,STEPS[sB],`늦음${late}`,pick,`덮기 ${wipe} ${order}`,...(dC?[`셋째 ${dC} ${STEPS[sC]}`]:[])].join(' ');if(process.env.ONLY&&!label.includes(process.env.ONLY))continue;n++;
 let C=null;const extra=[],server=seed(accountServer(),{},EP4_DONE),clock={now:10000},a=await openWindow({server,clock}),b=await openWindow({server,clock});
 try{
  b.link.down=true;a.progress.setArrival({dream:dA});b.progress.setArrival({dream:dB});
  const runs=[()=>go(a,sA),()=>go(b,sB)];if(late==='A')runs.reverse();await runs[0]();clock.now+=50000;await runs[1]();await a.port.flush();
  const A=read({arrival:a.progress.arrival(),season1:a.progress.season1()}),B=read({arrival:b.progress.arrival(),season1:b.progress.season1()});
  const judge=(when,last=!when)=>{
  const saved=server.record('acc-a'),s=read(saved),errs=불변식어김({...saved.arrival,...saved.season1});
  if(errs.length)fail(label,`${when}불변식 ${errs}`);
  const done=s.epDone.s1e05,times=[s.epOpen.s1e05,s.roomInvite,s.roomScenes['s1e05.room'],done].filter(x=>x!=null);
  if(times.some((x,i)=>i&&times[i-1]>x))fail(label,`${when}차례 뒤집힘`);
  if(last&&(sA===5||sB===5)&&!done)fail(label,'마침 사라짐');   // 덮인 것을 아직 모르는 창이 있으므로 사라짐은 다시 연 뒤에 잰다
  if(last&&(sA||sB)&&!s.door)fail(label,'문 사라짐');
  if(s.door&&saved.arrival.dream!==s.door)fail(label,when+'꿈과 문 다름');
  const mine=[[A,dA],[B,dB],...(C?[[C,dC]]:[])].filter(([x])=>x.door===s.door);
  if(done&&!mine.some(([x])=>x.epDone.s1e05===done))fail(label,when+'마침 때가 그 문의 것이 아님');
  if(last)for(const [k,f] of [['초대',x=>x.roomInvite],['첫대화',x=>x.roomScenes['s1e05.room']??null],['색',x=>x.memberColor]])if(s.door&&mine.some(([x])=>f(x)!=null)&&f(s)==null)fail(label,`${when}${k} 사라짐`);
  const sent=[...a.sent,...b.sent,...extra].filter(x=>x==='world_ep5_done').length;if(last&&sent>1)fail(label,`셈 ${sent}`);if(last&&done&&!sent)fail(label,'셈 없음');
  };
  const choose=async how=>{if(b.port.status().phase!=='conflict')return;if(how!=='옛창')return b.choose(how);const {epoch}=b.life;await b.life.port.resolve('remote',{combine:x=>x});b.life.remount(epoch);};
  b.link.down=false;await b.port.retry().catch(()=>{});
  if(wipe){
   const wiped=now=>({...now,season1:{...EP4_DONE}});
   const over=async()=>{server.put('acc-a',wiped);if(!dC)return;clock.now+=50000;const c=await openWindow({server,clock});c.progress.setArrival({dream:dC});await go(c,sC);await c.port.flush();C=read({arrival:c.progress.arrival(),season1:c.progress.season1()});c.close();};
   if(order==='답전'){const answer=holdReply(b),picking=follow(choose(pick));await settled();b.link.reply=null;await over();answer();await settled();await Promise.race([picking.end,settled(60)]);}
   else{let once=true;server.gate=async()=>{if(once){once=false;server.gate=null;await over();}};await choose(pick).catch(()=>{});server.gate=null;}
   await b.port.retry().catch(()=>{});for(let i=0;i<2;i++)await choose(wipe).catch(e=>{if(!['NETWORK','CHOOSE_AGAIN'].includes(e.code))fail(label,`둘째 고르기 ${e.code??e.message}`);});}
  else await choose(pick).catch(e=>fail(label,`고르기 ${e.code??e.message}`));
  for(let i=0;i<3;i++){await b.port.flush().catch(()=>{});await b.season.settle();}
  await b.port.flush().catch(()=>{});
  judge('다시 열기 앞 ');
  // 두 기기를 닫았다 다시 연다(본 사실과 든 것은 기기 칸에 남아 있다)
  a.close();b.close();for(const [was,name] of [[a,'a'],[b,'b'],[a,'a2'],[b,'b2']]){const win=await openWindow({server,clock,storage:was.storage});for(let i=0;i<2;i++){if(win.port.status().phase==='conflict')await win.choose('remote').catch(e=>fail(label,`다시 연 ${name} ${e.code??e.message}`));await win.season.settle();await win.port.flush().catch(()=>{});}extra.push(...win.sent);win.close();}
  judge('');
 }catch(e){fail(label,`던짐 ${e.code??e.message}`);}finally{a.close();b.close();}
}
console.log(JSON.stringify({n,bad,seen},null,1));
