// 실측은 비공개 폴더에서만 읽는다. 예약 시각과 실제 공개, 누적 노출과 전환을 구분한다.
const hour=3600000;
export const campaign=[
  ['lab15','name','15T13:10','facebook.com'],['shift16','hotel','16T09:10','facebook.com'],
  ['builds17','book','17T12:20','threads.com'],['lab22','name','22T13:40','facebook.com'],
  ['shift23','book','23T09:40','facebook.com'],['builds24','hotel','24T12:50','threads.com']
].map(([id,kind,time,domain])=>({id,kind,domain,due:Date.parse('2026-12-'+time+':00+09:00')}));
const valid=x=>Number.isSafeInteger(x)&&x>=0;
const check=v=>{if(!v)throw Error('POST_EVIDENCE')};
const stamp=s=>typeof s==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(s)?Date.parse(s):NaN;
function postAddress(url,domain){
  const u=new URL(url);
  check(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&
    ([domain,'www.'+domain,'m.'+domain].includes(u.hostname)||
       (domain==='threads.com'&&['threads.net','www.threads.net'].includes(u.hostname)))&&
    (domain==='threads.com'? /^\/@yuhobuilds\/post\/[\w-]+\/?$/.test(u.pathname)
      : /^\/(?:[\w.-]+\/(?:posts|videos|reels?)|reel|share\/p)\/[a-z0-9._-]+\/?$/i.test(u.pathname)));
  return domain+u.pathname.replace(/\/$/,'');
}

// 24시간과 72시간 이후 첫 관측치 각각 하나. 결측 또는 시각 충돌은 추측하지 않는다.
export function performanceReport(records=[],now=Date.now()){
  check(Array.isArray(records)&&records.length<=campaign.length);
  const seen=new Set(), urls=new Set();
  for(const item of records){
    const post=campaign.find(p=>p.id===item?.id);
    check(post&&!seen.has(post.id));
    seen.add(post.id);
    const url=postAddress(item.url,post.domain);
    check(!urls.has(url));
    urls.add(url);
    const at=stamp(item.at);
    check(at<=now&&at>=post.due-24*hour&&at<Date.parse('2026-12-29T00:00:00+09:00')&&Array.isArray(item.snapshots));
    let last=at;
    for(const x of item.snapshots){
      const time=stamp(x.at);
      check(time>last&&time<=now&&[x.views,x.clicks].every(v=>v===null||valid(v)));
      last=time;
    }
  }
  return campaign.map(p=>{
    const item=records.find(r=>r.id===p.id);
    const at=item?stamp(item.at):null;
    const first=h=>{
      if(!item||now<at+h*hour)return {state:'pending'};
      const x=item.snapshots.find(v=>stamp(v.at)>=at+h*hour&&(h!==24||stamp(v.at)<at+72*hour));
      return x?{state:'observed',at:x.at,views:x.views,clicks:x.clicks}:{state:'missing'};
    };
    return {id:p.id,kind:p.kind,at,post:item?postAddress(item.url,p.domain):null,
      stage:item?'published':now>=p.due?'checkPublication':'scheduled',
      day1:first(24),day3:first(72),requests:p.kind==='book'?null:0,sent:p.kind==='book'?null:0,accepted:p.kind==='book'?null:0};
  });
}
export function sourceFor(row,kind,posts){
  // 시각이나 언어만으로 귀속하지 않는다. 운영자가 확인한 직접 링크나 고객이 명시한 출처만 사용한다.
  const at=stamp(row.submittedAt);
  const source=String(row.message).split(/\r?\n/).filter(x=>/^(?:유입 게시물|Source post)\s*[:：]/i.test(x.trim()));
  if(source.length!==1||!Number.isFinite(at))return null;
  const value=source[0].trim().replace(/^[^:：]+[:：]/,'').trim();
  const match=posts.filter(p=>{
    if(!p.post||p.kind!==kind||at<p.at||at-p.at>14*24*hour)return false;
    if(value===p.id)return true;
    try{return postAddress(value,p.post.split('/')[0])===p.post}catch{return false}
  });
  return match.length===1?match[0]:null;
}
export function diagnose(p){
  if(!p.post)return p.stage;
  const n=p.day3.state==='observed'?p.day3:p.day1;
  if(p.kind==='book')return 'storeEvidenceRequired';
  if(p.accepted>0)return 'awaitAccount';
  if(p.sent>0)return 'checkReplies';
  if(p.requests>0)return 'reviewQuote';
  if(!valid(n.views)||!valid(n.clicks))return 'metricsUnknown';
  if(!n.views)return 'checkReach';
  if(!n.clicks)return 'checkLinkAndCopy';
  return 'checkFormAndAttribution';
}
export function publicSummary(posts){
  return posts.map(({post,at,...x})=>({...x,publishedAt:at?new Date(at).toISOString():null,action:diagnose({...x,post})}));
}
