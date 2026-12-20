'use strict';

// 기존 .lock 하나는 네 파일을 예약한 것으로 센다. Windows 기본값에서만
// 마지막 몇 파일을 실행하는 동안 비는 폭을 돌려준다. TAP 판정에는 쓰지 않는다.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const 대기이름 = /^(\d{15})-(\d+)-[0-9a-f]+\.wait$/;
const 살핌간격 = 10000;
const 정체 = 90000;
const 지우기 = f => { try { fs.unlinkSync(f); } catch { /* 해제 때만 호출한다. */ } };

function 남은폭(파일) {
  let 예약=4;
  try {
    const { 판, 작업, 수, 폭 } = JSON.parse(fs.readFileSync(파일,'utf8'));
    // node --test는 중간 장부가 없다. 처음 잡은 파일 수를 끝까지 유지한다.
    if (판===2 && Number.isSafeInteger(수) && 수>0 && 폭===Math.min(수,4)) return 폭;
    if (판!==1 || !/^synk-관련시험-[A-Za-z0-9]{6}$/.test(작업) || typeof 작업!=='string' ||
        !Number.isSafeInteger(수) || 수<1 || 폭!==Math.min(수,4)) return 4;
    예약=폭; // 아직 장부가 없거나 읽는 중에 바뀌어도 유효한 표의 원래 폭은 지킨다.
    const 장부 = path.join(os.tmpdir(),작업,'장부.jsonl');
    if (fs.statSync(장부).size>1024*1024) return 폭;
    const 줄 = fs.readFileSync(장부,'utf8').split('\n');
    if (줄.pop()!=='') return 폭;
    const 머리 = JSON.parse(줄.shift());
    if (머리.몰이판!==1 || 머리.수!==수) return 폭;
    const 도는 = new Set();
    let 시작수 = 0;
    for (const raw of 줄) {
      const r = JSON.parse(raw);
      if (!Number.isSafeInteger(r.번호) || r.번호<0 || r.번호>=수) return 폭;
      if (r.시작===true) {
        if (r.번호!==시작수++ || 도는.size>=폭) return 폭;
        도는.add(r.번호);
      } else if (!Number.isInteger(r.종료) || !도는.delete(r.번호)) return 폭;
    }
    return Math.max(1,Math.min(폭,수-시작수+도는.size));
  } catch { return 예약; }
}

// 내 앞에 유효한 대기표가 있으면 한 번 더 기다리기만 한다. 표가 바뀌거나
// 갱신할 때가 되면 기존 잠금 안에서 다시 확인한다. 여기서는 자리를 내주지 않는다.
function 앞사람대기중(폴더, 앞, 대기, 살아있나) {
  try {
    const 지금=Date.now();
    const 내나이=지금-fs.statSync(path.join(폴더,대기)).mtimeMs;
    if (!(내나이>=0 && 내나이<살핌간격)) return false;
    const 나이=지금-fs.statSync(path.join(폴더,앞)).mtimeMs;
    return 나이>=0 && 나이<정체 && 살아있나(Number(대기이름.exec(앞)[2]));
  } catch { return false; } // 해제, 경합, 읽기 실패는 기존 절차로
}

// 폴더를 짧게 잠근 구간에서만 등록·순위 확인·자리 발급을 한다.
// 대기자의 시계가 뒤로 가거나 주인이 멈췄다 돌아와도 새 대기자를 앞지르지 않는다.
function 순서대로(폴더, {수, 간격ms=400, 기다림ms=1800000, 공유, 작업폴더, 파일수, 한도ms=900000},
                 {잠그기, 살아있나, 잠깐, 단조ms, 표식, 자리낡음ms}) {
  const 시작=단조ms();
  const 폭=공유?Math.min(4,파일수):4;
  const 작업=작업폴더 && path.basename(작업폴더);
  // PID를 다른 프로그램이 재사용해도 유한한 작업의 표가 영구히 남지 않게 한다.
  // 자리 낡음 기준 60분과 실제 시험 제한 + 몰이 종료 여유 중 긴 쪽까지 기다린다.
  // 표에 유효ms를 적어 두니 낡음 기준이 30분인 옛 판의 순서대로도 도는 중인 새 표를 치우지 않는다(12-19).
  const 유효ms=한도ms>0 ? Math.max(자리낡음ms, 한도ms+60000) : null;
  const 꼬리='-'+process.pid+'-'+randomBytes(8).toString('hex');
  const 이름=(n,ext)=>String(n).padStart(15,'0')+꼬리+ext;
  const 초=()=>Math.round((단조ms()-시작)/1000);
  let 대기=null;
  fs.mkdirSync(폴더,{recursive:true});
  try {
    for (;;) {
      let 앞;
      const 풀기=잠그기(폴더);
      try {
        const 지금=Date.now(), 순서=[], 실행=[];
        for(const f of fs.readdirSync(폴더)) {
          const wait=대기이름.exec(f), live=표식.exec(f);
          if(!wait && !live) continue;
          const 경로=path.join(폴더,f);
          let age;
          try { age=지금-fs.statSync(경로).mtimeMs; }
          catch(e) { if(e.code==='ENOENT') continue; throw e; }
          if(!살아있나(Number(wait?wait[2]:live[1]))) { 지우기(경로); continue; }
          if (wait) {
            if (age>정체) continue;
            if (f===대기 && age>=살핌간격) fs.utimesSync(경로,new Date(),new Date());
            순서.push(f);
          } else {
            if (age>자리낡음ms) {
              let 한계=자리낡음ms;
              try {
                const 글=fs.readFileSync(경로,'utf8');
                if (글) 한계=JSON.parse(글).유효ms;
              } catch(e) {
                if (e.code==='ENOENT') continue;
                한계=null; // 손상된 표는 실행 중일 수 있다.
              }
              if (Number.isFinite(한계) && age>한계) { 지우기(경로); continue; }
            }
            실행.push(경로);
          }
        }
        순서.sort();
        if (대기 && !순서.includes(대기)) { 지우기(path.join(폴더,대기)); 대기=null; }
        if (대기 && 단조ms()-시작>=기다림ms) throw new Error('관련 시험 자리 대기 한도 초과. 시험을 시작하지 않았다.');
        if ((!순서.length || 순서[0]===대기) && (공유 ?
            실행.reduce((n,f)=>n+남은폭(f),0)+폭<=수*4 : 실행.length<수)) {
          const lock=path.join(폴더,이름(지금,'.lock'));
          const 표=공유 ? {판:작업?1:2,작업,수:파일수,폭,유효ms} : {판:0,유효ms};
          fs.writeFileSync(lock, JSON.stringify(표), {flag:'wx'});
          // 번호는 발급 직전 실행 중인 묶음의 수다. 표의 식별자는 고유 파일명이다.
          return {번호:실행.length,수,기다린초:초(),놓기:()=>지우기(lock)};
        }
        if (!대기) {
          const 마지막=순서.length?Number(순서.at(-1).slice(0,15)):0;
          대기=이름(Math.max(지금,마지막+1),'.wait');
          fs.writeFileSync(path.join(폴더,대기),'',{flag:'wx'});
        }
        if (순서[0] && 순서[0]<대기) 앞=순서[0];
      } finally { 풀기(); }
      do {
        if (단조ms()-시작>=기다림ms) throw new Error('관련 시험 자리 대기 한도 초과. 시험을 시작하지 않았다.');
        잠깐(Math.max(10,간격ms));
      } while (앞 && 앞사람대기중(폴더,앞,대기,살아있나));
    }
  } finally { if(대기) 지우기(path.join(폴더,대기)); }
}
module.exports={순서대로,남은폭};
