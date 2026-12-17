'use strict';

const {readTable}=require('./solio-ops-files.cjs');
const {hash}=require('./solio-ops-sources.cjs');
const {caseNote,describe,cakeShop}=require('./solio-cake-inquiry.cjs');
const {validDay,shopNote}=require('./solio-order-shop.cjs');
const {refused}=require('./solio-order-mail.cjs');
const check=ok=>{if(!ok)throw Error('Check the selected export');};
const pad=n=>String(n).padStart(2,'0');
const stamp=(y,m,d,ampm,h,min)=>{
  const day=[y,pad(m),pad(d)].join('-');
  check(validDay(day)&&h>=1&&h<=12&&min<60);
  return Date.parse(day+'T'+pad(+h%12+(ampm==='오후'?12:0))+':'+min+':00+09:00');
};
function kakao(text,owner){
  let date,peer;
  const rows=[];
  for(const raw of text.split(/\r?\n/)){
    const line=raw.trim();
    if(!line)continue;
    const title=/^-*\s*(\d{4})년 (\d{1,2})월 (\d{1,2})일(?: [일월화수목금토]요일)?\s*-*$/.exec(line);
    if(title){date=title.slice(1);continue;}
    if(/^\d{4}년 \d{1,2}월 \d{1,2}일 (?:오전|오후) \d{1,2}:\d{2}$/.test(line))continue;
    const pc=/^\[([^\]]{1,80})\] \[(오전|오후) (\d{1,2}):(\d{2})\] (.+)$/.exec(line);
    const mobile=/^(\d{4})년 (\d{1,2})월 (\d{1,2})일 (오전|오후) (\d{1,2}):(\d{2}), (.{1,80}?) : (.+)$/.exec(line);
    if(pc&&date)rows.push({by:pc[1],at:stamp(...date,...pc.slice(2,5)),body:pc[5]});
    else if(mobile)rows.push({by:mobile[7],at:stamp(...mobile.slice(1,7)),body:mobile[8]});
    else if(!rows.length&&/^(.{1,80})님과 카카오톡 대화$/.test(line)){
      check(!peer);peer=line.slice(0,-'님과 카카오톡 대화'.length).trim();check(peer);
    }else if(!rows.length&&/^(?:저장한 날짜|저장 일시)\s*:/.test(line))continue;
    else if(rows.length&&!/^\[[^\]]+\]\s*\[|^\d{4}년\s*\d+월\s*\d+일\s*(?:오전|오후)?\s*\d+:\d{2},|님이 (?:들어|나갔|초대)|메시지.*삭제/.test(line)){
      check(rows.at(-1).body.length+line.length<4000);
      rows.at(-1).body+='\n'+line;
    }else check(false);
  }
  if(peer)check(peer!==owner&&rows.every(m=>m.by===owner||m.by===peer));
  return {rows,participants:peer?[owner,peer]:[]};
}
function instagram(text){
  const raw=JSON.parse(text);
  check(raw.participants?.length===2&&Array.isArray(raw.messages)&&raw.is_still_participant!==false);
  const decode=s=>{
    check(typeof s==='string'&&s.trim());
    if(/^[\x00-\xff]+$/.test(s)&&/[\x80-\xff]/.test(s)){
      try{return new TextDecoder('utf8',{fatal:true}).decode(Buffer.from(s,'latin1'));}catch{}
    }
    return s;
  };
  const names=new Set(raw.participants.map(p=>decode(p.name)));
  check(names.size===2);
  const rows=raw.messages.map(m=>{
    const by=decode(m.sender_name);
    check(names.has(by));
    const opaque=!!(m.is_unsent||m.photos||m.audio_files||m.videos||m.share||m.files||m.sticker||m.call_duration||!m.content);
    return {by,at:m.timestamp_ms,body:opaque?'':decode(m.content),opaque};
  }).reverse();
  return {rows,participants:[...names]};
}
function conversation(file,today){
  const [,channel,owner]=file.name.split('/');
  const text=new TextDecoder('utf-8',{fatal:true}).decode(file.bytes).normalize('NFC');
  const {rows,participants}=channel==='카카오톡'?kakao(text,owner):instagram(text);
  check(rows.length>0&&rows.length<=10000&&rows.every((m,i)=>Number.isSafeInteger(m.at)&&m.at>0&&
    m.at<Date.parse(today+'T00:00:00+09:00')+86400000&&(!i||m.at>=rows[i-1].at)&&m.body.length<=4000));
  const people=new Set([...participants,...rows.map(m=>m.by)]);
  // A one-sided export without a title is ambiguous. Keep just this conversation on hold.
  const unverified=people.size===1;
  if(unverified)people.add(owner);
  check(people.size<=2&&people.delete(owner));
  const client=[...people][0];
  const last=rows.at(-1);
  const key=hash(JSON.stringify([channel,owner,client]));
  const base={key,channel,file:file.name.split('/').at(-1).replace(/[\p{Cc}\p{Cf}]/gu,'').slice(0,100)};
  if(last.by===owner)return base;
  if(unverified)return {...base,blocked:true};
  const first=rows.findLastIndex(m=>m.by===owner);
  const messages=rows.slice(first+1);
  if(messages.length>10||last.at-messages[0].at>86400000||rows.some(m=>m.opaque))return {...base,blocked:true};
  const body=messages.map(m=>m.body).join('\n');
  const blocked=rows.some(m=>refused.test(m.body))||/사진|동영상|파일|이모티콘|삭제된 메시지|보이스톡|취소|환불|변경|바꾸|철회/.test(body);
  let start=first;
  while(start>0&&rows[start-1].by===owner)start--;
  const opening=start<0?[]:rows.slice(0,start);
  const ask=start<0?'':rows.slice(start,first+1).map(m=>m.body).join('\n');
  const parts=[body];
  if(ask&&/알려\s*주/.test(ask)&&!/확정|견적|만원|[0-9]|결제|취소|환불|변경|불가|마감|거절/.test(ask)){
    const before=opening.slice(opening.findLastIndex(m=>m.by===owner)+1);
    if(before.length&&last.at-before[0].at<=7*86400000)parts.unshift(before.map(m=>m.body).join('\n'));
  }
  return {...base,blocked:blocked||last.at<Date.parse(today+'T00:00:00+09:00')-7*86400000,note:caseNote(parts),body:parts.join('\n')};
}
function chats(ctx,cards,notices,files){
  const groups=new Map();
  const unreadable=new Set(ctx.chatErrors);
  for(const file of files){
    try{
      const chat=conversation(file,ctx.today);
      if(!groups.has(chat.key))groups.set(chat.key,chat);
      else groups.set(chat.key,{...chat,blocked:true});
    }catch{unreadable.add(file.name.split('/')[1]);}
  }
  for(const channel of unreadable)notices.push(channel+' 대화 파일의 참여자, 형식이나 시간 순서를 확인하세요. 같은 채널의 초안을 보류합니다.');
  for(const chat of groups.values()){
    if(!chat.body&&!chat.blocked)continue;
    const id='order-chat-'+chat.key;
    const card={id,kind:'lead',title:chat.channel+' 대화 확인 '+chat.key.slice(0,6),blocked:true,
      detail:'대화 원문에서 최근 답장과 주문 조건을 확인하세요.'};
    cards.push(card);
    if(unreadable.has(chat.channel)||chat.blocked||!chat.note)continue;
    const info=shopNote(chat.note,chat.body,ctx);
    const {missing,summary,draft}=describe(info);
    card.detail=chat.file+'\n내보낸 대화 기준입니다. 발송 전 현재 대화와 다른 접수처의 답장을 확인하세요.\n'+summary;
    if(!draft)continue;
    card.title=chat.channel+' '+(missing.length?missing.join(', ')+' 확인':'주문 내용 검토')+' / '+chat.key.slice(0,6);
    card.blocked=false;
    card.draft=draft;
    card.label='답장 초안 저장';
  }
}
const cols=['결제번호','주문번호','처리일시','결제상태','결제금액','통화','원결제번호'];
function statement(file){
  const rows=readTable(file.bytes,cols,'정산');
  check(rows.length);
  return rows.map(r=>{
    const date=/^(\d{4}-\d\d-\d\d)(?:[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?$/.exec(r.처리일시)?.[1];
    const type=new Map([['결제완료','입금'],['입금','입금'],['환불','환불'],['취소','취소']]).get(r.결제상태);
    check(validDay(date)&&type&&r.통화==='KRW'&&/^(?:[1-9]\d{0,11}|[1-9]\d{0,2}(?:,\d{3}){1,3})$/.test(r.결제금액)&&
      [r.결제번호,r.주문번호,...(r.원결제번호?[r.원결제번호]:[])].every(s=>/^[A-Za-z0-9_-]{1,64}$/.test(s)));
    return {거래번호:r.결제번호,건번호:r.주문번호,날짜:date,구분:type,금액:r.결제금액.replaceAll(',',''),통화:'KRW',원거래번호:r.원결제번호};
  });
}
// Only the order desk sees these rows. No posting to the revenue ledger or account access.
function imports(ctx,cards,notices){
  if(!cakeShop(ctx.canon))return;
  const files=ctx.files.filter(f=>f.name.startsWith('솔리오주문/'));
  const reports=files.filter(f=>f.name.startsWith('솔리오주문/정산/'));
  if(reports.length){
    try{
      const rows=reports.flatMap(statement);
      check(rows.length<=5000);
      const combined=[...ctx.tables.입금||[],...rows];
      check(new Set(combined.map(r=>r.거래번호)).size===combined.length);
      ctx.tables.입금=combined;
      const known=new Set(Object.entries(ctx.state).filter(([k,v])=>k.startsWith('order_')&&['reserved','paid','picked'].includes(v?.stage)).map(([,v])=>v.ref));
      const unmatched=rows.filter(r=>!known.has(r.건번호)).length;
      if(unmatched)notices.push('예약과 연결되지 않은 정산 내역 '+unmatched+'건의 주문번호를 확인하세요.');
    }catch{ctx.statementError=true;}
  }
  if(ctx.statementError)notices.push('정산 파일이나 중복된 거래를 확인하기 전까지 입금 처리를 보류합니다.');
  chats(ctx,cards,notices,files.filter(f=>!f.name.startsWith('솔리오주문/정산/')));
}
module.exports={imports};
