'use strict';
/* 저녁달의 본체(2026-12-25). 하루 끝에 한 말을 날마다 한 덩이로 담고, 달에 대고 한 말을 이 PC 안에서 받아 적는다.
   - 하루 기록은 일정과 같은 회원 칸(SolioChief의 company)에 「moon」이라는 종류로 암호화해 둔다. 치프의 자료를 지우면 함께 지워진다.
   - 약속은 여기 두지 않는다. 화면이 일정 창구(solio-agenda.cjs)에 바로 적는다.
   - 하루는 새벽 네 시에 넘어간다. 자정을 넘겨 한 말도 그날 저녁의 것이다.
   - 소리와 받아 적은 글은 디스크에 쓰지 않고 어디로도 보내지 않는다. 마이크는 화면이 달을 건드린 직후 잠깐만 허락한다(armed) */
const {createLogin,createLine,fail}=require('./solio-member-file.cjs');
const {createAgendaStorage}=require('./solio-agenda-store.cjs');
const {dayKey}=require('./solio-agenda-clock.cjs');
const {plain}=require('./solio-agenda-model.cjs');
const guard=require('./write-guard.cjs');
const HOUR=3600000,ROLL=4*HOUR,KEEP=4000,SAY=12000,HEARD=1800,LETTERS=20,ARM_MS=15000,RATE=16000,MIN_PCM=RATE*2*.4,MAX_PCM=RATE*2*125;
const COMP='company',KIND='moon',CODES=/^(?:STORAGE|FULL|VALUE|LONG|STALE|AUTH_CHANGED|DATA_DELETING|VOICE_[A-Z]+)$/;
const need=(v,code='VALUE')=>{if(!v)throw fail(code);};
/* 받아쓰기에 넘길 머리말. 16kHz, 한 줄, 16비트 */
function wavOf(pcm){
  const b=Buffer.alloc(44);
  b.write('RIFF',0);b.writeUInt32LE(36+pcm.length,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(RATE,24);b.writeUInt32LE(RATE*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(pcm.length,40);
  return Buffer.concat([b,pcm]);
}
/* 아침에 보낼 답장. 글은 담지 않고 누구에게 어느 약속으로 보낼지만 담는다. 글은 아침에 살아 있는 약속을 보고 화면이 짓는다 */
function letters(list){
  need(Array.isArray(list)&&list.length<=LETTERS);
  return list.map(r=>{
    need(typeof r?.id==='string'&&/^[0-9a-f-]{36}$/.test(r.id)&&(r.asked==null||Number.isSafeInteger(r.asked)&&r.asked>=0&&r.asked<1440));
    return {id:r.id,who:plain(r.who??'',60,true),note:plain(r.note??'',300),asked:r.asked??null,moved:r.moved===true,guess:r.guess===true,done:r.done===true};
  });
}

function createMoon({userData,getAuthState,safeStorage,stt=null,now=Date.now,zone=Intl.DateTimeFormat().resolvedOptions().timeZone,
  store=createAgendaStorage(userData,safeStorage),ready=()=>true}){
  const {login,same}=createLogin(getAuthState),queue=createLine();
  let armed=0,ear=null,held=null;
  const today=()=>dayKey(now()-ROLL,zone);
  const gone=who=>!ready()||!same(who)||guard.deleting({member:who.id,product:'chief',compartment:COMP});
  const check=who=>need(!gone(who),'AUTH_CHANGED');
  function hush(){armed=0;if(ear){ear.on=false;ear=null;}}
  function who(){const live=login();need(live&&ready(),'AUTH_CHANGED');if(held&&!same(held))hush();held=live;return live;}
  async function load(at){
    const d=await store.read(at.id,COMP,KIND)??{v:1,days:{}};check(at);
    need(d.v===1&&d.days&&typeof d.days==='object','STORAGE');return d;
  }
  async function keep(at,d){
    for(const k of Object.keys(d.days).sort().slice(0,-KEEP))delete d.days[k];
    await store.write(at.id,COMP,d,()=>!gone(at),KIND);check(at);
  }
  const answer=d=>{
    const t=today(),keys=Object.keys(d.days).sort(),last=keys.filter(k=>k<t).at(-1);
    /* 답장은 바로 앞 저녁의 것만 아침에 내놓는다. 사흘이 지난 것은 이미 다른 길로 답했을 말이다 */
    const fresh=last&&Date.parse(t)-Date.parse(last)<=3*24*HOUR?(d.days[last].letters??[]).map((r,n)=>({...r,n})).filter(r=>!r.done):[];
    return {ok:true,today:t,zone,tonight:d.days[t]?.letters??[],days:keys.map(k=>[k,d.days[k].say]),letters:fresh.map(({done,...r})=>({day:last,...r})),mic:!!stt};
  };
  const work={
    open:async at=>answer(await load(at)),
    /* 그날의 말 전체를 바꿔 적는다. 빈 글이면 그날을 비운다 */
    async write(at,{day,say,letters:list=[]}){
      need(day===today(),'STALE');need(typeof say!=='string'||say.length<=SAY,'LONG');const text=plain(say,SAY),rows=letters(list),d=await load(at);
      if(text)d.days[day]={say:text,at:now(),...(rows.length?{letters:rows}:{})};else delete d.days[day];
      await keep(at,d);return answer(d);
    },
    async answered(at,{day,n}){
      const d=await load(at),row=typeof day==='string'&&Object.hasOwn(d.days,day)?d.days[day].letters?.[n]:null;need(row,'STALE');
      row.done=true;await keep(at,d);return answer(d);
    },
  };
  /* 달에 대고 한 말. 처음 한 번은 받아쓰기 파일을 받느라 오래 걸리므로 그동안의 일을 ear()로 알려 준다 */
  async function hear(at,{pcm}){
    need(stt,'VOICE_SETUP');need(!ear,'VOICE_BUSY');
    const raw=pcm instanceof ArrayBuffer?Buffer.from(pcm):ArrayBuffer.isView(pcm)?Buffer.from(pcm.buffer,pcm.byteOffset,pcm.byteLength):null;
    need(raw&&raw.length%2===0&&raw.length<=MAX_PCM);need(raw.length>=MIN_PCM,'VOICE_EMPTY');
    const me=ear={on:true,state:'ready',percent:0},alive=()=>me.on&&!gone(at);
    try{
      const got=await stt.ready({alive,onGet:percent=>{me.state='getting';me.percent=percent;}});
      need(alive(),'VOICE_CANCELLED');need(got===true,{offline:'VOICE_OFFLINE',space:'VOICE_SPACE',cancelled:'VOICE_CANCELLED'}[got?.why]??'VOICE_SETUP');
      me.state='writing';
      const text=(await stt.dictate(wavOf(raw),{alive})).replace(/\s+/g,' ').trim();
      need(alive(),'VOICE_CANCELLED');need(/[가-힣A-Za-z0-9]/.test(text),'VOICE_EMPTY');
      return {ok:true,text:text.slice(0,HEARD)};
    }catch(e){throw CODES.test(e?.code)?e:fail(e?.code==='STT_CANCELLED'?'VOICE_CANCELLED':'VOICE_SETUP');}
    finally{if(ear===me)ear=null;}
  }
  async function invoke(input){
    try{
      need(input&&typeof input==='object'&&typeof input.action==='string');const at=who(),{action}=input;
      if(action==='ear')return {ok:true,state:ear?.state??'idle',percent:ear?.percent??0};
      if(action==='arm'){need(stt,'VOICE_SETUP');armed=now()+ARM_MS;return {ok:true};}
      if(action==='hush'){hush();return {ok:true};}
      if(action==='hear'){armed=0;return await hear(at,input);}
      need(Object.hasOwn(work,action));return await queue(at.id,async()=>{check(at);return work[action](at,input);});
    }catch(e){return {ok:false,code:CODES.test(e?.code)?e.code:'NOT_AVAILABLE'};}
  }
  return {invoke,armed:()=>armed>now()&&!!held&&same(held)&&ready(),accountChanged(){if(held&&!same(held)){hush();held=null;}},reset(){hush();held=null;}};
}
module.exports={createMoon,wavOf};
