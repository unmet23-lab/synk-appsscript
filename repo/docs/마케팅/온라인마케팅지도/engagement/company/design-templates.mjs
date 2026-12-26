// 솔리오 디자인부 공동 템플릿 카탈로그(2026-12-08). 정본은 docs/설계_솔리오_디자인부_공동템플릿_20261208.md 4·5절, 계약 요약은 COLLECTED.md.
// - 원장은 documents 표 네 종류다(마이그레이션 없음): designTemplateMeta/catalog(전역 번호 · 제외 목록 번호 · 고객 카탈로그 판),
//   designTemplateItems/<templateId>(승격 · 수동 템플릿, 300개), designTemplateIdempotency/<requestId>(수동 등록 멱등),
//   designDeletedSources/<sha256(sourceId) 40자리>(삭제 · 재수집 차단, 비연결 활성 3,000 + 템플릿 연결 300).
// - collectedDecisions(사람 판단)는 여기서 읽지도 쓰지도 않는다. 세션 가르기(pusher/decider)는 collected.mjs의 도우미를 같은 트랜잭션 안에서 쓴다.
// - 모든 생성 · 수정 · 삭제 · 복원 · 참조 정리는 revision = ++meta.nextSeq를 쓴다. 고객에게 나가는 DTO가 실제로 바뀔 때만 catalogRevision · etag가 바뀐다.
// - 남의 사이트 원문 · 캡처는 받지 않는다. 템플릿은 사람이 정리한 추상 설계도(blueprint)뿐이다(설계 4.1).
import {createHash,randomBytes} from 'node:crypto';
import {collectedError,collectedLink,DESIGN_TEMPLATE_KINDS as KINDS,designSourceKey,designTemplateIdOf,designMetaOf,putDesignMeta,designActiveDeletedIds} from './collected.mjs';

// 솔리오 PC 앱(desktop/src/solio-member-file.cjs 15 · 17행)과 한 글자도 다르지 않은 제어 문자 · 비밀값 꼴. 앱의 cleanTemplate도 같은 꼴로 본다.
export const DESIGN_CONTROL=/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/;
export const DESIGN_SECRET=/(?:^|[^A-Za-z0-9])(?:sk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{10,})|-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/;
export const DESIGN_TEMPLATE_LIMITS=Object.freeze({items:300,published:60,pinned:12,unlinkedExclusions:3000,itemBytes:6144,catalogBytes:307200,rowSnapshotBytes:8192,
  recentPurged:500,purgeBatch:100,title:60,summary:140,siteTypes:4,moodTags:6,moodTag:20,layoutArchetype:60,sectionFlow:8,sectionFlowMin:3,section:60,
  typography:100,rules:4,rule:140,adminNote:300,reason:200,origin:60,sourceId:200});
export const DESIGN_SITE_TYPES=Object.freeze(['brand','product','service','portfolio']);
export const DESIGN_TARGETS=Object.freeze(['homepage']);
const SURFACE_TONES=['light','dark','mixed'],DENSITIES=['airy','balanced','compact'],RADIUS_STYLES=['sharp','soft','pill'],PALETTE_KEYS=['surface','ink','accent'];
const TEMPLATE_ID=/^tpl_[a-z0-9][a-z0-9_-]{3,47}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX=/^#[0-9A-Fa-f]{6}$/;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const SAVE_KEYS=['id','sourceId','requestId','expectedRevision','title','summary','siteTypes','targets','moodTags','blueprint','adminNote','publish'];
const BLUEPRINT_KEYS=['layoutArchetype','sectionFlow','visualSystem','typography','designRules'];
const UNTITLED='제목 확인 필요';
// 최악 직렬화 모양을 잴 때 쓰는 가장 긴 판 번호(카탈로그 바이트는 자릿수가 늘어도 넘치지 않게 잰다)
const WORST_REVISION=Number.MAX_SAFE_INTEGER;
// 고객 응답의 updatedAt이 아직 한 번도 바뀌지 않았을 때 쓰는 고정 시각
const EPOCH='1970-01-01T00:00:00.000Z';

const error=(message,status,code,extra={})=>Object.assign(collectedError(message,status,code),extra);
const invalid=field=>{throw error(`공동 템플릿의 ${field} 값을 확인해 주세요.`,400,'SYNK_DESIGN_TPL_INVALID',{field});};
const conflict=()=>error('다른 화면에서 먼저 바뀌었습니다. 최신 내용을 다시 불러온 뒤 저장해 주세요.',409,'SYNK_DESIGN_TPL_CONFLICT');
const deletedError=()=>error('솔리오 디자인부 제공에서 삭제한 항목이에요. 초안으로 되살린 뒤 다시 다뤄 주세요.',409,'SYNK_DESIGN_TPL_DELETED');
const rowChanged=()=>error('목록이 바뀌었어요. 새로 고침한 뒤 다시 골라 주세요.',409,'SYNK_COLLECTED_ROW_CHANGED');
const storageFull=()=>error('공동 템플릿 원장이 가득 찼어요(300개). 삭제한 템플릿을 완전히 비운 뒤 다시 해 주세요.',409,'SYNK_DESIGN_TPL_STORAGE_FULL');
const exclusionsFull=()=>error('재수집 차단 목록이 가득 찼어요(3,000개). 삭제됨 보기에서 차단 목록을 비운 뒤 다시 해 주세요.',409,'SYNK_DESIGN_TPL_EXCLUSIONS_FULL');
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const sha256=value=>createHash('sha256').update(value).digest('hex');
const canonical=value=>JSON.stringify(value,(_,entry)=>plain(entry)?Object.fromEntries(Object.keys(entry).sort().map(key=>[key,entry[key]])):entry);
const bytes=value=>Buffer.byteLength(JSON.stringify(value),'utf8');
function exactKeys(value,keys,field){if(!plain(value)||Object.keys(value).some(key=>!keys.includes(key)))invalid(field);return value;}

// 글 칸 하나(서버 게이트 · 앱 수신 같은 기준): 문자열, 앞뒤 빈칸을 뺀 UTF-16 길이 min~max, 제어 문자 · 짝 없는 대리 문자 · 비밀값 금지
export function designText(value,{min=0,max,field}){
  if(typeof value!=='string')invalid(field);
  const out=value.trim();
  if(out.length<min||out.length>max||DESIGN_CONTROL.test(out)||!out.isWellFormed()||DESIGN_SECRET.test(out))invalid(field);
  return out;
}
function textList(value,{max,itemMax,field}){
  if(!Array.isArray(value)||value.length>max)invalid(field);
  return value.map((item,i)=>designText(item,{min:1,max:itemMax,field:`${field}[${i}]`}));
}
function oneOf(value,list,field){if(!list.includes(value))invalid(field);return value;}

// 설계도(blueprint). 빠진 칸은 빈 값 · 기본값으로 채운다. 모르는 칸 · 모르는 참고 색 열쇠는 받지 않는다.
export function designBlueprint(raw,field='blueprint'){
  const value=raw===undefined?{}:exactKeys(raw,BLUEPRINT_KEYS,field);
  const visual=value.visualSystem===undefined?{}:exactKeys(value.visualSystem,['surfaceTone','density','radiusStyle','paletteHint'],field+'.visualSystem');
  const visualSystem={surfaceTone:oneOf(visual.surfaceTone??'light',SURFACE_TONES,field+'.visualSystem.surfaceTone'),
    density:oneOf(visual.density??'balanced',DENSITIES,field+'.visualSystem.density'),radiusStyle:oneOf(visual.radiusStyle??'soft',RADIUS_STYLES,field+'.visualSystem.radiusStyle')};
  if(visual.paletteHint!==undefined&&visual.paletteHint!==null){
    const hint=exactKeys(visual.paletteHint,PALETTE_KEYS,field+'.visualSystem.paletteHint');
    const out={};
    for(const key of PALETTE_KEYS)if(Object.hasOwn(hint,key)){if(typeof hint[key]!=='string'||!HEX.test(hint[key]))invalid(`${field}.visualSystem.paletteHint.${key}`);out[key]=hint[key].toUpperCase();}
    if(Object.keys(out).length)visualSystem.paletteHint=out;
  }
  const typo=value.typography===undefined?{}:exactKeys(value.typography,['heroScale','bodyReadability','hierarchyNote'],field+'.typography');
  const rules=value.designRules===undefined?{}:exactKeys(value.designRules,['adopt','avoid'],field+'.designRules');
  const L=DESIGN_TEMPLATE_LIMITS;
  return {
    layoutArchetype:designText(value.layoutArchetype??'',{max:L.layoutArchetype,field:field+'.layoutArchetype'}),
    sectionFlow:textList(value.sectionFlow??[],{max:L.sectionFlow,itemMax:L.section,field:field+'.sectionFlow'}),
    visualSystem,
    typography:{heroScale:designText(typo.heroScale??'',{max:L.typography,field:field+'.typography.heroScale'}),
      bodyReadability:designText(typo.bodyReadability??'',{max:L.typography,field:field+'.typography.bodyReadability'}),
      hierarchyNote:designText(typo.hierarchyNote??'',{max:L.typography,field:field+'.typography.hierarchyNote'})},
    designRules:{adopt:textList(rules.adopt??[],{max:L.rules,itemMax:L.rule,field:field+'.designRules.adopt'}),
      avoid:textList(rules.avoid??[],{max:L.rules,itemMax:L.rule,field:field+'.designRules.avoid'})},
  };
}
function siteTypesOf(value){
  if(!Array.isArray(value)||value.length>DESIGN_TEMPLATE_LIMITS.siteTypes||new Set(value).size!==value.length)invalid('siteTypes');
  return value.map((item,i)=>oneOf(item,DESIGN_SITE_TYPES,`siteTypes[${i}]`));
}
// 1차 쓰기는 홈페이지 하나만 받는다(브랜딩은 후속 장). 앱 수신은 순방향 호환으로 'homepage' 포함만 거른다.
function targetsOf(value){
  if(!Array.isArray(value)||value.length!==1||value[0]!=='homepage')invalid('targets');
  return ['homepage'];
}

// 게시 완성도 7대 필수 칸(설계 4.4). 빠진 칸 이름 목록을 돌려준다.
export function designMissingFields(doc){
  const missing=[],bp=doc.blueprint||{};
  if(!(doc.title?.length>=1))missing.push('title');
  if(!(doc.summary?.length>=1))missing.push('summary');
  if(!(doc.siteTypes?.length>=1))missing.push('siteTypes');
  if(!(bp.layoutArchetype?.length>=1))missing.push('blueprint.layoutArchetype');
  if(!(bp.sectionFlow?.length>=DESIGN_TEMPLATE_LIMITS.sectionFlowMin))missing.push('blueprint.sectionFlow');
  if(!(bp.typography?.heroScale?.length>=1))missing.push('blueprint.typography.heroScale');
  if(!(bp.designRules?.adopt?.length>=1))missing.push('blueprint.designRules.adopt');
  if(!(bp.designRules?.avoid?.length>=1))missing.push('blueprint.designRules.avoid');
  return missing;
}

// 고정 순서의 가장 큰 값(고정 12개를 1..12로 정규화해 둔다, GPT 6.2 SOL MAX GD4)
const WORST_PIN_ORDER=12;
// 고객 DTO(화이트리스트). worst면 고정 모양 둘(pinned:false · pinOrder:null과 pinned:true · pinOrder:12) 가운데
// 직렬화가 더 긴 쪽으로 만든다. 그래서 고정 여부 · 순서가 어떻게 바뀌어도 실제 응답은 잰 크기를 넘지 않는다.
export function designTemplateDto(doc,{worst=false}={}){
  const dto=pinned=>({id:doc.id,title:doc.title,summary:doc.summary,siteTypes:[...doc.siteTypes],targets:[...doc.targets],moodTags:[...doc.moodTags],
    pinned:pinned.pinned,pinOrder:pinned.pinOrder,
    blueprint:doc.blueprint,provenance:{origin:doc.provenance.origin,collectedAt:doc.provenance.collectedAt},publishedAt:doc.publishedAt});
  if(!worst)return dto({pinned:doc.pinned===true,pinOrder:doc.pinned===true&&Number.isSafeInteger(doc.pinOrder)?doc.pinOrder:null});
  const loose=dto({pinned:false,pinOrder:null}),tight=dto({pinned:true,pinOrder:WORST_PIN_ORDER});
  return bytes(tight)>bytes(loose)?tight:loose;
}
// 고정 먼저 → 고정 순서 오름차순 → 게시 시각 내림차순 → id 사전순
export function designCatalogOrder(a,b){
  if(a.pinned!==b.pinned)return a.pinned?-1:1;
  if(a.pinned&&b.pinned&&a.pinOrder!==b.pinOrder)return (a.pinOrder??Infinity)-(b.pinOrder??Infinity);
  if(a.publishedAt!==b.publishedAt)return String(b.publishedAt).localeCompare(String(a.publishedAt));
  return a.id<b.id?-1:a.id>b.id?1:0;
}
const isServed=doc=>doc?.status==='published'&&Array.isArray(doc.targets)&&doc.targets.includes('homepage');
const servedDtos=docs=>docs.filter(isServed).map(doc=>designTemplateDto(doc)).sort(designCatalogOrder);
// 최악 모양 카탈로그 전체 바이트(가장 긴 정책 이름 · 판 번호 · 게시 항목 모두 pinned:false)
const worstCatalogBytes=docs=>bytes({version:1,accessMode:'entitlement',catalogRevision:WORST_REVISION,updatedAt:EPOCH,templates:docs.filter(isServed).map(doc=>designTemplateDto(doc,{worst:true}))});
const hashOf=dtos=>sha256(canonical(dtos));
export const designBaseEtag=(revision,hash)=>`"dtpl-v1-${revision}-${hash.slice(0,16)}"`;
export const designPolicyEtag=(mode,revision,hash)=>`"dtpl-v1-${mode==='entitlement'?'e':'o'}-${revision}-${hash.slice(0,16)}"`;

// 차단 원장에 남기는 한 줄 그림(rowSnapshot). 수집 줄 · 템플릿 어디서 만들어도 같은 꼴 · 같은 8KB 안이다(설계 4.2).
const stripControl=value=>typeof value==='string'?value.replace(new RegExp(DESIGN_CONTROL.source,'g'),' ').replace(/\s+/g,' ').trim():'';
function cut(value,max){
  let out=value.slice(0,max);
  if(/[\ud800-\udbff]$/.test(out))out=out.slice(0,-1);
  return out.isWellFormed()?out:out.toWellFormed().replace(/�/g,'');
}
const safeLine=(value,max)=>{const out=cut(stripControl(value),max).trim();return DESIGN_SECRET.test(out)?'':out;};
// 주소 쿼리 · 해시에 실린 비밀값은 원장(sourceUrl · 차단 그림)에 남기지 않는다(GPT 6.2 SOL MAX GD2).
// 쿼리나 해시 어느 한쪽에라도 이름이 민감한 파라미터나 비밀값 꼴이 있으면 쿼리 · 해시를 둘 다 벗기고, 호스트 · 경로에 비밀값 꼴이 있으면 주소를 비운다.
// 이름은 낱말 단위로 본다(Fable 2.4절 · GPT r3 GA6): camelCase와 _ · - · / · ? 같은 구분자로 낱말을 나눠, 어간(token · secret · passw · session 등)을
// 품은 낱말이나 짧은 민감 낱말(key · auth · sig · pass · code · otp · pin 등) 자체만 민감하다. keyword · author · design · keyboard는 지나간다.
const SENSITIVE_STEM=/token|secret|passw|passphrase|passcode|pwd|jwt|bearer|credential|cookie|session|signature|apikey|oauth|authorization|accesskey|secretkey|privatekey|authkey|signingkey|csrf|xsrf/;
const SENSITIVE_WORD=new Set(['key','keys','auth','sig','sign','pass','code','otp','pin','sid']);
export const designSensitiveName=name=>String(name).replace(/([a-z0-9])([A-Z])/g,'$1 $2').toLowerCase()
  .split(/[^a-z0-9]+/).filter(Boolean).some(w=>SENSITIVE_STEM.test(w)||SENSITIVE_WORD.has(w));
export const DESIGN_SENSITIVE_PARAM=Object.freeze({test:designSensitiveName});
function sensitivePart(part){
  if(!part)return false;
  let decoded=part;
  try{decoded=decodeURIComponent(part.replace(/\+/g,' '));}catch{return true;}
  if(DESIGN_SECRET.test(part)||DESIGN_SECRET.test(decoded))return true;
  for(const [key,value] of new URLSearchParams(part))if((value!==''&&designSensitiveName(key))||DESIGN_SECRET.test(value))return true;
  return false;
}
export function designSafeUrl(value){
  let link;
  try{link=collectedLink(String(value??''),'url');}catch{return '';}
  if(!link)return '';
  const parsed=new URL(link);
  let host=parsed.host+parsed.pathname;
  try{host=decodeURIComponent(host);}catch{return '';}
  if(DESIGN_SECRET.test(parsed.host+parsed.pathname)||DESIGN_SECRET.test(host))return '';
  if(sensitivePart(parsed.search.slice(1))||sensitivePart(parsed.hash.slice(1))){parsed.search='';parsed.hash='';}
  return parsed.href;
}
const safeUrl=designSafeUrl;
// 2026-13-01 같은 없는 달 · 날은 Date.parse가 NaN이라 toISOString이 RangeError를 던진다 — 먼저 유한한지 본다(GPT 6.2 SOL MAX GD3)
export const designRealDay=value=>{
  if(typeof value!=='string'||!DAY.test(value))return false;
  const ms=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===value;
};
const realDay=designRealDay;
export function designRowSnapshot(raw,today){
  const titleRaw=cut(stripControl(raw?.title),DESIGN_TEMPLATE_LIMITS.title).trim();
  const out={title:!titleRaw||DESIGN_SECRET.test(titleRaw)?UNTITLED:titleRaw,source:safeLine(raw?.source,80),url:cut(safeUrl(raw?.url),1000),
    collectedAt:realDay(raw?.collectedAt)?raw.collectedAt:today,summary:safeLine(raw?.summary,140),
    facts:(Array.isArray(raw?.facts)?raw.facts:[]).slice(0,16).map(fact=>({label:safeLine(fact?.label,40),value:safeLine(fact?.value,300)})).filter(fact=>fact.label),
    take:Object.fromEntries(['where','how','gain','cost','risk'].map(key=>[key,safeLine(raw?.take?.[key],600)]))};
  while(bytes(out)>DESIGN_TEMPLATE_LIMITS.rowSnapshotBytes&&out.facts.length)out.facts.pop();
  if(bytes(out)>DESIGN_TEMPLATE_LIMITS.rowSnapshotBytes)for(const key of Object.keys(out.take))out.take[key]=cut(out.take[key],200).trim();
  return out;
}

export function createDesignTemplatesService({store,collected,clock=()=>Date.now()}){
  if(!collected||typeof collected.assertNotPusher!=='function'||typeof collected.enrollDecider!=='function')throw new Error('design templates need the collected service helpers');
  const nowMs=()=>{const value=clock();const ms=typeof value==='number'?value:Date.parse(value);if(!Number.isFinite(ms))throw error('서버 시각을 읽지 못했어요.',500,'SYNK_COLLECTED_CLOCK');return ms;};
  const iso=()=>new Date(nowMs()).toISOString();
  // 서울 날짜(수동 등록 · 차단 그림의 날짜 기본값)
  const today=()=>new Date(nowMs()+9*3600e3).toISOString().slice(0,10);
  function admin(user){
    if(!user)throw error('먼저 로그인해 주세요.',401,'SYNK_COLLECTED_LOGIN');
    if(user.role!=='admin')throw error('관리자만 볼 수 있어요.',403,'SYNK_COLLECTED_ADMIN');
  }
  const items=()=>store.all(KINDS.items).filter(doc=>typeof doc?.id==='string');
  const itemOf=id=>typeof id==='string'?store.get(KINDS.items,id):null;
  const deletedOf=sourceId=>store.get(KINDS.deleted,designSourceKey(sourceId));
  const putItem=doc=>store.put(KINDS.items,doc.id,doc);
  const putDeleted=doc=>store.put(KINDS.deleted,designSourceKey(doc.sourceId),doc);
  const unlinkedCount=()=>store.all(KINDS.deleted).filter(doc=>doc?.active===true&&doc.templateId===null).length;
  const rowOf=sourceId=>(collected.snapshotOf('design')?.rows||[]).find(row=>row.id===sourceId)||null;
  const seq=meta=>(meta.nextSeq+=1);
  const sourceIdOf=(value,field='sourceId')=>{
    if(typeof value!=='string'||!value.trim()||value.length>DESIGN_TEMPLATE_LIMITS.sourceId||DESIGN_CONTROL.test(value)||!value.isWellFormed())invalid(field);
    return value;
  };
  const revisionOf=(value,field='expectedRevision')=>{if(!Number.isSafeInteger(value)||value<0)invalid(field);return value;};
  const templateIdOf=value=>{if(typeof value!=='string'||!TEMPLATE_ID.test(value))invalid('id');return value;};
  // 본문의 sourceId: 없음(또는 undefined)은 undefined, 명시한 null은 「수동 템플릿」 주장 null, 문자열은 출처 id(GPT 6.2 SOL MAX GD1 · GE1).
  // null을 「생략」으로 읽지 않는다 — { id, sourceId: null }이 출처 있는 템플릿을 가리키면 400이다.
  const sourceClaimOf=input=>!Object.hasOwn(input,'sourceId')||input.sourceId===undefined?undefined:input.sourceId===null?null:sourceIdOf(input.sourceId);
  // id로 찾은 문서와 본문의 sourceId 주장이 맞는지(null 주장은 수동 템플릿만, 문자열 주장은 같은 출처만)
  const sameSource=(doc,claim)=>{if(claim!==undefined&&(typeof doc.sourceId==='string'?doc.sourceId:null)!==claim)invalid('sourceId');};

  // 카탈로그 메타 다시 세기: 고객 DTO 집합의 해시가 바뀐 때만 catalogRevision · updatedAt · etag를 바꾼다. 수 · 바이트는 늘 지금 값이다.
  function refreshCatalog(meta,all){
    const dtos=servedDtos(all),hash=hashOf(dtos);
    const previous=meta.catalogHash??hashOf([]);
    if(hash!==previous){meta.catalogRevision+=1;meta.updatedAt=iso();}
    meta.catalogHash=hash;meta.etag=designBaseEtag(meta.catalogRevision,hash);
    meta.publishedCount=all.filter(doc=>doc.status==='published').length;
    meta.pinnedCount=all.filter(doc=>doc.status==='published'&&doc.pinned===true).length;
    meta.catalogBytes=worstCatalogBytes(all);
  }
  // 쓰기 공통: 관리자 · 같은 트랜잭션 안의 pusher 차단 · decider 등록 · 메타 갱신. fn이 던지면 원장 넷 모두 되돌아간다.
  function write(user,ctx,fn){
    admin(user);
    return store.transaction(()=>{
      collected.assertNotPusher(ctx);
      const meta=designMetaOf(store);
      const result=fn(meta);
      collected.enrollDecider(ctx);
      refreshCatalog(meta,items());
      putDesignMeta(store,meta);
      return {...result,meta:metaView(meta)};
    });
  }
  // 게시 게이트: 완성도 7대 칸 · 최악 1건 6KB · 동시 게시 60개 · 고정 12개 · 최악 전체 300KB. candidate는 저장할 문서(게시 상태).
  function publishGate(candidate){
    const missing=designMissingFields(candidate);
    if(missing.length)throw error('공동 제공을 켜려면 템플릿 이름, 한 줄 설명, 사이트 성격, 레이아웃 유형, 섹션 흐름 3개 이상, 제목 글자 위계, 가져올 점과 피할 점을 먼저 채워 주세요.',422,'SYNK_DESIGN_TPL_INCOMPLETE',{missingFields:missing});
    const itemBytes=bytes(designTemplateDto(candidate,{worst:true}));
    if(itemBytes>DESIGN_TEMPLATE_LIMITS.itemBytes)throw error('템플릿 한 건이 너무 커요. 설명을 줄여 주세요.',422,'SYNK_DESIGN_TPL_ITEM_TOO_BIG',{itemBytes,maxItemBytes:DESIGN_TEMPLATE_LIMITS.itemBytes});
    const all=items().filter(doc=>doc.id!==candidate.id).concat(candidate);
    const published=all.filter(doc=>doc.status==='published');
    if(published.length>DESIGN_TEMPLATE_LIMITS.published)throw error('동시에 제공할 수 있는 템플릿은 60개까지예요. 쓰지 않는 템플릿을 내려 주세요.',409,'SYNK_DESIGN_TPL_PUBLISHED_FULL');
    if(published.filter(doc=>doc.pinned===true).length>DESIGN_TEMPLATE_LIMITS.pinned)throw error('상단 고정은 12개까지예요.',409,'SYNK_DESIGN_TPL_PINNED_FULL');
    const catalogBytes=worstCatalogBytes(all);
    if(catalogBytes>DESIGN_TEMPLATE_LIMITS.catalogBytes)throw error('제공 중인 템플릿 전체 용량이 한도를 넘었습니다. 쓰지 않는 템플릿을 내리거나 설명을 줄여 주세요.',409,'SYNK_DESIGN_TPL_CATALOG_TOO_BIG',{catalogBytes,maxCatalogBytes:DESIGN_TEMPLATE_LIMITS.catalogBytes});
  }
  function metaView(meta){
    const all=items(),deleted=store.all(KINDS.deleted);
    return {nextSeq:meta.nextSeq,exclusionsSeq:meta.exclusionsSeq,catalogRevision:meta.catalogRevision,etag:meta.etag??designBaseEtag(meta.catalogRevision,meta.catalogHash??hashOf(servedDtos(all))),
      publishedCount:all.filter(doc=>doc.status==='published').length,pinnedCount:all.filter(doc=>doc.status==='published'&&doc.pinned===true).length,
      draftCount:all.filter(doc=>doc.status==='draft').length,deletedCount:all.filter(doc=>doc.status==='deleted').length,itemCount:all.length,maxItems:DESIGN_TEMPLATE_LIMITS.items,
      unlinkedExclusionCount:deleted.filter(doc=>doc?.active===true&&doc.templateId===null).length,maxUnlinkedExclusions:DESIGN_TEMPLATE_LIMITS.unlinkedExclusions,
      catalogBytes:worstCatalogBytes(all),maxCatalogBytes:DESIGN_TEMPLATE_LIMITS.catalogBytes};
  }
  const deletedPreview=doc=>({sourceId:doc.sourceId,templateId:doc.templateId??null,active:doc.active===true,revision:doc.revision,deletedAt:doc.deletedAt??null,reason:doc.reason??'',
    preview:{title:doc.rowSnapshot?.title??UNTITLED,source:doc.rowSnapshot?.source??'',url:doc.rowSnapshot?.url??'',collectedAt:doc.rowSnapshot?.collectedAt??''}});
  const deletedView=doc=>doc?deletedPreview(doc):null;

  // 저장 본문의 편집 칸. base(기존 문서)가 있으면 빠진 칸은 그 값을 그대로 둔다.
  function editable(input,base){
    const L=DESIGN_TEMPLATE_LIMITS,pick=(key,read,fallback)=>Object.hasOwn(input,key)?read(input[key]):base?base[key]:fallback;
    return {
      title:designText(Object.hasOwn(input,'title')?input.title:base?.title,{min:1,max:L.title,field:'title'}),
      summary:pick('summary',value=>designText(value,{max:L.summary,field:'summary'}),''),
      siteTypes:pick('siteTypes',siteTypesOf,[]),
      targets:pick('targets',targetsOf,['homepage']),
      moodTags:pick('moodTags',value=>textList(value,{max:L.moodTags,itemMax:L.moodTag,field:'moodTags'}),[]),
      blueprint:pick('blueprint',value=>designBlueprint(value),designBlueprint(undefined)),
      adminNote:pick('adminNote',value=>designText(value,{max:L.adminNote,field:'adminNote'}),''),
    };
  }

  function curation(user,ctx){
    admin(user);
    collected.assertNotPusher(ctx);
    const meta=designMetaOf(store);
    return {items:items().sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))||(a.id<b.id?-1:1)),
      deletedSources:store.all(KINDS.deleted).filter(doc=>doc?.active===true&&typeof doc.sourceId==='string').map(deletedPreview),
      meta:metaView(meta),canManage:true};
  }
  // PC 수집 도구가 올리기 직전에 읽는 제외 목록(pusher 세션도 읽는다). 날짜로 자르지 않는다.
  function exclusions(user){
    admin(user);
    return {deletedSourceIds:designActiveDeletedIds(store),skippedSourceIds:collected.getDesignSkipIds(),exclusionsSeq:designMetaOf(store).exclusionsSeq};
  }

  function save(user,input,ctx){
    admin(user);
    exactKeys(input,SAVE_KEYS,'body');
    if(Object.hasOwn(input,'publish')&&typeof input.publish!=='boolean')invalid('publish');
    const publish=input.publish===true;
    if(Object.hasOwn(input,'id')){
      const id=templateIdOf(input.id);
      const sourceId=sourceClaimOf(input);
      const expected=revisionOf(input.expectedRevision);
      return write(user,ctx,meta=>{
        const doc=itemOf(id);
        if(!doc)throw conflict();
        sameSource(doc,sourceId);
        if(doc.status==='deleted')throw deletedError();
        if(doc.revision!==expected)throw conflict();
        if(doc.status==='published'&&input.publish===false)throw error('제공 중인 템플릿은 저장으로 내릴 수 없어요. 공동 제공 끄기를 눌러 주세요.',400,'SYNK_DESIGN_TPL_INVALID',{field:'publish'});
        const now=iso(),fields=editable(input,doc);
        const next={...doc,...fields,updatedAt:now,updatedBy:user.id};
        if(doc.status==='published'||publish){
          if(doc.status!=='published'){next.status='published';next.publishedAt=now;next.pinned=false;next.pinOrder=null;}
          publishGate(next);
        }
        next.revision=seq(meta);
        putItem(next);
        return {item:next};
      });
    }
    if(typeof input.sourceId==='string'){
      const sourceId=sourceIdOf(input.sourceId);
      if(Object.hasOwn(input,'expectedRevision'))invalid('expectedRevision');
      return write(user,ctx,meta=>{
        const id=designTemplateIdOf(sourceId);
        if(itemOf(id))throw conflict();
        if(deletedOf(sourceId)?.active===true)throw deletedError();
        const row=rowOf(sourceId);
        if(!row)throw rowChanged();
        if(store.count(KINDS.items)>=DESIGN_TEMPLATE_LIMITS.items)throw storageFull();
        const now=iso(),fields=editable(input,null);
        const origin=safeLine(row.source,DESIGN_TEMPLATE_LIMITS.origin)||'SYNK 수집';
        const doc={version:1,id,sourceId,sourceUrl:safeUrl(row.url)||null,status:publish?'published':'draft',pinned:false,pinOrder:null,...fields,
          provenance:{origin,collectedAt:realDay(row.collectedAt)?row.collectedAt:today()},createdAt:now,updatedAt:now,updatedBy:user.id,
          publishedAt:publish?now:null,deletedAt:null,deletedReason:''};
        if(publish)publishGate(doc);
        doc.revision=seq(meta);
        putItem(doc);
        return {item:doc};
      });
    }
    if(Object.hasOwn(input,'sourceId')&&input.sourceId!==null)invalid('sourceId');
    if(Object.hasOwn(input,'expectedRevision'))invalid('expectedRevision');
    if(typeof input.requestId!=='string'||!UUID.test(input.requestId))invalid('requestId');
    const requestId=input.requestId.toLowerCase();
    // 멱등 해시는 정리한 본문(requestId 제외)으로 낸다 — 같은 화면이 같은 값을 다시 보내면 같은 해시다
    const fields=editable(input,null);
    const payloadHash=sha256(canonical({...fields,publish}));
    return write(user,ctx,meta=>{
      const seen=store.get(KINDS.idempotency,requestId);
      if(seen){
        const doc=seen.payloadHash===payloadHash?itemOf(seen.templateId):null;
        if(!doc)throw conflict();
        return {item:doc,duplicate:true};
      }
      if(store.count(KINDS.items)>=DESIGN_TEMPLATE_LIMITS.items)throw storageFull();
      let id;
      do id=`tpl_cur_${randomBytes(6).toString('hex')}`;while(itemOf(id));
      const now=iso();
      const doc={version:1,id,sourceId:null,sourceUrl:null,status:publish?'published':'draft',pinned:false,pinOrder:null,...fields,
        provenance:{origin:'SYNK 큐레이션',collectedAt:today()},createdAt:now,updatedAt:now,updatedBy:user.id,publishedAt:publish?now:null,deletedAt:null,deletedReason:''};
      if(publish)publishGate(doc);
      doc.revision=seq(meta);
      putItem(doc);
      store.put(KINDS.idempotency,requestId,{templateId:id,payloadHash,createdAt:now});
      return {item:doc,duplicate:false};
    });
  }

  function toggle(user,input,ctx){
    admin(user);
    exactKeys(input,['id','expectedRevision','action'],'body');
    const id=templateIdOf(input.id),expected=revisionOf(input.expectedRevision);
    const action=oneOf(input.action,['publish','unpublish','pin','unpin'],'action');
    return write(user,ctx,meta=>{
      const doc=itemOf(id);
      if(!doc)throw conflict();
      if(doc.status==='deleted')throw deletedError();
      if(doc.revision!==expected)throw conflict();
      const next={...doc,updatedAt:iso(),updatedBy:user.id};
      if(action==='publish'){
        if(doc.status==='published')return {item:doc,unchanged:true};
        Object.assign(next,{status:'published',publishedAt:next.updatedAt,pinned:false,pinOrder:null});
        publishGate(next);
      }else if(action==='unpublish'){
        if(doc.status!=='published')return {item:doc,unchanged:true};
        Object.assign(next,{status:'draft',pinned:false,pinOrder:null});
      }else{
        if(doc.status!=='published')throw error('공동 제공 중인 템플릿만 상단에 고정할 수 있어요.',409,'SYNK_DESIGN_TPL_NOT_PUBLISHED');
        if(action==='pin'){
          if(doc.pinned===true)return {item:doc,unchanged:true};
          const pinned=items().filter(item=>item.status==='published'&&item.pinned===true);
          if(pinned.length>=DESIGN_TEMPLATE_LIMITS.pinned)throw error('상단 고정은 12개까지예요.',409,'SYNK_DESIGN_TPL_PINNED_FULL');
          // 고정 순서는 고정 · 해제를 거듭해도 끝없이 커지지 않게 지금 고정 항목을 1..N으로 다시 매기고 새 항목을 N+1(최대 12)로 둔다(GPT 6.2 SOL MAX GD4).
          // 순서가 실제로 바뀐 항목만 새 판 번호를 받는다.
          pinned.sort((a,b)=>(Number.isSafeInteger(a.pinOrder)?a.pinOrder:Infinity)-(Number.isSafeInteger(b.pinOrder)?b.pinOrder:Infinity)||(a.id<b.id?-1:a.id>b.id?1:0));
          pinned.forEach((item,index)=>{if(item.pinOrder!==index+1)putItem({...item,pinOrder:index+1,updatedAt:next.updatedAt,updatedBy:user.id,revision:seq(meta)});});
          Object.assign(next,{pinned:true,pinOrder:pinned.length+1});
        }else{
          if(doc.pinned!==true)return {item:doc,unchanged:true};
          Object.assign(next,{pinned:false,pinOrder:null});
        }
      }
      next.revision=seq(meta);
      putItem(next);
      return {item:next};
    });
  }

  function reorder(user,input,ctx){
    admin(user);
    exactKeys(input,['expectedCatalogRevision','pinnedIds'],'body');
    const expected=revisionOf(input.expectedCatalogRevision,'expectedCatalogRevision');
    if(!Array.isArray(input.pinnedIds)||input.pinnedIds.length>DESIGN_TEMPLATE_LIMITS.pinned)invalid('pinnedIds');
    const ids=input.pinnedIds.map(templateIdOf);
    if(new Set(ids).size!==ids.length)invalid('pinnedIds');
    return write(user,ctx,meta=>{
      if(meta.catalogRevision!==expected)throw conflict();
      const pinned=items().filter(doc=>doc.status==='published'&&doc.pinned===true);
      if(pinned.length!==ids.length||pinned.some(doc=>!ids.includes(doc.id)))throw conflict();
      const byId=new Map(pinned.map(doc=>[doc.id,doc])),changed=[];
      ids.forEach((id,index)=>{
        const doc=byId.get(id);
        if(doc.pinOrder===index+1)return;
        const next={...doc,pinOrder:index+1,updatedAt:iso(),updatedBy:user.id,revision:seq(meta)};
        putItem(next);changed.push(next);
      });
      return {items:changed};
    });
  }

  // 템플릿 삭제(draft · published → deleted). 출처가 있으면 차단 원장도 같은 트랜잭션에서 템플릿 연결로 켠다(비연결 3,000 상한 예외).
  function deleteTemplate(meta,doc,user,reason){
    const now=iso();
    const next={...doc,status:'deleted',pinned:false,pinOrder:null,deletedAt:now,deletedReason:reason,updatedAt:now,updatedBy:user.id,revision:seq(meta)};
    putItem(next);
    let source=null;
    if(typeof doc.sourceId==='string'){
      const row=rowOf(doc.sourceId);
      source={version:1,sourceId:doc.sourceId,templateId:doc.id,active:true,revision:seq(meta),deletedAt:now,deletedBy:user.id,restoredAt:null,reason,
        rowSnapshot:designRowSnapshot(row||{title:doc.title,source:doc.provenance?.origin,url:doc.sourceUrl,collectedAt:doc.provenance?.collectedAt,summary:doc.summary},today())};
      putDeleted(source);
      meta.exclusionsSeq=meta.nextSeq;
    }
    return {item:next,deletedSource:deletedView(source)};
  }

  function remove(user,input,ctx){
    admin(user);
    exactKeys(input,['id','sourceId','baseSeq','expectedRevision','reason'],'body');
    const reason=Object.hasOwn(input,'reason')?designText(input.reason,{max:DESIGN_TEMPLATE_LIMITS.reason,field:'reason'}):'';
    const id=Object.hasOwn(input,'id')?templateIdOf(input.id):undefined;
    const sourceId=sourceClaimOf(input);
    if(id===undefined&&(sourceId===undefined||sourceId===null))invalid('id');
    const expected=Object.hasOwn(input,'expectedRevision')?revisionOf(input.expectedRevision):undefined;
    const baseSeq=Object.hasOwn(input,'baseSeq')?revisionOf(input.baseSeq,'baseSeq'):undefined;
    return write(user,ctx,meta=>{
      if(id!==undefined){
        const doc=itemOf(id);
        if(!doc)throw conflict();
        sameSource(doc,sourceId);
        if(doc.status==='deleted'||expected===undefined||doc.revision!==expected)throw conflict();
        return deleteTemplate(meta,doc,user,reason);
      }
      // ① 결정론적 템플릿이 있으면 그 판 번호로만 지운다 ② 이미 차단 중이면 충돌 ③ 미등록 줄은 baseSeq · 최근 차단 정리 · 지금 판 · 3,000 상한
      const doc=itemOf(designTemplateIdOf(sourceId));
      if(doc){
        if(doc.status==='deleted'||expected===undefined||doc.revision!==expected)throw conflict();
        return deleteTemplate(meta,doc,user,reason);
      }
      if(deletedOf(sourceId)?.active===true)throw conflict();
      if(baseSeq===undefined)invalid('baseSeq');
      if(baseSeq<meta.recentPurgedFloorSeq||meta.recentPurged.some(item=>item.sourceId===sourceId&&item.seq>baseSeq))throw conflict();
      const row=rowOf(sourceId);
      if(!row)throw rowChanged();
      if(unlinkedCount()>=DESIGN_TEMPLATE_LIMITS.unlinkedExclusions)throw exclusionsFull();
      const source={version:1,sourceId,templateId:null,active:true,revision:seq(meta),deletedAt:iso(),deletedBy:user.id,restoredAt:null,reason,rowSnapshot:designRowSnapshot(row,today())};
      putDeleted(source);
      meta.exclusionsSeq=meta.nextSeq;
      return {item:null,deletedSource:deletedView(source)};
    });
  }

  function restore(user,input,ctx){
    admin(user);
    exactKeys(input,['id','sourceId','expectedRevision'],'body');
    const id=Object.hasOwn(input,'id')?templateIdOf(input.id):undefined;
    const sourceId=sourceClaimOf(input);
    if(id===undefined&&(sourceId===undefined||sourceId===null))invalid('id');
    const expected=revisionOf(input.expectedRevision);
    return write(user,ctx,meta=>{
      let doc,source;
      if(id!==undefined){
        doc=itemOf(id);
        if(!doc)throw conflict();
        sameSource(doc,sourceId);
        source=typeof doc.sourceId==='string'?deletedOf(doc.sourceId):null;
      }else{
        doc=itemOf(designTemplateIdOf(sourceId));
        source=deletedOf(sourceId);
      }
      const now=iso();
      let next;
      if(doc){
        // 템플릿 문서가 있으면 판 번호는 늘 템플릿 것이다(설계 4.4 3항)
        if(doc.status!=='deleted'||doc.revision!==expected)throw conflict();
        next={...doc,status:'draft',pinned:false,pinOrder:null,publishedAt:null,deletedAt:null,deletedReason:'',updatedAt:now,updatedBy:user.id,revision:seq(meta)};
      }else{
        if(source?.active!==true||source.revision!==expected)throw conflict();
        if(store.count(KINDS.items)>=DESIGN_TEMPLATE_LIMITS.items)throw storageFull();
        // 차단 그림 한 줄에서 초안을 다시 만든다(초안이라 완성도 7대 칸을 요구하지 않고, 자동으로 공개하지 않는다)
        const snap=designRowSnapshot(source.rowSnapshot||{},today());
        const blueprint=designBlueprint(undefined);
        next={version:1,id:designTemplateIdOf(source.sourceId),sourceId:source.sourceId,sourceUrl:snap.url||null,status:'draft',pinned:false,pinOrder:null,
          title:snap.title,summary:snap.summary,siteTypes:[],targets:['homepage'],moodTags:[],blueprint,adminNote:'',
          provenance:{origin:cut(snap.source,DESIGN_TEMPLATE_LIMITS.origin).trim()||'SYNK 수집',collectedAt:snap.collectedAt},
          createdAt:now,updatedAt:now,updatedBy:user.id,publishedAt:null,deletedAt:null,deletedReason:'',revision:seq(meta)};
      }
      putItem(next);
      let restored=null;
      if(source?.active===true){
        restored={...source,active:false,templateId:next.id,restoredAt:now,revision:seq(meta)};
        putDeleted(restored);
        meta.exclusionsSeq=meta.nextSeq;
      }
      return {item:next,deletedSource:deletedView(restored)};
    });
  }

  function purge(user,input,ctx){
    admin(user);
    exactKeys(input,['id','expectedRevision'],'body');
    const id=templateIdOf(input.id),expected=revisionOf(input.expectedRevision);
    return write(user,ctx,meta=>{
      const doc=itemOf(id);
      if(!doc||doc.status!=='deleted'||doc.revision!==expected)throw conflict();
      let source=null;
      if(typeof doc.sourceId==='string'){
        const current=deletedOf(doc.sourceId);
        if(current?.active===true){
          // 템플릿 연결이 풀리면 비연결 차단이 하나 늘어난다 — 3,000 상한을 여기서도 본다
          if(unlinkedCount()>=DESIGN_TEMPLATE_LIMITS.unlinkedExclusions)throw exclusionsFull();
          source={...current,templateId:null,revision:seq(meta)};
          putDeleted(source);
        }
      }
      // 출처 없는 수동 템플릿을 비울 때도 원장이 바뀌었으니 전역 번호를 하나 쓴다(GPT 6.2 SOL MAX GE2)
      if(!source)seq(meta);
      store.remove(KINDS.items,doc.id);
      return {item:null,purgedId:doc.id,deletedSource:deletedView(source)};
    });
  }

  function purgeExclusions(user,input,ctx){
    admin(user);
    exactKeys(input,['items'],'body');
    if(!Array.isArray(input.items)||input.items.length<1||input.items.length>DESIGN_TEMPLATE_LIMITS.purgeBatch)invalid('items');
    const list=input.items.map((item,i)=>{exactKeys(item,['sourceId','expectedRevision'],`items[${i}]`);
      return {sourceId:sourceIdOf(item.sourceId,`items[${i}].sourceId`),expectedRevision:revisionOf(item.expectedRevision,`items[${i}].expectedRevision`)};});
    if(new Set(list.map(item=>item.sourceId)).size!==list.length)invalid('items');
    return write(user,ctx,meta=>{
      for(const item of list){
        const doc=deletedOf(item.sourceId);
        if(doc?.active!==true||doc.templateId!==null||doc.revision!==item.expectedRevision)throw conflict();
      }
      for(const item of list)store.remove(KINDS.deleted,designSourceKey(item.sourceId));
      meta.exclusionsSeq=seq(meta);
      const purged=new Set(list.map(item=>item.sourceId));
      const ring=meta.recentPurged.filter(item=>!purged.has(item.sourceId)).concat(list.map(item=>({sourceId:item.sourceId,seq:meta.nextSeq})));
      while(ring.length>DESIGN_TEMPLATE_LIMITS.recentPurged){const old=ring.shift();meta.recentPurgedFloorSeq=Math.max(meta.recentPurgedFloorSeq,old.seq);}
      meta.recentPurged=ring;
      return {purgedSourceIds:list.map(item=>item.sourceId)};
    });
  }

  // 솔리오 고객 카탈로그(읽기 전용, 화이트리스트 DTO). 판 번호와 해시는 메타 값을, 목록은 지금 원장에서 짓는다.
  function customerCatalog(){
    const meta=designMetaOf(store),templates=servedDtos(items());
    const hash=meta.catalogHash??hashOf(templates);
    return {catalogRevision:meta.catalogRevision,updatedAt:meta.updatedAt||EPOCH,templates,hash};
  }

  return {curation,exclusions,save,toggle,reorder,remove,restore,purge,purgeExclusions,customerCatalog};
}
