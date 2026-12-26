'use strict';
const flow=require('./solio-studio-flow.cjs');
const orders=require('./solio-studio-orders.cjs');
const {training}=require('./solio-studio-lessons.cjs');
const {production,schemas,guide}=require('./solio-studio-production.cjs');
const {insights,campaigns}=require('./solio-studio-insights.cjs');
const {readCapture}=require('./solio-ops-shop-ocr.cjs');
const {makeLink}=require('./solio-studio-confirm.cjs');
const {error}=require('./solio-ops-files.cjs');
const {hash,localDay}=require('./solio-ops-sources.cjs');
const ledger=require('./solio-daily-ledger.cjs');
const daily=require('./solio-daily-brief.cjs');
const setup=require('./solio-daily-setup.cjs');
const growth=require('./solio-daily-growth.cjs');
const shopHours=require('./solio-shop-hours.cjs');
const {marks,hold,both}=require('./solio-daily-marks.cjs');
const modules={ledger,setup,finance:require('./solio-daily-finance.cjs'),routine:require('./solio-daily-routine.cjs'),
  mobile:require('./solio-daily-mobile.cjs')};

const {key:scope,usage}=require('./solio-daily-backup.cjs');
const fulfill=require('./solio-daily-fulfillment.cjs');
const shopKey=doc=>hash(scope(doc)).slice(0,16);
// 주문이 많은 가게의 자료는 접어 둔다(solio-studio-flow.cjs). 다른 가게의 것을 셀 때만 펴 보고, 펼 수 없으면 손대지 않는다
const peek=(shop,version)=>{try{return flow.unpack(shop,version);}catch{return null;}};
// 적어 둔 것이 없는 가게. 주문을 모두 지우면 빈 목록만 남기도 한다. 접어 둔 가게는 비어 있지 않다
const blank=s=>!s||!Object.hasOwn(s,'packed')&&!s.orders?.length&&!s.rules?.length&&!Object.entries(s.daily||{}).some(([k,x])=>k!=='undo'&&k!=='firsts'&&x&&(typeof x!=='object'||Object.keys(x).length));
// 주문을 모두 지운 가게에도 처음 해낸 날은 남는다(solio-daily-marks.cjs). 그것까지 없어야 버려도 되는 자리다
const bare=s=>blank(s)&&!s?.daily?.firsts;
// 되돌리기는 그 자리에서 바로 앞에 적은 일이다. 폴더를 잇거나 끊거나 주문을 옮기면 앞의 일을 되돌릴 자리가 아니다
const settle=(shop,version)=>{
  const s=shop&&peek(shop,version);
  if(!s?.daily?.undo)return shop;
  const {undo,...daily}=s.daily;
  return Object.hasOwn(shop,'packed')?flow.pack({...s,daily}):{...shop,daily};
};
// 옮겨 갈 자리에 주문은 없고 처음 해낸 날만 남아 있으면(blank) 옮겨 온 가게의 것과 합친다. 덮으면 그 가게가 해낸 날이 사라진다
const moved=(shop,there,version)=>{
  const s=settle(shop,version),kept=there?.daily?.firsts,open=kept&&s&&peek(s,version),firsts=open&&both(open.daily?.firsts,kept);
  if(!firsts)return s;
  const daily={...open.daily,firsts};
  // 자료가 한도에 닿은 가게면 합치지 않고 옮긴다. 해낸 날 때문에 주문을 옮기지 못하게 하지 않는다
  try{return Object.hasOwn(s,'packed')?flow.pack({...open,daily}):{...s,daily};}catch{return s;}
};
const settled=({shops,version})=>Object.fromEntries(Object.entries(shops).map(([k,shop])=>[k,settle(shop,version)]));
// 처음 연결한 폴더로 폴더 없이 적은 주문을 옮긴다. 연결했다고 적던 주문이 눈앞에서 사라지지 않게 한다.
// 보던 주문이 다른 폴더의 것이면 그 자리에 두고, 몇 건인지 돌려주어 연결한 자리에서 알리게 한다.
// 다른 폴더를 보고 있었으면 폴더 없이 적은 주문도 저절로 옮기지 않는다. 그런 주문이 있다는 것은 elsewhere가 알린다
function adopt(doc,folder){
  const from=scope(doc),seen=peek(doc.studio?.shops?.[from]??{},doc.studio?.version)?.orders?.length||0;
  doc.folder=folder;
  if(!doc.studio?.shops)return 0;
  const {last,...studio}=doc.studio,shops=settled(studio);
  // 펼 수 없는 자료를 옮기면 새 폴더까지 열리지 않는다
  if(from==='unlinked'&&!bare(shops.unlinked)&&peek(shops.unlinked,studio.version)&&blank(shops[folder.stamp])){shops[folder.stamp]=moved(shops.unlinked,shops[folder.stamp],studio.version);delete shops.unlinked;}
  doc.studio={...studio,shops};
  return from!==folder.stamp&&shops[from]?seen:0;
}
// 옛 판에서 폴더 없이 적은 주문이 남아 있으면 끊은 뒤에 그 주문을 본다. last를 세우면 그 주문을 다시 열 길이 없다
function leave(doc){
  if(!doc.studio?.shops||!doc.folder)return;
  doc.studio={...doc.studio,shops:settled(doc.studio),...(blank(doc.studio.shops.unlinked)?{last:doc.folder.stamp}:{})};
}
// 폴더를 다른 디스크로 옮기면 다른 가게로 보인다. 다른 자리에 적어 둔 것이 있다고 알리고, 이 가게가 비어 있을 때만 옮길 수 있다(bring).
// 주문 없이 돈이나 손님, 재료만 적어 둔 가게도 센다
function elsewhere(doc){
  const shops=doc.studio?.shops||{},here=scope(doc);
  return Object.entries(shops).map(([k,s])=>[k,s&&peek(s,doc.studio.version)]).filter(([k,s])=>k!==here&&!blank(s))
    .map(([k,s])=>({key:hash(k).slice(0,16),count:s.orders?.length||0,bring:blank(shops[here])}));
}
function state(doc){
  const source=doc.studio??{version:1,shops:{},lessons:[]};
  if(!source.shops||typeof source.shops!=='object'||Array.isArray(source.shops))
    throw error('BROKEN','주문 자료를 확인해 주세요.');
  const shop=flow.unpack(source.shops[scope(doc)]??{orders:[],rules:[]},source.version);
  const data={version:source.version,lessons:source.lessons,folder:source.folder,orders:shop.orders,rules:shop.rules,daily:shop.daily??{}};
  if(typeof data.daily!=='object'||Array.isArray(data.daily))throw error('BROKEN','가게 운영 자료를 확인하세요.');
  if(shop.cycle)data.cycle=true;
  if(!([1,2,3].includes(data.version)||data.version===4&&source.format==='delivery-v1'||data.version===5&&source.format==='cycle-v1')||!['orders','lessons','rules'].every(k=>Array.isArray(data[k])&&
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
// 변경안, 묶음, 나눠 받기, 수정 횟수를 적었거나 자료를 접어 두었으면 옛 판이 읽지 못한다. 옛 판이 덮어쓰지 않게 판을 올린다
const grown=(doc,data,shops)=>doc.studio?.version===3||data.orders.some(o=>o.serial||o.lines)||
  Object.values(data.daily.records||{}).some(r=>r.plan||r.rework||r.expense?.consult!=null)||Object.values(shops).some(s=>s?.packed);
// mailed는 보내기 책상(solio-reply-desk.cjs)이 부른 것이다. 답장과 함께 나가는 견적을 만들고, 나가지 않았으면 거두고, 거둔 뒤에 나간 것으로 드러나면 되살린다(restore). 화면이 부르는 길에는 없다
async function handle({mailed=false,current,doc,payload,now,guard,verify,save,savePlan,saveHours,exportMobile,pair,backup,library}){
  const {cmd,value={},shop}=payload;
  const ctx=current.ctx,data=structuredClone(state(doc)),held=data.daily.undo;
  const linked=!!doc.folder&&(!data.lessons.length||data.folder===doc.folder.stamp);
  const result={};
  let changed=false;
  try{
    ensure(!current.unavailable,'업무 폴더를 다시 연결하고 자료를 확인하세요.');
    // 누른 뒤에 폴더가 바뀌었으면 다른 가게에 적지 않는다
    ensure(shop===undefined||shop===shopKey(doc),'업무 폴더가 바뀌었습니다. 주문을 다시 확인하고 눌러 주세요.');
    const row=id=>ledger.view(ctx,data,now).rows.find(r=>r.id===id);
    const heard=ctx.dailyLeads?.size?row(value.id??value.input?.id):null;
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
      // 답을 기다리는 변경안이 있으면 「2개 더」는 그 변경안에 더하는 말이다
      return orders.parse(ctx,value.text,previous&&(previous.pending??previous),value.cycleDate);
    }
    if(cmd==='preview')return orders.preview(ctx,data,value);
    if(cmd==='bring'){
      const from=Object.keys(doc.studio?.shops||{}).find(k=>hash(k).slice(0,16)===value.key);
      // 옮길 자리는 지금 폴더라, 누른 사람이 보던 폴더(shop)를 반드시 함께 받는다
      ensure(shop&&from&&value.approved===true&&elsewhere(doc).some(s=>s.key===value.key&&s.bring),'옮길 주문을 다시 확인하세요.');
      const previous=doc.studio,shops={...previous.shops,[scope(doc)]:moved(previous.shops[from],previous.shops[scope(doc)],previous.version)};
      delete shops[from];
      await verify();guard();
      doc.studio={...previous,shops};
      try{await save();}catch(e){doc.studio=previous;throw e;}
      return {message:'적어 둔 것을 이 폴더로 옮겼습니다.'};
    }
    if(cmd==='daily'){
      ensure((value.section==='growth'||Object.hasOwn(modules,value.section))&&typeof value.section==='string'&&
        typeof value.input?.op==='string','업무와 요청을 확인하세요.');
      if(value.section==='ledger'&&['preserve','findOrders'].includes(value.input.op)){
        ensure(library,'이곳에서는 장기 보관함을 열 수 없습니다.');
        await verify();guard();
        const response=await library.run(doc,data,value.input,ctx.today);
        guard();
        return response;
      }
      if(value.section==='ledger'&&['backups','backupNow','restore'].includes(value.input.op)){
        ensure(backup,'여기서는 장부 사본을 열 수 없습니다.');
        await verify();guard();
        if(value.input.op==='backups')return {snapshots:await backup.list(doc)};
        if(value.input.op==='backupNow'){
          await backup.save(doc,'직접 저장');
          return {message:'지금 장부를 이 PC에 사본으로 저장했습니다.'};
        }
        Object.assign(data,await backup.restore(doc,value.input),{extended:true});
        changed=true;
        result.message='장부를 고른 사본으로 되돌렸습니다. 답을 기다리던 견적은 다시 만들어 보내 주세요.';
      }else{
      if(value.section==='ledger'&&value.input.op==='monthEnd')return require('./solio-daily-close.cjs').report(data,value.input);
      if(value.section==='finance'&&value.input.op==='scenario')return modules.finance.scenario(value.input);
      if(value.section==='growth'&&['statement','delay'].includes(value.input.op)){
        const advice=require('./solio-daily-advisor.cjs');
        return value.input.op==='statement'?advice.statement(data,value.input,ctx):advice.delay(ctx,data,value.input);
      }
      if(value.section==='growth'&&value.input.op==='slots')return growth.slots(ctx,data,value.input.count,value.input.month);
      const live=value.section==='mobile'&&value.input.ref;
      if(live)ensure(pair,'휴대폰을 다시 연결해 주세요.');
      const ticket=live?pair.match(value.input,current.data.revision):undefined;
      Object.assign(result,(value.section==='growth'?growth:modules[value.section]).modify(ctx,data,value.input,now,ticket));
      if(value.section==='ledger'&&value.input.op==='undo'&&held){
        if(Object.hasOwn(held,'firsts')){if(held.firsts)data.daily.firsts=held.firsts;else delete data.daily.firsts;}
        // 확정을 되돌리면 확정한 때도 함께 지운다. 취소를 되돌리면 확정한 예약으로 돌아오니 그대로 둔다
        const back=data.orders.find(o=>o.id===held.id);
        if(back&&!back.confirmed&&!back.cancelled)delete back.confirmedAt;
      }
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
    }else if(cmd==='hours'){
      // 영업시간은 업무 폴더가 아니라 회원에게 딸린 값이라 장부에 적지 않는다
      ensure(typeof saveHours==='function'&&value.approved===true,'영업시간을 다시 확인하세요.');
      const next=shopHours.check(value,ctx.today);
      await verify();guard();
      await saveHours(shopHours.swap(ctx.hours,next,()=>error('STALE','자료가 바뀌었습니다. 다시 읽고 내용을 확인해 주세요.')),ctx.today);guard();
      result.message='영업시간을 저장했습니다.';
    }else if(cmd==='link'){
      const base=data.orders.find(o=>o.id===value.id),order=base?.pending??base;
      ensure(order?.version===value.version,'최신 판을 확인하세요.');
      ensure(order&&!order.cancelled&&!order.confirmed&&!order.change&&order.expires>now,'최신 조건으로 링크를 다시 발급하세요.');
      const check=orders.availability(ctx,flow.schedule(data),order);
      ensure(!check.reason,check.reason);
      // 준비시간이 모자란 것을 알고 만든 견적은 가게의 준비시간이 더 늘어도 그대로다
      ensure(check.passed.includes('lead')||(check.leadMinutes||0)<=(order.leadMinutes||0),'준비시간이 늘었습니다. 새 견적을 발급하세요.');
      return {link:makeLink(order)};
    }else if(['issue','rule','check','accept','remove'].includes(cmd)){
      const old=value.id&&data.orders.find(o=>o.id===value.id),{source}=old||{},booked=old?.confirmed?old.confirmedAt||old.issuedAt:now;
      const prior=old&&['accept','remove'].includes(cmd)?ledger.capture(data,old,value.excess?ctx.today:'',!!old.pending&&cmd==='accept'):null;
      // 주문을 지우거나, 바꾼 조건으로 갈아 끼우거나, 확정하기 전의 견적을 다시 만들면 앞의 기록이 사라진다. 처음 해낸 날은 그 앞에 따로 챙긴다(solio-daily-marks.cjs). 나가지 않아 거두는 견적은 해낸 일이 아니다
      const gone=cmd==='remove'&&value.discard!==true&&!mailed,lost=gone||cmd==='accept'&&old?.pending||cmd==='issue'&&!old?.confirmed;
      const firsts=old&&lost?hold(data,ledger.view(ctx,data,now).rows,old.id,gone):null;
      const change=flow.amendment(orders,ctx,data,cmd,value,now);
      if(change?.ask)return change;
      if(change){
        // 확정한 주문의 바꾼 조건(변경안). 답을 적은 일과 바꾸지 않기로 한 일은 바로 되돌릴 수 있다
        Object.assign(result,change);
        if(prior&&cmd!=='check')ledger.keep(data,data.orders.find(o=>o.id===value.id),cmd==='accept'?'accept':'drop',prior,now);
      }else{
        ledger.before(data,cmd,value);
        Object.assign(result,orders.modify(ctx,data,cmd,value,now,false,mailed?value.quoteId:''));
        if(result.ask)return result;
        if(prior&&cmd==='accept')ledger.keep(data,old,'accept',prior,now);
        // 다시 보내는 견적도 처음에 어디서 온 주문인지는 그대로다
        ledger.after(data,cmd,{...value,source:source??value.source},now,ctx);
        if((cmd==='remove'||cmd==='issue')&&data.daily.mobile&&value.id)delete data.daily.mobile[value.id];
      }
      if(cmd==='check')return result;
      // 메일로 나가는 견적이라 만들면서 보낸 것으로 적는다
      if(mailed&&cmd==='issue'){const o=data.orders.at(-1);(data.daily.records??={})[o.id]={version:o.version,sentAt:now};}
      // 예약을 확정한 때를 적는다. 바꾼 조건으로 갈아 끼워도 처음 확정한 때 그대로다
      const kept=cmd==='accept'&&data.orders.find(o=>o.id===value.id);
      if(kept?.confirmed&&booked)kept.confirmedAt=booked;
      if(firsts){
        // 방금 적은 답을 되돌리면 챙겨 둔 날도 앞 모습으로 돌린다
        if(data.daily.undo&&data.daily.undo!==held)data.daily.undo.firsts=data.daily.firsts??null;
        data.daily.firsts=firsts;
      }
      changed=true;
    }else if(cmd==='restore'&&mailed){
      // 손님이 받은 견적 주소에 이 주문의 값이 모두 들어 있다. 하나라도 다르면 회신이 맞지 않으므로 거둘 때의 주문을 그대로 넣는다
      const {order,record}=value;
      ensure(order&&!data.orders.some(o=>o.id===order.id),'이미 있는 주문입니다.');
      data.orders.push(structuredClone(order));
      (data.daily.records??={})[order.id]=record?structuredClone(record):{version:order.version,sentAt:order.issuedAt};
      changed=true;
    }else ensure(cmd==='open','알 수 없는 요청입니다.');
    if(changed){
      // 되돌리기는 바로 앞에 적은 일 하나만 안다. 다른 것을 저장하면 앞 모습이 맞지 않으므로 버린다
      // 뒤에서 견적을 거두거나 되살린 것은 사장님이 방금 적은 일이 아니므로 그 되돌리기를 그대로 둔다
      if(held&&data.daily.undo===held&&!(mailed&&['remove','restore'].includes(cmd)))delete data.daily.undo;
      // 메일로 온 답을 주문에 적었으면 그 메일의 문의도 처리한 것이다. 같은 메일에 답하라는 줄이 다시 서지 않게 한다.
      // 그 답을 기다린 견적이 아직 남았거나, 따로 약속한 연락이 있거나, 하나뿐인 견적을 지웠으면 끝난 것이 아니다
      const marks=doc.state,job=heard?.hears,mail=job&&ctx.dailyLeads.get(job);
      const kin=mail?ledger.view(ctx,data,now).rows.filter(r=>r.id===heard.id||r.job===job||r.amend?.job===job):[];
      const lead=kin.length>0&&!kin.some(r=>r.hears)&&!mail.promised&&mail.choices?.find(c=>c.id==='handled');
      const undone=held?.mark&&value.section==='ledger'&&value.input?.op==='undo'?held.mark:null;
      let seen=marks;
      if(lead){
        if(data.daily.undo)data.daily.undo.mark={key:lead.key,was:marks?.[lead.key]??null,now:lead.value};
        seen={...marks,[lead.key]:lead.value};
      }else if(undone&&marks?.[undone.key]===undone.now){
        // 주문을 되돌리면 함께 끝낸 메일의 표시도 앞 모습으로 돌린다
        seen={...marks,[undone.key]:undone.was};
        if(undone.was===null)delete seen[undone.key];
      }
      // 되돌릴 표시까지 다 적은 다음에 접는다
      const {lessons,folder}=data,shops={...doc.studio?.shops};
      if(bare({orders:data.orders,rules:data.rules,daily:data.daily}))delete shops[scope(doc)];else shops[scope(doc)]=flow.pack(data);
      // 나눠 건네기, 환불, 묶음 할인, 재료 주문을 적은 장부는 그것을 모르는 앞 판이 열지 못하게 4판으로 올린다
      const extended=data.extended||doc.studio?.version===4;
      const next={...(extended?{format:'delivery-v1'}:{}),version:extended?4:grown(doc,data,shops)?3:2,lessons,folder,shops,...(doc.studio?.last?{last:doc.studio.last}:{})};
      if(data.cycle||doc.studio?.version===5)Object.assign(next,{version:5,format:'cycle-v1'});
      ensure(Buffer.byteLength(JSON.stringify(next))<=220*1024,'주문과 업무의 저장 한도가 찼습니다. 지난 주문, 고객 메모, 반복 업무나 지난 입금 내역을 정리하세요.');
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
            result.message=[result.message,'장부에는 적었지만 사본은 만들지 못했습니다. 이 PC의 남은 저장 공간을 확인해 주세요.'].filter(Boolean).join(' ');
          }
          await verify();guard();
        }
      }
      const previous=doc.studio;
      doc.studio=next;
      doc.state=seen;
      try{await save();}catch(e){doc.state=marks;if(previous)doc.studio=previous;else delete doc.studio;throw e;}
    }
    return result;
  }catch(e){
    if(result.exportPath&&!e.ops)throw error('VALUE','요청 기록을 저장하지 못했습니다. 방금 만든 휴대폰 파일은 사용하지 말고 다시 내보내세요.');
    if(e.ops)throw e;
    throw error('VALUE',e instanceof Error&&/^\d*[가-힣]/.test(e.message)&&e.message.length<180?e.message:'입력값과 연결 상태를 다시 확인하세요.');
  }
}
const views=(ctx,data,now,names=Object.keys(modules))=>Object.fromEntries(names.map(k=>[k,modules[k].view(ctx,data,now)]));
const withGrowth=(ctx,data,seen)=>({...seen,growth:growth.view(ctx,data,seen)});
const brief=(ctx,doc,now)=>{
  const data=state(doc),seen=withGrowth(ctx,data,views(ctx,data,now,['ledger','finance','routine'])),{rows}=seen.ledger;
  const kept=new Set(Object.values(doc.studio?.shops||{}).flatMap(s=>peek(s??{},doc.studio.version)?.orders||[]).map(o=>o.id));
  // 이 대화로 보낸 견적의 주문들. 지운 주문은 보낸 날에 끝난 것으로 보고, 다른 가게에 적은 주문은 여기서 처지를 모른다(away)
  const mine=ref=>(ctx.offers?.get(ref)||[]).map(q=>rows.find(o=>o.id===q.id)||(kept.has(q.id)?{away:true}:{step:'off',ended:localDay(new Date(q.time)),gone:true}));
  const settled=o=>!o.away&&(['done','off'].includes(o.step)||o.confirmed&&!o.amend);
  return {cards:daily.brief({...seen,orders:data.orders,unit:orders.counter(ctx)}),money:daily.purse(seen),marks:marks(data,rows,ctx.today),open:rows.filter(o=>o.step!=='done'&&o.step!=='off').length,
    // 문의 줄(solio-ops-sales.cjs)을 접을까. 주문이 그 일을 지금 보여 주고 있거나, 할 일이 남지 않았을 때만 접는다.
    // 어느 쪽인지 모르면 접지 않는다. 줄이 둘로 서는 것은 보고 넘길 수 있지만, 말없이 빠진 줄은 아무도 모른다
    takes(card){
      if(card.promised)return false;
      if(rows.some(o=>o.hears===card.ref))return true;
      const list=mine(card.ref);
      // 이미 정해진 주문의 대화에 인사만 왔거나, 끝난 주문에 끝나기 전 온 글이면 할 일이 아니다
      if(card.loose)return list.length>0&&list.every(o=>settled(o)&&(card.loose==='ack'||!!o.ended&&!o.gone&&card.received<=o.ended));
      // 재촉은 어느 대화로 보냈든 그 주문이 한 번만 한다. 주문이 답을 기다리기만 하는 대화면(waits) 다시 연락해도 되는지 여기서 묻는다.
      // 끝난 견적의 뒤에 손님이 새로 말을 건 대화는 새 문의다. 처지를 모르는 견적(away)이 함께 있으면 아직 정하지 않은 주문이 맡고 있을 때만 접는다
      const own=list.filter(o=>!o.away&&!(o.ended&&card.received>o.ended));
      return !!card.remind&&own.length>0&&(!list.some(o=>o.away)||own.some(o=>!settled(o)))&&!rows.some(o=>o.waits.includes(card.ref));
    }};
};
// 영업시간 칸에 채울 값. 저장한 것이 없으면 가게 정보에 글로 적어 둔 옛 줄이나 업무 폴더의 표에서 읽은 것으로 채워 둔다. 읽다가 걸리는 것이 있으면 그 까닭(say)을 함께 준다
function hoursOf(ctx){
  const own=shopHours.usable(ctx.hours);
  let rules=null,say='';
  try{rules=orders.settings(ctx);}catch(e){say=e.message;}
  const days=rules?.days||[],lead=rules?.leadMinutes==null?null:rules.leadMinutes/60;
  const base=own||{open:rules?.hours?.[1]||'',close:rules?.hours?.[2]||'',closed:days.filter(s=>s.endsWith('요일')).map(s=>shopHours.WEEK.indexOf(s[0])),
    holidays:days.filter(s=>/^\d/.test(s)),leadHours:lead,dayLimit:rules?.dayLimit||null};
  const texts=[ctx.canon.pricing,ctx.canon.products,ctx.canon.oneLiner].join('\n').normalize('NFKC').split(/[;\n]/).map(s=>s.trim().replace(/\s+:/,':'));
  return {...base,holidays:base.holidays.filter(s=>s>=ctx.today),leadHours:base.leadHours??lead,hourly:rules?.limit||0,saved:!!own,say,
    old:texts.some(s=>Object.values(shopHours.NAMES).some(name=>s.startsWith(name+':')))};
}
function view(ctx,doc,now=Date.now()){
  const data=state(doc),call=orders.calls(ctx);
  const reports=production(ctx,data.orders.filter(o=>o.confirmed).map(o=>{
    const r=ledger.record(data,o),amount=flow.worth(o,r);
    return r.delivered?{...o,amount,stage:'picked'}:{...o,amount,remaining:fulfill.remaining(o,r)};
  }),undefined,data);
  const {report,options}=insights(ctx);
  let lesson=null,notice='';
  if(data.lessons.length&&data.folder!==doc.folder?.stamp)lesson={...training({today:ctx.today,tables:{}},data.lessons).view,detached:true};
  else if(!doc.folder)notice='업무 폴더를 연결하면 표에서 보고서를 만들 수 있습니다.';
  else try{lesson=training(ctx,data.lessons).view;}catch{notice='업무 폴더의 표 이름과 열을 확인하세요.';}
  const seen=withGrowth(ctx,data,views(ctx,data,now));
  seen.ledger.usage=usage(doc);
  return {shop:shopKey(doc),elsewhere:elsewhere(doc),hours:hoursOf(ctx),daily:seen,orders:data.orders,rules:data.rules.map(r=>({...r,item:call(r.item)})),proposals:orders.proposals(data,ctx),catalog:orders.offers(ctx),fees:orders.charges(ctx),units:orders.units(ctx),
    ...reports,report,options,training:lesson,notice};
}
module.exports={state,attach,handle,view,brief,adopt,leave,shopOf:shopKey,schemas:{...schemas,...setup.schemas},guide:{...guide,...setup.guide}};
