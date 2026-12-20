// 목록의 가격과 만료 표시는 읽는 순서에만 쓴다. 본문과 작성자 영역을 분리한다.
import {plain,boards,invalid} from './영상게시판.mjs';
import {key,publicUrl,DAY} from './선별.mjs';
import {buyerId} from './반복발주.mjs';

export const crew='https://www.filmmakers.co.kr/crewRecruitingPro';
const box=boards[1]+'?sca='+encodeURIComponent('편집');
const pages=['26079843','26079843/page/2','26079844','27853851'].map(v=>crew+'/category/'+v).concat(box,box+'&page=2');
const validDate=s=>Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
function links(html,film,day,history){
  const out=[];
  const re=film?/<a\b[^>]*href="\/crewRecruitingPro\/(\d+)(?:\?[^"]*)?"[^>]*>([\s\S]*?)<\/a>/gi:
    /<a\b[^>]*href="(?:https:\/\/creativebox\.kr)?\/recruit\/(\d+)(?:\?[^"]*)?"[^>]*>([\s\S]*?)<\/a>/gi;
  for(const m of html.matchAll(re)){
    const title=plain(m[2]);
    if(!/편집|영상|릴스|숏폼|쇼츠|후반|2D|모션|리사이|소재|색보정/i.test(title)||
      !/광고|기업|대행|외주|커머스|브랜드|장기|정기|제작사|프로덕션|릴스|숏폼|업체|협업|파트너|제품|소재/.test(title)||
      invalid.test(title.replace(/\[마감\]/g,'')))continue;
    const url=(film?crew:boards[1])+'/'+m[1];
    const after=m.index+m[0].length;
    const card=film?plain(html.slice(after,after+3700).split('onclick=')[0]):plain(html.slice(after,after+1700).split('bbs_prd_list_wrap')[0]);
    const due=card.match(/마감\s*(\d{4}-\d\d-\d\d)/)?.[1];
    const date=film?plain(html.slice(Math.max(0,m.index-350),m.index)).match(/(\d{4}-\d\d-\d\d)\s+\d\d:\d\d/)?.[1]:'';
    if(date&&(date>day||Date.parse(day)-Date.parse(date)>30*DAY))continue;
    const buyer=buyerId(film?card.match(/제작\s+(.{1,40}?)\s+제목/)?.[1]:card.split(/\s+(?:기타|재택|프리랜서|건별)/)[0]);
    const stamp=key(title+card.split(/마감\s*\d{4}-/)[0]+due);
    const prev=history.find(h=>h.url===url);
    if(prev?.stamp===stamp&&Date.parse(day)-Date.parse(prev.day)<(prev.status==='마감'?14:3)*DAY)continue;
    const closed=!!due&&due<=day;
    const score=Number(/시급|월급|알바/.test(title+card))*(-5)+Number(/대행사|프로덕션|업체|협업|파트너/.test(title))*7+Number(/외주|장기|정기/.test(title+card))*4+
      Number(/광고|브랜드|커머스/.test(title))*2+Number(/(?:건|작품|편)당\s*(?:최저\s*)?(?:[3-9]\d|\d{3,})만/.test(card))*3+
      Number(!!buyer&&history.some(h=>h.buyer===buyer))*6-Number(closed)*5-Number(!!prev&&prev.stamp===stamp)*4+Number(/정기계약/.test(card))*3-Number(!film&&/건별\s*\d{4,5}\b/.test(card))*5;
    out.push({url,stamp,score,date,closed});
  }
  return out;
}
export async function specialist(read,day,history,errors){
  const all=await Promise.all(pages.map(async site=>{
    try{
      const d=await read(site,{전체시한:10000,시한:7500});
      if(d?.됨&&d.형식?.includes('html')&&new URL(d.끝주소).href===site)return links(d.글,site.startsWith(crew),day,history);
    }catch{}
    errors.push(new URL(site).hostname+' 전문 목록 미확인');
    return [];
  }));
  return all.flat().sort((a,b)=>b.score-a.score||(b.date||'').localeCompare(a.date||''));
}

export function crewPost(url,doc,day){
  if(!url.startsWith(crew+'/')||!/^\d+$/.test(url.slice(crew.length+1))||!doc?.됨||
    !doc.형식?.includes('html')||publicUrl(doc.끝주소)!==url)return null;
  const id=url.split('/').pop(),html=doc.글;
  const start=html.indexOf('<!--BeforeDocument('+id+','),end=html.indexOf('<!--AfterDocument('+id+',');
  const title=html.slice(0,start).match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  if(!title||start<0||end<=start)return null;
  const header=plain(html.slice(title.index+title[0].length,start));
  const date=header.match(/(\d{4}\.\d\d\.\d\d)\s+\d\d:\d\d/)?.[1]?.replaceAll('.','-');
  if(!validDate(date)||date>day||Date.parse(day)-Date.parse(date)>30*DAY)return null;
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
  const body=evidence+' '+description+' 페이 '+fee;
  const closed=/마감되어 블라인드|이미 마감된|오늘 마감|D-DAY/i.test(header)||/이미 마감된 구인글|모집이 종료되었/.test(description)||!!deadline&&deadline<=day;
  return {date,deadline,evidence,body,org,closed};
}
