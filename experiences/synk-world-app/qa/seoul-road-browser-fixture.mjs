// 서울행 내 길을 실제 브라우저에서 여는 방. 2화 칸(seoul-ep2-road.browser.test.mjs), 3화 칸(seoul-ep3-road.browser.test.mjs), 4화와 5화 칸(seoul-ep45-road.browser.test.mjs)이 같이 쓴다.
// 부모 창은 SYNKSeoulHost만 흉내 낸다. 이 파일을 부른 시험이 시작할 때 서버(포트 0)와 브라우저를 띄우고 끝나면 닫는다. 다른 자리의 Playwright는 SYNK_PLAYWRIGHT=<폴더>, 화면을 남기려면 SYNK_SHOTS=<폴더>.
import {before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';
export {IS,WAIT,GUEST3} from './seoul-road-fixture.mjs';

const require=createRequire(import.meta.url),root=path.resolve(fileURLToPath(new URL('../../../',import.meta.url)));
export const shots=process.env.SYNK_SHOTS;
const chromium=[process.env.SYNK_PLAYWRIGHT,'playwright',path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')].filter(Boolean).reduce((found,name)=>{if(found)return found;try{return require(name).chromium;}catch{return null;}},null);
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.mp3':'audio/mpeg','.mjs':'text/javascript','.json':'application/json'};
// 부모 창(WORLD 앱 자리). cell(2화 칸)과 cell3(3화 칸)은 시험이 바꿔 끼우고, 부른 일은 log에 남긴다. cell3이 없으면 3화를 모르는 창이다. cell4부터 cell8도 같다.
const HOST=`<!doctype html><html lang="ko"><meta charset="utf-8"><link rel="icon" href="data:,"><title>host</title><style>html,body{margin:0;height:100%;background:#050b1a}iframe{display:block;border:0;width:100%;height:100%}</style><body><script>
window.log=[];window.cell=null;window.cell3=null;window.cell4=null;window.cell5=null;window.answer={};
// 다시 불러오기는 시험이 답을 줄 때까지 기다린다
const check=name=>()=>{log.push([name]);return new Promise(done=>{window.checked=(cell,cell3=window.cell3,cell4=window.cell4,cell5=window.cell5)=>{Object.assign(window,{cell,cell3,cell4,cell5});done();};});};
window.SYNKSeoulHost={ready(api){window.api=api;},reduced:()=>matchMedia('(prefers-reduced-motion: reduce)').matches,insets:()=>({sat:0,sab:0}),save:patch=>{log.push(['save',structuredClone(patch)]);},prepareEpisode:()=>({status:'ok'}),
 openEpisode:({ep='s1e01'}={})=>{log.push(['open',ep]);return new Promise(done=>{window.close2=done;});},front:()=>false,school:()=>true,leave(){log.push(['leave']);},
 keep4:()=>{log.push(['keep4']);return false;},
 ep2:{cell:()=>window.cell&&structuredClone(window.cell),saved:()=>{log.push(['saved']);return true;},login:()=>{log.push(['login']);},choose:()=>{log.push(['choose']);return !!window.answer.choose;},recheck:check('recheck')},
 ep3:{cell:()=>window.cell3&&structuredClone(window.cell3),saved:()=>{log.push(['saved3']);return true;},choose:()=>{log.push(['choose3']);return !!window.answer.choose;},recheck:check('recheck3')},
 ep4:{cell:()=>window.cell4&&structuredClone(window.cell4),saved:()=>{log.push(['saved4']);return true;},choose:()=>{log.push(['choose4']);return !!window.answer.choose;},recheck:check('recheck4')},
 ep5:{cell:()=>window.cell5&&structuredClone(window.cell5),saved:()=>{log.push(['saved5']);return true;},choose:()=>{log.push(['choose5']);return !!window.answer.choose;},recheck:check('recheck5')},
 ep6:{cell:()=>window.cell6&&structuredClone(window.cell6),saved:()=>{log.push(['saved6']);return true;},choose:()=>{log.push(['choose6']);return !!window.answer.choose;},recheck:check('recheck6')},
 ep7:{cell:()=>window.cell7&&structuredClone(window.cell7),saved:()=>{log.push(['saved7']);return true;},choose:()=>{log.push(['choose7']);return !!window.answer.choose;},recheck:check('recheck7')},
 ep8:{cell:()=>window.cell8&&structuredClone(window.cell8),saved:()=>{log.push(['saved8']);return true;},choose:()=>{log.push(['choose8']);return !!window.answer.choose;},recheck:check('recheck8')}};
</script></body></html>`;
/** 브라우저를 띄울 수 없는 까닭. 있으면 시험은 건너뛴다 */
export let none=chromium?null:'Playwright가 없다';
let server,browser,base;
before(async()=>{
 if(none)return;
 for(const how of [process.env.SYNK_CHROMIUM?{executablePath:process.env.SYNK_CHROMIUM}:null,{},{channel:'chrome'},{channel:'msedge'}]){if(!how)continue;try{browser=await chromium.launch({headless:true,...how});break;}catch{/* 다음 브라우저를 찾는다 */}}
 if(!browser){none='띄울 브라우저가 없다';return;}
 server=createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://x').pathname);if(name==='/host'){res.setHeader('Content-Type',types['.html']);res.end(HOST);return;}
  const file=path.resolve(root,`.${name}`),rel=path.relative(root,file);if(!rel||rel.startsWith('..')||path.isAbsolute(rel))throw Error();const body=await readFile(file);res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.end(body);}catch{res.statusCode=404;res.end();}});
 await new Promise(done=>server.listen(0,'127.0.0.1',done));base=`http://127.0.0.1:${server.address().port}`;
});
after(async()=>{await browser?.close();await new Promise(done=>server?server.close(done):done());});

export const CARD={version:1,stage:'card',dream:'idol',name:'볼로르',from:'몽골',issuedAt:1},DONE={...CARD,stage:'left',call:'언니',momAnswer:'ok',momAt:2,scenes:[{id:'s1e01.booth',at:1},{id:'s1e01.wrap',at:2,lines:4}],best:{s1e01:{n:4,t2:true,tr:true}},lights:6};
// 소리 장치가 없거나 바쁜 PC에서 브라우저가 스스로 남기는 글이다. 화면의 잘못이 아니다.
const DEVICE=/AudioContext encountered an error from the audio device/;
/** 내 길 하나를 연다. 쪽 오류, 콘솔 오류, 없는 주소는 시험 끝에서 0이어야 한다 */
export async function road(t,{cell=null,cell3=null,cell4=null,cell5=null,cell6=null,cell7=null,cell8=null,arrival=DONE,width=390,height=width<1000?844:900,lang='ko',calm=true}={}){
 const context=await browser.newContext({viewport:{width,height},reducedMotion:calm?'reduce':'no-preference',deviceScaleFactor:1});t.after(()=>context.close());
 const page=await context.newPage(),wrong=[];page.on('pageerror',error=>wrong.push(String(error)));page.on('console',message=>{if(message.type()==='error'&&!DEVICE.test(message.text()))wrong.push(message.text());});page.on('response',reply=>{if(reply.status()>=400)wrong.push(`${reply.status()} ${reply.url()}`);});t.after(()=>assert.deepEqual(wrong,[]));
 await page.goto(`${base}/host`);await page.evaluate((cells)=>{Object.assign(window,cells);const frame=document.createElement('iframe');frame.src='/experiences/seoul-arrival/index.html';document.body.append(frame);},{cell,cell3,cell4,cell5,cell6,cell7,cell8});
 await page.waitForFunction(()=>window.api,null,{timeout:15000});const frame=page.frames().find(f=>f.url().includes('/seoul-arrival/'));
 await frame.evaluate(([arrival,lang])=>{const api=window.__seoulFrame;api.setLang(lang);api.start({at:'road',arrival});},[arrival,lang]);await frame.waitForSelector('#s-path.on #road .steps');
 await frame.evaluate(()=>document.fonts.ready);
 return {page,frame,log:()=>page.evaluate(()=>window.log.filter(([name])=>name!=='save')),set:(cell,cell3,cell4,cell5)=>page.evaluate(([cell,cell3,cell4,cell5])=>{window.cell=cell;if(cell3!==undefined)window.cell3=cell3;if(cell4!==undefined)window.cell4=cell4;if(cell5!==undefined)window.cell5=cell5;window.api.refresh();},[cell,cell3,cell4,cell5]),
  shoot:async name=>{if(!shots)return;fs.mkdirSync(shots,{recursive:true});await page.screenshot({path:path.join(shots,name+'.png')});}};
}
/** 보이는 그대로: 칸과 맨 아래 묶음의 글, 넘침, 잘림, 가림, 깨진 그림 */
export const look=frame=>frame.evaluate(async()=>{
 const road=document.querySelector('#road'),steps=[...road.querySelector('.steps').children],view=visualViewport.width,bad=[];
 const name=el=>el.id?'#'+el.id:`${el.className||el.tagName}: ${el.textContent.trim().slice(0,24)}`,words=el=>[...el.children].flatMap(part=>part.matches('.tags')?[...part.children]:[part]).flatMap(part=>part.matches('button')&&part.querySelector('small')?[part.firstChild.textContent,part.querySelector('small').textContent]:[part.textContent]).map(text=>text.trim()).filter(Boolean);
 if(document.documentElement.scrollWidth>view||road.scrollWidth>road.clientWidth)bad.push('가로 넘침');
 for(const el of road.querySelectorAll('.node,.txt,.txt *,.ex-card,.ex-txt,.ex-txt *,.goal-copy *,.start *')){const r=el.getBoundingClientRect();if(!r.width||getComputedStyle(el).visibility==='hidden'||el.closest('svg'))continue;
  if(r.left<-.5||r.right>view+.5)bad.push('화면 밖 '+name(el));if(el.scrollWidth>el.clientWidth+1&&getComputedStyle(el).display!=='inline')bad.push('잘림 '+name(el));}
 for(const img of road.querySelectorAll('img'))if(img.complete&&!img.naturalWidth)bad.push('깨진 그림 '+img.src);
 // 단추를 하나씩 화면 가운데로 옮기기 전에, 처음 열린 자리에서 아래 묶음 전체를 잰다.
 const keep=road.scrollTop,edge=road.getBoundingClientRect();
 const controls=[...road.querySelectorAll('.start>*')].map(el=>el.getBoundingClientRect()).filter(r=>r.height);
 const gap=edge.bottom-Math.max(...controls.map(r=>r.bottom)),first=Math.min(...controls.map(r=>r.top))-edge.top;
 const padding=parseFloat(getComputedStyle(road.querySelector('.start')).paddingBottom);
 // 처음 열린 자리에서 지금 칸이 위 흐림(16px)과 떠 있는 단추 묶음 사이에 다 보이는가
 const mark=steps.find(el=>el.classList.contains('now')).getBoundingClientRect(),shown=mark.top-edge.top>=16&&mark.bottom<=road.querySelector('.start').getBoundingClientRect().top+1,order=steps.every((el,i)=>!i||el.getBoundingClientRect().top>=steps[i-1].getBoundingClientRect().bottom)&&road.querySelector('.goal').getBoundingClientRect().top>=steps.at(-1).getBoundingClientRect().bottom;
 for(const el of road.querySelectorAll('button')){el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect(),at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);if(!at||!el.contains(at))bad.push('가려짐 '+name(el));if(r.height<44)bad.push(`작은 단추 ${name(el)} ${r.height}`);}
 road.scrollTop=keep;
 return {bad,one:words(steps[0].querySelector('.txt')),two:words(steps[1].querySelector('.txt')),exam:words(steps[2].querySelector('.ex-txt')),three:words(steps[3].querySelector('.txt')),four:words(steps[4].querySelector('.txt')),exam2:words(steps[5].querySelector('.ex-txt')),five:words(steps[7].querySelector('.txt')),six:words(steps[8].querySelector('.txt')),lock:steps.slice(0,9).map(el=>el.classList.contains('locked')),now:steps.findIndex(el=>el.classList.contains('now')),foot:words(road.querySelector('.start')),keep,gap,first,padding,shown,order};
});
/** 위 가장자리의 흐림(style.css .road의 16px)에 반쯤 걸린 글 줄. 한글 획은 줄 상자 가운데에서 글자 크기의 위아래 0.46 안에 든다 */
export const faded=frame=>frame.evaluate(()=>{
 const road=document.querySelector('#road'),from=road.getBoundingClientRect().top,walk=document.createTreeWalker(road,NodeFilter.SHOW_TEXT),cut=[];
 for(let node;node=walk.nextNode();){if(!node.data.trim())continue;const range=document.createRange(),half=parseFloat(getComputedStyle(node.parentElement).fontSize)*.46;range.selectNodeContents(node);
  for(const r of range.getClientRects()){const mid=(r.top+r.bottom)/2-from;if(mid+half>.5&&mid-half<15.5)cut.push(`${node.data.trim().slice(0,16)} ${Math.round(mid)}`);}}
 return cut;
});
