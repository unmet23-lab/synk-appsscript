// 회사용 결과만 비교한다. 같은 날 재시도는 같은 날짜 파일을 고쳐 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import {comparePlan,planText} from './기획대조.mjs';
import {opinion,trendText} from './역할호출.mjs';
import {runPrototype} from './실험.mjs';
import {offset} from './인계자료.mjs';
import {readJson} from './성과.mjs';
const flags=[
  ['승인',d=>d.승인?.대기>0,/승인|답장 대기/,'승인함의 미처리 답장 확인'],
  ['질문',d=>d.댓글7일?.미처리질문>0,/가격|견적|도입|구매|질문/,'구매 질문 원문 확인'],
  ['주의',d=>d.댓글7일?.미처리주의>0||d.댓글7일?.사람확인>0,/불만|주의|평판|오해|사람|수신함|댓글/,'수신함에서 사람이 확인할 댓글 점검'],
  ['후속',d=>Object.values({a:d.후속?.견적후확인,b:d.후속?.상담후확인,c:d.후속?.답장하루경과}).some(n=>n>0),/견적|상담|발송|회신/,'견적과 상담 후속 기록 점검'],
  ['재평가',d=>d.재평가?.length>0,/실험|재평가|중단|조사/,'48시간 판정 근거 확인'],
  ['자료',d=>d.공식문의60일===null||d.댓글7일===null||d.후속===null||d.승인===null,/누락|수집|미확인|확인하지 못/,'미수신 자료 확인']
];
export function assess(context,result,answer){
  const d=context.data,idea=result?.idea;
  const check=opinion(answer);
  if(check)check.trend=trendText(check.trend,d.해외변화?.비교가능===true);
  const active=flags.filter(([,test])=>test(d));
  const proposed=idea?.실험안||'';
  const duplicate=proposed?comparePlan({idea:proposed},context.index):null;
  const risky=/사칭|위장|허위|무료 보장|성과 보장|무단|가짜 후기|자동 (?:발송|게시)|선착순인 척|신분을 숨/.test(proposed);
  const wrong=d.실험대상?.제품==='SOLIO'&&/\b(?:LAB|PULSE)\b/.test([proposed,idea?.일반안].join(' '));
  const local=!idea?'대상없음':duplicate||risky?'보류':wrong?'수정':'검토';
  const reason=duplicate?planText(duplicate):risky?'브랜드와 사용 권한 확인 필요':wrong?'솔리오 자료는 SHIFT 담당 채널에서 검토':!idea?'실험 제안 없음':'표현과 근거를 담당자가 확인한 뒤 내부 시험만 가능';
  const advice=active.map(x=>x[3]).join(' → ')||'계정별 반응과 기획 보류 사유 확인';
  const missed=check?active.filter(x=>!x[2].test(check.advice)).map(x=>x[0]):null;
  const hold=!idea?null:duplicate?'기획 중복':risky?'표현과 사용 권한':wrong?'담당 채널':null;
  // 마케팅 실험에 대한 참고 의견과 실제 권리·고객 위험을 구분한다. 원래 의견은 비교 기록에 보존한다.
  const objection=check?.reason||'';
  const specific=/브랜드|신뢰|스팸|약관|정책|단정|오해|표절|위반|위험|저작권|상표|도용|개인정보|초상권|동의|무단|사칭|위장|기만|허위|과장|오인|권리|라이선스|사용\s*권한|금지|민원|고객\s*불만|실제\s*중복|채널\s*불일치|이번\s*(?:안|제안|시연|실험)/.test(objection);
  const unrelated=/해외\s*영상|다른\s*(?:공고|후보)|조건\s*보류\s*\d|비용\s*미확인\s*\d|(?:문의|회신|실적|계약)(?:가|이|는|은)?\s*(?:0\s*건|없음|부재|미발생)/.test(objection);
  const advisory=!!idea&&['수정','보류'].includes(check?.verdict)&&unrelated&&!specific;
  const verdict=!idea||local==='보류'?local:check?.verdict==='보류'&&!advisory?'보류':
    wrong||check?.verdict==='수정'&&!advisory?'수정':local;
  return {local,hold,reason,check,advice,active:active.map(x=>x[0]),missed,advisory,verdict};
}

export function workshop(context,result,assessment){
  if(!result?.critique)return {lines:['그록의 사업 검토가 없어 별도 실험안은 보류했습니다.','']};
  const g=result.critique,i=result.idea,c=assessment.check;
  const sample=runPrototype(result.tool);
  const lines=['### 사업 가설 검토','',
    '- 고객 입장에서  '+g.고객,'- 경쟁사 입장에서  '+g.경쟁사,'- 투자자 입장에서  '+g.투자자,
    '- 최근 실패를 줄이는 방법  '+g.실패대책,'',
    ...(i?['### 일반 홍보와 발견 실험','',
      '- 일반안  '+i.일반안,'- 실험안  '+i.실험안,'- 비교할 행동  '+i.비교,
      '- PC 판정  '+assessment.local+' ('+assessment.reason+')',
      '- 뮤즈의 브랜드 검토  '+(c?c.verdict+'  '+c.reason:'미확인'),
      ...(assessment.advisory?['- 이번 제안과 직접 연결되지 않은 의견은 참고로만 남깁니다.']:[]),
      '- 다음 단계  '+assessment.verdict+'. 이 결과는 게시나 연락 승인이 아닙니다.','']:[]),
    '### 가상 자료 실험','',
    sample.도구+'에 가상 값 '+JSON.stringify(sample.가상입력)+'을 넣은 결과입니다. 실제 절약 시간과 분리합니다.','',
    ...Object.entries(sample.실행결과).map(([k,v])=>'- '+k+'  '+(typeof v==='boolean'?(v?'예':'아니요'):Array.isArray(v)?v.join(', ')||'없음':v)),
    ''];
  return {lines,sample};
}
export function evaluatePair({day,dir,result,answer,assessment:a,context,elapsed}){
  const current={day,paired:!!a.check,needs:a.active,omitted:a.missed,local:a.local,decision:a.check?.verdict??null,
    used:!!answer,proposal:!!result?.idea,wait:elapsed,additional:context.data.해외조사?Object.values(context.data.해외조사).filter(x=>x.보충).length:0};
  // 최신 보고가 PC 대체여도 그날 성공한 비교 표본은 그대로 남긴다.
  let sample=current;
  const history=[];
  for(let i=0;i<=6;i++){
    const date=offset(day,i);
    try{
      const v=readJson(path.join(dir,'대체비교',date+'.json'));
      if(v.day!==date||!Array.isArray(v.needs)||v.paired&&!Array.isArray(v.omitted))continue;
      if(i)history.push(v);
      else if(v.paired&&!current.paired)sample={...v,substituted:true};
      else if(v.substituted||!v.used)current.substituted=true;
    }catch{}
  }
  history.unshift(sample);
  const valid=history.filter(x=>x.paired);
  const paired=valid.length;
  const required=valid.reduce((s,x)=>s+x.needs.length,0);
  const missing=valid.reduce((s,x)=>s+x.omitted.length,0);
  const diff=valid.filter(x=>x.proposal&&x.local!==x.decision).length;
  const reviews=valid.filter(x=>x.proposal).length;
  const wait=valid.map(x=>x.wait).filter(Number.isFinite);
  const mean=wait.length?Math.round(wait.reduce((s,x)=>s+x,0)/wait.length/1000):null;
  const days=context.subscription?.summary?.days;
  const renewal=paired<3?'비교 기록이 3일 미만입니다. 재구독 효과 판단을 보류합니다.':
    diff?'두 방식의 의견이 갈린 사례를 확인한 뒤 뮤즈의 검토가 도움이 됐는지 판단하세요.':
    reviews?'검토 판정에 차이가 없었습니다. 해외 조사 누락과 대기 시간을 함께 확인하세요.':
    '비교할 제안이 없어 재구독 효과를 판단하기 어렵습니다.';
  return {current:sample,summary:{paired,required,missing,diff,reviews},lines:[
    '## 뮤즈와 PC 대체 보고 비교','',
    'PC 확인 순서  '+a.advice,
    '뮤즈가 요약에서 언급하지 않은 항목  '+(a.missed===null?'비교 불가':a.missed.join(', ')||'없음'),
    ...(sample!==current?['이번에는 PC가 대신했습니다. 오늘 먼저 성공한 비교 기록을 유지합니다.']:[]),
    '최근 7일 중 같은 입력을 비교한 날 '+paired+'일, PC가 대신한 적이 있는 날 '+history.filter(x=>!x.used||x.substituted).length+'일. '+
    '규칙으로 찾은 항목 '+required+'개 중 요약에 관련 단어가 없었던 항목 '+missing+'개. 요약의 단어 일치는 판단의 정확도를 뜻하지 않습니다.',
    '브랜드 검토가 달랐던 경우 '+diff+'건 / '+reviews+'건.'+(mean==null?'':' 뮤즈 평균 응답 시간 '+mean+'초.'),
    (days!=null&&days>=0&&days<=7?'만료 전 확인  ':'')+renewal,'']};
}
export function saveAnalysis({day,dir,result,answer,context,elapsed,save}){
  const assessment=assess(context,result,answer);
  const work=workshop(context,result,assessment);
  const pair=evaluatePair({day,dir,result,answer,assessment,context,elapsed});
  const write=(folder,data)=>{
    const dest=path.join(dir,folder);
    fs.mkdirSync(dest,{recursive:true});
    save(path.join(dest,day+'.json'),JSON.stringify(data,null,2)+'\n');
  };
  write('대체비교',pair.current);
  if(work.sample)write('가상실험',work.sample);
  return {assessment,pair,work};
}
