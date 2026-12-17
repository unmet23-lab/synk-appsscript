'use strict';
const MB=1024*1024;
const types=new Set(['application/pdf','image/png','image/jpeg']);
const header=(p,name)=>String(p.headers?.find(h=>h?.name?.toLowerCase()===name)?.value||'').trim();
function parts(root){
  const list=[];
  const visit=(p,depth)=>{
    if(!p||depth>12||list.length>64)return;
    const mime=String(p.mimeType||'').toLowerCase();
    const disposition=header(p,'content-disposition');
    const attached=/^attachment\b/i.test(disposition);
    if(!attached&&mime.startsWith('multipart/')){
      if(mime!=='multipart/report'&&Array.isArray(p.parts))for(const child of p.parts)visit(child,depth+1);
      return;
    }
    // Avoid treating CID logos, inline signatures or nested messages as requests.
    const filename=String(p.filename||'').slice(-512);
    const kind=types.has(mime)?'':require('./office-mail-documents.cjs').kindOf(mime,filename);
    if(!attached&&(!filename||(!kind&&mime!=='application/pdf'&&(/^inline\b/i.test(disposition)||header(p,'content-id')))))return;
    list.push({mime,body:p.body,...(kind?{kind,filename}:{})});
  };
  visit(root,0);
  return list;
}
function reader({load,check,recheck,signal,extract=async(...args)=>require('./office-mail-files.cjs').extract(...args)}){
  let left=12*MB,count=10,deadline=0,tail=Promise.resolve();
  async function read(row,list){
    const details={total:list.length,read:0,review:0,texts:[]};
    let remaining=6*MB,number=0;
    if(!deadline)deadline=Date.now()+55000;
    for(const {mime,body,kind} of list){
      check();
      const n=body?.size;
      if(!(types.has(mime)||kind)||!Number.isSafeInteger(n)||n<8||n>4*MB||n>remaining||n>left||
          number>=3||!count||Date.now()>=deadline||signal?.aborted){
        details.review++;continue;
      }
      remaining-=n;left-=n;number++;count--;
      try{
        let data=body.data;
        if(!data){
          const id=body.attachmentId;
          if(typeof id!=='string'||!/^[\w-]{1,2048}$/.test(id))throw Error();
          await recheck();check();
          const file=await load(row.sourceId,id);
          if(file.size!==n)throw Error();
          data=file.data;
        }
        if(typeof data!=='string'||data.length>4*Math.ceil(n/3)||!/^[\w-]+={0,2}$/.test(data))throw Error();
        const bytes=Buffer.from(data,'base64url');
        if(bytes.length!==n||bytes.toString('base64url')!==data.replace(/=+$/,''))throw Error();
        check();
        const budget=AbortSignal.timeout(Math.max(1,deadline-Date.now()));
        const result=await extract(bytes,{mime,...(kind?{kind}:{}),signal:signal?AbortSignal.any([signal,budget]):budget});
        check();
        const text=result?.text?.normalize('NFKC').replace(/[\x00-\x08\x0b-\x1f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu,'').trim();
        if(!text)throw Error();
        details.read++;
        details.texts.push(text.slice(0,8000));
        if(result.review||text.length>8000)details.review++;
      }catch(e){
        check();
        if(['NOT_ALLOWED','AUTH_CHANGED','MAIL_CHANGED','MAIL_CONFIG','MAIL_SCOPE','MAIL_RECONNECT'].includes(e?.code))throw e;
        details.review++;
      }
    }
    return details;
  }
  return (row,payload)=>{
    const list=parts(payload);
    if(!list.length)return;
    const next=tail.then(()=>read(row,list));
    tail=next.catch(()=>{});
    return next;
  };
}
module.exports={reader,parts};
