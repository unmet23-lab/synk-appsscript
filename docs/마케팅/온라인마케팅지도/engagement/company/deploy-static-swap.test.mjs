import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apply, canonicalId, changedPaths, isStatic, mergeFile, plan, policy, publicPath, selectStaticPaths } from './deploy/static/swap.mjs';

const here=dirname(fileURLToPath(import.meta.url)),repository=resolve(here,'../../../../..');
const C='docs/마케팅/온라인마케팅지도/engagement/company';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const git=args=>execFileSync('git',args,{cwd:repository,maxBuffer:256*1024*1024}).toString('utf8');

test('policy keeps every server-read file in the image',()=>{
  for(const path of [C+'/public/app.js',C+'/public/index.html',C+'/public/pulse-app/assets/casting/m01.webp',C+'/public/pulse-app/i18n/en.mjs','tools/company-messenger/public/app.js','experiences/teacher-world/app.mjs','experiences/atlas-lab/lab.js','atlas/ask.js'])assert.equal(isStatic(path),true,path);
  for(const path of [C+'/server.mjs',C+'/public/publish-rules.js',C+'/public/subtitle-lab.js',C+'/public/pulse-app/casting-catalog.mjs',C+'/public/pulse-app/casting-choice.mjs',C+'/public/pulse-app/i18n.mjs',C+'/public/pulse-app/request-data.mjs',C+'/public/pulse-app/demo-assets/scene-1.png','atlas/engine.js','atlas/domain.js','experiences/atlas-lab/interpretation.mjs','experiences/atlas-lab/model-extraction.mjs','docs/브랜드_폰트/SUIT/SUIT-Variable.woff2','tools/company-messenger/server.mjs'])assert.equal(isStatic(path),false,path);
  assert.equal(policy.directories,undefined,'every file is judged on its own origin, never a whole folder');
});

// Every Docker COPY source, expanded against git: the release files a server module could reach.
function imageFiles(){
  // A push's new files are not tracked yet: tools/관련시험.js names them in SYNK_새파일, so a new server module's import is seen before
  // the push, not only by the worker on the commit (12-15: pulse-request-read.mjs -> request-data.mjs passed here and broke there).
  const tracked=new Set([...git(['ls-files','-z']).split('\0').filter(Boolean),...JSON.parse(process.env.SYNK_새파일||'[]')]),files=new Set();
  for(const line of readFileSync(join(here,'Dockerfile'),'utf8').split('\n').filter(line=>/^COPY \[/.test(line))){
    const sources=JSON.parse(line.slice(5)).slice(0,-1);
    for(const source of sources){
      // Dockerfile.dockerignore keeps validation and preview programs out of the image.
      if(source.endsWith('/*.mjs')){const folder=source.slice(0,-5);for(const path of tracked){const name=path.slice(folder.length);if(path.startsWith(folder)&&!name.includes('/')&&name.endsWith('.mjs')&&!/\.test\.mjs$|-test-context\.mjs$|^verify-|^preview-/.test(name)&&(!name.endsWith('-check.mjs')||['publication-link-check.mjs','client-delivery-check.mjs'].includes(name)))files.add(path);}}
      else if(tracked.has(source))files.add(source);
      else for(const path of tracked)if(path.startsWith(source+'/'))files.add(path);
    }
  }
  return files;
}
test('published story and receipt HTML ship with the server while their browser assets can update separately', () => {
  const shell = C+'/public/staff-story.html';
  const assets = ['staff-story.js', 'staff-story.css', 'staff-stories.js', 'staff-stories.css']
    .map(name => C+'/public/'+name);
  assert.ok(imageFiles().has(shell), 'the release image includes the published story and receipt shell');
  assert.deepEqual(selectStaticPaths([shell, ...assets]), assets.slice().sort());
});

test('no server module imports, requires or reads a file the static set would carry',()=>{
  const files=imageFiles(),staticFiles=new Set([...files].filter(isStatic)),problems=[];
  assert.match(readFileSync(join(here,'Dockerfile.dockerignore'),'utf8'),/^docs\/마케팅\/온라인마케팅지도\/engagement\/company\/\*-test-context\.mjs$/m);
  assert.equal(files.has(C+'/workspace-access-test-context.mjs'),false,'client VM helpers are excluded from the actual runtime image');
  assert.ok(staticFiles.size>200,'policy covers the screen files');
  for(const module of [...files].filter(path=>/\.(?:mjs|js|cjs)$/.test(path)&&!staticFiles.has(path)&&!/\.test\.mjs$/.test(path))){
    const source=readFileSync(join(repository,module),'utf8');
    // Imports, requires, module-relative URLs and joins against the module folder are server reads.
    for(const match of source.matchAll(/(?:\bfrom\s*|\bimport\(\s*|\brequire\(\s*|new URL\(\s*)['"](\.{1,2}\/[^'"\n]+)['"]|join\(\s*(?:here|ROOT|__dirname)\s*,\s*['"]([^'"\n]+)['"]/g)){
      const target=posix.normalize(posix.join(posix.dirname(module),match[1]??match[2]));
      if(staticFiles.has(target))problems.push(module+' -> '+target);
    }
  }
  // The one allowed read: the server derives immutable asset names from the entry it serves.
  assert.deepEqual([...new Set(problems)],[C+'/server.mjs -> '+C+'/public/index.html']);
});

test('set ids match the node script byte for byte',()=>{
  const files={[C+'/public/앱.js']:{sha256:'a'.repeat(64),size:3,origin:'c'.repeat(64)},'tools/company-messenger/public/app.js':{size:0,origin:null,sha256:'b'.repeat(64)}};
  const python=execFileSync('python',['-X','utf8','-B','-c',"import importlib.util,json,sys;s=importlib.util.spec_from_file_location('n',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);print(m.canonical_id(json.loads(sys.argv[2])))",join(here,'deploy/static/static-set-node.py'),JSON.stringify(files)]).toString('utf8').trim();
  assert.equal(canonicalId(files),python);
  assert.notEqual(canonicalId({...files,[C+'/public/앱.js']:{...files[C+'/public/앱.js'],origin:null}}),python,'the origin is part of the id');
});

test('three-way merge keeps live-only lines and refuses conflicts and diverged binaries',()=>{
  const base=Buffer.from('a\nb\nc\n'),ours=Buffer.from('a\nb\nc\nlive\n'),theirs=Buffer.from('a\nB\nc\n');
  assert.equal(mergeFile(base,ours,theirs).toString(),'a\nB\nc\nlive\n');
  assert.equal(mergeFile(base,base,theirs),theirs);
  assert.throws(()=>mergeFile(base,Buffer.from('a\nX\nc\n'),theirs),{message:'MERGE_CONFLICT'});
  assert.throws(()=>mergeFile(Buffer.from([0,1]),Buffer.from([0,2]),Buffer.from([0,3])),{message:'BINARY_DIVERGED'});
});

function fakeNode(){
  const app=Buffer.from('a\nb\nc\nlive\n'),files={[C+'/public/app.js']:{sha256:sha(app),size:app.length,origin:'e'.repeat(64)},[C+'/public/style.css']:{sha256:'c'.repeat(64),size:1,origin:'c'.repeat(64)}},calls=[];
  return {calls,files,remote:async request=>{calls.push(request.op);
    if(request.op==='status')return {status:'present',current:'0123456789abcdef'};
    if(request.op==='manifest')return {manifest:{id:'0123456789abcdef',files}};
    if(request.op==='served')return {files:Object.fromEntries(request.paths.map(path=>[path,path===C+'/public/app.js'?{from:'set',release:'e'.repeat(64),base64:app.toString('base64')}:{from:null,release:null}]))};
    if(request.op==='stage')return {status:'staged',set:request.expectId};
    if(request.op==='flip')return {status:'flipped',from:request.from,to:request.to};
    throw Error(request.op);}};
}
test('a plan merges commits onto live bytes, lists image-only paths and pins the next set id',async()=>{
  const node=fakeNode(),commit='1'.repeat(40);
  const blobs={[commit+'^:'+C+'/public/app.js']:'a\nb\nc\n',[commit+':'+C+'/public/app.js']:'a\nB\nc\n',[commit+':'+C+'/public/new.webp']:'RIFF'};
  const result=await plan({commits:[commit],remote:node.remote,read:(revision,path)=>blobs[revision+':'+path]===undefined?null:Buffer.from(blobs[revision+':'+path]),changed:()=>changedPaths(['M',C+'/public/app.js','M',C+'/server.mjs','A',C+'/public/new.webp','D',C+'/public/old.js',''].join('\0'))});
  assert.deepEqual(result.changed,[C+'/public/app.js',C+'/public/new.webp']);
  assert.equal(Buffer.from(result.changes[C+'/public/app.js'].base64,'base64').toString(),'a\nB\nc\nlive\n');
  assert.deepEqual(result.imageOnly,[C+'/server.mjs']);
  assert.deepEqual(result.skipped,[{commit,path:C+'/public/old.js',kind:'D'}]);
  // Changed rows are made against the release bytes the node reports; a new file has no origin.
  const merged=Buffer.from('a\nB\nc\nlive\n'),next={...node.files,[C+'/public/app.js']:{sha256:sha(merged),size:merged.length,origin:'e'.repeat(64)},[C+'/public/new.webp']:{sha256:sha(Buffer.from('RIFF')),size:4,origin:null}};
  assert.equal(result.expectId,canonicalId(next));
  assert.deepEqual(result.origins,{[C+'/public/app.js']:'e'.repeat(64),[C+'/public/new.webp']:null});
  await assert.rejects(plan({commits:['abc'],remote:node.remote}),{message:'FULL_COMMITS_REQUIRED'});
  const swapped=await apply(result,{remote:node.remote,check:async()=>({matches:true})});
  assert.equal(swapped.status,'swapped');assert.deepEqual(node.calls.slice(-2),['stage','flip']);
  await assert.rejects(apply(result,{remote:node.remote,check:async()=>({matches:false})}),error=>error.message==='PUBLIC_SET_MISMATCH'&&error.rollback.to==='0123456789abcdef');
});

test('public spot checks map the plain company and teacher paths only',()=>{
  assert.equal(publicPath(C+'/public/index.html'),'/');assert.equal(publicPath(C+'/public/pulse-app/app.mjs'),'/pulse-app/app.mjs');
  assert.equal(publicPath(C+'/public/customer-computer.html'),null);assert.equal(publicPath('experiences/teacher-world/app.mjs'),'/teacher-world/app.mjs');
  assert.equal(publicPath('tools/company-messenger/public/app.js'),'/messenger/app.js');
  assert.equal(publicPath('tools/company-messenger/public/signal.css'),null);assert.equal(publicPath('tools/company-messenger/public/index.html'),null);
  assert.deepEqual(selectStaticPaths([C+'/server.mjs',C+'/public/b.js',C+'/public/a.js']),[C+'/public/a.js',C+'/public/b.js']);
});

test('changed paths come from NUL-separated diff-tree output, keeping Korean names and rename targets',()=>{
  assert.deepEqual(changedPaths(['M',C+'/public/앱.js','R100',C+'/public/old.js',C+'/public/new.js','A','tools/company-messenger/public/a b.js',''].join('\0')),[{kind:'M',path:C+'/public/앱.js'},{kind:'R100',path:C+'/public/new.js'},{kind:'A',path:'tools/company-messenger/public/a b.js'}]);
  assert.deepEqual(changedPaths(''),[]);
});

test('the public check waits out the server one-second reread of the current link',async()=>{
  const {checkPublic}=await import('./deploy/static/swap.mjs');
  let calls=0;const sleeps=[];
  const fetch=async url=>{if(url.endsWith('/api/static-set')){calls++;return {json:async()=>({mode:'host',set:calls<3?'0123456789abcdef':'fedcba9876543210'})};}throw Error('unexpected '+url);};
  const ok=await checkPublic({changed:[],changes:{},expectId:'fedcba9876543210'},{fetch,origin:'https://example.test',sleep:async ms=>{sleeps.push(ms);}});
  assert.equal(ok.matches,true);assert.equal(calls,3);assert.deepEqual(sleeps,[1200,1200]);
  calls=-100;const stuck=await checkPublic({changed:[],changes:{},expectId:'fedcba9876543210'},{fetch,origin:'https://example.test',attempts:2,sleep:async()=>{}});
  assert.equal(stuck.matches,false);
});

// GA1: GET / now ships the entry with its styles and classic scripts folded into /ws-bundle.css and /ws-bundle.js.
test('the public check accepts the real bundled entry and still catches a one-byte markup difference',async t=>{
  const {checkPublic}=await import('./deploy/static/swap.mjs'),{createCompanyApp}=await import('./server.mjs');
  const {mkdtemp,rm}=await import('node:fs/promises'),{tmpdir}=await import('node:os');
  const root=await mkdtemp(join(tmpdir(),'synk-swap-entry-'));
  const app=createCompanyApp({dataDir:root,port:0,allowTestHost:true,schedule:false,messengerDriveStorage:{active:async()=>null,status:async()=>({provider:'local',connections:[]})},synkIdentityConfig:null});
  t.after(async()=>{await app.stop();await rm(root,{recursive:true,force:true});});
  const base='http://127.0.0.1:'+(await app.start()).port,asked=[];
  const fetch=async(url,options)=>{const path=url.slice('https://example.test'.length);asked.push(path);if(path==='/api/static-set')return {json:async()=>({mode:'host',set:'fedcba9876543210'})};return globalThis.fetch(base+path,options);};
  const source=readFileSync(join(here,'public/index.html')),path=C+'/public/index.html';
  const served=Buffer.from(await (await globalThis.fetch(base+'/',{headers:{'accept-encoding':'identity'}})).arrayBuffer()).toString();
  assert.match(served,/\/ws-bundle\.css\?v=[A-Za-z0-9_-]{43}/);assert.match(served,/\/ws-bundle\.js\?v=[A-Za-z0-9_-]{43}/);
  const check=bytes=>checkPublic({changed:[path],changes:{[path]:{sha256:sha(bytes),base64:bytes.toString('base64')}},expectId:'fedcba9876543210'},{fetch,origin:'https://example.test',sleep:async()=>{}});
  const ok=await check(source);
  assert.equal(ok.checks[0].result,'match');assert.equal(ok.matches,true);
  assert.ok(asked.some(url=>url.startsWith('/ws-bundle.css?v='))&&asked.some(url=>url.startsWith('/ws-bundle.js?v=')),'both bundles the page names are fetched and checked');
  // The plan's bytes differ from what the server serves by a comment, one boot-card byte, or an added script/style tag: still differs.
  for(const planned of [
    Buffer.from(source.toString().replace('</body>','<!-- x --></body>')),
    Buffer.from(source.toString().replace('class="boot-card"','class="boot-cart"')),
    Buffer.from(source.toString().replace('<script src="/app.js"></script>','<script src="/added-only.js"></script>\n  <script src="/app.js"></script>')),
    Buffer.from(source.toString().replace('<link rel="stylesheet" href="/workspace-jelly.css">','<link rel="stylesheet" href="/workspace-jelly.css">\n  <link rel="stylesheet" href="/added-only.css">')),
  ]){
    const bad=await check(planned);assert.equal(bad.checks[0].result,'differs');assert.equal(bad.matches,false);
  }
  // A bundle answering with bytes that do not hash to its ?v= digest fails the check.
  const lying=async(url,options)=>url.includes('/ws-bundle.js?v=')?new Response('tampered'):fetch(url,options);
  const tampered=await checkPublic({changed:[path],changes:{[path]:{sha256:sha(source),base64:source.toString('base64')}},expectId:'fedcba9876543210'},{fetch:lying,origin:'https://example.test',sleep:async()=>{}});
  assert.equal(tampered.checks[0].result,'differs');

  // A1/CA1/GA3: CSS만 번들되고 JS가 개별 태그로 폴백한 응답에서도 JS 태그 목록 불일치를 잡는다.
  const cssOnlyServed=served.replace(/<script src="\/ws-bundle\.js\?v=[A-Za-z0-9_-]{43}"><\/script>/,'<script src="/benchmark.js?v='+'a'.repeat(43)+'"></script>');
  const cssOnlyFetch=async(url,options)=>url==='https://example.test/'?new Response(cssOnlyServed):fetch(url,options);
  const partialBad=await checkPublic({changed:[path],changes:{[path]:{sha256:sha(source),base64:source.toString('base64')}},expectId:'fedcba9876543210'},{fetch:cssOnlyFetch,origin:'https://example.test',sleep:async()=>{}});
  assert.equal(partialBad.checks[0].result,'differs');

  // GA2: app.js만 바꾼 계획에서 /app.js는 새 바이트를 주더라도 /의 /ws-bundle.js가 옛 app.js를 담고 있으면 differs로 잡는다.
  const appPath=C+'/public/app.js',liveApp=readFileSync(join(here,'public/app.js')),newApp=Buffer.from(liveApp.toString()+'\n// new app\n');
  const staleBundleFetch=async(url,options)=>url==='https://example.test/app.js'?new Response(newApp):fetch(url,options);
  const staleApp=await checkPublic({changed:[appPath],changes:{[appPath]:{sha256:sha(newApp),base64:newApp.toString('base64')}},expectId:'fedcba9876543210'},{fetch:staleBundleFetch,origin:'https://example.test',sleep:async()=>{}});
  assert.equal(staleApp.checks[0].result,'differs');assert.equal(staleApp.matches,false);
  const freshApp=await checkPublic({changed:[appPath],changes:{[appPath]:{sha256:sha(liveApp),base64:liveApp.toString('base64')}},expectId:'fedcba9876543210'},{fetch,origin:'https://example.test',sleep:async()=>{}});
  assert.equal(freshApp.checks[0].result,'match');assert.equal(freshApp.matches,true);

  // GA5 + A4/A6: 중간 선택 기능(workflow-board)이 비활성이라 개별 링크가 남겨져도 정상 반영된 index.html은 match, 중복 링크는 differs로 판정한다.
  const cssUrl=served.match(/\/ws-bundle\.css\?v=[A-Za-z0-9_-]{43}/)[0];
  const liveCss=await (await globalThis.fetch(base+cssUrl,{headers:{'accept-encoding':'identity'}})).text();
  const strippedCss=liveCss.replace(/\n\/\* \/workflow-board\.css \*\/\n[\s\S]*?(?=\n\/\* \/rsi-health\.css \*\/\n)/,'');
  assert.notEqual(strippedCss,liveCss,'removed workflow-board.css from synthetic bundle');
  const strippedDigest=createHash('sha256').update(strippedCss).digest('base64url');
  const optServed=served.replace(cssUrl,'/ws-bundle.css?v='+strippedDigest).replace(`<link rel="stylesheet" href="/ws-bundle.css?v=${strippedDigest}">`,`<link rel="stylesheet" href="/ws-bundle.css?v=${strippedDigest}">\n  <link rel="stylesheet" href="/workflow-board.css">`);
  const optFetch=async(url,options)=>{
    if(url==='https://example.test/')return new Response(optServed);
    if(url===`https://example.test/ws-bundle.css?v=${strippedDigest}`)return new Response(strippedCss);
    return fetch(url,options);
  };
  const optOk=await checkPublic({changed:[path],changes:{[path]:{sha256:sha(source),base64:source.toString('base64')}},expectId:'fedcba9876543210'},{fetch:optFetch,origin:'https://example.test',sleep:async()=>{}});
  assert.equal(optOk.checks[0].result,'match');assert.equal(optOk.matches,true);

  // r3 GA1/A4/A6/GA5: 중복 번들 태그나 중복 미번들 태그는 differs로 잡는다.
  const dupBundleHtml=served.replace(/<link rel="stylesheet" href="(\/ws-bundle\.css\?v=[A-Za-z0-9_-]{43})">/,'<link rel="stylesheet" href="$1">\n  <link rel="stylesheet" href="$1">');
  const dupBundleFetch=async(url,options)=>url==='https://example.test/'?new Response(dupBundleHtml):fetch(url,options);
  const dupBundle=await checkPublic({changed:[path],changes:{[path]:{sha256:sha(source),base64:source.toString('base64')}},expectId:'fedcba9876543210'},{fetch:dupBundleFetch,origin:'https://example.test',sleep:async()=>{}});
  assert.equal(dupBundle.checks[0].result,'differs');

  const dupUnbundledHtml=optServed.replace('<link rel="stylesheet" href="/workflow-board.css">','<link rel="stylesheet" href="/workflow-board.css">\n  <link rel="stylesheet" href="/workflow-board.css">');
  assert.notEqual(dupUnbundledHtml,optServed,'inserted duplicate unbundled link');
  const dupUnbundledFetch=async(url,options)=>url==='https://example.test/'?new Response(dupUnbundledHtml):optFetch(url,options);
  const dupUnbundled=await checkPublic({changed:[path],changes:{[path]:{sha256:sha(source),base64:source.toString('base64')}},expectId:'fedcba9876543210'},{fetch:dupUnbundledFetch,origin:'https://example.test',sleep:async()=>{}});
  assert.equal(dupUnbundled.checks[0].result,'differs');

  // r3 A5 + r4 GA4/GA8: 번들 바깥 첫 화면 자산(/workspace-theme.js)이 바뀌었는데 /가 이전 ?v=(상대 경로 ./ 포함)를 가리키면 differs, 주석 속 옛 참조는 무시.
  const themePath=C+'/public/workspace-theme.js',liveTheme=readFileSync(join(here,'public/workspace-theme.js')),newTheme=Buffer.from(liveTheme.toString()+'\n// theme v2\n');
  const staleThemeFetch=async(url,options)=>url==='https://example.test/workspace-theme.js'?new Response(newTheme):fetch(url,options);
  const staleTheme=await checkPublic({changed:[themePath],changes:{[themePath]:{sha256:sha(newTheme),base64:newTheme.toString('base64')}},expectId:'fedcba9876543210'},{fetch:staleThemeFetch,origin:'https://example.test',sleep:async()=>{}});
  assert.equal(staleTheme.checks[0].result,'differs');
  const relThemeHtml=served.replace('/workspace-theme.js?v=','./workspace-theme.js?v=');
  const relThemeFetch=async(url,options)=>url==='https://example.test/'?new Response(relThemeHtml):staleThemeFetch(url,options);
  assert.equal((await checkPublic({changed:[themePath],changes:{[themePath]:{sha256:sha(newTheme),base64:newTheme.toString('base64')}},expectId:'fedcba9876543210'},{fetch:relThemeFetch,origin:'https://example.test',sleep:async()=>{}})).checks[0].result,'differs','relative ./workspace-theme.js stale digest caught');
  const commentedOldHtml=served.replace('</head>','<!-- <script src="/workspace-theme.js?v='+'a'.repeat(43)+'"></script> <script src="/ws-bundle.js?v='+'b'.repeat(43)+'"></script> --></head>');
  const commentedFetch=async(url,options)=>url==='https://example.test/'?new Response(commentedOldHtml):fetch(url,options);
  assert.equal((await checkPublic({changed:[themePath],changes:{[themePath]:{sha256:sha(liveTheme),base64:liveTheme.toString('base64')}},expectId:'fedcba9876543210'},{fetch:commentedFetch,origin:'https://example.test',sleep:async()=>{}})).checks[0].result,'match','old URLs inside HTML comments are ignored');
  const freshTheme=await checkPublic({changed:[themePath],changes:{[themePath]:{sha256:sha(liveTheme),base64:liveTheme.toString('base64')}},expectId:'fedcba9876543210'},{fetch,origin:'https://example.test',sleep:async()=>{}});
  assert.equal(freshTheme.checks[0].result,'match');

  // r4 GA2/GA7/GA9/GA12/GA10/GA16: 번들-미번들 상대 위치 역전, 단독 자산 계획의 중복 번들, entryAssets 누락 검출.
  const reorderedOptHtml=served.replace(cssUrl,'/ws-bundle.css?v='+strippedDigest).replace(`<link rel="stylesheet" href="/ws-bundle.css?v=${strippedDigest}">`,`<link rel="stylesheet" href="/workflow-board.css">\n  <link rel="stylesheet" href="/ws-bundle.css?v=${strippedDigest}">`);
  const reorderedOptFetch=async(url,options)=>url==='https://example.test/'?new Response(reorderedOptHtml):optFetch(url,options);
  assert.equal((await checkPublic({changed:[path],changes:{[path]:{sha256:sha(source),base64:source.toString('base64')}},expectId:'fedcba9876543210'},{fetch:reorderedOptFetch,origin:'https://example.test',sleep:async()=>{}})).checks[0].result,'differs','unbundled link moved ahead of bundle is rejected');
  assert.equal((await checkPublic({changed:[appPath],changes:{[appPath]:{sha256:sha(liveApp),base64:liveApp.toString('base64')}},expectId:'fedcba9876543210'},{fetch:dupBundleFetch,origin:'https://example.test',sleep:async()=>{}})).checks[0].result,'differs','duplicate CSS bundle tag fails asset-only swap too');
  const jsUrl=served.match(/\/ws-bundle\.js\?v=[A-Za-z0-9_-]{43}/)[0];
  const liveJs=await (await globalThis.fetch(base+jsUrl,{headers:{'accept-encoding':'identity'}})).text();
  const droppedAppJs=liveJs.slice(0,liveJs.lastIndexOf('\n;\n/* /app.js */\n'))+'\n';
  const droppedDigest=createHash('sha256').update(droppedAppJs).digest('base64url');
  const droppedHtml=served.replace(jsUrl,'/ws-bundle.js?v='+droppedDigest);
  const droppedFetch=async(url,options)=>url==='https://example.test/'?new Response(droppedHtml):url===`https://example.test/ws-bundle.js?v=${droppedDigest}`?new Response(droppedAppJs):fetch(url,options);
  assert.equal((await checkPublic({changed:[appPath],changes:{[appPath]:{sha256:sha(liveApp),base64:liveApp.toString('base64')}},entryAssets:{css:[],js:['/app.js']},expectId:'fedcba9876543210'},{fetch:droppedFetch,origin:'https://example.test',sleep:async()=>{}})).checks[0].result,'differs','missing entry asset marker is caught via entryAssets');
  const socialCssPath=C+'/public/social-review.css',liveSocialCss=readFileSync(join(here,'public/social-review.css'));
  assert.equal((await checkPublic({changed:[socialCssPath],changes:{[socialCssPath]:{sha256:sha(liveSocialCss),base64:liveSocialCss.toString('base64')}},entryAssets:{css:['/style.css'],js:['/app.js']},expectId:'fedcba9876543210'},{fetch,origin:'https://example.test',sleep:async()=>{}})).checks[0].result,'match','root CSS not in index.html passes even when absent from ws-bundle.css');
  // r4/r5 GA2: 계획 A -> B -> A 에서 [bundle(B, A), A]와 계획 A -> B -> A -> D 에서 [A, bundle(A, B, D)] 모두 거부한다.
  const abaPlanned=Buffer.from('<!doctype html><html><head></head><body>\n  <script src="/a.js"></script>\n  <script src="/b.js"></script>\n  <script src="/a.js"></script>\n</body></html>');
  const abaBundle="/* /b.js */\nwindow.b=1;\n;\n/* /a.js */\nwindow.a=1;\n";
  const abaDig=createHash('sha256').update(abaBundle).digest('base64url');
  const abaServed=`<!doctype html><html><head></head><body>\n  <script src="/ws-bundle.js?v=${abaDig}"></script>\n  <script src="/a.js"></script>\n</body></html>`;
  const abaFetch=async url=>url.endsWith('/api/static-set')?{json:async()=>({mode:'host',set:'fedcba9876543210'})}:url==='https://example.test/'?new Response(abaServed):new Response(abaBundle);
  assert.equal((await checkPublic({changed:[path],changes:{[path]:{sha256:sha(abaPlanned),base64:abaPlanned.toString('base64')}},expectId:'fedcba9876543210'},{fetch:abaFetch,origin:'https://example.test',sleep:async()=>{}})).checks[0].result,'differs','A->B->A rejects [bundle(B,A), A] reordering');
  const abadPlanned=Buffer.from('<!doctype html><html><head></head><body>\n  <script src="/a.js"></script>\n  <script src="/b.js"></script>\n  <script src="/a.js"></script>\n  <script src="/d.js"></script>\n</body></html>');
  const abadBundle="/* /a.js */\nwindow.a=1;\n;\n/* /b.js */\nwindow.b=1;\n;\n/* /d.js */\nwindow.d=1;\n";
  const abadDig=createHash('sha256').update(abadBundle).digest('base64url');
  const abadServed=`<!doctype html><html><head></head><body>\n  <script src="/a.js"></script>\n  <script src="/ws-bundle.js?v=${abadDig}"></script>\n</body></html>`;
  const abadFetch=async url=>url.endsWith('/api/static-set')?{json:async()=>({mode:'host',set:'fedcba9876543210'})}:url==='https://example.test/'?new Response(abadServed):new Response(abadBundle);
  assert.equal((await checkPublic({changed:[path],changes:{[path]:{sha256:sha(abadPlanned),base64:abadPlanned.toString('base64')}},expectId:'fedcba9876543210'},{fetch:abadFetch,origin:'https://example.test',sleep:async()=>{}})).checks[0].result,'differs','A->B->A->D rejects [A, bundle(A,B,D)]');
  // r5 A2/GA3/GA4/GA9/A3/GA10/GA13: data-src 뒤의 src, media (width > 600px), preload as="script", 번들+개별 참조 동시 누락 검증.
  const dataSrcHtml=served.replace(/<script src="(\/workspace-theme\.js\?v=[A-Za-z0-9_-]{43})"><\/script>/,'<script src="./workspace-theme.js?v='+'a'.repeat(43)+'" data-src="/other.js"></script>');
  const dataSrcFetch=async(url,options)=>url==='https://example.test/'?new Response(dataSrcHtml):staleThemeFetch(url,options);
  assert.equal((await checkPublic({changed:[themePath],changes:{[themePath]:{sha256:sha(newTheme),base64:newTheme.toString('base64')}},expectId:'fedcba9876543210'},{fetch:dataSrcFetch,origin:'https://example.test',sleep:async()=>{}})).checks[0].result,'differs','data-src after src never hides stale src');
  const mediaGtHtml=served.replace('</head>','<link rel="stylesheet" media="(width > 600px)" href="/social-review.css?v='+'a'.repeat(43)+'"></head>');
  const mediaGtFetch=async(url,options)=>url==='https://example.test/'?new Response(mediaGtHtml):fetch(url,options);
  assert.equal((await checkPublic({changed:[socialCssPath],changes:{[socialCssPath]:{sha256:sha(liveSocialCss),base64:liveSocialCss.toString('base64')}},expectId:'fedcba9876543210'},{fetch:mediaGtFetch,origin:'https://example.test',sleep:async()=>{}})).checks[0].result,'differs','media="(width > 600px)" never hides stale href');
  const preloadHtml=served.replace('</head>',`<link rel="preload" as="script" href="${jsUrl}"></head>`);
  const preloadFetch=async(url,options)=>url==='https://example.test/'?new Response(preloadHtml):fetch(url,options);
  assert.equal((await checkPublic({changed:[appPath],changes:{[appPath]:{sha256:sha(liveApp),base64:liveApp.toString('base64')}},entryAssets:{css:[],js:['/app.js']},expectId:'fedcba9876543210'},{fetch:preloadFetch,origin:'https://example.test',sleep:async()=>{}})).checks[0].result,'match','preload link for bundle does not count as duplicate script tag');
  const noJsBundleHtml=served.replace(/<script src="\/ws-bundle\.js\?v=[A-Za-z0-9_-]{43}"><\/script>/,'');
  const noJsBundleFetch=async(url,options)=>url==='https://example.test/'?new Response(noJsBundleHtml):fetch(url,options);
  assert.equal((await checkPublic({changed:[appPath],changes:{[appPath]:{sha256:sha(liveApp),base64:liveApp.toString('base64')}},entryAssets:{css:[],js:['/app.js']},expectId:'fedcba9876543210'},{fetch:noJsBundleFetch,origin:'https://example.test',sleep:async()=>{}})).checks[0].result,'differs','missing both JS bundle and direct tag fails when expectedInEntry');
});
