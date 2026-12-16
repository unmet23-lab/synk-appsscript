import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import grok from '../lib/그록호출.js';
import {choices,runExperiment} from './실험.mjs';

function museExe(){
  if(process.platform!=='win32')return 'muse';
  const dir=path.join(process.env.LOCALAPPDATA,'Programs','muse');
  const v=fs.readFileSync(path.join(dir,'.muse-version'),'utf8').trim();
  if(!/^[\w.-]+$/.test(v))throw Error('뮤즈 설치 확인');
  return path.join(dir,'muse-bin-'+v+'.exe');
}
export const museArgs=['exec','--provider','meta','--model','muse-spark-1.3','--preset','empty','-c','run.toolset=[]','-c','telemetry.enabled=false',
  '--contributor-mode','off','--reasoning-effort','max','--approval-mode','untrusted','--approval-judge','off',
  '--no-session-log','--no-foreign-personal-context','--disable-shell','--disable-write','--disable-web-tools','--max-model-steps','1'];

const subEnv=()=>Object.fromEntries(Object.entries(process.env).filter(([k])=>!/(API_KEY|TOKEN|PASSWORD|SECRET)/i.test(k)));
export function allowance(v){
  const a=v?.allowance;
  if(!a||!/^Muse Code Power Usage$/i.test(a.tier||''))return false;
  return [a.window,a.weekly].every(x=>Number.isFinite(x?.usedPercent)&&x.usedPercent>=0&&x.usedPercent<100);
}
export function available(){
  try{
    const r=spawnSync(museExe(),['usage','--json'],{env:subEnv(),cwd:os.tmpdir(),windowsHide:true,encoding:'utf8',timeout:18000});
    return r.status===0&&allowance(JSON.parse(r.stdout));
  }catch{return false;}
}
export function muse(prompt){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synk-brief-'));
  const file=path.join(temp,'brief.txt');
  try{
    fs.writeFileSync(file,prompt,{mode:0o600,flag:'wx'});
    const env=subEnv();
    const r=spawnSync(museExe(),[...museArgs,'--prompt-file',file],{
      cwd:temp,env,windowsHide:true,encoding:'utf8',timeout:300000,maxBuffer:1024*1024
    });
    if(r.status!==0||!r.stdout?.trim())throw Error(r.error?.code==='ETIMEDOUT'?'시간 초과':'뮤즈 실행 확인');
    return text(r.stdout);
  }finally{
    fs.rmSync(file,{force:true});
    try{fs.rmdirSync(temp);}catch{}
  }
}
export function text(s){
  if(typeof s!=='string'||!s.trim()||s.length>3500||!/[가-힣]/.test(s))throw Error('응답 형식 확인');
  return s.replace(/[<>\u0000-\u0008\u202a-\u202e\u2066-\u2069]/g,'').replace(/(?:https?:|file:|www\.)\S+|\S+@\S+/gi,'[생략]').trim();
}

// 계정명은 공개 장부 식별자다. 부분 집계 합계로 비교하지 않도록 덜 모인 값은 null로 준다.
export function compact(data){
  const {계정별성과, ...rest}=data;
  return {...rest,계정별성과:(계정별성과||[]).map(x=>[x.브랜드,x.계정,...x.기간.map(v=>v?{
    게시물:v.게시물,조회:v.조회집계수===v.게시물?v.조회:null,댓글:v.댓글집계수===v.게시물?v.댓글:null}:null)])};
}

export async function redTeam(data){
  const message='SYNK 사업 레드팀이다. 웹 검색과 외부 작업 없이 오늘 실험대상에 지정된 제품과 방식의 가설, 가장 큰 약점, 관찰 항목과 중단 조건을 지정 기준 그대로 한국어 세 문장으로 적는다. 대상이 없으면 새 실험 없이 기존 결과만 검토한다. 최근판정에서 중단한 가설을 다시 권하지 않는다. 공식문의60일, 영업 회신과 댓글은 서로 다른 집계다. 실제 고객 반응에서 배울 점을 적되 어느 것도 개별 후보의 성과로 연결하지 마라. 브랜드와 계정을 섞지 말 것. 최근 7일과 그 전 7일 순이다. 첫 줄은 계산 이름 하나만 쓰고 다음 줄에 본문을 써라. '+choices.join(' / ')+'\n'+JSON.stringify(compact(data));
  const r=await grok.부르기({프롬프트:message,웹:false,노력:'low',시간초:150,턴:3});
  const [choice,...lines]=r.글.trim().split(/\r?\n/);
  const selected=choice.replace(/[*_]/g,'').trim();
  return {choice:selected,analysis:text(lines.join('\n')),result:runExperiment(selected,data)};
}
export const businessPrompt=data=>'SYNK 공식 Meta 채널 후속 관리 담당이다. 한국어 존댓말로 180자 안에서 세 문장으로 요약한다. 답장 승인 대기가 있으면 먼저 알리고, 첫 24시간 댓글 변화가 큰 계정 하나와 다음 확인할 실험만 적는다. 표가 따로 있으니 수치를 나열하지 않는다. 최근 7일과 직전 7일 순이다. 귀속 근거 없이 다른 계정 및 제품의 댓글을 이어 붙이지 않는다. 공식 문의 60일, 영업 회신, 댓글과 승인 대기는 각각 별개다. 과거 60일 문의를 어제 실적으로 쓰지 않는다. 누적 조회, 누락 집계와 null은 비교하지 않는다. 조사 전용, 기획 보류, 중단, 서버 중복은 제안과 연락에서 제외한다. 외부 행동을 실행했다고 말하지 않는다.\n'+JSON.stringify(data);
export const privatePrompt=data=>'개인 일정 비서다. 아래 건수만으로 오늘 저녁과 내일의 확인 순서를 한국어 두 문장으로 정리한다. null은 미확인이고 전날 요약은 전날로 명시한다. 중요한 메일, 답장 초안과 일정을 구별한다. 이름, 시간, 내용이나 처리 여부를 추정하지 않는다.\n'+JSON.stringify(data);
