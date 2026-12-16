import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseWorkspaceEntry, createWorkspaceBundler, bundleSectionMatches } from './workspace-bundle.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('base64url');

// 메모리 안의 합성 파일. 바꿀 때마다 그 파일의 버전(=mtime)을 올린다.
function memory(initial){
  const files=new Map(),versions=new Map();let reads=0,stats=0;
  const put=(path,value)=>{files.set(path,Buffer.from(value));versions.set(path,(versions.get(path)??0n)+1n);};
  for(const [path,value] of Object.entries(initial))put(path,value);
  const missing=path=>Object.assign(new Error('ENOENT '+path),{code:'ENOENT'});
  return {
    put,
    read:async path=>{reads++;if(!files.has(path))throw missing(path);return files.get(path);},
    inspect:async path=>{stats++;if(!files.has(path))throw missing(path);return {size:files.get(path).length,mtimeNs:versions.get(path),ctimeNs:versions.get(path)};},
    get reads(){return reads;},get stats(){return stats;},
  };
}

const ENTRY=`<!doctype html>
<html>
<head>
  <link rel="preload" href="/font.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/a.css">
  <link rel="stylesheet" href="/flag.css">
  <link rel="stylesheet" href="/b.css">
  <script src="/theme.js"></script>
</head>
<body>
  <div id="app"></div>
  <script src="/one.js"></script>
  <script type="module" src="/module.js"></script>
  <script src="/async.js" async></script>
  <script defer src="/defer.js"></script>
  <script src="/flag.js"></script>
  <template id="later">
    <link rel="stylesheet" href="/late.css">
    <script src="/late.js"></script>
  </template>
  <script src="/two.js"></script>
</body>
</html>
`;
const FILES={
  'entry.html':ENTRY,
  'a.css':"@import url('/remote.css');\n@import url('/base.css');\n@import url(\"/base.css\");\n.a{color:red}\n",
  'base.css':"@import url('/loop.css');\n.base{margin:0}\n",
  'loop.css':"@import url('/base.css');\n.loop{padding:0}\n",
  'b.css':'.b{color:blue}\n',
  'flag.css':'.flag{}\n','flag.js':'"use strict";window.flag=1;',
  'one.js':"'use strict';\nconst one=1\n",
  'two.js':"'use strict';\n(function(){window.two=one+1})()\n",
};
const allowed=new Set(['/a.css','/b.css','/one.js','/two.js','/theme.js','/late.css','/late.js','/module.js','/async.js','/defer.js']);
const resolveAsset=urlPath=>allowed.has(urlPath)?urlPath.slice(1):null;
const resolveCssImport=urlPath=>['/base.css','/loop.css'].includes(urlPath)?urlPath.slice(1):null;
const versionHTML=async content=>Buffer.from(content.toString().replace(/((?:src|href)=")(\/[^"?]+\.(?:js|css))"/g,'$1$2?v=V"'));

test('parseWorkspaceEntry reads only head styles and classic body scripts outside <template>',()=>{
  const parsed=parseWorkspaceEntry(ENTRY);
  assert.deepEqual(parsed.headCss.map(row=>row.urlPath),['/a.css','/flag.css','/b.css'],'the preload link and the head theme script are not styles');
  assert.deepEqual(parsed.bodyJs.map(row=>row.urlPath),['/one.js','/flag.js','/two.js'],'module, async and defer scripts and the template assets stay apart');
  assert.equal(parsed.templates.length,1);
  for(const row of [...parsed.headCss,...parsed.bodyJs])assert.equal(ENTRY.slice(row.start,row.end),row.tag);
});

test('the CSS bundle inlines allowed @import once, stops cycles, keeps disallowed imports and skips unmounted files',async()=>{
  const fs=memory(FILES),bundler=createWorkspaceBundler(fs);
  const css=await bundler.cssBundle('entry.html',{resolveAsset,resolveCssImport}),text=css.raw.toString();
  assert.equal(css.digest,hash(css.raw));
  assert.deepEqual(css.paths,['/a.css','/b.css']);
  assert.equal(text.match(/\.base\{margin:0\}/g).length,1,'base.css is inlined once');
  assert.equal(text.match(/\.loop\{padding:0\}/g).length,1,'the loop back to base.css is not followed');
  assert.match(text,/\/\* \/base\.css \(already included\) \*\//);
  assert.ok(text.includes("@import url('/remote.css');"),'an import the server does not open stays as written');
  assert.ok(text.indexOf("@import url('/remote.css');")<text.indexOf('{'),'the import left as written still comes before every rule');
  assert.equal(css.hasUninlinedImport,false,'the left import is still valid, so the page can use the bundle');
  assert.doesNotMatch(text,/@import url\(['"]?\/(?:base|loop)\.css/);
  assert.ok(text.indexOf('.loop{')<text.indexOf('.base{')&&text.indexOf('.base{')<text.indexOf('.a{')&&text.indexOf('.a{')<text.indexOf('.b{'),'imports come where they were named, then the files in page order');
  assert.ok(!text.includes('.flag{'),'a feature that is off is not bundled');
});

test('the JS bundle joins classic scripts with ASI guards and keeps one strict prologue',async()=>{
  const fs=memory(FILES),bundler=createWorkspaceBundler(fs);
  const js=await bundler.jsBundle('entry.html',{resolveAsset}),text=js.raw.toString();
  assert.equal(text,"/* /one.js */\n'use strict';\nconst one=1\n\n;\n/* /two.js */\n'use strict';\n(function(){window.two=one+1})()\n\n");
  const context=vm.createContext({window:{}});context.window=context;new vm.Script(text).runInContext(context);assert.equal(context.two,2,'no ASI join across files');
  assert.equal(js.mixedStrict,false);
});

// GA4: 엄격 · 느슨한 파일이 섞이면 어느 쪽으로 묶어도 한쪽의 뜻이 바뀐다. 묶지 않고 하나씩 낸다.
test('mixed strict and sloppy scripts are never bundled, so every strict file stays strict',async()=>{
  const fs=memory({...FILES,'one.js':'var loose=(function(){return this;})();\n','two.js':"'use strict';\nwindow.strictThis=(function(){return this;})();\n"}),bundler=createWorkspaceBundler(fs);
  const js=await bundler.jsBundle('entry.html',{resolveAsset});
  assert.equal(js.mixedStrict,true);
  const html=(await bundler.transformEntryHTML(Buffer.from(ENTRY),{entryPath:'entry.html',resolveAsset,resolveCssImport,versionHTML})).toString();
  assert.doesNotMatch(html,/ws-bundle\.js/,'no script bundle for a mixed set');
  assert.match(html,/<script src="\/one\.js\?v=V"><\/script>[\s\S]*<script src="\/two\.js\?v=V"><\/script>/,'each script keeps its own tag, in order');
  assert.match(html,/<link rel="stylesheet" href="\/ws-bundle\.css\?v=/,'the style bundle is still used');
  // 하나씩 실행하면(브라우저가 하는 대로) 엄격 파일의 this는 undefined, 느슨한 파일의 this는 전역이다.
  const context=vm.createContext({});context.window=context;
  for(const name of ['one.js','two.js'])new vm.Script((await fs.read(name)).toString()).runInContext(context);
  assert.equal(context.strictThis,undefined,'the strict file keeps strict this');
  assert.equal(vm.runInContext('loose===globalThis',context),true,'the sloppy file keeps the global this');
  // 모두 느슨하면 맨 앞 ;로 지시어를 끊은 한 묶음이다.
  fs.put('two.js','window.two=2;\n');fs.put('flag.js','');
  const loose=await bundler.jsBundle('entry.html',{resolveAsset});
  assert.equal(loose.mixedStrict,false);assert.ok(loose.raw.toString().startsWith(';\n'),'a sloppy file is never forced into strict mode');
});

test('transformEntryHTML swaps allowed tags for the two bundles and leaves the rest where they were',async()=>{
  const fs=memory(FILES),bundler=createWorkspaceBundler(fs);
  const html=(await bundler.transformEntryHTML(Buffer.from(ENTRY),{entryPath:'entry.html',resolveAsset,resolveCssImport,versionHTML})).toString();
  const css=await bundler.cssBundle('entry.html',{resolveAsset,resolveCssImport}),js=await bundler.jsBundle('entry.html',{resolveAsset});
  assert.equal(html,`<!doctype html>
<html>
<head>
  <link rel="preload" href="/font.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/ws-bundle.css?v=${css.digest}">
  <link rel="stylesheet" href="/flag.css?v=V">
  <script src="/theme.js?v=V"></script>
</head>
<body>
  <div id="app"></div>
  <script type="module" src="/module.js?v=V"></script>
  <script src="/async.js?v=V" async></script>
  <script defer src="/defer.js?v=V"></script>
  <script src="/flag.js?v=V"></script>
  <template id="later">
    <link rel="stylesheet" href="/late.css?v=V">
    <script src="/late.js?v=V"></script>
  </template>
  <script src="/ws-bundle.js?v=${js.digest}"></script>
</body>
</html>
`);
  // 응답할 문서와 묶음이 서로 다른 판이면 그쪽은 묶지 않고 하나씩 낸다
  const other=(await bundler.transformEntryHTML(Buffer.from(ENTRY.replace('<script src="/one.js"></script>','')),{entryPath:'entry.html',resolveAsset,resolveCssImport,versionHTML})).toString();
  assert.doesNotMatch(other,/ws-bundle\.js/);assert.match(other,/<script src="\/two\.js\?v=V"><\/script>/);
  assert.match(other,/<link rel="stylesheet" href="\/ws-bundle\.css\?v=/,'the styles still agree, so only the scripts go one by one');
});

test('a stat signature hit reads nothing, one changed file (even an inlined import) rebuilds at once, and parallel requests share one build',async()=>{
  const fs=memory(FILES),bundler=createWorkspaceBundler(fs),options={resolveAsset,resolveCssImport};
  const first=await bundler.cssBundle('entry.html',options),reads=fs.reads;
  const again=await bundler.cssBundle('entry.html',options);
  assert.equal(again,first,'the same entry comes back, compressed copies included');assert.equal(fs.reads,reads,'no reads on a hit');
  fs.put('loop.css','.loop{padding:1px}\n');
  const changed=await bundler.cssBundle('entry.html',options);
  assert.notEqual(changed.digest,first.digest);assert.match(changed.raw.toString(),/padding:1px/);assert.equal(changed.digest,hash(changed.raw));
  fs.put('b.css','.b{color:green}\n');
  const [x,y,z]=await Promise.all([1,2,3].map(()=>bundler.cssBundle('entry.html',options)));
  assert.ok(x===y&&y===z,'three requests, one build');assert.match(x.raw.toString(),/green/);
  const stats=bundler.stats();assert.equal(stats.slots,1);assert.ok(stats.hits>=1);
  const jsFirst=await bundler.jsBundle('entry.html',{resolveAsset});fs.put('two.js',"'use strict';\nwindow.two=3\n");
  const jsChanged=await bundler.jsBundle('entry.html',{resolveAsset});assert.notEqual(jsChanged.digest,jsFirst.digest);assert.match(jsChanged.raw.toString(),/two=3/);
  assert.equal(bundler.stats().slots,2);
});

test('a file replaced between stat and read is served once but never cached under the old signature',async()=>{
  const fs=memory(FILES);let swap=true;
  const bundler=createWorkspaceBundler({inspect:fs.inspect,read:async path=>{const bytes=await fs.read(path);if(path==='b.css'&&swap){swap=false;fs.put('b.css','.b{color:black}\n');}return bytes;}});
  const raced=await bundler.cssBundle('entry.html',{resolveAsset,resolveCssImport});
  assert.match(raced.raw.toString(),/color:blue/);assert.equal(raced.digest,hash(raced.raw),'the digest names the bytes actually sent');
  const next=await bundler.cssBundle('entry.html',{resolveAsset,resolveCssImport});
  assert.notEqual(next,raced,'the raced build was not kept');assert.match(next.raw.toString(),/color:black/);
  assert.equal(await bundler.cssBundle('entry.html',{resolveAsset,resolveCssImport}),next,'the settled build is kept');
});

test('a changed allowlist (feature switched off or a new static set path) rebuilds instead of reusing the old bundle',async()=>{
  const fs=memory({...FILES,'set/b.css':'.b{color:set}\n'}),bundler=createWorkspaceBundler(fs);
  const first=await bundler.cssBundle('entry.html',{resolveAsset,resolveCssImport});
  const moved=await bundler.cssBundle('entry.html',{resolveAsset:urlPath=>urlPath==='/b.css'?'set/b.css':resolveAsset(urlPath),resolveCssImport});
  assert.notEqual(moved.digest,first.digest);assert.match(moved.raw.toString(),/color:set/);
  const off=await bundler.cssBundle('entry.html',{resolveAsset,resolveCssImport:()=>null});
  assert.match(off.raw.toString(),/@import url\('\/base\.css'\);/,'an import that is no longer allowed is left alone');
});

// GA3: CSS의 @import는 모든 규칙보다 앞서야 한다. 펼친 @import의 규칙이 남겨 둔 @import 앞에 놓이면 브라우저가 그 @import를 버린다.
test('an allowed import before a disallowed one is left as written, and a disallowed import after other rules falls back to single links',async()=>{
  const first=memory({...FILES,'a.css':"@import url('/pages.css');\n@import url('/messenger/signal.css');\n.a{color:red}\n",'pages.css':'.pages{margin:0}\n'});
  const pages=urlPath=>urlPath==='/pages.css'?'pages.css':null;
  const bundler=createWorkspaceBundler(first),css=await bundler.cssBundle('entry.html',{resolveAsset,resolveCssImport:pages}),text=css.raw.toString();
  const firstRule=text.indexOf('{');
  assert.ok(text.indexOf("@import url('/messenger/signal.css');")<firstRule,'the disallowed import is not pushed below a rule');
  assert.ok(text.indexOf("@import url('/pages.css');")<firstRule,'the allowed import in front of it stays an import, so the order still works');
  assert.doesNotMatch(text,/\.pages\{/,'pages.css is not inlined ahead of the kept import');
  assert.equal(css.hasUninlinedImport,false);
  // 앞 파일의 규칙이 이미 쌓인 뒤에 남겨 둘 @import가 오면 묶을 수 없다. 스타일만 하나씩 내보낸다.
  const later=memory({...FILES,'b.css':"@import url('/messenger/signal.css');\n.b{color:blue}\n"}),late=createWorkspaceBundler(later);
  assert.equal((await late.cssBundle('entry.html',{resolveAsset,resolveCssImport})).hasUninlinedImport,true);
  const html=(await late.transformEntryHTML(Buffer.from(ENTRY),{entryPath:'entry.html',resolveAsset,resolveCssImport,versionHTML})).toString();
  assert.doesNotMatch(html,/ws-bundle\.css/);
  assert.match(html,/<link rel="stylesheet" href="\/a\.css\?v=V">\n  <link rel="stylesheet" href="\/flag\.css\?v=V">\n  <link rel="stylesheet" href="\/b\.css\?v=V">/,'each style keeps its own link, in order');
  assert.match(html,/<script src="\/ws-bundle\.js\?v=[A-Za-z0-9_-]{43}"><\/script>/,'the script bundle is still used');
});

// GA5: @import 대상이 없어도(ENOENT) GET /는 떠야 한다.
test('a missing @import target never breaks the entry: no throw, single style links, and the bundle is rebuilt once the file is back',async()=>{
  const fs=memory(FILES),files={...FILES};delete files['base.css'];
  const gone=memory(files),bundler=createWorkspaceBundler(gone);
  const css=await bundler.cssBundle('entry.html',{resolveAsset,resolveCssImport});
  assert.equal(css.hasUninlinedImport,true);assert.match(css.raw.toString(),/@import url\('\/base\.css'\);/);
  const html=(await bundler.transformEntryHTML(Buffer.from(ENTRY),{entryPath:'entry.html',resolveAsset,resolveCssImport,versionHTML})).toString();
  assert.doesNotMatch(html,/ws-bundle\.css/);assert.match(html,/<link rel="stylesheet" href="\/a\.css\?v=V">/);assert.match(html,/ws-bundle\.js\?v=/);
  gone.put('base.css',FILES['base.css']);
  const back=await bundler.cssBundle('entry.html',{resolveAsset,resolveCssImport});
  assert.equal(back.hasUninlinedImport,false,'the failed build was not cached');assert.match(back.raw.toString(),/\.base\{margin:0\}/);
  assert.equal(back.digest,(await createWorkspaceBundler(fs).cssBundle('entry.html',{resolveAsset,resolveCssImport})).digest);
  // 묶음 자체를 만들지 못해도(입구 파일 읽기 실패 등) 문서는 하나씩 낸다.
  const broken=createWorkspaceBundler({read:async()=>{throw Object.assign(new Error('EIO'),{code:'EIO'});},inspect:fs.inspect});
  const plain=(await broken.transformEntryHTML(Buffer.from(ENTRY),{entryPath:'entry.html',resolveAsset,resolveCssImport,versionHTML})).toString();
  assert.doesNotMatch(plain,/ws-bundle/);assert.match(plain,/<script src="\/one\.js\?v=V"><\/script>/);
});

// GA2: GET /와 묶음 요청 사이에 정적 세트가 바뀌어도, 문서가 적은 ?v=<digest>에는 그 바이트를 돌려준다.
test('a bundle digest named by the previous entry still answers with its exact bytes, unknown digests return null, and old snapshots are bounded',async()=>{
  const fs=memory(FILES),bundler=createWorkspaceBundler(fs),options=digest=>({resolveAsset,requestedDigest:digest});
  const a=await bundler.jsBundle('entry.html',options(null));
  fs.put('entry.html',ENTRY.replace('<script src="/one.js"></script>\n',''));fs.put('two.js',"'use strict';\nwindow.two=2\n");
  const b=await bundler.jsBundle('entry.html',options(null));
  assert.notEqual(b.digest,a.digest);assert.deepEqual(b.paths,['/two.js'],'the new set names other scripts');
  const old=await bundler.jsBundle('entry.html',options(a.digest));
  assert.equal(old,a,'the old digest gets the old bytes');assert.equal(hash(old.raw),a.digest);assert.deepEqual(old.paths,['/one.js','/two.js']);
  assert.equal(await bundler.jsBundle('entry.html',options('x'.repeat(43))),null,'an unknown exact digest returns null so the server refuses with 404 instead of wrong bytes');
  assert.equal(await bundler.jsBundle('entry.html',options(b.digest)),b);
  const html=(await bundler.transformEntryHTML(Buffer.from(ENTRY.replace('<script src="/one.js"></script>\n','')),{entryPath:'entry.html',resolveAsset,resolveCssImport,versionHTML})).toString();
  assert.ok(html.includes(`/ws-bundle.js?v=${b.digest}`),'a new entry always names the current bundle');
  assert.equal(bundler.stats().history,1);
  // maxHistory(기본 2)를 넘는 오래된 묶음은 지운다.
  fs.put('two.js',"'use strict';\nwindow.two=3\n");const c=await bundler.jsBundle('entry.html',options(null));
  fs.put('two.js',"'use strict';\nwindow.two=4\n");const d=await bundler.jsBundle('entry.html',options(null));
  assert.equal(bundler.stats().history,2);
  assert.equal(await bundler.jsBundle('entry.html',options(c.digest)),c);assert.equal(await bundler.jsBundle('entry.html',options(b.digest)),b);
  assert.equal(await bundler.jsBundle('entry.html',options(a.digest)),null,'the evicted oldest snapshot returns null');
  const none=createWorkspaceBundler({...memory(FILES),maxHistory:0}),first=await none.jsBundle('entry.html',options(null));
  assert.equal(none.stats().history,0);assert.equal(first.mixedStrict,false);
});

// r2 A2·A3·A4·CA3·GA1·GA4: 주석·추가 속성·삭제된 캐시 @import·읽기 경합 시 미캐시 digest 발급 차단
test('r2 hardening: HTML/CSS comments, special tag attributes, deleted cached @import, and mid-read race stability',async()=>{
  // A3 + GA4: HTML 주석 안 태그, media="print" 등 속성 링크, data-* 스크립트, 하위 경로는 묶지 않는다.
  const tricky=`<!doctype html><html><head>
  <!-- <link rel="stylesheet" href="/a.css"> -->
  <link rel="stylesheet" href="/a.css">
  <link rel="stylesheet" href="/b.css" media="print">
  <link rel="stylesheet" href="/sub/nested.css">
</head><body>
  <!-- <script src="/one.js"></script> -->
  <script src="/one.js"></script>
  <script src="/two.js" data-role="keep"></script>
</body></html>`;
  const parsed=parseWorkspaceEntry(tricky);
  assert.deepEqual(parsed.headCss.map(r=>r.urlPath),['/a.css']);
  assert.deepEqual(parsed.bodyJs.map(r=>r.urlPath),['/one.js']);
  const fs1=memory({...FILES,'entry.html':tricky,'sub/nested.css':'.sub{}'}),b1=createWorkspaceBundler(fs1);
  const res1=(await b1.transformEntryHTML(Buffer.from(tricky),{entryPath:'entry.html',resolveAsset:p=>['/a.css','/b.css','/sub/nested.css','/one.js','/two.js'].includes(p)?p.slice(1):null,resolveCssImport,versionHTML})).toString();
  assert.match(res1,/<link rel="stylesheet" href="\/b\.css\?v=V" media="print">/,'media="print" stays unbundled with its attribute');
  assert.match(res1,/<link rel="stylesheet" href="\/sub\/nested\.css\?v=V">/,'subdirectory CSS stays unbundled');
  assert.match(res1,/<script src="\/two\.js\?v=V" data-role="keep"><\/script>/,'script with extra attribute stays unbundled');
  assert.match(res1,/<!-- <link rel="stylesheet" href="\/a\.css(?:\?v=V)?"> -->/,'commented link stays untouched by bundler');
  assert.match(res1,/<!-- <script src="\/one\.js(?:\?v=V)?"><\/script> -->/,'commented script stays untouched by bundler');

  // A4 + CA3: CSS 블록 주석 안의 @import는 펼치지 않고, 같은 줄 뒤 주석(@import ...; /* memo */)은 정상 처리한다.
  const cssWithComment="/*\n@import url('/base.css');\n*/\n@import url('/loop.css'); /* memo */\n.a{color:red}\n";
  const fs2=memory({...FILES,'a.css':cssWithComment,'loop.css':'.loop{padding:0}\n'}),b2=createWorkspaceBundler(fs2);
  const css2=await b2.cssBundle('entry.html',{resolveAsset,resolveCssImport});
  assert.equal(css2.hasUninlinedImport,false);
  assert.match(css2.raw.toString(),/\/\*\n@import url\('\/base\.css'\);\n\*\//,'commented @import is untouched');
  assert.doesNotMatch(css2.raw.toString(),/\.base\{margin:0\}/,'commented @import was not expanded');
  assert.match(css2.raw.toString(),/\.loop\{padding:0\}/,'@import with trailing comment is expanded');

  // A2: 캐시 워밍 후 이전에 인라인된 @import 파일이 삭제(ENOENT)돼도 사전 sign에서 reject하지 않고 안전 폴백한다.
  const files3={...FILES};
  const fs3=memory(files3),b3=createWorkspaceBundler(fs3);
  const warm=await b3.cssBundle('entry.html',{resolveAsset,resolveCssImport});
  assert.equal(warm.hasUninlinedImport,false);
  // memory에서 base.css 삭제 시뮬레이션
  const delInspect=async path=>{if(path==='base.css')throw Object.assign(new Error('ENOENT base.css'),{code:'ENOENT'});return fs3.inspect(path);};
  const delRead=async path=>{if(path==='base.css')throw Object.assign(new Error('ENOENT base.css'),{code:'ENOENT'});return fs3.read(path);};
  const b3del=createWorkspaceBundler({inspect:async p=>p==='base.css'&&deleted?delInspect(p):fs3.inspect(p),read:async p=>p==='base.css'&&deleted?delRead(p):fs3.read(p)});
  let deleted=false;
  await b3del.cssBundle('entry.html',{resolveAsset,resolveCssImport});
  deleted=true;
  const afterDel=await b3del.cssBundle('entry.html',{resolveAsset,resolveCssImport});
  assert.equal(afterDel.hasUninlinedImport,true,'deleted cached @import degrades cleanly instead of throwing');
  const htmlAfterDel=(await b3del.transformEntryHTML(Buffer.from(ENTRY),{entryPath:'entry.html',resolveAsset,resolveCssImport,versionHTML})).toString();
  assert.doesNotMatch(htmlAfterDel,/ws-bundle\.css/);assert.match(htmlAfterDel,/<link rel="stylesheet" href="\/a\.css\?v=V">/);

  // GA1: 읽기 경합(stable=false)이 발생하면 transformEntryHTML은 캐시에 없는 digest를 발급하지 않고 개별 태그로 폴백한다.
  const fs4=memory(FILES);let raceOnce=true;
  const b4=createWorkspaceBundler({inspect:fs4.inspect,read:async path=>{const bytes=await fs4.read(path);if(path==='two.js'&&raceOnce){raceOnce=false;fs4.put('two.js',"'use strict';\nwindow.two=99;\n");}return bytes;}});
  const racedHtml=(await b4.transformEntryHTML(Buffer.from(ENTRY),{entryPath:'entry.html',resolveAsset,resolveCssImport,versionHTML})).toString();
  assert.doesNotMatch(racedHtml,/ws-bundle\.js/,'unstable mid-read build is never emitted as a bundle URL');
  assert.match(racedHtml,/<script src="\/two\.js\?v=V"><\/script>/);

  // r3 A3·A8·GA2·GA8·CA2: 비번들 스타일(media="print")이나 비번들 동기 스크립트(data-role="keep")가 일반 태그 사이에 끼면 순서를 지키려 폴백한다.
  const interleaved=`<!doctype html><html><head>
  <link rel="stylesheet" href="/a.css">
  <link rel="stylesheet" href="/print.css" media="print">
  <link rel="stylesheet" href="/b.css">
</head><body>
  <script src="/one.js"></script>
  <script src="/mid.js" data-role="keep"></script>
  <script src="/two.js"></script>
</body></html>`;
  const fs5=memory({...FILES,'entry.html':interleaved,'print.css':'.p{}','mid.js':'"use strict";window.mid=one;'}),b5=createWorkspaceBundler(fs5);
  const res5=(await b5.transformEntryHTML(Buffer.from(interleaved),{entryPath:'entry.html',resolveAsset:p=>['/a.css','/print.css','/b.css','/one.js','/mid.js','/two.js'].includes(p)?p.slice(1):null,resolveCssImport,versionHTML})).toString();
  assert.doesNotMatch(res5,/ws-bundle\.css/,'interleaved media="print" prevents reordering /b.css ahead of print stylesheet');
  assert.doesNotMatch(res5,/ws-bundle\.js/,'interleaved sync script with extra attribute prevents reordering /two.js with /one.js after /mid.js');
  assert.ok(res5.indexOf('/a.css?v=V')<res5.indexOf('/print.css?v=V')&&res5.indexOf('/print.css?v=V')<res5.indexOf('/b.css?v=V'));
  assert.ok(res5.indexOf('/one.js?v=V')<res5.indexOf('/mid.js?v=V')&&res5.indexOf('/mid.js?v=V')<res5.indexOf('/two.js?v=V'));

  // r3 GA4: CSS 문자열 리터럴 안의 @import 예문은 지시문으로 펼치지 않는다.
  const cssStr='.demo::after{content:"Examples; @import url(\'/base.css\');";}\n';
  const fs6=memory({...FILES,'a.css':cssStr}),b6=createWorkspaceBundler(fs6);
  const css6=await b6.cssBundle('entry.html',{resolveAsset,resolveCssImport});
  assert.equal(css6.hasUninlinedImport,false);
  assert.ok(css6.raw.toString().includes(cssStr),'string literal containing @import stays verbatim');
  assert.doesNotMatch(css6.raw.toString(),/\.base\{margin:0\}/,'string literal was not expanded');

  // r3 A1·A2·GA3·GA7·CA1·CA3: 비엄격 첫 줄 마커와 CSS @import 무손실 역복원 대조.
  const sloppyJs=";\n/* /one.js */\nvar a=1;\n\n;\n/* /two.js */\nvar b=2;\n\n";
  assert.equal(bundleSectionMatches('js',sloppyJs,'/one.js',Buffer.from('var a=1;\n')),true,'sloppy first-file marker matches');
  assert.equal(bundleSectionMatches('js',sloppyJs,'/one.js',Buffer.from('var a=999;\n')),false,'sloppy first-file mismatch caught');
  const mixedCss="/* /a.css */\n@import url('/base.css');\n@import url('/print.css') print;\n/* /loop.css (inlined from /a.css) */\n.loop{padding:0}\n/* end-inlined /loop.css */\n.a{color:red}\n";
  assert.equal(bundleSectionMatches('css',mixedCss,'/a.css',Buffer.from("@import url('/base.css');\n@import url('/print.css') print;\n@import url('/loop.css');\n.a{color:red}\n")),true,'partially inlined CSS matches exactly');
  assert.equal(bundleSectionMatches('css',mixedCss,'/a.css',Buffer.from("@import url('/base.css');\n@import url('/print.css') print;\n@import url('/loop.css');\n@import url('/extra.css');\n.a{color:red}\n")),false,'added @import caught as mismatch');

  // r3 GA6: cacheDir에 보관된 직전 번들 스냅샷은 새 인스턴스(프로세스 재시작)에서도 정확히 복원되고 서명 검증을 통과한다.
  const cacheDir=mkdtempSync(join(tmpdir(),'synk-bundle-cache-'));
  try{
    const fs7=memory(FILES),firstInst=createWorkspaceBundler({...fs7,cacheDir});
    const snapA=await firstInst.jsBundle('entry.html',{resolveAsset});
    fs7.put('two.js',"'use strict';\nwindow.two=777;\n");
    const restarted=createWorkspaceBundler({...fs7,cacheDir});
    const snapB=await restarted.jsBundle('entry.html',{resolveAsset});
    assert.notEqual(snapB.digest,snapA.digest);
    const restored=await restarted.jsBundle('entry.html',{resolveAsset,requestedDigest:snapA.digest});
    assert.ok(restored,'disk snapshot survives process restart');
    assert.equal(restored.digest,snapA.digest);
    assert.deepEqual(restored.raw,snapA.raw);
    // Fable P2-1: 현재 세트가 일시적으로 깨져도 디스크/이력에 있는 정확한 digest는 build 없이 200 복원된다.
    const brokenNow=createWorkspaceBundler({read:async()=>{throw new Error('EIO');},inspect:async()=>{throw new Error('EIO');},cacheDir});
    const fromDisk=await brokenNow.jsBundle('entry.html',{resolveAsset,requestedDigest:snapA.digest});
    assert.ok(fromDisk&&fromDisk.digest===snapA.digest,'requested digest hits disk snapshot without rebuilding broken current set');
  }finally{rmSync(cacheDir,{recursive:true,force:true});}
  // Fable P2-3 + r4/r5: 따옴표 없는 rel=stylesheet, 공백 포함 rel = "stylesheet", 속성값 안 '>', type="text/javascript"·type=text/javascript 모두 장벽으로 잡는다.
  const unquotedRel=`<!doctype html><html><head><link rel="stylesheet" href="/a.css"><link rel = "stylesheet" media="(width > 600px)" href="/alt.css"><link rel="stylesheet" href="/b.css"></head><body><script src="/one.js"></script><script src="/mid.js" type=text/javascript></script><script src="/two.js"></script></body></html>`;
  const fs8=memory({...FILES,'entry.html':unquotedRel,'alt.css':'.alt{}','mid.js':'"use strict";window.mid=1;'}),b8=createWorkspaceBundler(fs8);
  const res8=(await b8.transformEntryHTML(Buffer.from(unquotedRel),{entryPath:'entry.html',resolveAsset:p=>['/a.css','/alt.css','/b.css','/one.js','/mid.js','/two.js'].includes(p)?p.slice(1):null,resolveCssImport,versionHTML})).toString();
  assert.doesNotMatch(res8,/ws-bundle\.css/,'spaced rel = "stylesheet" with media (width > 600px) acts as a cascade order barrier');
  assert.doesNotMatch(res8,/ws-bundle\.js/,'unquoted type=text/javascript at tag end acts as a sync script barrier');
  const quotedType=unquotedRel.replace('type=text/javascript','type="text/javascript"');
  const fs8q=memory({...FILES,'entry.html':quotedType,'alt.css':'.alt{}','mid.js':'"use strict";window.mid=1;'}),b8q=createWorkspaceBundler(fs8q);
  const res8q=(await b8q.transformEntryHTML(Buffer.from(quotedType),{entryPath:'entry.html',resolveAsset:p=>['/a.css','/alt.css','/b.css','/one.js','/mid.js','/two.js'].includes(p)?p.slice(1):null,resolveCssImport,versionHTML})).toString();
  assert.doesNotMatch(res8q,/ws-bundle\.js/,'quoted type="text/javascript" acts as a sync script barrier');
  // r4 GA3: 따옴표 없는 url(...) 안의 이스케이프된 따옴표(\')가 문자열 시작으로 오인되지 않는다.
  const fs9=memory({...FILES,'a.css':'.head{color:red}\n','b.css':"@import url(/dialogs.css?note=team\\'s);\n.b{color:blue}\n"}),b9=createWorkspaceBundler(fs9);
  const css9=await b9.cssBundle('entry.html',{resolveAsset,resolveCssImport});
  assert.equal(css9.hasUninlinedImport,true,'escaped quote inside unquoted url() never hides trailing @import');
  // r4/r5: 첫 GET /에서 css·js가 병렬 저장돼도 서로의 .tmp를 지우지 않고 둘 다 디스크 복원에 성공하며, 디스크 쓰기 실패 시 번들 주소를 발급하지 않는다.
  const paraDir=mkdtempSync(join(tmpdir(),'synk-bundle-para-'));
  try{
    const fs10=memory(FILES),b10=createWorkspaceBundler({...fs10,cacheDir:paraDir});
    const html10=(await b10.transformEntryHTML(Buffer.from(ENTRY),{entryPath:'entry.html',resolveAsset,resolveCssImport,versionHTML})).toString();
    assert.equal(b10.stats().persistErrors,0,'concurrent css+js persistSnapshot never deletes sibling .tmp');
    const cssDig=html10.match(/\/ws-bundle\.css\?v=([A-Za-z0-9_-]{43})/)[1],jsDig=html10.match(/\/ws-bundle\.js\?v=([A-Za-z0-9_-]{43})/)[1];
    const b10Restart=createWorkspaceBundler({...fs10,cacheDir:paraDir});
    assert.equal((await b10Restart.cssBundle('entry.html',{resolveAsset,resolveCssImport,requestedDigest:cssDig}))?.digest,cssDig);
    assert.equal((await b10Restart.jsBundle('entry.html',{resolveAsset,requestedDigest:jsDig}))?.digest,jsDig);
    // cacheDir가 디렉토리가 아닌 일반 파일일 때 writeFile/mkdir 실패 -> stable=false로 개별 태그 안전 폴백.
    const badCacheFile=join(paraDir,'not-a-dir');
    const {writeFileSync}=await import('node:fs');
    writeFileSync(badCacheFile,'x');
    const b10Fail=createWorkspaceBundler({...fs10,cacheDir:badCacheFile});
    const htmlFail=(await b10Fail.transformEntryHTML(Buffer.from(ENTRY),{entryPath:'entry.html',resolveAsset,resolveCssImport,versionHTML})).toString();
    assert.doesNotMatch(htmlFail,/ws-bundle\.(?:css|js)/,'disk persist failure never emits unpersisted bundle digest');
    assert.ok(b10Fail.stats().persistErrors>=2,'persist failure is counted in stats');
  }finally{rmSync(paraDir,{recursive:true,force:true});}
});

test('the module never names a file path of its own (the static set decides every path)',()=>{
  const source=readFileSync(new URL('./workspace-bundle.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(source,/['"`]public\//);
  assert.doesNotMatch(source,/from ['"]node:path['"]|\bhere\b|import\.meta\.url|__dirname/);
});

// 실제 첫 화면 69개 스크립트를 한 묶음으로 읽어도 읽는 순간에 멈추지 않아야 한다.
// 따로 읽을 때는 아직 안 읽힌 파일의 const를 typeof로 보면 'undefined'였지만, 한 묶음에서는 초기화 전 접근(TDZ)으로 던진다.
test('the real workspace script bundle loads to the end in one pass without a temporal dead zone error',async()=>{
  const read=async path=>readFileSync(new URL('./public/'+path,import.meta.url)),inspect=async()=>({size:1,mtimeNs:1n,ctimeNs:1n});
  const realEntry=parseWorkspaceEntry(readFileSync(new URL('./public/index.html',import.meta.url)));
  const bundler=createWorkspaceBundler({read,inspect}),js=await bundler.jsBundle('index.html',{resolveAsset:urlPath=>urlPath.slice(1)});
  assert.equal(js.paths.length,realEntry.bodyJs.length);assert.ok(js.paths.length>=68,'오프라인 학원의 수업 · 학생 · 회사 안내 대본 넷은 2026-12-16에 걷어 냈다');assert.equal(js.paths.at(-1),'/app.js');
  const text=js.raw.toString();assert.match(text,/^\/\* \/benchmark\.js \*\/\n'use strict';/,'every file is strict, so the bundle keeps the strict prologue');
  assert.equal(js.mixedStrict,false,'all workspace scripts are strict, so the page uses the one bundle');
  const css=await bundler.cssBundle('index.html',{resolveAsset:urlPath=>urlPath.slice(1),resolveCssImport:urlPath=>['/pages.css','/dialogs.css'].includes(urlPath)?urlPath.slice(1):null});
  assert.equal(css.hasUninlinedImport,false,'both style.css imports are inlined');assert.equal(css.paths.length,realEntry.headCss.length);assert.ok(css.paths.length>=62);
  assert.doesNotMatch(css.raw.toString(),/^[ \t]*@import\b/m);
  // Fable P2-5: 묶이는 62개(+ @import 2개) 실제 CSS 파일마다 주석·문자열 바깥의 중괄호가 닫혀 있는지 확인한다.
  for(const file of [...css.paths,'/pages.css','/dialogs.css']){
    const src=readFileSync(new URL('./public'+file,import.meta.url),'utf8');
    let depth=0,quote=null;
    for(let i=0;i<src.length;i++){
      const c=src[i];
      if(quote){if(c==='\\'&&i+1<src.length){i++;continue;}if(c===quote)quote=null;continue;}
      if(c==='/'&&src[i+1]==='*'){const end=src.indexOf('*/',i+2);assert.ok(end>=0,`unclosed comment in ${file}`);i=end+1;continue;}
      if(c==='"'||c==="'"){quote=c;continue;}
      if(c==='{')depth++;else if(c==='}'){depth--;assert.ok(depth>=0,`extra } in ${file}`);}
    }
    assert.equal(depth,0,`unbalanced braces in ${file}`);
  }
  // 무엇을 물어도 함수이자 객체로 답하는 가짜 DOM. 이벤트와 타이머는 묶음이 다 읽힌 뒤의 일이라 부르지 않는다.
  const any=()=>new Proxy(function(){},{get:(target,key)=>key===Symbol.toPrimitive?()=>'':key===Symbol.iterator?function*(){}:key==='then'?()=>{}:key==='length'?0:any(),apply:()=>any(),construct:()=>any(),has:()=>true});
  const globals={console,Intl,URL,URLSearchParams,TextEncoder,TextDecoder,AbortController,structuredClone,setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){},queueMicrotask(){},requestAnimationFrame:()=>0,cancelAnimationFrame(){},fetch:()=>new Promise(()=>{}),addEventListener(){},removeEventListener(){},innerWidth:1280,innerHeight:800,devicePixelRatio:1};
  for(const name of ['document','navigator','location','localStorage','sessionStorage','matchMedia','CSS','history','performance','getComputedStyle','Notification','screen','indexedDB','crypto','visualViewport'])globals[name]=any();
  for(const name of ['HTMLElement','Element','Node','Event','CustomEvent','MutationObserver','ResizeObserver','IntersectionObserver','BroadcastChannel','FormData','Blob','File','FileReader','Image'])globals[name]=function(){return any();};
  const context=vm.createContext(globals);context.window=context;context.self=context;
  assert.doesNotThrow(()=>new vm.Script(text,{filename:'ws-bundle.js'}).runInContext(context));
  assert.equal(typeof vm.runInContext('typeof adminTodayDate==="function"&&adminTodayDate()',context),'string','admin dates fall back while app.js is still below');
});
