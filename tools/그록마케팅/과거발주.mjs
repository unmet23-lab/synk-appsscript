// 지난 의뢰는 다음 조사 순서를 정하는 자료로만 쓴다. 지원 후보나 실적으로 올리지 않는다.
import path from 'node:path';
import {key,DAY} from './선별.mjs';
import {buyerId,observe} from './반복발주.mjs';
import {crewPost,crew} from './전문게시판.mjs';
import {article,plain,boardItem,video,request} from './영상게시판.mjs';
import {readFile} from './속보장부.mjs';

export function archived(seed,doc,day){
  const {url,date,name}=seed,film=url.startsWith(crew+'/');
  const p=film?crewPost(url,doc,day,{archive:true}):boardItem(url,doc);
  if(!p||p.date!==date||!p.evidence||date>day||Date.parse(day)-Date.parse(date)>180*DAY)return null;
  const body=film?p.body:article(doc.글,url);
  const org=film?p.org:plain(doc.글.match(/<ul class="rc_wrap1_ul3 font-B">([^<]{1,60})<\/ul>/)?.[1]||'');
  const buyer=buyerId(name,true);
  const intro=body.slice(0,300).replace(/\s/g,'');
  const label=name.replace(/\s/g,'');
  if(!buyer||!video.test(body)||!request.test(body)||
    (buyerId(org,true)!==buyer&&![label+'영상제작협력사모집',label+'와꾸준히협업',label+'에서',label+'입니다'].some(x=>intro.includes(x))))return null;
  const r=observe({...p,url,body,org:name,agency:true,closed:false},[]);
  if(/인재\s*풀|협력사\s*풀|파트너\s*모집|협력사\s*모집|사전\s*등록/.test(body))return {pool:true,buyer,date,url};
  if(r.status!=='검증 대기'&&r.status!=='손익 보류')return null;
  return {...r,buyer,status:p.closed||p.deadline&&p.deadline<day?'마감':'과거 원문',archive:true};
}
export async function backfill(dir,day,seeds,read,save){
  const file=path.join(dir,'과거발주.json');
  const cache=readFile(file)||{rows:[]};
  const rows=[],byUrl=new Map(cache.rows.map(r=>[r.url,r]));
  let count=0;
  const pending=[...new Map(seeds.map(s=>[s.url,s])).values()].sort((a,b)=>
    (byUrl.get(a.url)?.checked||'').localeCompare(byUrl.get(b.url)?.checked||''));
  for(const s of pending){
    if(!s.url.startsWith(crew+'/')&&!/^https:\/\/creativebox\.kr\/recruit\/\d+$/.test(s.url))continue;
    let entry=byUrl.get(s.url);
    const mark=key(JSON.stringify([s.date,s.name,s.kind]));
    if(entry?.mark!==mark)entry=null;
    if(count<4&&(!entry||entry.checked!==day&&!entry.record)){
      count++;
      try{
        const doc=await read(s.url,{시한:5000,전체시한:7000});
        entry={mark,url:s.url,checked:day,record:archived(s,doc,day)};
      }catch{entry={mark,url:s.url,checked:day,record:null};}
    }
    if(entry)rows.push(entry);
  }
  if(rows.length||cache.rows.length)save(file,JSON.stringify({rows}));
}
