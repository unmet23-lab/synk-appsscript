// 기존 보고서만 읽는다. 모델에 전달할 집계와 PC에서 확인할 위치를 분리한다.
import fs from 'node:fs';
import path from 'node:path';
import {DAY,seoul,key,publicUrl} from './선별.mjs';
import {feedback,ledger,readJson} from './성과.mjs';
import posts from '../게시성과.js';
import {products} from './역할.mjs';

export const offset=(day,i)=>new Date(Date.parse(day)-i*DAY).toISOString().slice(0,10);
const platforms=['instagram','facebook','threads'];
const number=x=>Number.isSafeInteger(x)&&x>=0;
const sum=items=>items.length?items.reduce((a,b)=>a+b,0):null;
// 외부 본문은 전달하지 않고 실험 종류만 고른다. 같은 제품의 다른 경로를 구별할 수 있다.
function category(idea){
  for(const [re,name] of [[/튜토리얼|사용법/,'사용법 공개'],[/템플릿|양식/,'양식 배포'],[/체험|실습/,'직접 체험'],
    [/교육|강사/,'교육 협력'],[/시연|데모/,'시연'],[/기고|뉴스레터/,'기고'],[/제휴|협업/,'제휴']]){
    if(re.test(idea))return name;
  }
  return '기타';
}

export function channels(rows,day){
  const groups=Object.fromEntries(platforms.map(k=>[k,[[],[]]]));
  for(const row of posts.latestJudgments(rows).values()){
    if(row.point!=='24h'||!platforms.includes(row.platform)||!row.post||!Number.isFinite(Date.parse(row.publishedAt)))continue;
    // 24시간이 지난 완전한 7일 두 구간. 72시간/7일 재측정은 중복 합산하지 않는다.
    const age=(Date.parse(day)-Date.parse(seoul(Date.parse(row.publishedAt))))/DAY;
    if(age<2||age>15||!Number.isFinite(Date.parse(row.observedAt))||seoul(Date.parse(row.observedAt))>day)continue;
    groups[row.platform][age<=8?0:1].push(row.metrics||{});
  }
  return Object.fromEntries(platforms.map(k=>[k,groups[k].map(rows=>{
    if(!rows.length)return null;
    const values=field=>rows.map(r=>r[field]).filter(number);
    return {게시물:rows.length,조회:sum(values('views')),조회집계수:values('views').length,
      댓글:sum(values('comments')),댓글집계수:values('comments').length};
  })]));
}

const radarJobs={'pulse-briefs-grok':'해외영상','shift-b2b-leads-grok':'해외기업','engine-news-grok':'엔진소식'};
export function radar(repo,day){
  const seen=new Set(),result={};
  for(const [job,name] of Object.entries(radarJobs)){
    let received=0,added=0,today=false;
    for(let i=29;i>=0;i--){
      const root=path.join(repo,'.tmp','레이더',offset(day,i));
      if(!fs.existsSync(root))continue;
      for(const f of fs.readdirSync(root).filter(f=>f.startsWith('서버_'+job+'-')&&f.endsWith('.json'))){
        const row=readJson(path.join(root,f));
        if(row.schema!=='synk-collect-radar/v1'||row.job!==job||!['muse','grok'].includes(row.finder)||!Array.isArray(row.answer?.cards))continue;
        if(i===0)today=true;
        received++;
        for(const c of row.answer.cards){
          const url=publicUrl(c.url)||publicUrl(c.officialUrl);
          if(!url||seen.has(key(url)))continue;
          seen.add(key(url));
          if(i===0)added++;
        }
      }
    }
    result[name]={최근30일보고서:received,오늘새출처:today?added:null};
  }
  return {seen,result};
}

export function handoff(root,day,seen=new Set()){
  const events=new Map();
  for(const dir of [root,path.dirname(root)])for(const e of feedback(dir,day)){
    if(!events.has(e.id)||events.get(e.id).at<=e.at)events.set(e.id,e);
  }
  const items=new Map(),counts={};
  let received=null;
  for(let i=0;i<30;i++){
    const file=path.join(root,offset(day,i),'결과.json');
    if(!fs.existsSync(file))continue;
    const r=readJson(file);
    if(r.day!==offset(day,i)||r.run!=='daily')continue;
    if(!i)received=Object.keys(r.received).length;
    for(const c of r.cards){
      if(c.status!=='근거 일치'||!Object.hasOwn(products,c.product)||!['lead','promo','partner','market'].includes(c.desk))continue;
      const url=publicUrl(c.url);
      if(!url||key(url)!==c.id||items.has(c.id))continue;
      const event=events.get(c.id);
      if(['거절','계약','제외','보류'].includes(event?.stage))continue;
      if(c.deadline&&c.deadline<day&&!event)continue;
      const state=event?.stage||(c.watch?'조사 전용':r.drafts.some(d=>d.id===c.id)?'초안 검토':'조건 확인');
      const row={구분:c.desk,제품:c.product,방식:category(c.idea),경과일:i,상태:state,서버와중복:seen.has(c.id),
        마감까지:c.deadline?Math.round((Date.parse(c.deadline)-Date.parse(day))/DAY):null};
      items.set(c.id,{id:c.id,day:r.day,row});
      counts[state]=(counts[state]||0)+1;
    }
  }
  const priority=x=>['회신','상담'].includes(x.row.상태)?0:x.row.상태==='초안 검토'?1:x.row.상태==='제출'?2:3;
  const ranked=[...items.values()].sort((a,b)=>priority(a)-priority(b)||(a.row.마감까지??999)-(b.row.마감까지??999)||a.row.경과일-b.row.경과일);
  return {received,counts,ranked};
}

// 아침 점검과 같은 승인함을 읽되 문의 원문, 발신자, 승인 키는 반환하지 않는다.
export function pendingReplies(file){
  try{
    const {items}=readJson(file);
    if(!items||typeof items!=='object'||Array.isArray(items))return null;
    return Object.values(items).filter(x=>x?.kind==='inquiry-reply'&&x.status==='pending').length;
  }catch{return null;}
}

// 계정 통계의 postViews는 관측한 게시물들의 누적 합이다. 날짜별로 더하지 않는다.
export function threadsSnapshot(rows,accounts,day){
  const latest=new Map();
  for(const x of rows){
    if(x?.kind!=='account'||x.source!=='company-server'||!number(x.postViews)||
       accounts[x.account]?.platform!=='threads'||!/^\d{4}-\d\d-\d\d$/.test(x.date)||
       x.date>day||x.date<offset(day,7))continue;
    if(!latest.has(x.account)||latest.get(x.account).date<=x.date)latest.set(x.account,x);
  }
  return [...latest.values()].map(x=>({기준일:x.date,게시물누적조회:x.postViews}));
}

export function companyData(repo,root,day){
  const feeds=radar(repo,day);
  const {received,counts,ranked}=handoff(root,day,feeds.seen);
  let meta=null;
  try{meta=channels(posts.readLedger(path.join(repo,posts.LEDGER)),day);}catch{}
  const sales=ledger(day);
  const totals=sales?Object.fromEntries(['첫연락','회신'].map(k=>[k,sum(Object.values(sales).map(x=>x[k]).filter(number))])):null;
  const data={날짜:day,오늘웹봇수:received,최근30일상태:counts,후보:ranked.slice(0,12).map(x=>x.row),
    채널별24시간성과:meta,최근14일영업:totals,해외조사:feeds.result};
  let threads=[];
  try{
    const rows=fs.readFileSync(path.join(repo,'docs/_ops/채널성과.jsonl'),'utf8').split(/\r?\n/).filter(Boolean).map(s=>JSON.parse(s));
    threads=threadsSnapshot(rows,readJson(path.join(repo,'docs/마케팅/sns-계정.json')).accounts,day);
  }catch{}
  const pending=process.env.LOCALAPPDATA?pendingReplies(path.join(process.env.LOCALAPPDATA,'synk','telegram-actions','state.json')):null;
  return {data,ranked,followup:{문의답장승인대기:pending,스레드계정통계:threads}};
}

// 요약의 미리 정해진 구역만 세며 제목, 사람, 계정, 본문과 시간을 원문에서 꺼내 전달하지 않는다.
export function mailStats(md){
  if(!/^# 메일 요약 \d{4}-\d\d-\d\d/m.test(md))return null;
  let section='',important=0,drafts=0;
  for(const line of md.split(/\r?\n/)){
    if(/^#{1,3} /.test(line))section=line;
    if(section==='### 중요 알림'&&line.startsWith('- '))important++;
    if(section==='### 답장 초안'&&/^#### \d+\. /.test(line))drafts++;
  }
  return {중요알림:important,답장초안:drafts,일부누락:/^(읽지 못한 계정|시간이 모자라 못 읽은 계정):/m.test(md)};
}

export function personalData(mailDir,day,calendar){
  let mail=null,source=null;
  for(const d of [day,offset(day,1)]){
    const file=path.join(mailDir,d+'.md');
    if(!fs.existsSync(file))continue;
    mail=mailStats(fs.readFileSync(file,'utf8'));
    if(mail){source=d;break;}
  }
  const schedule=calendar&&[calendar.today,calendar.tomorrow].every(number)?
    {오늘:calendar.today,내일:calendar.tomorrow}:null;
  return {날짜:day,메일기준일:source,메일:mail,일정수:schedule};
}
