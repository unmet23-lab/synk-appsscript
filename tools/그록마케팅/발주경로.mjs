// 국내 대행사 외주 파트너 모집은 개별 발주와 분리한다. 원문과 개인 연락처는 저장하지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import {DAY,key,publicUrl} from './선별.mjs';
import {plain,agencyBuyer} from './영상게시판.mjs';
import {postSite,postBody} from './공개외주글.mjs';
import {observe} from './반복발주.mjs';
const lookup=f=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,'')):null;
export const partnerSite=u=>typeof u==='string'&&(
  /^https:\/\/(?:[a-z0-9-]+\.career\.greetinghr\.com\/(?:ko|en)\/o\/\d+|[a-z0-9-]+\.ninehire\.site\/job_posting\/[a-zA-Z0-9_-]{3,80}|zighang\.com\/recruitment\/[a-f0-9-]{36}|(?:www\.|recruit\.)?wanted\.co\.kr\/wd\/\d+)\/?$/.test(u)||
  /^https:\/\/(?:www\.saramin\.co\.kr\/zf_user\/jobs\/view|m\.saramin\.co\.kr\/job-search\/view)\?rec_idx=\d+$/.test(u));
// 명부와 별도로 확인한 상시 등록처만 연결한다. 임의의 하위 도메인을 회사로 간주하지 않는다.
export const publishers=[{name:'하이브랩',host:'hivelab.co.kr',alias:key('하이브랩'),url:'https://www.hivelab.co.kr/ko/news'}];
export const registrations=[
  {host:'mobidays.com',name:'모비데이즈',url:'https://recruit.mobidays.com/freelancer'},
  {host:'mmjgroup.kr',name:'엠엠제이그룹',url:'https://mmjgroup.kr/partner/'}
];
function registrationFor(url){
  const u=new URL(url);
  return registrations.find(r=>{
    const target=new URL(r.url);
    return u.protocol==='https:'&&u.hostname.replace(/^www\./,'')===target.hostname&&
      u.pathname.replace(/\/+$/,'')===target.pathname.replace(/\/+$/,'');
  });
}
export function recruitmentUrl(url){
  if(!url||!URL.canParse(url))return url;
  const site=registrationFor(url);
  if(!site)return url;
  const u=new URL(url);
  return !u.search&&!u.port&&!u.username&&!u.password?site.url:url;
}
export function officialPage(url,company){
  if(!company?.host||!officialLink(url))return false;
  return new URL(url).hostname.replace(/^www\./,'')===company.host||
    registrations.some(r=>r.host===company.host&&r.url===recruitmentUrl(url));
}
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
  const closed=/\[(?:모집|섭외|구인)?\s*(?:완료|마감|종료)\]|마감된 의뢰|섭외\s*완료|접수.{0,4}종료|마감된|마감되었|모집 종료|채용이 종료|지원 마감되었습니다|공고가 종료|(?:모집|채용)\s*마감(?=\s*(?:$|[.!。)]|되었습니다|됐습니다|합니다|하였습니다|[:：]\s*[가-힣]))|모집\s*\(마감\)|(?:협력사|파트너사|제작사|업체)\s*(?:\d+\s*(?:팀|곳|개사))?(?:이|가)?\s*선정(?:되었|됐|을 마쳤|이 완료)/.test(t)||
    /(?:모집|공고|접수|구인)\s*\(\s*마감\s*\)/.test(t.slice(0,180));
  const eligible=/(?:영상|숏폼|릴스|쇼츠)/.test(t)&&/편집|제작/.test(t)&&/외주|프리랜서|협력사 모집|제작 파트너/.test(t);
  const staff=/정규직|아르바이트|근무시간|시급|월급|연봉|주 5일|인턴 모집/.test(t);
  const state=closed?'마감':risk||staff?'제한 확인':!eligible||!open?'원문 보류':pool?'인재풀':agency?'대행사 조건 확인':'발주 주체 확인';
  return {agency,repeat,state,scope:/기획|성과 모니터링|성과 분석|리포트/.test(t)?'기획과 성과 보고 별도 확인':'편집 범위 확인'};
}
// 시작일을 종료일로 쓰지 않는다. 연도가 생략된 종료일은 같은 해부터 대조한다.
export function closingDate(body){
  body=body.replace(/(20\d\d)\s*년\s*(\d\d?)\s*월\s*(\d\d?)\s*일/g,'$1.$2.$3');
  const end=/(?:마감(?:일|기한)?|접수\s*기간|모집\s*기간)\s*[:：]?\s*(?:[~～〜]\s*)?(20\d\d)[.\-\/]\s*(\d\d?)[.\-\/]\s*(\d\d?)(?!\d)([^。;\n]{0,50})/.exec(body);
  if(!end)return '';
  function date(y,m,d){
    const iso=y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0');
    return Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().slice(0,10)===iso?iso:null;
  }
  const first=date(end[1],end[2],end[3]);
  if(!first)return null;
  const tail=end[4].replace(/^\s*\.?\s*(?:\([월화수목금토일](?:요일)?\))?\s*(?:\d{1,2}:\d\d\s*)?/,'');
  const separator=tail.match(/^(?:[~～〜–—-]|부터)\s*/);
  if(!separator&&(/^(?:까지|마감)/.test(tail)||/[~～〜]/.test(end[0].split(end[1])[0])))return first;
  if(!separator)return /(?:접수|모집)\s*기간/.test(end[0].slice(0,5))?null:first;
  const last=tail.slice(separator[0].length).match(/^(?:(20\d\d)[.\-\/]\s*)?(\d\d?)[.\-\/]\s*(\d\d?)(?!\d)/);
  if(!last)return null;
  const y=last[1]||String(Number(end[1])+Number(Number(last[2])<Number(end[2])));
  const result=date(y,last[2],last[3]);
  return result&&result>=first?result:null;
}
// 회사 목록과 프로젝트 상세를 구별한다. 회사 소개나 다른 글의 지원 버튼을 합쳐서 발주로 만들지 않는다.
export function classifyRoute(url,body,company,day){
  const p=prospect(body),official=!!company?.host&&!postSite(url)&&!partnerSite(url)&&officialPage(url,company);
  const row={...p,channel:postSite(url)||(partnerSite(url)?'채용 포털':official?'공식 사이트':'공개 게시글')};
  if(!partnerSite(url)){
    const ad=/광고\s*대행사|마케팅\s*대행사|디지털\s*대행사|광고\s*회사|마케팅\s*에이전시/;
    const call=/(?:영상|숏폼|쇼츠|릴스).{0,20}(?:편집자|편집해|제작해|편집 가능).{0,25}(?:찾|구해|구합|구인|모셔|모집|분(?:\s|$))|(?:외주|프리랜서|제작\s*파트너|협력사|실행사).{0,70}(?:모집|구합|찾습|구인|급구|의뢰|지원\s*방법|신청|접수)|(?:모집|찾습니다|구합니다).{0,50}(?:외주|프리랜서|제작\s*파트너|협력사)/;
    const buyer=(official||ad.test(body)&&agencyBuyer(body))&&!/(?:대행사|에이전시)(?:를|을)?\s*(?:구합|찾|모집|교체|선정)|대행사(?:가|는)?\s*아닌|광고주가 직접/.test(body);
    const offer=/(?:영상|숏폼|릴스|쇼츠).{0,32}(?:편집|제작)|(?:편집|제작).{0,32}(?:영상|숏폼|릴스|쇼츠)/;
    const local=[...body.matchAll(new RegExp(call,'g'))].some(m=>{
      const section=body.slice(Math.max(0,m.index-160),m.index+300);
      return offer.test(section)&&/(?:제안하기|제안서\s*제출|지원\s*방법|접수\s*방법|지원하기|지원서\s*작성|신청하기|접수하기|포트폴리오.{0,24}(?:보내|제출|접수|전달)|(?:메일|이메일|DM|디엠)(?:로|을)?\s*(?:지원|신청|접수|주세요|부탁|연락|보내))/i.test(section);
    });
    const selling=/편집.{0,12}해\s*드립니다|제작해\s*드립니다|외주\s*(?:받습니다|맡겨)|(?:영상|편집)\s*외주\s*가능합니다|편집\s*(?:업무|작업)?\s*제외/.test(body);
    if(!official&&p.state==='마감')row.state='마감';
    else if(!local||selling)row.state=official?'회사 소식':'원문 보류';
    else if(!['마감','제한 확인','인재풀'].includes(p.state)){
      if(/인재\s*풀|파트너\s*풀|협력사\s*풀|프로젝트\s*발생\s*시|사전\s*등록/.test(body))row.state='인재풀';
      else {
        row.agency=buyer;
        row.state=buyer?'대행사 조건 확인':'발주 주체 확인';
      }
    }
  }
  // 모음 페이지의 다른 직종, 하단 공고를 편집 발주로 오인하지 않는다.
  const registration=registrationFor(url);
  if(registration){
    const video=/영상\s*(?:디자이너|제작|파트너)/.test(body)&&/숏폼|영상\s*편집|광고\s*영상/.test(body);
    const intake=/지원하기|신청하기|지원서|지원\s*방법|필수\s*제출/.test(body)&&/프리랜서|파트너\s*등록/.test(body);
    const conditions=prospect(body.replace(/근무시간,\s*처우 등은 협의 예정/g,''));
    row.state=['마감','제한 확인'].includes(conditions.state)?conditions.state:
      official&&video&&intake&&!/외주\s*받습니다|제작해\s*드립니다/.test(body)?'인재풀':'원문 보류';
    const end=closingDate(body);
    if(end&&end<day)row.state='마감';
    else if(end===null&&row.state==='인재풀')row.state='원문 보류';
    if(end)row.deadline=end;
    row.agency=false;
    row.repeat=false;
    return row;
  }
  const deadline=closingDate(body);
  if(deadline&&row.state!=='회사 소식'){
    row.deadline=deadline;
    if(deadline<day)row.state='마감';
  }else if(deadline===null&&row.state!=='회사 소식'&&row.state!=='마감')row.state='원문 보류';
  if(['대행사 조건 확인','발주 주체 확인'].includes(row.state)){
    const offer=observe({url,body,date:day,evidence:'공개 외주 원문',agency:row.agency},[]);
    row.rate=offer.rate;
    if(offer.status!=='검증 대기')row.state=offer.status==='손익 보류'?'손익 보류':'조건 보류';
  }
  return row;
}
export function sourceLinks(html,home,company,detail=false){
  const links=new Map();
  for(const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
    const label=plain(m[2]),direct=/협력사|외주|영상\s*(?:편집|제작|디자이너)|숏폼|프리랜서|제작\s*파트너|파트너\s*(?:등록|모집)|채용공고 보기/.test(label);
    if(!direct&&(detail||!/협력|협업|파트너|채용|모집|소식|뉴스|공지|공고|partner|career|recruit|news|notice/i.test(m[1]+' '+label)))continue;
    let u;try{u=new URL(m[1].replaceAll('&amp;','&'),home);}catch{continue;}
    const url=recruitmentUrl(publicUrl(u.href));
    if(!url||url===home||!/^https:\/\//.test(url))continue;
    if(partnerSite(url)){links.set(url,Number(direct)+1);continue;}
    if(!officialPage(url,company))continue;
    if(registrationFor(url)||direct||/(?:partner|career|recruit|news|notice|jobs)/i.test(u.pathname))links.set(url,direct?3:0);
  }
  return [...links].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([url])=>url);
}
function officialLink(url){
  const u=new URL(url);
  return /^\/[a-zA-Z0-9_./-]{1,130}$/.test(u.pathname)&&
    !/(?:^|\/)(?:apply|login|logout|auth|join|signup|write|submit|remove|download|admin|legal-notice|ir-notice)(?:[./_-]|$)/i.test(u.pathname)&&
    [...u.searchParams].every(([k,v])=>/^(?:id|idx|no|seq|post|articleNo|nttId|wr_id)$/.test(k)?/^\d{1,15}$/.test(v):
      /^(?:boardId|bbsId|bo_table)$/.test(k)?/^[\w-]{1,30}$/.test(v):k==='mode'&&v==='view');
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
  // 이전에 다른 표기로 저장된 모집처는 기존 주소와 장부 키를 유지한다.
  const legacy=new Map();
  for(const u of rows.keys()){
    const normal=recruitmentUrl(u);
    if(normal!==u&&!rows.has(normal)&&!legacy.has(normal))legacy.set(normal,u);
  }
  const todo=new Map();
  const companies=[...data.companies,...publishers];
  function add(url,org){
    url=recruitmentUrl(url);
    if(!url||publicUrl(url)!==url||todo.has(url))return;
    if(!partnerSite(url)&&!postSite(url)&&!(officialPage(url,org)&&(companies.some(x=>x.host===org.host)||registrations.some(x=>x.host===org.host&&x.url===url))))return;
    todo.set(legacy.get(url)||url,org);
  }
  const additions=lookup(path.join(dir,'공개공고보강.json'))||[];
  for(const site of registrations){
    const org=data.companies.find(c=>c.host===site.host);
    if(org||additions.some(u=>recruitmentUrl(publicUrl(u))===site.url))add(site.url,org||site);
  }
  for(const s of seeds)if(partnerSite(s.url))add(s.url,s);
  for(const u of additions)if(partnerSite(u))add(u);
  for(const g of [...data.groups].reverse())for(const h of g.found||[])if(postSite(h.url))add(h.url);
  for(const r of rows.values())if(r.host&&r.channel==='공식 사이트'&&r.day===day){
    const company=data.companies.find(x=>x.host===r.host);
    if(company)for(const u of r.links||[])add(u,company);
  }
  for(const g of [...data.groups].reverse()){
    for(const h of g.found||[])add(h.url,companies.find(c=>c.alias===h.alias));
    for(const v of g.visits||[])for(const u of v.links||[])add(u,data.companies.find(c=>c.alias===v.alias));
  }
  for(const r of rows.values())if(r.state!=='마감')add(r.url,companies.find(c=>officialPage(r.url,c)));
  const pending=[...todo].filter(([u])=>{
    const r=rows.get(u);
    return r?.day!==day||r.state==='미확인'&&(r.tries||1)<2&&hour>r.hour;
  }).slice(0,10);
  const checked=pending.length;
  async function worker(){
    while(pending.length){
      const [url,org]=pending.shift(),prev=rows.get(url);
      const row={url,day,hour,tries:prev?.day===day?(prev.tries||1)+1:1,wasLead:!!prev?.wasLead||['인재풀','대행사 조건 확인'].includes(prev?.state),first:prev?.first||day,state:'미확인',signals:[],added:[],id:key(url)};
      // 마감 뒤 증빙이 들어와도 실제로 프로젝트 모집을 확인한 날만 인정한다.
      const days=new Set(Array.isArray(prev?.projectDays)?prev.projectDays:[]);
      if(prev?.state==='대행사 조건 확인')days.add(prev.day);
      row.projectDays=[...days].slice(-30);
      try{
        const d=await read(recruitmentUrl(url),{시한:5000,전체시한:6800});
        if(!d?.됨||!d.형식?.includes('html')||recruitmentUrl(publicUrl(d.끝주소))!==recruitmentUrl(url))throw Error();
        let t=plain(d.글).split(/추천 채용공고|다른 채용공고|비슷한 포지션|비슷한 공고|, 같 이 보 면 좋 은/)[0];
        if(url.includes('saramin.co.kr/')&&t.includes('핵심 정보'))t=t.slice(Math.max(0,t.indexOf('핵심 정보')-110)).split('기업정보')[0].split('커뮤니티 닫기').at(-1);
        if(url.startsWith('https://zighang.com/'))t=t.split('마감기한')[0];
        const site=postSite(url),post=site&&postBody(url,d.글,day);
        if(site&&!post)throw Error();
        if(post){t=post.text;row.posted=post.date;}
        if(t.length<(site?22:45)||/access denied|captcha|just a moment/i.test(t))throw Error();
        if(org&&nameOK(org.name)&&cleanName(t).includes(cleanName(org.name)))row.name=org.name;
        row.signals=demand(t);
        if(prev?.stamp)row.added=row.signals.filter(x=>!prev.signals.includes(x));
        Object.assign(row,classifyRoute(url,t,org,day));
        if(post?.old&&row.state!=='마감')row.state='원문 보류';
        if(row.channel==='공식 사이트'){
          row.host=org.host;
          row.links=sourceLinks(d.글,url,org,true);
        }
        row.stamp=key(t);
      }catch{
        // 전회 근거는 보관하되 오늘 확인하기 전에는 지원 후보로 쓰지 않는다.
        rows.set(url,{...prev,url,day,hour,projectDays:row.projectDays,tries:row.tries,first:row.first,id:row.id,wasLead:row.wasLead,state:'미확인',channel:postSite(url)||prev?.channel,signals:prev?.signals||[],added:[]});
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
    '','## 원문 검증이 필요한 공개 글','',
    ...values.filter(x=>x.day===day&&postSite(x.url)).map(x=>'- ['+postSite(x.url)+'](<'+x.url+'>)  '+x.state+(x.posted?'  게시 '+x.posted:'  게시일 미확인')),
    '','## 확인 보류','',...values.filter(x=>x.day===day&&['미확인','제한 확인','마감','손익 보류','조건 보류','원문 보류'].includes(x.state)).map(x=>'- [원문](<'+x.url+'>)  '+x.state+(x.rate?.low?'  편당 하한 '+x.rate.low.toLocaleString('ko-KR')+'원':''))];
  save(file,JSON.stringify({day,rows:values})+'\n');
  save(path.join(dir,'발주경로.md'),md.join('\n')+'\n');
  return {leads:leads.length,checked,history:historical.size};
}
