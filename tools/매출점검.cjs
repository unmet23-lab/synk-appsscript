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
      const merchant=typeof r.가맹점명==='string'?r.가맹점명.trim().normalize('NFC'):'';
      const service=typeof r.서비스==='string'?r.서비스.trim().normalize('NFC'):'';
      out.push({id,date:r.거래일,currency:r.통화,amount,refund:r.종류==='환불',vendor:merchant?[merchant,service]:null});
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
    if(r.unknownCount)lines.push('  미분류 '+r.unknownCount+'건을 사업비에 잠정 포함했습니다.');
    if(r.personalCount||r.personalHeld)lines.push('  사업비에서 분리한 개인 순지출  '+
      (r.personal===null?'개인 영수증 대조 전까지 보류':money(r.personal)+'  ('+r.personalCount+'건)'));
    if(r.checks.some(c=>c.choice!=='반영'))lines.push('  아래 영수증 대조에서 보류하거나 제외한 내역을 확인하세요.');
  }
  return lines.concat('입금 기준은 순입금에서 순지출을 뺀 금액입니다. 매출 기준은 순매출에서 수수료와 순지출을 뺀 금액입니다.',
    '등록된 내역만 반영하므로 계좌 잔액이나 세무상 순이익과 다를 수 있습니다. 카드 명세와 결제 예정액은 더하지 않습니다.',
    '영수증에 없는 비용만 직접 적고, 나눠 결제하거나 다른 달에 기록한 중복은 직접 확인하세요.','');
}
function managementLines({month,previousMonth,today,comparisons,forecast,reason}){
  const show=n=>n==null?'확인 필요':money(n);
  const labels={sales:'순매출',net:'순입금',spend:'순지출',fees:'수수료',cashLeft:'입금 기준 차액',salesLeft:'매출 기준 차액'};
  const period=m=>m+(m===today.slice(0,7)?' 오늘까지':m>today.slice(0,7)?' 시작 전':' 전체');
  const out=['','월별 경영 보고서    '+period(month)+' / '+period(previousMonth)+' / 전월 대비 증감'];
  if(reason)out.push(reason);
  else if(!comparisons.length)out.push('비교할 거래 자료를 확인하세요.');
  for(const row of comparisons){
    out.push(row.currency+(row.provisional?'  잠정':''));
    for(const [key,label] of Object.entries(labels)){
      const cell=o=>o?show(o[key]):'자료 없음';
      out.push('  '+label+'  '+cell(row.current)+' / '+cell(row.previous)+' / '+(row.delta?show(row.delta[key]):'비교 보류'));
    }
    out.push('  '+(row.reason||row.driver));
  }
  out.push('','다음 달 전망    '+forecast.month+'    오늘 기준',
    '기한이 다음 달인 미수금에서 등록한 예정 지출을 뺍니다. 기초 잔액과 연체금은 더하지 않습니다.');
  if(forecast.reason)out.push(forecast.reason);
  if(!forecast.rows.length)out.push('등록된 전망 자료가 없습니다.');
  for(const r of forecast.rows){
    out.push(r.currency+'  미수 입금 '+show(r.incoming)+' ('+r.receivableCount+'건)  예정 사업 지출 '+show(r.outgoing)+
      ' ('+r.planCount+'건)  예상 순증감 '+show(r.change));
    if(r.reason)out.push('  '+r.reason);
    else if(!r.planCount||!r.receivableCount)out.push('  '+(r.planCount?'지출':'입금')+'만 등록된 전망입니다.');
  }
  out.push('일정은 실제 지출과 별개입니다. --예정 일정번호 날짜 통화 금액으로 등록하고 선결제하거나 취소한 건은 --예정취소 취소키로 지우세요.');
  for(const p of forecast.plans)out.push('  '+p.id+'  '+p.date+'  '+p.currency+' '+money(p.amount)+'  취소 키 '+p.token);
  return out.concat('');
}
function receiptList(flow){
  const checks=flow.rows.flatMap(r=>r.checks.map(c=>({...c,currency:r.currency})));
  if(!checks.length)return [];
  return ['','영수증 대조    '+flow.month,
    '월말 합산이나 다른 달에 이미 낸 수수료도 확인하세요. 같은 지출은 한 번만 반영합니다.',
    '원본을 대조한 뒤 --월 '+flow.month+' --대조 확인키 반영 또는 제외 또는 보류로 표시하세요.',
    '용도는 --월 '+flow.month+' --분류 분류키 한건 사업 또는 개인으로 지정합니다. 한건 대신 결제처를 쓰면 같은 코드의 과거와 이후 결제 및 환불 전체에 적용합니다.',
    '사업 또는 개인 대신 미분류를 쓰면 지정을 해제합니다. 한 건의 지정이 결제처 규칙보다 우선합니다.',
    ...checks.map((c,i)=>(i+1)+'. '+c.date+'  '+c.kind+' '+c.currency+' '+money(c.amount)+'  '+c.reason+'  '+c.choice+'  확인 키 '+c.key+
      '\r\n   '+c.use+'  '+(c.source==='entry'?'한 건 지정  ':'')+(c.tag?'결제처 '+c.tag+'  규칙 '+c.rule:'한 건만 지정 가능')+'  분류 키 '+c.token)];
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
  const action=options.change?.action??(options.resolve?'resolve':options.export?'export':'scan');
  const result=runLedger(root,action,
    {month,...options.resolve,...options.change?.input},now,departments,undefined,today=>receipts(root,today));
  const {issues,totals,scan}=result;
  const errors=scan.errors.length;
  const lines=[
    'SYNK 매출과 입금    '+month+'    점검 '+day(now)+' '+now.toTimeString().slice(0,5),
    ...overview(result.flow),...managementLines(result.management),
    issues.length||errors||result.flow.source!=='ready'||result.flow.rows.some(r=>r.provisional||r.personalHeld)?'확인이 필요한 잠정 집계입니다.':'입력한 거래를 기준으로 집계했습니다.',
    options.change?'요청을 저장했습니다. 파일 오류와 등록 건수는 직전 점검 기준입니다.':options.resolve?'대조 결과를 저장했습니다. 파일 오류와 등록 건수는 직전 점검 기준입니다.':'이번 점검에서 '+scan.added+'건을 새로 등록했습니다. 파일 오류 '+errors+'건, 확인할 거래 '+issues.length+'건입니다.',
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
    else if(!options.change&&flag==='--분류'&&args[i+3]){
      const token=args[++i],scope=args[++i],use=args[++i];
      if(!['한건','결제처'].includes(scope))throw new Problem('한건 또는 결제처를 지정하세요.');
      options.change={action:'classify',input:{token,scope:scope==='한건'?'entry':'rule',use}};
    }else if(!options.change&&flag==='--예정'&&args[i+4]){
      options.change={action:'plan',input:{id:args[++i],date:args[++i],currency:args[++i],amount:args[++i]}};
    }else if(!options.change&&flag==='--예정취소'&&args[i+1]){
      options.change={action:'unplan',input:{token:args[++i]}};
    }
    else throw new Problem('지원 옵션은 --분류 분류키 범위 용도, --예정 일정번호 날짜 통화 금액, --예정취소 취소키, --취소 거래번호, --월 YYYY-MM, --내보내기, --대조 확인키 반영 또는 제외 또는 보류입니다.');
  }
  if(options.change&&(options.resolve||options.export||options.cancel||(options.change.action==='classify'&&!options.month)))
    throw new Problem('변경 명령을 한 번에 하나만 실행하고 분류할 때는 월을 지정하세요.');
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
  const {forecast,comparisons}=result.management;
  console.log(JSON.stringify({month:result.month,flow,comparisons,forecast:{month:forecast.month,rows:forecast.rows,reason:forecast.reason},newRows:options.resolve||options.change?0:result.scan.added,rows:result.totalEntries,
    errors:result.scan.errors.length,alerts:result.issues.length,totals:result.totals,exported:!!result.exported,cancelled:!!options.cancel}));
}
if(require.main===module){
  try{cli(process.argv.slice(2));}
  catch(e){console.error(e instanceof Problem?e.message:'매출 점검에 실패했습니다. 기존 보고서의 점검 시각을 확인하세요.');process.exitCode=1;}
}
module.exports={checkCompany,parseOptions};
