// 공개 파트너 명부만 읽는다. 개인 연락처와 게시글은 보존하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import {plain} from './영상게시판.mjs';
import {buyerId} from './반복발주.mjs';
import {key,DAY,publicUrl} from './선별.mjs';
import grok from '../lib/그록호출.js';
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
const signals=['편집 재외주','신규 광고주','물량 증가','제작사 교체','반복 공고'];
const social=/^https:\/\/(?:x\.com\/i\/status\/\d+|(?:www\.)?threads\.(?:net|com)\/t\/[\w-]+)\/?$/;
const portal=/^https:\/\/(?:www\.filmmakers\.co\.kr\/(?:crewRecruitingPro|productionrequest)\/\d+|creativebox\.kr\/recruit\/\d+|project\.wishket\.com\/project\/\d+\/)$/;
export function shortlist(companies,history){
  const priority=r=>Number(history.some(p=>p.buyer&&p.buyer===r.buyer&&p.agency&&!['제외','협업 후보'].includes(p.status)))*10+
    Number(r.sources.length>1)*2+Number(/애드|마케팅|미디어|커뮤니케이션|퍼포먼스/.test(r.name));
  return [...companies].sort((a,b)=>priority(b)-priority(a)||a.alias.localeCompare(b.alias)).slice(0,100);
}
export async function probe(day,group){
  const msg=[safety,day+' 한국 기준. 공개 웹 검색으로 영상 편집을 실제로 발주하는 광고대행사와 제작사를 찾아라. 다음 공식 대행사 목록을 우선하고 명단 밖의 신규 업체는 지정 게시판과 소셜의 공개 글로만 찾는다.',
    '최근 30일 이내를 검색한다. 먼저 아래 회사의 공식 공지나 공개 채널에서 광고주 수주, 제작 물량 증가, 기존 제작사 교체, 편집 파트너 재모집을 찾는다.',
    '이어 필름메이커스 crewRecruitingPro와 productionrequest, 크리에이티브박스 recruit, 아이보스 대행의뢰, 위시켓 프로젝트, X와 Threads 공개 글(계정명 없이 열리는 원본 공유 주소만) 중 월 고정 편집, 광고주 원본 제공, 소재 변형, 화이트라벨, 납품 파트너, 병의원 인터뷰, 커머스 리사이징을 찾는다. 같은 제목도 새 발주일 수 있다.',
    '실제 공개 상세 주소만. 채용, 판매, 콘테스트, 이미 끝난 의뢰, 연락처, 본문 인용과 개인정보는 제외한다. 원문을 찾지 못하면 빈 배열. 최대 8개. 분류는 '+signals.join(', ')+' 중 하나. URL과 신호 이외는 쓰지 않는다.',
    'JSON {"items":[{"url":"https://...","signal":"편집 재외주"}]}',JSON.stringify(group.map(({name,host})=>[name,host]))].join('\n');
  const r=await grok.부르기({프롬프트:msg,웹:true,턴:15,노력:'low',시간초:105});
  const items=(r.구조답??grok.마지막JSON(r.글))?.items;
  if(!Array.isArray(items))throw Error('공개 조사 응답 확인');
  return items.slice(0,8);
}
export function cleanHints(items,group){
  const found=new Map();
  for(const x of items){
    // 계정명이 들어 있는 주소는 제외한다. 추정 주소를 만들지 않는다.
    const raw=x?.url;
    const url=publicUrl(raw);
    if(!url||!signals.includes(x.signal)||found.has(url))continue;
    const host=cleanHost(url),org=group.find(c=>c.host===host);
    if(!org&&!portal.test(url)&&!social.test(url)&&!/^https:\/\/www\.i-boss\.co\.kr\/ab-1958-\d+$/.test(url))continue;
    if(org&&new URL(url).pathname==='/'&&!new URL(url).search)continue;
    found.set(url,{url,signal:x.signal,board:portal.test(url),...(org?{alias:org.alias}:{})});
  }
  return [...found.values()];
}
export function watchText(data,history){
  const work=data.groups.filter(g=>g.ok);
  const visits=new Map(data.groups.flatMap(g=>g.visits||[]).map(v=>[v.alias,v]));
  const read=[...visits.values()].filter(v=>v.ok);
  const md=['# 광고대행사 추적','',data.day+' 한국 기준. 공식 파트너 '+data.companies.length+'곳 중 '+new Set(work.flatMap(g=>g.aliases)).size+'곳을 그록의 검색 대상에 포함했습니다.',
    '명부 기준일 '+data.sourceDay+'. 첫 화면 '+visits.size+'곳 대조 시도, 본문 확인 '+read.length+'곳. 확인하지 못한 곳은 수요가 없는 것으로 세지 않습니다.',
    '첫 화면의 수주나 광고주 언급에는 과거 실적도 포함됩니다. 게시일과 외주 모집 여부를 따로 확인합니다.',
    '','## 첫 화면에 나온 문구. 게시일과 현재 모집 여부 미확인','',
    ...read.filter(v=>v.signals.length).sort((a,b)=>(b.added?.length||0)-(a.added?.length||0)).map(v=>{
      const c=data.companies.find(x=>x.alias===v.alias);return '- ['+c.name+']('+c.home+')  '+v.signals.join(', ')+(v.added?.length?'  전날 화면 대비 추가 문구 '+v.added.join(', '):'')+'  게시일 확인 필요';
    }),
    '','## 먼저 다시 볼 과거 발주처',''];
  for(const r of [...new Map(history.filter(p=>p.agency&&p.buyer&&p.url&&publicUrl(p.url)===p.url&&!['제외','협업 후보'].includes(p.status)).map(p=>[p.buyer,p])).values()].slice(0,100)){
    md.push('- ['+r.buyer.slice(0,8)+']('+r.url+')  '+r.date+'  '+(r.repeat?'반복 협업 언급':'추가 물량 확인')+'  '+(r.deadline&&r.deadline<data.day?'마감':r.status));
  }
  md.push('','## 그록의 검색 단서. 원문과 대조하기 전의 분류입니다','');
  const unique=new Map(work.flatMap(g=>g.found).map(x=>[x.url,x]));
  if(!unique.size)md.push('공개 상세 주소를 확인한 단서가 없습니다.');
  for(const r of unique.values())md.push('- ['+r.signal+'](<'+r.url+'>)  '+(r.board?'게시판 목록에서 마감, 채용과 낮은 단가를 먼저 제외하고 상세 확인':'원문 수동 확인 전 제안 보류'));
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
  const slots=[8,10,13,16,19];
  const index=slots.findIndex((t,i)=>t<=hour&&i*20<data.companies.length&&!data.groups.some(g=>g.index===i&&g.ok)&&
    !data.groups.some(g=>g.index===i&&g.hour===hour)&&data.groups.filter(g=>g.index===i).length<2);
  if(index>=0){
    const group=data.companies.slice(index*20,index*20+20);
    const item={hour,index,aliases:group.map(c=>c.alias),ok:false,found:[]};
    data.groups.push(item);save(file,JSON.stringify(data));
    const visited=new Set(data.groups.flatMap(g=>g.visits||[]).map(v=>v.alias));
    const pending=checkHomes(group.filter(c=>!visited.has(c.alias)),read,day);
    try{
      item.found=cleanHints(await find(day,group),data.companies);
      item.ok=true;
    }catch{errors.push('그록 대행사 검색 미완료 '+(index+1)+'조');}
    item.visits=await pending;
    const before=new Map((prior?.groups||[]).flatMap(g=>g.visits||[]).filter(v=>v.ok).map(v=>[v.alias,v.signals]));
    for(const v of item.visits){
      if(v.ok&&before.has(v.alias)&&prior.companies.some(c=>c.alias===v.alias&&group.some(x=>x.alias===c.alias&&x.host===c.host)))
        v.added=v.signals.filter(s=>!before.get(v.alias).includes(s));
    }
    save(file,JSON.stringify(data));
  }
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
