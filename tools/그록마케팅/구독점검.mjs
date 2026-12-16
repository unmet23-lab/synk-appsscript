// 영수증의 서비스, 날짜, 통화, 금액은 PC에서만 집계한다. 외부 호출과 자동 결제는 없다.
import fs from 'node:fs';
import path from 'node:path';
import {seoul,DAY} from './선별.mjs';

const providers={
  'Muse':/\bmuse(?: code)?\b|뮤즈/i,'Grok':/\bgrok\b|\bx\.?ai\b|그록/i,
  'OpenAI':/openai|chatgpt|챗gpt/i,'Claude':/anthropic|claude|클로드/i,
  'Google AI':/google ai|gemini|제미나이/i,'Higgsfield':/higgsfield|힉스필드/i,
  'Hugging Face':/hugging ?face|허깅페이스/i,'Suno':/\bsuno\b|수노/i,
  'ElevenLabs':/elevenlabs|일레븐랩스/i,'Dreamina':/dreamina|드리미나/i
};
export function charges(records,day){
  const ids=new Set(),groups=new Map(),rates=new Map();
  let missing=0;
  for(const row of records){
    const x=JSON.parse(row.row);
    const name=Object.keys(providers).find(n=>providers[n].test(String(x.서비스||'')+' '+String(x.가맹점명||'')));
    if(!name)continue;
    if(!row.id||ids.has(row.id))throw Error('중복 증빙');
    ids.add(row.id);
    const t=x.거래일;
    if(!/^\d{4}-\d\d-\d\d$/.test(t)||!Number.isFinite(Date.parse(t))||new Date(t).toISOString().slice(0,10)!==t||t>day){missing++;continue;}
    if(Date.parse(day)-Date.parse(t)>=30*DAY)continue;
    const currency=x.통화,units=['KRW','JPY'].includes(currency)?0:2;
    if(!['KRW','USD','EUR','JPY'].includes(currency)||!['청구','환불'].includes(x.종류)||
      typeof x.금액!=='string'||!/^\d{1,16}(?:\.\d{1,2})?$/.test(x.금액)){missing++;continue;}
    const [a,b='']=x.금액.split('.');
    if(b.length>units){missing++;continue;}
    const amount=BigInt(a+b.padEnd(units,'0'));
    if(amount<=0n){missing++;continue;}
    const tag=name+' '+currency;
    const g=groups.get(tag)??{name,currency,units,청구:0n,환불:0n,반복:0,청구건:0};
    g[x.종류]+=amount;
    if(x.종류==='청구'){
      g.청구건++;
      const k=tag+t+'-'+amount;
      if(rates.has(k))g.반복++;
      rates.set(k,true);
    }
    groups.set(tag,g);
  }
  const fmt=(n,u)=>u===0?String(n):String(n/100n)+'.'+String(n%100n).padStart(2,'0');
  return {missing,items:[...groups.values()].map(x=>({...x,청구:fmt(x.청구,x.units),환불:fmt(x.환불,x.units)})).sort((a,b)=>a.name.localeCompare(b.name))};
}

// 월일만 있는 옛 기록에는 연도를 추정해 붙이지 않는다.
export function expirations(markdown,day){
  const items=[];
  const map=[['Muse Code','Muse'],['드리미나','Dreamina'],['힉스필드','Higgsfield'],['OpenAI API','OpenAI API'],['Claude API','Claude API'],['Suno','Suno'],['그록(','Grok']];
  for(const row of markdown.split(/\r?\n/)){
    const service=map.find(([label])=>row.startsWith('| '+label));
    if(!service)continue;
    const str=row.split('|')[2]||'';
    for(const m of str.matchAll(/\b(20\d\d-\d\d-\d\d)(?:\*{2})?\s*(만료|까지|갱신)/g)){
      const n=(Date.parse(m[1])-Date.parse(day))/DAY;
      if(!Number.isInteger(n)||n< -7||n>45||new Date(m[1]).toISOString().slice(0,10)!==m[1])continue;
      items.push({name:service[1],date:m[1],days:n,kind:m[2]==='갱신'?'갱신 예정':'만료 예정',cancelled:/자동 ?갱신 (해지|끔)/.test(str)});
    }
  }
  return items.sort((a,b)=>a.days-b.days);
}

export function subscriptionView({repo,vault,now,read,usage}){
  const day=seoul(now);
  let dates=[],bill=null;
  try{dates=expirations(fs.readFileSync(path.join(repo,'docs','AI_계정과_크레딧.md'),'utf8'),day);}catch{}
  try{bill=read(path.join(vault,'돈장부'),now);}catch{}
  const due=dates.filter(x=>x.days>=0&&x.days<=7);
  const repeated=bill?.items.reduce((n,x)=>n+x.반복,0)??null;
  const lines=['## AI 구독 점검','',
    usage?'뮤즈의 현재 사용 구간 소진율 '+usage.window+'%, 주간 소진율 '+usage.weekly+'%.':'뮤즈의 유료 사용량을 확인하지 못했습니다. PC 대체 결과를 확인하세요.',
    ...dates.map(d=>'- '+d.name+'  '+d.date+' '+(d.days<0?'경과, 현재 권한 재확인':d.kind+(d.days?' ('+d.days+'일 남음)':' (오늘)'))+(d.cancelled?', 자동 갱신 해지 기록':'')),
    ...(dates.length?[]:['연도가 적힌 가까운 만료 또는 갱신 기록을 찾지 못했습니다.']),
    '',bill?'최근 30일 발급처 영수증 기준입니다. '+(bill.current?'수집 상태를 확인했습니다.':'최신 수집을 확인하지 못해 금액은 참고용입니다.')+' 동액 반복은 같은 날 같은 서비스와 통화로 같은 금액이 추가 청구된 경우입니다. 별도 계정이나 추가 구매일 수 있습니다.':'영수증 원본을 확인하지 못했습니다. 비용과 반복 청구는 미확인입니다.',
    ...(bill?.items||[]).map(v=>'- '+v.name+'  '+v.currency+' 청구 '+v.청구+' ('+v.청구건+'건), 환불 '+v.환불+', 동액 반복 '+v.반복+'건'),
    ...(bill?.missing?['날짜 또는 금액 형식 미확인 '+bill.missing+'건은 제외했습니다.']:[]),
    '결제나 해지 작업은 하지 않습니다. 가격이 달라지거나 동액 반복이 있으면 계정별 청구 내역부터 대조하세요.',''];
  return {lines,summary:{due:due.length,repeated,current:!!bill?.current,days:dates.find(x=>x.name==='Muse')?.days??null}};
}
