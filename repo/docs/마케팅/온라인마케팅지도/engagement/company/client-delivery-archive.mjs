import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {lstat,open} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {Readable} from 'node:stream';
import {crc32} from 'node:zlib';
import {clientDeliveryIdentity,deliveryKeepUntil} from './client-closeout.mjs';
import {ensureLocalMedia} from './studio-media-cloud.mjs';
import {customerFileName,freshTranslation} from './pulse-translations.mjs';
import {liveBonus,postedBonusNames,bonusPurpose} from './pulse-bonus.mjs';
import {liveGifts,liveGiftNames,giftPurpose} from './pulse-gifts.mjs';

const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
const text=value=>typeof value==='string'?value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,''):'';
const types={'video/mp4':'mp4','video/webm':'webm','image/png':'png','image/jpeg':'jpg','audio/mpeg':'mp3','audio/wav':'wav','application/x-subrip':'srt','text/vtt':'vtt'};
const visible=value=>value&&!value.deleted&&!value.deletedAt&&!value.hidden&&!['private','internal','hidden','deleted'].includes(value.visibility);
export const CLIENT_DELIVERY_ARCHIVE_LIMITS=Object.freeze({files:100,bytes:2*1024*1024*1024,guideBytes:1024*1024,concurrent:3});
const signature=info=>({size:info.size,dev:info.dev,ino:info.ino,mtime:info.mtimeMs,ctime:info.ctimeMs});
const sameFile=(left,right)=>JSON.stringify(signature(left))===JSON.stringify(signature(right));
function safeName(value,fallback){
  let result=text(value).normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'_').replace(/^[ .]+|[ .]+$/g,'');
  if(!result)result=fallback;
  if(/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(result))result='_'+result;
  // Keep the extension and leave room for the collision suffix on Windows.
  if(Array.from(result).length>150){const dot=result.lastIndexOf('.'),extension=dot>0&&result.length-dot<=12?result.slice(dot):'';result=Array.from(result).slice(0,140-Array.from(extension).length).join('')+extension;}
  return result;
}
function uniqueName(value,used){let result=value,index=2;const dot=value.lastIndexOf('.'),base=dot>0?value.slice(0,dot):value,extension=dot>0?value.slice(dot):'';while(used.has(result.normalize('NFC').toLowerCase()))result=`${base} (${index++})${extension}`;used.add(result.normalize('NFC').toLowerCase());return result;}
function external(value){try{if(typeof value!=='string'||value.length>2000||/[\u0000-\u001f\u007f]/.test(value))return '';const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url.href:'';}catch{return '';}}
const zipLength=entries=>22+entries.reduce((sum,entry)=>sum+30+46+16+2*Buffer.byteLength(entry.name)+entry.size,0);

// 압축 없는 ZIP32(STORE) 몸통 — 64KiB 조각과 데이터 서술자(직원 묶음과 손님 전체 받기가 함께 쓴다, 12-18).
// guard()는 항목마다와 guardMs(기본 1초)마다 부르고, 던지면 받기가 끊긴다. 조각을 읽은 뒤 내보내기 직전에도 기한이 지났으면 다시 본다
// (읽는 사이 거둔 꾸러미 조각이 나가지 않게 — 구현 검수 GA3). tick()은 조각을 내보내기 직전마다 부른다(손님 받기의 멈춘 연결 시계). 끝나거나 끊기면 cleanup을 부른다.
async function* storeZip(entries,{guard,cleanup,tick=()=>{},guardMs=1000}){
  const central=[];let offset=0,lastGuard=0;
  try{
    for(const entry of entries){
      guard();if(entry.handle){const info=await entry.handle.stat(),pathInfo=await lstat(entry.path);if(pathInfo.isSymbolicLink()||!sameFile(info,entry.info)||!sameFile(pathInfo,entry.info))throw fail('받기 전에 파일이 바뀌었어요. 다시 준비해 주세요.',409);}
      const name=Buffer.from(entry.name,'utf8'),local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(0x808,6);local.writeUInt16LE(33,12);local.writeUInt16LE(name.length,26);
      tick();yield local;yield name;let crc=0,size=0;
      if(entry.bytes){crc=crc32(entry.bytes,crc);size=entry.bytes.length;tick();yield entry.bytes;}
      else{
        while(size<entry.size){
          if(Date.now()-lastGuard>=guardMs){guard();lastGuard=Date.now();}
          const buffer=Buffer.allocUnsafe(Math.min(64*1024,entry.size-size)),{bytesRead}=await entry.handle.read(buffer,0,buffer.length,size);
          if(!bytesRead)throw fail('받는 중에 파일 크기가 바뀌었어요.',409);
          if(Date.now()-lastGuard>=guardMs){guard();lastGuard=Date.now();}
          const chunk=buffer.subarray(0,bytesRead);crc=crc32(chunk,crc);size+=bytesRead;tick();yield chunk;
        }
        const info=await entry.handle.stat(),pathInfo=await lstat(entry.path);if(pathInfo.isSymbolicLink()||!sameFile(info,entry.info)||!sameFile(pathInfo,entry.info))throw fail('받는 중에 파일이 바뀌었어요. 다시 준비해 주세요.',409);
      }
      guard();
      const descriptor=Buffer.alloc(16);descriptor.writeUInt32LE(0x08074b50);descriptor.writeUInt32LE(crc,4);descriptor.writeUInt32LE(size,8);descriptor.writeUInt32LE(size,12);tick();yield descriptor;
      const row=Buffer.alloc(46);row.writeUInt32LE(0x02014b50);row.writeUInt16LE(20,4);row.writeUInt16LE(20,6);row.writeUInt16LE(0x808,8);row.writeUInt16LE(33,14);row.writeUInt32LE(crc,16);row.writeUInt32LE(size,20);row.writeUInt32LE(size,24);row.writeUInt16LE(name.length,28);row.writeUInt32LE(offset,42);central.push(row,name);offset+=30+name.length+size+16;
    }
    guard();const directoryBytes=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(directoryBytes.length,12);end.writeUInt32LE(offset,16);tick();yield directoryBytes;yield end;
  }finally{await cleanup();}
}

// Unlike the small publication ZIP, final videos are never buffered or compressed.
// ZIP32 STORE with data descriptors needs only a 64KiB file chunk and the directory.
export function createClientDeliveryArchiveService({store,clientProjects,clock=()=>new Date().toISOString()}){
  const active=new Set();
  function current(user){const live=typeof user?.id==='string'&&store.get('users',user.id);if(!live?.active||!['admin','manager','member','viewer'].includes(live.role))throw fail('직원 계정으로 먼저 로그인해 주세요.',401);return live;}
  function source(user,projectId){
    user=current(user);if(!uuid(projectId))throw fail('프로젝트를 찾지 못했어요.');
    const project=clientProjects.project(user,projectId),delivery=clientDeliveryIdentity(project);
    if(!delivery.deliveryKey||!Number.isFinite(Date.parse(delivery.approvedPreview?.approvedAt)))throw fail('승인한 시안의 최종본을 먼저 올려 주세요.',409);
    if(!visible(delivery.approvedPreview)||delivery.finals.some(item=>!uuid(item.id)||!visible(item)))throw fail('납품 파일이 고객에게 보이는 상태가 아니에요.',409);
    if(delivery.finals.length>CLIENT_DELIVERY_ARCHIVE_LIMITS.files)throw fail('한 번에 100개까지 받을 수 있어요.',413);
    const stamp=hash({user:{id:user.id,role:user.role,teamId:user.teamId},project:{id:project.id,revision:project.revision,title:project.title,stage:project.stage,ownerId:project.ownerId,reviewerId:project.reviewerId,teamId:project.teamId},deliveryKey:delivery.deliveryKey});
    return {user,project,delivery,stamp};
  }
  function located(media){
    const extension=types[media?.mimeType];
    if(!uuid(media?.id)||!extension||media.diskName!==media.id+'.'+extension||!Number.isSafeInteger(media.byteSize)||media.byteSize<0)throw fail('납품 파일 저장 정보가 이상해요.',409);
    const root=resolve(store.directory,'studio-media'),path=resolve(root,media.diskName);
    if(dirname(path)!==root)throw fail('납품 파일 경로가 이상해요.',409);
    return {root,path};
  }
  async function inspect(media){
    const {root,path}=located(media);let info;
    await ensureLocalMedia(store.directory,media.diskName);
    try{const directory=await lstat(root);info=await lstat(path);if(!directory.isDirectory()||directory.isSymbolicLink()||!info.isFile()||info.isSymbolicLink())throw fail('납품 파일 원본이 이상해요.',409);}catch(error){if(error.status)throw error;throw fail('납품 파일을 찾거나 읽지 못했어요. 「자료」에서 봐 주세요.',409);}
    if(info.size!==media.byteSize)throw fail('납품 파일 크기가 바뀌었어요. 원본을 봐 주세요.',409);
    return {path,info};
  }
  async function plan(user,projectId,{authorize=()=>{}}={}){
    authorize();const state=source(user,projectId),{project,delivery}=state,used=new Set(),files=[],links=[],entries=[],byMedia=new Map(),byUrl=new Map();
    let totalBytes=0;
    for(const version of delivery.finals){
      authorize();if(source(user,projectId).stamp!==state.stamp)throw fail('준비하는 사이 납품이나 권한이 바뀌었어요. 다시 준비해 주세요.',409);
      if(version.media){
        const existing=byMedia.get(version.media.id);
        if(existing){
          if(existing.metadata!==hash(version.media))throw fail('같은 파일에 저장 정보가 두 가지예요. 원본을 봐 주세요.',409);
          existing.item.versionIds.push(version.id);existing.item.labels.push(text(version.label));
        }else{
          const {path,info}=await inspect(version.media),fileName=uniqueName(safeName(version.media.fileName,'최종파일.'+types[version.media.mimeType]),used);
          totalBytes+=info.size;if(totalBytes>CLIENT_DELIVERY_ARCHIVE_LIMITS.bytes)throw fail('다 합치면 2GB가 넘어요. 「자료」에서 하나씩 받아 주세요.',413);
          const item={versionId:version.id,versionIds:[version.id],label:text(version.label),labels:[text(version.label)],fileName,originalFileName:text(version.media.fileName),byteSize:info.size};files.push(item);byMedia.set(version.media.id,{item,metadata:hash(version.media)});
          entries.push({name:'최종 파일/'+fileName,size:info.size,path,info,media:version.media,versionId:version.id});
        }
      }else if(!external(version.url))throw fail('납품 항목의 파일이나 링크가 이상해요.',409);
      const url=external(version.url);if(url){const existing=byUrl.get(url);if(existing){existing.versionIds.push(version.id);existing.labels.push(text(version.label));existing.label=[...new Set(existing.labels)].join(' · ');}else{const item={versionId:version.id,versionIds:[version.id],label:text(version.label),labels:[text(version.label)],url};links.push(item);byUrl.set(url,item);}}
    }
    const generatedAt=clock();if(!Number.isFinite(Date.parse(generatedAt)))throw fail('서버 시계를 읽지 못했어요. 잠시 뒤 다시 해 주세요.',503);
    const guide=['\uFEFF'+text(project.title)+' · 최종본 묶음','기준 시각: '+generatedAt,'승인한 시안: '+text(delivery.approvedPreview.label),'승인 시각: '+delivery.approvedPreview.approvedAt,'','파일: '+files.length+'개','링크: '+links.length+'개 · 링크 대상 파일은 ZIP에 안 들어가요.','','파일 목록',...files.map(file=>'- '+file.fileName+' ('+file.byteSize+' bytes)'),'',...delivery.finals.flatMap(version=>['['+text(version.label)+']',text(version.guide)||'사용 안내 없음','']),'내려받아도 수령 확인이나 마감이 바뀌지는 않아요.'].join('\r\n');
    const guideBytes=Buffer.from(guide,'utf8');if(guideBytes.length>CLIENT_DELIVERY_ARCHIVE_LIMITS.guideBytes)throw fail('사용 안내가 너무 길어 한 번에 묶지 못해요.',413);
    entries.push({name:'납품 안내.txt',size:guideBytes.length,bytes:guideBytes});
    if(links.length){const bytes=Buffer.from(['\uFEFF외부 납품 링크 목록','주소만 적었어요. 그 파일은 ZIP에 넣지 않았어요.','',...links.flatMap(link=>[link.label,link.url,''])].join('\r\n'),'utf8');entries.push({name:'외부 링크.txt',size:bytes.length,bytes});}
    authorize();if(source(user,projectId).stamp!==state.stamp)throw fail('준비하는 사이 납품이나 권한이 바뀌었어요. 다시 준비해 주세요.',409);
    const fingerprint=hash({stamp:state.stamp,files:entries.filter(entry=>entry.media).map(entry=>({id:entry.versionId,name:entry.name,media:entry.media,stat:signature(entry.info)})),links});
    const summary={schema:1,projectId,projectRevision:project.revision,deliveryKey:delivery.deliveryKey,fingerprint,generatedAt,title:text(project.title),approvedPreview:{id:delivery.approvedPreviewId,label:text(delivery.approvedPreview.label),approvedAt:delivery.approvedPreview.approvedAt},fileName:safeName(text(project.title),'프로젝트')+'-최종납품.zip',files,links,counts:{files:files.length,links:links.length,entries:entries.length},totalBytes,contentLength:zipLength(entries),warnings:[...(links.length?['링크 대상 파일은 ZIP에 안 들어가요. 주소 목록에서 열어 주세요.']:[]),'내려받아도 수령 확인이나 마감이 바뀌지는 않아요.']};
    return {state,summary,entries};
  }
  async function prepare(user,projectId,options={}){return (await plan(user,projectId,options)).summary;}
  async function download(user,projectId,{fingerprint,authorize=()=>{}}={}){
    if(typeof fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(fingerprint))throw fail('먼저 「받을 파일 확인」을 눌러 주세요.');
    const identity=current(user);if(active.has(identity.id)||active.size>=CLIENT_DELIVERY_ARCHIVE_LIMITS.concurrent)throw fail('이미 내려받는 중이에요. 끝난 뒤 다시 해 주세요.',429);
    active.add(identity.id);const handles=[];let cleaned=false;
    const cleanup=async()=>{if(cleaned)return;cleaned=true;await Promise.all(handles.map(handle=>handle.close().catch(()=>{})));active.delete(identity.id);};
    try{
      const prepared=await plan(user,projectId,{authorize}),{state,summary,entries}=prepared;
      if(summary.fingerprint!==fingerprint)throw fail('파일이나 권한이 바뀌었어요. 다시 확인한 뒤 받아 주세요.',409);
      const guard=()=>{authorize();if(source(user,projectId).stamp!==state.stamp)throw fail('받는 중에 파일이나 권한이 바뀌었어요. 다시 준비해 주세요.',409);};
      for(const entry of entries.filter(item=>item.media)){
        guard();let handle;
        try{handle=await open(entry.path,constants.O_RDONLY|(constants.O_NOFOLLOW||0));handles.push(handle);const info=await handle.stat(),pathInfo=await lstat(entry.path);if(!info.isFile()||pathInfo.isSymbolicLink()||!sameFile(info,entry.info)||!sameFile(pathInfo,entry.info))throw fail('준비한 파일이 바뀌었어요. 다시 준비해 주세요.',409);}catch(error){if(error.status)throw error;throw fail('납품 파일을 읽지 못했어요. 「자료」에서 봐 주세요.',409);}
        entry.handle=handle;
      }
      guard();
      const stream=Readable.from(storeZip(entries,{guard,cleanup}),{objectMode:false,highWaterMark:64*1024});stream.once('close',()=>{void cleanup();});
      return {stream,fileName:summary.fileName,mimeType:'application/zip',contentLength:summary.contentLength};
    }catch(error){await cleanup();throw error;}
  }
  return Object.freeze({prepare,download});
}

// ── 손님 전체 받기(12-18 · 설계 docs/마케팅/PULSE_의뢰흐름_20261104/납품보너스_전체받기_설계_20261218.md 3절) ──
// 손님 세션(clientProjects.session)으로 지금 납품 묶음의 최종 파일과, 그 묶음에 올린 보너스 꾸러미를 ZIP 하나로 준다.
// · 요약(prepare)은 저장된 파일 기록(크기)만 읽는다 — 원본을 열거나 버킷에서 받지 않아 방을 그릴 때 불러도 서버를 붙잡지 않는다(설계 검토 CA2).
// · 지문은 내용만으로 만든다(프로젝트 · 묶음 열쇠 · 서 있는 꾸러미 판 · 담을 파일 기록 · 손님 언어) — 받는 도중 수령 확인이나 답글로 프로젝트 판이 올라도 끊지 않는다(CA1).
// · 흘려보내는 동안 1초마다 세션 · 보관과 지문 전체(파일 기록 · 안내 글 · 꾸러미)를 다시 본다 — 거둔 꾸러미나 바뀐 납품 · 제목이 열린 받기로 끝까지 나가지 않는다(A2 · 구현 검수 GA5).
//   보는 일은 조각을 읽고 내보내는 고리와 따로 1초마다도 돈다 — 손님 쪽 연결이 밀려 고리가 멈춘 동안에 거둬도 끊는다(GA3).
// · 손님끼리 서버 전체 2, 같은 프로젝트 1 — 직원 몫과 따로 센다. 자리를 잡은 때부터 2분 안에 첫 조각이 나가야 하고(파일 준비가 길어도 — GA2 · CA4),
//   그 뒤로도 2분 동안 한 조각도 나가지 않으면(멈춘 연결) 끊고 칸을 돌려준다(CA2). 손님이 받기 전에 연결을 끊으면(signal) 준비를 멈추고 칸을 돌려준다.
// · 직원 원본 파일 이름은 요약 · ZIP 이름 · 안내 글 어디에도 싣지 않는다(A4). 오류 글은 손님 말이다(CA3 — 화면이 영어 사전으로 옮긴다).
export const CUSTOMER_DELIVERY_ARCHIVE_LIMITS=Object.freeze({concurrent:2,idleMs:120000});
const CUSTOMER_WORDS={
  ko:{finals:'완성본',bonus:'선물',notes:'납품 안내.txt',links:'외부 링크.txt',captions:'함께 올릴 글과 해시태그.txt',replies:'댓글과 메시지 답변.txt',zip:'완성본',title:'{title} 완성본 묶음',files:'완성본 {count}개',file:'완성본 {count}개',bonusFiles:'선물 {count}개',bonusFile:'선물 {count}개',noGuide:'사용 안내 없음',keep:'완성본은 {date}까지 보관해요. 그 뒤에는 정리될 수 있으니 따로 저장해 두세요.',keepNone:'받으신 파일은 따로 저장해 두세요.',bonusNote:'선물은 받자마자 올리실 수 있게 함께 드린 것이에요. 보관 기한 약속에는 들지 않아요.',more:'다른 형식이나 길이가 필요하면 방에서 담당자에게 알려 주세요.',linksHead:'파일 대신 주소로 드린 완성본이에요. 그 파일은 ZIP에 들어 있지 않아요.',caption:'함께 올릴 글 {index}',hashtags:'해시태그'},
  en:{finals:'final files',bonus:'gifts',notes:'delivery notes.txt',links:'external links.txt',captions:'captions and hashtags.txt',replies:'replies to comments and messages.txt',zip:'final-delivery',title:'Final files for {title}',files:'{count} final files',file:'{count} final file',bonusFiles:'{count} gift files',bonusFile:'{count} gift file',noGuide:'No usage notes',keep:'We keep the final files until {date}. They may be cleared after that, so please save your own copy.',keepNone:'Please save your own copy of these files.',bonusNote:'The gifts are extras so you can post right away. They are not covered by the storage period.',more:'If you need another format or length, tell your producer in your room.',linksHead:'These final files were delivered as links, so they are not inside this ZIP.',caption:'Caption {index}',hashtags:'Hashtags'},
};
const fill=(template,values)=>template.replace(/\{(\w+)\}/g,(_,key)=>String(values[key]??''));
// limits · ensureMedia는 시험이 시계와 버킷 준비를 바꿔 끼우는 자리다(운영은 기본값).
export function createCustomerDeliveryArchiveService({store,clientProjects,clock=()=>new Date().toISOString(),localeOf=()=>'ko',limits={},ensureMedia=ensureLocalMedia,openFile=open}){
  const active=new Map(),{concurrent,idleMs,guardMs,watchMs}={...CUSTOMER_DELIVERY_ARCHIVE_LIMITS,guardMs:1000,watchMs:1000,...limits};
  const words=locale=>locale==='ko'?CUSTOMER_WORDS.ko:CUSTOMER_WORDS.en;
  function source(token){
    const {row}=clientProjects.session(token);
    if(row.stage==='archived')throw fail('이 방은 닫혀 있어요. 담당자에게 파일을 다시 받아 주세요.',403);
    const delivery=clientDeliveryIdentity(row);
    if(!delivery.deliveryKey||!Number.isFinite(Date.parse(delivery.approvedPreview?.approvedAt)))throw fail('아직 받을 완성본이 없어요.',409);
    if(!visible(delivery.approvedPreview)||delivery.finals.some(item=>!uuid(item.id)||!visible(item)))throw fail('지금은 한 번에 받을 수 없어요. 파일을 하나씩 받아 주세요.',409);
    // 담는 꾸러미는 손님 보기 · 미디어 주소와 같은 한 조건(pulse-bonus.mjs liveBonus — 올린 때를 읽을 수 없거나 꾸러미 없는 상품이면 빠진다)을 쓴다(3회차 설계 검토 · 4회차 GC1).
    const locale=localeOf(row)||'ko',live=liveBonus(row.studio,row),gifts=liveGifts(row.studio,row);
    // 초대 판(inviteRevision)과 단계(stage)는 넣지 않는다 — 초대를 바꾸면 세션 확인이 먼저 막고, 보관은 위에서 막는다. 받는 도중 담당자가 마감해도 끊지 않는다(구현 검수 CA3).
    const stamp=hash({project:row.id,deliveryKey:delivery.deliveryKey,bonus:live?{revision:live.revision,postedAt:live.postedAt}:null,...(gifts.length?{gifts}:{}),locale});
    return {row,delivery,bonus:live,gifts,locale,stamp};
  }
  function checked(media){
    const extension=types[media?.mimeType];
    if(!uuid(media?.id)||!extension||media.diskName!==media.id+'.'+extension||!Number.isSafeInteger(media.byteSize)||media.byteSize<0)throw fail('지금은 한 번에 받을 수 없어요. 파일을 하나씩 받아 주세요.',409);
    const root=resolve(store.directory,'studio-media'),path=resolve(root,media.diskName);
    if(dirname(path)!==root)throw fail('지금은 한 번에 받을 수 없어요. 파일을 하나씩 받아 주세요.',409);
    return {root,path};
  }
  function plan(token){
    const state=source(token),{row,delivery,bonus,gifts,locale}=state,w=words(locale),used=new Set(),entries=[],links=[],seen=new Set();
    const pick=(key,value)=>locale==='ko'?value:freshTranslation(row.studio?.translations,key,value,locale)??value;
    let totalBytes=0,finals=0,bonusFiles=0;
    const add=(media,name,kind)=>{
      const {path}=checked(media);totalBytes+=media.byteSize;
      if(totalBytes>CLIENT_DELIVERY_ARCHIVE_LIMITS.bytes)throw fail('파일이 많아 한 번에 묶지 못해요. 파일을 하나씩 받아 주세요.',413);
      entries.push({name,size:media.byteSize,path,media,kind});
    };
    for(const version of delivery.finals){
      if(version.media){
        if(seen.has(version.media.id))continue;seen.add(version.media.id);
        add(version.media,w.finals+'/'+uniqueName(safeName(customerFileName(row,version,locale),'final.'+(types[version.media.mimeType]||'bin')),used),'final');finals+=1;
      }else{
        // 파일 없이 주소로만 준 최종본만 적는다. 파일이 있는 판의 주소는 손님 화면이 보이지 않으므로 싣지 않는다(설계 검토 CA15).
        const url=external(version.url);if(!url)throw fail('지금은 한 번에 받을 수 없어요. 파일을 하나씩 받아 주세요.',409);
        links.push({label:text(pick(`version:${version.id}:label`,version.label)),url});
      }
    }
    // 꾸러미와 선물(12-24)은 같은 폴더에 담는다 — 손님에게는 둘 다 납품과 함께 드린 것 하나다.
    for(const [ids,names,own] of [[bonus?[...(bonus.reel?[bonus.reel]:[]),...bonus.thumbnails]:[],postedBonusNames(row.studio,row,locale),bonusPurpose],[gifts.flatMap(gift=>gift.assets),liveGiftNames(row.studio,row,locale),giftPurpose]]){
      const assets=row.studio?.assets||[];
      for(const id of ids){
        const asset=assets.find(item=>item.id===id);
        if(!asset||!own(asset)||!names.has(id))throw fail('지금은 한 번에 받을 수 없어요. 파일을 하나씩 받아 주세요.',409);
        if(seen.has(id))continue;seen.add(id);
        add(asset,w.bonus+'/'+uniqueName(safeName(names.get(id),'gift'),used),'bonus');bonusFiles+=1;
      }
    }
    const keepUntil=deliveryKeepUntil(row,delivery.deliveredAt),title=text(pick('project:title',row.title))||'PULSE';
    const notes=['﻿'+fill(w.title,{title}),'',fill(finals===1?w.file:w.files,{count:finals}),...entries.filter(entry=>entry.kind==='final').map(entry=>'- '+entry.name.slice(w.finals.length+1)),'',...delivery.finals.flatMap(version=>['['+text(pick(`version:${version.id}:label`,version.label))+']',text(pick(`version:${version.id}:guide`,version.guide))||w.noGuide,'']),keepUntil?fill(w.keep,{date:keepUntil}):w.keepNone,w.more];
    if(bonusFiles)notes.push('',fill(bonusFiles===1?w.bonusFile:w.bonusFiles,{count:bonusFiles}),...entries.filter(entry=>entry.kind==='bonus').map(entry=>'- '+entry.name.slice(w.bonus.length+1)),w.bonusNote);
    const noteBytes=Buffer.from(notes.join('\r\n'),'utf8');if(noteBytes.length>CLIENT_DELIVERY_ARCHIVE_LIMITS.guideBytes)throw fail('파일이 많아 한 번에 묶지 못해요. 파일을 하나씩 받아 주세요.',413);
    entries.push({name:w.notes,size:noteBytes.length,bytes:noteBytes});
    if(bonus&&(bonus.captions.length||bonus.hashtags)){const bytes=Buffer.from(['﻿'+bonus.captions.flatMap((caption,index)=>[fill(w.caption,{index:index+1}),text(caption),'']).join('\r\n'),...(bonus.hashtags?[w.hashtags,text(bonus.hashtags)]:[])].join('\r\n'),'utf8');entries.push({name:w.bonus+'/'+w.captions,size:bytes.length,bytes});}
    if(bonus?.replies.length){const bytes=Buffer.from('﻿'+bonus.replies.flatMap(({ask,answer},index)=>[`${index+1}. ${text(ask)}`,text(answer),'']).join('\r\n'),'utf8');entries.push({name:w.bonus+'/'+w.replies,size:bytes.length,bytes});}
    if(links.length){const bytes=Buffer.from(['﻿'+w.linksHead,'',...links.flatMap(link=>[link.label,link.url,''])].join('\r\n'),'utf8');entries.push({name:w.links,size:bytes.length,bytes});}
    // 상한은 실제 ZIP 항목(안내 · 캡션 · 링크 글 포함)으로 센다. 화면의 「파일 n개」는 받는 파일(최종 · 꾸러미)만 센다(2회차 아스트라).
    if(entries.length>CLIENT_DELIVERY_ARCHIVE_LIMITS.files)throw fail('파일이 많아 한 번에 묶지 못해요. 파일을 하나씩 받아 주세요.',413);
    const fingerprint=hash({stamp:state.stamp,files:entries.filter(entry=>entry.media).map(entry=>({name:entry.name,id:entry.media.id,diskName:entry.media.diskName,size:entry.media.byteSize})),links,notes:hash(entries.filter(entry=>entry.bytes).map(entry=>[entry.name,entry.bytes.toString('base64')]))});
    // 화면은 이 요약을 손님 프로젝트 보기(같은 기록 순간)로 받는다 — pulse-studio.mjs customerState(3회차 설계 검토 B).
    const summary={schema:1,fingerprint,fileName:safeName(title,'PULSE')+'-'+w.zip+'.zip',counts:{files:finals+bonusFiles,finals,bonus:bonusFiles,links:links.length},bonus:!!bonus||bonusFiles>0,totalBytes,contentLength:zipLength(entries),...(keepUntil?{keepUntil}:{})};
    return {state,summary,entries};
  }
  function prepare(token){return plan(token).summary;}
  async function download(token,{fingerprint,signal=null}={}){
    if(typeof fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(fingerprint))throw fail('받을 파일을 다시 확인한 뒤 받아 주세요.',400);
    const first=source(token),projectId=first.row.id;
    if(active.has(projectId))throw fail('이미 이 방의 파일을 묶고 있어요. 받기가 끝난 뒤 다시 눌러 주세요.',429);
    if(active.size>=concurrent)throw fail('지금 받는 분이 많아요. 잠시 뒤 다시 눌러 주세요.',429);
    active.set(projectId,true);const handles=[];let cleaned=false,idle=null,watch=null;
    // 자리를 먼저 돌려주고 손잡이는 기다리지 않고 닫는다 — 멈춘 상태 조회가 있으면 close()가 그 조회를 기다리므로, 기다리면 408 글과 자리 반환이 함께 묶인다(3회차 아스트라).
    const cleanup=async()=>{if(cleaned)return;cleaned=true;clearTimeout(idle);clearInterval(watch);active.delete(projectId);for(const handle of handles)handle.close().catch(()=>{});};
    // 준비(버킷에서 받기 · 폴더 확인 · 열기 · 상태 조회) 전체가 자리를 잡은 때부터 idleMs 안에 끝나야 한다. 넘기거나 손님이 연결을 끊으면
    // 기다림을 그만두고 칸을 돌려준다(끊긴 손님에게는 글이 닿지 않으니 같은 408 글을 쓴다, 2회차 아스트라). 멈춘 버킷 하나가 그 방의 받기를
    // 영영 막지 않게 버킷 받기가 끝나기를 기다리지 않는다 — 버킷 받기는 로컬 사본만 남기고, 늦은 실패는 받아 둔다(처리되지 않은 거부 없음).
    // 그만둔 뒤에 늦게 연 파일 손잡이는 그 자리에서 닫는다.
    const deadline=Date.now()+idleMs,stall=()=>fail('받기가 오래 멈춰 끊었어요. 다시 눌러 주세요.',408);
    const within=run=>{
      if(signal?.aborted||Date.now()>=deadline)return Promise.reject(stall());
      const work=run();work.catch(()=>{});
      let timer=null,onAbort=null;
      const stop=new Promise((_,reject)=>{timer=setTimeout(()=>reject(stall()),deadline-Date.now());timer.unref?.();onAbort=()=>reject(stall());signal?.addEventListener('abort',onAbort,{once:true});});
      return Promise.race([work,stop]).finally(()=>{clearTimeout(timer);signal?.removeEventListener('abort',onAbort);});
    };
    const gone=()=>cleaned||signal?.aborted||Date.now()>=deadline;
    try{
      const {state,summary,entries}=plan(token);
      if(state.row.id!==projectId||summary.fingerprint!==fingerprint)throw fail('그사이 받을 파일이 바뀌었어요. 다시 눌러 주세요.',409);
      // 지문 전체를 다시 만든다(파일 기록 · 안내 글 · 꾸러미 · 언어) — 요약과 받기가 같은 내용을 본다(GA5). 파일을 읽지 않고 기록만 읽는다.
      const guard=()=>{if(plan(token).summary.fingerprint!==summary.fingerprint)throw fail('받는 사이 파일이 바뀌었어요. 다시 눌러 주세요.',409);};
      await within(async()=>{
        for(const entry of entries.filter(item=>item.media)){
          if(gone())throw stall();
          guard();let handle;
          try{
            // 버킷 받기의 오류(상태가 붙은 HTTP 오류 포함)는 손님 글로 감싼다 — 401 같은 상태가 손님 화면의 연결을 끊지 않게(2회차 Fable).
            await Promise.resolve().then(()=>ensureMedia(store.directory,entry.media.diskName)).catch(()=>{throw fail('파일 하나를 읽지 못해 묶지 못했어요. 파일을 하나씩 받아 주세요.',409);});
            if(gone())throw stall();
            const directory=await lstat(dirname(entry.path));if(!directory.isDirectory()||directory.isSymbolicLink())throw new Error('directory');
            handle=await openFile(entry.path,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
            if(cleaned){await handle.close().catch(()=>{});throw stall();}
            handles.push(handle);
            const info=await handle.stat(),pathInfo=await lstat(entry.path);
            if(!info.isFile()||pathInfo.isSymbolicLink()||!sameFile(info,pathInfo)||info.size!==entry.size)throw new Error('changed');
            entry.handle=handle;entry.info=info;
          }catch(error){if(error.status)throw error;throw fail('파일 하나를 읽지 못해 묶지 못했어요. 파일을 하나씩 받아 주세요.',409);}
        }
      });
      if(gone())throw stall();
      guard();
      // 멈춘 연결 시계: 조각을 내보낼 때마다 idleMs로 다시 잰다. 첫 조각까지는 준비 기한(자리를 잡은 때 + idleMs)의 남은 시간만 준다 —
      // 준비가 오래 걸린 뒤 첫 파일의 상태 조회가 또 멈춰도 첫 조각이 자리를 잡은 때부터 idleMs를 넘기지 않게(3회차 아스트라).
      let stream=null;const arm=ms=>{clearTimeout(idle);idle=setTimeout(()=>stream?.destroy(stall()),ms);idle.unref?.();},tick=()=>arm(idleMs);
      stream=Readable.from(storeZip(entries,{guard,cleanup,tick,guardMs}),{objectMode:false,highWaterMark:64*1024});arm(Math.max(0,deadline-Date.now()));
      // 고리와 따로 도는 재검사: 연결이 밀려 고리가 멈춘 동안에도 거두기 · 세션 끝을 본다(GA3).
      watch=setInterval(()=>{try{guard();}catch(error){stream.destroy(error);}},watchMs);watch.unref?.();
      stream.once('close',()=>{void cleanup();});
      return {stream,fileName:summary.fileName,mimeType:'application/zip',contentLength:summary.contentLength};
    }catch(error){await cleanup();throw error;}
  }
  return Object.freeze({prepare,download});
}
