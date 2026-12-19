// 일반 콘텐츠만 대상으로 한다. 실험 자료와 결과는 수집 카드 파일 안에서 함께 저장한다.
// 기준과 모델이 바뀌면 이전 시도의 정확도나 절감량을 새 기준으로 이어받지 않는다.
import {하루,iso,서울날,sha256} from './바탕.mjs';
import {분류지문,소재질문기,공개분류켜짐} from './공개분류.mjs';
import {GPT모델} from './부르기gpt.mjs';
import {묶음크기,L0사전판정} from './판정.mjs';
import 연결 from '../../lib/판단모델연결.js';
import 효율 from '../../lib/판단효율.js';

const 모델='gemini-decision-2', 한도=8, 유효일=90, 확신=.90;
// 별도 무료 실험 4회의 실측 합. 운영 표본이나 절감으로 더하지 않고 한도와 검증 지출에만 포함한다.
const 실험={at:Date.parse('2026-12-19T14:16:00+09:00'),calls:4,ms:1807,input:8004};
const 청구값=x=>Number.isFinite(x)&&x>=0;
const 양수=x=>Number.isSafeInteger(x)&&x>0;
// 최초 사후 대조는 실행 날짜로 72시간을 계산했다. 원래 기준일이 없는 그 결과는 지출로만 보존한다.
const 날짜누락=r=>r.사후===true&&!r.asOf;
const 고정키=c=>sha256(c.id);
const 질문판=기준=>sha256(JSON.stringify(['content-v3',기준,GPT모델,모델,확신,묶음크기]));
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

// 제목의 낱말이 달라도 같은 학습 문제를 묻는 글은 확정하지 않는다.
// 같은 대상과 같은 어려움이 함께 나타나야 한다. 판정은 정밀 검토에 맡긴다.
function 학습병목(c){
  const text=(String(c.title||'')+' '+String(c.summary||'')).normalize('NFKC').replace(/\s+/gu,'');
  if(/받침|종성|끝소리/u.test(text)&&/발음|소리내|읽을때/u.test(text)&&/헷갈|혼동|구별|구분|어렵|어려|못하|안되|틀리/u.test(text))return '종성 발음';
  if(/문법|어미|조사(?:를|가|의|는)/u.test(text)&&/외우|외웠|암기|배웠|기억/u.test(text)&&
    /(?:써먹|쓸수|문장|활용|적용|사용|회화|대화).{0,16}(?:어려|어렵|못|안되|안돼|막|헷갈)/u.test(text))return '문법 적용';
  return /학습|공부|독학|한국어|외국어|회화|언어|듣기|읽기/u.test(text)&&
    /들리|들린|듣기|읽기|읽을수|읽히|이해.{0,5}(되|돼|하|가|할)/u.test(text)&&
    /(?:말하|말문|말을|말이|입이|입을|회화|발화|대화|말하기|말로|스피킹).{0,24}(?:안되|못|막|어렵|어려|안나|안떨|병목|두렵|힘들|멈추|멈춰|끊기)/u.test(text)?'발화 곤란':null;
}
function 겹친문제(all,cases){
  const 모음=new Map();
  return c=>{
    const key=학습병목(c);
    if(!key)return false;
    if(!모음.has(key))모음.set(key,[...all,...cases].filter(x=>학습병목(x)===key));
    return 모음.get(key).some(x=>x!==c&&(!c.id||x.id!==c.id));
  };
}

// 공개성 및 중복 사전 검사를 재현 시험과 실무에서 공유한다.
export function 소재후보(cards,all,cases,now){
  const 질문=소재질문기(all,cases);
  const 후보=cards.map(c=>공개소재(c,질문)).filter(Boolean);
  if(!후보.length)return [];
  const 제외=new Set(L0사전판정({live:all,cards:후보.map(h=>h.c)},now).resolved.map(i=>i.id));
  const 중복위험=겹친문제(all,cases);
  return 후보.filter(h=>!제외.has(h.c.id)&&!중복위험(h.c));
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
    if(r.failed||날짜누락(r))continue;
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
        if(청구값(t.upper.measure.billedUsd))i.billedUsd=t.upper.measure.billedUsd;
      }
    }
  }
}
function 생략근거(r){
  if(r.사후||!r.tail||r.used||r.audit===false)return null;
  const tail=r.items.filter(i=>i.tail);
  if(tail.length!==r.tail||!tail.every(i=>i.pass&&i.checked&&i.same&&!i.reversed&&
      i.block&&i.block===tail[0].block&&양수(i.ms)&&양수(i.input)))return null;
  return tail[0];
}
function 경로상태(rows,기준,now,env,중단=false,실측,route){
  const 판=질문판(기준), seen=new Set(),days=new Set(),회차=new Set();
  const 이후=now-유효일*하루;
  const history=이력읽기(rows,now).filter(r=>r.version===판&&!회차.has(r.run)&&회차.add(r.run));
  let 시도=0,응답=0,통과제안=0,적용ms=0,적용입력=0;
  let reset=0,오류=0,번복=0,장애=0,최근장애=0;
  for(const r of history){
    if(r.failed){장애++;최근장애=Math.max(최근장애,r.at);reset=Math.max(reset,r.at);}
    if(r.at>이후)시도++;
    if(날짜누락(r))continue;
    if(!r.failed&&r.at>이후){
      응답+=r.items.length;
      통과제안+=r.items.filter(i=>i.pass).length;
    }
    for(const i of r.items){
      if(i.checked>이후&&i.same===false){오류++;reset=Math.max(reset,i.checked);}
      if(i.reversed>이후){번복++;reset=Math.max(reset,i.reversed);}
    }
  }
  let 사후건=0,사후ms=0,사후입력=0,과거건=0,과거일치=0,현장일치=0,실시간회차=0;
  let 일치=0,검증묶음=0,비교ms=0,검토ms=0,구글입력=0,검토입력=0,연속=0,최근확인=0,대기=0,적용=0,이번수=0;
  const 별도=route==='기본'&&실험.at<=now&&실험.at>이후;
  const 실험ms=별도?실험.ms:0,실험입력=별도?실험.input:0;
  // 미확인 지출은 장부에 남긴다. 그 뒤 별도로 충분한 실측이 모이면 새 기간으로 검증한다.
  let 청구경계=별도?실험.at:0;
  for(const r of history){
    const b=생략근거(r);
    if(!청구값(r.billedUsd)||b&&!청구값(b.billedUsd)||!양수(r.ms)||!양수(r.input))청구경계=Math.max(청구경계,r.at);
  }
  const 실액일=new Set();
  let 누락=false,실액일치=0,실액묶음=0,순청구USD=0;
  const blocks=new Set();
  for(const r of history){
    if(r.at<=이후)continue;
    if(서울날(r.at)===서울날(now))이번수++;
    if(r.used){적용+=r.tail;적용ms+=r.ms;적용입력+=r.input;}
    // 적용군의 생략과 보류는 함께 최근 10회와 업무별 실적에서 본다.
    // 검증군은 오답으로 성공 표본을 초기화해도 지출을 남긴다.
    if(!r.used&&(r.사후||r.audit!==false)){
      if(!양수(r.ms)||!양수(r.input))누락=true;
      if(r.at>청구경계)순청구USD-=r.billedUsd;
      if(!r.사후){비교ms+=r.ms||0;구글입력+=r.input||0;}
    }
    if(r.사후){
      사후ms+=r.ms||0;사후입력+=r.input||0;
      if(날짜누락(r))continue;
      사후건+=r.items.length;
      과거건+=r.items.filter(i=>i.legacy).length;
    }
    if(r.at<=reset)continue;
    if(!r.사후)실시간회차++;
    if(r.used)연속++;
    else if(생략근거(r))연속=0; // 보류나 미완료 회차는 필수 정밀 대조를 대신할 수 없다.
    // 절감 근거는 응답 전에 뽑은 대조군만 사용한다.
    if(r.failed)continue;
    let 중복=false;
    for(const i of r.items){
      if(!i.pass||i.applied)continue;
      if(!i.checked){if(!i.invalid)대기++;continue;}
      if(!i.same||i.reversed||seen.has(i.sample)){중복=true;continue;}
      seen.add(i.sample);일치++;
      if(r.at>청구경계){실액일치++;if(!r.사후)실액일.add(서울날(r.at));}
      if(i.legacy)과거일치++;else 현장일치++;
      if(!r.사후){days.add(서울날(r.at));최근확인=Math.max(최근확인,i.checked);}
    }
    const b=생략근거(r);
    if(b&&!중복&&!blocks.has(b.block)){
      if(r.at>청구경계){
        순청구USD+=b.billedUsd;실액묶음++;
        실측?.push({size:r.tail,ms:b.ms,input:b.input,billedUsd:b.billedUsd});
      }
      blocks.add(b.block);검증묶음++;검토ms+=b.ms;검토입력+=b.input;
    }
  }
  const 순시간ms=검토ms-비교ms-사후ms-실험ms,순입력=검토입력-구글입력-사후입력-실험입력;
  const 청구누락=실액일치<30||실액일.size<3||실액묶음<3;
  const 휴식=최근장애>now-하루;
  const 상태=!켜짐(env)||!기준?.trim()?'중지':휴식?'장애 대기':중단||일치<30||현장일치<10||days.size<3||대기||최근확인<now-14*하루?'비교':
    검증묶음<3||순시간ms<=0||순입력<=0||누락||청구누락||!(순청구USD>0)?'효과 확인':'자동 적용';
  return {상태,시도,사후건,과거건,사후ms,사후입력,현장일치,과거일치,실시간회차,재시작:reset,적용ms,적용입력,응답,통과제안,일치,확인일:days.size,검증묶음,오류,번복,장애,대기,적용,연속,이번수,
    실험ms,실험입력,실액일치,실액묶음,순청구USD:청구누락||!검증묶음?null:순청구USD,순시간ms:누락?null:순시간ms,순입력:누락?null:순입력,비교ms,구글입력};
}

const 분류경로=['기본','근거','제목'];
const 구간들=['80미만','80이상90미만','90이상'];
function 확신분포(rows){
  const bands=구간들.map(()=>({응답:0,보류:0,비교:0,일치:0,통과비교:0,통과일치:0,적용:0}));
  for(const r of rows){
    if(r.failed||날짜누락(r))continue;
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
function 종료사유(history,s){
  // 검증 전용 호출은 절감 기회도, 조기 중단을 위한 표본도 아니다.
  // 30건의 정확도와 실제 기회 10회가 모두 쌓여야 비용으로 중단한다.
  if(s.대기||s.일치<30||s.현장일치<10||s.확인일<3)return '';
  const 표본=history.filter(r=>!r.사후&&r.at>s.재시작).slice(-10);
  if(표본.length===10){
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
  return '';
}

// 저빈도 경로는 요청 하나를 통째로 줄일 수 있을 때만 제목 지문으로 물량을 센다.
function 관찰값(제어,판,route,now,후보=[]){
  const a=제어.관찰?.version===판?제어.관찰:{version:판};
  const seen=new Map();
  for(const i of [...(Array.isArray(a[route])?a[route]:[]),...후보.map(h=>({at:now,sample:h.sample}))]){
    if(Number.isSafeInteger(i?.at)&&i.at<=now&&i.at>now-유효일*하루&&/^[0-9a-f]{64}$/.test(i.sample)&&!seen.has(i.sample))seen.set(i.sample,i.at);
  }
  const list=Array.from(seen,([sample,at])=>({sample,at})).slice(-300);
  if(후보.length||a[route]){a[route]=list;제어.관찰=a;}
  const 관찰일=new Set(list.map(i=>서울날(i.at))).size;
  return {관찰수:list.length,관찰일,관찰중:list.length<30||관찰일<3};
}

export function 비교상태(rows,기준,now,env,중단=false,제어={}){
  const 판=질문판(기준), seen=new Set();
  const data=이력읽기(rows,now).filter(r=>r.version===판&&!seen.has(r.run)&&seen.add(r.run));
  const 당일=이력읽기(rows,now).filter(r=>서울날(r.at)===서울날(now)).length+
    (now>=실험.at&&서울날(실험.at)===서울날(now)?실험.calls:0);
  const 장애대기=data.some(r=>r.failed&&r.at>now-하루);
  const 청구=이력읽기(rows,now).some(r=>r.charged)||분류경로.some(k=>제어[k]?.stop==='청구 감지');
  const 경로=분류경로.map(route=>{
    const subset=data.filter(r=>r.route===route);
    const recent=subset.filter(r=>r.at>now-유효일*하루);
    const s=경로상태(subset,기준,now,env,중단,null,route);
    if(route!=='기본')Object.assign(s,관찰값(제어,판,route,now));
    const 진행=제어[route]?.version===판?제어[route]:{version:판};
    if(청구)진행.stop='청구 감지';
    if(!진행.stop&&recent.length){
      진행.start??=recent[0].at;
      if(!양수(진행.start)||진행.start>now||진행.provenAt!=null&&!양수(진행.provenAt))throw Error('BAD_CONTENT_CONTROL');
      if(s.상태!=='중지')진행.stop=종료사유(recent,s);
    }
    if(진행.stop||recent.length)제어[route]=진행;
    else if(제어[route]?.version===판)delete 제어[route];
    if(진행.stop)s.상태='자동 중단';
    else if(장애대기&&s.상태!=='중지')s.상태='장애 대기';
    else if(s.관찰중&&s.상태!=='중지')s.상태='물량 관찰';
    return {...s,경로명:route,사유:진행.stop||'',구간:확신분포(recent)};
  });
  // 일반 실시간 시도는 카드별 회차 집계에 이미 있다. 별도 검증 지출만 보탠다.
  const 추가=이력읽기(rows,now).filter(r=>r.사후&&r.at>now-14*하루);
  const 별도=실험.at<=now&&실험.at>now-14*하루;
  const 검증횟수=추가.length+(별도?실험.calls:0);
  const 검증시간ms=추가.reduce((s,r)=>s+(r.ms||0),별도?실험.ms:0);
  const 검증청구USD=별도||추가.some(r=>!청구값(r.billedUsd))?null:추가.reduce((s,r)=>s+r.billedUsd,0);
  return {...경로[0],검증횟수,검증시간ms,검증청구USD,이번수:당일,경로,전체구간:확신분포(data.filter(r=>r.at>now-유효일*하루))};
}

// 당시 판단 버전이 남지 않은 초기 자료는 확인한 공개 조건표와 수집 기간에만 한정한다.
const 이전기준='1a319590f671a3f9ce81fcbe578158002e4f558361899a489be4b9f097b59a9e';
export function 비교판(기준){return 질문판(기준);}
function 과거관측(c,기준,now){
  const ts=Date.parse(c.screen?.at),first=Date.parse(c.firstSeenAt),changed=Date.parse(c.changedAt);
  if(c.screen?.by!=='GPT'||!['pass','filtered'].includes(c.screen.status)||c.section!=='content'||
      !(first<=changed&&changed<=ts&&ts<=now&&first>now-유효일*하루)||c.batch||c.decision||c.decisionConflict||
      !c.contentSha||c.judgedSha!==c.contentSha||c.triage?.model||c.triage?.hash&&c.triage.hash!==분류지문(c))return null;
  const t=c.triage;
  if(t?.contentVersion){
    if(t.contentVersion!==질문판(기준)||t.upper?.by!=='GPT'||!t.upper.original||typeof t.upper.duplicate!=='boolean')return null;
  }else if(first<Date.parse('2026-12-04T12:28:00Z')||ts>=Date.parse('2026-12-19T04:00:00Z')||
      sha256(기준.trim().replaceAll('\r\n','\n'))!==이전기준||!c.screen.reason||c.screen.reason.length>=199)return null;
  const submitted=Date.parse(t?.at);
  const asOf=서울날(submitted>=changed&&submitted<=ts?submitted:ts);
  return {ts,asOf,observed:t?.upper?.duplicate||c.rejectedLike||c.screen.reason?.includes('같은 공고로 보이는 카드')?'duplicate':c.screen.status,
    legacy:!t?.contentVersion};
}

// 정상 응답은 한 번만 인정한다. 요금 없는 사후 검증 장애에만 하루 뒤 한 번의 재시도를 준다.
function 검토한항목(rows,now){
  const 끝=new Set(),실패=new Set();
  for(const r of rows)for(const i of r.items){
    if(날짜누락(r)&&!r.failed&&!r.charged)continue;
    for(const k of [i.key,i.sample]){
      if(!r.사후||!r.failed||r.charged||r.at>now-하루||실패.has(k))끝.add(k);
      else 실패.add(k);
    }
  }
  return 끝;
}

// 선별이 한가할 때만 사용한다. 원본의 GPT 판정과 사유는 질문에 넣지 않고 사본에도 남기지 않는다.
export async function 사후대조({all,cases,기준,rows,now,env,중단,제어={}}){
  if(!켜짐(env)||!기준?.trim()||rows.some(r=>r.at===now))return;
  const 오늘=rows.filter(r=>서울날(r.at)===서울날(now));
  // 12월 19일 오류분을 바로잡는 날만 사후 최대 19회(오류 6회 포함), 전체 24회 상한은 동일하다.
  const 한도회수=서울날(now)==='2026-12-19'&&오늘.some(날짜누락)?19:8;
  if(오늘.length>=24||오늘.filter(r=>r.사후).length>=한도회수)return;
  const 관측=new Map(),cards=[],검토함=검토한항목(rows,now);
  const copy=all.map(c=>{
    if(!c.id||c.screen?.by!=='GPT'||검토함.has(고정키(c)))return c;
    const v=과거관측(c,기준,now);
    if(!v)return c;
    const x={...c,screen:{status:'pending'},judgedSha:undefined,triage:undefined};
    관측.set(x,v);cards.push(x);return x;
  });
  if(cards.length)await 대조실행({cards,all:copy,cases,기준,rows,now,env,중단,제어},관측);
}

// 정밀 검토자는 구글 응답을 보지 않는다. 경로와 생략 후보를 요청 전에 확정한다.
export function 일반소재비교(opts){return 대조실행(opts,null);}
async function 대조실행({cards,all,cases,기준,rows,now,env,중단,기회,제어={}},관측){
  const start=Date.now();
  const 사후=!!관측;
  const need=사후?1:(cards.length-1)%묶음크기+1;
  if(!기준?.trim()||!cards.length||need>한도||!켜짐(env)||
    cards.some(c=>c.batch||c.triage?.run&&c.triage.hash===분류지문(c)))return cards;
  const 이미=검토한항목(rows,now);
  const 모음=분류경로.map(()=>[]);
  for(const h of 소재후보(cards,all,cases,now)){
    if(이미.has(h.sample)||이미.has(h.key))continue;
    이미.add(h.sample);이미.add(h.key);
    모음[분류경로.indexOf(h.route)].push(h);
  }
  if(!사후)for(const [j,list] of 모음.entries()){
    if(j&&list.length>=need)관찰값(제어,질문판(기준),분류경로[j],now,list.slice(0,need));
  }
  const 보고=비교상태(rows,기준,now,env,중단,제어);
  if(보고.이번수>=24||보고.경로.some(s=>s.사유==='청구 감지'||s.상태==='장애 대기'))return cards;
  // 신규 업무와 이미 효과를 입증한 경로 우선. 동률은 같은 종류의 비교를 가장 오래 기다린 경로부터.
  const options=보고.경로.flatMap((s,index)=>{
    const list=모음[index];
    if(list.length<need||!사후&&s.관찰중||['중지','자동 중단'].includes(s.상태)||s.대기||
        사후&&((s.일치>=30&&s.현장일치>=10)||s.상태==='자동 적용'))return [];
    if(사후){
      list.sort((a,b)=>관측.get(b.c).ts-관측.get(a.c).ts);
      // 30건 중 10건 이상은 신규여야 하므로 과거 일치 20건까지만 보충한다.
      let 남은과거=Math.max(0,20-s.과거일치);
      모음[index]=list.filter(h=>{
        if(!관측.get(h.c).legacy)return true;
        if(!남은과거)return false;
        남은과거--;
        return true;
      });
      if(!모음[index].length)return [];
    }
    const last=rows.findLast(r=>r.route===s.경로명&&!!r.사후===사후)?.at||0;
    const rank=사후?Number(관측.get(모음[index][0].c).legacy):Number(s.상태!=='자동 적용');
    return [{s,index,last,rank}];
  }).sort((a,b)=>a.rank-b.rank||a.last-b.last);
  if(!options.length)return cards;
  const {index,s:상태}=options[0];
  const asOf=사후?관측.get(모음[index][0].c).asOf:서울날(now);
  const 같은날=사후?모음[index].filter(h=>관측.get(h.c).asOf===asOf):모음[index];
  const 후보=같은날.slice(0,사후?한도:need), route=분류경로[index];
  const tail=사후?0:need;
  const 실측=[];
  if(!사후)경로상태(rows.filter(r=>r.route===route),기준,now,env,중단,실측,route);
  const 끝=new Set(후보.slice(0,tail).map(h=>h.c));
  const others=cards.filter(c=>!끝.has(c));
  const ordered=[...others,...끝];
  const run=sha256(JSON.stringify([질문판(기준),now,후보.map(h=>h.hash)])).slice(0,24);
  const 짝=실측.filter(i=>i.size===tail);
  const active=!사후&&상태.상태==='자동 적용'&&짝.length>0;
  const 대조=!active||상태.연속>=4||효율.대조차례(run);
  const referenceMs=active?Math.min(...짝.map(i=>i.ms)):0;
  const referenceInput=active?Math.min(...짝.map(i=>i.input)):0;
  const m={...효율.새회차('content',cards.length,후보.length,대조),...기회};
  const questions=Object.fromEntries(후보.map(({q},j)=>['c'+j,q]));
  const state=연결.날짜풀어쓰기('오늘은 '+asOf+'이다. 중복 후보와 위험 자료는 사전에 분리했다. 각 자료를 아래 기준으로 독립 분류한다.\n'+기준.split('## 까닭')[0]);
  if(연결.입력민감한가({state,questions}))return cards;
  let result;
  try{
    result=await 연결.tryDecideChoice({dataClass:연결.PUBLIC,provider:'gemini-decision',state,questions,env,
      measure:true,allowPaid:false,strictChoice:true,timeoutMs:8000});
  }catch{result=null;}
  const ms=Math.max(1,Date.now()-start);
  const answers=후보.map((_,j)=>result?.answers?.['c'+j]);
  const billedUsd=청구값(result?.meter?.reportedUsd)?result.meter.reportedUsd:null;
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
  const used=!대조&&valid&&billedUsd===0&&짝.every(i=>i.billedUsd>0)&&items.slice(0,tail).every(i=>i.pass)&&ms<referenceMs&&m.입력토큰<referenceInput;
  if(사후){
    for(const [j,i] of items.entries()){
      const {legacy,observed}=관측.get(후보[j].c);
      i.legacy=legacy;
      if(!valid)continue;
      i.observed=observed;
      if(i.pass){i.checked=now;i.same=observed==='pass';}
    }
    rows.push({at:now,run,version:질문판(기준),route,items,tail:0,ms,input:m.입력토큰,
      active:false,audit:true,used:false,billedUsd,charged,failed:!valid,사후:true,asOf});
    return;
  }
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
    ...(used&&{referenceMs,referenceInput}),billedUsd,charged,failed:!valid});
  return used?others:valid?ordered:cards;
}

