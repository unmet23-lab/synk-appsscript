import fs from 'node:fs';
import path from 'node:path';
import {offset} from './인계자료.mjs';
import {publicUrl,key,seoul,rejectionTypes} from './선별.mjs';
import {measure} from './전환.mjs';
import {readJson,rejection,stages} from './성과.mjs';
import {combine,loadBook} from './속보장부.mjs';
import {isBoard} from './영상게시판.mjs';
import {fit} from './협업.mjs';
import radar from '../레이더후속처리.js';

const jobs={'pulse-briefs-grok':'해외영상','shift-b2b-leads-grok':'해외기업','engine-news-grok':'엔진소식'};
function noticeRef(value){
  const ref=publicUrl(value);
  if(!ref)return '';
  const {pathname,searchParams}=new URL(ref);
  if([...searchParams.keys()].some(k=>/^(id|idx|no|seq|post|articleNo|nttId|wr_id)$/i.test(k)))return ref;
  let tail;
  try{tail=decodeURIComponent(pathname.split('/').filter(Boolean).at(-1)||'').replace(/\.(?:html?|php|aspx?|jsp)$/i,'');}
  catch{return '';}
  return !tail||/^(?:[a-z]{2}(?:[-_][a-z]{2})?|index|home|jobs?|careers?|openings?|opportunities|tenders?|procurement|bids?|notices?|board|list|search|rfps?|rfqs?|공고|목록)$/i.test(tail)?'':ref;
}
const read=f=>{try{return readJson(f);}catch{return null;}};
const mark=(o,k,n=1)=>{if(n)o[k]=(o[k]||0)+n;};
const rank=o=>Object.fromEntries(Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,6));
const label=obj=>Object.entries(obj).map(([k,v])=>k+' '+v+'건').join(', ')||'확인된 항목 없음';
const reason={
  '원문 미확인':'원문 접근 불가','인용 불일치':'인용 불일치','발주처 대조 필요':'발주처 불명',
  '접수 제한 확인 필요':'접수 제한','이메일 제안 접수 근거 부족':'접수 근거 부족','기한 지남':'마감 지남','다른 사이트로 이동':'공식 주소 변경'
};
const kind=(x)=>{
  const s=[x.title,x.summary,x.section].filter(v=>typeof v==='string').join(' ').slice(0,1200);
  const checks=[['요금 변화',/요금|가격 변경|pricing|credit|과금/i],['지원 종료',/종료|중단|deprecat|sunset|discontinu/i],
    ['제작 의뢰',/촬영|제작 의뢰|공모|공고|입찰|brief|production|pitch/i],['협력 모집',/제휴|파트너|모집|partner|application/i],
    ['출시와 변경',/출시|업데이트|공개|launch|release|update|신기능/i]];
  return checks.find(([,re])=>re.test(s))?.[0]||'기타';
};

// 첫 관찰만 센다. 같은 날짜에 두 봇이 같은 자료를 주면 공유 자료로 두고 실적을 중복 귀속하지 않는다.
export function pipeline({repo,dir,root,day,events=[]}){
  const videos=new Map(),references=new Map();
  let hasVideo=false;
  const leads=new Map(),sources=new Map(),reasons={},today={},foreign={},topics={},recent=[],covered=new Set(),webDays=new Set();
  const topicsBefore={},journal=[],lookup={'그록':new Set(),'뮤즈':new Set()};
  const see=(url,owner,date,type,signal,lane=type)=>{
    const u=publicUrl(url);
    if(!u)return;
    const id=key(u);
    if(type!=='엔진소식'){
      const old=leads.get(id);
      if(!old)leads.set(id,{owner,date,lane});
      else if(date===old.date&&owner!==old.owner)old.owner='공통';
    }
    if(sources.has(id)){
      const old=sources.get(id);
      if(type==='웹봇')old.web=true;
      if(date===old.date&&old.owner!==owner)old.owner='공통';
      if(date===old.date&&old.type==='웹봇'&&type!=='웹봇'){
        old.web=true;old.type=type;old.signal=signal;
      }
      return;
    }
    sources.set(id,{id,owner,date,type,signal,url:u,lane});
  };
  for(let n=29;n>=0;n--){
    const date=offset(day,n),web=read(path.join(root,date,'결과.json'));
    if(web?.run==='daily'&&web.day===date&&Array.isArray(web.cards)){
      webDays.add(date);
      const batch={};
      for(const [k,count] of Object.entries(web.invalid||{})){
        const detail=web.checks?.[k]?.reasons??{};
        let m=0;
        // 구판에서 복구한 결과에는 복구 전 제외 사유가 그대로 남아 있을 수 있다.
        for(const [r,v] of Object.entries(detail)){
          if(!['공개 원문 주소 조건','날짜 조건','접수 방식 미확인','인용 형식','시점 또는 필수 항목 확인',...rejectionTypes].includes(r)||!Number.isInteger(v)||v<=0)continue;
          const n=Math.min(count-m,v);
          if(n>0){mark(batch,r,n);m+=n;}
        }
        if(count>m)mark(batch,'입력 제외',count-m);
      }
      for(const c of web.cards){
        if(c.status!=='근거 일치'){
          mark(batch,Object.hasOwn(reason,c.status)?reason[c.status]:'기타 보류');continue;
        }
        if(!n&&c.recoveredAt)mark(today,'복구');
        if(!n&&c.attachment)mark(today,'공고첨부');
        if(c.plan){mark(batch,'기획 중복 또는 미확인');continue;}
        if(c.desk==='market'||c.older)continue;
        if(publicUrl(c.url)&&c.id===key(publicUrl(c.url)))see(c.url,'그록',date,'웹봇',c.watch?'조사':'조건 검토',c.desk==='lead'?'국내수주':c.desk==='partner'?'국내제휴':'기타');
      }
      if(n<14)for(const [k,v] of Object.entries(batch))mark(reasons,k,v);
      if(!n){
        today.수신항목=Object.values(web.received||{}).reduce((a,v)=>a+v,0);
        today.검증보류=Object.values(batch).reduce((a,v)=>a+v,0);
        today.초안=web.drafts?.length??0;
      }
    }
    const extra=combine(read(path.join(dir,date+'.영상의뢰.json'))??read(path.join(dir,date+'.발주탐색.json')),loadBook(dir,date));
    if(extra?.day===date&&Array.isArray(extra.rows)){
      for(const x of extra.rows){
        const url=publicUrl(x?.url);
        if(!url||x.id!==key(url))continue;
        const rolling=x.deadline===''&&x.signal==='수시 접수 확인 필요'&&Array.isArray(x.flags);
        if(!rolling&&!(x.deadline>date))continue;
        see(url,'그록',date,'발주탐색',rolling?'수시 접수 확인 필요':'공개 모집 확인 필요','국내수주');
        const source=sources.get(x.id);
        if(source?.date===date&&source.type==='발주탐색'&&Array.isArray(x.tags)){
          source.channel=isBoard(url)?'게시판':'공식';
          // 구판의 '대행사 단서'는 부정문도 포함하므로 성과를 대행사로 귀속하지 않는다.
          source.agency=x.tags.includes('대행사 발주 근거');
        }
      }
    }
    const folder=path.join(repo,'.tmp','레이더',date),backup=read(path.join(dir,'해외보충',date+'.json'));
    let files=[];
    try{files=fs.readdirSync(folder).filter(f=>f.endsWith('.json'));}catch{}
    for(const [job,name] of Object.entries(jobs)){
      const g=foreign[name]??={최근7일:0,직전7일:0,최근수신일:0,직전수신일:0};
      let found=false;
      for(const f of files.filter(x=>x.startsWith('서버_'+job+'-'))){
        const r=read(path.join(folder,f));
        if(r?.schema!=='synk-collect-radar/v1'||r.job!==job||!['muse','grok'].includes(r.finder)||!Array.isArray(r.answer?.cards))continue;
        found=true;lookup[r.finder==='muse'?'뮤즈':'그록'].add(date);
        if(!n&&name==='해외영상')hasVideo=true;
        for(const c of r.answer.cards){
          if(name==='해외영상'){
            const ref=noticeRef(c.officialUrl),link=publicUrl(c.url);
            if(ref&&link)references.set(key(link),key(ref));
          }
          if(!n&&name==='해외영상'){
            const url=publicUrl(c.url)||publicUrl(c.officialUrl);
            if(url){
              const id=key(url),check=fit(c,day,true),prior=videos.get(id),official=publicUrl(c.officialUrl);
              const issues=[...(prior?.issues||[]),...check.issues];
              const extra=[...(prior?.extra||[])];
              if(!check.project)extra.push('외주 발주 근거 미확인');
              if(prior&&prior.fit.stamp!==check.stamp)extra.push('같은 공고의 조건 불일치');
              if(!radar.브리프유효(c,{오늘:day}))extra.push('제안 초안 조건 미충족');
              for(const name of ['예산','마감','조건']){
                const evidence=Array.isArray(c.facts)?c.facts.filter(x=>x?.name===name):[];
                const fact=evidence[0];
                if(evidence.length!==1||!publicUrl(fact?.sourceUrl)||!fact.quote?.trim?.()||!fact.value?.trim?.()||
                  (name==='마감'&&fact.value!==c.deadline))extra.push(name+' 원문 근거 재확인');
              }
              videos.set(id,{id,url,official,deadline:c.deadline,fit:check,issues:[...new Set(issues)],extra:[...new Set(extra)]});
            }
          }
          see(publicUrl(c.url)||publicUrl(c.officialUrl),r.finder==='muse'?'뮤즈':'그록',date,name,kind(c));
        }
      }
      if(!found&&Array.isArray(backup?.[name])){
        found=true;lookup.그록.add(date);
        for(const u of backup[name])see(u,'그록',date,name,'보충');
      }
      if(found){
        covered.add(date);
        if(n<7)g.최근수신일++;else if(n<14)g.직전수신일++;
      }
    }
  }
  for(const x of sources.values()){
    if(x.type==='웹봇'||x.type==='발주탐색')continue;
    const g=foreign[x.type];
    if(x.date>=offset(day,6)){g.최근7일++;mark(topics,x.signal);recent.push(x);}
    else if(x.date>=offset(day,13)){g.직전7일++;mark(topicsBefore,x.signal);}
  }
  const outcomes=events.filter(e=>e.at>=offset(day,13)&&e.at<=day);
  for(const stage of ['제외','거절','보류']){
    const ids=new Set(outcomes.filter(e=>e.stage===stage).map(e=>e.id));
    mark(reasons,'후보 '+stage,ids.size);
  }
  const weeks=[];
  for(const [name,lo,hi] of [['최근 7일',0,6],['직전 7일',7,13]]){
    const from=offset(day,hi),to=offset(day,lo),inside=d=>d>=from&&d<=to;
    const period={기간:name,시작:from,끝:to,담당:{}};
    for(const owner of ['그록','뮤즈','공통']){
      const list=[...sources.values()].filter(x=>x.owner===owner&&inside(x.date));
      const metric={출처:list.length,기회:list.filter(x=>x.type!=='엔진소식').length,기록일수:0};
      const coverage=owner==='그록'?new Set([...webDays,...lookup.그록]):owner==='뮤즈'?lookup.뮤즈:covered;
      metric.기록일수=[...coverage].filter(inside).length;
      for(const stage of ['문의','회신','상담','계약']){
        const logged=outcomes.filter(e=>inside(e.at)&&e.stage===stage&&sources.get(e.id)?.owner===owner&&e.at>=sources.get(e.id).date);
        metric[stage]=new Set(logged.map(e=>e.id)).size;
      }
      period.담당[owner]=metric;
    }
    weeks.push(period);
  }
  for(let i=0;i<30;i++){
    const d=offset(day,i),saved=read(path.join(dir,'사용시간',d+'.json'));
    if(!saved)continue;
    for(const owner of ['그록','뮤즈']){
      const a=saved[owner];
      if([a?.수동초,a?.검토초].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=86400))journal.push({day:d,owner,seconds:a.수동초-a.검토초});
    }
  }
  for(const w of weeks)for(const [k,v] of Object.entries(w.담당)){
    const time=journal.filter(x=>x.owner===k&&x.day>=w.시작&&x.day<=w.끝);
    v.시간기록일=time.length;v.절약초=time.length?time.reduce((n,t)=>n+t.seconds,0):null;
  }
  const tracking=[...sources.values()].filter(x=>x.type!=='엔진소식'&&x.type!=='웹봇'&&!x.web);
  const lines=['## 검증과 후속 결과','',
    today.수신항목==null?'당일 웹봇 자료 미확인':'웹봇 항목 '+today.수신항목+'건, 보류 또는 제외 '+today.검증보류+'건, 복구 '+(today.복구||0)+'건, 나라장터 첨부 확인 '+(today.공고첨부||0)+'건, 초안 '+today.초안+'건.',
    '최근 14일 검증과 후속 단계별 기록  '+label(rank(reasons))+'. 단계별로 같은 후보가 포함될 수 있습니다.',
    '','## 해외 시장과 제품의 변화','',
    ...Object.entries(foreign).map(([k,v])=>'- '+k+'  최근 7일 첫 관찰 '+v.최근7일+'건('+v.최근수신일+'일 수신), 직전 7일 '+v.직전7일+'건('+v.직전수신일+'일 수신)'+
      (v.최근수신일<7||v.직전수신일<7?'  자료가 적어 증감 판단을 보류합니다.':'')),
    '','보고서 표현으로 나눈 최근 주제  '+label(topics)+'. 직전 주제  '+label(topicsBefore)+'.',
    ...recent.slice(-6).map(x=>'- '+x.date+' '+x.type+' '+x.signal+'  <'+x.url+'>'),
    '','## 담당별 일주일 성과','',
    '30일 안에서 처음 본 출처만 세며, 엔진 소식은 기회에서 뺍니다. 새 기회는 검토할 자료입니다. 아래 단계는 식별자가 연결된 확인 기록 수이며 기록이 없는 기간의 실제 성과는 알 수 없습니다. 한 건은 각 단계에서 한 번만 셉니다.','',
    '| 기간 | 담당 | 기록일 | 새 기회 | 문의 | 회신 | 상담 | 계약 | 절약 시간 |','|---|---|---:|---:|---:|---:|---:|---:|---|',
    ...weeks.flatMap(w=>Object.entries(w.담당).filter(([k,v])=>k!=='공통'||v.출처||v.문의||v.상담||v.계약||v.회신).map(([k,v])=>
      '| '+[w.시작+' ~ '+w.끝,k,v.기록일수,v.기록일수?v.기회:'미확인',v.문의,v.회신,v.상담,v.계약,v.절약초==null?'미측정':v.절약초+'초 ('+v.시간기록일+'일 측정)'].join(' | ')+' |')),
    '','[해외 자료와 확인용 식별자](./'+day+'.해외자료.md)',''];
  const comparable=Object.values(foreign).every(x=>x.최근수신일===7&&x.직전수신일===7);
  const {conversion,rejection:lost,lines:summary,lanes}=measure(leads,events,day);
  lines.push(...summary);
  return {today,conversion,lost,lanes,references,video:hasVideo?[...videos.values()]:null,failures:rank(reasons),foreign:{비교가능:comparable,주제:rank(topics),이전주제:rank(topicsBefore),유형:foreign},sources,tracking,weeks,lines};
}
export function foreignPage(day,p){
  return ['# '+day+' 기준 해외 조사 원문','', '같은 출처는 30일에 한 번만 표시합니다. 별도 접수나 연락을 하지 않습니다.','',
    ...p.tracking.slice().reverse().map(x=>'- '+x.date+' '+x.owner+' '+x.type+'  <'+x.url+'>  '+x.id),''].join('\n');
}
// 기존 확인기록과 같은 단계만 남긴다. 개인 정보, 원문, 주소는 입력받지 않는다.
export function appendOutcome(dir,day,id,stage,analysis,now=Date.now(),reason){
  if(!/^[a-f0-9]{16}$/.test(id)||!stages.includes(stage)||
      day!==seoul(now)||!analysis.tracking.some(x=>x.id===id&&x.date<=day))throw Error('대상 확인');
  fs.appendFileSync(path.join(dir,'확인기록.jsonl'),JSON.stringify({at:day,id,stage,...rejection(stage,reason),time:new Date(now).toISOString()})+'\n',{mode:0o600});
}
export function recordTime(dir,day,owner,baseline,actual,save){
  if(!['그록','뮤즈'].includes(owner)||!/^\d{4}-\d\d-\d\d$/.test(day)||day>seoul()||
    !Number.isFinite(Date.parse(day))||offset(day,0)!==day||![baseline,actual].every(x=>/^(?:0|[1-9]\d{0,4})$/.test(x)&&Number(x)<=86400)||Number(baseline)===0)throw Error('비교 시간 확인');
  const folder=path.join(dir,'사용시간'),f=path.join(folder,day+'.json');
  fs.mkdirSync(folder,{recursive:true});
  const state=fs.existsSync(f)?readJson(f):{};
  state[owner]={수동초:Number(baseline),검토초:Number(actual)};
  save(f,JSON.stringify(state)+'\n');
}
