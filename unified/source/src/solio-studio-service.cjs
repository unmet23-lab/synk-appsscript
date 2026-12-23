'use strict';
const flow=require('./solio-studio-flow.cjs');
const orders=require('./solio-studio-orders.cjs');
const {training}=require('./solio-studio-lessons.cjs');
const {production,schemas,guide}=require('./solio-studio-production.cjs');
const {insights,campaigns}=require('./solio-studio-insights.cjs');
const {readCapture}=require('./solio-ops-shop-ocr.cjs');
const {makeLink}=require('./solio-studio-confirm.cjs');
const {error}=require('./solio-ops-files.cjs');
const ledger=require('./solio-daily-ledger.cjs');
const setup=require('./solio-daily-setup.cjs');
const growth=require('./solio-daily-growth.cjs');
const modules={ledger,setup,finance:require('./solio-daily-finance.cjs'),routine:require('./solio-daily-routine.cjs'),
  mobile:require('./solio-daily-mobile.cjs')};

const {key:scope}=require('./solio-daily-backup.cjs');
function state(doc){
  const source=doc.studio??{version:1,shops:{},lessons:[]};
  if(!source.shops||typeof source.shops!=='object'||Array.isArray(source.shops))
    throw error('BROKEN','주문 자료를 확인해 주세요.');
  const shop=flow.unpack(source.shops[scope(doc)]??{orders:[],rules:[]},source.version);
  const data={version:source.version,lessons:source.lessons,folder:source.folder,orders:shop.orders,rules:shop.rules,daily:shop.daily??{}};
  if(typeof data.daily!=='object'||Array.isArray(data.daily))throw error('BROKEN','가게 운영 자료를 확인하세요.');
  if(!([1,2,3].includes(data.version)||data.version===4&&source.format==='delivery-v1')||!['orders','lessons','rules'].every(k=>Array.isArray(data[k])&&
    data[k].every(v=>v&&typeof v==='object'&&!Array.isArray(v))))
    throw error('BROKEN','주문 도우미 자료를 확인해 주세요.');
  return data;
}
function attach(ctx,doc,cards){
  const data=state(doc);
  const confirmed=data.orders.filter(o=>o.confirmed);
  ctx.canon={...ctx.canon};
  setup.enrich(ctx,data);
  ctx.studioBooked=flow.schedule(data).filter(o=>o.confirmed).concat(ctx.dailyBookings||[]);
  if(!doc.folder)return;
  cards.push(...campaigns(ctx,confirmed));
  if(data.lessons.length&&data.folder===doc.folder.stamp){
    try{cards.push(...training(ctx,data.lessons).cards);}
    catch{cards.push({id:'lesson-review',kind:'work',blocked:true,title:'반복 업무를 다시 확인하세요',detail:'표의 열과 값이 이전과 같은지 확인하세요.'});}
  }
}
function ensure(value,message){if(!value)throw Error(message);}
async function handle({current,doc,payload,now,guard,verify,save,savePlan,exportMobile,pair,backup}){
  const {cmd,value={}}=payload;
  const ctx=current.ctx,data=structuredClone(state(doc));
  const linked=!!doc.folder&&(!data.lessons.length||data.folder===doc.folder.stamp);
  const result={};
  let changed=false;
  try{
    ensure(!current.unavailable,'업무 폴더를 다시 연결하고 자료를 확인하세요.');
    if(cmd==='pair'){
      const net=require('./solio-daily-pair.cjs');
      if(value.op==='addresses')return {addresses:net.addresses()};
      ensure(value.op==='start'&&pair,'연결 조건을 확인하세요.');
      const order=data.orders.find(o=>o.id===value.id&&o.version===value.version);
      await verify();guard();
      return await pair.start({address:value.address,approved:value.approved,order,guard,revision:current.data.revision});
    }
    if(cmd==='capture'){
      const text=await readCapture(value.image,ctx.signal);
      guard();
      ensure(text,'사진에서 글을 읽지 못했습니다. Windows 한국어 인식 기능을 확인하거나 문의를 직접 붙여 넣으세요.');
      return {text};
    }
    if(cmd==='parse'){
      const previous=value.id&&data.orders.find(o=>o.id===value.id&&o.version===value.version);
      ensure(!value.id||previous,'최신 주문을 다시 확인하세요.');
      return orders.parse(ctx,value.text,previous);
    }
    if(cmd==='preview')return orders.preview(ctx,data,value);
    if(cmd==='daily'){
      ensure((value.section==='growth'||Object.hasOwn(modules,value.section))&&typeof value.section==='string'&&
        typeof value.input?.op==='string','업무와 요청을 확인하세요.');
      if(value.section==='ledger'&&['backups','backupNow','restore'].includes(value.input.op)){
        ensure(backup,'이 환경에서는 백업을 열 수 없습니다.');
        await verify();guard();
        if(value.input.op==='backups')return {snapshots:await backup.list(doc)};
        if(value.input.op==='backupNow'){
          await backup.save(doc,'직접 저장');
          return {message:'이 기기에 백업을 저장했습니다.'};
        }
        const recovered=await backup.restore(doc,value.input);
        Object.assign(data,recovered,{extended:true});
        changed=true;
        result.message='주문 장부를 복원했습니다. 이전 회신 대기 링크는 새로 발급하세요.';
      }else{
      if(value.section==='ledger'&&value.input.op==='monthEnd')return require('./solio-daily-fulfillment.cjs').monthEnd(data,value.input);
      if(value.section==='finance'&&value.input.op==='scenario')return modules.finance.scenario(value.input);
      if(value.section==='growth'&&['statement','delay'].includes(value.input.op)){
        const advice=require('./solio-daily-advisor.cjs');
        return value.input.op==='statement'?advice.statement(data,value.input):advice.delay(ctx,data,value.input);
      }
      if(value.section==='growth'&&value.input.op==='slots')return growth.slots(ctx,data,value.input.count);
      const live=value.section==='mobile'&&value.input.ref;
      if(live)ensure(pair,'휴대폰을 다시 연결해 주세요.');
      const ticket=live?pair.match(value.input,current.data.revision):undefined;
      Object.assign(result,(value.section==='growth'?growth:modules[value.section]).modify(ctx,data,value.input,now,ticket));
      if(['setup','mobile'].includes(value.section)&&value.input.op==='preview')return result;
      changed=true;
      }
    }else if(cmd==='train'){
      ensure(linked||value.op==='delete','가르치기를 시작한 사업 자료 폴더를 연결하세요.');
      const next=training(linked?ctx:{today:ctx.today,tables:{}},data.lessons,value);
      if(next.changed){
        data.lessons=next.lessons;
        if(linked)data.folder=doc.folder.stamp;
        changed=true;
      }
      result.training=linked||!next.lessons.length&&doc.folder?next.view:{...next.view,detached:true};
    }else if(cmd==='plan'){
      const option=insights(ctx).options.find(o=>o.id===value.id);
      const plan=current.plan;
      ensure(savePlan&&plan?.ok&&plan.sessionStamp&&option&&value.approved===true&&
        value.before===option.before&&value.after===option.after,'사업계획서가 달라졌습니다. 다시 확인하세요.');
      await verify();guard();
      const answer=await savePlan({canon:{audience:{[option.key]:option.after}},expectedVersion:plan.canon.version,sessionStamp:plan.sessionStamp});
      guard();
      ensure(answer?.ok,'사업계획서를 저장할 수 없습니다. 다시 열어 내용을 확인하세요.');
      result.message='선택한 변경을 사업계획서에 저장했습니다.';
    }else if(cmd==='link'){
      const base=data.orders.find(o=>o.id===value.id),order=base?.pending??base;
      ensure(order?.version===value.version,'최신 판을 확인하세요.');
      ensure(order&&!order.cancelled&&!order.confirmed&&!order.change&&order.expires>now,'최신 조건으로 링크를 다시 발급하세요.');
      const check=orders.availability(ctx,flow.schedule(data),order);
      ensure(!check.reason,check.reason);
      ensure((check.leadMinutes||0)<=(order.leadMinutes||0),'준비시간이 늘었습니다. 새 견적을 발급하세요.');
      return {link:makeLink(order)};
    }else if(['issue','rule','check','accept','remove'].includes(cmd)){
      const change=flow.amendment(orders,ctx,data,cmd,value,now);
      if(change)Object.assign(result,change);
      else{
      ledger.before(data,cmd,value);
      const source=cmd==='issue'&&value.id?data.orders.find(o=>o.id===value.id)?.source:undefined;
      Object.assign(result,orders.modify(ctx,data,cmd,value,now));
      ledger.after(data,cmd,{...value,source:source??value.source},now);
      if((cmd==='remove'||cmd==='issue')&&data.daily.mobile&&value.id)delete data.daily.mobile[value.id];
      }
      if(cmd==='check')return result;
      changed=true;
    }else ensure(cmd==='open','알 수 없는 요청입니다.');
    if(changed){
      const {lessons,folder,orders:records,rules}=data;
      const shops={...doc.studio?.shops};
      if(records.length||rules.length||Object.keys(data.daily).length)shops[scope(doc)]=flow.pack(data);
      else delete shops[scope(doc)];
      const extended=data.extended||doc.studio?.version===4;
      const next={...(extended?{format:'delivery-v1'}:{}),version:extended?4:doc.studio?.version===3||records.some(o=>o.serial||o.lines)||Object.values(data.daily.records||{}).some(r=>r.plan||r.rework||r.expense?.consult!=null)||Object.values(shops).some(s=>s?.packed)?3:2,lessons,folder,shops};
      ensure(Buffer.byteLength(JSON.stringify(next))<=220*1024,'주문과 업무 저장 한도 220KB를 넘습니다. 보관함의 주문, 고객 메모, 반복 업무나 지난 입금 내역을 정리하세요.');
      if(result.mobileHtml!==undefined){
        ensure(cmd==='daily'&&value.section==='mobile'&&typeof exportMobile==='function','휴대폰 파일 저장을 지원하지 않습니다.');
        const html=result.mobileHtml;
        delete result.mobileHtml;
        await verify();guard();
        result.exportPath=await exportMobile(html);
      }
      await verify();guard();
      if(backup){
        const restoring=value.input?.op==='restore';
        if(restoring)view(ctx,{...doc,studio:next},now);
        const before=doc.studio?.shops[scope(doc)];
        if(restoring||before&&JSON.stringify(before)!==JSON.stringify(shops[scope(doc)])){
          try{await backup.save(doc,restoring?'복원 직전':'변경 직전',restoring?value.input.snapshot:undefined);}
          catch(e){
            guard();
            if(restoring)throw e;
            result.message=[result.message,'이번 변경은 장부에만 저장했습니다. 자동 백업에 실패했으니 백업 내역과 저장 공간을 확인하세요.'].filter(Boolean).join(' ');
          }
          await verify();guard();
        }
      }
      const previous=doc.studio;
      doc.studio=next;
      try{await save();}catch(e){if(previous)doc.studio=previous;else delete doc.studio;throw e;}
    }
    return result;
  }catch(e){
    if(result.exportPath&&!e.ops)throw error('VALUE','요청 기록을 저장하지 못했습니다. 방금 만든 휴대폰 파일은 사용하지 말고 다시 내보내세요.');
    if(e.ops)throw e;
    throw error('VALUE',e instanceof Error&&/^[가-힣]/.test(e.message)&&e.message.length<180?e.message:'입력값과 연결 상태를 다시 확인하세요.');
  }
}
function view(ctx,doc,now=Date.now()){
  const data=state(doc);
  const reports=production(ctx,data.orders.filter(o=>o.confirmed).map(o=>{
    const r=ledger.record(data,o);
    return r.delivered?{...o,amount:r.net??o.amount,stage:'picked'}:{...o,amount:r.net??o.amount,remaining:require('./solio-daily-fulfillment.cjs').remaining(o,r)};
  }),undefined,data);
  const {report,options}=insights(ctx);
  let lesson=null,notice='';
  if(data.lessons.length&&data.folder!==doc.folder?.stamp)lesson={...training({today:ctx.today,tables:{}},data.lessons).view,detached:true};
  else if(!doc.folder)notice='사업 점검에서 업무 폴더를 연결하세요.';
  else try{lesson=training(ctx,data.lessons).view;}catch{notice='업무 폴더의 표 이름과 열을 확인하세요.';}
  const daily=Object.fromEntries(Object.entries(modules).map(([k,m])=>[k,m.view(ctx,data,now)]));
  daily.ledger.usage=require('./solio-daily-backup.cjs').usage(doc);
  daily.growth=growth.view(ctx,data,daily);
  daily.brief=ledger.briefing(daily);
  const people=daily.growth.people;
  const due=people.filter(c=>c.next&&c.next<=ctx.today);
  if(due.length)daily.brief.push({text:'재주문 예상일이 된 고객 '+due.length+'명',label:'고객 확인',tab:12,section:'고객'});
  if(people.some(c=>c.alerts.length))daily.brief.push({text:'거래가 줄거나 약속일이 지난 고객을 확인하세요.',label:'이탈 징후',tab:12,section:'고객'});
  return {daily,orders:data.orders,rules:data.rules,proposals:orders.proposals(data),catalog:orders.catalog(ctx),
    ...reports,report,options,training:lesson,notice};
}
module.exports={attach,handle,view,schemas:{...schemas,...setup.schemas},guide:{...guide,...setup.guide}};
