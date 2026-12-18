import { 추천대상 } from './세션별추천.mjs';
// 비공개 PC 폴더에 한국 날짜당 한 번만 기록한다. 일반 조회는 전송하거나 쓰지 않는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { 이름, 결정 } from './오리진Decision2.mjs';
import 효율 from './판단효율.js';
import { 권고, 판단요약, 질문만들기, 기획목표 } from './오리진판단.mjs';

const 날짜 = ms => new Date(ms+32400000).toISOString().slice(0,10);
const 기본 = path.join(os.homedir(),'SYNK_보안','오리진판단');
function 위치(시험) {
  if (시험 && (!process.env.NODE_TEST_CONTEXT || !시험.폴더 || path.resolve(시험.폴더) === 기본)) throw Error('TEST_ONLY');
  if (process.env.NODE_TEST_CONTEXT && !시험) return null;
  const dir = 시험?.폴더 ?? 기본;
  if (fs.existsSync(dir) && !fs.lstatSync(dir).isDirectory()) throw Error('INVALID_DIRECTORY');
  return dir;
}

function 읽기(dir, 날) {
  if (!dir) return null;
  const file = path.join(dir,날+'.json');
  const st = fs.lstatSync(file,{throwIfNoEntry:false});
  if (!st) return null;
  if (!st.isFile() || st.size > 200000) throw Error('INVALID_RECORD');
  const v = JSON.parse(fs.readFileSync(file,'utf8'));
  if (v.날 !== 날 || v.모델 !== 이름 || v.버전 !== 1 || !Array.isArray(v.답) || v.답.length > 64) throw Error('INVALID_RECORD');
  return v;
}

// 답과 기존 후보의 지문이 모두 맞을 때만 그날의 선택을 다시 표시한다.
export function 대조(문항, 기록) {
  const 목록 = [];
  if (기록?.상태 === '성공') {
    const 표 = new Map(기록.답.map(x=>[x.키,x]));
    for (const q of 문항) if (표.has(q.키)) 목록.push(권고(q,표.get(q.키)));
  }
  const 상태 = 기록?.상태 === '성공' && 목록.length !== 문항.length
    ? (목록.length ? '일부 변경' : '일치 없음') : 기록?.상태 ?? '조회 전';
  return { 모델:이름, 상태, 입력토큰:기록?.입력토큰 ?? 0, 소요ms:기록?.소요ms ?? null,
    문항수:문항.length, 요약:판단요약(목록), 목록 };
}

export async function 일일판단(문항, 지금ms, 갱신 = false, 시험) {
  try {
    const dir = 위치(시험), 날 = 날짜(지금ms);
    const 기존 = 읽기(dir,날);
    if (!dir || 기존 || !갱신 || !문항.length || (!시험 && (process.env.CI || Math.abs(Date.now()-지금ms)>600000)))
      return 대조(문항,기존);
    fs.mkdirSync(dir,{recursive:true, mode:0o700});
    const 파일 = path.join(dir,날+'.json'), 잠금 = 파일+'.lock';
    // 두 보고가 겹치거나 중단돼도 다음 날짜의 요청에는 영향을 주지 않는다.
    try { fs.writeFileSync(잠금,'',{flag:'wx',mode:0o600}); }
    catch (e) { if (e.code === 'EEXIST') return 대조(문항,읽기(dir,날)); throw e; }
    const 임시 = 파일+'.'+randomUUID();
    try {
      const 이전 = 읽기(dir,날);
      if (이전) return 대조(문항,이전);
      const 시작 = Date.now();
      const 대상 = 문항.slice(0,64);
      const r = await (시험?.호출 ?? 결정)(대상);
      const 기록 = { 버전:1, 모델:이름, 날, 시각: new Date(지금ms).toISOString(), 소요ms:Date.now()-시작,
        상태:r.ok ? '성공' : '기존 기준 유지', 사유:r.ok ? null : r.reason,
        입력토큰:r.입력토큰 ?? 0, 문항수:문항.length, 답:[] };
      if (r.ok) {
        if (r.답.length !== 대상.length) throw Error('INVALID_RECORD');
        기록.답 = 대상.map((q,i)=>({ 키:q.키, ...r.답[i], 당시:권고(q,r.답[i]) }));
      }
      const 결과 = 대조(문항,기록);
      fs.writeFileSync(임시, JSON.stringify(기록), {flag:'wx',mode:0o600});
      fs.renameSync(임시,파일);
      if(!시험)효율.기록({업무:'업무추천',대상:문항.length,후보:대상.length,항목:대상.length,시도:1,
        판단ms:기록.소요ms,입력토큰:기록.입력토큰,Gemini:r.ok?1:0,장애:r.ok?0:1,
        판단단가USD:기록.입력토큰*0.10/1e6,원가누락:r.ok?0:1});
      return 결과;
    } finally { fs.rmSync(잠금,{force:true}); }
  } catch { return { ...대조(문항,null), 상태:'판단 확인 필요' }; }
}

// 구현 담당자가 작업을 맡으면 '예정' 목록에서 빠진다. 오늘 후보와 단서가 같은 경우에만 이어서 읽는다.
function 작업문항(장, 결과, 분석) {
  if (!분석 || !장 || 장.id !== 결과.id || !추천대상(장)) return null;
  return 질문만들기({ 변화:분석.변화, 예정:[결과] },new Map(),기획목표([장]));
}

export async function 작업판단(장, 결과, 분석, ms, 시험) {
  const q = 작업문항(장,결과,분석);
  return q ? (await 일일판단(q,ms,false,시험)).목록 : [];
}

// 한 보고 안의 작업들만 같은 기록을 쓴다. 다음 조회나 날짜로 넘기지 않는다.
export function 작업판단묶음(ms, 시험) {
  const 기록 = 읽기(위치(시험),날짜(ms));
  return (장,결과,분석) => {
    const q = 작업문항(장,결과,분석);
    return q ? 대조(q,기록).목록 : [];
  };
}

export function 기록조회(ms, 시험) {
  const dir = 위치(시험), 일별 = [];
  for(let i=13;i>=0;i--) {
    const 날 = 날짜(ms-i*86400000);
    try {
      const r = 읽기(dir,날);
      if (!r) { 일별.push({날,상태:'미관측'}); continue; }
      const 목록 = r.답.map(x=>x.당시);
      일별.push({ 날, 모델:r.모델, 상태:r.상태, 사유:r.사유, 시각:r.시각, 소요ms:r.소요ms, 입력토큰:r.입력토큰,
        문항수:r.문항수, 요약:판단요약(목록), 목록 });
    } catch { 일별.push({날,상태:'읽기 실패'}); }
  }
  return { 성공일:일별.filter(x=>x.상태==='성공').length, 일별 };
}
