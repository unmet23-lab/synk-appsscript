'use strict';
// 솔리오 PC 앱 첫 화면 번들(트랙 2): renderer/index.html이 따로 읽는 CSS 31개와 ESM 118개를
// dist/launcher.bundle.css · dist/launcher.bundle.mjs 두 파일로 묶고, 원천 대조용 bundle-manifest.json을 남긴다.
// 원천 index.html은 고치지 않는다. native-content.cjs가 해시가 모두 맞을 때만 응답 본문에서 두 줄로 바꿔 서빙한다.
// esbuild가 없으면 빌드를 깨지 않고 { ok:false, skipped:true }로 돌아간다(앱은 개별 원천 파일을 그대로 서빙한다).
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');

const DESKTOP_ROOT=path.resolve(__dirname,'..');
const ESBUILD_SEARCH=[DESKTOP_ROOT,path.resolve(DESKTOP_ROOT,'..','experiences','synk-account'),path.resolve(DESKTOP_ROOT,'..')];
const JS_FILE='dist/launcher.bundle.mjs',CSS_FILE='dist/launcher.bundle.css',MANIFEST_FILE='bundle-manifest.json';
// index.html에서 CSS를 뽑는 규칙. native-content.cjs가 같은 규칙으로 바꿔 쓰므로 둘이 같아야 한다
const STYLESHEET_LINK=/<link rel="stylesheet" href="\.\/([^"]+\.css)">/g;
const MODULE_SCRIPT='<script type="module" src="./launcher.mjs"></script>';

const sha256=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const posix=value=>value.split(path.sep).join('/');
const normPath=p=>process.platform==='win32'?p.toLowerCase():p;

function isStrictlyInside(parentReal,childReal){
  const p=normPath(parentReal),c=normPath(childReal);
  return c.startsWith(p.endsWith(path.sep)?p:p+path.sep);
}

// 원천 루트(realRendererDir) 아래의 비링크 정규 파일인지(중간 디렉터리 포함) 확인한다.
function assertSafeRendererFile(rendererDir,realRendererDir,relName){
  if(typeof relName!=='string'||!relName||/[\\\0]/.test(relName))throw Error('Unsafe renderer input: '+relName);
  const segs=relName.split('/');
  if(segs.some(s=>!s||s==='.'||s==='..'))throw Error('Input escapes renderer: '+relName);
  let cur=rendererDir;
  for(const seg of segs){
    cur=path.join(cur,seg);
    const lst=fs.lstatSync(cur);
    if(lst.isSymbolicLink())throw Error('Symlink input cannot be bundled: '+relName);
  }
  const finalStat=fs.lstatSync(cur);
  if(!finalStat.isFile())throw Error('Non-file input cannot be bundled: '+relName);
  const realFile=fs.realpathSync(cur);
  if(!isStrictlyInside(realRendererDir,realFile))throw Error('Input realpath escapes renderer: '+relName);
  return realFile;
}

function findEsbuild(search=ESBUILD_SEARCH){
  for(const dir of search){
    try{
      const nmDir=path.join(path.resolve(dir),'node_modules');
      let realNm;try{realNm=fs.realpathSync(nmDir);}catch{continue;}
      const resolved=require.resolve('esbuild',{paths:[dir]});
      const realResolved=fs.realpathSync(resolved);
      // 찾은 꾸러미가 정말 이 탐색 자리(dir/node_modules, 정션·심볼릭 링크 실제 경로 포함) 안에 있어야 한다
      if(!isStrictlyInside(realNm,realResolved))continue;
      return require(resolved);
    }catch{}
  }
  return null;
}

function cssInputsOf(indexHtml){return [...indexHtml.matchAll(STYLESHEET_LINK)].map(match=>match[1]);}

// native-content.cjs의 rewriteIndex와 동일한 구조 검증: CSS 링크들이 연속 블록이고 MODULE_SCRIPT가 정확히 1회 있어야 한다.
function canRewriteIndex(indexHtml,cssInputs){
  const links=[...indexHtml.matchAll(STYLESHEET_LINK)];
  if(JSON.stringify(links.map(m=>m[1]))!==JSON.stringify(cssInputs))return false;
  if(indexHtml.split(MODULE_SCRIPT).length!==2)return false;
  for(let i=1;i<links.length;i++)if(indexHtml.slice(links[i-1].index+links[i-1][0].length,links[i].index).trim())return false;
  return true;
}

// dist/에서 읽혀도 같은 파일을 가리키도록 CSS 안의 상대 url()을 배포 위치(virtualOutDir = renderer/dist) 기준으로 고친다.
// CSS 주석(/*...*/)과 문자열("...", '...') 안의 url(...) 문구는 건드리지 않고, 따옴표 url("... (...) ...")의 괄호도 보존한다.
// /assets/... 절대 경로, data:, #id, 외부 주소는 그대로 둔다
function unescapeCssUrl(raw){
  return raw.replace(/\\([0-9a-fA-F]{1,6})\s?|\\([\s\S])/g,(_,hex,ch)=>hex?String.fromCodePoint(parseInt(hex,16)):ch);
}
function rebaseCssUrlValue(rawUrl,cssFile,virtualOutDir){
  const value=unescapeCssUrl(rawUrl.trim());
  if(!value||/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(value))return null;
  const target=path.resolve(path.dirname(cssFile),value);
  let rebased=posix(path.relative(virtualOutDir,target));
  if(!rebased.startsWith('.'))rebased='./'+rebased;
  return rebased;
}
function rebaseCssUrls(css,cssFile,virtualOutDir){
  let out='',i=0;
  const n=css.length;
  while(i<n){
    const ch=css[i];
    if(ch==='/'&&css[i+1]==='*'){
      const end=css.indexOf('*/',i+2);
      const stop=end<0?n:end+2;
      out+=css.slice(i,stop);i=stop;continue;
    }
    if(ch==='"'||ch==="'"){
      let j=i+1;
      while(j<n){if(css[j]==='\\')j+=2;else if(css[j]===ch){j++;break;}else j++;}
      out+=css.slice(i,j);i=j;continue;
    }
    if((ch==='u'||ch==='U')&&css.slice(i,i+4).toLowerCase()==='url('&&(i===0||!/[a-z0-9_-]/i.test(css[i-1]))){
      let j=i+4;
      while(j<n&&/\s/.test(css[j]))j++;
      const q=css[j]==='"'||css[j]==="'"?css[j]:'';
      if(q){
        let k=j+1;
        while(k<n){if(css[k]==='\\')k+=2;else if(css[k]===q)break;else k++;}
        if(k<n&&css[k]===q){
          let close=k+1;
          while(close<n&&/\s/.test(css[close]))close++;
          if(css[close]===')'){
            const rebased=rebaseCssUrlValue(css.slice(j+1,k),cssFile,virtualOutDir);
            out+=rebased!==null?'url('+q+rebased+q+')':css.slice(i,close+1);
            i=close+1;continue;
          }
        }
      }else{
        let k=j;
        while(k<n&&css[k]!==')')k++;
        if(k<n&&css[k]===')'){
          const inner=css.slice(j,k).trim();
          if(!/[\r\n]/.test(inner)){
            const rebased=rebaseCssUrlValue(inner,cssFile,virtualOutDir);
            out+=rebased!==null?'url('+rebased+')':css.slice(i,k+1);
            i=k+1;continue;
          }
        }
      }
    }
    out+=ch;i++;
  }
  return out;
}

// import.meta.url은 묶인 뒤 dist/launcher.bundle.mjs를 가리키게 된다.
// 배포 위치(renderer/dist) 기준으로 ../launcher.mjs URL을 정의하고,
// 진입점(launcher.mjs) 이외의 모듈은 오직 `new URL('./...', import.meta.url)` 상대 경로 기준점 용도일 때만 허용한다.
const MODULE_URL_NAME='__synkRendererModuleUrl';
function moduleUrlBanner(rendererDir,virtualOutDir){
  let relative=posix(path.relative(virtualOutDir,path.join(rendererDir,'launcher.mjs')));if(!relative.startsWith('.'))relative='./'+relative;
  return 'const '+MODULE_URL_NAME+'=new URL('+JSON.stringify(relative)+',import.meta.url).href;';
}
function assertImportMetaSafe(rendererDir,inputs){
  const entryPath=path.resolve(rendererDir,'launcher.mjs');
  for(const name of inputs){
    if(!/\.m?js$/.test(name))continue;
    const file=path.resolve(rendererDir,name);
    const src=fs.readFileSync(file,'utf8');
    if(!/\bimport\s*\.\s*meta\b/.test(src))continue;
    if(path.dirname(file)!==rendererDir)throw Error('import.meta outside the renderer top folder cannot be bundled: '+name);
    if(normPath(file)===normPath(entryPath)){
      // 진입점(launcher.mjs)도 esbuild define이 치환하는 `import.meta.url` 외의 `import.meta` 참조(구조분해 · 공백 포함)는 금지한다
      if(/\bimport\s*\.\s*meta\b/.test(src.replace(/\bimport\.meta\.url\b/g,'')))throw Error('Entry module uses import.meta beyond import.meta.url: '+name);
    }else{
      // 진입점이 아닌 최상위 모듈은 `new URL('./<파일>', import.meta.url)` 기준점 용도만 허용한다(자신의 파일명 URL 자체를 반환하는 경우는 개별 서빙)
      const stripped=src.replace(/new\s+URL\(\s*['"]\.\/[^'"]+['"]\s*,\s*import\.meta\.url\s*\)/g,'');
      if(/\bimport\s*\.\s*meta\b/.test(stripped))throw Error('Non-entry module uses import.meta beyond relative URL base: '+name);
    }
  }
}

// CSS 주석/문자열 바깥에 @import 규칙이 있는지 확인한다(단순 연결 시 앞 파일 규칙 뒤에 놓여 브라우저가 무시하는 문제 방지)
function hasCssAtImport(css){
  const noComments=css.replace(/\/\*[\s\S]*?\*\//g,'');
  return /(^|[;{}\r\n])\s*@import\b/i.test(noComments);
}

function assertSafeOutDir(outDir,rendererDir,realRendererDir){
  // rendererDir 내부 출력(기본값 renderer/dist)은 rendererDir 아래 상대 세그먼트만 검사해 macOS /var -> /private/var 같은 OS 시스템 심볼릭 링크 상위 경로와 양립한다(CB1)
  if(isStrictlyInside(rendererDir,outDir)){
    const rel=path.relative(rendererDir,outDir);
    const segs=rel.split(path.sep).filter(Boolean);
    let cur=rendererDir;
    for(const seg of segs){
      cur=path.join(cur,seg);
      let st;
      try{st=fs.lstatSync(cur);}catch{break;}
      if(st.isSymbolicLink())throw Error('outDir contains symlink/junction: '+cur);
      if(!st.isDirectory())throw Error('outDir parent is not a directory: '+cur);
    }
  }else{
    const parsed=path.parse(outDir);
    const segs=path.relative(parsed.root,outDir).split(path.sep).filter(Boolean);
    let cur=parsed.root;
    for(const seg of segs){
      cur=path.join(cur,seg);
      if(process.platform==='darwin'&&(cur==='/var'||cur==='/tmp'))continue;
      let st;
      try{st=fs.lstatSync(cur);}catch{break;}
      if(st.isSymbolicLink())throw Error('outDir contains symlink/junction: '+cur);
      if(!st.isDirectory())throw Error('outDir parent is not a directory: '+cur);
    }
  }
  fs.mkdirSync(outDir,{recursive:true});
  const outStat=fs.lstatSync(outDir);
  if(outStat.isSymbolicLink()||!outStat.isDirectory())throw Error('outDir must be a real directory');
  const realOut=fs.realpathSync(outDir);
  if(isStrictlyInside(rendererDir,outDir)&&!isStrictlyInside(realRendererDir,realOut))throw Error('outDir realpath escapes renderer');
  return realOut;
}

function writeAtomic(file,bytes){
  const temp=file+'.'+process.pid+'.'+crypto.randomBytes(6).toString('hex')+'.tmp';
  let renamed=false;
  try{
    fs.writeFileSync(temp,bytes,{flag:'wx'});
    fs.renameSync(temp,file);
    renamed=true;
  }catch(err){
    if(!renamed&&err?.code!=='EEXIST')try{fs.rmSync(temp,{force:true});}catch{}
    throw err;
  }
}

function buildRendererBundle({rendererDir,outDir=path.join(rendererDir,'dist'),esbuildImpl}={}){
  if(!rendererDir)throw Error('rendererDir is required');
  rendererDir=path.resolve(rendererDir);outDir=path.resolve(outDir);
  const esbuild=esbuildImpl||findEsbuild();
  if(!esbuild||typeof esbuild.buildSync!=='function'||typeof esbuild.transformSync!=='function')return {ok:false,skipped:true,reason:'ESBUILD_UNAVAILABLE'};
  const manifestPath=path.join(outDir,MANIFEST_FILE);
  let safeOutDirReady=false;
  try{
    const dirStat=fs.lstatSync(rendererDir);
    if(dirStat.isSymbolicLink()||!dirStat.isDirectory())throw Error('rendererDir must be a real directory');
    const realRendererDir=fs.realpathSync(rendererDir);
    const indexFile=assertSafeRendererFile(rendererDir,realRendererDir,'index.html');
    const indexBytes=fs.readFileSync(indexFile),indexHtml=indexBytes.toString('utf8');
    // 출력 경로(outDir)의 비링크 여부를 선검증해 건너뜀(NO_MODULE_ENTRY/UNREWRITABLE_INDEX) 때도 옛 영수증이 남지 않게 정리한다(GB8)
    assertSafeOutDir(outDir,rendererDir,realRendererDir);
    safeOutDirReady=true;
    fs.rmSync(manifestPath,{force:true});
    if(!indexHtml.includes(MODULE_SCRIPT))return {ok:false,skipped:true,reason:'NO_MODULE_ENTRY'};
    const cssInputs=cssInputsOf(indexHtml);
    if(!canRewriteIndex(indexHtml,cssInputs))return {ok:false,skipped:true,reason:'UNREWRITABLE_INDEX'};
    // 모든 CSS 입력이 링크가 아닌 rendererDir 내부 파일인지 실제 경로까지 검증한다
    for(const name of cssInputs)assertSafeRendererFile(rendererDir,realRendererDir,name);
    // URL 기준은 항상 배포 위치(renderer/dist)로 계산한다(outDir는 파일 출력 위치로만 쓴다)
    const virtualOutDir=path.join(rendererDir,'dist');
    assertSafeRendererFile(rendererDir,realRendererDir,'launcher.mjs');
    // preserveSymlinks: true, write: false로 디스크에 쓰기 전 metafile 그래프 전체의 경계·비링크를 검증한다(설계 검토 합의)
    const result=esbuild.buildSync({entryPoints:[path.join(rendererDir,'launcher.mjs')],bundle:true,format:'esm',platform:'browser',target:['chrome130'],minify:true,legalComments:'none',preserveSymlinks:true,
      outfile:path.join(outDir,'launcher.bundle.mjs'),write:false,metafile:true,absWorkingDir:rendererDir,logLevel:'silent',define:{'import.meta.url':MODULE_URL_NAME},banner:{js:moduleUrlBanner(rendererDir,virtualOutDir)}});
    if(Array.isArray(result.warnings)&&result.warnings.some(w=>/dynamic|import/i.test(String(w?.id||w?.text||'')))){
      throw Error('Unresolved dynamic import cannot be bundled safely');
    }
    if(!Array.isArray(result.outputFiles)||result.outputFiles.length!==1){
      throw Error('JS bundle produced unexpected extra output files (such as CSS imports)');
    }
    for(const [inKey,inInfo] of Object.entries(result.metafile?.inputs||{})){
      const inAbs=path.resolve(rendererDir,inKey);
      for(const imp of inInfo.imports||[]){
        if(imp.external)throw Error('External import cannot be bundled: '+imp.path);
        if(typeof imp.original==='string'){
          if(!imp.original.startsWith('./')&&!imp.original.startsWith('../')){
            throw Error('External or bare import cannot be bundled: '+imp.original);
          }
          const origRel=posix(path.relative(rendererDir,path.resolve(path.dirname(inAbs),imp.original)));
          assertSafeRendererFile(rendererDir,realRendererDir,origRel);
        }
      }
    }
    for(const outInfo of Object.values(result.metafile?.outputs||{})){
      for(const imp of outInfo.imports||[]){
        throw Error('Bundled output retains unresolved import: '+(imp.path||imp.kind));
      }
    }
    const jsOut=result.outputFiles.find(file=>path.resolve(file.path)===path.join(outDir,'launcher.bundle.mjs'));
    if(!jsOut)throw Error('esbuild produced no launcher bundle');
    const jsBytes=Buffer.from(jsOut.contents);
    const jsCode=jsBytes.toString('utf8');
    const bannerPrefix=moduleUrlBanner(rendererDir,virtualOutDir);
    const bodyWithoutBanner=jsCode.startsWith(bannerPrefix)?jsCode.slice(bannerPrefix.length):jsCode;
    if(/\bimport\s*\.\s*meta\b/.test(bodyWithoutBanner)){
      throw Error('Bundled output retains unresolved import.meta reference');
    }
    if(/\bimport\s*\(/.test(jsCode)){
      // AST 수준 검사: esbuild가 동적 import()를 __toESM(require(...))로 낮추는 횟수가 늘면 실제 동적 import 표현식이 남은 것이다
      const checkOut=esbuild.transformSync(jsCode,{loader:'js',format:'esm',target:['chrome130'],supported:{'dynamic-import':false}}).code;
      if(checkOut.split('__toESM(require(').length>jsCode.split('__toESM(require(').length){
        throw Error('Unresolved dynamic import() cannot be bundled safely');
      }
    }
    const jsInputs=Object.keys(result.metafile.inputs).map(name=>posix(path.relative(rendererDir,path.resolve(rendererDir,name)))).sort();
    // 모든 JS 입력이 링크가 아닌 rendererDir 내부 파일인지 재검증한다(외부 입력 1개라도 있으면 번들 차단)
    for(const name of jsInputs)assertSafeRendererFile(rendererDir,realRendererDir,name);
    assertImportMetaSafe(rendererDir,jsInputs);
    const cssParts=[],cssHashes={};
    for(let i=0;i<cssInputs.length;i++){
      const name=cssInputs[i],file=path.join(rendererDir,name);
      const rawBytes=fs.readFileSync(file),raw=rawBytes.toString('utf8');
      if(hasCssAtImport(raw))throw Error('CSS @import cannot be bundled safely: '+name);
      cssHashes[name]=sha256(rawBytes);
      cssParts.push('/* '+name+' */\n'+rebaseCssUrls(raw,file,virtualOutDir));
    }
    const combined=cssParts.join('\n');
    const cssRes=esbuild.transformSync(combined,{loader:'css',minify:true,legalComments:'none',target:['chrome130']});
    if(Array.isArray(cssRes.warnings)&&cssRes.warnings.some(w=>/@import/i.test(String(w?.text||''))))throw Error('CSS @import ordering warning during bundle');
    if(hasCssAtImport(cssRes.code))throw Error('Escaped CSS @import cannot be bundled safely');
    const cssBytes=Buffer.from(cssRes.code,'utf8');
    const inputHashes={};
    for(const name of [...cssInputs,...jsInputs].sort()){
      const currentHash=sha256(fs.readFileSync(path.join(rendererDir,name)));
      if(cssHashes[name]&&cssHashes[name]!==currentHash)throw Error('Renderer CSS changed during bundle build: '+name);
      inputHashes[name]=currentHash;
    }
    if(sha256(fs.readFileSync(indexFile))!==sha256(indexBytes))throw Error('index.html changed during bundle build');
    writeAtomic(path.join(outDir,'launcher.bundle.mjs'),jsBytes);
    writeAtomic(path.join(outDir,'launcher.bundle.css'),cssBytes);
    const manifest={version:1,indexSha256:sha256(indexBytes),jsFile:JS_FILE,jsSha256:sha256(jsBytes),cssFile:CSS_FILE,cssSha256:sha256(cssBytes),
      cssInputs,jsInputCount:jsInputs.length,
      // 개발 판(포장 전)은 이 원천 해시로 묶은 뒤 바뀐 파일이 있는지 보고, 하나라도 다르면 원천을 서빙한다
      inputs:inputHashes,
      externalInputs:0};
    writeAtomic(manifestPath,Buffer.from(JSON.stringify(manifest,null,2)+'\n'));
    return {ok:true,outDir,manifest,jsBytes:jsBytes.length,cssBytes:cssBytes.length};
  }catch(error){
    if(safeOutDirReady)try{fs.rmSync(manifestPath,{force:true});}catch{}
    return {ok:false,skipped:false,reason:'BUILD_FAILED',message:String(error?.message||error).slice(0,2000)};
  }
}

if(require.main===module){
  const args=process.argv.slice(2),option=name=>{const hit=args.find(arg=>arg.startsWith('--'+name+'='));return hit?hit.slice(name.length+3):undefined;};
  const rendererDir=path.resolve(option('renderer')||path.join(DESKTOP_ROOT,'renderer'));
  const result=buildRendererBundle({rendererDir,...(option('out')?{outDir:path.resolve(option('out'))}:{})});
  const {manifest,...summary}=result;
  process.stdout.write(JSON.stringify(manifest?{...summary,jsInputCount:manifest.jsInputCount,cssInputs:manifest.cssInputs.length}:summary)+'\n');
  if(!result.ok&&!result.skipped)process.exitCode=1;
}
module.exports={buildRendererBundle,findEsbuild,cssInputsOf,canRewriteIndex,rebaseCssUrls,STYLESHEET_LINK,MODULE_SCRIPT,MANIFEST_FILE,JS_FILE,CSS_FILE};
