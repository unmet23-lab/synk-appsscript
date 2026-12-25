'use strict';

// Fixed public feeds only. No workspace identifiers, cookies or read/write tokens.
const fs=require('node:fs'),path=require('node:path');
const {validDay}=require('../../desktop/src/solio-order-shop.cjs');
const blog='https://throneandliberty.tistory.com';
const site='https://synk.im/shift/solio/';
const day=ms=>new Date(ms+32400000).toISOString().slice(0,10);
const sourceOf=href=>/^https:\/\/synk\.im\/shift\/solio\/\?from=(m-[a-z0-9-]{3,34})(?:#solio-trial)?$/.exec(href)?.[1];
async function get(url){
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('공개 원문 응답 확인');
  const chunks=[];let n=0;
  for await(const b of response.body){
    n+=b.length;
    if(n>2000000)throw Error('원문 크기 확인');
    chunks.push(b);
  }
  return Buffer.concat(chunks).toString('utf8');
}
const decode=s=>s.replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&amp;','&');
function articles(xml,now){
  if(!xml.includes('</rss>')||!xml.includes('<item>'))throw Error('블로그 형식 확인');
  const rows=[];
  for(const item of xml.split('<item>').slice(1,31)){
    const url=item.match(/<link>(https:\/\/throneandliberty\.tistory\.com\/\d+)<\/link>/)?.[1];
    const stamp=Date.parse(item.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1]);
    if(!url||!Number.isFinite(stamp)||stamp>+now||+now-stamp>36*86400000)continue;
    const body=decode(item.match(/<description>([\s\S]*?)<\/description>/)?.[1]||'');
    const targets=[...body.matchAll(/<a\s[^>]*?\bhref=["']([^"']+)["']/gi)].map(m=>m[1]).filter(x=>x.startsWith(site));
    const keys=[...new Set(targets.map(sourceOf).filter(Boolean))];
    rows.push({url,date:day(stamp),channel:'티스토리',key:keys.length===1?keys[0]:'',direct:targets.length>0});
  }
  return rows;
}
function publicRequests(html,now){
  if(!html.includes('project-link'))throw Error('요청 목록 확인');
  const out=[];
  for(const block of html.split('class="status-mark recruiting-mark">모집 중').slice(1,31)){
    const m=block.match(/project-link" href="(https:\/\/project\.wishket\.com\/project\/\d+\/)"><p[^>]*>([^<>]{3,240})<\/p>/);
    const date=block.match(/등록일자 (\d{4}\.\d{2}\.\d{2})\./)?.[1]?.replaceAll('.','-');
    if(!m||!date||!validDay(date)||date>day(+now)||date<day(+now-29*86400000))continue;
    const topic=['견적','업무 자동화','주문 관리','예약 관리','문의 관리','메일 자동화','고객 관리','업무자동화','CRM'].find(k=>m[2].includes(k));
    if(topic)out.push({url:m[1],day:date,issue:topic,request:true,review:false});
  }
  return out;
}
function social(file,now){
  if(!fs.existsSync(file))return [];
  const st=fs.lstatSync(file);
  if(!st.isFile()||st.size>1000000)throw Error('게시 결과 크기 확인');
  const list=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\ufeff/,'')).판;
  if(!Array.isArray(list))throw Error('게시결과 형식 확인');
  return list.flatMap(r=>{
    const stamp=Date.parse(r.게시관측시각),key=sourceOf(r.체험주소);
    if(r.계정!=='shift-x'||r.상태!=='게시됨'||!Number.isFinite(stamp)||stamp>+now||
       !/^https:\/\/x\.com\/synkshift\/status\/\d{8,24}$/i.test(r.주소)||r.주소.split('/').pop()!==r.게시물ID||
       !key||r.링크확인!==true)return [];
    return [{url:r.주소.toLowerCase(),key,channel:'X',date:day(stamp),direct:true}];
  });
}
function merge(owned,prior,fresh){
  const all=new Map(),conflicts=new Set();
  for(const p of [...prior,...fresh]){
    if(!p||!validDay(p.date)||!['티스토리','X'].includes(p.channel)||
      !(p.channel==='티스토리'?/^https:\/\/throneandliberty\.tistory\.com\/\d+$/:/^https:\/\/x\.com\/synkshift\/status\/\d{8,24}$/).test(p.url))continue;
    if(p.key&&!/^m-[a-z0-9-]{3,34}$/.test(p.key))continue;
    if(p.conflict&&p.key)conflicts.add(p.key);
    const previous=all.get(p.url);
    if(previous&&(previous.key!==p.key||previous.date!==p.date)){
      for(const k of [previous.key,p.key])if(k)conflicts.add(k);
    }
    all.set(p.url,{url:p.url,key:p.key||'',date:p.date,channel:p.channel,direct:!!p.direct});
  }
  const keys=new Set();
  for(const p of all.values())if(p.key){
    if(keys.has(p.key))conflicts.add(p.key);
    keys.add(p.key);
    const manual=owned.filter(r=>r.게시키===p.key);
    if(manual.some(r=>r.게시일!==p.date||r.채널!==p.channel||r.상품!=='솔리오 PC')||manual.length>1)conflicts.add(p.key);
  }
  const posts=owned.filter(p=>!conflicts.has(p.게시키));
  for(const p of all.values()){
    if(!p.key||conflicts.has(p.key)||posts.some(r=>r.게시키===p.key))continue;
    posts.push({게시키:p.key,상품:'솔리오 PC',채널:p.channel,게시일:p.date});
  }
  return {posts,records:[...all.values()].map(p=>({...p,conflict:conflicts.has(p.key)})),conflicts};
}
async function collect(root,now,request=get){
  const results=await Promise.allSettled([request(blog+'/rss').then(x=>articles(x,now)),
    request('https://www.wishket.com/project/').then(x=>publicRequests(x,now)),
    Promise.resolve().then(()=>social(path.join(root,'입력','SNS게시결과.json'),now))]);
  const fresh=[...results[0].value||[],...results[2].value||[]];
  const missing=['티스토리','공개 의뢰','SNS 증빙'].filter((_,i)=>results[i].status==='rejected');
  const count=Math.min(8,fresh.filter(x=>x.channel==='티스토리').length);
  let views=[],why='';
  if(count){
    try{views=await require('./조회수.cjs').readViews(fresh,{say:x=>{why=x;}});}catch(e){why=/[가-힣]/.test(e.message)?e.message:'조회 도구 오류';}
    if(views.length!==count)missing.push('글별 조회수'+(why?'('+why+')':''));
  }
  return {fresh,views,requests:results[1].value||[],missing};
}
module.exports={articles,publicRequests,social,merge,collect,site};
