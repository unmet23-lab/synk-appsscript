// 발굴과 접수 자격 판단을 분리한다. 대조한 인용은 내부 참고용으로만 쓰며 참가 자격과 승인 판단에는 합치지 않는다.
import path from 'node:path';
import fs from 'node:fs';
import page from '../lib/공개쪽읽기.js';
import {key,publicUrl} from './선별.mjs';
import {checkTerms} from './검토.mjs';

const fields=['original','eligible','application','budget','delivery','permission'];
export const fileOf=(dir,day)=>path.join(dir,day+'.발주근거.json');
const matchesDeadline=(text,deadline)=>{
  const [y,m,d]=deadline.split('-').map(Number);
  return new RegExp('(?:^|\\D)'+y+'\\s*[-./년]\\s*0?'+m+'\\s*[-./월]\\s*0?'+d+'(?!\\d)').test(text);
};
export function citations(dir,day,job){
  const file=fileOf(dir,day);
  if(!job?.stamp||!fs.existsSync(file))return {};
  const row=JSON.parse(fs.readFileSync(file,'utf8'));
  if(row.day!==day||row.id!==job.id||row.stamp!==job.stamp)return {};
  const quotes={};
  for(const k of fields)if(typeof row.quotes?.[k]==='string')quotes[k]=row.quotes[k];
  return quotes;
}

export async function verifyOne({dir,day,job,stamp,save,read=page.읽기,check=checkTerms}){
  const file=fileOf(dir,day);
  if(!job||!stamp||!publicUrl(job.url)||job.id!==key(publicUrl(job.url))||!Number.isInteger(job.days)||job.days<1)return;
  if(fs.existsSync(file))return;
  const doc=await read(job.url,{전체시한:12000,시한:9000});
  if(!doc?.됨||!doc.형식?.includes('html')||publicUrl(doc.끝주소)!==job.url)return;
  const body=doc.글.replace(/<(script|style|template|noscript|nav|header|footer)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
    .replace(/<!--[\s\S]*?-->|<[^>]*>/g,' ').replace(/\S+@\S+|https?:\/\/\S+|(?<!\d)(?:\+\d{1,3}[- .]?)?(?:\(?0?\d{2,3}\)?[- .]\d{3,4}[- .]\d{4}|\d{10,})(?!\d)/gi,'…').replace(/\s+/g,' ').trim().slice(0,12000);
  if(!body)return;
  const deadline=new Date(Date.parse(day)+job.days*86400000).toISOString().slice(0,10);
  const answer=await check({host:new URL(job.url).hostname,body});
  const quotes={};
  if(answer?.deadline===deadline&&answer.accept===true){
    for(const k of fields){
      const q=answer[k];
      if(typeof q==='string'&&q.length>=8&&q.length<=160&&body.includes(q)&&!/[<>@\r\n…]/.test(q))quotes[k]=q;
    }
    if(!/\d/.test(quotes.budget||''))delete quotes.budget;
    if(!matchesDeadline(quotes.application||'',deadline))delete quotes.application;
  }
  save(file,JSON.stringify({day,id:job.id,stamp,quotes,source:key(body)})+'\n');
}
