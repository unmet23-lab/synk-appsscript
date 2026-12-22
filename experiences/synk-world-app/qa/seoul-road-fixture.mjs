// 서울행의 내 길(seoul-arrival/app.mjs)을 시험하는 방. 틀은 통째로 부르면 화면을 세우므로 원문의 선언을 글자 그대로 떼어, 길의 요소만 흉내 낸 방에서 돌린다.
// 2화 칸(seoul-ep2-road.test.mjs), 3화 칸(seoul-ep3-road.test.mjs), 4화와 5화 칸(seoul-ep45-road.test.mjs), 6화 칸(seoul-ep6-road.test.mjs), 7화 칸(seoul-ep7-road.test.mjs), 8화 칸(seoul-ep8-road.test.mjs)이 이 방을 같이 쓴다. 길을 그리는 코드에 새 이름이 생기면 PARTS 한 곳에만 더한다.
import fs from 'node:fs';
import {sourceStatements} from '../../../tests/lib/source-statements.cjs';
import {THEATER,ARENA} from '../../seoul-arrival/data.mjs';
import {L} from '../../seoul-arrival/strings.mjs';

const statements=sourceStatements(fs.readFileSync(new URL('../../seoul-arrival/app.mjs',import.meta.url),'utf8').replace(/\r\n/g,'\n'));
const PARTS=['DREAM','ROAD','DOT_CROP','dotArt','roadMarks','SHOOT_TITLE','LOCK_SVG','examCard','roadNode','townLine','townOpen','roadStart','startShown','buildRoad','EP2','EP2_SCENES','ep2Shown','ep2Cell','ep2Now','ep2Opens','ep2Same','ep2Scene','ep2Words',
 'EP3','EP3_SCENES','ep3Shown','ep3Cell','ep3Now','ep3Scene','ep3Words','EP4','EP4_SCENES','EP5_SCENES','EP6_SCENES','EP7_SCENES','EP8_SCENES','LATER','laterShown','laterOf','laterCell','laterNow','laterScene','laterWords','stepTail','paintEp2','ep2Refresh','restAt','roadSize','roadRest','restSpot','ep2Press',
 'leave','keep4Line','openKeep4','leaving2','playing','EP','episodeDone','NO_FANS','litPeople','litSeats','litCount','nextStage','stageName','seatOrder','HALLS'].map(statements.declaration).join('\n');
export const BOOTH={id:'booth',at:1},WRAP={id:'s1e01.wrap',at:2};
export const IS=(state,scene=null)=>({state,scene,reason:null}),WAIT=reason=>({state:'wait',scene:null,reason});
/** 손님의 3화 칸(season1-host.mjs cell): 2화부터 로그인이 필요해 잠긴 채다 */
export const GUEST3={state:'locked',scene:null,reason:'손님'};
// 길의 차례(위에서 아래로). EXAM2는 2차 오디션, FINAL은 최종 심사, DINNER와 MOVED는 7화의 꿈 장면 둘, INTERVIEW와 GREETING은 8화의 꿈 장면 둘이다
export const ONE=0,TWO=1,EXAM=2,THREE=3,FOUR=4,EXAM2=5,FINAL=6,FIVE=7,SIX=8,SHOOT=9,SEVEN=10,DINNER=11,MOVED=12,EIGHT=13,INTERVIEW=14,GREETING=15,NOW='지금 여기';

/** 내 길 하나. 칸(spots)과 맨 아래 묶음(start)은 글로만 들고, 단추는 그 글에 id가 있을 때만 있다.
 *  host를 null로 두면 다리가 없는 창이고, cell3을 주지 않으면 3화를 모르는 옛 다리이거나 3화 스위치가 닫힌 창이다. cell4부터 cell8도 같다. */
export function road({cell=null,cell3=null,cell4=null,cell5=null,cell6=null,cell7=null,cell8=null,host={},scenes=[BOOTH,WRAP],best={},dream='idol',lang='ko'}={}){
 const log=[],calls={},buttons=new Map();let spots=[],focused=null,calm=0;
 const node=(extra={})=>({textContent:'',innerHTML:'',hidden:false,classList:{add(){},remove(){},toggle(){calm++;},contains:()=>false},setAttribute(){},querySelector:()=>null,...extra});
 const start=node(),steps={get children(){return spots;}};
 const html=()=>spots.map(spot=>spot.outerHTML).join('')+start.innerHTML;
 // 같은 글 안의 단추는 같은 것이고, 글을 갈아 끼우면 새것이다
 const button=id=>{if(!html().includes(`id="${id}"`))return null;const owner=[...spots,start].find(part=>(part.outerHTML??part.innerHTML).includes(`id="${id}"`)),text=owner.outerHTML??owner.innerHTML,was=buttons.get(id);
  if(was?.text===text)return was.node;const made={id,click(){this.onclick();},focus(){focused=made;}};buttons.set(id,{text,node:made});return made;};
 const box=node({scrollTop:0,getBoundingClientRect:()=>({top:0,bottom:500}),contains:el=>!!el&&button(el.id)===el,querySelector:sel=>sel==='.steps'?(spots.length?steps:null):sel==='.start'?{offsetHeight:150}:null,querySelectorAll:()=>placed()});
 // 칸의 자리: 글이 길면 칸도 길고(100 + 글 길이의 4분의 1), 칸 사이는 26이다
 const placed=()=>{let y=24;return spots.map(({outerHTML})=>{const top=y,bottom=y+100+outerHTML.length/4,tags=/^<div class="([^"]+)"/.exec(outerHTML)[1].split(' ');y=bottom+26;return {classList:{contains:name=>tags.includes(name)},getBoundingClientRect:()=>({top:top-box.scrollTop,bottom:bottom-box.scrollTop})};});};
 Object.defineProperty(box,'scrollHeight',{get:()=>4000+html().length/4});   // 칸의 글이 길어지면 길도 길어진다
 box.clientHeight=700;
 Object.defineProperty(box,'innerHTML',{set(value){const [,rows,foot]=/^<div class="steps">([\s\S]*)<\/div><div class="goal">[\s\S]*<\/div><div class="start">([\s\S]*)<\/div>$/.exec(value);spots=rows.split(/(?=<div class="(?:node|exam)[ "])/).map(text=>({outerHTML:text}));start.innerHTML=foot;}});
 const dot={},dot3={},dot4={},dot5={},dot6={},dot7={},dot8={},BUTTONS=['#ep2Go','#startEp2','#ep3Go','#startEp3','#ep4Go','#startEp4','#ep5Go','#startEp5','#ep6Go','#startEp6','#ep7Go','#startEp7','#ep8Go','#startEp8','#goHome','#startEp','#keep4Line'];
 const $=sel=>sel==='#road'?box:sel==='#road .steps'?(spots.length?steps:null):sel==='#road .start'?start:sel==='#road .ep2 .dot'?dot:sel==='#road .ep3 .dot'?dot3:sel==='#road .ep4 .dot'?dot4:sel==='#road .ep5 .dot'?dot5:sel==='#road .ep6 .dot'?dot6:sel==='#road .ep7 .dot'?dot7:sel==='#road .ep8 .dot'?dot8:BUTTONS.includes(sel)?button(sel.slice(1)):node();
 const tell=name=>(...args)=>{log.push([name,...args]);return calls[name]?.(...args);};
 const HOST=host&&{school:()=>true,leave:tell('leave'),...host,...(cell===null&&!('ep2' in host)?{}:{ep2:{cell:()=>view.cell,saved:tell('saved'),login:tell('login'),choose:tell('choose'),recheck:tell('recheck'),...host.ep2}}),
  ...(cell3===null&&!('ep3' in host)?{}:{ep3:{cell:()=>view.cell3,saved:tell('saved3'),choose:tell('choose3'),recheck:tell('recheck3'),...host.ep3}}),
  ...Object.fromEntries([4,5,6,7,8].filter(n=>({4:cell4,5:cell5,6:cell6,7:cell7,8:cell8})[n]!==null||`ep${n}` in host).map(n=>[`ep${n}`,`ep${n}` in host&&!host[`ep${n}`]?undefined:{cell:()=>view[`cell${n}`],saved:tell(`saved${n}`),choose:tell(`choose${n}`),recheck:tell(`recheck${n}`),...host[`ep${n}`]}]))};
 const state={dream,scenes,best,name:'볼로르',look:null,ringShown:false},view={cell,cell3,cell4,cell5,cell6,cell7,cell8,log,calls,$,state,box,dot,dot3,dot4,dot5,dot6,dot7,dot8,start,get spots(){return spots;},get focused(){return focused;}};
 const names=new Function('$','state','HOST','L','LANG','IMG','THEATER','ARENA','document','paintRoadName','paintFans','paintBadge','photoAt','askPhoto','clubCall','clubWanted','SND','save','playScene','playEp2','playEp3','playLater','reduce','calm',
  `${PARTS}\nreturn {buildRoad,ep2Refresh,ep2Press,nextStage,stageName,litSeats,litCount,litPeople,HALLS,EP2_SCENES,EP3_SCENES,EP4_SCENES,EP5_SCENES,EP6_SCENES,EP7_SCENES,EP8_SCENES,LATER,ROAD,DREAM,ep2Words,ep3Words,laterWords};`)(
  $,state,HOST,(key,vars)=>L(key,vars,lang),lang,{},THEATER,ARENA,{get activeElement(){return focused;}},()=>{},()=>{},()=>{},0,()=>{},()=>log.push(['clubCall']),()=>false,{stopAll(){}},patch=>log.push(['save',patch]),()=>log.push(['1화']),value=>log.push(['2화',value]),value=>log.push(['3화',value]),(ep,value)=>log.push([`${Number(ep.slice(-1))}화`,value]),true,false);
 const text=part=>part.replace(/<span class="dot"[\s\S]*$/,'').replace(/(<button[^>]*>[^<]*)<span class="nw">([^<]*)<\/span>/,'$1$2').replace(/<[^>]+>/g,'|').replace(/\|+/g,'|').replace(/^\||\|$/g,'');
 // 칸 하나의 글과 표시. i는 길의 차례(위에서 아래로)다
 view.spot=i=>{const part=spots[i].outerHTML,tag=/^<div class="([^"]+)"/.exec(part)[1].split(' ');return {now:tag.includes('now'),lock:tag.includes('locked'),text:text(part),html:part};};
 view.foot=()=>[...start.innerHTML.matchAll(/<button class="([^"]+)" id="([^"]+)" type="button">([^<]*)<\/button>|<p>([^<]*)<\/p>/g)].map(m=>m[2]?`${m[1]==='go-btn'?'큰':'작은'} ${m[2]} ${m[3]}`:m[4]);
 names.buildRoad();return Object.assign(view,names);
}
