// 공개 원문 판정과 발송 권한은 기존 담당이 보유한다. 이 모듈은 PC 보고용이다.
import path from 'node:path';
import fs from 'node:fs';
import brief from '../lib/영상의뢰구분.cjs';
import {salesOrder} from './수주순서.mjs';
import {key,publicUrl} from './선별.mjs';

const phrases=[
  ['제품 출시',/신제품|신규 출시|론칭|런칭|launch(?:ed|ing)?\b/i,'제품 사용 전후를 보여 주는 세로 영상과 외국어 자막 시연'],
  ['개점',/개점|개업|신규 매장|오픈 예정|개관|grand opening/i,'매장 방문 동선을 보여 주는 영상과 외국어 체험 안내'],
  ['사업 확장',/투자 유치|투자유치|증설|사업 확장|funding round/i,'신규 인력용 업무 교육과 솔리오의 반복 문의 정리 시연'],
  ['전환 수요',/대안 탐색|갈아타|이전하고|대체 제품|switching (?:from|to)|looking for an alternative/i,'가상 문의 세 건을 솔리오로 옮겨 누락과 중복 비교']
];
const deliverables={
  PULSE:'광고 첫 장면 두 가지와 다국어 자막을 비교하는 15초 영상',
  ACADEMY:'교육용 실습 한 문제와 같은 업무를 자동화한 솔리오 시연',
  SOLIO:'가상 의뢰를 중복 없이 정리해 견적 초안까지 만드는 시연',
  LIFE:'방문객이 현장에서 써 보는 한국어 대화와 다국어 안내 영상'
};
const listing=/(?<![가-힣])상시(?!\s*제휴\s*신청)|연중상시|상시\s*(?:모집|등록|접수|매칭|가입)|인재풀|파트너\s*풀|플랫폼\s*등록|talent pool|creator network|join our network/i;
const vacancy=/직원 채용|정규직|계약직|근무지|개인만|개인\s*채용|\bfull[- ]time\b|employee only|no agencies|individuals only|hiring\]|\bsalary\b/i;
const geography=/거주자|거주 필수|지역 제한|소재지 제한|소재 업체|\b(?:only|must be|restricted to)\s+(?:in|based|located|residing|residents?|applicants?|candidates?)\b|\b(?:candidates?|applicants?|residents?|freelancers?|agenc(?:ies|y)|vendors?|editors?|contractors?)\s+(?:(?:based|located|residing) )?in\b|\b(?:india|europe|us|uk|canada|australia|latam|country|region|local|residents?)\s+only\b/i;
const disallow=/AI\s*(?:사용|활용)?\s*(?:금지|불가)|no (?:generative )?ai\b|ai (?:is )?(?:not allowed|prohibited)/i;
const confirmed=/제작\s*(?:의뢰|요청|외주)|제안요청|입찰|용역|발주\s*공고|외주\s*(?:의뢰|모집)|제작사\s*모집|request for proposal|\brfp\b/i;

export function fit(c,day,foreign=false){
  const facts=Array.isArray(c.facts)?c.facts.flatMap(f=>[f?.name,f?.value,f?.quote]):[];
  const s=[c.title,c.evidence,c.signal,c.channel,c.summary,c.eligibility,c.budget,...facts].filter(x=>typeof x==='string').join(' ').normalize('NFKC');
  const type=phrases.find(([,re])=>re.test(s));
  const issues=[];
  if(c.deadline&&c.deadline<day)issues.push('마감 지남');
  if(c.aiClause==='prohibited'||disallow.test(s))issues.push('AI 제한');
  if(listing.test(s))issues.push('상시 등록');
  const foreignBrief=foreign?brief.영상의뢰(c):null;
  if(foreign?foreignBrief.vacancy:vacancy.test(s))issues.push('인력 채용 조건');
  if(geography.test(s)||/\b(based|located|residing) in\b/i.test(c.eligibility||''))issues.push('지역 제한 확인');
  if(type&&!confirmed.test(s))issues.push('발주 전 신호');
  if(foreign){
    if(!c.eligibility?.trim?.()||/미확인|미정|unknown|not specified/i.test(c.eligibility))issues.push('참가 자격 미확인');
    if(!/^\d{4}-\d\d-\d\d$/.test(c.deadline)||!Number.isFinite(Date.parse(c.deadline))||new Date(c.deadline).toISOString().slice(0,10)!==c.deadline)issues.push('마감 미확인');
    else if(c.deadline===day)issues.push('마감 시각 확인');
    if(c.aiClause!=='allowed'&&c.aiClause!=='prohibited')issues.push('AI 허용 미확인');
    if(!foreignBrief.priced)issues.push('예산 미확인');
  }
  const source=publicUrl(c.url)||publicUrl(c.officialUrl);
  // 같은 주소가 재사용돼도 예전 증빙은 새 공고에 승계하지 않는다.
  // 외부 조사자의 요약 문장은 달라질 수 있다. 원문 인용과 조건은 그대로 대조하고 위험 표시는 모든 요약에서 합친다.
  const material=foreign?[c.title,c.organizer,c.officialUrl,c.eligibility,c.budget,
    Array.isArray(c.facts)?c.facts.map(x=>JSON.stringify([x?.name,x?.value,x?.quote,x?.sourceUrl])).sort():[]]:s;
  const stamp=key(JSON.stringify([source,c.org,c.product,c.route,c.date,c.deadline,c.aiClause,c.idea,c.sourceVersion,material]));
  return {stamp,issues,...(foreign?{project:foreignBrief.project,recurring:foreignBrief.recurring}:{}),signal:type?.[0]||'기존 경로',sample:type?.[2]||deliverables[c.product]||deliverables.PULSE};
}

export function estimate(v){
  if(!v||!['KRW','USD','EUR','JPY'].includes(v.currency))return null;
  const {revenue,minutes,hourly,other,currency}=v;
  if(![revenue,minutes,hourly,other].every(x=>Number.isSafeInteger(x)&&x>=0)||
    !revenue||!minutes||!hourly||minutes>525600||!Number.isSafeInteger(minutes*hourly))return null;
  const cost=Math.ceil(minutes*hourly/60)+other;
  if(!Number.isSafeInteger(cost))return null;
  return {minutes,cost,contribution:revenue-cost,currency};
}

const checks={eligible:'참가 자격',capacity:'납품 인력과 일정',budget:'예산 근거',application:'접수 방법과 마감'};
export function review(item,proof,day){
  const {id,fit:f,row}=item;
  const notes=[...f.issues];
  if(row.최근원문미확인)notes.push('최근 원문 미확인');
  if(row.서버와중복)notes.push('해외 담당과 중복');
  if(row.장부대조||item.plan)notes.push('기획 장부 중복');
  if(row.마감까지!=null&&row.마감까지<=0)notes.push('마감 시각 확인');
  if(!['초안 검토','조건 확인'].includes(row.상태))notes.push('조사 또는 기존 후속');
  const record=proof?.[id];
  const current=!row.최근원문미확인&&!!record&&record.stamp===f.stamp&&record.day===day;
  if(!current&&(row.근거변경||item.revised))notes.push('공고 조건 또는 근거 재확인');
  if(record&&!current)notes.push('원문 또는 기준일 변경');
  for(const [name,label] of Object.entries(checks)){
    if(!current||record[name]!==true)notes.push(label+(current&&record[name]===false?' 불충족':' 미확인'));
  }
  if(item.videoRequest){
    for(const [k,label] of Object.entries({original:'발주처 원문',permission:'AI 사용 조건',remote:'원격 납품',credentials:'인력과 실적 요건'})){
      if(!current||record[k]!==true)notes.push(label+(current&&record[k]===false?' 불충족':' 미확인'));
    }
  }
  const model=current?estimate(record):null;
  if(!model)notes.push('원가 미확인');
  else if(model.contribution<=0)notes.push('예상 이익 없음');
  return {id,stamp:f.stamp,notes,model,signal:f.signal,sample:f.sample,ready:!notes.length};
}

export function collaboration({day,ranked,flow,trials,dir,missing=false}){
  let proof=null,error=false;
  try{
    proof=JSON.parse(fs.readFileSync(path.join(dir,'검토근거.json'),'utf8'));
    if(!proof||typeof proof!=='object'||Array.isArray(proof))throw Error();
  }catch(e){error=e.code!=='ENOENT';}
  const rows=ranked.filter(x=>x.fit&&['lead','partner'].includes(x.row.구분)).map(x=>review(x,missing?null:proof,day));
  const overseas=[];
  for(const x of flow.video||[]){
    if(!x.fit||x.issues.length||x.extra?.length||!x.fit.project||ranked.some(y=>y.id===x.id))continue;
    const row={상태:'조건 확인',마감까지:(Date.parse(x.deadline)-Date.parse(day))/86400000};
    const z=review({id:x.id,fit:x.fit,row},missing?null:proof,day);
    if(proof?.[x.id]?.original!==true){z.ready=false;z.notes.push('발주처 원문 미확인');}
    overseas.push(z);
  }
  const order=salesOrder({day,ranked,flow,events:trials.events,rows,overseas,missing:missing||error});
  const specific=new Set(ranked.filter(r=>r.videoRequest).map(r=>r.id));
  const form=Object.fromEntries([...rows,...overseas].map(({id,stamp})=>[id,{day,stamp,...(specific.has(id)?{original:null,permission:null,remote:null,credentials:null}:{}),...(overseas.some(x=>x.id===id)?{original:null}:{}),eligible:null,capacity:null,budget:null,application:null,
    currency:null,revenue:null,minutes:null,hourly:null,other:null}]));
  const chosen=ranked.find(x=>x.id===trials.activeId);
  const video=flow.video;
  const focus=chosen?.fit?{신호:chosen.fit.signal,시연:chosen.fit.sample,확인조건:chosen.fit.issues}:null;
  const summary={검토대상:rows.length,근거충족:rows.filter(x=>x.ready).length,
    비용미확인:rows.filter(x=>!x.model).length,이익부족:rows.filter(x=>x.model?.contribution<=0).length,
    해외영상:video?{확인:video.length,조건보류:video.filter(x=>x.issues.length||x.extra?.length).length}:null};
  const lines=['## 오늘의 수주 검토','',
    '국내 수주와 제휴 후보 '+rows.length+'건 중 자격과 납품 조건 및 예상 이익에 근거가 있는 후보 '+summary.근거충족+'건입니다. 제출과 연락은 별도 승인 사항입니다.',
    ...(error?['비공개 검토 근거를 읽지 못해 추천을 보류했습니다.']:[])];
  if(rows.length)lines.push('검토 자료는 [당일 빈 양식](./'+day+'.검토양식.json)을 참고하세요. 확인하지 못한 항목은 비워 둡니다.');
  for(const x of rows){
    const v=x.model;
    lines.push('- '+x.id+' / '+x.stamp+'  '+x.signal+'  '+(x.ready?'오리진 검토 대기':x.notes.join(', ')),
      '  - 시연 후보  '+x.sample,
      '  - '+(v?'예상 '+v.minutes+'분, 직접 원가 '+v.cost+' '+v.currency+', 예상 매출에서 직접 원가를 뺀 금액 '+v.contribution+' '+v.currency:'예상 시간, 원가, 수익 미확인'));
  }
  lines.push('',video?'해외 영상 '+video.length+'건 중 조건 확인이 필요한 공고 '+summary.해외영상.조건보류+'건입니다.':'해외 영상 원본을 받지 못했습니다.',
    ...(video||[]).map(x=>'- '+x.id+'  '+(x.fit?.recurring&&!x.issues.includes('인력 채용 조건')?'정기 납품 검토  ':'')+([...x.issues,...(x.extra||[])].join(', ')||'발주처 원문과 자격 및 납품 조건 검토')));
  return {focus,summary,lines,order,reviews:[...rows,...overseas],id:chosen?.id,stamp:chosen?.fit?.stamp,form,error};
}

// 실험 선택과 모델 의견이 같은 후보에 붙는지 최종 보고에서 확인한다.
export function nextAction(h,analysis,result,missing,expired=false){
  if(!h)return [];
  const verdict=analysis?.assessment?.verdict;
  const message=missing||h.error?'자료 보완 후 다시 검토':
    !h.id?'새 실험 대상 없음':!result?.idea||result.local?'그록 제안 미확인':
    !analysis?.assessment?.check&&analysis?.assessment?.hold?'PC '+analysis.assessment.local+' 사유인 '+analysis.assessment.hold+' 확인':
    !analysis?.assessment?.check?(expired?'뮤즈 만료, PC 기준으로 내부 시연 검토':'뮤즈 응답 미확인, PC 기준 참고'):
    verdict==='검토'?'오리진이 비교 실험의 진행 여부 검토':
    verdict==='수정'?'그록이 다음 기획에서 제안 수정':'판단 보류';
  return [...h.lines,'','**다음 행동**  '+(h.id?h.id+'  ':'')+message+'. 이 판단은 내부 실험에만 적용합니다.',''];
}
