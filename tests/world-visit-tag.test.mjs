// SYNK LEVEL(/world/) 첫 쪽의 방문 셈(장 261218-ALL-world-actions-counted).
// 공개 빌드가 첫 쪽에만 표준 방문 셈 태그를 싣고, 그 결과를 공개할 측정 목록 · 사이트맵과 함께 실제 공개 범위 검사기(tools/lib/사이트방문범위.js)에 넣으면 통과한다.
// 주소에 꼬리가 붙어 열려도 행동 기록에는 쪽, 행동, 판만 실린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {worldEntryPages,WORLD_VISIT_TAG} from '../tools/build-world-app-public.mjs';
import {WORLD_PAGE,VISIT_ASSET,sendWorldAction} from '../experiences/synk-world-app/world-core-action.mjs';
import {renderWorldDocument} from '../experiences/synk-world-app/document.mjs';

const require=createRequire(import.meta.url);
const {checkCandidate}=require('../tools/lib/사이트방문범위.js');
const read=rel=>fs.readFileSync(new URL('../'+rel,import.meta.url),'utf8');
const html=renderWorldDocument(read('experiences/brand-opening/home.html'),{mode:'rehearsal',basePath:WORLD_PAGE});

test('공개 빌드는 /world/ 첫 쪽에만 표준 방문 셈 태그 한 줄을 싣고, 독립 쪽 둘과 다른 자리로 짓는 판에는 싣지 않는다',()=>{
 const pages=worldEntryPages(html);
 assert.deepEqual(Object.keys(pages),['index.html','mobile.html','desktop.html']);
 assert.equal(WORLD_VISIT_TAG,`<script type="module" src="${VISIT_ASSET}"></script>`);
 assert.equal(pages['index.html'].split(WORLD_VISIT_TAG).length,2);
 assert.ok(pages['index.html'].indexOf(WORLD_VISIT_TAG)<pages['index.html'].indexOf('</head>'));
 assert.equal(pages['index.html'].replace(WORLD_VISIT_TAG,''),html);
 assert.ok(!/synk-visit-scope/i.test(pages['index.html']));
 for(const name of ['mobile.html','desktop.html'])assert.equal(pages[name],html,name);
 for(const page of Object.values(worldEntryPages(html,'/world-preview/')))assert.equal(page,html);
 // 원천이 이미 태그나 제외 표시를 싣거나 head 끝이 둘이면 짓지 않고 멈춘다
 for(const bad of [html.replace('</head>',WORLD_VISIT_TAG+'</head>'),html.replace('</head>','<meta name="synk-visit-scope" content="excluded"></head>'),html.replace('</head>','</head></head>')])
  assert.throws(()=>worldEntryPages(bad));
});

test('빌드의 참조 검사는 첫 쪽에서 그 태그 한 줄만 글자 그대로 걷어 내고, 떼어 돌리는 검사 함수에는 바깥 이름을 두지 않는다',()=>{
 const tool=read('tools/build-world-app-public.mjs');
 assert.equal(tool.split("if(entry.path==='index.html')text=text.replace(WORLD_VISIT_TAG,'');").length,2);
 const body=/function checkReference\(from,value\)\{[\s\S]*?\n\}/.exec(tool)?.[0];
 assert.ok(body&&!/VISIT_ASSET|WORLD_VISIT_TAG|visit-count/.test(body));
 // 걷어 낸 첫 쪽에는 방문 셈 자산을 부르는 곳이 남지 않는다(나머지 참조는 지금처럼 검사한다)
 assert.ok(!/visit-count/.test(worldEntryPages(html)['index.html'].replace(WORLD_VISIT_TAG,'')));
});

test('지은 세 쪽을 공개할 측정 목록 · 사이트맵과 함께 실제 공개 범위 검사기에 넣으면 통과하고, 태그와 목록이 어긋나면 막는다',()=>{
 const files={'site-visit-scope.json':read('experiences/synk-home-v2/public/site-visit-scope.json'),'sitemap.xml':read('experiences/synk-home-v2/public/sitemap.xml')};
 const check=pages=>{
  const current={...files,...Object.fromEntries(Object.entries(pages).map(([name,page])=>['world/'+name,page]))};
  const changed=new Map(Object.keys(pages).map(name=>['world/'+name,{전:'앞 판',후:current['world/'+name]}]));
  return checkCandidate({changed,read:key=>current[key]??null,previous:()=>null}).map(error=>error.이유).join('\n');
 };
 const pages=worldEntryPages(html);
 assert.equal(check(pages),'');
 assert.match(check({...pages,'index.html':html}),/\/world\/의 방문 측정 태그와 measured\/excluded 분류가 다릅니다/);
 assert.match(check({...pages,'mobile.html':pages['index.html']}),/\/world\/mobile\.html의 방문 측정 태그와 measured\/excluded 분류가 다릅니다/);
 assert.match(check({...pages,'desktop.html':pages['index.html']}),/\/world\/desktop\.html의 방문 측정 태그와 measured\/excluded 분류가 다릅니다/);
});

test('주소에 ?keep4=1 같은 꼬리가 붙어 열려도 행동 기록은 쪽 /world/, 행동 이름, 판 세 칸뿐이고, 독립 쪽에서는 보내지 않는다',async()=>{
 // pageOf는 공개 방문 셈 자산(visit-count.js?v=37cff7e301e4)의 규칙과 같다: 경로만 남기고 질의와 # 뒤는 버린다. 실제 자산으로는 로컬 브라우저에서 따로 확인했다.
 const pageOf=href=>{try{let p=new URL(href).pathname.toLowerCase().replace(/\/index\.html$/,'/');if(!p.endsWith('/')&&!/\.[a-z0-9]+$/.test(p))p+='/';return /^\/[a-z0-9/_.-]{0,79}$/.test(p)?p:'다른 쪽';}catch{return '다른 쪽';}};
 const FORM={action:'https://forms.example/f',record:'entry.1'};
 const send=async(href,action='world_keep4_date')=>{const sent=[];const ok=await sendWorldAction(action,{load:async()=>({FORM,counting:()=>true,pageOf}),fetch:async(url,o)=>{sent.push({url,o});},win:{},doc:{},href});return {ok,sent};};
 for(const href of ['https://synk.im/world/?keep4=1','https://synk.im/world/index.html?keep4=1&name=%ED%99%8D%EA%B8%B8%EB%8F%99#date=2026-12-20']){
  const {ok,sent}=await send(href);
  assert.equal(ok,true,href);assert.equal(sent.length,1);
  const body=sent[0].o.body;
  assert.deepEqual([...body.keys()],[FORM.record]);
  const record=JSON.parse(body.get(FORM.record));
  assert.deepEqual(Object.keys(record),['판','쪽','행동']);
  assert.deepEqual(record,{판:'action-v1',쪽:'/world/',행동:'world_keep4_date'});
  // 행동 이름 world_keep4_date에도 keep4와 date가 들어 있으므로 꼬리는 값 꼴로 찾는다
  for(const value of ['keep4=1','name=','#date','2026-12-20','홍길동'])assert.ok(!body.get(FORM.record).includes(value),value);
  for(const value of ['keep4%3D1',encodeURIComponent('홍길동'),'2026-12-20'])assert.ok(!body.toString().includes(value),value);
 }
 for(const href of ['https://synk.im/world/mobile.html?keep4=1','https://synk.im/world/desktop.html']){
  const {ok,sent}=await send(href);
  assert.equal(ok,false,href);assert.equal(sent.length,0);
 }
});
