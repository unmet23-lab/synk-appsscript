import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import page from '../lib/공개쪽읽기.js';
import {스크래핑출처차단검사,첫메일본문검사} from '../영업자동화/lib/해외콜드메일가드.mjs';
import {cardFields,desks,products} from './역할.mjs';
import {noticeUrl} from './공고원문.mjs';

export const DAY=86400000;
export const seoul=(ms=Date.now())=>new Date(ms+9*3600000).toISOString().slice(0,10);
export const key=value=>createHash('sha256').update(value).digest('hex').slice(0,16);
const personal=/@|(?:\+?\d[\s.()-]*){10,}|(?:전화|휴대폰|카카오톡)\s*[:：]|[\u202a-\u202e\u2066-\u2069]/u;
const clean=(s,n=240)=>typeof s==='string'&&!personal.test(s)&&!/(?:https?:|www\.|ignore previous|이전 지시)/i.test(s)?s.replace(/\s+/g,' ').trim().slice(0,n):'';
export function publicUrl(raw) {
  try {
    if (typeof raw!=='string'||raw.length>700||!스크래핑출처차단검사(raw).ok) return '';
    const u=new URL(raw);
    if(/^https:\/\/(?:www\.saramin\.co\.kr\/zf_user\/jobs\/view|m\.saramin\.co\.kr\/job-search\/view)\?rec_idx=\d+$/.test(raw))return u.href;
    if(u.hostname==='www.g2b.go.kr'&&/UntyAtchFile/i.test(u.pathname))return noticeUrl(raw);
    if(u.protocol!=='https:'||u.port||u.username||u.password||!/\.[a-z]{2,}$/i.test(u.hostname)||
       /@|(?:^|\/)(?:unsubscribe|logout|invite|reset|confirm|delete|account|profile|users?)(?:\/|$)/i.test(decodeURIComponent(u.pathname)))return '';
    for (const k of [...u.searchParams.keys()]) {
      if (/^(utm_\w+|ref|fbclid|gclid)$/i.test(k)) u.searchParams.delete(k);
      else if(!/^(id|idx|no|seq|page|type|post|articleNo|boardId|nttId|bbsId|wr_id|bo_table|mode|view)$/i.test(k)||!/^[\w-]{1,70}$/.test(u.searchParams.get(k))||u.searchParams.getAll(k).length!==1)return '';
    }
    u.hash='';
    if(/(^|\.)(twitter\.com|x\.com)$/.test(u.hostname)){
      const status=u.pathname.match(/^\/[^/]+\/status\/(\d+)$/);
      return status?'https://x.com/i/status/'+status[1]:'';
    }
    return u.href;
  }catch{return '';}
}

export const rejectionTypes=['제품 코드 확인','발주처 확인','수요 근거 확인','시연 아이디어 확인','접수 창구 확인','출처 사용 제한','게시일 미확인','게시 후 3일 경과'];
export function missingField(item,role,day){
  if(!Object.hasOwn(products,item.product))return rejectionTypes[0];
  const fields=['org','signal','idea','channel'];
  const i=fields.findIndex(k=>!clean(item[k],k==='org'?70:240));
  if(i>=0)return rejectionTypes[i+1];
  if(!스크래핑출처차단검사([item.url,item.org,item.signal]).ok)return rejectionTypes[5];
  if(role==='사냥꾼'&&!item.date)return rejectionTypes[6];
  if(role==='사냥꾼'&&Date.parse(day)-Date.parse(item.date)>3*DAY)return rejectionTypes[7];
  return '시점 또는 필수 항목 확인';
}
export function prepare(item,role,day,origin='그록') {
  if(!Object.hasOwn(desks,role)||!item||!Object.hasOwn(products,item.product))return;
  const x=Object.fromEntries(cardFields.map(k=>[k,k==='url'?publicUrl(item[k]):clean(item[k],k==='org'?70:240)]));
  if(!x.url||!x.org||!x.signal||!x.idea||!x.channel||x.evidence.length<10||x.evidence.length>120||
     !스크래핑출처차단검사([x.url,x.org,x.signal]).ok)return;
  if(x.date&&(!/^\d{4}-\d\d-\d\d$/.test(x.date)||!Number.isFinite(Date.parse(x.date))||x.date>day))return;
  if(origin!=='서버'&&origin!=='기존 공고 재확인'&&role==='사냥꾼'&&(!x.date||Date.parse(day)-Date.parse(x.date)>3*DAY)&&
     !/상시|수시|등록|모집 중|rolling|ongoing|open call|always open/i.test(x.evidence+' '+x.signal))return;
  return {...x,id:key(x.url),role,origin};
}

const fold=s=>s.normalize('NFKC').replace(/&(?:nbsp|amp|quot|#39|lt|gt|#x27);/gi,' ').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase();
export async function verify(item,read=page.읽기) {
  const r=await read(item.url,{전체시한:10000,시한:7500});
  if(!r?.됨||!publicUrl(r.끝주소)||!r.형식?.includes('html'))return '원문 미확인';
  const plain=r.글.replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<!--[\s\S]*?-->|<[^>]*>/g,' ');
  const q=fold(item.evidence);
  return q.length>=8&&fold(plain).includes(q)?'근거 일치':'인용 불일치';
}

// 기존 수주 레이더의 최근 결과만 재사용. 단순 관심 글은 영업 의뢰로 올리지 않는다.
export function radar(root,day) {
  const items=[];
  for(let i=0;i<3;i++) {
    const d=new Date(Date.parse(day)-i*DAY).toISOString().slice(0,10);
    const folder=path.join(root,d);
    if(!fs.existsSync(folder))continue;
    for(const file of fs.readdirSync(folder).filter(n=>/^서버_(pulse-briefs|shift-b2b-leads)-grok-\d+\.json$/.test(n))) {
      const r=JSON.parse(fs.readFileSync(path.join(folder,file),'utf8'));
      if(r.schema!=='synk-collect-radar/v1'||!['grok','muse'].includes(r.finder))continue;
      for(const c of r.answer?.cards||[]){
        const pulse=r.job==='pulse-briefs-grok';
        if(!c.organizer||c.aiClause==='prohibited'||(c.deadline&&c.deadline<day))continue;
        const f=c.facts?.find(x=>x.sourceUrl===c.url&&x.quote&&x.quote.length<=120);
        if(!f)continue;
        const card=prepare({org:c.organizer,url:c.url,product:pulse||!c.facts.some(x=>x.value==='AI자동화')?'PULSE':'SOLIO',
          evidence:f.quote,signal:c.summary,idea:c.whyUs,channel:pulse?'공고 내 지정 지원 방식 확인':'관심 신호만 확인. 연락 제외',date:''},
          '사냥꾼',day,'서버');
        if(card)items.push({...card,observed:d,watch:!pulse});
      }
    }
  }
  return items;
}

export function eligibleDraft(d) {
  return typeof d?.subject==='string'&&d.subject.trim().length>0&&d.subject.length<=110&&!/[\r\n]/.test(d.subject)
    &&typeof d.body==='string'&&!personal.test(d.subject+d.body)&&첫메일본문검사(d).ok;
}

export function dedupe(rows,history=[]) {
  const urls=new Set(history.map(x=>x.id)), orgs=new Set(history.map(x=>fold(x.org)));
  return rows.filter(x=>{
    const org=fold(x.org);
    if(!org||urls.has(x.id)||orgs.has(org))return false;
    urls.add(x.id);orgs.add(org);return true;
  });
}
