// 공개 저장소에는 남기지 않는 작업별 조회 기록. 코드는 작업과 추천 내용을 함께 식별한다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { 누락대조, 근거조회 } from './오리진판단효과.mjs';
import 효율 from './판단효율.js';
import 운영 from './판단운영.js';

const dir=path.join(os.homedir(),'SYNK_보안','오리진판단','사용');
const 날짜=ms=>new Date(ms+32400000).toISOString().slice(0,10);
const 꼴=/^[0-9a-f]{16}$/;
const 자리=()=>운영.운영자리()==='pc';
export function 조회남기기(근거,ms) {
  if(!자리() || !근거?.length) return;
  const codes=[...new Set(근거.map(r=>r.코드).filter(k=>꼴.test(k)))];
  if(!codes.length) return;
  try {
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    fs.appendFileSync(path.join(dir,날짜(ms)+'.jsonl'),JSON.stringify({ms,codes})+'\n',{mode:0o600});
  } catch { console.error('판단 추천 조회 기록을 저장하지 못했습니다.'); }
}

function 읽기(ms) {
  const rows=[];
  for(let d=0;d<14;d++) {
    const day=날짜(ms-d*86400000);
    try {
      const data=fs.readFileSync(path.join(dir,day+'.jsonl'),'utf8');
      for(const line of data.split('\n')) {
        if (!line.trim()) continue;
        try {
          const v=JSON.parse(line);
          if(!Number.isSafeInteger(v?.ms) || 날짜(v.ms)!==day || !Array.isArray(v.codes) || !v.codes.every(k=>typeof k==='string' && 꼴.test(k))) throw Error('BAD_LINE');
          rows.push(v);
        } catch { rows.일부누락=true; }
      }
    } catch(e) { if(e.code!=='ENOENT') return null; }
  }
  return rows;
}

export function 적용대조(목록,조회,ms,찾기) {
  const 처음=new Map(목록.map(x=>[x.코드,x.처음]));
  const 본것=new Map();
  for(const v of 조회??[]) for(const k of v.codes) {
    if(꼴.test(k) && v.ms>=처음.get(k) && v.ms<=ms && (!본것.has(k)||본것.get(k)>v.ms)) 본것.set(k,v.ms);
  }
  const 열람=목록.filter(x=>본것.get(x.코드)>=x.처음);
  const 대상=열람.filter(x=>x.상태==='적용 미확인').map(x=>({...x,처음:본것.get(x.코드)}));
  const {후보,상태}=찾기(대상);
  const 확인=목록.filter(x=>x.상태==='적용').length;
  const 파일대조=대상.filter(x=>후보.has(x.id+'/'+x.코드));
  const 채택=열람.filter(x=>x.상태==='적용' && x.커밋시각>=본것.get(x.코드)).length;
  return {상태:조회===null?'조회 기록 확인 필요':조회.일부누락?'조회 기록 일부 누락':상태,추천:목록.length,조회:조회===null?null:열람.length,
    확인,표식과파일일치:조회===null?null:파일대조.length,조회후확인:조회===null?null:채택,
    확인비율:!조회?.일부누락 && 열람.length ? 채택/열람.length : null};
}

// 서버의 비식별 숫자만 읽는다. 원본 카드와 키를 요청하지 않는다.
function 소재검사(x){
  if(!x||!['중지','장애 대기','비교','효과 확인','자동 적용','자동 중단','물량 관찰'].includes(x.상태))return {};
  const 값={상태:x.상태};
  for(const k of ['시도','응답','통과제안','적용ms','적용입력','일치','확인일','검증묶음','오류','번복','장애','대기','적용','비교ms','구글입력','순시간ms','순입력']){
    if(!Number.isSafeInteger(x[k])||x[k]<0){
      if(!k.startsWith('순')||!(x[k]===null||Number.isSafeInteger(x[k])))return {};
    }
    값[k]=x[k];
  }
  for(const k of ['사후건','사후ms','사후입력','과거건','현장일치','과거일치','실시간회차','관찰수','관찰일','실험ms','실험입력','실액일치','실액묶음','검증횟수','검증시간ms']){
    if(Number.isSafeInteger(x[k])&&x[k]>=0)값[k]=x[k];
  }
  값.검증청구USD=Number.isFinite(x.검증청구USD)&&x.검증청구USD>=0?x.검증청구USD:null;
  값.순청구USD=Number.isFinite(x.순청구USD)?x.순청구USD:null;
  if(['순절감 없음','검증 한도','청구 감지'].includes(x.사유))값.사유=x.사유;
  return {일반소재:값};
}
function 구간검사(rows){
  if(!Array.isArray(rows)||rows.length!==3)return null;
  const keys=['응답','보류','비교','일치','통과비교','통과일치','적용'];
  if(rows.some(r=>!keys.every(k=>Number.isSafeInteger(r?.[k])&&r[k]>=0)||
    r.보류+r.비교+r.적용>r.응답||r.일치>r.비교||r.통과비교>r.비교||r.통과일치>Math.min(r.통과비교,r.일치)))return null;
  return rows.map(r=>Object.fromEntries(keys.map(k=>[k,r[k]])));
}
function 전체소재검사(x){
  const 기본=소재검사(x);
  if(!기본.일반소재||!Array.isArray(x.경로)||x.경로.length!==3)return 기본;
  const 경로=x.경로.map((r,j)=>{
    const v=소재검사(r).일반소재;
    const 구간=구간검사(r?.구간);
    if(!v||!구간||구간.reduce((n,b)=>n+b.응답,0)!==v.응답||r.경로명!==['기본','근거','제목'][j])return null;
    return {...v,경로명:r.경로명,구간};
  });
  if(경로.every(Boolean))기본.일반소재.경로=경로;
  return 기본;
}

export function 수집검사(v,ms) {
  if(v?.판!==1 || !(Date.parse(v.시각)<=ms+60000 && ms-Date.parse(v.시각)<3600000)) throw Error('STALE');
  const 전체={};
  for(const k of ['분류완료','자동','정밀','대기','코드','기타','통과','제외','Snap','Gemini','불확실','장애','직접사용','사용예정','판단변경','보류','미선택']) {
    const n=v.전체?.[k];
    if(!Number.isSafeInteger(n)||n<0) throw Error('BAD_COUNT');
    전체[k]=n;
  }
  if(전체.자동+전체.정밀!==전체.분류완료 || 전체.통과+전체.제외!==전체.자동 || 전체.Snap+전체.Gemini!==전체.자동) throw Error('TOTAL');
  return {상태:'정상',시각:v.시각,...전체,...전체소재검사(v.일반소재),효율:효율.보고검사(v.효율),...(v.보조&&{보조:효율.보고검사(v.보조)}),분류비율:전체.분류완료?전체.자동/전체.분류완료:null};
}

async function 서버조회() {
  try {
    const {address,sshArgs}=await import('../수집서버/설치.mjs');
    const raw=execFileSync('ssh',[...sshArgs(),'synk@'+await address(),'cat /srv/synk-collect/decision-usage.json'],
      {encoding:'utf8',windowsHide:true,timeout:18000,maxBuffer:65536,stdio:['ignore','pipe','ignore']});
    return 수집검사(JSON.parse(raw),Date.now());
  } catch { return {상태:'최근 수집 실적 미확인'}; }
}

// 서버 안에서 합계만 만들어 가져온다. 원본 메일과 팁, 이력 파일은 PC로 가져오지 않는다.
export async function 자동화집계(ms){
  try{
    const {currentAddress,sshArgs}=await import('../자동화서버/노드.mjs');
    const start=Date.parse(날짜(ms-13*86400000)+'T00:00:00+09:00');
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(ms))throw Error('CLOCK');
    const input=`import json,datetime
groups={'mail-sweep':[0]*6,'tip-judge':[0]*6}
for line in open('/srv/synk-auto/state/history.jsonl'):
 try:
  v=json.loads(line)
  t=datetime.datetime.fromisoformat(v['at'].replace('Z','+00:00')).timestamp()*1000
  if not ${start}<=t<=${ms} or v.get('status')!='ok' or v.get('id') not in groups or 'counts' not in v:continue
  values=v['counts']
  if len(values)!=4 or any(type(n)!=int or n<0 for n in values): continue
  a=groups[v['id']]
  for k,n in enumerate(values+[1,v.get('ms') or 0]): a[k]+=n
 except (ValueError,TypeError,KeyError):continue
print(json.dumps(list(groups.values())))`;
    const raw=execFileSync('ssh',[...sshArgs(await currentAddress()),'sudo -n -u synk-auto -g synk-auto-shared -- /usr/bin/python3 -I -'],{input,encoding:'utf8',timeout:18000,maxBuffer:4096,windowsHide:true,stdio:['pipe','pipe','ignore']});
    const x=JSON.parse(raw);
    if(!Array.isArray(x)||x.length!==2||!x.every(a=>Array.isArray(a)&&a.length===6&&a.every(n=>Number.isSafeInteger(n)&&n>=0)))throw Error('SHAPE');
    const [m,t]=x;
    return {상태:'정상',메일:{처리:m[0],규칙:m[1],자동:m[2],판단ms:m[3],회차:m[4],전체ms:m[5]},
      공유팁:{기록:t[0],비교:t[1],불일치:t[2],판단ms:t[3],회차:t[4],전체ms:t[5]}};
  }catch{return {상태:'자동화 실적 미확인'};}
}

export async function 실제사용(집계,root,ms) {
  if(!자리()) return undefined;
  const 수집=await 서버조회();
  const 추천=적용대조(집계.목록,읽기(ms),ms,rows=>누락대조(root,rows,ms,근거조회(root)));
  const PC=효율.최근(ms),자동화=await 자동화집계(ms);
  const v={시각:new Date(ms).toISOString(),수집,추천,PC,자동화};
  return {...v,경로별:경로집계(v)};
}
// 실제 수집 선택은 수집 서버의 사람 결정에서만 읽는다. 제안이나 캐시 적중을 모델 사용으로 세지 않는다.
export function 경로집계(v){
  const routes=[];
  for(const [구분,group] of [['수집',v.수집?.효율],['보조',v.수집?.보조],['PC',v.PC]]){
    for(const [업무,m] of Object.entries(group?.업무??{})){
      const n=k=>Number.isSafeInteger(m[k])&&m[k]>=0?m[k]:0;
      const 호출=n('Snap')+n('Gemini');
      const 별도=구분==='수집'&&업무==='content'?v.수집?.일반소재:null;
      const 검증횟수=별도?.검증횟수??0,검증시간ms=별도?.검증시간ms??0;
      const 완전=n('대조쌍')&&!group.누락&&!group.미완료;
      const 순시간ms=완전&&Number.isSafeInteger(m.순시간ms)?m.순시간ms-검증시간ms:null;
      const 순청구USD=완전&&Number.isFinite(m.순청구USD)&&(!검증횟수||Number.isFinite(별도.검증청구USD))?
        m.순청구USD-(별도?.검증청구USD??0):null;
      const 순효과=n('불일치')||n('독립이견')?'불일치':!n('생략')?'생략 없음':
        순시간ms===null||순청구USD===null?'미확인':순시간ms>0&&순청구USD>0?'시간과 비용 감소':'절감 미달';
      routes.push({구분,업무,검증횟수,검증시간ms,대조쌍:n('대조쌍'),비교적용:n('비교적용'),비교대조:n('비교대조'),비율추정:n('비율추정'),순시간ms,순청구USD,순효과,대상:n('대상'),기존캐시:n('재사용'),반복재사용:n('반복재사용'),중복묶음감소:n('중복묶음감소'),
        검토회차:n('검토회차'),기회후보:n('기회후보'),가능회차:n('가능회차'),
        Snap:n('Snap'),Gemini:n('Gemini'),자동:n('자동'),반영:n('반영'),상위:n('상위'),생략:n('생략'),
        모델처리ms:n('판단ms'),상위처리ms:n('상위누락')?null:n('상위ms'),판단단가USD:호출&&!n('원가누락')&&Number.isFinite(m.판단단가USD)&&m.판단단가USD>=0?m.판단단가USD:null,
        비교:n('비교'),불일치:n('불일치'),장애:n('장애'),결과:호출?(n('불일치')?'불일치':n('생략')?'요청 감소':'생략 미확인'):'추가 호출 없음'});
    }
  }
  return routes;
}
export function 효율문구(v){
  const sets=[v.수집?.효율,v.PC].filter(Boolean);
  if(!sets.length)return '';
  const total=(field,key)=>sets.reduce((n,x)=>n+(x[field]?.[key]??0),0);
  const pair=total('차이','시간쌍'), priced=total('차이','원가쌍'),paid=total('차이','청구쌍');
  const change=(x,unit)=>Math.abs(x).toFixed(unit==='초'?1:5)+unit+(x>=0?' 감소':' 증가');
  const 분류생략=sets.flatMap(x=>Object.entries(x.업무??{})).reduce((n,[업무,m])=>n+(['content','benchmark','info','광고','영상','공개분류'].includes(업무)?m.생략:0),0);
  const parts=v.수집?.효율?.전체;
  const 기회=parts?.검토회차?' 수집 '+parts.검토회차+'회 중 '+parts.가능회차+'회는 후보를 충분히 확정하면 상위 요청을 줄일 수 있었습니다.':'';
  const 부분문구=parts?.부분반영?' 공모와 토론 분야 일치 '+parts.분야일치+'건, 불일치 '+parts.분야불일치+'건, 상위 검토에 반영 '+parts.부분반영+'건, 이 중 사용 예정 '+parts.부분사용예정+'건, 직접 사용 '+parts.부분직접사용+'건. 상위 입력 '+parts.상위감소바이트+'바이트 감소.':'';
  const checks=v.수집?.보조?.전체;
  const 검토문구=checks?.항목?' 자료 대조 '+checks.항목+'건 중 검토에 반영 '+checks.반영+'건, 직접 사용 '+checks.부분직접사용+'건. 중복 후보 독립 대조 '+checks.독립대조+'건 중 이견 '+checks.독립이견+'건. 호출 장애 '+checks.장애+'회. 추가 분류 '+(checks.판단ms/1000).toFixed(1)+'초, 단가 환산 '+checks.판단단가USD.toFixed(6)+'달러.':'';
  const pc=v.PC?.전체;
  const 사내문구=pc?.분류제안?' 사내 참고 제안 '+pc.분류제안+'건.':'';
  const 반복문구=pc?.반복재사용||pc?.재사용?' 기존 분류 '+(pc.재사용||0)+'건, 같은 문구 '+(pc.반복재사용||0)+'건을 다시 사용해 새 요청을 산정할 때 '+(pc.중복묶음감소||0)+'묶음 감소.':'';
  const 부가=경로집계(v).filter(r=>r.Snap+r.Gemini);
  const 미확인=부가.filter(r=>r.결과==='생략 미확인');
  const 점검=미확인.length?' 상위 요청 감소가 확인되지 않은 '+미확인.length+'개 경로에서 추가 분류에 '+(미확인.reduce((s,r)=>s+r.모델처리ms,0)/1000).toFixed(1)+'초 소요.':'';
  const g=v.수집?.일반소재;
  const 전환=g=>g.상태+(g.상태==='물량 관찰'?' '+g.관찰수+'/30건, '+g.관찰일+'/3일. 외부 호출 중지':'')+(g.사유?'('+g.사유+')':'')+'. 최근 90일 '+g.시도+'회 요청, '+g.응답+'건 응답, 통과 제안 '+g.통과제안+'건. 재검증 기준 일치 '+g.일치+'건(최소 30건), '+g.확인일+'일(최소 3일), 대기 '+g.대기+'건, 생략 가능 검증 '+g.검증묶음+'회(최소 3회). 불일치 '+g.오류+'건, 번복 '+g.번복+'건, 장애 '+g.장애+'회.'+
    (g.사후건?' 정확도 전용 '+g.사후건+'건 중 과거 '+g.과거건+'건. 과거 일치 '+g.과거일치+'건, 신규 일치 '+g.현장일치+'건(최소 10건). 검증 전용 '+(g.사후ms/1000).toFixed(1)+'초, 입력 '+g.사후입력+'토큰. 실시간 비교 기회 '+g.실시간회차+'회.':'')+
    (g.순시간ms!==null&&g.순입력!==null&&g.시도?' 대조 회차에서 생략 가정 시 처리 시간 '+change(g.순시간ms/1000,'초')+', 입력 '+Math.abs(g.순입력)+'토큰 '+(g.순입력>=0?'감소':'증가')+'.':'')+(g.순청구USD==null?' 요청별 실액 검증 '+(g.실액일치||0)+'/30건.':' 실액 검증 기간 '+change(g.순청구USD,'달러')+'.')+' 실제 자동 통과 '+g.적용+'건.'+
    (g.적용?' 적용 회차의 구글 처리 '+(g.적용ms/1000).toFixed(1)+'초, 입력 '+g.적용입력+'토큰.':'')+
    (g.구간||[]).map((b,j)=>b.응답?' '+['80% 미만','80% 이상 90% 미만','90% 이상'][j]+' 통과 일치 '+b.통과일치+'/'+b.통과비교+'건, 보류 '+b.보류+'건.':'').join('');
  const 구글=g?' 일반 소재 구글 디시전2 '+전환(g.경로?.[0]??g)+
    (g.경로||[]).slice(1).filter(m=>m.시도||m.사유||m.관찰수).map(m=>' '+(m.경로명==='근거'?'핵심 근거':'첫 단어 중복')+' '+전환(m)).join(''):'';
  const 순보고=경로집계(v).filter(r=>r.Snap+r.Gemini||r.검증횟수).map(r=>' '+r.구분+' '+(r.업무==='content'?'일반 소재':r.업무)+
    (r.비율추정?' 대조 '+r.비교대조+'회로 적용 '+r.비교적용+'회 순효과 추정 ':' 순효과 ')+r.순효과+(r.순시간ms!==null?' '+change(r.순시간ms/1000,'초'):'')+(r.순청구USD!==null?' '+change(r.순청구USD,'달러'):'')+
    (r.검증횟수?' (별도 검증 '+r.검증횟수+'회 '+(r.검증시간ms/1000).toFixed(1)+'초)':'')+'.').join('');
  return 구글+순보고+반복문구+점검+기회+부분문구+검토문구+사내문구+' 최근 14일 공개 분류로 상위 요청 '+분류생략+'회 생략, 그 외 선검사와 규칙으로 '+(total('전체','생략')-분류생략)+'회 생략. 대조 '+total('전체','비교')+'건 중 불일치 '+total('전체','불일치')+'건. '+
    (pair?'같은 규모 '+pair+'쌍에서 모델 처리 시간 '+change(total('차이','소요차이ms')/1000,'초')+'. ':'시간 비교 표본 수집 중. ')+
    (priced?'단가 기준 '+change(total('차이','단가차이USD'),'달러')+'. ':'')+
    (paid?'API에서 확인한 요청별 금액 차이 '+change(total('차이','실제청구절감USD'),'달러')+'.':'실제 청구 차이는 미확인.')+
    (v.자동화?.상태==='정상'?' 메일 '+v.자동화.메일.처리+'건 중 규칙 '+v.자동화.메일.규칙+'건, 모델 자동 처리 '+v.자동화.메일.자동+'건, 공유 팁 대조 '+v.자동화.공유팁.비교+'건.':' 자동화 서버 실적 미확인.');
}

export function 아침문구(now) {
  if (!자리()) return '';
  try {
    const v=JSON.parse(fs.readFileSync(path.join(dir,'최근.json'),'utf8'));
    if(!(now-Date.parse(v.시각)>=0 && now-Date.parse(v.시각)<86400000)) return '판단 실적 갱신을 확인해 주세요.';
    const s=v.수집, r=v.추천;
    return (s.상태==='정상' ? '최근 14일 수집 분류 '+s.분류완료+'건 중 자동 '+s.자동+'건, 정밀 '+s.정밀+'건, 자동 분류 후 직접 사용 '+s.직접사용+'건. ' : '수집 실적 미확인. ')+
      '업무 추천 '+r.추천+'건 중 반영 확인 '+r.확인+'건. '+
      (r.표식과파일일치==null || !['정상','대상 없음'].includes(r.상태)?'추천 조회 기록 확인 필요.':'표식과 파일만 일치 '+r.표식과파일일치+'건.')+
      (v.유효성미확인?' 추천 유효성 미확인.':'')+효율문구(v);
  } catch { return '아직 판단 실적을 확인하지 못했습니다.'; }
}

export function 매일집계(script) {
  if(!자리()) return;
  let text,실패=false;
  try {
    text=execFileSync(process.execPath,[script,'--판단효과'],{encoding:'utf8',windowsHide:true,timeout:150000,maxBuffer:8*1024*1024});
  } catch(e) {
    if(e.status!==1 || !e.stdout) throw e;
    text=e.stdout; 실패=true;
  }
  const {실제사용:v,유효성조회}=JSON.parse(text);
  if(!v || 실패 && !유효성조회?.상태?.endsWith('실패')) throw Error('USAGE_UNAVAILABLE');
  if(실패) v.유효성미확인=true;
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const tmp=path.join(dir,randomUUID());
  fs.writeFileSync(tmp,JSON.stringify(v),{flag:'wx',mode:0o600});
  fs.renameSync(tmp,path.join(dir,'최근.json'));
  return v;
}
