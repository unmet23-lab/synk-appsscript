import revenue from '../../desktop/src/revenue-domain.cjs';
import { 권리행인가, 시각읽기 } from '../문의답장/핵심.mjs';

const day = 86400000;
export const 한국날 = ms => new Date(ms + 9 * 3600000).toISOString().slice(0,10);
const 부서 = ['STUDIOS','PULSE','LIFE','PRODUCTS','LABS','ACADEMY'];
function 확인(ok) { if (!ok) throw Error('집계 근거 확인 필요'); }
function 날짜(s) {
  확인(typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s) && new Date(s).toISOString().slice(0,10) === s);
  return Date.parse(s);
}

// 메일 주소로 묶거나 유입 경로로 담당 또는 구매 의도를 추정하지 않는다.
export function 접수집계(rows, sent, now) {
  const 오늘 = 한국날(now), 시작 = 한국날(now-59*day), ids = new Set(), 대기 = [];
  const r = { 시작, 접수:0, 사전예약:0, 일반:0, 용도미확인:0, 발송:0, 발송시간중앙분:null,
    상품문의:0, 상담:null, 계약:null, 상담미확인:0, 계약미확인:0, 기한내상담:0, 상담관찰:0, 기한내계약:0, 계약관찰:0 };
  for (const row of rows) {
    const c=row?.classification;
    if (c?.isTest || ['test','privacy','solio-app'].includes(c?.category) ||
        row.salesPurpose?.decision==='privacy' || 권리행인가(row)) continue;
    const t=시각읽기(row.createdAt);
    확인(t!==null && t<=now+5*60000);
    if(t>now) continue; // 조회 시작 이후 접수는 다음 스냅샷에서 센다.
    const 접수일=한국날(t);
    if (접수일<시작) continue;
    확인(typeof c?.category==='string' && typeof row.id==='string' && row.id && !ids.has(row.id));
    ids.add(row.id);
    r.접수++;
    if (row.registration?.waitlistOnly===true) r.사전예약++; else r.일반++;
    const 발송시각=sent.get(row.id)?.at;
    if (Number.isSafeInteger(발송시각) && 발송시각>=t && 발송시각<=now) {
      r.발송++; 대기.push(발송시각-t);
    }
    if (row.registration?.waitlistOnly===true) continue;
    if (row.salesPurpose?.pending) r.용도미확인++;
    if (row.salesPurpose?.decision!=='product' || row.salesPurpose.eligible!==true) continue;
    r.상품문의++;
    for (const [label,field,n] of [['상담','consultation',7],['계약','contract',30]]) {
      const v=row.salesOutcome?.[field];
      if (v==null) { r[label+'미확인']++; continue; }
      const age=(날짜(오늘)-날짜(접수일))/day;
      const elapsed=v===false?Infinity:(날짜(v)-날짜(접수일))/day;
      확인(v===false || (elapsed>=0 && elapsed<=age));
      r[label]=(r[label]??0)+Number(v!==false);
      if (age>n && (v!==false || (row.salesOutcome.checkedOn &&
          날짜(row.salesOutcome.checkedOn)<=날짜(오늘) && 날짜(row.salesOutcome.checkedOn)-날짜(접수일)>n*day))) {
        r[label+'관찰']++; if (elapsed<=n) r['기한내'+label]++;
      }
    }
  }
  대기.sort((a,b)=>a-b);
  if (대기.length) r.발송시간중앙분=Math.round((대기[Math.floor((대기.length-1)/2)]+대기[Math.floor(대기.length/2)])/120000);
  return r;
}

export function 매출집계(events,prefs,now) {
  const today=한국날(now), month=today.slice(0,7);
  const delay=now-Date.parse(prefs?.lastCheck);
  확인(Number.isFinite(delay) && delay>=0 && delay<30*3600000 && Array.isArray(prefs.scan?.errors));
  const ids=new Set();
  const active=events.map(({id,body})=>{
    const x=revenue.normalize(JSON.parse(body),today,부서);
    확인(id===x.id && !ids.has(id)); ids.add(id); return x;
  });
  const {totals,issues,matching,departments}=revenue.summarize(active,month,today,prefs.leadDays);
  const 안내=issues.filter(x=>['due','overdue','unmatched'].includes(x.kind));
  const 보류=issues.length-안내.length+prefs.scan.errors.length;
  const 건수=kind=>안내.filter(x=>x.kind===kind).length;
  const 숫자만=({currency,sales,net,refunds,expenses,fees,outstanding})=>
    ({통화:currency,매출:sales,순입금:net,환불:refunds,장부비용:expenses,수수료:fees,미수:outstanding});
  return {월:month,점검일:한국날(Date.parse(prefs.lastCheck)),등록:matching.length,보류,
    기한임박:건수('due'),연체:건수('overdue'),미연결입금:건수('unmatched'),
    합계:보류?[]:totals.map(숫자만),부서별:보류?[]:departments.map(d=>({부서:d.dept,...숫자만(d)}))};
}

const 단위={KRW:0,USD:2,EUR:2,JPY:0};
function 금액(t,s) {
  확인(Object.hasOwn(단위,t) && typeof s==='string' && /^\d{1,16}(?:\.\d{1,2})?$/.test(s));
  const [a,b='']=s.split('.');
  확인(b.length<=단위[t]);
  const n=BigInt(a+b.padEnd(단위[t],'0'));
  확인(n>0n); return n;
}
const 표기=(v,t)=>단위[t]===0?String(v):String(v/100n)+'.'+String(v%100n).padStart(2,'0');

// 발급처 등록 원장 하나만 합산한다. 동일한 카드 내역, 판매 장부에 적힌 비용은 더하지 않는다.
export function 지출집계(records,now) {
  const 오늘=한국날(now), 월=오늘.slice(0,7), 이전월=한국날(날짜(월+'-01')-day).slice(0,7);
  const 합계=new Map(), 주기=new Map(), ids=new Set();
  for (const {id,row} of records) {
    확인(typeof id==='string' && id && !ids.has(id)); ids.add(id);
    const x=JSON.parse(row), {통화:t,종류,거래일,서비스,주문번호}=x;
    const at=날짜(거래일), n=금액(t,x.금액);
    확인(거래일<=오늘 && ['청구','환불'].includes(종류));
    if (거래일.slice(0,7)===월) {
      const bucket=합계.get(t)??{청구:0n,환불:0n,건수:0};
      bucket[종류]+=n; bucket.건수++; 합계.set(t,bucket);
    }
    if (x.발급자!=='Google Play' || !서비스 || 거래일.slice(0,7)<이전월) continue;
    const key=/^([A-Z]{3}\.\d{4}-\d{4}-\d{4}-\d{5})(?:\.\.(\d{1,6}))?$/.exec(주문번호);
    if (!key) continue;
    const list=주기.get(key[1])??[];
    list.push({at,n,t,서비스,종류,월:거래일.slice(0,7),회차:Number(key[2]??-1)});
    주기.set(key[1],list);
  }
  const 갱신=new Map();
  for (const list of 주기.values()) {
    if (list.length!==2 || list.some(x=>x.종류!=='청구')) continue;
    const [a,b]=list.sort((x,y)=>x.at-y.at);
    if (a.월!==이전월 || b.월!==월 || b.회차!==a.회차+1 || a.t!==b.t ||
        a.서비스!==b.서비스 || b.at-a.at<28*day || b.at-a.at>31*day) continue;
    const v=갱신.get(b.t)??{대조:0,감소:0n,증가:0n};
    v.대조++; v[a.n>b.n?'감소':'증가']+=a.n>b.n?a.n-b.n:b.n-a.n; 갱신.set(b.t,v);
  }
  return {월,등록:ids.size,통화별:[...합계].map(([t,x])=>({통화:t,건수:x.건수,청구:표기(x.청구,t),환불:표기(x.환불,t)})),
    갱신:[...갱신].map(([t,x])=>({통화:t,대조:x.대조,감소:표기(x.감소,t),증가:표기(x.증가,t)}))};
}

export function 채널집계({overview:v},now) {
  const d=v?.metrics?.views?.day;
  확인(Number.isSafeInteger(v?.postCount) && v.postCount>=0);
  if(!d || !d.count) return {대상:v.postCount,비교:null};
  확인(날짜(d.endDate)-날짜(d.baseDate)===day && d.endDate<=한국날(now));
  확인(Number.isSafeInteger(d.count) && d.count>0 && d.count<=v.postCount &&
    Number.isSafeInteger(d.delta) && d.eligible===v.postCount);
  return {대상:v.postCount,비교:d.count,기준일:d.baseDate,마감:d.endDate,조회변화:d.delta};
}
