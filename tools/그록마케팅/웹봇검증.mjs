import page from '../lib/공개쪽읽기.js';
import {dedupe,eligibleDraft,key,prepare,publicUrl,verify,missingField,DAY} from './선별.mjs';
import {fit} from './협업.mjs';
import {review,shortlist,quickDrafts,writeDrafts} from './검토.mjs';
import {sources} from './웹봇읽기.mjs';
import {noticeUrl,noticeEvidence} from './공고원문.mjs';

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
  const normal=prepare(item,sources[desk].role,day,'그록 웹봇');
  if(normal)return {...normal,desk,route:item.route,deadline:item.deadline};
  // 일반 검증에서 빠졌지만 기한이 남은 옛 공고는 원문만 다시 본다.
  if(desk==='lead'&&item.date&&Date.parse(day)-Date.parse(item.date)>3*DAY&&item.deadline>day){
    const c=prepare({...item,idea:fit({product:item.product},day).sample},sources.lead.role,day,'기존 공고 재확인');
    if(c)return {...c,desk,route:'info',originalRoute:item.route,deadline:item.deadline,older:true,watch:true};
  }
}

// 보고서에 남길 것은 오류 종류뿐이다. 날짜 표기가 분명할 때와 공개 주소 끝 공백만 바로잡는다.
export function validateBatch(items,desk,day){
  const cards=[],reasons={};
  let corrected=0;
  const date=v=>typeof v==='string'?v.trim().replace(/^(\d{4})[.\/-]\s*(\d{1,2})[.\/-]\s*(\d{1,2})\.?$/,(s,y,m,d)=>y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0')):v;
  for(const raw of items){
    const x={...raw,date:date(raw?.date),deadline:date(raw?.deadline),url:typeof raw?.url==='string'?raw.url.trim():''};
    const card=sanitize(x,desk,day);
    if(card){
      if(x.date!==raw.date||x.deadline!==raw.deadline||x.url!==raw.url)corrected++;
      cards.push(card);continue;
    }
    const reason=!publicUrl(x.url)?'공개 원문 주소 조건':!validDate(x.date)||!validDate(x.deadline)||x.date>day?'날짜 조건':
      !['email','form','info'].includes(x.route)?'접수 방식 미확인':typeof x.evidence!=='string'||x.evidence.length<12||x.evidence.length>90?'인용 형식':missingField(x,sources[desk]?.role,day);
    reasons[reason]=(reasons[reason]||0)+1;
  }
  return {cards,count:items.length,corrected,reasons};
}

export async function checkSource(card,day,read){
  const r=await inspect(card,day,read);
  if(r.status!=='원문 미확인')return r;
  return {...await inspect(card,day,read),retried:true};
}

export async function inspect(c,day,read=page.읽기) {
  const hold=status=>({...c,status,watch:true});
  if(c.deadline&&c.deadline<day)return hold('기한 지남');
  if(noticeUrl(c.url))return noticeEvidence(c,read);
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
  const watch=c.route==='info'||!['lead','partner'].includes(c.desk)||fit(c,day).issues.length>0;
  return {...c,status:'근거 일치',sourceVersion:key(sample),watch,...(watch?{}:{excerpt:sample})};
}

// 전날과 다른 실행에서도 문자열로 들어온 제안이나 가짜 ID가 검증 절차를 건너뛸 수 없게 한다.
export async function compose(cards,{history=[],blocked=new Set(),day,rank=review,write=quickDrafts,backup=write===quickDrafts?writeDrafts:null,cache={}}) {
  const active=cards.filter(x=>x.status==='근거 일치'&&!x.watch&&!x.older&&!blocked.has(x.id)&&!fit(x,day).issues.length);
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
