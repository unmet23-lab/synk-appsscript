// 공유한 게시물(2026-11-16) — 유호님이 텔레그램으로 공유한 게시물의 판단 결과를 관리자에게 보이고, 시안 줄의 「적용해」·「버림」 요청을 받는다.
// 계약은 TIP-SHARES.md. 회사 서버는 팁 장부(구글 시트)에 직접 닿지 않는다. PC 도구(tools/팁장부동기.js)가 줄 묶음을 올리고(snapshot),
// 단추 요청을 가져가(sync) 장부에 쓴 뒤 결과를 돌려준다. 저장은 documents 표의 두 종류뿐이라 스키마가 바뀌지 않는다.
import {createHash,randomUUID} from 'node:crypto';

export const TIP_SHARE_KINDS=Object.freeze({snapshot:'tipShares',request:'tipShareRequests',decision:'tipShareDecisions',intake:'tipShareIntakes',intakeHistory:'tipShareIntakeHistory'});
// rows · bytes: 300줄 × 줄 상한이면 넘을 수 있어 PC 도구가 오래된 줄부터 덜어 900KB 안에 맞춘다(TIP-SHARES.md). claimAfterMs: 누른 뒤 되돌릴 틈.
export const TIP_SHARE_LIMITS=Object.freeze({rows:300,results:300,bytes:1000000,summary:400,note:800,target:120,stageNote:200,draftText:300,url:1000,postId:80,futureSkewMs:5*60000,claimAfterMs:90000,pushers:500,pusherSessionMs:8*24*3600000,intakes:30,intakeBatch:2,intakeMemo:200,intakeNote:200,intakeHistory:20,intakeHistoryTtlMs:24*3600000,intakeClaimAfterMs:15000,intakeReclaimAfterMs:5*60000,intakeClaimExpireMs:60*60000,intakeLegacySyncWarnMs:15*60000});
export const TIP_VERDICTS=Object.freeze(['시안','기록','기각','']);
export const TIP_STATUSES=Object.freeze(['새로','적용 중','적용함','버림']);
export const TIP_DECISIONS=Object.freeze(['적용 중','버림']);
export const TIP_INTAKE_OUTCOMES=Object.freeze(['added','duplicate','failed']);
export const TIP_KINDS=Object.freeze(['디자인 참고','AI 작업 팁','도구·서비스','기타','']);
// 화면에 보이는 진행. PC 도구가 장부 상태와 카드 상태로 정한다(카드가 이긴다, TIP-SHARES.md 「줄 하나를 만드는 규칙」).
export const TIP_STAGES=Object.freeze(['판단 전','기록','기각','시안 차례','시안 만드는 중','시안 나옴','적용 중','적용함','보류','버림']);
const ROW_KEYS=['row','postId','sharedAt','url','summary','kind','target','verdict','note','status','stage','stageNote','draft'];
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const UUID_RE=/^[0-9a-f-]{36}$/;
const INTAKE_IG_HOSTS=new Set(['instagram.com','www.instagram.com','m.instagram.com']);
const INTAKE_YT_HOSTS=new Set(['youtube.com','www.youtube.com','m.youtube.com','youtu.be']);
const SNAPSHOT_ID='snapshot';
// 장부를 올리거나 요청을 가져간 계정 목록. 스냅숏과 따로 두고 한 번 오른 계정은 빼지 않는다(다른 관리자가 sync를 불러도 밀려나지 않게).
const PUSHERS_ID='pushers';
const INTAKE_TURN_ID='intakeTurn';
const INTAKE_SYNC_META_ID='intakeSyncMeta';

export const tipShareError=(message,status,code)=>Object.assign(new Error(message),{status,code});
const invalid=field=>{throw tipShareError(`공유한 게시물 자료의 ${field} 값을 확인해 주세요.`,400,'SYNK_TIP_INVALID');};
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function exactKeys(value,keys,required,field){
  if(!plain(value)||Object.keys(value).some(key=>!keys.includes(key))||required.some(key=>!Object.hasOwn(value,key)))invalid(field);
  return value;
}
function text(value,max,field,{lines=true}={}){
  if(typeof value!=='string'||value.length>max||CONTROL.test(value)||!lines&&/[\r\n]/.test(value))invalid(field);
  return value;
}
// 링크는 http · https만 받는다. 서버는 이 주소를 열지 않는다(화면이 새 탭으로만 연다).
export function tipLink(value,field='url'){
  text(value,TIP_SHARE_LIMITS.url,field,{lines:false});
  if(value==='')return '';
  let parsed;try{parsed=new URL(value);}catch{invalid(field);}
  if(!['http:','https:'].includes(parsed.protocol)||!parsed.hostname||parsed.username||parsed.password)invalid(field);
  return parsed.href;
}
// 직접 공유 주소는 집 PC가 수집기를 돌리므로 https · 포트 없음 · Instagram/YouTube 게시물·영상 주소만 허용한다(Fable 설계 검토 P1-1 · P1-2).
const IG_RESERVED_POST_IDS=new Set(['audio','reel','reels','p','tv','share']);
function ytTimeParam(parsed){
  const raw=String(parsed.searchParams.get('t')||parsed.searchParams.get('start')||'').trim();
  if(!raw||raw.length>16)return '';
  return /^(?:\d+s?|\d+h(?:\d+m)?(?:\d+s)?|\d+m(?:\d+s)?)$/i.test(raw)?raw:'';
}
function intakePlatform(key){
  if(!key)return '';
  if(key.startsWith('ig'))return 'ig';
  if(key.startsWith('yt'))return 'yt';
  return '';
}
// 허용 목록으로 주소를 정규화(watch?v= · t/start · img_index 보존)하고 중복 판정용 key(ig:<shortcode> · ig-share:<token> · yt:<id>)를 분리해 돌려준다.
export function tipIntakeLink(value,field='url',{allowHttp=false}={}){
  if(typeof value!=='string')invalid(field);
  const trimmed=value.trim();
  if(!trimmed)invalid(field);
  text(trimmed,TIP_SHARE_LIMITS.url,field,{lines:false});
  let parsed;try{parsed=new URL(trimmed);}catch{invalid(field);}
  const protocols=allowHttp?['https:','http:']:['https:'];
  if(!protocols.includes(parsed.protocol)||!parsed.hostname||parsed.port||parsed.username||parsed.password)invalid(field);
  const host=parsed.hostname.toLowerCase();
  if(INTAKE_IG_HOSTS.has(host)){
    const share=/^\/share\/(?:(p|reel|reels|tv)\/)?([A-Za-z0-9_-]{1,80})\/?$/i.exec(parsed.pathname);
    if(share){
      const token=share[2];
      if(IG_RESERVED_POST_IDS.has(token.toLowerCase()))throw tipShareError('인스타그램 게시물이나 릴스 주소를 넣어 주세요.',400,'SYNK_TIP_INVALID');
      const sub=share[1]?`${share[1].toLowerCase()==='reels'?'reel':share[1].toLowerCase()}/`:'';
      const idx=parsed.searchParams.get('img_index');
      const qs=idx&&/^\d{1,3}$/.test(idx)?`?img_index=${idx}`:'';
      return {url:`https://www.instagram.com/share/${sub}${token}/${qs}`,key:`ig-share:${token}`,postId:token};
    }
    const m=/^\/(?:[A-Za-z0-9._]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]{1,80})\/?$/i.exec(parsed.pathname);
    if(!m||IG_RESERVED_POST_IDS.has(m[2].toLowerCase()))throw tipShareError('인스타그램 게시물이나 릴스 주소를 넣어 주세요.',400,'SYNK_TIP_INVALID');
    const kind=m[1].toLowerCase()==='reels'?'reel':m[1].toLowerCase();
    const postId=m[2];
    const idx=parsed.searchParams.get('img_index');
    const qs=idx&&/^\d{1,3}$/.test(idx)?`?img_index=${idx}`:'';
    return {url:`https://www.instagram.com/${kind}/${postId}/${qs}`,key:`ig:${postId}`,postId};
  }
  if(INTAKE_YT_HOSTS.has(host)){
    let postId='',kind='watch';
    if(host==='youtu.be'){
      const m=/^\/([A-Za-z0-9_-]{1,80})\/?$/.exec(parsed.pathname);
      if(!m)throw tipShareError('유튜브 영상 주소를 넣어 주세요.',400,'SYNK_TIP_INVALID');
      postId=m[1];
    }else if(/^\/watch\/?$/.test(parsed.pathname)){
      const v=parsed.searchParams.get('v')||'';
      if(!/^[A-Za-z0-9_-]{1,80}$/.test(v))throw tipShareError('유튜브 영상 주소를 넣어 주세요.',400,'SYNK_TIP_INVALID');
      postId=v;
    }else{
      const m=/^\/(shorts|live|embed)\/([A-Za-z0-9_-]{1,80})\/?$/i.exec(parsed.pathname);
      if(!m)throw tipShareError('유튜브 영상이나 쇼츠 주소를 넣어 주세요.',400,'SYNK_TIP_INVALID');
      kind=m[1].toLowerCase();postId=m[2];
    }
    // /embed/에 end가 있으면 watch?v=로 바꿀 때 종료 시각이 사라지고, /embed/를 그대로 열면 no-referrer 새 탭에서 YouTube 오류 153이 난다(GPT r2 GA3·GA4).
    if(!allowHttp&&kind==='embed'&&String(parsed.searchParams.get('end')||'').trim()){
      throw tipShareError('종료 시각(end)이 포함된 유튜브 임베드 주소는 새 탭에서 재생되지 않아요. 일반 유튜브 영상 주소를 넣어 주세요.',400,'SYNK_TIP_INVALID');
    }
    const tParam=ytTimeParam(parsed);
    const url=kind==='shorts'
      ?`https://www.youtube.com/shorts/${postId}${tParam?`?t=${tParam}`:''}`
      :`https://www.youtube.com/watch?v=${postId}${tParam?`&t=${tParam}`:''}`;
    return {url,key:`yt:${postId}`,postId};
  }
  throw tipShareError('인스타그램이나 유튜브 주소만 공유할 수 있어요.',400,'SYNK_TIP_INVALID');
}
function safeIntakeKey(rawUrl){
  if(!rawUrl)return null;
  try{return tipIntakeLink(rawUrl,'url',{allowHttp:true});}catch{return null;}
}
function rowNumber(value,field='row'){if(!Number.isSafeInteger(value)||value<2||value>1000000)invalid(field);return value;}
function postIdValue(value,field='postId'){text(value,TIP_SHARE_LIMITS.postId,field,{lines:false});if(!/^[A-Za-z0-9_-]*$/.test(value))invalid(field);return value;}
function draftValue(value,field){
  if(value===null)return null;
  if(!plain(value)||Object.keys(value).length!==1)invalid(field);
  if(Object.hasOwn(value,'url')){const url=tipLink(value.url,field+'.url');if(!url)invalid(field+'.url');return {url};}
  if(Object.hasOwn(value,'text')){const label=text(value.text,TIP_SHARE_LIMITS.draftText,field+'.text',{lines:false}).trim();if(!label)invalid(field+'.text');return {text:label};}
  invalid(field);
}
export function tipRow(raw,index=0){
  const field=`rows[${index}]`;
  exactKeys(raw,ROW_KEYS,ROW_KEYS,field);
  const sharedAt=text(raw.sharedAt,16,field+'.sharedAt',{lines:false});
  if(sharedAt&&!/^\d{4}-\d{2}-\d{2}(?: \d{1,2}:\d{2})?$/.test(sharedAt))invalid(field+'.sharedAt');
  if(!TIP_KINDS.includes(raw.kind))invalid(field+'.kind');
  if(!TIP_VERDICTS.includes(raw.verdict))invalid(field+'.verdict');
  if(!TIP_STATUSES.includes(raw.status))invalid(field+'.status');
  if(!TIP_STAGES.includes(raw.stage))invalid(field+'.stage');
  const draft=draftValue(raw.draft,field+'.draft');
  if(raw.verdict!=='시안'&&draft)invalid(field+'.draft');
  if(raw.stage==='시안 나옴'&&(!draft||raw.verdict!=='시안'))invalid(field+'.stage');
  if(['시안 차례','시안 만드는 중'].includes(raw.stage)&&raw.verdict!=='시안')invalid(field+'.stage');
  return {row:rowNumber(raw.row,field+'.row'),postId:postIdValue(raw.postId,field+'.postId'),sharedAt,url:tipLink(raw.url,field+'.url'),
    summary:text(raw.summary,TIP_SHARE_LIMITS.summary,field+'.summary'),kind:raw.kind,target:text(raw.target,TIP_SHARE_LIMITS.target,field+'.target',{lines:false}),
    verdict:raw.verdict,note:text(raw.note,TIP_SHARE_LIMITS.note,field+'.note'),status:raw.status,stage:raw.stage,
    stageNote:text(raw.stageNote,TIP_SHARE_LIMITS.stageNote,field+'.stageNote',{lines:false}),draft};
}
function isoTime(value,field){
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)||!Number.isFinite(Date.parse(value)))invalid(field);
  return Date.parse(value);
}
const canonical=value=>JSON.stringify(value,(_,entry)=>plain(entry)?Object.fromEntries(Object.keys(entry).sort().map(key=>[key,entry[key]])):entry);
const hashRows=rows=>createHash('sha256').update(canonical(rows)).digest('hex');
// 단추를 둘 줄: 시안이 나왔고(진행 「시안 나옴」) 장부 상태가 새로인 줄.
// 게시물ID가 빈 줄은 고르지 못한다. 장부 웹앱이 줄 번호와 게시물ID를 함께 맞춰 쓰는데, 빈 ID끼리는 줄이 밀려도 같아 보이기 때문이다.
export const tipDecidable=row=>row.stage==='시안 나옴'&&row.verdict==='시안'&&Boolean(row.draft)&&row.status==='새로'&&row.postId!=='';


// 세션이 아직 살아 있는지(서버 토큰 표에 그 해시의 로그인 세션이 남았는지). 읽지 못하면 살아 있다고 본다(막는 쪽으로).
function storeSessionAlive(store){
  return (hash,at)=>{try{return Boolean(store.db.prepare("SELECT 1 FROM tokens WHERE hash=? AND purpose='session' AND expiresAt>?").get(hash,at));}catch{return true;}};
}

export function createTipSharesService({store,clock=()=>Date.now(),sessionAlive=storeSessionAlive(store)}){
  // 회사 서버의 clock은 ISO 글을, 시험은 숫자를 줄 수 있다.
  const nowMs=()=>{const value=clock();const ms=typeof value==='number'?value:Date.parse(value);if(!Number.isFinite(ms))throw tipShareError('서버 시각을 읽지 못했어요.',500,'SYNK_TIP_CLOCK');return ms;};
  const iso=ms=>new Date(ms).toISOString();
  function admin(user){
    if(!user)throw tipShareError('먼저 로그인해 주세요.',401,'SYNK_TIP_LOGIN');
    if(user.role!=='admin')throw tipShareError('관리자만 볼 수 있어요.',403,'SYNK_TIP_ADMIN');
  }
  const snapshot=()=>store.get(TIP_SHARE_KINDS.snapshot,SNAPSHOT_ID);
  const requests=()=>store.all(TIP_SHARE_KINDS.request);
  const openIntakes=()=>store.all(TIP_SHARE_KINDS.intake);
  const historyIntakes=()=>store.all(TIP_SHARE_KINDS.intakeHistory);
  const requestFor=(row,postId)=>requests().find(item=>item.row===row&&item.postId===postId)||null;
  const pendingView=item=>item?{to:item.to,requestedAt:item.requestedAt,claimed:Boolean(item.claimedAt)}:null;
  const intakeExpired=(item,now)=>Boolean(item.claimedAt)&&now-Date.parse(item.claimedAt)>=TIP_SHARE_LIMITS.intakeClaimExpireMs;
  const intakeView=item=>({id:item.id,url:item.url,memo:item.memo||'',createdAt:item.createdAt,claimed:Boolean(item.claimedAt)});
  const historyView=item=>({id:item.id,url:item.url,memo:item.memo||'',outcome:item.outcome,row:item.row??null,note:item.note||'',createdAt:item.createdAt,settledAt:item.settledAt});
  const intakeExpiredAt=item=>iso(Date.parse(item.claimedAt)+TIP_SHARE_LIMITS.intakeClaimExpireMs);
  const expiredHistoryEntry=item=>({id:item.id,url:item.url,key:item.key,memo:item.memo||'',outcome:'failed',row:null,note:'PC에서 60분 동안 응답이 없어 실패로 정리했어요. 다시 보내실 수 있어요.',createdAt:item.createdAt,settledAt:intakeExpiredAt(item),expired:true,claimToken:item.claimToken||null});
  const syncMeta=()=>store.get(TIP_SHARE_KINDS.snapshot,INTAKE_SYNC_META_ID)||null;
  function confirmLegacyCycle(prev,cycleAt){
    const cycleMs=Date.parse(cycleAt);
    const prevCycleMs=prev.lastLegacyCycleAt?Date.parse(prev.lastLegacyCycleAt):NaN;
    const continuous=Boolean(prev.legacySyncSince)&&Number.isFinite(prevCycleMs)&&cycleMs-prevCycleMs<TIP_SHARE_LIMITS.intakeLegacySyncWarnMs;
    return {
      legacySyncSince:continuous?prev.legacySyncSince:cycleAt,
      lastLegacyCycleAt:cycleAt,
      legacySyncCount:continuous?(prev.legacySyncCount||0)+1:1,
    };
  }
  // 구형 PC는 /sync → /snapshot을 /sync/intakes 없이 연속 반복한다.
  // /sync 호출 자체에서는 신형 PC가 바로 이어 /sync/intakes를 부를 수 있으므로 구형 판정을 확정하지 않고,
  // 15분 이상 끊김 없이 이어진 구형 주기가 확인됐을 때만 실패 이력으로 안내한다(GPT r1 GA3 · r2 GA1).
  function recordSyncMeta(at,kind){
    const prev=syncMeta()||{};
    const atMs=Date.parse(at);
    if(kind==='syncIntakes'){
      const next={lastSyncAt:at,lastIntakeSyncAt:at,pendingLegacySyncAt:null,legacySyncSince:null,lastLegacyCycleAt:null,legacySyncCount:0};
      store.put(TIP_SHARE_KINDS.snapshot,INTAKE_SYNC_META_ID,next);
      return next;
    }
    if(kind==='sync'){
      let legacy={legacySyncSince:prev.legacySyncSince||null,lastLegacyCycleAt:prev.lastLegacyCycleAt||null,legacySyncCount:prev.legacySyncCount||0};
      const pendingMs=prev.pendingLegacySyncAt?Date.parse(prev.pendingLegacySyncAt):NaN;
      const lastCycleMs=prev.lastLegacyCycleAt?Date.parse(prev.lastLegacyCycleAt):NaN;
      if(Number.isFinite(pendingMs)&&atMs-pendingMs<TIP_SHARE_LIMITS.intakeLegacySyncWarnMs){
        legacy=confirmLegacyCycle(prev,prev.pendingLegacySyncAt);
      }else if(Number.isFinite(lastCycleMs)&&atMs-lastCycleMs>=TIP_SHARE_LIMITS.intakeLegacySyncWarnMs){
        legacy={legacySyncSince:null,lastLegacyCycleAt:null,legacySyncCount:0};
      }
      const next={lastSyncAt:at,lastIntakeSyncAt:prev.lastIntakeSyncAt||null,pendingLegacySyncAt:at,...legacy};
      store.put(TIP_SHARE_KINDS.snapshot,INTAKE_SYNC_META_ID,next);
      return next;
    }
    const lastIntakeMs=prev.lastIntakeSyncAt?Date.parse(prev.lastIntakeSyncAt):NaN;
    const isLegacyCycle=Boolean(prev.pendingLegacySyncAt)||!Number.isFinite(lastIntakeMs)||atMs-lastIntakeMs>=TIP_SHARE_LIMITS.intakeLegacySyncWarnMs;
    const legacy=isLegacyCycle?confirmLegacyCycle(prev,at):{legacySyncSince:null,lastLegacyCycleAt:null,legacySyncCount:0};
    const next={lastSyncAt:at,lastIntakeSyncAt:prev.lastIntakeSyncAt||null,pendingLegacySyncAt:null,...legacy};
    store.put(TIP_SHARE_KINDS.snapshot,INTAKE_SYNC_META_ID,next);
    return next;
  }
  const legacyPcIntakeStuck=(item,now,meta)=>{
    if(item.claimedAt||!meta?.legacySyncSince||!meta?.lastLegacyCycleAt)return false;
    if((meta.legacySyncCount||0)<2)return false;
    const createdMs=Date.parse(item.createdAt),sinceMs=Date.parse(meta.legacySyncSince),lastMs=Date.parse(meta.lastLegacyCycleAt);
    if(now-lastMs>=TIP_SHARE_LIMITS.intakeLegacySyncWarnMs)return false;
    const startMs=Math.max(createdMs,sinceMs);
    return now-createdMs>=TIP_SHARE_LIMITS.intakeLegacySyncWarnMs&&lastMs-startMs>=TIP_SHARE_LIMITS.intakeLegacySyncWarnMs;
  };
  const legacyHistoryEntry=(item,meta)=>({id:item.id,url:item.url,key:item.key,memo:item.memo||'',outcome:'failed',row:null,note:'PC 동기화 도구가 구형이라 링크를 가져가지 못했어요. PC 운영 사본을 갱신한 뒤 다시 보내 주세요.',createdAt:item.createdAt,settledAt:meta.lastLegacyCycleAt,expired:false,claimToken:null});
  const rowMatchesIntake=(row,key,postId)=>{
    const parsed=row.url?safeIntakeKey(row.url):null;
    if(parsed&&parsed.key===key)return true;
    const rowPlat=intakePlatform(parsed?.key),intakePlat=intakePlatform(key);
    if(rowPlat&&intakePlat&&rowPlat!==intakePlat)return false;
    // 줄의 주소가 인스타 공유 주소(ig-share:)이고 postId에 리다이렉트 뒤 숏코드가 저장된 경우만 보조 비교한다(GPT GA5 · Fable CA2).
    if(parsed&&!parsed.key.startsWith('ig-share:')&&!key.startsWith('ig-share:'))return false;
    return Boolean(row.postId)&&row.postId===postId;
  };
  function pruneIntakeHistory(now){
    const all=historyIntakes().slice().sort((a,b)=>String(b.settledAt||'').localeCompare(String(a.settledAt||'')));
    for(let i=0;i<all.length;i++){
      const item=all[i];
      const stale=now-Date.parse(item.settledAt)>TIP_SHARE_LIMITS.intakeHistoryTtlMs;
      if(stale||i>=TIP_SHARE_LIMITS.intakeHistory)store.remove(TIP_SHARE_KINDS.intakeHistory,item.id);
    }
  }
  function settleExpiredIntakes(now,{checkLegacy=true}={}){
    const meta=checkLegacy?syncMeta():null;
    for(const item of openIntakes()){
      if(intakeExpired(item,now)){
        store.remove(TIP_SHARE_KINDS.intake,item.id);
        store.put(TIP_SHARE_KINDS.intakeHistory,item.id,expiredHistoryEntry(item));
      }else if(checkLegacy&&legacyPcIntakeStuck(item,now,meta)){
        store.remove(TIP_SHARE_KINDS.intake,item.id);
        store.put(TIP_SHARE_KINDS.intakeHistory,item.id,legacyHistoryEntry(item,meta));
      }
    }
    // 만료 이동이 없는 회차에도 24시간 지난 이력 문서를 DB에서 실제로 정리한다(GPT GA5 · Fable CA5).
    pruneIntakeHistory(now);
  }
  // 자료를 올리고 요청을 가져가는 쪽(PC 도구)의 로그인 세션은 시안을 고를 수 없다 — 도구가 스스로 적용을 승인하지 못하게.
  // 계정이 아니라 세션으로 가른다(11-17). PC 도구는 유호님이 Workspace에 로그인하시는 계정(작업실 예약 도구의 자격)으로 들어가므로,
  // 계정으로 막으면 유호님이 브라우저에서도 고를 수 없게 된다. 같은 계정이라도 도구가 올린 세션만 막고, 브라우저 세션은 고를 수 있다.
  // 앞 판이 계정으로 적은 목록(ids, 스냅숏 안 pushers)은 읽지 않는다. 각 세션은 그 세션이 끝나는 때와 올린 때부터 8일 가운데
  // 이른 때까지 막는다. 살아 있는 세션은 밀어내지 않는다 — 밀려난 도구 세션의 쿠키로 고를 수 있게 되므로(GPT GA1).
  // 도구는 회차 끝에 로그아웃하므로, 등록할 때 끝난 세션(만료 · 로그아웃)을 지워 목록을 작게 둔다. 그래도 살아 있는 세션이
  // pushers개에 이르면 새 세션의 sync · snapshot을 거절한다(막는 쪽으로 멈춘다).
  const sessionOf=ctx=>{const value=ctx?.session;if(typeof value!=='string'||!value)throw tipShareError('로그인 상태를 다시 확인해 주세요.',401,'SYNK_TIP_LOGIN');return value;};
  const pusherEntries=now=>(store.get(TIP_SHARE_KINDS.snapshot,PUSHERS_ID)?.sessions||[]).filter(item=>typeof item?.hash==='string'&&Date.parse(item.until)>now);
  const isPusher=hash=>Boolean(hash)&&pusherEntries(nowMs()).some(item=>item.hash===hash);
  function enroll(ctx){
    const hash=sessionOf(ctx),now=nowMs(),expires=Date.parse(ctx.expiresAt);
    const until=iso(Math.min(Number.isFinite(expires)?expires:Infinity,now+TIP_SHARE_LIMITS.pusherSessionMs));
    const kept=pusherEntries(now).filter(item=>item.hash!==hash&&sessionAlive(item.hash,iso(now)));
    if(kept.length>=TIP_SHARE_LIMITS.pushers)throw tipShareError('장부를 올리는 연결이 너무 많이 남아 있어요. 서버 담당에게 알려 주세요.',403,'SYNK_TIP_PUSHERS_FULL');
    kept.push({hash,until,at:iso(now)});
    store.put(TIP_SHARE_KINDS.snapshot,PUSHERS_ID,{sessions:kept});
    return new Set(kept.map(item=>item.hash));
  }
  // 정리된 요청의 마지막 결과를 줄마다 하나 남긴다(누가 언제 무엇을 골랐는지, 장부에 옮겼는지).
  function settle(item,outcome,at){
    store.remove(TIP_SHARE_KINDS.request,item.id);
    store.put(TIP_SHARE_KINDS.decision,String(item.row),{row:item.row,postId:item.postId,to:item.to,requestedAt:item.requestedAt,requestedBy:item.requestedBy,settledAt:at,outcome});
  }

  function workspace(user,ctx){
    admin(user);
    const now=nowMs();
    const current=snapshot(),open=requests(),decisions=new Map(store.all(TIP_SHARE_KINDS.decision).map(item=>[item.row,item]));
    const rows=(current?.rows||[]).slice().sort((a,b)=>b.row-a.row).map(row=>{
      const pending=open.find(item=>item.row===row.row&&item.postId===row.postId)||null;
      const decided=decisions.get(row.row);
      return {...row,decidable:tipDecidable(row),pending:pendingView(pending),
        decision:decided&&decided.postId===row.postId?{to:decided.to,requestedAt:decided.requestedAt,outcome:decided.outcome}:null};
    });
    const meta=syncMeta();
    const allIntakes=openIntakes();
    const activeIntakes=allIntakes.filter(item=>!intakeExpired(item,now)&&!legacyPcIntakeStuck(item,now,meta)).sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''))).map(intakeView);
    const expiredViews=allIntakes.filter(item=>intakeExpired(item,now)).map(expiredHistoryEntry);
    const legacyViews=allIntakes.filter(item=>!intakeExpired(item,now)&&legacyPcIntakeStuck(item,now,meta)).map(item=>legacyHistoryEntry(item,meta));
    const intakeHistory=[...historyIntakes(),...expiredViews,...legacyViews]
      .filter(item=>now-Date.parse(item.settledAt)<=TIP_SHARE_LIMITS.intakeHistoryTtlMs)
      .sort((a,b)=>String(b.settledAt||'').localeCompare(String(a.settledAt||'')))
      .slice(0,TIP_SHARE_LIMITS.intakeHistory)
      .map(historyView);
    const hasHumanSession=typeof ctx?.session==='string'&&Boolean(ctx.session)&&!isPusher(ctx.session);
    return {ready:Boolean(current),generatedAt:current?.generatedAt||null,receivedAt:current?.receivedAt||null,
      canDecide:Boolean(current)&&hasHumanSession,canShare:hasHumanSession,waiting:rows.filter(row=>row.decidable&&!row.pending).length,rows,intakes:activeIntakes,intakeHistory};
  }

  function intake(user,input,ctx){
    admin(user);
    const hash=sessionOf(ctx);
    exactKeys(input,['url','memo'],['url'],'body');
    const {url,key,postId}=tipIntakeLink(input.url,'url');
    const memo=input.memo===undefined?'':text(input.memo,TIP_SHARE_LIMITS.intakeMemo,'memo',{lines:false}).trim();
    const now=nowMs();
    store.transaction(()=>{
      if(isPusher(hash))throw tipShareError('장부를 올리는 자동화 연결로는 링크를 공유할 수 없어요.',403,'SYNK_TIP_PUSHER');
      settleExpiredIntakes(now);
      const open=openIntakes();
      if(open.some(item=>item.key===key))throw tipShareError('이미 공유 대기 중인 게시물이에요.',409,'SYNK_TIP_INTAKE_DUPLICATE');
      const currentRows=snapshot()?.rows||[];
      if(currentRows.some(row=>rowMatchesIntake(row,key,postId)))throw tipShareError('이미 장부에 올라와 있는 게시물이에요.',409,'SYNK_TIP_INTAKE_DUPLICATE');
      if(open.length>=TIP_SHARE_LIMITS.intakes)throw tipShareError('대기 중인 링크가 가득 찼어요. 잠시 뒤 다시 시도해 주세요.',409,'SYNK_TIP_INTAKES_FULL');
      const id=randomUUID();
      store.put(TIP_SHARE_KINDS.intake,id,{id,url,key,postId,memo,createdAt:iso(now),createdBy:user.id,createdSession:hash,claimedAt:null,claimedBy:null});
    });
    return workspace(user,ctx);
  }

  function cancelIntake(user,input,ctx){
    admin(user);
    const hash=sessionOf(ctx);
    exactKeys(input,['id'],['id'],'body');
    if(typeof input.id!=='string'||!UUID_RE.test(input.id))invalid('id');
    const now=nowMs();
    store.transaction(()=>{
      if(isPusher(hash))throw tipShareError('장부를 올리는 자동화 연결로는 공유를 취소할 수 없어요.',403,'SYNK_TIP_PUSHER');
      settleExpiredIntakes(now);
      const found=store.get(TIP_SHARE_KINDS.intake,input.id);
      if(!found)throw tipShareError('취소할 공유 대기가 없어요. 새로 고침해 주세요.',404,'SYNK_TIP_NO_INTAKE');
      if(found.claimedAt)throw tipShareError('PC가 이미 내려받는 중이라 취소할 수 없어요.',409,'SYNK_TIP_INTAKE_CLAIMED');
      store.remove(TIP_SHARE_KINDS.intake,found.id);
    });
    return workspace(user,ctx);
  }

  function rowRef(input){
    exactKeys(input,['row','postId','to'],['row','postId'],'body');
    return {row:rowNumber(input.row),postId:postIdValue(input.postId)};
  }

  function decide(user,input,ctx){
    admin(user);
    const hash=sessionOf(ctx);
    const {row,postId}=rowRef(input);
    if(!TIP_DECISIONS.includes(input.to))invalid('to');
    store.transaction(()=>{
      if(isPusher(hash))throw tipShareError('장부를 올리는 자동화 연결로는 고를 수 없어요.',403,'SYNK_TIP_PUSHER');
      const current=snapshot()?.rows||[];
      const found=current.find(item=>item.row===row&&item.postId===postId);
      if(!found)throw tipShareError('장부가 바뀌었어요. 새로 고침한 뒤 다시 골라 주세요.',409,'SYNK_TIP_ROW_CHANGED');
      if(!tipDecidable(found))throw tipShareError('이 줄은 지금 고를 수 있는 시안이 아니에요. 새로 고침해 주세요.',409,'SYNK_TIP_NOT_DECIDABLE');
      if(requests().some(item=>item.row===row&&item.postId===postId))throw tipShareError('이 시안은 이미 골랐어요.',409,'SYNK_TIP_ALREADY_DECIDED');
      const id=randomUUID();
      store.put(TIP_SHARE_KINDS.request,id,{id,row,postId,to:input.to,from:'새로',requestedAt:iso(nowMs()),requestedBy:user.id,requestedSession:hash,claimedAt:null,claimedBy:null});
    });
    return workspace(user,ctx);
  }

  function cancel(user,input,ctx){
    admin(user);
    const hash=sessionOf(ctx);
    const {row,postId}=rowRef(input);
    if(Object.hasOwn(input,'to'))invalid('to');
    store.transaction(()=>{
      if(isPusher(hash))throw tipShareError('장부를 올리는 자동화 연결로는 되돌릴 수 없어요.',403,'SYNK_TIP_PUSHER');
      const found=requestFor(row,postId);
      if(!found)throw tipShareError('되돌릴 선택이 없어요. 새로 고침해 주세요.',404,'SYNK_TIP_NO_REQUEST');
      if(found.claimedAt)throw tipShareError('벌써 장부로 옮기는 중이라 여기서는 되돌릴 수 없어요. 장부의 상태 칸에서 바꿔 주세요.',409,'SYNK_TIP_CLAIMED');
      store.remove(TIP_SHARE_KINDS.request,found.id);
    });
    return workspace(user,ctx);
  }

  // PC 도구가 부른다. 누른 지 claimAfterMs가 지난 요청만 가져감으로 표시하고(그 전에는 화면에서 되돌릴 수 있다),
  // 결과를 아직 못 받은 요청을 모두 돌려준다(앞 회차에 가져간 것도 다시).
  // 링크 접수는 구형 PC가 모르고 수거해 묶지 않도록 별도 경로(/sync/intakes)에서만 배정한다(GPT TIP-03 · Fable P2-4).
  function sync(user,input,ctx){
    admin(user);
    sessionOf(ctx);
    exactKeys(input,['version'],['version'],'body');if(input.version!==1)invalid('version');
    const now=nowMs(),at=iso(now);
    const claimed=store.transaction(()=>{
      // 줄을 올리는 세션이 그 전에 고르거나 공유한 것은 가져가지 않고 지운다(올리기 전에 스스로 넣고 가져가는 길을 막는다).
      const blocked=enroll(ctx);
      recordSyncMeta(at,'sync');
      // 신형 PC는 /sync 직후 /sync/intakes를 부르므로 여기서는 구형 PC 만료 정리를 돌리지 않는다(GPT r2 GA1).
      settleExpiredIntakes(now,{checkLegacy:false});
      for(const item of openIntakes()){
        if(!item.claimedAt&&blocked.has(item.createdSession))store.remove(TIP_SHARE_KINDS.intake,item.id);
      }
      return requests().flatMap(item=>{
        if(!item.claimedAt&&blocked.has(item.requestedSession)){store.remove(TIP_SHARE_KINDS.request,item.id);return [];}
        if(item.claimedAt)return [item];
        if(now-Date.parse(item.requestedAt)<TIP_SHARE_LIMITS.claimAfterMs)return [];
        const next={...item,claimedAt:at,claimedBy:user.id};store.put(TIP_SHARE_KINDS.request,item.id,next);return [next];
      });
    });
    return {requests:claimed.sort((a,b)=>a.requestedAt.localeCompare(b.requestedAt)).map(item=>({id:item.id,row:item.row,postId:item.postId,from:item.from,to:item.to,requestedAt:item.requestedAt})),
      generatedAt:snapshot()?.generatedAt||null};
  }

  // 신형 PC 도구만 부른다. intakeClaimAfterMs(15초)가 지난 미수거 건과 5분 임대가 지난 수거 건을 회차당 최대 intakeBatch(2건)까지
  // 새 claimToken으로 배정해, 겹친 실행의 늦은 실패가 먼저 확정된 결과를 덮어쓰지 못하게 한다(GPT TIP-03 · TIP-08).
  function syncIntakes(user,input,ctx){
    admin(user);
    sessionOf(ctx);
    exactKeys(input,['version'],['version'],'body');if(input.version!==1)invalid('version');
    const now=nowMs(),at=iso(now);
    const claimedIntakes=store.transaction(()=>{
      const blocked=enroll(ctx);
      recordSyncMeta(at,'syncIntakes');
      settleExpiredIntakes(now);
      const sorted=openIntakes().slice().sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
      const reclaimable=[];
      const candidates=[];
      for(const item of sorted){
        if(!item.claimedAt&&blocked.has(item.createdSession)){store.remove(TIP_SHARE_KINDS.intake,item.id);continue;}
        if(item.claimedAt){
          const leasedAt=Date.parse(item.lastClaimedAt||item.claimedAt);
          const remainingMs=Date.parse(item.claimedAt)+TIP_SHARE_LIMITS.intakeClaimExpireMs-now;
          // 60분 만료까지 5분(intakeReclaimAfterMs) 미만 남았으면 중도 만료될 새 임대를 발급하지 않는다(GPT GA2).
          if((!item.claimToken||now-leasedAt>=TIP_SHARE_LIMITS.intakeReclaimAfterMs)&&remainingMs>=TIP_SHARE_LIMITS.intakeReclaimAfterMs)reclaimable.push(item);
        }else if(now-Date.parse(item.createdAt)>=TIP_SHARE_LIMITS.intakeClaimAfterMs){
          candidates.push(item);
        }
      }
      // 재시도 줄은 가장 오래 전에 시도한 건(lastClaimedAt)부터, 같은 회차에 함께 배정된 두 건은 뒤 슬롯(lastClaimedSlot 큰 쪽)부터 돌려
      // 첫 건이 시간 예산을 다 써도 두 번째 건이 굶지 않게 매 회차 1번 자리를 교대한다(Fable 설계 검토 · GPT GA1).
      reclaimable.sort((a,b)=>String(a.lastClaimedAt||a.claimedAt||'').localeCompare(String(b.lastClaimedAt||b.claimedAt||''))||((b.lastClaimedSlot??-1)-(a.lastClaimedSlot??-1)));
      // 신규 접수(candidates)와 임대 만료 재시도(reclaimable)가 함께 있으면 매 회차 1번 슬롯을 번갈아 배정해
      // 첫 건이 오래 걸려 2번 슬롯이 이월되는 환경에서도 어느 쪽도 굶지 않게 한다(Fable CA1 · GPT GA4).
      const turnDoc=store.get(TIP_SHARE_KINDS.snapshot,INTAKE_TURN_ID);
      const reclaimFirst=Boolean(turnDoc?.reclaimFirst);
      const batch=[];
      let ci=0,ri=0;
      const firstIsReclaim=reclaimFirst&&reclaimable.length>0&&candidates.length>0;
      if(reclaimable.length>0&&candidates.length>0){
        store.put(TIP_SHARE_KINDS.snapshot,INTAKE_TURN_ID,{reclaimFirst:!reclaimFirst,at});
      }
      while(batch.length<TIP_SHARE_LIMITS.intakeBatch&&(ci<candidates.length||ri<reclaimable.length)){
        const pair=firstIsReclaim
          ?[ri<reclaimable.length?reclaimable[ri++]:null,ci<candidates.length?candidates[ci++]:null]
          :[ci<candidates.length?candidates[ci++]:null,ri<reclaimable.length?reclaimable[ri++]:null];
        for(const item of pair){
          if(!item)continue;
          if(batch.length>=TIP_SHARE_LIMITS.intakeBatch)break;
          const claimToken=randomUUID();
          const next={...item,claimedAt:item.claimedAt||at,lastClaimedAt:at,lastClaimedSlot:batch.length,claimedBy:user.id,claimToken};
          store.put(TIP_SHARE_KINDS.intake,item.id,next);
          batch.push(next);
        }
      }
      return batch;
    });
    return {
      intakes:claimedIntakes.map(item=>({id:item.id,url:item.url,memo:item.memo||'',createdAt:item.createdAt,claimToken:item.claimToken})),
      generatedAt:snapshot()?.generatedAt||null,
    };
  }

  function snapshotInput(user,input,ctx){
    admin(user);
    sessionOf(ctx);
    exactKeys(input,['version','generatedAt','rows','results','intakeResults'],['version','generatedAt','rows','results'],'body');
    if(input.version!==1)invalid('version');
    const generated=isoTime(input.generatedAt,'generatedAt'),now=nowMs();
    if(generated>now+TIP_SHARE_LIMITS.futureSkewMs)invalid('generatedAt');
    if(!Array.isArray(input.rows)||input.rows.length>TIP_SHARE_LIMITS.rows)invalid('rows');
    if(!Array.isArray(input.results)||input.results.length>TIP_SHARE_LIMITS.results)invalid('results');
    const rows=input.rows.map(tipRow),seen=new Set();
    for(const row of rows){if(seen.has(row.row))invalid('rows.row');seen.add(row.row);}
    rows.sort((a,b)=>b.row-a.row);
    const results=input.results.map((raw,index)=>{
      exactKeys(raw,['id','outcome','current'],['id','outcome'],`results[${index}]`);
      if(typeof raw.id!=='string'||!UUID_RE.test(raw.id))invalid(`results[${index}].id`);
      if(!['applied','conflict'].includes(raw.outcome))invalid(`results[${index}].outcome`);
      if(Object.hasOwn(raw,'current')&&!TIP_STATUSES.includes(raw.current))invalid(`results[${index}].current`);
      return raw;
    });
    let intakeResults=[];
    if(Object.hasOwn(input,'intakeResults')){
      if(!Array.isArray(input.intakeResults)||input.intakeResults.length>TIP_SHARE_LIMITS.intakes)invalid('intakeResults');
      intakeResults=input.intakeResults.map((raw,index)=>{
        const field=`intakeResults[${index}]`;
        exactKeys(raw,['id','outcome','row','note','claimToken'],['id','outcome'],field);
        if(typeof raw.id!=='string'||!UUID_RE.test(raw.id))invalid(`${field}.id`);
        if(!TIP_INTAKE_OUTCOMES.includes(raw.outcome))invalid(`${field}.outcome`);
        const row=Object.hasOwn(raw,'row')&&raw.row!==null?rowNumber(raw.row,`${field}.row`):null;
        const note=Object.hasOwn(raw,'note')?text(raw.note,TIP_SHARE_LIMITS.intakeNote,`${field}.note`,{lines:false}).trim():'';
        let claimToken=null;
        if(Object.hasOwn(raw,'claimToken')&&raw.claimToken!==null){
          if(typeof raw.claimToken!=='string'||!UUID_RE.test(raw.claimToken))invalid(`${field}.claimToken`);
          claimToken=raw.claimToken;
        }
        return {id:raw.id,outcome:raw.outcome,row,note,claimToken};
      });
    }
    return store.transaction(()=>{
      enroll(ctx);
      const at=iso(now);let settled=0;
      recordSyncMeta(at,'snapshot');
      settleExpiredIntakes(now);
      const current=snapshot();
      // 겹친 두 실행(5분 회차와 바로 부르는 고리)에서 늦게 읽은 쪽이 먼저 온 판을 덮지 않게, 더 오래된 판은 줄을 바꾸지 않는다(결과는 위에서 이미 받았다).
      const stale=Boolean(current&&Date.parse(current.generatedAt)>generated);
      for(const result of results){const found=store.get(TIP_SHARE_KINDS.request,result.id);if(found?.claimedAt){settle(found,result.outcome,at);settled++;}}
      let intakeTouched=false;
      const settleDuplicateOpen=(key,excludeId,rowNum)=>{
        for(const other of openIntakes()){
          if(other.id===excludeId||other.claimedAt||other.key!==key)continue;
          store.remove(TIP_SHARE_KINDS.intake,other.id);
          store.put(TIP_SHARE_KINDS.intakeHistory,other.id,{id:other.id,url:other.url,key:other.key,memo:other.memo||'',outcome:'duplicate',row:rowNum,note:rowNum?`${rowNum}행에 이미 반영됐어요.`:'이미 장부에 반영됐어요.',createdAt:other.createdAt,settledAt:at,expired:false,claimToken:null});
          intakeTouched=true;
        }
      };
      const rowConfirmsIntake=(key,postId,rowNum)=>{
        if(rows.some(entry=>rowMatchesIntake(entry,key,postId)))return true;
        if(!key.startsWith('ig-share:')||rowNum===null)return false;
        const atRow=rows.find(entry=>entry.row===rowNum);
        return Boolean(atRow&&intakePlatform(safeIntakeKey(atRow.url)?.key)==='ig');
      };
      for(const ir of intakeResults){
        const found=store.get(TIP_SHARE_KINDS.intake,ir.id);
        if(found?.claimedAt){
          if(!found.claimToken||ir.claimToken!==found.claimToken)continue;
          store.remove(TIP_SHARE_KINDS.intake,found.id);
          store.put(TIP_SHARE_KINDS.intakeHistory,found.id,{id:found.id,url:found.url,key:found.key,memo:found.memo||'',outcome:ir.outcome,row:ir.row,note:ir.note,createdAt:found.createdAt,settledAt:at,expired:false,claimToken:found.claimToken});
          if(!stale&&(ir.outcome==='added'||ir.outcome==='duplicate')&&rowConfirmsIntake(found.key,found.postId,ir.row))settleDuplicateOpen(found.key,found.id,ir.row);
          intakeTouched=true;
          continue;
        }
        // 이미 PC가 확정한 이력(expired!==true)은 늦은 실패로 덮어쓰지 않고, 서버가 만든 60분 만료 이력만 유효한 claimToken으로 갱신한다(GPT TIP-08).
        // 최신 판(!stale)이고 해당 게시물이 이번 스냅숏에 살아 있을 때만 같은 링크로 다시 들어온 미수거 중복 접수를 함께 정리한다(GPT r1 GA2 · r2 GA2).
        const prev=store.get(TIP_SHARE_KINDS.intakeHistory,ir.id);
        if(prev&&prev.expired===true&&Boolean(prev.claimToken)&&ir.claimToken===prev.claimToken){
          store.put(TIP_SHARE_KINDS.intakeHistory,prev.id,{...prev,outcome:ir.outcome,row:ir.row,note:ir.note,settledAt:at,expired:false});
          if(!stale&&(ir.outcome==='added'||ir.outcome==='duplicate')&&rowConfirmsIntake(prev.key,prev.postId||'',ir.row))settleDuplicateOpen(prev.key,prev.id,ir.row);
          intakeTouched=true;
        }
      }
      let changed=false;
      if(!stale){
        const contentHash=hashRows(rows);changed=contentHash!==current?.contentHash;
        store.put(TIP_SHARE_KINDS.snapshot,SNAPSHOT_ID,{version:1,generatedAt:iso(generated),receivedAt:at,receivedBy:user.id,contentHash,rows:changed?rows:current.rows});
        // 장부에서 이미 새로가 아닌 줄(옮겨졌거나 사람이 바꾼 줄)의 요청은 정리한다. 판에 없는 줄의 요청은 그대로 둔다 —
        // PC가 보내는 판은 새것부터 300줄 · 900KB까지라 줄이 판 밖으로 밀렸을 수 있다. 그런 요청은 PC가 가져가 장부에 쓸 때
        // 장부 웹앱이 줄 번호와 게시물ID로 가려 옮김이나 어긋남으로 정리한다.
        for(const item of requests()){
          const row=rows.find(entry=>entry.row===item.row&&entry.postId===item.postId);
          if(row&&row.status!=='새로'){settle(item,row.status===item.to?'applied':'conflict',at);settled++;}
        }
        // 새 스냅숏에 이미 올라온 게시물과 같은 미수거 접수는 중복 대기열로 남기지 않고 정리한다(GPT GA2).
        for(const item of openIntakes()){
          if(item.claimedAt)continue;
          const matched=rows.find(entry=>rowMatchesIntake(entry,item.key,item.postId));
          if(matched){
            store.remove(TIP_SHARE_KINDS.intake,item.id);
            store.put(TIP_SHARE_KINDS.intakeHistory,item.id,{id:item.id,url:item.url,key:item.key,memo:item.memo||'',outcome:'duplicate',row:matched.row,note:`${matched.row}행에 이미 올라와 있어요.`,createdAt:item.createdAt,settledAt:at,expired:false,claimToken:null});
            intakeTouched=true;
          }
        }
      }
      if(intakeTouched)pruneIntakeHistory(now);
      return {stored:!stale,changed,settled,open:requests().length};
    });
  }

  function badgeCount(user){
    admin(user);
    const current=snapshot();
    if(!current?.rows?.length)return {waiting:0};
    const openKeys=new Set(requests().map(item=>`${item.row}\0${item.postId}`));
    let waiting=0;
    for(const row of current.rows)if(tipDecidable(row)&&!openKeys.has(`${row.row}\0${row.postId}`))waiting++;
    return {waiting};
  }

  return {workspace,badgeCount,decide,cancel,intake,cancelIntake,sync,syncIntakes,snapshot:snapshotInput};
}
