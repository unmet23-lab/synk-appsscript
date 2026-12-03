// Atlas 재설계 단계 4 관문 2 — 스위치(기능 atlasNext)가 꺼진 공개 동작은 지금과 같다(단계4_계획 §0 · §6 · §11, Fable 설계 P2-5 ①).
// 꺼진 판: 새 길 입구(world-atlas-next.mjs · /atlas/)를 부르지 않고, IndexedDB를 열지 않고, 짧은 연습은 지금 판 코치로 돈다.
// 지금 판 연습 모듈(world-reading-practice.mjs)은 전환 뒤 지우기(4-9)까지 바이트 그대로다 — 새 길은 옆 모듈(world-practice-next.mjs)에 짓는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {createWorldEducation} from '../world-learning-ui.mjs';
import {worldPosition} from '../world-position-kit.mjs';
import {worldLearning} from '../world-learning-map.mjs';
import {sourceStatements} from '../../../tests/lib/source-statements.cjs';

const read=file=>fs.readFileSync(new URL(`../${file}`,import.meta.url),'utf8');
const acorn=createRequire(import.meta.url)('acorn');
const parse=source=>acorn.parse(source,{ecmaVersion:'latest',sourceType:'module'});
const BANK=JSON.parse(read('world-topik-items.json'));
worldPosition.topik.use(BANK);
const KEY='synk.atlas.learning.v1.device';
// 단계 4-1 시작 때의 지금 판 연습 모듈(945ce3714b). 이 값이 바뀌면 꺼진 판의 동작이 바뀐 것이다 — 고칠 일은 새 길 모듈에 한다.
// 줄끝은 LF로 맞춰 잰다(윈도우 작업본은 CRLF로 풀린다).
const PRACTICE_SHA256='7467d775500e51949ac5400769b148b54904682e847e39bcf065d5d842571fd3';

test('셸은 기능이 켜졌을 때만 새 길 입구를 동적으로 부르고, 첫 화면 모듈은 새 길을 정적으로 부르지 않는다',()=>{
 const shell=read('app-shell.mjs');
 assert.match(shell,/const atlasNextOn=connection\.features\?\.atlasNext===true;/);
 // 기능이 꺼지면 null — 켜졌을 때만 주인 수명(keep)에 걸어 둔 새 길 입구를 넘긴다(주인이 바뀌면 닫힌다, 화면 검수 카본 A6).
 // 4-2(§19-1 ⑤ M7): 입구는 생활 화면보다 먼저 서고, 생활 판정(lifeDue)도 입구가 있을 때만 — 꺼진 판은 판정을 넣지 않아 지금 판 그대로다.
 // 손님 깃발(atlasNextGuest)이 꺼져 있으면 손님 주인은 atlasNext가 켜져도 입구가 없다(null — 아래 꺼진 판의 짧은 연습과 같은 길: 새 길 모듈 ·
 // IndexedDB 0건, Fable 5.2 끝 판 둘째 F1).
 assert.match(shell,/const atlasNextGuestOn=atlasNextOn&&connection\.features\?\.atlasNextGuest===true;/);
 // 입구를 줄지는 셸 atlasEntryFor 하나가 정한다. 깃발 문이 먼저이고, 손님은 손님 깃발, 계정은 이 기기가 켜짐 답을 받았거나(스위치 표 on · 새 길
 // 표지 went) 주소가 청할 때만이다(설계 주인 12-03 04시 30분 — 깃발을 실은 공개에서도 목록 밖 계정은 입구를 받지 않는다). 갈래는
 // atlas-next-front-switch.test.mjs와 atlas-next-life-shell.test.mjs가 돈다.
 assert.match(shell,/const atlasNext=atlasEntryFor\(owner\)\?keep\('atlasNext',lazyAtlasNext\(owner\)\):null;/);
 assert.match(shell,/const atlasEntryFor=owner=>\{\r?\n if\(!atlasNextOn\)return false;\r?\n if\(owner==='guest'\)return atlasNextGuestOn;/);
 assert.match(shell,/const lifeDue=atlasNext&&progress&&/);
 // 생활 화면은 시도마다 그때의 판으로 기록부를 고른다 — 셸이 감시의 판(엔진 · 확인 중 · 지금 판)을 넘긴다(GPT · 카본 합친 끝 판 GB2 · B1).
 assert.match(shell,/const lifeNext=lifeDue\?\{[^}]*state:\(\)=>lifeDue\.state\(\)\}/);
 assert.match(shell,/\n  atlasNext,\r?\n/,'학습 화면에도 같은 입구');
 assert.equal(shell.match(/import\(['"]\.\/world-atlas-next\.mjs['"]\)/g)?.length,1,'새 길 입구를 부르는 곳은 lazyAtlasNext 하나');
 for(const file of ['app-shell.mjs','world-learning-ui.mjs','world-position-ui.mjs','world-reading-practice.mjs','operating-mode.mjs'])
  assert.doesNotMatch(read(file),/^import[^;]*(world-atlas-next|world-practice-next|world-today|world-position-next|world-diagnostic-next|world-mock-next|world-home-games|\/atlas\/)/m,`${file}이 새 길을 정적으로 부르지 않는다`);
});

// 셸은 node에서 못 올려 글이 유일한 지킴이다 — 4-2가 더한 줄 가운데 꺼진 판 갈래의 식을 잡는다(새 길 쪽에 조건이 한 겹 더 붙어도 견디게).
// Fable 5.2 합친 끝 판 F6 (나)(atlas-redesign-stage4-acct-life-final-20261113 — 검수자 변형 shell-next-always · shell-plan-due · shell-reminder-*).
test('꺼진 판의 셸 배선 — 생활 화면의 next · 홈 계획의 due는 입구가 있을 때만 넘기고, 알림 입력은 판정이 없으면 진도의 dueAt 그대로다(Fable 5.2 합친 끝 판 F6 (나))',()=>{
 const shell=read('app-shell.mjs'),line=head=>shell.split(/\r?\n/).filter(text=>text.includes(head));
 // 생활 화면: 판 겉 입구(next)는 lifeNext가 있을 때만 — 꺼진 판은 { coach · prepare · life } 그대로(4-2 앞).
 assert.match(shell,/learning:\{coach:[^\n]*?life:worldLearning\.life,\.\.\.\(lifeNext\b[^?\n]*\?\{next:lifeNext\b[^}\n]*\}:\{\}\)\}/);
 // 홈 계획: 판정(due)은 lifeDue가 있을 때만 — 꺼진 판은 진도의 간격으로 고른다. due를 넘기는 자리는 그 하나다.
 const plan=line('const createPlan=options=>');
 assert.equal(plan.length,1);
 assert.match(plan[0],/\.\.\.\(lifeDue\b[^?]*\?\{due:[^]*\}:\{\}\)\}\);\s*$/);
 assert.equal(plan[0].match(/\bdue:/g)?.length,1,'due를 넘기는 자리는 lifeDue 갈래 하나');
 // 알림 입력: 판정이 없으면(judged null — 입구가 없어 lifeDue도 없다) 복습 기록의 dueAt 그대로, 돌아올 것은 그 dueAt이 있는가.
 assert.match(shell,/const judged=[^,\n]*?life\.lifeDue\?\.judge\((?:[^()\n]|\([^()\n]*\))*\)\?\?null,records=Object\.values\(snapshot\.reviews\|\|\{\}\);/);
 assert.match(shell,/const reviews=judged\?[^\n]*:records\.map\(review=>review\?\.dueAt\)\.filter\(Number\.isFinite\);/);
 assert.match(shell,/hasReturn:\(judged\?[^\n]*?:reviews\.length>0\)\|\|/);
});

// 셸의 알림 입력(reminderInputs) 원문을 떼어 돌린다(tests/lib/source-statements.cjs — 셸은 node에서 못 올린다). 바깥 이름은 life · studyTimes 둘이다.
let reminderSource=null;
const reminderInputs=(life,studyTimes=()=>['공부한 시각'])=>new Function('life','studyTimes',`'use strict';${reminderSource??=sourceStatements(read('app-shell.mjs')).function('reminderInputs')}\nreturn reminderInputs;`)(life,studyTimes)();

test('꺼진 판의 알림 입력(셸 원문) — 판정 없이 진도의 dueAt 그대로 · 돌아올 것은 그 dueAt이나 시험 날짜가 있는가(Fable 5.2 합친 끝 판 F6 (나))',()=>{
 const at=Date.UTC(2026,10,13,3,0,0);
 const reviews={'r-1':{id:'r-1',dueAt:at+60000},'r-2':{id:'r-2',dueAt:at-86400000},'r-3':{id:'r-3',dueAt:null},'r-4':{id:'r-4',dueAt:at+3*86400000}};
 const exam={metrics:()=>({plan:{examPlan:{exam:{date:'2027-01-17'},goals:[]}}})};
 // 꺼진 판의 세션은 lifeDue 자리가 비어 있다(world-session part() → null). 넣은 판정이 아예 없는 꼴(undefined)도 같다.
 for(const lifeDue of [null,undefined]){
  const life=(snapshot,education=null)=>({progress:{exportSnapshot:()=>snapshot},education,lifeDue});
  // 꺼진 판에는 새 길 판정이 없어 「확인 중」이 아니다 — reviewsPending은 거짓이다(2단 요약이 복습 때 칸을 싣는다, 4-8 §24-2).
  assert.deepEqual(reminderInputs(life({reviews,hangul:{answer:'reads'}})),{reviews:[at+60000,at-86400000,at+3*86400000],reviewsPending:false,exam:null,examPlan:null,studyTimes:['공부한 시각'],hangulStage:false,hasReturn:true},'복습 기록의 dueAt 그대로(차례 · 지난 것 포함, 수가 아닌 것만 뺀다)');
  assert.deepEqual(reminderInputs(life({reviews:{},hangul:{answer:'new'}})),{reviews:[],reviewsPending:false,exam:null,examPlan:null,studyTimes:['공부한 시각'],hangulStage:true,hasReturn:false},'복습도 시험도 없으면 돌아올 것이 없다');
  assert.equal(reminderInputs(life({reviews:{'r-3':reviews['r-3']}})).hasReturn,false,'꺼진 판에서 돌아올 것은 때(dueAt)가 있는 복습이다');
  const withExam=reminderInputs(life({reviews:{}},exam));
  assert.deepEqual([withExam.reviews,withExam.exam,withExam.hasReturn],[[],{date:'2027-01-17'},true],'시험 날짜(YYYY-MM-DD)만 있어도 돌아올 것이 있다');
  assert.equal(reminderInputs(life({reviews:{}},{metrics:()=>({plan:{examPlan:{exam:{date:'2027-01'}}}})})).hasReturn,false,'달만 아는 시험은 돌아올 것이 아니다');
  assert.equal(reminderInputs({progress:null,education:null,lifeDue}),null,'진도가 없으면 알림 입력도 없다');
 }
});

// 꺼진 판이 정적으로 받는 모듈(첫 화면 · 계정 묶음 · 생활 단독 묶음에 실리는 것)은 새 길 입구 · 판 · 엔진을 부르지 않는다. import 글은 파서로 읽는다
// (한 줄에 이어 붙인 import도 잡는다). 묶음에 실리는 모듈의 동적 import는 묶음에 같이 실리므로(esbuild는 쪼개지 않고 싣는다) 그것도 본다.
// 새 길 표지: 입구(world-atlas-next) · 연습 판(world-practice-next) · 홈 세 줄(world-today — 4-3, 설계 주인 11-15) · 내 위치 새 판(world-position-next ·
// world-position-next-view · world-diagnostic-next — 4-4a) · 시험 형식 새 판(world-mock-next — 4-4d) · 홈 게임 목록(world-home-games — 4-6e-1) · 엔진(/atlas/… —
// 서버가 내는 절대 주소 · packages/atlas 원천).
// 지금 판 엔진(저장소의 atlas/ — ../../atlas/game-browser.js 등)은 4-2 앞부터 첫 화면 묶음에 있다.
const NEXT_PATH=specifier=>/world-atlas-next|world-practice-next|world-today|world-position-next|world-diagnostic-next|world-mock-next|world-plan-next|world-home-games/.test(specifier)||specifier.startsWith('/atlas/')||/(^|\/)packages\/atlas\//.test(specifier);
function importsOf(source){
 const found=[],stack=[parse(source)];
 while(stack.length){
  const node=stack.pop();
  if(!node||typeof node.type!=='string')continue;
  if(['ImportDeclaration','ExportAllDeclaration','ExportNamedDeclaration'].includes(node.type)&&node.source)found.push({kind:'static',specifier:String(node.source.value)});
  if(node.type==='ImportExpression')found.push({kind:'dynamic',specifier:node.source.type==='Literal'?String(node.source.value):'(식)'});
  for(const value of Object.values(node))if(value&&typeof value==='object')stack.push(...(Array.isArray(value)?value:[value]));
 }
 return found;
}
const FIRST_SCREEN=['app-shell.mjs','world-learning-ui.mjs','world-position-ui.mjs','world-reading-practice.mjs','operating-mode.mjs'];
// 4-2가 첫 화면 닫힘(계정 묶음 · 생활 단독 묶음)에 넣은 모듈 — world-learning-map이 world-life-next를 정적으로 받는다.
const LIFE_CLOSURE=['world-learning-map.mjs','world-life-next.mjs','life-ui.mjs','life-progress.mjs'];
test('첫 화면 · 생활 묶음에 실리는 모듈은 새 길을 부르지 않고, 생성 묶음 둘에 새 길 입구 · IndexedDB · /atlas/ 글이 없다(Fable 5.2 합친 끝 판 F6 (다))',()=>{
 for(const file of [...FIRST_SCREEN,...LIFE_CLOSURE]){
  const imports=importsOf(read(file));
  if(LIFE_CLOSURE.includes(file))assert.ok(imports.length>0,`${file}: import를 읽었다`);
  assert.deepEqual(imports.filter(row=>row.kind==='static'&&NEXT_PATH(row.specifier)).map(row=>row.specifier),[],`${file}이 새 길을 정적으로 부르지 않는다`);
 }
 for(const file of LIFE_CLOSURE)
  assert.deepEqual(importsOf(read(file)).filter(row=>row.kind==='dynamic'&&(row.specifier==='(식)'||NEXT_PATH(row.specifier))).map(row=>row.specifier),[],`${file}(묶음에 실림)은 새 길을 동적으로도 부르지 않는다`);
 // 생성 묶음(node tools/build-world-account.mjs · build-world-life.mjs가 굽는다): 다시 구워 짝 검사가 지나가도 새 길이 실리면 여기서 깨진다.
 for(const bundle of ['world-account.bundle.mjs','../brand-opening/content/life-standalone.mjs']){
  const text=read(bundle);
  assert.ok(text.length>100000,`${bundle}을 읽었다`);
  for(const marker of ['world-atlas-next','world-practice-next','world-today','world-position-next','world-diagnostic-next','world-mock-next','world-plan-next','world-home-games','indexedDB','/atlas/'])assert.ok(!text.includes(marker),`${bundle}에 「${marker}」 글이 없다`);
 }
});

// 셸의 닫힘 전체로 잰다 — 위 시험은 손으로 적은 파일만 읽어, 목록 밖 파일(world-learning-ui가 정적으로 받는 world-position-page 따위)에 새 길이
// 들어와도 지나간다(5-3 ② Fable 최종 F2 — A 전 묶음). 뿌리는 셸과, 셸이 worldUrl('brand-opening/…')로 늘 부르는 홈 · 첫 화면 모듈이다. 새 길 모듈
// 목록은 입구(world-atlas-next.mjs)의 정적 닫힘에서 짓는다 — 두 닫힘이 겹치는 것은 공유 모듈 셋뿐이어야 한다.
// 셸 닫힘은 글자 그대로의 상대 동적 import도 따라간다 — 말하기 연습 · 사진 · 옷장은 꺼진 판에서 학생이 열면 도는 화면이다. 따라가지 않는 것은
// 새 길의 문(door — ./world-atlas-next.mjs) 하나다(5-3 ② 설계 주인 12-02 09시 50분 — F2 더함). 입구 닫힘은 정적 닫힘 그대로다.
const SHARED_WITH_NEXT=['life-content.mjs','world-account.bundle.mjs','world-month-answer.mjs'];
const APP_DIR=new URL('../',import.meta.url),EXPERIENCES=new URL('../../',import.meta.url);
// 공개 빌드는 앱 폴더 밖 모듈 몇을 /world/ 아래로 옮겨 싣는다(enrollment · social-conversion · play-common) — 그 짝을 빌드 원문에서 읽는다.
const COPIED=new Map([...fs.readFileSync(new URL('../../../tools/build-world-app-public.mjs',import.meta.url),'utf8').matchAll(/copyFile\(path\.join\(root,'experiences\/([^']+)'\),'([^']+)'\)/g)]
 .filter(([,from])=>!from.startsWith('synk-world-app/')).map(([,from,to])=>[new URL(to,APP_DIR).href,new URL(from,EXPERIENCES).href]));
function closureOf(roots,{door=null}={}){
 const files=new Set(),stack=roots.map(url=>url.href),rest=[];
 while(stack.length){
  let href=stack.pop();
  if(!fs.existsSync(new URL(href))){if(COPIED.has(href))href=COPIED.get(href);else{rest.push({file:href,kind:'missing',specifier:href});continue;}}
  if(files.has(href))continue;
  files.add(href);
  const walk=[parse(fs.readFileSync(new URL(href),'utf8'))];
  while(walk.length){
   const node=walk.pop();
   if(!node||typeof node.type!=='string')continue;
   if(['ImportDeclaration','ExportAllDeclaration','ExportNamedDeclaration'].includes(node.type)&&node.source){
    const specifier=String(node.source.value),bare=specifier.split(/[?#]/)[0];
    if(bare.startsWith('.')){if(/\.m?js$/.test(bare))stack.push(new URL(bare,href).href);}
    else rest.push({file:href,kind:'static',specifier});
   }
   if(node.type==='ImportExpression'){
    const src=node.source;
    // worldUrl('brand-opening/…')는 공개 사이트의 /world/ 아래 — 저장소의 experiences/ 아래 같은 경로다.
    if(src.type==='CallExpression'&&src.callee?.name==='worldUrl'&&src.arguments[0]?.type==='Literal')stack.push(new URL(String(src.arguments[0].value),EXPERIENCES).href);
    else{
     // new URL('…',import.meta.url).href도 글자 그대로의 주소다(옷장의 소리 모듈).
     const meta=src.type==='MemberExpression'&&src.property?.name==='href'&&src.object?.type==='NewExpression'&&src.object.callee?.name==='URL'
      &&src.object.arguments[0]?.type==='Literal'&&src.object.arguments[1]?.type==='MemberExpression'&&src.object.arguments[1].object?.type==='MetaProperty'
      &&src.object.arguments[1].property?.name==='url';
     const literal=src.type==='Literal'||meta,specifier=src.type==='Literal'?String(src.value):meta?String(src.object.arguments[0].value):'(식)',bare=specifier.split(/[?#]/)[0];
     rest.push({file:href,kind:'dynamic',specifier});
     if(door&&literal&&bare.startsWith('.')&&/\.m?js$/.test(bare)&&new URL(bare,href).href!==door)stack.push(new URL(bare,href).href);
    }
   }
   for(const value of Object.values(node))if(value&&typeof value==='object')walk.push(...(Array.isArray(value)?value:[value]));
  }
 }
 const name=href=>href.startsWith(APP_DIR.href)?href.slice(APP_DIR.href.length):'../'+href.slice(EXPERIENCES.href.length);
 return {files:new Set([...files].map(name)),rest:rest.map(row=>({...row,file:name(row.file)}))};
}
test('셸의 닫힘 전체(정적 import · 늘 부르는 홈 모듈)에 새 길 모듈과 /atlas/가 없다 — 새 길 모듈 목록은 입구의 정적 닫힘에서 짓는다(5-3 ② Fable 최종 F2)',()=>{
 const door=new URL('world-atlas-next.mjs',APP_DIR).href;
 const shell=closureOf([new URL('app-shell.mjs',APP_DIR)],{door}),entry=closureOf([new URL('world-atlas-next.mjs',APP_DIR)]);
 const fresh=[...entry.files].filter(file=>!SHARED_WITH_NEXT.includes(file)).sort();
 assert.ok(COPIED.size>=3,'공개 빌드가 옮겨 싣는 짝을 읽었다');
 assert.deepEqual([...shell.rest,...entry.rest].filter(row=>row.kind==='missing').map(row=>row.specifier),[],'닫힘의 상대 import는 모두 저장소 파일 또는 공개 빌드가 옮겨 싣는 짝이다');
 assert.ok(fresh.includes('world-atlas-next.mjs')&&fresh.includes('world-today.mjs')&&fresh.length>=13,`새 길 모듈을 입구 닫힘에서 지었다(${fresh.length})`);
 assert.ok(shell.files.size>=50&&shell.files.has('world-position-page.mjs')&&shell.files.has('../brand-opening/home.mjs'),`셸 닫힘을 끝까지 읽었다(${shell.files.size})`);
 for(const screen of ['world-speaking-practice.mjs','me2-photo.mjs','../synk-world-home/wardrobe-studio.mjs','../synk-world-home/wardrobe-stage.mjs','../brand-opening/world-sound.mjs'])
  assert.ok(shell.files.has(screen),`셸 닫힘이 글자 그대로의 동적 import를 따라갔다: ${screen}`);
 assert.ok(!shell.files.has('world-atlas-next.mjs'),'새 길의 문은 따라가지 않는다');
 assert.deepEqual([...shell.files].filter(file=>entry.files.has(file)).sort(),[...SHARED_WITH_NEXT].sort(),'셸 닫힘과 입구 닫힘이 겹치는 것은 공유 모듈 셋뿐');
 assert.deepEqual(shell.rest.filter(row=>row.kind==='static').map(row=>`${row.file} → ${row.specifier}`),[],'셸 닫힘의 정적 import는 모두 상대 경로의 모듈이다 — /atlas/ · 절대 주소가 없다');
 const named=row=>{const bare=row.specifier.split(/[?#]/)[0];return /(^|\/)atlas\//.test(bare)||fresh.some(file=>bare===`./${file}`||bare.endsWith(`/${file}`));};
 assert.deepEqual(shell.rest.filter(row=>row.kind==='dynamic'&&named(row)).map(row=>`${row.file} → ${row.specifier}`),['app-shell.mjs → ./world-atlas-next.mjs'],'새 길을 동적으로 부르는 곳은 셸의 입구 하나(lazyAtlasNext)');
 assert.deepEqual(shell.rest.filter(row=>row.specifier==='(식)').map(row=>row.file),[],'셸 닫힘에 주소를 풀 수 없는 동적 import가 없다 — 생기면 이 시험이 따라가게 고친다');
});

// 선택 공개 ③ (나)(설계 주인 11-23 조건 1): ③은 첫 화면 모듈 열 하나 · 새 파일 하나(world-month-answer) · 셸 · 글꼴표 둘 · HTML 셋만 싣는다. 엔진 다섯
// (/atlas/0.1.0/ · /atlas/loader.*)과 새 길 모듈 열둘은 켜는 공개(5-3)에 싣는다. 남는 파일이 뺀 파일을 정적으로 부르면 ③ 뒤 첫 화면이 404로 서지
// 못한다. 뺀 파일을 동적으로 부르는 곳은 셸의 입구 하나(lazyAtlasNext)다 — 꺼진 판은 부르지 않고, 깃발이 잘못 켜져 404면 부르는 곳이 지금 판으로 간다.
const STEP3_KEPT=['app-shell.mjs','world-learning-ui.mjs','life-ui.mjs','life-progress.mjs','world-client.mjs','world-session.mjs','world-reminder-device.mjs','world-month-answer.mjs',
 '../brand-opening/home.mjs','../brand-opening/home-tutor.mjs','../brand-opening/home-tutor-lines.mjs'];
const STEP3_LEFT_OUT=['world-atlas-next','world-practice-next','world-today','world-position-next','world-diagnostic-next','world-mock-next','world-position-next-view',
 'world-plan-next','world-lookback-next','world-me-next','world-old-engine-doors','world-atlas-game'];
test('선택 공개 ③ (나) — 남는 파일은 뺀 열일곱(엔진 다섯 · 새 길 모듈 열둘)을 정적으로 부르지 않고, 뺀 파일을 동적으로 부르는 곳은 셸의 입구 하나다(설계 주인 11-23 조건 1)',()=>{
 const leftOut=specifier=>{
  const bare=specifier.split(/[?#]/)[0];
  if(/(^|\/)atlas\/(0\.1\.0\/|loader\.)/.test(bare)||bare.startsWith('/atlas/'))return true;
  return STEP3_LEFT_OUT.some(name=>bare.split('/').pop()===`${name}.mjs`);
 };
 assert.equal(STEP3_LEFT_OUT.length,12);
 const dynamic=[];
 for(const file of STEP3_KEPT){
  const source=read(file),stack=[parse(source)],found=[];
  while(stack.length){
   const node=stack.pop();
   if(!node||typeof node.type!=='string')continue;
   if(['ImportDeclaration','ExportAllDeclaration','ExportNamedDeclaration'].includes(node.type)&&node.source)found.push({kind:'static',specifier:String(node.source.value)});
   if(node.type==='ImportExpression')found.push({kind:'dynamic',specifier:node.source.type==='Literal'?String(node.source.value):source.slice(node.source.start,node.source.end)});
   for(const value of Object.values(node))if(value&&typeof value==='object')stack.push(...(Array.isArray(value)?value:[value]));
  }
  assert.deepEqual(found.filter(row=>row.kind==='static'&&leftOut(row.specifier)).map(row=>row.specifier),[],`${file}이 뺀 파일을 정적으로 부르지 않는다`);
  // 부르는 파일이 지금 라이브 · 후보에 있는지와 이름이 맞는지는 공개 도구의 가져오는 이름 검사가 후보마다 본다(공개 때 옮겨 오는 파일이 있어 저장소로는 못 잰다).
  for(const row of found.filter(row=>row.kind==='dynamic'))dynamic.push(`${file} ${row.specifier}`);
 }
 const toLeftOut=dynamic.filter(row=>leftOut(row.split(' ').slice(1).join(' ')));
 assert.deepEqual(toLeftOut,['app-shell.mjs ./world-atlas-next.mjs'],'뺀 파일을 동적으로 부르는 곳은 셸의 입구 하나');
 // 식으로 부르는 곳은 셸의 세 곳(홈 · 오프닝 · 게임 튜터 도움)뿐이다 — 뺀 파일 이름을 짓지 않는다
 assert.deepEqual(dynamic.filter(row=>!/ \.{1,2}\//.test(row)).sort(),[
  "app-shell.mjs worldUrl('brand-opening/game-tutor-support.mjs')",
  "app-shell.mjs worldUrl('brand-opening/home.mjs')",
  "app-shell.mjs worldUrl('brand-opening/opening.mjs')",
 ]);
 for(const css of ['life-ui.css','../brand-opening/home.css'])assert.doesNotMatch(read(css),/world-atlas|\/atlas\/|-next\.(css|mjs)/,`${css}은 새 길 파일을 부르지 않는다`);
});

// 4-3 홈의 세 줄(world-today.mjs)은 입구(world-atlas-next.mjs)만 정적으로 받는다 — 셸은 입구를 동적으로만 부르므로 꺼진 판에는 실리지 않는다
// (설계 주인 11-15 · 설계 검토 H19). 앱 폴더 · 홈 폴더의 다른 모듈이 받으면 여기서 깨진다.
test('홈 세 줄 모듈(world-today)은 입구만 받는다 — 셸과 첫 화면 · 홈 모듈은 부르지 않는다(설계 주인 11-15)',()=>{
 const dirs=[['',fs.readdirSync(new URL('../',import.meta.url))],['../brand-opening/',fs.readdirSync(new URL('../../brand-opening/',import.meta.url))]];
 const takers=[];
 for(const [dir,names] of dirs)for(const name of names.filter(file=>file.endsWith('.mjs')&&!file.endsWith('.bundle.mjs'))){
  if(importsOf(read(dir+name)).some(row=>/world-today/.test(row.specifier)))takers.push(dir+name);
 }
 assert.deepEqual(takers,['world-atlas-next.mjs']);
 assert.match(read('world-atlas-next.mjs'),/^import \{[^}]*createWorldTodayPlan[^}]*\} from '\.\/world-today\.mjs';/m);
});
// 4-4a 내 위치 새 판(칸 셋 · 진단 · 최소 그림)도 입구만 정적으로 받는다 — 셸은 입구가 준 홈 플래너의 position으로만 닿는다(단계4_계획 §21-11).
test('내 위치 새 판 모듈(world-position-next · world-diagnostic-next · world-position-next-view)과 시험 형식 새 판(world-mock-next — 4-4d)은 입구만 받는다(4-4a)',()=>{
 const dirs=[['',fs.readdirSync(new URL('../',import.meta.url))],['../brand-opening/',fs.readdirSync(new URL('../../brand-opening/',import.meta.url))]];
 for(const name of ['world-position-next','world-diagnostic-next','world-mock-next','world-position-next-view']){
  const takers=[];
  for(const [dir,names] of dirs)for(const file of names.filter(file=>file.endsWith('.mjs')&&!file.endsWith('.bundle.mjs'))){
   if(importsOf(read(dir+file)).some(row=>row.specifier===`./${name}.mjs`||row.specifier.endsWith(`/${name}.mjs`)))takers.push(dir+file);
  }
  // 4-4b의 이번 주 계획 모듈(world-plan-next)도 칸 계약(world-position-next)을 받는다 — 그 모듈도 입구만 받으므로(아래 4-4b 시험) 새 길 묶음 안이다.
  // 홈 세 줄(world-today)도 두뇌가 지금 낼 수 있는 문항(servableItems)을 받는다 — 그 모듈도 입구만 받으므로(위 시험) 새 길 묶음 안이다(5-3 ② 여덟째
  // 검수 GC4).
  // 폴더를 읽는 차례는 파일 시스템마다 다르다(NTFS는 이름 순, CI의 ext4는 아니다) — 정렬한 뒤 견준다(4-4b 끝 판 카본 A1).
  assert.deepEqual(takers.sort(),name==='world-position-next'?['world-atlas-next.mjs','world-plan-next.mjs','world-today.mjs']:['world-atlas-next.mjs'],name);
 }
 assert.match(read('world-atlas-next.mjs'),/position: positionPlanner,/,'홈 플래너에 실어 넘긴다');
});
// 4-4b 이번 주 계획 새 판(능력 읽개 · 시작점 · 기기 판 기록)도 입구만 정적으로 받는다 — 셸은 입구가 준 홈 플래너의 plan으로만 닿는다(단계4_계획 §21-6).
test('이번 주 계획 새 판 모듈(world-plan-next)은 입구만 받는다(4-4b)',()=>{
 const dirs=[['',fs.readdirSync(new URL('../',import.meta.url))],['../brand-opening/',fs.readdirSync(new URL('../../brand-opening/',import.meta.url))]];
 const takers=[];
 for(const [dir,names] of dirs)for(const file of names.filter(file=>file.endsWith('.mjs')&&!file.endsWith('.bundle.mjs'))){
  if(importsOf(read(dir+file)).some(row=>row.specifier==='./world-plan-next.mjs'||row.specifier.endsWith('/world-plan-next.mjs')))takers.push(dir+file);
 }
 assert.deepEqual(takers,['world-atlas-next.mjs']);
 assert.match(read('world-atlas-next.mjs'),/plan: planPlanner,/,'홈 플래너에 실어 넘긴다');
 // 지금 판의 시험 계획(world-exam-plan.mjs)은 꺼진 판 묶음에 실린다 — 새 길 읽개가 그 파일에서 새 길 모듈을 부르면 안 된다.
 assert.deepEqual(importsOf(read('world-exam-plan.mjs')).map(row=>row.specifier),[],'world-exam-plan.mjs는 아무것도 부르지 않는다');
});
// 4-6e-1 홈 게임 목록(world-home-games.mjs)은 홈 세 줄(world-today)과 입구만 정적으로 받는다 — 셸은 입구가 준 홈 플래너의 games로만 닿는다(§25-1).
test('홈 게임 목록 모듈(world-home-games)은 홈 세 줄과 입구만 받는다 — 셸과 첫 화면 · 홈 모듈은 부르지 않는다(4-6e-1)',()=>{
 const dirs=[['',fs.readdirSync(new URL('../',import.meta.url))],['../brand-opening/',fs.readdirSync(new URL('../../brand-opening/',import.meta.url))]];
 const takers=[];
 for(const [dir,names] of dirs)for(const file of names.filter(file=>file.endsWith('.mjs')&&!file.endsWith('.bundle.mjs'))){
  if(importsOf(read(dir+file)).some(row=>row.specifier==='./world-home-games.mjs'||row.specifier.endsWith('/world-home-games.mjs')))takers.push(dir+file);
 }
 assert.deepEqual(takers.sort(),['world-atlas-next.mjs','world-today.mjs']);
 assert.match(read('world-atlas-next.mjs'),/games: homeGames,/,'홈 플래너에 실어 넘긴다');
 // 아무것도 import하지 않는 표 — 계정 묶음(이미 입구 닫힘에 있다)과, 4-6e-2의 길 표가 짧은 연습과 같은 처음 보는가 판정을 부르는 새 길 모듈
 // (world-practice-next.mjs — 이미 입구 닫힘에 있다) 둘만 받는다. 형제 폴더 · JSON 모듈을 입구 닫힘에 들이지 않는다(§25-7의 9).
 assert.deepEqual(importsOf(read('world-home-games.mjs')).map(row=>row.specifier).sort(),['./world-account.bundle.mjs','./world-practice-next.mjs']);
 assert.match(read('world-atlas-next.mjs'),/^import \{ createPracticeNextSession, listeningOf \} from '\.\/world-practice-next\.mjs';\r?$/m,'짧은 연습 새 판 모듈은 입구가 이미 정적으로 받는다');
});
// 4-6e-2 길 표(createRoutes — 단계4_계획 §25-3 · 25-9)는 새 길에서만 선다. 셸은 입구가 준 홈 플래너의 createRoutes로만 짓고, 홈 플래너는 새 길 홈 입구
// (homeNext — 기능이 꺼지면 null)에서만 온다. 그래서 꺼진 판에서는 부름이 0이다. 새 길 문서라도 생활 판정이 지금 판이면(지금 판 홈) 짓지 않는다.
test('꺼진 판 · 지금 판 홈에서 길 표(createRoutes) 부름이 0이다(4-6e-2 — 설계 주인 25-12의 11)',async()=>{
 const source=read('world-learning-ui.mjs'),code=source.split(/\r?\n/).filter(line=>!line.trim().startsWith('//')).join('\n');
 assert.deepEqual([...code.matchAll(/createRoutes/g)].length,1,'셸 원문(주석 밖)에서 createRoutes는 한 번 — 홈 플래너에서 받는 자리뿐이다');
 assert.match(source,/const make=homePlanner\?\.createRoutes;/);
 assert.match(source,/homePlanner=planner;/,'홈 플래너는 새 길 홈 입구의 planner()에서만 온다');
 assert.doesNotMatch(source,/^import[^;]*world-home-games/m);
 let calls=0;
 const exam={audio:'available',reasons:['exam'],primaryReason:'exam',examType:'topik1',targetGrade:2,examDate:'2027-04-18',weeklyMinutes:120};
 const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
 const progress={owner:'guest',learningProfile:()=>({profile:{status:'active',revision:1,consent:true}}),learningProfileValues:()=>exam,
  status:()=>({phase:'synced',rejected:false,scoped:false,message:''}),exportSnapshot:()=>({}),summary:()=>({nextLesson:null,resume:false}),flush:async()=>{},hangulReading:()=>({answer:'reads'})};
 const shown=[];
 const home={updateStudy(){},toast(){},closePanel(){},attachPanelResource(){},showPanel:(title,html)=>shown.push(String(html))};
 const target={localStorage:storage,addEventListener(){},removeEventListener(){},setTimeout,document:{querySelector:()=>null}};
 const base={home,getProgress:()=>progress,engine:worldLearning,createPlan:input=>({selected:null,reason:'',examPlan:input.examPlan??null}),launchGame(){},startLesson(){},startReview(){},position:worldPosition,target};
 // 꺼진 판 — atlasNext · homeNext를 넘기지 않는다.
 // 두 장면 모두 지금 판의 이번 주 계획과 내 위치가 실제로 열린다 — 아무것도 열리지 않아 새 길 표지가 없는 것과 가른다(새 사슬 GA3).
 const openBoth=async(education,name)=>{
  const at=shown.length;
  education.refresh();
  assert.equal(await education.plan(),'shown',`${name} — 이번 주 계획이 열린다`);
  assert.equal(shown.length,at+1);assert.match(shown.at(-1),/data-plan-board/);
  await education.position();
  assert.equal(shown.length,at+2,`${name} — 내 위치가 열린다`);assert.match(shown.at(-1),/wpos/);assert.doesNotMatch(shown.at(-1),/data-plan-board/);
 };
 const off=createWorldEducation(base);
 await openBoth(off,'꺼진 판');
 off.dispose();
 // 지금 판 홈 — 생활 판정이 지금 판인 새 길 문서. 플래너는 길 표를 세는 함수를 싣는다. 실제 입구의 홈 플래너처럼 내 위치(position) · 계획(plan)
 // 갈래도 싣되, 부르면 적히는 가짜로 둔다 — 꺼진 판 시험은 새 길 모듈을 불러오지 않는다(4-6e-2 검수 카본 A1).
 const touched=[];
 const counted=name=>new Proxy({},{get:(_,key)=>typeof key==='string'&&key!=='then'?(...args)=>{touched.push(`${name}.${key}`);return null;}:undefined});
 const planner={createWorldTodayPlan:()=>{throw Error('지금 판 홈은 새 길 세 줄을 짓지 않는다');},watchHomePlan:()=>({phase:()=>'engine',coach:()=>null,redrawAt(){},dispose(){}}),todayKey:()=>'d',say:()=>'',
  createRoutes:()=>{calls+=1;return null;},games:()=>[],position:counted('position'),plan:counted('plan'),gameEnds:()=>()=>{}};
 const old=createWorldEducation({...base,homeNext:{planner:async()=>planner,life:()=>'old',ask:async()=>{},judge:()=>null,answers:()=>null,openGames:()=>null,coach:async()=>null,retired:()=>()=>{},painted(){},packs(){}}});
 await new Promise(resolve=>setTimeout(resolve,20));
 await openBoth(old,'지금 판 홈');
 old.dispose();
 assert.equal(calls,0,'지금 판 홈에서도 길 표를 짓지 않는다');
 assert.deepEqual(touched,[],'지금 판 홈은 플래너의 내 위치 · 계획 갈래를 부르지 않는다');
 assert.ok(shown.every(html=>!html.includes('data-position-next')),'새 길 판을 그리지 않는다');
});
// world-life-next.mjs(새 길의 판 겉 · 판정)는 world-learning-map.mjs가 정적으로 받아 꺼진 판의 계정 묶음 · 생활 단독 묶음에도 실린다 — 맨 위에서
// 아무것도 돌지 않아야 한다(import · 상수 · 함수 선언뿐). 맨 위에 부름 · 읽기 · 바꾸기가 들면 라이브 첫 화면에서 바로 돈다(Fable 5.2 합친 끝 판 넘친 #28).
// 상수의 값은 글자 · 수 · 배열 · 객체 · 함수 식과 그 모듈의 이름만(전역 읽기도 막는다 — 게터가 돌 수 있다). Object.freeze · new Set/Map만 둔다.
function topLevelEffects(source){
 const body=parse(source).body,names=new Set(['undefined','NaN','Infinity']);
 for(const node of body){
  const declaration=node.type.startsWith('Export')&&node.declaration?node.declaration:node;
  if(node.type==='ImportDeclaration')for(const s of node.specifiers)names.add(s.local.name);
  if(declaration.type==='VariableDeclaration')for(const d of declaration.declarations)if(d.id.type==='Identifier')names.add(d.id.name);
  if(['FunctionDeclaration','ClassDeclaration'].includes(declaration.type)&&declaration.id)names.add(declaration.id.name);
 }
 const pure=node=>{
  switch(node?.type){
   case 'Literal':case 'ArrowFunctionExpression':case 'FunctionExpression':return true; // 함수의 몸은 맨 위에서 돌지 않는다
   case 'Identifier':return names.has(node.name);
   case 'TemplateLiteral':return node.expressions.every(pure);
   case 'ArrayExpression':return node.elements.every(element=>element===null||element.type!=='SpreadElement'&&pure(element));
   case 'ObjectExpression':return node.properties.every(p=>p.type==='Property'&&!p.computed&&pure(p.value));
   case 'UnaryExpression':return node.operator!=='delete'&&pure(node.argument);
   case 'BinaryExpression':case 'LogicalExpression':return pure(node.left)&&pure(node.right);
   case 'ConditionalExpression':return pure(node.test)&&pure(node.consequent)&&pure(node.alternate);
   case 'CallExpression':return node.callee.type==='MemberExpression'&&!node.callee.computed&&node.callee.object.name==='Object'&&node.callee.property.name==='freeze'&&node.arguments.every(pure);
   case 'NewExpression':return node.callee.type==='Identifier'&&['Set','Map','WeakSet','WeakMap'].includes(node.callee.name)&&node.arguments.every(pure);
   default:return false;
  }
 };
 const quiet=node=>{
  if(node.type==='ImportDeclaration')return node.specifiers.length>0; // 이름 없는 import는 맨 위 부수 효과만을 위한 것이다
  if(node.type==='ExportNamedDeclaration')return node.declaration?quiet(node.declaration):true;
  if(node.type==='ExportDefaultDeclaration')return ['FunctionDeclaration','ClassDeclaration'].includes(node.declaration.type)?quiet(node.declaration):pure(node.declaration);
  if(node.type==='FunctionDeclaration'||node.type==='EmptyStatement')return true;
  if(node.type==='VariableDeclaration')return node.kind!=='var'&&node.declarations.every(d=>d.id.type==='Identifier'&&(d.init===null||pure(d.init)));
  if(node.type==='ClassDeclaration')return (!node.superClass||pure(node.superClass))&&node.body.body.every(member=>member.type==='MethodDefinition'&&!member.computed||member.type==='PropertyDefinition'&&!member.static&&!member.computed);
  return false;
 };
 return body.filter(node=>!quiet(node)).map(node=>source.slice(node.start,Math.min(node.end,node.start+80)));
}
test('world-life-next.mjs는 꺼진 판 묶음에 정적으로 실리므로 맨 위에서 아무것도 돌지 않는다 — import · 상수 · 함수 선언뿐(Fable 5.2 합친 끝 판 넘친 #28)',()=>{
 const source=read('world-life-next.mjs');
 assert.deepEqual(topLevelEffects(source),[],'맨 위의 실행 문장');
 assert.ok(parse(source).body.some(node=>node.type==='ExportNamedDeclaration'&&node.declaration?.type==='FunctionDeclaration'&&node.declaration.id.name==='watchLifeDue'),'판정 감시는 함수 선언으로만 실린다');
 // 시험이 실행 문장을 실제로 잡는지 — 한 줄씩 더한 꼴.
 for(const extra of ["globalThis.indexedDB?.open?.('synk');","const STORE=globalThis.localStorage;","const READY=watchLifeDue({});","import './world-atlas-next.mjs';","await Promise.resolve();","let n=0;n++;"])
  assert.equal(topLevelEffects(`${source}\n${extra}\n`).length,1,extra);
});

test('손님 깃발 — 설정 거름은 atlasNextGuest를 알고 리허설에서만 넘기며, atlasNext 없이 손님 깃발만으로는 셸이 입구를 주지 않는다',async()=>{
 const {publicWorldConfig}=await import('../operating-mode.mjs');
 assert.deepEqual(publicWorldConfig({mode:'rehearsal',features:{atlasNext:true}}).features,{atlasNext:true},'손님 깃발 없이 켜면 계정만');
 assert.deepEqual(publicWorldConfig({mode:'rehearsal',features:{atlasNext:true,atlasNextGuest:true}}).features,{atlasNext:true,atlasNextGuest:true});
 assert.deepEqual(publicWorldConfig({mode:'rehearsal',features:{atlasNext:true,atlasNextGuest:false}}).features,{atlasNext:true});
 const shell=read('app-shell.mjs');
 assert.match(shell,/const atlasNextGuestOn=atlasNextOn&&/,'손님 깃발은 atlasNext가 켜졌을 때만 뜻이 있다');
});

test('지금 판 연습 모듈은 바이트 그대로다(전환 뒤 지우기 4-9까지)',()=>{
 assert.equal(crypto.createHash('sha256').update(read('world-reading-practice.mjs').replace(/\r\n/g,'\n')).digest('hex'),PRACTICE_SHA256);
});

// 판 상자: innerHTML 글을 들고 단추 누르기만 흉내 낸다(world-set-response.test.mjs와 같은 방식, 이 저장소에 DOM 도구가 없다).
function stage(){
 const clicks=[];
 const box={html:'',isConnected:true,get innerHTML(){return this.html;},set innerHTML(value){this.html=String(value);},
  addEventListener(type,fn){if(type==='click')clicks.push(fn);},contains:()=>true,closest:()=>null,focus(){},querySelectorAll:()=>[],
  querySelector:()=>({focus(){},addEventListener(){}})};
 box.press=(attr,value='')=>{
  const camel=attr.replace(/^data-/,'').replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
  const button={dataset:{[camel]:value},disabled:false,hasAttribute:name=>name===attr};
  for(const fn of [...clicks])fn({target:{closest:selector=>selector==='button'||selector.includes(attr)?button:null}});
 };
 return box;
}

// 새 길 입구가 기기에 적는 표지의 머리(world-atlas-next.mjs의 *_MARK) — 꺼진 판은 이 열쇠를 하나도 만들지 않는다. 길 읽기 표(PATH_READ_MARK)도
// 여기 든다(설계 주인 11-30 04시 반 — 새 열쇠의 수명). 입구가 표지를 더하면 아래 원문 시험이 이 목록을 맞추게 한다.
const NEW_MARKS=['synk.atlas.next.','synk.atlas.switch.','synk.atlas.path-read.','synk.atlas.clearing.','synk.atlas.cleared.','synk.atlas.seen.'];
const madeMarks=values=>[...values.keys()].filter(key=>NEW_MARKS.some(prefix=>key.startsWith(prefix)));
// 새 길 모듈 원문에 적힌 저장 열쇠 글 — 따옴표 바로 뒤의 synk.부터 닫는 따옴표나 ${ 앞까지다. 상수의 이름 · 내보내기 · 선언 꼴과 상관없고, 상수 없이
// 그 자리에서 짓는 열쇠도 든다(i 검수 GPT D333). 지금 판의 자리(옛 코치의 기록 · 옛 엔진의 올리기 대기열 · 계정 구역)는 입구가 읽고 쓸기만 한다.
const OLD_PLACES=['synk.atlas.learning.v1.device','synk.atlas.learning-sync.v1.','synk.account.'];
// 줄 끝 주석(실행문 뒤의 //)도 걷는다 — 주석 속 예시 글을 열쇠로 모으면 저장 동작이 그대로인데 목록 검사가 깨졌다(l 검수 GPT GH4). 따옴표 안의
// //(주소 따위)는 주석이 아니다.
const codeOf=line=>{
 let quote=null;
 for(let i=0;i<line.length;i+=1){
  const c=line[i];
  if(quote){if(c==='\\')i+=1;else if(c===quote)quote=null;continue;}
  if(c==="'"||c==='"'||c==='`'){quote=c;continue;}
  if(c==='/'&&line[i+1]==='/')return line.slice(0,i);
 }
 return line;
};
// 열쇠 글은 구문 나무에서 모은다 — 줄마다 주석을 걷던 글자 훑기는 정규식 /^\// 안의 두 빗금을 주석으로 읽어 같은 줄의 열쇠를 놓쳤다(5-3 ② m 검수 GPT GH1).
// 문자열은 'synk.'로 시작하는 것, 템플릿은 첫 조각이 'synk.'로 시작하는 것을 그 조각까지(${ 앞) 모은다 — 앞의 글 무늬와 같은 몫이다.
const keysIn=file=>{
 const found=new Set(),stack=[parse(read(file))];
 while(stack.length){
  const node=stack.pop();
  if(!node||typeof node.type!=='string')continue;
  if(node.type==='Literal'&&typeof node.value==='string'&&node.value.startsWith('synk.'))found.add(node.value.split('$')[0]);
  if(node.type==='TemplateLiteral'&&node.quasis[0]?.value.cooked?.startsWith('synk.'))found.add(node.quasis[0].value.cooked.split('$')[0]);
  for(const value of Object.values(node))if(value&&typeof value==='object')stack.push(...(Array.isArray(value)?value:[value]));
 }
 return found;
};
test('꺼진 판 시험이 보는 표지 머리는 새 길 입구가 기기에 적는 열쇠 전부다 — 원문의 열쇠 글을 상수 이름 · 내보내기 · 선언 꼴과 상관없이 찾아 지금 판의 자리만 뺀다(길 읽기 표 포함)',()=>{
 const entry=keysIn('world-atlas-next.mjs');
 assert.deepEqual([...entry].filter(key=>!OLD_PLACES.includes(key)).sort(),[...NEW_MARKS].sort(),'입구가 새 열쇠 머리를 더하면 NEW_MARKS(세 장면이 보는 목록)에 더한다');
 assert.ok(OLD_PLACES.every(place=>entry.has(place)),'지금 판의 자리 목록에는 원문에 있는 것만 둔다');
 // 새 길 게임 틀(world-atlas-game.mjs)이 적는 열쇠도 세 장면이 보는 머리 안이다
 for(const key of keysIn('world-atlas-game.mjs'))assert.ok(OLD_PLACES.includes(key)||NEW_MARKS.some(prefix=>key.startsWith(prefix)),`${key}는 세 장면이 보는 머리 안이다`);
});

test('꺼진 판의 짧은 연습: IndexedDB · /atlas/ 요청 없이 지금 판 코치로 돌고, 기록은 지금 판 저장소에 남는다',async()=>{
 const touched={idb:0,atlas:0};
 const idb=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
 const fetch=globalThis.fetch;
 Object.defineProperty(globalThis,'indexedDB',{configurable:true,get(){touched.idb+=1;return undefined;}});
 globalThis.fetch=async(url,...rest)=>{if(String(url).includes('/atlas/'))touched.atlas+=1;return fetch(url,...rest);};
 try{
  const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
  let box=null;
  const progress={owner:'guest',learningProfile:()=>({profile:{status:'active',revision:1,consent:true}}),learningProfileValues:()=>({audio:'off'}),
   status:()=>({phase:'synced',rejected:false,scoped:false,message:''}),exportSnapshot:()=>({}),flush:async()=>{},hangulReading:()=>({answer:'reads'})};
  const home={updateStudy(){},toast(){},closePanel(){},attachPanelResource(){},showPanel:(title,html)=>{if(/data-practice-stage/.test(html))box=stage();}};
  const target={localStorage:storage,addEventListener(){},removeEventListener(){},setTimeout,document:{querySelector:selector=>/data-practice-stage/.test(selector)?box:null}};
  // atlasNext를 넘기지 않는다 — 셸이 기능 꺼짐에서 넘기는 값(null)과 같다.
  const education=createWorldEducation({home,getProgress:()=>progress,engine:worldLearning,createPlan:()=>({selected:null,reason:''}),launchGame(){},startLesson(){},startReview(){},position:worldPosition,target});
  const skillId=worldPosition.practice.pool.find(item=>/^ko\.reading\./.test(item.skillId)).skillId;
  await education.practice(skillId);
  assert.ok(box,'짧은 연습 판이 열렸다');
  for(let guard=0;guard<40&&!box.html.includes('data-practice-done');guard+=1){
   if(box.html.includes('data-practice-feedback'))box.press('data-practice-next');
   else box.press('data-practice-choice',/data-practice-choice="([^"]+)"/.exec(box.html)[1]);
  }
  assert.match(box.html,/data-practice-done/);
  assert.doesNotMatch(box.html,/data-practice-ending/,'새 판 끝 화면이 아니다');
  const events=JSON.parse(values.get(KEY)||'{"events":[]}').events;
  assert.ok(events.some(event=>event.type==='practice.presented'),'지금 판 코치가 제시를 남겼다');
  assert.ok(events.every(event=>event.schema!==2),'2판 사건이 없다');
  assert.deepEqual(touched,{idb:0,atlas:0},'IndexedDB · /atlas/를 건드리지 않는다');
  assert.deepEqual(madeMarks(values),[],'새 길 입구의 기기 표지(길 읽기 표 포함)를 만들지 않는다');
 }finally{
  if(idb)Object.defineProperty(globalThis,'indexedDB',idb);else delete globalThis.indexedDB;
  globalThis.fetch=fetch;
 }
});

test('꺼진 판의 내 위치: 지금 판 판(data-position-board)으로 열고, 새 길 판 · IndexedDB · /atlas/ 요청이 없다(4-4a — 단계4_계획 §21-11)',async()=>{
 const touched={idb:0,atlas:0};
 const idb=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
 const fetch=globalThis.fetch;
 Object.defineProperty(globalThis,'indexedDB',{configurable:true,get(){touched.idb+=1;return undefined;}});
 globalThis.fetch=async(url,...rest)=>{if(String(url).includes('/atlas/'))touched.atlas+=1;return fetch(url,...rest);};
 try{
  const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
  const shown=[];
  const progress={owner:'guest',learningProfile:()=>({profile:{status:'active',revision:1,consent:true}}),learningProfileValues:()=>({audio:'off'}),
   status:()=>({phase:'synced',rejected:false,scoped:false,message:''}),exportSnapshot:()=>({}),flush:async()=>{},hangulReading:()=>({answer:'reads'})};
  const home={updateStudy(){},toast(){},closePanel(){},attachPanelResource(){},showPanel:(title,html)=>shown.push(String(html))};
  const target={localStorage:storage,addEventListener(){},removeEventListener(){},setTimeout,document:{querySelector:()=>null}};
  // atlasNext · homeNext를 넘기지 않는다 — 셸이 기능 꺼짐에서 넘기는 값(null)과 같다.
  const education=createWorldEducation({home,getProgress:()=>progress,engine:worldLearning,createPlan:()=>({selected:null,reason:''}),launchGame(){},startLesson(){},startReview(){},position:worldPosition,target});
  await education.position();
  assert.match(shown.at(-1)??'',/data-position-board[\s=>]/,'지금 판 판');
  assert.ok(shown.every(html=>!html.includes('data-position-next')),'새 길 판을 그리지 않는다');
  assert.deepEqual(touched,{idb:0,atlas:0},'IndexedDB · /atlas/를 건드리지 않는다');
  assert.deepEqual(madeMarks(values),[],'새 길 입구의 기기 표지(길 읽기 표 포함)를 만들지 않는다');
  education.dispose();
 }finally{
  if(idb)Object.defineProperty(globalThis,'indexedDB',idb);else delete globalThis.indexedDB;
  globalThis.fetch=fetch;
 }
});

test('꺼진 판의 이번 주 계획: 지금 판 계획(기기 표지 없음)으로 열고, IndexedDB · /atlas/ 요청이 없다(4-4b — 단계4_계획 §21-11)',async()=>{
 const touched={idb:0,atlas:0};
 const idb=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
 const fetch=globalThis.fetch;
 Object.defineProperty(globalThis,'indexedDB',{configurable:true,get(){touched.idb+=1;return undefined;}});
 globalThis.fetch=async(url,...rest)=>{if(String(url).includes('/atlas/'))touched.atlas+=1;return fetch(url,...rest);};
 try{
  const values=new Map(),storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,String(value)),removeItem:key=>values.delete(key)};
  const shown=[];
  const exam={audio:'off',reasons:['exam'],primaryReason:'exam',examType:'topik1',targetGrade:2,examDate:'2027-04-18',weeklyMinutes:120};
  const progress={owner:'guest',learningProfile:()=>({profile:{status:'active',revision:1,consent:true}}),learningProfileValues:()=>exam,
   status:()=>({phase:'synced',rejected:false,scoped:false,message:''}),exportSnapshot:()=>({}),flush:async()=>{},hangulReading:()=>({answer:'reads'})};
  const home={updateStudy(){},toast(){},closePanel(){},attachPanelResource(){},showPanel:(title,html)=>shown.push(String(html))};
  const target={localStorage:storage,addEventListener(){},removeEventListener(){},setTimeout,document:{querySelector:()=>null}};
  // atlasNext · homeNext를 넘기지 않는다 — 셸이 기능 꺼짐에서 넘기는 값(null)과 같다.
  const education=createWorldEducation({home,getProgress:()=>progress,engine:worldLearning,createPlan:input=>({selected:null,reason:'',examPlan:input.examPlan??null}),launchGame(){},startLesson(){},startReview(){},position:worldPosition,target});
  assert.equal(await education.plan(),'shown','지금 판 계획이 연다');
  assert.match(shown.at(-1)??'',/data-plan-board/);
  assert.doesNotMatch(shown.at(-1)??'',/data-plan-scope/,'지금 판 계획은 계정 기록(Trail)으로 센다 — 기기 표지가 없다');
  assert.equal(education.metrics().plan.examPlan.doneScope,undefined);
  assert.deepEqual(touched,{idb:0,atlas:0},'IndexedDB · /atlas/를 건드리지 않는다');
  assert.deepEqual(madeMarks(values),[],'새 길 입구의 기기 표지(길 읽기 표 포함)를 만들지 않는다');
  education.dispose();
 }finally{
  if(idb)Object.defineProperty(globalThis,'indexedDB',idb);else delete globalThis.indexedDB;
  globalThis.fetch=fetch;
 }
});

// 꺼진 판에서도 첫 화면이 받는 새 모듈은 학습일 답(world-month-answer.mjs) 하나다 — app-shell · world-learning-ui가 정적으로 부른다(4-4c).
// 꺼진 판에서 이 모듈이 하는 일은 로그아웃 · 동의 바꿈 때 clearMonthAnswer로 제 열쇠를 지우는 것뿐이다. synk.im 쪽은 모두 한 출처라
// localStorage를 함께 쓰므로, 그 열쇠가 다른 공개 원천의 저장 열쇠와 겹치면 남의 기록을 지운다(설계 주인 11-20 선택 공개 1단계 조건).
// 11-20 라이브(synk-policy main ad9723d)에는 synk:world: 로 시작하는 열쇠가 하나도 없다 — 콜론 꼴 머리는 synk:tutor: 뿐이다.
test('꺼진 판에서도 받는 학습일 답 모듈은 제 열쇠만 지우고, 그 열쇠 머리(synk:world:)를 짓는 다른 공개 원천이 없다(선택 공개 1단계)',async()=>{
 const {clearMonthAnswer,MONTH_KIND,FIRST_KIND,CLEAR_KIND}=await import('../world-month-answer.mjs');
 // 셋째 머리는 지우기 표지(검수 s3d GH2) — 새 길이 물을 때만 두고, 지우는 길은 그 계정의 표지도 지운다.
 const prefixes=[MONTH_KIND.prefix,FIRST_KIND.prefix,CLEAR_KIND.prefix];
 assert.deepEqual(prefixes,['synk:world:month-answer:','synk:world:first-answers:','synk:world:month-clear:']);
 // 공개 원천(experiences/ 아래, 시험 qa/ 빼고)의 synk:world: 조각은 두 머리의 정의(prefix: '…')뿐이어야 한다 — 이 모듈과 이 모듈을 품은 생성 묶음.
 const root=new URL('../../../',import.meta.url);
 const files=execFileSync('git',['ls-files','-z','--','experiences/*.mjs','experiences/*.js','experiences/*.html'],{cwd:root,maxBuffer:1<<28})
  .toString('utf8').split('\0').filter(file=>file&&!/\/qa\//.test(file));
 const stray=[];
 for(const file of files){
  const text=fs.readFileSync(new URL(file,root),'utf8');
  for(const m of text.matchAll(/['"`](synk:world:[^'"`$]*)/g)){
   const definition=prefixes.includes(m[1])&&/prefix\s*:\s*$/.test(text.slice(Math.max(0,m.index-24),m.index));
   if(!definition)stray.push(`${file}: ${m[1]}`);
  }
 }
 assert.deepEqual(stray,[],'synk:world: 열쇠를 짓는 다른 공개 원천이 없다 — 학습일 답의 지우는 길이 남의 열쇠를 지울 수 없다');
 // 지우는 길은 그 계정의 두 열쇠만 지운다 — 다른 계정 · 다른 머리(synk.world.* · synk:tutor:*)는 그대로다.
 const values=new Map([[`${MONTH_KIND.prefix}acct-a`,'1'],[`${FIRST_KIND.prefix}acct-a`,'1'],[`${MONTH_KIND.prefix}acct-b`,'1'],
  [`${CLEAR_KIND.prefix}acct-a`,'m'],[`${CLEAR_KIND.prefix}acct-b`,'m'],
  ['synk.world.lang','ko'],['synk:tutor:acct-a','x'],['synk.world.month-answer.acct-a','keep']]);
 let writes=0;
 const storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>{writes+=1;values.set(key,String(value));},removeItem:key=>values.delete(key)};
 clearMonthAnswer(storage,'acct-a');
 assert.deepEqual([...values.keys()].sort(),[`${MONTH_KIND.prefix}acct-b`,`${CLEAR_KIND.prefix}acct-b`,'synk.world.lang','synk.world.month-answer.acct-a','synk:tutor:acct-a'].sort());
 assert.equal(writes,0,'지우는 길은 쓰지 않는다(꺼진 판의 로그아웃 · 동의 바꿈 — 쓰기 0)');
});

// 검수 s3e2 GA1: 학습 기록 동의를 바꾼 뒤 지우는 학습일 답은 누른 때의 계정 것이다 — 기다리는 사이 다른 계정으로 바뀌면 응답 때의 계정 열쇠를 지웠다.
test('학습 기록 동의 바꾸기는 누른 때의 계정 열쇠만 지우고, 판을 다시 정하는 것도 그 계정의 생활 기록일 때만이다(검수 s3e2 GA1)',()=>{
 const shell=read('app-shell.mjs');
 const start=shell.indexOf("if(control.matches?.('[data-world-learning]'))"),end=shell.indexOf("if(!control.matches?.('[data-town-sharing]'))");
 assert.ok(start>0&&end>start,'동의 토글 손잡이를 찾았다');
 const handler=shell.slice(start,end);
 assert.match(handler,/const enabled=control\.checked,owner=client\.snapshot\?\.accountId;/);
 assert.equal(handler.match(/clearMonthAnswer\(localStorage,owner\)/g)?.length,2,'됨 · 실패 두 갈래 모두 누른 때의 계정');
 assert.doesNotMatch(handler,/clearMonthAnswer\(localStorage,client\.snapshot/);
 assert.equal(handler.match(/if\(life\.owner===\(owner\|\|'guest'\)\)life\.atlasNext\?\.redecide\?\.\('account'\)/g)?.length,2);
});
