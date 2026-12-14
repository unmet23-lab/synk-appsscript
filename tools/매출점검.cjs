'use strict';
// Only the private company runner knows the organization's departments and directories.
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {minor}=require('../desktop/src/revenue-flow.cjs');
const {runLedger,Problem,safeRoot,readExpenses}=require('../desktop/src/revenue-ledger.cjs');
const {day}=require('../desktop/src/revenue-domain.cjs');
const departments=['STUDIOS','PULSE','LIFE','PRODUCTS','LABS','ACADEMY'];
function money(v){return v.replace(/\d+(?=\.|$)/,n=>n.replace(/\B(?=(\d{3})+(?!\d))/g,','));}
function line(s) {
  return (s.dept?s.dept+'  ':'')+s.currency+'  매출 '+money(s.sales)+'  순입금 '+money(s.net)+
    '  미수 '+money(s.outstanding)+'  연체 '+money(s.overdue)+'  비용 '+money(s.expenses)+'  수수료 '+money(s.fees)+'  직접 비용만 반영한 매출 차액 '+money(s.balance);
}
// 영수증등록.py validates completed charges/refunds before inserting. The final
// receipt row has no status field. Pending evidence is in a different table.
function receipts(root,today){
  const file=path.resolve(root,'..','근거','영수증등록.sqlite');
  const rows=readExpenses(file,undefined,db=>{
    const out=[];
    let scanned=0;
    for(const {id,row} of db.prepare('SELECT id,row FROM receipt LIMIT 100001').iterate()){
      if(++scanned>100000||typeof row!=='string'||row.length>65536)throw new Error();
      const r=JSON.parse(row);
      if(/^\d{4}-\d\d-\d\d$/.test(r.거래일) && r.거래일>today && Number.isFinite(Date.parse(r.거래일)) &&
        new Date(r.거래일).toISOString().slice(0,10)===r.거래일)continue;
      if(!['청구','환불'].includes(r.종류))throw new Error();
      const amount=minor(r.금액,r.통화);
      if(amount<=0n)throw new Error();
      out.push({id,date:r.거래일,currency:r.통화,amount,refund:r.종류==='환불'});
    }
    return out;
  });
  if(!rows)throw new Error();
  return rows;
}

function overview(flow){
  const lines=['','이번 달에 남은 돈    '+flow.month];
  if(flow.source==='error')return lines.concat('등록된 영수증 원장을 읽을 수 없어 차액을 표시하지 않습니다. '+flow.reason,'');
  if(!flow.rows.length)lines.push('이 달에 등록된 매출 거래나 영수증이 없습니다.');
  for(const r of flow.rows){
    const status=r.provisional?'  잠정':'';
    lines.push(r.currency+status+(r.hasSales?'':'  이 달의 매출 기록이 없습니다. 등록된 거래만 계산했습니다.'));
    if(r.conflicts){
      lines.push('  중복 여부를 확인할 거래가 '+r.conflicts+'건 있어 차액을 보류했습니다.');
    }else{
      lines.push('  입금 기준  '+money(r.cashLeft)+'     매출 기준  '+money(r.salesLeft),
        '  순입금 '+money(r.net)+'  순매출 '+money(r.sales)+'  수수료 '+money(r.fees)+'  순지출 '+money(r.spend),
        '  순지출 내역    직접 비용 '+money(r.manual)+'  영수증 결제 '+money(r.paid)+'  비용 환불 '+money(r.refunds)+'  (반영한 영수증 '+r.count+'건)');
    }
    if(r.checks.some(c=>c.choice!=='반영'))lines.push('  아래 영수증 대조에서 보류하거나 제외한 내역을 확인하세요.');
  }
  return lines.concat('입금 기준은 순입금에서 순지출을 뺀 금액입니다. 매출 기준은 순매출에서 수수료와 순지출을 뺀 금액입니다.',
    '등록된 내역만 반영하므로 계좌 잔액이나 세무상 순이익과 다를 수 있습니다. 카드 명세와 결제 예정액은 더하지 않습니다.',
    '영수증에 없는 비용만 직접 적고, 나눠 결제하거나 다른 달에 기록한 중복은 직접 확인하세요.','');
}
function receiptList(flow){
  const checks=flow.rows.flatMap(r=>r.checks.map(c=>({...c,currency:r.currency})));
  if(!checks.length)return [];
  return ['','영수증 대조    '+flow.month,
    '월말 합산이나 다른 달에 이미 낸 수수료도 확인하세요. 같은 지출은 한 번만 반영합니다.',
    '원본을 대조한 뒤 --월 '+flow.month+' --대조 확인키 반영 또는 제외 또는 보류로 표시하세요.',
    ...checks.map((c,i)=>(i+1)+'. '+c.date+'  '+c.kind+' '+c.currency+' '+money(c.amount)+'  '+c.reason+'  '+c.choice+'  확인 키 '+c.key)];
}
function writeReport(dir,body){
  const file=path.join(dir,'매출 현황.txt');
  const tmp=path.join(dir,randomUUID()+'.tmp');
  const st=fs.lstatSync(file,{throwIfNoEntry:false});
  if(st && (!st.isFile()||st.isSymbolicLink()||st.nlink!==1))throw new Problem('보고서 저장 위치를 확인하세요.');
  fs.writeFileSync(tmp,body,{flag:'wx',mode:0o600});
  fs.renameSync(tmp,file);
}
function checkCompany(root,now=new Date(),options={}){
  safeRoot(root);
  const month=options.month||day(now).slice(0,7);
  if(options.cancel)runLedger(root,'void',{id:options.cancel,month},now,departments);
  const result=runLedger(root,options.resolve?'resolve':options.export?'export':'scan',
    {month,...options.resolve},now,departments,undefined,today=>receipts(root,today));
  const {issues,totals,scan}=result;
  const errors=scan.errors.length;
  const lines=[
    'SYNK 매출과 입금    '+month+'    점검 '+day(now)+' '+now.toTimeString().slice(0,5),
    ...overview(result.flow),
    issues.length||errors||result.flow.source!=='ready'||result.flow.rows.some(r=>r.conflicts)?'확인이 필요한 잠정 집계입니다.':'입력한 거래를 기준으로 집계했습니다.',
    options.resolve?'대조 결과를 저장했습니다. 파일 오류와 등록 건수는 직전 점검 기준입니다.':'이번 점검에서 '+scan.added+'건을 새로 등록했습니다. 파일 오류 '+errors+'건, 확인할 거래 '+issues.length+'건입니다.',
    ...scan.errors,...issues.map(x=>x.ref+'  '+x.message),'',
    '매출 장부 전체 (영수증 제외)',...totals.map(line),
    ...(!result.totalEntries?['선택한 달에 매출 장부에 등록한 거래가 없습니다. 매출이 0원이라는 뜻은 아닙니다.']:[]),
    ...totals.map(s=>s.currency+'  계약 '+money(s.contract)+'  입금 원금 '+money(s.received)+'  환불 '+money(s.refunds)+'  반환 '+money(s.returned)+'  감액 '+money(s.credit)),
    '','부서별 현황 (영수증 제외)',...result.departments.map(line),
    '','미수와 연체는 오늘까지 전체 기간 기준입니다. 순입금은 받은 원금에서 환불과 반환, 수수료를 뺀 금액입니다.',
    '부서별 표에는 부서를 알 수 없는 영수증을 배분하지 않습니다.',
    '전용 입력 폴더의 매출양식.csv를 복사하고 거래번호와 관리번호를 유지하세요.',
    '부서 코드  '+departments.join(', '),
    '계약, 매출, 입금, 환불, 감액, 반환, 비용을 구분하세요. 매출에만 기한을 적고 입금에만 차감 수수료를 적습니다.',
    '등록한 원본은 그대로 두세요. 오입력은 거래번호로 취소한 뒤 새 번호로 정정합니다.',...receiptList(result.flow)
  ];
  const report=lines.join('\r\n')+'\r\n';
  writeReport(root,report);
  return {...result,report};
}
function parseOptions(args){
  const options={},seen=new Set();
  for(let i=0;i<args.length;i++){
    const flag=args[i];
    if(seen.has(flag))throw new Problem('각 옵션은 한 번만 지정해 주세요.');
    seen.add(flag);
    if(flag==='--취소'&&args[i+1])options.cancel=args[++i];
    else if(flag==='--월'&&args[i+1])options.month=args[++i];
    else if(flag==='--대조'&&args[i+1]&&args[i+2])options.resolve={key:args[++i],choice:args[++i]};
    else if(flag==='--내보내기')options.export=true;
    else throw new Problem('지원 옵션은 --취소 거래번호, --월 YYYY-MM, --내보내기, --대조 확인키 반영 또는 제외 또는 보류입니다.');
  }
  if(options.resolve && (options.cancel||options.export||!options.month))throw new Problem('대조할 월과 대상만 지정하세요.');
  if(options.cancel && options.export)throw new Problem('취소와 내보내기는 따로 실행해 주세요.');
  return options;
}
function cli(args){
  const root=path.join(os.homedir(),'Documents','SYNK-보관함','돈장부','매출');
  const options=parseOptions(args);
  const result=checkCompany(root,new Date(),options);
  // Keep raw labels, filenames, IDs and line items out of terminal logs.
  const flow={source:result.flow.source,reason:result.flow.reason,rows:result.flow.rows.map(({checks,...row})=>row)};
  console.log(JSON.stringify({month:result.month,flow,newRows:options.resolve?0:result.scan.added,rows:result.totalEntries,
    errors:result.scan.errors.length,alerts:result.issues.length,totals:result.totals,exported:!!result.exported,cancelled:!!options.cancel}));
}
if(require.main===module){
  try{cli(process.argv.slice(2));}
  catch(e){console.error(e instanceof Problem?e.message:'매출 점검에 실패했습니다. 기존 보고서의 점검 시각을 확인하세요.');process.exitCode=1;}
}
module.exports={checkCompany,parseOptions};
