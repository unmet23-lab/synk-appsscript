#!/usr/bin/env node
// 운영 PC에서만 실행. 서버는 기존 문의 접수의 조회 두 가지, 돈장부는 읽기 전용 스냅샷만 쓴다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import ledger from '../desktop/src/revenue-ledger.cjs';
import ws from './작업실예약.js';
import { 문의목록, 발송기록 } from './문의답장/실행.mjs';
import { 한국날, 접수집계, 채널집계, 매출집계, 지출집계 } from './lib/실적판정.mjs';
import 판정 from './오리진반응판정.js';
import { 운영보고, 담당표, 운영뿌리 } from './오리진성과보고.mjs';
import marketing from './그록마케팅/아침요약.cjs';
import {charges} from './그록마케팅/구독점검.mjs';

const hour=3600000;
function 확인(ok) { if (!ok) throw Error('원본을 확인해야 합니다'); }
function 일반파일(file,limit) {
  ledger.safeRoot(path.dirname(file));
  const st=fs.lstatSync(file);
  확인(st.isFile() && !st.isSymbolicLink() && st.nlink===1 && st.size>0 && st.size<=limit);
  return st;
}
function 읽기(file,now,age) {
  const st=일반파일(file,2*1024*1024);
  확인(now-st.mtimeMs<=age && st.mtimeMs<=now);
  return fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'');
}
function 자료(file,read) {
  일반파일(file,256*1024*1024);
  for (const ext of ['-shm','-wal','-journal']) {
    const st=fs.lstatSync(file+ext,{throwIfNoEntry:false});
    if(st) 확인(st.isFile() && st.nlink===1 && !st.isSymbolicLink());
  }
  const db=new DatabaseSync(path.toNamespacedPath(file),{readOnly:true});
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=1500; BEGIN');
    return read(db);
  } finally { db.close(); }
}

// 등록된 AI 서비스 비용만 읽는다. 수집이 늦을 때는 집계가 최신이라는 표시를 하지 않는다.
export function 구독읽기(root,now) {
  let current=false;
  try{current=증빙읽기(root,now).정상===true;}catch{}
  const report=자료(path.join(root,'근거','영수증등록.sqlite'),db=>{
    const rows=db.prepare('SELECT id,row FROM receipt LIMIT 100001').all();
    확인(rows.length<=100000);
    return charges(rows,한국날(now));
  });
  return {...report,current};
}

export function 매출읽기(root,now) {
  return 자료(path.join(root,'매출','revenue.sqlite'),db=>{
    const prefs=JSON.parse(db.prepare('SELECT body FROM prefs WHERE k=1').get().body);
    const rows=db.prepare('SELECT id,body FROM events WHERE voided IS NULL LIMIT 100001').all();
    확인(rows.length<=100000);
    return 매출집계(rows,prefs,now);
  });
}

export function 증빙읽기(root,now) {
  const proof=path.join(root,'근거'),index=path.join(proof,'메일색인');
  const 상태=읽기(path.join(root,'영수증 처리 현황.txt'),now,5*hour);
  const 카드=읽기(path.join(root,'카드 대조 상태.txt'),now,2*hour);
  const 검색파일=path.join(index,'조회결과.json');
  const 검색=JSON.parse(읽기(검색파일,now,5*hour));
  const 완료=JSON.parse(읽기(path.join(index,'마지막완료.json'),now,5*hour));
  const slots=JSON.parse(읽기(path.join(proof,'수집도구','계정.json'),now,Infinity)).accounts.map(x=>x.slot);
  확인(slots.length && slots.every(Number.isSafeInteger) && new Set(slots).size===slots.length && Array.isArray(검색));
  const 받은수=slots.filter(k=>{
    const list=검색.filter(x=>x.slot===k);
    const age=now-Date.parse(완료[k]);
    return list.length===1 && list[0].complete===true && !list[0].error && age>=0 && age<=5*hour;
  }).length;
  const 표=상태.match(/^발급처 자동 입력표 (\d+)건/m);
  const 재조회=상태.match(/^다시 확인할 원문 또는 거래 (\d+)건/m);
  const 거래=상태.match(/^발급처 증빙으로 확인한 결제 (\d+)건, 환불 (\d+)건/m);
  const 파일=상태.match(/^로컬 파일 판독 (\d+)개 .*다시 읽을 파일 (\d+)개/m);
  확인(표 && 재조회 && 거래 && 파일);
  const 지출=자료(path.join(proof,'영수증등록.sqlite'),db=>{
    const rows=db.prepare('SELECT id,row FROM receipt LIMIT 100001').all();
    확인(rows.length<=100000);
    return 지출집계(rows,now);
  });
  확인(+표[1]===지출.등록 && +거래[1]+ +거래[2]===지출.등록);
  const 전체=slots.length;
  const 경로=[검색파일,path.join(index,'마지막완료.json'),path.join(root,'영수증 처리 현황.txt')];
  const [조회때,완료때,처리때]=경로.map(p=>fs.statSync(p).mtimeMs);
  const 등록때=Math.max(일반파일(path.join(proof,'영수증등록.sqlite'),256*1024*1024).mtimeMs,
    일반파일(path.join(root,'영수증','자동입력.csv'),64*1024*1024).mtimeMs);
  const 정상=받은수===전체 && 검색.length===전체 && +파일[2]===0 &&
    조회때<=완료때 && Math.max(완료때,등록때)<=처리때 &&
    fs.statSync(path.join(root,'카드 대조 상태.txt')).mtimeMs>=Math.max(완료때,등록때) &&
    /^이번 실행에서 대조 보고서를 갱신했습니다\.\r?$/m.test(카드);
  return {정상,전체,받은수,결제:+거래[1],환불:+거래[2],보류:+재조회[1],판독:+파일[1],재조회:+파일[2],지출};
}

export async function 실적읽기({now,시계=()=>now??Date.now(),root=path.join(os.homedir(),'Documents','SYNK-보관함','돈장부'),
  연결=()=>ws.connect(),접수,채널,
  매출=()=>매출읽기(root,시계()),증빙=()=>증빙읽기(root,시계()),재시도ms=1200,
  성과=async()=>{
    const now=시계();
    const base=운영뿌리();확인(base);
    const v=await 운영보고(판정.판정하기({장부미갱신:true,성과:true,보고근거:true,현재ms:now}),now,담당표(),base);
    return {요점:v.요점,검수:v.검수.전체,확인:v.점검.length,집계:v.집계상태,
      실적:v.실적,행동:v.화면.map(({담당,쪽,방문,행동,상태,행동의미,기간})=>({담당,쪽,방문,행동,상태,행동의미,기간}))};
  }}={}) {
  const result={날:한국날(시계()),실패:[],복구:[]};
  result.홍보=marketing.morning(result.날,path.join(path.dirname(root),'홍보마케팅','뮤즈'));
  let client;
  const 작업실=async()=>client??=await 연결();
  접수??=async()=>{const c=await 작업실();return 접수집계(await 문의목록(c),await 발송기록(c),시계());};
  채널??=async()=>채널집계(await (await 작업실()).get('/api/analytics'),시계());
  for(const [name,get] of Object.entries({접수,매출,증빙,성과,채널})) {
    for(let attempt=0;attempt<2;attempt++){
      try{
        result[name]=await get();
        if(한국날(시계())!==result.날) {delete result[name];result.실패.push(name);break;}
        if(attempt)result.복구.push(name);
        break;
      }catch(e){
        if(attempt || [401,403].includes(e?.status)) {result.실패.push(name);break;}
        await delay(재시도ms);
      }
    }
  }
  result.후속=[];
  const {접수:a,매출:b,증빙:c,성과:d}=result;
  if(result.실패.length) result.후속.push(result.실패.join(', ')+' 원본 점검. 이번 결과에서 제외했습니다.');
  if(c && !c.정상) result.후속.push('메일 검색, 파일 판독과 카드 대조가 끝나지 않아 지출 판단을 보류합니다.');
  if(b?.보류) result.후속.push('매출이나 입금이 맞지 않는 기록을 먼저 대조합니다.');
  if(b && (b.기한임박 || b.연체 || b.미연결입금)) result.후속.push('전체 장부에서 입금 기한 임박 '+b.기한임박+'건, 연체 '+b.연체+'건, 매출 연결 전 입금 '+b.미연결입금+'건입니다.');
  if(c?.정상 && c.지출.갱신.some(v=>Number(v.증가)>0)) result.후속.push('같은 구독의 갱신 비용이 올랐습니다. 단가와 사용량을 확인합니다.');
  if(c?.보류) result.후속.push('영수증 수집 때 미확정 증빙 '+c.보류+'건을 새 명세와 다시 대조합니다.');
  if(a?.용도미확인) result.후속.push('용도가 확인되지 않은 접수 '+a.용도미확인+'건은 영업 실적에서 뺐습니다.');
  if(result.채널 && !result.채널.비교) result.후속.push('조회수는 연속 이틀 측정한 게시물이 없어 비교하지 못했습니다.');
  if (d?.확인 || d?.집계==='승인 집계 점검') result.후속.push('기존 성과 보고의 자료 수신 상태를 점검합니다.');
  return result;
}

const 수=x=>x==null?'미확인':x+'건';
export function 요약(r) {
  const {접수:a,매출:b,증빙:c,성과:d,채널:e}=r;
  const out=[r.날+' SYNK 경영 성과'];
  if(a){
    out.push(a.시작+'부터 홈페이지 접수 '+수(a.접수)+' 중 사전예약 '+수(a.사전예약)+', 그 외 '+수(a.일반)+'.');
    out.push('실제 발송 기록 '+수(a.발송)+(a.발송?'의 접수부터 마지막 발송까지 중앙값 '+Math.floor(a.발송시간중앙분/60)+'시간 '+a.발송시간중앙분%60+'분.':''));
    out.push('확인된 상품 문의 '+수(a.상품문의)+', 상담 '+수(a.상담)+', 계약 '+수(a.계약)+'.');
    for(const [k,n] of [['상담',7],['계약',30]]) if(a[k+'관찰']) out.push('기한이 지나 결과를 확인한 '+수(a[k+'관찰'])+' 중 '+n+'일 안에 '+k+' '+수(a['기한내'+k])+'.');
  }
  if(e?.비교)out.push(e.마감+' 전날과 비교 가능한 게시물 '+e.비교+'/'+e.대상+'건의 조회수 변화 '+(e.조회변화>0?'+':'')+e.조회변화+'회.');
  if(b){
    if(!b.등록 || b.보류) out.push(b.월+' 매출과 순입금 미확인. '+(b.보류?'집계 보류.':'등록된 거래가 없습니다.'));
    else for(const v of b.합계) out.push(b.월+' '+v.통화+' 매출 '+v.매출+', 순입금 '+v.순입금+', 미수 '+v.미수+'.');
  }
  if(c){
    out.push('메일함 '+c.받은수+'/'+c.전체+'곳 확인. 누적 결제 '+수(c.결제)+', 환불 '+수(c.환불)+', 추가 대조 '+수(c.보류)+'.');
    if(c.정상){
      for(const v of c.지출.통화별) out.push(c.지출.월+' 발급처 증빙 '+v.통화+' 청구 '+v.청구+', 환불 '+v.환불+'.');
      for(const v of c.지출.갱신) out.push('동일 구독 갱신 '+수(v.대조)+'의 전달 대비 청구액 변화 '+v.통화+' 감소 '+v.감소+', 증가 '+v.증가+'.');
    }
  }
  if(d) {
    out.push(...d.요점);
    for(const x of d.행동) if(x.쪽 && x.기간 && Number.isSafeInteger(x.행동) && x.행동의미 && !['측정 겹침','집계 점검'].includes(x.상태))
      out.push(x.담당+' '+x.쪽+' '+x.기간[0]+'부터 '+x.행동의미+' '+x.행동+'회.');
    const q=d.검수;
    if(q?.검수)out.push('내부 검수 '+수(q.검수)+' 중 첫 통과 '+수(q.첫통과)+', 수정 뒤 통과 '+수(q.수정통과)+', 미통과 '+수(q.미통과)+'.');
  }
  if(r.홍보)out.push('전날 홍보  '+r.홍보);
  if(r.복구.length)out.push('다시 읽어 복구한 항목은 '+r.복구.join(', ')+'입니다.');
  return out.concat(r.후속).join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const args=process.argv.slice(2);
  if(args.length>1 || (args.length && args[0]!=='--json')) {
    console.error('사용법  node tools/오리진실적.mjs [--json]'); process.exitCode=2;
  } else {
    const r=await 실적읽기();
    console.log(args.length?JSON.stringify(r):요약(r));
    if (r.실패.length || !r.증빙?.정상) process.exitCode=1;
  }
}
