// 다른 세션은 작업판을 보류하고 구현한다. 작업의 반영, 같은 파일의 검수, 특정 추천의 채택을 각각 증명한다.
// 원본 글과 로컬 경로는 출력하지 않는다. 조회 실패는 완료 또는 미사용의 증거가 아니다.
import fs from 'node:fs';
import path from 'node:path';
import {본판과같은가} from './검수기록.mjs';
import {검수위치,작은파일} from './성과후속.mjs';

import {맡음,다른담당,별도사용} from './세션별추천.mjs';
const 작업중=(장,ms)=>장.전체기록.filter(e=>e.종류==='상태' && e.ms<=ms).at(-1);
const 커밋식=/(?:^|[\s(\[「,])(?:커밋\s*[:：]?\s*)?`?([a-f0-9]{7,40})`?(?=[^a-zA-Z0-9]|$)/g;
const 검수식=/(?:검수(?:묶음)?\s*[:：]?\s*)[`"「]?([a-zA-Z0-9][a-zA-Z0-9_-]{1,95})(?=[^a-zA-Z0-9_-]|$)/g;
const 표시=(v,code)=>v.본문.includes('[판단 '+code+']');

function 검수파일(목록,위치,파일) {
  // 검수한 조각에 실제 들어간 소스와 그 입력에 대한 응답만 인정한다.
  for (const b of 목록.묶음??[]) {
    if (!/^[A-Za-z0-9_-]{1,30}$/.test(b.이름) || !/^[a-f0-9]{64}$/.test(b.sha256) ||
        !b.표식 || !Array.isArray(b.파일들) || !b.파일들.includes(파일)) continue;
    for (const 검수자 of ['GPT','Claude','카본','Fable']) {
      const file=path.join(위치,검수자+'-'+b.이름+'.json');
      if (!fs.existsSync(file)) continue;
      const 답=작은파일(file,1024*1024);
      if (답.묶음===b.이름 && 답.상태==='읽음' && 답.표식맞음===true &&
          답.표식===b.표식 && 답.입력sha256===b.sha256) return true;
    }
  }
  return false;
}

export function 검수대조(위치들,이름,v,시작,ms,끝=Infinity) {
  for(const {폴더,보관} of 위치들) {
    const 대상=보관?fs.readdirSync(폴더).filter(n=>n===이름 ||
      (n.startsWith(이름+'__') && /^(?:__\d+)+$/.test(n.slice(이름.length)))):[이름];
    for(const name of 대상.sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))) {
      if (performance.now()>=끝) throw Error('TIMEOUT');
      const 위치=path.join(폴더,name);
      const dir=fs.lstatSync(위치,{throwIfNoEntry:false});
      if (!dir?.isDirectory()) continue;
      const m=작은파일(path.join(위치,'묶음.json'),1024*1024);
      const at=Date.parse(m.만든때);
      if (m.도구!=='tools/검수묶음.mjs' || m.이름!==이름 || !(at>=시작 && at<=ms)) continue;
      const 표=작은파일(path.join(위치,'지적표.json'),512*1024);
      if (표.이름!==이름 || !Array.isArray(표.지적)) continue;
      for (const x of m.증명?.파일??[]) {
        if (x.역할!=='소스'||x.해시꼴!=='utf8-lf'||!v.파일.includes(x.경로)||!/^[0-9a-f]{64}$/.test(x.sha256)) continue;
        if (검수파일(m,위치,x.경로) && v.지문(x.경로)===x.sha256) return true;
      }
    }
  }
  return false;
}

function 회차(장,ms) {
  const 목록=[];
  let 현재;
  for(const e of 장.전체기록) {
    if (!(e.ms<=ms)) continue;
    if (e.종류==='상태') {
      // 다 끝나 반영됨으로 닫은 줄에도 올린 커밋이 적힌다. 그 줄까지 이 담당의 기록으로 본다.
      if (현재) { 현재.끝=e.ms; if (e.상태==='반영됨') 현재.기록.push(e); }
      현재=null;
      if (맡음(e)) {
        현재={담당:e,시작:e.ms,끝:null,기록:[]};
        목록.push(현재);
      }
    } else if (현재 && e.종류==='적음' && e.ms>=현재.시작) 현재.기록.push(e);
  }
  return 목록;
}

function 후보찾기(기록) {
  const 후보=new Map();
  for (const e of [...기록].reverse()) {
    // 단순 언급과 참고 커밋은 근거로 쓰지 않는다. 커밋의 실제 변경도 다시 본다.
    const 글=e.글??'';
    const 적용=/^(?:판단|사례)적용 [a-zA-Z0-9-]+ ([0-9a-f]{7,40})$/.exec(글);
    if (적용) { if (!후보.has(적용[1])) 후보.set(적용[1],e.ms); }
    else if (/올렸|올렸다|올림|반영했|반영됨|커밋|push 완료|합쳤/.test(글)) {
      for (const [,hash] of 글.replace(/\[판단 [a-f0-9]+\]/g,'').matchAll(커밋식)) {
        if (/^\d{8}$/.test(hash) || 후보.has(hash)) continue;
        후보.set(hash,e.ms);
      }
    }
  }
  return [...후보];
}

function 판에적용(x,기록,v,장,ms) {
  if (x.상태!=='적용' || x.커밋!==v.sha || !표시(v,x.코드) || v.ms<x.처음) return false;
  const prefix=x.사례?'사례적용 '+x.사례+' ':'판단적용 '+x.코드+' ';
  const 철회=x.사례?'사례철회 '+x.사례:'판단철회 '+x.코드;
  const 확인=기록.find(e=>e.ms===x.적용시각 && e.글?.startsWith(prefix) &&
    /^[0-9a-f]{7,40}$/.test(e.글.slice(prefix.length)) && v.sha.startsWith(e.글.slice(prefix.length)));
  return 확인 && !장.전체기록.slice(장.전체기록.indexOf(확인)+1).some(e=>
    e.종류==='적음' && e.글===철회 && e.ms<=ms)?확인:null;
}

// 동일한 작업의 여러 추천과 같은 커밋의 재기록을 각각 한 번만 집계한다.
export function 다른세션대조(집계,장들,root,ms,확인,날짜표=new Map(),표시표=new Map()) {
  const 목록=[],미확인=new Set(),담당미확인=new Set(),끝=performance.now()+25000;
  const 원격=확인.별도(끝);
  const 대상=new Map();
  for (const x of 집계.목록) {
    if (!대상.has(x.id)) 대상.set(x.id,[]);
    대상.get(x.id).push(x);
  }
  const 판오류=id=>{ 미확인.add(id); 담당미확인.add(id); };
  const 로컬=new Map(장들.map(p=>[p.id,p]));
  let 위치들,남은수=24;
  try {
    for (const [id,rows] of 대상) {
      const p=로컬.get(id);
      if (!p || !(p.머리.상태==='보류'||p.전체기록.some(맡음))) continue;
      if (performance.now()>=끝) { 판오류(id); continue; }
      let 장;
      try { 장=원격.판읽기(id); }
      catch { 판오류(id); continue; }
      const 구간=회차(장,ms);
      const 현재=맡음(작업중(장,ms)??{}) && 장.머리.상태==='보류';
      const a=다른담당(p),b=다른담당(장);
      const 동일담당=현재 && a && b && a.ms===b.ms && a.누가===b.누가 && a.글===b.글;
      if (p.머리.상태!==장.머리.상태 || ((a||b) && !동일담당)) {
        판오류(id);
        continue;
      }
      if (!구간.length) continue;
      const 증거=new Map();
      for (const {시작,끝:마감,기록} of 구간.reverse()) {
        if (마감!==null && 마감+60000<=Math.min(...rows.map(x=>x.처음))) continue;
        for (const [hash,적은때] of 후보찾기(기록)) {
          if (남은수--<=0 || performance.now()>=끝) { 미확인.add(id); break; }
          let v;
          try { v=원격.변경(hash,id); }
          catch { 미확인.add(id); continue; }
          if (!v || v.ms<시작 || v.ms>ms || v.ms>=적은때+60000 || 증거.has(v.sha)) continue;
          const 상태=작업중(v.장,v.ms);
          if (!상태 || !맡음(상태) || 상태.ms!==시작) continue;
          const 검수명=new Set([...v.본문.matchAll(검수식)].map(m=>m[1]));
          for (const e of 기록) if (e.글?.includes(hash)) {
            for (const [,이름] of e.글.matchAll(검수식)) 검수명.add(이름);
          }
          let 검수=false;
          try {
            if (검수명.size) 위치들??=검수위치(root,집계.시작,ms).filter(x=>!x.새것); // 새 검수는 아래 본판과같은가가 본다
            for (const 이름 of [...검수명].slice(0,4)) {
              if (본판과같은가(root,이름,v.sha,v.파일) || 검수대조(위치들,이름,v,시작,ms,끝)) { 검수=true; break; }
            }
          } catch { 미확인.add(id); }
          증거.set(v.sha,{v,기록,검수});
        }
      }
      const 결과={id,현재담당:현재,추천:0,활용확인:0,표식확인:0,반영:[...증거.values()].map(({v,검수})=>
        ({커밋:v.sha,검수파일일치:검수}))};
      for (const x of rows) {
        const 이후=[...증거.values()].filter(({v})=>v.ms>=x.처음);
        const 적용=이후.map(({v,검수,기록})=>검수 && 판에적용(x,기록,v,장,ms)).find(Boolean);
        const 사용=별도사용(x,구간,적용,날짜표.get(id+'/'+x.코드)??new Map(),ms);
        if (!현재 && !이후.length && !사용.전달) continue;
        if (현재 && x.유효==='작업 보류') {
          x.별도담당=true;
          x.유효='다른 세션 담당';
          집계.유효성['작업 보류']--;
          집계.유효성['다른 세션 담당']=(집계.유효성['다른 세션 담당']??0)+1;
        }
        const 표식확인=이후.some(({v})=>표시(v,x.코드));
        const 활용=!!적용;
        x.다른세션={현재담당:현재,사용,표시가능:!!동일담당 && 표시표.get(id)?.has(x.코드)===true,반영확인:!!이후.length,검수파일일치:이후.some(e=>e.검수),
          표식확인,활용:활용?'확인':'미확인'};
        결과.추천++;
        if (표식확인) 결과.표식확인++;
        if (활용) 결과.활용확인++;
      }
      if (결과.추천) 목록.push(결과);
    }
  } finally { 원격.끝내기(); }
  // 대조가 끊겼을 때 확인하지 못한 담당을 일반 보류로 단정하지 않는다.
  for (const x of 집계.목록) {
    if (!담당미확인.has(x.id) || x.유효!=='작업 보류') continue;
    x.유효='담당 확인 필요';
    집계.유효성['작업 보류']--;
    집계.유효성['담당 확인 필요']=(집계.유효성['담당 확인 필요']??0)+1;
  }
  const 합=k=>목록.reduce((n,x)=>n+x[k],0);
  return {상태:미확인.size?'일부 확인 필요':'정상',확인필요작업:미확인.size,
    요약:{작업:목록.length,현재담당작업:목록.filter(x=>x.현재담당).length,추천:합('추천'),
      반영작업:목록.filter(x=>x.반영.length).length,검수대조작업:목록.filter(x=>x.반영.some(v=>v.검수파일일치)).length,
      표식확인:합('표식확인'),활용확인:합('활용확인'),활용미확인:합('추천')-합('활용확인')},목록};
}
