import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import shared from '../lib/공용작업본.js';
import locks from '../lib/backup-primitives.cjs';
import {companyData,personalData,offset} from './인계자료.mjs';
import {businessPrompt,privatePrompt,muse,redTeam} from './역할호출.mjs';
import {readJson,record} from './성과.mjs';
import {seoul,key} from './선별.mjs';

const repo=shared.공용작업본(fileURLToPath(new URL('../../',import.meta.url)));
const vault=path.join(os.homedir(),'Documents','SYNK-보관함');
const root=path.join(vault,'홍보마케팅','웹봇');
const missing='미확인';
const describe={lead:'수주',promo:'무료 홍보',partner:'제휴',market:'시장 조사'};
function save(file,value){
  const tmp=file+'.'+randomUUID()+'.tmp';
  fs.writeFileSync(tmp,value,{flag:'wx',mode:0o600});
  fs.renameSync(tmp,file);
}

export function businessReport(day,{data,ranked,followup},result,advice){
  const pending=followup?.문의답장승인대기;
  const out=['# '+day+' 공식 채널과 후속 업무','',
    pending==null?'문의 답장 승인 대기 건수는 미확인입니다.':'**문의 답장 승인 대기 '+pending+'건**  [문의함 열기](https://workspace.synk.im/?tab=crm&section=inquiries)',
    '',advice||'뮤즈 응답 대기 중입니다. 아래는 기존 기록에서 확인한 내용입니다.','',
    '## 공식 채널','',offset(day,8)+'부터 '+offset(day,2)+'까지 게시한 콘텐츠의 첫 24시간입니다. 댓글 수에는 이미 답한 댓글도 포함됩니다.',''];
  for(const name of ['instagram','facebook','threads']){
    const stats=data.채널별24시간성과?.[name]?.[0];
    out.push('- '+name+'  '+(stats?'게시물 '+stats.게시물+'개, 조회 '+(stats.조회??'미측정')+' ('+stats.조회집계수+'개 집계), 댓글 '+(stats.댓글??'미측정')+' ('+stats.댓글집계수+'개 집계)':'미측정'));
  }
  for(const x of followup?.스레드계정통계||[])out.push('- 스레드 계정 통계  '+x.기준일+' 기준 관측한 게시물의 누적 조회 '+x.게시물누적조회+'회 (24시간 비교 제외)');
  out.push('','## 그록에서 넘어온 후보','',
    '오늘 받은 보고서 '+(data.오늘웹봇수??missing)+' / 4. 지난 30일 동안 출처가 일치한 후보입니다. 외부 연락 전에는 접수 조건과 승인을 확인하세요.','');
  if(!ranked.length)out.push('현재 검토할 후보가 없습니다.');
  ranked.forEach(({id,day:d,row:r},i)=>out.push((i+1)+'. '+r.제품+' '+describe[r.구분]+' / '+r.방식+' / '+r.상태+
    (r.서버와중복?' (해외 조사와 중복, 추가 작성 제외)':'')+(r.마감까지===null?'':' (마감까지 '+r.마감까지+'일)')+
    '  [자료 보기](../웹봇/'+d+'/콜드메일%20초안.md) \x60'+id+'\x60'));
  out.push('','## 뮤즈의 해외 조사','');
  for(const [name,x] of Object.entries(data.해외조사))out.push('- '+name+'  30일간 보고서 '+x.최근30일보고서+'개, 오늘 새로 확인한 출처 '+(x.오늘새출처??missing));
  out.push('','## 그록의 반론과 48시간 실험','',result?.analysis||'그록 응답 대기 중입니다.','');
  if(result)out.push(result.choice,'',result.result,'');
  out.push('발송과 게시를 실행하지 않는 내부 보고서입니다.','','[그록 원문 확인](../웹봇/오늘.md)','');
  return out.join('\n');
}

export function personalReport(day,data,advice){
  const m=data.메일,s=data.일정수;
  return ['# '+day+' 개인 비서 메모','',advice||'뮤즈 응답 대기 중입니다.','',
    m?'메일 요약 기준일은 '+data.메일기준일+'입니다. 중요 알림 '+m.중요알림+'건과 답장 초안 '+m.답장초안+'건이 있습니다.'+(m.일부누락?' 요약에서 빠진 계정이 있습니다.':''):'최근 이틀간의 메일 요약을 확인하지 못했습니다.',
    s?'캘린더에 표시된 일정은 오늘 '+s.오늘+'건, 내일 '+s.내일+'건입니다.':'일정을 확인하지 못했습니다.',
    '','[캘린더 열기](https://calendar.google.com/calendar/u/0/r/day)',''].join('\n');
}

// 같은 입력은 한 번만 처리한다. 한쪽이 실패하면 다음 회차는 실패한 호출만 다시 시도한다.
export async function daily({dir,day,kind,load,ask=muse,challenge=redTeam}){
  const unlock=locks.acquireLock(path.join(dir,'.brief.lock'));
  if(!unlock)throw Error('실행 중');
  try{
    const context=await load();
    const {data}=context;
    const file=path.join(dir,day+'.json'),cache=fs.existsSync(file)?readJson(file):{};
    const failures=[];
    async function once(name,input,fn){
      const hash=key(JSON.stringify(input));
      if(cache[name]?.hash===hash&&cache[name].answer)return cache[name].answer;
      try{
        const answer=await fn(input);
        cache[name]={hash,answer};
        save(file,JSON.stringify(cache,null,2)+'\n');
        return answer;
      }catch(e){failures.push(e.message==='시간 초과'||e.code==='TIMEOUT'?name+' 시간 초과':name);return null;}
    }
    const business=kind==='회사';
    const result=business?await once('그록',data,challenge):null;
    const prompt=business?businessPrompt({...data,...context.followup,실험결과:result?.result??null}):privatePrompt(data);
    const advice=await once('뮤즈',prompt,ask);
    const md=business?businessReport(day,context,result,advice):personalReport(day,data,advice);
    save(path.join(dir,day+'.md'),md);
    save(path.join(dir,'오늘.md'),md);
    if(business){
      if(data.오늘웹봇수!==4)failures.push('웹봇 수신');
      if(!data.채널별24시간성과)failures.push('게시 성과');
    }else{
      if(!data.일정수)failures.push('캘린더');
      if(data.메일기준일!==day)failures.push('당일 메일 요약');
    }
    return {결과:failures.length?'미완료':'받음',까닭:failures.join(', ')};
  }finally{unlock();}
}
export async function main(args){
  const day=seoul();
  if(args.length===3&&args[0]==='결과'){
    record(root,args[1],args[2],day);
    return {결과:'기록'};
  }
  if(!['--회사','--개인'].includes(args[0])||(args[0]==='--회사'&&args.length!==1))throw Error('실행 구분');
  if(args[0]==='--회사')return daily({kind:'회사',day,dir:path.join(vault,'홍보마케팅','뮤즈'),
    load:()=>companyData(repo,root,day)});
  // 캘린더 연결은 Codex 앱에만 있다. 실행 인자로 건수 외의 문자열을 받지 않는다.
  if(args.length!==4||args[1]!==day||!args.slice(2).every(x=>/^(?:0|[1-9]\d{0,4}|미확인)$/.test(x)))throw Error('일정 건수 확인');
  const calendar={today:Number(args[2]),tomorrow:Number(args[3])};
  return daily({kind:'개인',day,dir:path.join(vault,'개인비서','뮤즈'),load:async()=>({
    data:personalData(path.join(process.env.LOCALAPPDATA,'synk','mail-sweep'),day,calendar)
  })});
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
