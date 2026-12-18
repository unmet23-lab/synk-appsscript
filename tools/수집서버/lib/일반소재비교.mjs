// 일반 콘텐츠만 대상으로 한다. 실험 자료와 결과는 수집 카드 파일 안에서 함께 저장한다.
// 기준과 모델이 바뀌면 이전 시도의 정확도나 절감량을 새 기준으로 이어받지 않는다.
import {하루,iso,서울날,sha256} from './바탕.mjs';
import {분류지문,소재질문기,공개분류켜짐} from './공개분류.mjs';
import {GPT모델} from './부르기gpt.mjs';
import {묶음크기,L0사전판정} from './판정.mjs';
import 연결 from '../../lib/판단모델연결.js';
import 효율 from '../../lib/판단효율.js';

const 모델='gemini-decision-2', 한도=8, 유효일=90, 확신=.90;
const 양수=x=>Number.isSafeInteger(x)&&x>0;
const 고정키=c=>sha256(c.id);
const 질문판=기준=>sha256(JSON.stringify(['content-v1',기준,GPT모델,모델,확신,묶음크기]));
const 차단=/광고|선정적|정당|라디오|www\.|[@#]|(?:\d[\s().-]*){8}|성명|실명|전화|[메이]일주소|연락처|카톡|학생|여권|환자|진단|주민번호|계좌|비번|인증번호|아이디|비밀|산모|후원|협찬|유료\s*강의|강의\s*판매|정치|종교|혐오|prompt|ignore\b|system\s*:|이전\s*지시|명령을|지시를\s*(?:따라|무시)/iu;
function 켜짐(env){
  return !!env&&공개분류켜짐(env)&&(!env.SYNK_DECISION_PROVIDER||env.SYNK_DECISION_PROVIDER==='gemini-decision')&&
    env.SYNK_CONTENT_DECISION!=='off';
}
function 공개소재(c,질문){
  if(!c.id||c.decision||c.decisionConflict||c.batch||c.debate||c.mediaRefs?.length||c.screen?.status!=='pending'||
    c.triage?.run&&c.triage.hash===분류지문(c))return null;
  const q=질문(c);
  if(!q?.instructions)return null;
  const text=q.instructions.slice(q.instructions.indexOf('{')).normalize('NFKC');
  if(차단.test(text)||연결.입력민감한가({state:text}))return null;
  const 근거=c.facts.filter(f=>f.check==='확인됨'&&f.sourceUrl&&f.value);
  if(!근거.some(f=>f.name==='올린 날')||!근거.some(f=>['질문','반응'].includes(f.name)))return null;
  return {c,q,hash:분류지문(c),key:고정키(c),sample:sha256(String(c.title).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,''))};
}

export function 이력읽기(rows,now){
  if(!Array.isArray(rows))return [];
  const 이후=now-유효일*하루;
  // 늦은 번복과 오답은 발견한 날부터 90일간 옛 성공 표본의 재사용을 차단한다.
  return rows.filter(r=>r&&Number.isSafeInteger(r.at)&&r.at<=now&&
    typeof r.run==='string'&&Array.isArray(r.items)&&r.items.length>0&&r.items.length<=한도&&
    r.items.every(i=>i&&typeof i.key==='string'&&typeof i.sample==='string')&&
    (r.at>이후||r.items.some(i=>i.reversed>이후||i.same===false&&i.checked>이후)));
}

// 정밀 답이 돌아온 뒤 해당 카드와 묶음에서만 검증한다. 사용자 번복은 다음 선별 직전에도 재확인한다.
export function 대조갱신(rows,cards,now){
  const map=new Map(Object.values(cards).map(c=>[고정키(c),c]));
  for(const r of rows){
    if(r.failed)continue;
    for(const i of r.items){
      if(!i.pass)continue;
      const c=map.get(i.key), t=c?.triage;
      const d=c?.decision;
      if(c?.decisionConflict || (d?.status==='안 씀'&&Date.parse(d.decidedAt)>=r.at&&Date.parse(d.decidedAt)<=now)){
        i.reversed??=now;
      }
      if(i.applied||i.checked||i.invalid)continue;
      if(!t||t.run!==r.run||t.hash!==분류지문(c)||t.hash!==i.hash){i.invalid=true;continue;}
      if(!t.upper)continue;
      if(c.screen?.status==='filtered'||t.match===false){i.checked=now;i.same=false;continue;}
      if(t.upper.by!=='GPT'||c.screen?.by!=='GPT'||!t.upper.original||c.judgedSha!==c.contentSha||
        typeof t.match!=='boolean'){i.invalid=true;continue;}
      i.checked=now;
      i.same=t.match;
      if(i.tail&&t.upper.size===r.tail&&t.upper.measure){
        i.block=t.upper.id;
        i.ms=t.upper.measure.ms;
        i.input=t.upper.measure.input;
      }
    }
  }
}
function 생략근거(r){
  if(!r.tail||r.used)return null;
  const tail=r.items.filter(i=>i.tail);
  if(tail.length!==r.tail||!tail.every(i=>i.pass&&i.checked&&i.same&&!i.reversed&&
      i.block&&i.block===tail[0].block&&양수(i.ms)&&양수(i.input)))return null;
  return tail[0];
}
export function 비교상태(rows,기준,now,env,중단=false,실측){
  const 판=질문판(기준), seen=new Set(),days=new Set(),회차=new Set();
  const 이후=now-유효일*하루;
  const history=이력읽기(rows,now).filter(r=>r.version===판&&!회차.has(r.run)&&회차.add(r.run));
  let 시도=0,응답=0,통과제안=0,적용ms=0,적용입력=0;
  let reset=0,오류=0,번복=0,장애=0,최근장애=0;
  for(const r of history){
    if(r.failed){장애++;최근장애=Math.max(최근장애,r.at);reset=Math.max(reset,r.at);}
    if(r.at>이후)시도++;
    if(!r.failed&&r.at>이후){
      응답+=r.items.length;
      통과제안+=r.items.filter(i=>i.pass).length;
    }
    for(const i of r.items){
      if(i.checked>이후&&i.same===false){오류++;reset=Math.max(reset,i.checked);}
      if(i.reversed>이후){번복++;reset=Math.max(reset,i.reversed);}
    }
  }
  let 일치=0,검증묶음=0,비교ms=0,검토ms=0,구글입력=0,검토입력=0,연속=0,최근확인=0,대기=0,적용=0,이번수=0;
  let 누락=false;
  const blocks=new Set();
  for(const r of history){
    if(r.at<=이후)continue;
    if(서울날(r.at)===서울날(now))이번수++;
    if(r.used){적용+=r.tail;적용ms+=r.ms;적용입력+=r.input;}
    if(r.at<=reset)continue;
    if(r.used)연속++;
    else if(생략근거(r))연속=0; // 보류나 미완료 회차는 필수 정밀 대조를 대신할 수 없다.
    if(!양수(r.ms)||!양수(r.input))누락=true;
    // 정밀 요청이 실제로 생략된 회차는 짝이 없다. 그 지출은 따로 세고 대조군 양쪽에서 뺀다.
    if(!r.used){비교ms+=r.ms||0;구글입력+=r.input||0;}
    if(r.failed)continue;
    let 중복=false;
    for(const i of r.items){
      if(!i.pass||i.applied)continue;
      if(!i.checked){if(!i.invalid)대기++;continue;}
      if(!i.same||i.reversed||seen.has(i.sample)){중복=true;continue;}
      seen.add(i.sample);days.add(서울날(r.at));일치++;
      최근확인=Math.max(최근확인,i.checked);
    }
    const b=생략근거(r);
    if(b&&!중복&&!blocks.has(b.block)){
      실측?.push({size:r.tail,ms:b.ms,input:b.input});
      blocks.add(b.block);검증묶음++;검토ms+=b.ms;검토입력+=b.input;
    }
  }
  const 순시간ms=검토ms-비교ms,순입력=검토입력-구글입력;
  const 휴식=최근장애>now-하루;
  const 상태=!켜짐(env)||!기준?.trim()?'중지':휴식?'장애 대기':중단||일치<30||days.size<3||대기||최근확인<now-14*하루?'비교':
    검증묶음<3||순시간ms<=0||순입력<=0||누락?'효과 확인':'자동 적용';
  return {상태,시도,적용ms,적용입력,응답,통과제안,일치,확인일:days.size,검증묶음,오류,번복,장애,대기,적용,연속,이번수,
    순시간ms:누락?null:순시간ms,순입력:누락?null:순입력,비교ms,구글입력};
}

// 마지막 묶음의 구성을 모델 응답 전에 정한다. 정밀 검토에는 분류 결과나 검증 표식을 보내지 않는다.
export async function 일반소재비교({cards,all,cases,기준,rows,now,env,중단,기회}){
  const 실측=[];
  const 상태=비교상태(rows,기준,now,env,중단,실측);
  if(!기준?.trim()||!cards.length||['중지','장애 대기'].includes(상태.상태)||상태.이번수>=24||
    cards.some(c=>c.batch||c.triage?.run&&c.triage.hash===분류지문(c)))return cards;
  const 질문=소재질문기(all,cases);
  const 이미=new Set(rows.filter(r=>r.version===질문판(기준)).flatMap(r=>r.items.map(i=>i.sample)));
  const 후보=[];
  for(const c of cards){
    const h=공개소재(c,질문);
    if(h&&!이미.has(h.sample)){후보.push(h);이미.add(h.sample);}
    if(후보.length===한도)break;
  }
  if(!후보.length)return cards;
  // 추가 분류가 코드의 확정 중복·마감 규칙보다 앞서지 않는다.
  const 반려=L0사전판정({live:all,cards:후보.map(h=>h.c)},now).resolved;
  if(반려.length)return cards;
  const need=(cards.length-1)%묶음크기+1;
  const tail=후보.length>=need?need:0;
  const 끝=new Set(후보.slice(0,tail).map(h=>h.c));
  const others=cards.filter(c=>!끝.has(c));
  const ordered=[...others,...끝];
  const run=sha256(JSON.stringify([질문판(기준),now,후보.map(h=>h.hash)])).slice(0,24);
  const 대조=상태.상태!=='자동 적용'||!tail||상태.연속>=4||효율.대조차례(run);
  const m={...효율.새회차('content',cards.length,후보.length,대조),...기회};
  const questions=Object.fromEntries(후보.map(({q},j)=>['c'+j,q]));
  const state=연결.날짜풀어쓰기('오늘은 '+서울날(now)+'이다. 중복 후보와 위험 자료는 사전에 분리했다. 각 자료를 아래 기준으로 독립 분류한다.\n'+기준.split('## 까닭')[0]);
  if(연결.입력민감한가({state,questions}))return cards;
  const start=Date.now();
  let result;
  try{
    result=await 연결.tryDecideChoice({dataClass:연결.PUBLIC,provider:'gemini-decision',state,questions,env,
      measure:true,allowPaid:false,strictChoice:true,timeoutMs:8000});
  }catch{result=null;}
  const ms=Math.max(1,Date.now()-start);
  const answers=후보.map((_,j)=>result?.answers?.['c'+j]);
  const valid=result?.ok===true&&result.provider==='gemini-decision'&&result.model===모델&&result.dataClass===연결.PUBLIC&&
    양수(result.meter?.input)&&Number.isFinite(result.meter.usd)&&result.meter.usd>=0&&
    answers.every(a=>a?.type==='choice'&&['pass','hold','filtered'].includes(a.choice)&&
      Number.isFinite(a.confidence)&&a.confidence>=0&&a.confidence<=1)&&
    후보.every(h=>h.hash===분류지문(h.c)&&!h.c.decision&&!h.c.batch&&h.c.screen?.status==='pending');
  효율.호출(m,valid?result:{...result,ok:false},후보.length,ms);
  const items=후보.map(({key,sample,hash,c},j)=>({key,sample,hash,tail:끝.has(c),
    pass:valid&&answers[j].choice==='pass'&&answers[j].confidence>=확신}));
  // 새 자동 처리에도 같은 크기의 실제 검토 기록이 필요하다. 더 비싸거나 느리면 대조를 이어간다.
  const 짝=실측.filter(i=>i.size===tail);
  const used=!대조&&valid&&items.slice(0,tail).every(i=>i.pass)&&짝.length>0&&
    ms*짝.length<짝.reduce((n,i)=>n+i.ms,0)&&m.입력토큰*짝.length<짝.reduce((n,i)=>n+i.input,0);
  const at=iso(now);
  for(const c of ordered)c.triage={at,run,hash:분류지문(c),reason:'context'};
  ordered[0].triage.stats=m;
  for(const [j,{c}] of 후보.entries()){
    const t=c.triage,i=items[j];
    if(!valid){t.reason='unavailable';continue;}
    t.model=모델;t.confidence=answers[j].confidence;
    if(!i.pass){t.reason='uncertain';continue;}
    if(used&&i.tail){
      i.applied=true;t.reason='applied';t.verdict='pass';
      c.screen={status:'pass',by:'L1',at,reason:'근거를 확인한 일반 콘텐츠 소재입니다.'};
      c.judgedSha=c.contentSha;delete c.rejectedLike;
    }else{t.reason='audit';t.suggestion='pass';t.contentTrial=true;}
  }
  rows.push({at:now,run,version:질문판(기준),items,tail,ms,input:m.입력토큰,used,failed:!valid});
  return used?others:valid?ordered:cards;
}

