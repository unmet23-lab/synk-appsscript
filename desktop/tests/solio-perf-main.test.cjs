'use strict';
// 트랙 2 성능 회귀 시험: native-content 캐시 · 첫 화면 번들 서빙 · 보안 경계, 번들 빌더, package.cjs 연동, ai-tokens 집계 캐시 · 주인표 재사용, main.cjs 지연 로딩 · 포커스 쿨다운.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const nativeContentModule=require('../src/native-content.cjs');
const {createNativeContent}=nativeContentModule;
const bundler=require('../tools/build-renderer-bundle.cjs');
const {createTokenUsage}=require('../src/ai-tokens.cjs');

const DESKTOP=path.resolve(__dirname,'..');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const hasEsbuild=!!bundler.findEsbuild();
const tempDir=(t,prefix)=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),prefix));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
const write=(file,text)=>{fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,text);return file;};
const linkDir=(target,linkPath)=>fs.symlinkSync(target,linkPath,process.platform==='win32'?'junction':'dir');
const url=rel=>'synk-desktop://platform/'+rel;

function countedContent(options){
  const calls={readFile:[],realpath:[]},original={readFile:fsp.readFile,realpath:fsp.realpath};
  fsp.readFile=function(file,...rest){calls.readFile.push(String(file));return original.readFile.call(this,file,...rest);};
  fsp.realpath=function(file,...rest){calls.realpath.push(String(file));return original.realpath.call(this,file,...rest);};
  try{return {serve:createNativeContent(options),calls};}finally{fsp.readFile=original.readFile;fsp.realpath=original.realpath;}
}
function syntheticApp(t){
  const root=tempDir(t,'synk-perf-native-');
  write(path.join(root,'renderer','index.html'),'<!doctype html>\n<head>\n  <link rel="stylesheet" href="./a.css">\n  <link rel="stylesheet" href="./b.css">\n  <script src="/assets/launcher/engine.js"></script>\n  <script type="module" src="./launcher.mjs"></script>\n</head>\n<body></body>\n');
  write(path.join(root,'renderer','a.css'),'.alpha{color:red;background:url(\'./fonts/x.woff2\')}\n');
  write(path.join(root,'renderer','b.css'),'.beta{color:blue;src:url(/assets/launcher/SUIT.woff2)}\n');
  write(path.join(root,'renderer','fonts','x.woff2'),'font');
  write(path.join(root,'renderer','helper.mjs'),'export const helper=()=>"helper-value";\n');
  write(path.join(root,'renderer','launcher.mjs'),'import {helper} from "./helper.mjs";\nexport const ready=helper()+new URL("./a.css",import.meta.url).pathname;\n');
  write(path.join(root,'assets','launcher','engine.js'),'window.engine=1;');
  write(path.join(root,'src','main.cjs'),'secret-main');
  return root;
}

test('native-content 포장 판: 두 번째 요청부터 readFile · realpath 없이 기억한 내용을 주고 cache-control을 붙인다',async t=>{
  const root=syntheticApp(t),{serve,calls}=countedContent({appRoot:root,packaged:true});
  const first=await serve(url('helper.mjs'));
  assert.equal(first.status,200);assert.equal(first.headers.get('cache-control'),'private, max-age=3600');
  assert.equal(first.headers.get('x-content-type-options'),'nosniff');assert.match(first.headers.get('content-security-policy'),/script-src 'self'/);
  assert.match(await first.text(),/helper-value/);
  for(let i=0;i<5;i++){const again=await serve(url('helper.mjs'));assert.equal(again.status,200);assert.match(await again.text(),/helper-value/);}
  const target=path.join(root,'renderer','helper.mjs');
  assert.equal(calls.readFile.filter(file=>file.endsWith('helper.mjs')).length,1,'파일은 한 번만 읽는다');
  assert.equal(calls.realpath.filter(file=>file===target).length,1,'대상 realpath는 한 번만 한다');
  assert.equal(calls.realpath.filter(file=>file===path.join(root,'renderer')).length,1,'뿌리 realpath도 한 번만 한다');
  for(const value of [url('src/main.cjs'),url('%2e%2e/src/main.cjs'),url('assets/sources.json'),url('dist//launcher.bundle.mjs'),'synk-desktop://world/index.html'])assert.equal((await serve(value)).status,404,value);
  const deniedResponse=await serve(url('missing.mjs'));assert.equal(deniedResponse.status,404);assert.equal(deniedResponse.headers.get('cache-control'),'no-store');
  assert.equal((await serve({url:url('helper.mjs'),method:'POST'})).status,405);
});

test('native-content 개발 판: stat이 같으면 기억한 내용을 쓰고, 같은 길이·mtime 보존 덮어쓰기(ctime 변경)도 즉시 무효화한다(GA8)',async t=>{
  const root=syntheticApp(t),{serve,calls}=countedContent({appRoot:root});
  const file=path.join(root,'renderer','helper.mjs');
  const first=await serve(url('helper.mjs'));assert.equal(first.headers.get('cache-control'),'no-store');assert.match(await first.text(),/helper-value/);
  await (await serve(url('helper.mjs'))).text();
  assert.equal(calls.readFile.filter(name=>name===file).length,1,'바뀌지 않은 파일은 다시 읽지 않는다');
  const fixedTime=new Date(Date.now()-60_000);
  write(file,'one');fs.utimesSync(file,fixedTime,fixedTime);
  assert.equal(await (await serve(url('helper.mjs'))).text(),'one');
  await new Promise(r=>setTimeout(r,20));
  write(file,'two');fs.utimesSync(file,fixedTime,fixedTime);
  assert.equal(await (await serve(url('helper.mjs'))).text(),'two','같은 길이·mtime 보존 덮어쓰기도 ctimeMs로 무효화한다');
  fs.rmSync(file);
  assert.equal((await serve(url('helper.mjs'))).status,404,'지운 파일은 기억한 내용으로 주지 않는다');
});

test('native-content: 정션 탈출 · rename-and-link 우회 · renderer/assets 자체 정션도 포장/개발 모두 404다(CA4/A4/GPT A2)',async t=>{
  const root=syntheticApp(t);
  const outsideDir=tempDir(t,'synk-perf-outside-');
  write(path.join(outsideDir,'secret.mjs'),'export const secret=1;');
  linkDir(outsideDir,path.join(root,'renderer','escape'));
  for(const packaged of [true,false])assert.equal((await createNativeContent({appRoot:root,packaged})(url('escape/secret.mjs'))).status,404,'packaged='+packaged);

  // A4: 이미 서빙해 캐시된 하위 폴더를 같은 볼륨의 외부로 rename하고 그 자리에 정션을 걸어도 404로 차단
  const subDir=path.join(root,'renderer','sub');
  const subFile=path.join(subDir,'mod.mjs');
  write(subFile,'export const ok=1;');
  const serve=createNativeContent({appRoot:root});
  assert.equal((await serve(url('sub/mod.mjs'))).status,200);
  const movedOutside=path.join(root,'moved-sub');
  fs.renameSync(subDir,movedOutside);
  linkDir(movedOutside,subDir);
  assert.equal((await serve(url('sub/mod.mjs'))).status,404,'rename-and-link 우회는 realpath/verified로 즉시 차단');

  // GPT A2: renderer 또는 assets 폴더 자체가 첫 요청 전에 외부 정션이어도 404로 차단
  const juncApp=tempDir(t,'synk-perf-rootjunc-');
  linkDir(outsideDir,path.join(juncApp,'renderer'));
  linkDir(outsideDir,path.join(juncApp,'assets'));
  for(const packaged of [true,false]){
    const s=createNativeContent({appRoot:juncApp,packaged});
    assert.equal((await s(url('secret.mjs'))).status,404,'정션 renderer 차단 packaged='+packaged);
    assert.equal((await s(url('assets/secret.mjs'))).status,404,'정션 assets 차단 packaged='+packaged);
  }
});

test('build-renderer-bundle: esbuild 부재 시 건너뛰고 CSS 상대 url 기준과 링크 규칙을 공유한다',()=>{
  assert.deepEqual(bundler.buildRendererBundle({rendererDir:path.join(DESKTOP,'renderer'),outDir:path.join(os.tmpdir(),'never-written'),esbuildImpl:{}}),{ok:false,skipped:true,reason:'ESBUILD_UNAVAILABLE'});
  const renderer=path.resolve('/app/renderer'),css="a{background:url('./fonts/x.woff2')}b{src:url(/assets/launcher/a.woff2)}c{fill:url(#grad)}d{background:url(data:image/png;base64,AA==)}e{background:url(img/y.png)}";
  const out=bundler.rebaseCssUrls(css,path.join(renderer,'a.css'),path.join(renderer,'dist'));
  assert.match(out,/url\('\.\.\/fonts\/x\.woff2'\)/);assert.match(out,/url\(\/assets\/launcher\/a\.woff2\)/);assert.match(out,/url\(#grad\)/);assert.match(out,/url\(data:image\/png;base64,AA==\)/);assert.match(out,/url\(\.\.\/img\/y\.png\)/);
  assert.equal(bundler.STYLESHEET_LINK.source,nativeContentModule.STYLESHEET_LINK.source);assert.equal(bundler.MODULE_SCRIPT,nativeContentModule.MODULE_SCRIPT);
  assert.equal(bundler.JS_FILE,nativeContentModule.BUNDLE_JS);assert.equal(bundler.CSS_FILE,nativeContentModule.BUNDLE_CSS);assert.equal('dist/'+bundler.MANIFEST_FILE,nativeContentModule.BUNDLE_MANIFEST);
});

test('build-renderer-bundle: 비연속 index · 정션 입력/출력 · 내부 정션 · 외부/동적 import · CSS @import · 비진입점 import.meta를 모두 차단한다',{skip:!hasEsbuild&&'esbuild 없음'},t=>{
  // A3: CSS <link> 사이에 주석/태그가 끼어 있으면 UNREWRITABLE_INDEX
  const rBadIndex=syntheticApp(t);
  write(path.join(rBadIndex,'renderer','index.html'),'<head><link rel="stylesheet" href="./a.css"><!-- gap --><link rel="stylesheet" href="./b.css"><script type="module" src="./launcher.mjs"></script></head>');
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rBadIndex,'renderer')}).reason,'UNREWRITABLE_INDEX');

  // GA2/A2: CSS가 정션 경로를 통하면 번들 거부
  const rJuncCss=syntheticApp(t),extCssDir=tempDir(t,'synk-ext-css-');
  write(path.join(extCssDir,'leak.css'),'.leak{color:red}');
  linkDir(extCssDir,path.join(rJuncCss,'renderer','ext'));
  write(path.join(rJuncCss,'renderer','index.html'),'<head><link rel="stylesheet" href="./ext/leak.css"><script type="module" src="./launcher.mjs"></script></head>');
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rJuncCss,'renderer')}).ok,false);

  // GPT B1: outDir(renderer/dist)이 외부 정션이면 외부 영수증을 지우지 않고 번들 거부
  const rJuncOut=syntheticApp(t),extOutDir=tempDir(t,'synk-ext-out-');
  const keepManifest=write(path.join(extOutDir,'bundle-manifest.json'),'{"keep":true}');
  linkDir(extOutDir,path.join(rJuncOut,'renderer','dist'));
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rJuncOut,'renderer')}).ok,false);
  assert.equal(fs.readFileSync(keepManifest,'utf8'),'{"keep":true}','정션 outDir 대상의 기존 영수증을 삭제하지 않는다');

  // GPT B4: renderer 내부 폴더를 가리키는 내부 정션을 통한 JS import도 차단
  const rInnerJunc=syntheticApp(t);
  write(path.join(rInnerJunc,'renderer','real','mod.mjs'),'export const v=1;');
  linkDir(path.join(rInnerJunc,'renderer','real'),path.join(rInnerJunc,'renderer','alias'));
  write(path.join(rInnerJunc,'renderer','launcher.mjs'),'import {v} from "./alias/mod.mjs";export const x=v;');
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rInnerJunc,'renderer')}).ok,false);

  // GA2/A2/GPT B3: JS 외부 파일 import 및 HTTPS 외부 import 차단
  const rExtJs=syntheticApp(t);
  write(path.join(rExtJs,'src','leak.mjs'),'export const secret=42;');
  write(path.join(rExtJs,'renderer','launcher.mjs'),'import {secret} from "../src/leak.mjs";export const x=secret;');
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rExtJs,'renderer')}).ok,false);

  const rHttpJs=syntheticApp(t);
  write(path.join(rHttpJs,'renderer','launcher.mjs'),'import "https://example.invalid/mod.mjs";export const x=1;');
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rHttpJs,'renderer')}).ok,false);

  // GPT B11: 해석 불가능한 동적 import(variable) 및 템플릿 동적 import 차단(문자열 리터럴은 허용)
  const rDynJs=syntheticApp(t);
  write(path.join(rDynJs,'renderer','launcher.mjs'),'export const load=name=>import(name);');
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rDynJs,'renderer')}).ok,false);
  const rDynTplJs=syntheticApp(t);
  write(path.join(rDynTplJs,'renderer','launcher.mjs'),'export const load=name=>import(`./${name}.mjs`);');
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rDynTplJs,'renderer')}).ok,false);
  const rStrImport=syntheticApp(t);
  write(path.join(rStrImport,'renderer','launcher.mjs'),'export const hint="import(name)";');
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rStrImport,'renderer')}).ok,true);

  // GA9/GPT B10/CB4: 첫 번째 및 두 번째 이후 CSS의 @import 모두 차단
  const rImportFirst=syntheticApp(t);
  write(path.join(rImportFirst,'renderer','a.css'),'@import "./b.css";\n.alpha{color:red}\n');
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rImportFirst,'renderer')}).ok,false);
  const rImportSecond=syntheticApp(t);
  write(path.join(rImportSecond,'renderer','b.css'),'@import "./a.css";\n.beta{color:blue}\n');
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rImportSecond,'renderer')}).ok,false);

  // GB4: CSS 이스케이프 @\69mport 도 차단
  const rEscImport=syntheticApp(t);
  write(path.join(rEscImport,'renderer','a.css'),'@\\69mport "./b.css";\n.alpha{color:red}\n');
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rEscImport,'renderer')}).ok,false);

  // GB6: 따옴표 URL 안의 괄호 보존 + content 문자열 안의 url(...) 보존
  assert.equal(
    bundler.rebaseCssUrls('.a{src:url("./fonts/SUIT (Regular).woff2");content:"url(./keep.png)"}',path.join(DESKTOP,'renderer','a.css'),path.join(DESKTOP,'renderer','dist')),
    '.a{src:url("../fonts/SUIT (Regular).woff2");content:"url(./keep.png)"}'
  );

  // GA11 / GB7: 비진입점 import.meta 및 진입점의 import.meta 구조분해 모두 차단
  const rMeta=syntheticApp(t);
  write(path.join(rMeta,'renderer','helper.mjs'),'export const myUrl=()=>import.meta.url;\n');
  write(path.join(rMeta,'renderer','launcher.mjs'),'import {myUrl} from "./helper.mjs";export const u=myUrl();\n');
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rMeta,'renderer')}).ok,false);
  const rEntryMeta=syntheticApp(t);
  write(path.join(rEntryMeta,'renderer','launcher.mjs'),'const {url}=import.meta;export const u=url;\n');
  assert.equal(bundler.buildRendererBundle({rendererDir:path.join(rEntryMeta,'renderer')}).ok,false);

  // GA10: --out을 전혀 다른 임시 폴더로 주어도 URL 기준은 항상 배포 위치(renderer/dist)
  const rOut=syntheticApp(t),otherOut=path.join(tempDir(t,'synk-other-out-'),'dist');
  const builtOut=bundler.buildRendererBundle({rendererDir:path.join(rOut,'renderer'),outDir:otherOut});
  assert.equal(builtOut.ok,true,builtOut.message);
  assert.match(fs.readFileSync(path.join(otherOut,'launcher.bundle.css'),'utf8'),/url\(\.\.\/fonts\/x\.woff2\)/);
  assert.match(fs.readFileSync(path.join(otherOut,'launcher.bundle.mjs'),'utf8'),/new URL\("\.\.\/launcher\.mjs",import\.meta\.url\)/);
});

test('build-renderer-bundle: 실제 desktop/renderer를 임시 폴더로 묶고 CSS 순서 · 해시 · 원천 목록을 영수증에 남긴다',{skip:!hasEsbuild&&'esbuild 없음'},t=>{
  const rendererDir=path.join(DESKTOP,'renderer'),outDir=path.join(tempDir(t,'synk-perf-bundle-'),'dist');
  const before=fs.existsSync(path.join(rendererDir,'dist'));
  const result=bundler.buildRendererBundle({rendererDir,outDir});
  assert.equal(result.ok,true,result.message);
  assert.equal(fs.existsSync(path.join(rendererDir,'dist')),before,'원천 renderer 폴더에 dist를 만들지 않는다');
  const index=fs.readFileSync(path.join(rendererDir,'index.html')),manifest=JSON.parse(fs.readFileSync(path.join(outDir,'bundle-manifest.json'),'utf8'));
  const expectedCss=[...index.toString('utf8').matchAll(/<link rel="stylesheet" href="\.\/([^"]+\.css)">/g)].map(match=>match[1]);
  assert.ok(expectedCss.length>=20);assert.deepEqual(manifest.cssInputs,expectedCss,'index.html의 선언 순서 그대로');
  assert.equal(manifest.version,1);assert.equal(manifest.externalInputs,0);assert.equal(manifest.indexSha256,sha(index));
  assert.equal(manifest.jsFile,'dist/launcher.bundle.mjs');assert.equal(manifest.cssFile,'dist/launcher.bundle.css');
  assert.equal(manifest.jsSha256,sha(fs.readFileSync(path.join(outDir,'launcher.bundle.mjs'))));
  assert.equal(manifest.cssSha256,sha(fs.readFileSync(path.join(outDir,'launcher.bundle.css'))));
  assert.ok(manifest.jsInputCount>=100,'launcher.mjs가 끌어오는 ESM을 모두 묶는다: '+manifest.jsInputCount);
  for(const name of expectedCss)assert.equal(manifest.inputs[name],sha(fs.readFileSync(path.join(rendererDir,name))),name);
  assert.equal(manifest.inputs['launcher.mjs'],sha(fs.readFileSync(path.join(rendererDir,'launcher.mjs'))));
  const js=fs.readFileSync(path.join(outDir,'launcher.bundle.mjs'),'utf8');
  assert.doesNotMatch(js,/^\s*import\s.+from\s*["']\.\//m,'상대 import가 남지 않는다');
});

test('native-content 번들: 해시·externalInputs 검증, 변조·연속슬래시·정션 번들 직접 요청 404 거부(GA7/A2/CA4/GPT A1)',{skip:!hasEsbuild&&'esbuild 없음'},async t=>{
  const root=syntheticApp(t),renderer=path.join(root,'renderer'),indexFile=path.join(renderer,'index.html'),original=fs.readFileSync(indexFile,'utf8');
  const built=bundler.buildRendererBundle({rendererDir:renderer});assert.equal(built.ok,true,built.message);
  assert.deepEqual(built.manifest.cssInputs,['a.css','b.css']);
  const css=fs.readFileSync(path.join(renderer,'dist','launcher.bundle.css'),'utf8');
  assert.ok(css.indexOf('.alpha')>=0&&css.indexOf('.alpha')<css.indexOf('.beta'),'CSS 순서를 지킨다');
  assert.match(css,/url\(\.\.\/fonts\/x\.woff2\)/);assert.match(css,/\/assets\/launcher\/SUIT\.woff2/);
  assert.match(fs.readFileSync(path.join(renderer,'dist','launcher.bundle.mjs'),'utf8'),/new URL\("\.\.\/launcher\.mjs",import\.meta\.url\)/,'import.meta.url은 원래 파일 주소로');
  const page=async serve=>(await serve(url('index.html'))).text();
  const bundledPage=html=>html.includes('<link rel="stylesheet" href="./dist/launcher.bundle.css">')&&html.includes('<script type="module" src="./dist/launcher.bundle.mjs"></script>')&&!html.includes('./a.css')&&!html.includes('./launcher.mjs');
  for(const packaged of [true,false]){
    const serve=createNativeContent({appRoot:root,packaged});
    const html=await page(serve);
    assert.ok(bundledPage(html),'packaged='+packaged+'\n'+html);
    assert.match(html,/<script src="\/assets\/launcher\/engine\.js"><\/script>/,'다른 태그는 그대로');
    assert.equal((await serve(url('dist/launcher.bundle.mjs'))).status,200);
    assert.equal((await serve(url('dist/launcher.bundle.css'))).status,200);
    // GPT A1/CA1/Carbon A2: 연속 슬래시 경로 우회 차단
    assert.equal((await serve(url('dist//launcher.bundle.mjs'))).status,404,'연속 슬래시 차단 packaged='+packaged);
    assert.equal((await serve(url('dist//launcher.bundle.css'))).status,404,'연속 슬래시 차단 packaged='+packaged);
  }
  assert.equal(fs.readFileSync(indexFile,'utf8'),original,'원천 index.html은 디스크에서 바뀌지 않는다');
  const serveDev=createNativeContent({appRoot:root});
  assert.equal((await serveDev(url('dist/bundle-manifest.json'))).status,404,'영수증은 서빙하지 않는다');
  const aFile=path.join(renderer,'a.css'),aText=fs.readFileSync(aFile,'utf8');
  write(aFile,aText+'.gamma{color:green}\n');
  assert.equal(await page(serveDev),original,'바뀐 원천 CSS가 있으면 원천 서빙');
  assert.equal((await serveDev(url('dist/launcher.bundle.mjs'))).status,404,'무효 번들 직접 요청은 404');
  write(aFile,aText);
  assert.ok(bundledPage(await page(serveDev)));
  write(indexFile,original.replace('<body></body>','<body><p>new</p></body>'));
  assert.match(await page(serveDev),/\.\/a\.css/);assert.match(await page(serveDev),/<p>new<\/p>/);
  write(indexFile,original);
  // GA7 + GPT A1: 변조된 번들은 정상 경로와 연속 슬래시 경로 모두 404 거부
  const jsFile=path.join(renderer,'dist','launcher.bundle.mjs'),jsText=fs.readFileSync(jsFile,'utf8');
  write(jsFile,jsText+'\n// tampered\n');
  for(const packaged of [true,false]){
    const s=createNativeContent({appRoot:root,packaged});
    assert.equal(await page(s),original);
    assert.equal((await s(url('dist/launcher.bundle.mjs'))).status,404,'변조 번들 직접 요청 404 packaged='+packaged);
    assert.equal((await s(url('dist//launcher.bundle.mjs'))).status,404,'변조 번들 // 우회 404 packaged='+packaged);
  }
  write(jsFile,jsText);
  // A2: 포장 판에서도 externalInputs !== 0 영수증은 거부한다
  const manifestFile=path.join(renderer,'dist','bundle-manifest.json'),manifestText=fs.readFileSync(manifestFile,'utf8');
  const badManifest=JSON.parse(manifestText);badManifest.externalInputs=1;
  write(manifestFile,JSON.stringify(badManifest));
  const pkgBad=createNativeContent({appRoot:root,packaged:true});
  assert.equal(await page(pkgBad),original,'externalInputs>0이면 포장 판도 원천 서빙');
  assert.equal((await pkgBad(url('dist/launcher.bundle.mjs'))).status,404);
  write(manifestFile,'{broken');assert.equal(await page(createNativeContent({appRoot:root,packaged:true})),original);
  fs.rmSync(manifestFile);assert.equal(await page(createNativeContent({appRoot:root,packaged:true})),original);
  write(manifestFile,manifestText);
  assert.ok(bundledPage(await page(createNativeContent({appRoot:root,packaged:true}))));
  // CA4: dist 디렉터리가 정션으로 교체되면(해시가 같아도) 포장·개발 모두 거부한다
  const extDist=path.join(tempDir(t,'synk-perf-linkdist-'),'dist');
  fs.cpSync(path.join(renderer,'dist'),extDist,{recursive:true});
  fs.rmSync(path.join(renderer,'dist'),{recursive:true,force:true});
  linkDir(extDist,path.join(renderer,'dist'));
  for(const packaged of [true,false]){
    const s=createNativeContent({appRoot:root,packaged});
    assert.equal(await page(s),original,'정션 dist는 원천 서빙 packaged='+packaged);
    assert.equal((await s(url('dist/launcher.bundle.mjs'))).status,404,'정션 dist 번들 직접 요청은 404');
  }
});

test('package.cjs: 플랫폼 준비 폴더에만 번들을 만들고, 원천 renderer가 링크이면 예외를 던지고 원천 dist를 지우지 않는다(GA3/GPT B18)',{skip:!hasEsbuild&&'esbuild 없음'},t=>{
  const pkg=require('../tools/package.cjs');
  const root=path.join(tempDir(t,'synk-perf-package-'),'desktop');
  write(path.join(root,'src','main.cjs'),"'use strict';\n");write(path.join(root,'assets','synthetic.txt'),'asset');
  write(path.join(root,'renderer','index.html'),'<head>\n  <link rel="stylesheet" href="./launcher.css">\n  <script type="module" src="./launcher.mjs"></script>\n</head>\n');
  write(path.join(root,'renderer','launcher.mjs'),'export const ready=1;\n');write(path.join(root,'renderer','launcher.css'),'.x{color:red}\n');
  const stale=write(path.join(root,'renderer','dist','bundle-manifest.json'),'{"stale":true}');
  const config=pkg.prepare('platform',{mode:'development',platform:'win32',arch:'x64'},{desktopRoot:root,verifyRenderer:()=>{}});
  const stagedDist=path.join(config.directories.app,'renderer','dist');
  const manifest=JSON.parse(fs.readFileSync(path.join(stagedDist,'bundle-manifest.json'),'utf8'));
  assert.equal(manifest.version,1);assert.deepEqual(manifest.cssInputs,['launcher.css']);
  assert.ok(fs.existsSync(path.join(stagedDist,'launcher.bundle.mjs'))&&fs.existsSync(path.join(stagedDist,'launcher.bundle.css')));
  assert.equal(fs.readFileSync(stale,'utf8'),'{"stale":true}','원천 쪽은 그대로');
  assert.deepEqual(fs.readdirSync(path.join(root,'renderer','dist')),['bundle-manifest.json']);
  const fallback=pkg.prepare('platform',{mode:'development',platform:'win32',arch:'x64'},{desktopRoot:root,verifyRenderer:()=>{},renderBundle:()=>({ok:false,skipped:true,reason:'ESBUILD_UNAVAILABLE'})});
  assert.equal(fs.existsSync(path.join(fallback.directories.app,'renderer','dist')),false,'옛 dist를 싣지 않는다');
  assert.ok(fs.existsSync(path.join(fallback.directories.app,'renderer','index.html')));

  // GA3 / GPT B18 / CB5 / Carbon B4: 원천 renderer가 정션이면 링크 검증 오류가 반드시 발생하며 원천 dist는 건드리지 않는다
  const linkRoot=path.join(tempDir(t,'synk-perf-pkg-link-'),'desktop');
  write(path.join(linkRoot,'src','main.cjs'),"'use strict';\n");write(path.join(linkRoot,'assets','synthetic.txt'),'asset');
  linkDir(path.join(root,'renderer'),path.join(linkRoot,'renderer'));
  assert.throws(
    ()=>pkg.prepare('platform',{mode:'development',platform:'win32',arch:'x64'},{desktopRoot:linkRoot,verifyRenderer:()=>{}}),
    /Source renderer must be a real directory/,
    '정션 renderer는 반드시 거부되어야 한다',
  );
  assert.equal(fs.readFileSync(stale,'utf8'),'{"stale":true}','링크된 원천의 dist는 절대 삭제되지 않아야 한다');
});

/* ---------- ai-tokens ---------- */
const T=Date.parse('2026-11-16T03:00:00.000Z'),iso=t=>new Date(t).toISOString();
function claudeRow({id,model='claude-opus-5-5',out=100,t=Date.now()}){
  return JSON.stringify({parentUuid:'p',isSidechain:false,message:{model,id,type:'message',role:'assistant',content:[{type:'text',text:'hi'}],stop_reason:null,usage:{input_tokens:3,cache_creation_input_tokens:0,cache_read_input_tokens:0,output_tokens:out}},requestId:'r',type:'assistant',uuid:'u-'+id,timestamp:iso(t)});
}
function fakeHome(t){
  const home=tempDir(t,'synk-perf-tokens-');
  return {home,root:path.join(home,'AppData','AiSubscriptions'),put:(rel,text)=>write(path.join(home,rel),text)};
}
const outOf=s=>(s?.cells||[]).filter(c=>c[1]==='claude').reduce((n,c)=>n+c[4],0);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(pred,ms=8000){const end=Date.now()+ms;while(Date.now()<end){const v=pred();if(v)return v;await sleep(25);}return null;}

test('ai-tokens: publicState는 바뀐 것이 없으면 집계를 다시 세지 않고, 파일 변경 · 날짜 변경 · 끄기에서 정확히 다시 센다',async t=>{
  const {home,root,put}=fakeHome(t);let clock=T+3600e3;
  const a=put('.claude/projects/p/a.jsonl',[claudeRow({id:'a1',out:10,t:T}),claudeRow({id:'a2',out:20,t:T})].join('\n')+'\n');
  const u=createTokenUsage({root,home,env:{},now:()=>clock});t.after(()=>u.dispose());
  await u.setEnabled(true);await u.scan({force:true});
  const first=u.state(),builds=u.perf().aggBuilds;
  assert.equal(outOf(first),30);
  for(let i=0;i<20;i++)u.state();
  assert.equal(u.perf().aggBuilds,builds,'캐시 히트에서 다시 세지 않는다');
  first.cells[0][4]=999999;first.cells.push(['x']);first.sinceBy.claude='1999-01-01';
  const clean=u.state();assert.equal(outOf(clean),30);assert.equal(clean.sinceBy.claude,'2026-11-16');assert.equal(clean.cells.length,1);
  fs.appendFileSync(a,[claudeRow({id:'a2',out:20,t:T}),claudeRow({id:'a3',out:5,t:T})].join('\n')+'\n');
  put('.claude/projects/p/copy.jsonl',claudeRow({id:'a1',out:10,t:T})+'\n');
  assert.equal(outOf(await u.scan({force:true})),35);
  assert.ok(u.perf().aggBuilds>builds);
  const afterScan=u.perf().aggBuilds;u.state();u.state();assert.equal(u.perf().aggBuilds,afterScan);
  clock+=864e5;u.state();assert.equal(u.perf().aggBuilds,afterScan+1);
  clock=T+40*864e5;assert.equal(outOf(u.state()),0);
  clock=T+3600e3;
  assert.equal((await u.setEnabled(false)).enabled,false);
  assert.equal(u.state().enabled,false);
  await u.setEnabled(true);assert.equal(outOf(await u.scan({force:true})),35);
});

test('ai-tokens: live(false) 뒤 2분 안에 live(true)가 오면 주인표를 다시 만들지 않고 재사용하며, 사본 응답은 한 번만 센다',async t=>{
  const {home,root,put}=fakeHome(t),events=[];
  const a=put('.claude/projects/p/a.jsonl',claudeRow({id:'a1',out:10})+'\n');
  const u=createTokenUsage({root,home,env:{},onChange:s=>events.push(s),liveTiming:{lease:60e3,settle:40,maxWait:150,save:100,ownersIdle:400}});t.after(()=>u.dispose());
  await u.setEnabled(true);await u.scan({force:true});
  assert.equal(u.live(true).live,true);
  fs.appendFileSync(a,claudeRow({id:'a2',out:20})+'\n');
  assert.ok(await waitFor(()=>events.find(e=>outOf(e)===30)));
  const built=u.perf().ownersBuilds;assert.ok(u.perf().ownersHeld,'실시간 동안 주인표를 쥔다');
  u.live(false);
  put('.claude/projects/p/b.jsonl',[claudeRow({id:'a1',out:10}),claudeRow({id:'a2',out:20}),claudeRow({id:'b1',out:7})].join('\n')+'\n');
  await sleep(100);
  assert.equal(outOf(u.state()),30,'실시간이 아니면 읽지 않는다');
  assert.ok(u.perf().ownersHeld,'유휴 해제 전에는 주인표를 둔다');
  u.live(true);
  assert.ok(await waitFor(()=>events.find(e=>outOf(e)===37)),'새 응답만 더한다');
  assert.equal(u.perf().ownersBuilds,built,'재진입에서 주인표를 다시 만들지 않는다');
  u.live(false);
  assert.ok(await waitFor(()=>!u.perf().ownersHeld,3000),'유휴 해제');
  put('.claude/projects/p/c.jsonl',[claudeRow({id:'b1',out:7}),claudeRow({id:'c1',out:3})].join('\n')+'\n');
  u.live(true);
  assert.ok(await waitFor(()=>events.find(e=>outOf(e)===40)),'유휴 해제 뒤에도 사본은 한 번만');
  assert.equal(u.perf().ownersBuilds,built+1);
  assert.equal(outOf(await u.scan({force:true})),40,'다 훑어도 같은 숫자');
  await u.setEnabled(false);assert.equal(u.perf().ownersHeld,false);
});

test('ai-tokens: nativeScanFiles 훅은 기본 null이고 주어도 지금의 JS 경로 숫자는 같다',async t=>{
  const {home,root,put}=fakeHome(t);
  put('.claude/projects/p/a.jsonl',[claudeRow({id:'a1',out:10}),claudeRow({id:'a1',out:15}),claudeRow({id:'a2',out:1})].join('\n')+'\n');
  let called=0;const u=createTokenUsage({root,home,env:{},nativeScanFiles:()=>{called++;return null;}});t.after(()=>u.dispose());
  await u.setEnabled(true);assert.equal(outOf(await u.scan({force:true})),16);assert.equal(called,0);
});

/* ---------- main.cjs ---------- */
test('main.cjs: 대형 기능 모듈은 맨 위에서 곧바로 require하지 않고, 부를 때 require한다',()=>{
  const main=fs.readFileSync(path.join(DESKTOP,'src','main.cjs'),'utf8').replace(/\r\n/g,'\n');
  const lazy=['solio-byok-app','solio-byok-providers','ai-subscriptions','site-visits','site-visit-outcomes','solio-backup','workbackup-view','space-view','workflow-board','workflow-board-view','pc-profile','card-reconciliation-service','estimate-window','calm-window','chatgpt-connection','office-task-runtime','office-market-demand-reader','solio-bizplan','solio-feedback','solio-design-catalog','solio-community','quote-mailto','product-preview','diagnostics-clipboard'];
  const eager=main.split('\n').filter(line=>/^const\s+(?:\{[^}]*\}|[A-Za-z0-9_$]+)\s*=\s*require\(\s*['"]\.\/[^'"]+['"]\s*\)/.test(line));
  for(const name of lazy){
    assert.ok(!eager.some(line=>line.includes("require('./"+name+".cjs')")),name+'는 맨 위 즉시 require가 아니어야 한다');
    assert.ok(main.includes("require('./"+name+".cjs')"),name+'의 require 문자열은 남는다');
  }
  assert.ok(eager.length<=70,'맨 위 즉시 require 수: '+eager.length);
  for(const name of ['createCalmWindow','createWorkbackupDoor','createWorkflowBoard','createWorkflowBoardDoor','createTaskRuntime','officeTasksEnabled','createMarketDemandReader'])assert.match(main,new RegExp('const (?:[^;\\n]*,)?'+name+'=\\(\\.\\.\\.args\\)=>require\\('));
  assert.match(main,/window\.on\('focus',\(\)=>\{connectionRecovery\?\.recoverIfGone\?\.\(\);scheduleFocusClientsCheck\(\);\}\);/);
  assert.match(main,/const FOCUS_CLIENTS_COOLDOWN_MS=10000;/);
  assert.match(main,/createNativeContent\(\{appRoot:app\.getAppPath\(\),packaged\}\)/);
});

test('main.cjs: 지연 감싸개는 처음 부를 때만 모듈을 읽고, 인자와 돌려준 값을 그대로 넘긴다',()=>{
  const main=fs.readFileSync(path.join(DESKTOP,'src','main.cjs'),'utf8').replace(/\r\n/g,'\n');
  const line=main.split('\n').find(value=>value.startsWith('const officeTasksEnabled='));
  const loaded=[],vm=require('node:vm'),context={require:id=>{loaded.push(id);return {enabled:(...args)=>args.length===2,createTaskRuntime:(...args)=>({made:args})};}};
  vm.createContext(context);vm.runInContext(line+';globalThis.officeTasksEnabled=officeTasksEnabled;globalThis.createTaskRuntime=createTaskRuntime;',context);
  assert.deepEqual(loaded,[],'정의만으로는 읽지 않는다');
  assert.deepEqual(context.createTaskRuntime(1,'b'),{made:[1,'b']});assert.equal(context.officeTasksEnabled('a','b'),true);
  assert.deepEqual(loaded,['./office-task-runtime.cjs','./office-task-runtime.cjs']);
});

test('main.cjs: 창 포커스 쿨다운은 진행 중 중복 호출을 막고 트레일링 1회·실패·시계 역행·창 닫힘을 안전하게 다룬다(GA6/CA3/CA5)',async()=>{
  const main=fs.readFileSync(path.join(DESKTOP,'src','main.cjs'),'utf8').replace(/\r\n/g,'\n');
  const lines=main.split('\n');
  const start=lines.findIndex(v=>v.includes('let focusClientsTimer=null,focusClientsPending=false,focusClientsInFlight=false;'));
  const end=lines.findIndex((v,i)=>i>start&&v.includes("window.on('focus',()=>{connectionRecovery"));
  assert.ok(start>=0&&end>start,'포커스 쿨다운 블록을 찾는다');
  const snippet=lines.slice(start,end+1).join('\n');

  const handlers={},sent=[],recovered=[],timers=[];
  let clients=0,clock=1_000_000,failNext=false,destroyed=false,holdResolve=null;
  const vm=require('node:vm');
  const context={
    window:{on:(name,fn)=>{handlers[name]=fn;},isDestroyed:()=>destroyed},
    connectionRecovery:{recoverIfGone:()=>recovered.push(1)},
    installations:{getClients:async()=>{
      clients++;
      if(holdResolve){await new Promise(r=>{const done=holdResolve;holdResolve=null;done(r);});}
      if(failNext){failNext=false;throw Error('boom');}
      return ['c'+clients];
    }},
    send:(...args)=>sent.push(args),
    Date:{now:()=>clock},
    setTimeout:(fn,ms)=>{const t={fn,ms,cleared:false,unref(){}};timers.push(t);return t;},
    clearTimeout:t=>{if(t)t.cleared=true;},
    lastFocusClientsCheckAt:0,
    FOCUS_CLIENTS_COOLDOWN_MS:10000,
  };
  vm.createContext(context);
  vm.runInContext(snippet,context);
  const flush=()=>new Promise(r=>setImmediate(r));

  // 1) 진행 중 겹친 포커스는 중복 getClients를 시작하지 않고 완료 뒤 트레일링 1회로 합친다(GPT A10/CA5)
  let releaseFirst;
  holdResolve=r=>{releaseFirst=r;};
  handlers.focus();
  handlers.focus();
  handlers.focus();
  assert.equal(clients,1,'진행 중 겹친 포커스가 중복 조회를 띄우지 않는다');
  releaseFirst();
  await flush();
  assert.equal(sent.length,1);
  assert.equal(timers.length,1,'진행 중 쌓인 포커스가 1회 트레일링 타이머로 예약됨');
  clock+=10000;timers[0].fn();
  await flush();
  assert.equal(clients,2);assert.equal(sent.length,2);

  // 2) 실패 시 lastFocusClientsCheckAt를 갱신하지 않아 다음 포커스가 10초 막히지 않는다(CA3)
  clock+=15000;failNext=true;
  const prevAt=context.lastFocusClientsCheckAt;
  handlers.focus();
  await flush();
  assert.equal(clients,3);assert.equal(context.lastFocusClientsCheckAt,prevAt);

  // 3) 시스템 시계가 뒤로 가면(elapsed < 0) 쿨다운에 갇히지 않고 즉시 갱신(CA3)
  clock-=50_000;handlers.focus();
  await flush();
  assert.equal(clients,4);assert.equal(sent.length,3);

  // 4) 쿨다운 예약 중 창이 닫히면 타이머 정리 및 파괴 후 실행 안 함
  clock+=1000;handlers.focus();
  const lastTimer=timers.at(-1);
  assert.equal(lastTimer.cleared,false);
  destroyed=true;handlers.closed();
  assert.equal(lastTimer.cleared,true);
  lastTimer.fn();await flush();
  assert.equal(clients,4,'파괴된 창에서는 트레일링 콜백이 조회하지 않는다');
});
