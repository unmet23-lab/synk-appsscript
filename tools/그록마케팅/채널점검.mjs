// 회사 PC 안에서만 공개 댓글과 문의 상태를 읽는다. 보관하거나 모델에 넘기는 값은 정해진 분류별 수뿐이다.
import fs from 'node:fs';
import path from 'node:path';
import social from '../sns댓글소통/lib/워크스페이스.js';
import {원장읽기} from '../문의답장/원장.mjs';
import {시각읽기,권리행인가} from '../문의답장/핵심.mjs';
import {접수집계} from '../lib/실적판정.mjs';
import {DAY,seoul} from './선별.mjs';
import {readJson} from './성과.mjs';
import {offset,isPendingReply} from './인계자료.mjs';

const intents={
  제작의뢰:/(?:영상|광고|숏폼|편집|제작).{0,16}(?:맡기|맡길|의뢰|외주|제작 가능|제작해 주실)|(?:can you|could you).{0,18}(?:make|edit|produce) (?:a |an |my |our )?(?:video|ad|reel)\b|бичлэг хийлгэх|動画制作を依頼/i,
  신청:/어디(?:서|에서).{0,8}(?:신청|등록)|(?:수강|수업|강의|참가)\s*신청.{0,9}(?:링크|어디|방법|가능|하고 싶|받고 싶)|(?:신청|등록)\s*링크.{0,8}(?:주세요|있나요)|(?:where|how).{0,18}(?:sign up|enrol|register|apply)\b|(?:хаана|яаж).{0,12}бүртгүүл|申し込みたい|どこで申し込|đăng ký ở đâu/i,
  체험:/무료인가요|체험판.{0,8}(?:있|신청|가능)|(?:데모|시연).{0,8}(?:가능|요청|신청)|(?:is there|can i (?:see|try)).{0,8}(?:demo|free trial)|үнэгүй юу|体験できますか/i,
  견적:/견적|제안서|quotation|request (?:a )?quote|үнийн санал|見積|báo giá/i,
  도입:/도입|구매하고|구입하고|신청하고|이용하고 싶|계약하고|how (?:can|do) (?:i|we) (?:buy|order|book|subscribe)|худалдаж ав|захиал(?:ъя|маар|ах)|導入したい|購入したい|tôi muốn mua/i,
  가격:/얼마(?:인가|에요|예요|죠|야|입|인지|정도)|가격|요금|비용|수강료|how much|pricing|price\b|what does .{0,30}cost|үнэ (?:нь|хэд)|хэдэн төгрөг|いくら|料金|値段|bao nhiêu tiền/i,
  사용법:/사용법|어떻게 (?:쓰|사용|하나|해요|신청)|how (?:can|do) (?:i|we) use|how to use|яаж (?:ашигла|хэрэглэ)|使い方|cách sử dụng/i
};
const risks={
  환불결제:/환불|이중 결제|중복 결제|refund|charged twice|буцаан олго|返金|hoàn tiền/i,
  오해오류:/오해|잘못된 정보|정보가 틀|사실과 다|틀렸|misleading|incorrect information|буруу мэдээлэл|間違っ|thông tin sai/i,
  서비스불만:/안 되네요|작동하지|접속이 안|불편해|실망|사기 같|doesn.t work|not working|disappointed|ажиллахгүй|гомдол|動かない|không hoạt động/i
};
const categoryRisk={refund_billing:'환불결제',dispute_anger:'서비스불만',content_error:'오해오류',legal_copyright:'권리확인'};
const match=(rules,text)=>Object.keys(rules).find(k=>rules[k].test(text));
const ageHours=(a,now)=>Number.isFinite(a)&&a>0&&a<=now?Math.floor((now-a)/3600000):null;
const current=(d,now,n)=>Number.isFinite(d)&&d<=now&&seoul(d)>=offset(seoul(now),n-1);
const plus=(x,k)=>{x[k]=(x[k]||0)+1;};
export function socialSignals(rows,now){
  if(!Array.isArray(rows))return null;
  const seen=new Set(),out={수집댓글:0,구매질문:0,미처리질문:0,사람확인:0,유형:{},주의:{},미처리주의:0,채널:{},날짜누락:0,반복요청:{}};
  const requests={};
  const tokenOf=r=>r.externalId?r.platform+'|'+r.externalId:r.id;
  const excluded=r=>r.deleted||r.isOwnComment||r.isAccountReply||
    ['ignored','spam_suspect','dm_owned'].includes(r.autoTriage?.state)||
    ['spam_ad','minor_safety','personal_sensitive','abuse_hate','deleted_abuse','dm_keyword'].includes(r.autoTriage?.category);
  const suppressed=new Set(rows.filter(r=>r?.id&&excluded(r)).map(tokenOf));
  const handled=r=>r.outboundSent||r.alreadyAnswered||r.externalReplyEvidence||r.autoTriage?.state==='auto_replied'||r.status==='closed';
  const done=new Set(rows.filter(r=>r?.id&&handled(r)).map(tokenOf));
  for(const r of rows){
    if(!r?.id||!['instagram','facebook','threads'].includes(r.platform))continue;
    const tri=r.autoTriage||{};
    const token=tokenOf(r);
    if(suppressed.has(token)||seen.has(token))continue;
    const ts=시각읽기(r.createdAt);
    if(ts===null){out.날짜누락++;continue;}
    if(!current(ts,now,7))continue;
    seen.add(token);out.수집댓글++;
    const open=r.status==='open'&&!done.has(token);
    if(open&&tri.state==='needs_human')out.사람확인++;
    // 번역과 원문을 둘 다 쓰더라도 한 댓글은 유형별 한 번만 센다.
    const s=[r.text,tri.commentKo].map(v=>typeof v==='string'?v.slice(0,500):'').join(' ').normalize('NFKC');
    const risk=Object.hasOwn(categoryRisk,tri.category)?categoryRisk[tri.category]:match(risks,s);
    const terse=/^(?:얼마|가격|수강료|үнэ|une|price|cost|いくら)\s*[?？!]*$/i.test(String(r.text||'').trim());
    const label=match(intents,s)||(terse?'가격':null);
    const request=/[?？]|얼마|어떻|궁금|문의|알려|알고\s*싶|안내|공유|부탁|좀요|주세|주셔|주실|보내|디엠|쪽지|요청|있나|있을까|되나|되죠|인가요|how much|what.*cost|\b(?:dm|please|send|share)\b|хэд|хэдэн|хэлж|явуул|いくら|教えて|ください|bao nhiêu/i;
    const remark=label==='가격'&&!terse&&!request.test(s);
    const intent=(!remark&&label)||(tri.category==='business_inquiry'?'사업문의':null);
    if(risk){plus(out.주의,risk);if(open)out.미처리주의++;}
    if(intent){
      plus(out.유형,intent);
      if(!risk)plus(requests,intent);
      if(intent!=='사용법'&&!risk){
        out.구매질문++;plus(out.채널,r.platform);
        if(open)out.미처리질문++;
      }
    }
  }
  for(const [type,count] of Object.entries(requests))if(count>=2)out.반복요청[type]=count;
  return out;
}

export function approvalAge(items,now){
  if(!items||typeof items!=='object'||Array.isArray(items))return null;
  const waiting=Object.values(items).filter(isPendingReply);
  const hours=waiting.map(x=>ageHours(시각읽기(x.sentAt),now)).filter(Number.isFinite);
  return {대기:waiting.length,하루경과:hours.filter(h=>h>=24).length,최장시간:hours.length?Math.max(...hours):null,시각미확인:waiting.length-hours.length};
}

export function followupCounts(items,sent,cards,now){
  const quotes=cards&&new Map();
  if(quotes)for(const c of Object.values(cards)){
    // 문의답장/실행.mjs가 첫.id를 sendRowId로 고정하고 보냄적기에서 state를 sent로 바꾼다.
    if(c?.state!=='sent'||!c.sendRowId||c.maybeSent||!(c.quote&&c.sentQuoteBody))continue;
    const confirmed=c.sentRecordAt!=null;
    const at=시각읽기(confirmed?c.sentRecordAt:c.sentAt);
    if(!Number.isFinite(at)||at>now)continue;
    if(!quotes.has(c.sendRowId))quotes.set(c.sendRowId,[]);
    quotes.get(c.sendRowId).push({at,confirmed});
  }
  const stats={발송확인견적:quotes?0:null,견적후확인:quotes?0:null,상담후확인:0,답장하루경과:0,우선확인:0};
  const priority=new Set();
  for(const x of items){
    if(!current(시각읽기(x.createdAt),now,60)||x.classification?.isTest||['test','privacy','solio-app'].includes(x.classification?.category)||
      x.registration?.waitlistOnly||x.salesPurpose?.decision==='privacy'||권리행인가(x))continue;
    const when=sent.get(x.id)?.at;
    const isQuote=Number.isFinite(when)&&when<=now&&when>=시각읽기(x.createdAt)&&
      quotes?.get(x.id)?.some(v=>v.confirmed?when===v.at:Math.abs(when-v.at)<300000);
    if(isQuote)stats.발송확인견적++;
    if(x.status==='closed'||x.salesOutcome?.contract||x.salesPurpose?.decision!=='product'||x.salesPurpose?.eligible!==true)continue;
    const consult=x.salesOutcome?.consultation;
    const since=typeof consult==='string'?Date.parse(consult+'T00:00:00+09:00'):NaN;
    if(Number.isFinite(since)&&since<=now-3*DAY&&(!x.salesOutcome.checkedOn||x.salesOutcome.checkedOn<offset(seoul(now),2))){
      stats.상담후확인++;priority.add(x.id);
    }else if(isQuote&&!consult&&when<=now-2*DAY&&(!x.salesOutcome?.checkedOn||x.salesOutcome.checkedOn<offset(seoul(now),1))){
      stats.견적후확인++;priority.add(x.id);
    }
    if(!when&&!['replied','closed'].includes(x.status)&&ageHours(시각읽기(x.createdAt),now)>=24)stats.답장하루경과++;
  }
  stats.우선확인=priority.size;
  return stats;
}

export async function signals(now,{client,local=process.env.LOCALAPPDATA}={}){
  const result={공식문의60일:null,댓글7일:null,후속:null,승인:null};
  try{result.승인=approvalAge(readJson(path.join(local,'synk','telegram-actions','state.json')).items,now);}catch{}
  try{
    client??=await (await import('../작업실예약.js')).default.connect();
  }catch{return result;}
  async function inquiries(){
    const {문의목록,발송기록}=await import('../문의답장/실행.mjs');
    const rows=await 문의목록(client),sent=await 발송기록(client);
    const {접수,사전예약,상품문의,발송,상담,계약,용도미확인}=접수집계(rows,sent,now);
    result.공식문의60일={접수,사전예약,상품문의,발송,상담,계약,용도미확인};
    let cards=null;
    try{
      const folder=path.join(local,'synk','문의답장');
      if(fs.existsSync(path.join(folder,'원장.json')))cards=원장읽기(folder).cards;
    }catch{}
    result.후속=followupCounts(rows,sent,cards,now);
  }
  async function comments(){
    const ws=await client.get('/api/social/workspace');
    if(Array.isArray(ws?.inbox))result.댓글7일=socialSignals(social.normalizeRows(ws),now);
  }
  // 댓글 조회는 문의와 독립이다. 발송 기록은 문의 목록 뒤에 대조하고 실패한 쪽만 미확인으로 둔다.
  await Promise.allSettled([inquiries(),comments()]);
  return result;
}

export function channelReport({댓글7일:x,승인:a,후속:f}){
  const list=o=>Object.entries(o).map(([k,v])=>k+' '+v+'건').join(', ')||'없음';
  const num=x=>x==null?'미확인':x+'건';
  return ['## 답장과 고객 반응','',
    a?'승인 대기 '+a.대기+'건 중 24시간 경과 '+a.하루경과+'건. '+(a.최장시간==null?'':'가장 오래 기다린 답장 '+a.최장시간+'시간. ')+(a.시각미확인?'시각 미확인 '+a.시각미확인+'건.':''):'승인 대기 시간 미확인',
    f?'확인된 상품 문의 중 미발송 24시간 경과 '+num(f.답장하루경과)+'. 견적 발송 대조 '+num(f.발송확인견적)+', 48시간 뒤 경과 확인 '+num(f.견적후확인)+', 상담 3일 뒤 진행 확인 '+num(f.상담후확인)+'.':'문의 후속 기록 미확인',
    '',...(x?[
      '최근 7일 수신함에서 본 Meta 공개 댓글 '+x.수집댓글+'건 중 구매 관련 질문 후보 '+x.구매질문+'건, 미처리 '+x.미처리질문+'건. 공식 접수와 구분합니다.',
      '질문 분류  '+list(x.유형)+'. 구매 질문이 보인 채널  '+list(x.채널)+'.',
      ...Object.entries(x.반복요청||{}).map(([k,n])=>'- '+k+' 관련 댓글 '+n+'건. 다음 검증 후보는 '+({
        사용법:'한 장짜리 실습 안내',신청:'신청 절차를 보여 주는 교육 체험',제작의뢰:'업종별 15초 제작 예시',
        체험:'바로 따라 하는 시연',가격:'기본 제공 범위와 추가 작업 비교',견적:'견적 준비 체크리스트'
      }[k]||'도입 준비 안내')+'입니다.'),
      '평판 확인  '+list(x.주의)+'. 미처리 주의 '+x.미처리주의+'건. 별도 사람 확인 표시 '+x.사람확인+'건.',
      ...Object.entries(x.주의).filter(([,n])=>n>=2).map(([k,n])=>k+' 관련 표현이 '+n+'건입니다. 담당자가 원문과 안내 내용을 대조해 주세요.'),
      '공개 댓글에서 표현을 찾은 결과입니다. 같은 사람이 여러 번 썼을 수 있고, 게시물 첫 24시간 통계와 수집 기간이 다릅니다.',
      '[소셜 수신함 열기](https://workspace.synk.im/?tab=social&section=inbox)'
    ]:['소셜 수신함 미확인']),''].join('\n');
}
