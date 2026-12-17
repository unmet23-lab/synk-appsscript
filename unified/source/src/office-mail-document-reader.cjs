'use strict';
const {parentPort,workerData}=require('node:worker_threads');
if(parentPort&&workerData){
  const {bytes,kind}=workerData;
  try{
    if(!bytes?.length||bytes.length>4194304)throw Error();
    const result=require('./office-mail-documents.cjs').parse(Buffer.from(bytes),kind);
    const text=result?.text?.trim()||'';
    parentPort.postMessage({text:text.slice(0,8000),review:!text||text.length>8000||result.review!==false});
  }catch{parentPort.postMessage({text:'',review:true});}
}
