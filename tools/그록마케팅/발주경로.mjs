// 국내 대행사 외주 파트너 모집은 개별 발주와 분리한다. 원문과 개인 연락처는 저장하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import {DAY,key,publicUrl} from './선별.mjs';
import {plain} from './영상게시판.mjs';
import {observe} from './반복발주.mjs';
const lookup=f=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'')):null;
export const partnerSite=u=>typeof u==='string'&&(
  /^https:\/\/(?:[a-z0-9-]+\.ninehire\.site\/job_posting\/[a-zA-Z0-9_-]{3,80}|zighang\.com\/recruitment\/[a-f0-9-]{36}|(?:www\.|recruit\.)?wanted\.co\.kr\/wd\/\d+)\/?$/.test(u)||
  /^https:\/\/(?:www\.saramin\.co\.kr\/zf_user\/jobs\/view|m\.saramin\.co\.kr\/job-search\/view)\?rec_idx=\d+$/.test(u));
const archive=u=>/^https:\/\/(?:www\.filmmakers\.co\.kr\/(?:crewRecruitingPro|productionrequest)\/\d+|creativebox\.kr\/recruit\/\d+)$/.test(u);
const nameOK=n=>typeof n==='string'&&/^[가-힣a-zA-Z0-9 .㈜()&-]{2,50}$/.test(n)&&!/\d{6}/.test(n);
const cleanName=s=>s.normalize('NFKC').replace(/주식회사|\(주\)|[\s._-]/g,'').toLowerCase();
export function salesSeeds(dir,day){
  const rows=lookup(path.join(dir,'발주처원문.json'))||[];
  return rows.filter(x=>x&&typeof x.url==='string'&&nameOK(x.name)&&publicUrl(x.url)===x.url&&(archive(x.url)||partnerSite(x.url))&&
    ['광고대행사','제작사','겸업'].includes(x.kind)&&/^\d{4}-\d\d-\d\d$/.test(x.date)&&Date.parse(x.date)<=Date.parse(day)&&
    Date.parse(day)-Date.parse(x.date)<=180*DAY).slice(0,100);
}
export function prospect(body){
  const t=body.replace(/정규(?:직\s*채용|직| 채용)이\s*아닌/g,'');
  const repeat=/지속 협업|반복|정기|상시|장기|매월|월\s*\d+\s*편|지속적/.test(t);
  const agency=/(?:광고|마케팅)\s*(?:회사|에이전시|대행사)(?:이자|로서|입니다|인|에서)|광고 대행만 하지|디지털 대행사/.test(t);
  const pool=/인재\s*풀|파트너\s*풀|협력사\s*풀|프로젝트\s*(?:발생|발주)\s*시|사전\s*등록/.test(t);
  const risk=/미지급|무급|무료\s*(?:테스트|시안)|무상\s*편집|재외주\s*(?:불가|금지)|AI.{0,12}(?:불가|금지|받지 않)|성과급만|수익\s*배분만/i.test(t);
  const open=/지원하기|접수하기|지금 지원|지원 방법|지원서 작성|신청하기|접수방법|입사지원|상시채용/.test(t);
  const closed=/접수.{0,4}종료|마감된|마감되었|모집 종료|채용이 종료|지원 마감되었습니다|공고가 종료|모집마감|채용 마감|모집\s*\(마감\)/.test(t);
  const eligible=/(?:영상|숏폼|릴스|쇼츠)/.test(t)&&/편집|제작/.test(t)&&/외주|프리랜서|협력사 모집|제작 파트너/.test(t);
  const staff=/정규직|아르바이트|근무시간|시급|월급|연봉|주 5일|인턴 모집/.test(t);
  const state=closed?'마감':risk||staff?'제한 확인':!eligible||!open?'원문 보류':pool?'인재풀':agency?'대행사 조건 확인':'발주 주체 확인';
  return {agency,repeat,state,scope:/기획|성과 모니터링|성과 분석|리포트/.test(t)?'기획과 성과 보고 별도 확인':'편집 범위 확인'};
}
export function sourceLinks(html,home,company){
  const links=new Set();
  for(const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
    if(!/협력|협업|외주|파트너|채용|모집|소식|뉴스|공지|공고|partner|career|recruit|news|notice/i.test(m[1]+' '+plain(m[2])))continue;
    let u;try{u=new URL(m[1].replaceAll('&amp;','&'),home);}catch{continue;}
    const url=publicUrl(u.href);
    if(!url||url===home)continue;
    if(partnerSite(url)||(u.hostname.replace(/^www\./,'')===company.host&&!u.search&&/^\/[a-zA-Z0-9_/-]{1,110}$/.test(u.pathname)&&
      /(?:partner|career|recruit|news|notice|jobs)/i.test(u.pathname)))links.add(url);
    if(links.size===3)break;
  }
  return [...links];
}
export function demand(text){
  const marks=[
    ['외주 모집',/(?:편집|후반|영상|숏폼).{0,35}(?:외주 파트너|외주 모집|협력사 모집|파트너 모집|프리랜서 모집)/],
    ['제작사 교체',/(?:제작사|외주사|편집 업체).{0,15}(?:재선정|교체|추가 모집)/],
    ['광고주 수주',/(?:대행사로 선정|광고 대행 수주|신규 광고주 영입|대행 계약 체결)/],
    ['소재 증편',/(?:소재|숏폼|영상|캠페인).{0,18}(?:물량 증가|증편|추가 제작|다량 제작|대량 제작)/],
    ['운영 인력 모집',/(?:퍼포먼스 마케터|광고 기획자|마케팅 AE).{0,15}(?:모집|채용)/]
  ];
  return marks.filter(([,re])=>re.test(text)).map(([name])=>name);
}
export async function inspectRoutes({dir,day,hour,data,read,save,history,seeds}){
  const file=path.join(dir,'발주경로.json');
  const old=lookup(file)||{rows:[]};
  const rows=new Map(old.rows.filter(r=>r&&r.url&&publicUrl(r.url)===r.url&&Date.parse(day)-Date.parse(r.day)<=180*DAY).map(x=>[x.url,x]));
  const todo=new Map();
  function add(url,org){
    if(!url||publicUrl(url)!==url||todo.has(url))return;
    const host=new URL(url).hostname.replace(/^www\./,'');
    if(!partnerSite(url)&&!(org?.host===host&&data.companies.some(x=>x.host===host)))return;
    todo.set(url,org);
  }
  for(const s of seeds)if(partnerSite(s.url))add(s.url,s);
  for(const u of lookup(path.join(dir,'공개공고보강.json'))||[])if(partnerSite(u))add(u);
  for(const g of [...data.groups].reverse()){
    for(const h of g.found||[])add(h.url,data.companies.find(c=>c.alias===h.alias));
    for(const v of g.visits||[])for(const u of v.links||[])add(u,data.companies.find(c=>c.alias===v.alias));
  }
  for(const r of rows.values())if(r.state!=='마감')add(r.url,data.companies.find(c=>c.host===new URL(r.url).hostname.replace(/^www\./,'')));
  const pending=[...todo].filter(([u])=>{
    const r=rows.get(u);
    return r?.day!==day||r.state==='미확인'&&(r.tries||1)<2&&hour>r.hour;
  }).slice(0,10);
  const checked=pending.length;
  async function worker(){
    while(pending.length){
      const [url,org]=pending.shift(),prev=rows.get(url);
      const row={url,day,hour,tries:prev?.day===day?(prev.tries||1)+1:1,wasLead:!!prev?.wasLead||['인재풀','대행사 조건 확인'].includes(prev?.state),first:prev?.first||day,state:'미확인',signals:[],added:[],id:key(url)};
      try{
        const d=await read(url,{시한:5000,전체시한:6800});
        if(!d?.됨||!d.형식?.includes('html')||publicUrl(d.끝주소)!==url)throw Error();
        let t=plain(d.글).split(/추천 채용공고|다른 채용공고|비슷한 포지션|비슷한 공고|, 같 이 보 면 좋 은/)[0];
        if(url.includes('saramin.co.kr/')&&t.includes('핵심 정보'))t=t.slice(Math.max(0,t.indexOf('핵심 정보')-110)).split('기업정보')[0].split('커뮤니티 닫기').at(-1);
        if(url.startsWith('https://zighang.com/'))t=t.split('마감기한')[0];
        if(t.length<65||/access denied|captcha|just a moment/i.test(t))throw Error();
        if(org&&nameOK(org.name)&&cleanName(t).includes(cleanName(org.name)))row.name=org.name;
        row.signals=demand(t);
        if(prev?.stamp)row.added=row.signals.filter(x=>!prev.signals.includes(x));
        Object.assign(row,prospect(t));
        if(!partnerSite(url))row.state='회사 소식';
        row.stamp=key(t);
        const deadline=t.match(/마감일\s*(20\d\d[.\-]\d\d[.\-]\d\d)/)?.[1].replaceAll('.','-');
        if(deadline){row.deadline=deadline;if(deadline<day)row.state='마감';}
        if(['대행사 조건 확인','발주 주체 확인'].includes(row.state)){
          const offer=observe({url,body:t,date:day,evidence:'공개 채용 경로',agency:true},[]);
          row.rate=offer.rate;
          if(offer.status!=='검증 대기')row.state=offer.status==='손익 보류'?'손익 보류':'조건 보류';
        }
      }catch{
        // 전회 근거는 보관하되 오늘 확인하기 전에는 지원 후보로 쓰지 않는다.
        rows.set(url,{...prev,url,day,hour,tries:row.tries,first:row.first,id:row.id,wasLead:row.wasLead,state:'미확인',signals:prev?.signals||[],added:[]});
        continue;
      }
      rows.set(url,row);
    }
  }
  await Promise.all([worker(),worker(),worker()]);
  const values=[...rows.values()].sort((a,b)=>Number(b.day===day)-Number(a.day===day)||b.added.length-a.added.length);
  const leads=values.filter(x=>x.day===day&&['인재풀','대행사 조건 확인','발주 주체 확인'].includes(x.state));
  const historical=new Map();
  for(const s of seeds)if(archive(s.url))historical.set(s.url,{...s,repeat:history.some(h=>h.url===s.url&&h.repeat)});
  for(const p of history)if(p.agency&&p.buyer&&archive(p.url)&&!historical.has(p.url))historical.set(p.url,{url:p.url,date:p.date,kind:p.buyerType||'발주 주체 확인',repeat:p.repeat});
  const md=['# 대행사 발주처와 선행 조사','',day+' '+hour+'시 기준. 인재풀과 회사 소식은 확정 물량이나 매출로 합산하지 않습니다.','',
    '## 프로젝트와 파트너 등록','',...leads.map(x=>'- ['+(x.name||new URL(x.url).hostname)+'](<'+x.url+'>)  '+x.state+'  '+x.scope+(x.state==='인재풀'?'  프로젝트가 생길 때 개별 조건 확인':'  예산과 마감일 확인 후 제안 검토')),
    '','## 최근 180일 발주 이력과 관찰 대상','',
    ...[...historical.values()].sort((a,b)=>Number(b.repeat)-Number(a.repeat)).map(x=>'- ['+(x.name||x.kind)+'](<'+x.url+'>)  '+x.date+'  '+x.kind+(x.repeat?'  반복 언급':'')+'  재공고 확인용'),
    '','## 새로 보이는 문구와 회사 소식','',
    ...values.filter(x=>x.day===day&&x.state==='회사 소식'&&x.signals.length).map(x=>'- [원문](<'+x.url+'>)  '+(x.added.length?'직전 조회 대비 추가 문구 '+x.added.join(', '):x.signals.join(', '))+'  게시일과 외주 여부 확인 필요'),
    '','## 추가로 읽은 회사 공지와 채용 페이지','',...values.filter(x=>x.day===day&&x.state==='회사 소식'&&!x.signals.length).map(x=>'- [공개 페이지](<'+x.url+'>)  외주 모집 근거 미확인'),
    '','## 확인 보류','',...values.filter(x=>x.day===day&&['미확인','제한 확인','마감','손익 보류','조건 보류','원문 보류'].includes(x.state)).map(x=>'- [원문](<'+x.url+'>)  '+x.state+(x.rate?.low?'  편당 하한 '+x.rate.low.toLocaleString('ko-KR')+'원':''))];
  save(file,JSON.stringify({day,rows:values})+'\n');
  save(path.join(dir,'발주경로.md'),md.join('\n')+'\n');
  return {leads:leads.length,checked,history:historical.size};
}
