'use strict';
const fs = require('./write-guard.cjs').fs;
const path = require('node:path');
const {randomUUID, createHash} = require('node:crypto');
const {fsp, sameKey, sameFile, readRegular} = require('./solio-member-file.cjs');

const {createBook,readBook}=require('./solio-ops-book.cjs');
const bookName='사업자료.xlsx';
const M = 1024 * 1024, MAX = 256*M;
const folders = ['납품', '원본', '증빙', '메일', '가게', '카드','솔리오주문'];
const error = (code, message) => Object.assign(new Error(message), {code, ops:true});
const bad = () => error('PATH', '업무 폴더나 파일이 바뀌었거나 바로 가기가 있습니다. 업무 폴더를 다시 연결해 주세요.');
function part(s) {
  if (!s || s.length>170 || /[\x00-\x1f<>:"|?*\\\/]|[. ]$|^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s)) throw bad();
  return s;
}
function folder(dir) {
  if (!path.isAbsolute(dir) || (process.platform==='win32' && /^[/\\]{2}/.test(dir))) throw bad();
  const st=fs.lstatSync(dir,{bigint:true});
  if (!st.isDirectory() || st.isSymbolicLink() || !sameKey(fs.realpathSync.native(dir),dir)) throw bad();
  return st;
}
function stamp(dir){
  const st=folder(dir);
  return [String(st.dev),String(st.ino),String(st.birthtimeNs)].join('-');
}
const decode = bytes => {
  try {return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
  catch {return new TextDecoder('euc-kr',{fatal:true}).decode(bytes);}
};
function readTable(bytes,cols,name) {
  const invalid = () => error('TABLE',name+'.csv의 열 이름이나 따옴표, 행 길이를 확인해 주세요.');
  let text;
  try {text=decode(bytes).replace(/\r\n?/g,'\n');}catch{throw invalid();}
  if(text.includes('\0'))throw invalid();
  let row=[],v='',quoted=false,end=false,header;
  const rows=[];
  for(let i=0;i<=text.length;i++){
    const c=text[i]??'\n';
    if(quoted){
      if(c!=='"')v+=c;
      else if(text[i+1]==='"'){v+='"';i++;}
      else {quoted=false;end=true;}
    }else if(c===','||c==='\n'){
      row.push(v.trim());v='';end=false;
      if(row.length>cols.length)throw invalid();
      if(c==='\n'){
        if(row.some(Boolean)){
          if(row.length!==cols.length)throw invalid();
          if(!header){
            if(!cols.every(k=>row.includes(k)))throw invalid();
            header=row;
          }else {
            if(rows.length>=5000)throw invalid();
            rows.push(Object.fromEntries(header.map((k,j)=>[k,row[j]])));
          }
        }
        row=[];
      }
    }else if(end)throw invalid();
    else if(c==='"'){if(v)throw invalid();quoted=true;}
    else v+=c;
    if(v.length>16000)throw invalid();
  }
  if(!header||quoted)throw invalid();
  return rows;
}
function templates(schemas,guide) {
  const notes=['솔리오 사업 자료 사용법','','사업자료.xlsx에서 필요한 시트만 채우고 저장한 뒤 오늘에서 다시 읽으세요. 첫 줄의 열 이름은 그대로 두세요.',
    '엑셀 대신 시트 이름과 같은 CSV UTF-8 파일을 쓸 수도 있습니다. 같은 표는 한 곳에만 채워 주세요. 날짜는 2026-12-14, 시각은 09:30, 동의는 예 또는 아니오로 씁니다.',
    '같은 일에는 표마다 같은 건번호를 쓰세요. 계정별로 별도 폴더를 사용하고 공유하기 전에 내용을 확인하세요.',
    '연결하면 이 폴더의 지정된 표와 아래 하위 폴더를 읽습니다. 고객 파일이 포함된 원본은 다른 사람과 공유하지 마세요.',
    '메일/수신과 메일/발신에는 업무별 같은 이름의 폴더 안에 이메일 원본(.eml)을 넣습니다. 예) 메일/수신/A01/문의.eml',
    '카드 폴더는 거래일,가맹점명,종류,금액,통화,출처,상태 열의 카드 CSV(청구, 카드명세, 청구확정 또는 환불, 카드명세, 환불확정) 또는 지원하는 카드사 엑셀을 받습니다. 같은 거래를 카드거래 표에 두 번 넣지 마세요.',
    '용량 제한은 파일당 128MB, 전체 256MB, 사업자료.xlsx 8MB, 표당 2MB와 5천 행입니다. 연결 폴더 바로 아래에 있는 다른 파일은 읽지 않습니다.'];
  const out=[{name:bookName,bytes:createBook(schemas,guide)}];
  for (const [name,cols] of Object.entries(schemas)){
    notes.push('',name,cols.join(' / '),guide[name]||'');
  }
  out.push({name:'먼저 읽어 주세요.txt',bytes:'\uFEFF'+notes.join('\r\n')});
  return out;
}
// One command can inspect, verify and refresh the same folder. Never reuse a
// read: compare actual bytes, then reuse only the decoded string cells. Mail,
// statements and domain builders must each receive their own mutable rows.
function decodeTables(name,bytes,schemas,parsed){
  const digest=parsed&&createHash('sha256').update(bytes).digest('hex');
  let item=parsed?.get(name);
  if(!item||item.digest!==digest){
    let tables;
    if(name===bookName){
      const sheets=new Set(), data=readBook(bytes,schemas,sheets);
      tables=Array.from(sheets,key=>[key,data[key]||[]]);
    }else{
      const key=name.slice(0,-4);
      tables=[[key,readTable(bytes,schemas[key],key)]];
    }
    if(!parsed)return tables;
    item={digest,tables};
    parsed.set(name,item);
  }
  return item.tables.map(([key,rows])=>[key,rows.map(row=>({...row}))]);
}
async function load(dir,identity,schemas,guard,{parsed,digestOnly=false}={}){
  const tables={}, files=[], hash=createHash('sha256');
  const check=()=>{guard();if(stamp(dir)!==identity)throw bad();};
  check();
  let total=0, count=0, hasBook=false, indexed=false;
  const failed=[], referenced=new Set();
  const fileKey=s=>s.normalize('NFKC').toUpperCase();
  function references(){
    for(const r of tables.납품||[]){
      referenced.add(fileKey('납품/'+r.건번호+'/'+r.최종파일));
      for(const ref of r.원본파일.split('|').map(s=>s.trim()).filter(Boolean))
        referenced.add(fileKey('원본/'+r.건번호+'/'+ref));
    }
    for(const r of tables.현장||[])referenced.add(fileKey('납품/'+r.작업번호+'/'+r.사진));
  }
  function merge(key,rows){
    if(rows.length&&tables[key]?.length)throw error('TABLE',key+' 자료가 엑셀과 CSV에 모두 있습니다. 한 곳에만 남겨 주세요.');
    if(rows.length||!Object.hasOwn(tables,key))tables[key]=rows;
  }
  async function visit(base,rel,depth){
    if(depth>6)throw error('LIMIT','하위 폴더는 6단계까지 확인합니다.');
    const before=folder(base);
    const names=(await fsp.readdir(base)).sort();
    if(!depth)names.sort((a,b)=>Number(folders.includes(a.normalize('NFC')))-Number(folders.includes(b.normalize('NFC'))));
    if(names.length>3000)throw error('LIMIT','폴더 안의 파일이 너무 많습니다.');
    const seen=new Set();
    for(const rawName of names){
      const name=rawName.normalize('NFC');
      const key=name.endsWith('.csv')?name.slice(0,-4):'';
      const book=!depth&&name===bookName;
      if(!depth&&!book&&!Object.hasOwn(schemas,key)&&!folders.includes(name))continue;
      if(depth && (['.DS_Store','Thumbs.db','desktop.ini'].includes(name)||/^~\$.*\.(xlsx?|xlsm|docx?|pptx?)$/i.test(name)))continue;
      if(seen.has(name))throw error('TABLE','한글 표기가 같은 이름이 두 개 있습니다. '+name+' 파일이나 폴더를 확인해 주세요.');
      seen.add(name);
      if(!depth && folders.includes(name)){
        if(!indexed){references();indexed=true;}
        const start=files.length, saved=total;
        count=0;
        try{await visit(path.join(base,rawName),name+'/',1);}
        catch(e){
          guard();
          files.length=start;total=saved;
          failed.push({name,reason:e.ops?e.message:'폴더를 읽지 못했습니다. 파일과 접근 권한을 확인하세요.'});
          hash.update(JSON.stringify(['unreadable',name]));
        }
        continue;
      }
      guard();
      if(rel==='솔리오주문/'&&['카카오톡','인스타그램'].includes(name)){
        const start=files.length,saved=total;
        try{
          const child=path.join(base,part(rawName));
          const st=await fsp.lstat(child,{bigint:true});
          if(++count>2000||st.isSymbolicLink()||!st.isDirectory())throw bad();
          await visit(child,rel+name+'/',depth+1);
        }
        catch(e){
          guard();files.length=start;total=saved;
          failed.push({name,reason:'대화 파일 위치와 크기를 확인하세요.'});
          hash.update(JSON.stringify(['unreadable',name]));
        }
        continue;
      }
      const full=path.join(base,part(rawName)), id=rel+name;
      const st=await fsp.lstat(full,{bigint:true});
      if(++count>2000)throw error('LIMIT','한 업무 폴더에서 2천 개까지만 읽습니다. 지난 자료를 다른 곳에 옮겨 주세요.');
      if(st.isSymbolicLink())throw bad();
      if(st.isDirectory()){
        if(!depth)throw bad();
        await visit(full,id+'/',depth+1);continue;
      }
      if(!depth&&!book&&!Object.hasOwn(schemas,key))throw bad();
      if(/^(?:원본|납품)\//.test(id)&&!referenced.has(fileKey(id)))continue;
      if(id.startsWith('솔리오주문/')){
        if(/^솔리오주문\/(?:카카오톡|인스타그램)\//.test(id)&&/\.(?:jpe?g|gif|png|mp4|webp|m4a|mov)$/i.test(id))continue;
        if(!/^솔리오주문\/(?:정산\/[^/]+\.csv|카카오톡\/[^/]+\/[^/]+\.txt|인스타그램\/[^/]+\/[^/]+\.json)$/i.test(id)||
            st.size>4*M||!st.size)throw error('TABLE','정산 CSV와 1대1 대화 파일의 위치, 형식과 크기(4MB 이하)를 확인하세요.');
      }
      const limit=Math.min(depth?128*M:book?8*M:2*M,MAX-total);
      if(st.size>limit)throw error('LIMIT',id+' 용량을 확인하세요. 파일당 128MB, 사업자료.xlsx 8MB, CSV 2MB, 합계 256MB입니다. 지난 자료를 폴더 밖으로 옮겨 주세요.');
      const got=await readRegular(fsp,base,full,limit);
      if(!got||!sameFile(st,got.stat)||st.mtimeNs!==got.stat.mtimeNs)throw bad();
      const bytes=got.bytes;
      total+=bytes.length;
      hash.update(JSON.stringify([id,bytes.length])).update(bytes);
      // Verification still hashes every byte. Keep the count for rollback and
      // empty-folder checks without retaining another full set of attachments.
      if(depth)files.push(digestOnly?null:{name:id,bytes});
      else {
        for(const [sheet,rows] of decodeTables(name,bytes,schemas,parsed))merge(sheet,rows);
        if(book)hasBook=true;
      }
    }
    if(!sameFile(before,folder(base)))throw bad();
  }
  await visit(dir,'',0);
  check();
  if(!hasBook&&!files.length&&!Object.keys(tables).length)throw error('EMPTY','사용할 자료가 없습니다. 양식을 만들거나 표가 들어 있는 업무 폴더를 선택해 주세요.');
  if(digestOnly)return {digest:hash.digest('hex')};
  return {tables,files,failed,digest:hash.digest('hex')};
}
// A picker grants one parent. Publish only a fully written, new directory.
async function publish(parent,label,entries,guard,setup=false){
  const before=folder(parent);
  const token=randomUUID(), tmp=path.join(parent,'.solio-'+token);
  const target=path.join(parent,part(label+' '+token.slice(0,8)));
  function check(){
    guard();
    if(!sameFile(before,folder(parent)))throw bad();
  }
  check();
  if(!entries.length)throw error('EMPTY','저장할 결과가 없습니다.');
  await fsp.mkdir(tmp,{mode:0o700});
  const root=folder(tmp);
  try{
    if(setup)for(const sub of [...folders,'메일/수신','메일/발신'])await fsp.mkdir(path.join(tmp,sub),{mode:0o700});
    const seen=new Set();
    let total=0;
    for(const e of entries){
      const parts=e.name.split('/').map(part);
      const norm=e.name.toLowerCase().normalize('NFC');
      if(seen.has(norm)||parts.length>12||!Buffer.isBuffer(e.bytes)&&typeof e.bytes!=='string')throw bad();
      seen.add(norm);
      total+=Buffer.byteLength(e.bytes);
      if(total>MAX*3)throw error('LIMIT','결과 용량이 큽니다. 한 건씩 저장해 주세요.');
      check();
      if(!sameFile(root,folder(tmp)))throw bad();
      let base=tmp;
      for(const d of parts.slice(0,-1)){
        base=path.join(base,d);
        try{await fsp.mkdir(base,{mode:0o700});}catch(e){if(e.code!=='EEXIST')throw e;}
        folder(base);
      }
      await fsp.writeFile(path.join(base,parts.at(-1)),e.bytes,{flag:'wx',mode:0o600});
    }
    check();
    if(!sameFile(root,folder(tmp))||fs.existsSync(target))throw bad();
    fs.renameSync(tmp,target);
    return target;
  }catch(e){
    // Only our private, unpublished temporary folder may be discarded.
    try{if(sameFile(before,folder(parent))&&sameFile(root,folder(tmp)))await fsp.rm(tmp,{recursive:true,force:true});}catch{}
    throw e;
  }
}
module.exports={load,publish,templates,readTable,stamp,error};
