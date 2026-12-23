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

