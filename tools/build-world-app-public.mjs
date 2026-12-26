import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {publicWorldConfig} from '../experiences/synk-world-app/operating-mode.mjs';
import {renderWorldDocument,ME_TAG} from '../experiences/synk-world-app/document.mjs';
import {renderDramaInvites} from '../experiences/drama/invite/pages.mjs';
import {DIAG_RACING_WORDS,racingWordAudio} from '../experiences/synk-world-app/world-diagnostic-racing.mjs';
import {publicBank} from './build-world-writing-items.mjs';
import {LEARN_SOON} from '../experiences/synk-world-app/world-learn-soon.mjs';
import {멤버자리,자리사람,팀값} from '../experiences/drama/s1/인물표.mjs';
import {WORLD_PAGE,VISIT_ASSET} from '../experiences/synk-world-app/world-core-action.mjs';
import {열린화} from '../experiences/synk-world-app/season1-store.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
// 공용 three.js 정본(experiences/play-common/vendor)이 있으면 그것을, 없으면 홈 scene-assets 사본을 쓴다. 공개본의 /scene-assets/는 홈 사본이 그대로 실리고
// 게임들은 바이트가 같을 때만 그 공용 사본을 부르므로, 홈 사본이 있는데 정본과 1바이트라도 다르면 멈춘다(산출물이 어느 쪽을 써도 같아야 한다).
export const WORLD_THREE_FILES=['three.module.js','three.core.js','THREE-LICENSE.txt'];
export function resolveWorldThreeSource(rootDir,homeDir,name){
 const homeCopy=path.join(homeDir,'scene-assets',name),shared=path.join(rootDir,'experiences/play-common/vendor',name);
 if(!fs.existsSync(shared))return homeCopy;
 if(fs.existsSync(homeCopy)&&!fs.readFileSync(shared).equals(fs.readFileSync(homeCopy)))throw Error('Shared three.js differs from the home scene-assets copy: '+name);
 return shared;
}
// 홈 폴더(.html 제외)를 싣고, 홈 scene-assets에서 중복 사본을 걷어도 게임들이 부르는 공용 three.js는 scene-assets/에 반드시 싣는다.
// 홈 사본이 있어도 정본과 바이트를 먼저 대조한다(다르면 멈춘다).
// 12-17 까몽 퇴역: 옛 까몽 입체(home-kkamong-avatar.mjs)는 디자인 기록 스크립트(펠트대조/kkamong-shot.mjs)만 불러 쓰니 WORLD 사본에는 싣지 않는다.
const HOME_NOT_SHIPPED=new Set(['home-kkamong-avatar.mjs']);
export function stageWorldHomeThree({rootDir,homeDir,copyTreeFn,copyFileFn}){
 copyTreeFn(homeDir,'',(_source,relative)=>!relative.endsWith('.html')&&!HOME_NOT_SHIPPED.has(relative));
 for(const name of WORLD_THREE_FILES){const src=resolveWorldThreeSource(rootDir,homeDir,name);if(!fs.existsSync(path.join(homeDir,'scene-assets',name)))copyFileFn(src,'scene-assets/'+name);}
}
// 마을 낮 화면(town/day-assets/)에도 같은 정본을 싣는다.
export function stageWorldTownThree({rootDir,homeDir,copyFileFn}){
 for(const name of WORLD_THREE_FILES)copyFileFn(resolveWorldThreeSource(rootDir,homeDir,name),'town/day-assets/'+name);
}
// ── 드라마 2화부터의 재생기(pilot/story/)와 지원서 조각(s1/화면조각/) ──
// 재생기 pilot.mjs에서 시작해 부르는 파일만 따라가며 싣는다. 시험, 시험 쪽, 본보기 기록, 열지 않는 조각은 아무도 부르지 않으므로 빠진다.
// 원천과 공개본은 자리가 다르다(pilot → drama, s1 → drama/s1). 그래서 주소를 공개본 자리로 바꾸고, 실을 글로 잰 꼬리표(?v=)를 단다.
// 받는 꼴은 셋이다: from '…', import('…'), new URL('…', import.meta.url). 마지막 꼴에 ${…}가 들면 그 폴더에서 이름이 맞는 파일을 모두 싣는다.
// 다른 꼴로 적은 주소, 없는 파일, 싣지 않기로 한 파일(대본, 강의 원천, 녹음 목록, 가짜 통로)을 부르면 멈춘다.
const STORY_HOMES=[['experiences/drama/pilot/','drama/'],['experiences/drama/s1/','drama/s1/'],['experiences/synk-world-app/','']];
const STORY_FOLDERS=['experiences/drama/pilot/story/','experiences/drama/s1/화면조각/'];
const STORY_NEVER=/(?:^|\/)(?:recordings-[^/]+|fake-host|본보기기록)\.mjs$|\.test\.[^/]+$|\.html$/;
const STORY_CALL=/(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\bnew URL\(\s*)(['"`])((?:\.{1,2}\/)(?:(?!\2)[^\\\n])*)\2(\s*,\s*import\.meta\.url\b)?/g;
const STORY_LOOSE=/(['"`])((?:\.{1,2}\/|story\/|s1\/)(?:(?!\1)[^\\\n])*\.(?:mjs|js|css|json|webp|png|jpg|svg|mp3|mp4|woff2?)(?:\?(?:(?!\1)[^\\\n])*)?)\1/g;
export function createStoryStage({rootDir,published=new Map(),render=text=>text}){
 const files=new Map(),open=new Set(),hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex').slice(0,12);
 const publicPath=source=>{const home=STORY_HOMES.find(([from])=>source.startsWith(from));if(!home)throw Error('Drama story address leaves the public drama folder: '+source);return home[1]+source.slice(home[0].length);};
 const from=(source,target)=>{const value=path.posix.relative(path.posix.dirname(publicPath(source)),target);return value.startsWith('.')?value:'./'+value;};
 const isStory=source=>STORY_FOLDERS.some(folder=>source.startsWith(folder));
 const comment=(text,at)=>/^\s*(?:\/\/|\/?\*)/.test(text.slice(text.lastIndexOf('\n',at-1)+1,at+1));
 function visit(source,caller){
  const target=publicPath(source);
  if(published.has(target))return published.get(target);
  if(files.has(source))return files.get(source).token;
  if(!isStory(source)||STORY_NEVER.test(source))throw Error(`Drama story must not publish ${source} (called by ${caller})`);
  if(open.has(source))throw Error(`Drama story modules call each other, so no cache token can be made: ${source} (called by ${caller})`);
  const file=path.join(rootDir,source);if(!fs.existsSync(file))throw Error(`Drama story file missing: ${source} (called by ${caller})`);
  open.add(source);
  let bytes=fs.readFileSync(file);const sourceSha256=crypto.createHash('sha256').update(bytes).digest('hex');
  if(/\.(?:mjs|css)$/.test(source))bytes=Buffer.from(place(source,render(bytes.toString('utf8'),target)));
  open.delete(source);files.set(source,{path:target,bytes,source:file,sourceSha256,token:hash(bytes)});
  return files.get(source).token;
 }
 const address=(source,value)=>{const target=path.posix.join(path.posix.dirname(source),value),token=visit(target,source);return from(source,publicPath(target))+(token?'?v='+token:'');};
 // ${…}가 든 주소: 첫 자리 앞의 폴더만 공개본 자리로 바꾸고, 그 폴더에서 이름 꼴이 맞는 파일을 모두 싣는다. 누가 쓰일지는 실행 중에 정해지므로 꼬리표는 없다.
 function folderAddress(source,value){
  const cut=value.slice(0,value.indexOf('${')).lastIndexOf('/')+1,name=value.slice(cut),folder=path.posix.join(path.posix.dirname(source),value.slice(0,cut));
  const shape=new RegExp('^'+name.split(/\$\{[^}]*\}/).map(part=>part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('[^/]+')+'$','u'),place=path.join(rootDir,folder);
  const names=fs.existsSync(place)?fs.readdirSync(place).filter(file=>shape.test(file)).sort():[];
  if(!names.length)throw Error(`Drama story file missing: ${folder}${name} (called by ${source})`);
  for(const file of names)visit(folder+file,source);
  return from(source,publicPath(folder+'x')).slice(0,-1)+name;
 }
 // 실을 글 하나의 주소를 바꾼다. pilot.mjs는 2화 파일을 부르는 주소만 본다(나머지는 1화의 규칙이 이미 바꿨다).
 function place(source,text){
  const mine=value=>isStory(source)||[...STORY_FOLDERS,'experiences/drama/s1/'].some(folder=>path.posix.join(path.posix.dirname(source),value).startsWith(folder));
  if(source.endsWith('.css'))return text.replace(/url\(\s*(['"]?)((?!data:|https?:|#)[^'")]+)\1\s*\)/g,(_,quote,value)=>`url(${quote}${address(source,value)}${quote})`);
  const done=[];
  const out=text.replace(STORY_CALL,(all,call,quote,value,meta,at)=>{
   if(comment(text,at)||/[?]v=/.test(value)||!mine(value))return all;
   const url=call.startsWith('new URL');
   if(url!==!!meta||(quote==='`'&&!url))throw Error(`Drama story address must be import, import() or new URL(…, import.meta.url): ${value} (${source})`);
   done.push(value);
   return call+quote+(quote==='`'&&value.includes('${')?folderAddress(source,value):address(source,value))+quote+(meta||'');
  });
  for(const match of text.matchAll(STORY_LOOSE))if(!comment(text,match.index)&&!done.includes(match[2])&&!/[?]v=/.test(match[2])&&(isStory(source)||/(?:^|\/)(?:story|s1)\//.test(match[2])))throw Error(`Drama story address must be import, import() or new URL(…, import.meta.url): ${match[2]} (${source})`);
  return out;
 }
 // 틀 문서가 2화 스타일을 바로 부르면 그 주소도 바꾼다.
 const placePage=(source,html)=>html.replace(/(\b(?:src|href)=")((?:\.\.\/s1|story)\/[^"?]+)(")/g,(_,before,value,after)=>before+address(source,value)+after);
 return {place,placePage,files:()=>[...files.values()]};
}
/** 강의 파일에 적힌 소리와 사진의 주소(틀 문서에서 본 media/…). 같은 것은 한 번만. */
export function lessonMedia(value,found=new Set()){
 if(typeof value==='string'){if(value.startsWith('media/'))found.add(value);}
 else if(value&&typeof value==='object')for(const item of Object.values(value))lessonMedia(item,found);
 return [...found];
}
// ── /world/ 첫 쪽의 방문 셈(장 261218-ALL-world-actions-counted) ──
// 첫 쪽(index.html)에만 공개 방문 셈 자산의 표준 module 태그 한 줄을 싣는다. 앱이 핵심 행동을 보낼 때 부르는 자산(VISIT_ASSET)과 같은 주소라 한 번만 받는다.
// 같은 문서로 짓는 desktop.html과 mobile.html은 공개 측정 목록(experiences/synk-home-v2/public/site-visit-scope.json)의 excluded에 그대로 두고 태그를 싣지 않는다.
// /world/가 아닌 자리로 짓는 판(--base-path)은 세지 않으므로 셋 모두 태그 없이 둔다. 태그와 목록이 어긋나면 공개 도구의 범위 검사가 공개를 멈춘다.
export const WORLD_VISIT_TAG=`<script type="module" src="${VISIT_ASSET}"></script>`;
export function worldEntryPages(html,basePath=WORLD_PAGE){
 if(typeof html!=='string'||html.split('</head>').length!==2||/visit-count|synk-visit-scope/i.test(html))throw Error('WORLD entry head shape changed');
 return {'index.html':basePath===WORLD_PAGE?html.replace('</head>',WORLD_VISIT_TAG+'</head>'):html,'mobile.html':html,'desktop.html':html};
}
/** 지원서 조각이 실행 중에 부르는 그림: 두 팀 멤버의 얼굴과 팀마다 기념 영상 틀 한 장. 조각 파일에서 본 주소다. */
export const applyPictures=()=>팀값.flatMap(team=>[...멤버자리.map(seat=>`./얼굴/${자리사람(team,seat).pulse}.webp`),`./틀/${team}.webp`]);
// WORLD 전용 사본은 첫 화면부터 WORLD로 표시한다. LAB의 경로 판별 스크립트가 늦거나 없어도 LAB 전용 그림을 요청하지 않는다.
export function pinTalkRallyWorldHost(html) {
  if (typeof html !== "string") throw new Error("Expected talk-rally HTML string");
  const headOpen = /^<!doctype html>(\r?\n)<html lang="ko">(\r?\n[ \t]*<head>\r?\n)/.exec(html);
  const headClose = /<\/head\s*>/i.exec(html);
  const once = (re) => html.match(re)?.length === 1;
  const validMarkers =
    once(/<html lang="ko">/g) && once(/<html(?=[\s>])/gi) && once(/<head(?=[\s>])/gi) &&
    once(/<\/head\s*>/gi) && once(/<script src="\.\/world-host\.js"><\/script>/g) && once(/<script\b[^>]*world-host\.js/gi);
  if (!headOpen || !headClose || !validMarkers || /synk-visit-scope/i.test(html)) throw new Error("Unexpected talk-rally HTML host markers");
  const headInner = html.slice(headOpen[0].length, headClose.index);
  const script = /(?:^|(?<=\n))[ \t]*<script src="\.\/world-host\.js"><\/script>[ \t]*\r?\n/.exec(headInner);
  const before = script ? headInner.slice(0, script.index) : "";
  if (!script || /<body(?=[\s>])/i.test(headInner) || before.lastIndexOf("<!--") > before.lastIndexOf("-->")) throw new Error("Invalid world-host.js line");
  // 다른 WORLD 게임과 마찬가지로 방문 측정 태그가 없는 독립 실행 페이지다.
  const scope = '<meta name="synk-visit-scope" content="excluded">' + headOpen[1];
  // LAB의 출시 안내 파일은 WORLD 묶음에 없다. 공개 중인 판처럼 해당 줄만 뺀다.
  const after = headInner.slice(script.index + script[0].length)
    .replace(/^<script src="\/assets\/launch-notice\.js" defer><\/script>\r?\n/m, '');
  return `<!doctype html>${headOpen[1]}<html lang="ko" data-host="world">${headOpen[2]}${scope}${before}${after}${html.slice(headClose.index)}`;
}
// 시험이 import할 때는 빌드 본문(CLI 인자 검사 포함)을 돌리지 않는다.
const runAsCli=(()=>{if(!process.argv[1])return false;const self=fileURLToPath(import.meta.url),entry=path.resolve(process.argv[1]);if(entry===self)return true;try{return fs.realpathSync(entry)===fs.realpathSync(self);}catch{return false;}})();
if(runAsCli){
const args=process.argv.slice(2),arg=name=>{const i=args.indexOf(name);return i<0?null:args[i+1];};
if(!arg('--config'))throw Error('Usage: build-world-app-public.mjs --config public-config.json [--out directory] [--base-path /world/] [--reuse payload-world-dir]');
for(let i=0;i<args.length;i+=2)if(!['--config','--out','--base-path','--reuse'].includes(args[i])||!args[i+1])throw Error('Invalid build argument');
const raw=JSON.parse(fs.readFileSync(path.resolve(arg('--config')),'utf8'));
const config=publicWorldConfig(raw.mode?{...raw,basePath:arg('--base-path')||raw.basePath||'/world/'}:{mode:'account',basePath:arg('--base-path')||'/world/',account:raw},'https://synk.im/world/');
if(config.mode!=='account')throw Error('Public payload requires actual SYNK ID mode');
const out=path.resolve(arg('--out')||path.join(root,'.tmp',`world-app-public-${new Date().toISOString().replace(/[:.]/g,'-')}`));
const workspaceRelative=path.relative(root,out);
if(workspaceRelative.startsWith('..')||path.isAbsolute(workspaceRelative)||!workspaceRelative.startsWith('.tmp'+path.sep))throw Error('Public build output must be an isolated .tmp directory');
if(fs.existsSync(out)&&fs.readdirSync(out).length)throw Error('Refusing to overwrite an existing public build');
fs.mkdirSync(out,{recursive:true});const payload=path.join(out,'world');fs.mkdirSync(payload);
const entries=[],sourceHashes=new Map(),sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const reuse=arg('--reuse')?path.resolve(arg('--reuse')):null;if(reuse&&!path.relative(root,reuse).startsWith('.tmp'+path.sep))throw Error('Reuse must be a workspace owned .tmp payload');
const reusedFiles=new Map(reuse?JSON.parse(fs.readFileSync(path.join(reuse,'../manifest.json'),'utf8')).files.map(file=>[file.path,file]):[]);let hardlinked=0;
const browserExtensions=new Set(['.mjs','.js','.cjs','.html','.css','.json','.svg','.png','.webp','.jpg','.jpeg','.gif','.woff','.woff2','.ttf','.mp3','.wav','.mp4','.glb','.gltf','.bin','.txt','.wasm']);
const forbiddenPart=part=>part.startsWith('.')||/^(?:qa|tests?|node_modules|coverage|captures|source-before|raw|scripts|art-source|audio-source)$/i.test(part);
const forbiddenName=name=>/^(?:server|prepare-assets|asset-sources|README|package(?:-lock)?|AGENTS|CLAUDE|config|build|verify|generate|capture)(?:[.-]|$)/i.test(name)||/\.test\./i.test(name)||/voice-check\.html$|\.candidate\.json$/i.test(name);
function write(relative,bytes,source=null){
 if(path.isAbsolute(relative)||relative.split('/').some(p=>p==='..'||forbiddenPart(p)))throw Error('Unsafe payload path: '+relative);
 const target=path.join(payload,relative);if(fs.existsSync(target))throw Error('Duplicate payload file: '+relative);fs.mkdirSync(path.dirname(target),{recursive:true});const previous=reusedFiles.get(relative),oldFile=reuse&&path.join(reuse,relative);if(previous?.sha256===sha(bytes)&&fs.existsSync(oldFile)&&sha(fs.readFileSync(oldFile))===previous.sha256){fs.linkSync(oldFile,target);hardlinked++;}else fs.writeFileSync(target,bytes);
 entries.push({path:relative,bytes:bytes.length,sha256:sha(bytes),...(source?{source:path.relative(root,source).replaceAll('\\','/'),sourceSha256:sourceHashes.get(source)}:{generated:true})});
}
function rewrite(text,relative=''){
 text=text.replaceAll('../synk-world-home/',relative.startsWith('brand-opening/')?'../':'./').replaceAll('href=\"../learning-hub/\"','href=\"'+config.account.learningUrl+'\"');
 // 옷 가게(11-05)의 끌기 부품은 WORLD 사본 안 play-common/에 싣는다 — 그 한 줄만 바꾼다(다른 모듈의 ../play-common은 묶음에 들어 있다).
 if(relative==='me2-shop.mjs'){const from="'../play-common/drag-rail.js'";if(text.split(from).length!==2)throw Error('Me2 shop drag-rail import changed');text=text.replace(from,"'./play-common/drag-rail.js'");}
 if(!relative.includes('/'))text=text.replaceAll('../brand-opening/','./brand-opening/');
 // 놓친 곳 카드는 원천에서 형제 폴더 ../entry-check/를 부른다 — 공개본에서는 그 게임 사본이 /world/entry-check/에 있다.
 // 첫날 끝 · 맞춤 앞면 다리는 원천에서 형제 폴더 ../seoul-arrival/의 얼굴 자르기 값을 부른다 — 공개본에서는 /world/seoul-arrival/에 있다.
 if(relative==='world-front-entry.mjs'){const from="from '../seoul-arrival/";if(text.split(from).length!==2)throw Error('Front entry seoul-arrival import changed');text=text.replace(from,"from './seoul-arrival/");}
 // 새솔대학교 학교 화면 다리도 같은 얼굴 자르기 값을 부른다.
 if(relative==='world-school-entry.mjs'){const from="from '../seoul-arrival/";if(text.split(from).length!==2)throw Error('School entry seoul-arrival import changed');text=text.replace(from,"from './seoul-arrival/");const drama="from '../drama/s1/";if(text.split(drama).length!==2)throw Error('School entry drama/s1 import changed');text=text.replace(drama,"from './drama/s1/");}
 // 앱 안 실전 모의 시트는 기록 꼴을 형제 폴더 ../play-common/에서 부른다 — 공개본에서는 /world/play-common/에 싣는다.
 if(relative==='world-full-mock.mjs'){const from="from '../play-common/level-full-mock.mjs'";if(text.split(from).length!==2)throw Error('Full mock level-full-mock import changed');text=text.replace(from,"from './play-common/level-full-mock.mjs'");}
 // 서울행 입구는 「내 길」 문 이름을 시즌 1 진도 기록 모듈에서 받는다(그룹 합류 설계 3-7). 모듈은 아래에서 drama/s1/에 싣는다.
 if(relative==='seoul-entry.mjs'){const from="from '../drama/s1/";if(text.split(from).length!==2)throw Error('Seoul entry drama/s1 import changed');text=text.replace(from,"from './drama/s1/");}
 // 시즌 1 저장 통로(season1-host.mjs)도 진도 기록과 팀 정하기를 형제 폴더에서 부른다. 부르는 모듈이 늘 수 있어 수를 세지 않고 모두 바꾼다.
 // 바꾼 주소가 공개본 안에 있는지는 빌드 끝의 주소 확인이 본다(없거나 바뀌지 않고 남으면 빌드가 실패한다).
 if(relative==='season1-host.mjs')text=text.replaceAll("from '../drama/s1/","from './drama/s1/");
 // 내 4급 호스트는 원천에서 형제 폴더 school-front/의 날짜 셈과 설정 읽기를 부른다 — 공개본에서는 학교 화면 사본이 /world/school/에 있다.
 if(relative==='keep4/keep4-host.mjs')text=text.replaceAll("from '../../school-front/","from '../school/");
 if(relative==='school/dev-host.mjs'){const from="from '../synk-world-app/keep4/";if(text.split(from).length!==3)throw Error('School dev-host keep4 import changed');text=text.replaceAll(from,"from '../keep4/");}
 if(relative==='world-missed-spot.mjs'){const from="from '../entry-check/";if(text.split(from).length!==4)throw Error('Missed-spot entry-check imports changed');text=text.replaceAll(from,"from './entry-check/");}
 // All mounted standalone games/assets live beneath this public WORLD path.
 text=text.replace(/(["'`])\/(scene-assets|[a-zA-Z0-9_-]+\.mjs|engine|korean-runner|korean-rhythm|hangul-stage|brand-opening|world-town-client\.mjs)(?=[/"'`])/g,(_,quote,folder)=>quote+config.basePath+folder);
 return text;
}
// Keep production records in the source tree; public copies contain runtime data only.
function publicAsset(relative,bytes){
 if(relative==='topik-items/holdout.mjs')bytes=Buffer.from(bytes.toString('utf8').replace('./review/holdout-20261028.json','./holdout.json'));
 if(relative==='korean-rhythm/supplemental.json'){
  const data=JSON.parse(bytes.toString('utf8'));data.items=data.items.filter(row=>row.review?.status==='passed').map(({review,...row})=>({...row,review:{status:'passed'}}));bytes=Buffer.from(JSON.stringify(data)+'\n');
 }
 if(relative==='hangul-stage/assets/provenance.json')return null;
 // 음성 구 사본(orbloom@0.1.0, MIT)의 esbuild 원천 경로 주석(이 PC 임시 폴더 경로)은 공개본에서 뺀다 — 코드와 MIT 고지는 그대로.
 if(relative==='drama/orbloom.mjs')bytes=Buffer.from(bytes.toString('utf8').replace(/^\/\/ (?:\.\.\/)+[^\r\n]*(?:\r?\n)/gm,''));
 if(/\.mp3$/i.test(relative)&&bytes.subarray(0,3).toString('ascii')==='ID3'){
  if(bytes.length<10||![3,4].includes(bytes[3])||bytes[5]!==0||[...bytes.subarray(6,10)].some(n=>n>127))throw Error('Unsupported public MP3 tag: '+relative);
  const size=(bytes[6]<<21)|(bytes[7]<<14)|(bytes[8]<<7)|bytes[9],end=10+size;
  if(end>=bytes.length)throw Error('Invalid public MP3 tag size: '+relative);
  if(/suno|\budio\b|gemini|elevenlabs|openai|edge[-_ ]?tts/i.test(bytes.subarray(10,end).toString('latin1'))){
   if(bytes[end]!==0xff||(bytes[end+1]&0xe0)!==0xe0)throw Error('Public MP3 audio frame missing: '+relative);
   bytes=bytes.subarray(end); // Byte-identical encoded audio, without its producer tag.
  }
 }
 if(relative==='songs.mjs'||relative==='hangul-stage/songs.mjs')bytes=Buffer.from(bytes.toString('utf8').replace(/^[ \t]*\/\/[^\r\n]*Suno[^\r\n]*(?:\r?\n|$)/gmu,'').replace(/\bsuno(?=\s*:)/g,'sourceId'));
 if(relative==='world-account.bundle.mjs'||relative==='brand-opening/content/life-standalone.mjs')bytes=Buffer.from(bytes.toString('utf8').replaceAll('SUNO_RECORDINGS','RECORDINGS').replaceAll('suno-tracks.mjs','recording-tracks.mjs'));
 if(relative==='korean-rhythm/core.mjs'||relative==='korean-rhythm/suno-tracks.mjs'){
  bytes=Buffer.from(bytes.toString('utf8').replaceAll('SUNO_RECORDINGS','RECORDINGS').replaceAll('./suno-tracks.mjs','./recording-tracks.mjs'));
  if(relative==='korean-rhythm/suno-tracks.mjs')relative='korean-rhythm/recording-tracks.mjs';
 }
 // Writing bank: passed items only, without review records (reviewer models, notes); contentHash stays the source hash.
 if(relative==='world-writing-items.json')bytes=Buffer.from(JSON.stringify(publicBank(JSON.parse(bytes.toString('utf8'))))+'\n');
 // Speaking bank: its clip/scene paths resolve against the bank file (world-speaking-practice.mjs asset()). In the payload brand-opening/
 // sits beside the bank (top level), as rewrite() does for top-level code; contentHash stays the source hash (it covers the source bank).
 if(relative==='world-speaking-items.json')bytes=Buffer.from(bytes.toString('utf8').replaceAll('"../brand-opening/','"./brand-opening/'));
 return {relative,bytes};
}
// Match the public site's producer-name check before declaring a build usable (synk-policy .github/site-check/check.mjs;
// the same lists as tools/공개.js 점검규칙사본, which tests/공개.test.js compares with this function).
function publicToolName(relative,bytes){
 if(/(^|\/)(vendor|node_modules)\//.test(relative)||/(^|\/)knowledge-engine\.js$/.test(relative))return null;
 if(/\.(html|js|mjs|css|json|txt|xml|md|svg|webmanifest)$/i.test(relative)){
  const text=bytes.toString('utf8').replace(/data:[^"')\s]+/g,'').replace(/[A-Za-z0-9+/=]{300,}/g,'');
  return text.match(/suno|higgsfield|nano banana|midjourney|gpt[- ]image|edge[-_ ]tts|elevenlabs|typecast|gemini-[0-9][\w.-]*tts|ko-KR-[A-Za-z]+Neural|made with (suno|udio)|gpt[- ]?이미지|지피티|codex|seedance|\bkling|demucs|타입캐스트|힉스필드|나노 ?바나나|synk-vendor|(?<![\w.-])\.tmp[\\/]|(?<![가-힣])(?:클로드|제미나이|수노|페이블|아르곤|아스트라)|\b(?:fable|argon)\b/i)?.[0]||null;
 }
 if(/\.mp3$/i.test(relative)){
  const head=bytes.subarray(0,8192).toString('latin1');
  return head.startsWith('ID3')?(head.match(/suno|\budio\b|gemini|elevenlabs|typecast|openai|edge[-_ ]?tts/i)?.[0]||null):null;
 }
 return null;
}
function copyFile(source,relative,{transform=true}={}){
 const bytes=fs.readFileSync(source);sourceHashes.set(source,sha(bytes));
 let content=bytes.toString('utf8');
 if(relative==='hangul-stage/index.html')content=content.replace('id="games"','id="games" target="_top"').replace('id="grad-games"','id="grad-games" target="_top"');
 if(relative==='hangul-stage/app.mjs')content=content.replace(/const HUB = [^;]+;/,"const HUB = !hosted ? 'https://synk.im/account/client.html?product=world&play=learning-hub' : null;");
 // 주문 폭주 초보판 입구(LAB 전용)는 WORLD 사본에서 뺀다 — 초보판 파일을 싣지 않으니 링크도 남기지 않는다.
 // 바닷가 레이스 WORLD 사본: 쓰지 않는 입구 그림 · 마스코트 img를 지운다 — 가려져 있어도 받아지므로(LAB 원본 index.html은 그대로). 결과의 몽글 칸은 src만 지운다(results.js가 찾는다).
 if(relative==='korean-racing/index.html'){for(const [shape,to] of [[/<img class="hero-shot"[^>]*>/,''],[/<img class="hero-mongle diecut"[^>]*>/,''],[/<img src="assets\/mascots\/yuzu-base\.webp"[^>]*>/,''],[/<img src="assets\/mascots\/noya-base\.webp"[^>]*>/,''],[/(id="r-mongle") src="kit\/brand\/mongle-cheer\.webp"/,'$1'],...(racingSharedThree?[[/"three":"\.\/vendor\/three\.module\.js"/,'"three":"../scene-assets/three.module.js"']]:[]),...(racingSharedAtlas?[[/src="\.\/atlas-learning\.js/,'src="../korean-runner/atlas-learning.js']]:[])]){if(!shape.test(content))throw Error('Racing index shape changed: '+shape);content=content.replace(shape,to);}content=content.replace(/href="\/play\/(?:runner|rhythm)\/"/g,'href="#"');}
 if(relative==='korean-racing/vehicles.js'&&racingSharedThree){const from="'./vendor/three.module.js'";if(content.split(from).length!==2)throw Error('Racing three.js import changed');content=content.replace(from,"'../scene-assets/three.module.js'");}
 if(relative==='order-rush/index.html'){const entry=/\r?\n[ \t]*<article class="paper beginner-entry">[\s\S]*?<\/article>/;if(!entry.test(content))throw Error('Order rush beginner entry shape changed');content=content.replace(entry,'');}
 // 주문 폭주 3D 작업대는 WORLD 홈이 이미 받은 공용 three.js(scene-assets)를 쓴다 — 두 사본의 바이트가 같을 때만(아래 orderSharedThree).
 if(relative==='order-rush/stage.mjs'&&orderSharedThree){const from="'./vendor/three.module.js'";if(content.split(from).length!==2)throw Error('Order rush three.js import changed');content=content.replace(from,"'../scene-assets/three.module.js'");}
 // 빈칸 베기 입구 · 결과의 펠트 조각 · 몽글 그림은 WORLD 사본 HTML에서 뺀다 — 앱은 그 그림을 쓰지 않으니 받지도 않는다(world-play.mjs도 같은 줄을 걷는다).
 if(relative==='blank-slice/index.html'){for(const line of [/\r?\n[ \t]*<img class="hero-pieces"[^>]*>/,/\r?\n[ \t]*<img class="hero-mongle[^>]*>/,/\r?\n[ \t]*<img class="res-mongle[^>]*>/]){if(!line.test(content))throw Error('Blank slice felt image shape changed');content=content.replace(line,'');}const hub='href="/learning-hub/"';if(content.split(hub).length!==2)throw Error('Blank slice hub link changed');content=content.replace(hub,'href="#"');}   // 「다른 게임 추천」은 LAB 허브로 가는 단추 — 앱에서는 숨는다
 // 입장 검사 입구 · 안내 · 결과의 펠트 그림과 몽글은 WORLD 사본 HTML에서 뺀다 — 앱은 쓰지 않으니(world-skin.css · app.mjs WORLD 분기) 받지도 않고 파일도 싣지 않는다(아래 copyTree).
 if(relative==='entry-check/index.html'){const felt=/(<img\b[^>]*?)\s+src="(?:assets\/felt|assets\/brand|assets\/scenes|assets\/cast|kit\/brand\/mongle)[^"]*"/g,icon=/\r?\n[ \t]*<link rel="icon" href="assets\/felt\/[^>]*>/;if(!icon.test(content)||!(content.match(felt)?.length>=10))throw Error('Entry check felt image shape changed');const hub='href="/learning-hub/"';if(content.split(hub).length!==2)throw Error('Entry check hub link changed');content=content.replace(icon,'').replace(felt,'$1').replace(hub,'href="#"');}
 // 빈칸 베기 3D 무대 · 찢기 재질도 공용 three.js를 쓴다 — 두 사본의 바이트가 같을 때만(아래 blankSharedThree).
 if((relative==='blank-slice/stage.mjs'||relative==='blank-slice/world-stage.mjs')&&blankSharedThree){const from="'./vendor/three.module.js'";if(content.split(from).length!==2)throw Error('Blank slice three.js import changed');content=content.replace(from,"'../scene-assets/three.module.js'");}
 // 말 랠리 입구 · 결과의 몽글 그림은 WORLD 사본 HTML에서 뺀다 — 가려져 있어도 받아지므로(LAB 원본 index.html은 그대로).
 if(relative==='talk-rally/index.html'){
  content=pinTalkRallyWorldHost(content);
  for(const line of [/\r?\n[ \t]*<img class="hero-mongle[^>]*>/,/\r?\n[ \t]*<img class="res-mongle[^>]*>/]){if(!line.test(content))throw Error('Talk rally mascot image shape changed');content=content.replace(line,'');}const hub='href="/learning-hub/"';if(content.split(hub).length!==2)throw Error('Talk rally hub link changed');content=content.replace(hub,'href="#"');if(rallySharedAtlas){const atlas=/src="\.\/atlas-learning\.js/;if(!atlas.test(content))throw Error('Talk rally atlas script changed');content=content.replace(atlas,'src="../blank-slice/atlas-learning.js');}}   // 「다른 게임 추천」은 LAB 허브로 가는 단추 — 앱에서는 숨는다
 // 말 랠리 3D 탁구대도 같다(아래 rallySharedThree).
 if(relative==='talk-rally/stage.mjs'&&rallySharedThree){const from="'./vendor/three.module.js'";if(content.split(from).length!==2)throw Error('Talk rally three.js import changed');content=content.replace(from,"'../scene-assets/three.module.js'");}
 const rendered=transform&&/\.(?:mjs|js|cjs|html|css)$/.test(source)?Buffer.from(rewrite(content,relative)):bytes;
 const prepared=publicAsset(relative,rendered);if(prepared)write(prepared.relative,prepared.bytes,source);
}
function copyTree(source,target='',accept=()=>true){
 for(const dirent of fs.readdirSync(source,{withFileTypes:true})){
  if(forbiddenPart(dirent.name)||forbiddenName(dirent.name))continue;
  const next=path.join(source,dirent.name),relative=target?target+'/'+dirent.name:dirent.name;
  if(dirent.isDirectory())copyTree(next,relative,accept);
  else if(dirent.isFile()&&(browserExtensions.has(path.extname(next))||relative==='assets/wardrobe-environment-v1.bin.gz')&&accept(next,relative))copyFile(next,relative);
 }
}
const home=path.join(root,'experiences/synk-world-home'),town=path.join(root,'experiences/synk-town');
// 공용 three.js 정본 선택과 바이트 대조는 위 resolveWorldThreeSource가 맡는다.
const threeSource=name=>resolveWorldThreeSource(root,home,name);
stageWorldHomeThree({rootDir:root,homeDir:home,copyTreeFn:copyTree,copyFileFn:copyFile});
const indexSource=path.join(root,'experiences/brand-opening/home.html'),indexBytes=fs.readFileSync(indexSource);sourceHashes.set(indexSource,sha(indexBytes));
const html=rewrite(renderWorldDocument(indexBytes.toString('utf8'),config));
for(const [name,page] of Object.entries(worldEntryPages(html,config.basePath)))write(name,Buffer.from(page),indexSource);
// 놓친 곳 카드(11-14): 「내 위치」 판에 셸이 끼우는 묶음 밖 모듈 — 입장 검사 원고 · 규칙을 그 게임 사본(./entry-check/)에서 읽는다(rewrite).
// 「내 위치」 2판(11-16): 판 한 장(world-position-page.mjs)도 같은 묶음 밖 모듈이다 — world-learning-ui.mjs가 정적으로 부르므로 빠지면 「내 위치」가 열리지 않는다.
for(const name of ['world-learning-followups.mjs','world-followup-items.json','world-missed-spot.mjs','world-position-page.mjs'])copyFile(path.join(root,'experiences/synk-world-app',name),name);
// Atlas 학습 입구(재설계 단계 4)와 입구가 정적으로 받는 모듈 — 짧은 연습 · 홈 세 줄 · 내 위치 · 이번 주 계획 · 시험 형식 · 돌아보기 · 「나」 칸 · 게임 코치.
// 셸은 입구를 첫 복원 뒤에 받는다(app-shell.mjs atlasEntryModule). 엔진 판(/atlas/<판>/)은 따로 공개한다(packages/atlas/tools/publish.mjs).
// 홈 세 줄(world-today.mjs)은 후보 규칙을 계정 묶음(world-account.bundle.mjs)에서 받는다.
for(const name of ['world-atlas-next.mjs','world-practice-next.mjs','world-today.mjs','world-position-next.mjs','world-diagnostic-next.mjs','world-mock-next.mjs','world-position-next-view.mjs','world-plan-next.mjs','world-lookback-next.mjs','world-me-next.mjs','world-atlas-game.mjs','world-home-games.mjs'])copyFile(path.join(root,'experiences/synk-world-app',name),name);
// 앱 셸 목록 — 30일째 문장의 학습일 답(world-month-answer.mjs, Atlas 4-4c 둘째 묶음)은 app-shell.mjs와 world-learning-ui.mjs가 정적으로 부른다.
// 앱 셸이 바로 부르는 파일은 모두 이 줄에 둔다(qa/classroom-lessons.test.mjs가 개발 서버의 목록과 함께 본다).
// 시즌 1 저장 칸(season1-store.mjs)은 life-progress.mjs가 정적으로 부르므로 빠지면 앱이 통째로 뜨지 않는다. 저장 통로(season1-host.mjs)는 app-shell.mjs가 부른다.
for(const name of ['world-bootstrap.js','world-me.js','drama-invite-route.mjs','world-month-answer.mjs','world-front-entry.mjs','world-school-entry.mjs','world-front-club.mjs','world-front-why.mjs','world-learn-soon.mjs','world-campus-cafe.mjs','world-full-mock.mjs','app-shell.mjs','world-session.mjs','app-shell.css','world-client.mjs','world-town-client.mjs','world-account.bundle.mjs','life-content.mjs','life-progress.mjs','world-core-action.mjs','season1-store.mjs','season1-host.mjs','world-learning-ui.mjs','world-learning-profile.mjs','world-learning-profile-core.mjs','tutor-selection-sync.mjs','display-language-sync.mjs','life-ui.mjs','life-followups.mjs','life-story.mjs','life-content-lang.mjs','life-ui.css','cafe-activity.mjs','cafe-ui.mjs','classroom-lessons.mjs','classroom-homework.mjs','topik4-homework.json','world-writing-practice.mjs','world-writing-check.mjs','world-writing-focus.mjs','world-writing-items.json','world-writing.css','world-reminders.mjs','world-reminder-device.mjs','world-push.mjs','world-push-sw.js','world-icon-192.png','world-speaking-practice.mjs','world-pronunciation.mjs','world-speaking.css','world-speaking-items.json','seoul-entry.mjs','seoul-watch.mjs','seoul-record.mjs','drama-lines.mjs'])copyFile(path.join(root,'experiences/synk-world-app',name),name);
// 말하기 연습(10-21 공개 판부터 app-shell이 기본으로 부른다): 3번 문항 그림 네 칸. 출처 기록(sources.json)은 내보내지 않는다.
for(const name of fs.readdirSync(path.join(root,'experiences/synk-world-app/speaking-assets')).filter(name=>/^[a-z0-9-]+\.webp$/.test(name)).sort())copyFile(path.join(root,'experiences/synk-world-app/speaking-assets',name),'speaking-assets/'+name);
// 「제2의 나」 내 사진으로 만들기(11-04 시범): app-shell이 초대한 계정에서만 동적으로 부른다. 얼굴 찾기 도구는 그때 이 기기에서만 돈다.
for(const name of ['me2-photo.mjs','me2-photo.css','me2-photo-consent.json','me2-shop.mjs','me2-shop.css','me2-shop-items.mjs','me2-shop-sound.mjs','vendor/face-api/face-api.esm.js','vendor/face-api/tiny_face_detector_model.bin','vendor/face-api/tiny_face_detector_model-weights_manifest.json','vendor/face-api/LICENSE',...fs.readdirSync(path.join(root,'experiences/synk-world-app/me2-assets')).map(file=>'me2-assets/'+file)])copyFile(path.join(root,'experiences/synk-world-app',name),name);
// 옷 가게(11-05)는 처음 열 때 부르고, 봉 끌기는 공용 부품(캐스팅북과 같은 파일)을 쓴다.
copyFile(path.join(root,'experiences/play-common/drag-rail.js'),'play-common/drag-rail.js');
// 내 4급(261214-LIFE-keep4-home): 칸과 호스트 함수, 익명 행동 보내기, 학교 화면이 함께 읽는 시험 달력.
for(const name of ['keep4/keep4-core.mjs','keep4/keep4-host.mjs'])copyFile(path.join(root,'experiences/synk-world-app',name),name);
for(const name of ['topik-calendar.mjs','topik-calendar.json'])copyFile(path.join(root,'experiences/play-common',name),'play-common/'+name);
// 앱 안 실전 모의(261217-LIFE-level-in-app-full-mock): 시트(world-full-mock.mjs)와 웹 시험장이 함께 읽는 기록 꼴과 주고받는 말. 시험장은 제 빌드에 따로 싣는다.
copyFile(path.join(root,'experiences/play-common/level-full-mock.mjs'),'play-common/level-full-mock.mjs');
copyFile(path.join(root,'experiences/synk-account/src/enrollment.mjs'),'enrollment.mjs');
// 바람길·말의 리듬이 ../social-conversion.mjs(SNS로 들어온 방문의 익명 체험 기록, synk.im에서만 동작)를 정적으로 부른다.
copyFile(path.join(root,'experiences/social-conversion.mjs'),'social-conversion.mjs');
write('world-config.json',Buffer.from(JSON.stringify(config,null,2)+'\n'));
const dayFiles=['day-app.mjs','day-style.css','day-scene.mjs','day-character.mjs','day-residents.mjs','day-environment.mjs','day-materials.mjs','day-rendering.mjs','day-district.mjs','day-light.mjs','day-mood.mjs','day-cards.mjs','day-notebook.mjs','day-stay.mjs','day-stay.css','day-ask.mjs','day-ask.css','day-meanwhile.mjs','day-meanwhile.css','day-sound.mjs','day-tea.mjs','day-tea.css','day-gather.mjs','day-gather.css','day-sfx.mjs','day-observation.mjs','walk.mjs','walk-controls.mjs','walk-packets.mjs','town-layout.mjs'];
for(const name of [...dayFiles,'day-language.mjs','dialogue.mjs','new-tea.mjs'])copyFile(path.join(town,name),'town/'+name);
// The town runtime layer (experiences/synk-town/town, vertical slice design §2-5): plain modules only — data sources, tests and tools stay out.
// W8: and its life activities (town/activities — the tea order), one folder down.
for(const folder of ['','activities'])for(const name of fs.readdirSync(path.join(town,'town',folder)).filter(name=>/^[a-z0-9-]+(?:\.gen)?\.mjs$/.test(name)).sort())copyFile(path.join(town,'town',folder,name),['town/town',folder,name].filter(Boolean).join('/'));
// assets/district holds the baked town sets. Only the whole merged town, WORLD's
// default since 10-19 (day-district.mjs WORLD_DEFAULT_DISTRICT), is published; the
// other sets are local comparisons. Its GLBs and list are kept out of Git (storage
// rule): copy them from the warehouse group town-합친판3-20261019 into an export
// before building, and the build stops if any is missing. rendering/basis is the
// Basis transcoder their KTX2 textures need.
const publishedDistrict=/^town\/assets\/district\/townwide-merged(?:-[a-z]+)?(?:-phone)?\.(?:glb|json)$/;
copyTree(path.join(town,'rendering'),'town/rendering');copyTree(path.join(town,'assets'),'town/assets',(_source,relative)=>!relative.startsWith('town/assets/district/')||publishedDistrict.test(relative));
{const manifestPath=path.join(town,'assets/district/townwide-merged.json');if(!fs.existsSync(manifestPath))throw Error('Baked town set missing: experiences/synk-town/assets/district/townwide-merged.json (copy it from the warehouse)');
 const set=JSON.parse(fs.readFileSync(manifestPath,'utf8'));for(const part of set.parts)for(const file of [part.url,part.phone].filter(Boolean))if(!entries.some(entry=>entry.path==='town/assets/district/'+file))throw Error('Baked town set file missing from the payload: '+file);}
const daySource=path.join(town,'day.html'),dayBytes=fs.readFileSync(daySource);sourceHashes.set(daySource,sha(dayBytes));
write('town/day.html',Buffer.from(rewrite(dayBytes.toString('utf8').replace('<head>',`<head><script>window.__SYNK_WORLD_TOWN__=${JSON.stringify({mode:'account',rehearsal:false,accountScoped:true,basePath:config.basePath})};</script>`).replace('<a href="./preview.html">이전 찻집 생활 시제품 열기</a>',''))),daySource);
stageWorldTownThree({rootDir:root,homeDir:home,copyFileFn:copyFile});
for(const name of ['azure-sky-v3.jpg','azure-sky-v3-mobile.jpg','terrain-normal.jpg','cliff-normal.jpg'])copyFile(path.join(home,'scene-assets/graphics-v2',name),'town/day-assets/'+name);
copyFile(path.join(home,'assets/felt-coral.webp'),'town/day-assets/felt-coral.webp');
const opening=path.join(root,'experiences/brand-opening');
 for(const name of ['content/life-standalone.mjs','content/life-ui.css'])copyFile(path.join(opening,name),'brand-opening/'+name);
 for(const name of ['world-ui.css','world-sound.mjs','world-motion.mjs','world-motion.css','world-lang.mjs','world-strings.mjs','lang-picker.mjs','opening.mjs','opening.css','home.mjs','home.css','home-scene.mjs','home-scene.css','home-town.mjs','home-town.css','home-memory.mjs','tutor-onboarding.mjs','tutor-onboarding.css','tutor-profiles.mjs','tutor-choice.mjs','game-tutor.mjs','game-tutor.css','game-tutor-lines.mjs','game-tutor-contract.mjs','game-tutor-channel.mjs','tutor-practice.mjs','tutor-practice.css','tutor-practice-core.mjs','tutor-practice-lines.mjs','tutor-review.mjs','tutor-review.css','game-tutor-support.mjs','life-tutor.mjs','life-tutor.css','life-tutor-lines.mjs','home-tutor.mjs','home-tutor-lines.mjs','home-tutor-days.mjs','home-tutor-recap.mjs','first-run.mjs','kit/josa.mjs','tutor-photos.mjs','tutor-photos-data.mjs','story-signs.mjs','play-unlocks.mjs'])copyFile(path.join(opening,name),'brand-opening/'+name);
 copyTree(path.join(opening,'assets/tutors'),'brand-opening/assets/tutors',(_source,relative)=>/\.(?:webp|wav|mp3)$/.test(relative));
 // 마스코트 사진: 자리마다 장면과 함께 구운 튜터·친구 사진(tutor-photos.mjs가 고른다)
 copyTree(path.join(opening,'assets/tutor-photos'),'brand-opening/assets/tutor-photos',(_source,relative)=>/\.webp$/.test(relative));
 // 이야기 사진 속 글자를 누르면 나는 낱말 소리(story-signs.mjs voice)
 copyTree(path.join(opening,'assets/story-voice'),'brand-opening/assets/story-voice',(_source,relative)=>/^[a-z-]+\.mp3$/.test(path.basename(relative)));
 copyTree(path.join(opening,'assets/cafe-voice'),'brand-opening/assets/cafe-voice',(_source,relative)=>/^[a-z0-9-]+\.mp3$/.test(path.basename(relative))||path.basename(relative)==='manifest.json');
 const openingSource=['world-ui.css','opening.mjs','opening.css','home.mjs','home.css','home.html'].map(name=>fs.readFileSync(path.join(opening,name),'utf8')).join('\n');
 const openingAssets=new Set([...fs.readFileSync(path.join(opening,'opening.mjs'),'utf8').matchAll(/[\"']([a-zA-Z0-9_.-]+\.(?:webp|png|jpg|mp4|wav|woff2))[\"']/g)].map(match=>match[1]));
 for(const match of openingSource.matchAll(/url\([\"']?(?:\.\/)?assets\/([^\"')]+)[\"']?\)/g))openingAssets.add(match[1]);
 for(const match of openingSource.matchAll(/[\"']assets\/([a-zA-Z0-9_./-]+\.(?:webp|png|jpg|mp4|wav|woff2))[\"']/g))openingAssets.add(match[1]);
 for(const name of fs.readdirSync(path.join(opening,'assets/home')))if(/\.(?:webp|woff2)$/.test(name)||name==='cafe-drinks-v2.png')openingAssets.add('home/'+name);
 for(const name of fs.readdirSync(path.join(opening,'assets/world-felt')))if(/^[a-z0-9-]+\.webp$/.test(name))openingAssets.add('world-felt/'+name);
 // 「놀이」 목록의 실사 인화지(11-03 주문 폭주 — 캠퍼스 판 그림은 world-felt가 아니라 world-play에 둔다).
 for(const name of fs.readdirSync(path.join(opening,'assets/world-play')))if(/^[a-z0-9-]+\.webp$/.test(name))openingAssets.add('world-play/'+name);
 // 서울행(seoul-arrival)은 글꼴과 무대 사진을 ../brand-opening/assets/에서 부른다. 12-16 첫 화면이 필름으로 바뀌어 opening.mjs가 그 사진을 더는 부르지 않아도 함께 싣는다.
 for(const name of ['index.html','app.mjs','style.css'])for(const match of fs.readFileSync(path.join(root,'experiences/seoul-arrival',name),'utf8').matchAll(/\.\.\/brand-opening\/assets\/([a-zA-Z0-9_./-]+\.(?:webp|png|jpg|mp4|wav|woff2))/g))openingAssets.add(match[1]);
// assets/tutor-photos는 위에서 폴더째 실었다(home.html 기본 계정 사진이 여기 다시 잡혀도 두 번 쓰지 않는다).
for(const name of openingAssets)if(!name.startsWith('tutor-photos/'))copyFile(path.join(opening,'assets',name),'brand-opening/assets/'+name);
for(const [game,source] of [['korean-runner',path.join(root,'experiences/korean-runner')],['korean-rhythm',path.join(root,'experiences/korean-rhythm')],['hangul-stage',path.join(root,'experiences/hangul-stage')]])copyTree(source,game,(source,relative)=>!relative.startsWith('hangul-stage/assets/voice/'));
// 주문 폭주(11-03, 캠퍼스 판 겉 — 해금 표로 「놀이」에서 연다): 게임 폴더째 싣되, 쓰지 않는 펠트 카페 원본(cafe-original.png 2.3MB)과
// LAB 전용 초보판 「처음 여는 작은 가게」(beginner* · 그 그림 폴더 셋)는 뺀다 — WORLD는 그 입구를 지운다(app.mjs WORLD 분기 · 위 copyFile).
// three.js가 홈의 scene-assets와 바이트까지 같으면 vendor/는 싣지 않고 stage.mjs가 그 공용 사본을 부른다(다르면 지금처럼 자기 사본).
const orderSharedThree=['three.module.js','three.core.js'].every(name=>fs.readFileSync(path.join(root,'experiences/order-rush/vendor',name)).equals(fs.readFileSync(threeSource(name))));
// MT 바닷가 레이스(11-04, 1인칭 자전거 판 — 해금 표로 「놀이」에서 연다): 게임 폴더째 싣되 WORLD가 쓰지 않는 것을 뺀다 — 차 모델 · 안 쓰는 하늘 원본 ·
// 입구 그림 · 마스코트(위 copyFile이 그 img를 지운다) · 운전자 펠트 · 음악 출처표. 펠트 쿠션은 LAB CSS가 가리켜 참조 검사가 찾으므로 싣되 겉은 world-skin.css가 덮어 받지 않는다. 내 위치 진단의 낱말 녹음도 이 폴더째 함께 실린다. 바위 모델(coastal-rocks-v6.glb)은 git 밖이라 내보낸 사본에 없을 수 있다 — 그때는 빌드에서 빠지고 공개본 사본이 그대로 남는다(공개 도구는 --지움 없이 지우지 않는다).
// three.js가 홈의 scene-assets와 바이트까지 같으면 주문 폭주처럼 그 공용 사본을 쓴다(GLTF · Draco 로더는 three를 importmap으로 찾으므로 자기 사본 그대로).
// Atlas 묶음도 바람길 사본과 바이트까지 같으면 그 사본을 부른다(551KB를 두 번 받지 않는다). 다르면 자기 사본. 낭독 목록 JSON · HDR 로더는 실행 중에 읽지 않아 뺀다.
const racingSharedAtlas=fs.readFileSync(path.join(root,'experiences/korean-racing/atlas-learning.js')).equals(fs.readFileSync(path.join(root,'experiences/korean-runner/atlas-learning.js')));
const racingSharedThree=['three.module.js','three.core.js'].every(name=>fs.readFileSync(path.join(root,'experiences/korean-racing/vendor',name)).equals(fs.readFileSync(threeSource(name))));
copyTree(path.join(root,'experiences','korean-racing'),'korean-racing',(source,relative)=>!(racingSharedThree&&/^korean-racing\/vendor\/three\.(?:module|core)\.js$/.test(relative))&&!/^korean-racing\/(?:site-package\/|assets\/(?:car\.glb|[^/]+\.hdr|clear-sky-[^/]+|lobby-coast[^/]*|mascots\/|felt\/driver-|music\/sources\.json|narration\/[^/]+\.json)|vendor\/(?:HDR|RGBE)Loader\.js|kit\/brand\/mongle-[^/]+)/.test(relative)&&!(racingSharedAtlas&&relative==='korean-racing/atlas-learning.js'));
copyTree(path.join(root,'experiences','order-rush'),'order-rush',(source,relative)=>relative!=='order-rush/assets/cafe-original.png'&&!/^order-rush\/(?:beginner[^/]*|assets\/(?:beginner|picnic|progress)\/.*)$/.test(relative)&&!(orderSharedThree&&relative.startsWith('order-rush/vendor/')));
// 찰칵 낱말(11-04, 새 게임): 화면 · 그림 · 소리만 싣는다. 설계 · 시험 · qa · 개발 서버는 싣지 않는다.
copyTree(path.join(root,'experiences','snap-words'),'snap-words',(source,relative)=>!/^snap-words\/(?:qa\/|.*\.test\.mjs$|.*\.md$|server\.mjs$)/.test(relative));
// 게시판 해독(11-04, 새 게임): 화면 · 사진 · 소리만 싣는다. 설계 · 시험 · qa · 개발 서버 · 검수 원본은 싣지 않는다.
copyTree(path.join(root,'experiences','board-decode'),'board-decode',(source,relative)=>!/^board-decode\/(?:qa\/|.*\.test\.mjs$|.*\.md$|server\.mjs$|review-items\.mjs$)/.test(relative));
// 빈칸 베기(11-04, 캠퍼스 판 겉 — 해금 표로 「놀이」에서 연다): 게임 폴더째 싣되, LAB 소리 시청 페이지 · 펠트 입구 그림 · 몽글 그림과 목소리는 뺀다(앱 사본은 world-host.js가 경로로 늘 WORLD 겉이라 부르지 않는다). 배경음은 위 order-rush의 곡을 함께 쓴다(world-play.mjs).
// three.js는 주문 폭주와 같이 홈의 공용 사본과 바이트까지 같으면 vendor/를 싣지 않고 공용 사본을 부른다(위 copyFile).
const blankSharedThree=['three.module.js','three.core.js'].every(name=>fs.readFileSync(path.join(root,'experiences/blank-slice/vendor',name)).equals(fs.readFileSync(threeSource(name))));
copyTree(path.join(root,'experiences','blank-slice'),'blank-slice',(source,relative)=>!/^blank-slice\/(?:sound-lab[^/]*|assets\/hero-pieces\.webp|assets\/sound\/mongle-[^/]+|kit\/brand\/mongle-[^/]+)$/.test(relative)&&!(blankSharedThree&&relative.startsWith('blank-slice/vendor/')));
// 입장 검사(11-04, 캠퍼스 판 겉 — 해금 표로 「놀이」에서 연다): 게임 폴더째 싣되, 몽글 그림 · 안내 목소리 · 펠트 그림(근무지 · 손님 · 소품) · LAB 효과음은 뺀다 — WORLD 겉은 assets/world와 world-sfx.mjs다.
copyTree(path.join(root,'experiences','entry-check'),'entry-check',(source,relative)=>!/^entry-check\/assets\/(?:voice\/nar-[^/]*|sound\/.*|scenes\/.*|cast\/.*|items\/.*|felt\/(?!slab-cream|sparkle-off|tex-blush).*|brand\/.*)$/.test(relative)&&!/^entry-check\/(?:kit\/brand\/mongle-|review\/)/.test(relative));
// 말 랠리(11-04, 캠퍼스 판 겉 — 해금 표로 「놀이」에서 연다): 게임 폴더째 싣되 LAB 전용 몽글 음성 · 안내 음성 · 펠트 벽 · 몽글 소리와 제작 원본은 뺀다 — WORLD는 assets/world만 쓴다(world-play.mjs). three.js는 공용 사본과 바이트까지 같으면 vendor/를 싣지 않는다.
const rallySharedAtlas=fs.readFileSync(path.join(root,'experiences/talk-rally/atlas-learning.js')).equals(fs.readFileSync(path.join(root,'experiences/blank-slice/atlas-learning.js')));   // 빈칸 베기 사본과 바이트까지 같으면 그 사본을 부른다(551KB를 두 번 받지 않는다)
const rallySharedThree=['three.module.js','three.core.js'].every(name=>fs.readFileSync(path.join(root,'experiences/talk-rally/vendor',name)).equals(fs.readFileSync(threeSource(name))));
// 움직여 치는 영상은 저장 규칙대로 git 밖이다(드라마 재생 사본과 같다). 있으면 목록의 지문과 대조하고, 없으면 싣지 않는다 — 게임은 표정 판으로 친다. 이 게임을 올리는 공개후보.cjs는 없으면 멈춘다.
{const list=JSON.parse(fs.readFileSync(path.join(root,'experiences/talk-rally/qa/world-clips.json'),'utf8')).clips;for(const [file,item] of Object.entries(list)){const clip=path.join(root,'experiences/talk-rally/assets/world/cast/taeo/clips',file);if(fs.existsSync(clip)&&sha(fs.readFileSync(clip))!==item.sha256)throw Error('Talk rally clip differs from its list: '+file);}}
copyTree(path.join(root,'experiences','talk-rally'),'talk-rally',(source,relative)=>!/^talk-rally\/(?:assets\/(?:voice|narration|scene)\/.*|assets\/sound\/mongle-.*|kit\/brand\/mongle-[^/]+|art-source\/.*|scripts\/.*|sound-lab\..*)$/.test(relative)&&!(rallySharedThree&&relative.startsWith('talk-rally/vendor/'))&&!(rallySharedAtlas&&relative==='talk-rally/atlas-learning.js'));
// 환승 러시(11-04): 앱 전용이라 LAB 공개 길은 없다. 시험 · 도구 · 설계와 문항 검수 원본은 싣지 않는다.
copyTree(path.join(root,'experiences','subway-rush'),'subway-rush',(source,relative)=>!/^subway-rush\/(?:qa\/|.*\.test\.mjs$|.*\.md$|review-items\.mjs$|plan-items\.mjs$)/.test(relative));
// 서울행(11-05, 새 학생 첫 실행): 화면 · 그림 · 소리만 싣는다. 설계 · 시험 · qa는 싣지 않는다.
copyTree(path.join(root,'experiences','seoul-arrival'),'seoul-arrival',(source,relative)=>!/^seoul-arrival\/(?:qa\/|.*\.test\.mjs$|.*\.md$)/.test(relative));
// 시즌 1 진도 기록 모듈(그룹 합류 설계 4절)과 그 모듈이 부르는 둘: 서울행(seoul-arrival/app.mjs의 ../drama/s1/), 서울행 입구(seoul-entry.mjs), 학교 화면 다리(world-school-entry.mjs)가 부른다.
// 대본, 명세, 시험은 싣지 않는다. 파일 이름이 한글이라 주소는 퍼센트 인코딩으로 나간다(checkReference가 풀어서 찾는다).
for(const name of ['진도기록.mjs','인물표.mjs','팀정하기.mjs'])copyFile(path.join(root,'experiences/drama/s1',name),'drama/s1/'+name);
// 첫날 끝 · 맞춤 앞면 틀(11-19 1차): 화면 원고 · 그림만 싣는다(약속 문서와 시험 · 견줌 자료는 뺀다).
copyTree(path.join(root,'experiences','world-front'),'world-front',(source,relative)=>!/^world-front\/(?:qa\/|.*\.test\.mjs$|.*\.md$|assets\/.*\.(?:txt|json)$)/.test(relative));
// 새솔대학교 학교 화면(12-04): 화면 · 그림 · 4급 문형 은행만 싣는다(약속 문서와 시험은 뺀다). dev-host.mjs는 school-host.mjs가 혼자 열릴 때 부른다.
copyTree(path.join(root,'experiences','school-front'),'school',(source,relative)=>!/^school\/(?:qa\/|.*\.test\.mjs$|.*\.md$)/.test(relative));
// 캠퍼스 카페(12-05, 싱크타운의 첫 가게): 화면 · 내용 · 글꼴만 싣는다(약속 문서와 확인 도구는 뺀다).
// 배우기가 「준비 중」인 동안(LEARN_SOON)에는 앱의 카페 문이 준비 중 안내만 띄우므로 싣지 않는다. 실으면 주소로 바로 열려 입장 조건과 준비 중을 건너뛴다.
if(!LEARN_SOON)copyTree(path.join(root,'experiences','campus-cafe'),'campus-cafe');
const inviteRoot = path.join(root, 'experiences/drama/invite');
const inviteCopy = JSON.parse(fs.readFileSync(path.join(inviteRoot, 'copy.json'), 'utf8'));
for (const [target, html] of Object.entries(renderDramaInvites(inviteCopy))) {
 write(target, Buffer.from(html));
}
copyFile(path.join(inviteRoot, 'invite.css'), 'invite/invite.css');

// 드라마 말하기 1화(11-02, 설계 experiences/drama/qa/WORLD올리기-20261102/설계.md): 화면 · 강의(world-lesson.json) · 새 길 기록(atlas-next-play.mjs와
// 게임 문 키트 kit/atlas-next.mjs — 12-05 새 엔진 한 길, 옛 엔진 묶음 atlas-learning.js는 싣지 않는다) · 재생 사본만 싣는다. 새 길 기록이 부르는 줄 기록
// 모듈은 WORLD 맨 위의 drama-lines.mjs(서울행과 같은 파일)다 — 원천의 ../../synk-world-app/ 주소를 ../로 바꾼다.
// content.mjs(시범 서버 전용 · 판정 명세)와 README · qa는 싣지 않는다. 재생 사본(media/)은 git 밖(tools/build-drama-pilot-assets.mjs가 승인 원천에서
// 만든다)이라 그 manifest.json의 sha256과 하나씩 대조해 없거나 다르면 멈춘다 — manifest 자체(원천 파일 이름)는 싣지 않는다.
// index.html에는 WORLD 표시(data-drama="world")를 단다: 게임 틀 밖에서 바로 열면 화면이 WORLD로 안내한다.
{const dramaRoot=path.join(root,'experiences/drama/pilot'),indexSource=path.join(dramaRoot,'index.html'),indexBytes=fs.readFileSync(indexSource);sourceHashes.set(indexSource,sha(indexBytes));
 const dramaHtml=indexBytes.toString('utf8');if(!dramaHtml.includes('<html lang="ko">'))throw Error('Drama index.html shape changed: <html lang="ko"> missing');
 // 캐시 토큰(?v=)은 공개본에만 단다 — 이PC 시범 서버는 쿼리 붙은 주소를 받지 않는다. 다음 공개부터는 tools/공개.js가 바뀐 파일의 토큰을 고친다.
 // pilot.mjs가 부르는 하위 모듈에도 토큰을 달고, pilot.mjs의 토큰은 그 치환이 든 공개 본문으로 잰다 — 하위 모듈만 바뀌어도 새 판을 받는다.
 const dramaToken=name=>sha(fs.readFileSync(path.join(dramaRoot,name))).slice(0,12);
 const pilotSource=path.join(dramaRoot,'pilot.mjs'),pilotBytes=fs.readFileSync(pilotSource);sourceHashes.set(pilotSource,sha(pilotBytes));
 // 새 길 기록(atlas-next-play.mjs): 키트 · 줄 기록 모듈에 토큰을 달고, pilot.mjs는 그 치환이 든 공개 본문의 토큰으로 부른다.
 const nextSource=path.join(dramaRoot,'atlas-next-play.mjs'),nextBytes=fs.readFileSync(nextSource);sourceHashes.set(nextSource,sha(nextBytes));
 const linesSource=path.join(root,'experiences/synk-world-app/drama-lines.mjs');
 let nextText=nextBytes.toString('utf8');
 for(const [from,to] of [["'./kit/atlas-next.mjs'",`'./kit/atlas-next.mjs?v=${dramaToken('kit/atlas-next.mjs')}'`],["'../../synk-world-app/drama-lines.mjs'",`'../drama-lines.mjs?v=${sha(fs.readFileSync(linesSource)).slice(0,12)}'`]]){if(nextText.split(from).length!==2)throw Error('Drama atlas-next-play.mjs import missing: '+from);nextText=nextText.replace(from,to);}
 write('drama/atlas-next-play.mjs',Buffer.from(nextText),nextSource);
 let pilotText=rewrite(pilotBytes.toString('utf8'),'drama/pilot.mjs');
 for(const name of ['strings.mjs','takes.mjs','orbloom.mjs']){const from=`'./${name}'`;if(pilotText.split(from).length!==2)throw Error('Drama pilot.mjs import missing: '+from);pilotText=pilotText.replace(from,`'./${name}?v=${dramaToken(name)}'`);}
 {const from="'./atlas-next-play.mjs'";if(pilotText.split(from).length!==2)throw Error('Drama pilot.mjs import missing: '+from);pilotText=pilotText.replace(from,`'./atlas-next-play.mjs?v=${sha(Buffer.from(nextText)).slice(0,12)}'`);}
 // 2화부터의 재생기와 지원서 조각: pilot.mjs가 부르는 것부터 따라가며 싣는다. 이미 실은 모듈은 같은 꼬리표로 불러 한 화면에 두 벌이 뜨지 않는다.
 const seasonToken=name=>sha(fs.readFileSync(path.join(root,'experiences/drama/s1',name))).slice(0,12);
 const story=createStoryStage({rootDir:root,render:rewrite,published:new Map([['drama-lines.mjs',sha(fs.readFileSync(linesSource)).slice(0,12)],['drama/atlas-next-play.mjs',sha(Buffer.from(nextText)).slice(0,12)],
  ...['strings.mjs','takes.mjs','orbloom.mjs','kit/atlas-next.mjs'].map(name=>['drama/'+name,dramaToken(name)]),...['진도기록.mjs','인물표.mjs','팀정하기.mjs'].map(name=>['drama/s1/'+name,seasonToken(name)])])});
 pilotText=story.place('experiences/drama/pilot/pilot.mjs',pilotText);
 write('drama/pilot.mjs',Buffer.from(pilotText),pilotSource);
 const tokens={'pilot.css':dramaToken('pilot.css'),'pilot.mjs':sha(Buffer.from(pilotText)).slice(0,12)};
 let dramaPage=dramaHtml.replace('<html lang="ko">','<html lang="ko" data-drama="world">');
 for(const [attr,name] of [['href','pilot.css'],['src','pilot.mjs']]){const from=`${attr}="${name}"`;if(dramaPage.split(from).length!==2)throw Error('Drama index.html reference missing: '+from);dramaPage=dramaPage.replace(from,`${attr}="${name}?v=${tokens[name]}"`);}
 dramaPage=story.placePage('experiences/drama/pilot/index.html',dramaPage);
 write('drama/index.html',Buffer.from(dramaPage),indexSource);
 for(const file of story.files()){sourceHashes.set(file.source,file.sourceSha256);write(file.path,file.bytes,file.source);}
 // 강의와 그 화의 소리, 사진은 학생에게 연 화(season1-store.mjs의 열린화)의 것만 싣는다. 짓는 중인 화는 저장소에 있어도 나가지 않는다.
 for(const name of ['pilot.css','strings.mjs','takes.mjs','orbloom.mjs','kit/atlas-next.mjs','world-lesson.json',...열린화.map(ep=>`world-lesson-${ep}.json`)])copyFile(path.join(dramaRoot,name),'drama/'+name);
 const mediaManifest=path.join(dramaRoot,'media/manifest.json');if(!fs.existsSync(mediaManifest))throw Error('Drama media missing: run node tools/build-drama-pilot-assets.mjs first');
 for(const item of JSON.parse(fs.readFileSync(mediaManifest,'utf8')).files){
  if(!/^[A-Za-z0-9_.-]+$/.test(item.file))throw Error('Invalid drama media name: '+item.file);
  const own=/^ep0([2-8])-/.exec(item.file);if(own&&!열린화.includes('s1e0'+own[1]))continue;
  const source=path.join(dramaRoot,'media',item.file);if(!fs.existsSync(source)||sha(fs.readFileSync(source))!==item.sha256)throw Error('Drama media differs from its manifest: '+item.file);
  copyFile(source,'drama/media/'+item.file);
 }}
// 내 위치 짧은 진단의 낱말 듣기: 진단이 쓰는 낱말 녹음은 위 레이싱 폴더에 함께 실린다(빠졌을 때만 여기서 싣는다). 표는 아무것도 import하지 않는
// world-diagnostic-racing.mjs에서 읽는다(진단 묶음 전체를 부르면 공개 내보내기에 없는 게임 폴더까지 따라 부른다).
for(const [id] of DIAG_RACING_WORDS){const audio=racingWordAudio(id);if(!audio.startsWith('korean-racing/'))throw Error('Diagnostic word audio must live in korean-racing: '+audio);if(!fs.existsSync(path.join(payload,audio)))copyFile(path.join(root,'experiences/korean-racing',audio.slice('korean-racing/'.length)),audio);}
// 공개 TOPIK 은행(검수 통과 문항만 — tools/build-world-topik-items.mjs가 만든 파일 그대로)과 그 듣기 문항의 소리만 싣는다(10-21 ④).
// 화면은 이 은행을 필요할 때 불러온다(world-topik-items.mjs). 초안·보류 문항의 소리는 싣지 않는다. 세트 문항은 대본(소리 파일) 하나를 함께 쓰므로 파일마다 한 번만.
copyFile(path.join(root,'experiences/synk-world-app','world-topik-items.json'),'world-topik-items.json');
copyFile(path.join(root,'experiences/topik-items','holdout.mjs'),'topik-items/holdout.mjs');
copyFile(path.join(root,'experiences/topik-items/review','holdout-20261028.json'),'topik-items/holdout.json');
{const topikAudio=new Set();
for(const row of ['world-topik-items.json','world-followup-items.json'].flatMap(file=>JSON.parse(fs.readFileSync(path.join(root,'experiences/synk-world-app',file),'utf8')).items))
 if(row?.audio?.file&&/^audio\/[a-z0-9-]+\.mp3$/.test(row.audio.file)&&!topikAudio.has(row.audio.file)){topikAudio.add(row.audio.file);copyFile(path.join(root,'experiences/topik-items',row.audio.file),`topik-items/${row.audio.file}`);}}
 // Publish only explicitly approved voice clips, and runtime-only empty fallback metadata otherwise.
 const voiceRoot=path.join(root,'experiences/hangul-stage/assets/voice');
 const readVoice=name=>{try{return JSON.parse(fs.readFileSync(path.join(voiceRoot,name),'utf8'));}catch{return null;}};
 const voice=readVoice('voices.json'),talker=readVoice('talkers.json'),approvedFiles=new Set();
 function approvedClips(value){const result={};for(const [letter,file] of Object.entries(value||{})){if(typeof file!=='string'||!/^([a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.(?:mp3|wav)$/.test(file)||file.includes('..'))throw Error('Invalid approved voice path');approvedFiles.add(file);result[letter]=file;}return result;}
 const publicVoice={approved:voice?.approved===true,clips:voice?.approved===true?approvedClips(voice.clips):{}};
 const publicTalkers={approved:talker?.approved===true,talkers:talker?.approved===true?(talker.talkers||[]).map(item=>({name:String(item.name||''),clips:approvedClips(item.clips)})):[]};
 write('hangul-stage/assets/voice/voices.json',Buffer.from(JSON.stringify(publicVoice)+'\n'));
 write('hangul-stage/assets/voice/talkers.json',Buffer.from(JSON.stringify(publicTalkers)+'\n'));
 for(const file of approvedFiles)copyFile(path.join(voiceRoot,file),'hangul-stage/assets/voice/'+file);
 const privateArtifacts=entries.filter(item=>/voice-check\.html$|\.candidate\.json$|^brand-opening\/index\.html$/.test(item.path));
 if(privateArtifacts.length)throw Error('Private authoring artifacts reached public payload');
// The three games carry their own generated collection.js; do not ship build/private common sources.
for(const engine of ['loom-motion.js','loom-life.js'])copyFile(path.join(root,'tools/lib',engine),'engine/'+engine);
const missing=[],references=[];
function checkReference(from,value){
 if(!value||value.includes('${')||/^(?:https?:|data:|blob:|#|about:|javascript:)/.test(value)||value.startsWith('/api/')||value.startsWith('api/')||value.startsWith('/auth/v1/')||value.startsWith('/try/'))return;
 if(!value.startsWith('.')&&!value.startsWith('/')&&!/\.[a-z0-9]+(?:[?#]|$)/i.test(value))return;
 const pathname=new URL(value,new URL(config.basePath+from,'https://synk.im')).pathname;
 // Atlas engine entry (redesign §9): editions move by one line in the entry, so products call only /atlas/loader.js or /atlas/loader.mjs,
 // written absolutely and without ?v= or #. It is not part of this payload; edition folders (/atlas/<edition>/…) stay blocked below.
 if(/^\/atlas\/loader\.m?js$/.test(pathname)){if(!/^\/atlas\/loader\.m?js$/.test(value))missing.push({from,reference:value,reason:'atlas-entry-form'});return;}
 if(!pathname.startsWith(config.basePath)){missing.push({from,reference:value,reason:'outside-world'});return;}
 let rel=decodeURIComponent(pathname.slice(config.basePath.length));if(rel.endsWith('/'))rel+='index.html';
 references.push({from,reference:value,path:rel});if(!fs.existsSync(path.join(payload,rel)))missing.push({from,reference:value,path:rel,reason:'missing'});
}
for(const entry of entries){
 if(!/\.(?:html|mjs|js|css)$/.test(entry.path))continue;
 let text=fs.readFileSync(path.join(payload,entry.path),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
 // 첫 쪽의 방문 셈 태그(worldEntryPages)는 홈페이지가 싣는 사이트 공용 자산을 부르고 이 묶음에 들지 않는다. 그 한 줄만 글자 그대로 걷어 내고 나머지 참조를 본다.
 // 태그가 한 글자라도 다르면 걷히지 않아 「WORLD 밖」으로 걸린다. checkReference는 떼어 돌리는 시험이 있어 바깥 이름을 두지 않는다.
 if(entry.path==='index.html')text=text.replace(WORLD_VISIT_TAG,'');
 // SYNK 앱들이 함께 쓰는 상자(play-common/me)도 synk.im에 따로 올린 파일이라 같은 까닭으로 걷는다.
 if(/^(?:index|mobile|desktop)\.html$/.test(entry.path))text=text.replace(ME_TAG,'');
 const patterns=entry.path.endsWith('.html')?[/\b(?:src|href)\s*=\s*["']([^"']+)["']/g]:entry.path.endsWith('.css')?[/url\(\s*["']?([^"')]+)["']?\s*\)/g]:[/\b(?:from|import)\s*["']([^"']+)["']/g,/import\(\s*["']([^"']+)["']\s*\)/g,/new URL\(\s*["']([^"']+)["']/g];
 for(const pattern of patterns)for(const match of text.matchAll(pattern))checkReference(entry.path,match[1]);
}
// 강의 파일에 적힌 소리와 사진(틀 문서에서 본 주소), 지원서 조각이 실행 중에 고르는 그림도 공개본 안에 있어야 한다. 위 확인은 글에 그대로 적힌 주소만 본다.
for(const entry of entries)if(/^drama\/world-lesson[^/]*\.json$/.test(entry.path))for(const value of lessonMedia(JSON.parse(fs.readFileSync(path.join(payload,entry.path),'utf8'))))checkReference('drama/index.html',value);
const applyPiece='drama/s1/화면조각/지원서.mjs';if(entries.some(entry=>entry.path===applyPiece))for(const value of applyPictures())checkReference(applyPiece,value);
const sourceChanges=[];for(const [source,hash] of sourceHashes)if(sha(fs.readFileSync(source))!==hash)sourceChanges.push(path.relative(root,source));
const publicToolNames=[];for(const entry of entries){const match=publicToolName(entry.path,fs.readFileSync(path.join(payload,entry.path)));if(match)publicToolNames.push({path:entry.path,match});}
const manifest={version:1,createdAt:new Date().toISOString(),mode:'account',basePath:config.basePath,output:out,payload,entry:config.basePath,configSource:path.resolve(arg('--config')),files:entries.sort((a,b)=>a.path.localeCompare(b.path)),hardlinked,reusedPayload:reuse,publicVoice:{approved:publicVoice.approved,clips:approvedFiles.size},privateArtifacts,oldPayloadUnchanged:reuse?[...reusedFiles].every(([relative,file])=>sha(fs.readFileSync(path.join(reuse,relative)))===file.sha256):null,totalBytes:entries.reduce((sum,e)=>sum+e.bytes,0),referenceCount:references.length,missing,sourceChanges,
 publicToolNames,scope:{published:false,operatingDatabaseWritten:false,localServerIncluded:false,syntheticSessionsIncluded:false},ok:missing.length===0&&sourceChanges.length===0&&publicToolNames.length===0&&(!reuse||[...reusedFiles].every(([relative,file])=>sha(fs.readFileSync(path.join(reuse,relative)))===file.sha256))};
fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({ok:manifest.ok,output:out,payload,files:entries.length,totalBytes:manifest.totalBytes,missing,sourceChanges,publicToolNames,hardlinked,privateArtifacts,oldPayloadUnchanged:manifest.oldPayloadUnchanged}));
if(!manifest.ok)process.exitCode=1;
}
