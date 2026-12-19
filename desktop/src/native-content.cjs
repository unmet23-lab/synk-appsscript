'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {inside,nativeContentSecurityPolicy}=require('./security.cjs');
const MIME=Object.freeze({'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.avif':'image/avif','.webp':'image/webp','.webm':'video/webm','.jpg':'image/jpeg','.jpeg':'image/jpeg','.woff2':'font/woff2','.woff':'font/woff','.ttf':'font/ttf','.ico':'image/x-icon'});
// 메모리 캐시 상한(트랙 2). 넘치면 가장 오래 안 쓴 파일부터 버린다
const CACHE_MAX_ENTRIES=256,CACHE_MAX_BYTES=24*1024*1024;
// 첫 화면 번들(tools/build-renderer-bundle.cjs가 만든다). index.html 원천은 디스크에서 고치지 않고, 응답 본문에서만 두 줄로 바꾼다
const BUNDLE_JS='dist/launcher.bundle.mjs',BUNDLE_CSS='dist/launcher.bundle.css',BUNDLE_MANIFEST='dist/bundle-manifest.json';
const STYLESHEET_LINK=/<link rel="stylesheet" href="\.\/([^"]+\.css)">/g;
const MODULE_SCRIPT='<script type="module" src="./launcher.mjs"></script>';
const HEX64=/^[a-f0-9]{64}$/;
const sha256=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
// 개발 판 캐시 서명에 ctimeMs까지 포함해 같은 길이·수정 시각 보존 덮어쓰기도 무효화한다
const signature=info=>info.mtimeMs+':'+info.ctimeMs+':'+info.size+':'+info.ino+':'+info.dev;

// index.html의 CSS 링크 묶음과 모듈 진입점을 번들 두 줄로 바꾼다. 영수증과 링크 순서가 다르거나 링크가 한 덩어리가 아니면 null(원천 서빙)
function rewriteIndex(html,manifest){
  const links=[...html.matchAll(STYLESHEET_LINK)];
  if(JSON.stringify(links.map(match=>match[1]))!==JSON.stringify(manifest.cssInputs))return null;
  if(html.split(MODULE_SCRIPT).length!==2)return null;
  for(let i=1;i<links.length;i++)if(html.slice(links[i-1].index+links[i-1][0].length,links[i].index).trim())return null;
  let out=html;
  if(links.length){
    const start=links[0].index,end=links.at(-1).index+links.at(-1)[0].length;
    out=out.slice(0,start)+'<link rel="stylesheet" href="./'+BUNDLE_CSS+'">'+out.slice(end);
  }
  return out.replace(MODULE_SCRIPT,'<script type="module" src="./'+BUNDLE_JS+'"></script>');
}

// Only packaged presentation files are reachable. Main-process code, runtime config,
// file URLs and paths outside these roots never enter the protocol response.
// readFile · realpath를 주입하지 않은 실제 파일 시스템에서만 캐시한다(주입한 시험은 매 요청 전체 검증 경로를 그대로 탄다).
// 포장 판(packaged: 바뀌지 않는 app.asar)은 처음 검증한 파일을 그대로 기억하고, 개발 판은 lstat·realpath·서명이 모두 맞을 때만 기억한 내용을 쓴다.
function createNativeContent({appRoot,readFile=fs.readFile,realpath=fs.realpath,stat=fs.stat,lstat=fs.lstat,packaged=false}){
  const caching=readFile===fs.readFile&&realpath===fs.realpath,immutable=caching&&packaged===true;
  const roots=new Map(),files=new Map();let cachedBytes=0,bundleMemo=null;
  const verified=(canonicalRoot,canonicalTarget,relative)=>inside(canonicalRoot,canonicalTarget)&&canonicalTarget===path.resolve(canonicalRoot,relative);
  const forget=key=>{const old=files.get(key);if(old){cachedBytes-=old.body.length;files.delete(key);}};
  const remember=(key,entry)=>{
    forget(key);if(entry.body.length>CACHE_MAX_BYTES)return;
    files.set(key,entry);cachedBytes+=entry.body.length;
    for(const oldest of files.keys()){if(files.size<=CACHE_MAX_ENTRIES&&cachedBytes<=CACHE_MAX_BYTES)break;forget(oldest);}
  };
  async function canonicalRootOf(root,subName){
    const verifyRoot=async()=>{
      const canonicalApp=await realpath(appRoot);
      if(caching){
        const rootInfo=await lstat(root);
        if(rootInfo.isSymbolicLink()||!rootInfo.isDirectory())throw Error('ROOT_LINK');
      }
      const canonicalRoot=await realpath(root);
      if(!inside(canonicalApp,canonicalRoot)||canonicalRoot!==path.resolve(canonicalApp,subName))throw Error('ROOT_ESCAPE');
      return canonicalRoot;
    };
    if(!immutable)return verifyRoot();
    let pending=roots.get(root);
    if(!pending){pending=verifyRoot();roots.set(root,pending);pending.catch(()=>{if(roots.get(root)===pending)roots.delete(root);});}
    return pending;
  }
  // 검증을 통과한 파일 내용을 돌려준다. 경로 탈출·심볼릭 링크이면 null, 읽기 실패는 예외(둘 다 404)
  async function load(root,subName,relative,target){
    if(!caching){
      const canonicalRoot=await canonicalRootOf(root,subName),canonicalTarget=await realpath(target);
      if(!verified(canonicalRoot,canonicalTarget,relative))return null;
      return {body:await readFile(canonicalTarget),canonicalRoot};
    }
    const hit=files.get(target);let sig=null;
    if(immutable){if(hit){files.delete(target);files.set(target,hit);return hit;}}
    else{
      let info;
      try{info=await lstat(target);}catch(error){forget(target);throw error;}
      if(!info.isFile()||info.isSymbolicLink()){forget(target);return null;}
      const canonicalRoot=await canonicalRootOf(root,subName),canonicalTarget=await realpath(target);
      if(!verified(canonicalRoot,canonicalTarget,relative)){forget(target);return null;}
      sig=signature(info);
      if(hit&&hit.sig===sig){files.delete(target);files.set(target,hit);return hit;}
      forget(target);
      const entry={body:await readFile(canonicalTarget),canonicalRoot,sig};
      remember(target,entry);
      return entry;
    }
    const canonicalRoot=await canonicalRootOf(root,subName),canonicalTarget=await realpath(target);
    if(!verified(canonicalRoot,canonicalTarget,relative))return null;
    const entry={body:await readFile(canonicalTarget),canonicalRoot,sig};
    remember(target,entry);
    return entry;
  }
  // canonicalRoot 안의 정규 파일(심볼릭 링크가 아닌 파일)만 번들 자료로 받는다
  async function regularFile(canonicalRoot,relative){
    const file=path.resolve(canonicalRoot,relative),info=await lstat(file);
    if(!info.isFile()||info.isSymbolicLink()||!inside(canonicalRoot,file)||await realpath(file)!==file)throw Error('BUNDLE_FILE');
    return {file,info};
  }
  // 영수증 · 번들 두 파일 · (개발 판) 원천 파일 해시가 모두 맞으면 { html, jsBytes, cssBytes }를 돌려주고, 아니면 null
  async function validatedBundle(indexBody,canonicalRoot){
    try{
      const indexSha=sha256(indexBody);
      if(immutable&&bundleMemo&&bundleMemo.indexSha===indexSha)return bundleMemo.bundle;
      const manifestFile=await regularFile(canonicalRoot,BUNDLE_MANIFEST),js=await regularFile(canonicalRoot,BUNDLE_JS),css=await regularFile(canonicalRoot,BUNDLE_CSS);
      const manifestBytes=await readFile(manifestFile.file),manifest=JSON.parse(manifestBytes.toString('utf8'));
      if(!manifest||manifest.version!==1||manifest.externalInputs!==0||manifest.jsFile!==BUNDLE_JS||manifest.cssFile!==BUNDLE_CSS||![manifest.indexSha256,manifest.jsSha256,manifest.cssSha256].every(value=>typeof value==='string'&&HEX64.test(value))||!Array.isArray(manifest.cssInputs)||!manifest.cssInputs.every(name=>typeof name==='string'))return null;
      if(manifest.indexSha256!==indexSha)return null;
      if(immutable){
        const jsBytes=await readFile(js.file),cssBytes=await readFile(css.file);
        const html=sha256(jsBytes)===manifest.jsSha256&&sha256(cssBytes)===manifest.cssSha256?rewriteIndex(indexBody.toString('utf8'),manifest):null;
        const bundle=html!==null?{html,jsBytes,cssBytes}:null;
        bundleMemo={indexSha,bundle};
        return bundle;
      }
      // 개발 판: 묶은 뒤 바뀐 원천이 하나라도 있으면 원천을 서빙한다. 같은 stat 묶음이면 지난 판정을 다시 쓴다
      const inputs=manifest.inputs&&typeof manifest.inputs==='object'&&!Array.isArray(manifest.inputs)?Object.entries(manifest.inputs):null;
      if(!inputs||!inputs.length||!inputs.every(([name,value])=>typeof name==='string'&&typeof value==='string'&&HEX64.test(value)))return null;
      if(!Object.hasOwn(manifest.inputs,'launcher.mjs')||!manifest.cssInputs.every(name=>Object.hasOwn(manifest.inputs,name)))return null;
      const inputFiles=inputs.map(([name,value])=>{const file=path.resolve(canonicalRoot,name);if(!inside(canonicalRoot,file)||/[\\\0]/.test(name))throw Error('BUNDLE_INPUT');return {file,value,name};});
      const stats=await Promise.all(inputFiles.map(async({file,name})=>{
        const info=await lstat(file);
        if(!info.isFile()||info.isSymbolicLink()||await realpath(file)!==file)throw Error('BUNDLE_INPUT');
        return info;
      }));
      const key=indexSha+'|'+sha256(manifestBytes)+'|'+[manifestFile.info,js.info,css.info,...stats].map(signature).join('|');
      if(bundleMemo&&bundleMemo.key===key)return bundleMemo.bundle;
      bundleMemo=null;
      const jsBytes=await readFile(js.file),cssBytes=await readFile(css.file);
      if(sha256(jsBytes)!==manifest.jsSha256||sha256(cssBytes)!==manifest.cssSha256)return null;
      for(const {file,value} of inputFiles)if(sha256(await readFile(file))!==value)return null;
      const html=rewriteIndex(indexBody.toString('utf8'),manifest);
      const bundle=html!==null?{html,jsBytes,cssBytes}:null;
      bundleMemo={key,bundle};
      return bundle;
    }catch{return null;}
  }
  return async function nativeContent(request){
    const headers={'content-security-policy':nativeContentSecurityPolicy(),'x-content-type-options':'nosniff','cache-control':'no-store'};
    const denied=status=>new Response('Unavailable',{status,headers});
    try{
      const u=new URL(typeof request==='string'?request:request.url);
      if(request?.method&&request.method!=='GET')return denied(405);
      if(u.protocol!=='synk-desktop:'||u.host!=='platform'||u.username||u.password||u.search||u.hash)return denied(404);
      const decoded=decodeURIComponent(u.pathname);
      // 빈 경로 조각(연속 슬래시 `//` 포함), `.` · `..`, 역슬래시, 널 바이트, 이중 인코딩 모두 차단
      if(!decoded.startsWith('/')||/[\\\0]/.test(decoded)||decoded.slice(1).split('/').some(p=>!p||p==='..'||p==='.')||/%[0-9a-f]{2}/i.test(decoded))return denied(404);
      const asset=decoded.startsWith('/assets/'),subName=asset?'assets':'renderer',root=path.join(appRoot,subName);
      const relative=asset?decoded.slice(8):decoded.slice(1),target=path.resolve(root,relative),mime=MIME[path.extname(target).toLowerCase()];
      if(!mime||!inside(root,target))return denied(404);
      // 번들 URL 직접 요청 시 정규화된 대상 경로로 식별해 영수증·해시 검증을 통과한 바이트만 반환한다(불일치·무효 번들은 404 거부)
      const bundleJsTarget=path.resolve(root,BUNDLE_JS),bundleCssTarget=path.resolve(root,BUNDLE_CSS);
      if(!asset&&(target===bundleJsTarget||target===bundleCssTarget)){
        const indexEntry=await load(root,subName,'index.html',path.resolve(root,'index.html'));
        if(!indexEntry)return denied(404);
        const bundle=await validatedBundle(indexEntry.body,indexEntry.canonicalRoot);
        if(!bundle)return denied(404);
        const body=target===bundleJsTarget?bundle.jsBytes:bundle.cssBytes;
        return new Response(body,{headers:{...headers,'content-type':mime,...(immutable?{'cache-control':'private, max-age=3600'}:{})}});
      }
      const entry=await load(root,subName,relative,target);
      if(!entry)return denied(404);
      let body=entry.body;
      if(!asset&&target===path.resolve(root,'index.html')){const bundle=await validatedBundle(body,entry.canonicalRoot);if(bundle)body=Buffer.from(bundle.html,'utf8');}
      const kept={...headers,'content-type':mime,...(immutable?{'cache-control':'private, max-age=3600'}:{})};
      // 영상은 청한 자리만 나눠 준다(206). 이 답이 없으면 앱 안 주소의 영상은 열리지 않고, 열려도 되풀이할 때 처음으로 돌아가지 못한다
      const range=mime.startsWith('video/')?/^bytes=(\d{1,15})-(\d{0,15})$/.exec(request?.headers?.get?.('range')||''):null;
      if(range){
        const from=Number(range[1]),to=range[2]?Math.min(Number(range[2]),body.length-1):body.length-1;
        if(from>=body.length||to<from)return new Response(null,{status:416,headers:{...headers,'content-range':'bytes */'+body.length}});
        return new Response(body.subarray(from,to+1),{status:206,headers:{...kept,'accept-ranges':'bytes','content-range':'bytes '+from+'-'+to+'/'+body.length,'content-length':String(to-from+1)}});
      }
      return new Response(body,{headers:kept});
    }catch{return denied(404);}
  };
}
module.exports={createNativeContent,rewriteIndex,STYLESHEET_LINK,MODULE_SCRIPT,BUNDLE_JS,BUNDLE_CSS,BUNDLE_MANIFEST,CACHE_MAX_ENTRIES,CACHE_MAX_BYTES};
