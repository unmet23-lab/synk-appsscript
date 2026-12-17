'use strict';
// Only paired Gmail reports can request supported attachments. No remote content or links.
const {randomUUID}=require('node:crypto');
const {jsonRequest,bearer,fail}=require('./office-mail-http.cjs');
const {gmailId,graphId}=require('./office-mail-pages.cjs');
const {day}=require('./office-mail-calendar.cjs');
const MAX_TEXT=96_000;
const header=(part,name)=>String(part?.headers?.find(h=>h?.name?.toLowerCase()===name)?.value||'');
const clean=s=>s.replace(/[\x00-\x08\x0b-\x1f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu,'').trim();
function valid(ok){if(!ok)throw fail('MAIL_NETWORK');}

function readable(text,html=false,review){
  valid(typeof text==='string'&&text.length<=400_000);
  if(html){
    const warnings=[];
    // 삽입 그림과 대체 문구는 읽지 않는다. 글의 표시 여부가 불분명하면 분류에도 표시한다.
    const {htmlText,isImageWarning}=require('./estimate-naver.cjs');
    text=htmlText(text,warnings,true,null,false);
    if(warnings.some(w=>!isImageWarning(w)))review.uncertainHtml=true;
  }
  valid(text.length<=MAX_TEXT&&!text.includes('\uFFFD'));
  text=clean(text);
  return text;
}
function mimeText(p,review,depth=0) {
  valid(p&&depth<=15);
  const type=String(p.mimeType||'').toLowerCase();
  if(p.filename||/^\s*attachment\b/i.test(header(p,'content-disposition')))return null;
  if(type.startsWith('multipart/')){
    valid(Array.isArray(p.parts));
    if(type==='multipart/alternative'){
      const plain=p.parts.find(x=>x?.mimeType?.toLowerCase()==='text/plain'&&!x.filename&&x?.body?.size!==0&&!/^\s*attachment\b/i.test(header(x,'content-disposition')));
      if(plain){
        const body=mimeText(plain,review,depth+1);
        if(body)return body;
      }
      // 일정 초대나 동적 메일에 덧붙인 특수 형식보다 읽을 수 있는 HTML을 선택한다.
      const html=p.parts.find(x=>/^(?:text\/html|multipart\/related)$/i.test(x?.mimeType)&&
        !x.filename&&!/^\s*attachment\b/i.test(header(x,'content-disposition')));
      if(html)return mimeText(html,review,depth+1);
      if(plain||p.parts.some(x=>x.mimeType==='text/plain'&&x.body?.size===0))return '';
      throw fail('MAIL_NETWORK');
    }
    // 반송 고지의 기계 판독용 상태와 첨부된 원본은 새로운 요청으로 읽지 않는다.
    const parts=type==='multipart/report'?p.parts.slice(0,1):p.parts;
    const texts=parts.filter(x=>!/^(?:message\/|text\/(?:rfc822-headers|calendar|x-amp-html)$)/i.test(x?.mimeType))
      .map(x=>mimeText(x,review,depth+1)).filter(Boolean);
    return texts.length?readable(texts.join('\n')):null;
  }
  if(!['text/plain','text/html'].includes(type)){
    valid(type&&!type.startsWith('text/')&&!type.startsWith('message/'));
    return null;
  }
  const b=p.body;
  if(b?.size===0&&!b.attachmentId&&!b.data)return '';
  valid(!b?.attachmentId&&typeof b?.data==='string'&&b.data.length<=560000&&/^[a-zA-Z0-9_-]+={0,2}$/.test(b.data));
  const bytes=Buffer.from(b.data,'base64url');
  valid(bytes.toString('base64url')===b.data.replace(/=+$/,'')&&bytes.length===b.size);
  const charset=/\bcharset\s*=\s*["']?([^\s;"']+)/i.exec(header(p,'content-type'))?.[1]||'utf-8';
  const decoded=require('./estimate-naver.cjs').decodeBytes(bytes,charset);
  valid(!decoded.doubtful);
  return readable(decoded.text,type==='text/html',review);
}
const gmail='https://gmail.googleapis.com/gmail/v1/users/me/';
const allowed=m=>!(m.labelIds||[]).some(l=>['DRAFT','TRASH','SPAM'].includes(l));
const sent=m=>(m.labelIds||[]).includes('SENT');
const automatic=headers=>/^\s*auto-(?:replied|generated)\b/i.test(header({headers},'auto-submitted'));
const field=s=>clean(s).replace(/\s+/g,' ').slice(0,256);

// These values live only for the current scan. Do not persist mail headers.
function identity(row,p){
  const list=name=>(p.headers||[]).filter(h=>h.name?.toLowerCase()===name);
  const single=name=>list(name).length===1?header(p,name).trim():'';
  const id=name=>/^<[^<>\s]{1,450}@[^<>\s]{1,160}>$/.test(single(name))?single(name):'';
  row.messageRef=id('message-id');
  row.parentRef=id('in-reply-to');
  row.bulk=!!(list('list-id').length||list('list-unsubscribe').length||
    /bulk|list|junk/i.test(header(p,'precedence')));
  // Only suggest, never trust the From address as an instruction. Require
  // a single aligned pass from the receiving Gmail header, no mailing list.
  const result=list('authentication-results');
  const auth=result.length===1?String(result[0].value||'').replace(/\r?\n[ \t]+/g,' '):'';
  // Match only a full top-level DMARC result. Never search inside quoted
  // addresses, header properties or comments. Ignore ambiguous syntax.
  const clean=auth.length<=6000&&!/[\r\n\\]/.test(auth)?
    auth.replace(/"(?:[^"\\])*"/g,'#').replace(/\([^()]*\)/g,' '):'';
  const sections=/^mx\.google\.com\s*;/i.test(clean)&&!/[()"]/.test(clean)?
    clean.split(';').slice(1).filter(s=>/^\s*dmarc\b/i.test(s)):[];
  const pass=sections.length===1&&/^\s*dmarc=pass\s+header\.from=([a-z0-9.-]+)\s*$/i.exec(sections[0]);
  const from=single('from');
  const domain=/@([a-z0-9.-]+)>?$/i.exec(from)?.[1];
  row.aligned=!!(pass&&domain&&domain.toLowerCase()===pass[1].toLowerCase()&&
    field(from)===row.from&&!row.bulk&&from.length<256);
  row.singleTo=!!(single('to')&&field(single('to'))===row.to&&single('to').length<256&&
    require('./office-mail-insights.cjs').sender({...row,folder:'inbox',from:row.to}));
}

async function bodyOf(row,get,attachments){
  if(row.provider==='gmail'){
    valid(gmailId(row.sourceId));
    const m=await get(gmail+'messages/'+row.sourceId+'?format=full&fields=id,threadId,labelIds,internalDate,payload');
    valid(m.id===row.sourceId&&m.threadId===row.thread&&allowed(m)&&sent(m)===(row.folder==='sent')&&+m.internalDate===Date.parse(row.date));
    const text=mimeText(m.payload,row)??'';
    if(row.related){
      row.subject=field(header(m.payload,'subject'))||'제목 없음';
      row.from=field(header(m.payload,'from'));
      row.to=field(header(m.payload,'to'));
    }
    identity(row,m.payload);
    const autoReply=automatic(m.payload.headers);
    if(attachments&&row.folder==='inbox'&&!autoReply&&!row.autoReply){
      const parsed=await attachments(row,m.payload);
      if(parsed)row.files=parsed;
    }
    return {text,autoReply};
  }
  valid(row.provider==='outlook'&&graphId(row.graphId)&&!/^\.{1,2}$/.test(row.graphId));
  const m=await get('https://graph.microsoft.com/v1.0/me/messages/'+encodeURIComponent(row.graphId)+
    '?$select=id,conversationId,isDraft,body,internetMessageHeaders,receivedDateTime,sentDateTime');
  valid(m.id===row.graphId&&m.conversationId===row.thread&&m.isDraft===false&&
    Date.parse(row.folder==='sent'?m.sentDateTime:m.receivedDateTime)===Date.parse(row.date));
  const type=m.body?.contentType?.toLowerCase();
  valid(type==='text'||type==='html');
  return {text:readable(m.body.content,type==='html',row),autoReply:automatic(m.internetMessageHeaders)};
}

// 대화에서 먼저 번호와 시각만 확인한다. 보관된 수신도 연결하되 기간 밖 본문은 가져오지 않는다.
async function related(thread,rows,get,plan,room){
  valid(gmailId(thread));
  // 본문은 기간을 확인한 뒤에만 읽는다. 대화 조회는 메시지 번호, 라벨, 시각만 필요하다.
  const path=gmail+'threads/'+thread+'?fields=id,messages(id,threadId,labelIds,internalDate)&format=';
  let data=await get(path+'metadata');
  valid(data.id===thread&&Array.isArray(data.messages));
  // 일부 제공 환경은 metadata에서 internalDate를 생략한다. 그때도 payload를 요청하지 않는다.
  if(data.messages.some(m=>m.internalDate==null))data=await get(path+'full');
  valid(data.id===thread&&Array.isArray(data.messages));
  const start=+day(plan.after), end=Math.min(Date.parse(plan.asOf)+1,plan.before?+day(plan.before):Infinity);
  const known=new Set(rows.map(r=>r.sourceId)),extra=[];
  const ids=new Set();
  for(const m of data.messages){
    valid(m.threadId===thread&&gmailId(m.id)&&/^\d{1,15}$/.test(m.internalDate)&&!ids.has(m.id));
    ids.add(m.id);
    if(known.has(m.id)||!allowed(m)||+m.internalDate<start||+m.internalDate>=end)continue;
    if(!room.left){rows[0].missingContext=true;break;}
    room.left--;
    extra.push({id:randomUUID(),provider:'gmail',sourceId:m.id,thread,date:new Date(+m.internalDate).toISOString(),
      address:rows[0].address,folder:sent(m)?'sent':'inbox',subject:'관련 메일',from:'',to:'',snippet:'',canOpen:true,inquiry:null,related:true});
  }
  if(rows.some(r=>!ids.has(r.sourceId)))rows[0].missingContext=true;
  return extra;
}

async function originals({groups,provider,access,fetch,signal,check:active,plan,recheck:renew=active,files=false,extract,
  waitForQuota=require('node:timers/promises').setTimeout}){
  let denied;
  const check=()=>{if(denied)throw denied;active();};
  const recheck=async()=>{
    check();
    try{await renew();}
    catch(error){denied=error||fail('MAIL_CHANGED');throw denied;}
    check();
  };
  const headers=bearer(access);
  if(provider==='outlook')headers.Prefer='IdType="ImmutableId", outlook.body-content-type="text"';
  const quick=files&&provider==='gmail'&&Number.isSafeInteger(plan.since);
  // In a short poll, finish downloading all bodies before starting any OCR.
  // Retain only bounded attachment descriptors during this call.
  const queued=[];
  let inlineLeft=16*1024*1024, bytes=12*1024*1024, slots=10;
  function enqueue(row,payload){
    const time=Date.parse(row.date);
    if(!(time>=plan.since&&time<=Date.parse(plan.asOf)))return;
    const list=require('./office-mail-attachments.cjs').parts(payload);
    if(!list.length)return;
    row.files={total:list.length,read:0,review:list.length,texts:[]};
    const parts=[];
    let remaining=6*1024*1024;
    for(const {mime,body,kind,filename} of list){
      if(!slots||parts.length===3)break;
      if(!body||(!kind&&!['application/pdf','image/png','image/jpeg'].includes(mime))||
        !Number.isSafeInteger(body.size)||body.size<8||body.size>4194304)continue;
      const n=typeof body.data==='string'?body.data.length:0;
      if(n>inlineLeft||body.size>bytes||body.size>remaining)continue;
      remaining-=body.size;bytes-=body.size;
      inlineLeft-=n;slots--;
      parts.push({mimeType:mime,body,filename,headers:[{name:'Content-Disposition',value:'attachment'}]});
    }
    if(parts.length)queued.push({row,payload:{mimeType:'multipart/mixed',parts}});
  }
  const attachments=quick?enqueue:files&&provider==='gmail'?require('./office-mail-attachments.cjs').reader({
    signal,check,recheck,extract,load:async(id,part)=>{
      try{return await get(gmail+'messages/'+id+'/attachments/'+part,6*1024*1024);}
      catch(e){
        if(['MAIL_RECONNECT','MAIL_SCOPE','NOT_ALLOWED','AUTH_CHANGED','MAIL_CHANGED'].includes(e.code))denied=e;
        if(e.code==='MAIL_LIMIT')limited=true;
        throw e;
      }
    }
  }):null;
  let limited=false;
  let cooldown=null;
  const once=async(url,max)=>{
    check();
    if(limited||signal?.aborted)throw fail('MAIL_LIMIT');
    const m=await jsonRequest(fetch,new URL(url),{method:'GET',headers},signal,max);
    check();return m;
  };
  const get=async(url,max)=>{
    // 먼저 실패한 요청이 만든 대기를 같은 편지함의 네 읽기 작업이 공유한다.
    // 대기 전에 출발한 요청에 한해서만 한 번 더 읽는다.
    if(cooldown){await cooldown;return once(url,max);}
    try{return await once(url,max);}
    catch(e){
      if(e.code!=='MAIL_LIMIT'||provider!=='gmail'||limited||signal?.aborted)throw e;
      if(!cooldown)cooldown=(async()=>{
        await waitForQuota(65_000,undefined,{signal});
        check();await recheck();check();
      })();
      await cooldown;
      return once(url,max);
    }
  };
  const run=async(entries,fn,miss)=>{
    let pos=0;
    await Promise.all(Array.from({length:4},async()=>{
      while(pos<entries.length){
        const item=entries[pos++];check();
        try{await fn(item);}
        catch(e){check();if(e.code==='MAIL_LIMIT'||e.code==='MAIL_RECONNECT'||e.code==='MAIL_SCOPE')limited=true;miss(item);}
      }
    }));
  };
  if(provider==='gmail'){
    // 참조나 자기 자신에게 보낸 메일은 양쪽에 있을 수 있으므로 발신으로 한 번만 읽는다.
    const sentIds=new Set(groups.filter(g=>g.folder==='sent').flatMap(g=>g.items.map(m=>m.sourceId)));
    for(const g of groups)if(g.folder==='inbox')g.items=g.items.filter(m=>!sentIds.has(m.sourceId));
  }
  const rows=groups.flatMap(g=>g.items);
  for(const g of groups)g.originals=true;
  if(provider==='gmail'){
    const threads=new Map(),room={left:60};
    for(const r of rows){
      if(!threads.has(r.thread))threads.set(r.thread,[]);
      threads.get(r.thread).push(r);
    }
    await run([...threads],async ([thread,members])=>{
      const extra=await related(thread,members,get,plan,room);
      for(const r of extra){
        groups.find(g=>g.folder===r.folder).items.push(r);
        rows.push(r);
      }
    },([,members])=>{members[0].missingContext=true;});
  }
  await run(rows,async r=>{
    const result=await bodyOf(r,get,attachments);
    r.original=result.text;
    if(result.autoReply)r.autoReply=true;
  },r=>{r.original=null;});
  check();
  if(quick&&queued.length){
    const budget=AbortSignal.timeout(22000);
    const stop=signal?AbortSignal.any([signal,budget]):budget;
    const read=require('./office-mail-attachments.cjs').reader({check,recheck,extract,signal:stop,
      load:async(id,part)=>{
        if(limited||stop.aborted)throw fail('MAIL_LIMIT');
        try{return await jsonRequest(fetch,new URL(gmail+'messages/'+id+'/attachments/'+part),
          {method:'GET',headers},stop,6*1024*1024);}
        catch(e){if(e.code==='MAIL_LIMIT')limited=true;throw e;}
      }});
    for(const {row,payload} of queued){
      check();
      if(stop.aborted||limited)break;
      const parsed=await read(row,payload);
      if(parsed)row.files={...parsed,total:row.files.total,review:parsed.review+row.files.total-parsed.total};
    }
    check();
  }
}
module.exports={originals};
