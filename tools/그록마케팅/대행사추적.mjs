// 공개 파트너 명부만 읽는다. 개인 연락처와 게시글은 보존하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import {plain} from './영상게시판.mjs';
import {buyerId} from './반복발주.mjs';
import {key,DAY,publicUrl} from './선별.mjs';
import grok from '../lib/그록호출.js';
import {scanNews,followLead,newsText} from './제작수요.mjs';
import {publishers,recruitmentUrl,officialPage,partnerSite,sourceLinks,salesSeeds,inspectRoutes} from './발주경로.mjs';
import {backfill} from './과거발주.mjs';
import {pipelineBuyers,rotateTargets,buyerMemo} from './재발주준비.mjs';
import {buyerStats} from './발주처이력.mjs';
import {postSite} from './공개외주글.mjs';
import {safety} from './역할.mjs';

const naver='https://ads.naver.com/sub/partner';
const kakao='https://kakaobusiness.gitbook.io/main/partner/list/';
const cleanHost=raw=>{
  try{
    const u=new URL(raw);
    if(!/^https?:$/.test(u.protocol)||u.port||u.username||u.password)return '';
    const host=u.hostname.replace(/^www\./,'');
    return /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host)&&!/(?:^|\.)(?:naver\.com|instagram\.com|kakao\.com|notion\.site|facebook\.com|linktr\.ee)$/.test(host)?host:'';
  }catch{return '';}
};
export function directoryRows(html,url){
  const data=[];
  const add=(s,h)=>{
    const name=plain(s).replace(/(?:☑️?|\s+KPP)$/u,'').trim(),host=cleanHost(h);
    if(host&&/^[가-힣A-Za-z0-9().㈜& \-]{2,50}$/.test(name))data.push({name,host,source:url,home:'https://'+new URL(h).hostname+'/'});
  };
  if(url===naver){
    for(const entry of html.split('<li class="agency_item">').slice(1)){
      const part=entry.split('</li>')[0];
      add(part.match(/<strong class="agency_name">([^<]+)/)?.[1]||'',part.match(/href="(https?:\/\/[^"]+)"/)?.[1]);
    }
  }else if(url.startsWith(kakao)){
    const chunks=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').split('📞');
    for(let i=1;i<chunks.length;i++){
      const name=[...chunks[i-1].slice(-1800).matchAll(/<strong[^>]*>([\s\S]*?)<\/strong>/g)].at(-1)?.[1];
      const host=plain(chunks[i].slice(0,2400)).match(/📍\s*(?:https?:\/\/)?([a-z0-9.-]+\.[a-z]{2,})/i)?.[1];
      if(name&&host)add(name,'https://'+host);
    }
  }
  return data;
}
export async function directory(read,day,errors){
  const results=await Promise.all([naver,...['1','2','3','kpp'].map(id=>kakao+id)].map(async url=>{
    try{
      const d=await read(url,{전체시한:13000,시한:9500});
      if(d?.됨&&d.끝주소===url&&d.형식?.includes('html')){
        const rows=directoryRows(d.글,url);
        if(rows.length)return rows;
      }
    }catch{}
    errors.push('공식 명부 확인 필요 '+url);return [];
  }));
  const seen=new Set(),companies=[];
  for(const {name,host,source,home} of results.flat()){
    const alias=key(name.normalize('NFKC').replace(/주식회사|\(주\)|[\s._-]/g,'').toLowerCase());
    const same=companies.find(r=>r.host===host||r.alias===alias);
    if(same){if(!same.sources.includes(source))same.sources.push(source);continue;}
    if(!seen.has(host)){companies.push({alias,name,host,home,buyer:buyerId(name,true),sources:[source]});seen.add(host);}
  }
  return {day,companies};
}

const readJSON=f=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):null;
const signals=['편집 재외주','신규 광고주','물량 증가','제작사 교체','반복 공고','파트너 모집','운영 인력 모집'];
const portal=/^https:\/\/(?:www\.filmmakers\.co\.kr\/(?:crewRecruitingPro|productionrequest)\/\d+|creativebox\.kr\/recruit\/\d+|project\.wishket\.com\/project\/\d+\/)$/;
export function shortlist(companies,history){
  const priority=r=>Number(history.some(p=>p.buyer&&p.buyer===r.buyer&&p.agency&&!['제외','협업 후보'].includes(p.status)))*10+
    Number(r.sources.length>1)*2+Number(/애드|마케팅|미디어|커뮤니케이션|퍼포먼스/.test(r.name));
  return [...companies].sort((a,b)=>priority(b)-priority(a)||a.alias.localeCompare(b.alias)).slice(0,100);
}
export function focusFor(dir,day){
  try{
    const v=readJSON(path.join(dir,'수주요약.json'));
    if(v&&v.day<=day&&Date.parse(day)-Date.parse(v.day)<=DAY&&
      ['수정 상한과 편당 예산 명시','원본 제공과 납기 여유','국내 법인 외주 허용','월 최소 편수와 정산일 명시','유료 첫 편 후 정기 전환'].includes(v.strategy?.focus))return v.strategy.focus;
  }catch{}
  return '편당 단가와 반복 물량 명시';
}
export function firstSearchSite(round,rescue){
  // 정상 의뢰 검색은 4회마다 오므로 회차 묶음별로, 복구 검색은 연속 두 번에 걸쳐 교대한다.
  const index=rescue?round:Math.floor(round/4);
  return index%2?'site:creativebox.kr/recruit':'site:filmmakers.co.kr/crewRecruitingPro';
}
// 발주처별 원문과 날짜가 일치하는 공고만 선택한다. 한 회사의 같은 날 공고를 여러 차례 발주로 간주하지 않는다.
export function repeatBatch(seeds,proofs,round){
  if(round%4!==3)return [];
  const byName=new Map();
  for(const s of seeds){
    const p=proofs.find(r=>r.archive&&!r.pool&&r.buyer===buyerId(s.name,true)&&r.date===s.date&&r.url===s.url&&['마감','과거 원문'].includes(r.status));
    if(!p)continue;
    const score=(s.kind==='광고대행사'?4:0)+(p.repeat?2:0)+(p.rate?.net>=p.rate?.low*.3?1:0);
    const prior=byName.get(s.name);
    if(!prior||prior.score<score||prior.score===score&&prior.date<s.date)byName.set(s.name,{name:s.name,date:s.date,score});
  }
  const ranked=[...byName.values()].sort((a,b)=>b.score-a.score||b.date.localeCompare(a.date));
  const start=Math.floor(round/4)*4;
  return ranked.slice(start,start+4).map(x=>x.name);
}
export async function probe(day,group,priority=[],round=0,focus='편당 단가와 반복 물량 명시',rescue=false,lead,repeatNames=[]){
  const channel=['site:ninehire.site/job_posting OR site:zighang.com/recruitment 외주 파트너 인재풀 숏폼',
    'site:wanted.co.kr/wd OR site:saramin.co.kr 영상 편집 프리랜서 광고 외주 협력',
    '필름메이커스 crewRecruitingPro productionrequest 또는 크리에이티브박스 recruit 광고주 원본 편집 재외주',
    '아이보스 대행의뢰 위시켓 프로젝트 X Threads 월 고정 화이트라벨 소재 변형'][round%4];
  const format='URL과 분류만 최대 6건. 연락처, 원문, 계정명 금지. 분류는 '+signals.join(', ')+' 중 하나. 없으면 빈 배열. JSON {"items":[{"url":"https://...","signal":"반복 공고"}]}';
  const intentOnly=rescue||round%4===2;
  const firstSite=firstSearchSite(round,rescue);
  const msg=repeatNames.length?[safety,day+' 한국 기준. 아래는 과거에 발주한 회사다. 새 글만 찾는다. '+JSON.stringify(repeatNames),
    '회사명을 따옴표로 묶고 OR로 연결해 필름메이커스, 크리에이티브박스에서 편집 외주, 광고 소재 제작, 쇼츠 장기 편집을 검색한다. 최대 두 번. '+focus+'.',
    '검색일 기준 지난 30일 내 실제 맡길 영상이 명시된 유료 모집의 상세 링크만. 편당 단가, 월 최소 물량이나 유료 첫 편 후 정기 발주 조건을 우선. 과거 마감 공고, 협력사 등록, 상근, 제작 서비스 판매는 제외한다. 검색 결과가 없으면 빈 배열.',
    '다음은 참고할 대행사 목록이며 개별 조회한 것으로 세지 않는다. '+JSON.stringify(group.map(c=>c.name)),format].join('\n'):lead?[safety,day+' 한국. 한 번만 검색한다. '+lead.name+' 영상 편집 외주 협력사 모집 광고 소재 파트너.',
    '공식 발표일 '+lead.posted+' '+lead.signal+' 이후 별도로 공개한 영상 편집 위탁, 추가 제작사 모집, 유료 테스트의 상세 주소만. 수주 기사, 수상, 채용, 상시 풀, 판매 글은 제외한다.',
    '공식 도메인 '+lead.host+' 또는 필름메이커스, 크리에이티브박스의 원문을 우선한다. 추가 검색 없이 실제 결과만 보고 반환한다.',format].join('\n'):intentOnly?[safety,day+' 한국. 웹 검색 딱 1회. '+firstSite+' 광고 편집 외주 장기 유료 모집. 지난 30일 중 마감 전 상세 링크 3개 이내.',
    '대행사 반복 발주 우선. 상근, 판매, 마감 제외. '+focus+'. 상세 페이지를 열지 말고 실제 검색 결과만 보고 곧바로 JSON으로 반환한다.',
    '결과가 여럿이면 다음 회사를 우선한다. 별도 검색 금지. '+JSON.stringify([...priority,...group.map(c=>c.name)]),format.replace('6건','3건')].join('\n'):[safety,day+' 한국 기준 공개 검색. 1차로 '+channel+' 중 광고대행사의 장기 외주를 찾아라. 상시 모집과 최근 30일 공고만. 정규채용, 판매, 마감 제외.',
    '광고대행사가 발주하는 편집 재외주를 먼저 찾는다. '+focus+' 우선. 편당 30만원 이상 또는 월 2편 이상 고정, 유료 테스트, 원본 제공, 소재 변형과 화이트라벨 납품을 우대한다. 단순 인재풀은 별도 파트너 모집으로 분류하고 발주로 세지 마라.',
    '별도 협력업체 등록처, 편집 물량 초과나 납품 지연에 따른 교체와 유료 파일럿 모집, 광고주 신규 수주 직후 제작사 모집을 구분하라. 아이보스 대행의뢰 원글, X의 i/status 주소와 Threads의 /t/ 공개 주소만 사용하고 계정명은 생략하라.',
     '과거 거래처명은 의뢰 이력을 찾는 단서다. 현재 의뢰로 가정하지 않는다. 인터뷰 본편과 지정 구간 쇼츠, 커머스 광고 도입부 변형, 후반 편집, 촬영 후 편집 분리 발주를 찾는다. 마감 글의 연락처, 촬영 전체 예산과 편집비를 혼동하지 말고 새 원문을 찾는다.',
    '2차로 이전 발주처 '+JSON.stringify(priority)+'와 다음 회사의 공개 공지 중 신규 광고 수주, 소재 증편, 외주 업체 교체를 찾아라. 회사 자체 공고나 위 플랫폼의 정확한 상세 주소만. 검색은 두 차례 이내.',
    JSON.stringify(group.map(({name,host})=>[name,host])),
    format].join('\n');
  const r=await grok.부르기({프롬프트:msg,웹:true,턴:intentOnly||lead?4:9,노력:'low',시간초:rescue?85:80});
  const items=(r.구조답??grok.마지막JSON(r.글))?.items;
  if(!Array.isArray(items))throw Error('공개 조사 응답 확인');
  return items.slice(0,6);
}
export function cleanHints(items,group,rejected={}){
  const found=new Map();
  for(const x of items){
    // 계정명이 들어 있는 주소는 제외한다. 추정 주소를 만들지 않는다.
    const raw=typeof x?.url==='string'?x.url.replace(/^https:\/\/www\.filmmakers\.co\.kr\/(?:proCrewRecruiting|crewRecruitingPro)\/(\d+)(?:\?category=\d+)?$/,'https://www.filmmakers.co.kr/crewRecruitingPro/$1'):'';
    const url=recruitmentUrl(publicUrl(raw));
    const org=url&&group.find(c=>officialPage(url,c));
    const reason=!url?'주소 형식':!signals.includes(x.signal)?'분류':found.has(url)?'중복':
      new URL(url).pathname==='/'&&!new URL(url).search?'첫 화면':
      !org&&!partnerSite(url)&&!portal.test(url)&&!postSite(url)?'출처 확인 필요':'';
    if(reason){rejected[reason]=(rejected[reason]||0)+1;continue;}
    found.set(url,{url,signal:x.signal,board:portal.test(url),...(org?{alias:org.alias}:{})});
  }
  return [...found.values()];
}
export function watchText(data,history){
  const work=data.groups.filter(g=>g.ok);
  const optional=new Set(work.filter(g=>g.intentOnly).flatMap(g=>g.aliases));
  const measured=work.filter(g=>Number.isInteger(g.received));
  const rejects={};
  for(const g of measured)for(const [why,n] of Object.entries(g.rejected||{}))rejects[why]=(rejects[why]||0)+n;
  const visits=new Map(data.groups.flatMap(g=>g.visits||[]).map(v=>[v.alias,v]));
  const read=[...visits.values()].filter(v=>v.ok);
  const md=['# 광고대행사 추적','',data.day+' 한국 기준. 공식 파트너 '+data.companies.length+'곳 중 '+new Set(work.flatMap(g=>g.aliases)).size+'곳을 그록의 검색 대상에 포함했습니다.',
    ...(optional.size?['이 중 '+optional.size+'곳은 의뢰 문구 중심 검색의 참고 목록으로 제공했습니다. 실제 업체별 조회가 확인된 수치는 아닙니다.']:[]),
    ...(measured.length?['집계 가능한 검색 '+measured.length+'회에서 주소 '+measured.reduce((n,g)=>n+g.received,0)+'건 수신, 출처 검사 후 '+measured.reduce((n,g)=>n+g.found.length,0)+'건. '+Object.entries(rejects).map(([k,v])=>k+' '+v+'건').join(', ')]:[]),
    '명부 기준일 '+data.sourceDay+'. 첫 화면 '+visits.size+'곳 대조 시도, 본문 확인 '+read.length+'곳. 확인하지 못한 곳은 수요가 없는 것으로 세지 않습니다.',
    ...(data.routes?['[실제 발주 이력과 파트너 모집](./발주경로.md)  과거 공고 '+data.routes.history+'건, 오늘 원문 대조한 협업 후보 '+data.routes.leads+'건. 등록과 계약은 따로 셉니다.']:[]),
    '발주 이력이 확인된 업체명으로 새 공고를 검색한 곳 '+new Set(work.flatMap(g=>g.repeatSources||[])).size+'곳. 이전 공고와 동일한 주소는 제외합니다.',
    ...newsText(data.news,data.groups),
    '첫 화면의 수주나 광고주 언급에는 과거 실적도 포함됩니다. 게시일과 외주 모집 여부를 따로 확인합니다.',
    '','## 첫 화면에 나온 문구. 게시일과 현재 모집 여부 미확인','',
    ...read.filter(v=>v.signals.length).sort((a,b)=>(b.added?.length||0)-(a.added?.length||0)).map(v=>{
      const c=data.companies.find(x=>x.alias===v.alias);return '- ['+c.name+']('+c.home+')  '+v.signals.join(', ')+(v.added?.length?'  전날 화면 대비 추가 문구 '+v.added.join(', '):'')+'  게시일 확인 필요';
    }),
    '','## 먼저 다시 볼 과거 발주처','','[실제 모집 이력과 유료 시범 견적](./재발주준비.md)  마감된 모집을 새 의뢰로 집계하지 않습니다.',''];
  for(const r of [...new Map(history.filter(p=>p.agency&&p.buyer&&p.url&&publicUrl(p.url)===p.url&&!['제외','협업 후보'].includes(p.status)).map(p=>[p.buyer,p])).values()].slice(0,100)){
    md.push('- ['+r.buyer.slice(0,8)+']('+r.url+')  '+r.date+'  '+(r.repeat?'반복 협업 언급':'추가 물량 확인')+'  '+(r.deadline&&r.deadline<data.day?'마감':r.status));
  }
  md.push('','## 그록의 검색 단서. 원문과 대조하기 전의 분류입니다','');
  const unique=new Map(work.flatMap(g=>g.found).map(x=>[x.url,x]));
  if(!unique.size)md.push('공개 상세 주소를 확인한 단서가 없습니다.');
  for(const r of unique.values())md.push('- ['+r.signal+'](<'+r.url+'>)  '+(r.board?'게시판 목록에서 마감, 채용과 낮은 단가를 먼저 제외하고 상세 확인':'발주경로에서 원문 검증 결과 확인'));
  md.push('','## 공식 대행사','');
  for(const c of data.companies)md.push('- '+c.name+'  '+c.host+'  '+c.sources.map((url,i)=>'[명부 '+(i+1)+']('+url+')').join('  ')+
    (work.some(g=>g.aliases.includes(c.alias))?'  검색 대상에 포함':'  검색 대기')+
    (visits.has(c.alias)?visits.get(c.alias).ok?'  PC 본문 확인':'  PC 본문 미확인':'  대조 대기'));
  return md.join('\n')+'\n';
}
export async function watch({dir,day,hour,history,read,save,errors,find=probe}){
  const file=path.join(dir,day+'.대행사추적.json');
  const prior=readJSON(path.join(dir,new Date(Date.parse(day)-DAY).toISOString().slice(0,10)+'.대행사추적.json'));
  let data=readJSON(file);
  if(!data||!data.companies.length){
    let entry=await directory(read,day,errors);
    if(entry.companies.length<100){
      if(prior?.companies?.length>entry.companies.length&&Date.parse(day)-Date.parse(prior.sourceDay)<=7*DAY)entry={day:prior.sourceDay,companies:prior.companies};
    }
    const companies=shortlist(entry.companies,history);
    if(companies.length<100)errors.push('공식 대행사 100곳 미달');
    data={day,sourceDay:entry.day,companies,groups:[]};
    save(file,JSON.stringify(data));
  }
  let seeds=[];
  try{seeds=salesSeeds(dir,day);}catch{errors.push('발주처 원문 목록 확인');}
  // 이전 20곳 단위의 완료 기록도 회사별로 읽는다. 실패한 묶음은 10곳으로 다시 나눈다.
  const completed=new Set(data.groups.filter(g=>g.ok).flatMap(g=>g.aliases));
  const attempted=c=>data.groups.filter(g=>g.aliases.length<=10&&g.aliases.includes(c.alias)).length;
  const stats=buyerStats(history,day);
  const rank=s=>{
    const x=stats.find(r=>r.buyer===buyerId(s.name,true));
    return (x?.score||0)+(x?.watch&&Math.abs(Date.parse(x.watch)-Date.parse(day))<=2*DAY?10:0);
  };
  const names=[...new Set([...seeds].sort((a,b)=>rank(b)-rank(a)).map(s=>s.name))];
  let buyers=[],archiveProofs=[];
  try{
    const cached=readJSON(path.join(dir,'과거발주.json'))?.rows||[];
    const proofs=cached.filter(r=>r?.record&&r.checked<=day&&r.url===r.record.url&&
      seeds.some(s=>s.url===r.url&&r.mark===key(JSON.stringify([s.date,s.name,s.kind])))).map(r=>r.record);
    archiveProofs=proofs;
    const choices=readJSON(path.join(dir,'제안조건.json'))||[];
    buyers=pipelineBuyers(day,seeds,proofs,Array.isArray(choices)?choices:[]);
    save(path.join(dir,'재발주준비.md'),buyerMemo(buyers,day));
  }catch{errors.push('발주 이력과 제안 조건 재확인');}
  const sources=[...data.companies,...publishers];
  try{
    const extra=readJSON(path.join(dir,'공개공고보강.json'))||[];
    const rows=(readJSON(path.join(dir,'발주경로.json'))?.rows||[]).filter(r=>r.day<=day&&Date.parse(day)-Date.parse(r.day)<=7*DAY);
    for(const p of publishers)if(extra.includes(p.url))rows.unshift({host:p.host,url:p.url,channel:'공식 사이트',state:'회사 소식'});
    data.news=await scanNews({day,hour,companies:sources,rows,previous:data.news,read});
    data.news.recent=Object.fromEntries(Object.entries(prior?.news?.recent||{}).filter(([,d])=>d<day&&Date.parse(day)-Date.parse(d)<7*DAY));
    for(const g of prior?.groups||[])if(g.ok&&g.article)data.news.recent[g.article]=prior.day;
    save(file,JSON.stringify(data));
  }catch{errors.push('공식 제작 수요 확인 필요');}
  const beforeSignals=new Set((prior?.groups||[]).flatMap(g=>g.visits||[]).filter(v=>v.added?.length).map(v=>v.alias));
  const retry=data.groups.some(g=>!g.ok&&g.aliases.length<=10&&g.aliases.some(a=>!completed.has(a)&&data.groups.filter(r=>r.aliases.length<=10&&r.aliases.includes(a)).length===1));
  const group=data.companies.filter(c=>!completed.has(c.alias)&&attempted(c)<2)
    .sort((a,b)=>(retry?-1:1)*(attempted(a)-attempted(b))||Number(beforeSignals.has(b.alias))-Number(beforeSignals.has(a.alias))).slice(0,retry?5:10);
  const index=data.groups.length;
  const lead=followLead(data.news,data.groups,sources);
  if((lead||group.length||!data.companies.length&&names.length&&index<2)&&!data.groups.some(g=>g.hour===hour)){
    const regular=data.groups.filter(g=>!g.follow).length;
    const priority=rotateTargets(names,buyers,regular);
    const item={hour,index,aliases:lead?[]:group.map(c=>c.alias),ok:false,found:[],...(lead?{follow:key(lead.host),article:key(lead.url)}:{})};
    data.groups.push(item);save(file,JSON.stringify(data));
    const visited=new Set(data.groups.flatMap(g=>g.visits||[]).map(v=>v.alias));
    const pending=checkHomes(group.filter(c=>!visited.has(c.alias)),read,day);
    async function search(row,batch,rescue){
      try{
        const round=row.index-(index-regular);
        const names=row.follow||rescue?[]:repeatBatch(seeds,archiveProofs,round);
        row.intentOnly=!row.follow&&(rescue||round%4===2||names.length>0);
        const hits=await find(day,row.follow?[]:batch,row.follow?[]:priority,round,focusFor(dir,day),rescue,row.follow?lead:undefined,names);
        row.received=hits.length;
        if(names.length)row.repeatSources=names.map(n=>buyerId(n,true));
        row.rejected={};
        row.found=cleanHints(hits,sources,row.rejected).filter(x=>!row.follow||x.url!==lead.url);
        if(names.length){const old=new Set(seeds.map(s=>s.url));row.found=row.found.filter(x=>!old.has(x.url));row.reused=hits.filter(x=>old.has(x?.url)).length;}
        row.priorityCount=row.follow?0:names.length||priority.length;
        row.returning=row.follow?[]:buyers.filter(b=>(names.length?names:priority).includes(b.name)).map(b=>b.buyer);
        row.ok=true;
      }catch(e){
        row.failure=/TIMEOUT|초 안에|시간 초과/i.test(String(e?.code)+' '+e?.message)?'시간 초과':'검색 응답 미확인';
      }
    }
    await search(item,group,retry);
    if(!item.follow&&!retry&&item.failure==='시간 초과'&&group.length>1){
      save(file,JSON.stringify(data));
      const mid=Math.ceil(group.length/2);
      for(const batch of [group.slice(0,mid),group.slice(mid)]){
        const part={hour,index:data.groups.length,parent:index,aliases:batch.map(c=>c.alias),ok:false,found:[]};
        data.groups.push(part);
        save(file,JSON.stringify(data));
        await search(part,batch,true);
        save(file,JSON.stringify(data));
        if(!part.ok)errors.push('그록 대행사 분할 검색 미완료 '+(part.index+1)+'조 '+part.failure);
      }
    }else if(!item.ok)errors.push('그록 대행사 검색 미완료 '+(index+1)+'조 '+item.failure);
    item.visits=await pending;
    const before=new Map((prior?.groups||[]).flatMap(g=>g.visits||[]).filter(v=>v.ok).map(v=>[v.alias,v.signals]));
    for(const v of item.visits){
      if(v.ok&&before.has(v.alias)&&prior.companies.some(c=>c.alias===v.alias&&group.some(x=>x.alias===c.alias&&x.host===c.host)))
        v.added=v.signals.filter(s=>!before.get(v.alias).includes(s));
    }
    save(file,JSON.stringify(data));
  }
  try{if(seeds.length)await backfill(dir,day,seeds,read,save);}catch{errors.push('과거 발주 원문 대조 확인');}
  try{
    data.routes=await inspectRoutes({dir,day,hour,data,read,save,history,seeds});
    save(file,JSON.stringify(data));
  }catch{errors.push('외주 파트너 경로 확인');}
  save(path.join(dir,'대행사추적.md'),watchText(data,history));
  return data;
}
// 명부에 표시된 공개 첫 화면만 업체당 하루 한 번 대조한다. 주소, 분류와 확인 시각만 남긴다.
export async function checkHomes(group,read,day){
  const pending=[...group],result=[];
  async function run(){
    while(pending.length){
      const c=pending.shift();
      const url=publicUrl(c.home);
      const row={alias:c.alias,day,ok:false,signals:[]};
      result.push(row);
      if(!url||cleanHost(url)!==c.host||new URL(url).pathname!=='/'||new URL(url).search)continue;
      try{
        const doc=await read(url,{시한:5400,전체시한:7000});
        row.at=Date.now();
        if(!doc?.됨||!doc.형식?.includes('html')||cleanHost(doc.끝주소)!==c.host)continue;
        const text=plain(doc.글);
        if(text.length<70||/captcha|access denied|just a moment|도메인 판매|도메인 만료|접근이 제한/i.test(text))continue;
        row.ok=true;
        row.links=sourceLinks(doc.글,url,c);
        const cues=[
          ['편집 재외주',/(?:편집|영상 제작|후반 작업).{0,24}(?:외주 모집|파트너 모집|파트너를 찾|협력사 모집|재외주)/],
          ['제작사 교체',/(?:제작사|편집 업체).{0,10}(?:교체|재선정)/],
          ['광고 대행 이력',/(?:광고주 영입|신규 광고주|광고 대행 수주|대행사로 선정|광고 계약 체결)/],
          ['물량 증가',/(?:편집|제작) 물량.{0,8}(?:초과|증가)/],
          ['반복 공고',/(?:정기|장기|매월).{0,18}(?:영상|숏폼|편집).{0,12}(?:모집|의뢰)/]
        ];
        row.signals=cues.filter(([,test])=>test.test(text)).map(([k])=>k);
      }catch{/* 원문을 읽을 수 없는 곳은 확인 실패로 남긴다. */}
    }
  }
  await Promise.all(Array.from({length:4},run));
  return result;
}
