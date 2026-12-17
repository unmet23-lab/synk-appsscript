'use strict';
const {EMAIL}=require('./subscription-common.cjs');
// 한 번에 한 계정만 읽히는 공급자의 식별·숨김·결과 배분을 소유한다.
// 저장 필드와 안내 문구는 공급자 정책에서 받으므로 계정판/로그인에는 공급자 이름 분기가 없다.
// 계정 폴더가 있는 줄(Gemini 파일 로그인, 12-01)은 공유 로그인과 따로 읽으므로 공유 묶음에 넣지 않는다.
const ownFolder=row=>typeof row.folder==='string'&&row.folder!=='';
function createSharedAccounts({service,policy,load,now,applyRead,addRow}){
  const rows=()=>load().rows.filter(row=>row.source==='auto'&&row.service===service&&!ownFolder(row));
  // 공유 로그인에서 읽힌 메일이 계정 폴더 줄의 메일이면 새 줄을 만들지 않는다(같은 계정의 줄이 둘이 되지 않게).
  const folderMail=lower=>load().rows.some(row=>row.source==='auto'&&row.service===service&&ownFolder(row)&&String(row.email||'').toLowerCase()===lower);
  const hidden=()=>{const list=load().settings?.[policy.hiddenKey];return Array.isArray(list)?list.filter(e=>typeof e==='string'&&EMAIL.test(e)).map(e=>e.toLowerCase()).slice(0,policy.hiddenMax):[];};
  const setHidden=list=>{const board=load();board.settings={...board.settings,[policy.hiddenKey]:[...new Set(list)].slice(0,policy.hiddenMax)};};
  function reconnect(email){if(email&&hidden().includes(email))setHidden(hidden().filter(e=>e!==email));}
  function remove(row){if(row.source==='auto'&&row.email){const lower=String(row.email).toLowerCase();setHidden([lower,...hidden().filter(e=>e!==lower)]);}}
  function apply(result){
    if(!result)return;
    const away=(row,reason)=>{row.state='elsewhere';row.awayReason=reason;row.stateMessage=reason==='none'?policy.nobodyMessage:policy.awayMessage;row.stateAt=now();};
    if(result.email){
      const lower=String(result.email).toLowerCase(),known=rows().find(row=>String(row.email||'').toLowerCase()===lower);
      const target=known||(hidden().includes(lower)||folderMail(lower)?null:addRow(service,null,{email:result.email}));
      if(target)applyRead(target,result);
      for(const row of rows())if(row!==target)away(row,null);
      return;
    }
    const all=rows(),maybe=all.filter(row=>row.state!=='elsewhere');
    if(result.state==='ok'){
      // 메일을 못 읽은 답은 메일이 없는 옛 줄 하나뿐일 때만 넣는다. 메일을 아는 줄에 넣으면 agy를 다른 계정으로 바꾼 뒤의 숫자가 그 줄의 값과 기록으로 남는다(GPT solio-subs-agy-be-20261126 A2 · B1)
      if(all.length===1&&maybe.length===1&&!all[0].email){applyRead(all[0],result);return;}
      for(const row of maybe)applyRead(row,{state:'error',message:policy.unknownMessage});
      return;
    }
    for(const row of maybe)applyRead(row,result);
    if(result.state==='needs-login')for(const row of all)if(row.state==='elsewhere')away(row,'none');
  }
  return {rows,reconnect,remove,apply};
}
// 실제 읽기 하나가 책임지는 줄과 진행 수를 함께 결정한다. 공유 로그인은 첫 줄 위치에서 한 번만 읽는다.
function groupSubscriptionReads(targets,rows,shared,{full=false,sharedReady=()=>true}={}){
  const groups=[],seen=new Set(),covered=new Set(targets.map(row=>row.id));
  // 전체 확인에서는 공유 로그인 줄이 모두 계정 폴더로 옮겨 갔어도 공유 로그인을 한 번 읽는다 — 이 PC의 공유 로그인에 새로 들어온 계정을 줄로 더하는 일이 끊기지 않게(GPT GA8).
  // 읽을 줄이 없으면 확인 쪽이 폴더 없는 빈 줄로 읽는다.
  // 이 PC에 공유 로그인이 없으면 읽지 않는다 — 로그인 없이 띄운 agy는 브라우저 로그인 창을 연다(GPT agy-unmet23-e GA7).
  const sharedOnlyFolders=full?Object.keys(shared).filter(service=>targets.some(row=>row.service===service)&&!targets.some(row=>row.service===service&&!ownFolder(row))&&sharedReady(service)):[];
  for(const row of targets){
    const owner=Object.hasOwn(shared,row.service)&&!ownFolder(row)?shared[row.service]:null;
    if(!owner){groups.push({row,count:1,owner:null});continue;}
    if(seen.has(row.service))continue;
    seen.add(row.service);
    for(const other of rows)if(other.source==='auto'&&other.service===row.service&&!ownFolder(other))covered.add(other.id);
    groups.push({service:row.service,count:targets.filter(other=>other.service===row.service&&!ownFolder(other)).length,owner});
  }
  for(const service of sharedOnlyFolders)if(!seen.has(service)){seen.add(service);groups.push({service,count:0,owner:shared[service]});}
  return {groups,covered};
}
module.exports={createSharedAccounts,groupSubscriptionReads};
