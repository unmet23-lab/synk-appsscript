// 광고주 수주 발표는 조사 단서로만 쓴다. 지원·견적·계약 장부에 넣지 않는다.
import {plain} from './영상게시판.mjs';
import {DAY,key,publicUrl} from './선별.mjs';
import {officialPage} from './발주경로.mjs';

const topic=t=>/제작사|외주사|편집\s*업체/.test(t)&&/교체|재선정|추가\s*모집/.test(t)?'제작사 교체':
  /(?:영상|숏폼|소재|캠페인).{0,26}(?:증편|추가\s*제작|물량\s*(?:확대|증가)|제작\s*확대)/.test(t)?'소재 증편':
  /(?:광고|마케팅|SNS|소셜|디지털|캠페인).{0,28}(?:(?:대행사|협력사)(?:로)?\s*선정|수주|재계약|대행\s*계약\s*체결)|신규\s*광고주\s*영입/i.test(t)?'광고주 수주':'';
const omit=/공식\s*(?:광고\s*)?대행사|올해의\s*(?:광고\s*)?대행사|우수\s*(?:광고\s*)?대행사|인증\s*대행사|수상|인증|인재풀|모집\s*마감|재외주\s*(?:금지|불가)|협력회사\s*선정|프리미어\s*파트너|수주\s*(?:목표|실패)|입찰\s*공고|선정\s*(?:예정|계획)|채용/;
function allowed(url,c){
  if(!url||publicUrl(url)!==url)return false;
  const u=new URL(url);
  if(u.hostname.replace(/^www\./,'')!==c.host)return false;
  if(officialPage(url,c))return true;
  // 글 제목이 경로인 공개 소식. 다른 경로나 쿼리는 허용하지 않는다.
  try{return c.host==='e-ruda.net'&&u.protocol==='https:'&&!u.search&&!u.hash&&
    /^\/contents\/board-detail\/[가-힣A-Za-z0-9·…_\-]{1,135}-\d{1,8}$/.test(decodeURIComponent(u.pathname));}catch{return false;}
}
export function newsLinks(html,url,company,stats={}){
  const links=new Set();
  for(const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
    const title=plain(m[2]).slice(0,135);
    if(!topic(title)||omit.test(title))continue;
    stats.matched=(stats.matched||0)+1;
    let u;try{u=publicUrl(new URL(m[1].replaceAll('&amp;','&'),url).href)}catch{continue}
    if(u!==url&&allowed(u,company))links.add(u);else stats.skipped=(stats.skipped||0)+1;
    if(links.size>=2)break;
  }
  return [...links];
}
export function brief(html,url,c,day){
  if(!allowed(url,c))return;
  const article=html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]||html;
  const title=[...article.matchAll(/<(h[12]|strong)\b[^>]*>([\s\S]*?)<\/\1>/gi)]
    .find(m=>topic(plain(m[2]).slice(0,135)));
  if(!title)return;
  const headline=plain(title[2]),signal=topic(headline);
  if(omit.test(headline)||headline.length>160)return;
  const after=article.slice(title.index+title[0].length);
  const date=after.slice(0,550).match(/<(?:time\b|(?:span|em|p|div)\b[^>]*class=["'][^"']*\bdate\b)[^>]*>[^<]{0,15}?(20\d\d)[./-](\d\d)[./-](\d\d)/i)
    ||html.match(/(?:article:published_time["']\s+content=|["']datePublished["']\s*:\s*)["'](20\d\d)-(\d\d)-(\d\d)/i);
  if(!date)return;
  const posted=date.slice(1).join('-'),age=(Date.parse(day)-Date.parse(posted))/DAY;
  if(!Number.isInteger(age)||age<0||new Date(posted).toISOString().slice(0,10)!==posted)return;
  const body=plain(after.split(/<footer\b|<nav\b|관련 기사|이전글|다음글/i)[0]).slice(0,800);
  const recurring=/연간|향후\s*1년|매월|매주|정기|재계약|월\s*\d+\s*편/.test(headline+' '+body);
  if(signal==='광고주 수주'&&(/(?:공식|올해의|우수)\s*(?:광고\s*)?대행사/.test(body)||
    !/계약|수주|영입|캠페인|운영\s*대행|대행\s*업무/.test(headline+' '+body)))return;
  if(age>(recurring?60:14)||!topic(body)||topic(body)!==signal||
    !/영상|숏폼|릴스|쇼츠|크리에이티브.{0,10}제작|광고\s*소재/.test(body)||
    /재외주\s*(?:금지|불가)|계약\s*(?:취소|해지)|선정\s*취소|외주\s*불가/.test(body))return;
  const score=(signal==='제작사 교체'?4:signal==='소재 증편'?3:1)+(recurring?2:0)+(age<=3?2:0);
  return {url,name:c.name,host:c.host,posted,signal,recurring,score};
}
async function get(read,url){
  const d=await read(url,{시한:3500,전체시한:4200});
  if(!d?.됨||!d.형식?.includes('html')||publicUrl(d.끝주소)!==url||!d.글||/captcha|just a moment|access denied/i.test(plain(d.글).slice(0,90)))throw Error('원문 확인');
  return d.글;
}
export async function scanNews({day,hour,companies,rows=[],previous,read}){
  const state=previous?.day===day?structuredClone(previous):{day,sources:[],leads:[]};
  if(state.hour===hour)return state;
  state.hour=hour;
  const sites=new Map();
  for(const row of rows){
    const c=companies.find(x=>x.host===row.host);
    if(c&&row.channel==='공식 사이트'&&row.state==='회사 소식'&&allowed(row.url,c)&&
      /\/(?:[a-z-]*news|press|notice)(?:\/|\.php)?$/i.test(new URL(row.url).pathname))sites.set(row.url,c);
  }
  const queue=[...sites].filter(([url])=>!state.sources.some(x=>x.url===url)).slice(0,3);
  if(!queue.length)return state;
  const results=await Promise.all(queue.map(async([url,c])=>{
    const record={url,checked:0,failed:0};
    let links=[];
    try{
      const html=await get(read,url);
      links=newsLinks(html,url,c,record);
      if(!links.length)record.reason=record.skipped?'주소 재확인':plain(html).length<300?'목록 본문 부족':'수주 제목 미확인';
    }catch{record.failed++;record.reason='목록 읽기 실패'}
    const found=await Promise.all(links.map(async link=>{
      try{const html=await get(read,link);record.checked++;const result=brief(html,link,c,day);if(!result)record.ineligible=(record.ineligible||0)+1;return result}
      catch{record.failed++}
    }));
    return {record,found:found.filter(Boolean)};
  }));
  for(const {record,found} of results){
    state.sources.push(record);
    for(const row of found)if(!state.leads.some(x=>x.url===row.url))state.leads.push(row);
  }
  state.leads.sort((a,b)=>b.score-a.score||b.posted.localeCompare(a.posted));
  return state;
}
export function followLead(news,groups,companies){
  if(groups.filter(g=>g.follow).length>=2)return;
  return news?.leads.find(x=>!news.recent?.[key(x.url)]&&companies.some(c=>c.host===x.host&&c.name===x.name&&allowed(x.url,c))&&
    !groups.some(g=>g.follow===key(x.host)&&(g.ok||groups.filter(other=>other.follow===g.follow).length>=2)));
}
export function newsText(state,groups){
  if(!state?.sources?.length)return [];
  return ['','## 제작 수요를 먼저 확인할 회사','',
    '공식 소식 목록 '+state.sources.length+'곳, 상세 원문 '+state.sources.reduce((n,x)=>n+x.checked,0)+'건, 읽기 실패 '+state.sources.reduce((n,x)=>n+x.failed,0)+'건. 외주 모집과 금액은 아직 확인되지 않았습니다.',
    ...['목록 읽기 실패','주소 재확인','목록 본문 부족','수주 제목 미확인'].flatMap(reason=>{
      const sites=state.sources.filter(x=>x.reason===reason);
      return sites.length?[reason+' '+sites.length+'곳. '+sites.map(x=>new URL(x.url).hostname).join(', ')]:[];
    }),
    '상세 대조 후 날짜, 제작 범위 등 근거 부족 '+state.sources.reduce((n,x)=>n+(x.ineligible||0),0)+'건.',
    ...state.leads.map(x=>'- ['+x.name+'](<'+x.url+'>)  '+x.posted+'  '+x.signal+(x.recurring?'  정기 운영 단서':'')+
      (groups.some(g=>g.article===key(x.url)&&g.ok)?'  그록 후속 검색 응답 확인':state.recent?.[key(x.url)]?'  직전 검색 '+state.recent[key(x.url)]:'  추가 외주 공지 확인 필요'))];
}

