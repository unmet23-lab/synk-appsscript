// 기존 보고서만 읽는다. 모델에 전달할 집계와 PC에서 확인할 위치를 분리한다.
import fs from 'node:fs';
import path from 'node:path';
import {DAY,seoul,key,publicUrl} from './선별.mjs';
import {feedback,ledger,readJson} from './성과.mjs';
import posts from '../게시성과.js';
import {products} from './역할.mjs';
import {plans,comparePlan,planText} from './기획대조.mjs';
import {fit} from './협업.mjs';

export const offset=(day,i)=>new Date(Date.parse(day)-i*DAY).toISOString().slice(0,10);
const platforms=['instagram','facebook','threads'];
const number=x=>Number.isSafeInteger(x)&&x>=0;
const sum=items=>items.length?items.reduce((a,b)=>a+b,0):null;
// 외부 본문은 전달하지 않고 실험 종류만 고른다. 같은 제품의 다른 경로를 구별할 수 있다.
export function category(idea){
  for(const [re,name] of [[/튜토리얼|사용법/,'사용법 공개'],[/템플릿|양식/,'양식 배포'],[/체험|실습/,'직접 체험'],
    [/교육|강사/,'교육 협력'],[/시연|데모/,'시연'],[/기고|뉴스레터/,'기고'],[/제휴|협업/,'제휴']]){
    if(re.test(idea))return name;
  }
  return '기타';
}

function grouped(rows,day,accounts){
  const groups=Object.fromEntries(platforms.map(k=>[k,[[],[]]]));
  const byAccount=new Map();
  for(const row of posts.latestJudgments(rows).values()){
    if(row.point!=='24h'||!platforms.includes(row.platform)||!row.post||!Number.isFinite(Date.parse(row.publishedAt)))continue;
    // 24시간이 지난 완전한 7일 두 구간. 72시간/7일 재측정은 중복 합산하지 않는다.
    const age=(Date.parse(day)-Date.parse(seoul(Date.parse(row.publishedAt))))/DAY;
    if(age<2||age>15||!Number.isFinite(Date.parse(row.observedAt))||seoul(Date.parse(row.observedAt))>day)continue;
    groups[row.platform][age<=8?0:1].push(row.metrics||{});
    const id=row.account, known=Object.hasOwn(accounts,id)?accounts[id]:null;
    if(!known||known.platform!==row.platform||!/^[a-z0-9_.-]{1,62}$/i.test(id))continue;
    // sns-계정이 브랜드의 기준이다. SHIFT는 게시 장부에서 채널명으로 적힐 수 있다.
    const brand=known.brand;
    if(!/^[a-z0-9_-]{1,32}$/i.test(brand||''))continue;
    if(!byAccount.has(id))byAccount.set(id,{브랜드:brand,계정:id,채널:row.platform,기간:[[],[]]});
    byAccount.get(id).기간[age<=8?0:1].push(row.metrics||{});
  }
  const stats=rows=>{
    if(!rows.length)return null;
    const values=field=>rows.map(r=>r[field]).filter(number);
    return {게시물:rows.length,조회:sum(values('views')),조회집계수:values('views').length,
      댓글:sum(values('comments')),댓글집계수:values('comments').length};
  };
  return {platform:Object.fromEntries(platforms.map(k=>[k,groups[k].map(stats)])),
    accounts:[...byAccount.values()].map(x=>({...x,기간:x.기간.map(stats)})).sort((a,b)=>a.계정.localeCompare(b.계정))};
}
export const channels=(rows,day)=>grouped(rows,day,{}).platform;
export const accountStats=(rows,day,accounts)=>grouped(rows,day,accounts).accounts;

// 엔진 소식은 12월 26일부터 쉰다. 집계와 보충은 하지 않고, 쉬기 전에 찾은 출처만 서른 날 동안 겹침으로 막는다.
const radarJobs={'pulse-briefs-grok':'해외영상','shift-b2b-leads-grok':'해외기업','engine-news-grok':null};
export function radar(repo,day,dir){
  const seen=new Set(),result={};
  for(const [job,name] of Object.entries(radarJobs)){
    let received=0,added=0,today=false,backup=null;
    for(let i=29;i>=0;i--){
      const root=path.join(repo,'.tmp','레이더',offset(day,i));
      let server=false;
      for(const f of (fs.existsSync(root)?fs.readdirSync(root):[]).filter(f=>f.startsWith('서버_'+job+'-')&&f.endsWith('.json'))){
        let row;
        try{row=readJson(path.join(root,f));}catch{continue;}
        if(row.schema!=='synk-collect-radar/v1'||row.job!==job||!['muse','grok'].includes(row.finder)||!Array.isArray(row.answer?.cards))continue;
        server=true;
        if(i===0)today=true;
        received++;
        for(const c of row.answer.cards){
          const url=publicUrl(c.url)||publicUrl(c.officialUrl);
          if(!url||seen.has(key(url)))continue;
          seen.add(key(url));
          if(i===0)added++;
        }
      }
      const file=dir&&path.join(dir,'해외보충',offset(day,i)+'.json');
      if(file&&fs.existsSync(file)){
        let links;
        try{links=readJson(file)?.[name];}catch{continue;}
        if(!Array.isArray(links))continue;
        if(!server){
          received++;
          if(i===0){today=true;backup=[];}
        }
        for(const raw of links){
          const url=publicUrl(raw);
          if(!url||seen.has(key(url)))continue;
          seen.add(key(url));
          if(i===0&&!server){added++;backup.push(url);}
        }
      }
    }
    if(name)result[name]={최근30일보고서:received,오늘새출처:today?added:null,...(backup?{그록보충:backup}:{})};
  }
  return {seen,result};
}

// 공개 주소는 이력의 키다. 기본 조건과 근거는 별도로 비교해 초안의 출처와 현재 검토 자격을 분리한다.
const terms=c=>JSON.stringify([c.desk,c.product,c.date||null,c.deadline||null]);

// 최근 관측이 실패한 경우에만 미확인이다. 중간 날짜의 실패로 새 성공이나 원래 초안을 덮지 않는다.
function resolveHistory(history,event,day,seen,index){
  if(['거절','계약','제외','보류'].includes(event?.stage))return;
  const follow=['제출','회신','문의','상담'].includes(event?.stage);
  const current=history.find(x=>x.valid);
  const stale=!history[0].valid;
  if(!current||(stale&&!follow))return;
  const now=current.card;
  if(now.deadline&&now.deadline<day&&!event)return;
  const original=history.find(x=>x.valid&&!x.card.older);
  const same=original&&terms(now)===terms(original.card);
  const source=original&&(follow||same)?original:current;
  const {card:c,url,age,draft}=source;
  // 재확인 카드에 붙인 예시와 info 경로는 실험의 원본이 아니다.
  // 발췌와 페이지 버전은 최신 지문에만 반영한다. 새 증빙까지 막지 않는다.
  const observed=same&&now.older?{...now,idea:c.idea,route:now.originalRoute||c.route}:now;
  const plan=comparePlan(c,index)||c.plan;
  const state=event?.stage||(plan?'기획 보류':c.older?'기존 공고 재확인':c.watch?'조사 전용':draft?'초안 검토':'조건 확인');
  const row={구분:c.desk,제품:c.product,방식:c.older&&follow?'원본 미확인':category(c.idea),경과일:age,상태:state,서버와중복:seen.has(c.id),
    마감까지:now.deadline?Math.round((Date.parse(now.deadline)-Date.parse(day))/DAY):null};
  if(plan)row.장부대조=plan.level;
  if(stale)row.최근원문미확인=true;
  if(original&&!same)row.근거변경=true;
  if(now.attachment)row.공고첨부=true;
  const item={id:c.id,day:source.day,row,fit:fit(observed,day),plan:planText(plan),site:key(new URL(url).hostname.replace(/^www\./,''))};
  if(same&&now.older&&item.fit.stamp!==fit(c,day).stamp)item.revised=true;
  if(c.older)item.older=true;
  if(source!==original&&original?.draft)item.draftDay=original.day;
  return item;
}

export function handoff(root,day,seen=new Set(),index=null,foreignDir=null){
  const events=new Map();
  const when=e=>Date.parse(e.time)||Date.parse(e.at+'T00:00:00+09:00');
  for(const dir of [foreignDir,root,path.dirname(root)].filter(Boolean))for(const e of feedback(dir,day)){
    if(!events.has(e.id)||when(events.get(e.id))<=when(e))events.set(e.id,e);
  }
  const items=new Map(),counts={},histories=new Map();
  let received=null;
  for(let i=0;i<30;i++){
    const file=path.join(root,offset(day,i),'결과.json');
    if(!fs.existsSync(file))continue;
    const r=readJson(file);
    if(r.day!==offset(day,i)||r.run!=='daily')continue;
    if(!i)received=Object.keys(r.received).length;
    for(const card of r.cards){
      const url=publicUrl(card.url);
      if(!url)continue;
      const id=key(url);
      const valid=card.id===id&&card.status==='근거 일치'&&Object.hasOwn(products,card.product)&&['lead','promo','partner','market'].includes(card.desk);
      if(!histories.has(id))histories.set(id,[]);
      histories.get(id).push({card,url,valid,day:r.day,age:i,draft:r.drafts?.some(d=>d.id===id)});
    }
  }
  for(const [id,history] of histories){
    const item=resolveHistory(history,events.get(id),day,seen,index);
    if(item)items.set(id,item);
  }
  for(const {row} of items.values())counts[row.상태]=(counts[row.상태]||0)+1;
  const priority=x=>['문의','회신','상담'].includes(x.row.상태)?0:x.row.상태==='초안 검토'?1:x.row.상태==='제출'?2:3;
  const ranked=[...items.values()].sort((a,b)=>priority(a)-priority(b)||(a.row.마감까지??999)-(b.row.마감까지??999)||a.row.경과일-b.row.경과일);
  return {received,counts,ranked};
}

// 문의답장/실행.mjs는 점검용 카드에만 meta.test=true를 넣는다. 이전 카드의 표시 누락은 실제 대기로 남긴다.
export function isPendingReply(x){
  return x?.kind==='inquiry-reply'&&x.status==='pending'&&x.meta?.test!==true;
}

// 아침 점검과 같은 승인함을 읽되 문의 원문, 발신자, 승인 키는 반환하지 않는다.
export function pendingReplies(file){
  try{
    const {items}=readJson(file);
    if(!items||typeof items!=='object'||Array.isArray(items))return null;
    return Object.values(items).filter(isPendingReply).length;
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
  return [...latest.values()].map(x=>({기준일:x.date,게시물누적조회:x.postViews,
    ...(accounts[x.account].brand&&/^[a-z0-9_-]+$/i.test(x.account)?{계정:x.account,브랜드:accounts[x.account].brand}:{})}));
}

export function companyData(repo,root,day,feeds=radar(repo,day),foreignDir=null,approval){
  const index=plans(repo);
  const {received,counts,ranked}=handoff(root,day,feeds.seen,index,foreignDir);
  let meta=null,accounts={},scope=[];
  try{
    accounts=readJson(path.join(repo,'docs/마케팅/sns-계정.json')).accounts;
    const x=grouped(posts.readLedger(path.join(repo,posts.LEDGER)),day,accounts);
    meta=x.platform;scope=x.accounts;
  }catch{}
  const sales=ledger(day);
  const totals=sales?Object.fromEntries(['첫연락','회신'].map(k=>[k,sum(Object.values(sales).map(x=>x[k]).filter(number))])):null;
  const data={날짜:day,오늘웹봇수:received,최근30일상태:counts,후보:ranked.slice(0,12).map(x=>x.row),
    채널별24시간성과:meta,계정별성과:scope,최근14일영업:totals,해외조사:feeds.result,장부누락:index.missing.length};
  let threads=[];
  try{
    const rows=fs.readFileSync(path.join(repo,'docs/_ops/채널성과.jsonl'),'utf8').split(/\r?\n/).filter(Boolean).map(s=>JSON.parse(s));
    threads=threadsSnapshot(rows,accounts,day);
  }catch{}
  // 채널 점검을 마친 회차는 승인함을 다시 열지 않는다. 대기 건수와 지연 시간이 같은 시점의 값이어야 한다.
  const pending=approval!==undefined?approval?.대기??null:
    process.env.LOCALAPPDATA?pendingReplies(path.join(process.env.LOCALAPPDATA,'synk','telegram-actions','state.json')):null;
  const labels=Object.fromEntries(scope.map(({계정:id})=>[id,String(accounts[id].handle||id).replace(/\/$/,'').split('/').pop().replace(/^@/,'')]));
  return {data,ranked,labels,index,followup:{문의답장승인대기:pending,스레드계정통계:threads}};
}

// 공식 문의 집계기를 그대로 쓴다. 이름, 연락처, 접수 번호와 제목은 이 함수 밖으로 보내지 않는다.
export async function customerCounts(now,load){
  try{
    const {접수집계}=await import('../lib/실적판정.mjs');
    const [items,sent]=await (load||readInbox)();
    const {접수,상품문의,발송,상담,계약,사전예약,용도미확인}=접수집계(items,sent,now);
    return {접수,사전예약,상품문의,발송,상담,계약,용도미확인};
  }catch{return null;}
}
async function readInbox(){
  const {default:ws}=await import('../작업실예약.js');
  const {문의목록,발송기록}=await import('../문의답장/실행.mjs');
  const client=await ws.connect();
  return [await 문의목록(client),await 발송기록(client)];
}

// 요약의 미리 정해진 구역만 세며 제목, 사람, 계정, 본문과 시간을 원문에서 꺼내 전달하지 않는다.
export function mailStats(md,expectedDay){
  const header=/^\uFEFF?# 메일 요약 (\d{4}-\d\d-\d\d)[ \t]*(?:\r?\n|$)/.exec(md);
  if(!header||(expectedDay&&header[1]!==expectedDay))return null;
  let section='',important=0,drafts=0;
  for(const line of md.split(/\r?\n/)){
    if(/^#{1,3} /.test(line))section=line;
    if(section==='### 중요 알림'&&line.startsWith('- '))important++;
    if(section==='### 답장 초안'&&/^#### \d+\. /.test(line))drafts++;
  }
  return {중요알림:important,답장초안:drafts,일부누락:/^(읽지 못한 계정|시간이 모자라 못 읽은 계정):/m.test(md)};
}

export function scheduleCounts(calendar){
  const valid=n=>number(n)&&n<=99999?n:null;
  const 오늘=valid(calendar?.today),내일=valid(calendar?.tomorrow);
  return 오늘===null&&내일===null?null:{오늘,내일};
}

export function personalData(mailDir,day,calendar){
  let mail=null,source=null;
  for(const d of [day,offset(day,1)]){
    const file=path.join(mailDir,d+'.md');
    try{mail=mailStats(fs.readFileSync(file,'utf8'),d);}catch{continue;}
    if(mail){source=d;break;}
  }
  return {날짜:day,메일기준일:source,메일:mail,일정수:scheduleCounts(calendar)};
}
