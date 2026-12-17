'use strict';
const path=require('node:path');
const {isDeepStrictEqual}=require('node:util');
const {fs}=require('./write-guard.cjs');
const {check}=require('./solio-practice.cjs');
const {parseSheet}=require('./solio-rate-sheet.cjs');
const {selectedPath,readLogo,writeNew}=require('./estimate-shop-pdf.cjs');
const types=['csv','xlsx'];
function readRates(file){
  const kind=path.extname(file).slice(1).toLowerCase();
  const before=fs.lstatSync(file);
  check(before.isFile()&&before.size>0&&before.size<=(kind==='xlsx'?4194304:262144));
  const same=s=>s.isFile()&&s.dev===before.dev&&s.ino===before.ino&&s.size===before.size&&s.mtimeMs===before.mtimeMs;
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
  try{
    check(same(fs.fstatSync(fd)));
    const bytes=Buffer.alloc(before.size);
    let pos=0;
    while(pos<bytes.length){
      const n=fs.readSync(fd,bytes,pos,bytes.length-pos,pos);
      check(n>0);pos+=n;
    }
    check(same(fs.fstatSync(fd))&&same(fs.lstatSync(file)));
    return parseSheet(bytes,kind);
  }finally{fs.closeSync(fd)}
}
// 고객에게 나가는 파일이라 내부 별칭과 코드는 이름에 넣지 않는다. 같은 날 두 번째 저장이
// 같은 이름에 막혀 덮지 못하는 일이 없도록 한국 시각의 시분초를 붙인다(12-16 F3).
function suggestName(first,at){
  const kst=new Date(at+9*3600e3).toISOString();
  const day=/^\d{4}-\d{2}-\d{2}$/.test(first?.date)?first.date:kst.slice(0,10);
  const revised=typeof first?.before==='number'&&Number.isFinite(first.before);
  return (revised?'변경견적서':'견적서')+'-'+day+'-'+kst.slice(11,19).replaceAll(':','')+'.pdf';
}
// No paths or rendered buffers cross the renderer boundary. The final commit
// runs synchronously under the same desk lock as the last revision check.
async function output({cmd,first,inspect,dialog,render,now=Date.now}){
  const pick=async(extensions,name)=>{
    const choice=await dialog.showOpenDialog({properties:['openFile'],filters:[{name,extensions}]});
    check(!choice?.canceled,'CANCELLED');
    await inspect();
    return selectedPath(choice,false,'pdf',extensions);
  };
  if(cmd.op==='sheetCase'){
    const file=await pick(types,'CSV / XLSX');
    let rates;
    // 비밀값이 든 가격표는 글로 붙여 넣은 길과 같은 까닭(SECRET_DETECTED)을 돌려준다(12-17 재개 핵심 검수 카본 A5).
    try{rates=readRates(file)}catch(err){check(err?.code!=='SECRET_DETECTED','SECRET_DETECTED');check(false)}
    await inspect();
    return {rates};
  }
  let logo='';
  if(cmd.logo){
    const file=await pick(['png','jpg','jpeg'],'PNG / JPEG');
    try{logo=readLogo(file)}catch{check(false)}
  }
  const choice=await dialog.showSaveDialog({defaultPath:suggestName(first,now()),filters:[{name:'PDF',extensions:['pdf']}]});
  check(!choice?.canceled,'CANCELLED');
  const dest=selectedPath(choice,true);
  check(isDeepStrictEqual(first,await inspect()),'STALE');
  const pdf=await render({...first,logo});
  check(Buffer.isBuffer(pdf)&&pdf.length<8388608&&pdf.toString('ascii',0,5)==='%PDF-'&&/%%EOF\s*$/.test(pdf.subarray(-1024).toString('latin1')));
  return inspect(latest=>{
    check(isDeepStrictEqual(latest,first),'STALE');
    // 저장 창에서 덮어쓰기를 골라도 앞서 저장한 파일은 지우지 않는다. 화면이 같은 이름이라는 까닭을 알리게 한다(12-17 재개 검수 CA3).
    try{writeNew(dest,pdf)}catch(err){check(err?.code!=='EEXIST','EXISTS');throw err}
    return {saved:true};
  });
}
module.exports={output,readRates};
