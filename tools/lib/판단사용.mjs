// 공개 저장소에는 남기지 않는 작업별 조회 기록. 코드는 작업과 추천 내용을 함께 식별한다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { 누락대조, 근거조회 } from './오리진판단효과.mjs';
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
export function 수집검사(v,ms) {
  if(v?.판!==1 || !(Date.parse(v.시각)<=ms+60000 && ms-Date.parse(v.시각)<3600000)) throw Error('STALE');
  const 전체={};
  for(const k of ['분류완료','자동','정밀','대기','코드','기타','통과','제외','Snap','Gemini','불확실','장애','직접사용','사용예정','판단변경','보류','미선택']) {
    const n=v.전체?.[k];
    if(!Number.isSafeInteger(n)||n<0) throw Error('BAD_COUNT');
    전체[k]=n;
  }
  if(전체.자동+전체.정밀!==전체.분류완료 || 전체.통과+전체.제외!==전체.자동 || 전체.Snap+전체.Gemini!==전체.자동) throw Error('TOTAL');
  return {상태:'정상',시각:v.시각,...전체,분류비율:전체.분류완료?전체.자동/전체.분류완료:null};
}

async function 서버조회() {
  try {
    const {address,sshArgs}=await import('../수집서버/설치.mjs');
    const raw=execFileSync('ssh',[...sshArgs(),'synk@'+await address(),'cat /srv/synk-collect/decision-usage.json'],
      {encoding:'utf8',windowsHide:true,timeout:18000,maxBuffer:65536,stdio:['ignore','pipe','ignore']});
    return 수집검사(JSON.parse(raw),Date.now());
  } catch { return {상태:'최근 수집 실적 미확인'}; }
}

export async function 실제사용(집계,root,ms) {
  if(!자리()) return undefined;
  const 수집=await 서버조회();
  const 추천=적용대조(집계.목록,읽기(ms),ms,rows=>누락대조(root,rows,ms,근거조회(root)));
  return {시각:new Date(ms).toISOString(),수집,추천};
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
      (v.유효성미확인?' 추천 유효성 미확인.':'');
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
