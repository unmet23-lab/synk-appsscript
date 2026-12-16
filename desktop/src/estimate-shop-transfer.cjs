'use strict';
// Only a checked estimate window owns a session. File paths, decrypted data
// and keys never make the trip back to the renderer.
const {randomUUID,createHash}=require('node:crypto');
const {problem,shape}=require('./estimate-chat-rules.cjs');
const {shopBook,exportCopy,reviewCopy,importCopy,keyOK}=require('./estimate-shop-book.cjs');
const ttl=300000;
function session(dir,owner){
  let busy=false,pending=null,timer=null;
  function discard(){
    pending?.signal?.removeEventListener('abort',discard);
    pending=null;clearTimeout(timer);timer=null;
  }
  let generation=0, prices=null, proof=null;
  // Bind consent to the exact customer-visible data previewed in this
  // estimate window. Never retain addresses or lettering in the session.
  const fingerprint=(x,sheet)=>createHash('sha256')
    .update(JSON.stringify([x.revision,x.id,x.seq,sheet])).digest('hex');
  async function dispatch(x,valid,ui={}){
    const sameOwner=valid,signal=ui.signal,expected=generation;
    valid=()=>{
      try{return !signal?.aborted&&sameOwner()===true;}catch{return false;}
    };
    if(!valid()){prices=null;proof=null;discard();throw problem('AUTH_CHANGED');}
    if(busy)throw problem('BUSY');
    const last=pending;
    if(x?.op!=='read')discard();
    if(x?.op==='confirmPreview'){
      proof=null;
      const view=shopBook(dir,x,valid);
      proof=fingerprint(x,view.confirmSheet);
      return view;
    }
    if(x?.op==='confirmFile'){
      if(!proof)throw problem('STALE');
      const live=()=>valid()&&expected===generation;
      const matches=(req,sheet)=>proof===fingerprint(req,sheet);
      busy=true;
      try{
        const {confirmFile}=require('./estimate-shop-pdf.cjs');
        const view=await confirmFile(dir,x,live,ui,matches);
        if(!live())throw problem('AUTH_CHANGED');
        return view;
      }finally{busy=false;}
    }
    if(x?.op==='pricePreview'){
      prices=null;
      if(!shape(x,['op','revision','source']) || !(x.revision==='0'||keyOK(x.revision)))throw problem('VALUE');
      const live=()=>valid()&&expected===generation;
      busy=true;
      try{
        const {readPrices}=require('./estimate-shop-intake.cjs');
        const parsed=await readPrices(x.source,signal);
        if(!live())throw problem('AUTH_CHANGED');
        const {previewPrices}=require('./estimate-shop-book.cjs');
        const result=previewPrices(dir,x.revision,parsed,live);
        if(!live())throw problem('AUTH_CHANGED');
        prices={revision:x.revision,rows:structuredClone(result.pricePreview.rows)};
        return result;
      }finally{busy=false;}
    }
    if(x?.op==='priceBatch'){
      const {selected}=require('./estimate-shop-intake.cjs');
      if(!selected(prices,x))throw problem('STALE');
      prices=null;
      return shopBook(dir,x,valid);
    }
    if(x?.op==='quotePdf'){
      const live=()=>valid()&&expected===generation;
      busy=true;
      try{
        const {quotePdf}=require('./estimate-shop-pdf.cjs');
        const view=await quotePdf(dir,x,live,ui);
        if(!live())throw problem('AUTH_CHANGED');
        return view;
      }finally{busy=false;}
    }
    if(!['inspect','restore','backup'].includes(x?.op))return shopBook(dir,x,valid);
    const restore=x.op==='restore';
    if(!shape(x,['op','revision',restore?'token':'password'])||!(x.revision==='0'||keyOK(x.revision)))throw problem('VALUE');
    if(restore){
      if(!keyOK(x.token))throw problem('VALUE');
      if(!last||last.expires<=Date.now()||last.token!==x.token||last.revision!==x.revision)throw problem('EXPIRED');
      return importCopy(dir,x.revision,last.payload,valid);
    }
    const current=()=>{
      if(!valid())throw problem('AUTH_CHANGED');
      const view=shopBook(dir,{op:'read'},valid);
      if(view.revision!==x.revision)throw problem('STALE');
      if(x.op==='inspect'&&!view.empty)throw problem('NOT_EMPTY');
      return view;
    };
    current();
    const {saveVault,openVault}=require('./estimate-shop-vault.cjs');
    const options={owner,password:x.password,valid,dialog:ui.dialog||require('electron').dialog,parent:ui.parent};
    busy=true;
    try{
      if(x.op==='backup'){
        const payload=exportCopy(dir,x.revision,valid);
        await saveVault({...options,payload});
        return current();
      }
      const payload=await openVault(options);
      const result=current();
      if(expected!==generation)throw problem('EXPIRED');
      const summary=reviewCopy(payload);
      const token=randomUUID();
      pending={token,payload,revision:x.revision,expires:Date.now()+ttl,signal:ui.signal};
      ui.signal?.addEventListener('abort',discard,{once:true});
      timer=setTimeout(discard,ttl);timer.unref?.();
      result.recovery={...summary,token};
      return result;
    }finally{busy=false;}
  }
  dispatch.invalidate=()=>{generation++;prices=null;proof=null;discard();};
  return dispatch;
}
module.exports={session};
