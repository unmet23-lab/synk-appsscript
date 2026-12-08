#!/usr/bin/env node
// Screen-only company changes: build the next static set from the bytes the site
// serves now plus named commits, stage it on the data-disk owner, flip, and check
// the public site.
//   node swap.mjs status
//   node swap.mjs ensure                                                      (empty root before the first mounting release)
//   node swap.mjs init --release-manifest <release-manifest.json> --commit <sha>   (first set, no flip)
//   node swap.mjs plan --commits <sha,sha,...> --out <plan.json>
//   node swap.mjs apply --plan <plan.json> --sha256 <plan sha>
//   node swap.mjs rollback --to <set id> --from <set id>
// No image build, backup, restore or rearm: the HA release manifest never lists the static root.
// A set row only wins while the image still holds its origin bytes (static-set.mjs), so an
// image release that changes a screen file is served as released.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { bundleSectionMatches, canonicalWorkspaceEntry, parseWorkspaceEntry, scanOpenTags } from '../../workspace-bundle.mjs';

const here=dirname(fileURLToPath(import.meta.url)),repository=resolve(here,'../../../../../../..');
export const policy=JSON.parse(readFileSync(join(here,'policy.json'),'utf8'));
const nodeScript=readFileSync(join(here,'static-set-node.py'),'utf8');
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const sha256url=bytes=>createHash('sha256').update(bytes).digest('base64url');
const ORIGIN='https://workspace.synk.im';

const globPattern=glob=>new RegExp('^'+glob.split('**').map(part=>part.split('*').map(text=>text.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('[^/]*')).join('.*')+'$');
const includes=policy.include.map(globPattern),excludes=policy.exclude.map(globPattern);
export const isStatic=path=>includes.some(rule=>rule.test(path))&&!excludes.some(rule=>rule.test(path));
export const selectStaticPaths=paths=>paths.filter(isStatic).sort();

// Must equal canonical_id in static-set-node.py (sorted keys, no spaces, UTF-8).
export function canonicalId(files){
  const sorted=Object.fromEntries(Object.keys(files).sort().map(path=>[path,{origin:files[path].origin??null,sha256:files[path].sha256,size:files[path].size}]));
  return sha256(Buffer.from(JSON.stringify({files:sorted}),'utf8')).slice(0,16);
}

const git=(args,options={})=>execFileSync('git',args,{cwd:repository,maxBuffer:256*1024*1024,...options});
// The pinned SSH helpers live in the shared checkout's .tmp, also when this runs from a worktree.
function sharedCheckout(){try{return resolve(repository,git(['rev-parse','--git-common-dir'],{stdio:['ignore','pipe','ignore']}).toString('utf8').trim(),'..');}catch{return repository;}}
export function remoteFrom(helper=join(sharedCheckout(),'.tmp/platform-ha-20261011/remote-app-current-v1.cjs')){
  const remote=createRequire(import.meta.url)(helper);
  return async(request,timeout=180000)=>{
    const source='import base64,json\nREQUEST=json.loads(base64.b64decode('+JSON.stringify(Buffer.from(JSON.stringify(request)).toString('base64'))+').decode("utf-8"))\n'+nodeScript;
    const value=await remote('primary',source,timeout);
    if(value?.status==='refused')throw Error('NODE_REFUSED_'+value.code);
    return value;
  };
}

const textual=bytes=>!bytes.includes(0)&&Buffer.from(bytes.toString('utf8'),'utf8').equals(bytes);
function show(revision,path){try{return git(['show',revision+':'+path],{stdio:['ignore','pipe','ignore']});}catch{return null;}}
// Three-way merge of one file: ours = served bytes, base/theirs = the commit's parent and result.
export function mergeFile(base,ours,theirs){
  if(ours.equals(base))return theirs;if(ours.equals(theirs))return ours;
  if(!textual(base)||!textual(ours)||!textual(theirs))throw Error('BINARY_DIVERGED');
  const folder=mkdtempSync(join(tmpdir(),'synk-static-merge-'));
  try{
    for(const [name,bytes] of [['ours',ours],['base',base],['theirs',theirs]])writeFileSync(join(folder,name),bytes);
    try{return execFileSync('git',['merge-file','-p','--quiet',join(folder,'ours'),join(folder,'base'),join(folder,'theirs')],{maxBuffer:64*1024*1024});}
    catch{throw Error('MERGE_CONFLICT');}
  }finally{rmSync(folder,{recursive:true,force:true});}
}

// `git diff-tree -z` output: NUL-separated, so non-ASCII paths are never quoted (core.quotePath).
export function changedPaths(output){
  const parts=output.split('\0'),rows=[];
  for(let i=0;i<parts.length&&parts[i];){const kind=parts[i++],count=/^[RC]/.test(kind)?2:1;rows.push({kind,path:parts[i+count-1]});i+=count;}
  return rows;
}

export async function plan({commits,remote,read=show,changed=commit=>changedPaths(git(['diff-tree','--no-commit-id','--name-status','-r','-M','--root','-z',commit]).toString('utf8'))}){
  if(!commits.length||!commits.every(commit=>/^[a-f0-9]{40}$/.test(commit)))throw Error('FULL_COMMITS_REQUIRED');
  const status=await remote({op:'status'});if(status.status!=='present'||!status.current)throw Error('LIVE_SET_REQUIRED');
  const live=(await remote({op:'manifest',set:status.current})).manifest,current=new Map(),origins=new Map(),imageOnly=new Set(),skipped=[];
  for(const commit of commits){
    for(const {kind,path} of changed(commit)){
      if(!isStatic(path)){imageOnly.add(path);continue;}
      if(kind.startsWith('D')||kind.startsWith('R')){skipped.push({commit,path,kind:kind[0]});continue;}
      const base=read(commit+'^',path),theirs=read(commit,path);if(!theirs)throw Error('COMMIT_BLOB_MISSING '+path);
      // The first touch of a path starts from what the site serves now (set or release copy).
      if(!origins.has(path)){const served=(await remote({op:'served',paths:[path]})).files[path];origins.set(path,served.release??null);if(typeof served.base64==='string')current.set(path,Buffer.from(served.base64,'base64'));}
      const ours=current.get(path);
      current.set(path,ours?mergeFile(base??Buffer.alloc(0),ours,theirs):theirs);
    }
  }
  const files={...live.files},changes={};
  for(const [path,bytes] of current){
    const row={sha256:sha256(bytes),size:bytes.length,origin:origins.get(path)};
    if(live.files[path]?.sha256===row.sha256&&live.files[path]?.origin===row.origin)continue;
    files[path]=row;changes[path]={base64:bytes.toString('base64'),sha256:row.sha256};
  }
  const result={schema:'synk-company-static-swap-plan/v2',base:status.current,commits,expectId:canonicalId(files),changes,changed:Object.keys(changes).sort(),origins:Object.fromEntries([...origins].sort()),imageOnly:[...imageOnly].sort(),skipped};
  if(!result.changed.length)throw Error('NOTHING_TO_SWAP');
  // 루트 company CSS/JS가 포함되면 현재/계획 입구 문서(index.html)의 번들 대상 목록을 기록해, checkPublic이 마커 누락을 검출할 수 있게 한다(r4 GA10·GA16).
  if(result.changed.some(p=>ROOT_COMPANY_ASSET.test(p))){
    let entryBytes=current.get(COMPANY_INDEX)??null;
    if(!entryBytes){
      const served=(await remote({op:'served',paths:[COMPANY_INDEX]})).files?.[COMPANY_INDEX];
      if(typeof served?.base64==='string')entryBytes=Buffer.from(served.base64,'base64');
    }
    if(entryBytes){
      const parsed=parseWorkspaceEntry(entryBytes);
      result.entryAssets={css:parsed.headCss.map(r=>r.urlPath),js:parsed.bodyJs.map(r=>r.urlPath)};
    }
  }
  return result;
}

// Public spot checks; the authoritative check is the live set id plus the node's full byte check.
export function publicPath(path){
  const company='docs/마케팅/온라인마케팅지도/engagement/company/public/',messenger='tools/company-messenger/public/';
  if(path===company+'index.html')return '/';
  if(path.startsWith(company)&&!path.endsWith('.html'))return '/'+path.slice(company.length);
  if(path.startsWith('experiences/teacher-world/')&&path!=='experiences/teacher-world/index.html')return '/teacher-world/'+path.slice('experiences/teacher-world/'.length);
  // The messenger rewrites links inside its HTML and CSS, so only other files compare byte for byte.
  if(path.startsWith(messenger)&&!/\.(?:html|css)$/.test(path))return '/messenger/'+path.slice(messenger.length);
  return null;
}
// GET / bundles the entry's styles and classic scripts into /ws-bundle.css and /ws-bundle.js.
// Then the page matches when both documents agree byte for byte once the stylesheet links and the
// body scripts each collapse to one placeholder (workspace-bundle.mjs canonicalWorkspaceEntry), and
// every bundle the page names answers 200 with bytes whose SHA-256 is its ?v= digest.
const BUNDLE_EXACT_URL=/^\/ws-bundle\.(css|js)\?v=([A-Za-z0-9_-]{43})$/;
const BUNDLE_MARKER=ext=>new RegExp('^\\/\\* (\\/[^*\\s\\n]+\\.'+ext+') \\*\\/$','gm');
const TEMPLATE_RE=/<template\b[^>]*>[\s\S]*?<\/template>/gi;
const COMPANY_INDEX='docs/마케팅/온라인마케팅지도/engagement/company/public/index.html';
const ROOT_COMPANY_ASSET=/^docs\/마케팅\/온라인마케팅지도\/engagement\/company\/public\/([^/]+\.(?:css|js))$/;
const sameList=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
// 실제 서버(transformEntryHTML)는 urlPath마다 resolveAsset으로 번들 포함 여부를 결정한다.
// 따라서 같은 urlPath가 번들과 미번들에 동시에 존재할 수 없고, 계획의 각 위치가 번들/미번들 어느 쪽인지 유일하게 정해지며,
// CSS는 첫 묶인 자리에·JS는 마지막 묶인 자리에 번들이 치환된 결과와 servedList가 정확히 일치해야 한다(r5 GA2·GA7).
function bundleMembersMatch(markers,servedList,plannedList,bundlePath,anchor){
  if(!markers.length)return false;
  let bundleCount=0;const unbundledSet=new Set();
  for(const p of servedList)if(p===bundlePath)bundleCount++;else unbundledSet.add(p);
  if(bundleCount!==1)return false;
  const markerSet=new Set(markers);
  for(const p of unbundledSet)if(markerSet.has(p))return false;
  const expectedMarkers=[],bundledIndexes=[];
  for(let i=0;i<plannedList.length;i++){
    if(!unbundledSet.has(plannedList[i])){expectedMarkers.push(plannedList[i]);bundledIndexes.push(i);}
  }
  if(!sameList(markers,expectedMarkers))return false;
  const anchorIdx=anchor==='first'?bundledIndexes[0]:bundledIndexes.at(-1);
  const expectedServed=[];
  for(let i=0;i<plannedList.length;i++){
    if(unbundledSet.has(plannedList[i]))expectedServed.push(plannedList[i]);
    else if(i===anchorIdx)expectedServed.push(bundlePath);
  }
  return sameList(servedList,expectedServed);
}
async function fetchEntryBundles(rawHtml,{fetch,origin}){
  // 주석·<template> 밖의 실제 <link rel="stylesheet">와 <script src>만 센다(<link rel="preload" as="script"> 중복 오탐과 주석 오탐 모두 방지, r5 GA4·GA5·GA12).
  const html=rawHtml.toString('utf8').replace(TEMPLATE_RE,'');
  const cssUrls=[],jsUrls=[];
  for(const t of scanOpenTags(html,new Set(['link','script']))){
    if(t.tag==='link'&&/\bstylesheet\b/i.test(t.attrs.get('rel')||'')){
      const href=t.attrs.get('href')||'';
      const m=BUNDLE_EXACT_URL.exec(href);
      if(m&&m[1]==='css')cssUrls.push(href);
    }else if(t.tag==='script'){
      const src=t.attrs.get('src')||'';
      const m=BUNDLE_EXACT_URL.exec(src);
      if(m&&m[1]==='js')jsUrls.push(src);
    }
  }
  const fetched={css:null,js:null,ok:true};
  if(cssUrls.length>1||jsUrls.length>1){fetched.ok=false;return fetched;}
  for(const url of [...cssUrls,...jsUrls]){
    const response=await fetch(origin+url,{headers:{'accept-encoding':'identity'},cache:'no-store',signal:AbortSignal.timeout(60000)});
    const bytes=Buffer.from(await response.arrayBuffer());
    if(response.status!==200||sha256url(bytes)!==url.slice(url.indexOf('?v=')+3)){fetched.ok=false;return fetched;}
    fetched[url.startsWith('/ws-bundle.css')?'css':'js']=bytes.toString('utf8');
  }
  return fetched;
}
async function entryMatches(body,planned,fetched){
  if(!fetched.ok||(fetched.css===null&&fetched.js===null))return false;
  const html=body.toString('utf8');
  const cssBundled=fetched.css!==null,jsBundled=fetched.js!==null;
  const plannedEntry=parseWorkspaceEntry(planned),servedEntry=parseWorkspaceEntry(html.replace(/\?v=[A-Za-z0-9_-]{43}/g,''));
  // 먼저 번들 태그 출현 횟수(정확히 1회)와 미번들 태그의 상대 위치·개수·순서를 확인한다(r5 GA2·GA7).
  if(cssBundled){
    const markers=[...fetched.css.matchAll(BUNDLE_MARKER('css'))].map(m=>m[1]);
    if(!bundleMembersMatch(markers,servedEntry.headCss.map(r=>r.urlPath),plannedEntry.headCss.map(r=>r.urlPath),'/ws-bundle.css','first'))return false;
  }
  if(jsBundled){
    const markers=[...fetched.js.matchAll(BUNDLE_MARKER('js'))].map(m=>m[1]);
    if(!bundleMembersMatch(markers,servedEntry.bodyJs.map(r=>r.urlPath),plannedEntry.bodyJs.map(r=>r.urlPath),'/ws-bundle.js','last'))return false;
  }
  // 실제로 묶인 쪽만 자리표시자로 접어 비교한다. 묶이지 않은 쪽은 개별 태그 목록이 그대로 바이트 대조된다(A1·CA1·GA3).
  if(sha256(Buffer.from(canonicalWorkspaceEntry(body,{css:cssBundled,js:jsBundled})))!==sha256(Buffer.from(canonicalWorkspaceEntry(planned,{css:cssBundled,js:jsBundled}))))return false;
  return true;
}
// GET / HTML(주석 제외)의 <link>/<script> 태그를 속성 따옴표('>' 포함)까지 정확히 파싱해 src/href(data-src 제외)의 ?v= 해시를 대조한다(r5 A2·GA3·GA9).
function verifyDirectEntryAssetVersion(entryHtml,urlPath,expectedDigest){
  const found=[];
  for(const t of scanOpenTags(entryHtml,new Set(['link','script']))){
    const raw=t.tag==='link'?t.attrs.get('href'):t.attrs.get('src');
    if(!raw||/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(raw))continue;
    let parsed;try{parsed=new URL(raw,'https://example.invalid/');}catch{continue;}
    if(parsed.origin==='https://example.invalid'&&parsed.pathname===urlPath)found.push(parsed.search==='?v='+expectedDigest);
  }
  if(!found.length)return null;
  return found.every(Boolean);
}
// The server rereads `current` at most once a second, so a just-flipped id may need a moment.
export async function checkPublic(result,{fetch=globalThis.fetch,origin=ORIGIN,attempts=6,pause=1200,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
  let live;
  for(let attempt=1;;attempt++){
    live=await (await fetch(origin+'/api/static-set',{cache:'no-store',signal:AbortSignal.timeout(20000)})).json();
    if((live.set===result.expectId&&live.mode==='host')||attempt>=attempts)break;
    await sleep(pause);
  }
  let entryState=null;
  async function loadEntry(){
    if(entryState)return entryState;
    const response=await fetch(origin+'/',{headers:{'accept-encoding':'identity'},cache:'no-store',signal:AbortSignal.timeout(60000)});
    const raw=Buffer.from(await response.arrayBuffer());
    const fetched=response.status===200?await fetchEntryBundles(raw,{fetch,origin}):{css:null,js:null,ok:false};
    entryState={status:response.status,raw,fetched};
    return entryState;
  }
  const checks=[];
  for(const path of result.changed){
    const url=publicPath(path);if(!url){checks.push({path,result:'unmapped'});continue;}
    let status,raw;
    if(url==='/'){
      const entry=await loadEntry();status=entry.status;raw=entry.raw;
    }else{
      const response=await fetch(origin+url,{headers:{'accept-encoding':'identity'},cache:'no-store',signal:AbortSignal.timeout(60000)});
      status=response.status;raw=Buffer.from(await response.arrayBuffer());
    }
    const body=url==='/'?Buffer.from(raw.toString('utf8').replace(/\?v=[A-Za-z0-9_-]{43}/g,'')):raw;
    let same=status===200&&sha256(body)===result.changes[path].sha256;
    // A server from before the bundle, or one that fell back to single tags, still matches above.
    if(!same&&url==='/'&&status===200&&typeof result.changes[path].base64==='string'){
      const planned=Buffer.from(result.changes[path].base64,'base64');
      const entry=await loadEntry();
      same=sha256(planned)===result.changes[path].sha256&&await entryMatches(raw,planned,entry.fetched);
    }
    // GA2·A5: 워크스페이스 루트 CSS/JS가 바뀌면 GET /가 가리키는 실제 번들 안의 섹션 바이트 또는 HTML의 직접 ?v= 버전을 모두 대조한다.
    const rootAsset=same&&ROOT_COMPANY_ASSET.exec(path);
    if(rootAsset&&typeof result.changes[path].base64==='string'){
      const entry=await loadEntry(),kind=rootAsset[1].endsWith('.css')?'css':'js',bundleText=entry.fetched[kind];
      const urlPath='/'+rootAsset[1],planned=Buffer.from(result.changes[path].base64,'base64');
      if(entry.status!==200||!entry.fetched.ok){same=false;}
      else{
        let expectedInEntry=Boolean(result.entryAssets?.[kind]?.includes(urlPath));
        if(!expectedInEntry&&typeof result.changes[COMPANY_INDEX]?.base64==='string'){
          const parsed=parseWorkspaceEntry(Buffer.from(result.changes[COMPANY_INDEX].base64,'base64'));
          expectedInEntry=(kind==='css'?parsed.headCss:parsed.bodyJs).some(r=>r.urlPath===urlPath);
        }
        const directCheck=verifyDirectEntryAssetVersion(entry.raw.toString('utf8'),urlPath,sha256url(planned));
        if(directCheck===false){same=false;}
        else if(bundleText!==null){
          const matched=bundleSectionMatches(kind,bundleText,urlPath,planned);
          if(matched===false||(matched===null&&directCheck===null&&expectedInEntry))same=false;
        }else if(directCheck===null&&expectedInEntry){same=false;}
      }
    }
    checks.push({path,url,status,result:same?'match':'differs'});
  }
  return {set:live.set,mode:live.mode,expected:result.expectId,matches:live.set===result.expectId&&live.mode==='host'&&checks.every(check=>check.result!=='differs'),checks};
}

export async function apply(result,{remote,check=checkPublic}){
  if(result.schema!=='synk-company-static-swap-plan/v2')throw Error('PLAN_SCHEMA');
  const started=Date.now();
  const staged=await remote({op:'stage',base:result.base,changes:result.changes,expectId:result.expectId,commit:result.commits.at(-1)},600000);
  const flipped=await remote({op:'flip',to:result.expectId,from:result.base},300000);
  const flippedAt=Date.now(),verification=await check(result);
  if(!verification.matches)throw Object.assign(Error('PUBLIC_SET_MISMATCH'),{verification,rollback:{to:result.base,from:result.expectId}});
  return {status:'swapped',from:result.base,to:result.expectId,staged,flipped,verification,durationMs:Date.now()-started,flipToVerifiedMs:Date.now()-flippedAt};
}

function argument(name){const index=process.argv.indexOf('--'+name);return index>0?process.argv[index+1]:undefined;}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const command=process.argv[2];
  (async()=>{
    const remote=remoteFrom();
    if(command==='status')return remote({op:'status'});
    if(command==='ensure')return remote({op:'ensure'});
    if(command==='init'){
      const manifest=JSON.parse(readFileSync(argument('release-manifest'),'utf8')),paths=selectStaticPaths((manifest.files||manifest.entries||[]).map(row=>row.path));
      return remote({op:'init',paths,commit:argument('commit')},900000);
    }
    if(command==='plan'){const result=await plan({commits:argument('commits').split(','),remote});const body=JSON.stringify(result,null,1)+'\n';writeFileSync(argument('out'),body,{flag:'wx'});return {plan:argument('out'),sha256:sha256(Buffer.from(body)),base:result.base,next:result.expectId,changed:result.changed,imageOnly:result.imageOnly,skipped:result.skipped};}
    if(command==='apply'){const body=readFileSync(argument('plan'));if(sha256(body)!==argument('sha256'))throw Error('PLAN_SHA_MISMATCH');return apply(JSON.parse(body),{remote});}
    if(command==='rollback'){const flipped=await remote({op:'flip',to:argument('to'),from:argument('from')},300000);return {flipped,verification:await checkPublic({changed:[],expectId:argument('to')})};}
    // Retention: read the plan first, then remove exactly what that plan hash names (README 3절).
    if(command==='prune-plan'||command==='prune'){
      const keep=Number(argument('keep')||5);if(!Number.isInteger(keep)||keep<1)throw Error('KEEP_REQUIRED');
      if(command==='prune-plan')return remote({op:'prune-plan',keep});
      const planSha256=argument('plan-sha256');if(!/^[a-f0-9]{64}$/.test(planSha256||''))throw Error('PLAN_SHA256_REQUIRED');
      return remote({op:'prune',planSha256,keep},300000);
    }
    throw Error('EXPLICIT_COMMAND_REQUIRED');
  })().then(value=>console.log(JSON.stringify(value))).catch(error=>{console.error(JSON.stringify({error:error.message,...(error.verification?{verification:error.verification,rollback:error.rollback}:{})}));process.exitCode=1;});
}
