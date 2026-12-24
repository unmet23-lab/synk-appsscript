// 공개 상세 주소와 판정에 필요한 값만 보존한다. 제목, 본문, 계정 정보는 서버와 PC 사이에서 주고받지 않는다.
const H=3600000;
const allowed=/^https:\/\/(?:www\.filmmakers\.co\.kr\/(?:productionrequest|crewRecruitingPro)\/\d+|creativebox\.kr\/recruit\/\d+|project\.wishket\.com\/project\/\d+\/)$/;
const validDate=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export const slot=t=>new Date(t+9*H).toISOString().slice(0,13);
export function normalize(x){
  if(!x||typeof x.url!=='string'||!allowed.test(x.url)||!/^[a-f0-9]{16}$/.test(x.stamp)||!Number.isFinite(x.score)||Math.abs(x.score)>200)return null;
  const row={url:x.url,stamp:x.stamp,score:x.score};
  for(const k of ['closed','high','low','mixed','recurring','agency','explore'])row[k]=x[k]===true;
  for(const k of ['date','due'])if(x[k]){if(!validDate(x[k]))return null;row[k]=x[k];}
  if(Number.isSafeInteger(x.postedAt)&&x.postedAt>0)row.postedAt=x.postedAt;
  return row;
}
export function record(prev,items,errors,now){
  const rows=items.map(normalize).filter(Boolean);
  const frames=Object.fromEntries(Object.entries(prev?.frames||{}).filter(([,f])=>f.at>=now-36*H&&f.at<=now));
  const k=slot(now),prior=frames[k];
  // 같은 시간 수동 복구로 먼저 본 공고가 사라지지 않도록 한다.
  const combined=new Map((prior?.rows||[]).map(r=>[r.url,r]));
  for(const row of rows)combined.set(row.url,row);
  frames[k]={at:now,errors:errors.length+(items.length-rows.length),rows:[...combined.values()]};
  return {v:1,frames};
}
export function mergeSnapshots(data,items,now){
  if(data?.v!==1||!data.frames||typeof data.frames!=='object'||Array.isArray(data.frames))throw Error('서버 목록 형식');
  const map=new Map(),counts={hours:[],partial:[],added:0,invalid:0};
  for(const [key,frame] of Object.entries(data.frames).sort(([a],[b])=>a.localeCompare(b))){
    if(!Number.isSafeInteger(frame?.at)||frame.at<now-24*H||frame.at>now+60000||slot(frame.at)!==key||!Array.isArray(frame.rows)||frame.rows.length>1000)continue;
    const partial=frame.errors!==0||!frame.rows.length;
    (partial?counts.partial:counts.hours).push(key);
    for(const x of frame.rows){
      const r=normalize(x);
      if(!r){counts.invalid++;continue;}
      map.set(r.url,{...r,serverAt:map.get(r.url)?.serverAt??frame.at});
    }
  }
  const local=new Set(items.map(x=>x.url)),day=slot(now).slice(0,10);
  for(const r of map.values()){
    if(local.has(r.url)||r.closed||r.due&&r.due<day||r.date&&r.date>day)continue;
    r.fast=r.due===day?2:r.due===slot(now+24*H).slice(0,10)?1:0;
    items.push(r);counts.added++;
  }
  return counts;
}


// 서버가 같은 사이트에 한꺼번에 요청하지 않도록 직렬 처리한다. 제한 이후 대기 중인 요청도 중단한다.
export function serialReader(get,cooldown,clock=Date.now,pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
  const tails=new Map(),started=clock();
  return (url,opts)=>{
    const host=new URL(url).hostname,prior=tails.get(host);
    const task=(prior||Promise.resolve()).catch(()=>{}).then(async()=>{
      if(cooldown[host]>clock())return {됨:false};
      if(prior)await pause(620);
      const now=clock(),time=started+58500-now;
      if(time<2000||cooldown[host]>now)return {됨:false};
      const r=await get(url,{...opts,전체시한:Math.min(time,14000),시한:Math.min(time,10000)});
      if([403,429].includes(r?.상태))cooldown[host]=clock()+3*H;
      return r;
    });
    tails.set(host,task);
    return task;
  };
}

// 같은 시간 서버 원본은 보존한다. PC에서 확인한 공개 주소로 해당 시간대에 실제 빠진 수만 집계한다.
export function localCoverage(frame,items,now){
  const same=Number.isSafeInteger(frame?.at)&&frame.at<=now+60000&&slot(frame.at)===slot(now)&&Array.isArray(frame.rows);
  const seen=new Set((same?frame.rows:[]).map(normalize).filter(Boolean).map(r=>r.url));
  const rows=[...new Map(items.map(normalize).filter(Boolean).map(r=>[r.url,r])).values()];
  const extra=rows.filter(r=>!seen.has(r.url));
  const counts={};
  for(const r of extra){
    const host=new URL(r.url).hostname;
    counts[host]=(counts[host]||0)+1;
  }
  return {slot:slot(now),server:same?seen.size:null,pc:rows.length,extra:extra.length,counts};
}
