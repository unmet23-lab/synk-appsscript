'use strict';
const path=require('node:path');
const {createHash}=require('node:crypto');
const {billingPayments}=require('./revenue-flow.cjs');
const {runLedger,Problem,safeRoot,readExpenses}=require('./revenue-ledger.cjs');
const guard=require('./write-guard.cjs');
const changed=()=>({ok:false,code:'AUTH_CHANGED'});

function createRevenue({userData,getAuthState,openPath,readQuotes,clock=()=>new Date()}){
  const base=path.join(userData,'BillingAssistant');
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
