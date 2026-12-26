'use strict';
// 솔리오 「오늘」의 돈 줄(회계 봇의 줄)에 필요한 것만 매출 장부에서 추린다(2026-12-16, docs/디자인/솔리오_돈줄_20261216/README.md).
// 장부, 영수증 대조, 다음 달 전망, 월별 비교는 이미 있는 매출 관리의 계산을 그대로 쓴다. 여기서 새로 계산하는 돈은 여섯 달을 더한 합뿐이다.
// 여기서는 세금 액수를 계산하지 않는다(참고용 예상 금액은 solio-tax-domain.cjs가 장부로 낸다). 글은 짓지 않고 값만 낸다. 글은 화면 쪽 solio-today-money.mjs가 짓는다.
// run(action, input)은 이 계정의 장부에 묶인 동기 호출이다(revenue-desktop.cjs). 적는 일(ACTS)은 확인과 쓰기 사이에 다른 호출이 끼어들지 않는다
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {exportText,requireValue}=require('./revenue-domain.cjs');
const {minor}=require('./revenue-flow.cjs');
const guard=require('./write-guard.cjs');
const {fs}=guard;

const CLOSE_DAYS=10;      // 지난달 정리와 지난달에 남은 영수증은 새 달 열흘 동안만 올린다
const AHEAD_DAY=15;       // 다음 달 챙길 돈은 보름부터 올린다
// 잔금은 기한 차례로 모두 준다. 몇 줄을 세울지는 화면이 이미 끝낸 줄을 빼고 정한다(solio-today-money.mjs의 trimDues)
const DUE_MAX=200, NEXT_MAX=5, FIXED_MAX=6;
const month=date=>date.slice(0,7);
function shift(m,steps){
  const [y,n]=m.split('-').map(Number);
  return new Date(Date.UTC(y,n-1+steps,1)).toISOString().slice(0,7);
}
/* 내용이 있는 행 가운데 원화를 먼저 고른다. 빈 원화 행이 다른 통화의 전망이나 정리를 가리지 않는다 */
function main(rows,live){
  const list=(Array.isArray(rows)?rows:[]).filter(live);
  return list.find(r=>r.currency==='KRW')||list[0]||null;
}
/* 같은 날 같은 금액이 겹쳤거나 환불이 원래 금액을 넘었거나 돌려준 돈을 정하지 않아, 사장님이 봐야 금액이 정해지는 건의 수.
   sale이면 매출 금액을 바꾸는 것만 센다. 관리번호 하나에 매출은 한 번만 적히므로 겹침은 깎거나 환불한 거래일 때뿐이다 */
const ADJUST=['감액','환불','반환'];
function doubts(result,entries,sale=false){
  const refs=new Set(entries.map(e=>e.ref)),adjusted=sale?new Set(entries.filter(e=>ADJUST.includes(e.type)).map(e=>e.ref)):refs;
  return new Set((result.issues||[]).filter(i=>i.kind==='duplicate'?adjusted.has(i.ref)&&(!sale||i.types.some(t=>['감액','환불'].includes(t)))
    :['refund','reopened'].includes(i.kind)&&refs.has(i.ref)).map(i=>i.ref)).size;
}

/* 부가세 확정 신고: 1월에는 지난해 7월부터 12월, 7월에는 그해 1월부터 6월. 마감은 그달 25일이고 주말이면 다음 월요일이다.
   간이과세자(simple)는 1월에만 지난해 열두 달을 묶는다 */
function vatSeason(today,kind){
  const [y,m]=today.split('-').map(Number),simple=kind==='simple',count=simple?12:6;
  if(m!==1&&(m!==7||simple))return null;
  let end=Date.UTC(y,m-1,25);
  const day=new Date(end).getUTCDay();
  end+=(day===6?2:day===0?1:0)*86400000;
  const deadline=new Date(end).toISOString().slice(0,10);
  if(today>deadline)return null;
  const to=shift(today.slice(0,7),-1);
  return {key:to.slice(0,4)+(simple?'Y':m===1?'H2':'H1'),from:shift(to,1-count),to,deadline,months:Array.from({length:count},(_,i)=>shift(to,i+1-count))};
}

/* ① 기한이 지났거나 곧 오는 받을 돈. 받거나 돌려준 거래가 겹쳐 적혔거나(twin) 돌려준 돈을
   깎아 준 것인지 정하지 않았으면(reopened) 남은 돈이 틀릴 수 있어 확인이 먼저다(doubt). 그때 left는 정하지 않은 몫까지 든 장부의 남은 돈이다. 견적에 묶인 건은 「견적에서 수금까지」의 표(token)로만 입금을 적을 수 있다 */
function dues(result){
  const deals=new Map((result.business?.deals||[]).map(d=>[d.ref,d])),unsure=new Map(),back=new Map();
  for(const i of result.issues){
    if(i.kind==='reopened'){unsure.set(i.ref,'reopened');if(i.left&&i.due)back.set(i.ref,i);}
    else if(i.kind==='duplicate'&&i.types.some(t=>t==='입금'||ADJUST.includes(t)))unsure.set(i.ref,'twin');
  }
  // 같은 날 같은 금액의 입금은 장부가 겹친 것으로 본다. 오늘 이미 있으면 여기서 또 적지 않는다
  const twice=i=>result.entries.some(e=>e.ref===i.ref&&e.type==='입금'&&e.date===result.today&&e.currency===i.currency&&minor(e.amount,e.currency)===minor(i.amount,i.currency));
  const listed=result.issues.filter(i=>['overdue','due'].includes(i.kind)&&i.amount&&i.due),have=new Set(listed.map(i=>i.ref));
  // 받은 돈을 돌려주고 남은 돈 전부를 아직 정하지 않은 건에는 장부가 기한 줄을 내지 않는다. 같은 알림 날수(leadDays) 안이면 확인할 줄로 함께 세운다
  const lead=Number.isInteger(result.leadDays)?result.leadDays:Infinity;
  for(const [ref,i] of back)if(!have.has(ref)&&(Date.parse(i.due)-Date.parse(result.today))/86400000<=lead)
    listed.push({ref,dept:i.dept,currency:i.currency,amount:i.left,due:i.due,kind:i.due<result.today?'overdue':'due'});
  return listed.map(i=>{
    const deal=deals.get(i.ref);
    return {ref:i.ref,dept:i.dept,currency:i.currency,amount:i.amount,due:i.due,late:i.kind==='overdue',
      days:Math.round((Date.parse(result.today)-Date.parse(i.due))/86400000),
      ...(unsure.has(i.ref)?{doubt:unsure.get(i.ref)}:{}),...(back.has(i.ref)?{left:back.get(i.ref).left}:{}),...(twice(i)?{twice:true}:{}),deal:deal?{token:deal.token,canReceive:deal.canReceive&&deal.remaining===i.amount&&!twice(i)&&!unsure.has(i.ref)}:null};
  }).sort((a,b)=>a.due.localeCompare(b.due)||a.ref.localeCompare(b.ref));
}
/* 아직 못 받은 건을 기한이 먼 것까지 모두 준다. due에는 알림 날수 안의 것만 있다. 세금 장부가 못 받은 세금계산서와 같은 일인지 본다(renderer/solio-tax-once.mjs).
   mark는 과세 유형, 달마다 나갈 돈, 예정 지출이 바뀌면 달라지는 표다. 둘 가운데 하나라도 달라지면 세금 장부를 다시 읽는다(renderer/solio-tax-ctl.mjs) */
function owing(result){
  const back=result.issues.filter(i=>i.kind==='reopened'&&i.left&&i.due).map(({ref,currency,left,due,on,sale})=>({ref,currency,amount:left,due,on,sale}));
  return [...(result.waiting||[]),...back].filter(r=>r.currency==='KRW').sort((a,b)=>a.due.localeCompare(b.due)||a.ref.localeCompare(b.ref));
}
const markOf=result=>[result.taxKind,result.costs].join('|');
/* 장부에 다 받은 것으로 적힌 건. 가게 업무의 정산 카드는 장부를 모르므로, 이미 낸 손님께 잔금을 재촉하지 않게 함께 준다 */
const PAID_MAX=200;
function paid(result){
  const unsure=new Set(result.issues.filter(i=>i.kind==='duplicate').map(i=>i.ref));
  return (result.settled||[]).filter(s=>s.currency==='KRW'&&!unsure.has(s.ref)).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,PAID_MAX).map(({ref,amount})=>({ref,amount}));
}
/* ② 사업인지 개인인지 정하지 않은 영수증. 겹쳐 보여 보류한 것은 대조가 먼저라 세지 않는다 */
/* 앱 장터(Google Play, Apple)는 한 이름 아래 여러 결제가 섞여 규칙(tag)이 없다. 그때도 이름은 보인다 */
const service=c=>c.service||String(c.tag||'').replace(/ ?[0-9a-f]{12}$/,'');
function unsorted(result){
  const out=[];
  for(const row of result.flow?.rows||[])for(const c of row.checks||[])
    if(c.use==='미분류'&&c.choice==='반영')out.push({token:c.token,service:service(c),date:c.date,refund:c.kind==='환불',
      amount:c.amount,currency:row.currency,rule:!!c.tag});
  return out.sort((a,b)=>a.date.localeCompare(b.date)||a.token.localeCompare(b.token));
}
function receipts(result){
  const all=unsorted(result);
  return all.length?{month:result.month,count:all.length,first:all[0],next:all.slice(1,1+NEXT_MAX)}:null;
}
/* ③ 다음 달 전망. 통장 잔고와 세금은 들어 있지 않다 */
function ahead(result){
  if(Number(result.today.slice(8))<AHEAD_DAY)return null;
  const f=result.management?.forecast,row=main(f?.rows,r=>r.receivableCount||r.planCount);
  if(!row)return null;
  return {month:f.month,currency:row.currency,incoming:row.incoming,outgoing:row.outgoing,change:row.change,reason:row.reason||'',
    receivables:row.receivableCount,fixed:row.fixedCount,plans:row.planCount-row.fixedCount,
    fixedItems:(result.business?.renewals?.items||[]).filter(r=>r.use==='사업'&&r.currency===row.currency)
      .sort((a,b)=>a.day-b.day).slice(0,FIXED_MAX).map(({label,day,amount,currency})=>({label,day,amount,currency}))};
}
/* ④ 지난달 정리. result는 지난달로 연 장부다 */
const METRICS=['sales','net','spend','cashLeft'];
function closing(result){
  const row=main(result.flow?.rows,r=>r.hasSales||r.count||Number(r.manual)||Number(r.net)||r.conflicts);
  if(!row)return null;
  const c=(result.management?.comparisons||[]).find(x=>x.currency===row.currency);
  const pick=v=>v?Object.fromEntries(METRICS.map(k=>[k,v[k]??null])):null;
  return {month:result.month,before:result.management?.previousMonth||shift(result.month,-1),currency:row.currency,now:pick(row),
    prior:c?.delta?pick(c.previous):null,delta:c?.delta?pick(c.delta):null,unsorted:row.unknownCount||0,conflicts:row.conflicts||0,
    // booked: 그달 이 통화로 장부에 적은 거래 수. 0이면 화면이 쓴 돈만 보인다
    booked:result.entries.filter(e=>e.currency===row.currency).length,
    doubts:doubts(result,result.entries.filter(e=>e.currency===row.currency))};
}
/* ⑤ 신고 기간의 달을 더한다. 겹쳐 보이는 영수증이 남은 달은 쓴 돈을 알 수 없으므로 합도 null이다. 깎거나 환불한 거래가 겹쳤으면 매출 합도 그렇다 */
const sent=c=>c.use!=='개인'&&c.choice!=='제외';   // 파일에 싣는 영수증
function vatSum(season,books){
  const out={key:season.key,kind:books.at(-1).taxKind||'',from:season.from,to:season.to,deadline:season.deadline,sales:0n,spend:0n,salesCount:0,receiptCount:0,personal:0,unsorted:0,conflicts:0,foreign:0,foreignOpen:0,foreignBooked:0,
    doubts:doubts(books.at(-1),books.flatMap(b=>b.entries).filter(e=>e.currency==='KRW'),true)};
  for(const b of books){
    out.salesCount+=b.entries.filter(e=>e.type==='매출'&&e.currency==='KRW').length;
    // foreign은 다른 통화 영수증까지 센다. 장부에 다른 통화로 적은 거래만 따로 센다(화면이 매출 문장을 고를 때 쓴다)
    out.foreignBooked+=b.entries.filter(e=>e.currency!=='KRW').length;
    for(const r of b.flow?.rows||[]){
      if(r.currency!=='KRW'){
        out.foreign+=r.checks.filter(sent).length+b.entries.filter(e=>e.currency===r.currency).length;
        out.foreignOpen+=r.checks.filter(c=>sent(c)&&(c.choice==='보류'||c.use!=='사업')).length;
        continue;
      }
      out.sales+=minor(r.sales,'KRW');
      out.spend=r.spend===null||out.spend===null?null:out.spend+minor(r.spend,'KRW');
      out.receiptCount+=r.count;out.personal+=r.personalCount;out.unsorted+=r.unknownCount;out.conflicts+=r.conflicts;
    }
  }
  out.sales=out.doubts?null:String(out.sales);out.spend=out.spend===null?null:String(out.spend);
  return out.salesCount||out.receiptCount||out.personal||out.conflicts||out.foreign||out.sales!=='0'||out.spend!=='0'?out:null;
}

/* 간이과세자의 7월. 낼 자료는 없지만, 잘못 골랐을 때 되돌릴 자리로 확인 줄 하나를 남긴다 */
function resting(today,kind){
  const season=kind==='simple'?vatSeason(today):null;
  return season?{key:season.key,kind,deadline:season.deadline,rest:true}:null;
}

const book=(run,m)=>run('snapshot',{...(m?{month:m}:{}),whole:true});
// 큰 장부의 신고 기간을 한숨에 읽으면 앱이 멎는다. 달마다 한 번씩 본체의 다른 일에 자리를 내준다.
// 그 사이에 장부나 결제 원장이 바뀌면(stamp) 앞뒤가 섞이므로 처음부터 다시 읽는다. 두 번 그러면 쉬지 않고 읽고, 그래도 바뀌면 섞인 금액을 주지 않고 읽지 못했다고 한다
const breathe=()=>new Promise(r=>setImmediate(r));
async function readToday(run,stamp=()=>0){
  for(let n=0;;n++){
    const at=stamp(),out=await readOnce(run,n<2);
    if(stamp()===at)return out;
    requireValue(n<2,'장부가 바뀌는 중이라 읽지 못했습니다. 잠시 뒤 다시 읽습니다.');
  }
}
async function readOnce(run,rest){
  const cur=book(run),today=cur.today,early=Number(today.slice(8))<=CLOSE_DAYS;
  const last=early?book(run,shift(month(today),-1)):null;
  const season=vatSeason(today,cur.taxKind);
  // 지출 원장을 읽지 못하면 쓴 돈이 든 줄은 세우지 않고, 읽지 못했다고 알린다
  const lost=b=>b?.flow?.source==='error';
  let broken=lost(cur)||lost(last);
  // 매출 폴더에 읽지 못한 파일이 있으면 어느 금액도 맞는지 알 수 없다. 무엇을 고쳐야 하는지만 알린다
  const files=cur.scan?.errors||[];
  if(files.length)return {ok:true,today,broken,unread:files.slice(0,NEXT_MAX).map(String),unreadCount:files.length,mark:markOf(cur),due:[],dueMore:0,receipts:null,ahead:null,close:null,vat:null};
  const all=dues(cur),months=[];
  if(!broken&&season)for(const m of season.months){if(rest)await breathe();months.push(book(run,m));}
  broken=broken||months.some(lost);
  return {ok:true,today,broken,due:all.slice(0,DUE_MAX),dueMore:Math.max(0,all.length-DUE_MAX),paid:paid(cur),owing:owing(cur),mark:markOf(cur),
    receipts:broken?null:(last&&receipts(last))||receipts(cur),ahead:broken?null:ahead(cur),close:broken||!last?null:closing(last),
    vat:broken?null:months.length?vatSum(season,months):resting(today,cur.taxKind)};
}

/* 잔금을 받았다고 적는다. 누를 때 본 금액과 기한이 지금 장부와 같을 때만 오늘 날짜의 입금 한 줄을 더한다 */
function received(run,{ref,amount,due},mine){
  const cur=book(run),d=dues(cur).find(x=>x.ref===ref);
  requireValue(d&&d.amount===amount&&d.due===due,'장부가 그 사이 바뀌었습니다. 다시 읽은 금액을 확인해 주세요.');
  requireValue(!d.doubt,d.doubt==='reopened'?'돌려준 돈이 있는 건입니다. 깎아 준 것인지 매출 관리에서 먼저 정해 주세요.':'같은 날 같은 금액의 거래가 겹쳐 있습니다. 매출 관리에서 먼저 확인해 주세요.');
  requireValue(!d.twice,'오늘 같은 금액의 입금이 이미 있습니다. 두 번 받은 것이 맞으면 매출 관리에서 적어 주세요.');
  let after,id='T'+randomUUID();
  if(d.deal){
    requireValue(d.deal.canReceive,'견적과 이어진 건이라 매출 관리의 「견적에서 수금까지」에서 먼저 확인해 주세요.');
    after=run('collectQuote',{confirmed:true,token:d.deal.token,date:cur.today,amount,fee:'0'});
    id='';
  }else{
    after=run('add',{entry:{id,ref,type:'입금',date:cur.today,dept:d.dept,currency:d.currency,amount}});
  }
  requireValue(after?.ok===true,'입금을 적지 못했습니다.');
  // 견적에 묶인 입금은 장부가 번호를 짓는다. 찾다가 실패해도 이미 적힌 것은 적힌 것이라 되돌리기만 주지 않는다
  if(!id)try{
    const was=new Set(cur.entries.map(e=>e.id));
    id=book(run).entries.find(e=>e.ref===ref&&e.type==='입금'&&e.date===cur.today&&!was.has(e.id))?.id||'';
  }catch{id='';}
  if(id)mine.add(id);
  return {undo:id?{do:'unreceive',id}:null};
}
/* 방금 여기서 적은 입금만 되돌린다(mine). 장부에 있던 다른 입금은 매출 관리에서만 취소한다 */
function unreceive(run,{id},mine){
  requireValue(typeof id==='string'&&mine.has(id),'되돌릴 입금을 찾지 못했습니다. 매출 관리에서 확인해 주세요.');
  run('void',{id});
  mine.delete(id);
  return {undo:null};
}
/* 영수증 한 장을 가른다. 되돌리기는 바뀐 표 하나를 찾아 다시 미분류로 둔다 */
function sort(run,{token,use,always,month:m}){
  requireValue(['사업','개인'].includes(use),'가게 일인지 개인 일인지 골라 주세요.');
  const cur=book(run,m),list=unsorted(cur),i=list.findIndex(r=>r.token===token);
  requireValue(i>=0,'영수증이 그 사이 바뀌었습니다. 다시 읽은 내용을 확인해 주세요.');
  const scope=always===true&&list[i].rule?'rule':'entry';
  const was=new Set(cur.flow.rows.flatMap(r=>r.checks.map(c=>c.token)));
  const after=run('classify',{month:m,token,scope,use});
  const moved=after.flow.rows.flatMap(r=>r.checks).find(c=>!was.has(c.token)&&c.date===list[i].date&&c.amount===list[i].amount&&c.use===use);
  return {undo:moved?{do:'unsort',month:m,token:moved.token,scope}:null};
}
function unsort(run,{month:m,token,scope}){
  run('classify',{month:m,token,scope,use:'미분류'});
  return {undo:null};
}
/* 간이과세자인지 적는다. 부가세 줄이 1월에 한 번만, 지난해 열두 달로 선다 */
function taxKind(run,{kind}){
  const was=book(run).taxKind||'';
  run('taxKind',{kind});
  return {undo:{do:'taxKind',kind:was}};
}
/* 신고 기간의 장부와 영수증을 두 파일로 묶는다. 개인으로 정한 결제와 대조에서 뺀 것은 넣지 않는다 */
const RENAME_TRIES=4,RENAME_WAIT_MS=150;
const quote=v=>{const s=String(v??'');return '"'+(/^[\s]*[=+@-]/.test(s)&&!/^-?\d+(?:\.\d+)?$/.test(s)?"'"+s:s).replaceAll('"','""')+'"';};
async function packVat(run,root,{key}){
  const now=book(run),season=vatSeason(now.today,now.taxKind);
  requireValue(season&&season.key===key,'신고 기간이 바뀌었습니다. 오늘 목록을 다시 읽어 주세요.');
  const books=season.months.map(m=>book(run,m));
  requireValue(books.every(b=>b.flow?.source!=='error')&&!books[0].scan.errors.length,'읽지 못한 자료가 있어 묶지 않았습니다. 매출 관리에서 먼저 확인해 주세요.');
  const entries=books.flatMap(b=>b.entries).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const rows=books.flatMap(b=>b.flow.rows.flatMap(r=>r.checks.filter(sent).map(c=>({...c,currency:r.currency}))))
    .sort((a,b)=>a.date.localeCompare(b.date));
  const half=key.endsWith('Y')?'한해':key.endsWith('H2')?'하반기':'상반기',name=`부가세_${key.slice(0,4)}_${half}`;
  let dir=path.join(root,'내보내기',name);
  for(let n=2;fs.existsSync(dir);n++)dir=path.join(root,'내보내기',`${name}_${n}`);
  const files=[`매출과 지출_${key.slice(0,4)}_${half}.csv`,`영수증_${key.slice(0,4)}_${half}.csv`];
  const cells=[['날짜','결제한 곳','종류','통화','금액','가게 일'],...rows.map(c=>[c.date,service(c),c.kind,c.currency,c.amount,
    c.choice==='보류'?'겹쳐 보임, 확인 필요':c.use==='사업'?'예':'확인 필요'])];
  // 하나만 쓰다 만 폴더를 다 된 자료로 보지 않게, 곁에서 둘 다 쓴 뒤 이름을 바꾼다
  const making=path.join(root,'내보내기','.만드는중_'+randomUUID());
  fs.mkdirSync(making,{recursive:true,mode:0o700});
  try{
    fs.writeFileSync(path.join(making,files[0]),exportText(entries),{flag:'wx',mode:0o600});
    fs.writeFileSync(path.join(making,files[1]),'\uFEFF'+cells.map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n',{flag:'wx',mode:0o600});
    // Windows에서는 방금 쓴 파일을 백신이나 색인이 잠깐 쥐고 있으면 이름 바꾸기가 거절된다. 짧게 몇 번 다시 한다
    for(let i=0;;i++){
      try{fs.renameSync(making,dir);break;}
      catch(e){if(i>=RENAME_TRIES||!['EPERM','EACCES','EBUSY'].includes(e?.code))throw e;await new Promise(r=>setTimeout(r,RENAME_WAIT_MS*(i+1)));}
    }
  }catch(e){
    try{fs.rmSync(making,{recursive:true,force:true});}catch{}
    throw e;
  }
  return {folder:dir,files,count:{entries:entries.length,receipts:rows.length}};
}

const ACTS=Object.freeze({received,unreceive,sort,unsort,taxKind});
module.exports={readToday,ACTS,packVat,vatSeason};
