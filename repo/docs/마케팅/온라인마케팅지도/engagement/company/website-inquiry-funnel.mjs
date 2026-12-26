import {canReadChannel,canWriteChannel} from './organization.mjs';
import {websiteInquiryRegistration} from './website-inquiry-registration.mjs';

const UNKNOWN='경로 미확인';
export const inquiryChannels=Object.freeze(['인스타그램','유튜브','틱톡','스레드','페이스북','X','링크드인','블로그','구글','네이버','빙','다음','그 밖의 검색','ChatGPT','퍼플렉시티','Gemini','Copilot','Claude','그록','뉴스레터','지인 추천','공유 링크','직접 입력','다른 사이트','기타']);
const tags = new Map(Object.entries({
  instagram:'인스타그램',ig:'인스타그램',youtube:'유튜브',yt:'유튜브',tiktok:'틱톡',threads:'스레드',facebook:'페이스북',fb:'페이스북',x:'X',twitter:'X',linkedin:'링크드인',blog:'블로그',
  google:'구글',naver:'네이버',bing:'빙',daum:'다음',chatgpt:'ChatGPT',perplexity:'퍼플렉시티',gemini:'Gemini',copilot:'Copilot',claude:'Claude',grok:'그록',newsletter:'뉴스레터'
}));
const DAY=86400000;
const bad=(message,status=400)=>Object.assign(new Error(message),{status,code:'INQUIRY_FUNNEL_INVALID'});
const datePattern=/^20\d\d-\d\d-\d\d$/;
function validDate(value){
  return typeof value==='string'&&datePattern.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
}
function koreanDay(at){return new Date(Date.parse(at)+9*3600000).toISOString().slice(0,10);}
export function formInquiryChannel(value){return inquiryChannels.includes(value)?value:null;}
function withPurpose(fact,suspected,decision){
  const known=['product','privacy','other'].includes(decision)?decision:null;
  // Both supported sources collect free text. A service area or acquisition channel does not attest sales intent.
  return {...fact,purpose:{suspected,decision:known,eligible:known==='product',pending:!known}};
}
export function eligibleFact(candidate){return candidate?.purpose.eligible?candidate:null;}
export function formInquiryCandidate(data,classification,decision) {
  if(classification?.isTest||classification?.category==='test')return null;
  const registration=websiteInquiryRegistration({...data,classification});
  if(registration&&!registration.hasNote)return null;
  // 'direct' is a fallback emitted by older forms, not a positive observation of a channel.
  const observed=formInquiryChannel(data.receivedChannel)||tags.get(registration?.source)||null;
  return withPurpose({createdAt:data.createdAt,observed},classification?.category==='privacy',decision);
}
export function formFunnelFact(data,classification,decision){return eligibleFact(formInquiryCandidate(data,classification,decision));}
export function directInquiryCandidate(store,user,row,clock,write=false,onInvalidDate=()=>{}) {
  if(user?.role!=='admin'||row?.source!=='website-inquiry'||!/^web-[a-f0-9]{64}$/.test(row.id))return null;
  let source;
  try{source=new URL(row.inquiryOrigin);}catch{return null;}
  if(!['https://synk.im','https://www.synk.im'].includes(source.origin))return null;
  const channel=store.get('channels',row.channelId);
  if(!channel||channel.hidden||channel.active===false||!(write?canWriteChannel:canReadChannel)(user,channel))return null;
  const receipt=store.get('socialInquiryReceipts',row.id);
  if(!receipt||receipt.deletedAt||Date.parse(receipt.createdAt)<=Date.parse(clock())-90*DAY)return null;
  const original=store.secret('social-inquiry:'+row.id);
  if(!original||/\[SYNK 기능 점검\s*[·-]\s*실제 문의 아님\]/.test(original.message||''))return null;
  if(!Number.isFinite(Date.parse(receipt.createdAt))){onInvalidDate();return null;}
  // A fallback destination account is not the customer's acquisition channel.
  const observed=row.inquiryClickId&&row.postId?tags.get(channel.platform)||null:null;
  return withPurpose({createdAt:receipt.createdAt,observed,outcome:receipt.salesOutcome},false,receipt.salesPurpose);
}
export function directFunnelFact(...args){return eligibleFact(directInquiryCandidate(...args));}
export function salesOutcomeView(fact,outcome,revision){
  if(!fact)return null;
  return {channel:outcome?.channel||fact.observed||UNKNOWN,overrideChannel:outcome?.channel||null,choices:inquiryChannels,
    consultation:outcome?.consultation??null,contract:outcome?.contract??null,checkedOn:outcome?.checkedOn||null,revision};
}
export function normalizeSalesOutcome(input,fact,at){
  const keys=['revision','channel','consultation','contract'];
  if(!input||Array.isArray(input)||keys.some(k=>!Object.hasOwn(input,k))||Object.keys(input).length!==keys.length||
    !(input.channel===null||formInquiryChannel(input.channel)))throw bad('확인한 유입 경로와 두 단계의 상태를 선택해 주세요.');
  const day=koreanDay(at),first=koreanDay(fact.createdAt);
  for(const key of ['consultation','contract']){
    const v=input[key];
    if(v!==null&&v!==false&&(!validDate(v)||v<first||v>day))throw bad('진행일은 접수일부터 오늘 사이의 실제 날짜로 입력해 주세요.');
  }
  return {channel:input.channel,consultation:input.consultation,contract:input.contract,checkedOn:day};
}
export function funnelPeriod(params,clock){
  const start=params.get('start'),end=params.get('end');
  if([...params.keys()].some(k=>!['start','end'].includes(k))||params.getAll('start').length!==1||params.getAll('end').length!==1||
     !validDate(start)||!validDate(end)||start>end||end>koreanDay(clock())||(Date.parse(end)-Date.parse(start))/DAY>365)
    throw bad('시작일과 끝일은 오늘까지 366일 이내의 한국 날짜로 선택해 주세요.');
  return {start,end};
}
export function directRetentionPeriod(start,end,at){
  const boundary=koreanDay(new Date(Date.parse(at)-90*DAY).toISOString());
  return {시작:boundary,범위:end<boundary?'범위 밖':start<=boundary?'일부':'전체'};
}
const counts=['문의','상담','계약','상담미확인','계약미확인'];
export function mergeSalesCounts(previous, addition){
  const result={채널:addition.채널};
  for(const key of counts)result[key]=(previous?.[key]??0)+addition[key];
  return result;
}
// Finalized form contributions contain only their receipt day, channel and counts.
export function salesContribution(fact){
  const outcome=fact.outcome;
  const row={채널:outcome?.channel||fact.observed||UNKNOWN,문의:1};
  for(const [key,label] of [['consultation','상담'],['contract','계약']]){
    const stage=outcome?.[key];
    row[label]=typeof stage==='string'?1:0;
    row[label+'미확인']=stage==null?1:0;
  }
  return {day:koreanDay(fact.createdAt),row};
}
export function funnelSummary(facts,{start,end,at,lastSync,receiptsLive,finalized=[]}) {
  const groups=new Map();
  let pendingPurpose=0;
  for(const fact of facts){
    const day=koreanDay(fact.createdAt);
    if(day<start||day>end)continue;
    if(fact.purpose&&!fact.purpose.eligible){
      if(fact.purpose.pending)pendingPurpose++;
      continue;
    }
    const {row}=salesContribution(fact);
    groups.set(row.채널,mergeSalesCounts(groups.get(row.채널),row));
  }
  for(const row of finalized)groups.set(row.채널,mergeSalesCounts(groups.get(row.채널),row));
  const rows=[...groups.values()].sort((a,b)=>b.문의-a.문의||a.채널.localeCompare(b.채널,'ko'));
  for(const row of rows)for(const key of ['상담','계약'])if(row[key+'미확인']===row.문의)row[key]=null;
  return {기준:'접수일',시작:start,끝:end,확인시각:at,양식수집시각:lastSync||null,용도확인대기:pendingPurpose,
    출처:'홈페이지 문의 양식과 SYNK 홈페이지 직접 접수증',직접접수보관일:90,직접접수연결:receiptsLive,채널별:rows};
}
