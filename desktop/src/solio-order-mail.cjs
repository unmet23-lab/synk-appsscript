'use strict';

const {createHash}=require('node:crypto');
const {headerAddresses}=require('./estimate-domain.cjs');
const digest=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const clean=s=>String(s||'').normalize('NFC').replace(/\s+/g,' ').trim();
function single(raw){
  const values=headerAddresses(String(raw||''));
  return values.length===1?values[0].toLowerCase():'';
}

// Only these digests accompany the excerpt in the existing encrypted vault.
// The same words in two different messages do not imply a shared order.
function mailProof(m,account){
  if(!m||m.draft||m.outgoing||m.excluded||m.possibleSelf||m.directionUncertain||m.uncertain||
    m.copied||m.bulk||m.automatic||m.generated||m.unreadable||m.partialBody||!clean(m.text))return null;
  const id=clean(m.messageId), from=single(m.from),to=single(m.to);
  if(!/^<[^<>\s]{1,500}>$/.test(id)||!from||!to||account&&to!==account.trim().toLowerCase())return null;
  const identity=digest('id',to,from,id);
  const ack=/^(?:네|예|넵|확인했습니다|그대로|좋습니다)(?:[,.\s!]*(?:부탁드립니다|부탁드려요|진행해\s*주세요|알겠습니다|감사합니다|그대로|해주세요|확인했습니다))*[!.\s]*$/.test(clean(m.text));
  return {identity,party:digest('pair',to,from),ack,blocked:refused.test(m.text)||refused.test(m.subject||''),
    exact:m.hasAttachments?'':digest(identity,clean(m.subject),clean(m.text))};
}

function day(at){
  const d=new Date(at);
  if(!Number.isFinite(d.valueOf()))return '';
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
const refused=/(?:수신\s*거부|연락.{0,8}(?:마세|말아|하지\s*마|말라|원하지)|광고\s*거부|unsubscribe|do not contact)/i;
// A previous sent message stays a reply for the general estimate assistant.
// Only the local order desk may continue a strictly scoped exchange of missing details.
function supplement(messages,account,note,latest){
  if(!note||note.review||!account||messages.length<3||messages.length>12)return false;
  const chain=messages.slice().sort((a,b)=>a.at-b.at);
  if(chain[0].outgoing||chain.at(-1)!==latest||latest.outgoing||latest.at-chain[0].at>7*86400000)return false;
  const ids=new Set();
  let asked=false;
  const owner=account.trim().toLowerCase(),client=single(latest.from);
  const {cakeNote}=require('./solio-cake-inquiry.cjs');
  const first=cakeNote(chain[0].text,chain[0].subject);
  if(!client||client===owner||!first||first.review||
    !note.hints?.flavorReply&&!Object.keys(note.fields).some(k=>!first.fields[k]))return false;
  for(const [i,m] of chain.entries()){
    if((i&&m.at<=chain[i-1].at)||!m.messageId||ids.has(m.messageId)||m.recipients?.length!==1||
        m.customerAddresses?.length!==1||m.hasAttachments||m.draft||m.partialBody||m.excluded||m.automatic||
        m.generated||m.bulk||m.copied||m.unreadable||m.uncertain||m.directionUncertain||m.possibleSelf)return false;
    ids.add(m.messageId);
    if(!m.outgoing){
      const proof=mailProof(m,owner);
      if(!proof?.exact||proof.blocked||single(m.from)!==client)return false;
      continue;
    }
    const question=clean(m.text.split(/^\s*(?:>|--[ \t]*\r?$|On .*wrote:|보낸 사람:|\d{4}년\s*\d{1,2}월\s*\d{1,2}일[^\n]{0,400}\s*작성\s*:)/im)[0]);
    if(single(m.from)!==owner||single(m.to)!==client||
      !/^(?:안녕하세요\. 케이크 문의 감사합니다\. )?(?:희망하시는 )?(?:(?:수령일|픽업 시각|시각|케이크 종류|크기|수량|레터링 문구)(?:과 |와 |, )?){1,6}(?:만|을|를)? 알려\s*주(?:세요|실 수 있을까요)[?.!]*(?: 레터링이 필요 없으시면 없다고 적어 주세요\.)?$/.test(question))return false;
    asked=true;
  }
  return asked;
}
function inbox(estimate){
  if(!estimate?.ok)return [];
  const data=estimate.data;
  return (data?.threads||[]).filter(t=>!t.awaitingEvidence&&!t.orderUncertain).map(t=>{
    const id=digest('case',t.boxId,t.id);
    const body=String(t.evidence||t.request||'').slice(0,1000);
    const box=data.boxes?.find(b=>b.id===t.boxId);
    // 끝까지 읽은 적이 없는 메일함(unread)이면 카드를 멈춘다. 읽은 뒤에 연결이 끊겼으면(problem) 답이 더 왔는지 알 수 없어 주문은 멈추고,
    // 답장은 보내기 전에 새로 훑어 보므로 그대로 보인다(solio-reply-ready.cjs). 새 메일을 다시 확인하는 동안에는 둘 다 멈추지 않는다
    const unread=!!(box&&!(box.settled??box.phase==='complete')),paused=unread||!!box?.problem;
    const allowed=!paused&&t.status==='reply'&&(!t.repliedSinceRequest||t.orderFields&&t.orderMail?.supplement===true)&&!t.sentQuoteReply&&!t.needsReceiptReview&&t.reading?.complete===true&&
      !t.activityId&&!t.orderMail?.blocked&&!refused.test(body);
    const date=day(t.lastAt);
    const ref='M'+id.slice(0,12);
    return {t,ref,proof:t.orderMail,closed:data.closedAt,allowed,paused,unread,
      row:allowed&&date&&body&&!data.closedAt ? {문의번호:'inbox-'+id.slice(0,24),건번호:ref,고객:ref,날짜:date,방향:'수신',내용:body,동의:''}:null};
  });
}

// The mailbox controls whether a fresh draft may be offered. Folder history
// supplies the case number and can veto it (e.g. a later sent reply).
function reconcile(ctx,app,cards,notices){
  const mail=app.inbox||[], byProof=new Map(), files=ctx.fileMessages||[];
  ctx.faqRows=[];ctx.muted=new Set(ctx.unsafeJobs);ctx.liveOrders=[];ctx.inbox=mail;
  const index=new Map(cards.map(c=>[c.id,c]));
  for(const item of mail){
    const key=item.proof?.identity;
    if(key)byProof.set(key,[...(byProof.get(key)||[]),item]);
  }
  const matched=new Set();
  for(const group of byProof.values())if(group.length>1)for(const item of group)item.conflict=true;
  const originals=Map.groupBy(files,f=>f.proof?.identity);
  const jobs=Map.groupBy(files,f=>f.job);
  function held(ref){
    const history=(ctx.tables.문의||[]).filter(r=>r.건번호===ref);
    return history.length!==1||history.some(r=>r.방향!=='수신'||r.동의==='아니오'||refused.test(r.내용))||
      ['견적','후속','추가요청'].some(k=>ctx.tables[k]?.some(r=>r.건번호===ref));
  }
  const hide=new Set();
  for(const file of files){
    const same=byProof.get(file.proof?.identity)||[];
    if(!same.length)continue;
    const exact=same.length===1&&originals.get(file.proof.identity).length===1&&jobs.get(file.job).length===1&&
      file.proof.exact&&file.proof.exact===same[0].proof.exact;
    const uncertain=!exact||file.ambiguous||!file.valid||ctx.unsafeJobs?.has(file.job);
    for(const item of same){
      matched.add(item);
      const live=index.get(item.cardId);
      if(uncertain){
        item.conflict=true;
        ctx.muted.add(file.job);
        if(live){live.blocked=true;live.detail='원본이 서로 달라 메일함과 파일을 확인해 주세요.';}
        else if(!cards.some(c=>c.id===item.cardId))cards.push({id:item.cardId,kind:'lead',blocked:true,title:'원문 대조 필요 '+item.ref,detail:'메일 원문과 저장한 파일의 내용이나 첨부를 확인하세요.'});
        notices.push('같은 메일 번호의 내용이나 첨부가 달라 해당 문의의 답장을 보류했습니다.');
      }else if(!live||item.closed||!item.allowed){
        item.ref=file.job;
        if(held(file.job))item.conflict=true;
        ctx.muted.add(file.job);
        if(!live)notices.push(file.job+' 메일은 견적 비서의 최근 처리 상태를 확인하세요. 같은 원본 파일에서 새 답장을 만들지 않았습니다.');
      }else if(held(file.job)){
        item.conflict=true;
        hide.add(live);
      }else{
        ctx.muted.add(file.job);
        item.ref=file.job;
      }
    }
  }
  for(const item of mail){
    // The current incoming message may now be an acknowledgement. Only a
    // unique copy of the previously approved message can restore a folder ref.
    const prior=ctx.state?.['order_'+digest(item.t.boxId,item.t.id).slice(0,24)];
    if(prior?.original&&prior.ref!==item.ref&&prior.party===item.proof?.party){
      const origin=files.filter(f=>f.job===prior.ref&&f.proof?.exact===prior.original&&f.valid&&!f.ambiguous);
      if(origin.length===1){
        ctx.muted.add(prior.ref);
        if(!matched.has(item)&&!ctx.unsafeJobs?.has(prior.ref)&&!held(prior.ref)&&
          jobs.get(prior.ref).length===1&&originals.get(origin[0].proof.identity).length===1)
          item.ref=prior.ref;
        else item.conflict=true;
      }
    }
    const card=index.get(item.cardId);
    if(item.row){item.row.건번호=item.ref;item.row.고객=item.ref;}
    if(item.conflict){
      if(card){card.blocked=true;card.detail='중복된 원문이나 기존 처리 내역을 확인하세요.';}
      continue;
    }
    if(!card||hide.has(card)||card.blocked||item.closed)continue;
    if(!matched.has(item)&&item.row)ctx.faqRows.push(item.row);
    if(item.allowed){
      card.ref=item.ref;
      card.detail='건번호 '+item.ref+'\n'+card.detail;
      ctx.liveOrders.push({...item,card});
    }
  }
  for(let i=cards.length-1;i>=0;i--)if(hide.has(cards[i]))cards.splice(i,1);
}
module.exports={mailProof,inbox,reconcile,refused,supplement};
