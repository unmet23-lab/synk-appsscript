import page from '../lib/공개쪽읽기.js';
import {dedupe,eligibleDraft,key,prepare,publicUrl,verify} from './선별.mjs';
import {review,shortlist,quickDrafts,writeDrafts} from './검토.mjs';
import {sources} from './웹봇읽기.mjs';

const validDate=s=>s===''||(/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s);
const mask=s=>s.replace(/\S+@\S+|https?:\/\/\S+|(?:\+?\d[\s.()-]*){10,}/gi,'…').replace(/\s+/g,' ').trim();
const email=/\b(?:e-?mail|mailto)\b|전[자]?\s*우편|이?메일/i;
const purpose=/제휴|협력|협업|모집|접수|제안|지원|신청|보내|partnership|collaborat|proposal|partner with|applications?|pitch|submit|apply|sponsorship/i;
const closed=/접수\s*종료|모집\s*마감(?:됨|입니다|되었습니다)|제안\s*금지|접수하지\s*않|마감되었습니다|no (?:longer|unsolicited)|applications? (?:are )?(?:now )?closed|do not (?:e-?mail|send)|not accepting/i;

// 검토에는 인용 주변과 페이지 앞부분만 넣는다. HTML, 사용자 연락처와 링크는 넘기지 않는다.
function excerpt(html,quote) {
  const text=mask(html.replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
    .replace(/<!--[\s\S]*?-->|<[^>]*>/g,' ').replace(/&(?:nbsp|amp|quot|#39|lt|gt|#x27|#038);/gi,' '));
  const ix=text.toLowerCase().indexOf(quote.toLowerCase());
  return ix<900?text.slice(0,1400):text.slice(0,650)+' … '+text.slice(ix-320,ix+460);
}

export function sanitize(item,desk,day) {
  if(!Object.hasOwn(sources,desk)||!item||!['form','email','info'].includes(item.route)||
     !validDate(item.date)||!validDate(item.deadline)||typeof item.evidence!=='string'||
     item.evidence.length<12||item.evidence.length>90)return;
  const c=prepare(item,sources[desk].role,day,'그록 웹봇');
  if(c)return {...c,desk,route:item.route,deadline:item.deadline};
}

export async function inspect(c,day,read=page.읽기) {
  const hold=status=>({...c,status,watch:true});
  if(c.deadline&&c.deadline<day)return hold('기한 지남');
  let doc;
  try{
    doc=await read(c.url,{전체시한:12000,시한:9000});
    const status=await verify(c,async()=>doc);
    if(status!=='근거 일치')return hold(status);
  }catch{return hold('원문 미확인');}
  const host=url=>new URL(url).hostname.replace(/^www\./,'');
  if(host(publicUrl(doc.끝주소))!==host(c.url))return hold('다른 사이트로 이동');
  const sample=excerpt(doc.글,c.evidence);
  if(closed.test(c.evidence)||closed.test(sample))return hold('접수 제한 확인 필요');
  if(c.route==='email'&&(!email.test(c.evidence)||!purpose.test(c.evidence)))return hold('이메일 제안 접수 근거 부족');
  const watch=c.route==='info'||!['lead','partner'].includes(c.desk);
  return {...c,status:'근거 일치',watch,...(watch?{}:{excerpt:sample})};
}

// 전날과 다른 실행에서도 문자열로 들어온 제안이나 가짜 ID가 검증 절차를 건너뛸 수 없게 한다.
export async function compose(cards,{history=[],blocked=new Set(),day,rank=review,write=quickDrafts,backup=write===quickDrafts?writeDrafts:null,cache={}}) {
  const active=cards.filter(x=>x.status==='근거 일치'&&!x.watch&&!blocked.has(x.id));
  const candidates=dedupe(active.sort((a,b)=>Number(b.route==='email')-Number(a.route==='email')),history);
  const fingerprint=key(JSON.stringify([day,candidates]));
  if(!candidates.length)return {top:[],drafts:[],issues:[]};
  const issues=[];
  let top=[];
  try{
    const answer=cache[fingerprint]??await rank(candidates,day);
    // 검토자가 근거로 그대로 반복한 원문 주소만 제거한다. 새 주소나 연락처는 기존 검사에서 거른다.
    const approved=answer.map(r=>{
      const c=candidates.find(item=>item.id===r?.id);
      if(!c)return r;
      const plain=s=>typeof s==='string'?s.replaceAll('('+c.url+')','').replaceAll(c.url,'').trim():'';
      return {id:r.id,reason:plain(r.reason),next:plain(r.next)};
    });
    top=shortlist(candidates,approved).sort((a,b)=>Number(b.route==='email')-Number(a.route==='email'));
    if(approved.length&&!top.length)issues.push('검토 응답 형식 확인 필요');
    else cache[fingerprint]=top.map(({id,reason,next})=>({id,reason,next}));
  }catch{issues.push('적합성 검토 미완료');}
  const targets=top.slice(0,3), drafts=[];
  const ids=new Map(targets.map(c=>[c.id,key(JSON.stringify([day,c]))]));
  const valid=d=>eligibleDraft(d)&&/\bSYNK\b/i.test(d.body)&&!/[<>]|[\u0000-\u0008]/.test(d.subject+d.body);
  for(const author of [write,backup]){
    const need=targets.filter(c=>!cache[ids.get(c.id)]);
    if(!need.length||!author)break;
    try{
      for(const d of await author(need)){
        if(need.some(c=>c.id===d?.id)&&valid(d))cache[ids.get(d.id)]={id:d.id,subject:d.subject.trim(),body:d.body.trim()};
      }
    }catch{ /* 작성 시간 초과 시 다른 작성자가 비어 있는 문안만 다시 쓴다. */ }
  }
  for(const c of targets){
    const d=cache[ids.get(c.id)];
    if(d?.id===c.id&&valid(d))drafts.push({...d,route:c.route});
  }
  if(drafts.length!==targets.length)issues.push('초안 작성 또는 문구 검사 미완료');
  return {top,drafts,issues};
}
