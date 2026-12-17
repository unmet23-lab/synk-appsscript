'use strict';
// Public list only. The request never includes a customer search term, account or token.
const {createPageFetcher}=require('./office-page-fetch.cjs');
const {clean,kstDay,fail,hasSecret}=require('./solio-design-common.cjs');
const prefix='https://www.bizinfo.go.kr/sii/siia/selectSIIA200';
const sourceIdOk=id=>typeof id==='string' && /^PBLN_\d{15}$/.test(id);
function detail(id){
  if(!sourceIdOk(id))throw fail('VALUE');
  return prefix+'Detail.do?pblancId='+id;
}
function calendar(s){
  return typeof s==='string' && /^20\d\d-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
}
function label(s){
  const text=s.replace(/<[^>]*>/g,' ').replace(/&(amp|lt|gt|nbsp|quot|apos|#\d{1,8}|#x[\da-f]{1,6});/gi,(_,key)=>{
    if(key[0]!=='#')return {amp:'&',lt:'<',gt:'>',nbsp:' ',quot:'"',apos:"'"}[key.toLowerCase()];
    const cp=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
    return cp>0&&cp<=0x10ffff&&!(cp>=0xd800&&cp<=0xdfff)?String.fromCodePoint(cp):' ';
  });
  return clean(text.replace(/[\p{Cf}\p{Zl}\p{Zp}]/gu,'').replace(/\p{Cc}/gu,' '),240);
}
function parseNotices(html){
  const rows=[];
  for(const raw of String(html).split(/<tr\b[^>]*>/i).slice(1,301)){
    const row=raw.split(/<\/tr\s*>/i,1)[0];
    if(row.length>12000)continue;
    const cols=[...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td\s*>/gi)].map(x=>x[1]);
    if(cols.length<5)continue;
    const a=cols[2].match(/<a\b[^>]*\bhref\s*=\s*["']\/sii\/siia\/selectSIIA200Detail\.do\?([^"']+)["'][^>]*>([\s\S]*?)<\/a\s*>/i);
    if(!a)continue;
    const keys=new URLSearchParams(a[1].replaceAll('&amp;','&')).getAll('pblancId');
    if(keys.length!==1||!sourceIdOk(keys[0]))continue;
    const title=label(a[2]),period=label(cols[3]),category=label(cols[1]);
    if(!title||title.length>160||period.length>90||hasSecret(title+period))continue;
    const range=period.match(/^(\d{4}-\d\d-\d\d)\s*~\s*(\d{4}-\d\d-\d\d)$/);
    const deadline=range&&calendar(range[1])&&calendar(range[2])&&range[1]<=range[2]?range[2]:'';
    rows.push({sourceId:keys[0],title,category,deadline,period});
  }
  return rows;
}
function ranks(rows,profile,keywords,today){
  const tokens=s=>[...new Set(s.normalize('NFC').toLowerCase().match(/[가-힣a-z0-9]{2,30}/g)||[])].slice(0,32);
  const explicit=tokens(keywords);
  const own=tokens([profile.industry,profile.product,profile.target].join(' ')).filter(k=>!explicit.includes(k));
  return rows.filter(row=>!row.deadline||row.deadline>=today).map(({category,...row})=>{
    const target=(row.title+' '+category).normalize('NFC').toLowerCase();
    const hits=explicit.filter(k=>target.includes(k)), related=own.filter(k=>target.includes(k));
    const reason=hits.length+related.length?'일치한 단어  '+hits.concat(related).slice(0,4).join(', '):'최근 공고, 일치하는 단어 없음';
    return {...row,reason,score:hits.length*50+related.length};
  }).sort((a,b)=>b.score-a.score||(a.deadline||'z').localeCompare(b.deadline||'z'))
    .slice(0,10).map(({score,...row})=>row);
}
function makeFeed({reader,now=Date.now}={}){
  let cache=null,inFlight=null;
  async function load(){
    const input=reader||createPageFetcher().newRun();
    const seen=new Map(),signal=AbortSignal.timeout(13500);
    let pages=0;
    for(let page=1;page<=3;page++){
      const url=prefix+'View.do?cpage='+page+'&schEndAt=N';
      try{
        const res=await input.read(url,{signal});
        if(res.status!=='ok'||res.finalUrl!==url||res.text.length>3000000)break;
        const rows=parseNotices(res.text);
        if(!rows.length)break;
        for(const row of rows)if(!seen.has(row.sourceId))seen.set(row.sourceId,row);
        pages++;
      }catch{break}
    }
    if(!seen.size)throw fail('NETWORK');
    cache={rows:[...seen.values()],at:now(),pages};
    return cache;
  }
  return async (profile,keywords)=>{
    if(!cache||cache.at>now()||now()-cache.at>=(cache.pages===3?900000:60000)){
      inFlight??=load().finally(()=>{inFlight=null});
      await inFlight;
    }
    const local=new Date(cache.at+32400000).toISOString().slice(0,16).replace('T',' ');
    return {asOf:local+' (한국 시간)',total:cache.rows.length,source:'기업마당 최근 '+cache.pages+'쪽',
      rows:ranks(cache.rows,profile,keywords,kstDay(now()))};
  };
}
module.exports={makeFeed,parseNotices,ranks,sourceIdOk,detail,calendar};

