'use strict';
// Only the private company runner knows the organization's departments and directories.
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {runLedger,Problem,safeRoot}=require('../desktop/src/revenue-ledger.cjs');
const {day}=require('../desktop/src/revenue-domain.cjs');
const departments=['STUDIOS','PULSE','LIFE','PRODUCTS','LABS','ACADEMY'];
function money(v){return v.replace(/\d+(?=\.|$)/,n=>n.replace(/\B(?=(\d{3})+(?!\d))/g,','));}
function line(s) {
  return (s.dept?s.dept+'  ':'')+s.currency+'  매출 '+money(s.sales)+'  순입금 '+money(s.net)+
    '  미수 '+money(s.outstanding)+'  연체 '+money(s.overdue)+'  비용 '+money(s.expenses)+'  수수료 '+money(s.fees)+'  참고 차액 '+money(s.balance);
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
  const result=runLedger(root,options.export?'export':'scan',{month},now,departments);
  const {issues,totals,scan}=result;
  const errors=scan.errors.length;
  const lines=[
    'SYNK 매출과 입금    '+month+'    점검 '+day(now)+' '+now.toTimeString().slice(0,5),
    issues.length||errors?'확인이 필요한 잠정 집계입니다.':'입력한 거래를 기준으로 집계했습니다.',
    '이번 점검에서 '+scan.added+'건을 새로 등록했습니다. 파일 오류 '+errors+'건, 확인할 거래 '+issues.length+'건입니다.',
    ...scan.errors,...issues.map(x=>x.ref+'  '+x.message),'',
    '회사 전체',...totals.map(line),
    ...(!result.totalEntries?['선택한 달에 등록한 거래가 없습니다. 매출이 0원이라는 뜻은 아닙니다.']:[]),
    ...totals.map(s=>s.currency+'  계약 '+money(s.contract)+'  입금 원금 '+money(s.received)+'  환불 '+money(s.refunds)+'  반환 '+money(s.returned)+'  감액 '+money(s.credit)),
    '','부서별 현황',...result.departments.map(line),
    '','미수와 연체는 오늘까지 전체 기간 기준입니다. 순입금은 받은 원금에서 환불과 반환, 수수료를 뺀 금액입니다.',
    '참고 차액은 매출에서 등록한 비용과 수수료를 뺀 값입니다. 기존 카드 내역은 자동 합산하지 않습니다.',
    '전용 입력 폴더의 매출양식.csv를 복사하고 거래번호와 관리번호를 유지하세요.',
    '부서 코드  '+departments.join(', '),
    '계약, 매출, 입금, 환불, 감액, 반환, 비용을 구분하세요. 매출에만 기한을 적고 입금에만 차감 수수료를 적습니다.',
    '등록한 원본은 그대로 두세요. 오입력은 거래번호로 취소한 뒤 새 번호로 정정합니다.'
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
    else if(flag==='--내보내기')options.export=true;
    else throw new Problem('지원 옵션은 --취소 거래번호, --월 YYYY-MM, --내보내기 입니다.');
  }
  if(options.cancel && options.export)throw new Problem('취소와 내보내기는 따로 실행해 주세요.');
  return options;
}
function cli(args){
  const root=path.join(os.homedir(),'Documents','SYNK-보관함','돈장부','매출');
  const options=parseOptions(args);
  const result=checkCompany(root,new Date(),options);
  // Keep raw labels, filenames, IDs and line items out of terminal logs.
  console.log(JSON.stringify({month:result.month,newRows:result.scan.added,rows:result.totalEntries,
    errors:result.scan.errors.length,alerts:result.issues.length,totals:result.totals,exported:!!result.exported,cancelled:!!options.cancel}));
}
if(require.main===module){
  try{cli(process.argv.slice(2));}
  catch(e){console.error(e instanceof Problem?e.message:'매출 점검에 실패했습니다. 기존 보고서의 점검 시각을 확인하세요.');process.exitCode=1;}
}
module.exports={checkCompany,parseOptions};
