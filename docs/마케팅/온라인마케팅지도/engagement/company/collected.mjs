// 수집 자료(2026-12-01) — 바깥에서 모은 정보를 종류별 칸(디자인 참고 · 오픈소스 · 공모전)으로 관리자에게 보이고,
// 사람의 판단(써 볼 것 · 써 봄 · 보류 · 안 씀)을 받는다. 계약은 COLLECTED.md, 설계는 docs/디자인/수집자료_워크스페이스_20261201/설계.md.
// PC 수집 도구가 칸마다 판 하나를 통째로 올리고(snapshot) 서버는 최신 판만 둔다. 이력과 「본 것」은 PC가 갖는다.
// 서버에 쌓이는 것은 사람의 판단뿐이다. 저장은 documents 표의 두 종류라 스키마가 바뀌지 않는다.
// 남의 재료(화면 캡처 · 원문)는 회사 서버로 옮기지 않는다 — 원본 링크 · 실측 값 · PC 보관함 경로만 받는다(Fable 설계 검토 12-01 P1-3).
import {createHash} from 'node:crypto';

export const COLLECTED_KINDS=Object.freeze({snapshot:'collectedItems',decision:'collectedDecisions'});
export const COLLECTED_SECTIONS=Object.freeze(['design','opensource','contest']);
export const COLLECTED_LABELS=Object.freeze({design:'디자인 참고',opensource:'오픈소스',contest:'공모전'});
export const COLLECTED_STATUSES=Object.freeze(['써 볼 것','써 봄','보류','안 씀']);
export const COLLECTED_LIMITS=Object.freeze({rows:200,bytes:1000000,id:200,title:200,source:80,text:600,label:40,value:300,facts:16,
  reviewers:4,reviewer:24,localPath:260,note:300,url:1000,decisions:3000,futureSkewMs:5*60000,pushers:500,pusherSessionMs:8*24*3600000});
const ROW_KEYS=['id','title','url','source','collectedAt','firstSeenAt','facts','readme','take','reviewers','localPath'];
const TAKE_KEYS=['where','how','gain','cost','risk'];
const CONTROL=/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const PUSHERS_ID='pushers';
const DECIDERS_ID='deciders';

export const collectedError=(message,status,code)=>Object.assign(new Error(message),{status,code});
const invalid=field=>{throw collectedError(`수집 자료의 ${field} 값을 확인해 주세요.`,400,'SYNK_COLLECTED_INVALID');};
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function exactKeys(value,keys,required,field){
  if(!plain(value)||Object.keys(value).some(key=>!keys.includes(key))||required.some(key=>!Object.hasOwn(value,key)))invalid(field);
  return value;
}
// 짝 없는 대리 문자는 받지 않는다 — UTF-8로 바꾸면 다른 글자와 같은 바이트가 되어 판단 열쇠가 겹친다(GPT collected-backend GA3)
function text(value,max,field,{lines=true}={}){
  if(typeof value!=='string'||value.length>max||CONTROL.test(value)||!value.isWellFormed()||!lines&&/[\r\n]/.test(value))invalid(field);
  return value;
}
// 링크는 http · https만 받는다. 서버는 이 주소를 열지 않는다(화면이 새 탭으로만 연다).
export function collectedLink(value,field='url',{required=false}={}){
  text(value,COLLECTED_LIMITS.url,field,{lines:false});
  if(value==='')return required?invalid(field):'';
  let parsed;try{parsed=new URL(value);}catch{invalid(field);}
  if(!['http:','https:'].includes(parsed.protocol)||!parsed.hostname||parsed.username||parsed.password)invalid(field);
  return parsed.href;
}
// 없는 날(2026-02-30)은 Date.parse가 다음 달로 넘겨 받아 주므로, 되돌린 날이 같은지 본다(GPT collected-backend GA4)
const realDay=value=>{const ms=Date.parse(value+'T00:00:00Z');return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value;};
const day=(value,field)=>{text(value,10,field,{lines:false});if(!/^\d{4}-\d\d-\d\d$/.test(value)||!realDay(value))invalid(field);return value;};
export function collectedSection(value){if(!COLLECTED_SECTIONS.includes(value))throw collectedError('수집 칸 이름을 확인해 주세요.',404,'SYNK_COLLECTED_NOT_FOUND');return value;}
function itemId(value,field){
  text(value,COLLECTED_LIMITS.id,field,{lines:false});
  if(!value.trim())invalid(field);
  return value;
}
// 줄 하나. facts는 기계가 읽은 값(별 수 · 라이선스 SPDX · 마지막 올림 · 실측 글꼴처럼), readme는 README 인용과 대조 결과,
// take는 AI가 쓴 「어디에 · 어떻게 · 얻는 것 · 드는 일 · 걸리는 것」이다. 화면이 셋을 다른 이름으로 나눠 보인다(Fable P2-5).
export function collectedRow(raw,index=0){
  const field=`rows[${index}]`;
  exactKeys(raw,ROW_KEYS,ROW_KEYS,field);
  if(!Array.isArray(raw.facts)||raw.facts.length>COLLECTED_LIMITS.facts)invalid(field+'.facts');
  const facts=raw.facts.map((fact,i)=>{
    exactKeys(fact,['label','value'],['label','value'],`${field}.facts[${i}]`);
    const label=text(fact.label,COLLECTED_LIMITS.label,`${field}.facts[${i}].label`,{lines:false}).trim();
    if(!label)invalid(`${field}.facts[${i}].label`);
    return {label,value:text(fact.value,COLLECTED_LIMITS.value,`${field}.facts[${i}].value`,{lines:false})};
  });
  let readme=null;
  if(raw.readme!==null){
    exactKeys(raw.readme,['quote','url','matched'],['quote','url','matched'],field+'.readme');
    if(typeof raw.readme.matched!=='boolean')invalid(field+'.readme.matched');
    readme={quote:text(raw.readme.quote,COLLECTED_LIMITS.text,field+'.readme.quote'),url:collectedLink(raw.readme.url,field+'.readme.url'),matched:raw.readme.matched};
  }
  exactKeys(raw.take,TAKE_KEYS,TAKE_KEYS,field+'.take');
  const take=Object.fromEntries(TAKE_KEYS.map(key=>[key,text(raw.take[key],COLLECTED_LIMITS.text,`${field}.take.${key}`)]));
  if(!Array.isArray(raw.reviewers)||raw.reviewers.length>COLLECTED_LIMITS.reviewers)invalid(field+'.reviewers');
  const reviewers=raw.reviewers.map((name,i)=>{const value=text(name,COLLECTED_LIMITS.reviewer,`${field}.reviewers[${i}]`,{lines:false}).trim();if(!value)invalid(`${field}.reviewers[${i}]`);return value;});
  const title=text(raw.title,COLLECTED_LIMITS.title,field+'.title',{lines:false}).trim();
  if(!title)invalid(field+'.title');
  return {id:itemId(raw.id,field+'.id'),title,url:collectedLink(raw.url,field+'.url',{required:true}),
    source:text(raw.source,COLLECTED_LIMITS.source,field+'.source',{lines:false}),
    collectedAt:day(raw.collectedAt,field+'.collectedAt'),firstSeenAt:day(raw.firstSeenAt,field+'.firstSeenAt'),
    facts,readme,take,reviewers,localPath:text(raw.localPath,COLLECTED_LIMITS.localPath,field+'.localPath',{lines:false})};
}
function isoTime(value,field){
  if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)||!Number.isFinite(Date.parse(value))||!realDay(value.slice(0,10)))invalid(field);
  return Date.parse(value);
}
const canonical=value=>JSON.stringify(value,(_,entry)=>plain(entry)?Object.fromEntries(Object.keys(entry).sort().map(key=>[key,entry[key]])):entry);
const hashRows=rows=>createHash('sha256').update(canonical(rows)).digest('hex');
// 판단 문서의 열쇠: 칸 이름과 출처 열쇠의 해시. 출처 열쇠(주소 등)를 그대로 문서 id로 쓰지 않는다.
const decisionKey=(section,id)=>`${section}:${createHash('sha256').update(id).digest('hex').slice(0,40)}`;

// 세션이 아직 살아 있는지(서버 토큰 표에 그 해시의 로그인 세션이 남았는지). 읽지 못하면 살아 있다고 본다(막는 쪽으로).
function storeSessionAlive(store){
  return (hash,at)=>{try{return Boolean(store.db.prepare("SELECT 1 FROM tokens WHERE hash=? AND purpose='session' AND expiresAt>?").get(hash,at));}catch{return true;}};
}

export function createCollectedService({store,clock=()=>Date.now(),sessionAlive=storeSessionAlive(store)}){
  const nowMs=()=>{const value=clock();const ms=typeof value==='number'?value:Date.parse(value);if(!Number.isFinite(ms))throw collectedError('서버 시각을 읽지 못했어요.',500,'SYNK_COLLECTED_CLOCK');return ms;};
  const iso=ms=>new Date(ms).toISOString();
  function admin(user){
    if(!user)throw collectedError('먼저 로그인해 주세요.',401,'SYNK_COLLECTED_LOGIN');
    if(user.role!=='admin')throw collectedError('관리자만 볼 수 있어요.',403,'SYNK_COLLECTED_ADMIN');
  }
  // 올리는 쪽(PC 수집 도구)의 로그인 세션은 판단을 쓰지 못한다 — 도구가 「안 씀」으로 추천을 조용히 묻지 못하게(Fable P1-1).
  // PC 도구는 유호님 관리자 계정(작업실 자동화 자격)으로 들어오므로 계정이 아니라 세션으로 가른다(공유한 게시물 11-17과 같은 규칙).
  const sessionOf=ctx=>{const value=ctx?.session;if(typeof value!=='string'||!value)throw collectedError('로그인 상태를 다시 확인해 주세요.',401,'SYNK_COLLECTED_LOGIN');return value;};
  // 세션의 종류는 첫 행동으로 굳는다(Fable 설계 검토 12-01 「다시 설계(줄이는 쪽)」). 판을 올린 세션(pushers)은 판단을 쓰지 못하고,
  // 판단을 쓴 세션(deciders)은 판을 올리지 못한다. 그래서 「올리기 전에 쓴 판단」이라는 경우가 없다. 두 목록 모두 세션이 끝나는 때와
  // 그때부터 8일 가운데 이른 때까지 두고, 끝난 세션은 등록할 때 뺀다. 같은 계정의 다른 세션 둘로 판단하고 올리는 것은 가를 수 없다(COLLECTED.md 「한계」).
  const listOf=id=>(store.get(COLLECTED_KINDS.snapshot,id)?.sessions||[]).filter(item=>typeof item?.hash==='string'&&Date.parse(item.until)>nowMs());
  const inList=(id,hash)=>Boolean(hash)&&listOf(id).some(item=>item.hash===hash);
  const isPusher=hash=>inList(PUSHERS_ID,hash);
  function enrollIn(id,ctx,fullMessage,fullCode){
    const hash=sessionOf(ctx),now=nowMs(),expires=Date.parse(ctx.expiresAt);
    const until=iso(Math.min(Number.isFinite(expires)?expires:Infinity,now+COLLECTED_LIMITS.pusherSessionMs));
    const kept=listOf(id).filter(item=>item.hash!==hash&&sessionAlive(item.hash,iso(now)));
    if(kept.length>=COLLECTED_LIMITS.pushers)throw collectedError(fullMessage,403,fullCode);
    kept.push({hash,until,at:iso(now)});
    store.put(COLLECTED_KINDS.snapshot,id,{sessions:kept});
  }
  const snapshotOf=section=>store.get(COLLECTED_KINDS.snapshot,section);
    // 판단으로 읽는 것은 지금 상태 값이 있는 문서뿐이다 — 꼴이 다른 문서는 요약 · 화면 · PC 답 · 상한 어디에도 세지 않는다(GPT collected-backend d GA1 · GA4)
  const decisionsOf=section=>store.all(COLLECTED_KINDS.decision).filter(item=>item.section===section&&COLLECTED_STATUSES.includes(item.status));
  const decisionView=item=>item?{status:item.status,note:item.note,decidedAt:item.decidedAt}:null;

  // 칸 목록과 칸마다의 수(서랍 · 머리에 쓰는 요약). 판단 전 줄 수는 판단이 없는 줄이다.
  function sections(user){
    admin(user);
    return {sections:COLLECTED_SECTIONS.map(section=>{
      const current=snapshotOf(section),rows=current?.rows||[],decided=new Set(decisionsOf(section).map(item=>item.id));
      return {section,label:COLLECTED_LABELS[section],ready:Boolean(current),generatedAt:current?.generatedAt||null,receivedAt:current?.receivedAt||null,
        count:rows.length,undecided:rows.filter(row=>!decided.has(row.id)).length};
    })};
  }

  function view(user,section,ctx){
    admin(user);collectedSection(section);
    const current=snapshotOf(section),decided=new Map(decisionsOf(section).map(item=>[item.id,item]));
    const rows=(current?.rows||[]).map(row=>({...row,decision:decisionView(decided.get(row.id))}));
    return {section,label:COLLECTED_LABELS[section],ready:Boolean(current),generatedAt:current?.generatedAt||null,receivedAt:current?.receivedAt||null,
      canDecide:Boolean(current)&&typeof ctx?.session==='string'&&Boolean(ctx.session)&&!isPusher(ctx.session),rows};
  }

  // 사람의 판단. status ''는 판단을 지운다. 판에 있는 줄만 고를 수 있다(지우기는 판 밖 줄도 된다).
  // 지난 판단은 줄이 판 밖으로 나가도 남는다 — 「안 씀」을 다시 추천하지 않게.
  function decide(user,section,input,ctx){
    admin(user);collectedSection(section);
    const hash=sessionOf(ctx);
    exactKeys(input,['id','status','note'],['id','status'],'body');
    const id=itemId(input.id,'id');
    if(input.status!==''&&!COLLECTED_STATUSES.includes(input.status))invalid('status');
    const note=Object.hasOwn(input,'note')?text(input.note,COLLECTED_LIMITS.note,'note').trim():'';
    store.transaction(()=>{
      if(isPusher(hash))throw collectedError('수집 자료를 올리는 자동화 연결로는 고를 수 없어요.',403,'SYNK_COLLECTED_PUSHER');
      const key=decisionKey(section,id),prev=store.get(COLLECTED_KINDS.decision,key);
      if(input.status!==''&&!(snapshotOf(section)?.rows||[]).some(row=>row.id===id))throw collectedError('목록이 바뀌었어요. 새로 고침한 뒤 다시 골라 주세요.',409,'SYNK_COLLECTED_ROW_CHANGED');
      if(input.status!==''&&!prev&&decisionsOf(section).length>=COLLECTED_LIMITS.decisions)throw collectedError('이 칸의 판단이 너무 많아요. 서버 담당에게 알려 주세요.',409,'SYNK_COLLECTED_DECISIONS_FULL');
      // 이 세션은 이제 판단한 세션이다 — 판을 올리지 못한다(지우기도 판단이다)
      enrollIn(DECIDERS_ID,ctx,'판단을 남기는 연결이 너무 많이 남아 있어요. 서버 담당에게 알려 주세요.','SYNK_COLLECTED_DECIDERS_FULL');
      if(input.status==='')store.remove(COLLECTED_KINDS.decision,key);
      else store.put(COLLECTED_KINDS.decision,key,{section,id,status:input.status,note,decidedAt:iso(nowMs()),decidedBy:user.id});
    });
    return view(user,section,ctx);
  }

  // PC 수집 도구가 부른다. 칸의 판을 통째로 갈아 끼우고, 그 칸의 판단을 모두 돌려준다(PC가 「안 씀」을 다시 추천하지 않게).
  function snapshot(user,section,input,ctx){
    admin(user);collectedSection(section);
    const hash=sessionOf(ctx);
    exactKeys(input,['version','generatedAt','rows'],['version','generatedAt','rows'],'body');
    if(input.version!==1)invalid('version');
    const generated=isoTime(input.generatedAt,'generatedAt'),now=nowMs();
    if(generated>now+COLLECTED_LIMITS.futureSkewMs)invalid('generatedAt');
    if(!Array.isArray(input.rows)||input.rows.length>COLLECTED_LIMITS.rows)invalid('rows');
    const rows=input.rows.map(collectedRow),seen=new Set();
    for(const row of rows){if(seen.has(row.id))invalid('rows.id');seen.add(row.id);}
    return store.transaction(()=>{
      if(inList(DECIDERS_ID,hash))throw collectedError('판단을 남긴 연결로는 수집 자료를 올릴 수 없어요. 새로 로그인해 올려 주세요.',403,'SYNK_COLLECTED_DECIDER');
      // 판을 올리는 세션은 자동화 연결이다 — 올린 판이 옛 판이라 받지 않아도 등록한다.
      enrollIn(PUSHERS_ID,ctx,'수집 자료를 올리는 연결이 너무 많이 남아 있어요. 서버 담당에게 알려 주세요.','SYNK_COLLECTED_PUSHERS_FULL');
      const current=snapshotOf(section),at=iso(now),contentHash=hashRows(rows);
      // 겹친 두 실행에서 늦게 읽은 쪽이 먼저 온 판을 덮지 않게, 더 오래된 판은 받지 않는다.
      // 같은 시각인데 내용이 다른 판도 받지 않는다 — 앞 판을 다시 보내 뒤 판을 덮는 길을 막는다(GPT collected-backend GA2).
      const storedAt=current?Date.parse(current.generatedAt):-Infinity;
      const stale=storedAt>generated||storedAt===generated&&contentHash!==current.contentHash;
      let changed=false;
      if(!stale){
        changed=contentHash!==current?.contentHash;
        store.put(COLLECTED_KINDS.snapshot,section,{version:1,section,generatedAt:iso(generated),receivedAt:at,receivedBy:user.id,contentHash,rows:changed?rows:current.rows});
      }
      return {stored:!stale,changed,decisions:decisionsOf(section).map(item=>({id:item.id,status:item.status}))};
    });
  }

  return {sections,view,decide,snapshot};
}
