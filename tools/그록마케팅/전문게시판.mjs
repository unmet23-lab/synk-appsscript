// 목록의 가격과 만료 표시는 읽는 순서에만 쓴다. 본문과 작성자 영역을 분리한다.
import {plain,boards,invalid} from './영상게시판.mjs';
import {key,publicUrl,DAY} from './선별.mjs';
import {buyerStats} from './발주처이력.mjs';
import {buyerId} from './반복발주.mjs';

export const crew='https://www.filmmakers.co.kr/crewRecruitingPro';
const box=boards[1]+'?sca='+encodeURIComponent('편집');
const pages=['26079823','26079843','26079843/page/2','26079843/page/3','26079844','27853851','27853851/page/2'].map(v=>crew+'/category/'+v).concat(box,box+'&page=2',box+'&page=3');
const validDate=s=>Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export function urgency(day,due){
  if(!due||!validDate(due))return 0;
  return due===day?2:Date.parse(due)-Date.parse(day)===DAY?1:0;
}
// 목록의 금액은 순서에만 반영한다. 표시된 상한이나 묶음 총액을 단가로 간주하지 않는다.
export function hints(title,card,day,due){
  const words=title+' '+card;
  const m=words.match(/(?:건당|건별|편당|작품당|회차당)\s*(?:최저\s*)?([\d,]+(?:\.\d+)?)\s*(만|천)?\s*원?(?:\s*[~～〜-]\s*[\d,]+(?:\.\d+)?\s*(만|천)?)?/);
  const unit=m?.[2]||m?.[3];
  const value=m?Number(m[1].replaceAll(',',''))*(unit==='만'?10000:unit==='천'?1000:1):0;
  const high=value>=300000&&!/월급|시급|총액|묶음|수정 무제한|상한|이하|미만|최대/.test(words);
  const employment=/시급|월급|알바|정규직/.test(words.replace(/(?:정규직|시급)이\s*아닌/g,''));
  const mixed=/분당|[0-9]개\s*분야|본편.{0,30}(?:숏폼|쇼츠)|(?:숏폼|쇼츠).{0,30}본편/.test(words)||(words.match(/(?:건당|건별|편당|작품당|회차당)\s*(?:최저\s*)?\d/g)||[]).length>1;
  const repeatCut=/(?:월|매달)\s*(?:고정|최소|평균)?\s*\d+\s*(?:편|건|개)|정기|장기/.test(words)&&/템플릿|리사이[즈징]|단순 변형|훅 변형/.test(words);
  // 건당 유료 시험과 월 고정 전환은 두 계약일 수 있다. 본문에서 확정 물량과 원가를 다시 확인한다.
  const trial=/유(?:료|상)\s*(?:테스트|시범|파일럿)|건당\s*테스트/.test(words)&&
    /월\s*(?:고정|계약|최소|\d+\s*편)|정기\s*(?:계약|발주)/.test(words)&&
    (!value||value>=100000)&&!/무급|(?:무상|무료)\s*(?:테스트|시범|편집|파일럿)/.test(words);
  const low=employment||value>0&&value<130000&&!mixed&&!repeatCut&&!trial;
  const fast=urgency(day,due);
  const recurring=trial||repeatCut||/정기|매월|매주|장기|지속|월\s*\d+편|반복|꾸준/.test(words);
  const agency=/광고\s*대행|에이전시|프로덕션|후반작업|외주 업체|광고주|커머스 광고/.test(words);
  return {high,low,mixed,fast,recurring,agency,due:due||'',bonus:low?-25:(high?10:0)+fast*(high?14:4)+3*Number(agency)+2*Number(recurring)};
}
export const stable=s=>s.replace(/D-(?:\d+|DAY)|오늘\s*마감|조회\s*[\d,]+/gi,'').replace(/\s+/g,' ').trim();
function links(html,film,day,history,full){
  const out=[];
  const re=film?/<a\b[^>]*href="\/crewRecruitingPro\/(\d+)(?:\?[^"]*)?"[^>]*>([\s\S]*?)<\/a>/gi:
    /<a\b[^>]*href="(?:https:\/\/creativebox\.kr)?\/recruit\/(\d+)(?:\?[^"]*)?"[^>]*>([\s\S]*?)<\/a>/gi;
  for(const m of html.matchAll(re)){
    const title=plain(m[2]);
    if(!/제작팀|유튜브|편집|영상|릴스|숏폼|쇼츠|후반|2D|모션|리사이|소재|색보정/i.test(title)||
      !/광고|기업|대행|외주|커머스|브랜드|장기|정기|제작사|프로덕션|릴스|숏폼|업체|협업|파트너|제품|소재|월\s*\d+편|건별|유료 테스트|인터뷰|병의원|정보성|원본 제공|편집자|편집 가능|변형|리사이징|월 정산/.test(title)||
      invalid.test(title.replace(/\[마감\]/g,'')))continue;
    const url=(film?crew:boards[1])+'/'+m[1];
    const after=m.index+m[0].length;
    const card=film?plain(html.slice(after,after+3700).split('onclick=')[0]):plain(html.slice(after,after+1700).split('bbs_prd_list_wrap')[0]);
    const before=plain(html.slice(Math.max(0,m.index-610),m.index));
    const due=film?card.match(/마감\s*(\d{4}-\d\d-\d\d)/)?.[1]:before.match(/~\s*(\d{4}-\d\d-\d\d)\s*$/)?.[1];
    const posted=film&&!/마감\s+20\d\d-\d\d-\d\d\s+\d\d:\d\d$/.test(before)?before.match(/(\d{4}-\d\d-\d\d)\s+(\d\d:\d\d)$/):null;
    const date=posted?.[1]||'';
    const postedAt=posted?Date.parse(date+'T'+posted[2]+':00+09:00'):null;
    if(date&&(date>day||Date.parse(day)-Date.parse(date)>30*DAY))continue;
    const org=film?card.match(/제작\s+(.{1,40}?)\s+제목/)?.[1]:card.split(/\s+(?:기타|재택|프리랜서|건별)/)[0];
    const buyer=buyerId(org,true);
    const stamp=key(stable(title)+stable(card.split(/마감\s*\d{4}-/)[0].replace(/신규|인기/g,''))+due);
    const hint=hints(title,card,day,due);
    const explore=/인터뷰|병의원|정보성|원본 제공|편집자|편집 가능|변형|리사이징|월 정산/.test(title);
    const prev=history.find(h=>h.url===url);
    if(!full&&prev?.stamp===stamp&&Date.parse(day)-Date.parse(prev.day)<(prev.status==='마감'?14:3)*DAY)continue;
    const closed=invalid.test(title)||!!due&&due<day||/(?:^| )마감\s+20\d\d-\d\d-\d\d\s+\d\d:\d\d$/.test(before);
    const prior=buyer?history.filter(h=>h.buyer===buyer&&h.url!==url&&!['제외','재게시 확인','협업 후보','원문 조건 미충족'].includes(h.status)&&(!date||h.date<date)):[];
    const known=prior.length>0&&!/재공고|재모집|끌올|재게시/.test(title);
    const track=known?buyerStats(prior,day)[0]:null;
    const inWindow=track?.watch&&Math.abs(Date.parse(day)-Date.parse(track.watch))<=2*DAY;
    const score=Number(/시급|월급|알바/.test(title+card))*(-5)+Number(/대행사|프로덕션|업체|협업|파트너/.test(title))*7+Number(/외주|장기|정기/.test(title+card))*4+
      Number(/광고|브랜드|커머스/.test(title))*2+Number(/(?:건|작품|편)당\s*(?:최저\s*)?(?:[3-9]\d|\d{3,})만/.test(card))*3+
      Number(known)*6+(inWindow?3:0)+(track?.score||0)-Number(closed)*5-Number(!!prev&&prev.stamp===stamp)*4+Number(/정기계약/.test(card))*3-Number(!film&&/건별\s*\d{4,5}\b/.test(card))*5;
    out.push({url,stamp,score:score+hint.bonus,date,postedAt,closed,...hint,explore,known,priorAgency:!!track?.agency,priorCount:track?.unique.length||0});
  }
  return out;
}
export async function specialist(read,day,history,errors,full=false){
  const all=await Promise.all(pages.map(async site=>{
    try{
      const d=await read(site,{전체시한:10000,시한:7500});
      if(d?.됨&&d.형식?.includes('html')&&new URL(d.끝주소).href===site)return links(d.글,site.startsWith(crew),day,history,full);
    }catch{}
    errors.push(new URL(site).hostname+' 전문 목록 미확인');
    return [];
  }));
  return all.flat().sort((a,b)=>b.score-a.score||(b.date||'').localeCompare(a.date||''));
}

export function crewPost(url,doc,day,{archive=false}={}){
  if(!url.startsWith(crew+'/')||!/^\d+$/.test(url.slice(crew.length+1))||!doc?.됨||
    !doc.형식?.includes('html')||publicUrl(doc.끝주소)!==url)return null;
  const id=url.split('/').pop(),html=doc.글;
  const start=html.indexOf('<!--BeforeDocument('+id+','),end=html.indexOf('<!--AfterDocument('+id+',');
  const title=html.slice(0,start).match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if(!title||start<0||end<=start)return null;
  const header=plain(html.slice(title.index+title[0].length,start));
  const date=header.match(/(\d{4}\.\d\d\.\d\d)\s+\d\d:\d\d/)?.[1]?.replaceAll('.','-');
  if(!validDate(date)||date>day||Date.parse(day)-Date.parse(date)>(archive?180:30)*DAY)return null;
  const due=header.match(/모집 마감일\s*~?\s*(?:(\d{4})년\s*)?(\d{1,2})월\s*(\d{1,2})일(?:\s*\(.\))?(?:\s*D-(\d+))?/);
  let deadline='';
  if(due){
    const md='-'+due[2].padStart(2,'0')+'-'+due[3].padStart(2,'0');
    const year=Number(date.slice(0,4));
    const s=(due[1]||year+Number(year+md<date))+md;
    if(validDate(s)&&(due[4]!=null?(Date.parse(s)-Date.parse(day))===Number(due[4])*DAY:s<=day||!!due[1]))deadline=s;
  }
  const fee=header.match(/페이\s+(.{1,50}?)\s+계약서 작성/)?.[1]||'';
  const org=header.match(/제작\s+(.{1,40}?)\s+(?:감독|담당자|인증내역)/)?.[1];
  const evidence=plain(title[1]);
  const description=plain(html.slice(start,end)).replace(/채용은 적합한 분을 선정하면 조기 마감할 수 있습니다\.?/g,'');
  if(!description)return null;
  const action=plain(html.slice(end,end+12500)).split(/목록|댓글/)[0];
  const direct=/^이 프로젝트에 참여하고 싶으신가요\? 로그인 후 바로지원(?: |$)/.test(action);
  const body=evidence+' '+description+' 페이 '+fee+(direct?' 지원 방법 로그인 후 바로지원':'');
  const closed=/\[전체\s*마감\]/.test(evidence)||/추가\s*지원.{0,10}받지\s*않/.test(description)||/마감되어 블라인드|이미 마감된/i.test(header)||/이미 마감된 구인글|모집이 종료되었/.test(description)||!!deadline&&deadline<day;
  if(!closed&&!deadline&&/오늘 마감|D-DAY/i.test(header))deadline=day;
  return {date,deadline,evidence,body,org,closed};
}
