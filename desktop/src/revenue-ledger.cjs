'use strict';
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {DatabaseSync}=require('node:sqlite');
const guard=require('./write-guard.cjs');
const {fs}=guard;
const {header,day,decimal,normalize,parse,exportText,summarize,requireValue,Problem,identifier}=require('./revenue-domain.cjs');
const {prepareManagement,attachManagement}=require('./revenue-management.cjs');
const quotes=require('./revenue-quotes.cjs');
const actions=new Set(['separatePlan','quotes',...quotes.mutations,'recurring','stopRecurring','classify','plan','unplan','resolve','snapshot','scan','add','void','folder','export','settings','taxKind','tick']);
const MAX_FILES=200, MAX_BYTES=1024*1024, MAX_ROWS=20000;

function regular(file) {
  const st=fs.lstatSync(file,{throwIfNoEntry:false});
  if(st)requireValue(st.isFile() && st.nlink===1 && !st.isSymbolicLink(),'일반 파일만 읽을 수 있습니다.');
  return st;
}
function safeRoot(dir,base=path.parse(dir).root) {
  requireValue(path.isAbsolute(dir),'저장 위치를 확인해 주세요.');
  const relative=path.relative(base,dir);
  requireValue(!path.isAbsolute(relative)&&!relative.split(path.sep).includes('..'),'저장 위치를 확인해 주세요.');
  for(let p=dir;p!==base&&p!==path.dirname(p);p=path.dirname(p)){
    if(process.platform==='darwin' && ['/var','/tmp'].includes(p))continue;
    const st=fs.lstatSync(p,{throwIfNoEntry:false});
    requireValue(!st||st.isDirectory()&&!st.isSymbolicLink(),'연결 폴더는 사용할 수 없습니다.');
  }
  guard.check(dir);
}
function ensure(dir,base){
  safeRoot(dir,base);
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  safeRoot(dir,base);
}
function readCSV(file,remaining){
  const st=regular(file);
  requireValue(st&&st.size>0&&st.size<=Math.min(remaining,MAX_BYTES),'파일 크기를 확인해 주세요. 파일당 1MB, 전체 4MB 이내입니다.');
  const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  try{
    const info=fs.fstatSync(fd);
    requireValue(info.ino===st.ino&&info.dev===st.dev&&info.size===st.size&&info.nlink===1,'파일이 바뀌었습니다. 다시 점검하세요.');
    const buffer=Buffer.alloc(st.size+1);
    const n=fs.readSync(fd,buffer,0,buffer.length,0);
    requireValue(n===st.size&&fs.fstatSync(fd).mtimeMs===st.mtimeMs,'파일 저장을 마친 뒤 다시 점검하세요.');
    try{return {text:new TextDecoder('utf-8',{fatal:true}).decode(buffer.subarray(0,n)),size:n};}
    catch{throw new Problem('CSV를 UTF-8로 저장해 주세요.');}
  }finally{fs.closeSync(fd);}
}
function describe(error){
  return error instanceof Problem ? error.message : '파일을 읽지 못했습니다. 저장 위치와 사용 중인 프로그램을 확인하세요.';
}
function collect(dir,today,departments){
  const files=[], errors=[],seen=new Map();
  const names=fs.readdirSync(dir).filter(n=>/\.csv$/i.test(n)).sort();
  if(names.length>MAX_FILES)return {files,errors:['CSV가 200개를 넘습니다. 등록을 마친 파일을 다른 폴더에 보관하세요.']};
  let bytes=0,rows=0;
  for(const name of names){
    try{
      const data=readCSV(path.join(dir,name),4*MAX_BYTES-bytes);
      bytes+=data.size;
      const entries=parse(data.text,today,departments);
      rows+=entries.length;
      if(rows>MAX_ROWS)return {files:[],errors:['2만 행을 넘습니다. 등록한 파일을 따로 보관하세요.']};
      const file={name,entries};
      files.push(file);
      for(const {entry,line} of entries){
        const old=seen.get(entry.id);
        const value=JSON.stringify(entry);
        if(!old)seen.set(entry.id,{value});
        else if(old.value!==value)old.conflict=true;
      }
    }catch(e){errors.push(name+' '+describe(e));}
  }
  for(const file of files){
    file.conflict=file.entries.find(({entry})=>seen.get(entry.id).conflict)?.line;
  }
  return {files,errors};
}
function stateIndex(rows){
  const ids=new Map(),refs=new Map();
  for(const {body,voided} of rows){
    const e=JSON.parse(body);
    ids.set(e.id,{body,voided});
    if(!voided){
      const ref=refs.get(e.ref)||{dept:e.dept,currency:e.currency};
      ref[e.type]=true;refs.set(e.ref,ref);
    }
  }
  return {ids,refs};
}
// Check all rows before touching either the index or SQLite. A rejected file leaves neither partially changed.
function plan(index,entries,manual,reserved){
  const ids=new Map(),refs=new Map();
  for(const {entry:e,line} of entries){
    const msg=line?line+'행 ':'';
    const body=JSON.stringify(e);
    const old=ids.get(e.id)||index.ids.get(e.id);
    if(old){
      requireValue(old.body===body && !manual,msg+'이미 사용한 거래번호입니다. 원본을 확인하세요.');
      continue;
    }
    const link=reserved.get(e.ref);
    if(link)requireValue(!link.closed&&['환불','반환','감액'].includes(e.type)&&index.refs.get(e.ref)?.매출,
      msg+'견적에 연결된 관리번호입니다. 청구와 입금은 견적에서 수금까지에서 등록하세요.');
    const ref={...(refs.get(e.ref)||index.refs.get(e.ref)||{dept:e.dept,currency:e.currency})};
    requireValue(e.dept===ref.dept&&e.currency===ref.currency,msg+'같은 관리번호의 부서 또는 통화가 다릅니다.');
    requireValue(!['계약','매출'].includes(e.type)||!ref[e.type],msg+'이미 '+e.type+'이 있는 관리번호입니다.');
    ref[e.type]=true;
    refs.set(e.ref,ref);ids.set(e.id,{body});
  }
  requireValue(index.ids.size+ids.size<=100000,'장부가 10만 행 한도에 도달했습니다.');
  return {ids,refs};
}
// Read the original ledger in a single bounded snapshot. Never initialize a missing source.
function readExpenses(file,base,reader){
  safeRoot(path.dirname(file),base);
  const st=regular(file);
  if(!st)return null;
  const limit=64*1024*1024;
  requireValue(st.size>0&&st.size<=limit,'지출 원장 크기를 확인하세요.');
  for(const suffix of ['-wal','-shm','-journal'])
    requireValue((regular(file+suffix)?.size??0)<=limit,'지출 원장 크기를 확인하세요.');
  const db=new DatabaseSync(path.toNamespacedPath(file),{readOnly:true});
  try{
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=250; BEGIN');
    return reader(db);
  }finally{db.close();}
}
// A contract is not a receivable. Check all active dates, including earlier months,
// only after settlement and quote eligibility have been computed.
function flagUnbilledContracts(active,{today,issues},links){
  const covered=new Set(issues.map(i=>i.ref));
  const linked=new Set(links.filter(l=>!l.closed).map(l=>l.ref));
  // Keep the same rule on tick (no quote summary). Settlement activity includes
  // fully returned deposits. A standalone cost is allowed only on a manual deal.
  for(const {type,ref,date} of active){
    if(type==='계약')continue;
    if(linked.has(ref)||(type!=='비용'&&date<=today))covered.add(ref);
  }
  // The contract day is day zero. Nov 30 reaches day seven on Dec 7.
  const cutoff=Date.parse(today)-7*86400000;
  for(const {type,ref,currency,dept,date} of active){
    if(type!=='계약'||covered.has(ref)||Date.parse(date)>cutoff)continue;
    covered.add(ref);
    issues.push({kind:'missing_sales',ref,currency,dept,
      message:date+' 계약에 연결된 매출이 없습니다. 납품이나 청구를 마쳤다면 매출 등록 여부를 확인하세요.'});
  }
}
function runLedger(root,action,input={},now=new Date(),departments,base,expenseReader,quoteSnapshot){
  requireValue(!['separatePlan','recurring','stopRecurring','resolve','plan','unplan','classify'].includes(action)||typeof expenseReader==='function','지출 원장을 확인하세요.');
  requireValue(actions.has(action)&&input&&typeof input==='object','요청을 확인해 주세요.');
  const today=day(now),month=input.month??today.slice(0,7),offset=input.offset??0;
  requireValue(typeof month==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)&&Number.isSafeInteger(offset)&&offset>=0,'조회 기간을 확인해 주세요.');
  const file=path.join(root,'revenue.sqlite'),dir=path.join(root,'입력');
  safeRoot(root,base);
  if(action==='tick'&&!regular(file))return null;
  ensure(root,base);
  guard.check(file);
  if(!regular(file))fs.closeSync(fs.openSync(file,'wx',0o600));
  for(const suffix of ['-wal','-journal','-shm'])regular(file+suffix);
  const db=new DatabaseSync(path.toNamespacedPath(file));
  try{
    db.exec('PRAGMA busy_timeout=300; BEGIN IMMEDIATE');
    db.exec('CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,body TEXT NOT NULL,source TEXT NOT NULL,created TEXT NOT NULL,voided TEXT);'+
      'CREATE TABLE IF NOT EXISTS prefs(k INTEGER PRIMARY KEY,body TEXT NOT NULL)');
    const prefs=JSON.parse(db.prepare('SELECT body FROM prefs WHERE k=1').get()?.body||'null')||
      {auto:false,leadDays:3,lastCheck:null,scan:{added:0,skipped:0,errors:[]}};
    if(action==='tick'&&!prefs.auto){db.exec('COMMIT');return null;}
    ensure(dir,base);
    const template=path.join(dir,'매출양식.csv');
    if(!fs.existsSync(template))fs.writeFileSync(template,'\uFEFF'+header+'\r\n',{flag:'wx',mode:0o600});
    const stamp=now.toISOString();
    let links=quotes.prepareQuotes(db);
    if(quotes.mutations.includes(action)){
      quotes.applyQuote(db,links,action,input,today,departments,quoteSnapshot,stamp);
      links=quotes.prepareQuotes(db);
    }
    if(action==='settings'){
      requireValue(typeof input.auto==='boolean'&&Number.isInteger(input.leadDays)&&input.leadDays>=0&&input.leadDays<=30,'알림은 0일부터 30일까지 설정할 수 있습니다.');
      prefs.auto=input.auto;prefs.leadDays=input.leadDays;
    }
    // 간이과세자인지(simple) 일반과세자인지(normal). 오늘 목록의 부가세 줄이 언제, 몇 달을 묶을지 정한다. 빈 글이면 아직 모르는 것으로 되돌린다
    if(action==='taxKind'){
      requireValue(['simple','normal',''].includes(input.kind),'과세 유형을 골라 주세요.');
      if(input.kind)prefs.taxKind=input.kind;else delete prefs.taxKind;
    }
    if(action==='void'){
      requireValue(typeof input.id==='string'&&identifier.test(input.id),'거래번호를 확인해 주세요.');
      quotes.beforeVoid(db,links,input.id);
      const r=db.prepare('UPDATE events SET voided=? WHERE id=? AND voided IS NULL').run(stamp,input.id);
      requireValue(r.changes===1,'등록된 거래를 찾지 못했거나 이미 취소했습니다.');
    }
    if(['tick','scan','add','export'].includes(action)){
      const manual=action==='add';
      const batch=manual?{files:[{name:'직접 입력',entries:[{entry:normalize(input.entry,today,departments)}]}],errors:[]}:
        collect(dir,today,departments);
      const index=stateIndex(db.prepare('SELECT body,voided FROM events').all());
      const insert=db.prepare('INSERT INTO events(id,body,source,created) VALUES(?,?,?,?)');
      const scan={added:0,skipped:0,errors:batch.errors};
      const reserved=new Map(links.map(l=>[l.ref,l]));
      for(const source of batch.files){
        let delta;
        try{
          requireValue(!source.conflict,source.conflict+'행 같은 거래번호에 서로 다른 자료가 있습니다.');
          delta=plan(index,source.entries,manual,reserved);
        }catch(e){
          if(manual||!(e instanceof Problem))throw e;
          scan.errors.push(source.name+' '+e.message);
          continue;
        }
        for(const [id,row] of delta.ids){insert.run(id,row.body,source.name,stamp);index.ids.set(id,row);}
        for(const [ref,g] of delta.refs)index.refs.set(ref,g);
        scan.added+=delta.ids.size;scan.skipped+=source.entries.length-delta.ids.size;
      }
      if(!manual){prefs.lastCheck=stamp;prefs.scan=scan;}
    }
    if(['tick','scan','settings','taxKind','export'].includes(action))
      db.prepare('INSERT OR REPLACE INTO prefs VALUES(1,?)').run(JSON.stringify(prefs));
    const active=db.prepare('SELECT body FROM events WHERE voided IS NULL').all().map(x=>JSON.parse(x.body));
    const receivables=[],settled=input.whole===true?[]:null;
    const {matching,...summary}=summarize(active,month,today,prefs.leadDays,receivables,settled);
    const result={ok:true,month,today,...prefs,...summary,totalEntries:matching.length,offset,entries:departments||input.whole===true?matching:matching.slice(offset,offset+50),...(settled?{settled,waiting:receivables.map(r=>({...r,amount:decimal(r.amount,r.currency),sale:decimal(r.sale,r.currency)}))}:{})};
    if(action!=='tick')result.business=quotes.quoteSummary(db,links,action,quoteSnapshot,result);
    if(expenseReader && action!=='tick'){
      prepareManagement(db);
      attachManagement(db,result,matching,active,expenseReader,receivables,action,input);
      // 달마다 나갈 돈과 예정 지출이 그대로인지 알아보는 표
      if(settled)result.costs=createHash('sha256').update(JSON.stringify(['monthly_cost','planned_cost'].map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all()))).digest('hex').slice(0,16);
    }
    flagUnbilledContracts(active,result,links);
    db.exec('COMMIT');
    if(action==='export'){
      requireValue(!prefs.scan.errors.length,'점검에서 보류한 파일이 있습니다. 먼저 오류를 확인해 주세요.');
      const out=path.join(root,'내보내기');
      ensure(out,base);
      fs.writeFileSync(path.join(out,month+'-등록내역-'+randomUUID()+'.csv'),exportText(matching),{flag:'wx',mode:0o600});
      result.exported=true;
    }
    return result;
  }finally{db.close();}
}
module.exports={runLedger,header,Problem,safeRoot,readExpenses};
