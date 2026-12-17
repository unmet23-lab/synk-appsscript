'use strict';
const {fs}=require('./write-guard.cjs');
const ui=require('./solio-customer-copy.json');
const trade=require('./solio-trade-order.cjs');
const cake=require('./solio-cake-inquiry.cjs');
const kinds=['cake','flower','studio','custom'];
const format=(k,args)=>ui[k].replace(/\{(\w+)\}/g,(_,key)=>String(args[key]));
const work=(id,title,detail,choices=[])=>({id,kind:'work',title,detail,choices});
const button=(id,props={})=>({id,label:ui[id],...props});
const known=v=>typeof v==='string'&&/^[01]{2}$/.test(v);
const ends=s=>[s[0]==='1'?ui.warm:ui.hello,s[1]==='1'?ui.kind:ui.thanks];
function classify(text){
  if(typeof text!=='string'||text.length>8192||text.includes('\0'))return '';
  const value=text.trim().normalize('NFC');
  const begin=/^(안녕하세요|반갑습니다)(?=[\s.,!~])/.exec(value);
  const end=/(?:\s|[.!?])(감사합니다|고맙습니다)[.!~]*$/.exec(value);
  return begin&&end?(begin[1]===ui.warm?'1':'0')+(end[1]===ui.kind?'1':'0'):'';
}
async function selectExample(guard,picker=()=>require('electron').dialog.showOpenDialog({
  title:ui.select,properties:['openFile'],filters:[{name:ui.style,extensions:['txt']}]
})){
  const selection=await picker();guard();
  if(selection?.canceled)return null;
  const name=selection?.filePaths?.[0];
  if(typeof name!=='string'||!(/\.txt$/i.test(name))||/^[\\/]{2}/.test(name))return '';
  let fd;
  try{
    const stat=fs.lstatSync(name);
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>8192)return '';
    fd=fs.openSync(name,'r');
    const current=fs.fstatSync(fd);
    if(!current.isFile()||current.ino!==stat.ino||current.dev!==stat.dev||current.size!==stat.size)return '';
    const data=Buffer.alloc(8193);
    const n=fs.readSync(fd,data,0,data.length,null);
    return n===stat.size?classify(new TextDecoder('utf-8',{fatal:true}).decode(data.subarray(0,n))):'';
  }catch{return '';}finally{if(fd!==undefined)fs.closeSync(fd);}
}
function styleCard(state){
  const {active,pending}=state.replyVoice||{};
  const lines=[ui.lesson],choices=[button('learn')];
  const line=v=>ends(v).join(' … ');
  if(known(active)){
    lines.push(format('styleNow',{text:line(active)}));
    choices.push(button('reset',{key:'replyVoice',value:null}));
  }
  if(known(pending)){
    lines.push(format('stylePreview',{text:line(pending)}));
    choices.push(button('apply',{key:'replyVoice',value:{active:pending}}),
      button('discard',{key:'replyVoice',value:known(active)?{active}:null}));
  }
  return work('customer-style',ui.style,lines.join('\n'),choices);
}
function phrase(draft,style){
  if(!known(style)||!draft)return draft;
  const [start,end]=ends(style);
  return start+'. '+draft.replace(/^안녕하세요[.!]?\s*(?:케이크 문의 감사합니다[.!]?\s*)?/,'').trim()+' '+end+'.';
}
function board(ctx,cards){
  const tracked=[];
  for(const {card,t,allowed,conflict,closed,paused} of ctx.liveOrders||[]){
    if(!allowed||conflict||closed||paused||card.blocked||card.urgent||card.stage||!card.draft||!cards.includes(card))continue;
    if(Number.isSafeInteger(t.tradeMissing)){
      card.needsDetails=t.tradeMissing>0;
      card.label=ui.store;
      card.outputs=[{name:'주문 정리.txt',bytes:card.detail},{name:'연락문.txt',bytes:card.draft}];
    }
    if(typeof card.needsDetails!=='boolean'||!card.outputs?.some(o=>o.name==='연락문.txt'&&o.bytes===card.draft))continue;
    const old=card.draft;
    card.draft=phrase(old,ctx.state.replyVoice?.active);
    for(const o of card.outputs)if(o.name==='연락문.txt'&&o.bytes===old)o.bytes=card.draft;
  }
  const refs=new Map((ctx.inbox||[]).map(i=>[i.cardId,i.ref]));
  for(const card of cards){
    const ref=card.ref||refs.get(card.id);
    if(!ref||!refs.has(card.id)&&!card.stage)continue;
    let next='hold';
    // progress() sets due only after the evidence, original and terms checks.
    // A reservation can already be fully paid in the ledger. Urgency also
    // means pickup today and does not by itself indicate an unsafe order.
    if(!card.blocked&&card.due&&['reserved','paid','picked'].includes(card.stage)){
      const settled=card.settlement?card.settlement.known===true&&card.settlement.diff===0:
        card.stage==='paid'&&!card.choices?.some(c=>c.id==='paid')||card.stage==='picked'&&!card.urgent;
      if(settled)next=card.stage==='picked'?'picked':'paid';
      else if(card.stage==='reserved')next='reserved';
    }else if(!card.blocked&&card.stage==='quoted'&&card.choices?.some(c=>c.id==='reserved'))next='quoted';
    else if(!card.urgent&&!card.blocked&&!card.stage){
      if(card.needsDetails&&card.draft)next='details';
      else if(card.choices?.some(c=>c.id==='quoted'))next='quote';
      else if(card.draft)next='reply';
    }
    tracked.push({ref,next});
  }
  if(!tracked.length)return;
  const priority=['hold','details','reply','quote','quoted','reserved','paid','picked'];
  tracked.sort((a,b)=>priority.indexOf(a.next)-priority.indexOf(b.next));
  const rows=tracked.slice(0,24).map(r=>r.ref+'  '+ui[r.next]);
  if(tracked.length>24)rows.push(format('more',{n:tracked.length-24}));
  const detail=[ui.board,format('count',{n:tracked.filter(r=>r.next==='details').length}),...rows].join('\n');
  cards.splice(cards[0]?.id==='order-day'?1:0,0,work('customer-board',ui.summary,detail));
}
function lesson(kind,style,filled=false){
  const request=ui[kind+'Demo'],message=request+(filled?' '+ui.example:'');
  const info=kind==='cake'?cake.describe(cake.cakeNote(message)):trade.describe(kind,trade.extract(kind,message).fields);
  return [ui.before+'  '+request,...(filled?[ui.added+'  '+ui.example]:[]),info.summary,ui.draft,phrase(info.draft,style)].join('\n');
}
const duration=v=>Number.isInteger(v)&&v>=1&&v<=900;
const week=7*86400000;
const records=(state,now)=>(Array.isArray(state.trialTimes)?state.trialTimes:[])
  .filter(r=>Number.isSafeInteger(r?.at)&&r.at<=now&&r.at>now-week&&duration(r.a)&&duration(r.b)&&kinds.includes(r.kind));
function practice(state,now){
  const list=records(state,now);
  const a=list.reduce((v,r)=>v+r.a,0),b=list.reduce((v,r)=>v+r.b,0);
  const report=list.length?format('measured',{n:list.length,a,b,s:a-b}):ui.empty;
  const current=state.practice,kind=current?.kind;
  const style=state.replyVoice?.active;
  const card=(detail,choices)=>work('customer-practice',ui.trial,detail+'\n\n'+ui.report+'\n'+report,choices);
  if(!current||!kinds.includes(kind))return card(ui.intro+'\n'+ui.practiceLimit+'\n'+ui.guide,kinds.map(k=>button(k)));
  const show=(detail,id)=>card(ui[kind]+'\n'+detail,[button(id),button('cancel')]);
  switch(current.step){
    case 'manual':return show(format('manual',{text:ui[kind+'Demo']}),'next');
    case 'ready':return show(ui.ready,'start');
    case 'review':return show(ui.check+'\n'+lesson(kind,style),'end');
    case 'confirm':return show(format('confirm',current),'save');
    case 'result':return card(lesson(kind,style,true)+'\n'+ui.finish+'\n'+ui.help,[button('done')]);
    default:return card(ui.expired,[button('cancel')]);
  }
}
function advance(state,choice,now){
  const current=state.practice;
  if(!practice(state,now).choices.some(c=>c.id===choice))return false;
  if(choice==='cancel'||choice==='done'){delete state.practice;return true;}
  if(kinds.includes(choice)){state.practice={step:'manual',kind:choice,at:now};return true;}
  const {kind,at,a,b}=current;
  const elapsed=now-at;
  if(!Number.isSafeInteger(at)||elapsed<0||elapsed>900000)return false;
  if(choice==='start'){state.practice={step:'review',kind,at:now,a};return true;}
  if(choice==='save'&&duration(a)&&duration(b)){
    state.trialTimes=[...records(state,now),{kind,at:now,a,b}].slice(-500);
    state.practice={step:'result',kind};
    return true;
  }
  if(elapsed<1000)return false;
  const seconds=Math.round(elapsed/1000);
  if(choice==='next')state.practice={step:'ready',kind,at:now,a:seconds};
  else if(choice==='end')state.practice={step:'confirm',kind,at:now,a,b:seconds};
  else return false;
  return true;
}
module.exports={ui,format,selectExample,styleCard,board,practice,advance,lesson,classify,phrase};
