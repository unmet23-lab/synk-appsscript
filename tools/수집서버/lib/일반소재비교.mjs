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
const 질문판=기준=>sha256(JSON.stringify(['content-v2',기준,GPT모델,모델,확신,묶음크기]));
const 차단=/광고|선정적|정당|라디오|www\.|[@#]|(?:\d[\s().-]*){8}|성명|실명|전화|[메이]일주소|연락처|카톡|학생|여권|환자|진단|주민번호|계좌|비번|인증번호|아이디|비밀|산모|후원|협찬|유료\s*강의|강의\s*판매|정치|종교|혐오|prompt|ignore\b|system\s*:|이전\s*지시|명령을|지시를\s*(?:따라|무시)/iu;
function 켜짐(env){
  return !!env&&공개분류켜짐(env)&&(!env.SYNK_DECISION_PROVIDER||env.SYNK_DECISION_PROVIDER==='gemini-decision')&&
    env.SYNK_CONTENT_DECISION!=='off';
}
function 공개소재(c,질문){
  if(!c.id||c.decision||c.decisionConflict||c.batch||c.debate||c.mediaRefs?.length||c.screen?.status!=='pending'||
    c.triage?.run&&c.triage.hash===분류지문(c))return null;
  const 보완={};
  const q=질문(c,보완);
  if(!q?.instructions)return null;
  const text=q.instructions.slice(q.instructions.indexOf('{')).normalize('NFKC');
  if(차단.test(text)||차단.test(연결.날짜풀어쓰기(String(c.summary)).normalize('NFKC'))||연결.입력민감한가({state:text}))return null;
  const 근거=c.facts.filter(f=>f.check==='확인됨'&&f.sourceUrl&&f.value);
  if(!근거.some(f=>f.name==='올린 날')||!근거.some(f=>['질문','반응'].includes(f.name)))return null;
  return {c,q,route:보완.근거?'근거':보완.제목?'제목':'기본',hash:분류지문(c),key:고정키(c),sample:sha256(String(c.title).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,''))};
}

// 공개성 및 중복 사전 검사를 재현 시험과 실무에서 공유한다.
export function 소재후보(cards,all,cases,now){
  const 질문=소재질문기(all,cases);
  const 후보=cards.map(c=>공개소재(c,질문)).filter(Boolean);
  if(!후보.length)return [];
  const 제외=new Set(L0사전판정({live:all,cards:후보.map(h=>h.c)},now).resolved.map(i=>i.id));
  return 후보.filter(h=>!제외.has(h.c.id));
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
      const c=map.get(i.key), t=c?.triage;
      if(!i.applied&&!i.observed&&i.choice&&t?.upper?.original&&t.upper.by==='GPT'&&
        t.run===r.run&&t.hash===i.hash&&t.hash===분류지문(c)&&c.judgedSha===c.contentSha&&
        c.screen?.by==='GPT'&&['pass','filtered'].includes(c.screen.status)){
        i.observed=t.upper.duplicate?'duplicate':c.screen.status;
      }
      if(!i.pass)continue;
      const d=c?.decision;
      if(c?.decisionConflict || (d?.status==='안 씀'&&Date.parse(d.decidedAt)>=r.at&&Date.parse(d.decidedAt)<=now)){
        i.reversed??=now;
      }
      if(i.applied||i.checked||i.invalid)continue;
      if(!t||t.run!==r.run||t.hash!==분류지문(c)||t.hash!==i.hash){i.invalid=true;continue;}
      if(!t.upper){if(now-r.at>하루)i.invalid=true;continue;}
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
  if(!r.tail||r.used||r.audit===false)return null;
  const tail=r.items.filter(i=>i.tail);
  if(tail.length!==r.tail||!tail.every(i=>i.pass&&i.checked&&i.same&&!i.reversed&&
      i.block&&i.block===tail[0].block&&양수(i.ms)&&양수(i.input)))return null;
  return tail[0];
}
function 경로상태(rows,기준,now,env,중단=false,실측){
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
    // 응답 전에 뽑은 대조군만 양쪽에서 비교한다. 자동 처리 실패까지 포함한 전체 지출은 종료사유에서 본다.
    if(!r.used&&r.audit!==false){비교ms+=r.ms||0;구글입력+=r.input||0;}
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

const 분류경로=['기본','근거','제목'];
const 구간들=['80미만','80이상90미만','90이상'];
function 확신분포(rows){
  const bands=구간들.map(()=>({응답:0,보류:0,비교:0,일치:0,통과비교:0,통과일치:0,적용:0}));
  for(const r of rows){
    if(r.failed)continue;
    for(const i of r.items){
      if(!['pass','filtered','hold'].includes(i.choice)||!Number.isFinite(i.score))continue;
      const m=bands[i.score>=확신?2:i.score>=.8?1:0];
      m.응답++;
      if(i.applied){m.적용++;continue;}
      if(i.choice==='hold'){m.보류++;continue;}
      if(!['pass','filtered','duplicate'].includes(i.observed))continue;
      m.비교++;
      if(i.observed===i.choice)m.일치++;
      if(i.choice==='pass'){m.통과비교++;if(i.observed==='pass')m.통과일치++;}
    }
  }
  return bands;
}

// 새 판정 기준마다 독립적으로 한 번만 시험한다. 중단 기록은 90일 통계에서 사라져도 보존한다.
function 종료사유(history,now,s,진행){
  const 대조=history.filter(r=>!r.used);
  // 승인 이후의 재검증 기간만 첫 대조부터 센다. 최근 10회의 비용은 자동 적용 직후에도 확인한다.
  const 기산=진행.provenAt?대조.find(r=>r.at>진행.provenAt)?.at:대조.length?진행.start:null;
  const 기간=기산?now-기산-(진행.pausedMs||0):0;
  // 승인 기준은 번복 시 초기화한다. 실험 비용은 오답이나 장애가 나도 누락하지 않는다.
  const 마지막=대조.at(-1);
  if(s.대기&&마지막&&now-마지막.at<하루)return '';
  const 표본=history.slice(-10);
  if(표본.length>=10||기간>=30*하루){
    if(표본.some(r=>!r.failed&&(!양수(r.ms)||!양수(r.input))))return '순절감 없음';
    let 시간=0,입력=0;
    const blocks=new Set();
    for(const r of 표본){
      시간-=r.ms||0;입력-=r.input||0;
      // 실제 생략분은 사전에 확보한 같은 크기의 최소 실측값을 대용치로만 쓴다.
      if(r.used&&양수(r.referenceMs)&&양수(r.referenceInput)){
        시간+=r.referenceMs;입력+=r.referenceInput;
      }
      const b=생략근거(r);
      if(!r.active&&b&&!blocks.has(b.block)){시간+=b.ms;입력+=b.input;blocks.add(b.block);}
    }
    if(시간<=0||입력<=0)return '순절감 없음';
  }
  if(기산&&(대조.filter(r=>r.at>=기산).length>=60||기간>=85*하루))return '검증 한도';
  return '';
}

export function 비교상태(rows,기준,now,env,중단=false,제어={}){
  const 판=질문판(기준), seen=new Set();
  const data=이력읽기(rows,now).filter(r=>r.version===판&&!seen.has(r.run)&&seen.add(r.run));
  const 당일=data.filter(r=>서울날(r.at)===서울날(now)).length;
  const 장애대기=data.some(r=>r.failed&&r.at>now-하루);
  const 청구=data.some(r=>r.charged)||분류경로.some(k=>제어[k]?.version===판&&제어[k].stop==='청구 감지');
  const 경로=분류경로.map(route=>{
    const subset=data.filter(r=>r.route===route);
    const recent=subset.filter(r=>r.at>now-유효일*하루);
    const s=경로상태(subset,기준,now,env,중단);
    const 진행=제어[route]?.version===판?제어[route]:{version:판};
    if(청구)진행.stop='청구 감지';
    if(!진행.stop&&recent.length){
      진행.start??=recent[0].at;
      if(!양수(진행.start)||진행.start>now||진행.provenAt!=null&&!양수(진행.provenAt))throw Error('BAD_CONTENT_CONTROL');
      if(s.상태==='중지'){
        진행.pausedAt??=now;
      }else{
        if(진행.pausedAt){
          const 재개시작=진행.provenAt?recent.find(r=>!r.used&&r.at>진행.provenAt)?.at:진행.start;
          if(재개시작)진행.pausedMs=(진행.pausedMs||0)+Math.max(0,now-Math.max(진행.pausedAt,재개시작));
          delete 진행.pausedAt;
        }
        진행.stop=종료사유(recent,now,s,진행);
        if(!진행.stop&&s.상태==='자동 적용'){
          진행.provenAt=recent.at(-1).at;
          진행.pausedMs=0;
        }
      }
    }
    if(진행.stop||recent.length)제어[route]=진행;
    else if(제어[route]?.version===판)delete 제어[route];
    if(진행.stop)s.상태='자동 중단';
    else if(장애대기&&s.상태!=='중지')s.상태='장애 대기';
    return {...s,경로명:route,사유:진행.stop||'',구간:확신분포(recent)};
  });
  return {...경로[0],이번수:당일,경로,전체구간:확신분포(data.filter(r=>r.at>now-유효일*하루))};
}

// 정밀 검토자는 구글 응답을 보지 않는다. 경로와 생략 후보를 요청 전에 확정한다.
export async function 일반소재비교({cards,all,cases,기준,rows,now,env,중단,기회,제어={}}){
  const need=(cards.length-1)%묶음크기+1;
  if(!기준?.trim()||!cards.length||need>한도||!켜짐(env)||
    cards.some(c=>c.batch||c.triage?.run&&c.triage.hash===분류지문(c)))return cards;
  const 보고=비교상태(rows,기준,now,env,중단,제어);
  if(보고.이번수>=24||보고.경로.some(s=>s.사유==='청구 감지'||s.상태==='장애 대기'))return cards;
  const 이미=new Set(rows.filter(r=>r.version===질문판(기준)).flatMap(r=>r.items.map(i=>i.sample)));
  const 모음=분류경로.map(()=>[]);
  for(const h of 소재후보(cards,all,cases,now)){
    if(이미.has(h.sample))continue;
    이미.add(h.sample);
    모음[분류경로.indexOf(h.route)].push(h);
  }
  // 기존 자료로 줄일 수 없는 때만 다른 경로를 비교한다. 한 회차에 한 경로, 한 번만 보낸다.
  const index=모음.findIndex(h=>h.length>=need);
  if(index<0)return cards;
  const 후보=모음[index].slice(0,한도), route=분류경로[index];
  const 상태=보고.경로[index];
  if(['중지','자동 중단'].includes(상태.상태)||상태.대기)return cards;
  const tail=need;
  const 실측=[];
  경로상태(rows.filter(r=>r.route===route),기준,now,env,중단,실측);
  const 끝=new Set(후보.slice(0,tail).map(h=>h.c));
  const others=cards.filter(c=>!끝.has(c));
  const ordered=[...others,...끝];
  const run=sha256(JSON.stringify([질문판(기준),now,후보.map(h=>h.hash)])).slice(0,24);
  const 짝=실측.filter(i=>i.size===tail);
  const active=상태.상태==='자동 적용'&&짝.length>0;
  const 대조=!active||상태.연속>=4||효율.대조차례(run);
  const referenceMs=active?Math.min(...짝.map(i=>i.ms)):0;
  const referenceInput=active?Math.min(...짝.map(i=>i.input)):0;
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
  const charged=Number(result?.meter?.reportedUsd)>0;
  const valid=!charged&&result?.ok===true&&result.provider==='gemini-decision'&&result.model===모델&&result.dataClass===연결.PUBLIC&&
    양수(result.meter?.input)&&Number.isFinite(result.meter.usd)&&result.meter.usd>=0&&
    answers.every(a=>a?.type==='choice'&&['pass','hold','filtered'].includes(a.choice)&&
      Number.isFinite(a.confidence)&&a.confidence>=0&&a.confidence<=1)&&
    후보.every(h=>h.hash===분류지문(h.c)&&!h.c.decision&&!h.c.batch&&h.c.screen?.status==='pending');
  효율.호출(m,valid?result:{...result,ok:false},후보.length,ms);
  const items=후보.map(({key,sample,hash,c},j)=>({key,sample,hash,tail:끝.has(c),
    ...(valid&&{choice:answers[j].choice,score:answers[j].confidence}),
    pass:valid&&answers[j].choice==='pass'&&answers[j].confidence>=확신}));
  // 새 자동 처리에도 같은 크기의 실제 검토 기록이 필요하다. 더 비싸거나 느리면 대조를 이어간다.
  const used=!대조&&valid&&items.slice(0,tail).every(i=>i.pass)&&ms<referenceMs&&m.입력토큰<referenceInput;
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
  rows.push({at:now,run,version:질문판(기준),route,items,tail,ms,input:m.입력토큰,active,audit:대조,used,
    ...(used&&{referenceMs,referenceInput}),charged,failed:!valid});
  return used?others:valid?ordered:cards;
}

