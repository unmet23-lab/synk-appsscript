'use strict';
// 이 모듈에는 숫자와 미리 정한 업무 코드만 들어온다. 사용자가 쓴 원문과 외부 ID는 저장하지 않는다.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash, randomUUID } = require('node:crypto');
const 운영 = require('./판단운영.js');
const 일 = 86400000;
const 날짜 = ms => new Date(ms+32400000).toISOString().slice(0,10);
const 업무들 = ['content','benchmark','info','contest','광고','영상','댓글','공유팁','업무추천','공개분류','대표노트','문장대조','공모자격','SNS','예약편성','기타','자료대조','중복대조','영업분야','성과근거','소재구분','수요분류','반복오류','업무배정','학습보충'];
const 수치 = ['대상','후보','시도','항목','자동','비교','불일치','반영','보류','장애','규칙','재사용','상위','생략','판단ms','상위ms','입력토큰','상위입력토큰','원가누락','상위누락','Snap','Gemini','내부','분야일치','분야불일치','부분반영','부분직접사용','부분사용예정','상위감소바이트','독립대조','독립이견','분류제안','연결확인','추가대조회차','반복재사용','중복묶음감소','검토회차','기회후보','가능회차'];
const 금액 = ['판단단가USD','상위단가USD'];
const 청구 = n=>Number.isFinite(n)&&n>=0;
const 유효수 = x=>Number.isSafeInteger(x)&&x>=0;
// 공개 자료에 유료 또는 무료 모델을 한 번 더 부르는 경우만 적용한다.
// 기존 단독 분류, 사내 신호와 동의가 필요한 업무의 권한은 여기서 변경하지 않는다.
function 채택판정(r){
  if(!r || !유효수(r.독립확정) || r.독립확정<30)return '검증 부족';
  if(r.오답!==0||r.자동제외!==0)return '정확도 미달';
  if(!유효수(r.요청감소)||!r.요청감소)return '상위 요청 유지';
  if(!Number.isFinite(r.절감USD)||r.절감USD<=0||!Number.isFinite(r.절감ms)||r.절감ms<=0)return '순절감 미확인';
  return '적용';
}
// 동일한 업무와 모델의 독립 평가 결과만 등록한다. 후보 선별에 쓴 표본은 독립 평가에서 제외한다.
// 12월 19일 시험에서 자동 분류 기준을 충족한 경로는 없었다.
const 검증표=new Map();
function 운영분류(업무,provider){
  return ['snap','gemini-decision'].includes(provider)&&업무들.includes(업무)&&
    채택판정(검증표.get(업무+'/'+provider))==='적용';
}
const 수 = x=>유효수(x)?x:0;
const 지문 = x=>createHash('sha256').update(String(x)).digest('hex');
const 대조차례 = x=>parseInt(지문('audit1/'+x).slice(0,8),16)%5===0;
const 빈값 = () => Object.fromEntries([...수치,...금액].map(k=>[k,0]));
const 새회차 = (업무,대상,후보,대조=false)=>({업무,대상,후보,대조,...Object.fromEntries([...수치.slice(2),...금액].map(k=>[k,0]))});
function 호출(m,r,n,ms){
  m.시도++; m.항목+=n; m.판단ms+=수(ms);
  if(!r?.ok)m.장애++;
  const model = r?.model;
  if(model==='subq-snap-1.3')m.Snap++;
  else if(model==='gemini-decision-2')m.Gemini++;
  else if(r?.provider==='synk-sovereign')m.내부++;
  m.입력토큰+=수(r?.meter?.input);
  if(!청구(r?.meter?.reportedUsd))delete m.판단청구USD;
  else if(m.시도===1||청구(m.판단청구USD))m.판단청구USD=(m.판단청구USD??0)+r.meter.reportedUsd;
  if(Number.isFinite(r?.meter?.usd)&&r.meter.usd>=0)m.판단단가USD+=r.meter.usd;
  else if(r?.provider!=='synk-sovereign')m.원가누락++;
}
function 정리(m){
  if(!업무들.includes(m?.업무))return null;
  const v={업무:m.업무,대조:m.대조===true,완료:m.완료===true};
  for(const k of 수치)v[k]=수(m[k]);
  for(const k of 금액)v[k]=Number.isFinite(m[k])&&m[k]>=0?m[k]:0;
  for(const k of ['판단청구USD','상위청구USD'])if(청구(m[k]))v[k]=m[k];
  return v;
}
// 같은 업무, 신규 건수, 모델 후보 수가 같은 완료 회차끼리만 비교한다.
// 대조군에서 추가로 돌린 판단기는 품질 측정 비용이다. 대조군의 원래 경로 시간에는 더하지 않는다.
function 합산(rows){
  const 업무={}, 전체=빈값(), 짝=new Map(), 순효과={};
  for(const row of rows){
    const v=정리(row); if(!v)continue;
    const b=업무[v.업무]??=빈값();
    for(const k of [...수치,...금액]){b[k]+=v[k];전체[k]+=v[k];}
    const e=순효과[v.업무]??={대조쌍:0,비교적용:0,비교대조:0,비율추정:0,미대조생략:0,상위차이ms:0,상위차이USD:0,지출USD:0,시간누락:0,청구누락:0};
    if(v.생략)e.미대조생략++;
    if(v.시도||v.Snap||v.Gemini||v.판단ms){
      if(!v.판단ms)e.시간누락++;
      if(청구(v.판단청구USD))e.지출USD+=v.판단청구USD;else e.청구누락++;
    }
    // PC의 댓글 분류는 외부 호출을 만들지 않는다. 생략에 실패한 회차도 같은 기준으로 비교한다.
    const 댓글=v.업무==='댓글'&&!v.시도;
    if(!v.완료||!v.후보||(!v.시도&&!댓글)||v.상위누락||v.추가대조회차||!v.대상)continue;
    const key=[v.업무,v.대상,v.후보,+!!v.Snap,+!!v.Gemini,+!!v.내부].join('/');
    if(!짝.has(key))짝.set(key,[[],[]]);
    짝.get(key)[+v.대조].push(v);
  }
  const 차이={시간쌍:0,소요차이ms:null,원가쌍:0,단가차이USD:null,청구쌍:0,실제청구절감USD:null};
  for(const [적용,대조] of 짝.values()){
    if(!적용.length||!대조.length)continue;
    // 같은 물량의 대조군 평균을 적용군 규모에 맞춘다. 실제 대조 표본 수는 부풀리지 않는다.
    const e=순효과[적용[0].업무];
    e.대조쌍+=Math.min(적용.length,대조.length);
    e.비교적용+=적용.length;e.비교대조+=대조.length;
    if(적용.length!==대조.length)e.비율추정++;
    e.미대조생략-=적용.filter(a=>a.생략).length;
    const 차액=k=>대조.reduce((s,b)=>s+b[k],0)/대조.length*적용.length-
      적용.reduce((s,a)=>s+(a.상위?a[k]:0),0);
    if(대조.some(b=>!b.상위||!b.상위ms)||적용.some(a=>a.상위&&!a.상위ms))e.시간누락++;
    else e.상위차이ms+=차액('상위ms');
    if(대조.every(b=>b.상위&&청구(b.상위청구USD))&&적용.every(a=>!a.상위||청구(a.상위청구USD)))e.상위차이USD+=차액('상위청구USD');
    else e.청구누락++;
    // 기존 일대일 실측 지표는 추정치와 구분한다.
    for(let i=0;i<Math.min(적용.length,대조.length);i++){
      const a=적용[i], b=대조[i];
      차이.시간쌍++;
      차이.소요차이ms=(차이.소요차이ms??0)+b.상위ms-a.상위ms-a.판단ms;
      if(청구(b.상위청구USD)&&청구(a.판단청구USD)&&(!a.상위||청구(a.상위청구USD))){
        차이.청구쌍++;
        차이.실제청구절감USD=(차이.실제청구절감USD??0)+b.상위청구USD-(a.상위청구USD??0)-a.판단청구USD;
      }
      if(a.원가누락||b.원가누락)continue;
      차이.원가쌍++;
      차이.단가차이USD=(차이.단가차이USD??0)+b.상위단가USD-a.상위단가USD-a.판단단가USD;
    }
  }
  // 짝에 든 상위 호출 차이에서 짝 밖의 실패와 검증을 포함한 전체 분류 지출을 한 번만 뺀다.
  for(const [k,e] of Object.entries(순효과)){
    const b=업무[k];
    b.대조쌍=e.대조쌍;b.비교적용=e.비교적용;b.비교대조=e.비교대조;b.비율추정=e.비율추정;
    // 생략은 있었는데 짝이 없으면 그 이익을 알 수 없다. 지출만 빼서 손해로 표시하지 않는다.
    b.순시간ms=e.대조쌍&&!e.미대조생략&&!e.시간누락?Math.round(e.상위차이ms-b.판단ms):null;
    b.순청구USD=e.대조쌍&&!e.미대조생략&&!e.청구누락?e.상위차이USD-e.지출USD:null;
  }
  return {전체,업무,차이};
}
const dir=path.join(os.homedir(),'SYNK_보안','오리진판단','효율');
function 기록(m,작업){
  if(process.env.NODE_TEST_CONTEXT||process.env.CI||운영.운영자리()!=='pc')return;
  try{
    const v=정리(m);if(!v)return;
    const now=Date.now();
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const id=작업?지문(v.업무+'/'+작업):randomUUID();
    fs.appendFileSync(path.join(dir,날짜(now)+'.jsonl'),JSON.stringify({id,now,...v})+'\n',{mode:0o600});
  }catch{ /* 측정 실패가 본 업무의 재실행으로 이어지지 않게 한다. */ }
}
function 최근(ms,폴더=dir){
  const seen=new Map();let 누락=0;
  for(let i=13;i>=0;i--){
    try{
      const lines=fs.readFileSync(path.join(폴더,날짜(ms-i*일)+'.jsonl'),'utf8').split('\n');
      for(const line of lines)if(line)try{
        const v=JSON.parse(line);
        if(v.now<=ms && 날짜(v.now)===날짜(ms-i*일)&&/^[0-9a-f-]{36,64}$/.test(v.id)&&정리(v))seen.set(v.id,v);
        else 누락++;
      }catch{누락++;}
    }catch(e){if(e.code!=='ENOENT')누락++;}
  }
  return {...합산(seen.values()),누락};
}
// 이전 대조에서 다른 결론이 나온 작업은 다음 14일 동안 자동 확정과 그 캐시를 모두 쉬게 한다.
function 검증필요(업무,ms=Date.now(),조회=최근){
  if(조회===최근&&(process.env.NODE_TEST_CONTEXT||process.env.CI))return false;
  try{
    const v=조회(ms);
    return v.누락>0 || (v.업무[업무]?.불일치??0)>0;
  }catch{return true;}
}
function 보고검사(v){
  if(!v?.전체||!v?.업무||!v?.차이)return null;
  const shape=o=>Object.fromEntries([...수치,...금액].map(k=>[k,금액.includes(k)?청구(o[k])?o[k]:0:수(o[k])]));
  const 업무=Object.fromEntries(업무들.filter(k=>v.업무[k]).map(k=>{
    const b=v.업무[k],대조쌍=수(b.대조쌍);
    return [k,{...shape(b),대조쌍,비교적용:수(b.비교적용),비교대조:수(b.비교대조),비율추정:수(b.비율추정),순시간ms:대조쌍&&Number.isSafeInteger(b.순시간ms)?b.순시간ms:null,
      순청구USD:대조쌍&&Number.isFinite(b.순청구USD)?b.순청구USD:null}];
  }));
  const 차이=Object.fromEntries(['시간쌍','원가쌍','청구쌍','소요차이ms','단가차이USD','실제청구절감USD'].map(k=>[k,
    k.endsWith('쌍')?수(v.차이[k]):Number.isFinite(v.차이[k])?v.차이[k]:null]));
  return {전체:shape(v.전체),업무,차이,미완료:수(v.미완료),누락:수(v.누락)};
}
module.exports={채택판정,운영분류,새회차,호출,기록,합산,최근,대조차례,정리,업무들,보고검사,검증필요};
