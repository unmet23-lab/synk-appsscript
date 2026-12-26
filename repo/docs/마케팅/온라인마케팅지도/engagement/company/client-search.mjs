import {createHash,createHmac,timingSafeEqual} from 'node:crypto';

const KINDS=['project','note','message','scene','material','delivery'];
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const rows=value=>Array.isArray(value)?value:[];
const visible=value=>object(value)&&!value.deleted&&!value.deletedAt&&!value.hidden&&!['private','hidden','deleted'].includes(value.visibility);
const display=value=>typeof value==='string'?value.normalize('NFKC').replace(/\s+/gu,' ').trim():'';
const folded=value=>display(value).toLowerCase();
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const compare=(a,b)=>a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0);
const stamp=(value,fallback='')=>typeof value==='string'&&Number.isFinite(Date.parse(value))?value:fallback;
const workroom=(id,extra={})=>'/?'+new URLSearchParams({tab:'workroom',section:'clients',project:id,...extra});
const pulse=(id,tab,extra={})=>'/pulse-app/?'+new URLSearchParams({mode:'staff',project:id,tab,...extra});
function inputFor(input){
  if(!object(input)||Object.keys(input).some(key=>!['query','kinds','projectId','limit','cursor'].includes(key)))throw fail('찾기 조건이 이상해요.');
  if(typeof input.query!=='string'||input.query.length>160||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(input.query))throw fail('찾는 말은 2~160자로 적어 주세요.');
  const query=display(input.query);if(query.length<2||query.length>160)throw fail('찾는 말은 2~160자로 적어 주세요.');
  const kinds=input.kinds===undefined?KINDS:input.kinds;if(!Array.isArray(kinds)||!kinds.length||new Set(kinds).size!==kinds.length||kinds.some(kind=>!KINDS.includes(kind)))throw fail('종류 값이 이상해요.');
  const projectId=input.projectId??null;if(projectId!==null&&(typeof projectId!=='string'||!UUID.test(projectId)))throw fail('프로젝트 값이 이상해요.');
  const limit=input.limit??20;if(!Number.isSafeInteger(limit)||limit<1||limit>50)throw fail('한 번에 1~50개까지 볼 수 있어요.');
  const cursor=input.cursor??null;if(cursor!==null&&(typeof cursor!=='string'||cursor.length>1200||!cursor))throw fail('다음 페이지 정보가 이상해요.');
  return {query,terms:[...new Set(query.toLowerCase().split(' '))],kinds:KINDS.filter(kind=>kinds.includes(kind)),projectId,limit,cursor};
}
function excerpt(fields,terms){
  const options=fields.map(display).filter(Boolean);if(!options.length)return '';
  options.sort((a,b)=>terms.filter(term=>folded(b).includes(term)).length-terms.filter(term=>folded(a).includes(term)).length);
  const text=options[0],lower=text.toLowerCase(),positions=terms.map(term=>lower.indexOf(term)).filter(index=>index>=0),at=positions.length?Math.min(...positions):0,start=Math.max(0,at-65),end=Math.min(text.length,start+220);
  return (start?'…':'')+text.slice(start,end)+(end<text.length?'…':'');
}

// Search only saved, current source fields. Histories, encrypted drafts, contact
// credentials, file bytes and deleted target records are deliberately not sources.
function* sources(project,kinds){
  const id=project.id,updatedAt=stamp(project.updatedAt),versions=rows(project.versions).filter(value=>visible(value)&&UUID.test(value.id||'')),versionIds=new Set(versions.map(value=>value.id)),studio=object(project.studio)?project.studio:{};
  const source=(type,key,kind,title,fields,href,at=updatedAt,primary=[title])=>({id:id+':'+type+':'+key,kind,projectId:id,projectTitle:display(project.title),projectStage:project.stage,title:display(title),fields:fields.map(display).filter(Boolean),primary:primary.map(display).filter(Boolean),href,updatedAt:stamp(at,updatedAt)});
  if(kinds.includes('project'))yield source('project',id,'project',project.title,[project.title,project.customerName,project.receiptId,project.summary,project.terms,project.nextStep],workroom(id,{record:'1'}),updatedAt,[project.title,project.customerName,project.receiptId]);
  if(kinds.includes('note')&&display(project.internalNotes))yield source('note',id,'note','프로젝트 내부 메모',[project.internalNotes],workroom(id,{note:'1'}));
  if(kinds.includes('note')||kinds.includes('message'))for(const message of rows(project.messages)){
    if(!visible(message)||!UUID.test(message.id||'')||!['internal','customer'].includes(message.visibility)||message.versionId&&!versionIds.has(message.versionId))continue;
    const extra={message:message.id};if(message.versionId)extra.version=message.versionId;if(message.versionId&&Number.isFinite(message.seconds)&&message.seconds>=0&&message.seconds<=86400)extra.seconds=String(message.seconds);
    const kind=message.visibility==='internal'?'note':'message',title=message.visibility==='internal'?'내부 메모':message.author==='customer'?'고객이 남긴 글':'담당자 답변';
    if(kinds.includes(kind))yield source('message',message.id,kind,title,[message.text],workroom(id,extra),message.at,[]);
  }
  const scenes=rows(studio.scenes).filter(value=>visible(value)&&UUID.test(value.id||'')),concepts=rows(studio.concepts).filter(value=>visible(value)&&UUID.test(value.id||'')),sceneMap=new Map(scenes.map(value=>[value.id,value])),conceptMap=new Map(concepts.map(value=>[value.id,value]));
  if(kinds.includes('scene'))for(const review of rows(studio.sceneReviews)){
    const scene=sceneMap.get(review.sceneId);if(!visible(review)||!UUID.test(review.id||'')||!scene||!display(review.text))continue;
    yield source('scene-review',review.id,'scene',scene.title||'장면 의견',[review.text,scene.title],pulse(id,'history',{review:review.id}),review.at,[scene.title]);
  }
  if(kinds.includes('scene')||kinds.includes('message'))for(const comment of rows(studio.comments)){
    if(!visible(comment)||!UUID.test(comment.id||'')||!['internal','customer'].includes(comment.visibility))continue;
    const target=comment.targetType==='scene'?sceneMap.get(comment.targetId):comment.targetType==='concept'?conceptMap.get(comment.targetId):comment.targetType==='project'?project:null;if(!target)continue;
    const scene=comment.targetType==='scene';if(kinds.includes(scene?'scene':'message'))yield source('studio-comment',comment.id,scene?'scene':'message',target.title||'프로젝트 의견',[comment.text,target.title],pulse(id,'history',{comment:comment.id}),comment.at,[target.title]);
  }
  function material(type,key,title,fields,at,href=workroom(id,{materials:'1',materialId:type+':'+key})) {return source('material-'+type,key,'material',title,fields,href,at,[title]);}
  if(kinds.includes('material'))for(const file of rows(project.intake?.files))if(visible(file)&&file.kind==='attachment'&&UUID.test(file.id||''))yield material('intake',file.id,file.fileName,[file.fileName],project.intake?.receivedAt);
  if(kinds.includes('material'))for(const asset of rows(studio.assets))if(visible(asset)&&UUID.test(asset.id||''))yield material('asset',asset.id,asset.fileName,[asset.fileName],asset.at);
  const materialUrls=new Map();
  if(kinds.includes('material'))for(const [cards,type]of [[rows(studio.references),'reference'],[concepts,'concept'],[scenes,'scene']])for(const card of cards){
    if(!visible(card)||!UUID.test(card.id||''))continue;const title=card.label||card.title,asset=rows(studio.assets).find(asset=>visible(asset)&&asset.id===card.assetId);let url='';try{const parsed=new URL(type==='reference'?card.url:card.imageUrl);if(parsed.protocol==='https:'&&!parsed.username&&!parsed.password)url=parsed.href;}catch{}
    if(!asset&&!url)continue;if(url&&!materialUrls.has(url))materialUrls.set(url,type+':'+card.id);
    const materialId=asset?'asset:'+asset.id:materialUrls.get(url);yield material(type,card.id,title,[title,asset?.fileName],card.updatedAt||card.at,workroom(id,{materials:'1',materialId}));
  }
  for(const version of versions){
    if(kinds.includes('material'))yield material('version',version.id,version.label,[version.label,version.media?.fileName],version.createdAt,workroom(id,{version:version.id}));
    if(kinds.includes('delivery')&&version.kind==='final'&&display(version.guide))yield source('delivery',version.id,'delivery',version.label||'납품 안내',[version.guide,version.label],workroom(id,{version:version.id}),version.createdAt,[version.label]);
  }
}

export function createClientSearchService({store,clientProjects}){
  const mac=body=>createHmac('sha256',store.key).update('client-search-cursor-v1\0'+body).digest();
  function encodeCursor(value){const body=Buffer.from(JSON.stringify(value)).toString('base64url');return body+'.'+mac(body).toString('base64url');}
  function decodeCursor(value){if(!value)return null;try{const [body,signature,...extra]=value.split('.'),bytes=Buffer.from(signature||'','base64url');if(extra.length||bytes.length!==32||!timingSafeEqual(bytes,mac(body)))throw new Error();const parsed=JSON.parse(Buffer.from(body,'base64url').toString());if(parsed.v!==1||typeof parsed.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(parsed.fingerprint)||!object(parsed.after)||!Number.isSafeInteger(parsed.after.rank)||typeof parsed.after.id!=='string')throw new Error();return parsed;}catch{throw fail('결과가 바뀌었거나 페이지 정보가 오래됐어요. 처음부터 다시 찾아 주세요.',409);}}
  function search(user,input){
    const options=inputFor(input),live=typeof user?.id==='string'&&store.get('users',user.id);if(!live?.active||!['admin','manager','member','viewer'].includes(live.role))throw fail('먼저 로그인해 주세요.',401);
    const all=clientProjects.searchSources(live);if(!Array.isArray(all))throw fail('원문을 불러오지 못했어요.',503);
    const projects=all.filter(project=>visible(project)).sort((a,b)=>a.id.localeCompare(b.id));
    if(options.projectId&&!projects.some(project=>project.id===options.projectId))throw fail('볼 수 있는 프로젝트가 없어요.',404);
    const cursor=decodeCursor(options.cursor),fingerprint=createHash('sha256').update(JSON.stringify({userId:live.id,role:live.role,teamId:live.teamId,query:folded(options.query),kinds:options.kinds,projectId:options.projectId,limit:options.limit})),best=[],facets=new Map();let total=0;
    // The digest is observable only when checking or issuing a continuation.
    // Bound the pending source objects even when a broad query has few matches.
    let pending=cursor?null:[];
    function flushFingerprint(){
      if(!pending)return;
      for(const value of pending)fingerprint.update(JSON.stringify(value));
      pending=null;
    }
    function addFingerprint(value){
      if(!pending){fingerprint.update(JSON.stringify(value));return;}
      pending.push(value);
      if(pending.length>=512)flushFingerprint();
    }
    const foldedQuery=options.query.toLowerCase();
    for(const project of projects){
      addFingerprint([project.id,project.revision,project.stage]);
      for(const source of sources(project,options.kinds)){
        addFingerprint(source);
        const text=source.fields.join(' ').toLowerCase();if(!options.terms.every(term=>text.includes(term)))continue;
        if(!facets.has(project.id))facets.set(project.id,{id:project.id,title:display(project.title),count:0});facets.get(project.id).count++;
        if(options.projectId&&project.id!==options.projectId)continue;
        total++;
        if(total===options.limit+1)flushFingerprint();
        const primary=source.primary.join(' ').toLowerCase(),quality=source.fields.some(field=>field.toLowerCase()===foldedQuery)?0:options.terms.every(term=>primary.includes(term))?1:2,rank=(source.kind==='project'?0:100)+quality*10+KINDS.indexOf(source.kind);
        const candidate={...source,rank};if(cursor&&compare(candidate,cursor.after)<=0)continue;
        let index=best.findIndex(item=>compare(candidate,item)<0);if(index<0)index=best.length;if(index<=options.limit){best.splice(index,0,candidate);if(best.length>options.limit+1)best.pop();}
      }
    }
    const currentFingerprint=fingerprint.digest('hex');if(cursor&&cursor.fingerprint!==currentFingerprint)throw fail('내용이나 권한이 바뀌었어요. 처음부터 다시 찾아 주세요.',409);
    const hasMore=best.length>options.limit,selected=best.slice(0,options.limit),items=selected.map(({fields,primary,rank,...item})=>({...item,snippet:excerpt(fields,options.terms)})),last=selected.at(-1);
    const matchingProjectCount=facets.size;if(options.projectId&&!facets.has(options.projectId)){const project=projects.find(value=>value.id===options.projectId);facets.set(project.id,{id:project.id,title:display(project.title),count:0});}
    const projectOptions=[...facets.values()].sort((a,b)=>a.title.localeCompare(b.title,'ko')||a.id.localeCompare(b.id)),selectedOptions=projectOptions.slice(0,200);if(options.projectId&&!selectedOptions.some(project=>project.id===options.projectId)){selectedOptions[selectedOptions.length-1]=facets.get(options.projectId);}
    return {query:options.query,items,total,hasMore,nextCursor:hasMore?encodeCursor({v:1,fingerprint:currentFingerprint,after:{rank:last.rank,id:last.id}}):null,projects:selectedOptions,matchingProjectCount,projectsTruncated:projectOptions.length>200};
  }
  return {search};
}
