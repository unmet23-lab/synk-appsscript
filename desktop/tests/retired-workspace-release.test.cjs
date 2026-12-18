'use strict';
// 4단계 구현 설계 14.1과 결정 12-18: 따로 설치하는 Workspace 앱(messenger)을 11-23에, WORLD 앱(world, 화면 이름 SYNK LEVEL)을 12-18에 거둔 뒤의 플랫폼 판.
// 바탕 설치본에 두 앱의 설치 파일이 있어도 싣지 않고, 실행 정보의 판 목록에서 두 앱의 줄을 모두 뺀다. 그래서 플랫폼 설치본에는 하위 앱 설치 파일이 없다.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {selectBundledChildren,BUNDLED_CHILDREN,RETIRED_CHILDREN}=require('../tools/build-platform-release.cjs');
const {INSTALLABLE_CLIENTS}=require('../src/catalog.cjs');
const {createInstallations}=require('../src/installations.cjs');

const pin=(id,version,installer)=>({id,version,mode:'development',platform:'win32',arch:'x64',executableSHA256:'a'.repeat(64),asarSHA256:'b'.repeat(64),...(installer?{installer:{relativePath:id+'.exe',bytes:1,sha256:'c'.repeat(64)}}:{})});
// 0.5.6 설치본의 판 목록과 같은 꼴(WORLD · Workspace 0.4.69에 설치 파일, 그 앞 판은 승인만)
const baseline=()=>[pin('world','0.4.69',true),pin('messenger','0.4.69',true),pin('world','0.4.48'),pin('messenger','0.4.48'),pin('world','0.4.11'),pin('messenger','0.4.11'),pin('world','0.4.1'),pin('world','0.4.0'),pin('messenger','0.4.0'),pin('world','0.4.2')];

test('the platform ships no child installer: Workspace (11-23) and WORLD (12-18) are both retired',()=>{
  assert.deepEqual([...BUNDLED_CHILDREN],[]);assert.deepEqual([...RETIRED_CHILDREN],['messenger','world']);
  // 앱 쪽 목록은 설치 기계와 그 시험이 쓰는 실제 하위 앱으로 world를 남긴다. 판 목록에 world 줄이 없으니 플랫폼은 띄울 판이 없다(아래 시험)
  assert.deepEqual([...INSTALLABLE_CLIENTS],['world']);
});

test('a baseline that still bundles WORLD and Workspace ships no child installer and keeps no row of either',()=>{
  const input=baseline(),copy=JSON.parse(JSON.stringify(input));
  const {children,releases}=selectBundledChildren(input);
  assert.deepEqual(children,[]);
  assert.deepEqual(releases,[],'no WORLD or Workspace installer or approval stays in runtime.json');
  assert.deepEqual(input,copy,'the baseline list is not changed in place');
});

test('baselines with fewer or no child installers still build; an unknown or doubled child installer stops the build',()=>{
  for(const ok of [[pin('world','0.5.0',true),pin('world','0.4.69')],[pin('messenger','0.4.69',true)],[pin('world','0.4.0')],[]]){
    const {children,releases}=selectBundledChildren(ok);assert.deepEqual(children,[],JSON.stringify(ok));assert.deepEqual(releases,[],JSON.stringify(ok));
  }
  for(const bad of [[pin('world','0.4.69',true),pin('pulse','0.1.0',true)],[pin('world','0.4.69',true),pin('world','0.4.70',true)],undefined])
    assert.throws(()=>selectBundledChildren(bad),/Unexpected child installers in the baseline|Baseline releases missing/,JSON.stringify(bad));
});

test('with no WORLD row in runtime.json an installed WORLD child is never trusted, prepared or launched',async()=>{
  const spawned=[],looked=[];
  const service=createInstallations({clientId:'platform',mode:'development',platform:'win32',arch:'x64',programRoot:'C:/Programs',releases:selectBundledChildren(baseline()).releases,
    spawn:file=>{spawned.push(file);throw Error('NO_PROCESS_ALLOWED');},realpath:async file=>{looked.push(file);return file;},readFile:async file=>{looked.push(file);throw Error('NO_READ');}});
  const row=(await service.getClients()).find(item=>item.id==='world');
  assert.equal(row.status,'unavailable');assert.equal(row.reason,'RELEASE_UNAVAILABLE');assert.equal(row.canLaunch,false);assert.equal(row.version,undefined);
  assert.deepEqual(await service.launch('world'),{ok:false,code:'RELEASE_UNAVAILABLE'});
  assert.deepEqual(await service.probe('world'),{id:'world',installed:false,reason:'RELEASE_UNAVAILABLE'});
  assert.deepEqual(spawned,[]);assert.deepEqual(looked,[],'the installed folder is not even inspected');
});

test('the build uses the selection for the copy and the legacy pins, and keeps no child signing exception',()=>{
  const source=fs.readFileSync(path.join(__dirname,'..','tools','build-platform-release.cjs'),'utf8');
  assert.match(source,/\(\{children,releases:runtime\.releases\}=selectBundledChildren\(runtime\.releases\)\);/);
  // 공개 release-input의 additionalLegacyPins에는 Workspace 0.4.0 승인이 남아 있다. 받되 싣지 않는다(WORLD 승인도 같다)
  assert.match(source,/assert\(!legacy\.installer&&\[\.\.\.BUNDLED_CHILDREN,\.\.\.RETIRED_CHILDREN\]\.includes\(legacy\.id\)/);
  assert.match(source,/if\(RETIRED_CHILDREN\.includes\(legacy\.id\)\|\|legacy\.platform!==platform\|\|legacy\.arch!==arch\)continue;/);
  assert.match(source,/signIgnore:\[\]/);assert.doesNotMatch(source,/clients\/world/);
  assert.doesNotMatch(source,/'messenger'\]\.includes|children\.some\(row=>row\.id==='messenger'\)/);
  assert.match(fs.readFileSync(path.join(__dirname,'..','tools','mac-icon-native-qa.cjs'),'utf8'),/for\(const client of \['platform'\]\)\{/);
});
