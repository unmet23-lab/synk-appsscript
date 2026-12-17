'use strict';
const path=require('node:path');
const {createHash}=require('node:crypto');
const {billingPayments}=require('./revenue-flow.cjs');
const {runLedger,Problem,safeRoot,readExpenses}=require('./revenue-ledger.cjs');
const {day}=require('./revenue-domain.cjs');
const guard=require('./write-guard.cjs');
const {readToday,ACTS,packVat}=require('./revenue-today.cjs');
const changed=()=>({ok:false,code:'AUTH_CHANGED'});

function createRevenue({userData,getAuthState,openPath,readQuotes,clock=()=>new Date(),readRows=readToday}){
  const base=path.join(userData,'BillingAssistant');
  const receivedHere=new Map(); // 장부 폴더 → 오늘 목록에서 적은 입금. 그것만 오늘 목록에서 되돌린다
  function account(){
    const state=getAuthState();
    const id=state?.account?.synk_user_id;
    if(state?.signedIn!==true||typeof id!=='string'||!id.trim()||state.sessionGeneration==null)return null;
    return {id,generation:state.sessionGeneration,root:path.join(base,createHash('sha256').update(id).digest('hex'),'Revenue')};
  }
  function fail(e){
    if(e?.code==='AUTH_CHANGED')return changed();
    return e instanceof Problem ? {ok:false,code:'INVALID',message:e.message}:
      {ok:false,code:'UNAVAILABLE',message:'매출 장부를 열 수 없습니다. 저장 위치와 여유 공간을 확인한 뒤 다시 점검하세요.'};
  }
  async function request(action,owner,input,isCurrent){
    try{
      const start=account();
      if(!start)return {ok:false,code:'SIGN_IN_REQUIRED'};
      const current=()=>{
        const next=account();
        return owner===start.id&&next?.id===owner&&next.generation===start.generation&&isCurrent();
      };
      if(!current())return changed();
      if(action==='tick')throw new Problem('잘못된 요청입니다.');
      if(action==='today')return await todayRequest(start,input,current);
      let snapshot;
      if(action==='quotes'||action==='approveQuote'){
        snapshot=await readQuotes?.(start.id);
        if(!current())return changed();
        if(!snapshot||!snapshot.current())throw new Problem('같은 계정으로 견적 비서를 열고 최신 견적을 다시 가져오세요.');
      }
      const file=path.join(path.dirname(start.root),'billing.sqlite');
      const result=runLedger(start.root,action,input,clock(),undefined,userData,
        today=>readExpenses(file,userData,db=>billingPayments(db,today)),snapshot);
      if(action==='folder'||action==='export'){
        const folder=path.join(start.root,action==='folder'?'입력':'내보내기');
        safeRoot(folder,userData);
        const err=await openPath(folder);
        if(!current())return changed();
        if(err)throw new Problem(action==='export'?'파일은 저장했지만 폴더를 열지 못했습니다.':'입력 폴더를 열지 못했습니다.');
      }
      return current()?result:changed();
    }catch(e){return fail(e);}
  }
  /* 오늘 목록의 돈 줄. 장부를 한 번도 쓰지 않았고 메일에서 찾은 결제도 없으면 장부 파일을 만들지 않고 비었다고만 답한다
     (메일에서 찾은 결제가 있으면 장부를 쓰지 않았어도 영수증 가르기가 선다).
     input.do가 있으면 그 일을 적은 뒤 다시 읽은 줄을 함께 준다 */
  async function todayRequest(start,input,current){
    const file=path.join(path.dirname(start.root),'billing.sqlite'),now=clock();
    const read=today=>readExpenses(file,userData,db=>billingPayments(db,today));
    safeRoot(start.root,userData);
    const what=input?.do;
    if(what!==undefined&&what!=='packVat'&&!Object.hasOwn(ACTS,what))throw new Problem('잘못된 요청입니다.');
    const started=!!guard.fs.lstatSync(path.join(start.root,'revenue.sqlite'),{throwIfNoEntry:false});
    if(!started&&!read(day(now))?.length){
      if(what!==undefined)throw new Problem('매출 장부가 비어 있습니다. 오늘 목록을 다시 읽어 주세요.');
      return {ok:true,today:day(now),empty:true};
    }
    const run=(action,input={})=>runLedger(start.root,action,input,now,undefined,userData,read);
    // 나눠 읽는 사이에 누가(이 앱의 다른 화면, 메일 읽기) 두 파일을 고쳤는지 본다
    const stamp=()=>[path.join(start.root,'revenue.sqlite'),file].map(f=>{
      const s=guard.fs.lstatSync(f,{throwIfNoEntry:false,bigint:true});
      return s?s.mtimeNs+':'+s.size:'';
    }).join('|');
    // 읽는 사이에 계정이 바뀌었으면 앞 계정의 줄을 주지 않는다. 적은 뒤의 읽기가 실패하면 적은 것은 적은 것이라고 답하고 다시 읽게 한다(again)
    const answer=async more=>{
      let rows;
      try{rows=await readRows(run,stamp);}
      catch(e){if(!more)throw e;rows={ok:true,today:day(now),again:true};}
      return current()?{...rows,...more}:changed();
    };
    if(what===undefined)return answer();
    if(what==='packVat'){
      safeRoot(path.join(start.root,'내보내기'),userData);
      const made=await packVat(run,start.root,input);
      if(!current())return changed();
      // 파일은 이미 다 됐다. 폴더를 열지 못한 것은 실패가 아니라 열지 못했다고만 알린다
      const err=await Promise.resolve().then(()=>openPath(made.folder)).catch(()=>'열지 못함');
      // packed: 만든 폴더의 이름만(「부가세_2026_하반기」). 폴더를 열지 못했을 때 어디 있는지 알려 준다
      return answer({files:made.files,packed:path.basename(made.folder),opened:!err});
    }
    if(!receivedHere.has(start.root))receivedHere.set(start.root,new Set());
    return answer(ACTS[what](run,input,receivedHere.get(start.root)));
  }
  function tick(){
    return guard.tick({product:'billing',compartment:guard.NO_COMPARTMENT},()=>{
      try{
        const user=account();
        return user?runLedger(user.root,'tick',{},clock(),undefined,userData):null;
      }catch(e){return fail(e);}
    });
  }
  return {request,tick};
}
module.exports={createRevenue};
