import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

// 워크스페이스 첫 화면(GET /)의 묶음.
// 디스크의 public/index.html은 스타일 62개와 스크립트 69개를 하나씩 적은 그대로 둔다(그 원문을 읽는 테스트와
// 정적 세트의 파일 한 개 교체가 그대로 돈다). 서버가 그 문서를 내보낼 때만:
//  - <head>의 허용된 순수 <link rel="stylesheet" href="/이름.css"> 들을 /ws-bundle.css?v=<sha256> 하나로,
//  - <body>에서 <template>·주석 바깥의 허용된 순수 <script src="/이름.js"></script> 들을 마지막 자리의 /ws-bundle.js?v=<sha256> 하나로 줄인다.
// media·disabled·title·integrity·async·defer·type="module"·data-* 같은 추가 속성이나 하위 경로가 붙은 태그는 묶지 않고 그대로 두며,
// 묶음 범위 중간에 그런 비번들 스타일/동기 스크립트가 끼어 순서가 뒤바뀔 수 있으면 그쪽은 개별 태그로 안전 폴백한다(GA2·GA8·A3·A8).
// <head>의 /workspace-theme.js와 두 <template> 안의 지연 자산은 묶지 않는다.
// 이 모듈은 파일 경로를 스스로 짓지 않는다. 경로는 모두 서버가 넘기는 entryPath · cacheDir와 resolveAsset · resolveCssImport에서만 온다.

const TEMPLATE=/<template\b[^>]*>[\s\S]*?<\/template>/gi;
const HTML_COMMENT=/<!--[\s\S]*?-->/g;
// 추가 속성이나 하위 폴더가 없는 순수 <link rel="stylesheet" href="/파일.css"> 만 묶는다(GA4·CA6).
const PLAIN_STYLESHEET=/<link\s+(?:rel=(["'])stylesheet\1\s+href=(["'])(\/[^/"'?#\s]+\.css)\2|href=(["'])(\/[^/"'?#\s]+\.css)\4\s+rel=(["'])stylesheet\6)\s*\/?>/gi;
// 추가 속성이나 하위 폴더가 없는 순수 <script src="/파일.js"></script> 만 묶는다.
const PLAIN_SCRIPT=/<script\s+src=(["'])(\/[^/"'?#\s]+\.js)\1\s*><\/script>/gi;
// 주석과 일반 문자열을 공백으로 가린 CSS에서 문장 경계 뒤의 @import만 잡는다(A4·CA3·GA4). lookbehind로 ; 를 소비하지 않아 연속 @import도 모두 잡는다.
const IMPORT_URL=/(?:^|(?<=[;{}\r\n]))[ \t]*(@import\s+url\(\s*(['"]?)(\/[^'")?#\s]+\.css)\2\s*\)\s*;)/g;
const ANY_IMPORT=/(?:^|(?<=[;{}\r\n]))[ \t]*(@import\b[^;]*;)/g;
const STRICT=/^(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*(?:\n|$))*(['"])use strict\1/;
const SHA43=/^[A-Za-z0-9_-]{43}$/;
const CLASSIC_JS_MIME=/^(?:text|application)\/(?:x-)?(?:java|ecma)script(?:\s*;|$)/i;

// HTML 주석과 <script>/<style> 본문, 속성값 따옴표 안의 '>'까지 정확히 존중해 여는 태그와 속성 Map을 추출한다(r5 A1·A2·GA1·GA3·GA4·GA9).
export function scanOpenTags(html,tagNames){
  const source=String(html),tags=[];let i=0;
  while(i<source.length){
    const lt=source.indexOf('<',i);if(lt<0)break;
    if(source.startsWith('<!--',lt)){const end=source.indexOf('-->',lt+4);i=end<0?source.length:end+3;continue;}
    const head=/^<([A-Za-z][A-Za-z0-9-]*)(?=[\s/>]|$)/.exec(source.slice(lt,lt+64));
    if(!head){i=lt+1;continue;}
    const tag=head[1].toLowerCase();let j=lt+head[0].length,quote=null;
    while(j<source.length){
      const ch=source[j];
      if(quote){if(ch===quote)quote=null;j++;continue;}
      if(ch==='"'||ch==="'"){quote=ch;j++;continue;}
      if(ch==='>'){j++;break;}
      j++;
    }
    const openEnd=j;let bodyEnd=openEnd;
    if(tag==='script'||tag==='style'){
      const closeRe=new RegExp(`<\\/${tag}\\s*>`,'ig');
      closeRe.lastIndex=openEnd;
      const closeMatch=closeRe.exec(source);
      bodyEnd=closeMatch?closeMatch.index+closeMatch[0].length:source.length;
    }
    if(tagNames.has(tag)){
      let attrEnd=source[openEnd-1]==='>'?openEnd-1:openEnd;
      if(!quote&&attrEnd>lt+head[0].length&&source[attrEnd-1]==='/')attrEnd--;
      const rawAttrs=source.slice(lt+head[0].length,attrEnd),attrs=new Map();let p=0;
      while(p<rawAttrs.length){
        while(p<rawAttrs.length&&/[\s/]/.test(rawAttrs[p]))p++;
        if(p>=rawAttrs.length)break;
        const kStart=p;
        while(p<rawAttrs.length&&!/[\s=/>]/.test(rawAttrs[p]))p++;
        const key=rawAttrs.slice(kStart,p).toLowerCase();
        while(p<rawAttrs.length&&/\s/.test(rawAttrs[p]))p++;
        let val='';
        if(rawAttrs[p]==='='){
          p++;while(p<rawAttrs.length&&/\s/.test(rawAttrs[p]))p++;
          if(rawAttrs[p]==='"'||rawAttrs[p]==="'"){
            const q=rawAttrs[p++];const vStart=p;
            while(p<rawAttrs.length&&rawAttrs[p]!==q)p++;
            val=rawAttrs.slice(vStart,p);if(p<rawAttrs.length)p++;
          }else{
            const vStart=p;
            while(p<rawAttrs.length&&!/[\s>]/.test(rawAttrs[p]))p++;
            val=rawAttrs.slice(vStart,p);
          }
        }
        if(key&&!attrs.has(key))attrs.set(key,val);
      }
      tags.push({tag,start:lt,end:bodyEnd,openEnd,attrs});
    }
    i=bodyEnd;
  }
  return tags;
}

function isDeferredScript(attrs){
  if(attrs.has('async')||attrs.has('defer')||attrs.has('nomodule'))return true;
  if(!attrs.has('type'))return false;
  const val=(attrs.get('type')||'').trim();
  return val!==''&&!CLASSIC_JS_MIME.test(val);
}

const signatureOf=details=>[details.size,details.mtimeNs??details.mtimeMs,details.ctimeNs??details.ctimeMs].join(':');
const sha=bytes=>createHash('sha256').update(bytes).digest('base64url');
const note=urlPath=>String(urlPath).replace(/\*\//g,'*\\/');
const text=bytes=>{const value=Buffer.isBuffer(bytes)?bytes.toString('utf8'):String(bytes);return value.charCodeAt(0)===0xFEFF?value.slice(1):value;};

// CSS 블록 주석(/* ... */)과 url()·@import·@charset 바깥의 문자열 리터럴("...", '...')을 같은 길이의 공백으로 가려 문자 인덱스를 유지한다(A4·CA3·GA4).
function maskCssForImports(source){
  let out='',i=0;
  while(i<source.length){
    const ch=source[i];
    if(ch==='/'&&source[i+1]==='*'){
      const end=source.indexOf('*/',i+2),stop=end<0?source.length:end+2;
      for(let k=i;k<stop;k++)out+=source[k]==='\n'?'\n':' ';
      i=stop;continue;
    }
    // 따옴표 없는 url(...) 안의 이스케이프된 따옴표(\' / \")가 문자열 시작으로 오인되지 않도록 괄호 끝까지 그대로 통과시킨다(GA3).
    if((ch==='u'||ch==='U')&&/^url\(/i.test(source.slice(i,i+4))&&(i===0||!/[A-Za-z0-9_-]/.test(source[i-1]))){
      let j=i+4;
      while(j<source.length&&/\s/.test(source[j]))j++;
      if(j<source.length&&source[j]!=='"'&&source[j]!=="'"){
        while(j<source.length){
          if(source[j]==='\\'&&j+1<source.length){j+=2;continue;}
          if(source[j]===')'){j++;break;}
          j++;
        }
        out+=source.slice(i,j);i=j;continue;
      }
    }
    if(ch==='"'||ch==="'"){
      const prefix=out.slice(Math.max(0,out.length-24));
      const keep=/(?:url\(\s*|@import\s+|@charset\s+)$/i.test(prefix);
      let j=i+1;
      while(j<source.length){
        if(source[j]==='\\'&&j+1<source.length){j+=2;continue;}
        if(source[j]===ch){j++;break;}
        j++;
      }
      if(keep)out+=source.slice(i,j);
      else for(let k=i;k<j;k++)out+=source[k]==='\n'?'\n':' ';
      i=j;continue;
    }
    out+=ch;i++;
  }
  return out;
}

// 규칙 유무 판정: 주석만 가리고 문자열은 값으로 남겨 둔다(예: content:"" 도 규칙).
function maskCssCommentsOnly(source){
  let out='',i=0,quote=null;
  while(i<source.length){
    const ch=source[i];
    if(quote){
      out+=ch;
      if(ch==='\\'&&i+1<source.length)out+=source[++i];
      else if(ch===quote)quote=null;
      i++;continue;
    }
    if(ch==='"'||ch==="'"){quote=ch;out+=ch;i++;continue;}
    if(ch==='/'&&source[i+1]==='*'){
      const end=source.indexOf('*/',i+2),stop=end<0?source.length:end+2;
      for(let k=i;k<stop;k++)out+=source[k]==='\n'?'\n':' ';
      i=stop;continue;
    }
    out+=ch;i++;
  }
  return out;
}

const hasRules=css=>/\S/.test(maskCssCommentsOnly(css).replace(ANY_IMPORT,' ').replace(/@charset\s+(['"])[^'"]*\1\s*;/gi,' '));

function section(source,tag){
  const open=new RegExp(`<${tag}\\b[^>]*>`,'i').exec(source);if(!open)return null;
  const close=source.toLowerCase().indexOf(`</${tag}>`,open.index+open[0].length);
  return {start:open.index+open[0].length,end:close<0?source.length:close};
}

// 문서 안의 위치까지 함께 돌려준다. <template>과 HTML 주석(<!-- ... -->) 안은 어느 쪽에도 넣지 않는다(A3).
// 비번들 스타일(<link media=...>·<style>)과 비번들 동기 스크립트(<script data-*>·인라인) 위치도 함께 돌려 순서 역전을 차단한다(GA2·GA8·A3·A8).
export function parseWorkspaceEntry(htmlSource){
  const source=text(htmlSource);
  const templates=[...source.matchAll(TEMPLATE)].map(m=>({start:m.index,end:m.index+m[0].length}));
  const comments=[...source.matchAll(HTML_COMMENT)].map(m=>({start:m.index,end:m.index+m[0].length}));
  const excluded=[...templates,...comments];
  const outside=index=>!excluded.some(range=>index>=range.start&&index<range.end);
  const within=(range,index)=>range&&index>=range.start&&index<range.end;
  const head=section(source,'head'),body=section(source,'body'),headCss=[],bodyJs=[],headBarriers=[],bodySyncBarriers=[];
  const plainCssStarts=new Set(),plainJsStarts=new Set();
  for(const m of source.matchAll(PLAIN_STYLESHEET)){
    if(!within(head,m.index)||!outside(m.index))continue;
    plainCssStarts.add(m.index);
    headCss.push({urlPath:m[3]||m[5],start:m.index,end:m.index+m[0].length,tag:m[0]});
  }
  for(const m of source.matchAll(PLAIN_SCRIPT)){
    if(!within(body,m.index)||!outside(m.index))continue;
    plainJsStarts.add(m.index);
    bodyJs.push({urlPath:m[2],start:m.index,end:m.index+m[0].length,tag:m[0]});
  }
  // 문자 단위 태그 스캐너로 속성값 따옴표 안의 '>'나 공백/따옴표 변형까지 빠짐없이 장벽으로 잡는다(r5 A1·A4·A5·GA1·GA8·GA11).
  for(const t of scanOpenTags(source,new Set(['link','style','script']))){
    if(!outside(t.start))continue;
    if(within(head,t.start)&&(t.tag==='style'||(t.tag==='link'&&/\bstylesheet\b/i.test(t.attrs.get('rel')||'')))){
      if(!plainCssStarts.has(t.start))headBarriers.push({start:t.start,end:t.end});
    }else if(within(body,t.start)&&t.tag==='script'){
      if(!plainJsStarts.has(t.start)&&!isDeferredScript(t.attrs))bodySyncBarriers.push({start:t.start,end:t.end});
    }
  }
  return {headCss,bodyJs,templates,headBarriers,bodySyncBarriers};
}

// 지울 태그가 줄에 혼자 있으면 그 줄의 앞 공백과 줄바꿈까지 걷어 낸다.
function lineSpan(source,start,end){
  let from=start;while(from>0&&(source[from-1]===' '||source[from-1]==='\t'))from--;
  if(from>0&&source[from-1]!=='\n')return {start,end};
  let to=end;while(to<source.length&&(source[to]===' '||source[to]==='\t'))to++;
  if(source[to]==='\r')to++;
  if(source[to]==='\n')return {start:from,end:to+1};
  return to>=source.length?{start:from,end:to}:{start,end};
}

// 공개 대조용 표준형(deploy/static/swap.mjs). 실제로 묶인 쪽(css/js)만 자리표시자 하나로 접고,
// 묶지 않은 쪽은 개별 태그를 그대로 남겨 한쪽 폴백 시에도 태그 목록이 100% 대조되게 한다(A1·CA1·GA3).
export function canonicalWorkspaceEntry(htmlSource,{css=true,js=true}={}){
  const source=text(htmlSource).replace(/\?v=[A-Za-z0-9_-]{43}/g,''),entry=parseWorkspaceEntry(source);
  const rows=[
    ...(css?entry.headCss.map((row,index)=>({...row,keep:index===0,value:'<link rel="stylesheet" href="/ws-bundle.css">'})):[]),
    ...(js?entry.bodyJs.map((row,index)=>({...row,keep:index===entry.bodyJs.length-1,value:'<script src="/ws-bundle.js"></script>'})):[]),
  ];
  const edits=rows.map(row=>row.keep?{start:row.start,end:row.end,value:row.value}:{...lineSpan(source,row.start,row.end),value:''});
  edits.sort((a,b)=>b.start-a.start);
  let out=source;for(const edit of edits)out=out.slice(0,edit.start)+edit.value+out.slice(edit.end);
  return out;
}

// CSS 인라인 블록(/* /x.css (inlined from ...) */ ... /* end-inlined /x.css */)을 원래의 @import url('/x.css'); 로 무손실 역복원한다(A1·A7·GA3·CA3).
function reconstructInlinedImports(cssText){
  let out=cssText;
  for(;;){
    let changed=false;
    for(const m of out.matchAll(/\/\* (\/[^*\s\n]+\.css) \(inlined from [^*\n]+\) \*\/\n/g)){
      const endTag=`\n/* end-inlined ${m[1]} */`,endAt=out.indexOf(endTag,m.index+m[0].length);
      if(endAt>=0){out=out.slice(0,m.index)+`@import url('${m[1]}');`+out.slice(endAt+endTag.length);changed=true;break;}
    }
    if(!changed)break;
  }
  return out.replace(/\/\* (\/[^*\s\n]+\.css) \(already included\) \*\//g,"@import url('$1');");
}

function normalizeImportQuotes(cssText){
  const masked=maskCssForImports(cssText);
  let out=cssText;
  for(const m of [...masked.matchAll(IMPORT_URL)].reverse()){
    const stmtStart=m.index+m[0].indexOf(m[1]),stmtEnd=stmtStart+m[1].length;
    out=out.slice(0,stmtStart)+`@import url('${m[3]}');`+out.slice(stmtEnd);
  }
  return out.replace(/\r\n/g,'\n');
}

export function bundleSectionMatches(kind,bundleText,urlPath,plannedBytes){
  const source=text(plannedBytes);
  if(kind==='js'){
    // 엄격 첫 파일(^/* ... */), 비엄격 첫 파일(^;\n/* ... */), 뒤 파일(\n;\n/* ... */) 세 가지 구분자를 모두 잡는다(A2·GA7·CA1).
    const starts=[];
    for(const m of bundleText.matchAll(/(?:^|(?:^|\n);\n)\/\* (\/[^*\s\n]+\.js) \*\/\n/g))starts.push({urlPath:m[1],bodyStart:m.index+m[0].length,delimStart:m.index});
    const idx=starts.findIndex(row=>row.urlPath===urlPath);
    if(idx<0)return null;
    const end=idx+1<starts.length?starts[idx+1].delimStart:(bundleText.endsWith('\n')?bundleText.length-1:bundleText.length);
    return bundleText.slice(starts[idx].bodyStart,end)===source;
  }
  const starts=[];
  for(const m of bundleText.matchAll(/(?:^|\n)\/\* (\/[^*\s\n]+\.css) \*\/\n/g))starts.push({urlPath:m[1],bodyStart:m.index+m[0].length,delimStart:m.index});
  const idx=starts.findIndex(row=>row.urlPath===urlPath);
  if(idx>=0){
    const end=idx+1<starts.length?starts[idx+1].delimStart:bundleText.length;
    const sectionText=bundleText.slice(starts[idx].bodyStart,end);
    if(sectionText===source)return true;
    return normalizeImportQuotes(reconstructInlinedImports(sectionText))===normalizeImportQuotes(source);
  }
  // @import로 인라인된 CSS(예: /pages.css, /dialogs.css)
  const inlinedRe=new RegExp(`\\/\\* ${note(urlPath).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')} \\(inlined from [^\\n*]+\\) \\*\\/\\n`);
  const inlined=inlinedRe.exec(bundleText);
  if(!inlined)return null;
  const endTag=`\n/* end-inlined ${note(urlPath)} */`,endAt=bundleText.indexOf(endTag,inlined.index+inlined[0].length);
  if(endAt<0)return false;
  const body=bundleText.slice(inlined.index+inlined[0].length,endAt);
  if(body===source)return true;
  return normalizeImportQuotes(reconstructInlinedImports(body))===normalizeImportQuotes(source);
}

export function createWorkspaceBundler({read=readFile,inspect=stat,maxHistory=2,cacheDir=null}={}){
  // 묶음은 css · js 두 칸에만 둔다(다른 정적 파일 캐시에 밀려나지 않고, 크기도 두 묶음만큼으로 묶인다).
  // 칸이 새 묶음으로 바뀌면 바로 앞 묶음을 digest로 maxHistory개까지만 남긴다.
  // cacheDir가 주어지면 최근 maxHistory+1개 스냅샷을 디스크에도 보관해, 정적 세트 전환 직후 프로세스가 재시작돼도
  // 이전 HTML이 적어 간 ?v=<digest>에 정확한 바이트를 200 immutable로 응답한다(GA6).
  const slots={css:null,js:null},history={css:new Map(),js:new Map()},pending=new Map(),activeTmps=new Set();let parsed=null,builds=0,hits=0,persistErrors=0,tmpSeq=0,sweptTmp=false;
  const diskPath=(kind,digest)=>`${cacheDir}/${kind}-${digest}.bin`;
  async function persistSnapshot(kind,entry){
    if(!cacheDir||maxHistory<0||!SHA43.test(entry.digest))return true;
    const target=diskPath(kind,entry.digest),tmpName=`${kind}-${entry.digest}.bin.${process.pid}.${Date.now()}.${++tmpSeq}.tmp`,tmp=`${cacheDir}/${tmpName}`;
    activeTmps.add(tmpName);
    let saved=false;
    try{
      await mkdir(cacheDir,{recursive:true});
      await writeFile(tmp,entry.raw);
      await rename(tmp,target);
      saved=true;
    }catch{persistErrors++;await unlink(tmp).catch(()=>{});return false;}
    finally{activeTmps.delete(tmpName);}
    try{
      const keep=Math.max(1,maxHistory+1),prefix=`${kind}-`;
      const allNames=await readdir(cacheDir);
      if(!sweptTmp){
        sweptTmp=true;
        // 현재 프로세스가 쓰는 임시 파일(activeTmps)과 최근 60초 이내 파일은 절대 건드리지 않고 이전 크래시 찌꺼기만 정리한다(r4 A1·GA1·CA1).
        const cutoff=Date.now()-60_000;
        for(const name of allNames){
          if(!name.endsWith('.tmp')||activeTmps.has(name))continue;
          const full=`${cacheDir}/${name}`,info=await stat(full).catch(()=>null);
          if(info&&info.mtimeMs<cutoff)await unlink(full).catch(()=>{});
        }
      }
      const names=allNames.filter(name=>name.startsWith(prefix)&&name.endsWith('.bin'));
      if(names.length>keep){
        const timed=await Promise.all(names.map(async name=>{const full=`${cacheDir}/${name}`;const info=await stat(full).catch(()=>null);return {name,full,mtime:info?.mtimeMs??0};}));
        timed.sort((a,b)=>b.mtime-a.mtime);
        for(const stale of timed.slice(keep))await unlink(stale.full).catch(()=>{});
      }
    }catch{}
    return saved;
  }
  async function readDiskSnapshot(kind,digest){
    if(!cacheDir||!SHA43.test(digest))return null;
    try{
      const bytes=await readFile(diskPath(kind,digest));
      if(sha(bytes)!==digest)return null;
      const entry={raw:bytes,digest,representations:new Map(),bytes:bytes.length,paths:[],stable:true};
      const kept=history[kind];
      kept.delete(digest);kept.set(digest,entry);
      while(kept.size>Math.max(1,maxHistory))kept.delete(kept.keys().next().value);
      return entry;
    }catch{return null;}
  }
  function remember(kind,next){
    const previous=slots[kind]?.entry,kept=history[kind];
    kept.delete(next.entry.digest);
    if(previous&&previous.digest!==next.entry.digest){kept.delete(previous.digest);kept.set(previous.digest,previous);}
    while(kept.size>Math.max(0,maxHistory))kept.delete(kept.keys().next().value);
    slots[kind]=next;
  }
  const sign=async path=>signatureOf(await inspect(path,{bigint:true}));

  async function entryOf(entryPath,signature){
    if(parsed?.path===entryPath&&parsed.signature===signature)return parsed.value;
    const value=parseWorkspaceEntry(await read(entryPath));
    if(signature===await sign(entryPath))parsed={path:entryPath,signature,value};
    return value;
  }

  async function bundle(kind,entryPath,{resolveAsset,resolveCssImport,requestedDigest=null}={}){
    // 정확한 ?v=<digest> 요청은 내용 주소가 불변이므로 메모리·디스크 캐시를 먼저 확인해 불필요한 stat과 현재 판 읽기 오류를 피한다(Fable P2-1).
    if(typeof requestedDigest==='string'){
      if(slots[kind]?.entry?.digest===requestedDigest){hits++;return slots[kind].entry;}
      if(history[kind].has(requestedDigest)){hits++;return history[kind].get(requestedDigest);}
      const restored=await readDiskSnapshot(kind,requestedDigest);
      if(restored){hits++;return restored;}
    }
    const current=await build(kind,entryPath,{resolveAsset,resolveCssImport});
    if(typeof requestedDigest==='string'){
      if(requestedDigest===current.digest)return current;
      if(slots[kind]?.entry?.digest===requestedDigest)return slots[kind].entry;
      if(history[kind].has(requestedDigest))return history[kind].get(requestedDigest);
      const restored=await readDiskSnapshot(kind,requestedDigest);
      if(restored)return restored;
      // 정확한 43자 ?v= digest가 현재 묶음에도 메모리·디스크 이력에도 없으면 다른 버전의 번들을 200으로 내보내지 않는다(GA1·GA6).
      return null;
    }
    return current;
  }

  async function build(kind,entryPath,{resolveAsset,resolveCssImport}={}){
    if(typeof resolveAsset!=='function')throw new TypeError('resolveAsset required');
    const allowImport=kind==='css'&&typeof resolveCssImport==='function'?resolveCssImport:()=>null;
    const entrySignature=await sign(entryPath),entry=await entryOf(entryPath,entrySignature);
    const items=(kind==='css'?entry.headCss:entry.bodyJs).map(row=>({urlPath:row.urlPath,file:resolveAsset(row.urlPath)})).filter(row=>row.file);
    const key=entryPath+'\n'+items.map(row=>row.urlPath+'='+row.file).join('\n');
    const slot=slots[kind];
    // 지난번에 펼친 @import 대상까지 다시 재어 본다. 대상이 삭제(ENOENT)됐으면 예외로 멈추지 않고 캐시 미스로 넘겨 재빌드한다(A2).
    const extras=slot?.key===key?slot.extras:[];
    const extrasSame=extras.every(row=>allowImport(row.urlPath)===row.file);
    const paths=[entryPath,...items.map(row=>row.file),...(extrasSame?extras.map(row=>row.file):[])];
    const extraStart=1+items.length;
    const signatures=await Promise.all(paths.map((path,index)=>index===0?entrySignature:index>=extraStart?sign(path).catch(()=>null):sign(path)));
    const extraMissing=signatures.slice(extraStart).some(sig=>sig===null);
    const composite=paths.map((path,index)=>path+'@'+signatures[index]).join('\n');
    if(slot&&slot.key===key&&extrasSame&&!extraMissing&&slot.composite===composite){hits++;return slot.entry;}
    const pendingKey=kind+'\n'+composite+(extrasSame&&!extraMissing?'':'\n*');
    if(pending.has(pendingKey))return pending.get(pendingKey);
    const operation=(async()=>{
      builds++;
      const seen=new Map(paths.slice(0,extraStart).map((path,index)=>[path,signatures[index]]));
      const bodies=await Promise.all(items.map(row=>read(row.file)));
      let raw,used=[];
      let hasUninlinedImport=false,mixedStrict=false,failedImport=false;
      if(kind==='css'){
        // CSS에서 @import는 모든 규칙보다 앞서야 한다. 블록 주석과 일반 문자열 안의 @import는 무시하고(A4·CA3·GA4),
        // 펼치지 않고 남기는 @import(허용 밖이거나 읽지 못한 것) 앞에 규칙이 놓이면 브라우저가 버리므로
        // 그 앞의 허용된 @import도 펼치지 않고 쓰인 그대로 둔다. 이미 앞 파일 규칙이 쌓인 뒤라면 hasUninlinedImport로 표시해 개별 링크로 폴백한다.
        const imported=new Set(),parts=[];let ruled=false;
        const emit=chunk=>{if(!ruled&&hasRules(chunk))ruled=true;return chunk;};
        const expand=async(source,stack)=>{
          const masked=maskCssForImports(source);
          const matches=[...masked.matchAll(IMPORT_URL)].map(m=>{
            const stmtStart=m.index+m[0].indexOf(m[1]);
            return {index:stmtStart,length:m[1].length,urlPath:m[3]};
          });
          const plans=[];
          for(const m of matches){
            const target=allowImport(m.urlPath);
            if(!target){plans.push(null);continue;}
            if(imported.has(m.urlPath)||stack.includes(m.urlPath)){plans.push({target,dup:true});continue;}
            // 대상이 없거나(ENOENT) 읽지 못하면 묶음 전체를 터뜨리지 않고 허용 밖 @import처럼 남긴다(GA5).
            try{const before=await sign(target),body=text(await read(target));plans.push({target,before,body});}
            catch{failedImport=true;plans.push(null);}
          }
          let lastKept=-1;
          for(const m of masked.matchAll(ANY_IMPORT)){
            const stmtStart=m.index+m[0].indexOf(m[1]);
            const at=matches.findIndex(row=>row.index===stmtStart);
            if(at<0||!plans[at])lastKept=Math.max(lastKept,stmtStart);
          }
          if(lastKept>=0&&(ruled||hasRules(source.slice(0,lastKept))))hasUninlinedImport=true;
          let out='',last=0;
          for(const [index,m] of matches.entries()){
            const plan=plans[index];if(!plan)continue;
            // 남겨 둘 @import보다 앞의 허용된 @import는 펼치지 않는다(펼친 규칙이 남은 @import를 무효로 만들지 않게).
            if(m.index<lastKept)continue;
            out+=emit(source.slice(last,m.index));last=m.index+m.length;
            if(plan.dup||imported.has(m.urlPath)||stack.includes(m.urlPath)){out+=`/* ${note(m.urlPath)} (already included) */`;continue;}
            imported.add(m.urlPath);used.push({urlPath:m.urlPath,file:plan.target});
            if(!seen.has(plan.target))seen.set(plan.target,plan.before);
            out+=`/* ${note(m.urlPath)} (inlined from ${note(stack.at(-1))}) */\n`+await expand(plan.body,[...stack,m.urlPath])+`\n/* end-inlined ${note(m.urlPath)} */`;
          }
          return out+emit(source.slice(last));
        };
        for(const [index,row] of items.entries())parts.push(`/* ${note(row.urlPath)} */\n`+await expand(text(bodies[index]),[row.urlPath]));
        raw=parts.join('\n');
        // 읽지 못한 @import가 있으면 그 대상이 돌아왔는지 알 길이 없으니 이번 묶음은 캐시에 두지 않고, 문서는 스타일을 하나씩 낸다.
        if(failedImport)hasUninlinedImport=true;
      }else{
        // 모든 파일이 'use strict'로 시작하면 묶음도 엄격 모드로 둔다(첫 파일의 지시어가 묶음 전체에 걸린다).
        // 하나도 아니면 맨 앞에 ;를 두어 지시어를 끊는다. 느슨한 파일을 엄격 모드로 바꾸지 않기 위해서다.
        // 둘이 섞이면 어느 쪽으로 묶어도 한쪽의 뜻이 바뀌므로 mixedStrict로 표시하고, 입구 문서는 스크립트를 하나씩 낸다.
        const sources=bodies.map(text),strictCount=sources.filter(source=>STRICT.test(source)).length,strict=strictCount===sources.length;
        mixedStrict=strictCount>0&&strictCount<sources.length;
        raw=(strict||!sources.length?'':';\n')+sources.map((source,index)=>(index?`\n;\n/* ${note(items[index].urlPath)} */\n`:`/* ${note(items[index].urlPath)} */\n`)+source).join('')+'\n';
      }
      // 읽는 사이에 바뀐 파일이 있으면 캐시에 두지 않고 stable:false로 표시한다.
      // transformEntryHTML은 stable한 묶음만 문서에 실어, 캐시에 남지 않은 digest를 발급하지 않는다(GA1).
      const checked=[...seen.keys()],after=await Promise.all(checked.map(path=>sign(path).catch(()=>null)));
      const stable=!failedImport&&checked.every((path,index)=>after[index]===seen.get(path));
      const bytes=Buffer.from(raw),value={raw:bytes,digest:sha(bytes),representations:new Map(),bytes:bytes.length,paths:items.map(row=>row.urlPath),stable,...(kind==='css'?{hasUninlinedImport}:{mixedStrict})};
      if(stable){
        // cacheDir가 켜진 서버에서 디스크 스냅샷 저장에 실패하면 stable=false로 내려, 재시작 뒤 404가 될 번들 주소를 HTML에 발급하지 않는다(r5 GA5·GA6·GA12).
        const persisted=await persistSnapshot(kind,value);
        if(persisted){
          const extrasNow=used.filter(row=>!items.some(item=>item.file===row.file));
          const finalPaths=[entryPath,...items.map(row=>row.file),...extrasNow.map(row=>row.file)];
          remember(kind,{key,extras:extrasNow,composite:finalPaths.map(path=>path+'@'+seen.get(path)).join('\n'),entry:value});
        }else{
          value.stable=false;
        }
      }
      return value;
    })();
    pending.set(pendingKey,operation);try{return await operation;}finally{pending.delete(pendingKey);}
  }

  const cssBundle=(entryPath,options)=>bundle('css',entryPath,options);
  const jsBundle=(entryPath,options)=>bundle('js',entryPath,options);

  async function transformEntryHTML(rawHtml,{entryPath,resolveAsset,resolveCssImport,versionHTML}){
    if(typeof versionHTML!=='function')throw new TypeError('versionHTML required');
    // 묶음 하나를 만들지 못해도 첫 화면은 떠야 한다. 그쪽만 하나씩 내보낸다(항상 지금 묶음, requestedDigest 없음).
    const [css,js]=await Promise.all([cssBundle(entryPath,{resolveAsset,resolveCssImport}).catch(()=>null),jsBundle(entryPath,{resolveAsset}).catch(()=>null)]);
    const source=text(rawHtml),entry=parseWorkspaceEntry(source);
    const links=entry.headCss.filter(row=>resolveAsset(row.urlPath)),scripts=entry.bodyJs.filter(row=>resolveAsset(row.urlPath));
    // 중간에 비번들 스타일(media="print"·<style>)이나 비번들 동기 스크립트(<script data-*>·인라인)가 끼어 있으면
    // 한 자리로 모을 때 적용·실행 순서가 뒤바뀌므로 그쪽은 개별 태그로 안전 폴백한다(GA2·GA8·A3·A8·CA2).
    const hasBetween=(rows,barriers)=>rows.length>1&&barriers.some(b=>b.start>rows[0].start&&b.start<rows.at(-1).start);
    const cssOrderSafe=!hasBetween(links,entry.headBarriers);
    const jsOrderSafe=!hasBetween(scripts,entry.bodySyncBarriers);
    // 응답할 문서와 묶음이 서로 다른 판을 읽었거나 읽기 중 경합(stable=false)이 있었으면 이번에는 그쪽을 묶지 않고 하나씩 낸다.
    const same=(rows,bundled)=>rows.length===bundled.paths.length&&rows.every((row,index)=>row.urlPath===bundled.paths[index]);
    const useCss=Boolean(css&&css.stable&&cssOrderSafe&&links.length&&!css.hasUninlinedImport&&same(links,css));
    const useJs=Boolean(js&&js.stable&&jsOrderSafe&&scripts.length&&!js.mixedStrict&&same(scripts,js));
    const edits=[];
    if(useCss)links.forEach((row,index)=>edits.push(index===0?{start:row.start,end:row.end,value:`<link rel="stylesheet" href="/ws-bundle.css?v=${css.digest}">`}:{...lineSpan(source,row.start,row.end),value:''}));
    if(useJs)scripts.forEach((row,index)=>edits.push(index===scripts.length-1?{start:row.start,end:row.end,value:`<script src="/ws-bundle.js?v=${js.digest}"></script>`}:{...lineSpan(source,row.start,row.end),value:''}));
    edits.sort((a,b)=>b.start-a.start);
    let out=source;for(const edit of edits)out=out.slice(0,edit.start)+edit.value+out.slice(edit.end);
    return versionHTML(Buffer.from(out));
  }

  return {cssBundle,jsBundle,transformEntryHTML,stats:()=>({builds,hits,persistErrors,pending:pending.size,slots:Object.values(slots).filter(Boolean).length,history:history.css.size+history.js.size,bytes:Object.values(slots).reduce((sum,slot)=>sum+(slot?.entry.raw.length||0),0)})};
}
