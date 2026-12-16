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
export const museArgs=['exec','--provider','meta','--model','muse-spark-1.3','--preset','empty',
  '--contributor-mode','off','--reasoning-effort','max','--approval-mode','untrusted','--approval-judge','off',
  '--no-session-log','--no-foreign-personal-context','--disable-shell','--disable-write','--disable-web-tools','--max-model-steps','1'];

export function muse(prompt){
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'synk-brief-'));
  const file=path.join(temp,'brief.txt');
  try{
    fs.writeFileSync(file,prompt,{mode:0o600,flag:'wx'});
    const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/(API_KEY|TOKEN|PASSWORD|SECRET)/i.test(k)));
    const r=spawnSync(museExe(),[...museArgs,'--prompt-file',file],{
      cwd:temp,env,windowsHide:true,encoding:'utf8',timeout:480000,maxBuffer:1024*1024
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

export async function redTeam(data){
  const message='SYNK 사업 레드팀이다. 웹 검색과 외부 작업 없이 이 숫자에 근거해 오늘 후보 가운데 하나를 골라 우리 제품 또는 홍보 가설의 약점 하나와 48시간 안에 관찰할 행동, 중단 조건을 한국어 세 문장으로 적어라. 가설과 관측을 구분하고 자료가 없으면 단정하지 마라. 채널 성과는 최근 7일과 그 전 7일 순이다. 확인할 계산 하나를 골라 첫 줄에 정확히 다음 세 문구 중 하나만 쓰고 다음 줄부터 본문을 써라. '+choices.join(' / ')+'\n'+JSON.stringify(data);
  const r=await grok.부르기({프롬프트:message,웹:false,시간초:320,턴:8});
  const [choice,...lines]=r.글.trim().split(/\r?\n/);
  const selected=choice.replace(/[*_]/g,'').trim();
  return {choice:selected,analysis:text(lines.join('\n')),result:runExperiment(selected,data)};
}
export const businessPrompt=data=>'SYNK의 공식 Meta 채널과 후속 관리 담당이다. 이 내부 집계만 보고 다음 조치 3가지를 우선순위대로 한국어 5문장 이내로 적는다. 최근 7일과 직전 7일 순으로 수집된 24시간 성과를 보고 채널별 변화, 회신이나 검토 대기, 장기 추적할 질문 하나를 다룬다. 문의 답장 승인 대기가 있으면 최우선으로 검토를 권한다. 댓글, 영업 회신, 문의 답장은 서로 별개다. 댓글 수를 검토 대기 건수로 간주하지 않는다. 스레드 계정 통계는 누적치로 하루 성과와 비교하지 않는다. 일부만 집계된 조회 합계는 증감으로 해석하지 않는다. 누구나 읽기 쉬운 존댓말로 쓴다. null은 미측정이다. 조사 전용과 서버 중복은 연락 후보로 올리지 않는다. 후보는 배열 순번(1부터)으로만 지칭한다. 고객 메시지를 작성하거나 게시, 연락, 열람, 확인을 실행했다고 주장하지 않는다.\n'+JSON.stringify(data);
export const privatePrompt=data=>'개인 일정 비서다. 아래 건수만으로 오늘 저녁과 내일의 확인 순서를 한국어 두 문장으로 정리한다. null은 미확인이고 전날 요약은 전날로 명시한다. 중요한 메일, 답장 초안과 일정을 구별한다. 이름, 시간, 내용이나 처리 여부를 추정하지 않는다.\n'+JSON.stringify(data);
