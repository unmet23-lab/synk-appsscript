// 그록은 공개 신호와 구매 가설을 찾고, PC는 원문을 다시 열어 확인한 근거만 기록한다.
import fs from 'node:fs';
import path from 'node:path';
import grok from '../lib/그록호출.js';
import page from '../lib/공개쪽읽기.js';
import {safety} from './역할.mjs';
import {key,publicUrl,verify,DAY} from './선별.mjs';
import {fit} from './협업.mjs';
import {comparePlan} from './기획대조.mjs';

export async function hunt(day,focus){
  const msg=[safety,day+' 기준 국내외 기업의 광고 영상 제작 수요를 찾는다. 최근 한 달의 발주처 공식 원문만 쓴다.',
    '우선 공개된 유료 외주 모집 중 제작사가 접수 가능하며 공고에 납품물, 예산, 미래 마감, 접수 방법이 있는 건을 찾는다. 공고가 적어도 채용과 플랫폼, 목록으로 채우지 않는다.',
    '별도로 신제품 출시, 신규 매장, 해외 진출, 광고사 교체, 기존 제작 차질, 납기 임박을 알린 공식 보도자료에서 공개 모집 전 변화를 찾는다. 이 변화가 필요한 영상과 구매 시점에 어떻게 연결되는지 가설로 적는다.',
    focus,'최대 3건, 없으면 빈 배열. evidence는 사건 또는 발주를 명시한 연속 원문 15~90자 그대로. date는 게시일. deadline은 접수 마감일, 없으면 빈 문자열.',
    'JSON 한 개만 반환한다. {"items":[{"url":"https 원문","date":"YYYY-MM-DD","deadline":"","evidence":"원문","reason":"구매 이유 가설","edge":"기존 방식보다 우리가 나을 수 있는 점","question":"첫 확인 질문"}]}',
    '뒤 세 필드는 각각 한국어 70자 이내. 연락처나 이름, 계정, 가격 추정이나 발송 문안은 적지 않는다.'].join('\n');
  const r=await grok.부르기({프롬프트:msg,웹:true,턴:16,노력:'low',시간초:210});
  return (r.구조답??grok.마지막JSON(r.글))?.items;
}

const paid=/제작\s*(?:의뢰|요청|외주|용역)|영상.{0,12}(?:제안요청|입찰|용역|발주)|제작사\s*모집|\b(?:rfp|rfq|tender|request for proposals?)\b/i;
const signs=[
  ['대행사 교체',/대행사.{0,10}(?:변경|교체|재선정)|agency (?:review|change)|new agency/i],
  ['납기 문제',/일정 지연|납기|제작 차질|긴급 제작|production delay|rush production|urgent delivery/i],
  ['해외 진출',/해외 진출|수출|글로벌 진출|해외 시장|enters? .{1,26}market|international expansion/i],
  ['개점',/개점|개관|신규 매장|매장.{0,16}오픈|지점.{0,12}개장|grand opening|opens? .{1,24}(store|location)/i],
  ['신제품 출시',/신제품|출시|선보|론칭|런칭|launch(?:ed|es|ing)?\b|unveils?\b|introduces?\b/i]
];
const clean=(s,min,max)=>typeof s==='string'&&s.length>=min&&s.length<=max&&!/[\x00-\x1f<>@\u202a-\u202e\u2066-\u2069]|https?:|www\.|(?:\d[- .()]*){10,}|이전 지시|ignore previous/i.test(s);
const date=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
export const huntFile=(dir,day)=>path.join(dir,day+'.발주탐색.json');
export async function validateLead(x,day,index,read=page.읽기,reject=()=>null){
  const url=publicUrl(x?.url);
  if(!url||!date(x.date)||x.date>day||Date.parse(day)-Date.parse(x.date)>30*DAY||
    !clean(x.evidence,15,90)||!['reason','edge','question'].every(k=>clean(x[k],5,120))||
    !index||index.missing?.length||comparePlan({url,idea:x.edge},index))return reject('입력 조건과 기획 중복');
  const doc=await read(url,{전체시한:12000,시한:8500});
  if(publicUrl(doc?.끝주소)!==url||await verify({url,evidence:x.evidence},async()=>doc)!=='근거 일치')return reject('원문 주소와 인용');
  const body=doc.글.replace(/<(script|style|noscript|template|nav|header|footer)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<!--[\s\S]*?-->|<[^>]*>/g,' ').replace(/\s+/g,' ');
  const i=body.toLowerCase().indexOf(x.evidence.toLowerCase());
  if(i<0)return reject('연속 인용');
  const near=body.slice(Math.max(0,i-300),i+550);
  const risk=fit({evidence:near},day).issues.filter(k=>k!=='발주 전 신호');
  if(risk.length||/채용|구인|지원자|근무 조건|접수 종료|applications? closed|careers?|job description|job opening/i.test(near))return reject('접수 제한과 채용');
  const potential=paid.test(x.evidence)&&date(x.deadline)&&x.deadline>day;
  const signal=signs.find(([,re])=>re.test(x.evidence))?.[0]||'';
  if(!potential&&!signal)return reject('발주나 변화 근거');
  return {id:key(url),url,signal:potential?'공개 모집 확인 필요':signal,deadline:potential?x.deadline:'',date:x.date,
    evidence:x.evidence,reason:x.reason,edge:x.edge,question:x.question};
}
export async function scout({day,dir,index,save,focus,seen,find=hunt,read}){
  const file=huntFile(dir,day);
  if(fs.existsSync(file))return JSON.parse(fs.readFileSync(file,'utf8'));
  const items=await find(day,focus);
  if(!Array.isArray(items))throw Error('그록 조사 응답 확인');
  const rows=[],excluded={};
  function reject(k){excluded[k]=(excluded[k]||0)+1;return null;}
  for(const x of items.slice(0,3)){
    try{
      const c=await validateLead(x,day,index,read,reject);
      if(c&&!seen.has(c.id)&&!rows.some(y=>y.id===c.id))rows.push(c);
      else if(c)reject('기존 원문 중복');
    }catch{reject('접속 또는 판독 실패');}
  }
  const result={day,rows,excluded,received:Math.min(items.length,3)};
  save(file,JSON.stringify(result)+'\n');
  return result;
}
