#!/usr/bin/env node
// 승인된 메일함만 메모리에서 대조한다. 회차와 인증된 익명 처리 상태만 사용한다.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash,createHmac} from 'node:crypto';
import {briefPlan,buildReport} from '../desktop/src/office-mail-brief.cjs';
import {searchMailbox} from '../desktop/src/office-mail-api.cjs';
import {originals} from '../desktop/src/office-mail-original.cjs';
import {jsonRequest,bearer,addressValid} from '../desktop/src/office-mail-http.cjs';
import work from '../desktop/src/solio-chief-mail.cjs';
import insights from '../desktop/src/office-mail-insights.cjs';
import {watch,off} from './solio-mail-watch.mjs';
import {profile as pairedProfile} from './solio-mail-state.mjs';
import {merge,summary} from './solio-mail-history.mjs';
import progress from '../desktop/src/office-mail-progress.cjs';
const {trial}=work;

const readonly='https://www.googleapis.com/auth/gmail.readonly';
const allowed=new Set([readonly,'openid','email','https://www.googleapis.com/auth/userinfo.email']);
const need=ok=>{if(!ok)throw Error('CHECK_FAILED');};
const digest=v=>createHash('sha256').update(v).digest('hex');
export function credentials(account,telegram,approval){
  const {email,refreshToken,clientId}=account;
  need(typeof email==='string'&&addressValid(email)&&email===email.toLowerCase()&&digest(email)===approval.mail);
  need([clientId,refreshToken].every(x=>typeof x==='string'&&x.length>0&&!/\s/.test(x)));
  return {account,...recipient(telegram,approval)};
}
export function recipient(telegram,approval){
  const {TELEGRAM_ALLOWED_USERS:id,TELEGRAM_BOT_TOKEN:bot}=telegram;
  need(typeof id==='string'&&/^[1-9]\d{1,17}$/.test(id)&&digest(id)===approval.chat);
  need(typeof bot==='string'&&/^\d+:[A-Za-z0-9_-]+$/.test(bot)&&digest(bot.split(':')[0])===approval.bot);
  return {id,bot};
}
export async function report({account,readSnapshot,files=false},at,{fetch=globalThis.fetch,signal=AbortSignal.timeout(240000),since,previous}={}){
  const {clientId,clientSecret,refreshToken,email}=account;
  const post={method:'POST',body:new URLSearchParams({client_id:clientId,refresh_token:refreshToken,
    grant_type:'refresh_token',...(clientSecret?{client_secret:clientSecret}:{})})};
  const auth=await jsonRequest(fetch,new URL('https://oauth2.googleapis.com/token'),post,signal);
  const scopes=String(auth.scope||'').trim().split(/\s+/);
  need(scopes.includes(readonly)&&scopes.every(x=>allowed.has(x)));
  const access=auth.access_token;
  const profile=await jsonRequest(fetch,new URL('https://gmail.googleapis.com/gmail/v1/users/me/profile'),
    {method:'GET',headers:bearer(access)},signal);
  need(profile.emailAddress?.toLowerCase()===email);
  const fast=Number.isSafeInteger(since);
  const plan=fast?{...briefPlan('오늘',since),asOf:new Date(at).toISOString(),since,mode:'urgent'}:briefPlan('',at);
  const provider='gmail',groups=[];
  for(const folder of ['inbox','sent']){
    const items=[],group={provider,folder,items};
    const query={terms:[],from:'',after:plan.after,before:'',folder,provider:'all',attachment:''};
    if(fast)query.since=since;
    let cursor=null;
    for(let n=0;n<6;n++){
      const page=await searchMailbox({provider,access,address:email,fetch,signal,plan:query,brief:true,
        replyTo:folder==='inbox',asOf:plan.asOf,cursor,previousItems:items});
      need(!page.code);
      for(const row of page.items)items.push({...row,provider,folder,address:email});
      if(!page.more)break;
      need(n<5&&page.cursor);
      cursor=page.cursor;
    }
    groups.push(group);
  }
  if(fast){
    const threads=new Set(groups[0].items.filter(m=>Date.parse(m.date)>=since).map(m=>m.thread));
    for(const g of groups)g.items=g.items.filter(m=>threads.has(m.thread));
  }
  await originals({groups,provider,access,fetch,signal,check:()=>signal.throwIfAborted(),plan,files});
  let snap;
  try{snap=readSnapshot?.(digest(email));}catch{snap=null;}
  const captured=new Map();
  const classify=m=>progress.choices[snap?.correction?.(progress.reference(m))||0];
  const r=buildReport(plan,groups,at,captured,classify);
  need(!r.partial&&r.originals&&r.originals.read===r.originals.total&&
    !groups.some(g=>g.items.some(m=>m.missingContext)));
  if(fast){
    // Keep deduplication independent of PC pairing, availability and resets.
    const keyFor=m=>createHmac('sha256',refreshToken).update('solio-urgent-v1:'+progress.reference(m)).digest('hex');
    const urgent=[];
    for(const requests of captured.values())for(const item of requests){
      const m=item.row,received=Date.parse(m.date);
      if(!item.urgent||item.pending||m.autoReply||trial(m.subject)||received<since||received>at)continue;
      if(snap?.completed({source:m,kind:item.kind}))continue;
      urgent.push({key:keyFor(m),at:received});
    }
    return urgent;
  }
  r.weekScope=true;
  const state={member:'private',department:'office',key:digest(email),work:[]};
  work.update(state,r,captured,true);
  if(snap)for(const t of state.work)t.done=snap.completed(t);
  const progressReport=snap?.registered&&snap.task?merge(snap,previous,state.work,captured.closed||[],at):null;
  const projection=insights.decorate(state,work.project(state,at),snap?.priority);
  const items=projection.items.filter(i=>!trial(i.subject));
  const count=k=>items.filter(i=>i.status===k||i.tags?.includes(k)).length;
  return {...(progressReport?{changes:progressReport.counts,history:progressReport.history}:{}),
    ...(snap?.registered===false?{clearHistory:true}:{}),
    ...(r.attachments?{attachments:r.attachments}:{}),week:insights.week(state,projection),synced:snap?.at||0,important:items.filter(i=>i.preference==='high').length,
    read:r.originals.read,threads:items.length,urgent:count('긴급'),reply:count('답장 필요'),direct:count('직접 처리'),
    choice:count('회신 선택'),waiting:count('회신 대기'),pending:count('판단 보류')};
}

export function slot(at){
  const time=new Date(at+9*3600000);
  const hour=time.getUTCHours();
  if(hour<9)return '';
  return time.toISOString().slice(0,10)+' '+(hour<17?'09':'17');
}
export function message(key,totals){
  need(/^\d{4}-\d\d-\d\d (09|17)$/.test(key));
  const {read,threads,urgent,reply,direct,choice,waiting,pending}=totals;
  need([read,threads,urgent,reply,direct,choice,waiting,pending].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=100000));
  let extra='';
  if(totals.synced!==undefined){
    need(Number.isSafeInteger(totals.synced)&&totals.synced>=0&&Number.isSafeInteger(totals.important)&&totals.important>=0&&totals.important<=threads);
    extra=totals.synced?'\n중요 발신자 대화 '+totals.important+'건\nPC 처리 반영 '+new Date(totals.synced+9*3600000).toISOString().slice(0,16).replace('T',' '):
      '\nPC 처리 내역 미반영';
  }
  if(totals.changes){
    extra+=summary(totals.changes);
    const c=totals.changes;
    if(key.endsWith(' 09')&&c.agenda!==undefined){
      need([c.agenda,c.agendaReply,c.agendaDirect,c.today].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=24000));
      extra+='\n오늘 할 일 '+c.agenda+'건 중 답장 '+c.agendaReply+'건, 직접 처리 '+c.agendaDirect+'건\n오늘 마감 '+c.today+'건';
    }
  }
  if(totals.alertUnknown)extra+='\n긴급 알림 접수 여부를 확인해 주세요.';
  if(totals.attachments){
    const {total,read,review}=totals.attachments;
    need([total,read,review].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=total));
    extra+='\n첨부 '+total+'건 중 '+read+'건 읽음, 확인 필요 '+review+'건';
  }
  if(totals.week&&key.endsWith(' 09')&&new Date(key.slice(0,10)).getUTCDay()===1){
    const {inquiries,replies,quotes,overdue,chase}=totals.week;
    need([inquiries,replies,quotes,overdue,chase].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=threads));
    extra+='\n\n주간 결산 (최근 7일, 대화 기준)\n받은 문의 '+inquiries+'건\n답장 필요 '+replies+'건\n진행 중인 견적 '+quotes+'건\n기한 경과 '+overdue+'건\n후속 연락 '+chase+'건';
  }
  return '솔리오 메일 비서 '+key+'시 보고\n최근 7일간 원문 '+read+'건 확인\n시험 제외 대화 '+threads+'건\n긴급 '+urgent+'건\n답장 필요 '+reply+'건\n직접 처리 '+direct+'건\n선택 회신 '+choice+'건\n회신 대기 '+waiting+'건\n판단 보류 '+pending+'건'+extra;
}
export async function deliver({id,bot},text,fetch){
  const res=await fetch('https://api.telegram.org/bot'+bot+'/sendMessage',{method:'POST',redirect:'error',
    signal:AbortSignal.timeout(20000),body:new URLSearchParams({chat_id:id,text,disable_notification:'true'})});
  const data=await res.json();
  if(!res.ok&&data.ok===false&&[400,401,403,429].includes(res.status))return false;
  need(res.ok&&data.ok===true&&data.result?.chat?.type==='private'&&String(data.result.chat.id)===id);
  return true;
}
// systemd 단일 서비스가 실행하며 flock으로 수동 중복 시작도 막는다.
// 전송 직전 회차를 선점한다. Telegram 접수 결과가 불명확하면 자동 재전송하지 않는다.
export async function run({cfg,read,write,off,now=Date.now,check=false,collect=report,fetch=globalThis.fetch}){
  const at=now(),key=slot(at);
  if(off())return 'OFF';
  let prev;
  if(!check){
    if(!key)return 'EARLY';
    prev=read();
    if(prev){
      need(/^\d{4}-\d\d-\d\d (09|17)$/.test(prev.key)&&['sending','sent','retry'].includes(prev.state));
      if(prev.key>key||prev.key===key&&prev.state!=='retry')return prev.state==='sending'?'UNKNOWN':'DONE';
    }
  }
  const cutoff=check?at:Date.parse(key.replace(' ','T')+':00:00+09:00');
  const totals=await collect(cfg,cutoff,{fetch,...(prev?.history?{previous:prev.history}:{})});
  if(check)return totals;
  if(off()||slot(now())!==key)return 'SKIP';
  if(cfg.alertUnknown?.())totals.alertUnknown=true;
  const text=message(key,totals);
  const old=prev?.history?{history:prev.history}:{};
  if(off()||slot(now())!==key)return 'SKIP';
  if(cfg.changed?.()){write({key,state:'retry',...old});return 'RETRY';}
  write({key,state:'sending',...old});
  if(!await deliver(cfg,text,fetch)){write({key,state:'retry',...old});return 'RETRY';}
  write({key,state:'sent',...(totals.clearHistory?{}:totals.history?{history:totals.history}:old)});
  return 'SENT';
}

async function main(mode){
  need(['--run','--check','--watch','--urgent'].includes(mode)&&process.env.TZ==='Asia/Seoul');
  const dir=process.env.CREDENTIALS_DIRECTORY,state=process.env.STATE_DIRECTORY;
  need(path.isAbsolute(dir)&&path.isAbsolute(state));
  const load=name=>JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));
  if(mode==='--watch'){
    const dest=recipient(load('telegram.json'),load('approval.json'));
    return watch({at:Date.now(),dir:state,off,send:text=>deliver(dest,text,globalThis.fetch)});
  }
  const cfg=credentials(load('account.json'),load('telegram.json'),load('approval.json'));
  const file=path.join(state,'slot.json');
  const {urgent,uncertain}=await import('./solio-mail-urgent.mjs');
  const account=digest(cfg.account.email);
  let current;
  cfg.readSnapshot=key=>{
    need(key===account);
    current=null;
    current=pairedProfile(state,account);
    return current;
  };
  cfg.changed=()=>{
    if(!current)return false;
    try{return pairedProfile(state,account).seq!==current.seq;}catch{return true;}
  };
  cfg.files=true;
  if(mode==='--urgent'){
    return urgent({dir:state,account,off,collect:(since,at)=>report(cfg,at,{since,signal:AbortSignal.timeout(95000)}),
      send:text=>off()||cfg.changed()?false:deliver(cfg,text,globalThis.fetch)});
  }
  cfg.alertUnknown=()=>uncertain(state,account);
  return run({cfg,check:mode==='--check',off,
    read(){try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;return null;}},
    write(value){
      fs.writeFileSync(file+'.tmp',JSON.stringify(value),{mode:0o600,flush:true});
      fs.renameSync(file+'.tmp',file);
    }});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(fs.realpathSync(process.argv[1])).href){
  try{
    const result=await main(process.argv[2]);
    console.log(typeof result==='string'?result:'CHECKED');
    if(result==='UNKNOWN'||result==='RETRY')process.exitCode=1;
  }catch{console.error('SOLIO_MAIL_INCOMPLETE');process.exitCode=1;}
}
