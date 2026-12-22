import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import shared from '../lib/공용작업본.js';
import locks from '../lib/backup-primitives.cjs';
import {digest,yesterday,direction,focusFromResults} from './전환.mjs';
import operation from './운영기록.cjs';
import {radar,companyData,personalData,offset,category} from './인계자료.mjs';
import {businessPrompt,privatePrompt,muse,redTeam,available,compact,usage,opinion} from './역할호출.mjs';
import {signals,channelReport} from './채널점검.mjs';
import {market,trends} from './동향.mjs';
import {subscriptionView} from './구독점검.mjs';
import {pipeline,appendOutcome,foreignPage,recordTime} from './기회분석.mjs';
import {saveAnalysis} from './제안점검.mjs';
import {personalCheck,privateLines,privateFallback,preparation,eveningCheck} from './개인점검.mjs';
import {checkMail} from './개인메일.mjs';
import {comparePlan} from './기획대조.mjs';
import {tracking} from './재평가.mjs';
import {supplement} from './해외보충.mjs';
import {runExperiment} from './실험.mjs';
import morning from './아침요약.cjs';
import {readJson,record,eventTime,feedback} from './성과.mjs';
import {seoul,key} from './선별.mjs';
import {collaboration,nextAction} from './협업.mjs';
import {discovery} from './발견실험.mjs';
import {discoveryLines,makeDemo,prepareDiscovery} from './발견보고.mjs';
import {openBook} from './영업후속.mjs';
import {salesDesk,addOffers,deskLines,saveDesk} from './수주인계.mjs';
import {observe} from './발견성과.mjs';
import {board} from './수주목록.mjs';

const repo=shared.공용작업본(fileURLToPath(new URL('../../',import.meta.url)));
const vault=path.join(os.homedir(),'Documents','SYNK-보관함');
const root=path.join(vault,'홍보마케팅','웹봇');
const missing='미확인';
const describe={lead:'수주',promo:'무료 홍보',partner:'제휴',market:'시장 조사'};
function save(file,value){
  // 같은 결과로 파일 시각을 바꾸지 않는다. 빠진 파일과 같은 길이의 다른 내용은 다시 쓴다.
  const info=fs.lstatSync(file,{throwIfNoEntry:false});
  if(info?.isFile()&&info.size===Buffer.byteLength(value)&&fs.readFileSync(file,'utf8')===value)return;
  const tmp=file+'.'+randomUUID()+'.tmp';
  fs.writeFileSync(tmp,value,{flag:'wx',mode:0o600});
  fs.renameSync(tmp,file);
}

export function businessReport(day,{data,ranked,followup,labels={},links={},flow,marketTrend,subscription,analysis,joint,feedback,operation:status,discovery:pilot,desk},result,advice){
  const pending=followup?.문의답장승인대기;
  const out=['# '+day+' 공식 채널과 후속 업무','',
    pending==null?'문의 답장 승인 대기 건수는 미확인입니다.':'**문의 답장 승인 대기 '+pending+'건**  [문의함 열기](https://workspace.synk.im/?tab=crm&section=inquiries)',
    '',advice||'뮤즈 응답 대기 중입니다. 아래는 기존 기록에서 확인한 내용입니다.','',
    ...(desk?.queue?[desk.queue,'[제안 준비와 제출 후속](./수주목록.md)','']:[]),
    ...(joint?.order?.lines||[]),
    ...deskLines(desk),
    ...discoveryLines(pilot,result?.angles),
    ...nextAction(joint,analysis,result,data.장부누락||data.오늘웹봇수!==4,status?.latest?.reason==='구독 만료'),
    ...(flow?[channelReport(data)]:[]),
    '## 브랜드와 계정별 성과','',offset(day,8)+'부터 '+offset(day,2)+'까지 게시한 콘텐츠의 첫 24시간을 직전 7일과 비교합니다.','',
    '| 브랜드 | 계정 | 채널 | 게시물 | 조회 | 댓글 | 이전 주 댓글 |','|---|---|---|---:|---:|---:|---:|'];
  const metric=(x,k)=>!x||x[k]===null?'미측정':x[k]+(x[k+'집계수']<x.게시물?' ('+x[k+'집계수']+'개 집계)':'');
  for(const x of data.계정별성과||[]){
    const [a,b]=x.기간;
    const name=String(labels[x.계정]||x.계정).replace(/[^a-z0-9._-]/gi,'');
    out.push('| '+[x.브랜드,name,x.채널,a?.게시물??'미측정',metric(a,'조회'),metric(a,'댓글'),metric(b,'댓글')].join(' | ')+' |');
  }
  out.push('','## 채널 전체 참고 수치','','제품별 성과로 환산하지 않습니다. 댓글에는 이미 답한 댓글도 포함됩니다.','');
  for(const name of ['instagram','facebook','threads']){
    const stats=data.채널별24시간성과?.[name]?.[0];
    out.push('- '+name+'  '+(stats?'게시물 '+stats.게시물+'개, 조회 '+(stats.조회??'미측정')+' ('+stats.조회집계수+'개 집계), 댓글 '+(stats.댓글??'미측정')+' ('+stats.댓글집계수+'개 집계)':'미측정'));
  }
  for(const x of followup?.스레드계정통계||[])out.push('- 스레드 '+(x.계정||'')+'  '+x.기준일+' 기준 관측한 게시물의 누적 조회 '+x.게시물누적조회+'회 (24시간 비교 제외)');
  const a=data.공식문의60일;
  const val=x=>x==null?'미확인':x+'건';
  out.push('','## 고객 반응','',a?'최근 60일 접수 '+val(a.접수)+' 중 사전예약 '+val(a.사전예약)+', 확인된 상품 문의 '+val(a.상품문의)+', 용도 미확인 '+val(a.용도미확인)+'. 상담 '+val(a.상담)+', 계약 '+val(a.계약)+'.':'공식 문의를 확인하지 못했습니다.',
    '최근 14일 영업 회신 '+val(data.최근14일영업?.회신)+'. 개별 실험과 연결된 결과만 아래 판정에 사용합니다.');
  if(data.장부누락)out.push('기획 장부 '+data.장부누락+'개를 읽지 못해 새 후보의 작성을 보류합니다.');
  out.push('','## 그록에서 넘어온 후보','',
    '오늘 받은 보고서 '+(data.오늘웹봇수??missing)+' / 4. 지난 30일 동안 출처가 일치한 후보입니다. 외부 연락 전에는 접수 조건과 승인을 확인하세요.','');
  if(!ranked.length)out.push('현재 검토할 후보가 없습니다.');
  ranked.forEach(({id,day:d,row:r},i)=>out.push((i+1)+'. '+r.제품+' '+describe[r.구분]+' / '+r.방식+' / '+r.상태+
    (r.공고첨부?' (나라장터 첨부, 자격과 제출 시각 확인 필요)':'')+(r.서버와중복?' (해외 조사와 중복, 추가 작성 제외)':'')+(r.마감까지===null?'':' (마감까지 '+r.마감까지+'일)')+
    (r.근거변경?' (공고 조건이나 근거 변경, 추천 보류)':'')+
    (r.최근원문미확인?' (최근 원문 미확인, 기존 후속 기록만 유지)':'')+'  [자료 보기](../웹봇/'+d+'/콜드메일%20초안.md) \x60'+id+'\x60'));
  for(const x of ranked)if(x.plan)out.push('- '+x.id+' 기획 보류  '+x.plan);
  for(const x of ranked)if(x.draftDay)out.push('- '+x.id+' [이전 초안 검토](../웹봇/'+x.draftDay+'/콜드메일%20초안.md)  공고 조건 변경 여부를 확인한 뒤 검토하세요.');
  out.push('','## 해외 조사','');
  if(analysis?.assessment.check)out.push(analysis.assessment.check.trend,'');
  for(const [name,x] of Object.entries(data.해외조사))out.push('- '+name+'  30일간 보고서 '+x.최근30일보고서+'개, 오늘 새로 확인한 출처 '+(x.오늘새출처??missing));
  for(const [name,urls] of Object.entries(links)){
    out.push('- '+name+'은 그록이 보충했습니다. 원문 대조 '+urls.length+'건');
    for(const url of urls)out.push('  - <'+url+'>');
  }
  out.push('','## 48시간 재평가','');
  if(data.제출성과?.length){
    for(const x of data.제출성과)out.push('- '+x.제품+' '+x.방식+'  최근 30일간 관찰을 마친 제출 '+x.제출+'건 중 연결된 반응 '+x.응답+'건, 거절 '+x.거절+'건, 상담 '+x.상담+'건, 계약 '+x.계약+'건. 단계별 수는 중복될 수 있습니다.');
  }else out.push('48시간을 채운 제출 기록이 없어 방식별 영업 효과는 아직 비교할 수 없습니다.');
  if(!data.재평가?.length)out.push('오늘 판정할 실험이 없습니다.');
  for(const t of data.제출후관찰||[])out.push('- '+t.제품+' '+t.방식+'  실제 제출 기준 '+t.기한+'까지 관찰');
  for(const r of data.재평가||[])out.push('- '+r.기준일+' '+(r.구분??'')+' '+r.제품+' '+r.방식+'  **'+r.판정+'**  '+r.근거);
  out.push('',pilot?.pick?'## 기존 출처의 48시간 조사와 그록 반론':'## 그록의 반론과 48시간 실험','',result?.analysis||'그록 응답 대기 중입니다.','');
  const t=data.실험대상;
  if(result&&t)out.push('**'+t.제품+' '+t.방식+'**  '+t.기한+' 판정 예정  '+t.기준,'');
  if(result)out.push(result.choice,'',result.result,'');
  if(analysis)out.push(...analysis.work.lines);
  if(marketTrend)out.push(...marketTrend.lines);
  if(flow)out.push(...flow.lines);
  if(data.고객반응){
    const f=feedback??data.고객반응;
    out.push('','## 다음 그록 조사','',
      '지난 30일 거절 분류  '+(Object.entries(f.거절30일).map(([k,n])=>k+' '+n+'건').join(', ')||'연결된 기록 없음'),
      '다음에 확인할 가설  '+direction(f),'');
  }
  if(subscription)out.push(...subscription.lines);
  if(analysis)out.push(...analysis.pair.lines);
  out.push('발송과 게시를 실행하지 않는 내부 보고서입니다.','','[그록 원문 확인](../웹봇/오늘.md)','');
  return out.join('\n');
}

export function personalReport(day,data,advice,notes=[]){
  const m=data.메일,s=data.일정수;
  const count=n=>n==null?'미확인':n+'건';
  return ['# '+day+' 개인 비서 메모','',advice||'뮤즈 응답 대기 중입니다.','',
    ...(data.메일대조?[]:[m?'메일 요약 기준일은 '+data.메일기준일+'입니다. 중요 알림 '+m.중요알림+'건과 답장 초안 '+m.답장초안+'건이 있습니다.'+(m.일부누락?' 요약에서 빠진 계정이 있습니다.':''):'최근 이틀간의 메일 요약을 확인하지 못했습니다.']),
    s?'캘린더에 표시된 일정은 오늘 '+count(s.오늘)+', 내일 '+count(s.내일)+'입니다.':'일정을 확인하지 못했습니다.',
    ...privateLines(data),...notes,
    '','[캘린더 열기](https://calendar.google.com/calendar/u/0/r/day)',''].join('\n');
}

// 같은 입력은 한 번만 처리한다. 한쪽이 실패하면 다음 회차는 실패한 호출만 다시 시도한다.
export async function daily({dir,day,kind,load,diagnosis,mode='수동',ask=muse,challenge=redTeam,ready=ask===muse?available:()=>true}){
  fs.mkdirSync(dir,{recursive:true});
  const unlock=locks.acquireLock(path.join(dir,'.brief.lock'));
  if(!unlock)throw Error('실행 중');
  try{
    const business=kind==='회사',repair=mode==='자동';
    const history=path.join(dir,day+'.운영.json');
    const previous=fs.existsSync(history)?readJson(history):null;
    function hold(reason){
      previous.attempt=reason;
      previous.autoTried=true;
      save(history,JSON.stringify(previous)+'\n');
      return {결과:'받음',담당:'PC 대체',까닭:reason};
    }
    if(repair){
      if(!business||previous?.day!==day||previous.latest?.owner!=='PC'||previous.autoTried||
         !previous.scope||previous.latest.reason==='구독 만료')return {결과:'받음',까닭:'복구 대상 없음'};
      // 재시도 도중 중단돼도 원래 보고서를 보존하고 중복 호출을 피한다.
      hold('재시도 미완료');
      if(!await ready())return hold(operation.cause(diagnosis,[]));
    }
    const context=await load();
    const {data}=context;
    if(business&&!repair&&context.discovery?.pick){
      context.discovery=prepareDiscovery(day,()=>context.discovery,save);
      if(context.discovery.error){data.발견실험=null;data.발견성과=null;}
    }
    const file=path.join(dir,day+'.json'),cache=fs.existsSync(file)?readJson(file):{};
    const failures=[];
    async function once(name,input,fn,valid=Boolean){
      const hash=key((kind==='회사'?'v5:'+context.joint?.id+':'+(context.joint?.stamp||'')+':'+(context.discovery?.pick?context.discovery.pick.id+':':'')+(context.desk?.pick?context.desk.pick.id+':'+context.desk.pick.stamp+':':''):'')+JSON.stringify(input));
      if(cache[name]?.hash===hash&&valid(cache[name].answer))return cache[name].answer;
      try{
        const start=Date.now();
        const answer=await fn(input);
        if(!valid(answer)){failures.push(name+' 검토 형식');return null;}
        cache[name]={hash,answer,elapsed:Date.now()-start};
        save(file,JSON.stringify(cache,null,2)+'\n');
        return answer;
      }catch(e){failures.push(e.message==='시간 초과'||e.code==='TIMEOUT'?name+' 시간 초과':name);return null;}
    }
    const scope=key(JSON.stringify([day,...(context.desk?[context.desk.pick?.id,context.desk.pick?.stamp,context.desk.brief]:[]),context.joint?.id,context.joint?.stamp,data.실험대상,data.실험가설,...(context.discovery?.pick?[context.discovery.pick.id]:[])]));
    if(repair&&(previous.scope!==scope||cache.그록?.hash!==previous.hash||!cache.그록?.answer||
        context.joint?.error||data.장부누락||data.오늘웹봇수!==4||
        context.trials?.events?.some(x=>x.id===context.joint?.id&&['거절','보류','제외'].includes(x.stage))))
      return hold('대상 변경');
    const {채널별24시간성과:overall,...scoped}=data;
    // 경과 시간은 보고서에서만 갱신한다. 모델은 24시간 경계를 넘거나 건수가 바뀔 때 다시 부른다.
    if(scoped.승인){
      const {최장시간,...fixed}=scoped.승인;
      scoped.승인=fixed;
    }
    let result=repair?cache.그록.answer:business?await once('그록',scoped,challenge):null;
    if(business&&!result&&data.실험대상){
      // 그록 장애 중에도 정해진 관찰 구간은 지킨다. 그록이 쓴 문장이나 완료 실적으로 표시하지 않는다.
      result={local:true,choice:'댓글 변화',analysis:'그록의 응답을 받지 못해 PC에서 아래의 기본 기준으로 관찰합니다.',
        result:runExperiment('댓글 변화',scoped)};
    }
    const {수주전략:internal,...official}=scoped;
    if(business&&!repair&&context.desk){
      try{saveDesk(dir,context.desk,result,save);}catch{context.desk.errors.push('수주 자료 파일 확인 필요');}
    }
    const prompt=business?businessPrompt({...compact(official),...context.followup,실험결과:result?.result??null,
      그록제안:result?.idea??null,이번제안중복:result?.idea?comparePlan({idea:result.idea.실험안},context.index)?.level??'없음':'대상없음',
      그록반론:result?.critique??null}):privatePrompt(data);
    let usable=false;
    try{usable=repair||await ready();}catch{}
    const answer=usable?await once('뮤즈',prompt,ask,business&&context.flow?opinion:Boolean):null;
    const fallback=!answer;
    const reason=fallback?operation.cause(diagnosis,failures):null;
    if(repair&&fallback)return hold(reason);
    const state=operation.next(previous,day,mode,reason);
    if(business&&fallback&&result&&!result.local)Object.assign(state,{scope,hash:cache.그록.hash});
    context.operation={first:state.first,latest:state.latest,fallback:state.fallback,repaired:state.repaired,attempt:state.attempt};
    let advice=answer;
    if(business&&context.flow){
      context.analysis=saveAnalysis({day,dir,result,answer,context,elapsed:answer?cache.뮤즈?.elapsed:null,save});
      save(path.join(dir,day+'.해외자료.md'),foreignPage(day,context.flow));
      if(answer)advice=context.analysis.assessment.check.advice;
    }
    if(fallback){
      const pending=context.followup?.문의답장승인대기;
      const text=business?(pending?'승인함의 답장을 먼저 확인하세요. ':'')+
        (data.재평가?.length?'48시간 실험 결과를 먼저 확인하세요.':'계정별 반응과 기획 보류 사유를 확인하세요.'):
        (data.메일?.중요알림?'중요 메일 알림을 먼저 확인하세요. ':'')+
        (data.일정수?.내일?'내일 일정을 확인한 뒤 필요한 자료를 준비하세요.':'일정 수와 답장 초안을 확인하세요.');
      advice='**PC 대체 보고**  뮤즈의 구독 또는 응답을 확인하지 못했습니다. '+(business?context.analysis?.assessment.advice??text:privateFallback(data));
    }
    if(fallback&&diagnosis?.note)advice+='\n\n'+diagnosis.note;
    if(business)context.feedback=digest(context.flow?.lost,data.댓글7일?.반복요청,context.analysis?.assessment?.advisory?null:context.analysis?.assessment?.check?.verdict,context.analysis?.assessment,focusFromResults(context.flow?.lanes));
    const status=operation.describe(state);
    if(status)advice+='\n\n'+status;
    const md=business?businessReport(day,context,result,advice):personalReport(day,data,advice,context.notes);
    save(path.join(dir,day+'.md'),md);
    save(path.join(dir,'오늘.md'),md);
    if(business){
      if(context.joint?.error)failures.push('검토 근거');
      context.trials?.commit(result,save);
      if(data.오늘웹봇수!==4)failures.push('웹봇 수신');
      if(!data.채널별24시간성과)failures.push('게시 성과');
      if(data.장부누락)failures.push('기획 장부');
      if(data.공식문의60일===null)failures.push('공식 문의');
      if(data.댓글7일===null)failures.push('소셜 수신함');
      if(data.후속===null)failures.push('문의 후속');
      if(data.승인===null)failures.push('답장 승인함');
      if(context.marketReady===false)failures.push('경쟁 제품 조사');
      if(Object.values(data.해외조사).some(x=>x.오늘새출처===null))failures.push('해외 조사');
      save(path.join(dir,day+'.요약.json'),JSON.stringify(morning.snapshot(day,context,fallback,!!failures.length))+'\n');
    }else{
      if(!data.일정수)failures.push('캘린더');
      else if(data.일정수.오늘==null||data.일정수.내일==null)failures.push(data.일정수.오늘==null?'오늘 캘린더':'내일 캘린더');
      else if(data.일정점검===null)failures.push('일정 간격 미확인 (두 건 이상은 익명 시간 구간 필요)');
      if(data.메일대조){
        if(!data.메일대조.complete)failures.push('메일 대조 미완료');
        else if(data.메일대조.uncertain)failures.push('일부 발송 여부 미확인');
      }else{
        if(data.메일기준일!==day)failures.push('당일 메일 요약');
        if(data.메일?.일부누락)failures.push('메일 계정 일부 누락');
      }
    }
    save(history,JSON.stringify(state)+'\n');
    return {결과:failures.length?'미완료':'받음',까닭:failures.join(', ')||reason||'',담당:fallback?'PC 대체':'뮤즈',
      ...(reason?{대체사유:reason}:{})};
  }finally{unlock();}
}
const companyDir=path.join(vault,'홍보마케팅','뮤즈');
export async function companyContext(day,dir=companyDir,remaining=null,repair=false){
  const now=Date.now();
  const [sources,observation,check]=await Promise.all([
    repair?radar(repo,day,dir):supplement({repo,dir,day,save}),
    market({root,dir,day,save,readOnly:repair}),signals(now)
  ]);
  const links={};
  for(const [name,x] of Object.entries(sources.result))if(x.그록보충){
    links[name]=x.그록보충;delete x.그록보충;x.보충=true;
  }
  const c=companyData(repo,root,day,sources,dir,check.승인);
  const incomplete=!!c.data.장부누락||c.data.오늘웹봇수!==4;
  const trials=tracking({dir,day,root,ranked:c.ranked,category,index:card=>comparePlan(card,c.index),now,missing:incomplete});
  const {flow,joint,desk}=await salesDesk({repo,dir,root,day,ranked:c.ranked,index:c.index,trials,missing:incomplete,save,readOnly:repair,now});
  c.data.수주전략=desk.brief;
  if(!repair){
    try{
      const {summary:s}=board({repo,dir,root},[],now);
      desk.queue='진행 중 '+s.open+'건, 수시 접수 확인 '+s.rolling+'건, 제출 대기 '+s.submit+'건, 48시간 경과 '+s.follow.filter(t=>t<=now).length+'건, 7일 경과 '+s.week.filter(t=>t<=now).length+'건';
    }catch{desk.errors.push('이전 수주 목록 갱신 실패. 마지막 저장본의 기준 시각 확인');}
  }
  if(!repair&&Object.keys(joint.form).length)save(path.join(dir,day+'.검토양식.json'),JSON.stringify(joint.form,null,2)+'\n');
  const marketTrend=trends({dir,day});
  const {구독읽기}=await import('../오리진실적.mjs');
  const subscription=subscriptionView({repo,vault,now,read:구독읽기,usage:remaining});
  Object.assign(c.data,check,{실험대상:trials.active,재평가:trials.done,제출후관찰:trials.waiting,최근판정:trials.recent,
    후보별14일반응:trials.counts,검증결과:flow.today,실패집계:flow.failures,경쟁제품:marketTrend.summary,해외변화:flow.foreign});
  Object.assign(c.data,{고객반응:digest(flow.lost,check.댓글7일?.반복요청),전날인계:yesterday(dir,offset(day,1)),
    실제전환:flow.conversion,유형별실적:flow.lanes,수주검토:joint.summary,실험가설:joint.focus,제출성과:trials.lessons});
  const pilot=prepareDiscovery(day,()=>discovery(root,day,c.index,now));
  c.data.발견실험=pilot.brief;
  c.data.발견성과=pilot.outcomes.counts;
  return {...c,desk,discovery:pilot,links,trials,flow,joint,marketTrend,marketReady:observation.complete,subscription};
}

// 접수 당시의 후보 목록에서 찾는다. 늦게 붙은 웹봇 카드가 앞선 해외 접수증을 가리지 않는다.
export function recordOutcome({repo,dir,root},id,stage,ms,reason){
  const at=seoul(ms),flow=pipeline({repo,dir,root,day:at});
  if(!flow.sources.has(id)){
    let old;
    try{old=openBook(dir)[id];}catch{/* 기존 웹봇 카드 결과는 독립적으로 기록한다. */}
    if(old&&old.date<=at)flow.tracking.push({id,date:old.date});
  }
  if(flow.tracking.some(x=>x.id===id))appendOutcome(dir,at,id,stage,flow,ms,reason);
  else record(root,id,stage,at,ms,reason);
}

// 회사와 개인 보고마다 하루 한 번만, 만료 전이라고 확인한 Power 구독에서만 첫 사용을 점검한다.
// 별도 호출이 없는 단순 사용량 조회와 다른 오류에서는 이 경로를 쓰지 않는다.
export function reportUsage(dir,day,{read,probe=muse,now=Date.now,diagnosis={},book=path.join(repo,'docs','AI_계정과_크레딧.md')}={}){
  function stop(code,note){Object.assign(diagnosis,{code,note});return null;}
  if(day!==seoul(now()))return stop('날짜 변경','보고 날짜가 바뀌어 연결 점검을 중단했습니다.');
  let rows;
  try{rows=fs.readFileSync(book,'utf8').split(/\r?\n/).filter(s=>s.startsWith('| Muse Code(Meta) Power Usage 구독 |'));}
  catch{return stop('장부 미확인','계정 장부를 읽지 못해 PC에서 처리합니다. 뮤즈 사용량 조회와 모델 호출은 건너뜁니다.');}
  const field=rows.length===1?rows[0].split('|')[2].trim():'';
  const until=/\b(20\d\d-\d\d-\d\d) 만료(?:\*\*)? 확인(?:\(\d\d-\d\d\))?(?:\. |\.?$)/.exec(field)?.[1];
  if(!until||field.match(/만료/g)?.length!==1||!Number.isFinite(Date.parse(until))||new Date(until).toISOString().slice(0,10)!==until)
    return stop('장부 미확인','계정 장부에서 유효한 구독 만료일을 확인하지 못해 PC에서 처리합니다. 만료일 확인 문구와 중복 여부를 확인하세요.');
  if(day>=until)return stop('구독 만료','구독 만료 예정일부터 PC에서 처리합니다.');
  let note='구독 사용량을 조회하지 못했습니다.';
  diagnosis.code='한도 미확인';
  const result=usage({read,firstUse(){
    diagnosis.code='첫 사용 한도 미확인';
    if(day!==seoul(now()))return false;
    try{fs.writeFileSync(path.join(dir,day+'.구독점검'),'1\n',{flag:'wx',mode:0o600});}
    catch(e){
      note=e.code==='EEXIST'?'오늘 이 보고의 연결 점검을 이미 시도했습니다.':'점검 기록을 남길 수 없어 연결을 시도하지 않았습니다.';
      return false;
    }
    diagnosis.code='연결 점검 실패';
    note='새 사용 구간의 연결 점검에 실패했습니다.';
    probe('구독 연결 점검입니다. 도구 없이 확인 두 글자만 출력하세요.');
    note='보고 날짜가 바뀌어 연결 점검을 중단했습니다.';
    if(day!==seoul(now()))return false;
    diagnosis.code='첫 사용 한도 미확인';
    note='연결 점검 후에도 유료 한도를 확인하지 못했습니다.';
    return true;
  }});
  if(day!==seoul(now()))return stop('날짜 변경','보고 날짜가 바뀌어 연결 점검을 중단했습니다.');
  if(result)diagnosis.code=result.available?null:'한도 소진';
  diagnosis.note=result?(result.available?'':'구독 사용량 한도에 도달했습니다.'):note;
  return result;
}

export async function main(args){
  const day=seoul();
  if(args[0]==='수주목록'){
    const {summary,rows}=board({repo,dir:companyDir,root},args.slice(1));
    return {결과:'갱신',진행:summary.open,수시:summary.rolling,제출대기:summary.submit,
      후속:summary.follow.filter(t=>t<=Date.now()).length,주간확인:summary.week.filter(t=>t<=Date.now()).length,문의확인:summary.inquiries.filter(t=>t<=Date.now()).length,단계:rows.find(x=>x.id===args[2])?.step};
  }
  const privateDir=path.join(vault,'개인비서','뮤즈');
  if(args.length===1&&args[0]==='--저녁확인')return eveningCheck(privateDir,day);
  if(args[0]==='발견기록'&&[6,7].includes(args.length)){
    return {결과:observe(root,args.slice(1))?'기록':'기존 기록'};
  }
  if(args.length===1&&args[0]==='--발견시연'){
    const {plans}=await import('./기획대조.mjs');
    const pilot=discovery(root,day,plans(repo));
    makeDemo(pilot,save);
    return {결과:pilot.pick?'시연 준비':'보류',선정:pilot.pick?.form,식별자:pilot.pick?.id,사유:pilot.reason,누락:pilot.missing};
  }
  if(args.length===1&&args[0]==='--수주준비'){
    fs.mkdirSync(companyDir,{recursive:true});
    const release=locks.acquireLock(path.join(companyDir,'.brief.lock'));
    if(!release)throw Error('회사 보고 중');
    try{
      const c=companyData(repo,root,day,radar(repo,day,companyDir),companyDir);
      const events=[root,path.dirname(root),companyDir].flatMap(p=>feedback(p,day));
      const {desk,joint}=await salesDesk({repo,root,dir:companyDir,day,ranked:c.ranked,index:c.index,trials:{events},
        missing:!!c.data.장부누락||c.data.오늘웹봇수!==4,save,now:Date.now()});
      const report=path.join(companyDir,day+'.수주전략.md');
      const form=path.join(companyDir,day+'.영상검토양식.json');
      if(desk.stats&&!fs.existsSync(form))save(form,JSON.stringify(joint.form,null,2)+'\n');
      if(!fs.existsSync(report))saveDesk(companyDir,desk,null,save);
      else if(desk.stats){
        const extra=path.join(companyDir,day+'.영상의뢰.md');
        if(!fs.existsSync(extra))saveDesk(companyDir,desk,null,(f,s)=>{
          if(f===report)save(extra,s);
          else if(!fs.existsSync(f))save(f,s);
        });
      }
      board({repo,dir:companyDir,root});
      return {결과:desk.errors.length||joint.order.held?'확인 필요':'준비',선정:desk.pick?.status||'없음',
        신호:desk.brief.원문일치,후속:desk.follow.counts,경고:desk.errors};
    }finally{release();}
  }
  if(args.length===1&&args[0]==='--수주검토'){
    // 접수나 검토근거 보완 직후 보고서와 같은 선정을 다시 읽는다. 모델 호출과 보고서 변경은 없다.
    const {data,ranked}=companyData(repo,root,day,radar(repo,day,companyDir),companyDir);
    const events=[root,path.dirname(root),companyDir].flatMap(p=>feedback(p,day));
    const flow=pipeline({repo,dir:companyDir,root,day,events});
    const missing=!!data.장부누락||data.오늘웹봇수!==4;
    const joint=collaboration({day,ranked:addOffers(companyDir,day,ranked),flow,trials:{events},dir:companyDir,missing});
    return {결과:missing||joint.error?'미완료':'받음',우선:joint.order.shortlist.map(x=>x.id),근거보완:joint.order.need.map(x=>x.id)};
  }
  if(args[0]==='결과'){
    if(['제출','견적'].includes(args[2])){
      if(args.length!==5)throw Error('제출 시각과 접수증 필요');
      return main(['수주목록','접수증',...args.slice(1)]);
    }
    const reason=args.at(-2)==='--사유'?args.at(-1):undefined;
    if(reason!==undefined)args=args.slice(0,-2);
    if(![3,4].includes(args.length))throw Error('결과 입력');
    if(seoul()!==day)throw Error('기준일 변경');
    if(args[1]&&/^[a-f0-9]{16}$/.test(args[1])){
      recordOutcome({repo,dir:companyDir,root},args[1],args[2],eventTime(args[3]),reason);
    }else throw Error('식별자 확인');
    try{board({repo,dir:companyDir,root});}catch{return {결과:'기록',경고:'수주 목록 갱신 필요'};}
    return {결과:'기록'};
  }
  if(args.length===5&&args[0]==='시간'){
    recordTime(companyDir,args[2],args[1],args[3],args[4],save);
    return {결과:'기록'};
  }
  const repair=args[0]==='--회사복구';
  const scheduled=args[0]==='--회사'&&args[1]==='--예약'&&args.length===2;
  const diagnosis={};
  if((args[0]==='--회사'||repair)&&(args.length===1||scheduled)){
    let remaining;
    const check=()=>!!(remaining=reportUsage(companyDir,day,{diagnosis}))?.available;
    return daily({kind:'회사',day,dir:companyDir,diagnosis,mode:repair?'자동':scheduled?'예약':'수동',
      ready:()=>repair?check():!!remaining?.available&&day===seoul(),load:()=>{
        if(!repair)check();
        return companyContext(day,companyDir,remaining,repair);
      }});
  }
  if(args[0]!=='--개인')throw Error('실행 구분');
  const checked=args.at(-1)==='--메일대조';
  if(checked)args=args.slice(0,-1);
  const timed=args.length===5&&args[4]==='--시간표';
  if((!timed&&args.length!==4)||args[1]!==day||!args.slice(2,4).every(x=>/^(?:0|[1-9]\d{0,4}|미확인)$/.test(x)))throw Error('일정 건수 확인');
  const calendar={today:Number(args[2]),tomorrow:Number(args[3])};
  const mail=path.join(process.env.LOCALAPPDATA,'synk','mail-sweep');
  const extra=timed?JSON.parse(fs.readFileSync(0,'utf8').replace(/^\uFEFF/,'')):{};
  const dir=privateDir,started=Date.now();
  const result=await daily({kind:'개인',day,dir,diagnosis,ready:()=>!!reportUsage(dir,day,{diagnosis})?.available,load:async()=>({
    notes:preparation(dir,day,path.join(repo,'docs','AI_계정과_크레딧.md')),
    data:checked?{...personalCheck(mail,day,calendar,extra,started,true),메일대조:await checkMail()}:
      {...personalData(mail,day,calendar),...personalCheck(mail,day,calendar,extra)}
  })});
  if(started>=Date.parse(day+'T19:30:00+09:00')&&seoul()===day)
    save(path.join(dir,day+'.저녁확인'),result.결과==='받음'?day:'미완료');
  return result;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{
    const r=await main(process.argv.slice(2));
    console.log(JSON.stringify(r));
    if(r.결과==='미완료')process.exitCode=1;
  }catch{
    console.log(JSON.stringify({결과:'실패',까닭:'비공개 보관함과 실행 상태를 확인하세요.'}));
    process.exitCode=1;
  }
}
