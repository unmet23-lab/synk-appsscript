#!/usr/bin/env node
// 승인한 메일함 1개. PC와 같은 원문 판정기를 메모리에서만 돌린다. 저장물은 회차와 전송 상태뿐이다.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {briefPlan,buildReport} from '../desktop/src/office-mail-brief.cjs';
import {searchMailbox} from '../desktop/src/office-mail-api.cjs';
import {originals} from '../desktop/src/office-mail-original.cjs';
import {jsonRequest,bearer,addressValid} from '../desktop/src/office-mail-http.cjs';
import {trial} from '../desktop/src/solio-chief-mail.cjs';

const readonly='https://www.googleapis.com/auth/gmail.readonly';
const allowed=new Set([readonly,'openid','email','https://www.googleapis.com/auth/userinfo.email']);
const need=ok=>{if(!ok)throw Error('CHECK_FAILED');};
const digest=v=>createHash('sha256').update(v).digest('hex');
export function credentials(account,telegram,approval){
  const {email,refreshToken,clientId}=account;
  need(typeof email==='string'&&addressValid(email)&&email===email.toLowerCase()&&digest(email)===approval.mail);
  need([clientId,refreshToken].every(x=>typeof x==='string'&&x.length>0&&!/\s/.test(x)));
  const {TELEGRAM_ALLOWED_USERS:id,TELEGRAM_BOT_TOKEN:bot}=telegram;
  need(typeof id==='string'&&/^[1-9]\d{1,17}$/.test(id)&&digest(id)===approval.chat);
  need(typeof bot==='string'&&/^\d+:[A-Za-z0-9_-]+$/.test(bot)&&digest(bot.split(':')[0])===approval.bot);
  return {account,id,bot};
}
export async function report({account},at,{fetch=globalThis.fetch,signal=AbortSignal.timeout(240000)}={}){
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
  const plan=briefPlan('',at), provider='gmail', groups=[];
  for(const folder of ['inbox','sent']){
    const items=[],group={provider,folder,items};
    const query={terms:[],from:'',after:plan.after,before:'',folder,provider:'all',attachment:''};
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
  await originals({groups,provider,access,fetch,signal,check:()=>signal.throwIfAborted(),plan});
  const r=buildReport(plan,groups,at);
  need(!r.partial&&r.originals&&r.originals.read===r.originals.total&&
    !groups.some(g=>g.items.some(m=>m.missingContext)));
  const items=r.items.filter(i=>!trial(i.subject));
  const count=k=>items.filter(i=>i.status===k||i.tags?.includes(k)).length;
  return {read:r.originals.read,threads:items.length,urgent:count('긴급'),reply:count('답장 필요'),direct:count('직접 처리'),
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
  return '솔리오 메일 비서 '+key+'시 보고\n최근 7일간 원문 '+read+'건 확인\n시험 제외 대화 '+threads+'건\n긴급 '+urgent+'건\n답장 필요 '+reply+'건\n직접 처리 '+direct+'건\n선택 회신 '+choice+'건\n회신 대기 '+waiting+'건\n판단 보류 '+pending+'건';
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
  if(!check){
    if(!key)return 'EARLY';
    const prev=read();
    if(prev){
      need(/^\d{4}-\d\d-\d\d (09|17)$/.test(prev.key)&&['sending','sent','retry'].includes(prev.state));
      if(prev.key>key||prev.key===key&&prev.state!=='retry')return prev.state==='sending'?'UNKNOWN':'DONE';
    }
  }
  const totals=await collect(cfg,at,{fetch});
  if(check)return totals;
  if(off()||slot(now())!==key)return 'SKIP';
  const text=message(key,totals);
  write({key,state:'sending'});
  if(!await deliver(cfg,text,fetch)){write({key,state:'retry'});return 'RETRY';}
  write({key,state:'sent'});
  return 'SENT';
}

function main(mode){
  need(['--run','--check'].includes(mode)&&process.env.TZ==='Asia/Seoul');
  const dir=process.env.CREDENTIALS_DIRECTORY,state=process.env.STATE_DIRECTORY;
  need(path.isAbsolute(dir)&&path.isAbsolute(state));
  const load=name=>JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));
  const cfg=credentials(load('account.json'),load('telegram.json'),load('approval.json'));
  const file=path.join(state,'slot.json');
  // existsSync는 상위 경로 접근 실패마저 '없음'으로 보므로 ENOENT만 허용한다.
  function off(){
    for(const x of ['off','off.install','off.solio-mail']){
      try{fs.lstatSync('/etc/synk-auto/'+x);return true;}
      catch(e){if(e.code!=='ENOENT')throw e;}
    }
    return false;
  }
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
