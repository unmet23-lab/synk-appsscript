'use strict';
const orders=require('./solio-studio-orders.cjs');
const {training}=require('./solio-studio-lessons.cjs');
const {production,schemas,guide}=require('./solio-studio-production.cjs');
const {insights,campaigns}=require('./solio-studio-insights.cjs');
const {readCapture}=require('./solio-ops-shop-ocr.cjs');
const {makeLink}=require('./solio-studio-confirm.cjs');
const {error}=require('./solio-ops-files.cjs');

const scope=doc=>doc.folder?.stamp||'unlinked';
function state(doc){
  const source=doc.studio??{version:1,shops:{},lessons:[]};
  if(!source.shops||typeof source.shops!=='object'||Array.isArray(source.shops))
    throw error('BROKEN','주문 자료를 확인해 주세요.');
  const shop=source.shops[scope(doc)]??{orders:[],rules:[]};
  const data={version:source.version,lessons:source.lessons,folder:source.folder,orders:shop.orders,rules:shop.rules};
  if(data.version!==1||!['orders','lessons','rules'].every(k=>Array.isArray(data[k])&&
    data[k].every(v=>v&&typeof v==='object'&&!Array.isArray(v))))
    throw error('BROKEN','주문 도우미 자료를 확인해 주세요.');
  return data;
}
function attach(ctx,doc,cards){
  const data=state(doc);
  const confirmed=data.orders.filter(o=>o.confirmed);
  ctx.studioBooked=confirmed;
  if(!doc.folder)return;
  cards.push(...campaigns(ctx,confirmed));
  if(data.lessons.length&&data.folder===doc.folder.stamp){
    try{cards.push(...training(ctx,data.lessons).cards);}
    catch{cards.push({id:'lesson-review',kind:'work',blocked:true,title:'반복 업무를 다시 확인하세요',detail:'표의 열과 값이 이전과 같은지 확인하세요.'});}
  }
}
function ensure(value,message){if(!value)throw Error(message);}
async function handle({current,doc,payload,now,guard,verify,save,savePlan}){
  const {cmd,value={}}=payload;
  const ctx=current.ctx,data=structuredClone(state(doc));
  const linked=!!doc.folder&&(!data.lessons.length||data.folder===doc.folder.stamp);
  const result={};
  let changed=false;
  try{
    ensure(!current.unavailable,'업무 폴더를 다시 연결하고 자료를 확인하세요.');
    if(cmd==='capture'){
      const text=await readCapture(value.image,ctx.signal);
      guard();
      ensure(text,'사진에서 글을 읽지 못했습니다. Windows 한국어 인식 기능을 확인하거나 문의를 직접 붙여 넣으세요.');
      return {text};
    }
    if(cmd==='parse')return orders.parse(ctx,value.text);
    if(cmd==='preview')return orders.preview(ctx,data,value);
    if(cmd==='train'){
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
      const order=data.orders.find(o=>o.id===value.id&&o.version===value.version);
      ensure(order&&!order.confirmed&&!order.change&&order.expires>now,'최신 조건으로 링크를 다시 발급하세요.');
      const check=orders.availability(ctx,data.orders,order);
      ensure(!check.reason,check.reason);
      ensure((check.leadMinutes||0)<=(order.leadMinutes||0),'준비시간이 늘었습니다. 새 견적을 발급하세요.');
      return {link:makeLink(order)};
    }else if(['issue','rule','check','accept','remove'].includes(cmd)){
      Object.assign(result,orders.modify(ctx,data,cmd,value,now));
      if(cmd==='check')return result;
      changed=true;
    }else ensure(cmd==='open','알 수 없는 요청입니다.');
    if(changed){
      const {version,lessons,folder,orders:records,rules}=data;
      const shops={...doc.studio?.shops};
      if(records.length||rules.length)shops[scope(doc)]={orders:records,rules};
      else delete shops[scope(doc)];
      const next={version,lessons,folder,shops};
      ensure(Buffer.byteLength(JSON.stringify(next))<=220*1024,'완료한 주문을 정리하고 다시 저장하세요.');
      await verify();guard();
      const previous=doc.studio;
      doc.studio=next;
      try{await save();}catch(e){if(previous)doc.studio=previous;else delete doc.studio;throw e;}
    }
    return result;
  }catch(e){
    if(e.ops)throw e;
    throw error('VALUE',e instanceof Error&&/^[가-힣]/.test(e.message)&&e.message.length<180?e.message:'입력값과 연결 상태를 다시 확인하세요.');
  }
}
function view(ctx,doc){
  const data=state(doc);
  const reports=production(ctx,data.orders.filter(o=>o.confirmed));
  const {report,options}=insights(ctx);
  let lesson=null,notice='';
  if(data.lessons.length&&data.folder!==doc.folder?.stamp)lesson={...training({today:ctx.today,tables:{}},data.lessons).view,detached:true};
  else if(!doc.folder)notice='사업 점검에서 업무 폴더를 연결하세요.';
  else try{lesson=training(ctx,data.lessons).view;}catch{notice='업무 폴더의 표 이름과 열을 확인하세요.';}
  return {orders:data.orders,rules:data.rules,proposals:orders.proposals(data),catalog:orders.catalog(ctx),
    ...reports,report,options,training:lesson,notice};
}
module.exports={attach,handle,view,schemas,guide};
